// D1210 (design/move.md §5a): where this data folder stands in a move, and the only ways that changes.
// Each state is one file; each change is one rename or one delete of it, so of two that race one wins,
// and a kill leaves the state before or the one after. Only "home" may run (startCore asks here).
// D1211 (design/box.md): what arrives is checked beside this folder, in `<folder>.incoming`, and let in by one
// rename there; whoever starts next puts it in this one's place (settleMove).
import { createHash, randomInt, randomUUID } from "node:crypto";
import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync, type Stats } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { constants, Database } from "bun:sqlite";
import { FOLDER_NAME } from "@ducter/protocol/src/ducter-folder.ts";
import type { MoveAside, MoveRedo, MoveView } from "@ducter/protocol/src/arrive.ts";
import { kindOfUrl, normalizeBase, type ReachWay } from "@ducter/protocol/src/reach.ts";
import { addDevice, carryDevice, forgetDevices, newPlace, openDeviceAuth } from "./auth.ts";
import { readKeys, writeKey } from "@ducter/protocol/src/keys.ts";
import { anewWriter } from "./backup-writer.ts";
import { addWay, readWays, removeWay } from "./reach-book.ts";

/** home: may run. held: stopped, being sent. gone: let go. */
export type MoveStand = "home" | "held" | "gone";

export const MOVE_FROZEN = "move-frozen.json";
export const MOVE_HELD = "move-held.json";
export const MOVE_GONE = "move-gone.json";
export const MOVE_RECEIVED = "move-receiving.json";
export const MOVE_ARRIVED = "move-arrived.json";
/** What the old one knows of this move (the release, where to). Says nothing about the state. */
export const MOVE_OUT = "move-out.json";
export const MOVE_LOCK = "move-send.lock";
/** How far a send is, for the door (move-door.ts): never decides anything. */
export const MOVE_PROGRESS = "move-progress.json";
/** The person said to stop the tasks still going. */
export const MOVE_NOW = "move-now";
/** The person chose to start here rather than bring theirs. */
export const MOVE_FRESH = "move-fresh";
/** The place this computer, and its own app, get in the moved Ducter's device list. */
export const MOVE_AFTER = "move-after.json";
/** Its app's own, in the shape the app keeps it (remote.go), until the app has read it. */
export const MOVE_APP = "move-app.json";
/** D1265: which Log file runs here, and up to where its letters may have gone from another copy of it. */
export const MOVE_LETTERS = "letters-before.json";
/** D1303: up to which event the Log came back from an older copy, so that what was said after it is lost. Goes along with the Log. */
export const LOG_BACK = "log-came-back.json";
/** None of them ever travels. */
export const MOVE_FILES = [MOVE_FROZEN, MOVE_HELD, MOVE_GONE, MOVE_RECEIVED, MOVE_ARRIVED, MOVE_OUT, MOVE_PROGRESS, MOVE_NOW, MOVE_FRESH, MOVE_AFTER, MOVE_APP, MOVE_LETTERS];

export interface MoveOut {
  v: 1;
  id: string;
  /** The release, as typed: given out only once this one is gone. */
  code: string;
  /** Where the new one listens for it. */
  address: string;
  /** Where devices reach the new one. */
  ways: ReachWay[];
  events: number;
  at: string;
  /** What of this folder went along, by its first names: the rest is only here. */
  carried?: string[];
  /** ISO: the new one said it has the release. */
  taken?: string;
}
export interface MoveReceived {
  v: 1;
  from: { computer: string; partner: string };
  at: string;
  log?: { events: number };
  /** Absent for a bundle file: nobody can release it. */
  id?: string;
  release?: string;
  ways?: ReachWay[];
  /** What to sign in to again. */
  redo?: MoveRedo[];
  /** The device that asked for it: it stays connected. `fp`: the key it knows this computer by. */
  asked?: { device: string; fp: string };
  /** Where the old one reached this one while it waited, when that isn't the home's own port (move-door.ts). */
  listen?: { host: string; port: number };
  /** What this computer had before, kept beside. */
  aside?: MoveAside;
  /** The person has seen that it arrived. */
  closed?: string;
}

const read = <T>(dataDir: string, name: string): T | undefined => {
  try {
    return JSON.parse(readFileSync(join(dataDir, name), "utf8")) as T;
  } catch {
    return undefined;
  }
};
export const readOut = (dataDir: string) => read<MoveOut>(dataDir, MOVE_OUT);

