// D1163: one computer as the runner uses it, asked both ways: the home's own code, and a worker's
// through a link whose every request and answer is JSON text. The operations are read from the
// interfaces themselves: a new one without a case here fails, and so does one that answers differently.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import ts from "typescript";
import type { Place } from "@ducter/protocol";
import { heardError, NotNowError, SessionGoneError, UnansweredError, UnclosedError, type HarnessEvent, type HarnessPort, type HarnessSession, type SessionSpec, type WorkerLink, type WorkerSessionFrame } from "@ducter/protocol/src/internal.ts";
import { isInside } from "@ducter/protocol/src/os-env.ts";
import { ducterFolder } from "@ducter/protocol/src/ducter-folder.ts";
import { folderInfo } from "@ducter/protocol/src/folder-info.ts";
import { answerClones } from "@ducter/protocol/src/clones.ts";
import { cloneRepo } from "@ducter/protocol/src/clone.ts";
import { runCheck } from "@ducter/protocol/src/checks-run.ts";
import { moveDucterFolder } from "@ducter/protocol/src/folder-move.ts";
import { writeGatePin } from "@ducter/protocol/src/gate-pin.ts";
import { createGitLogin } from "@ducter/protocol/src/git-login.ts";
import { newProjectFolder } from "@ducter/protocol/src/new-folder.ts";
import { dequeuePr, mergedPr, mergePr } from "@ducter/protocol/src/pr-merge.ts";
import { ducterRepos, listFolders } from "@ducter/protocol/src/repos.ts";
import { bringOps } from "../src/bring-files.ts";
import { createFolderStore } from "../src/folder.ts";
import { createPlaceHost } from "../src/place-host.ts";
import { moveProblem, startProblem } from "../src/places.ts";
import { remoteOps, type PlaceOps } from "../src/remote.ts";
import { packSkill, unpackSkills } from "../src/skill-ship.ts";
import { createWorkerHost } from "../src/worker-host.ts";

type Repo = Extract<Place, { kind: "repo" }>;
const SIDES = ["home", "worker"] as const;

// ---------- the two computers ----------

const DATES = { GIT_AUTHOR_DATE: "2026-01-02T03:04:05Z", GIT_COMMITTER_DATE: "2026-01-02T03:04:05Z" };
const kept = Object.fromEntries(Object.keys(DATES).map((k) => [k, process.env[k]]));
beforeAll(() => void Object.assign(process.env, DATES));
afterAll(() => {
  for (const [k, v] of Object.entries(kept)) v === undefined ? delete process.env[k] : (process.env[k] = v);
});
let root: string;
beforeEach(() => void (root = realpathSync(mkdtempSync(join(tmpdir(), "ducter-place-")))));
afterEach(() => (setSystemTime(), rmSync(root, { recursive: true, force: true })));

