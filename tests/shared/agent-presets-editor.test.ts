import { describe, expect, test } from "bun:test";
import { parsePresetText, presetText } from "../../shared/agent-presets-editor";

describe("agent presets editor", () => {
  test("round trips a preset object", () => {
    const config = { tool_profiles: { local: { toolsets: ["discovery"] } } };
    expect(parsePresetText(presetText(config, "tool_profiles"))).toEqual(config.tool_profiles);
  });

  test("rejects malformed or non-object input", () => {
    for (const text of ["{", "null", "[]", '"text"']) {
      expect(() => parsePresetText(text)).toThrow();
    }
  });
});
