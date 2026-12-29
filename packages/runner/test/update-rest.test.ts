// D-PENDING-UPDATER: Ducter said yes to its updater, so for two minutes no turn starts (`core.resting`).
// What the person says, stops or cancels meanwhile stands when it is over.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MediaRef } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession } from "@ducter/protocol/src/internal.ts";
import { createRunner } from "../src/index.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

let dir: string;
let core: FakeCore;
let runner: ReturnType<typeof createRunner>;
let sent: string[];
let busy: boolean;
let end: () => void;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-rest-"));
  core = createFakeCore(join(dir, "data"));
  sent = [];
  busy = false;
  const said: HarnessEvent[] = [];
  let wake = () => {};
  end = () => ((busy = false), said.push({ role: "system", turnEnd: true, raw: {} }), wake());
  const session = {
    id: "s1", canSteer: true, busy: () => busy,
    send: async (x: string) => void (sent.push(x), (busy = true)),
    interrupt: async () => void (busy = false),
    close: async () => {},
    async *events() {
      for (;;) {
        while (said.length) yield said.shift()!;
        await new Promise<void>((r) => (wake = r));
      }
    },
  } as unknown as HarnessSession;
  runner = createRunner(core, { harness: { start: async () => session, available: async () => [] } as HarnessPort, newId: () => "tsk00001", parkIdleMs: 0, maxNudges: 0 } as never);
});
afterEach(async () => {
  await runner.dispose();
  rmSync(dir, { recursive: true, force: true });
});
function rest() {
  let go!: () => void;
  let p: Promise<void> | undefined = new Promise<void>((r) => (go = r));
  core.resting = () => p;
  return () => ((p = undefined), go());
}
const open = () => runner.openTask({ persona: "p1", title: "t", brief: "the brief" });
const card = () => core.tasks.get("tsk00001")!;
async function idle() {
  await open();
  await runner.whenStarted("tsk00001");
  for (let i = 0; i < 3; i++) {
    end();
    await Bun.sleep(40); // a nudge or two of its own
  }
  await waitFor(() => !busy, "idle");
  sent.length = 0;
}

for (const what of ["nothing", "drop", "interrupt"] as const)
  test(`words said meanwhile wait; ${what === "nothing" ? "they are its next turn after it" : `after a ${what} they aren't said`}`, async () => {
    await idle();
    const over = rest();
    void runner.send("tsk00001", "please post it", undefined, "user").catch(() => {});
    await Bun.sleep(50);
    expect(sent).toEqual([]);
    if (what !== "nothing") await runner[what]("tsk00001");
    over();
    if (what === "nothing") return void (await waitFor(() => sent.some((x) => x.includes("please post it")), "said"));
    await Bun.sleep(250);
    expect(sent).toEqual([]);
    expect(card().attention).not.toBe("working");
    if (what === "drop") return expect(card().attention).toBe("dropped");
    await runner.send("tsk00001", "go on", undefined, "user"); // nothing of it is lost
    expect(sent.join().split("please post it")).toHaveLength(2); // once
  });

for (const what of ["nothing", "drop", "interrupt"] as const)
  test(`a task that starts meanwhile waits with its first turn; ${what === "nothing" ? "it goes after it" : `a ${what} is through at once and stands`}`, async () => {
    const over = rest();
    await open();
    await Bun.sleep(100);
    expect(sent).toEqual([]);
    const from = Date.now();
    if (what !== "nothing") await runner[what]("tsk00001");
    expect(Date.now() - from).toBeLessThan(2000);
    if (what !== "nothing") await Bun.sleep(250);
    over();
    if (what === "nothing") return void (await waitFor(() => sent.some((x) => x.includes("Start the task")), "started"));
    await Bun.sleep(250);
    expect(sent).toEqual([]);
    expect(card().attention).toBe(what === "drop" ? "dropped" : "blocked");
    if (what === "drop") return;
    await runner.send("tsk00001", "go on", undefined, "user");
    await waitFor(() => sent.join().includes("Start the task"), "it hears what it was to do");
  });

test("pictures that came with a task stopped before its first turn go with it when it starts", async () => {
  const media = [{ id: "m1", type: "image/png", name: "a.png", bytes: 3 } as MediaRef];
  const over = rest();
  await runner.openTask({ persona: "p1", title: "t", brief: "b", media } as never);
  await Bun.sleep(100);
  await runner.interrupt("tsk00001");
  await Bun.sleep(150);
  over();
  const kept = core.log.read({ stream: "task:tsk00001", kinds: ["task_event"] }).map((e) => e.body as { raw?: { owed?: boolean }; media?: unknown[] }).filter((b) => b.raw?.owed);
  expect(kept.map((b) => b.media)).toEqual([media]); // on the Log: the next start of Ducter has them too
  await runner.send("tsk00001", "go on", undefined, "user");
  await waitFor(() => sent.join().includes("Start the task"), "started");
});
