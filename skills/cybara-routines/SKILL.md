---
name: cybara-routines
description: Define, inspect, reconcile, and safely manage Cybara scheduled agent routines and task schedules.
---

# Cybara Scheduled Routines

Use for recurring agent work, scheduled reports, maintenance jobs, and task schedules.

Read the routines section in `docs/agent-configuration.md` and Tasks API section in `docs/api.md`.

## Preferred configuration

For version-controlled routines, define `routines:` in the agent manifest and reference an agent or bot by stable manifest key.

```yaml
routines:
  - key: daily_health_check
    name: Daily infrastructure report
    agent: homelab_admin
    schedule: "0 8 * * *"
    enabled: false
    action: Review infrastructure health and summarize anomalies.
```

Run `cybara agents validate`, `diff`, and then `sync --apply` only after approval. Imported routines are disabled unless `enabled: true` is explicit.

## Runtime task API

- `GET /api/tasks`, `GET /api/tasks/:id`
- `POST /api/tasks` create; `PUT /api/tasks/:id` update
- `POST /api/tasks/:id/start`, `POST /api/tasks/:id/stop`, `POST /api/tasks/:id/trigger`
- `GET /api/tasks/:id/runs`
- `DELETE /api/tasks/:id`

Use direct task API lifecycle operations only when the user explicitly requests an operational action or the task is not manifest-managed.

## Procedure and safeguards

1. Inspect current tasks and run history.
2. Confirm the target agent/bot and resolve its runtime ID.
3. Validate schedule syntax and timezone assumptions; do not assume server timezone.
4. Default new routines to `enabled: false`.
5. Review exact schedule, action, agent, and enabled state before applying.
6. Obtain explicit approval before enabling, triggering, stopping, or deleting a task.
7. Read back and verify the task after applying.

Never trigger during validation. Manifest removal does not delete the runtime task or run history. Do not silently change cadence, timezone, ownership, or action text. Prefer stop/pause over deletion when asked to suspend a routine.
