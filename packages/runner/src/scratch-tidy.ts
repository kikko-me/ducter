// D1000 (the author's Mac, 2026-12-11): a task's own scratch folder (`<data>/scratch/<id>`) was
// never tidied. Mem release runs left full clones there with Rust `target/` (10 GB a build) and
// `node_modules`: 151 GB and about 1.9 million files on one Mac, which Spotlight indexed and
// fseventsd tracked. Once a task is past its tidy horizon (D514's windows and keep-rules, decided
// by the runner), what a build or an install made again from the source goes:
//   - a folder that carries a CACHEDIR.TAG, whatever its name: the tool that made it (Cargo, uv, pytest …)
//     says by it that it can make it again (D1104: `rc3target`, `fixture-build` stayed for their names);
//   - a `node_modules` folder, and Next.js's `.next`.
// One written to within the last hour is somebody's running build (a container's, a detached one's) and stays (D1107).
// Sources, files the task wrote, its clones' git data and anything uncommitted stay: Continue on
// the task builds again. A marker file keeps the next sweep from walking a tidied folder again.
// Spotlight: the data folder is hidden (~/.ducter), which Spotlight leaves alone (VERIFIED with
// mdfind on the author's Mac); a `.metadata_never_index` file in an ordinary folder is NOT honored
// (VERIFIED: a probe folder with one was indexed; a folder named `*.noindex` was not).
//
// Every step is awaited (D1273): the home does this on the thread it answers on, for all its tasks a few seconds after a
// start and every hour. A folder is a read or two when it was tidied before, and ten thousands of files when it wasn't.
//
// So the task may go on meanwhile, and a scratch has one holder at a time: a start of its agent, or a word to it, stops
// the walk at once and waits for the one rename under way, never for the removing (`takeScratch`); while a turn runs
// nothing is walked. What goes is moved out first, beside the scratches (`scratch/.going`): never a half of it where a
// build looks, and never a folder of ours in a clone, where a `git add -A` would take it in.
import { access, chmod, lstat, mkdir, readdir, readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HarnessPort, HarnessSession } from "@ducter/protocol/src/internal.ts";
import { survey } from "./only-here.ts";
import { mountsIn, removeTree } from "./remove-tree.ts";
import { asideMayGo } from "./save-store.ts";
import { git } from "./run-git.ts";

const MARK = ".ducter-tidied";
/** The rules a marker was written under: one from before is looked at again. */
const RULES = "4";
/** bford.info/cachedir: a tag counts only when it begins with this. */
const TAG = "Signature: 8a477f597d28d172789f06886806bc55";
const there = (p: string) => access(p).then(() => true, () => false);
const tagged = (p: string) => readFile(join(p, "CACHEDIR.TAG"), "utf8").then((x) => x.startsWith(TAG), () => false);
/** Where a folder on its way out is, beside the scratches: `<task>-<n>`. A task's id has no dot, so this is nobody's scratch. */
const GOING = ".going";
const DEPTH = 7;

async function sizeOf(dir: string): Promise<number> {
  let n = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop()!;
    let names: string[];
    try {
      names = await readdir(d);
    } catch {
      continue;
    }
    for (const name of names) {
      const p = join(d, name);
      try {
        const s = await lstat(p);
        if (s.isDirectory()) stack.push(p);
        else n += s.size;
      } catch {}
    }
  }
  return n;
}

/** D1078: what a build makes again. A tagged cache; node_modules; a Bazel output base (its
 *  DO_NOT_BUILD_HERE or execroot), and a Bazel disk cache (cas and ac side by side). */
