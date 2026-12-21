import { describe, expect, test } from "bun:test";
import { fromHtml as fromRootHtml } from "../../node_modules/hast-util-from-html/index.js";
import { fromHtml as fromUiHtml } from "../../ui/node_modules/hast-util-from-html/index.js";

describe("HTML parser dependency", () => {
  for (const [name, parse] of [
    ["root", fromRootHtml],
    ["UI", fromUiHtml],
  ] as const) {
    test(`${name} handles consecutive low surrogates`, () => {
      const tree = parse("<p>\uDC00\uDC00</p>", { fragment: true });

      expect(tree.children[0]).toMatchObject({
        type: "element",
        tagName: "p",
        children: [{ type: "text", value: "\uDC00\uDC00" }],
      });
    });
  }
});
