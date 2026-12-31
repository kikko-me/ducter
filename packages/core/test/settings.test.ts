// The partner's settings over the client socket (D71): one frame for the Partner page and the
// phone's Settings sheet, persisted where each setting already lived, pushed to every subscriber.
import { afterEach, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ServerFrame } from "@ducter/protocol";
import { WINDOW_DEFAULTS } from "@ducter/protocol/src/harness-facts.ts";
import { startCore, type Core } from "../src/core.ts";
import { openPushStore } from "../src/push.ts";
import { talkLang } from "../src/lang.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function boot(dir?: string): { core: Core; dir: string } {
  const t = tempDir();
  const d = dir ?? t.dir;
  const core = startCore({ dataDir: d, port: 0, batchMs: 5, deviceProbes: { cua: async () => null, harnesses: async () => [], kind: async () => "laptop" } });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  return { core, dir: d };
}

async function client(url: string) {
  const frames: ServerFrame[] = [];
  const ws = new WebSocket(url);
  ws.onmessage = (m) => frames.push(JSON.parse(String(m.data)));
  await new Promise<void>((res, rej) => ((ws.onopen = () => res()), (ws.onerror = rej)));
  stops.push(() => ws.close());
  ws.send(JSON.stringify({ t: "hello" }));
  const until = async <T extends ServerFrame>(pred: (f: ServerFrame) => boolean, after = 0): Promise<T> => {
    for (let i = 0; i < 300; i++) {
      const hit = frames.slice(after).find(pred);
      if (hit) return hit as T;
      await Bun.sleep(10);
    }
    throw new Error(`timeout; got ${frames.map((f) => f.t)}`);
  };
  await until((f) => f.t === "on_hand");
  return { send: (f: object) => ws.send(JSON.stringify(f)), until, frames };
}

type SettingsFrame = Extract<ServerFrame, { t: "settings" }>;

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

test("defaults: follow the user, remember, notifications on, quiet 23:00–08:00 (D59), 30 minutes, Claude Code", async () => {
  const { core } = boot();
  const c = await client(core.url);
  c.send({ t: "settings" });
  const f = await c.until<SettingsFrame>((x) => x.t === "settings");
  expect(f.settings).toEqual({ name: "Ducter", language: "auto", memory: true, notify: true, quiet: { start: "23:00", end: "08:00", tz: zone() }, defaultAfterMin: 30, brain: { harness: "claude-code", model: "opus" }, windows: { ...WINDOW_DEFAULTS, partner: { ...WINDOW_DEFAULTS.partner, recutAuto: true } }, autoUpdate: false, memFiles: true, handedGo: true, met: [], proactive: "useful", proactiveBy: "default", proactiveBudget: 4_000_000, peers: { reach: "own", trusted: [], muted: [] }, languages: { tags: [], by: "inferred" } });
  expect(f.mem.state).toBe("missing"); // nothing has answered from Mem yet
  expect(f.mem.noted).toEqual([]);
});

// D918: 做好的文件也存进 Nowledge Mem is on by default; the person's own answer is kept either way.
test("keeping files in Nowledge Mem: on by default, off when turned off, and the person's answer remembered", async () => {
  const { core } = boot();
  expect(core.settings.get().memFiles).toBe(true);
  expect(core.settings.memFilesChosen()).toBe(false);
  core.settings.set({ memFiles: false });
  expect(core.settings.get().memFiles).toBeUndefined();
  expect(core.settings.memFilesChosen()).toBe(true);
  core.settings.set({ memFiles: true });
  expect(core.settings.get().memFiles).toBe(true);
  expect(core.settings.memFilesChosen()).toBe(true);
  core.settings.set({ memFiles: false });
  expect(core.settings.get().memFiles).toBeUndefined();
});

