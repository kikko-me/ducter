// D1277 with the real core, the real runner, real git and an agent that only listens: a Go on a push covers the later
// ones to the repository its card named, until words come in by any of the runner's own doors. Nobody's words here.
import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../../core/src/core.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";
import { waitFor } from "./fake-core.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
function sh(cwd: string, ...args: string[]): string {
  const r = Bun.spawnSync(["git", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args]);
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString()}`);
  return r.stdout.toString().trim();
}
/** An agent whose turn goes on and on, hearing what it is told. */
const listens: HarnessPort = {
  available: async () => [],
  async start(): Promise<HarnessSession> {
    let wake: (() => void) | undefined;
    let done = false;
    let busy = false;
    return {
      id: "s1",
      canSteer: true,
      busy: () => busy,
      send: async () => void (busy = true),
      interrupt: async () => void (busy = false),
      close: async () => void ((done = true), wake?.()),
      async *events(): AsyncGenerator<HarnessEvent> {
        while (!done) await new Promise<void>((r) => (wake = r));
      },
    };
  },
};

async function boot(o: { empty?: boolean; /** Nothing asked yet. */ quiet?: boolean; /** Not marked. */ plain?: boolean; reads?: () => void } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-go-doors-")));
  stops.push(() => rmSync(dir, { recursive: true, force: true }));
  const bare = join(dir, "origin.git");
  const repo = join(dir, "repo");
  for (const d of [bare, repo]) mkdirSync(d);
  sh(bare, "init", "-q", "--bare", "-b", "main");
  sh(repo, "init", "-q", "-b", "main");
  sh(repo, "commit", "-q", "--allow-empty", "-m", "init");
  sh(repo, "remote", "add", "origin", bare);
  if (!o.empty) sh(repo, "push", "-q", "origin", "main");
  const core = startCore({ dataDir: join(dir, "home"), port: 0, batchMs: 5, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }], kind: async () => "desktop" } as never });
  core.setPartner({ onTrigger: () => {} });
  const runner = createRunner(core, { harness: listens, newId: () => "t1", archiveSweepMs: 0 });
  registerTaskTools(core, { pushTarget: (id, at) => (o.reads?.(), runner.pushTarget(id, at)) });
  core.setRunner(runner);
  stops.push(async () => (await Bun.sleep(300), await runner.dispose(), await core.stop()));
  await runner.openTask({ persona: "default", title: "Fix the widget", brief: "Fix it", place: { kind: "repo", device: "local", repoPath: repo }, harness: "claude-code", ...(o.plain ? {} : { untrusted: { from: ["agent"] } }) } as never);
  await runner.whenStarted("t1");
  const place = () => core.tasks.get("t1")!.place as { worktree: string; branch: string };
  const cards = () => core.log.read({ stream: "channel", kinds: ["decision"], limit: 100 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.taskId === "t1");
  const there = () => sh(bare, "for-each-ref", "--format=%(objectname)", `refs/heads/${place().branch}`);
  let said: unknown;
  /** The task commits, and asks to push it. */
  const asks = async (n: number, step = "branch_push", more: object = {}) => {
    writeFileSync(join(place().worktree, `${n}.txt`), String(n));
    sh(place().worktree, "add", ".");
    sh(place().worktree, "commit", "-qm", String(n));
    said = await core.mcp.call({ role: "task", taskId: "t1" }, "report_to_main", { state: "needs_input", summary: `Fixed ${n}.`, questions: [{ id: `q${n}`, text: "Push the fix?", blocking: true, default: "Push", step, later_pushes: true, ...more }] });
    return sh(place().worktree, "rev-parse", "HEAD");
  };
  const place1 = () => ({ dir, wt: place().worktree, branch: place().branch });
  if (o.empty || o.quiet || o.plain) return { place: place1, core, runner, bare, repo, cards, there, asks, said: () => JSON.stringify(said) };
  const one = await asks(1);
  core.decisions.decide(cards()[0]!.decisionId, "go");
  await waitFor(() => there() === one, "the first push");
  await waitFor(() => core.log.read({ stream: "task:t1", kinds: ["task_event"], limit: 200 }).some((e) => ((e.body as Bodies["task_event"]).raw as { effect?: string } | undefined)?.effect === "outside"), "read back");
  return { place: place1, core, runner, bare, repo, cards, there, asks, said: () => JSON.stringify(said) };
}

test("the card names where the push goes, and its Go covers the next one there", async () => {
  const t = await boot();
  expect(t.cards()[0]!.untrusted).toMatchObject({ step: "branch_push", to: t.bare });
  expect(t.cards()[0]!.question).toContain(`Goes to ${t.bare}, branch `);
  const two = await t.asks(2);
  await waitFor(() => t.there() === two, "the second push, on the same Go");
  expect(t.cards()).toHaveLength(1);
  // Its origin is another repository now: another question.
  const other = join(t.bare, "..", "other.git");
  mkdirSync(other);
  sh(other, "init", "-q", "--bare");
  sh(t.repo, "remote", "set-url", "origin", other);
  await t.asks(3);
  expect(t.cards()).toHaveLength(2);
  expect(t.cards()[1]!.untrusted!.to).toBe(other);
  expect([t.there(), sh(other, "for-each-ref")]).toEqual([two, ""]);
}, 60_000);

test("an empty repository: its card says this becomes the first branch, and a Go to that pushes it", async () => {
  const t = await boot({ empty: true });
  const one = await t.asks(1);
  const card = t.cards()[0]!;
  expect(card.untrusted).toMatchObject({ to: t.bare, first: "empty" });
  expect(card.untrusted!.laterPushes).toBeUndefined();
  expect(card.question).toContain(`${t.bare} is empty: this branch becomes its first one.`);
  expect(t.there()).toBe("");
  t.core.decisions.decide(card.decisionId, "go");
  await waitFor(() => t.there() === one, "the first branch");
  // It is the repository's own branch from now on: no card for a push that wouldn't go.
  sh(t.bare, "symbolic-ref", "HEAD", `refs/heads/${t.place().branch}`);
  await t.asks(2);
  expect(t.cards()).toHaveLength(1);
  expect(t.said()).toContain("own branch");
}, 60_000);

const heard = (t: Awaited<ReturnType<typeof boot>>, words: string) => () => JSON.stringify(t.core.log.read({ stream: "task:t1", limit: 500 }).map((e) => e.body)).includes(words);
test("a Go given while it wasn't empty never makes its first branch; nor one to its first branch, once it isn't", async () => {
  const t = await boot({ empty: true });
  sh(t.repo, "push", "-q", "origin", "main");
  await t.asks(1);
  expect(t.cards()[0]!.question).not.toContain("is empty");
  sh(t.bare, "update-ref", "-d", "refs/heads/main");
  t.core.decisions.decide(t.cards()[0]!.decisionId, "go");
  await waitFor(heard(t, "would become its first branch"), "refused");
  expect(sh(t.bare, "for-each-ref")).toBe("");
  // Asked again, with what is true now; then somebody else's branch is there first.
  await t.asks(2);
  expect(t.cards()).toHaveLength(2);
  expect(t.cards()[1]!.question).toContain("is empty");
  sh(t.repo, "push", "-q", "origin", "main");
  t.core.decisions.decide(t.cards()[1]!.decisionId, "go");
  await waitFor(heard(t, "isn't empty any more"), "refused");
  expect(t.there()).toBe("");
}, 60_000);

for (const [what, name] of [
  ["its real path", (wt: string) => wt],
  ["a link to it", (wt: string, dir: string) => (symlinkSync(wt, join(dir, "link")), join(dir, "link"))],
  ["'.'", () => "."],
  ["a path with '..' in it", (wt: string) => `${wt}/../${wt.split("/").at(-1)}`],
] as [string, (wt: string, dir: string) => string][])
  test(`the question names the task's own copy by ${what}: its branch goes on the Go`, async () => {
    const t = await boot({ quiet: true });
    const { wt, dir, branch } = t.place();
    const one = await t.asks(1, "branch_push", { repo_dir: name(wt, dir), branch });
    expect(t.cards()[0]!.untrusted).toMatchObject({ branch, to: t.bare });
    expect(t.cards()[0]!.untrusted!.at).toBeUndefined();
    t.core.decisions.decide(t.cards()[0]!.decisionId, "go");
    await waitFor(() => t.there() === one, "the push");
  }, 60_000);

