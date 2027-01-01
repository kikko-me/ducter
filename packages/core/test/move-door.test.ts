// D1211 (design/box.md): the rules of a move's one door and of the wire behind it, in one process: who may ask,
// what a stranger can't do, what each thing that goes wrong on the way leaves behind, and what goes along to the
// device that asked. Whole moves between real processes: packages/cli/test/move-switch.test.ts.
import { PERSON_MS } from "../src/updater.ts";
import { afterEach, beforeEach, expect, test, setSystemTime } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MoveVerb, MoveView } from "@ducter/protocol/src/arrive.ts";
import { startCore } from "../src/core.ts";
import { homeIdentity } from "../src/home-key.ts";
import { openLog } from "../src/log.ts";
import { writeBundle } from "../src/move-bundle.ts";
import type { ReachWay } from "@ducter/protocol/src/reach.ts";
import { createMoveDoor, type DoorInput, type MoveDoor } from "../src/move-door.ts";
import { isPrivateIp, mayDial, maySend, normalizeBase } from "../src/move-net.ts";
import { arrive, hold, incomingOf, incomingStand, isNewHome, letGo, moveStand, newRelease, readProgress, releaseHash, sayProgress, sendLock, settleMove, takeRelease } from "../src/move-state.ts";
import { createReceiver, newMoveCode, openMove, type MoveChannel, type ReceiverEvent, type ReceiverInput } from "../src/move-wire.ts";

let root: string;
const stops: (() => unknown)[] = [];
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), "ducter-move-door-"))));
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
  rmSync(root, { recursive: true, force: true });
});
async function until(ok: () => unknown, ms = 5000) {
  for (const end = Date.now() + ms; !(await ok()); await Bun.sleep(5)) if (Date.now() > end) throw new Error(`timed out: ${ok}`);
}
const env = { DUCTER_SAVED_KEY: "file" };

// ---------- addresses ----------

test("http only between private addresses, by what the name resolves to; https anywhere", async () => {
  for (const ip of ["10.0.0.1", "172.31.255.1", "192.168.1.9", "169.254.3.4", "127.0.0.1", "100.64.0.1", "100.127.9.9", "::1", "fe80::1%en0", "fd12::9", "::ffff:192.168.1.2"]) expect([ip, isPrivateIp(ip)]).toEqual([ip, true]);
  for (const ip of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "192.169.0.1", "2606:4700::1", "::ffff:8.8.8.8"]) expect([ip, isPrivateIp(ip)]).toEqual([ip, false]);
  const names: Record<string, string[]> = { "nas.local": ["192.168.1.2"], "looks-home.example": ["192.168.1.2", "8.8.8.8"], "far.example": ["8.8.8.8"] };
  const resolve = async (h: string) => names[h] ?? Promise.reject(new Error("no such name"));
  expect(await mayDial("http://nas.local:7777", resolve)).toBe("ok");
  expect(await mayDial("http://looks-home.example", resolve)).toBe("public");
  expect(await mayDial("https://far.example", resolve)).toBe("ok");
  expect(await mayDial("http://nobody.example", resolve)).toBe("unknown");
  const req = (h: Record<string, string> = {}) => new Request("http://x/move/hello", { headers: h });
  expect(maySend(req(), "192.168.1.5")).toBe(true);
  expect(maySend(req(), "8.8.8.8")).toBe(false);
  expect(maySend(req({ "x-forwarded-for": "8.8.8.8" }), "127.0.0.1")).toBe(false);
  expect(maySend(req({ "x-forwarded-for": "8.8.8.8", "x-forwarded-proto": "https" }), "127.0.0.1")).toBe(true);
  expect(await openMove("http://8.8.8.8:7777", newMoveCode(), { version: "1.0.0" })).toMatchObject({ error: "public" });
});

test("an address as people type it", () => {
  for (const [typed, base] of [["192.168.1.2:7777", "http://192.168.1.2:7777"], ["nas.local:7777/app", "http://nas.local:7777"], ["nas", "http://nas"], ["ducter.example.com", "https://ducter.example.com"], ["https://ducter.example.com/app/?x=1#y", "https://ducter.example.com"], ["ftp://x", undefined], ["", undefined], ["http://me:pw@x", undefined]] as const) expect([typed, normalizeBase(typed)]).toEqual([typed, base] as never);
});

