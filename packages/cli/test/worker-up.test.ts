// D1300: a worker says it is up (updates/alive.json) when its home has taken it in, and not before: an update waits for
// that word. Real workers, and a home that welcomes, says nothing, hangs up, or refuses.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const MAIN = resolve(import.meta.dir, "../src/main.ts");
test.concurrent.each(["welcomes", "says nothing", "hangs up", "refuses"] as const)("a home that %s", async (how) => {
  const d = mkdtempSync(join(tmpdir(), "ducter-up-"));
  let dials = 0;
  const home = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req, s) {
      if (new URL(req.url).pathname === "/health") return Response.json({ ok: true, version: "9.9.9" });
      if (req.headers.get("upgrade") && (dials++, how !== "refuses") && s.upgrade(req)) return;
      return new Response("{}", { status: how === "refuses" ? 401 : 200 });
    },
    websocket: {
      open: (ws) => void (how === "hangs up" && ws.close(4002, "bad hello")),
      message: (ws, m) => void (how === "welcomes" && String(m).includes('"hello"') && ws.send(JSON.stringify({ t: "welcome" }))),
    },
  });
  for (const x of ["data", "home", "bin"]) mkdirSync(join(d, x));
  for (const a of ["claude", "codex", "pi", "gemini", "grok", "cursor-agent", "nmem", "gh"]) writeFileSync(join(d, "bin", a), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(join(d, "data/agents-seen.json"), JSON.stringify({ rows: [] }));
  writeFileSync(join(d, "data/worker.json"), JSON.stringify({ url: home.url.origin, token: "x", deviceId: "d1", persona: "default", name: "far" }), { mode: 0o600 });
  const p = Bun.spawn([process.execPath, MAIN, "worker", "--data-dir", join(d, "data")], {
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
    env: { HOME: join(d, "home"), PATH: `${join(d, "bin")}:${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, SHELL: "/bin/sh", DUCTER_SAVED_KEY: "file", DUCTER_MEMORY: "off", DUCTER_LOCALE: "en", NO_COLOR: "1" },
  });
  const said = () => existsSync(join(d, "data/updates/alive.json"));
  try {
    for (const end = Date.now() + 40_000; Date.now() < end && !dials; ) await Bun.sleep(50);
    for (const end = Date.now() + (how === "welcomes" ? 20_000 : 3000); Date.now() < end && !said(); ) await Bun.sleep(50);
    expect([dials > 0, said()]).toEqual([true, how === "welcomes"]);
  } finally {
    p.kill("SIGKILL");
    await p.exited;
    await home.stop(true);
    rmSync(d, { recursive: true, force: true });
  }
}, 70_000);
