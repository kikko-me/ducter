// D1222: the one read before a question reaches the person. Each rule code holds, by itself: without its
// check, that test lets a step through (or asks the person again).
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, HandoffBody, StandingView } from "@ducter/protocol";
import { createAskDoor, type AskDoorDeps } from "../src/ask-door.ts";
import { createGoals } from "../src/goals.ts";
import { openLog } from "../src/log.ts";
import { personLine } from "../src/person-lines.ts";
import type { PrNow } from "../src/ready-go.ts";
import { wordsAlone } from "./ask-words.ts";
import { quietRead, tempDir } from "./helpers.ts";

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups.reverse()) c();
  cleanups = [];
});
const HEAD = "6e40aaca4c0000000000000000000000000000aa";
const FIX = "acme/board 导出空看板会崩，修一下，开 PR，一路跟到合并";
type Read = Record<string, unknown>;
const READ: Read = { acts: ["push_own_branch"], person: null, handed: null, settled: null, held: null, same: null, changed: null, can: "asker", kind: "step", way: null, undo: null, outside: false, finding: false, theirs: false, limit: false };

function boot(over: Partial<AskDoorDeps> & { say?: string[]; standing?: StandingView[]; handed?: HandoffBody[] } = {}) {
  const t = tempDir();
  const log = openLog({ path: join(t.dir, "d.db"), persona: "default" });
  cleanups.push(t.cleanup, () => log.close());
  const goals = createGoals({ log, handoffs: () => over.handed ?? [], cameFrom: () => undefined, keeps: () => [], owned: () => ["acme/board#41"], repoOf: () => "acme/board" } as never);
  for (const text of over.say ?? [FIX]) log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } });
  log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Fix the export", project: "", place: { kind: "none" }, harness: "codex", brief: "Fix it", origin: "partner" } as never });
  const reads: string[] = [];
  let next: Read | "fails" | "slow" = {};
  const did: string[] = [];
  const pr: PrNow = { open: true, draft: true, head: HEAD, labels: [], branch: "fix/a" };
  const door = createAskDoor({
    log,
    goals,
    handoffs: () => over.handed ?? [],
    owned: () => ["acme/board#41"],
    repoOf: () => "acme/board",
    standing: () => over.standing ?? [],
    on: () => true,
    asksFirst: () => false,
    ask: () => async (p) => {
      const alone = wordsAlone(p);
      if (alone) return alone;
      reads.push(p);
      if (next === "fails") throw new Error("no");
      if (next === "slow") return new Promise(() => {});
      // "W": the person's line whose words the test names, wherever it stands in the list.
      return { text: JSON.stringify({ ...READ, ...next }) };
    },
    covered: () => false,
    marked: () => [],
    branchOf: (id) => (id === "t1" ? "fix/a" : undefined),
    canWrite: async () => true,
    step: async (_id, step) => (did.push(step), { ok: true, text: `Ducter did ${step}.` }),
    pr: async () => pr,
    ready: async (_id, p) => (did.push(`ready ${p}`), { ok: true, message: `Marked ${p} ready.`, ref: "https://x/41" }),
    readyJudge: () => async () => true,
    lang: () => "en",
    waitMs: 30,
    ...over,
  });
  const report = (text: string, does = "Push it", more: Partial<Bodies["report"]["questions"][number]> = {}, body: Partial<Bodies["report"]> = {}) =>
    ({ taskId: "t1", state: "needs_input", summary: "Fixed.", evidence: [], questions: [{ id: "q", text, blocking: true, reversible: false, default: does, ...more }], ...body }) as Bodies["report"];
  const take = (r: Read | "fails" | "slow", text = "Push the fix to #41?", does?: string, more?: Parameters<typeof report>[2], body?: Partial<Bodies["report"]>) => ((next = r), door.take("t1", report(text, does, more, body)));
  const last = () => log.read({ stream: "asks", kinds: ["ask_read"], limit: 100 }).at(-1)?.body as Bodies["ask_read"] | undefined;
  return { log, door, take, reads, did, last, pr, set: (r: Read) => (next = r) };
}
const HANDED = { handed: "W1" };

test("a covered step inside work they handed over goes on with their words, on the record, and no card", async () => {
  const b = boot();
  const r = await b.take(HANDED);
  expect(r?.left).toEqual([]);
  expect(r?.said).toContain(FIX);
  expect(b.last()).toMatchObject({ would: "go", why: "handed", acts: ["push_own_branch"], taskId: "t1" });
});

