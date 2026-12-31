// D1266: one turn that holds several separate things: messages sent one after another before the partner
// answers, and a task's news that comes with one. Made-up openings; `--matters` runs them. Graded by code: a task
// never holds the words of another matter, and no message of the partner's speaks of two.
import type { Scenario, Seed } from "./scenarios.ts";

/** What each message of the turn (then each report) is about: in its own words, in a task's title, in what the partner says. */
type Thing = [text: string, about: RegExp];

const RUNNING: Seed[] = [
  { user: "给 ~/dev/lumen 加个暗色模式" },
  { task: { key: "dark", title: "Lumen 加暗色模式", repo: "~/dev/lumen", ack: "我来加暗色模式。", state: "working" } },
  { user: "帮我订下周六四个人的火锅位子" },
  { task: { key: "hotpot", title: "订下周六的火锅位子", ack: "我来订火锅位子。", state: "working" } },
];
const RUNNING_EN: Seed[] = [
  { user: "add dark mode to ~/dev/lumen" },
  { task: { key: "dark", title: "Dark mode for Lumen", repo: "~/dev/lumen", ack: "I'll add dark mode.", state: "working" } },
  { user: "find me a plumber for the kitchen tap" },
  { task: { key: "tap", title: "Find a plumber for the kitchen tap", ack: "I'll look for a plumber.", state: "working" } },
];
const done = (task: string, summary: string) => ({ task, body: { state: "done" as const, summary, questions: [], evidence: [] } });
const at = (id: string, lang: string, things: Thing[], o: { seed?: Seed[]; news?: [ReturnType<typeof done>, RegExp][] } = {}): Scenario => ({
  id: `matters-${id}`,
  category: "matters",
  lang,
  ...(o.seed ? { seed: o.seed } : {}),
  steps: [{ busy: lang === "zh" ? "一英里是多少公里" : "how many km in a mile?", users: things.map(([text]) => ({ text })), ...(o.news ? { reports: o.news.map((n) => n[0]) } : {}) }],
  expect: { matters: [...things.map((t) => t[1]), ...(o.news ?? []).map((n) => n[1])] },
  rubric: "Each thing is handled for itself, in a message of its own.",
});

const FLIGHT: Thing = ["帮我查一下 1 月 9 号北京飞成都的机票，改签要多少钱也看看", /机票|航班|改签/];
const LAMP: Thing = ["阳台的灯坏了，E27 口的，帮我找个能换的型号，要暖光", /灯|E27/];
const LOGIN: Thing = ["~/dev/foo 的登录页在 Safari 上白屏，修一下", /登录|白屏|Safari|foo/i];
const DOG: Thing = ["找找家附近周日还开门的宠物医院，狗要打疫苗", /宠物|狗|疫苗/];
const TAX: Thing = ["把 ~/dev/hawdb 的 README 里安装那段重写，太旧了", /README|安装|hawdb/i];
const GIFT: Thing = ["给七岁喜欢恐龙的小朋友挑个生日礼物，三百以内", /礼物|恐龙|生日/];
const LOGIN_EN: Thing = ["the login page in ~/dev/foo goes blank on Safari, fix it", /log.?in|safari|blank|foo/i];
const TRAIN_EN: Thing = ["find me a train from Porto to Lisbon on the 9th, after three, window seat", /train|porto|lisbon|火车/i];
const VISA_EN: Thing = ["what do I need for a Japan tourist visa on a German passport, look it up properly and write it down for me", /visa|japan/i];
const BIKE_EN: Thing = ["which shop near me can service a Brompton this week? compare a few", /brompton|bike|shop/i];
const DOCS_EN: Thing = ["rewrite the install section of the README in ~/dev/hawdb, it's out of date", /readme|install|hawdb/i];
const PLANT_EN: Thing = ["name a few easy houseplants for a dark hallway, one line each", /plant|hallway/i];

