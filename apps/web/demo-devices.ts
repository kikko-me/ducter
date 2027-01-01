// A demo core for the phone's 你的设备 / Your devices pictures (D148, D156, D161): home-server is the home
// (a server: Claude Code, Codex signed out, Ducter's own browser), a MacBook does tasks for it
// (Claude Code on a version Ducter hasn't checked, Codex installed with Homebrew, pi; two tasks
// under way, the app and the command line on it), and a phone. Real core and real web client;
// the release feed, the registry and the installs are fakes (no network, nothing installed).
//   DUCTER_PORT=7798 DUCTER_DATA_DIR=$(mktemp -d) bun apps/web/demo-devices.ts
// Then POST /step?phase=downloading (or verifying, waiting, restarting, done, failed) on DEMO_CTL_PORT,
// or /agent?phase=waiting (updating, checking, done, failed) for Codex's own update on home-server.
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";

const feed = async () => new Response(JSON.stringify({ tag_name: "v0.0.8", body: "- Every device card is a character sheet\n- Coins pop when an update lands" }));
const registry = async (u: string) =>
  u.includes("@openai/codex") ? new Response('{"version":"0.168.0"}') : u.includes("claude-code-releases") ? new Response("2.1.322") : new Response("", { status: 404 });
// D630: Cursor's card states for shots: install, signin, node-old, ready.
const cursorState = process.env.DEMO_CURSOR;
// D637 (D625): Dim now runs. DEMO_DIM=install is the row before `dima` is on PATH (its own
// npm line, no button Ducter can press); DEMO_DIM=ready is the row once it is there.
const dimState = process.env.DEMO_DIM;
const dimRow: { harness: string; installed: boolean; loggedIn: boolean; version?: string; how?: string } | undefined =
  dimState === "ready" ? { harness: "dim", installed: true, loggedIn: true, version: "0.1.0-alpha.29", how: "npm" } : dimState ? { harness: "dim", installed: false, loggedIn: false } : undefined;
const cursorRow = cursorState
  ? [{ harness: "cursor", installed: cursorState !== "install", loggedIn: cursorState === "ready", version: "1.5.3", how: "ducter", ...(cursorState === "signin" ? { login: { state: "waiting", url: "https://cursor.com/login?challenge=abc" } } : {}), ...(cursorState === "node-old" ? { trouble: { kind: "node_old", need: "22.13.0", have: "20.11.0" } } : {}) }]
  : [];
// D1299: Grok Build's card states: missing, old, cursor (Cursor's older command line), signedout, signin, ready;
// sdk (the older Cursor SDK, on a computer that has it).
const grokState = process.env.DEMO_GROK;
const grokRow = !grokState
  ? []
  : grokState === "sdk"
    ? [{ harness: "cursor", installed: false, loggedIn: false, version: "1.4.1", installable: true, trouble: { kind: "too_old" as const, need: "1.5.3" } }, { harness: "grok", installed: false, loggedIn: false }]
    : [
        grokState === "missing"
          ? { harness: "grok", installed: false, loggedIn: false }
          : grokState === "old" || grokState === "cursor"
            ? { harness: "grok", installed: false, loggedIn: false, version: grokState === "old" ? "1.0.106" : "2026.03.20", installable: true, trouble: { kind: "too_old" as const, need: "2.0.5", ...(grokState === "cursor" ? { from: "cursor" as const } : {}) } }
            : { harness: "grok", installed: true, loggedIn: grokState === "ready", version: "2.0.21", how: "unknown", ...(grokState === "signin" ? { login: { state: "waiting", url: "https://accounts.x.ai/oauth2/device?user_code=K7QM-4XPA", code: "K7QM-4XPA", until: Date.now() + 14 * 60_000 } } : {}) },
      ];
