// A demo core for Settings › 记忆 / Memory and › 连上的 AI agent (D257), in one state. No nmem runs: a
// scripted stand-in answers the read-only checks. Noted lines are seeded into the Log across a few
// days (realistic, not anyone's own memories). For pictures, web and phone.
//   DUCTER_PORT=7864 DUCTER_DATA_DIR=/tmp/x DEMO_LANG=zh DEMO_MEM=newer bun apps/web/demo-memory.ts
// D329: closed (the Nowledge Mem app on home-server isn't open; the home can open it).
// DEMO_MEM: newer (connected, Bridge on, Mem says 0.10.121 is out; pipx copy) · on (connected, up to
//   date) · empty (connected, nothing noted yet) · off (switched off) · fresh (no nmem on the home) ·
//   sign_in (nmem there, not signed in) · old (0.10.116 by pipx: too old for Bridge)
// D375: DEMO_HEALTH: what Mem's own doctor answers (made-up details): ok · unreachable · signed_out ·
//   plugin (Claude Code here isn't connected; 接上 runs a pretend `nmem connect` for 3 s) · old (no doctor)
// D466: DEMO_HEALTH=update: Claude Code's Mem plugin 0.7.34 with 0.7.37 out, Codex's in twice (0.1.10, 0.1.53)
// D552: DEMO_HEALTH=update552: Claude Code's 0.7.34 with 0.7.38 out; 更新 opens its task after 1.5 s (the
//   button reads 更新中… from the tap), and the task ends DEMO_DONE_MS later (default 8 s) with 0.7.38 there.
// D1264: DEMO_HEALTH=trouble (Mem answers with a server error, for six minutes) · trouble_lasting (forty minutes,
//   a search still answers and one save waits).
// D691: DEMO_MEM=remote (a self-hosted remote Mem whose Bridge endpoints answer 403).
// D646: DEMO_MEM=no_space | local_mem | refused (Brief B): Mem signed in with no place to
// connect in, Mem keeping its own memory, and a refusal from Mem (research/243).
// D755 (D705 (4)): DEMO_MEM=bridge_space (Mem's own write target is a personal place among
// several: the step is done in one line with 换个地方) and bridge_pick (several personal places, no
// answer at all: the pick lists them).
// D597: DEMO_HEALTH=update597: Claude Code's 0.7.38 with 0.7.39 out; 更新 runs its own commands
//   (pretended, DEMO_DIRECT: ok · fail, a task takes over · stuck, no task could · running); DEMO_TAP=1
//   taps it as the core starts, so a picture opens in that state.
// D803 (D575 (c)): DEMO_FILES=mine | shared | ask | commons | signed_out: Settings' 文件存到哪 /
//   Where files are kept, over a scripted Mem whose write target is Everyone (ten readers, as hel's key)
//   with the person's own "Only me" (commons: none), one file already kept so the row shows; the
//   person chose Only me (mine), Everyone (shared), or nothing yet (ask). Needs DUCTER_DATA_DIR.
// then open http://127.0.0.1:7864/app#settings=memory (or #settings=peers)
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";

