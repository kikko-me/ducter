// D1293: the editor in Files over the runner's own writing: real files; the link is what drops an answer or takes its time.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { wbOp } from "../../../packages/runner/src/workbench.ts";
import { choose, saveFile, startEdit, unsaved, type FileEdit } from "../src/file-edit.ts";

let root: string;
beforeEach(() => void (root = realpathSync(mkdtempSync(join(tmpdir(), "ducter-fe-")))));
afterEach(() => rmSync(root, { recursive: true, force: true }));
const TEN = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n";
const op = async (req: any) => (await wbOp({ taskId: "t1", cwd: root, place: { kind: "folder", path: root } as any, dataDir: join(root, ".data") }, req)) as any;
const file = (t?: string) => (t === undefined ? readFileSync(join(root, "a.ts"), "utf8") : (writeFileSync(join(root, "a.ts"), t), t));
const open = async () => startEdit(await op({ op: "read", path: "a.ts" }));
const lost = async (q: any) => (await op(q), Promise.reject({ error: "failed", message: "timeout" }));
const save = (e: FileEdit, write: (q: any) => Promise<any> = op) => saveFile(e, "a.ts", write);

test("what is typed while a save is on its way stays, isn't called saved, and goes with the next one", async () => {
  file(TEN);
  const e = await open();
  e.draft = TEN.replace("5\n", "five\n");
  const r = await save(e, async (q) => {
    e.draft = e.draft.replace("five\n", "five and more\n");
    file(TEN.replace("9\n", "nine\n")); // and the task writes, too
    return op(q);
  });
  expect(r).toMatchObject({ to: "saved", more: true });
  expect(e.draft).toContain("five and more");
  expect(unsaved(e)).toBe(true);
  expect(await save(e)).toMatchObject({ to: "saved", more: false, both: true });
  expect(file()).toBe(TEN.replace("5\n", "five and more\n").replace("9\n", "nine\n"));
  expect(unsaved(e)).toBe(false);
});

test("an answer that is lost: tried again it is saved, once, whatever the task did elsewhere", async () => {
  file(TEN);
  const e = await open();
  e.draft = TEN.replace("5\n", "5\nadded\n");
  await expect(save(e, lost)).rejects.toMatchObject({ message: "timeout" });
  expect(unsaved(e)).toBe(true);
  file(file().replace("9\n", "nine\n"));
  await Bun.sleep(70);
  expect(await save(e)).toMatchObject({ to: "saved" });
  expect(file()).toBe(TEN.replace("5\n", "5\nadded\n").replace("9\n", "nine\n"));
});

test("both on one line: nothing is written until the last one is chosen, and that is a save of its own", async () => {
  file(TEN);
  const e = await open(), id = e.id;
  e.draft = TEN.replace("2\n", "two\n").replace("5\n", "five\n").replace("7\n", "seven\n");
  const it = file(TEN.replace("2\n", "TWO\n").replace("5\n", "FIVE\n").replace("9\n", "nine\n"));
  expect(await save(e)).toEqual({ to: "choose" });
  expect(file()).toBe(it);
  expect(e.id).not.toBe(id);
  expect(choose(e, 1, "mine")).toBe(false);
  expect(choose(e, 0, "its")).toBe(true);
  // That answer is lost as well.
  await expect(save(e, lost)).rejects.toBeTruthy();
  await save(e);
  expect(file()).toBe("1\nTWO\n3\n4\nfive\n6\nseven\n8\nnine\n10\n");
});

test("typed on while an answer says both wrote there: the newer words aren't dropped for the choice", async () => {
  file(TEN);
  const e = await open();
  e.draft = TEN.replace("5\n", "five\n");
  file(TEN.replace("5\n", "FIVE\n"));
  expect(await save(e, async (q) => ((e.draft += "11\n"), op(q)))).toEqual({ to: "here" });
  expect(await save(e)).toEqual({ to: "choose" });
  choose(e, 0, "mine");
  await save(e);
  expect(file()).toBe(`${TEN.replace("5\n", "five\n")}11\n`);
});

test("a computer from before takes it as it did, and one whose file changed refuses", async () => {
  file(TEN);
  const e = await open(), old = ({ was: _, id: __, ...q }: any) => op(q).then(({ op, path, version }) => ({ op, path, version }));
  e.draft = "x\n";
  expect(await save(e, old)).toMatchObject({ to: "saved", text: "x\n" });
  file("else\n");
  e.draft = "y\n";
  await expect(save(e, old)).rejects.toMatchObject({ code: "conflict" });
  expect(e.draft).toBe("y\n");
});
