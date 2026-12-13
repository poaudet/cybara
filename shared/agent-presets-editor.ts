export type AgentPresetKind = "tool_profiles" | "bot_roles";

export function presetText(config: Record<string, unknown>, kind: AgentPresetKind): string {
  return JSON.stringify(config[kind] ?? {}, null, 2);
}

export function parsePresetText(text: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Presets must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}
