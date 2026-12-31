// D1285: an edit in place, on the computer that holds the task's working copy. Two rules:
//
// 1. A write happens once per id. What is about to be written is noted first (the file before and after, on disk for
//    good), under <dataDir>/edits-written/<task>/, and only then the file is written. The same id again is answered from
//    that note, whatever broke off in between: a link, this process, the whole computer.
// 2. Whether the person's edit is in a pull request is asked of git by file, never by line: a line taken out, or one more
//    among equal ones, can't be found by looking for it.
import { chmodSync, closeSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { cleanRel, WB_READ_CAP, WB_WRITE_CAP, type WbAnswer, type WbRequest } from "@ducter/protocol/src/workbench.ts";
import { lineDiff } from "./line-diff.ts";
import { gitWithin } from "./long-git.ts";
import { git } from "./places.ts";
import { confine, notGits, real, rootOf, textOf, versionOf, WbFail, within, type WbCtx } from "./workbench.ts";

export const WRITTEN_DIR = "edits-written";
/** A note this old is asked for by nobody any more. */
const KEPT_MS = 90 * 24 * 3_600_000;
/** How long a file that is being written is waited for, and how long it has to stand still. */
const BUSY_MS = 5_000, STILL_MS = 30;

type EditReq = Extract<WbRequest, { op: "edit" }>;
type LookReq = Extract<WbRequest, { op: "edit_look" }>;
type Edited = Extract<WbAnswer, { op: "edit" }>;
type WriteReq = Extract<WbRequest, { op: "write" }> & { was: string };
type Wrote = Extract<WbAnswer, { op: "write" }>;

// ---------- where lines stand ----------

/** Where the lines from..to of `was` stand in `now`; hit: something on them changed, too. `whole`: their place in `was`
 *  as far as that change goes, when it can't be told line by line. */
function placeLines(was: string, now: string, from: number, to: number): { from: number; to: number; hit: boolean; whole: [number, number] } {
  let by = 0, first: { a: number; b: number; c: number; d: number; by: number } | undefined, last = first;
  for (const h of lineDiff(linesOf(was), linesOf(now))) {
    // As git counts them: from 1, and lines put in are after the one before.
    const b = h.b - h.a, d = h.d - h.c, a = b ? h.a + 1 : h.a, c = d ? h.c + 1 : h.c;
    // Lines put in between two others belong to neither.
    const before = b ? a + b - 1 < from : a < from, after = b ? a > to : a >= to;
    if (after) break;
    if (!before) (first ??= { a, b, c, d, by }), (last = { a, b, c, d, by });
    by += d - b;
  }
  if (!first || !last) return { from: from + by, to: to + by, hit: false, whole: [from, to] };
  // One change of as many lines as it had: line by line, and what stands beside is left alone.
  if (first === last && first.b === first.d) return { from: from + first.by, to: to + first.by, hit: true, whole: [from, to] };
  const whole: [number, number] = [first.b ? Math.min(from, first.a) : from, last.b ? Math.max(to, last.a + last.b - 1) : to];
  return { from: whole[0] < first.a || !first.b ? whole[0] + first.by : first.d ? first.c : first.c + 1, to: whole[1] + last.by + last.d - last.b, hit: true, whole };
}

const linesOf = (text: string) => text.split("\n");
const bare = (t: string) => t.replace(/\r$/gm, "");
const some = (l: string[]) => (l.length ? bare(l.join("\n")) : null);

/** `text` with its lines from..to rewritten. Every line that isn't touched keeps its own end; a new one takes that of
 *  the line it stands in for, else of the one before it. The last line of a file has none. */
export const rewrite = (text: string, from: number, to: number, typed: string[]): string => rewriteAll(text, [{ from, to, typed }]);

/** The same for several places, in the order of the file; none touches another. */
function rewriteAll(text: string, places: readonly { from: number; to: number; typed: string[] }[]): string {
  const all = linesOf(text), last = all.length - 1;
  const segs = all.map((l, i) => (i < last && l.endsWith("\r") ? { l: l.slice(0, -1), end: "\r\n" } : { l, end: i < last ? "\n" : "" }));
  const out: typeof segs = [];
  let done = 0;
  for (const { from, to, typed } of places) {
    const old = segs.slice(from - 1, Math.max(from - 1, to));
    let head = 0, tail = 0;
    while (head < old.length && head < typed.length && old[head]!.l === typed[head]) head++;
    while (tail < old.length - head && tail < typed.length - head && old.at(-1 - tail)!.l === typed.at(-1 - tail)) tail++;
    for (; done < from - 1; done++) out.push(segs[done]!);
    typed.forEach((l, i) => out.push({ l, end: (i >= typed.length - tail ? old[old.length - (typed.length - i)] : i < old.length - tail ? old[i] : undefined)?.end ?? "" }));
    done = Math.max(from - 1, to);
  }
  for (; done < segs.length; done++) out.push(segs[done]!);
  const near = (i: number) => {
    for (let j = i - 1; j >= 0; j--) if (out[j]!.end) return out[j]!.end;
    return out.slice(i + 1).find((x) => x.end)?.end ?? segs.find((x) => x.end)?.end ?? "\n";
  };
  out.forEach((x, i) => (x.end = i === out.length - 1 ? "" : x.end || near(i)));
  return out.map((x) => x.l + x.end).join("");
}

// ---------- the file ----------

/** The file as bytes and as text, its mark at the start (a BOM) apart. */
function whole(abs: string): { bytes: Buffer; text: string; bom: boolean } {
  const st = statSync(abs);
  if (!st.isFile()) throw new WbFail("missing");
  if (st.size > WB_READ_CAP) throw new WbFail("too_big");
  const bytes = readFileSync(abs), text = textOf(bytes);
  if (text === undefined) throw new WbFail("binary");
  return { bytes, text, bom: bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf };
}
const plain = (b: Buffer) => textOf(b) ?? "";

/** On disk for good, not only in the system's memory. */
function writeDown(path: string, data: Uint8Array | string, mode: number) {
  const fd = openSync(path, "wx", 0o600);
  try {
    writeFileSync(fd, data);
    chmodSync(path, mode);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
function settle(dir: string) {
  if (process.platform === "win32") return; // a folder can't be opened there
  const fd = openSync(dir, "r");
  try {
    fsyncSync(fd);
  } catch {
    // Some shared folders can't: the file itself is down.
  } finally {
    closeSync(fd);
  }
}
let n = 0;
const beside = (abs: string) => `${abs}.ducter-${process.pid}-${Date.now().toString(36)}-${++n}.tmp`;

/** Writes `next` where `was` stands, in one step; false: something else is there by now. */
function replace(abs: string, was: Buffer, next: Buffer): boolean {
  const tmp = beside(abs);
  try {
    writeDown(tmp, next, statSync(abs).mode & 0o7777);
    if (!readFileSync(abs).equals(was)) return false;
    renameSync(tmp, abs);
    settle(dirname(abs));
    return true;
  } finally {
    rmSync(tmp, { force: true });
  }
}

/** Whether somebody is in the middle of writing it: it changed a moment ago and still does, or it is the file they had, cut off. */
async function moving(abs: string, was: string): Promise<boolean> {
  const a = statSync(abs), age = Date.now() - a.mtimeMs;
  if (age > 2_000 || age < -2_000) return false;
  if (age < STILL_MS * 2) {
    await Bun.sleep(STILL_MS);
    const b = statSync(abs);
    if (b.mtimeMs !== a.mtimeMs || b.size !== a.size || b.ino !== a.ino) return true;
  }
  if (a.size > WB_READ_CAP) return false;
  const now = textOf(readFileSync(abs));
  return now !== undefined && now.length < was.length && was.startsWith(now);
}

// ---------- the notes ----------

interface Note {
  path: string;
  /** What was asked, so that other words under the same id aren't taken for these. */
  asked: string;
  /** The file it was written into, and what it was in when these words replace earlier ones under the same id. */
  from: string[];
  to: string;
  /** Its lines: before, and as written. */
  lines: { was: [number, number]; now: [number, number] };
  /** The file before and after, whole. */
  before: Buffer;
  after: Buffer;
  /** The commit the copy stood on. */
  head?: string;
  /** A whole file: what they had typed, and what they had started from. */
  sent?: string;
  on?: string;
  /** The write came to its end. */
  done: boolean;
}
/** There is one, and it can't be read. */
const DAMAGED = "damaged";
const sum = (b: Uint8Array | string) => new Bun.CryptoHasher("sha256").update(b).digest("hex");
const safe = (id: string) => (/^[\w-]{1,64}$/.test(id) ? id : sum(id));

function notes(ctx: WbCtx) {
  const root = join(ctx.dataDir, WRITTEN_DIR), dir = join(root, safe(ctx.taskId));
  const at = (id: string, undo: boolean) => join(dir, `${safe(id)}${undo ? ".undo" : ""}`);
  return {
    read(id: string, undo: boolean, path: string): Note | typeof DAMAGED | undefined {
      try {
        const x = JSON.parse(Buffer.from(Bun.gunzipSync(readFileSync(`${at(id, undo)}.gz`))).toString("utf8"));
        if (!Array.isArray(x.from) || [x.path, x.to, x.before, x.after].some((v) => typeof v !== "string")) return DAMAGED;
        if (x.path !== path) return undefined;
        let done = "";
        try {
          done = readFileSync(`${at(id, undo)}.done`, "utf8");
        } catch {}
        return { ...x, before: Buffer.from(x.before, "base64"), after: Buffer.from(x.after, "base64"), done: done === x.to };
      } catch (e) {
        return (e as { code?: string }).code === "ENOENT" ? undefined : DAMAGED;
      }
    },
    write(id: string, undo: boolean, x: Omit<Note, "done">) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      sweep(root);
      const to = `${at(id, undo)}.gz`, tmp = beside(to);
      try {
        writeDown(tmp, Bun.gzipSync(Buffer.from(JSON.stringify({ ...x, before: x.before.toString("base64"), after: x.after.toString("base64") }))), 0o600);
        rmSync(`${at(id, undo)}.done`, { force: true });
        renameSync(tmp, to);
        settle(dir), settle(root), settle(ctx.dataDir);
      } finally {
        rmSync(tmp, { force: true });
      }
    },
    done(id: string, undo: boolean, to: string) {
      // The file is written by now: without this mark the next one asking is only answered with more care.
      try {
        const p = `${at(id, undo)}.done`, tmp = beside(p);
        writeDown(tmp, to, 0o600);
        renameSync(tmp, p);
      } catch (e) {
        console.warn(`[workbench] ${(e as Error).message}`);
      }
    },
    /** The last one of a file, whatever its id; none when a later one can't be read: that may have been it. */
    last(path: string): Note | undefined {
      let all: { f: string; at: number }[] = [];
      try {
        all = readdirSync(dir).filter((f) => f.endsWith(".gz")).map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs }));
      } catch {}
      for (const { f } of all.sort((a, b) => b.at - a.at)) {
        const id = f.slice(0, -3), x = this.read(id.replace(/\.undo$/, ""), id.endsWith(".undo"), path);
        if (x === DAMAGED) return undefined;
        if (x) return x;
      }
      return undefined;
    },
    /** Nothing was written after all: as it was noted before. */
    back(id: string, undo: boolean, had: Note | undefined) {
      if (!had) return rmSync(`${at(id, undo)}.gz`, { force: true });
      const { done: _, ...x } = had;
      this.write(id, undo, x);
    },
  };
}
let swept = 0;
function sweep(root: string) {
  if (Date.now() - swept < 24 * 3_600_000) return;
  swept = Date.now();
  for (const t of readdirSync(root))
    try {
      const dir = join(root, t), all = readdirSync(dir);
      const old = all.filter((f) => Date.now() - statSync(join(dir, f)).mtimeMs > KEPT_MS);
      for (const f of old) rmSync(join(dir, f), { force: true });
      if (all.length && old.length === all.length) rmSync(dir, { recursive: true, force: true });
    } catch {}
}

