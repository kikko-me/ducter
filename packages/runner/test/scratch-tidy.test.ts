// D1000: past a task's horizon, only what a build or install makes again leaves its scratch.
import { expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { taskTmp } from "../src/oar.ts";
import { startProblem } from "../src/places.ts";
import { tidyScratch } from "../src/scratch-tidy.ts";

/** The fixtures were just written: a build is over an hour later (D1107). */
const LATER = () => Date.now() + 2 * 3600_000;

test("Cargo's target and node_modules go; sources, an untagged target, git data and links stay; once only", async () => {
  const data = mkdtempSync(join(tmpdir(), "ducter-scratch-"));
  const t = join(data, "scratch", "dvi3a8f4");
  const mk = (p: string, file = "x") => (mkdirSync(join(t, p), { recursive: true }), writeFileSync(join(t, p, file), "1234"));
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
  const mk = (p: string, file = "x") => (mkdirSync(join(t, p), { recursive: true }), writeFileSync(join(t, p, file), "1234"));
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

test("D1273: looking after many folders and a big build leaves the thread free; one left half gone goes the next time", async () => {
  const data = mkdtempSync(join(tmpdir(), "ducter-scratch-"));
  const put = (path: string, text: string) => (mkdirSync(dirname(join(data, path)), { recursive: true }), writeFileSync(join(data, path), text));
  for (let i = 0; i < 300; i++) put(`scratch/done${i}/.ducter-tidied`, "2026-12-20T00:00:00.000Z 4");
  for (let i = 0; i < 1500; i++) put(`scratch/big/repo/node_modules/m${i % 50}/f${i}.js`, "x".repeat(200));
  put("scratch/big/repo/.ducter-going-target/a", "x"); // Ducter stopped while it removed this
  put("scratch/big/repo/src/a.ts", "x");
  let turns = 0;
  let going = true;
  const tick = () => going && (turns++, setImmediate(tick));
  tick();
  for (let i = 0; i < 300; i++) await tidyScratch(data, `done${i}`);
  expect(turns).toBeGreaterThan(300);
  const r = await tidyScratch(data, "big", undefined, LATER());
  going = false;
  expect(r.removed.sort()).toEqual(["repo/.ducter-going-target", "repo/node_modules"]);
  expect(turns).toBeGreaterThan(1500);
  expect(existsSync(join(data, "scratch/big/repo/src/a.ts"))).toBe(true);
  expect(readdirSync(join(data, "scratch/big/repo"))).toEqual(["src"]);
  rmSync(data, { recursive: true, force: true });
});
