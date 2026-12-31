// D1285: what was seen of a task's change, over a real repo: what changed since, what is new, what was never read, what
// is as it was, across visits, devices and a restart.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import type { WbAnswer, WbRequest } from "@ducter/protocol/src/workbench.ts";
import { wbOp } from "../../runner/src/workbench.ts";
import { createSeen, SEEN_DIR } from "../src/seen.ts";
import { createWbFrames } from "../src/workbench.ts";

let dir: string, root: string, now: number, closed: boolean, away: boolean, older: boolean, cut: boolean;
let frames: ReturnType<typeof createWbFrames>;
const put = (p: string, text: string) => (mkdirSync(join(root, p, ".."), { recursive: true }), writeFileSync(join(root, p), text));
const git = (...a: string[]) => Bun.spawnSync(["git", "-C", root, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
const start = () => {
  const place = { kind: "repo", repoPath: root, worktree: root, branch: "ducter/t", baseBranch: "main" } as Place;
  const work = async (taskId: string, req: WbRequest) => {
    // A computer with an older Ducter knows nothing of versions, nor of the text they saw.
    const r = older && req.op === "diff" ? { op: "diff" as const, path: req.path } : req;
    const a = await wbOp({ taskId, cwd: root, place, dataDir: join(dir, "data") }, r);
    if (a.op !== "changes") return a;
    if (older) return { ...a, files: a.files.map(({ version: _, ...f }) => f) };
    return cut ? { ...a, files: a.files.slice(0, 1), more: a.files.length - 1 } : a;
  };
  const runner = { workbench: (taskId: string, req: WbRequest) => (away ? Promise.reject(Object.assign(new Error("offline"), { code: "offline" })) : work(taskId, req)) };
  frames = createWbFrames({ log: { read: () => [] } as never, runner: () => runner as never, exclude: () => [], seen: createSeen({ dataDir: join(dir, "data"), clock: { now: () => now }, closed: () => closed }) });
};
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-seen-")));
  root = join(dir, "app");
  now = Date.parse("2027-01-01T20:58:00Z");
  closed = away = older = cut = false;
  Bun.spawnSync(["git", "init", "-q", "-b", "main", root]);
  for (const p of ["a.ts", "b.ts", "c.ts", "d.ts"]) put(p, "one\ntwo\nthree\n");
  git("add", "."), git("commit", "-qm", "init"), git("switch", "-qc", "ducter/t");
  start();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const ask = async <K extends WbAnswer["op"]>(req: WbRequest & { op: K }) => {
  const r = await frames.handle("t1", req);
  if (!r.ok) throw new Error(r.error);
  return r.answer as Extract<WbAnswer, { op: K }>;
};
const look = async (visit: string) => (await ask({ op: "changes", visit })).look;
const see = async (visit: string, ...paths: string[]) => {
  const c = await ask({ op: "changes", visit });
  return (await ask({ op: "seen", visit, files: paths.map((path) => ({ path, version: c.files.find((f) => f.path === path)!.version! })) })).kept;
};

test("the first visit has nothing to be since; the next says what changed, what is new and what was never read", async () => {
  put("a.ts", "one\nTWO\nthree\n"), put("b.ts", "one\ntwo\nTHREE\n"), put("c.ts", "one\n"), put("d.ts", "ONE\ntwo\nthree\n");
  expect(await look("v1")).toBeUndefined();
  expect(await see("v1", "a.ts", "b.ts", "d.ts")).toEqual(["a.ts", "b.ts", "d.ts"]);
  expect(await look("v1")).toBeUndefined(); // the same visit: reading never takes a file off the page
  now += 3_600_000;
  put("a.ts", "one\nTWO\nthree\nfour\n"), put("e.ts", "new\n"), put("d.ts", "one\ntwo\nthree\n");
  expect(await look("v2")).toEqual({ at: "2027-01-01T20:58:00.000Z", changed: ["a.ts"], fresh: ["e.ts"], unseen: ["c.ts"], gone: ["d.ts"] });
  // Its lines, against what they saw and not against main.
  const d = await ask({ op: "diff", path: "a.ts", since: "v2" });
  expect(d.since).toBe(true);
  expect(d.patch).toContain("--- a/a.ts\n+++ b/a.ts\n");
  expect(d.patch.split("\n").filter((l) => /^[+-][^+-]/.test(l))).toEqual(["+four"]);
  // Never seen: whole, against main.
  const c = await ask({ op: "diff", path: "c.ts", since: "v2" });
  expect(c.since).toBeUndefined();
  expect(c.patch).toContain("-two");
});

test("reading it again keeps the page as it was until they go; a restart keeps the look", async () => {
  put("a.ts", "one\nTWO\n"), await see("v1", "a.ts");
  put("a.ts", "one\nTWO\nfour\n");
  await see("v2", "a.ts");
  expect((await look("v2"))!.changed).toEqual(["a.ts"]);
  expect((await ask({ op: "diff", path: "a.ts", since: "v2" })).patch).toContain("+four");
  start();
  expect((await look("v2"))!.changed).toEqual(["a.ts"]);
  expect(await look("v3")).toMatchObject({ changed: [], fresh: [], unseen: [], gone: [] });
  // Only the texts the two looks hold are kept.
  expect(readdirSync(join(dir, "data", SEEN_DIR, "t1")).filter((n) => n.endsWith(".gz"))).toHaveLength(2);
  expect(statSync(join(dir, "data", SEEN_DIR, "t1", "look.json")).mode & 0o777).toBe(0o600);
});

test("what moved on while they read it, or whose computer is away, is not seen", async () => {
  put("a.ts", "one\n");
  const v = (await ask({ op: "changes", visit: "v1" })).files[0]!.version!;
  put("a.ts", "two\n");
  expect((await ask({ op: "seen", visit: "v1", files: [{ path: "a.ts", version: v }] })).kept).toEqual([]);
  away = true;
  expect((await ask({ op: "seen", visit: "v1", files: [{ path: "a.ts", version: v }] })).kept).toEqual([]);
  away = false;
  expect(await look("v2")).toBeUndefined();
});

test("a deleted file, one that is no text, and a file deleted since", async () => {
  unlinkSync(join(root, "a.ts")), writeFileSync(join(root, "p.bin"), Buffer.from([0, 1, 2])), put("b.ts", "one\n");
  expect(await see("v1", "a.ts", "p.bin", "b.ts")).toEqual(["a.ts", "p.bin", "b.ts"]);
  expect(await look("v2")).toMatchObject({ changed: [], unseen: [] });
  writeFileSync(join(root, "p.bin"), Buffer.from([0, 1, 3])), unlinkSync(join(root, "b.ts"));
  expect((await look("v2"))!.changed.sort()).toEqual(["b.ts", "p.bin"]);
  expect((await ask({ op: "diff", path: "p.bin", since: "v2" })).since).toBeUndefined(); // no text was kept
  expect((await ask({ op: "diff", path: "b.ts", since: "v2" })).patch).toContain("-one");
});

test("a strange path or version writes nothing outside its folder", async () => {
  put("a.ts", "one\n");
  await ask({ op: "changes", visit: "v1" });
  const files = [{ path: "a.ts", version: "../../x" }, { path: "../../etc/passwd", version: "abc" }, { path: "__proto__", version: "abc" }, null as never];
  expect((await ask({ op: "seen", visit: "v1", files })).kept).toEqual([]);
  expect((await frames.handle("../x", { op: "seen", visit: "v1", files: [{ path: "a.ts", version: "abc" }] }))).toEqual({ ok: true, answer: { op: "seen", kept: [] } });
  expect(existsSync(join(dir, "x"))).toBe(false);
});

test("a closed task's look goes a day later, one left alone after a month", async () => {
  put("a.ts", "one\n"), await see("v1", "a.ts");
  const at = join(dir, "data", SEEN_DIR, "t1", "look.json"), age = (days: number) => utimesSync(at, new Date(now), new Date(now - days * 86_400_000));
  const sweep = async () => (start(), await frames.handle("t2", { op: "seen", visit: "v", files: [{ path: "a.ts", version: (await ask({ op: "changes" })).files[0]!.version! }] }), existsSync(at));
  age(20), expect(await sweep()).toBe(true);
  closed = true, age(0.5), expect(await sweep()).toBe(true);
  age(2), expect(await sweep()).toBe(false);
});

test("a computer with an older Ducter: they looked before, and nothing is claimed about the change now", async () => {
  put("a.ts", "one\nTWO\nthree\n"), put("b.ts", "one\n");
  await see("v1", "a.ts", "b.ts");
  now += 3_600_000;
  put("a.ts", "one\nTWO\nthree\nfour\n"), put("b.ts", "one\ntwo\nthree\n"); // one moved on, one is back
  older = true;
  const c = await ask({ op: "changes", visit: "v2" });
  expect(c.look).toBeUndefined();
  expect(c.files.map((f) => f.path)).toEqual(["a.ts"]);
  const d = await ask({ op: "diff", path: "a.ts", since: "v2" });
  expect(d.since).toBeUndefined();
  expect(d.patch).toContain("+TWO"); // the whole change
  older = false; // updated: the look from before is still there
  expect(await look("v3")).toMatchObject({ changed: ["a.ts"], gone: ["b.ts"] });
});

test("a list cut short: a file past its end is not said to be back as it was", async () => {
  put("a.ts", "one\nTWO\nthree\n"), put("b.ts", "one\n");
  await see("v1", "a.ts", "b.ts");
  now += 3_600_000;
  cut = true;
  expect((await look("v2"))?.gone).toEqual([]);
});