// ---------- the edit ----------

function checked(req: EditReq | LookReq): { was: string[]; typed: string[] } {
  const { from, to } = req;
  if (typeof req.was !== "string" || (req.text !== null && typeof req.text !== "string") || !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from - 1) throw new WbFail("failed");
  if (req.was.length > WB_WRITE_CAP || (req.text?.length ?? 0) > WB_WRITE_CAP) throw new WbFail("too_big");
  const was = linesOf(req.was);
  if (to > was.length || from > was.length + 1) throw new WbFail("failed");
  return { was, typed: req.text === null ? [] : linesOf(bare(req.text)) };
}

/** How many lines two texts differ by. */
const apart = (a: string, b: string): number => lineDiff(linesOf(a), linesOf(b)).reduce((n, h) => n + h.b - h.a + h.d - h.c, 0);

/** Theirs held against the file as it is: where its lines stand, and when the task wrote on them, both versions. */
function held(was: string, now: string, from: number, to: number, typed: string[]) {
  const at = placeLines(was, now, from, to), l = linesOf(was);
  return {
    at,
    lines: { from: at.from, to: Math.max(at.from - 1, at.to) },
    there: some(linesOf(now).slice(at.from - 1, Math.max(at.from - 1, at.to))),
    yours: some([...l.slice(at.whole[0] - 1, from - 1), ...typed, ...l.slice(to, at.whole[1])]),
  };
}

