// D1212 (design/backup.md): backups with real processes. What only this catches: a night's own process that outlives the
// Ducter that started it, a kill between two things that must hold together (a place's key and the settings here, a
// piece and the list that names it), two Ducters at one place in the same moment, and a whole one lost and started
// again elsewhere from the command line. The rules in one process: core/test/backup-home.test.ts and backup-door.test.ts.
// The whole way there and back, and a kill before the last write of a night and of a restore, run every time (some 10 s,
// real starts). A kill before every single thing asked of the place runs where this code changes and for a release
// (.github/workflows/ci.yml, "link faults"), and here with LINK_FAULTS=all.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { BackupVerb, BackupView } from "@ducter/protocol/src/backup.ts";
import { bringBack, lookBack } from "@ducter/core/src/backup-back.ts";
import { confirmLock, type EngineOpts, newLock, readConfig, readStatus, runBackup, setUpBackup, writeConfig } from "@ducter/core/src/backup-home.ts";
import type { Job } from "@ducter/core/src/backup-job.ts";
import { openLog } from "@ducter/core/src/log.ts";
import { arrive, incomingOf, isNewHome, moveStand, settleMove } from "@ducter/core/src/move-state.ts";

const more = test.if(process.env.LINK_FAULTS === "all");
const MAIN = resolve(import.meta.dir, "../src/main.ts");
const JOB = resolve(import.meta.dir, "../../core/src/backup-job.ts");
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-01T03:00:00Z");
const places = { home: "/nonexistent", mounts: "" };
const fast: EngineOpts = { share: 1, pieceBytes: 3000, places };