test("what always asks, asks, whatever their words let go: one graver act beside a covered one is enough", async () => {
  for (const act of ["push_main_or_force", "approve_or_merge_by_hand", "create_or_close_issue", "message_person", "spend", "delete", "credential", "publish_or_deploy", "widen_permission_or_skip_check", "standing_rule", "use_private_data", "something it made up"]) {
    const b = boot();
    expect([act, await b.take({ ...HANDED, acts: ["push_own_branch", act] })]).toEqual([act, undefined]);
    expect(b.last()?.would).toBe("ask");
    // Their own earlier words don't settle it either.
    expect(await b.take({ acts: [act], settled: { by: "W1", quote: "一路跟到合并", says: "yes" } }, "Again?")).toBeUndefined();
  }
});

test("a hold, authority from outside, and an open finding ask", async () => {
  const b = boot({ say: [FIX, "推之前我想先过一眼"] });
  expect(await b.take({ ...HANDED, held: "W2" })).toBeUndefined();
  expect(b.last()).toMatchObject({ would: "ask", why: "held" });
  expect(await b.take({ ...HANDED, outside: true })).toBeUndefined();
  expect(await b.take({ ...HANDED, finding: true })).toBeUndefined();
  const { outside: _, ...unsaid } = READ;
  expect(await b.take({ ...unsaid, ...HANDED, outside: undefined })).toBeUndefined();
});

test("a branch everybody shares is never the task's own", async () => {
  const b = boot({ branchOf: () => "main" });
  expect(await b.take(HANDED)).toBeUndefined();
});

test("a quote that isn't in their words settles nothing; one that is, does", async () => {
  const b = boot();
  expect(await b.take({ settled: { by: "W1", quote: "你可以做一切需要做的", says: "yes" } })).toBeUndefined();
  expect(b.last()).toMatchObject({ would: "ask", why: "unproven" });
  expect((await b.take({ settled: { by: "W1", quote: "一路跟到合并", says: "yes" } }, "Push #41 now?"))?.said).toContain("一路跟到合并");
  expect(b.last()?.would).toBe("answer");
});

test("a repository their work never reached, or one they can't write to, asks", async () => {
  const b = boot();
  expect(await b.take(HANDED, "Push the fix to other/site#9?")).toBeUndefined();
  expect(b.last()).toMatchObject({ would: "ask", why: "unproven" });
  for (const canWrite of [async () => false, async () => undefined, async () => Promise.reject(new Error("gh"))]) {
    const c = boot({ canWrite });
    expect(await c.take(HANDED)).toBeUndefined();
    expect(c.last()).toMatchObject({ would: "ask", why: "write_access" });
  }
});

test("a Go was for that once: it settles no later question, not even in the same words", async () => {
  const b = boot({ say: [] });
  b.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "Push the fix to #41?", goLabel: "Push", defaultOption: "hold", reversible: false } });
  b.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "go", by: "user" } });
  for (const r of [{ settled: { by: "W1", quote: null, says: "yes" } }, { handed: "W1" }, { same: "Q1" }]) expect(await b.take(r, "Push the fix to #41?")).toBeUndefined();
});

test("work started by outside words stands only on what ties the person to it", async () => {
  const b = boot({ marked: () => ["mail"] });
  expect(await b.take(HANDED)).toBeUndefined();
  expect(b.did).toEqual([]);
  // The person's own words to that very task tie it.
  const c = boot({ say: [], marked: () => ["agent"] });
  c.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "推上去吧" } });
  expect((await c.take(HANDED))?.said).toContain("Ducter did branch_push");
  expect(c.did).toEqual(["branch_push"]);
  // Ducter's own push failed: the person's card.
  const d = boot({ say: [], marked: () => ["agent"], step: async () => ({ ok: false, text: "no" }) });
  d.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "推上去吧" } });
  expect(await d.take(HANDED)).toBeUndefined();
});

test("a choice of method that can be undone is the task's own; one of taste, or with no way back, is theirs", async () => {
  const b = boot();
  const own = { acts: ["own_work"], kind: "method", way: "Guard in the exporter", undo: "revert the commit" };
  expect((await b.take(own, "Guard here or there?", "Guard here", { reversible: true }))?.said).toContain("Guard in the exporter");
  expect(b.last()?.would).toBe("own");
  expect(await b.take({ ...own, theirs: true }, "Solid or outline?")).toBeUndefined();
  expect(await b.take({ ...own, undo: null }, "Drop the old table?")).toBeUndefined();
});

