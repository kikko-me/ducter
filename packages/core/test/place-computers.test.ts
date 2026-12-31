// D1266: the computer is part of where a New task works, a folder that is gone never refuses Start, and an app from
// before this that sends its first offer as if a hand had picked it is told apart from a hand's pick.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place } from "@ducter/protocol";
import { newTaskOptions, openYourTask, placeOfWords, type NewTaskDeps, type NewTaskInput } from "../src/newtask.ts";
import { createPlaceRead, placeQuestion, type PlaceFolder, type PlaceReadAnswer } from "../src/place-read.ts";
import type { DecideQuestion } from "../src/decide.ts";

const dir = mkdtempSync(join(tmpdir(), "ducter-place-computers-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const git = (cwd: string, ...a: string[]) => Bun.spawnSync(["git", "-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...a]);
function repo(name: string, remote = `https://github.com/k/${name}.git`): string {
  const p = join(dir, name);
  mkdirSync(p, { recursive: true });
  git(p, "init", "-q", "-b", "main");
  git(p, "commit", "-q", "--allow-empty", "-m", "x");
  git(p, "remote", "add", "origin", remote);
  return p;
}
const at = (device: string, repoPath: string): Place => ({ kind: "repo", device, repoPath });
type Worker = { id: string; name: string; online: boolean };
type Folder = { remote: string } | { gone: true };

/** A home "mac" with tasks at `used`, newest first; `there` is what the other computers say of a folder. */
function home(used: Place[], pick: (folders: readonly PlaceFolder[], computers: readonly string[]) => PlaceReadAnswer | undefined, workers: Worker[] = [], there: Record<string, Folder> = {}) {
  const cards = used.map((place, i) => ({ taskId: `t${i}`, title: `t${i}`, place, openedAt: `2026-12-${30 - i}` }));
  const opened: { place?: Place; placeBy?: string; placeGone?: string; placing?: Promise<{ place: Place; gone?: string } | undefined> }[] = [];
  const saw: { folders: readonly PlaceFolder[]; computers: readonly string[] }[] = [];
  const d = {
    log: { read: () => [], append: () => ({}) },
    tasks: { list: () => cards, get: (id: string) => cards.find((c) => c.taskId === id) },
    runner: () => ({ openTask: async (i: (typeof opened)[number]) => (opened.push(i), { ...cards[0], taskId: "new", place: i.place }) }),
    persona: { id: "default" },
    dataDir: dir,
    settings: { get: () => ({}) },
    found: { get: async () => [], folder: () => undefined },
    readPlace: async (_w: string, folders: readonly PlaceFolder[], computers: readonly string[] = []) => (saw.push({ folders, computers }), pick(folders, computers)),
    ...(workers.length
      ? {
          computers: {
            homeName: () => "mac",
            nameOf: (x: string) => (x === "local" ? "mac" : workers.find((w) => w.id === x || w.name === x)?.name),
            workers: () => workers,
            folderInfo: async (_dev: string, path: string) => ((f) => (!f || "gone" in f ? { exists: false } : { exists: true, kind: "repo", root: path, remote: f.remote, branches: ["main"], defaultBranch: "main" }))(there[path]),
          },
        }
      : {}),
  } as unknown as NewTaskDeps;
  return { d, opened, saw, start: (more: Partial<NewTaskInput> = {}) => openYourTask(d, { words: "fix the tests", find: true, ...more } as NewTaskInput) };
}
const haswell: Worker = { id: "w1", name: "haswell", online: true };
const FAR = { "/home/k/mem": { remote: "github.com/k/mem" } };

test("one project on two computers: the reader sees both, and a computer their words name wins", async () => {
  const mem = repo("mem");
  const h = home([at("local", mem), at("w1", "/home/k/mem")], (f, c) => ({ folder: f[0]!, ...(c.includes("haswell") ? { computer: "haswell" } : {}) }), [haswell], FAR);
  expect(await placeOfWords(h.d, "fix the tests of mem on haswell")).toMatchObject({ place: at("w1", "/home/k/mem"), computer: "haswell" });
  expect(h.saw[0]!.computers).toEqual(["mac", "haswell"]);
  expect(h.saw[0]!.folders.map((f) => [f.name, f.on])).toEqual([["mem", ["mac", "haswell"]]]);
});

test("no computer in the words: where they last worked themselves, but never one that can't be reached while another can", async () => {
  const mem = repo("mem2", "https://github.com/k/mem.git");
  const used = [at("w1", "/home/k/mem"), at("local", mem)];
  expect((await placeOfWords(home(used, (f) => ({ folder: f[0]! }), [haswell], FAR).d, "mem"))?.place).toEqual(used[0]!);
  expect((await placeOfWords(home(used, (f) => ({ folder: f[0]! }), [{ ...haswell, online: false }], FAR).d, "mem"))?.place).toEqual(used[1]!);
});

