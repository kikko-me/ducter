// Registry projection, decisions with defaults (fake clock), and the living message.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { createDecisions, forwardFrom } from "../src/decisions.ts";
import { createLiving } from "../src/living.ts";
import { openLog } from "../src/log.ts";
import { createRegistry } from "../src/registry.ts";
import { defaultText } from "@ducter/protocol/src/by-default.ts";
import { openTask, quietRead, report, tempDir, tick } from "./helpers.ts";

let cleanup = () => {};
afterEach(() => cleanup());

function setup() {
  const t = tempDir();
  cleanup = t.cleanup;
  const clock = new FakeClock();
  const path = join(t.dir, "ducter.db");
  const log = openLog({ path, persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const forwarded: [string, string][] = [];
  const decisions = createDecisions({ log, tasks, clock, onDecision: (id, text) => void forwarded.push([id, text]) });
  const living = createLiving({ log, tasks, decisions, clock });
  return { path, clock, log, tasks, decisions, living, forwarded };
}

const kinds = (log: ReturnType<typeof openLog>, k: string) => log.read({}).filter((e) => e.kind === k);

test("D279: a progress report after a task arms its own wait leaves it resting on Waiting", async () => {
  const t = tempDir();
  cleanup = t.cleanup;
  const clock = new FakeClock();
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  let rests = true;
  createDecisions({ log, tasks, clock, rests: () => rests });
  openTask(log, "t1");
  tasks.setState("t1", "blocked", "warm", "约45分钟后继续检查");
  report(log, "t1", { state: "progress", summary: "45 分钟后再看。" });
  await tick();
  clock.advance(1000);
  await tick();
  expect(tasks.get("t1")).toMatchObject({ attention: "blocked", reason: "约45分钟后继续检查" });
  // Once nothing of its own is armed, progress puts it on Working as before.
  rests = false;
  report(log, "t1", { state: "progress", summary: "Reading #1612." });
  await tick();
  clock.advance(1000);
  await tick();
  expect(tasks.get("t1")!.attention).toBe("working");
});

test("registry projects task_open / task_state / report and counts On hand", () => {
  const { path, log, tasks, clock } = setup();
  openTask(log, "t1");
  openTask(log, "t2", "Second");
  openTask(log, "t3", "Third");
  expect(tasks.get("t1")).toMatchObject({ attention: "queued", residency: "provisioning", title: "Fix the flaky test" });
  tasks.setState("t1", "working", "hot");
  tasks.setState("t2", "blocked", "warm", "CI");
  tasks.setState("t3", "done", "warm");
  report(log, "t1", { summary: "Halfway." });
  expect(tasks.get("t1")).toMatchObject({ attention: "working", residency: "hot", lastReport: { summary: "Halfway." } });
  const oh = tasks.onHand();
  expect(oh.counts).toEqual({ needs_you: 0, working: 1, waiting: 1, done_today: 1 });
  expect(oh.tasks.map((t) => t.taskId)).toEqual(["t2", "t1", "t3"]);
  expect(() => tasks.setState("nope", "working", "hot")).toThrow();
  // Rebuilt identically from the Log.
  const again = createRegistry(openLog({ path, persona: "default", clock }), clock);
  expect(again.get("t2")).toEqual(tasks.get("t2")!);
});

test("blocking question -> decision + needs_you; reversible default auto-resolves at defaultAt", async () => {
  const { log, tasks, clock, forwarded } = setup();
  openTask(log, "t1");
  tasks.setState("t1", "working", "hot");
  report(log, "t1", {
    state: "needs_input",
    summary: "main moved; rebase or merge?",
    questions: [{ id: "q1", text: "Rebase onto main?", blocking: true, default: "Rebase", reversible: true, askRead: quietRead(log, "Rebase onto main?") }],
  });
  await tick();
  const [d] = kinds(log, "decision");
  const body = d!.body as Bodies["decision"];
  expect(body).toMatchObject({ taskId: "t1", question: "Rebase onto main?", goLabel: "Rebase", defaultOption: "go", reversible: true });
  expect(Date.parse(body.defaultAt!) - clock.now()).toBe(30 * 60 * 1000);
  expect(tasks.get("t1")).toMatchObject({ attention: "needs_you", pendingDecisionId: body.decisionId });
  expect(tasks.onHand().counts.needs_you).toBe(1);

  clock.advance(29 * 60 * 1000);
  expect(kinds(log, "decision_resolved")).toHaveLength(0);
  clock.advance(60 * 1000);
  const [r] = kinds(log, "decision_resolved");
  expect(r!.body).toEqual({ decisionId: body.decisionId, option: "go", by: "default" });
  expect(tasks.get("t1")).toMatchObject({ attention: "working" });
  expect(tasks.get("t1")!.pendingDecisionId).toBeUndefined();
  await tick();
  expect(forwarded).toEqual([["t1", defaultText("Rebase")]]);
  // D284: a Go is relayed in Ducter's words (the page draws a chip); a reply is the person's own.
  expect(forwardFrom(r!.body)).toBe("ducter");
  expect(forwardFrom({ decisionId: body.decisionId, option: "reply", text: "rebase onto main first", by: "user" })).toBe("user");
});

test("irreversible questions wait for the user; reply text is forwarded, hold is not", async () => {
  const { log, tasks, clock, decisions, forwarded } = setup();
  openTask(log, "t1");
  report(log, "t1", { state: "needs_input", summary: "Force push?", questions: [{ id: "q", text: "Force push?", blocking: true, default: "Push", reversible: false }] });
  await tick();
  const d1 = kinds(log, "decision")[0]!.body as Bodies["decision"];
  expect(d1.defaultAt).toBeUndefined();
  clock.advance(3 * 3600 * 1000);
  expect(kinds(log, "decision_resolved")).toHaveLength(0);
  decisions.decide(d1.decisionId, "hold");
  expect(tasks.get("t1")!.attention).toBe("blocked");
  expect(tasks.get("t1")!.reason).toBeUndefined(); // internal words never reach the card
  expect(() => decisions.decide(d1.decisionId, "go")).toThrow(/already resolved/);

  report(log, "t1", { state: "needs_input", summary: "Which file?", questions: [] });
  const d2 = kinds(log, "decision")[1]!.body as Bodies["decision"];
  expect(d2).toMatchObject({ goLabel: "Continue", defaultOption: "hold", question: "Which file?" });
  expect(() => decisions.decide(d2.decisionId, "reply")).toThrow(/needs text/);
  decisions.decide(d2.decisionId, "reply", "Use src/a.ts");
  await tick();
  // Hold stays on the card (Waiting) without starting a turn in the idle task.
  expect(forwarded).toEqual([["t1", "Use src/a.ts"]]);
});

test("a dropped task's open question: answering is refused, its default waits, it never flips the card (soak regression)", async () => {
  // Soak 2026-11-09: the user dropped a task with an open question, then answered it; the
  // answer moved the dropped task to "working" and the next restart ran it again.
  const { log, tasks, clock, decisions, forwarded } = setup();
  openTask(log, "t1");
  report(log, "t1", { state: "needs_input", summary: "Ship?", questions: [{ id: "q", text: "Ship?", blocking: true, default: "Ship", reversible: true }] });
  await tick();
  const d = kinds(log, "decision")[0]!.body as Bodies["decision"];
  tasks.setState("t1", "dropped", "parked");
  expect(() => decisions.decide(d.decisionId, "go")).toThrow(/dropped/);
  clock.advance(31 * 60 * 1000); // past its default
  expect(kinds(log, "decision_resolved")).toHaveLength(0);
  // Resolved anyway (an older client, a message): the card stays dropped, nothing is forwarded.
  log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: d.decisionId, option: "go", by: "user" } });
  await tick();
  expect(tasks.get("t1")!.attention).toBe("dropped");
  expect(forwarded).toEqual([]);
});

