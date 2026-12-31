// D1242: what a start holds of the Log, and the tasks' own lines kept together, answer every read as the
// Log's own events do: over random lives, with everything that can happen to them on the way.
import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EventKind, LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { fileURLToPath } from "node:url";
import { FROM_LINES, LINE_MARKS, LINES, openTaskLines, TYPED_TEXT } from "../src/log-lines.ts";
import { openLog, readAhead, type SqliteLog } from "../src/log.ts";
import { rng } from "./fixtures/big-log.ts";

const dirs: string[] = [];
const open: SqliteLog[] = [];
afterEach(() => {
  for (const l of open.splice(0)) l.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const at = () => {
  const d = mkdtempSync(join(tmpdir(), "log-start-"));
  dirs.push(d);
  return join(d, "l.db");
};
const openIt = (path: string, starting = false) => {
  const l = openLog({ path, persona: "p", starting });
  open.push(l);
  return l;
};
type Q = Parameters<LogStore["read"]>[0];
const KINDS = ["user_msg", "ai_msg", "decision", "waiter", "report", "task_state", "task_event"] as EventKind[];
const KEYS = ["sessionId", "endedByPerson", "stands", "owed", "note", "said"];
const ALL = Number.MAX_SAFE_INTEGER;

/** One made-up life: what is written, and what is asked of it. */
function life(seed: number) {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const words = () => pick(["看一下", "ok", "review_report", '"role":"user"', "the build passes", "stands", '{"sessionId":1}', "a\nb", "é\u0000z", "😀"]);
  const event = () => {
    const kind = pick(KINDS);
    const task = pick(["a", "b", "c"]);
    const body = kind === "task_event"
      ? { taskId: task, role: pick(["user", "system", "assistant", "tool"]), text: words(), ...(r() < 0.3 ? { from: pick(["user", "ducter"]) } : {}), ...(r() < 0.5 ? { raw: { [pick(KEYS)]: pick([true, "x", [1], { deep: words() }]) } } : {}) }
      : { taskId: task, text: words(), ...(r() < 0.3 ? { [pick(KEYS)]: words() } : {}), ...(r() < 0.2 ? { gone: undefined } : {}), ...(kind === "ai_msg" && r() < 0.5 ? { first: { starts: [{ from: "claude-code", text: words() }], looked: ["claude-code"], look: true } } : {}) };
    return { stream: kind === "task_event" || r() < 0.4 ? `task:${task}` : "channel", origin: pick(["user", "partner", "system", "task"] as const), kind, body: body as never, ...(r() < 0.1 ? { supersedes: 1 } : {}), ...(r() < 0.2 ? { persona: "other" } : {}) };
  };
  const query = (head: number): Q => ({
    ...(r() < 0.9 ? { kinds: r() < 0.35 ? ["task_event" as EventKind] : Array.from({ length: 1 + Math.floor(r() * 3) }, () => pick(KINDS)) } : {}),
    ...(r() < 0.4 ? { stream: pick(["channel", "task:a", "task:b", "nowhere"]) } : {}),
    ...(r() < 0.6 ? { fromSeq: r() < 0.7 ? 0 : Math.floor(r() * (head + 3)) } : {}),
    ...(r() < 0.25 ? { beforeSeq: Math.floor(r() * (head + 3)) } : {}),
    ...(r() < 0.75 ? { limit: r() < 0.6 ? ALL : pick([0, 1, 3, 20, 1000, 5000]) } : {}),
    ...(r() < 0.2 ? { origin: pick(["user", "partner", "system"] as const) } : {}),
    ...(r() < 0.3 ? { has: Array.from({ length: 1 + Math.floor(r() * 2) }, () => pick(KEYS)) } : {}),
    ...(r() < 0.3 ? { text: r() < 0.5 ? TYPED_TEXT : words() } : {}),
    ...(r() < 0.5 ? { lines: true } : {}),
  });
  return { r, event, query };
}

/** The answer straight from the events, by the rules `read` states. */
function plainly(db: Database, q: Q): unknown[] {
  const rows = db.query("SELECT * FROM events ORDER BY seq").all() as { seq: number; stream: string; origin: string; kind: string; body: string; ts: string; persona: string; supersedes: number | null }[];
  const lines = !!q.lines && q.kinds?.length === 1 && q.kinds[0] === "task_event";
  const fit = rows.filter((x) =>
    (!q.stream || x.stream === q.stream) && (q.fromSeq == null || x.seq >= q.fromSeq) && (q.beforeSeq == null || x.seq < q.beforeSeq) && (!q.origin || x.origin === q.origin) &&
    (!q.kinds?.length || q.kinds.includes(x.kind as EventKind)) && (!q.has?.length || q.has.some((k) => x.body.includes(JSON.stringify(k)))) && (!q.text || x.body.includes(q.text)) &&
    (!lines || x.body.includes('"role":"user"') || x.body.includes('"role":"system"') || x.body.includes("review_report")));
  const limit = q.limit ?? 1000;
  return (q.fromSeq != null ? fit.slice(0, limit) : limit ? fit.slice(-limit) : []).map((x) => ({ seq: x.seq, ts: x.ts, persona: x.persona, stream: x.stream, origin: x.origin, kind: x.kind, body: JSON.parse(x.body), ...(x.supersedes != null ? { supersedes: x.supersedes } : {}) }));
}
const same = (got: LogEvent[], want: unknown[], q: Q, seed: number) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) expect({ seed, q, got }).toEqual({ seed, q, got: want as LogEvent[] });
};

