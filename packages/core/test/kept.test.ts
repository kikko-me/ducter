// D1279: what is worked out from the Log is kept with what it was read from, and made again only when that moved.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { createKept, guarded, keptMap, look, moment, past, source, strict } from "../src/kept.ts";
import { newForget } from "../src/forget.ts";
import { openLog } from "../src/log.ts";

const dirs: string[] = [];
const was = { ...strict };
afterEach(() => {
  Object.assign(strict, was);
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function home(at = 1_000_000) {
  const dir = mkdtempSync(join(tmpdir(), "kept-"));
  dirs.push(dir);
  const clock = { at, now: () => clock.at };
  const log = openLog({ path: join(dir, "log.db"), persona: "p", clock: clock as never });
  const said: string[] = [];
  const kept = createKept({ clock, say: (l) => said.push(l) });
  const step = (task: string, text: string) => log.append({ stream: `task:${task}`, origin: "task", kind: "task_event", body: { taskId: task, role: "assistant", text } } as never);
  const report = (task: string, summary: string) => log.append({ stream: `task:${task}`, origin: "task", kind: "report", body: { taskId: task, state: "progress", summary } } as never);
  return { log: log as LogStore & { close(): void }, clock, kept, said, step, report };
}

test("a view is made again only by an event it would have read", () => {
  const h = home();
  let made = 0;
  const last = h.kept.view("the last report", (task) => (made++, (h.log.read({ stream: `task:${task}`, kinds: ["report"], limit: 1 })[0]?.body as { summary?: string } | undefined)?.summary));
  h.report("a", "one");
  expect([last("a"), last("a"), made]).toEqual(["one", "one", 1]);
  h.step("a", "a step");
  h.report("b", "another's");
  expect([last("a"), made]).toEqual(["one", 1]);
  h.report("a", "two");
  expect([last("a"), made]).toEqual(["two", 2]);
});

test("a view of views is made again only when one of them is another; what they share is made once", () => {
  const h = home();
  const made = { count: 0, line: 0 };
  const count = h.kept.view("how many", (task) => (made.count++, h.log.read({ stream: `task:${task}`, kinds: ["report"] }).length > 1 ? "many" : "few"));
  const line = h.kept.view("the line", (task) => (made.line++, `${task}: ${count(task)}`));
  h.report("a", "1");
  expect(line("a")).toBe("a: few");
  h.report("a", "2");
  expect([line("a"), { ...made }]).toEqual(["a: many", { count: 2, line: 2 }]);
  h.report("a", "3"); // still many
  expect([line("a"), { ...made }]).toEqual(["a: many", { count: 3, line: 2 }]);
});

test("the clock is no input, only the moment it matters: made again right after it, through a view of views too", () => {
  const h = home(100);
  let made = 0;
  const fresh = h.kept.view("fresh", () => (made++, past(h.clock, 200) ? "old" : "new"));
  const outer = h.kept.view("outer", () => `it is ${fresh("")}`);
  expect(outer("")).toBe("it is new");
  h.clock.at = 200;
  expect([outer(""), made]).toEqual(["it is new", 1]);
  h.clock.at = 201;
  expect([outer(""), made]).toEqual(["it is old", 2]);
  h.clock.at = 9999;
  expect([outer(""), made]).toEqual(["it is old", 2]);
});

test("what can't say when it moves is asked once in a drawing, and compared, also when its owner writes in place", () => {
  const h = home();
  const settings = { words: { lang: "en" } };
  let asked = 0;
  let made = 0;
  const v = h.kept.view("greeting", (who) => (made++, `${look("the language", () => (asked++, settings.words)).lang} ${who}`));
  expect(moment(() => [v("a"), v("b")])).toEqual(["en a", "en b"]);
  expect([asked, made]).toEqual([1, 2]);
  settings.words.lang = "zh";
  expect(moment(() => [v("a"), v("b")])).toEqual(["zh a", "zh b"]);
  expect([asked, made]).toEqual([2, 4]);
});

test("a source and a map say what moved, by key", () => {
  const h = home();
  const made: string[] = [];
  const names = keptMap<string>("names", [["a", "Ada"]]);
  const loud = source("loudness");
  let up = false;
  const name = h.kept.view("a name", (id) => (made.push(id), loud.read(), up ? names.get(id)?.toUpperCase() : names.get(id)));
  const all = h.kept.view("every name", () => [...names.values()].join(" "));
  expect([name("a"), name("b"), all("")]).toEqual(["Ada", undefined, "Ada"]);
  names.set("b", "Bo");
  expect([name("a"), name("b"), all("")]).toEqual(["Ada", "Bo", "Ada Bo"]);
  expect(made).toEqual(["a", "b", "b"]);
  up = true;
  loud.changed();
  expect([name("a"), name("b")]).toEqual(["ADA", "BO"]);
});

test("a read around the door fails here; a real home says so once and doesn't keep that view", () => {
  const h = home();
  const o = guarded("tasks", { get: (id: string) => id, list: () => [h.clock.at] }, ["get"]);
  const bad = h.kept.view("bad", () => o.list()[0]);
  expect(() => bad("")).toThrow("a view read tasks.list");
  expect(() => h.kept.view("bad clock", () => Date.now())("")).toThrow("Date.now()");
  expect(() => h.kept.view("bad date", () => new Date().getTime())("")).toThrow("new Date()");
  expect(h.kept.view("a given date", () => new Date(5).getTime())("")).toBe(5);
  expect(() => h.kept.view("writes", () => h.report("a", "x"))("")).toThrow("a write (report)");
  expect(Math.abs(Date.now() - new Date().getTime())).toBeLessThan(1000); // the clock is back
  strict.on = false;
  h.clock.at = 5;
  expect(bad("")).toBe(5);
  h.clock.at = 6;
  expect(bad("")).toBe(6);
  expect(h.said).toEqual(["[kept] bad read tasks.list, which can't say when it changes: it is made anew each time"]);
});

test("what is kept is compared with one made anew: a difference is named by the input it missed, and that one is never kept again", () => {
  const h = home();
  const hidden = { n: 1 };
  const v = h.kept.view("a sum", (task) => h.log.read({ stream: `task:${task}`, kinds: ["report"] }).length + hidden.n, { check: true });
  h.report("a", "1");
  strict.check = 1;
  expect(v("a")).toBe(2);
  hidden.n = 10;
  expect(() => v("a")).toThrow("a sum of a wasn't as it is when made anew; missed: a change nobody said, of one of: nothing it says it reads");
  strict.on = false;
  expect(v("a")).toBe(11);
  hidden.n = 20;
  strict.check = 0;
  expect(v("a")).toBe(21);
  expect(h.said).toHaveLength(1);
  expect(h.kept.stats().untrusted).toEqual(["a sum\0a"]);
});

test("a view that fails is made again next time, and so is what it stands in", () => {
  const h = home();
  const s = source("mood");
  let ok = true;
  const inner = h.kept.view("inner", () => (s.read(), ok ? 1 : (() => { throw new Error("not now"); })()));
  const outer = h.kept.view("outer", () => inner("") + 1);
  expect(outer("")).toBe(2);
  ok = false;
  s.changed();
  expect(() => outer("")).toThrow("not now");
  expect(() => outer("")).toThrow("not now");
  ok = true;
  expect(outer("")).toBe(2);
});

test("what it holds is bounded: the one wanted longest ago goes first and is right when it is wanted again", () => {
  const h = home();
  const kept = createKept({ clock: h.clock, bytes: 40_000, most: 50 });
  let made = 0;
  const leaf = kept.view("text", (id) => (made++, `${h.log.read({ stream: `task:${id}`, kinds: ["report"] }).length} ${"x".repeat(1000)}`));
  const top = kept.view("top", (id) => leaf(id).split(" ")[0]);
  for (let i = 0; i < 300; i++) expect(top(`t${i}`)).toBe("0");
  expect(kept.stats().bytes).toBeLessThanOrEqual(40_000);
  expect(kept.stats().views).toBeLessThanOrEqual(110);
  const n = made;
  expect(top("t299")).toBe("0");
  expect(made).toBe(n);
  h.report("t0", "came back");
  expect(top("t0")).toBe("1");
});

test("a long random life: each view, asked whenever, is what it would be if nothing were kept", () => {
  for (let seed = 1; seed <= 40; seed++) {
    let x = seed * 7919;
    const rnd = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff), (x >> 8) % n);
    const h = home();
    strict.check = 0; // compared below, by hand
    const kept = createKept({ clock: h.clock, bytes: rnd(2) ? 4_000 : 1 << 20, most: 30 });
    const names = keptMap<string>("names");
    const outside = { v: 0 };
    const read = {
      count: (t: string) => h.log.read({ stream: `task:${t}`, kinds: ["report"] }).length,
      text: (t: string) => h.log.read({ stream: `task:${t}`, kinds: ["task_event"], text: "needle", limit: 3 }).map((e) => e.seq),
      name: (t: string) => names.get(t) ?? "nobody",
      day: (t: string) => h.log.read({ stream: `task:${t}`, kinds: ["report"], limit: 5 }).filter((e) => !past(h.clock, Date.parse(e.ts) + 50)).length,
      out: () => look("outside", () => outside.v),
    };
    const v = Object.fromEntries(Object.entries(read).map(([k, f]) => [k, kept.view(k, f as (t: string) => unknown)])) as Record<keyof typeof read, (t: string) => unknown>;
    const make = (f: Record<keyof typeof read, (t: string) => unknown>) => (t: string) => [f.name(t), (f.count(t) as number) > 3 ? f.day(t) : f.text(t), rnd === undefined ? 0 : t === "a" ? f.out(t) : 0];
    const sheet = kept.view("sheet", make(v));
    const both = kept.view("both", (t) => [sheet(t), sheet("a")]);
    for (let i = 0; i < 250; i++) {
      const t = "abcd"[rnd(4)]!;
      const k = rnd(9);
      if (k === 0) h.report(t, "r");
      else if (k === 1) h.step(t, rnd(3) ? "words" : "a needle");
      else if (k === 2) names.set(t, `n${rnd(3)}`);
      else if (k === 3) names.delete(t);
      else if (k === 4) h.clock.at += rnd(40);
      else if (k === 5) outside.v = rnd(3);
      else {
        const now = make(read as never);
        expect(k === 6 ? sheet(t) : both(t), `seed ${seed}, step ${i}`).toEqual(k === 6 ? now(t) : [now(t), now("a")]);
      }
    }
    h.log.close();
  }
}, 60_000);