test("report states map to attention; done needs evidence", async () => {
  const { log, tasks } = setup();
  openTask(log, "t1");
  openTask(log, "t2");
  report(log, "t1", { state: "done", summary: "Fixed." });
  await tick();
  expect(tasks.get("t1")!.attention).toBe("done_claimed");
  // A test count is the task's word: not checkable, so it stays Done · checking.
  report(log, "t2", { state: "done", summary: "Fixed.", evidence: [{ kind: "test", label: "bun test", ref: "10/10 pass" }] });
  tasks.setState("t2", "done_claimed", "hot", "report: done");
  await tick();
  expect(tasks.get("t2")!.attention).toBe("done_claimed");
  // Like runner's report_to_main: it checked a ref (set `check`), appended, set done_claimed; core reconciles to done.
  report(log, "t2", { state: "done", summary: "Fixed.", evidence: [{ kind: "test", label: "bun test", ref: "10/10 pass" }, { kind: "diff", label: "commit", ref: "abc1234", check: "verified" }] });
  tasks.setState("t2", "done_claimed", "hot", "report: done");
  await tick();
  expect(tasks.get("t2")!.attention).toBe("done");
  // A ref Ducter found missing keeps it Done · checking, whatever else verified.
  report(log, "t2", { state: "done", summary: "Fixed.", evidence: [{ kind: "file", label: "f", ref: "a.ts", check: "verified" }, { kind: "diff", label: "commit", ref: "def5678", check: "missing" }] });
  tasks.setState("t2", "done_claimed", "hot", "report: done");
  await tick();
  expect(tasks.get("t2")!.attention).toBe("done_claimed");
  report(log, "t1", { state: "blocked", summary: "Waiting on CI" });
  await tick();
  expect(tasks.get("t1")).toMatchObject({ attention: "blocked", reason: "Waiting on CI" });
  report(log, "t1", { state: "failed", summary: "Env broken" });
  await tick();
  expect(tasks.get("t1")!.attention).toBe("failed");
});

