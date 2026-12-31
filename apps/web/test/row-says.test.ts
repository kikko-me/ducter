// D1152: one row, one budget. What a task's row says, as a table of the shapes a board really holds:
// its mark, its one time, its one sentence, at most three facts in the spec's order, and what went to
// the tooltip; then the budget itself, over every shape, room and heading.
import { afterAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { strings } from "../src/i18n.ts";
import { A } from "../src/app.ts";
import { ROW_FACTS, rowSays, rowTip, usualProject, type RowCtx, type RowSays } from "../src/row-says.ts";
import { roundsAsOne, listShape } from "../src/onhand-list.tsx";
import { nameWords } from "../src/task-name.tsx";
import { markSeen, resetSeen } from "../src/seen.ts";
import { Store, type Task } from "../src/store.ts";

// Noon today, so "in half an hour" is never another day. The clock stands there too: what was seen, and
// when, is read from it, and before noon the rows below would lie in its future.
const now = new Date(new Date().setHours(12, 0, 0, 0)).getTime();
const MIN = 60_000;
const iso = (ms: number) => new Date(now + ms).toISOString();
const ORCHARD = "github.com/acme/orchard";
const SITE = "github.com/acme/website";
const repo = (name: string, device = "local") => ({ kind: "repo", device, repoPath: `/w/${name}`, branch: "b" });
const pr = (n: number, more: object = {}, state = "open") => ({ pr: `acme/orchard#${n}`, url: `https://github.com/acme/orchard/pull/${n}`, state, at: iso(-MIN), standing: { at: iso(-MIN), title: "t", head: "352a5bf1", checks: { total: 14, passed: 14, failed: [], pending: [] }, ...more } });

type Over = Record<string, unknown>;
const card = (id: string, over: Over) => ({ taskId: id, persona: "default", title: id, place: repo("orchard"), harness: "claude-code", attention: "working", residency: "warm", openedAt: iso(-90 * MIN), updatedAt: iso(-20 * MIN), projectKey: ORCHARD, projectName: "orchard", ...over });
const waiter = (id: string, over: Over) => ({ waiterId: `w-${id}`, taskId: id, reason: "", state: "armed", armedAt: iso(-10 * MIN), ...over });

const CASES: { id: string; over: Over; wait?: Over; seen?: boolean; want: Partial<RowSays> & { factWords?: string[]; leftHas?: string[] } }[] = [
  { id: "working", over: { gist: { text: "Reading the three importers.", reportSeq: 1 } }, want: { mark: "working", sentence: "Reading the three importers.", factWords: [] } },
  { id: "waiting on a review", over: { attention: "blocked", prs: [pr(2226, { awaiting: ["lina"] })] }, wait: { reason: "lina reviews #2226", check: { kind: "command" }, everyMs: 30 * MIN, lastLookAt: iso(-10 * MIN), nextLookAt: iso(20 * MIN) }, want: { mark: "waiting", time: "waiting 10 min", sentence: "Waiting for lina to review", factWords: ["#2226"] } },
  { id: "waiting on a time", over: { attention: "blocked" }, wait: { reason: "the build finishes", at: iso(30 * MIN) }, want: { mark: "waiting", time: "back at 12:30", sentence: "Waiting until the build finishes" } },
  { id: "its own program still runs", over: { attention: "blocked", truth: { state: "working", wait: { name: "The program it waits for is still running, until the browser tests end" }, since: iso(-20 * MIN) } }, wait: { reason: "the browser tests end", check: { argv: ["pgrep", "x"] }, everyMs: 2 * MIN, nextLookAt: iso(MIN) }, want: { mark: "working", sentence: "The program it waits for is still running, until the browser tests end", factWords: [] } },
  { id: "waiting, nobody knows for how long", over: { attention: "done", prs: [pr(2229, { checks: { total: 14, passed: 11, failed: [], pending: ["e2e"] } })] }, want: { mark: "waiting", time: "", factWords: ["#2229 Checks 11/14"] } },
  { id: "in review, two asked", over: { attention: "done", prs: [pr(2230, { awaiting: ["mei", "lina"] })] }, want: { mark: "waiting", time: "", sentence: "Waiting for mei and lina to review", factWords: ["#2230"] } },
  { id: "at work, nothing better to say", over: {}, want: { mark: "working", sentence: "Nothing said yet", ink: "muted", factWords: [] } },
  { id: "needs you", over: { attention: "needs_you" }, want: { mark: "needs", ink: "needs" } },
  { id: "failed", over: { attention: "failed" }, want: { mark: "failed", ink: "failed" } },
  { id: "failed after it said done", over: { attention: "failed", lastReport: { taskId: "x", state: "done", summary: "Nightly build: done.", evidence: [], questions: [] } }, want: { mark: "failed", ink: "failed", sentence: "It stopped on an error I didn't recognise." } },
  { id: "failed, and said why", over: { attention: "failed", lastReport: { taskId: "x", state: "failed", summary: "The disk is full.", evidence: [], questions: [] } }, want: { mark: "failed", ink: "failed", sentence: "The disk is full." } },
  { id: "done, merged", over: { attention: "done", prs: [pr(15773, {}, "merged")], gist: { text: "The index is read once.", reportSeq: 1 } }, want: { mark: "done", ink: "muted", time: "11:40", factWords: ["#15773 Merged"] } },
  { id: "elsewhere", over: { projectKey: SITE, projectName: "website", place: repo("website") }, want: { mark: "working", factWords: ["website"] } },
  { id: "stopped", over: { attention: "blocked", updatedAt: iso(-3 * 60 * MIN) }, seen: true, want: { mark: "stopped", ink: "", time: "3 h ago", factWords: [] } },
  { id: "stopped, not looked at", over: { attention: "blocked", updatedAt: iso(-3 * 60 * MIN) }, want: { mark: "needs", ink: "needs" } },
  { id: "round done", over: { attention: "done", going: true, gist: { text: "Nothing new this round.", reportSeq: 1 } }, seen: true, want: { mark: "going", time: "11:40", sentence: "Nothing new this round." } },
  { id: "in rounds", over: { attention: "blocked", truth: { state: "waiting", since: iso(-20 * MIN) }, rounds: { everyMs: 60 * MIN, nextAt: iso(40 * MIN), last: { state: "done", line: "Read five pull requests." } } }, want: { mark: "rounds", sentence: "Read five pull requests.", factWords: [], leftHas: ["A round every hour"] } },
  { id: "a goal", over: { until: { condition: "every section", maxTries: 9, state: "on", tries: [{ n: 1, verdict: "no", summary: "", by: "check", at: iso(-MIN), progress: { done: 0, total: 12, unit: "items" } }] } }, want: { mark: "working", factWords: ["0 of 12 done"], leftHas: ["Try 2"] } },
  { id: "handed off", over: { holders: [{ role: "handoff", to: "Merge watch" }], changes: { files: 2, adds: 40, dels: 7 } }, want: { mark: "working", factWords: [], leftHas: ["+40 −7", "Claude Code"] } },
  { id: "another partner's", over: { persona: "p-work" }, want: { mark: "working", partner: "p-work" } },
  { id: "everything at once", over: { projectKey: SITE, projectName: "website", place: repo("website", "attic"), changes: { files: 2, adds: 40, dels: 7 }, holders: [{ role: "review", keep: "Merge watch" }], prs: [pr(9, { checks: { total: 14, passed: 11, failed: [], pending: ["x"] } })], until: { condition: "c", maxTries: 9, state: "on", tries: [{ n: 1, verdict: "no", summary: "", by: "check", at: iso(-MIN), progress: { done: 3, total: 12, unit: "items" } }] } }, want: { factWords: ["#9 Checks 11/14", "3 of 12 done", "website"], leftHas: ["+40 −7", "Try 2"] } },
];

const CTX: RowCtx = { room: "board", project: ORCHARD, computer: "local", partner: "default" };
const row = (id: string, ctx: Partial<RowCtx> = {}) => rowSays(A.S.tasks.get(id)!, { ...CTX, ...ctx }, now);

const had = { partners: A.partners, devices: A.devices };
afterAll(() => (setSystemTime(), resetSeen(), void Object.assign(A, had)));

beforeEach(() => {
  setSystemTime(new Date(now));
  resetSeen({ get: () => null, set: () => {} }, new Date(now).toISOString()); // not what an earlier file left
  A.S = new Store();
  A.L = strings("en");
  A.send = () => {};
  A.S.welcomed = true;
  A.receive({ t: "on_hand", onHand: { tasks: CASES.map((c) => card(c.id, c.over)), counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: CASES.flatMap((c) => (c.wait ? [waiter(c.id, c.wait)] : [])), missed: [] } } as never);
  A.devices = undefined as never; // one computer, whatever ran before
  A.partners = [{ id: "default" }, { id: "p-work" }] as never;
  for (const c of CASES) if (c.seen) markSeen(c.id, c.over.updatedAt as string ?? iso(-20 * MIN));
});

describe("D1152: what each task's row says", () => {
  for (const c of CASES)
    test(c.id, () => {
      const s = row(c.id);
      const { factWords, leftHas, ...want } = c.want;
      expect(s).toMatchObject(want);
      if (factWords) expect(s.facts.map((f) => f.words)).toEqual(factWords);
      for (const w of leftHas ?? []) expect(s.left).toContain(w);
      expect(rowTip(s).split("\n")[0]).toBe(c.id);
    });
});

describe("D1152: the budget", () => {
  const rooms = ["board", "list", "sidebar", "phone"] as const;
  test("never more than three facts, in the spec's order, in any room or language", () => {
    const order = ["pr", "count", "where"];
    for (const lang of ["en", "zh"] as const) {
      A.L = strings(lang);
      for (const c of CASES)
        for (const room of rooms) {
          const s = row(c.id, { room, project: "" });
          expect(s.facts.length).toBeLessThanOrEqual(room === "sidebar" ? 0 : room === "phone" ? 1 : ROW_FACTS);
          const at = s.facts.map((f) => order.indexOf(f.kind));
          expect(at).toEqual([...new Set(at)].sort());
          for (const w of [s.time, s.sentence, ...s.facts.map((f) => f.words)]) {
            expect(w).not.toContain(" · ");
            expect(w).not.toContain("\n");
          }
          // What the tooltip adds is what the row left out, never what it says.
          for (const w of [s.sentence, ...s.facts.map((f) => f.words)]) expect(s.left).not.toContain(w);
        }
    }
  });
  test("a fact its heading says is not said again", () => {
    for (const c of CASES) {
      const bare = row(c.id, { project: "" });
      for (const f of bare.facts) {
        const under = row(c.id, { project: "", headings: [f.words] });
        expect(under.facts.map((g) => g.words)).not.toContain(f.words);
        expect(under.left).not.toContain(f.words);
      }
    }
  });
  test("the sidebar: a second line only for what asks or why it stopped, and no time on a wait", () => {
    for (const c of CASES) {
      const s = row(c.id, { room: "sidebar" });
      if (s.mark !== "needs" && s.mark !== "failed") expect(s.sentence).toBe("");
      if (s.mark === "waiting" || s.mark === "rounds") expect(s.time).toBe("");
    }
    expect(row("done, merged", { room: "sidebar" }).time).toBe("11:40");
  });
  test("a wait's time always says it is a return, in a narrow list too; another day says its day (D1154)", () => {
    expect(row("waiting on a time", { room: "list", short: true }).time).toBe("back at 12:30");
    A.receive({ t: "on_hand", onHand: { tasks: [card("far", { attention: "blocked" })], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [waiter("far", { at: iso(20 * 60 * MIN) })], missed: [] } } as never);
    expect(row("far").time).toMatch(/^back (?!at )/);
  });
  test("the usual project is more than half the tasks with one", () => {
    expect(usualProject([...A.S.tasks.values()])).toBe(ORCHARD);
    expect(usualProject([])).toBe("");
  });
});

describe("D1152: the List", () => {
  test("an Auto's rounds are one row, its latest, and open under it; one that asks keeps its own", () => {
    const over = (h: number, more: Over = {}) => card(`r${h}`, { attention: "done", updatedAt: iso(-h * 60 * MIN), ...more });
    A.receive({ t: "on_hand", onHand: { tasks: [over(1), over(2), over(3, { attention: "needs_you" }), over(4)], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [], missed: [] } } as never);
    const rows = ["r3", "r1", "r2", "r4"].map((id) => A.S.tasks.get(id)!) as Task[];
    const keep = { id: "k", title: "Review", taskIds: ["r1", "r2", "r3", "r4"], life: "on", wakes: [], facts: [] } as never;
    const ids = (open: string[]) => roundsAsOne(rows, [keep], new Set(open)).map((x) => [x.task.id, x.keep?.n ?? 0, !!x.sub]);
    expect(ids([])).toEqual([["r3", 0, false], ["r1", 3, false]]);
    expect(ids(["k"])).toEqual([["r3", 0, false], ["r1", 3, false], ["r2", 0, true], ["r4", 0, true]]);
  });
  test("a column earns its place: a third of the rows have something in it, and they differ", () => {
    const tasks = CASES.map((c) => A.S.tasks.get(c.id)!);
    const s = listShape(tasks, 1000);
    expect(s).toMatchObject({ line: true, agent: false });
    expect(s.template.split(/ (?![^(]*\))/)).toHaveLength(4 + [s.pr, s.project, s.computer].filter(Boolean).length);
    expect(listShape(tasks.filter((x) => x.card?.projectKey === ORCHARD), 1000).project).toBe(false);
    expect(listShape(tasks, 640)).toMatchObject({ line: false, header: false });
  });
});

// D1226: the name in the title's place, one small word after it, the whole title in the tooltip.
describe("what lists call a task", () => {
  const put = (over: Over) => {
    A.receive({ t: "on_hand", onHand: { ...A.S.onHand!, tasks: [card("w", { title: "Fix the draft another device overwrites", name: "Draft overwrite", ...over })] } } as never);
    return row("w", { room: "sidebar" });
  };
  test("its name, with the whole title one hover away", () => {
    const s = put({});
    expect([s.title, s.role]).toEqual(["Draft overwrite", ""]);
    expect(rowTip(s).split("\n")[0]).toBe("Fix the draft another device overwrites");
    expect(row("w").title).toBe("Draft overwrite");
  });
  test("a review: the word takes the time's place in the sidebar, and stands beside it elsewhere", () => {
    expect(put({ role: { as: "review", of: "x" } })).toMatchObject({ title: "Draft overwrite", role: "Review", time: "" });
    expect(row("w").time).not.toBe("");
    expect(put({ role: { as: "review", of: "x", n: 2 } }).role).toBe("Review 2");
    expect(put({ role: { as: "round", at: iso(-60 * MIN) } }).role).toBe("11:00 round");
  });
  test("in one string the word stays: shortening never eats it", () => {
    put({ role: { as: "review", of: "x" } });
    expect(nameWords(A.S.tasks.get("w")!)).toBe("Draft overwrite (Review)");
    put({ title: "Fix the draft (#2078, two devices)", name: undefined, role: { as: "review", of: "x", n: 2 } });
    expect(nameWords(A.S.tasks.get("w")!)).toBe("Fix the draft (Review 2)");
  });
  test("the person's own name wins, and the title it had is still said", () => {
    const s = put({ title: "Mine", original: "Fix the draft another device overwrites", mark: { name: "Mine" } });
    expect([s.title, s.whole]).toEqual(["Mine", "Fix the draft another device overwrites"]);
  });
  test("an older home sends no name: the title", () => {
    expect(put({ name: undefined }).title).toBe("Fix the draft another device overwrites");
  });
});

// D1226: 「Slack 连接」 alone doesn't say what is being done; at full width the row has room to.
describe("a row with no news", () => {
  const TITLE = "Keep the Slack connection up when the laptop sleeps (#2098)";
  const named = (over: Over, ctx: Partial<RowCtx> = { wide: true }) => {
    A.S = new Store();
    A.receive({ t: "on_hand", onHand: { tasks: [card("s", { title: TITLE, name: "Slack connection", ...over })], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [], missed: [] } } as never);
    return row("s", ctx);
  };
  test("its whole title stands there, quietly, in the wide list only", () => {
    expect(named({})).toMatchObject({ title: "Slack connection", ink: "muted", titled: true });
    expect(named({}).sentence).toStartWith("Keep the Slack connection up");
    for (const ctx of [{}, { room: "sidebar" }, { room: "phone" }, { room: "list" }] as Partial<RowCtx>[]) expect(named({}, ctx).sentence).toBe(ctx.room === "sidebar" ? "" : "Nothing said yet"); // D1260
  });
  test("news comes first; a name that says the same, or an Auto's round, says it once", () => {
    expect(named({ gist: { text: "Reading the socket code.", reportSeq: 1 } })).toMatchObject({ sentence: "Reading the socket code." });
    expect(named({ gist: { text: "Reading the socket code.", reportSeq: 1 } }).titled).toBeUndefined();
    expect(named({ title: "Slack  connection" }).sentence).toBe("Nothing said yet");
    expect(named({ name: undefined }).sentence).toBe("Nothing said yet");
    expect(named({ role: { as: "round", at: iso(0) } }).sentence).toBe("Nothing said yet");
  });
});
