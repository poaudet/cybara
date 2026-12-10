# Agent manifests

Cybara supports declarative agent configuration through a YAML or JSON manifest. The manifest provisions agents through the authenticated Cybara API; SQLite remains the runtime source of truth.

## Location

The default path is:

    ~/.cybara/agents/manifest.yaml

The path follows Cybara's configured home directory. Use --file to select another manifest. Prompt files are resolved relative to the manifest and cannot escape its directory.

## Commands

    cybara agents validate
    cybara agents diff
    cybara agents sync
    cybara agents sync --apply
    cybara agents export

Use --file PATH with any command. Sync is a preview unless --apply is present. Export writes with owner-only file permissions where supported.

## Manifest format

    version: 1

    defaults:
      provider_id: local-llm
      memory_enabled: true
      config:
        tool_profile: research
        allow_dynamic_tools: false

    agents:
      - key: researcher
        name: Researcher
        type: research
        model: research-model
        system_prompt_file: prompts/researcher.md
        config:
          model_params:
            reasoning_effort: high
          max_tool_iterations: 15

      - key: mcp-operator
        name: MCP Operator
        type: ops
        model: tool-model
        memory_enabled: true
        config:
          tool_profile: mcp_operator
          allow_dynamic_tools: true

Supported fields are key, name, type, model, provider_id, provider_pool_id, fallback_provider_id, system_prompt, system_prompt_file, memory_enabled, tools, and config. Manifest keys must be unique and match lowercase letters, digits, dots, underscores, or hyphens. A prompt may be inline or loaded from a relative file, but not both.

Defaults are shallowly overlaid by each agent definition. Nested config objects are recursively merged with the current database config during sync, so settings not declared in the manifest are preserved.

## Reconciliation behavior

- The stable manifest key is stored in config._cybara_manifest.
- Renaming an agent does not change its identity.
- Sync creates missing managed agents and updates matching managed agents.
- Agents without a manifest key are not modified.
- Removing a definition from the manifest does not delete its database agent, sessions, or history.
- Sync requires --apply; validate and diff are read-only.
- Export includes regular agents only, omits system prompts, and recursively filters config keys that appear to contain credentials or secrets. Bot profiles are excluded until bot manifest support is added. Review exported files before committing them.

## Current scope

Phase 1 manages regular agents. Bot manifest reconciliation is deferred until the bot API supports stable manifest metadata and independent configuration without relying on implicit base-agent inheritance. Tool profile definitions, bot parity, and custom bot roles remain in the subsequent flexibility phase.