let dir: string;
let env: Record<string, string>;
let n = 0;
const running = new Set<Bun.Subprocess>();
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-backup-switch-")));
  for (const d of ["home", "bin", "disk"]) mkdirSync(join(dir, d));
  for (const other of ["claude", "codex", "pi", "gemini", "nmem", "gh"]) writeFileSync(join(dir, "bin", other), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  env = { ...(process.env as Record<string, string>), HOME: join(dir, "home"), PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:/usr/bin:/bin`, SHELL: "/bin/sh", DUCTER_SCRIPTED_MODEL: "1", DUCTER_HOLDER: "off", DUCTER_MEMORY: "off", DUCTER_PUSH: "off", DUCTER_LOCALE: "en", DUCTER_SAVED_KEY: "file", DUCTER_BACKUP_DISKS: "off", NO_COLOR: "1", GH_CONFIG_DIR: join(dir, "gh") };
  for (const k of ["DUCTER_PORT", "DUCTER_DATA_DIR", "DUCTER_HOST", "NODE_ENV"]) delete env[k];
  process.env.DUCTER_SAVED_KEY = "file";
});
const here = () => Bun.spawnSync(["pgrep", "-f", dir]).stdout.toString().split("\n").filter(Boolean).map(Number);
afterEach(async () => {
  delete process.env.DUCTER_SAVED_KEY;
  for (const p of running) p.kill("SIGKILL");
  running.clear();
  for (let left = here(); left.length; await Bun.sleep(30), left = here())
    for (const pid of left)
      try {
        process.kill(pid, "SIGKILL");
      } catch {}
  rmSync(dir, { recursive: true, force: true });
}, 20_000);
async function until(what: string, ok: () => unknown, ms = 30_000) {
  for (const end = Date.now() + ms; !(await (async () => ok())().catch(() => false)); await Bun.sleep(20))
    if (Date.now() > end) throw new Error(`timed out: ${what}\n${readdirSync(dir).filter((f) => f.endsWith(".log")).map((f) => `--- ${f}\n${readFileSync(join(dir, f), "utf8").slice(-1500)}`).join("\n")}`);
}
function spawn(args: string[], stdin = ""): Bun.Subprocess & { out: () => string } {
  const log = join(dir, `p${++n}.log`);
  const p = Bun.spawn([process.execPath, ...args], { env, stdin: new Blob([stdin]), stdout: Bun.file(log), stderr: Bun.file(`${log}.err.log`) });
  running.add(p);
  void p.exited.then(() => running.delete(p));
  return Object.assign(p, { out: () => readFileSync(log, "utf8") });
}

const data = (name: string) => join(dir, name);
const disk = { folder: "" };
function say(name: string, text: string, times = 1) {
  const log = openLog({ path: join(data(name), "ducter.db"), persona: "p" });
  for (let i = 0; i < times; i++) log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `${text} ${i}` } } as never);
  log.close();
}
/** Pieces of every kind: full stretches of the Log and its open end, files small and in parts, a database. */
function home(name: string, words = "the blue door"): string {
  mkdirSync(join(data(name), "media"), { recursive: true });
  say(name, words, 40);
  writeFileSync(join(data(name), "persona.json"), JSON.stringify({ name: "Stone" }));
  writeFileSync(join(data(name), "media", "a.jpg"), Buffer.from(Array.from({ length: 7000 }, (_, i) => (i * i) & 255)));
  const db = new Database(join(data(name), "other.db"));
  db.exec("CREATE TABLE t (x); INSERT INTO t VALUES (1), (2)");
  db.close();
  return data(name);
}
const events = (folder: string) => {
  const db = new Database(join(folder, "ducter.db"));
  try {
    return db.query("SELECT * FROM events ORDER BY seq").values();
  } finally {
    db.close();
  }
};

/** One job as a process of its own that stops for good before its `nth` thing asked of the place, or says it is through. */
async function killedAt(folder: string, job: Job, nth: number, now = T0, only = ""): Promise<{ at?: string }> {
  const mark = join(dir, "reached");
  rmSync(mark, { force: true });
  const file = join(dir, `job${++n}.ts`);
  writeFileSync(
    file,
    `import { writeFileSync, renameSync } from "node:fs";
     import { doJob } from ${JSON.stringify(JOB)};
     let n = 0;
     const stop = async (what) => {
       if (!new RegExp("^" + ${JSON.stringify(only)}).test(what) || ++n !== ${nth}) return;
       writeFileSync(${JSON.stringify(mark)} + ".tmp", what);
       renameSync(${JSON.stringify(mark)} + ".tmp", ${JSON.stringify(mark)});
       await new Promise(() => setInterval(() => {}, 1000));
     };
     const r = await doJob(${JSON.stringify(folder)}, ${JSON.stringify(job)}, () => {}, { share: 1, pieceBytes: 3000, places: ${JSON.stringify(places)}, now: () => ${now}, step: stop });
     console.log(JSON.stringify(r));`,
  );
  const p = spawn(["run", file]);
  await Promise.race([p.exited, until("it is there", () => existsSync(mark))]);
  if (!existsSync(mark)) {
    expect({ code: p.exitCode, out: p.out() }).toMatchObject({ code: 0, out: expect.stringContaining('"ok":true') });
    return {};
  }
  p.kill("SIGKILL");
  await p.exited;
  return { at: readFileSync(mark, "utf8") };
}
/** Every backup the place offers can be brought back whole, and the newest is what `of` was up to some moment. */
async function whole(passphrase: string, of: string, same = true): Promise<number> {
  const at = join(dir, `back${++n}`);
  const r = await lookBack(at, disk, passphrase, fast);
  if (!r.ok) throw new Error(r.why);
  const b = await bringBack({ ...fast, dataDir: at, at: r.at, passphrase, id: r.backups[0]!.id });
  expect(b).toMatchObject({ ok: true });
  const got = events(incomingOf(at));
  if (same) expect(got).toEqual(events(of).slice(0, got.length));
  for (const older of r.backups.slice(1)) expect(await bringBack({ ...fast, dataDir: `${at}-${older.entries}`, at: r.at, passphrase, id: older.id })).toMatchObject({ ok: true });
  back = [at, ...r.backups.slice(1).map((o) => `${at}-${o.entries}`)].map(incomingOf);
  return got.length;
}
let back: string[] = [];
/** The backups last brought back in which the forgotten words still are. */
const words = () => back.filter((f) => JSON.stringify(events(f)).includes("the red door"));
const ready = async (name = "old") => {
  const folder = home(name);
  disk.folder = join(dir, "disk");
  const r = await setUpBackup(folder, disk, fast);
  if (!r.ok) throw new Error(r.why);
  return { folder, passphrase: r.passphrase! };
};

test("a night's process killed before its last write, a restore's before its last piece: nothing half is offered, the next one goes on", async () => {
  const { folder, passphrase } = await ready();
  expect(await runBackup(folder, { ...fast, now: () => T0 })).toMatchObject({ ok: true });
  say("old", "the green door");
  expect((await killedAt(folder, { do: "run" }, 1, T0 + DAY, "put m/")).at).toContain("put m/");
  expect(await whole(passphrase, folder)).toBe(40);
  expect(await runBackup(folder, { ...fast, now: () => T0 + DAY })).toMatchObject({ ok: true });
  expect(await whole(passphrase, folder)).toBe(41);
  const to = data("new");
  const r = await lookBack(to, disk, passphrase, fast);
  if (!r.ok) throw new Error(r.why);
  expect((await killedAt(to, { do: "bring", at: r.at, passphrase, id: r.backups[0]!.id }, 12)).at).toContain("get p/");
  expect([moveStand(to), existsSync(incomingOf(to))]).toEqual(["home", false]);
  expect(isNewHome(to)).toBe(true);
  expect(await bringBack({ ...fast, dataDir: to, at: r.at, passphrase, id: r.backups[0]!.id })).toMatchObject({ ok: true });
  expect(events(incomingOf(to))).toEqual(events(folder));
});

// ---------- every step ----------

more("setting a place up is killed at every step: done again it is one folder, and its passphrase opens it", async () => {
  const steps: string[] = [];
  for (let nth = 1; ; nth++) {
    const folder = home(`h${nth}`);
    disk.folder = join(dir, `disk${nth}`);
    mkdirSync(disk.folder);
    const { at } = await killedAt(folder, { do: "use", pick: disk }, nth);
    if (!at) break;
    steps.push(at);
    expect(readConfig(folder)?.on).toBeUndefined(); // it isn't on before all of it is good
    const r = await setUpBackup(folder, disk, fast);
    if (!r.ok || !r.passphrase) throw new Error(JSON.stringify(r));
    expect(readdirSync(disk.folder)).toHaveLength(1);
    expect(await runBackup(folder, fast)).toMatchObject({ ok: true });
    expect(await whole(r.passphrase, folder)).toBe(40);
  }
  expect(steps.map((x) => x.replace(/^(... key)-.*-(\d).json$/, "$1 $2").replace(/place-.*/, "place"))).toEqual(["get key 1", "put key 1", "get key 1", "get key 2", "put key 2", "get key 2", "put place", "put README.txt"]);
}, 60_000);

more("the first night is killed before each piece of every kind: the next one sends only what is missing", async () => {
  let steps = 0;
  const kinds = new Set<string>();
  const { folder, passphrase } = await ready();
  // Each try gets one thing further than the one before it, as nights that are cut short again and again do.
  for (;;) {
    const { at } = await killedAt(folder, { do: "run" }, 2, T0, "put");
    expect((await lookBack(data("x"), disk, passphrase, fast)).ok).toBe(!at);
    if (!at) break;
    kinds.add(at.slice(0, 6));
    expect(++steps).toBeLessThan(40);
  }
  expect([...kinds]).toEqual(["put p/", "put m/"]);
  expect(steps).toBeGreaterThan(5);
  expect(await whole(passphrase, folder)).toBe(40);
}, 60_000);

more("a night that forgets and clears is killed at every step: every backup there is whole each time, and what was forgotten is gone in the end", async () => {
  const { folder, passphrase } = await ready();
  const old = openLog({ path: join(folder, "ducter.db"), persona: "p" });
  old.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "Hi", first: { starts: ["the red door"] } } } as never);
  old.close();
  // Months of nights, so there is something to clear and old pieces nobody names.
  // The last ones are of the same day as the one that is killed. A list goes once what stands for it was read back, and the very last sends more than a night reads: so one goes in the killed night.
  for (const day of [0, 2, 9, 40, 42, 42.95, 42.96, 42.97, 42.98]) {
    if (day < 42.96) say("old", `night ${day}`, 5);
    writeFileSync(join(folder, "media", "changing"), `${day}`.repeat(4000));
    if (day === 42.98) for (let i = 0; i < 6; i++) writeFileSync(join(folder, "media", `more ${i}`), `${i}`.repeat(500));
    expect(await runBackup(folder, { ...fast, now: () => T0 + day * DAY })).toMatchObject({ ok: true });
  }
  const log = openLog({ path: join(folder, "ducter.db"), persona: "p" });
  log.forget!({});
  log.close();
  // Each round starts from a copy, and is to go on as the home itself: a copy that knows it is one begins anew, and clears nothing (backup-own.test.ts).
  const { ran: _, ...itself } = readConfig(folder)!;
  writeConfig(folder, itself);
  for (const f of [folder, disk.folder]) cpSync(f, `${f}.before`, { recursive: true, preserveTimestamps: true });
  const steps: string[] = [];
  for (let nth = 1; ; nth++) {
    for (const f of [folder, disk.folder]) rmSync(f, { recursive: true }), cpSync(`${f}.before`, f, { recursive: true, preserveTimestamps: true });
    const { at } = await killedAt(folder, { do: "run" }, nth, T0 + 43 * DAY, "(put|del)");
    await whole(passphrase, folder, false); // each one there, right after the kill
    if (at) expect(await runBackup(folder, { ...fast, now: () => T0 + 43 * DAY + 1000 })).toMatchObject({ ok: true });
    expect(await whole(passphrase, folder)).toBe(71);
    expect(words()).toEqual([]);
    if (!at) break;
    steps.push(at.slice(0, 5));
  }
  expect(new Set(steps)).toEqual(new Set(["put p", "put f", "put m", "del m", "del p", "del f"]));
}, 120_000);

more("a new passphrase is killed at every step: the one the person has opens it, that night and after, and another can always be made", async () => {
  const { folder, passphrase } = await ready();
  confirmLock(folder);
  expect(await runBackup(folder, fast)).toMatchObject({ ok: true });
  for (let nth = 1; ; nth++) {
    const { at } = await killedAt(folder, { do: "relock" }, nth);
    if (!at) break;
    // Its page asks for another one unless nothing had changed yet.
    if (at.startsWith("put")) expect(readConfig(folder)?.written).toBe(false);
    expect(await whole(passphrase, folder)).toBe(40);
    expect(await runBackup(folder, fast)).toMatchObject({ ok: true });
    expect(await whole(passphrase, folder)).toBe(40);
  }
  const r = await newLock(folder, fast);
  if (!r.ok) throw new Error(r.why);
  for (const x of [r.passphrase, passphrase]) expect(await whole(x, folder)).toBe(40);
  confirmLock(folder);
  expect((await killedAt(folder, { do: "settle" }, 1, T0, "del")).at).toStartWith("del key-"); // half way: the new one opens it already
  expect(await whole(r.passphrase, folder)).toBe(40);
  expect(await runBackup(folder, fast)).toMatchObject({ ok: true });
  expect(await lookBack(data("x"), disk, passphrase, fast)).toEqual({ ok: false, why: "passphrase" });
}, 60_000);

more("a new place with a new key is killed at every step: the old one goes on, and nothing of a try stays behind", async () => {
  const { folder, passphrase } = await ready();
  confirmLock(folder);
  expect(await runBackup(folder, fast)).toMatchObject({ ok: true });
  const next = { folder: join(dir, "disk2") };
  mkdirSync(next.folder);
  const steps: string[] = [];
  for (const of of [undefined, "put"] as const)
    for (let nth = 1; ; nth++) {
      const { at } = await killedAt(folder, { do: "use", pick: next, fresh: true }, nth, T0, of);
      expect(readConfig(folder)).toMatchObject({ on: { place: { name: "disk" } }, written: true });
      expect(await runBackup(folder, fast)).toMatchObject({ ok: true });
      if (!at) break;
      steps.push(at);
    }
  expect(new Set(steps.map((x) => x.replace(/^(... (key|place)).*/, "$1")))).toEqual(new Set(["put key", "get key", "put place", "put README.txt"]));
  expect(readdirSync(next.folder)).toHaveLength(1); // the last try's, which went through: the nights took the others away
  expect(await whole(passphrase, folder)).toBe(40);
  const r = await setUpBackup(folder, next, { ...fast, fresh: true });
  if (!r.ok) throw new Error(r.why);
  confirmLock(folder);
  expect(await runBackup(folder, fast)).toMatchObject({ ok: true });
  disk.folder = next.folder;
  expect(await whole(r.passphrase!, folder)).toBe(40);
  expect(await lookBack(data("x"), next, passphrase, fast)).toEqual({ ok: false, why: "passphrase" });
}, 60_000);

more("a restore is killed at every piece: the folder is as it was, nothing half is let in, and it can be done again", async () => {
  const { folder, passphrase } = await ready();
  expect(await runBackup(folder, fast)).toMatchObject({ ok: true });
  const r = await lookBack(data("new"), disk, passphrase, fast);
  if (!r.ok) throw new Error(r.why);
  for (let nth = 1; ; nth++) {
    const to = data("new");
    const { at } = await killedAt(to, { do: "bring", at: r.at, passphrase, id: r.backups[0]!.id }, nth);
    expect(existsSync(incomingOf(to))).toBe(!at);
    if (!at) break;
    expect(arrive(to)).toBe(false);
    expect(nth).toBeLessThan(60);
  }
  expect(events(incomingOf(data("new")))).toEqual(events(folder));
}, 90_000);

more("two Ducters set up and work at one place in the same moment: a folder each, and both whole", async () => {
  disk.folder = join(dir, "disk");
  const both = [home("one", "one's door"), home("two", "two's door")];
  const set = await Promise.all(both.map((f) => killedAt(f, { do: "use", pick: disk }, 99).then(() => true, () => false)));
  expect(set).toEqual([true, true]);
  await Promise.all(both.map((f) => runBackup(f, { ...fast, now: () => T0 })));
  expect(readdirSync(disk.folder)).toHaveLength(2);
  for (const f of both) {
    const again = await newLock(f, fast);
    if (!again.ok) throw new Error(again.why);
    expect(await whole(again.passphrase, f)).toBe(40);
  }
}, 60_000);

more("the disk is pulled out in the middle of a night, and put back: said, nothing made where it was, and it goes on", async () => {
  const { folder, passphrase } = await ready();
  let i = 0;
  const pull = (s: string) => void (s.startsWith("put p/") && ++i === 5 && renameSync(disk.folder, `${disk.folder}.away`));
  expect(await runBackup(folder, { ...fast, now: () => T0, step: pull })).toEqual({ ok: false, why: "not_there" });
  expect(existsSync(disk.folder)).toBe(false);
  renameSync(`${disk.folder}.away`, disk.folder);
  expect(await runBackup(folder, { ...fast, now: () => T0 + 1 })).toMatchObject({ ok: true });
  expect(await whole(passphrase, folder)).toBe(40);
});

// ---------- whole ones ----------

test("a running Ducter backs itself up, is killed in the middle and goes on; lost for good, it starts elsewhere from the command line and goes on with the same backups", async () => {
  const free = [0, 0].map(() => Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } }));
  const port = { old: free[0]!.port, new: free[1]!.port };
  for (const f of free) f.stop(true);
  type Side = keyof typeof port;
  const at = (s: Side) => `http://127.0.0.1:${port[s]}`;
  const ducter = (s: Side, args: string[], stdin?: string) => spawn([MAIN, ...args, "--port", String(port[s]), "--data-dir", data(s)], stdin);
  const run = async (s: Side, args: string[], stdin?: string) => {
    const p = ducter(s, ["backup", ...args], stdin);
    return { code: await p.exited, out: p.out() };
  };
  const door = async (s: Side, v?: BackupVerb) => (await (await fetch(`${at(s)}/backup`, v ? { method: "POST", body: JSON.stringify(v) } : {})).json()) as BackupView;
  const up = async (s: Side) => {
    const p = ducter(s, ["up", "--headless", "--no-desktop"]);
    await until(`${s} runs`, async () => (await fetch(`${at(s)}/health`)).ok);
    return p;
  };
  home("old");
  // Enough for a night to be caught at it.
  writeFileSync(join(data("old"), "media", "film.mov"), Buffer.concat(Array.from({ length: 500 }, () => crypto.getRandomValues(new Uint8Array(65_536)))));
  const old = await up("old");
  const set = await run("old", ["to", join(dir, "disk")]);
  expect(set.code).toBe(0);
  expect(set.out).toContain("Backs up every night to disk");
  const passphrase = /^ {2}((?:[A-Z0-9]{4}-){3}[A-Z0-9]{4})$/m.exec(set.out)![1]!;
  const jobs = () => here().filter((pid) => /backup job/.test(Bun.spawnSync(["ps", "-o", "command=", "-p", String(pid)]).stdout.toString()));
  await until("it is at it", () => jobs().length === 1);
  // Its secrets are nowhere a list of processes or their environment shows.
  const seen = Bun.spawnSync(["ps", "eww", "-o", "command=", "-p", String(jobs()[0])]).stdout.toString();
  expect(seen).toContain("backup job");
  expect(seen).not.toContain(passphrase);
  old.kill("SIGKILL");
  await old.exited;
  await until("its night ends with it", () => jobs().length === 0, 5000);
  const again = await up("old");
  const now = await run("old", ["now"]);
  expect(now).toMatchObject({ code: 0, out: expect.stringMatching(/Last one: \d{4}-\d\d-\d\d \d\d:\d\d/) });
  expect((await door("old")).backup).toMatchObject({ at: "on", place: { name: "disk" } });
  expect((await run("old", [])).out).toContain("Backs up every night to disk");

  // That computer is gone. A new one has a Ducter nobody has said anything to.
  again.kill("SIGKILL");
  await again.exited;
  const was = events(data("old"));
  const fresh = await up("new");
  expect(await run("new", ["restore", join(dir, "disk")], "ABCD-EFGH-JKMN-PQRS\n")).toMatchObject({ code: 1, out: expect.stringContaining("opens none of the backups") });
  const back = await run("new", ["restore", join(dir, "disk")], `${passphrase}\n`);
  expect(back).toMatchObject({ code: 0, out: expect.stringContaining("all of it was checked") });
  expect(fresh.exitCode).toBeNull();
  const go = spawn([MAIN, "move", "--other-is-gone", "--yes", "--port", String(port.new), "--data-dir", data("new")]);
  expect(await go.exited).toBe(0);
  await until("it is that one now", () => events(data("new")).length >= was.length);
  expect(events(data("new")).slice(0, was.length)).toEqual(was);
  // And its nights go on in the same place, with the same passphrase.
  await until("it runs", async () => (await door("new")).backup.at === "on");
  expect((await run("new", ["now"])).code).toBe(0);
  // It said so once the backup was safe; what it still clears could be a day this offers.
  await until("the night has cleared too", () => jobs().length === 0);
  disk.folder = join(dir, "disk");
  expect(await whole(passphrase, data("new"))).toBeGreaterThanOrEqual(was.length);
  settleMove(data("old"));
}, 90_000);
