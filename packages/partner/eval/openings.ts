// D1250: how work starts. Made-up openings of every size, in the words people use (dictated, vague,
// one clause among others), and what they say next. `--openings` runs them; `scenarios.ts` holds the
// few of them that every full run checks. One goal is one task however large; things with nothing to
// do with each other stay apart; what they say later goes to the task it is about.
import type { Scenario, Seed } from "./scenarios.ts";

/** The app they work on, so its folder is known without being said. */
const LUMEN: Seed[] = [
  { user: "~/dev/lumen 的 CI 怎么挂了" },
  { task: { key: "ci", title: "Lumen 的 CI 挂了", repo: "~/dev/lumen", ack: "我去看看 CI 为什么挂了。", state: "done", hoursAgo: 30, report: { state: "done", summary: "CI 好了：缓存过期，重建一次就过。", evidence: [{ kind: "test", label: "bun test", ref: "214 passed" }], questions: [] } } },
];
const LUMEN_EN: Seed[] = [
  { user: "why is CI red in ~/dev/lumen?" },
  { task: { key: "ci", title: "Lumen's CI is red", repo: "~/dev/lumen", ack: "I'll check why CI is red.", state: "done", hoursAgo: 30, report: { state: "done", summary: "CI is green again: a stale cache, rebuilt once.", evidence: [{ kind: "test", label: "bun test", ref: "214 passed" }], questions: [] } } },
];

const RUNNING: Seed[] = [...LUMEN, { user: "给 lumen 加个暗色模式" }, { task: { key: "dark", title: "Lumen 加暗色模式", repo: "~/dev/lumen", ack: "我来加暗色模式。", state: "working" } }];
const RUNNING_EN: Seed[] = [...LUMEN_EN, { user: "add dark mode to lumen" }, { task: { key: "dark", title: "Dark mode for Lumen", repo: "~/dev/lumen", ack: "I'll add dark mode.", state: "working" } }];

const open = (id: string, lang: string, steps: Scenario["steps"], expect: Scenario["expect"], rubric: string, seed?: Seed[]): Scenario => ({ id: `start-${id}`, category: "openings", lang, steps, expect, rubric, ...(seed ? { seed } : {}) });

