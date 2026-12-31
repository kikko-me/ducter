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
  expect(recordCause(log, { goalFrom: { turn: [a, r], said: [a] } })).toEqual({ said: [a] }); // the turn says which of it was for this task
  expect(recordCause(log, { goalFrom: { turn: [r], said: [b] } })).toEqual({ said: [b] }); // a look-up's answer, about their question before it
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

test("work opened on a task's result was started by no message, and its card never goes under the old one its line answers", () => {
  const { log, say, job } = setup();
  const a = say("Compare the two dishwashers, then order the quiet one");
  openTask(log, "one", "One", "Go.", { said: [a] });
  const r = report(log, "one", { state: "done" }).seq;
  openTask(log, "next", "Next", "Go.", { turn: [r] });
  job("j1", "next", a);
  expect([saidOf(log, "next"), startWords(log, "next"), answeredOn(log, "next")]).toEqual([[], undefined, []]);
  // Said since: it took the work up, so the card may stand there.
  const b = say("Hurry up with that one");
  job("j2", "next", b);
  expect(answeredOn(log, "next")).toEqual([b]);
  expect(startedBy(log, "next")).toBe(0);
});

test("a task from before the record: its goal's words, else none, whatever was said or answered last", () => {
  const { log, say, job } = setup();
  const a = say("Compare the two dishwashers");
  say("How is the garden going?");
  openTask(log, "acked", "Acked");
  job("j1", "acked", a);
  openTask(log, "bare", "Bare");
  log.append({ stream: "goals", origin: "system", kind: "goal", body: { goalId: "g_1", root: { said: [a] }, repos: [], items: [] } });
  log.append({ stream: "task:g", origin: "partner", kind: "task_open", body: { taskId: "g", title: "G", project: "", place: { kind: "none" }, harness: "pi", brief: "Go.", goal: "g_1" } });
  expect(causeOf(log, "g")).toEqual({ said: [a] });
  expect([causeOf(log, "acked"), causeOf(log, "bare")]).toEqual([undefined, undefined]);
});
