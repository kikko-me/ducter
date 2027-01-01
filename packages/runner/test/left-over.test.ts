// D1303: whether the Log names what a finished task left, read from a real Log as the home keeps it. A file goes for good on a
// "no" here, so each way of handing one over that a first version missed has its line.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { openLog } from "../../core/src/log.ts";
import { createDiskBooks } from "../src/disk-account.ts";
import { scratchNote } from "../src/scratch-size.ts";
import { type Asked, endsAtFolder, readNames, type Visits } from "../src/left-over.ts";

const MB = 1024 ** 2;
const DAY = 24 * 3600_000;
let d = "";
let log: ReturnType<typeof openLog>;
beforeEach(() => {
  d = realpathSync(mkdtempSync(join(tmpdir(), "left-over-")));
  log = openLog({ path: join(d, "log.db"), persona: "default" });
});
afterEach(() => (log.close(), rmSync(d, { recursive: true, force: true })));
const task = (id: string, body: object, kind = "task_event") => log.append({ stream: `task:${id}`, origin: "task", kind, body: { taskId: id, ...body } } as never);
const said = (text: string, id = "t1") => task(id, { role: "assistant", text });
const step = (id: string, output: string) => task(id, { role: "tool", tool: { name: "Bash", input: { command: "ls" }, output } });
const partner = (text: string) => log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text } } as never);
const visits = (): Visits => ({ upto: 1, by: {} });
const named = async (name: string, v = visits()) => {
  const t: Asked = { task: "t1", name, upto: 1 };
  expect(await readNames(log as LogStore, [t], v, (id) => id === "t1")).toBe(true);
  return !!t.named;
};

test("whoever names it, and however it is written: it stays; the agent's own steps name nothing", async () => {
  const F = "release/Shop.dmg";
  step("t1", `made ${F}`);
  partner("How is the weather?");
  expect(await named(F)).toBe(false);
  const ways: [string, () => unknown, string?][] = [
    ["its folder by the full path, no slash at the end", () => said("Everything is in /home/me/.ducter/scratch/t1/release")],
    ["the whole scratch", () => said("The installers are in /home/me/.ducter/scratch/t1, open them from there.")],
    ["the folder in words", () => said("The build is in the `release` folder.")],
    ["without its ending", () => said("The Shop disk image is built: Shop (arm64).")],
    ["the partner, a folder with a slash", () => partner("It's all in out/release/ on your Mac.")],
    ["the partner, a pattern", () => partner("Both *.dmg files are ready.")],
    ["a link's %20", () => partner("Here: [the image](release/My%20Shop.dmg)"), "release/My Shop.dmg"],
    ["other case", () => partner("shop.dmg is ready")],
    ["another way to write é", () => partner("r\u00e9sultat.dmg is ready"), "release/re\u0301sultat.dmg"],
    ["a report", () => task("t1", { text: "See Shop.dmg" }, "report")],
    ["another task was sent to the folder", () => task("t2", { role: "user", from: "partner", text: "Take what you need from scratch/t1/sub." })],
  ];
  for (const [what, say, name] of ways) {
    const from = log.head() + 1;
    say();
    const t: Asked = { task: "t1", name: name ?? F, upto: from };
    await readNames(log as LogStore, [t], visits(), () => true);
    expect([what, t.named]).toEqual([what, true]);
  }
});

test("what Ducter itself told the task of its scratch names nothing; words around it do, and so does anybody quoting it", async () => {
  const note = scratchNote({ task: "t1", bytes: 9e9, loose: 9e9, big: [{ path: "release/Shop.dmg", bytes: 5e9, size: 5e9, idleMs: DAY, mtimeMs: 0, newest: 0, ino: 1 }] }, "box", 2e10);
  const F = "release/Shop.dmg";
  task("t1", { role: "user", text: `${note}\n\nHow is it going?` });
  expect(await named(F)).toBe(false);
  for (const say of [() => task("t1", { role: "user", text: `${note}\n\nSend me Shop.dmg.` }), () => task("t1", { role: "user", text: `[Ducter] Your scratch folder on box: Shop.dmg is for me.\n${note}` }), () => partner(note)]) {
    const t: Asked = { task: "t1", name: F, upto: log.head() + 1 };
    say();
    await readNames(log as LogStore, [t], visits(), () => true);
    expect(t.named).toBe(true);
  }
});

