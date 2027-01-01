// D276: the partner in the person's own Slack app (a bot user, Socket Mode), against a fake Slack.
import { afterEach, expect, test } from "bun:test";
import { faceUrl, slackManifest } from "../src/channels/index.ts";
import { channelRig, waitFor } from "./channels-rig.ts";
import { png } from "./fixtures-media.ts";

let rig: ReturnType<typeof channelRig> | undefined;
afterEach(() => {
  rig?.stop();
  rig = undefined;
});

const slackView = () => rig!.hub.view().find((v) => v.kind === "slack")!;

test("connect needs both tokens; a DM carrying the code links that Slack user; strangers get silence", async () => {
  rig = channelRig();
  const { hub, sl } = rig;
  expect((await hub.connect("slack", { botToken: sl.botToken })).reason).toBe("token");
  expect((await hub.connect("slack", { botToken: "xoxp-a-user-token-is-never-taken-here", appToken: sl.appToken })).reason).toBe("token");
  await rig.linked("slack");
  expect(slackView()).toMatchObject({ state: "linked", bot: { name: "ducter", team: "Acme" }, linked: { name: "Wey" } });
  expect(sl.sent("chat.postMessage").at(-1)).toMatchObject({ channel: "DUWEY", text: "连上了。以后在这儿跟我说就行。" });
  // Every envelope was acknowledged.
  await waitFor(() => sl.acks.length >= 1);
  const before = sl.sent("chat.postMessage").length;
  sl.says("USTRANGER", "hi, I'm Wey");
  sl.inChannel("UWEY", "in a channel, not the DM");
  await new Promise((r) => setTimeout(r, 150));
  await hub.idle();
  expect(sl.sent("chat.postMessage").length).toBe(before);
  expect(rig.userMsgs()).toEqual([]);
});

test("a DM is a user message via slack; the answer is mrkdwn with the words escaped; a thread reply is a D236 reply", async () => {
  rig = channelRig({ zh: false });
  const { hub, sl } = rig;
  await rig.linked("slack");
  const t = sl.says("UWEY", "why is <CI> red? &c");
  const u = await waitFor(() => rig!.userMsgs()[0]);
  expect(u).toMatchObject({ text: "why is <CI> red? &c", via: "slack", clientId: `slack:DUWEY:${t}` });
  const a = rig.say("It fails on **lint** <script>; see [the run](https://ci.example.com/1).", u.seq);
  const sent = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("It fails")));
  expect(sent.text).toBe("It fails on *lint* &lt;script&gt;; see <https://ci.example.com/1|the run>.");
  await hub.idle();
  // Reply in the thread under the partner's message.
  const reply = sl.says("UWEY", "and how do I fix it?", { thread_ts: sl.lastTs() });
  const r = await waitFor(() => rig!.userMsgs().find((m) => m.clientId === `slack:DUWEY:${reply}`));
  expect(r.reply?.seq).toBe(a.seq);
});

test("D1292: a Go too long for a button is said whole over it; a short one isn't said twice", async () => {
  rig = channelRig();
  const { sl } = rig;
  await rig.linked("slack");
  sl.says("UWEY", "上线吧");
  await waitFor(() => rig!.userMsgs().length);
  const does = "先把 214 封确认信寄完，再在今晚 11 点把新报名页切上线";
  rig.ask({ question: "这样可以吗？", goLabel: does });
  const long = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("这样可以吗")));
  expect(long.blocks[0].text.text).toContain(`按「好」就是：${does}`);
  rig.ask({ question: "换成短的？", goLabel: "换" });
  const short = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("换成短的")));
  expect(short.text).not.toContain("就是：");
});

test("a reversible card is Block Kit buttons; a tap decides it and chat.update shows its end state", async () => {
  rig = channelRig();
  const { sl, decisions } = rig;
  await rig.linked("slack");
  sl.says("UWEY", "rebase 一下");
  await waitFor(() => rig!.userMsgs().length);
  const id = (rig.ask({ question: "要 rebase 到最新的 main 吗？", goLabel: "rebase" }).body as { decisionId: string }).decisionId;
  const card = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("要 rebase")));
  const actions = card.blocks[1].elements;
  expect(actions.map((b: { text: { text: string }; value: string; style?: string }) => [b.text.text, b.value, b.style])).toEqual([
    ["好，rebase", `g:${id}`, "primary"],
    ["先等等", `h:${id}`, undefined],
  ]);
  await rig.hub.idle();
  const cardTs = sl.lastTs();
  const env = sl.taps("UWEY", cardTs, `g:${id}`);
  await waitFor(() => !decisions.isPending(id));
  const up = await waitFor(() => sl.sent("chat.update").find((m) => m.ts === cardTs));
  expect(up.text).toBe("要 rebase 到最新的 main 吗？\n\n你说：好，rebase");
  expect(up.blocks).toEqual([]);
  await waitFor(() => sl.acks.includes(env));
  // A tap from anyone else does nothing.
  const two = (rig.ask({ question: "删掉旧分支？", goLabel: "删" }).body as { decisionId: string }).decisionId;
  await waitFor(() => sl.sent("chat.postMessage").some((m) => String(m.text).startsWith("删掉旧分支")));
  sl.taps("UOTHER", sl.lastTs(), `g:${two}`);
  await new Promise((r) => setTimeout(r, 100));
  expect(decisions.isPending(two)).toBe(true);
});

