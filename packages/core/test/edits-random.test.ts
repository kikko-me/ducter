// D1285: an edit of the person's own is never left out of a merge in silence, and never written twice. Real files, real
// git, files full of equal lines, two tasks with a copy each on one pull request, answers that get lost; every merge that
// goes is checked against what really happened, not against what Ducter thinks. Over a second: the ten ways an edit got
// lost before were each a different order of the same few steps, and only many orders of them find the next one.
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import type { GhRun } from "@ducter/protocol/src/git-login.ts";
import type { WbAnswer, WbRequest } from "@ducter/protocol/src/workbench.ts";
import { wbOp } from "../../runner/src/workbench.ts";
import { FakeClock } from "../src/clock.ts";
import { createEdits, leftIn } from "../src/edits.ts";
import { createPrMerges } from "../src/pr-merges.ts";
import { createWbFrames } from "../src/workbench.ts";

const PR = "me/repo#7", FILES = ["a.ts", "b.ts"], WORDS = ["}", "", "  return x;", "}", "end"];
const [SEEDS, STEPS] = [(process.env.DUCTER_EDIT_SEEDS ?? "1,2,3").split(",").map(Number), Number(process.env.DUCTER_EDIT_STEPS ?? 45)];

async function run(seed: number): Promise<{ merges: number; refused: number; retried: number }> {
  let s = seed * 7919;
  const R = (n: number) => ((s = (s * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-edits-r-"))), origin = join(dir, "o.git");
  const git = (at: string, ...a: string[]) => Bun.spawnSync(["git", "-C", at, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  const say = (at: string, ...a: string[]) => git(at, ...a).stdout.toString().trim();
  const trail: string[] = [];
  try {
    Bun.spawnSync(["git", "init", "-q", "--bare", "-b", "ducter/t", origin]);
    const roots: Record<string, string> = { t1: join(dir, "one"), t2: join(dir, "two") };
    Bun.spawnSync(["git", "clone", "-q", origin, roots.t1!]);
    git(roots.t1!, "switch", "-qc", "ducter/t");
    for (const f of FILES) writeFileSync(join(roots.t1!, f), Array.from({ length: 8 }, () => WORDS[R(WORDS.length)]).join("\n") + "\n");
    git(roots.t1!, "add", "."), git(roots.t1!, "commit", "-qm", "init"), git(roots.t1!, "push", "-qu", "origin", "ducter/t");
    Bun.spawnSync(["git", "clone", "-q", origin, roots.t2!]);

    const clock = new FakeClock(Date.parse("2027-01-01T10:00:00Z")), data = join(dir, "data");
    const place = (t: string) => ({ kind: "repo", repoPath: roots[t]!, worktree: roots[t]!, branch: "ducter/t", baseBranch: "main" }) as Place;
    const op = (t: string, q: WbRequest) => wbOp({ taskId: t, cwd: roots[t]!, place: place(t), dataDir: data }, q);
    const head = () => say(origin, "rev-parse", "ducter/t");
    let merged = false, lose = false;
    const edits = createEdits({ dataDir: data, clock, closed: () => false });
    const frames = createWbFrames({
      log: { read: () => [] } as never, exclude: () => [], edits,
      runner: () => ({ workbench: async (t: string, q: WbRequest) => {
        const a = await op(t, q);
        if (lose && q.op === "edit") throw ((lose = false), Object.assign(new Error("offline"), { code: "offline" }));
        return a;
      } }) as never,
    });
    const gh: GhRun = async (args) => {
      const a = args.join(" "), ok = (out = "") => ({ code: 0, out, err: "" });
      if (a.startsWith("api graphql")) return ok(JSON.stringify({ data: { repository: { mergeCommitAllowed: true, squashMergeAllowed: true, rebaseMergeAllowed: false, viewerDefaultMergeMethod: "SQUASH", viewerPermission: "WRITE", pullRequest: { id: "P", url: "u", state: merged ? "MERGED" : "OPEN", isDraft: false, headRefOid: head(), baseRefName: "main", mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", reviewDecision: null, viewerCanUpdateBranch: true, isInMergeQueue: false, isMergeQueueEnabled: false, reviewRequests: { nodes: [] }, mergeCommit: merged ? { oid: "c".repeat(40) } : null, commits: { nodes: [{ commit: { statusCheckRollup: null } }] } } } } }));
      return a.startsWith("pr merge") ? ((merged = true), ok()) : { code: 1, out: "", err: a };
    };
    const tasks = { get: (t: string) => ({ taskId: t, title: t, place: place(t), attention: "done", prs: [{ pr: PR, state: "open" }] }) };
    const merges = createPrMerges({
      log: { read: () => [], append: () => {} } as never, tasks: tasks as never, clock, gh: { run: gh, sleep: async () => {} }, onPr: () => ["t1", "t2"],
      leftOut: (_pr, _t, at, since) => leftIn(edits, ["t1", "t2"], op, at ?? "", since),
    });

    // What really happened: each file they touched in a copy, the first commit made there after that, whether they said to
    // go on without it, and what each file held at the copy's last commit.
    const touched = new Map<string, { t: string; f: string; left: string; commit?: string; aside?: true; waived?: true }>();
    const last = new Map<string, { text: string; commit: string }>();
    const committed = (t: string) => FILES.forEach((f) => last.set(`${t} ${f}`, { text: read(t, f), commit: say(roots[t]!, "rev-parse", "HEAD") }));
    const undo: { t: string; req: WbRequest }[] = [];
    const count = { merges: 0, refused: 0, retried: 0 };
    let n = 0;
    const read = (t: string, f: string) => readFileSync(join(roots[t]!, f), "utf8");
    /** Sent, now and then with its answer lost and sent again. */
    const save = async (t: string, req: Extract<WbRequest, { op: "edit" }>) => {
      const was = read(t, req.path);
      lose = R(4) === 0;
      const lost = lose;
      let r = await frames.handle(t, req);
      if (lost && !r.ok) {
        const once = read(t, req.path);
        if (once !== was) touched.set(`${t} ${req.path}`, { t, f: req.path, left: read(t, req.path) });
        if (R(3) === 0) return undefined; // never sent again: known to nobody but the file
        r = await frames.handle(t, req);
        count.retried++;
        expect(read(t, req.path)).toBe(once);
      }
      if (read(t, req.path) !== was) touched.set(`${t} ${req.path}`, { t, f: req.path, left: read(t, req.path) });
      const saved = r.ok && r.answer.op === "edit" && r.answer.saved ? r.answer : undefined;
      // It said already what they want: that is how they left it now.
      const x = touched.get(`${t} ${req.path}`);
      if (saved && x?.aside) (x.left = read(t, req.path)), delete x.aside;
      return saved;
    };
    const has = (commit: string | undefined) => !!commit && git(origin, "merge-base", "--is-ancestor", commit, head()).exitCode === 0;
    committed("t1"), committed("t2");
    const isIn = (x: { t: string; f: string; left: string; commit?: string; aside?: true }) =>
      // Put aside with nothing of theirs committed, there is nothing of it in either.
      (!x.aside || x.commit || read(x.t, x.f) === x.left) && (
      // Edited back to what it was is nothing of theirs any more.
      has(x.commit) || ((l) => l?.text === read(x.t, x.f) && has(l.commit))(last.get(`${x.t} ${x.f}`)) || git(origin, "show", `ducter/t:${x.f}`).stdout.toString() === read(x.t, x.f));

    for (let i = 0; i < STEPS; i++) {
      clock.advance(1000);
      const t = R(3) ? "t1" : "t2", f = FILES[R(2)]!, root = roots[t]!, k = R(13);
      if (k < 5) {
        const was = read(t, f), l = was.split("\n"), from = 1 + R(l.length - 1), to = Math.min(l.length - 1, from + R(2)), w = () => WORDS[R(WORDS.length)]!;
        const text = [null, w(), `${l[from - 1]}\n${w()}`, `mine ${i}`][R(4)]!;
        const id = `e${++n}`, a = await save(t, { op: "edit", path: f, was, from, to: text?.includes("\n") ? from : to, text, id });
        trail.push(`${t} edits ${f}`);
        if (a) undo.push({ t, req: { op: "edit", path: f, was: a.text, from: a.from, to: a.to, text: l.slice(from - 1, text?.includes("\n") ? from : to).join("\n"), id, undo: true } });
      } else if (k === 5 && undo.length) {
        const u = undo.splice(R(undo.length), 1)[0]!;
        await save(u.t, u.req as Extract<WbRequest, { op: "edit" }>);
        trail.push(`${u.t} takes one back`);
      } else if (k === 6) {
        const l = read(t, f).split("\n");
        l.splice(R(l.length), R(2), WORDS[R(WORDS.length)]!);
        writeFileSync(join(root, f), l.join("\n"));
        trail.push(`${t}'s task writes ${f}`);
      } else if (k < 9) {
        if (git(root, "commit", "-qam", `c${i}`).exitCode === 0) {
          for (const x of touched.values()) if (x.t === t) x.commit ??= say(root, "rev-parse", "HEAD");
          committed(t);
        }
        trail.push(`${t} commits`);
        if (k === 8 || R(2)) {
          git(root, "fetch", "-q", "origin");
          if (git(root, "merge", "-q", "--no-edit", "origin/ducter/t").exitCode !== 0) git(root, "merge", "--abort");
          else if (git(root, "diff", "--quiet", "HEAD").exitCode === 0) committed(t);
          git(root, "push", "-q", "origin", "HEAD:ducter/t");
          trail.push(`${t} pushes`);
        }
      } else if (k === 12) {
        git(root, "checkout", "--", f);
        const x = touched.get(`${t} ${f}`);
        if (x && !x.commit && read(t, f) !== x.left) x.aside = true;
        trail.push(`${t}'s task puts ${f} aside`);
      } else {
        const said = new Set<string>(), saw = { pr: PR, head: head(), base: "main" };
        let r = await merges.act(t, saw);
        for (let j = 0; j < 4 && r.refusal; j++) {
          expect(r.refusal.code).toMatch(/^edit_(out|over|untold)/);
          const ask = r.refusal.ways!.find((x) => x.do === "ask");
          for (const p of r.refusal.facts!.files as string[]) said.add(`${ask?.task ?? t} ${p}`);
          if (!count.refused++ || R(2)) break; // they leave it at that
          for (const key of said) if (touched.has(key)) touched.get(key)!.waived = true;
          r = await merges.act(t, { ...saw, how: "as_is" });
        }
        trail.push(merged ? "merged" : `refused: ${[...said].join(", ")}`);
        if (!merged) continue;
        count.merges++;
        for (const [key, x] of touched) if (!isIn(x) && !x.waived) throw new Error(`seed ${seed}: ${key} isn't in what was merged, and nobody said so\n${trail.slice(-25).join("\n")}`);
        merged = false; // the next one, from the same copies
      }
    }
    merges.stop();
    return count;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("many edits, undos, commits, pushes and merges in any order: it is in, or it was said", async () => {
  const all = await Promise.all(SEEDS.map(run));
  const sum = (k: "merges" | "refused" | "retried") => all.reduce((n, x) => n + x[k], 0);
  // The run has to have been about something.
  expect([sum("merges") > 0, sum("refused") > 0, sum("retried") > 0]).toEqual([true, true, true]);
  if (process.env.DUCTER_EDIT_SEEDS) console.log(all);
}, 120_000);