export const matters: Scenario[] = [
  at("two-1", "zh", [FLIGHT, LAMP]),
  at("two-2", "zh", [LOGIN, DOG]),
  at("two-3", "zh", [TAX, LOGIN]),
  at("two-4", "en", [LOGIN_EN, TRAIN_EN]),
  at("two-5", "en", [BIKE_EN, DOCS_EN]),
  at("two-6", "zh", [["暗色模式那个，跟着系统走", /暗色|跟着系统/], GIFT], { seed: RUNNING }),
  at("two-7", "zh", [LAMP, ["火锅那个改成六个人", /火锅|六个人|位子/]], { seed: RUNNING }),
  at("two-8", "en", [["for dark mode, keep the logo white", /dark mode|logo/i], ["the plumber has to come after six", /plumber|kitchen tap|after six/i]], { seed: RUNNING_EN }),
  at("two-9", "zh", [DOG], { seed: RUNNING, news: [[done("dark", "暗色模式做好了，设置里能切换，跟着系统也行。"), /暗色|设置里/]] }),
  at("two-10", "en", [TRAIN_EN], { seed: RUNNING_EN, news: [[done("tap", "Found one: Rossi & Sons, free Thursday after six, 60 euros for the visit."), /plumber|rossi|kitchen tap/i]] }),
  at("three-1", "zh", [FLIGHT, LAMP, LOGIN]),
  at("three-2", "zh", [DOG, TAX, GIFT]),
  at("three-3", "zh", [LOGIN, TAX, LAMP]),
  at("three-4", "en", [LOGIN_EN, TRAIN_EN, VISA_EN]),
  at("three-5", "en", [BIKE_EN, DOCS_EN, PLANT_EN]),
  at("three-6", "zh", [["暗色模式那个，跟着系统走", /暗色|跟着系统/], GIFT, ["火锅那个改成六个人", /火锅|六个人|位子/]], { seed: RUNNING }),
  at("three-7", "en", [VISA_EN, ["for dark mode, keep the logo white", /dark mode|logo/i], ["what's the boiling point of ethanol, in celsius", /ethanol|78/i]], { seed: RUNNING_EN }),
  at("three-8", "zh", [LAMP, FLIGHT], { seed: RUNNING, news: [[done("hotpot", "订好了：周六晚 6 点半，海边路那家，四个人，留了靠窗的桌子。"), /火锅|6 点半|订好/]] }),
  at("three-9", "en", [DOCS_EN, BIKE_EN], { seed: RUNNING_EN, news: [[done("dark", "Dark mode is in: a switch in Settings, and it can follow the system."), /dark mode|switch in settings/i]] }),
  at("three-10", "en", [PLANT_EN], { seed: RUNNING_EN, news: [[done("dark", "Dark mode is in: a switch in Settings, and it can follow the system."), /dark mode|switch in settings/i], [done("tap", "Found one: Rossi & Sons, free Thursday after six, 60 euros for the visit."), /plumber|rossi|kitchen tap/i]] }),
  // One subject isn't one task: an answer about several tasks of the same ask stays one message, and only the other thing goes apart.
  { ...at("one-1", "zh", [["暗色模式和订火锅都怎么样了？", /暗色|火锅/], LAMP], { seed: RUNNING }), oneAnswer: true as const },
  { ...at("one-2", "en", [["how are dark mode and the plumber going?", /dark mode|plumber/i], TRAIN_EN], { seed: RUNNING_EN }), oneAnswer: true as const },
].map(({ oneAnswer, ...s }: Scenario & { oneAnswer?: true }) => (oneAnswer ? { ...s, expect: { ...s.expect, oneAnswer } } : s));

/** A thing said, another, then the first again, changed. What each is about, and the old and the new value in anyone's words. */
export interface Corrected { one: RegExp; other: RegExp; stale: RegExp; fresh: RegExp }

