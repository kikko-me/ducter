// D1210 (design/move.md §5a): the states of a move, each change made by at most one, and the stand-in
// that answers on the port of a folder that may not run. The whole of it between real processes, killed at
// every step: packages/cli/test/move-switch.test.ts.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import * as fs from "node:fs";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { openDeviceAuth } from "../src/auth.ts";
import { openLog } from "../src/log.ts";
import { startCore } from "../src/core.ts";
import { homeIdentity } from "../src/home-key.ts";
import { standAway } from "../src/move-away.ts";
import { arrive, canSwap, giveRelease, hold, incomingOf, incomingStand, isNewHome, letGo, lettersBefore, LOG_BACK, logCameBack, logFile, type LogFile, markLetter, mintAfter, MOVE_ARRIVED, MOVE_LETTERS, MOVE_RECEIVED, moveStand, newRelease, readArrived, releaseHash, saveOut, sendLock, settleMove, takeBack, takeOver, takeRelease, theirsIn, wayTo, writeDurable, type MoveOut } from "../src/move-state.ts";
import { addWay, readWays } from "../src/reach-book.ts";

let root: string;
let dir: string;
const stops: (() => void)[] = [];
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "ducter-move-state-"));
  dir = join(root, "home");
  mkdirSync(dir);
});
afterEach(() => {
  for (const s of stops.splice(0)) s();
  rmSync(root, { recursive: true, force: true });
});
const NEW = "http://127.0.0.1:2";
const out = (o: Partial<MoveOut> = {}): MoveOut => ({ v: 1, id: "m1", code: "ABCD-EFGH-JKMN-PQRS", address: "http://127.0.0.1:1", ways: [wayTo(NEW)], events: 3, at: "2026-12-28T00:00:00.000Z", ...o });
const received = (o: object = {}) => (mkdirSync(incomingOf(dir), { recursive: true }), writeDurable(join(incomingOf(dir), MOVE_RECEIVED), { v: 1, from: { computer: "old", partner: "Ducter" }, at: "2026-12-28T00:00:00.000Z", id: "m1", release: releaseHash("ABCD-EFGH-JKMN-PQRS"), ...o }));

test("only a home may run, and of letting go and taking back one wins", () => {
  hold(dir, 1);
  expect(moveStand(dir)).toBe("held");
  expect(() => startCore({ dataDir: dir })).toThrow(/to another computer/);
  expect(letGo(dir)).toBe(true);
  expect(takeBack(dir)).toBe(false);
  expect(moveStand(dir)).toBe("gone");
  expect(() => startCore({ dataDir: dir })).toThrow(/has moved to another computer/);
  expect(takeOver(dir)).toBe(true);
  hold(dir, 1);
  expect(takeBack(dir)).toBe(true);
  expect(letGo(dir)).toBe(false);
  expect(moveStand(dir)).toBe("home");
});

test("the release: this move's only, however it is typed, and said twice it is the same yes", () => {
  received();
  expect(takeRelease(dir, newRelease())).toBe("wrong");
  expect(takeRelease(dir, "ABCD-EFGH-JKMN-PQRS", "another")).toBe("wrong");
  expect(incomingStand(dir)).toBe("received");
  expect(takeRelease(dir, "abcd efgh jkmn pqrs")).toBe("ok");
  expect(incomingStand(dir)).toBe("arrived");
  expect(takeRelease(dir, "ABCD-EFGH-JKMN-PQRS", "m1")).toBe("ok");
  settleMove(dir);
  expect(takeRelease(dir, "ABCD-EFGH-JKMN-PQRS", "m1")).toBe("ok");
  expect(takeRelease(dir, newRelease(), "m1")).toBe("none");
});

test("a copy from a file has no release", () => {
  received({ id: undefined, release: undefined });
  expect(takeRelease(dir, "ABCD-EFGH-JKMN-PQRS")).toBe("none");
  expect(incomingStand(dir)).toBe("received");
});

