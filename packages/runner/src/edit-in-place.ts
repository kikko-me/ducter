// D1285: an edit in place, on the computer that holds the task's working copy. Two rules:
//
// 1. A write happens once per id. What is about to be written is noted first (the file before and after, on disk for
//    good), under <dataDir>/edits-written/<task>/, and only then the file is written. The same id again is answered from
//    that note, whatever broke off in between: a link, this process, the whole computer.
// 2. Whether the person's edit is in a pull request is asked of git by file, never by line: a line taken out, or one more
//    among equal ones, can't be found by looking for it.
import { chmodSync, closeSync, fsyncSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { cleanRel, WB_READ_CAP, WB_WRITE_CAP, type WbAnswer, type WbRequest } from "@ducter/protocol/src/workbench.ts";
import { gitWithin } from "./long-git.ts";
import { git } from "./places.ts";
import { confine, noIndex, notGits, real, rootOf, textOf, versionOf, WbFail, within, type WbCtx } from "./workbench.ts";

export const WRITTEN_DIR = "edits-written";
/** A note this old is asked for by nobody any more. */
const KEPT_MS = 90 * 24 * 3_600_000;
/** How long a file that is being written is waited for, and how long it has to stand still. */
const BUSY_MS = 5_000, STILL_MS = 30;

type EditReq = Extract<WbRequest, { op: "edit" }>;
type LookReq = Extract<WbRequest, { op: "edit_look" }>;
type Edited = Extract<WbAnswer, { op: "edit" }>;

// ---------- where lines stand ----------

/** Where the lines from..to of `was` stand in `now`; hit: something on them changed, too. `whole`: their place in `was`
 *  as far as that change goes, when it can't be told line by line. */
async function placeLines(was: string, now: string, from: number, to: number): Promise<{ from: number; to: number; hit: boolean; whole: [number, number] }> {
  if (was === now) return { from, to, hit: false, whole: [from, to] };
  const dir = mkdtempSync(join(tmpdir(), "ducter-edit-"));
  let out = "";
  try {
    const a = join(dir, "a"), b = join(dir, "b");
    writeFileSync(a, was, { mode: 0o600 }), writeFileSync(b, now, { mode: 0o600 });
    out = await noIndex(a, b, ["-U0", "--no-ext-diff", "--text", "--diff-algorithm=histogram"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  let by = 0, first: { a: number; b: number; c: number; d: number; by: number } | undefined, last = first;
  for (const m of out.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    const a = Number(m[1]), b = Number(m[2] ?? 1), c = Number(m[3]), d = Number(m[4] ?? 1);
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
export function rewrite(text: string, from: number, to: number, typed: string[]): string {
  const all = linesOf(text), last = all.length - 1;
  const segs = all.map((l, i) => (i < last && l.endsWith("\r") ? { l: l.slice(0, -1), end: "\r\n" } : { l, end: i < last ? "\n" : "" }));
  const old = segs.slice(from - 1, Math.max(from - 1, to));
  let head = 0, tail = 0;
  while (head < old.length && head < typed.length && old[head]!.l === typed[head]) head++;
  while (tail < old.length - head && tail < typed.length - head && old.at(-1 - tail)!.l === typed.at(-1 - tail)) tail++;
  const mine = typed.map((l, i) => ({ l, end: (i >= typed.length - tail ? old[old.length - (typed.length - i)] : i < old.length - tail ? old[i] : undefined)?.end ?? "" }));
  const out = [...segs.slice(0, from - 1), ...mine, ...segs.slice(Math.max(from - 1, to))];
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
  /** The write came to its end. */
  done: boolean;
}
const sum = (b: Uint8Array | string) => new Bun.CryptoHasher("sha256").update(b).digest("hex");
const safe = (id: string) => (/^[\w-]{1,64}$/.test(id) ? id : sum(id));

function notes(ctx: WbCtx) {
  const root = join(ctx.dataDir, WRITTEN_DIR), dir = join(root, safe(ctx.taskId));
  const at = (id: string, undo: boolean) => join(dir, `${safe(id)}${undo ? ".undo" : ""}`);
  return {
    read(id: string, undo: boolean, path: string): Note | undefined {
      try {
        const x = JSON.parse(Buffer.from(Bun.gunzipSync(readFileSync(`${at(id, undo)}.gz`))).toString("utf8"));
        if (x.path !== path || !Array.isArray(x.from) || typeof x.to !== "string") return undefined;
        let done = "";
        try {
          done = readFileSync(`${at(id, undo)}.done`, "utf8");
        } catch {}
        return { ...x, before: Buffer.from(x.before, "base64"), after: Buffer.from(x.after, "base64"), done: done === x.to };
      } catch {
        return undefined;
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
    /** The last one of a file, whatever its id. */
    last(path: string): Note | undefined {
      let all: { f: string; at: number }[] = [];
      try {
        all = readdirSync(dir).filter((f) => f.endsWith(".gz")).map((f) => ({ f, at: statSync(join(dir, f)).mtimeMs }));
      } catch {}
      for (const { f } of all.sort((a, b) => b.at - a.at)) {
        const id = f.slice(0, -3), x = this.read(id.replace(/\.undo$/, ""), id.endsWith(".undo"), path);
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
async function apart(a: string, b: string): Promise<number> {
  if (a === b) return 0;
  const dir = mkdtempSync(join(tmpdir(), "ducter-edit-"));
  try {
    writeFileSync(join(dir, "a"), a, { mode: 0o600 }), writeFileSync(join(dir, "b"), b, { mode: 0o600 });
    const out = await noIndex(join(dir, "a"), join(dir, "b"), ["-U0", "--no-ext-diff", "--text", "--diff-algorithm=histogram"]);
    return [...out.matchAll(/^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/gm)].reduce((n, m) => n + Number(m[1] ?? 1) + Number(m[2] ?? 1), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Theirs held against the file as it is: where its lines stand, and when the task wrote on them, both versions. */
async function held(was: string, now: string, from: number, to: number, typed: string[]) {
  const at = await placeLines(was, now, from, to), l = linesOf(was);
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
  const h = await held(req.was, f.text, req.from, req.to, typed);
  const said = { op: "edit" as const, path: rel, version: versionOf(f.bytes), text: f.text, ...h.lines };
  return !h.at.hit ? said : h.there === h.yours ? { ...said, saved: true } : { ...said, now: h.there, yours: h.yours };
}

/** The commit a file's folder stands on. */
export async function headAt(abs: string): Promise<{ head?: string }> {
  const h = await git(dirname(abs), ["rev-parse", "-q", "--verify", "HEAD"]);
  return h.ok ? { head: h.out } : {};
}

/** One at a time for a file: two saves at one moment go one after the other. */
const turns = new Map<string, Promise<unknown>>();
export async function edit(ctx: WbCtx, req: EditReq): Promise<WbAnswer> {
  checked(req);
  const { abs, rel, root } = confine(ctx, req.path);
  notGits(root, abs);
  const before = turns.get(abs), mine = (before ?? Promise.resolve()).catch(() => {}).then(() => write(ctx, req, abs, rel));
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
  const book = notes(ctx), noted = id ? book.read(id, undo, rel) : undefined, asked = sum(JSON.stringify(req.text));
  const at = id ? await headAt(abs) : {};
  // An agent that writes the file again and again leaves a moment between two of them.
  for (const until = Date.now() + BUSY_MS; ; await Bun.sleep(5)) {
    if (Date.now() > until) throw new WbFail("busy");
    const known = (h: string) => h === noted?.to || !!noted?.from.includes(h);
    if (!known(sum(readFileSync(abs))) && (await moving(abs, req.was))) continue;
    const f = whole(abs), is = sum(f.bytes);
    // Asked about the file as it is now: that is no retry, whatever an old note under this id says.
    const had = f.text === req.was ? undefined : noted;
    const said = (bytes: Buffer, from: number, to: number) => ({ op: "edit" as const, path: rel, version: versionOf(bytes), text: plain(bytes), from, to, saved: true as const });
    const no = (h: Awaited<ReturnType<typeof held>>) => ({ op: "edit" as const, path: rel, version: versionOf(f.bytes), text: f.text, ...h.lines, now: h.there, yours: h.yours });
    let next: { bytes: Buffer; was: [number, number]; now: [number, number]; base?: Note } | undefined;
    if (had?.asked === asked) {
      // The same once more: it is there; or it never got there; or something else is there by now.
      if (is === had.to) return said(f.bytes, ...had.lines.now);
      if (had.from.includes(is)) next = { bytes: had.after, was: had.lines.was, now: had.lines.now, base: had };
      else {
        const [was, now] = [plain(had.before), plain(had.after)];
        // Whether it was written before something broke off isn't known, but the file is nearer to written than to not,
        // and nothing changed on those lines.
        if (!had.done && (await apart(now, f.text)) < (await apart(was, f.text))) {
          const h = await held(now, f.text, ...had.lines.now, typed);
          if (!h.at.hit) return said(f.bytes, h.lines.from, h.lines.to);
        }
        // Lines that were taken out are looked for where they were: they may be back.
        const kept = had.done && !!typed.length;
        const h = kept ? await held(now, f.text, ...had.lines.now, typed) : await held(was, f.text, ...had.lines.was, typed);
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
      if (it && it.to === is) next = { bytes: it.before, was: it.lines.now, now: it.lines.was };
    }
    if (!next) {
      const h = await held(req.was, f.text, req.from, req.to, typed);
      // The same words from both.
      if (h.at.hit) return h.there === h.yours ? said(f.bytes, h.lines.from, h.lines.to) : no(h);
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
    return said(next.bytes, ...next.now);
  }
}
function made(bytes: Buffer, from: number, to: number, typed: string[]): Buffer {
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  return Buffer.concat([bom ? bytes.subarray(0, 3) : Buffer.alloc(0), Buffer.from(rewrite(plain(bytes), from, to, typed))]);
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
  const sent = (await git(top, ["merge-base", "--is-ancestor", head, pr])).ok;
  for (let hop = 0; hop < HOPS; hop++) {
    const now = join(top, rel);
    if (isFile(now)) {
      if (!(sent && (await same(top, now, rel, head))) && !(await same(top, now, rel, pr))) return "out";
      // The copy and the pull request agree. On theirs only when it is as they left it, or a commit
      // that came into this copy since has the file: else theirs was put aside. What others pushed never had it.
      if (hop || !since || !left || left(readFileSync(now))) return "in";
      const by = await git(top, ["--literal-pathspecs", "log", "-1", "--format=%H", `${since}..${head}`, "--", rel]);
      return !by.ok ? undefined : by.out ? "in" : "aside";
    }
    // They took it away themselves: in when it isn't there either.
    if (!hop && left?.(undefined)) return (await git(top, ["cat-file", "-e", `${pr}:${rel}`])).ok ? "out" : "in";
    // It isn't there any more: where a commit since says it went, or it isn't in. A commit not known to be since says nothing.
    if (!since) return "out";
    const by = await git(top, ["--literal-pathspecs", "log", "-1", "--format=%H", "--diff-filter=D", `${since}..${head}`, "--", rel]);
    if (!by.ok || !by.out) return "out";
    const to = (await git(top, ["show", "-M", "--name-status", "--diff-filter=R", "-z", "--format=", by.out])).out.split("\0");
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
  if (!then.ok) return false;
  if (now.ok && now.out === then.out) return true;
  // Kept with CRLF in the repository although it is set to turn them: only a comparison that knows the index sees that.
  if (!readFileSync(abs).includes(13)) return false;
  const known = await git(top, ["--literal-pathspecs", "ls-files", "-v", "--", rel]);
  return known.ok && known.out.startsWith("H ") && (await git(top, ["--literal-pathspecs", "diff", "--quiet", "--no-ext-diff", commit, "--", rel])).ok;
}
