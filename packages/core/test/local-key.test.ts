// In the container image a loopback caller shows this folder's key (design/box.md): Ducter's Chrome is on
// that loopback too. The real thing, from inside Chrome's fence, is scripts/ci/image-check.sh.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { ensureLocalKey, LOCAL_KEY_FILE, localHeaders, localKeyMissing, useLocalKey } from "@ducter/protocol/src/local-key.ts";
import { createGate, isLocalRequest, openDeviceAuth } from "../src/auth.ts";
import { NOT_CARRIED } from "../src/move-state.ts";
import { tempDir } from "./helpers.ts";

let td: ReturnType<typeof tempDir>;
beforeEach(() => void (td = tempDir()));
afterEach(() => (useLocalKey(undefined), td.cleanup()));
const req = (path: string, headers: Record<string, string> = {}) => new Request(`http://127.0.0.1:7777${path}`, { headers: { host: "127.0.0.1:7777", ...headers } });

test("an ordinary computer: no key is made, sent or asked for", () => {
  useLocalKey(td.dir, false);
  ensureLocalKey(td.dir);
  expect(existsSync(join(td.dir, LOCAL_KEY_FILE))).toBe(false);
  expect(localHeaders()).toEqual({});
  expect(isLocalRequest(req("/ws"), "127.0.0.1")).toBe(true);
});

test("the image: a caller without the key is a stranger, also before there is one", async () => {
  useLocalKey(td.dir, true);
  expect(localKeyMissing()).toBe(true);
  expect(isLocalRequest(req("/ws"), "127.0.0.1")).toBe(false);
  ensureLocalKey(td.dir);
  const mine = localHeaders();
  ensureLocalKey(td.dir);
  expect(localHeaders()).toEqual(mine); // the stand-in and the next start keep it
  expect(statSync(join(td.dir, LOCAL_KEY_FILE)).mode & 0o777).toBe(0o600);
  expect(NOT_CARRIED.has(LOCAL_KEY_FILE)).toBe(true);
  const gate = createGate({ auth: openDeviceAuth(td.dir), trustLoopback: true });
  const status = async (r: Request, ip = "127.0.0.1") => ((g) => (g.pass ? g.via : g.response.status))(await gate.check(r, ip));
  expect(await status(req("/ws", mine))).toBe("local");
  expect(await status(req("/ws"))).toBe(401);
  expect(await status(req("/devices/online", { "x-ducter-local": "x".repeat(43) }))).toBe(401);
  expect(await status(req("/ws", mine), "172.17.0.1")).toBe(401); // the key opens nothing from outside
  expect(await status(req("/ws", { ...mine, "x-forwarded-for": "9.9.9.9" }))).toBe(401);
  expect(await status(req("/health"))).toBe(200);
  expect(await status(req("/mcp"))).toBe("local"); // an agent's own key is /mcp's to read
  expect(await status(req("/mcp"), "172.17.0.1")).toBe(401);
});
