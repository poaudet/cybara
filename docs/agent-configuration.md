# Agent and bot configuration

Cybara keeps runtime records in SQLite. Configuration presets are stored in the global configuration table and can be version-controlled through the existing configuration API.

## Custom tool profiles

Define `tool_profiles` at the root of the agent manifest, or set them through `PUT /api/config`:

```json
{
  "tool_profiles": {
    "mcp_only": {
      "toolsets": ["discovery"],
      "mcp": { "enabled": true },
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

A custom profile's `tools.allow` and `tools.deny` lists further restrict its selected toolsets. `mcp.enabled` and `skills.enabled` independently control dynamic MCP and skill discovery. MCP is disabled unless explicitly enabled; skills are enabled by default for custom profiles and can be disabled explicitly. The existing agent policy resolver still applies global tool availability, explicit agent tool selections, per-agent allow/deny policy, disabled toolsets, inherited restrictions, and execution gates. A profile cannot grant a globally disabled tool or override an inherited restriction.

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
- `tools`, `memory_enabled`, `system_prompt`, and arbitrary agent `config`
- `role` and `manifest_key`

Omitted values continue to inherit from the selected base agent on creation. Existing bots retain their settings on update when a field is omitted. Nested `config` values are merged with existing bot configuration. Stable bot manifest metadata is stored in `config._cybara_manifest.key`; `cybara agents validate/diff/sync/export` now handle agents and bots in the same manifest.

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
