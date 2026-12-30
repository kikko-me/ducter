// D1055 (hel, 2026-12-16, `ducter profile`): 83% of an idle core was the to-dos' look asking which
// task each to-do is on, every time copying every task card (to-dos × tasks structuredClones; one
// pass held the loop 36 s). `sourced(ref)` copies only the cards bound to that to-do. Counted.
import { afterEach, expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import * as plain from "../src/plain-copy.ts";
import { createRegistry } from "../src/registry.ts";
import { openTask, tempDir } from "./helpers.ts";

let cleanup = () => {};
afterEach(() => cleanup());

test("sourced copies only the bound cards, never every task", () => {
  const t = tempDir();
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock: new FakeClock(Date.parse("2026-12-16T06:00:00Z")) });
  cleanup = () => {
    log.close?.();
    t.cleanup();
  };
  const tasks = createRegistry(log, new FakeClock(Date.parse("2026-12-16T06:00:00Z")));
  for (let i = 0; i < 200; i++) openTask(log, `t${i}`, `task ${i}`);
  const item = (ref: string) => ({ source: "gh", ref, title: ref, url: `https://github.com/${ref}` });
  log.append({ stream: "task:t3", origin: "partner", kind: "task_bound", body: { taskId: "t3", item: item("acme/site#1"), by: "partner" } as never });
  log.append({ stream: "task:t9", origin: "partner", kind: "task_bound", body: { taskId: "t9", item: item("acme/site#2"), by: "partner" } as never });

  const copy = spyOn(plain, "plainCopy");
  const copied = () => copy.mock.calls.filter(([x]) => (x as { taskId?: string } | undefined)?.taskId).length;
  try {
    expect(tasks.sourced!("acme/site#1").map((c) => c.taskId)).toEqual(["t3"]);
    expect(copied()).toBe(1);
    copy.mockClear();
    expect(tasks.sourced!().map((c) => c.taskId).sort()).toEqual(["t3", "t9"]);
    expect(copied()).toBe(2);
  } finally {
    copy.mockRestore();
  }
});