// ---------- the wire ----------

const PAYLOAD = new Uint8Array(3 * 1024 * 1024 + 7).map((_, i) => (i * 31) & 255);
const file = () => {
  const f = join(root, "payload");
  writeFileSync(f, PAYLOAD);
  return f;
};
/** A receiver on a port, keeping what it takes; `on` may answer in its place (a line that misbehaves). */
function receiver(o: Partial<ReceiverInput> = {}, on?: (req: Request, pass: (r?: Request) => Promise<Response>) => Promise<Response>) {
  const seen: ReceiverEvent[] = [];
  const got: Uint8Array[] = [];
  let wrong = 0;
  const code = newMoveCode();
  const r = createReceiver({
    code,
    version: "1.2.3",
    ways: () => [],
    room: () => undefined,
    async receive(bytes, m) {
      try {
        for await (const b of bytes) got.push(b);
      } catch {
        return { ok: false, error: "broke_off" };
      }
      m.checking();
      return { ok: true, manifest: {} as never, bytes: 0, files: 2, events: 3, relocked: 0 };
    },
    moved: (e) => void seen.push(e),
    ...o,
  });
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (req) => (new URL(req.url).pathname === "/health" ? Response.json({ ok: true }) : on ? on(req, (x = req) => r.handle(x, () => wrong++)) : r.handle(req, () => wrong++)) });
  stops.push(() => (r.stop(), server.stop(true)));
  return { r, code, seen, wrong: () => wrong, address: `http://127.0.0.1:${server.port}`, bytes: () => Buffer.concat(got) };
}
const meta = { passphrase: "ABCD-EFGH", id: "m1", release: "r" };
const channel = async (to: { address: string; code: string }, o = {}) => {
  const c = await openMove(to.address, to.code, { version: "1.2.3", ...o });
  if ("ok" in c) throw new Error(JSON.stringify(c));
  stops.push(() => c.close());
  return c as MoveChannel;
};

test("every byte arrives once, whatever the line does to a part: lost, its answer lost, changed, said twice, too big at once", async () => {
  let n = 0;
  const to = receiver({}, async (req, pass) => {
    if (!req.url.endsWith("/move/send") || !(Number(req.headers.get("content-length")) > 0)) return pass();
    if (Number(req.headers.get("content-length")) > 1024 * 1024) return new Response("too large", { status: 413 }); // a proxy's own limit
    n++;
    if (n === 1) return new Response("bad gateway", { status: 502 });
    if (n === 2) return await pass(), new Response("bad gateway", { status: 502 });
    if (n === 4) {
      const b = new Uint8Array(await req.arrayBuffer());
      b[5]! ^= 1;
      return pass(new Request(req.url, { method: "POST", headers: req.headers, body: b }));
    }
    return pass();
  });
  const c = await channel(to);
  const sizes: number[] = [];
  expect(await c.ready(1)).toEqual({ ok: true });
  expect(await c.send(file(), meta, { sent: (k) => sizes.push(k) })).toMatchObject({ ok: true, files: 2, events: 3 });
  expect(to.bytes().equals(Buffer.from(PAYLOAD))).toBe(true);
  expect(sizes.at(-1)).toBe(PAYLOAD.length);
  expect(to.seen.map((e) => e.at).filter((a, i, l) => a !== l[i - 1])).toEqual(["connected", "receiving", "checking", "received"]);
}, 30_000);

test("a stranger's hello or guess ends nothing, and the code never goes over the wire", async () => {
  const heard: string[] = [];
  const to = receiver({}, async (req, pass) => {
    heard.push(JSON.stringify([...req.headers]) + (await req.clone().text()));
    return pass();
  });
  expect(await openMove(to.address, newMoveCode(), { version: "1.2.3" })).toMatchObject({ error: "wrong_code" });
  const mine = await channel(to);
  expect((await mine.ready(1)).ok).toBe(true);
  for (const h of [{}, { "x-ducter-hello": "a.b", "x-ducter-move": "c" }, { "x-ducter-hello": `${"A".repeat(43)}.12345678`, "x-ducter-move": "AAAA" }]) expect((await fetch(`${to.address}/move/send`, { method: "POST", headers: h as Record<string, string> })).status).toBe(403);
  expect(to.wrong()).toBe(3);
  expect((await mine.send(file(), meta)).ok).toBe(true);
  expect(heard.join("").toUpperCase().replace(/[^A-Z0-9]/g, "")).not.toContain(to.code.replace(/-/g, ""));
  expect(heard.join("")).not.toContain(meta.passphrase);
});