/** What is in it is on the disk, also after a power cut. */
export function syncFile(path: string): void {
  const fd = openSync(path, "r+");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
/** The folder's own entries on disk (not every system can; the rename still stands). */
export function syncDir(dir: string): void {
  try {
    const fd = openSync(dir, "r");
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {}
}
/** Under its name only once all of it is on the disk and reads back as it is: a full disk can take a part and say nothing. */
export function putDurable(path: string, bytes: Uint8Array): void {
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, bytes, { mode: 0o600 });
    syncFile(tmp);
    if (!readFileSync(tmp).equals(bytes)) throw Object.assign(new Error("the disk didn't keep what was written"), { code: "EIO" });
    renameSync(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
  syncDir(dirname(path));
}
export const writeDurable = (path: string, body: unknown): void => putDurable(path, Buffer.from(`${JSON.stringify(body, null, 2)}\n`));
/** One file to another name, or gone (no `to`): false when somebody else was first. */
function turn(dataDir: string, from: string, to?: string): boolean {
  try {
    if (to) renameSync(join(dataDir, from), join(dataDir, to));
    else rmSync(join(dataDir, from));
  } catch (e) {
    if ((e as { code?: string }).code === "ENOENT") return false;
    throw e;
  }
  syncDir(dataDir);
  return true;
}

/** The folder itself, where a link leads to it. */
const real = (dataDir: string) => {
  try {
    return realpathSync(dataDir);
  } catch {
    // Put aside for a moment (settleMove): a link still says where it goes.
    try {
      return resolve(dirname(dataDir), readlinkSync(dataDir));
    } catch {
      return resolve(dataDir);
    }
  }
};
/** What arrives waits here, on the data's own disk. */
export const incomingOf = (dataDir: string) => `${real(dataDir)}.incoming`;
/** The same while it is still coming in. Nothing in it counts. */
export const comingOf = (dataDir: string) => `${real(dataDir)}.coming`;
/** What a send packs, beside the folder it packs. */
export const outgoingOf = (dataDir: string) => `${real(dataDir)}.outgoing`;
/** The folder that was here, until everything that stays with this computer is taken out of it. */
const beforeOf = (dataDir: string) => `${real(dataDir)}.before`;
/** What a stopped or killed one left. */
export const sweepComing = (dataDir: string) => rmSync(comingOf(dataDir), { recursive: true, force: true });
/** One at a time comes in beside a folder, whoever brings it: this Ducter, another process, the command line. It can be busy for long without a word (search is made at once), so only a dead process or a day lets it go. */
export const comingLock = (dataDir: string): (() => void) | undefined => ((dir) => sendLock(dirname(dir), `${basename(dir)}.coming.lock`, 86_400_000))(real(dataDir));
/** The same at a start, when nobody can be at it but a process of its own. */
export function sweepLeftComing(dataDir: string): void {
  const unlock = existsSync(comingOf(dataDir)) ? comingLock(dataDir) : undefined;
  if (unlock) sweepComing(dataDir), unlock();
}

/** The folder can be put aside and replaced: asked before anything is sent, never found out after the old one let go. */
export function canSwap(dataDir: string): boolean {
  const dir = real(dataDir);
  const probe = `${dir}.${process.pid}.probe`;
  try {
    if (existsSync(dir) && statSync(dir).dev !== statSync(dirname(dir)).dev) return false; // itself a mount
    mkdirSync(probe, { recursive: true, mode: 0o700 });
    rmSync(probe, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

/** Kinds of the Log that exist only once a person said or started something. */
export const PERSON_KINDS = ["user_msg", "task_open", "routine", "keep", "import_run"] as const;
/** Partners the person made (partners.json: the first one is everybody's). */
export function madePartners(dataDir: string): boolean {
  const others = read<{ others?: unknown[] }>(dataDir, "partners.json")?.others;
  return Array.isArray(others) && others.length > 0;
}
/** This folder is a computer's that does tasks for another Ducter (`ducter worker`): what is in it is in use. */
export const helpsAnother = (dataDir: string) => existsSync(join(dataDir, "worker.json"));
/** Nobody has said anything to the Ducter in this folder yet (read from its files; a running one asks its own Log). */
export function isNewHome(dataDir: string): boolean {
  if (madePartners(dataDir) || helpsAnother(dataDir)) return false;
  const path = join(dataDir, "ducter.db");
  if (!existsSync(path)) return true;
  let db: Database | undefined;
  try {
    db = new Database(path, constants.SQLITE_OPEN_READWRITE); // an unclosed Log's own -wal is read too
    db.exec("PRAGMA busy_timeout=3000");
    return db.query(`SELECT 1 FROM events WHERE kind IN (${PERSON_KINDS.map(() => "?").join(",")}) LIMIT 1`).get(...PERSON_KINDS) == null;
  } catch {
    return false; // can't be read: never taken for an empty one
  } finally {
    db?.close();
  }
}

/** The person's yes to Ducter's browser in its container (browser/container-yes.ts): for the computer it was given on. */
export const CONTAINER_YES = "browser-in-container.json";

/** What a move never carries: it stays with this computer, or is made again there (D504 §2). */
export const NOT_CARRIED = new Set([
  "accounts",
  "agents-seen.json",
  "agents-answered.json",
  "alive.json",
  "backup-next.json", // a new place nobody has said yes to (backup-home.ts): the one there is goes on
  "backup-work", // what a backup keeps on this computer for itself (backup-home.ts)
  "bin",
  "browser",
  CONTAINER_YES,
  "checks",
  "disk-account.json", // how far this home's own Log was read for what tasks left, by computer (disk-account.ts): beside another Log, or an older one, words would count as read that never were. Read anew, a file only stays longer
  "docker-mark", // the `docker` in front of a task's own (docker-mark.ts), made again there
  "doctor-data",
  FOLDER_NAME, // the Ducter folder (projects, working copies) when it is in here: code stays where it is
  ...["ducter.db", "devices.db"].flatMap((db) => [db, `${db}-journal`, `${db}-shm`, `${db}-wal`]), // by their own way (move-bundle.ts)
  "handsets.json",
  "tasks-opened.jsonl", // when Tasks was opened: it stays on the computer it is about, as people were told (tasks-opened.ts)
  "holders",
  "holders-home",
  "home.json",
  "in-terminal.json",
  "kept-keys",
  "key-grants.json",
  "link.db",
  "local-key", // made again there
  "login-path", // this computer's own folders of programs (agent-path.ts)
  ...MOVE_FILES,
  "own-phone.json",
  "phone",
  "program", // a newer Ducter for this computer's container image (box-program.ts)
  "scratch",
  "seen", // what they saw of each change (seen.ts), with its text: it never leaves the computer it was kept on, as they are told
  "saved", // by its own way
  "shadow.db", // what the check on big work would have done here, written by versions before D1249: notes beside this home, never part of it
  "task-keys",
  "tidy-book.json", // what the tidy on this computer has seen and written down to go, by its clock and its disk (tidy-book.ts): it stays with the scratch it is about, and saved work that arrives counts its days from there on
  "tools",
  "updates",
  "web-look",
  "worker.json",
  "worktrees",
]);
/** Of those, what was only this folder's life as a home or a worker, or travelled by its own way. */
const OVER = (n: string) => MOVE_FILES.includes(n) || /^(ducter|devices)\.db/.test(n) || ["holders", "holders-home", "home.json", "in-terminal.json", "saved", "worker.json", "backup-next.json", "backup-work", "disk-account.json"].includes(n);
/** This computer's own, whoever runs on it. */
const TOOLS = (n: string) => isCopy(n) || n === "browser-profiles" || (NOT_CARRIED.has(n) && !WORK.has(n) && n !== "link.db" && n !== "shadow.db");
/** Folders of people's work: what tasks made or were given. A computer that does tasks fills them after the move too. */
export const WORK: ReadonlySet<string> = new Set([FOLDER_NAME, "evidence", "media", "media-in", "saved-work", "scratch", "snapshots", "worktrees"]);
/**
 * With NOT_CARRIED and WORK, the one place that says what everything in the folder is (home-files.test.ts fails for a name none
 * of them has). KEYS: opens something, or signs in to it. LISTS: Ducter's own.
 */
const names = (s: string) => s.trim().split(/\s+/);
export const KEYS: ReadonlySet<string> = new Set(names(`apns.json backup-status.json backup-up.json backup.json backup.key bridge-connection.json channel-binding.json channels.json
  connection-tokens.json connections.json env gh handovers harness home-key.pem keys.env left-out.json mcp-bridge mcp.secret oo-signed-out partner partner-drafts partners phone.json
  plugin-dev.key plugin-sources plugin-state plugins push-gate push.json reach.json skills-in stand-in task-sources.json worker-task.xml`));
export const LISTS: ReadonlySet<string> = new Set(names(`.doctor-passed abilities.json agent-times.json agent-updates.json agents-latest.json ambient.json anywhere app-offers.json app-reads.json auto-checks auto-ready.json backup-said.json
  bridge-said bridge-space-pick.json browser-exit.json browser-profiles calendars.json calls.db catalogs.json close-loop-repaired.json contacts-mac.json contacts.json device-name disk-told.json doorbells.json ducter.service edits edits-written figures
  findings.json firstrun.json folder.json folders.json free-budget.json github-blind.json goal-trial going.json hand-rules.json helpers.json import-plugins.json import-repositories.json imports.json land.json ${LOG_BACK} marks.json mem-files.json
  mem-plugins.json memory-watch.json no-home no-outside notes-mac.json notes-watch.json notes.json official-index.json onhand-away.json outside.json partners.json paused.json persona.json pins.json placement-mem.json plugin-clone- plugin-clone-agent plugin-peek- plugin-tmp- plugin-update- plugins.json proactive.json
  proactive.lease profiles projects.json public-url records.json redo.json repo-install- rules.json run said-memory.json settings.json sidebar.json skill-autos.json standing.json task-groups.json task-sources-handover.json task-sources-pile.json theme-clone- theme-state.json
  unit-refreshed.json update-all.json updater.json views.json watch.json wm-section.json
  acted acted-facts ask-read auto-wakes branch-name cross done-left drafts fresh-look front goal-go judge keep-brief keep-end keep-examples keep-moving keep-over keep-ready keep-round keep-rules keep-words next-step phone-loan pieces pile pr-finish ready-go said-read spot stand-in-score task-gist task-names
  triage work-read`));
/** What a Ducter nobody has used yet writes by itself. Everything else in the folder is somebody's, a name nobody has heard of too. */
const BY_ITSELF: ReadonlySet<string> = new Set(names(".doctor-passed agents-latest.json calls.db close-loop-repaired.json devices.db going.json home-key.pem land.json log-came-back.json left-out.json link.db mcp.secret official-index.json plugin-dev.key proactive.json proactive.lease updater.json watch.json"));
/** And with these only what opening its page once leaves there: the page's language, the key a notice is signed with. */
const LOOKED_AT: Record<string, (x: Record<string, any>) => boolean> = {
  "settings.json": (x) => Object.keys(x).every((k) => k === "uiLocales"),
  "push.json": (x) => !x.subs?.length && !x.settings?.quiet && !x.settings?.done && Object.keys(x.settings ?? {}).every((k) => k === "quiet" || k === "done"),
};
/** In its partner's folder too. Anything more there is somebody's. */
const PARTNER_BORN = names("state.json .claude/settings.local.json");
/** What a program leaves while it runs. */
const RUNS = names("app.log desktop.log ducter.log worker.log worker.pid backup.lock backup-key.lock move-send.lock");
const known = (n: string) => [NOT_CARRIED, WORK, KEYS, LISTS].some((x) => x.has(n));
/** Made anew by whoever runs next: its logs, and what stands beside a file of ours while that is written. Anything else of such a name is somebody's. */
export const isTransient = (n: string) =>
  n === ".DS_Store" || isCopy(n) || RUNS.includes(n.replace(/\.\d+$/, "")) || /\.(sock|db-(journal|wal|shm))$/.test(n) || (n.endsWith(".tmp") && [/\.tmp$/, /\.[\w-]+\.tmp$/].some((x) => known(n.replace(x, ""))));
/** In the home: what came when its place was taken (left-out.ts). */
export const FROM = "From the backup";
/** Whose a file of the home is. "content": the person's own, what they said, gave or had made. Undefined: nobody has said; whoever hands files on treats it as a key. */
export function whatIs(path: string): "content" | "keys" | "saved" | "list" | undefined {
  const [top, in_, ...rest] = (path.startsWith(`${FROM}/`) ? path.slice(FROM.length + 1) : path).split("/") as [string, ...string[]];
  const n = top.replace(/ \([^()]*\)(?=\.\w+$|$)/, ""); // a second one of a name has its day in it
  if (n === "saved") return "saved";
  // Ducter's own marks among them, the keys of links to them too, begin with a dot, and so does what programs keep keys in.
  const dot = [in_, ...rest].some((x) => x?.startsWith("."));
  if (in_ && !dot && (WORK.has(n) || n === "autos" || (n === "apps" && rest.length))) return "content";
  return KEYS.has(n) || dot ? "keys" : LISTS.has(n) || NOT_CARRIED.has(n) ? "list" : undefined;
}
export const isCopy = (name: string) => /^[^/\\]{1,200}\.ducter$/.test(name) && !name.startsWith(".");

/**
 * Finishes what a kill left half done: a folder that was let in takes this one's place. Only a start may
 * ask (cmdUp, the stand-in's end, startCore), with nothing running in the folder any more.
 */
export function settleMove(dataDir: string): void {
  const [dir, incoming, before] = [real(dataDir), incomingOf(dataDir), beforeOf(dataDir)];
  rmSync(`${before}.old`, { recursive: true, force: true });
  // 0.1.324 put what it received in place at once.
  if (existsSync(join(dir, MOVE_RECEIVED)) && !existsSync(incoming)) renameSync(dir, incoming);
  if (existsSync(join(incoming, MOVE_ARRIVED))) {
    if (existsSync(dir)) {
      if (existsSync(before)) tidyBefore(dir, before);
      renameSync(dir, before);
    }
    renameSync(incoming, dir);
    syncDir(dirname(dir));
  }
  if (existsSync(before) && existsSync(dir)) tidyBefore(dir, before);
  if (existsSync(join(dir, MOVE_AFTER)) && moveStand(dir) === "home" && !sending(dir)) dropAfter(dir);
}
const has = (path: string) => lstatSync(path, { throwIfNoEntry: false });
const filesIn = (path: string): string[] => (has(path)!.isDirectory() ? readdirSync(path, { recursive: true, withFileTypes: true }).filter((x) => !x.isDirectory() && x.name !== ".DS_Store").map((x) => relative(path, join(x.parentPath, x.name)).split(sep).join("/")) : [""]);
const anyIn = (path: string): boolean => (has(path)!.isDirectory() ? readdirSync(path).some((n) => n !== ".DS_Store" && anyIn(join(path, n))) : true);
/** What in a folder nobody has said anything to is somebody's all the same: a sign-in or a card saved there, a setting, a project. `to`: the home that comes there; a key it has too is no reason. */
export function theirsIn(dir: string, to?: string): string[] {
  return readdirSync(dir).filter((n) => {
    if (n !== "saved" && (BY_ITSELF.has(n) || TOOLS(n) || isTransient(n) || OVER(n))) return false;
    const x = LOOKED_AT[n] && read<Record<string, any>>(dir, n);
    if (x && LOOKED_AT[n]!(x)) return false;
    if (n === "keys.env" && to) return ((is) => Object.entries(readKeys(dir)).some(([k, v]) => is[k] !== v))(readKeys(to));
    if (n === "partner") return filesIn(join(dir, n)).some((f) => !PARTNER_BORN.includes(f));
    return n === "saved" ? readdirSync(join(dir, n)).some((x) => x !== "key" && anyIn(join(dir, n, x))) : anyIn(join(dir, n));
  });
}
/** That in the few words a screen has for it. */
const kindsOf = (theirs: string[]): MoveAside["what"] => [...new Set(theirs.map((n) => (n === "saved" ? "saved" : WORK.has(n) || whatIs(`${n}/x/x`) === "content" ? "files" : "settings") as MoveAside["what"][number]))];

/**
 * What `from` has and `to` hasn't goes there; what both have is `to`'s. Returned: what differs, still in `from`.
 * `newer`: only what was written since: the rest went along, and what the other one deleted stays so.
 */
function bringOver(from: string, to: string, since: number, newer = false): string[] {
  const left: string[] = [];
  for (const n of readdirSync(from)) {
    const [a, b] = [join(from, n), join(to, n)];
    const [x, y] = [has(a)!, has(b)];
    const went = x.isFile() && x.mtimeMs <= since;
    if (newer && (went || (x.isDirectory() && !y && !writtenSince(a, since)))) continue;
    if (!y) renameSync(a, b);
    else if (x.isDirectory() && y.isDirectory()) left.push(...bringOver(a, b, since, newer));
    // Not touched since it went along: the one that came back is this one, or newer.
    else if (n !== ".DS_Store" && !(went && y.isFile()) && !sameFile(a, b, x, y)) left.push(a);
  }
  return left;
}
/** A file, or anything else that isn't a folder, that wasn't there when it left. */
const writtenSince = (dir: string, since: number): boolean =>
  readdirSync(dir).some((n) => {
    const x = has(join(dir, n))!;
    return x.isDirectory() ? writtenSince(join(dir, n), since) : x.mtimeMs > since;
  });
export const sameFile = (a: string, b: string, x: Stats, y: Stats) => (x.isSymbolicLink() && y.isSymbolicLink() ? readlinkSync(a) === readlinkSync(b) : x.isFile() && y.isFile() && x.size === y.size && sameBytes(a, b));
/** Some at a time: a film may be larger than what this computer can hold. */
function sameBytes(a: string, b: string): boolean {
  const [x, y] = [openSync(a, "r"), openSync(b, "r")];
  try {
    const [p, q] = [Buffer.allocUnsafe(1 << 20), Buffer.allocUnsafe(1 << 20)];
    for (let at = 0; ; ) {
      const n = readSync(x, p, 0, p.length, at);
      if (readSync(y, q, 0, q.length, at) !== n || p.compare(q, 0, n, 0, n)) return false;
      if (!n) return true;
      at += n;
    }
  } finally {
    closeSync(x), closeSync(y);
  }
}

/**
 * The folder that was here goes, but nothing in it that is only here: what no move carries, whatever its name,
 * and what tasks made here since. A kill in between: the next start goes on.
 */
function tidyBefore(dir: string, before: string): void {
  const gone = existsSync(join(before, MOVE_GONE));
  const out = read<MoveOut>(before, MOVE_OUT);
  // Something of somebody's is in it, or something was said to the one that ran here after all: it is kept, whole, but for this computer's own tools.
  const theirs = gone ? [] : theirsIn(before, dir);
  const talked = !gone && !isNewHome(before);
  const kept = talked || theirs.length > 0;
  const since = out ? Date.parse(out.at) : 0;
  const left: string[] = [];
  for (const n of readdirSync(before)) {
    const [a, b] = [join(before, n), join(dir, n)];
    const [x, y] = [has(a)!, has(b)];
    if (OVER(n) || (isTransient(n) && !isCopy(n))) continue;
    if (kept) {
      if (!y && TOOLS(n)) renameSync(a, b);
      continue;
    }
    // Without a list of what went along (a new Ducter, or one that left before there was one): a file that could have, did.
    const went = !WORK.has(n) && (out?.carried ? out.carried.includes(n) : !NOT_CARRIED.has(n) && !isCopy(n) && !x.isDirectory());
    if (went && !x.isDirectory()) continue;
    if (!y) {
      if (!went || writtenSince(a, since)) renameSync(a, b);
    } else if (x.isDirectory() && y.isDirectory()) left.push(...bringOver(a, b, since, went));
    else if (!NOT_CARRIED.has(n) && !sameFile(a, b, x, y)) left.push(a);
  }
  syncDir(dir);
  const aside = `${before}-${Date.now()}`;
  if (kept) {
    // Said before it is so: after a kill in between the next start says it again, with the name it has then.
    const arrived = read<MoveReceived>(dir, MOVE_ARRIVED);
    if (arrived) writeDurable(join(dir, MOVE_ARRIVED), { ...arrived, aside: { at: aside, what: [...(talked ? ["talk" as const] : []), ...kindsOf(theirs)] } });
    renameSync(before, aside);
  }
  else {
    // Only what differs is kept beside: the rest of a folder that had let go is all in the one that came back.
    if (gone)
      for (const a of left) {
        const to = join(aside, relative(before, a));
        mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
        renameSync(a, to);
      }
    // One rename, then the deleting: half a folder is never looked at again.
    const trash = `${before}.old`;
    rmSync(trash, { recursive: true, force: true });
    renameSync(before, trash);
    rmSync(trash, { recursive: true, force: true });
  }
}

export function moveStand(dataDir: string): MoveStand {
  const has = (f: string) => existsSync(join(dataDir, f));
  return has(MOVE_GONE) ? "gone" : has(MOVE_HELD) ? "held" : "home";
}
/** What waits beside this folder: checked, or let in and about to take its place. */
export function incomingStand(dataDir: string): "received" | "arrived" | undefined {
  const dir = incomingOf(dataDir);
  if (existsSync(join(dir, MOVE_ARRIVED))) return "arrived";
  return existsSync(join(dir, MOVE_RECEIVED)) || existsSync(join(dataDir, MOVE_RECEIVED)) ? "received" : undefined;
}
export const readReceived = (dataDir: string) => read<MoveReceived>(incomingOf(dataDir), MOVE_RECEIVED) ?? read<MoveReceived>(dataDir, MOVE_RECEIVED);
export const readArrived = (dataDir: string) => read<MoveReceived>(dataDir, MOVE_ARRIVED);
/** Not here after all: what was received goes, and the Ducter here is as it was. */
export function dropReceived(dataDir: string): void {
  const dir = incomingOf(dataDir);
  if (turn(dir, MOVE_RECEIVED)) rmSync(dir, { recursive: true, force: true });
}

/** Why a home can't start here, for a log line; undefined when it can. */
export function cantRun(dataDir: string): string | undefined {
  const s = moveStand(dataDir);
  if (s === "gone") return "this Ducter has moved to another computer: run `ducter move` to see where, and the way back";
  if (s === "held") return "this Ducter is being moved to another computer: run `ducter move` to see the ways on";
}

const LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export const newRelease = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("")).join("-");
export const releaseHash = (code: string) => createHash("sha256").update(`ducter-release\n${code.toUpperCase().replace(/[^A-Z0-9]/g, "")}`).digest("hex");

/** home → held. The home does this itself, right before it stops. */
export const hold = (dataDir: string, pid: number) => writeDurable(join(dataDir, MOVE_HELD), { v: 1, pid, at: new Date().toISOString() });
/** The process that was the home when it was held (it may still be stopping). */
export const heldBy = (dataDir: string) => read<{ pid?: number }>(dataDir, MOVE_HELD)?.pid;
/** held → gone: from here on only the new one may run. False: it was taken back meanwhile. */
export const letGo = (dataDir: string) => turn(dataDir, MOVE_HELD, MOVE_GONE);
/** held → home. False: not held (any more). */
export function takeBack(dataDir: string): boolean {
  // The freeze first: a kill in between leaves it held, never running with its work held.
  if (!existsSync(join(dataDir, MOVE_HELD))) return false;
  rmSync(join(dataDir, MOVE_FROZEN), { force: true });
  return turn(dataDir, MOVE_HELD);
}
/** gone → home, on the person's word that the new one is gone. */
export function takeOver(dataDir: string): boolean {
  if (!existsSync(join(dataDir, MOVE_GONE))) return false;
  rmSync(join(dataDir, MOVE_FROZEN), { force: true });
  otherRan(dataDir);
  if (!turn(dataDir, MOVE_GONE)) return false;
  rmSync(join(dataDir, MOVE_OUT), { force: true });
  return true;
}
/** received → arrived: from here on that folder is the home. Everything before the rename may be done twice. `whole`: nothing ran on the Log since it was packed. */
export function arrive(dataDir: string, now = Date.now(), whole = false): boolean {
  const r = readReceived(dataDir);
  if (!r) return false;
  settleMove(dataDir); // one 0.1.324 left in place
  const dir = incomingOf(dataDir);
  // A tailnet name and a home-network address belong to the computer it left; so does its name.
  for (const w of readWays(dir, { env: {} })) if ((w.kind === "tailnet" || w.kind === "lan") && !r.ways?.some((x) => normalizeBase(x.url) === normalizeBase(w.url))) removeWay(dir, w.url);
  r.ways?.forEach((w, i) => addWay(dir, w.kind, w.url, { primary: i === 0 }));
  rmSync(join(dir, "device-name"), { force: true });
  // The one that asked stays connected; what this computer was for the one that comes back is over.
  if (r.asked && existsSync(join(dataDir, "devices.db"))) carryDevice(dataDir, dir, r.asked.device);
  const after = readAfter(dataDir);
  if (after) forgetDevices(dir, [after.worker.id, ...(after.app ? [after.app.id] : [])]);
  // It writes its backups under a name of its own from here on (backup-writer.ts).
  const backups = read<Parameters<typeof anewWriter>[0]>(dir, "backup.json");
  if (backups) writeDurable(join(dir, "backup.json"), anewWriter(backups, now));
  // A key typed here to sign an agent in meanwhile.
  if (moveStand(dataDir) === "home") {
    const has = readKeys(dir);
    for (const [k, v] of Object.entries(readKeys(dataDir))) if (!(k in has)) writeKey(dir, k, v);
  }
  otherRan(dir, whole);
  return turn(dir, MOVE_RECEIVED, MOVE_ARRIVED);
}
/** Another copy of this Log ran, or may have: the next start here counts none of its letters as unsent. */
const otherRan = (dataDir: string, whole = false) => writeDurable(join(dataDir, MOVE_LETTERS), { v: 1, ...(whole ? { whole } : {}) });
interface LetterMark {
  /** The Log's file: its inode, and when it was made. Linux gives a deleted file's number to the next one. */
  file?: string;
  born?: string;
  /** Where files have no time they were made: this start's own mark, here and beside the folder. */
  run?: string;
  upTo?: number;
  /** That was a move, and no word was lost in it. */
  whole?: boolean;
  /** The last letter handed to Mem, and the Log's event that says so. */
  last?: { opId: string; seq: number };
  /** The letter this Log was found not to know: said once. An old folder copied back again doesn't carry it. */
  over?: string;
}
/** The same mark beside the folder: a whole folder copied back over itself brings its own mark along. */
export const besideOf = (dataDir: string, what: "letters" | "backups") => `${real(dataDir)}.${what}.json`;
const lettersBeside = (dataDir: string) => besideOf(dataDir, "letters");
/** D1265: written before each letter goes, outside the Log: a Log that doesn't know this letter is an older one. */
export function markLetter(dataDir: string, last: { opId: string; seq: number }): void {
  const was = read<LetterMark>(dataDir, MOVE_LETTERS);
  writeDurable(join(dataDir, MOVE_LETTERS), { v: 1, ...was, last });
  try {
    writeDurable(lettersBeside(dataDir), { v: 1, ...(was?.run ? { run: was.run } : {}), last });
  } catch {} // a folder whose parent can't be written (a container's volume): the one inside stands alone
}
export interface LogFile {
  file: string;
  born: string;
  /** `born` is really that. Some systems say 0, or the last change, which moves with every write. */
  sure: boolean;
}
/** Not the device's number: that can be another one after a restart. */
export function logFile(dataDir: string): LogFile {
  try {
    const { ino, birthtimeNs, ctimeNs } = statSync(join(dataDir, "ducter.db"), { bigint: true });
    return { file: String(ino), born: String(birthtimeNs), sure: birthtimeNs > 0n && birthtimeNs !== ctimeNs };
  } catch {
    return { file: "", born: "", sure: false };
  }
}
/**
 * D1265: the last event at which this folder may be a copy of one that ran on: what was on its way to another
 * agent then may have gone. After a move; when the Log doesn't know the last letter that went (a backup put
 * back, whichever way it was copied); and when it is another file than the one that ran here. A whole computer
 * put back from a snapshot brings the marks back too: nothing here can tell.
 */
export function lettersBefore(dataDir: string, head: number, knows: (last: { opId: string; seq: number }) => boolean, now = logFile(dataDir)): number {
  const was = read<LetterMark>(dataDir, MOVE_LETTERS);
  let beside: LetterMark | undefined;
  try {
    beside = JSON.parse(readFileSync(lettersBeside(dataDir), "utf8")) as LetterMark;
  } catch {}
  const lost = [beside?.last, was?.last].find((l) => !!l && !knows(l));
  const older = !!lost && lost.opId !== was?.over;
  // One written down before there was more than the number has only that.
  const itself = !!was && was.file === now.file && (was.born ? was.born === now.born : !was.run || was.run === beside?.run);
  const same = itself && !older;
  if (same && was.born) return was.upTo ?? 0;
  const upTo = same ? (was.upTo ?? 0) : was || older ? head : 0; // none: the first start that writes it down
  let run = now.sure ? undefined : randomUUID();
  // The letter beside the folder stays: it names what this computer sent last, whatever is copied back into the folder.
  if (run)
    try {
      writeDurable(lettersBeside(dataDir), { v: 1, ...(beside?.last ? { last: beside.last } : {}), run });
    } catch {
      run = undefined; // no place beside: the number alone
    }
  const kept = same ? { ...(was.last ? { last: was.last } : {}), ...(was.over ? { over: was.over } : {}) } : lost ? { over: lost.opId } : {};
  writeDurable(join(dataDir, MOVE_LETTERS), { v: 1, file: now.file, ...(now.sure ? { born: now.born } : {}), ...(run ? { run } : {}), upTo, ...(was?.whole && !older && (same || !was.file) ? { whole: true } : {}), ...kept });
  return upTo;
}
/**
 * D1303: up to which event this Log is an older copy of one that went on, so that what was said then, and named, is lost. 0: nothing was.
 * Asked at the start, after `lettersBefore` and before anything new is written. A move whose old home let go and then said so itself lost
 * nothing. A Log copied over the running one's own file leaves no mark; how far the tidy had read it does.
 */
export function logCameBack(dataDir: string, head: number): number {
  const letters = read<LetterMark>(dataDir, MOVE_LETTERS);
  const was = read<{ upTo?: number }>(dataDir, LOG_BACK);
  const books = read<{ visits?: { upto?: number } }>(dataDir, "disk-account.json");
  const older = (books?.visits?.upto ?? 0) > head + 1;
  // One an earlier Ducter packed can't say whether it had come back itself.
  const moved = letters?.whole && was ? 0 : (letters?.upTo ?? 0);
  const upTo = Math.max(was?.upTo ?? 0, moved, older ? head : 0);
  if (!was || was.upTo !== upTo) writeDurable(join(dataDir, LOG_BACK), { v: 1, upTo });
  if (older) rmSync(join(dataDir, "disk-account.json"), { force: true }); // its numbers are of the other Log
  return upTo;
}
/** The release for a received folder: the right one lets it in. The old home says it itself only while it stands still, which it has since before it packed. */
export function takeRelease(dataDir: string, code: string, id?: string, from: "typed" | "old home" = "typed"): "ok" | "wrong" | "none" {
  const r = readReceived(dataDir);
  // Said again because the first answer was lost: it is let in already.
  const in_ = r ? undefined : (read<MoveReceived>(incomingOf(dataDir), MOVE_ARRIVED) ?? readArrived(dataDir));
  if (in_?.release && in_.release === releaseHash(code) && (id === undefined || id === in_.id)) return "ok";
  if (!r?.release) return "none";
  if ((id !== undefined && id !== r.id) || releaseHash(code) !== r.release) return "wrong";
  return arrive(dataDir, undefined, from === "old home") ? "ok" : "none";
}

interface Place {
  id: string;
  token: string;
}
/** What this computer is once the moved Ducter runs elsewhere: one that does tasks for it, and its app. */
export interface MoveAfter {
  v: 1;
  /** This computer's name there. */
  name: string;
  worker: Place;
  app?: Place;
  /** The app's file was written: once, or one it has taken would come back. */
  appGiven?: boolean;
}
export const readAfter = (dataDir: string) => read<MoveAfter>(dataDir, MOVE_AFTER);
/** Their places in the list that is about to be packed. Asked again (a second try) they are the same ones. */
export function mintAfter(dataDir: string, o: { computer: string; platform: string; app: boolean }): MoveAfter {
  const had = readAfter(dataDir);
  if (had) {
    const auth = openDeviceAuth(dataDir);
    const live = auth.isLive(had.worker.id) && (!had.app || auth.isLive(had.app.id));
    auth.close();
    if (live) return had;
    dropAfter(dataDir);
  }
  // Written first: a kill in between leaves no place nobody knows of.
  const after: MoveAfter = { v: 1, name: o.computer, worker: newPlace(), ...(o.app ? { app: newPlace() } : {}) };
  writeDurable(join(dataDir, MOVE_AFTER), after);
  addDevice(dataDir, after.worker, { name: o.computer, kind: "worker", platform: o.platform, computer: o.computer });
  if (after.app) addDevice(dataDir, after.app, { name: o.computer, kind: "client", platform: o.platform, computer: o.computer, form: "app" });
  return after;
}
/** This computer runs its own Ducter again: its places, and the worker they were for, are over. */
export function dropAfter(dataDir: string): void {
  const a = readAfter(dataDir);
  if (a) {
    forgetDevices(dataDir, [a.worker.id, ...(a.app ? [a.app.id] : [])]);
    if (read<{ token?: string }>(dataDir, "worker.json")?.token === a.worker.token) rmSync(join(dataDir, "worker.json"), { force: true });
  }
  for (const f of [MOVE_APP, MOVE_AFTER]) rmSync(join(dataDir, f), { force: true });
}

export const wayTo = (url: string): ReachWay => ({ kind: kindOfUrl(url), url: normalizeBase(url), primary: true });
export const saveOut = (dataDir: string, o: MoveOut) => writeDurable(join(dataDir, MOVE_OUT), o);

export function pidAlive(pid: number | undefined): boolean {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as { code?: string }).code === "EPERM";
  }
}
const mine = new Set<string>();
/** A send touches its lock every few seconds: a number alone can be another program's after a restart. */
const LOCK_STALE_MS = 3 * 60_000;
const lockHeld = (file: string, pid: number, stale = LOCK_STALE_MS) => {
  try {
    return pidAlive(pid) && Date.now() - statSync(file).mtimeMs < stale;
  } catch {
    return false;
  }
};
/** One `ducter move --to` at a time in a folder. Undefined: another one runs. */
export function sendLock(dataDir: string, name = MOVE_LOCK, stale = LOCK_STALE_MS): (() => void) | undefined {
  const file = join(dataDir, name);
  mkdirSync(dataDir, { recursive: true, mode: 0o700 }); // a new computer's isn't there yet
  for (let i = 0; i < 2; i++) {
    try {
      writeFileSync(file, String(process.pid), { flag: "wx", mode: 0o600 });
      mine.add(file);
      const beat = setInterval(() => {
        try {
          utimesSync(file, new Date(), new Date());
        } catch {}
      }, 5000);
      beat.unref?.();
      return () => {
        clearInterval(beat);
        if (mine.delete(file)) rmSync(file, { force: true });
      };
    } catch (e) {
      if ((e as { code?: string }).code !== "EEXIST") throw e;
      const pid = Number(readFileSync(file, "utf8"));
      // In a container the next process often has the killed one's number.
      if ((pid !== process.pid || mine.has(file)) && lockHeld(file, pid, stale)) return undefined;
      rmSync(file, { force: true });
    }
  }
  return undefined;
}

/** What a send says about itself. The app shows it; the folder's own state is never read from it. */
export interface MoveProgress {
  at: "connecting" | "finishing" | "packing" | "sending" | "checking" | "ended";
  running?: string[];
  /** Where it is sent, as it was typed. */
  address?: string;
  sent?: number;
  size?: number;
  broke?: MoveView["broke"];
  when?: string;
}
export const readProgress = (dataDir: string) => read<MoveProgress>(dataDir, MOVE_PROGRESS);
export function sayProgress(dataDir: string, p: MoveProgress | undefined): void {
  const file = join(dataDir, MOVE_PROGRESS);
  try {
    if (!p) return rmSync(file, { force: true });
    writeFileSync(`${file}.tmp`, JSON.stringify({ ...p, when: new Date().toISOString() }), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  } catch {
    /* a full disk stops no move */
  }
}

/** A `ducter move --to` is under way in this folder. */
export function sending(dataDir: string, name = MOVE_LOCK): number | undefined {
  try {
    const pid = Number(readFileSync(join(dataDir, name), "utf8"));
    return pid && lockHeld(join(dataDir, name), pid) ? pid : undefined;
  } catch {
    return undefined;
  }
}

/**
 * gone: gives the new one the release. True once it has it (or it already runs: an address of its own
 * proves the home's key, which only a home does). `locked`: whoever asks has the send lock.
 */
export async function giveRelease(dataDir: string, proves: (url: string) => Promise<boolean>, locked = false): Promise<boolean> {
  const o = readOut(dataDir);
  if (!o || moveStand(dataDir) !== "gone") return false;
  if (o.taken) return true;
  let ok = false;
  let unlock: (() => void) | undefined;
  try {
    const at = `${o.address}/move/release`;
    // Somebody answers there. Only then, and only until it has answered, nobody takes this one over (whoever does has the same lock): no word is said here that the new one takes for not said.
    await fetch(`${at}?id=${encodeURIComponent(o.id)}`, { signal: AbortSignal.timeout(10_000) });
    unlock = locked ? () => {} : sendLock(dataDir);
    if (!unlock || moveStand(dataDir) !== "gone") return false;
    const r = await fetch(at, { method: "POST", body: JSON.stringify({ id: o.id, code: o.code }), headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(10_000) });
    ok = r.ok && ((await r.json()) as { taken?: unknown }).taken === o.id;
  } catch {
  } finally {
    unlock?.();
  }
  if (!ok) ok = (await Promise.all(o.ways.map((w) => proves(w.url)))).some(Boolean);
  if (!ok) return false;
  // Taken over here while the answer was on its way (cmdOtherGone): the new one runs, so this one doesn't.
  if (moveStand(dataDir) !== "gone") writeDurable(join(dataDir, MOVE_GONE), { v: 1, at: o.at });
  saveOut(dataDir, { ...(readOut(dataDir) ?? o), taken: new Date().toISOString() });
  return true;
}