export async function rebuildable(p: string, name: string): Promise<boolean> {
  // An install's own mark, never the name alone (D1304): a folder somebody filled by hand has none.
  if (name === "node_modules") return (await Promise.all([".package-lock.json", ".yarn-integrity", ".yarn-state.yml", ".modules.yaml", ".bun", ".bin"].map((m) => there(join(p, m))))).some(Boolean);
  if (await tagged(p)) return true;
  if (name === ".next" && ((await there(join(p, "build-manifest.json"))) || await there(join(p, "cache")))) return true; // Next.js (D1107)
  // Bazel's download cache (D1111): every file in it is named by its own hash and fetched again.
  if (name !== ".git" && await there(join(p, "content_addressable", "sha256"))) return true;
  if ((await there(join(p, "DO_NOT_BUILD_HERE"))) || await there(join(p, "execroot"))) return true;
  return (await there(join(p, "cas"))) && await there(join(p, "ac"));
}

const LIVE_MS = 3600_000;
/** D1107: written to within `idleMs`: a folder in its first levels changed (Cargo's build/<crate>/<hash>/out is five down).
 *  Only folders are read, and it stops at the first new one, so it is quick on a big one. */
async function live(p: string, now: number, idleMs: number, depth = 0): Promise<boolean> {
  try {
    if (now - (await stat(p)).mtimeMs < idleMs) return true;
    if (depth >= 5) return false;
    for (const e of await readdir(p, { withFileTypes: true })) if (e.isDirectory() && (await live(join(p, e.name), now, idleMs, depth + 1))) return true;
    return false;
  } catch {
    return false;
  }
}

/**
 * D1304: whether a build's folder holds somebody's work too: in a repository, when git has files of it (vendored, and perhaps
 * patched) or would take some; and when a repository lies in it. An install that git isn't told to ignore is one all the same. Any doubt is a yes.
 */
async function holdsWork(scratch: string, parent: string, name: string): Promise<boolean> {
  const env = { GIT_CEILING_DIRECTORIES: await realpath(scratch).catch(() => scratch) };
  const top = await git(parent, ["rev-parse", "--is-inside-work-tree"], 20_000, undefined, env);
  const inRepo = top.ok || !/not a git repository/i.test(top.err);
  if (inRepo) {
    const has = await git(parent, ["--literal-pathspecs", "ls-files", "-z", ...(name === "node_modules" ? [] : ["-c", "-o", "--exclude-standard"]), "--", name], 60_000, undefined, env);
    if (!has.ok || has.err || has.out) return true;
  }
  if (!inRepo && name !== "node_modules") return false; // a cache of a tool's own, as uv's, keeps what it cloned
  const inside = await survey(join(parent, name));
  return !!inside.why || inside.repos.length > 0;
}

/** Moved out in one step. A folder made read-only (Bazel's own) can't be moved to another parent, nor out of one, until it is writable. */
async function moveOut(p: string, parent: string, to: string): Promise<boolean> {
  const go = () => rename(p, to).then(() => true, () => false);
  if (await go()) return true;
  const modes: [string, number][] = [];
  for (const d of [parent, p])
    try {
      const { mode } = await lstat(d);
      if (mode & 0o200) continue;
      await chmod(d, mode | 0o700);
      modes.push([d, mode]);
    } catch {}
  const gone = modes.length > 0 && (await go());
  for (const [d, mode] of modes) if (d === parent || !gone) await chmod(d, mode).catch(() => {});
  return gone;
}

interface Held {
  /** Its agent is starting, or words are on their way to it. */
  taking: number;
  /** Whether each of its sessions here is in a turn. */
  turns: Set<() => boolean>;
  walk?: { stop: boolean; moving?: Promise<unknown>; over: Promise<unknown> };
}
const holders = new Map<string, Held>();
const heldAt = (root: string): Held => holders.get(root) ?? (holders.set(root, { taking: 0, turns: new Set() }), holders.get(root)!);
const letGo = (root: string, h: Held) => void (!h.taking && !h.turns.size && !h.walk && holders.get(root) === h && holders.delete(root));
const inUse = (h: Held) => h.taking > 0 || [...h.turns].some((busy) => busy());
const rootOf = (dataDir: string, taskId: string) => join(dataDir, "scratch", taskId);

