// D1100 (design/link.md): a task on another computer through every kind of cut. Real processes: a home
// (`ducter up`), a worker (`ducter worker`) and, between them, a proxy this test cuts, or stalls the
// way a changed network does (both ends think the socket is open, and what is written is lost). The
// task takes numbered steps; the Log must hold each exactly once, from one start of its agent.
//
// Every CI run has one of these: the home killed in the middle of a turn. Eight bugs put into the link
// on purpose (2026-12-23) showed why: the unit tests (a few seconds) catch five; the three they miss
// (never attached after a restart, the number not saved, the worker never wired) are all caught by that
// one, and no other here catches anything it doesn't. The rest run where the link changes and for a
// release (.github/workflows/ci.yml, "link faults"), and here with LINK_FAULTS=all.
//
// LINK_FAULTS=all LINK_CUT_MS=600000 bun test packages/cli/test/link-faults.test.ts -t "cut" : the ten-minute cut.
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Socket } from "bun";
import pkg from "../package.json" with { type: "json" };

const MAIN = resolve(import.meta.dir, "../src/main.ts");
const CUT_MS = Number(process.env.LINK_CUT_MS ?? 4000);

let dir: string;
let env: Record<string, string>;
let port: number;
let proxy: ReturnType<typeof cuttable>;
const running = new Set<ReturnType<typeof Bun.spawn>>();

/** A TCP proxy: `pass` · `cut` (closes what is open, refuses the next) · `stall` (open, but nothing arrives). */
function cuttable(to: () => number) {
  let mode: "pass" | "cut" | "stall" = "pass";
  let rate = 0; // bytes a second each way; 0: as fast as it goes
  type Side = { peer?: Socket<Side>; wait: Buffer[]; dead?: boolean; slow?: Buffer[]; pump?: Timer };
  /** A slow network with a deep buffer: everything is taken at once and leaves at `rate`. */
  const pace = (s: Socket<Side>, b: Buffer) => {
    (s.data.slow ??= []).push(b);
    s.data.pump ??= setInterval(() => {
      let left = rate ? rate / 20 : Number.MAX_SAFE_INTEGER;
      while (left > 0 && s.data.slow!.length) {
        const head = s.data.slow![0]!;
        write(s, head.subarray(0, left));
        if (head.length > left) s.data.slow![0] = head.subarray(left);
        else s.data.slow!.shift();
        left -= head.length;
      }
      if (!s.data.slow!.length) clearInterval(s.data.pump), (s.data.pump = undefined);
    }, 50);
  };
  const open = new Set<Socket<Side>>();
  const write = (s: Socket<Side>, b: Buffer) => {
    if (s.data.wait.length) return void s.data.wait.push(b);
    const n = s.write(b);
    if (n < b.length) s.data.wait.push(b.subarray(Math.max(0, n)));
  };
  const drain = (s: Socket<Side>) => {
    const w = s.data.wait.splice(0);
    for (const b of w) write(s, b);
  };
  const handlers = {
    data(s: Socket<Side>, b: Buffer) {
      if (mode === "stall" || s.data.dead) return void (s.data.dead = true); // these bytes never arrive
      if (s.data.peer) (rate || s.data.peer.data.slow?.length ? pace : write)(s.data.peer, Buffer.from(b));
      else s.data.wait.push(Buffer.from(b));
    },
    drain,
    close(s: Socket<Side>) {
      open.delete(s);
      clearInterval(s.data.pump);
      if (!s.data.dead) s.data.peer?.end();
    },
    error() {},
  };
  const server = Bun.listen<Side>({
    hostname: "127.0.0.1",
    port: 0,
    socket: {
      ...handlers,
      async open(s) {
        s.data = { wait: [] };
        if (mode !== "pass") return void s.end();
        open.add(s);
        try {
          const up = await Bun.connect<Side>({ hostname: "127.0.0.1", port: to(), data: { wait: [], peer: s }, socket: handlers });
          open.add(up);
          const early = s.data.wait.splice(0);
          s.data.peer = up;
          for (const b of early) write(up, b);
        } catch {
          s.end();
        }
      },
    },
  });
  return {
    port: server.port,
    set(m: typeof mode) {
      mode = m;
      if (m === "cut") for (const s of open) s.terminate();
      if (m === "stall") for (const s of open) s.data.dead = true;
    },
    rate: (bytesPerSecond: number) => void (rate = bytesPerSecond),
    stop: () => server.stop(true),
  };
}

