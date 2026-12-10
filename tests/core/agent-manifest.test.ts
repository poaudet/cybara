import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, describe, expect, test } from "bun:test";
import {
  buildAgentManifestPayload,
  diffAgentManifest,
  exportAgentManifest,
  parseAgentManifest,
  type ExistingManifestAgent,
} from "../../src/core/agent-manifest";

let tempDir = "";

function createTempDir(): string {
  tempDir = mkdtempSync(join(tmpdir(), "cybara-manifest-"));
  return tempDir;
}

function yaml(lines: string[]): string {
  return lines.join(String.fromCharCode(10));
}

afterEach(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  tempDir = "";
});

describe("agent manifest", () => {
  test("parses YAML and applies defaults before per-agent overrides", () => {
    const manifest = parseAgentManifest(yaml([
      "version: 1",
      "defaults:",
      "  provider_id: local",
      "  memory_enabled: true",
      "agents:",
      "  - key: analyst",
      "    name: Analyst",
      "    model: fast",
    ]), "/tmp/manifest.yaml");
    expect(manifest.agents[0]).toMatchObject({
      key: "analyst",
      provider_id: "local",
      memory_enabled: true,
      model: "fast",
    });
  });

  test("parses JSON manifests", () => {
    const manifest = parseAgentManifest(
      JSON.stringify({ version: 1, agents: [{ key: "writer", name: "Writer" }] }),
      "/tmp/manifest.json",
    );
    expect(manifest.agents[0]?.key).toBe("writer");
  });

  test("rejects duplicate keys", () => {
    expect(() => parseAgentManifest(yaml([
      "version: 1",
      "agents:",
      "  - key: duplicate",
      "    name: One",
      "  - key: duplicate",
      "    name: Two",
    ]), "/tmp/manifest.yaml")).toThrow("Duplicate manifest key");
  });

  test("loads prompt files only from the manifest directory", () => {
    const root = createTempDir();
    mkdirSync(join(root, "prompts"));
    writeFileSync(join(root, "prompts", "agent.md"), "Prompt content");
    const manifest = parseAgentManifest(yaml([
      "version: 1",
      "agents:",
      "  - key: prompt-agent",
      "    name: Prompt Agent",
      "    system_prompt_file: prompts/agent.md",
    ]), join(root, "manifest.yaml"));
    expect(manifest.agents[0]?.system_prompt).toBe("Prompt content");
    expect(() => parseAgentManifest(yaml([
      "version: 1",
      "agents:",
      "  - key: unsafe",
      "    name: Unsafe",
      "    system_prompt_file: ../secret.md",
    ]), join(root, "manifest.yaml"))).toThrow("escapes the manifest directory");
  });

  test("diff matches stable keys and does not delete unlisted agents", () => {
    const manifest = parseAgentManifest(yaml([
      "version: 1",
      "agents:",
      "  - key: managed",
      "    name: Managed",
      "    model: next",
    ]), "/tmp/manifest.yaml");
    const existing: ExistingManifestAgent[] = [
      { id: "1", name: "Managed", model: "old", config: { _cybara_manifest: { key: "managed", kind: "agent", version: 1 } } },
      { id: "2", name: "Manual", config: {} },
    ];
    expect(diffAgentManifest(manifest, existing)).toEqual([
      { action: "update", key: "managed", name: "Managed", id: "1", changes: ["model"] },
    ]);
  });

  test("merges config without dropping unmanaged nested settings", () => {
    const manifest = parseAgentManifest(yaml([
      "version: 1",
      "agents:",
      "  - key: operator",
      "    name: Operator",
      "    config:",
      "      model_params:",
      "        reasoning_effort: high",
    ]), "/tmp/manifest.yaml");
    const existing: ExistingManifestAgent = {
      id: "1",
      name: "Operator",
      config: { model_params: { temperature: 0.2 }, custom_setting: true },
    };
    expect(buildAgentManifestPayload(manifest.agents[0]!, existing).config).toEqual({
      model_params: { temperature: 0.2, reasoning_effort: "high" },
      custom_setting: true,
      _cybara_manifest: { key: "operator", kind: "agent", version: 1 },
    });
  });

  test("export omits secrets and system prompts", () => {
    const manifest = exportAgentManifest([{
      id: "1",
      name: "Private",
      system_prompt: "do not export",
      config: { api_key: "secret", safe: true, nested: { password: "secret", value: 1 } },
    }]);
    expect(manifest.agents[0]).not.toHaveProperty("system_prompt");
    expect(manifest.agents[0]?.config).toEqual({ safe: true, nested: { value: 1 } });
  });
});
