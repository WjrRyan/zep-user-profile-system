function fail(path: string, reason: string): never {
  throw new TypeError(`Cannot canonicalize value at ${path}: ${reason}`);
}

function serializeAtom(value: string | number): string {
  const serialized = JSON.stringify(value);

  if (serialized === undefined) {
    throw new TypeError("supported canonical value could not be serialized");
  }

  return serialized;
}

function appendPropertyPath(path: string, key: string): string {
  if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) {
    return `${path}.${key}`;
  }

  return `${path}[${serializeAtom(key)}]`;
}

function isArrayIndex(key: string, length: number): boolean {
  const index = Number(key);

  return (
    Number.isInteger(index) &&
    index >= 0 &&
    index < length &&
    String(index) === key
  );
}

function describeNonPlainPrototype(prototype: object | null): string {
  if (prototype === null) {
    return "object with null prototype";
  }

  if (prototype === Date.prototype) return "Date instance";
  if (prototype === Map.prototype) return "Map instance";

  return "class instance or non-plain object";
}

function getOwnDescriptor(
  value: object,
  key: PropertyKey,
  path: string,
): PropertyDescriptor {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);

  if (descriptor === undefined) {
    fail(path, "own property descriptor is unavailable");
  }

  return descriptor;
}

function readEnumerableDataDescriptor(
  descriptor: PropertyDescriptor,
  path: string,
): unknown {
  if (!Object.prototype.hasOwnProperty.call(descriptor, "value")) {
    fail(path, "accessor properties are not supported");
  }

  if (!descriptor.enumerable) {
    fail(path, "property must be enumerable");
  }

  return descriptor.value;
}

type ActiveContainers = WeakMap<object, string>;

function serializeActiveContainer(
  value: object,
  path: string,
  active: ActiveContainers,
  serialize: () => string,
): string {
  const firstPath = active.get(value);

  if (firstPath !== undefined) {
    fail(path, `circular reference detected; first seen at ${firstPath}`);
  }

  active.set(value, path);

  try {
    return serialize();
  } finally {
    active.delete(value);
  }
}

function canonicalizeArray(
  value: unknown[],
  path: string,
  active: ActiveContainers,
): string {
  const lengthDescriptor = getOwnDescriptor(value, "length", path);
  const length = lengthDescriptor.value as number;
  const elements = new Map<number, PropertyDescriptor>();

  for (const key of Reflect.ownKeys(value)) {
    if (key === "length") continue;

    if (typeof key === "symbol") {
      fail(path, `symbol key ${String(key)} is not supported on an array`);
    }

    const itemPath = isArrayIndex(key, length)
      ? `${path}[${key}]`
      : appendPropertyPath(path, key);
    const descriptor = getOwnDescriptor(value, key, itemPath);
    readEnumerableDataDescriptor(descriptor, itemPath);

    if (!isArrayIndex(key, length)) {
      fail(
        itemPath,
        `array property ${serializeAtom(key)} is not supported`,
      );
    }

    elements.set(Number(key), descriptor);
  }

  const items: string[] = [];

  for (let index = 0; index < length; index += 1) {
    const itemPath = `${path}[${index}]`;
    const descriptor = elements.get(index);

    if (descriptor === undefined) {
      fail(itemPath, "sparse arrays are not supported");
    }

    items.push(
      canonicalizeAt(
        readEnumerableDataDescriptor(descriptor, itemPath),
        itemPath,
        active,
      ),
    );
  }

  return `[${items.join(",")}]`;
}

function canonicalizeObject(
  value: Record<string, unknown>,
  path: string,
  active: ActiveContainers,
): string {
  const keys: string[] = [];

  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "symbol") {
      fail(path, `symbol key ${String(key)} is not supported`);
    }

    keys.push(key);
  }

  keys.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

  return `{${keys
    .map((key) => {
      const itemPath = appendPropertyPath(path, key);
      const descriptor = getOwnDescriptor(value, key, itemPath);
      const item = readEnumerableDataDescriptor(descriptor, itemPath);
      return `${serializeAtom(key)}:${canonicalizeAt(item, itemPath, active)}`;
    })
    .join(",")}}`;
}

function canonicalizeAt(
  value: unknown,
  path: string,
  active: ActiveContainers,
): string {
  if (value === null) return "null";

  if (typeof value === "boolean") return value ? "true" : "false";

  if (typeof value === "string") return serializeAtom(value);

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      fail(path, `number must be finite; received ${String(value)}`);
    }

    return serializeAtom(Object.is(value, -0) ? 0 : value);
  }

  if (Array.isArray(value)) {
    return serializeActiveContainer(value, path, active, () =>
      canonicalizeArray(value, path, active),
    );
  }

  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    if (prototype !== Object.prototype) {
      fail(
        path,
        `${describeNonPlainPrototype(prototype)} is not supported; prototype must be Object.prototype`,
      );
    }

    return serializeActiveContainer(value, path, active, () =>
      canonicalizeObject(value as Record<string, unknown>, path, active),
    );
  }

  fail(path, `${typeof value} is not supported`);
}

export function canonicalize(value: unknown): string {
  return canonicalizeAt(value, "$", new WeakMap());
}

export async function sha256(value: unknown): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonicalize(value)),
  );

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
