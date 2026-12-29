// D1199: which work a message goes to (src/straight-read.ts), asked of a real cheap model on made-up work.
//   bun packages/core/eval/straight/run.ts [runs=3] [model=gpt-6-luna]
// D-PENDING-ANSWER: also whether a message asks something (straight-answer.ts), and questions about Ducter's own words.
// Uses the signed-in `codex`, with no config, no plugin, no session kept. About a minute for three runs.
// A task that shouldn't have had the words is worse than Ducter having them: read "wrong" first.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addsQuestion, asksQuestion } from "../../src/straight-answer.ts";
import { DUCTER, WORK_SYSTEM, workPick, workPrompt, type WorkOption, type WorkTalk } from "../../src/straight-read.ts";

type Case = { name: string; works: WorkOption[]; text: string; want: string[]; said?: WorkTalk["said"]; shown?: WorkTalk["shown"]; reply?: WorkTalk["reply"]; asks?: "asks" | "both" | "no" };
const site: WorkOption[] = [
  { key: "A", title: "Redesign the booking page", now: "The new date picker is in; the page is at 390 and 1200" },
  { key: "B", title: "Independent review of the booking page", now: "2 findings: contrast, focus order" },
  { key: "C", title: "Test the booking page on Android", now: "Fold and tablet pass" },
  { key: "D", title: "Collect November receipts", now: "14 of 16 found" },
];
const app: WorkOption[] = [
  { key: "A", title: "独立复审记账 App 的首页和图表", now: "发现两处对比度不足" },
  { key: "B", title: "打磨记账 App 的首页、图表和导出", now: "新首页已出图" },
  { key: "C", title: "记账 App 0.9 发布", now: "等 CI" },
  { key: "D", title: "五月大阪行程", now: "机票有三个选择" },
];
const calm = [{ text: "Let's make the booking page feel calmer", to: "A and B" }];
const jian = [{ text: "首页要更简洁", to: "A and B" }];
// Ducter has just said something of its own about a piece of work under way, or that work itself has.
const advice = "Two things on the booking page are worth doing first: hold the room while they pay, and stop loading every photo at once. I'd start with the hold.";
const shown: WorkTalk["shown"] = [{ text: "The date picker is in.", about: "A", own: true }, { text: advice, about: "A" }];
const onAdvice = { shown, reply: { quote: advice, from: DUCTER }, said: calm };
const jianyi = "记账 App 有两处建议先改：导出前先对一遍总数，图表别每次都重画。我倾向先改导出。";
const shuo: WorkTalk["shown"] = [{ text: "新首页已经出图。", about: "B", own: true }, { text: jianyi, about: "B" }];
const CASES: Case[] = [
  { name: "look", works: site, said: calm, text: "The date picker should slide up from the bottom, and make the prices bigger.", want: ["A"] },
  { name: "review", works: site, said: calm, text: "For the review, also check it with a screen reader.", want: ["B"] },
  { name: "test", works: site, said: calm, text: "Did it pass on the tablet in landscape too?", want: ["C", DUCTER] },
  { name: "two matters", works: site, said: calm, text: "Drop the date picker idea, and send me the receipts you have.", want: [DUCTER] },
  { name: "everything", works: site, said: calm, text: "How is everything going?", want: [DUCTER] },
  { name: "new work", works: site, said: calm, text: "Can you find me a dentist for Tuesday?", want: [DUCTER] },
  { name: "看起来", works: app, said: jian, text: "首页的数字再大一点，下面的图表动画要更顺滑，不要一闪一闪的。", want: ["B"] },
  { name: "复审", works: app, said: jian, text: "复审的时候把深色模式也一起看了。", want: ["A"] },
  { name: "行程", works: app, said: jian, text: "太贵了，换成早班机看看", want: ["D"] },
  { name: "发布", works: app, said: jian, text: "发布先别急，等我看过再说", want: ["C"] },
  { name: "新的事", works: app, said: jian, text: "帮我把团队博客那篇草稿发布出去", want: [DUCTER] },
  { name: "规矩", works: app, said: jian, text: "以后这种小改动不用问我，直接做", want: [DUCTER] },
  // Questions on Ducter's own words: its to answer, with Reply pressed or without.
  { name: "explain, reply", works: site, ...onAdvice, text: "Can you explain? I didn't fully understand what the problems are.", want: [DUCTER], asks: "asks" },
  { name: "why, reply", works: site, ...onAdvice, text: "Why the hold first?", want: [DUCTER], asks: "asks" },
  { name: "explain, plain", works: site, shown, said: calm, text: "What do you mean by holding the room?", want: [DUCTER], asks: "asks" },
  { name: "展开说说", works: app, shown: shuo, reply: { quote: jianyi, from: DUCTER }, said: jian, text: "展开说说？没太看懂问题在哪", want: [DUCTER], asks: "asks" },
  { name: "为什么", works: app, shown: shuo, said: jian, text: "为什么你觉得导出更要紧？", want: [DUCTER], asks: "asks" },
  // On the same words, but the work has to be looked into, or changed.
  { name: "do it", works: site, ...onAdvice, text: "Yes, do both.", want: ["A"], asks: "no" },
  { name: "which photos", works: site, ...onAdvice, text: "Which photos does the page load right now, and how big are they?", want: ["A"], asks: "asks" },
  { name: "改导出", works: app, shown: shuo, reply: { quote: jianyi, from: DUCTER }, said: jian, text: "行，先改导出", want: ["B"], asks: "no" },
  // On the work's own words.
  { name: "its words", works: site, shown, reply: { quote: "The date picker is in.", from: "A" }, said: calm, text: "Does it work with the keyboard too?", want: ["A"], asks: "asks" },
  { name: "多大", works: app, said: jian, text: "首页现在字号是多少？", want: ["B"], asks: "asks" },
  { name: "both", works: site, said: calm, text: "Is the picker on the tablet layout as well? And make the buttons green.", want: ["A"], asks: "both" },
  { name: "correction", works: site, said: calm, text: "No, not blue. I said green for the book button.", want: ["A"], asks: "no" },
  { name: "polite", works: site, said: calm, text: "Could you make the prices a bit bigger?", want: ["A"], asks: "no" },
  { name: "两件", works: app, said: jian, text: "首页好了吗？好了的话把导出按钮挪到右上角", want: ["B"], asks: "both" },
  { name: "thanks", works: site, said: calm, text: "Lovely, thank you!", want: ["A", DUCTER], asks: "no" },
];
/** What the task says after Ducter answered "It is still loading the big ones; I can't say how many yet." */
const LATER: [string, "adds" | "no"][] = [
  ["The page loads 42 photos, 61 MB in all.", "adds"],
  ["I'm still counting the photos the page loads.", "no"],
  ["Running the next check now.", "no"],
  ["The buttons are green now.", "adds"],
];

