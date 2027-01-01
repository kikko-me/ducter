// D1303: the whole loop through the runner and a real home: what a finished task leaves goes by itself when nobody was given it,
// everything that was handed over or may still be needed stays, what stays is said once to whoever can act, and a task that
// goes on hears what went.
import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import type { HarnessEvent, HarnessPort, HarnessSession } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../../core/src/core.ts";
import { savedCopies, tidyCopies } from "../src/copy-tidy.ts";
import { createDiskBooks } from "../src/disk-account.ts";
import { notOursWords } from "../src/disk-room.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";

const DAY = 24 * 3600_000;
const MB = 1024 ** 2;
const GB = 1024 ** 3;
let dir = "";
let stops: (() => unknown)[] = [];
beforeEach(() => void (dir = realpathSync(mkdtempSync(join(tmpdir(), "disk-lasts-")))));
afterEach(async () => {
  setSystemTime();
  for (const s of stops.splice(0)) await s();
  rmSync(dir, { recursive: true, force: true });
});
const posix = process.platform === "win32" ? test.skip : test;
const sent: string[] = [];
const idle = (): HarnessPort => ({
  async start(): Promise<HarnessSession> {
    let wake: (() => void) | undefined;
    let done = false;
    return {
      id: "s1", canSteer: true, busy: () => false, send: async (t: string) => void sent.push(t), interrupt: async () => {}, close: async () => void ((done = true), wake?.()),
      events: () => ({ async *[Symbol.asyncIterator](): AsyncGenerator<HarnessEvent> { while (!done) await new Promise<void>((r) => (wake = r)); } }),
    } as unknown as HarnessSession;
  },
  available: async () => [],
});

posix("big files of tasks long over: the one nobody was given goes a sweep after it was written down; every other stays, and the task hears it", async () => {
  sent.length = 0;
  const data = join(dir, "data");
  // The files are made now, which their own dates say however old they are made to look: the whole computer's clock goes on instead.
  const began = Date.now();
  let clock = began;
  const core = startCore({ dataDir: data, port: 0, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true }], kind: async () => "laptop" } });
  core.setPartner({ onTrigger: () => {} });
  registerTaskTools(core, {});
  const names = ["free", "told", "shown", "asked", "pinned", "source", "next", "used", "live"];
  const ids = [...names];
  const runner = createRunner(core, { harness: idle(), newId: () => ids.shift()!, archiveSweepMs: 0, parkIdleMs: 0, now: () => new Date(clock) });
  core.setRunner(runner);
  stops.push(() => runner.dispose(), () => core.stop());
  const file = (t: string) => join(data, "scratch", t, `made-${t}`, t === "free" ? "zq81.qcow" : `${t}-w.bin`);
  for (const t of names) {
    await runner.openTask({ persona: "default", title: `Work ${t}`, brief: t === "next" ? "Carry on from what task source made." : "Build it.", place: { kind: "none" } });
    await runner.whenStarted(t);
    mkdirSync(dirname(file(t)), { recursive: true });
    writeFileSync(file(t), Buffer.alloc(51 * MB, 1));
  }
  const step = (t: string, output: string) => core.log.append({ stream: `task:${t}`, origin: "task", kind: "task_event", body: { taskId: t, role: "tool", tool: { name: "Bash", input: { command: "ls" }, output } } });
  step("free", `made-free/zq81.qcow`); // its own step isn't a hand-over
  core.log.append({ stream: "task:told", origin: "task", kind: "task_event", body: { taskId: "told", role: "assistant", text: "The image is made-told/told-w.bin." } });
  core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "It's in shown-w.bin on your Mac." } });
  core.log.append({ stream: "task:live", origin: "partner", kind: "task_event", body: { taskId: "live", role: "user", from: "partner", text: "Take the files in scratch/asked when you need them." } });
  step("live", `cp ${join(data, "scratch/used/made-used")} .`);
  const hold = core.tidyHold!;
  (core as { tidyHold?: unknown }).tidyHold = (id: string) => (id === "pinned" ? "pinned" : hold(id));
  for (const t of names) if (t !== "live" && t !== "next") core.tasks.setState(t, "done", "parked");
  const at = (ms: number) => setSystemTime(new Date((clock = began + ms)));
  at(9 * DAY);
  await runner.sweepArchive();
  expect(names.filter((t) => !existsSync(file(t)))).toEqual([]); // only written down
  at(9 * DAY + 7 * 3600_000);
  (core as { deviceLook?: (id: string) => unknown }).deviceLook = () => ({ diskFree: 20 * GB, diskTotal: 937 * GB });
  expect(Object.keys(JSON.parse(await Bun.file(join(data, "tidy-book.json")).text()).plans)).toEqual(["file:free/made-free/zq81.qcow"]);
  await runner.diskLook();
  expect(names.filter((t) => !existsSync(file(t)))).toEqual(["free"]);
  const went = core.log.read({ stream: "task:free", kinds: ["task_event"], has: ["leftGone"] });
  expect(went.map((e) => (e.body as Bodies["task_event"]).raw)).toEqual([{ leftGone: "made-free/zq81.qcow", bytes: 51 * MB }]);
  await runner.send("free", "One more thing.");
  while (!sent.some((s) => s.includes("One more thing."))) await Bun.sleep(1);
  expect(sent.find((s) => s.includes("One more thing."))).toContain("- made-free/zq81.qcow (51 MB)");
}, 60_000);