test("an older Ducter on either end is said before anything changes", async () => {
  const to = receiver();
  expect(await openMove(to.address, to.code, { version: "1.3.0" })).toEqual({ ok: false, error: "older", detail: "1.2.3" });
  // 0.1.324's first message, and a Ducter from before there was anything to answer it.
  expect((await fetch(`${to.address}/move/hello`, { method: "POST", body: JSON.stringify({ v: 1, clientPub: "x", nonce: "y" }) })).status).toBe(400);
  const none = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (r) => (r.url.endsWith("/health") ? Response.json({ ok: true }) : new Response("not found", { status: 404 })) });
  stops.push(() => none.stop(true));
  expect(await openMove(`http://127.0.0.1:${none.port}`, to.code, { version: "1.2.3" })).toMatchObject({ error: "older" });
});

test("too little room there is said before a byte is sent; silence and a goodbye bring the wait back; the newest try counts", async () => {
  const small = receiver({ room: (b) => ({ ok: b < 10, need: b, free: 9 }) });
  expect(await (await channel(small)).ready(100)).toEqual({ ok: false, error: "no_space", need: 100, free: 9 });
  expect(small.seen.at(-1)).toEqual({ at: "lost", why: "no_space", need: 100, free: 9 });
  expect((await (await channel(small)).ready(5)).ok).toBe(true); // room was made: the same code still works

  const to = receiver({ silentMs: 60 });
  const first = await channel(to);
  await first.ready(1);
  first.close(); // killed: it says nothing any more
  await until(() => to.seen.some((e) => e.at === "lost"));
  expect(to.seen.at(-1)).toMatchObject({ why: "broke_off" });
  expect(to.r.busy()).toBe(false);
  expect((await (await channel(to)).ready(1)).ok).toBe(true); // the wait is back

  // With the product's own silence: 60 ms of it is also a slow machine between two lines here.
  const calm = receiver();
  const older = await channel(calm);
  await older.ready(1);
  const newest = await channel(calm);
  await newest.ready(1);
  expect(await older.send(file(), meta)).toMatchObject({ error: "broke_off" });
  await newest.bye();
  expect(calm.seen.at(-1)).toEqual({ at: "lost", why: "bye" });
});

test("an answer that isn't the new one's own is not believed", async () => {
  const to = receiver({}, async (req, pass) => {
    const r = await pass();
    const b = (await r.clone().json().catch(() => ({}))) as { said?: string; sig?: string };
    return b.said ? Response.json({ ...b, said: b.said.replace('"events":3', '"events":4') }) : r;
  });
  const c = await channel(to);
  await c.ready(1);
  expect(await c.send(file(), meta)).toMatchObject({ ok: false, error: "refused" });
});

// ---------- the door ----------

const PASS = "ABCD-EFGH-JKMN-PQRS";
function home(name: string, words = "the blue door") {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  if (words) {
    const log = openLog({ path: join(dir, "ducter.db"), persona: "default" });
    log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: words } as never });
    log.close?.();
  }
  return dir;
}
async function bundle(from: string, out: string) {
  const r = await writeBundle({ dataDir: from, out, passphrase: PASS, from: { computer: "Old Mac", os: "darwin", partner: "Ducter" }, goes: [], redo: [{ id: "github", what: "GitHub" }, { id: "agent:Claude Code", what: "Claude Code", vars: { harness: "claude-code" } } as never], stays: [], notes: [], includeBrowser: false, env });
  if (!r.ok) throw new Error(r.error);
  return out;
}
function open(dataDir: string, o: Partial<DoorInput> = {}) {
  let changed = 0;
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (req, s) => door.handle(req, s.requestIP(req)?.address) ?? new Response("", { status: 404 }) });
  const door: MoveDoor = createMoveDoor({ dataDir, version: "1.2.3", host: "127.0.0.1", port: () => server.port!, gate: () => undefined, isNew: () => isNewHome(dataDir), changed: () => changed++, self: ["ducter"], env, copyDirs: [dataDir], tickMs: 10, start: () => {}, ...o });
  stops.push(() => (door.stop(), server.stop(true)));
  const address = `http://127.0.0.1:${server.port}`;
  const say = async (verb: MoveVerb) => (await (await fetch(`${address}/move`, { method: "POST", body: JSON.stringify(verb) })).json()) as MoveView;
  return { door, address, say, changed: () => changed };
}

