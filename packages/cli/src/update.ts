// `ducter update` (D148): update Ducter in place, here or everywhere.
//
//   ducter update                this machine (asks first; --yes doesn't)
//   ducter update --all          全部更新 / Update all (D224): the home first, then the other computers,
//                                then each computer's AI agents at a safe point; the home runs the plan
//   ducter update --check        only say where each stands (--json for agents)
//   ducter update --to 0.0.3     that version, even an older one
//   ducter update --agents       the AI agents' own versions instead (D156, update-agents.ts)
//   ducter update --finish <p>   internal: the restart helper (update.ts finish), run by systemd-run
//
// With a Ducter running here, the work goes through it (it waits for a safe point and logs every
// step); without one (a worker machine, or Ducter stopped), this process does the staged update.
import { localHeaders, localKeyMissing } from "@ducter/protocol/src/local-key.ts";
import { existsSync } from "node:fs";
import { createConnection } from "node:net";
import pkg from "../package.json" with { type: "json" };
import { arch as osArch, platform as osPlatform } from "node:os";
import { thisComputer } from "@ducter/core/src/this-computer.ts";
import { join } from "node:path";
import type { DeviceUpdate, DeviceView, ServerFrame, UpdateAllItem, UpdateAllView, UpdateReason } from "@ducter/protocol";
import { compareVersions } from "@ducter/protocol/src/version.ts";
import { harnessName } from "@ducter/protocol";
import { fetchLatest, hasNotes, type Release } from "@ducter/core/src/release.ts";
import { askApp } from "@ducter/core/src/app-update.ts";
import { inImage } from "@ducter/protocol/src/image.ts";
import { boxOf, type Box } from "@ducter/core/src/box-program.ts";
import { EXIT_UPDATE, HEALTH_WAIT_MS, finish, judgeResult, planFile, readPlan, readResult, realSys, runUpdate, saidHow, updateHow, writeResult, type Fail, type UpdateSys } from "@ducter/core/src/update.ts";
import { rmSync } from "node:fs";
import type { WorkerUpdateFrame } from "@ducter/core/src/updates.ts";
import { CRITICAL_WAIT_MS, TURN_GRACE_MS } from "@ducter/core/src/updates.ts";
import type { Args } from "./args.ts";
import { connect, type Conn } from "./client.ts";
import type { Target } from "./home.ts";
import { isCompiled, type Style } from "./doctor.ts";
import type { T } from "./i18n.ts";
import { cmdUpdateAgents } from "./update-agents.ts";

// ---------- the worker's side ----------

/**
 * The outcome of this computer's last update, once (for its hello, and again while the helper
 * may still write it after this worker is up); markReported: said now. Judged against the
 * version this worker runs (D167): an outcome it has moved past is dropped, never sent.
 */
export function lastOutcome(dataDir: string, o: { markReported?: boolean; version?: string } = {}): WorkerUpdateFrame | undefined {
  const r = readResult(dataDir);
  if (!r || r.reported) return undefined;
  const judged = o.version ? judgeResult(r, o.version) : r.ok ? "done" : "failed";
  if (judged === "pending") return undefined;
  if (o.markReported || judged === "superseded") writeResult(dataDir, { ...r, reported: true });
  if (judged === "superseded") return undefined;
  return { t: "update", phase: judged, from: r.from, to: r.to, ...(judged === "failed" && r.reason ? { reason: r.reason } : {}), ...(judged === "failed" && r.detail ? { detail: r.detail } : {}), ...(judged === "failed" && r.rolledBack !== undefined ? { rolledBack: r.rolledBack } : {}) };
}

/**
 * The main answered the hello: the outcome is said once. One written after the hello was built is
 * sent up now, never only marked reported; and the hello stops carrying it, so a reconnect during
 * the next update doesn't say the last one's outcome again.
 */
export function outcomeOnWelcome(dataDir: string, hello: { update?: WorkerUpdateFrame }, version: string, send: (f: WorkerUpdateFrame) => void): void {
  const f = lastOutcome(dataDir, { markReported: true, version });
  if (f && !hello.update) send(f);
  delete hello.update;
}

/**
 * D690 (#280): a Windows worker's helper (the previous binary, `update --finish`) may be taken
 * with the task instance that ended. A restarted worker that reaches its main is healthy, so it
 * writes the outcome itself when a Windows plan names the version running now and nothing the
 * helper may still say exists yet.
 */
