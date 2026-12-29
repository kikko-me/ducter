// D988: a person's word in a run's thread always gets an answer there, and the run's
// status post follows where it stands now.
//
// hel, 2026-12-10, mem-release (task 732hkw6y on the worker Mac "Macbook Pro M3", #release), replayed
// with the fake Slack and the fake clock:
//   15:18:12 the run's last report (blocked: waiting for the Prow config);
//   15:34:16 the owner wrote in the thread while the Mac was away; 15:35:17 D974's honest line went;
//   15:37:53 the session came back; 15:40:30 the run answered with inbox_reply;
//   15:45:35 the owner wrote 「继续吧 m3 恢复了」 to the run, its session up;
//   15:50:28, 15:56:30 two checkpoints; 15:56:30 a wait of its own; no report, no inbox_reply;
//   16:01:12 its next report, the first line in the thread for 16 minutes.
// Meanwhile the status post still said 在等：我在 Macbook Pro M3 上跑，它现在没响应 (the outage's
// line was never cleared) and 现在 was the 15:18 report.
import { afterEach, expect, test } from "bun:test";
import type { Bodies, Helper, LogEvent } from "@ducter/protocol";
import { createChannelBind, type ChannelBind } from "../src/channel-bind.ts";
import { ANSWER_ASK_MS, ANSWER_SAY_MS, createChannelDoor, DOWN_AFTER_MS, type ChannelDoor } from "../src/channel-door.ts";
import { createHandoffs, type Handoffs } from "../src/handoffs.ts";
import { channelRig, waitFor } from "./channels-rig.ts";

