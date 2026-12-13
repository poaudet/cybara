const BUILTIN_PROFILES = [
  "full",
  "coding",
  "research",
  "safe",
  "mcp_operator",
  "planning",
  "ops",
  "conversation",
];

export function availableToolProfiles(config: unknown, current?: string): string[] {
  const record =
    config && typeof config === "object" && !Array.isArray(config)
      ? (config as Record<string, unknown>)
      : {};
  const profiles = record.tool_profiles;
  const custom =
    profiles && typeof profiles === "object" && !Array.isArray(profiles)
      ? Object.keys(profiles)
      : [];
  return [...new Set([...BUILTIN_PROFILES, ...custom, ...(current ? [current] : [])])];
}
