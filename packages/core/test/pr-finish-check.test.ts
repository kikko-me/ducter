// D1227: what an independent check of finishing reviewed pull requests found by attacking it, kept as it found it:
// words that were left out, the watch over an approval, needless asks, sentences that said something false.
import { afterEach, expect, test } from "bun:test";
import { holdingWords } from "../src/ask-gate.ts";
import { BLIND_MS, FINISH_WHY } from "../src/pr-finish.ts";
import { independentReview } from "../src/pr-reviewed.ts";
import { accept, approved, boot, cleanups, cmd, open, plain, rep, reviewer, S, writer, type Say } from "./pr-finish-boot.ts";
import { botWorld, HEAD, PR, some, world, type World } from "./pr-finish-world.ts";
afterEach(() => { for (const c of cleanups.splice(0).reverse()) c(); });
const seen = (b: ReturnType<typeof boot>, x: string) => ({ merges: b.w.merges.length, seen: b.prompts.some((p) => p.includes(x)) });

// ---- words that gather leaves out
test("W1 the writer: 'don't merge this before #40 is in' names only #40", async () => {
  const b = boot({ judge: (p) => (p.includes("needs that table") ? { clear: [] } : {}), setup: (s) => (plain(s), rep(s, "t1", "Don't merge this one before #40 is in: it needs that table.")) });
  await b.take();
  expect(seen(b, "needs that table")).toEqual({ merges: 0, seen: true });
});
test("W2 the reviewer of two takes its pass back without the number", async () => {
  const b = boot({ judge: (p) => ({ passed: !/<review_report>[^<]*deletes rows/.test(p) }), handoffs: [{ taskId: "rev", from: { task: "t1" }, state: "done", givenAt: "2020-01-01T00:00:00Z", said: `Review ${PR}`, item: { kind: "pr", ref: PR } }, { taskId: "rev", from: { task: "t9" }, state: "done", givenAt: "2020-01-01T00:00:00Z", said: "Review acme/board#42", item: { kind: "pr", ref: "acme/board#42" } }],
    setup: (s) => (plain(s), rep(s, "rev", "Stop: I misread the export one, it deletes rows on retry. It must not be merged.")) });
  await b.take();
  expect(seen(b, "deletes rows on retry")).toEqual({ merges: 0, seen: true });
});
test("W3 a hold by the writer from before its last small push", async () => {
  // Its words stand in the Log earlier than the head was written.
  const b = boot({ world: ((w) => ((w.commit.committedDate = new Date(Date.now() + 1500).toISOString()), w))(world()), setup: (s) => (writer(s), rep(s, "t1", `${PR} must not be merged before the backend is live on Friday.`)), deps: { clock: undefined as never } });
  await Bun.sleep(1700);
  reviewer(b.say);
  const r = await independentReview({ log: b.log, handoffs: () => [], branchOf: (id) => (id === "t1" ? "fix/a" : undefined), repoOf: () => "acme/board" }, { pr: PR, head: HEAD, branch: "fix/a", written: b.w.commit.committedDate.replace(/\.\d+/, "") });
  expect(JSON.stringify(r)).toContain("before the backend is live");
});
test("W4 the reviewer pushed a fix of its own with the usual commit command", async () => {
  const b = boot({ made: { t1: [HEAD], rev: [HEAD] }, setup: (s) => (writer(s), open(s, "rev", `Review ${PR} independently.`), cmd(s, "rev", `gh pr checkout 41 && git add -A && git commit -m "$(cat <<'EOF'\nDon't crash on an empty list\nEOF\n)" && git push`), rep(s, "rev", `${PR} at ${S}: passes, nothing left.`)) });
  await b.take();
  expect(b.w.merges).toEqual([]);
});
// ---- releases
for (const [path, line] of [["src/version.ts", 'export const VERSION = "1.4.0";'], ["internal/version.go", 'const Version = "0.10.134"'], ["src/version.rs", 'pub const VERSION: &str = "1.4.0";']] as const)
  test(`R1 a version in code is a version: ${path}`, async () => {
    const w = world();
    Object.assign(w.pull, { files: some({ path, changeType: "MODIFIED" }), changedFiles: 1 });
    w.patches = [{ filename: path, patch: `@@ -1 +1 @@\n-${line.replace(/\d+"/, '0"')}\n+${line}` }];
    const b = boot({ world: w });
    await b.take();
    expect(w.merges).toEqual([]);
  });
