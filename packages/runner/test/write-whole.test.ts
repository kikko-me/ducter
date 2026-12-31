// D1285: a whole file from the editor in Files, while the task may be writing the same file: real files, real notes.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import { composed, type WbAnswer, type WbRequest } from "@ducter/protocol/src/workbench.ts";
import { versionOf, wbOp } from "../src/workbench.ts";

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
