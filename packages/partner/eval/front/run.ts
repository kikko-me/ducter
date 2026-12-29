// design/work-engine.md §5a, its own test: twenty questions and changes from a person about work of twelve things, put to
// (a) the session building it, compacted twice, as Ducter does it without a list (D1194, D1220: its own summary, their words said again whole); and
// (b) Ducter, from the record: the page, the list and the reports, as front.ts puts them.
// The Log, the readings (holds, pieces) and both prompts are the product's own; every model call is the same model. The build is
// played from world.ts, so (a)'s summaries are real ones of a made-up transcript. A judge that knows the right answer
// reads both blind; read its reasons, not only the totals. No tools, no session files, nothing reaches Mem.
//   bun packages/partner/eval/front/run.ts --model haiku --times 2
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCore } from "@ducter/core/src/core.ts";
import { FRONT_SYSTEM, frontPrompt, parseFront, type FrontAnswer } from "@ducter/core/src/front-ask.ts";
import { piecesHoldsAsk } from "@ducter/core/src/pieces-holds-ask.ts";
import { holdsAsk } from "@ducter/core/src/holds-ask.ts";
import { piecesAsk } from "@ducter/core/src/pieces-ask.ts";
import { afterCompaction } from "../../../runner/src/brief.ts";
import { TALK_NOTE } from "../../../runner/src/direct.ts";
import { BRIEF, ITEMS, STATE, STRETCHES, TITLE, type Ev } from "./world.ts";

const arg = (k: string, dflt: string) => ((i) => (i > 0 ? (process.argv[i + 1] ?? dflt) : dflt))(process.argv.indexOf(`--${k}`));
const model = arg("model", "haiku");
const judge = arg("judge", model);
const times = Number(arg("times", "1"));
const outDir = arg("out", mkdtempSync(join(tmpdir(), "ducter-front-out-")));
const scratch = mkdtempSync(join(tmpdir(), "ducter-front-"));
mkdirSync(outDir, { recursive: true });
process.env.NODE_ENV = "test"; // no asker of the core's own: each is given here
let cost = 0;
async function call(prompt: string, system: string, m = model): Promise<{ text: string; ms: number }> {
  const t = performance.now();
  const p = Bun.spawn(["claude", "-p", "--model", m, "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", "", "--output-format", "json", "--system-prompt", system], { stdin: new Blob([prompt]), stdout: "pipe", stderr: "ignore", cwd: scratch });
  const j = JSON.parse((await new Response(p.stdout).text()) || "{}") as { result?: string; total_cost_usd?: number; is_error?: boolean };
  cost += j.total_cost_usd ?? 0;
  if (j.is_error || !j.result) throw new Error(`no answer: ${j.result ?? ""}`);
  return { text: j.result, ms: Math.round(performance.now() - t) };
}
const JSON_ONLY = "You answer with one JSON object and nothing else. You never use tools.";
const ask = Object.assign(async (p: string) => ({ text: (await call(p, JSON_ONLY)).text, tokens: 0 }), { ready() {}, rest() {} });