test("whatever happens, a start's reads are the Log's own", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const path = at();
    const { r, event, query } = life(seed);
    const before = openLog({ path, persona: "p" });
    for (let i = 0; i < 60; i++) before.append(event());
    before.close();
    const log = openIt(path, true);
    const look = new Database(path);
    const other = openLog({ path, persona: "p" });
    log.sessionLinks!.put({ taskId: "a", device: "d", key: "k", n: 0 });
    for (let step = 0; step < 120; step++) {
      const x = r();
      if (x < 0.25) log.append(event());
      else if (x < 0.29) other.append(event()); // another program on the same Log
      else if (x < 0.33) log.forget!({});
      else if (x < 0.37)
        try {
          log.sessionLinks!.advance("a", "k", step, () => undefined, () => {
            log.append(event());
            log.read({ kinds: ["decision"], fromSeq: 0, limit: ALL });
            if (r() < 0.5) throw new Error("undone");
          });
        } catch {}
      else if (x < 0.38) log.started();
      else {
        const q = query(log.head());
        same(log.read(q), plainly(look, q), q, seed);
      }
    }
    look.close();
    other.close();
  }
});

const settle = async (path: string) => {
  const db = new Database(path);
  const left = () => (db.query("SELECT left FROM task_lines_fill").get() as { left: number }).left;
  for (let i = 0; i < 400 && left() > 0; i++) await Bun.sleep(10);
  const whole = left() === 0;
  db.close();
  return whole;
};
/** Which lines carry a mark is written down for all of them, and is what the events say. */
const marksWhole = async (path: string) => {
  const db = new Database(path);
  const left = () => (db.query("SELECT 1 FROM sqlite_master WHERE name = 'task_lines_marks_fill'").get() ? (db.query("SELECT max(upto - seen, 0) AS left FROM task_lines_marks_fill").get() as { left: number }).left : -1);
  for (let i = 0; i < 1000 && left() !== 0; i++) await Bun.sleep(10);
  expect(left()).toBe(0);
  marksRight(db);
  db.close();
};
const marksRight = (db: Database) => {
  const said = db.query("SELECT mark, seq FROM task_lines_marks ORDER BY mark, seq").all();
  const want = LINE_MARKS.toSorted().flatMap((mark) => (db.query(`SELECT seq FROM events WHERE ${LINES} AND instr(body, ?) > 0 ORDER BY seq`).all(mark) as { seq: number }[]).map(({ seq }) => ({ mark, seq })));
  expect(said).toEqual(want);
};
/** The lines kept are exactly the events they copy. */
const linesRight = (path: string) => {
  const db = new Database(path);
  const cols = "seq, ts, persona, stream, origin, body, supersedes";
  const kept = db.query(`SELECT ${cols} FROM task_lines ORDER BY seq`).all();
  const want = db.query(`SELECT ${cols} FROM events WHERE ${LINES} ORDER BY seq`).all();
  const index = db.query("SELECT sql FROM sqlite_master WHERE name = 'task_lines_typed'").get() as { sql: string } | null;
  db.close();
  expect(index?.sql).toContain(TYPED_TEXT); // D1258
  expect(kept.length).toBeGreaterThan(5);
  expect(kept).toEqual(want);
};