posix("saved work past its 90 days: of a task long over it goes; of one still going, and of one this home doesn't know, it stays", async () => {
  const data = join(dir, "data");
  const began = Date.now();
  let clock = began;
  const core = startCore({ dataDir: data, port: 0, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true }], kind: async () => "laptop" } });
  core.setPartner({ onTrigger: () => {} });
  registerTaskTools(core, {});
  const ids = ["over", "going"];
  const runner = createRunner(core, { harness: idle(), newId: () => ids.shift()!, archiveSweepMs: 0, parkIdleMs: 0, now: () => new Date(clock) });
  core.setRunner(runner);
  stops.push(() => runner.dispose(), () => core.stop());
  for (const t of ["over", "going"]) {
    await runner.openTask({ persona: "default", title: `Work ${t}`, brief: "Build it.", place: { kind: "none" } });
    await runner.whenStarted(t);
  }
  const git = (at: string, ...a: string[]) => expect(Bun.spawnSync(["git", "-C", at, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a]).exitCode).toBe(0);
  for (const t of ["over", "going", "ghost"]) {
    const at = join(data, "scratch", t, "app");
    mkdirSync(at, { recursive: true });
    git(at, "init", "-q", "-b", "main");
    writeFileSync(join(at, "a.txt"), `${t}\n`);
    git(at, "add", "."), git(at, "commit", "-qm", "mine");
  }
  core.tasks.setState("over", "done", "parked");
  await tidyCopies(data, { now: began + 9 * DAY, used: async () => [] });
  const saves = await savedCopies(data);
  expect(saves.map((s) => s.task).sort()).toEqual(["ghost", "going", "over"]);
  // A computer that was on all the while, and saw each of them the day it was saved.
  const seen = began + 9 * DAY;
  writeFileSync(join(data, "tidy-book.json"), JSON.stringify({ clock: { at: began + 101 * DAY - 3600_000, since: seen }, saw: Object.fromEntries(saves.map((s) => [s.id, seen])) }));
  for (const ms of [101 * DAY, 101 * DAY + 7 * 3600_000]) {
    setSystemTime(new Date((clock = began + ms)));
    await runner.sweepArchive();
  }
  expect((await savedCopies(data)).map((s) => s.task).sort()).toEqual(["ghost", "going"]);
}, 60_000);

const books = (o: { now: () => number; dataDir?: string }) =>
  createDiskBooks({ log: silent(), over: () => true, ended: () => [], going: () => false, endedAt: () => 2 * DAY, went: () => {}, ...o });
/** A Log in which each task began on the first day and nothing else was ever said. */
const silent = () => ({ head: () => 1, words: () => [], read: (q: { limit?: number }) => (q.limit === 1 ? [{ seq: 1, ts: new Date(0).toISOString(), kind: "task_open", body: {} }] : []) }) as never;
const copy = (path: string, o: object = {}) => ({ task: "t1", path, bytes: 2 * GB, keep: "too_big" as const, since: new Date(0).toISOString(), ...o });

