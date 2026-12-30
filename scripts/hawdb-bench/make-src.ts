// The events every store below is given: `makeBigLog` (D1242: the kinds, streams, lengths and order counted on a real
// home), with its forty words replaced by text that compresses as a real Log does. Every word is made up.
//
//   bun scripts/hawdb-bench/make-src.ts <src.db> [scale]     1 = 750,000 events
//
// Aim (zlib level 6 on a home in use, 30,000 events in 300 places): each body alone 1.77 times smaller, 64 KB of
// neighbouring bodies together 3.44 times. Printed at the end, with the lengths.
import { Database } from "bun:sqlite";
import { rmSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { makeBigLog, rng } from "../../packages/core/test/fixtures/big-log.ts";

const [path, scale = "1"] = process.argv.slice(2);
if (!path) throw new Error("make-src.ts <src.db> [scale]");
const tmp = `${path}.biglog`;
for (const f of [path, tmp]) for (const s of ["", "-wal", "-shm"]) rmSync(f + s, { force: true });
const made = makeBigLog({ path: tmp, scale: Number(scale) });

const r = rng(7);
const int = (n: number) => Math.floor(r() * n);
const SYL = "ba be bi bo da de di do fa fi ga go ha he ka ke ki ko la le li lo ma me mi mo na ne ni no pa pe pi po ra re ri ro sa se si so ta te ti to va ve vi wa we za ar er in on st tr pl ex un al".split(" ");
const word = () => Array.from({ length: 1 + int(4) }, () => SYL[int(SYL.length)]).join("");
const VOCAB = Array.from({ length: 9000 }, word);
const HAN = Array.from({ length: 2400 }, (_, i) => String.fromCodePoint(0x4e00 + ((i * 7) % 20_000)));
const HANWORDS = Array.from({ length: 9000 }, () => Array.from({ length: 1 + int(3) }, () => HAN[int(HAN.length)]).join(""));
/** Few words often, many rarely. */
const zipf = (n: number) => Math.min(n - 1, Math.floor(Math.exp(r() ** 1.25 * Math.log(n))) - 1 + int(3));
const token = (): string => {
  const x = r();
  if (x < 0.86) return VOCAB[Math.max(0, zipf(VOCAB.length))]!;
  if (x < 0.91) return HANWORDS[Math.max(0, zipf(HANWORDS.length))]! + HANWORDS[int(HANWORDS.length)]!;
  if (x < 0.965) return `src/${VOCAB[int(60)]}/${VOCAB[int(400)]}.ts:${int(900)}`;
  if (x < 0.99) return String(int(100_000));
  return int(2 ** 32).toString(16);
};
let recent: string[] = []; // agents read the same file twice, and say a thing again
const text = (len: number): string => {
  let s = "";
  while (s.length < len) {
    if (recent.length > 20 && r() < 0.4) s += recent[recent.length - 1 - Math.floor(recent.length * r() ** 2.5)]!;
    else {
      const line = Array.from({ length: 3 + int(9) }, token).join(" ") + (r() < 0.4 ? "\n" : ". ");
      s += line;
      recent.push(line);
      if (recent.length > 400) recent = recent.slice(200);
    }
  }
  return s.slice(0, len).toWellFormed();
};
const redo = (v: unknown): unknown => {
  if (typeof v === "string") return v.length > 11 && v.includes(" ") && !v.includes("review_report") ? text(v.length) : v;
  if (Array.isArray(v)) return v.map(redo);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redo(x)]));
  return v;
};

const from = new Database(tmp, { readonly: true });
const to = new Database(path);
to.exec("PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; CREATE TABLE src (seq INTEGER PRIMARY KEY, ts TEXT, persona TEXT, stream TEXT, origin TEXT, kind TEXT, body TEXT, supersedes INTEGER)");
const put = to.prepare("INSERT INTO src VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
let raw = 0, alone = 0, packed = 0, pack: Buffer[] = [], size = 0, looked = 0;
const lens: number[] = [];
to.exec("BEGIN");
for (const e of from.query("SELECT * FROM events ORDER BY seq").iterate() as Iterable<any>) {
  const body = JSON.stringify(redo(JSON.parse(e.body)));
  put.run(e.seq, e.ts, e.persona, e.stream, e.origin, e.kind, body, e.supersedes);
  const b = Buffer.from(body);
  lens.push(b.length);
  if (Math.floor(e.seq / 100) % Math.max(1, Math.round(25 * Number(scale))) === 0) {
    (looked += b.length, alone += Math.min(b.length, deflateSync(b, { level: 6 }).length), pack.push(b), (size += b.length));
    if (size >= 65_536) ((packed += deflateSync(Buffer.concat(pack), { level: 6 }).length), (pack = []), (size = 0));
  }
  raw += b.length;
}
to.exec("COMMIT; VACUUM");
to.close();
from.close();
for (const s of ["", "-wal", "-shm"]) rmSync(tmp + s, { force: true });
lens.sort((a, b) => a - b);
const p = (q: number) => lens[Math.floor(lens.length * q)];
console.log(JSON.stringify({ events: made.events, tasks: made.tasks, bodiesMb: Math.round(raw / 1e6), meanBytes: Math.round(raw / lens.length), p50: p(0.5), p90: p(0.9), p99: p(0.99), aloneRatio: +(looked / alone).toFixed(2), blockRatio: +(looked / packed).toFixed(2) }));