test("arriving leaves the old computer's own addresses and name behind, and leads with this one's", () => {
  received({ ways: [wayTo(NEW)] });
  for (const [k, u] of [["tailnet", "https://old.tail1.ts.net"], ["lan", "http://192.168.1.2:7777"], ["domain", "https://ducter.example.com"]] as const) addWay(incomingOf(dir), k, u, { env: {} });
  writeFileSync(join(incomingOf(dir), "device-name"), "Old Mac\n");
  expect(arrive(dir)).toBe(true);
  settleMove(dir);
  const ways = readWays(dir, { env: {} });
  expect(ways.map((w) => w.url).sort()).toEqual([NEW, "https://ducter.example.com"]);
  expect(ways.find((w) => w.primary)?.url).toBe(NEW);
  expect(existsSync(join(dir, "device-name"))).toBe(false);
});

const say = (folder: string, text: string) => {
  mkdirSync(folder, { recursive: true });
  const log = openLog({ path: join(folder, "ducter.db"), persona: "default" });
  log.append({ stream: "persona:default", origin: "user", kind: "user_msg", body: { text } as never });
  log.close?.();
};
const theirs = () => (received(), writeFileSync(join(incomingOf(dir), "persona.json"), '{"name":"theirs"}'));
const here = () => readdirSync(root).filter((n) => !n.startsWith("copy")).sort();

test("what was let in takes this folder's place, and a kill at each of its steps is finished by the next start", () => {
  writeFileSync(join(dir, "persona.json"), '{"name":"blank"}');
  mkdirSync(join(dir, "tools"));
  writeFileSync(join(dir, "tools/agent"), "installed meanwhile");
  writeFileSync(join(dir, "mine.ducter"), "a copy of the person's");
  theirs();
  settleMove(dir);
  expect(readFileSync(join(dir, "persona.json"), "utf8")).toContain("blank"); // received only: nothing moves
  expect(arrive(dir)).toBe(true);
  const [incoming, before] = [incomingOf(dir), `${incomingOf(dir).replace(/incoming$/, "before")}`];
  cpSync(root, `${root}-kept`, { recursive: true });
  stops.push(() => rmSync(`${root}-kept`, { recursive: true, force: true }));
  // Killed after nothing, the first rename, the second, one of its things taken out, all of them.
  const kills: (() => void)[] = [
    () => {},
    () => renameSync(dir, before),
    () => (renameSync(dir, before), renameSync(incoming, dir)),
    () => (renameSync(dir, before), renameSync(incoming, dir), renameSync(join(before, "tools"), join(dir, "tools"))),
    () => (renameSync(dir, before), renameSync(incoming, dir), renameSync(join(before, "tools"), join(dir, "tools")), renameSync(join(before, "mine.ducter"), join(dir, "mine.ducter"))),
  ];
  for (const kill of kills) {
    for (const n of readdirSync(root)) rmSync(join(root, n), { recursive: true, force: true });
    cpSync(`${root}-kept`, root, { recursive: true });
    kill();
    settleMove(dir);
    settleMove(dir);
    // What somebody had named here is kept beside, once, and said by the one that came.
    const [, aside, ...more] = here();
    expect([more, readFileSync(join(root, aside!, "persona.json"), "utf8")]).toEqual([[], '{"name":"blank"}']);
    expect(readArrived(dir)?.aside).toEqual({ at: join(realpathSync(root), aside!), what: ["settings"] });
    expect(readFileSync(join(dir, "persona.json"), "utf8")).toContain("theirs");
    expect(readFileSync(join(dir, "tools/agent"), "utf8")).toBe("installed meanwhile");
    expect(existsSync(join(dir, "mine.ducter"))).toBe(true);
    expect(moveStand(dir)).toBe("home");
  }
});

