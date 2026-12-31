// D1212 (design/backup.md "Who writes"): the name a running Ducter writes its backups under. Each one that arrives
// somewhere takes a new one, from a backup or a move alike: a bundle can be carried to two computers, or its old
// computer started again, and only by their names can the backups say that two are at it (backup-pieces.ts anotherAt).
import { randomBytes } from "node:crypto";
import type { Began } from "./backup-pieces.ts";

export const newWriter = () => randomBytes(6).toString("hex");
/** What lies in its places until `now` is of the one it was: nobody at work. A place by its own mark (backup-home.ts). */
export function anewWriter<C extends { writer: string; ran?: unknown; began?: Record<string, Began>; on?: { mark: string }; left?: { mark: string } }>(c: C, now: number): C {
  const places = new Set([...Object.keys(c.began ?? {}), ...[c.on, c.left].flatMap((x) => (x ? [x.mark] : []))]);
  return { ...c, ran: undefined, writer: newWriter(), began: Object.fromEntries([...places].map((p) => [p, { n: c.began?.[p]?.n ?? 0, at: now }])) };
}
