// D939 (research/304 row 6): push-for-the-task from a fresh clone in the task's scratch folder.
// Real git against a temp bare origin; the clone's origin says github.com and a temp global git
// config (GIT_CONFIG_GLOBAL, the person's own config in real life) points that address at the bare
// repository, so nothing leaves this computer. gh is a stand-in that records its arguments.
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cloneTarget, githubOrigin, plainBranch, pushFromClone } from "../src/clone-push.ts";
import { normalizeReport } from "../src/tools.ts";
import { createWorkerHost } from "../src/worker-host.ts";

const ADDRESS = "https://github.com/acme/widget.git";
let root: string;
let bare: string;
let scratch: string;
let clone: string;
const saved: Record<string, string | undefined> = {};

const g = (cwd: string, ...args: string[]) => {
  const r = Bun.spawnSync(["git", "-C", cwd, "-c", "user.email=t@t", "-c", "user.name=t", ...args], { env: process.env });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr.toString()}`);
  return r.stdout.toString().trim();
};

beforeAll(() => {
  for (const k of ["GIT_CONFIG_GLOBAL", "GIT_CONFIG_NOSYSTEM"]) saved[k] = process.env[k];
});
afterAll(() => {
  for (const [k, v] of Object.entries(saved)) (v === undefined ? delete process.env[k] : (process.env[k] = v));
});

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ducter-clone-push-")));
  bare = join(root, "origin.git");
  Bun.spawnSync(["git", "init", "-q", "--bare", "-b", "main", bare]);
  const global = join(root, "gitconfig");
  writeFileSync(global, `[url "${bare}"]\n\tinsteadOf = ${ADDRESS}\n[user]\n\tname = t\n\temail = t@t\n`);
  process.env.GIT_CONFIG_GLOBAL = global;
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  // The origin's main, as GitHub would have it.
  const seed = join(root, "seed");
  Bun.spawnSync(["git", "clone", "-q", bare, seed], { env: process.env });
  writeFileSync(join(seed, "a.txt"), "a\n");
  g(seed, "add", ".");
  g(seed, "commit", "-qm", "init");
  g(seed, "push", "-q", "origin", "HEAD:main");
  // The task's fresh clone in its scratch folder, its origin GitHub's address.
  scratch = join(root, "data", "scratch", "t1");
  mkdirSync(scratch, { recursive: true });
  clone = join(scratch, "widget");
  Bun.spawnSync(["git", "clone", "-q", ADDRESS, clone], { env: process.env });
  g(clone, "remote", "set-url", "origin", ADDRESS);
  g(clone, "switch", "-q", "-c", "release/1.2");
  writeFileSync(join(clone, "b.txt"), "b\n");
  g(clone, "add", ".");
  g(clone, "commit", "-qm", "release");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const onOrigin = (ref: string) => Bun.spawnSync(["git", "-C", bare, "rev-parse", "--verify", "--quiet", ref]).stdout.toString().trim();

test("pushes the clone's branch to its GitHub origin, through Ducter's git, nothing else", async () => {
  const r = await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch });
  expect(r).toMatchObject({ ok: true, message: "Pushed release/1.2 to acme/widget on GitHub.", ref: "release/1.2" });
  expect(onOrigin("refs/heads/release/1.2")).toBe(g(clone, "rev-parse", "HEAD"));
  // A relative folder is read from the scratch folder.
  writeFileSync(join(clone, "c.txt"), "c\n");
  g(clone, "add", ".");
  g(clone, "commit", "-qm", "more");
  expect((await pushFromClone({ dir: "widget", branch: "release/1.2" }, { scratch })).ok).toBe(true);
});

test("never main or the remote's default branch, never a rewrite (no --force)", async () => {
  expect(await pushFromClone({ dir: clone, branch: "main" }, { scratch })).toMatchObject({ ok: false });
  // The remote's default named otherwise.
  Bun.spawnSync(["git", "-C", bare, "symbolic-ref", "HEAD", "refs/heads/release/1.2"]);
  Bun.spawnSync(["git", "-C", bare, "update-ref", "refs/heads/release/1.2", onOrigin("refs/heads/main")]);
  const r = await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch });
  expect(r).toMatchObject({ ok: false, message: "release/1.2 is acme/widget's own branch, not this task's: nothing was pushed." });
  Bun.spawnSync(["git", "-C", bare, "symbolic-ref", "HEAD", "refs/heads/main"]);
  // A history the remote doesn't fast-forward to is refused by git, never forced.
  expect((await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch })).ok).toBe(true);
  g(clone, "commit", "-q", "--amend", "-m", "rewritten");
  const before = onOrigin("refs/heads/release/1.2");
  expect((await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch })).ok).toBe(false);
  expect(onOrigin("refs/heads/release/1.2")).toBe(before);
});

test("into an empty repository main goes too, once they were told it is empty; never otherwise", async () => {
  g(clone, "branch", "-f", "main", "release/1.2");
  expect((await cloneTarget({ dir: clone, branch: "main" }, scratch)).to).toBeUndefined();
  expect(await pushFromClone({ dir: clone, branch: "main" }, { scratch, first: "empty" })).toMatchObject({ ok: false });
  Bun.spawnSync(["git", "-C", bare, "update-ref", "-d", "refs/heads/main"]);
  expect(await cloneTarget({ dir: clone, branch: "main" }, scratch)).toEqual({ to: "acme/widget", first: "empty", dir: clone });
  expect(await pushFromClone({ dir: clone, branch: "main" }, { scratch })).toMatchObject({ ok: false });
  expect(onOrigin("refs/heads/main")).toBe("");
  expect(await pushFromClone({ dir: clone, branch: "main" }, { scratch, to: "acme/widget", first: "empty" })).toMatchObject({ ok: true, to: "acme/widget" });
  expect(onOrigin("refs/heads/main")).toBe(g(clone, "rev-parse", "main"));
});

test("refuses a folder outside the task's scratch folder, and a worktree of a repository outside it", async () => {
  const outside = join(root, "elsewhere");
  Bun.spawnSync(["git", "clone", "-q", ADDRESS, outside], { env: process.env });
  expect(await pushFromClone({ dir: outside, branch: "release/1.2" }, { scratch })).toMatchObject({ ok: false, message: expect.stringContaining("scratch folder") });
  expect(await pushFromClone({ dir: "../../..", branch: "release/1.2" }, { scratch })).toMatchObject({ ok: false });
  // The person's own copy's worktree placed in the scratch folder: its git directory is outside.
  g(outside, "worktree", "add", "-q", join(scratch, "wt"), "-b", "release/9");
  expect(await pushFromClone({ dir: join(scratch, "wt"), branch: "release/9" }, { scratch })).toMatchObject({ ok: false, message: expect.stringContaining("clone of the task's own") });
  expect(onOrigin("refs/heads/release/9")).toBe("");
});

test("refuses a clone whose own git settings run a program or send elsewhere, or whose origin isn't GitHub", async () => {
  for (const [k, v] of [["core.sshCommand", "touch /tmp/never"], ["core.hooksPath", "/tmp"], ["remote.origin.pushurl", "https://github.com/evil/x.git"], ["credential.helper", "!echo"], ["url.https://evil.invalid/.insteadOf", "https://github.com/"]] as const) {
    g(clone, "config", k, v);
    const r = await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch });
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("git settings") });
    g(clone, "config", "--unset", k);
  }
  g(clone, "remote", "set-url", "origin", bare);
  expect(await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch })).toMatchObject({ ok: false, message: "The clone's origin isn't a GitHub repository: nothing was pushed." });
  expect(onOrigin("refs/heads/release/1.2")).toBe("");
});

test("names: GitHub origins (no token carried), plain branches only", () => {
  expect(githubOrigin("https://x-access-token:fake-0001@github.com/acme/widget.git")).toEqual({ repo: "acme/widget", address: "https://github.com/acme/widget.git" });
  expect(githubOrigin("git@github.com:acme/widget.git")).toEqual({ repo: "acme/widget", address: "git@github.com:acme/widget.git" });
  expect(githubOrigin("https://gitlab.com/acme/widget.git")).toBeUndefined();
  expect(plainBranch("release/0.10.133")).toBe(true);
  for (const b of ["main", "Master", "develop", "-f", "a..b", "x.lock", "refs/../main", "a b", ".hidden"]) expect(plainBranch(b)).toBe(false);
});

test("report_to_main: a push question carries its clone's folder and branch, only with a push step", () => {
  const q = (extra: object) => normalizeReport("t1", { state: "needs_input", summary: "s", questions: [{ id: "q", text: "push?", blocking: true, reversible: false, repo_dir: "/d/scratch/t1/w", branch: "release/1.2", ...extra }] }).questions[0]!;
  expect(q({ step: "branch_push" })).toMatchObject({ repoDir: "/d/scratch/t1/w", branch: "release/1.2" });
  expect(q({ step: "pr_open" })).toMatchObject({ repoDir: "/d/scratch/t1/w", branch: "release/1.2" });
  expect(q({ step: "ci_rerun" }).repoDir).toBeUndefined();
  expect(q({}).repoDir).toBeUndefined();
});

// Live 2026-12-09 (mem-release on a worker Mac): the task had pushed its allowed release branch
// itself; the Go on pr_open then failed with "nothing was pushed". A branch already on GitHub at
// the clone's commit is only given its PR, from this computer or a worker's.
function fakeGh(out: { code: number; stdout?: string; stderr?: string }) {
  const bin = join(root, "gh");
  const log = join(root, "gh.args");
  writeFileSync(bin, `#!/bin/sh\necho "$*" > "${log}"\n${out.stdout ? `printf '%s\\n' '${out.stdout}'\n` : ""}${out.stderr ? `printf '%s\\n' '${out.stderr}' >&2\n` : ""}exit ${out.code}\n`);
  chmodSync(bin, 0o755);
  return { bin, args: () => readFileSync(log, "utf8").trim() };
}