const RELEASE = "C0RELEASE";
const CHANNELS_MD = `| Channel | Channel id | Feeds inbox | Auto |
|---|---|---|---|
| #release | \`${RELEASE}\` | \`mem-release\` | \`auto/mem-release.md\` |
`;
const OWNER = "USIWEI001";
const TASK = "t_732hkw6y";
const ZONE = "Asia/Tokyo";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function setup(o: { nudge?: "answers" | "ignores" | "fails"; paused?: () => boolean | number } = {}) {
  const rig = channelRig({ slackChannels: { [RELEASE]: "release" }, slackNames: { [OWNER]: "Siwei" } });
  const helper: Helper = { id: "h_rel", name: "mem-release", about: "Cut a Nowledge Mem release: plan, an approver's ok, rc, verify, GA.", brief: "Each request in #release is one release.", persona: "default", agentId: "a1", state: "on", createdAt: "2026-12-08T00:00:00Z", mem: "ready" };
  const told: { taskId: string; text: string }[] = [];
  const nudged: { taskId: string; text: string }[] = [];
  const handoffs: Handoffs = createHandoffs({ log: rig.log, helper: (id) => (id === helper.id ? helper : undefined), now: () => rig.clock.now() });
  let bind: ChannelBind | undefined;
  let door: ChannelDoor | undefined;
  door = createChannelDoor({
    log: rig.log,
    now: () => rig.clock.now(),
    lang: () => "zh",
    helper: (id) => (id === helper.id ? helper : undefined),
    runner: () => ({ openTask: async () => ({ taskId: TASK }) }),
    handoffs: () => handoffs,
    post: (id, text) => bind!.reply(id, text),
    status: (id, run, text) => bind!.status(id, run, text),
    owner: () => "wey-gu",
    computer: () => "Macbook Pro M3",
    zone: () => ZONE,
    ...(o.paused ? { paused: o.paused } : {}),
    setTimer: (fn, ms) => rig.clock.setTimeout(fn, ms),
    clearTimer: (h) => rig.clock.clearTimeout(h),
    ...(o.nudge
      ? {
          nudge: async (taskId: string, text: string) => {
            if (o.nudge === "fails") return false;
            nudged.push({ taskId, text });
            // The model, steered: it answers in one line of its own (inbox_reply, kind answer).
            if (o.nudge === "answers") queueMicrotask(() => void door!.reply(taskId, "在跑 RC 预检，子模块还在下载，下好就打 RC tag。", "answer"));
            return true;
          },
        }
      : {}),
  });
  bind = createChannelBind({
    dataDir: rig.dir,
    log: rig.log,
    now: () => 1_700_000_000_000,
    lang: () => "zh",
    handoffs,
    local: (inbox) => (inbox === "mem-release" ? { helper: helper.id, title: "mem-release", owner: "wey-gu", about: helper.about } : undefined),
    tellTask: async (taskId, text) => (told.push({ taskId, text }), true),
    atWork: () => true,
    post: (chat, text, thread, as) => rig.hub.postAs("slack", chat, text, thread, as),
    canEdit: () => rig.hub.canEdit("slack"),
    edit: (chat, id, text, as) => rig.hub.editAs("slack", chat, id, text, as),
    chatName: (chat) => rig.hub.chatName("slack", chat),
    judge: async () => "work",
    door,
  });
  bind.load({ repo: "nowledge-co/flow", commit: "abc123", channels: CHANNELS_MD, autos: [] });
  rig.hub.setBinding(bind);
  stops.push(() => rig.stop(), () => door!.stop());
  const posts = () => rig.sl.sent("chat.postMessage").filter((p) => p.channel === RELEASE);
  const edits = () => rig.sl.sent("chat.update").filter((p) => p.channel === RELEASE);
  const report = (state: Bodies["report"]["state"], summary: string, more: Partial<Bodies["report"]> = {}) =>
    rig.log.append({ stream: `task:${TASK}`, origin: "task", kind: "report", body: { taskId: TASK, state, summary, questions: [], evidence: [], ...more } } as never) as LogEvent<"report">;
  const checkpoint = (text: string) => rig.log.append({ stream: `task:${TASK}`, origin: "task", kind: "checkpoint", body: { taskId: TASK, text } } as never) as LogEvent<"checkpoint">;
  const state = (attention: string, residency: string, more: Record<string, unknown> = {}) =>
    rig.log.append({ stream: `task:${TASK}`, origin: "system", kind: "task_state", body: { taskId: TASK, attention, residency, ...more } } as never);
  return { rig, door: door!, told, nudged, posts, edits, report, checkpoint, state };
}

const settle = () => new Promise((r) => setTimeout(r, 60));
const hm = (ts: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: ZONE }).format(new Date(ts));

const LAST = "0.10.136 的版本升级已合入。等待确认 Prow 配置已部署，再触发候选提交的 Web/Shell E2E。";
const CP1 = "Preflight 第一次因并行子模块尚未 checkout 而报文件缺失。前端、Tauri cfg 和后端解析已通过。";
const CP2 = "M3 恢复后继续；未推 release branch/tag，仍准备 RC。Ledger 现为 preparing。";

/** 15:18 → 15:45: the run asked for, its last report, the Mac away and back, the owner's word to it. */
async function upTo1545(s: ReturnType<typeof setup>) {
  await s.rig.linked("slack");
  const root = s.rig.sl.inChannel(OWNER, "<@UBOT> 发一个 rc 然后尽快 promote 到 GA", {}, RELEASE);
  await waitFor(() => s.posts().length === 1);
  s.state("working", "hot");
  s.report("blocked", LAST);
  s.state("blocked", "hot", { reason: LAST });
  await settle();
  // 15:34 the Mac is away; the owner writes; D974's honest line, about a minute on.
  s.state("blocked", "offline");
  s.rig.sl.inChannel(OWNER, "Test infra 部署条件不满足，先不管了。请你开始做 RC，然后紧接着做 GA。", { thread_ts: root }, RELEASE);
  await waitFor(() => s.told.length === 1);
  s.rig.clock.advance(DOWN_AFTER_MS + 1000);
  await waitFor(() => s.posts().some((p) => String(p.text).startsWith("我在 Macbook Pro M3 上跑")));
  await waitFor(() => s.edits().some((e) => String(e.text).includes("在等：我在 Macbook Pro M3 上跑")));
  // 15:37 the session is back; 15:40 the run answers that word itself.
  s.state("working", "hot");
  expect(await s.door.reply(TASK, "收到。这次先不等 Test Infra 部署，继续做 RC 预检。", "answer")).toBe(true);
  await settle();
  return root;
}