const filesDemo = process.env.DEMO_FILES;
if (filesDemo && process.env.DUCTER_DATA_DIR) {
  const pick = filesDemo === "shared" || filesDemo === "commons" ? "shared" : filesDemo === "mine" ? "personal" : undefined;
  const saved = { ["a".repeat(64)]: { uri: "nowledgemem://source/src_demo", rev: 1, at: "2026-12-02T09:12:00Z" } };
  writeFileSync(join(process.env.DUCTER_DATA_DIR, "mem-files.json"), JSON.stringify({ folders: {}, docs: {}, saved, asked: true, ...(pick ? { choice: { target: "all", pick, at: "2026-12-02T09:11:00Z" } } : {}) }));
}
/** The scripted Mem for DEMO_FILES: read-only `context` and passive `bridge setup` only. */
const filesRun = async (argv: string[]) => {
  const said = (j: unknown) => ({ code: 0, out: JSON.stringify(j), err: "" });
  if (filesDemo === "signed_out") return { code: 1, out: "", err: "error: /sources returned 401: Invalid or missing API key." };
  if (argv[0] === "context") return said({ active_space: { write_target: { space_id: "all", reason: "key_write_space" } } });
  if (argv[0] === "bridge" && argv[1] === "setup")
    return said({ state: "selection_needed", candidates: [{ id: "all", label: "Everyone", kind: "commons", readers: 10, write_default: true }, ...(filesDemo === "commons" ? [] : [{ id: "personal-demo", label: "Only me", kind: "personal", readers: 1 }])] });
  return { code: 2, out: "", err: "demo: not scripted" };
};

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const want = process.env.DEMO_MEM ?? "newer";
// D730 (issue 284): local_old (a self-hosted Local server on nmem 0.10.125: local_needs_update),
// local_unsupported (0.10.126, the server lacks the capability), local_on (0.10.126, connected: the
// switch's Local note says it reads the picked place and that disconnect stops only this computer).
// settings-pass-150, local_on127: the same on a 0.10.127 CLI whose connection list is the server's own
// inventory (coverage server_managed, revoke_scope server_connection): disconnecting ends this
// computer's connection on the server (research/private/259 §5.8).
const on127 = want === "local_on127";
const localOn = want === "local_on" || on127;
const localState = want === "local_old" || want === "local_unsupported" || localOn;
/** D755: the Bridge place shots: several personal places, Mem's answer present or absent. */
const bridgeSpace = want === "bridge_space" || want === "bridge_pick";
const bridgePlaces = [
  { id: "team-all", label: "Everyone", kind: "commons", readers: 10, write_default: false },
  { id: "space-personal", label: zh ? "我的小天地" : "Personal", kind: "personal", readers: 1, write_default: want === "bridge_space" },
  { id: "space-work", label: zh ? "工作笔记" : "Work notes", kind: "personal", readers: 1, write_default: false, description: zh ? "工作笔记和决定，只有我自己看" : "Work notes and decisions, only me" },
  { id: "space-journal", label: zh ? "日志" : "Journal", kind: "personal", readers: 1, write_default: false, updated_at: "2026-11-29T13:40:00Z" },
];
const SPACE = "6f1c0d2e-8b4a-4d1e-9c3f-2a7b5e0d9c11";
const ok = (j: unknown) => ({ code: 0, out: JSON.stringify(j), err: "" });
const conn = { connection_id: "00000000-0000-4000-8000-000000000001", agent_id: "ducter", identity_birth: "00000000-0000-4000-8000-000000000900", client_label: "ducter", state: "active" };
let connected = false;
const version = want === "old" ? "0.10.116" : want === "local_old" ? "0.10.125" : want === "local_unsupported" || want === "local_on" ? "0.10.126" : on127 ? "0.10.127" : "0.10.118";
const health = process.env.DEMO_HEALTH;
const direct = process.env.DEMO_DIRECT ?? "ok";
let ccIn = false;
let ccVersion = "0.7.34";
// D465: DEMO_CHECK=1 adds what Nowledge Mem would like checked (a contradiction, a learned rule) and a rule on.
const check = process.env.DEMO_CHECK === "1";
const checkContra = {
  id: "56e40028-8aff-4659-8564-5f7ffff46c4b",
  event_type: "flag_contradiction",
  resolved: false,
  created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  metadata: {
    memory_ids: ["m-old", "m-new"],
    new_memory_id: "m-new",
    memory_pairs: zh
      ? [{ date: "2026-11-09", title: "周报每周五下午发，发给整个组" }, { date: "2026-11-18", title: "周报改到每周一上午发，只发给 Weizhen" }]
      : [{ date: "2026-11-09", title: "The weekly report goes out Friday afternoon, to the whole team" }, { date: "2026-11-18", title: "The weekly report moves to Monday morning, to Weizhen only" }],
  },
  review: { state: "pending", allowed_actions: ["keep_newer_as_latest", "keep_older_as_latest", "keep_both_linked", "no_change_needed", "dismiss"], recommended_action: "keep_newer_as_latest", expires_at: new Date(Date.now() + 20 * 86_400_000).toISOString() },
};
const checkRules = [
  zh
    ? { id: "release-ci", title: "发版前先等 CI 全绿", body: "发新版本前，等主干的 CI 全部通过、读过失败数再推送；不要在测试后直接接着推送。", status: "draft", scope: "global", priority: 50, tags: ["release"] }
    : { id: "release-ci", title: "Release only after CI is green", body: "Before a new version goes out, wait for main's CI to pass and read the fail count before pushing; never chain a push after the tests.", status: "draft", scope: "global", priority: 50, tags: ["release"] },
  zh
    ? { id: "reply-zh", title: "聊天用中文，仓库里的文档和代码用英文", body: "", status: "active", scope: "global", priority: 60, tags: [] }
    : { id: "reply-zh", title: "Chat in Chinese; docs and code in the repo in English", body: "", status: "active", scope: "global", priority: 60, tags: [] },
];
const chk = (name: string, status: string, detail = "", tool: string | null = null) => ({ name, status, detail, tool });
const doctorOut = () => {
  const cred = chk("credential home", "pass", "/home/wei/.nowledge-mem/config.json — url https://mem.example.invalid (config), key nmem_xx…0000");
  const up = chk("server reachable", "pass", "https://mem.example.invalid (server v0.1.0)");
  const key = chk("api key", "pass", "authenticated probe ok");
  const tools = [chk("Claude Code", health === "plugin" && !ccIn ? "warn" : "pass", "registered", "claude-code"), chk("Codex", "pass", "registered", "codex-cli")];
  if (health === "unreachable") return { code: 1, out: JSON.stringify({ checks: [cred, chk("server reachable", "fail", "error sending request"), chk("api key", "warn", "skipped (server unreachable)")], failed: true }), err: "" };
  if (health?.startsWith("trouble")) return { code: 1, out: JSON.stringify({ checks: [cred, chk("server reachable", "fail", "https://mem.example.invalid: /health returned 500: Error proxying request to container"), chk("api key", "warn", "skipped (server unreachable)")], failed: true }), err: "" };
  if (health === "signed_out") return { code: 1, out: JSON.stringify({ checks: [cred, up, chk("api key", "fail", "key invalid or rotated")], failed: true }), err: "" };
  if (health === "old") return { code: 2, out: "", err: "error: unrecognized subcommand 'doctor'" };
  return { code: 0, out: JSON.stringify({ checks: [cred, up, key, ...tools], failed: false }), err: "" };
};
const run = async (args: string[]) => {
  const a = args.join(" ");
  if (want === "fresh") return undefined;
  if (args[0] === "doctor" && health) return doctorOut();
  if (args[0] === "--version") return ok(`nmem ${version}`);
  if (a.includes("bridge connections --help")) return { code: want === "old" ? 2 : 0, out: "", err: "" };
  if (a === "status" && want === "closed") return { code: 1, out: "", err: "error: connecting to http://127.0.0.1:14242 for /health/details: error sending request: tcp connect error: Connection refused (os error 61)" };
  if (a === "status")
    return want === "sign_in"
      ? { code: 1, out: "", err: "not signed in" }
      : ok({
          // D691 (issue #277): where Mem lives, from mode + api_url + backend together.
          status: "healthy",
          mode: want === "local_mem" ? "local" : "remote",
          api_url: want === "local_mem" ? "http://127.0.0.1:14242" : want === "remote" || localState ? "https://mem.example.com/remote-api" : "https://cloud.nowledge.co/remote-api",
          backend: want === "local_mem" || want === "remote" || localState ? "local" : want === "server" ? "server" : "cloud",
          update: { current: version, latest: want === "newer" ? "0.10.121" : version, update_available: want === "newer" },
        });
  // D691: a self-hosted remote Mem's Bridge endpoints answer 403 (memory-center APIs only).
  if (a === "bridge setup" && want === "remote")
    return { code: 1, out: JSON.stringify({ error: { message: "Target endpoint is not exposed in remote mode. Remote mode only exposes memory-center APIs." }, http_status: 403 }), err: "" };
  // D730 (issue 284): a routing CLI on a Local server that still lacks the capability.
  if (a === "bridge setup" && want === "local_unsupported")
    return { code: 1, out: JSON.stringify({ error_code: "local_bridge_unsupported_server", message: "This server does not support the Local Bridge.", http_status: 404 }), err: "" };
  // D755 (D705 (4)): the read-only context bundle Mem's own write target comes from.
  if (bridgeSpace && a.startsWith("context")) return ok({ schema_version: 1, bundle_kind: "context", active_space: { primary_space_id: "space-personal", read_scope: "all-readable", ...(want === "bridge_space" ? { write_target: { space_id: "space-personal", reason: "personal_zone" } } : {}) }, warnings: [] });
  if (a === "bridge setup") {
    if (bridgeSpace) return ok({ state: "selection_needed", candidates: bridgePlaces });
    return ok({ state: "selection_needed", candidates: want === "no_space" || want === "local_mem" ? [] : [{ id: SPACE, label: "Only me", kind: "personal", readers: 1, write_default: true }] });
  }
  if (a.includes("connections connect") && !a.includes("--help")) {
    if (localOn) {
      connected = true;
      const ctx = args[args.indexOf("--context") + 1] ?? "ducter-on-home";
      return ok({ schema_version: 1, backend: "local", state: "connected", agent_context: ctx, device_label_scope: "not_registered", selection: { scope: { space_id: SPACE }, address: { agent_id: "ducter" } }, connection: { connection_id: "lc1:demo", backend: "local", revoke_scope: on127 ? "server_connection" : "this_device_context", state: "active", agent_id: "ducter", space_id: SPACE, context: ctx, client_label: ctx } });
    }
    return want === "refused"
      ? { code: 1, out: JSON.stringify({ error_code: "cloud_bridge_setup_role_authority_missing" }), err: "" }
      : want === "policy"
        ? { code: 1, out: JSON.stringify({ error_code: "cloud_bridge_setup_policy_invalid" }), err: "" }
        : ((connected = true),
          ok({
            state: "connected",
            agent_context: args[args.indexOf("--context") + 1] ?? "ducter",
            connection: { ...conn, connection_id: conn.connection_id },
            selection: { scope: { space_id: args[args.indexOf("--space-id") + 1] ?? SPACE }, address: { agent_id: "ducter" } },
          }));
  }
  if (args.includes("--agent-context") && a.endsWith("bridge setup"))
    return localOn
      ? ok({ state: "ready", backend: "local", endpoint: { scope: { space_id: SPACE }, address: { agent_id: "ducter", custodian_id: "member-demo" } }, registration_verified: true, messaging_verified: false, receiving_verified: false })
      : ok({ state: "enable_needed", endpoint: { address: { agent_id: "ducter" } } });
  if (a.includes("connections list") && !a.includes("--help")) return ok({ schema_version: on127 ? 2 : 1, backend: "local", ...(on127 ? { coverage: "server_managed", revoke_scope: "server_connection", legacy_connections: "untracked" } : {}), connections: connected && !["refused", "policy", "no_space", "local_mem"].includes(want) ? [localOn ? { connection_id: "lc1:demo", agent_id: "ducter", client_label: "ducter-on-home", state: "active", space_id: SPACE } : conn] : [], next_connection_id: null });
  if (check) {
    // D465 (DEMO_CHECK=1): Mem's own asks, shaped as research/202 read them; answers are taken.
    if (a.startsWith("feed --type flag_contradiction")) return ok({ events: [checkContra] });
    if (a.startsWith("feed reviews")) return ok({ events: [], total: 40 });
    if (a === "rules list") return ok({ rules: checkRules });
    if (args[0] === "feed" && args[1] === "resolve") return ok(args.includes("--plan-id") ? { applied: true } : { preview: true, plan_id: "plan_demo" });
    if (args[0] === "rules" && args[1] === "upsert") return ok({});
  }
  return { code: 2, out: "", err: "demo: not scripted" };
};
// The home's nmem: a pipx copy, so Ducter can update it in one tap.
const NMEM = "/home/wei/.local/pipx/venvs/nmem-cli/bin/nmem";
const tools: Record<string, string> = want === "fresh" ? { pipx: "/usr/bin/pipx" } : { nmem: NMEM, pipx: "/usr/bin/pipx" };
const sys = {
  which: (c: string) => tools[c],
  exists: (p: string) => p === NMEM && want !== "fresh",
  read: () => undefined,
  list: () => [],
  real: (p: string) => p,
  home: "/home/wei",
  platform: "linux" as const,
  uid: 1000,
};
const exec = async () => new Promise<never>(() => {}); // a tap stays "updating…"

