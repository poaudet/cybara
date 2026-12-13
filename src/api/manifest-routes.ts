import { createHmac, randomBytes } from "crypto";
import { agentManager } from "../core/agent";
import {
  exportAgentManifest,
  parseAgentManifest,
  type AgentManifest,
} from "../core/agent-manifest";
import {
  applyAgentManifest,
  loadManifestSnapshot,
  planAgentManifest,
  type ManifestFetch,
  type ManifestSnapshot,
} from "../core/agent-manifest-sync";
import { config } from "../core/config";
import { taskScheduler } from "../core/scheduler";
import { agentRoutes } from "./agent-routes";
import { botRoutes } from "./bot-routes";
import type { RouteHandler } from "./routes/_shared";

const revisionKey = randomBytes(32);

const manifestFetch: ManifestFetch = async <T>(
  endpoint: string,
  options?: RequestInit
): Promise<T | null> => {
  const method = options?.method ?? "GET";
  if (method === "GET" && endpoint === "/api/agents") return agentManager.list() as T;
  if (method === "GET" && endpoint === "/api/tasks") return taskScheduler.list() as T;
  if (method === "GET" && endpoint === "/api/config") {
    return {
      tool_profiles: config.get("tool_profiles"),
      bot_roles: config.get("bot_roles"),
    } as T;
  }
  if (method === "PUT" && endpoint === "/api/config") {
    const body: unknown = JSON.parse(typeof options?.body === "string" ? options.body : "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid config");
    for (const [key, value] of Object.entries(body)) {
      if (key !== "tool_profiles" && key !== "bot_roles") throw new Error("Invalid config key");
      config.set(key, value);
    }
    return { success: true } as T;
  }
  const match = /^\/api\/(agents|bots|tasks)(?:\/([^/]+))?$/.exec(endpoint);
  if (!match) throw new Error("Invalid manifest operation");
  const collection = match[1];
  const id = match[2] ? decodeURIComponent(match[2]) : undefined;
  const body: unknown = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
  if (collection === "tasks") {
    if (method === "POST")
      return taskScheduler.create(body as Parameters<typeof taskScheduler.create>[0]) as T;
    if (method === "PUT" && id)
      return (taskScheduler.update(id, body as Parameters<typeof taskScheduler.update>[1]) ??
        null) as T | null;
    throw new Error("Invalid task operation");
  }
  const routes = collection === "agents" ? agentRoutes : botRoutes;
  const key = `${method} /api/${collection}${id ? "/:id" : ""}`;
  const handler = routes[key];
  if (!handler) throw new Error("Invalid manifest operation");
  const result = await handler(body, id ? { id } : undefined);
  return result as T;
};

function submittedManifest(body: unknown): { source: string; manifest: AgentManifest } {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new Error("Manifest is required");
  const input = body as Record<string, unknown>;
  if (typeof input.source !== "string" || !input.source.trim() || input.source.length > 500_000) {
    throw new Error("Manifest must be nonempty and at most 500000 characters");
  }
  return {
    source: input.source,
    manifest: parseAgentManifest(input.source, "manifest.yaml", { allowPromptFiles: false }),
  };
}

function revision(source: string, snapshot: ManifestSnapshot): string {
  const agents = snapshot.agents
    .map((agent) => ({
      id: agent.id,
      name: agent.name,
      type: agent.type,
      model: agent.model,
      provider_id: agent.provider_id,
      provider_pool_id: agent.provider_pool_id,
      fallback_provider_id: agent.fallback_provider_id,
      fallback_model: agent.fallback_model,
      system_prompt: agent.system_prompt,
      tools: agent.tools,
      memory_enabled: agent.memory_enabled,
      config: agent.config,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const bots = snapshot.bots
    .map((bot) => ({
      id: bot.id,
      name: bot.name,
      type: bot.type,
      model: bot.model,
      provider_id: bot.provider_id,
      provider_pool_id: bot.provider_pool_id,
      fallback_provider_id: bot.fallback_provider_id,
      fallback_model: bot.fallback_model,
      system_prompt: bot.system_prompt,
      tools: bot.tools,
      memory_enabled: bot.memory_enabled,
      manifest_key: bot.manifest_key,
      manifest_config: bot.manifest_config,
      role: bot.role,
      title: bot.title,
      description: bot.description,
      hidden: bot.hidden,
      pinned: bot.pinned,
      profile_image: bot.profile_image,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const tasks = snapshot.tasks
    .map((task) => ({
      id: task.id,
      name: task.name,
      agent_id: task.agent_id,
      schedule: task.schedule,
      type: task.type,
      status: task.status,
      config: task.config,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return createHmac("sha256", revisionKey)
    .update(JSON.stringify({ source, agents, bots, tasks, settings: snapshot.settings }))
    .digest("hex");
}

export function createManifestRoutes(fetchAPI: ManifestFetch): Record<string, RouteHandler> {
  let applying = false;
  return {
    "POST /api/agents/manifest/preview": async (body) => {
      const { source, manifest } = submittedManifest(body);
      const snapshot = await loadManifestSnapshot(fetchAPI);
      return {
        success: true,
        plan: planAgentManifest(manifest, snapshot),
        revision: revision(source, snapshot),
      };
    },
    "POST /api/agents/manifest/apply": async (body) => {
      if (applying) throw new Error("A manifest application is already in progress");
      applying = true;
      try {
        const { source, manifest } = submittedManifest(body);
        const input = body as Record<string, unknown>;
        const snapshot = await loadManifestSnapshot(fetchAPI);
        if (typeof input.revision !== "string" || input.revision !== revision(source, snapshot)) {
          throw new Error("Manifest or gateway state changed; preview again before applying");
        }
        const plan = planAgentManifest(manifest, snapshot);
        const applied = await applyAgentManifest(manifest, snapshot, plan, fetchAPI);
        return { success: true, applied };
      } finally {
        applying = false;
      }
    },
    "GET /api/agents/manifest/export": async () => {
      const snapshot = await loadManifestSnapshot(fetchAPI);
      return {
        manifest: exportAgentManifest(snapshot.agents, snapshot.bots, {
          routines: snapshot.tasks,
          tool_profiles: snapshot.settings.tool_profiles as AgentManifest["tool_profiles"],
          bot_roles: snapshot.settings.bot_roles as AgentManifest["bot_roles"],
        }),
      };
    },
  };
}

export const manifestRoutes = createManifestRoutes(manifestFetch);
