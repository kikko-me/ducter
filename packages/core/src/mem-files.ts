// D566: what Ducter made, kept in the person's own Nowledge Mem as Artifacts (design/made.md, "In
// Nowledge Mem"; research/231 for the interface). Three ways in, one path:
//   - a tap on 存到 Nowledge Mem / Save to Nowledge Mem (a file card, the viewer): mem_file_save;
//   - the partner asked in words (made_find keep);
//   - 做好的文件也存进 Nowledge Mem (Settings › Memory): a finished task's reports and documents
//     (memAutoKeeps), never a log, code or a picture, never a file of secrets. D918
//     (research/300): on by default, but the default writes only to the person's own Space (the
//     persona's, their personal one, or the place they chose); where Mem would only offer a Space
//     others read, the default keeps nothing and asks nothing (a tap still asks, D575). Turned on
//     by the person, it behaves as D566 said. A save Mem couldn't be reached for is tried again by
//     itself (RETRY_MS), kept across restarts, and at once when another save gets through.
// Through the person's own `nmem` (its own sign-in), as their own data: no Go (D61 covers outward
// actions on others; this is the person's own store, said in D566).
//   - into one folder named 「Ducter」 at the root of a Space Mem itself names (D572, D575,
//     D755: the one resolver in mem-place.ts, shared with the Bridge anchor): the Space the
//     persona is bound to (D141: persona.mem.space); else the person's personal Space: Mem's own
//     write target (`context`'s active_space.write_target) when its reason is personal_zone, else the
//     one personal candidate of Mem's passive `bridge setup` (it creates and selects nothing) marked
//     write_default, else the one marked recommended, else the single personal candidate; else Mem's
//     write target itself, but never silently into a Space others read: when the only target Mem
//     gives is a shared one (key_write_space, e.g. Everyone), nothing is written until the person
//     chooses, once (shared_space; their personal Space is the default, Mem's target the other
//     choice). A Mem that lists no Spaces (Spaces off): no --space. Mem names none (or its target
//     asks for an explicit choice): the write names none, never a guessed Space, and Mem, refusing,
//     says why (no_space). `folders mk` refuses without one ("Pass --space (or --parent) to choose
//     where the folder goes.", hel 0.1.68, 2026-11-25), which D566's "omit --space" hit. An existing
//     top-level 「Ducter」 folder there is used; else it is made with a client-chosen id
//     (`folders mk --id`, safe to repeat);
//   - a file is one artifact for its life: the same name from the same task (or the conversation)
//     saved again is `artifacts update <doc> --base <rev> --file`, a new version, never a second
//     artifact; Mem answers `unchanged` for the same bytes. Refused because someone saved a newer
//     version in Mem: asked by the person, saved on top of it (both versions stay in Mem's history);
//     by itself, left as it is (their version stays current) and said once;
//   - why it wasn't kept comes from Mem's facts (D563): off, missing, signed_out, unreachable,
//     refused, no_space, shared_space, secret (redact.ts finds a key in it, or a secrets file's name), gone (no
//     longer on the home). Mem's own words ride along as `message`, shown by the clients only
//     behind 原话 / Its words (D572). The file always stays where it is. Every step that asks Mem
//     and fails (the folder's too) leaves its raw answer in the Log as mem_file.
// Never `delete`, `move` or a folder rename: Ducter only adds and updates what it saved.
// D803 (D575 (c)): where files go is seen and changed in Settings › Memory (place, choose): the same
// question D575 asks under a file, answered again for future saves only. A file already kept stays where
// it is; a newer version of it after a change is a new artifact in the new place (the old one stays).
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { fileFamily, memAutoKeeps, memKeeps, secretFileName, type Bodies, type LogEvent, type MediaRef, type MemFileSaved, type MemFileShared, type MemFilesPlace, type MemFileTrouble, type MemFileWhy } from "@ducter/protocol";
import { redactKept } from "@ducter/protocol/src/redact.ts";
import { nmemEnv } from "@ducter/protocol/src/tool-env.ts";
import { placeFrom, spacesFrom, writeTargetFrom, type SpaceSeen } from "./mem-place.ts";
import type { LogStore } from "@ducter/protocol/src/internal.ts";

export { placeFrom, spacesFrom, writeTargetFrom, type SpaceSeen } from "./mem-place.ts";
export const MEM_FILES_FILE = "mem-files.json";
export const MEM_FOLDER = "Ducter";
/** An upload to Mem Cloud: a 17 MB PDF took about 20 s on 2026-11-24 (research/231 §2, INFERRED pace). */
export const MEM_FILE_MS = 120_000;
const SAVED_MAX = 500;
/** D918, D1264: a file the Settings default couldn't send because Mem wasn't there or was in trouble, tried again
 * after each of these, then every last of them, for as long as a fact waits (KEEP_MS). */
export const RETRY_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 6 * 3_600_000] as const;
export const KEEP_MS = 30 * 86_400_000;
/** D1264: what waited all that time and never went is said this long, by name. */
const ENDED_SAY_MS = 7 * 86_400_000;
const RETRY_MAX = 500;
/** Two in a row unanswered, and nothing taken: Mem is still down, the rest keep waiting untried. */
const MISSES = 2;
const TEXT_CHECK_BYTES = 1024 * 1024;