test("whatever its own task, or the conversation, says of a list, a range or the parts keeps all of them: one word of its name, or any other name in its folder", async () => {
  const from = { text: "", name: "", beside: [] as string[] };
  const says = async (o: Partial<typeof from>, by: (w: string) => unknown = said) => {
    const upto = log.head() + 1;
    by(o.text!);
    const t: Asked = { task: "t1", name: o.name!, beside: o.beside ?? [], upto };
    await readNames(log as LogStore, [t], visits(), () => true);
    return !!t.named;
  };
  const clips = ["clip-1.mp4", "clip-3.mp4"];
  for (const [text, name, beside] of [
    ["Done: clip-{1,2}.mp4", "clip-2.mp4", clips], ["Done: clip-[1-2].mp4", "clip-2.mp4", clips], ["clip-1.mp4 to clip-3.mp4", "clip-2.mp4", clips], ["clip-1…3.mp4", "clip-2.mp4", clips],
    ["录屏在 clip-1.mp4 到 clip-3.mp4", "clip-2.mp4", clips], ["Ready: demo\\_final\\_v2.mp4", "demo_final_v2.mp4"], ['<a href="x">Tom &amp; Ann.mov</a>', "Tom & Ann.mov"], ["It is T&#111;m.mov", "Tom.mov"],
    ["All 3 episodes are there as ep-N.mp4 (N = 1, 2, 3)", "ep-2.mp4"], ["backup.tar.gz.part-aa and the following parts", "backup.tar.gz.part-ab"], ["Import the VM: vm.vmdk", "vm-s001.vmdk"],
    ["open the 录屏 now", "录屏二.mov"], ["notes.txt says which one", "q7.bin", ["notes.txt"]], ["Done.", "0001.7z"],
  ] as [string, string, string[]?][]) for (const by of [said, partner]) expect([text, await says({ text, name, beside }, by)]).toEqual([text, true]);
  expect(await says({ text: "The release is ready.", name: "x/qz81.bin", beside: ["qz82.bin"] })).toBe(false);
  expect(await says({ text: "The qz archive", name: "x/qz81.bin" }, (w) => said(w, "t2"))).toBe(false); // another task's words, which have nothing to do with it
});

test("another task's agent that was in this one's scratch is known, and words that end at a folder are", async () => {
  step("t2", "cp /x/scratch/t1/a.bin .");
  const v = visits();
  await named("b.bin", v);
  expect(v.by).toEqual({ t1: ["t2"] });
  expect(endsAtFolder(log as LogStore, "t1")).toBe(false);
  said("All of it lies in the results folder.");
  expect(endsAtFolder(log as LogStore, "t1")).toBe(true);
  said("Done.");
  expect(endsAtFolder(log as LogStore, "t1")).toBe(false);
});

test("named once is named for good, whatever its inode is now; another file in its place is asked about from the task's start; a container by its name", async () => {
  task("t1", {}, "task_open");
  said("Shop.dmg is ready, and your data is loaded into the container shop-db. Start it with `docker start shop-db`.");
  const now = Date.now() + 9 * DAY;
  const asks: { files: { path: string }[]; boxes?: string[] }[] = [];
  const made = new Date().toISOString();
  const ops = { leftTidy: async (a: unknown) => (asks.push(a as never), { would: [], gone: [], kept: {}, boxes: [{ id: "abcdef012345", name: "shop-db", task: "t1", bytes: 5, created: made }, { id: "0123456789ab", name: "tmp_1", task: "t1", bytes: 5, created: made }, { id: "ba9876543210", name: "tmp_2", task: "t1", bytes: 5, created: new Date(now - DAY).toISOString() }] }) };
  const b = createDiskBooks({ dataDir: d, log: log as LogStore, now: () => now, over: () => true, ended: () => ["t1"], going: () => false, endedAt: () => Date.now(), went: () => {} });
  const file = (path: string, ino: number) => ({ path, bytes: 60 * MB, size: 60 * MB, mtimeMs: 1, idleMs: 9 * DAY, ino, beside: [] });
  const left = (ino: number) => b.left("local", "here", ops as never, [{ task: "t1", bytes: 1, big: [file("x/Shop.dmg", ino), file("y/Notes.iso", ino + 1)] }] as never, "on");
  await left(1);
  await left(50); // moved, or restored from a backup
  expect(asks.map((a) => a.files.map((f) => f.path))).toEqual([["y/Notes.iso"], ["y/Notes.iso"]]);
  // One was handed over by name, one was made after its task had ended: only the third may go.
  expect(asks.map((a) => a.boxes)).toEqual([[], ["0123456789ab"]]);
  said("The iso is the better one.");
  await left(50);
  expect(asks.at(-1)!.files).toEqual([]);
});

