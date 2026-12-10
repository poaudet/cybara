import { chmodSync, mkdirSync, writeFileSync } from "fs";
import { dirname, resolve } from "path";
import { configDir } from "../../core/paths";
import {
  buildAgentManifestPayload,
  diffAgentManifest,
  exportAgentManifest,
  manifestDefaultPath,
  readAgentManifest,
  stringifyAgentManifest,
  type ExistingManifestAgent,
} from "../../core/agent-manifest";
import { getFlagValue, hasFlag } from "./args";

interface AgentManifestCommandOptions {
  fetchAPI: <T>(endpoint: string, options?: RequestInit) => Promise<T | null>;
}

function manifestPath(args: string[]): string {
  return resolve(getFlagValue(args, "--file") || manifestDefaultPath(configDir));
}

function printOperations(operations: ReturnType<typeof diffAgentManifest>): void {
  for (const operation of operations) {
    const details = operation.changes?.length ? " (" + operation.changes.join(", ") + ")" : "";
    console.log(operation.action.padEnd(9) + " " + operation.key + " — " + operation.name + details);
  }
  console.log("\n" + operations.filter((item) => item.action === "create").length + " create, " + operations.filter((item) => item.action === "update").length + " update, " + operations.filter((item) => item.action === "unchanged").length + " unchanged");
}

async function getAgents(fetchAPI: AgentManifestCommandOptions["fetchAPI"]): Promise<ExistingManifestAgent[] | null> {
  const agents = await fetchAPI<ExistingManifestAgent[]>("/api/agents");
  return Array.isArray(agents) ? agents : null;
}

export async function runAgentManifestCommand(args: string[], options: AgentManifestCommandOptions): Promise<void> {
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
    console.log(manifest.agents.length + " agent definitions");
    return;
  }
  if (action === "export") {
    const agents = await getAgents(options.fetchAPI);
    if (!agents) throw new Error("Failed to retrieve agents from the Cybara API");
    const manifest = exportAgentManifest(agents);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, stringifyAgentManifest(manifest, path), { mode: 0o600 });
    try {
      chmodSync(path, 0o600);
    } catch {}
    console.log("Exported " + manifest.agents.length + " agents to " + path);
    return;
  }
  if (action !== "diff" && action !== "sync") throw new Error("Unknown agents command: " + action);
  const manifest = readAgentManifest(path);
  const agents = await getAgents(options.fetchAPI);
  if (!agents) throw new Error("Failed to retrieve agents from the Cybara API");
  const operations = diffAgentManifest(manifest, agents);
  printOperations(operations);
  if (action === "diff") return;
  if (!hasFlag(args, "--apply", "--yes", "-y")) {
    console.log("\nNo changes applied. Re-run with --apply to reconcile the manifest.");
    return;
  }
  const byKey = new Map<string, ExistingManifestAgent>();
  for (const agent of agents) {
    const metadata = agent.config?._cybara_manifest;
    if (metadata && typeof metadata === "object" && "key" in metadata) byKey.set(String(metadata.key), agent);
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
    if (!result) throw new Error("Failed to " + (existing ? "update" : "create") + " manifest agent " + entry.key);
    applied += 1;
  }
  console.log("\nApplied " + applied + " changes. Unlisted agents were left untouched.");
}
