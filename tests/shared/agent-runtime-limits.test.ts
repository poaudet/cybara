import { describe, expect, test } from "bun:test";
import { updateAgentRuntimeLimits } from "../../shared/agent-runtime-limits";

describe("agent runtime limit editor", () => {
  test("updates and clears limits while preserving other parameters", () => {
    const config = { model_params: { reasoning_effort: "high" }, other: true };
    expect(updateAgentRuntimeLimits(config, "500", "86400")).toEqual({
      model_params: { reasoning_effort: "high", max_tool_iterations: 500 },
      max_agentic_runtime_seconds: 86400,
      other: true,
    });
    expect(updateAgentRuntimeLimits({ ...config, max_agentic_runtime_seconds: 1 }, "", "")).toEqual(
      config
    );
  });

  test("rejects malformed or out-of-range values", () => {
    for (const [iterations, runtime] of [
      ["0", ""],
      ["501", ""],
      ["1.5", ""],
      ["", "86401"],
    ]) {
      expect(() => updateAgentRuntimeLimits({}, iterations, runtime)).toThrow();
    }
  });
});
