// D1270: GitHub lets one account ask 5,000 things an hour, and Ducter's own looks used most of it (hel, 2026-12-29 to
// 31: 31 task-and-PR pairs over 25 PRs, about 3,360 calls an hour; in 18 of 54 hours nothing could be seen for a
// third of the hour or more). A GitHub that answers as the real one does (marks, 304s that cost nothing, what is left in the
// headers, a refusal with its reset), two accounts, a fake clock.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, CheckSpec } from "@ducter/protocol";
import { runCheck, type Exec } from "@ducter/protocol/src/checks-run.ts";
import type { Runner, WorkerLink, WorkerLinks } from "@ducter/protocol/src/internal.ts";
import { FakeClock } from "../src/clock.ts";
import { accountOf, createGitHubLooks, doneOnGitHub, plainRead, type Look } from "../src/github-looks.ts";
import { openLog } from "../src/log.ts";
import { createMcpHub } from "../src/mcp.ts";
import { createRegistry } from "../src/registry.ts";
import { truthOf } from "../src/truth.ts";
import { createWork } from "../src/work.ts";
import { openTask, tempDir, tick } from "./helpers.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const START = Date.parse("2026-12-31T09:00:00Z");
let stops: (() => void)[] = [];
afterEach(() => {
  for (const s of stops.reverse()) s();
  stops = [];
});
/** Until nothing more is asked: a few turns of the loop with no gh in them. */
let ran = 0;
const flush = async () => {
  for (let still = 0, seen = ran; still < 5; still = seen === ran ? still + 1 : 0, seen = ran) for (let i = 0; i < 4; i++) await new Promise<void>((r) => setImmediate(r));
};

interface Pull { head: string; merged?: boolean; checks: string; comments: { id: number; by: string; at: string; text: string }[] }

/** GitHub as gh shows it. `spent` counts what an account paid for; `calls`, every gh that ran. */
function gitHub(clock: FakeClock) {
  const pulls = new Map<string, Pull>();
  const g = {
    pulls, calls: 0, limit: 5000, unseen: new Set<string>(),
    spent: new Map<string, { n: number; reset: number }>(),
    paths: [] as string[],
    refuse: undefined as { retryAfter: number } | undefined,
  };
  const budget = (login: string) => {
    const b = g.spent.get(login);
    if (b && b.reset > clock.now()) return b;
    const fresh = { n: 0, reset: clock.now() + HOUR };
    g.spent.set(login, fresh);
    return fresh;
  };
  const read = (path: string): unknown => {
    const pr = /^repos\/([^/]+\/[^/]+)\/(?:pulls|issues)\/(\d+)/.exec(path);
    if (pr) {
      const p = pulls.get(`${pr[1]}#${pr[2]}`);
      if (!p) return undefined;
      if (/\/pulls\/\d+$/.test(path)) return { head: p.head, state: p.merged ? "closed" : "open", merged: !!p.merged };
      const since = /since=([^&]+)/.exec(path)?.[1] ?? "";
      if (/\/issues\/\d+\/comments/.test(path)) return p.comments.filter((c) => c.at >= since).slice(0, 100);
      if (/\/issues\/\d+$/.test(path)) return { state: p.merged ? "closed" : "open" };
      return [];
    }
    const sha = /\/commits\/([^/]+)\//.exec(path)?.[1];
    const p = [...pulls.values()].find((x) => x.head === sha);
    if (/check-runs/.test(path)) return [{ name: "unit", status: p?.checks ? "completed" : "in_progress", conclusion: p?.checks || null }];
    return { state: "pending", n: 0, failed: [], pending: [] };
  };
  const exec = (login: () => string): Exec => async (argv) => {
    ran++;
    if (argv[1] === "auth") return { exitCode: 0, stdout: `github.com\n  ✓ Logged in to github.com account ${login()} (hosts.yml)\n  - Active account: true\n` };
    g.calls++;
    const path = argv[2]!;
    g.paths.push(path);
    const b = budget(login());
    const head = (status: string, more = "") => `HTTP/2.0 ${status}\r\n${more}X-Ratelimit-Limit: ${g.limit}\r\nX-Ratelimit-Remaining: ${Math.max(0, g.limit - b.n)}\r\nX-Ratelimit-Reset: ${Math.ceil(b.reset / 1000)}\r\nX-Ratelimit-Resource: core\r\n\r\n`;
    const plain = !argv.includes("-i"); // Ducter before D1270
    const say = (exitCode: number, h: string, body: string) => ({ exitCode, stdout: (plain ? "" : h) + body });
    if (g.refuse) return say(1, head("403 Forbidden", `Retry-After: ${g.refuse.retryAfter}\r\n`), `{"message": "You have exceeded a secondary rate limit"}`);
    if (b.n >= g.limit) return say(1, head("403 Forbidden"), `{"message": "API rate limit exceeded for user ID 1."}`);
    const v = g.unseen.has(`${login()} ${path}`) ? undefined : read(path);
    if (v === undefined) return b.n++, say(1, head("404 Not Found"), `{"message": "Not Found"}`);
    const body = JSON.stringify(v);
    const etag = `"${Bun.hash(`${login()} ${body}`).toString(36)}"`;
    if (argv.includes(`If-None-Match: ${etag}`)) return { exitCode: 1, stdout: head("304 Not Modified", `Etag: ${etag}\r\n`) };
    b.n++;
    return say(0, head("200 OK", `Etag: ${etag}\r\n`), body);
  };
  return { g, exec };
}