/** Where their lines stand, nothing written. */
export async function editLook(ctx: WbCtx, req: LookReq): Promise<WbAnswer> {
  const { typed } = checked(req), { abs, rel } = confine(ctx, req.path), f = whole(abs);
  const h = held(req.was, f.text, req.from, req.to, typed);
  const said = { op: "edit" as const, path: rel, version: versionOf(f.bytes), text: f.text, ...h.lines };
  return !h.at.hit ? said : h.there === h.yours ? { ...said, saved: true } : { ...said, now: h.there, yours: h.yours };
}

/** The commit a file's folder stands on. */
export async function headAt(abs: string): Promise<{ head?: string }> {
  const h = await git(dirname(abs), ["rev-parse", "-q", "--verify", "HEAD"]);
  return h.ok ? { head: h.out } : {};
}

export async function edit(ctx: WbCtx, req: EditReq): Promise<WbAnswer> {
  checked(req);
  return inTurn(ctx, req.path, (abs, rel) => write(ctx, req, abs, rel));
}

/** One at a time for a file: two saves at one moment go one after the other. */
const turns = new Map<string, Promise<unknown>>();
async function inTurn<T extends Edited | Wrote>(ctx: WbCtx, path: string, run: (abs: string, rel: string) => Promise<T>): Promise<T> {
  const { abs, rel, root } = confine(ctx, path);
  notGits(root, abs);
  const mine = (turns.get(abs) ?? Promise.resolve()).catch(() => {}).then(() => run(abs, rel));
  turns.set(abs, mine);
  try {
    const a = await mine;
    return a.saved ? { ...a, ...(await headAt(abs)) } : a;
  } finally {
    if (turns.get(abs) === mine) turns.delete(abs);
  }
}

