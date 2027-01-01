// The worker's side of task placement (design/system.md "Workers"). The main sends
// requests down the worker's outbound socket; this runs them here, on the worker's disk and
// harnesses: plan/provision the place, run the harness session (OAR), merge, open a PR. Session
// events stream back up. The task's MCP tools still live on the main: their URL is rewritten to
// the main's address and the worker's device token is added (the main's gate accepts a worker
// token beside the task's role token on /mcp, nowhere else).
import { firstPush } from "@ducter/protocol/src/untrusted.ts";
import { dequeuePr, mergedPr, mergePr } from "@ducter/protocol/src/pr-merge.ts";
import { MERGE_HOWS, refuse } from "@ducter/protocol/src/refusals.ts";
import { saidError } from "@ducter/protocol/src/internal.ts";
import { runCheck } from "@ducter/protocol/src/checks-run.ts";
import { folderInfo, realGit, type GitRun } from "@ducter/protocol/src/folder-info.ts";
import { holdingScratch } from "./scratch-tidy.ts";
import { createSessionHost, type SessionHostOptions } from "./session-host.ts";
import type { PrOptions } from "./integrate.ts";
import { createPlaceHost } from "./place-host.ts";
import { wbErrorOf, type WbCall, type WbFetch } from "./workbench.ts";
import { workerLimit } from "./long-git.ts";
import { createFolderStore } from "./folder.ts";
import { sidecarWire, type BrowserOptions, type BrowserSidecar, type SidecarInput } from "./browser.ts";
import { join } from "node:path";
import { expandTilde } from "@ducter/protocol/src/os-env.ts";
import { homedir } from "node:os";
import { shownAnswer } from "./shown.ts";
import { BROWSE_MAX, folderRoots, insideRoots, ducterRepos, listFolders, realFs, type FsLike } from "@ducter/protocol/src/repos.ts";
import { ducterFolder, writeChosenFolder } from "@ducter/protocol/src/ducter-folder.ts";
import { moveDucterFolder } from "@ducter/protocol/src/folder-move.ts";
import { cloneRepo, type GitSpawn } from "@ducter/protocol/src/clone.ts";
import type { Place } from "@ducter/protocol";
import { answerClones } from "@ducter/protocol/src/clones.ts";
import { newProjectFolder } from "@ducter/protocol/src/new-folder.ts";
import { createGitLogin, type GhRun } from "@ducter/protocol/src/git-login.ts";
import { writeGatePin } from "@ducter/protocol/src/gate-pin.ts";
import { bringOps } from "./bring-files.ts";
import { unpackSkills } from "./skill-ship.ts";

export interface WorkerHostOptions extends SessionHostOptions {
  gh?: string;
  /** D197 test seam: how folderInfo runs git here. */
  git?: GitRun;
  /** D203 test seam: this computer's home folder and disk, for the repos and browse ops. */
  home?: string;
  /** Test seam: which system's folder naming (default process.platform). */
  platform?: string;
  /** D455 test seam: this computer's environment, for DUCTER_FOLDER_ROOTS (default process.env). */
  env?: Record<string, string | undefined>;
  fs?: FsLike;
  /** D204 test seam: how the clone op runs git here (no network in tests). */
  gitSpawn?: GitSpawn;
  /** D272 test seam: how the gitLogin op runs gh here (never a real sign-in in tests). */
  ghRun?: GhRun;
  /** D157: this computer's browsers for browser places (its Chrome and the agents' own tools,
   *  cua-driver, Ducter's own browser), as the home's runner has them. */
  browser?: BrowserOptions;
  /** D157: more ops the main may call (Ducter's own browser here: core/src/browser/remote.ts). */
  extraOps?: Record<string, (a: any) => Promise<unknown>>;
  /** D157: what this computer can do for tasks now (sent up after 上网 changes here). */
  abilities?: { set(id: "web" | "computer", on: boolean, anyway?: boolean): Promise<{ ok: boolean; reason?: string; detail?: string }> };
}

