// D1273: an Auto's rounds are read from the tasks' own lines, and at a start the model's line on each comes after Ducter
// answers. Neither may change what a person sees or what an Auto decides on.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LogEvent } from "@ducter/protocol";
import { startCore } from "../src/core.ts";
import { openLog } from "../src/log.ts";
import { roundMarks } from "../src/round-index.ts";
import { makeBigLog } from "./fixtures/big-log.ts";

async function home() {
  const dir = mkdtempSync(join(tmpdir(), "ducter-rounds-"));
  const path = join(dir, "ducter.db");
  makeBigLog({ path, scale: 0.005, autos: 3, seed: 5 });
  const log = openLog({ path, persona: "default", starting: true });
  log.started();
  for (let i = 0; i < 500; i++) await Bun.sleep(2); // the lines are gathered in the background
  return { dir, log, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test("the tasks' own lines hold every mark a round is made of", async () => {
  const h = await home();
  const T = "tmarks";
  const add = (origin: LogEvent["origin"], body: Record<string, unknown>) => void h.log.append({ stream: `task:${T}`, origin, kind: "task_event", body: { taskId: T, ...body } } as never);
  const review = (name: string, prs: unknown) => add("task", { role: "tool", tool: { name, input: { prs }, output: "{}", ok: true } });
  review("mcp__ducter__review_report", [{ ref: "acme/app#1", changed: true }]);
  review("review_report", [{ ref: "acme/app#1" }]);
  review("Bash", "cat review_report.md"); // names it, isn't one
  add("task", { role: "assistant", text: "I sent the review_report" });
  add("system", { role: "system", from: "ducter", text: "merged", raw: { settled: { ref: "acme/app#1", state: "merged", text: "#1 is merged" } } });
  add("system", { role: "system", from: "runner", raw: { settled: [3, 4] } }); // which inputs were heard: another thing
  add("task", { role: "tool", tool: { name: "Read", input: {}, output: 'x "settled" y', ok: true } });
  const plain = { read: (q: Parameters<typeof h.log.read>[0]) => h.log.read({ ...q, lines: false }) };
  for (const t of [T, "tauto0", "tauto1", "tauto2"]) {
    const got = roundMarks(h.log, t, 5000);
    expect(got).toEqual(roundMarks(plain, t, 5000));
    expect(got.reviews.length).toBe(t === T ? 2 : 10);
    expect(got.settled.length).toBe(t === T ? 1 : 6);
  }
  h.log.close();
  h.done();
});

test("a page opened the moment Ducter is up has every round, before the model has looked at any", async () => {
  const h = await home();
  h.log.close();
  const asked: string[] = [];
  const core = startCore({ dataDir: h.dir, port: 0, batchMs: 5, push: false, keeps: { roundAsk: async (r) => (asked.push(r.report), { line: "Looked" }) }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
  try {
    expect(asked).toEqual([]); // the start itself read no round for the model
    const page = core.keeps.page("kauto1")!;
    expect(page.rounds.length).toBeGreaterThan(20);
    expect(page.rounds[0]!.report).toStartWith("Round 29:");
    expect(page.line!.text).toStartWith("Round 29:");
    expect(page.roundsRun).toBe(35); // 30 wakes, and five times an ended thing said before the round's own report
    // Then each Auto's newest round is read, those nobody opened too.
    for (let i = 0; i < 400 && !(["kauto0", "kauto2"].every((id) => core.keeps.page(id)?.rounds[0]?.did === "Looked")); i++) await Bun.sleep(5);
    expect(core.keeps.page("kauto2")!.rounds[0]!.did).toBe("Looked");
  } finally {
    await core.stop();
    h.done();
  }
});
