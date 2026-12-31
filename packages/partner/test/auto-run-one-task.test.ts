// D939 (D): an Auto's run keeps one task. hel 2026-12-09: mem-release's run (opened by the channel
// door for 「Siwei 在 #release：再发一个 rc 吧」) waited on a push; in the owner's conversation the partner
// opened a second task for the branch and tags, the run ended itself, and the thread heard nothing.
// task_open now refuses work that is plainly the run's (the words name it, or the turn is on it), and
// weighs the first open once while a run is on hand: the model judges, code keeps the one task.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, TaskCard } from "../../protocol/src/index.ts";
import { createPartner } from "../src/partner.ts";
import { FakeClock, fakeCore, fakeRunner, type Script } from "./fakes.ts";

const RUN = "t_rel";
const TITLE = "Siwei 在 #release：再发一个 rc 吧";

function setup(script: Script) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-auto-run-")));
  const fr = fakeRunner(script);
  fr.bindCards(fc.cards);
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  const user = (text: string, more: Partial<Bodies["user_msg"]> = {}) => partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } }));
  return { fc, fr, partner, user, clock };
}

/** The door's run: its card, and its claim on the bound post (how the Log knows it is an Auto's). */
function seedRun(fc: ReturnType<typeof fakeCore>, clock: FakeClock, attention: TaskCard["attention"] = "needs_you") {
  const at = new Date(clock.now()).toISOString();
  fc.cards.set(RUN, { taskId: RUN, title: TITLE, project: "", place: { kind: "none", device: "local" }, harness: "codex", attention, residency: "parked", openedAt: at, updatedAt: at } as TaskCard);
  fc.core.log.append({ stream: "channel", origin: "partner", kind: "bridge_msg", body: { direction: "out", messageId: "bound-out-1", helper: "h_rel", taskId: RUN, inReplyTo: "bound-1", to: "Siwei (#release)", text: "收到，我是 wey-gu 的 mem-release。", sentAt: at, state: "sent" } as Bodies["bridge_msg"] });
}

const OPEN = { title: "建 rc 分支和 tag", brief: "用户原话：帮我把 rc 的分支和 tag 建一下", place: { kind: "repo", repoPath: "~/dev/nowledge-mem" } };

test("with a run on hand, the first open is weighed once: carried on, the run's task gets it and nothing opens", async () => {
  let first: unknown;
  const { fc, fr, partner, user, clock } = setup(async (_i, s) => {
    s.say("我让它把分支和 tag 建了。");
    first = await fc.callTool("task_open", OPEN);
    await fc.callTool("task_send", { taskId: RUN, text: "用户让你把 rc 的分支和 tag 建了" });
    s.end();
  });
  seedRun(fc, clock);
  user("帮我把 rc 的分支和 tag 建一下");
  await partner.idle();
  expect(first).toMatchObject({ ok: false });
  const error = String((first as { error: string }).error);
  expect(error).toContain(`task ${RUN} "${TITLE}"`);
  expect(error).toContain("asked by Siwei (#release)");
  expect(error).toContain("task_send");
  expect(fr.opened).toHaveLength(0);
  expect(fr.sent.map((x) => x.taskId)).toEqual([RUN]);
});

test("separate work opens on the second call", async () => {
  const { fc, fr, partner, user, clock } = setup(async (_i, s) => {
    s.say("我去查。");
    const r = (await fc.callTool("task_open", { title: "牙医", brief: "约下周二的牙医", place: { kind: "browser" } })) as { ok: boolean };
    if (!r.ok) await fc.callTool("task_open", { title: "牙医", brief: "约下周二的牙医", place: { kind: "browser" } });
    s.end();
  });
  seedRun(fc, clock);
  user("帮我约下周二的牙医");
  await partner.idle();
  expect(fr.opened.map((o) => o.title)).toEqual(["牙医"]);
});

