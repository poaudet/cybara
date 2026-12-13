import { describe, expect, test } from "bun:test";
import { parseAgentManifest } from "../../src/core/agent-manifest";
import {
  applyAgentManifest,
  loadManifestSnapshot,
  planAgentManifest,
  type ManifestFetch,
  type ManifestSnapshot,
} from "../../src/core/agent-manifest-sync";

const source = JSON.stringify({
  version: 1,
  agents: [{ key: "worker", name: "Worker" }],
  bots: [{ key: "helper", name: "Helper" }],
  routines: [
    { key: "daily", name: "Daily", agent: "worker", schedule: "0 9 * * *", action: "Report" },
  ],
});

function emptySnapshot(): ManifestSnapshot {
  return { agents: [], bots: [], tasks: [], settings: {} };
}

describe("manifest reconciliation", () => {
  test("plans create, update and unchanged without touching unlisted records", () => {
    const manifest = parseAgentManifest(source, "manifest.json");
    const snapshot = emptySnapshot();
    snapshot.agents = [
      {
        id: "worker-id",
        name: "Old",
        config: { _cybara_manifest: { key: "worker", kind: "agent", version: 1 } },
      },
      { id: "unmanaged", name: "Unmanaged" },
    ];
    const plan = planAgentManifest(manifest, snapshot);
    expect(plan.agents).toMatchObject([{ action: "update", key: "worker" }]);
    expect(plan.bots).toMatchObject([{ action: "create", key: "helper" }]);
    expect(plan.routines).toMatchObject([{ action: "create", key: "daily" }]);
    snapshot.agents[0] = {
      id: "worker-id",
      name: "Worker",
      config: { _cybara_manifest: { key: "worker", kind: "agent", version: 1 } },
    };
    expect(planAgentManifest(manifest, snapshot).agents[0]?.action).toBe("unchanged");
  });

  test("refreshes created agent IDs before creating routines", async () => {
    const manifest = parseAgentManifest(source, "manifest.json");
    const snapshot = emptySnapshot();
    const calls: Array<{ endpoint: string; body: Record<string, unknown> }> = [];
    const fetchAPI: ManifestFetch = async <T>(
      endpoint: string,
      options?: RequestInit
    ): Promise<T | null> => {
      if (!options) {
        if (endpoint === "/api/agents")
          return [
            { id: "new-id", name: "Worker", config: { _cybara_manifest: { key: "worker" } } },
          ] as T;
        if (endpoint === "/api/bots") return { bots: [] } as T;
        return null;
      }
      calls.push({ endpoint, body: JSON.parse(String(options.body)) as Record<string, unknown> });
      return { success: true } as T;
    };
    expect(
      await applyAgentManifest(manifest, snapshot, planAgentManifest(manifest, snapshot), fetchAPI)
    ).toBe(3);
    expect(calls.map((call) => call.endpoint)).toEqual(["/api/agents", "/api/bots", "/api/tasks"]);
    expect(calls[2]?.body.agent_id).toBe("new-id");
  });

  test("stops after an error-shaped write response", async () => {
    const manifest = parseAgentManifest(source, "manifest.json");
    const snapshot = emptySnapshot();
    const endpoints: string[] = [];
    const fetchAPI: ManifestFetch = async <T>(endpoint: string): Promise<T | null> => {
      endpoints.push(endpoint);
      return { success: false, error: "failed" } as T;
    };
    await expect(
      applyAgentManifest(manifest, snapshot, planAgentManifest(manifest, snapshot), fetchAPI)
    ).rejects.toThrow("manifest agent worker");
    expect(endpoints).toEqual(["/api/agents"]);
  });

  test("rejects incomplete snapshots and duplicate managed keys", async () => {
    const fetchAPI: ManifestFetch = async <T>(): Promise<T | null> => null;
    await expect(loadManifestSnapshot(fetchAPI)).rejects.toThrow();
    const snapshot = emptySnapshot();
    snapshot.agents = [
      { id: "a", name: "A", config: { _cybara_manifest: { key: "worker" } } },
      { id: "b", name: "B", config: { _cybara_manifest: { key: "worker" } } },
    ];
    expect(() => planAgentManifest(parseAgentManifest(source, "manifest.json"), snapshot)).toThrow(
      "Duplicate"
    );
  });

  test("rejects prompt files in every submitted manifest section", () => {
    for (const section of [
      { defaults: { system_prompt_file: "secret" } },
      { templates: { base: { system_prompt_file: "secret" } } },
      { agents: [{ key: "worker", name: "Worker", system_prompt_file: "secret" }] },
      { bots: [{ key: "helper", name: "Helper", system_prompt_file: "secret" }] },
    ]) {
      expect(() =>
        parseAgentManifest(JSON.stringify({ version: 1, ...section }), "manifest.json", {
          allowPromptFiles: false,
        })
      ).toThrow("Prompt files");
    }
  });
});
