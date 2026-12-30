// How much of a read through Bun is the engine and how much is turning its JSON into rows.
//
//   HAWDB_JSON=<…/hawdb-bun/src/json.ts> bun binding.ts <a store bench.ts loaded> <kind>...
import { existsSync } from "node:fs";
import { join } from "node:path";

const pkg = "@nowledge/hawdb-bun";
const { loadHawDB } = await import(pkg);
const { parseLosslessJson } = await import(process.env.HAWDB_JSON!);
const [path, ...kinds] = process.argv.slice(2);
if (!path || !existsSync(path)) throw new Error("which store?");
const lib = loadHawDB(process.env.HAWDB_LIB || undefined);
const db = lib.open(existsSync(join(path, "log.hawdb")) ? join(path, "log.hawdb") : path);
const mid = (fn: () => void) => Array.from({ length: 5 }, () => { const t = performance.now(); fn(); return performance.now() - t; }).sort((a, b) => a - b)[2]!;
db.transaction((t: any) => {
  for (const kind of kinds) {
    const sql = "SELECT * FROM facts WHERE kind = $1 ORDER BY seq";
    let rows: any[] = [];
    const whole = mid(() => void (rows = t.querySQL(sql, [kind]).dicts()));
    const text = JSON.stringify({ columns: Object.keys(rows[0] ?? {}), rows: rows.map((r) => Object.values(r)) });
    const lossless = mid(() => void parseLosslessJson(text));
    const plain = mid(() => void JSON.parse(text));
    console.log(JSON.stringify({ kind, rows: rows.length, mb: +(text.length / 1e6).toFixed(2), wholeMs: +whole.toFixed(1), losslessParseMs: +lossless.toFixed(1), jsonParseMs: +plain.toFixed(1) }));
  }
});
db.close();
