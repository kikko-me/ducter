// D1256: what a person knows a picture or a file by, when a backup lacks it: its own name, or what it is and the day it
// came up. Kept beside a path is only which entry it belongs to: the name is read from that entry whenever it is shown,
// so what the person has forgotten is in no file of Ducter's own.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Known, Some } from "@ducter/protocol/src/backup.ts";

const MEDIA = /^media\/([0-9a-f]{64})\.([a-z0-9]+)$/;
/** Which entry shows it first. */
export type Met = Record<string, number>;

/** Beside each lies a small list of what it is (`<id>.json`): without it the picture itself is still here. */
const kindOf = (ext: string): Known["kind"] => (ext === "json" ? "about" : /^(jpe?g|png|gif|webp|heic|avif|svg|bmp)$/.test(ext) ? "picture" : /^(mp4|mov|webm|m4v)$/.test(ext) ? "video" : /^(mp3|m4a|wav|ogg|aac|opus)$/.test(ext) ? "sound" : "file");
interface Ref {
  id?: unknown;
  name?: unknown;
  thumb?: { id?: unknown };
}
const refIn = (body: string, id: string): Ref | undefined => {
  try {
    const all = (JSON.parse(body) as { media?: unknown }).media;
    return Array.isArray(all) ? (all as Ref[]).find((x) => x?.id === id || x?.thumb?.id === id) : undefined;
  } catch {
    return undefined;
  }
};
/** Never made here, and nothing is written to it. One that nobody has open and that keeps its newest pages apart can't be opened to read only. */
function reading<T>(dir: string, f: (db: Database) => T): T | undefined {
  const path = join(dir, "ducter.db");
  if (!existsSync(path)) return undefined;
  let db: Database | undefined;
  try {
    try {
      db = new Database(path, { readonly: true });
      db.query("SELECT 1 FROM events LIMIT 1").get();
    } catch {
      db?.close();
      db = new Database(path, { readwrite: true, create: false });
    }
    db.exec("PRAGMA query_only = 1; PRAGMA busy_timeout = 2000");
    return f(db);
  } catch {
    return undefined; // said by what it is
  } finally {
    db?.close();
  }
}

/** Looked for once through the whole Log, so never in the process that serves. `had`: found before. */
export function metIn(dir: string, paths: string[], had: Met = {}): Met {
  const out: Met = {};
  const want = new Map<string, string[]>();
  for (const p of paths) {
    const id = MEDIA.exec(p)?.[1];
    if (!id) continue;
    if (had[p] !== undefined) out[p] = had[p];
    else want.set(id, [...(want.get(id) ?? []), p]);
  }
  if (want.size)
    reading(dir, (db) => {
      const ids = [...want.keys()];
      for (const r of db.query(`SELECT seq, body FROM events WHERE instr(body, '"media"') > 0 AND (${ids.map(() => "instr(body, ?) > 0").join(" OR ")}) ORDER BY seq`).iterate(...ids) as Iterable<{ seq: number; body: string }>) {
        for (const [id, ps] of want) if (refIn(r.body, id)) ps.forEach((p) => (out[p] = r.seq)), want.delete(id);
        if (!want.size) break;
      }
    });
  return out;
}

/** The same with what a person knows of each. */
export function withKnown<T extends Some>(dir: string, s: T, met: Met = {}): T {
  const of = s.some.filter((p) => MEDIA.test(p));
  if (!of.length) return s;
  const known: Record<string, Known> = {};
  for (const p of of) known[p] = { kind: kindOf(MEDIA.exec(p)![2]!) };
  if (of.some((p) => met[p] !== undefined))
    reading(dir, (db) => {
      const one = db.query("SELECT ts, stream, body FROM events WHERE seq = ?");
      for (const p of of) {
        const r = met[p] === undefined ? undefined : (one.get(met[p]!) as { ts: string; stream: string; body: string } | null);
        const ref = r && refIn(r.body, MEDIA.exec(p)![1]!);
        if (ref) known[p] = { ...known[p]!, at: r.ts, ...(r.stream.startsWith("task:") ? { task: true as const } : {}), ...(typeof ref.name === "string" && ref.name.trim() ? { name: ref.name.trim().slice(0, 120) } : {}) };
      }
    });
  return { ...s, known };
}