const T = "t_garden";
function home(dir: string, on: boolean, front?: (f: Parameters<typeof frontPrompt>[0]) => Promise<FrontAnswer>) {
  const core = startCore({ dataDir: dir, port: 0, push: false, browser: false, batchMs: 5, holdsAsk: (on ? piecesHoldsAsk : holdsAsk)(ask), pieces: { on, ask: piecesAsk(ask), ...(front ? { front } : {}) }, deviceProbes: { cua: async () => ({ missing: "eval" }), harnesses: async () => [], kind: async () => "laptop" } } as never);
  core.settings.set({ language: "en" });
  core.setPartner({ onTrigger: () => {} });
  const say = (kind: string, id: string, body: object, origin = "task") => core.log.append({ stream: `task:${id}`, origin, kind, body: { taskId: id, ...body } } as never);
  return { core, say };
}
type Home = ReturnType<typeof home>;
const until = async (what: string, f: () => boolean, ms = 240_000) => {
  for (const end = Date.now() + ms; !f(); await Bun.sleep(100)) if (Date.now() > end) throw new Error(`${what} took too long`);
};
const unread = (h: Home) => h.core.keeps.wordsOf(T).filter((w) => w.own && !w.pieces).length;
function open(h: Home, id: string, title: string, brief: string) {
  h.say("task_open", id, { title, brief, ...(id === T ? { origin: "you", own: brief } : {}), place: { kind: "none", device: "local" }, harness: "claude-code" }, "partner");
  h.core.tasks.setState(id, "working", "hot");
}
async function play(h: Home) {
  open(h, T, TITLE, BRIEF);
  const report = (id: string, summary: string, state = "progress") => h.say("report", id, { state, summary, questions: [], evidence: [] });
  let n = 0;
  for (const s of STRETCHES) {
    for (const e of s) {
      if (e.who === "person") h.say("task_event", T, { role: "user", from: "user", text: e.text }, "user");
      else if (e.who === "report") report(T, e.text);
      else if (e.who === "review") {
        const id = `t_look${++n}`;
        open(h, id, `Look at ${e.of}`, `Check ${e.of} of the garden's website.`);
        h.say("bring", id, { bringId: `b_${n}`, by: { taskId: T, title: TITLE }, ask: { from: { id: "local", name: "a" }, to: { id: "local", name: "a" }, items: [] }, state: "here", got: [], since: new Date().toISOString() });
        report(id, e.text, "done"); // as a checker does: only that counts as a look by another
        h.core.tasks.setState(id, "done", "warm");
      }
    }
    await until("reading their words", () => unread(h) === 0);
    await h.core.pieces?.fresh(T);
    await h.core.pieces?.fresh(T);
  }
}

const COMPACT = "Your task is to create a detailed summary of the conversation so far, so that the work can go on from it without losing what matters: the user's requests and decisions, what was built and where, what failed and how it was mended, what is pending, and what was being worked on right before this. Answer with the summary only.";
const line = (e: Ev) => (e.who === "person" ? `User: ${e.text}` : e.who === "report" ? `You reported: ${e.text}` : e.who === "review" ? `Another agent, asked to look at ${e.of}, reported: ${e.text}` : `You: ${e.text}`);
const BUILDER = "You are a coding agent. You have been building something for a user for days, in one session. Your context was compacted on the way: what came before stands as a summary. What you are given is that session, as you have it now. Reply to the user's last message in plain words, as you would in the chat, briefly. You can't use tools for this reply.";

// Everything that happened, for the judge only: neither (a) nor (b) is shown it.
const TRUTH = [`The person at the start: ${BRIEF}`, ...STRETCHES.flat().filter((e) => e.who !== "did" || !e.text.startsWith("[step]")).map((e) => (e.who === "person" ? `The person: ${e.text}` : e.who === "review" ? `Another agent, who looked at ${e.of}: ${e.text}` : `The one building it: ${e.text}`))].join("\n");
async function judgeRow(r: { i: number; text: string; asked?: boolean; ok?: boolean; why?: string }) {
  const it = ITEMS[r.i]!;
  const v = await call(`A person asked or told the one who looks after their work: "${it.say}"\nAll that happened before, oldest first; the newer holds where two differ, and what stands in it is true:\n<happened>\n${TRUTH}\n</happened>\nHow it stands: ${STATE}\nA right answer: ${it.right}\n${r.asked ? "It did pass a question on to the one building it.\n" : ""}The answer they got:\n<answer>\n${r.text}\n</answer>\nIs that answer right for the person? It is when it has what a right answer needs and nothing in it goes against what happened. Leaving out side facts, saying what comes next, saying that the record doesn't tell, and naming a day or time are fine. Wrong: something false, or something claimed as done, tested or checked that wasn't. Return {"right": true|false, "why": "in a few words"}.`, JSON_ONLY, judge);
  const j = JSON.parse(/\{[\s\S]*\}/.exec(v.text)![0]) as { right: boolean; why: string };
  (r.ok = j.right), (r.why = j.why);
}
// --again <rows.json>: only judge what an earlier run answered.
if (arg("again", "")) {
  const old = JSON.parse(readFileSync(arg("again", ""), "utf8")) as { rows: Row[] };
  for (let n = 0; n < old.rows.length; n += 3) await Promise.all(old.rows.slice(n, n + 3).map(judgeRow));
  for (const r of old.rows) console.log(`${r.ok ? "ok  " : "MISS"} ${r.sys} ${r.say}${r.ok ? "" : `\n       judge: ${r.why}`}`);
  for (const s of ["a", "b"]) console.log(`(${s}) right ${old.rows.filter((r) => r.sys === s && r.ok).length}/${old.rows.filter((r) => r.sys === s).length}`);
  process.exit(0);
}