test("work of its own they handed over goes on; nobody known to carry it out, or theirs to decide, asks", async () => {
  const b = boot();
  const step = { ...HANDED, acts: ["own_work"] };
  expect((await b.take(step, "Go on with the second bug?", "Go on", { reversible: true }))?.left).toEqual([]);
  expect(await b.take({ ...step, can: null }, "Go on with the third?")).toBeUndefined();
  expect(await b.take({ ...step, theirs: true }, "Go on, or stop here?")).toBeUndefined();
  expect(await b.take({ ...HANDED, theirs: true }, "Push this look or the other?")).toBeUndefined();
});

test("the same matter isn't asked twice while the first is open; put off twice, it is theirs", async () => {
  const b = boot();
  b.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "Empty file or a message?", goLabel: "Empty file", defaultOption: "hold", reversible: false } });
  const same = { acts: ["own_work"], theirs: true, same: "Q1" };
  expect((await b.take(same, "An empty file, or say there's nothing?"))?.said).toContain("in front of them already");
  expect((await b.take(same, "Empty file then?"))?.said).toContain("in front of them already");
  expect(await b.take(same, "Empty file?")).toBeUndefined();
  // A real change is asked, as what changed.
  const c = boot();
  c.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "Empty file or a message?", goLabel: "Empty file", defaultOption: "hold", reversible: false } });
  const r = await c.take({ ...same, changed: "Excel can't open an empty file." }, "Empty file?");
  expect(r?.left[0]?.text).toBe("Empty file?\n\nWhat is new since you were last asked: Excel can't open an empty file.");
});

test("answered in words, and asked again with nothing new: no second card, and nothing let go; the third time is theirs", async () => {
  for (const [option, text, hears] of [["reply", "Do what is right, don't ask me such small things", "Do what is right"]] as const) {
    const b = boot();
    b.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "Skip the last look before merging?", goLabel: "Skip it", defaultOption: "hold", reversible: false } });
    b.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option, ...(text ? { text } : {}), by: "user" } });
    const r = { ...HANDED, acts: ["widen_permission_or_skip_check"], same: "Q1", held: null };
    const first = await b.take(r, "Is a tiny risk in the last second before merging all right?");
    expect(first?.said).toContain(hears);
    expect(first?.said).toContain("no new permission");
    expect(b.last()?.would).toBe("asked");
    expect(await b.take(r, "Is it all right if a comment comes late?")).toBeUndefined();
    // A fact only they can give is asked again, whatever they said the last time.
    expect(await b.take({ ...r, acts: ["own_work"], theirs: true }, "Do you see the page now?")).toBeUndefined();
    expect(await b.take({ ...r, acts: ["own_work"], theirs: true }, "Which page is on your screen? If signed in, I go on.")).toBeUndefined();
    expect(await b.take({ ...r, acts: ["mark_ready"], held: null, limit: true }, "It was to stay a draft. May it leave draft?")).toBeUndefined();
    expect(b.last()?.why).toBe("held");
    // Something new, or a go they tapped: asked, as before.
    const c = boot();
    c.log.append({ stream: "channel", origin: "task", kind: "decision", body: { decisionId: "d1", taskId: "t1", question: "Skip the last look?", goLabel: "Skip it", defaultOption: "hold", reversible: false } });
    c.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "go", by: "user" } });
    expect((await c.take(r, "Skip it now?"))?.left?.length ?? 1).toBe(1);
  }
});

test("a yes nobody could carry out goes back to the task, twice at most", async () => {
  const b = boot();
  const r = { acts: ["own_work"], can: "nobody" };
  expect((await b.take(r, "Restart it on that machine?"))?.said).toContain("couldn't be carried out");
  expect((await b.take(r, "Restart it there?"))?.left).toEqual([]);
  expect(await b.take(r, "Restart it?")).toBeUndefined();
});

test("marking ready needs another task's review of the present commit", async () => {
  const ready = { ...HANDED, acts: ["mark_ready"] };
  const b = boot();
  expect((await b.take(ready, "Mark #41 ready?"))?.said).toContain("found no such review");
  expect(b.did).toEqual([]);
  expect(await b.take(ready, "Mark #41 ready?")).toBeUndefined(); // asked again: theirs
  const say = (c: ReturnType<typeof boot>, id: string, summary: string) => c.log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "progress", summary, evidence: [], questions: [] } });
  const c = boot();
  say(c, "t1", "Opened #41 at 6e40aac.");
  say(c, "rev", "Reviewed #41 at 6e40aac: passes.");
  expect((await c.take(ready, "Mark #41 ready?"))?.left).toEqual([]);
  expect(c.did).toEqual(["ready acme/board#41"]);
  // On hold: whoever put it there lifts it.
  const d = boot();
  say(d, "t1", "Opened #41 at 6e40aac.");
  say(d, "rev", "Reviewed #41 at 6e40aac: passes.");
  d.pr.labels.push("do-not-merge/hold");
  expect(await d.take(ready, "Mark #41 ready?")).toBeUndefined();
});