test("an answer resolved just before a crash, never handed to its task, is handed over after the restart (once)", async () => {
  const { path, log, clock, decisions, living } = setup();
  const ask = (taskId: string, text: string) => {
    openTask(log, taskId);
    report(log, taskId, { state: "needs_input", summary: text, questions: [{ id: "q", text, blocking: true, reversible: false }] });
  };
  ask("t1", "Which file?"); // answered, then the process died before the forward
  ask("t2", "Which branch?"); // answered and delivered (the runner logged the input)
  ask("t3", "Rename it?"); // answered by a direct message (silent)
  ask("t4", "Blue or red?"); // answered through the partner, in a message of its own words
  await tick();
  const ids = log.read({ kinds: ["decision"] }).map((e) => (e.body as Bodies["decision"]).decisionId);
  decisions.decide(ids[0]!, "reply", "src/a.ts");
  decisions.decide(ids[1]!, "go");
  log.append({ stream: "task:t2", origin: "task", kind: "task_event", body: { taskId: "t2", role: "user", from: "user", text: "User says Go: Continue." } });
  log.append({ stream: "task:t3", origin: "task", kind: "task_event", body: { taskId: "t3", role: "user", from: "user", text: "yes, rename" } });
  decisions.answeredByMessage("t3", "yes, rename", "user");
  log.append({ stream: "task:t4", origin: "task", kind: "task_event", body: { taskId: "t4", role: "user", from: "partner", text: "<user-words>\nblue\n</user-words>\n\nGo on with it." } });
  decisions.answeredByMessage("t4", "blue", "partner");
  decisions.stop();
  living.stop();
  log.close();

  const log2 = openLog({ path, persona: "default", clock });
  const tasks2 = createRegistry(log2, clock);
  const d2 = createDecisions({ log: log2, tasks: tasks2, clock });
  expect(d2.takeUnforwarded().map(({ taskId, text }) => [taskId, text])).toEqual([["t1", "src/a.ts"]]);
  expect(d2.takeUnforwarded()).toEqual([]);
  // Once the runner logs it as input, a further restart doesn't send it again.
  log2.append({ stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "src/a.ts" } });
  d2.stop();
  const d3 = createDecisions({ log: log2, tasks: tasks2, clock });
  expect(d3.takeUnforwarded()).toEqual([]);
  d3.stop();
  log2.close();
});

