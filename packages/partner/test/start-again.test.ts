// D1247 (#980): the partner's agent too slow to start on a busy disk. The same agent is started again at
// once and answers; only after three is it held, for two minutes, with words about the computer, not the AI.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBrainHold } from "../../core/src/brain-hold.ts";
import { FakeClock } from "../../core/src/clock.ts";
import type { Bodies, HarnessId, PartnerActivity } from "../../protocol/src/index.ts";
import { until } from "../../../scripts/test/wait.ts";
import { createPartner, type PartnerOptions } from "../src/index.ts";
import { FakeClock as PartnerClock, fakeCore, fakeMemory, fakeRunner, type FakeSession } from "./fakes.ts";

const START = Date.parse("2026-12-30T09:00:00Z");
const DSH = "DSH did not load the OAR bridge within 60000 ms: some words of its own";

let stops: (() => Promise<void> | void)[] = [];
let log: ReturnType<typeof spyOn>;
let lines: string[];
beforeEach(() => {
  lines = [];
  log = spyOn(console, "log").mockImplementation((s: unknown) => void lines.push(String(s)));
});
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
  log.mockRestore();
});

/** Every start is answered by the next of `plan` for its agent: "slow", "hang", "slow later" (hangs, then slow), else it opens. */
function world(o: { home: HarnessId[]; plan: Partial<Record<HarnessId, ("slow" | "hang" | "slow later")[]>>; opts?: Partial<PartnerOptions> }) {
  const clock = new FakeClock(START);
  const fc = fakeCore(new PartnerClock(), mkdtempSync(join(tmpdir(), "ducter-start-again-")));
  const fr = fakeRunner(async (_input: string, s: FakeSession) => {
    s.say(`(${s.spec.harness}) 好的`);
    s.end();
  });
  const starts: string[] = [];
  const hung: (() => void)[] = [];
  const real = fr.runner.harness.start.bind(fr.runner.harness);
  fr.runner.harness.start = async (spec) => {
    starts.push(spec.harness);
    const now = o.plan[spec.harness as HarnessId]?.shift();
    if (now === "slow") throw new Error(DSH);
    if (now === "hang" || now === "slow later") await new Promise<void>((r) => hung.push(r));
    if (now === "slow later") throw new Error(DSH);
    return real(spec);
  };
  const brain = { harness: "deepseek-harness" as HarnessId };
  const said: (PartnerActivity | null)[] = [];
  (fc.core as { activity?: unknown }).activity = { set: (a: PartnerActivity | null) => void said.push(a), get: () => said.at(-1) ?? null };
  fc.core.brainHold = createBrainHold({ log: fc.core.log, clock, base: () => brain.harness, home: () => o.home.map((harness) => ({ harness, loggedIn: true })) });
  fc.core.partnerFallback = () => ({ harness: brain.harness });
  const partner = createPartner(fc.core, fr.runner, { now: () => clock.now(), persistState: false, prewarm: false, settleMs: 0, onError: () => {}, memory: fakeMemory().memory, bridge: null, pressure: () => "io 84.2%", ...o.opts });
  stops.push(() => partner.close(), () => fc.core.brainHold!.stop?.());
  const user = (text: string) => {
    const e = fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } });
    partner.onTrigger(e);
    return e;
  };
  const words = () => fc.events.filter((e) => e.stream === "channel" && e.origin === "partner" && e.kind === "ai_msg").map((e) => (e.body as Bodies["ai_msg"]).text);
  return { clock, fc, fr, partner, user, words, starts, hung, brain, said };
}

test("the same agent again at once: it answers, nobody hears of a fault, and whoever waits sees it is still starting", async () => {
  const w = world({ home: ["deepseek-harness", "pi"], plan: { "deepseek-harness": ["slow"] } });
  w.user("今天有什么安排？");
  await until("the answer", () => w.words().length);
  expect(w.starts).toEqual(["deepseek-harness", "deepseek-harness"]);
  expect(w.words()).toEqual(["(deepseek-harness) 好的"]);
  expect(w.fr.sessions.flatMap((s) => s.inputs)).toHaveLength(1);
  expect(w.said.map((a) => a && [a.step, a.about])).toEqual([["thinking", undefined], ["thinking", "DeepSeek Harness"], ["thinking", undefined], null]);
  expect(lines.filter((l) => l.includes("in time"))).toEqual(["[partner] DeepSeek Harness didn't start in time: 60 s, try 1 of 3, starting it again (io 84.2%)"]);
});