test("the computer they name has no copy of it: the task goes there without a folder, never into another computer's copy", async () => {
  const mem = repo("mem3");
  const h = home([at("local", mem)], (f) => ({ folder: f[0]!, computer: "haswell" }), [haswell]);
  expect((await placeOfWords(h.d, "mem3 on haswell"))?.place).toEqual({ kind: "none", device: "w1" });
  await h.start({ words: "mem3 on haswell" });
  expect(h.opened[0]).toMatchObject({ place: { kind: "none", device: "w1" } });
  expect(h.opened[0]!.placeBy).toBeUndefined();
});

test("a computer picked by hand is the only one read", async () => {
  const mem = repo("mem4");
  const h = home([at("local", mem), at("w1", "/home/k/mem")], (f) => ({ folder: f[0]! }), [haswell], { "/home/k/mem": { remote: "github.com/k/mem4" } });
  expect((await placeOfWords(h.d, "mem4 on haswell", "local"))?.place).toEqual(at("local", mem));
  expect(h.saw[0]!.computers).toEqual([]);
});

test("the question: computers are told of only when there are several, and one counts only by words that name it", () => {
  const folders: PlaceFolder[] = [{ name: "choir", path: "/h/choir", place: { kind: "folder", device: "local", path: "/h/choir" }, on: ["mac", "haswell"] }];
  const one = placeQuestion("tidy choir", folders);
  expect(one.state).not.toContain("computers");
  expect(one.options.map((o) => o.id)).toEqual(["f1", "none"]);
  const two = placeQuestion("tidy choir on haswell", folders, ["mac", "haswell"]);
  expect(two.state).toContain("c2: haswell");
  expect(two.state).toContain("f1: choir (/h/choir) on mac, haswell");
  expect(two.options.map((o) => o.id)).toEqual(["f1", "f1_c1", "f1_c2", "none"]);
  const says = (a: object) => two.pickOf!({ words: "choir", pick: "f1", ...a });
  expect(says({ computer: "c2", computerWords: "on haswell" })).toBe("f1_c2");
  expect(says({ computer: "c1", computerWords: "mac" })).toBe("f1"); // not what they said
  expect(says({ computer: "c2" })).toBe("f1");
});

test("a folder only a quoted line names is not where they said to work", () => {
  const folders: PlaceFolder[] = [{ name: "choir", path: "/h/choir", place: { kind: "folder", device: "local", path: "/h/choir" } }];
  const q = placeQuestion("> can you push it to choir?\nwrite Ann a kind no", folders);
  expect(q.pickOf!({ words: "choir", pick: "f1" })).toBe("none");
});

test("the read's answer: folder and computer, nothing for one off the list", async () => {
  const f: PlaceFolder[] = [{ name: "a", path: "/a", place: { kind: "folder", device: "local", path: "/a" }, on: ["mac"] }];
  const read = (pick: string) => createPlaceRead(async (_q: DecideQuestion) => ({ pick, backend: "model" as const, ms: 1 }))("a", f, ["mac", "haswell"]);
  expect(await read("f1_c2")).toEqual({ folder: f[0]!, computer: "haswell" });
  expect(await read("f1")).toEqual({ folder: f[0]! });
  expect(await read("f9_c1")).toBeUndefined();
});

test("a folder that isn't there any more never refuses Start: not offered to the reader, and one picked goes on without, saying which", async () => {
  const lost = repo("lost");
  rmSync(lost, { recursive: true });
  const h = home([at("local", lost), at("w1", "/home/k/old")], (f) => f[0] && { folder: f[0] }, [haswell], { "/home/k/old": { gone: true } });
  await h.start();
  expect(h.saw[0]!.folders.map((f) => f.name)).toEqual(["old"]);
  expect(h.opened[0]).toMatchObject({ place: { kind: "none", device: "w1" }, placeGone: "old" });
  for (const place of [at("local", lost), at("w1", "/home/k/old")]) expect(await h.start({ find: undefined, place })).toMatchObject({ ok: true });
  expect(h.opened.slice(1).map((o) => [o.place, o.placeGone, o.placeBy])).toEqual([
    [{ kind: "none" }, "lost", undefined],
    [{ kind: "none", device: "w1" }, "old", undefined],
  ]);
});

test("options still list what was used, so nothing they know vanishes", async () => {
  const mem = repo("mem5");
  expect((await newTaskOptions(home([at("local", mem)], () => undefined).d)).places.map((p) => p.name)).toEqual(["mem5", ""]);
});
