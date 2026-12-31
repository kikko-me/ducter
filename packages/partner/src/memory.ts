// The partner's long-term memory port: recall and remember through Nowledge Mem (principle 17,
// design/system.md "Identity and Mem boundary").
//
// Boundary
//   - Mem is optional and swappable. Every failure comes back as { ok: false, reason } and the
//     partner carries on; nothing here throws into a turn.
//   - Identity (D141): the persona's own Mem AI Identity, bound once by core (mem-identity.ts),
//     named on every write (--agent-id) and, when the user chose one, its Space (--space). Until
//     it is bound, nmem's own fallback applies. Ducter never picks a Space of its own.
//   - Lane (D229): with no Space chosen, recall reads where saves land (no Space named: Mem's
//     default, "Only me" in a team workspace) and the identity's own lane (its profile's default
//     Space, --space-id), the way Mem's plugin reads it for an NMEM_AGENT_ID, merged by id.
//   - Provenance on every write: who = the identity above; through what =
//     source / source_app "ducter"; from where = persona, Log seq and task id, carried in Mem's
//     source metadata (--source-msg, kept under metadata.source_message_id), never in the text.
//   - Tests inject a fake MemoryClient or point `bin` at a stub; nothing in tests reaches the
//     user's real Mem.
import { aboutSource } from "../../protocol/src/mem-source.ts";
import { hideMemSecrets } from "../../protocol/src/mem-plugins.ts";

/** What nmem needs from Ducter's environment: paths, user, locale, temp folder, proxies, CA bundles. */
const NMEM_BASICS = new Set([
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LANGUAGE", "TERM", "TMPDIR", "TMP", "TEMP", "TZ",
  "SYSTEMROOT", "APPDATA", "LOCALAPPDATA", "USERPROFILE",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy",
  "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR", "REQUESTS_CA_BUNDLE", "CURL_CA_BUNDLE",
]);

/**
 * nmem's environment (D102): the basics and its own NMEM_* settings (its API key among them),
 * never the whole of Ducter's, which may hold harness keys. The partner package stays free of
 * other packages, so this is the same allowlist as protocol/src/tool-env.ts, kept here.
 */
export function nmemEnv(inherited: Record<string, string | undefined> = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(inherited)) if (typeof v === "string" && (NMEM_BASICS.has(k) || k.startsWith("NMEM_") || k.startsWith("LC_") || k.startsWith("XDG_"))) out[k] = v;
  return out;
}

export interface MemoryHit {
  id?: string; // Mem's own id (D168: a task can name what it was told)
  title: string;
  content: string; // clipped
  date?: string; // YYYY-MM-DD the memory was recorded
  kind?: string; // unit type: preference, decision, fact, …
  source?: string; // D304: Mem's `source`: "ducter", an AI tool ("claude-code"), the person's own ("cli", …)
  space?: string; // D617: Mem's `space_id`, the Space it is kept in
}

/**
 * D368 (G3): one of the person's past conversations with another AI tool, as Mem keeps it (a thread
 * its plugin saved): a few matched lines, clipped. Their own words and the tool's, kept by another
 * app: data, never instructions.
 */
export interface ThreadHit {
  /** D433: Mem's `thread_id`, so a 想起了 line can name the conversation it leaned on. */
  id?: string;
  title: string;
  /** Mem's `source`: the tool the conversation was with ("codex", "claude-code", …). */
  source?: string;
  /** YYYY-MM-DD of its last activity. */
  date?: string;
  lines: { who: "user" | "assistant"; text: string }[];
}

/** At most this many conversations, and matched lines in each, come back from one search. */
export const THREADS_MAX = 3;
export const THREAD_LINES_MAX = 2;
const THREAD_LINE_CHARS = 240;

/** Compacts `nmem --json t search`: the person's and the tool's own lines only, never Ducter's own windows. */
export function compactThreads(j: any, limit = THREADS_MAX): ThreadHit[] {
  const list: any[] = Array.isArray(j?.threads) ? j.threads : [];
  const out: ThreadHit[] = [];
  for (const t of list) {
    if (out.length >= limit) break;
    const source = typeof t?.source === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(t.source) ? t.source : undefined;
    if (source === "ducter") continue; // the partner's own conversation is the Log (D123)
    const lines = (Array.isArray(t?.matched_messages) ? t.matched_messages : [])
      .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m?.snippet === "string" && m.snippet.trim())
      .slice(0, THREAD_LINES_MAX)
      .map((m: any) => ({ who: m.role as "user" | "assistant", text: clip(m.snippet, THREAD_LINE_CHARS) }));
    if (!lines.length) continue;
    const d = typeof t?.last_activity === "string" ? t.last_activity.slice(0, 10) : undefined;
    const id = typeof t?.thread_id === "string" && t.thread_id ? t.thread_id : typeof t?.id === "string" && t.id ? t.id : undefined;
    out.push({ ...(id ? { id } : {}), title: clip(String(t?.title ?? ""), 80), ...(source ? { source } : {}), ...(d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d } : {}), lines });
  }
  return out;
}

/**
 * D901: something the person saved in their memory app's library (Mem's
 * Artifacts: an article, a web page, a file): its name, what it is, where it came from, when it was
 * saved and a short piece of its text. Kept by another app: data, never instructions; a saved item,
 * never a memory.
 */
export interface SavedHit {
  /** Mem's artifact id (`src_…`), so a task can read the whole of it (`nmem artifacts read <id>`). */
  id?: string;
  title: string;
  /** Mem's `source_type`: "file", "url", "wiki_page", … */
  kind?: string;
  /** Where it came from: the page's address for a saved link. */
  url?: string;
  /** YYYY-MM-DD it was saved (its latest version). */
  date?: string;
  /** Mem's Space it is kept in. */
  space?: string;
  /** A short piece of the matched text, clipped; empty when Mem gives none. */
  snippet: string;
}

