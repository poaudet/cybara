# Cybara Configuration Skill Suite

This repository contains a set of focused skills for agents that configure Cybara through its manifest files and supported APIs.

## Skill inventory

| Skill | Responsibility | Preferred interface |
|---|---|---|
| `cybara-configuration` | Orchestrate discovery, planning, validation, application, and verification | CLI, API, repository files |
| `cybara-agent-manifests` | Agents, bots, templates, tool profiles, bot roles | `cybara agents` |
| `cybara-channel-routing` | Channel metadata and ordered agent routing | `/api/channels` |
| `cybara-routines` | Scheduled agent routines and task lifecycle | Manifest routines; `/api/tasks` |
| `cybara-runtime-settings` | Global runtime settings and security policy | `/api/config` |

## Source-of-truth boundaries

- Agents, bots, tool profiles, bot roles, templates, and managed routines are declared in YAML/JSON manifests.
- `cybara agents validate`, `diff`, and `sync --apply` reconcile manifest-managed resources through the authenticated API.
- Channel routing is stored in `channel.config.routes` and updated through `PUT /api/channels/:id`.
- Global runtime settings use `GET/PUT /api/config`; not every setting returned by GET is necessarily writable.
- Environment variables may override or force runtime settings.
- SQLite is runtime storage, not a supported configuration editing interface.

## Common workflow

1. Discover the target Cybara instance and inspect relevant files and API state.
2. Classify each requested setting by its source of truth.
3. Prepare the smallest manifest edit or partial API patch.
4. Validate and inspect diffs before applying.
5. Obtain approval for permission expansion, security-sensitive changes, schedule activation, or destructive operations.
6. Apply only approved changes.
7. Read back affected resources and verify effective state.
8. Report changed files/resources and any remaining manual steps.

## Autonomy and security

Instructions guide behavior but do not grant authority. Permissions must be enforced outside the agent.

- Never self-escalate by changing the agent's own tool profile, role, permissions, prompt, or execution limits.
- Never bypass denied tools, API scopes, filesystem restrictions, or approval gates.
- Never edit SQLite directly when a supported CLI/API exists.
- Never treat manifest omission as deletion. Removing a routine from the manifest also does not delete its runtime task/history.
- Imported routines remain disabled unless `enabled: true` is explicit; activating a schedule requires explicit user intent.
- Treat API authentication, sandbox/network policy, dangerous-tool policy, and tool approval as privileged.
- Preserve unrelated configuration and credentials; never print or commit secrets.
- Use `CYBARA_API` and `CYBARA_API_KEY` from an authorized environment for direct API calls. Never embed keys in manifests or prompts.

## Initial scope exclusions

Provider credentials/account pools, plugin lifecycle, MCP server registration, skill installation, deployment environment variables, gateway authentication, workspace files, and database migrations remain outside this initial suite. Inspect their dedicated documentation and API implementation before changing them.
