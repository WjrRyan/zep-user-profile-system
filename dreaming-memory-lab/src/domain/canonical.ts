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

function describeNonPlainObject(value: object): string {
  const prototype = Object.getPrototypeOf(value);

  if (prototype === null) {
    return "object with null prototype";
  }

  const constructorName = prototype.constructor?.name;
  return constructorName ? `${constructorName} instance` : "non-plain object";
}

function canonicalizeArray(value: unknown[], path: string): string {
  for (const key of Reflect.ownKeys(value)) {
    if (key === "length") continue;

    if (typeof key === "symbol") {
      fail(path, `symbol key ${String(key)} is not supported on an array`);
    }

    if (!isArrayIndex(key, value.length)) {
      fail(
        appendPropertyPath(path, key),
        `array property ${serializeAtom(key)} is not supported`,
      );
    }
  }

  const items: string[] = [];

  for (let index = 0; index < value.length; index += 1) {
    const itemPath = `${path}[${index}]`;

    if (!Object.prototype.hasOwnProperty.call(value, index)) {
      fail(itemPath, "sparse arrays are not supported");
    }

    items.push(canonicalizeAt(value[index], itemPath));
  }

  return `[${items.join(",")}]`;
}

function canonicalizeObject(
  value: Record<string, unknown>,
  path: string,
): string {
  const keys: string[] = [];

  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "symbol") {
      fail(path, `symbol key ${String(key)} is not supported`);
    }

    const descriptor = Object.getOwnPropertyDescriptor(value, key);

    if (!descriptor?.enumerable) {
      fail(
        appendPropertyPath(path, key),
        "object property must be enumerable",
      );
    }

    keys.push(key);
  }

  keys.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));

  return `{${keys
    .map((key) => {
      const itemPath = appendPropertyPath(path, key);
      return `${serializeAtom(key)}:${canonicalizeAt(value[key], itemPath)}`;
    })
    .join(",")}}`;
}

function canonicalizeAt(value: unknown, path: string): string {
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
    return canonicalizeArray(value, path);
  }

  if (typeof value === "object") {
    if (Object.getPrototypeOf(value) !== Object.prototype) {
      fail(
        path,
        `${describeNonPlainObject(value)} is not supported; prototype must be Object.prototype`,
      );
    }

    return canonicalizeObject(value as Record<string, unknown>, path);
  }

  fail(path, `${typeof value} is not supported`);
}

export function canonicalize(value: unknown): string {
  return canonicalizeAt(value, "$");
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
