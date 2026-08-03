import { canonicalize, sha256 } from "./canonical";

describe("canonicalize", () => {
  it("sorts object keys while preserving array order", () => {
    expect(canonicalize({ b: 2, a: [2, 1] })).toBe(
      '{"a":[2,1],"b":2}',
    );
  });

  it("normalizes negative zero to zero", () => {
    expect(canonicalize(-0)).toBe("0");
    expect(canonicalize({ value: -0 })).toBe('{"value":0}');
  });

  it("recursively sorts nested objects without reordering arrays", () => {
    expect(
      canonicalize({
        z: { b: 1, a: 2 },
        a: [
          { d: 4, c: 3 },
          { b: 2, a: 1 },
        ],
      }),
    ).toBe('{"a":[{"c":3,"d":4},{"a":1,"b":2}],"z":{"a":2,"b":1}}');
  });

  it("accepts the supported primitive values", () => {
    expect(canonicalize(null)).toBe("null");
    expect(canonicalize(true)).toBe("true");
    expect(canonicalize(false)).toBe("false");
    expect(canonicalize("梦境\n记忆")).toBe('"梦境\\n记忆"');
    expect(canonicalize(42.5)).toBe("42.5");
  });

  it.each([
    ["undefined", undefined, /undefined/i],
    ["function", () => undefined, /function/i],
    ["symbol", Symbol("unsupported"), /symbol/i],
    ["bigint", 1n, /bigint/i],
    ["NaN", Number.NaN, /finite.*NaN/i],
    ["Infinity", Number.POSITIVE_INFINITY, /finite.*Infinity/i],
    ["negative Infinity", Number.NEGATIVE_INFINITY, /finite.*-Infinity/i],
    ["Date", new Date("2026-08-01T00:00:00Z"), /Date/],
    ["Map", new Map([["a", 1]]), /Map/],
    [
      "class instance",
      new (class MemoryRecord {
        value = 1;
      })(),
      /MemoryRecord|class instance/i,
    ],
    ["null-prototype object", Object.create(null), /prototype/i],
  ])("rejects %s with a diagnostic path", (_label, value, reason) => {
    expect(() =>
      canonicalize({ payload: { item: value } }),
    ).toThrowError(expect.objectContaining({
      name: "TypeError",
      message: expect.stringContaining("$.payload.item"),
    }));
    expect(() => canonicalize({ payload: { item: value } })).toThrow(reason);
  });

  it("rejects sparse arrays at the missing index", () => {
    const sparse = [1, , 3];

    expect(() => canonicalize({ values: sparse })).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\.values\[1\].*sparse/i),
      }),
    );
  });

  it("rejects undefined array entries at their index", () => {
    expect(() => canonicalize({ values: [1, undefined, 3] })).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\.values\[1\].*undefined/i),
      }),
    );
  });

  it("rejects object getters without invoking them", () => {
    let getterCalls = 0;
    const payload = {};
    Object.defineProperty(payload, "secret", {
      enumerable: true,
      get() {
        getterCalls += 1;
        return "must not be read";
      },
    });

    expect(() => canonicalize({ payload })).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\.payload\.secret.*accessor/i),
      }),
    );
    expect(getterCalls).toBe(0);
  });

  it("rejects object setters as accessors", () => {
    let setterCalls = 0;
    const payload = {};
    Object.defineProperty(payload, "secret", {
      enumerable: true,
      set(_value: unknown) {
        setterCalls += 1;
      },
    });

    expect(() => canonicalize({ payload })).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\.payload\.secret.*accessor/i),
      }),
    );
    expect(setterCalls).toBe(0);
  });

  it("rejects array getters without invoking them", () => {
    let getterCalls = 0;
    const values = [1, 2];
    Object.defineProperty(values, 1, {
      enumerable: true,
      get() {
        getterCalls += 1;
        return 2;
      },
    });

    expect(() => canonicalize({ values })).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\.values\[1\].*accessor/i),
      }),
    );
    expect(getterCalls).toBe(0);
  });

  it("rejects non-enumerable array elements", () => {
    const values = [1, 2];
    Object.defineProperty(values, 1, {
      value: 2,
      enumerable: false,
    });

    expect(() => canonicalize({ values })).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\.values\[1\].*enumerable/i),
      }),
    );
  });

  it("does not inspect a rejected prototype's constructor", () => {
    let constructorGetterCalls = 0;
    const maliciousPrototype = Object.create(null);
    Object.defineProperty(maliciousPrototype, "constructor", {
      get() {
        constructorGetterCalls += 1;
        throw new Error("prototype constructor getter executed");
      },
    });
    const value = Object.create(maliciousPrototype);

    expect(() => canonicalize({ payload: value })).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\.payload.*non-plain object/i),
      }),
    );
    expect(constructorGetterCalls).toBe(0);
  });

  it("rejects object fields that canonical JSON cannot represent", () => {
    const symbolKey = Symbol("secret");
    const withSymbolKey: Record<PropertyKey, unknown> = { visible: true };
    withSymbolKey[symbolKey] = "must not be dropped";

    const withHiddenField = { visible: true };
    Object.defineProperty(withHiddenField, "hidden", {
      value: "must not be dropped",
      enumerable: false,
    });

    expect(() => canonicalize(withSymbolKey)).toThrow(/\$.*symbol key/i);
    expect(() => canonicalize(withHiddenField)).toThrow(/\$\.hidden.*enumerable/i);
  });

  it("rejects non-index array fields instead of silently dropping them", () => {
    const values = [1, 2] as number[] & { note?: string };
    values.note = "must not be dropped";

    expect(() => canonicalize(values)).toThrow(/\$\.note.*array property/i);
  });

  it("rejects a direct circular reference with both paths", () => {
    const value: Record<string, unknown> = {};
    value.self = value;

    expect(() => canonicalize(value)).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\.self.*circular.*first seen at \$/i),
      }),
    );
  });

  it("rejects an indirect circular reference with both paths", () => {
    const first: Record<string, unknown> = {};
    const second: Record<string, unknown> = {};
    first.next = second;
    second.back = first;

    expect(() => canonicalize(first)).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(
          /\$\.next\.back.*circular.*first seen at \$/i,
        ),
      }),
    );
  });

  it("rejects a circular array reference", () => {
    const values: unknown[] = [];
    values.push(values);

    expect(() => canonicalize(values)).toThrowError(
      expect.objectContaining({
        name: "TypeError",
        message: expect.stringMatching(/\$\[0\].*circular.*first seen at \$/i),
      }),
    );
  });

  it("allows shared references outside the active recursion chain", () => {
    const shared = { b: 2, a: 1 };

    expect(canonicalize({ right: shared, left: shared })).toBe(
      '{"left":{"a":1,"b":2},"right":{"a":1,"b":2}}',
    );
  });
});

describe("sha256", () => {
  it("returns a 64-character lowercase hexadecimal digest", async () => {
    await expect(sha256({ a: 1, b: 2 })).resolves.toMatch(/^[a-f0-9]{64}$/);
  });

  it("matches the known SHA-256 vector for canonical object bytes", async () => {
    await expect(sha256({ a: 1, b: 2 })).resolves.toBe(
      "43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777",
    );
  });

  it("returns the same digest for equivalent objects with different key order", async () => {
    await expect(sha256({ b: 2, a: 1 })).resolves.toBe(
      await sha256({ a: 1, b: 2 }),
    );
  });

  it("returns a different digest when array order changes", async () => {
    await expect(sha256({ values: [1, 2] })).resolves.not.toBe(
      await sha256({ values: [2, 1] }),
    );
  });
});