/** Whether the task has its scratch in hand here: its agent is starting, or is in a turn. */
export const scratchInHand = (dataDir: string, taskId: string): boolean => ((h) => !!h && inUse(h))(holders.get(rootOf(dataDir, taskId)));
/** A new name beside the scratches for something of this task's on its way out. What is left there is removed with the task's next tidying. */
export const goingDir = (dataDir: string) => join(dataDir, "scratch", GOING);
const goingName = (dataDir: string, taskId: string) => join(goingDir(dataDir), `${taskId}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);

/** The task goes on: a walk of its scratch ends here. The promise is the move under way; none: nothing to wait for. */
export function takeScratch(dataDir: string, taskId: string): Promise<unknown> | undefined {
  const w = holders.get(rootOf(dataDir, taskId))?.walk;
  if (w) w.stop = true;
  return w?.moving;
}

/** The same thing with some of its functions done another way; `it` itself isn't touched. */
const over = <T extends object>(it: T, own: Partial<T>): T =>
  new Proxy(it, {
    get(t, name) {
      if (Object.hasOwn(own, name)) return Reflect.get(own, name) as unknown;
      const v = Reflect.get(t, name, t) as unknown;
      return typeof v === "function" ? (v.bind(t) as unknown) : v;
    },
    set: (_t, name, v) => Reflect.set(own, name, v), // the runner puts a close of its own over a session's: over ours too, not under it
  });

/** An agent port whose sessions take their task's scratch when they start, are taken up again or are spoken to. `taskId`: whose they all are; else each start says it (`tmpFor`). */
export function holdingScratch(port: HarnessPort, dataDir: string, taskId?: string): HarnessPort {
  /** Kept from the tidy until `fn` is through; at once when nothing is being moved. */
  const taken = <T>(id: string, fn: () => Promise<T>): Promise<T> => {
    const root = rootOf(dataDir, id);
    const h = heldAt(root);
    h.taking++;
    const done = () => (h.taking--, letGo(root, h));
    const moving = takeScratch(dataDir, id);
    try {
      const p = moving ? moving.then(fn) : fn();
      void Promise.resolve(p).then(done, done);
      return p;
    } catch (err) {
      done();
      throw err;
    }
  };
  const held = (id: string, s: HarnessSession): HarnessSession => {
    const root = rootOf(dataDir, id);
    const h = heldAt(root);
    const busy = () => s.busy();
    h.turns.add(busy);
    const ended = () => (h.turns.delete(busy), letGo(root, h));
    return over(s, {
      // One that ends by itself is closed by nobody. Its own promises are handed on: what it says arrives not one tick later
      // (what an agent has read is told apart from what it hasn't by what came first).
      events: () => {
        const all = s.events();
        return {
          [Symbol.asyncIterator]() {
            const its = all[Symbol.asyncIterator]();
            return {
              next: () => {
                const p = its.next();
                p.then((r) => void (r.done && ended()), ended);
                return p;
              },
              ...(its.return ? { return: (v?: unknown) => its.return!(v) } : {}),
            };
          },
        };
      },
      send: (...a: Parameters<HarnessSession["send"]>) => taken(id, () => s.send(...a)),
      close: () => {
        ended();
        return s.close();
      },
    });
  };
  return over(port, {
    start: (spec: Parameters<HarnessPort["start"]>[0]) => {
      const id = taskId ?? spec.tmpFor;
      return id ? taken(id, async () => held(id, await port.start(spec))) : port.start(spec);
    },
    ...(taskId && port.attach ? { attach: (...a: Parameters<NonNullable<HarnessPort["attach"]>>) => taken(taskId, async () => ((got) => got && { ...got, session: held(taskId, got.session) })(await port.attach!(...a))) } : {}),
  });
}

/** Removes the rebuildable folders in one task's scratch; what went and its size. Never follows a link.
 *  `since` (D1078): the task's last change; a scratch tidied before it (the task built again) is looked at again.
 *  `idleMs` (D1111): a build folder goes once nothing was written in it for this long, never less than an hour.
 *  `live`: something stays for now (written to lately, in the task's hands, not removable): look again, no marker is left. */
export async function tidyScratch(dataDir: string, taskId: string, since?: string, now = Date.now(), idleMs = LIVE_MS): Promise<{ removed: string[]; bytes: number; live?: number }> {
  if (!/^[A-Za-z0-9_-]+$/.test(taskId)) return { removed: [], bytes: 0 };
  const root = rootOf(dataDir, taskId);
  let h: Held;
  while ((h = heldAt(root)).walk) await h.walk.over; // another one goes through it: this one finds its marker. It may have let the scratch go: looked up again each time
  let end = () => {};
  const me: NonNullable<Held["walk"]> = { stop: false, over: new Promise<void>((r) => (end = r)) };
  h.walk = me;
  try {
    return await tidyNow(dataDir, taskId, root, () => (me.stop ||= inUse(h)), me, since, now, idleMs);
  } finally {
    h.walk = undefined;
    letGo(root, h);
    end();
  }
}

async function tidyNow(dataDir: string, taskId: string, root: string, stopped: () => boolean, me: NonNullable<Held["walk"]>, since: string | undefined, now: number, idleMs: number) {
  const removed: string[] = [];
  let bytes = 0;
  let stay = 0;
  const out = join(dataDir, "scratch", GOING);
  // What was moved out before and not removed: Ducter stopped meanwhile, or something in it couldn't go.
  for (const name of (await readdir(out).catch(() => [] as string[])).filter((n) => n.slice(0, n.lastIndexOf("-")) === taskId)) {
    // A copy, whose save may have been cut off with the power: then this is the only one there is.
    if (!(await asideMayGo(dataDir, taskId, join(out, name), name))) {
      stay++;
      continue;
    }
    const b = await sizeOf(join(out, name));
    if (await removeTree(join(out, name))) removed.push(`${GOING}/${name}`), (bytes += b);
    else stay++;
  }
  try {
    if (!(await stat(root)).isDirectory()) return { removed, bytes };
    const mark = await readFile(join(root, MARK), "utf8").catch(() => undefined);
    if (mark !== undefined) {
      const [at = "", rules] = mark.trim().split(" ");
      if (rules === RULES && (!since || at >= since)) return { removed, bytes, ...(stay ? { live: stay } : {}) };
    }
  } catch {
    return { removed, bytes };
  }
  const walk = async (d: string, depth: number) => {
    let names: string[];
    try {
      names = await readdir(d);
    } catch {
      return;
    }
    for (const name of names) {
      if (stopped()) return;
      const p = join(d, name);
      let s;
      try {
        s = await lstat(p);
      } catch {
        continue;
      }
      if (!s.isDirectory() || name === ".git") continue;
      if (await rebuildable(p, name)) {
        if (await live(p, now, Math.max(idleMs, LIVE_MS))) {
          stay++;
          continue;
        }
        if (stopped()) return;
        // D1304: a disk mounted in it is somebody else's, and files git has, or would take, are somebody's work.
        if ((await mountsIn(p))?.length !== 0 || (await holdsWork(join(dataDir, "scratch"), d, name))) continue;
        await mkdir(out, { recursive: true }).catch(() => {});
        const aside = join(out, `${taskId}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
        if (stopped()) return; // looked at and moved in one go: whoever takes the scratch waits for this move, or finds it before
        const moving = moveOut(p, d, aside);
        me.moving = moving;
        const gone = await moving;
        me.moving = undefined;
        if (!gone) {
          stay++;
          continue;
        }
        const b = await sizeOf(aside);
        removed.push(p.slice(root.length + 1));
        bytes += b;
        if (!(await removeTree(aside))) stay++;
        continue;
      }
      if (depth < DEPTH) await walk(p, depth + 1);
    }
  };
  await walk(root, 1);
  if (stopped()) stay++;
  if (stay) return { removed, bytes, live: stay }; // no marker: the next sweep looks again
  try {
    await writeFile(join(root, MARK), `${new Date().toISOString()} ${RULES}`);
  } catch {}
  return { removed, bytes };
}
