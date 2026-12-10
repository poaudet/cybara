---
name: cybara-channel-routing
description: Inspect and configure Cybara channel settings and ordered metadata-based routing to agents.
---

# Cybara Channel Routing

Use when assigning inbound channel conversations to agents or changing routing metadata.

Read the routing section in `docs/agent-configuration.md` and channel API section in `docs/api.md`.

## Discovery

Use `GET /api/channels`, `GET /api/channels/:id`, and `GET /api/agents`. Treat channel config as sensitive: never print tokens, webhook secrets, credentials, or complete config objects. Extract only channel IDs, type, enabled state, routes, and required agent IDs.

## Routing model

Rules live in `channel.config.routes` and are evaluated in order. The first matching rule with an available `agent_id` wins. All fields in a rule must match.

Supported match fields: `chat_type`, `chat_id`, `sender_id`.

`group`, `supergroup`, and `guild` normalize to `group`; `private`, `direct`, and `dm` normalize to `private`. Telegram, Discord, and Slack handlers populate metadata where available. Missing metadata means a rule requiring it will not match. Existing `agent_id`, global `default_agent_id`, and first available agent remain fallbacks.

## Procedure

1. Identify the exact channel and intended agent from read APIs.
2. Verify the agent exists and is usable.
3. Inspect current routes without exposing credentials.
4. Prepare the complete desired ordered `config.routes` list.
5. Update with `PUT /api/channels/:id`; preserve unrelated channel settings and credentials.
6. Read the channel back and verify route order and IDs.
7. Explain precedence and fallback behavior.

Example fragment:

```json
{
  "config": {
    "routes": [
      { "match": { "chat_type": "group" }, "agent_id": "AGENT_ID" },
      { "match": { "sender_id": "SENDER_ID" }, "agent_id": "AGENT_ID" }
    ]
  }
}
```

Use actual IDs returned by the API. Do not create/delete/recredential/enable/disable channels, broaden allowed senders, or weaken channel security unless explicitly requested. Changes redirecting private/operator/group traffic require a clear preview before applying. If merge semantics are unclear, inspect `src/api/channel-routes.ts` and `channelManager.update` before writing.