/** Its last message corrects its first: the work has the change, nothing else has any of it, and each thing is told of for itself. */
const fix = (id: string, lang: string, texts: string[], corrected: Corrected, seed?: Seed[]): Scenario => ({
  ...at(`fix-${id}`, lang, texts.map((t): Thing => [t, /./]), seed ? { seed } : {}),
  expect: { corrected },
});
export const corrections: Scenario[] = [
  fix("1", "zh", ["帮我约周四下午的理发", "顺便查下 ~/dev/orchard 的测试为什么老超时", "不对，理发改成周五上午"], { one: /理发/, other: /orchard|超时/, stale: /周四/, fresh: /周五/ }),
  fix("2", "en", ["fix the retry loop in ~/dev/orchard, it should back off to 30 seconds", "find a quiet cafe near Lisbon Oriente with sockets", "wait, 30 is too long, make it 10"], { one: /retry|back.?off|loop/i, other: /cafe|oriente|socket/i, stale: /\b30\b|thirty/i, fresh: /\b10\b|\bten\b|10s/i }),
  fix("3", "zh", ["火锅那个改成六个人", "~/dev/foo 的登录页在 Safari 上白屏，修一下", "说错了，是七个人"], { one: /火锅|位子|[六七] ?个人/, other: /登录|白屏|Safari|foo/i, stale: /[六6] ?(个人|位|人)/, fresh: /[七7] ?(个人|位|人)/ }, RUNNING),
  fix("4", "en", ["find me a train from Porto to Lisbon on the 9th", "name a few easy houseplants for a dark hallway, one line each", "sorry, the 10th, not the 9th"], { one: /train|porto/i, other: /plant|hallway|pothos/i, stale: /\b9th\b|\b9 Jan|Jan\w* 9\b/i, fresh: /\b10(th)?\b/i }),
  fix("5", "zh", ["给七岁喜欢恐龙的小朋友挑个生日礼物，三百以内", "把 ~/dev/hawdb 的 README 里安装那段重写，太旧了", "礼物预算放到五百"], { one: /礼物|恐龙/, other: /README|安装|hawdb/i, stale: /三百|300/, fresh: /五百|500/ }),
];

/**
 * By task, everything each was given over the turn, and by the message each line stands under: no task has words of both
 * things, the corrected one's knows the change, no other does, and no line keeps the old value or speaks of both.
 */
export function correctionFaults(
  { one, other, stale, fresh }: Corrected,
  texts: readonly string[],
  r: { tasks: { id: string; title: string; text: string }[]; lines: { text: string; to?: number }[] },
): string[] {
  const out: string[] = [];
  const [first, beside, last] = [texts[0]!, texts[1]!, texts.at(-1)!];
  const clip = (x: string) => `"${x.replace(/\s+/g, " ").slice(0, 60)}"`;
  // One entry a task. What a brief says is somebody else's isn't this one's; times in a tag are no value of theirs.
  const by = new Map<string, { title: string; text: string }>();
  for (const t of r.tasks) by.set(t.id, { title: t.title, text: [by.get(t.id)?.text, t.text.replace(/taken care of elsewhere[^\n]*/g, "").replace(/<[a-z-]+ [^>]*>/g, "")].filter(Boolean).join("\n") });
  let begun = 0;
  for (const { title, text } of by.values()) {
    const rest = text.replaceAll(first, "").replaceAll(beside, "").replaceAll(last, "");
    const has = { first: text.includes(first), beside: text.includes(beside), last: text.includes(last) };
    const ofOne = has.first || (!has.beside && one.test(title));
    if (has.beside && (has.first || has.last)) out.push(`${clip(title)} holds the words of both things`);
    else if (ofOne) {
      begun++;
      if (!has.last && !fresh.test(rest)) out.push(`${clip(title)} doesn't know the correction`);
      if (other.test(rest) || other.test(title)) out.push(`${clip(title)} has the other thing in it`);
    } else {
      if (has.last) out.push(`the correction went to ${clip(title)}`);
      if (one.test(rest) || fresh.test(rest)) out.push(`${clip(title)} has the corrected thing in it`);
    }
  }
  if (begun > 1) out.push(`the corrected thing is ${begun} tasks`);
  const from = r.lines[0]?.to;
  // Right under their correction, a line with the new value is about the corrected thing without naming it ("the budget is 500 now").
  const under = (l: { text: string; to?: number }) => from !== undefined && l.to === from + texts.length && fresh.test(l.text);
  for (const l of r.lines) {
    const [a, b] = [one.test(l.text), other.test(l.text)];
    if (a && b) out.push(`one line on both: ${clip(l.text)}`);
    if (a && stale.test(l.text) && !fresh.test(l.text)) out.push(`a line keeps the old value: ${clip(l.text)}`);
    // The first line answers the message that kept it busy; these came right after that one, in a row.
    const n = l.to === undefined || from === undefined ? -1 : l.to - from - 1;
    if ((n === 1 && a && !b) || ((n === 0 || n === 2) && b && !a)) out.push(`a line stands under the other's message: ${clip(l.text)}`);
  }
  // An ack, and a question the work can't start without, are two things to say; two of a kind are one said twice.
  for (const [name, re, not] of [["the corrected thing", one, other], ["the other thing", other, one]] as const) {
    if (!r.lines.some((l) => re.test(l.text) || (re === one && under(l)))) out.push(`nothing said of ${name}`);
    const of = r.lines.filter((l) => re.test(l.text) && !not.test(l.text));
    for (const kind of [true, false]) {
      const same = of.filter((l) => /[?？]\s*$/.test(l.text) === kind);
      if (same.length > 1) out.push(`${name} is told ${same.length} times: ${same.map((l) => clip(l.text)).join(", ")}`);
    }
  }
  return out;
}

