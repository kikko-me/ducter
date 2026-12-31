// D1285: a whole file from the editor in Files, while the task may be writing the same file: real files, real notes.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import { composed, type WbAnswer, type WbRequest } from "@ducter/protocol/src/workbench.ts";
import { lineDiff } from "../src/line-diff.ts";
import { noIndex, versionOf, wbOp } from "../src/workbench.ts";

let root: string, place: Place;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ducter-whole-t-")));
  place = { kind: "folder", path: root } as Place;
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
type W = Extract<WbAnswer, { op: "write" }>;
const run = async (req: object) => (await wbOp({ taskId: "t1", cwd: root, place, dataDir: join(root, ".data") }, req as WbRequest)) as any;
const file = (t?: string | Buffer) => (t === undefined ? readFileSync(join(root, "a.ts"), "utf8") : (writeFileSync(join(root, "a.ts"), t), String(t)));
const save = (was: string, text: string, id?: string): Promise<W> => run({ op: "write", path: "a.ts", was, text, base: versionOf(Buffer.from(was)), ...(id ? { id } : {}) });
const notes = () => join(root, ".data", "edits-written", "t1");
const undone = (id: string) => rmSync(join(notes(), `${id}.done`));
const damage = (id: string) => (writeFileSync(join(notes(), `${id}.gz`), "junk"), rmSync(join(notes(), `${id}.done`), { force: true }));
const TEN = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n";

test("sent again after a lost answer: known by its id and answered as saved, also when the task went on elsewhere", async () => {
  file(TEN);
  const mine = TEN.replace("5\n", "five\nfive\n");
  await save(TEN, mine, "w1");
  expect(await save(TEN, mine, "w1")).toMatchObject({ saved: true, text: mine });
  expect(file()).toBe(mine);
  for (const mark of [true, false]) {
    if (!mark) undone("w1");
    const on = file(mine.replace("9\n", "nine\n").replace("1\n", "0\n1\n"));
    await Bun.sleep(70);
    expect(await save(TEN, mine, "w1")).toMatchObject({ saved: true, text: on });
    expect(file()).toBe(on);
  }
});

test("sent again, and the task has taken some of it back since: both are said, nothing is written a second time", async () => {
  file(TEN);
  const mine = TEN.replace("2\n", "two\n").replace("8\n", "8\nnew\n");
  await save(TEN, mine, "w1");
  const it = file(mine.replace("new\n", "").replace("4\n", "four\n"));
  await Bun.sleep(70);
  const a = await save(TEN, mine, "w1");
  expect(a.saved).toBeUndefined();
  expect(a.clashes).toMatchObject([{ now: null, yours: "new" }]);
  expect(file()).toBe(it);
  // All of it, back to the file they had opened: still not put in again unasked.
  file(TEN);
  await Bun.sleep(70);
  expect((await save(TEN, mine, "w1")).clashes).toHaveLength(2);
  expect(file()).toBe(TEN);
  file(it);
  await Bun.sleep(70);
  // Chosen: under a word of its own, against what they were shown.
  expect(await save(a.text!, composed(a.merged!, a.clashes!, ["mine"]), "w2")).toMatchObject({ saved: true });
  expect(file()).toBe(mine.replace("4\n", "four\n"));
});

test("the task wrote since they opened it: what each changed is kept, and they are given the file as it is", async () => {
  file(TEN);
  file(TEN.replace("1\n", "0\n0.5\n1\n").replace("6\n", "six\n").replace("9\n", ""));
  const a = await save(TEN, TEN.replace("3\n", "").replace("5\n", "five\nand more\n"), "w1");
  expect(a).toMatchObject({ saved: true });
  expect(file()).toBe("0\n0.5\n1\n2\n4\nfive\nand more\nsix\n7\n8\n10\n");
  expect(a.text).toBe(file());
  expect(a.version).toBe(versionOf(readFileSync(join(root, "a.ts"))));
  expect(readdirSync(root).sort()).toEqual([".data", "a.ts"]);
});

