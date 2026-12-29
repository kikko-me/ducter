// D1210 (design/move.md §5a): a move and its way back between two real homes on this computer
// (`ducter up`), with every process killed (SIGKILL) at every step of the switch-over. What only this
// catches: two homes answering at once, a state with no way out, an event lost between the last write of
// the old one and the bundle, and a stand-in that doesn't come up, step down or tell a worker the way.
// A few seconds each, all of it real starts and stops; the states alone are in core/test/move-state.test.ts.
// One whole move and its way back, one from the app over a bad line, and one file's restore run every time; the kills where a move's or the link's code changes and
// for a release (.github/workflows/ci.yml, "link faults"), and here with LINK_FAULTS=all.
import { randomBytes } from "node:crypto";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { MoveVerb, MoveView } from "@ducter/protocol/src/arrive.ts";

const more = test.if(process.env.LINK_FAULTS === "all");
const MAIN = resolve(import.meta.dir, "../src/main.ts");
const MOVE = resolve(import.meta.dir, "../src/move.ts");
const I18N = resolve(import.meta.dir, "../src/i18n.ts");
const HOLD = resolve(import.meta.dir, "../src/hold.ts");

type Proc = ReturnType<typeof Bun.spawn> & { log: string };
type Side = "old" | "new";
let dir: string;
let env: Record<string, string>;
let port: Record<Side, number>;
const running = new Set<Proc>();
const lines = new Set<() => void>();
let watching = false;
let watched: Promise<void>;
let both: string[] = [];

const at = (s: Side) => `http://127.0.0.1:${port[s]}`;
const data = (s: Side) => join(dir, s);
const has = (s: Side, f: string) => existsSync(join(data(s), f));
let n = 0;
function spawn(args: string[], more: Record<string, string> = {}): Proc {
  const log = join(dir, `p${++n}.log`);
  const p = Object.assign(Bun.spawn([process.execPath, ...args], { env: { ...env, ...more }, stdout: Bun.file(log), stderr: Bun.file(`${log}.err`), stdin: "ignore" }), { log }) as Proc;
  running.add(p);
  void p.exited.then(() => running.delete(p));
  return p;
}
const read = (p: Proc) => (existsSync(p.log) ? readFileSync(p.log, "utf8") : "");
async function until(what: string, ok: () => unknown, ms = 30_000) {
  for (const end = Date.now() + ms; ; ) {
    if (await (async () => ok())().catch(() => false)) return void (process.env.MOVE_TIMES && console.error(`${(performance.now() / 1000).toFixed(1)} s  ${what}`));
    if (Date.now() > end) {
      const logs = readdirSync(dir).filter((f) => /^p\d+\.log/.test(f)).map((f) => `--- ${f}\n${readFileSync(join(dir, f), "utf8").slice(-1500)}`);
      throw new Error(`timed out: ${what}\n${logs.join("\n")}`);
    }
    await Bun.sleep(30);
  }
}
const health = async (s: Side) => (await (await fetch(`${at(s)}/health`, { signal: AbortSignal.timeout(2000) })).json()) as { headSeq?: number; away?: string; moving?: string };
/** One somebody has talked to: a new Ducter waiting for the other runs too, and is nobody's home yet. */
const isHome = async (s: Side) => ((h) => typeof h.headSeq === "number" && h.moving !== "new")(await health(s));
const isAway = async (s: Side, away: string) => (await health(s)).away === away;

/** The door a page uses. */
async function door(s: Side, verb?: MoveVerb): Promise<MoveView> {
  const r = await fetch(`${at(s)}/move`, { ...(verb ? { method: "POST", body: JSON.stringify(verb) } : {}), signal: AbortSignal.timeout(50_000) });
  return (await r.json()) as MoveView;
}
const stage = async (s: Side) => ((v) => v.arriving?.at ?? v.leaving?.at)(await door(s));
const reaches = (s: Side, ...stages: string[]) => until(`${s}: ${stages.join(" or ")}`, async () => stages.includes((await stage(s))!));

