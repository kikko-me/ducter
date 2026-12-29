// D-PENDING-START: a task's own lines, kept together. A task's stream is mostly what its agent did (its tools' input and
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
/** How many of the newest lines are checked against the events when the Log is opened. */
const LOOK = 200;

export interface TaskLines {
  /** It is whole, and may be read. */
  whole(): boolean;
  /** One step of filling it, about `ms` long. True: there is more to do. */
  fill(ms?: number): boolean;
}

export function openTaskLines(db: Database): TaskLines | undefined {
  const leftNow = () => (db.query("SELECT left FROM task_lines_fill").get() as { left: number } | null)?.left;
  const asMeant = (): boolean => {
    const now = new Map((db.query("SELECT name, sql FROM sqlite_master WHERE name LIKE 'task_lines%'").all() as { name: string; sql: string }[]).map((r) => [r.name, r.sql]));
    if (!Object.entries(SCHEMA).every(([name, sql]) => now.get(name) === sql) || leftNow() === undefined) return false;
    // Written past while its triggers were away, or cut: the newest lines tell.
    const newest = (from: string, where = "") => JSON.stringify(db.query(`SELECT seq, length(body) AS n FROM ${from} ${where} ORDER BY seq DESC LIMIT ${LOOK}`).all());
    return newest("events", `WHERE ${LINES} AND seq > (SELECT MAX(seq) FROM events) - 5000`) === newest("task_lines", "WHERE seq > (SELECT MAX(seq) FROM events) - 5000");
  };
  let left: number;
  try {
    if (!asMeant())
      db.transaction(() => {
        for (const name of Object.keys(SCHEMA).reverse()) {
          const type = (db.query("SELECT type FROM sqlite_master WHERE name = ?").get(name) as { type: string } | null)?.type;
          if (type) db.exec(`DROP ${type} ${name}`);
        }
        for (const sql of Object.values(SCHEMA)) db.exec(sql);
        db.exec("INSERT INTO task_lines_fill (one, left) SELECT 1, COALESCE(MAX(seq), 0) FROM events");
      })();
    left = leftNow()!;
  } catch (err) {
    console.warn(`[log] the tasks' own lines couldn't be kept together, so a start reads slower: ${(err as Error).message}`);
    return undefined;
  }
  const copy = db.query(`INSERT OR REPLACE INTO task_lines (${COLUMNS}) SELECT ${COLUMNS} FROM events WHERE seq > ? AND seq <= ? AND ${LINES}`);
  const mark = db.query("UPDATE task_lines_fill SET left = ?");
  const step = db.transaction((from: number, to: number) => {
    copy.run(from, to);
    mark.run(from);
  });
  let by = 200;
  return {
    whole: () => left === 0,
    fill(ms = 25) {
      if (left === 0) return false;
      const t = performance.now();
      const from = Math.max(0, left - by);
      step(from, left);
      left = from;
      const took = performance.now() - t;
      by = took > ms ? Math.max(50, by >> 1) : took < ms / 2 ? Math.min(5000, by * 2) : by;
      return left > 0;
    },
  };
}
