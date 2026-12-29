// Whether Ducter's browser can start on this computer (D1230), judged by starting it, for the user and the
// system Ducter runs as now. "Installed" was once taken for "can browse", and it stayed true after the home
// moved from root to a normal user, whose Chrome the system stops. So what a start proved is kept with what it
// stood on (who, which computer, which system, which Chrome): any of it different, or no proof at all (a home
// from before this), and Chrome is started once in the background, bare: a folder of its own, none of a
// task's flags. Only that names a trouble of the computer. A start a task needed that failed asks for it at
// once: does it pass, the trouble is that launch's own, and mend.ts tries that one again.
//
// While it can't start, a few cheap facts are read every 15 seconds and Chrome is tried when one changed, and
// without at a growing gap: once the person has run the line, browsing is back with no restart and no tap.
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { release } from "node:os";
import { join } from "node:path";
import { APPARMOR_PROFILE, browserDir, checkChrome, USERNS_SWITCH } from "./chrome.ts";
import { freeOn, LOW_DISK, troubleOf, type BrowserTrouble } from "./trouble.ts";

const LOOK_MS = 15_000;
/** Tried anyway, for a change no fact shows: after 10 minutes, then twice as long each time, 6 hours at most. */
export const againAfter = (tries: number): number => Math.min(10 * 60_000 * 2 ** Math.max(0, tries - 1), 6 * 3600_000);
/** Started fine for this long: the next trouble is a new one. */
export const STOOD_MS = 24 * 3600_000;
/** After a change it is tried at each look for this long: the profile's file is written just before it is loaded. */
const FRESH_MS = 60_000;

const text = (p: string) => {
  try {
    return readFileSync(p, "utf8").trim();
  } catch {
    return "";
  }
};
const stamp = (p: string) => {
  try {
    const s = statSync(p);
    return `${s.mtimeMs}:${s.size}`;
  } catch {
    return "";
  }
};

/** What a proof stands on: the user, the computer, its system and the Chrome. */
export const standsOn = (chrome: { path: string; version?: string }): string =>
  createHash("sha256")
    .update(JSON.stringify([process.getuid?.() ?? "", process.platform, process.arch, release(), text("/etc/os-release"), text("/etc/machine-id"), text(USERNS_SWITCH), chrome.path, chrome.version ?? stamp(chrome.path)]))
    .digest("hex");
/** What a mend changes: AppArmor's switch and Ducter's profile, the libraries, the disk. */
export const mendFacts = (dataDir: string): string =>
  JSON.stringify([text(USERNS_SWITCH), stamp(APPARMOR_PROFILE), stamp("/etc/ld.so.cache"), (freeOn(dataDir) ?? Infinity) > LOW_DISK]);

type Chrome = { path: string; version?: string };
type Proof = { on: string; ok: true } | { on: string; ok: false; trouble: BrowserTrouble };

export interface CanStartOptions {
  dataDir: string;
  find: () => Chrome | undefined;
  /** Starts it once: true when it answered, why it can't, or undefined (a slow start proves neither). */
  prove?: (chrome: Chrome, signal: AbortSignal) => Promise<true | BrowserTrouble | undefined>;
  /** Whether a Chrome may start now at all (browsing isn't turned off, nothing is asked first or being installed). */
  may?: () => boolean;
  /** Whether it is judged before any task needs it (a server's). Where it isn't, a trouble that was met is looked at all the same. */
  ahead?: () => boolean;
  changed?: () => void;
  now?: () => number;
  /** How often it looks (default 15 s). */
  everyMs?: number;
  on?: (chrome: Chrome) => string;
  facts?: () => string;
}

export interface CanStart {
  /** Why it can't start here, as last proven; undefined: it can, or nobody has tried yet. */
  trouble(): BrowserTrouble | undefined;
  /** Looks now: starts Chrome when what is known doesn't stand any more. */
  look(): Promise<void>;
  /** After any look under way (a task is about to rely on it). */
  settled(): Promise<void>;
  /** A start a task needed: it worked (so it can), or it didn't: judged bare, now, unless it is known already. */
  heard(worked: boolean): Promise<void>;
  /** What a bare start elsewhere showed (the installer's). */
  proven(trouble: BrowserTrouble | undefined): void;
  start(): void;
  stop(): void;
}

const startOnce = (dataDir: string) => async (chrome: Chrome, signal: AbortSignal): Promise<true | BrowserTrouble | undefined> => {
  try {
    const r = await checkChrome(chrome.path, dataDir, process.platform, signal);
    return typeof r === "string" ? true : r;
  } catch (e) {
    return troubleOf(e);
  }
};