function sh(cwd: string, ...args: string[]): string {
  const p = Bun.spawnSync(["git", ...args], { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  if (p.exitCode) throw new Error(`git ${args.join(" ")}: ${p.stderr}`);
  return p.stdout.toString().trim();
}
const put = (at: string, name: string, text: string) => (mkdirSync(join(at, name, ".."), { recursive: true }), writeFileSync(join(at, name), text));

/** A session that says what was asked of it. */
function fakeSession(heard: unknown[], over: Partial<HarnessSession> = {}): HarnessSession {
  const queue: HarnessEvent[] = [];
  let wake: (() => void) | undefined;
  let ended = false;
  let busy = false;
  const say = (ev: HarnessEvent) => (queue.push(ev), wake?.());
  return {
    id: "native-1",
    canSteer: true,
    busy: () => busy,
    async send(text, mode, images, _files, inputId) {
      if (text === "not now") throw new NotNowError("a turn of its own");
      heard.push(["send", text, mode, images?.map((i) => readFileSync(i.path, "utf8")), inputId]);
      busy = true;
      say({ role: "assistant", text: `heard ${text}` });
    },
    async interrupt() {
      heard.push(["interrupt"]);
      busy = false;
      say({ role: "system", text: "turn aborted", turnEnd: true, raw: { kind: "turn_ended", outcome: "aborted" } });
    },
    async close() {
      heard.push(["close"]);
      ended = true;
      wake?.();
    },
    async *events() {
      for (;;) {
        while (queue.length) yield queue.shift()!;
        if (ended) return;
        await new Promise<void>((r) => (wake = r));
      }
    },
    gone: async () => ended,
    tune: async (to) => void heard.push(["tune", to]),
    stopBackground: async (id) => {
      if (id === "none") throw new Error("no such job");
      heard.push(["stop", id]);
    },
    compact: async () => void heard.push(["compact"]),
    commands: () => [{ name: "own" }],
    announced: () => [{ name: "init" }],
    openSteps: [{ step: "runtime", ms: 3 }],
    ...over,
  };
}

interface Side {
  ops: PlaceOps;
  dir: string;
  data: string;
  heard: unknown[];
  /** One of the computer's own ops, as the home calls it on a worker; on the home, the function it runs. */
  own(op: string, args: object): Promise<unknown>;
  /** Every op that went over the link. */
  asked: Set<string>;
  origin?: string;
  /** GitHub's own state of the PR, for the ops that merge one; without it, gh isn't signed in. */
  pr?: Record<string, unknown>;
  /** What gh was asked about it, reads left out. */
  prAsked: string[];
}

function side(on: (typeof SIDES)[number], over: { harness?: Partial<HarnessPort>; gh?: string } = {}): Side {
  // The same length and shape on both, so what is said of a path is the same but for its name.
  const dir = join(root, on === "home" ? "hh" : "ww");
  const data = join(dir, "data");
  mkdirSync(data, { recursive: true });
  const heard: unknown[] = [];
  const gh = over.gh ?? join(dir, "gh");
  if (!existsSync(gh)) put(dir, "gh", `#!/bin/sh\necho "$*" >> "$0.log"\nif [ "$1" = auth ]; then exit 0; fi\nif [ "$1" = api ]; then printf 'Wey\\twey\\t42\\n'; exit 0; fi\necho https://github.com/me/repo/pull/7\n`), chmodSync(gh, 0o755);
  const env = { HOME: dir, DUCTER_FOLDER: undefined };
  const harness: HarnessPort = {
    start: async (spec) => {
      if (spec.cwd === "nowhere") throw new Error("claude is not installed");
      return fakeSession(heard);
    },
    available: async () => [],
    models: async (h) => (h === "codex" ? [{ id: "gpt-6.2-sol", label: "GPT-6.2 Sol", efforts: ["low", "high"], default: true }] : undefined),
    inventory: async (h, kind, cwd) => (h === "codex" ? [{ name: kind, description: cwd.replace(dir, "$") }] : undefined),
    accountUsage: async (h) => (h === "codex" ? { usage: { harness: h, plan: "plus", windows: [], at: "2026-11-16T10:00:00.000Z" } } : { why: "unsupported" }),
    ...over.harness,
  };
  const prAsked: string[] = [];
  let it!: Side;
  const ghRun = async (args: string[]) => {
    if (!it.pr) return { code: 1, out: "", err: `gh ${args[0]}: not signed in` };
    const yes = (out: string) => ({ code: 0, out, err: "" });
    const all = args.join(" ");
    if (all.includes("query=query(")) return yes(JSON.stringify({ data: { repository: { mergeCommitAllowed: true, viewerDefaultMergeMethod: "MERGE", viewerPermission: "WRITE", pullRequest: { id: "PR_1", url: "https://github.com/me/repo/pull/7", state: "OPEN", headRefOid: "h1", baseRefName: "main", mergeable: "MERGEABLE", mergeStateStatus: "CLEAN", ...it.pr } } } }));
    prAsked.push(all);
    if (all.includes("/commits/")) return yes("h1 m1");
    if (all.includes("/compare/")) return yes("behind");
    if (args[1] === "ready") it.pr.isDraft = false;
    if (args[1] === "merge") Object.assign(it.pr, { state: "MERGED", mergeCommit: { oid: "c1" } });
    return yes("{}");
  };
  const browser = { env: { ...env, DUCTER_BROWSER: "0" }, which: () => null };
  const mine = async (remote: string) => (await answerClones({ remote }, { home: dir, ducterProjects: join(folder().path, "projects") })).clones[0];
  const folder = () => ducterFolder({ home: dir, dataDir: data, env });
  const asked = new Set<string>();
  if (on === "home") {
    const login = createGitLogin({ run: ghRun });
    const here: Record<string, (a: any) => unknown> = {
      folderInfo: (a) => folderInfo(a.path),
      repos: () => ducterRepos(folder()),
      browse: (a) => listFolders(a.path, dir),
      clones: (a) => answerClones(a, { home: dir, ducterProjects: join(folder().path, "projects") }),
      clone: (a) => cloneRepo(a.address, { home: dir, dataDir: data }),
      newFolder: (a) => newProjectFolder(a.name, { home: dir, dataDir: data }),
      moveFolder: (a) => moveDucterFolder({ from: folder().path, to: a.path, home: dir, dataDir: data }),
      gitLogin: () => login.status(),
      check: (a) => runCheck(a.spec, a.outputMax ? { outputMax: a.outputMax } : {}),
      accountUsage: (a) => harness.accountUsage!(a.harness),
      gate_pin: (a) => writeGatePin(a.line, { env, home: dir }),
      files_look: (a) => bringOps.files_look(a),
      files_pack: (a) => bringOps.files_pack(a),
      skills_put: (a) => ({ paths: unpackSkills(data, a.items) }),
      prMerge: (a) => mergePr(a, { run: ghRun }),
      prMerged: async (a) => (await mergedPr(a.pr, { run: ghRun })) ?? null,
      prMergeStop: async (a) => (await dequeuePr(a.pr, { run: ghRun })) ?? null,
    };
    const folders = createFolderStore({ root: join(data, "snapshots") });
    return it = { dir, data, heard, asked, prAsked, own: async (op, a) => here[op]!(a), ops: createPlaceHost({ dataDir: data, harness, folders, gh, browser, ownCopy: mine, agents: { env, home: dir } }) };
  }
  const wire = <T>(x: T): T => JSON.parse(JSON.stringify(x));
  const waiting = new Map<number, { ok(v: unknown): void; no(e: Error): void }>();
  const listeners = new Map<string, (f: WorkerSessionFrame) => void>();
  const host = createWorkerHost({
    dataDir: data, harness, mainBase: "https://home.example.com", deviceToken: "t", gh, home: dir, env, browser, ghRun,
    abilities: { set: async (id, x) => ({ ok: true, detail: `${id} ${x}` }) },
    send(f0) {
      const f = wire(f0) as any;
      if (f.t !== "res") return void listeners.get(f.key)?.(f);
      f.ok ? waiting.get(f.id)?.ok(f.result) : waiting.get(f.id)?.no(heardError(f));
    },
  });
  let n = 0;
  const link = {
    id: "w1", name: "vps-2", online: () => true, onOnline: () => () => {},
    onSession: (key: string, fn: (f: WorkerSessionFrame) => void) => (listeners.set(key, fn), () => listeners.delete(key)),
    call: (op: string, args: object) => new Promise((ok, no) => (asked.add(op), waiting.set(++n, { ok, no }), void host.handle(wire({ t: "req", id: n, op, args })))),
  } as unknown as WorkerLink;
  return it = { dir, data, heard, asked, prAsked, own: (op, a) => link.call(op, a), ops: remoteOps(link) };
}

/** A repository with an origin and a task's copy of it, one commit ahead. */
async function work(s: Side, over: Partial<Repo> = {}): Promise<Repo & { worktree: string; branch: string }> {
  const at = join(s.dir, "repo");
  s.origin = join(s.dir, "origin.git");
  sh(s.dir, "init", "-q", "--bare", "-b", "main", s.origin);
  sh(s.dir, "init", "-q", "-b", "main", at);
  for (const [k, v] of [["user.name", "t"], ["user.email", "t@t"]]) sh(at, "config", k!, v!);
  put(at, "a.txt", "a\n");
  put(at, "CONTRIBUTING.md", "Branch names: fix/<words>.\n");
  sh(at, "add", ".");
  sh(at, "commit", "-qm", "init");
  sh(at, "remote", "add", "origin", s.origin);
  sh(at, "push", "-q", "origin", "main");
  const r = await s.ops.plan({ kind: "repo", repoPath: at }, "t1", "Fix the thing");
  await s.ops.provision(r);
  const p = { ...(r.place as Repo), ...over } as Repo & { worktree: string; branch: string };
  put(p.worktree, "b.txt", "b\n");
  sh(p.worktree, "add", ".");
  sh(p.worktree, "commit", "-qm", "b");
  return p;
}

/** What gh was asked to do. */
const ghAsked = (s: Side) => readFileSync(join(s.dir, "gh.log"), "utf8").split("\n").filter((l) => l.startsWith("pr create"));
/** Nothing under it was touched for this long. */
function age(at: string, hours: number) {
  const then = new Date(Date.now() - hours * 3600_000);
  if (lstatSync(at).isDirectory()) for (const n of readdirSync(at)) age(join(at, n), hours);
  if (!lstatSync(at).isSymbolicLink()) utimesSync(at, then, then);
}

/** What it answered, or what it refused with: all a caller can read of an error. */
const tried = async (p: Promise<unknown>) =>
  p.then((v) => ({ answer: v }), (e: Error & { code?: unknown }) => ({ no: e.message, code: e.code, move: moveProblem(e), start: startProblem(e.message).why }));
const spec = (over: Partial<SessionSpec> = {}) => ({ harness: "codex", cwd: "/x", mcp: [], ...over }) as unknown as SessionSpec;
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i++) await Bun.sleep(5);
  if (!ok()) throw new Error("never");
};

// ---------- the cases ----------

