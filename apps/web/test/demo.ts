// A demo home of its own for a rendered test: the real client on a scratch folder. The home picks its port and
// says it. A port picked here and let go could be another test's by the time the home asked for it, and then
// that one answered as if it were the demo.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface Demo {
  url: string;
  /** A line on its stdin: what happens next, in a demo that plays (DEMO_PLAY). */
  say(line: string): void;
  stop(): void;
}

/** Start apps/web/<script> with `env`; resolves with its address once it is up. */
export async function startDemo(script: string, env: Record<string, string>): Promise<Demo> {
  const dir = mkdtempSync(join(tmpdir(), "demo-"));
  const kid = spawn("bun", ["--preload", join(import.meta.dir, "../../../scripts/test/no-agent.ts"), join(import.meta.dir, "..", script)], { // a demo is a process of its own: it asked this Mac's real agents who they are (D1307)
    env: { ...process.env, GH_CONFIG_DIR: dir, DUCTER_PORT: "0", DUCTER_DATA_DIR: mkdtempSync(join(dir, "home")), ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const stop = () => {
    kid.kill("SIGKILL");
    rmSync(dir, { recursive: true, force: true });
  };
  let said = "";
  try {
    const url = await new Promise<string>((ok, bad) => {
      const late = setTimeout(() => bad(new Error("the demo did not start in 50 s")), 50_000);
      const hear = (b: Buffer) => {
        said += b;
        const at = /^\[demo\].* at (http:\/\/127\.0\.0\.1:\d+)\/app/m.exec(said)?.[1];
        if (at) clearTimeout(late), ok(at);
      };
      kid.stdout.on("data", hear);
      kid.stderr.on("data", hear);
      kid.once("exit", (code, sig) => (clearTimeout(late), bad(new Error(`the demo ended (code ${code}, signal ${sig})`))));
    });
    return { url, say: (line) => void kid.stdin.write(`${line}\n`), stop };
  } catch (e) {
    stop();
    throw new Error(`${(e as Error).message}: ${said.slice(-800)}`);
  }
}