test("on the same lines: nothing is written until they chose, line by line, and the rest of both stays", async () => {
  file(TEN);
  const it = file(TEN.replace("2\n", "TWO\n").replace("5\n", "").replace("9\n", "nine\n"));
  const a = await save(TEN, TEN.replace("2\n", "two\n").replace("5\n", "five\n").replace("7\n", "seven\n"), "w1");
  expect(a.saved).toBeUndefined();
  expect(a.clashes).toMatchObject([{ now: "TWO", yours: "two" }, { now: null, yours: "five" }]);
  expect(file()).toBe(it);
  expect(a.text).toBe(it);
  // The task goes on while they choose: that stays, too.
  file(it.replace("10\n", "10\n11\n"));
  await Bun.sleep(70);
  expect(await save(a.text!, composed(a.merged!, a.clashes!, ["its", "mine"]), "w2")).toMatchObject({ saved: true });
  expect(file()).toBe("1\nTWO\n3\n4\nfive\n6\nseven\n8\nnine\n10\n11\n");
});

test("it writes over a line again while they choose: they are asked again, with what is there now", async () => {
  file(TEN);
  file(TEN.replace("5\n", "A\n"));
  const a = await save(TEN, TEN.replace("5\n", "five\n"), "w1");
  file(TEN.replace("5\n", "B\n"));
  await Bun.sleep(70);
  const b = await save(a.text!, composed(a.merged!, a.clashes!, ["mine"]), "w2");
  expect(b.clashes).toMatchObject([{ now: "B", yours: "five" }]);
  expect(file()).toBe(TEN.replace("5\n", "B\n"));
});

test("typed on after a save whose answer never came: the new words stand in for the first, and the task's stay", async () => {
  for (const written of [true, false]) {
    rmSync(join(root, ".data"), { recursive: true, force: true });
    file(TEN.replace("9\n", "nine\n"));
    await save(TEN, TEN.replace("5\n", "five\nx\n"), "w1");
    if (!written) undone("w1"), file(TEN.replace("9\n", "nine\n"));
    await Bun.sleep(70);
    expect(await save(TEN, TEN.replace("5\n", "five\ny\nz\n"), "w1")).toMatchObject({ saved: true });
    expect(file()).toBe(TEN.replace("5\n", "five\ny\nz\n").replace("9\n", "nine\n"));
  }
});

test("typed while the save was on its way: the next one starts from what was sent", async () => {
  file(TEN);
  file(TEN.replace("9\n", "nine\n"));
  const sent = TEN.replace("5\n", "five\n");
  await save(TEN, sent, "w1");
  expect(await save(sent, sent.replace("five\n", "five and more\n"), "w2")).toMatchObject({ saved: true });
  expect(file()).toBe(TEN.replace("5\n", "five and more\n").replace("9\n", "nine\n"));
});

test("line ends, the mark at the start and a last line without its end are the file's own", async () => {
  const was = "a\r\nb\r\nc\nd";
  file(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(was)]));
  // A text box gives every line back with \n.
  expect(await save(was, "a\nB\nnew\nc\nd", "w1")).toMatchObject({ saved: true });
  expect(readFileSync(join(root, "a.ts"))).toEqual(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("a\r\nB\r\nnew\r\nc\nd")]));
});

test("its note is damaged: what is in the file is said, and nothing is written again", async () => {
  file(TEN);
  const mine = TEN.replace("5\n", "5\nadded\n");
  await save(TEN, mine, "w1");
  damage("w1");
  expect(await save(TEN, mine, "w1")).toMatchObject({ saved: true, text: mine });
  const it = file(mine.replace("9\n", "nine\n"));
  await Bun.sleep(70);
  expect(await save(TEN, mine, "w1")).toMatchObject({ saved: true, text: it });
  // It isn't there: that is said, and they choose.
  const gone = file(TEN.replace("9\n", "nine\n"));
  await Bun.sleep(70);
  const a = await save(TEN, mine, "w1");
  expect(a.clashes).toMatchObject([{ now: null, yours: "added" }]);
  expect(file()).toBe(gone);
});

test("the same for an edit in place: an added line is never added twice", async () => {
  const edit = () => run({ op: "edit", path: "a.ts", was: TEN, from: 5, to: 5, text: "5\nadded", id: "e1" });
  file(TEN);
  await edit();
  damage("e1");
  const it = file(file().replace("9\n", "nine\n"));
  await Bun.sleep(70);
  expect(await edit()).toMatchObject({ saved: true, from: 5, to: 6 });
  expect(file()).toBe(it);
  const gone = file(TEN.replace("9\n", "nine\n"));
  await Bun.sleep(70);
  const a = await edit();
  expect(a.saved).toBeUndefined();
  expect(a).toMatchObject({ now: "5", yours: "5\nadded" });
  expect(file()).toBe(gone);
});