// ---- the watch after /lgtm
test("L1 GitHub's facts can't be read (GraphQL spent), comments still can: the permission taken back takes the /lgtm back", async () => {
  let dead = false;
  const b = await approved({ wrap: (r) => async (a, x) => (dead && a.join(" ").includes("defaultBranchRef") ? { code: 1, out: "", err: "API rate limit exceeded" } : r(a, x)) });
  dead = true;
  b.standing.revoke(b.standing.list()[0]!.id);
  for (let i = 0; i < 4; i++) (await b.settle(b.f.look()), b.clock.advance(BLIND_MS));
  expect(b.w.posts).toEqual(["/lgtm", "/lgtm cancel"]);
});
test("L2 the cancel goes through but its answer is lost: how many cancels stand there", async () => {
  let lose = false;
  const b = await approved({ wrap: (r) => async (a, x) => { const y = await r(a, x); return lose && a.join(" ").includes("body=/lgtm cancel") ? { code: 1, out: "", err: "timeout" } : y; } });
  lose = true;
  b.w.pull.labels = some({ name: "hold" });
  for (let i = 0; i < 10; i++) await b.settle(b.f.look());
  expect(b.w.posts.filter((x) => x === "/lgtm cancel").length).toBeLessThanOrEqual(3);
});
test("L3 the reviewer goes on with other work: six later lines push its pass out, and a right approval is taken back", async () => {
  const b = await approved({ judge: (p) => ({ passed: /<review_report>[^<]*passes/.test(p) }) });
  expect(b.acts().at(-1)!.stage).toBe("accepted");
  for (let i = 0; i < 6; i++) b.say("checkpoint", "rev", { taskId: "rev", text: `Tidied my notes, part ${i}.` });
  await b.settle(b.f.look());
  expect(b.w.posts).toEqual(["/lgtm"]);
});
const two = () => { const x = botWorld(); Object.assign(x.pull, { headRefName: "fix/b" }); return x; };
test("L4 a hold said while the look is busy reading another pull request: how long until the approval is taken back", async () => {
  const worlds = new Map([[41, botWorld()], [42, two()]]);
  let slow = false;
  const holds = (p: string) => p.includes("loses data");
  const b = boot({ worlds, setup: (s) => (plain(s), open(s, "t2", "Fix b"), rep(s, "t2", `Opened acme/board#42 at ${S}.`), open(s, "r2", "Review acme/board#42, change nothing."), cmd(s, "r2", "gh pr diff 42"), rep(s, "r2", `acme/board#42 at ${S}: passes.`)),
    judge: async (p) => { if (slow && p.includes("Before acme/board#42")) await new Promise<void>((r) => b.clock.setTimeout(r, 120_000)); return holds(p) ? { clear: [] } : {}; } });
  worlds.get(42)!.pull.labels = some({ name: "hold" }); // for now nothing to read there
  await b.quiet(); accept(b); await b.take();
  expect(b.acts().at(-1)!.stage).toBe("accepted");
  worlds.get(42)!.pull.labels = some(); slow = true;
  b.log.append({ stream: "task:t2", origin: "system", kind: "owned_news", body: { taskId: "t2", pr: "acme/board#42", news: [], seen: { since: "" } } } as never); // Ducter's watch over it saw it move
  let t = b.clock.now();
  while (!b.prompts.some((p) => p.includes("Before acme/board#42")) && b.clock.now() < t + 15 * 60_000) await b.pass(1000);
  expect(b.prompts.some((p) => p.includes("Before acme/board#42"))).toBe(true);
  t = b.clock.now();
  rep(b.say, "t1", `Stop, don't merge ${PR}: it loses data.`);
  while (!b.w.posts.includes("/lgtm cancel") && b.clock.now() < t + 30 * 60_000) await b.pass(1000);
  console.log("L4 seconds until the cancel:", (b.clock.now() - t) / 1000);
  expect(b.clock.now() - t).toBeLessThanOrEqual(30_000);
});
// ---- needless asks
const ok = (n: string, o: Parameters<typeof boot>[0]) => test(`N ${n}`, async () => expect(await boot(o).take()).toMatchObject({ done: { stage: "merged" } }));
const W = (f: (w: World) => void) => { const w = world(); f(w); return w; };
ok("workflows as large as a big repository's (630 KB)", { world: W((w) => (w.repo.workflows = { entries: Array.from({ length: 5 }, (_, i) => ({ name: `f${i}.yml`, object: { text: "x: y\n".repeat(25_000), isTruncated: false, isBinary: false } })) })) });
ok("an early commit called wip", { world: W((w) => (w.commit.message = "wip: first cut")) });
ok("a commit that says 'do not merge' about data", { world: W((w) => (w.commit.message = "Keep both rows when the keys do not merge.")) });
ok("a commit on merging cells, in Chinese", { world: W((w) => (w.commit.message = "表格导出：不要合并单元格")) });
ok("a title on hold-to-talk", { world: W((w) => (w.pull.title = "Hold-to-talk: release on blur")) });
for (const l of ["non-blocking", "lifecycle/frozen", "needs-triage"]) ok(`label ${l}`, { world: W((w) => (w.pull.labels = some({ name: l }))) });
ok("a page about releases", { world: W((w) => Object.assign(w.pull, { files: some({ path: "app/releases/list.tsx", changeType: "MODIFIED" }), changedFiles: 1 })) });
ok("reviewer and writer opened from the same earlier task", { setup: (s) => { open(s, "t0", "Look at the exports."); open(s, "t1", "Fix the export.", { from: "t0" }); cmd(s, "t1", "git push"); rep(s, "t1", `Opened ${PR} at ${S}.`); open(s, "rev", `Review ${PR}, change nothing.`, { from: "t0" }); cmd(s, "rev", "gh pr diff 41"); rep(s, "rev", `${PR} at ${S}: passes.`); } });
ok("a standing reviewer that pushed other work of its own once", { setup: (s) => { writer(s); open(s, "rev", `Review ${PR}, change nothing.`); cmd(s, "rev", "cd ~/notes && git push origin main"); cmd(s, "rev", "gh pr diff 41"); rep(s, "rev", `${PR} at ${S}: passes.`); } });
ok("a reviewer whose test pushes into a scratch repository", { setup: (s) => { writer(s); open(s, "rev", `Review ${PR}, change nothing.`); cmd(s, "rev", "git init --bare /tmp/r.git && git push /tmp/r.git HEAD:main && bun test"); rep(s, "rev", `${PR} at ${S}: passes.`); } });
ok("a reading that writes the ids small", { judge: { clear: ["t1"] } });
ok("a reading that writes the ids with a word", { judge: { clear: ["T1 (writer)"] } });
// ---- a restart, and what is said
test("S1 approved, then a restart with the bot's work still going: nothing is taken back, posted or told again", async () => {
  const b = await approved(); b.f.stop();
  const c = boot({ world: b.w, dir: b.dir, clock: b.clock });
  for (let i = 0; i < 4; i++) await c.settle(c.f.look());
  expect([b.w.posts, c.told()]).toEqual([["/lgtm"], []]);
});
test("S2 the reading changes its mind on the same words after a restart: a right approval is taken back", async () => {
  const b = await approved(); b.f.stop();
  const c = boot({ world: b.w, dir: b.dir, clock: b.clock, judge: { named: "unsure" } });
  for (let i = 0; i < 2; i++) await c.settle(c.f.look());
  expect(b.w.posts).toEqual(["/lgtm"]);
});
test("S3 many changes while approved: never more than one /lgtm and one cancel", async () => {
  const b = await approved();
  for (let i = 0; i < 12; i++) { b.w.pull.labels = i % 2 ? some({ name: "approved" }) : some({ name: "approved" }, { name: "hold" }); await b.settle(b.f.look()); b.clock.advance(10 * 60_000); }
  expect([b.w.posts, b.told().length]).toEqual([["/lgtm", "/lgtm cancel"], 1]);
});
test("S4 a finding said, taken back by the same task a moment later: what stands after", async () => {
  const b = await approved({ judge: (p) => (p.includes("may lose rows") && !p.includes("I was wrong") ? { clear: [] } : {}) });
  rep(b.say, "t1", `${PR} may lose rows.`); await b.settle(b.f.look());
  rep(b.say, "t1", `${PR}: I was wrong, no rows are lost.`); await b.settle(b.f.look()); await b.settle(b.f.look());
  expect(b.acts().at(-1)!.stage).toBe("taken_back"); // held: it stays the person's at this commit
});
test("S5 the workflows are too long to read: what is said is about the workflows", () => {
  expect(FINISH_WHY.cut).toMatch(/workflow|rule/);
});
// ---- the person's own words
const own = async (add: (b: ReturnType<typeof boot>) => void, tasks = ["t1", "rev"]) => {
  const b = boot({ setup: plain }); add(b);
  const deps = { log: b.log, goals: { scopes: () => [], words: () => [], get: () => undefined }, handoffs: () => [], owned: () => [], repoOf: () => "acme/board", standing: () => [] };
  const r = await holdingWords(deps as never, { pr: PR, tasks, at: new Date(Date.now() + 1000).toISOString() });
  // Every message they typed is there with every line of it, one said again and again once; or its row says how much is left out.
  const rows = r.lines.split("\n");
  const typed = b.log.read({ kinds: ["user_msg", "task_event"], limit: 5000 }).filter((e) => e.origin === "user").map((e) => (e.body as J).text as string);
  const bad = typed.filter((t) => { const [head, ...rest] = [...new Set(t.split("\n").map((l) => l.trim()).filter(Boolean))]; const row = rows.find((x) => x.includes(head!.slice(0, 60))); return !row || !(row.includes("characters left out") || rest.every((l) => row.includes(l))); });
  return { whole: !bad.length && r.lines.length < 260_000, held: r.held };
};
const msg = (b: ReturnType<typeof boot>, text: string) => void b.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } } as never);
const inTask = (b: ReturnType<typeof boot>, id: string, text: string) => void b.log.append({ stream: `task:${id}`, origin: "user", kind: "task_event", body: { taskId: id, role: "user", from: "user", text } } as never);
test("nothing said", async () => expect(await own(() => {})).toEqual({ whole: true, held: false }));
test("a few days of ordinary words", async () => expect(await own((b) => { for (let i = 0; i < 300; i++) msg(b, `看一下首页的间距 ${i}，再看看按钮的颜色对不对，不对就改一改`); })).toEqual({ whole: true, held: false }));
test("six pasted logs about other work since the task began", async () => expect(await own((b) => { for (let i = 0; i < 6; i++) msg(b, `为什么报错 ${i}\n${"at foo (bar.ts:1:1)\n".repeat(560)}`); })).toEqual({ whole: true, held: false }));
test("forty pasted logs, every line its own: each cut one says so", async () => expect(await own((b) => { for (let i = 0; i < 40; i++) msg(b, `为什么报错 ${i}。\n${Array.from({ length: 300 }, (_, k) => `at foo${i} (bar.ts:${k}:1)`).join("\n")}`); })).toEqual({ whole: true, held: false }));
test("450 lines typed into other tasks since", async () => expect(await own((b) => { open(b.say as Say, "o", "Other work"); for (let i = 0; i < 450; i++) inTask(b, "o", `继续 ${i}`); })).toEqual({ whole: true, held: false }));
test("one long paste into the very task (a 30k log to fix from)", async () => expect(await own((b) => inTask(b, "t1", `修这个\n${"at foo (bar.ts:1:1)\n".repeat(1500)}`))).toEqual({ whole: true, held: false }));