// Which names count isn't a list of what is worth keeping: it is the short one of what Ducter writes by itself, and all else is somebody's.
test("nothing somebody has here goes for what arrives: every name but what a Ducter writes by itself, a new one too", () => {
  for (const [name, what] of [["saved/p.enc", "saved"], ["projects.json", "settings"], ["settings.json", "settings"], ["apps/x/data.json", "files"], ["media/a.jpg", "files"], ["keys.env", "settings"], ["made-up-next-year.json", "settings"], ["partner/CLAUDE.md", "settings"]] as const) {
    rmSync(root, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    theirs();
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), "A_KEY=here");
    expect(theirsIn(dir)).toEqual([name.split("/")[0]!]);
    // As a start finds it, without what `arrive` does first (a key typed here goes along).
    renameSync(join(incomingOf(dir), MOVE_RECEIVED), join(incomingOf(dir), MOVE_ARRIVED));
    settleMove(dir);
    const aside = here().find((n) => n.startsWith("home.before-"))!;
    expect([name, readFileSync(join(root, aside, name), "utf8"), readArrived(dir)?.aside?.what]).toEqual([name, "A_KEY=here", [what]]);
  }
  // A key the home that came has as well is no reason, nor is a folder with nothing in it.
  mkdirSync(join(root, "a/media"), { recursive: true });
  mkdirSync(join(root, "b"));
  for (const x of ["a", "b"]) writeFileSync(join(root, x, "keys.env"), "A_KEY=here\n");
  // Nor what opening its page leaves; one thing chosen there is.
  const [say, a] = [(n: string, x: object) => writeFileSync(join(root, "a", n), JSON.stringify(x)), () => theirsIn(join(root, "a"), join(root, "b"))];
  for (const [name, seen, chosen] of [["settings.json", { uiLocales: ["zh"] }, { localAgents: false }], ["push.json", { vapid: {}, subs: [], settings: { quiet: null, done: false } }, { settings: { quiet: null, done: true } }]] as const) {
    say(name, seen);
    expect(a()).toEqual([]);
    say(name, { ...seen, ...chosen });
    expect(a()).toEqual([name]);
    say(name, seen);
  }
  // What a Ducter has written by its first start, with its partner, is nobody's.
  mkdirSync(join(root, "a/partner/.claude"), { recursive: true });
  mkdirSync(join(root, "a/oo-signed-out"));
  for (const x of [".doctor-passed", "partner/state.json", "partner/.claude/settings.local.json"]) writeFileSync(join(root, "a", x), "{}");
  expect([theirsIn(join(root, "a")), theirsIn(join(root, "a"), join(root, "b"))]).toEqual([["keys.env"], []]);
});

test("one that 0.1.324 received in this folder's own place waits beside it, and a new Ducter starts here", () => {
  received();
  renameSync(incomingOf(dir), join(root, "x"));
  rmSync(dir, { recursive: true });
  renameSync(join(root, "x"), dir);
  settleMove(dir);
  expect([existsSync(dir), incomingStand(dir)]).toEqual([false, "received"]);
  expect(takeRelease(dir, "ABCD-EFGH-JKMN-PQRS", "m1")).toBe("ok");
  settleMove(dir);
  expect(here()).toEqual(["home"]);
});

test("what the tidy saw stays with the computer, and how far a Log was read goes with that Log (D1303)", () => {
  const books = { "tidy-book.json": '{"plans":{}}', "disk-account.json": '{"visits":{"upto":900,"by":{}}}', "docker-mark/docker": "#!/bin/sh\n" };
  const write = () => Object.entries(books).forEach(([n, t]) => (mkdirSync(dirname(join(dir, n)), { recursive: true }), writeFileSync(join(dir, n), t)));
  const there = () => Object.keys(books).filter((n) => existsSync(join(dir, n)));
  write();
  expect([theirsIn(dir), isNewHome(dir)]).toEqual([[], true]); // none of them makes a computer used
  // What arrives has another Log, an older one from a backup too: it is read from its beginning.
  for (const mine of [false, true]) {
    write();
    if (mine) writeFileSync(join(dir, "settings.json"), '{"theme":"x"}'); // somebody's folder, kept aside whole
    received({ id: undefined, release: undefined });
    arrive(dir);
    settleMove(dir);
    expect(there()).toEqual(["tidy-book.json", "docker-mark/docker"]);
  }
});

