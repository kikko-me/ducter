// D1227: who made a commit, by git's own record of the copy: made there, or only brought there. Real git in scratch folders.
import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, Place } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../../core/src/core.ts";
import { independentReview } from "../../core/src/pr-reviewed.ts";
import { madeHere } from "../src/copy-tidy.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const env = { ...process.env, GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@x", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@x", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_EDITOR: "true" };
const sh = (dir: string, cmd: string, x: Record<string, string> = {}) => {
  const r = Bun.spawnSync(["sh", "-ec", cmd], { cwd: dir, env: { ...env, ...x }, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode) throw new Error(r.stderr.toString());
  return r.stdout.toString().trim();
};
function boot() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "made-")));
  dirs.push(root);
  const data = join(root, "data"), up = join(root, "up.git"), w = join(data, "scratch", "t1", "board"), r = join(data, "scratch", "rev", "look");
  mkdirSync(join(data, "scratch", "t1"), { recursive: true });
  mkdirSync(join(data, "scratch", "rev"), { recursive: true });
  sh(root, `git init -q --bare -b main up.git && git clone -q up.git seed 2>/dev/null && cd seed && git checkout -q -b main && echo 1 > a && git add a && git commit -qm one && git push -q origin main`);
  sh(root, `git clone -q '${up}' '${w}'; cd '${w}'; git checkout -q -b fix; echo 2 > b; git add b; git commit -qm "Don't crash (pick)"; git push -q origin fix`);
  const head = () => sh(w, "git rev-parse HEAD");
  const made = async (taskId: string, cwd = join(data, "scratch", taskId), since?: number) => (await madeHere(data, { taskId, cwd, ...(since ? { since } : {}) }))?.flatMap((x) => x.commits);
  return { root, data, up, w, r, head, made };
}

test("the writer's copy made the head; a reviewer that fetched, pulled or checked it out made none", async () => {
  const b = boot();
  sh(b.root, `git clone -q '${b.up}' '${b.r}'; cd '${b.r}'; git fetch -q origin fix; git checkout -q FETCH_HEAD; git checkout -q -b look origin/fix; git checkout -q main; git merge -q origin/fix; git reset -q --hard HEAD~1; git pull -q origin fix; git stash list; git worktree add -q ../r41 origin/fix`);
  expect(await b.made("t1")).toEqual([b.head()]);
  expect(await b.made("rev")).toEqual([]);
});
test("a reviewer that committed a fix of its own made it, however it was typed", async () => {
  const b = boot();
  sh(b.root, `git clone -q '${b.up}' '${b.r}'; cd '${b.r}'; git checkout -q fix; printf 'git add -A\\ngit commit -qm "small fix"\\ngit push -q\\n' > go.sh; echo 3 > c; sh go.sh`);
  sh(b.w, "git pull -q origin fix");
  const fix = sh(b.r, "git rev-parse HEAD");
  expect([await b.made("rev"), (await b.made("t1"))!.includes(fix)]).toEqual([[fix], false]);
});
test("amended, rebased, picked, reverted, squashed, applied and merged there: made there", async () => {
  const b = boot();
  const all: string[] = [];
  const now = (cmd: string, x = {}) => (sh(b.w, cmd, x), all.push(b.head()));
  now("git commit -q --amend -m 'better'");
  sh(b.root, "cd seed && echo 9 > z && git add z && git commit -qm two && git push -q origin main");
  now("git fetch -q; git rebase -q origin/main");
  now("git revert --no-edit HEAD");
  now("git checkout -q -b side origin/main; echo 5 > e; git add e; git commit -qm side; git checkout -q fix; git cherry-pick side");
  now("echo 6 > f; git add f; git commit -qm six; echo 7 >> f; git commit -qam 'fixup! six'; git rebase -q -i --autosquash HEAD~2", { GIT_SEQUENCE_EDITOR: ":" });
  now("git format-patch -1 --stdout > ../p; git reset -q --hard HEAD~1; sleep 1; git am -q ../p");
  now("git merge -q --no-ff -m m side");
  const made = (await b.made("t1"))!;
  expect(all.filter((x) => !made.includes(x))).toEqual([]);
  expect(made).not.toContain(sh(b.root, "cd seed && git rev-parse HEAD"));
});
test("a worktree inside its own copy counts, one beside it that is another's doesn't; a shared folder counts from the turn on; no copy says nothing", async () => {
  const b = boot();
  const repo = join(b.root, "seed");
  sh(repo, "git worktree add -q .worktrees/sub -b sub; cd .worktrees/sub; echo s > s; git add s; git commit -qm sub; cd ../..; git worktree add -q ../other -b other; cd ../other; echo o > o; git add o; git commit -qm other");
  const made = (await b.made("x", repo))!;
  expect([made.includes(sh(repo, "git rev-parse sub")), made.includes(sh(repo, "git rev-parse other"))]).toEqual([true, false]);
  expect(await b.made("x", repo, Math.floor(Date.now() / 1000) + 60)).toEqual([]);
  mkdirSync(join(b.root, "plain"));
  writeFileSync(join(b.root, "plain", "x"), "");
  expect(await b.made("x", join(b.root, "plain"))).toEqual([]); // looked at: nothing was made there
  expect(await b.made("x", join(b.root, "gone"))).toBeUndefined(); // it can't be looked at
});
test("each commit goes with the repository its copy is of", async () => {
  const b = boot();
  sh(b.w, "git remote set-url origin https://github.com/Acme/Board.git");
  sh(b.root, `mkdir -p '${b.r}'; cd '${b.r}'; git init -q; echo n > n; git add n; git commit -qm n`);
  expect(await madeHere(b.data, { taskId: "t1", cwd: join(b.data, "scratch", "t1") })).toEqual([{ repo: "acme/board", commits: [b.head()] }]);
  expect(await madeHere(b.data, { taskId: "rev", cwd: join(b.data, "scratch", "rev") })).toEqual([{ commits: [sh(b.r, "git rev-parse HEAD")] }]);
});

