import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTasksOpened, OPENED_MAX, TASKS_OPENED } from "../src/tasks-opened.ts";

test("an opening of Tasks is its time and its face, and only the newest are kept (D1280)", () => {
  const dir = mkdtempSync(join(tmpdir(), "opened-"));
  const file = join(dir, TASKS_OPENED);
  const at = Date.parse("2026-12-31T09:00:00Z");
  const note = createTasksOpened(dir, { now: () => at });
  note("list"), note("list");
  expect(readFileSync(file, "utf8")).toBe('{"at":"2026-12-31T09:00:00.000Z","face":"list"}\n'.repeat(2));
  writeFileSync(file, "{}\n".repeat(OPENED_MAX));
  createTasksOpened(dir, { now: () => at })("list");
  expect(readFileSync(file, "utf8").trim().split("\n").length).toBe(OPENED_MAX / 2 + 1);
  createTasksOpened(join(dir, "gone"))("list"); // no folder: nothing is thrown at the page
});
