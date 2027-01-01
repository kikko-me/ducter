// D1303: the one thing that goes for good: a big loose file of a task long over, that nobody was given. Every way it must not.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { HarnessPort } from "@ducter/protocol/src/internal.ts";
import { copiesBack } from "../src/copy-tidy.ts";
import { dockerMark, homeMark } from "../src/docker-mark.ts";
import { longOver, plain, speaksOf } from "../src/left-over.ts";
import { type LeftDeps, type LeftFile, tidyLeft } from "../src/left-tidy.ts";
import { scratchSizes } from "../src/scratch-size.ts";
import { holdingScratch } from "../src/scratch-tidy.ts";

const MB = 1024 ** 2;
const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** Eight days on: a file made now is a week old then. Its own dates can't be set back, only the date of its writing. */
const T0 = Date.now() + 8 * DAY;
let d = "", data = "";
beforeEach(() => void ((d = realpathSync(mkdtempSync(join(tmpdir(), "left-")))), (data = join(d, "data")), mkdirSync(join(data, "scratch/t1"), { recursive: true })));
afterEach(() => rmSync(d, { recursive: true, force: true }));
const big = (rel: string, days = 8) => {
  const p = join(data, "scratch/t1", rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, Buffer.alloc(51 * MB, 1));
  utimesSync(p, new Date(T0 - days * DAY), new Date(T0 - days * DAY));
  return p;
};
const seen = async (): Promise<LeftFile[]> => (await scratchSizes(data, 0, T0, [])).flatMap((s) => s.big.map((f) => ({ task: s.task, ...f })));
const none = { held: [] as string[], mounts: [] as string[] };
/** An hour between two passes isn't enough for what goes for good: six, by a clock that didn't jump. */
const go = async (hours: number, files: LeftFile[], o: Partial<LeftDeps> = {}) => tidyLeft(data, { files }, { now: T0 + hours * 6 * HOUR, used: async () => none, ...o });
const posix = process.platform === "win32" ? test.skip : test;

posix("written down by one pass, gone with the next, told to the home until it has heard; a second home hears it too", async () => {
  const p = big("out/model.bin");
  const files = await seen();
  const first = await go(0, files);
  expect([first.would.map((f) => f.path), first.gone, existsSync(p)]).toEqual([["out/model.bin"], [], true]);
  expect((await go(0.9, files)).gone).toEqual([]); // the same sweep again, hours on
  const r = await go(1, files);
  expect(existsSync(p)).toBe(false);
  expect(r.gone).toMatchObject([{ task: "t1", path: "out/model.bin", bytes: 51 * MB }]);
  expect((await go(2, [])).gone.map((g) => g.id)).toEqual(r.gone.map((g) => g.id));
  expect(readdirSync(join(data, "scratch/.going"))).toEqual([]);
});

posix("anything that changed between the plan and the removal keeps it: grown, written to, another file there, a link there, renamed", async () => {
  const names = ["grown", "touched", "replaced", "linked", "renamed"];
  for (const n of names) big(`${n}.bin`);
  const files = await seen();
  expect((await go(0, files)).would.length).toBe(5);
  const at = (n: string) => join(data, "scratch/t1", `${n}.bin`);
  const old = new Date(T0 - 8 * DAY);
  writeFileSync(at("grown"), Buffer.alloc(52 * MB, 1)), utimesSync(at("grown"), old, old);
  utimesSync(at("touched"), new Date(T0 - 7.5 * DAY), new Date(T0 - 7.5 * DAY));
  writeFileSync(`${at("replaced")}2`, Buffer.alloc(51 * MB, 2)), utimesSync(`${at("replaced")}2`, old, old), renameSync(`${at("replaced")}2`, at("replaced"));
  const outside = join(d, "theirs.bin");
  renameSync(at("linked"), outside), symlinkSync(outside, at("linked"));
  renameSync(at("renamed"), join(data, "scratch/t1/other.bin"));
  const r = await go(2, files);
  expect([r.gone, r.kept]).toEqual([[], { changed: 5 }]);
  expect([existsSync(outside), readdirSync(join(data, "scratch/t1")).length]).toEqual([true, 5]);
});