test("a Log that came back from a copy is known by it, however it came; one whose old home stood still and said so lost nothing (D1303)", () => {
  const log = (d: string) => writeFileSync(join(d, "ducter.db"), "x");
  const start = (head: number) => (lettersBefore(dir, head, () => true), logCameBack(dir, head));
  const come = (by: () => unknown, carried?: number) => {
    received();
    log(incomingOf(dir));
    if (carried !== undefined) writeFileSync(join(incomingOf(dir), LOG_BACK), JSON.stringify({ v: 1, upTo: carried }));
    by();
    settleMove(dir);
  };
  const code = "ABCD-EFGH-JKMN-PQRS";
  log(dir);
  expect([start(10), start(20)]).toEqual([0, 0]);
  come(() => takeRelease(dir, code, "m1", "old home"), 0);
  expect([start(30), start(40)]).toEqual([0, 0]);
  come(() => takeRelease(dir, code, "m1", "old home"), 7); // it had come back from a copy before it moved
  expect([start(50), start(60)]).toEqual([7, 7]);
  come(() => takeRelease(dir, code, "m1", "old home")); // packed by a Ducter that can't say
  expect([start(70), start(80)]).toEqual([70, 70]);
  come(() => takeRelease(dir, code), 0); // typed: the old one may have gone on
  expect([start(90), start(95)]).toEqual([90, 90]);
  come(() => arrive(dir), 0);
  expect(start(100)).toBe(100);
  // The Log's file copied over the one that ran here: same file, same marks.
  writeFileSync(join(dir, "disk-account.json"), JSON.stringify({ visits: { upto: 150, by: {} } }));
  expect(start(149)).toBe(100);
  expect(start(120)).toBe(120);
  expect([existsSync(join(dir, "disk-account.json")), start(200)]).toEqual([false, 120]);
});

test("something said here after all is kept aside, whole; one that had let go is not", () => {
  say(dir, "wait, one thing");
  theirs();
  arrive(dir);
  settleMove(dir);
  const aside = here().find((n) => n.startsWith("home.before-"))!;
  expect(isNewHome(join(root, aside))).toBe(false);
  expect(isNewHome(dir)).toBe(true);
  // A move back: the old folder is the same Ducter, older.
  say(dir, "again");
  hold(dir, 1);
  letGo(dir);
  theirs();
  arrive(dir);
  settleMove(dir);
  expect(here()).toEqual(["home", aside]);
});

test("a data folder that is a link stays one, and one that can't be replaced is known before anything is sent", () => {
  renameSync(dir, join(root, "copy-real"));
  symlinkSync(join(root, "copy-real"), dir);
  theirs();
  arrive(dir);
  settleMove(dir);
  expect(readFileSync(join(root, "copy-real/persona.json"), "utf8")).toContain("theirs");
  expect(readFileSync(join(dir, "persona.json"), "utf8")).toContain("theirs");
  expect(canSwap(dir)).toBe(true);
  expect(here()).toEqual(["home"]);
  expect(canSwap("/")).toBe(false);
});

test("this computer's place in the moved list: made once, the same on a second try, gone without a trace when it stays", () => {
  const list = () => ((a) => ((l) => (a.close(), l))(a.list()))(openDeviceAuth(dir));
  const a = mintAfter(dir, { computer: "old", platform: "darwin-arm64", app: true });
  expect(mintAfter(dir, { computer: "old", platform: "darwin-arm64", app: true })).toEqual(a);
  expect(list().map((d) => [d.id, d.kind, d.name]).sort()).toEqual([[a.worker.id, "worker", "old"], [a.app!.id, "client", "old"]].sort());
  const auth = openDeviceAuth(dir);
  expect(auth.verify(a.worker.token)?.id).toBe(a.worker.id);
  auth.close();
  settleMove(dir); // it stays: a home's start
  expect(list()).toEqual([]);
  expect(existsSync(join(dir, "move-after.json"))).toBe(false);
});

test("one send at a time; one that was killed is no longer in the way", () => {
  const free = sendLock(dir)!;
  expect(sendLock(dir)).toBeUndefined();
  free();
  writeFileSync(join(dir, "move-send.lock"), "99999999");
  expect(sendLock(dir)).toBeFunction();
});

