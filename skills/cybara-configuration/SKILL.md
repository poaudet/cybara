---
name: cybara-configuration
description: Plan, inspect, validate, and safely apply Cybara configuration across manifests and supported runtime APIs.
---

# Cybara Configuration

Use this skill when asked to configure Cybara itself: agents, bots, tool profiles, roles, channel routing, scheduled routines, or global runtime settings.

## Operating model

- Declarative desired state lives in the agent manifest for agents, bots, profiles, roles, templates, and managed routines.
- The running instance exposes current state through authenticated APIs.
- The manifest CLI reconciles manifest-managed records through the API. SQLite is runtime storage, not an editing interface.
- Channel routing and global runtime settings currently use direct API updates.

Read `docs/cybara-configuration-skills.md` for source-of-truth boundaries and the autonomy model. Load the focused skill matching the request: `cybara-agent-manifests`, `cybara-channel-routing`, `cybara-routines`, or `cybara-runtime-settings`.

## Workflow

1. Scope the request to the exact Cybara instance/environment. Do not assume local development and production are the same instance.
2. Inspect existing manifest files and relevant documentation; query only the API resources needed. Use read-only requests first.
3. Classify the change as manifest-managed, runtime API-managed, or deployment/environment-managed.
4. Plan the smallest set of edits and identify dependencies and side effects.
5. Prepare the manifest edit or smallest API patch. Preserve unrelated fields and secrets.
6. Validate with `cybara agents validate` and inspect `cybara agents diff` for manifest changes. Verify direct API fields against current docs and route implementation.
7. Show the proposed diff and material side effects before applying. Obtain explicit approval for privileged security changes, permission expansion, schedule activation, or destructive operations.
8. Apply with `cybara agents sync --apply` only after approval. Use the relevant API for channel routing and runtime settings.
9. Read back affected records and verify the intended state.
10. Report changed files/resources, validation results, and remaining manual steps.

## Manifest commands

Default manifest: `~/.cybara/agents/manifest.yaml`. Use `--file PATH` for a repository-managed manifest.

```bash
cybara agents validate --file PATH
cybara agents diff --file PATH
cybara agents sync --file PATH
cybara agents sync --apply --file PATH
cybara agents export --file PATH
```

`sync` without `--apply` is a preview. Export writes with owner-only permissions where supported; review exported data before committing it.

## API access

Prefer the configured `cybara` CLI. For direct API access, use `CYBARA_API` and `CYBARA_API_KEY` from an authorized environment. Send the key as a Bearer token. Never place credentials in files, command output, prompts, or Git.

## Hard boundaries

- Instructions do not grant permissions. Never bypass denied tools, filesystem access, API scopes, or approval gates.
- Never self-escalate by changing your own tool profile, role, permissions, prompt, or execution limits.
- Never edit SQLite directly when a supported API or CLI exists.
- Never delete unlisted records or interpret omission as deletion.
- Never activate a scheduled routine unless explicitly requested.
- Treat API auth, sandbox/network controls, dangerous-tool policy, tool approval, and other global security settings as privileged.
- Do not print or commit secrets. Preserve credentials and unrelated channel configuration.
- Stop and report if the requested operation is unsupported by the documented CLI/API; do not invent endpoints or fields.
