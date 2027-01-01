// D1000: past a task's horizon, only what a build or install makes again leaves its scratch.
import { expect, test } from "bun:test";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { taskTmp } from "../src/oar.ts";
import { startProblem } from "../src/places.ts";
import { createSessionHost } from "../src/session-host.ts";
import { holdingScratch, takeScratch, tidyScratch } from "../src/scratch-tidy.ts";

/** What an install leaves in its node_modules: one without it is somebody's own (D1304). */
const installed = (dir: string) => {
  const at = /^.*\/node_modules(?=\/|$)/.exec(dir)?.[0];
  if (at && !existsSync(join(at, ".package-lock.json"))) writeFileSync(join(at, ".package-lock.json"), "{}");
};
/** The fixtures were just written: a build is over an hour later (D1107). */
const LATER = () => Date.now() + 2 * 3600_000;

test("Cargo's target and node_modules go; sources, an untagged target, git data and links stay; once only", async () => {
  const data = mkdtempSync(join(tmpdir(), "ducter-scratch-"));
  const t = join(data, "scratch", "dvi3a8f4");
  const mk = (p: string, file = "x") => (mkdirSync(join(t, p), { recursive: true }), writeFileSync(join(t, p, file), "1234"), installed(join(t, p)));
  mk("mem/nmem-rs/target/debug");
  writeFileSync(join(t, "mem/nmem-rs/target/CACHEDIR.TAG"), "Signature: 8a477f597d28d172789f06886806bc55");
  mk("mem/nowledge-graph/node_modules/react");
  mk("mem/nowledge-graph/packages/a/node_modules/b");
  mk("notes/target"); // a folder the task named target: no Cargo tag, stays
  mk("mem/nmem-rs/src", "lib.rs");
  mk("mem/.git/objects");
  const outside = join(data, "elsewhere");
  mkdirSync(join(outside, "node_modules"), { recursive: true });
  symlinkSync(outside, join(t, "link"));
  const r = await tidyScratch(data, "dvi3a8f4", undefined, LATER());
  expect(r.removed.sort()).toEqual(["mem/nmem-rs/target", "mem/nowledge-graph/node_modules", "mem/nowledge-graph/packages/a/node_modules"]);
  expect(r.bytes).toBeGreaterThan(0);
  expect(existsSync(join(t, "notes/target/x"))).toBe(true);
  expect(existsSync(join(t, "mem/nmem-rs/src/lib.rs"))).toBe(true);
  expect(existsSync(join(t, "mem/.git/objects"))).toBe(true);
  expect(existsSync(join(outside, "node_modules"))).toBe(true);
  mk("mem/nowledge-graph/node_modules/again");
  expect((await tidyScratch(data, "dvi3a8f4", undefined, LATER())).removed).toEqual([]); // tidied once: the marker
  expect((await tidyScratch(data, "../etc", undefined, LATER())).removed).toEqual([]);
  rmSync(data, { recursive: true, force: true });
});

test("D1078: Bazel's output base and disk cache go, read-only trees too; a task that built again is looked at again", async () => {
  const data = mkdtempSync(join(tmpdir(), "ducter-scratch-"));
  const t = join(data, "scratch", "p6cx87um");
  const mk = (p: string, file = "x") => (mkdirSync(join(t, p), { recursive: true }), writeFileSync(join(t, p, file), "1234"), installed(join(t, p)));
  mk("bazel-work/execroot/_main");
  writeFileSync(join(t, "bazel-work/DO_NOT_BUILD_HERE"), "/src");
  mk("mem/.cache/bazel-disk/cas/ab");
  mk("mem/.cache/bazel-disk/ac/cd");
  mk("mem/bazel-notes"); // a folder the task named bazel-*: no output base, stays
  chmodSync(join(t, "bazel-work/execroot/_main"), 0o555);
  const r = await tidyScratch(data, "p6cx87um", "2026-12-18T00:00:00.000Z", LATER());
  expect(r.removed.sort()).toEqual(["bazel-work", "mem/.cache/bazel-disk"]);
  expect(existsSync(join(t, "mem/bazel-notes/x"))).toBe(true);
  mk("rs/target/debug");
  writeFileSync(join(t, "rs/target/CACHEDIR.TAG"), "Signature: 8a477f597d28d172789f06886806bc55");
  expect((await tidyScratch(data, "p6cx87um", "2026-12-18T00:00:00.000Z", LATER())).removed).toEqual([]); // nothing new since
  expect((await tidyScratch(data, "p6cx87um", "2999-01-01T00:00:00.000Z", LATER())).removed).toEqual(["rs/target"]); // it changed after: again
  rmSync(data, { recursive: true, force: true });
});