test("taken back over from the door: not while its release is being given to the new one, and then it runs here", async () => {
  const dir = home("old");
  hold(dir, 1), letGo(dir);
  const d = open(dir);
  const given = sendLock(dir)!;
  await d.say({ do: "other_gone" });
  expect(moveStand(dir)).toBe("gone");
  given();
  await d.say({ do: "other_gone" });
  expect(moveStand(dir)).toBe("home");
  sendLock(dir)!(); // and the lock is free again
});

test("the code renews itself while nobody is on the way, and what is asked in the wrong state only shows the state", async () => {
  const d = open(home("new", ""), { codeMs: 40 });
  expect((await d.say({ do: "wait", address: d.address, exact: true })).arriving?.at).toBe("waiting");
  const code = () => (d.door.view().arriving as { code: string }).code;
  const first = code();
  await until(() => code() !== first);
  expect((await d.say({ do: "stay" })).arriving?.at).toBe("waiting");
  expect((await d.say({ do: "other_gone" })).arriving?.at).toBe("waiting");
  expect((await d.say({ do: "choose" })).arriving).toEqual({ at: "choose", copies: [] });
  const used = open(home("used"));
  expect(await used.say({ do: "wait", address: used.address })).toEqual({ leaving: { at: "idle" } });
  expect(used.door.flag()).toBeUndefined();
  for (const bad of [{}, { do: "wat" }, { do: "wait" }, { do: "wait", address: "ftp://x" }, { do: "copy", name: "../x.ducter", passphrase: "x" }, { do: "let_in", code: 7 }]) expect((await fetch(`${used.address}/move`, { method: "POST", body: JSON.stringify(bad) })).status).toBe(400);
});

test("D1232: waiting for the old one is under way for the person who just asked, not for the days after", async () => {
  const d = open(home("new", ""));
  expect(d.door.busy()).toBe(false);
  await d.say({ do: "wait", address: d.address, exact: true });
  expect(d.door.busy()).toBe(true);
  setSystemTime(Date.now() + PERSON_MS);
  try {
    expect(d.door.view().arriving?.at).toBe("waiting");
    expect(d.door.busy()).toBe(false);
  } finally {
    setSystemTime();
  }
});

test("a Ducter that listens only to itself waits on the home network too, for nothing but the move", async () => {
  const d = open(home("new", ""), { addresses: () => ["127.0.0.1"] }); // the port is taken there: another one
  const w = (await d.say({ do: "wait", address: d.address })).arriving as { address: string; code: string };
  expect(w.address).not.toBe(d.address);
  const c = await channel(w);
  expect((await c.ready(1)).ok).toBe(true);
  expect(d.door.view().arriving).toEqual({ at: "connected" });
  for (const path of ["/move", "/health", "/app/"]) expect((await fetch(`${w.address}${path}`)).status).toBe(404);
});

test("a wrong code is said on both computers, until the right one or a new code", async () => {
  const d = open(home("new", ""));
  const wait = async () => (await d.say({ do: "wait", address: d.address, exact: true })).arriving as { code: string };
  const w = await wait();
  for (let i = 0; i < 12; i++) expect(await openMove(d.address, newMoveCode(), { version: "1.2.3" })).toMatchObject({ error: "wrong_code" });
  expect(d.door.view()).toEqual({ arriving: w as never, broke: { why: "wrong_code" } });
  const again = await wait();
  expect(d.door.view()).toEqual({ arriving: again as never });
  await openMove(d.address, newMoveCode(), { version: "1.2.3" });
  expect(d.door.view().broke).toEqual({ why: "wrong_code" });
  // Their own slips locked nobody out.
  const c = await channel({ address: d.address, code: again.code });
  expect((await c.ready(1)).ok).toBe(true);
  expect(d.door.view()).toEqual({ arriving: { at: "connected" } });
  await openMove(d.address, newMoveCode(), { version: "1.2.3" }); // a stranger, while the right one is here
  expect(d.door.view()).toEqual({ arriving: { at: "connected" } });
});