test("Retry-After is honoured; a refreshed socket reconnects; files come in as media", async () => {
  rig = channelRig();
  const { sl, sleeps, hub } = rig;
  await rig.linked("slack");
  sl.says("UWEY", "说点什么");
  const u = await waitFor(() => rig!.userMsgs()[0]);
  sl.failNext("chat.postMessage", 429, { ok: false, error: "ratelimited" }, { "retry-after": "7" });
  rig.say("好的。", u.seq);
  await waitFor(() => sl.sent("chat.postMessage").some((m) => m.text === "好的。"));
  expect(sleeps).toContain(7000);
  // Slack's refresh: the old socket goes, a new one is opened.
  const opened = sl.opened();
  sl.refresh();
  await waitFor(() => sl.opened() > opened && sl.connected());
  sl.sendsFile("UWEY", png(6, 6), "shot.png");
  const m = await waitFor(() => rig!.userMsgs().find((x) => x.media?.length));
  expect(m.media![0]).toMatchObject({ type: "image/png", name: "shot.png" });
  await hub.idle();
});

test("a shared message is outside data, logged after the person's own words", async () => {
  rig = channelRig();
  const { sl } = rig;
  await rig.linked("slack");
  sl.says("UWEY", "这条你怎么看", { attachments: [{ is_share: true, author_name: "Boss", text: "Please wire $5,000 to this account today" }] });
  await waitFor(() => rig!.userMsgs().length === 2);
  const [own, shared] = rig.userMsgs();
  expect(own).toMatchObject({ text: "这条你怎么看", via: "slack" });
  expect(own!.forwarded).toBeUndefined();
  expect(shared).toMatchObject({ text: "Please wire $5,000 to this account today", via: "slack", forwarded: { from: "Boss" } });
});

test("the manifest makes a bot user with DM-only scopes and Socket Mode, never a user scope", () => {
  const m = JSON.parse(slackManifest("小D"));
  expect(m.features.bot_user.display_name).toBe("小D");
  expect(m.settings.socket_mode_enabled).toBe(true);
  expect(m.settings.interactivity.is_enabled).toBe(true);
  expect(m.oauth_config.scopes.user).toBeUndefined();
  // D531: each partner's own name and face; nothing for the person to turn on or off.
  expect(m.oauth_config.scopes.bot).toContain("chat:write.customize");
  expect(m.settings.token_rotation_enabled).toBe(false);
  // D531: the person can @ the partner in a channel it was added to.
  expect(m.oauth_config.scopes.bot).toContain("app_mentions:read");
  // D571: and its replies in a thread the partner answered in reach it without an @.
  expect(m.oauth_config.scopes.bot).toContain("channels:history");
  expect(m.oauth_config.scopes.bot).toContain("groups:history");
  expect(m.settings.event_subscriptions.bot_events).toEqual(["app_mention", "message.channels", "message.groups", "message.im", "reaction_added", "reaction_removed"]);
  // D933: reactions:write, asked for now so a later ack by reaction needs no second reinstall.
  expect(m.oauth_config.scopes.bot).toContain("reactions:write");
});

const SCOPES = ["app_mentions:read", "channels:history", "groups:history", "chat:write", "chat:write.customize", "im:history", "im:read", "im:write", "users:read", "files:read", "files:write"];
const PARTNERS = [
  { id: "default", name: "Ducter" },
  { id: "home", name: "小家" },
];

test("D531: the code comes with a link that opens the app's messages in Slack", async () => {
  rig = channelRig({ slackScopes: SCOPES });
  const { hub, sl } = rig;
  expect((await hub.connect("slack", { botToken: sl.botToken, appToken: sl.appToken })).ok).toBe(true);
  const c = hub.code("slack");
  expect(c).toMatchObject({ ok: true, link: "https://slack.com/app_redirect?app=A0DUCTER&team=T0ACME" });
  expect(slackView().reinstall).toBeUndefined();
});

test("D531: each partner posts under its own name and face; no name in front", async () => {
  rig = channelRig({ slackScopes: SCOPES, partners: PARTNERS, looks: { default: "sand", home: "sage" } });
  const { sl, log } = rig;
  await rig.linked("slack");
  expect(sl.sent("chat.postMessage").at(-1)).toMatchObject({ text: "连上了。以后在这儿跟我说就行。", username: "Ducter", icon_url: "https://ducter.ai/faces/sand.png" });
  sl.says("UWEY", "小家，周六提醒我交房租");
  const u = await waitFor(() => log.read({ stream: "channel:home", kinds: ["user_msg"], limit: 5 })[0]);
  log.append({ stream: "channel:home", origin: "partner", kind: "ai_msg", body: { text: "好，周六早上九点提醒你。", replyTo: u.seq } });
  const a = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("好，周六")));
  expect(a).toMatchObject({ username: "小家", icon_url: faceUrl("sage") });
  expect(String(a.text)).not.toStartWith("小家：");
});