test("D1104: a tagged build folder goes whatever its name; a scratch tidied under the older rules is looked at once more", async () => {
  const data = mkdtempSync(join(tmpdir(), "ducter-scratch-"));
  const t = join(data, "scratch", "35f7xsa4");
  const mk = (p: string, tag?: string) => (mkdirSync(join(t, p), { recursive: true }), writeFileSync(join(t, p, "x"), "1234"), tag && writeFileSync(join(t, p, "CACHEDIR.TAG"), tag));
  mk("rc3target", "Signature: 8a477f597d28d172789f06886806bc55\n# created by cargo");
  mk("notes", "a file somebody named so");
  writeFileSync(join(t, ".ducter-tidied"), "2026-12-21T00:00:00.000Z");
  expect((await tidyScratch(data, "35f7xsa4", undefined, LATER())).removed).toEqual(["rc3target"]);
  expect(existsSync(join(t, "notes/x"))).toBe(true);
  mk("rc4target", "Signature: 8a477f597d28d172789f06886806bc55");
  expect((await tidyScratch(data, "35f7xsa4", undefined, LATER())).removed).toEqual([]);
  rmSync(data, { recursive: true, force: true });
});

test("D1107: a build still being written stays and is looked at again; Next.js's .next goes, a folder of that name with nothing of its stays", async () => {
  const data = mkdtempSync(join(tmpdir(), "ducter-scratch-"));
  const t = join(data, "scratch", "rszirbi5");
  const mk = (p: string, file: string, text = "1234") => (mkdirSync(join(t, p), { recursive: true }), writeFileSync(join(t, p, file), text));
  mk("rs/target", "CACHEDIR.TAG", "Signature: 8a477f597d28d172789f06886806bc55");
  mk("site/.next", "build-manifest.json", "{}");
  mk("notes/.next", "steps.md");
  expect(await tidyScratch(data, "rszirbi5")).toEqual({ removed: [], bytes: 0, live: 2 });
  expect((await tidyScratch(data, "rszirbi5", undefined, LATER())).removed.sort()).toEqual(["rs/target", "site/.next"]);
  expect(existsSync(join(t, "notes/.next/steps.md"))).toBe(true);
  rmSync(data, { recursive: true, force: true });
});

