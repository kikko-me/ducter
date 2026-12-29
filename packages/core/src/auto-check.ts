// D854: `when`'s `check`, a code-only condition before an Auto's round. At each wake of
// an Auto whose file names a check, the keeper home runs the script (pinned to the blob the keeper
// said Go to) in a checkout of the repository, with no model, no TTY and a timeout:
//
//   - exit 0 with something on stdout: the round starts, and that stdout is its input, data the
//     round reads and never instructions;
//   - exit 0 with nothing, or a non-zero exit with nothing on stderr: no round, nothing spent;
//   - a non-zero exit with stderr, a timeout, or a script that can't run: no round, and the keeper
//     hears it once per streak (a line on the Auto's page), never retried in a hot loop: the next
//     try is the next wake.
//
// The script reads the stdout of the last check that started a round in AUTO_CHECK_LAST, so it can
// say only what changed. Secrets are never in the file: the keys its `accounts` names (key:NAME)
// come from this home's keys, and nothing else secret-shaped enters its environment.
import { runtimeOf } from "../../protocol/src/keeps.ts";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { KeepBody, LangTag } from "@ducter/protocol";
import { CHECK_STDOUT_MAX, CHECK_TIMEOUT_DEFAULT_S, fill, words } from "@ducter/protocol";
import { checkEnv, readUpTo } from "@ducter/protocol/src/checks-run.ts";
import { killTree } from "@ducter/protocol/src/which.ts";
import type { Clock } from "./clock.ts";
import { realClock } from "./clock.ts";
import type { Keeps } from "./keeps.ts";

/** One gate's answer: a round with its input, or none. */
export type CheckGate = { go: false } | { go: true; input: string };

/** What one run of a check gave. `moved`: the script in the checkout is not the pinned blob. */
export type CheckRun = { exitCode: number; stdout: string; stderr: string; timedOut?: true; moved?: true } | { error: string };

/** The seam tests replace: run the pinned script in a checkout of the repository. */
export type CheckExec = (w: { repo: string; path: string; blob: string; env: Record<string, string>; timeoutMs: number }) => Promise<CheckRun>;

/** What a check remembers between wakes: the last output that started a round, and a failure streak. */
export interface CheckMemo {
  last?: string;
  failing?: { since: string; told: boolean };
}
export interface CheckMemory {
  get(keepId: string): CheckMemo;
  set(keepId: string, m: CheckMemo): void;
}

const W = {
  zh: { failed: "“{title}”的检查 {path} 没跑通：{why}。它先不醒，下次到点再试，没花一次模型调用。" },
  en: { failed: "“{title}”'s check {path} didn't run cleanly: {why}. It stays asleep and tries again at its next wake; no model call was spent." },
};

const firstLine = (s: string) => s.trim().split("\n")[0]?.slice(0, 200) ?? "";

export interface AutoChecks {
  /** The gate of a task in rounds' wake, when its Auto's file names a check. */
  forTask(taskId: string): (() => Promise<CheckGate>) | undefined;
  /** The gate of an each-wake Auto's run, when its file names a check. */
  forRoutine(routineId: string): (() => Promise<CheckGate>) | undefined;
  /** One look now (tests, and the two above). */
  run(keepId: string): Promise<CheckGate>;
}

export function createAutoChecks(o: {
  keeps: Pick<Keeps, "get" | "all" | "fileLine">;
  exec: CheckExec;
  memory: CheckMemory;
  /** The keys this home holds (keys.env): only the ones the file's `accounts` names as key:NAME enter. */
  keys?: () => Record<string, string>;
  /** The environment a check starts from (default: this process's, secrets left out). */
  env?: () => Record<string, string>;
  clock?: Clock;
  lang?: () => LangTag;
}): AutoChecks {
  const clock = o.clock ?? realClock;
  const running = new Set<string>();
  const live = (k: KeepBody) => k.life !== "done" && k.life !== "stopped" && !!k.spec?.check;

  function gateOf(k: KeepBody | undefined) {
    return k && live(k) ? () => run(k.keepId) : undefined;
  }

  function envOf(k: KeepBody, last: string): Record<string, string> {
    const env = { ...(o.env?.() ?? checkEnv(process.env)) };
    const keys = o.keys?.() ?? {};
    for (const n of runtimeOf(k).needs ?? []) {
      const name = n.startsWith("key:") ? n.slice(4) : undefined;
      if (name && !name.startsWith("DUCTER_") && keys[name] !== undefined) env[name] = keys[name]!;
    }
    env.AUTO_CHECK_LAST = last;
    return env;
  }

  function failed(k: KeepBody, memo: CheckMemo, why: string): CheckGate {
    const failing = memo.failing ?? { since: new Date(clock.now()).toISOString(), told: false };
    if (!failing.told) {
      const w = words(W, o.lang?.() ?? "en");
      o.keeps.fileLine(k.keepId, { note: fill(w.failed, { title: k.title, path: k.spec!.check!.path, why: why || "exit code not 0" }) });
      failing.told = true;
    }
    o.memory.set(k.keepId, { ...memo, failing });
    return { go: false };
  }

  function clean(k: KeepBody, memo: CheckMemo, last?: string) {
    const next: CheckMemo = { ...(last !== undefined ? { last } : memo.last !== undefined ? { last: memo.last } : {}) };
    if (memo.failing || last !== undefined) o.memory.set(k.keepId, next);
  }

  async function run(keepId: string): Promise<CheckGate> {
    const k = o.keeps.get(keepId);
    const c = k?.spec?.check;
    if (!k || !c) return { go: false };
    // One check at a time per Auto: a wake that comes while one runs is folded into it.
    if (running.has(keepId)) return { go: false };
    running.add(keepId);
    try {
      const memo = o.memory.get(keepId);
      if (!c.blob) return failed(k, memo, "its script couldn't be read from the repository");
      const timeoutMs = (c.timeout ?? CHECK_TIMEOUT_DEFAULT_S) * 1000;
      const r = await o.exec({ repo: k.spec!.repo, path: c.path, blob: c.blob, env: envOf(k, memo.last ?? ""), timeoutMs }).catch((err: Error) => ({ error: err.message }));
      if ("error" in r) return failed(k, memo, r.error);
      // A script that changed since the keeper's Go never runs; the file's look asks about it.
      if (r.moved) return { go: false };
      if (r.timedOut) return failed(k, memo, `timed out after ${Math.round(timeoutMs / 1000)} s`);
      if (r.exitCode !== 0) {
        if (r.stderr.trim()) return failed(k, memo, firstLine(r.stderr));
        clean(k, memo);
        return { go: false };
      }
      const out = r.stdout.length > CHECK_STDOUT_MAX ? r.stdout.slice(0, CHECK_STDOUT_MAX) : r.stdout;
      if (!out.trim()) {
        clean(k, memo);
        return { go: false };
      }
      clean(k, memo, out);
      return { go: true, input: out };
    } finally {
      running.delete(keepId);
    }
  }

  return {
    forTask: (taskId) => gateOf(o.keeps.all().find((k) => k.from.kind === "loop" && k.from.taskId === taskId && live(k))),
    forRoutine: (routineId) => gateOf(o.keeps.all().find((k) => k.from.kind === "routine" && k.from.routineId === routineId && live(k))),
    run,
  };
}

