// D363: a command on PATH as it is now. Bun.which reads the PATH the process started with and
// never sees a later `process.env.PATH = …` (Bun 1.4.4, research/132), so a worker that widens its
// PATH to the person's own agent folders (core agent-path.ts) must ask with it.
import { existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { envGet } from "./os-env.ts";

export function whichNow(cmd: string, env: Record<string, string | undefined> = process.env): string | null {
  // Windows spells it Path: env.PATH alone is undefined, and every command Ducter looks up fails.
  return Bun.which(cmd, { PATH: envGet(env, "PATH") ?? "" });
}

const CUA_APP_BIN = "/Applications/CuaDriver.app/Contents/MacOS/cua-driver";
const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};
/** A home whose data is in a temporary folder is somebody's trial or test. */
export function trialHome(dataDir: string | undefined): boolean {
  if (!dataDir) return false;
  const temps = [tmpdir(), "/tmp", "/private/tmp"].flatMap((d) => [d, real(d)]).map((d) => `${d.replace(/\/+$/, "")}/`);
  return [dataDir, real(dataDir)].some((p) => temps.some((t) => p.startsWith(t)));
}
/**
 * The computer-use driver on this computer: named, on PATH, or its Mac app. A home in a temporary folder has none unless it is
 * named (DUCTER_CUA_DRIVER): each such home started a driver of its own that stayed after it (137 of them on 2026-12-30).
 */
export function cuaDriverBin(env: Record<string, string | undefined> = process.env, which: (c: string) => string | null = (c) => whichNow(c, env), dataDir = env.DUCTER_DATA_DIR): string | undefined {
  if (env.DUCTER_CUA_DRIVER) return env.DUCTER_CUA_DRIVER;
  if (trialHome(dataDir)) return undefined;
  return which("cua-driver") || (existsSync(CUA_APP_BIN) ? CUA_APP_BIN : undefined);
}

/**
 * D523: a command line whose program is found on PATH as it is now. Bun.spawn looks a bare name up
 * on the PATH the process started with unless it is given an env (research/132; hel's Claude Code,
 * D518), so a tool Ducter put in its own folder while running, or one the person installed since,
 * is "not found". A path (anything with a `/`) is kept as it is; a name not found is kept too, so
 * the spawn fails the way it always did.
 */
export function resolveArgv(argv: readonly string[], env: Record<string, string | undefined> = process.env): string[] {
  const [cmd, ...rest] = argv;
  if (!cmd || /[\\/]/.test(cmd)) return [...argv];
  return [whichNow(cmd, env) ?? cmd, ...rest];
}

/**
 * D523: Bun.spawn with the program resolved on PATH as it is now and, unless one is given, the
 * environment as it is now. Every spawn of a tool Ducter may install (or the person may install
 * while Ducter runs) goes through this; `spawn-guard.test.ts` fails on a bare one.
 */
export function spawnNow<const In extends Bun.SpawnOptions.Writable = "ignore", const Out extends Bun.SpawnOptions.Readable = "pipe", const Err extends Bun.SpawnOptions.Readable = "inherit">(
  argv: readonly string[],
  opts?: Bun.SpawnOptions.SpawnOptions<In, Out, Err>,
): Bun.Subprocess<In, Out, Err> {
  const env = (opts?.env as Record<string, string | undefined> | undefined) ?? process.env;
  return Bun.spawn(resolveArgv(argv, env), { ...opts, env } as Bun.SpawnOptions.SpawnOptions<In, Out, Err>);
}

/**
 * D684 (#270): stop a process and everything it started. Windows has no process groups or
 * signals: `p.kill()` ends the direct child and orphans its grandchildren (VERIFIED: `cmd /c ping`
 * left PING.EXE running). `taskkill /T /F` ends the tree. Elsewhere the signal is enough.
 */
export function killTree(
  p: { pid: number; kill(): void },
  o: { platform?: NodeJS.Platform | string; run?: (argv: string[]) => void } = {},
): void {
  const platform = o.platform ?? process.platform;
  if (platform !== "win32") return p.kill();
  const argv = ["taskkill", "/T", "/F", "/PID", String(p.pid)];
  if (o.run) return o.run(argv);
  try {
    spawnNow(argv, { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
  } catch {
    p.kill(); // no taskkill: at least end the child
  }
}

/** Whether a process this one started is over. One ended by a signal has no exit code, only the signal: read alone, `exitCode` calls it still running. */
export const hasEnded = (p: { exitCode: number | null; signalCode: unknown }): boolean => p.exitCode !== null || (p.signalCode !== null && p.signalCode !== undefined);
