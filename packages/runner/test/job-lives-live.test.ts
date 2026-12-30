// D1253 with a real Claude Code (Haiku): the steps of a background subagent reach the runner as life of that very
// job, after the turn that started it is over. Catches what a fake can't: that the harness says whose step it is.
// DUCTER_LIVE=1 bun test ./packages/runner/test/job-lives-live.test.ts
// The agent runs with the person's own setup left out, so nothing of it reaches their Mem.
import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessEvent, HarnessPort } from "@ducter/protocol/src/internal.ts";
import { createOarHarnessPort, createRunner, registerTaskTools } from "../src/index.ts";
import { createFakeCore, waitFor } from "./fake-core.ts";

const live = process.env.DUCTER_LIVE === "1";

test.skipIf(!live)("live: a background subagent's steps are its job's life", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-job-live-")));
  const core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
  const seen: HarnessEvent[] = [];
  const real = createOarHarnessPort({ dataDir: join(dir, "data") });
  const port = new Proxy(real, {
    get: (o, k, r) =>
      k !== "start"
        ? Reflect.get(o, k, r)
        : async (...a: Parameters<HarnessPort["start"]>) => {
            const s = await o.start(...a);
            const events = s.events.bind(s);
            s.events = async function* () {
              for await (const e of events()) seen.push(e), yield e;
            };
            return s;
          },
  });
  const runner = createRunner(core, { harness: port, archiveSweepMs: 0, isolateUserConfig: true });
  try {
    const card = await runner.openTask({
      persona: "default", title: "Count", harness: "claude-code", model: "haiku",
      brief: "Start ONE subagent with the Agent tool, run_in_background true, whose prompt is: 'Run these five commands one after another, each in its own Bash call: sleep 6; echo 1 / sleep 6; echo 2 / sleep 6; echo 3 / sleep 6; echo 4 / sleep 6; echo 5. Then answer done.' Then end your turn at once without waiting for it.",
    } as Parameters<typeof runner.openTask>[0]);
    await runner.whenStarted(card.taskId);
    const kind = (e: HarnessEvent) => (e.raw as { kind?: string } | undefined)?.kind;
    const bg = () => seen.map((e) => (e.raw as { background?: { id: string; act: string; type: string } } | undefined)?.background).filter((b) => b?.type === "agent");
    await waitFor(() => bg().some((b) => b!.act !== "started"), "the subagent's end", 120_000);
    const id = bg()[0]!.id;
    const alive = seen.filter((e) => kind(e) === "job_alive").map((e) => (e.raw as { jobs: string[] }).jobs);
    console.log("[live]", JSON.stringify({ id, alive, order: seen.map((e) => (e.turnEnd ? "TURN_END" : (kind(e) ?? e.role))) }));
    expect(alive[0]).toEqual([id]);
    expect(core.log.read({ stream: `task:${card.taskId}`, kinds: ["task_event"], limit: 1000 }).some((e) => JSON.stringify(e.body).includes("job_alive"))).toBe(false);
  } finally {
    await runner.dispose();
    const projects = join(homedir(), ".claude", "projects");
    const slug = dir.replace(/[^A-Za-z0-9]/g, "-");
    for (const n of readdirSync(projects)) if (n.includes(slug)) rmSync(join(projects, n), { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
}, 200_000);
