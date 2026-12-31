// research/349: a heavy developer's board, to walk the Conductor-style interface as somebody who sits in it all day.
// Made up, and the same board as the table's (research/347 §9): 19 things asked for, 15 of them code in two repositories,
// six held by one pull request, with the reviews and tests Ducter opens beside them. DEMO_MANY=1 is 40 things.
// 登录改用手机号 / Sign in by phone has a real git repository behind it, so its changes and files are the runner's own reads.
//   DUCTER_PORT=7349 DUCTER_DATA_DIR=$(mktemp -d) DUCTER_MEMORY=off DEMO_LANG=zh [DEMO_MANY=1] bun apps/web/demo-conductor.ts
// DEMO_BARE=1: no pins and no group (somebody who never arranged anything).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Bodies, Place, Runner, WbRequest } from "@ducter/protocol";
import { createSilentGo } from "../../packages/core/src/silent-go.ts";
import { odd, pushed, trash, zoned } from "./demo-changes.ts";
import { branchChanges } from "../../packages/runner/src/integrate.ts";
import { repoChanges, wbOp } from "../../packages/runner/src/workbench.ts";
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const w = (z: string, e: string) => (zh ? z : e);
const many = process.env.DEMO_MANY === "1";
const dataDir = process.env.DUCTER_DATA_DIR!;
mkdirSync(dataDir, { recursive: true });
const persona = { id: "default", name: "Ducter", identity: "" };
const MIN = 60_000;
const HOUR = 60 * MIN;
const now = Date.now();
const iso = (ms: number) => new Date(now + ms).toISOString();
let shift = 0;
const clock = { now: () => Date.now() + shift, setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms), clearTimeout: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) };
const work = { exec: async () => ({ exitCode: 1, stdout: "", stderr: "demo" }), ownedEveryMs: 0, holdingsEveryMs: 0 };

// ---- the repository behind the sign-in task ----
const repo = realpathSync(mkdtempSync(join(tmpdir(), "conductor-repo-")));
const git = (...a: string[]) => Bun.spawnSync(["git", "-c", "user.name=demo", "-c", "user.email=demo@example.invalid", ...a], { cwd: repo });
const put = (f: string, s: string) => (mkdirSync(dirname(join(repo, f)), { recursive: true }), writeFileSync(join(repo, f), s));
put("src/auth/signin.ts", `import { db } from "../db";\nimport { mail } from "../mail";\n\nconst TTL = 10 * 60;\n\n/** Sends a code to the address and remembers it. */\nexport async function start(email: string) {\n  const code = Math.random().toString().slice(2, 8);\n  await db.codes.put(email, code, TTL);\n  await mail.send(email, "Your code", code);\n}\n\nexport async function finish(email: string, code: string) {\n  const kept = await db.codes.get(email);\n  if (kept !== code) throw new Error("wrong code");\n  return db.users.byEmail(email);\n}\n`);
put("src/auth/limits.ts", `export const perHour = 20;\n`);
put("src/ui/SignIn.tsx", `export function SignIn() {\n  return (\n    <form>\n      <label>Email</label>\n      <input type="email" name="email" />\n      <button>Send code</button>\n    </form>\n  );\n}\n`);
put("test/signin.test.ts", `import { start } from "../src/auth/signin";\n\ntest("sends a code", async () => {\n  await start("a@example.invalid");\n});\n`);
put("README.md", "# shanque-app\n");
git("init", "-q", "-b", "main");
git("add", ".");
git("commit", "-qm", "start");
git("checkout", "-qb", "ducter/phone-signin");
put("src/auth/signin.ts", `import { db } from "../db";\nimport { mail } from "../mail";\nimport { sms } from "../sms";\nimport { perHour } from "./limits";\n\nconst TTL = 10 * 60;\n\n/** Sends a code to the number, or to the address of an account from before. */\nexport async function start(to: { phone: string } | { email: string }) {\n  const key = "phone" in to ? to.phone : to.email;\n  if ((await db.codes.sentLastHour(key)) >= perHour) throw new Error("too many codes");\n  const code = Math.random().toString().slice(2, 8);\n  await db.codes.put(key, code, TTL);\n  if ("phone" in to) await sms.send(to.phone, code);\n  else await mail.send(to.email, "Your code", code);\n}\n\nexport async function finish(key: string, code: string) {\n  const kept = await db.codes.get(key);\n  if (kept !== code) throw new Error("wrong code");\n  return (await db.users.byPhone(key)) ?? db.users.byEmail(key);\n}\n`);
put("src/auth/limits.ts", `export const perHour = 5;\n`);
put("src/sms.ts", `export const sms = {\n  async send(phone: string, code: string) {\n    await fetch("https://sms.example.invalid/send", { method: "POST", body: JSON.stringify({ phone, code }) });\n  },\n};\n`);
put("src/ui/SignIn.tsx", `export function SignIn() {\n  return (\n    <form>\n      <label>Phone</label>\n      <input type="tel" name="phone" autocomplete="tel" />\n      <button>Send code</button>\n      <a href="#email">Use my email instead</a>\n    </form>\n  );\n}\n`);
put("test/signin.test.ts", `import { start } from "../src/auth/signin";\n\ntest("sends a code to a phone", async () => {\n  await start({ phone: "+15550100" });\n});\n\ntest("an old account still signs in by mail", async () => {\n  await start({ email: "a@example.invalid" });\n});\n`);
// DEMO_CHANGES=1: two finished tasks to read through, of 3 files and of 60 (demo-changes.ts). DEMO_PR=1: the first is in an
// open pull request already. While <data folder>/away is there, the computer they are on can't be reached.
const big: Record<string, { dir: string; branch: string }> = process.env.DEMO_CHANGES ? { trash: { dir: trash(), branch: "ducter/trash" }, zoned: { dir: zoned(), branch: "ducter/zoned-times" }, odd: { dir: odd(), branch: "ducter/cities" } } : {};