test("the tasks' own lines come back whole from the Log: missing, half made, cut, of another version, or written past", async () => {
  expect(FROM_LINES).toContain("task_lines");
  const faults: [string, string][] = [
    ["its index is gone", "DROP INDEX task_lines_typed"],
    ["its index is another one", "DROP INDEX task_lines_typed; CREATE INDEX task_lines_typed ON task_lines(seq) WHERE seq > 3"],
    ["none yet", "DROP TRIGGER task_lines_add; DROP TRIGGER task_lines_change; DROP TRIGGER task_lines_drop; DROP TABLE task_lines; DROP TABLE task_lines_fill"],
    ["half made", "DELETE FROM task_lines WHERE seq <= 200; UPDATE task_lines_fill SET left = 200"],
    ["the mark is gone", "DELETE FROM task_lines_fill"],
    ["the newest are cut", "DELETE FROM task_lines WHERE seq > 250"],
    ["another version's", "DROP TRIGGER task_lines_add; CREATE TRIGGER task_lines_add AFTER INSERT ON events WHEN 0 BEGIN DELETE FROM task_lines WHERE seq = 0; END"],
    ["a column less", "DROP TABLE task_lines; CREATE TABLE task_lines (seq INTEGER PRIMARY KEY)"],
    ["written past, and its trigger put back", "%PAST%"],
    ["its marks are gone", "DROP TABLE task_lines_marks"],
    ["its marks are half made", "DELETE FROM task_lines_marks WHERE seq > 200; UPDATE task_lines_marks_fill SET seen = 200"],
    ["its marks are no longer kept", "DROP TRIGGER task_lines_marks_add"],
    ["not a table", "DROP TABLE task_lines; CREATE VIEW task_lines AS SELECT 1 AS seq"],
    ["written past with no trigger", "DROP TRIGGER task_lines_add; INSERT INTO events VALUES ((SELECT MAX(seq) + 1 FROM events), '2026-12-30T00:00:00.000Z', 'p', 'task:a', 'task', 'task_event', '{\"taskId\":\"a\",\"role\":\"user\",\"text\":\"late\"}', NULL)"],
  ];
  for (const [name, sql] of faults) {
    const path = at();
    const { event, query } = life(7);
    const first = openLog({ path, persona: "p", starting: true });
    for (let i = 0; i < 300; i++) first.append(event());
    first.started();
    await marksWhole(path);
    first.close();
    const db = new Database(path);
    if (sql === "%PAST%") {
      const { sql: add } = db.query("SELECT sql FROM sqlite_master WHERE name = 'task_lines_add'").get() as { sql: string };
      db.exec("DROP TRIGGER task_lines_add");
      const n = (db.query("SELECT max(seq) AS n FROM events").get() as { n: number }).n;
      const put = db.prepare("INSERT INTO events VALUES (?, '2026-12-30T00:00:00.000Z', 'p', 'task:a', 'task', 'task_event', ?, NULL)");
      put.run(n + 1, '{"taskId":"a","role":"user","text":"past"}');
      db.exec(add);
      for (let i = 2; i < 60; i++) put.run(n + i, '{"taskId":"a","role":"user","text":"later"}'); // more than a glance sees
    } else db.exec(sql);
    db.close();
    const log = openIt(path, true);
    const look = new Database(path);
    const ask = (seed: number) => {
      for (let i = 0; i < 25; i++) {
        const q: Q = { ...query(log.head()), kinds: ["task_event"], lines: true };
        same(log.read(q), plainly(look, q), q, seed);
      }
    };
    ask(1); // before they are whole
    log.append(event());
    log.started();
    ask(2); // while they are being made
    log.append(event());
    if (!(await settle(path))) throw new Error(`${name}: never whole`);
    ask(3);
    look.close();
    await marksWhole(path);
    linesRight(path);
  }
}, 30_000);

