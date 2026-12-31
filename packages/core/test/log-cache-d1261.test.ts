// D1261: a slow disk. What the Log keeps in memory, and how little the first screen asks of it.
import { expect, test } from "bun:test";
import { memoryLimit } from "../../protocol/src/resources.ts";
import { join } from "node:path";
import { FakeClock } from "../src/clock.ts";
import { logCacheKb, openLog } from "../src/log.ts";
import { createRegistry, isStepEvent } from "../src/registry.ts";
import { openTask, tempDir } from "./helpers.ts";

const MB = 1024 * 1024;
test("what the Log keeps in memory follows the memory there is, a container's own limit counted", () => {
  const files = (max: string) => (p: string) => (p === "/proc/self/cgroup" ? "0::/\n" : p === "/sys/fs/cgroup/memory.max" ? max : undefined);
  const GB = 1024 * MB;
  expect(memoryLimit(files("1073741824\n"), 8 * GB)).toBe(GB);
  expect(memoryLimit(files("max\n"), 8 * GB)).toBe(8 * GB);
  expect(memoryLimit(() => undefined, 2 * GB)).toBe(2 * GB);
  expect([GB / 8, GB, 2 * GB, 8 * GB, 64 * GB].map((m) => logCacheKb(m) / 1024)).toEqual([4, 16, 32, 64, 64]);
});

test("a task's newest step is found from the end: one row when the last line is one, the same step as a look at the last twelve", () => {
  const t = tempDir();
  try {
    const clock = new FakeClock(Date.parse("2026-12-31T04:00:00Z"));
    const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
    // Steps of the agent's (s) and lines that are none (.): the last line a step, some way back, just inside twelve, just outside, none.
    const shapes = ["....s", "..s....", "s...........", "s............", "....", "s..s.........."];
    shapes.forEach((shape, i) => {
      openTask(log, `t${i}`);
      for (const c of shape) log.append({ stream: `task:t${i}`, origin: "task", kind: "task_event", body: c === "s" ? { taskId: `t${i}`, role: "assistant", text: `step ${log.head()}` } : { taskId: `t${i}`, role: "system", from: "runner", text: "note" } });
    });
    const rows = new Map<string, number>();
    const read = log.read.bind(log);
    const counted = Object.assign(Object.create(log), { read: (q: Parameters<typeof read>[0]) => { const got = read(q); if (q?.stream && q.kinds?.[0] === "task_event") rows.set(q.stream, (rows.get(q.stream) ?? 0) + got.length); return got; } });
    const tasks = createRegistry(counted, clock).onHand().tasks;
    shapes.forEach((_, i) => {
      const old = read({ stream: `task:t${i}`, kinds: ["task_event"], limit: 12 }).findLast((e) => isStepEvent(e.body as never));
      expect(tasks.find((c) => c.taskId === `t${i}`)!.latest?.seq).toBe(old?.seq);
    });
    expect(rows.get("task:t0")).toBe(1);
    log.close();
  } finally {
    t.cleanup();
  }
});
