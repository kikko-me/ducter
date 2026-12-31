// D1285: some lines of a file rewritten by the person while the task may be writing the same file: real files, real git.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, closeSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync, writeSync } from "node:fs";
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

test("use mine after an answer that was lost: an old note never stands in the way of what they see now", async () => {
  file(TEN);
  const q = { id: "e1" };
  await edit(TEN, 5, 5, "five", q);
  await Bun.sleep(70);
  file(file().replace("five", "AGENT"));
  const no = await edit(TEN, 5, 5, "five", q);
  expect(no).toMatchObject({ now: "AGENT", yours: "five" });
  // Even from an app that sends it under the same id.
  const yes = await edit(no.text, no.from, no.to, no.yours!, q);
  expect(yes).toMatchObject({ saved: true, from: 5, to: 5 });
  expect(file()).toBe(TEN.replace("5\n", "five\n"));
  // The same choice sent again after its answer was lost: written once.
  expect(await edit(no.text, no.from, no.to, no.yours!, q)).toMatchObject({ saved: true, from: 5, to: 5 });
  expect(file()).toBe(TEN.replace("5\n", "five\n"));
  // Taken back, it is what they saw as they chose.
  await edit(yes.text, 5, 5, "AGENT", { ...q, undo: true });
  expect(file()).toBe(TEN.replace("5\n", "AGENT\n"));
});

test("written, and it broke off before that was marked, and the task went on elsewhere: they aren't asked to choose between the same two", async () => {
  const cut = (id: string) => rmSync(join(root, ".data/edits-written/t1", `${id}.done`));
  for (const [id, from, to, text, want] of [["a", 5, 5, "five", "five\n"], ["b", 5, 5, "5\nmore", "5\nmore\n"], ["c", 5, 5, null, ""]] as const) {
    file(TEN);
    await edit(TEN, from, to, text, { id });
    cut(id);
    const now = file(file().replace("9\n", "nine\n"));
    expect(await edit(TEN, from, to, text, { id })).toMatchObject({ saved: true, from: 5 });
    expect(file()).toBe(now);
    expect(now).toBe(TEN.replace("5\n", want).replace("9\n", "nine\n"));
    // Noted, and never written: not called saved.
    file(TEN.replace("9\n", "nine\n"));
    rmSync(join(root, ".data/edits-written/t1", `${id}.done`), { force: true });
    expect((await edit(TEN, from, to, text, { id })).saved).toBeUndefined();
  }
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

// Over a second: only a real writer beside a real save shows a line of one lost to the other.
test("the task writing all the while: no line of either is lost, and one that couldn't go in says so", async () => {
  file(TEN);
  const at = join(root, "a.ts");
  let on = true, wrote = 0;
  const task = (async () => {
    while (on) {
      writeFileSync(at, readFileSync(at, "utf8").replace(/^10.*$/m, `10 ${++wrote}`));
      await Bun.sleep(20 + Math.random() * 60);
    }
  })();
  let was = TEN, last = "2", saved = 0;
  try {
    for (let i = 0; i < 12; i++) {
      const a = await edit(was, 2, 2, `mine ${i}`, { id: `w${i}` }).catch((e) => e as WbFail);
      if (a instanceof Error) {
        expect(a.code).toBe("busy");
        expect(file()).toContain(`${last}\n`);
        continue;
      }
      expect(a.saved).toBe(true);
      saved++;
      expect(a.text).toContain(`${(last = `mine ${i}`)}\n`);
      was = a.text;
    }
  } finally {
    on = false;
    await task;
  }
  expect(saved).toBeGreaterThan(0);
  expect(file()).toContain(`${last}\n`);
  expect(file()).toMatch(/^10 \d+$/m);
  expect(readdirSync(root).filter((n) => n !== ".data")).toEqual(["a.ts"]);
}, 90_000);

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

const git = (...a: string[]) => Bun.spawnSync(["git", "-C", root, "-c", "user.email=t@t", "-c", "user.name=t", ...a]).stdout.toString().trim();
const bytes = () => readFileSync(join(root, "a.ts")).toString("latin1");
const code = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof WbFail ? e.code : String(e)));

