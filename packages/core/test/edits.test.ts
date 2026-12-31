// D1285: what the person wrote in a task's change themselves: kept, found again where it went, said when the task
// writes over it, and nothing called saved while its computer is away.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import type { WbAnswer, WbRequest } from "@ducter/protocol/src/workbench.ts";
import { wbOp } from "../../runner/src/workbench.ts";
import { createEdits, EDITS_DIR } from "../src/edits.ts";
import { createWbFrames } from "../src/workbench.ts";

let dir: string, root: string, now: number, closed: boolean, away: boolean, older: boolean, pr: boolean, saidAt: string | undefined;
let frames: ReturnType<typeof createWbFrames>, edits: ReturnType<typeof createEdits>;
/** The answer is lost on its way back, once. */
let lost: boolean;
/** The files the Log says they edited. */
let named: string[];
const file = (t?: string, p = "a.ts") => (t === undefined ? readFileSync(join(root, p), "utf8") : (writeFileSync(join(root, p), t), t));
const git = (...a: string[]) => Bun.spawnSync(["git", "-C", root, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
const start = () => {
  const place = { kind: "repo", repoPath: root, worktree: root, branch: "ducter/t", baseBranch: "main" } as Place;
  const runner = {
    workbench: async (taskId: string, req: WbRequest) => {
      if (away) throw Object.assign(new Error("offline"), { code: "offline", sent: false });
      if (older && (req.op === "edit" || req.op === "edit_look")) throw Object.assign(new Error("unsupported"), { code: "unsupported", sent: false });
      const a = await wbOp({ taskId, cwd: root, place, dataDir: join(dir, "data") }, req);
      if (lost && req.op === "edit") throw ((lost = false), Object.assign(new Error("offline"), { code: "offline" }));
      return older && a.op === "changes" ? { ...a, editable: undefined } : a;
    },
  };
  frames = createWbFrames({ log: { read: () => [] } as never, runner: () => runner as never, exclude: () => [], edits: (edits = createEdits({ dataDir: join(dir, "data"), clock: { now: () => now }, closed: () => closed, named: () => named })), standing: () => ({ pr, repo: true, saidAt: () => saidAt }) });
};
const TEN = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n";
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-edits-")));
  root = join(dir, "app");
  now = Date.parse("2027-01-01T20:58:00Z");
  closed = away = older = pr = lost = false;
  named = [];
  saidAt = undefined;
  Bun.spawnSync(["git", "init", "-q", "-b", "main", root]);
  file(TEN), file("words\n", "notes.md");
  git("add", "."), git("commit", "-qm", "init"), git("switch", "-qc", "ducter/t");
  start();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const ask = async <K extends WbAnswer["op"]>(req: WbRequest & { op: K }) => {
  const r = await frames.handle("t1", req);
  if (!r.ok) throw new Error(r.error);
  return r.answer as Extract<WbAnswer, { op: K }>;
};
const edit = (id: string, from: number, to: number, text: string | null, more: object = {}, path = "a.ts") => ask({ op: "edit", path, was: file(undefined, path), from, to, text, id, ...more });
const changes = () => ask({ op: "changes" });

test("their line is found again wherever the task's work moves it, after a restart too", async () => {
  await edit("e1", 5, 5, "five");
  file(`0\n${file()}`);
  start();
  expect((await changes()).edits).toMatchObject([{ id: "e1", path: "a.ts", from: 6, to: 6, text: "five", before: "5" }]);
  // Another of theirs higher up in the same file.
  await edit("e2", 1, 1, "zero\nand more");
  expect((await changes()).edits).toMatchObject([{ id: "e1", from: 7 }, { id: "e2", from: 1, to: 2 }]);
});

test("the task writes over it: said with both, until they let it go or put theirs back", async () => {
  await edit("e1", 5, 5, "five");
  file(file().replace("five", "FIVE!"));
  const [e] = (await changes()).edits!;
  expect(e).toMatchObject({ text: "five", now: "FIVE!", from: 5, to: 5 });
  await ask({ op: "edit_done", id: "e1" });
  expect((await changes()).edits).toBeUndefined();
  await edit("e2", 7, 7, "seven");
  file(file().replace("seven", "7th"));
  const [o] = (await changes()).edits!;
  await edit("e3", o!.from, o!.to, o!.text);
  expect(file()).toContain("seven");
  expect((await changes()).edits).toMatchObject([{ id: "e3", text: "seven" }]);
});

test("the task takes the line out, or the whole file", async () => {
  await edit("e1", 5, 5, "five");
  file(file().replace("five\n", ""));
  expect((await changes()).edits).toMatchObject([{ text: "five", now: null, from: 5, to: 4 }]);
  rmSync(join(root, "a.ts"));
  expect((await changes()).edits).toMatchObject([{ text: "five", now: null }]);
});

test("undone after the task wrote elsewhere: theirs is taken back, the task's stays", async () => {
  const a = await edit("e1", 5, 5, "five");
  file(file().replace("9\n", "nine\n"));
  await ask({ op: "edit", path: "a.ts", was: a.text, from: a.from, to: a.to, text: "5", id: "e1", undo: true });
  expect(file()).toBe(TEN.replace("9\n", "nine\n"));
  expect((await changes()).edits).toBeUndefined();
  // And after it wrote on the same line: nothing is touched.
  const b = await edit("e2", 5, 5, "five");
  file(file().replace("five", "V"));
  const no = await ask({ op: "edit", path: "a.ts", was: b.text, from: b.from, to: b.to, text: "5", id: "e2", undo: true });
  expect(no.saved).toBeUndefined();
  expect(no).toMatchObject({ now: "V", yours: "5" });
  expect(file()).toContain("V\n");
});

test("code changed since the task last said how it stands: said; words, or before any result: not", async () => {
  await edit("e1", 5, 5, "five");
  expect((await changes()).unchecked).toBeUndefined();
  saidAt = new Date(now - 60_000).toISOString();
  expect((await changes()).unchecked).toBe(true);
  saidAt = new Date(now + 60_000).toISOString();
  expect((await changes()).unchecked).toBeUndefined();
  await ask({ op: "edit_done", id: "e1" });
  saidAt = new Date(now - 60_000).toISOString();
  await edit("e2", 1, 1, "word", {}, "notes.md");
  expect((await changes()).edits).toHaveLength(1);
  expect((await changes()).unchecked).toBeUndefined();
});

test("a pull request is open: what isn't in it says so", async () => {
  git("update-ref", "refs/remotes/origin/ducter/t", "main");
  await edit("e1", 5, 5, "five");
  expect((await changes()).edits![0]!.out).toBeUndefined();
  pr = true;
  expect(await changes()).toMatchObject({ out: ["a.ts"], edits: [{ out: true }] });
  git("commit", "-qam", "x"), git("update-ref", "refs/remotes/origin/ducter/t", "HEAD");
  const a = await changes();
  expect([a.out, a.edits![0]!.out]).toEqual([undefined, undefined]);
  // Taken back: nothing of theirs stands in the file, and the pull request still has it.
  await ask({ op: "edit", path: "a.ts", was: file(), from: 5, to: 5, text: "5", id: "e1", undo: true });
  const b = await changes();
  expect([b.out, b.edits]).toEqual([["a.ts"], undefined]);
});

const left = async () => (await edits.leftOut("t1", async (q) => (await wbOp({ taskId: "t1", cwd: root, place: { kind: "repo", repoPath: root, worktree: root, branch: "ducter/t", baseBranch: "main" } as Place, dataDir: join(dir, "data") }, q)) as never, undefined, 0)).out.map((f) => f.path);
const sent = () => (git("add", "-A"), git("commit", "-qm", "x", "--allow-empty"), git("update-ref", "refs/remotes/origin/ducter/t", "HEAD"));

test("a file they touched is known for as long as it takes: taken out, taken back, written over in part, the first of sixty", async () => {
  sent();
  await edit("e1", 5, 5, null);
  expect(await left()).toEqual(["a.ts"]);
  sent();
  expect(await left()).toEqual([]);
  // Edited twice, the second taken back: the first stands, on the page too.
  await edit("e2", 1, 1, "one");
  const b = await edit("e3", 1, 1, "uno");
  await ask({ op: "edit", path: "a.ts", was: b.text, from: 1, to: 1, text: "one", id: "e3", undo: true });
  expect(await left()).toEqual(["a.ts"]);
  expect((await changes()).edits).toMatchObject([{ id: "e1" }, { id: "e2", text: "one", from: 1 }]);
  sent();
  await edit("e4", 2, 4, "two\nthree\nfour");
  file(file().replace("three", "THREE"));
  expect(await left()).toEqual(["a.ts"]);
  sent();
  // More of them than the page follows by line.
  const many = Array.from({ length: 60 }, (_, i) => `f${i}.ts`).sort();
  for (const p of many) file("x\n", p);
  sent();
  for (const [i, p] of many.entries()) await edit(`m${i}`, 1, 1, "y", {}, p);
  start();
  expect((await left()).sort()).toEqual(many);
});

const kinds = async () => {
  const q = async (x: WbRequest) => (await wbOp({ taskId: "t1", cwd: root, place: { kind: "repo", repoPath: root, worktree: root, branch: "ducter/t", baseBranch: "main" } as Place, dataDir: join(dir, "data") }, x)) as never;
  const l = await edits.leftOut("t1", q, undefined, 0, q);
  return Object.fromEntries(Object.entries(l).filter(([, v]) => v.length).map(([k, v]) => [k, v.map((f) => f.path).sort()]));
};

test("the task put theirs aside, or wrote over it in a commit: the merge hears what the page says", async () => {
  sent();
  pr = true;
  await edit("e1", 5, 5, "five");
  git("stash");
  expect(await kinds()).toEqual({ over: ["a.ts"] });
  expect(await changes()).toMatchObject({ edits: [{ id: "e1", text: "five", now: "5" }] });
  expect((await changes()).out).toBeUndefined();
  git("stash", "pop");
  expect(await kinds()).toEqual({ out: ["a.ts"] });
  sent();
  expect(await kinds()).toEqual({});
  file(file().replace("five", "V"));
  sent();
  expect(await kinds()).toEqual({ over: ["a.ts"] });
  // Its version is fine with them.
  await ask({ op: "edit_done", id: "e1" });
  expect(await kinds()).toEqual({});
  // Among lines like it, where no line shows it.
  file("a {\n}\n}\n}\nend\n");
  sent();
  await edit("e2", 3, 3, null);
  git("checkout", "--", "a.ts");
  expect(await kinds()).toEqual({ over: ["a.ts"] });
});

test("what was noted can't be read: never taken for nothing, also after the next edit", async () => {
  sent();
  await edit("e1", 5, 5, "five");
  await edit("e2", 1, 1, "more words", {}, "notes.md");
  sent();
  expect(await kinds()).toEqual({});
  const at = join(dir, "data", EDITS_DIR, "t1", "edits.json");
  for (const bad of ['{"edi', "null", "{}", ""]) {
    writeFileSync(at, bad);
    expect([await kinds(), edits.touched("t1") > 0]).toEqual([{ unsure: [""] }, true]);
  }
  named = ["a.ts", "notes.md"];
  expect(await kinds()).toEqual({ unsure: ["a.ts", "notes.md"] });
  file("changed\n", "notes.md");
  expect(await kinds()).toEqual({ out: ["notes.md"], unsure: ["a.ts"] });
  await edit("e3", 7, 7, "seven", {}, "a.ts");
  start();
  sent();
  expect(await kinds()).toEqual({ unsure: ["notes.md"] });
});

test("a file they changed whole, and one they put back: touched all the same", async () => {
  sent();
  const version = async () => (await ask({ op: "read", path: "a.ts" })).version;
  await ask({ op: "write", path: "a.ts", text: TEN.replace("5\n", "five\n"), base: await version() });
  expect(await kinds()).toEqual({ out: ["a.ts"] });
  git("stash");
  expect(await kinds()).toEqual({ over: ["a.ts"] });
  git("stash", "pop"), sent();
  expect(await kinds()).toEqual({});
  await ask({ op: "revert", path: "a.ts" });
  expect(file()).toBe(TEN);
  expect(await kinds()).toEqual({ out: ["a.ts"] });
  sent();
  expect(await kinds()).toEqual({});
  // Refused, nothing was written: nothing is held.
  start();
  file("moved on\n", "notes.md");
  sent();
  await expect(ask({ op: "write", path: "notes.md", text: "mine\n", base: "old" })).rejects.toThrow("conflict");
  expect(Object.keys(JSON.parse(readFileSync(join(dir, "data", EDITS_DIR, "t1", "edits.json"), "utf8")).files)).toEqual(["a.ts"]);
  // Put back what they never committed: there is nothing of it to leave out.
  await edit("e1", 1, 1, "one");
  git("checkout", "-q", "main", "--", "a.ts"), sent();
  await edit("e2", 1, 1, "one");
  await ask({ op: "revert", path: "a.ts" });
  expect(await kinds()).toEqual({});
});

test("a whole file kept beside what the task wrote: touched when it is written, not while they choose; what the task wrote over is still said", async () => {
  sent();
  await edit("e1", 2, 2, "two");
  const was = (await ask({ op: "read", path: "a.ts" })).text!;
  file(was.replace("two\n", "TWO\n").replace("8\n", "eight\n"));
  sent();
  const a = (await ask({ op: "write", path: "a.ts", text: was.replace("8\n", "mine\n"), was, base: "", id: "w1" })) as any;
  expect(a.clashes).toMatchObject([{ now: "eight", yours: "mine" }]);
  expect(file()).toContain("eight\n");
  expect(await kinds()).toEqual({ over: ["a.ts"] });
  const b = (await ask({ op: "write", path: "a.ts", text: a.text.replace("5\n", "five\n"), was: a.text, base: a.version, id: "w2" })) as any;
  expect(b.saved).toBe(true);
  expect(file()).toContain("TWO\n");
  expect(await kinds()).toEqual({ out: ["a.ts"] });
  sent();
  // In now as a file; the line of theirs that the task wrote over still isn't.
  expect(await kinds()).toEqual({ over: ["a.ts"] });
});

test("written there, and the answer never came: held as theirs at once, and known in full when it is asked again", async () => {
  sent();
  lost = true;
  const was = file();
  await expect(edit("e1", 5, 5, "5\nfive")).rejects.toThrow("offline");
  expect(await left()).toEqual(["a.ts"]);
  expect((await changes()).edits).toBeUndefined();
  const once = file();
  start();
  expect(await edit("e1", 5, 5, "5\nfive", { was })).toMatchObject({ saved: true });
  expect(file()).toBe(once);
  expect((await changes()).edits).toMatchObject([{ id: "e1", from: 5, to: 6 }]);
});

test("nothing written, nothing held: the task had the line, or its work was being merged", async () => {
  file(TEN.replace("5\n", "V\n"));
  sent();
  expect(await edit("e1", 5, 5, "five", { was: TEN })).toMatchObject({ now: "V" });
  file(TEN.replace("1\n", "I\n"));
  expect(edits.touched("t1")).toBe(0);
});

test("its computer away, or with an older Ducter: not saved, and nothing kept of it", async () => {
  away = true;
  await expect(edit("e1", 5, 5, "five")).rejects.toThrow("offline");
  away = false;
  older = true;
  await expect(edit("e1", 5, 5, "five")).rejects.toThrow("unsupported");
  expect((await changes()).editable).toBeUndefined();
  expect(existsSync(join(dir, "data", EDITS_DIR, "t1"))).toBe(false);
  expect(file()).toBe(TEN);
});

test("readable by them alone, kept while the task is open, and gone a day after it is closed", async () => {
  await edit("e1", 5, 5, "five");
  const kept = join(dir, "data", EDITS_DIR, "t1");
  expect(statSync(kept).mode & 0o777).toBe(0o700);
  expect(statSync(join(kept, "edits.json")).mode & 0o777).toBe(0o600);
  // However long it takes to be merged.
  now += 90 * 24 * 3_600_000;
  utimesSync(join(kept, "edits.json"), new Date(now - 89 * 24 * 3_600_000), new Date(now - 89 * 24 * 3_600_000));
  await frames.handle("t2", { op: "edit", path: "a.ts", was: file(), from: 2, to: 2, text: "two", id: "y" });
  expect(existsSync(kept)).toBe(true);
  closed = true;
  now += 2 * 24 * 3_600_000;
  utimesSync(join(kept, "edits.json"), new Date(now - 25 * 3_600_000), new Date(now - 25 * 3_600_000));
  await frames.handle("t2", { op: "edit", path: "a.ts", was: file(), from: 1, to: 1, text: "one", id: "x" });
  expect(existsSync(kept)).toBe(false);
});