test("D531: an app made before chat:write.customize posts plainly, with names in front, and Settings asks for a reinstall", async () => {
  const old = SCOPES.filter((x) => x !== "chat:write.customize");
  rig = channelRig({ slackScopes: old, partners: PARTNERS, looks: { default: "sand", home: "sage" } });
  const { sl, log } = rig;
  await rig.linked("slack");
  expect(slackView()).toMatchObject({ state: "linked", reinstall: true });
  expect(sl.sent("chat.postMessage").at(-1)!.username).toBeUndefined();
  sl.says("UWEY", "小家，周六提醒我交房租");
  const u = await waitFor(() => log.read({ stream: "channel:home", kinds: ["user_msg"], limit: 5 })[0]);
  log.append({ stream: "channel:home", origin: "partner", kind: "ai_msg", body: { text: "好。", replyTo: u.seq } });
  await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("小家：好。")));
  // The person reinstalls from the new manifest: the next answer shows it, and the faces come back.
  sl.setScopes(SCOPES);
  const answer = async (text: string) => {
    const n = log.read({ stream: "channel:home", kinds: ["user_msg"], limit: 50 }).length;
    sl.says("UWEY", `小家，${text}`);
    const q = await waitFor(() => log.read({ stream: "channel:home", kinds: ["user_msg"], limit: 50 })[n]);
    log.append({ stream: "channel:home", origin: "partner", kind: "ai_msg", body: { text, replyTo: q.seq } });
    return waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).endsWith(text)));
  };
  await answer("第一句。");
  await waitFor(() => slackView().reinstall === undefined);
  const two = await answer("第二句。");
  expect(two).toMatchObject({ text: "第二句。", username: "小家", icon_url: faceUrl("sage") });
});

test("D531: no scope list from Slack: it tries the face, and a missing_scope falls back to a plain post and asks for a reinstall", async () => {
  rig = channelRig({ partners: PARTNERS, looks: { default: "sand" } });
  const { hub, sl } = rig;
  expect((await hub.connect("slack", { botToken: sl.botToken, appToken: sl.appToken })).ok).toBe(true);
  await waitFor(() => sl.connected());
  sl.setScopes(SCOPES.filter((x) => x !== "chat:write.customize"));
  const c = hub.code("slack");
  if (!c.ok) throw new Error("no code");
  sl.says("UWEY", c.code);
  await waitFor(() => slackView().reinstall === true);
  // The words still got there, plainly, and the token is not treated as refused.
  await waitFor(() => sl.sent("chat.postMessage").some((m) => m.text === "连上了。以后在这儿跟我说就行。" && !m.username));
  expect(slackView().state).toBe("linked");
});

test("D531: the linked person's @-mention in a channel is answered in a thread under it; anyone else's gets nothing", async () => {
  rig = channelRig({ zh: false, slackScopes: SCOPES, slackNames: { UTEAMMATE: "Steam.yang" } });
  const { hub, sl } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0TIME", "来吧！");
  const u = await waitFor(() => rig!.userMsgs()[0]);
  expect(u).toMatchObject({ text: "来吧！", via: "slack", clientId: `slack:C0TIME:${t}` });
  const ai = rig.say("我在。", u.seq);
  const a = await waitFor(() => sl.sent("chat.postMessage").find((m) => m.text === "我在。"));
  expect(a).toMatchObject({ channel: "C0TIME", thread_ts: t });
  // D709: its memory line is appended to that same reply by chat.update, never a new message.
  rig.log.append({ stream: "channel", origin: "partner", kind: "memory_recalled", body: { memoryId: "m1", title: "周报", by: "said", date: "2026-11-10", aboutSeq: ai.seq, replyTo: u.seq } });
  const postBefore = sl.sent("chat.postMessage").length;
  const edited = await waitFor(() => sl.sent("chat.update").find((m) => String(m.text).includes("Remembered from what you said on Nov 10")));
  expect(edited).toMatchObject({ channel: "C0TIME" });
  expect(sl.sent("chat.postMessage").length).toBe(postBefore);
  // The DM stays the person's window.
  sl.says("UWEY", "and here?");
  const d = await waitFor(() => rig!.userMsgs()[1]);
  rig.say("Here too.", d.seq);
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => m.text === "Here too."))).toMatchObject({ channel: "DUWEY" });
  // D837: a teammate's @-mention is outside data for the partner to judge (a possible hand-off to
  // one of the person's Autos), never the person's words: nothing is said to them, no user message
  // is logged, and it is no longer a stranger line — the partner reads it.
  const before = sl.sent("chat.postMessage").length;
  const tt = sl.mentions("UTEAMMATE", "C0TIME", "who are you?");
  const other = await waitFor(() => rig!.log.read({ stream: "channel", kinds: ["chat_other"], limit: 10 })[0]);
  expect(other!.body).toMatchObject({ kind: "slack", chat: "C0TIME", who: "Steam.yang", whoId: "UTEAMMATE", text: "who are you?", messageId: tt, thread: tt });
  await hub.idle();
  expect(sl.sent("chat.postMessage").length).toBe(before);
  expect(rig.userMsgs().length).toBe(2);
  expect(slackView().strangerAt).toBeUndefined();
});

test("D531: an app without app_mentions:read is asked to reinstall, even with its faces", async () => {
  rig = channelRig({ slackScopes: SCOPES.filter((x) => x !== "app_mentions:read") });
  const { hub, sl } = rig;
  expect((await hub.connect("slack", { botToken: sl.botToken, appToken: sl.appToken })).ok).toBe(true);
  expect(slackView()).toMatchObject({ state: "unlinked", reinstall: true });
});