test("a change goes to every subscriber and persists where each setting lives", async () => {
  const { core, dir } = boot();
  const a = await client(core.url);
  const b = await client(core.url);
  a.send({ t: "settings" });
  b.send({ t: "settings" });
  await a.until((x) => x.t === "settings");
  const n = b.frames.length;
  await b.until((x) => x.t === "settings");
  a.send({ t: "settings_set", patch: { name: "  小鸭\n ", language: "zh", quiet: { start: "22:30", end: "07:00", tz: "Asia/Shanghai" }, defaultAfterMin: 60, notify: false } });
  const f = await b.until<SettingsFrame>((x) => x.t === "settings" && (x as SettingsFrame).settings.name === "小鸭", n);
  expect(f.settings).toMatchObject({ name: "小鸭", language: "zh", notify: false, defaultAfterMin: 60, quiet: { start: "22:30", end: "07:00", tz: "Asia/Shanghai" } });
  expect(core.persona.name).toBe("小鸭");
  expect(JSON.parse(readFileSync(join(dir, "persona.json"), "utf8")).name).toBe("小鸭");
  expect(JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"))).toMatchObject({ language: "zh", defaultAfterMin: 60 });
  expect(core.push.settings()).toMatchObject({ off: true, quiet: { start: "22:30" } });
  // A decision asked now waits the chosen hour.
  expect(core.settings.defaultAfterMs()).toBe(60 * 60_000);
});

test("D451: first-time lines met on one device are met on every device, kept across restarts", async () => {
  const { core, dir } = boot();
  const a = await client(core.url);
  const b = await client(core.url);
  a.send({ t: "settings" });
  b.send({ t: "settings" });
  await a.until((x) => x.t === "settings");
  const n = b.frames.length;
  await b.until((x) => x.t === "settings");
  a.send({ t: "settings_set", patch: { met: ["loop", "nonsense"] } });
  const f = await b.until<SettingsFrame>((x) => x.t === "settings" && !!(x as SettingsFrame).settings.met?.length, n);
  expect(f.settings.met).toEqual(["loop"]);
  // Added, never removed by a patch; the order is the list's.
  expect(core.settings.set({ met: ["look"] })).toEqual(["met"]);
  expect(core.settings.set({ met: ["loop"] })).toEqual([]);
  expect(core.settings.get().met).toEqual(["loop", "look"]);
  expect(JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")).met).toEqual(["loop", "look"]);
  // An empty list starts them over.
  expect(core.settings.set({ met: [] })).toEqual(["met"]);
  expect(core.settings.get().met).toEqual([]);
});

test("invalid values are ignored", async () => {
  const { core } = boot();
  expect(core.settings.set({ defaultAfterMin: 7, language: "xx-invalid!!", quiet: { start: "25:00", end: "08:00", tz: "UTC" }, name: "   " })).toEqual([]);
  expect(core.settings.get()).toMatchObject({ name: "Ducter", language: "auto", defaultAfterMin: 30, quiet: { start: "23:00", end: "08:00" } });
});

test("D292: the partner can talk in any language, kept as its canonical tag", async () => {
  const { core } = boot();
  expect(core.settings.set({ language: "ko" })).toEqual(["language"]);
  expect(core.settings.get().language).toBe("ko");
  expect(core.settings.set({ language: "zh-TW" })).toEqual(["language"]);
  expect(core.settings.get().language).toBe("zh-Hant");
  expect(core.settings.set({ language: "zh_hant" })).toEqual([]); // the same language, nothing changed
  expect(core.settings.set({ language: "xx-invalid!!" })).toEqual([]);
  expect(core.settings.set({ language: 42 as any })).toEqual([]);
  expect(core.settings.get().language).toBe("zh-Hant");
  expect(core.settings.set({ language: "auto" })).toEqual(["language"]);
  expect(core.settings.get().language).toBe("auto");
});

test("issue #340: your languages, inferred from the interface and what you write, set by you, kept as tags", async () => {
  const { core, dir } = boot();
  const c = await client(core.url);
  c.send({ t: "hello", locale: "en-US" });
  const said = (text: string) => core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } });
  said("voce esta");
  said("Não, você pode fazer isso depois, obrigado");
  said("pode mesclar");
  for (let i = 0; i < 100 && !core.settings.get().languages?.tags.includes("en"); i++) await Bun.sleep(10);
  // Short unaccented lines say nothing; the clear one says Portuguese; the interface says English.
  expect(core.settings.get().languages).toEqual({ tags: ["pt", "en"], by: "inferred", heard: ["pt"] });
  // The conversation reads the short lines as Portuguese, never Spanish.
  expect(talkLang(core.settings, core.log)).toBe("pt");
  // Set by the person: canonical tags, junk dropped, kept across a restart.
  expect(core.settings.set({ languages: ["pt_br", "EN", "xx-invalid!!", "en"] })).toEqual(["languages"]);
  expect(core.settings.get().languages).toEqual({ tags: ["pt-BR", "en"], by: "chosen" });
  expect(JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")).languages).toEqual(["pt-BR", "en"]);
  expect(core.settings.set({ languages: ["pt-BR", "en"] })).toEqual([]);
  said("voce esta");
  expect(talkLang(core.settings, core.log)).toBe("pt-BR");
  // An empty list goes back to inferring them.
  expect(core.settings.set({ languages: [] })).toEqual(["languages"]);
  expect(core.settings.get().languages?.by).toBe("inferred");
});

