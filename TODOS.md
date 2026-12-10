# Cybara Configuration Flexibility TODOs

## Findings from the repository

The agent and bot implementation spans the database, agent runtime, tool policy, API routes, UI, channel routing, scheduler, and documentation. The main configuration problem is that it is fragmented across several places.

| Area | Current implementation | Opportunity |
|---|---|---|
| Agents | SQLite agents table | Declarative provisioning and export |
| Agent settings | JSON stored in agents.config | Documented, validated configuration schema |
| Tool profiles | Hardcoded in toolsets.ts | User-defined profiles |
| Bot roles | Hardcoded in shared/bot-roles.ts | Custom role presets |
| Bot creation | Inherits a base agent | Independent bot configuration |
| Channel routing | agent_id and use_model_router in channel config | More detailed routing rules |
| Scheduled tasks | JSON task config in SQLite | Declarative bot routines |
| Workspace instructions | Markdown files | Keep Markdown, reference it from manifests |

## 1. Agent and bot YAML manifests

**Priority:** Highest  
**Effort:** Moderate

Add a directory such as:

~~~text
~/.cybara/
├── config.json
├── agents/
│   ├── manifest.yaml
│   ├── prompts/
│   │   ├── researcher.md
│   │   ├── coder.md
│   │   └── operator.md
│   └── bots/
│       ├── personal-assistant.yaml
│       └── mcp-operator.yaml
~~~

One manifest could define multiple agents:

~~~yaml
version: 1

agents:
  - key: researcher
    name: Researcher
    type: research
    provider_id: anthropic
    model: claude-sonnet-4-5
    system_prompt_file: prompts/researcher.md
    memory_enabled: true
    config:
      tool_profile: research
      allow_dynamic_tools: false
      model_params:
        reasoning_effort: high
      max_tool_iterations: 15
      autostart: true

  - key: operator
    name: MCP Operator
    type: ops
    provider_id: local-llm
    model: qwen-model
    system_prompt_file: prompts/operator.md
    memory_enabled: true
    config:
      tool_profile: mcp_operator
      allow_dynamic_tools: true
      max_tool_iterations: 30
~~~

### Implementation tasks

- [x] Add an agent manifest parser and validator.
- [x] Add stable agent manifest keys to associate definitions with database records.
- [x] Add cybara agents validate, diff, sync, and export.
- [x] Add equivalent JSON support.
- [x] Reconcile agent definitions through the existing create/update API paths.

Use stable manifest keys, not agent names, as identifiers. Names can change. Store the manifest key in agent config metadata. Implemented for regular agents; bot metadata is deferred to Phase 2.

Sync is non-destructive: removing an agent from YAML does not delete its database record or conversation history. Implemented for regular agents.

## 2. Custom tool profiles

**Priority:** Very high  
**Effort:** Small–moderate

Currently, src/core/toolsets.ts defines TOOL_PROFILE_IDS, profileToolsets, exactToolsets, categoryToolsets, and profile-specific MCP/skills behavior. Adding a profile requires modifying TypeScript and rebuilding Cybara.

Allow profiles in YAML:

~~~yaml
tool_profiles:
  mcp_only:
    toolsets:
      - discovery
    mcp:
      enabled: true
    skills:
      enabled: false

  web_research:
    toolsets:
      - web
      - files
      - memory
    mcp:
      enabled: false
    skills:
      enabled: true

  coding_minimal:
    toolsets:
      - files
      - process
      - language
    tools:
      deny:
        - ssh
        - wallet
~~~

An agent would reference a profile with:

~~~yaml
config:
  tool_profile: mcp_only
~~~

### Implementation tasks

- [x] Keep the existing tool policy resolver; make profile definitions configurable rather than replacing permission enforcement.
- [x] Preserve global tool availability, per-agent permissions, inherited restrictions, approval policies, and MCP/skill execution gates.
- [x] Support custom profiles without adding hardcoded profile IDs.

### Related bug/consistency check

BotRolePreset in shared/bot-roles.ts contains a toolProfile property, with values such as planning, ops, and conversation. The tool profile resolver in src/core/toolsets.ts recognizes full, coding, research, safe, and mcp_operator. The bot creation path uses the role to construct its system prompt, but does not appear to apply the role's toolProfile.

- [x] Verify this behavior and map the built-in planning, ops, and conversation role profiles to enforced tool policies.

## 3. Make bot configuration as flexible as agent configuration

**Priority:** High  
**Effort:** Small

The current bot API is more restrictive than the agent API. In src/api/bot-routes.ts, bot creation accepts a relatively small set of fields and inherits the base agent's tools and config. It also sets memory enabled. Bot updates are similarly limited.