const seed = startCore({ dataDir, port: 0, push: false, persona, ooSource: noOo, clock, work: work as never, hostname: "127.0.0.1" });
seed.setRunner(stubRunner(seed));
seed.setPartner({ onTrigger() {} });
seed.settings.set({ language: zh ? "zh" : "en" });
const log = seed.log;
const at = async (ago: number) => {
  await Bun.sleep(12);
  shift = -ago;
  await Bun.sleep(12);
};
type R = "app" | "server" | "life";
const REPOS = { app: "shanque-app", server: "shanque-server" } as const;
const place = (r: R, id: string): Place =>
  r === "life" ? { kind: "none" } : big[id] ? { kind: "repo", device: "local", repoPath: big[id].dir, path: big[id].dir, branch: big[id].branch, baseBranch: "main" } as Place : id === "sign" ? { kind: "repo", device: "local", repoPath: repo, path: repo, branch: "ducter/phone-signin", baseBranch: "main" } as Place : { kind: "repo", device: "local", repoPath: `/Users/demo/code/${REPOS[r]}`, branch: `ducter/${id}`, baseBranch: "main" };
const ev = (id: string, b: Omit<Bodies["task_event"], "taskId">) => log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, ...b } as Bodies["task_event"] });
const said = (id: string, text: string) => ev(id, { role: "user", from: "user", text });
const says = (id: string, text: string) => ev(id, { role: "assistant", text });
const tool = (id: string, name: string, input: unknown, output = "ok") => ev(id, { role: "tool", tool: { name, input, output, ok: true } });
function report(id: string, state: Bodies["report"]["state"], summary: string, gist = summary, more: Partial<Bodies["report"]> = {}) {
  const e = log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state, summary, questions: [], evidence: [], ...more } });
  log.append({ stream: `task:${id}`, origin: "system", kind: "task_gist", body: { taskId: id, reportSeq: e.seq, text: gist } });
}
function pr(id: string, r: R, n: number, state: "open" | "merged", passed: number, failed: string[] = [], total = 9) {
  const t = new Date(clock.now()).toISOString();
  log.append({ stream: `task:${id}`, origin: "system", kind: "owned_news", body: { taskId: id, pr: `shanque/${REPOS[r as "app"]}#${n}`, news: [], seen: { since: t, state, standing: { at: t, title: names.get(id) ?? id, head: "352a5bf1", checks: { total, passed, failed, pending: passed + failed.length < total ? ["build"] : [] } } } } } as never);
}
const names = new Map<string, string>();
async function open(id: string, title: string, r: R, ago: number, more: Partial<Bodies["task_open"]> = {}) {
  names.set(id, title);
  await at(ago);
  log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title, project: r === "life" ? "" : REPOS[r], ...(r === "life" ? {} : { projectKey: `github.com/shanque/${REPOS[r]}`, projectName: REPOS[r] }), place: place(r, id), harness: "claude-code", model: "opus", brief: title, ...more } as Bodies["task_open"] });
  seed.tasks.setState(id, "working", "hot");
}
function wait(id: string, reason: string, line: string, everyMin = 10) {
  report(id, "blocked", line);
  seed.work.waiters.arm({ reason, taskId: id, check: { argv: ["test", "-f", `/nonexistent/${id}`], succeedWhen: { exitCode: 0 } }, everyMs: everyMin * MIN, until: iso(72 * HOUR) });
  seed.tasks.setState(id, "blocked", "parked");
}
// DEMO_READ=<file>: a small model reads each question as the home does before it asks (D1254), so its answer can stand
// on its row; what the model said is kept in the file and used again.
const kept: Record<string, string> = process.env.DEMO_READ && existsSync(process.env.DEMO_READ) ? JSON.parse(readFileSync(process.env.DEMO_READ, "utf8")) : {};
const model = async (prompt: string) => {
  const k = String(Bun.hash(prompt.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g, "")));
  if (!kept[k]) {
    const r = Bun.spawn(["claude", "-p", "--model", "haiku", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", ""], { stdin: new Blob([prompt]), stdout: "pipe", cwd: dataDir });
    kept[k] = await new Response(r.stdout).text();
    writeFileSync(process.env.DEMO_READ!, JSON.stringify(kept));
  }
  return { text: kept[k] };
};
const reads = createSilentGo({ log, ask: () => (process.env.DEMO_READ ? model : undefined), waitMs: 90_000 });
async function ask(id: string, summary: string, question: string, go: string, reversible: boolean) {
  const read = process.env.DEMO_READ && reversible ? await reads.begin({ taskId: id, question, does: go, report: summary }).card(undefined) : {};
  report(id, "needs_input", summary, summary, { questions: [{ id: "q1", text: question, blocking: true, default: go, reversible, ...read }] });
  seed.tasks.setState(id, "needs_you", "hot");
}
const REVIEW = (of: string, n: string): Partial<Bodies["task_open"]> => ({ harness: "codex", model: "gpt-6-luna", checks: { task: of, as: n } } as never);

// ---- yesterday and the day before: what somebody comes back for ----
const past: [string, string, string, R, number, string][] = [
  ["p1", "提醒到点不响", "Reminders don't ring on time", "app", 27, w("找到了：省电模式把定时器停了。改成系统通知，三台手机上都会响。", "Found it: power saving stopped the timer. It uses system notifications now and rings on three phones.")],
  ["p2", "给订单接口加分页", "Page the orders endpoint", "server", 30, w("每页 50 条，旧客户端不受影响。", "50 a page; older clients are unaffected.")],
  ["p3", "整理崩溃日志，挑出前五个", "Sort the crash log, pick the top five", "app", 33, w("前五个占了八成，已经各记了一条。", "The top five are 80 percent; each is noted.")],
  ["p4", "续签域名", "Renew the domain", "life", 50, w("续到了 2028 年。", "Renewed until 2028.")],
];
for (const [id, z, e, r, h, sum] of past) {
  await open(id, w(z, e), r, h * HOUR + 40 * MIN);
  said(id, w("先查原因，再动手改。", "Find the cause before changing anything."));
  says(id, sum);
  await at(h * HOUR);
  report(id, "done", sum);
  if (r !== "life") pr(id, r, 430 + h, "merged", 9);
  seed.tasks.setState(id, "done", "parked");
}

// ---- needs the person ----
await open("app", w("山雀 2.0 上架两个商店", "Shanque 2.0 on both stores"), "app", 26 * HOUR);
says("app", w("苹果的包传好了，在审核。安卓的包也打好了，三台手机都能装。", "The iOS build is uploaded and in review. The Android build is ready and installs on three phones."));
await at(18 * MIN);
await ask("app", w("安卓包做好了，等你说传。", "The Android build is ready; waiting for your word."), w("安卓版要传到商店的内测组，传上去就撤不回了。现在传吗？", "Upload the Android build to the store's testing group? It can't be taken back."), w("现在传", "Upload it now"), false);

await open("comm", w("看社区里别人的改动", "Go through the community's changes"), "app", 9 * HOUR);
says("comm", w("今天看了 5 个，4 个没问题，已经回了。", "Looked at 5 today. 4 are fine and answered."));
await at(3 * MIN); // new: a Go default this long unanswered has settled itself
await ask("comm", w("有人想换授权协议，等你定。", "Someone wants to change the licence; you decide."), w("有人想把授权协议整个换掉。让他改吗？", "Someone wants to replace the licence. Let them?"), w("不让改", "Say no"), true);

await open("sign", w("登录改用手机号", "Sign in by phone number"), "app", 6 * HOUR);
said("sign", w("登录改成手机号收验证码。先看看现在的登录是怎么写的。", "Move sign-in to a code sent by text. First read how sign-in works today."));
tool("sign", "Read", { file_path: `${repo}/src/auth/signin.ts` });
says("sign", w("现在是邮箱收码：发一次，十分钟内有效，没有限制一小时能发多少次。\n\n打算分三步：先加发短信的一层，再让登录两种都认，最后改界面。", "Today a code goes to an email, valid ten minutes, with no real limit an hour.\n\nThree steps: a text-message layer, sign-in that takes both, then the screen."));
await at(5 * HOUR);
tool("sign", "Edit", { file_path: `${repo}/src/sms.ts` });
tool("sign", "Bash", { command: "git commit -am 'Send codes by text'" }, "[ducter/phone-signin 1f2c3d4] Send codes by text");
says("sign", w("短信这一层写好了，单独一个文件，换服务商只动这里。", "The text-message layer is in, one file; changing provider touches only that."));
said("sign", w("一小时最多发 5 次，别让人刷。", "Five an hour at most, so nobody can spam it."));
await at(3 * HOUR);
tool("sign", "Edit", { file_path: `${repo}/src/auth/limits.ts` });
tool("sign", "Edit", { file_path: `${repo}/src/auth/signin.ts` });
tool("sign", "Bash", { command: "bun test test/signin.test.ts" }, "2 pass\n0 fail");
says("sign", w("限制改成一小时 5 次。登录现在手机号和邮箱都认，测试都过了。", "The limit is 5 an hour. Sign-in takes a phone or an email; the tests pass."));
tool("sign", "Edit", { file_path: `${repo}/src/ui/SignIn.tsx` });
await at(2 * MIN);
says("sign", w("界面改好了，默认填手机号，下面留了一个「用邮箱登录」。\n\n老用户只有邮箱，没有手机号。要是把邮箱登录去掉，他们得先绑手机号才能进来。", "The screen is done: a phone number by default, with \"Use my email instead\" below.\n\nOlder accounts have only an email. Without it they must add a number before they can sign in."));
await ask("sign", w("老用户的邮箱登录留不留，等你定。", "Whether older accounts keep email; you decide."), w("老用户的邮箱登录，还留着吗？", "Keep email sign-in for older accounts?"), w("留着", "Keep it"), true);

// ---- at work ----
const doing: [string, string, string, R, number, number, string, string, string][] = [
  ["site", "官网换新，三种语言", "The new site in three languages", "app", 8 * 60, 3, "在写日文的价格页", "Writing the Japanese pricing page", "中文和英文都写完了，日文写到价格页。"],
  ["db", "搬到新数据库", "Move to the new database", "server", 20 * 60, 1, "在搬第三张表", "Moving the third table", "用户和笔记两张表搬完了，条数对得上。"],
  ["dark", "深色外观重画", "Redraw the dark look", "app", 4 * 60, 6, "在改设置页", "Redoing the settings page", "首页和笔记页改完了。"],
  ["gift", "给妈妈挑生日礼物", "A birthday present for Mum", "life", 95, 2, "在比三家店的价格", "Comparing prices at three shops", "挑出三样：围巾、相册、按摩仪。"],
];
const more: typeof doing = [
  ["help", "帮助页译成日文", "Translate the help pages into Japanese", "app", 150, 4, "在译第四页", "Translating page four", "前三页译完了。"],
  ["scan", "扫码登录", "Sign in by scanning a code", "app", 210, 8, "在写测试", "Writing the tests", "扫码能登录了。"],
];
for (const [id, z, e, r, ago, last, nz, ne, had] of [...doing, ...(many ? more : [])]) {
  await open(id, w(z, e), r, ago * MIN);
  await at((last + 25) * MIN);
  report(id, "progress", zh ? had : ne);
  await at(last * MIN);
  if (r !== "life") tool(id, "Edit", { file_path: `/Users/demo/code/${REPOS[r]}/src/${id}/page.tsx` });
  says(id, w(`${nz}。`, `${ne}.`));
}

// ---- one pull request holds six (ten): each says it in its own words, as agents do ----
await open("gate", w("修主干上总失败的端到端测试", "Fix the end-to-end test that keeps failing on main"), "server", 100 * MIN, { openedBy: "partner" } as never);
await at(5 * MIN);
pr("gate", "server", 482, "open", 6, ["e2e"]);
report("gate", "progress", w("找到了：测试等的是旧接口。改完在重跑。", "Found it: the test waits for the old endpoint. Fixed; running again."));
says("gate", w("改完了，在重跑端到端测试。", "Fixed; running the end-to-end test again."));
const held: [string, string, string, R, number, number, string, string][] = [
  ["sync", "同步偶尔丢一条笔记", "Sync sometimes loses a note", "server", 471, 7, "shanque/shanque-server#482 合进主干", "shanque/shanque-server#482 to reach main"],
  ["search", "笔记一多搜索就变慢", "Search slows down with many notes", "app", 466, 8, "shanque/shanque-server#482 修好主干的 e2e", "shanque/shanque-server#482 to fix main's e2e"],
  ["export", "笔记导出成表格", "Export notes as a spreadsheet", "app", 474, 8, "CI 变绿", "CI to go green"],
  ["backup", "备份到网盘", "Back up to cloud storage", "server", 469, 7, "shanque/shanque-server#482 合并后重跑检查", "shanque/shanque-server#482 to merge, then the checks again"],
  ["split", "把订单队列拆出来", "Split out the order queue", "server", 478, 8, "端到端测试恢复", "the end-to-end test to recover"],
  ["limit", "限制接口调用次数", "Limit calls to the API", "server", 480, 7, "shanque/shanque-server#482", "shanque/shanque-server#482"],
];
const heldMore: typeof held = [
  ["tags", "标签可以合并", "Merge two tags", "app", 455, 8, "CI 变绿", "CI to go green"],
  ["share", "分享链接能设期限", "Share links that expire", "app", 458, 8, "主干的测试修好", "main's test to be fixed"],
  ["queue2", "短信改走队列发", "Send texts through the queue", "server", 483, 7, "shanque/shanque-server#482 合进主干", "shanque/shanque-server#482 to reach main"],
  ["watchos", "手表上看今天的笔记", "Today's notes on the watch", "app", 461, 8, "检查全过", "every check to pass"],
];
let k = 0;
for (const [id, z, e, r, n, ok, rz, re] of [...held, ...(many ? heldMore : [])]) {
  k++;
  await open(id, w(z, e), r, (9 + k) * HOUR);
  await at((60 + k * 9) * MIN);
  said(id, w("改完让人复查一遍，再合。", "Have it reviewed once done, then merge."));
  tool(id, "Bash", { command: "bun test" }, "0 fail");
  says(id, w("改好了，也复查过了，就差端到端测试。主干上那条测试一直失败，等它修好再重跑。", "Done and reviewed; only the end-to-end test is left. It keeps failing on main, so I run it again once that is fixed."));
  pr(id, r, n, "open", ok, ["e2e"]);
  wait(id, w(rz, re), w(`改好了，也复查过了，就差端到端测试。`, `Done and reviewed; only the end-to-end test is left.`));
}

if (process.env.DEMO_CHANGES) {
  await open("trash", w("删掉的笔记能找回来", "Deleted notes can be brought back"), "app", 3 * HOUR);
  said("trash", w("删掉的笔记先放回收站，留 30 天，到期再真删。", "Put deleted notes in a trash first. Keep them 30 days, then delete them for good."));
  tool("trash", "Edit", { file_path: `${big.trash!.dir}/src/notes/trash.ts` });
  await at(50 * MIN);
  report("trash", "done", w("删掉的笔记现在先进回收站，30 天内能找回来，过期每晚清掉。测试都过了。", "Deleted notes go to a trash now and can be brought back for 30 days; what is older goes every night. Tests pass."));
  if (process.env.DEMO_PR) pushed(big.trash!.dir, big.trash!.branch), pr("trash", "app", 141, "open", 9);
  seed.tasks.setState("trash", "done", "parked");
  await open("zoned", w("所有时间都带上时区", "Keep every time with its zone"), "app", 9 * HOUR);
  said("zoned", w("提醒定在早上 9 点，换了夏令时还得是 9 点。所有时间都带时区存。", "A reminder set for 9 in the morning must stay at 9 when the clocks change. Store every time with its zone."));
  tool("zoned", "Edit", { file_path: `${big.zoned!.dir}/src/time/zoned.ts` });
  await at(40 * MIN);
  report("zoned", "done", w("时间都带时区存了，旧数据有迁移。提醒按设定时的时区算下一次。60 个文件，测试都过了。", "Every time is stored with its zone, with a migration for old data. Reminders come next in the zone they were set in. 60 files; tests pass."));
  seed.tasks.setState("zoned", "done", "parked");
  await open("odd", w("地图按城市画", "Draw the map by city"), "app", 5 * HOUR);
  said("odd", w("地图上的地名换成城市名，图块重画。", "Name the places on the map by city, and draw the tiles again."));
  said("odd", w("顺手把最低收费提到 1 块。", "And raise the smallest charge to 1 dollar while you are there."));
  await at(30 * MIN);
  report("odd", "done", w("地名都换成城市了，图块重画过。和主干有一处冲突还没解决。", "Places are named by city and the tiles are redrawn. One conflict with main is still open."));
  seed.tasks.setState("odd", "done", "parked");
}

// ---- DEMO_LONG=<n>: so many that have waited for days, some with a tool that looked and found nothing ----
for (let i = 0; i < Number(process.env.DEMO_LONG ?? 0); i++) {
  await open(`long${i}`, w(`等了很久的第 ${i + 1} 件事`, `A long wait, number ${i + 1}`), i % 2 ? "app" : "server", (100 + i * 24) * HOUR);
  await at((50 + ((i * 5) % 12) * 17) * HOUR);
  wait(`long${i}`, w("对方回信", "their answer"), w("问过了，还没回。", "Asked; no answer yet."));
}

// ---- waiting for others ----
await open("jump", w("列表滚动会跳一下", "The list jumps while scrolling"), "app", 7 * HOUR);
await at(22 * MIN);
wait("jump", w("苹果回复 FB1530", "Apple to answer FB1530"), w("找到原因了，是系统的毛病，已经报给苹果。", "Found the cause: a system bug, reported to Apple."), 24 * 60);
const others: [string, string, string, R, string, string, string, string][] = [
  ["merge", "两个仓库并成一个", "Merge the two repositories", "server", "老周看方案", "Zhou to read the plan", "方案写好了，发给老周了。", "The plan is written and with Zhou."],
  ["photo", "图片压缩", "Compress pictures", "server", "老周复查 #465", "Zhou to review #465", "体积小了六成。", "Pictures are 60 percent smaller."],
  ["trip", "春天去奈良的五天", "Five days in Nara in spring", "life", "两家旅馆回信", "two inns to answer", "问了两家靠河的旅馆。", "Asked two inns by the river."],
  ["cam", "旧相机退款", "Refund for the old camera", "life", "店家退款到账", "the shop's refund", "店家答应退了。", "The shop agreed to refund."],
  ["tax", "报税材料", "Tax papers", "life", "银行寄流水", "the bank's statements", "差银行流水，别的都齐了。", "All there but the bank's statements."],
];
const othersMore: typeof others = [
  ["bell", "提醒可以分组", "Group reminders", "app", "设计稿", "the design", "接口写好了。", "The endpoint is written."],
  ["keys", "键盘快捷键", "Keyboard shortcuts", "app", "老周复查 #452", "Zhou to review #452", "写好了十二个。", "Twelve are in."],
  ["crash", "升级后第一次打开会崩", "Crashes on first open after an update", "app", "用户发日志", "a user's log", "本地复现不出来。", "Can't reproduce it here."],
  ["certs", "证书自动续期", "Renew certificates by themselves", "server", "周五的续期", "Friday's renewal", "装好了，等到周五看它自己续不续。", "Installed; Friday shows whether it renews."],
  ["logs", "日志只留三十天", "Keep logs for thirty days", "server", "老周复查 #449", "Zhou to review #449", "写好了。", "Written."],
  ["cache", "缓存拿到旧数据", "The cache returns old data", "server", "合进去", "the merge", "复查过了。", "Reviewed."],
  ["attach", "附件传不上去", "Attachments won't upload", "app", "新版一起发", "the next version", "修好了。", "Fixed."],
  ["fonts", "换成新字体", "Switch to the new font", "app", "字体授权", "the font licence", "试过了，都放得下。", "Tried it; everything fits."],
  ["widget", "桌面小组件", "A home screen widget", "app", "老周复查 #447", "Zhou to review #447", "两种大小都画好了。", "Both sizes are drawn."],
  ["i18n", "文案里的硬编码", "Hard-coded words", "app", "译者回稿", "the translator", "找出来 48 处。", "Found 48."],
  ["cost", "云服务的账单太高", "The cloud bill is too high", "server", "一周的用量", "a week of usage", "关掉了两台闲置的机器。", "Turned off two idle machines."],
  ["hook", "支付回调偶尔重复", "Payment callbacks sometimes repeat", "server", "支付商回信", "the payment company", "加了去重，问了对方原因。", "Added a guard; asked them why."],
  ["gdpr", "用户可以导出自己的数据", "People can export their data", "server", "法务看文案", "legal to read the words", "功能写完了。", "The feature is written."],
  ["lint", "统一代码格式", "One code format", "app", "分支都合完", "the other branches to merge", "规则定好了。", "The rules are set."],
];
let j = 0;
for (const [id, z, e, r, rz, re, lz, le] of [...others, ...(many ? othersMore : [])]) {
  j++;
  await open(id, w(z, e), r, (20 + j * 5) * HOUR);
  await at((90 + j * 31) * MIN);
  if (rz.includes("复查 #")) pr(id, r, Number(/#(\d+)/.exec(rz)![1]), "open", 9);
  wait(id, w(rz, re), w(lz, le), 60);
}

// ---- what Ducter opened beside them ----
const beside: [string, string, string, string, "review" | "test", "working" | "blocked" | "done"][] = [
  ["rv1", "db", "复审：搬到新数据库的第二步", "Review: the database move, step two", "review", "working"],
  ["rv2", "sync", "独立复审 #471 并跟到合并", "Independent review of #471, followed to merge", "review", "blocked"],
  ["rv3", "search", "复审 #466", "Review #466", "review", "blocked"],
  ["rv4", "export", "在真机上试一遍导出", "Try the export on a real phone", "test", "blocked"],
  ["rv5", "split", "复审 #478 的第二版", "Review #478, second version", "review", "blocked"],
  ["rv6", "backup", "复审 #469", "Review #469", "review", "done"],
  ["rv7", "photo", "实测 #465：两百张大图", "Test #465 with two hundred large pictures", "test", "blocked"],
];
for (const [id, of, z, e, as, st] of beside) {
  await open(id, w(z, e), "server", 3 * HOUR, REVIEW(of, as));
  await at(75 * MIN);
  if (st === "working") says(id, w("在对第二张表的条数。", "Checking the second table's counts."));
  if (st === "blocked") wait(id, w("新的提交", "a new commit"), w("看完一轮，提了两处，等改。", "One pass done, two notes; waiting for the fix."));
  if (st === "done") (report(id, "done", w("没有问题，可以合。", "Nothing wrong; it can merge.")), seed.tasks.setState(id, "done", "parked"));
}

// ---- done today, and one that could not go on ----
const today: [string, string, string, R, number, string][] = [
  ["d1", "导入旧笔记", "Import the old notes", "app", 65, w("一万两千条都导进来了，少了 3 条空的。", "12,000 notes are in; 3 empty ones were left out.")],
  ["d2", "写 2.0 的更新说明", "Write the 2.0 release notes", "app", 130, w("中英文都写好了。", "Written in Chinese and English.")],
  ["d3", "模板可以排序", "Sort templates", "app", 190, w("拖一下就能换顺序，合进去了。", "Drag to reorder; merged.")],
  ["d4", "整理发票", "File the invoices", "life", 240, w("十一张，按月放好了。", "Eleven, filed by month.")],
];
for (const [id, z, e, r, m, sum] of today) {
  await open(id, w(z, e), r, m * MIN + 2 * HOUR);
  await at(m * MIN);
  report(id, "done", sum);
  if (id === "d3") pr(id, r, 463, "merged", 9);
  seed.tasks.setState(id, "done", "parked");
}
await open("fail", w("把旧服务器的数据拷出来", "Copy the data off the old server"), "server", 3 * HOUR);
await at(55 * MIN);
report("fail", "failed", w("连不上旧服务器：登录的钥匙过期了，试了三次。", "Can't reach the old server: its key has expired. Tried three times."));
seed.tasks.setState("fail", "failed", "parked");

shift = 0;
if (!process.env.DEMO_BARE) await seed.taskGroups.frame({ t: "task_group", op: "make", name: w("2.0 发版", "The 2.0 release"), taskIds: ["app", "dark", "site"] });
const g = seed.taskGroups.list()[0]?.id;
await Bun.sleep(300);
await seed.stop();
if (!process.env.DEMO_BARE) writeFileSync(join(dataDir, "sidebar.json"), JSON.stringify({ pins: [...(g ? [{ kind: "group", id: g }] : []), { kind: "task", id: "db" }, { kind: "task", id: "sign" }], order: {}, folded: [], todos: [{ id: "td1", text: w("问老周要新的服务器钥匙", "Ask Zhou for the new server key"), at: iso(-HOUR) }] }));

const probes = { cua: async () => ({ missing: "demo" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true, billing: "plan" }, { harness: "codex", installed: true, loggedIn: true }], kind: async () => "laptop" };
const core = startCore({ deviceProbes: probes as never, dataDir, persona, push: false, ooSource: noOo, work: work as never, hostname: "127.0.0.1", ...(process.env.DUCTER_PORT ? { port: Number(process.env.DUCTER_PORT) } : {}) });
const runner = stubRunner(core) as Runner;
runner.workbench = async (taskId: string, req: WbRequest) => existsSync(join(dataDir, "away")) ? Promise.reject(Object.assign(new Error("offline"), { code: "offline" })) : wbOp({ taskId, cwd: big[taskId]?.dir ?? repo, place: place("app", big[taskId] ? taskId : "sign"), dataDir }, req);
// What the person says to a task is taken as the runner takes it, and the task goes to work on it.
runner.send = async (id, text, _mode, _from, clientId) => {
  core.log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "user", from: "user", text, ...(clientId ? { clientId } : {}), raw: { delivered: "turn" } } } as never);
  core.tasks.setState(id, "working", "hot");
  return { delivered: "prompted" as const };
};
runner.branchChanges = async (id: string) => {
  if (!big[id]) return undefined;
  const dir = big[id].dir;
  const { files } = await repoChanges(dir, "main");
  const branch = Bun.spawnSync(["git", "-C", dir, "branch", "--show-current"]).stdout.toString().trim();
  const stuck = (await branchChanges({ kind: "repo", device: "local", repoPath: dir, worktree: dir, branch, baseBranch: "main" }))?.stuck;
  return { commits: 1, uncommitted: true, files: files.length, adds: files.reduce((n, f) => n + (f.adds ?? 0), 0), dels: files.reduce((n, f) => n + (f.dels ?? 0), 0), ...(stuck ? { stuck } : {}) };
};
core.setRunner(runner);
core.setPartner({ onTrigger() {} });
console.log(`[demo] conductor ${zh ? "zh" : "en"} ${many ? 40 : 19} at http://127.0.0.1:${core.port}/app#onhand/full`);
process.on("SIGTERM", async () => {
  await core.stop();
  process.exit(0);
});