test("D1111: a build folder's own age decides, down where Cargo writes; Bazel's downloads go; a task's temporary files are in its scratch", async () => {
  const data = mkdtempSync(join(tmpdir(), "ducter-scratch-"));
  const t = join(data, "scratch", "rszirbi5");
  const out = join(t, "rs/target/debug/build/nmem/ab12/out");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(t, "rs/target/CACHEDIR.TAG"), "Signature: 8a477f597d28d172789f06886806bc55");
  mkdirSync(join(t, "repos/content_addressable/sha256/ff"), { recursive: true });
  const old = new Date(Date.now() - 30 * 3600_000);
  const age = (p: string) => utimesSync(p, old, old);
  for (const p of [out, "rs/target/debug/build/nmem/ab12", "rs/target/debug/build/nmem", "rs/target/debug/build", "rs/target/debug", "rs/target", "repos/content_addressable/sha256/ff", "repos/content_addressable/sha256", "repos/content_addressable", "repos"].map((p) => (p === out ? p : join(t, p)))) age(p);
  utimesSync(out, new Date(), new Date()); // one crate built again just now, five folders down
  expect(await tidyScratch(data, "rszirbi5", undefined, undefined, 24 * 3600_000)).toMatchObject({ removed: ["repos"], live: 1 });
  age(out);
  expect(await tidyScratch(data, "rszirbi5", undefined, undefined, 48 * 3600_000)).toMatchObject({ removed: [], live: 1 });
  expect((await tidyScratch(data, "rszirbi5", undefined, undefined, 24 * 3600_000)).removed).toEqual(["rs/target"]);
  expect(taskTmp(data, "rszirbi5", "linux")).toEqual({ TMPDIR: join(t, "tmp") });
  expect(existsSync(join(t, "tmp"))).toBe(true);
  expect(taskTmp(data, "../x", "linux")).toEqual({});
  expect(taskTmp(data, "rszirbi5", "win32")).toEqual({});
  expect(startProblem("app-server exited: exit code 1; signal none\nstderr (tail):\nWARNING: No space left on device (os error 28)").why).toBe("full");
  expect(startProblem("the disk is full on haswell: 0.4 GB free").why).toBe("full");
  rmSync(data, { recursive: true, force: true });
});

const folder = () => {
  const data = mkdtempSync(join(tmpdir(), "ducter-scratch-"));
  const put = (path: string, text = "x") => (mkdirSync(dirname(join(data, path)), { recursive: true }), writeFileSync(join(data, path), text), installed(dirname(join(data, path))));
  return { data, put, end: () => rmSync(data, { recursive: true, force: true }) };
};

test("D1273: looking after many folders and a big build leaves the thread free; one left half gone goes the next time", async () => {
  const { data, put, end } = folder();
  for (let i = 0; i < 20; i++) put(`scratch/done${i}/.ducter-tidied`, "2026-12-20T00:00:00.000Z 4");
  for (let i = 0; i < 60; i++) put(`scratch/big/repo/node_modules/m${i % 5}/f${i}.js`);
  put("scratch/.going/big-1/a"); // Ducter stopped while it removed this
  put("scratch/.going/bigger-1/a"); // another task's
  put("scratch/big/repo/src/a.ts");
  // A walk that holds the thread lets none through. How many there are is the computer's: a quick disk answers several reads at once (12 seen in CI).
  let turns = 0;
  let going = true;
  const tick = () => going && (turns++, setImmediate(tick));
  tick();
  for (let i = 0; i < 20; i++) await tidyScratch(data, `done${i}`);
  expect(turns).toBeGreaterThan(5);
  const before = turns;
  const r = await tidyScratch(data, "big", undefined, LATER());
  going = false;
  expect(r.removed.sort()).toEqual([".going/big-1", "repo/node_modules"]);
  expect(turns - before).toBeGreaterThan(5);
  expect(readdirSync(join(data, "scratch/big/repo"))).toEqual(["src"]);
  expect(readdirSync(join(data, "scratch/.going"))).toEqual(["bigger-1"]);
  end();
});