Extend bot configuration to support:

| Property | Current bot behavior | Suggested behavior |
|---|---|---|
| model | Override | Keep |
| provider_id | Override | Keep |
| provider_pool_id | Not exposed | Add |
| fallback_provider_id | Inherited | Add override |
| tools / tool profile | Inherited | Independent configuration |
| memory_enabled | Forced on creation | Configurable |
| config | Inherited | Independent overrides |
| system_prompt_file | Not exposed | Add |
| type | Always main on creation | Allow supported agent types |

### Implementation tasks

- [x] Extend bot creation and update API inputs with the missing configuration fields.
- [x] Allow bot-specific tool/profile configuration instead of always inheriting it.
- [x] Make memory configuration explicit.
- [x] Preserve base-agent inheritance as the default for backwards compatibility.

## 4. Per-agent execution limits and model parameters

**Priority:** High  
**Effort:** Small

Cybara already supports many of these settings through agent.config and model_params. src/core/agent-loop-policy.ts reads iteration limits, runtime limits, and tool-loop warning/critical thresholds. src/core/agent-reasoning.ts handles reasoning effort through model_params.

Expose these settings in manifests and eventually in the UI. Example:

~~~yaml
config:
  model_params:
    reasoning_effort: high
    temperature: 0.2
    max_tool_iterations: 20
  max_agentic_iterations: 30
  max_agentic_runtime_seconds: 900
~~~

Suggested model/agent strategies:

| Agent | Model strategy | Execution limits |
|---|---|---|
| Researcher | Strong reasoning | Higher iteration budget |
| Coder | Coding-specialized | Higher tool budget |
| MCP operator | Fast tool-calling | Moderate iteration budget |
| Classifier | Small/cheap model | Very low iteration budget |
| Planner | Strong reasoning | Moderate runtime budget |

### Implementation tasks

- [x] Expose existing model parameters and execution limits in the Agents UI and existing manifest config field.
- [x] Validate UI budget bounds and document supported keys.
- [x] Add UI controls without duplicating runtime logic.

Most of this should not require new runtime functionality; the work is primarily exposing, validating, and documenting existing settings.

## 5. Configurable bot roles

**Priority:** Medium  
**Effort:** Small

shared/bot-roles.ts currently contains the complete built-in role catalog. Allow custom roles in YAML:

~~~yaml
bot_roles:
  homelab_admin:
    title: Homelab Administrator
    description: Manages self-hosted infrastructure.
    focus: >
      Prioritize reliability, security, observability,
      and reversible changes.
    agentType: ops
    toolProfile: mcp_only

  technical_researcher:
    title: Technical Researcher
    description: Investigates technical topics.
    focus: >
      Prefer primary documentation, verify claims,
      and distinguish tested facts from assumptions.
    agentType: research
    toolProfile: web_research
~~~

### Implementation tasks

- [x] Load custom roles alongside built-in roles.
- [x] Extend GET /api/bots/roles to return both built-in and custom roles.
- [x] Ensure the UI consumes the returned roles without a hardcoded catalog.
- [x] Connect role tool_profile to actual tool policy enforcement.

## 6. Channel routing rules

**Priority:** Medium  
**Effort:** Moderate

Currently, src/core/channels/agent-selection.ts resolves an agent using the channel's configured agent_id, the global default_agent_id, and then the first available agent. Add optional routing rules.

Example:

~~~yaml
channels:
  telegram:
    agent: personal_assistant
    routes:
      - match:
          chat_type: group
        agent: researcher
      - match:
          sender_id: "123456789"
        agent: mcp_operator
      - match:
          chat_id: "-100123456"
        agent: homelab_admin
~~~

### Implementation tasks

- [x] Preserve current agent_id behavior as the default.
- [x] Add optional, ordered routing rules.
- [x] Match only validated metadata fields (chat_type, chat_id, sender_id).
- [x] Route only using explicit metadata, never arbitrary message text or model-generated decisions.

## 7. Declarative bot routines

**Priority:** Medium  
**Effort:** Moderate

The scheduler already supports tasks associated with agents and sessions. Bot routines could be provisioned from the same manifest.

Example:

~~~yaml
bots:
  - key: infrastructure_monitor
    name: Infrastructure Monitor
    role: homelab_admin
    routines:
      - key: daily_health_check
        name: Daily infrastructure report
        schedule: "0 8 * * *"
        enabled: true
        action: >
          Review infrastructure health,
          identify anomalies, and summarize findings.
~~~

### Implementation tasks