const ducter = (s: Side, ...args: string[]) => spawn([MAIN, ...args, "--port", String(port[s]), "--data-dir", data(s)]);
const up = (s: Side) => ducter(s, "up", "--headless", "--no-desktop");
async function run(s: Side, ...args: string[]): Promise<{ code: number; out: string }> {
  const p = ducter(s, "move", ...args);
  const code = await p.exited;
  return { code, out: read(p) };
}
async function kill(p: Proc) {
  p.kill("SIGKILL");
  await p.exited;
}
/** `ducter move --receive --listen`: asks the Ducter that runs there, or becomes it. */
async function listen(s: Side): Promise<{ p: Proc; code: string; address: string }> {
  const p = ducter(s, "move", "--receive", "--listen", "--host", "127.0.0.1", "--at", at(s));
  await until("it listens", () => /--code \S+/.test(read(p)));
  const [, address, code] = /--to (\S+) --code (\S+)/.exec(read(p))!;
  return { p, code: code!, address: address! };
}
/** `ducter move --to`, waiting at one step (file `at-<step>`) until it is killed or let on (file `go`). */
function send(s: Side, l: { code: string; address: string }, stopAt?: string): Proc {
  rmSync(join(dir, "go"), { force: true });
  const src = `
    import { existsSync, writeFileSync } from "node:fs";
    import { cmdMove } from ${JSON.stringify(MOVE)};
    import { translator } from ${JSON.stringify(I18N)};
    import { stopHolders } from ${JSON.stringify(HOLD)};
    process.exit(await cmdMove({
      t: translator("en"), dataDir: ${JSON.stringify(data(s))}, json: false, plan: false, computer: ${JSON.stringify(s)}, platform: process.platform,
      port: ${port[s]}, to: ${JSON.stringify(l.address)}, code: ${JSON.stringify(l.code)}, env: process.env, app: true, offerMs: ${stopAt ? 1000 : 15_000}, stopSessions: () => stopHolders(${JSON.stringify(data(s))}),
      async step(at) {
        if (at !== ${JSON.stringify(stopAt ?? "")}) return;
        writeFileSync(${JSON.stringify(dir)} + "/at-" + at, "");
        while (!existsSync(${JSON.stringify(dir)} + "/go")) await Bun.sleep(20);
      },
    }));`;
  const file = join(dir, `send${n}.ts`);
  writeFileSync(file, src);
  return spawn(["run", file]);
}
const reached = (step: string) => until(`the move is at ${step}`, () => existsSync(join(dir, `at-${step}`)));
const go = () => writeFileSync(join(dir, "go"), "");
async function done(p: Proc, code = 0) {
  expect({ code: await p.exited, out: read(p), err: code === 0 ? readFileSync(`${p.log}.err`, "utf8") : "" }).toMatchObject({ code });
  return read(p);
}

