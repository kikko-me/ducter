// D1224 (#980): random short lives of a partner whose AI fails in every way and dies, in a Ducter that restarts and
// is killed at any moment, on a fake clock. Whatever happens:
// (1) every message and wake is answered or named in a line; (2) none runs more often than the rule allows (a kill
// or a stop under it gives it one more); (3) no line says something untrue about what was told; (4) no hold is said twice without an
// answer between, a kill, or a message of the person's that found none of theirs waiting; (5) whatever is meant
// for the person and has to wait has its line at once: a message of theirs its reason, or it joined one that did; a
// timer is said to be due, once (twice only over a kill), and the partner is still woken for it once an AI answers; for a result or a routine the reason was said since an answer last got through.
// DUCTER_LIVES=<first>-<last> runs other seeds.
import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBrainHold } from "../../core/src/brain-hold.ts";
import { FakeClock } from "../../core/src/clock.ts";
import type { Bodies, HarnessId, LogEvent } from "../../protocol/src/index.ts";
import { createPartner } from "../src/index.ts";
import { FakeClock as PartnerClock, fakeCore, fakeMemory, fakeRunner, type FakeSession } from "./fakes.ts";

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const REFUSED = ['401: {"message":"no","type":"invalid_authentication_error"}', '429: {"message":"no","type":"exceeded_current_quota_error"}', "Connection error.", '403: {"message":"no"}', '400: {"message":"no"}', '429: {"message":"slow down","type":"rate_limit_reached_error"}'];
const DID = ["nothing", "thought", "looked up", "acted", "led in", "told one"] as const;
/** counted: a group's line had them among its others; stopped: a line said its last run stopped; unsure: Ducter was killed around that run, so it may still wait;
 *  since: how many lines there were when it last began to wait; from: at its last run; chain: when it came, or what it joined did. */
type Item = { kind: "message" | "result" | "routine" | "reminder" | "card" | "group"; name: string; worked: number; may: number; last: boolean; stopped?: boolean; counted?: boolean; unsure?: boolean; woken?: boolean; since: number; from: number; chain: number };

const HOLD = /as soon as it works|as soon as it eases|I'll keep trying|try again in a few minutes|I'll try once more|is answering you|好了我就接着回你|我过几分钟再试|过几分钟我再试一次|先用.*答你/;
const STOPPED = /What I was doing stopped partway|stopped here|停了。|我先停在这里/;
const OTHERS = /and \d+ others asked|和另外 \d+ 个人/; // a group's line names the first, and counts the rest
const isDue = (l: string, name: string) => l.includes(`It's time: ${name}`) || l.includes(`到点了：${name}`);
const UNTOLD = /couldn't tell you about|没能讲给你听/;

