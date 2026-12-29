// D1227: what finishing reviewed pull requests asks of GitHub and of the reading, for thirty open ones: it looks
// when something changed, not by the clock. A quiet hour: at most 60 calls and no reading. Any hour: at most 600 and 60.
import { afterEach, expect, test } from "bun:test";
import { accept, boot, cleanups, cmd, open, rep, type Opts, type Say } from "./pr-finish-boot.ts";
import { botWorld, pushedOver, roll, run1, tide, world, type World } from "./pr-finish-world.ts";
afterEach(() => { for (const c of cleanups.splice(0).reverse()) c(); });
const N = 30;
const head = (n: number, turn = 0) => `${(n * 1000 + turn).toString(16).padStart(7, "a")}${"0".repeat(33)}`;
const many = (make: (n: number) => World) =>
  new Map(Array.from({ length: N }, (_, i) => {
    const w = make(41 + i);
    Object.assign(w.pull, { headRefName: `fix/${i}`, headRefOid: head(41 + i) });
    w.commit = { ...w.commit, oid: head(41 + i) };
    return [41 + i, w] as const;
  }));
const passed = (s: Say, n: number, sha = head(n)) => rep(s, `r${n}`, `acme/board#${n} at ${sha.slice(0, 7)}: passes.`);
const setup = (s: Say) => { for (let n = 41; n < 41 + N; n++) (open(s, `w${n}`, "Fix one."), rep(s, `w${n}`, `Opened acme/board#${n} at ${head(n).slice(0, 7)}.`), open(s, `r${n}`, `Review acme/board#${n}, change nothing.`), cmd(s, `r${n}`, `gh pr diff ${n}`), passed(s, n)); };
const start = (worlds: Map<number, World>, o: Opts = {}) => boot({ worlds, setup, branchOf: (id) => (id.startsWith("w") ? `fix/${Number(id.slice(1)) - 41}` : undefined), made: Object.fromEntries([...worlds.keys()].map((n) => [`w${n}`, [head(n)]])), ...o });
/** An hour as the core lives it, minute by minute. */
const hour = async (b: ReturnType<typeof boot>, each?: (min: number) => void) => {
  const [p, c] = [b.prompts.length, b.calls.length];
  for (let m = 0; m < 60; m++) { each?.(m); await b.pass(60_000, 5_000, 60); }
  return { github: b.calls.length - c, readings: b.prompts.length - p };
};
const news = (b: ReturnType<typeof boot>, n: number) => void b.log.append({ stream: `task:w${n}`, origin: "system", kind: "owned_news", body: { taskId: `w${n}`, pr: `acme/board#${n}`, news: [], seen: { since: "" } } } as never);
const within = (x: { github: number; readings: number }, github: number, readings: number) => { if (x.github > github || x.readings > readings) throw new Error(`${JSON.stringify(x)}, more than ${github} and ${readings}`); };

const kinds: [string, (n: number) => World, Opts["judge"]?][] = [
  ["in conflict", () => { const w = botWorld(); w.pull.mergeable = "CONFLICTING"; return w; }],
  ["held by a comment", () => world(), { asks: true }],
  ["waiting for a check", () => { const w = world(); w.commit = { ...w.commit, ...roll("PENDING", run1("test"), run1("e2e", { status: "IN_PROGRESS", conclusion: null })) }; return w; }],
];
for (const [what, make, judge] of kinds)
  test(`a quiet hour, thirty open ones ${what}: at most 60 calls, no reading`, async () => {
    const worlds = many(make);
    const b = start(worlds, judge ? { judge } : {});
    await b.pass(10 * 60_000, 5_000, 60);
    // A preview of every branch, deployed every five minutes, is no change.
    within(await hour(b, (m) => { if (m % 5 === 0) for (const w of worlds.values()) w.repo.deployments = { nodes: [{ environment: "Preview", ref: { name: `branch-${m}` } }] }; }), 60, 0);
  }, 60_000);
test("the busiest hour: every one pushed to, reviewed again, its checks run, approved, spoken of all the time: at most 600 calls, 60 readings", async () => {
  const worlds = many(() => botWorld());
  const b = start(worlds, { judge: (p) => (/Before acme\/board#\d*[13579] /.test(p) ? { asks: true } : {}) });
  await b.pass(3 * 60_000, 5_000, 60);
  const x = await hour(b, (m) => {
    for (const [n, w] of worlds) {
      if (w.pull.state !== "OPEN") continue;
      if ((n + m) % 12 === 0 && !w.posts.length) {
        const sha = head(n, m + 1);
        pushedOver(w, w.pull.headRefOid); // rebased, every time
        w.pull.headRefOid = sha;
        w.commit = { ...w.commit, oid: sha, ...roll("PENDING", run1("test", { status: "IN_PROGRESS", conclusion: null }), tide()) };
        b.say("commits_made", `w${n}`, { taskId: `w${n}`, commits: [sha] });
        rep(b.say, `w${n}`, `Pushed ${sha.slice(0, 7)} to acme/board#${n}.`);
        passed(b.say, n, sha);
      }
      if ((n + m) % 12 === 3) w.commit = { ...w.commit, ...roll("PENDING", run1("test"), tide()) };
      if ((n + m) % 3 === 0) news(b, n);
      if (w.posts.length && (n + m) % 4 === 0) accept(b, w);
      b.say("checkpoint", `w${n}`, { taskId: `w${n}`, text: `Step ${m}.` });
    }
  });
  within(x, 600, 60);
  expect([...worlds.values()].filter((w) => w.posts.length).length).toBeGreaterThan(5); // and it goes on finishing
}, 120_000);
test("the reading doesn't answer, or GitHub doesn't: both are asked less and less", async () => {
  within(await hour(start(many(() => world()), { judge: "fails" })), 60, 30);
  within(await hour(start(many(() => Object.assign(world(), { dead: true })))), 60, 0);
}, 120_000);
test("one approval out among twenty-nine that aren't Ducter's, and a task that talks all the time", async () => {
  const worlds = many((n) => ((w) => (n > 41 && (w.pull.mergeable = "CONFLICTING"), w))(botWorld()));
  const b = start(worlds);
  await b.pass(7 * 60_000, 5_000, 60);
  accept(b, worlds.get(41)!);
  within(await hour(b, () => b.say("checkpoint", "w50", { taskId: "w50", text: "a step" })), 160, 0);
  expect(b.acts().at(-1)!.stage).toBe("accepted");
}, 60_000);
test("thirty plain ones at once: each merged once, two readings each, the last ones in the next hour", async () => {
  const worlds = many(() => world());
  const b = start(worlds);
  await b.pass(5 * 60_000, 5_000, 200);
  expect([...worlds.values()].filter((w) => w.merges.length === 1).length).toBeGreaterThan(20);
  await b.pass(65 * 60_000, 5_000, 60);
  expect([...worlds.values()].map((w) => w.merges.length)).toEqual(Array(N).fill(1));
  within({ github: b.calls.length, readings: b.prompts.length }, 260, 2 * N);
}, 60_000);
