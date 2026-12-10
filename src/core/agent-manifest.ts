import { existsSync, readFileSync, realpathSync } from "fs";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "path";
import { z } from "zod";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

const agentTypes = ["main", "research", "coder", "planner", "ops", "subagent", "worker"] as const;
const keyPattern = /^[a-z0-9][a-z0-9._-]{0,79}$/;

const AgentEntrySchema = z.object({
  key: z.string().regex(keyPattern),
  name: z.string().trim().min(1).max(120),
  type: z.enum(agentTypes).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  provider_id: z.string().trim().min(1).max(200).optional(),
  provider_pool_id: z.string().trim().min(1).max(200).optional(),
  fallback_provider_id: z.string().trim().min(1).max(200).optional(),
  system_prompt: z.string().optional(),
  system_prompt_file: z.string().trim().min(1).optional(),
  memory_enabled: z.boolean().optional(),
  tools: z.array(z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    input_schema: z.record(z.string(), z.unknown()).optional(),
    handler: z.string().optional(),
  })).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
}).strict().refine((entry) => !(entry.system_prompt !== undefined && entry.system_prompt_file !== undefined), {
  message: "Use system_prompt or system_prompt_file, not both",
});

const AgentDefaultsSchema = z.object({
  type: z.enum(agentTypes).optional(),
  model: z.string().trim().min(1).max(200).optional(),
  provider_id: z.string().trim().min(1).max(200).optional(),
  provider_pool_id: z.string().trim().min(1).max(200).optional(),
  fallback_provider_id: z.string().trim().min(1).max(200).optional(),
  system_prompt: z.string().optional(),
  system_prompt_file: z.string().trim().min(1).optional(),
  memory_enabled: z.boolean().optional(),
  tools: z.array(z.object({
    name: z.string().min(1),
    description: z.string().optional(),
    input_schema: z.record(z.string(), z.unknown()).optional(),
    handler: z.string().optional(),
  })).optional(),
  config: z.record(z.string(), z.unknown()).optional(),
}).strict().refine((entry) => !(entry.system_prompt !== undefined && entry.system_prompt_file !== undefined), {
  message: "Use system_prompt or system_prompt_file, not both",
});

const ManifestSchema = z.object({
  version: z.literal(1),
  defaults: AgentDefaultsSchema.optional(),
  agents: z.array(AgentEntrySchema).default([]),
}).strict().superRefine((manifest, context) => {
  const keys = new Set<string>();
  for (const [index, agent] of manifest.agents.entries()) {
    if (keys.has(agent.key)) {
      context.addIssue({ code: "custom", path: ["agents", index, "key"], message: "Duplicate manifest key: " + agent.key });
    }
    keys.add(agent.key);
  }
});

export type AgentManifestEntry = z.infer<typeof AgentEntrySchema>;
export type AgentManifest = z.infer<typeof ManifestSchema>;

export interface ExistingManifestAgent {
  id: string;
  name: string;
  type?: string;
  model?: string;
  provider_id?: string;
  provider_pool_id?: string;
  fallback_provider_id?: string;
  system_prompt?: string;
  tools?: AgentManifestEntry["tools"];
  memory_enabled?: boolean;
  config?: Record<string, unknown>;
}

export interface ManifestOperation {
  action: "create" | "update" | "unchanged";
  key: string;
  name: string;
  id?: string;
  changes?: string[];
}

function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function deepMerge(base: Record<string, unknown>, updates: Record<string, unknown>): Record<string, unknown> {
  const result = { ...base };
  for (const [key, value] of Object.entries(updates)) {
    const current = result[key];
    result[key] = value && typeof value === "object" && !Array.isArray(value) && current && typeof current === "object" && !Array.isArray(current)
      ? deepMerge(objectRecord(current), objectRecord(value))
      : value;
  }
  return result;
}

function normalized(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(normalized).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => JSON.stringify(key) + ":" + normalized(item)).join(",") + "}";
  }
  return JSON.stringify(value) ?? String(value);
}

function isWithinDirectory(root: string, target: string): boolean {
  const path = relative(root, target);
  return path === "" || (path !== ".." && !path.startsWith(".." + sep) && !isAbsolute(path));
}

function resolvePromptFile(file: string, manifestPath: string): string {
  if (isAbsolute(file)) throw new Error("Prompt file must be relative to the manifest: " + file);
  const root = realpathSync(dirname(manifestPath));
  const target = resolve(root, file);
  if (!isWithinDirectory(root, target)) {
    throw new Error("Prompt file escapes the manifest directory: " + file);
  }
  if (!existsSync(target)) throw new Error("Prompt file not found: " + target);
  const realTarget = realpathSync(target);
  if (!isWithinDirectory(root, realTarget)) {
    throw new Error("Prompt file escapes the manifest directory: " + file);
  }
  return readFileSync(realTarget, "utf8");
}

