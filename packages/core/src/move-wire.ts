// D627, D1210, D1211 (design/move.md §5, design/box.md): how one Ducter goes to another computer.
//
// The new one shows a one-time code; the old one is given the address and the code. Each proves the code to
// the other over fresh X25519 keys before anything changes, and everything after that is sealed under the key
// both derive (AES-256-GCM, HKDF over the exchange and the code): someone who only listens learns nothing
// even with the code, someone who only guesses is answered nothing. The code itself is never sent.
//
// The bundle (move-bundle.ts, which has its own key) goes in parts, each asked for again until the other has
// it: a drop of a minute, a proxy's size limit and a lost answer cost one part, never the whole. The new
// one's last word is signed: the old one lets go on it. What follows is move-state.ts and move-door.ts.
import { createCipheriv, createDecipheriv, createHash, createHmac, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, randomInt, timingSafeEqual, type KeyObject } from "node:crypto";
import type { ReachWay } from "@ducter/protocol/src/reach.ts";
import { compareVersions, isVersion } from "@ducter/protocol/src/version.ts";
import type { BundleReadResult } from "./move-bundle.ts";
import { bodyWithin, jsonWithin, mayDial, normalizeBase, resolveHost, type Resolve } from "./move-net.ts";

/** No I, L, O, U, 0, 1: the same alphabet as a pairing code (D83). */
export const MOVE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export const MOVE_CODE_TTL_MS = 10 * 60_000;
/** Twelve letters: the answer to a hello lets a stranger test guesses at leisure, and eight could be guessed in minutes. */
const MOVE_CODE_LETTERS = 12;
export const newMoveCode = (): string =>
  Array.from({ length: MOVE_CODE_LETTERS }, () => MOVE_CODE_ALPHABET[randomInt(MOVE_CODE_ALPHABET.length)])
    .join("")
    .replace(/(.{4})(?=.)/g, "$1-");
export const normalizeMoveCode = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const isMoveCode = (s: string) => normalizeMoveCode(s).length === MOVE_CODE_LETTERS;

export const HELLO_PATH = "/move/hello";
export const SEND_PATH = "/move/send";
/** Two wires that can't talk: the first one (0.1.324) sent the whole bundle in one request. */
const WIRE = 2;
const PART_MIN = 256 * 1024;
const PART_MAX = 8 * 1024 * 1024;
/** How long the new one waits for a word from the old one, and the old one for an answer. The first is the longer one. */
const SILENT_MS = 3 * 60_000;
const NO_ANSWER_MS = 2 * 60_000;
const BEAT_MS = 5000;

const b64 = (b: Buffer) => b.toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url");
const X25519_SPKI = Buffer.from("302a300506032b656e032100", "hex");
const rawPublic = (k: KeyObject): Buffer => (k.export({ type: "spki", format: "der" }) as Buffer).subarray(-32);
const publicFromRaw = (raw: Buffer): KeyObject => createPublicKey({ key: Buffer.concat([X25519_SPKI, raw]), format: "der", type: "spki" });

interface Hands {
  clientPub: Buffer;
  serverPub: Buffer;
  clientNonce: string;
  serverNonce: string;
}
const serverProof = (code: string, h: Hands) => createHmac("sha256", normalizeMoveCode(code)).update(`server|${h.clientPub.toString("hex")}|${h.serverPub.toString("hex")}|${h.clientNonce}|${h.serverNonce}`).digest();
const sharedKey = (mine: KeyObject, theirs: Buffer, code: string, h: Hands) =>
  Buffer.from(hkdfSync("sha256", diffieHellman({ privateKey: mine, publicKey: publicFromRaw(theirs) }), Buffer.from(normalizeMoveCode(code)), Buffer.from(`ducter-move-v2|${h.clientNonce}|${h.serverNonce}`), 32));