/** hel's shape: 25 PRs, six of them held by two tasks. */
function home(o: { pairs?: number; prs?: number } = {}) {
  const { pairs = 31, prs = 25 } = o;
  const t = tempDir();
  const clock = new FakeClock(START);
  const { g, exec } = gitHub(clock);
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const sent: { taskId: string; text: string; at: number }[] = [];
  const runner = { atDoor: () => undefined, interrupt: async () => {}, drop: async () => {}, send: async (taskId: string, text: string) => (sent.push({ taskId, text, at: clock.now() }), { delivered: "prompted" as const }) } as unknown as Runner;
  const work = createWork({ log, tasks, mcp: createMcpHub({ secret: "s" }), runner: () => runner, clock, persona: "default", exec: exec(() => "lin"), defaultZone: "UTC" });
  for (let i = 0; i < prs; i++) g.pulls.set(`lin/shop#${i + 1}`, { head: `${(i + 1).toString(16).padStart(2, "0")}${"ab12cd34ef".repeat(4)}`.slice(0, 40), checks: i % 2 ? "failure" : "", comments: [] });
  for (let i = 0; i < pairs; i++) {
    const id = `t${i + 1}`;
    openTask(log, id, `fix ${i + 1}`);
    clock.advance(1000); // each declared it at another time
    log.append({ stream: `task:${id}`, origin: "task", kind: "checkpoint", body: { taskId: id, text: "opened", owns: [`lin/shop#${(i % prs) + 1}`] } });
    tasks.setState(id, "blocked", "warm");
  }
  stops.push(t.cleanup, () => (work.stop(), log.close()));
  const pass = async (ms: number, step = MIN) => {
    for (let left = ms; left > 0; left -= step) clock.advance(Math.min(left, step)), await flush();
  };
  return { g, clock, log, tasks, work, sent, pass };
}

test("an hour of 31 task-and-PR pairs over 25 PRs, one task busy with news waiting: what is still the same costs nothing", async () => {
  const h = home();
  h.g.limit = 1_000_000; // counted, not stopped
  const spent = () => h.g.spent.get("lin")?.n ?? 0;
  await h.pass(6 * MIN); // each PR is new once
  expect(spent()).toBeLessThanOrEqual(25 * 6 + 31);
  h.tasks.setState("t1", "working", "hot");
  h.g.pulls.get("lin/shop#1")!.comments.push({ id: 7, by: "mei", at: new Date(h.clock.now()).toISOString(), text: "one more thing" });
  await h.pass(5 * MIN);
  const [calls, paid] = [h.g.calls, spent()];
  await h.pass(48 * MIN);
  if (process.env.COUNT) console.log(`COUNT first ${paid} paid; then in 48 minutes ${h.g.calls - calls} asked, ${spent() - paid} paid`);
  // The same minutes before D1270: 42,648 asked and paid. Every pair was read for each held piece of news, and each round of looks started another such minute.
  expect(spent() - paid).toBe(0);
  expect(h.g.calls - calls).toBeLessThan(10 * 25 * 6 + 49 * 6);
}, 60_000);

