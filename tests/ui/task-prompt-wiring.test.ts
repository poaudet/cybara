import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

describe("task prompt wiring", () => {
  test("submits the visible action field as the scheduler prompt", () => {
    const source = readFileSync(join(import.meta.dir, "../../ui/src/pages/Tasks.tsx"), "utf8");
    expect(source).toContain('name="action"');
    expect(source).toContain('config: { action: formData.get("action") as string }');
    expect(source).toContain('defaultValue={task ? getTaskAction(task) : ""}');
  });
});
