// D1262: which of the digests' open items and decisions still stand, by the event that ended each.
import { expect, test } from "bun:test";
import type { LogEvent } from "../../protocol/src/index.ts";
import { factsOf, standing } from "../src/spine/standing.ts";

function world() {
  const events: LogEvent[] = [];
  const state = new Map<string, string>();
  const say = (origin: string, kind: string, body: object) => (events.push({ seq: events.length + 1, ts: "2026-12-01T00:00:00Z", persona: "p", stream: "channel", origin, kind, body } as never), events.length);
  const log = {
    read(o: { fromSeq?: number; beforeSeq?: number; kinds?: string[]; text?: string; limit?: number }) {
      const xs = events.filter((e) => e.seq >= (o.fromSeq ?? 0) && e.seq < (o.beforeSeq ?? Infinity) && (!o.kinds || o.kinds.includes(e.kind)) && (!o.text || JSON.stringify(e.body).includes(o.text)));
      return o.beforeSeq !== undefined && o.fromSeq === undefined ? xs.slice(-(o.limit ?? 1000)) : xs.slice(0, o.limit ?? 1000);
    },
  };
  const tasks = { get: (id: string) => (state.has(id) ? { attention: state.get(id) } : undefined) };
  const opened = (at: number, ref?: string) => ({ id: `O-${at}`, who: "me" as const, text: "x", at, ...(ref ? { ref } : {}) });
  const look = (l: { open?: ReturnType<typeof opened>[]; made?: number[] }, rule?: (seq: number) => boolean) => {
    const ledger = { open: l.open ?? [], inForce: (l.made ?? []).map((at) => ({ id: `D-${at}`, text: "x", at })) };
    const s = standing(ledger, factsOf({ log: log as never, tasks: tasks as never, ...(rule ? { rule } : {}) }, ledger));
    return { open: s.open.map((x) => [x.item.id, x.keep]), made: s.inForce.map((x) => [x.item.id, x.keep]), first: s.inForce.filter((x) => x.first).map((x) => x.item.id) };
  };
  return { say, state, opened, look };
}

test("a task's item ends once its result was given or it was put down; one at work or waiting is kept", () => {
  const w = world();
  const at = w.say("partner", "job_status", { jobId: "j", taskId: "t", state: "running" });
  for (const s of ["done", "dropped", "superseded"]) {
    w.state.set("t", s);
    expect(w.look({ open: [w.opened(at, "task:t")] }).open).toEqual([]);
  }
  for (const s of ["working", "blocked"]) {
    w.state.set("t", s);
    expect(w.look({ open: [w.opened(at, "task:t")] }).open).toEqual([[`O-${at}`, true]]);
  }
  expect(w.look({ open: [w.opened(at, "task:unknown")] }).open).toEqual([[`O-${at}`, false]]); // nothing says: shown while there is room
});

test("a wait ends by coming true, or being cancelled; a question by its answer", () => {
  for (const end of ["fired", "cancelled"]) {
    const w = world();
    const at = w.say("partner", "waiter", { waiterId: "w", state: "armed" });
    expect(w.look({ open: [w.opened(at, "waiter:w")] }).open).toEqual([[`O-${at}`, true]]);
    w.say("system", "waiter", { waiterId: "w", state: end });
    expect(w.look({ open: [w.opened(at, "waiter:w")] }).open).toEqual([]);
  }
  const w = world();
  const q = w.say("partner", "decision", { decisionId: "q", question: "?" });
  expect(w.look({ open: [w.opened(q, "decision:q")] }).open).toEqual([[`O-${q}`, true]]);
  w.say("user", "decision_resolved", { decisionId: "q", option: "go", by: "user" });
  expect(w.look({ open: [w.opened(q, "decision:q")] }).open).toEqual([]);
});

test("a promise with no id is never called over: the end of the task that said it is no evidence", () => {
  const w = world();
  const said = w.say("user", "user_msg", { text: "do it" });
  w.say("partner", "ack", { jobId: "a", replyTo: said });
  w.say("partner", "job_status", { jobId: "a", taskId: "t1", state: "running" });
  const promise = w.say("partner", "ai_msg", { text: "Fixed. I'll keep it open until the next build is tested, and tell you.", replyTo: said });
  const loose = w.say("partner", "ai_msg", { text: "Some day." });
  w.state.set("t1", "working");
  expect(w.look({ open: [w.opened(promise), w.opened(loose)] }).open).toEqual([[`O-${promise}`, true], [`O-${loose}`, false]]);
  w.state.set("t1", "done");
  expect(w.look({ open: [w.opened(promise), w.opened(loose)] }).open).toEqual([[`O-${promise}`, false], [`O-${loose}`, false]]);
});

test("no decision is called over; a bare tap on a finished task's own question gives way first", () => {
  const w = world();
  const words = w.say("user", "user_msg", { text: "notes in Chinese from now on" });
  const reply = w.say("partner", "ai_msg", { text: "Noted: Chinese from now on.", replyTo: words });
  const ack = w.say("partner", "ack", { jobId: "a", replyTo: words });
  w.say("partner", "job_status", { jobId: "a", taskId: "t", state: "running" });
  const tap = (id: string, body: object, q: object = { taskId: "t" }) => (w.say("partner", "decision", { decisionId: id, question: "?", ...q }), w.say("user", "decision_resolved", { decisionId: id, option: "go", by: "user", ...body }));
  const bare = tap("q1", {});
  const typed = tap("q2", { option: "reply", text: "always the small one" });
  const always = tap("q3", { always: true, standing: "s1" });
  const own = tap("q4", {}, {}); // the partner's own question, no task's
  const all = [words, reply, ack, bare, typed, always, own];
  w.state.set("t", "working");
  expect(w.look({ made: all })).toMatchObject({ made: all.map((s) => [`D-${s}`, s === bare]), first: [] });
  w.state.set("t", "done");
  expect(w.look({ made: all })).toMatchObject({ made: all.map((s) => [`D-${s}`, false]), first: [`D-${bare}`] });
  expect(w.look({ made: [bare] }, (s) => s === bare)).toMatchObject({ made: [[`D-${bare}`, true]], first: [] });
});

test("claimed, failed, put down or run out is not the same as done", () => {
  const w = world();
  w.say("user", "decision_resolved", { decisionId: "x", option: "go", by: "user" });
  w.say("partner", "decision", { decisionId: "q", question: "?", taskId: "t" });
  const tap = w.say("user", "decision_resolved", { decisionId: "q", option: "go", by: "user" });
  for (const [state, item, first] of [["done", 0, 1], ["dropped", 0, 0], ["superseded", 0, 0], ["done_claimed", 1, 0], ["failed", 1, 0], ["working", 1, 0]] as const) {
    w.state.set("t", state);
    const got = w.look({ open: [{ ...w.opened(tap), ref: "task:t" }], made: [tap] });
    expect([state, got.open.length, got.first.length]).toEqual([state, item, first]);
  }
  for (const [state, left] of [["fired", 0], ["cancelled", 0], ["expired", 1], ["armed", 1]] as const) {
    w.say("system", "waiter", { waiterId: "w1", state });
    expect([state, w.look({ open: [{ ...w.opened(tap), ref: "waiter:w1" }] }).open.length]).toEqual([state, left]);
  }
});
