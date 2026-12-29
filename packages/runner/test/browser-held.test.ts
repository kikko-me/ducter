// D-PENDING-BROWSER: a task that met a browser that can't start is held when its turn ends, whatever it said: not
// nudged, not left "stopped", with the reason its card shows. Finished without the browser, it is finished.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scriptedRuntime } from "@botiverse/oar/testing";
import { createOarHarnessPort, createRunner, NUDGE, registerTaskTools } from "../src/index.ts";
import { startProblem } from "../src/places.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-held-test-"));
  core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ID = "tsk00001";
const HELD = "browser:mend:studio";

test.each([
  ["says nothing more", undefined, "blocked", HELD],
  ["reports blocked", "blocked", "blocked", HELD],
  ["finished without it", "done", "done_claimed", undefined],
] as const)("a held task that %s", async (_, report, attention, reason) => {
  const inputs: string[] = [];
  core.browserHeld = (id) => (["blocked", "working"].includes(core.tasks.get(id)?.attention ?? "") ? HELD : undefined);
  const port = createOarHarnessPort({
    loadRuntime: async () =>
      scriptedRuntime({
        id: "claude",
        turn: async (t) => {
          inputs.push(t.input);
          if (report) await t.tool("mcp__ducter__report_to_main", "{}", () => core.call("report_to_main", { state: report, summary: "The browser can't start." }, ID));
          t.say("The browser can't start.");
        },
      }),
  });
  const runner = createRunner(core, { harness: port, newId: () => ID });
  await runner.openTask({ persona: "p1", title: "Read the page", brief: "Read it." });
  await runner.whenStarted(ID);
  await waitFor(() => core.tasks.get(ID)?.attention === attention && core.tasks.get(ID)?.reason === reason, "settled");
  await Bun.sleep(60);
  expect(core.tasks.get(ID)).toMatchObject({ attention });
  expect(core.tasks.get(ID)?.reason).toBe(reason);
  expect(inputs).toHaveLength(1);
  expect(inputs).not.toContain(NUDGE);
  await runner.dispose();
});

test("a start its browser refused is never called the agent's trouble", () => {
  expect(startProblem("browser tasks are unavailable: Ducter's browser can't start here: … sudo sh -c 'printf … session'").why).toBe("other");
});
