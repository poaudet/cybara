import { config } from "../config";
import { tables, type Channel } from "../database";
import { isModelRouterEnabled } from "../router";

interface SelectableAgent {
  id: string;
}

export const CHANNEL_AGENT_ID_KEY = "agent_id";
export const CHANNEL_MODEL_ROUTER_KEY = "use_model_router";

export interface ChannelAgentRoutingMetadata {
  chatType?: string;
  chatId?: string;
  senderId?: string;
}

export interface ChannelAgentRouting {
  agentId?: string;
  useModelRouter: boolean;
}

export function parseChannelConfig(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function normalizeChannelAgentId(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function configuredChannelAgentId(channelId?: string): string | undefined {
  if (!channelId) return undefined;
  const channel = tables.channels.get(channelId) as Channel | undefined;
  if (!channel) return undefined;
  return normalizeChannelAgentId(parseChannelConfig(channel.config)[CHANNEL_AGENT_ID_KEY]);
}

export function configuredChannelUsesModelRouter(channelId?: string): boolean {
  if (!channelId) return false;
  const channel = tables.channels.get(channelId) as Channel | undefined;
  if (!channel) return false;
  return parseChannelConfig(channel.config)[CHANNEL_MODEL_ROUTER_KEY] === true;
}

function normalizedMetadata(value: unknown, field?: string): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  let result = String(value).trim().toLowerCase();
  if (!result || result.length > 256 || /[\u0000-\u001f\u007f]/.test(result)) return undefined;
  if (field === "chat_type") {
    if (["group", "supergroup", "guild"].includes(result)) result = "group";
    else if (["private", "direct", "dm"].includes(result)) result = "private";
    else if (result !== "channel") return undefined;
  }
  return result;
}

function matchingRouteAgentId(
  channelId: string | undefined,
  metadata: ChannelAgentRoutingMetadata,
  availableIds: Set<string>
): string | undefined {
  if (!channelId) return undefined;
  const channel = tables.channels.get(channelId) as Channel | undefined;
  if (!channel) return undefined;
  const routes = parseChannelConfig(channel.config).routes;
  if (!Array.isArray(routes)) return undefined;

  for (const route of routes) {
    if (!route || typeof route !== "object" || Array.isArray(route)) continue;
    const item = route as Record<string, unknown>;
    const match = item.match;
    if (!match || typeof match !== "object" || Array.isArray(match)) continue;
    const conditions = match as Record<string, unknown>;
    const keys = Object.keys(conditions);
    if (
      keys.length === 0 ||
      keys.some((key) => !["chat_type", "chat_id", "sender_id"].includes(key))
    ) {
      continue;
    }
    const matches = keys.every((key) => {
      const expected = normalizedMetadata(conditions[key], key);
      const actual = normalizedMetadata(
        key === "chat_type"
          ? metadata.chatType
          : key === "chat_id"
            ? metadata.chatId
            : metadata.senderId,
        key
      );
      return expected !== undefined && actual !== undefined && expected === actual;
    });
    const agentId = normalizedMetadata(item.agent_id);
    if (matches && agentId && availableIds.has(agentId)) return agentId;
  }
  return undefined;
}

export function resolveChannelAgentId(
  channelId: string | undefined,
  agents: SelectableAgent[],
  metadata: ChannelAgentRoutingMetadata = {}
): string | undefined {
  const availableIds = new Set(agents.map((agent) => agent.id));
  const routeAgentId = matchingRouteAgentId(channelId, metadata, availableIds);
  if (routeAgentId && availableIds.has(routeAgentId)) return routeAgentId;

  const channelAgentId = configuredChannelAgentId(channelId);
  if (channelAgentId && availableIds.has(channelAgentId)) return channelAgentId;

  const defaultAgentId = normalizeChannelAgentId(config.get<string>("default_agent_id"));
  if (defaultAgentId && availableIds.has(defaultAgentId)) return defaultAgentId;

  return agents[0]?.id;
}

export function resolveChannelAgentRouting(
  channelId: string | undefined,
  agents: SelectableAgent[],
  metadata: ChannelAgentRoutingMetadata = {}
): ChannelAgentRouting {
  return {
    agentId: resolveChannelAgentId(channelId, agents, metadata),
    useModelRouter: configuredChannelUsesModelRouter(channelId) && isModelRouterEnabled(),
  };
}

export function setChannelAgentId(channelId: string, agentId?: string): boolean {
  const channel = tables.channels.get(channelId) as Channel | undefined;
  if (!channel) return false;

  const normalizedAgentId = normalizeChannelAgentId(agentId);
  if (normalizedAgentId && !tables.agents.get(normalizedAgentId)) return false;

  const nextConfig = parseChannelConfig(channel.config);
  if (normalizedAgentId) {
    nextConfig[CHANNEL_AGENT_ID_KEY] = normalizedAgentId;
  } else {
    delete nextConfig[CHANNEL_AGENT_ID_KEY];
  }
  nextConfig[CHANNEL_MODEL_ROUTER_KEY] = false;
  tables.channels.update(channelId, { config: nextConfig });
  return true;
}

export function setChannelModelRouter(channelId: string): boolean {
  const channel = tables.channels.get(channelId) as Channel | undefined;
  if (!channel || !isModelRouterEnabled()) return false;
  const nextConfig = parseChannelConfig(channel.config);
  nextConfig[CHANNEL_MODEL_ROUTER_KEY] = true;
  tables.channels.update(channelId, { config: nextConfig });
  return true;
}