function events(s: Side): string[] {
  const db = new Database(join(data(s), "ducter.db"), { readonly: true });
  try {
    return (db.query("SELECT seq, kind, body FROM events ORDER BY seq").all() as object[]).map((e) => JSON.stringify(e));
  } finally {
    db.close();
  }
}
const bodies = (s: Side, kind: string): any[] => events(s).map((e) => JSON.parse(e)).filter((e) => e.kind === kind).map((e) => JSON.parse(e.body));
/** Everything the one that let go ever wrote is in the other, in the same order; none lost, none changed. */
function nothingLost(from: Side, to: Side) {
  const a = events(from);
  expect(a.some((e) => e.includes("the blue door"))).toBe(true);
  expect(events(to).slice(0, a.length)).toEqual(a);
}
const devices = (s: Side): string[] => {
  const db = new Database(join(data(s), "devices.db"), { readonly: true });
  try {
    return (db.query("SELECT id, kind, name FROM devices ORDER BY id").all() as { id: string; kind: string; name: string }[]).map((d) => `${d.id}|${d.kind}|${d.name}`);
  } finally {
    db.close();
  }
};
/** Each turn of a `where` task says which folder it is in and how many it has had there. */
const turns = (s: Side, tok: string) => events(s).flatMap((e) => new RegExp(`"output":"${tok} (turn \\d+ in [^"]+)"`).exec(JSON.parse(e).body)?.[1] ?? []);
async function talk(s: Side, text: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port[s]}/ws`);
  await new Promise<void>((r, no) => ((ws.onopen = () => r()), (ws.onerror = () => no(new Error("no socket")))));
  ws.send(JSON.stringify({ t: "hello" }));
  ws.send(JSON.stringify({ t: "send", text, clientId: crypto.randomUUID() }));
  await until("it is in the Log", () => events(s).some((e) => e.includes(text)));
  ws.close();
}
async function moved(from: Side, to: Side) {
  await until(`${to} runs`, () => isHome(to));
  expect(has(from, "move-gone.json")).toBe(true);
  nothingLost(from, to);
  await talk(to, `still here ${++n}`);
}

/** What the old one was told at its start is in this folder's Log: it is that Ducter, not an empty one somebody chose to start here. */
const isThatOne = (s: Side) => {
  try {
    return events(s).some((e) => e.includes("the blue door"));
  } catch {
    return false; // no Log there yet, or its folder is being put in place
  }
};
/**
 * Never two of the same Ducter: looked at all the time, whatever a test does. The old one answers as home before and
 * after the new one does on the moved Log, so it was home at that moment too, not only near it.
 */
async function watch() {
  while (watching) {
    const a = await isHome("old").catch(() => false);
    // Before the move its folder isn't there, and what answers on the port is another test's.
    const b = a && existsSync(data("new")) && (await isHome("new").catch(() => false));
    // The Log is read last, and only when both answer: opened while a Ducter starts, it would lock that one out.
    if (b && (await isHome("old").catch(() => false)) && isThatOne("new")) both.push(new Date().toISOString());
    await Bun.sleep(15);
  }
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "ducter-switch-"));
  for (const d of ["home", "bin", "worker"]) mkdirSync(join(dir, d));
  writeFileSync(join(dir, "worker/agents-seen.json"), JSON.stringify({ rows: [{ id: "claude-code", installed: true, loggedIn: true }] }));
  writeFileSync(join(dir, "bin/claude"), `#!/bin/sh\n[ "$1" = auth ] && echo '{"loggedIn":true}' || echo "2.1.0 (Claude Code)"\n`, { mode: 0o755 });
  for (const other of ["codex", "pi", "gemini", "nmem", "gh"]) writeFileSync(join(dir, "bin", other), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  env = { ...(process.env as Record<string, string>), HOME: join(dir, "home"), PATH: `${join(dir, "bin")}:${dirname(process.execPath)}:/usr/bin:/bin`, SHELL: "/bin/sh", DUCTER_SCRIPTED_MODEL: "1", DUCTER_HOLDER: "off", DUCTER_MEMORY: "off", DUCTER_PUSH: "off", DUCTER_LOCALE: "en", DUCTER_SAVED_KEY: "file", NO_COLOR: "1", GH_CONFIG_DIR: join(dir, "gh") };
  for (const k of ["DUCTER_PORT", "DUCTER_DATA_DIR", "DUCTER_HOST", "NODE_ENV"]) delete env[k];
  const free = [0, 0].map(() => Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } }));
  port = { old: free[0]!.port, new: free[1]!.port };
  for (const f of free) f.stop(true);
  both = [];
  watching = true;
  watched = watch();
}, 20_000);
afterEach(async () => {
  watching = false;
  await watched;
  for (const stop of lines) stop();
  lines.clear();
  for (const p of [...running]) await kill(p);
  // Whatever they started themselves: a worker whose stand-in was killed begins a new holder for a dead one.
  for (;;) {
    const left = Bun.spawnSync(["pgrep", "-f", dir]).stdout.toString().split("\n").filter(Boolean).map(Number);
    if (!left.length) break;
    for (const pid of left)
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        /* gone already */
      }
    await Bun.sleep(30);
  }
  rmSync(dir, { recursive: true, force: true });
  expect(both).toEqual([]);
}, 20_000);

async function start(): Promise<Proc> {
  const p = up("old");
  await until("the old one runs", async () => (await health("old")).moving === "new");
  await talk("old", "remember the blue door");
  return p;
}