test("it is not given while held; given as it is taken over here, this one is gone after all", async () => {
  let asked = 0;
  const locks: unknown[] = [];
  const there = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (q) => (q.method === "GET" ? Response.json({ waiting: true }) : (asked++, locks.push(sendLock(dir)), takeOver(dir), Response.json({ taken: "m1" }))) });
  stops.push(() => there.stop(true));
  hold(dir, 1);
  saveOut(dir, out({ address: `http://127.0.0.1:${there.port}` }));
  expect(await giveRelease(dir, async () => false)).toBe(false);
  expect(asked).toBe(0);
  letGo(dir);
  // Who takes this one over has the lock, and it isn't given then; nor can it be had while it is given (D1303: what is said here meanwhile would be lost unseen).
  const free = sendLock(dir)!;
  expect([await giveRelease(dir, async () => false), asked]).toEqual([false, 0]);
  free();
  expect(await giveRelease(dir, async () => false)).toBe(true);
  expect([moveStand(dir), asked, locks]).toEqual(["gone", 1, [undefined]]);
  sendLock(dir)!();
});

function stand() {
  const probe = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("") });
  const port = probe.port!;
  void probe.stop(true);
  const away = standAway({ dataDir: dir, host: "127.0.0.1", port, version: "1.2.3", lookMs: 10 });
  stops.push(away.stop);
  return { away, url: `http://127.0.0.1:${port}` };
}
const frame = (url: string, token?: string) =>
  new Promise<{ t: string; ways: { url: string }[]; fp: string } | undefined>((r) => {
    const ws = new WebSocket(url.replace("http", "ws"), token ? { headers: { "x-ducter-device": token } } : ({} as never));
    ws.onmessage = (m) => (r(JSON.parse(String(m.data))), ws.close());
    ws.onerror = ws.onclose = () => r(undefined);
  });

test("gone: a device it knows is told the new address among two or more; nobody is told no, and nothing is proved", async () => {
  const auth = openDeviceAuth(dir);
  const fp = homeIdentity(dir).fp;
  const token = (auth.redeem(auth.createCode({ kind: "worker" }).code, { name: "far", role: "worker" }) as { token: string }).token;
  auth.close();
  hold(dir, 1);
  const { url } = stand();
  expect(await frame(`${url}/worker`, token)).toBeUndefined(); // held: nothing to say yet
  saveOut(dir, out());
  letGo(dir);
  let got: Awaited<ReturnType<typeof frame>>;
  // It looks at its folder on its own clock: the test's own time limit is the only one.
  while (!got) {
    got = await frame(`${url}/worker`, token);
    await Bun.sleep(5);
  }
  expect(got).toMatchObject({ t: "ways", fp });
  expect(got!.ways.map((w) => w.url)).toEqual([NEW, url]);
  expect(await frame(`${url}/worker`, "not-a-token")).toBeUndefined();
  // A worker leaves for good on 401 and changes its mind about itself on 403 (worker.ts).
  for (const path of ["/worker", "/.well-known/ducter-home?n=abcdefghijklmnop", "/.well-known/ducter-device?n=x", "/mcp"]) expect((await fetch(`${url}${path}`)).status).toBe(503);
  expect(await (await fetch(`${url}/health`)).json()).toEqual({ ok: true, away: "gone", pid: process.pid, version: "1.2.3" });
  expect(await (await fetch(`${url}/`)).text()).toContain(NEW);
});

test("gone, and another came back: the release lets it in once, over the network, and the port is free for the home", async () => {
  hold(dir, 1);
  letGo(dir);
  received();
  const { away, url } = stand();
  const give = (code: string) => fetch(`${url}/move/release`, { method: "POST", body: JSON.stringify({ id: "m1", code }) });
  expect((await give("AAAA-AAAA-AAAA-AAAA")).status).toBe(403);
  expect(await (await give("ABCD-EFGH-JKMN-PQRS")).json()).toEqual({ taken: "m1" });
  expect(await away.done).toBe(true);
  settleMove(dir);
  expect(moveStand(dir)).toBe("home");
  Bun.serve({ port: Number(new URL(url).port), hostname: "127.0.0.1", fetch: () => new Response("") }).stop(true);
});

/** Every file under a folder with what is in it. */
function all(d: string, rel = ""): Record<string, string> {
  return Object.assign({}, ...readdirSync(join(d, rel), { withFileTypes: true }).map((e) => (e.isDirectory() ? all(d, join(rel, e.name)) : { [join(rel, e.name)]: readFileSync(join(d, rel, e.name), "utf8") })));
}
const fill = (d: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) mkdirSync(dirname(join(d, f)), { recursive: true }), writeFileSync(join(d, f), text);
};

