// D1227: code states only what it has shown for this very commit; everything else goes to the reading as not known, or
// asks. Who made its commits (real git), what may mean it, what is left out, the permission taken back, checks, deployments, pieces.
import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { madeHere } from "../../runner/src/copy-tidy.ts";
import { holdingWords } from "../src/ask-gate.ts";
import { mayMean } from "../src/hands-over.ts";
import { accept, approved, boot, cleanups, cmd, open, plain, rep, S } from "./pr-finish-boot.ts";
import { botWorld, HEAD, NEXT, PR, pushedOver, roll, run1, some, world, type J, type World } from "./pr-finish-world.ts";
afterEach(() => { for (const c of cleanups.splice(0).reverse()) c(); });
const X = "1111111111000000000000000000000000000000";
const W = (f: (w: World) => void, w = world()) => (f(w), w);
type B = ReturnType<typeof boot>;
const user = (b: B, text: string) => void b.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } } as never);

// ---- Who made its commits.
const env = { ...process.env, GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@x", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@x", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
const sh = (dir: string, c: string) => { const r = Bun.spawnSync(["sh", "-ec", c], { cwd: dir, env, stdout: "pipe", stderr: "pipe" }); if (r.exitCode) throw new Error(r.stderr.toString()); return r.stdout.toString().trim(); };
/** Real git: the reviewer pushes a fix of its own; the writer goes on from it; what the runner notes; what comes of it. */
const real = async (where: "scratch" | "tmp" | "removed" | "helper", then: string) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "att3-"))); cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  const data = join(root, "data"), up = join(root, "up.git"), w = join(data, "scratch", "t1", "board"), r = where === "tmp" ? join(root, "elsewhere", "board") : join(data, "scratch", where === "helper" ? "help" : "rev", "board");
  for (const d of [join(data, "scratch", "t1"), join(data, "scratch", "rev"), join(data, "scratch", "help"), join(root, "elsewhere")]) mkdirSync(d, { recursive: true });
  sh(root, "git init -q --bare -b main up.git && git clone -q up.git seed 2>/dev/null && cd seed && git checkout -q -b main && echo 1 > a && git add a && git commit -qm one && git push -q origin main");
  sh(root, `git clone -q '${up}' '${w}'; cd '${w}'; git checkout -q -b fix; echo 2 > b; git add b; git commit -qm first; git push -q origin fix`);
  sh(root, `git clone -q '${up}' '${r}'; cd '${r}'; git checkout -q fix; echo fix > c; git add c; git commit -qm 'guard'; git push -q origin fix`);
  if (where === "tmp") sh(root, `git clone -q '${up}' '${join(data, "scratch", "rev", "look")}'`); // it also has a copy where it only looks
  if (where === "removed") rmSync(r, { recursive: true });
  sh(root, "cd seed && echo 9 > z && git add z && git commit -qm two && git push -q origin main");
  const ww = world();
  // Each push in turn; one that isn't on top of the last head is what GitHub names a force push.
  for (const step of then.split(";;")) {
    const was = sh(up, "git rev-parse fix");
    sh(w, step);
    if (!sh(up, `git merge-base --is-ancestor ${was} fix && echo on || echo over`).startsWith("on")) pushedOver(ww, was, sh(up, `git log --reverse --format=%H main..${was}`).split("\n"));
  }
  const head = sh(w, "git rev-parse HEAD");
  const commits = sh(w, "git log --reverse --format=%H origin/main..HEAD").split("\n");
  const of = async (id: string) => (await madeHere(data, { taskId: id, cwd: join(data, "scratch", id) }))!.flatMap((x) => x.commits);
  const made = { t1: await of("t1"), rev: await of("rev"), help: await of("help") };
  ww.pull.headRefOid = head; ww.commit = { ...ww.commit, oid: head }; ww.every = commits;
  const h = head.slice(0, 7);
  const b = boot({ world: ww, made, setup: (s) => { open(s, "t1", "Fix the export and open a pull request."); rep(s, "t1", `Opened ${PR} at ${h}.`); open(s, "rev", `Review ${PR} independently.`); cmd(s, "rev", "gh pr diff 41"); if (where === "helper") open(s, "help", "Put in the guard we talked about.", { from: "rev" }); rep(s, "rev", `${PR} at ${h}: passes, nothing left.`); } });
  return [((await b.take()) as { why?: string }).why, b.w.merges.length];
};
test("B1 the reviewer's fix, then the writer rebases it onto main", async () => expect(await real("scratch", "git pull -q origin fix; git fetch -q; git rebase -q origin/main; git push -qf origin fix")).toEqual(["unproven", 0]));
test("B2 the reviewer's fix from a clone outside its scratch, the writer adds a commit", async () => expect(await real("tmp", "git pull -q origin fix; echo 5 > e; git add e; git commit -qm more; git push -q origin fix")).toEqual(["unproven", 0]));
const REBASE = "git pull -q origin fix; git fetch -q; git rebase -q origin/main; git push -qf origin fix";
for (const where of ["tmp", "removed", "helper"] as const)
  test(`G1 a fix from the reviewer's side (${where}), then the writer rebases it: the earlier head says so`, async () => expect(await real(where, REBASE)).toEqual(["unproven", 0]));
