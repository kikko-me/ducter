// Where a task's place lives: this machine, or a worker (design/system.md "Workers").
// PlaceOps is everything the runner does on the machine that holds the place: plan and provision
// the worktree, run the harness session, merge, open a PR. Local ops call places.ts / OAR /
// integrate.ts directly; remote ops send the same calls down the worker's outbound socket
// (WorkerLink), where worker-host.ts runs them. The runner keeps all task state on the main.
import type { LeftAsk, LeftTidied } from "./left-tidy.ts";
import type { CarryCall } from "./carry-host.ts";
import type { CopiesBack, CopiesTidied, Made } from "./copy-tidy.ts";
import type { ScratchSize } from "./scratch-size.ts";
import type { TaskFolder } from "./work-elsewhere.ts";
import { randomBytes } from "node:crypto";
import type { AcpPermission } from "@ducter/protocol/src/acp.ts";
import { basename } from "node:path";
import { shipSkills, shipSpec } from "./skill-ship.ts";
import { shownOf, type ShownAsk, type ShownFile } from "./shown.ts";
import type { BranchChanges, CopyFacts, EvidenceRef, FolderChanges, Place } from "@ducter/protocol";
import type { FolderStore } from "./folder.ts";
import { UnclosedError, isOldOp, isUnanswered, type OwnCommands, type HarnessEvent, type HarnessPort, type HarnessSession, type ListedModel, type NativeEntry, type OpenStep, type SessionSpec, type WorkerLink, type WorkerSessionFrame } from "@ducter/protocol/src/internal.ts";
import { refuse, type Refusal } from "@ducter/protocol/src/refusals.ts";
import type { ActionResult, MergeOptions, PrOptions } from "./integrate.ts";
import type { FirstPush } from "@ducter/protocol/src/untrusted.ts";
import type { CloneAt } from "./clone-push.ts";
import type { PushTo } from "./one-push.ts";
import { WbFail, type WbCall, type WbFetch, type WbFetched } from "./workbench.ts";
import type { WbAnswer, WbError } from "@ducter/protocol/src/workbench.ts";
import type { Provisioned, ResolvedPlace } from "./places.ts";
import { remoteStartMs } from "./open-wait.ts";
import { sidecarFromWire, type BrowserSidecar, type SidecarInput, type SidecarWire } from "./browser.ts";
import type { DucterBrowserPort } from "@ducter/protocol/src/internal.ts";

/**
 * One computer as the runner uses it. The home and a worker both run place-host.ts; a worker's is
 * reached through remoteOps below. place-host.test.ts reads this interface and wants a case for each.
 */