const runs = Number(process.argv[2] ?? 3);
const model = process.argv[3] ?? "gpt-6-luna";
const cwd = mkdtempSync(join(tmpdir(), "ducter-straight-eval-"));
const got = new Map<string, string[]>();
let [right, wrong, at] = [0, 0, 0];
const jobs = CASES.flatMap((c) => Array.from({ length: runs }, () => c));
async function read(system: string, state: string): Promise<Record<string, unknown> | undefined> {
  const out = join(cwd, crypto.randomUUID());
  const p = Bun.spawn(["codex", "exec", "--ephemeral", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", "-s", "read-only", "-m", model, "--effort", "low", "-C", cwd, "-o", out, "-"], {
    stdin: new Blob([`${system}\n\nUse no tools.\n\n${state}`]),
    stdout: "ignore",
    stderr: "ignore",
  });
  await p.exited;
  const raw = await Bun.file(out).text().catch(() => "");
  try {
    return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  } catch {
    return undefined; // no answer: counted as none
  }
}
async function ask(c: Case) {
  const j = await read(WORK_SYSTEM, workPrompt({ works: c.works, said: c.said ?? [], shown: c.shown ?? [], ...(c.reply ? { reply: c.reply } : {}), text: c.text }));
  const pick = (j && workPick(j)) ?? "none";
  if (c.want.includes(pick)) right++;
  else if (pick !== DUCTER && pick !== "none") wrong++;
  got.set(c.name, [...(got.get(c.name) ?? []), pick]);
}
await Promise.all(Array.from({ length: 4 }, async () => { while (at < jobs.length) await ask(jobs[at++]!); }));
for (const c of CASES) console.log(`${c.name}: wants ${c.want.join(" or ")}, got ${got.get(c.name)!.join(" ")}`);
console.log(`right ${right} of ${jobs.length}, given to the wrong task ${wrong}`);

let [good, all] = [0, 0];
const small = async (name: string, q: ReturnType<typeof asksQuestion>, want: string) => {
  const pick = String((await read(q.system, q.state))?.pick ?? "none");
  all++, pick === want ? good++ : console.log(`${name}: wants ${want}, got ${pick}`);
};
const more = [
  ...CASES.filter((c) => c.asks !== undefined).map((c) => () => small(`asks, ${c.name}`, asksQuestion(c.text, c.reply?.quote), c.asks!)),
  ...LATER.map(([now, want]) => () => small(`adds, ${now}`, addsQuestion({ text: "Which photos does the page load, and how many? And make the buttons green.", told: "It is still going through the photos, so I can't say how many yet.", now }), want)),
];
at = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (at < more.length) await more[at++]!(); }));
console.log(`asks something, adds something: right ${good} of ${all}`);