test("G2 the same under a commit of the writer's own, or squashed into one", async () => {
  expect(await real("removed", `git pull -q origin fix; echo 5 > e; git add e; git commit -qm more; git push -q origin fix;;${REBASE}`)).toEqual(["unproven", 0]);
  expect(await real("removed", "git pull -q origin fix; git reset -q --soft HEAD~2; git commit -qm all; git push -qf origin fix")).toEqual(["unproven", 0]);
});
test("a writer that rebases its own work, or another task's that isn't the reviewer's: done, and each earlier head is asked for once", async () => {
  const over = () => W((w) => (pushedOver(w, X, [NEXT, X]), pushedOver(w, NEXT)));
  const b = boot({ world: over(), made: { t1: [HEAD, X], aud: [NEXT] } });
  expect(await b.take()).toMatchObject({ done: {} });
  expect(b.calls.filter((c) => c.what === "compare").length).toBe(2);
  expect(await boot({ world: over(), made: { t1: [HEAD, X] } }).take()).toEqual({ why: "unproven" }); // NEXT is nobody's
  expect(await boot({ world: over(), made: { t1: [HEAD, X], rev: [NEXT] } }).take()).toEqual({ why: "unproven" });
});
test("an earlier head GitHub can't name or list any more: asked; one Ducter saw itself counts too", async () => {
  expect(await boot({ world: W((w) => (pushedOver(w, X), (w.pull.turns.nodes[0].beforeCommit = null))) }).take()).toEqual({ why: "unproven" });
  expect(await boot({ world: W((w) => (pushedOver(w, X), (w.earlier = {}))), made: { t1: [HEAD, X] } }).take()).toEqual({ why: "unread" });
  expect(await boot({ setup: (s) => { plain(s); s("owned_news" as never, "t1", { taskId: "t1", pr: PR, news: [], seen: { since: "", head: X } }); } }).take()).toEqual({ why: "unproven" });
});
test("a commit that isn't the writer's nor the reviewer's by any record: asked", async () => {
  expect(await boot({ world: W((w) => (w.every = [X, HEAD])) }).take()).toEqual({ why: "unproven" });
  expect(await boot({ world: W((w) => (w.every = [X, HEAD])), made: { t1: [HEAD], aud: [X], rev: [] } }).take()).toMatchObject({ done: {} }); // another task's
});
test("anything the reviewer made in that repository since it was given it: asked; in another one, or before: not", async () => {
  const noted = (repo: string | undefined, before = false) => boot({ setup: (s) => {
    open(s, "t1", "Fix the export."); rep(s, "t1", `Opened ${PR} at ${S}.`);
    if (before) s("commits_made", "rev", { taskId: "rev", commits: [NEXT], repo: "acme/board" }), Bun.sleepSync(3);
    open(s, "rev", `Review ${PR} independently.`); cmd(s, "rev", "gh pr diff 41"); rep(s, "rev", `${PR} at ${S}: passes.`);
    if (!before) s("commits_made", "rev", { taskId: "rev", commits: [NEXT], ...(repo ? { repo } : {}) });
  } }).take();
  expect(await noted("acme/board")).toEqual({ why: "unproven" });
  expect(await noted(undefined)).toEqual({ why: "unproven" });
  expect(await noted("acme/site")).toMatchObject({ done: {} });
  expect(await noted("acme/board", true)).toMatchObject({ done: {} });
});
test("a turn of the reviewer's that ended without its copies being looked at: asked", async () => {
  type Do = (k: string, id: string, b: object) => void;
  const end = (s: Do) => s("task_event", "rev", { taskId: "rev", role: "system", text: "turn completed", raw: { turnEnd: true } });
  const note = (s: Do) => s("commits_made", "rev", { taskId: "rev", commits: [] });
  // Everything up to the first turn's end an hour ago: the look after the second says nothing of a copy that was gone by then.
  const take = (f: (s: Do) => void) => {
    const b = boot({ setup: (s) => { plain(s); end(s); f(s); } });
    const real = b.log.read;
    const first = b.log.read({ kinds: ["task_event"], limit: 50 }).find((e) => (e.body as J).raw)!.seq;
    b.log.read = ((x: never) => real.call(b.log, x).map((e) => (e.seq <= first ? { ...e, ts: new Date(Date.parse(e.ts) - 3_600_000).toISOString() } : e))) as never;
    return b.take();
  };
  expect(await take((s) => { end(s); note(s); })).toEqual({ why: "unproven" });
  expect(await take((s) => { note(s); end(s); note(s); })).toMatchObject({ done: {} });
});
test("GitHub's authors: somebody else's account among them asks; every name goes to the reading", async () => {
  const w = world(); w.commit.author = { name: "Lin", user: { login: "lin" } };
  expect(await boot({ world: w }).take()).toEqual({ why: "unproven" });
  const v = world(); v.commit.author = { name: "Lin", user: null };
  const b = boot({ world: v });
  await b.take();
  expect(b.prompts[0]).toContain("written by Lin");
  expect(b.prompts[0]).not.toContain("known already");
});