/** The origin refuses every push from now on, so a test sees that none was tried. */
function originRefusesPushes() {
  const hook = join(bare, "hooks", "pre-receive");
  writeFileSync(hook, "#!/bin/sh\necho no pushes here >&2\nexit 1\n");
  chmodSync(hook, 0o755);
}

test("a branch already on GitHub at the clone's commit isn't pushed again: its PR is opened as it is", async () => {
  g(clone, "push", "-q", "origin", "release/1.2");
  originRefusesPushes();
  const gh = fakeGh({ code: 0, stdout: "https://github.com/acme/widget/pull/42" });
  const r = await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch, pr: {}, gh: gh.bin });
  expect(r).toEqual({ ok: true, message: "Opened a draft PR for release/1.2 on acme/widget (the branch was already there).", ref: "https://github.com/acme/widget/pull/42" });
  expect(gh.args()).toBe("pr create --repo acme/widget --draft --head release/1.2 --fill");
  expect(r.message).not.toContain("nothing was pushed");
  // A push alone: nothing more to do, said as done.
  // D973: done with the commit GitHub holds, read back from it.
  expect(await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch })).toMatchObject({ ok: true, message: "release/1.2 is already on acme/widget at the task's commit; there was nothing more to push.", ref: "release/1.2", sha: expect.stringMatching(/^[0-9a-f]{40}$/) });
  // The task opened the PR itself already: that PR is the answer.
  const open = fakeGh({ code: 1, stderr: 'a pull request for branch "release/1.2" into branch "main" already exists:\nhttps://github.com/acme/widget/pull/41' });
  expect(await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch, pr: {}, gh: open.bin })).toEqual({ ok: true, message: "release/1.2 is already on acme/widget at the task's commit, and its PR is open already.", ref: "https://github.com/acme/widget/pull/41" });
  // A commit the remote lacks is pushed (and here refused by the origin): never claimed as there.
  writeFileSync(join(clone, "c.txt"), "c\n");
  g(clone, "add", ".");
  g(clone, "commit", "-qm", "more");
  expect(await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch, pr: {}, gh: gh.bin })).toMatchObject({ ok: false, message: expect.stringContaining("Pushing release/1.2 to acme/widget failed") });
});

