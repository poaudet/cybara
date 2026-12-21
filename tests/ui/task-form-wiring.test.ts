import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const source = readFileSync(join(import.meta.dir, "../../ui/src/pages/Tasks.tsx"), "utf8");

describe("task form wiring", () => {
  test("keeps the action summary and executable prompt separate", () => {
    expect(source).toMatch(/name="action"[\s\S]*?defaultValue=\{task\?\.action \?\? ""\}/);
    expect(source).toMatch(
      /name="prompt"[\s\S]*?defaultValue=\{task \? getTaskPrompt\(task\) : ""\}/
    );
    expect(source.match(/name="prompt"/g)).toHaveLength(1);
    expect(source).toContain('action: formData.get("action") as string');
    expect(source).toContain('config: { action: formData.get("prompt") as string }');
    expect(source).toContain("getTaskPrompt(task).toLowerCase().includes(normalizedSearch)");
    expect(source).toContain("{getTaskPrompt(task)}");
  });
});