test("a stranger's hello is read no further than a hello is long, whatever it says of its length", async () => {
  const d = open(home("new", ""));
  await d.say({ do: "wait", address: d.address, exact: true });
  let given = 0;
  const endless = () => new ReadableStream({ type: "bytes", pull: (c) => (given++, c.enqueue(new Uint8Array(1024).fill(32))) } as never, { highWaterMark: 0 });
  for (const path of ["/move/hello", "/move/release"]) {
    given = 0;
    const r = await d.door.handle(new Request(`${d.address}${path}`, { method: "POST", body: endless() }), "127.0.0.1")!;
    expect([400, 403]).toContain(r.status);
    expect(given).toBeLessThan(8);
  }
  expect((await fetch(`${d.address}/move/hello`, { method: "POST", body: "x".repeat(5000) })).status).toBe(400);
});

test("a copy: only one that is in the list, its passphrase guessed ten times at most, a damaged one refused, nothing left", async () => {
  const dir = home("new", "");
  await bundle(home("old"), join(dir, "a.ducter"));
  const whole = readFileSync(join(dir, "a.ducter"));
  writeFileSync(join(dir, "short.ducter"), whole.subarray(0, whole.length - 40));
  writeFileSync(join(dir, "notes.ducter"), "not one of ours");
  writeFileSync(join(root, "secret.ducter"), whole);
  const ways: ReachWay[] = [];
  const d = open(dir, { core: { frozen: () => false, unfreeze: () => {}, fp: "f", ways: () => ways } });
  const a = d.door.view().arriving as { copies: { name: string }[] };
  expect(a.copies.map((c) => c.name).sort()).toEqual(["a.ducter", "short.ducter"]);
  expect((await d.say({ do: "copy", name: "secret.ducter", passphrase: PASS })).broke).toEqual({ why: "failed" });
  await d.say({ do: "copy", name: "short.ducter", passphrase: PASS });
  await until(() => d.door.view().broke);
  expect(d.door.view().broke).toEqual({ why: "damaged" });
  await d.say({ do: "copy", name: "a.ducter", passphrase: PASS });
  await until(() => d.door.view().arriving?.at === "received");
  expect(d.door.view().arriving).toMatchObject({ from: "Old Mac", entries: 1, copy: true });
  arrive(dir);
  settleMove(dir);
  expect(d.door.view().arriving).toMatchObject({ at: "arrived", copy: true, asOf: expect.any(String) });
  // D1256: a phone's address only once one has answered as this Ducter, and never one that only this computer can open.
  const phone = () => (d.door.view().arriving as { phone?: string }).phone;
  expect(phone()).toBeUndefined();
  ways.push({ kind: "lan", url: "http://127.0.0.1:4711", primary: true, state: "up" }, { kind: "domain", url: "https://old.example.com", state: "down" });
  expect(phone()).toBeUndefined();
  ways.push({ kind: "tailnet", url: "https://home.tail1234.ts.net", state: "up" });
  expect(phone()).toBe("https://home.tail1234.ts.net");
  rmSync(dir, { recursive: true });
  home("new", "");
  writeFileSync(join(dir, "a.ducter"), whole);
  expect((await d.say({ do: "fresh" })).arriving).toMatchObject({ at: "choose", fresh: true });
  expect(existsSync(incomingOf(dir)) || existsSync(`${dir}.coming`)).toBe(false);
  for (let i = 0; i < 10; i++) expect((await d.say({ do: "copy", name: "a.ducter", passphrase: `guess ${i}` })).broke).toEqual({ why: "passphrase" });
  expect((await fetch(`${d.address}/move`, { method: "POST", body: JSON.stringify({ do: "copy", name: "a.ducter", passphrase: PASS }) })).status).toBe(429);
}, 30_000);

