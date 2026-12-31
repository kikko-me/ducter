// D1270: GitHub lets one account ask about 5,000 things an hour. hel, 2026-12-29 to 31: Ducter's own looks
// used most of it, and in 18 of 54 hours, for about 26 minutes each, no wait could come true and no merge was seen.
// Every look at GitHub through work.check passes here:
//
//   - an answer is asked for with the mark of the one before it (`If-None-Match`): "nothing new" costs nothing;
//   - whoever asks the same thing a moment later shares that answer, on the same account only, and never a refusal;
//   - what is left is read from the answers themselves. Near the end the looks nobody waits for by hand rest, so the
//     tasks' own `gh` still works; when GitHub refuses, that is no answer, and it is looked at again when GitHub says.
//
// `fresh` is a look a person asked for, or one right before an act: it never uses a kept answer and never rests.
import type { CheckSpec } from "@ducter/protocol";
import type { CheckResult } from "@ducter/protocol/src/checks-run.ts";
import { CHECK_READ_MAX, evaluate } from "@ducter/protocol/src/checks.ts";
import { outwardOf, shellWords } from "@ducter/protocol/src/outward.ts";
import type { Clock } from "./clock.ts";

/** How long an answer is shared as it is: one round of looks, shorter than the time between two. */
export const SHARE_MS = 45_000;
/** Left for the tasks' own gh, and for what a person does: background looks rest below this. */
export const LEFT_FOR_OTHERS = 500;
/** GitHub refused and didn't say until when (its advice for that: a minute at least, then longer each time). */
const UNSAID_MS = [60_000, 5 * 60_000, 10 * 60_000, 20 * 60_000];
const WHO_MS = 5 * 60_000;
const KEEP_MAX = 600;
const KEEP_BYTES = 8 * 1024 * 1024;
const KEEP_ONE = 512 * 1024;
const OUTPUT = 4096;

type Kind = "core" | "graphql" | "search";
interface Kept { etag?: string; body: string; at: number; repo: string }
interface Left { remaining?: number; limit?: number; reset?: number; until?: number; unsaid: number }
export type Look = (spec: CheckSpec, outputMax?: number) => Promise<CheckResult>;

interface Answer { status: number; head: Map<string, string>; body: string }

/** `gh api -i`: the status line and headers, a blank line, the body. Undefined: no such answer (gh itself failed, a test's fake). */
export function answerOf(out: string): Answer | undefined {
  const text = out.replace(/\r\n/g, "\n");
  const status = Number(/^HTTP\/[\d.]+ (\d{3})/.exec(text)?.[1] ?? 0);
  if (!status) return undefined;
  const cut = text.indexOf("\n\n");
  const head = new Map<string, string>();
  for (const l of (cut < 0 ? text : text.slice(0, cut)).split("\n").slice(1)) {
    const i = l.indexOf(":");
    if (i > 0) head.set(l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim());
  }
  return { status, head, body: cut < 0 ? "" : text.slice(cut + 2) };
}

/** The plain read `gh api <path> [--jq <filter>]` (a GET written out is one too); anything else goes as it was written. */
export function plainRead(argv: string[]): { path: string; repo: string; kind: Kind } | undefined {
  if (argv[0] !== "gh" || argv[1] !== "api") return undefined;
  let path: string | undefined;
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--jq" || a === "-q") i++;
    else if ((a === "-X" || a === "--method") && argv[i + 1]?.toUpperCase() === "GET") i++;
    else if (a.startsWith("-") || path) return undefined;
    else path = a.replace(/^\//, "");
  }
  if (!path) return undefined;
  const repo = /^repos\/([^/]+\/[^/?]+)/.exec(path)?.[1]?.toLowerCase();
  return repo ? { path, repo, kind: "core" } : undefined;
}