/** What is said, sealed: only who knows the code can make it, and it is the only secret on the wire. */
const seal = (key: Buffer, what: unknown): string => {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  return b64(Buffer.concat([iv, c.update(JSON.stringify(what), "utf8"), c.final(), c.getAuthTag()]));
};
const unseal = (key: Buffer, text: string): unknown => {
  const raw = unb64(text);
  const d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(raw.length - 16));
  return JSON.parse(Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString("utf8"));
};
const signed = (key: Buffer, said: string) => createHmac("sha256", key).update(`answer|${said}`).digest();
const sameBytes = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("base64url");

type Say =
  /** The code is right, and this much is coming. Said again every few seconds while the old one gets ready. */
  | { do: "ready"; bytes: number }
  | { do: "begin"; id: string; release: string; passphrase: string; size: number }
  | { do: "part"; at: number; sha: string }
  | { do: "end" }
  /** The person there changed their mind. */
  | { do: "bye" };

// ---------- the new computer ----------

export type ReceiverEvent =
  | { at: "connected" }
  /** Somebody typed another code than the one shown here. */
  | { at: "missed" }
  | { at: "receiving"; got: number; size: number }
  | { at: "checking" }
  | { at: "received" }
  /** It is as if it had never come; the code still works until it is replaced. `bye`: their own word. */
  | { at: "lost"; why: "bye" | "broke_off" | "damaged" | "no_space" | "older" | "failed"; need?: number; free?: number };