- [x] Reconcile routines through the task API backed by taskScheduler.create() and taskScheduler.update().
- [x] Use stable routine keys in task config metadata.
- [x] Make imported routines disabled by default unless explicitly enabled in the manifest.

## 8. Configuration quality and safety improvements

| Change | Why |
|---|---|
| JSON Schema for manifests | Editor autocomplete and validation |
| extends support | Reuse common agent configurations |
| Environment variable interpolation | Avoid putting provider secrets in YAML |
| Dry-run import | Preview exactly what will change |
| Config ownership metadata | Distinguish managed agents from manually created ones |
| Config hash/version | Detect drift between manifest and database |
| Per-agent prompt files | Keep long prompts outside YAML |
| Explicit merge semantics | Avoid accidentally deleting settings |

### Important implementation details

- [ ] Define merge behavior explicitly. AgentManager.update() currently replaces the agent's config object when updates.config is supplied; it does not recursively merge partial config objects. Handle nested model_params, tool_policy, and bot metadata carefully.
- [ ] Use a proper YAML parser with schema validation. Do not reuse parseSimpleYaml() in src/core/source-migration.ts; it is a deliberately limited migration parser.
- [ ] Add a general-purpose YAML parsing dependency if the project does not already have one.
- [ ] Define precedence between defaults, templates, manifest entries, database/UI edits, and runtime overrides.
- [ ] Keep secrets out of exported manifests; use environment variable references or Cybara's secret storage.

## Recommended implementation order

### Phase 1 — Configuration foundation

1. Agent manifest schema and YAML/JSON parser.
2. Validation and dry-run diff.
3. Stable agent manifest keys.
4. Non-destructive import/export and reconciliation.
5. Document the manifest contract and operational behavior.

Bot manifest reconciliation was completed in Phase 2 after the bot API gained independent configuration and stable manifest metadata. The CLI now diffs and syncs bots without deleting unlisted records.

Phase 1 implementation status: committed locally in b60851c9. Its manifest tests pass in the focused validation run.

Phase 2 implementation status: custom tool profiles, bot API configuration parity, custom bot roles, role-to-tool-profile enforcement, per-agent execution-budget UI, and bot manifest diff/sync/export are implemented in the working tree. Focused Phase 2 tests pass (36/36); server and UI type checks, lint, formatting, and server/UI/CLI builds pass. The full core suite reports 3,441 passing and 8 environment-related failures (runtime binary discovery, root-permission behavior, and unavailable browser runtime). The full API suite reports 769 passing and 39 failures across broader chat/session/provider/config tests. Those failures were not isolated to the Phase 2 paths and need separate triage before treating the entire repository suite as green. See docs/agent-configuration.md and docs/agent-manifests.md.

### Phase 2 — Flexibility

- [x] Custom tool profiles.
- [x] Bot configuration parity with agents, including stable bot manifest keys.
- [x] Custom bot role presets.
- [x] Per-agent model parameters and execution budgets.
- [x] Extend manifest reconciliation to bots, including stable bot manifest keys and non-destructive diff/sync/export.

### Phase 3 — Automation

- [x] Ordered channel routing rules based only on explicit inbound metadata.
- [x] Declarative routines reconciled through the existing task scheduler.
- [x] Reusable agent/bot templates with documented defaults → template → entry precedence.

Phase 3 implementation status: metadata-based channel routing, declarative scheduled routines, and reusable agent/bot templates are implemented. Routines are disabled by default on import, use stable manifest keys, and are reconciled non-destructively. See `docs/agent-configuration.md`.

## Proposed unified manifest

Build one unified manifest system rather than separate YAML systems for agents, bots, tool profiles, and channels.

~~~yaml
version: 1

defaults:
  provider_id: local-llm
  memory_enabled: true

tool_profiles:
  mcp_only:
    toolsets: [discovery]
    mcp:
      enabled: true
    skills:
      enabled: false

agents:
  - key: researcher
    name: Researcher
    type: research
    model: research-model
    config:
      tool_profile: web_research

bots:
  - key: operator
    name: MCP Operator
    extends: operator_base
    role: homelab_admin
    model: fast-tool-model

teams: []

channels: []
~~~

The extends mechanism should allow reusable definitions without copying every setting. Keep it shallow and predictable initially: defaults, then template, then individual definition.

## Overall recommendation

Preserve SQLite as the runtime database, but introduce a versioned, declarative configuration layer that provisions it through the existing manager and scheduler APIs. This provides reproducible agents, portable bot configurations, and version-controlled model/tool assignments without turning Cybara into a file-only application.

Prefer supported API/CLI operations rather than manipulating the SQLite database directly.

