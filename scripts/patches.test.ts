// D1281: a patched library whose version moves loses its patch without a word from `bun install`; the check says it.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { patchProblems } from "./check-patches.ts";

test("every library Ducter patches is used at the version its patch is for, with the patch in it", () => {
  expect(patchProblems(join(import.meta.dir, ".."))).toEqual([]);
});

test("a moved version, an unpatched copy and a missing patch file each say that the patch is gone", () => {
  const root = mkdtempSync(join(tmpdir(), "ducter-patches-"));
  const put = (f: string, body: string | object) => (mkdirSync(join(root, f, ".."), { recursive: true }), writeFileSync(join(root, f), typeof body === "string" ? body : JSON.stringify(body)));
  const said = () => patchProblems(root).join("\n");
  try {
    put("package.json", { patchedDependencies: { "@x/lib@1.0.0": "patches/lib.patch" } });
    put("patches/lib.patch", "--- a/dist/a.js\n+++ b/dist/a.js\n@@ -1 +1 @@\n-old\n+new\n");
    put("packages/one/package.json", { dependencies: { "@x/lib": "1.0.0" } });
    put("node_modules/@x/lib/package.json", { version: "1.0.0" });
    put("node_modules/@x/lib/dist/a.js", "new\n");
    expect(said()).toBe("");
    put("node_modules/@x/lib/dist/a.js", "old\n");
    expect(said()).toContain("the patch of @x/lib is gone: the installed dist/a.js");
    put("node_modules/@x/lib/package.json", { version: "1.1.0" });
    expect(said()).toContain("it is for 1.0.0, and 1.1.0 is installed for packages/one/package.json");
    put("packages/one/package.json", { dependencies: { "@x/lib": "1.1.0" } });
    expect(said()).toContain("it is for 1.0.0, and packages/one/package.json asks for 1.1.0");
    rmSync(join(root, "patches"), { recursive: true });
    expect(said()).toContain("the patch of @x/lib is gone: patches/lib.patch isn't there");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
