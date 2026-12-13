import { describe, expect, test } from "bun:test";
import { availableToolProfiles } from "../../shared/agent-tool-profiles";

describe("tool profile choices", () => {
  test("includes built-in, custom and currently configured profiles without duplicates", () => {
    const options = availableToolProfiles(
      { tool_profiles: { safe: {}, local_only: {} } },
      "legacy"
    );
    expect(options).toContain("local_only");
    expect(options).toContain("legacy");
    expect(options.filter((value) => value === "safe")).toHaveLength(1);
  });
});