test("back again: nothing that was only here is lost, at whatever step it is killed", () => {
  // What went along, what never does, and what this computer's tasks made while Ducter was elsewhere.
  const went = { "persona.json": "old", "settings.json": "old", "media/a/pic": "p", "evidence/t1/run.log": "e", "media-in/x": "i", "saved-work/w/f": "s", "snapshots/s1/HEAD": "h", "apps/one/index.html": "old", "apps/gone/index.html": "deleted there" };
  const here_ = { "scratch/t1/report.md": "only here", "scratch/t1/.git/HEAD": "ref", "ducter/projects/app/src.ts": "code", "ducter/.worktrees.noindex/app/x/build.log": "b", "worktrees/w/bun.lock": "l", "link.db": "frames", "shadow.db": "notes beside it", "accounts/2/auth.json": "own", "tools/agent": "t", "task-keys/k": "k", "surprise/deep/file": "a new kind of folder", "surprise-file": "x" };
  const since = { "scratch/t2/new.md": "made since", "media/b/pic": "since", "evidence/t1/more.log": "since", "saved-work/w/g": "since", "apps/one/kept.db": "since" };
  fill(dir, { ...went, ...here_ });
  const carried = [...new Set(Object.keys(went).map((f) => f.split("/")[0]!))];
  hold(dir, 1);
  saveOut(dir, out({ at: new Date(Date.now() + 1000).toISOString(), carried }));
  letGo(dir);
  fill(dir, since);
  for (const f of Object.keys(since)) utimesSync(join(dir, f), new Date(Date.now() + 60_000), new Date(Date.now() + 60_000));
  const { "apps/gone/index.html": _, ...stayed } = went;
  const came = { ...stayed, "persona.json": "new", "settings.json": "new", "apps/one/index.html": "new", "media/c/pic": "made there" };
  received();
  fill(incomingOf(dir), came);
  arrive(dir);
  const [incoming, before] = [incomingOf(dir), incomingOf(dir).replace(/incoming$/, "before")];
  cpSync(root, `${root}-kept`, { recursive: true, preserveTimestamps: true });
  stops.push(() => rmSync(`${root}-kept`, { recursive: true, force: true }));
  const swapped = () => (renameSync(dir, before), renameSync(incoming, dir));
  for (const kill of [() => {}, swapped, () => (swapped(), renameSync(join(before, "scratch"), join(dir, "scratch"))), () => (swapped(), renameSync(join(before, "media/b"), join(dir, "media/b")))]) {
    for (const n of readdirSync(root)) rmSync(join(root, n), { recursive: true, force: true });
    cpSync(`${root}-kept`, root, { recursive: true, preserveTimestamps: true });
    kill();
    settleMove(dir);
    settleMove(dir);
    expect(all(dir)).toMatchObject({ ...came, ...here_, ...since });
    expect(existsSync(join(dir, "apps/gone"))).toBe(false);
    expect(existsSync(join(dir, "move-gone.json"))).toBe(false);
    expect(here()).toEqual(["home"]);
  }
});

test("a file of work that both changed: the arrived one counts, and the other is kept beside", () => {
  fill(dir, { "scratch/t/x": "0", "evidence/e": "here, since" });
  hold(dir, 1);
  saveOut(dir, out({ carried: ["evidence"] }));
  letGo(dir);
  received();
  fill(incomingOf(dir), { "evidence/e": "there, since" });
  arrive(dir);
  settleMove(dir);
  expect(all(dir)).toMatchObject({ "evidence/e": "there, since", "scratch/t/x": "0" });
  const aside = here().find((n) => n.startsWith("home.before-"))!;
  expect(readFileSync(join(root, aside, "evidence/e"), "utf8")).toBe("here, since");
  // Not a second copy of the whole Ducter: a home of gigabytes would lie there twice after every way back.
  expect(Object.keys(all(join(root, aside)))).toEqual(["evidence/e"]);
});

