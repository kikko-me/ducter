// A word that says a state on a card (" live") must not also be the name of a full-screen layer. The browser's
// live view is `.live`: fixed, over everything. A group at work wore the same word, stood on that layer, and
// covered the menu that opens over the list.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const web = join(import.meta.dir, "..");
const css = readFileSync(join(web, "static/app.css"), "utf8");
/** Every class that alone pins its element to the window. */
const layers = [...css.matchAll(/^\s*\.([\w-]+) ?\{[^}]*position: fixed/gm)].map((m) => m[1]!);

test("no state word in a class list is also the name of a layer fixed to the window", () => {
  expect(layers).toContain("live");
  const found: string[] = [];
  for (const f of readdirSync(join(web, "src")).filter((f) => f.endsWith(".tsx"))) {
    const src = readFileSync(join(web, "src", f), "utf8");
    for (const m of src.matchAll(/\? "((?: [\w-]+)+)" : ""/g)) for (const w of m[1]!.trim().split(" ")) if (layers.includes(w)) found.push(`${f}: "${w}"`);
  }
  expect(found).toEqual([]);
});