type Case = (s: Side) => Promise<unknown>;
/** A session put on a computer is among its agent's own there, or, with an agent that keeps none a home can carry, nowhere. */
const sessionPut = (kept: boolean): Case => async (s) => {
  mkdirSync(join(s.dir, ".claude"), { recursive: true });
  const id = "11111111-2222-3333-4444-555555555555";
  const line = JSON.stringify({ uuid: "1", parentUuid: null, type: "user", cwd: "/x/one", message: { role: "user", content: "hello" } });
  const r = await s.ops.carry("session_put", { harness: "claude-code", sessionId: id, cwd: s.dir, lines: [line] });
  const taken = (await s.ops.carry("session_take", { harness: "claude-code", sessionId: id })) as object;
  expect([(r as { ok: boolean }).ok, "gz" in taken, existsSync(join(s.dir, ".claude", "projects"))]).toEqual([kept, kept, kept]);
  return [r, Object.keys(taken)];
};
/** Each case says what must hold on both; then the two answers are compared whole. */
const CASES: Record<string, Case> = {
  async plan(s) {
    const p = await work(s);
    const again = await s.ops.plan({ kind: "none" }, "t2", "Look");
    const missing = await tried(s.ops.plan({ kind: "repo", repoPath: join(s.dir, "gone"), branch: "ducter/x" }, "t3", "x", { origin: s.origin }));
    expect(missing).toMatchObject({ move: "no_repo", start: "no_repo" });
    const other = await tried(s.ops.plan({ kind: "repo", repoPath: p.repoPath, branch: p.branch }, "t1", "x", { origin: "https://github.com/x/y.git" }));
    expect(other).toMatchObject({ move: "other_origin" });
    const own = await tried(s.ops.plan({ kind: "repo", repoPath: s.data }, "t4", "x"));
    expect(own).toHaveProperty("no");
    // The address of a repository this computer has already: its own copy, never a second clone.
    sh(p.repoPath, "remote", "set-url", "origin", "https://github.com/me/repo.git");
    const proj = join(ducterFolder({ home: s.dir, dataDir: s.data, env: {} }).path, "projects");
    mkdirSync(proj, { recursive: true });
    sh(s.dir, "clone", "-q", p.repoPath, join(proj, "repo"));
    sh(join(proj, "repo"), "remote", "set-url", "origin", "https://github.com/me/repo.git");
    const have = await s.ops.plan({ kind: "repo", repoPath: join(s.dir, "elsewhere"), clone: "https://github.com/me/repo" }, "t5", "x");
    expect((have.place as Repo).repoPath).not.toBe(join(s.dir, "elsewhere"));
    return [p, again, missing, other, own, have];
  },
  async provision(s) {
    const p = await work(s);
    const again = await s.ops.provision({ place: p, cwd: p.worktree, again: true });
    const no = await tried(s.ops.provision({ place: { kind: "folder", path: join(s.dir, "gone") } as Place, cwd: join(s.dir, "gone") }) as Promise<unknown>);
    expect(no).toMatchObject({ start: "no_folder" });
    return [again, no, readdirSync(p.worktree).sort()];
  },
  async merge(s) {
    const p = await work(s);
    put(p.worktree, "c.txt", "c\n");
    put(p.worktree, ".env", "A=1\n");
    const keys = await s.ops.merge(p, { commit: "Fix the thing" });
    expect(keys).toMatchObject({ ok: false, refusal: { code: "key_files" } });
    const busy = await s.ops.merge(p, { commit: "Fix the thing", without: true, others: [{ cwd: p.repoPath, title: "Another" }] });
    expect(busy).toMatchObject({ ok: false });
    const done = await s.ops.merge(p, { commit: "Fix the thing", without: true });
    expect(done).toMatchObject({ ok: true });
    expect(sh(p.repoPath, "show", "main:c.txt")).toBe("c");
    expect(sh(p.repoPath, "log", "main", "--format=%s")).toContain("Fix the thing");
    return [keys, busy, done, await s.ops.merge({ kind: "none" })];
  },
  async openPr(s) {
    const p = await work(s);
    const r = await s.ops.openPr(p, { title: "Fix", body: "It does." });
    expect(r).toMatchObject({ ok: true, ref: "https://github.com/me/repo/pull/7" });
    put(p.worktree, ".env", "A=1\n");
    put(p.worktree, "c.txt", "c\n");
    const keys = await s.ops.openPr(p, { commit: "Fix" });
    expect(keys).toMatchObject({ ok: false, refusal: { code: "key_files" } });
    const ready = await s.ops.openPr(p, { commit: "Fix it all", without: true, title: "Fix", body: "It does.", ready: true });
    expect(ready).toMatchObject({ ok: true });
    expect(sh(p.worktree, "log", "-1", "--format=%s")).toBe("Fix it all");
    expect(sh(p.worktree, "ls-files", "c.txt", ".env")).toBe("c.txt");
    const plain = await s.ops.openPr(p);
    const asked = ghAsked(s);
    expect(asked.map((l) => [l.includes("--draft"), l.includes("--title Fix --body It does."), l.includes("--fill")])).toEqual([[true, true, false], [false, true, false], [true, false, true]]);
    return [r, keys, ready, plain, asked, await s.ops.openPr({ kind: "none" })];
  },
  async push(s) {
    const p = await work(s);
    put(p.worktree, "a.txt", "more\n");
    const no = await s.ops.push(p);
    expect(no).toMatchObject({ ok: false, branch: { uncommitted: true } });
    const r = await s.ops.push(p, { open: true });
    expect(r).toMatchObject({ ok: true, ref: p.branch });
    expect(sh(s.origin!, "rev-parse", p.branch)).toBe(sh(p.worktree, "rev-parse", "HEAD"));
    const held = await s.ops.push(p, { open: true, to: "acme/other" }); // D1277
    expect(held).toMatchObject({ ok: false, elsewhere: true });
    return [no, r, held, await s.ops.push({ kind: "none" })];
  },
  async clonePush(s) {
    const scratch = join(s.data, "scratch", "t1");
    mkdirSync(join(scratch, "plain"), { recursive: true });
    const none = await s.ops.clonePush("t1", { dir: "plain", branch: "x" }, false);
    const out = await s.ops.clonePush("t1", { dir: s.dir, branch: "x" }, true);
    const odd = await s.ops.clonePush("../t1", { dir: "plain", branch: "x" }, false);
    for (const r of [none, out, odd]) expect(r).toMatchObject({ ok: false });
    expect(odd.message).toContain("isn't a task of this computer's");
    // One that goes: GitHub's address is a folder here, by the person's own git settings.
    await work(s);
    put(s.dir, "gitconfig", `[url "${s.origin}"]\n\tinsteadOf = https://github.com/me/clone.git\n[user]\n\tname = t\n\temail = t@t\n`);
    const was = process.env.GIT_CONFIG_GLOBAL;
    process.env.GIT_CONFIG_GLOBAL = join(s.dir, "gitconfig");
    try {
      sh(scratch, "clone", "-q", "https://github.com/me/clone.git", "mine");
      sh(join(scratch, "mine"), "switch", "-qc", "fix/it");
      sh(join(scratch, "mine"), "commit", "-q", "--allow-empty", "-m", "mine");
      const pushed = await s.ops.clonePush("t1", { dir: "mine", branch: "fix/it" }, false);
      expect(pushed).toMatchObject({ ok: true, ref: "fix/it", sha: sh(s.origin!, "rev-parse", "fix/it") });
      expect(existsSync(join(s.dir, "gh.log"))).toBe(false); // no PR was asked for
      const held = await s.ops.clonePush("t1", { dir: "mine", branch: "fix/it" }, false, "acme/other"); // D1277
      expect(held).toMatchObject({ ok: false, elsewhere: true });
      const pr = await s.ops.clonePush("t1", { dir: "mine", branch: "fix/it" }, true);
      expect(pr).toMatchObject({ ok: true, ref: "https://github.com/me/repo/pull/7" });
      expect(ghAsked(s)).toHaveLength(1);
      return [none, out, odd, pushed, held, pr, ghAsked(s)];
    } finally {
      was === undefined ? delete process.env.GIT_CONFIG_GLOBAL : (process.env.GIT_CONFIG_GLOBAL = was);
    }
  },
  // D1277: where a push would go, for the card: the task's own branch, or the clone it named; what can't be read is not said.
  async pushTarget(s) {
    const p = await work(s);
    const scratch = join(s.data, "scratch", "t1");
    mkdirSync(scratch, { recursive: true });
    sh(scratch, "clone", "-q", s.origin!, "widget");
    sh(join(scratch, "widget"), "remote", "set-url", "origin", "git@github.com:acme/widget.git");
    symlinkSync(join(scratch, "widget"), join(scratch, "other"));
    const link = join(s.dir, "link");
    symlinkSync(p.worktree!, link);
    const r = [
      await s.ops.pushTarget("t1", p),
      await s.ops.pushTarget("t1", p, { dir: "widget", branch: "fix/one" }),
      await s.ops.pushTarget("t1", { kind: "none" }, { dir: s.dir, branch: "fix/one" }),
      await s.ops.pushTarget("t1", { kind: "none" }),
      // Its own copy, by whatever name: the same copy. A clone, by its one real path.
      await s.ops.pushTarget("t1", p, { dir: ".", branch: p.branch! }),
      await s.ops.pushTarget("t1", p, { dir: `${p.worktree}/../${basename(p.worktree!)}/`, branch: p.branch! }),
      await s.ops.pushTarget("t1", p, { dir: link, branch: p.branch! }),
      await s.ops.pushTarget("t1", { kind: "none" }, { dir: "other", branch: "fix/one" }),
    ];
    const own = { to: s.origin!, own: true };
    const clone = { to: "acme/widget", dir: realpathSync(join(scratch, "widget")) };
    expect(r).toEqual([own, clone, { why: expect.any(String) }, { why: expect.any(String) }, own, own, own, clone]);
    return r;
  },
  async remoteBranch(s) {
    const p = await work(s);
    const r = [await s.ops.remoteBranch(p, "main"), await s.ops.remoteBranch(p, "nope"), await s.ops.remoteBranch({ kind: "none" }, "x")];
    expect(r).toMatchObject([{ sha: sh(p.repoPath, "rev-parse", "main") }, { none: true }, { error: "not a branch" }]);
    return r;
  },
  async evidence(s) {
    const p = await work(s);
    const r = await s.ops.evidence(p, p.worktree, [{ kind: "diff", ref: sh(p.worktree, "rev-parse", "HEAD") }, { kind: "file", ref: "b.txt" }, { kind: "file", ref: "no.txt" }, { kind: "log", ref: "12 pass" }] as never);
    expect(r?.map((e) => e.check)).toEqual(["verified", "verified", "missing", undefined]);
    return [r, await s.ops.evidence({ kind: "none" }, "", [])];
  },
  async changes(s) {
    const p = await work(s);
    put(p.worktree, "a.txt", "x\ny\n");
    const r = await s.ops.changes(p);
    expect(r).toMatchObject({ commits: 1, uncommitted: true });
    const none = await s.ops.changes({ kind: "none" });
    expect(none).toBeUndefined();
    return [r, none];
  },
  async archive(s) {
    const p = await work(s);
    const kept = await s.ops.archive(p);
    expect(kept).toMatchObject({ ok: false, removed: false });
    await s.ops.push(p);
    const gone = await s.ops.archive(p);
    expect(gone).toMatchObject({ ok: true, removed: true });
    const branches = () => sh(p.repoPath, "branch", "--format=%(refname:short)").split("\n");
    expect([existsSync(p.worktree), branches()]).toEqual([false, [p.branch, "main"]]);
    // One that never began, with no commit of its own: asked so, its branch goes too, and only then.
    const never: unknown[] = [];
    for (const [id, how] of [["t6", undefined], ["t7", { unstarted: false }], ["t8", { unstarted: true }]] as const) {
      const r = await s.ops.plan({ kind: "repo", repoPath: p.repoPath }, id, `Never ${id}`);
      await s.ops.provision(r);
      never.push(await s.ops.archive(r.place, how));
      expect([existsSync((r.place as Repo).worktree!), branches().includes((r.place as Repo).branch!)]).toEqual([false, id !== "t8"]);
    }
    // One in this Ducter's data folder is its own too; one anywhere else is the person's and stays.
    const at = [join(s.data, "worktrees", "repo", "old"), join(s.dir, "mine")];
    for (const [i, wt] of at.entries()) sh(p.repoPath, "worktree", "add", "-q", "-b", `ducter/o${i}`, wt, "main");
    const where = [];
    for (const [i, wt] of at.entries()) where.push(await s.ops.archive({ ...p, worktree: wt, branch: `ducter/o${i}` }));
    expect(at.map((wt) => existsSync(wt))).toEqual([false, true]);
    return [kept, gone, never, where, await s.ops.archive(p), await s.ops.archive({ kind: "none" }, { unstarted: true })];
  },
  async copyFacts(s) {
    const p = await work(s);
    put(p.worktree, "new.txt", "n\n");
    const r = await s.ops.copyFacts(p);
    expect(r).toMatchObject({ ours: true, exists: true, dirty: 1, unpushed: 1 });
    const none = await s.ops.copyFacts({ kind: "none" });
    expect(none).toBeUndefined();
    return [r, none];
  },
  async copiesTidy(s) {
    await work(s);
    const wt = join(s.data, "scratch", "t9", "copy");
    mkdirSync(join(wt, ".."), { recursive: true });
    sh(s.dir, "clone", "-q", s.origin!, wt);
    sh(wt, "remote", "set-url", "origin", "https://example.com/acme/site.git");
    // A clean copy a day old goes: never while it is only asked what would, nor while its task is at work.
    age(wt, 30);
    const plan = await s.ops.copiesTidy({ busy: [], plan: true });
    expect(plan!.gone.map((c) => c.path)).toEqual([wt]);
    expect(existsSync(wt)).toBe(true);
    const busy = await s.ops.copiesTidy({ busy: ["t9"], plan: false });
    expect([busy!.gone, existsSync(wt)]).toEqual([[], true]);
    const done = await s.ops.copiesTidy({ busy: [], plan: false });
    expect(done!.gone.map((c) => c.path)).toEqual([wt]);
    expect(existsSync(wt)).toBe(false);
    const facts = (x: typeof plan) => ({ ...x, bytes: 0, copyBytes: 0, savedBytes: 0, stays: x!.stays?.map((c) => ({ ...c, bytes: 0, since: "" })), gone: x!.gone.map((c) => ({ ...c, bytes: 0, idleMs: 0 })) });
    // Its task goes on: that one has its copy back, and no other.
    const other = await s.ops.copiesBack("t1");
    const back = await s.ops.copiesBack("t9");
    expect([other, back?.clean.length]).toEqual([undefined, 1]);
    return [facts(plan), facts(busy), facts(done), back?.clean.map((c) => ({ ...c, id: "" }))]; // its id is made of its path
  },
  async copiesBack(s) {
    const r = await s.ops.copiesBack("t1");
    expect(r).toBeUndefined();
    return [r, await s.ops.copiesBack("../x")];
  },
  async made(s) {
    const { worktree } = await work(s);
    sh(worktree, "commit", "-q", "--allow-empty", "-m", "a step");
    const r = await s.ops.made({ taskId: "t1", cwd: worktree });
    expect(r!.flatMap((x) => x.commits)).toContain(sh(worktree, "rev-parse", "HEAD"));
    return [r!.length, await s.ops.made({ taskId: "gone", cwd: join(s.dir, "gone") })];
  },
  async scratchSizes(s) {
    put(join(s.data, "scratch", "t1"), "a.bin", "x".repeat(300_000));
    const r = await s.ops.scratchSizes(100_000);
    expect(r!.map((x) => [x.task, x.big])).toEqual([["t1", []]]); // under 50 MB: no file worth naming
    return [r!.map((x) => x.task), await s.ops.scratchSizes(1024 ** 4)];
  },
  async taskFolders(s) {
    return s.ops.taskFolders(["no-such-task"]); // whose folders are found: work-elsewhere.test.ts
  },
  async leftTidy(s) {
    const at = join(s.data, "scratch", "t1", "a.bin");
    put(dirname(at), "a.bin", "x".repeat(51 * 1024 ** 2));
    setSystemTime(new Date(Date.now() + 9 * 24 * 3600_000)); // a file's own dates say it was made now
    const files = (await s.ops.scratchSizes(0))!.flatMap((x) => x.big.map((f) => ({ task: x.task, ...f })));
    const r = await s.ops.leftTidy({ files, ended: ["t1"] });
    expect([r!.would.map((f) => f.path), r!.gone, existsSync(at)]).toEqual([["a.bin"], [], true]);
    const out = (await s.ops.leftTidy({ files: [{ ...files[0]!, path: "../t2/a.bin" }] }))!.would;
    setSystemTime();
    return [r!.would.map((f) => f.path), out];
  },
  async scratchTidy(s) {
    const t = join(s.data, "scratch", "t1", "app");
    put(t, "package.json", "{}");
    for (const f of ["x/index.js", ".package-lock.json"]) put(t, `node_modules/${f}`, "x");
    const built = () => existsSync(join(t, "node_modules"));
    age(t, 3); // past the hour, not past the longer wait
    const long = await s.ops.scratchTidy("t1", undefined, 6 * 3600_000);
    expect([long!.removed, built()]).toEqual([[], true]);
    for (const f of ["x/index.js", ".package-lock.json"]) put(join(s.data, "scratch"), `t2/app/node_modules/${f}`, "x");
    const r = await s.ops.scratchTidy("t1");
    expect([r!.removed.length, built(), existsSync(join(s.data, "scratch", "t2", "app", "node_modules"))]).toEqual([1, false, true]);
    // Tidied once: looked at again only for a task that changed since.
    for (const f of ["x/index.js", ".package-lock.json"]) put(t, `node_modules/${f}`, "x");
    age(t, 3);
    const same = await s.ops.scratchTidy("t1", new Date(Date.now() - 3600_000).toISOString());
    expect([same!.removed, built()]).toEqual([[], true]);
    const again = await s.ops.scratchTidy("t1", new Date(Date.now() + 60_000).toISOString(), 3600_000);
    expect([again!.removed.length, built()]).toEqual([1, false]);
    return [long, r!.removed.length, same, again!.removed.length, await s.ops.scratchTidy("nobody")];
  },
  async branchRules(s) {
    const p = await work(s);
    const r = await s.ops.branchRules(p);
    expect(r).toContain("fix/<words>");
    return [r, await s.ops.branchRules({ kind: "none" }), await s.ops.branchRules({ kind: "repo", repoPath: join(s.dir, "gone") })];
  },
  async shown(s) {
    const cwd = join(s.dir, "w");
    put(cwd, "a.txt", "hello");
    put(s.dir, "no such file.txt", "x");
    const f = await s.ops.shown({ path: "a.txt", cwd, taskId: "t1" });
    expect(new TextDecoder().decode(f.bytes)).toBe("hello");
    const nos = await Promise.all([["nope.txt"], [join(s.dir, "no such file.txt")], ["a.txt", 2], [cwd]].map(([path, max]) => tried(s.ops.shown({ path: path as string, cwd, taskId: "t1", ...(max ? { max: max as number } : {}) }))));
    expect(nos.map((x) => ("code" in x ? x.code : x))).toEqual(["missing", "outside", "too_big", "missing"]);
    return [f.name, [...f.bytes], nos];
  },
  async browser(s) {
    const input = { place: { kind: "browser", profile: "p" }, persona: "default", taskId: "t1", dataDir: s.data, partnerName: "Ada" } as never;
    const off = await tried(s.ops.browser(input));
    expect(off).toMatchObject({ no: expect.stringContaining("turned off") });
    return off;
  },
  async wb(s) {
    const p = await work(s);
    const ask = (req: object) => tried(s.ops.wb({ taskId: "t1", cwd: p.worktree, place: p, req: req as never }));
    const all: unknown[] = [];
    for (const req of [{ op: "files", path: "" }, { op: "changes" }, { op: "diff", path: "b.txt" }, { op: "find", q: "b.t" }, { op: "read", path: "b.txt" }, { op: "read", path: "no.txt" }, { op: "read", path: "../../x" }, { op: "write", path: "b.txt", text: "z", base: "stale" }, { op: "revert", path: "b.txt" }, { op: "agent", job: "j" }, { op: "nonsense" }]) all.push([req.op, await ask(req)]);
    expect(all[5]).toMatchObject(["read", { code: "missing" }]);
    expect(all.slice(0, 5).every((x) => "answer" in (x as [string, object])[1])).toBe(true);
    return all;
  },
  async wbFetch(s) {
    const no = await tried(s.ops.wbFetch({ taskId: "t1", port: 1, method: "GET", path: "/", headers: [] } as never));
    expect(no).toMatchObject({ code: "outside" });
    return no;
  },
  // ---- the copy of a folder that isn't a repository
  async "folder.prepare"(s) {
    put(s.dir, "f/a.txt", "a");
    const r = await s.ops.folder.prepare("t1", join(s.dir, "f"));
    expect(r).toMatchObject({ ok: true, fresh: true });
    return [r, await s.ops.folder.prepare("t1", join(s.dir, "f")), await tried(s.ops.folder.prepare("t2", join(s.dir, "gone")))];
  },
  async "folder.finish"(s) {
    put(s.dir, "f/a.txt", "a");
    await s.ops.folder.prepare("t1", join(s.dir, "f"));
    put(s.dir, "f/a.txt", "bb"); // another size: Linux's clock for files ticks every 4 ms, and this comes sooner
    const r = [await s.ops.folder.finish("t1"), await s.ops.folder.finish("nobody"), (await s.ops.folder.changes("t1", { files: true }))?.files];
    put(s.dir, "f/a.txt", "the person's, after it"); // known as theirs only since the task's end was marked
    const asks = await s.ops.folder.undo("t1");
    expect(asks).toMatchObject({ ok: false, confirm: expect.anything() });
    return [...r, asks];
  },
  async "folder.changes"(s) {
    put(s.dir, "f/a.txt", "a");
    await s.ops.folder.prepare("t1", join(s.dir, "f"));
    put(s.dir, "f/new.txt", "n");
    const none = await s.ops.folder.changes("nobody");
    expect(none).toBeUndefined();
    return [await s.ops.folder.changes("t1"), await s.ops.folder.changes("t1", { files: true }), none];
  },
  async "folder.undo"(s) {
    put(s.dir, "f/a.txt", "a");
    await s.ops.folder.prepare("t1", join(s.dir, "f"));
    put(s.dir, "f/a.txt", "changed");
    await s.ops.folder.finish("t1");
    put(s.dir, "f/a.txt", "the person's");
    const asks = await s.ops.folder.undo("t1");
    expect(asks).toMatchObject({ ok: false, confirm: expect.anything() });
    const r = await s.ops.folder.undo("t1", { force: true });
    expect(readFileSync(join(s.dir, "f/a.txt"), "utf8")).toBe("a");
    return [asks, r, await s.ops.folder.undo("nobody")];
  },
  async "folder.keep"(s) {
    put(s.dir, "f/a.txt", "a");
    await s.ops.folder.prepare("t1", join(s.dir, "f"));
    put(s.dir, "g/a.txt", "a");
    await s.ops.folder.prepare("t2", join(s.dir, "g"));
    put(s.dir, "g/a.txt", "changed");
    const kept = await s.ops.folder.keep("t2");
    const undone = [await s.ops.folder.undo("t2"), await s.ops.folder.undo("t1", { force: true })];
    expect(undone).toMatchObject([{ ok: false }, { ok: true }]); // that one can't be undone now; the other still can
    expect(readFileSync(join(s.dir, "g/a.txt"), "utf8")).toBe("changed");
    return [kept, undone, await s.ops.folder.keep("t2"), await s.ops.folder.keep("nobody")];
  },
  // ---- a task that leaves or comes
  async "carry.can"(s) {
    const r = await s.ops.carry("can", {});
    expect(r).toEqual({ ok: true, sessions: false });
    return r;
  },
  "carry.session_take": async (s) => s.ops.carry("session_take", { harness: "claude-code", sessionId: "none" }),
  "carry.session_put": sessionPut(false),
  async "carry.work_look"(s) {
    const p = await work(s);
    put(p.worktree, "new.txt", "n");
    const r = await s.ops.carry("work_look", { place: p });
    expect(r).toEqual({ files: 1 });
    return r;
  },
  async "carry.work_take"(s) {
    const p = await work(s);
    put(p.worktree, "new.txt", "n");
    const r = await s.ops.carry("work_take", { place: p, taskId: "t1", base: sh(p.worktree, "rev-parse", "HEAD") });
    expect(r).toHaveProperty("bundle");
    return Object.keys(r).sort();
  },
  async "carry.work_put"(s) {
    const p = await work(s);
    put(p.worktree, "new.txt", "n");
    const got = (await s.ops.carry("work_take", { place: p, taskId: "t1", base: sh(p.worktree, "rev-parse", "HEAD") })) as { sha: string; head: string; bundle: string };
    rmSync(join(p.worktree, "new.txt"));
    const r = await s.ops.carry("work_put", { place: p, taskId: "t1", ...got });
    expect(readFileSync(join(p.worktree, "new.txt"), "utf8")).toBe("n");
    return [r, await tried(s.ops.carry("work_put", { place: p, taskId: "t1", sha: got.sha, head: got.head, bundle: "AAAA" }))];
  },
  async "carry.work_left"(s) {
    const p = await work(s);
    return s.ops.carry("work_left", { place: p, taskId: "t1", sha: "0".repeat(40) });
  },
  "carry.files_take": async (s) => (put(join(s.data, "scratch", "t1"), "n.txt", "n"), Object.keys(await s.ops.carry("files_take", { taskId: "t1" }))),
  async "carry.files_put"(s) {
    put(join(s.data, "scratch", "t1"), "n.txt", "n");
    const got = (await s.ops.carry("files_take", { taskId: "t1" })) as { tar?: string };
    const r = await s.ops.carry("files_put", { taskId: "t2", tar: got.tar! });
    expect(readFileSync(join(s.data, "scratch", "t2", "n.txt"), "utf8")).toBe("n");
    return [r, await tried(s.ops.carry("files_put", { taskId: "../x", tar: got.tar! }))];
  },
  // ---- the agents there
  async "harness.start"(s) {
    const no = await tried(s.ops.harness.start(spec({ cwd: "nowhere" })));
    expect(no).toMatchObject({ start: "not_installed" });
    return no;
  },
  async "harness.models"(s) {
    const r = await s.ops.harness.models?.("codex");
    expect(r?.[0]?.id).toBe("gpt-6.2-sol");
    return [r, await s.ops.harness.models?.("pi")];
  },
  async "harness.inventory"(s) {
    const r = await s.ops.harness.inventory?.("codex", "skills", join(s.dir, "x"));
    expect(r).toEqual([{ name: "skills", description: "$/x" }]);
    return [r, await s.ops.harness.inventory?.("pi", "commands", "/x")];
  },
};

