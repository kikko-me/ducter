// D1101: a PR that changes only files in scripts/ci/desktop-unread.txt doesn't run the desktop app's
// tests (ci.yml, "what changed"). That holds only while the app's Go code reads none of them.
import { expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { Glob } from "bun";

const root = resolve(import.meta.dir, "..");
const unread = readFileSync(join(root, "scripts/ci/desktop-unread.txt"), "utf8").trim().split("\n");
const re = (l: string[]) => l.map((x) => new RegExp(x));
const [off, back] = [re(unread.filter((l) => !l.startsWith("!"))), re(unread.filter((l) => l.startsWith("!")).map((l) => l.slice(1)))];
const isUnread = (p: string) => off.some((r) => r.test(p)) && !back.some((r) => r.test(p));

test("nothing the desktop app's Go code reads outside its folder is called unread", () => {
  const read = new Set<string>();
  for (const f of new Glob("apps/desktop/**/*.go").scanSync(root)) {
    if (f === "apps/desktop/moving_live_test.go") continue; // runs a real CLI, by hand only (DUCTER_MOVE_LIVE): never in CI
    const src = readFileSync(join(root, f), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const at = (p: string) => {
      const full = resolve(root, dirname(f), p);
      const rel = relative(root, full);
      if (!rel.startsWith("..") && !rel.startsWith("apps/desktop") && !rel.startsWith(".") && rel && existsSync(full)) read.add(rel);
    };
    for (const m of src.matchAll(/"((?:\.\.\/)+[^"\n]*)"/g)) at(m[1]!);
    for (const m of src.matchAll(/Join\(((?:"[^"\n]*"(?:,\s*)?)+)/g)) at([...m[1]!.matchAll(/"([^"]*)"/g)].map((x) => x[1]).join("/"));
  }
  expect(read.size).toBeGreaterThan(20); // the scan still finds what it reads
  // A folder is read for what is in it.
  expect([...read].filter((p) => isUnread(statSync(join(root, p)).isDirectory() ? `${p}/x` : p))).toEqual([]);
});

test("what runs: a job is left out only when every changed file says so", () => {
  const runs = (...files: string[]) => {
    const r = Bun.spawnSync(["bash", join(root, "scripts/ci/what-runs.sh")], { stdin: Buffer.from(files.join("\n")) });
    return Object.fromEntries(r.stdout.toString().trim().split("\n").map((l) => l.split("="))) as Record<string, string>;
  };
  expect(runs("packages/core/src/keeps.ts", "design/decisions.md", "packages/cli/package.json")).toEqual({ desktop: "false", android: "false", link: "true", browser: "true", image: "true" });
  expect(runs("packages/core/src/keeps.ts")).toEqual({ desktop: "false", android: "false", link: "false", browser: "false", image: "false" });
  expect(runs("packages/core/src/keeps.ts", "apps/desktop/go.mod").desktop).toBe("true");
  expect(runs("packages/core/src/machine.ts").desktop).toBe("true"); // a Go test reads it
  expect(runs("packages/protocol/src/index.ts").desktop).toBe("true");
  expect(runs("a/new/folder.txt").desktop).toBe("true");
  expect(runs("apps/android/app/build.gradle.kts")).toMatchObject({ desktop: "false", android: "true" });
  expect(runs("packages/runner/src/session-link.ts").link).toBe("true");
  expect(runs("packages/cli/src/hold.ts").link).toBe("true");
  expect(runs("packages/core/src/saved/fill.ts").browser).toBe("true");
  expect(runs("packages/core/src/browser/run.ts")).toMatchObject({ browser: "true", image: "true" });
  expect(runs("docker/ducter.sh")).toMatchObject({ desktop: "false", image: "true" });
  expect(runs()).toEqual({ desktop: "true", android: "true", link: "true", browser: "true", image: "true" }); // the list couldn't be read
});
