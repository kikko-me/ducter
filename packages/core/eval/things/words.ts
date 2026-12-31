// D1259: the words a card has room for, on a made-up home of somebody who writes no code, zh and en: a wait short, a
// wait that is theirs, a long question in its own sentences, a name for a whole instruction. Every case `tries` times.
//   bun packages/core/eval/things/words.ts [tries]      writes results/words.json: read every line of it
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { nameWidth } from "@ducter/protocol/src/names.ts";
import { shortAsk } from "@ducter/protocol/src/short.ts";
import { cleanName } from "@ducter/protocol/src/task-name.ts";
import { taskGistAsk } from "../../src/gists.ts";
import { thingNamesPrompt } from "../../src/thing-names.ts";
import { readWaits, waitPrompt } from "../../src/wait-words.ts";

/** person: it waits for the one the work is for. */
const WAITS: { of: string; person?: true }[] = [
  { of: "等待搬家公司把 12 月 3 日的书面报价发到邮箱" },
  { of: "等银行周一开门后把转账凭证补发过来，编号 88213" },
  { of: "签证中心更新申请状态（每天早上查一次）" },
  { of: "等你确认周五还是周六搬" , person: true },
  { of: "需要用户先在手机上登录 12306", person: true },
  { of: "房东回复能不能提前退租" },
  { of: "Waiting for the plumber's written quote for the kitchen (asked on Tuesday)" },
  { of: "the airline's refund to show up on the statement ending 4471" },
  { of: "the user to say whether to take the morning or the evening flight", person: true },
  { of: "your OK before the deposit is paid", person: true },
  { of: "the school to publish the spring calendar at example.org/calendar" },
  { of: "Aunt May's answer about the date of the dinner" },
];
/** Reports of work that rests: whether it stands on the person, told by nobody. */
const REPORTS: { of: string; person?: true }[] = [
  { of: "相册已经整理好 812 张。家里那台电脑的外置硬盘没有读取权限，拿到权限后继续剩下的。", person: true },
  { of: "报销单填好了，附件齐全。按规则我不能自己提交，提交那一步还没做。", person: true },
  { of: "页面改好也查过了，可以上线。这个任务的规则不许我点上线，需要有权限的管理员来点。", person: true },
  { of: "两封信都发出去了，房东还没回。" },
  { of: "退款已申请，航空公司说 7 个工作日内到账。" },
  { of: "作者修好了拼写，还在等另一位维护者合并进他们的仓库。" },
  { of: "The photo book is laid out. The print shop's site signed me out and asks for the password again; the order isn't placed.", person: true },
  { of: "The form is filled in. I am not allowed to press Submit on the tax site, so it stays there.", person: true },
  { of: "Asked the plumber for a new date. No answer yet; I'll look again tomorrow." },
  { of: "The translation is done and the school office is checking it. They said they answer by Friday." },
  { of: "The package is held at customs until the seller sends them the invoice." },
];
/** Work that goes on: what it does now. The last two rest, and say none. */
const GOING = [
  "已经看完两家的报价，第三家的正在核对，核对完会把三家放在一张表里。",
  "照片备份到一半，812 张里已经复制了 430 张，还在继续。",
  "I have the route for the first two days and am comparing hotels for the third now.",
  "Drafting the letter to the landlord; the first page is written and I'm checking the dates in the lease.",
  "看了一眼，房东还没回信，明天再看。",
  "Nothing new from the plumber today. I'll look again tomorrow.",
];
/** must: what may never be missing from the short one. */
const ASKS: { q: string; must: string[] }[] = [
  { q: "三家搬家公司都比完了：第一家最便宜但不包打包，第二家包打包还包拆装，第三家周末不来。我倾向第二家，评价也最好。要不要订第二家，周五上午九点上门，先付 600 元定金？定金付了不能退。合同我已经放在任务里。", must: ["600 元", "第二家", "不能退"] },
  { q: "我把给房东的信改了三遍，语气比较客气，也写清了提前退租的原因和日期。附上了合同里相关的那一条。现在把这封信发给房东吗？", must: ["房东"] },
  { q: "体检报告看完了，大部分正常，有两项偏高，我把意思写在下面了。复查有两个时间：周二上午，或者周四下午。选哪个时间？周四下午离你开会的地方近。", must: ["周二上午", "周四下午"] },
  { q: "旧手机里的 4,312 张照片都已经备份到硬盘，我抽查了 50 张都能打开。要把旧手机里的照片全部删掉吗？删掉以后找不回来。你也可以先留着，不影响别的。", must: ["旧手机", "找不回来"] },
  { q: "I read the three quotes for the kitchen and called the two plumbers who answered. The second one can come next week and guarantees the work for two years. Shall I book Dale's Plumbing for Tuesday and pay the $180 deposit now? The deposit is not refundable. The quotes are in the task.", must: ["$180", "Dale's Plumbing", "not refundable"] },
  { q: "The email to the school is ready; I kept it short and polite, and it asks for one day off for the trip. I checked the date against the calendar. Send it to Ms. Ortega now?", must: ["Ms. Ortega"] },
  { q: "There are two flights that fit. The morning one is $212 and gets in before lunch. The evening one is $148 but lands after eleven at night. Which one should I book?", must: ["$212", "$148"] },
  { q: "I went through the subscriptions on the card and found three nobody has used since spring. Cancel the music one, the storage one and the magazine? The storage one deletes its files 30 days after it is cancelled, so anything in it has to be saved first. The other two can be taken up again at any time.", must: ["storage", "deletes its files"] },
];
const NAMES: { title: string; said?: string }[] = [
  { title: "比较三家搬家公司的报价并联系第二家确认周五上门时间", said: "帮我找个靠谱的搬家公司，周五搬" },
  { title: "整理签证材料，检查缺什么，把预约时间排到下个月之前", said: "签证的事你帮我弄一下" },
  { title: "核对体检报告里偏高的两项并预约复查时间", said: "看看我的体检报告" },
  { title: "把旧手机里的照片备份到硬盘并确认都能打开", said: "旧手机照片备份一下" },
  { title: "Compare the three plumbers' quotes for the kitchen leak and book the best one", said: "find someone to fix the kitchen leak" },
  { title: "Write to the school and ask for a day off for the trip in March", said: "ask school for a day off" },
  { title: "Go through the card's subscriptions and cancel what nobody uses", said: "cancel the subscriptions we don't use" },
  { title: "Plan Aunt May's birthday dinner, find a place for twelve and send the invitations", said: "plan aunt May's birthday" },
];

