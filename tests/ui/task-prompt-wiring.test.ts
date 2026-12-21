import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

describe("task prompt wiring", () => {
  test("submits the action summary and prompt to their respective fields", () => {
    const source = readFileSync(join(import.meta.dir, "../../ui/src/pages/Tasks.tsx"), "utf8");
    expect(source).toContain('name="action"');
    expect(source).toContain('action: formData.get("action") as string');
    expect(source).toContain('defaultValue={task?.action || ""}');
    expect(source).toContain('name="prompt"');
    expect(source).toContain('config: { action: formData.get("prompt") as string }');
    expect(source).toContain('defaultValue={task ? getTaskPrompt(task) : ""}');
  });
});