test("go: what the command says is the answer; a killed one leaves the Ducter here running, or held with both ways on", async () => {
  const dir = home("old");
  let frozen = false;
  let started: { cmd: string[]; env: Record<string, string | undefined> } | undefined;
  let does = () => {};
  const d = open(dir, { core: { frozen: () => frozen, unfreeze: () => void (frozen = false), ways: () => [], fp: "x" }, start: (cmd, e) => ((started = { cmd, env: e }), does()) });
  const code = newMoveCode();
  does = () => sayProgress(dir, { at: "ended", broke: { why: "older", version: "1.0.0" } });
  expect(await d.say({ do: "go", address: "nas.local", code })).toEqual({ leaving: { at: "idle" }, broke: { why: "older", version: "1.0.0" } });
  expect(started!.cmd.join(" ")).not.toContain(code); // anyone on the computer reads a command line
  expect(started!.env.DUCTER_MOVE_CODE).toBe(code);
  expect((await d.say({ do: "go", address: "nas.local", code: "short" })).broke).toEqual({ why: "wrong_code" });

  // One that runs: this test's own process holds the lock.
  const lock = join(dir, "move-send.lock");
  does = () => (writeFileSync(lock, String(process.pid)), (frozen = true), sayProgress(dir, { at: "finishing", running: ["Fix the CI"] }));
  expect(await d.say({ do: "go", address: "nas.local", code })).toEqual({ leaving: { at: "finishing", running: ["Fix the CI"] } });
  expect(d.door.flag()).toBe("leaving");
  await d.say({ do: "go_now" });
  expect(existsSync(join(dir, "move-now"))).toBe(true);
  sayProgress(dir, { at: "sending", sent: 5, size: 9 });
  expect(d.door.view()).toEqual({ leaving: { at: "sending", sent: 5, size: 9 } });
  // Nothing got through for a while: said, while it still tries.
  writeFileSync(join(dir, "move-progress.json"), JSON.stringify({ at: "sending", sent: 5, size: 9, when: new Date(Date.now() - 20_000).toISOString() }));
  expect(d.door.view()).toEqual({ leaving: { at: "sending", sent: 5, size: 9, quiet: true } });
  rmSync(lock); // killed
  await until(() => !frozen);
  expect(d.door.view()).toEqual({ leaving: { at: "idle" }, broke: { why: "failed" } });

  hold(dir, 0);
  sayProgress(dir, { at: "sending", sent: 5, size: 9, address: "nas.local" });
  expect(d.door.view()).toEqual({ leaving: { at: "held", address: "nas.local" }, broke: { why: "broke_off" } });
  expect((await d.say({ do: "stay" })).leaving).toEqual({ at: "idle" });
  expect(moveStand(dir)).toBe("home");
  expect(readProgress(dir)).toBeUndefined();
});

// ---------- a real Ducter ----------

const core = (dataDir: string) => {
  const c = startCore({ dataDir, port: 0, hostname: "127.0.0.1", deviceProbes: {} as never });
  stops.push(() => c.stop());
  return c;
};
/** As a page elsewhere: through a proxy, by its own token. */
const far = (port: number, token: string | undefined, verb?: MoveVerb, more: Record<string, string> = {}) =>
  fetch(`http://127.0.0.1:${port}/move`, { ...(verb ? { method: "POST", body: JSON.stringify(verb) } : {}), headers: { "x-forwarded-for": "192.168.1.9", "x-forwarded-proto": "https", ...(token ? { authorization: `Bearer ${token}` } : {}), ...more } });
const frames = (port: number, token: string) =>
  new Promise<Record<string, unknown>[]>((done, no) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { "x-forwarded-for": "192.168.1.9", "x-ducter-device": token } } as never);
    const all: Record<string, unknown>[] = [];
    ws.onopen = () => ws.send(JSON.stringify({ t: "hello", client: "web" }));
    ws.onmessage = (m) => {
      all.push(JSON.parse(String(m.data)));
      if (all.some((f) => f.t === "ways")) (ws.close(), done(all));
    };
    ws.onclose = ws.onerror = () => no(new Error("closed"));
  });