test("a move and the way back: the new one runs, the old one says where, a computer that does tasks follows both times", async () => {
  env.DUCTER_HOLDER = "on"; // as shipped: the sessions' own process has to stop too
  const old = await start();
  const pair = ducter("old", "pair", "--worker", "--json");
  await pair.exited;
  const code = JSON.parse(read(pair).split("\n").find((l) => l.startsWith("{"))!).code;
  spawn([MAIN, "worker", "--data-dir", join(dir, "worker"), "--join", at("old"), "--code", code, "--name", "far"]);
  const online = async (s: Side) => ((await (await fetch(`${at(s)}/devices/online`)).json()) as { workers: { hello?: unknown }[] }).workers.some((w) => w.hello);
  await until("its worker is online", () => online("old"));
  const known = devices("old");
  // Work with a folder of its own and in a repository, finished and waiting for an answer.
  const repo = join(dir, "repo");
  mkdirSync(repo);
  for (const a of [["init", "-q", "-b", "main"], ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "first"]]) expect(Bun.spawnSync(["git", "-C", repo, ...a], { env }).exitCode).toBe(0);
  const ids: Record<string, string> = {};
  for (const [tok, how] of [["ownopen", "ask"], ["owndone", ""], ["repoopen", "ask"], ["repodone", ""]] as const) {
    await talk("old", `#soak task ${tok} where slow=0 ${how}${tok.startsWith("repo") ? ` in=${repo}` : ""}`);
    await until(`${tok} is there`, () => (ids[tok] = bodies("old", "task_open").find((b) => b.title === `soak ${tok}`)?.taskId));
    await until(`${tok} has reported`, () => bodies("old", "report").some((b) => b.taskId === ids[tok]));
  }
  const folder = Object.fromEntries(Object.keys(ids).map((tok) => [tok, turns("old", tok)[0]!.replace("turn 1 in ", "")]));
  expect(folder.ownopen).toContain(`${data("old")}/scratch/`);
  const goOn = async (s: Side, turn: number) => {
    for (const tok of Object.keys(ids)) await talk(s, `#soak send more${turn} ${ids[tok]}`);
    for (const tok of Object.keys(ids)) await until(`${tok} goes on in its folder`, () => turns(s, tok).at(-1) === `turn ${turn} in ${folder[tok]}`);
  };
  await talk("old", "#soak task t1 count=20 every=50 slow=0");
  await until("the task takes steps", () => events("old").some((e) => e.includes("t1 step 3")));

  const l = await listen("new");
  const out = await done(send("old", l));
  expect(out).toContain("the new one is running");
  await moved("old", "new");
  const steps = (s: Side) => events(s).flatMap((e) => /"output":"t1 step (\d+)"/.exec(JSON.parse(e).body)?.slice(1).map(Number) ?? []);
  await until("every step of the task, once", () => steps("new").length === 20);
  expect(steps("new")).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  await until("the worker is at the new one", () => online("new"));
  // The computer it left does tasks for it, and nobody paired anything.
  const names = async (s: Side) => ((await (await fetch(`${at(s)}/devices/online`)).json()) as { workers: { name: string }[] }).workers.map((w) => w.name).sort();
  await until("the old computer does tasks for the new one", async () => (await names("new")).join() === "far,old");

  await goOn("new", 2);

  // Its own app gets a place as well, in a file only it reads.
  const app = JSON.parse(readFileSync(join(data("old"), "move-app.json"), "utf8")) as { url: string; token: string };
  expect(statSync(join(data("old"), "move-app.json")).mode & 0o777).toBe(0o600);
  expect(app.url).toBe(`${at("new").replace("http", "ws")}/ws`);
  expect((await fetch(`${at("new")}/move`, { headers: { "x-forwarded-for": "192.168.1.9", authorization: `Bearer ${app.token}` } })).status).toBe(200);
  for (const p of running) for (const f of [p.log, `${p.log}.err`]) expect(readFileSync(f, "utf8")).not.toContain("dvc.");

  // The same process, now the one that says where it went. It proves nothing and starts nothing.
  expect(old.exitCode).toBeNull();
  await until("the old one says where it went", () => isAway("old", "gone"));
  // A task's own folder never travels: the way back keeps it, and whatever else was in the old folder.
  mkdirSync(join(data("old"), "scratch", "made"), { recursive: true });
  writeFileSync(join(data("old"), "scratch", "made", "letter.md"), "hello");
  writeFileSync(join(data("old"), "something-else"), "kept");
  expect((await fetch(`${at("old")}/.well-known/ducter-home?n=abcdefghijklmnop`)).status).toBe(503);
  expect(await (await fetch(at("old"))).text()).toContain(at("new"));
  expect((await run("old", "--other-is-gone", "--yes")).out).toContain("still there");
  expect((await run("old", "--unfreeze")).code).toBe(1);

  // Back: the same move the other way round. The one that stood in is the home again, in its own process.
  const back = await listen("old");
  await done(send("new", back));
  await moved("new", "old");
  expect(readFileSync(join(data("old"), "scratch", "made", "letter.md"), "utf8")).toBe("hello");
  expect(readFileSync(join(data("old"), "something-else"), "utf8")).toBe("kept");
  await until("the worker is back", () => online("old"));
  // Its place there ended with the way back; the one it came from has it now.
  await until("the other one does tasks for it", async () => (await names("old")).join() === "far,new");
  expect(devices("old").filter((d) => !d.endsWith("|new"))).toEqual(known);
  for (const f of ["worker.json", "move-app.json", "move-after.json"]) expect([f, has("old", f)]).toEqual([f, false]);
  expect(readdirSync(dir).filter((f) => /^(old|new)\./.test(f))).toEqual([]);
  // Everything they left there is here, and they are this computer's own again.
  await goOn("old", 3);
  // Each word once: no start hands a task an answer it already had.
  for (const tok of Object.keys(ids)) expect(turns("old", tok)).toEqual([1, 2, 3].map((n) => `turn ${n} in ${folder[tok]}`));
  expect(old.exitCode).toBeNull();
  expect(await back.p.exited).toBe(0);
}, 180_000);

