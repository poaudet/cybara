import { chmodSync, mkdirSync, writeFileSync } from "fs";
import { dirname, resolve } from "path";
import { configDir } from "../../core/paths";
import {
  exportAgentManifest,
  manifestDefaultPath,
  readAgentManifest,
  stringifyAgentManifest,
  type AgentManifest,
  type ManifestOperation,
} from "../../core/agent-manifest";
import {
  applyAgentManifest,
  loadManifestSnapshot,
  planAgentManifest,
  type ManifestFetch,
} from "../../core/agent-manifest-sync";
import { getFlagValue, hasFlag } from "./args";

interface AgentManifestCommandOptions {
  fetchAPI: ManifestFetch;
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
        " bot roles, " +
        Object.keys(manifest.templates ?? {}).length +
        " templates, " +
        (manifest.routines ?? []).length +
        " routines"
    );
    return;
  }
  if (!["export", "diff", "sync"].includes(action))
    throw new Error("Unknown agents command: " + action);
  const manifest = action === "export" ? null : readAgentManifest(path);
  const snapshot = await loadManifestSnapshot(options.fetchAPI);
  if (action === "export") {
    const exported = exportAgentManifest(snapshot.agents, snapshot.bots, {
      routines: snapshot.tasks,
      tool_profiles: snapshot.settings.tool_profiles as AgentManifest["tool_profiles"],
      bot_roles: snapshot.settings.bot_roles as AgentManifest["bot_roles"],
    });
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, stringifyAgentManifest(exported, path), { mode: 0o600 });
    try {
      chmodSync(path, 0o600);
    } catch {}
    console.log(
      "Exported " +
        exported.agents.length +
        " agents and " +
        exported.bots.length +
        " bots to " +
        path
    );
    return;
  }
  if (!manifest) throw new Error("Manifest is required");
  const plan = planAgentManifest(manifest, snapshot);
  printOperations(plan.agents, "agent");
  printOperations(plan.bots, "bot");
  printOperations(plan.routines, "routine");
  printOperations(plan.settings, "global");
  if (action === "diff") return;
  if (!hasFlag(args, "--apply", "--yes", "-y")) {
    console.log("\nNo changes applied. Re-run with --apply to reconcile the manifest.");
    return;
  }
  const applied = await applyAgentManifest(manifest, snapshot, plan, options.fetchAPI);
  console.log(
    "\nApplied " +
      applied +
      " changes across agents, bots, routines, and global configuration. Unlisted records were left untouched."
  );
}