export interface WorkerHost {
  handle(frame: { t: string; id?: number | string; op?: string; args?: any }): Promise<void>;
  /** The socket to the main is gone: close every session (the main resumes them by id later). */
  closeAll(): Promise<void>;
  /** D1100: the home stayed away: the sessions doing nothing close (their end is said); how many. */
  closeIdle(): Promise<number>;
  closeOne(key: string): Promise<void>;
  sessions(): number;
  /** D293: the keys of the sessions it holds (said in the hello after a drop, so the home reattaches them). */
  held(): string[];
  /** D148: ops a restart mustn't cut short (merge, archive, folder undo/keep) running now. */
  critical(): number;
  /** Sessions in the middle of a turn. */
  turning(): number;
  /** D156: sessions on this AI agent in the middle of a turn. */
  turningOn(harness: string): number;
  /** D1159: a session works, or opens, in this folder now. */
  workingIn(cwd: string): Promise<boolean>;
}

/** The ops an update waits for before it restarts this worker (D148 (4)). */
/** D1127: a long request says it is getting somewhere at most this often. */
const GOING_MS = 15_000;
const CRITICAL_OPS = new Set(["merge", "openPr", "prMerge", "archive", "folderUndo", "folderKeep"]);

export { rewriteMcp } from "./session-host.ts";