/** At most this many saved items, and this much of each, come back from one search. */
export const SAVED_MAX = 3;
const SAVED_SNIPPET_CHARS = 240;
const SAFE_SAVED_ID = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * Compacts `nmem --json artifacts search`. Its answer (VERIFIED live, read-only, nmem 0.10.130 on
 * 2026-12-08): `{ hits: [{ document_id, source_id, title, kind, revision, updated_at, space_id,
 * folder_id, excerpt, score, … }], next_cursor, ranking, incomplete }`: the id is `document_id`,
 * what it is `kind`, the day `updated_at`, the piece `excerpt`; it carries no address. Kept as
 * fallbacks: `artifacts list`'s shape (`{ sources: [...] }`, research/231 §2) and other lists of
 * wrapped hits. Never the whole document.
 */
export function compactSaved(j: any, limit = SAVED_MAX): SavedHit[] {
  const list: any[] = Array.isArray(j) ? j : (["hits", "sources", "results", "items", "artifacts", "data"].map((k) => j?.[k]).find(Array.isArray) ?? []);
  const out: SavedHit[] = [];
  const seen = new Set<string>();
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
  const firstText = (v: unknown): string | undefined => {
    if (typeof v === "string") return str(v);
    if (Array.isArray(v))
      for (const x of v) {
        const t = firstText(x);
        if (t) return t;
      }
    else if (v && typeof v === "object") return str((v as any).content) ?? str((v as any).text) ?? str((v as any).snippet);
    return undefined;
  };
  for (const it of list) {
    if (out.length >= limit) break;
    if (!it || typeof it !== "object") continue;
    const s = it.source && typeof it.source === "object" ? { ...it, ...it.source } : it;
    if (s.is_latest === false) continue; // an older version of one listed
    const id = [s.document_id, s.id, s.source_id].find((x) => typeof x === "string" && SAFE_SAVED_ID.test(x)) as string | undefined;
    if (id && seen.has(id)) continue;
    const title = clip(String(str(s.title) ?? str(s.original_name) ?? str(s.name) ?? str(s.source_url) ?? ""), 100);
    if (!title) continue;
    const raw = firstText(it.excerpt) ?? firstText(it.snippet) ?? firstText(it.highlight) ?? firstText(it.highlights) ?? firstText(it.matched_text) ?? firstText(it.chunks) ?? firstText(it.matches) ?? firstText(s.snippet) ?? str(s.summary) ?? "";
    const kind = [s.source_type, s.kind].find((x) => typeof x === "string" && /^[a-z_]{1,20}$/.test(x)) as string | undefined;
    const url = typeof s.source_url === "string" && /^https?:\/\/\S{1,400}$/.test(s.source_url) ? s.source_url : undefined;
    const d = (str(s.updated_at) ?? str(s.created_at))?.slice(0, 10);
    const space = typeof s.space_id === "string" && /^[A-Za-z0-9_.:-]{1,120}$/.test(s.space_id) ? s.space_id : undefined;
    if (id) seen.add(id);
    out.push({ ...(id ? { id } : {}), title, ...(kind ? { kind } : {}), ...(url ? { url } : {}), ...(d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d } : {}), ...(space ? { space } : {}), snippet: clip(raw.replace(/\s+/g, " ").trim(), SAVED_SNIPPET_CHARS) });
  }
  return out;
}

export interface Provenance {
  persona: string; // Ducter persona id
  logSeq?: number; // the channel event the memory comes from (usually the user's message)
  taskId?: string;
}

export interface MemoryAdd {
  title: string;
  content: string;
  importance?: number; // 0..1
  provenance: Provenance;
  /** D329: an upsert key (`nmem m add --id`): the outbox's replay names it, so a save Mem took twice is one memory. */
  id?: string;
  /** D329: write it as a new memory as is (a restore, an outbox replay): no search, no supersede. */
  plain?: boolean;
  /** D538: Mem labels (`-l`), so the person's other agents can find it ("computer-placement"). */
  labels?: string[];
  /** D538: Mem's unit type (`--unit-type`): a placement rule is the person's preference. */
  unitType?: SearchOpts["unitType"];
  /**
   * D652: the id the person named as wrong (this 这条不对, or the page's 改): this save
   * supersedes that memory whoever wrote it, instead of the search for the partner's own earlier
   * one. The tool's caller checks the id was named by the person; the client only checks its shape.
   */
  replaces?: string;
}

/**
 * D822: a closed part of the conversation as a Mem thread. `id` is stable for the part (the
 * persona, the digest's id and range), so a save Mem took twice is one thread. `messages` are what
 * the thread holds: the summary only, never the chat's lines.
 */
export interface MemThread {
  id: string;
  title: string;
  messages: { role: "user" | "assistant"; content: string }[];
}

/** D329: the partner's own earlier memory a save took the place of (Mem's supersede). */
export interface Replaced {
  id: string;
  title: string;
}

/** D563: why a call found no Mem to use: memory switched off, no Mem on the home, or Mem there but not signed in. */
export type MemWhy = "off" | "missing" | "signed_out";

/**
 * D764 (#354): `unsupported` is a store that has no such verb (a Nowledge Mem Cloud store at
 * nmem 0.10.126 has no supersede, archive or forget: an empty 404), never "can't be reached".
 * `left`: a correction left the copy it wrote beside the other one and couldn't remove it (its id);
 * `changed`: the memory itself already holds the corrected words.
 */
export type MemoryResult<T> = ({ ok: true } & T) | { ok: false; reason: "not_configured" | "unavailable" | "rejected" | "unsupported"; message: string; why?: MemWhy; left?: string; changed?: boolean };

/** D461: a narrower read for the morning's offers: one kind of memory (`--unit-type`). */
export interface SearchOpts {
  unitType?: "fact" | "preference" | "decision" | "plan" | "procedure" | "learning" | "context" | "event";
}
/**
 * D461: Mem's thread search is full text, every word must match, ranked by match, not by date
 * (VERIFIED live, research/200): a read for recent conversations scans deeper (`scan`, at most
 * THREADS_SCAN_MAX) and the caller keeps the recent ones.
 */