test("an app from before asks with a version only: refused when the file changed, as ever", async () => {
  file(TEN);
  await expect(run({ op: "write", path: "a.ts", text: "x", base: "old" })).rejects.toThrow("conflict");
  expect(await run({ op: "write", path: "a.ts", text: "x\n", base: versionOf(Buffer.from(TEN)) })).toMatchObject({ op: "write" });
  expect(file()).toBe("x\n");
});

test("any two hands on one file of equal lines, answers lost at random: nothing of either goes unseen, nothing is there twice", async () => {
  let seed = Number(process.env.SEED ?? 7);
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  let n = 0;
  for (let round = 0; round < 60; round++) {
    let was = file(Array.from({ length: 12 }, () => "same").join("\n") + "\n");
    const change = (t: string, who: string) => {
      const l = t.split("\n").slice(0, -1);
      for (let k = 0; k <= rnd(2); k++) l.splice(rnd(l.length + 1), rnd(2), ...Array.from({ length: rnd(3) }, () => `${who}${++n}`));
      return l.join("\n") + "\n";
    };
    let mine = change(was, "m"), id = `w${round}`;
    if (rnd(2)) file(change(file(), "t"));
    for (let i = 0; i < 6; i++) {
      const before = file(), a = await save(was, mine, id);
      const own = (t: string, who: string) => t.split("\n").filter((x) => x.startsWith(who));
      for (const x of own(file(), "m").concat(own(file(), "t"))) expect(file().split("\n").filter((y) => y === x)).toHaveLength(1);
      if (a.clashes) {
        expect(file()).toBe(before);
        // Every line of the task's is in what they were given to look at.
        for (const x of own(before, "t")) expect(a.merged).toContain(x);
        const picks = a.clashes.map(() => (rnd(2) ? "mine" : "its") as "mine" | "its");
        (was = a.text!), (mine = composed(a.merged!, a.clashes, picks)), (id = `${id}x`);
        continue;
      }
      expect(a.text).toBe(file());
      for (const x of own(mine, "m")) expect(file()).toContain(x);
      if (i === 0 || !id.endsWith("x")) for (const x of own(before, "t")) expect(file()).toContain(x);
      if (rnd(2)) break;
      // The answer was lost; the task goes on; the same is sent again.
      file(change(file(), "t"));
    }
  }
}, 120_000);

/** Random, and the same every time. */
const dice = (seed: number) => (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;

test("a git that fails is no answer: what they typed is written, or it isn't said to be", async () => {
  const bin = join(root, ".bin"), path = process.env.PATH, cfg = process.env.GIT_CONFIG_GLOBAL;
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), "#!/bin/sh\necho 'You have not agreed to the Xcode license agreements.' >&2\nexit 69\n", { mode: 0o755 });
  writeFileSync(join(root, ".bad"), "[diff\n");
  const mine = TEN.replace("5\n", "five\n");
  try {
    for (const how of ["fails", "config"]) {
      if (how === "fails") process.env.PATH = `${bin}:${path}`;
      else (process.env.PATH = path), (process.env.GIT_CONFIG_GLOBAL = join(root, ".bad"));
      await expect(noIndex(join(root, ".bad"), join(bin, "git"))).rejects.toThrow();
      file(TEN);
      expect(await save(TEN, mine, `a-${how}`)).toMatchObject({ saved: true, text: mine });
      expect(file()).toBe(mine);
      file(TEN.replace("1\n", "one\n"));
      expect(await save(TEN, mine, `b-${how}`)).toMatchObject({ saved: true });
      expect(file()).toBe(mine.replace("1\n", "one\n"));
      // An edit in place wrote over the line the task's had moved down.
      file(`0\n${TEN}`);
      expect(await run({ op: "edit", path: "a.ts", was: TEN, from: 5, to: 5, text: "five", id: `c-${how}` })).toMatchObject({ saved: true, from: 6 });
      expect(file()).toBe(`0\n${mine}`);
    }
  } finally {
    process.env.PATH = path;
    if (cfg === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = cfg;
  }
});