test("one big file that is named keeps the others in its folder, and a folder too full to ask about keeps all of its", async () => {
  task("t1", {}, "task_open");
  said("film-a.iso is the one.", "t2");
  const asks: string[][] = [];
  const ops = { leftTidy: async (a: { files: { path: string }[] }) => (asks.push(a.files.map((f) => f.path)), { would: [], gone: [], kept: {}, boxes: [] }) };
  const b = createDiskBooks({ dataDir: d, log: log as LogStore, now: () => Date.now() + 9 * DAY, over: () => true, ended: () => ["t1"], going: () => false, endedAt: () => Date.now(), went: () => {} });
  let ino = 1;
  const file = (path: string, beside?: string[]) => ({ path, bytes: 60 * MB, size: 60 * MB, mtimeMs: 1, idleMs: 9 * DAY, ino: ino++, beside });
  await b.left("local", "here", ops as never, [{ task: "t1", bytes: 1, big: [file("x/film-a.iso", ["zq.bin"]), file("x/zq.bin", ["film-a.iso"]), file("y/zq1.bin"), file("y/zq2.bin", []), file("z/zq3.bin", [])] }] as never, "on");
  expect(asks).toEqual([["z/zq3.bin"]]);
});

// About 3 s: 150 files with 199 names beside each. What it catches: names compared for each file, in one go, stood the home still for seconds.
test("a folder full of names is compared once for all its files, and the home goes on every 50 ms", async () => {
  for (let i = 0; i < 1000; i++) said(`${i} we looked at it and wrote more, with a path like src/index.ts and numbers 12 34 `.repeat(8));
  const beside = Array.from({ length: 199 }, (_, i) => `frame-capture-${i}.qoi`);
  const things: Asked[] = Array.from({ length: 150 }, (_, i) => ({ task: "t1", name: `out/zq${i}.qoi`, beside, upto: 1 }));
  let worst = 0, last = performance.now();
  const seen = setInterval(() => ((worst = Math.max(worst, performance.now() - last)), (last = performance.now())), 1);
  await readNames(log as LogStore, things, visits(), () => true);
  clearInterval(seen);
  expect(things.every((t) => !t.named)).toBe(true);
  expect(worst).toBeLessThan(1000);
});

// About 2 s: 60,000 events of 2 KB. What it catches: a read of the whole Log in one go holds up every screen and every task.
test("a long Log is read in short stretches: the home goes on in between", async () => {
  const pad = "lorem ipsum dolor sit amet ".repeat(75);
  const { Database } = await import("bun:sqlite");
  const db = new Database(join(d, "log.db"));
  const q = db.prepare("INSERT INTO events (ts, persona, stream, origin, kind, body) VALUES (?,?,?,?,?,?)");
  db.transaction(() => {
    for (let i = 0; i < 60_000; i++) q.run(new Date().toISOString(), "default", `task:t${i % 300}`, "task", "task_event", JSON.stringify({ taskId: `t${i % 300}`, role: i % 20 ? "tool" : "assistant", text: pad + i }));
  })();
  db.close();
  log.close();
  log = openLog({ path: join(d, "log.db"), persona: "default" });
  let turns = 0;
  const tick = setInterval(() => turns++, 0);
  const things: Asked[] = Array.from({ length: 20 }, (_, i) => ({ task: "t7", name: `out/none-${i}.bin`, upto: 1 }));
  expect(await readNames(log as LogStore, things, visits(), () => false)).toBe(true);
  clearInterval(tick);
  expect([things.filter((t) => t.named).length, turns >= 55]).toEqual([0, true]);
}, 60_000);
