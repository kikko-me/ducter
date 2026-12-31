// D1281: under Bun an agent was never told that its input had ended (its guard process held a copy of the pipe), so each
// session's end waited 10 s and then killed it. The fix is a patch of OAR (patches/), and goes when OAR has its own.
import { expect, test } from "bun:test";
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