export function selfReportAfterRestart(dataDir: string, version: string): void {
  const plan = readPlan(planFile(dataDir));
  if (!plan) return;
  if (plan.restart !== "windows-task" && plan.restart !== "windows-run") return;
  const r = readResult(dataDir);
  if (r && !r.reported) return; // the helper's outcome is waiting to be said (a rollback, or a slow helper)
  if (judgeResult({ ok: true, from: plan.from, to: plan.to }, version) !== "done") return;
  writeResult(dataDir, { from: plan.from, to: plan.to, ok: true, at: new Date().toISOString() });
  try {
    rmSync(planFile(dataDir), { force: true });
  } catch {}
}

export interface WorkerUpdater {
  /** The main's `update` op. Answers at once (accepted or why not); progress follows as frames. */
  handle(req: { id?: number; args?: any }, send: (f: object) => void, host: { critical(): number; turning(): number; /** In a process of its own (D1103). */ keptTurning?(): number }): Promise<void>;
  /** A new socket to the main: progress goes there from now on. */
  attach(send: (f: object) => void): void;
  /** D227: this Ducter's own update is under way (an agent's updater waits before it starts). */
  underWay(): boolean;
}

export function createWorkerUpdater(o: {
  dataDir: string;
  version: string;
  how: string;
  sys?: UpdateSys;
  run?: typeof runUpdate;
  execPath?: string;
  ask?: typeof askApp;
  /** D227: AI agents whose updater runs on this computer now: the restart waits for them (it would cut them off). */
  agentsInstalling?: () => string[];
  /** D690 (#280): a Windows swap ends this process (EXIT_UPDATE): the supervisor then starts the new binary. */
  onRestart?: () => void;
  /** D1300: Ducter's own container: the program goes in its folder, and onRestart ends this process for it. */
  box?: Box;
  platform?: string;
}): WorkerUpdater {
  const sys = o.sys ?? realSys;
  const run = o.run ?? runUpdate;
  const ask = o.ask ?? askApp;
  let out: (f: object) => void = () => {};
  let busy = false;
  return {
    attach(send) {
      out = send;
    },
    underWay: () => busy,
    async handle(req, send, host) {
      out = send;
      const to = String(req.args?.to ?? "");
      const answer = (ok: boolean, reason?: UpdateReason, detail?: string) => send({ t: "res", id: req.id, ok: true, result: { ok, ...(reason ? { reason } : {}), ...(detail ? { detail } : {}) } });
      if (o.how !== "self" && o.how !== "app") return answer(false, saidHow(o.how) as UpdateReason);
      if (busy) return answer(false, "running");
      const frame = (f: Omit<WorkerUpdateFrame, "t" | "from" | "to">) => out({ t: "update", from: o.version, to, ...f });
      const settle = async (): Promise<Fail | undefined> => {
        const end = sys.now() + CRITICAL_WAIT_MS;
        while (host.critical() > 0 || (o.agentsInstalling?.().length ?? 0) > 0) {
          if (sys.now() > end) return { ok: false, reason: "busy", ...(o.agentsInstalling?.().length ? { detail: `still updating ${o.agentsInstalling().join(", ")}` } : {}) };
          await sys.sleep(1000);
        }
        const grace = sys.now() + TURN_GRACE_MS;
        while (host.turning() > 0 && sys.now() < grace) await sys.sleep(1000);
        // D1232: at night a turn is never cut, but one that has waited half a day for an answer (`asking`).
        if (req.args?.night && host.turning() + (host.keptTurning?.() ?? 0) > (Number(req.args.asking) || 0)) return { ok: false, reason: "busy", detail: "a task was in the middle of its work" };
      };
      if (o.how === "app") {
        // D187: this Mac's app does the update; this worker asks it, relays its steps, and holds
        // the restart for the safe point. Refused at once when the app isn't open.
        busy = true;
        let answered = false;
        const r = await ask({
          dataDir: o.dataDir,
          current: o.version,
          to,
          sys,
          settle,
          onPhase: (phase, progress) => {
            if (!answered) (answered = true), answer(true);
            frame({ phase, ...(progress !== undefined ? { progress } : {}) });
          },
          onAfter: (f) => frame({ phase: "failed", reason: f.reason, ...(f.detail ? { detail: f.detail } : {}), rolledBack: false }),
        }).catch((err): Fail => ({ ok: false, reason: "failed", detail: (err as Error).message }));
        busy = false;
        if (r.ok) return;
        if (!answered) return answer(false, r.reason, r.detail);
        frame({ phase: "failed", reason: r.reason, ...(r.detail ? { detail: r.detail } : {}), rolledBack: false });
        return;
      }
      busy = true;
      answer(true);
      const r = await run(sys, {
        dataDir: o.dataDir,
        current: o.version,
        to,
        explicit: Boolean(req.args?.explicit),
        arch: osArch(),
        platform: o.platform ?? osPlatform(),
        execPath: o.execPath ?? process.execPath,
        role: "worker",
        ...(o.box ? { box: o.box } : {}),
        port: 0,
        env: process.env,
        settle,
        onPhase: (phase, progress) => frame({ phase, ...(progress !== undefined ? { progress } : {}) }),
      }).catch((err): Fail => ({ ok: false, reason: "failed", detail: (err as Error).message }));
      busy = false;
      if (!r.ok) frame({ phase: "failed", reason: r.reason, ...(r.detail ? { detail: r.detail } : {}), rolledBack: false });
      else if (!r.restarting) frame({ phase: "done", detail: "restart Ducter on this computer to run it" });
      else {
        // D690 (#280): the helper is on its way; on Windows this process ends itself so the
        // Scheduled Task (or the Run key's --keep parent) starts the new binary.
        o.onRestart?.();
      }
      // restarting: the helper restarts the service; the new worker says how it went in its hello.
    },
  };
}