test("core hands the lost answer to the runner when it is wired", async () => {
  const t = tempDir();
  cleanup = t.cleanup;
  const { startCore } = await import("../src/core.ts");
  const c1 = startCore({ dataDir: t.dir, port: 0 });
  c1.setRunner({ send: async () => ({ delivered: "queued" }) } as any); // delivers nothing, logs nothing: the crash
  openTask(c1.log, "t1");
  report(c1.log, "t1", { state: "needs_input", summary: "Which file?", questions: [{ id: "q", text: "Which file?", blocking: true, reversible: false }] });
  await tick();
  c1.decisions.decide((c1.log.read({ kinds: ["decision"] })[0]!.body as Bodies["decision"]).decisionId, "reply", "src/a.ts");
  await c1.stop();
  const c2 = startCore({ dataDir: t.dir, port: 0 });
  const sent: [string, string, string | undefined][] = [];
  c2.setRunner({ send: async (id: string, text: string, _m: unknown, from?: string) => (sent.push([id, text, from]), { delivered: "prompted" }) } as any);
  for (let i = 0; i < 100 && !sent.length; i++) await Bun.sleep(10);
  expect(sent).toEqual([["t1", "src/a.ts", "user"]]);
  await c2.stop();
});

test("pending reversible defaults are re-armed after a restart", async () => {
  const { path, log, clock, decisions, living } = setup();
  openTask(log, "t1");
  report(log, "t1", { state: "needs_input", summary: "?", questions: [{ id: "q", text: "Rebase?", blocking: true, default: "Rebase", reversible: true, askRead: quietRead(log, "Rebase?") }] });
  await tick();
  decisions.stop();
  living.stop();
  log.close();
  // Simulate restart: fresh projection + decisions over the same file.
  const log2 = openLog({ path, persona: "default", clock });
  const tasks2 = createRegistry(log2, clock);
  createDecisions({ log: log2, tasks: tasks2, clock });
  clock.advance(31 * 60 * 1000);
  expect(log2.read({ kinds: ["decision_resolved"] }).map((e) => (e.body as Bodies["decision_resolved"]).by)).toEqual(["default"]);
  expect(tasks2.get("t1")!.attention).toBe("working");
});

test("living message: one open message, revisions supersede, read freezes", async () => {
  const { log, tasks, living } = setup();
  openTask(log, "t1", "Flaky test");
  openTask(log, "t2", "Docs");
  await tick();
  expect(kinds(log, "living_msg")).toHaveLength(0); // nothing to say yet

  report(log, "t1", { state: "progress", summary: "Reproduced the flake." });
  await tick();
  const v1 = kinds(log, "living_msg");
  expect(v1).toHaveLength(1);
  expect(v1[0]!.supersedes).toBeUndefined();
  expect((v1[0]!.body as Bodies["living_msg"]).items).toEqual([{ taskId: "t1", kind: "progress", title: "Flaky test", text: "Reproduced the flake." }]);

  report(log, "t2", { state: "needs_input", summary: "?", questions: [{ id: "q", text: "Publish?", blocking: true, default: "Publish", reversible: false }] });
  await tick();
  const v2 = kinds(log, "living_msg");
  expect(v2).toHaveLength(2); // report + decision + task_state coalesced into one revision
  expect(v2[1]!.supersedes).toBe(v1[0]!.seq);
  const items = (v2[1]!.body as Bodies["living_msg"]).items;
  expect(items.map((i) => i.kind)).toEqual(["decision", "progress"]); // needs-you first
  expect(items[0]!.decisionId).toBe(tasks.get("t2")!.pendingDecisionId!);

  log.append({ stream: "channel", origin: "user", kind: "read_receipt", body: { upToSeq: log.head() } });
  await tick();
  expect(living.openSeq()).toBeUndefined();
  expect(kinds(log, "living_msg")).toHaveLength(2); // a read does not render

  report(log, "t1", { state: "done", summary: "Fixed: retry removed.", evidence: [{ kind: "diff", label: "diff", ref: "abc123" }] });
  await tick();
  const v3 = kinds(log, "living_msg");
  expect(v3).toHaveLength(3);
  expect(v3[2]!.supersedes).toBeUndefined(); // fresh message after the freeze
  // Already-seen items (the pending decision) are not repeated.
  expect((v3[2]!.body as Bodies["living_msg"]).items.map((i) => [i.taskId, i.kind])).toEqual([["t1", "done"]]);
});