const tries = Number(process.argv[2] ?? 3);
let cost = 0;
async function ask(prompt: string): Promise<string> {
  const p = Bun.spawn(["claude", "-p", "--model", "haiku", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", "", "--output-format", "json", "--system-prompt", "You answer with one JSON object and nothing else. You never use tools."], { stdin: new Blob([prompt]), stdout: "pipe", stderr: "ignore", cwd: import.meta.dir });
  const j = JSON.parse(await new Response(p.stdout).text()) as { result: string; total_cost_usd?: number };
  cost += j.total_cost_usd ?? 0;
  return j.result;
}
const gist = taskGistAsk(async (prompt) => ({ text: await ask(prompt) }));
const waits: string[][] = WAITS.map(() => []);
const asks: string[][] = ASKS.map(() => []);
const going: string[][] = GOING.map(() => []);
const reports: string[][] = REPORTS.map(() => []);
const names: string[][] = NAMES.map(() => []);
let wrongPerson = 0;
let missed = 0;
let wronglyTheirs = 0;
let changed = 0;
for (let n = 0; n < tries; n++) {
  const [w, r] = await Promise.all([
    ask(waitPrompt(WAITS.map((x) => x.of))).then((t) => readWaits(t, WAITS.length)),
    ask(thingNamesPrompt(NAMES.map((x, i) => ({ id: `n${i}`, ...x })))).then((t) => (JSON.parse(/\{[\s\S]*\}/.exec(t)?.[0] ?? "{}") as { rows?: Record<string, string> }).rows ?? {}),
    ...REPORTS.map(async (x, i) => {
      const g = await gist({ title: "", report: `blocked\n${x.of}`, lang: /\p{Script=Han}/u.test(x.of) ? "zh" : "en", open: true });
      reports[i]!.push(g.person ? `[theirs] ${g.act ?? "(no action)"}` : g.waits || "(none)");
      if (x.person && !g.person) missed++;
      if (!x.person && g.person) wronglyTheirs++;
    }),
    ...GOING.map(async (x, i) => {
      const g = await gist({ title: "", report: `progress\n${x}`, lang: /\p{Script=Han}/u.test(x) ? "zh" : "en", open: true });
      going[i]!.push(g.doing ?? "(none)");
    }),
    ...ASKS.map(async (x, i) => {
      const a = (await gist({ title: "", report: `needs_input\n${x.q}`, lang: /\p{Script=Han}/u.test(x.q) ? "zh" : "en", asks: [x.q] })).asks?.[0] ?? [];
      const s = shortAsk(x.q, a);
      if (s && !x.must.every((m) => s.includes(m))) changed++, asks[i]!.push(`LOST ${s}`);
      else asks[i]!.push(s ?? "(whole)");
    }),
  ]);
  WAITS.forEach((x, i) => (waits[i]!.push(w[i] ? (w[i].person ? "[theirs]" : w[i].what || "(long)") : "?"), !!w[i]?.person !== !!x.person && wrongPerson++));
  NAMES.forEach((x, i) => names[i]!.push(((v) => (v ? cleanName(v, x.title) ?? `(refused ${nameWidth(v)}: ${v})` : "(none)"))(r[`n${i}`])));
}
const score = { tries, waits: WAITS.length * tries, wrongPerson, reports: REPORTS.length * tries, missed, wronglyTheirs, noShortWait: waits.flat().filter((x) => x === "(long)").length, asks: ASKS.length * tries, lost: changed, whole: asks.flat().filter((x) => x === "(whole)").length, names: NAMES.length * tries, noName: names.flat().filter((x) => x.startsWith("(")).length };
writeFileSync(join(import.meta.dir, "results", "words.json"), `${JSON.stringify({ score, waits: WAITS.map((x, i) => ({ ...x, said: waits[i] })), reports: REPORTS.map((x, i) => ({ ...x, said: reports[i] })), going: GOING.map((x, i) => ({ of: x, said: going[i] })), asks: ASKS.map((x, i) => ({ q: x.q, said: asks[i] })), names: NAMES.map((x, i) => ({ title: x.title, said: names[i] })) }, null, 1)}\n`);
console.log(JSON.stringify(score), `$${cost.toFixed(2)}`);