// ---------- the command ----------

export interface UpdateCtx {
  t: T;
  style: Style;
  args: Args;
  port: number;
  dataDir: string;
  /** The Ducter the CLI follows (D147); default this machine's port. */
  target?: Target;
  sys?: UpdateSys;
  /** Tests: connect to a Ducter (default: client.ts). */
  connect?: (target: Target | number) => Promise<Conn | undefined>;
  /** Tests: whether a home of this person's holds that port. */
  holds?: (port: number) => Promise<boolean>;
  /** Tests: a yes/no question in a terminal. */
  ask?: (q: string) => Promise<boolean>;
  log?: (s: string) => void;
}

interface Row {
  id: string;
  name: string;
  home: boolean;
  online: boolean;
  update?: DeviceUpdate;
}

const rows = (devices: DeviceView[]): Row[] => devices.map((d) => ({ id: d.id, name: d.name, home: d.home, online: d.state === "awake", ...(d.update ? { update: d.update } : {}) }));

function behind(r: Row): boolean {
  return Boolean(r.online && r.update?.available && r.update.how === "self");
}

/** How a computer is updated that doesn't do it by itself. */
const howKey = (u: DeviceUpdate): any => `update.how.${u.how === "image" && u.newImage ? "newImage" : u.how}`;

/** One line per device: name, version, and what's next. */
export function formatRows(list: Row[], t: T, style: Style): string {
  const w = Math.max(...list.map((r) => r.name.length)) + 2;
  return list
    .map((r) => {
      const u = r.update;
      const v = u?.current ?? "?";
      let state: string;
      if (!r.online) state = style.dim(t("update.row.away"));
      else if (!u) state = style.dim(t("update.row.unknown"));
      else if (u.phase && u.phase !== "done" && u.phase !== "failed") state = t(`update.phase.${u.phase}` as any, { v: u.to ?? "" });
      else if (u.available) state = style.bold(t("update.row.behind", { v: u.latest ?? "" })) + (u.how !== "self" ? "  " + style.dim(t(howKey(u))) : "");
      else state = style.ok(t("update.row.current"));
      return `  ${(r.name + (r.home ? " *" : "")).padEnd(w)}${v.padEnd(10)}${state}`;
    })
    .join("\n");
}

const reasonText = (t: T, reason: UpdateReason | undefined, detail?: string) => t(`update.reason.${reason ?? "failed"}` as any) + (detail ? ` (${detail})` : "");

/**
 * Follow a worker's update until it ends, or until it says nothing new for `ms` (D699: the
 * old fixed 15 min cut a slow but alive download; frames that keep moving reset the wait).
 */
async function waitFor(conn: Conn, id: string, ms: number, done: (u: DeviceUpdate | undefined, d: DeviceView | undefined) => boolean): Promise<DeviceView | undefined> {
  let last: DeviceView | undefined;
  let end = Date.now() + ms;
  let seen = "";
  while (Date.now() < end) {
    const f = (await conn.next((x): x is Extract<ServerFrame, { t: "devices" }> => x.t === "devices", Math.max(1, end - Date.now()))) as Extract<ServerFrame, { t: "devices" }> | undefined;
    if (!f) break;
    last = f.devices.find((d) => d.id === id);
    const u = last?.update;
    const stamp = `${u?.phase ?? ""}|${u?.progress ?? ""}|${u?.at ?? ""}`;
    if (stamp !== seen) {
      seen = stamp;
      end = Date.now() + ms;
    }
    if (done(u, last)) return last;
  }
  return last;
}

