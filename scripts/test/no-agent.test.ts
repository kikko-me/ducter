// scripts/test/no-agent.ts holds for every test: a real agent is never found or started, a test's own fake is.
import { expect, test } from "bun:test";
import { execFile, spawn } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cuaDriverBin } from "@ducter/protocol/src/which.ts";
import { realAgent } from "./no-agent.ts";

const OFF = /a real agent is off in tests/;

test("a real agent is never found or started, by its name, its path or its script", () => {
  for (const a of ["claude", "codex", "pi", "cua-driver"]) {
    expect(Bun.which(a)).toBeNull();
    expect(() => Bun.spawn([a, "--version"])).toThrow(OFF);
    expect(() => Bun.spawnSync({ cmd: [`/opt/homebrew/bin/${a}`] })).toThrow(OFF);
    expect(() => spawn(a, ["--version"])).toThrow(OFF);
    expect(() => spawn(`/opt/homebrew/bin/${a}`, ["--version"], { env: { PATH: "/usr/bin" } })).toThrow(OFF);
    expect(() => execFile(a, ["--version"], () => {})).toThrow(OFF);
  }
  expect(() => spawn("node", ["/opt/homebrew/bin/codex", "app-server"])).toThrow(OFF);
  expect(() => Bun.spawn(["/usr/bin/open", "-n", "-g", "/Applications/CuaDriver.app", "--args", "serve", "--socket", "/tmp/x.sock"])).toThrow(OFF);
  expect(realAgent("/usr/bin/git")).toBe(false);
});

test("a home in a temporary folder has no computer-use driver, unless one is named", () => {
  const which = () => "/opt/homebrew/bin/cua-driver";
  expect(cuaDriverBin({}, which, join(tmpdir(), "home"))).toBeUndefined();
  expect(cuaDriverBin({ DUCTER_DATA_DIR: "/private/tmp/x/data" }, which)).toBeUndefined();
  expect(cuaDriverBin({ DUCTER_CUA_DRIVER: "/x/cua-driver" }, which, "/tmp/home")).toBe("/x/cua-driver");
  expect(cuaDriverBin({ DUCTER_DATA_DIR: "/Users/ada/.ducter" }, which)).toBe(which());
  expect(cuaDriverBin({}, which)).toBe(which());
});

test("a fake one a test wrote runs", async () => {
  const dir = mkdtempSync(join(tmpdir(), "no-agent-"));
  writeFileSync(join(dir, "codex"), "#!/bin/sh\necho fake\n");
  chmodSync(join(dir, "codex"), 0o755);
  expect(Bun.which("codex", { PATH: dir })).toBe(join(dir, "codex"));
  const p = spawn("codex", [], { env: { PATH: dir } });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  await new Promise((r) => p.on("close", r));
  expect(out.trim()).toBe("fake");
});