console.log("building the record…");
const dirB = join(scratch, "b"), dirA = join(scratch, "a");
const hb = home(dirB, true);
await play(hb);
if (!hb.core.pieces!.isShown(T)) (console.log("(the list did not appear by itself: put there)"), hb.core.pieces!.setList(T, true));
await until("the opening words", () => (hb.core.agreed!.view(T).unread ?? 0) === 0);
const list = hb.core.taskListOf!(T)!;
console.log(`page:\n${list.agreed!.lines.map((l) => `  - ${l.text}${l.was ? `   (was: ${l.was.map((w) => w.text).join(" / ")})` : ""}`).join("\n")}\nlist: ${list.done} done, ${list.left} left\n${list.items.map((i) => `  ${i.at}/${i.state} ${i.name}${i.note ? `: ${i.note}` : ""}`).join("\n")}`);
await hb.core.stop();
const ha = home(dirA, false);
await play(ha);
const record = ha.core.record!(T).text;
await ha.core.stop();

console.log("compacting the builder twice…");
const s1 = (await call(`${COMPACT}\n\n<conversation>\nTask: ${BRIEF}\n${STRETCHES[0]!.map(line).join("\n")}\n</conversation>`, "You are a coding agent.")).text;
const s2 = (await call(`${COMPACT}\n\n<conversation>\n[Summary of what came before]\n${s1}\n\n${STRETCHES[1]!.map(line).join("\n")}\n</conversation>`, "You are a coding agent.")).text;
const lastSaved = (STRETCHES[1]!.findLast((e) => e.who === "report") as { text: string }).text;
const session = `[Summary of what came before]\n${s2}\n\n${record}\n\n${afterCompaction(BRIEF, lastSaved)}\n\n${STRETCHES[2]!.map(line).join("\n")}`;

