// Two finished changes of a real size, each with one mistake in it, in git repositories of their own: 3 files and 60.
// Used by demo-conductor.ts with DEMO_CHANGES=1; what a person must find is said beside each.
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

function repo(name: string, branch: string, before: Record<string, string>, after: Record<string, string | null>, moves: [string, string][] = []): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `${name}-`)));
  const git = (...a: string[]) => {
    const r = Bun.spawnSync(["git", "-c", "user.name=demo", "-c", "user.email=demo@example.invalid", ...a], { cwd: dir });
    if (r.exitCode) throw new Error(`git ${a[0]}: ${r.stderr}`);
  };
  const put = (f: string, s: string) => (mkdirSync(dirname(join(dir, f)), { recursive: true }), writeFileSync(join(dir, f), s));
  git("init", "-q", "-b", "main");
  for (const [f, s] of Object.entries(before)) put(f, s);
  git("add", ".");
  git("commit", "-qm", "start");
  git("checkout", "-qb", branch);
  for (const [a, b] of moves) mkdirSync(dirname(join(dir, b)), { recursive: true }), renameSync(join(dir, a), join(dir, b));
  for (const [f, s] of Object.entries(after)) s === null ? rmSync(join(dir, f)) : put(f, s);
  return dir;
}

/** Its work is committed, and is what a pull request on GitHub has. */
export function pushed(dir: string, branch: string): void {
  for (const a of [["add", "-A"], ["commit", "-qm", "work"], ["update-ref", `refs/remotes/origin/${branch}`, "HEAD"]]) Bun.spawnSync(["git", "-c", "user.name=demo", "-c", "user.email=demo@example.invalid", ...a], { cwd: dir });
}

/** 3 files. The mistake: a deleted note is kept 30 hours, not the 30 days asked for (src/notes/trash.ts, KEEP). */
export const trash = () =>
  repo(
    "trash",
    "ducter/trash",
    {
      "src/notes/delete.ts": `import { db } from "../db";\nimport { index } from "../search/index";\n\n/** Deletes a note and everything attached to it. */\nexport async function deleteNote(id: string, by: string) {\n  const note = await db.notes.get(id);\n  if (!note) return false;\n  if (note.owner !== by) throw new Error("not yours");\n  await db.files.deleteWhere({ note: id });\n  await db.notes.delete(id);\n  await index.remove(id);\n  return true;\n}\n`,
      "test/notes/delete.test.ts": `import { deleteNote } from "../../src/notes/delete";\nimport { db, note } from "../help";\n\ntest("a deleted note is gone", async () => {\n  const n = await note({ owner: "ada" });\n  await deleteNote(n.id, "ada");\n  expect(await db.notes.get(n.id)).toBeUndefined();\n});\n`,
      "README.md": "# shanque-app\n",
    },
    {
      "src/notes/delete.ts": `import { db } from "../db";\nimport { index } from "../search/index";\n\n/** Puts a note in the trash. It can be brought back until the trash is emptied (trash.ts). */\nexport async function deleteNote(id: string, by: string) {\n  const note = await db.notes.get(id);\n  if (!note || note.deletedAt) return false;\n  if (note.owner !== by) throw new Error("not yours");\n  await db.notes.update(id, { deletedAt: Date.now() });\n  await index.remove(id);\n  return true;\n}\n`,
      "src/notes/trash.ts": `import { db } from "../db";\nimport { index } from "../search/index";\n\n/** How long a deleted note can be brought back. */\nconst KEEP = 30 * 60 * 60 * 1000;\n\nexport const inTrash = (owner: string) => db.notes.where({ owner, deletedAt: { not: null } });\n\n/** Brings a note back, where it was. */\nexport async function restore(id: string, by: string) {\n  const note = await db.notes.get(id);\n  if (!note?.deletedAt) return false;\n  if (note.owner !== by) throw new Error("not yours");\n  await db.notes.update(id, { deletedAt: null });\n  await index.add(note);\n  return true;\n}\n\n/** Every night: what has been in the trash too long goes for good, with its files. */\nexport async function emptyTrash(now = Date.now()) {\n  const old = await db.notes.where({ deletedAt: { before: now - KEEP } });\n  for (const note of old) {\n    await db.files.deleteWhere({ note: note.id });\n    await db.notes.delete(note.id);\n  }\n  return old.length;\n}\n`,
      "test/notes/delete.test.ts": `import { deleteNote } from "../../src/notes/delete";\nimport { emptyTrash, inTrash, restore } from "../../src/notes/trash";\nimport { db, note } from "../help";\n\ntest("a deleted note goes to the trash, and comes back", async () => {\n  const n = await note({ owner: "ada" });\n  await deleteNote(n.id, "ada");\n  expect(await inTrash("ada")).toHaveLength(1);\n  await restore(n.id, "ada");\n  expect(await inTrash("ada")).toHaveLength(0);\n});\n\ntest("the trash is emptied in the end", async () => {\n  const n = await note({ owner: "ada" });\n  await deleteNote(n.id, "ada");\n  await emptyTrash(Date.now() + 365 * 86_400_000);\n  expect(await db.notes.get(n.id)).toBeUndefined();\n});\n`,
    },
  );

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const gen = (n: number, after: boolean) => `// Generated from api.yaml. Do not edit.\n${Array.from({ length: n }, (_, i) => `export interface Reply${i} {\n  id: string;\n  at: ${after ? "ZonedTime" : "string"};\n  title: string;\n}\n`).join("\n")}`;
const lock = (after: boolean) => `{\n  "lockfileVersion": 3,\n  "packages": {\n${Array.from({ length: 90 }, (_, i) => `    "node_modules/pkg-${i}": {\n      "version": "${after && i % 3 === 0 ? "2.1" : "2.0"}.${i}",\n      "integrity": "sha512-${(after && i % 3 === 0 ? "b" : "a").repeat(24)}${i}"\n    }`).join(",\n")}\n  }\n}\n`;