test("the lines two texts differ by: right for any two, and no longer than git's", async () => {
  const rnd = dice(3), some = (n: number) => Array.from({ length: rnd(n) }, () => "ab}x"[rnd(4)]!);
  const apply = (a: string[], b: string[]) => {
    let at = 0;
    const out: string[] = [];
    for (const h of lineDiff(a, b)) out.push(...a.slice(at, h.a), ...b.slice(h.c, h.d)), (at = h.b);
    return [...out, ...a.slice(at)];
  };
  for (let i = 0; i < 3000; i++) {
    const a = some(14), b = some(14);
    expect(apply(a, b)).toEqual(b);
  }
  // Two files with nothing in common, and a great many equal lines: still an answer, and soon.
  const t0 = performance.now(), long = Array.from({ length: 60_000 }, (_, i) => `${i % 7}`), other = long.map((l, i) => (i % 3 ? l : `x${i}`));
  expect(apply(long, other)).toEqual(other);
  expect(lineDiff(long, long.with(40_000, "one"))).toEqual([{ a: 40_000, b: 40_001, c: 40_000, d: 40_001 }]);
  expect(performance.now() - t0).toBeLessThan(8_000);
});

test("both put in the same line: it is there once; partly the same: they choose", async () => {
  const was = "import a\ny\nz\n", mine = "import a\nimport b\ny\nz\n";
  for (const [it, want] of [
    ["import a\nimport b\nY\nz\n", undefined], // before a line of its own
    ["import a\nY\nimport b\nz\n", undefined],
    ["import a\nimport b\nimport c\ny\nz\n", undefined], // at the very same spot
    ["import A\nimport b\ny\nz\n", undefined],
  ] as const) {
    rmSync(join(root, ".data"), { recursive: true, force: true });
    file(it);
    expect(await save(was, mine, "w1")).toMatchObject({ saved: true, text: want ?? it });
    expect(file()).toBe(it);
    const e = await run({ op: "edit", path: "a.ts", was, from: 1, to: 1, text: "import a\nimport b", id: "e1" });
    if (!it.startsWith("import A")) expect(e).toMatchObject({ saved: true });
    expect(file()).toBe(it);
  }
  // The other way round: theirs has all of the task's.
  file("import a\nimport b\ny\nz\n");
  expect(await save(was, "import a\nimport b\nY\nz\n", "w2")).toMatchObject({ saved: true });
  expect(file()).toBe("import a\nimport b\nY\nz\n");
  const it = file("import a\nimport b\nY\nz\n");
  const a = await save(was, "import a\nimport b\nimport c\ny\nz\n", "w3");
  expect(a.clashes).toMatchObject([{ now: "import b\nY", yours: "import b\nimport c\ny" }]);
  const e = await run({ op: "edit", path: "a.ts", was, from: 1, to: 1, text: "import a\nimport b\nimport c", id: "e3" });
  expect(e).toMatchObject({ from: 2, to: 3, now: "import b\nY", yours: "import b\nimport c\ny" });
  expect(file()).toBe(it);
});

test("300 files of equal lines, against git's own merge: where it asks and this writes, both only stand beside each other", async () => {
  const rnd = dice(Number(process.env.SEED ?? 5)), A = ["}", "", "a", "b"], at = (n: string) => join(root, ".data", n);
  let same = 0, wrote = 0;
  mkdirSync(join(root, ".data"), { recursive: true });
  for (let i = 0; i < 300; i++) {
    const l = Array.from({ length: 4 + rnd(6) }, () => A[rnd(4)]!);
    const other = () => {
      const y = [...l], k = rnd(y.length), o = rnd(3);
      if (o === 0) y.splice(k, 1);
      else if (o === 1) y.splice(k, 0, A[rnd(4)]!);
      else y[k] = `${A[rnd(4)]}x`;
      return y;
    };
    const m = other(), t = other(), [was, mine, its] = [l, m, t].map((x) => `${x.join("\n")}\n`) as [string, string, string];
    file(its);
    const old = new Date(Date.now() - 10_000);
    utimesSync(join(root, "a.ts"), old, old);
    const a = await save(was, mine, `r${i}`), got = file();
    if (a.clashes) {
      expect(got).toBe(its);
      continue;
    }
    // Sent once more: as it is.
    expect(await save(was, mine, `r${i}`)).toMatchObject({ saved: true });
    expect(file()).toBe(got);
    for (const [n, x] of [["o", was], ["m", mine], ["t", its]] as const) writeFileSync(at(n), x);
    const g = Bun.spawnSync(["git", "merge-file", "-p", at("m"), at("o"), at("t")]), say = JSON.stringify([was, mine, its, got]);
    if (g.exitCode === 0) {
      same += g.stdout.toString() === got ? 1 : 0;
      continue;
    }
    wrote++;
    const n = (x: string, line: string) => x.split("\n").filter((y) => y === line).length;
    const lines = got.split("\n").length - 1;
    // Never longer than both changes together...
    expect(lines - l.length, say).toBeLessThanOrEqual(Math.max(0, m.length - l.length) + Math.max(0, t.length - l.length));
    // ...and a line both put in is there once, unless each wrote it over a line of its own.
    if (m.length !== l.length || t.length !== l.length)
      for (const x of new Set([...m, ...t])) {
        const [by, on] = [n(mine, x) - n(was, x), n(its, x) - n(was, x)];
        if (by > 0 && on > 0) expect(n(got, x) - n(was, x), say).toBe(Math.max(by, on));
      }
  }
  expect(same).toBeGreaterThan(100);
  expect(wrote).toBeGreaterThan(5);
}, 120_000);