export interface ReceiverInput {
  code: string;
  version: string;
  /** Where devices will reach this Ducter once it runs, told to the old one. */
  ways(): ReachWay[];
  room(bytes: number): { ok: boolean; need: number; free: number } | undefined;
  /** move-bundle.ts, with where it goes. */
  receive(bytes: AsyncIterable<Uint8Array>, o: { passphrase: string; id: string; release: string; checking(): void }): Promise<BundleReadResult>;
  moved(e: ReceiverEvent): void;
  silentMs?: number;
}
export interface Receiver {
  /** A request on HELLO_PATH or SEND_PATH. `wrong` is told of each that doesn't know the code. */
  handle(req: Request, wrong: () => void): Promise<Response>;
  /** Somebody who knows the code is here. */
  busy(): boolean;
  stop(): void;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** The parts as one stream; `push` answers once the reader keeps up. */
function createFeed() {
  const queue: Uint8Array[] = [];
  let over: "end" | "broke" | undefined;
  let wake = () => {};
  let room = () => {};
  const stream: AsyncIterable<Uint8Array> = {
    async *[Symbol.asyncIterator]() {
      for (;;) {
        const b = queue.shift();
        room();
        if (b) yield b;
        else if (over === "end") return;
        else if (over) throw new Error("the line broke");
        else await new Promise<void>((r) => (wake = r));
      }
    },
  };
  return {
    stream,
    async push(b: Uint8Array) {
      queue.push(b);
      wake();
      while (queue.length > 1 && !over) await new Promise<void>((r) => (room = r));
    },
    close(how: "end" | "broke") {
      over ??= how;
      wake();
      room();
    },
  };
}

export function createReceiver(o: ReceiverInput): Receiver {
  const pair = generateKeyPairSync("x25519");
  const serverPub = rawPublic(pair.publicKey);
  const serverNonce = b64(randomBytes(24));
  interface Session {
    who: string;
    key: Buffer;
    heard: number;
    id?: string;
    size: number;
    got: number;
    feed?: ReturnType<typeof createFeed>;
    result?: BundleReadResult;
    over?: boolean;
  }
  let s: Session | undefined;
  const silent = o.silentMs ?? SILENT_MS;

  const lose = (of: Session, e: Extract<ReceiverEvent, { at: "lost" }>) => {
    if (of.over) return;
    of.over = true;
    of.feed?.close("broke");
    if (s === of) o.moved(e);
  };
  const timer = setInterval(() => {
    // Every byte is here: what is left is this side's own, however long it takes.
    if (s && !s.over && !s.result && !(s.feed && s.got === s.size) && Date.now() - s.heard > silent) lose(s, { at: "lost", why: "broke_off" });
  }, Math.min(5000, silent / 3));
  timer.unref?.();

  function begin(x: Session, m: Extract<Say, { do: "begin" }>): void {
    const feed = createFeed();
    Object.assign(x, { id: m.id, size: m.size, got: 0, feed });
    o.moved({ at: "receiving", got: 0, size: m.size });
    void o
      .receive(feed.stream, { passphrase: m.passphrase, id: m.id, release: m.release, checking: () => s === x && !x.over && o.moved({ at: "checking" }) })
      .catch((e): BundleReadResult => ({ ok: false, error: "write", detail: (e as Error).message }))
      .then((r) => {
        x.result = r;
        feed.close("broke"); // parts still on their way are answered with how it ended
        if (x.over || s !== x) return;
        if (r.ok) o.moved({ at: "received" });
        else lose(x, { at: "lost", why: r.error === "no_space" ? "no_space" : r.error === "tampered" || r.error === "bad_file" || r.error === "wrong_passphrase" ? "damaged" : r.error === "broke_off" || r.error === "older" ? r.error : "failed", ...(r.need ? { need: r.need, free: r.free ?? 0 } : {}) });
      });
  }
  const ended = (r: BundleReadResult) => (r.ok ? undefined : json({ error: r.error, ...(r.detail ? { detail: r.detail } : {}), ...(r.need ? { need: r.need, free: r.free } : {}) }, 422));

  async function hear(req: Request, wrong: () => void): Promise<Response> {
    const no = () => (wrong(), o.moved({ at: "missed" }), json({ error: "wrong_code" }, 403));
    const who = req.headers.get("x-ducter-hello") ?? "";
    const [pub = "", nonce = ""] = who.split(".");
    let key: Buffer;
    let m: Say;
    try {
      const clientPub = unb64(pub);
      if (clientPub.length !== 32 || nonce.length < 8 || nonce.length > 80) return no();
      key = s?.who === who ? s.key : sharedKey(pair.privateKey, clientPub, o.code, { clientPub, serverPub, clientNonce: nonce, serverNonce });
      m = unseal(key, req.headers.get("x-ducter-move") ?? "") as Say;
    } catch {
      return no();
    }
    if (s?.who !== who) {
      // The same person again (their first try was killed): the newest one counts.
      if (m.do !== "ready") return json({ error: "gone" }, 410);
      if (s) (s.over = true), s.feed?.close("broke");
      s = { who, key, heard: 0, size: 0, got: 0 };
      o.moved({ at: "connected" });
    }
    const x = s;
    x.heard = Date.now();
    if (x.over && !x.result) return json({ error: "gone" }, 410);
    switch (m.do) {
      case "ready": {
        const room = o.room(Math.max(0, Number(m.bytes) || 0));
        if (!room || room.ok) return json({ ok: true });
        lose(x, { at: "lost", why: "no_space", need: room.need, free: room.free });
        return json({ error: "no_space", need: room.need, free: room.free }, 422);
      }
      case "begin":
        if (typeof m.id !== "string" || typeof m.release !== "string" || typeof m.passphrase !== "string" || m.passphrase.length < 8 || !Number.isSafeInteger(m.size) || m.size < 1) return json({ error: "bad_request" }, 400);
        if (x.id !== m.id) x.feed?.close("broke"), begin(x, m);
        return json({ got: x.got });
      case "part": {
        const body = await bodyWithin(req, 2 * PART_MAX);
        if (!body) return json({ error: "bad_request" }, 413);
        if (x.result) return ended(x.result) ?? json({ got: x.got });
        if (!x.feed || x.over || s !== x) return json({ error: "gone" }, 410);
        // Said twice (its answer was lost), out of step, or changed on the way: it is told where this one is.
        if (m.at !== x.got || !body.length || body.length > x.size - x.got || sha(body) !== m.sha) return json({ got: x.got }, m.at < x.got ? 200 : 409);
        x.got += body.length;
        o.moved({ at: "receiving", got: x.got, size: x.size });
        const got = x.got;
        await x.feed.push(body);
        if (got === x.size) x.feed.close("end");
        return json({ got });
      }
      case "end": {
        if (!x.feed) return json({ error: "gone" }, 410);
        if (!x.result) return json(x.got === x.size ? { checking: true } : { got: x.got }, x.got === x.size ? 200 : 409);
        const r = x.result;
        const said = JSON.stringify(r.ok ? { ok: true, id: x.id, files: r.files, events: r.events, relocked: r.relocked, ways: o.ways() } : { ok: false, id: x.id, error: r.error, detail: r.detail, need: r.need, free: r.free });
        return json({ said, sig: b64(signed(x.key, said)) });
      }
      case "bye":
        lose(x, { at: "lost", why: "bye" });
        return json({ ok: true });
      default:
        return json({ error: "bad_request" }, 400);
    }
  }

  return {
    async handle(req, wrong) {
      if (new URL(req.url).pathname === SEND_PATH) return hear(req, wrong);
      const b = (await jsonWithin(req, 4096)) as { v?: unknown; clientPub?: unknown; nonce?: unknown; missed?: unknown } | undefined;
      // Only the old one can tell that the code typed there isn't this one's. It proves nothing, so it counts for nothing but the words.
      if (b?.missed === true) return o.moved({ at: "missed" }), json({ ok: true });
      if (b?.v !== WIRE || typeof b.clientPub !== "string" || typeof b.nonce !== "string" || b.nonce.length < 8 || b.nonce.length > 80) return json({ error: "bad_request", version: o.version }, 400);
      const clientPub = unb64(b.clientPub);
      if (clientPub.length !== 32) return json({ error: "bad_request", version: o.version }, 400);
      return json({ v: WIRE, serverPub: b64(serverPub), nonce: serverNonce, proof: b64(serverProof(o.code, { clientPub, serverPub, clientNonce: b.nonce, serverNonce })), version: o.version });
    },
    busy: () => !!s && !s.over && !s.result,
    stop() {
      clearInterval(timer);
      const x = s;
      s = undefined;
      if (x) (x.over = true), x.feed?.close("broke");
    },
  };
}

// ---------- the old computer ----------

export type MoveSendError = "wrong_code" | "unreachable" | "broke_off" | "expired" | "refused" | "bad_address" | "older" | "public" | "no_space" | "damaged";
export type MoveSendResult = { ok: true; files: number; events: number; relocked: number; ways: ReachWay[] } | { ok: false; error: MoveSendError; detail?: string; need?: number; free?: number };
type Failed = Extract<MoveSendResult, { ok: false }>;

export interface MoveChannel {
  base: string;
  /** Says how much is coming, and goes on saying that this one is here until `send` or `bye`. */
  ready(bytes: number): Promise<{ ok: true } | Failed>;
  /** The bundle, and what the new home will know the release by. */
  send(file: string, meta: { passphrase: string; id: string; release: string }, o?: { sent?(n: number, size: number): void; checking?(): void }): Promise<MoveSendResult>;
  /** Not after all (the person's word, or this side failed). Never throws. */
  bye(): Promise<void>;
  close(): void;
}
export interface OpenMoveInput {
  version: string;
  resolve?: Resolve;
  noAnswerMs?: number;
}

/** Both sides prove the code, before anything changes on either. */
export async function openMove(address: string, code: string, o: OpenMoveInput): Promise<MoveChannel | Failed> {
  const typed = normalizeBase(address);
  if (!typed) return { ok: false, error: "bad_address" };
  if (!isMoveCode(code)) return { ok: false, error: "wrong_code" };
  // Typed without saying which: the other one is tried too.
  const both = /^[a-z]+:\/\//i.test(address.trim()) ? [typed] : [typed, typed.startsWith("https:") ? typed.replace(/^https/, "http") : typed.replace(/^http/, "https")];
  let failed: Failed = { ok: false, error: "unreachable" };
  for (const base of both) {
    const dial = await mayDial(base, o.resolve ?? resolveHost);
    const r: MoveChannel | Failed = dial === "ok" ? await greet(base, code, o) : { ok: false, error: dial === "public" ? "public" : "unreachable" };
    if (!("ok" in r) || (r.error !== "unreachable" && r.error !== "public")) return r;
    if (base === typed || r.error === "public") failed = r;
  }
  return failed;
}

async function greet(base: string, code: string, o: OpenMoveInput): Promise<MoveChannel | Failed> {
  const pair = generateKeyPairSync("x25519");
  const clientPub = rawPublic(pair.publicKey);
  const clientNonce = b64(randomBytes(24));
  let h: { v?: unknown; serverPub?: unknown; nonce?: unknown; proof?: unknown; version?: unknown; error?: unknown };
  try {
    const r = await fetch(`${base}${HELLO_PATH}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/json" }, body: JSON.stringify({ v: WIRE, clientPub: b64(clientPub), nonce: clientNonce, version: o.version }), signal: AbortSignal.timeout(15_000) });
    h = (await r.json().catch(() => ({}))) as typeof h;
    if (!r.ok) {
      if (h.error === "not_waiting") return { ok: false, error: "expired" };
      if (h.error === "public") return { ok: false, error: "public" };
      // A Ducter from before this answers its health and knows nothing of a move.
      const ducter = await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) }).then((x) => x.json() as Promise<{ ok?: unknown }>).then((x) => x.ok === true, () => false);
      return ducter ? { ok: false, error: "older", ...(typeof h.version === "string" ? { detail: h.version } : {}) } : { ok: false, error: "unreachable", detail: `${r.status}` };
    }
  } catch (e) {
    return { ok: false, error: "unreachable", detail: (e as Error).message };
  }
  if (h.v !== WIRE || typeof h.serverPub !== "string" || typeof h.nonce !== "string" || typeof h.proof !== "string") return { ok: false, error: "refused" };
  const serverPub = unb64(h.serverPub);
  if (serverPub.length !== 32) return { ok: false, error: "refused" };
  const hands: Hands = { clientPub, serverPub, clientNonce, serverNonce: h.nonce };
  if (!sameBytes(unb64(h.proof), serverProof(code, hands))) {
    // The person may be looking at the other screen: it says so too.
    await fetch(`${base}${HELLO_PATH}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/json" }, body: JSON.stringify({ v: WIRE, missed: true }), signal: AbortSignal.timeout(3000) }).catch(() => {});
    return { ok: false, error: "wrong_code" };
  }
  // An older Ducter can't read what a newer one wrote.
  if (typeof h.version !== "string" || (isVersion(h.version) && isVersion(o.version) && compareVersions(h.version, o.version) < 0)) return { ok: false, error: "older", ...(typeof h.version === "string" ? { detail: h.version } : {}) };
  const key = sharedKey(pair.privateKey, serverPub, code, hands);

  type Answer = { status: number; error?: string; detail?: string; need?: number; free?: number; got?: number; checking?: boolean; said?: string; sig?: string };
  const once = async (m: Say, body?: Uint8Array, ms = 30_000): Promise<Answer | undefined> => {
    try {
      const r = await fetch(`${base}${SEND_PATH}`, { method: "POST", redirect: "manual", headers: { "content-type": "application/octet-stream", "x-ducter-hello": `${b64(clientPub)}.${clientNonce}`, "x-ducter-move": seal(key, m) }, body: (body ?? new Uint8Array()) as Uint8Array<ArrayBuffer>, signal: AbortSignal.timeout(ms) });
      // Not Ducter's own answer: what stands in front of it has lost it for a moment.
      if (r.status >= 500 || r.status === 429 || r.status === 408) return undefined;
      return { ...((await r.json().catch(() => ({}))) as object), status: r.status };
    } catch {
      return undefined;
    }
  };
  /** Until it answers, or has said nothing for too long. */
  const ask = async (m: Say, body?: Uint8Array, ms?: number): Promise<Answer | undefined> => {
    const until = Date.now() + (o.noAnswerMs ?? NO_ANSWER_MS);
    for (let wait = 250; ; wait = Math.min(wait * 2, 4000)) {
      const a = await once(m, body, ms);
      if (a) return a;
      if (Date.now() + wait > until) return undefined;
      await Bun.sleep(wait);
    }
  };
  const why = (a: Answer | undefined): Failed => {
    if (!a || a.status === 403 || a.status === 410 || a.error === "not_waiting" || a.error === "broke_off") return { ok: false, error: "broke_off" };
    if (a.error === "no_space") return { ok: false, error: "no_space", ...(a.need ? { need: a.need, free: a.free ?? 0 } : {}) };
    if (a.error === "older") return { ok: false, error: "older", ...(a.detail ? { detail: a.detail } : {}) };
    return { ok: false, error: a.error === "tampered" || a.error === "bad_file" ? "damaged" : "refused", detail: a.detail ?? a.error ?? `${a.status}` };
  };
  let beat: ReturnType<typeof setInterval> | undefined;
  const quiet = () => clearInterval(beat);
  return {
    base,
    async ready(bytes) {
      quiet();
      const a = await ask({ do: "ready", bytes });
      if (a?.status !== 200) return why(a);
      beat = setInterval(() => void once({ do: "ready", bytes: 0 }), BEAT_MS);
      beat.unref?.();
      return { ok: true };
    },
    async send(file, meta, on = {}) {
      const src = Bun.file(file);
      const size = src.size;
      const b = await ask({ do: "begin", ...meta, size });
      quiet();
      if (b?.status !== 200) return why(b);
      let at = b.got ?? 0;
      let part = 1024 * 1024;
      let most = PART_MAX;
      let odd = 0;
      let heard = Date.now();
      let wait = 250;
      while (at < size) {
        on.sent?.(at, size);
        const bytes = new Uint8Array(await src.slice(at, Math.min(at + part, size)).arrayBuffer());
        const t0 = Date.now();
        const a = await once({ do: "part", at, sha: sha(bytes) }, bytes, 90_000);
        if (!a || a.status === 413) {
          // The line broke, or something on the way takes no more than so much at once: again, with less.
          if (Date.now() - heard > (o.noAnswerMs ?? NO_ANSWER_MS)) return { ok: false, error: "broke_off" };
          most = Math.max(part / 2, PART_MIN);
          part = most;
          await Bun.sleep(wait);
          wait = Math.min(wait * 2, 4000);
          continue;
        }
        heard = Date.now();
        wait = 250;
        if ((a.status !== 200 && a.status !== 409) || typeof a.got !== "number") return why(a);
        if (a.got <= at && ++odd > 20) return { ok: false, error: "broke_off" };
        if (a.got > at) odd = 0;
        at = a.got;
        const took = Date.now() - t0;
        part = took < 700 ? Math.min(part * 2, most) : took > 6000 ? Math.max(part / 2, PART_MIN) : part;
      }
      on.sent?.(size, size);
      on.checking?.();
      for (;;) {
        const a = await ask({ do: "end" });
        if (a?.status !== 200) return why(a);
        if (a.checking) {
          await Bun.sleep(200);
          continue;
        }
        if (typeof a.said !== "string" || typeof a.sig !== "string" || !sameBytes(unb64(a.sig), signed(key, a.said))) return { ok: false, error: "refused", detail: "its answer isn't its own" };
        const said = JSON.parse(a.said) as { ok: boolean; id: string; error?: string; detail?: string; need?: number; free?: number; files: number; events: number; relocked: number; ways: ReachWay[] };
        if (!said.ok) return why({ ...said, status: 422 });
        if (said.id !== meta.id) return { ok: false, error: "refused", detail: "another move" };
        return { ok: true, files: said.files, events: said.events, relocked: said.relocked, ways: said.ways };
      }
    },
    async bye() {
      quiet();
      await once({ do: "bye" }, undefined, 5000);
    },
    close: quiet,
  };
}