more("the sender is killed at every step: before letting go it can be taken back or sent again, after it the new one starts", async () => {
  await start();
  for (const step of ["still", "packed", "sent"]) {
    rmSync(join(dir, `at-${step}`), { force: true });
    const l = await listen("new");
    const s = send("old", l, step);
    await reached(step);
    await kill(s);
    await until("the old one says it is held", () => isAway("old", "held")); // it starts over as that one
    expect(await door("old")).toEqual({ leaving: { at: "held", address: l.address }, broke: { why: "broke_off" } });
    expect((await run("old")).out).toContain("ducter move --unfreeze");
    if (step === "sent") {
      // It has everything and may still not start: not by itself, not by a guess, not on a bare yes.
      await kill(l.p);
      up("new");
      await reaches("new", "received");
      expect((await door("new", { do: "let_in", code: "AAAA-BBBB-CCCC-DDDD" })).broke).toEqual({ why: "wrong_code" });
      expect((await run("new", "--code", "AAAA-BBBB-CCCC-DDDD")).code).toBe(1);
      expect((await run("new", "--other-is-gone")).out).toContain("Nothing was changed");
      expect(await stage("new")).toBe("received");
    } else {
      await door("new", { do: "choose" });
      expect(await stage("new")).toBe("choose");
    }
    if (step !== "still") {
      expect((await door("old", { do: "stay" })).leaving?.at).toBe("idle");
      await until("the old one runs again", () => isHome("old"));
      await talk("old", `after ${step}`);
      expect(devices("old")).toEqual([]);
    }
    for (const p of [...running].slice(1)) await kill(p);
  }
  const l = await listen("new");
  const s = send("old", l, "gone");
  await reached("gone");
  await kill(s);
  await moved("old", "new"); // the stand-in gives the release
}, 120_000);

