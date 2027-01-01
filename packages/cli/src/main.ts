#!/usr/bin/env bun
// `ducter`: the one command a person runs. up · open · doctor · status · version.
import { keyRoutes } from "@ducter/protocol/src/key-routes.ts";
import { preparePi } from "./key-cmd.ts";
import { appendFileSync, existsSync, mkdirSync, openSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { cmdHold, homeHolders, stopHolders } from "./hold.ts";
import { cmdUpdater } from "./updater.ts";
import pkg from "../package.json" with { type: "json" };
import { parseArgs, type Args } from "./args.ts";
import { launchDesktop, planDesktop, sourceRepoRoot, type Launched } from "./desktop.ts";
import { ROOT_FIX, ansiStyle, formatBlocked, formatReport, formatSummary, realHost, runDoctor, width, type DoctorReport, type Host, type Style } from "./doctor.ts";
import { cleanName, readPersonaFile, removeOldHints, writePersonaFile } from "./firstrun.ts";
import { commandsFor, commandWith, detectLocale, translator, type T } from "./i18n.ts";
import { cmdAnswer, cmdOpenTask, cmdSay, cmdTail, cmdTask, notReached, type TalkCtx } from "./talk.ts";
import { cmdGit } from "./git-cmd.ts";
import { commandClass, homeJson, hostOf, resolveTarget, writeHome, type Target } from "./home.ts";
import { cliChecks, cmdConnect, cmdDevicesAt, cmdDisconnect, cmdPairAt, targetLine } from "./homecmds.ts";
import { realpathSync } from "node:fs";
import { fetchSnapshot, formatSnapshot, called, pickToAct, taskAction, toMerge } from "./status.ts";
import { cmdAbility, cmdBrowser } from "./browser-cmd.ts";
import { cmdProactive } from "./proactive-cmd.ts";
import { cmdRepairs } from "./repairs-cmd.ts";
import { cmdProfile } from "./profile-cmd.ts";
import { cmdUsage } from "./usage-cmd.ts";
import { cmdWorktrees } from "./worktrees-cmd.ts";
import { cmdKeep } from "./keep-cmd.ts";
import { cmdAuto } from "./auto-cmd.ts";
import { cmdDevices, cmdPair, cmdService, ducterCommand, fetchPublicIp, isLoopback, publicUrl, selfCommand } from "./remote.ts";
import { cmdAnywhere } from "./anywhere-cmd.ts";
import { stopSavedTunnel } from "@ducter/core/src/anywhere.ts";
import { caddyfileFor, cmdDomain, realDomainSys, removeDucterSite } from "./domain.ts";
import { cmdTailscale, detectTailnet, realTailscaleSys } from "./tailscale.ts";
import { cmdReach } from "./reach-cmd.ts";
import { cmdWorker, pickWay } from "./worker.ts";
import { sayImageReady } from "./image-log.ts";
import { cmdUpdate } from "./update.ts";
import { startOver } from "./start-over.ts";
import { agentLabel, executeUninstall, formatPlan, planUninstall } from "./uninstall.ts";
import { moveStand, settleMove } from "@ducter/core/src/move-state.ts";
import { cmdBackup } from "./backup-cmd.ts";
import { bundleItem, cmdMove, planMove, standText } from "./move.ts";
import { EXIT_OLDER, NewerLog } from "@ducter/core/src/log.ts";
import { pidAlive } from "@ducter/core/src/move-state.ts";
import { readAlive } from "@ducter/core/src/update.ts";
import { cmdImport, isExportPath } from "./import.ts";
import { cmdPlugin } from "./plugin-cmd.ts";
import { cmdPartner } from "./partner-kit-cmd.ts";
import { cmdTake, ducterHereBy } from "./take-cmd.ts";
import { createLocalAgents } from "@ducter/core/src/local-agents/index.ts";
import { osText, versionsText, writeReport } from "./report.ts";
import { parentPid, watchParent } from "./parent.ts";
import { scriptedRunnerModule } from "./scripted.ts";
import { installWinOutput } from "./win-output.ts";
import { thisComputer } from "@ducter/core/src/this-computer.ts";
import { openDeviceAuth } from "@ducter/core/src/auth.ts";
import { probeHarnesses } from "@ducter/core/src/harness-probe.ts";
import { cmdKey } from "./key-cmd.ts";
import { harnessName } from "@ducter/protocol";
import { inImage } from "@ducter/protocol/src/image.ts";
import { whichNow } from "@ducter/protocol/src/which.ts";

declare const DUCTER_COMMIT: string | undefined; // set by build.sh via --define

export const DOCTOR_MARKER = ".doctor-passed";

export function versionLine(compiled: boolean): string {
  const commit = typeof DUCTER_COMMIT === "string" ? DUCTER_COMMIT : "dev";
  return `ducter ${pkg.version} (${commit}, bun ${Bun.version}${compiled ? ", single binary" : ""}, ${process.platform}-${process.arch})`;
}

export function helpText(t: T): string {
  const cmd = (name: string, desc: string) => `  ${name.padEnd(10)}${desc}`;
  // Wide enough for the longest option (--include-conversation ran into its text).
  const opt = (name: string, desc: string) => `  ${name.padEnd(24)}${desc}`;
  return [
    t("help.usage"),
    "",
    t("help.commands"),
    cmd("up", t("help.up")),
    cmd("open", t("help.open")),
    cmd("doctor", t("help.doctor")),
    cmd("status", t("help.status")),
    cmd("merge", t("help.merge")),
    cmd("undo", t("help.undo")),
    cmd("task", t("help.task")),
    cmd("say", t("help.say")),
    cmd("tail", t("help.tail")),
    cmd("git login", t("help.git")),
    cmd("answer", t("help.answer")),
    cmd("version", t("help.version")),
    cmd("pair", t("help.pair")),
    cmd("devices", t("help.devices")),
    cmd("connect", t("help.connect")),
    cmd("disconnect", t("help.disconnect")),
    cmd("ability", t("help.ability")),
    cmd("browser", t("help.browser")),
    cmd("proactive", t("help.proactive")),
    cmd("repairs", t("help.repairs")),
    cmd("profile", t("help.profile")),
    cmd("usage", t("help.usageCmd")),
    cmd("worktrees", t("help.worktrees")),
    cmd("auto", t("help.auto")),
    cmd("take", t("help.take")),
    cmd("service", t("help.service")),
    cmd("anywhere", t("help.anywhere")),
    cmd("tailscale", t("help.tailscale")),
    cmd("reach", t("help.reach")),
    cmd("domain", t("help.domain")),
    cmd("worker", t("help.worker")),
    cmd("move", t("help.move")),
    cmd("backup", t("help.backup")),
    cmd("import", t("help.import")),
    cmd("plugin", t("help.plugin")),
    cmd("partner", t("help.partner")),
    cmd("uninstall", t("help.uninstall")),
    cmd("report", t("help.report")),
    cmd("update", t("help.update")),
    "",
    t("help.options"),
    opt("--port <n>", t("help.port")),
    opt("--data-dir <dir>", t("help.dataDir")),
    opt("--no-desktop", t("help.noDesktop")),
    opt("--headless", t("help.headless")),
    opt("--host <addr>", t("help.host")),
    opt("--worker", t("help.pairWorker")),
    opt("--service", t("help.workerService")),
    opt("--repo <dir>", t("help.repo")),
    opt("--agent <name>", t("help.agent")),
    opt("--effort <level>", t("help.effort")),
    opt("--base <branch>", t("help.base")),
    opt("--timeout <s>", t("help.timeout")),
    opt("--json", t("help.json")),
    opt("--verbose", t("help.verbose")),
    opt("--local", t("help.local")),
    opt("--home <address>", t("help.homeFlag")),
    opt("--remove", t("help.remove")),
    opt("--print", t("help.print")),
    opt("--no-dns-check", t("help.noDnsCheck")),
    opt("--all", t("help.all")),
    opt("--dry-run", t("help.dryRun")),
    opt("--yes", t("help.yes")),
    opt("--check", t("help.check")),
    opt("--to <version>", t("help.to")),
    opt("--plan", t("help.plan")),
    opt("--bundle <file>", t("help.bundle")),
    opt("--receive <file>", t("help.receive")),
    opt("--listen", t("help.listen")),
    opt("--unfreeze", t("help.unfreeze")),
    opt("--passphrase-stdin", t("help.passphrase")),
    opt("--include-conversation", t("help.includeConversation")),
    opt("--out <dir>", t("help.out")),
  ].join("\n");
}

/** Bun's os.userInfo() reads $SHELL/$USER; under launchd or a stripped env they may be unset (research/18). */
function fixEnv() {
  // D684 (#270): Windows has no POSIX login shell and no /usr/bin/id. A normal Windows logon
  // sets USERNAME (and maybe USERPROFILE), not USER; leave SHELL alone rather than point it at a
  // /bin/sh that isn't there (and never run a login shell from the worker there).
  if (process.platform === "win32") {
    if (!process.env.USER) process.env.USER = process.env.LOGNAME = process.env.USERNAME ?? "";
    // A Task Scheduler process may have no HOME at all (an SSH session does): give it the usual
    // profile folder, so a tool that reads HOME finds the person instead of failing silently.
    if (!process.env.HOME) process.env.HOME = process.env.USERPROFILE ?? "";
    return;
  }
  if (!process.env.SHELL?.startsWith("/")) process.env.SHELL = process.platform === "darwin" ? "/bin/zsh" : "/bin/sh";
  if (!process.env.USER) {
    const r = Bun.spawnSync(["/usr/bin/id", "-un"], { stdout: "pipe", stderr: "ignore" });
    const u = r.stdout.toString().trim();
    if (u) process.env.USER = process.env.LOGNAME = u;
  }
}

/**
 * D684 (#270): a Scheduled Task and the Run key have no console, so everything this process
 * prints must also land in the log, flushed. Bun's console writes past a patched
 * process.stdout.write (VERIFIED live: the log file appeared but stayed empty), so the console
 * methods themselves are replaced too. The first line names the version, pid, argv, cwd and
 * which of Windows' own environment variables are present — so a worker that exits at once under
 * the task says why instead of dying silent. The `exit` and uncaught handlers flush the reason.
 */
function setupLog(file: string): (s: string) => void {
  mkdirSync(dirname(file), { recursive: true });
  const fd = openSync(file, "a");
  const append = (s: string) => {
    try {
      writeSync(fd, s);
    } catch {}
  };
  const line = (s: string) => append(s.endsWith("\n") ? s : s + "\n");
  const textOf = (a: unknown): string =>
    a instanceof Error ? (a.stack ?? String(a))
    : typeof a === "string" ? a
    : (() => {
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      })();
  const wrap = (orig?: (...a: unknown[]) => void) => (...a: unknown[]) => {
    append(a.map(textOf).join(" ") + "\n");
    try {
      orig?.(...a);
    } catch {}
  };
  line(`ducter ${pkg.version} (${process.platform}-${process.arch}, pid ${process.pid}) ${process.argv.join(" ")}`);
  line(`cwd ${process.cwd()}`);
  for (const k of ["USERPROFILE", "APPDATA", "LOCALAPPDATA", "HOMEDRIVE", "HOMEPATH", "Path", "SystemRoot", "COMSPEC", "PATHEXT", "USERNAME", "COMPUTERNAME", "USERDOMAIN", "HOME", "SHELL", "TEMP", "TMP"]) {
    line(`${k}=${process.env[k] === undefined ? "<unset>" : process.env[k]}`);
  }
  console.log = wrap(console.log);
  console.info = wrap(console.info);
  console.warn = wrap(console.warn);
  console.error = wrap(console.error);
  const streamWrite = (stream: { write(c: unknown): boolean }) => {
    // Capture the write as it is now: assigning the wrapper below would otherwise make this call
    // itself (the same object's `write` is replaced), which is how redirected worker output hung.
    const original = stream.write.bind(stream);
    return (chunk: unknown) => {
      append(typeof chunk === "string" ? chunk : chunk instanceof Uint8Array ? new TextDecoder().decode(chunk) : textOf(chunk));
      try {
        return original(chunk);
      } catch {
        return true;
      }
    };
  };
  (process.stdout as unknown as { write(c: unknown): boolean }).write = streamWrite(process.stdout);
  (process.stderr as unknown as { write(c: unknown): boolean }).write = streamWrite(process.stderr);
  process.on("unhandledRejection", (r) => line(`unhandled rejection: ${textOf(r)}`));
  process.on("uncaughtException", (e) => {
    line(`uncaught exception: ${textOf(e)}`);
    process.exit(1);
  });
  process.on("exit", (code) => line(`exit ${code}`));
  return line;
}

/**
 * D684 (#270): the HKCU Run-key fallback has no task to restart it. This parent restarts the
 * worker after a non-zero exit (10 s backoff) and stops on 0, which is how a refused worker exits.
 */
async function keepWorker(compiled: boolean, argv: string[]): Promise<number> {
  const childArgv = argv.filter((a) => a !== "--keep");
  // D684: the Run-key fallback records the supervisor's own pid here, so `service status` can
  // say whether the worker is running now and `service uninstall` can taskkill /T the tree it
  // started (the child alone would be restarted by this loop).
  const at = childArgv.indexOf("--data-dir");
  const dataDir = process.env.DUCTER_DATA_DIR ?? (at >= 0 && childArgv[at + 1] ? childArgv[at + 1]! : join(homedir(), ".ducter"));
  const pidFile = join(dataDir, "worker.pid");
  const writePid = () => {
    try {
      mkdirSync(dirname(pidFile), { recursive: true });
      writeFileSync(pidFile, String(process.pid) + "\n");
    } catch {}
  };
  for (;;) {
    writePid();
    const child = Bun.spawn([...selfCommand(compiled), ...childArgv], { env: process.env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    const pump = async (s: ReadableStream<Uint8Array>, out: NodeJS.WriteStream) => {
      const r = s.getReader();
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        out.write(value);
      }
    };
    const [code] = await Promise.all([child.exited, pump(child.stdout, process.stdout), pump(child.stderr, process.stderr)]);
    if (code === 0) return 0;
    await Bun.sleep(10_000);
  }
}

/** What a person opens: the web app this Ducter serves (the ws address is for clients). */
export const appUrl = (port: number) => `http://127.0.0.1:${port}/app`;

const tilde = (p: string) => (p.startsWith(homedir()) ? "~" + p.slice(homedir().length) : p);

function box(title: string, rows: [string, string][], style: Style): string {
  const w = Math.max(...rows.map(([k]) => width(k))) + 3;
  return [`  ${style.ok("●")} ${style.bold(title)}`, ...rows.map(([k, v]) => `    ${k}${" ".repeat(w - width(k))}${v}`)].join("\n");
}

interface Ctx {
  args: Args;
  t: T;
  style: Style;
  host: Host;
  port: number;
  dataDir: string;
  /** Where a home command goes (D147): the Ducter the CLI follows, else this machine's. */
  target: Target;
}

const remoteAt = (ctx: Ctx) => (ctx.target.kind === "remote" ? ctx.target : undefined);

async function cmdDoctor(ctx: Ctx): Promise<number> {
  const report = await runDoctor(ctx.host, ctx.t, { port: ctx.port, dataDir: ctx.dataDir });
  // D147: which Ducter the command line follows, and whether this ducter updates with the app.
  let real = process.execPath;
  try {
    real = realpathSync(real);
  } catch {}
  const appCli = ["/Applications/Ducter.app", join(homedir(), "Applications", "Ducter.app")].map((a) => join(a, "Contents", "Helpers", "ducter")).find((p) => existsSync(p));
  report.checks.push(...cliChecks(ctx.t, { dataDir: ctx.dataDir, realExecPath: real, compiled: ctx.host.compiled, platform: process.platform, appInstalled: Boolean(appCli), ...(appCli ? { appCli } : {}) }));
  // D440: nothing to think with: the Mac's first run shows the fastest ways to a key from here.
  if (ctx.args.json) console.log(JSON.stringify(report.harnessReady ? report : { ...report, keyRoutes: keyRoutes({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, lang: detectLocale() }) }, null, 2));
  else console.log(formatReport(report, ctx.t, ctx.style, { verbose: !!ctx.args.verbose }));
  if (report.ok) writeFileSync(join(ctx.dataDir, DOCTOR_MARKER), new Date().toISOString());
  return report.ok ? 0 : 1;
}

async function cmdStatus(ctx: Ctx): Promise<number> {
  const snap = await fetchSnapshot(ctx.target);
  if (!snap) {
    if (ctx.args.json) console.log(JSON.stringify({ running: false, home: homeJson(ctx.target) }));
    else console.log(await notReached(ctx.t, ctx.target));
    return 1;
  }
  console.log(ctx.args.json ? JSON.stringify({ ...snap, home: homeJson(ctx.target) }, null, 2) : formatSnapshot(snap, ctx.t, ctx.style));
  return 0;
}

/** `ducter merge <part of a title>`: the same Merge the app's button does, for one finished task. */
async function cmdMerge(ctx: Ctx): Promise<number> {
  const { t } = ctx;
  const name = (ctx.args.rest ?? []).join(" ").trim();
  if (!name) return console.log(t("merge.usage")), 2;
  const snap = await fetchSnapshot(ctx.target);
  if (!snap) return console.log(await notReached(t, ctx.target)), 1;
  const found = pickToAct(snap.onHand.tasks, name, toMerge);
  if (found.many) return console.log(t("merge.many", { name, titles: found.many.map((c) => called(c, t.lang)).join(" · ") })), 1;
  if (!found.task) return console.log(t("merge.none", { name })), 1;
  const r = await taskAction(ctx.target, found.task.taskId, "merge");
  if (!r) return console.log(remoteAt(ctx) ? await notReached(t, ctx.target) : t("merge.failed", { port: ctx.port })), 1;
  if (ctx.args.json) console.log(JSON.stringify({ ...r, home: homeJson(ctx.target) }, null, 2));
  else console.log(r.message ?? "");
  return r.ok ? 0 : 1;
}

/** `ducter undo <part of a title>` (D142): the app's 改回去 / Undo all changes for a folder task.
 *  A folder changed since the task finished says what would be lost; --yes goes ahead. */
async function cmdUndo(ctx: Ctx): Promise<number> {
  const { t } = ctx;
  const name = (ctx.args.rest ?? []).join(" ").trim();
  if (!name) return console.log(t("undo.usage")), 2;
  const snap = await fetchSnapshot(ctx.target);
  if (!snap) return console.log(await notReached(t, ctx.target)), 1;
  const found = pickToAct(snap.onHand.tasks, name, (c) => c.place.kind === "folder" && c.folder?.undo === "open");
  if (found.many) return console.log(t("merge.many", { name, titles: found.many.map((c) => called(c, t.lang)).join(" · ") })), 1;
  if (!found.task) return console.log(t("undo.none", { name })), 1;
  const r = await taskAction(ctx.target, found.task.taskId, "undo", 5 * 60_000, ctx.args.yes ? { force: true } : {});
  if (!r) return console.log(remoteAt(ctx) ? await notReached(t, ctx.target) : t("undo.failed", { port: ctx.port })), 1;
  if (ctx.args.json) console.log(JSON.stringify({ ...r, home: homeJson(ctx.target) }, null, 2));
  else console.log(r.message ?? "", r.confirm ? `\n${t("undo.confirm")}` : "");
  return r.ok ? 0 : 1;
}

/** The AI agents on this machine that outlive Ducter (pi ships inside it): what Remove may
 *  promise stays. A failed probe says nothing rather than guessing. */
async function installedAgents(dataDir: string): Promise<{ name: string; harness: string; signedIn: boolean }[] | undefined> {
  const host = realHost();
  try {
    const found = await probeHarnesses({
      exec: async (argv, ms) => {
        const r = await host.run(argv, ms);
        return { code: r.code, out: r.stdout, ...(r.timedOut ? { timedOut: true } : {}) };
      },
      which: (c) => host.which(c),
      dataDir,
    });
    return found.filter((h) => h.harness !== "pi" && h.installed).map((h) => ({ name: harnessName(h.harness), harness: h.harness, signedIn: h.loggedIn }));
  } catch {
    return undefined;
  }
}

async function cmdUninstall(ctx: Ctx): Promise<number> {
  const { t, args } = ctx;
  const home = homedir();
  const label = agentLabel(process.env, process.execPath);
  const agents = await installedAgents(ctx.dataDir);
  const sys = realDomainSys();
  const cfPath = args.all ? await caddyfileFor(sys) : undefined;
  const cfText = cfPath ? sys.read(cfPath) : undefined;
  const caddyfile = cfPath && cfText !== undefined ? { path: cfPath, text: cfText } : undefined;
  const plan = planUninstall({ home, dataDir: ctx.dataDir, platform: process.platform, agentLabel: label, execPath: process.execPath, all: Boolean(args.all), fromApp: process.env.DUCTER_FROM_APP === "1", t, agents, caddyfile });
  const { repos: _repos, ...shown } = plan;
  if (args.dryRun) {
    console.log(args.json ? JSON.stringify(shown, null, 2) : formatPlan(plan, t, home));
    return 0;
  }
  if (args.all && !args.yes) {
    if (!process.stdin.isTTY || args.json) {
      console.error(t("uninstall.needsYes"));
      return 2;
    }
    console.log(formatPlan(plan, t, home) + "\n");
    const answer = (prompt(t("uninstall.confirm")) ?? "").trim();
    if (answer !== "remove" && answer !== "删除") {
      console.log(t("uninstall.cancelled"));
      return 1;
    }
  }
  const res = await executeUninstall(plan, {
    label,
    port: ctx.port,
    t,
    runner: {
      uid: process.getuid?.() ?? 0,
      run: (cmd) => ctx.host.run(cmd, 15_000),
      stopTunnel: (dir) => stopSavedTunnel(dir), // D228
      stopHolders,
      removeCaddySite: async (path) => {
        const r = await removeDucterSite(sys, path);
        return r.error ? { ok: false, error: r.error === "root" ? "needs root: sudo ducter domain --remove" : r.error } : { ok: true };
      },
      healthy: async (p) => (await ctx.host.port(p)) === "ducter",
    },
  });
  if (args.json) console.log(JSON.stringify(res, null, 2));
  else {
    if (!args.all || args.yes) console.log(formatPlan(plan, t, home) + "\n");
    for (const f of res.failed) console.log(t("uninstall.failed", f));
    for (const w of res.warnings) if (w.id === "running-elsewhere") console.log(w.detail);
    console.log(t("uninstall.done", { n: res.removed.length }));
  }
  return res.failed.length || res.warnings.some((w) => w.id === "running-elsewhere") ? 1 : 0;
}

async function cmdReport(ctx: Ctx): Promise<number> {
  const { t, args } = ctx;
  const doctor = await runDoctor(ctx.host, t, { port: ctx.port, dataDir: ctx.dataDir });
  const res = writeReport({
    dataDir: ctx.dataDir,
    out: args.out,
    home: homedir(),
    includeConversation: Boolean(args.includeConversation),
    doctor,
    versions: versionsText({ versionLine: versionLine(ctx.host.compiled), env: process.env, os: osText(process.platform) }),
    locale: detectLocale(),
    fromApp: Boolean(process.env.DUCTER_APP_VERSION) || process.env.DUCTER_FROM_APP === "1",
  });
  if (args.json) console.log(JSON.stringify(res, null, 2));
  else {
    console.log(t("report.wrote", { dir: tilde(res.dir) }));
    for (const f of res.files) console.log(`  ${f.name}  ${f.bytes} B`);
    console.log("\n" + t("report.issue") + "\n" + res.issueUrl);
  }
  return 0;
}

/** What the talking commands (talk.ts) need from this run. */
function talk(ctx: Ctx): TalkCtx {
  const a = ctx.args;
  return {
    t: ctx.t,
    style: ctx.style,
    port: ctx.port,
    target: ctx.target,
    json: a.json,
    rest: a.rest ?? [],
    ...(a.repo ? { repo: a.repo } : {}),
    ...(a.agent ? { agent: a.agent } : {}),
    ...(a.effort ? { effort: a.effort } : {}),
    ...(a.base ? { base: a.base } : {}),
    ...(a.timeout ? { timeoutS: a.timeout } : {}),
    cmd: commandWith({ port: a.port, dataDir: a.dataDir ? resolve(a.dataDir) : undefined }),
  };
}

function desktopPlan(ctx: Ctx) {
  return planDesktop({
    env: process.env,
    execPath: process.execPath,
    compiled: ctx.host.compiled,
    repoRoot: sourceRepoRoot(ctx.host.compiled),
    exists: existsSync,
    which: (c) => whichNow(c),
  });
}

async function cmdOpen(ctx: Ctx): Promise<number> {
  // `ducter open <part of a title or id>` (D128): show that task in the app.
  if (ctx.args.rest?.length) return cmdOpenTask(talk(ctx));
  // Following a Ducter elsewhere (D147): the app connects there by itself; nothing runs here.
  if (!remoteAt(ctx) && (await ctx.host.port(ctx.port)) !== "ducter") {
    console.log(ctx.t("open.notRunning"));
    return 1;
  }
  const plan = desktopPlan(ctx);
  if (plan.kind === "none") {
    console.log(ctx.t("open.none"));
    return 1;
  }
  const r = await launchDesktop(plan, { port: ctx.port, dataDir: ctx.dataDir, onBuild: () => console.log(ctx.t("up.desktop.building")) });
  if (!r || "error" in r) {
    console.log(ctx.t("up.desktop.failed", { reason: r ? r.error : "?" }));
    return 1;
  }
  r.proc.unref();
  return 0;
}

/** design/move.md §5a: on the home's port while this folder may not run. "home": now it may. */
async function standIn(ctx: Ctx): Promise<number | "home"> {
  const { t, dataDir } = ctx;
  const { standAway } = await import("@ducter/core/src/move-away.ts");
  let away: ReturnType<typeof standAway>;
  try {
    const partner = readPersonaFile(dataDir)?.name;
    away = standAway({ dataDir, host: process.env.DUCTER_HOST || "127.0.0.1", port: ctx.port, version: pkg.version, self: selfCommand(ctx.host.compiled), stopSessions: () => stopHolders(dataDir), ...(partner ? { partner } : {}), entered: () => console.log(standText(t, dataDir)) });
  } catch (e) {
    console.log(`${standText(t, dataDir)}\n${t("move.portTaken", { detail: (e as Error).message })}`);
    return 1;
  }
  // A home that was killed left its agents' sessions running, and this folder may not work any more.
  void stopHolders(dataDir).catch(() => {});
  const stop = () => away.stop();
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const home = await away.done;
  process.off("SIGINT", stop);
  process.off("SIGTERM", stop);
  if (!home) process.exit(0);
  return "home";
}

async function cmdUp(ctx: Ctx): Promise<number | "running"> {
  const { t, style } = ctx;
  // Started by Ducter.app: stop when the app goes away (quit, crash), like any child of it.
  const parent = parentPid(process.env);
  if (parent) watchParent(parent, () => process.kill(process.pid, "SIGTERM"));
  // D1210: a folder being sent or let go of is nobody's home. D1211: one that was let in beside it takes its
  // place first, unless a Ducter still runs in it (that one does it as soon as it has stopped).
  if ((await ctx.host.port(ctx.port)) !== "ducter") settleMove(ctx.dataDir);
  while (moveStand(ctx.dataDir) !== "home") {
    const stood = await standIn(ctx);
    if (stood !== "home") return stood;
    settleMove(ctx.dataDir);
  }
  const state = await ctx.host.port(ctx.port);
  if (state === "ducter") {
    const snap = await fetchSnapshot(ctx.port);
    console.log(t("up.already", { name: snap?.personaName ?? "Ducter", url: appUrl(ctx.port) }));
    if (ctx.args.desktop) await cmdOpen(ctx);
    return 0;
  }
  // Doctor runs on the first `up`, and again whenever something looks off (port taken).
  let firstReport: DoctorReport | undefined;
  // The container image brings what a start needs; its log says one thing, plainly (image-log.ts).
  if (state === "busy" || (!ctx.host.image && !existsSync(join(ctx.dataDir, DOCTOR_MARKER)))) {
    if (state !== "busy") console.log(t("up.firstRun") + "\n");
    const report = await runDoctor(ctx.host, t, { port: ctx.port, dataDir: ctx.dataDir });
    if (report.ok) {
      // A ready Mac gets one line; the full table stays in `ducter doctor`.
      console.log(formatSummary(report, t, style) + "\n");
      writeFileSync(join(ctx.dataDir, DOCTOR_MARKER), new Date().toISOString());
      firstReport = report;
    } else if (ctx.args.headless && state !== "busy") {
      // A server keeps running with nothing signed in: the user pairs a device and signs in later.
      console.log(formatReport(report, t, style, { closing: false }) + "\n");
      console.log(t("headless.notReady") + "\n");
    } else if (state !== "busy" && onlyNoAgent(report)) {
      // The first hour (research/264): a bare computer has no AI agent yet, and that is the one
      // thing missing. The window installs one or takes a key (D440), so Ducter starts and says so;
      // it never stops at a curl line the person may not know what to do with.
      console.log(formatBlocked(report, t, style) + "\n");
      console.log("  " + t("up.noAgent") + "\n");
    } else {
      // Only what blocks, each with its one fix.
      console.log(formatBlocked(report, t, style) + "\n");
      // The lines shown: with no agent, the agents are one sentence, not a line to run.
      const n = report.checks.filter((k) => k.required && k.status !== "ok" && !(!report.harnessReady && (k.id === "claude" || k.id === "codex"))).length;
      console.log(t(n === 1 ? "up.blocked" : "up.blocked.many"));
      return 1;
    }
  }

  // D204: no first-run repo scan any more; the old hints file goes.
  removeOldHints(ctx.dataDir);
  await nameOnFirstRun(ctx, firstReport);

  // A server's logs belong in its journal; in front of a person they go to ducter.log.
  if (!ctx.args.headless) quietCoreLogs(ctx.dataDir);
  console.log(style.dim(t("up.starting", { name: process.env.DUCTER_PERSONA_NAME || "Ducter" })));
  // String-literal imports so `bun build --compile` bundles them; core's own path-based loader
  // can't be bundled. A module that fails to load falls back to core's stub.
  const [runnerMod, partnerMod, coreMain] = await Promise.all([
    import("@ducter/runner").catch(() => undefined),
    import("@ducter/partner").catch(() => undefined),
    import("@ducter/core/src/main.ts"),
  ]);
  // Demo / e2e mode: canned model words over the real tools (scripted.ts). Says so in every reply.
  const holders = homeHolders({ dataDir: ctx.dataDir, port: ctx.port });
  const own = runnerMod && holders ? { ...runnerMod, createRunner: ((core, opts) => runnerMod.createRunner(core, { ...opts, holders })) as typeof runnerMod.createRunner } : runnerMod;
  // Ctrl-C is the person stopping Ducter: its sessions stop with it (D1103). An update or a service restart is a SIGTERM.
  if (holders) process.on("SIGINT", () => void stopHolders(ctx.dataDir));
  const runner = own && process.env.DUCTER_SCRIPTED_MODEL === "1" ? scriptedRunnerModule(own) : own;
  const booted = await coreMain.main({
    runner,
    partner: partnerMod,
    self: selfCommand(ctx.host.compiled),
    stopSessions: () => stopHolders(ctx.dataDir),
    // Sent to another computer (D1210): the same process (a service or a container keeps it) starts
    // over as the one that says where it went, with nothing of the home left in it.
    stoodDown: () => {
      try {
        startOver([...selfCommand(ctx.host.compiled), "up", "--headless", "--no-desktop"]);
      } catch (e) {
        console.error("[ducter]", (e as Error).message);
      }
      process.exit(1); // no such thing on this system: its service starts it again
    },
  });
  const { core } = booted;

  let desktop: Launched | undefined;
  let desktopLine: string;
  const plan = ctx.args.desktop ? desktopPlan(ctx) : ({ kind: "none" } as const);
  if (!ctx.args.desktop) desktopLine = t("up.desktop.off");
  else if (plan.kind === "none") desktopLine = t("up.desktop.none", { url: appUrl(core.port) });
  else {
    const r = await launchDesktop(plan, { port: core.port, dataDir: core.dataDir, onBuild: () => console.log(style.dim(t("up.desktop.building"))) });
    if (r && !("error" in r)) {
      desktop = r;
      desktopLine = t("up.desktop.open");
    } else desktopLine = t("up.desktop.failed", { reason: r && "error" in r ? r.error : "?" });
  }

  const name = core.persona.name;
  if (ctx.host.image) {
    sayImageReady({ t, name, port: core.port, dataDir: core.dataDir });
    return "running";
  }
  if (ctx.args.headless) {
    printHeadless(ctx, name, core.port);
    return "running";
  }
  console.log(
    "\n" +
      box(t("up.ready", { name }), [
        [t("up.where"), t("up.where.value", { dir: tilde(core.dataDir) })],
        // Core doesn't wait for Mem (~6 s); "loading" means nmem answered slowly, not that it's missing.
        [t("up.memory"), booted.identitySource === "off" ? t("up.memory.off") : booted.identitySource === "nowledge-mem" ? t("up.memory.mem") : booted.identitySource === "loading" ? t("up.memory.loading") : t("up.memory.default")],
        [t("up.desktop"), desktopLine],
        ...(desktop ? [] : ([[t("up.address"), appUrl(core.port)]] as [string, string][])),
        [t("up.reach"), t("up.reach.value")],
      ], style) +
      "\n\n  " +
      t(desktop ? "up.hint" : "up.hintNoDesktop", { name }) +
      "\n",
  );

  let stopping = false;
  const stopDesktop = () => {
    stopping = true;
    try {
      desktop?.proc.kill();
    } catch {}
  };
  process.on("SIGINT", () => {
    if (!stopping) console.log("\n" + style.dim(t("up.stopping", { name })));
    stopDesktop();
  });
  process.on("SIGTERM", stopDesktop);
  process.on("exit", stopDesktop);
  void desktop?.exited.then(() => {
    if (!stopping) console.log(style.dim(t("up.desktop.closed", { name })));
  });
  return "running"; // core's own signal handlers stop the process
}

/** Nothing blocks but having no AI agent to think with (the window offers both ways to one). */
export function onlyNoAgent(r: DoctorReport): boolean {
  const blocking = r.checks.filter((k) => k.required && k.status !== "ok");
  return !r.harnessReady && blocking.length > 0 && blocking.every((k) => k.id === "claude" || k.id === "codex");
}

/**
 * The one optional question of the first run: the partner's name. Asked only in a terminal,
 * only once, and not when Nowledge Mem is connected (the identity there already has a name).
 * A name saved earlier applies to every later `up` unless DUCTER_PERSONA_NAME is set.
 */
async function nameOnFirstRun(ctx: Ctx, firstReport: DoctorReport | undefined) {
  const saved = readPersonaFile(ctx.dataDir);
  const memOk = firstReport?.checks.some((k) => k.id === "nmem" && k.status === "ok");
  if (!saved && firstReport && !memOk && !process.env.DUCTER_PERSONA_NAME && process.stdin.isTTY && process.stdout.isTTY) {
    const answer = cleanName((await ask("  " + ctx.t("name.ask", { name: "Ducter" }))) ?? "");
    const name = answer && answer.toLowerCase() !== "ducter" ? answer : undefined;
    try {
      writePersonaFile(ctx.dataDir, { ...(name ? { name } : {}), askedAt: new Date().toISOString() });
    } catch {}
    if (name) console.log("  " + ctx.style.ok(ctx.t("name.set", { name })));
    console.log("");
  }
  const name = readPersonaFile(ctx.dataDir)?.name;
  if (name && !process.env.DUCTER_PERSONA_NAME) process.env.DUCTER_PERSONA_NAME = name;
}

/** One line from the terminal; undefined on Ctrl-D. */
async function ask(prompt: string): Promise<string | undefined> {
  const { createInterface } = await import("node:readline");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    let answered = false;
    rl.question(prompt, (a) => {
      answered = true;
      resolve(a); // before close(): close fires synchronously and would resolve undefined
      rl.close();
    });
    rl.on("close", () => {
      if (!answered) process.stdout.write("\n");
      resolve(undefined);
    });
  });
}

