// The default partner registers its tools on the shared hub, so another partner used to be listed
// the ones it has no port for (app, made_find, task_find…) and its call ran in the default's
// session: refused as "not asked in this turn" while the default was idle, and done as the
// default's while it was answering. A partner is listed, and may call, only what it can do itself.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCore } from "../../core/src/core.ts";
import { logUserMessage } from "../../core/src/reply.ts";
import { createPartner } from "../src/partner.ts";
import { fakeRunner, type Script } from "./fakes.ts";

const DEFAULTS_OWN = ["made_find", "own_session_continue", "own_session_find", "rule_remove", "setting_change", "task_find", "task_fork"];
const APP = { name: "Reading list", html: "<h1>Reading list</h1>" };

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function home(script: Script) {
  const dir = mkdtempSync(join(tmpdir(), "ducter-tool-owner-"));
  const core = startCore({ dataDir: dir, port: 0, push: false, platform: "darwin", partners: true, deviceProbes: { harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }] as never } });
  stops.push(() => rmSync(dir, { recursive: true, force: true }), () => core.stop());
  core.partners.add({ name: "小家" });
  const opts = { prewarm: false, spine: false, persistState: false, onError: () => {} } as const;
  const main = createPartner(core as never, fakeRunner(script).runner, opts);
  core.setPartner(main);
  const other = createPartner(core.partnerView("p2"), fakeRunner(async (_i, s) => s.end()).runner, { ...opts, dir: join(dir, "partners", "p2"), bridge: null });
  stops.push(() => main.close(), () => other.close());
  const asOther = (tool: string, args: object) => core.mcp.call({ role: "partner", persona: "p2" }, tool, args) as Promise<{ ok: boolean; error?: string }>;
  return { core, main, asOther };
}

test("another partner isn't listed the default's own tools; the default still is, and each keeps the ones it has itself", () => {
  const { core } = home(async (_i, s) => s.end());
  const listed = core.mcp.listed({ role: "partner" });
  const others = core.mcp.listed({ role: "partner", persona: "p2" });
  expect(listed.filter((n) => !others.includes(n)).sort()).toEqual(DEFAULTS_OWN);
  // Its own registrations and core's shared tools are still there.
  for (const n of ["task_open", "keep_make", "ask", "log_search", "wait_for"]) expect(others).toContain(n);
});

test("a call that comes anyway is refused for what it is, never as the user not having asked", async () => {
  const { asOther } = home(async (_i, s) => s.end());
  for (const [tool, args] of [["made_find", { words: "pdf" }], ["task_find", { words: "pdf" }]] as const) {
    const r = await asOther(tool, args);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("another partner's tool");
    expect(r.error).not.toContain("Only when the user asks");
  }
});

test("while the default is answering, another partner's call never runs as the default's", async () => {
  let r: { ok: boolean; error?: string } | undefined;
  const h = home(async (_i, s) => {
    r = await h.asOther("made_find", { words: "pdf" });
    s.say("on it.");
    s.end();
  });
  logUserMessage(h.core.log, h.core.decisions, { text: "ship the release" });
  for (let i = 0; i < 200 && !r; i++) await Bun.sleep(10);
  await h.main.idle();
  expect(r).toBeDefined();
  expect(r!.ok).toBe(false);
});

test("D1032 (#739): another partner is listed the app tool, and its apps are its own on the home's one shelf", () => {
  const { core } = home(async (_i, s) => s.end());
  expect(core.mcp.listed({ role: "partner", persona: "p2" })).toContain("app");
  const apps = (core as unknown as { apps: { make(p: string, a: object): { ok: boolean }; list(p: string): { name: string }[]; all(): { persona: string }[] } }).apps;
  expect(apps.make("p2", APP).ok).toBe(true);
  expect(apps.list("p2").map((m) => m.name)).toEqual(["Reading list"]);
  expect(apps.list("default")).toEqual([]);
  expect(apps.all().map((m) => m.persona)).toEqual(["p2"]);
});

// D1266: a second partner reads its own messages apart, while the default is in the middle of a turn of its own.
test("two messages to a second partner: each task has its own words and its row under them, in that partner's conversation", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-owner-"));
  const core = startCore({ dataDir: dir, port: 0, push: false, platform: "darwin", partners: true, deviceProbes: { harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }] as never } });
  stops.push(() => rmSync(dir, { recursive: true, force: true }), () => core.stop());
  core.partners.add({ name: "小家" });
  const opts = { prewarm: false, spine: false, persistState: false, onError: () => {} } as const;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const main = createPartner(core as never, fakeRunner(async (_i, s) => (await gate, s.say("在。"), s.end())).runner, opts);
  core.setPartner(main);
  const DENTIST = "周六的牙医帮我约上午";
  const SHOES = "给孩子买双 31 码的雨鞋";
  const got: { ok: boolean }[] = [];
  const call = (tool: string, args: object) => core.mcp.call({ role: "partner", persona: "p2" }, tool, args) as Promise<{ ok: boolean }>;
  const fr = fakeRunner(async (i, s) => {
    const of = (words: string) => new RegExp(`\\[([A-Z])\\] \\[user\\] ${words}`).exec(i)?.[1];
    const [a, b] = [of(DENTIST), of(SHOES)];
    if (a && b) {
      s.say(`[[${a}]] 牙医我去约。\n\n[[${b}]] 雨鞋我去找。`);
      got.push(await call("task_open", { for: [a], title: "约牙医", place: { kind: "none" }, asks: [] }));
      got.push(await call("task_open", { for: [b], title: "买雨鞋", place: { kind: "none" }, asks: [] }));
    } else s.say("在。");
    s.end();
  });
  const other = createPartner(core.partnerView("p2"), fr.runner, { ...opts, dir: join(dir, "partners", "p2"), bridge: null });
  stops.push(() => main.close(), () => other.close());
  const say = (stream: string, text: string) => core.log.append({ stream, origin: "user", kind: "user_msg", body: { text }, ...(stream === "channel" ? {} : { persona: "p2" }) } as never);
  main.onTrigger(say("channel", "发版吧"));
  const seqs = ["在吗", DENTIST, SHOES].map((t) => ((e) => (other.onTrigger(e as never), (e as { seq: number }).seq))(say("channel:p2", t)));
  await other.idle();
  release();
  await main.idle();
  expect(got.map((g) => g.ok)).toEqual([true, true]);
  expect(fr.opened.map((o) => [o.title, o.brief.includes(DENTIST), o.brief.includes(SHOES), o.brief.includes("发版")])).toEqual([["约牙医", true, false, false], ["买雨鞋", false, true, false]]);
  expect(fr.opened.map((o) => (o.goalFrom as { said?: number[] }).said)).toEqual([[seqs[1]!], [seqs[2]!]]);
  const lines = (stream: string) => core.log.read({ stream, kinds: ["ai_msg", "ack"], limit: 50 }).map((e) => e.body as { text: string; replyTo?: number });
  expect(lines("channel:p2").map((m) => [m.text, m.replyTo])).toEqual(expect.arrayContaining([["牙医我去约。", seqs[1]!], ["雨鞋我去找。", seqs[2]!]]));
  expect(lines("channel").some((m) => /牙医|雨鞋/.test(m.text))).toBe(false);
});
