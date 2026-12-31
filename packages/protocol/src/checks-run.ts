// Running one check (D112), on the device Ducter runs on or on a worker (worker-host "check").
// The child gets a small allowlisted environment (D102: no key enters it wholesale): the basics,
// proxies and CA bundles, and nothing secret-shaped. gh and git read their own config files.
import { homedir } from "node:os";
import { join } from "node:path";
import { CHECK_MAX_OUTPUT, CHECK_READ_MAX, CHECK_TIMEOUT_MS, type CheckContext, evaluate, validateCheck } from "./checks.ts";
import type { CheckSpec } from "./index.ts";
import { isSecretName } from "./keys.ts";
import { WINDOWS_BASICS, delimiterOf, envGet, expandTilde, isAbs, nameIn, type OsPlatform } from "./os-env.ts";
import { killTree } from "./which.ts";

export interface CheckResult {
  ok: boolean; // it ran (a non-zero exit still counts as ran)
  met: boolean;
  failed?: boolean; // D144: failWhen held: it can no longer come true
  summary: string; // what it saw, <= 200 chars
  error?: string; // it could not run: refused, not found, timed out
  /** D1251: it never ran, and nothing is known of it: its computer isn't connected, or dropped out midway. Looked at again; never an answer. */
  away?: true;
  /** D1268: no answer in time (a busy computer, a slow network): nothing is known of it either. Looked at again, and told only when it goes on. */
  slow?: true;
  /** D1270: GitHub gives this account no more answers until then (ISO): no answer either. Looked at again after it. */
  limited?: string;
  /** D483: it ran, but what it printed can't be evaluated (not JSON for a path, too large): why, plainly. */
  unreadable?: string;
  exitCode?: number;
  output?: string; // the first 4 KB of what it printed (outputMax: more, for a change watch), for a judge (never logged)
}

/** What a look that ran out of time says; a worker from before D1268 says only this. */
export const OUT_OF_TIME = /^timed out after \d+ s$/;

/** The seam tests replace: run argv in cwd, return exit code and stdout. */
export type Exec = (argv: string[], opts: { cwd?: string; env: Record<string, string>; timeoutMs: number }) => Promise<{ exitCode: number; stdout: string; truncated?: boolean }>;

/** D483: a stream read whole up to `max` bytes (then cut, and said), decoded once at the end. */
export async function readUpTo(stream: ReadableStream<Uint8Array>, max: number): Promise<{ text: string; truncated: boolean }> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (truncated) continue; // drained, so the child never blocks on a full pipe
    if (size + value.length > max) {
      chunks.push(value.subarray(0, max - size));
      size = max;
      truncated = true;
    } else {
      chunks.push(value);
      size += value.length;
    }
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return { text: new TextDecoder().decode(all), truncated };
}

const KEEP = new Set(["PATH", "HOME", "USER", "LOGNAME", "LANG", "TZ", "TMPDIR", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS", "CURL_CA_BUNDLE",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy", "XDG_CONFIG_HOME", "GH_HOST", "GH_CONFIG_DIR"]);

export function checkEnv(inherited: Record<string, string | undefined> = process.env, platform: OsPlatform = process.platform): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(inherited)) {
    if (v === undefined || isSecretName(k)) continue;
    if (KEEP.has(k) || k.startsWith("LC_") || (platform === "win32" && nameIn(WINDOWS_BASICS, k, platform))) env[k] = v;
  }
  env.GH_PROMPT_DISABLED = "1";
  env.NO_COLOR = "1";
  env.GIT_TERMINAL_PROMPT = "0";
  return env;
}

/** A bare command found on PATH's absolute entries only: never the cwd, never a relative entry. */
export function resolveOnPath(cmd: string, path: string | undefined, platform: OsPlatform = process.platform): string | null {
  if (/[\\/]/.test(cmd)) return null;
  const sep = delimiterOf(platform);
  const dirs = (path ?? "").split(sep).filter((d) => d && isAbs(d, platform));
  return dirs.length ? Bun.which(cmd, { PATH: dirs.join(sep) }) : null;
}

export const realExec: Exec = async (argv, { cwd, env, timeoutMs }) => {
  // Windows spells it Path: env.PATH alone would be undefined and every check "not found".
  const bin = resolveOnPath(argv[0]!, envGet(env, "PATH"), process.platform);
  if (!bin) throw new Error(`${argv[0]} not found`);
  const p = Bun.spawn([bin, ...argv.slice(1)], { cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  let timedOut = false;
  const timer = setTimeout(() => ((timedOut = true), killTree(p)), timeoutMs);
  try {
    // D483: the whole answer is read and evaluated (up to CHECK_READ_MAX); only what is passed on is cut.
    const [out, err] = await Promise.all([readUpTo(p.stdout, CHECK_READ_MAX), readUpTo(p.stderr, CHECK_MAX_OUTPUT)]);
    const exitCode = await p.exited;
    if (timedOut) throw new Error(`timed out after ${Math.round(timeoutMs / 1000)} s`);
    if (p.signalCode) throw new Error(`${argv[0]} was ended by ${p.signalCode}`); // it crashed or was killed: no slow check
    // A failing command's reason is on stderr; the predicate reads stdout.
    if (out.text) return { exitCode, stdout: out.text, ...(out.truncated ? { truncated: true } : {}) };
    return { exitCode, stdout: exitCode !== 0 ? err.text : "" };
  } finally {
    clearTimeout(timer);
  }
};

/** Where checks run on this device: home and Ducter's data folder, for the path rules. */
export function checkContext(env: Record<string, string | undefined> = process.env, platform: OsPlatform = process.platform): CheckContext {
  const home = homedir();
  return { home, dataDir: env.DUCTER_DATA_DIR || join(home, ".ducter"), platform };
}

const tilde = (a: string, home: string, platform: OsPlatform = process.platform) => expandTilde(a, home, platform);

export async function runCheck(spec: CheckSpec, opts: { cwd?: string; exec?: Exec; timeoutMs?: number; ctx?: CheckContext; outputMax?: number } = {}): Promise<CheckResult> {
  const ctx: CheckContext = { ...(opts.ctx ?? checkContext()), cwd: opts.cwd };
  const v = validateCheck(spec, ctx);
  if (!v.ok) return { ok: false, met: false, summary: v.error, error: v.error };
  // No shell, so nothing expands ~: do it here, as the partner wrote it (test -f ~/out/x.pdf).
  const home = ctx.home ?? homedir();
  const platform = ctx.platform ?? process.platform;
  const argv = spec.argv.map((a, i) => (i === 0 ? a : tilde(a, home, platform)));
  try {
    const r = await (opts.exec ?? realExec)(argv, { cwd: spec.cwd ? tilde(spec.cwd, home, platform) : opts.cwd, env: checkEnv(process.env, platform), timeoutMs: opts.timeoutMs ?? CHECK_TIMEOUT_MS });
    const e = evaluate(spec.succeedWhen, r.exitCode, r.stdout, r.truncated);
    const failed = !e.met && spec.failWhen ? evaluate(spec.failWhen, r.exitCode, r.stdout, r.truncated).met : false;
    return { ok: true, met: e.met, ...(failed ? { failed } : {}), summary: e.summary, ...(e.unreadable && !failed ? { unreadable: e.unreadable } : {}), exitCode: r.exitCode, output: r.stdout.slice(0, opts.outputMax ?? 4096) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const error = /ENOENT|not found|No such file/i.test(msg) ? `${spec.argv[0]} is not installed here` : msg;
    return { ok: false, met: false, summary: error, error, ...(OUT_OF_TIME.test(error) ? { slow: true } : {}) };
  }
}
