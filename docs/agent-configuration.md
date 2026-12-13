# Agent and bot configuration

Cybara keeps runtime records in SQLite. Configuration presets are stored in the global configuration table and can be version-controlled through the existing configuration API.

## Custom tool profiles

Define `tool_profiles` at the root of the agent manifest, or set them through `PUT /api/config`:

```json
{
  "tool_profiles": {
    "mcp_only": {
      "toolsets": ["discovery"],
      "mcp": { "enabled": true, "allow": ["web-crawler", "research-tools"], "deny": [] },
      "skills": { "enabled": false }
    },
    "web_research": {
      "toolsets": ["web", "files", "memory"],
      "mcp": { "enabled": false },
      "skills": { "enabled": false },
      "tools": { "deny": ["web_search"] }
    }
  }
}
```

Assign a profile to an agent or bot with `config.tool_profile`. Supported toolsets are:

- `files`, `process`, `web`, `memory`, `sessions`, `artifacts`
- `wallet`, `channels`, `connectors`, `media`, `skills`, `language`
- `planning`, `discovery`, `automation`, `platform`, `orchestration`

A custom profile's `tools.allow` and `tools.deny` lists further restrict its selected toolsets. `mcp.enabled` and `skills.enabled` independently control dynamic MCP and skill discovery. MCP is disabled unless explicitly enabled. When enabled, an omitted MCP allowlist permits any server, an empty allowlist permits none, and the denylist always takes precedence. MCP allow and deny entries use stable server IDs, not display names. Skills are enabled by default for custom profiles and can be disabled explicitly. The existing agent policy resolver still applies global tool availability, explicit agent tool selections, per-agent allow/deny policy, disabled toolsets, inherited restrictions, and execution gates. A profile cannot grant a globally disabled tool or override an inherited restriction.

The web and mobile agent settings select built-in or configured profiles and edit the per-agent skill policy. Selecting an explicit empty skill allowlist permits no skills; selecting all eligible skills removes the allowlist.

The mobile MCP settings can explicitly allow a local HTTP origin when adding a server and can remove previously allowed origins. HTTP is unencrypted; allow only trusted local servers.

Built-in bot role profile aliases are also supported: `planning`, `ops`, and `conversation`, in addition to `full`, `coding`, `research`, `safe`, and `mcp_operator`.

## Custom bot roles

Define `bot_roles` at the root of the agent manifest, or set them through `PUT /api/config`:

```json
{
  "bot_roles": {
    "homelab_admin": {
      "title": "Homelab Administrator",
      "description": "Manages self-hosted infrastructure.",
      "focus": "Prioritize reliability, security, observability, and reversible changes.",
      "agentType": "ops",
      "toolProfile": "mcp_only"
    }
  }
}
```

Manifest `sync` applies custom tool profiles and bot roles to global configuration; `export` includes them. The role catalog endpoint `GET /api/bots/roles` returns built-in and valid custom roles. Custom role IDs must match lowercase letters, digits, dots, underscores, or hyphens. `agentType` must be a supported bot type; `toolProfile` must name a built-in or configured custom tool profile.

## Bot configuration

Bot creation and update APIs accept independent overrides for:

- `type`, `model`, `provider_id`, `provider_pool_id`, and `fallback_provider_id`
- `fallback_model`, retried on the same provider after a rate limit before any tools run
- `tools`, `memory_enabled`, `system_prompt`, and arbitrary agent `config`
- `role` and `manifest_key`

Omitted values continue to inherit from the selected base agent on creation. Existing bots retain their settings on update when a field is omitted. Nested `config` values are merged with existing bot configuration. Stable bot manifest metadata is stored in `config._cybara_manifest.key`; `cybara agents validate/diff/sync/export` now handle agents and bots in the same manifest.

The web Agents page and mobile Agents screen also provide a manifest editor. Paste YAML or JSON, validate and preview the changes, then explicitly confirm application. A changed manifest or gateway configuration requires a fresh preview. Applying does not delete unlisted records and is not transactional: earlier updates can remain if a later operation fails. Inline manifests cannot use `system_prompt_file`; use inline prompts instead. Export assigns new keys to unmanaged records, so applying such an export creates copies rather than adopting those records. Exports can contain bot prompts; review them before sharing.

## Model parameters and execution budgets

The Agents UI exposes reasoning effort, maximum tool iterations, and maximum agent runtime. The runtime already consumes these configuration values:

```yaml
config:
  model_params:
    reasoning_effort: high
    temperature: 0.2
    max_tool_iterations: 20
  max_agentic_runtime_seconds: 900
```

The UI constrains `max_tool_iterations` to 1–500 and `max_agentic_runtime_seconds` to 1–86,400. Other supported provider-specific model parameters can remain in `config.model_params`; they are passed through the existing model parameter path rather than introducing a second runtime implementation.

## Ordered channel routing

A channel's `config.routes` array is evaluated from top to bottom before its existing `agent_id` assignment, the global `default_agent_id`, and the first available agent. The first matching rule with an available `agent_id` wins. Rules match only explicit inbound metadata; message text is never inspected and no model-generated routing decision is used.

```json
{
  "routes": [
    {
      "match": { "chat_type": "group" },
      "agent_id": "<agent-id-for-group-agent>"
    },
    {
      "match": { "sender_id": "123456789" },
      "agent_id": "<agent-id-for-operator>"
    },
    {
      "match": { "chat_id": "-100123456" },
      "agent_id": "<agent-id-for-room-agent>"
    }
  ]
}
```

Update the channel through `PUT /api/channels/:id` with a `config.routes` array. Existing channel configuration is merged, so credentials and unrelated settings are retained. Supported match fields are `chat_type`, `chat_id`, and `sender_id`; all fields in a rule must match. `group`, `supergroup`, and `guild` normalize to `group`; `private`, `direct`, and `dm` normalize to `private`. Metadata is currently populated by the Telegram, Discord, and Slack inbound handlers where available. If a platform does not provide a field, a rule requiring that field will not match. Existing `agent_id` behavior remains the fallback.

The web and mobile channel editors accept ordered routing rules as a JSON array, preserving their order. Use an empty array to remove all rules.

## Reusable templates

Define top-level templates and reference them from agent or bot entries with `extends`:

```yaml
templates:
  research_base:
    type: research
    memory_enabled: true
    config:
      max_agentic_iterations: 24
      model_params:
        reasoning_effort: high

agents:
  - key: technical_researcher
    extends: research_base
    name: Technical Researcher
    model: research-model
    config:
      max_agentic_runtime_seconds: 900
```

Precedence is `defaults`, then the selected template, then the individual entry. This is a single-level inheritance model: templates do not extend other templates. Nested `config` objects are merged recursively; arrays and scalar values are replaced by the more specific layer. Unknown template references fail validation.

## Declarative routines

Routines are declared at the manifest root and reference an agent or bot by its stable manifest key:

```yaml
routines:
  - key: daily_health_check
    name: Daily infrastructure report
    agent: homelab_admin
    schedule: "0 8 * * *"
    enabled: false
    action: >
      Review infrastructure health, identify anomalies,
      and summarize findings.
```

`cybara agents diff` includes routine changes. `cybara agents sync --apply` reconciles them through the task API and stores the stable key in task config metadata. Imported routines are paused by default; set `enabled: true` explicitly to activate a schedule. Removing a routine from the manifest does not delete its task or run history. `export` includes managed routines and their enabled state.