more("the old one is killed: while it stops, and after it let go; its sessions' own process ends all the same", async () => {
  env.DUCTER_HOLDER = "on";
  const old = await start();
  await talk("old", "#soak task t1 where count=3 every=20 slow=0");
  const holders = () => readdirSync(join(data("old"), "holders-home")).filter((v) => existsSync(join(data("old"), "holders-home", v, "holder.json"))).map((v) => (JSON.parse(readFileSync(join(data("old"), "holders-home", v, "holder.json"), "utf8")) as { pid: number }).pid);
  await until("its session has a process of its own", () => holders().length > 0);
  const [holder] = holders();
  await until("the task is done", () => events("old").some((e) => JSON.parse(e).kind === "report"));
  const l = await listen("new");
  const s = send("old", l, "still");
  await until("it is held", () => has("old", "move-held.json"));
  await kill(old);
  // Started again in the middle: still nobody's home.
  const again = up("old");
  await until("it stands in", () => isAway("old", "held"));
  await reached("still");
  await kill(again);
  go();
  expect(await done(s)).toContain("Leave `ducter up` running here");
  expect(() => process.kill(holder!, 0)).toThrow();
  await moved("old", "new");
  // Its folder is on the old one, which is off.
  const { taskId } = bodies("new", "task_open")[0];
  const waits = () => bodies("new", "task_state").filter((b) => b.taskId === taskId).at(-1);
  await until("it is on a computer that is off", () => waits()?.residency === "offline");
  const third = up("old");
  await until("it says where it went", () => isAway("old", "gone"));
  await until("and does tasks for it", async () => ((await (await fetch(`${at("new")}/devices/online`)).json()) as { workers: { name: string }[] }).workers.some((w) => w.name === "old"));
  await talk("new", `#soak send more ${taskId}`);
  await until("the task goes on there", () => turns("new", "t1").length === 2);
  expect(turns("new", "t1")).toEqual([1, 2].map((n) => `turn ${n} in ${data("old")}/scratch/${taskId}`));
  await kill(third);
}, 60_000);

more("the new one is killed: while it receives, after it received, and right after it was let in", async () => {
  await start();
  writeFileSync(join(data("old"), "agents-note.bin"), randomBytes(24 * 1024 * 1024));
  let l = await listen("new");
  const slow = await badLine(port.new, { everyMs: 30, bytes: 256 * 1024 });
  let s = send("old", { ...l, address: slow.address });
  await until("part of it is there", async () => ((a) => a?.at === "receiving" && a.got > 2 * 1024 * 1024)((await door("new")).arriving));
  await kill(l.p);
  // Started again it is new again, and what had come is thrown away; the old one can send again.
  up("new");
  await reaches("new", "choose");
  expect(await done(s, 1)).toContain("To send it again");
  expect(existsSync(`${data("new")}.incoming`)).toBe(false);
  slow.stop();

  l = await listen("new");
  expect(existsSync(`${data("new")}.coming`)).toBe(false);
  s = send("old", l, "sent");
  await reached("sent");
  for (const p of [...running]) if (p !== s && read(p).includes(data("new"))) await kill(p);
  go();
  const said = await done(s);
  const release = /ducter move --code (\S+)/.exec(said)![1]!;
  await until("the old one says where it went", () => isAway("old", "gone"));
  // Nobody runs, and the old one doesn't take over by itself.
  expect((await run("old")).out).toContain(release);

  const first = up("new");
  await until("it is let in", () => existsSync(join(`${data("new")}.incoming`, "move-arrived.json")) || has("new", "move-arrived.json"));
  await kill(first);
  up("new");
  await moved("old", "new");
}, 90_000);

more("the answer is lost and the two can't meet: the release typed by hand, then the new one gone for good", async () => {
  const old = await start();
  const l = await listen("new");
  const s = send("old", l, "sent");
  await reached("sent");
  await kill(l.p);
  go();
  const release = /ducter move --code (\S+)/.exec(await done(s))![1]!;
  await kill(old);
  const typed = ducter("new", "move", "--code", release);
  await moved("old", "new");
  // It burns down. The old one asks, says what is lost, and runs again.
  await kill(typed);
  const no = await run("old", "--other-is-gone");
  expect(no.code).toBe(1);
  expect(no.out).toContain("is lost");
  ducter("old", "move", "--other-is-gone", "--yes");
  await until("the old one runs again", () => isHome("old"));
  await talk("old", "back again");
}, 60_000);