test("asked again under the same id, among equal lines, it is written once: a line taken out, put back, put in", async () => {
  const twice = async (text: string, from: number, to: number, put: string | null, more: object = {}) => {
    file(text);
    const id = crypto.randomUUID(), a = await edit(text, from, to, put, { id, ...more }), once = file();
    expect(once).not.toBe(text);
    const b = await edit(text, from, to, put, { id, ...more });
    expect([b.saved, b.from, b.to, b.text]).toEqual([true, a.from, a.to, once]);
    expect(file()).toBe(once);
    return { id, a };
  };
  await twice("a {\n}\n}\n}\nend\n", 3, 3, null);
  await twice("a\n\nb\n", 2, 2, "\n");
  await twice("import a\nx\n", 1, 1, "import a\nimport b");
  const { id, a } = await twice(TEN, 5, 5, null);
  for (let i = 0; i < 2; i++) {
    expect(await edit(a.text, a.from, a.to, "5", { id, undo: true })).toMatchObject({ saved: true, from: 5, to: 5 });
    expect(file()).toBe(TEN);
  }
});

test("two at one moment on the same line: one goes in, the other hears of it", async () => {
  file("import a\nx\n");
  const [a, b] = await Promise.all(["import y", "import z"].map((t, i) => edit("import a\nx\n", 1, 1, t, { id: `p${i}` })));
  expect(a!.saved).toBe(true);
  expect(b).toMatchObject({ now: "import y", yours: "import z" });
});

test("stopped between the note and the write, or before its end was noted: asked again, it is written, or both versions are said", async () => {
  // A home that wrote, and lost everything after the note: the file is put back to where it was by hand.
  file("}\n}\n}\n");
  await edit("}\n}\n}\n", 2, 2, "}\n}", { id: "e1" });
  const notes = join(root, ".data", "edits-written", "t1");
  expect(statSync(join(notes, "e1.gz")).mode & 0o777).toBe(0o600);
  rmSync(join(notes, "e1.done"));
  file("}\n}\n}\n");
  expect(await edit("}\n}\n}\n", 2, 2, "}\n}", { id: "e1" })).toMatchObject({ saved: true });
  expect(file()).toBe("}\n}\n}\n}\n");
  // Whether it got there isn't known, and the task wrote since: nothing is written, nothing is called saved.
  rmSync(join(notes, "e1.done"));
  const it = file("x\n}\n}\n}\n");
  const a = await edit("}\n}\n}\n", 2, 2, "}\n}", { id: "e1" });
  expect(a.saved).toBeUndefined();
  expect(a.yours).toBe("}\n}");
  expect(file()).toBe(it);
});

test("saved, and the task wrote elsewhere before it was asked again: it is still there, and written once; over it: both are said", async () => {
  file(TEN);
  await edit(TEN, 5, 5, "5\n5b", { id: "e1" });
  const it = file(file().replace("9\n", "nine\n"));
  expect(await edit(TEN, 5, 5, "5\n5b", { id: "e1" })).toMatchObject({ saved: true, from: 5, to: 6 });
  expect(file()).toBe(it);
  file(it.replace("5b\n", "FIVE\n"));
  const b = await edit(TEN, 5, 5, "5\n5b", { id: "e1" });
  expect(b.saved).toBeUndefined();
  expect(b).toMatchObject({ now: "5\nFIVE", yours: "5\n5b" });
});

test("they wrote on after a save whose answer never came: the new words stand in for the first", async () => {
  file("import a\nx\n");
  await edit("import a\nx\n", 1, 1, "import a\nimport b", { id: "e1" });
  expect(await edit("import a\nx\n", 1, 1, "import a\nimport c", { id: "e1" })).toMatchObject({ saved: true, from: 1, to: 2 });
  expect(file()).toBe("import a\nimport c\nx\n");
  // Taken back, it is what it was before both.
  const s = file();
  await edit(s, 1, 2, "import a", { id: "e1", undo: true });
  expect(file()).toBe("import a\nx\n");
});

test("every line that isn't touched keeps its own end; the last one has none", async () => {
  const to = async (was: string, from: number, till: number, text: string | null) => (file(was), await edit(was, from, till, text, { id: crypto.randomUUID() }), bytes());
  expect(await to("a\r\nb\nc\r\n", 1, 3, "A\nb\nc")).toBe("A\r\nb\nc\r\n");
  expect(await to("a\r\nb\nc\r\n", 2, 2, "B")).toBe("a\r\nB\nc\r\n");
  expect(await to("a\r\nb\nc\r\n", 1, 3, "a\nc")).toBe("a\r\nc\r\n");
  expect(await to("a\r\nb", 2, 2, null)).toBe("a");
  expect(await to("a\r\nb", 2, 2, "b\nc")).toBe("a\r\nb\r\nc");
  expect(await to("a\r\nb\r\n", 1, 1, "a\nn")).toBe("a\r\nn\r\nb\r\n");
  // Taken back: the very same bytes.
  file("a\r\nb");
  const a = await edit("a\r\nb", 2, 2, null, { id: "last" });
  await edit(a.text, a.from, a.to, "b", { id: "last", undo: true });
  expect(bytes()).toBe("a\r\nb");
});