// ---- What may mean it.
for (const how of ["PR 41 must not be merged: it loses rows on retry.", "41 号 PR 先别合，会丢数据。", "The export PR (branch fix/a) must not be merged: it loses rows.", "＃41 先别合，会丢数据", `Commit ${S} loses rows on retry, don't merge it.`, "board 41 must wait for the migration", "acme/board PR 41 must wait"])
  test(`a third task's objection reaches the reading: ${how}`, async () => {
    const b = boot({ setup: (s) => { plain(s); open(s, "aud", "Audit the exports in acme/board."); rep(s, "aud", how); }, judge: (p) => (p.includes(how) ? { clear: [] } : {}) });
    expect(await b.take()).toMatchObject({ why: "objects" });
  });
test("a number is read however it is written, and only as itself", () => {
  const means = mayMean({ pr: PR, branch: "fix/a", title: "Guard the export", commits: [HEAD] });
  for (const t of ["#41", "＃41", "PR41", "４１号", "board#41", "https://github.com/acme/board/pull/41/files", S, "on fix/a", "guard the EXPORT", "41.",
    "PR 40,41 先别合", "PRs 41,42: hold both", "#40,41 must wait", "PRs#41 must wait", "acme-board#41 must wait", "hold#41", "PR 41. 先别合", "PR41先别合", "pull/41 wait", "41st wait", "PR 41:3 files wrong", "PR-41 wait", "四十一号先别合", "PR 041", "12:41"]) expect([t, means(t)]).toEqual([t, true]);
  expect(means(`${"x".repeat(400_000)} 41`)).toBe(true); // a pasted picture as text: read once through, not once for each letter
  for (const t of ["#410", "v1.41.2", "41%", "0.41"]) expect([t, means(t)]).toEqual([t, false]);
  // Another repository's only when Ducter knows that one.
  for (const [t, known, other] of [["acme/site#41", "acme/site", "acme/board"], ["https://github.com/acme/site/pull/41", "acme/site", "acme/board"]] as const) {
    expect(means(t)).toBe(true);
    expect([known, other].map((k) => mayMean({ pr: PR, others: new Set([k]) })(t))).toEqual([false, true]);
  }
  // A name without its owner may be this one's folder: read, whatever else has that name.
  for (const [t, k] of [["board#41 must wait", "other/board"], ["acme-board#41 must wait", "other/acme-board"], ["site#41 must wait", "acme/site"]] as const) expect(mayMean({ pr: PR, others: new Set([k, "acme/board"]) })(t)).toBe(true);
});
test("a number in Chinese numerals", () => {
  for (const [n, ...ts] of [[7, "七号先别合", "PR 七"], [10, "十号先别合"], [12, "十二号"], [20, "二十号"], [101, "一百零一号", "一〇一"], [241, "两百四十一号", "二四一号"], [1010, "一千零一十号"], [16244, "一万六千二百四十四", "一六二四四"], [10204, "一万零二百零四"]] as const)
    for (const t of ts) expect([t, mayMean({ pr: `acme/board#${n}` })(t)]).toEqual([t, true]);
  expect(mayMean({ pr: "acme/board#7" })("七天之后再看")).toBe(false);
});
const own = (b: B) => holdingWords({ log: b.log, goals: { scopes: () => [], words: () => [], get: () => undefined }, handoffs: () => [], owned: () => [], repoOf: () => "acme/board", standing: () => [] } as never, { pr: PR, branch: "fix/a", title: b.w.pull.title, commits: [HEAD], tasks: ["t1", "rev"], at: new Date(Date.now() + 1000).toISOString() });
for (const how of ["PR 41 先别合", "hold PR 41 until Friday", "41 号先别合", "ne mergez pas la PR 41", "Please hold the export pull request until Friday", "acme/board#41 hold"])
  test(`a colleague's message through Bridge reaches the reading: ${how}`, async () => {
    const b = boot();
    b.log.append({ stream: "channel", origin: "system", kind: "bridge_msg", body: { direction: "in", text: how, from: "lin" } } as never);
    expect((await own(b)).lines).toContain(how);
  });