/** One session, by what the runner may ask of it. */
const SESSION: Record<string, (h: HarnessSession, s: Side) => unknown> = {
  id: (h) => h.id,
  canSteer: (h) => h.canSteer,
  busy: async (h) => [h.busy(), await h.send("go", "turn"), h.busy()].filter((x) => typeof x === "boolean"),
  async send(h, s) {
    put(s.dir, "p.png", "pixels");
    await h.send("look", "turn", [{ path: join(s.dir, "p.png"), mediaType: "image/png" }], undefined, "input-1");
    expect(s.heard).toEqual([["send", "look", "turn", ["pixels"], "input-1"]]);
    const no = await h.send("not now", "steer").catch((e) => [e.message, e.notNow]);
    expect(no).toEqual(["a turn of its own", true]);
    return [s.heard, no];
  },
  async interrupt(h, s) {
    await h.send("go", "turn");
    await h.interrupt();
    await until(() => !h.busy());
    return s.heard;
  },
  async close(h, s) {
    await h.close();
    return [...s.heard];
  },
  async events(h) {
    const got: HarnessEvent[] = [];
    const end = (async () => {
      for await (const e of h.events()) got.push(e);
    })();
    await h.send("go", "turn");
    await until(() => got.length === 1);
    await h.interrupt();
    await until(() => got.length === 2);
    return [got.map(({ at: _, ...e }) => e), void end.catch(() => {})];
  },
  gone: async (h) => h.gone?.(),
  tune: async (h, s) => (await h.tune?.({ model: "m", effort: "high" }), expect(s.heard).toEqual([["tune", { model: "m", effort: "high" }]])),
  stopBackground: async (h, s) => [await h.stopBackground?.("j1"), s.heard, await tried(h.stopBackground!("none"))],
  openSteps: (h) => h.openSteps,
  compact: async (h, s) => [await h.compact?.(), s.heard],
  commands: (h) => h.commands?.(),
  announced: (h) => h.announced?.(),
};