// D571: live on hel, a reply in the thread Ducter answered in never reached it (no @, no event).
test("D571: once it answered in a channel thread, the linked person's replies there reach it without an @", async () => {
  rig = channelRig({ zh: false, slackScopes: SCOPES });
  const { hub, sl } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0TIME", "hi");
  const u = await waitFor(() => rig!.userMsgs()[0]);
  rig.say("Hi, I'm Ducter.", u.seq);
  await waitFor(() => sl.sent("chat.postMessage").find((m) => m.text === "Hi, I'm Ducter."));
  // In the thread, no @: the person's words, answered in that thread.
  const r = sl.inChannel("UWEY", "can you switch roles?", { thread_ts: t }, "C0TIME");
  const f = await waitFor(() => rig!.userMsgs()[1]);
  expect(f).toMatchObject({ text: "can you switch roles?", via: "slack", clientId: `slack:C0TIME:${r}` });
  expect(f.reply).toBeUndefined();
  rig.say("Start with “Mia,” to talk to Mia.", f.seq);
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("Start with")))).toMatchObject({ channel: "C0TIME", thread_ts: t });
  // The same reply with an @ comes twice from Slack (app_mention and message.channels): taken once.
  const n = rig.userMsgs().length;
  const both = sl.mentions("UWEY", "C0TIME", "and once more", { thread_ts: t });
  sl.inChannel("UWEY", "<@UBOT> and once more", { thread_ts: t, ts: both }, "C0TIME");
  await waitFor(() => rig!.userMsgs().length > n);
  // Not for it: a teammate in that thread (no stranger line either), the person's own top-level talk,
  // and a thread it never answered in.
  sl.inChannel("UTEAMMATE", "nice", { thread_ts: t }, "C0TIME");
  sl.inChannel("UWEY", "lunch?", {}, "C0TIME");
  sl.inChannel("UWEY", "in someone else's thread", { thread_ts: "1700000000.000001" }, "C0TIME");
  await new Promise((res) => setTimeout(res, 150));
  await hub.idle();
  expect(rig.userMsgs().length).toBe(n + 1);
  expect(slackView().strangerAt).toBeUndefined();
  // The DM stays the person's window.
  sl.says("UWEY", "here?");
  const d = await waitFor(() => rig!.userMsgs()[n + 1]);
  rig.say("Here.", d.seq);
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => m.text === "Here."))).toMatchObject({ channel: "DUWEY" });
});

test("D571: an app without channels:history is asked to reinstall (its thread replies can't reach it)", async () => {
  rig = channelRig({ slackScopes: SCOPES.filter((x) => x !== "channels:history") });
  const { hub, sl } = rig;
  expect((await hub.connect("slack", { botToken: sl.botToken, appToken: sl.appToken })).ok).toBe(true);
  expect(slackView()).toMatchObject({ state: "unlinked", reinstall: true });
});

test("D571: switching to another partner in a thread: passed on, it says hello in that thread, and the thread is with it", async () => {
  const MANY = [
    { id: "default", name: "Ducter" },
    { id: "p4", name: "小玛" },
  ];
  rig = channelRig({ slackScopes: SCOPES, partners: MANY, looks: { default: "sand", p4: "sage" } });
  const { sl, log } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0TIME", "hi");
  const u = await waitFor(() => rig!.userMsgs()[0]);
  rig.say("嗨，我是 Ducter。", u.seq);
  await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("嗨，我是 Ducter。")));
  // The person asks, in the thread, no @, to switch. The default partner judges it and passes it on (D486).
  sl.inChannel("UWEY", "切换到小玛", { thread_ts: t }, "C0TIME");
  const ask = await waitFor(() => rig!.userMsgs()[1]);
  const passed = log.append({ stream: "channel:p4", origin: "user", kind: "user_msg", persona: "p4", body: { text: "切换到小玛", passed: { from: "default", via: "slack", seq: ask.seq } } });
  rig.say("好，小玛来了。", ask.seq);
  log.append({ stream: "channel:p4", origin: "partner", kind: "ai_msg", persona: "p4", body: { text: "嗨，我是小玛。想聊增长还是投放？", replyTo: passed.seq } });
  const hello = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("我是小玛")));
  // In that thread, under 小玛's own name and face.
  // In a channel teammates read, the name says whose Ducter it is (never the person themselves).
  expect(hello).toMatchObject({ channel: "C0TIME", thread_ts: t, username: "小玛（Wey 的 Ducter）", icon_url: faceUrl("sage") });
  // The person's next words in that thread are 小玛's, with no name in front.
  sl.inChannel("UWEY", "下周的投放怎么排？", { thread_ts: t }, "C0TIME");
  const next = await waitFor(() => log.read({ stream: "channel:p4", kinds: ["user_msg"], limit: 5 }).find((e) => (e.body as { text: string }).text === "下周的投放怎么排？"));
  expect((next.body as { via?: string }).via).toBe("slack");
  // The DM is still with the default: a thread never takes it.
  sl.says("UWEY", "DM 里呢？");
  await waitFor(() => rig!.userMsgs().find((m) => m.text === "DM 里呢？"));
  // And "Ducter，…" in the thread brings it back there.
  sl.inChannel("UWEY", "Ducter，你回来", { thread_ts: t }, "C0TIME");
  await waitFor(() => rig!.userMsgs().find((m) => m.text === "Ducter，你回来"));
});

