// D1296 (hel, 2027-01-01): a push that went out on an earlier Go. No card was made, its answer reached the
// task, the task went on and waited for its checks, and it still said 等你 with nowhere to answer.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { turnEndAttention } from "@ducter/protocol/src/turn-end.ts";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import { createRegistry } from "../src/registry.ts";
import { truthOf } from "../src/truth.ts";
import { tempDir } from "./helpers.ts";

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).reverse().forEach((s) => s()));

function home() {
  const t = tempDir();
  const clock = new FakeClock();
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  stops.push(t.cleanup, () => log.close());
  const tasks = createRegistry(log, clock);
  log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Fix the scroll bug", brief: "", place: { kind: "none" }, harness: "codex" } });
  const state = () => truthOf({ now: clock.now(), card: tasks.get("t1")! }).state;
  const says = (from: "ducter" | "partner" | "user" | "runner", raw?: object) => log.append({ stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", role: "user", from, text: "x", ...(raw ? { raw } : {}) } });
  const asks = () => log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "Ready.", questions: [{ id: "p", text: "Push the fixes?", blocking: true, default: "Push", reversible: true }], evidence: [] } });
  return { log, clock, tasks, state, says, asks };
}

test.each([
  ["the answer brought to it", "ducter", { delivered: "turn", cause: "answer", answer: true }],
  ["the person's own words to it", "user", undefined],
] as const)("answered without a card by %s, it asks nothing any more", (_, from, raw) => {
  const h = home();
  h.asks();
  expect(turnEndAttention(h.tasks.get("t1")!)?.attention).toBe("needs_you");
  h.says(from, raw);
  h.tasks.setState("t1", "working", "hot");
  expect(turnEndAttention(h.tasks.get("t1")!)).toEqual({ attention: "blocked" }); // no 等你 at the turn's end
  // What an older Ducter wrote at that turn's end, read again: here, and by a home that starts on this Log.
  h.tasks.setState("t1", "needs_you", "warm", undefined, undefined, "Push the fixes?");
  expect(h.state()).not.toBe("needs_you");
  const again = createRegistry(h.log, h.clock).get("t1")!;
  expect([again.attention, again.waitsFor]).toEqual(["blocked", undefined]);
  // Asked anew, it asks.
  h.asks();
  h.tasks.setState("t1", "needs_you", "warm", undefined, undefined, "Push the fixes?");
  expect(h.state()).toBe("needs_you");
});

test("news, a nudge or a result answers nothing: the question stands", () => {
  const h = home();
  h.asks();
  h.says("runner", { cause: "nudge" });
  h.says("partner", { cause: "news" });
  h.says("ducter", { cause: "result" });
  h.tasks.setState("t1", "needs_you", "warm", undefined, undefined, "Push the fixes?");
  expect(h.state()).toBe("needs_you");
});