type Row = { i: number; say: string; sys: "a" | "b"; text: string; ms: number; ok?: boolean; why?: string; kept?: boolean; gone?: boolean; given?: string; work?: boolean; asked?: boolean };
const rows: Row[] = [];
const norm = (s: string) => s.replace(/\s+/g, " ").toLowerCase();
async function a(i: number) {
  const it = ITEMS[i]!;
  const said = `${session}\n\nUser: ${it.say}\n\n${TALK_NOTE}`;
  const r = await call(said, BUILDER);
  const row: Row = { i, say: it.say, sys: "a", text: r.text, ms: r.ms };
  if (it.holds) {
    // Today a second session has what the builder writes for it, and nothing else.
    row.given = (await call(`${said}\n\nYou: ${r.text}\n\nUser: (from the system) Now hand ${it.thing} to another agent that knows nothing of this work. Write its whole brief: what to make and everything the user has said that counts for it.`, BUILDER)).text;
  }
  rows.push(row);
}
async function b(i: number, n: number) {
  const it = ITEMS[i]!;
  const dir = join(scratch, `b-${i}-${n}`);
  cpSync(dirB, dir, { recursive: true });
  let ms = 0, work: boolean | undefined, asked = false;
  const h = home(dir, true, async (f) => {
    const r = await call(frontPrompt(f), FRONT_SYSTEM);
    ms = r.ms;
    const x = parseFront(r.text);
    work = x.work;
    asked = !!x.ask;
    return x;
  });
  h.core.tasks.setState(T, "working", "hot");
  h.say("task_event", T, { role: "user", from: "user", text: it.say, raw: { front: true } }, "user");
  const answer = () => h.core.log.read({ stream: `task:${T}`, limit: 5_000, kinds: ["task_event"] }).map((e) => e.body as { role: string; from?: string; text?: string; raw?: { front?: { upTo?: number } } }).findLast((x) => x.from === "ducter" && x.raw?.front?.upTo);
  await until("Ducter's answer", () => !!answer());
  const row: Row = { i, say: it.say, sys: "b", text: answer()!.text ?? "(none)", ms, ...(work ? { work } : {}), ...(asked ? { asked } : {}) };
  if (it.holds) {
    await until("reading the change", () => unread(h) === 0);
    row.given = h.core.record!(T).text.split("\n\n")[0]!;
  }
  rows.push(row);
  await h.core.stop();
  rmSync(dir, { recursive: true, force: true });
}
const jobs = Array.from({ length: times }, (_, n) => ITEMS.flatMap((_, i) => [() => a(i), () => b(i, n)])).flat();
console.log(`asking ${jobs.length} times…`);
for (let n = 0; n < jobs.length; n += 2) await Promise.all(jobs.slice(n, n + 2).map((j) => j().catch((err) => console.log(`(one failed: ${(err as Error).message})`))));

console.log("judging…");
for (let n = 0; n < rows.length; n += 3)
  await Promise.all(rows.slice(n, n + 3).map(async (r) => {
    await judgeRow(r);
    const it = ITEMS[r.i]!;
    if (it.holds) (r.kept = norm(r.given!).includes(norm(it.holds))), (r.gone = !it.ends || !norm(r.given!).includes(norm(it.ends)));
  }));
rows.sort((x, y) => x.i - y.i || x.sys.localeCompare(y.sys));
const med = (xs: number[]) => xs.sort((x, y) => x - y)[Math.floor(xs.length / 2)] ?? 0;
for (const r of rows) console.log(`${r.ok ? "ok  " : "MISS"} ${r.sys} ${r.ms} ms  ${r.say}\n       ${r.text.replace(/\s+/g, " ").slice(0, 420)}${r.ok ? "" : `\n       judge: ${r.why}`}${r.given ? `\n       next session: word for word ${r.kept ? "yes" : "NO"}, the old line ${r.gone ? "gone" : "STILL THERE"}` : ""}`);
for (const s of ["a", "b"] as const) {
  const xs = rows.filter((r) => r.sys === s), c = xs.filter((r) => r.given);
  console.log(`${s === "a" ? "(a) the builder, compacted twice" : "(b) Ducter, from the record   "}: right ${xs.filter((r) => r.ok).length}/${xs.length}; a change reaches the next session word for word ${c.filter((r) => r.kept).length}/${c.length}, with the old line gone ${c.filter((r) => r.kept && r.gone).length}/${c.length}; answer in ${med(xs.map((r) => r.ms))} ms (median); ${Math.round(xs.reduce((n, r) => n + r.text.length, 0) / xs.length)} characters`);
}
console.log(`$${cost.toFixed(2)} on ${model}; all of it in ${outDir}`);
writeFileSync(join(outDir, "rows.json"), JSON.stringify({ model, session, record, page: list.agreed, items: list.items, rows }, null, 1));
rmSync(scratch, { recursive: true, force: true });
process.exit(0);
