// D1227: the one boot of its tests: production's own arguments, any number of pull requests, every call to GitHub counted.
// Git's word on who made each head (`commits_made`) is the writer's, unless a test says otherwise.
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import type { GhRun } from "@ducter/protocol/src/git-login.ts";
import { approvePr, earlierCommits, finishFacts, glance, mergeWay, unapprovePr, type PrFinishBody } from "@ducter/protocol/src/pr-finish.ts";
import { mergePr } from "@ducter/protocol/src/pr-merge.ts";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import { createPrFinish, finishJudge, QUIET_MS, type FinishRead, type PrFinishDeps } from "../src/pr-finish.ts";
import { independentReview } from "../src/pr-reviewed.ts";
import { openStanding } from "../src/standing.ts";
import { createStill } from "../src/still-true.ts";
import { tempDir } from "./helpers.ts";
import { botWorld, clearAll, testedIn, gh, HEAD, PR, world, type J, type World } from "./pr-finish-world.ts";

export const cleanups: (() => void)[] = [];
export const T0 = Date.parse("2026-05-04T12:00:00Z");
export type Say = (kind: "report" | "checkpoint" | "task_open" | "task_event" | "task_state" | "commits_made", id: string, body: J) => void;
export const S = "6e40aac";
export const rep = (say: Say, id: string, summary: string) => say("report", id, { taskId: id, state: "progress", summary, evidence: [], questions: [] });
export const open = (say: Say, id: string, brief: string, x: J = {}) => say("task_open", id, { taskId: id, title: id, brief, ...x });
export const cmd = (say: Say, id: string, command: string, x: J = {}) => say("task_event", id, { type: "tool", tool: { id: "x", name: "Bash", input: { command }, ok: true, ...x } });
export const writer = (say: Say, n = 41) => (open(say, "t1", "Fix the export and open a pull request."), cmd(say, "t1", "git push -u origin fix/a"), rep(say, "t1", `Opened acme/board#${n} at ${S}.`));
export const reviewer = (say: Say, words = `Reviewed ${PR} at ${S}: passes, nothing left.`, id = "rev") => (open(say, id, `Review ${PR} independently. Change nothing in it.`), cmd(say, id, "gh pr diff 41 -R acme/board"), rep(say, id, words));
export const plain = (say: Say) => (writer(say), reviewer(say));