test("a mark few lines carry is found by its own index, and the answer is the events' own", async () => {
  const path = at();
  const log = openIt(path, true);
  const r = rng(3);
  const keys = LINE_MARKS.map((m) => m.replaceAll('"', ""));
  const add = (i: number) => {
    const k = keys[Math.floor(r() * keys.length)]!;
    const x = r();
    // A line with one, one with two, an agent's step that only quotes it, and lines with none.
    const body = x < 0.1 ? { role: "system", raw: { [k]: true } } : x < 0.13 ? { role: "system", raw: { stall: true, stands: false } } : x < 0.2 ? { role: "tool", tool: { name: "Bash", input: {}, output: `"${k}"`, ok: true } } : { role: r() < 0.5 ? "user" : "assistant", text: `line ${i}` };
    log.append({ stream: `task:t${i % 5}`, origin: "task", kind: "task_event", body: { taskId: `t${i % 5}`, ...body } } as never);
  };
  for (let i = 0; i < 1500; i++) add(i);
  const look = new Database(path);
  const both = () => {
    for (const has of [["stall"], ["stands", "endedByPerson"], ["freshLook", "secondLook"], ["stall", "sessionId"]])
      for (const more of [{ limit: 20 }, { fromSeq: 0, limit: Number.MAX_SAFE_INTEGER }, { fromSeq: 700, limit: 5 }, { beforeSeq: 900, limit: 30 }]) {
        const q: Q = { kinds: ["task_event"], has, lines: true, ...more };
        same(log.read(q), plainly(look, q), q, 3);
      }
    const q: Q = { kinds: ["task_event"], text: "review_report", lines: true, fromSeq: 0, limit: Number.MAX_SAFE_INTEGER };
    same(log.read(q), plainly(look, q), q, 3);
  };
  both(); // before any mark is written down
  log.started();
  await marksWhole(path);
  both();
  for (let i = 1500; i < 1800; i++) add(i); // written since
  both();
  // An event written over, as when the person has something forgotten, and one that is gone.
  look.exec(`UPDATE events SET body = '{"role":"system","raw":{"freshLook":1}}' WHERE seq IN (SELECT seq FROM task_lines_marks LIMIT 20); DELETE FROM events WHERE seq IN (SELECT seq FROM task_lines_marks ORDER BY seq DESC LIMIT 5)`);
  marksRight(look);
  both();
  look.close();
}, 30_000);

test("lines shown right once are not gone through again at the next start, until something could have changed them", async () => {
  const path = at();
  const { event } = life(9);
  const first = openLog({ path, persona: "p", starting: true });
  for (let i = 0; i < 1500; i++) first.append(event());
  first.started();
  await settle(path);
  await marksWhole(path);
  first.close();
  const db = new Database(path);
  const known = () => (db.query("SELECT schema FROM task_lines_shown").get() as { schema: number }).schema === (db.query("PRAGMA schema_version").get() as { schema_version: number }).schema_version;
  expect(known()).toBe(true);
  // Told by a line changed behind its back, further from the end than a glance: nobody looks there while it is known.
  const far = (db.query("SELECT seq FROM task_lines ORDER BY seq DESC LIMIT 1 OFFSET 60").get() as { seq: number }).seq;
  db.exec(`UPDATE task_lines SET body = body || ' ' WHERE seq = ${far}`);
  const changed = () => (db.query(`SELECT body FROM task_lines WHERE seq = ${far}`).get() as { body: string } | null)?.body.endsWith(" ");
  openLog({ path, persona: "p", starting: true }).close();
  expect(changed()).toBe(true);
  // Forgetting washes the file with a table of its own: that says nothing about the lines.
  const again = openLog({ path, persona: "p", starting: true });
  again.forgetIn(3, { text: "" } as never);
  again.close();
  expect(known()).toBe(true);
  // Anything else that changed the schema: looked at in full, and made again.
  db.exec("CREATE TABLE another (x)");
  openLog({ path, persona: "p", starting: true }).close();
  expect(changed()).toBeFalsy();
  expect(known()).toBe(true);
  db.close();
}, 30_000);