let shift = 0;
// D1264: the trouble cases pass their minutes at once; in place before the core keeps a hold of Date.now.
let ahead = 0;
const realNow = Date.now;
if (health?.startsWith("trouble")) Date.now = () => realNow() + ahead;
const clock = { now: () => Date.now() - shift, setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms), clearTimeout: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) };
const healthOpts = health
  ? {
      deviceProbes: { cua: async () => ({ missing: "no" }), native: async () => undefined, kind: async () => "server", harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, version: "2.1.322", how: "installer" }, { harness: "codex", installed: true, loggedIn: true, version: "0.169.1", how: "npm" }] },
      memPlugins: {
        inspectLocal: async () =>
          health?.startsWith("trouble")
            ? { "claude-code": { state: "installed", version: "0.7.67" }, codex: { state: "installed", version: "0.1.79" } }
            : health === "update552" || health === "update597"
            ? { "claude-code": { state: "installed", version: ccVersion }, codex: { state: "installed", version: "0.1.53" } }
            : health === "update"
            ? { "claude-code": { state: "installed", version: "0.7.34" }, codex: { state: "review", why: "multiple", versions: ["0.1.10", "0.1.53"] } }
            : { "claude-code": health === "plugin" && !ccIn ? { state: "absent" } : { state: "installed", version: "0.7.36" }, codex: { state: "installed", version: "0.7.36" } },
        // D466: Mem's own `plugins check` says 0.7.37 is out (DEMO_HEALTH=update).
        ...(health === "update" ? { checkUpdates: async () => ({ "claude-code": "0.7.37" }) } : health === "update552" ? { checkUpdates: async () => ({ "claude-code": "0.7.38" }) } : health === "update597" ? { checkUpdates: async () => ({ "claude-code": "0.7.39" }) } : {}),
        // D597: Claude Code's own update commands, pretended (DEMO_DIRECT: ok · fail · stuck · running).
        ...(health === "update597"
          ? {
              updateLocal: async () => {
                if (direct === "running") return new Promise<never>(() => {});
                const steps = [{ cmd: "claude plugin marketplace update nowledge-community", code: 0, tail: "Successfully updated marketplace: nowledge-community" }];
                if (direct === "ok") {
                  ccVersion = "0.7.39";
                  return { ok: true, steps: [...steps, { cmd: "claude plugin update nowledge-mem@nowledge-community", code: 0, tail: "Plugin nowledge-mem updated to 0.7.39" }] };
                }
                return { ok: false, steps: [...steps, { cmd: "claude plugin update nowledge-mem@nowledge-community", code: 1, tail: "Error: failed to fetch the plugin archive" }] };
              },
            }
          : {}),
        everyMs: 0,
        connected: () => true,
        connectLocal: async () => (await new Promise((r) => setTimeout(r, 3000)), (ccIn = true), { code: 0, out: "{}", err: "" }),
      },
    }
  : {};