export interface PlaceOps {
  /** Set for a worker; undefined for this machine. */
  device?: { id: string; name: string; online(): boolean; onOnline(fn: () => void): () => void; life?(): boolean };
  /** D807: `move`: a task moved here, planned and proven as places.ts planMove (a worker that answers without `fetch` is older and can't). */
  plan(place: Place | undefined, taskId: string, title: string, move?: { origin?: string }): Promise<ResolvedPlace>;
  /** D908: what it did beyond making the place (an older worker answers nothing). */
  provision(r: ResolvedPlace): Promise<Provisioned | void>;
  harness: HarnessPort;
  merge(place: Place, how?: MergeOptions): Promise<ActionResult>;
  openPr(place: Place, pr?: PrOptions): Promise<ActionResult>;
  /** D1150: a done report's refs, looked at where the work is. */
  evidence(place: Place, cwd: string, evidence: EvidenceRef[]): Promise<EvidenceRef[] | undefined>;
  /** What the task branch holds that its base doesn't (undefined: can't tell). */
  changes(place: Place): Promise<BranchChanges | undefined>;
  /** After a merge: remove the clean worktree Ducter made, keep the branch (integrate.ts).
   *  unstarted: a task dropped before it was briefed; its branch goes too while it holds nothing. */
  archive(place: Place, o?: { unstarted?: boolean }): Promise<ActionResult & { removed: boolean; bytes?: number; gone?: boolean }>;
  /** D514: what the computer that holds the copy says of it (integrate.ts copyFacts); undefined: it can't tell (an older worker). */
  copyFacts(place: Place, brief?: boolean): Promise<CopyFacts | undefined>;
  /** D1000: the rebuildable folders in a task's scratch on that computer go (scratch-tidy.ts); undefined: an older worker. */
  /** D1140: one pass over the working copies tasks made for themselves on that computer; `plan` only says. */
  copiesTidy(o: { busy: string[]; plan: boolean; /** D1303: how much is wanted before the disk is low (an older worker looks at its disk alone). */ need?: number; /** D1303: tasks that aren't over, or are held: what was saved out of theirs stays. */ open?: string[]; /** All of this home's tasks: saved work of any other stays too. */ known?: string[] }): Promise<CopiesTidied | undefined>;
  /** D1140: before a task goes on, what was saved out of its copies goes back. */
  copiesBack(taskId: string): Promise<CopiesBack | undefined>;
  /** D1227: the commits made in a task's own copies there (copy-tidy.ts); undefined: they can't be looked at, or an older worker. */
  made(a: { taskId: string; cwd: string; since?: number }): Promise<Made[] | undefined>;
  /** D1174: the tasks whose scratch on that computer holds at least `min` bytes, and their big files; undefined: an older worker. */
  scratchSizes(min: number): Promise<ScratchSize[] | undefined>;
  /** D1306: folders right in that computer's home folder that carry one of these tasks' ids, and their sizes; undefined: an older worker. */
  taskFolders(ids: string[]): Promise<TaskFolder[] | undefined>;
  /** D1303: big loose files and ended containers of tasks long over: written down first, gone with a later call. */
  leftTidy(o: LeftAsk): Promise<LeftTidied | undefined>;
  scratchTidy(taskId: string, since?: string, idleMs?: number): Promise<{ removed: string[]; bytes: number; live?: number } | undefined>;
  /** D522: what the repository says about naming branches (branch-name.ts branchRules), read where it is; undefined: nothing, or an older worker. */
  branchRules(place: Place): Promise<string | undefined>;
  /** D142: the copy of a non-git folder, kept on the machine that holds it (folder.ts). */
  folder: FolderOps;
  /** D1146: the conversation and the unfinished work of a task that leaves this computer or comes to it (carry-host.ts); throws "unknown op" on an older worker. */
  carry: CarryCall;
  /** D157: push the task branch before the task moves to another computer (E3). */
  push(place: Place, o?: { open?: boolean; to?: string; first?: FirstPush | "any" }): Promise<ActionResult>;
  /** D939: push (and with `pr`, open a draft PR for) the task's own clone in its scratch folder on that computer (clone-push.ts). */
  clonePush(taskId: string, at: CloneAt, pr: boolean, to?: string, first?: FirstPush): Promise<ActionResult>;
  /** D1277: the repository a push of the task's branch, or of the clone its question named, would go to now; undefined: it can't tell (an older worker). */
  pushTarget(taskId: string, place: Place, at?: CloneAt): Promise<PushTo | undefined>;
  /** #371: the branch on origin, read on the computer a task moves to (integrate.ts remoteBranchAt); undefined: it can't tell (an older worker). */
  remoteBranch(place: Place, branch: string): Promise<{ sha?: string; none?: true; error?: string } | undefined>;
  /** D157: a browser place's browser, built on that computer with its browsers (undefined: not a browser place). */
  browser(input: SidecarInput): Promise<BrowserSidecar | undefined>;
  /** D206: a file the task shows the user, read where the task runs (shown.ts). */
  shown(a: ShownAsk): Promise<ShownFile>;
  /** D214: the workbench's ops where the working copy is (workbench.ts); a refusal is thrown as WbFail. */
  wb(a: WbCall): Promise<WbAnswer>;
  /** D214: a request for a task's page there (its preview). */
  wbFetch(a: WbFetch): Promise<WbFetched>;
}

/** FolderStore over a promise, so it can live on a worker. */
export interface FolderOps {
  prepare(taskId: string, folder: string): ReturnType<FolderStore["prepare"]>;
  finish(taskId: string): Promise<void>;
  changes(taskId: string, opts?: { files?: boolean }): Promise<FolderChanges | undefined>;
  undo(taskId: string, opts?: { path?: string; force?: boolean }): ReturnType<FolderStore["undo"]>;
  keep(taskId: string): Promise<{ ok: boolean; message: string }>;
}