test("what they and the task did cancels out: sent again, it is there, and isn't written a second time", async () => {
  // One of two equal lines taken out by them, one more put in by the task: the file is the one they had.
  const was = "s\ns\n";
  for (const op of ["write", "edit"] as const) {
    file("s\ns\ns\n");
    const ask = () => (op === "write" ? save(was, "s\n", "w") : run({ op: "edit", path: "a.ts", was, from: 1, to: 1, text: null, id: "e" }));
    expect(await ask()).toMatchObject({ saved: true });
    expect(file()).toBe(was);
    await Bun.sleep(70);
    expect(await ask()).toMatchObject({ saved: true });
    expect(file()).toBe(was);
  }
});

test("the task writes over it the moment it is there: that is seen before anything is called saved", async () => {
  file(TEN);
  const mine = TEN.replace("5\n", "five\n");
  // Another hand that puts the old line back as soon as it changes.
  let over = false;
  const hand = setInterval(() => !over && file() === mine && ((over = true), file(TEN.replace("9\n", "nine\n"))), 0);
  const a = await save(TEN, mine, "w1");
  clearInterval(hand);
  // Either answer is true of the file it was read from.
  if (a.saved) expect(a.text).toContain("five");
  else expect(a.clashes).toMatchObject([{ now: "5", yours: "five" }]);
});

test("the task took the file away while it was open: that is said; put back, it has their words, and never lands on another", async () => {
  mkdirSync(join(root, "src/deep"), { recursive: true });
  const p = join(root, "src/deep/b.ts"), was = "a\r\nb\r\n", req = { op: "write", path: "src/deep/b.ts", was, text: "a\nB\n", base: "v", id: "w1" };
  writeFileSync(p, was);
  renameSync(p, join(root, "c.ts"));
  await expect(run(req)).rejects.toThrow("missing");
  rmSync(join(root, "src"), { recursive: true });
  await expect(run(req)).rejects.toThrow("missing");
  expect(await run({ ...req, back: true })).toMatchObject({ saved: true, text: "a\r\nB\r\n" });
  expect(readFileSync(p, "utf8")).toBe("a\r\nB\r\n");
  // Sent again after a lost answer, or there again by the task's hand: a save like any other.
  writeFileSync(p, "its\r\na\r\nB\r\n");
  expect(await run({ ...req, back: true })).toMatchObject({ saved: true });
  expect(readFileSync(p, "utf8")).toBe("its\r\na\r\nB\r\n");
  writeFileSync(p, was);
  expect((await run({ ...req, id: "w2", text: "a\nb\nnew\n", back: true })).saved).toBe(true);
  rmSync(p);
  const more = { ...req, id: "w3", text: "a\nb\nnew\n", back: true };
  await run(more);
  // The task took their line out: it isn't put in a second time unasked.
  writeFileSync(p, "a\r\nb\r\nz\r\n");
  expect((await run(more)).clashes).toHaveLength(1);
  expect(readFileSync(p, "utf8")).toBe("a\r\nb\r\nz\r\n");
  await expect(run({ ...req, path: "../out.ts", back: true })).rejects.toThrow("outside");
  await expect(run({ ...req, path: ".git/hooks/x", back: true })).rejects.toThrow("outside");
  expect(existsSync(join(root, ".git"))).toBe(false);
});