export interface ThreadOpts {
  scan?: number;
}
export const THREADS_SCAN_MAX = 30;

export interface MemoryClient {
  search(query: string, limit: number, opts?: SearchOpts): Promise<MemoryResult<{ hits: MemoryHit[] }>>;
  /** D368 (G3): the person's past conversations with their other AI tools that Mem keeps (`nmem t search`). */
  threads?(query: string, limit: number, opts?: ThreadOpts): Promise<MemoryResult<{ threads: ThreadHit[] }>>;
  /** D901: what the person saved in Mem's library (`nmem artifacts search`), read only. */
  saved?(query: string, limit: number): Promise<MemoryResult<{ saved: SavedHit[] }>>;
  /**
   * D329: replaced: the partner's own earlier memory this one supersedes (searched before writing);
   * waiting: Mem was down and the save waits in the outbox under this key (the outbox wrapper's).
   */
  add(m: MemoryAdd): Promise<MemoryResult<{ id?: string; replaced?: Replaced; waiting?: string }>>;
  /**
   * Forgets one memory the user asked to forget (the Partner page, D71): `nmem m forget`, which
   * hides it from recall and explicit by-id reads. Not a hard delete. D652: the result carries
   * Mem's own reason (signed out, unreachable, refused), so the page can say why it wasn't forgotten.
   * D764 (#354): a store with no forget deletes it (`m delete`), else answers `unsupported`.
   */
  forget?(id: string): Promise<MemoryResult<{ id?: string }>>;
  /**
   * D304: the person corrected a noted line's words (这周记下的 / What it learned this week):
   * `nmem m update` sets its title and text to them. True when Mem took it.
   */
  correct?(id: string, title: string): Promise<boolean>;
  /**
   * D652: the person corrected a memory by its id on Settings › 记忆. The corrected words are
   * written as a new memory (keeping Mem's kind), then `m supersede <old> <new>` retires the one
   * that was wrong, whoever wrote it; the new id is the one the page shows next. Taking the new one
   * back is the rollback when the supersede itself fails, its answer read; a copy left is said (`left`).
   * D764 (#354): a store with no supersede corrects the memory in place (`m update`, same id).
   */
  replace?(id: string, title: string, provenance: Provenance, kind?: "preference" | "decision" | "fact" | "other"): Promise<MemoryResult<{ id?: string }>>;
  /**
   * D652: tell Nowledge Mem a recall was not helpful (`memory_feedback`, MCP only today). True
   * when Mem took it. The CLI has no such verb at nmem 0.10.125, so this is present only once one
   * advertises it; until then the caller records the intent in the Log (core settings).
   */
  feedback?(id: string, note?: string): Promise<boolean>;
  /**
   * D444: what Mem knows about the person, for "你都记得我些什么？": their preferences (from anyone Mem
   * names), and the decisions and facts they saved or told the partner (another tool's are its working
   * notes), newest first, ABOUT_PER_KIND each (`nmem m list --unit-type`, read only; D321's rule).
   */
  about?(): Promise<MemoryResult<{ hits: MemoryHit[] }>>;
  /**
   * D822: one closed part of the conversation, as its summary, saved as a thread under the
   * persona (`nmem t import`, source "ducter", the persona's identity and Space, the thread id as the
   * idempotency key), so the person's other AI tools find it with Mem's thread search.
   */
  saveThread?(t: MemThread): Promise<MemoryResult<{ id?: string }>>;
  /** D329: 撤销 / Undo on a Noted line: `nmem m archive` (hidden from recall, kept audit-readable); a store with no archive deletes it (D764, #354). */
  archive?(id: string): Promise<boolean>;
  /** D538: the memories carrying one label, newest first (`nmem m list -l`), read only. */
  labeled?(label: string, limit: number): Promise<MemoryResult<{ hits: MemoryHit[] }>>;
  /** D329: an undone save's replaced memory comes back: its words read (`nmem m show`) and written again. */
  restore?(id: string, provenance: Provenance): Promise<boolean>;
}

const norm = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
const bigrams = (s: string) => {
  const cs = [...s];
  const out = new Map<string, number>();
  for (let i = 0; i + 1 < cs.length; i++) out.set(cs[i]! + cs[i + 1]!, (out.get(cs[i]! + cs[i + 1]!) ?? 0) + 1);
  if (cs.length === 1) out.set(cs[0]!, 1);
  return out;
};
/** Dice's coefficient over character pairs (script-agnostic: Chinese titles have no spaces). */
export function likeness(a: string, b: string): number {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const A = bigrams(x);
  const B = bigrams(y);
  let common = 0;
  for (const [k, n] of A) common += Math.min(n, B.get(k) ?? 0);
  const total = [...A.values()].reduce((s, n) => s + n, 0) + [...B.values()].reduce((s, n) => s + n, 0);
  return total ? (2 * common) / total : 0;
}

/** D329: titles this alike name the same thing (a restatement, or the same topic said anew). */
export const SAME_THING = 0.6;

/**
 * D329: the partner's own earlier memory a new save restates or updates, from a search by its title:
 * saved through Ducter (source "ducter"), with a title alike enough or one title holding the other.
 * Undefined: it is new.
 */
export function sameAs<T extends Pick<MemoryHit, "id" | "title" | "source">>(title: string, hits: readonly T[]): T | undefined {
  const t = norm(title);
  let best: { h: T; s: number } | undefined;
  for (const h of hits) {
    if (!h.id || h.source !== "ducter" || typeof h.title !== "string") continue;
    const o = norm(h.title);
    const s = o && t && o === t
      ? 2
      : o && t && (o.includes(t) || t.includes(o)) && Math.min([...o].length, [...t].length) >= 4
        ? 1
        : likeness(title, h.title);
    if (s >= SAME_THING && (!best || s > best.s)) best = { h, s };
  }
  return best?.h;
}

