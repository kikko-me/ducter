// D820 (where.md §21, research/219): the extra accounts of an agent on the home, each a config
// folder Ducter keeps (protocol accounts.ts), read the way the agent's own sign-in is read
// (harness-probe.ts) but pointed at that folder:
//   Claude Code: `claude auth status` with CLAUDE_CONFIG_DIR set to the folder (research/219 §1:
//                an empty folder answers loggedIn false while ~/.claude stays signed in; VERIFIED);
//                its email names the row;
//   Codex:       the folder's auth.json (tokens present = signed in; research/219 §1, VERIFIED key
//                names); the id token's email claim names the row (codexWho), no token kept.
// Every read is presence or a name; no secret leaves the read. Only the home has extra accounts
// in this build: a worker's own are owed (design/todo.md).
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { ACCOUNT_HOME_ENV, HARNESS_KEYS, moreAccounts, type DeviceHarness, type HarnessId } from "@ducter/protocol";
import { accountDir, accountSlots } from "@ducter/protocol/src/accounts.ts";
import { spawnNow } from "@ducter/protocol/src/which.ts";
import { accountPrint, codexWho, patient, type SignedIn } from "./harness-probe.ts";

/** A command run with an environment of its own (the account's folder named in it). */
export type EnvExec = (argv: string[], env: Record<string, string>, timeoutMs?: number) => Promise<{ code: number; out: string; timedOut?: boolean }>;

export type AccountRow = Omit<DeviceHarness, "canBePartner">;

export const realEnvExec: EnvExec = async (argv, env, timeoutMs = 15_000) => {
  try {
    const p = spawnNow(argv, { stdout: "pipe", stderr: "pipe", stdin: "ignore", env });
    let timedOut = false;
    const timer = setTimeout(() => ((timedOut = true), p.kill()), timeoutMs);
    const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
    clearTimeout(timer);
    return { code, out: [out.trim(), err.trim()].filter(Boolean).join("\n"), ...(timedOut ? { timedOut } : {}) };
  } catch {
    return { code: -1, out: "" };
  }
};

const readSafe = (p: string) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return undefined;
  }
};
const parseJson = (s: string | undefined): any => {
  try {
    return s ? JSON.parse(s) : undefined;
  } catch {
    return undefined;
  }
};

/**
 * The environment an extra account's own command runs in: the folder named, and no key of the
 * agent's (a key in the environment would sign it in instead of the folder's account; research/219
 * §3, INFERRED for Claude Code). Never Ducter's other secrets: the caller's base is the probe's.
 */
export function accountRunEnv(harness: string, dir: string, base: Record<string, string | undefined> = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  const drop = new Set<string>(moreAccounts(harness) ? HARNESS_KEYS[harness as HarnessId] : []);
  for (const [k, v] of Object.entries(base)) if (typeof v === "string" && !drop.has(k)) out[k] = v;
  const name = ACCOUNT_HOME_ENV[harness as HarnessId];
  if (name) out[name] = dir;
  return out;
}

/** D1247: each account's folder as it last answered in time: it stands while its agent is too slow to say. */
const answered = new Map<string, AccountRow>();

/** An extra account just signed in or stopped at it: its own check run now, never what it said before (D1247). */
export async function accountSignedInNow(o: Parameters<typeof probeAccount>[0]): Promise<SignedIn> {
  let late = false;
  const row = await probeAccount({ ...o, late: () => (late = true) });
  return late ? "slow" : row.loggedIn;
}

/** One extra account's row: signed in or not, a fingerprint (D503) and who it is. */
export async function probeAccount(o: { harness: string; slot: number; dataDir: string; exec: EnvExec; read?: (p: string) => string | undefined; env?: Record<string, string | undefined>; late?: () => void }): Promise<AccountRow> {
  const dir = accountDir(o.dataDir, o.harness, o.slot);
  const read = o.read ?? readSafe;
  const base = { harness: o.harness, slot: o.slot, installed: true };
  if (o.harness === "claude-code") {
    const r = await patient((argv, ms) => o.exec(argv, accountRunEnv(o.harness, dir, o.env), ms))(["claude", "auth", "status"], 15_000);
    if (r.timedOut) o.late?.();
    if (r.timedOut && answered.has(dir)) return answered.get(dir)!;
    const json = r.code === 0 ? parseJson(r.out.slice(r.out.indexOf("{"), r.out.lastIndexOf("}") + 1)) : undefined;
    const loggedIn = json?.loggedIn === true;
    const account = loggedIn ? accountPrint("claude-code", [json.email, json.orgId]) : undefined;
    const who = loggedIn && typeof json.email === "string" && json.email.trim() ? json.email.trim() : undefined;
    const row = { ...base, loggedIn, ...(account ? { account } : {}), ...(who ? { who } : {}) };
    if (!r.timedOut) answered.set(dir, row);
    return row;
  }
  if (o.harness === "codex") {
    const auth = parseJson(read(join(dir, "auth.json")));
    const loggedIn = !!(auth?.tokens?.access_token || auth?.tokens?.account_id);
    const account = loggedIn ? accountPrint("codex", [auth.tokens.account_id]) : undefined;
    const who = loggedIn ? codexWho(auth) : undefined;
    return { ...base, loggedIn, ...(account ? { account } : {}), ...(who ? { who } : {}) };
  }
  return { ...base, loggedIn: false };
}

/**
 * Every extra account the home keeps, after the agent's own row (only for an agent installed here:
 * an account folder of an agent that is gone shows nothing until it is back).
 */
export async function probeAccounts(o: { dataDir: string; rows: { harness: string; installed: boolean }[]; exec: EnvExec; read?: (p: string) => string | undefined; list?: (p: string) => string[]; env?: Record<string, string | undefined> }): Promise<AccountRow[]> {
  const out: AccountRow[] = [];
  for (const r of o.rows) {
    if (!r.installed || !moreAccounts(r.harness)) continue;
    for (const slot of accountSlots(o.dataDir, r.harness, o.list)) out.push(await probeAccount({ harness: r.harness, slot, dataDir: o.dataDir, exec: o.exec, ...(o.read ? { read: o.read } : {}), ...(o.env ? { env: o.env } : {}) }));
  }
  return out;
}

/** The rows with each agent's extra accounts right after its own row. */
export function withAccounts<T extends { harness: string; slot?: number }>(rows: T[], extra: T[]): T[] {
  if (!extra.length) return rows;
  const out: T[] = [];
  for (const r of rows) {
    out.push(r);
    if (!r.slot) out.push(...extra.filter((x) => x.harness === r.harness));
  }
  return out;
}