/** What is on one side only, and why that is right. Anything else is a difference to fix. */
const ONE_SIDE: Record<string, string> = {
  "PlaceOps.device": "the worker's own name and whether it is there",
  "HarnessPort.available": "each computer says its agents in its own hello and frames",
  "HarnessPort.nativeSessions": "asked through carry.can",
  "HarnessPort.attach": "a link's: words-arrive.test.ts and session-link.test.ts",
  "HarnessPort.accountUsage": "asked by core, by name: below",
  "HarnessPort.logout": "agent_setup, on the computer itself",
  "HarnessPort.login": "agent_setup, on the computer itself",
  "HarnessSession.shut": "a link's: words-arrive.test.ts",
  "HarnessSession.onLink": "a link's: words-arrive.test.ts",
  "HarnessSession.linkKey": "a link's: session-link.test.ts",
  "HarnessSession.took": "a link's: session-link.test.ts",
  "HarnessSession.older": "a link's: below",
  "HarnessSession.look": "a link's: below",
};

/** The computer's own ops, that core calls by name (New task, projects, checks, merging a PR). */
const OWN: Record<string, Case> = {
  folderInfo: async (s) => (await work(s), [await s.own("folderInfo", { path: join(s.dir, "repo") }), await s.own("folderInfo", { path: join(s.dir, "gone") })]),
  async repos(s) {
    // The Ducter folder behind a link: a repository is listed where it really is, as git names it.
    const real = join(s.dir, "disk");
    mkdirSync(join(real, "projects"), { recursive: true });
    const at = ducterFolder({ home: s.dir, dataDir: s.data, env: {} }).path;
    mkdirSync(join(at, ".."), { recursive: true });
    symlinkSync(real, at);
    sh(real, "init", "-q", "-b", "main", join(real, "projects", "app"));
    const r = (await s.own("repos", {})) as { repos: { path: string }[] };
    expect(r.repos.map((x) => x.path)).toEqual([join(real, "projects", "app")]);
    return { ...r, repos: r.repos.map(({ path }) => path) };
  },
  browse: async (s) => (mkdirSync(join(s.dir, "Code", "x"), { recursive: true }), [await s.own("browse", { path: "~/Code" }), await s.own("browse", { path: "/" }), await s.own("browse", { path: "~/none" })]),
  clones: async (s) => (await work(s), s.own("clones", { remote: "https://github.com/me/other" })),
  async clone(s) {
    // The one asked for is there already: that one, never a second.
    const { path } = (await s.own("newFolder", { name: "repo" })) as { path: string };
    sh(path, "init", "-q", "-b", "main");
    sh(path, "remote", "add", "origin", "https://github.com/me/repo.git");
    const have = await s.own("clone", { address: "https://github.com/me/repo" });
    expect(have).toMatchObject({ ok: true, path, existed: true });
    return [have, await s.own("clone", { address: "-x" }), await s.own("clone", { address: "" })];
  },
  async newFolder(s) {
    const r = (await s.own("newFolder", { name: "notes" })) as { ok: boolean; path: string };
    expect([r.ok, existsSync(r.path)]).toEqual([true, true]);
    return [r, await s.own("newFolder", { name: "../x" })];
  },
  async moveFolder(s) {
    const { path } = (await s.own("newFolder", { name: "notes" })) as { path: string };
    const inside = await s.own("moveFolder", { path: s.data });
    expect(inside).toMatchObject({ ok: false, reason: "data" });
    expect(existsSync(path)).toBe(true);
    const r = await s.own("moveFolder", { path: join(s.dir, "Work") });
    expect(r).toMatchObject({ ok: true, moved: true });
    expect([existsSync(path), existsSync(join(s.dir, "Work", "projects", "notes"))]).toEqual([false, true]);
    return [inside, r];
  },
  gitLogin: async (s) => s.own("gitLogin", { action: "status" }),
  check: async (s) => [await s.own("check", { spec: { argv: ["git", "--no-such"], succeedWhen: { exitCode: 0 } } }), await s.own("check", { spec: { argv: ["rm", "-rf", "x"] } })],
  async accountUsage(s) {
    const r = await s.own("accountUsage", { harness: "codex" });
    expect(r).toMatchObject({ usage: { plan: "plus" } });
    return [r, await s.own("accountUsage", { harness: "pi" })];
  },
  async gate_pin(s) {
    const line = `auto/x.md owner=me commit=${"a".repeat(40)} surface=${"b".repeat(40)}`;
    const r = (await s.own("gate_pin", { line })) as { path: string };
    expect(r).toMatchObject({ ok: true });
    expect(isInside(r.path, s.dir)).toBe(true);
    return [r, readFileSync(r.path, "utf8"), await s.own("gate_pin", { line: "nonsense" })];
  },
  // Its time is part of the answer (D1225), so both sides' files get the same one.
  files_look: async (s) => (put(s.dir, "n.txt", "n"), utimesSync(join(s.dir, "n.txt"), 1_700_000_000, 1_700_000_000), s.own("files_look", { paths: [join(s.dir, "n.txt"), join(s.dir, "none.txt")] })),
  files_pack: async (s) => (put(s.dir, "n.txt", "n"), Object.keys((await s.own("files_pack", { path: join(s.dir, "n.txt") })) as object).sort()),
  async skills_put(s) {
    put(s.dir, "skill/SKILL.md", "---\nname: x\n---\n");
    const { paths } = (await s.own("skills_put", { items: [packSkill(join(s.dir, "skill", "SKILL.md"))] })) as { paths: Record<string, string> };
    return Object.entries(paths).map(([from, to]) => [from, readFileSync(to.endsWith("SKILL.md") ? to : join(to, "SKILL.md"), "utf8")]);
  },
  async prMerge(s) {
    const no = await s.own("prMerge", { pr: "me/repo#7", how: "merge" });
    expect(no).toMatchObject({ ok: false });
    // Each fact the home sends decides something of its own: GitHub's state, the ask, what must come of it.
    const seen = { head: "h1", base: "main" };
    const past = { state: "MERGED", mergeCommit: { oid: "c1" }, baseRefName: "next" };
    const asks: [Record<string, unknown>, object, object, number][] = [
      [{}, seen, { ok: true, ref: "c1" }, 1],
      [{}, { base: "main" }, { refusal: { code: "pr_unseen" } }, 0],
      [{}, { head: "h1" }, { refusal: { code: "pr_unseen" } }, 0],
      [{}, { ...seen, head: "h0" }, { refusal: { code: "pr_moved" } }, 0],
      [{}, { ...seen, base: "next" }, { refusal: { code: "pr_moved" } }, 0],
      [{ isDraft: true }, seen, { refusal: { code: "pr_draft" } }, 0],
      [{ isDraft: true }, { ...seen, how: "ready" }, { ok: true, ref: "c1" }, 2],
      [past, seen, { ok: true, elsewhere: true }, 0],
      [past, { ...seen, queued: true }, { refusal: { code: "pr_merged_elsewhere" } }, 0],
      [past, { ...seen, asked: true }, { refusal: { code: "pr_merged_elsewhere" } }, 0],
      [{ isInMergeQueue: true, isMergeQueueEnabled: true }, { ...seen, queued: true, ours: true }, { waiting: { queued: true, ours: true } }, 0],
      [{ headRefOid: "h2" }, { ...seen, updating: true }, { waiting: { head: "h2" } }, 2],
    ];
    const all: unknown[] = [];
    for (const [pr, ask, want, calls] of asks) {
      s.pr = { ...pr };
      s.prAsked.length = 0;
      const r = await s.own("prMerge", { pr: "me/repo#7", ...ask });
      expect(r).toMatchObject(want);
      expect(s.prAsked).toHaveLength(calls);
      all.push(r, [...s.prAsked]);
    }
    return [no, all];
  },
  async prMerged(s) {
    const no = await s.own("prMerged", { pr: "me/repo#7" });
    expect(no).toMatchObject({ ok: false });
    s.pr = {};
    const open = await s.own("prMerged", { pr: "me/repo#7" });
    s.pr = { state: "MERGED", mergeCommit: { oid: "c1" } };
    const done = await s.own("prMerged", { pr: "me/repo#7" });
    expect([open, done, s.prAsked]).toMatchObject([null, { ok: true, ref: "c1" }, []]); // only read
    return [no, open, done];
  },
  async prMergeStop(s) {
    const no = await s.own("prMergeStop", { pr: "me/repo#7", queued: true });
    expect(no).toMatchObject({ ok: false });
    s.pr = { isInMergeQueue: true, isMergeQueueEnabled: true };
    const out = await s.own("prMergeStop", { pr: "me/repo#7", queued: true });
    expect([out, s.prAsked.length]).toEqual([null, 1]); // out of GitHub's queue
    return [no, out, s.prAsked];
  },
};
/** Ops of a worker with no home function beside them: what they serve is asked above by another name. */
const WIRE: Record<string, string> = {
  shownAhead: "shown with a limit",
  scratchTidyAfter: "scratchTidy with a longer wait",
  copyBrief: "copyFacts without its size (tidy.test.ts)",
  browserReady: "a browser's own handle (browser.test.ts)",
  browserClose: "a browser's own handle (browser.test.ts)",
  ability: "the home's is devices.ts (devices.test.ts)",
  attach: "a link's: session-link.test.ts",
};