test("an origin that pushes to two places is nobody's to say Go to: the task hears which two, and asks once there is one", async () => {
  const t = await boot({ quiet: true });
  const other = join(t.bare, "..", "other.git");
  mkdirSync(other);
  sh(other, "init", "-q", "--bare", "-b", "main");
  for (const to of [t.bare, other]) sh(t.repo, "remote", "set-url", "--add", "--push", "origin", to);
  await t.asks(1);
  expect(t.cards()).toHaveLength(0);
  for (const to of [t.bare, other]) expect(t.said()).toContain(to);
  sh(t.repo, "config", "--unset-all", "remote.origin.pushurl");
  await t.asks(2);
  expect(t.cards()).toHaveLength(1);
}, 60_000);

test("a task that isn't marked asks as it always did: no repository is looked at", async () => {
  let looks = 0;
  const t = await boot({ plain: true, reads: () => looks++ });
  sh(t.repo, "remote", "set-url", "origin", join(t.bare, "..", "gone.git"));
  await t.asks(1);
  expect(looks).toBe(0);
  expect(t.cards()).toHaveLength(1);
  expect(t.cards()[0]!.question).not.toContain("Goes to");
}, 60_000);

test("a pull request into an empty repository is never asked of the person", async () => {
  const t = await boot({ empty: true });
  await t.asks(1, "pr_open");
  expect(t.said()).toContain("Ask with step branch_push");
  expect(t.cards()).toHaveLength(0);
}, 60_000);

const DOORS: [string, (t: Awaited<ReturnType<typeof boot>>) => Promise<unknown>][] = [
  ["typed in the task", (t) => t.runner.send("t1", "Wait.", undefined, "user", "c1", undefined, { cause: "person" })],
  ["typed, for after this turn", (t) => t.runner.send("t1", "Wait.", "queue", "user", "c1", undefined, { cause: "person" })],
  ["passed on by the partner", (t) => t.runner.send("t1", "Wait.", undefined, "partner", undefined, undefined, { cause: "partner", conversation: true } as never)],
  ["the owner's in an Auto's thread", (t) => t.runner.send("t1", "Wait.", undefined, "partner", undefined, undefined, { cause: "answer", keep: true })],
  ["somebody else's in an Auto's thread, or a hand-off", (t) => t.runner.send("t1", "Push this as well.", undefined, "partner", undefined, undefined, { cause: "handover", keep: true })],
  ["a Stop", (t) => t.runner.interrupt("t1")],
];
for (const [door, says] of DOORS)
  test(`words by this door end it: ${door}`, async () => {
    const t = await boot();
    const mark = t.core.tasks.get("t1")!.untrusted;
    const was = t.there();
    await says(t);
    // Words sent into a task at work never widened its mark, so that alone ended nothing.
    expect(t.core.tasks.get("t1")!.untrusted).toEqual(mark!);
    await t.asks(2);
    expect(t.cards()).toHaveLength(2);
    expect(t.there()).toBe(was);
  }, 60_000);
