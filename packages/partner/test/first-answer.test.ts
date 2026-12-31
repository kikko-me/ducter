// D440: a message said while nothing on the home can think is kept, said once by code, and
// answered first the moment something to think with arrives (a pasted key, a sign-in). Fakes only:
// core's real hold (brain-hold.ts) over a home whose agents change, a fake harness, an in-memory Log.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBrainHold } from "../../core/src/brain-hold.ts";
import { FakeClock } from "../../core/src/clock.ts";
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { shownIn } from "../../protocol/src/said-in.ts";
import { createPartner } from "../src/index.ts";
import { said } from "../src/words.ts";
import { FakeClock as PartnerClock, fakeCore, fakeMemory, fakeRunner, type FakeSession } from "./fakes.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

const partnerSaid = (events: LogEvent[]) => events.filter((e) => e.stream === "channel" && e.origin === "partner" && e.kind === "ai_msg").map((e) => (e.body as Bodies["ai_msg"]).text);
const settle = async (p: { idle(): Promise<void> }) => {
  for (let i = 0; i < 5; i++) {
    await p.idle();
    await Bun.sleep(5);
  }
};

function world() {
  const clock = new FakeClock(Date.parse("2026-11-21T09:00:00Z"));
  const fc = fakeCore(new PartnerClock(), mkdtempSync(join(tmpdir(), "ducter-first-answer-")));
  const ran: string[] = [];
  const fr = fakeRunner(async (input: string, s: FakeSession) => {
    ran.push(s.spec.harness);
    const asked = [...input.matchAll(/\[user\] ([^\n]+)/g)].map((m) => m[1]!);
    s.say(asked.length > 1 ? `[[A B]] 答：${asked.join(" / ")}` : `答：${asked.join(" / ")}`);
    s.end();
  });
  // A fresh Mac: Claude Code isn't signed in; pi is there once the pasted key makes it so.
  const home = [
    { harness: "claude-code", installed: false, loggedIn: false },
    { harness: "pi", installed: false, loggedIn: false },
  ];
  const hold = createBrainHold({ log: fc.core.log, clock, base: () => "pi", home: () => home });
  fc.core.brainHold = hold;
  const partner = createPartner(fc.core, fr.runner, { now: () => clock.now(), persistState: false, prewarm: false, settleMs: 0, onError: () => {}, memory: fakeMemory().memory, bridge: null });
  stops.push(() => partner.close(), () => hold.stop());
  const user = (text: string) => partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }));
  return { fc, ran, home, hold, partner, user };
}

test("nothing to think with: the message is kept, said once, and answered first when a key arrives", async () => {
  const w = world();
  expect(w.hold.blind()).toBe(true);
  w.user("周末带爸妈去哪儿吃饭好？");
  await settle(w.partner);
  // No turn on an agent that isn't there; one plain line instead.
  expect(w.ran).toEqual([]);
  expect(partnerSaid(w.fc.events)).toEqual([said("zh", "blind")]);
  // A second message meanwhile: kept too, the line not said again.
  w.user("最好不用排队");
  await settle(w.partner);
  expect(w.ran).toEqual([]);
  expect(partnerSaid(w.fc.events)).toHaveLength(1);
  // The pasted key made pi ready: the home's agents change, and both are answered, in one turn.
  w.home[1] = { harness: "pi", installed: true, loggedIn: true };
  w.hold.seen();
  await settle(w.partner);
  expect(w.ran).toHaveLength(1); // one turn, on whatever core says it thinks with (brain.ts)
  const out = partnerSaid(w.fc.events);
  expect(out).toHaveLength(2);
  expect(out[1]).toContain("周末带爸妈去哪儿吃饭好？");
  expect(out[1]).toContain("最好不用排队");
});

test("nothing to think with: a timer that comes due is said once, with why, and a message after it still hears", async () => {
  const w = world();
  const due = () => w.partner.onTrigger(w.fc.core.log.append({ stream: "channel", origin: "system", kind: "waiter", body: { waiterId: "w1", at: "2026-11-21T09:00:00.000Z", reason: "给妈妈打电话", state: "fired" } }));
  due();
  await settle(w.partner);
  expect(partnerSaid(w.fc.events)).toEqual([`${said("zh", "due", { what: "给妈妈打电话" })}${said("zh", "blind")}`]);
  w.user("周末去哪儿吃饭好？");
  await settle(w.partner);
  expect(partnerSaid(w.fc.events).slice(1)).toEqual([said("zh", "blind")]);
  w.home[1] = { harness: "pi", installed: true, loggedIn: true };
  w.hold.seen();
  await settle(w.partner);
  expect(w.ran.length).toBeGreaterThan(0);
  expect(partnerSaid(w.fc.events).filter((l) => l.includes("到点了"))).toHaveLength(1);
});

