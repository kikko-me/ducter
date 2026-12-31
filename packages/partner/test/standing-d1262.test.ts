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
    return { open: s.open.map((x) => [x.item.id, x.keep]), made: s.inForce.map((x) => [x.item.id, x.keep]), spent: s.spent };
  };
  return { say, state, opened, look };
}

test("a task's item ends with the task, whatever its end was; one at work or waiting is kept", () => {
  const w = world();
  const at = w.say("partner", "job_status", { jobId: "j", taskId: "t", state: "running" });
  for (const s of ["done", "done_claimed", "failed", "dropped", "superseded"]) {
    w.state.set("t", s);
    expect(w.look({ open: [w.opened(at, "task:t")] }).open).toEqual([]);
  }
  for (const s of ["working", "blocked"]) {
    w.state.set("t", s);
    expect(w.look({ open: [w.opened(at, "task:t")] }).open).toEqual([[`O-${at}`, true]]);
  }
  expect(w.look({ open: [w.opened(at, "task:unknown")] }).open).toEqual([[`O-${at}`, false]]); // nothing says: shown while there is room
});

test("a wait ends by coming true, being cancelled or running out; a question by its answer", () => {
  for (const end of ["fired", "cancelled", "expired"]) {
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

test("a promise with no id ends with the task its message started, and not before every one of them ended", () => {
  const w = world();
  const said = w.say("user", "user_msg", { text: "do it" });
  w.say("partner", "ack", { jobId: "a", replyTo: said });
  w.say("partner", "ack", { jobId: "b", replyTo: said });
  w.say("partner", "job_status", { jobId: "a", taskId: "t1", state: "running" });
  w.say("partner", "job_status", { jobId: "b", taskId: "t2", state: "running" });
  const promise = w.say("partner", "ai_msg", { text: "I'll tell you", replyTo: said });
  const loose = w.say("partner", "ai_msg", { text: "Some day." });
  w.state.set("t1", "done").set("t2", "working");
  expect(w.look({ open: [w.opened(promise), w.opened(loose)] }).open).toEqual([[`O-${promise}`, true], [`O-${loose}`, false]]);
  w.state.set("t2", "dropped");
  expect(w.look({ open: [w.opened(promise), w.opened(loose)] }).open).toEqual([[`O-${loose}`, false]]);
});

test("a tap ends with its work and is counted; the person's own words are never called over, and a rule is always kept", () => {
  const w = world();
  const words = w.say("user", "user_msg", { text: "notes in Chinese from now on" });
  w.say("partner", "ack", { jobId: "a", replyTo: words });
  w.say("partner", "job_status", { jobId: "a", taskId: "t", state: "running" });
  w.say("partner", "decision", { decisionId: "q", taskId: "t", question: "Merge?" });
  const tap = w.say("user", "decision_resolved", { decisionId: "q", option: "go", by: "user" });
  w.say("partner", "decision", { decisionId: "r", taskId: "t", question: "Which?" });
  const typed = w.say("user", "decision_resolved", { decisionId: "r", option: "reply", by: "user", text: "always the small one" });
  w.state.set("t", "working");
  expect(w.look({ made: [words, tap, typed] })).toMatchObject({ made: [[`D-${words}`, false], [`D-${tap}`, true], [`D-${typed}`, false]], spent: 0 });
  w.state.set("t", "done");
  expect(w.look({ made: [words, tap, typed] })).toMatchObject({ made: [[`D-${words}`, false], [`D-${typed}`, false]], spent: 1 });
  expect(w.look({ made: [words, tap] }, (s) => s === tap || s === words)).toMatchObject({ made: [[`D-${words}`, true], [`D-${tap}`, true]], spent: 0 });
});
