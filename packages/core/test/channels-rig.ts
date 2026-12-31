// D276: a hub on a real Log and real decisions, its adapters against the fake servers.
import { expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { channelOf, type Bodies, type ChannelKind } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { createDecisions } from "../src/decisions.ts";
import { openLog } from "../src/log.ts";
import { createMediaStore } from "../src/media.ts";
import { createRegistry } from "../src/registry.ts";
import { createChannels, createDingtalk, createFeishu, createSlack, createTelegram, createWechat, createWecom, type Channels } from "../src/channels/index.ts";
import type { Quiet } from "../src/push.ts";
import { fakeDingtalk } from "./fake-dingtalk.ts";
import { fakeWecom } from "./fake-wecom.ts";
import { fakeFeishu } from "./fake-feishu.ts";
import { fakeSlack } from "./fake-slack.ts";
import { fakeTelegram } from "./fake-telegram.ts";
import { fakeWechat } from "./fake-wechat.ts";
import { until } from "../../../scripts/test/wait.ts";
import { tempDir } from "./helpers.ts";

export const PERSON = 4242; // the person's Telegram id (and private chat id)
export const STRANGER = 9999;

export const waitFor = <T>(fn: () => T | undefined | false | null, ms?: number): Promise<T> => until("what the chat app or the Log should show", fn, ms);


export function channelRig(o: { quiet?: Quiet | null; openUrl?: string; zh?: boolean; lang?: string; /** D516: the home's partners, the default first. */ partners?: { id: string; name: string }[]; /** D531: each partner's look (Slack's per-message face). */ looks?: Record<string, string>; slackScopes?: string[]; /** D933: Slack enforces slackScopes but never lists them. */ slackHideScopes?: boolean; /** D580: Slack display names by user id. */ slackNames?: Record<string, string>; /** D1019: Slack user ids that are bot users. */ slackBots?: string[]; /** D856: Slack channel names by id. */ slackChannels?: Record<string, string>; /** D893: the channels conversations.list answers. */ slackList?: { id: string; name: string; private?: boolean; member?: boolean }[]; /** D884: Feishu group names by chat_id, and its downloadable files by key. */ feishuChats?: Record<string, string>; feishuFiles?: Record<string, Uint8Array>; /** D1022: the DM read. */ route?: import("../src/route-read.ts").RouteRead } = {}) {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-11-16T04:00:00Z")); // 12:00 in Shanghai
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const decisions = createDecisions({ log, tasks, clock });
  const media = createMediaStore(t.dir);
  const tg = fakeTelegram();
  const sl = fakeSlack({ ...(o.slackScopes ? { scopes: o.slackScopes } : {}), ...(o.slackNames ? { names: o.slackNames } : {}), ...(o.slackBots ? { bots: o.slackBots } : {}), ...(o.slackChannels ? { channels: o.slackChannels } : {}), ...(o.slackList ? { list: o.slackList } : {}), ...(o.slackHideScopes ? { hideScopes: true } : {}) });
  const wx = fakeWechat();
  const fs = fakeFeishu({ ...(o.feishuChats ? { chats: o.feishuChats } : {}), ...(o.feishuFiles ? { files: o.feishuFiles } : {}) });
  const dt = fakeDingtalk();
  const wc = fakeWecom();
  const sleeps: number[] = [];
  let quiet: Quiet | null = o.quiet ?? null;
  let off = false;
  const make = (dataDir: string): Channels =>
    createChannels({
      dataDir,
      log,
      decisions,
      media,
      clock,
      quiet: () => quiet,
      notifyOff: () => off,
      lang: () => o.lang ?? (o.zh === false ? "en" : "zh"),
      personaName: () => "Ducter",
      // The partner answers the newest message, unless the test says what woke its turn.
      turn: (p) => rig.turn ?? log.read({ stream: channelOf(p), kinds: ["user_msg"], limit: 1 }).map((e) => e.seq),
      ...(o.partners ? { partners: () => o.partners! } : {}),
      ...(o.route ? { route: o.route } : {}),
      ...(o.looks ? { face: (id: string) => ({ name: o.partners?.find((p) => p.id === id)?.name ?? "Ducter", look: o.looks![id] ?? "sand" }) } : {}),
      ...(o.openUrl ? { openUrl: () => o.openUrl } : {}),
      sleep: async (ms) => void sleeps.push(ms),
      gapMs: 0,
      wechat: { api: wx.api, pollGapMs: 5 },
      feishu: { base: fs.origin, backoffMs: 20, pingMs: 30 },
      dingtalk: { base: dt.origin, backoffMs: 20 },
      wecom: { url: wc.url, backoffMs: 20, pingMs: 30 },
      make: (kind, rec, store) =>
        kind === "telegram"
          ? createTelegram({ token: rec.token, api: tg.api, pollSeconds: 1, backoffMs: 20, offset: () => store.get("telegram")?.offset, setOffset: (n) => store.patch("telegram", { offset: n }) })
          : kind === "feishu"
            ? createFeishu({ appId: rec.appId ?? "", appSecret: rec.token, domain: rec.domain ?? "feishu", base: fs.origin, backoffMs: 20, pingMs: 30 })
            : kind === "dingtalk"
              ? createDingtalk({ clientId: rec.appId ?? "", clientSecret: rec.token, robotCode: rec.robotCode, onRobotCode: (code) => store.patch("dingtalk", { robotCode: code }), base: dt.origin, backoffMs: 20 })
              : kind === "wecom"
                ? createWecom({ botId: rec.appId ?? "", secret: rec.token, url: wc.url, backoffMs: 20, pingMs: 30 })
                : kind === "wechat"
                ? createWechat({ token: rec.token, api: wx.api, ...(rec.base ? { base: rec.base } : {}), cdn: `${wx.api}/cdn`, botId: rec.bot?.id ?? "", chatId: rec.linked?.chat ?? "", pollMs: 400, backoffMs: 20, state: () => ({ ...(store.get("wechat")?.ctx ? { ctx: store.get("wechat")!.ctx } : {}), ...(store.get("wechat")?.contexts ? { contexts: store.get("wechat")!.contexts } : {}), ...(store.get("wechat")?.buf ? { buf: store.get("wechat")!.buf } : {}) }), save: (p) => store.patch("wechat", p) })
                : createSlack({ botToken: rec.token, appToken: rec.appToken ?? "", api: sl.api, backoffMs: 20 }),
    });
  const hub = make(t.dir);
  /** What the hub wrote down about a chat app. The app shows a message before the hub has noted that it was
   *  sent, so the hub finishes first; the same goes for a restart, which reads this file. */
  const saved = async (kind: ChannelKind) => (await rig.hub.idle(), JSON.parse(readFileSync(join(t.dir, "channels.json"), "utf8"))[kind]);
  const restart = async (set?: (hub: Channels) => void) => {
    await rig.hub.idle();
    rig.hub.stop();
    rig.hub = make(t.dir);
    set?.(rig.hub);
    await rig.hub.start();
  };
  /** Time passes after what was just said: the hub notes when it sent something once the app has shown it. */
  const later = async (ms: number) => (await rig.hub.idle(), clock.advance(ms));
  const rig = {
    turn: undefined as number[] | undefined,
    saved,
    restart,
    later,
    dir: t.dir,
    clock,
    log,
    tasks,
    decisions,
    media,
    tg,
    sl,
    wx,
    fs,
    dt,
    wc,
    hub,
    sleeps,
    make,
    setQuiet: (q: Quiet | null) => void (quiet = q),
    setOff: (v: boolean) => void (off = v),
    /** Connects and links a chat app the way the person does it. */
    async linked(kind: ChannelKind) {
      if (kind === "wechat") {
        expect(await hub.connect("wechat", {})).toMatchObject({ ok: true });
        wx.confirm();
        await waitFor(() => hub.view().find((v) => v.kind === "wechat")?.state === "linked");
        return;
      }
      if (kind === "telegram") {
        expect(await hub.connect("telegram", { token: tg.token })).toMatchObject({ ok: true });
        const c = hub.code("telegram");
        if (!c.ok) throw new Error("no code");
        tg.says(PERSON, `/start ${c.link!.split("start=")[1]}`);
      } else if (kind === "feishu") {
        expect(await hub.connect("feishu", { appId: fs.appId, appSecret: fs.appSecret })).toMatchObject({ ok: true });
        await waitFor(() => fs.connected());
        const c = hub.code("feishu");
        if (!c.ok) throw new Error("no code");
        fs.says("ou_wey", c.code);
      } else if (kind === "dingtalk") {
        expect(await hub.connect("dingtalk", { appId: dt.clientId, appSecret: dt.clientSecret })).toMatchObject({ ok: true });
        await waitFor(() => dt.connected());
        const c = hub.code("dingtalk");
        if (!c.ok) throw new Error("no code");
        dt.says("st_wey", c.code);
      } else if (kind === "wecom") {
        expect(await hub.connect("wecom", { appId: wc.botId, appSecret: wc.secret })).toMatchObject({ ok: true });
        await waitFor(() => wc.connected());
        const c = hub.code("wecom");
        if (!c.ok) throw new Error("no code");
        wc.says("u_wey", c.code);
      } else {
        expect(await hub.connect("slack", { botToken: sl.botToken, appToken: sl.appToken })).toMatchObject({ ok: true });
        await waitFor(() => sl.connected());
        const c = hub.code("slack");
        if (!c.ok) throw new Error("no code");
        sl.says("UWEY", c.code);
      }
      await waitFor(() => hub.view().find((v) => v.kind === kind)?.state === "linked");
      await hub.idle();
    },
    userMsgs: () => log.read({ stream: "channel", kinds: ["user_msg"], limit: 100 }).map((e) => ({ seq: e.seq, ...(e.body as Bodies["user_msg"]) })),
    ask(d: Partial<Bodies["decision"]> = {}) {
      const body: Bodies["decision"] = { decisionId: `d_${Math.random().toString(36).slice(2, 10)}`, question: "要把它合进 main 吗？", goLabel: "合进去", defaultOption: "go", reversible: true, defaultAt: new Date(clock.now() + 10 * 60_000).toISOString(), ...d };
      return log.append({ stream: "channel", origin: "partner", kind: "decision", body });
    },
    say(text: string, replyTo?: number, extra: Partial<Bodies["ai_msg"]> = {}) {
      return log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text, ...(replyTo !== undefined ? { replyTo } : {}), ...extra } });
    },
    stop() {
      rig.hub.stop();
      tg.stop();
      sl.stop();
      wx.stop();
      fs.stop();
      dt.stop();
      wc.stop();
      log.close();
      t.cleanup();
    },
  };
  return rig;
}