const kindOf = (argv: string[]): Kind => (argv[1] === "api" ? (/^\/?search\//.test(argv[2] ?? "") ? "search" : /^\/?graphql/.test(argv[2] ?? "") ? "graphql" : "core") : argv[1] === "run" || argv[1] === "workflow" ? "core" : "graphql");

/** gh's own refusal lines, never a word inside what it read (a check may be named "rate limit"). */
const REFUSED = /^(?:gh|GraphQL|HTTP (?:403|429)|error|failed to [^\n]{0,80}?): [^\n]*\brate limit\b|"message":\s*"[^"]*\brate limit\b/im;

/** The account `gh auth status` says is used: "github.com account lin" (older: "as lin"). */
export function accountOf(text: string): string | undefined {
  const blocks = text.split(/(?=Logged in to )/).filter((b) => b.startsWith("Logged in to "));
  const used = blocks.find((b) => /Active account:\s*true/i.test(b)) ?? (blocks.length === 1 ? blocks[0] : undefined);
  const m = used && /^Logged in to (\S+) (?:account|as) (\S+)/.exec(used);
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : undefined;
}

/** What a task's own finished command did on GitHub, by its grammar: the repositories it names, and the PRs or issues. */
export function doneOnGitHub(cmd: string, output = ""): { repos: string[]; refs: string[] } | undefined {
  const acts = outwardOf(cmd, output).filter((a) => /^(push|pr_|issue_|branch_|release_|api_)/.test(a.kind));
  if (!acts.length) return undefined;
  const repos = new Set<string>();
  for (const w of shellWords(cmd)) {
    for (let i = 0; i < w.length; i++) {
      const named = w[i] === "-R" || w[i] === "--repo" ? w[i + 1] : (/^--repo=(.+)$/.exec(w[i]!)?.[1] ?? /^\/?repos\/([^/]+\/[^/]+)/.exec(w[i]!)?.[1] ?? /^https:\/\/github\.com\/([^/]+\/[^/]+)/.exec(w[i]!)?.[1]);
      if (named && /^[\w.-]+\/[\w.-]+$/.test(named)) repos.add(named);
    }
  }
  return { repos: [...repos], refs: [...repos].flatMap((r) => acts.flatMap((a) => (a.n ? [`${r}#${a.n}`] : []))) };
}

export interface GitHubLooks {
  /** One look on one computer. `run` runs it there as it is. */
  look(device: string, spec: CheckSpec, run: Look, o?: { fresh?: boolean; outputMax?: number }): Promise<CheckResult>;
  /** Something was just done to this repository from here (a push, a merge, a review, a comment): what was read before is forgotten. */
  changed(repo: string): void;
}

export function createGitHubLooks(o: { clock: Clock }): GitHubLooks {
  const { clock } = o;
  const kept = new Map<string, Kept>(); // the longest unused first
  let bytes = 0;
  const under = new Map<string, Promise<CheckResult>>();
  const left = new Map<string, Left>();
  const who = new Map<string, { at: number; id?: string }>();
  const times = new Map<string, number>(); // how often each repository was changed from here

  const forget = (key: string) => {
    const k = kept.get(key);
    if (k) (bytes -= k.body.length), kept.delete(key);
  };
  const keep = (key: string, k: Kept) => {
    forget(key);
    if (k.body.length > KEEP_ONE) return;
    kept.set(key, k);
    bytes += k.body.length;
    for (const old of kept.keys()) {
      if (kept.size <= KEEP_MAX && bytes <= KEEP_BYTES) break;
      forget(old);
    }
  };

  /** Whose account a computer's gh uses; asked again after a while, for the person may switch it. */
  const account = async (device: string, run: Look): Promise<string | undefined> => {
    const got = who.get(device);
    if (got && clock.now() - got.at < WHO_MS) return got.id;
    const r = await run({ argv: ["gh", "auth", "status"], succeedWhen: { exitCode: 0 } }).catch(() => undefined);
    const id = r?.ok ? accountOf(r.output ?? "") : undefined;
    who.set(device, { at: clock.now(), ...(id ? { id } : {}) });
    return id;
  };
  /** Limits are the account's; until that is known, the computer's. */
  const limits = (device: string, kind: Kind): Left => {
    const key = `${who.get(device)?.id ?? `on ${device}`} ${kind}`;
    const l = left.get(key) ?? { unsaid: 0 };
    left.set(key, l);
    return l;
  };

  const rests = (l: Left): number | undefined => {
    const now = clock.now();
    if (l.until && l.until > now) return l.until;
    if (l.reset && l.reset > now && l.remaining !== undefined && l.remaining < Math.min(LEFT_FOR_OTHERS, (l.limit ?? Infinity) / 10)) return l.reset;
    return undefined;
  };
  const noAnswer = (until: number): CheckResult => {
    const at = new Date(until).toISOString();
    return { ok: false, met: false, summary: `GitHub lets us look again at ${at}`, error: `GitHub's limit is used up until ${at}`, limited: at };
  };
  const refused = (l: Left, until?: number): CheckResult => {
    if (until === undefined) (until = clock.now() + UNSAID_MS[Math.min(l.unsaid, UNSAID_MS.length - 1)]!), l.unsaid++;
    l.until = Math.max(l.until ?? 0, until);
    return noAnswer(l.until);
  };

  /** What the answer's own headers say is left. */
  const learn = (device: string, kind: Kind, a: Answer): Left => {
    const said = a.head.get("x-ratelimit-resource");
    const l = limits(device, said === "graphql" || said === "search" || said === "core" ? said : kind);
    const n = (h: string) => ((v) => (v !== undefined && /^\d+$/.test(v) ? Number(v) : undefined))(a.head.get(h));
    const [remaining, limit, reset] = [n("x-ratelimit-remaining"), n("x-ratelimit-limit"), n("x-ratelimit-reset")];
    if (remaining !== undefined && reset !== undefined) {
      const at = reset * 1000;
      // Two answers may come in the other order: within one hour the lower one is the later one.
      if (l.reset === undefined || at > l.reset + 5_000) l.remaining = remaining;
      else if (at >= l.reset - 5_000) l.remaining = Math.min(l.remaining ?? remaining, remaining);
      l.reset = Math.max(l.reset ?? 0, at);
      if (limit) l.limit = limit;
    }
    return l;
  };
  const wasRefused = (a: Answer) => (a.status === 403 || a.status === 429) && (a.status === 429 || a.head.has("retry-after") || a.head.get("x-ratelimit-remaining") === "0" || /\brate limit\b/i.test(/"message":\s*"([^"]*)"/.exec(a.body)?.[1] ?? ""));

  const say = (spec: CheckSpec, exitCode: number, body: string, max: number, truncated = false): CheckResult => {
    const e = evaluate(spec.succeedWhen, exitCode, body, truncated);
    const failed = !e.met && spec.failWhen ? evaluate(spec.failWhen, exitCode, body, truncated).met : false;
    return { ok: true, met: e.met, ...(failed ? { failed } : {}), summary: e.summary, ...(e.unreadable && !failed ? { unreadable: e.unreadable } : {}), exitCode, output: body.slice(0, max) };
  };

  async function ask(device: string, spec: CheckSpec, read: { path: string; repo: string; kind: Kind }, run: Look, fresh: boolean): Promise<CheckResult> {
    let id = who.has(device) ? await account(device, run) : undefined;
    const keyOf = (x: string | undefined) => (x?.startsWith("github.com/") ? JSON.stringify([x, spec.argv]) : undefined);
    const had = keyOf(id) && !fresh ? kept.get(keyOf(id)!) : undefined;
    const before = times.get(read.repo) ?? 0;
    const argv = [...spec.argv, "-i", ...(had?.etag ? ["-H", `If-None-Match: ${had.etag}`] : [])];
    const r = await run({ ...spec, argv, succeedWhen: { exitCode: 0 }, failWhen: undefined }, CHECK_READ_MAX);
    const a = r.ok ? answerOf(r.output ?? "") : undefined;
    const whole = (r.output ?? "").length < CHECK_READ_MAX;
    // gh itself couldn't (signed out, no network), or it isn't GitHub's own answer: said as it came.
    if (!a) return r.ok ? { ...say(spec, r.exitCode ?? 0, r.output ?? "", Infinity), ...(r.unreadable ? { unreadable: r.unreadable } : {}) } : r;
    if (!who.has(device)) id = await account(device, run);
    const l = learn(device, read.kind, a);
    const key = keyOf(id);
    if (wasRefused(a)) {
      const after = Number(a.head.get("retry-after"));
      return refused(l, after > 0 ? clock.now() + after * 1000 : l.remaining === 0 && l.reset && l.reset > clock.now() ? l.reset : undefined);
    }
    l.until = undefined;
    l.unsaid = 0;
    if (a.status === 304 && had) {
      if ((times.get(read.repo) ?? 0) === before) keep(key!, { ...had, at: clock.now() });
      return say(spec, 0, had.body, Infinity);
    }
    const good = a.status === 200 && r.exitCode === 0 && whole;
    if (key) {
      const own = a.head.has("x-github-enterprise-version");
      if (good && !own && (times.get(read.repo) ?? 0) === before) keep(key, { ...(a.head.get("etag") ? { etag: a.head.get("etag")! } : {}), body: a.body, at: clock.now(), repo: read.repo });
      else forget(key);
    }
    return say(spec, r.exitCode ?? 1, a.body, Infinity, !whole);
  }

  return {
    async look(device, spec, run, { fresh = false, outputMax = OUTPUT } = {}) {
      const cut = (r: CheckResult): CheckResult => (r.output !== undefined && r.output.length > outputMax ? { ...r, output: r.output.slice(0, outputMax) } : r);
      const argv = spec.argv.map(String);
      if (argv[0] !== "gh" || argv[1] === "auth") return run(spec, outputMax);
      const read = plainRead(argv);
      const kind = read?.kind ?? kindOf(argv);
      if (!fresh) {
        const until = rests(limits(device, kind));
        if (until) return noAnswer(until);
      }
      if (!read) {
        const r = await run(spec, outputMax);
        const l = limits(device, kind);
        if (r.ok && r.exitCode !== 0 && REFUSED.test(r.output ?? "")) return refused(l, l.remaining === 0 && l.reset && l.reset > clock.now() ? l.reset : undefined);
        if (r.ok && r.exitCode === 0) (l.until = undefined), (l.unsaid = 0);
        return r;
      }
      if (fresh) return cut(await ask(device, spec, read, run, true));
      const id = who.has(device) ? await account(device, run) : undefined;
      const had = id?.startsWith("github.com/") ? kept.get(JSON.stringify([id, spec.argv])) : undefined;
      if (had && clock.now() - had.at < SHARE_MS) return cut(say(spec, 0, had.body, Infinity));
      // Two looks at once: one question. What each wants to see in the answer is its own.
      const key = JSON.stringify([device, id, spec, times.get(read.repo) ?? 0]);
      const going = under.get(key) ?? ask(device, spec, read, run, false).finally(() => under.delete(key));
      under.set(key, going);
      return cut(await going);
    },
    changed(repo) {
      const r = repo.toLowerCase();
      times.set(r, (times.get(r) ?? 0) + 1);
      for (const [key, k] of [...kept]) if (k.repo === r) forget(key);
    },
  };
}