test("news still comes within one look, to each who holds the PR, once", async () => {
  const h = home();
  await h.pass(6 * MIN);
  h.sent.length = 0;
  h.g.pulls.get("lin/shop#2")!.comments.push({ id: 9, by: "mei", at: new Date(h.clock.now()).toISOString(), text: "the price is wrong" });
  h.g.pulls.get("lin/shop#3")!.checks = "failure"; // it ran until now
  await h.pass(6 * MIN);
  const told = (word: string) => h.sent.filter((x) => x.text.includes(word)).map((x) => x.taskId).sort();
  expect(told("the price is wrong")).toEqual(["t2", "t27"]);
  expect(h.sent.filter((x) => x.text.includes("#3")).map((x) => x.taskId).sort()).toEqual(["t28", "t3"]);
  await h.pass(12 * MIN);
  expect(told("the price is wrong")).toEqual(["t2", "t27"]);
}, 60_000);

test("the limit is reached in the middle: nothing is taken for an answer, nobody asks until the reset, then all is told", async () => {
  const h = home();
  h.log.append({ stream: "task:t9", origin: "task", kind: "waiter", body: { waiterId: "w9", taskId: "t9", reason: "#9 merges", kind: "check", state: "armed", check: { argv: ["gh", "api", "repos/lin/shop/pulls/9", "--jq", "{state, merged}"], succeedWhen: { path: "merged", equals: true } }, everyMs: 2 * MIN } });
  await h.pass(6 * MIN);
  h.sent.length = 0;
  const b = h.g.spent.get("lin")!;
  // Setting a wait looks at once, on no kept answer and also near the end.
  b.n = 4700;
  await h.pass(2 * MIN);
  h.g.pulls.get("lin/shop#8")!.merged = true;
  const look = { argv: ["gh", "api", "repos/lin/shop/pulls/8", "--jq", "{state, merged}"], succeedWhen: { path: "merged", equals: true } };
  expect((await h.work.waiters.dryRun({ reason: "#8 merges", check: look, taskId: "t8" })).met).toBe(true);
  h.g.pulls.get("lin/shop#8")!.merged = false;
  b.n = 5000; // the tasks' own gh used the rest
  h.g.pulls.get("lin/shop#9")!.merged = true;
  h.g.pulls.get("lin/shop#4")!.comments.push({ id: 11, by: "mei", at: new Date(h.clock.now()).toISOString(), text: "see the tax" });
  await h.pass(6 * MIN);
  const calls = h.g.calls;
  // Nobody is asked about it; the wait says when it can be looked at again.
  const wait = h.work.waiters.views().find((v) => v.waiterId === "w9")!;
  const at = new Date(b.reset).toISOString().slice(11, 16);
  expect(wait.github?.said).toBe(at);
  expect(truthOf({ now: h.clock.now(), card: h.tasks.get("t9")!, waiter: wait }).wait?.name).toBe(`Waiting for #9 merges. GitHub lets us look again at ${at}.`);
  await h.pass(b.reset - h.clock.now() - 2 * MIN);
  expect(h.g.calls).toBe(calls);
  expect(h.sent).toEqual([]);
  expect(h.log.read({ kinds: ["waiter"] }).map((e) => (e.body as Bodies["waiter"]).state)).not.toContain("cancelled");
  await h.pass(9 * MIN);
  expect(h.sent.some((x) => x.taskId === "t4" && x.text.includes("see the tax"))).toBe(true);
  expect(h.sent.some((x) => x.taskId === "t9" && x.text.includes("#9"))).toBe(true);
}, 60_000);

test("the reset comes while news is held for a busy task: it is told once the turn ends", async () => {
  const h = home({ pairs: 3, prs: 3 });
  await h.pass(6 * MIN);
  h.sent.length = 0;
  h.tasks.setState("t1", "working", "hot");
  h.g.pulls.get("lin/shop#1")!.comments.push({ id: 5, by: "mei", at: new Date(h.clock.now()).toISOString(), text: "use euros" });
  await h.pass(6 * MIN); // held, tried again each minute
  const b = h.g.spent.get("lin")!;
  b.n = 5000;
  h.g.pulls.get("lin/shop#1")!.merged = true; // unseen until the reset
  await h.pass(b.reset - h.clock.now() + 2 * MIN);
  expect(h.sent).toEqual([]);
  h.tasks.setState("t1", "blocked", "warm");
  await h.pass(6 * MIN);
  expect(h.sent.filter((x) => x.taskId === "t1" && x.text.includes("use euros")).length).toBe(1);
}, 60_000);