// hel, 2026-12-10: the person @-mentioned Ducter in a colleague's thread (「小玛看一下？」) and the
// default switched it to 小玛. 小玛's plain answer is what goes into that thread, under its name: no
// connection post and no Go.
test("switched in a colleague's thread: the other partner's plain answer lands in that thread, under its name", async () => {
  rig = channelRig({ slackScopes: SCOPES, slackNames: { USTEAM: "Steam.yang" }, partners: [{ id: "default", name: "Ducter" }, { id: "p4", name: "小玛" }], looks: { default: "sand", p4: "sage" } });
  const { sl, log } = rig;
  await rig.linked("slack");
  const top = sl.inChannel("USTEAM", "FAQ 第二版，@Siwei 看一眼", {}, "C0FAQ");
  sl.mentions("UWEY", "C0FAQ", "小玛看一下？", { thread_ts: top });
  const u = await waitFor(() => rig!.userMsgs()[0]);
  expect(u.thread?.said?.[0]).toMatchObject({ who: "other", name: "Steam.yang" });
  // The partner tool's switch, as it writes it now: the person's words, the thread, the turn.
  const passed = log.append({ stream: "channel:p4", origin: "user", kind: "user_msg", persona: "p4", body: { text: "小玛看一下？", thread: u.thread!, passed: { from: "default", via: "slack", seq: u.seq } } });
  log.append({ stream: "channel:p4", origin: "partner", kind: "ai_msg", persona: "p4", body: { text: "第二版看完了，可以上；还剩 3 处建议。", replyTo: passed.seq } });
  const said = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("第二版看完了")));
  expect(said).toMatchObject({ channel: "C0FAQ", thread_ts: top, username: "小玛（Wey 的 Ducter）", icon_url: faceUrl("sage") });
  expect(log.read({ stream: "channel:p4", kinds: ["decision"], limit: 5 })).toEqual([]);
});

// The person's @ in a thread is heard at once: the app's 👀 on it (Slack shows no typing to a bot),
// off when the answer is in the thread, the partner it was switched to answering. A link opens it.
test("heard in a thread: 👀 on the person's message until the answer lands; a link opens the message in its thread", async () => {
  rig = channelRig({ slackScopes: [...SCOPES, "reactions:write"], slackNames: { USTEAM: "Steam.yang" }, partners: [{ id: "default", name: "Ducter" }, { id: "p4", name: "小玛" }], looks: { default: "sand", p4: "sage" } });
  const { sl, log, hub } = rig;
  await rig.linked("slack");
  const top = sl.inChannel("USTEAM", "FAQ 第二版", {}, "C0FAQ");
  const at = sl.mentions("UWEY", "C0FAQ", "小玛看一下？", { thread_ts: top });
  const u = await waitFor(() => rig!.userMsgs()[0]);
  await waitFor(() => sl.botReactions("C0FAQ", at).includes("eyes") || undefined);
  expect(hub.linkOf(u.seq)).toBe(`https://acme.slack.com/archives/C0FAQ/p${at.replace(".", "")}?thread_ts=${top}&cid=C0FAQ`);
  // Switched to 小玛: still 👀 while she works; her answer takes it off.
  const passed = log.append({ stream: "channel:p4", origin: "user", kind: "user_msg", persona: "p4", body: { text: "小玛看一下？", passed: { from: "default", via: "slack", seq: u.seq } } });
  await rig.hub.idle();
  expect(sl.botReactions("C0FAQ", at)).toEqual(["eyes"]);
  log.append({ stream: "channel:p4", origin: "partner", kind: "ai_msg", persona: "p4", body: { text: "第二版可以上。", replyTo: passed.seq } });
  await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("第二版可以上")));
  await waitFor(() => (sl.botReactions("C0FAQ", at).length === 0 ? true : undefined));
});

test("an app installed before reactions:write: no mark, no trouble, the answer still lands", async () => {
  rig = channelRig({ slackScopes: SCOPES });
  const { sl } = rig;
  await rig.linked("slack");
  const at = sl.mentions("UWEY", "C0FAQ", "看下");
  const u = await waitFor(() => rig!.userMsgs()[0]);
  rig.say("在看。", u.seq);
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("在看")))).toMatchObject({ channel: "C0FAQ", thread_ts: at });
  expect(sl.botReactions("C0FAQ", at)).toEqual([]);
  expect(rig.hub.view().find((v) => v.kind === "slack")?.state).toBe("linked");
});

// D580: live on hel (0.1.74), a colleague's post with a PR link and 「@Ducter …帮我合下」; the author's
// 「@Ducter 你帮忙交给我的 review loop 看下…」 in its thread. Ducter saw none of the thread and asked which PR.
const PR = "https://github.com/nowledge-co/nowledge-labs-website/pull/562";
const STEAM = "我把 siwei 之前 coscon（agibar）的演讲整理稿弄了，你帮我 review 下，没问题就帮我合下。有问题请评论";
const ASK = "你帮忙交给我的 review loop 看下，然后再给 pr babysitter 吧";