export type MemFileResult = { ok: true; saved: MemFileSaved } | { ok: false; why: MemFileWhy; message?: string; shared?: MemFileShared };
/** D575: the person's answer to shared_space: their personal Space (the default) or Mem's target. */
export type MemFilePick = "personal" | "shared";
export type MemFileBy = "tap" | "partner" | "auto";
export type Run = (argv: string[], timeoutMs: number) => Promise<{ code: number; out: string; err: string } | { missing: true }>;

export interface MemFilesDeps {
  dataDir: string;
  log: LogStore;
  media: { get(id: string): MediaRef | undefined; path(id: string): string | undefined; named(id: string): string | undefined };
  /** Memory on (the switch), the Settings default, and whether Mem answers on the home (D375's view). */
  memory: () => boolean;
  autoOn: () => boolean;
  /** D918: the person set autoOn themselves; else it is the default (own Space only). Absent: chosen. */
  autoChosen?: () => boolean;
  memState: () => "connected" | "missing" | "off" | undefined;
  /** The persona's binding (D141): its Space when it has one. */
  identity: () => { agentId: string; space?: string } | undefined;
  taskTitle: (taskId: string) => string | undefined;
  /** Something changed that the settings frame shows (mem.files). */
  changed: () => void;
  run?: Run;
  bin?: () => string;
  now?: () => number;
  /** A timer for the retries (tests run them by hand); returns its cancel. */
  later?: (fn: () => void, ms: number) => () => void;
}

interface Doc {
  doc: string;
  rev: number;
  space?: string;
}
interface State {
  /** The 「Ducter」 folder, by Space ("" for Mem's default). */
  folders: Record<string, string>;
  /** One artifact per file: by its task (or "chat") and name. */
  docs: Record<string, Doc>;
  /** Every version saved, by media id (newest last). */
  saved: Record<string, MemFileSaved>;
  /** The last time a file wasn't kept by itself: said once under the Settings row. */
  trouble?: { name: string; why: MemFileWhy; message?: string; at: string };
  /** D1264: files that waited KEEP_MS and never went, by name. */
  ended?: { names: string[]; at: string };
  /** Mem on the web, from `nmem status` (Cloud only). */
  web?: string;
  /** D575: the person's answer, once, for Mem's shared write target (by that Space's id). */
  choice?: { target: string; pick: MemFilePick; at: string };
  /** D803: D575's question was met under a file (so Settings shows where files go). */
  asked?: true;
  /** D918: files the Settings default couldn't send (Mem unreachable), by media id: tries so far. */
  retry?: Record<string, number>;
  /** D1264: since when each of those waits (its own field, so an older Ducter still reads `retry`). */
  retrySince?: Record<string, string>;
}

export interface MemFiles {
  save(mediaId: string, by?: MemFileBy, pick?: MemFilePick): Promise<MemFileResult>;
  view(): Record<string, MemFileSaved>;
  /** D803: where future files go, once a file is in play (else undefined); starts a read of Mem's Spaces when none is known. */
  place(): MemFilesPlace | undefined;
  /** The place once Mem's Spaces are read (tests, and an answer to a change). */
  placeRead(): Promise<MemFilesPlace | undefined>;
  /** The person's answer, changed in Settings (future saves only); no pick: read Mem's Spaces again. */
  choose(pick?: MemFilePick): Promise<{ ok: boolean; place?: MemFilesPlace }>;
  trouble(): MemFileTrouble | undefined;
  /** The one place Mem says why a save failed, said as it is (never a stack). */
  stop(): void;
}

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : t.slice(0, n - 1) + "…";
};

/** Mem's own words, without the CLI's "error:" and its request id. */
export function memWords(text: string): string {
  return clip(
    text
      .replace(/\(Request ID: [^)]*\)/gi, "")
      .replace(/^\s*error:\s*/i, "")
      .replace(/\/sources\/\S+ returned \d{3}:\s*/i, ""),
    200,
  );
}

/** D563: why, from what Mem said; never guessed from a name. */
export function whyOf(r: { code: number; out: string; err: string } | { missing: true }): { why: MemFileWhy; message?: string } {
  if ("missing" in r) return { why: "missing" };
  const text = `${r.err}\n${r.out}`;
  // D572: Mem's words ride along with every reason it gave; the clients show them only on demand.
  const words = memWords(r.err || r.out || `exit ${r.code}`);
  const said = words ? { message: words } : {};
  // D1264: Mem's own server error (any 5xx, or too many requests) is Mem away for now, never a refusal
  // of the file: read first, whatever else its page says.
  if (/\breturned (?:5\d\d|408|429)\b/.test(text)) return { why: "unreachable", ...said };
  if (/api key|unauthori[sz]ed|not (signed in|configured|connected)|connect link|\b401\b|\b403\b/i.test(text)) return { why: "signed_out", ...said };
  if (/timed? ?out|connection (refused|reset)|could not connect|unreachable|dns|network|\b50[234]\b|ECONN/i.test(text)) return { why: "unreachable", ...said };
  // D572: Mem wants a Space named (folders mk: "Pass --space (or --parent) to choose where the folder goes.").
  if (/pass --space|choose where the folder goes|choose (the|a) (exact )?space/i.test(text)) return { why: "no_space", ...said };
  return { why: "refused", ...said };
}

