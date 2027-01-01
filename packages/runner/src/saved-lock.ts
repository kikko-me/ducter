// D1303: one Ducter at a time at the saved work, also where two run on one data folder (a home and one on another port, a home and a worker). The lock is SQLite's own on an
// empty file, which the system lets go when the process ends, however it ends, on a Mac, on Linux and on Windows: no process number, no time, nothing left to clean up.
// Nothing is ever written in the file, so a full disk locks as well. Taking it ends: whoever doesn't get it does without what it was for.
//
// Nobody else may open these files in a process that holds one: on a Mac and Linux, closing any handle of a file lets go of the process's locks on it.
import { Database } from "bun:sqlite";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Unsure } from "./run-git.ts";

/** `saving`: a save, a clearing and an expiry. `reading`: shared by all ways back; alone, whoever takes something away they may be reading. `parts`: copies going aside together. */
type Lock = "saving" | "reading" | "parts";
/** How long each is waited for. Tests: shorter. */
export const lockWaits = { saving: 60_000, back: 120_000, alone: 10_000, parts: 60_000 };
export class NoLock extends Unsure {
  /** `busy`: somebody has it. Otherwise this disk gives none, to anybody. */
  constructor(readonly busy: boolean) {
    super(busy ? "another Ducter on this computer is at the saved work" : "the saved work can't be locked on this disk");
  }
}
async function take(saved: string, lock: Lock, shared: boolean, ms: number): Promise<() => void> {
  const until = Date.now() + ms;
  for (;;) {
    let db: Database | undefined;
    try {
      await mkdir(join(saved, "locks"), { recursive: true, mode: 0o700 });
      const it = (db = new Database(join(saved, "locks", lock), { create: true, readwrite: true }));
      it.exec("PRAGMA busy_timeout=0");
      it.exec(shared ? "BEGIN" : "BEGIN EXCLUSIVE");
      if (shared) it.query("SELECT count(*) FROM sqlite_master").get(); // only a read takes it
      return () => {
        try {
          it.exec("ROLLBACK");
        } finally {
          it.close();
        }
      };
    } catch (e) {
      db?.close();
      if (!String((e as { code?: unknown }).code).startsWith("SQLITE_BUSY")) throw new NoLock(false);
    }
    if (Date.now() >= until) throw new NoLock(true);
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 60));
  }
}
/** Does `f` with the lock, or throws `NoLock` and doesn't. */
export async function locked<T>(saved: string, lock: Lock, f: () => Promise<T>, o: { shared?: boolean; ms: number }): Promise<T> {
  const free = await take(saved, lock, !!o.shared, o.ms);
  try {
    return await f();
  } finally {
    free();
  }
}