posix("never through a link, out of the scratch, with another name elsewhere, in a repository or saved work, or in use", async () => {
  const p = big("a.bin");
  const files = await seen();
  const f = files[0]!;
  await go(0, files);
  // Told of a path that isn't a loose file of this task's: nothing is touched.
  for (const path of ["../t1/a.bin", "/etc/hosts", "x/../a.bin", ""]) expect((await go(2, [{ ...f, path }])).gone).toEqual([]);
  const held = await go(2, files, { used: async () => ({ held: [p], mounts: [] }) });
  expect(held.kept).toEqual({ in_use: 1 });
  expect((await go(2, files, { used: async () => ({ held: [], mounts: [join(data, "scratch/t1")] }) })).kept).toEqual({ in_use: 1 });
  expect((await go(2, files, { used: async () => undefined })).kept).toEqual({ in_use: 1 }); // can't tell
  linkSync(p, join(d, "kept-elsewhere.bin"));
  expect((await go(2, files)).kept).toEqual({ linked: 1 });
  rmSync(join(d, "kept-elsewhere.bin"));
  mkdirSync(join(data, "scratch/t1/.git"));
  expect((await go(2, files)).kept).toEqual({ repository: 1 });
  rmSync(join(data, "scratch/t1/.git"), { recursive: true });
  renameSync(join(data, "scratch/t1"), join(d, "t1")), symlinkSync(join(d, "t1"), join(data, "scratch/t1"));
  expect((await go(2, files)).kept).toEqual({ linked: 1 });
  expect(existsSync(p)).toBe(true);
});

posix("bare repositories, restic stores and saved work are never listed as loose files", async () => {
  big("loose.bin");
  for (const [dir, ...names] of [["mirror.git", "HEAD", "objects/", "refs/"], ["bare", "HEAD", "objects/"], ["store", "config", "data/", "snapshots/"], ["saved-work/x", "copy.json"]] as const) {
    for (const n of names) n.endsWith("/") ? mkdirSync(join(data, "scratch/t1", dir, n), { recursive: true }) : (mkdirSync(join(data, "scratch/t1", dir), { recursive: true }), writeFileSync(join(data, "scratch/t1", dir, n), "{}"));
    big(`${dir}/pack.bin`);
  }
  expect((await seen()).map((f) => f.path)).toEqual(["loose.bin"]);
});

posix("its task goes on during the pass: everything stays", async () => {
  const p = big("a.bin");
  const files = await seen();
  await go(0, files);
  let looks = 0;
  const r = await go(2, files, { used: async () => (++looks === 2 && void (await copiesBack(data, "t1")), none) }); // the first thing a task that goes on asks for
  expect([r.gone, r.kept, existsSync(p)]).toEqual([[], { in_use: 1 }, true]);
  // Its agent is starting: in hand from that moment on.
  let up = (_: unknown) => {};
  const port = holdingScratch({ start: () => new Promise((ok) => void (up = ok)), available: async () => [] } as unknown as HarnessPort, data, "t1");
  const started = port.start({ cwd: join(data, "scratch/t1") } as never).catch(() => {});
  expect((await go(3, files)).kept).toEqual({ in_use: 1 });
  up(Promise.reject(new Error("no agent")));
  await started;
  expect((await go(4, files)).gone.length).toBe(1);
});

posix("stopped between its note and the removal: what was moved goes and is told; what never moved is forgotten", async () => {
  const p = big("a.bin");
  const note = (id: string) => ({ id, task: "t1", path: "a.bin", bytes: 51 * MB, at: new Date(T0).toISOString(), halfway: true });
  writeFileSync(join(data, "tidy-book.json"), JSON.stringify({ gone: [note("t1-x")] }));
  expect((await go(0, [])).gone).toEqual([]);
  expect(existsSync(p)).toBe(true);
  mkdirSync(join(data, "scratch/.going"));
  const s = statSync(p);
  renameSync(p, join(data, "scratch/.going/t1-y"));
  writeFileSync(join(data, "tidy-book.json"), JSON.stringify({ gone: [{ ...note("t1-y"), sig: `${s.ino}|${s.size}|${s.mtimeMs}` }] }));
  expect((await go(1, [])).gone.map((g) => [g.id, "halfway" in g])).toEqual([["t1-y", false]]);
  expect(readdirSync(join(data, "scratch/.going"))).toEqual([]);
  // Another file had just taken its place when it was stopped: that one is put back.
  writeFileSync(join(data, "scratch/.going/t1-z"), "somebody's");
  writeFileSync(join(data, "tidy-book.json"), JSON.stringify({ gone: [{ ...note("t1-z"), sig: "1|2|3" }] }));
  await go(2, []);
  expect(readFileSync(join(data, "scratch/t1/a.bin"), "utf8")).toBe("somebody's");
  // Its folder is gone meanwhile: it goes back all the same, and nobody is told it went.
  writeFileSync(join(data, "scratch/.going/t1-w"), "somebody's");
  writeFileSync(join(data, "tidy-book.json"), JSON.stringify({ gone: [{ ...note("t1-w"), path: "gone/b.bin", sig: "1|2|3" }] }));
  expect((await go(3, [])).gone).toEqual([]);
  expect(readFileSync(join(data, "scratch/t1/gone/b.bin"), "utf8")).toBe("somebody's");
});

