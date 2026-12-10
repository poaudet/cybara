import { chmodSync, mkdirSync, writeFileSync } from "fs";
import { dirname, resolve } from "path";
import { configDir } from "../../core/paths";
import {
  buildAgentManifestPayload,
  buildBotManifestPayload,
  diffAgentManifest,
  diffBotManifest,
  exportAgentManifest,
  manifestDefaultPath,
  manifestValuesEqual,
  readAgentManifest,
  stringifyAgentManifest,
  type ExistingManifestAgent,
  type ExistingManifestBot,
  type ManifestOperation,
  type AgentManifest,
} from "../../core/agent-manifest";
import { getFlagValue, hasFlag } from "./args";

type AgentManifestCommandSettings = Pick<AgentManifest, "tool_profiles" | "bot_roles">;

interface AgentManifestCommandOptions {
  fetchAPI: <T>(endpoint: string, options?: RequestInit) => Promise<T | null>;
}

function manifestPath(args: string[]): string {
  return resolve(getFlagValue(args, "--file") || manifestDefaultPath(configDir));
}

function printOperations(operations: ManifestOperation[], label = "agent"): void {
  for (const operation of operations) {
    const details = operation.changes?.length ? " (" + operation.changes.join(", ") + ")" : "";
    console.log(
      operation.action.padEnd(9) +
        " " +
        label +
        ":" +
        operation.key +
        " — " +
        operation.name +
        details
    );
  }
  console.log(
    "\n" +
      operations.filter((item) => item.action === "create").length +
      " create, " +
      operations.filter((item) => item.action === "update").length +
      " update, " +
      operations.filter((item) => item.action === "unchanged").length +
      " unchanged"
  );
}

async function getAgents(
  fetchAPI: AgentManifestCommandOptions["fetchAPI"]
): Promise<ExistingManifestAgent[] | null> {
  const agents = await fetchAPI<ExistingManifestAgent[]>("/api/agents");
  return Array.isArray(agents) ? agents : null;
}

async function getBots(
  fetchAPI: AgentManifestCommandOptions["fetchAPI"]
): Promise<ExistingManifestBot[] | null> {
  const response = await fetchAPI<{ bots: ExistingManifestBot[] }>("/api/bots");
  return Array.isArray(response?.bots) ? response.bots : null;
}

async function getConfig(
  fetchAPI: AgentManifestCommandOptions["fetchAPI"]
): Promise<Record<string, unknown> | null> {
  const response = await fetchAPI<Record<string, unknown>>("/api/config");
  return response && typeof response === "object" ? response : null;
}

