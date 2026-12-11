import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { clearLoadedSkillsCache } from "../../src/core/skills/loader";
import { loadEligibleSkills } from "../../src/core/skills";
import { config } from "../../src/core/config";
import { handleSkillLoad } from "../../src/core/tools/handlers/skill";
import {
  buildToolInventory,
  handleToolCall,
  handleToolDescribe,
} from "../../src/core/tools/handlers/tool-discovery";

let workspaceDir = "";

afterEach(() => {
  clearLoadedSkillsCache();
  if (workspaceDir) rmSync(workspaceDir, { recursive: true, force: true });
  workspaceDir = "";
});

describe("skill_load", () => {
  test("loads workspace Skill instructions without exposing its file path", async () => {
    workspaceDir = mkdtempSync(join(tmpdir(), "cybara-skill-load-"));
    const skillDir = join(workspaceDir, "skills", "release-qa");
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(
      join(skillDir, "SKILL.md"),
      "---\nname: Release QA\ndescription: Validate a release\n---\n\nReturn RELEASE_QA_OK.\n"
    );
    clearLoadedSkillsCache();

    const loaded = (await handleSkillLoad(
      { name: "release-qa" },
      { agentId: "agent-1", workspaceDir }
    )) as Record<string, unknown>;

    expect(loaded.name).toBe("Release QA");
    expect(loaded.instructions).toContain("RELEASE_QA_OK");
    expect(loaded.source).toBe("workspace");
    expect(loaded.filePath).toBeUndefined();
  });

  test("enforces per-agent skill allowlists and denylists at load time", async () => {
    workspaceDir = mkdtempSync(join(tmpdir(), "cybara-skill-load-policy-"));
    const allowedDir = join(workspaceDir, "skills", "release-qa");
    const deniedDir = join(workspaceDir, "skills", "deploy-prod");
    mkdirSync(allowedDir, { recursive: true });
    mkdirSync(deniedDir, { recursive: true });
    writeFileSync(
      join(allowedDir, "SKILL.md"),
      "---\nname: Release QA\ndescription: QA\n---\n\nAllowed."
    );
    writeFileSync(
      join(deniedDir, "SKILL.md"),
      "---\nname: Deploy Production\ndescription: Deploy\n---\n\nDenied."
    );
    clearLoadedSkillsCache();

    const context = {
      agentId: "agent-allowlist",
      sessionId: "agent-allowlist-session",
      workspaceDir,
      allowedSkillNames: ["release-qa"],
    };
    const loaded = (await handleSkillLoad({ name: "Release QA" }, context)) as Record<
      string,
      unknown
    >;
    expect(loaded.instructions).toContain("Allowed.");
    await expect(handleSkillLoad({ name: "Deploy Production" }, context)).rejects.toThrow(
      "Skill not found or unavailable"
    );
    await expect(
      handleSkillLoad({ name: "Release QA" }, { ...context, deniedSkillNames: ["release-qa"] })
    ).rejects.toThrow("Skill not found or unavailable");
  });

  test("applies per-agent policy to dynamic skill discovery and invocation", async () => {
    workspaceDir = mkdtempSync(join(tmpdir(), "cybara-skill-discovery-policy-"));
    for (const [folder, name] of [
      ["release-qa", "Release QA"],
      ["deploy-prod", "Deploy Production"],
    ]) {
      const skillDir = join(workspaceDir, "skills", folder);
      mkdirSync(skillDir, { recursive: true });
      writeFileSync(
        join(skillDir, "SKILL.md"),
        `---\nname: ${name}\ndescription: ${name} instructions\n---\n\nUse ${name}.`
      );
    }
    clearLoadedSkillsCache();
    const context = {
      agentId: "agent-discovery-policy",
      sessionId: "agent-discovery-policy-session",
      workspaceDir,
      allowDynamicTools: true,
      allowSkills: true,
      skillsEnabled: true,
      allowedSkillNames: ["release-qa"],
    };

    const inventory = await buildToolInventory(context);
    expect(
      inventory.filter((entry) => entry.source === "skill").map((entry) => entry.name)
    ).toEqual(["skill__Release QA"]);
    expect(await handleToolDescribe({ name: "skill__Deploy Production" }, context)).toMatchObject({
      found: false,
    });
    await expect(
      handleToolCall({ name: "skill__Deploy Production", arguments: {} }, context)
    ).rejects.toThrow("not enabled for this agent");
  });

  test("applies global skill disablement before per-agent allowlists", async () => {
    workspaceDir = mkdtempSync(join(tmpdir(), "cybara-skill-global-policy-"));
    const skillDir = join(workspaceDir, "skills", "release-qa");
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(
      join(skillDir, "SKILL.md"),
      "---\nname: Release QA\ndescription: Validate a release\n---\n\nReturn RELEASE_QA_OK."
    );
    const previous = config.get("skills");
    config.set("skills", { entries: { "Release QA": { enabled: false } } });
    clearLoadedSkillsCache();
    try {
      const eligible = await loadEligibleSkills(workspaceDir);
      expect(eligible.some((entry) => entry.skill.name === "Release QA")).toBe(false);
    } finally {
      config.set("skills", previous ?? {});
      clearLoadedSkillsCache();
    }
  });

  test("rejects unavailable skills", async () => {
    workspaceDir = mkdtempSync(join(tmpdir(), "cybara-skill-load-missing-"));
    clearLoadedSkillsCache();
    await expect(
      handleSkillLoad({ name: "missing-skill" }, { agentId: "agent-1", workspaceDir })
    ).rejects.toThrow("Skill not found or unavailable");
  });
});