test("one that 0.1.324 let go, without a list of what went: every folder only here comes over", () => {
  fill(dir, { "scratch/t/x": "0", "surprise/f": "1", "persona.json": "old" });
  hold(dir, 1);
  saveOut(dir, out());
  letGo(dir);
  received();
  fill(incomingOf(dir), { "persona.json": "new" });
  arrive(dir);
  settleMove(dir);
  expect(all(dir)).toMatchObject({ "scratch/t/x": "0", "surprise/f": "1", "persona.json": "new" });
  expect(here()).toEqual(["home"]);
});

test("a disk that takes less than it was given, or other bytes: what was there before stays, nothing half written is left, and the job hears of it", () => {
  const file = join(dir, "state.json");
  writeDurable(file, { was: true });
  const real = fs.writeFileSync;
  for (const bad of [(b: Buffer) => b.subarray(0, b.length - 4), (b: Buffer) => Buffer.alloc(b.length)]) {
    const spy = spyOn(fs, "writeFileSync").mockImplementation(((p: string, b: Buffer, o: object) => real(p, p.endsWith(".tmp") ? bad(b) : b, o)) as never);
    try {
      expect(() => writeDurable(file, { was: false, more: "much more than before" })).toThrow("didn't keep");
    } finally {
      spy.mockRestore();
    }
    expect([JSON.parse(readFileSync(file, "utf8")), readdirSync(dir)]).toEqual([{ was: true }, ["state.json"]]);
  }
});

test("letters on their way when it moved, was taken back over, or was put back from a copy may have gone (D1265)", () => {
  // Written to after it was made, as every Log that ran is. Linux tells these times in steps of some ms.
  const log = (d: string) => (writeFileSync(join(d, "ducter.db"), "x"), Bun.sleepSync(25), writeFileSync(join(d, "ducter.db"), "xy"));
  log(dir);
  expect(lettersBefore(dir, 10, () => true)).toBe(0); // an ordinary home, then its restarts
  expect(lettersBefore(dir, 20, () => true)).toBe(0);
  hold(dir, 1);
  takeBack(dir);
  expect(lettersBefore(dir, 30, () => true)).toBe(0); // it never let go
  hold(dir, 1);
  letGo(dir);
  takeOver(dir);
  expect(lettersBefore(dir, 40, () => true)).toBe(40);
  expect(lettersBefore(dir, 50, () => true)).toBe(40);
  const copy = join(root, "copy");
  cpSync(dir, copy, { recursive: true });
  rmSync(dir, { recursive: true });
  cpSync(copy, dir, { recursive: true });
  expect(lettersBefore(dir, 60, () => true)).toBe(60);
  received();
  log(incomingOf(dir));
  arrive(dir);
  settleMove(dir);
  expect(lettersBefore(dir, 70, () => true)).toBe(70);
  expect(lettersBefore(dir, 80, () => true)).toBe(70);
});

test("a backup put back is known by the last letter that went, whichever way it was copied (D1265)", () => {
  const db = join(dir, "ducter.db");
  const known = new Set<string>();
  const knows = (l: { opId: string }) => known.has(l.opId);
  const at = (head: number) => lettersBefore(dir, head, knows);
  writeFileSync(db, "the Log");
  expect(at(10)).toBe(0);
  known.add("bo_1"), markLetter(dir, { opId: "bo_1", seq: 11 });
  expect(at(20)).toBe(0); // its own restart
  const backup = join(root, "backup");
  cpSync(dir, backup, { recursive: true });
  markLetter(dir, { opId: "bo_2", seq: 21 }); // it went after the backup was made
  const file = statSync(db).ino;
  writeFileSync(db, readFileSync(join(backup, "ducter.db"))); // over the file, in place
  expect(statSync(db).ino).toBe(file);
  expect(at(20)).toBe(20);
  expect(at(30)).toBe(20); // said once; what is written after it is this home's own
  markLetter(dir, { opId: "bo_3", seq: 31 });
  for (const f of ["ducter.db", MOVE_LETTERS]) writeFileSync(join(dir, f), readFileSync(join(backup, f))); // the whole folder over itself, its own mark with it
  expect(at(20)).toBe(20);
  expect(at(25)).toBe(20); // its restart
  for (const f of ["ducter.db", MOVE_LETTERS]) writeFileSync(join(dir, f), readFileSync(join(backup, f))); // the same old copy once more
  expect(at(22)).toBe(22);
  known.add("bo_4"), markLetter(dir, { opId: "bo_4", seq: 31 }); // a new letter of this home's: nothing old about it
  expect(at(40)).toBe(22);
});

