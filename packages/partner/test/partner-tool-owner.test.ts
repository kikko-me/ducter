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