test("D1273: a task that goes on ends the walk: what it finds then stays, git never sees a folder of ours, and the scratch is looked at again", async () => {
  const { data, put, end } = folder();
  const M = ["a", "b", "c", "d"];
  for (const m of M) for (let i = 0; i < 40; i++) put(`scratch/t1/${m}/node_modules/m${i % 4}/f${i}.js`);
  for (const m of M) Bun.spawnSync(["git", "init", "-q", join(data, "scratch/t1", m)]), put(`scratch/t1/${m}/.gitignore`, "node_modules\n");
  const up = () => M.filter((m) => existsSync(join(data, "scratch/t1", m, "node_modules")));
  let busy = false;
  const spoken: string[][] = [];
  const port = holdingScratch({ start: async () => ({ busy: () => busy, send: async () => void (spoken.push(up()), (busy = true)), close: async () => {} }), available: async () => [] } as never, data);
  const session = await port.start({ tmpFor: "t1" } as never);
  const walk = tidyScratch(data, "t1", undefined, LATER());
  while (up().length === 4) await new Promise((r) => setImmediate(r));
  await session.send("go on");
  const r = await walk;
  expect(spoken).toHaveLength(1);
  expect(up()).toEqual(spoken[0]!);
  expect(up().length).toBeGreaterThan(0);
  expect(r.live).toBeGreaterThan(0);
  for (const m of M) expect(Bun.spawnSync(["git", "-C", join(data, "scratch/t1", m), "status", "--porcelain"]).stdout.toString()).toBe("?? .gitignore\n");
  expect(existsSync(join(data, "scratch/t1/.ducter-tidied"))).toBe(false);
  // In its turn nothing is walked; once it rests, the others go.
  expect((await tidyScratch(data, "t1", undefined, LATER())).removed).toEqual([]);
  busy = false;
  expect((await tidyScratch(data, "t1", undefined, LATER())).live).toBeUndefined();
  expect(up()).toEqual([]);
  expect(takeScratch(data, "t1")).toBeUndefined();
  end();
});

test("D1273: words wait for the one move under way, never for the removing; with nothing under way they go at once", async () => {
  const { data, put, end } = folder();
  for (let i = 0; i < 3000; i++) put(`scratch/t1/a/node_modules/m${i % 60}/f${i}.js`);
  const heard: boolean[] = [];
  let over = false;
  const port = holdingScratch({ start: async () => ({ busy: () => false, send: async () => void heard.push(over), close: async () => {} }), available: async () => [] } as never, data, "t1");
  const s = await port.start({} as never);
  void s.send("1");
  expect(heard).toEqual([false]); // in the same breath
  const walk = tidyScratch(data, "t1", undefined, LATER()).then((r) => ((over = true), r));
  while (existsSync(join(data, "scratch/t1/a/node_modules"))) await new Promise((r) => setImmediate(r));
  await s.send("2");
  expect(heard).toEqual([false, false]); // three thousand files are still going
  await walk;
  expect(readdirSync(join(data, "scratch/.going"))).toEqual([]);
  end();
});

test("D1273: two sweeps at once: one goes through it, the other finds it done", async () => {
  const { data, put, end } = folder();
  for (const m of ["a", "b"]) for (let i = 0; i < 40; i++) put(`scratch/t1/${m}/node_modules/f${i}.js`);
  const [a, b] = await Promise.all([tidyScratch(data, "t1", undefined, LATER()), tidyScratch(data, "t1", undefined, LATER())]);
  expect(a.removed.sort()).toEqual(["a/node_modules", "b/node_modules"]);
  expect(b).toEqual({ removed: [], bytes: 0 });
  end();
});

test("D1273: a start ends the second of two sweeps too, whose first let the scratch go", async () => {
  const { data, put, end } = folder();
  const dirs = ["a", "b", "c", "d", "e", "f"];
  const at = new Date(Date.now() - 2 * 3600_000);
  for (const d of dirs) {
    for (let i = 0; i < 40; i++) put(`scratch/t1/${d}/node_modules/m${i % 4}/f${i}.js`);
    for (const m of ["m0", "m1", "m2", "m3", "."]) utimesSync(join(data, "scratch/t1", d, "node_modules", m), at, at);
  }
  const up = () => dirs.filter((d) => existsSync(join(data, "scratch/t1", d, "node_modules")));
  const port = holdingScratch({ start: async () => ({ busy: () => false, send: async () => {}, close: async () => {} }), available: async () => [] } as never, data, "t1");
  const hourly = tidyScratch(data, "t1", undefined, undefined, 6 * 3600_000); // two hours old: they stay, and nothing is marked
  const lowDisk = tidyScratch(data, "t1", undefined, undefined, 3600_000);
  await hourly;
  while (up().length === dirs.length) await new Promise((r) => setImmediate(r));
  await port.start({} as never);
  const found = up();
  await lowDisk;
  expect(found.length).toBeGreaterThan(0);
  expect(up()).toEqual(found);
  end();
});

