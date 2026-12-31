// D1266: what started a task is recorded when it opens and read from there; nothing is filled in with the latest.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { openLog } from "../src/log.ts";
import { answeredOn, causeOf, recordCause, saidOf, startedBy, startWords } from "../src/cause.ts";
import { FakeClock } from "../src/clock.ts";
import { openTask, report, tempDir } from "./helpers.ts";

const ends: (() => void)[] = [];
afterEach(() => ends.splice(0).forEach((f) => f()));
function setup() {
  const t = tempDir();
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock: new FakeClock() });
  ends.push(() => (log.close?.(), t.cleanup()));
  const say = (text: string) => log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }).seq;
  const job = (jobId: string, taskId: string, replyTo?: number) => {
    if (replyTo) log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId, text: "On it", replyTo } });
    log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId, text: "x", state: "running", taskId } });
  };
  return { log, say, job };
}

test("the record is the door's own facts: messages, a turn of other things, their own words, a clock, a thread", () => {
  const { log, say } = setup();
  const a = say("Book the vet");
  const b = say("and the hairdresser");
  openTask(log, "t", "T");
  const r = report(log, "t", { state: "done" }).seq;
  expect(recordCause(log, { goalFrom: { turn: [b, a, b] } })).toEqual({ said: [a, b] });
  expect(recordCause(log, { goalFrom: { turn: [a, r] } })).toEqual({ turn: [a, r] });
  expect(recordCause(log, { goalFrom: { routine: "rt" }, origin: "you", own: "x" })).toEqual({ routine: "rt" });
  expect(recordCause(log, { goalFrom: { message: "m" } })).toEqual({ message: "m" });
  expect(recordCause(log, { origin: "you", own: "Plan the garden" })).toEqual({ own: true });
  // A door of Ducter's own that opens on their behalf, with nothing they typed.
  expect(recordCause(log, { origin: "you" })).toBeUndefined();
  expect(recordCause(log, {})).toBeUndefined();
});

test("two messages in one turn: both are its words, and neither is quoted as the one", () => {
  const { log, say } = setup();
  const [a, b] = [say("Book the vet"), say("Fix the login page")];
  openTask(log, "t", "T", "Go.", { said: [a, b] });
  expect(saidOf(log, "t").map((e) => e.seq)).toEqual([a, b]);
  expect([startedBy(log, "t"), startWords(log, "t")]).toEqual([0, undefined]);
});

test("work opened on one task's result goes back to that task's words; on two tasks', to none", () => {
  const { log, say } = setup();
  const a = say("Compare the two dishwashers, then order the quiet one");
  const b = say("Fix the login page");
  openTask(log, "one", "One", "Go.", { said: [a] });
  openTask(log, "two", "Two", "Go.", { said: [b] });
  const r1 = report(log, "one", { state: "done" }).seq;
  const r2 = report(log, "two", { state: "done" }).seq;
  openTask(log, "next", "Next", "Go.", { turn: [r1] });
  openTask(log, "both", "Both", "Go.", { turn: [r1, r2] });
  expect(startedBy(log, "next")).toBe(a);
  expect(startedBy(log, "both")).toBe(0);
});

test("a task from before the record: only what names both; else none, whatever was said last", () => {
  const { log, say, job } = setup();
  const a = say("Compare the two dishwashers");
  const b = say("How is the garden going?");
  openTask(log, "acked", "Acked");
  job("j1", "acked", a);
  openTask(log, "bare", "Bare");
  job("j2", "bare");
  openTask(log, "goal", "Goal");
  log.append({ stream: "goals", origin: "system", kind: "goal", body: { goalId: "g_1", root: { said: [a] }, repos: [], items: [] } });
  log.append({ stream: "task:g", origin: "partner", kind: "task_open", body: { taskId: "g", title: "G", project: "", place: { kind: "none" }, harness: "pi", brief: "Go.", goal: "g_1" } });
  expect(causeOf(log, "acked")).toEqual({ said: [a] });
  expect(causeOf(log, "g")).toEqual({ said: [a] });
  expect([causeOf(log, "bare"), causeOf(log, "goal")]).toEqual([undefined, undefined]);
  // Taken up later on another message: that is where its card may stand, never how it began.
  job("j3", "acked", b);
  expect(answeredOn(log, "acked")).toEqual([a, b]);
  expect(causeOf(log, "acked")).toEqual({ said: [a] });
  // A job that only took up a task opened after nothing of theirs: its message came later, so it started nothing.
  openTask(log, "later", "Later");
  job("j4", "later", say("Hurry up with that one"));
  expect(causeOf(log, "later")).toBeUndefined();
});