test("a question that names no Go reads in the task's language (好，继续, never 好，Continue)", async () => {
  const { log } = setup();
  openTask(log, "t1");
  report(log, "t1", { state: "needs_input", summary: "建索引慢 3 倍，用哪个参数？", questions: [] });
  await tick();
  expect((kinds(log, "decision")[0]!.body as Bodies["decision"]).goLabel).toBe("继续");
});

test("D584: a routine's silent rounds stay out of the living message; one line for its rounds that didn't work", async () => {
  const { log, tasks } = setup();
  const routine = (routineId: string, reports: "every" | "on_change") =>
    log.append({ stream: `routine:${routineId}`, origin: "partner", kind: "routine", body: { routineId, name: routineId, trigger: { kind: "time", cron: "0 9 * * *" }, triggerWords: "every day 9:00", brief: "Look.", reports, effect: "read_only", budget: { monthTokens: 1 }, state: "active", createdAt: new Date(0).toISOString(), reviewAt: new Date(0).toISOString() } as never });
  const round = (routineId: string, taskId: string) => {
    openTask(log, taskId, taskId);
    log.append({ stream: `routine:${routineId}`, origin: "schedule", kind: "routine_run", body: { routineId, runId: taskId, scheduledFor: new Date(0).toISOString(), state: "started", taskId } });
  };
  routine("ci", "on_change");
  routine("digest", "every");
  round("ci", "r1");
  round("ci", "r2");
  round("ci", "r3");
  round("digest", "d1");
  openTask(log, "t1", "Flaky test");
  report(log, "r1", { state: "done", summary: "All green." });
  report(log, "r2", { state: "failed", summary: "Gmail needs signing in." });
  report(log, "r3", { state: "failed", summary: "Gmail needs signing in." });
  report(log, "d1", { state: "done", summary: "The weekly note is in Notes." });
  report(log, "t1", { state: "done", summary: "Fixed." });
  await tick();
  for (const id of ["r1", "r2", "r3"]) expect(tasks.get(id)!.fromRoutine?.routineId).toBe("ci");
  const items = (kinds(log, "living_msg").at(-1)!.body as Bodies["living_msg"]).items;
  expect(items.map((i) => [i.taskId, i.kind])).toEqual([
    ["r3", "failed"],
    ["d1", "done"],
    ["t1", "done"],
  ]);
});

test("D585: the person's own words in a task close its question without waking the partner; a direct progress report stays out of the living message", async () => {
  const { triggersPartner } = await import("../src/core.ts");
  const { log, decisions, tasks } = setup();
  openTask(log, "t1", "Open the mailbox");
  report(log, "t1", { state: "needs_input", summary: "Which Space?", questions: [{ id: "q", text: "Which Space?", blocking: true, default: "dev-team", reversible: true }] });
  await tick();
  // hel 2026-11-22: 「都有哪些 space?」 typed in the task resolved the card and woke the partner, which
  // answered it in the conversation while the task answered it too.
  decisions.answeredByMessage("t1", "都有哪些 space?", "user");
  const r = kinds(log, "decision_resolved").at(-1)!;
  expect(r.body).toMatchObject({ option: "reply", by: "user", inTask: true });
  expect(triggersPartner(r)).toBe(false);
  // The card is not moved: the runner sets it working as the person's turn starts (and knows where it stood).
  await tick();
  expect(tasks.get("t1")!.attention).toBe("needs_you");
  // A card answered in the conversation still wakes it.
  expect(triggersPartner({ ...r, body: { ...(r.body as Bodies["decision_resolved"]), inTask: undefined } } as never)).toBe(true);
  // The partner's own task_send answering a question closes it as before, without inTask.
  report(log, "t1", { state: "needs_input", summary: "Which branch?", questions: [{ id: "q2", text: "Which branch?", blocking: true, default: "main", reversible: true }] });
  await tick();
  decisions.answeredByMessage("t1", "main", "partner");
  expect((kinds(log, "decision_resolved").at(-1)!.body as Bodies["decision_resolved"]).inTask).toBeUndefined();

  // The answer made as a progress report in the person's own turn: on the task, not again in the living message.
  openTask(log, "t2", "Review #551");
  const before = kinds(log, "living_msg").length;
  report(log, "t2", { state: "progress", summary: "Not yet: GitHub shows no review from me on #551.", direct: true });
  await tick();
  const items = kinds(log, "living_msg").slice(before).flatMap((e) => (e.body as Bodies["living_msg"]).items);
  expect(items.some((i) => i.taskId === "t2")).toBe(false);
});