/** How long a home that is there but says nothing is asked again before the update gives up, nothing changed. */
const BUSY_HOME_MS = 90_000;

/** Whether a Ducter of this person's holds that port: one too busy to answer does (the system takes the call for it), another program that answers doesn't. */
export async function homeHolds(port: number, ms = 1500): Promise<boolean> {
  if (localKeyMissing()) return false;
  const taken = await new Promise<boolean>((resolve) => {
    const s = createConnection({ host: "127.0.0.1", port });
    const over = (is: boolean) => (s.destroy(), resolve(is));
    s.setTimeout(ms, () => over(false));
    s.once("connect", () => over(true)).once("error", () => over(false));
  });
  if (!taken) return false;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`, { headers: localHeaders(), signal: AbortSignal.timeout(ms) });
    const said = (await r.json().catch(() => undefined)) as { headSeq?: unknown } | undefined;
    return typeof said?.headSeq === "number";
  } catch {
    return true;
  }
}

export async function cmdUpdate(c: UpdateCtx): Promise<number> {
  const { t, style, args } = c;
  const say = c.log ?? ((s: string) => console.log(s));
  const sys = c.sys ?? realSys;

  if (args.finish) {
    const plan = readPlan(args.finish);
    if (!plan) return say(t("update.finish.noPlan", { path: args.finish })), 2;
    const r = await finish(sys, plan, undefined, say);
    say(r.ok ? t("update.done", { v: r.to }) : t("update.rolledBack", { v: r.from, why: reasonText(t, r.reason, r.detail) }));
    return r.ok ? 0 : 1;
  }

  const target: Target = c.target ?? { kind: "local", port: c.port };
  const remote = target.kind === "remote";
  const reach = c.connect ?? ((p: Target) => connect(p, { timeoutMs: remote ? 10_000 : 2000 }));
  let conn = await reach(target);
  // D1309: a home that holds the port is there, however busy: taken for none, its program is changed
  // under it and the old one runs on. Another person's home, or another program, is not waited for.
  const holds = c.holds ?? homeHolds;
  if (!conn && target.kind === "local" && (await holds(target.port))) {
    let there = true;
    for (const end = sys.now() + BUSY_HOME_MS; !conn && there && sys.now() < end; there = !!conn || (await holds(target.port))) {
      await sys.sleep(1000);
      conn = await (c.connect ?? connect)(target);
    }
    if (!conn && there) {
      say(args.json ? JSON.stringify({ ok: false, reason: "no_answer" }) : t("status.noAnswer", { port: target.port }));
      return 1;
    }
  }
  if (args.agents) {
    // D156: the AI agents' own versions, not Ducter's.
    try {
      return await cmdUpdateAgents(c, conn);
    } finally {
      conn?.close();
    }
  }
  if (!conn) {
    // D187: a home elsewhere that doesn't answer is said, not passed off as "only this computer".
    if (target.kind === "remote" && !args.json) say(t("update.unreached", { name: target.name }));
    return direct(c, sys, say);
  }
  try {
    return await viaHome(c, conn, say, target);
  } finally {
    conn.close();
  }
}

/** A Ducter runs here: it does the work (safe point, Log), this only asks and follows. */
async function viaHome(c: UpdateCtx, conn: Conn, say: (s: string) => void, target: Target): Promise<number> {
  const { t, style, args } = c;
  conn.send({ t: "device_update", device: "local", check: true });
  await conn.next((f) => f.t === "update_result", 20_000);
  conn.send({ t: "devices" });
  const first = (await conn.next((f): f is Extract<ServerFrame, { t: "devices" }> => f.t === "devices", 20_000)) as Extract<ServerFrame, { t: "devices" }> | undefined;
  if (!first) return say(t("update.noAnswer")), 1;
  const all = rows(first.devices);
  // --check is where every computer stands (D187); updating without --all is only the home.
  const shown = args.all || args.check ? all : all.filter((r) => r.home);
  const home = all.find((r) => r.home)!;
  if (args.check) {
    if (args.json) say(JSON.stringify({ latest: home.update?.latest ?? null, checkedAt: home.update?.checkedAt ?? null, devices: shown.map((r) => ({ id: r.id, name: r.name, home: r.home, online: r.online, ...(r.update ?? {}) })), ...(args.all && first.updateAll ? { updateAll: first.updateAll } : {}) }, null, 2));
    else {
      say(formatRows(shown, t, style));
      if (args.all && first.updateAll?.offer.length) say("\n" + formatOffer(first.updateAll, t));
    }
    return 0;
  }
  // D224: --all is the home's one plan (a home from before it has no updateAll: the old way below).
  if (args.all && !args.to && first.updateAll) return updateAll(c, conn, say, target, first.updateAll);
  const to = args.to;
  // A container may not be able to put in the latest version, and still go to the one asked for: its Ducter says.
  const itself = (u?: DeviceUpdate) => u?.how === "self" || Boolean(to && u?.how === "image");
  const targets = (args.all ? all.filter((r) => !r.home && (to ? r.online && itself(r.update) : behind(r))) : []).concat(home);
  const homeNeeds = to ? compareVersions(to, home.update?.current ?? "0.0.0") !== 0 : Boolean(home.update?.available);
  if (!homeNeeds) targets.pop();
  if (!targets.length) {
    if (args.json) say(JSON.stringify({ ok: true, updated: [] }));
    else say(home.update?.how === "app" && home.update.available ? t("update.how.app") : t("update.nothing", { v: home.update?.latest ?? home.update?.current ?? "" }));
    return 0;
  }
  if (!targets.every((r) => r.home ? itself(home.update) : true) && !args.all) {
    const how = home.update?.how ?? "source";
    return say(t(home.update ? howKey(home.update) : `update.how.${how}`)), how === "self" ? 0 : 1;
  }
  if (!args.yes) {
    const names = targets.map((r) => r.name).join(", ");
    const v = to ?? home.update?.latest ?? "";
    if (!process.stdin.isTTY || args.json) return console.error(t("update.needsYes")), 2;
    if (!(await (c.ask ?? askYes)(t("update.confirm", { names, v })))) return say(t("update.cancelled")), 1;
  }
  const outcome: { name: string; ok: boolean; version?: string; reason?: UpdateReason; detail?: string }[] = [];
  for (const r of targets) {
    if (r.home && !itself(r.update)) {
      outcome.push({ name: r.name, ok: false, reason: (r.update?.how ?? "source") as UpdateReason });
      continue;
    }
    conn.send({ t: "device_update", device: r.id, ...(to ? { to } : {}) });
    const res = (await conn.next((f): f is Extract<ServerFrame, { t: "update_result" }> => f.t === "update_result" && !(f as any).update, 60_000)) as Extract<ServerFrame, { t: "update_result" }> | undefined;
    if (!res?.ok) {
      outcome.push({ name: r.name, ok: false, reason: res?.reason ?? "failed", ...(res?.detail ? { detail: res.detail } : {}) });
      if (!args.json) say(`  ${r.name}: ${reasonText(t, res?.reason, res?.detail)}`);
      continue;
    }
    if (!args.json) say(`  ${r.name}: ${t("update.phase.downloading", { v: to ?? r.update?.latest ?? "" })}`);
    if (r.home) {
      // The home restarts: its socket goes; it's back when /health names the new version.
      const v = to ?? r.update?.latest ?? "";
      const back = await homeBack(target, v, 15 * 60_000, (p) => !args.json && say(`  ${r.name}: ${t(`update.phase.${p}` as any, { v })}`), conn);
      outcome.push(back.ok ? { name: r.name, ok: true, version: v } : { name: r.name, ok: false, reason: back.reason, ...(back.detail ? { detail: back.detail } : {}) });
      continue;
    }
    let lastPhase = "";
    const d = await waitFor(conn, r.id, 15 * 60_000, (u, dv) => {
      if (u?.phase && u.phase !== lastPhase && !args.json) say(`  ${r.name}: ${t(`update.phase.${u.phase}` as any, { v: u.to ?? "" })}`);
      lastPhase = u?.phase ?? lastPhase;
      return u?.phase === "failed" || (u?.phase === "done" && dv?.state === "awake");
    });
    const u = d?.update;
    outcome.push(u?.phase === "done" ? { name: r.name, ok: true, version: d?.version ?? u.to } : { name: r.name, ok: false, reason: u?.reason ?? "failed", ...(u?.detail ? { detail: u.detail } : {}) });
  }
  if (args.json) say(JSON.stringify({ ok: outcome.every((o) => o.ok), updated: outcome }, null, 2));
  else
    for (const o of outcome) say(o.ok ? `  ${style.ok("✓")} ${o.name} · ${t("update.done", { v: o.version ?? "" })}` : `  ${o.name} · ${reasonText(t, o.reason, o.detail)}`);
  return outcome.every((o) => o.ok) ? 0 : 1;
}

// ---------- 全部更新 / Update all (D224) ----------

const itemName = (t: T, i: UpdateAllItem) => (i.kind === "ducter" ? t("update.all.ducter", { d: i.deviceName }) : t("update.all.agent", { a: harnessName(i.harness ?? ""), d: i.deviceName }));

/** One step in words: the plan's state, or the single update's own step while it runs. */
export function itemState(t: T, i: UpdateAllItem): string {
  switch (i.state) {
    case "queued":
      return t("update.all.queued");
    case "waiting":
      if (i.wait === "ducter") return t("update.all.waitDucter", { d: i.deviceName });
      return t("update.all.waiting", { n: i.busy ?? 1 });
    case "running":
      // D227: what it waits on, or started again after its computer's Ducter cut it off.
      if (i.wait === "reconnect") return t("update.all.reconnect", { d: i.deviceName });
      if (i.kind === "agent" && i.retried && (!i.phase || i.phase === "updating")) return t("update.all.retry", { v: i.to });
      return i.kind === "ducter" ? t(`update.phase.${i.phase ?? "downloading"}` as any, { v: i.to }) : t(i.phase === "checking" ? "agents.phase.checking" : i.phase === "waiting" ? "agents.phase.waiting" : "agents.phase.updating", { v: i.to });
    case "done":
      return t("update.all.done", { v: i.to });
    case "failed":
      return (i.rolledBack ? t("update.all.rolledBack", { v: i.from }) : t("update.all.failed")) + (i.reason === "no_answer" ? ` (${t("update.all.noAnswer")})` : i.reason === "interrupted" ? ` (${t("update.all.interrupted", { d: i.deviceName })})` : i.reason ? ` (${i.kind === "ducter" ? t(`update.reason.${i.reason}` as any) : i.reason}${i.detail ? `: ${i.detail}` : ""})` : "");
    case "skipped":
      return i.reason === "home" ? t("update.all.home", { d: i.detail ?? "" }) : i.reason === "offline" ? t("update.all.offline") : t("update.all.stopped");
  }
}

/** What Update all would do, in its order, and what can't be part of it. */
export function formatOffer(v: UpdateAllView, t: T): string {
  const lines = [t("update.all.list", { n: v.offer.length }), ...v.offer.map((i, n) => `  ${n + 1}. ${itemName(t, i)}  ${i.from} → ${i.to}`)];
  for (const x of v.notNow) lines.push("  " + (x.why === "offline" ? t("update.all.away", { d: x.deviceName }) : t("update.all.elsewhere", { d: x.deviceName })));
  return lines.join("\n");
}

/**
 * --all (D224): the home makes the plan and runs it; this asks, starts it, and follows its list
 * through the home's own restart (it reconnects and reads the same plan from the new home).
 */
async function updateAll(c: UpdateCtx, conn: Conn, say: (s: string) => void, target: Target, v: UpdateAllView): Promise<number> {
  const { t, style, args } = c;
  let id = v.plan && !v.plan.finishedAt ? v.plan.id : "";
  if (id) {
    if (!args.json) say(t("update.all.following"));
  } else {
    if (!v.offer.length) {
      if (args.json) say(JSON.stringify({ ok: true, updated: [], notNow: v.notNow }));
      else say(t("update.all.none") + (v.notNow.length ? "\n" + formatOffer(v, t).split("\n").slice(1).join("\n") : ""));
      return 0;
    }
    if (!args.json) say(formatOffer(v, t));
    if (!args.yes) {
      if (!process.stdin.isTTY || args.json) return console.error(t("update.needsYes")), 2;
      if (!(await (c.ask ?? askYes)(t("update.all.confirm", { n: v.offer.length })))) return say(t("update.cancelled")), 1;
    }
    conn.send({ t: "update_all", by: "cli" });
    const r = (await conn.next((f): f is Extract<ServerFrame, { t: "update_all_result" }> => f.t === "update_all_result", 30_000)) as Extract<ServerFrame, { t: "update_all_result" }> | undefined;
    if (!r) return say(t("update.noAnswer")), 1;
    if (!r.ok) {
      if (r.reason === "nothing") return say(t("update.all.none")), 0;
      if (r.reason !== "running") return say(reasonText(t, "failed", r.detail)), 1;
      if (!args.json) say(t("update.all.following"));
    }
    id = r.id ?? "";
  }
  const shown = new Map<string, string>();
  let cur: Conn | undefined = conn;
  let closed = false;
  const watchClose = (x: Conn) => void x.closed.then(() => x === cur && (closed = true));
  watchClose(conn);
  const homeName = v.offer.find((i) => i.kind === "ducter" && i.device === "local")?.deviceName ?? (target.kind === "remote" ? target.name : "Ducter");
  const end = Date.now() + 6 * 60 * 60_000;
  let asked = Date.now();
  while (Date.now() < end) {
    if (!cur || closed) {
      // The home is restarting: its socket went. Connect again and read the same plan there.
      if (!args.json && cur) say(`  ${t("update.all.back", { d: homeName })}`);
      cur = undefined;
      closed = false;
      await Bun.sleep(2000);
      const again = await (c.connect ?? ((p) => connect(p, { timeoutMs: 5000 })))(target).catch(() => undefined);
      if (!again) continue;
      cur = again;
      watchClose(again);
      again.send({ t: "devices" });
      asked = Date.now();
    }
    const f = (await cur.next((x): x is Extract<ServerFrame, { t: "devices" }> => x.t === "devices", 5000)) as Extract<ServerFrame, { t: "devices" }> | undefined;
    if (!f) {
      if (Date.now() - asked > 30_000 && !closed) (cur.send({ t: "devices" }), (asked = Date.now()));
      continue;
    }
    const p = f.updateAll?.plan;
    if (!p || (id && p.id !== id)) continue;
    id = p.id;
    for (const i of p.items) {
      const line = itemState(t, i);
      if (shown.get(i.key) === line) continue;
      shown.set(i.key, line);
      if (!args.json) say(`  ${i.state === "done" ? style.ok("✓") : i.state === "failed" ? style.bold("!") : " "} ${itemName(t, i)} · ${line}`);
    }
    if (p.finishedAt) {
      if (cur !== conn) cur.close();
      const done = p.items.filter((i) => i.state === "done").length;
      const failed = p.items.filter((i) => i.state === "failed").length;
      if (args.json) say(JSON.stringify({ ok: failed === 0, plan: p }, null, 2));
      else say(p.stopped ? t("update.all.summaryStopped", { done }) : failed ? t("update.all.summarySome", { done, failed }) : t("update.all.summary"));
      return failed ? 1 : 0;
    }
  }
  return say(t("update.noAnswer")), 1;
}

/**
 * Follows the home through its restart: phases while the socket lasts, then /health here, or for
 * a home elsewhere (whose /health tells only local callers its version) its devices frame once
 * a new socket greets.
 */
async function homeBack(target: Target, v: string, ms: number, phase: (p: string) => void, conn: Conn): Promise<{ ok: true } | Fail> {
  let last = "";
  const off = conn.on((f) => {
    if (f.t !== "devices") return;
    const u = f.devices.find((d) => d.home)?.update;
    if (u?.phase && u.phase !== last) phase((last = u.phase));
  });
  const end = Date.now() + ms;
  let failed: Fail | undefined;
  const offFail = conn.on((f) => {
    if (f.t !== "devices") return;
    const u = f.devices.find((d) => d.home)?.update;
    if (u?.phase === "failed" && u.to === v) failed = { ok: false, reason: u.reason ?? "failed", ...(u.detail ? { detail: u.detail } : {}) };
  });
  try {
    while (Date.now() < end) {
      if (failed) return failed;
      if (target.kind === "local") {
        try {
          const r = await fetch(`http://127.0.0.1:${target.port}/health`, { headers: localHeaders(), signal: AbortSignal.timeout(1500) });
          const j: any = await r.json();
          if (j?.version === v) return { ok: true };
        } catch {}
      } else {
        const again = await connect(target, { timeoutMs: 5000 }).catch(() => undefined);
        if (again) {
          again.send({ t: "devices" });
          const f = (await again.next((x): x is Extract<ServerFrame, { t: "devices" }> => x.t === "devices", 5000)) as Extract<ServerFrame, { t: "devices" }> | undefined;
          again.close();
          if (f?.devices.find((d) => d.home)?.update?.current === v) return { ok: true };
        }
      }
      await Bun.sleep(1000);
    }
    return { ok: false, reason: "health" };
  } finally {
    off();
    offFail();
  }
}