/**
 * Core prints its own "[ducter] ..." bring-up lines (English, addresses, paths). In front of a
 * person they are noise, so `up` sends them to <dataDir>/ducter.log; warnings and errors still
 * show, and go to the log too.
 */
function quietCoreLogs(dataDir: string) {
  const file = join(dataDir, "ducter.log");
  const write = (level: string, args: unknown[]) => {
    try {
      appendFileSync(file, `${new Date().toISOString()} ${level} ${args.map((a) => (typeof a === "string" ? a : Bun.inspect(a))).join(" ")}\n`);
    } catch {}
  };
  const isCore = (args: unknown[]) => typeof args[0] === "string" && args[0].startsWith("[");
  for (const level of ["log", "info"] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => (isCore(args) ? write(level, args) : orig(...args));
  }
  for (const level of ["warn", "error"] as const) {
    const orig = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      if (isCore(args)) write(level, args);
      orig(...args);
    };
  }
}

function printHeadless(ctx: Ctx, name: string, port: number) {
  const { t, style } = ctx;
  const bind = process.env.DUCTER_HOST || "127.0.0.1";
  const auth = openDeviceAuth(ctx.dataDir);
  const n = auth.list().length;
  auth.close();
  const rows: [string, string][] = [
    [t("headless.listen"), `${bind}:${port}`],
    [t("up.data"), tilde(ctx.dataDir)],
    [t("check.devices"), n ? t("check.devices.ok", { n }) : t("check.devices.none")],
  ];
  const pub = publicUrl(ctx.dataDir);
  if (pub) rows.splice(1, 0, [t("pair.address"), pub]);
  console.log("\n" + box(t("headless.ready", { name, device: thisComputer() }), rows, style) + "\n");
  if (!isLoopback(bind)) console.log("  " + t("headless.public", { host: `${bind}:${port}` }));
  // D549: started as root: said once, plainly, with the way to an ordinary user (journald keeps it).
  if (process.getuid?.() === 0) console.log("  " + t("headless.root", { fix: ROOT_FIX }));
  console.log("  " + t("headless.next") + "\n");
}

