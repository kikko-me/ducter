// D1214: a stopped task handed to the partner while it was down is looked at after the start, however many readings that ask nothing
// came around it.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPartner } from "../src/index.ts";
import { FakeClock, fakeCore, fakeMemory, fakeRunner } from "./fakes.ts";

test("a stop handed over while the partner was down is heard at the start; the readings around it aren't", async () => {
  const fc = fakeCore(new FakeClock(), mkdtempSync(join(tmpdir(), "ducter-next-restart-")));
  const heard: string[] = [];
  const boot = () =>
    createPartner(fc.core, fakeRunner((input, s) => (heard.push(input), s.say(input.includes("[matters]") ? "[[A]] ok" : "ok"), s.end())).runner, { persistState: true, prewarm: false, settleMs: 0, onError: () => {}, spine: false, memory: fakeMemory().memory, bridge: null });
  const p = boot();
  p.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "hello" } }));
  await p.idle();
  await p.close();
  heard.length = 0;
  const read = (n: number, stuck: boolean) => {
    const act = { key: `k${n}`, at: n, moved: "", told: 2, since: n };
    fc.core.log.append({ stream: `task:t${n}`, origin: "system", kind: "next_step", body: { taskId: `t${n}`, key: `k${n}`, steps: [{ who: "own", what: `step number ${n}` }], ...(stuck ? { stuck: true as const } : {}), act } });
  };
  for (let i = 0; i < 230; i++) read(i, false);
  read(900, true);
  fc.core.log.append({ stream: "task:t901", origin: "system", kind: "task_talk", body: { taskId: "t901", with: "t902", stuck: { from: "t902", text: "line 9 is right" } } });
  const q = boot();
  await q.idle();
  await q.close();
  expect(heard).toHaveLength(1);
  expect(heard[0]).toContain("step number 900");
  expect(heard[0]).toContain("nothing was made");
  expect(heard[0]).toContain("line 9 is right");
  expect(heard[0]).not.toContain("step number 1\n");
});