/** The device a place names; "local", empty, or absent mean this machine. */
export function deviceOf(place: Place | undefined): string | undefined {
  const d = (place as { device?: string } | undefined)?.device?.trim();
  return d && d !== "local" ? d : undefined;
}

/** Thrown when a session or request can't reach its worker. */
export class DeviceOfflineError extends Error {
  readonly offline = true;
  constructor(readonly device: string) {
    super(`${device} is not connected`);
  }
}
export const isOffline = (err: unknown): boolean => Boolean((err as { offline?: boolean } | undefined)?.offline);

/** Turn sent to a task resumed after its worker came back. */
export const DEVICE_BACK =
  "The machine you run on lost its connection to Ducter for a while and is back. Check where the work stands, then continue the task. Report via report_to_main when done, blocked, or needing a decision.";

/** What a worker says of a session it started, or (D1100) still has. */
interface RemoteInit {
  sessionId?: string;
  canSteer: boolean;
  canStop?: boolean;
  /** D1151. */
  canTune?: boolean;
  asks?: boolean;
  /** The permission it waits for (D1232): a home that started again takes the question up too. */
  perm?: AcpPermission;
  steps?: unknown;
  busy?: boolean;
  /** D1165: absent from a computer before it. */
  canCompact?: boolean;
  own?: OwnCommands;
}

/**
 * D1165: a session that never said whether it can compact is older than that. Its computer may not be: an
 * update leaves the sessions it finds in the process that holds them, and one opened again is in the new
 * one. Asked with no session named: a Ducter that has the op looks for one, an older one doesn't know it.
 */
async function olderThere(link: WorkerLink): Promise<Refusal | "reopen"> {
  const err = await link.call("compact", { key: "" }, 20_000).then(() => undefined, (e) => e);
  if (isOldOp(err)) return refuse("device_old", { device: link.name }, [{ do: "update", device: link.id }]).refusal;
  if (isOffline(err)) throw new DeviceOfflineError(link.name);
  if (isUnanswered(err)) throw err;
  return "reopen";
}

/** A compaction is the agent's own turn of the model: how long its answer may take. */
const COMPACT_MS = 10 * 60_000;