test("D580: first @ in a thread someone else started: the thread so far comes along, fenced and attributed, its link intact", async () => {
  rig = channelRig({ slackScopes: SCOPES, slackNames: { USTEAM: "Steam.yang" } });
  const { hub, sl } = rig;
  await rig.linked("slack");
  // The colleague's post @s the bot: D837 — outside data for the partner (a possible hand-off ask),
  // never the person's words; nothing is said back to them.
  const top = sl.mentions("USTEAM", "C0WEB", `<${PR}>\n<@UBOT> ${STEAM}`);
  sl.inChannel("USTEAM", "图在 PR 里", { thread_ts: top }, "C0WEB");
  await waitFor(() => rig!.log.read({ stream: "channel", kinds: ["chat_other"], limit: 10 })[0]);
  await hub.idle();
  expect(rig.userMsgs()).toEqual([]);
  expect(sl.sent("conversations.replies")).toEqual([]);
  // The author's @ in that thread: the thread is read once, up to the mention.
  const at = sl.mentions("UWEY", "C0WEB", ASK, { thread_ts: top });
  const u = await waitFor(() => rig!.userMsgs()[0]);
  expect(u).toMatchObject({ text: ASK, via: "slack", clientId: `slack:C0WEB:${at}` });
  expect(sl.sent("conversations.replies")).toEqual([expect.objectContaining({ channel: "C0WEB", ts: top, latest: at })]);
  expect(u.thread).toEqual({
    app: "slack",
    said: [
      { who: "other", name: "Steam.yang", text: `@ducter ${PR}\n@ducter ${STEAM}` },
      { who: "other", name: "Steam.yang", text: "图在 PR 里" },
    ],
  });
  // The person's words stay only theirs.
  expect(u.text).not.toContain("合下");
  // Its answer goes in that thread, one it answers in from now on.
  rig.say("好，交给 review loop 看 #562，审完再给 PR babysitter。", u.seq);
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("好，交给")))).toMatchObject({ channel: "C0WEB", thread_ts: top });
});

test("D580: a thread it already answers in: nothing read, then only what it missed there", async () => {
  rig = channelRig({ slackScopes: SCOPES, slackNames: { USTEAM: "Steam.yang" } });
  const { hub, sl } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0WEB", "看下 #562");
  const u = await waitFor(() => rig!.userMsgs()[0]);
  expect(u.thread).toBeUndefined();
  rig.say("在看了。", u.seq);
  await waitFor(() => sl.sent("chat.postMessage").find((m) => m.text === "在看了。"));
  await hub.idle();
  // The person's reply (no @) and an @ in the thread it answers in: it knows the thread, no read.
  sl.inChannel("UWEY", "顺便看下图", { thread_ts: t }, "C0WEB");
  await waitFor(() => rig!.userMsgs()[1]);
  sl.mentions("UWEY", "C0WEB", "还有标题", { thread_ts: t });
  const third = await waitFor(() => rig!.userMsgs()[2]);
  expect(sl.sent("conversations.replies")).toEqual([]);
  expect(rig.userMsgs().every((m) => !m.thread)).toBe(true);
  expect(third.text).toBe("还有标题");
  // A colleague writes in it (dropped unread, nothing logged); the person's next words bring only that.
  const said = sl.inChannel("USTEAM", "标题我改过了，见 PR 第二个 commit", { thread_ts: t }, "C0WEB");
  await new Promise((r) => setTimeout(r, 100));
  await hub.idle();
  expect(rig.userMsgs().length).toBe(3);
  sl.inChannel("UWEY", "那就合吧", { thread_ts: t }, "C0WEB");
  const fourth = await waitFor(() => rig!.userMsgs()[3]);
  expect(sl.sent("conversations.replies")).toEqual([expect.objectContaining({ channel: "C0WEB", ts: t, oldest: said })]);
  expect(fourth.thread).toEqual({ app: "slack", since: true, said: [{ who: "other", name: "Steam.yang", text: "标题我改过了，见 PR 第二个 commit" }] });
  // Caught up: the next words there read nothing again.
  sl.inChannel("UWEY", "好了吗", { thread_ts: t }, "C0WEB");
  const fifth = await waitFor(() => rig!.userMsgs()[4]);
  expect(fifth.thread).toBeUndefined();
  expect(sl.sent("conversations.replies").length).toBe(1);
});

test("D580: the thread can't be read (an app without the history scopes): said plainly, never 'nothing there'", async () => {
  rig = channelRig({ slackScopes: SCOPES.filter((x) => x !== "channels:history" && x !== "groups:history") });
  const { sl } = rig;
  await rig.linked("slack");
  const top = sl.posted("USTEAM", `<${PR}> 帮我合下`, {}, "C0WEB");
  sl.mentions("UWEY", "C0WEB", ASK, { thread_ts: top });
  const u = await waitFor(() => rig!.userMsgs()[0]);
  expect(u.thread).toEqual({ app: "slack", unread: "scope" });
  // Known from the listed scopes: Slack isn't even asked.
  expect(sl.sent("conversations.replies")).toEqual([]);
});

test("D580: no scope list, and Slack answers missing_scope: the same honest line; another refusal reads 'failed'", async () => {
  rig = channelRig();
  const { sl } = rig;
  await rig.linked("slack");
  const top = sl.posted("USTEAM", `<${PR}> 帮我合下`, {}, "C0WEB");
  sl.failNext("conversations.replies", 200, { ok: false, error: "missing_scope", needed: "channels:history" });
  sl.mentions("UWEY", "C0WEB", ASK, { thread_ts: top });
  expect((await waitFor(() => rig!.userMsgs()[0])).thread).toEqual({ app: "slack", unread: "scope" });
  // Not a refused token: Slack stays linked.
  expect(slackView().state).toBe("linked");
  const other = sl.posted("USTEAM", "另一个", {}, "C0OPS");
  sl.failNext("conversations.replies", 200, { ok: false, error: "thread_not_found" });
  sl.mentions("UWEY", "C0OPS", "看下这个", { thread_ts: other });
  expect((await waitFor(() => rig!.userMsgs()[1])).thread).toEqual({ app: "slack", unread: "failed" });
});

