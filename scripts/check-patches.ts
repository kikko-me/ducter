#!/usr/bin/env bun
// The libraries Ducter patches (package.json `patchedDependencies`) and the versions it uses are one thing (D1281).
// `bun install` drops a patch without a word when the library's version moves: this says so, by name.
// Fails when a package asks for another version than the patched one, or the installed copy lacks a line the patch adds.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** What is wrong with the patches of the tree at `root`, one line each. */
export function patchProblems(root: string): string[] {
  const json = (f: string) => JSON.parse(readFileSync(f, "utf8"));
  const out: string[] = [];
  const top = json(join(root, "package.json"));
  const users = ["package.json", ...new Bun.Glob("{packages,apps}/*/package.json").scanSync(root)].map((f) => ({ f, pkg: json(join(root, f)) }));
  for (const [key, file] of Object.entries<string>(top.patchedDependencies ?? {})) {
    const at = key.lastIndexOf("@");
    const [name, version] = [key.slice(0, at), key.slice(at + 1)];
    const gone = (why: string) => out.push(`the patch of ${name} is gone: ${why}. Is what it fixes in the new version? Then remove ${file}; else carry it over (bun patch ${name}).`);
    if (!existsSync(join(root, file))) {
      gone(`${file} isn't there`);
      continue;
    }
    const added = new Map<string, string[]>();
    let into: string[] = [];
    for (const l of readFileSync(join(root, file), "utf8").split("\n")) {
      if (l.startsWith("+++ b/")) added.set(l.slice(6), (into = []));
      else if (l.startsWith("+") && !l.startsWith("+++")) into.push(l.slice(1));
    }
    for (const { f, pkg } of users) {
      const asks = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
      if (!asks) continue;
      if (asks !== version) {
        gone(`it is for ${version}, and ${f} asks for ${asks}`);
        continue;
      }
      let dir = join(root, dirname(f));
      while (!existsSync(join(dir, "node_modules", name, "package.json")) && dir !== dirname(dir)) dir = dirname(dir);
      const lib = join(dir, "node_modules", name);
      if (!existsSync(lib)) gone(`${f} asks for it and it isn't installed`);
      else if (json(join(lib, "package.json")).version !== version) gone(`it is for ${version}, and ${json(join(lib, "package.json")).version} is installed for ${f}`);
      else
        for (const [part, lines] of added) {
          const has = existsSync(join(lib, part)) ? new Set(readFileSync(join(lib, part), "utf8").split("\n")) : new Set<string>();
          if (lines.some((l) => !has.has(l))) gone(`the installed ${part} (${f}) isn't the patched one; run bun install`);
        }
    }
  }
  return out;
}

if (import.meta.main) {
  const bad = patchProblems(join(import.meta.dir, ".."));
  for (const b of bad) console.error(b);
  if (bad.length) process.exit(1);
  console.log("patches: ok");
}
