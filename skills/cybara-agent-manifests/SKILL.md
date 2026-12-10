---
name: cybara-agent-manifests
description: Configure and reconcile Cybara agents, bots, templates, tool profiles, and bot roles through YAML or JSON manifests.
---

# Cybara Agent Manifests

Use for agent/bot definitions, prompts, model/provider assignment, templates, tool profiles, bot roles, and execution settings.

Read `docs/agent-manifests.md` and `docs/agent-configuration.md` before editing.

Default manifest: `~/.cybara/agents/manifest.yaml`. Use `--file PATH` for repository-managed configuration.

```bash
cybara agents validate --file PATH
cybara agents diff --file PATH
cybara agents sync --file PATH
cybara agents sync --apply --file PATH
cybara agents export --file PATH
```

`sync` without `--apply` is a preview. Supported root-level fields include `defaults`, `templates`, `agents`, `bots`, `tool_profiles`, `bot_roles`, and `routines`.

## Procedure

1. Read the existing manifest; do not replace it wholesale.
2. Query `GET /api/agents`, `GET /api/bots`, and relevant config/role catalogs when IDs or existing settings are unclear.
3. Preserve stable manifest keys. They are unique across agents and bots and survive renames.
4. Keep MCP and Skills permissions explicit. Inspect which agents/bots consume a shared profile before changing it.
5. Use `tool_profiles.<name>.skills.allow` and `.skills.deny` to scope named skills for every agent using a shared profile. Use `agents[].config.skill_policy.allow` and `.deny` for narrower per-agent restrictions; the agent policy cannot widen the profile allowlist.
6. An explicit empty `allow: []` means no named skills; `enabled: false` disables skills entirely. Deny rules take precedence. Global skill eligibility and disablement remain authoritative.
5. Do not broaden access merely to make a task easier. A profile cannot override global restrictions or inherited policy.
6. Run `validate`, then `diff`; review all creates/updates and cross-agent effects.
7. Apply only after approval, then re-run `diff` and read back affected records.

Manifest sync only updates records carrying Cybara manifest metadata. Unlisted records are not modified; removing a manifest entry does not delete a runtime record or history. Existing unrelated nested configuration is preserved. Export filters apparent secrets but still requires review.

Do not self-escalate by changing your own role, tool profile, permissions, prompt, or execution limits. Do not use direct agent/bot POST endpoints for version-controlled definitions when manifest reconciliation is available.