export function createCanStart(o: CanStartOptions): CanStart {
  const file = join(browserDir(o.dataDir), "can-start.json");
  const now = o.now ?? Date.now;
  const on = o.on ?? standsOn;
  const facts = o.facts ?? (() => mendFacts(o.dataDir));
  const prove = o.prove ?? startOnce(o.dataDir);
  let proof: Proof | undefined;
  try {
    const p = JSON.parse(readFileSync(file, "utf8")) as Proof;
    const c = o.find();
    // One from another user, computer or system proves nothing here.
    if (c && p?.on === on(c) && (p.ok === true || (p.ok === false && typeof p.trouble?.why === "string"))) proof = p;
  } catch {}
  let seen = "";
  /** Starts in a row that didn't work (a slow one too), and when the last one was good. */
  let tries = 0;
  let goodAt = Number.NEGATIVE_INFINITY;
  /** The last one said nothing at all. */
  let silent = false;
  /** A task's start failed: judged now, whatever is known. */
  let asked = false;
  const ending = new AbortController();
  let changedAt = Number.NEGATIVE_INFINITY;
  let triedAt = Number.NEGATIVE_INFINITY;
  let looking: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const keep = (p: Proof) => {
    const was = JSON.stringify(proof);
    proof = p;
    if (JSON.stringify(p) === was) return;
    try {
      mkdirSync(browserDir(o.dataDir), { recursive: true, mode: 0o700 });
      const part = `${file}.${randomBytes(3).toString("hex")}`;
      writeFileSync(part, JSON.stringify(p), { mode: 0o600 });
      renameSync(part, file);
    } catch {
      /* a full disk: known in memory, and proven again at the next start */
    }
    o.changed?.();
  };
  const failed = () => {
    const first = !tries || goodAt !== Number.POSITIVE_INFINITY;
    if (now() - goodAt > STOOD_MS) tries = 0;
    goodAt = Number.POSITIVE_INFINITY; // counted from its next good start
    if (first || now() - changedAt > FRESH_MS) tries++; // the few of one change count as one
  };
  const proven = (trouble: BrowserTrouble | undefined, chrome = o.find()) => {
    if (closed || !chrome) return;
    if (!trouble) {
      if (goodAt === Number.POSITIVE_INFINITY) goodAt = now();
      return keep({ on: on(chrome), ok: true });
    }
    failed();
    keep({ on: on(chrome), ok: false, trouble });
  };
  const known = (chrome: Chrome) => `${on(chrome)}|${facts()}`;
  const lookOnce = async () => {
    const chrome = o.find();
    if (!chrome) {
      // Removed: what was proven was about a Chrome that isn't there.
      if (proof) (proof = undefined), rmSync(file, { force: true }), o.changed?.();
      return;
    }
    if (o.may && !o.may()) return;
    const stands = proof?.on === on(chrome);
    const wanted = asked;
    asked = false;
    if (!wanted) {
      if (stands ? proof!.ok : o.ahead && !o.ahead() && !(proof && !proof.ok)) return;
      const f = known(chrome);
      const t = now();
      const other = f !== seen; // the first look of this process has nothing to compare with: tried then too
      seen = f;
      if (other && stands) changedAt = t;
      if (!other && t - changedAt > FRESH_MS && t - triedAt < againAfter(tries)) return;
      // One that never answers takes 20 seconds each time: a change is worth one try of it, not a minute of them.
      if (!other && silent && triedAt >= changedAt && t - triedAt < againAfter(tries)) return;
    } else seen = known(chrome);
    triedAt = now();
    const trouble = await prove(chrome, ending.signal);
    if (closed || o.find()?.path !== chrome.path) return;
    silent = trouble === undefined;
    if (trouble === undefined) return failed();
    proven(trouble === true ? undefined : trouble, chrome);
  };
  const look = () => (looking ??= lookOnce().catch((e) => console.warn("[browser] couldn't check whether Chrome starts:", (e as Error).message)).finally(() => (looking = undefined)));
  return {
    trouble: () => (proof && !proof.ok && o.find() ? proof.trouble : undefined),
    look,
    settled: async () => void (await looking),
    async heard(worked) {
      if (worked) return proven(undefined);
      if (closed || (proof && !proof.ok && o.find())) return;
      await looking; // one from before this start says nothing of it
      asked = true;
      await look();
      asked = false; // nothing may start now: judged by the next one that needs it
    },
    proven: (t) => proven(t),
    start() {
      if (timer || closed) return;
      void look();
      timer = setInterval(() => void look(), o.everyMs ?? LOOK_MS);
      (timer as { unref?: () => void }).unref?.();
    },
    stop() {
      closed = true;
      clearInterval(timer);
      ending.abort(); // its Chrome ends with it
    },
  };
}