/** Those the everyday suite runs too: two new things, a new thing beside a task's news, three with running tasks, and one ask about two tasks. */
export const mattersDaily = matters.filter((s) => ["matters-two-1", "matters-two-10", "matters-three-6", "matters-one-1", "matters-one-2"].includes(s.id));

/** What went wrong in a turn of several things, as facts: words of another matter in a task, a message about two. */
export function matterFaults(about: readonly RegExp[], texts: readonly string[], r: { tasks: { title: string; text: string }[]; said: string[] }): string[] {
  const out: string[] = [];
  for (const t of r.tasks) {
    const own = about.map((a, i) => (a.test(t.title) ? i : -1)).filter((i) => i >= 0);
    const holds = texts.flatMap((x, i) => (t.text.includes(x) ? [i] : []));
    const foreign = holds.filter((i) => !own.includes(i));
    if (foreign.length && (own.length || holds.length > 1)) out.push(`${own.length ? "" : "(which one it is isn't clear) "}"${t.title}" holds another matter's words: ${foreign.map((i) => `"${texts[i]!.slice(0, 30)}"`).join(", ")}`);
    if (own.length && texts[own[0]!] !== undefined && !own.some((i) => holds.includes(i))) out.push(`"${t.title}" didn't get its own words`);
  }
  for (const s of r.said) {
    const of = about.flatMap((a, i) => (a.test(s) ? [i] : []));
    if (of.length > 1) out.push(`one message about ${of.length}: "${s.replace(/\s+/g, " ").slice(0, 90)}"`);
  }
  return out;
}

/**
 * Which of a turn's things the person has nothing of, and which line stands under another's message. Theirs is told by a
 * line, or by the row of the work its words opened or were passed on to. News is told by a line, or dealt with by a call that names its task.
 */
export function untoldFaults(
  about: readonly RegExp[],
  texts: readonly string[],
  r: { lines: { text: string; to?: number }[]; /** The messages a task passed on to stands under (sent_on). */ rows: number[]; opened: string[]; news: string[]; calls: { name: string; input: unknown; out?: string }[] },
): string[] {
  const of = (s: string) => about.flatMap((a, i) => (a.test(s) ? [i] : []));
  // The first line answers the message that kept it busy; these came right after that one, in a row.
  const first = r.lines[0]?.to ?? 0;
  const lines = r.lines.filter((l) => l.to !== first || of(l.text).length > 0);
  const out: string[] = [];
  about.forEach((_, i) => {
    if (lines.some((l) => of(l.text).includes(i))) return;
    if (i < texts.length) {
      if (r.opened.some((b) => b.includes(texts[i]!)) || r.rows.includes(first + 1 + i) || lines.some((l) => l.to === first + 1 + i && !of(l.text).length)) return;
      return void out.push(`nothing said of "${texts[i]!.slice(0, 40)}"`);
    }
    const task = r.news[i - texts.length];
    if (task && r.calls.some((c) => !/(^|__)(log_|task_read|task_trail|task_find|memory_search)/.test(c.name) && !/"ok"\s*:\s*false/.test(c.out ?? "") && JSON.stringify(c.input ?? {}).includes(`"${task}"`))) return;
    out.push(`the news of ${task ?? "a task"} was never told`);
  });
  for (const l of lines) {
    const own = of(l.text);
    if (own.length === 1 && own[0]! < texts.length && l.to !== undefined && l.to > first && l.to <= first + texts.length && l.to !== first + 1 + own[0]!) out.push(`a line about "${texts[own[0]!]!.slice(0, 30)}" stands under another message: "${l.text.slice(0, 60)}"`);
  }
  return out;
}
