import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";

interface HtmlParser {
  fromHtml(input: string, options: { fragment: boolean }): { children: unknown[] };
}

describe("HTML parser dependencies", () => {
  for (const manifest of ["../../package.json", "../../ui/package.json"]) {
    test(`handles malformed surrogates and HTML entities from ${manifest}`, () => {
      const requireFromProject = createRequire(new URL(manifest, import.meta.url));
      const parser = requireFromProject("hast-util-from-html") as HtmlParser;
      const tree = parser.fromHtml("<b>hi &amp; bye</b>\udc00\udc00", { fragment: true });

      expect(tree.children).toMatchObject([
        { type: "element", tagName: "b", children: [{ type: "text", value: "hi & bye" }] },
        { type: "text", value: "\udc00\udc00" },
      ]);
    });
  }
});