test("hel 15:37: the outage's line leaves the status post when the computer is back", async () => {
  const s = setup({ nudge: "answers" });
  await upTo1545(s);
  await waitFor(() => !String(s.edits().at(-1)?.text ?? "").includes("没响应"));
  expect(String(s.edits().at(-1)!.text)).not.toContain("在等：");
});

test("hel 15:45: the owner's word to a run whose session is up is answered in the thread within minutes, in the run's words", async () => {
  const s = setup({ nudge: "answers" });
  const root = await upTo1545(s);
  const before = s.posts().length;
  // 15:45:35 「继续吧 m3 恢复了」: the run works on (checkpoints) and says nothing in the thread.
  s.rig.sl.inChannel(OWNER, "继续吧 m3 恢复了", { thread_ts: root }, RELEASE);
  await waitFor(() => s.told.length === 2);
  s.rig.clock.advance(60_000);
  s.checkpoint(CP1);
  s.rig.clock.advance(ANSWER_ASK_MS - 60_000 - 1000);
  await settle();
  expect(s.nudged).toHaveLength(0);
  expect(s.posts()).toHaveLength(before);
  // Two minutes on with no answer: the run is asked once, and its one line goes into the thread.
  s.rig.clock.advance(2000);
  await waitFor(() => s.posts().length === before + 1);
  expect(s.nudged).toHaveLength(1);
  expect(s.nudged[0]!.text).toContain('inbox_reply (kind "answer")');
  // The person's words are never in Ducter's own word to the run (they reached it fenced as theirs).
  expect(s.nudged[0]!.text).not.toContain("继续吧");
  expect(s.posts().at(-1)).toMatchObject({ thread_ts: root, text: "在跑 RC 预检，子模块还在下载，下好就打 RC tag。" });
  await settle(); // the door has noted the answer it just posted
  // Answered: no line of the door's own, and its next progress only edits the status post.
  s.rig.clock.advance(5 * ANSWER_SAY_MS);
  s.report("progress", "0.10.136 的四语发布说明已通过格式检查。");
  await settle();
  expect(s.posts()).toHaveLength(before + 1);
  expect(s.nudged).toHaveLength(1);
});

test("hel 15:45, the run doesn't answer even when asked: the door says one line with the run's newest words, never a stale report", async () => {
  const s = setup({ nudge: "ignores" });
  const root = await upTo1545(s);
  const before = s.posts().length;
  s.rig.sl.inChannel(OWNER, "继续吧 m3 恢复了", { thread_ts: root }, RELEASE);
  await waitFor(() => s.told.length === 2);
  s.rig.clock.advance(60_000);
  s.checkpoint(CP1);
  s.rig.clock.advance(ANSWER_ASK_MS);
  await waitFor(() => s.nudged.length === 1);
  await settle();
  const cp = s.checkpoint(CP2);
  s.rig.clock.advance(ANSWER_SAY_MS - 1000);
  await settle();
  expect(s.posts()).toHaveLength(before);
  s.rig.clock.advance(2000);
  await waitFor(() => s.posts().length === before + 1);
  // Its newest words (the 15:56 checkpoint's first sentence), never the 15:18 report.
  expect(s.posts().at(-1)).toMatchObject({ thread_ts: root, text: `还在做，你的消息看到了。现在：M3 恢复后继续；未推 release branch/tag，仍准备 RC。（${hm(cp.ts)}）` });
  expect(String(s.posts().at(-1)!.text)).not.toContain("继续吧");
  // Once per word: no second line, no second ask.
  s.rig.clock.advance(10 * ANSWER_SAY_MS);
  await settle();
  expect(s.posts()).toHaveLength(before + 1);
  expect(s.nudged).toHaveLength(1);
  // 16:01 its next report is still the run's answer to the word: said there (D974).
  s.report("progress", "0.10.136 的四语发布说明已通过格式检查。");
  await waitFor(() => s.posts().length === before + 2);
  // A later word starts again: asked once more.
  s.rig.sl.inChannel(OWNER, "到哪一步了？", { thread_ts: root }, RELEASE);
  await waitFor(() => s.told.length === 3);
  s.rig.clock.advance(ANSWER_ASK_MS + 1000);
  await waitFor(() => s.nudged.length === 2);
});

