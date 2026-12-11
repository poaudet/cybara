# Cybara Production Guide

This guide covers Docker deployment, Linux CLI releases, runtime data layout, backups, updates, and operator best practices.

## Supported production surfaces

- Multi-architecture Docker images published to GHCR
- Linux x64 and arm64 CLI binaries attached to draft GitHub Releases
- Web UI served by the Cybara Bun runtime
- Tauri desktop, native macOS, and mobile apps remain buildable locally but are not part of automated release CI

## Install

### CLI

Latest release:

```bash
curl -fsSL https://cybara.ai/install.sh | bash
```

Pinned release:

```bash
curl -fsSL https://cybara.ai/install.sh | bash -s -- --version 1.0.818
```

Useful installer env vars:

- `CYBARA_VERSION`: install a pinned release tag instead of `latest`
- `CYBARA_INSTALL_DIR`: override the target directory
- `CYBARA_RELEASE_REPOSITORY`: point at a fork or alternate release repo

### Desktop

Desktop applications remain buildable locally, but automated release CI no longer creates Tauri or native macOS release artifacts. Desktop release signing and distribution must be handled separately.

### Mobile

The React Native companion remains available in `apps/mobile` and connects to an existing Cybara gateway through QR/token pairing. Mobile packages and store uploads are not produced by automated release CI.

## Runtime data

Cybara stores operator state under `~/.cybara` by default.

Override that root with:

```bash
export CYBARA_HOME=/srv/cybara
```

Common paths:

- `$CYBARA_HOME/api_key`
- `$CYBARA_HOME/config.json`
- `$CYBARA_HOME/data/platform.db`
- `$CYBARA_HOME/logs/`
- `$CYBARA_HOME/plugins/`
- `$CYBARA_HOME/skills/`

## Updates

### CLI

`cybara update` and `cybara update --version <version>` verify the SHA256 sidecar published with Linux CLI release assets. The CI release workflow creates a draft release; publish that draft to make its assets available to the installer and updater.

### Desktop

Automated CI does not currently publish Tauri or native macOS update artifacts. Desktop updates require a separately produced and signed release.

## Backups

Back up at minimum:

- `$CYBARA_HOME/config.json`
- `$CYBARA_HOME/api_key`
- `$CYBARA_HOME/data/platform.db*`
- `$CYBARA_HOME/memory/`
- `$CYBARA_HOME/skills/`
- `$CYBARA_HOME/plugins/`

Before a manual migration or host move, stop the app/daemon first so the SQLite database is cleanly flushed.

## Plugin trust model

Plugins are local code execution boundaries, not sandboxes.

Treat installed plugins the same way you would treat any trusted local code:

- install only from sources you trust
- review plugin manifests and contributed skill content before install
- prefer workspace-local plugins for project-scoped behavior
- use production hosts conservatively until plugin signatures/integrity metadata exist

## Production operator checklist

1. Keep Cybara bound to localhost unless you explicitly need LAN access.
2. Set a strong `CYBARA_API_KEY` before exposing Cybara to anything outside localhost.
3. Use `CYBARA_HOME` to place runtime data on a known, backed-up volume.
4. Back up SQLite and config data before upgrades.
5. Keep agent wallet access disabled unless the workflow truly requires it.
6. Treat plugin installs as privileged changes.
7. Prefer the multi-architecture GHCR image for container deployments.

## Release management

Version sync and image publication are driven by:

- `bun run version:print`
- `bun run version:sync`
- `.github/workflows/main-version-tag.yml`
- `.github/workflows/ci.yml`
- `.github/workflows/release.yml`

Every pull request and main-branch push runs the Linux quality gate. A version tag generated from `main` reruns that gate, builds Linux x64 and arm64 CLI binaries, creates a draft CLI release, and publishes a multi-architecture Docker image to GHCR.

The image is published as:

- `ghcr.io/poaudet/cybara:<version>`
- `ghcr.io/poaudet/cybara:latest`

The Docker publish job verifies that the tag points to a commit reachable from `main`. It uses the repository `GITHUB_TOKEN` with `packages: write`; no Docker Hub, Apple, Android, or desktop-signing credentials are required.
