import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Database } from "bun:sqlite";
import { until } from "../../../scripts/test/wait.ts";
import { openLog } from "../src/log.ts";

// D1246: what the person told Ducter to forget is gone from the files, not only from what is read.
const inFiles = (path: string, word: string) => [path, `${path}-wal`].filter((f) => existsSync(f) && readFileSync(f).includes(word)).map((f) => f.slice(path.length) || "db");

/** What the partner said with something in it that was read from the agents' records: what can be forgotten. */
const read = (text: string) => ({ text, first: { starts: [{ id: "a", from: "claude-code", folder: "/x", text, words: text }], looked: ["claude-code"], look: true } }) as never;

const find = (path: string, word: string) => {
  const db = new Database(path);
  try {
    return db.query("SELECT rowid FROM events_fts WHERE events_fts MATCH ?").all(word);
  } finally {
    db.close();
  }
};

for (const old of [false, true])
  test(`a forgotten word is in none of the Log's files${old ? ", in a home made before this" : ""}`, async () => {
    const dir = mkdtempSync(join(tmpdir(), "ducter-forget-"));
    try {
      const path = join(dir, "ducter.db");
      const fill = (log: ReturnType<typeof openLog>, n: number) => {
        for (let i = 0; i < n; i++) log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: `line ${i} about the garden, the shed and number ${i * 7919}` } });
      };
      let log = openLog({ path, persona: "p" });
      fill(log, 300);
      // Long enough for pages of its own, and short: both are kept differently.
      log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: read(`quixotrope ${"and more of the same ".repeat(600)}`) });
      log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: read("the zanzifer record") });
      fill(log, 300);
      if (old) {
        log.close();
        const db = new Database(path);
        db.exec("PRAGMA secure_delete = OFF");
        for (const t of ["events_fts", "events_bg"]) db.exec(`INSERT INTO ${t}(${t}, rank) VALUES ('secure-delete', 0); INSERT INTO ${t}(${t}) VALUES ('optimize');`);
        db.close();
        log = openLog({ path, persona: "p" });
      }
      expect(inFiles(path, "zanzifer").length + inFiles(path, "quixotrope").length).toBeGreaterThan(1);
      log.forget!({});
      await until("the words gone from the files", () => !inFiles(path, "zanzifer").length && !inFiles(path, "quixotrope").length);
      expect(find(path, "zanzifer")).toEqual([]);
      expect(find(path, "garden").length).toBeGreaterThan(0);
      log.close();
      expect([inFiles(path, "zanzifer"), inFiles(path, "quixotrope")]).toEqual([[], []]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

test("another program reading the Log holds a forget up for no time, and it is still forgotten", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-forget-"));
  try {
    const path = join(dir, "ducter.db");
    const log = openLog({ path, persona: "p" });
    log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: read("the zanzifer record") });
    const other = new Database(path);
    other.exec("BEGIN");
    other.query("SELECT count(*) FROM events").get();
    const t = performance.now();
    log.forget!({});
    await new Promise((ok) => setTimeout(ok, 5)); // the first try, with the reader in the way
    expect(performance.now() - t).toBeLessThan(1500);
    expect(inFiles(path, "zanzifer")).not.toEqual([]);
    other.exec("COMMIT");
    other.close();
    log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "later" } });
    log.close();
    expect(inFiles(path, "zanzifer")).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