async function write(ctx: WbCtx, req: EditReq, abs: string, rel: string): Promise<Edited> {
  const { typed } = checked(req), id = typeof req.id === "string" && req.id ? req.id : undefined, undo = req.undo === true;
  const book = notes(ctx), read = id ? book.read(id, undo, rel) : undefined, asked = sum(JSON.stringify(req.text));
  const at = id ? await headAt(abs) : {};
  let noted = read === DAMAGED ? undefined : read;
  // An agent that writes the file again and again leaves a moment between two of them.
  for (const until = Date.now() + BUSY_MS; ; await Bun.sleep(5)) {
    if (Date.now() > until) throw new WbFail("busy");
    const known = (h: string) => h === noted?.to || !!noted?.from.includes(h);
    if (!known(sum(readFileSync(abs))) && (await moving(abs, req.was))) continue;
    const f = whole(abs), is = sum(f.bytes);
    // Asked about the file as it is now: that is no retry, whatever an old note under this id says.
    const had = f.text === req.was ? undefined : noted;
    const said = (bytes: Buffer, from: number, to: number) => ({ op: "edit" as const, path: rel, version: versionOf(bytes), text: plain(bytes), from, to, saved: true as const });
    const no = (h: ReturnType<typeof held>) => ({ op: "edit" as const, path: rel, version: versionOf(f.bytes), text: f.text, ...h.lines, now: h.there, yours: h.yours });
    // It is there, also when that is the very file they had: what they and the task did may cancel out.
    if (noted?.asked === asked && is === noted.to) return said(f.bytes, ...noted.lines.now);
    let next: { bytes: Buffer; was: [number, number]; now: [number, number]; base?: Note } | undefined;
    if (had?.asked === asked) {
      // The same once more, and it isn't there: it never got there, or something else is there by now.
      if (had.from.includes(is)) next = { bytes: had.after, was: had.lines.was, now: had.lines.now, base: had };
      else {
        const [was, now] = [plain(had.before), plain(had.after)];
        // Whether it was written before something broke off isn't known, but the file is nearer to written than to not,
        // and nothing changed on those lines.
        if (!had.done && apart(now, f.text) < apart(was, f.text)) {
          const h = held(now, f.text, ...had.lines.now, typed);
          if (!h.at.hit) return said(f.bytes, h.lines.from, h.lines.to);
        }
        // Lines that were taken out are looked for where they were: they may be back.
        const kept = had.done && !!typed.length;
        const h = kept ? held(now, f.text, ...had.lines.now, typed) : held(was, f.text, ...had.lines.was, typed);
        // Or they say what was wanted by now, whoever wrote it.
        if ((kept && !h.at.hit) || (h.at.hit && h.there === h.yours)) return said(f.bytes, h.lines.from, h.lines.to);
        return no(h);
      }
    } else if (had && is === had.to) {
      // They wrote on after a save whose answer never came: these words in the place of those.
      const [from, to] = had.lines.was;
      next = { bytes: made(had.before, from, to, typed), was: had.lines.was, now: [from, from + typed.length - 1], base: had };
    } else if (undo && id) {
      const it = book.read(id, false, rel);
      if (it && it !== DAMAGED && it.to === is) next = { bytes: it.before, was: it.lines.now, now: it.lines.was };
    }
    if (!next) {
      const h = held(req.was, f.text, req.from, req.to, typed);
      // Its note can't be read, so it may have been written: what is there is looked at and said, never written again.
      if (read === DAMAGED && f.text !== req.was) {
        const n = typed.length, at = req.to < req.from ? h.lines.from - n : h.lines.from;
        const there = h.there === h.yours || !merge(req.was, rewrite(req.was, req.from, req.to, typed), f.text).some((x) => x.kind !== "its");
        return there ? said(f.bytes, ...(h.there === h.yours ? ([h.lines.from, h.lines.to] as const) : ([Math.max(1, at), Math.max(1, at) + n - 1] as const))) : no(h);
      }
      // The same words from both.
      if (h.at.hit) return h.there === h.yours ? said(f.bytes, h.lines.from, h.lines.to) : no(h);
      // Beside them, and both put in the same lines: it is there, or they choose.
      const parts = merge(req.was, rewrite(req.was, req.from, req.to, typed), f.text), theirs = parts.filter((p) => p.kind !== "its");
      if (parts.some((p) => p.joined)) {
        if (!theirs.length) return said(f.bytes, ...stands(linesOf(bare(f.text)), typed, [h.lines.from, h.lines.to]));
        const from = Math.min(...theirs.map((p) => p.from)), to = Math.max(...theirs.map((p) => p.to)), l = linesOf(bare(f.text));
        const yours = linesOf(bare(put(f.text, theirs))).slice(from - 1, l.length > to ? to - l.length : undefined);
        return no({ ...h, lines: { from, to }, there: some(l.slice(from - 1, to)), yours: some(yours) });
      }
      next = { bytes: made(f.bytes, h.lines.from, h.lines.to, typed), was: [h.lines.from, h.lines.to], now: [h.lines.from, h.lines.from + typed.length - 1] };
    }
    if (next.bytes.length > WB_WRITE_CAP) throw new WbFail("too_big");
    const to = sum(next.bytes);
    // Written over words of their own under the same id: undone, it is the file from before both.
    if (id) book.write(id, undo, { path: rel, asked, from: [...new Set([...(next.base?.from ?? []), is])], to, lines: { was: next.was, now: next.now }, before: next.base?.before ?? f.bytes, after: next.bytes, ...at });
    let ok = false;
    try {
      ok = replace(abs, f.bytes, next.bytes);
    } finally {
      if (!ok && id) book.back(id, undo, noted);
    }
    // The task wrote while this was made: made again, from what is there.
    if (!ok) continue;
    if (id) book.done(id, undo, to);
    if (readFileSync(abs).equals(next.bytes)) return said(next.bytes, ...next.now);
    // Written over the moment it was there: what is there now is looked at.
    noted = { path: rel, asked, from: [], to, lines: { was: next.was, now: next.now }, before: f.bytes, after: next.bytes, done: true };
  }
}
/** Where these lines are in the file, nearest to where they should be. */
function stands(l: string[], typed: string[], at: [number, number]): [number, number] {
  let best = 0;
  for (let i = 1; typed.length && i + typed.length - 1 <= l.length; i++) if (alike(l.slice(i - 1, i - 1 + typed.length), typed) && (!best || Math.abs(i - at[0]) < Math.abs(best - at[0]))) best = i;
  return best ? [best, best + typed.length - 1] : at;
}
const marked = (bytes: Buffer, text: string) => Buffer.concat([bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(0, 3) : Buffer.alloc(0), Buffer.from(text)]);
const made = (bytes: Buffer, from: number, to: number, typed: string[]): Buffer => marked(bytes, rewrite(plain(bytes), from, to, typed));