export function parseAgentManifest(source: string, filePath: string): AgentManifest {
  const extension = extname(filePath).toLowerCase();
  if (![".json", ".yaml", ".yml"].includes(extension)) {
    throw new Error("Manifest file must use .yaml, .yml, or .json");
  }
  const parsed: unknown = extension === ".json" ? JSON.parse(source) : parseYaml(source);
  const manifest = ManifestSchema.parse(parsed);
  return {
    ...manifest,
    agents: manifest.agents.map((entry) => {
      const merged = { ...manifest.defaults, ...entry };
      if (entry.system_prompt !== undefined) delete merged.system_prompt_file;
      if (entry.system_prompt_file !== undefined) delete merged.system_prompt;
      return {
        ...merged,
        system_prompt: merged.system_prompt_file
          ? resolvePromptFile(merged.system_prompt_file, filePath)
          : merged.system_prompt,
      };
    }),
  };
}

export function readAgentManifest(filePath: string): AgentManifest {
  if (!existsSync(filePath)) throw new Error("Manifest not found: " + filePath);
  return parseAgentManifest(readFileSync(filePath, "utf8"), filePath);
}

export function manifestKey(agent: ExistingManifestAgent): string | undefined {
  const metadata = objectRecord(objectRecord(agent.config)._cybara_manifest);
  return typeof metadata.key === "string" ? metadata.key : undefined;
}

function entryPayload(entry: AgentManifestEntry, existing?: ExistingManifestAgent): Record<string, unknown> {
  const config = deepMerge(objectRecord(existing?.config), objectRecord(entry.config));
  config._cybara_manifest = { key: entry.key, kind: "agent", version: 1 };
  const payload: Record<string, unknown> = { name: entry.name, config };
  for (const field of ["type", "model", "provider_id", "provider_pool_id", "fallback_provider_id", "system_prompt", "tools", "memory_enabled"] as const) {
    if (entry[field] !== undefined) payload[field] = entry[field];
  }
  return payload;
}

export function diffAgentManifest(manifest: AgentManifest, existingAgents: ExistingManifestAgent[]): ManifestOperation[] {
  const managed = new Map<string, ExistingManifestAgent>();
  for (const agent of existingAgents) {
    const key = manifestKey(agent);
    if (!key) continue;
    if (managed.has(key)) throw new Error("Duplicate managed agent manifest key in database: " + key);
    managed.set(key, agent);
  }
  return manifest.agents.map((entry) => {
    const existing = managed.get(entry.key);
    if (!existing) return { action: "create", key: entry.key, name: entry.name };
    const desired = entryPayload(entry, existing);
    const changes = Object.entries(desired)
      .filter(([field, value]) => normalized((existing as unknown as Record<string, unknown>)[field]) !== normalized(value))
      .map(([field]) => field);
    return changes.length
      ? { action: "update", key: entry.key, name: entry.name, id: existing.id, changes }
      : { action: "unchanged", key: entry.key, name: entry.name, id: existing.id };
  });
}

export function buildAgentManifestPayload(entry: AgentManifestEntry, existing?: ExistingManifestAgent): Record<string, unknown> {
  return entryPayload(entry, existing);
}

function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !/(api.?key|access.?token|refresh.?token|secret|password|credential|authorization|private.?key|mnemonic|seed.?phrase)/i.test(key))
    .map(([key, item]) => [key, redactSecrets(item)]));
}

export function exportAgentManifest(agents: ExistingManifestAgent[]): AgentManifest {
  const regularAgents = agents.filter((agent) => !objectRecord(agent.config).bot_mode);
  return {
    version: 1,
    agents: regularAgents.map((agent) => {
      const key = manifestKey(agent) || (agent.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "agent") + "-" + agent.id.slice(0, 8);
      const config = redactSecrets(objectRecord(agent.config)) as Record<string, unknown>;
      delete config._cybara_manifest;
      const entry: AgentManifestEntry = {
        key,
        name: agent.name,
        memory_enabled: agent.memory_enabled,
        config,
        ...(agent.type ? { type: agent.type as AgentManifestEntry["type"] } : {}),
        ...(agent.model ? { model: agent.model } : {}),
        ...(agent.provider_id ? { provider_id: agent.provider_id } : {}),
        ...(agent.provider_pool_id ? { provider_pool_id: agent.provider_pool_id } : {}),
        ...(agent.fallback_provider_id ? { fallback_provider_id: agent.fallback_provider_id } : {}),
        ...(agent.tools ? { tools: agent.tools } : {}),
      };
      return entry;
    }),
  };
}

export function stringifyAgentManifest(manifest: AgentManifest, filePath: string): string {
  return extname(filePath).toLowerCase() === ".json"
    ? JSON.stringify(manifest, null, 2) + "\n"
    : stringifyYaml(manifest, { lineWidth: 100 });
}

export function manifestDefaultPath(baseDir: string): string {
  return join(baseDir, "agents", "manifest.yaml");
}