// ---------- both ways, side by side ----------

/** The same words for both: folders, times, and git's names for what each made. */
function plain(x: unknown, s: Side): unknown {
  const seen = new Map<string, string>();
  const text = (t: string) =>
    t.replaceAll(s.dir, "$").replaceAll(s.dir.toLowerCase(), "$").replace(/ducter-carry-\w+/g, "<tmp>").replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "<time>").replace(/\bt9-[0-9a-f]{10}\b/g, "<saved>").replace(/\b[0-9a-f]{40}\b/g, (h) => (seen.has(h) || seen.set(h, `<sha ${seen.size + 1}>`), seen.get(h)!));
  const walk = (v: unknown): unknown =>
    typeof v === "string" ? text(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k, y]) => y !== undefined && k !== "device").map(([k, y]) => [text(k), walk(y)])) : v;
  return walk(x);
}

const asked = new Set<string>();
async function both(run: Case, over: Parameters<typeof side>[1] = {}) {
  const got: unknown[] = [];
  for (const on of SIDES) {
    const s = side(on, over);
    got.push(plain(await run(s), s));
    for (const op of s.asked) asked.add(op);
  }
  expect(got[1]).toEqual(got[0]);
}

describe("the home and a worker answer the same (D1163)", () => {
  // copiesTidy asks macOS for every open file: seconds on a busy Mac.
  for (const [name, run] of Object.entries(CASES)) test(name, () => both(run), name === "copiesTidy" ? 60_000 : undefined);
  for (const [name, run] of Object.entries(SESSION))
    test(`a session's ${name}`, () =>
      both(async (s) => {
        const h = await s.ops.harness.start(spec());
        const r = await run(h, s);
        await h.close();
        return r;
      }));
  for (const [name, run] of Object.entries(OWN)) test(`its own ${name}`, () => both(run));
});