/** The artifact an `add` or `update` answered with (every shape seen or guessed, research/231 §4). */
export function artifactOf(out: string): { doc: string; rev: number; outcome?: string } | undefined {
  let j: any;
  try {
    j = JSON.parse(out);
  } catch {
    return undefined;
  }
  const cands: any[] = [];
  const walk = (v: any, depth: number) => {
    if (!v || typeof v !== "object" || depth > 4) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (typeof v.id === "string" || typeof v.source_id === "string" || typeof v.document_id === "string") cands.push(v);
    for (const k of ["source", "sources", "artifact", "artifacts", "revision", "results", "items", "data"]) if (k in v) walk(v[k], depth + 1);
  };
  walk(j, 0);
  const SAFE = /^[A-Za-z0-9_-]{1,80}$/;
  for (const c of cands) {
    const doc = [c.document_id, c.source_id, c.id].find((x) => typeof x === "string" && SAFE.test(x));
    if (!doc) continue;
    const rev = Number(c.latest_revision ?? c.revision ?? j?.latest_revision ?? j?.revision ?? 1);
    const outcome = typeof (c.outcome ?? j?.outcome) === "string" ? String(c.outcome ?? j.outcome) : undefined;
    return { doc, rev: Number.isFinite(rev) && rev > 0 ? Math.floor(rev) : 1, ...(outcome ? { outcome } : {}) };
  }
  return undefined;
}

