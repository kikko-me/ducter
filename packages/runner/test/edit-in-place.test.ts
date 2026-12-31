// D1285: some lines of a file rewritten by the person while the task may be writing the same file: real files, real git.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import type { WbAnswer, WbRequest } from "@ducter/protocol/src/workbench.ts";
import { wbOp, WbFail } from "../src/workbench.ts";

let root: string, place: Place;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "ducter-edit-t-")));
  place = { kind: "folder", path: root } as Place;
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
type A = Extract<WbAnswer, { op: "edit" }>;
const run = async (req: object) => (await wbOp({ taskId: "t1", cwd: root, place, dataDir: join(root, ".data") }, req as WbRequest)) as A;
const file = (t?: string | Buffer) => (t === undefined ? readFileSync(join(root, "a.ts"), "utf8") : (writeFileSync(join(root, "a.ts"), t), String(t)));
const edit = (was: string, from: number, to: number, text: string | null, more: object = {}) => run({ op: "edit", path: "a.ts", was, from, to, text, ...more });
const TEN = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n";

test("a line is written, its file's mode kept and nothing left beside it", async () => {
  file(TEN);
  chmodSync(join(root, "a.ts"), 0o755);
  const a = await edit(TEN, 3, 3, "three\nand a half");
  expect(a).toMatchObject({ saved: true, from: 3, to: 4 });
  expect(file()).toBe(TEN.replace("3\n", "three\nand a half\n"));
  expect(a.text).toBe(file());
  expect(statSync(join(root, "a.ts")).mode & 0o777).toBe(0o755);
  expect(readdirSync(root)).toEqual(["a.ts"]);
});

test("what the task changed elsewhere stays, above and below, and the line is where it went", async () => {
  file(TEN.replace("1\n", "0\n0.5\n1\n").replace("9\n", "nine\n"));
  expect(await edit(TEN, 5, 5, "five")).toMatchObject({ saved: true, from: 7, to: 7 });
  expect(file()).toBe(TEN.replace("1\n", "0\n0.5\n1\n").replace("9\n", "nine\n").replace("5\n6", "five\n6"));
  // The very next line changed, or a line put in beside it: neither is this one.
  file(TEN.replace("6\n", "six\n").replace("5\n", "4.5\n5\n5.5\n"));
  expect(await edit(TEN, 5, 5, "five")).toMatchObject({ saved: true });
  expect(file()).toBe("1\n2\n3\n4\n4.5\nfive\n5.5\nsix\n7\n8\n9\n10\n");
});

test("the same line changed by both: nothing is written, both are told, and theirs goes in when they say so", async () => {
  const it = file(TEN.replace("1\n", "0\n1\n").replace("5\n", "FIVE\n"));
  const a = await edit(TEN, 5, 5, "five");
  expect(a).toMatchObject({ now: "FIVE", yours: "five", from: 6, to: 6 });
  expect(a.saved).toBeUndefined();
  expect(file()).toBe(it);
  expect(await edit(a.text, a.from, a.to, a.yours!)).toMatchObject({ saved: true });
  expect(file()).toBe(TEN.replace("1\n", "0\n1\n").replace("5\n", "five\n"));
});

test("the task changed the lines around it in one go: what is put back holds only what stood there", async () => {
  file(TEN.replace("4\n5\n6\n", "four and five\n"));
  const a = await edit(TEN, 5, 5, "five");
  expect(a).toMatchObject({ now: "four and five", yours: "4\nfive\n6", from: 4, to: 4 });
  // The line is gone altogether.
  file(TEN.replace("5\n", ""));
  const gone = await edit(TEN, 5, 5, "five");
  expect(gone.saved).toBeUndefined();
  expect(gone.now).toBeNull();
  expect(gone.to).toBe(gone.from - 1);
  expect(await edit(gone.text, gone.from, gone.to, "five")).toMatchObject({ saved: true, from: 5, to: 5 });
  expect(file()).toBe(TEN.replace("5\n", "five\n"));
});

test("a line taken out, and put back", async () => {
  file(TEN);
  const a = await edit(TEN, 5, 5, null);
  expect(a).toMatchObject({ saved: true, from: 5, to: 4 });
  expect(file()).toBe(TEN.replace("5\n", ""));
  expect(await edit(a.text, a.from, a.to, "5")).toMatchObject({ saved: true });
  expect(file()).toBe(TEN);
  // An empty line is a line.
  expect(await edit(TEN, 5, 5, "")).toMatchObject({ saved: true, from: 5, to: 5 });
  expect(file()).toBe(TEN.replace("5\n", "\n"));
});

test("line endings, a mark at the start and a last line without its end are kept", async () => {
  file(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("a\r\nb\r\nc")]));
  const was = (await run({ op: "read", path: "a.ts" })).text;
  expect(await edit(was, 2, 2, "B\nB2")).toMatchObject({ saved: true });
  expect(file()).toBe("\ufeffa\r\nB\r\nB2\r\nc");
  expect(await edit((await run({ op: "read", path: "a.ts" })).text, 4, 4, "C\nD")).toMatchObject({ saved: true });
  expect(readFileSync(join(root, "a.ts")).toString("latin1")).toBe("\xef\xbb\xbfa\r\nB\r\nB2\r\nC\r\nD");
});