test("in English, and a home that can think never hears the line", async () => {
  const w = world();
  w.fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "warm up" } });
  w.home[0] = { harness: "claude-code", installed: true, loggedIn: true };
  w.hold.seen();
  expect(w.hold.blind()).toBe(false);
  w.user("What's a good name for a cat?");
  await settle(w.partner);
  expect(partnerSaid(w.fc.events).some((t) => t === said("en", "blind") || t === said("zh", "blind"))).toBe(false);
  expect(w.ran.length).toBeGreaterThan(0);
});

test("the line in both languages names the two ways in, never an agent the person doesn't have as broken", () => {
  expect(said("zh", "blind")).toContain("API 密钥");
  expect(said("en", "blind")).toContain("API key");
  expect(said("en", "blind")).not.toMatch(/isn't working|out of credit/);
});

// research/264 finding 5: the first time the home can think, the partner says so, once, ever.
const hello = (w: ReturnType<typeof world>, text: string, blindLine: string) =>
  w.fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: `${text} ${blindLine}`, first: { starts: [], blindLine } } });
const blindEn = "One thing first: I have nothing to think with yet. Sign in to Claude Code or Codex, or paste an API key below, and I'm ready.";
const canThinks = (w: ReturnType<typeof world>) => w.fc.events.filter((e) => e.kind === "ai_msg" && (e.body as Bodies["ai_msg"]).canThink);

test("an agent signs in after a blind hello: one canThink line, in the hello's language, never again", async () => {
  const w = world();
  hello(w, "Good afternoon, I'm Ducter. Tell me anything you'd like done.", blindEn);
  w.home[0] = { harness: "claude-code", installed: true, loggedIn: true };
  w.hold.seen();
  await settle(w.partner);
  expect(canThinks(w).map((e) => (e.body as Bodies["ai_msg"]).text)).toEqual([said("en", "canThink")]);
  // D825: by code, so in every table too: a zh client reads it in zh, an en one in en.
  const line = canThinks(w)[0]!.body as Bodies["ai_msg"];
  expect(shownIn(line, "zh").text).toBe(said("zh", "canThink"));
  expect(shownIn(line, "en-GB").text).toBe(said("en", "canThink"));
  expect(w.ran).toEqual([]); // a line by code: no turn for it
  // Signed out and in again: never said twice.
  w.home[0] = { harness: "claude-code", installed: true, loggedIn: false };
  w.hold.seen();
  w.home[0] = { harness: "claude-code", installed: true, loggedIn: true };
  w.hold.seen();
  await settle(w.partner);
  expect(canThinks(w)).toHaveLength(1);
});

test("with a kept message, the canThink line says its answer comes first, then the answer", async () => {
  const w = world();
  hello(w, "下午好，我是 Ducter。", "不过我现在还没有能用来思考的 AI：登录 Claude Code 或 Codex，或者在下面贴一个 API 密钥，我就能开始。");
  w.user("周末带爸妈去哪儿吃饭好？");
  await settle(w.partner);
  w.home[1] = { harness: "pi", installed: true, loggedIn: true };
  w.hold.seen();
  await settle(w.partner);
  const out = partnerSaid(w.fc.events);
  const at = out.indexOf(said("zh", "canThinkKept"));
  expect(at).toBeGreaterThan(0);
  expect(out[at + 1]).toContain("周末带爸妈去哪儿吃饭好？");
  // D825: an en client on the same home reads the line in en.
  expect(shownIn(canThinks(w)[0]!.body as Bodies["ai_msg"], "en").text).toBe(said("en", "canThinkKept"));
});

test("a hello that could already think never hears the canThink line", async () => {
  const w = world();
  w.fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi there, I'm Ducter.", first: { starts: [] } } });
  w.home[0] = { harness: "claude-code", installed: true, loggedIn: true };
  w.hold.seen();
  await settle(w.partner);
  expect(canThinks(w)).toHaveLength(0);
});