posix("a full disk, where nothing can be written down: nothing goes", async () => {
  const p = big("a.bin");
  const files = await seen();
  mkdirSync(join(data, "tidy-book.json.tmp")); // the book can't be written
  for (const h of [0, 2, 4]) expect((await go(h, files)).gone).toEqual([]);
  expect(existsSync(p)).toBe(true);
});

test("handed over is read generously: its name with or without its ending, any folder on its way, a pattern, its task's scratch, however it is written", () => {
  const f = "out/models/Qwen-4B.Q4.gguf";
  const says = (w: string, name = f, near = false) => speaksOf({ task: "t1", name })(plain(w), near);
  for (const w of ["done: Qwen-4B.Q4.gguf is ready", "the Qwen-4B.Q4 weights", "see out/models", "in `models/`", "the models folder", "~/x/scratch/t1/out/models/", "all of out/*", "copied *.gguf over", "qwen-4b.q4.GGUF", "file:///x/Qwen%2D4B.Q4.gguf", "模型放在 models 里", "在models文件夹", "all in ~/.ducter/scratch/t1", "open scratch/t1/ and look", "scratch/T1."]) expect([w, says(w)]).toEqual([w, true]);
  for (const w of ["I tried several model sizes", "cleaned up, nothing left", "*.bin went", "**done**", "50% done", "rebuilt from scratch", "scratch/t1/notes.txt", "scratch/t2", "scratch/t10"]) expect([w, says(w)]).toEqual([w, false]);
  expect(says("everything is in my scratch", f, true)).toBe(true);
  expect(says("rebuilt from scratch", f, true)).toBe(false);
  expect(says("模型在 结果/é.bin", "结果/e\u0301.bin")).toBe(true);
  expect(says("see tmp for more", "tmp/a.bin")).toBe(false); // Ducter's own name for every task's TMPDIR
  const box = speaksOf({ task: "t1", name: "shop-db", id: "0123456789abcdef" });
  for (const w of ["docker start shop-db", "0123456789ab has your data"]) expect(box(plain(w), false)).toBe(true);
});

posix("a file copied in yesterday with its old date, or changed in any way since, isn't old", async () => {
  const p = big("holiday.mov");
  const now = Date.now() + HOUR;
  const files = (await scratchSizes(data, 0, now, [])).flatMap((s) => s.big.map((f) => ({ task: s.task, ...f })));
  expect(files[0]!.idleMs).toBeLessThan(2 * HOUR);
  expect((await tidyLeft(data, { files }, { now, used: async () => none })).kept).toEqual({ recent: 1 });
  expect(existsSync(p)).toBe(true);
});

test("long over: a week after it ended, at rest, and nothing holds it", () => {
  const c = { attention: "done" as const, updatedAt: new Date(T0 - 8 * DAY).toISOString() };
  expect(longOver(c, { busy: false }, T0)).toBe(true);
  for (const o of [{ busy: true }, { busy: false, hold: "pinned" }, { busy: false, hold: "waiting" }, { busy: false, group: true }]) expect(longOver(c, o, T0)).toBe(false);
  expect(longOver({ ...c, attention: "blocked" }, { busy: false }, T0)).toBe(false);
  expect(longOver({ ...c, updatedAt: new Date(T0 - 6 * DAY).toISOString() }, { busy: false }, T0)).toBe(false);
});