test("a first fill left half way goes on from there, and starts over for a table made since", async () => {
  const path = at();
  const { event } = life(4);
  const first = openLog({ path, persona: "p", starting: true });
  for (let i = 0; i < 300; i++) first.append(event());
  first.started();
  await settle(path);
  await marksWhole(path);
  first.close();
  const half = "UPDATE task_lines_fill SET left = 300; UPDATE task_lines_shown SET seen = 150; DELETE FROM task_lines WHERE seq > 150;";
  for (const sql of [half, `${half} DELETE FROM task_lines; DROP TRIGGER task_lines_add; %BACK%`]) {
    const db = new Database(path);
    const { sql: add } = db.query("SELECT sql FROM sqlite_master WHERE name = 'task_lines_add'").get() as { sql: string };
    db.exec(sql.replace("%BACK%", add));
    db.close();
    const log = openLog({ path, persona: "p", starting: true });
    log.started();
    expect(await settle(path)).toBe(true);
    await marksWhole(path);
    log.close();
    linesRight(path);
  }
}, 30_000);

test("a first fill that is under way starts over when another home makes the table anew meanwhile", () => {
  const path = at();
  const { event } = life(5);
  const log = openLog({ path, persona: "p" });
  for (let i = 0; i < 300; i++) log.append(event());
  log.close();
  const a = new Database(path);
  const mine = openTaskLines(a, true);
  for (let i = 0; i < 40; i++) mine.fill(0);
  // Another home, of a version that writes nothing of how far a fill came (0.1.371), finds it damaged and makes it anew.
  const b = new Database(path);
  b.exec("DELETE FROM task_lines; UPDATE task_lines_fill SET left = (SELECT MAX(seq) FROM events)");
  const { sql } = b.query("SELECT sql FROM sqlite_master WHERE name = 'task_lines_add'").get() as { sql: string };
  b.exec(`DROP TRIGGER task_lines_add; ${sql}`);
  b.close();
  while (mine.fill(0));
  a.close();
  linesRight(path);
});

test("an older Ducter that knows nothing of the lines keeps them right all the same", async () => {
  const path = at();
  const { event } = life(3);
  const log = openLog({ path, persona: "p", starting: true });
  for (let i = 0; i < 100; i++) log.append(event());
  log.close();
  const old = new Database(path);
  const put = old.prepare("INSERT INTO events VALUES (?, '2026-12-30T00:00:00.000Z', 'p', 'task:a', 'task', 'task_event', ?, NULL)");
  for (let i = 101; i < 140; i++) put.run(i, JSON.stringify({ taskId: "a", role: i % 2 ? "user" : "tool", text: `n${i}` }));
  old.exec(`UPDATE events SET body = '{"taskId":"a","role":"tool","text":"was a word"}' WHERE seq = 101`);
  old.exec("DELETE FROM events WHERE seq = 139");
  old.close();
  linesRight(path);
});

test("the read before an update takes the lines in", async () => {
  const path = at();
  const { event } = life(5);
  const log = openIt(path, true);
  for (let i = 0; i < 100; i++) log.append(event());
  log.started();
  expect(await settle(path)).toBe(true);
  expect(readAhead(path)).toMatchObject({ all: true });
});