/** What a check remembers, one small file per Auto under the home's data folder. */
export function fileCheckMemory(dataDir: string): CheckMemory {
  const dir = join(dataDir, "auto-checks", "memo");
  const at = (id: string) => join(dir, `${id.replace(/[^A-Za-z0-9_-]/g, "_")}.json`);
  return {
    get(id) {
      try {
        return JSON.parse(readFileSync(at(id), "utf8")) as CheckMemo;
      } catch {
        return {};
      }
    },
    set(id, m) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(at(id), JSON.stringify(m), { mode: 0o600 });
    },
  };
}

/** A command's run, its output read whole up to a bound (stdout 64 KB, stderr 4 KB). */
async function spawnRead(argv: string[], o: { cwd?: string; env: Record<string, string>; timeoutMs: number }): Promise<{ exitCode: number; stdout: string; stderr: string; timedOut?: true }> {
  const p = Bun.spawn(argv, { ...(o.cwd ? { cwd: o.cwd } : {}), env: o.env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  let timedOut = false;
  const timer = setTimeout(() => ((timedOut = true), killTree(p)), o.timeoutMs);
  try {
    const [out, err] = await Promise.all([readUpTo(p.stdout, CHECK_STDOUT_MAX), readUpTo(p.stderr, 4096)]);
    const exitCode = await p.exited;
    return { exitCode, stdout: out.text, stderr: err.text, ...(timedOut ? { timedOut: true as const } : {}) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The real runner: one shallow checkout per repository under the home's data folder, fetched at the
 * default branch's head through the home's own `gh` credentials; the script runs only when its blob
 * there is the pinned one, from the checkout's root.
 */
export function gitCheckExec(dataDir: string): CheckExec {
  return async ({ repo, path, blob, env, timeoutMs }) => {
    const dir = join(dataDir, "auto-checks", "repos", repo.replace("/", "__"));
    const gitEnv = { ...checkEnv(process.env), GIT_TERMINAL_PROMPT: "0" };
    const git = (args: string[]) => spawnRead(["git", "-C", dir, "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", ...args], { env: gitEnv, timeoutMs: 120_000 });
    if (!existsSync(join(dir, ".git"))) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const args of [["init", "-q"], ["remote", "add", "origin", `https://github.com/${repo}.git`]]) {
        const r = await git(args);
        if (r.exitCode !== 0) return { error: `couldn't prepare a checkout: ${firstLine(r.stderr)}` };
      }
    }
    const f = await git(["fetch", "-q", "--depth", "1", "origin", "HEAD"]);
    if (f.exitCode !== 0) return { error: `couldn't fetch ${repo}: ${firstLine(f.stderr)}` };
    const co = await git(["checkout", "-q", "--force", "--detach", "FETCH_HEAD"]);
    if (co.exitCode !== 0) return { error: `couldn't check out ${repo}: ${firstLine(co.stderr)}` };
    const id = await git(["rev-parse", `HEAD:${path}`]);
    if (id.exitCode !== 0) return { error: `${path} isn't in the repository` };
    if (id.stdout.trim() !== blob) return { exitCode: 1, stdout: "", stderr: "", moved: true };
    const file = join(dir, path);
    let exec = false;
    try {
      exec = (statSync(file).mode & 0o111) !== 0;
    } catch {
      return { error: `${path} isn't in the checkout` };
    }
    try {
      return await spawnRead(exec ? [file] : ["sh", file], { cwd: dir, env, timeoutMs });
    } catch (err) {
      return { error: (err as Error).message };
    }
  };
}