test("D59: quiet hours default on; the user's off is kept, through a restart and a later phone's subscribe", async () => {
  const { core, dir } = boot();
  expect(core.push.settings()).toMatchObject({ quiet: { start: "23:00", end: "08:00", tz: zone() }, quietDefault: true });
  // The first phone's zone replaces the default.
  const phone = { start: "23:00", end: "08:00", tz: "Asia/Shanghai" };
  expect(core.push.settings().quietDefault).toBe(true);
  core.push.setSettings({ quiet: phone });
  expect(core.push.settings()).toEqual({ quiet: phone, done: false });
  // Off, then a phone subscribes with its quiet hours: still off, and still off after a restart.
  expect(core.settings.set({ quiet: null })).toEqual(["quiet"]);
  expect(core.settings.get().quiet).toBeNull();
  expect(core.push.settings()).toMatchObject({ quiet: null, quietOff: true });
  expect(core.push.settings().quietDefault).toBeUndefined();
  expect(openPushStore(dir).settings()).toMatchObject({ quiet: null, quietOff: true });
  // Turning them on again clears the off.
  core.settings.set({ quiet: { start: "22:00", end: "07:00", tz: "UTC" } });
  expect(core.push.settings().quietOff).toBeUndefined();
});

test("forget: Mem forgets it when it has the id, otherwise it is only hidden here", async () => {
  const { core, dir } = boot();
  const forgotten: string[] = [];
  core.settings.setForgetter(async (id) => (forgotten.push(id), { ok: true }));
  const withId = core.log.append({ stream: "channel", origin: "partner", kind: "memory_noted", body: { title: "测试统一用假时钟", memoryId: "m_123" } });
  const noId = core.log.append({ stream: "channel", origin: "partner", kind: "memory_noted", body: { title: "Prefers short replies" } });
  const c = await client(core.url);
  c.send({ t: "settings" });
  const f0 = await c.until<SettingsFrame>((x) => x.t === "settings");
  expect(f0.mem.state).toBe("connected");
  expect(f0.mem.noted.map((x) => x.title)).toEqual(["Prefers short replies", "测试统一用假时钟"]);

  let n = c.frames.length;
  c.send({ t: "memory_forget", seq: withId.seq });
  const f1 = await c.until<SettingsFrame>((x) => x.t === "settings" && !!(x as SettingsFrame).forgot, n);
  expect(f1.forgot).toEqual({ seq: withId.seq, how: "mem" });
  expect(forgotten).toEqual(["m_123"]);
  expect(f1.mem.noted.map((x) => x.seq)).toEqual([noId.seq]);

  n = c.frames.length;
  c.send({ t: "memory_forget", seq: noId.seq });
  const f2 = await c.until<SettingsFrame>((x) => x.t === "settings" && (x as SettingsFrame).forgot?.seq === noId.seq, n);
  expect(f2.forgot!.how).toBe("hidden");
  expect(f2.mem.noted).toEqual([]);
  expect(existsSync(join(dir, "settings.json"))).toBe(true);
});

test("D85: the brain is a setting, partner-capable harnesses only; task accounts switch on and off", () => {
  const { core } = boot();
  expect(core.settings.set({ brain: { harness: "codex", model: "gpt-6-luna" } })).toEqual(["brain"]);
  expect(core.settings.get().brain).toEqual({ harness: "codex", model: "gpt-6-luna" });
  expect(core.settings.set({ brain: { harness: "codex", model: "gpt-6-luna" } })).toEqual([]);
  // D177: pi and DeepSeek Harness may be the partner too, once each passed the eval; unknown ids are ignored.
  expect(core.settings.set({ brain: { harness: "deepseek-harness", model: "deepseek-official/deepseek-flash" } })).toEqual(["brain"]);
  expect(core.settings.set({ brain: { harness: "pi" } })).toEqual(["brain"]);
  expect(core.settings.set({ brain: { harness: "nope" as any } })).toEqual([]);
  expect(core.settings.set({ brain: { harness: "claude-code" } })).toEqual(["brain"]);
  expect(core.settings.get().brain).toEqual({ harness: "claude-code" });
  expect(core.settings.set({ taskAccounts: { codex: { enabled: false } } })).toEqual(["taskAccounts"]);
  expect(core.settings.set({ taskAccounts: { codex: { enabled: false }, nope: { enabled: true } } as any })).toEqual([]);
  expect(core.settings.get().taskAccounts).toEqual({ codex: { enabled: false } });
});

test("D1218: a home with no other computer: its card's switch is the whole switch, as before", () => {
  const { core } = boot();
  expect(core.settings.set({ taskAccounts: { codex: { on: { local: false } } } })).toEqual(["taskAccounts"]);
  expect(core.settings.get().taskAccounts).toEqual({ codex: { enabled: false } });
  expect(core.settings.set({ taskAccounts: { codex: { on: { local: true } } } })).toEqual(["taskAccounts"]);
  expect(core.settings.get().taskAccounts).toEqual({ codex: { enabled: true } });
});

test("memory off: the view says off", async () => {
  const { core } = boot();
  core.settings.set({ memory: false });
  const v = await core.settings.view();
  expect(v.settings.memory).toBe(false);
  expect(v.mem.state).toBe("off");
});
