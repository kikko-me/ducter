// D1259: does the reading of a doubtful join (src/thing-ask.ts) ever hide something the person asked for? Every
// case is asked `tries` times; a part takes two answers that both say so, so what is counted is over every pair.
//   bun packages/core/eval/things/joins.ts [tries]      the made-up homes, results/joins.json
//   JOINS=<file> …                                      a list like it; writes beside that file only, never here
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { readThing, thingPrompt } from "../../src/thing-ask.ts";
import { HOMES, type JoinCase } from "./cases.ts";

const tries = Number(process.argv[2] ?? 6);
const real = process.env.JOINS;
const homes = real ? (JSON.parse(readFileSync(real, "utf8")) as typeof HOMES) : HOMES;
let cost = 0;
async function ask(prompt: string): Promise<boolean | undefined> {
  const p = Bun.spawn(["claude", "-p", "--model", "haiku", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", "", "--output-format", "json", "--system-prompt", "You answer with one line of JSON and nothing else. You never use tools."], { stdin: new Blob([prompt]), stdout: "pipe", stderr: "ignore", cwd: real ? dirname(real) : import.meta.dir });
  try {
    const j = JSON.parse(await new Response(p.stdout).text()) as { result: string; total_cost_usd?: number };
    cost += j.total_cost_usd ?? 0;
    return readThing(j.result);
  } catch {
    return undefined;
  }
}
const jobs = homes.flatMap((h) => h.joins.flatMap((c) => Array.from({ length: tries }, () => c)));
const said = new Map<JoinCase, (boolean | undefined)[]>();
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let c = jobs.shift(); c; c = jobs.shift()) {
    const x = await ask(thingPrompt(c));
    said.set(c, [...(said.get(c) ?? []), x]);
  }
}));
/** How often two askings both say part. */
const joined = (xs: (boolean | undefined)[]) => ((n) => (n * (n - 1)) / (xs.length * (xs.length - 1)))(xs.filter((x) => x === true).length);
const out = homes.map((h) => {
  const rows = h.joins.map((c) => ({ id: c.id, own: c.own, joined: Number(joined(said.get(c)!).toFixed(2)), said: said.get(c)!.map((x) => (x === undefined ? "?" : x ? "p" : "o")).join("") }));
  const own = rows.filter((r) => r.own);
  const parts = rows.filter((r) => !r.own);
  const sum = (xs: number[]) => Number(xs.reduce((a, b) => a + b, 0).toFixed(2));
  const score = { home: h.id, own: own.length, hidden: sum(own.map((r) => r.joined)), hiddenByOne: sum(own.map((r) => r.said.split("p").length - 1)) / tries, parts: parts.length, split: sum(parts.map((r) => 1 - r.joined)) };
  console.log(JSON.stringify(score));
  for (const r of rows) if (r.own ? r.joined > 0 : r.joined < 1) console.log("  ", r.own ? "HIDDEN" : "split", r.id, r.said);
  return { ...score, rows };
});
writeFileSync(real ? join(dirname(real), "joins-out.json") : join(import.meta.dir, "results", "joins.json"), `${JSON.stringify(out, null, 1)}\n`);
console.log(`$${cost.toFixed(2)}`);