test("only a paired device or this computer may ask; the one that asked stays connected to what arrives, and no other", async () => {
  const dir = home("new", "");
  let c = core(dir);
  const pair = (name: string, kind: "client" | "worker" = "client") => (c.devices.redeem(c.devices.createCode({ kind }).code, { name, role: kind }) as { token: string }).token;
  const [phone, other, worker] = [pair("Phone"), pair("Other"), pair("Worker", "worker")];
  const wasFp = homeIdentity(dir).fp;
  expect(await (await fetch(`http://127.0.0.1:${c.port}/health`)).json()).toMatchObject({ moving: "new" });
  expect(await (await fetch(`http://127.0.0.1:${c.port}/health`, { headers: { "x-forwarded-for": "8.8.8.8" } })).json()).toEqual({ ok: true });
  expect((await far(c.port, undefined)).status).toBe(401);
  expect((await far(c.port, worker)).status).toBe(401);
  expect((await fetch(`http://127.0.0.1:${c.port}/move`, { method: "POST", headers: { origin: "https://evil.example" }, body: JSON.stringify({ do: "fresh" }) })).status).toBe(403);
  expect(await (await far(c.port, phone)).json()).toMatchObject({ arriving: { at: "choose" } });
  expect((await frames(c.port, phone))[0]).toMatchObject({ t: "welcome", moving: "new" });

  // The other one comes, with devices of its own.
  const old = home("old");
  homeIdentity(old);
  const a = startCore({ dataDir: old, port: 0, hostname: "127.0.0.1", deviceProbes: {} as never });
  const laptop = (a.devices.redeem(a.devices.createCode({ kind: "client" }).code, { name: "Phone", role: "client" }) as { token: string }).token;
  await a.stop();
  const f = await bundle(old, join(root, "sent"));
  const w = ((await (await far(c.port, phone, { do: "wait", address: `http://127.0.0.1:${c.port}`, exact: true })).json()) as MoveView).arriving as { code: string };
  const line = await channel({ address: `http://127.0.0.1:${c.port}`, code: w.code }, { version: "0.1.0" });
  await line.ready(1);
  const release = newRelease();
  expect((await line.send(f, { passphrase: PASS, id: "m1", release: releaseHash(release) })).ok).toBe(true);
  expect(incomingStand(dir)).toBe("received");
  expect(takeRelease(dir, release, "m1")).toBe("ok");
  expect(await (await far(c.port, phone)).json()).toEqual({ arriving: { at: "starting" } });
  await c.stop();

  c = core(dir);
  expect(await (await far(c.port, phone)).json()).toEqual({ arriving: { at: "arrived", from: "Old Mac", entries: 1, asOf: expect.any(String), redo: [{ id: "github", name: "GitHub" }, { id: "claude-code", name: "Claude Code" }], whole: true } });
  const fp = homeIdentity(dir).fp;
  expect(fp).not.toBe(wasFp);
  const ways = (all: Record<string, unknown>[]) => all.find((x) => x.t === "ways");
  expect(ways(await frames(c.port, phone))).toMatchObject({ fp, was: wasFp });
  expect(ways(await frames(c.port, laptop))).not.toHaveProperty("was");
  expect((await far(c.port, other)).status).toBe(401);
  expect(c.devices.list().map((d) => d.name).sort()).toEqual(["Phone", "Phone 2"]);
  expect((await (await far(c.port, phone, { do: "close" })).json()) as MoveView).toEqual({ leaving: { at: "idle" } });
  expect(await (await fetch(`http://127.0.0.1:${c.port}/health`)).json()).not.toHaveProperty("moving");
}, 20_000);

test("what a person says first ends the choice, for good", async () => {
  const dir = home("new", "");
  const c = core(dir);
  c.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "hi" } as never });
  expect(await (await fetch(`http://127.0.0.1:${c.port}/move`)).json()).toEqual({ leaving: { at: "idle" } });
  await c.stop();
  expect(isNewHome(dir)).toBe(false);
});

test("a data folder of a computer that does tasks for another is never taken for a new one", () => {
  const dir = home("worker", "");
  writeFileSync(join(dir, "worker.json"), "{}");
  expect(isNewHome(dir)).toBe(false);
  symlinkSync(dir, join(root, "link"));
  expect(isNewHome(join(root, "link"))).toBe(false);
});