const core = startCore({ ...(healthOpts as object), ...(filesDemo ? { memFiles: { run: filesRun } } : {}), ooSource: noOo, clock, ...(bridgeSpace ? { bridgeByItself: true } : {}), persona: { id: "default", name: zh ? "小鸭" : "Duckie", identity: "" }, hostname: process.env.DUCTER_HOST || "127.0.0.1", update: { homeName: "home-server" }, bridgeLink: { run: run as never, env: {}, sys, exec, ...(want === "closed" ? { memApp: () => "/Applications/Nowledge Mem.app" } : {}) } as never });
const stub = stubRunner(core);
core.setRunner(
  health === "update552"
    ? ({
        ...stub,
        // D552: the runner takes its time (a session starting), then the task updates it and ends.
        openTask: async (i: Parameters<typeof stub.openTask>[0]) => {
          await new Promise((r) => setTimeout(r, 1500));
          const taskId = "t_memupdate";
          core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title: i.title, project: "", place: { kind: "none" }, harness: i.harness ?? "claude-code", brief: i.brief } } as never);
          core.tasks.setState(taskId, "working", "hot");
          setTimeout(() => {
            ccVersion = "0.7.38";
            core.tasks.setState(taskId, "done_claimed", "hot");
          }, Number(process.env.DEMO_DONE_MS ?? 8000));
          return { taskId } as Awaited<ReturnType<typeof stub.openTask>>;
        },
      } as typeof stub)
    : health === "update597"
      ? ({
          ...stub,
          // D597: no agent can take it (stuck), or the task that takes over, still working.
          openTask: async (i: Parameters<typeof stub.openTask>[0]) => {
            if (direct === "stuck") throw new Error("no agent can take it");
            const taskId = "t_memupdate";
            core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title: i.title, project: "", place: { kind: "none" }, harness: i.harness ?? "claude-code", brief: i.brief } } as never);
            core.tasks.setState(taskId, "working", "hot");
            return { taskId } as Awaited<ReturnType<typeof stub.openTask>>;
          },
        } as typeof stub)
      : stub,
);
core.setPartner({ onTrigger() {} });
if (want !== "fresh" && want !== "sign_in") core.persona.mem = { agentId: "ducter", owned: true };
core.settings.setMemState(want === "fresh" || want === "sign_in" ? "missing" : "connected");
core.settings.set({ language: zh ? "zh" : "en", ...(want === "off" ? { memory: false } : {}), ...(bridgeSpace ? { peers: { reach: "own", trusted: [], muted: [] } } : {}) } as never);
// D652: DEMO_MEM_DONE=failed makes the pretend Mem refuse a correction (its sign-in lapsed), so
// a shot can show the failed line; ok answers as the demo Mem does. Unset: the hooks are the demo's own.
if (process.env.DEMO_MEM_DONE) {
  const failed = process.env.DEMO_MEM_DONE === "failed";
  core.settings.setForgetter(async () => (failed ? { ok: false, reason: "not_configured", why: "signed_out" } : { ok: true }));
  core.settings.setReplacer(async (id, title) => (failed ? { ok: false, reason: "not_configured", why: "signed_out" } : { ok: true, id: `${id}_fixed` }));
}