// ---------- a whole file ----------

/** One place where the file they started from isn't what it is now, or isn't what they made of it: its lines a up to b,
 *  from 0. from..to: in the file now. */
interface Part {
  kind: "mine" | "its" | "clash";
  a: number;
  b: number;
  from: number;
  to: number;
  now: string[];
  yours: string[];
  /** The two stood beside each other, and wrote the same lines there. */
  joined?: true;
}
const alike = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((l, i) => l === b[i]);
/** `less` begins or ends `more`. */
const ends = (more: readonly string[], less: readonly string[]) => alike(more.slice(0, less.length), less) || (less.length <= more.length && alike(more.slice(more.length - less.length), less));

/** Three ways: what they started from, what they made of it, and the file now. The same from both is one change; on the
 *  same lines, or put in at the same spot, it is a clash. Lines that only stand beside each other are not, unless both
 *  put in the same ones: an import added by both is there once. */
function merge(was: string, mine: string, now: string): Part[] {
  const [wl, ml, nl] = [was, mine, now].map((t) => linesOf(bare(t))) as [string[], string[], string[]];
  const all = [...lineDiff(wl, ml).map((h) => ({ ...h, my: true })), ...lineDiff(wl, nl).map((h) => ({ ...h, my: false }))].sort((x, y) => x.a - y.a || x.b - y.b);
  const out: Part[] = [];
  let dm = 0, dn = 0;
  for (let i = 0; i < all.length; ) {
    const a = all[i]!.a;
    let b = all[i]!.b, em = 0, en = 0, both = 0;
    do {
      const h = all[i++]!, by = h.d - h.c - (h.b - h.a);
      b = Math.max(b, h.b);
      if (h.my) (em += by), (both |= 1);
      else (en += by), (both |= 2);
    } while (i < all.length && (all[i]!.a < b || (all[i]!.a === a && all[i]!.b === a && b === a)));
    const yours = ml.slice(a + dm, b + dm + em), there = nl.slice(a + dn, b + dn + en);
    // Put in at the same spot, the one within the other: the longer has both.
    const whole = both !== 3 || a !== b ? undefined : ends(there, yours) ? "its" : ends(yours, there) ? "mine" : undefined;
    const kind = both === 2 || alike(yours, there) ? "its" : both === 1 ? "mine" : (whole ?? "clash");
    add(out, { kind, a, b, from: a + dn + 1, to: b + dn + en, now: there, yours, ...(both === 3 && a === b && yours.some((l) => there.includes(l)) ? { joined: true as const } : {}) });
    (dm += em), (dn += en);
  }
  return out;
}
/** The next part, made one with the last when both put in the same lines there. */
function add(out: Part[], q: Part) {
  const p = out.at(-1);
  // Two changes of one side never touch, so these are of two.
  if (!p || p.b !== q.a || (p.kind === q.kind && p.kind !== "clash")) return void out.push(q);
  const own = (x: Part) => (x.kind === "its" ? x.now : x.kind === "mine" ? x.yours : [...x.now, ...x.yours]);
  const [x, y] = [own(p), own(q)], line = (k: Part, l: string[]) => k.kind !== "clash" && l.length === k.b - k.a;
  // Line for line on both sides: each wrote over a line of its own.
  if ((line(p, x) && line(q, y)) || !x.some((l) => y.includes(l))) return void out.push(q);
  const added = (k: Part) => k.a === k.b && k.kind !== "clash";
  const kind = added(p) && q.kind !== "clash" && ends(y, x) ? q.kind : added(q) && p.kind !== "clash" && ends(x, y) ? p.kind : "clash";
  out[out.length - 1] = { kind, a: p.a, b: q.b, from: p.from, to: q.to, now: [...p.now, ...q.now], yours: [...p.yours, ...q.yours], joined: true };
}
/** The file now with these of theirs in it. */
const put = (text: string, parts: readonly Part[]) => rewriteAll(text, parts.map((p) => ({ from: p.from, to: p.to, typed: p.yours })));

