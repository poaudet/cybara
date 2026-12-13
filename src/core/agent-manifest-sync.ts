import {
  buildAgentManifestPayload,
  buildBotManifestPayload,
  buildRoutineManifestPayload,
  diffAgentManifest,
  diffBotManifest,
  diffRoutineManifest,
  manifestKey,
  manifestValuesEqual,
  routineManifestKey,
  type AgentManifest,
  type ExistingManifestAgent,
  type ExistingManifestBot,
  type ExistingManifestRoutine,
  type ManifestOperation,
} from "./agent-manifest";

export type ManifestFetch = <T>(endpoint: string, options?: RequestInit) => Promise<T | null>;

export interface ManifestSnapshot {
  agents: ExistingManifestAgent[];
  bots: ExistingManifestBot[];
  tasks: ExistingManifestRoutine[];
  settings: Record<string, unknown>;
}

export interface ManifestPlan {
  agents: ManifestOperation[];
  bots: ManifestOperation[];
  routines: ManifestOperation[];
  settings: ManifestOperation[];
}

export async function loadManifestSnapshot(fetchAPI: ManifestFetch): Promise<ManifestSnapshot> {
  const [agents, botsResponse, tasks, settings] = await Promise.all([
    fetchAPI<ExistingManifestAgent[]>("/api/agents"),
    fetchAPI<{ bots: ExistingManifestBot[] }>("/api/bots"),
    fetchAPI<ExistingManifestRoutine[]>("/api/tasks"),
    fetchAPI<Record<string, unknown>>("/api/config"),
  ]);
  if (
    !Array.isArray(agents) ||
    !Array.isArray(botsResponse?.bots) ||
    !Array.isArray(tasks) ||
    !settings ||
    typeof settings !== "object"
  ) {
    throw new Error("Failed to retrieve agents, bots, tasks, and configuration");
  }
  return { agents, bots: botsResponse.bots, tasks, settings };
}

function agentIds(snapshot: ManifestSnapshot): Map<string, string> {
  const ids = new Map<string, string>();
  for (const agent of snapshot.agents) {
    const key = manifestKey(agent);
    if (key) ids.set(key, agent.id);
  }
  for (const bot of snapshot.bots) if (bot.manifest_key) ids.set(bot.manifest_key, bot.id);
  return ids;
}

export function planAgentManifest(
  manifest: AgentManifest,
  snapshot: ManifestSnapshot
): ManifestPlan {
  const settings: ManifestOperation[] = [];
  for (const field of ["tool_profiles", "bot_roles"] as const) {
    const desired = manifest[field];
    if (desired === undefined || manifestValuesEqual(snapshot.settings[field], desired)) continue;
    settings.push({
      action: snapshot.settings[field] === undefined ? "create" : "update",
      key: field,
      name: field === "tool_profiles" ? "Custom tool profiles" : "Custom bot roles",
      changes: [field],
    });
  }
  return {
    agents: diffAgentManifest(manifest, snapshot.agents),
    bots: diffBotManifest(manifest, snapshot.bots),
    routines: diffRoutineManifest(manifest, snapshot.tasks, agentIds(snapshot)),
    settings,
  };
}

async function writeManifestRecord(
  fetchAPI: ManifestFetch,
  endpoint: string,
  method: "POST" | "PUT",
  payload: Record<string, unknown>,
  label: string
): Promise<void> {
  const result = await fetchAPI<unknown>(endpoint, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (
    !result ||
    (typeof result === "object" &&
      result !== null &&
      (("success" in result && result.success === false) || "error" in result))
  ) {
    throw new Error(`Failed to update ${label}`);
  }
}

export async function applyAgentManifest(
  manifest: AgentManifest,
  snapshot: ManifestSnapshot,
  plan: ManifestPlan,
  fetchAPI: ManifestFetch
): Promise<number> {
  let applied = 0;
  const agents = new Map(snapshot.agents.map((agent) => [manifestKey(agent), agent]));
  for (const entry of manifest.agents) {
    if (plan.agents.find((operation) => operation.key === entry.key)?.action === "unchanged")
      continue;
    const existing = agents.get(entry.key);
    await writeManifestRecord(
      fetchAPI,
      existing ? `/api/agents/${encodeURIComponent(existing.id)}` : "/api/agents",
      existing ? "PUT" : "POST",
      buildAgentManifestPayload(entry, existing),
      `manifest agent ${entry.key}`
    );
    applied++;
  }
  if (plan.settings.length) {
    const updates: Record<string, unknown> = {};
    if (manifest.tool_profiles !== undefined) updates.tool_profiles = manifest.tool_profiles;
    if (manifest.bot_roles !== undefined) updates.bot_roles = manifest.bot_roles;
    await writeManifestRecord(fetchAPI, "/api/config", "PUT", updates, "global configuration");
    applied += plan.settings.length;
  }
  const bots = new Map(snapshot.bots.map((bot) => [bot.manifest_key, bot]));
  for (const entry of manifest.bots) {
    if (plan.bots.find((operation) => operation.key === entry.key)?.action === "unchanged")
      continue;
    const existing = bots.get(entry.key);
    await writeManifestRecord(
      fetchAPI,
      existing ? `/api/bots/${encodeURIComponent(existing.id)}` : "/api/bots",
      existing ? "PUT" : "POST",
      buildBotManifestPayload(entry, existing),
      `manifest bot ${entry.key}`
    );
    applied++;
  }
  const [refreshedAgents, refreshedBots] = await Promise.all([
    fetchAPI<ExistingManifestAgent[]>("/api/agents"),
    fetchAPI<{ bots: ExistingManifestBot[] }>("/api/bots"),
  ]);
  if (!Array.isArray(refreshedAgents) || !Array.isArray(refreshedBots?.bots)) {
    throw new Error("Failed to refresh agent records before routine sync");
  }
  const ids = agentIds({ ...snapshot, agents: refreshedAgents, bots: refreshedBots.bots });
  const tasks = new Map(snapshot.tasks.map((task) => [routineManifestKey(task), task]));
  for (const entry of manifest.routines ?? []) {
    if (plan.routines.find((operation) => operation.key === entry.key)?.action === "unchanged")
      continue;
    const agentId = ids.get(entry.agent);
    if (!agentId) throw new Error(`Routine ${entry.key} references an unprovisioned agent`);
    const existing = tasks.get(entry.key);
    await writeManifestRecord(
      fetchAPI,
      existing ? `/api/tasks/${encodeURIComponent(existing.id)}` : "/api/tasks",
      existing ? "PUT" : "POST",
      buildRoutineManifestPayload(entry, agentId, existing),
      `manifest routine ${entry.key}`
    );
    applied++;
  }
  return applied;
}
