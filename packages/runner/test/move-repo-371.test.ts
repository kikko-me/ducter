// Issue #371: a code (repo) task on a worker whose AI agent is gone (its user profile wiped) could
// be neither moved nor put down. Moving it: task_switch → the real loadout.switchTask → the real
// candidates ranking → the real runner.moveTask, over a real worker host behind a fake link and real
// git (a bare origin, a copy on each computer). Before the fix the ranking blocked every other
// computer as "elsewhere" (a repo treated as a folder) and switchTask refused, even after Go.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, DeviceHarness, Place } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession, SessionSpec, WorkerLink, WorkerSessionFrame } from "@ducter/protocol/src/internal.ts";
import { createLoadout, registerSwitchTool } from "../../core/src/loadout.ts";
import { fwCandidates, type Computer } from "../../core/src/candidates.ts";
import { createRunner, createWorkerHost, registerTaskTools } from "../src/index.ts";
import { behindLine, portablePath } from "../src/runner.ts";
import { planMove, provisionPlace } from "../src/places.ts";
import { createFakeCore, waitFor, type FakeCore } from "./fake-core.ts";

let dir: string;
let core: FakeCore;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-371-"));
  core = createFakeCore(join(dir, "main"));
  registerTaskTools(core);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const sh = (cwd: string, ...args: string[]) => {
  const p = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "init.defaultBranch=main", "-C", cwd, ...args], { stdout: "pipe", stderr: "pipe" });
  if (p.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${p.stderr.toString()}`);
  return p.stdout.toString().trim();
};

/** origin (bare), and a copy of it on each computer. */
function repos() {
  const origin = join(dir, "origin.git");
  mkdirSync(origin, { recursive: true });
  sh(origin, "init", "--bare", "-q");
  const seed = join(dir, "seed");
  mkdirSync(seed, { recursive: true });
  sh(seed, "init", "-q");
  writeFileSync(join(seed, "README.md"), "# app\n");
  sh(seed, "add", ".");
  sh(seed, "commit", "-qm", "init");
  sh(seed, "remote", "add", "origin", origin);
  sh(seed, "push", "-q", "origin", "main");
  const worker = join(dir, "worker-disk", "dev", "app");
  const home = join(dir, "home-disk", "dev", "app");
  for (const p of [worker, home]) {
    mkdirSync(join(p, ".."), { recursive: true });
    sh(dir, "clone", "-q", origin, p);
  }
  return { origin, worker, home };
}

class Quiet implements HarnessSession {
  canSteer = true;
  private done = false;
  private wake?: () => void;
  constructor(readonly id: string) {}
  busy() {
    return false;
  }
  async send() {}
  async interrupt() {}
  async close() {
    this.done = true;
    this.wake?.();
  }
  events(): AsyncIterable<HarnessEvent> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        while (!self.done) await new Promise<void>((r) => (self.wake = r));
      },
    };
  }
}

/** pi on one computer: there, or gone (the reporter's wiped Windows profile). */
class Pi implements HarnessPort {
  missing = false;
  starts: SessionSpec[] = [];
  async start(spec: SessionSpec) {
    this.starts.push(spec);
    if (this.missing) throw new Error("harness pi is not installed");
    return new Quiet(`pi-${this.starts.length}`);
  }
  async available() {
    return [{ harness: "pi", installed: !this.missing, loggedIn: true }];
  }
}

/** A worker host behind a fake link that can go away. */
function workerPc(pi: Pi) {
  let online = true;
  let n = 0;
  const pending = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();
  const sessions = new Map<string, (f: WorkerSessionFrame) => void>();
  const host = createWorkerHost({
    dataDir: join(dir, "worker"),
    harness: pi,
    mainBase: "https://ducter.example.com",
    deviceToken: "dvc.worker.token",
    send(f: any) {
      if (!online) return;
      if (f.t === "res") {
        const p = pending.get(f.id);
        pending.delete(f.id);
        f.ok ? p?.resolve(f.result) : p?.reject(new Error(f.error));
      } else sessions.get(f.key)?.(f);
    },
  });
  const link: WorkerLink = {
    id: "w1",
    name: "Worker PC",
    online: () => online,
    call(op, args) {
      if (!online) return Promise.reject(Object.assign(new Error("Worker PC is not connected"), { offline: true }));
      const id = ++n;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve: resolve as any, reject });
        void host.handle({ t: "req", id, op, args });
      });
    },
    onSession(key, fn) {
      sessions.set(key, fn);
      return () => sessions.delete(key);
    },
    onOnline: () => () => {},
  } as WorkerLink;
  return {
    link,
    away() {
      online = false;
    },
  };
}

const h = (harness: string, installed = true): DeviceHarness => ({ harness, installed, loggedIn: installed, canBePartner: true });
const dv = (id: string, name: string, home: boolean, platform: string, harnesses: DeviceHarness[]) => ({ id, name, kind: "laptop", home, state: "awake", platform, harnesses, abilities: [] });

/** The reporter's home: a Laptop (the home, pi signed in) and a Worker PC whose pi is gone. */
async function setup(o: { places?: boolean; target?: (device: string, r: ReturnType<typeof repos>) => Place | undefined } = {}) {
  const r = repos();
  const workerPi = new Pi();
  const homePi = new Pi();
  const w = workerPc(workerPi);
  core.workers = { link: (d) => (d === "Worker PC" || d === "w1" ? w.link : undefined), list: () => [] };
  // Core's moveTarget: the Laptop's copy of the repository, found by its origin (repo-where).
  // A test's own target stands in for it (a place there that isn't the repository's copy; the way back).
  if (o.places !== false)
    core.places = {
      moveTarget: async (_id: string, device: string) => {
        const p = o.target ? o.target(device, r) : device === "local" ? ({ kind: "repo", device: "local", repoPath: r.home } as Place) : undefined;
        return p ? { ok: true as const, place: p } : undefined;
      },
    } as never;
  const runner = createRunner(core, { harness: homePi, newId: () => "tsk371aa", parkIdleMs: 0 });
  const frame = { t: "devices", devices: [dv("local", "Laptop", true, "darwin", [h("pi")]), dv("w1", "Worker PC", false, "win32", [h("pi", false)])], reach: { clients: [] } };
  const loadout = createLoadout({ log: core.log, tasks: core.tasks as never, settings: { get: () => ({ brain: { harness: "pi" } }) } as never, rules: { list: () => [] } as never, devices: () => ({ frame: async () => frame }) as never });
  registerSwitchTool(core.mcp as never, { loadout, tasks: core.tasks as never, runner: () => runner });
  const card = await runner.openTask({ persona: "p1", title: "Fix the export", brief: "Fix the CSV export.", harness: "pi", place: { kind: "repo", device: "Worker PC", repoPath: r.worker } });
  await runner.whenStarted(card.taskId);
  const placed = core.tasks.get(card.taskId)!.place as Extract<Place, { kind: "repo" }>;
  // The task's committed work on its branch, on the Worker PC.
  writeFileSync(join(placed.worktree!, "export.ts"), "export const csv = 1;\n");
  sh(placed.worktree!, "add", ".");
  sh(placed.worktree!, "commit", "-qm", "fix export");
  // It asked a question and parked; then pi went from the Worker PC.
  core.tasks.setState(card.taskId, "needs_you", "parked");
  workerPi.missing = true;
  const switchTool = (args: object) => core.tools.get("task_switch")!.handler(args, { role: "partner" } as never) as Promise<{ ok: boolean; error?: string; moved?: string }>;
  return { r, w, workerPi, homePi, runner, loadout, card, placed, switchTool, frame };
}

test("#371: a repo task whose computer lost its agent moves to the Laptop: task_switch → switchTask → candidates → moveTask", async () => {
  const s = await setup();
  const id = s.card.taskId;
  // The Switch sheet's rows: the Laptop is offered (a repo moves through its pushed branch), never "elsewhere".
  const rows = await s.loadout.candidates(id);
  const laptop = rows.find((c) => c.device === "local" && c.harness === "pi");
  expect(laptop?.blocked).toBeUndefined();
  expect(rows.some((c) => c.blocked === "elsewhere")).toBe(false);
  // Before the user's Go: asked, nothing pushed.
  const first = await s.switchTool({ taskId: id, device: "Laptop" });
  expect(first).toMatchObject({ ok: false });
  expect(first.error).toContain("confirmed: true");
  // Go: its branch is pushed from the Worker PC and fetched on the Laptop; the task is there now.
  const moved = await s.switchTool({ taskId: id, device: "Laptop", confirmed: true });
  expect(moved).toMatchObject({ ok: true, moved: "Laptop" });
  const card = core.tasks.get(id)!;
  expect(card.place).toMatchObject({ kind: "repo", device: "local", repoPath: s.r.home, branch: s.placed.branch });
  // The Laptop's copy holds the task's commit (fetched from origin), in a working copy of its own.
  const head = sh(s.r.worker, "rev-parse", s.placed.branch!);
  expect(sh(s.r.home, "rev-parse", s.placed.branch!)).toBe(head);
  expect(sh((card.place as { worktree: string }).worktree, "rev-parse", "HEAD")).toBe(head);
  // The dead agent on the Worker PC was never woken by the move.
  expect(s.workerPi.starts.length).toBe(1);
  // The steps say the move.
  const steps = core.events.filter((e) => e.kind === "task_event").map((e) => (e.body as Bodies["task_event"]).text ?? "");
  expect(steps.some((t) => /^moved from Worker PC to Laptop$/.test(t))).toBe(true);
  await s.runner.dispose();
});

test("#371: the Worker PC can't push but origin already has the branch at the same commit: it moves without asking", async () => {
  const s = await setup();
  const id = s.card.taskId;
  // The branch is on origin already; then pushing from the Worker PC fails (its push address is gone).
  sh(s.placed.worktree!, "push", "-q", "origin", s.placed.branch!);
  sh(s.r.worker, "remote", "set-url", "--push", "origin", join(dir, "gone.git"));
  const r = await s.switchTool({ taskId: id, device: "Laptop", confirmed: true });
  expect(r).toMatchObject({ ok: true, moved: "Laptop" });
  expect(sh(s.r.home, "rev-parse", s.placed.branch!)).toBe(sh(s.r.worker, "rev-parse", s.placed.branch!));
  await s.runner.dispose();
});

test("D1277: its repository is empty: it moves when the person moves it, and not when nobody says they did", async () => {
  const s = await setup();
  const id = s.card.taskId;
  const origin = sh(s.r.worker, "remote", "get-url", "origin");
  for (const ref of sh(origin, "for-each-ref", "--format=%(refname)").split("\n").filter(Boolean)) sh(origin, "update-ref", "-d", ref);
  expect(await s.loadout.switchTask(id, "pi", undefined, s.runner, "Laptop")).toMatchObject({ ok: false });
  expect(sh(origin, "for-each-ref")).toBe("");
  expect(await s.loadout.switchTask(id, "pi", undefined, s.runner, "Laptop", undefined, undefined, { byPerson: true })).toMatchObject({ ok: true });
  expect(sh(origin, "for-each-ref", "--format=%(refname:short)")).toBe(s.placed.branch!);
  await s.runner.dispose();
});

test("#371: the Worker PC is away and origin may be behind: what stays there is said, nothing moves until the user's Go; then it moves from origin's commit and the steps say so", async () => {
  const s = await setup();
  const id = s.card.taskId;
  sh(s.placed.worktree!, "push", "-q", "origin", s.placed.branch!);
  const pushed = sh(s.r.worker, "rev-parse", s.placed.branch!);
  s.w.away();
  const asked = await s.switchTool({ taskId: id, device: "Laptop", confirmed: true });
  expect(asked.ok).toBe(false);
  expect(asked.error).toContain("Worker PC can't be reached");
  expect(asked.error).toContain(`at ${pushed.slice(0, 7)}`);
  expect(asked.error).toContain("from_pushed: true");
  expect(asked.error).not.toContain("say so in the conversation"); // the person's words (the Switch sheet's toast) aren't the partner's
  // The Switch sheet's own move (the person's tap) hears the same facts, in words for them.
  const tapped = await s.loadout.switchTask(id, "pi", undefined, s.runner, "local");
  expect(tapped.message).toEndWith(`to carry on from ${pushed.slice(0, 7)} anyway, say so in the conversation.`);
  expect(tapped.behind).toMatchObject({ branch: s.placed.branch, from: "Worker PC", unknown: true });
  // Nothing moved.
  expect(core.tasks.get(id)!.place).toMatchObject({ device: "w1" });
  // The user's Go: it moves from origin's commit, and the steps say what may have stayed.
  const r = await s.switchTool({ taskId: id, device: "Laptop", confirmed: true, from_pushed: true });
  expect(r).toMatchObject({ ok: true, moved: "Laptop" });
  expect(core.tasks.get(id)!.place).toMatchObject({ device: "local", repoPath: s.r.home });
  expect(sh(s.r.home, "rev-parse", s.placed.branch!)).toBe(pushed);
  const said = core.events.filter((e) => e.kind === "task_event").map((e) => (e.body as Bodies["task_event"]).text ?? "").find((t) => t.startsWith("moved from Worker PC to Laptop"));
  expect(said).toContain("on the user's Go");
  expect(said).toContain("anything newer stays on Worker PC");
  await s.runner.dispose();
});

test("#371, D1146: uncommitted changes on the Worker PC come along, still uncommitted", async () => {
  const s = await setup();
  const id = s.card.taskId;
  sh(s.placed.worktree!, "push", "-q", "origin", s.placed.branch!);
  writeFileSync(join(s.placed.worktree!, "README.md"), "# app, edited\n");
  expect(await s.switchTool({ taskId: id, device: "Laptop", confirmed: true })).toMatchObject({ ok: true });
  const now = core.tasks.get(id)!.place as Extract<Place, { kind: "repo" }>;
  expect(now.device ?? "local").toBe("local");
  expect(sh(now.worktree!, "status", "--porcelain")).toBe("M README.md");
  await s.runner.dispose();
});

test("#371: a branch that never reached origin, its computer away: refused plainly even with the Go, never moved", async () => {
  const t = await setup();
  t.w.away();
  const r = await t.switchTool({ taskId: t.card.taskId, device: "Laptop", confirmed: true, from_pushed: true });
  expect(r.ok).toBe(false);
  expect(r.error).toContain(`Origin has no ${t.placed.branch}`);
  expect(core.tasks.get(t.card.taskId)!.place).toMatchObject({ device: "w1" });
  await t.runner.dispose();
});

test("#371: a folder task still never moves, said as the folder; new work on a repo still starts where its copy is", () => {
  const comps: Computer[] = [
    { id: "local", name: "Laptop", home: true, state: "awake", alwaysOn: false, mac: true, harnesses: [h("pi")] },
    { id: "w1", name: "Worker PC", home: false, state: "awake", alwaysOn: false, mac: false, harnesses: [h("pi")] },
  ];
  const base = { work: { title: "x" }, computers: comps, settings: { brain: { harness: "pi" } } as never, rules: [] };
  const folder: Place = { kind: "folder", device: "w1", path: "C:\\Users\\m\\notes" };
  const repo: Place = { kind: "repo", device: "w1", repoPath: "C:\\Users\\m\\dev\\app" };
  const laptop = (rows: { device?: string; blocked?: string }[]) => rows.find((c) => c.device === "local");
  expect(laptop(fwCandidates({ ...base, place: folder, moves: true }))?.blocked).toBe("elsewhere");
  expect(laptop(fwCandidates({ ...base, place: repo, moves: true }))?.blocked).toBeUndefined();
  expect(laptop(fwCandidates({ ...base, place: repo }))?.blocked).toBe("elsewhere");
});

test("#371: with no origin known, a Windows path is carried as the home folder (~), never as C:\\", () => {
  expect(portablePath("C:\\Users\\mx\\dev\\app")).toBe("~/dev/app");
  expect(portablePath("D:\\work\\app")).toBe("D:/work/app");
  expect(portablePath("/Users/wey/dev/app")).toBe("~/dev/app");
  expect(portablePath("/home/wey/dev/app")).toBe("~/dev/app");
  expect(portablePath("/srv/app")).toBe("/srv/app");
  expect(behindLine({ branch: "ducter/x", sha: "0123456789", from: "Worker PC", why: "Worker PC can't be reached", unknown: true })).toBe(
    "Worker PC can't be reached. Origin has ducter/x at 0123456. Worker PC can't be reached, so whether it holds newer commits isn't known; anything newer stays on Worker PC.",
  );
});

// 2026-12-03 (task 8dnq589f): moved from the Mac to the home, it was planned at a path that wasn't a
// repository there; its Mac session was closed first and the task turned failed, though its work
// was done. Nothing moves until the place there is proven: a path that isn't a copy of the task's
// repository refuses the move, the session it has stays, and the task keeps its state.
test("a move to a place that isn't a copy of its repository is refused before anything changes; the task stays where it was, in its own state", async () => {
  let other = "";
  const s = await setup({
    target: (device) => {
      if (device !== "local") return undefined;
      // The home's path for it is a folder, not a repository.
      const p = join(dir, "home-disk", "dev", "not-a-repo");
      mkdirSync(p, { recursive: true });
      return { kind: "repo", device: "local", repoPath: other || p };
    },
  });
  const id = s.card.taskId;
  const before = core.tasks.get(id)!;
  const r = await s.switchTool({ taskId: id, device: "Laptop", confirmed: true });
  expect(r.ok).toBe(false);
  expect(r.error).toContain("not-a-repo");
  expect(r.error).toContain("Nothing moved");
  expect(r.error).toContain("stays on Worker PC");
  const after = core.tasks.get(id)!;
  expect(after.place).toEqual(before.place);
  expect(after.attention).toBe("needs_you");
  // Nothing started on the Laptop; no task_open names it.
  expect(s.homePi.starts.length).toBe(0);
  const opens = () => core.events.filter((e) => e.kind === "task_open").map((e) => (e.body as Bodies["task_open"]).place);
  expect(opens().every((p) => p?.kind !== "repo" || p.device !== "local")).toBe(true);
  // A repository there of another origin is refused the same way.
  const elsewhere = join(dir, "elsewhere.git");
  mkdirSync(elsewhere, { recursive: true });
  sh(elsewhere, "init", "--bare", "-q");
  other = join(dir, "home-disk", "dev", "other");
  sh(dir, "clone", "-q", s.r.origin, other);
  sh(other, "remote", "set-url", "origin", elsewhere);
  const r2 = await s.switchTool({ taskId: id, device: "Laptop", confirmed: true });
  expect(r2.ok).toBe(false);
  expect(r2.error).toContain("Nothing moved");
  expect(core.tasks.get(id)!.place).toEqual(before.place);
  expect(core.tasks.get(id)!.attention).toBe("needs_you");
  expect(opens().every((p) => p?.kind !== "repo" || p.device !== "local")).toBe(true);
  await s.runner.dispose();
});

// 2026-12-03 (task 8dnq589f): asked to carry on back on the Mac, the move named a new branch
// (ducter/task-8dnq589f-2), fetched it from origin and failed; and its place named the Mac by its
// name. A computer that still holds the task's own working copy takes it back on the same branch,
// brought up to origin's commit; a place names a computer by its id.
test("moved back to the computer that still holds its working copy: the same branch and working copy, caught up with origin; the place names the computer by id", async () => {
  const s = await setup({ target: (device, r) => (device === "local" ? { kind: "repo", device: "local", repoPath: r.home } : device === "w1" ? { kind: "repo", device: "w1", repoPath: r.worker } : undefined) });
  const id = s.card.taskId;
  const there = await s.switchTool({ taskId: id, device: "Laptop", confirmed: true });
  expect(there).toMatchObject({ ok: true });
  const onLaptop = core.tasks.get(id)!.place as Extract<Place, { kind: "repo" }>;
  // More work on the Laptop, committed; then back to the Worker PC, its agent there again.
  writeFileSync(join(onLaptop.worktree!, "more.ts"), "export const more = 2;\n");
  sh(onLaptop.worktree!, "add", ".");
  sh(onLaptop.worktree!, "commit", "-qm", "more");
  const head = sh(onLaptop.worktree!, "rev-parse", "HEAD");
  s.workerPi.missing = false;
  s.frame.devices[1]!.harnesses = [h("pi")];
  const back = await s.switchTool({ taskId: id, device: "Worker PC", confirmed: true });
  expect(back).toMatchObject({ ok: true });
  const card = core.tasks.get(id)!.place as Extract<Place, { kind: "repo" }>;
  expect(card).toMatchObject({ kind: "repo", device: "w1", branch: s.placed.branch });
  expect(realpathSync(card.worktree!)).toBe(realpathSync(s.placed.worktree!));
  expect(sh(s.placed.worktree!, "rev-parse", "HEAD")).toBe(head);
  // Every place it was opened at names a computer by id, never its name.
  const devices = core.events.filter((e) => e.kind === "task_open").map((e) => (e.body as Bodies["task_open"]).place).map((p) => (p && "device" in p ? p.device : undefined));
  expect(devices).not.toContain("Worker PC");
  expect(devices).not.toContain("Laptop");
  await s.runner.dispose();
});

// D807: the place a move goes to, proven there (planMove, provisionPlace): a folder that isn't a
// repository, or one of another origin, is refused; a copy of the same origin is used, its branch
// kept by name; a branch that went its own way there and on origin is refused, nothing changed.
test("planMove: proven on the computer it goes to, the task's own branch name kept", async () => {
  const r = repos();
  const data = join(dir, "data");
  const branch = "ducter/fix-export";
  sh(r.worker, "checkout", "-q", "-b", branch);
  writeFileSync(join(r.worker, "a.ts"), "1\n");
  sh(r.worker, "add", ".");
  sh(r.worker, "commit", "-qm", "a");
  sh(r.worker, "push", "-q", "origin", branch);
  const place = (repoPath: string): Place => ({ kind: "repo", device: "local", repoPath, branch, baseBranch: "main" });
  const empty = join(dir, "home-disk", "dev", "empty");
  mkdirSync(empty, { recursive: true });
  await expect(planMove(place(empty), "t1", "x", data, { origin: r.origin })).rejects.toThrow(/not a git repository/);
  const other = join(dir, "other.git");
  mkdirSync(other, { recursive: true });
  sh(other, "init", "--bare", "-q");
  sh(r.home, "remote", "set-url", "origin", other);
  await expect(planMove(place(r.home), "t1", "x", data, { origin: r.origin })).rejects.toThrow(/not of/);
  sh(r.home, "remote", "set-url", "origin", r.origin);
  // The same origin: used, on the task's own branch (never a -2), made from origin's.
  const got = await planMove(place(r.home), "t1", "x", data, { origin: r.origin });
  expect(got.fetch).toBe(true);
  expect(got.place).toMatchObject({ branch });
  await provisionPlace(got);
  expect(sh(got.cwd, "rev-parse", "HEAD")).toBe(sh(r.worker, "rev-parse", branch));
  // Planned again there: its working copy is used again, as it is.
  const again = await planMove(place(r.home), "t1", "x", data, { origin: r.origin });
  expect(realpathSync(again.cwd)).toBe(realpathSync(got.cwd));
  // Each side moved on: refused, the copy there untouched.
  writeFileSync(join(got.cwd, "b.ts"), "2\n");
  sh(got.cwd, "add", ".");
  sh(got.cwd, "commit", "-qm", "b");
  const mine = sh(got.cwd, "rev-parse", "HEAD");
  writeFileSync(join(r.worker, "c.ts"), "3\n");
  sh(r.worker, "add", ".");
  sh(r.worker, "commit", "-qm", "c");
  sh(r.worker, "push", "-q", "origin", branch);
  await expect(provisionPlace(again)).rejects.toThrow(/each moved on/);
  expect(sh(got.cwd, "rev-parse", "HEAD")).toBe(mine);
  // D812: each refusal says its reason as a code.
  await expect(provisionPlace(again)).rejects.toMatchObject({ why: "diverged" });
});

// D812: a refused move carries its reason as a stable code (with the computer it was going to
// and the one it stays on), so each client says it in its own language; the runner's English, with
// git's own words, stays in the task's steps.
test("a refused move carries its reason code to the clients; the English is in the task's steps", async () => {
  let other = "";
  const s = await setup({
    target: (device, r) => {
      if (device === "w1") return { kind: "repo", device: "w1", repoPath: r.worker };
      if (device !== "local") return undefined;
      const p = join(dir, "home-disk", "dev", "not-a-repo");
      mkdirSync(p, { recursive: true });
      return { kind: "repo", device: "local", repoPath: other || p };
    },
  });
  const id = s.card.taskId;
  const steps = () => core.events.filter((e) => e.kind === "task_event" && (e.body as Bodies["task_event"]).taskId === id).map((e) => (e.body as Bodies["task_event"]).text ?? "");
  const r = await s.loadout.switchTask(id, "pi", undefined, s.runner, "Laptop");
  expect(r).toMatchObject({ ok: false, refused: { why: "no_repo", to: "Laptop", from: "Worker PC" } });
  expect(steps().some((x) => x.includes("not a git repository") && x.includes("Nothing moved"))).toBe(true);
  // Another origin there.
  const elsewhere = join(dir, "elsewhere.git");
  mkdirSync(elsewhere, { recursive: true });
  sh(elsewhere, "init", "--bare", "-q");
  other = join(dir, "home-disk", "dev", "other");
  sh(dir, "clone", "-q", s.r.origin, other);
  sh(other, "remote", "set-url", "origin", elsewhere);
  expect(await s.loadout.switchTask(id, "pi", undefined, s.runner, "Laptop")).toMatchObject({ ok: false, refused: { why: "other_origin", to: "Laptop", from: "Worker PC" } });
  // Moved to the Laptop's own copy, then the Worker PC goes away: a move back can't reach it.
  other = s.r.home;
  expect(await s.loadout.switchTask(id, "pi", undefined, s.runner, "Laptop")).toMatchObject({ ok: true });
  s.w.away();
  const back = await s.runner.moveTask!(id, { device: "w1", name: "Worker PC", homeName: "Laptop" }, "pi");
  expect(back).toMatchObject({ ok: false, refused: { why: "unreachable", to: "Worker PC", from: "Laptop" } });
  expect(steps().some((x) => x.startsWith("didn't move to Worker PC"))).toBe(true);
  await s.runner.dispose();
});

test("moveProblem: a worker's own words read as the same codes as an error here", async () => {
  const { MoveError, PlaceError, moveProblem } = await import("../src/places.ts");
  expect(moveProblem(new MoveError("older", "x"))).toBe("older");
  expect(moveProblem(new PlaceError("no_repo", "/a", "not a git repository: /a"))).toBe("no_repo");
  // Over a worker link the error is its words alone.
  expect(moveProblem(new Error("not a git repository: /home/w/dev/app"))).toBe("no_repo");
  expect(moveProblem(new Error("/home/w/dev/app is a copy of github.com/a/b, not of github.com/c/d"))).toBe("other_origin");
  expect(moveProblem(new Error("/home/w/dev/app has no origin, so it isn't a copy of github.com/c/d"))).toBe("other_origin");
  expect(moveProblem(new Error("ducter/fix here and on origin have each moved on, so it can't simply carry on from either"))).toBe("diverged");
  expect(moveProblem(new Error("couldn't fetch ducter/fix from origin: fatal"))).toBe("other");
});