export function createWorkerHost(o: WorkerHostOptions): WorkerHost {
  // D455: the folders this computer lets the home look through and add (set here, never by the home).
  const roots = folderRoots(o.env ?? process.env, o.home ?? homedir());
  // D204: this computer's Ducter folder, including the path the person chose (folder.json here).
  const thisHome = () => o.home ?? homedir();
  const folderNow = () => ducterFolder({ home: thisHome(), dataDir: o.dataDir, ...(o.platform ? { platform: o.platform } : {}), ...(o.env ? { env: o.env } : {}) });
  // The agents' sessions here (session-host.ts).
  const sessions = createSessionHost({ ...o, harness: holdingScratch(o.harness, o.dataDir) });
  // D157: each browser place's browser here, by task (the main reads its tool events).
  const browsers = new Map<string, BrowserSidecar>();
  // D142: the copy of a non-git folder lives here, beside the folder (folder.ts).
  const folders = createFolderStore({ root: join(o.dataDir, "snapshots") });
  folders.sweep();
  // D272: this computer's GitHub sign-in (one in flight at a time; the home asks start, then wait).
  const gitLogin = createGitLogin(o.ghRun ? { run: o.ghRun } : {});
  /** D395: this computer's copies of one repository, the one to use first. */
  const clonesHere = (a: { remote?: unknown; probe?: unknown }) =>
    answerClones(a, { home: thisHome(), ducterProjects: join(folderNow().path, "projects"), ...(o.fs ? { fs: o.fs } : {}), ...(o.gitSpawn ? { spawn: o.gitSpawn } : {}) });
  // D1163: what a place is asked, the same code as the home's own (place-host.ts); here only its wire.
  const here = createPlaceHost({
    dataDir: o.dataDir,
    harness: o.harness,
    folders,
    limit: workerLimit,
    ownCopy: async (remote) => (await clonesHere({ remote })).clones[0],
    ...(o.gh ? { gh: o.gh } : {}),
    ...(o.browser ? { browser: o.browser } : {}),
    agents: { ...(o.env ? { env: o.env } : {}), ...(o.home ? { home: o.home } : {}) },
  });
  const told = <T,>(p: Promise<T>) => p.then((answer) => ({ ok: true, answer }), (e) => ({ ok: false, ...wbErrorOf(e) }));
  const shown = (a: { path?: unknown; cwd?: unknown; taskId?: unknown; have?: unknown; gz?: unknown }, max?: number) =>
    here.shown({ path: String(a.path ?? ""), cwd: String(a.cwd ?? ""), taskId: String(a.taskId ?? ""), ...(max === undefined ? {} : { max }) }).then((f) => shownAnswer(f, a));
  const options = <T,>(x: unknown) => (x && typeof x === "object" ? (x as T) : undefined);
  // D1159: the PR merges under way here, each with whether it may still merge.
  const merging = new Set<{ pr: string; on: boolean }>();
  // `going`: a long op says it is getting somewhere (D1127).
  const ops: Record<string, (a: any, going: () => void) => Promise<unknown>> = {
    plan: (a) => here.plan(a.place, a.taskId, a.title, a.move),
    provision: (a, going) => here.provision(a.resolved, going),
    ...sessions.ops,
    // D1021: 拿文件 / Bring files: what asked paths are here, and one of them read for the home on
    // the person's Go (read only; keys and the agents' own folders never go).
    files_look: async (a) => bringOps.files_look(a),
    files_pack: async (a) => bringOps.files_pack(a),
    // D1088: skill folders the home brought for a task here, written once by their hash; their paths here.
    skills_put: async (a) => ({ paths: unpackSkills(o.dataDir, a.items) }),
    // D206: a file a task here shows the user (only from its own folders, shown.ts).
    shown: (a) => shown(a),
    // D1094: the same, before anybody asked: small files only. Its own op, so an older worker says no
    // instead of sending a file of any size.
    shownAhead: (a) => shown(a, Number(a.max) || 0),
    merge: (a) => here.merge(a.place, options(a.how)),
    // D1159: the person's Merge on a task's PR, with this computer's gh when the home has no sign-in.
    prMerge: async (a: { pr?: unknown; how?: unknown; head?: unknown; base?: unknown; queued?: unknown; ours?: unknown; updating?: unknown; asked?: unknown }) => {
      const how = MERGE_HOWS.find((h) => h === a.how);
      const it = { pr: String(a.pr ?? ""), on: true };
      merging.add(it);
      try {
        return await mergePr({ pr: it.pr, ...(how ? { how } : {}), ...(typeof a.head === "string" ? { head: a.head } : {}), ...(typeof a.base === "string" ? { base: a.base } : {}), ...(a.queued === true ? { queued: true } : {}), ...(a.ours === true ? { ours: true } : {}), ...(a.updating === true ? { updating: true } : {}), ...(a.asked === true ? { asked: true } : {}) }, o.ghRun ? { run: o.ghRun } : {}, () => it.on);
      } finally {
        merging.delete(it);
      }
    },
    prMerged: async (a: { pr?: unknown }) => (typeof a?.pr === "string" ? ((await mergedPr(a.pr, o.ghRun ? { run: o.ghRun } : {})) ?? null) : null),
    // Stop waiting: one under way here merges nothing more; queued: out of GitHub's merge queue too.
    prMergeStop: async (a: { pr?: unknown; queued?: unknown }) => {
      for (const it of merging) if (it.pr === a.pr) it.on = false;
      return a.queued === true ? ((await dequeuePr(String(a.pr ?? ""), o.ghRun ? { run: o.ghRun } : {})) ?? null) : null;
    },
    // D157: a repo task leaving this computer pushes its branch first (E3).
    push: (a) => here.push(a.place, { ...(a.open === true ? { open: true } : {}), ...(typeof a.to === "string" ? { to: a.to } : {}), ...(a.first === "any" ? { first: "any" as const } : firstPush(a.first) ? { first: firstPush(a.first) } : {}) }),
    // D1146: a task's conversation and unfinished work, leaving here or coming here.
    carry: (a) => here.carry(a.act, a.args ?? {}),
    // #371: a task moving here reads its branch on origin from here (its old computer couldn't push).
    remoteBranch: (a) => here.remoteBranch(a.place, String(a.branch ?? "")),
    openPr: (a) => here.openPr(a.place, options(a.pr)),
    // D939: on the person's Go, the task's own clone in its scratch folder here, checked here
    // (clone-push.ts); a branch already on GitHub at its commit is only given its PR.
    clonePush: (a) => here.clonePush(String(a.taskId ?? ""), { dir: String(a.dir ?? ""), branch: String(a.branch ?? "") }, a.pr === true, typeof a.to === "string" ? a.to : undefined, firstPush(a.first)),
    // D1277: where a push would go, for the card that asks for it.
    pushTarget: (a) => here.pushTarget(String(a.taskId ?? ""), a.place, a.at && typeof a.at.dir === "string" && typeof a.at.branch === "string" ? { dir: a.at.dir, branch: a.at.branch } : undefined),
    // D1150: a done report's refs, looked at in this computer's own copy.
    evidence: async (a) => (Array.isArray(a.evidence) ? here.evidence(a.place, String(a.cwd ?? ""), a.evidence) : undefined),
    changes: (a) => here.changes(a.place),
    archive: (a) => here.archive(a.place, { unstarted: a.unstarted === true }),
    // D514: read-only facts about a copy here, for the home's tidy (the removal itself is archive, checked again here).
    copyFacts: (a) => here.copyFacts(a.place),
    copyBrief: (a) => here.copyFacts(a.place, true), // D1214: the same without the folder's size, by a name of its own: an older worker would measure it
    // D1000: the rebuildable folders in one task's scratch here (Cargo's target, node_modules); the home decided it is past its horizon.
    scratchTidy: (a) => here.scratchTidy(String(a.taskId ?? ""), typeof a.since === "string" ? a.since : undefined, Number(a.idleMs) || undefined),
    scratchTidyAfter: (a) => here.scratchTidy(String(a.taskId ?? ""), typeof a.since === "string" ? a.since : undefined, Number(a.idleMs) || undefined), // D1112: the same, with a wait an older worker would not have kept
    // D1140: the copies tasks made for themselves here, each by its own age; what was saved out of one, put back.
    copiesTidy: (a) => here.copiesTidy({ busy: Array.isArray(a.busy) ? a.busy.map(String) : [], plan: a.plan !== false, ...(Number(a.need) > 0 ? { need: Number(a.need) } : {}), ...(Array.isArray(a.open) ? { open: a.open.map(String) } : {}), ...(Array.isArray(a.known) ? { known: a.known.map(String) } : {}) }),
    copiesBack: (a) => here.copiesBack(String(a.taskId ?? "")),
    made: (a) => here.made({ taskId: String(a.taskId ?? ""), cwd: String(a.cwd ?? ""), ...(a.since ? { since: Number(a.since) } : {}) }),
    // D1174: how big each task's scratch is here, and its big files (reads only).
    scratchSizes: (a) => here.scratchSizes(Number(a.min) || 0),
    // D1306: folders of tasks' own outside scratch, counted (reads only).
    taskFolders: (a) => here.taskFolders(Array.isArray(a.ids) ? a.ids.map(String) : []),
    // D1303: each file is read again here and is the very one the home was told of, twice, before it goes (left-tidy.ts).
    leftTidy: (a) => here.leftTidy({ files: Array.isArray(a.files) ? a.files : [], ...(Array.isArray(a.ended) ? { ended: a.ended.map(String) } : {}), ...(Array.isArray(a.boxes) ? { boxes: a.boxes.map(String) } : {}), ...(a.plan === true ? { plan: true } : {}) }),
    // D522: what a repository here says about naming branches, for the home's slug writer (read only).
    branchRules: async (a) => (a.place?.kind === "repo" && typeof a.place.repoPath === "string" ? here.branchRules(a.place) : null),
    folderPrepare: (a) => here.folder.prepare(String(a.taskId), String(a.folder)),
    folderFinish: (a) => here.folder.finish(String(a.taskId)),
    folderChanges: (a) => here.folder.changes(String(a.taskId), a.opts),
    // D214: the workbench's ops on a task's working copy here, confined to it (workbench.ts).
    wb: (a: WbCall) => told(here.wb(a)),
    wbFetch: (a: WbFetch) => told(here.wbFetch(a)),
    folderUndo: (a) => here.folder.undo(String(a.taskId), a.opts),
    folderKeep: (a) => here.folder.keep(String(a.taskId)),
    // D112: a waiter's check runs here when the task works on this device (read-only, validated
    // again here: the worker never trusts the main to have checked).
    check: (a) => runCheck(a.spec, a.outputMax ? { outputMax: Math.min(Number(a.outputMax), 1024 * 1024) } : {}),
    // D197: what a folder here is (missing, a folder, or a repo with its branches), so a home
    // elsewhere can add it as a project and offer its branches. Read-only.
    // D455: a computer that set DUCTER_FOLDER_ROOTS lets nothing outside them be added.
    folderInfo: async (a: { path?: unknown }) => {
      const path = String(a.path ?? "");
      if (roots.explicit && path && !insideRoots(expandTilde(path, o.home ?? homedir()), roots.roots, o.fs ?? realFs)) return { exists: false };
      return folderInfo(path, o.git ?? realGit);
    },
    // D204: this computer's Ducter folder and the projects in it (`<folder>/projects/*`), most
    // recently touched first, with each one's origin and default branch (read from its files, no
    // git), so the home's New task card lists them and finds this computer's copy of a repo.
    // Read-only: nothing is made, and nothing outside the Ducter folder is looked at.
    repos: async () => ducterRepos(folderNow(), o.fs ?? realFs),
    // D395: which copies of one repository this computer has (its origin must be that repository;
    // nothing else on the disk is sent), and with probe, whether its git can read it. Read-only.
    clones: clonesHere,
    // D204: 从 Git 地址加… / Add from a Git address…: clone into this computer's Ducter folder with
    // its own git sign-in. Only the address comes from the home, checked here again (clone.ts).
    clone: (a: { address?: unknown }, going) => cloneRepo(a.address, { onProgress: going, home: thisHome(), dataDir: o.dataDir, ...(o.platform ? { platform: o.platform } : {}), ...(o.gitSpawn ? { spawn: o.gitSpawn } : {}), ...(o.fs ? { repoFs: o.fs } : {}) }),
    // D272: 新建一个文件夹 here: <Ducter folder>/projects/<name> (one folder name, checked here again).
    newFolder: async (a: { name?: unknown }) => newProjectFolder(a.name, { home: thisHome(), dataDir: o.dataDir, ...(o.platform ? { platform: o.platform } : {}) }),
    // D204 (the person's choice): move this computer's Ducter folder, projects/ and worktrees/ with
    // it, repairing git's worktree paths; then keep the chosen path here. The home checks that no
    // task is running there and records the move in its Log.
    moveFolder: async (a: { path?: unknown }) => {
      const now = folderNow();
      if (now.why === "env") return { ok: false as const, reason: "env" as const, message: "DUCTER_FOLDER is set on this computer, so its Ducter folder can't be changed from here." };
      const r = await moveDucterFolder({ from: now.path, to: String(a.path ?? ""), home: thisHome(), dataDir: o.dataDir, ...(o.gitSpawn ? { spawn: o.gitSpawn } : {}) });
      if (r.ok) writeChosenFolder(o.dataDir, r.path);
      return r;
    },
    // D272: 登录 GitHub here, through this computer's own gh. The token (action token) goes to gh's stdin only.
    gitLogin: async (a: { action?: unknown; token?: unknown }) => {
      switch (a.action) {
        case "start":
          return gitLogin.start();
        case "wait":
          return gitLogin.wait();
        case "cancel":
          return gitLogin.cancel();
        case "token":
          return gitLogin.token(typeof a.token === "string" ? a.token : "");
        default:
          return gitLogin.status();
      }
    },
    // D203: a folder's subfolders here (never its files), for 找一个文件夹… / Find a folder…;
    // confined to this computer's home folder, links resolved first. Read-only.
    browse: async (a: { path?: unknown }) => listFolders(typeof a.path === "string" ? a.path : undefined, o.home ?? homedir(), o.fs ?? realFs, BROWSE_MAX, roots.roots),
    // D1165: how much its accounts have left, for a task that runs here.
    accountUsage: async (a: { harness?: unknown }) => (await o.harness.accountUsage?.(String(a.harness ?? "")).catch(() => undefined)) ?? null,
    // D202: the models an AI agent's account offers here, with their effort levels, for the home's
    // New task card (token-free; null when it can't say). Read-only.
    models: async (a: { harness?: unknown }) => (await o.harness.models?.(String(a.harness ?? "")).catch(() => undefined)) ?? null,
    // #295: the agent's own commands or skills in a folder on this computer (a task's cwd, or the
    // New task card's Where + Who, defaulting to this computer's home), read here with this
    // computer's installs: the home's / list. Token-free; null when it can't say. Read-only.
    inventory: async (a: { harness?: unknown; kind?: unknown; cwd?: unknown }) =>
      (await o.harness.inventory?.(String(a.harness ?? ""), a.kind === "skills" ? "skills" : "commands", String(a.cwd ?? "").trim() || (o.home ?? homedir())).catch(() => undefined)) ?? null,
    // D157: a browser place on this computer, with this computer's browsers and sign-ins.
    async browser(a: { input?: Omit<SidecarInput, "dataDir"> }) {
      const input = { ...(a.input as SidecarInput), dataDir: o.dataDir };
      if (input.place?.kind !== "browser") throw new Error("not a browser place");
      const sc = await here.browser(input);
      if (!sc) throw new Error("this browser place could not be prepared");
      const old = browsers.get(input.taskId);
      browsers.set(input.taskId, sc);
      if (old && old !== sc) await old.close().catch(() => false);
      return sidecarWire(sc);
    },
    async browserReady(a: { taskId?: unknown }) {
      const sc = browsers.get(String(a.taskId ?? ""));
      if (!sc) throw new Error("no browser for that task on this computer (it may have restarted)");
      await sc.ready();
      return {};
    },
    async browserClose(a: { taskId?: unknown }) {
      const id = String(a.taskId ?? "");
      const sc = browsers.get(id);
      browsers.delete(id);
      return { closed: sc ? await sc.close().catch(() => false) : false };
    },
    // D157: 上网 added or removed on this computer's card (from any window of the home).
    async ability(a: { id?: unknown; on?: unknown; anyway?: unknown }) {
      // D235: 用电脑 too, saved here.
      if ((a.id !== "web" && a.id !== "computer") || !o.abilities) return { ok: false, reason: "failed" };
      return o.abilities.set(a.id, a.on === true, a.anyway === true);
    },
    // D950: the owner's yes to an Auto file, as the gate's pin line in this computer's own account
    // (`${NEO_CORP_HOME:-~/.config/neo-corp}/pins`). Only a line of the pin's exact shape; the same
    // Auto's older line is replaced and nothing else in the file is touched (gate-pin.ts).
    gate_pin: async (a: { line?: unknown }) => writeGatePin(a.line, { ...(o.env ? { env: o.env } : {}), ...(o.home ? { home: o.home } : {}) }),
    ...(o.keys?.ops ?? {}),
    ...(o.extraOps ?? {}),
  };

  let inCritical = 0;
  const it: WorkerHost = {
    async handle(f) {
      // research/316: the home's orphan close (D778) carries a string id ("orphan:<key>"); it was
      // dropped here, so a session nobody listened for ran on. Any id is answered with itself.
      if (f.t !== "req" || (typeof f.id !== "number" && typeof f.id !== "string")) return;
      const op = ops[f.op ?? ""];
      const crit = CRITICAL_OPS.has(f.op ?? "");
      if (crit) inCritical++;
      try {
        if (!op) throw new Error(`unknown op ${f.op}`);
        let said = 0;
        const going = () => {
          if (Date.now() - said < GOING_MS) return;
          said = Date.now();
          o.send({ t: "going", id: f.id });
        };
        // D1159: the home may not know of a turn here (it restarted, or let go of a session while this
        // computer was away): what it leaves is never committed in the middle of it.
        const { place, pr } = (f.args ?? {}) as { place?: Place; pr?: PrOptions };
        const commits = f.op === "merge" || (f.op === "openPr" && pr?.commit !== undefined);
        const inTurn = commits && place?.kind === "repo" && !!place.worktree && (await it.workingIn(place.worktree));
        const result = inTurn ? refuse("still_working") : await op(f.args ?? {}, going);
        o.send({ t: "res", id: f.id, ok: true, result: result ?? null });
      } catch (err) {
        o.send({ t: "res", id: f.id, ...saidError(err) });
      } finally {
        if (crit) inCritical--;
      }
    },
    closeAll: sessions.closeAll,
    closeIdle: sessions.closeIdle,
    closeOne: sessions.closeOne,
    sessions: sessions.count,
    held: sessions.held,
    critical: () => inCritical,
    turning: sessions.turning,
    turningOn: sessions.turningOn,
    workingIn: sessions.workingIn,
  };
  return it;
}