/** The whole file as they have it in the editor, written once per id: what the task wrote since they opened it stays. */
export async function writeWhole(ctx: WbCtx, req: WriteReq): Promise<WbAnswer> {
  if (typeof req.text !== "string") throw new WbFail("failed");
  if (Math.max(Buffer.byteLength(req.text), Buffer.byteLength(req.was)) > WB_WRITE_CAP) throw new WbFail("too_big");
  if (req.back === true) putBack(ctx, req);
  return inTurn(ctx, req.path, (abs, rel) => writeAll(ctx, req, abs, rel));
}
/** The task took the file away, and they want it there with these words: made in one step, never over one that is there. */
function putBack(ctx: WbCtx, req: WriteReq) {
  const root = rootOf(ctx), rel = cleanRel(req.path);
  if (!rel) throw new WbFail("outside");
  let up = dirname(rel);
  while (up !== "." && !real(join(root, up))) up = dirname(up);
  // The nearest folder that is still there says whether it is in the copy; those under it are made again.
  const { abs } = confine(ctx, join(up, "x"), { mayBeMissing: true });
  const to = join(real(dirname(abs))!, relative(up, rel));
  notGits(root, to);
  mkdirSync(dirname(to), { recursive: true });
  const tmp = beside(to), after = Buffer.from(put(req.was, merge(req.was, req.text, req.was))), id = typeof req.id === "string" ? req.id : "";
  const book = notes(ctx), had = id ? book.read(id, false, rel) : undefined;
  try {
    writeDown(tmp, after, 0o666 & ~process.umask());
    if (id) book.write(id, false, { path: rel, asked: sum(bare(req.text)), from: [], to: sum(after), lines: { was: [1, 0], now: [1, 0] }, before: Buffer.from(req.was), after, sent: req.text, on: req.was });
    try {
      linkSync(tmp, to);
    } catch (e) {
      if ((e as { code?: string }).code === "EEXIST") throw e;
      writeDown(to, after, 0o666 & ~process.umask()); // a disk that has no links
    }
    settle(dirname(to));
    if (id) book.done(id, false, sum(after));
  } catch (e) {
    if (id && had !== DAMAGED) book.back(id, false, had);
    // There again by now: then it is a save like any other.
    if ((e as { code?: string }).code !== "EEXIST") throw e;
  } finally {
    rmSync(tmp, { force: true });
  }
}
async function writeAll(ctx: WbCtx, req: WriteReq, abs: string, rel: string): Promise<Wrote> {
  const id = typeof req.id === "string" && req.id ? req.id : undefined, book = notes(ctx), read = id ? book.read(id, false, rel) : undefined;
  let noted = read === DAMAGED || (read && (read.sent === undefined || read.on === undefined)) ? undefined : (read as (Note & { sent: string; on: string }) | undefined);
  const asked = sum(bare(req.text)), at = id ? await headAt(abs) : {};
  for (const until = Date.now() + BUSY_MS; ; await Bun.sleep(5)) {
    if (Date.now() > until) throw new WbFail("busy");
    const known = (h: string) => h === noted?.to || !!noted?.from.includes(h);
    if (!known(sum(readFileSync(abs))) && (await moving(abs, req.was))) continue;
    const f = whole(abs), is = sum(f.bytes);
    const said = (bytes: Buffer): Wrote => ({ op: "write", path: rel, version: versionOf(bytes), text: plain(bytes), saved: true });
    // It is there, also when that is the very file they had: what they and the task did may cancel out.
    if (noted?.asked === asked && is === noted.to) return said(f.bytes);
    // on: what they started from. once: theirs was written, or may have been, so it isn't written again.
    let on = req.was, once = false, had = noted;
    // The file they started from: nothing of theirs is in it. It was, when the note says so: then the task took it out since.
    if (bare(f.text) === bare(req.was) && !(noted?.done && noted.asked === asked)) had = undefined;
    else if (read && !noted) once = true;
    else if (had) {
      const wrote = had.done || is === had.to || (!had.from.includes(is) && apart(plain(had.after), f.text) < apart(plain(had.before), f.text));
      if (had.asked === asked) (on = had.on), (once = wrote);
      // They typed on after a save whose answer never came: from there, when it was written.
      else on = wrote ? had.sent : had.on;
    }
    const parts = merge(on, req.text, f.text).filter((p) => p.kind !== "its");
    if (!parts.length) return said(f.bytes);
    if (once || parts.some((p) => p.kind === "clash")) {
      const mine = once ? [] : parts.filter((p) => p.kind === "mine");
      let by = 0;
      const clashes = parts.flatMap((p) => {
        if (mine.includes(p)) return (by += p.yours.length - p.now.length), [];
        return [{ from: p.from + by, to: p.to + by, now: some(p.now), yours: some(p.yours) }];
      });
      return { op: "write", path: rel, version: versionOf(f.bytes), text: f.text, merged: bare(put(f.text, mine)), clashes };
    }
    const next = marked(f.bytes, put(f.text, parts)), to = sum(next);
    if (next.length > WB_WRITE_CAP) throw new WbFail("too_big");
    if (id) book.write(id, false, { path: rel, asked, from: [...new Set([...(had?.asked === asked ? had.from : []), is])], to, lines: { was: [1, 0], now: [1, 0] }, before: f.bytes, after: next, sent: req.text, on, ...at });
    let ok = false;
    try {
      ok = replace(abs, f.bytes, next);
    } finally {
      if (!ok && id) book.back(id, false, noted);
    }
    if (!ok) continue; // the task wrote while this was made
    if (id) book.done(id, false, to);
    if (readFileSync(abs).equals(next)) return said(next);
    // Written over the moment it was there: what is there now is looked at, and it isn't written again.
    noted = { path: rel, asked, from: [], to, lines: { was: [1, 0], now: [1, 0] }, before: f.bytes, after: next, sent: req.text, on, done: true };
  }
}

