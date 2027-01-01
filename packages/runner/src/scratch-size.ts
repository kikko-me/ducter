// D1174: what each task's scratch folder on this computer holds: its size, and the big files outside any
// working copy or build folder (built programs, disk images: 158 of haswell's 283 GB on 2026-12-26, which no
// rule reached, since nothing on disk says whether a file can be made again). Reads only.
import { lstat, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { bazelRoots, treeSizes } from "./tree-tidy.ts";

export const BIG_FILE = 50 * 1024 * 1024;
const TOP = 60;
/** A folder with more names than this isn't asked about: everything in it stays. */
const BESIDE = 200;
const DEPTH = 7;
const SKIP = new Set([".git", "node_modules", "target", ".next"]);

export interface BigFile {
  /** From the task's scratch folder. */
  path: string;
  /** What it takes on the disk; `size`: how long it is (a file with holes is longer). */
  bytes: number;
  idleMs: number;
  /** D1303: what tells this very file from another put in its place. */
  size: number;
  mtimeMs: number;
  /** The newest of its times: written, changed in any way, or come here (a copy keeps the old date of the writing). */
  newest: number;
  ino: number;
  /** D1303: the other names in its folder: where words name one of them, it stays. None: too many to ask about. */
  beside?: string[];
}
export interface ScratchSize {
  task: string;
  bytes: number;
  /** Of these, outside the folder: what Bazel built from copies in it (D1248). */
  outside?: number;
  /** D1303: of these, every file outside a working copy and a build folder, big or small. */
  loose: number;
  /** The biggest first, at most sixty. */
  big: BigFile[];
}

export async function sizes(root: string, names: string[], oneDisk = false): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let i = 0; i < names.length; i += 200) {
    const p = Bun.spawn(["du", oneDisk ? "-skx" : "-sk", ...names.slice(i, i + 200)], { cwd: root, stdin: "ignore", stdout: "pipe", stderr: "ignore", env: { ...process.env, LC_ALL: "C" } });
    const timer = setTimeout(() => p.kill(), 10 * 60_000);
    for (const l of (await new Response(p.stdout).text()).split("\n")) {
      const m = /^(\d+)\s+(.+)$/.exec(l);
      if (m) out.set(m[2]!, Number(m[1]) * 1024);
    }
    clearTimeout(timer);
  }
  return out;
}

/** When a file was last anything but left alone. */
export const newestOf = (s: { mtimeMs: number; ctimeMs: number; birthtimeMs: number }) => Math.max(s.mtimeMs, s.ctimeMs, s.birthtimeMs);
/** Something that keeps history or saved work: nothing in it is a loose file. A bare repository's packs are big, and have no `.git` beside them. */
export async function store(dir: string, names: string[]): Promise<boolean> {
  const has = (...xs: string[]) => xs.every((x) => names.includes(x));
  if ([".git", ".hg", ".svn", ".jj", "copies.git", "copy.json"].some((x) => names.includes(x)) || /(\.git|^saved-work)$/.test(basename(dir))) return true;
  return has("HEAD", "objects") || has("config", "data", "snapshots") || has("objects", "info", "pack") || (has("info", "pack") && basename(dir) === "objects");
}

async function looseFiles(dir: string, now: number): Promise<{ big: BigFile[]; loose: number }> {
  const out: BigFile[] = [];
  let loose = 0;
  const walk = async (d: string, rel: string, depth: number): Promise<void> => {
    const es = await readdir(d, { withFileTypes: true }).catch(() => []);
    const names = es.map((e) => e.name);
    if (depth > 0 && (names.includes("CACHEDIR.TAG") || (await store(d, names)))) return;
    for (const e of es) {
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (depth < DEPTH && !SKIP.has(e.name)) await walk(join(d, e.name), at, depth + 1);
      } else if (e.isFile()) {
        const s = await lstat(join(d, e.name)).catch(() => undefined);
        const bytes = s ? Math.min(s.size, s.blocks * 512) : 0;
        loose += bytes;
        if (s && bytes >= BIG_FILE) out.push({ path: at, bytes, idleMs: Math.max(0, now - newestOf(s)), size: s.size, mtimeMs: s.mtimeMs, newest: newestOf(s), ino: s.ino, ...(names.length <= BESIDE ? { beside: names.filter((n) => n !== e.name && !(depth === 0 && n === "tmp")) } : {}) });
      }
    }
  };
  await walk(dir, "", 0);
  return { big: out.sort((a, b) => b.bytes - a.bytes).slice(0, TOP), loose };
}

/** Every task's scratch here of at least `min` bytes, the biggest first. */
export async function scratchSizes(dataDir: string, min: number, now = Date.now(), roots = bazelRoots()): Promise<ScratchSize[]> {
  if (process.platform === "win32") return []; // no du
  const root = join(dataDir, "scratch");
  const names = (await readdir(root, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && /^[A-Za-z0-9_-]+$/.test(e.name) && !e.name.startsWith("-")).map((e) => e.name);
  const trees = await treeSizes(dataDir, roots);
  const own = await sizes(root, names);
  const out: ScratchSize[] = [];
  for (const task of new Set([...own.keys(), ...trees.keys()])) {
    const outside = trees.get(task) ?? 0;
    const bytes = (own.get(task) ?? 0) + outside;
    if (bytes >= min) out.push({ task, bytes, ...(outside ? { outside } : {}), ...(await looseFiles(join(root, task), now)) });
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

/** The note below, where it stands in the Log among other words: on one line, from its first words to its last. */
const NOTE = /\[Ducter\] Your scratch folder on (?:(?!\[Ducter\]|\\n|\n)[^])*? Delete what this work no longer needs \((?:(?!\[Ducter\]|\\n|\n)[^])*?This needs no reply and no mention to the user\./g;
/** Words without what Ducter itself said there: its list of a task's big files names every one of them to nobody. */
export const withoutNote = (words: string) => (words.includes("[Ducter] Your scratch folder on ") ? words.replace(NOTE, "") : words);
const gb = (n: number) => `${(n / 1024 ** 3).toFixed(n < 10 * 1024 ** 3 ? 1 : 0)} GB`;
/** What a task hears before its next words, when its scratch has grown big: it alone knows what it still needs. */
export function scratchNote(s: ScratchSize, on: string, free?: number): string {
  const top = s.big.slice(0, 6).map((f) => `${f.path} ${gb(f.bytes)}, ${Math.round(f.idleMs / 3600_000)} h old`);
  return `[Ducter] Your scratch folder on ${on} holds ${gb(s.bytes)}${s.outside ? `, ${gb(s.outside)} of it Bazel's output for the copies in it (kept outside; \`bazel clean --expunge\` in a copy clears that copy's)` : ""}${free !== undefined ? `, and that disk has ${gb(free)} left` : ""}.${top.length ? ` The biggest files outside your working copies: ${top.join("; ")}.` : ""} Delete what this work no longer needs (builds and images a newer one replaced, copies you can make again), and from here on reuse or replace one file rather than keep one per round. Keep whatever the user was given or still has to see. This needs no reply and no mention to the user.`;
}