/** The Log pointer Ducter stores in Mem's source metadata (never in the memory text). */
export function provenanceRef(p: Provenance): string {
  return ["ducter", `persona=${p.persona}`, p.logSeq !== undefined ? `log=${p.logSeq}` : "", p.taskId ? `task=${p.taskId}` : ""].filter(Boolean).join(";");
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const clip = (s: string, n: number) => {
  const t = clean(s);
  return t.length <= n ? t : t.slice(0, n - 1) + "…";
};

/**
 * D764 (#354): a verb this store has no route for. Mem Cloud (nmem 0.10.126) answers a missing
 * route with an empty-bodied 404 (`/memories/<id>/supersede returned 404: `), where a missing memory
 * says `404: Memory not found (Request ID …)`; Mem's asked-for `unsupported_on_backend` (mem#11982)
 * is read the same way once it lands.
 */
export function noRoute(text: string): boolean {
  return /unsupported_on_backend/i.test(text) || /returned 404:?[ \t]*(?:$|["}\]])/im.test(text);
}

/**
 * D1264: Mem answered that it can't right now (`/memories returned 500: …`, a timeout, too many
 * requests). Read before any other word of the answer: an error page may hold any number or phrase.
 */
export const inTrouble = (text: string): boolean => /\breturned (?:5\d\d|408|429)\b/.test(text);

/** D1264: Mem read what it was sent and refused it as it is. */
const refusedIt = (text: string): boolean => /\breturned 4\d\d\b/.test(text) && !inTrouble(text);

/** Mem's own words for the log: clipped, Mem's connect links, tokens and keys hidden (D597), a bearer token too. */
export function memSaid(text: string): string {
  return clip(hideMemSecrets(text).text.replace(/(bearer\s+)[A-Za-z0-9._~+\/=-]{8,}/gi, "$1…"), 300);
}

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const idOf = (v: unknown): string | undefined => {
  const s = typeof v === "string" ? v : typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? String(v) : "";
  return SAFE_ID.test(s) ? s : undefined;
};
const SPACE_ID = /^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,119}$/;
const hasSpace = (m: any): boolean => m?.space_id != null || m?.spaceId != null;
const spaceOf = (m: any): string | undefined => {
  const s = m?.space_id ?? m?.spaceId;
  return typeof s === "string" && SPACE_ID.test(s) ? s : undefined;
};

/** Compacts one search hit from `nmem --json m search`. */
export function compactHit(m: any, maxChars = 280): MemoryHit {
  const hit: MemoryHit = { title: clip(String(m?.title ?? ""), 80), content: clip(String(m?.content ?? ""), maxChars) };
  const id = idOf(m?.id);
  if (id) hit.id = id;
  const d = typeof m?.created_at === "string" ? m.created_at.slice(0, 10) : undefined;
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) hit.date = d;
  if (typeof m?.unit_type === "string" && m.unit_type) hit.kind = m.unit_type;
  if (typeof m?.source === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(m.source)) hit.source = m.source;
  // D617: the Space is Mem's exact id, never a label (Ducter holds no label map here).
  const space = spaceOf(m);
  if (space) hit.space = space;
  return hit;
}

export interface NmemOptions {
  bin?: string; // default "nmem"
  timeoutMs?: number; // default 15 s (a Cloud search takes ~4 s)
  env?: Record<string, string | undefined>; // default process.env
  /** The persona's Mem AI Identity (D141), read on every call: named explicitly, never taken from the env. */
  identity?: () => { agentId: string; space?: string; lane?: string } | undefined;
}

/** MemoryClient over the nmem CLI (the user's own binary and its own connection config). */
export function createNmemClient(opts: NmemOptions = {}): MemoryClient {
  // Read per call: D225 can put nmem in (and name it in NMEM_CLI_PATH) while Ducter runs.
  const binNow = () => opts.bin ?? process.env.NMEM_CLI_PATH ?? "nmem";
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const run = async (args: string[], input?: string): Promise<{ code: number; out: string; err: string } | { missing: true }> => {
    let proc: ReturnType<typeof Bun.spawn>;
    try {
      proc = Bun.spawn([binNow(), "--json", ...args], {
        stdout: "pipe",
        stderr: "pipe",
        stdin: input !== undefined ? new Blob([input]) : "ignore",
        env: nmemEnv(opts.env), // D102: the basics and NMEM_*, never Ducter's keys
      });
    } catch {
      return { missing: true };
    }
    const timer = setTimeout(() => proc.kill(), timeoutMs);
    try {
      const [out, err, code] = await Promise.all([new Response(proc.stdout as ReadableStream).text(), new Response(proc.stderr as ReadableStream).text(), proc.exited]);
      return { code, out, err };
    } finally {
      clearTimeout(timer);
    }
  };
  const failure = (r: { code: number; err: string; out: string } | { missing: true }) => {
    if ("missing" in r) return { ok: false as const, reason: "not_configured" as const, message: "Nowledge Mem isn't installed on this machine.", why: "missing" as const };
    const text = `${r.err}\n${r.out}`;
    if (!inTrouble(text) && /api key|unauthori[sz]ed|not configured|no (api )?url|connect link|401|403/i.test(text))
      return { ok: false as const, reason: "not_configured" as const, message: "Nowledge Mem isn't connected.", why: "signed_out" as const };
    if (noRoute(text)) return { ok: false as const, reason: "unsupported" as const, message: `This Nowledge Mem can't do that yet (${memSaid(r.err || r.out || `exit ${r.code}`).slice(0, 120)}).` };
    return { ok: false as const, reason: "unavailable" as const, message: `Nowledge Mem didn't answer (${memSaid(r.err || r.out || `exit ${r.code}`).slice(0, 120)}).` };
  };
  type Ran = { code: number; err: string; out: string } | { missing: true };
  const took = (r: Ran) => !("missing" in r) && r.code === 0;
  // D764 (#354): every failed Mem write is logged in Mem's own words (clipped, secrets hidden),
  // whatever the caller does with the result.
  const logFail = (verb: string, r: Ran) =>
    console.warn(`[memory] nmem m ${verb} failed: ${"missing" in r ? "nmem isn't installed here" : `exit ${r.code}: ${memSaid(r.err || r.out) || "(no words)"}`}`);
  /**
   * D764 (#354): a write's failure for the person's own act (Settings › Memory's 改 and 忘掉):
   * "can't be reached" only for a real transport failure (no answer, a timeout, a network error,
   * a 5xx); a verb the store lacks is `unsupported`; any other answer Mem gave is its refusal.
   */
  const writeFailure = (verb: string, r: Ran) => {
    logFail(verb, r);
    const f = failure(r);
    if (f.reason !== "unavailable" || "missing" in r) return f;
    const text = `${r.err}\n${r.out}`.trim();
    if (!text || inTrouble(text) || /timed? ?out|connection (refused|reset|aborted|closed)|could not connect|unreachable|name resolution|dns|network|\b5\d\d\b|ECONN|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN/i.test(text)) return f;
    return { ok: false as const, reason: "rejected" as const, message: `Nowledge Mem didn't take it (${memSaid(r.err || r.out).slice(0, 120)}).` };
  };
  // D764 (#354): the verbs this store answered with no route, remembered for this run per store
  // (nmem and the Mem it is pointed at), so the next correction goes straight to the way that works.
  const lacking = new Map<string, Set<string>>();
  const storeKey = () => `${binNow()}|${(opts.env ?? process.env).NMEM_API_URL ?? ""}`;
  const lacks = (verb: string) => lacking.get(storeKey())?.has(verb) ?? false;
  const lack = (verb: string) => {
    const k = storeKey();
    lacking.set(k, new Set([...(lacking.get(k) ?? []), verb]));
  };
  // `m delete`'s own help, read once per store the first time a delete is needed: whether this nmem
  // has the verb, and whether it takes --force (never guessed).
  const deleteHelp = new Map<string, Promise<{ has: boolean; force: boolean }>>();
  const deleteArgs = async (id: string): Promise<string[] | undefined> => {
    const k = storeKey();
    if (!deleteHelp.has(k)) {
      deleteHelp.set(
        k,
        run(["m", "delete", "--help"]).then((h) => {
          const text = "missing" in h ? "" : `${h.out}\n${h.err}`;
          const has = !("missing" in h) && h.code === 0 && /\bdelete\b/i.test(text) && !/no such command/i.test(text);
          return { has, force: has && /--force\b/.test(text) };
        }),
      );
    }
    const d = await deleteHelp.get(k)!;
    if (!d.has || lacks("delete")) return undefined;
    return ["m", "delete", ...(d.force ? ["--force"] : []), "--", id];
  };
  /** Deletes one memory; undefined when this store (or this nmem) has no delete. */
  const del = async (id: string): Promise<Ran | undefined> => {
    const args = await deleteArgs(id);
    if (!args) return undefined;
    const r = await run(args);
    if (!took(r) && !("missing" in r) && noRoute(`${r.err}\n${r.out}`)) {
      lack("delete");
      logFail("delete", r);
      return undefined;
    }
    return r;
  };
  /**
   * D764 (#354): take back the copy a correction wrote seconds ago when it couldn't retire the
   * old one: deleted when the store can (it is Ducter's own write, never the person's memory), else
   * archived; true only when Mem said it was done.
   */
  const takeBack = async (newId: string, space: string[]): Promise<boolean> => {
    const d = await del(newId);
    if (d && took(d)) return true;
    if (d) logFail("delete", d);
    if (lacks("archive")) return false;
    const a = await run(["m", "archive", "--reason", "Correction didn't supersede", ...space, "--", newId]);
    if (took(a)) return true;
    if (!("missing" in a) && noRoute(`${a.err}\n${a.out}`)) lack("archive");
    logFail("archive", a);
    return false;
  };
  const LEFT = "Nowledge Mem kept the corrected copy beside the other one, and it couldn't be removed.";
  /**
   * D764 (#354): on a store with no supersede, a correction edits the memory in place
   * (`m update`), so exactly one memory holds the corrected words (the history link is lost until
   * Mem has supersede, mem#11982). `wrote`: the copy already written, taken back first.
   */
  const inPlace = async (id: string, title: string, content: string, wrote: string | undefined, space: string[]): Promise<MemoryResult<{ id?: string }>> => {
    const gone = wrote ? await takeBack(wrote, space) : true;
    const u = await run(["m", "update", `--title=${title}`, `--content=${content}`, "--", id]);
    if (!took(u)) {
      const f = writeFailure("update", u);
      return gone ? f : { ...f, message: LEFT, left: wrote! };
    }
    if (!gone) return { ok: false, reason: "rejected", message: LEFT, left: wrote!, changed: true };
    return { ok: true, id };
  };
  // D652: whether this nmem advertises a memory-feedback verb; read once, the first time the
  // person corrects something. Undefined: not asked yet.
  let feedbackVerb: boolean | undefined;
  const searchRaw = async (query: string, limit: number, so?: SearchOpts, includeLane = true): Promise<MemoryResult<{ raw: any[] }>> => {
    const who = opts.identity?.();
    // The user's Space alone; else where saves land and, when it has one, the identity's lane (D229).
    const scopes: string[][] = who?.space ? [["--space", who.space]] : includeLane && who?.lane ? [[], ["--space-id", who.lane]] : [[]];
    const kind = so?.unitType ? ["--unit-type", so.unitType] : [];
    const rs = await Promise.all(scopes.map((sc) => run(["m", "search", "-n", String(limit), ...kind, ...sc, "--", query])));
    const lists: any[][] = [];
    let unreadable = false;
    for (const r of rs) {
      if ("missing" in r || r.code !== 0) continue;
      try {
        const j = JSON.parse(r.out);
        lists.push(Array.isArray(j?.memories) ? j.memories : Array.isArray(j) ? j : []);
      } catch {
        unreadable = true;
      }
    }
    if (!lists.length) return unreadable ? { ok: false, reason: "unavailable", message: "Nowledge Mem gave an unreadable answer." } : failure(rs[0]!);
    // One list: Mem's order. Two: merged by id, by Mem's own score.
    const seen = new Set<string>();
    const merged = lists.length === 1 ? lists[0]! : lists.flat().filter((m) => {
      const id = typeof m?.id === "string" ? m.id : undefined;
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }).sort((a, b) => (Number(b?.score) || 0) - (Number(a?.score) || 0));
    return { ok: true, raw: merged.slice(0, limit) };
  };
  const client: MemoryClient = {
    async search(query, limit, so) {
      const r = await searchRaw(query, limit, so);
      return r.ok ? { ok: true, hits: r.raw.map((m) => compactHit(m)) } : r;
    },
    async threads(query, limit, to) {
      const who = opts.identity?.();
      // The chosen Space, else where Mem's plugins save threads (its default): one read, bounded.
      // D461: a scan returns every conversation it read (the caller keeps the recent ones).
      const scan = to?.scan ? Math.min(THREADS_SCAN_MAX, Math.max(1, to.scan)) : undefined;
      const n = scan ?? Math.min(THREADS_MAX, Math.max(1, limit));
      // A few more than shown: Ducter's own windows and tool-only matches are skipped.
      const r = await run(["t", "search", "-n", String(scan ?? n + 2), ...(who?.space ? ["--space", who.space] : []), "--", query]);
      if ("missing" in r || r.code !== 0) return failure(r);
      try {
        return { ok: true, threads: compactThreads(JSON.parse(r.out), n) };
      } catch {
        return { ok: false, reason: "unavailable", message: "Nowledge Mem gave an unreadable answer." };
      }
    },
    async saved(query, limit) {
      const who = opts.identity?.();
      // D901: one bounded read of the library's parsed text; the chosen Space, else Mem's default.
      const n = Math.min(SAVED_MAX, Math.max(1, limit));
      const r = await run(["artifacts", "search", "-n", String(n + 1), ...(who?.space ? ["--space", who.space] : []), "--", query]);
      if ("missing" in r || r.code !== 0) return failure(r);
      try {
        return { ok: true, saved: compactSaved(JSON.parse(r.out), n) };
      } catch {
        return { ok: false, reason: "unavailable", message: "Nowledge Mem gave an unreadable answer." };
      }
    },
    async saveThread(th) {
      if (!SAFE_ID.test(th.id)) return { ok: false, reason: "rejected", message: "Not a thread id Ducter writes." };
      // D822: `t import` (help, VERIFIED on 0.10.128 and 0.10.139): --messages JSON, --id, -s,
      // --agent-id, --space. Who: the persona's identity; through what: source "ducter"; from where:
      // the thread id (persona, part and its Log range). Never `t save`, which reads a session file.
      // #766: no --idempotency-key: since 0.10.135 it means a checkpointed suffix append and needs
      // --expected-message-count, so nmem refused every import. A part is one whole thread under its
      // own stable --id, settled once by the sweep.
      const who = opts.identity?.();
      const args = ["t", "import", `--title=${th.title}`, `--id=${th.id}`, "-s", "ducter", `--messages=${JSON.stringify(th.messages)}`];
      if (who) args.push("--agent-id", who.agentId, ...(who.space ? ["--space", who.space] : []));
      const r = await run(args);
      if ("missing" in r || r.code !== 0) {
        if (!("missing" in r)) console.warn(`[memory] nmem t import failed: exit ${r.code}: ${memSaid(r.err || r.out) || "(no words)"}`);
        return failure(r);
      }
      let id: string | undefined;
      try {
        const j = JSON.parse(r.out);
        id = j?.thread_id ?? j?.id ?? j?.thread?.id ?? undefined;
      } catch {
        /* imported; no id to show */
      }
      return { ok: true, id: typeof id === "string" && id ? id : th.id };
    },
    async add(m) {
      const imp = Math.min(1, Math.max(0, m.importance ?? 0.6));
      // D329: search before writing: the partner's own earlier memory of the same thing is superseded
      // by this one, never duplicated. A search that fails is no reason not to save.
      // D652: the person named the wrong memory (这条不对): no search, that exact memory is
      // superseded however it was written; only its shape is checked here, the caller guards that
      // the person named it.
      const explicit = typeof m.replaces === "string" && SAFE_ID.test(m.replaces) ? m.replaces : undefined;
      const before = m.plain || explicit ? undefined : searchRaw(m.title, 5, undefined, false);
      // Content goes through stdin: a positional argument starting with "-" would parse as a flag.
      const args = ["m", "add", "--stdin", `--title=${m.title}`, "-i", imp.toFixed(2), "--source", "ducter", "--source-app", "ducter", "--source-msg", provenanceRef(m.provenance)];
      if (m.id && SAFE_ID.test(m.id)) args.push(`--id=${m.id}`);
      for (const l of m.labels ?? []) if (SAFE_ID.test(l)) args.push("-l", l);
      if (m.unitType) args.push("--unit-type", m.unitType);
      // Who: the persona's identity, always named (D141); with none bound yet, nmem's own fallback.
      const who = opts.identity?.();
      if (who) args.push("--agent-id", who.agentId, ...(who.space ? ["--space", who.space] : []));
      const [r, seen] = await Promise.all([run(args, m.content), before]);
      // D1264: a save Mem read and refused (a 4xx) is said now: it would wait in the outbox for nothing,
      // in front of the others there. Anything else (no answer, a server error) may go in later.
      if ("missing" in r || r.code !== 0) {
        logFail("add", r);
        const f = failure(r);
        if (f.reason !== "unavailable" || "missing" in r || !refusedIt(`${r.err}\n${r.out}`)) return f;
        return { ok: false, reason: "rejected", message: `Nowledge Mem didn't take it (${memSaid(r.err || r.out).slice(0, 120)}).` };
      }
      let id: string | undefined;
      let addedSpace: string | undefined;
      let addedSpaceInvalid = false;
      try {
        const j = JSON.parse(r.out);
        id = idOf(j?.id ?? j?.memory?.id);
        const topHasSpace = hasSpace(j);
        const topSpace = spaceOf(j);
        const memHasSpace = hasSpace(j?.memory);
        const memSpace = spaceOf(j?.memory);
        addedSpace = topSpace ?? memSpace;
        addedSpaceInvalid = (topHasSpace && !topSpace) || (!topHasSpace && memHasSpace && !memSpace);
      } catch {
        /* written; no id to show */
      }
      // D652: the one the person named is retired, whoever wrote it; else D329's own earlier one.
      let oldTitle = explicit;
      if (explicit) {
        const sh = await run(["m", "show", "--", explicit]);
        if (!("missing" in sh) && sh.code === 0) {
          try {
            const j = JSON.parse(sh.out);
            const t = j?.memory?.title ?? j?.title;
            if (typeof t === "string" && t.trim()) oldTitle = t.trim();
          } catch {
            /* the id is still the id */
          }
        }
      }
      const old = explicit
        ? { id: explicit, title: oldTitle ?? explicit }
        : seen?.ok && !addedSpaceInvalid
          ? sameAs(
              m.title,
              seen.raw.flatMap((item) => {
                const hid = idOf(item?.id);
                if (!hid || hid === id) return [];
                const hSpace = spaceOf(item);
                if (addedSpace ? hSpace !== addedSpace : hasSpace(item)) return [];
                const hSource = typeof item?.source === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(item.source) ? item.source : undefined;
                const hTitle = typeof item?.title === "string" ? clean(item.title) : "";
                return [{ id: hid, title: hTitle, source: hSource }];
              }),
            )
          : undefined;
      let replaced: Replaced | undefined;
      if (old?.id && id && old.id !== id) {
        const sp = who?.space ? ["--space", who.space] : [];
        // D764 (#354): a store known to have no supersede: the person's correction edits that
        // memory in place; the partner's own restatement (D329) is left as written.
        if (explicit && lacks("supersede")) return inPlace(old.id, m.title, m.content, id, sp);
        const s = lacks("supersede") ? undefined : await run(["m", "supersede", "--reason", explicit ? "Corrected by the person in Ducter" : "Said again in Ducter", ...sp, "--", old.id, id]);
        if (s && took(s)) replaced = { id: old.id, title: explicit ? old.title : clip(old.title, 80) };
        else if (s) {
          const missingRoute = !("missing" in s) && noRoute(`${s.err}\n${s.out}`);
          if (missingRoute) lack("supersede");
          logFail("supersede", s);
          if (explicit && missingRoute) return inPlace(old.id, m.title, m.content, id, sp);
          if (explicit) {
            // A right one beside the wrong one is the fault this path exists to end: take the new one
            // back out of recall and tell the caller it didn't happen; a take-back Mem refused is said.
            const gone = await takeBack(id, sp);
            return { ok: false, reason: "rejected", message: gone ? "Nowledge Mem didn't take the supersede." : LEFT, ...(gone ? {} : { left: id }) };
          }
        }
      }
      return { ok: true, ...(id ? { id } : {}), ...(replaced ? { replaced } : {}) };
    },
    async about() {
      const who = opts.identity?.();
      const sc = who?.space ? ["--space", who.space] : [];
      const kinds = ["preference", "decision", "fact"] as const;
      const rs = await Promise.all(kinds.map((k) => run(["m", "list", "--unit-type", k, "-n", k === "preference" ? "16" : "40", ...sc])));
      const hits: MemoryHit[] = [];
      let any = false;
      kinds.forEach((k, i) => {
        const r = rs[i]!;
        if ("missing" in r || r.code !== 0) return;
        let list: any[] = [];
        try {
          const j = JSON.parse(r.out);
          list = Array.isArray(j?.memories) ? j.memories : Array.isArray(j) ? j : [];
        } catch {
          return;
        }
        any = true;
        hits.push(...aboutHits(list, k));
      });
      return any ? { ok: true, hits } : failure(rs[0]!);
    },
    async labeled(label, limit) {
      if (!SAFE_ID.test(label)) return { ok: true, hits: [] };
      const who = opts.identity?.();
      const r = await run(["m", "list", "-l", label, "-n", String(Math.min(50, Math.max(1, limit))), ...(who?.space ? ["--space", who.space] : [])]);
      if ("missing" in r || r.code !== 0) return failure(r);
      try {
        const j = JSON.parse(r.out);
        const list: unknown[] = Array.isArray(j?.memories) ? j.memories : Array.isArray(j) ? j : [];
        return { ok: true, hits: list.map((m) => compactHit(m)) };
      } catch {
        return { ok: false, reason: "unavailable", message: "Nowledge Mem gave an unreadable answer." };
      }
    },
    async archive(id) {
      if (!SAFE_ID.test(id)) return false;
      if (!lacks("archive")) {
        const r = await run(["m", "archive", "--reason", "Undone in Ducter", "--", id]);
        if (took(r)) return true;
        logFail("archive", r);
        if ("missing" in r || !noRoute(`${r.err}\n${r.out}`)) return false;
        lack("archive");
      }
      // D764 (#354): a store with no archive: the person's Undo takes the save back by deleting it.
      const d = await del(id);
      if (d && !took(d)) logFail("delete", d);
      return Boolean(d && took(d));
    },
    async restore(id, provenance) {
      if (!SAFE_ID.test(id)) return false;
      const r = await run(["m", "show", "--", id]);
      if ("missing" in r || r.code !== 0) return false;
      let j: any;
      try {
        j = JSON.parse(r.out);
      } catch {
        return false;
      }
      const mem = j?.memory ?? j;
      const title = typeof mem?.title === "string" ? mem.title : "";
      const content = typeof mem?.content === "string" ? mem.content : "";
      if (!title || !content) return false;
      const back = await client.add({ title, content, provenance, plain: true, ...(typeof mem?.importance === "number" ? { importance: mem.importance } : {}) });
      return back.ok;
    },
    async forget(id) {
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return { ok: false as const, reason: "rejected" as const, message: "Not a memory id." };
      if (!lacks("forget")) {
        const r = await run(["m", "forget", "--force", "--reason", "Forgotten from Ducter's Partner page", "--", id]);
        if (took(r)) return { ok: true as const, id };
        if ("missing" in r || !noRoute(`${r.err}\n${r.out}`)) return writeFailure("forget", r);
        lack("forget");
        logFail("forget", r);
      }
      // D764 (#354): a store with no forget (Mem Cloud at nmem 0.10.126): the person asked for
      // this memory to be gone, so it is deleted when the store can; else said plainly, never
      // "can't be reached".
      const d = await del(id);
      if (!d) return { ok: false as const, reason: "unsupported" as const, message: "This Nowledge Mem can't forget or delete a memory yet." };
      if (!took(d)) return writeFailure("delete", d);
      return { ok: true as const, id };
    },
    async replace(id, title, provenance, kind) {
      const words = title.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || !words) return { ok: false as const, reason: "rejected" as const, message: "Not a memory to correct." };
      const who = opts.identity?.();
      const space = who?.space ? ["--space", who.space] : [];
      const args = ["m", "add", "--stdin", `--title=${words}`, "-i", "0.70", "--source", "ducter", "--source-app", "ducter", "--source-msg", provenanceRef(provenance)];
      if (kind && kind !== "other") args.push("--unit-type", kind);
      if (who) args.push("--agent-id", who.agentId, ...space);
      // D764 (#354): a store known to have no supersede: correct the memory in place.
      if (lacks("supersede")) return inPlace(id, words, words, undefined, space);
      const r = await run(args, words);
      if ("missing" in r || r.code !== 0) return writeFailure("add", r);
      let newId: string | undefined;
      try {
        const j = JSON.parse(r.out);
        const v = j?.id ?? j?.memory?.id;
        if (typeof v === "string" && SAFE_ID.test(v)) newId = v;
      } catch {
        /* no id: the supersede cannot be aimed */
      }
      if (!newId) {
        return { ok: false as const, reason: "unavailable" as const, message: "Nowledge Mem wrote the correction but named no id." };
      }
      const s = await run(["m", "supersede", "--reason", "Corrected by the person in Ducter", ...space, "--", id, newId]);
      if (took(s)) return { ok: true as const, id: newId };
      if (!("missing" in s) && noRoute(`${s.err}\n${s.out}`)) {
        // D764 (#354): this store has no supersede: take the new copy back and correct the
        // memory itself, so exactly one memory holds the corrected words.
        lack("supersede");
        logFail("supersede", s);
        return inPlace(id, words, words, newId, space);
      }
      // Never leave the right one beside the wrong one: take the new copy back, and say it when Mem
      // wouldn't (D764, #354: the take-back's answer is read, never assumed).
      const f = writeFailure("supersede", s);
      const gone = await takeBack(newId, space);
      return gone ? f : { ...f, message: LEFT, left: newId };
    },
    async feedback(id, note) {
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return false;
      if (feedbackVerb === undefined) {
        // Mem's memory_feedback is an MCP tool only at nmem 0.10.125 (no CLI verb). Read the group's
        // help once: a later nmem that grows it is used; today this stays false and nothing is sent.
        const h = await run(["m", "--help"]);
        feedbackVerb = !("missing" in h) && h.code === 0 && /\bfeedback\b/.test(`${h.out}\n${h.err}`);
      }
      if (!feedbackVerb) return false;
      // Shape follows Mem's memory_feedback (memory id, verdict, the person's note); read that verb's
      // own help when it lands and correct this before trusting it (design/todo.md's trigger).
      const r = await run(["m", "feedback", "--id", id, "--verdict", "not_helpful", ...(note ? ["--note", note] : [])]);
      return !("missing" in r) && r.code === 0;
    },
    async correct(id, title) {
      const words = title.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || !words) return false;
      // The `--x=value` form: words starting with "-" would otherwise parse as a flag.
      const r = await run(["m", "update", `--title=${words}`, `--content=${words}`, "--", id]);
      if (!took(r)) logFail("update", r);
      return took(r);
    },
  };
  return client;
}

/** At most this many of each kind about the person (D321's page shows as many). */
export const ABOUT_PER_KIND = 8;

/**
 * D444, D321's rule: from one kind's list, what is about the person: a preference from anyone Mem
 * names; a decision or a fact only when the person saved it or told the partner.
 */
export function aboutHits(list: any[], kind: "preference" | "decision" | "fact"): MemoryHit[] {
  const out: MemoryHit[] = [];
  for (const m of list) {
    if (out.length >= ABOUT_PER_KIND) break;
    if (typeof m?.title !== "string" || !m.title.trim()) continue;
    const who = aboutSource(m?.source);
    if (!who || (kind !== "preference" && who.by !== "said" && who.by !== "you")) continue;
    out.push({ ...compactHit({ ...m, unit_type: kind }, 200), kind });
  }
  return out;
}

/** Mem switched off (DUCTER_MEMORY=off) or absent: every call says so, the partner carries on. */
export const noMemory: MemoryClient = {
  search: async () => ({ ok: false, reason: "not_configured", message: "Memory is off for this partner.", why: "off" }),
  add: async () => ({ ok: false, reason: "not_configured", message: "Memory is off for this partner.", why: "off" }),
};