/** The version Mem says is current, from update's refusal: "… is now current, not 2; nothing was changed." */
export function currentOf(text: string): number | undefined {
  const m = /revision (\d+) is now current|(\d+) is now current, not \d+/i.exec(text);
  const n = Number(m?.[1] ?? m?.[2]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * The read-back (D566 rev.): what `artifacts list --json` (a VERIFIED shape, research/231 §2) says of
 * the file just written. By its artifact when the write named one (any of its versions), else by
 * the 「Ducter」 folder and the file's exact name, newest first; with the file's sha256, only the
 * version holding these bytes. Undefined: Mem doesn't show it, so it isn't called saved.
 */
export function confirmFrom(out: string, want: { doc?: string; folder?: string; name: string; sha256?: string }): { doc: string; rev: number } | undefined {
  let j: any;
  try {
    j = JSON.parse(out);
  } catch {
    return undefined;
  }
  const items: any[] = Array.isArray(j?.sources) ? j.sources : Array.isArray(j) ? j : [];
  const SAFE = /^[A-Za-z0-9_-]{1,80}$/;
  const docOf = (x: any) => (typeof x?.document_id === "string" ? x.document_id : typeof x?.id === "string" ? x.id : "");
  const fits = items.filter((x) => {
    if (!x || typeof x !== "object" || !SAFE.test(docOf(x))) return false;
    if (want.doc) {
      if (docOf(x) !== want.doc && x.id !== want.doc) return false;
    } else if (x.original_name !== want.name || (want.folder !== undefined && x.folder_id !== want.folder)) return false;
    return !want.sha256 || x.sha256 === want.sha256;
  });
  const when = (x: any) => Date.parse(x.updated_at ?? x.created_at ?? "") || 0;
  const best = fits.sort((a, b) => (Number(b.revision) || 0) - (Number(a.revision) || 0) || when(b) - when(a))[0];
  if (!best) return undefined;
  const rev = Number(best.revision ?? best.latest_revision ?? 1);
  return { doc: docOf(best), rev: Number.isFinite(rev) && rev > 0 ? Math.floor(rev) : 1 };
}

const NOT_FOUND = /not found|no such|404|doesn't exist|does not exist|deleted/i;
const STALE = /is now current, not|newer version|refused when a newer/i;

const defaultRun = (bin: () => string): Run => async (argv, timeoutMs) => {
  let proc: ReturnType<typeof Bun.spawn>;
  try {
    proc = Bun.spawn([bin(), "--json", ...argv], { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: nmemEnv() });
  } catch {
    return { missing: true };
  }
  const timer = setTimeout(() => proc.kill(), timeoutMs);
  try {
    const [out, err, code] = await Promise.all([new Response(proc.stdout as ReadableStream).text(), new Response(proc.stderr as ReadableStream).text(), proc.exited]);
    return { code, out, err: code !== 0 && !err && !out ? "timed out" : err };
  } finally {
    clearTimeout(timer);
  }
};

/** A file's lineage: the same name from the same task is one artifact in Mem. */
const keyOf = (m: MediaRef) => `${m.from?.taskId ?? "chat"}\u0000${m.name ?? m.id}`;

export function createMemFiles(d: MemFilesDeps): MemFiles {
  const file = join(d.dataDir, MEM_FILES_FILE);
  const now = d.now ?? Date.now;
  const run = d.run ?? defaultRun(d.bin ?? (() => process.env.NMEM_CLI_PATH ?? "nmem"));
  let st: State = { folders: {}, docs: {}, saved: {} };
  try {
    if (existsSync(file)) st = { folders: {}, docs: {}, saved: {}, ...JSON.parse(readFileSync(file, "utf8")) };
  } catch (e) {
    console.warn("[mem-files] couldn't read", MEM_FILES_FILE, (e as Error).message);
  }
  const keep = () => {
    const ids = Object.keys(st.saved);
    for (const id of ids.slice(0, Math.max(0, ids.length - SAVED_MAX))) delete st.saved[id];
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(st), { mode: 0o600 });
    renameSync(tmp, file);
  };
  const inFlight = new Map<string, Promise<MemFileResult>>();
  /** D918: the Settings default is on only because nobody turned it off (own Space only). */
  const byDefault = () => d.autoOn() && !(d.autoChosen?.() ?? true);
  let chain: Promise<unknown> = Promise.resolve();
  let webRead = false;

  /**
   * D572, D575: where this save's writes go: the persona's own Space (D141, by name), else Mem's facts
   * (placeFrom: `context`'s write target, and the passive `bridge setup` only when that target isn't
   * personal_zone), read once a run and again after a refusal; Spaces off: none.
   */
  type Where = { key: string; args: string[] };
  type Said = { code: number; out: string; err: string } | { missing: true };
  type Facts = { place: ReturnType<typeof placeFrom>; raw: string; spaces?: SpaceSeen[] };
  let facts: Facts | undefined;
  let targetRaw: string | undefined;
  const readFacts = async (): Promise<Facts | { fail: Said }> => {
    if (facts) return facts;
    const c = await run(["context", "--no-ensure", "--no-working-memory"], 20_000);
    if ("missing" in c) return { fail: c };
    if (c.code !== 0) {
      const w = whyOf(c);
      if (w.why === "signed_out" || w.why === "unreachable") return { fail: c };
    }
    const wt = c.code === 0 ? writeTargetFrom(c.out) : { raw: clip(`(exit ${c.code}) ${c.err || c.out}`, 300) };
    let spaces: SpaceSeen[] | "off" | undefined;
    if (wt.target?.reason !== "personal_zone") {
      const r = await run(["bridge", "setup"], 20_000);
      if ("missing" in r) return { fail: r };
      if (r.code !== 0) {
        const w = whyOf(r);
        if (w.why === "signed_out" || w.why === "unreachable") return { fail: r };
      } else spaces = spacesFrom(r.out);
    }
    // A Mem that answers neither read the way 0.10.123 does: its own default, as before (D566).
    if (!wt.target && spaces === undefined) return (facts = { place: "off", raw: wt.raw });
    return (facts = { place: placeFrom(wt.target, spaces), raw: wt.raw, ...(Array.isArray(spaces) ? { spaces } : {}) });
  };
  const byId = (id: string): Where => ({ key: id, args: ["--space-id", id] });
  const NONE: Where = { key: "", args: [] };
  const where = async (pick: MemFilePick | undefined, by: MemFileBy): Promise<Where | { fail: Said } | { ask: MemFileShared; shared: string }> => {
    const bound = d.identity()?.space;
    if (bound) return { key: bound, args: ["--space", bound] };
    const f = await readFacts();
    if ("fail" in f) return f;
    targetRaw = f.raw;
    const p = f.place;
    if (p === "none" || p === "off") return NONE;
    if (!("shared" in p)) return byId(p.personal);
    const { shared, personal } = p;
    // Never silently into a Space others read: the person's answer, this time or once before.
    if (pick && by === "tap" && (pick === "shared" || personal)) {
      st.choice = { target: shared.id, pick, at: new Date(now()).toISOString() };
      keep();
    }
    const said = pick ?? (st.choice?.target === shared.id ? st.choice.pick : undefined);
    if (said === "shared") return byId(shared.id);
    if (said === "personal" && personal) return byId(personal);
    return { ask: { label: shared.label, ...(shared.readers ? { readers: shared.readers } : {}), personal: !!personal }, shared: shared.id };
  };
  let at: Where = { key: "", args: [] };
  const space = () => at.key || undefined;
  const spaceArgs = () => at.args;

  /** Mem on the web, once: its Cloud's own page (`nmem status`: backend cloud, api_url's origin). */
  const readWeb = async () => {
    if (webRead) return;
    webRead = true;
    const r = await run(["status"], 15_000);
    if ("missing" in r || r.code !== 0) return;
    try {
      const j = JSON.parse(r.out);
      if (j?.backend !== "cloud" || typeof j?.api_url !== "string") return;
      const u = new URL(j.api_url);
      if (u.protocol === "https:") st.web = `${u.origin}/app`;
    } catch {
      /* no web link */
    }
  };

  /**
   * D572 (D566 todo f): a folder's id. nmem 0.10.123's own type (LibraryFolder, its field names read
   * from the binary: folder_id, space_id, parent_folder_id, name, document_count, …) names it
   * folder_id; `id` kept for any other shape.
   */
  const folderId = (f: any): string | undefined => {
    const v = f?.folder_id ?? f?.id;
    return typeof v === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(v) ? v : undefined;
  };
  /** The 「Ducter」 folder in the Space Mem names: found, else made with an id of ours (safe to repeat). */
  const folder = async (): Promise<{ id: string } | { fail: { code: number; out: string; err: string } | { missing: true } }> => {
    const sp = at.key;
    if (st.folders[sp]) return { id: st.folders[sp]! };
    const ls = await run(["artifacts", "folders", "ls", ...spaceArgs()], 30_000);
    if ("missing" in ls || ls.code !== 0) return { fail: ls };
    try {
      const j = JSON.parse(ls.out);
      const list: any[] = Array.isArray(j?.folders) ? j.folders : [];
      const top = list.find((f) => f && folderId(f) && f.name === MEM_FOLDER && !(f.parent_folder_id ?? f.parent_id));
      if (top) {
        st.folders[sp] = folderId(top)!;
        keep();
        return { id: folderId(top)! };
      }
    } catch {
      /* made below */
    }
    const id = randomUUID();
    const mk = await run(["artifacts", "folders", "mk", MEM_FOLDER, "--id", id, ...spaceArgs()], 30_000);
    if ("missing" in mk || mk.code !== 0) return { fail: mk };
    let got: string = id;
    try {
      const j = JSON.parse(mk.out);
      got = folderId(j?.folder ?? j) ?? id;
    } catch {
      /* our own id */
    }
    st.folders[sp] = got;
    keep();
    return { id: got };
  };

  const looksSecret = (m: MediaRef, path: string): boolean => {
    if (secretFileName(m.name)) return true;
    const f = fileFamily(m);
    if (f !== "text" && f !== "code" && f !== "sheet") return false;
    try {
      const buf = readFileSync(path);
      const text = new TextDecoder("utf-8", { fatal: false }).decode(buf.subarray(0, TEXT_CHECK_BYTES));
      return redactKept(text) !== text;
    } catch {
      return false;
    }
  };

  const comment = (m: MediaRef) => {
    const title = m.from?.taskId ? d.taskTitle(m.from.taskId) : undefined;
    return clip(title ? `Made by Ducter: ${title}` : "Made by Ducter in the conversation", 200);
  };

  const doSave = async (id: string, by: MemFileBy, pick?: MemFilePick): Promise<MemFileResult> => {
    if (!d.memory()) return { ok: false, why: "off" };
    const had = st.saved[id];
    if (had) return { ok: true, saved: had };
    const m = d.media.get(id);
    const path = m ? (d.media.named(id) ?? d.media.path(id)) : undefined;
    if (!m || !path || !existsSync(path)) return { ok: false, why: "gone" };
    if (looksSecret(m, path)) return { ok: false, why: "secret" };
    if (d.memState() === "missing") return { ok: false, why: "missing" };
    await readWeb();
    const key = keyOf(m);
    const prev = st.docs[key];
    let sp: string | undefined;
    const done = (doc: string, rev: number): MemFileResult => {
      const saved: MemFileSaved = { uri: `nowledgemem://source/${doc}`, rev, at: new Date(now()).toISOString(), ...(st.web ? { web: st.web } : {}) };
      st.docs[key] = { doc, rev, ...(sp ? { space: sp } : {}) };
      st.saved[id] = saved;
      if (by === "auto" && st.trouble) delete st.trouble;
      unwait(id);
      // Mem answers again: what waited for it goes now.
      if (st.retry && Object.keys(st.retry).length) queueMicrotask(() => retryNow());
      keep();
      d.changed();
      return { ok: true, saved };
    };
    const sha = createHash("sha256").update(readFileSync(path)).digest("hex");
    /** The raw answer of a write, for the Log (Mem's metadata only, never the file's contents). */
    const note = (op: "add" | "update" | "folder" | "space", r: Awaited<ReturnType<Run>> | undefined, res: MemFileResult) =>
      d.log.append({
        stream: "mem",
        origin: "system",
        kind: "mem_file",
        body: {
          media: id,
          name: m.name ?? "",
          by,
          op,
          ...(at.key ? { space: at.key } : {}),
          ...(targetRaw ? { target: targetRaw } : {}),
          ok: res.ok,
          ...(res.ok ? { uri: res.saved.uri, rev: res.saved.rev } : { why: res.why, ...(res.message ? { message: res.message } : {}) }),
          ...(!r ? { raw: "" } : "missing" in r ? { raw: "(no nmem)" } : { code: r.code, raw: clip(`${r.out}\n${r.err}`, 2000) }),
        },
      });
    /** Any step that asks Mem and fails (the Space, the folder, a write): said, and its raw answer in the Log. */
    const failed = (op: "add" | "update" | "folder", r: Awaited<ReturnType<Run>>): MemFileResult => {
      const res: MemFileResult = { ok: false, ...whyOf(r) };
      if (res.why === "no_space") facts = undefined; // read Mem's Spaces again next time
      // D918: no nmem here at all, met by the default: nothing to log on every report.
      if (!(res.why === "missing" && by === "auto" && byDefault())) note(op, r, res);
      return res;
    };
    // D572, D575: the Space Mem names, before anything is written.
    const w = await where(pick, by);
    if ("fail" in w) return failed("folder", w.fail);
    if ("ask" in w) {
      // D575: the only target Mem gives is read by others: nothing written; the person chooses once.
      at = { key: w.shared, args: [] };
      const res: MemFileResult = { ok: false, why: "shared_space", shared: w.ask };
      // D918: the default never asks; it keeps only in the person's own Space.
      if (by === "auto" && byDefault()) return res;
      note("space", undefined, res);
      if (!st.asked) {
        st.asked = true;
        keep();
        d.changed();
      }
      return res;
    }
    at = w;
    sp = space();
    /** Saved only once Mem's own list shows it (the write's answer is a hint at most). */
    const confirmed = async (op: "add" | "update", r: { code: number; out: string; err: string }, want: { doc?: string; folder?: string }): Promise<MemFileResult> => {
      const hint = artifactOf(r.out);
      const doc = want.doc ?? hint?.doc;
      let got: { doc: string; rev: number } | undefined;
      for (let i = 0; i < 2 && !got; i++) {
        if (i) await Bun.sleep(1500); // Mem may list it a moment later
        const l = await run(["artifacts", "list", "-n", "50", ...spaceArgs()], 30_000);
        if (!("missing" in l) && l.code === 0) got = confirmFrom(l.out, { ...(doc ? { doc } : { folder: want.folder }), name: m.name ?? "", sha256: sha });
      }
      const res: MemFileResult = got ? done(got.doc, got.rev) : { ok: false, why: "refused", message: memWords(r.err || r.out) || "Nowledge Mem didn't list the file after saving it" };
      note(op, r, res);
      return res;
    };
    if (prev && (prev.space ?? "") === (sp ?? "")) {
      const update = (base: number) => run(["artifacts", "update", prev.doc, "--base", String(base), "--file", path, ...spaceArgs()], MEM_FILE_MS);
      let r = await update(prev.rev);
      if (!("missing" in r) && r.code !== 0 && STALE.test(`${r.err}\n${r.out}`)) {
        // Someone saved a newer version in Mem. Asked by the person: on top of it (both stay in its
        // history). By itself: theirs stays current.
        if (by === "auto") return { ok: false, why: "refused", message: memWords(r.err || r.out) };
        const cur = currentOf(`${r.err}\n${r.out}`) ?? (await latestOf(prev.doc));
        if (cur) r = await update(cur);
      }
      if (!("missing" in r) && r.code === 0) return confirmed("update", r, { doc: prev.doc });
      // Gone from Mem (deleted there): a new artifact, below. Anything else: said as Mem said it.
      if ("missing" in r || !NOT_FOUND.test(`${r.err}\n${r.out}`)) return failed("update", r);
    }
    const f = await folder();
    if ("fail" in f) return failed("folder", f.fail);
    const add = await run(["artifacts", "add", path, "--folder", f.id, "-l", "ducter", "-c", comment(m), ...spaceArgs()], MEM_FILE_MS);
    if ("missing" in add || add.code !== 0) {
      // A folder removed in Mem since: found or made again once.
      if (!("missing" in add) && /folder/i.test(add.err) && NOT_FOUND.test(add.err)) {
        delete st.folders[sp ?? ""];
        const g = await folder();
        if ("fail" in g) return failed("folder", g.fail);
        const again = await run(["artifacts", "add", path, "--folder", g.id, "-l", "ducter", "-c", comment(m), ...spaceArgs()], MEM_FILE_MS);
        if (!("missing" in again) && again.code === 0) return confirmed("add", again, { folder: g.id });
        return failed("add", again);
      }
      return failed("add", add);
    }
    return confirmed("add", add, { folder: f.id });
  };

  const latestOf = async (doc: string): Promise<number | undefined> => {
    const r = await run(["artifacts", "history", doc, "-n", "1", ...spaceArgs()], 30_000);
    if ("missing" in r || r.code !== 0) return undefined;
    try {
      const n = Number(JSON.parse(r.out)?.latest_revision);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    } catch {
      return undefined;
    }
  };

  const save = (id: string, by: MemFileBy = "tap", pick?: MemFilePick): Promise<MemFileResult> => {
    if (typeof id !== "string" || !/^[a-f0-9]{16,64}$/.test(id)) return Promise.resolve({ ok: false, why: "gone" });
    const going = inFlight.get(id);
    if (going) return going;
    // One at a time: two versions of one file never race to be its next version.
    const p = (chain = chain.then(() => doSave(id, by, pick)).catch((e) => ({ ok: false as const, why: "refused" as const, message: clip(String((e as Error)?.message ?? e), 200) }))) as Promise<MemFileResult>;
    inFlight.set(id, p);
    void p.finally(() => inFlight.delete(id));
    return p;
  };

  // The Settings default: a finished task's reports and documents, by themselves.
  const autoReady = () => d.autoOn() && d.memory() && d.memState() === "connected";
  const autoSave = (id: string, name: string) =>
    save(id, "auto").then((r) => {
      if (r.ok || r.why === "secret" || r.why === "off" || r.why === "gone") {
        if (!r.ok && st.retry?.[id] !== undefined) (unwait(id), keep());
        return r;
      }
      // D918: the default met a Space others read, or a Mem not there or signed out (said
      // by Mem's own status in Settings): nothing kept, nothing more said.
      if ((r.why === "shared_space" || r.why === "missing" || r.why === "signed_out") && byDefault()) {
        if (st.retry?.[id] !== undefined) arm(RETRY_MS.at(-1)!); // still waits, for Mem to be there again
        return r;
      }
      if (r.why === "unreachable") {
        // Offline, or Mem down: tried again by itself, for 30 days (D1264).
        const n = (st.retry?.[id] ?? 0) + 1;
        st.retry ??= {};
        if (id in st.retry || Object.keys(st.retry).length < RETRY_MAX) {
          delete st.retry[id]; // to the end of the line, so one that can never go holds up nothing
          st.retry[id] = n;
          (st.retrySince ??= {})[id] ??= new Date(now()).toISOString();
          arm(RETRY_MS[Math.min(n, RETRY_MS.length) - 1]!);
          keep();
          d.changed();
          return r;
        }
      } else unwait(id);
      st.trouble = { name, why: r.why, ...(r.message ? { message: r.message } : {}), at: new Date(now()).toISOString() };
      keep();
      d.changed();
      return r;
    });
  const later =
    d.later ??
    ((fn: () => void, ms: number) => {
      const t = setTimeout(fn, ms);
      (t as { unref?: () => void }).unref?.();
      return () => clearTimeout(t);
    });
  let timer: (() => void) | undefined;
  let timerAt = Infinity;
  let stopped = false;
  let retrying = false;
  function unwait(id: string) {
    if (st.retry) delete st.retry[id];
    if (st.retrySince) delete st.retrySince[id];
  }
  /** D1264: what has waited KEEP_MS is let go, and named. */
  const endOld = () => {
    const names: string[] = [];
    for (const id of Object.keys(st.retry ?? {})) {
      // One an older Ducter left has no date: its 30 days start now.
      const since = Date.parse(((st.retrySince ??= {})[id] ??= new Date(now()).toISOString()));
      if (now() - since < KEEP_MS) continue;
      unwait(id);
      names.push(d.media.get(id)?.name ?? "");
    }
    const said = names.filter(Boolean);
    if (!said.length) return;
    const before = st.ended && now() - Date.parse(st.ended.at) < ENDED_SAY_MS ? st.ended.names : [];
    st.ended = { names: [...new Set([...before, ...said])], at: new Date(now()).toISOString() };
    keep();
    d.changed();
  };
  /** The one line under the Settings row: what never went, what was refused, or what still waits. */
  const troubleNow = (): MemFileTrouble | undefined => {
    if (st.ended && now() - Date.parse(st.ended.at) < ENDED_SAY_MS) return { name: st.ended.names[0]!, why: "unreachable", at: st.ended.at, state: "ended", names: st.ended.names };
    if (st.trouble) return st.trouble;
    const ids = Object.keys(st.retry ?? {});
    if (!ids.length) return undefined;
    const names = ids.map((id) => d.media.get(id)?.name ?? "").filter(Boolean);
    return { name: names[0] ?? "", why: "unreachable", at: st.retrySince?.[ids[0]!] ?? new Date(now()).toISOString(), state: "waits", names };
  };
  /** One timer for every waiting file, at the soonest of their next tries. */
  const arm = (ms: number) => {
    if (stopped) return;
    const at = now() + ms;
    if (timer && timerAt <= at) return;
    timer?.();
    timerAt = at;
    timer = later(() => {
      timer = undefined;
      timerAt = Infinity;
      retryNow();
    }, ms);
  };
  /** Every file that waited for Mem, tried once more (the default still on). */
  function retryNow() {
    if (stopped || !st.retry || retrying) return;
    endOld();
    const ids = Object.keys(st.retry);
    if (!ids.length) return;
    if (!autoReady()) {
      // Turned off meanwhile: nothing waits any more. Mem not there: later.
      if (!d.autoOn() || !d.memory()) (delete st.retry, delete st.retrySince);
      else arm(RETRY_MS[0]);
      keep();
      return;
    }
    retrying = true;
    void (async () => {
      let missed = 0;
      for (const id of ids) {
        if (stopped || !autoReady()) break;
        if (inFlight.has(id) || st.retry?.[id] === undefined) continue;
        if (st.saved[id]) {
          unwait(id);
          continue;
        }
        const r = await autoSave(id, d.media.get(id)?.name ?? "");
        missed = !r.ok && r.why === "unreachable" ? missed + 1 : 0;
        if (missed >= MISSES) break;
      }
    })().finally(() => {
      retrying = false;
      const left = Object.values(st.retry ?? {});
      if (left.length && !timer) arm(RETRY_MS[Math.min(Math.max(1, ...left), RETRY_MS.length) - 1]!);
    });
  }
  if (st.retry && Object.keys(st.retry).length) arm(RETRY_MS[0]);
  const unsubscribe = d.log.subscribe((e: LogEvent) => {
    if (e.kind !== "report") return;
    const b = e.body as Bodies["report"];
    if (b.state !== "done" || !b.media?.length || !autoReady()) return;
    for (const m of b.media) {
      if (!memAutoKeeps(m) || !memKeeps(m) || st.saved[m.id]) continue;
      void autoSave(m.id, m.name ?? "");
    }
  });
  const off = () => {
    stopped = true;
    timer?.();
    timer = undefined;
    unsubscribe();
  };

  // D803 (D575 (c)): where future files go, for Settings › Memory. Read from the same facts a save
  // reads (read-only `context` and passive `bridge setup`), once a run; a label the save path didn't need
  // (Mem's personal_zone target) is read from the passive setup once more. Never a write.
  let placeFail: MemFileWhy | undefined;
  let placing: Promise<void> | undefined;
  let labels: SpaceSeen[] | "tried" | undefined;
  /** Mem's personal_zone target named without its label: read once from the passive setup. */
  const labelOwed = () => {
    const p = facts?.place;
    return typeof p === "object" && !("shared" in p) && !facts?.spaces?.some((x) => x.id === p.personal) && !labels;
  };
  // D918: on only by default, where files go shows once one is kept (calm until then).
  const inPlay = () => (d.autoOn() && !byDefault()) || Object.keys(st.saved).length > 0 || !!st.choice || !!st.asked;
  const readPlace = (): Promise<void> =>
    (placing ??= (async () => {
      const f = await readFacts();
      if ("fail" in f) {
        placeFail = whyOf(f.fail).why;
        return;
      }
      placeFail = undefined;
      if (labelOwed()) {
        labels = "tried";
        const r = await run(["bridge", "setup"], 20_000);
        const got = !("missing" in r) && r.code === 0 ? spacesFrom(r.out) : undefined;
        if (Array.isArray(got)) labels = got;
      }
    })()
      .catch((e) => console.warn("[mem-files] couldn't read where files go:", (e as Error)?.message ?? e))
      .finally(() => {
        placing = undefined;
        d.changed();
      }));
  const seen = (id: string) => facts?.spaces?.find((x) => x.id === id) ?? (Array.isArray(labels) ? labels.find((x) => x.id === id) : undefined);
  const placeNow = (): MemFilesPlace => {
    const bound = d.identity()?.space;
    if (bound) return { state: "here", label: bound, bound: true };
    if (d.memState() === "missing") return { state: "unread", why: "missing" };
    if (placeFail) return { state: "unread", why: placeFail };
    if (!facts) {
      void readPlace();
      return { state: "reading" };
    }
    if (labelOwed()) void readPlace();
    const p = facts.place;
    if (p === "off") return { state: "default" };
    if (p === "none") return { state: "none" };
    const mine = (id: string): MemFilesPlace => {
      const s = seen(id);
      return { state: "here", ...(s ? { label: s.label } : {}), readers: 1, mine: true };
    };
    if (!("shared" in p)) return mine(p.personal);
    const { shared, personal } = p;
    const choice = { label: shared.label, ...(shared.readers ? { readers: shared.readers } : {}), personal: !!personal };
    const pick = st.choice?.target === shared.id ? st.choice.pick : undefined;
    if (pick === "shared") return { state: "here", label: shared.label, ...(shared.readers ? { readers: shared.readers } : {}), choice: { ...choice, pick } };
    if (pick === "personal" && personal) return { ...mine(personal), choice: { ...choice, pick } };
    return { state: "ask", choice };
  };
  const place = () => (inPlay() ? placeNow() : undefined);
  const placeRead = async () => {
    if (!inPlay()) return undefined;
    if (!d.identity()?.space && d.memState() !== "missing" && (!facts || labelOwed()) && !placeFail) await readPlace();
    else if (placing) await placing;
    return placeNow();
  };
  const choose = async (pick?: MemFilePick): Promise<{ ok: boolean; place?: MemFilesPlace }> => {
    if (!pick) {
      // Read Mem's Spaces again (after a failure, or a change in Mem).
      facts = undefined;
      placeFail = undefined;
      labels = undefined;
      await readPlace();
      return { ok: true, place: placeNow() };
    }
    if (d.identity()?.space) return { ok: false, place: placeNow() };
    if (!facts) {
      placeFail = undefined;
      await readPlace();
    }
    const p = facts?.place;
    if (!p || typeof p !== "object" || !("shared" in p) || (pick === "personal" && !p.personal)) return { ok: false, place: placeNow() };
    st.choice = { target: p.shared.id, pick, at: new Date(now()).toISOString() };
    keep();
    d.changed();
    return { ok: true, place: placeNow() };
  };

  return {
    save,
    place,
    placeRead,
    choose,
    view: () => ({ ...st.saved }),
    trouble: troubleNow,
    stop: off,
  };
}