export interface Opts { world?: World; worlds?: Map<number, World>; setup?: (say: Say) => void; /** Who made which commits; else t1 made each head. */ made?: Record<string, string[]>; /** What the person answered about its repository; else that nothing is deployed. */ deploys?: "yes" | "no"; edited?: PrFinishDeps["edited"]; own?: (...x: Parameters<PrFinishDeps["own"]>) => Awaited<ReturnType<PrFinishDeps["own"]>>; from?: string[]; keep?: boolean; judge?: "fails" | Partial<Record<keyof FinishRead, unknown>> | ((p: string) => J | Promise<J>); handoffs?: J[]; deps?: Partial<PrFinishDeps>; wrap?: (r: GhRun) => GhRun; dir?: ReturnType<typeof tempDir>; clock?: FakeClock; branchOf?: (id: string) => string | undefined }
export function boot(o0: Opts = {}) {
  const o = { deploys: "no" as const, ...o0 };
  const t = o.dir ?? tempDir();
  const clock = o.clock ?? new FakeClock(T0);
  const worlds = o.worlds ?? new Map([[41, o.world ?? world()]]);
  const w = [...worlds.values()][0]!;
  const log = openLog({ path: join(t.dir, "d.db"), persona: "default" });
  const standing = openStanding({ dataDir: t.dir });
  if (!o.dir && o.keep !== false) standing.keepFinish({ card: "d_card", orgs: ["acme"], quote: "acme 里我自己的 PR，复查过就合并", at: "2026-05-04T01:00:00Z" });
  const say: Say = (kind, id, body) => void log.append({ stream: `task:${id}`, origin: "task", kind, body } as never);
  if (!o.dir) (o.setup ?? plain)(say);
  if (!o.dir) for (const [id, commits] of Object.entries(o.made ?? { t1: [...new Set([...worlds.values()].map((x) => x.pull.headRefOid as string))] })) say("commits_made", id, { taskId: id, commits });
  const note = (id: string) => say("commits_made", id, { taskId: id, commits: [] });
  if (!o.dir) for (const e of log.read({ kinds: ["task_open"], limit: 1000 })) note(e.stream.slice(5));
  const calls: { at: number; what: string }[] = [];
  const base: GhRun = async (args, x) => {
    const line = args.join(" ");
    calls.push({ at: clock.now(), what: line.includes("states:MERGED") ? "way" : line.includes("defaultBranchRef") ? "facts" : line.includes("/comments") ? "post" : line.includes("/compare/") ? "compare" : line.includes("/files") ? "files" : /pulls\/\d+$/.test(line) ? "glance" : "other" });
    const n = Number(/ p=(\d+)/.exec(line)?.[1] ?? / n=(\d+)/.exec(line)?.[1] ?? /^pr merge (\d+)/.exec(line)?.[1] ?? /(?:issues|pulls)\/(\d+)/.exec(line)?.[1] ?? [...worlds.keys()][0]);
    const ww = worlds.get(n) ?? w;
    return gh(ww, () => clock.now())(args.map((a) => a.replace(new RegExp(`/(issues|pulls)/${n}(?=/|$)`), "/$1/41")), x);
  };
  const run = o.wrap ? o.wrap(base) : base;
  const lines = new Map();
  const prompts: string[] = [];
  const said: string[] = [];
  const f = createPrFinish({
    log, clock,
    goFor: (pr) => standing.allows("pr_finish", pr),
    still: () => ((s) => (id) => s({ would: "go", words: `rule:${id}` }) === undefined)(createStill({ log, on: () => true, asksFirst: (id) => !!standing.asksFirst(id), standing: () => standing.list() })()),
    facts: (pr) => finishFacts(pr, run, lines), glance: (pr) => glance(pr, run), earlier: (pr, base, head) => earlierCommits(pr, base, head, run), way: (repo) => mergeWay(repo, run),
    review: (a, now) => independentReview({ log, handoffs: () => (o.handoffs ?? []) as never, branchOf: o.branchOf ?? ((id) => (id === "t1" ? "fix/a" : undefined)), repoOf: () => "acme/board" }, a, now),
    deploys: () => o.deploys, onStanding: (fn) => standing.onChange(fn),
    // The runner looks at the copies of these now: nothing new was made in them.
    prove: async (ids) => ids.forEach(note),
    from: () => o.from ?? [], edited: o.edited, own: async (...x) => (o.own ?? (() => ({ lines: "", held: false })))(...x),
    judge: () => finishJudge(async (p) => {
      prompts.push(p);
      if (o.judge === "fails") throw new Error("no answer");
      const j = typeof o.judge === "function" ? await o.judge(p) : o.judge;
      return { text: JSON.stringify({ passed: true, reviewer: true, held: false, asks: false, named: false, ships: false, tested: testedIn(p), ...clearAll(p), ...j }) };
    }),
    approve: (pr) => approvePr(pr, run), unapprove: (pr, again) => unapprovePr(pr, run, again),
    merge: (a, still) => mergePr({ ...a, exact: true }, { run, sleep: async () => {} }, still),
    open: () => [...worlds].filter(([, x]) => x.pull.state === "OPEN").map(([n, x]) => ({ pr: `acme/board#${n}`, head: x.pull.headRefOid, branch: x.pull.headRefName })),
    say: (id, pr, why) => void said.push(`${id} ${pr} ${why}`),
    ...o.deps,
  });
  cleanups.push(() => f.stop(), () => log.close(), ...(o.dir ? [] : [t.cleanup]));
  const settle = async <R>(p: Promise<R>): Promise<R> => {
    let over = false;
    void p.finally(() => (over = true)).catch(() => {});
    for (let i = 0; i < 4000 && !over; i++) // waits it takes by itself are on the fake clock
      (await Bun.sleep(0), i % 10 === 9 && !over && clock.advance(2_000));
    return p;
  };
  const take = (pr = PR) => settle(f.take(pr));
  return {
    f, log, standing, w, worlds, prompts, said, clock, dir: t, take, settle, say, calls,
    quiet: async () => (await take(), clock.advance(QUIET_MS), take()),
    /** Time as the core lives it: its own timer, small steps. */
    pass: async (ms: number, step = 1_000, turns = 6) => { for (let x = 0; x < ms; x += step) { clock.advance(step); for (let i = 0; i < turns; i++) await Bun.sleep(0); } },
    /** Each step once, however many times it was written down. */
    stages: () => log.read({ stream: "asks", kinds: ["pr_finish"], limit: 1000 }).map((e) => (e.body as PrFinishBody).stage).filter((x, i, all) => x !== all[i - 1]),
    acts: () => log.read({ stream: "asks", kinds: ["pr_finish"], limit: 1000 }).map((e) => e.body as PrFinishBody),
    told: () => log.read({ stream: "channel", kinds: ["job_status"], limit: 100 }).map((e) => (e.body as Bodies["job_status"]).text!),
  };
}
export const accept = (b: { w: World; clock: FakeClock }, w = b.w) => w.pull.timelineItems.nodes.push({ createdAt: new Date(b.clock.now()).toISOString(), label: { name: "approved" }, actor: { login: "tidy-bot" } });
export const approved = async (o: Opts = {}) => {
  const b = boot({ world: botWorld(), ...o });
  await b.quiet();
  accept(b);
  b.w.pull.labels = { totalCount: 1, nodes: [{ name: "approved" }] };
  await b.take();
  return b;
};