test("what has stayed a week comes up once a week, across a restart: to its task while it goes on, else to the partner; what only waits for another is not said", async () => {
  let clock = 6 * DAY;
  let b = books({ now: () => clock, dataDir: dir });
  const tell: string[] = [];
  const round = async (stays: object[]) => {
    const a = await b.account({ device: "w", name: "box", sizes: [{ task: "t1", bytes: 10 * GB, outside: GB, loose: GB, big: [] }], copies: { looked: 3, gone: [], kept: {}, bytes: 0, copyBytes: 5 * GB, savedBytes: GB, stays } as never, rows: [] });
    return [a, b.news(a, (s) => s.path === "/live" && !!tell.push(s.path)).map((s) => s.path)] as const;
  };
  const stays = [copy("/big"), copy("/live"), copy("/lender", { keep: "depended_on", follows: true }), copy("/open", { keep: "in_use" })];
  const [a, none] = await round(stays);
  expect(a).toMatchObject({ scratch: 9 * GB, copies: 5 * GB, loose: GB, builds: 3 * GB, trees: GB, saved: GB });
  expect(none).toEqual([]); // six days
  clock = 7 * DAY;
  expect((await round([copy("/small", { bytes: GB / 2 })]))[1]).toEqual([]); // not worth a word
  expect((await round(stays))[1]).toEqual(["/big"]);
  expect(tell).toEqual(["/live"]);
  clock = 13 * DAY;
  b = books({ now: () => clock, dataDir: dir });
  expect((await round(stays))[1]).toEqual([]);
  clock = 14 * DAY;
  expect((await round(stays))[1]).toEqual(["/big"]);
});

test("the line of a day: what Ducter takes, what goes, what stays and since when; once a day", async () => {
  const said: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => void said.push(a.join(" "));
  try {
    const b = books({ now: () => 9 * DAY, dataDir: dir });
    const a = await b.account({ device: "w", name: "box", free: 20 * GB, total: 150 * GB, copies: { looked: 1, gone: [], kept: {}, bytes: 0, link: true, stays: [copy("/big")] }, rows: [{ taskId: "t2", title: "x", device: "w", path: "/wt", bytes: GB, verdict: { tidy: false, keep: "uncommitted" }, finishedAt: 2 * DAY }] });
    b.say(a), b.say(a);
  } finally {
    console.warn = warn;
  }
  expect(said.length).toBe(1);
  for (const w of ["[disk] box: 20 GB free of 150 GB", "stays: too_big 1 (2.0 GB), uncommitted 1 (1.0 GB), the longest since 1970-01-01", "a link to somewhere else"]) expect(said[0]).toContain(w);
});

test("one way to turn clearing off: plan only names containers and files, off asks nothing; on, a container goes the sweep after it was named, and saved work is in the account", async () => {
  const b = books({ now: () => 9 * DAY, dataDir: dir });
  const asked: object[] = [];
  const box = { id: "c1", name: "db", task: "t1", bytes: GB, created: new Date(DAY).toISOString() };
  const ops = { leftTidy: async (a: object) => (asked.push(a), { would: [], gone: [], kept: {}, boxes: (a as { boxes?: string[] }).boxes?.length ? [] : [box] }) };
  for (const mode of ["off", "plan", "plan", "on", "on"] as const) await b.left("w", "box", ops, [], mode);
  expect(asked).toEqual([
    { files: [], ended: [], plan: true },
    { files: [], ended: [], plan: true },
    { files: [], ended: [], boxes: [] },
    { files: [], ended: [], boxes: ["c1"] },
  ]);
  const from = new Date(90 * DAY).toISOString();
  const a = await b.account({ device: "w", name: "box", sizes: [], copies: { looked: 1, gone: [], kept: {}, bytes: 0, savedBytes: 2 * GB, savedGoes: { n: 3, bytes: GB, from } } as never, rows: [] });
  expect([a.saved, a.goes]).toEqual([2 * GB, [{ what: "saved", n: 3, bytes: GB, from }]]);
});