/** A home network on a bad day: slow, and every connection cut after `cut` bytes (0: never). */
async function badLine(to: number, o: { everyMs: number; bytes: number; cut?: number }): Promise<{ address: string; stop(): void; cuts(): number }> {
  let cuts = 0;
  const all = new Set<Socket>();
  const server = createServer((a) => {
    const b = connect(to, "127.0.0.1");
    for (const s of [a, b]) all.add(s), s.on("error", () => {}), s.on("close", () => (all.delete(s), a.destroy(), b.destroy()));
    let through = 0;
    a.on("data", (d) => {
      through += d.length;
      if (o.cut && through > o.cut) return void (cuts++, a.destroy(), b.destroy());
      b.write(d);
      if (o.everyMs) a.pause(), setTimeout(() => a.resume(), (d.length / o.bytes) * o.everyMs);
    });
    b.on("data", (d) => void a.write(d));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const stop = () => (server.close(), all.forEach((s) => s.destroy()));
  lines.add(stop);
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, stop, cuts: () => cuts };
}

test("from the app, over a slow line that keeps breaking: every page asks one door, and strangers change nothing", async () => {
  // Without the sessions' own process here (a system that has none): closing a session at work isn't the task stopping.
  await start();
  writeFileSync(join(data("old"), "big.bin"), randomBytes(20 * 1024 * 1024));
  up("new");
  await reaches("new", "choose");
  expect((await door("new", { do: "fresh" })).arriving).toMatchObject({ at: "choose", fresh: true });
  const line = await badLine(port.new, { everyMs: 10, bytes: 1024 * 1024, cut: 6 * 1024 * 1024 });
  const w = (await door("new", { do: "wait", address: line.address, exact: true })).arriving;
  if (w?.at !== "waiting") throw new Error(JSON.stringify(w));
  expect(w.address).toBe(line.address);
  // Anyone on the network may knock; only who knows the code is let further.
  for (let i = 0; i < 12; i++) expect([403, 429]).toContain((await fetch(`${line.address}/move/send`, { method: "POST", headers: { "x-ducter-hello": "x.y", "x-ducter-move": "z" } })).status);
  expect((await fetch(`${line.address}/move/cancel`, { method: "POST" })).status).not.toBe(200);
  expect((await door("old", { do: "go", address: w.address, code: "ZZZZ-ZZZZ-ZZZZ" })).broke).toEqual({ why: "wrong_code" });
  expect((await door("new")).arriving).toEqual(w);
  expect(await isHome("old")).toBe(true);

  // Nothing else on this computer counts for the wrong guesses above: they came from its own address too.
  await kill([...running].at(-1)!);
  up("new");
  await reaches("new", "choose");
  const w2 = (await door("new", { do: "wait", address: line.address, exact: true })).arriving;
  if (w2?.at !== "waiting") throw new Error(JSON.stringify(w2));
  await talk("old", "#soak task t1 where nodone count=600 every=100 slow=0");
  await until("the task takes steps", () => events("old").some((e) => e.includes("t1 step 3")));
  const seen = new Set<string>();
  // Each looked at on its own: an answer the one is slow to give, as it stops, hid a stage the other had for a moment.
  let home = false;
  const looks = (["old", "new"] as const).map(async (s) => {
    while (!home) {
      seen.add(`${s} ${await stage(s).catch(() => "quiet")}`);
      if (s === "new") home = await isHome("new").catch(() => false);
      await Bun.sleep(5);
    }
  });
  const v = await door("old", { do: "go", address: w2.address, code: w2.code });
  expect(v).toEqual({ leaving: { at: "finishing", running: ["soak t1"] } });
  await door("old", { do: "go_now" });
  await moved("old", "new");
  // Stopped in the middle, it goes on where its folder is, by itself.
  await until("the task goes on", () => turns("new", "t1").length === 2);
  expect(new Set(turns("new", "t1").map((x) => x.replace(/^turn \d+ in /, ""))).size).toBe(1);
  await Promise.all(looks);
  // "starting" lasts a moment and a look can miss it: move-send.test.ts and core's move-door.test.ts hold it still.
  for (const s of ["old sending", "new receiving", "old gone"]) expect([...seen]).toContain(s);
  expect(line.cuts()).toBeGreaterThan(1);
  expect((await door("new")).arriving).toMatchObject({ at: "arrived", from: expect.any(String) });
  expect((await door("new", { do: "close" })).leaving?.at).toBe("idle");
  await until("the old one knows", async () => ((l) => l?.at === "gone" && l.taken && !l.code)((await door("old")).leaving));
}, 90_000);

more("the person stays, at every point before it let go", async () => {
  await start();
  writeFileSync(join(data("old"), "big.bin"), randomBytes(20 * 1024 * 1024));
  up("new");
  await reaches("new", "choose");
  const line = await badLine(port.new, { everyMs: 60, bytes: 256 * 1024 });
  for (const point of ["finishing", "packing", "sending"] as const) {
    if (point === "finishing") {
      await talk("old", "#soak task t1 count=400 every=100 slow=0");
      await until("the task takes steps", () => events("old").some((e) => e.includes("t1 step 3")));
    }
    const w = (await door("new", { do: "wait", address: line.address, exact: true })).arriving as { address: string; code: string };
    const v = await door("old", { do: "go", address: w.address, code: w.code });
    expect(v.broke).toBeUndefined();
    if (point === "finishing") expect(v.leaving).toEqual({ at: "finishing", running: ["soak t1"] });
    if (point !== "finishing") await door("old", { do: "go_now" }); // the task was stopped in the middle, and goes on each time
    if (point !== "finishing") await until(point, async () => [point, "sending"].includes((await stage("old"))!));
    // The Ducter that was asked may be the one stopping: a page asks again until it is answered.
    await until("it stays", async () => (await door("old", { do: "stay" })).leaving?.at === "idle");
    await until("the old one runs again", () => isHome("old"));
    await until("the new one waits again", async () => (await stage("new")) === "waiting");
    expect((await door("new")).broke).toBeUndefined();
    await talk("old", `stayed at ${point}`);
    expect(existsSync(`${data("old")}.outgoing`) || has("old", "move-held.json") || has("old", "move-after.json")).toBe(false);
  }
}, 120_000);

test("a backup restores, from the command line and from the page: refused while the other runs, started on the person's word", async () => {
  const old = await start();
  writeFileSync(join(data("old"), "public-url"), `${at("old")}\n`);
  const file = join(dir, "backup.ducter");
  const passphrase = "ABCD-EFGH-JKMN-PQRS";
  const piped = async (s: Side, ...args: string[]) => {
    const p = Bun.spawn([process.execPath, MAIN, "move", ...args, "--passphrase-stdin", "--port", String(port[s]), "--data-dir", data(s)], { env, stdin: new Blob([`${passphrase}\n`]), stdout: "pipe", stderr: "ignore" });
    return { out: await new Response(p.stdout).text(), code: await p.exited };
  };
  expect((await piped("old", "--bundle", file)).code).toBe(0);
  expect((await piped("new", "--receive", file)).out).toContain("ducter move --other-is-gone");
  expect((await run("new", "--other-is-gone", "--yes")).out).toContain("still there");
  // The page, over the same state; then again from a file put in Ducter's folder.
  up("new");
  await reaches("new", "received");
  expect((await door("new")).arriving).toMatchObject({ at: "received", copy: true });
  copyFileSync(file, join(data("new"), "backup.ducter"));
  const again = (await door("new", { do: "choose" })).arriving;
  expect(again).toMatchObject({ at: "choose", copies: [{ name: "backup.ducter" }] });
  expect((await door("new", { do: "copy", name: "backup.ducter", passphrase: "WRONG-ONE" })).broke).toEqual({ why: "passphrase" });
  await door("new", { do: "copy", name: "backup.ducter", passphrase });
  await reaches("new", "received");
  expect((await door("new", { do: "other_gone" })).broke).toEqual({ why: "other_runs", address: at("old") });
  await kill(old);
  await door("new", { do: "other_gone" });
  await until("it runs", () => isHome("new"));
  expect(events("new").some((e) => e.includes("the blue door"))).toBe(true);
  expect(has("new", "backup.ducter")).toBe(true); // the person's own file is not eaten
  await talk("new", "restored");
}, 60_000);
