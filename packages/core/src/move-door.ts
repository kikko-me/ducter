// D1211 (design/box.md "Arriving, and leaving"): the one door of a move, `/move`, for both ends, on a running
// Ducter (core.ts) and on the stand-in (move-away.ts) alike. It shows where this folder stands and asks for the
// next step; what a folder is, is decided only by the files of move-state.ts. A page's words come for a paired
// device or this computer; the other computer's come by the code (move-wire.ts) and the release.
import { spawn } from "node:child_process";
import { createReadStream, existsSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { MOVE_PATH, type Arriving, type Leaving, type MoveCopy, type MoveVerb, type MoveView } from "@ducter/protocol/src/arrive.ts";
import { ducterFolder } from "@ducter/protocol/src/ducter-folder.ts";
import { IMAGE_DATA, inImage } from "@ducter/protocol/src/image.ts";
import type { BackupPlace } from "@ducter/protocol/src/backup.ts";
import type { ReachWay } from "@ducter/protocol/src/reach.ts";
import { proveHome } from "@ducter/protocol/src/reach-verify.ts";
import { isLocalRequest, rateKey, sameOriginWs, type Gate } from "./auth.ts";
import { guess, mayAsk, offersOf, pickOf } from "./backup-door.ts";
import { dayOf } from "./backup-back.ts";
import { leftView } from "./left-out.ts";
import { type Job, type JobEnd, jobStarter, type Running, type StartJob } from "./backup-job.ts";
import { offerOf, type PlacesInput } from "./backup-places.ts";
import { homeIdentity } from "./home-key.ts";
import { PERSON_MS } from "./updater.ts";
import { readBundle, readBundleInfo, roomFor, type BundleReadResult } from "./move-bundle.ts";
import { isLoopback, isLoopbackHost, jsonWithin, maySend, normalizeBase, ownAddresses } from "./move-net.ts";
import { arrive, canSwap, dropAfter, dropReceived, incomingOf, incomingStand, isCopy, MOVE_AFTER, MOVE_ARRIVED, MOVE_FRESH, MOVE_NOW, MOVE_PROGRESS, moveStand, outgoingOf, readArrived, readOut, readProgress, readReceived, sayProgress, sending, sendLock, sweepLeftComing, takeBack, takeOver, takeRelease, wayTo, writeDurable, type MoveReceived } from "./move-state.ts";
import { createReceiver, HELLO_PATH, isMoveCode, MOVE_CODE_TTL_MS, newMoveCode, SEND_PATH, type MoveSendError, type Receiver } from "./move-wire.ts";
import { readWays } from "./reach-book.ts";

export type Broke = NonNullable<MoveView["broke"]>;
export const RELEASE_PATH = "/move/release";
/** The code to `ducter move --to`, never in its arguments (anyone on the computer reads those). */
export const CODE_ENV = "DUCTER_MOVE_CODE";
/** Started by the door: it asks nobody, it says how it goes in move-progress.json. */
export const DOOR_ENV = "DUCTER_MOVE_DOOR";

const WRONG_MAX = 10;
const WRONG_MS = 10 * 60_000;
const LINGER_MS = 10 * 60_000;
/** A part takes seconds even on a slow line (move-wire.ts makes it smaller), so this long without one is said. */
const QUIET_MS = 15_000;

/** What a send ran into, as the door says it. */
export function brokeOf(r: { error: MoveSendError; detail?: string; need?: number; free?: number }): Broke {
  const why: Broke["why"] = r.error === "public" ? "not_home_network" : r.error === "refused" ? "failed" : r.error === "bad_address" ? "unreachable" : r.error;
  return { why, ...(r.need ? { need: r.need, free: r.free ?? 0 } : {}), ...(why === "older" && r.detail ? { version: r.detail } : {}) };
}
const brokeReading = (r: Extract<BundleReadResult, { ok: false }>): Broke =>
  r.error === "wrong_passphrase" || r.error === "passphrase" ? { why: "passphrase" } : r.error === "no_space" ? { why: "no_space", ...(r.need ? { need: r.need, free: r.free ?? 0 } : {}) } : r.error === "tampered" || r.error === "bad_file" || r.error === "broke_off" ? { why: "damaged" } : { why: r.error === "older" ? "older" : "failed" };

export const proves = (dataDir: string): ((url: string) => Promise<boolean>) => {
  try {
    return existsSync(join(dataDir, "home-key.pem")) ? proveHome(homeIdentity(dataDir).fp) : async () => false;
  } catch {
    return async () => false;
  }
};

/**
 * Before the person's word that the other one never runs again: the address where it still does, or where it
 * could at any moment (received there and waiting for the release; held there and one word from going on).
 */
export async function otherRuns(dataDir: string, received = incomingStand(dataDir) === "received"): Promise<string | undefined> {
  const gone = !received && moveStand(dataDir) === "gone";
  const from = gone ? dataDir : incomingOf(dataDir);
  const o = gone ? readOut(dataDir) : undefined;
  const urls = [...new Set([...(o?.ways ?? []).map((w) => w.url), ...readWays(from, { env: {} }).map((w) => w.url)])];
  const proof = proves(from);
  const says = async (url: string, path: string, ok: (b: Record<string, unknown>) => boolean) => {
    try {
      return ok((await (await fetch(`${url}${path}`, { signal: AbortSignal.timeout(4000) })).json()) as Record<string, unknown>);
    } catch {
      return false;
    }
  };
  const asked = [
    ...urls.map(async (u) => ((await proof(u)) || (!gone && (await says(u, "/health", (b) => b.away === "held"))) ? u : undefined)),
    ...(o ? [says(o.address, `${RELEASE_PATH}?id=${encodeURIComponent(o.id)}`, (b) => b.waiting === true).then((w) => (w ? o.address : undefined))] : []),
  ];
  return (await Promise.all(asked)).find(Boolean);
}

/** The backup files in the folders the person can reach, the newest first. Only their names ever leave. */
export function listCopies(dirs: string[]): (MoveCopy & { path: string })[] {
  const out = new Map<string, MoveCopy & { path: string }>();
  for (const dir of dirs) {
    let names: string[] = [];
    try {
      names = readdirSync(dir).filter(isCopy);
    } catch {}
    for (const name of names) {
      if (out.has(name)) continue;
      const path = join(dir, name);
      const info = readBundleInfo(path);
      if (info) out.set(name, { name, bytes: info.bytes, at: info.createdAt, path });
    }
  }
  return [...out.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50);
}

export interface DoorInput {
  dataDir: string;
  version: string;
  /** Where this process listens. */
  host: string;
  port(): number;
  gate(): Gate | undefined;
  /** Nobody has said anything to the Ducter here. */
  isNew(): boolean;
  /** The Ducter that runs here, for a send that was killed before it stopped it. */
  core?: { frozen(): boolean; unfreeze(): void; ways(): ReachWay[]; fp: string };
  /** The folder's state changed: whoever runs here looks again (what arrived takes its place; it may run again). */
  changed(): void;
  /** How this program is started again (`[execPath, …]`). */
  self: string[];
  env?: Record<string, string | undefined>;
  platform?: string;
  /** Test seams. */
  job?: StartJob;
  places?: Omit<PlacesInput, "dataDir">;
  copyDirs?: string[];
  addresses?: () => string[];
  codeMs?: number;
  silentMs?: number;
  tickMs?: number;
  start?: (cmd: string[], env: Record<string, string | undefined>) => void;
}
export interface MoveDoor {
  /** Undefined: not a move's. */
  handle(req: Request, peer: string | undefined): Promise<Response> | undefined;
  view(): MoveView;
  /** For a client as it connects: what its first screen is, if not the conversation. */
  flag(): "new" | "arrived" | "leaving" | undefined;
  /** Something is under way, either way. */
  busy(): boolean;
  /** D1211: to the device that asked for the move: the key it knew this address by before. */
  was(device: string | undefined): string | undefined;
  stop(): void;
}

interface Coming {
  phase: "waiting" | "connected" | "receiving" | "checking";
  askedAt: number;
  address: string;
  code: string;
  until: number;
  got: number;
  size: number;
  receiver?: Receiver;
  /** From a backup file: when it was made. */
  asOf?: string;
  asked?: MoveReceived["asked"];
  /** The ways told to the old one. */
  ways: ReachWay[];
  listen?: { host: string; port: number };
}

/** From a backup (D1212): the place is asked by a process of its own (backup-job.ts). */
interface Back {
  phase: "looking" | "found" | "receiving" | "checking";
  place: BackupPlace;
  pick: Extract<Job, { do: "look" }>["pick"];
  passphrase: string;
  since: number;
  /** For how long its job has said nothing, while this computer was awake. */
  quiet: number;
  job?: Running<Job>;
  found?: Extract<JobEnd["look"], { ok: true }>;
  got: number;
  size: number;
  asOf?: string;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** On its own: it outlives the Ducter it stops, and leaves no dead child whose number still counts. */
function startApart(cmd: string[], env: Record<string, string | undefined>): void {
  spawn("/bin/sh", ["-c", '"$@" </dev/null >/dev/null 2>&1 &', "sh", ...cmd], { detached: true, stdio: "ignore", env: env as NodeJS.ProcessEnv }).unref();
}

export function createMoveDoor(o: DoorInput): MoveDoor {
  const { dataDir } = o;
  const env = o.env ?? process.env;
  let coming: Coming | undefined;
  let back: Back | undefined;
  const startJob = o.job ?? jobStarter(o.self, { env, ...(o.places ? { places: o.places } : {}) });
  const places = offersOf(dataDir, o.places);
  let broke: Broke | undefined;
  /** The one that received answers "what did you say?" a while longer. */
  let last: Receiver | undefined;
  let near: { server: ReturnType<typeof Bun.serve>; host: string; port: number; until: number } | undefined;
  /** One at a time writes beside the folder. */
  let writing: Promise<unknown> = Promise.resolve();
  let stopped = false;
  const wrongs = new Map<string, number[]>();
  const wrong = (who: string) => void wrongs.set(who, [...(wrongs.get(who) ?? []), Date.now()]);
  const locked = (who: string) => {
    const recent = (wrongs.get(who) ?? []).filter((t) => Date.now() - t < WRONG_MS);
    if (recent.length) wrongs.set(who, recent);
    else wrongs.delete(who);
    return recent.length >= WRONG_MAX;
  };
  const after = (fn: () => void) => void setTimeout(() => !stopped && fn(), 100); // the answer goes out first

  // ---------- what it shows ----------

  const copyDirs = () => o.copyDirs ?? [dataDir, inImage() ? IMAGE_DATA : ducterFolder({ dataDir }).path];
  const copies = () => listCopies(copyDirs());
  const mayArrive = () => moveStand(dataDir) === "gone" || (moveStand(dataDir) === "home" && !sending(dataDir) && o.isNew());

  function arriving(): Arriving | undefined {
    if (incomingStand(dataDir) === "arrived") return { at: "starting" };
    if (back) {
      const b = back;
      if (b.phase === "looking") return { at: "looking", place: b.place, ...(mayAsk(b.pick, b.since, o.platform) ? { asks: true } : {}) };
      if (b.phase === "found") return { at: "found", place: b.found!.at.place, from: b.found!.from, backups: b.found!.backups, ...(b.found!.unread ? { unread: b.found!.unread } : {}), ...(b.found!.more ? { more: b.found!.more.map(({ at, from, backups, unread }) => ({ place: at.place, from, backups, ...(unread ? { unread } : {}) })) } : {}) };
      return b.phase === "receiving" ? { at: "receiving", got: b.got, size: b.size, copy: true, asOf: b.asOf! } : { at: "checking", copy: true, asOf: b.asOf! };
    }
    if (coming) {
      const c = coming;
      if (c.phase === "waiting") return { at: "waiting", address: c.address, code: c.code, until: new Date(c.until).toISOString() };
      if (c.phase === "connected") return { at: "connected" };
      const copy = c.asOf ? { copy: true, asOf: c.asOf } : {};
      return c.phase === "receiving" ? { at: "receiving", got: c.got, size: c.size, ...copy } : { at: "checking", ...copy };
    }
    const r = readReceived(dataDir);
    if (r) return { at: "received", from: r.from.computer, asOf: r.at, entries: r.log?.events ?? 0, ...(r.release ? {} : { copy: true }), ...leftView(incomingOf(dataDir)) };
    if (moveStand(dataDir) !== "home" || sending(dataDir)) return undefined;
    const a = readArrived(dataDir);
    if (a && !a.closed) return { at: "arrived", from: a.from.computer, entries: a.log?.events ?? 0, redo: a.redo ?? [], asOf: a.at, ...(a.id ? {} : { copy: true, ...((p) => (p ? { phone: p } : {}))(phoneAt()) }), ...(a.aside ? { aside: a.aside } : {}), ...leftView(dataDir) };
    return o.isNew() ? { at: "choose", ...(existsSync(join(dataDir, MOVE_FRESH)) ? { fresh: true } : {}), copies: copies().map(({ path: _, ...c }) => c), ...(places.known().length ? { places: places.known().map(offerOf) } : {}) } : undefined;
  }
  /** Where a phone gets here: the address pairing leads with, else another; only one that has answered as this Ducter, as a book from before may name a computer that is gone. */
  function phoneAt(): string | undefined {
    const ways = (o.core?.ways() ?? []).filter((w) => w.state === "up" && !isLoopback(w.url));
    return (ways.find((w) => w.primary) ?? ways[0])?.url;
  }
  function leaving(): Leaving {
    const stand = moveStand(dataDir);
    if (stand === "gone") {
      const m = readOut(dataDir);
      return { at: "gone", ...(m ? { address: m.ways[0]?.url ?? m.address } : {}), taken: !m || Boolean(m.taken), ...(m && !m.taken ? { code: m.code } : {}), since: m?.at ?? new Date(statSync(join(dataDir, "move-gone.json")).mtimeMs).toISOString() };
    }
    const p = sending(dataDir) ? readProgress(dataDir) : undefined;
    if (p && p.at !== "ended") {
      if (p.at === "sending") return { at: "sending", sent: p.sent ?? 0, size: p.size ?? 0, ...(p.when && Date.now() - Date.parse(p.when) > QUIET_MS ? { quiet: true } : {}) };
      if (p.at === "packing" || p.at === "checking") return { at: p.at };
      if (stand === "home") return { at: "finishing", running: p.running ?? [] };
      return { at: "packing" };
    }
    if (stand !== "held") return { at: "idle" };
    const address = readProgress(dataDir)?.address;
    return { at: "held", ...(address ? { address } : {}) };
  }
  function leftBroke(at: Leaving["at"]): Broke | undefined {
    const p = readProgress(dataDir);
    if (!p || at === "gone") return undefined;
    if (at === "held" && p.at !== "ended" && p.at !== "connecting") return { why: "broke_off" }; // it was killed
    if ((at !== "held" && at !== "idle") || !p.broke) return undefined;
    return at === "held" || Date.now() - Date.parse(p.when ?? "") < LINGER_MS ? p.broke : undefined;
  }
  function view(): MoveView {
    const a = arriving();
    if (a) return { arriving: a, ...(broke ? { broke } : {}) };
    const l = leaving();
    const b = broke ?? leftBroke(l.at);
    return { leaving: l, ...(b ? { broke: b } : {}) };
  }

  // ---------- the new computer ----------

  const wire = (req: Request, peer: string | undefined): Promise<Response> | Response => {
    const who = rateKey(req, peer);
    const path = new URL(req.url).pathname;
    if (path === RELEASE_PATH) return release(req, who);
    const r = coming?.receiver ?? last;
    if (!r || req.method !== "POST") return json({ error: "not_waiting" }, 409);
    if (!maySend(req, peer)) return json({ error: "public" }, 403);
    if (path === SEND_PATH && locked(who)) return json({ error: "too_many" }, 429);
    return r.handle(req, () => wrong(who));
  };
  async function release(req: Request, who: string): Promise<Response> {
    if (req.method === "GET") {
      const id = new URL(req.url).searchParams.get("id");
      const r = readReceived(dataDir);
      return json({ waiting: Boolean(id && (r?.id === id || incomingStand(dataDir) === "arrived")) });
    }
    if (req.method !== "POST") return json({ error: "refused" }, 403);
    if (locked(who)) return json({ error: "too_many" }, 429);
    const b = ((await jsonWithin(req, 4096)) ?? {}) as { id?: unknown; code?: unknown };
    if (typeof b.id !== "string" || typeof b.code !== "string") return json({ error: "refused" }, 403);
    const got = takeRelease(dataDir, b.code, b.id, "old home");
    if (got !== "ok") {
      if (got === "wrong") wrong(who);
      return json({ error: "refused" }, 403);
    }
    after(o.changed);
    return json({ taken: b.id });
  }

  function forget(): void {
    back?.job?.kill();
    back = undefined;
    const c = coming;
    coming = undefined;
    c?.receiver?.stop();
    last?.stop();
    last = undefined;
  }
  const farther = () => {
    void near?.server.stop(true);
    near = undefined;
  };

  /** One stretch of bytes into the folder beside this one, whatever they come from. */
  function take(of: Coming, bytes: AsyncIterable<Uint8Array>, passphrase: string, more: Pick<MoveReceived, "id" | "release">, checking?: () => void): Promise<BundleReadResult> {
    const mine = () => coming === of && !stopped;
    const run = writing.then(() =>
      readBundle({
        file: (async function* () {
          for await (const b of bytes) {
            if (!mine()) throw new Error("not any more");
            yield b;
          }
        })(),
        dataDir,
        passphrase,
        move: { ...more, ...(of.asked ? { asked: of.asked } : {}), ...(of.listen ? { listen: of.listen } : {}), ...(more.release ? { ways: of.ways } : {}) },
        env: env as Record<string, string | undefined>,
        ...(o.platform ? { platform: o.platform as NodeJS.Platform } : {}),
        still: () => mine() && mayArrive(),
        progress(got, all) {
          if (!mine()) return;
          of.got = got;
          if (all && of.phase !== "checking") (of.phase = "checking"), checking?.();
        },
      }),
    );
    writing = run.catch(() => {});
    return run;
  }

  /** A code, and whoever knows it. A new code is a new one of these. */
  function listen(c: Coming): void {
    const code = newMoveCode();
    c.receiver?.stop();
    c.phase = "waiting";
    if (broke?.why === "wrong_code") broke = undefined; // of the last one
    c.code = code;
    c.until = Date.now() + (o.codeMs ?? MOVE_CODE_TTL_MS);
    const mine = () => coming === c;
    c.receiver = createReceiver({
      code,
      version: o.version,
      ...(o.silentMs ? { silentMs: o.silentMs } : {}),
      ways: () => c.ways,
      room: (bytes) => roomFor(dataDir, bytes),
      receive: (bytes, m) => take(c, bytes, m.passphrase, { id: m.id, release: m.release }, m.checking),
      moved(e) {
        if (!mine()) return;
        if (e.at === "connected") (c.phase = "connected"), (broke = undefined);
        else if (e.at === "missed") broke = c.phase === "waiting" ? { why: "wrong_code" } : broke;
        else if (e.at === "receiving") (c.phase = "receiving"), (c.got = e.got), (c.size = e.size);
        else if (e.at === "checking") c.phase = "checking";
        else if (e.at === "received") (last = c.receiver), (coming = undefined);
        else {
          c.phase = "waiting";
          broke = e.why === "bye" ? undefined : { why: e.why, ...(e.need ? { need: e.need, free: e.free ?? 0 } : {}) };
        }
      },
    });
  }

  /** The address the page was opened by, unless only this computer can open it. */
  function reachable(base: string): Pick<Coming, "address" | "listen"> {
    if (!isLoopback(base)) return { address: base };
    const ip = (o.addresses ?? ownAddresses)()[0];
    if (!ip) return { address: base };
    if (!isLoopbackHost(o.host)) return { address: `http://${ip}:${o.port()}` };
    // It listens only to itself (a Mac): for this, and for nothing but this, also on the home network.
    if (near?.host !== ip) near = nearAt(ip, o.port()) ?? nearAt(ip, 0);
    if (!near) return { address: base };
    near.until = Infinity;
    return { address: `http://${ip}:${near.port}`, listen: { host: ip, port: near.port } };
  }
  function nearAt(host: string, port: number): typeof near {
    try {
      const server = Bun.serve({ hostname: host, port, fetch: (req, s) => ([HELLO_PATH, SEND_PATH, RELEASE_PATH].includes(new URL(req.url).pathname) ? wire(req, s.requestIP(req)?.address) : new Response("not found", { status: 404 })) });
      return { server, host, port: server.port!, until: Date.now() + LINGER_MS };
    } catch {
      return undefined;
    }
  }
  const askedBy = (req: Request): MoveReceived["asked"] => {
    const d = o.gate()?.deviceOf(req);
    const fp = o.core?.fp;
    return d && fp ? { device: d.id, fp } : undefined;
  };

  function wait(base: string, exact: boolean, req: Request): void {
    if (!mayArrive()) return;
    if (!canSwap(dataDir)) return void (broke = { why: "failed" });
    forget();
    rmSync(join(dataDir, MOVE_FRESH), { force: true });
    const at = exact ? { address: base } : reachable(base);
    const own = (o.core?.ways() ?? []).filter((w) => w.kind === "tailnet" || w.kind === "lan");
    // Told to the old one's devices, so only what stays open once this one runs.
    const ways = [...(at.listen || (!exact && isLoopback(at.address)) ? [] : [wayTo(at.address)]), ...own.filter((w) => normalizeBase(w.url) !== at.address)];
    const asked = askedBy(req);
    coming = { phase: "waiting", askedAt: Date.now(), code: "", until: 0, got: 0, size: 0, ways, ...at, ...(asked ? { asked } : {}) };
    listen(coming);
  }

  async function fromCopy(name: string, passphrase: string, req: Request, who: string): Promise<void> {
    if (!mayArrive()) return;
    const file = copies().find((c) => c.name === name);
    if (!file) return void (broke = { why: "failed" });
    if (!canSwap(dataDir)) return void (broke = { why: "failed" });
    forget();
    const asked = askedBy(req);
    const c: Coming = { phase: "receiving", askedAt: Date.now(), address: "", code: "", until: Infinity, got: 0, size: file.bytes, asOf: file.at, ways: [], ...(asked ? { asked } : {}) };
    coming = c;
    let begun = () => {};
    const first = new Promise<void>((r) => (begun = r));
    const done = take(c, (async function* () {
      let n = 0;
      for await (const b of createReadStream(file.path)) {
        yield b as Uint8Array;
        if (++n === 2) begun(); // read on after the header: the passphrase was right
      }
    })(), passphrase, {}).then(
      (r) => r,
      (e): BundleReadResult => ({ ok: false, error: "write", detail: (e as Error).message }),
    );
    void done.then((r) => {
      if (coming !== c) return;
      coming = undefined;
      if (!r.ok) broke = brokeReading(r);
      if (!r.ok && r.error === "wrong_passphrase") wrong(who);
    });
    await Promise.race([done, first]); // a wrong passphrase is this answer, not a state to come back for
  }

  async function look(pick: Back["pick"], passphrase: string, who: string): Promise<void> {
    if (!mayArrive()) return;
    if (!canSwap(dataDir)) return void (broke = { why: "failed" });
    forget();
    await places.offers();
    const mine: Back = (back = { phase: "looking", place: guess(pick, places.known()), pick, passphrase, since: Date.now(), quiet: 0, got: 0, size: 0 });
    const job = startJob(dataDir, { do: "look", pick, passphrase }, () => void (mine.quiet = 0));
    mine.job = job;
    const ended = job.end.then((r) => {
      if (back !== mine) return;
      if (r?.ok) return void ((mine.found = r), (mine.phase = "found"));
      back = undefined;
      broke = { why: r && r.why !== "another" ? r.why : "failed", place: mine.place };
      if (r?.why === "passphrase") wrong(who);
    });
    await Promise.race([ended, Bun.sleep(1500)]);
  }
  function bring(id: string, req: Request): void {
    const b = back;
    const one = b?.found && dayOf(b.found, id);
    if (!b?.found || b.phase !== "found" || !one || !mayArrive()) return; // a second tap: one is on its way
    const { day, there } = one;
    const asked = askedBy(req);
    b.phase = "receiving";
    Object.assign(b, { got: 0, size: day.bytes, asOf: day.at, quiet: 0 });
    const job = startJob(dataDir, { do: "bring", at: there.at, passphrase: b.passphrase, id, ...(asked ? { move: { asked } } : {}) }, (s) => {
      b.quiet = 0;
      if (s.alive) return;
      b.got = s.done;
      b.size = s.size;
      if (s.checking) b.phase = "checking";
    });
    b.job = job;
    void job.end.then((r) => {
      if (back !== b || b.job !== job) return;
      if (r?.ok) return void (back = undefined); // `received` is said by the folder itself
      b.phase = "found"; // another one can be tried, or this one again
      if (r?.why === "damaged") day.damaged = true;
      broke = { place: there.at.place, ...(r?.why === "no_space" ? { why: "no_space", need: r.need ?? 0, free: r.free ?? 0 } : { why: !r || r.why === "not_empty" || r.why === "another" || r.why === "busy" ? "failed" : r.why }) };
    });
  }

  // ---------- the old computer ----------

  async function go(address: string, code: string): Promise<void> {
    if (moveStand(dataDir) === "gone" || sending(dataDir) || o.isNew()) return;
    if (!o.self.length) return void (broke = { why: "failed" });
    if (!isMoveCode(code)) return void (broke = { why: "wrong_code" });
    if (!normalizeBase(address)) return void (broke = { why: "unreachable" });
    rmSync(join(dataDir, MOVE_NOW), { force: true });
    sayProgress(dataDir, { at: "connecting", address });
    const { DUCTER_PARENT_PID: _, ...rest } = env;
    (o.start ?? startApart)([...o.self, "move", "--to", address, "--data-dir", dataDir, "--port", String(o.port())], { ...rest, [CODE_ENV]: code, [DOOR_ENV]: "1" });
    // The first exchange is this answer: a wrong code or address is said where it was typed.
    for (const until = Date.now() + 45_000; Date.now() < until && !stopped; await Bun.sleep(50)) if (readProgress(dataDir)?.at !== "connecting") return;
    if (!sending(dataDir)) sayProgress(dataDir, { at: "ended", address, broke: { why: "failed" } });
  }

  /** Every way back before it let go. Of this and letting go, the first rename wins. */
  async function stay(): Promise<void> {
    if (moveStand(dataDir) === "gone") return;
    takeBack(dataDir);
    const pid = sending(dataDir);
    if (pid) {
      try {
        process.kill(pid, "SIGTERM"); // it tells the other one, and takes its files with it
      } catch {}
      for (const until = Date.now() + 10_000; sending(dataDir) === pid && Date.now() < until; ) await Bun.sleep(50);
    }
    takeBack(dataDir); // it had just asked the Ducter here to stop
    if (moveStand(dataDir) !== "home") return;
    if (o.core?.frozen()) o.core.unfreeze();
    sayProgress(dataDir, undefined);
    after(o.changed);
  }

  async function otherGone(): Promise<void> {
    const stand = moveStand(dataDir);
    const received = incomingStand(dataDir) === "received";
    if ((stand !== "gone" && !received) || sending(dataDir)) return;
    const unlock = sendLock(dataDir); // the release isn't given out meanwhile
    if (!unlock) return;
    try {
      const up = await otherRuns(dataDir, received);
      if (up) return void (broke = { why: "other_runs", address: up });
      if (received ? arrive(dataDir) : takeOver(dataDir)) {
        forget();
        after(o.changed);
      }
    } finally {
      unlock();
    }
  }

  // ---------- the verbs ----------

  async function act(v: MoveVerb, req: Request, who: string): Promise<Response> {
    const bad = () => json({ error: "bad_request" }, 400);
    const text = (x: unknown, max: number): x is string => typeof x === "string" && x.length > 0 && x.length <= max;
    broke = undefined;
    const p = readProgress(dataDir);
    if (p?.at === "ended" && v.do !== "go") sayProgress(dataDir, moveStand(dataDir) === "held" && p.address ? { at: "ended", address: p.address } : undefined);
    switch (v.do) {
      case "fresh":
      case "choose":
        forget();
        farther();
        dropReceived(dataDir);
        if (v.do === "choose") rmSync(join(dataDir, MOVE_FRESH), { force: true });
        else if (moveStand(dataDir) === "home" && o.isNew()) writeFileSync(join(dataDir, MOVE_FRESH), "", { mode: 0o600 });
        break;
      case "wait": {
        const base = text(v.address, 300) ? normalizeBase(v.address) : undefined;
        if (!base) return bad();
        wait(base, v.exact === true, req);
        break;
      }
      case "copy":
        if (!text(v.name, 255) || basename(v.name) !== v.name || !text(v.passphrase, 1000)) return bad();
        if (locked(who)) return (broke = { why: "passphrase" }), json(view(), 429);
        await fromCopy(v.name, v.passphrase, req, who);
        break;
      case "look": {
        const pick = pickOf(v.place);
        if (!pick || !text(v.passphrase, 1000)) return bad();
        if (locked(who)) return (broke = { why: "passphrase" }), json(view(), 429);
        await look(pick, v.passphrase, who);
        break;
      }
      case "bring":
        if (!text(v.id, 200)) return bad();
        bring(v.id, req);
        break;
      case "let_in": {
        if (!text(v.code, 100)) return bad();
        if (locked(who)) return (broke = { why: "wrong_code" }), json(view(), 429);
        const got = takeRelease(dataDir, v.code);
        if (got === "ok") after(o.changed);
        else if (got === "wrong") wrong(who), (broke = { why: "wrong_code" });
        break;
      }
      case "close": {
        const a = readArrived(dataDir);
        if (a && !a.closed) writeDurable(join(dataDir, MOVE_ARRIVED), { ...a, closed: new Date().toISOString() });
        break;
      }
      case "go":
        if (!text(v.address, 300) || !text(v.code, 100)) return bad();
        await go(v.address, v.code);
        break;
      case "go_now":
        if (sending(dataDir) && moveStand(dataDir) === "home") writeFileSync(join(dataDir, MOVE_NOW), "", { mode: 0o600 });
        break;
      case "stay":
        await stay();
        break;
      case "other_gone":
        await otherGone();
        break;
      default:
        return bad();
    }
    return json(view());
  }

  async function door(req: Request, peer: string | undefined): Promise<Response> {
    const gate = o.gate();
    const local = isLocalRequest(req, peer) && env.DUCTER_LOCAL_TRUST !== "off";
    if (local ? !sameOriginWs(req) : (gate?.deviceOf(req)?.kind ?? "") !== "client") return json({ error: local ? "forbidden" : "unauthorized" }, local ? 403 : 401);
    if (moveStand(dataDir) !== "home" || o.isNew()) await places.offers(); // `choose` names them
    if (req.method === "GET") return json(view());
    if (req.method !== "POST") return json({ error: "bad_request" }, 400);
    const v = (await jsonWithin(req, 16_384)) as MoveVerb | undefined;
    if (!v || typeof v !== "object" || typeof v.do !== "string") return json({ error: "bad_request" }, 400);
    return act(v, req, rateKey(req, peer));
  }

  // ---------- what changes by itself ----------

  sweepLeftComing(dataDir); // what a kill left half written
  // A release whose answer was lost is said again to where it was first said.
  const arrived = readArrived(dataDir);
  if (arrived?.listen && moveStand(dataDir) === "home") {
    const left = statSync(join(dataDir, MOVE_ARRIVED)).mtimeMs + LINGER_MS - Date.now();
    if (left > 0 && (near = nearAt(arrived.listen.host, arrived.listen.port))) near.until = Date.now() + left;
  }
  let told = false;
  let ticked = Date.now();
  const tick = () => {
    try {
      if (!told && incomingStand(dataDir) === "arrived") (told = true), o.changed(); // let in by the command line
      // Asleep, nothing waited. Search is made without a word, and takes as long as the Log is large.
      const awake = Math.min(Date.now() - ticked, 120_000);
      ticked = Date.now();
      if (back?.job && back.phase !== "found" && (back.quiet += awake) > (back.phase === "looking" ? 3 : 30 + (back.phase === "checking" ? back.size / 20_000_000 : 0)) * 60_000) {
        const { place } = back;
        const looking = back.phase === "looking";
        back.job.kill();
        if (looking) back = undefined;
        else back.phase = "found";
        broke = { why: "unreachable", place };
      }
      if (coming?.receiver && coming.phase === "waiting" && Date.now() >= coming.until && !coming.receiver.busy()) listen(coming);
      if (near?.until === Infinity && !coming && !readReceived(dataDir)) near.until = Date.now() + LINGER_MS;
      if (near && Date.now() > near.until) farther();
      if (sending(dataDir)) return;
      const p = existsSync(join(dataDir, MOVE_PROGRESS)) ? readProgress(dataDir) : undefined;
      // The send was killed before this one stopped: nothing left, it goes on.
      if (o.core?.frozen() && moveStand(dataDir) === "home") {
        o.core.unfreeze();
        sayProgress(dataDir, { ...(p?.address ? { address: p.address } : {}), at: "ended", broke: p?.broke ?? { why: "failed" } });
      }
      if (moveStand(dataDir) === "home" && existsSync(join(dataDir, MOVE_AFTER))) dropAfter(dataDir);
      if (existsSync(outgoingOf(dataDir))) rmSync(outgoingOf(dataDir), { recursive: true, force: true });
    } catch (e) {
      console.warn("[move]", (e as Error).message);
    }
  };
  const ticking = setInterval(tick, o.tickMs ?? 1000);
  ticking.unref?.();

  return {
    handle(req, peer) {
      const path = new URL(req.url).pathname;
      if (path === MOVE_PATH) return door(req, peer);
      if (path === HELLO_PATH || path === SEND_PATH || path === RELEASE_PATH) return Promise.resolve(wire(req, peer));
    },
    view,
    busy() {
      const v = view();
      // At rest on disk (held, gone, received, arrived) it stands the same after a restart. Waiting goes on by itself for
      // days, with one code after the other: only the person who just asked for it is held up.
      if (v.leaving) return ["finishing", "packing", "sending", "checking"].includes(v.leaving.at);
      return v.arriving!.at === "waiting" ? Date.now() - (coming?.askedAt ?? 0) < PERSON_MS : ["connected", "receiving", "checking", "starting"].includes(v.arriving!.at);
    },
    flag() {
      const v = view();
      if (v.leaving) return v.leaving.at === "idle" ? undefined : "leaving";
      return v.arriving!.at === "arrived" ? "arrived" : v.arriving!.at === "choose" && (v.arriving as { fresh?: boolean }).fresh ? undefined : "new";
    },
    was(device) {
      const a = device ? readArrived(dataDir)?.asked : undefined;
      return a && a.device === device ? a.fp : undefined;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(ticking);
      forget();
      farther();
    },
  };
}