/** 60 files: every time is kept with its zone. The mistake: a reminder that repeats still adds 24 hours, so it moves
 *  by an hour when the clocks change (src/reminders/schedule.ts, next). 31 of the 60 are the same two lines. */
export function zoned() {
  const before: Record<string, string> = {}, after: Record<string, string | null> = {};
  const both = (f: string, a: string, b: string) => ((before[f] = a), (after[f] = b));
  const places = ["note", "list", "search", "tags", "folder", "share", "invite", "comment", "history", "trash", "export", "import", "print", "widget", "badge", "today", "week", "month", "agenda", "attach", "photo", "audio", "draw", "profile", "team", "billing", "about", "status", "sidebar", "toolbar", "menu"];
  for (const p of places) {
    const body = (imp: string, call: string) => `import { h } from "preact";\n${imp}\n\nexport function ${cap(p)}Time({ note }: { note: Note }) {\n  const at = ${call};\n  return <time dateTime={at.iso}>{at.words}</time>;\n}\n`;
    both(`src/ui/${p}/${cap(p)}Time.tsx`, body(`import { fromIso } from "../../time/iso";`, "fromIso(note.updatedAt)"), body(`import { fromZoned } from "../../time/zoned";`, "fromZoned(note.updatedAt)"));
  }
  after["src/time/zoned.ts"] = `/** A moment and the zone it was meant in: "2026-03-28T09:00[Europe/Paris]". */\nexport type ZonedTime = string & { readonly zoned: unique symbol };\n\nconst SHAPE = /^(\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d(?::\\d\\d)?)\\[([\\w/+-]+)\\]$/;\n\nexport function parse(s: string): { local: string; zone: string } {\n  const m = SHAPE.exec(s);\n  if (!m) throw new Error(\`not a zoned time: \${s}\`);\n  return { local: m[1]!, zone: m[2]! };\n}\n\nexport const zoned = (local: string, zone: string) => \`\${local}[\${zone}]\` as ZonedTime;\n\n/** The same clock time some days later, whatever the clocks do in between. */\nexport function addDays(t: ZonedTime, days: number): ZonedTime {\n  const { local, zone } = parse(t);\n  const d = new Date(\`\${local}Z\`);\n  d.setUTCDate(d.getUTCDate() + days);\n  return zoned(d.toISOString().slice(0, 16), zone);\n}\n\nexport function fromZoned(t: ZonedTime) {\n  const { local, zone } = parse(t);\n  return { iso: local, words: new Intl.DateTimeFormat(undefined, { timeZone: zone, dateStyle: "medium" }).format(toDate(t)) };\n}\n\nexport function toDate(t: ZonedTime): Date {\n  const { local, zone } = parse(t);\n  return instant(local, zone);\n}\n`;
  before["src/time/iso.ts"] = `export const fromIso = (s: string) => ({ iso: s, words: new Date(s).toLocaleDateString() });\n`;
  after["src/time/iso.ts"] = null;
  after["src/db/migrations/0042_zoned_times.sql"] = `alter table notes add column updated_zone text not null default 'UTC';\nalter table reminders add column zone text;\n\nupdate reminders r\n   set zone = coalesce(u.zone, 'UTC')\n  from users u\n where u.id = r.owner;\n\nalter table reminders alter column zone set not null;\n`;
  both("src/reminders/schedule.ts",
    `import { db } from "../db";\nimport { push } from "../push";\n\nconst DAY = 24 * 60 * 60 * 1000;\n\n/** When a reminder comes next. */\nexport function next(at: string, every: number): string {\n  return new Date(Date.parse(at) + every * DAY).toISOString();\n}\n\nexport async function run(now = Date.now()) {\n  for (const r of await db.reminders.due(now)) {\n    await push.send(r.owner, r.text);\n    if (r.every) await db.reminders.move(r.id, next(r.at, r.every));\n    else await db.reminders.done(r.id);\n  }\n}\n`,
    `import { db } from "../db";\nimport { push } from "../push";\nimport { parse, toDate, zoned, type ZonedTime } from "../time/zoned";\n\nconst DAY = 24 * 60 * 60 * 1000;\n\n/** When a reminder comes next, in the zone it was set in. */\nexport function next(at: ZonedTime, every: number): ZonedTime {\n  const { zone } = parse(at);\n  const then = new Date(toDate(at).getTime() + every * DAY);\n  return zoned(localIn(then, zone), zone);\n}\n\nexport async function run(now = Date.now()) {\n  for (const r of await db.reminders.due(now)) {\n    await push.send(r.owner, r.text);\n    if (r.every) await db.reminders.move(r.id, next(r.at, r.every));\n    else await db.reminders.done(r.id);\n  }\n}\n\nconst localIn = (d: Date, zone: string) => d.toLocaleString("sv", { timeZone: zone }).replace(" ", "T").slice(0, 16);\n`);
  for (const [f, what] of [["src/db/notes.ts", "note"], ["src/db/reminders.ts", "reminder"], ["src/sync/merge.ts", "side"], ["src/api/notes.ts", "reply"], ["src/api/reminders.ts", "reply"], ["src/export/calendar.ts", "event"]] as const)
    both(f, `import { db } from "./db";\n\n/** The newer of two. */\nexport function newer(a: ${cap(what)}, b: ${cap(what)}) {\n  return Date.parse(a.at) >= Date.parse(b.at) ? a : b;\n}\n\nexport const read = (row: Row): ${cap(what)} => ({ ...row, at: row.at });\n`, `import { db } from "./db";\nimport { toDate, zoned } from "../time/zoned";\n\n/** The newer of two, wherever each was written. */\nexport function newer(a: ${cap(what)}, b: ${cap(what)}) {\n  return toDate(a.at) >= toDate(b.at) ? a : b;\n}\n\nexport const read = (row: Row): ${cap(what)} => ({ ...row, at: zoned(row.at, row.zone) });\n`);
  for (const p of ["zoned", "schedule", "merge", "notes", "calendar", "reminders", "import", "today", "week"]) {
    const t = (z: boolean) => `import { read } from "../src/${p}";\n\ntest("${p} keeps the time", () => {\n  const at = ${z ? `"2026-03-28T09:00[Europe/Paris]"` : `"2026-03-28T08:00:00.000Z"`};\n  expect(read({ at }).at).toBe(at);\n});\n`;
    if (p === "zoned") after[`test/${p}.test.ts`] = t(true);
    else both(`test/${p}.test.ts`, t(false), t(true));
  }
  for (const p of ["note", "week", "month", "agenda"]) both(`test/__snapshots__/${p}.snap`, Array.from({ length: 40 }, (_, i) => `<time datetime="2026-03-${i}T08:00:00Z">`).join("\n") + "\n", Array.from({ length: 40 }, (_, i) => `<time datetime="2026-03-${i}T09:00">`).join("\n") + "\n");
  both("src/api/client.gen.ts", gen(160, false), gen(160, true));
  both("package-lock.json", lock(false), lock(true));
  both("package.json", `{\n  "name": "shanque-app",\n  "dependencies": { "preact": "10.0.0" }\n}\n`, `{\n  "name": "shanque-app",\n  "dependencies": { "preact": "10.0.0", "tz-data": "2026.1" }\n}\n`);
  both("docs/times.md", `# Times\n\nEvery time is UTC.\n`, `# Times\n\nEvery time is kept with the zone it was meant in. A reminder at 9:00 stays at 9:00 when the clocks change.\n`);
  both("src/i18n/en.json", `{ "reminder.at": "At %s" }\n`, `{ "reminder.at": "At %s", "reminder.zone": "%s time" }\n`);
  both("src/time/index.ts", `export { fromIso } from "./iso";\n`, `export { addDays, fromZoned, toDate, zoned, type ZonedTime } from "./zoned";\n`);
  const n = Object.keys(after).length;
  if (n !== 60) throw new Error(`zoned: ${n} files, not 60`);
  return repo("zoned", "ducter/zoned-times", before, after);
}