test("on a real home one piece is compared at a time; one that was wrong, and all that is made of it, is right from then on", () => {
  const h = home();
  const hidden = { n: 1 };
  let made = 0;
  const low = h.kept.view("the low one", () => (made++, hidden.n));
  const mid = h.kept.view("the middle one", () => low("") + 10);
  const top = h.kept.view("the top one", () => mid("") + 100, { check: true });
  strict.on = false;
  strict.check = 0;
  expect(top("")).toBe(111);
  hidden.n = 2;
  expect(top("")).toBe(111); // nobody said so
  strict.check = 1;
  for (let i = 0; i < 60 && !h.said.length; i++) top("");
  expect(h.said).toEqual(["[kept] the low one of  wasn't as it is when made anew; missed: a change nobody said, of one of: nothing it says it reads. It is made from the ground each time from now on"]);
  strict.check = 0;
  expect(top("")).toBe(112);
  hidden.n = 3;
  expect(top("")).toBe(113);
  expect(mid("")).toBe(13);
});

test("what reads around the door is made anew also when only something made of it is asked for", () => {
  const h = home();
  strict.on = false;
  strict.check = 0;
  const tasks = guarded("tasks", { n: 1, count() { return this.n; } });
  const low = h.kept.view("low", () => tasks.count());
  const top = h.kept.view("top", () => low("") * 2);
  expect(top("")).toBe(2);
  tasks.n = 5;
  expect(top("")).toBe(10);
});

for (const way of ["forgotten", "forgotten again"] as const)
  test(`words that are ${way} aren't shown on from what was kept (D1212)`, () => {
    const h = home();
    const body = { text: "Hi", first: { starts: [{ id: "alpha", from: "claude-code", words: "go on with alpha", draft: "alpha", path: "/h/alpha" }], looked: ["claude-code"], look: true } };
    h.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body } as never);
    const hello = h.kept.view("the hello", (_: string) => JSON.stringify(h.log.read({ stream: "channel", kinds: ["ai_msg"], limit: 1 })[0]?.body));
    expect(hello("p")).toContain("go on with alpha");
    if (way === "forgotten") h.log.forget!({ home: "/h", folder: "/h/alpha" });
    else h.log.forget!({ again: [newForget(new Date(h.clock.at + 1).toISOString(), { home: "/h", folder: "/h/alpha" })] });
    expect(hello("p")).not.toContain("go on with alpha");
    h.log.close(); // it still has the file to wash
  });