test("work that names the run is refused every time: never a second task for it", async () => {
  const tries: unknown[] = [];
  const { fc, fr, partner, user, clock } = setup(async (i, s) => {
    if (i.includes("came back and")) return s.end(); // asked once whether they know (D1266)
    s.say("好。");
    const named = { ...OPEN, brief: `接着 ${RUN} 的发布：建 rc 分支和 tag` };
    tries.push(await fc.callTool("task_open", named));
    tries.push(await fc.callTool("task_open", named));
    s.end();
  });
  seedRun(fc, clock);
  user("帮我把 rc 的分支和 tag 建一下");
  await partner.idle();
  expect(tries).toHaveLength(2);
  for (const r of tries) expect(String((r as { error: string }).error)).toStartWith(`Not opened: this is the work of task ${RUN}`);
  expect(fr.opened).toHaveLength(0);
});

test("a reply to the run's card is on the run: refused, even on the second call", async () => {
  const tries: unknown[] = [];
  const { fc, fr, partner, user, clock } = setup(async (i, s) => {
    if (i.includes("came back and")) return s.end(); // asked once whether they know (D1266)
    s.say("好。");
    tries.push(await fc.callTool("task_open", OPEN));
    tries.push(await fc.callTool("task_open", OPEN));
    s.end();
  });
  seedRun(fc, clock);
  const at = new Date(clock.now()).toISOString();
  user("你来建吧", { reply: { seq: 1, from: "partner", kind: "task", quote: TITLE, ts: at, taskIds: [RUN] } });
  await partner.idle();
  for (const r of tries) expect(String((r as { error: string }).error)).toContain("Never a second task for it");
  expect(fr.opened).toHaveLength(0);
});

test("a run that ended long ago weighs nothing: the task opens at once", async () => {
  const { fc, fr, partner, user, clock } = setup(async (_i, s) => {
    s.say("我去建。");
    await fc.callTool("task_open", OPEN);
    s.end();
  });
  seedRun(fc, clock, "done");
  clock.advance(7 * 3_600_000);
  user("帮我把 rc 的分支和 tag 建一下");
  await partner.idle();
  expect(fr.opened.map((o) => o.title)).toEqual([OPEN.title]);
});

test("a word to an ended run takes it up again, and its thread hears its next outcome (D934)", async () => {
  const reopened: string[] = [];
  const { fc, fr, partner, user, clock } = setup(async (_i, s) => {
    s.say("我让它接着把 tag 打了。");
    await fc.callTool("task_send", { taskId: RUN, text: "把 tag 打了" });
    s.end();
  });
  (fc.core as { channelDoor?: unknown }).channelDoor = { taskOf: (id: string | undefined) => (id === RUN ? { messageId: "bound-1", helper: "h_rel" } : undefined), reopened: (id: string) => reopened.push(id) };
  seedRun(fc, clock, "done");
  user("让它把 tag 打了");
  await partner.idle();
  expect(fr.sent.map((x) => x.taskId)).toEqual([RUN]);
  expect(reopened).toEqual([RUN]);
});

