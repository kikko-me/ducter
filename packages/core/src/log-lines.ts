// D1242: a task's own lines, kept together. A task's stream is mostly what its agent did (its tools' input and
// output: nine tenths of the bytes). What Ducter's parts look for in it when they start, and on every card they draw, is
// the rest: the words said to it and what the runner noted. `task_lines` holds a copy of just those.
//
// A trigger in the database keeps it, so it is right whoever writes the Log: this version, an older one, a repair by
// hand. An index would be as right, but making one walks every body at once (half a minute on a big Log, held). This is
// filled in small steps while Ducter works, newest first, and is not read before it is whole; until then, and whenever
// it isn't what this version means by it, reads go to the events themselves and give the same answer.
import type { Database } from "bun:sqlite";

/** A review's report: the one step of an agent's own that a start looks for (owned.ts). */
export const REVIEW = "review_report";
/** Roughly: said to the task or noted by Ducter, and a review's report. A step that quotes one of these comes along; a reader looks again. */
export const LINES = `kind = 'task_event' AND (instr(body, '"role":"user"') > 0 OR instr(body, '"role":"system"') > 0 OR instr(body, '${REVIEW}') > 0)`;
const COLUMNS = "seq, ts, persona, stream, origin, body, supersedes";
const newer = (cond: string) => cond.replace(/\b(kind|body)\b/g, "NEW.$1");
const PUT = `INSERT OR REPLACE INTO task_lines (${COLUMNS}) VALUES (${COLUMNS.split(", ").map((c) => `NEW.${c}`).join(", ")});`;
const SCHEMA: Record<string, string> = {
  task_lines: "CREATE TABLE task_lines (seq INTEGER PRIMARY KEY, ts TEXT NOT NULL, persona TEXT NOT NULL, stream TEXT NOT NULL, origin TEXT NOT NULL, body TEXT NOT NULL, supersedes INTEGER)",
  task_lines_stream: "CREATE INDEX task_lines_stream ON task_lines(stream, seq)",
  task_lines_add: `CREATE TRIGGER task_lines_add AFTER INSERT ON events WHEN ${newer(LINES)} BEGIN ${PUT} END`,
  task_lines_change: `CREATE TRIGGER task_lines_change AFTER UPDATE ON events BEGIN DELETE FROM task_lines WHERE seq = OLD.seq; INSERT INTO task_lines (${COLUMNS}) SELECT ${COLUMNS} FROM events WHERE seq = NEW.seq AND ${LINES}; END`,
  task_lines_drop: "CREATE TRIGGER task_lines_drop AFTER DELETE ON events BEGIN DELETE FROM task_lines WHERE seq = OLD.seq; END",
  // `left`: events up to this one are still to be looked at; 0: it is whole.
  task_lines_fill: "CREATE TABLE task_lines_fill (one INTEGER PRIMARY KEY CHECK (one = 1), left INTEGER NOT NULL)",
};
/** Read as `events` is. */
export const FROM_LINES = `(SELECT seq, ts, persona, stream, origin, 'task_event' AS kind, body, supersedes FROM task_lines)`;
/**
 * D1258: what the person typed into a task themselves, in the Log's own spelling. A few hundred lines among a million
 * events: the read before a question wants the latest of all tasks at once, and looking for them among the agents'
 * steps was a walk of the whole Log. An index of the kept lines (55 MB on a big Log, not 3 GB) is made in a moment.
 */
export const TYPED_TEXT = '"from":"user"';
const TYPED = `instr(body, '${TYPED_TEXT}') > 0`;
const TYPED_INDEX = `CREATE INDEX task_lines_typed ON task_lines(seq) WHERE ${TYPED}`;
/** The same, of the typed lines alone. */
export const FROM_TYPED = `(SELECT seq, ts, persona, stream, origin, 'task_event' AS kind, body, supersedes FROM task_lines INDEXED BY task_lines_typed WHERE ${TYPED})`;
/**
 * D1273: marks a start asks every task's lines for, each on a few of them (a hundred thousand lines, two hundred stops).
 * Each has its own small index, so what is gone through is what is found, however long Ducter has been used. One that
 * most lines carry (a session's id) gains nothing from it and stays with `events_marked`.
 */
export const LINE_MARKS: readonly string[] = [...["stands", "endedByPerson", "stall", "freshLook", "secondLook"].map((k) => JSON.stringify(k)), REVIEW];
const markIndex = (mark: string) => `task_lines_has_${mark.replaceAll('"', "")}`;
const hasMark = (mark: string) => `instr(body, '${mark}') > 0`;
const markSql = (mark: string) => `CREATE INDEX ${markIndex(mark)} ON task_lines(seq) WHERE ${hasMark(mark)}`;
/** The same, of the lines that carry one of these marks. */
export const fromMarks = (marks: string[]) =>
  `(SELECT seq, ts, persona, stream, origin, 'task_event' AS kind, body, supersedes FROM task_lines WHERE seq IN (${marks.map((m) => `SELECT seq FROM task_lines INDEXED BY ${markIndex(m)} WHERE ${hasMark(m)}`).join(" UNION ")}))`;
/** How many of the newest lines are checked against the events when the Log is opened. */
const LOOK = 200;

