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
 * `task_lines_marks` says which lines carry which, so what is gone through is what is found, however long Ducter has been
 * used. One that most lines carry (a session's id) gains nothing from it and stays with `events_marked`.
 *
 * A table filled in small steps, as the lines themselves are, and not an index a mark: an index is made in one go, on
 * the thread everything runs on. On a disk of 30 reads a second the first one held Ducter for 73 seconds.
 */
export const LINE_MARKS: readonly string[] = [...["stands", "endedByPerson", "stall", "freshLook", "secondLook"].map((k) => JSON.stringify(k)), REVIEW];
const MARKS_IN = (from: string) => `SELECT m.column1, l.seq FROM ${from} l CROSS JOIN (VALUES ${LINE_MARKS.map((m) => `('${m}')`).join(", ")}) m WHERE instr(l.body, m.column1) > 0`;
const MARKS_SCHEMA: Record<string, string> = {
  task_lines_marks: "CREATE TABLE task_lines_marks (mark TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (mark, seq)) WITHOUT ROWID",
  task_lines_marks_add: `CREATE TRIGGER task_lines_marks_add AFTER INSERT ON task_lines BEGIN INSERT OR IGNORE INTO task_lines_marks (mark, seq) ${MARKS_IN("(SELECT NEW.seq AS seq, NEW.body AS body)")}; END`,
  task_lines_marks_drop: `CREATE TRIGGER task_lines_marks_drop AFTER DELETE ON task_lines BEGIN ${LINE_MARKS.map((m) => `DELETE FROM task_lines_marks WHERE mark = '${m}' AND seq = OLD.seq;`).join(" ")} END`,
  // Lines after `seen`, up to `upto`, are still to be looked at (what came later, the trigger saw). Oldest first, as they
  // lie in the file: a slow disk then reads ahead by itself.
  task_lines_marks_fill: "CREATE TABLE task_lines_marks_fill (one INTEGER PRIMARY KEY CHECK (one = 1), seen INTEGER NOT NULL, upto INTEGER NOT NULL)",
};
/** The lines that carry one of these marks, read as `events` is. */
export const fromMarks = (marks: string[]) =>
  `(SELECT seq, ts, persona, stream, origin, 'task_event' AS kind, body, supersedes FROM task_lines WHERE seq IN (SELECT seq FROM task_lines_marks WHERE mark IN (${marks.map((m) => `'${m}'`).join(", ")})))`;
/** How many of the newest lines are checked against the events when nothing says that they are right. */
const LOOK = 200;
/** And how many of the newest events when something does. */
const GLANCE = 20;
/** How many rows are gone through before the time is looked at: one can be many reads (ten took 66 of them, 1.1 s on a disk of 30 a second). */
const BIT = 3;
/**
 * D1273: that the lines were shown to be right, under which schema of the database (SQLite counts every change of it),
 * and how far the first fill has come. A trigger that is there writes every line, and none can be taken away or put back
 * without the count going up: the same count at the next start means nothing was written past them since. The check it
 * saves goes through the newest 5,000 events, 15 seconds of a start on a disk of 30 reads a second.
 */
const SHOWN = "CREATE TABLE IF NOT EXISTS task_lines_shown (one INTEGER PRIMARY KEY CHECK (one = 1), schema INTEGER NOT NULL, seen INTEGER NOT NULL)";
/** The count now. Whoever opens the Log reads it before changing anything (`came`). */
export const schemaOf = (db: Database) => (db.query("PRAGMA schema_version").get() as { schema_version: number }).schema_version;

export interface TaskLines {
  /** `read` over the lines, if they are whole at that very moment, else undefined: both in one view of the database. */
  read<T>(read: () => T): T | undefined;
  /** It is whole now. By the time of the next statement another program may have changed that: `read` is for reading. */
  whole(): boolean;
  /** The typed lines have their index: asked inside `read`. */
  typed(): boolean;
  /** Which lines carry each of these marks is known of all of them: asked inside `read`. */
  marked(marks: string[]): boolean;
  /** One step of filling it, about `ms` long. True: there is more to do. */
  fill(ms?: number): boolean;
  /** Runs what changes the schema for another reason, and keeps what is known of the lines. */
  through(change: () => void): void;
}

/**
 * `home`: the Ducter that runs on this Log. Only it makes the table, fills it or makes it again. Any other program that opens
 * the Log (`ducter partner import`, `ducter plugin remove`) leaves it alone: the triggers keep it right for them too.
 * What is known of it is read from the database each time, never remembered: two homes can meet on one Log for a moment.
 */
export function openTaskLines(db: Database, home: boolean, came = schemaOf(db)): TaskLines {
  const leftNow = () => (db.query("SELECT left FROM task_lines_fill").get() as { left: number } | null)?.left;
  const schemaNow = () => schemaOf(db);
  let looked: number | undefined; // the schema last compared
  let meant = false;
  let typed = false;
  let marksMeant = false;
  /** Its tables and triggers are the ones this version makes. Compared again only when somebody changed the schema. */
  const ours = (): boolean => {
    const v = schemaNow();
    if (v !== looked) {
      const now = new Map((db.query("SELECT name, sql FROM sqlite_master WHERE name LIKE 'task_lines%'").all() as { name: string; sql: string }[]).map((r) => [r.name, r.sql]));
      meant = Object.entries(SCHEMA).every(([name, sql]) => now.get(name) === sql);
      typed = now.get("task_lines_typed") === TYPED_INDEX;
      marksMeant = Object.entries(MARKS_SCHEMA).every(([name, sql]) => now.get(name) === sql);
      looked = v;
    }
    return meant;
  };
  const whole = () => ours() && leftNow() === 0;
  const shown = () => (db.query("SELECT 1 FROM sqlite_master WHERE name = 'task_lines_shown'").get() ? (db.query("SELECT schema, seen FROM task_lines_shown").get() as { schema: number; seen: number } | null) : null);
  const asMeant = (): boolean => {
    const left = ours() ? leftNow() : undefined;
    if (left === undefined) return false;
    // Cut, or written past while its triggers were away: the newest lines tell. That the triggers were never away is
    // known when the schema is still the one the lines were shown right under: then a glance is enough.
    // While it is being filled, only what is above `left` is there.
    const known = shown()?.schema === came;
    const recent = `seq > MAX(${left}, (SELECT MAX(seq) FROM events) - ${known ? GLANCE : 5000})`;
    const newest = (from: string, where: string) => JSON.stringify(db.query(`SELECT seq, length(body) AS n FROM ${from} WHERE ${where} ORDER BY seq DESC LIMIT ${LOOK}`).all());
    return newest("events", `${LINES} AND ${recent}`) === newest("task_lines", recent);
  };
  /** Inside a transaction, at its end: the lines are right under the schema as it is now. */
  const say = (seen?: number) => {
    db.exec(SHOWN);
    db.query("INSERT INTO task_lines_shown (one, schema, seen) VALUES (1, ?1, ?2) ON CONFLICT (one) DO UPDATE SET schema = ?1, seen = COALESCE(?3, seen)").run(schemaNow(), seen ?? 0, seen ?? null);
  };
  /** A change of the schema that has nothing to do with the lines: what was known of them still is, if it was up to then. */
  const through = db.transaction((change: () => void) => {
    const known = home && shown()?.schema === schemaNow();
    change();
    if (known) say();
  });
  /** Triggers first: one left without its table would refuse every write to the Log. */
  const dropMarks = () => {
    for (const { type, name } of db.query("SELECT type, name FROM sqlite_master WHERE name IN (" + Object.keys(MARKS_SCHEMA).map((n) => `'${n}'`).join(", ") + ") ORDER BY type = 'trigger' DESC").all() as { type: string; name: string }[]) db.exec(`DROP ${type} ${name}`);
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
        say(0);
      }).immediate();
    // Apart from the tables above: without it the lines are as right, so an older Log's are never made again for it.
    if (home && ours() && !typed)
      db.transaction(() => {
        db.exec("DROP INDEX IF EXISTS task_lines_typed");
        db.exec(TYPED_INDEX);
      }).immediate();
    // Not as this version means them: gone at once, and written down again while Ducter works (`fill`).
    if (home && ours() && !marksMeant) db.transaction(dropMarks).immediate();
    // How far a first fill came counts only for the table it was filling: another one, made since, starts over.
    if (home && ours() && shown()?.schema !== schemaNow()) db.transaction(() => say(shown()?.schema === came ? undefined : 0)).immediate();
  } catch (err) {
    console.warn(`[log] the tasks' own lines couldn't be kept together, so a start reads slower: ${(err as Error).message}`);
  }
  /**
   * The first fill, for about `ms`: the events up to `left`, oldest first, as they lie in the file (a slow disk then reads
   * ahead by itself). `left` stays where it is until all are in, so an older Ducter that finds it half done does it over.
   * True: there is more to do.
   */
  const step = db.transaction((ms: number): boolean => {
    const left = ours() ? (leftNow() ?? 0) : 0; // no longer this version's: whoever made it so fills it
    if (!left) return false;
    // How far it came counts only for the table it was filling: another home may have made it anew since.
    const was = shown();
    let at = was?.schema === schemaNow() ? was.seen : 0;
    if (!at) say(0);
    const end = performance.now() + ms;
    const copy = db.query(`INSERT OR REPLACE INTO task_lines (${COLUMNS}) SELECT ${COLUMNS} FROM events WHERE seq > ? AND seq <= ? AND ${LINES}`);
    do {
      copy.run(at, Math.min(left, at + BIT));
      at = Math.min(left, at + BIT);
    } while (at < left && performance.now() < end);
    db.query("UPDATE task_lines_shown SET seen = ?").run(at < left ? at : 0);
    if (at >= left) db.exec("UPDATE task_lines_fill SET left = 0");
    return at < left;
  });
  const seen = db.transaction((read: () => unknown) => (whole() ? read() : undefined));
  const marksAt = () => db.query("SELECT seen, upto FROM task_lines_marks_fill").get() as { seen: number; upto: number } | null;
  const marksWhole = () => ((m) => !!m && m.seen >= m.upto)(marksAt());
  /** Once the lines are whole, for about `ms`: which of the next ones carry a mark. True: there is more to do. */
  const mark = db.transaction((ms: number): boolean => {
    if (!whole()) return false;
    const at = marksMeant ? marksAt() : null;
    if (!at) {
      const known = shown()?.schema === schemaNow();
      dropMarks();
      for (const sql of Object.values(MARKS_SCHEMA)) db.exec(sql);
      db.exec("INSERT INTO task_lines_marks_fill (one, seen, upto) SELECT 1, 0, COALESCE(MAX(seq), 0) FROM task_lines");
      if (known) say();
      return true;
    }
    if (at.seen >= at.upto) return false;
    const end = performance.now() + ms;
    const next = db.query("SELECT seq FROM task_lines WHERE seq > ? ORDER BY seq LIMIT 1 OFFSET ?");
    const put = db.query(`INSERT OR IGNORE INTO task_lines_marks (mark, seq) ${MARKS_IN("(SELECT seq, body FROM task_lines WHERE seq > ?1 AND seq <= ?2)")}`);
    let to = at.seen;
    do {
      const upto = Math.min(at.upto, (next.get(to, BIT - 1) as { seq: number } | null)?.seq ?? at.upto);
      put.run(to, upto);
      to = upto;
    } while (to < at.upto && performance.now() < end);
    db.query("UPDATE task_lines_marks_fill SET seen = ?").run(to);
    return to < at.upto;
  });
  return {
    whole,
    typed: () => ours() && typed,
    marked: (want) => want.length > 0 && want.every((m) => LINE_MARKS.includes(m)) && ours() && marksMeant && marksWhole(),
    read: <T>(read: () => T) => seen(read) as T | undefined,
    fill(ms = 25) {
      if (!home) return false;
      return step.immediate(ms) || (whole() && mark.immediate(ms));
    },
    through: (change) => void through.immediate(change),
  };
}