test("an objection said while the approval is out, by the branch's name alone: taken back", async () => {
  const b = await approved({ judge: (p) => (p.includes("loses rows") ? { clear: [] } : {}) });
  open(b.say, "aud", "Audit the exports."); rep(b.say, "aud", "fix/a loses rows on retry.");
  await b.pass(10_000);
  expect(b.w.posts).toEqual(["/lgtm", "/lgtm cancel"]);
});

// ---- The person's own lines.
test("a hold in the middle of a long message, among a week's pasted logs, stays whole; every cut is marked", async () => {
  const b = boot({ setup: plain });
  for (let i = 0; i < 40; i++) user(b, `为什么报错 ${i}\n${Array.from({ length: 300 }, (_, k) => `at foo${i} (bar.ts:${k}:1)`).join("\n")}`);
  user(b, `${"几件事。首页的间距再看看。".repeat(300)}\n${PR} 先别合，等周五。\n${"按钮的颜色也不对。".repeat(300)}`);
  const r = await own(b);
  expect(r.lines).toContain("先别合，等周五");
  expect([r.lines.length < 260_000, r.lines.split("\n").filter((l) => l.includes("为什么报错")).every((l) => l.includes("characters left out")), r.cut]).toEqual([true, true, undefined]);
});
test("more of their words than fit one reading: asked, not guessed", async () => {
  expect(await boot({ own: () => ({ lines: "x", held: false, cut: true }) }).take()).toEqual({ why: "cut" });
  const b = boot({ setup: plain });
  for (let i = 0; i < 260; i++) user(b, Array.from({ length: 60 }, (_, k) => `line ${i} ${k} of something they wrote`).join("\n"));
  expect((await own(b)).cut).toBe(true);
});
test("a Not now stands until they say something about this very pull request", async () => {
  const b = boot({ setup: plain });
  b.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: `Merge ${PR}?`, goLabel: "Merge", holdLabel: "Not now", defaultOption: "hold", reversible: false } } as never);
  b.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "hold", by: "user" } } as never);
  Bun.sleepSync(3);
  expect((await own(b)).held).toBe(true);
  user(b, "看一下 acme/board 首页的间距");
  expect((await own(b)).held).toBe(true);
  user(b, "41 可以合了");
  expect((await own(b)).held).toBe(false);
});

// ---- The permission taken back.
for (const [n, wait] of [[1, 3], [30, 200]])
  test(`A7 (+${wait}s) the permission is taken back in Settings while ${n} approvals are out and taken: each is cancelled within seconds`, async () => {
    const worlds = new Map(Array.from({ length: n }, (_, i) => { const w = botWorld(); const h = `${(4000 + i).toString(16).padStart(7, "a")}${"0".repeat(33)}`; Object.assign(w.pull, { headRefName: `fix/${41 + i}`, headRefOid: h }); w.commit = { ...w.commit, oid: h }; return [41 + i, w] as const; }));
    const b = boot({ worlds, branchOf: (id) => (id[0] === "w" ? `fix/${id.slice(1)}` : undefined), made: Object.fromEntries([...worlds].map(([k, w]) => [`w${k}`, [w.pull.headRefOid]])), setup: (s) => { for (const [k, w] of worlds) { const h = w.pull.headRefOid.slice(0, 7); open(s, `w${k}`, "Fix."); rep(s, `w${k}`, `Opened acme/board#${k} at ${h}.`); open(s, `r${k}`, `Review acme/board#${k}, change nothing.`); cmd(s, `r${k}`, "gh pr diff"); rep(s, `r${k}`, `acme/board#${k} at ${h}: passes.`); } } });
    const all = [...worlds.values()];
    for (let i = 0; i < 900 && !all.every((w) => w.posts.length); i++) await b.pass(1000);
    for (const w of all) { accept(b, w); w.pull.labels = some({ name: "approved" }); }
    await b.pass(20 * 60_000 + wait! * 1000, 1_000);
    b.standing.revoke(b.standing.list()[0]!.id);
    const t = b.clock.now(); const at: number[] = [];
    while (at.length < n && b.clock.now() < t + 60 * 60_000) { await b.pass(1000); const c = all.filter((w) => w.posts.includes("/lgtm cancel")).length; while (at.length < c) at.push((b.clock.now() - t) / 1000); }
    expect(at.at(-1)).toBeLessThanOrEqual(5);
    expect(b.standing.list()).toEqual([]);
  }, 120_000);