export interface TaskLines {
  /** `read` over the lines, if they are whole at that very moment, else undefined: both in one view of the database. */
  read<T>(read: () => T): T | undefined;
  /** It is whole now. By the time of the next statement another program may have changed that: `read` is for reading. */
  whole(): boolean;
  /** The typed lines have their index: asked inside `read`. */
  typed(): boolean;
  /** Each of these marks has its index: asked inside `read`. */
  marked(marks: string[]): boolean;
  /** One step of filling it, about `ms` long. True: there is more to do. */
  fill(ms?: number): boolean;
}

/**
 * `home`: the Ducter that runs on this Log. Only it makes the table, fills it or makes it again. Any other program that opens
 * the Log (`ducter partner import`, `ducter plugin remove`) leaves it alone: the triggers keep it right for them too.
 * What is known of it is read from the database each time, never remembered: two homes can meet on one Log for a moment.
 */
export function openTaskLines(db: Database, home: boolean): TaskLines {
  const leftNow = () => (db.query("SELECT left FROM task_lines_fill").get() as { left: number } | null)?.left;
  const schemaNow = () => (db.query("PRAGMA schema_version").get() as { schema_version: number }).schema_version;
  let looked: number | undefined; // the schema last compared
  let meant = false;
  let typed = false;
  let marks = new Set<string>();
  /** Its tables and triggers are the ones this version makes. Compared again only when somebody changed the schema. */
  const ours = (): boolean => {
    const v = schemaNow();
    if (v !== looked) {
      const now = new Map((db.query("SELECT name, sql FROM sqlite_master WHERE name LIKE 'task_lines%'").all() as { name: string; sql: string }[]).map((r) => [r.name, r.sql]));
      meant = Object.entries(SCHEMA).every(([name, sql]) => now.get(name) === sql);
      typed = now.get("task_lines_typed") === TYPED_INDEX;
      marks = new Set(LINE_MARKS.filter((m) => now.get(markIndex(m)) === markSql(m)));
      looked = v;
    }
    return meant;
  };
  const whole = () => ours() && leftNow() === 0;
  const asMeant = (): boolean => {
    const left = ours() ? leftNow() : undefined;
    if (left === undefined) return false;
    // Written past while its triggers were away, or cut: the newest lines tell.
    // While it is being filled, only what is above `left` is there.
    const recent = `seq > MAX(${left}, (SELECT MAX(seq) FROM events) - 5000)`;
    const newest = (from: string, where: string) => JSON.stringify(db.query(`SELECT seq, length(body) AS n FROM ${from} WHERE ${where} ORDER BY seq DESC LIMIT ${LOOK}`).all());
    return newest("events", `${LINES} AND ${recent}`) === newest("task_lines", recent);
  };
  try {
    // Looked at in one view of the database: between two, an event written meanwhile looks like one that is missing.
    if (home && !db.transaction(asMeant)())
      db.transaction(() => {
        if (asMeant()) return; // another start was first
        for (const name of Object.keys(SCHEMA).reverse()) {
          const type = (db.query("SELECT type FROM sqlite_master WHERE name = ?").get(name) as { type: string } | null)?.type;
          if (type) db.exec(`DROP ${type} ${name}`);
        }
        for (const sql of Object.values(SCHEMA)) db.exec(sql);
        db.exec("INSERT INTO task_lines_fill (one, left) SELECT 1, COALESCE(MAX(seq), 0) FROM events");
      }).immediate();
    // Apart from the tables above: without it the lines are as right, so an older Log's are never made again for it.
    if (home && ours() && !typed)
      db.transaction(() => {
        db.exec("DROP INDEX IF EXISTS task_lines_typed");
        db.exec(TYPED_INDEX);
      }).immediate();
  } catch (err) {
    console.warn(`[log] the tasks' own lines couldn't be kept together, so a start reads slower: ${(err as Error).message}`);
  }
  const copy = () => db.query(`INSERT OR REPLACE INTO task_lines (${COLUMNS}) SELECT ${COLUMNS} FROM events WHERE seq > ? AND seq <= ? AND ${LINES}`);
  /** The next events, from where the database says it stands. What is left after it. */
  const step = db.transaction((by: number): number => {
    const left = ours() ? (leftNow() ?? 0) : 0; // no longer this version's: whoever made it so fills it
    if (!left) return 0;
    const from = Math.max(0, left - by);
    copy().run(from, left);
    db.query("UPDATE task_lines_fill SET left = ?").run(from);
    return from;
  });
  const seen = db.transaction((read: () => unknown) => (whole() ? read() : undefined));
  /** Once the lines are whole: the next mark's index, one a step (a tenth of a second on a big Log). */
  const index = db.transaction((): boolean => {
    if (!whole()) return false;
    const m = LINE_MARKS.find((x) => !marks.has(x));
    if (m) db.exec(`DROP INDEX IF EXISTS ${markIndex(m)}; ${markSql(m)}`);
    return !!m;
  });
  let by = 200;
  return {
    whole,
    typed: () => ours() && typed,
    marked: (want) => ours() && want.length > 0 && want.every((m) => marks.has(m)),
    read: <T>(read: () => T) => seen(read) as T | undefined,
    fill(ms = 25) {
      if (!home) return false;
      const t = performance.now();
      const left = step.immediate(by);
      const took = performance.now() - t;
      by = took > ms ? Math.max(50, by >> 1) : took < ms / 2 ? Math.min(5000, by * 2) : by;
      return left > 0 || index.immediate();
    },
  };
}