test("another file with the number of the one that ran here is another file (D1265)", () => {
  const db = join(dir, "ducter.db");
  const at = (head: number, now?: LogFile) => lettersBefore(dir, head, () => true, now);
  const noted = () => JSON.parse(readFileSync(join(dir, MOVE_LETTERS), "utf8"));
  writeFileSync(db, "the Log");
  Bun.sleepSync(25);
  writeFileSync(db, "the Log, longer");
  expect(at(10)).toBe(0);
  const ran = logFile(dir);
  expect(ran.sure).toBe(true);
  const copy = join(root, "copy");
  cpSync(dir, copy, { recursive: true, preserveTimestamps: true });
  rmSync(dir, { recursive: true });
  Bun.sleepSync(25);
  cpSync(copy, dir, { recursive: true, preserveTimestamps: true });
  // The number Linux gives it is most often the old one: here it always is.
  const now = { ...logFile(dir), file: ran.file };
  expect(now.born).not.toBe(ran.born);
  expect(at(20, now)).toBe(20);
  Bun.sleepSync(25);
  writeFileSync(db, "the Log, longer still");
  const later = { ...logFile(dir), file: ran.file };
  expect(later).toMatchObject({ born: now.born, sure: true });
  expect(at(30, later)).toBe(20); // its own restart, after it was written to
  // Written down by a Ducter that knew only the number: no reason for doubt by itself, and known from then on.
  writeFileSync(join(dir, MOVE_LETTERS), JSON.stringify({ v: 1, file: ran.file, upTo: 5, last: { opId: "bo_1", seq: 3 } }));
  expect(at(40, later)).toBe(5);
  expect(noted()).toMatchObject({ born: now.born, upTo: 5, last: { opId: "bo_1", seq: 3 } });
  expect(at(50, { ...later, born: "1" })).toBe(50);
});

test("where files have no time they were made, each start leaves a mark of its own (D1265)", () => {
  // The change time in its place: another one at every start.
  let n = 0;
  const now = (): LogFile => ({ file: "7", born: n++ % 2 ? "0" : String(n), sure: false });
  const known = new Set(["bo_1"]);
  const at = (head: number) => lettersBefore(dir, head, (l) => known.has(l.opId), now());
  writeFileSync(join(dir, "ducter.db"), "the Log");
  expect([at(10), at(20)]).toEqual([0, 0]);
  const copy = join(root, "copy");
  cpSync(dir, copy, { recursive: true, preserveTimestamps: true });
  markLetter(dir, { opId: "bo_1", seq: 21 });
  expect([at(30), at(40)]).toEqual([0, 0]); // its restarts, a letter in between
  const back = () => (rmSync(dir, { recursive: true }), cpSync(copy, dir, { recursive: true, preserveTimestamps: true }));
  back();
  expect([at(50), at(60)]).toEqual([50, 50]); // older than the last start here
  back();
  expect([at(55), at(65)]).toEqual([55, 55]); // the same one again
  // Copied since the last start, and a letter went after that.
  rmSync(copy, { recursive: true });
  cpSync(dir, copy, { recursive: true });
  markLetter(dir, { opId: "bo_2", seq: 66 });
  back();
  expect([at(66), at(70)]).toEqual([66, 66]);
  // On another computer: nothing beside it there.
  rmSync(`${realpathSync(dir)}.letters.json`);
  expect([at(80), at(90)]).toEqual([80, 80]);
});

test("no times and no place beside the folder: the number alone, and no doubt at each restart (D1265)", () => {
  mkdirSync(`${realpathSync(dir)}.letters.json`); // nothing can be written under that name
  const at = (head: number, file: string) => lettersBefore(dir, head, () => true, { file, born: "0", sure: false });
  expect([at(10, "7"), at(20, "7"), at(30, "8"), at(40, "8")]).toEqual([0, 0, 30, 30]);
});