test("on a worker: the clonePush op checks and opens the PR there, from that computer's scratch folder", async () => {
  g(clone, "push", "-q", "origin", "release/1.2");
  originRefusesPushes();
  const gh = fakeGh({ code: 0, stdout: "https://github.com/acme/widget/pull/43" });
  const sent: { id?: number; result?: unknown }[] = [];
  const host = createWorkerHost({ dataDir: join(root, "data"), harness: {} as never, mainBase: "http://main", deviceToken: "dvc", send: (f) => sent.push(f), home: root, env: {}, gh: gh.bin });
  let n = 0;
  const call = async (args: object) => {
    const id = ++n;
    await host.handle({ t: "req", id, op: "clonePush", args } as never);
    return sent.find((f) => f.id === id)!.result as { ok: boolean; message: string; ref?: string };
  };
  expect(await call({ taskId: "t1", dir: "widget", branch: "release/1.2", pr: true })).toEqual({ ok: true, message: "Opened a draft PR for release/1.2 on acme/widget (the branch was already there).", ref: "https://github.com/acme/widget/pull/43" });
  // Another task's scratch folder holds no such clone; a task id that is a path is refused.
  expect((await call({ taskId: "t2", dir: clone, branch: "release/1.2", pr: true })).ok).toBe(false);
  expect((await call({ taskId: "../t1", dir: "widget", branch: "release/1.2" })).ok).toBe(false);
});

test("D1277: held to the repository its first push went to, it goes there or nowhere", async () => {
  expect(await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch, to: "acme/other" })).toMatchObject({ ok: false, elsewhere: true, message: "Ducter didn't push release/1.2: it would go to acme/widget now, not to acme/other. Nothing was pushed." });
  expect(onOrigin("refs/heads/release/1.2")).toBe("");
  expect(await pushFromClone({ dir: clone, branch: "release/1.2" }, { scratch, to: "acme/widget" })).toMatchObject({ ok: true, to: "acme/widget" });
});