// Issue #368: DeepSeek Harness installed on home-server but not answering, for shots. DEMO_DSH=node
// (its Node older than it needs), error (its own first line), silent (it said nothing); before (the
// row as it read before: back to 安装 / Install, without a word).
const dshState = process.env.DEMO_DSH;
const dshRow = dshState
  ? [
      {
        harness: "deepseek-harness",
        installed: false,
        loggedIn: false,
        installable: true,
        ...(dshState === "before" ? {} : { setup: { phase: "failed", reason: "no_answer", ...(dshState === "node" ? { node: { have: "20.19.2", need: "24.9.0" } } : dshState === "error" ? { detail: "SyntaxError: Unexpected identifier 'assert'" } : {}) } }),
      },
    ]
  : [];
// D692 (issue #278): 装 cua-driver's card states. DEMO_CUA=install (the first state: the
// button), ask (the Go), running, failed, done, canceled. The home is a Mac then, and the installer
// never runs: a scripted stand-in answers.
let cuaState: string | undefined = process.env.DEMO_CUA;
const cuaSetup =
  cuaState === undefined
    ? undefined
    : {
        view: () =>
          cuaState === undefined || cuaState === "install" || cuaState === "ask"
            ? undefined
            : ({
                state: cuaState,
                ...(cuaState === "running" ? { seconds: 7 } : {}),
                ...(cuaState === "failed" ? { detail: "curl: (6) Could not resolve host: cua.ai" } : {}),
                ...(cuaState === "done" ? { version: "0.44.0" } : {}),
              } as any),
        install: () => {
          cuaState = "running";
          core.devicesView.changed();
        },
        cancel: () => {
          cuaState = "canceled";
          core.devicesView.changed();
        },
        stop() {},
      };
const core = startCore({ ooSource: noOo,
  persona: { id: "default", name: "Ducter", identity: "" },
  hostname: "127.0.0.1",
  ...(cuaSetup ? { cuaSetup } : {}),
  // D237: with DEMO_PHONE, home-server is the Linux server it is (no 用电脑, no 用手机 of its own).
  ...(process.env.DEMO_PHONE ? { platform: "linux" as const } : {}),
  deviceProbes: {
    cua: async () => (cuaState === undefined ? { missing: "no" } : { missing: "cua-driver is not installed" }),
    native: async () => undefined,
    harnesses: async () => [
      { harness: "claude-code", installed: true, loggedIn: true, version: "2.1.319", how: "installer" },
      { harness: "codex", installed: true, loggedIn: false, version: "0.167.0", how: "npm" },
      ...(dimRow ? [dimRow] : []),
      ...cursorRow,
      ...grokRow,
      ...dshRow,
    ],
    kind: async () => (cuaSetup ? "laptop" : "server"),
  },
  update: { fetch: feed, how: "self", version: "0.0.7", homeName: cuaSetup ? "MacBook Pro" : "home-server", autoEveryMs: 0, run: () => new Promise(() => {}) },
  agents: { fetch: registry as any, sys: { fetch: registry as any, run: () => new Promise(() => {}), freeBytes: () => undefined, sleep: (ms) => Bun.sleep(ms), now: () => Date.now() }, autoEveryMs: 0 },
  // D169: Mem's own check, faked: Claude Code doesn't have it yet, Codex does (nothing is installed by the demo).
  memPlugins: { inspectLocal: async () => ({ "claude-code": { state: "absent" }, codex: { state: "installed", version: "0.7.34" } }), everyMs: 0, connected: () => true },
});
core.setRunner(stubRunner(core));
core.setPartner({ onTrigger() {} });
await core.release.check(true);