/** The members of an interface, or the ops of an object, as its source has them. */
function names(file: string, find: (n: ts.Node) => ts.NodeArray<ts.Node> | undefined): string[] {
  const src = ts.createSourceFile(file, readFileSync(new URL(file, import.meta.url), "utf8"), ts.ScriptTarget.Latest, true);
  let out: string[] | undefined;
  const walk = (n: ts.Node): void => {
    const members = out ? undefined : find(n);
    if (members) out = members.flatMap((m) => ((m as ts.NamedDeclaration).name ? [(m as ts.NamedDeclaration).name!.getText(src)] : []));
    else ts.forEachChild(n, walk);
  };
  walk(src);
  if (!out?.length) throw new Error(`nothing found in ${file}`);
  return out;
}
const members = (file: string, name: string) => names(file, (n) => (ts.isInterfaceDeclaration(n) && n.name.text === name ? n.members : undefined));
const INTERNAL = "../../protocol/src/internal.ts";

test("an agent that keeps its own sessions: one put on a computer is kept there, on both", () => both(sessionPut(true), { harness: { nativeSessions: true } }));

test("everything a place, its agents and a session can be asked has a case here", () => {
  const has = (what: string, name: string) => what in ONE_SIDE || name in CASES;
  const place = members("../src/remote.ts", "PlaceOps").flatMap((n) => (n === "folder" ? members("../src/remote.ts", "FolderOps").map((f) => `folder.${f}`) : n === "carry" ? members("../src/carry-host.ts", "Acts").map((a) => `carry.${a}`) : n === "harness" ? [] : [n]));
  expect(place.filter((n) => !has(`PlaceOps.${n}`, n))).toEqual([]);
  expect(members(INTERNAL, "HarnessPort").filter((n) => !has(`HarnessPort.${n}`, `harness.${n}`))).toEqual([]);
  expect(members(INTERNAL, "HarnessSession").filter((n) => !(n in SESSION) && !(`HarnessSession.${n}` in ONE_SIDE))).toEqual([]);
});