// What it noted, as the partner writes it: a stated preference, a decision, a fact about the work.
const H = 3600_000;
const notes: [number, string, string][] = [
  [9 * 24 * H, "家里的网是电信，路由器在书房", "Home internet is on China Telecom; the router is in the study"],
  [4 * 24 * H, "HawDB 的发布说明用英文写", "HawDB release notes are written in English"],
  [2 * 24 * H + 3 * H, "Weizhen 负责 HawDB 的代码审查", "Weizhen reviews HawDB's code"],
  [26 * H, "测试统一用假时钟，不用真的 sleep", "Tests use the fake clock, never a real sleep"],
  [3 * H, "周报每周五下午发，发给整个组", "The weekly report goes out Friday afternoon, to the whole team"],
  [40 * 60_000, "开会别排在中午 12 点到 1 点", "No meetings between 12 and 1"],
];
if (want !== "empty" && want !== "fresh" && want !== "sign_in")
  for (const [back, z, e] of notes) {
    shift = back;
    core.log.append({ stream: "channel", origin: "partner", kind: "memory_noted", body: { title: zh ? z : e, memoryId: `m-${back}` } });
  }
shift = 0;
if (want === "newer" || want === "on" || want === "empty" || want === "refused" || want === "policy" || want === "local_mem" || want === "no_space" || want === "stuck" || want === "server") void core.bridgeLink.connect();
if (localOn) void core.bridgeLink.connect();
if (want === "local_old" || want === "local_unsupported" || want === "remote") void core.bridgeLink.view();
if (want === "stuck") core.settings.setBridgeTrouble({ code: "cloud_mailbox_own_source_unreconciled" });
if (health?.startsWith("trouble")) {
  // Someone who has used it: not the arrival page (D1211).
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: zh ? "周报每周五下午发" : "The weekly report goes out Friday afternoon", clientId: "demo-1" } as never });
  // Two looks, with the time between them passed at once.
  await core.settings.view();
  await Bun.sleep(4000);
  ahead = (health === "trouble" ? 6 : 40) * 60_000;
  if (health === "trouble_lasting") {
    core.log.append({ stream: "channel", origin: "partner", kind: "memory_noted", body: { title: zh ? "发布会改到周四上午" : "The launch moves to Thursday morning", waiting: "demo-waits" } });
    core.settings.setMemHooks({ undo: async () => true, waiting: () => new Set(["demo-waits"]) });
    core.settings.memSearched?.(true);
  }
  await core.settings.view();
}
console.log(`[demo] up at http://127.0.0.1:${core.port}/app#settings=memory (data: ${core.dataDir})`);
// D597: DEMO_TAP=1: 更新 tapped as it starts (after the first check), so the page opens in that state.
if (health === "update597" && process.env.DEMO_TAP === "1") setTimeout(() => void core.memPlugins.check().then(() => core.memPlugins.install("local", "claude-code")), 500);