function spawn(args: string[], home: string) {
  const p = Bun.spawn([process.execPath, MAIN, ...args], { env: { ...env, HOME: join(dir, home) }, stdout: Bun.file(join(dir, `${home}-${Date.now()}.log`)), stderr: "inherit", stdin: "ignore" });
  running.add(p);
  return p;
}
const t0 = Date.now();
const mark = (what: string) => process.env.LINK_TIMES && console.error(`${((Date.now() - t0) / 1000).toFixed(1)} s  ${what}`);
async function until(what: string, ok: () => boolean | Promise<boolean>, ms = 30_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await (async () => ok())().catch(() => false)) return void mark(what);
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await Bun.sleep(50);
  }
}
async function startHome() {
  const p = spawn(["up", "--headless", "--no-desktop", "--port", String(port), "--data-dir", join(dir, "data")], "home");
  await until("the home is up", async () => (await fetch(`http://127.0.0.1:${port}/health`)).ok);
  return p;
}
const online = async () => ((await (await fetch(`http://127.0.0.1:${port}/devices/online`)).json()) as { workers: { hello?: unknown }[] }).workers.some((w) => w.hello);
const startWorker = (join_: string[] = []) => spawn(["worker", "--data-dir", join(dir, "wdata"), ...join_], "worker");
async function stop(p: ReturnType<typeof Bun.spawn>, sig: "SIGTERM" | "SIGKILL") {
  p.kill(sig);
  await p.exited;
  running.delete(p);
}

function events(): { kind: string; body: any }[] {
  const db = new Database(join(dir, "data", "ducter.db"), { readonly: true });
  try {
    return (db.query("SELECT kind, body FROM events WHERE stream LIKE 'task:%' ORDER BY seq").all() as { kind: string; body: string }[]).map((e) => ({ kind: e.kind, body: JSON.parse(e.body) }));
  } finally {
    db.close();
  }
}
const steps = () => events().flatMap((e) => (e.kind === "task_event" && e.body.tool?.output?.match(/^t1 step (\d+)$/) ? [Number(e.body.tool.output.split(" ").at(-1))] : []));
const starts = () => events().filter((e) => e.kind === "task_event" && e.body.text === "Working on t1.").length;
const reports = () => events().filter((e) => e.kind === "report" && e.body.state === "done").length;
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

async function openTask(count: number, every: number, where: "far" | "home" = "far") {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise<void>((r) => (ws.onopen = () => r()));
  ws.send(JSON.stringify({ t: "hello" }));
  ws.send(JSON.stringify({ t: "send", text: `#soak task t1 count=${count} every=${every} slow=0${where === "far" ? " dev=far" : ""}`, clientId: crypto.randomUUID() }));
  await until("the task takes steps", () => steps().length >= 5);
  ws.close();
}
async function once(count: number, ms = 60_000) {
  await until("the task reports", () => reports() > 0, ms).catch((err) => {
    throw new Error(`${err.message}; steps ${steps().length}, starts ${starts()}: ${JSON.stringify(events().slice(-6))}`);
  });
  // The report comes over HTTP and may pass the last steps, which come up the link.
  await until("the last step", () => steps().includes(count), 15_000).catch(() => {});
  expect(steps()).toEqual(upTo(count));
  expect(starts()).toBe(1);
  expect(reports()).toBe(1);
}