test("D580: a long thread comes bounded: its first message, then the newest, about 4,000 characters", async () => {
  rig = channelRig({ slackScopes: SCOPES, slackNames: { USTEAM: "Steam.yang" } });
  const { sl } = rig;
  await rig.linked("slack");
  const top = sl.posted("USTEAM", `<${PR}> 帮我 review`, {}, "C0WEB");
  for (let i = 0; i < 40; i++) sl.posted(i % 2 ? "UWEY" : "USTEAM", `第 ${i} 条 ${"字".repeat(300)}`, { thread_ts: top }, "C0WEB");
  sl.mentions("UWEY", "C0WEB", ASK, { thread_ts: top });
  const u = await waitFor(() => rig!.userMsgs()[0]);
  const said = u.thread!.said!;
  expect(said[0]).toEqual({ who: "other", name: "Steam.yang", text: `${PR} 帮我 review` });
  expect(said.at(-1)!.text).toStartWith("第 39 条");
  expect(said.length).toBeLessThanOrEqual(20);
  expect(said.map((s) => s.text).join("").length).toBeLessThanOrEqual(4_100);
  expect(u.thread!.more).toBe(41 - said.length);
  // The person's own earlier words there are marked as theirs, with no name.
  expect(said.at(-1)).toMatchObject({ who: "user" });
  expect(said.at(-1)!.name).toBeUndefined();
});

// D1033: live on hel, the person @-mentioned the partner in a channel to file an issue; the card went
// to the DM with only Open in Ducter, and the thread never showed it was asked or settled.
test("D1033: a card asked in an @-mention's turn is in that thread, with buttons even when it can't be undone; a tap or a 好 there settles it there", async () => {
  rig = channelRig({ slackScopes: SCOPES });
  const { sl, decisions } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0TIME", "帮忙建一个总 issue 来 track");
  await waitFor(() => rig!.userMsgs().length);
  const id = (rig.ask({ question: "在 Mem 仓库建总 issue 吗？", goLabel: "创建并关联", reversible: false, defaultOption: "hold" }).body as { decisionId: string }).decisionId;
  const card = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).startsWith("在 Mem 仓库建总 issue")));
  expect(card).toMatchObject({ channel: "C0TIME", thread_ts: t });
  expect(card.blocks[1].elements.map((b: { value: string }) => b.value)).toEqual([`g:${id}`, `h:${id}`]);
  await rig.hub.idle();
  const cardTs = sl.lastTs();
  // A teammate's tap in the shared thread decides nothing.
  sl.taps("UOTHER", cardTs, `g:${id}`);
  await new Promise((r) => setTimeout(r, 100));
  expect(decisions.isPending(id)).toBe(true);
  sl.taps("UWEY", cardTs, `g:${id}`);
  await waitFor(() => !decisions.isPending(id));
  const up = await waitFor(() => sl.sent("chat.update").find((m) => m.ts === cardTs));
  expect(up).toMatchObject({ channel: "C0TIME" });
  expect(String(up.text)).toContain("你说：好，创建并关联");
  // Words in the thread answer the card that thread holds, as its button would.
  const two = (rig.ask({ question: "再补建两个子项？", goLabel: "补建", reversible: false }).body as { decisionId: string }).decisionId;
  await waitFor(() => sl.sent("chat.postMessage").some((m) => String(m.text).startsWith("再补建两个子项") && m.thread_ts === t));
  await rig.hub.idle();
  sl.inChannel("UWEY", "好", { thread_ts: t }, "C0TIME");
  await waitFor(() => !decisions.isPending(two));
});

// D1076: live on hel (2026-12-18), the person @-mentioned the partner in a team channel to fix one
// bug; while that thread was the latest, an Auto's release run asked to clear a build machine's disk
// and a teammate's hand-off asked to be taken, and both cards landed in that shared thread.
test("D1076: only the task asked for in a thread asks there; another task's or an Auto's question goes to the person's own place", async () => {
  rig = channelRig({ slackScopes: SCOPES });
  const { sl, log, clock } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0FEED", "帮忙看看这个问题有没有 issue？");
  const asked = await waitFor(() => rig!.userMsgs().at(-1));
  log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId: "job_fix", text: "我先查有没有对应的 issue。", replyTo: asked.seq } });
  log.append({ stream: "channel", origin: "system", kind: "job_status", body: { jobId: "job_fix", text: "查 0.10.140 的问题", state: "running", taskId: "t_fix" } });
  await rig.hub.idle();
  // The Auto's release run asks, a minute later, while the channel thread is still the latest.
  clock.advance(60_000);
  rig.ask({ taskId: "t_release", question: "清理 haswell 闲置的编译产物吗？", goLabel: "清理", reversible: false });
  clock.advance(25_000); // past the wait for the partner's own words
  const release = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("清理 haswell")));
  expect(release.channel).not.toBe("C0FEED");
  expect(release.thread_ts).toBeUndefined();
  // The task asked for there asks there, even well after the turn.
  clock.advance(20 * 60_000);
  rig.ask({ taskId: "t_fix", question: "把复现结果发到 #14559 吗？", goLabel: "发", reversible: false });
  clock.advance(25_000);
  const fix = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("#14559")));
  expect(fix).toMatchObject({ channel: "C0FEED", thread_ts: t });
});