test("asked twice, because the first answer never came: written once", async () => {
  file(TEN);
  await edit(TEN, 5, 5, "five\nsix");
  const once = file();
  expect(await edit(TEN, 5, 5, "five\nsix")).toMatchObject({ saved: true, from: 5, to: 6 });
  expect(file()).toBe(once);
});

test("a look writes nothing and says where the lines are", async () => {
  const it = file(TEN.replace("1\n", "0\n1\n"));
  expect(await run({ op: "edit_look", path: "a.ts", was: TEN, from: 5, to: 5, text: "five" })).toMatchObject({ from: 6, to: 6, text: it });
  expect(file()).toBe(it);
});

test("the task writing all the while: no line of either is lost", async () => {
  file(TEN);
  let on = true, wrote = 0;
  const task = (async () => {
    while (on) {
      const t = file();
      writeFileSync(join(root, "a.ts"), t.replace(/^10.*$/m, `10 ${++wrote}`));
      await Bun.sleep(20 + Math.random() * 60);
    }
  })();
  let was = TEN;
  for (let i = 0; i < 25; i++) {
    const a = await edit(was, 2, 2, `mine ${i}`);
    expect(a.saved).toBe(true);
    expect(a.text).toContain(`mine ${i}\n`);
    was = a.text;
  }
  on = false;
  await task;
  expect(file()).toContain("mine 24\n");
  expect(file()).toMatch(/^10 \d+$/m);
  expect(readdirSync(root)).toEqual(["a.ts"]);
}, 30_000);

test("lines that aren't there, a file that isn't, one too big or not text: refused, never guessed", async () => {
  file(TEN);
  const code = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof WbFail ? e.code : String(e)));
  expect(await code(edit(TEN, 0, 1, "x"))).toBe("failed");
  expect(await code(edit(TEN, 5, 99, "x"))).toBe("failed");
  expect(await code(run({ op: "edit", path: "no.ts", was: TEN, from: 1, to: 1, text: "x" }))).toBe("missing");
  expect(await code(run({ op: "edit", path: "../a.ts", was: TEN, from: 1, to: 1, text: "x" }))).toBe("outside");
  file(Buffer.from([0, 1, 2]));
  expect(await code(edit(TEN, 1, 1, "x"))).toBe("binary");
  file("x".repeat(1024 * 1024 + 1));
  expect(await code(edit(TEN, 1, 1, "x"))).toBe("too_big");
});

test("whether the pull request's branch has it is read from that branch", async () => {
  const g = (...a: string[]) => Bun.spawnSync(["git", "-C", root, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  file(TEN);
  g("init", "-q", "-b", "main"), g("add", "a.ts"), g("commit", "-qm", "init"), g("switch", "-qc", "ducter/t");
  place = { kind: "repo", repoPath: root, worktree: root, branch: "ducter/t", baseBranch: "main" } as Place;
  const look = (was: string, text: string) => run({ op: "edit_look", path: "a.ts", was, from: 5, to: 5, text, out: true });
  const a = await edit(TEN, 5, 5, "five");
  expect(await look(a.text, "five")).toMatchObject({ unsure: true }); // never pushed: it can't be told
  expect((await look(a.text, "five")).out).toBeUndefined();
  g("update-ref", "refs/remotes/origin/ducter/t", "main");
  expect((await look(a.text, "five")).out).toBe(true);
  g("commit", "-qam", "more"), g("update-ref", "refs/remotes/origin/ducter/t", "HEAD");
  expect((await look(a.text, "five")).out).toBeUndefined();
  // The task's own unsent work elsewhere in the file is not this line's.
  file(file().replace("9\n", "nine\n"));
  expect((await look(a.text, "five")).out).toBeUndefined();
  // The commit GitHub has says it, whatever this copy last heard of the branch; one it doesn't have says nothing.
  const at = (r: string) => g("rev-parse", r).stdout.toString().trim();
  const there = (head: string) => run({ op: "edit_look", path: "a.ts", was: a.text, from: 5, to: 5, text: "five", out: true, head });
  expect((await there(at("main"))).out).toBe(true);
  expect(await there(at("HEAD"))).not.toHaveProperty("out");
  expect((await there("f".repeat(40))).out).toBeUndefined();
});

test("its first and its last line are in the pull request when they are, blanks at either end too", async () => {
  const g = (...a: string[]) => Bun.spawnSync(["git", "-C", root, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  file("\n  1\n2\n3\n\n");
  g("init", "-q", "-b", "main"), g("add", "a.ts"), g("commit", "-qm", "init"), g("switch", "-qc", "ducter/t");
  place = { kind: "repo", repoPath: root, worktree: root, branch: "ducter/t", baseBranch: "main" } as Place;
  for (const [n, text] of [[2, "  one"], [4, "three"]] as const) {
    const a = await edit(file(), n, n, text);
    const look = () => run({ op: "edit_look", path: "a.ts", was: a.text, from: n, to: n, text, out: true });
    g("update-ref", "refs/remotes/origin/ducter/t", "HEAD");
    expect((await look()).out).toBe(true);
    g("commit", "-qam", "more"), g("update-ref", "refs/remotes/origin/ducter/t", "HEAD");
    expect(await look()).not.toHaveProperty("out");
    expect(await look()).not.toHaveProperty("unsure");
  }
});
