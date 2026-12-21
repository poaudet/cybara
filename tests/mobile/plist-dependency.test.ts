import { describe, expect, test } from "bun:test";
import { createRequire } from "module";

const mobileRequire = createRequire(new URL("../../apps/mobile/package.json", import.meta.url));
const simplePlist = mobileRequire("simple-plist") as {
  parse(input: string): unknown;
  stringify(input: Record<string, unknown>): string;
};
const plist = mobileRequire("plist") as {
  parseBinary(input: Uint8Array): unknown;
};

function binaryPlist(objects: number[][]): Uint8Array {
  const header = [...new TextEncoder().encode("bplist00")];
  const offsets: number[] = [];
  const body: number[] = [];
  for (const object of objects) {
    offsets.push(header.length + body.length);
    body.push(...object);
  }
  const trailer = new Uint8Array(32);
  const view = new DataView(trailer.buffer);
  trailer[6] = 1;
  trailer[7] = 1;
  view.setBigUint64(8, BigInt(objects.length));
  view.setBigUint64(24, BigInt(header.length + body.length));
  return new Uint8Array([...header, ...body, ...offsets, ...trailer]);
}

describe("mobile plist dependency", () => {
  test("round trips XML through the CommonJS consumer", () => {
    const value = { name: "Example", enabled: true, count: 3 };
    expect(simplePlist.parse(simplePlist.stringify(value))).toEqual(value);
  });

  test("reuses shared references instead of expanding them exponentially", () => {
    const objects = Array.from({ length: 25 }, (_, index) => [0xa2, index + 1, index + 1]);
    objects.push([0x51, 0x61]);
    const result = plist.parseBinary(binaryPlist(objects));
    expect(Array.isArray(result)).toBe(true);
    if (!Array.isArray(result)) throw new Error("Expected an array");
    expect(result[0]).toBe(result[1]);
  });

  test("rejects circular binary plist references", () => {
    expect(() => plist.parseBinary(binaryPlist([[0xa1, 0]]))).toThrow("circular");
  });
});