test("everything a worker answers is asked here", () => {
  const ops = names("../src/worker-host.ts", (n) => (ts.isVariableDeclaration(n) && n.name.getText() === "ops" && n.initializer && ts.isObjectLiteralExpression(n.initializer) ? n.initializer.properties : undefined));
  const sessions = names("../src/session-host.ts", (n) => (ts.isVariableDeclaration(n) && n.name.getText() === "ops" && n.initializer && ts.isObjectLiteralExpression(n.initializer) ? n.initializer.properties : undefined));
  expect(ops.length).toBeGreaterThan(40);
  // `asked` is what the cases above really sent; alone (-t), this test has nothing to look at.
  if (asked.size) expect([...ops, ...sessions].filter((op) => !asked.has(op) && !(op in WIRE) && !(op in OWN))).toEqual([]);
});

test("what an agent announces later reaches the home with its next event, or when the home looks", async () => {
  let said: { name: string }[] | undefined;
  const heard: unknown[] = [];
  const s = side("worker", { harness: { start: async () => fakeSession(heard, { commands: () => said, announced: undefined, compact: undefined }) } });
  const h = await s.ops.harness.start(spec());
  const got: HarnessEvent[] = [];
  void (async () => { for await (const e of h.events()) got.push(e); })().catch(() => {});
  expect([h.commands?.(), h.announced?.(), h.compact, h.older]).toEqual([undefined, undefined, undefined, undefined]); // its agent has none, and that is said
  said = [{ name: "review" }];
  await h.send("go", "turn");
  await until(() => got.length === 1);
  expect(h.commands?.()).toEqual([{ name: "review" }]);
  said = [{ name: "review" }, { name: "ship" }];
  await h.look?.();
  expect(h.commands?.()).toEqual([{ name: "review" }, { name: "ship" }]);
  await h.close();
});

/** A session opened by a Ducter from before D1165, on a computer that answers `compact` this way now. */
const before = (compact: () => Error) =>
  remoteOps({ id: "w1", name: "vps-2", online: () => true, onOnline: () => () => {}, onSession: () => () => {}, call: async (op: string) => (op === "start" ? { sessionId: "s", canSteer: true } : op === "compact" ? Promise.reject(compact()) : null) } as unknown as WorkerLink).harness.start(spec());

test("a session from before compact: its computer needs updating, or only its own process is older", async () => {
  const old = await before(() => new Error("unknown op compact"));
  expect(old.compact).toBeUndefined();
  expect(await old.older?.()).toEqual({ code: "device_old", facts: { device: "vps-2" }, ways: [{ do: "update", device: "w1" }] });
  expect(await (await before(() => new SessionGoneError("no session there"))).older?.()).toBe("reopen");
  expect(await (await before(() => Object.assign(new Error("gone"), { offline: true }))).older?.().catch((e) => e.offline)).toBe(true);
  await expect((await before(() => new UnansweredError("no answer"))).older!()).rejects.toThrow("no answer");
});

// ---------- when that computer can't, or doesn't answer ----------

/** A worker's link whose every call ends this way. */
const failing = (err: () => Error, online = true) => remoteOps({ id: "w1", name: "vps-2", online: () => online, onOnline: () => () => {}, onSession: () => () => {}, call: async () => Promise.reject(err()) } as unknown as WorkerLink);
const REPO: Place = { kind: "repo", device: "w1", repoPath: "/r", worktree: "/w", branch: "b", baseBranch: "main" };
const ACTS: Record<string, (o: PlaceOps) => Promise<unknown>> = {
  merge: (o) => o.merge(REPO),
  openPr: (o) => o.openPr(REPO),
  push: (o) => o.push(REPO),
  clonePush: (o) => o.clonePush("t1", { dir: "d", branch: "b" }, true),
  "folder.undo": (o) => o.folder.undo("t1"),
  "folder.keep": (o) => o.folder.keep("t1"),
};

for (const [name, run] of Object.entries(ACTS))
  test(`${name}: an older Ducter there says to update it; one that never answered is not told as nothing done`, async () => {
    const op = "x";
    expect(await run(failing(() => new Error(`unknown op ${op}`)))).toEqual({ ok: false, message: "vps-2 runs an older Ducter. Update it there first.", refusal: { code: "device_old", facts: { device: "vps-2" }, ways: [{ do: "update", device: "w1" }] } });
    const silent = { ok: false, refusal: { code: "device_silent", facts: { device: "vps-2" } } };
    expect(await run(failing(() => new UnansweredError("vps-2 didn't answer in 300 s")))).toMatchObject(silent);
    expect(await run(failing(() => Object.assign(new Error("vps-2 is not connected"), { offline: true })))).toMatchObject(silent); // it went in the middle
    const away = run(failing(() => Object.assign(new Error("vps-2 is not connected"), { offline: true }), false));
    expect(await away.catch((e) => [e.offline, e.message])).toEqual([true, "vps-2 is not connected"]); // never asked
    await expect(run(failing(() => new Error("no space left on device")))).rejects.toThrow("no space left");
  });

test("a session a restarted home can't take up is gone only once its computer said it closed (D1100, D1161)", async () => {
  let closes: () => Promise<unknown> = async () => ({});
  const attach = () => remoteOps({ id: "w1", name: "vps-2", online: () => true, numbered: () => true, onOnline: () => () => {}, onSession: () => () => {}, call: async (op: string) => (op === "close" ? closes() : Promise.reject(new UnansweredError("no answer"))) } as unknown as WorkerLink).harness.attach!("k", 0);
  expect(await attach()).toBeUndefined();
  closes = () => Promise.reject(new UnansweredError("no answer"));
  const err = (await attach().catch((e) => e)) as UnclosedError;
  expect(err).toBeInstanceOf(UnclosedError);
  expect(await err.shut()).toBe(false);
  closes = async () => ({});
  expect(await err.shut()).toBe(true);
});

test("a look at an older or silent computer says it can't tell; a browser there says to update it", async () => {
  for (const err of [new Error("unknown op x"), new UnansweredError("no answer")]) {
    const o = failing(() => err);
    expect(await Promise.all([o.changes(REPO), o.copyFacts(REPO), o.copiesTidy({ busy: [], plan: true }), o.scratchSizes(0), o.leftTidy({ files: [] }), o.scratchTidy("t1"), o.branchRules(REPO), o.evidence(REPO, "/w", []), o.remoteBranch(REPO, "b"), o.harness.models!("codex"), o.folder.changes("t1")])).toEqual(Array(11).fill(undefined));
  }
  // Where a push goes: the task is told which computer to update, and only when that is why.
  expect((await failing(() => new Error("unknown op pushTarget")).pushTarget("t1", REPO))?.why).toContain("Ducter on vps-2 has to be updated first");
  expect(await failing(() => new UnansweredError("no answer")).pushTarget("t1", REPO)).toBeUndefined();
  const old = failing(() => new Error("unknown op browser"));
  const no = await old.browser({ place: { kind: "browser" }, taskId: "t1", dataDir: "/d" } as never).catch((e: Error) => e.message);
  expect(startProblem(String(no)).why).toBe("old");
  expect(await old.archive(REPO)).toMatchObject({ ok: false, removed: false, refusal: { code: "device_old" } });
  expect(await old.folder.prepare("t1", "/f")).toMatchObject({ ok: false, why: "copy_failed", detail: "vps-2 runs an older Ducter. Update it there first." });
});

test("a copy whose computer went away as it was to be archived is not told as kept: it is looked at again", async () => {
  await expect(failing(() => Object.assign(new Error("gone"), { offline: true })).archive(REPO)).rejects.toMatchObject({ offline: true });
  await expect(failing(() => new UnansweredError("no answer")).archive(REPO)).rejects.toThrow("no answer");
});

test("an older home still reads why a file can't be shown, from the sentence", async () => {
  const s = side("worker");
  expect(await tried(s.own("shown", { path: "nope.txt", cwd: s.dir, taskId: "t1" }))).toMatchObject({ no: "nope.txt: no such file" });
});