// ---------- in the pull request? ----------

const SHA = /^[0-9a-f]{40,64}$/;
/** How often a file that was given another name is followed. */
const HOPS = 5;

/** Which of these files aren't in the pull request as they are in this copy. In: the copy has no change of its own in it
 *  and the pull request has the commit the copy stands on, or both have the same content. Everything else isn't. */
export async function editsIn(ctx: WbCtx, req: Extract<WbRequest, { op: "edits_in" }>): Promise<WbAnswer> {
  let root: string;
  try {
    root = rootOf(ctx);
  } catch (e) {
    if ((e as WbFail).code === "missing") return { op: "edits_in", out: [], unsure: [], gone: true };
    throw e;
  }
  const out: string[] = [], unsure: string[] = [], aside: string[] = [];
  const repos = new Map<string, ReturnType<typeof repoAt>>();
  const repoOf = (dir: string) => ((r) => (repos.set(dir, r), r))(repos.get(dir) ?? repoAt(ctx, dir, req.head));
  for (const f of Array.isArray(req.files) ? req.files : []) {
    const path = cleanRel(f?.path);
    if (!path) continue;
    let head = typeof f.head === "string" && SHA.test(f.head) ? f.head : undefined, left: Left | undefined;
    if (f.lost) {
      // The home never heard whether that was written; this computer noted it before it wrote.
      const it = notes(ctx).last(path);
      if (it) (head = it.head), (left = (now) => !!now && sum(now) === it.to);
    } else if (typeof f.version === "string") left = (now) => (now ? versionOf(now) : "") === f.version;
    const is = await inPr(repoOf, root, path, head, left).catch(() => undefined);
    if (is === undefined || (is === "in" && !left && f.lost)) unsure.push(f.path);
    else if (is !== "in") (is === "out" ? out : aside).push(f.path);
  }
  return { op: "edits_in", out, unsure, ...(aside.length ? { aside } : {}) };
}

