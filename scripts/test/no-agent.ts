// Preloaded by every `bun test` run (bunfig.toml): no test starts a real agent, or the real computer-use driver.
//
// A runner given no `harness` uses the real one (OAR), which starts the developer's own Claude Code,
// Codex, ... with their account: a test that opened, or moved, a fake task without a fake harness did
// (D1165's review started a real `codex` so). CI has none installed; this makes every test process
// look like CI's. An agent a test wrote (in the temp folder) runs, and the live tests, asked for by
// DUCTER_LIVE=1, have the real ones.
import { ChildProcess } from "node:child_process";
import { realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename } from "node:path";

const AGENTS = new Set(["claude", "codex", "pi", "dsh", "agy", "bub", "grok", "cursor-agent", "cua-driver", "opencode", "devin", "kimi", "kimi-code", "dima", "dim-nightly", "dimn"]);
const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};
const TEMP = [real(tmpdir()), tmpdir(), "/tmp", "/private/tmp"].map((d) => d.replace(/\/+$/, "") + "/");

/** An agent's own program outside the temp folder: never found, never run. */
export function realAgent(path: string): boolean {
  return process.env.DUCTER_LIVE !== "1" && AGENTS.has(basename(path).replace(/\.(exe|cmd|js)$/, "")) && !TEMP.some((t) => path.startsWith(t) || real(path).startsWith(t));
}

const which = Bun.which;
/** The program a command line starts: an agent's script run by node or bun is the agent. */
function agentIn(argv: unknown, env: Record<string, string | undefined> | undefined): string | undefined {
  if (!Array.isArray(argv)) return undefined;
  // The computer-use driver is a Mac app: `open … CuaDriver.app --args serve` starts it, and it outlives the test.
  const app = basename(String(argv[0] ?? "")) === "open" && argv.map(String).find((a) => /CuaDriver\.app\/?$/.test(a) && !TEMP.some((t) => a.startsWith(t)));
  if (app && process.env.DUCTER_LIVE !== "1") return app;
  const runs = /^(node|bun)$/.test(basename(String(argv[0] ?? ""))) ? argv.slice(0, 2) : argv.slice(0, 1);
  return runs.map(String).find((cmd) => realAgent(cmd.includes("/") ? cmd : (which(cmd, { PATH: env?.PATH ?? process.env.PATH ?? "" }) ?? cmd)));
}
const off = (cmd: string) => Object.assign(new Error(`${cmd}: a real agent is off in tests (scripts/test/no-agent.ts); give the runner a fake harness`), { code: "ENOENT", errno: -2, path: cmd });

(Bun as any).which = (cmd: string, o?: Parameters<typeof Bun.which>[1]) => {
  const r = which(cmd, o);
  return r && realAgent(r) ? null : r;
};
for (const name of ["spawn", "spawnSync"] as const) {
  const start = Bun[name] as (...args: unknown[]) => unknown;
  (Bun as any)[name] = (...args: unknown[]) => {
    const first = args[0] as any;
    const agent = agentIn(Array.isArray(first) ? first : first?.cmd, ((Array.isArray(first) ? args[1] : first) as any)?.env);
    if (agent) throw off(agent);
    return start(...args);
  };
}
// OAR starts its agents through node:child_process, whose named exports can't be replaced once
// imported: each of its processes goes through this one method.
const proto = ChildProcess.prototype as unknown as { spawn(o: { file: string; args?: string[]; env?: Record<string, string | undefined> }): unknown };
const begin = proto.spawn;
proto.spawn = function (o) {
  const agent = agentIn([o.file, ...(o.args ?? []).slice(1)], o.env);
  if (agent) throw off(agent);
  return begin.call(this, o);
};