test("a Log that came back from an older copy: what a task left that may have gone on since stays, its files and its containers", async () => {
  const now = 40 * DAY;
  const file = (path: string, at: number) => ({ path, bytes: GB, size: GB, ino: 1, mtimeMs: at, newest: at, idleMs: now - at, beside: [path] });
  const box = { id: "c1", name: "db", task: "t1", bytes: 1, created: new Date(DAY).toISOString() };
  const asked = async (big: object[], o: object = {}) => {
    const b = books({ now: () => now, dataDir: dir, ...o });
    let last: { files: unknown[]; boxes?: string[] } = { files: [] };
    for (let i = 0; i < 2; i++) await b.left("w", "box", { leftTidy: async (a: never) => ((last = a), { would: [], gone: [], kept: {}, boxes: [box] }) } as never, [{ task: "t1", bytes: GB, big }] as never, "on");
    rmSync(join(dir, "disk-account.json"), { force: true });
    return [last.files.length, last.boxes?.length];
  };
  expect(await asked([file("old.bin", DAY)])).toEqual([1, 1]);
  expect(await asked([file("old.bin", DAY), file("since.bin", 20 * DAY)])).toEqual([0, 0]); // made after its end: it went on, and may have named both
  expect(await asked([file("old.bin", DAY), file("now.bin", now)])).toEqual([0, 0]);
  expect(await asked([file("old.bin", DAY)], { lostUpTo: () => 1 })).toEqual([0, 0]); // nothing newer, and still nobody knows
});

test("one folder that keeps a whole computer from clearing comes up after a day, however small, to its task or to the partner, and then once a week", async () => {
  let clock = DAY - 1;
  const stop = { path: "/s/t1/bad", task: "t1", why: "can't be read: EACCES", n: 103, bytes: 9 * GB, since: new Date(0).toISOString() };
  const b = () => books({ now: () => clock, dataDir: dir });
  const round = async (task = false) => {
    const a = await b().account({ device: "w", name: "box", sizes: [], copies: { looked: 104, gone: [], kept: {}, bytes: 0, stopped: [stop], stays: [copy("/lender", { keep: "depended_on", follows: true })] } as never, rows: [] });
    return b().news(a, () => task).map((s) => [s.path, s.stops, s.why]);
  };
  expect(await round()).toEqual([]);
  clock = DAY;
  expect(await round()).toEqual([["/s/t1/bad", 103, expect.stringContaining("EACCES; until then 103 copies here stay")]]);
  clock = 7 * DAY;
  expect(await round()).toEqual([]);
  clock = 8 * DAY;
  expect(await round(true)).toEqual([]); // its task heard it
  clock = 14 * DAY;
  expect(await round()).toEqual([]);
  clock = 15 * DAY;
  expect((await round()).length).toBe(1);
});

test("folders a container left as another user: the person hears it once, after a week, with the one line that hands them back", async () => {
  let clock = 6 * DAY;
  const paths = (o: object[]) => books({ now: () => clock, dataDir: dir }).account({ device: "w", name: "box", sizes: [], copies: { looked: 1, gone: [], kept: {}, bytes: 0, stays: o } as never, rows: [] });
  const b = () => books({ now: () => clock, dataDir: dir });
  const db = copy("/s/it's db", { keep: "unreadable", giveTo: "me" });
  const round = async (...o: object[]) => ((a) => [b().notOurs(a).map((s) => s.path), b().news(a, () => false).map((s) => s.path)])(await paths(o));
  expect(await round(db)).toEqual([[], []]);
  clock = 7 * DAY;
  expect(await round(copy("/small", { giveTo: "me", bytes: GB / 2 }))).toEqual([[], []]);
  expect(await round(db, copy("/big"))).toEqual([["/s/it's db"], ["/big"]]); // the partner isn't asked to do what it can't
  clock = 30 * DAY;
  expect((await round(db))[0]).toEqual([]);
  expect((await round(db, copy("/new", { giveTo: "me" })))[0]).toEqual(["/new"]);
  for (const lang of ["zh", "en"]) expect(notOursWords(lang, { name: "box", to: "o'me", paths: ["/s/it's db", "/new"], bytes: 3 * GB })).toContain(`\`\`\`sh\nsudo chown -R 'o'\\''me' '/s/it'\\''s db' '/new'\n\`\`\``);
});