async function life(seed: number): Promise<string[]> {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const dirs = [mkdtempSync(join(tmpdir(), "ducter-life-"))];
  const clock = new FakeClock(Date.parse("2026-12-29T01:00:00Z"));
  const events: LogEvent[] = []; // the Log, over every start
  const brain = { harness: "pi" as HarnessId, model: "moonshotai-cn/kimi-k3" };
  const titles = new Map<string, string>();
  const both = r() < 0.4;
  const bad: string[] = [];
  const story: string[] = [];
  const items: Item[] = [];
  let running: Item[] = []; // what the latest run was woken with
  const answers: number[] = [0]; // how many lines there were when an answer got through
  let sick = 0.75;
  const fresh: number[] = []; // how many lines there were when a message of theirs found none waiting, or Ducter was killed
  const killed: number[] = [];
  const said = () => events.filter((e) => e.kind === "ai_msg" && e.origin === "partner").map((e) => (e.body as Bodies["ai_msg"]).text);
  const fail = (s: FakeSession) => s.emit({ role: "system", text: "turn failed", turnEnd: true, raw: { kind: "turn_ended", outcome: "failed", failure: "unknown", reason: pick(REFUSED) } });
  const theirs = (i: Item) => i.kind === "message" || i.kind === "card";
  const open = (i: Item) => theirs(i) && !i.last && !said().slice(i.since).some((l) => l.startsWith("Answer to") && l.includes(i.name)) && (!i.stopped || !!i.unsure);
  const script = (input: string, s: FakeSession) => {
    // What it was woken with, never the background: each item's own trigger line.
    const mine = items.filter((i) => input.replace(/<conversation_so_far>[^]*<\/conversation_so_far>/, "").split("\n").some((l) => l.includes(i.name) && !/^#\d|^\[\d\d:\d\d|^\[Ducter told|^\[system\]|^\[note\]/.test(l)));
    running = mine;
    for (const i of mine) {
      if (i.last) bad.push(`${i.name} ran again after its last run`);
      i.from = said().length;
      i.stopped = i.unsure = false;
    }
    if (r() >= sick) {
      for (const i of mine) i.woken = true;
      if (/^\[system\] You told the user .*\[\[later\]\]/m.test(input)) return s.say("OK"), s.end(), void answers.push(said().length + 1); // it needed no tool: the held line goes out
      const again = /^\[system\] You wrote this in a turn that holds several[^]*?wasn't shown: "([^]*?)"\. They are/m.exec(input)?.[1];
      if (again) {
        // D1266: asked which of the turn's things that was about: said again by its letters, or not said.
        const of = items.filter((i) => again.includes(i.name)).map((i) => ({ i, l: [...input.matchAll(/([A-Z]{1,2}): ([^;]*)/g)].find((m) => m[2]!.includes(i.name))?.[1] }));
        s.say(r() < 0.8 && of.every((x) => x.l) ? of.map((x) => `[[${x.l}]] Answer to ${x.i.name}.`).join("\n") : "Said.");
        return s.end(), void answers.push(said().length + 1);
      }
      story.push(`answers ${mine.map((i) => i.name)}`);
      // D1266: several things in one turn are answered apart, each by its letter; now and then it forgets to.
      const letterOf = (i: Item) => /^\[([A-Z]{1,2})\] /.exec(input.split("\n").find((l) => l.includes(i.name) && /^\[[A-Z]{1,2}\] /.test(l)) ?? "")?.[1];
      const parts = mine.some(letterOf) && r() < 0.9 ? mine.map((i) => `[[${letterOf(i)}]] Answer to ${i.name}.`) : [`Answer to ${mine.map((i) => i.name).join(" and ") || "that"}.`];
      const text = parts.join("\n\n");
      s.say(mine.length && r() < 0.15 ? `${text} I'll look further. [[later]]` : mine.length && r() < 0.1 ? `${text} Tap Go to keep it.` : text);
      s.end();
      answers.push(said().length + 1);
      for (const i of mine) i.last = true;
      return;
    }
    const did = pick(DID);
    const end = pick(["out of time", "refused", "refused", "died"] as const);
    const cut = end === "out of time";
    story.push(`${did}, then ${end} (${mine.map((i) => i.name)})`);
    if (did === "thought") s.emit({ role: "assistant", thinking: ["Weighing it"] } as never);
    if (did === "led in") s.say("Let me check the details.");
    if (did === "told one") s.say(`Told: ${mine[0]?.name ?? "it"}.`);
    if (did === "looked up" || did === "led in") s.emit({ role: "tool", tool: { name: "mcp__ducter__task_read" }, raw: { kind: "tool_call_started" } });
    if (did === "acted") s.emit({ role: "tool", tool: { name: "mcp__ducter__task_send" }, raw: { kind: "tool_call_started" } });
    for (const i of mine) {
      if (did !== "nothing" || cut) i.worked++, (i.woken = true);
      if (i.worked > i.may) bad.push(`${i.name} did something in ${i.worked} runs`);
      if (did === "acted" || did === "led in" || did === "told one" || (did === "looked up" && mine.some(theirs))) i.last = true;
    }
    if (end === "refused") fail(s);
    if (end !== "died") return;
    s.emit({ role: "system", text: "harness exited", raw: { kind: "exited" } });
    s.q.end();
    if (r() < 0.3) throw new Error("prompt rejected: runtime exited");
  };
  /** One start of Ducter: alive until it is stopped, or killed: then nothing it still does counts, and its folder is as it was. */
  function begin() {
    const dir = dirs.at(-1)!;
    const fc = fakeCore(new PartnerClock(), dir);
    fc.events.push(...events);
    let dead!: () => void;
    const me = { dead: false, died: new Promise<void>((res) => (dead = res)) };
    const maybeKilled = () => {
      if (me.dead || r() >= sick * 0.02) return;
      story.push("(killed)");
      me.dead = true;
      dirs.push(`${dir}k`);
      cpSync(dir, dirs.at(-1)!, { recursive: true });
      fresh.push(said().length), killed.push(said().length);
      while (answers.at(-1)! > said().length) answers.pop(); // killed before it was in the Log
      for (const i of items) (i.last = false), i.may++;
      for (const i of running) (i.since = said().length), (i.unsure = true);
      dead();
    };
    const append = fc.core.log.append.bind(fc.core.log);
    fc.core.log.append = ((e: never) => {
      const ev = append(e) as LogEvent;
      if (me.dead) return ev;
      events.push(ev);
      if (ev.kind === "ai_msg" && STOPPED.test((ev.body as Bodies["ai_msg"]).text)) for (const i of running) i.stopped = true;
      if (ev.kind === "ai_msg" && OTHERS.test((ev.body as Bodies["ai_msg"]).text)) for (const i of items) if (i.kind === "group" && i.worked) i.counted = true;
      maybeKilled();
      return ev;
    }) as never;
    fc.core.settings = { get: () => ({ brain, memory: true }) } as unknown as typeof fc.core.settings;
    fc.core.tasks.get = ((id: string) => (titles.has(id) ? { taskId: id, title: titles.get(id) } : undefined)) as never;
    const fr = fakeRunner(async (input: string, s: FakeSession) => {
      maybeKilled();
      if (!me.dead) script(input, s);
      maybeKilled();
    });
    const opened = fr.runner.harness.start.bind(fr.runner.harness);
    fr.runner.harness.start = async (spec) => {
      if (me.dead || r() >= sick * 0.15) return opened(spec);
      story.push("wouldn't start");
      throw new Error("spawn failed");
    };
    const hold = createBrainHold({ log: fc.core.log, clock, base: () => "pi", home: () => (both ? ["pi", "codex"] : ["pi"]).map((harness) => ({ harness, loggedIn: true })) });
    fc.core.brainHold = hold;
    const partner = createPartner(fc.core, fr.runner, { now: () => clock.now(), persistState: true, prewarm: false, settleMs: 0, goneMs: 1, turnTimeoutMs: 12, onError: (e) => void (process.env.DUCTER_LIVES && story.push(`! ${(e as Error).message}`)), memory: fakeMemory().memory, bridge: null });
    return { me, fc, hold, partner };
  }
  let d = begin();
  const quiet = async () => {
    for (;;) {
      await Promise.race([d.partner.idle(), d.me.died]);
      if (!d.me.dead) return;
      const old = d;
      old.partner.stop();
      old.hold.stop();
      d = begin();
      await Bun.sleep(1);
    }
  };
  const settle = async () => {
    for (let i = 0; i < 3; i++) await quiet(), await Bun.sleep(1);
    for (const i of items) if (open(i) && said().length <= i.chain) bad.push(`${i.name} waits and nobody said why`);
    for (const i of items) {
      if (i.last || said().some((l) => l.includes(i.name))) continue;
      if (i.kind === "reminder") bad.push(`${i.name} is due and wasn't told`);
      if ((i.kind === "result" || i.kind === "routine") && !said().slice(answers.at(-1)).some((l) => HOLD.test(l))) bad.push(`${i.name} waits and nobody said why`);
    }
  };
  const later = async (tries: number) => {
    for (let i = 0; i < tries; i++) clock.advance(11 * 60_000), await quiet(), await Bun.sleep(0);
    await settle();
  };
  const add = (kind: Item["kind"]) => {
    const n = items.length + 1;
    const name = { message: `question ${n}q`, result: `Errand ${n}e`, routine: `News ${n}r`, reminder: `Call number ${n}c`, card: `Plan ${n}p`, group: `Ann${n}g` }[kind];
    const joined = items.find(open);
    const it: Item = { kind, name, worked: 0, may: 2, last: false, since: said().length, from: said().length, chain: joined?.chain ?? said().length };
    if (theirs(it) && (!joined || joined.unsure)) fresh.push(said().length);
    items.push(it);
    story.push(`+ ${name}`);
    const put = (origin: string, k: string, body: object) => ((e) => d.me.dead || d.partner.onTrigger(e))(d.fc.core.log.append({ stream: "channel", origin, kind: k, body } as never));
    if (kind === "message") put("user", "user_msg", { text: `Please answer my ${name}` });
    if (kind === "reminder") put("system", "waiter", { waiterId: `w${n}`, at: "2026-12-29T01:00:00.000Z", reason: name, state: "fired" });
    if (kind === "routine") put("system", "routine", { routineId: `r${n}`, name, state: "paused", pausedBy: "system" });
    if (kind === "result") titles.set(`tk${n}`, name), put("worker", "report", { taskId: `tk${n}`, state: "done", summary: `${name} is done`, evidence: [] });
    if (kind === "group") put("user", "chat_other", { kind: "slack", chat: "C1", who: name, text: "@Ducter the numbers, please", messageId: `m${n}` });
    if (kind === "card") {
      d.fc.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: `d${n}`, question: name, goLabel: "Go", defaultOption: "hold" } } as never);
      if (d.me.dead) return void items.pop(); // killed with the card up: never answered
      put("user", "decision_resolved", { decisionId: `d${n}`, option: "go", by: "user" });
    }
  };
  await Bun.sleep(1);
  for (let i = 0, n = 3 + Math.floor(r() * 6); i < n; i++) {
    const x = r();
    if (x < 0.65) {
      add(pick(["message", "message", "result", "routine", "reminder", "card", "group"] as const));
      if (d.me.dead || r() < 0.6) await settle();
    } else if (x < 0.85) story.push("(time)"), await later(pick([1, 2, 6]));
    else {
      story.push("(restart)");
      await quiet();
      if (r() < 0.5) add(pick(["message", "result"] as const)); // stopped under a turn
      if (!d.me.dead) await Promise.race([d.partner.close(), d.me.died]);
      d.hold.stop();
      // The turn it was stopped under is carried on by the next start.
      for (const i of items) if (!said().some((l) => l.includes(i.name)) && !i.stopped) (i.last = false), i.may++;
      if (!d.me.dead) dirs.push(dirs.at(-1)!), (d = begin());
      await settle();
    }
  }
  if (r() < 0.3) story.push("(8 h more of it)"), await settle(), await later(44);
  sick = 0;
  story.push("(all well)");
  await settle();
  await later(6);
  add("message"); // whoever wrote in a group after the last line about it is in the next
  await settle();
  await later(2);
  const all = said();
  for (const i of items) {
    const named = all.some((l) => l.includes(i.name));
    if (i.kind === "reminder" && !i.woken) bad.push(`${i.name} was said to be due, and the partner never woken for it`);
    if (!named && !i.counted && !(theirs(i) && i.stopped)) bad.push(`${i.name} ended without a word`);
  }
  all.forEach((l, n) => {
    if (UNTOLD.test(l)) for (const i of items) if (i.kind !== "reminder" && l.includes(i.name) && all.slice(0, n).some((x) => x.includes(i.name))) bad.push(`"${l}" but ${i.name} was told`);
    for (const i of items.filter((x) => x.kind === "reminder" && isDue(l, x.name))) {
      const first = all.findIndex((x) => isDue(x, i.name));
      if (first < n && !killed.some((k) => k > first && k <= n)) bad.push(`${i.name} was said to be due twice`);
    }
    if (!HOLD.test(l)) return;
    const before = all.lastIndexOf(l, n - 1);
    if (n > 0 && before >= 0 && ![...answers, ...fresh].some((a) => a > before && a <= n)) bad.push(`said twice with no answer between: "${l}"`);
  });
  await d.partner.close();
  d.hold.stop();
  for (const x of new Set(dirs)) rmSync(x, { recursive: true, force: true });
  return bad.length ? [`seed ${seed}`, ...bad, "--", ...story, "--", ...all] : [];
}

test("Random lives: nothing meant for the person ends without a word, runs too often, or is said untrue", async () => {
  const [first, last] = (process.env.DUCTER_LIVES ?? "1-300").split("-").map(Number) as [number, number];
  const broken: string[][] = [];
  for (let a = first; a <= last; a += 25) broken.push(...(await Promise.all(Array.from({ length: Math.min(25, last - a + 1) }, (_, i) => life(a + i)))).filter((x) => x.length));
  if (broken.length) console.log(`${broken.length} broken\n` + broken.sort((a, b) => a.length - b.length).slice(0, 3).map((b) => b.join("\n")).join("\n\n"));
  expect(broken.map((b) => b[0])).toEqual([]);
}, 240_000);