/** A docker that keeps its containers in a folder and writes down what it was asked. */
const fakeDocker = (all: Record<string, object>) => {
  const calls: string[][] = [];
  const docker = async (a: string[]) => {
    calls.push(a);
    if (a[0] === "ps") return { ok: true, out: Object.keys(all).join("\n") };
    if (a[0] === "inspect") return { ok: true, out: JSON.stringify(a.slice(4).flatMap((id) => (all[id] ? [{ Id: id, Name: `/${id}`, SizeRw: 5, ...all[id] }] : []))) };
    if (a[0] === "image") return { ok: a[2] !== "lost", out: JSON.stringify([{ Config: { Labels: a[2] === "of-one" ? { "ducter.made": "9-9" } : null } }]) };
    if (a[0] === "rm") return delete all[a[2]!], { ok: true, out: "" };
    return { ok: false, out: "" };
  };
  return { docker, calls };
};
test("containers: only this home's label, of a task long over, ended a day ago, that never starts again; named first, and never forced", async () => {
  const mark = homeMark(data);
  const box = (o: { task?: string; home?: string; st?: string; days?: number; again?: string; image?: string; made?: string }) => ({
    Image: o.image ?? "plain",
    State: { Status: o.st ?? "exited", FinishedAt: new Date(T0 - (o.days ?? 3) * DAY).toISOString() },
    Created: new Date(T0 - 3 * DAY).toISOString(),
    HostConfig: { RestartPolicy: { Name: o.again ?? "no" } },
    Config: { Labels: { ...(o.task === "" ? {} : { "ducter.task": o.task ?? "t1" }), ...(o.home === "" ? {} : { "ducter.home": o.home ?? mark }), ...(o.made === "" ? {} : { "ducter.made": o.made ?? "1-1" }) } },
  });
  const all: Record<string, object> = { good: box({}), made: box({ st: "created" }), runs: box({ st: "running" }), paused: box({ st: "paused" }), fresh: box({ days: 0.5 }), back: box({ again: "always" }), other: box({ task: "t2" }), theirs: box({ home: "abc" }), bare: box({ home: "", task: "" }), heir: box({ image: "of-one", made: "9-9" }), lost: box({ image: "lost" }), unmade: box({ made: "" }), again: box({ image: "of-one", made: "2-2", st: "running" }) };
  const f = fakeDocker(all);
  let at = T0;
  const ask = (boxes?: string[]) => tidyLeft(data, { files: [], ended: ["t1"], ...(boxes ? { boxes } : {}) }, { now: at, docker: f.docker });
  const first = await ask();
  expect([first.boxes.map((b) => b.id), first.gone]).toEqual([["good", "made"], []]);
  // DUCTER_TIDY_COPIES=plan: named again, whatever it is asked.
  const plan = await tidyLeft(data, { files: [], ended: ["t1"], boxes: Object.keys(all), plan: true }, { now: T0, docker: f.docker });
  expect([plan.boxes.map((b) => b.id), plan.gone, f.calls.filter((c) => c[0] === "rm")]).toEqual([["good", "made"], [], []]);
  expect((await ask([...Object.keys(all)])).gone).toEqual([]); // written down this moment
  at += 7 * HOUR;
  const r = await ask([...Object.keys(all)]); // even a home that asks for all of them
  expect(r.gone.map((g) => [g.path, g.container])).toEqual([["good", true], ["made", true]]);
  expect(Object.keys(all)).toEqual(["runs", "paused", "fresh", "back", "other", "theirs", "bare", "heir", "lost", "unmade", "again"]);
  expect(f.calls.filter((c) => c[0] === "rm")).toEqual([["rm", "-v", "good"], ["rm", "-v", "made"]]);
  expect(f.calls.flat()).not.toContain("prune");
});

posix("a task's docker marks what it makes and passes everything else as it was", () => {
  const real = join(d, "bin");
  mkdirSync(real);
  writeFileSync(join(real, "docker"), '#!/bin/sh\nfor a; do printf "[%s]" "$a"; done\nexit 3\n', { mode: 0o755 });
  const env = dockerMark(data, "t1", `${real}:/usr/bin:/bin`, "linux");
  const run = (...a: string[]) => {
    const r = Bun.spawnSync([join(data, "docker-mark/docker"), ...a], { env });
    return [r.stdout.toString().replace(/made=\d+-\d+/, "made=N"), r.exitCode];
  };
  const L = `[--label][ducter.task=t1][--label][ducter.home=${homeMark(data)}][--label][ducter.made=N]`;
  expect(run("run", "-it", "--name", "a b", "img", "run", "")).toEqual([`[run]${L}[-it][--name][a b][img][run][]`, 3]);
  expect(run("container", "create", "img")[0]).toBe(`[container][create]${L}[img]`);
  expect(run("--context", "run", "-D", "create", "x")[0]).toBe(`[--context][run][-D][create]${L}[x]`);
  for (const a of [["ps", "-a"], ["compose", "run", "web"], ["network", "create", "n"], ["volume", "create"], ["container", "ls"], ["exec", "c", "run"], []]) expect(run(...a)[0]).toBe(a.map((x) => `[${x}]`).join(""));
  // Its end and its input are docker's own.
  writeFileSync(join(real, "docker"), '#!/bin/sh\ncase "$1" in sig) kill -TERM $$;; cat) exec cat;; esac\n', { mode: 0o755 });
  const shim = join(data, "docker-mark/docker");
  expect([Bun.spawnSync([shim, "sig"], { env }).signalCode as string, Bun.spawnSync([shim, "cat"], { env, stdin: new Blob(["in"]) }).stdout.toString()]).toEqual(["SIGTERM", "in"]);
  expect(dockerMark(data, "t1", "/nonexistent", "linux")).toEqual({}); // no docker: a task that looks for it is told the truth
  expect(dockerMark(data, undefined, real, "linux")).toEqual({});
});
