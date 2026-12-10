---
name: cybara-runtime-settings
description: Inspect and update Cybara global runtime configuration and policy settings through the supported configuration API.
---

# Cybara Runtime Settings

Use for global settings not represented by the agent manifest, including default reasoning, workspace behavior, tool approval, sandbox runtime, and global tool/security policy.

Read `docs/configuration.md`, the Config API section in `docs/api.md`, and `docs/cybara-configuration-skills.md`.

## API

- `GET /api/config` reads runtime settings; some secrets are redacted.
- `PUT /api/config` accepts a partial object of supported keys.

Use `CYBARA_API` and `CYBARA_API_KEY` from an authorized environment. Prefer a dedicated CLI command when available.

## Safe update

1. Read current configuration.
2. Confirm the exact key is writable in the current API implementation; not every GET field is necessarily accepted by PUT.
3. Determine whether it is environment-forced or has runtime side effects.
4. Prepare the smallest partial JSON patch. Never PUT the full GET fields back.
5. Explain impact and obtain approval for privileged changes.
6. Apply, then read back and verify.

Example shape only:

```json
{ "reasoning_effort": "high" }
```

## Privileged settings

Require explicit approval before changing `tool_approval_mode`, `dangerous_tool_policy`, `web_tool_url_policy`, `sensitive_file_policy`, `sandbox_runtime`, `computer_use`, API authentication, gateway host/base path, remote-access settings, or any setting changing network/filesystem/tool access.

Never use this skill to bypass a denied operation. Environment variables may force values that the API cannot change. Never rotate keys, set/clear gateway passwords, or change remote exposure unless explicitly requested. Never print or commit secrets. Do not edit SQLite directly.