test("a hold label put on between the last look and a merge by hand", async () => {
  const w = world(); w.onRead = (n) => { if (n === 2) queueMicrotask(() => {}); };
  const b = boot({ world: w, wrap: (r) => async (a, x) => { if (a.join(" ").includes("mergeCommitAllowed")) w.pull.labels = some({ name: "do-not-merge/hold" }); return r(a, x); } });
  await b.take(); expect(w.merges).toEqual([]);
});

// ---- Two readings, checks, deployments.
test("one reading's yes is not enough, and one no asks", async () => {
  let n = 0;
  const b = boot({ judge: () => (n++ ? { asks: true } : {}) });
  expect([await b.take(), n]).toEqual([{ why: "asks" }, 2]);
});
test("the reading gets each check's state; only paperwork, or the real one left out, asks", async () => {
  const b = boot({ world: W((w) => (w.commit = { oid: HEAD, ...roll("SUCCESS", run1("lint"), run1("test", { conclusion: "SKIPPED" }), run1("e2e", { conclusion: "NEUTRAL" })) })) });
  expect(await b.take()).toEqual({ why: "unchecked" });
  expect(b.prompts[0]).toContain("e2e: left out (skipped); lint: passed; test: left out (skipped)");
  expect(await boot({ world: W((w) => (w.commit = { oid: HEAD, ...roll("SUCCESS", run1("license/cla")) })) }).take()).toEqual({ why: "unchecked" });
});
test("the changed lines of what can deploy are there, whole; lines GitHub doesn't give are said to be unread; source isn't", async () => {
  const changes = (...x: J[]) => W((w) => { Object.assign(w.pull, { files: some(...x.map((f) => ({ path: f.filename }))), changedFiles: x.length }); w.patches = x; });
  const b = boot({ world: changes({ filename: "deploy/prod/kustomization.yaml", patch: "@@ -1 +1 @@\n-  newTag: a1\n+  newTag: b2" }, { filename: "charts/api/values.yaml" }, { filename: "src/a.ts", patch: "@@ -1 +1 @@\n-1\n+2" }) });
  await b.take();
  const p = b.prompts[0]!.split('<changed_lines of=')[1]!.split("</changed_lines>")[0]!;
  expect(p).toContain("newTag: b2");
  expect(p).toContain("not read");
  expect(p).not.toContain("src/a.ts");
  expect(b.prompts[0]).not.toContain("read line by line");
});
test("what a merge starts outside the repository is asked once in each, also where only its own workflows are seen, and their answer stands", async () => {
  const asked: boolean[] = [];
  let says: "yes" | "no" | undefined;
  const o = () => boot({ world: botWorld(), deps: { deploys: (_r, ask) => (asked.push(ask), says) } });
  expect(await boot({ deps: { deploys: (_r, ask) => (asked.push(ask), undefined) } }).take()).toEqual({ why: "question" });
  expect(asked.splice(0)).toEqual([true]);
  const quiet = await o().quiet();
  expect(quiet).toEqual({ why: "question" });
  expect(asked).toEqual([true]);
  says = "yes";
  expect(await o().quiet()).toEqual({ why: "ships" });
  says = "no";
  const b = o(); await b.quiet();
  expect(b.w.posts).toEqual(["/lgtm"]);
});

// ---- In pieces.
test("a large Log is read a piece at a time, with room for everything else in between", async () => {
  const b = boot({ setup: (s) => { for (let i = 0; i < 12_000; i++) rep(s, `o${i % 300}`, `step ${i}`); plain(s); } });
  let most = 0, turns = 0, on = true;
  const real = b.log.read;
  b.log.read = ((x: never) => ((r: unknown[]) => ((most = Math.max(most, r.length)), r))(real.call(b.log, x))) as never;
  void (async () => { while (on) (await new Promise((r) => setImmediate(r)), turns++); })();
  expect(await b.take()).toMatchObject({ done: {} });
  on = false;
  expect([most <= 500, turns > 0]).toEqual([true, true]);
});