/** What isn't a plain rewrite: 5,000 lines, a picture, a binary, a renamed file with and without a change, a deleted
 *  one, an empty one, a long line, and a conflict nobody has settled. */
export function odd() {
  const words = (n: number, from: number, k: string) => Array.from({ length: n }, (_, i) => `  { id: ${from + i}, name: "${k} ${from + i}", at: ${1700000000 + i * 37} },`).join("\n");
  const list = (a: string) => `export const cities = [\n${a}\n];\n`;
  const pay = (min: string) => `import { db } from "../db";\n\nexport const MIN = ${min};\n\nexport async function charge(id: string, cents: number) {\n  if (cents < MIN) throw new Error("too small");\n  return db.charges.add({ id, cents });\n}\n`;
  const dir = repo(
    "odd",
    "ducter/cities",
    {
      "src/data/cities.ts": list(words(2500, 0, "Town")),
      "src/pay/charge.ts": pay("50"),
      "src/map/draw.ts": "export function draw(ctx: CanvasRenderingContext2D) {\n  ctx.fillStyle = \"#ff8a3d\";\n  ctx.fillRect(0, 0, 10, 10);\n}\n",
      "src/map/old-tiles.ts": Array.from({ length: 40 }, (_, i) => `export const tile${i} = "/tiles/${i}.png";`).join("\n") + "\n",
      "src/util/names.ts": "export const short = (s: string) => s.slice(0, 12);\nexport const long = (s: string) => s;\nexport const both = (s: string) => [short(s), long(s)];\n",
    },
    {
      "src/data/cities.ts": list(words(2500, 0, "City")),
      "src/map/tiles.ts": "export function draw(ctx: CanvasRenderingContext2D) {\n  ctx.fillStyle = \"#ff8a3d\";\n  ctx.fillRect(0, 0, 12, 12);\n}\n",
      "src/map/old-tiles.ts": null,
      "src/pay/.keep": "",
      "src/pay/index.ts": "export * from \"./charge.ts\";\n",
      "src/map/index.ts": "export * from \"./tiles.ts\";\nexport { default as pin } from \"./pin.png\";\n",
      "docs/map.md": `The map is drawn in tiles. ${"Each one is asked for as it comes into sight and let go once it is far, so a long scroll costs what a short one does. ".repeat(5)}\n`,
    },
    [["src/map/draw.ts", "src/map/tiles.ts"], ["src/util/names.ts", "src/text/names.ts"]],
  );
  const run = (...a: string[]) => Bun.spawnSync(["git", "-c", "user.name=demo", "-c", "user.email=demo@example.invalid", ...a], { cwd: dir });
  copyFileSync(join(import.meta.dir, "static/icon-192.png"), join(dir, "src/map/pin.png"));
  writeFileSync(join(dir, "src/map/world.bin"), Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 31) % 256)));
  writeFileSync(join(dir, "src/pay/charge.ts"), pay("100"));
  run("add", ".");
  run("commit", "-qm", "cities");
  run("checkout", "-q", "main");
  writeFileSync(join(dir, "src/pay/charge.ts"), pay("30"));
  run("commit", "-qam", "smaller charges");
  run("checkout", "-q", "ducter/cities");
  run("merge", "-q", "main");
  return dir;
}