// The MacBook, doing tasks for home-server, with the app and the command line on it; and a phone.
const w = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "MacBook", platform: "darwin-arm64", computer: "MacBook" } as any) as { token: string };
const ws = new WebSocket(`ws://127.0.0.1:${core.port}/worker`, { headers: { "x-forwarded-for": "203.0.113.9", authorization: `Bearer ${w.token}` } } as any);
await new Promise<void>((r) => (ws.onopen = () => r()));
ws.send(
  JSON.stringify({
    t: "hello",
    os: "darwin",
    arch: "arm64",
    kind: "laptop",
    version: "0.0.7",
    how: "app",
    abilities: [
      { id: "web", state: "off", where: "chrome" },
      { id: "computer", state: "on" },
      // D237: DEMO_PHONE=on gives the MacBook 用手机, so home-server's card points there.
      ...(process.env.DEMO_PHONE ? [{ id: "phone", state: process.env.DEMO_PHONE === "installing" ? "off" : "on", ...(process.env.DEMO_PHONE === "installing" ? { setup: "installing" } : {}) }] : []),
    ],
    harnesses: [
      { id: "claude-code", installed: true, loggedIn: true, version: "2.1.400", how: "installer" },
      { id: "codex", installed: true, loggedIn: true, version: "0.167.0", how: "brew" },
      { id: "pi", installed: true, loggedIn: true, version: "1.4.0", how: "installer" },
      ...(dimRow ? [{ id: "dim", installed: dimRow.installed, loggedIn: dimRow.loggedIn, ...(dimRow.version ? { version: dimRow.version, how: dimRow.how } : {}) }] : []),
    ],
  }),
);
core.devices.redeem(core.devices.createCode().code, { name: "MacBook", platform: "darwin", form: "app", computer: "MacBook" } as any);
core.devices.redeem(core.devices.createCode().code, { name: "CLI on MacBook", platform: "darwin", form: "cli", computer: "MacBook" } as any);
core.devices.redeem(core.devices.createCode().code, { name: "iPhone", platform: "ios-safari" });
// D263: DEMO_HANDHELDS=1 adds an iPad and a Pixel Fold, each in its own shape.
if (process.env.DEMO_HANDHELDS) {
  for (const [name, platform, shape] of [["iPad", "ios-app", "tablet"], ["Pixel Fold", "android-app", "foldable"]] as const) {
    const r = core.devices.redeem(core.devices.createCode().code, { name, platform }) as { device: { id: string } };
    core.devices.setShape?.(r.device.id, shape);
  }
}
await Bun.sleep(100);
await core.agents.check();

// Two tasks under way on the MacBook.
for (const [id, title] of [
  ["t_order", process.env.DEMO_LANG === "en" ? "Where my Taobao order is" : "看看淘宝那单到哪了"],
  ["t_key", process.env.DEMO_LANG === "en" ? "Turn the weekly report into Keynote" : "把周报做成 Keynote"],
]) {
  core.log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title, project: "", place: { kind: "none", device: "MacBook" }, harness: "claude-code", brief: title } });
  core.tasks.setState(id!, "working", "hot");
}

const name = () => "home-server";
Bun.serve({
  port: Number(process.env.DEMO_CTL_PORT || 7799),
  fetch(req) {
    const url = new URL(req.url);
    const phase = url.searchParams.get("phase") as any;
    if (url.pathname === "/agent") {
      core.agents.fromWorker("local", name(), { t: "agent_update", harness: "codex", phase, from: "0.167.0", to: "0.168.0", ...(phase === "failed" ? { reason: "version", rolledBack: true } : {}) });
      return new Response("ok");
    }
    // D692: the card's states for pictures; with no state it reads the current one.
    if (url.pathname === "/cua") {
      const next = url.searchParams.get("state");
      if (next) {
        cuaState = next;
        core.devicesView.changed();
      }
      return new Response(String(cuaState ?? "none"));
    }
    if (phase === "failed") core.updates.fromWorker("local", name(), { t: "update", phase, from: "0.0.7", to: "0.0.8", reason: "health", rolledBack: true });
    else core.updates.fromWorker("local", name(), { t: "update", phase, from: "0.0.7", to: "0.0.8", progress: 0.4 });
    return new Response("ok");
  },
});
console.log(`demo at http://127.0.0.1:${core.port}/app`);