/** A HarnessSession whose process runs on a worker. Events arrive as WorkerSessionFrames. */
function remoteSession(link: WorkerLink, key: string, init: RemoteInit, from = 0): HarnessSession {
  let id = init.sessionId ?? "";
  // D772: an ACP agent on the worker asking for permission: held here for the person (the
  // runner's own askAcpPermission), answered by the person's next words, sent down as a send.
  let pending: AcpPermission | undefined = init.perm;
  let onPerm: ((p: AcpPermission) => void) | undefined;
  let busy = init.busy === true;
  let own = init.own;
  let busyHeard = false; // the computer said since the last send
  const queue: HarnessEvent[] = [];
  let reading = 0;
  // D1155: how far its numbered frames came, and how far they are dealt with.
  let got = from;
  let dealt = from;
  let numbered = false;
  let done: { error?: string; offline?: boolean; at?: number } | undefined;
  let wake: (() => void) | undefined;
  const linkFns = new Set<(s: "away" | "back") => void>();
  const off = link.onSession(key, (f: WorkerSessionFrame) => {
    // D293: the worker dropped and holds this session, or is back with it: no event, no end.
    if (f.t === "away" || f.t === "back") {
      for (const fn of linkFns) fn(f.t);
      return;
    }
    if (f.t !== "cdp" && f.n !== undefined) (got = f.n), (numbered = true);
    if (f.t === "perm") {
      pending = f.p;
      onPerm?.(f.p);
      return;
    }
    if (f.t === "ev") {
      busy = f.busy;
      busyHeard = true;
      if (f.sessionId) id = f.sessionId;
      if (f.own) own = f.own;
      queue.push(f.n === undefined ? f.ev : { ...f.ev, at: f.n });
    } else if (f.t === "end") done = { ...(f.error ? { error: f.error } : {}), ...(f.offline ? { offline: true } : {}), ...(f.n === undefined ? {} : { at: f.n }) };
    else return;
    wake?.();
  }, from);
  const call = (op: string, args: object, ms?: number) =>
    link.call<{ busy?: boolean }>(op, { key, ...args }, ms).then((r) => {
      if (typeof r?.busy === "boolean") busy = r.busy;
    });
  const asks = init.asks
    ? {
        pendingPermission: () => pending,
        onPermission(fn: (p: AcpPermission) => void) {
          onPerm = fn;
          if (pending) fn(pending);
        },
        async answerPermission(words: string) {
          const r = await link.call<{ busy?: boolean; taken?: boolean }>("send", { key, text: words, mode: "steer", keeps: true });
          pending = undefined;
          if (typeof r?.busy === "boolean") busy = r.busy;
          return r?.taken !== false; // a computer from before D1155 doesn't say: its agent's own queue has them
        },
      }
    : {};
  // D1161: its computer answers once the process there has ended; no answer is not known, and is asked again.
  let shut = false;
  const close = () => link.call("close", { key }, 10_000).then(() => void (shut = true), () => {});
  return {
    ...asks,
    // D1100: its computer keeps a numbered journal for it: the home can take it up again by its key.
    ...(link.numbered?.() ? { linkKey: key, took: (n: number) => link.ack?.(key, n) } : {}),
    // D994: the worker's own steps of this start (a worker before it says none).
    ...(Array.isArray(init.steps) ? { openSteps: init.steps.filter((x): x is OpenStep => !!x && typeof x.step === "string" && typeof x.ms === "number") } : {}),
    get id() {
      return id;
    },
    canSteer: init.canSteer,
    busy: () => busy,
    onLink(fn) {
      linkFns.add(fn);
    },
    async send(text, mode, images, files, inputId, once) {
      const was = busy;
      const unheard = () => (numbered ? got - dealt : queue.length + reading);
      const before = unheard();
      busyHeard = false;
      busy = busy || mode === "turn" || mode === undefined;
      // D1088: a skill folder the words say was brought goes first; the words then name its path there.
      text = await shipSkills(link, text);
      // D206: the pictures are files on the home; their bytes go down with the words.
      const pics = images?.length ? await Promise.all(images.map(async (i) => ({ mediaType: i.mediaType, name: basename(i.path), data: Buffer.from(await Bun.file(i.path).arrayBuffer()).toString("base64") }))) : undefined;
      // D259: so do the files the user sent; the worker keeps them and names its own path in the text.
      const docs = files?.length ? await Promise.all(files.map(async (f) => ({ name: f.name, home: f.path, data: Buffer.from(await Bun.file(f.path).arrayBuffer()).toString("base64") }))) : undefined;
      const r = await link.call<{ busy?: boolean; took?: number[]; behind?: number; since?: number }>("send", { key, text, mode, keeps: true, ...(pics ? { images: pics } : {}), ...(docs ? { files: docs } : {}), ...(inputId ? { inputId } : {}), ...(once ? { seqs: once.seqs } : {}) }, undefined, once?.id).catch((err) => {
        if (!busyHeard) busy = was; // refused: no turn began
        throw err;
      });
      if (typeof r?.busy === "boolean") busy = r.busy;
      return { ...(Array.isArray(r?.took) ? { took: r.took } : {}), ...((numbered || link.numbered?.()) && typeof r?.since === "number" ? { since: r.since } : {}), behind: (mode === "turn" || mode === undefined ? before : unheard()) + (typeof r?.behind === "number" ? r.behind : 0) };
    },
    interrupt: () => call("interrupt", {}).then(() => void (pending = undefined)),
    // D1155: its computer holds no such session, or knows its process has ended. No answer, or a computer from before: not known.
    gone: () => link.call<{ gone?: boolean } | null>("attach", { key }, 20_000).then((r) => r === null || r?.gone === true, () => false),
    // D521: a worker from D521 on says its session can stop one background job.
    ...(init.canTune ? { tune: (to: { model?: string; effort?: string }) => call("tune", to) } : {}),
    ...(init.canCompact ? { compact: () => call("compact", {}, COMPACT_MS) } : {}),
    ...(init.canCompact === undefined ? { older: () => olderThere(link) } : {}),
    commands: () => own?.commands,
    announced: () => (done ? undefined : own?.announced),
    look: () => link.call<RemoteInit | null>("attach", { key }, 5_000).then((r) => void (r?.own && (own = r.own)), () => {}),
    ...(init.canStop ? { stopBackground: (id: string) => call("stopBackground", { id }) } : {}),
    close() {
      off();
      return close();
    },
    shut: async () => shut || (await close(), shut),
    async *events() {
      for (;;) {
        while (queue.length) {
          const ev = queue.shift()!;
          reading = 1;
          yield ev;
          reading = 0;
          dealt = ev.at ?? dealt;
        }
        if (done) {
          off();
          if (done.at !== undefined) link.ack?.(key, done.at);
          if (done.offline) throw new DeviceOfflineError(link.name);
          if (done.error) throw new Error(done.error);
          return;
        }
        await new Promise<void>((r) => (wake = r));
        wake = undefined;
      }
    },
  };
}

