import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { afterEach, describe, expect, test } from "bun:test";
import {
  buildAgentManifestPayload,
  diffAgentManifest,
  diffBotManifest,
  buildBotManifestPayload,
  buildRoutineManifestPayload,
  diffRoutineManifest,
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
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "defaults:",
        "  provider_id: local",
        "  memory_enabled: true",
        "agents:",
        "  - key: analyst",
        "    name: Analyst",
        "    model: fast",
      ]),
      "/tmp/manifest.yaml"
    );
    expect(manifest.agents[0]).toMatchObject({
      key: "analyst",
      provider_id: "local",
      memory_enabled: true,
      model: "fast",
    });
  });

  test("accepts per-skill allow and deny lists in tool profiles", () => {
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "tool_profiles:",
        "  configurator:",
        "    toolsets: [skills, discovery]",
        "    skills:",
        "      enabled: true",
        "      allow: [cybara-configuration, cybara-routines]",
        "      deny: [cybara-routines]",
        "agents:",
        "  - key: config-agent",
        "    name: Config Agent",
        "    config:",
        "      tool_profile: configurator",
      ]),
      "/tmp/manifest.yaml"
    );
    expect(manifest.tool_profiles?.configurator?.skills).toEqual({
      enabled: true,
      allow: ["cybara-configuration", "cybara-routines"],
      deny: ["cybara-routines"],
    });
  });

  test("applies reusable templates between defaults and entry overrides", () => {
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "defaults:",
        "  provider_id: default-provider",
        "templates:",
        "  research_base:",
        "    provider_id: research-provider",
        "    memory_enabled: true",
        "    config:",
        "      max_agentic_iterations: 12",
        "agents:",
        "  - key: analyst",
        "    extends: research_base",
        "    name: Analyst",
        "    model: override-model",
        "    config:",
        "      max_agentic_runtime_seconds: 300",
      ]),
      "/tmp/manifest.yaml"
    );
    expect(manifest.agents[0]).toMatchObject({
      provider_id: "research-provider",
      memory_enabled: true,
      model: "override-model",
      config: { max_agentic_iterations: 12, max_agentic_runtime_seconds: 300 },
    });
    expect(manifest.agents[0]).not.toHaveProperty("extends");
  });

  test("rejects references to unknown templates", () => {
    expect(() =>
      parseAgentManifest(
        yaml([
          "version: 1",
          "agents:",
          "  - key: analyst",
          "    extends: missing",
          "    name: Analyst",
        ]),
        "/tmp/manifest.yaml"
      )
    ).toThrow("Unknown template");
  });

  test("parses JSON manifests", () => {
    const manifest = parseAgentManifest(
      JSON.stringify({ version: 1, agents: [{ key: "writer", name: "Writer" }] }),
      "/tmp/manifest.json"
    );
    expect(manifest.agents[0]?.key).toBe("writer");
  });

  test("rejects duplicate keys", () => {
    expect(() =>
      parseAgentManifest(
        yaml([
          "version: 1",
          "agents:",
          "  - key: duplicate",
          "    name: One",
          "  - key: duplicate",
          "    name: Two",
        ]),
        "/tmp/manifest.yaml"
      )
    ).toThrow("Duplicate manifest key");
  });

  test("loads prompt files only from the manifest directory", () => {
    const root = createTempDir();
    mkdirSync(join(root, "prompts"));
    writeFileSync(join(root, "prompts", "agent.md"), "Prompt content");
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "agents:",
        "  - key: prompt-agent",
        "    name: Prompt Agent",
        "    system_prompt_file: prompts/agent.md",
      ]),
      join(root, "manifest.yaml")
    );
    expect(manifest.agents[0]?.system_prompt).toBe("Prompt content");
    expect(() =>
      parseAgentManifest(
        yaml([
          "version: 1",
          "agents:",
          "  - key: unsafe",
          "    name: Unsafe",
          "    system_prompt_file: ../secret.md",
        ]),
        join(root, "manifest.yaml")
      )
    ).toThrow("escapes the manifest directory");
  });

  test("diff matches stable keys and does not delete unlisted agents", () => {
    const manifest = parseAgentManifest(
      yaml(["version: 1", "agents:", "  - key: managed", "    name: Managed", "    model: next"]),
      "/tmp/manifest.yaml"
    );
    const existing: ExistingManifestAgent[] = [
      {
        id: "1",
        name: "Managed",
        model: "old",
        config: { _cybara_manifest: { key: "managed", kind: "agent", version: 1 } },
      },
      { id: "2", name: "Manual", config: {} },
    ];
    expect(diffAgentManifest(manifest, existing)).toEqual([
      { action: "update", key: "managed", name: "Managed", id: "1", changes: ["model"] },
    ]);
  });

  test("diff matches stable keys when existing config is a JSON string", () => {
    const manifest = parseAgentManifest(
      yaml(["version: 1", "agents:", "  - key: managed", "    name: Managed", "    model: next"]),
      "/tmp/manifest.yaml"
    );
    const existing: ExistingManifestAgent[] = [
      {
        id: "1",
        name: "Managed",
        model: "old",
        config: JSON.stringify({ _cybara_manifest: { key: "managed", kind: "agent", version: 1 } }),
      },
      { id: "2", name: "Manual", config: JSON.stringify({}) },
    ];
    expect(diffAgentManifest(manifest, existing)).toEqual([
      { action: "update", key: "managed", name: "Managed", id: "1", changes: ["model"] },
    ]);
  });

  test("diff is unchanged for identical string config", () => {
    const manifest = parseAgentManifest(
      yaml(["version: 1", "agents:", "  - key: managed", "    name: Managed", "    model: same"]),
      "/tmp/manifest.yaml"
    );
    const existing: ExistingManifestAgent[] = [
      {
        id: "1",
        name: "Managed",
        model: "same",
        config: JSON.stringify({ _cybara_manifest: { key: "managed", kind: "agent", version: 1 } }),
      },
    ];
    expect(diffAgentManifest(manifest, existing)).toEqual([
      { action: "unchanged", key: "managed", name: "Managed", id: "1" },
    ]);
  });

  test("merges string config without dropping unmanaged nested settings", () => {
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "agents:",
        "  - key: operator",
        "    name: Operator",
        "    config:",
        "      model_params:",
        "        reasoning_effort: high",
      ]),
      "/tmp/manifest.yaml"
    );
    const existing: ExistingManifestAgent = {
      id: "1",
      name: "Operator",
      config: JSON.stringify({ model_params: { temperature: 0.2 }, custom_setting: true }),
    };
    expect(buildAgentManifestPayload(manifest.agents[0]!, existing).config).toEqual({
      model_params: { temperature: 0.2, reasoning_effort: "high" },
      custom_setting: true,
      _cybara_manifest: { key: "operator", kind: "agent", version: 1 },
    });
  });

  test("export preserves key and config when existing config is a JSON string", () => {
    const exported = exportAgentManifest([
      {
        id: "1",
        name: "Managed",
        model: "m1",
        config: JSON.stringify({
          custom_setting: true,
          _cybara_manifest: { key: "managed", kind: "agent", version: 1 },
        }),
      },
    ]);
    expect(exported.agents).toEqual([
      expect.objectContaining({
        key: "managed",
        name: "Managed",
        model: "m1",
        config: { custom_setting: true },
      }),
    ]);
  });

  test("sync payload applied as string config diffs as unchanged (idempotent)", () => {
    const manifest = parseAgentManifest(
      yaml(["version: 1", "agents:", "  - key: managed", "    name: Managed", "    model: next"]),
      "/tmp/manifest.yaml"
    );
    const existing: ExistingManifestAgent = {
      id: "1",
      name: "Managed",
      model: "old",
      config: { _cybara_manifest: { key: "managed", kind: "agent", version: 1 } },
    };
    const payload = buildAgentManifestPayload(manifest.agents[0]!, existing);
    const applied: ExistingManifestAgent = {
      id: "1",
      name: "Managed",
      model: "next",
      config: JSON.stringify(payload.config),
    };
    expect(diffAgentManifest(manifest, [applied])).toEqual([
      { action: "unchanged", key: "managed", name: "Managed", id: "1" },
    ]);
  });

  test("merges config without dropping unmanaged nested settings", () => {
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "agents:",
        "  - key: operator",
        "    name: Operator",
        "    config:",
        "      model_params:",
        "        reasoning_effort: high",
      ]),
      "/tmp/manifest.yaml"
    );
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

  test("parses custom tool profiles and bot roles at the manifest root", () => {
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "tool_profiles:",
        "  mcp_only:",
        "    toolsets: [discovery]",
        "    mcp:",
        "      enabled: true",
        "      allow: [web-crawler, research-tools]",
        "      deny: [legacy-server]",
        "    skills:",
        "      enabled: false",
        "bot_roles:",
        "  homelab_admin:",
        "    title: Homelab Administrator",
        "    description: Manages self-hosted infrastructure.",
        "    focus: Prioritize reliability.",
        "    agentType: ops",
        "    toolProfile: mcp_only",
      ]),
      "/tmp/manifest.yaml"
    );
    expect(manifest.tool_profiles?.mcp_only).toMatchObject({
      toolsets: ["discovery"],
      mcp: { enabled: true, allow: ["web-crawler", "research-tools"], deny: ["legacy-server"] },
      skills: { enabled: false },
    });
    expect(manifest.bot_roles?.homelab_admin).toMatchObject({
      title: "Homelab Administrator",
      agentType: "ops",
      toolProfile: "mcp_only",
    });
    expect(() =>
      parseAgentManifest(
        yaml(["version: 1", "tool_profiles:", "  invalid:", "    toolsets: [unknown]"]),
        "/tmp/manifest.yaml"
      )
    ).toThrow();
    const exported = exportAgentManifest([], [], {
      tool_profiles: manifest.tool_profiles,
      bot_roles: manifest.bot_roles,
    });
    expect(exported.tool_profiles).toEqual(manifest.tool_profiles);
    expect(exported.bot_roles).toEqual(manifest.bot_roles);
  });

  test("parses bot definitions and rejects duplicate keys across agents and bots", () => {
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "bots:",
        "  - key: operator",
        "    name: Operator",
        "    role: homelab_admin",
        "    type: ops",
        "    memory_enabled: false",
      ]),
      "/tmp/manifest.yaml"
    );
    expect(manifest.bots[0]).toMatchObject({
      key: "operator",
      role: "homelab_admin",
      type: "ops",
      memory_enabled: false,
    });
    expect(() =>
      parseAgentManifest(
        yaml([
          "version: 1",
          "agents:",
          "  - key: shared",
          "    name: Agent",
          "bots:",
          "  - key: shared",
          "    name: Bot",
        ]),
        "/tmp/manifest.yaml"
      )
    ).toThrow("Duplicate manifest key");
  });

  test("diffs bots by stable manifest key and merges their config", () => {
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "bots:",
        "  - key: homelab",
        "    name: Homelab Operator",
        "    role: homelab_admin",
        "    config:",
        "      model_params:",
        "        temperature: 0.2",
      ]),
      "/tmp/manifest.yaml"
    );
    const existing = {
      id: "bot-1",
      name: "Homelab Operator",
      manifest_key: "homelab",
      role: "homelab_admin",
      title: "",
      description: "",
      type: "ops",
      memory_enabled: true,
      manifest_config: { model_params: { temperature: 0.1, top_p: 0.8 } },
    };
    expect(diffBotManifest(manifest, [existing])).toEqual([
      {
        action: "update",
        key: "homelab",
        name: "Homelab Operator",
        id: "bot-1",
        changes: ["config"],
      },
    ]);
    expect(buildBotManifestPayload(manifest.bots[0]!, existing).config).toEqual({
      model_params: { temperature: 0.2, top_p: 0.8 },
    });
  });

  test("export omits secrets and system prompts", () => {
    const manifest = exportAgentManifest([
      {
        id: "1",
        name: "Private",
        system_prompt: "do not export",
        config: { api_key: "secret", safe: true, nested: { password: "secret", value: 1 } },
      },
    ]);
    expect(manifest.agents[0]).not.toHaveProperty("system_prompt");
    expect(manifest.agents[0]?.config).toEqual({ safe: true, nested: { value: 1 } });
    const withBot = exportAgentManifest(
      [],
      [
        {
          id: "bot-1",
          name: "Operator",
          manifest_key: "operator",
          role: "homelab_admin",
          title: "Admin",
          description: "Manages systems",
          manifest_config: { safe: true, api_key: "hidden" },
        },
      ]
    );
    expect(withBot.bots[0]?.key).toBe("operator");
    expect(withBot.bots[0]?.config).toEqual({ safe: true });
  });

  test("diffs and builds manifest routines with disabled-by-default behavior", () => {
    const manifest = parseAgentManifest(
      yaml([
        "version: 1",
        "agents:",
        "  - key: operator",
        "    name: Operator",
        "routines:",
        "  - key: morning_check",
        "    name: Morning check",
        "    agent: operator",
        "    schedule: '0 8 * * *'",
        "    action: Review system health",
      ]),
      "/tmp/manifest.yaml"
    );
    expect(diffRoutineManifest(manifest, [], new Map())).toEqual([
      { action: "create", key: "morning_check", name: "Morning check" },
    ]);
    const payload = buildRoutineManifestPayload(manifest.routines![0]!, "agent-id");
    expect(payload).toMatchObject({
      agent_id: "agent-id",
      enabled: false,
      schedule: "0 8 * * *",
      config: {
        action: "Review system health",
        _cybara_manifest: { key: "morning_check", kind: "routine" },
      },
    });
  });

  test("exports managed routines with stable agent references", () => {
    const exported = exportAgentManifest(
      [{ id: "agent-id", name: "Operator", config: { _cybara_manifest: { key: "operator" } } }],
      [],
      {
        routines: [
          {
            id: "task-id",
            name: "Morning check",
            agent_id: "agent-id",
            schedule: "0 8 * * *",
            status: "paused",
            config: {
              action: "Review health",
              _cybara_manifest: { key: "morning_check", kind: "routine" },
            },
          },
        ],
      }
    );
    expect(exported.routines).toEqual([
      {
        key: "morning_check",
        name: "Morning check",
        agent: "operator",
        schedule: "0 8 * * *",
        action: "Review health",
        description: "",
        enabled: false,
        type: "scheduled",
      },
    ]);
  });
});