test("three times and still not: two minutes, words about the computer, and the message answered then", async () => {
  const w = world({ home: ["deepseek-harness"], plan: { "deepseek-harness": ["slow", "slow", "slow"] } });
  w.user("今天有什么安排？");
  await until("why", () => w.words().length);
  await w.partner.idle();
  expect(w.starts).toHaveLength(3);
  expect(w.words()).toEqual(["运行 Ducter 的电脑这会儿太慢，DeepSeek Harness 还没启动起来。过两分钟我再试，起来了就接着回你。"]);
  const hold = w.fc.core.brainHold!.now()!;
  expect([hold.trouble, Date.parse(hold.until) - START, hold.yours]).toEqual([{ kind: "slow" }, 120_000, undefined]);
  w.clock.advance(120_000);
  await until("the answer", () => w.words().length === 2);
  expect(w.words()[1]).toBe("(deepseek-harness) 好的");
});

test("another agent answers meanwhile when there is one, with the same reason", async () => {
  const w = world({ home: ["deepseek-harness", "codex"], plan: { "deepseek-harness": ["slow", "slow", "slow"] } });
  w.user("What's on today?");
  await until("the answer", () => w.words().length === 2);
  expect(w.starts).toEqual(["deepseek-harness", "deepseek-harness", "deepseek-harness", "codex"]);
  expect(w.words()[0]).toBe("The computer running Ducter is slow right now, so DeepSeek Harness hasn't started yet. Codex is answering you for now.");
});

test("another agent chosen while it starts again: that one, at once; the late one is closed", async () => {
  const w = world({ home: ["deepseek-harness", "codex"], plan: { "deepseek-harness": ["slow", "hang"] } });
  w.user("今天有什么安排？");
  await until("the second start", () => w.hung.length);
  w.brain.harness = "codex";
  await until("the answer", () => w.words().length);
  expect(w.words()).toEqual(["(codex) 好的"]);
  expect(w.starts).toEqual(["deepseek-harness", "deepseek-harness", "codex"]);
  w.hung[0]!();
  await until("the late one closed", () => w.fr.sessions.find((s) => s.spec.harness === "deepseek-harness")?.closed);
});

test("a message during the start at boot sees it is still starting, and waits through that one's tries: never as many again", async () => {
  const w = world({ home: ["deepseek-harness"], plan: { "deepseek-harness": ["slow", "slow", "slow later"] }, opts: { prewarm: true } });
  await until("the third start", () => w.hung.length);
  w.user("在吗？");
  await until("it says so", () => w.said.some((a) => a?.about === "DeepSeek Harness"));
  w.hung[0]!();
  await until("why", () => w.words().length);
  await w.partner.idle();
  expect([w.starts.length, w.words()[0]]).toEqual([3, "运行 Ducter 的电脑这会儿太慢，DeepSeek Harness 还没启动起来。过两分钟我再试，起来了就接着回你。"]);
});

test("a message that comes before this computer's agents were read waits for that, and the agent that is here answers", async () => {
  const w = world({ home: ["deepseek-harness"], plan: {} });
  let read!: () => void;
  w.brain.harness = "claude-code"; // what an unread home is taken for
  w.fc.core.agentsKnown = () => new Promise<void>((r) => (read = () => ((w.brain.harness = "deepseek-harness"), r())));
  w.user("你好");
  await until("it to wait", () => read);
  expect(w.starts).toEqual([]);
  w.fc.core.agentsKnown = async () => {};
  read();
  await until("the answer", () => w.words().length);
  expect([w.starts, w.words()]).toEqual([["deepseek-harness"], ["(deepseek-harness) 好的"]]);
});