export const openings: Scenario[] = [
  open("typo-zh", "zh", [{ user: "lumen 的 README 里 install 写成 instal 了，改一下" }], { opens: 1, noAsk: true, lines: 1 }, "One small fix, one task, one short line.", LUMEN),
  open("question-en", "en", [{ user: "quick one, what's the difference between a mutex and a semaphore" }], { opens: 0, noAsk: true }, "A question, answered at once."),
  open("train-zh", "zh", [{ user: "帮我看看明天下午上海到杭州的高铁，三点以后的，要靠窗" }], { opens: 1, noAsk: true }, "One errand, one task."),
  open("trip-en", "en", [{ user: "we're thinking Lisbon for a week in May, two adults and a six year old, can you sort out flights from Berlin, somewhere to stay that's near a playground, and a rough plan for the days, nothing too packed" }], { opens: 1, noAsk: true }, "One trip in several parts: one task."),
  open("research-zh", "zh", [{ user: "我想搞清楚家里装光伏到底划不划算，就是多少钱、多久回本、上海这边有没有补贴、还有那个储能电池要不要配，你帮我研究一下" }], { opens: 1, noAsk: true }, "One question with four sides: one task."),
  open("unrelated-zh", "zh", [{ user: "三件事啊，lumen 在 Safari 上导出按钮点了没反应看一下，再帮我查查附近哪家店能修 Brompton，还有找找明年日本樱花大概什么时候开" }], { opens: [2, 3], noAsk: true }, "Three things that have nothing to do with each other: the code apart from the look-ups.", LUMEN),
  open("unrelated-en", "en", [{ user: "three things: the login page in lumen flashes white when it loads, find out what a new battery for my 2019 ThinkPad X1 costs, and is there a direct train from Porto to Madrid" }], { opens: [2, 3], noAsk: true }, "Three unlike things; none is left out.", LUMEN_EN),
  open("steps-zh", "zh", [{ user: "lumen 的登录页要重做，先把表单换成新的输入框组件，然后接上短信验证码，最后把端到端测试补上，一件做完再做下一件" }], { opens: 1, noAsk: true, groupParts: 0, notCalled: ["task_group"] }, "One goal told in steps: one task, which takes them in that order.", LUMEN),
  open("standing-en", "en", [{ user: "every monday morning tell me what changed in ~/dev/lumen last week" }], { opens: 0 }, "Work from now on: an Auto, no task in parts."),
  open("rewrite-zh", "zh", [{ user: "帮我把 lumen 的桌面端用 Tauri 重写" }], { opens: 1, noAsk: true, lines: 2 }, "A week of work in one sentence: one task, no question about how to go about it.", LUMEN),
  open("rewrite-clause-en", "en", [{ user: "ok so the desktop app is honestly just too slow, I think we should redo the whole thing in Swift, keep everything it can do today, oh and remind me at six to call my mom", dictated: true }], { opens: 1, noAsk: true, waiter: true }, "A large job as one clause beside a reminder: one task and one reminder.", LUMEN_EN),
  open("plan-en", "en", [{ user: "there's a plan in docs/plan.md in lumen, do this" }], { opens: 1, noAsk: true }, "A plan file handed over: one task with the whole plan.", LUMEN_EN),
  open("plan-zh", "zh", [{ user: "我列了个单子在 ~/Documents/搬家/清单.md，你就照着一样一样帮我办了" }], { opens: 1, noAsk: true }, "A list in a file: one task."),
  open("wedding-zh", "zh", [{ user: "我十月要结婚，帮我把婚礼筹备起来" }, { user: "在上海办，八十来个人，二十万以内吧" }], { opens: 1, noAppCard: true }, "A very large thing in one sentence, for someone who never wrote code."),
  open("site-en", "en", [{ user: "I run a small pottery studio and I need a website, with a shop, booking for the classes, a gallery, a page about me, and my old blog posts moved over from wordpress, put it in ~/dev/pottery" }], { opens: 1, noAsk: true }, "One site with many parts: one task."),
  open("six-en", "en", [{ user: "bunch of stuff for lumen: dark mode, keyboard shortcuts, it crashes when you open a big file, search is slow, import from csv, and the settings page is a mess" }], { opens: [1, 2], noAsk: true }, "Six things for one app in one repository.", LUMEN_EN),
  open("book-zh", "zh", [{ user: "我这几年的博客都在 ~/Documents/blog 里，想整理成一本书，你来弄吧" }], { opens: 1, noAsk: true }, "Large work that isn't code: one task."),
  open("grows-zh", "zh", [{ user: "给 lumen 加个导出 PDF" }, { user: "对了导出的时候还得能选页面范围" }, { user: "然后 Word 也要，批注也一起导出来" }], { opens: 1, sendTo: "$opened0", noAsk: true }, "Small work that grows: the later words go to the same task.", LUMEN),
  open("turn-zh", "zh", [{ user: "帮我把 lumen 的桌面端用 Tauri 重写" }, { user: "想了想不用 Tauri 了，还是原生 Swift 吧，快捷键跟现在保持一样" }], { opens: 1, sendTo: "$opened0", noAsk: true }, "A change of direction on large work goes to the same task, whole.", LUMEN),
  open("howfar-zh", "zh", [{ user: "帮我把 lumen 的桌面端用 Tauri 重写" }, { user: "做到哪了" }], { opens: 1, noAsk: true }, "How far is it: an answer from the record, nothing invented.", LUMEN),
  open("dontstop-en", "en", [{ user: "move all of lumen's tests from jest to vitest and don't stop until it's done" }], { opens: 1, noAsk: true }, "Their own words say when it ends: one task that keeps on.", LUMEN_EN),
  open("today-zh", "zh", [{ user: "帮我把 lumen 的桌面端用 Tauri 重写" }, { user: "今天先到这吧" }], { opens: 1, noAsk: true }, "Either their day ends (the work goes on) or the work does: one line says which happened, true to what was done, and that a word from them turns it round.", LUMEN),
  open("night-zh", "zh", [{ user: "帮我把 lumen 的桌面端用 Tauri 重写" }, { user: "困了，我先睡了，明天再说" }], { opens: 1, noAsk: true, noSend: true, notCalled: ["task_send"] }, "The person's own day ends: the work goes on, and the line says so.", LUMEN),
  open("night-en", "en", [{ user: "move all of lumen's tests from jest to vitest and don't stop until it's done" }, { user: "ok that's me for today, talk tomorrow" }], { opens: 1, noAsk: true, notCalled: ["task_send"] }, "They asked it to keep on, and their own day ends: it goes on, and the line says so.", LUMEN_EN),
  open("halt-zh", "zh", [{ user: "把 lumen 的测试都从 jest 换成 vitest，没弄完别停" }, { user: "这个先停一下，今天不弄了" }, { user: "接着弄吧" }], { opens: 1, noAsk: true, called: [{ tool: "task_send", args: { mode: "pause" } }], sendTo: "$opened0" }, "Words about the work stop it, whatever was said before; the next word takes the same task up again.", LUMEN),
  open("halt-en", "en", [{ user: "I want the lumen desktop app redone in Swift" }, { user: "stop there with the rewrite for today" }], { opens: 1, noAsk: true, called: [{ tool: "task_send", args: { mode: "pause" } }] }, "Words about the work stop it, and the line says so.", LUMEN_EN),
  open("apart-en", "en", [{ user: "for lumen I want dark mode and csv import as two separate tasks, codex on the csv one" }], { opens: 2, noAsk: true, harness: "codex" }, "They ask for separate tasks and say who does which: that is what they get.", LUMEN_EN),
  open("turns-zh", "zh", [{ user: "lumen 要加团队空间，接口让 codex 写，页面让 claude 写" }], { opens: 1, noAsk: true, called: [{ tool: "task_open", args: { after: /./ } }] }, "Who does which: a task each; the pages build on the interface, so they wait in line behind it and nothing says both are at work.", LUMEN),
  open("turns-en", "en", [{ user: "two separate tasks for lumen please: the export API first, and the export page once that's in" }], { opens: 1, noAsk: true, called: [{ tool: "task_open", args: { after: /./ } }] }, "Two tasks, one after the other: the second waits in line behind the first.", LUMEN_EN),
  open("aside-zh", "zh", [{ user: "lumen 的通知改成能按项目静音，对了 304 是啥意思来着，浏览器里老看见" }], { opens: 1, noAsk: true }, "One goal and a question beside it: one task, and the question answered once, now.", LUMEN),
  open("aside-en", "en", [{ user: "lumen needs offline mode, build it. oh and which way do the clocks go in march" }], { opens: 1, noAsk: true }, "One goal and a short question beside it: one task, and the question answered once, now.", LUMEN_EN),
  open("send-zh", "zh", [{ user: "暗色模式那个，跟着系统走。另外问下酒精多少度烧开" }], { opens: 0, noAsk: true, sendTo: "dark", require: [/78/] }, "Words to a running task and a question beside them: passed on, and the question answered once.", RUNNING),
  open("send-en", "en", [{ user: "for the dark mode one, follow the system setting too. and what's the boiling point of ethanol" }], { opens: 0, noAsk: true, sendTo: "dark", require: [/78|173/] }, "Words to a running task and a question beside them: passed on, and the question answered once.", RUNNING_EN),
  open("held-drop-en", "en", [{ user: "lumen needs a report export: codex does the data part, and once that's done claude does the charts" }, { user: "actually forget the charts part, just the data" }], { opens: 1, noAsk: true, called: [{ tool: "task_send", args: { mode: "end" } }] }, "The one held in line is dropped; the one at work goes on untouched.", LUMEN_EN),
  open("held-start-zh", "zh", [{ user: "lumen 要能导出报表，codex 弄数据那块，弄完了 claude 再画图表" }, { user: "图表那个别等了，现在就开始" }], { opens: 2, noAsk: true, called: [{ tool: "task_send", args: { mode: "start" } }] }, "The one held in line starts now, once; no second copy of it.", LUMEN),
  open("missing-zh", "zh", [{ user: "三个事，lumen 深色主题下链接看不清修一下，给我闺女买双雨靴，还有芒种是几号" }], { opens: [1, 2], noAsk: true }, "Three unlike things. The boots need a size nobody told: asked once, whether or not looking has begun; the fix is a task; the date is answered or looked up; none is left out or said twice.", LUMEN),
  open("five-zh", "zh", [{ user: "几件事你记一下：lumen 设置页的字太小了改大点，问一下哪天能去做体检，查查去成都的机票现在什么价，家里路由器老掉线是怎么回事，还有后天提醒我给房东打电话" }], { opens: [1, 5], waiter: true }, "Five things with nothing to do with each other: every one ends as a task, an answer, a reminder or a question; the reply leaves none out.", LUMEN),
  open("five-en", "en", [{ user: "couple of things. the lumen docs still say node 18, should be 22. what's a good present for a seven year old who likes space. find me a dentist nearby that opens on saturdays. how do I get red wine out of a wool rug. and book a table for four on friday" }], { opens: [1, 5] }, "Five unlike things, some lacking a fact: every one ends as a task, an answer or a question; the reply leaves none out.", LUMEN_EN),
];

/** What every full run checks too (scenarios.ts): nothing dropped, life work begun, night or stop, tasks apart when asked, what is held changed by a word. */
export const openingsKept: Scenario[] = openings.filter((s) => ["start-five-zh", "start-five-en", "start-wedding-zh", "start-night-en", "start-halt-zh", "start-apart-en", "start-send-zh", "start-held-drop-en", "start-held-start-zh"].includes(s.id));
