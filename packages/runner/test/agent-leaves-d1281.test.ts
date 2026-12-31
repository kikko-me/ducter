// D1281: under Bun an agent was never told that its input had ended (its guard process held a copy of the pipe), so each
// session's end waited 10 s and then killed it. The fix is a patch of OAR (patches/), and goes when OAR has its own.
import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const executable = join(dirname(Bun.resolveSync("@botiverse/oar", import.meta.dir)), "shared/executable");
const { spawnLineProcess } = (await import(join(executable, "process.js"))) as { spawnLineProcess(cmd: string, args: string[], o?: object): Proc };
const { closeLineProcess } = (await import(join(executable, "close.js"))) as { closeLineProcess(p: Proc): Promise<void> };
interface Proc {
  spawned: Promise<void>;
  exited: Promise<number | null>;
  pid: number;
}

test.skipIf(process.platform === "win32")("an agent that leaves when its input ends is gone at once, its own way, also when it is told right after it began", async () => {
  for (const settled of [500, 0]) {
    const p = spawnLineProcess("/bin/sh", ["-c", "cat >/dev/null; exit 7"], { killTree: true });
    await p.spawned;
    await Bun.sleep(settled);
    const at = performance.now();
    await closeLineProcess(p);
    expect(await p.exited).toBe(7); // not killed
    expect(performance.now() - at).toBeLessThan(8_000); // the grace period is 10 s
  }
}, 30_000);

// The agent has left by itself and Ducter dies before it ended what the agent left running: the guard still knows it.
test.skipIf(process.platform === "win32")("a tool of an agent's isn't left behind when Ducter is killed while it closes the agent; nobody else's process is touched", async () => {
  const alive = (pid: number) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  const dir = mkdtempSync(join(tmpdir(), "ducter-d1281-"));
  const other = Bun.spawn(["sleep", "60"]);
  const tools: number[] = [];
  try {
    // "left": killed the moment the agent's own exit is known. The numbers: that long into the close, wherever it is then.
    for (const when of ["left", 0, 30, 60, 100, 200, 250, 350]) {
      const file = join(dir, `tool-${when}`);
      const host = Bun.spawn([process.execPath, "-e", `
        const { spawnLineProcess } = await import(${JSON.stringify(join(executable, "process.js"))});
        const { closeLineProcess } = await import(${JSON.stringify(join(executable, "close.js"))});
        const p = spawnLineProcess("/bin/sh", ["-c", ${JSON.stringify(`(exec sleep 60) & echo $! > ${file}; cat >/dev/null; sleep 0.05; exit 0`)}], { killTree: true });
        await p.spawned;
        await Bun.sleep(700);
        const die = () => process.kill(process.pid, "SIGKILL");
        ${when === "left" ? 'setInterval(() => { try { process.kill(p.pid, 0); } catch { die(); } }, 1);' : `setTimeout(die, ${when});`}
        await closeLineProcess(p);
        await Bun.sleep(5_000);`], { stdout: "ignore", stderr: "inherit" });
      await host.exited;
      expect(host.signalCode).toBe("SIGKILL");
      expect(existsSync(file)).toBe(true);
      tools.push(Number(readFileSync(file, "utf8")));
    }
    for (const until = Date.now() + 15_000; Date.now() < until && tools.some(alive); ) await Bun.sleep(100);
    expect(tools.map(alive)).toEqual(tools.map(() => false));
    expect(alive(other.pid)).toBe(true);
  } finally {
    other.kill();
    for (const t of tools) if (alive(t)) process.kill(t, "SIGKILL");
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);
