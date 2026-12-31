// Takes a new set of the land's pictures (D1288) into the app: no code changes with them.
//   bun scripts/land-pack.ts <folder with index.json and the .webp files>
// index.json: { v, unit, geo, things, grounds, marks, sheets, pieces, ground }, as apps/web/src/land/pack.ts reads it. It writes
//   apps/web/static/land/          the pictures, and index.json with each file named by its content (kept for good by a browser)
//   packages/core/src/land-names.json  the names the home gives out, in their order
//   packages/core/src/web-land.ts      the files, for the compiled binary
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const from = process.argv[2];
if (!from) throw new Error("which folder?");
const root = join(import.meta.dir, "..");
const to = join(root, "apps/web/static/land");
const index = await Bun.file(join(from, "index.json")).json();
if (index.v !== 1) throw new Error(`a pack of version ${index.v}: this app reads 1`);

const files = new Set<string>([...index.sheets.map((s: { f: string }) => s.f), ...Object.values(index.ground as Record<string, { day: string; night: string }>).flatMap((g) => [g.day, g.night])]);
for (const kind of ["body", "shade"]) for (const [k, p] of Object.entries(index.pieces as Record<string, Record<string, Record<string, { s: number }>>>)) for (const env of ["day", "night"]) if (p[env]?.[kind] && !index.sheets[p[env]![kind]!.s]) throw new Error(`${k} (${env}) names a sheet that isn't there`);
// The kinds that say nothing of a thing (plain houses). A tablet with a word on it is no picture: it never goes in.
index.plain ??= ["hut"];
index.things = index.things.filter((k: string) => !k.startsWith("slab-"));
if (!index.plain.every((k: string) => index.things.some((x: string) => x.startsWith(`${k}-`)))) throw new Error("a plain kind without a picture");
const want = [...index.things.flatMap((k: string) => [`t/${k}`, `t/${k}-lit`]), ...index.grounds.flatMap((g: string) => ["T", "M", "E"].map((x) => `g/${g}/${x}`)), ...index.marks.map((m: string) => `mark/${m}`), "me", "rest", "pad/~", "mill/1"];
const missing = want.filter((k) => !index.pieces[k]?.day?.body || !index.pieces[k]?.night?.body);
if (missing.length) throw new Error(`no picture for ${missing.join(", ")}`);

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
const named = new Map<string, string>();
let bytes = 0;
for (const f of files) {
  if (!/^[\w~-]+\.webp$/.test(f)) throw new Error(`a name no address can have: ${f}`);
  const b = await Bun.file(join(from, f)).arrayBuffer();
  bytes += b.byteLength;
  await Bun.write(join(to, f), b);
  named.set(f, `${f}?v=${Bun.hash(b).toString(36).slice(0, 10)}`); // web.ts contentHash
}
for (const s of index.sheets) s.f = named.get(s.f);
for (const g of Object.values(index.ground) as Record<string, string>[]) for (const env of ["day", "night"]) g[env] = named.get(g[env]!)!;
await Bun.write(join(to, "index.json"), JSON.stringify(index));
await Bun.write(join(root, "packages/core/src/land-names.json"), `${JSON.stringify({ things: index.things, plain: index.plain, grounds: index.grounds, marks: index.marks })}\n`);
const list = readdirSync(to).filter((f) => f.endsWith(".webp")).sort();
await Bun.write(
  join(root, "packages/core/src/web-land.ts"),
  `// The land's pictures (D1288), as files so that the compiled binary holds them. Written by scripts/land-pack.ts.\nimport index from "../../../apps/web/static/land/index.json" with { type: "file" };\n${list.map((f, i) => `import p${i} from "../../../apps/web/static/land/${f}" with { type: "file" };`).join("\n")}\n\nexport const LAND: Record<string, [string, string]> = {\n  "land/index.json": [index as unknown as string, "application/json; charset=utf-8"],\n${list.map((f, i) => `  "land/${f}": [p${i}, "image/webp"],`).join("\n")}\n};\n`,
);
// The Mac works the page out by itself: what it should answer with these sizes.
if (Bun.spawnSync(["bun", join(root, "scripts/land-scenes.ts")], { stdout: "inherit", stderr: "inherit" }).exitCode) process.exit(1);
console.log(`${list.length} files, ${(bytes / 1048576).toFixed(1)} MB`);