test("a merge seen while its task is busy is written once, and told after a restart too", async () => {
  const h = home({ pairs: 2, prs: 2 });
  await h.pass(6 * MIN);
  h.tasks.setState("t1", "working", "hot");
  h.g.pulls.get("lin/shop#1")!.merged = true;
  await h.pass(20 * MIN);
  const said = () => h.log.read({ stream: "task:t1", kinds: ["owned_news"] }).map((e) => (e.body as Bodies["owned_news"]).seen).filter((x) => x.state === "merged");
  expect(said().map((x) => x.untold)).toEqual([true]);
  h.work.stop();
  const sent: string[] = [];
  const { exec } = { exec: gitHubOf(h) };
  const again = createWork({ log: h.log, tasks: h.tasks, mcp: createMcpHub({ secret: "s" }), runner: () => ({ atDoor: () => undefined, send: async (_: string, text: string) => (sent.push(text), { delivered: "prompted" as const }) }) as unknown as Runner, clock: h.clock, persona: "default", exec });
  stops.push(() => again.stop());
  h.tasks.setState("t1", "blocked", "warm");
  await h.pass(6 * MIN);
  expect(sent.filter((x) => x.includes("#1")).length).toBe(1);
}, 60_000);
/** The same GitHub, for a Ducter started again. */
const gitHubOf = (h: ReturnType<typeof home>): Exec => {
  const { g, exec } = gitHub(h.clock);
  for (const [k, v] of h.g.pulls) g.pulls.set(k, v);
  return exec(() => "lin");
};

const spec = (path: string, more: Partial<CheckSpec> = {}): CheckSpec => ({ argv: ["gh", "api", path], succeedWhen: { exitCode: 0 }, ...more });
const bare = () => {
  const clock = new FakeClock(START);
  const { g, exec } = gitHub(clock);
  g.pulls.set("lin/shop#1", { head: "a".repeat(40), checks: "", comments: [] });
  const looks = createGitHubLooks({ clock });
  const on = (who: () => string): Look => (s, outputMax) => runCheck(s, { exec: exec(who), ...(outputMax ? { outputMax } : {}) });
  return { clock, g, looks, on };
};

test("two accounts: each asks for itself, and one's empty hour is not the other's", async () => {
  const { clock, g, looks, on } = bare();
  const [lin, mei] = [on(() => "lin"), on(() => "mei")];
  const p = "repos/lin/shop/pulls/1";
  g.unseen.add(`mei ${p}`); // a repository mei can't see
  expect(await looks.look("home", spec(p), lin)).toMatchObject({ met: true, exitCode: 0 });
  expect(await looks.look("book", spec(p), mei)).toMatchObject({ met: false, exitCode: 1 });
  expect(await looks.look("home", spec(p), lin)).toMatchObject({ met: true });
  expect(g.calls).toBe(2); // lin's was shared with lin
  await looks.look("book", spec(p), mei);
  expect(g.calls).toBe(3); // a refusal is never kept
  // The same account on another computer shares it.
  await looks.look("studio", spec("repos/lin/shop/issues/1"), lin);
  await looks.look("home", spec("repos/lin/shop/issues/1"), lin);
  expect(g.paths.filter((x) => x.endsWith("issues/1")).length).toBe(1);
  g.spent.get("lin")!.n = 5000;
  clock.advance(MIN);
  expect((await looks.look("home", spec("repos/lin/shop/pulls/1/reviews"), lin)).limited).toBeDefined();
  g.unseen.clear();
  expect(await looks.look("book", spec(p), mei)).toMatchObject({ ok: true, met: true });
});

test("another account signed in on the same computer never gets the first one's answer", async () => {
  const { clock, g, looks, on } = bare();
  let who = "lin";
  const run = on(() => who);
  const p = "repos/lin/shop/pulls/1";
  await looks.look("home", spec(p), run);
  who = "mei";
  g.unseen.add(`mei ${p}`);
  clock.advance(6 * MIN);
  expect(await looks.look("home", spec(p), run)).toMatchObject({ met: false, exitCode: 1 });
});

