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

/** Its last message corrects its first: the work has both, and each thing is told of once. */
const fix = (id: string, lang: string, texts: string[], corrected: [RegExp, RegExp], seed?: Seed[]): Scenario => ({
  ...at(`fix-${id}`, lang, texts.map((t): Thing => [t, /./]), seed ? { seed } : {}),
  expect: { corrected },
});
export const corrections: Scenario[] = [
  fix("1", "zh", ["帮我约周四下午的理发", "顺便查下 ~/dev/orchard 的测试为什么老超时", "不对，理发改成周五上午"], [/理发/, /orchard|超时/]),
  fix("2", "en", ["fix the retry loop in ~/dev/orchard, it should back off to 30 seconds", "find a quiet cafe near Lisbon Oriente with sockets", "wait, 30 is too long, make it 10"], [/retry|back.?off|loop/i, /cafe|oriente|socket/i]),
  fix("3", "zh", ["火锅那个改成六个人", "~/dev/foo 的登录页在 Safari 上白屏，修一下", "说错了，是七个人"], [/火锅|位子|[六七] ?个人/, /登录|白屏|Safari|foo/i], RUNNING),
  fix("4", "en", ["find me a train from Porto to Lisbon on the 9th", "name a few easy houseplants for a dark hallway, one line each", "sorry, the 10th, not the 9th"], [/train|porto/i, /plant|hallway|pothos/i]),
  fix("5", "zh", ["给七岁喜欢恐龙的小朋友挑个生日礼物，三百以内", "把 ~/dev/hawdb 的 README 里安装那段重写，太旧了", "礼物预算放到五百"], [/礼物|恐龙/, /README|安装|hawdb/i]),
];

/** The corrected work has both messages' words, and no other work has the correction; neither thing is told of, or asked about, twice. */
export function correctionFaults([one, other]: readonly [RegExp, RegExp], texts: readonly string[], r: { work: string[]; lines: string[] }): string[] {
  const out: string[] = [];
  const last = texts.at(-1)!;
  // Nothing at work on it yet, and a line about it (it asked which salon, or answered): the correction is in what was said.
  const begun = r.work.some((w) => w.includes(texts[0]!));
  if (!r.work.some((w) => w.includes(last)) && (begun || !r.lines.some((l) => one.test(l)))) out.push(`no task got the correction "${last.slice(0, 40)}"`);
  const beside = texts.slice(1, -1).find((x) => other.test(x) && r.work.some((w) => w.includes(last) && w.includes(x)));
  if (beside) out.push(`the correction went into the work of "${beside.slice(0, 40)}"`);
  for (const [name, re, not] of [["the corrected thing", one, other], ["the other thing", other, one]] as const) {
    const of = r.lines.filter((l) => re.test(l) && !not.test(l));
    if (!r.lines.some((l) => re.test(l))) out.push(`nothing said of ${name}`);
    if (of.length > 1) out.push(`${name} is told ${of.length} times: ${of.map((l) => `"${l.replace(/\s+/g, " ").slice(0, 60)}"`).join(", ")}`);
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
