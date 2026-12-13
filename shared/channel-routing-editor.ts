export function parseChannelRoutes(value: string): Array<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error("Routes must be a JSON array.");
  for (const route of parsed) {
    if (!route || typeof route !== "object" || Array.isArray(route)) {
      throw new Error("Each route must be an object.");
    }
    const item: Record<string, unknown> = route;
    if (typeof item.agent_id !== "string" || !item.agent_id.trim()) {
      throw new Error("Each route needs an agent_id.");
    }
    if (!item.match || typeof item.match !== "object" || Array.isArray(item.match)) {
      throw new Error("Each route needs a match object.");
    }
    const match = item.match as Record<string, unknown>;
    const entries = Object.entries(match);
    if (
      entries.length === 0 ||
      entries.some(
        ([key, field]) =>
          !["chat_type", "chat_id", "sender_id"].includes(key) ||
          (typeof field !== "string" && typeof field !== "number") ||
          !String(field).trim() ||
          String(field).trim().length > 256 ||
          /[\u0000-\u001f\u007f]/.test(String(field)) ||
          (key === "chat_type" &&
            !["group", "supergroup", "guild", "private", "direct", "dm", "channel"].includes(
              String(field).trim().toLowerCase()
            ))
      )
    ) {
      throw new Error("Use nonempty chat_type, chat_id, or sender_id match fields.");
    }
  }
  return parsed;
}