/** An agent whose turn commits when it is told to, where it works. */
const agent = (): HarnessPort => ({
  start: async (spec: { cwd: string }) => {
    const queue: HarnessEvent[] = [];
    let wake: (() => void) | undefined;
    let over = false;
    return {
      id: "s1", canSteer: true, busy: () => false, interrupt: async () => {},
      send: async (text: string) => {
        if (text.includes("commit now")) sh(spec.cwd, "date +%s%N >> n; git add n; git commit -qm 'a step'");
        queue.push({ role: "system", text: "turn completed", turnEnd: true, raw: { kind: "turn_ended", outcome: "completed" } } as HarnessEvent);
        wake?.();
      },
      close: async () => void ((over = true), wake?.()),
      events: () => ({ async *[Symbol.asyncIterator]() { while (!over) { while (queue.length) yield queue.shift()!; if (!over) await new Promise<void>((r) => (wake = r)); } } }),
    };
  },
  available: async () => [],
}) as unknown as HarnessPort;
test("a turn's commits are noted as it ends, each once, a copy that made none is said to be looked at; in the person's own folder only what came since the turn began", async () => {
  const b = boot();
  const repo = join(b.root, "seed");
  const core = startCore({ dataDir: b.data, port: 0, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true }], kind: async () => "laptop" } });
  core.setPartner({ onTrigger: () => {} });
  registerTaskTools(core, {});
  const ids = ["a", "b", "c"];
  const runner = createRunner(core, { harness: agent(), newId: () => ids.shift()!, archiveSweepMs: 0 });
  core.setRunner(runner);
  try {
    const made = (id: string) => core.log.read({ stream: `task:${id}`, kinds: ["commits_made"] }).map((e) => (e.body as Bodies["commits_made"]).commits);
    const until = async (f: () => boolean) => { for (let i = 0; i < 400 && !f(); i++) await Bun.sleep(10); };
    const open = async (brief: string, place: Place) => { const c = await runner.openTask({ persona: "default", title: brief, brief, place }); await runner.whenStarted(c.taskId); return c.taskId; };
    const own: Place = { kind: "repo", device: "local", repoPath: repo };
    const a = await open("commit now", own);
    const at = (core.tasks.get(a)!.place as Extract<Place, { kind: "repo" }>).worktree!;
    await until(() => made(a).length === 1);
    const one = sh(at, "git rev-parse HEAD");
    await runner.send(a, "commit now, again", undefined, "user");
    await until(() => made(a).flat().length === 2);
    await runner.noteMade!(a);
    expect(made(a).filter((x) => x.length)).toEqual([[one], [sh(at, "git rev-parse HEAD")]]);
    expect(made(a).at(-1)).toEqual([]); // each look leaves a note, with what is new, or nothing
    const r = await open("only look", own);
    await until(() => made(r).length > 0);
    expect(made(r).flat()).toEqual([]);
    sh(repo, "echo mine > mine; git add mine; git commit -qm mine");
    await Bun.sleep(1_100);
    const f = await open("commit now", { kind: "folder", device: "local", path: repo } as Place);
    await until(() => made(f).flat().length > 0);
    expect(made(f).flat()).toEqual([sh(repo, "git rev-parse HEAD")]);

    // From the reviewer's real commit to the word on its review: one that only looked is shown to be independent, one that committed isn't.
    const say = (kind: string, id: string, body: object) => core.log.append({ stream: `task:${id}`, origin: "task", kind, body: { taskId: id, ...body } } as never);
    const review = async (id: string, also = "") => {
      const pr = "acme/board#41", head = sh(at, "git rev-parse HEAD");
      ids.push(id);
      await open(`Review ${pr} independently.${also}`, own);
      await until(() => made(id).length > 0);
      say("task_event", id, { role: "assistant", type: "tool", tool: { id: "x", name: "Bash", input: { command: "gh pr diff 41" }, ok: true } });
      say("report", id, { state: "progress", summary: `${pr} at ${head.slice(0, 7)}: passes.`, evidence: [], questions: [] });
      await runner.noteMade!(id);
      return independentReview({ log: core.log, handoffs: () => [], branchOf: () => undefined }, { pr, head, branch: "fix", commits: made(a).flat() });
    };
    expect(await review("fixer", " commit now")).toMatchObject({ by: "fixer", unproven: expect.any(Array) });
    const fine = await review("looker");
    expect([fine?.by, fine?.unproven]).toEqual(["looker", undefined]);
  } finally {
    await runner.dispose();
    await core.stop();
  }
}, 30_000);