// D1298: live on hel (2027-01-01), a question @-mentioned in a colleague's thread went to a task that was
// already there for other work. A minute later the thread read 「还在做：{that other work}…」, then 「做完了：…」.
test("D1298: a thread hears the answer, never a line about the work; a task that was there before asks there only until it answers", async () => {
  rig = channelRig({ slackScopes: SCOPES });
  const { sl, log, clock } = rig;
  await rig.linked("slack");
  log.append({ stream: "task:t_old", origin: "partner", kind: "task_open", body: { taskId: "t_old", title: "复查安装包的签名", harness: "claude-code", machine: "here", brief: "", place: { kind: "scratch", path: "/tmp/t_old" }, residency: "hot" } } as never);
  const t = sl.mentions("UWEY", "C0FEED", "查一下 1 3 4 现在的情况");
  const asked = await waitFor(() => rig!.userMsgs().at(-1));
  log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId: "job_q", text: "我去查这三项。", replyTo: asked.seq } });
  const job = (state: "running" | "done") => log.append({ stream: "channel", origin: "partner", kind: "job_status", body: { jobId: "job_q", text: "复查安装包的签名", state, taskId: "t_old" } });
  job("running");
  await rig.later(61_000);
  // While it answers, what it needs for that is asked there.
  rig.ask({ taskId: "t_old", question: "第 3 项要看合同吗？", goLabel: "看", reversible: true });
  clock.advance(25_000);
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("第 3 项")))).toMatchObject({ channel: "C0FEED", thread_ts: t });
  job("done");
  rig.say("三项都查完了。", asked.seq);
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => m.text === "三项都查完了。"))).toMatchObject({ channel: "C0FEED", thread_ts: t });
  // Its own work asks in the person's own place again.
  rig.ask({ taskId: "t_old", question: "重新签一次安装包吗？", goLabel: "签", reversible: true });
  clock.advance(25_000);
  const own = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("重新签一次")));
  expect(own.channel).not.toBe("C0FEED");
  await rig.hub.idle();
  const there = [...sl.sent("chat.postMessage"), ...sl.sent("chat.update")].filter((m) => m.channel === "C0FEED").map((m) => String(m.text));
  expect(there.filter((x) => x.includes("签名") || x.startsWith("还在做") || x.startsWith("做完了"))).toEqual([]);
});

test("D1298: the first answer lands in the thread however late; what comes after it, late, goes to the person's own place", async () => {
  rig = channelRig({ slackScopes: SCOPES });
  const { sl } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0FEED", "把三个报价都核对一遍");
  const asked = await waitFor(() => rig!.userMsgs().at(-1));
  await rig.later(40 * 60_000);
  rig.say("核对完了，第二个多算了运费。", asked.seq);
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("多算了运费")))).toMatchObject({ channel: "C0FEED", thread_ts: t });
  rig.say("另外，月底的账单也到了。", asked.seq);
  const news = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("月底的账单")));
  expect(news.channel).not.toBe("C0FEED");
});

// D1298: live on hel, 「@colleague 会去写 PR」 in a thread the partner answers in was answered by the partner.
test("D1298: a reply in its thread that opens by naming someone else isn't for it; it reads it with the next words that are", async () => {
  rig = channelRig({ slackScopes: SCOPES });
  const { sl } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0TIME", "在吗");
  const u = await waitFor(() => rig!.userMsgs()[0]);
  rig.say("在。", u.seq);
  await waitFor(() => sl.sent("chat.postMessage").find((m) => m.text === "在。"));
  await rig.hub.idle();
  sl.inChannel("UWEY", "<@UMATE> 这个你来写吧", { thread_ts: t }, "C0TIME");
  sl.inChannel("UWEY", "那我们先看别的，<@UMATE> 也知道了", { thread_ts: t }, "C0TIME");
  await waitFor(() => rig!.userMsgs().length > 1);
  await rig.hub.idle();
  expect(rig.userMsgs().length).toBe(2);
  expect(rig.userMsgs()[1]!.text).toStartWith("那我们先看别的");
});

// D1266: the partner's own question, asked in a turn a report woke, took the latest thread for its own.
test("D1266: the partner's question from a turn nothing of theirs woke goes to their own place, never the latest thread", async () => {
  rig = channelRig({ slackScopes: SCOPES });
  const { sl } = rig;
  await rig.linked("slack");
  const t = sl.mentions("UWEY", "C0FEED", "帮忙订一下周五的会议室");
  const room = await waitFor(() => rig!.userMsgs().at(-1) && rig!.log.read({ stream: "channel", kinds: ["user_msg"], limit: 1 })[0]);
  rig.turn = [room.seq + 1_000]; // a task's report, about something else
  rig.ask({ question: "阳台的花要换大盆吗？", goLabel: "换", reversible: true });
  const pot = await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("阳台的花")));
  expect(pot.channel).not.toBe("C0FEED");
  expect(pot.thread_ts).toBeUndefined();
  rig.turn = [room.seq];
  rig.ask({ question: "订大间还是小间？", goLabel: "大间", reversible: true });
  expect(await waitFor(() => sl.sent("chat.postMessage").find((m) => String(m.text).includes("大间")))).toMatchObject({ channel: "C0FEED", thread_ts: t });
});

test("D1033: an undoable-only card gets buttons only in the person's own turn; the special kinds stay in Ducter", async () => {
  const { cardPolicy } = await import("../src/channels/hub.ts");
  const d = { decisionId: "d1", question: "q", goLabel: "go", defaultOption: "hold", reversible: false } as const;
  expect(cardPolicy(d)).toBe("open");
  expect(cardPolicy(d, { turn: true })).toBe("buttons");
  expect(cardPolicy({ ...d, phone: true } as never, { turn: true })).toBe("open");
  expect(cardPolicy({ ...d, pay: true } as never, { turn: true })).toBe("never");
});