export async function runAgentManifestCommand(
  args: string[],
  options: AgentManifestCommandOptions
): Promise<void> {
  const action = args[0] || "help";
  const path = manifestPath(args);
  if (action === "help") {
    console.log("cybara agents validate [--file PATH]");
    console.log("cybara agents diff [--file PATH]");
    console.log("cybara agents sync --apply [--file PATH]");
    console.log("cybara agents export [--file PATH]");
    return;
  }
  if (action === "validate") {
    const manifest = readAgentManifest(path);
    console.log("Valid manifest: " + path);
    console.log(
      manifest.agents.length +
        " agent definitions, " +
        manifest.bots.length +
        " bot definitions, " +
        Object.keys(manifest.tool_profiles ?? {}).length +
        " tool profiles, " +
        Object.keys(manifest.bot_roles ?? {}).length +
        " bot roles"
    );
    return;
  }
  if (action === "export") {
    const agents = await getAgents(options.fetchAPI);
    const bots = await getBots(options.fetchAPI);
    const settings = await getConfig(options.fetchAPI);
    if (!agents || !bots || !settings)
      throw new Error("Failed to retrieve agents, bots, and configuration from the Cybara API");
    const manifest = exportAgentManifest(agents, bots, {
      tool_profiles: settings.tool_profiles as AgentManifestCommandSettings["tool_profiles"],
      bot_roles: settings.bot_roles as AgentManifestCommandSettings["bot_roles"],
    });
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, stringifyAgentManifest(manifest, path), { mode: 0o600 });
    try {
      chmodSync(path, 0o600);
    } catch {}
    console.log(
      "Exported " +
        manifest.agents.length +
        " agents and " +
        manifest.bots.length +
        " bots to " +
        path
    );
    return;
  }
  if (action !== "diff" && action !== "sync") throw new Error("Unknown agents command: " + action);
  const manifest = readAgentManifest(path);
  const agents = await getAgents(options.fetchAPI);
  const bots = await getBots(options.fetchAPI);
  const settings = await getConfig(options.fetchAPI);
  if (!agents || !bots || !settings)
    throw new Error("Failed to retrieve agents, bots, and configuration from the Cybara API");
  const operations = diffAgentManifest(manifest, agents);
  const botOperations = diffBotManifest(manifest, bots);
  printOperations(operations, "agent");
  printOperations(botOperations, "bot");
  const settingsOperations: ManifestOperation[] = [];
  for (const field of ["tool_profiles", "bot_roles"] as const) {
    const desired = manifest[field];
    if (desired === undefined || manifestValuesEqual(settings[field], desired)) continue;
    settingsOperations.push({
      action: settings[field] === undefined ? "create" : "update",
      key: field,
      name: field === "tool_profiles" ? "Custom tool profiles" : "Custom bot roles",
      changes: [field],
    });
  }
  printOperations(settingsOperations, "global");
  if (action === "diff") return;
  if (!hasFlag(args, "--apply", "--yes", "-y")) {
    console.log("\nNo changes applied. Re-run with --apply to reconcile the manifest.");
    return;
  }
  const byKey = new Map<string, ExistingManifestAgent>();
  for (const agent of agents) {
    const metadata = agent.config?._cybara_manifest;
    if (metadata && typeof metadata === "object" && "key" in metadata)
      byKey.set(String(metadata.key), agent);
  }
  let applied = 0;
  for (const entry of manifest.agents) {
    const existing = byKey.get(entry.key);
    const operation = operations.find((item) => item.key === entry.key);
    if (!operation || operation.action === "unchanged") continue;
    const payload = buildAgentManifestPayload(entry, existing);
    const endpoint = existing ? "/api/agents/" + encodeURIComponent(existing.id) : "/api/agents";
    const result = await options.fetchAPI<unknown>(endpoint, {
      method: existing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!result)
      throw new Error(
        "Failed to " + (existing ? "update" : "create") + " manifest agent " + entry.key
      );
    applied += 1;
  }
  if (settingsOperations.length > 0) {
    const configUpdate: Record<string, unknown> = {};
    if (manifest.tool_profiles !== undefined) configUpdate.tool_profiles = manifest.tool_profiles;
    if (manifest.bot_roles !== undefined) configUpdate.bot_roles = manifest.bot_roles;
    const result = await options.fetchAPI<unknown>("/api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(configUpdate),
    });
    if (!result) throw new Error("Failed to update manifest-managed global configuration");
    applied += settingsOperations.length;
  }
  const botsByKey = new Map<string, ExistingManifestBot>();
  for (const bot of bots) if (bot.manifest_key) botsByKey.set(bot.manifest_key, bot);
  for (const entry of manifest.bots) {
    const existing = botsByKey.get(entry.key);
    const operation = botOperations.find((item) => item.key === entry.key);
    if (!operation || operation.action === "unchanged") continue;
    const payload = buildBotManifestPayload(entry, existing);
    const endpoint = existing ? "/api/bots/" + encodeURIComponent(existing.id) : "/api/bots";
    const result = await options.fetchAPI<unknown>(endpoint, {
      method: existing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!result)
      throw new Error(
        "Failed to " + (existing ? "update" : "create") + " manifest bot " + entry.key
      );
    applied += 1;
  }
  console.log(
    "\nApplied " +
      applied +
      " changes across agents, bots, and global configuration. Unlisted records were left untouched."
  );
}