test("a word whose run can't be asked hears the door's line at once after the wait; a computer away hears D974's line instead", async () => {
  const s = setup({ nudge: "fails" });
  const root = await upTo1545(s);
  const before = s.posts().length;
  s.rig.sl.inChannel(OWNER, "继续吧 m3 恢复了", { thread_ts: root }, RELEASE);
  await waitFor(() => s.told.length === 2);
  s.rig.clock.advance(ANSWER_ASK_MS + 1000);
  await waitFor(() => s.posts().length === before + 1);
  expect(String(s.posts().at(-1)!.text)).toStartWith("还在做，你的消息看到了。");

  // The Mac drops (15:51) before the next word's answer is due: the thread hears D974's line, once.
  s.rig.sl.inChannel(OWNER, "到哪一步了？", { thread_ts: root }, RELEASE);
  await waitFor(() => s.told.length === 3);
  s.state("working", "offline");
  s.rig.clock.advance(ANSWER_ASK_MS + 1000);
  await waitFor(() => s.posts().length === before + 2);
  expect(String(s.posts().at(-1)!.text)).toStartWith("我在 Macbook Pro M3 上跑，它现在没响应；它一醒我就接着，你刚问的我记着。");
  s.rig.clock.advance(10 * ANSWER_SAY_MS);
  await settle();
  expect(s.posts()).toHaveLength(before + 2);
});

test("the status post follows the round: a checkpoint's first sentence is its 现在, edited in place; a status reply while someone waits is a post", async () => {
  const s = setup({ nudge: "ignores" });
  const root = await upTo1545(s);
  const before = s.posts().length;
  const status = s.edits().at(-1)!.ts;
  const n = s.edits().length;
  s.checkpoint(CP2);
  await waitFor(() => s.edits().length === n + 1);
  const e = s.edits().at(-1)!;
  expect(e.ts).toBe(status);
  expect(String(e.text)).toContain("现在：M3 恢复后继续；未推 release branch/tag，仍准备 RC。");
  expect(String(e.text)).not.toContain("Ledger");
  expect(s.posts()).toHaveLength(before);
  // The same words again edit nothing.
  s.checkpoint(CP2);
  await settle();
  expect(s.edits()).toHaveLength(n + 1);

  // Someone writes; the run answers with kind "status": they'd see nothing (an edit pings nobody), so it is posted.
  s.rig.sl.inChannel(OWNER, "到哪一步了？", { thread_ts: root }, RELEASE);
  await waitFor(() => s.told.length === 2);
  expect(await s.door.reply(TASK, "RC 预检在跑，子模块还差 Ladybug。", "status")).toBe(true);
  await waitFor(() => s.posts().length === before + 1);
  expect(s.posts().at(-1)!.text).toBe("RC 预检在跑，子模块还差 Ladybug。");
  // With nobody waiting, a status reply is an edit again (D981).
  expect(await s.door.reply(TASK, "Ladybug 下好了，重跑预检。", "status")).toBe(true);
  await settle();
  expect(s.posts()).toHaveLength(before + 1);
  // Answered: nothing more owed.
  s.rig.clock.advance(ANSWER_ASK_MS + ANSWER_SAY_MS + 1000);
  await settle();
  expect(s.posts()).toHaveLength(before + 1);
});