/** "@<device id>:<profile>": a worker's profile in the main's browser host (core/src/browser/remote.ts). */
const workerProfile = (deviceId: string, profile: string) => `@${deviceId}:${profile}`;

/**
 * D157: a worker's browser place. Native and cua-driver browsers run beside the session there;
 * Ducter's own browser there is driven by the main's browser tools over the worker's socket, so
 * the main attaches the task to that worker's profile.
 */
async function remoteBrowser(link: WorkerLink, input: SidecarInput, ducter: DucterBrowserPort | undefined, guard: <T>(p: Promise<T>) => Promise<T>): Promise<BrowserSidecar> {
  const { dataDir, ...rest } = input;
  let w: SidecarWire;
  try {
    w = await guard(link.call<SidecarWire>("browser", { input: rest }, 60_000));
  } catch (err) {
    // A Ducter there from before D157 doesn't know the op.
    if (isOldOp(err)) throw new Error(refuse("device_old", { device: link.name }).message);
    throw err;
  }
  const evidenceDir = `${dataDir}/evidence/${input.taskId}`;
  if (w.driver === "ducter") {
    if (!ducter) throw new Error(`Ducter's browser on ${link.name} can't be driven from here`);
    const profile = workerProfile(link.id, w.profile ?? "default");
    return sidecarFromWire(
      { ...w, evidenceDir },
      {
        async ready() {
          const { mkdirSync } = await import("node:fs");
          mkdirSync(evidenceDir, { recursive: true });
          ducter.attach(input.taskId, { profile, evidenceDir, downloads: w.downloads ?? "" });
        },
        close: () => ducter.release(input.taskId),
      },
    );
  }
  return sidecarFromWire(w, {
    ready: () => guard(link.call<void>("browserReady", { taskId: input.taskId }, 60_000)).then(() => {}),
    close: () => link.call<{ closed: boolean }>("browserClose", { taskId: input.taskId }, 30_000).then((r) => !!r?.closed).catch(() => false),
  });
}

/** Sessions on the other end of a link: opened there, and taken up again by their key. */
export function remoteHarness(link: WorkerLink): Required<Pick<HarnessPort, "start" | "attach">> {
  const guard = <T>(p: Promise<T>) => p.catch((err) => Promise.reject(isOffline(err) ? new DeviceOfflineError(link.name) : err));
  return {
    async start(spec: SessionSpec) {
      const key = randomBytes(8).toString("hex");
      // D1088: the brief rides in the spec; a skill folder it says was brought goes first.
      spec = await shipSpec(link, spec);
      // The worker answers start before it sends the session's first frame, on one ordered
      // socket; the answer resolves in a microtask, so the listener is in place in time.
      const r = await guard(link.call<RemoteInit>("start", { key, spec }, remoteStartMs(spec.openWaitMs)));
      return remoteSession(link, key, r);
    },
    // D1100: the session is still there: from the number the Log got to, with no new process and no new turn.
    async attach(key, n) {
      if (!link.numbered?.()) return undefined;
      let r: (RemoteInit & { last: number }) | null;
      try {
        r = await guard(link.call<(RemoteInit & { last: number }) | null>("attach", { key }, 20_000));
      } catch (err) {
        if (isOffline(err)) throw err;
        // It can't be taken up: closed there before the task resumes by id, never two of one session. A close
        // nobody answered may still be going on: not gone, and asked again.
        const shut = () => link.call("close", { key }, 20_000).then(() => true, () => false);
        if (!(await shut())) throw new UnclosedError(shut);
        return undefined;
      }
      return r ? { session: remoteSession(link, key, r, n), more: r.last > n } : undefined;
    },
  };
}

