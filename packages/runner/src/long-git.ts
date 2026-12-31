// D1159: the git and gh calls of a tap that run other people's code or wait on a network (a commit's
// hooks and signature, a merge, a push). A turn of the task waits for them, and so does Ducter's own
// update, so each has a time limit, and none may ask anything on a terminal: it runs in a session of
// its own, with no terminal to ask on, and past its limit everything it started is stopped first.
import { killTree } from "@ducter/protocol/src/which.ts";
import { ghEnv, gitEnv } from "@ducter/protocol/src/tool-env.ts";

/** ms: one step; until: all of them (a worker's answer has five minutes, remote.ts). */
export interface Limit {
  ms: number;
  until?: number;
}
/** home: one step of a tap here. worker: a whole tap there, under its call's five minutes. gh: one call of gh. */
export const LIMITS = { home: 10 * 60_000, worker: 4 * 60_000, gh: 2 * 60_000 };
export const homeLimit = (): Limit => ({ ms: LIMITS.home });
export const workerLimit = (): Limit => ({ ms: LIMITS.worker, until: Date.now() + LIMITS.worker });

/** It was stopped at its limit, and is gone. killed: it didn't stop when asked, so a lock of its own may be left. */
export class TooLong extends Error {
  constructor(readonly killed: boolean) {
    super("it took too long");
  }
}

const QUIET = {
  GIT_TERMINAL_PROMPT: "0",
  GCM_INTERACTIVE: "never",
  GH_PROMPT_DISABLED: "1",
  GIT_EDITOR: ":",
  // Its words are read below; hooks keep the person's own locale.
  LANGUAGE: "en",
};
/** How long a stopped process has to end by itself, and how long its output may stay open once it has. */
const END_MS = 5_000;
const OUTPUT_MS = 2_000;

type Said = { ok: boolean; out: string; err: string };

/** Runs `cmd` to its end; past the limit, throws TooLong once it and all it started are gone. */
async function runWithin(cmd: string[], cwd: string, limit: Limit, inherited: Record<string, string>): Promise<Said> {
  const { GPG_TTY: _, ...env } = inherited;
  const p = Bun.spawn(cmd, { cwd, env: { ...env, ...QUIET }, stdout: "pipe", stderr: "pipe", stdin: "ignore", ...(process.platform === "win32" ? {} : { detached: true }) });
  const read = (s: ReadableStream<Uint8Array>) => {
    const from = s.getReader();
    const dec = new TextDecoder();
    let text = "";
    const end = (async () => {
      for (let r = await from.read(); !r.done; r = await from.read()) text += dec.decode(r.value, { stream: true });
    })().catch(() => {});
    return { end, text: () => text.trim(), close: () => void from.cancel().catch(() => {}) };
  };
  const [out, err] = [read(p.stdout), read(p.stderr)];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((r) => (timer = setTimeout(() => r("late"), Math.max(1, Math.min(limit.ms, (limit.until ?? Infinity) - Date.now())))));
  try {
    const code = await Promise.race([p.exited, late]);
    if (code === "late") throw new TooLong(await stopAll(p));
    // Something a hook left running in the background may keep the output open.
    await Promise.race([Promise.all([out.end, err.end]), Bun.sleep(OUTPUT_MS)]);
    return { ok: code === 0, out: out.text(), err: err.text() };
  } finally {
    clearTimeout(timer);
    out.close();
    err.close();
  }
}

/** Ends `p` and everything it started, and waits until they are gone; true: it had to be killed. */
async function stopAll(p: Bun.Subprocess): Promise<boolean> {
  if (process.platform === "win32") {
    killTree(p);
    await p.exited;
    return true;
  }
  const signal = (s: NodeJS.Signals | 0) => {
    try {
      return process.kill(-p.pid, s);
    } catch {
      return false; // nobody left in its group
    }
  };
  const gone = async () => {
    for (const end = Date.now() + END_MS; Date.now() < end; await Bun.sleep(25)) if (!signal(0)) return true;
    return false;
  };
  signal("SIGTERM");
  if (await gone()) return false;
  signal("SIGKILL");
  await gone(); // what is still listed can't run any more, only be waited for
  await p.exited;
  return true;
}

export const gitWithin = (cwd: string, args: string[], limit: Limit, env: Record<string, string> = { ...gitEnv(), GIT_OPTIONAL_LOCKS: "0" }): Promise<Said> => runWithin(["git", "-C", cwd, ...args], cwd, limit, env);

/** One gh call (or a git one that only reads): never throws. late: it was stopped at its limit. */
export async function ghWithin(cmd: string[], cwd: string, limit: Limit = homeLimit()): Promise<Said & { late?: true }> {
  try {
    return await runWithin(cmd, cwd, { ...limit, ms: Math.min(limit.ms, LIMITS.gh) }, ghEnv());
  } catch (err) {
    return { ok: false, out: "", err: (err as Error).message, ...(err instanceof TooLong ? { late: true as const } : {}) };
  }
}