/** The repository a folder is in, the commit it stands on, and the pull request's (undefined: not known here). */
async function repoAt(ctx: WbCtx, dir: string, asked?: string): Promise<{ top: string; head: string; prs: string[] } | undefined> {
  const [top, head] = await Promise.all([git(dir, ["rev-parse", "--show-toplevel"]), git(dir, ["rev-parse", "-q", "--verify", "HEAD^{commit}"])]);
  const at = top.ok ? real(top.out) : undefined;
  if (!at || !head.ok) return undefined;
  const commit = async (r: string) => ((x) => (x.ok ? x.out : undefined))(await git(at, ["rev-parse", "-q", "--verify", "--end-of-options", `${r}^{commit}`]));
  if (asked !== undefined) {
    if (!SHA.test(asked)) return { top: at, head: head.out, prs: [] };
    let pr = await commit(asked);
    // Pushed from elsewhere, or GitHub's own commit: fetched by its name, nothing of the copy's moved.
    if (!pr) pr = (await gitWithin(at, ["fetch", "-q", "--no-tags", "--no-write-fetch-head", "origin", asked], { ms: 15_000 }).catch(() => undefined))?.ok ? await commit(asked) : undefined;
    return { top: at, head: head.out, prs: pr ? [pr] : [] };
  }
  const p = ctx.place;
  let pr = p.kind === "repo" && p.branch ? await commit(`refs/remotes/origin/${p.branch}`) : undefined;
  if (!pr) {
    // Under another name there; the branch it started from is not it.
    const up = await git(at, ["rev-parse", "--abbrev-ref", "@{upstream}"]), base = p.kind === "repo" ? p.baseBranch : undefined;
    if (up.ok && up.out && up.out !== base && !(base && up.out.endsWith(`/${base}`))) pr = await commit(up.out);
  }
  return { top: at, head: head.out, prs: pr ? [pr] : [] };
}

/** Whether the file is as they left it; undefined: it isn't there. */
type Left = (now: Buffer | undefined) => boolean;

async function inPr(repoOf: (dir: string) => ReturnType<typeof repoAt>, root: string, path: string, since: string | undefined, left: Left | undefined): Promise<"in" | "out" | "aside" | undefined> {
  // A link's file is the one it leads to.
  const abs = ((r) => (r && within(root, r) ? r : undefined))(real(join(root, path))) ?? resolve(root, path);
  let dir = dirname(abs);
  while (dir !== root && within(root, dir) && !real(dir)) dir = dirname(dir);
  const r = await repoOf(dir);
  if (!r?.prs.length) return undefined;
  const { top, head } = r, pr = r.prs[0]!;
  if (!within(top, abs)) return undefined;
  let rel = relative(top, abs).split(sep).join("/");
  // A git that fails has something to say; one that answers "no" has not. A failure is never taken for an answer.
  const yes = (r: Awaited<ReturnType<typeof git>>) => {
    if (!r.ok && r.err) throw new Error(r.err);
    return r.ok;
  };
  const sent = yes(await git(top, ["merge-base", "--is-ancestor", head, pr]));
  for (let hop = 0; hop < HOPS; hop++) {
    const now = join(top, rel);
    if (isFile(now)) {
      if (!(sent && (await same(top, now, rel, head))) && !(await same(top, now, rel, pr))) return "out";
      // The copy and the pull request agree. On theirs only when it is as they left it, or a commit
      // that came into this copy since has the file: else theirs was put aside. What others pushed never had it.
      if (hop || !left || left(readFileSync(now))) return "in";
      if (!since) return undefined;
      const by = await git(top, ["--literal-pathspecs", "log", "-1", "--format=%H", `${since}..${head}`, "--", rel]);
      return !by.ok ? undefined : by.out ? "in" : "aside";
    }
    // They took it away themselves: in when it isn't there either.
    if (!hop && left?.(undefined)) {
      const there = await git(top, ["--literal-pathspecs", "ls-tree", "--full-tree", "--name-only", pr, "--", rel]);
      return !there.ok ? undefined : there.out ? "out" : "in";
    }
    // It isn't there any more: where a commit since says it went, or it isn't in. A commit not known to be since says nothing.
    if (!since) return "out";
    const by = await git(top, ["--literal-pathspecs", "log", "-1", "--format=%H", "--diff-filter=D", `${since}..${head}`, "--", rel]);
    if (!by.ok) return undefined;
    if (!by.out) return "out";
    const names = await git(top, ["show", "-M", "--name-status", "--diff-filter=R", "-z", "--format=", by.out]);
    if (!names.ok) return undefined;
    const to = names.out.split("\0");
    const i = to.findIndex((x, j) => /^R\d+$/.test(x.trim()) && to[j + 1] === rel);
    if (i < 0) return "out";
    rel = to[i + 2]!;
  }
  return "out";
}
const isFile = (p: string) => {
  try {
    return lstatSync(p).isFile();
  } catch {
    return false;
  }
};

/** The file in the copy and in that commit are the same to git, line ends and filters as this repository has them. */
async function same(top: string, abs: string, rel: string, commit: string): Promise<boolean> {
  const [now, then] = await Promise.all([git(top, ["hash-object", `--path=${rel}`, "--", abs]), git(top, ["rev-parse", "-q", "--verify", "--end-of-options", `${commit}:${rel}`])]);
  if (!now.ok || (!then.ok && then.err)) throw new Error(now.err || then.err);
  if (!then.ok) return false;
  if (now.out === then.out) return true;
  // Kept with CRLF in the repository although it is set to turn them: only a comparison that knows the index sees that.
  if (!readFileSync(abs).includes(13)) return false;
  const known = await git(top, ["--literal-pathspecs", "ls-files", "-v", "--", rel]);
  return known.ok && known.out.startsWith("H ") && (await git(top, ["--literal-pathspecs", "diff", "--quiet", "--no-ext-diff", commit, "--", rel])).ok;
}
