import { describe, expect, test } from "bun:test";
import { createManifestRoutes, manifestRoutes } from "../../src/api/manifest-routes";
import type { ManifestFetch } from "../../src/core/agent-manifest-sync";
import { agentManager } from "../../src/core/agent";
import { manifestKey, routineManifestKey } from "../../src/core/agent-manifest";
import { taskScheduler } from "../../src/core/scheduler";
import { deleteSession } from "../../src/api/chat-session-api";
import { botSessionId } from "../../shared/bot-mode";

describe("manifest routes", () => {
  test("requires a fresh preview and rejects changed source or gateway state", async () => {
    let name = "Old";
    const writes: string[] = [];
    const fetchAPI: ManifestFetch = async <T>(
      endpoint: string,
      options?: RequestInit
    ): Promise<T | null> => {
      if (options) {
        writes.push(endpoint);
        return { success: true } as T;
      }
      if (endpoint === "/api/agents")
        return [
          {
            id: "worker",
            name,
            config: { _cybara_manifest: { key: "worker", kind: "agent", version: 1 } },
          },
        ] as T;
      if (endpoint === "/api/bots") return { bots: [] } as T;
      if (endpoint === "/api/tasks") return [] as T;
      if (endpoint === "/api/config") return {} as T;
      return null;
    };
    const routes = createManifestRoutes(fetchAPI);
    const source = JSON.stringify({ version: 1, agents: [{ key: "worker", name: "New" }] });
    const preview = (await routes["POST /api/agents/manifest/preview"]?.({ source })) as {
      revision: string;
    };
    await expect(
      routes["POST /api/agents/manifest/apply"]?.({
        source: source + " ",
        revision: preview.revision,
      })
    ).rejects.toThrow("preview again");
    name = "Changed";
    await expect(
      routes["POST /api/agents/manifest/apply"]?.({ source, revision: preview.revision })
    ).rejects.toThrow("preview again");
    expect(writes).toEqual([]);
    const fresh = (await routes["POST /api/agents/manifest/preview"]?.({ source })) as {
      revision: string;
    };
    expect(
      await routes["POST /api/agents/manifest/apply"]?.({ source, revision: fresh.revision })
    ).toEqual({ success: true, applied: 1 });
    expect(writes).toEqual(["/api/agents/worker"]);
  });

  test("rejects prompt files before fetching gateway state", async () => {
    const calls: string[] = [];
    const fetchAPI: ManifestFetch = async <T>(endpoint: string): Promise<T | null> => {
      calls.push(endpoint);
      return null;
    };
    const routes = createManifestRoutes(fetchAPI);
    const source = JSON.stringify({
      version: 1,
      agents: [{ key: "worker", name: "Worker", system_prompt_file: "/etc/passwd" }],
    });
    await expect(routes["POST /api/agents/manifest/preview"]?.({ source })).rejects.toThrow(
      "Prompt files"
    );
    expect(calls).toEqual([]);
  });

  test("applies real agents, bots and routines and exports the resulting manifest", async () => {
    const suffix = crypto.randomUUID();
    const agentKey = `worker-${suffix}`;
    const botKey = `helper-${suffix}`;
    const routineKey = `daily-${suffix}`;
    const source = JSON.stringify({
      version: 1,
      agents: [{ key: agentKey, name: "Manifest worker" }],
      bots: [{ key: botKey, name: "Manifest helper" }],
      routines: [
        {
          key: routineKey,
          name: "Manifest daily",
          agent: agentKey,
          schedule: "0 9 * * *",
          action: "Report",
        },
      ],
    });
    try {
      const preview = (await manifestRoutes["POST /api/agents/manifest/preview"]?.({ source })) as {
        revision: string;
      };
      expect(
        await manifestRoutes["POST /api/agents/manifest/apply"]?.({
          source,
          revision: preview.revision,
        })
      ).toEqual({ success: true, applied: 3 });
      const agent = agentManager.list().find((item) => manifestKey(item) === agentKey);
      expect(agent).toBeDefined();
      expect(
        taskScheduler.list().find((task) => routineManifestKey(task) === routineKey)?.agent_id
      ).toBe(agent?.id);
      const exported = (await manifestRoutes["GET /api/agents/manifest/export"]?.()) as {
        manifest: { bots: Array<{ key: string }> };
      };
      expect(exported.manifest.bots.some((bot) => bot.key === botKey)).toBe(true);
      const second = (await manifestRoutes["POST /api/agents/manifest/preview"]?.({ source })) as {
        plan: {
          agents: Array<{ action: string }>;
          bots: Array<{ action: string }>;
          routines: Array<{ action: string }>;
        };
      };
      expect(second.plan.agents[0]?.action).toBe("unchanged");
      expect(second.plan.bots[0]?.action).toBe("unchanged");
      expect(second.plan.routines[0]?.action).toBe("unchanged");
    } finally {
      for (const task of taskScheduler.list()) {
        if (routineManifestKey(task) === routineKey) taskScheduler.delete(task.id);
      }
      for (const agent of agentManager.list()) {
        if (manifestKey(agent) === agentKey || manifestKey(agent) === botKey) {
          await deleteSession(botSessionId(agent.id));
          agentManager.delete(agent.id);
        }
      }
    }
  });
});