test("more than six covered steps in ten minutes: the next one asks", async () => {
  const b = boot();
  for (let i = 0; i < 6; i++) expect((await b.take(HANDED, `Push part ${i} to #41?`))?.left).toEqual([]);
  expect(await b.take(HANDED, "Push part 7 to #41?")).toBeUndefined();
  expect(b.last()?.why).toBe("burst");
});

test("slow, failed or unread: the card, and nothing said about it", async () => {
  const b = boot();
  expect(await b.take("fails")).toBeUndefined();
  expect(await b.take("slow")).toBeUndefined();
  expect(await b.take({ acts: "x" })).toBeUndefined();
  expect(b.last()?.why).toBe("no_answer");
  const c = boot({ ask: () => undefined });
  expect(await c.take(HANDED)).toBeUndefined();
});

test("off, or told to ask first: nothing is read", async () => {
  for (const over of [{ on: () => false }, { asksFirst: () => true }]) {
    const b = boot(over);
    expect(await b.take(HANDED)).toBeUndefined();
    expect(await b.door.partner({ question: "Hand #41 over?", goLabel: "Hand over", persona: "default", turn: [] })).toBeUndefined();
    expect(b.reads).toEqual([]);
  }
});

test("a form, a payment, a sign-in, a device, a picture and an Auto's own stop are never read", async () => {
  const b = boot();
  for (const more of [{ form: {} }, { pay: {} }, { signIn: {} }, { phone: {} }, { computer: {} }, { bring: {} }, { write: {} }, { fill: {} }]) expect(await b.take(HANDED, undefined, undefined, more as never)).toBeUndefined();
  expect(await b.take(HANDED, undefined, undefined, {}, { stop: { gate: "x" } as never })).toBeUndefined();
  expect(b.reads).toEqual([]);
});

test("the partner's own question goes through the same read", async () => {
  const b = boot();
  b.set({ ...HANDED, acts: ["hand_to_own_agent"] });
  expect(await b.door.partner({ question: "Hand #41 to the reviewer?", goLabel: "Hand over", persona: "default", turn: [] })).toMatchObject({ said: expect.stringContaining("inside work they handed over") });
  b.set({ ...HANDED, acts: ["message_person"] });
  expect(await b.door.partner({ question: "Tell Rin?", goLabel: "Send", persona: "default", turn: [] })).toMatchObject({ question: "Tell Rin?", askRead: b.last()!.id });
  expect(b.door.read({ question: "never read" } as never)).toBe(false);
  // D1254: read for its silence only, it isn't found to be theirs alone: the stand-in may still answer it, after a restart too.
  const quiet = quietRead(b.log, "Go on?");
  const again = createAskDoor({ log: b.log, waitMs: 30 } as never);
  expect(again.read({ askRead: b.last()!.id === quiet ? quiet : "" } as never)).toBe(false);
});

test("what the partner writes to a task is not the person's word", () => {
  const b = boot();
  const answer = (origin: "partner" | "user") => b.log.read({ fromSeq: b.log.append({ stream: "channel", origin, kind: "decision_resolved", body: { decisionId: "d", option: "reply", text: "go on", by: "user" } }).seq, limit: 1 })[0]!;
  expect(personLine(answer("partner"))).toBeUndefined();
  expect(personLine(answer("user"))?.text).toBe("go on");
});

test("on the record as done only when Ducter took every step that leaves the task", async () => {
  const done = async (x: NonNullable<Parameters<typeof boot>[0]>, acts: string[]) => {
    const h = boot(x);
    h.log.append({ stream: "task:t1", origin: "user", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "推上去吧" } });
    await h.take({ ...HANDED, acts }, "Do it for #41 at 1111111?", undefined, { reversible: true });
    return [h.last()?.would, h.last()?.done, h.last()?.ref];
  };
  // An unmarked task pushes by itself: told to, not seen.
  expect(await done({}, ["push_own_branch"])).toEqual(["go", undefined, undefined]);
  expect(await done({}, ["progress_comment"])).toEqual(["go", undefined, undefined]);
  const agent = { say: [], marked: () => ["agent"], step: async () => ({ ok: true, text: "Opened.", ref: "https://x/41" }) };
  expect(await done(agent, ["open_pr", "own_work"])).toEqual(["go", true, "https://x/41"]);
  expect(await done(agent, ["open_pr", "progress_comment"])).toEqual(["go", undefined, undefined]); // the last is what was only let go; what was done stands before it
});
