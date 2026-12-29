// Whether Ducter's browser can start on this computer (D-PENDING-BROWSER), judged by starting it, for the user and the
// system Ducter runs as now. "Installed" was once taken for "can browse", and it stayed true after the home
// moved from root to a normal user, whose Chrome the system stops. So what a start proved is kept with what it
// stood on (who, which computer, which system, which Chrome): any of it different, or no proof at all (a home
// from before this), and Chrome is started once in the background. A start a task needed counts the same.
//
// While it can't start, a few cheap facts are read every 15 seconds and Chrome is tried when one changed
// (and now and then without): once the person has run the line, browsing is back with no restart and no tap.
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { release } from "node:os";
import { join } from "node:path";
import { APPARMOR_PROFILE, browserDir, checkChrome, USERNS_SWITCH } from "./chrome.ts";
import { freeOn, lasting, LOW_DISK, troubleOf, type BrowserTrouble } from "./trouble.ts";

const LOOK_MS = 15_000;
/** Tried anyway after this long, for a change none of the facts show. A failing start costs a quarter of a second. */
const ANYWAY_MS = 30 * 60_000;
/** Memory comes and goes by itself. */
const MEMORY_MS = 5 * 60_000;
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
  JSON.stringify([text(USERNS_SWITCH), stamp(APPARMOR_PROFILE), stamp("/etc/ld.so.cache"), (freeOn(dataDir) ?? Infinity) > LOW_DISK * 4]);

type Chrome = { path: string; version?: string };
type Proof = { on: string; ok: true } | { on: string; ok: false; trouble: BrowserTrouble };

export interface CanStartOptions {
  dataDir: string;
  find: () => Chrome | undefined;
  /** Starts it once: true when it answered, why it can't, or undefined (a slow start proves neither). */
  prove?: (chrome: Chrome) => Promise<true | BrowserTrouble | undefined>;
  /** Whether looking may start a Chrome now (browsing is on, nothing is asked first). */
  may?: () => boolean;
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
  /** A start a task needed: it worked, or why not. */
  heard(trouble: BrowserTrouble | undefined): void;
  start(): void;
  stop(): void;
}

const startOnce = (dataDir: string) => async (chrome: Chrome): Promise<true | BrowserTrouble | undefined> => {
  try {
    const r = await checkChrome(chrome.path, dataDir);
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
  let slow = false;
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
  const heard = (trouble: BrowserTrouble | undefined, chrome = o.find()) => {
    if (closed || !chrome) return;
    if (!trouble) return keep({ on: on(chrome), ok: true });
    if (!lasting(trouble)) return;
    seen = facts();
    triedAt = now();
    keep({ on: on(chrome), ok: false, trouble });
  };
  const lookOnce = async () => {
    const chrome = o.find();
    if (!chrome) {
      // Removed: what was proven was about a Chrome that isn't there.
      if (proof) (proof = undefined), rmSync(file, { force: true }), o.changed?.();
      return;
    }
    if (o.may && !o.may()) return;
    const stands = proof?.on === on(chrome);
    if (stands && proof!.ok) return;
    const t = now();
    if (!stands && slow && t - triedAt < MEMORY_MS) return;
    if (stands) {
      const f = facts();
      if (f !== seen) {
        // The first look of this process has nothing to compare with: tried then too.
        seen = f;
        changedAt = t;
      }
      const wait = proof!.ok === false && proof!.trouble.why === "memory" ? MEMORY_MS : ANYWAY_MS;
      if (t - changedAt > FRESH_MS && t - triedAt < wait) return;
    }
    triedAt = t;
    const trouble = await prove(chrome);
    if (closed || o.find()?.path !== chrome.path) return;
    slow = trouble === undefined;
    if (trouble === undefined) return;
    if (trouble === true) keep({ on: on(chrome), ok: true });
    else if (lasting(trouble)) {
      if (!stands) seen = facts();
      keep({ on: on(chrome), ok: false, trouble });
    }
  };
  const look = () => (looking ??= lookOnce().catch((e) => console.warn("[browser] couldn't check whether Chrome starts:", (e as Error).message)).finally(() => (looking = undefined)));
  return {
    trouble: () => (proof && !proof.ok && o.find() ? proof.trouble : undefined),
    look,
    settled: async () => void (await looking),
    heard: (t) => heard(t),
    start() {
      if (timer || closed) return;
      void look();
      timer = setInterval(() => void look(), o.everyMs ?? LOOK_MS);
      (timer as { unref?: () => void }).unref?.();
    },
    stop() {
      closed = true;
      clearInterval(timer);
    },
  };
}