// D939 (2026-12-09, the website patch): the owner wrote 「网站 pr 部署等后续工作都直接做掉吧」 in the
// run's thread from his own linked account; the run then asked about a push, and the partner asked
// him again in Ducter, and the thread heard nothing. Now the owner's thread words are in front of the
// partner, its first ask about the run is weighed once against them (the model judges), and a
// question it does ask is said in the thread too.
const OWNER_WORDS = "网站 pr 部署等后续工作都直接做掉吧";
function seedThread(fc: ReturnType<typeof fakeCore>, clock: FakeClock, owner: boolean, text = OWNER_WORDS) {
  const env = { conversation: "slack:C0RELEASE/1.1", kind: "follow-up", to: "mem-release", from: { name: "Siwei", slack_user_id: "UOWNER001", ...(owner ? { is_owner: true } : {}) }, text };
  fc.core.log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId: `bound-in-${text.length}`, from: "Slack #release", helper: "h_rel", taskId: RUN, text: `Siwei 在 #release：${text}\n\n\`\`\`json\n${JSON.stringify(env, null, 2)}\n\`\`\``, sentAt: new Date(clock.now()).toISOString(), state: "task", binding: { conversation: env.conversation, kind: "follow-up", via: { kind: "slack", channel: "#release", thread: "1.1" }, who: "Siwei", whoId: "UOWNER001" } } as Bodies["bridge_msg"] });
}
const ASK = { question: "Mem 0.10.133 正式版已发布；要用这份官网发布日期补丁开 PR 送审吗？", goLabel: "开 PR", reversible: false, default: "hold" };
function runAsks(fc: ReturnType<typeof fakeCore>) {
  return fc.core.log.append({ stream: `task:${RUN}`, origin: "task", kind: "report", body: { taskId: RUN, state: "needs_input", summary: "官网日期补丁好了，push 列表不含 nowledge-co/nowledge-labs-website", questions: [{ id: "web", text: "推送官网补丁分支？", blocking: true, reversible: false, step: "branch_push" }], evidence: [] } as Bodies["report"] });
}
function doorFake(fc: ReturnType<typeof fakeCore>, asked: string[]) {
  (fc.core as { channelDoor?: unknown }).channelDoor = { taskOf: (id: string | undefined) => (id === RUN ? { messageId: "bound-1", helper: "h_rel" } : undefined), partnerAsked: async (id: string, _d: string, q: string) => (asked.push(`${id}:${q}`), true) };
}

test("the run asks; the owner already said it in the thread: his words are in front, the first ask is weighed and the run carries on", async () => {
  const asked: string[] = [];
  let input = "";
  let first: unknown;
  const { fc, fr, partner, clock } = setup(async (i, s) => {
    input = i;
    first = await fc.callTool("ask", ASK);
    await fc.callTool("task_send", { taskId: RUN, text: "Siwei 在帖子里说了网站 PR 和部署都直接做，继续" });
    s.end();
  });
  doorFake(fc, asked);
  seedRun(fc, clock);
  seedThread(fc, clock, true);
  await partner.onTrigger(runAsks(fc));
  await partner.idle();
  // In front when it decides: the thread's latest words, the owner's marked; a step in another repository is still the run's.
  expect(input).toContain(`Siwei (the user themself, from their own linked account): "${OWNER_WORDS}"`);
  expect(input).toContain("never tell the user to start one from that project");
  expect(String((first as { error: string }).error)).toContain(`"${OWNER_WORDS}"`);
  expect(fc.core.log.read({ stream: "channel", kinds: ["decision"], limit: 50 }).filter((e) => e.origin === "partner")).toHaveLength(0);
  expect(asked).toEqual([]);
  expect(fr.sent.map((x) => x.taskId)).toEqual([RUN]);
});

test("a question the partner does ask about the run is said in its thread too", async () => {
  const asked: string[] = [];
  const tries: unknown[] = [];
  const { fc, partner, clock } = setup(async (_i, s) => {
    tries.push(await fc.callTool("ask", ASK));
    // Not covered (the model's call): asked again, as it was.
    tries.push(await fc.callTool("ask", ASK));
    s.end();
  });
  doorFake(fc, asked);
  seedRun(fc, clock);
  seedThread(fc, clock, true, "先只发 rc");
  await partner.onTrigger(runAsks(fc));
  await partner.idle();
  expect(tries[0]).toMatchObject({ ok: false });
  expect(tries[1]).toMatchObject({ ok: true });
  expect(asked).toEqual([`${RUN}:${ASK.question}`]);
});

test("only the owner's own words weigh an ask: with a colleague's word in the thread it asks at once (and is said there)", async () => {
  const asked: string[] = [];
  let first: unknown;
  const { fc, partner, clock } = setup(async (_i, s) => {
    first = await fc.callTool("ask", ASK);
    s.end();
  });
  doorFake(fc, asked);
  seedRun(fc, clock);
  seedThread(fc, clock, false);
  await partner.onTrigger(runAsks(fc));
  await partner.idle();
  expect(first).toMatchObject({ ok: true });
  expect(asked).toEqual([`${RUN}:${ASK.question}`]);
});