// D1049 (hel 2026-12-14 22:19–23:36): a power cut took the run's session; the thread heard "还在做…"
// with the same line four times over 77 minutes. Past 20 minutes of nothing new, it says so.
test("a run quiet for over 20 minutes that doesn't answer: the thread hears how long, never 'still on it'", async () => {
  const s = setup({ nudge: "ignores" });
  const root = await upTo1545(s);
  const before = s.posts().length;
  const cp = s.checkpoint(CP2);
  s.rig.clock.advance(21 * 60_000);
  await settle();
  s.rig.sl.inChannel(OWNER, "怎么样了", { thread_ts: root }, RELEASE);
  await waitFor(() => s.told.length === 2);
  s.rig.clock.advance(ANSWER_ASK_MS);
  await waitFor(() => s.nudged.length === 1);
  await settle();
  s.rig.clock.advance(ANSWER_SAY_MS + 1000);
  await waitFor(() => s.posts().length > before);
  const text = String(s.posts().at(-1)!.text);
  expect(text).not.toContain("还在做");
  expect(text).toContain("分钟没有新进展");
  expect(text).toContain(`（${hm(cp.ts)}）`);
});

test("D1164: a word to a run paused after stopping again and again: the thread hears once that it waits for the owner, never that it is still at work", async () => {
  let paused = false;
  const s = setup({ nudge: "ignores", paused: () => paused });
  const root = await upTo1545(s);
  const before = s.posts().length;
  const LINE = "这件先停下了，要不要接着做等 wey-gu 定。你的消息我记着，一接着做就先看它。";
  const word = async (text: string, n: number) => {
    s.rig.sl.inChannel("UMIA00001", text, { thread_ts: root }, RELEASE);
    await waitFor(() => s.told.length === n);
    await settle();
  };
  // Said before the pause, still owed when it comes: the same line, and the paused run is not asked to answer.
  await word("RC 好了吗", 2);
  paused = true;
  s.rig.clock.advance(ANSWER_ASK_MS + 1000);
  await settle();
  await word("还在吗", 3);
  s.rig.clock.advance(ANSWER_ASK_MS + ANSWER_SAY_MS + 1000);
  await settle();
  expect(s.posts().slice(before).map((p) => String(p.text))).toEqual([LINE]);
  expect(s.nudged).toHaveLength(0);
  // It went on, was answered, and paused again: said again.
  paused = false;
  await word("好", 4);
  await s.door.reply(TASK, "RC 好了。", "answer");
  paused = true;
  await word("GA 呢", 5);
  await waitFor(() => s.posts().slice(before).filter((p) => p.text === LINE).length === 2);
});

test("D1229: the owner stopped the run: a colleague's word hears once that it waits for them; stopped again later, it hears so again", async () => {
  let stop: number | false = false; // which Stop stands, by its seq
  const s = setup({ nudge: "ignores", paused: () => stop });
  const root = await upTo1545(s);
  stop = 41;
  const LINE = "这件先停下了，要不要接着做等 wey-gu 定。你的消息我记着，一接着做就先看它。";
  const lines = () => s.posts().filter((p) => p.text === LINE).length;
  const word = async (text: string, n: number) => {
    s.rig.sl.inChannel("UMIA00001", text, { thread_ts: root }, RELEASE);
    await waitFor(() => s.told.length === n);
    await settle();
  };
  await word("RC 好了吗", 2);
  await waitFor(() => lines() === 1);
  await word("还在吗", 3);
  expect(lines()).toBe(1);
  stop = 57; // they went on and stopped it again, with no word in the thread between
  await word("GA 呢", 4);
  await waitFor(() => lines() === 2);
});
