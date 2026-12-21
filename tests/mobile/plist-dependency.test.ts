import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";

interface SimplePlist {
  parse(input: string): unknown;
  stringify(input: object): string;
}

interface Plist {
  parseBinary(input: Uint8Array): unknown;
}

const requireFromMobile = createRequire(new URL("../../apps/mobile/package.json", import.meta.url));
const simplePlist = requireFromMobile("simple-plist") as SimplePlist;
const plist = requireFromMobile("plist") as Plist;

describe("mobile plist dependencies", () => {
  test("round trips XML property lists through the consumer", () => {
    const value = { CFBundleName: "Cybara", enabled: true, items: ["one", "two"] };

    expect(simplePlist.parse(simplePlist.stringify(value))).toEqual(value);
    expect(() => simplePlist.parse("not a plist")).toThrow();
  });

  test("preserves shared references in a compact binary property list", () => {
    const input = Buffer.from(
      "YnBsaXN0MDCiAQGiAgKiAwOiBASiBQWiBgaiBweiCAiiCQmiCgqiCwuiDAyiDQ2iDg6iDw+iEBCiERGiEhKiExOiFBSiFRWiFhaiFxeiGBhSb2sICw4RFBcaHSAjJiksLzI1ODs+QURHSk1QAAAAAAAAAQEAAAAAAAAAGQAAAAAAAAAAAAAAAAAAAFM=",
      "base64"
    );
    const result = plist.parseBinary(input);

    expect(Array.isArray(result)).toBe(true);
    if (!Array.isArray(result)) throw new Error("Expected an array");
    expect(result[0]).toBe(result[1]);
  });
});