test("near the end only looks nobody asked for rest; one a person or an act asked for runs, and never on a kept answer", async () => {
  const { clock, g, looks, on } = bare();
  const run = on(() => "lin");
  const p = "repos/lin/shop/pulls/1";
  await looks.look("home", spec(p), run);
  g.spent.get("lin")!.n = 4600;
  g.pulls.get("lin/shop#1")!.merged = true;
  clock.advance(MIN);
  await looks.look("home", spec("repos/lin/shop/issues/1"), run); // this one learns what is left
  const calls = g.calls;
  expect((await looks.look("home", spec(p), run)).limited).toBe(new Date(START + HOUR).toISOString());
  expect(g.calls).toBe(calls);
  const now = await looks.look("home", spec(p, { succeedWhen: { path: "merged", equals: true } }), run, { fresh: true });
  expect(now).toMatchObject({ ok: true, met: true });
  clock.advance(HOUR);
  expect((await looks.look("home", spec(p), run)).limited).toBeUndefined();
});

test("GitHub's short refusal (Retry-After) rests every look for as long as it says", async () => {
  const { clock, g, looks, on } = bare();
  const run = on(() => "lin");
  g.refuse = { retryAfter: 90 };
  expect((await looks.look("home", spec("repos/lin/shop/pulls/1"), run)).limited).toBe(new Date(START + 90_000).toISOString());
  g.refuse = undefined;
  clock.advance(89_000);
  expect((await looks.look("home", spec("repos/lin/shop/pulls/1"), run)).limited).toBeDefined();
  clock.advance(2_000);
  expect(await looks.look("home", spec("repos/lin/shop/pulls/1"), run)).toMatchObject({ ok: true, met: true });
});

test("something done from here is seen at once, never the answer from before it, also by a look already on its way", async () => {
  const { g, looks, on } = bare();
  const run = on(() => "lin");
  const p = "repos/lin/shop/pulls/1";
  await looks.look("home", spec(p), run);
  g.pulls.get("lin/shop#1")!.merged = true;
  expect((await looks.look("home", spec(p), run)).output).toContain(`"merged":false`); // shared, a moment old
  looks.changed("lin/shop");
  expect((await looks.look("home", spec(p), run)).output).toContain(`"merged":true`);
  let go!: () => void;
  const slow: Look = async (s, m) => {
    const r = await run(s, m);
    await new Promise<void>((r) => (go = r));
    return r;
  };
  looks.changed("lin/shop");
  const old = looks.look("home", spec(p), slow);
  await tick();
  g.pulls.get("lin/shop#1")!.head = "b".repeat(40);
  looks.changed("lin/shop");
  go();
  await old;
  expect((await looks.look("home", spec(p), run)).output).toContain("bbbb");
});

test("a program's own words about a rate limit are no refusal of GitHub's", async () => {
  const { looks } = bare();
  const checks: CheckSpec = { argv: ["gh", "pr", "checks", "1", "--repo", "lin/shop"], succeedWhen: { exitCode: 0 } };
  const run = (output: string): Look => async () => ({ ok: true, met: false, summary: "exit 1", exitCode: 1, output });
  expect((await looks.look("home", checks, run("rate limit tests\tfail\t1m\thttps://x"))).limited).toBeUndefined();
  expect((await looks.look("home", checks, run("GraphQL: API rate limit already exceeded for user ID 1. (repository)"))).limited).toBe(new Date(START + MIN).toISOString());
});

test("what is read as it is, whose account it is, and what a command did", () => {
  expect(plainRead(["gh", "api", "repos/Lin/Shop/pulls/1", "--jq", ".x"])?.repo).toBe("lin/shop");
  expect(plainRead(["gh", "api", "repos/lin/shop/pulls/1", "--paginate"])).toBeUndefined();
  expect(plainRead(["gh", "pr", "view", "1"])).toBeUndefined();
  expect(accountOf("github.com\n  ✓ Logged in to github.com account lin (x)\n  - Active account: false\n  ✓ Logged in to github.com account mei (x)\n  - Active account: true")).toBe("github.com/mei");
  expect(accountOf("X Failed")).toBeUndefined();
  expect(doneOnGitHub("gh pr comment 12 --repo lin/shop --body hi")).toEqual({ repos: ["lin/shop"], refs: ["lin/shop#12"] });
  expect(doneOnGitHub("gh pr view 12 --repo lin/shop")).toBeUndefined();
  expect(doneOnGitHub("git push origin fix")).toEqual({ repos: [], refs: [] });
});