test("D1273: on a worker, words end the walk; a session that ended by itself in a turn doesn't keep the scratch", async () => {
  const { data, put, end } = folder();
  const dirs = ["a", "b", "c", "d"];
  for (const d of dirs) for (let i = 0; i < 40; i++) put(`scratch/t1/${d}/node_modules/f${i}.js`);
  const up = () => dirs.filter((d) => existsSync(join(data, "scratch/t1", d, "node_modules")));
  let exit = () => {};
  const exited = new Promise<void>((r) => (exit = r));
  let busy = false;
  let found: string[] = [];
  const session = { id: "s", canSteer: true, busy: () => busy, send: async () => void ((found = up()), (busy = true)), interrupt: async () => {}, close: async () => {}, async *events() { await exited; } };
  const out: { t?: string }[] = [];
  const host = createSessionHost({ harness: holdingScratch({ start: async () => session, available: async () => [] } as never, data), send: (x: never) => out.push(x), mainBase: "http://127.0.0.1:1", deviceToken: "zz" } as never);
  const ops = host.ops as unknown as Record<"start" | "send", (a: object) => Promise<unknown>>;
  await ops.start({ key: "k", spec: { harness: "claude-code", cwd: data, tmpFor: "t1", mcp: [] } });
  const walk = tidyScratch(data, "t1", undefined, LATER());
  while (up().length === dirs.length) await new Promise((r) => setImmediate(r));
  await ops.send({ key: "k", text: "go" });
  await walk;
  expect(found.length).toBeGreaterThan(0);
  expect(up()).toEqual(found);
  exit();
  while (!out.some((x) => x.t === "end")) await Bun.sleep(5);
  await tidyScratch(data, "t1", undefined, LATER());
  expect(up()).toEqual([]);
  end();
});

test("D1273: a folder that can't be moved stays whole, and one that can't be removed is tried again: neither is marked tidied", async () => {
  if (process.getuid?.() === 0) return; // root may do both
  const { data, put, end } = folder();
  put("scratch/t1/a/node_modules/x.js");
  put("scratch/.going", "a file in the way");
  expect(await tidyScratch(data, "t1", undefined, LATER())).toEqual({ removed: [], bytes: 0, live: 1 });
  expect(existsSync(join(data, "scratch/t1/a/node_modules/x.js"))).toBe(true);
  expect(existsSync(join(data, "scratch/t1/.ducter-tidied"))).toBe(false);
  rmSync(join(data, "scratch/.going"));
  // Read-only all the way, its parent too: moved and removed, and the parent is as it was.
  chmodSync(join(data, "scratch/t1/a/node_modules"), 0o555);
  chmodSync(join(data, "scratch/t1/a"), 0o555);
  expect((await tidyScratch(data, "t1", undefined, LATER())).removed).toEqual(["a/node_modules"]);
  expect(lstatSync(join(data, "scratch/t1/a")).mode & 0o777).toBe(0o555);
  chmodSync(join(data, "scratch/t1/a"), 0o755);
  if (process.platform === "darwin") {
    put("scratch/t2/a/node_modules/x.js");
    Bun.spawnSync(["chflags", "uchg", join(data, "scratch/t2/a/node_modules/x.js")]);
    expect(await tidyScratch(data, "t2", undefined, LATER())).toMatchObject({ removed: ["a/node_modules"], live: 1 });
    expect(readdirSync(join(data, "scratch/t2"))).toEqual(["a"]); // no marker
    expect((await tidyScratch(data, "t2", undefined, LATER())).live).toBe(1);
    Bun.spawnSync(["chflags", "-R", "nouchg", join(data, "scratch")]);
    expect((await tidyScratch(data, "t2", undefined, LATER())).live).toBeUndefined();
    expect(readdirSync(join(data, "scratch/.going"))).toEqual([]);
  }
  end();
});