test("D587: a done made in the person's own turn in the task wakes nobody and says nothing in the conversation; an ask it carries is its card, said in its own words", async () => {
  const { triggersPartner } = await import("../src/core.ts");
  const { log, tasks } = setup();
  openTask(log, "t1", "Review #551");
  const before = kinds(log, "living_msg").length;
  // The person asked in the task's box; the agent answered and reported done in that turn.
  const done = report(log, "t1", { state: "done", summary: "Reviewed #551: two comments posted.", direct: true });
  await tick();
  expect(triggersPartner(done)).toBe(false);
  // The card takes note: it is finished, as the task said.
  expect(tasks.get("t1")!.attention).toBe("done_claimed");
  const items = () => kinds(log, "living_msg").slice(before).flatMap((e) => (e.body as Bodies["living_msg"]).items);
  expect(items().some((i) => i.taskId === "t1")).toBe(false);
  // The same done from the task's own turn wakes the partner, which says it, as before.
  expect(triggersPartner({ ...done, body: { ...(done.body as Bodies["report"]), direct: undefined } } as never)).toBe(true);
  // Failed and needs_input from the person's turn still go to the partner (D585 (c)).
  expect(triggersPartner({ ...done, body: { ...(done.body as Bodies["report"]), state: "failed" } } as never)).toBe(true);

  // A done that needs their decision (merge it?): the ask card carries it, marked direct (nobody
  // relays it), and still nobody is woken.
  openTask(log, "t2", "Fix CI #1592");
  const merge = report(log, "t2", { state: "done", summary: "CI is green.", direct: true, questions: [{ id: "q", text: "Merge #1592 now?", blocking: true, default: "merge", reversible: false }] });
  await tick();
  expect(triggersPartner(merge)).toBe(false);
  const ask = kinds(log, "decision").at(-1)!.body as Bodies["decision"];
  expect(ask).toMatchObject({ taskId: "t2", question: "Merge #1592 now?", direct: true });
  expect(tasks.get("t2")!.attention).toBe("needs_you");
  expect(items().filter((i) => i.taskId === "t2").map((i) => i.kind)).toContain("decision");
  expect(items().some((i) => i.taskId === "t2" && i.kind === "done")).toBe(false);
  // The same ask from the task's own turn is relayed by the partner, as before.
  report(log, "t2", { state: "needs_input", summary: "Which branch?", questions: [{ id: "q2", text: "Which branch?", blocking: true, default: "main", reversible: true }] });
  await tick();
  expect((kinds(log, "decision").at(-1)!.body as Bodies["decision"]).direct).toBeUndefined();
});

// D1050 (hel 2026-12-15): a word sent to a task (the partner's, the stand-in's) settled its push card
// as "reply": nothing was pushed and the person had no card left to tap. Only their Go takes it.
test("a word to a task never settles its untrusted push card; an ordinary question it does", async () => {
  const { log, decisions } = setup();
  log.append({ stream: "task:tu", origin: "system", kind: "task_open", body: { taskId: "tu", title: "release", project: "", place: { kind: "none" }, harness: "codex", brief: "x", untrusted: { from: ["chat"] } } } as never);
  report(log, "tu", { state: "needs_input", summary: "PR?", questions: [{ id: "q", text: "Open the website PR?", blocking: true, reversible: true, step: "pr_open", repoDir: "/tmp/x", branch: "b" } as never] });
  openTask(log, "tp");
  report(log, "tp", { state: "needs_input", summary: "Which?", questions: [{ id: "q", text: "Which branch?", blocking: true, reversible: true }] });
  await tick();
  const card = (t: string) => log.read({ kinds: ["decision"] }).map((e) => e.body as Bodies["decision"]).find((d) => d.taskId === t)!;
  expect(card("tu").untrusted?.step).toBe("pr_open");
  decisions.answeredByMessage("tu", "keep the card, don't bypass", "partner");
  decisions.answeredByMessage("tp", "main", "partner");
  expect(decisions.isPending(card("tu").decisionId)).toBe(true);
  expect(decisions.isPending(card("tp").decisionId)).toBe(false);
});
