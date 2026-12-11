# Agent manifests

Cybara supports declarative agent, bot, tool-profile, and bot-role configuration through a YAML or JSON manifest. The manifest provisions agents through the authenticated Cybara API; SQLite remains the runtime source of truth.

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

    tool_profiles:
      mcp_only:
        toolsets: [discovery]
        mcp:
          enabled: true
          allow: [web-crawler, research-tools]
          deny: []
        skills:
          enabled: false

    bot_roles:
      homelab_admin:
        title: Homelab Administrator
        description: Manages self-hosted infrastructure.
        focus: Prioritize reliability and reversible changes.
        agentType: ops
        toolProfile: mcp_only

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

    bots:
      - key: homelab-admin
        name: Homelab Administrator
        role: homelab_admin
        title: Infrastructure owner
        description: Maintains self-hosted services.
        type: ops
        model: tool-model
        memory_enabled: false
        config:
          tool_profile: mcp_only
          max_agentic_runtime_seconds: 600

Agent entries support key, name, type, model, provider_id, provider_pool_id, fallback_provider_id, system_prompt, system_prompt_file, memory_enabled, tools, and config. Bot entries additionally support title, description, role, hidden, pinned, and profile_image. Manifest keys must be unique across both agents and bots and match lowercase letters, digits, dots, underscores, or hyphens. A prompt may be inline or loaded from a relative file, but not both.

Defaults are shallowly overlaid by each agent or bot definition. Nested config objects are recursively merged with the current database config during sync, so settings not declared in the manifest are preserved.

## Reconciliation behavior

- Stable manifest keys are stored in config._cybara_manifest for agents and bots.
- Renaming an agent or bot does not change its identity.
- Sync creates missing managed records and updates matching managed agents and bots.
- Records without a manifest key are not modified.
- Removing a definition from the manifest does not delete its database record, sessions, or history.
- Sync requires --apply; validate and diff are read-only.
- Root-level tool_profiles and bot_roles are diffed and synchronized through the global configuration API.
- Export includes regular agents and bots, omits regular-agent system prompts, includes bot base prompts, and recursively filters config keys that appear to contain credentials or secrets. Review exported files before committing them.

## Current scope

Phase 2 extends manifest validation, diff, sync, and export to bots. Bot sync is non-destructive and uses stable bot keys; unlisted bots are left untouched. See the agent and bot configuration guide for custom profiles, roles, and execution budgets.


## Validation

Phase 2 focused validation was run with Bun 1.4.5:

- bun run test:isolated tests/core/agent-manifest.test.ts tests/core/toolsets.test.ts tests/api/bot-routes.test.ts — 36 passed.
- bun run typecheck, bun run ui:typecheck, bun run lint, and bun run format:check — passed.
- bun run build, bun run ui:build, and bun run build:cli — passed.

The complete core and API suites are not fully green in the current container. See TODOS.md for their results and environment caveats.