test("a file somebody is in the middle of writing isn't written into", async () => {
  const was = Array.from({ length: 2000 }, (_, i) => `line ${i}`).join("\n") + "\n", p = join(root, "a.ts");
  writeFileSync(p, was);
  const fd = openSync(p, "w"), half = was.length >> 1;
  writeSync(fd, was.slice(0, half));
  const a = edit(was, 3, 3, "mine", { id: "e1" });
  await Bun.sleep(300);
  writeSync(fd, was.slice(half)), closeSync(fd);
  expect(await a).toMatchObject({ saved: true });
  expect(file()).toBe(was.replace("line 2\n", "mine\n"));
});

test("never inside .git, whatever name leads there", async () => {
  git("init", "-q");
  const was = readFileSync(join(root, ".git/config"), "utf8");
  symlinkSync(".git/config", join(root, "conf"));
  for (const path of [".git/config", "conf"]) expect(await code(run({ op: "edit", path, was, from: 1, to: 1, text: "x" }))).toBe("outside");
  expect(readFileSync(join(root, ".git/config"), "utf8")).toBe(was);
});

describe("whether a file is in the pull request is asked of git", () => {
  const PR = "refs/remotes/origin/ducter/t";
  beforeEach(() => {
    file(TEN);
    git("init", "-q", "-b", "main"), git("add", "a.ts"), git("commit", "-qm", "init"), git("switch", "-qc", "ducter/t");
    place = { kind: "repo", repoPath: root, worktree: root, branch: "ducter/t", baseBranch: "main" } as Place;
  });
  const push = () => (git("commit", "-qam", "more"), git("update-ref", PR, "HEAD"));
  const ask = async (o: { path?: string; since?: string; head?: string } = {}) => {
    const a = (await run({ op: "edits_in", files: [{ path: o.path ?? "a.ts", ...(o.since ? { head: o.since } : {}) }], ...(o.head !== undefined ? { head: o.head } : {}) })) as unknown as Extract<WbAnswer, { op: "edits_in" }>;
    return a.gone ? "gone" : a.out.length ? "out" : a.unsure.length ? "unsure" : "in";
  };

  test("put aside by the task: agreeing without theirs isn't in, until a commit has the file again", async () => {
    git("update-ref", PR, "HEAD");
    const at = async (x: object) => ((a) => (a.out.length ? "out" : a.aside?.length ? "aside" : a.unsure.length ? "unsure" : "in"))((await run({ op: "edits_in", files: [{ path: "a.ts", ...x }] })) as unknown as Extract<WbAnswer, { op: "edits_in" }>);
    const e = await edit(TEN, 5, 5, "five", { id: "e1" }), as = { head: e.head, version: e.version };
    expect(await at(as)).toBe("out");
    git("stash");
    expect([await at(as), await at({ lost: true })]).toEqual(["aside", "aside"]); // its answer lost, too: this computer noted it
    git("stash", "pop");
    expect(await at({ lost: true })).toBe("out");
    push();
    expect([await at(as), await at({ lost: true })]).toEqual(["in", "in"]);
    // Taken back by themselves before anything was committed: nothing of theirs is missing.
    const b = await edit(file(), 1, 1, "one", { id: "e2" }), c = await edit(b.text, 1, 1, "1", { id: "e2", undo: true });
    expect(await at({ head: c.head, version: c.version })).toBe("in");
    // Never heard, and this computer noted nothing either.
    rmSync(join(root, ".data"), { recursive: true, force: true });
    expect(await at({ lost: true })).toBe("unsure");
  });

  test("by its content or by its commit, never by its lines", async () => {
    expect(await ask()).toBe("unsure"); // never pushed
    git("update-ref", PR, "HEAD");
    const a = await edit(TEN, 5, 5, null);
    expect(await ask()).toBe("out");
    expect(a.head).toBe(git("rev-parse", "HEAD"));
    push();
    expect(await ask()).toBe("in");
    // Taken back after it went in.
    file(TEN);
    expect(await ask()).toBe("out");
    // Committed and not pushed; pushed, and gone on in the copy.
    git("commit", "-qam", "back");
    expect(await ask()).toBe("out");
    git("update-ref", PR, "HEAD"), git("commit", "-q", "--allow-empty", "-m", "on");
    expect(await ask()).toBe("in");
  });

  test("against the commit GitHub has: one this copy can't get says nothing", async () => {
    await edit(TEN, 5, 5, "five");
    push();
    expect(await ask({ head: git("rev-parse", "HEAD") })).toBe("in");
    expect(await ask({ head: git("rev-parse", "main") })).toBe("out");
    expect(await ask({ head: "f".repeat(40) })).toBe("unsure");
    expect(await ask({ head: "" })).toBe("unsure");
  });

  test("a commit pushed from elsewhere is fetched, and nothing of the copy moves", async () => {
    const origin = realpathSync(mkdtempSync(join(tmpdir(), "ducter-edit-o-")));
    try {
      Bun.spawnSync(["git", "clone", "-q", "--bare", root, join(origin, "o.git")]);
      Bun.spawnSync(["git", "clone", "-q", "-b", "ducter/t", join(origin, "o.git"), join(origin, "c")]);
      git("remote", "add", "origin", join(origin, "o.git"));
      const there = (...a: string[]) => Bun.spawnSync(["git", "-C", join(origin, "c"), "-c", "user.email=t@t", "-c", "user.name=t", ...a]).stdout.toString().trim();
      writeFileSync(join(origin, "c", "a.ts"), TEN.replace("5\n", "five\n"));
      there("commit", "-qam", "five"), there("push", "-q", "origin", "ducter/t");
      const refs = git("for-each-ref");
      const o = await edit(TEN, 5, 5, "V");
      expect(await ask({ head: there("rev-parse", "HEAD") })).toBe("out");
      await edit(o.text, 5, 5, "five");
      expect(await ask({ head: there("rev-parse", "HEAD") })).toBe("in");
      expect(git("for-each-ref")).toBe(refs);
    } finally {
      rmSync(origin, { recursive: true, force: true });
    }
  });

  test("given another name: followed where git's commits say so, else not in; the copy gone: nothing to ask", async () => {
    git("update-ref", PR, "HEAD");
    const { head: since } = await edit(TEN, 5, 5, "five");
    git("mv", "a.ts", "b.ts");
    expect(await ask({ since })).toBe("out");
    push();
    expect(await ask({ since })).toBe("in");
    writeFileSync(join(root, "b.ts"), "other\n");
    expect(await ask({ since })).toBe("out");
    git("checkout", "-q", "b.ts"), git("rm", "-q", "b.ts");
    push();
    expect(await ask({ since })).toBe("out"); // taken away altogether: theirs is nowhere
    rmSync(root, { recursive: true });
    expect(await ask()).toBe("gone");
  });

  test("a new file nobody committed that is moved away was never in it; an ignored one neither", async () => {
    git("update-ref", PR, "HEAD");
    const since = git("rev-parse", "HEAD");
    writeFileSync(join(root, "n.ts"), "new\n"), writeFileSync(join(root, ".gitignore"), "env\n"), writeFileSync(join(root, "env"), "K=1\n");
    git("add", ".gitignore"), push();
    expect(await ask({ path: "n.ts", since })).toBe("out");
    rmSync(join(root, "n.ts"));
    expect(await ask({ path: "n.ts", since })).toBe("out");
    expect(await ask({ path: "env", since })).toBe("out");
  });

  test("line ends as the repository has them", async () => {
    git("config", "core.autocrlf", "true");
    file(TEN.replaceAll("\n", "\r\n"));
    await edit(TEN.replaceAll("\n", "\r\n"), 5, 5, "five");
    git("update-ref", PR, "HEAD");
    expect(await ask()).toBe("out");
    push();
    expect(git("show", "HEAD:a.ts")).not.toContain("\r");
    expect(await ask()).toBe("in");
    // Kept with CRLF there from before it was set.
    git("config", "core.autocrlf", "false");
    file("a\r\nb\r\n"), push();
    git("config", "core.autocrlf", "true");
    expect(await ask({ head: git("rev-parse", "HEAD") })).toBe("in");
    file("a\r\nB\r\n");
    expect(await ask({ head: git("rev-parse", "HEAD") })).toBe("out");
  });
});