/** No Ducter answers here: a worker machine, or Ducter stopped. This process does the update. */
async function direct(c: UpdateCtx, sys: UpdateSys, say: (s: string) => void): Promise<number> {
  const { t, style, args } = c;
  const current = pkg.version;
  // D1300: in its container a line like this is never keep.py's own child; what it puts in is there for the next start.
  const box = isCompiled() ? boxOf(c.dataDir) : undefined;
  const how = box ? "self" : updateHow({ compiled: isCompiled(), platform: osPlatform(), execPath: process.execPath, image: inImage() });
  let rel: Release | undefined;
  try {
    rel = await fetchLatest(sys.fetch);
  } catch {
    if (!args.to) return say(t("update.reason.network")), 1;
  }
  const latest = rel?.version;
  const available = Boolean(latest && compareVersions(latest, current) > 0);
  const name = thisComputer();
  const row: Row = { id: "local", name, home: !existsSync(join(c.dataDir, "worker.json")), online: true, update: { current, available, how, ...(latest ? { latest } : {}), ...(available && hasNotes(rel?.notes) ? { notesBy: rel!.notes } : {}), ...(rel?.security ? { security: true } : {}) } };
  if (args.check) {
    say(args.json ? JSON.stringify({ latest: latest ?? null, devices: [{ ...row, ...row.update }] }, null, 2) : formatRows([row], t, style));
    return 0;
  }
  const to = args.to ?? latest;
  if (!to || (!args.to && !available)) return say(t("update.nothing", { v: latest ?? current })), 0;
  if (how !== "self") return say(t(`update.how.${how}` as any)), 1;
  if (!args.yes) {
    if (!process.stdin.isTTY || args.json) return console.error(t("update.needsYes")), 2;
    if (!(await (c.ask ?? askYes)(t("update.confirm", { names: name, v: to })))) return say(t("update.cancelled")), 1;
  }
  // The service runs this binary: the helper restarts it. Otherwise only the binary is swapped.
  // D690 (#280): on Windows the service is the Scheduled Task or the Run key's supervisor; the
  // helper stops the running worker and starts the new one (stopWorker), as `ducter service`
  // install does.
  const platform = osPlatform();
  const active = platform === "win32" ? false : (await sys.run(["systemctl", "--user", "is-active", "ducter.service"], { timeoutMs: 5000 })).out.trim() === "active";
  const isWorker = existsSync(join(c.dataDir, "worker.json"));
  const started = sys.now();
  const r = await runUpdate(sys, {
    dataDir: c.dataDir,
    current,
    to,
    explicit: Boolean(args.to),
    arch: osArch(),
    platform,
    execPath: process.execPath,
    role: isWorker ? "worker" : "home",
    port: c.port,
    ...(box ? { box } : {}),
    env: active ? { INVOCATION_ID: "ducter-update" } : {},
    ...(platform === "win32" ? { stopWorker: true } : {}),
    onPhase: (p) => !args.json && say(`  ${t(`update.phase.${p}` as any, { v: to })}`),
  });
  if (!r.ok) {
    say(args.json ? JSON.stringify({ ok: false, reason: r.reason, detail: r.detail ?? null }) : reasonText(t, r.reason, r.detail));
    return 1;
  }
  if (!r.restarting) {
    say(args.json ? JSON.stringify({ ok: true, version: to, restart: "yourself" }) : t(box ? "update.swapped.box" : "update.swapped", { v: to }));
    return 0;
  }
  // Wait for the helper's outcome (it restarts the service and checks it). D699: the
  // helper's own health wait is HEALTH_WAIT_MS; give it that plus a minute to write the result.
  const end = sys.now() + HEALTH_WAIT_MS + 60_000;
  while (sys.now() < end) {
    const res = readResult(c.dataDir);
    if (res && res.to === to && Date.parse(res.at) >= started - 1000) {
      say(args.json ? JSON.stringify({ ok: res.ok, version: res.ok ? to : res.from, ...(res.reason ? { reason: res.reason } : {}), ...(res.rolledBack ? { rolledBack: true } : {}) }) : res.ok ? t("update.done", { v: to }) : t("update.rolledBack", { v: res.from, why: reasonText(t, res.reason, res.detail) }));
      return res.ok ? 0 : 1;
    }
    await sys.sleep(1000);
  }
  return say(t("update.noAnswer")), 1;
}

async function askYes(q: string): Promise<boolean> {
  const a = (prompt(q) ?? "").trim().toLowerCase();
  return a === "y" || a === "yes" || a === "好" || a === "是";
}
