import { describe, expect, test } from "bun:test";
import { agentRoutes } from "../../src/api/agent-routes";

describe("agent preset validation", () => {
  test("accepts valid tool profiles and custom roles", async () => {
    const result = await agentRoutes["POST /api/agents/presets/validate"]?.({
      tool_profiles: { local: { toolsets: ["files"], mcp: { enabled: false } } },
      bot_roles: { ops: { title: "Ops", description: "", focus: "", toolProfile: "local" } },
    });
    expect(result).toMatchObject({ success: true });
  });

  test("rejects invalid policy shapes without updating configuration", async () => {
    expect(() =>
      agentRoutes["POST /api/agents/presets/validate"]?.({
        tool_profiles: { local: { toolsets: ["unknown"] } },
      })
    ).toThrow();
  });
});
