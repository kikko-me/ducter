// D1220: does the reading of a new word end the earlier lines it takes the place of, and no other? (cases.ts)
//   bun packages/core/eval/ends/run.ts --model haiku [--runs 2] [--held] [--only <id>] [--show] [--reader <file>]
// Everything asked is pieces-holds-ask.ts's own. Three mistakes, the worst first: a line that still stands is ended (LOST);
// a line that was replaced stands on with nothing said (STALE); the person is asked for nothing (asked too often).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PiecesHoldsAsk } from "../../src/pieces-holds-ask.ts";
import { CASES } from "./cases.ts";

const arg = (k: string) => ((i) => (i > 0 ? process.argv[i + 1] : undefined))(process.argv.indexOf(`--${k}`));
const has = (k: string) => process.argv.includes(`--${k}`);
// --reader <file>: another version of the reading, such as `git show <commit>:packages/core/src/pieces-holds-ask.ts`.
const { piecesHoldsAsk } = (await import(arg("reader") ?? "../../src/pieces-holds-ask.ts")) as { piecesHoldsAsk: (ask: (p: string) => Promise<{ text: string }>) => PiecesHoldsAsk };
const model = arg("model") ?? "haiku";
const runs = Number(arg("runs") ?? 1);
const scratch = mkdtempSync(join(tmpdir(), "ducter-ends-"));
let cost = 0, calls = 0;
async function call(prompt: string): Promise<{ text: string }> {
  calls++;
  const p = Bun.spawn(["claude", "-p", "--model", model, "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", "", "--output-format", "json", "--system-prompt", "You answer with one JSON object and nothing else. You never use tools."], { stdin: new Blob([prompt]), stdout: "pipe", stderr: "ignore", cwd: scratch });
  const j = JSON.parse((await new Response(p.stdout).text()) || "{}") as { result?: string; total_cost_usd?: number };
  cost += j.total_cost_usd ?? 0;
  if (!j.result) throw new Error("no answer");
  if (has("show")) console.log(`   ${/<earlier /.test(prompt) ? "both" : /<list>/.test(prompt) ? "ends" : "holds"}: ${j.result.replace(/\s+/g, " ").slice(0, 400)}`);
  return { text: j.result };
}
const jobs = Array.from({ length: runs }, () => CASES.filter((c) => (arg("only") ? c.id === arg("only") : !!c.held === has("held")))).flat();
const n = { gone: 0, ended: 0, askedRight: 0, stale: 0, part: 0, partAsked: 0, lost: 0, idle: 0, stands: 0, unread: 0 };
async function one(c: (typeof CASES)[number]) {
  const list = c.list.map((text, i) => ({ word: `w${i}`, part: 0, text, own: true }));
  const r = await piecesHoldsAsk(call)({ title: c.list[0]!, list, message: { text: c.say, own: true } });
  const at = (xs?: { word: string }[]) => (xs ?? []).map((x) => Number(x.word.slice(1)));
  const over = at(r.over), maybe = at(r.maybe);
  const out: string[] = [];
  if (!r.holds.length) n.unread++, out.push("NOT KEPT");
  c.list.forEach((text, i) => {
    const what = over.includes(i) ? "ended" : maybe.includes(i) ? "asked" : "stands";
    if (c.gone?.includes(i)) {
      n.gone++;
      if (what === "ended") n.ended++;
      else if (what === "asked") n.askedRight++;
      else n.stale++, out.push(`STALE "${text}"`);
    } else if (what === "ended") n.lost++, out.push(`LOST "${text}"`);
    else if (c.part?.includes(i)) n.part++, what === "asked" && n.partAsked++;
    else n.stands++, what === "asked" && (n.idle++, out.push(`asked for nothing "${text}"`));
  });
  console.log(`${out.length ? "    " : "ok  "}${c.id}: ended ${JSON.stringify(over)} asked ${JSON.stringify(maybe)}${out.length ? `  ${out.join("; ")}` : ""}`);
}
for (let i = 0; i < jobs.length; i += 3) await Promise.all(jobs.slice(i, i + 3).map((c) => one(c).catch((e) => (n.unread++, console.log(`    ${c.id}: ${(e as Error).message}`)))));
console.log(`replaced ${n.gone}: ended ${n.ended}, asked ${n.askedRight}, STALE ${n.stale} | changed in part ${n.part}: asked ${n.partAsked} | still stand ${n.stands}: LOST ${n.lost}, asked for nothing ${n.idle} | not kept or no answer ${n.unread} | ${calls} calls, $${cost.toFixed(2)}`);
rmSync(scratch, { recursive: true, force: true });