let home: ReturnType<typeof Bun.spawn>;
let worker: ReturnType<typeof Bun.spawn>;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "ducter-faults-"));
  for (const d of ["home", "worker", "bin", "wdata"]) mkdirSync(join(dir, d));
  // As any start but a computer's first: it knows its agents and dials at once.
  writeFileSync(join(dir, "wdata/agents-seen.json"), JSON.stringify({ rows: [{ id: "claude-code", installed: true, loggedIn: true }] }));
  // One agent, signed in, the same on every computer: with none the home answers nothing (D440), and
  // the ones really here must not count.
  writeFileSync(join(dir, "bin/claude"), `#!/bin/sh\n[ "$1" = auth ] && echo '{"loggedIn":true}' || echo "2.1.0 (Claude Code)"\n`, { mode: 0o755 });
  for (const other of ["codex", "pi", "gemini"]) writeFileSync(join(dir, "bin", other), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(join(dir, "bin/nmem"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  env = { ...(process.env as Record<string, string>), // No real agent on it: each would be asked for its version and sign-in at every start.
    PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:/usr/bin:/bin`, SHELL: "/bin/sh", DUCTER_SCRIPTED_MODEL: "1", DUCTER_HOLDER: "on", DUCTER_MEMORY: "off", DUCTER_PUSH: "off", DUCTER_LOCALE: "en", NO_COLOR: "1", GH_CONFIG_DIR: join(dir, "gh") };
  for (const k of ["DUCTER_PORT", "DUCTER_DATA_DIR", "NODE_ENV"]) delete env[k];
  const free = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  port = free.port;
  free.stop(true);
  proxy = cuttable(() => port);
  home = await startHome();
  const pair = Bun.spawn([process.execPath, MAIN, "pair", "--worker", "--json", "--data-dir", join(dir, "data"), "--port", String(port)], { env: { ...env, HOME: join(dir, "home") }, stdout: "pipe", stderr: "ignore", stdin: "ignore" });
  const code = JSON.parse((await new Response(pair.stdout).text()).split("\n").find((l) => l.startsWith("{"))!).code;
  mark("paired");
  worker = startWorker(["--join", `http://127.0.0.1:${proxy.port}`, "--code", code, "--name", "far"]);
  await until("the worker is online", online);
}, 60_000);
afterEach(async () => {
  for (const p of running) p.kill("SIGKILL"), await p.exited;
  running.clear();
  // The sessions' processes outlive the workers on purpose: only this test's own, by their cards.
  for (const holders of [join(dir, "wdata/holders"), join(dir, "data/holders-home")])
    for (const v of existsSync(holders) ? readdirSync(holders) : [])
      try {
        process.kill((JSON.parse(readFileSync(join(holders, v, "holder.json"), "utf8")) as { pid: number }).pid, "SIGKILL");
      } catch {
        /* gone already */
      }
  proxy.stop();
  rmSync(dir, { recursive: true, force: true });
}, 20_000);

const more = test.if(process.env.LINK_FAULTS === "all");
for (const sig of ["SIGTERM", "SIGKILL"] as const)
  (sig === "SIGKILL" ? test : more)(`the home restarts in the middle of a turn (${sig}): the same session, each step once`, async () => {
    await openTask(60, 100);
    await stop(home, sig);
    await Bun.sleep(1500);
    home = await startHome();
    await once(60);
  }, 120_000);

more("the link is cut in the middle of a turn: the same session, each step once", async () => {
  const count = Math.ceil(CUT_MS / 250) + 40;
  await openTask(count, 250);
  proxy.set("cut");
  await Bun.sleep(CUT_MS);
  proxy.set("pass");
  await once(count, 90_000);
}, 120_000 + CUT_MS * 2);

more("a half-open socket: what was written into it arrives once", async () => {
  await openTask(80, 100);
  proxy.set("stall");
  await Bun.sleep(2000);
  proxy.set("cut");
  proxy.set("pass");
  await once(80);
}, 120_000);

more("the turn ends while the link is cut: its report and its end arrive", async () => {
  await openTask(20, 50);
  proxy.set("cut");
  await Bun.sleep(4000);
  proxy.set("pass");
  await once(20);
}, 120_000);

/** The holder of the worker's sessions (hold.ts); it is not this test's child. */
const holderPid = (of = "wdata/holders") => (JSON.parse(readFileSync(join(dir, of, pkg.version, "holder.json"), "utf8")) as { pid: number }).pid;

// D1100 phase 2: an update of Ducter on the worker is this: its process ends and another begins.
for (const sig of ["SIGTERM", "SIGKILL"] as const)
  more(`the worker is replaced in the middle of a turn (${sig}): the same session, each step once`, async () => {
    await openTask(80, 100);
    await stop(worker, sig);
    await Bun.sleep(1500);
    worker = startWorker();
    await once(80);
  }, 120_000);

// D1300: what an update waits for before it takes a new version for a good one.
more("the worker starts while its home is away: it stays, and says it is up once the home is back and took it in", async () => {
  await Promise.all([stop(worker, "SIGTERM"), stop(home, "SIGTERM")]);
  const said = join(dir, "wdata/updates/alive.json");
  rmSync(said, { force: true });
  worker = startWorker();
  await Bun.sleep(8000); // some dials that nobody answers
  expect([worker.exitCode, existsSync(said)]).toEqual([null, false]);
  home = await startHome();
  await until("the worker is online", online, 60_000);
  await until("it says it is up", () => existsSync(said));
  expect(JSON.parse(readFileSync(said, "utf8")).version).toBe(pkg.version);
}, 120_000);

more("home and worker both restart in the middle of a turn: the same session, each step once", async () => {
  await openTask(80, 100);
  await Promise.all([stop(worker, "SIGKILL"), stop(home, "SIGKILL")]);
  await Bun.sleep(1000);
  worker = startWorker();
  home = await startHome();
  await once(80, 90_000);
}, 120_000);

more("the sessions' own process is killed in the middle of a turn: what it had said is there, and the task carries on", async () => {
  await openTask(60, 100);
  proxy.set("stall"); // the last of it only in its journal
  await Bun.sleep(1000);
  process.kill(holderPid(), "SIGKILL");
  proxy.set("cut");
  proxy.set("pass");
  await until("the task reports", () => reports() > 0, 60_000);
  const all = steps();
  const again = all.indexOf(1, 1); // resumed by id: the script counts from 1 again
  expect(again).toBeGreaterThan(10);
  expect(all.slice(0, again)).toEqual(upTo(again));
  expect(all.slice(again)).toEqual(upTo(60));
}, 120_000);

for (const sig of ["SIGTERM", "SIGKILL"] as const)
  more(`a task on the home itself, the home restarts in the middle of its turn (${sig}): the same session, each step once`, async () => {
    await openTask(60, 100, "home");
    await stop(home, sig);
    await Bun.sleep(1500);
    home = await startHome();
    await once(60);
  }, 120_000);

more("a task on the home itself, the process that keeps it is killed: what it had said is there, and the task carries on", async () => {
  await openTask(60, 100, "home");
  process.kill(holderPid("data/holders-home"), "SIGKILL");
  await until("the task reports", () => reports() > 0, 60_000);
  const all = steps();
  const again = all.indexOf(1, 1);
  expect(again).toBeGreaterThan(4);
  expect(all.slice(0, again)).toEqual(upTo(again));
  expect(all.slice(again)).toEqual(upTo(60));
}, 120_000);

// D1175 (research/327): one answer over a slow uplink. Sent whole, 13 MB at 2 Mbit/s says nothing for
// 53 s; both ends call a link dead after 45 s, so the file cut the link it was on, eight times in a row.
more("a big file over a slow link: it arrives, on the link it started on", async () => {
  const { workers } = (await (await fetch(`http://127.0.0.1:${port}/devices/online`)).json()) as { workers: { deviceId: string }[] };
  const size = 10 * 1024 * 1024;
  const path = join(dir, "worker/app.apk");
  writeFileSync(path, crypto.getRandomValues(new Uint8Array(65536)).toHex().repeat(size / 131072));
  await stop(home, "SIGTERM");
  // The person's Go was taken before the home went away: it goes on with the delivery by itself.
  const db = new Database(join(dir, "data", "ducter.db"));
  const add = (kind: string, body: object) => db.query("INSERT INTO events (seq, ts, persona, stream, origin, kind, body) SELECT max(seq) + 1, ?, 'default', 'task:t1', 'system', ?, ? FROM events").run(new Date().toISOString(), kind, JSON.stringify(body));
  add("task_open", { taskId: "t1", title: "Try the app", project: "", place: { kind: "none" }, harness: "claude-code", brief: "Try it." });
  add("bring", { bringId: "br_1", taskId: "t1", state: "coming", got: [], since: new Date().toISOString(), ask: { from: { device: workers[0]!.deviceId, name: "far" }, to: { device: "local", name: "home" }, items: [{ name: "app.apk", path, kind: "file", bytes: size }] } });
  db.close();
  home = await startHome();
  await until("the worker is back", online);
  proxy.rate(250_000);
  const drops = () => readdirSync(dir).filter((f) => f.startsWith("worker-")).map((f) => readFileSync(join(dir, f), "utf8")).join("").split("Lost the connection").length;
  const before = drops();
  const got = () => events().findLast((e) => e.kind === "bring")!.body.got as unknown[];
  await until("the file is here", () => got().length === 1, 110_000);
  expect(drops()).toBe(before);
}, 180_000);