export async function run(argv: string[]): Promise<number | "running"> {
  // Internal: a harness that takes stdio MCP only reaches Ducter through this (D85). Not in help.
  if (argv[0] === "mcp-bridge") return (await import("@ducter/runner/src/mcp-bridge.ts")).bridgeMain(argv[1]);
  // D630: the compiled binary re-enters itself as OAR's Cursor SDK child (OAR #1188). Not in
  // help; a checkout runs OAR's own `node -e` child instead.
  if (argv[0] === "__cursor-child") {
    const code = await (await import("./cursor-child.ts")).runCursorChildCommand(argv);
    // runCursorChild takes the process over; a malformed call exits with its code, and a valid one
    // must not fall through to the top-level process.exit(0) before the IPC child is set up.
    return code === 0 ? "running" : code;
  }
  // D463: the live-check kit, a maintainer's command (English only, not in help). Only reads, and
  // only this machine's Ducter: --port and --data-dir pick which.
  if (argv[0] === "check") return checkCmd(argv.slice(1));
  // D699: the output boundary before any user-visible line (cmd.exe's code page, UTF-8 files).
  installWinOutput();
  const t0 = translator(detectLocale());
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    console.error(t0(parsed.error.key, parsed.error.vars) + "\n\n" + helpText(t0));
    return 2;
  }
  const { args } = parsed;
  // D684 (#270): the Windows task's flags. --log catches anything printed before a command
  // (a refused worker, a bad flag); --supervisor says who restarts it; --keep is the Run key's loop.
  if (args.supervisor) process.env.DUCTER_SUPERVISOR = args.supervisor;
  if (args.log) setupLog(args.log);
  // Every hint names the commands with the --port / --data-dir given here.
  const t = translator(detectLocale(), commandsFor({ port: args.port, dataDir: args.dataDir ? resolve(args.dataDir) : undefined }));
  if (args.command === "help") return console.log(helpText(t)), 0;
  const host = realHost();
  if (args.command === "version") return console.log(versionLine(host.compiled)), 0;
  if (args.keep && args.command === "worker") return keepWorker(host.compiled, argv);

  // Flags win over env; core reads the env, so set it once here.
  if (args.port) process.env.DUCTER_PORT = String(args.port);
  if (args.dataDir) process.env.DUCTER_DATA_DIR = args.dataDir;
  if (args.host) process.env.DUCTER_HOST = args.host;
  const port = Number(process.env.DUCTER_PORT || 7777);
  const dataDir = process.env.DUCTER_DATA_DIR || join(homedir(), ".ducter");
  fixEnv();
  const style = ansiStyle(Boolean(process.stdout.isTTY) && !process.env.NO_COLOR && !args.json);
  const ctx: Ctx = { args, t, style, host, port, dataDir, target: { kind: "local", port } };
  // D651 (private research, 2026-11-28): --check only reads the stream; it never needs a running home.
  // D869: a ChatGPT export (its zip or folder) is read here and only shown, home or not.
  if (args.command === "import" && (args.check || isExportPath(args.rest?.[0])))
    return cmdImport({ t, target: ctx.target, dataDir, json: args.json, check: true, lang: detectLocale(), ...(args.rest?.[0] ? { path: args.rest[0] } : {}) });
  // The CLI itself: which Ducter it follows (D147).
  if (args.command === "connect") return cmdConnect({ t, style, dataDir, json: args.json, rest: args.rest ?? [], ...(args.code ? { code: args.code } : {}) });
  if (args.command === "disconnect") return cmdDisconnect({ t, style, dataDir, json: args.json });
  // A home command goes to the Ducter the CLI follows; a machine command stays here (D147).
  if (commandClass(args.command, { all: args.all, check: args.check }) === "home") {
    const r = resolveTarget({ dataDir, port, local: args.local, home: args.home, portGiven: args.port != null });
    if (!r.ok) {
      if (args.json) console.log(JSON.stringify({ ok: false, error: r.key === "home.needsConnect" ? "not_connected" : "bad_address", ...r.vars }));
      else console.log(t(r.key, r.vars));
      return 1;
    }
    ctx.target = r.target;
    // D293: a home with more than one way and a pinned key: the best way that proves it is the
    // home (a laptop on the home's own Tailscale network uses it; outside, the domain).
    if (r.target.kind === "remote" && r.home?.fp && (r.home.ways?.length ?? 0) > 1 && !args.home) {
      const best = await pickWay({ url: r.home.address, ways: r.home.ways, fp: r.home.fp });
      if (best !== r.home.address) {
        ctx.target = { ...r.target, address: best, name: hostOf(best) };
        writeHome(dataDir, { ...r.home, address: best, name: hostOf(best) });
      }
    }
    if (!args.json) console.log(targetLine(t, ctx.target, style));
  }
  // None creates the data folder: one takes it away, the others only read it.
  if (args.command === "uninstall") return cmdUninstall(ctx);
  if (args.command === "report") return cmdReport(ctx);
  const probe = async () => {
    const agents = await installedAgents(dataDir);
    const gh = host.which("gh") ? (await host.run(["gh", "auth", "status"], 5000)).code === 0 : false;
    return { ...(agents ? { agents } : {}), github: gh };
  };
  const moving = (more: { otherGone?: boolean; at?: string }) =>
    cmdMove({
      t,
      dataDir,
      json: args.json,
      plan: Boolean(args.plan),
      ...(args.bundle ? { bundle: args.bundle } : {}),
      ...(args.receive ? { receive: args.receive } : {}),
      ...(args.listen ? { listen: true } : {}),
      ...(args.unfreeze ? { unfreeze: true } : {}),
      ...(args.passphraseStdin ? { passphraseStdin: true } : {}),
      ...(args.code ? { code: args.code } : {}),
      ...(args.to ? { to: args.to } : {}),
      port,
      ...(args.host ? { bindHost: args.host } : {}),
      ...more,
      ...(args.yes ? { yes: true } : {}),
      stopSessions: () => stopHolders(dataDir),
      app: process.platform === "darwin" && desktopPlan(ctx).kind !== "none",
      up: () => cmdUp({ ...ctx, args: { ...ctx.args, headless: true, desktop: false } }),
      computer: thisComputer(),
      platform: process.platform,
      env: process.env,
      probe,
    });
  if (args.command === "move") return moving({ ...(args.otherIsGone ? { otherGone: true } : {}), ...(args.at ? { at: args.at } : {}) });
  if (args.command === "backup")
    return cmdBackup({
      lang: detectLocale(),
      t,
      dataDir,
      port,
      json: args.json,
      rest: args.rest ?? [],
      self: selfCommand(host.compiled),
      ...(args.at ? { at: args.at } : {}),
      ...(args.discard ? { discard: true } : {}),
      ...(args.fresh ? { fresh: true } : {}),
      ...(args.otherIsGone ? { otherGone: true } : {}),
      running: async () => (await host.port(port)) === "ducter" && pidAlive((readAlive(dataDir) as { pid?: number } | undefined)?.pid),
      start: () => moving({ otherGone: true }),
      redo: async () => {
        const p = planMove({ dataDir, t, computer: thisComputer(), platform: process.platform, ...(await probe()) });
        return p.ok ? p.redo.map(bundleItem) : [];
      },
    });
  // D651 (private research, 2026-11-28): `ducter import` hands a reader's stream to the home.
  if (args.command === "import")
    return cmdImport({ t, target: ctx.target, dataDir, json: args.json, check: false, lang: detectLocale(), ...(args.rest?.[0] ? { path: args.rest[0] } : {}) });
  // D668 (private research, 2026-11-28 §3.6): `ducter plugin` installs a reader or a look; only `check --stream` runs one.
  if (args.command === "plugin") return cmdPlugin({ t, dataDir, json: args.json, rest: args.rest ?? [], ...(args.stream ? { stream: args.stream } : {}), port, ...(args.stop ? { stop: true } : {}), ...(args.withToken ? { withToken: true } : {}) });
  // #374: `ducter partner` prints the Partner Creation Kit, validates blueprints/figures, and registers custom partners.
  if (args.command === "partner") return cmdPartner({ t, dataDir, json: args.json, rest: args.rest ?? [] });
  // D809: 交给 Ducter / Hand it to Ducter, run inside the conversation itself; kept on this computer.
  if (args.command === "take")
    return cmdTake({
      t,
      dataDir,
      json: args.json,
      env: process.env,
      reader: createLocalAgents(process.env.DUCTER_OUTSIDE_HOME ? { home: process.env.DUCTER_OUTSIDE_HOME, env: {} } : {}),
      ducterHere: ducterHereBy({ dataDir, homeAnswers: async () => (await host.port(port)) === "ducter" }),
      parentOf: (pid) => {
        const r = Bun.spawnSync(["ps", "-o", "ppid=", "-p", String(pid)]);
        const n = Number(r.stdout.toString().trim());
        return Number.isInteger(n) && n > 0 ? n : undefined;
      },
      pid: process.pid,
      cwd: process.cwd(),
      ...(args.note ? { note: args.note } : {}),
      ...(args.ongoing ? { ongoing: args.ongoing } : {}),
      ...(args.session ? { session: args.session } : {}),
      ...(args.agent ? { agent: args.agent } : {}),
      ...(args.cancel ? { cancel: true } : {}),
    });
  host.writable(dataDir); // creates it; doctor reports if it can't
  host.pairedDevices = () => {
    try {
      const auth = openDeviceAuth(dataDir);
      const n = auth.list().length;
      auth.close();
      return n;
    } catch {
      return 0;
    }
  };

  if (process.platform === "linux")
    host.browser = async () => {
      const [{ findChrome }, { createCanStart }, { askHere }] = await Promise.all([import("@ducter/core/src/browser/chrome.ts"), import("@ducter/core/src/browser/can-start.ts"), import("@ducter/core/src/browser/run.ts")]);
      if (!findChrome(dataDir) || askHere(dataDir)) return undefined;
      const s = createCanStart({ dataDir, find: () => findChrome(dataDir) });
      await s.look();
      const trouble = s.trouble();
      return trouble ? { trouble } : {};
    };

  switch (args.command) {
    case "doctor":
      return cmdDoctor(ctx);
    case "key":
      // D298: a pasted API key for this computer's Ducter (stdin only).
      return cmdKey({
        dataDir,
        lang: detectLocale(),
        json: args.json,
        rest: args.rest ?? [],
        // D440: a good key that needs pi here puts pi in Ducter's own tools folder (no Terminal).
        prepare: (h) => preparePi(dataDir, h),
        signedIn: async () => {
          const hs = await probeHarnesses({
            exec: async (argv, ms) => {
              const r = await host.run(argv, ms);
              return { code: r.code, out: r.stdout, ...(r.timedOut ? { timedOut: true } : {}) };
            },
            which: (c) => host.which(c),
            dataDir,
          }).catch(() => []);
          return hs.some((h) => h.installed && h.loggedIn);
        },
      });
    case "undo":
      return cmdUndo(ctx);
    case "merge":
      return cmdMerge(ctx);
    case "status":
      return cmdStatus(ctx);
    case "open":
      return cmdOpen(ctx);
    case "task":
      return cmdTask(talk(ctx));
    case "say":
      return cmdSay(talk(ctx));
    case "tail":
      return cmdTail(talk(ctx));
    case "git":
      return cmdGit({ t, json: args.json, rest: args.rest ?? [], ...(args.withToken ? { withToken: true } : {}) });
    case "answer":
      return cmdAnswer(talk(ctx));
    case "up":
      return cmdUp(ctx);
    case "pair":
      if (ctx.target.kind === "remote") return cmdPairAt({ t, style, target: ctx.target, json: args.json });
      return cmdPair({ t, style, dataDir, port, json: args.json, running: (await host.port(port)) === "ducter", wait: Boolean(process.stdout.isTTY) && !args.json, worker: args.worker, publicIp: fetchPublicIp, tailnet: () => detectTailnet(), self: ducterCommand() });
    case "anywhere":
      return cmdAnywhere({
        t,
        style,
        target: ctx.target,
        json: args.json,
        rest: args.rest ?? [],
        ...(args.token ? { token: args.token } : {}),
        ...(args.hostname ? { hostname: args.hostname } : {}),
        ...(ctx.target.kind === "local" && process.stdout.isTTY && !args.json ? { pair: () => cmdPair({ t, style, dataDir, port, json: false, running: true, wait: true, self: ducterCommand() }) } : {}),
      });
    case "domain":
      return cmdDomain({
        t,
        style,
        sys: realDomainSys(),
        dataDir,
        port,
        json: args.json,
        domain: args.rest?.[0],
        remove: args.remove,
        print: args.print,
        image: inImage(),
        dnsCheck: args.dnsCheck,
        pair: () => cmdPair({ t, style, dataDir, port, json: false, running: true, wait: Boolean(process.stdout.isTTY) }),
      });
    case "reach":
      return cmdReach({ t, style, dataDir, json: args.json, rest: args.rest ?? [], ...(args.kind ? { kind: args.kind } : {}) });
    case "tailscale":
      return cmdTailscale({
        t,
        style,
        sys: realTailscaleSys(),
        image: inImage(),
        dataDir,
        port,
        json: args.json,
        remove: args.remove,
        pair: () => cmdPair({ t, style, dataDir, port, json: false, running: true, wait: Boolean(process.stdout.isTTY), self: ducterCommand() }),
      });
    case "devices":
      if (ctx.target.kind === "remote") return cmdDevicesAt({ t, style, target: ctx.target, json: args.json, rest: args.rest ?? [] });
      return cmdDevices({ t, style, dataDir, json: args.json, rest: args.rest ?? [], port });
    case "ability":
      return cmdAbility({ t, target: ctx.target, json: args.json, rest: args.rest ?? [], ...(args.anyway ? { anyway: true } : {}) });
    case "browser":
      return cmdBrowser({ t, target: ctx.target, json: args.json, rest: args.rest ?? [] });
    case "proactive":
      // D388: the dry replay of the last days of the accounts, on the home. D464: the week's offers counted.
      return cmdProactive({ t, target: ctx.target, json: args.json, rest: args.rest ?? [], lang: detectLocale(), ...(args.days ? { days: args.days } : {}), ...(args.weeks ? { weeks: args.weeks } : {}), ...(args.noWeb ? { noWeb: true } : {}), ...(args.week ? { week: true } : {}), ...(args.labels ? { labels: args.labels } : {}) });
    case "repairs":
      // D473: how self-repair did, week by week, counted from the home's Log.
      return cmdRepairs({ t, target: ctx.target, json: args.json, ...(args.weeks ? { weeks: args.weeks } : {}) });
    case "profile":
      // D1053: where the home's CPU goes, sampled on the home for a few seconds.
      return cmdProfile({ t, target: ctx.target, json: args.json, rest: args.rest ?? [] });
    case "usage":
      // D588: what tasks used, counted from the home's Log.
      return cmdUsage({ t, target: ctx.target, json: args.json, ...(args.days ? { days: args.days } : {}) });
    case "auto":
      // D928: export and import, Autos as SKILL.md files; D831's plan, apply, pull
      // and whoami stay. The older files' exports are `keep export <name>` and `keep export --all`.
      return cmdAuto({ t, target: ctx.target, json: args.json, rest: args.rest ?? [], ...(args.all ? { all: true } : {}), ...(args.dir ? { dir: args.dir } : {}), ...(args.prune ? { prune: true } : {}), ...(args.repo ? { repo: args.repo } : {}), ...(args.to ? { to: args.to } : {}), ...(args.plan ? { plan: true } : {}), ...(args.force ? { force: true } : {}) });
    case "keep":
      // D829 (research/266): a Keep as a file for a repository (export), or following one (adopt,
      // after one Go). D831: plan|apply|pull|export --all are `auto`'s verbs now.
      return cmdKeep({ t, target: ctx.target, json: args.json, rest: args.rest ?? [], ...(args.all ? { all: true } : {}), ...(args.dir ? { dir: args.dir } : {}), ...(args.prune ? { prune: true } : {}), ...(args.repo ? { repo: args.repo } : {}) });
    case "worktrees":
      // D514: the working copies, what is tidied when and what stays; --plan is the same list (nothing changes either way).
      return cmdWorktrees({ t, target: ctx.target, json: args.json, lang: detectLocale(), rest: args.rest ?? [] });
    case "service":
      // D1103: a service taken away takes the sessions it left running with it.
      if (args.rest?.[0] === "uninstall") return cmdService({ t, style, host, dataDir, port, worker: args.worker, rest: args.rest }).finally(() => stopHolders(dataDir));
      return cmdService({
        t,
        style,
        host,
        dataDir,
        port,
        bindHost: args.host,
        worker: args.worker,
        rest: args.rest ?? [],
        onInstalled: async () => {
          const auth = openDeviceAuth(dataDir);
          const none = auth.list().length === 0;
          auth.close();
          if (none) await cmdPair({ t, style, dataDir, port, json: false, running: true, wait: Boolean(process.stdout.isTTY), publicIp: fetchPublicIp, tailnet: () => detectTailnet(), self: ducterCommand() });
        },
      });
    case "hold":
      return args.rest?.[0] ? cmdHold(args.rest[0], dataDir) : 2;
    case "updater":
      return cmdUpdater(args.rest?.[0], port);
    case "worker":
      {
        // D1211: started by the stand-in of a Ducter that moved away: it ends with it.
        const parent = parentPid(process.env);
        if (parent) watchParent(parent, () => process.kill(process.pid, "SIGTERM"));
      }
      // D347: --service: joined, then `ducter service install --worker` (a system service as root).
      return cmdWorker({ t, style, args, dataDir, installService: () => cmdService({ t, style, host, dataDir, port, worker: true, rest: ["install"] }) });
    case "update":
      return cmdUpdate({ t, style, args, port, dataDir, target: ctx.target });
  }
}

async function checkCmd(argv: string[]): Promise<number> {
  const { checkMain, parseOpts } = await import("./live-check/main.ts");
  const { realCheckEnv } = await import("./live-check/env.ts");
  const { opts } = parseOpts(argv);
  const dataDir = resolve(opts["data-dir"]?.at(-1) ?? process.env.DUCTER_DATA_DIR ?? join(homedir(), ".ducter"));
  const port = Number(opts.port?.at(-1) ?? process.env.DUCTER_PORT ?? 7777);
  return checkMain(argv, { env: realCheckEnv({ dataDir, port, version: pkg.version }), out: (s) => console.log(s) });
}

if (import.meta.main) {
  const code = await run(process.argv.slice(2)).catch((err) => {
    if (!(err instanceof NewerLog)) throw err;
    console.error(err.message);
    return EXIT_OLDER;
  });
  if (code !== "running") process.exit(code);
}
