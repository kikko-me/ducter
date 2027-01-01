// D813: a subagent's own conversation, as a demo core both clients read: the author's LoCoMo
// eval task (D521's demo) whose Claude Code agent runs two subagents; their records are the runner's
// fixtures (Claude Code's sidechain shape, fake content), read by the runner's own reader. With
// DEMO_LIVE=1 the running one's record grows a line every 2 s, as a live subagent's does.
//   DUCTER_PORT=7519 DEMO_LANG=zh DEMO_LIVE=1 bun apps/web/demo-subagent.ts
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";
import type { Bodies, Place } from "@ducter/protocol";
import type { WbRequest } from "@ducter/protocol/src/workbench.ts";
import { readAgent } from "../../packages/runner/src/subagent.ts";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const w = (z: string, e: string) => (zh ? z : e);
const live = process.env.DEMO_LIVE === "1";
const scratch = mkdtempSync(join(tmpdir(), "ducter-demo-subagent-"));
const dataDir = process.env.DUCTER_DATA_DIR || join(scratch, "data");
const persona = { id: "default", name: "Ducter", identity: "" };
const MIN = 60_000;
const SID = "5b1e0c3a-9d2f-4e7a-8c61-2f0d9a4b7e13";
const DONE_JOB = "a3f9c2e17b04d58e1";
const LIVE_JOB = "a7d20b9c4e1f36a85";
const FIX = join(import.meta.dir, "..", "..", "packages", "runner", "test", "fixtures", "subagent", "claude", "projects", "-Users-weyl-dev-mem", SID, "subagents", `agent-${DONE_JOB}.jsonl`);

// This computer's Claude Code records: the finished subagent's whole, the running one's first part.
const projects = join(scratch, "claude", "projects");
const sub = join(projects, "-Users-weyl-dev-mem", SID, "subagents");
mkdirSync(sub, { recursive: true });
const lines = readFileSync(FIX, "utf8").trim().split("\n");
writeFileSync(join(sub, `agent-${DONE_JOB}.jsonl`), lines.join("\n") + "\n");
// The running one: the same record shape, its own id and prompt, its times now; up to the strict pass under way.
const now = Date.now();
const liveLines = lines.map((l, i) => {
  const r = JSON.parse(l);
  r.agentId = LIVE_JOB;
  r.timestamp = new Date(now - (lines.length - i) * 9_000 - 60_000).toISOString();
  if (i === 0) r.message.content = "Check that every session id in out/r-1124/ledger.jsonl resolves to a conversation in the LoCoMo store, and re-run the 12 answers that timed out with the strict rubric. Write what you find to out/r-1124/notes.md.";
  return JSON.stringify(r);
});
const upTo = liveLines.findIndex((l) => l.includes("--rubric strict")) + 1;
writeFileSync(join(sub, `agent-${LIVE_JOB}.jsonl`), liveLines.slice(0, upTo).join("\n") + "\n");
if (live) {
  let k = upTo;
  setInterval(() => {
    if (k >= liveLines.length - 1) return;
    const r = JSON.parse(liveLines[k]!);
    r.timestamp = new Date().toISOString();
    appendFileSync(join(sub, `agent-${LIVE_JOB}.jsonl`), JSON.stringify(r) + "\n");
    k++;
  }, 2000);
}

let shift = 0;
const clock = { now: () => Date.now() + shift, setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms), clearTimeout: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) };
const seed = startCore({ dataDir, port: 0, push: false, persona, ooSource: noOo, clock });
seed.setRunner(stubRunner(seed));
seed.setPartner({ onTrigger() {} });
seed.settings.set({ language: zh ? "zh" : "en" });
const log = seed.log;
const at = async (ms: number) => {
  await Bun.sleep(20);
  shift = ms;
};
const id = "t_locomo";
const ev = (b: Omit<Bodies["task_event"], "taskId">) => log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, ...b } });
const bg = (background: Record<string, unknown>) => ev({ role: "system", text: `${background.act} in the background`, raw: { background } });
const place: Place = { kind: "repo", device: "local", repoPath: "/Users/weyl/dev/mem", branch: "ducter/locomo-ledger", baseBranch: "main" };
const title = w("跑一遍 LoCoMo 评测，按题记账", "Run the LoCoMo eval with a per-question ledger");

await at(-95 * MIN);
log.append({ stream: `task:${id}`, origin: "you", kind: "task_open", body: { taskId: id, title, project: "mem", place, harness: "claude-code", model: "opus", brief: title, origin: "you" } });
seed.tasks.setState(id, "working", "hot");
// The name it was given, which its house on the map has (D1226).
log.append({ stream: `task:${id}`, origin: "system", kind: "task_named", body: { taskId: id, name: w("LoCoMo 评测", "LoCoMo eval"), by: "ducter" } } as never);
ev({ role: "system", from: "runner", text: "session started", raw: { sessionId: SID, harness: "claude-code" } });
ev({ role: "assistant", text: w("库在后台建，我先把账本的格式定下来。", "The store builds in the background; I'm settling the ledger's shape first.") });
await at(-60 * MIN);
bg({ id: "b0", act: "started", type: "shell", what: "uv run python scripts/build_store.py --dataset locomo10", stop: true });
await at(-52 * MIN);
bg({ id: "b0", act: "ended", type: "shell", what: "uv run python scripts/build_store.py --dataset locomo10", exitCode: 0, output: "built 10 conversations, 1,986 questions" });
await at(-41 * MIN);
bg({ id: DONE_JOB, act: "started", type: "agent", what: "S1: re-judge the 1,986 answers with the strict rubric and keep a per-category diff against the baseline run", stop: true });
await at(-33 * MIN);
bg({ id: DONE_JOB, act: "ended", type: "agent", what: "S1: re-judge the 1,986 answers with the strict rubric and keep a per-category diff against the baseline run", summary: "single_hop +2.1 and open_domain +1.2 moved by more than a point." });
await at(-4 * MIN);
bg({ id: LIVE_JOB, act: "started", type: "agent", what: "S2: check every session id in the ledger and re-run the 12 that timed out", stop: true });
bg({ id: "b1", act: "started", type: "shell", what: "cargo bench --bench wal -- --save-baseline main" });
await at(-30_000);
ev({ role: "assistant", text: w("S1 做完了，S2 在查账本里的会话。", "S1 is done; S2 is checking the ledger's sessions.") });
await at(0);
await Bun.sleep(300);
await seed.stop();

const core = startCore({ dataDir, persona, push: false, ooSource: noOo, hostname: process.env.DUCTER_HOST || "127.0.0.1", port: Number(process.env.DUCTER_PORT ?? 7519) });
const base = stubRunner(core);
const roots = { claude: projects, codex: join(scratch, "codex") };
core.setRunner({
  ...base,
  // The runner's own reader over this computer's records, under the task's session.
  async workbench(taskId: string, req: WbRequest) {
    if (req.op !== "agent" || taskId !== id) throw Object.assign(new Error("unsupported"), { code: "unsupported" });
    return readAgent(roots, [{ harness: "claude-code", id: SID }], req.job, { ...(req.size !== undefined ? { size: req.size } : {}), ...(req.running !== undefined ? { running: req.running } : {}) });
  },
});
core.setPartner({ onTrigger() {} });
console.log(`[demo] subagent conversations (${zh ? "zh" : "en"}${live ? ", live" : ""}) at http://127.0.0.1:${core.port}/app#task=${id}/full (data: ${dataDir})`);
process.on("SIGINT", async () => {
  await core.stop();
  process.exit(0);
});