export function remoteOps(link: WorkerLink, o: { ducter?: DucterBrowserPort } = {}): PlaceOps {
  const guard = <T>(p: Promise<T>) => p.catch((err) => Promise.reject(isOffline(err) ? new DeviceOfflineError(link.name) : err));
  /** D1163: the wire has no undefined: a computer that answers nothing answers null. */
  const ask = <T>(op: string, args: object, ms?: number) => guard(link.call<T | null>(op, args, ms)).then((r) => (r ?? undefined) as T);
  /** A look: away, too old or too slow, it can't tell. */
  const look = <T>(op: string, args: object, ms: number) => ask<T | undefined>(op, args, ms).catch(() => undefined);
  const old = () => refuse("device_old", { device: link.name }, [{ do: "update", device: link.id }]);
  /**
   * What changes something there (D1163). An older Ducter is a no with its way on (D1159). One that was
   * asked and never answered may have done it, so it never reads as "nothing happened". One that can't
   * be reached at all is thrown, as everywhere.
   */
  const act = async <T extends ActionResult>(op: string, args: object, ms: number): Promise<T | (ActionResult & { ok: false })> => {
    const reached = link.online();
    try {
      return await link.call<T>(op, args, ms);
    } catch (err) {
      if (isOldOp(err)) return old();
      if (isUnanswered(err) || (isOffline(err) && reached)) return refuse("device_silent", { device: link.name });
      throw isOffline(err) ? new DeviceOfflineError(link.name) : err;
    }
  };
  /** The workbench's no comes back as a value, so its code survives the way (wbErrorOf there). */
  const wb = async <T>(op: string, args: object, ms: number): Promise<T> => {
    const r = await guard(link.call<{ ok: true; answer: T } | { ok: false; error: WbError; message?: string }>(op, args, ms)).catch((err) => {
      const f = isOffline(err) ? new WbFail("offline") : new WbFail("unsupported", (err as Error).message);
      // An older one refuses what it doesn't know; one that was away was never asked.
      if (isOldOp(err as Error) || (isOffline(err) && !(err as { interrupted?: boolean }).interrupted)) f.sent = false;
      throw f;
    });
    if (!r?.ok) throw new WbFail(r?.error ?? "failed", r?.message);
    return r.answer;
  };
  return {
    device: link,
    browser: (input) => remoteBrowser(link, input, o.ducter, guard),
    plan: (place, taskId, title, move) => ask("plan", { place, taskId, title, ...(move ? { move } : {}) }),
    // D1127: ten minutes without word: a worker says while a download gets somewhere (`going`), and
    // the wait starts again; one from before says nothing and gets ten minutes in all.
    provision: (r) => ask<Provisioned | void>("provision", { resolved: r }, 10 * 60_000),
    harness: {
      ...remoteHarness(link),
      // #295: a worker's own agent catalogs, read there: a task's / and the New task card's
      // Where + Who resolve to this computer's installs and folders.
      inventory: (h, kind, cwd) => ask<NativeEntry[] | undefined>("inventory", { harness: h, kind, cwd }, 20_000),
      // D1163: /model and /effort in a task there are read against that computer's own list, as here.
      models: (h) => look<ListedModel[]>("models", { harness: h }, 20_000),
      available: async () => [],
    },
    merge: (place, how) => act("merge", { place, ...(how ? { how } : {}) }, 5 * 60_000),
    openPr: (place, pr) => act("openPr", { place, ...(pr ? { pr } : {}) }, 5 * 60_000),
    push: (place, o) => act("push", { place, ...(o?.open ? { open: true } : {}), ...(o?.to ? { to: o.to } : {}), ...(o?.first ? { first: o.first } : {}) }, 5 * 60_000),
    clonePush: (taskId, at, pr, to, first) => act("clonePush", { taskId, dir: at.dir, branch: at.branch, ...(pr ? { pr: true } : {}), ...(to ? { to } : {}), ...(first ? { first } : {}) }, 5 * 60_000),
    // #371: a worker that can't tell: the move asks first.
    remoteBranch: (place, branch) => look("remoteBranch", { place, branch }, 60_000),
    carry: (act, args) => ask("carry", { act, args }, 5 * 60_000),
    pushTarget: (taskId, place, at) => ask<PushTo>("pushTarget", { taskId, place, ...(at ? { at } : {}) }, 10_000).catch((err) => (isOldOp(err) ? { why: `${link.name} runs an older Ducter that can't say where a push goes; Ducter on ${link.name} has to be updated first, which the user can do in Your devices` } : undefined)),
    evidence: (place, cwd, evidence) => look("evidence", { place, cwd, evidence }, 10_000),
    changes: (place) => look("changes", { place }, 10_000),
    // D1163: away or silent, it is thrown, so the tidy asks again later; taken as "kept", the copy stayed for good.
    archive: (place, o) =>
      ask<ActionResult & { removed: boolean; bytes?: number; gone?: boolean }>("archive", { place, ...(o?.unstarted ? { unstarted: true } : {}) }, 60_000).catch((err) => (isOldOp(err) ? { ...old(), removed: false } : Promise.reject(err))),
    // D514, D1140: an older worker can't tell, so its copies stay.
    copyFacts: (place, brief) => (brief ? look("copyBrief", { place }, 15_000) : look("copyFacts", { place }, 60_000)),
    copiesTidy: (o) => look("copiesTidy", o, 40 * 60_000),
    scratchSizes: (min) => look("scratchSizes", { min }, 20 * 60_000),
    taskFolders: (ids) => look("taskFolders", { ids }, 20 * 60_000),
    leftTidy: (o) => look("leftTidy", o, 20 * 60_000),
    made: (a) => look("made", a, 30_000),
    copiesBack: (taskId) => ask<CopiesBack | undefined>("copiesBack", { taskId }, 20 * 60_000).catch((err) => (isOldOp(err) ? undefined : Promise.reject(err))),
    // D1112: a worker before 0.1.263 reads no idleMs and clears after an hour. A longer wait has its own name, which it refuses.
    scratchTidy: (taskId, since, idleMs) => look((idleMs ?? 0) > 3600_000 ? "scratchTidyAfter" : "scratchTidy", { taskId, ...(since ? { since } : {}), ...(idleMs ? { idleMs } : {}) }, 600_000),
    // D522: an older worker can't tell: the branch is named without the repository's convention.
    branchRules: (place) => look<string>("branchRules", { place }, 10_000).then((r) => (typeof r === "string" && r ? r : undefined)),
    // D206: why it can't be shown is the error's code; a worker from before D1163 says only the sentence (shownCode).
    shown: (a) =>
      guard(link.call<{ name: string; data: string }>(a.max === undefined ? "shown" : "shownAhead", { ...a, gz: true }, 60_000)).then(shownOf),
    wb: (a) => wb("wb", a, 30_000),
    wbFetch: (a) => wb("wbFetch", a, 70_000),
    // D142: one that can't keep a copy says why, and the task asks first.
    folder: {
      prepare: (taskId, folder) => ask<Awaited<ReturnType<FolderStore["prepare"]>>>("folderPrepare", { taskId, folder }, 10 * 60_000).catch((err) => (isOldOp(err) ? { ok: false as const, why: "copy_failed" as const, detail: old().message } : Promise.reject(err))),
      finish: (taskId) => look<void>("folderFinish", { taskId }, 60_000),
      changes: (taskId, opts) => look("folderChanges", { taskId, opts }, 60_000),
      undo: (taskId, opts) => act("folderUndo", { taskId, opts }, 10 * 60_000),
      keep: (taskId) => act("folderKeep", { taskId }, 60_000),
    },
  };
}