const childSrc = `import { openLog } from ${JSON.stringify(fileURLToPath(new URL("../src/log.ts", import.meta.url)))};
const [path, what, n] = process.argv.slice(2);
if (what === "open") for (let i = 0; i < Number(n); i++) openLog({ path, persona: "p", starting: i % 2 === 1 }).close();
else { const l = openLog({ path, persona: "p" }); console.log("on"); for (let i = 0; ; i++) { l.append({ stream: "task:a", origin: "task", kind: "task_event", body: { taskId: "a", role: i % 3 ? "user" : "tool", text: "n" + i } }); if (i % 4 === 0) await Bun.sleep(1); } }`;
const line = (i: number) => ({ stream: "task:a", origin: "task", kind: "task_event", body: { taskId: "a", role: i % 3 ? "user" : "tool", text: `n${i}` } }) as never;
const LINE_Q: Q = { stream: "task:a", kinds: ["task_event" as EventKind], lines: true, fromSeq: 0, limit: ALL };
const child = (...args: string[]) => {
  const file = join(at(), "..", "child.ts");
  writeFileSync(file, childSrc);
  return Bun.spawn([process.execPath, file, ...args], { stdout: "pipe", stderr: "inherit" });
};

test("whoever else opens the Log while Ducter runs, no line goes missing", async () => {
  const path = at();
  const home = openIt(path, true);
  for (let i = 0; i < 6000; i++) home.append(line(i));
  home.started();
  expect(await settle(path)).toBe(true);
  // Another writer, so that opens meet writes: a program that only imports, and a second start, by turns.
  const writer = child(path, "write");
  await writer.stdout.getReader().read();
  const db = new Database(path);
  const left = db.query("SELECT left FROM task_lines_fill");
  try {
    for (let i = 0; i < 400; i++) {
      openLog({ path, persona: "p", starting: i % 2 === 1 }).close();
      if ((left.get() as { left: number }).left) throw new Error(`the ${i + 1}th open emptied the lines of the Ducter that runs`);
    }
  } finally {
    writer.kill();
    await writer.exited;
    db.close();
  }
  linesRight(path);
  const opener = child(path, "open", "300");
  for (let i = 0, over = false; !over; i++) {
    void opener.exited.then(() => (over = true));
    home.append(line(i));
    if (i % 5 === 0) await Bun.sleep(1);
    if (i % 50 === 0) expect(home.read(LINE_Q).length).toBe(home.read({ ...LINE_Q, lines: false }).filter((e) => (e.body as { role: string }).role === "user").length);
  }
  linesRight(path);
}, 60_000);

test("opened by another program before and while its lines are first made, a Ducter still gets them all", async () => {
  for (const second of [false, true])
    for (const meanwhile of [0, 30]) {
      const path = at();
      const before = openLog({ path, persona: "p" });
      for (let i = 0; i < 3000; i++) before.append(line(i));
      before.close();
      const old = new Database(path); // as the version before the lines left it
      for (const t of ["add", "change", "drop"]) old.exec(`DROP TRIGGER IF EXISTS task_lines_${t}`);
      old.exec("DROP TABLE IF EXISTS task_lines; DROP TABLE IF EXISTS task_lines_fill");
      old.close();
      const home = openIt(path, true);
      for (let i = 0; i < 30; i++) home.append(line(i));
      openLog({ path, persona: "p", starting: second }).close();
      home.started();
      for (let i = 0; i < meanwhile; i++) {
        home.append(line(i));
        openLog({ path, persona: "p", starting: second }).close();
        await Bun.sleep(5);
      }
      expect(await settle(path)).toBe(true);
      linesRight(path);
      expect(home.read(LINE_Q).length).toBe(2000 + 20 + (meanwhile * 2) / 3);
    }
}, 60_000);

test("a table another version makes while Ducter runs is not read", () => {
  const path = at();
  const home = openIt(path, true); // an empty Log: whole at once
  for (let i = 0; i < 30; i++) home.append(line(i));
  expect(home.read(LINE_Q).length).toBe(20);
  const db = new Database(path);
  db.exec("DROP TRIGGER task_lines_add; DROP TABLE task_lines; CREATE TABLE task_lines (seq INTEGER PRIMARY KEY, other TEXT)");
  expect(home.read(LINE_Q).length).toBe(20);
  db.exec("DROP TABLE task_lines");
  home.append(line(1));
  expect(home.read(LINE_Q).length).toBe(21);
  db.close();
});
