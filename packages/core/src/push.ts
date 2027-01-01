// Web Push from the main process (roadmap: "Push: Web Push sent from the main process").
//
// - VAPID keys (P-256) are made on first use and kept in <dataDir>/push.json (0600), with the
//   phones' subscriptions and the push settings (quiet hours, "also when done").
// - Payloads are encrypted per RFC 8291 (aes128gcm) with WebCrypto; no dependency.
// - The pusher follows the Log (D-decisions-attention, level 3): a decision that nobody has read
//   within the hold (default 30 s) earns one push; at most one push per coalescing window
//   (15 min), the rest wait and go out as one; quiet hours hold everything (D52 Q12: nothing
//   breaks through) and release at most one push at the end if something still waits. A done
//   result pushes only when the user turned "also when done" on (I-results: done is level 2), and
//   then as one push at most once an hour naming how many (D872); a failure still
//   goes on its own, with the asks.
// - iOS gets tap-to-open only (D52 Q11); Android also gets Go / Hold actions, answered through
//   POST /api/decide by the service worker.
import { onlyAgrees, shortVerb } from "@ducter/protocol/src/ask-text.ts";
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies, LangTag, LogEvent } from "@ducter/protocol";
import { fill, normalizeTag, words } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { isOtherChannel, partnerOfStream } from "@ducter/protocol/src/partners.ts";
import { redactDeep } from "@ducter/protocol/src/redact.ts";
import { settlesByDefault } from "@ducter/protocol/src/open-asks.ts";
import { realClock, type Clock } from "./clock.ts";
import { APNS_PREFIX, type ApnsSender } from "./apns.ts";
import { conversationOf, createReadPositions } from "./read-positions.ts";

// ---------- base64url ----------

export const b64u = {
  enc(b: Uint8Array | ArrayBuffer): string {
    return Buffer.from(b instanceof ArrayBuffer ? new Uint8Array(b) : b).toString("base64url");
  },
  dec(s: string): Bytes {
    return new Uint8Array(Buffer.from(s, "base64url"));
  },
};

type Bytes = Uint8Array<ArrayBuffer>;
type Jwk = Record<string, unknown>;
const te = new TextEncoder();
const concat = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) out.set(p, o), (o += p.length);
  return out;
};

// ---------- VAPID ----------

export interface Vapid {
  publicKey: string; // base64url of the raw 65-byte point (applicationServerKey)
  privateJwk: Jwk;
  subject: string;
}

export async function newVapid(subject = "https://github.com/wey-gu/ducter"): Promise<Vapid> {
  const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  return { publicKey: b64u.enc(raw), privateJwk: (await crypto.subtle.exportKey("jwk", kp.privateKey)) as Jwk, subject };
}

/** The Authorization header for a push service (RFC 8292): vapid t=<ES256 JWT>, k=<public key>. */
export async function vapidAuth(endpoint: string, v: Vapid, nowMs = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin;
  const header = b64u.enc(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u.enc(te.encode(JSON.stringify({ aud, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: v.subject })));
  const key = await crypto.subtle.importKey("jwk", v.privateJwk as Parameters<typeof crypto.subtle.importKey>[1] & object as never, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u.enc(sig)}, k=${v.publicKey}`;
}

// ---------- RFC 8291 payload encryption ----------

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** Encrypts one push message for a subscription (aes128gcm, a single record). */
export async function encryptPayload(
  plaintext: Bytes,
  sub: { p256dh: string; auth: string },
  fixed?: { salt?: Bytes; sender?: CryptoKeyPair },
): Promise<Bytes> {
  const uaPublic = b64u.dec(sub.p256dh);
  const authSecret = b64u.dec(sub.auth);
  const sender = fixed?.sender ?? ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", sender.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, sender.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(te.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(plaintext, new Uint8Array([2]))));
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
}

// ---------- store ----------

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceId: string; // "local" for a browser on this machine
  locale: LangTag; // the phone's language (D292): its words come through the fallback chain (ko → en)
  platform: string; // ios | android | macos | web
  createdAt: string;
  /**
   * The iPhone app (apps/ios): endpoint is apns:<device token>, keys are empty. Since D159 the
   * app also sends its relay handle (from the notification relay) and the phone's key, which
   * seals every notification end to end (push-relay.ts).
   */
  apns?: { env: "sandbox" | "production"; topic: string; relay?: string; key?: string };
}

export interface Quiet {
  start: string; // "23:00", local to tz
  end: string; // "08:00"
  tz: string; // IANA zone of the phone that set it
}

export interface PushSettings {
  // D59: 23:00–08:00 unless the user set others or turned them off. Read back, an unset one is
  // the default in this machine's zone (quietDefault), which the first phone's zone replaces.
  quiet: Quiet | null;
  quietOff?: boolean; // the user turned quiet hours off: nothing turns them back on but the user
  quietDefault?: boolean; // read only: `quiet` is the default, not one the user or a phone set
  done: boolean; // also push when a task is done (off by default: done is level 2)
  off?: boolean; // notifications switched off on the Partner page (D71): nothing is pushed
}

interface PushFile {
  vapid?: Vapid;
  subs: PushSub[];
  settings: PushSettings;
}

export const DEFAULT_QUIET = { start: "23:00", end: "08:00" };
/**
 * The push services browsers hand out endpoints for. Anything else is refused: a subscription
 * is a URL the main will POST to, and it must not be a way to reach hosts near the server.
 */
export function isPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  const h = u.hostname.toLowerCase();
  return h === "fcm.googleapis.com" || h === "updates.push.services.mozilla.com" || h.endsWith(".push.apple.com") || h.endsWith(".notify.windows.com");
}

export const MAX_SUBS_PER_DEVICE = 5;
export const MAX_SUBS = 50;

export interface PushStore {
  vapid(): Promise<Vapid>;
  subs(): PushSub[];
  subscribe(s: PushSub): void;
  unsubscribe(endpoint: string): boolean;
  /** Drops every subscription of a device (it was disconnected); returns what it dropped. */
  forget(deviceId: string): PushSub[];
  settings(): PushSettings;
  setSettings(p: Partial<PushSettings>): PushSettings;
}

/** The quiet hours in force: the ones set, else the default (D59) unless the user turned them off. */
export function effectiveSettings(s: PushSettings, tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"): PushSettings {
  const { quietDefault: _, ...rest } = s;
  if (rest.quiet || rest.quietOff) return rest;
  return { ...rest, quiet: { ...DEFAULT_QUIET, tz }, quietDefault: true };
}

export function openPushStore(dataDir: string, opts: { tz?: string } = {}): PushStore {
  const path = join(dataDir, "push.json");
  let data: PushFile = { subs: [], settings: { quiet: null, done: false } };
  if (existsSync(path)) {
    try {
      const d = JSON.parse(readFileSync(path, "utf8")) as Partial<PushFile>;
      data = { vapid: d.vapid, subs: d.subs ?? [], settings: { quiet: null, done: false, ...d.settings } };
    } catch (err) {
      console.warn(`[push] ${path} is unreadable; starting fresh:`, (err as Error).message);
    }
  }
  // Atomic: a torn push.json would be read as "unreadable; starting fresh", i.e. a new VAPID
  // key, and every phone's subscription would stop working without a word.
  const save = () => {
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, path);
  };
  let making: Promise<Vapid> | undefined;
  return {
    async vapid() {
      if (data.vapid) return data.vapid;
      making ??= newVapid().then((v) => ((data.vapid = v), save(), v));
      return making;
    },
    subs: () => [...data.subs],
    subscribe(s) {
      data.subs = data.subs.filter((x) => x.endpoint !== s.endpoint);
      data.subs.push(s);
      // Bounded: a device keeps its newest few (a browser re-subscribes with a new endpoint
      // now and then), and the file never grows without end from one caller.
      const mine = data.subs.filter((x) => x.deviceId === s.deviceId);
      if (mine.length > MAX_SUBS_PER_DEVICE) {
        const drop = new Set(mine.slice(0, mine.length - MAX_SUBS_PER_DEVICE));
        data.subs = data.subs.filter((x) => !drop.has(x));
      }
      if (data.subs.length > MAX_SUBS) data.subs = data.subs.slice(-MAX_SUBS);
      save();
    },
    unsubscribe(endpoint) {
      const n = data.subs.length;
      data.subs = data.subs.filter((x) => x.endpoint !== endpoint);
      if (data.subs.length !== n) save();
      return data.subs.length !== n;
    },
    forget(deviceId) {
      const gone = data.subs.filter((x) => x.deviceId === deviceId);
      data.subs = data.subs.filter((x) => x.deviceId !== deviceId);
      if (gone.length) save();
      return gone;
    },
    settings: () => effectiveSettings(data.settings, opts.tz),
    setSettings(p) {
      const { quietDefault: _, ...patch } = p;
      // Off is remembered (a later phone's subscribe must not turn it back on); setting hours clears it.
      if (patch.quiet === null) patch.quietOff = true;
      else if (patch.quiet) patch.quietOff = false;
      data.settings = { ...data.settings, ...patch };
      if (!data.settings.quietOff) delete data.settings.quietOff;
      save();
      return effectiveSettings(data.settings, opts.tz);
    },
  };
}

// ---------- quiet hours ----------

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Minutes since local midnight in a zone. */
export function localMinutes(at: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

export function inQuiet(at: number, q: Quiet | null): boolean {
  if (!q) return false;
  const now = localMinutes(at, q.tz);
  const s = minutes(q.start);
  const e = minutes(q.end);
  return s === e ? false : s < e ? now >= s && now < e : now >= s || now < e;
}

/** When the quiet hours that `at` falls in end (at itself if not quiet). */
export function quietEndsAt(at: number, q: Quiet | null): number {
  if (!inQuiet(at, q)) return at;
  const now = localMinutes(at, q!.tz);
  const left = (minutes(q!.end) - now + 24 * 60) % (24 * 60);
  return at - (at % 60_000) + left * 60_000;
}

// ---------- copy (push.decision.* in D-decisions-attention §4) ----------

const COPY = {
  zh: {
    go: "好",
    // D493: the Go button's words as they read, quoted, never the model's label spliced in as a verb.
    defaultGo: (inText: string, label: string) => `${inText}后你没回，我就按「${label}」办，之后还能改回来。`,
    defaultGoOn: (inText: string) => `${inText}后你没回，我就接着做，之后还能改回来。`,
    defaultHold: "你没回之前，我先放着。",
    capWaits: "不回的话，等有空位再接。",
    noDefault: "你说好，我再做。",
    min: (n: number) => `${n} 分钟`,
    hour: (n: number) => `${n} 小时`,
    done: (s: string) => `做完了：${s}`,
    failed: (s: string) => `没成：${s}`,
    // D872: finished tasks held to one push an hour (D434: 个任务, never 件).
    doneMany: (n: number, names: string[], more: number) => `做完了 ${n} 个任务：${names.join("、")}${more ? `，还有 ${more} 个` : ""}`,
    many: (n: number) => `${n} 个待你处理`,
    morning: (n: number) => `早上好。${n} 个待你处理。`,
    test: "通知设好了。需要你的时候，我会这样告诉你。",
    hold: "先等等",
    asking: "对方在问",
    askingTitle: "电话那头在问",
    onTheLine: "电话那头在等。",
    peerWaits: "没回就让它先等着。",
    goWith: "好，{label}",
    askerAt: "{agent}（{where}）问你",
    asker: "{agent} 问你",
    partnerTask: "{who}：{task}",
  },
  en: {
    go: "Go",
    defaultGo: (inText: string, label: string) => `If you don't answer, in ${inText} I'll go with “${label}”. It can be undone.`,
    defaultGoOn: (inText: string) => `If you don't answer, I'll go ahead in ${inText}. It can be undone.`,
    defaultHold: "I'll leave it until you answer.",
    capWaits: "If you don't answer, it is taken once there is room.",
    noDefault: "I'll do it once you say so.",
    min: (n: number) => `${n} min`,
    hour: (n: number) => `${n} h`,
    done: (s: string) => `Done: ${s}`,
    failed: (s: string) => `Didn't work: ${s}`,
    doneMany: (n: number, names: string[], more: number) => `${n} tasks done: ${more ? `${names.join(", ")} and ${more} more` : names.join(" and ")}`,
    many: (n: number) => `${n} need you`,
    morning: (n: number) => `Morning. ${n} need you.`,
    test: "Notifications work. This is how I'll call you when something needs you.",
    hold: "Hold",
    asking: "They're asking",
    askingTitle: "They're asking on the call",
    onTheLine: "They're waiting on the line.",
    peerWaits: "If you don't answer, it keeps waiting.",
    goWith: "Go: {label}",
    askerAt: "{agent} ({where}) asks you",
    asker: "{agent} asks you",
    partnerTask: "{who}: {task}",
  },
};

export interface PushMessage {
  title: string;
  body: string;
  tag: string; // one notification per item; a newer push about it replaces the old one
  url: string; // relative to the app's base: app#d=<id> or app#task=<id>, each maybe after p=<partner>/ (D497)
  decisionId?: string;
  actions?: { action: "go" | "hold"; title: string }[];
  /** D165 (Apple's interruption levels, research/46): passive = no sound; time-sensitive may come through. */
  level?: "passive" | "active" | "time-sensitive";
}

/** A phone's language as it subscribed: any tag (D292); junk is English. */
export function pushLocale(raw: unknown): LangTag {
  return (typeof raw === "string" && normalizeTag(raw)) || "en";
}

const copy = (locale: LangTag | undefined) => words(COPY, locale);

function inWords(ms: number, c: (typeof COPY)["zh"]) {
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return m < 60 ? c.min(m) : c.hour(Math.round(m / 60));
}

/** The default line, the same words the cards use (decision.default.*). D493: it quotes `shown`, the
 *  Go button's words as that place shows them (else the option itself, where no button stands); a Go
 *  naming no action has nothing to quote. Only the label's own end mark goes (D315). */
export function defaultLine(d: Bodies["decision"], locale: LangTag, now: number, shown?: string): string {
  const c = copy(locale);
  if (!d.reversible) return c.noDefault;
  if (d.keep?.ask === "cap") return c.capWaits; // D1252
  // D984: a Go default the home will never apply (findings open, or outward and unread, on a card an
  // older home wrote) says it waits for the person, in a chat app and a notification as on the cards.
  if (d.defaultOption === "go" && d.defaultAt && !settlesByDefault(d)) return c.defaultHold;
  const at = d.defaultAt ? Date.parse(d.defaultAt) : NaN;
  if (d.defaultOption !== "go" || Number.isNaN(at)) return c.defaultHold;
  const label = (shown ?? d.goLabel ?? "").trim().replace(/[。．.！!；;，,]+$/u, "");
  if (!label || label === c.go) return c.defaultGoOn(inWords(at - now, c));
  return c.defaultGo(inWords(at - now, c), label);
}

/** D273: who asks, by what it is and where it works: "Claude Code（~/dev/ducter）问你". */
export function askerLine(agent: string, where: string | undefined, locale: LangTag): string {
  const c = copy(locale);
  const s = where ? fill(c.askerAt, { agent, where }) : fill(c.asker, { agent });
  return c === COPY.en && s.startsWith("an ") ? "A" + s.slice(1) : s;
}

/** D309: with more than one partner, a task's title says whose task it is ("Mia: Book the dentist"). */
function partnerTitle(task: string | undefined, who: string | undefined, locale: LangTag): string | undefined {
  return task && who ? fill(copy(locale).partnerTask, { who, task }) : task;
}

export function decisionMessage(d: Bodies["decision"], o: { persona: string; task?: string; locale: LangTag; platform: string; now: number; /** D309: whose (only with more than one partner). */ who?: string; /** D497: another partner's own question: its tap shows that partner. */ pid?: string }): PushMessage {
  const c = copy(o.locale);
  // D497: #p=<partner>/d=<id>: the app shows that partner's conversation, then the question.
  const at = `app#${o.pid && o.who ? `p=${encodeURIComponent(o.pid)}/` : ""}d=${encodeURIComponent(d.decisionId)}`;
  // X1 (D170): a question one of the user's own agents asked: who asks is the title, and silence
  // never answers for the user (the card's own default line).
  const peer = d.asker ? askerLine(d.asker.agent, d.asker.where, o.locale) : undefined;
  // D193: a question from a live call: someone is waiting on the line. No buttons (the answer is
  // the owner's own words or a choice on the card), time-sensitive so it comes through.
  if (d.call?.kind === "question")
    // D291: the title says what it is about on its own; the app's name already says it comes from Ducter.
    return { title: c.askingTitle, body: `${d.question} ${c.onTheLine}`, tag: `d:${d.decisionId}`, url: at, decisionId: d.decisionId, level: "time-sensitive" };
  // D291: the title says what it is about on its own (who asks, or the task); the app's own name
  // already says it comes from Ducter, so the partner's name is the title only when nothing else is.
  // D1164: the title above it is the task's own, so its body says only what happened.
  const q = d.stalled && o.task ? d.stalled.ask : d.question;
  const msg: PushMessage = {
    title: peer ?? partnerTitle(o.task, o.who, o.locale) ?? o.who ?? o.persona,
    body: `${q} ${d.asker ? c.peerWaits : defaultLine(d, o.locale, o.now, o.platform !== "ios" && !d.call ? goTitle(d, c) : undefined)}`,
    tag: `d:${d.decisionId}`,
    url: at,
    decisionId: d.decisionId,
  };
  // iOS shows no action buttons on web push (D52 Q11): tap opens the decision.
  // An outside agent's question is answered on its card (its options are its own), never "Hold".
  // A call's Go card is answered on the card, after seeing who, what and the cost (D189 (4)).
  // D1292: a notification cuts what doesn't fit, so its Go is there only where what it does can be read whole; else the tap opens it.
  if (o.platform !== "ios" && !d.asker && !d.call) msg.actions = [...(goReads(d, q) ? [{ action: "go" as const, title: goTitle(d, c) }] : []), { action: "hold" as const, title: c.hold }];
  return msg;
}

/** A label short enough for a button; one that only agrees leaves it to the question, when that is short. */
const goReads = (d: Bodies["decision"], q: string) => (onlyAgrees(d.goLabel) ? q.length <= 80 : shortVerb(d.goLabel!.trim().replace(/[.。!！]+$/, "")));

/** A push's Go button as it reads: 好，rebase / Go: rebase, else 好 / Go. */
function goTitle(d: Bodies["decision"], c: (typeof COPY)["zh"]): string {
  return d.goLabel ? fill(c.goWith, { label: d.goLabel }) : c.go;
}

export function doneMessage(t: { taskId: string; title: string; summary?: string; failed?: boolean; /** D1031 (#736): a round of an Auto whose result the partner said: its line. */ said?: string; round?: boolean }, o: { persona: string; locale: LangTag; who?: string; /** D497: another partner's own task: its tap shows that partner behind the task. */ pid?: string }): PushMessage {
  const c = copy(o.locale);
  // D1031 (#736): a round of an Auto is the partner telling the person something: its tap opens the
  // conversation where the partner said it, and its body is that line, so the two never disagree.
  const line = (t.summary ?? "").split("\n")[0]!.trim().slice(0, 140) || t.title;
  if (t.round && !t.failed) {
    // The line may come a moment after the push; by the tap it is there.
    const said = t.said?.split("\n")[0]!.trim().slice(0, 140);
    return { title: partnerTitle(t.title, o.who, o.locale) || o.who || o.persona, body: said || c.done(line), tag: `t:${t.taskId}`, url: conversationLink(o.pid && o.who ? o.pid : undefined) };
  }
  const at = `app#${o.pid && o.who ? `p=${encodeURIComponent(o.pid)}/` : ""}task=${encodeURIComponent(t.taskId)}`;
  return { title: partnerTitle(t.title, o.who, o.locale) || o.who || o.persona, body: t.failed ? c.failed(line) : c.done(line), tag: `t:${t.taskId}`, url: at };
}

/** D1031 (#736): a partner's conversation: the default's is the app itself, another's `p=<id>/`. */
export function conversationLink(pid?: string): string {
  return pid ? `app#p=${encodeURIComponent(pid)}/` : "app";
}

/** D872: the finished tasks held this hour, as one push: how many, the first one or two by name. */
export function doneBatchMessage(titles: string[], o: { persona: string; locale: LangTag; /** D1031 (#736): every item one partner's Auto rounds: its conversation (pid absent: the default's). */ rounds?: { pid?: string } }): PushMessage {
  const c = copy(o.locale);
  const cut = (s: string) => ([...s].length > 40 ? [...s].slice(0, 39).join("") + "…" : s);
  const names = titles.slice(0, 2).map(cut);
  return { title: o.persona, body: c.doneMany(titles.length, names, titles.length - names.length), tag: "ducter:done", url: o.rounds ? conversationLink(o.rounds.pid) : "app#onhand" };
}

export function coalescedMessage(n: number, o: { persona: string; locale: LangTag; morning?: boolean }): PushMessage {
  const c = copy(o.locale);
  return { title: o.persona, body: o.morning ? c.morning(n) : c.many(n), tag: "ducter:many", url: "app#onhand" };
}

export function testMessage(o: { persona: string; locale: LangTag }): PushMessage {
  return { title: o.persona, body: copy(o.locale).test, tag: "ducter:test", url: "app" };
}

// ---------- sending ----------

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export interface SendResult {
  endpoint: string;
  status: number;
  gone: boolean; // 404/410: the subscription is dead and is dropped
}

/**
 * Push services take at most 4096 bytes of body, and one aes128gcm record of rs 4096 holds at
 * most 4096 - 86 (header) - 17 (delimiter + tag) bytes of plaintext. Questions, default labels
 * and task titles come from the model and can be long (Chinese is 3 bytes a character): trim
 * the visible text so the push still goes out, instead of a 413 nobody sees.
 */
export const MAX_PUSH_PLAINTEXT = 3993;
export function fitMessage(msg: PushMessage, max = MAX_PUSH_PLAINTEXT): Bytes {
  msg = redactDeep(msg); // keys never render, a lock screen least of all (D152)
  const enc = (m: PushMessage) => te.encode(JSON.stringify(m));
  let m = msg;
  let bytes = enc(m);
  const cut = (s: string, n: number) => ([...s].length > n ? [...s].slice(0, Math.max(0, n - 1)).join("") + "…" : s);
  for (let n = 600; bytes.length > max && n >= 20; n = Math.floor(n * 0.7)) {
    m = { ...msg, title: cut(msg.title, Math.min(n, 120)), body: cut(msg.body, n), ...(msg.actions ? { actions: msg.actions.map((a) => ({ ...a, title: cut(a.title, Math.min(n, 40)) })) } : {}) };
    bytes = enc(m);
  }
  return bytes;
}

export async function sendPush(sub: PushSub, msg: PushMessage, v: Vapid, fetcher: Fetcher = fetch as Fetcher, urgency = "high", apns?: ApnsSender): Promise<SendResult> {
  if (sub.endpoint.startsWith(APNS_PREFIX)) return apns ? apns.send(sub, msg) : { endpoint: sub.endpoint, status: 0, gone: false };
  // Subscriptions saved before the allowlist (isPushEndpoint) are dropped, never posted to.
  if (!isPushEndpoint(sub.endpoint)) return { endpoint: sub.endpoint, status: 0, gone: true };
  let body: Bytes;
  try {
    body = await encryptPayload(fitMessage(msg), sub.keys);
  } catch {
    return { endpoint: sub.endpoint, status: 0, gone: true }; // keys we can't use: drop it
  }
  try {
    const res = await fetcher(sub.endpoint, {
      method: "POST",
      headers: {
        authorization: await vapidAuth(sub.endpoint, v),
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(12 * 3600),
        urgency,
        topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 32),
      },
      body,
    });
    return { endpoint: sub.endpoint, status: res.status, gone: res.status === 404 || res.status === 410 };
  } catch (err) {
    console.warn(`[push] send failed: ${(err as Error).message}`);
    return { endpoint: sub.endpoint, status: 0, gone: false };
  }
}

// ---------- the pusher: which Log events earn a push, and when ----------

export const PUSH_HOLD_MS = 30_000;
export const PUSH_COALESCE_MS = 15 * 60_000;
/** D872: with "also when done" on, finished tasks go as one push at most this often. */
export const DONE_BATCH_MS = 60 * 60_000;

interface Item {
  key: string; // d:<decisionId> | t:<taskId>
  seq: number;
  at: number; // when it was asked (the hold counts from here)
  kind: "decision" | "done";
  decision?: Bodies["decision"];
  done?: { taskId: string; title: string; summary?: string; failed?: boolean };
  /** D309: whose it is, said only on a home with more than one partner. */
  who?: string;
  /** D497: a question in, or a task of, another partner's conversation: its tap shows that partner first. */
  pid?: string;
  /** #407: the conversation stream it is seen in (that conversation's own read_receipt decides). */
  conv: string;
}

/** D497: the partner whose own conversation a question is in, when it is another than the default's. */
const otherPartner = (e: LogEvent): string | undefined => (isOtherChannel(e.stream) ? partnerOfStream(e.stream) : undefined);

export interface Pusher {
  /** What would go out now (for tests and /api/push/test). */
  pending(): string[];
  /** Resolves once every send the policy has started is done (tests advance a fake clock, then wait on this). */
  idle(): Promise<void>;
  /** Sends a message to every subscription now (bypasses the policy). */
  sendNow(msg: (sub: PushSub) => PushMessage, only?: (s: PushSub) => boolean, why?: "now" | "passive"): Promise<SendResult[]>;
  stop(): void;
}

export function createPusher(opts: {
  log: LogStore;
  store: PushStore;
  personaName: () => string;
  /** D309: the partner an event is for, by name, only when the home has more than one. */
  partnerOf?: (e: LogEvent) => string | undefined;
  taskTitle: (taskId: string) => string | undefined;
  lastSummary?: (taskId: string) => string | undefined;
  clock?: Clock;
  holdMs?: number;
  coalesceMs?: number;
  /** D872: at most one push of finished tasks this often (default an hour). */
  doneBatchMs?: number;
  fetcher?: Fetcher;
  /** Sends to the iPhone app's subscriptions (apns.ts). */
  apns?: ApnsSender;
  enabled?: boolean;
  /** A subscription whose device was disconnected gets nothing more (and is dropped). */
  alive?: (s: PushSub) => boolean;
  /** D277: the chat app the person last wrote from carries Ducter's own items now (its bridge is
   * on), so the push stays quiet for them: each thing reaches the person once. */
  channelUp?: (via: string) => boolean;
  /** D382: a question by its id (one back from Ask me later is pushed again). */
  decisionOf?: (id: string) => Bodies["decision"] | undefined;
  /** D1292: where a question stands now (decisions.ts): one put down, put off or over is told to nobody. */
  stands?: (id: string) => import("./decisions.ts").AskStands;
  /** D276: a chat app already carried this item (d:<decisionId>): it is not pushed too. */
  claimed?: (key: string) => boolean;
  /** #407: the conversation an event that is in none (a task's) is seen in: its owner partner's. */
  conversationOf?: (e: LogEvent) => string | undefined;
  /** D1031 (#736): a round of an Auto (a routine's run or a helper's item), not work handed over. */
  roundOf?: (taskId: string) => boolean;
}): Pusher {
  const clock = opts.clock ?? realClock;
  const hold = opts.holdMs ?? PUSH_HOLD_MS;
  const coalesce = opts.coalesceMs ?? PUSH_COALESCE_MS;
  const doneEvery = opts.doneBatchMs ?? DONE_BATCH_MS;
  const enabled = opts.enabled ?? true;
  const items = new Map<string, Item>();
  // D382: the questions asked, so one back from Ask me later can be pushed again.
  const asked = new Map<string, Bodies["decision"]>();
  const pushed = new Set<string>(); // one push per item, ever
  // #407: how far the person has read, per conversation stream. Seqs are global, so one position for
  // every conversation let reading partner A mark partner B's unseen question seen.
  const reads = createReadPositions();
  let lastVia: string | undefined; // D277: where the person's last words came from (absent: an app)
  let lastPushAt = -Infinity;
  // D872: when finished tasks last went out, read back from the Log's push_sent so a
  // restart doesn't let the next one through early.
  let lastDoneAt = (() => {
    const last = opts.log.read({ stream: "partner", kinds: ["push_sent"], limit: 50 }).filter((e) => (e.body as Bodies["push_sent"]).why === "done").at(-1);
    const at = last ? Date.parse(last.ts) : NaN;
    return Number.isNaN(at) ? -Infinity : at;
  })();
  let heldByQuiet = false;
  let timer: unknown;
  let timerAt = Infinity; // when the pending tick fires
  // Ticks run one at a time: a tick that fires while a send is still in
  // flight waits for it, so an item is never delivered twice.
  let running: Promise<void> = Promise.resolve();

  const seen = (it: Item) => reads.seen(it.conv, it.seq);
  /** D59: when a question's default would go by itself (Infinity: it waits for the person). */
  const defaultGoesAt = (it: Item): number => {
    const d = it.kind === "decision" ? it.decision : undefined;
    // D984: one the home holds at the door never goes by itself: it waits for the person.
    const at = d?.defaultOption === "go" && d.defaultAt && settlesByDefault(d) ? Date.parse(d.defaultAt) : NaN;
    return Number.isNaN(at) ? Infinity : at;
  };
  /** #407: the conversation an event is seen in: its own stream when it is one, else its owner's (the default's when unknown). */
  const convOf = (e: LogEvent): string => conversationOf(e.stream, opts.conversationOf?.(e));

  const schedule = (ms: number) => {
    if (timer) clock.clearTimeout(timer);
    timerAt = clock.now() + Math.max(0, ms);
    timer = clock.setTimeout(() => {
      timer = undefined;
      timerAt = Infinity;
      running = running.then(tick).catch((err) => console.warn(`[push] tick failed: ${(err as Error).message}`));
    }, Math.max(0, ms));
  };

  const liveSubs = () =>
    opts.store.subs().filter((s) => {
      if (!opts.alive || opts.alive(s)) return true;
      for (const g of opts.store.forget(s.deviceId)) void opts.apns?.revoke?.(g);
      return false;
    });

  /** D871: what went out, in the Log (counts only), so the attention budget is read, not replayed. */
  const sent = (why: Bodies["push_sent"]["why"], count: number, via: "push" | "chat", extra: { offers?: number; devices?: number } = {}) =>
    opts.log.append({ stream: "partner", origin: "system", kind: "push_sent", body: { why, count, via, ...(extra.offers ? { offers: extra.offers } : {}), ...(extra.devices !== undefined ? { devices: extra.devices } : {}) } });
  const whyOf = (list: Item[], morning: boolean, urgent: boolean): Bodies["push_sent"]["why"] => (urgent ? "call" : morning ? "morning" : list.every((it) => it.kind === "done") ? "done" : "ask");
  const offersIn = (list: Item[]) => list.filter((it) => it.decision?.offer).length;
  /** A finished task that ended well: these wait for the hour's one push (a failure goes with the asks). */
  const batched = (it: Item) => it.kind === "done" && !it.done?.failed;
  // D1031 (#736): the partner's line about a round, said in its conversation after the round ended.
  const saidAbout = (it: Item): string | undefined => {
    const taskId = it.done?.taskId;
    if (!taskId || !it.conv) return undefined;
    for (const e of opts.log.read({ stream: it.conv, kinds: ["ai_msg"], fromSeq: it.seq, limit: 200 })) {
      const b = e.body as Bodies["ai_msg"];
      if (b.aboutTask === taskId && b.text?.trim()) return b.text;
    }
    return undefined;
  };
  const isRound = (it: Item) => !!(it.done && opts.roundOf?.(it.done.taskId));
  const withSaid = (it: Item) => {
    if (!it.done || !isRound(it)) return it.done!;
    const said = saidAbout(it);
    return { ...it.done, round: true, ...(said ? { said } : {}) };
  };
  // A batch that is all one partner's rounds opens that partner's conversation; a mixed one, Tasks.
  const roundsOf = (list: Item[]): { rounds?: { pid?: string } } => {
    if (!list.every(isRound)) return {};
    const pids = new Set(list.map((it) => it.pid ?? ""));
    if (pids.size !== 1) return {};
    const pid = list[0]!.pid;
    return { rounds: pid ? { pid } : {} };
  };
  const deliver = async (list: Item[], morning = false, urgent = false) => {
    if (opts.store.settings().off) return; // the user switched notifications off (D71)
    if (!urgent && lastVia && opts.channelUp?.(lastVia)) {
      for (const it of list) pushed.add(it.key); // D277: the chat app carried it
      if (list.length && list.every(batched)) lastDoneAt = clock.now();
      if (list.length) sent(whyOf(list, morning, urgent), list.length, "chat", { offers: offersIn(list) });
      return;
    }
    const subs = liveSubs();
    if (!subs.length || !list.length) return;
    const v = await opts.store.vapid();
    // D309: a coalesced push names the partner when every item in it is that partner's.
    const whos = new Set(list.map((it) => it.who));
    const persona = (whos.size === 1 ? list[0]!.who : undefined) ?? opts.personaName();
    for (const it of list) pushed.add(it.key);
    lastPushAt = clock.now();
    if (list.every(batched)) lastDoneAt = lastPushAt;
    const results = await Promise.all(
      subs.map((s) => {
        let msg: PushMessage;
        if (list.length > 1 && list.every(batched)) msg = doneBatchMessage(list.map((it) => it.done!.title), { persona, locale: s.locale, ...roundsOf(list) });
        else if (list.length > 1 || morning) msg = coalescedMessage(list.length, { persona, locale: s.locale, morning });
        else if (list[0]!.kind === "decision") {
          const d = list[0]!.decision!;
          msg = decisionMessage(d, { persona, task: d.taskId ? opts.taskTitle(d.taskId) : undefined, locale: s.locale, platform: s.platform, now: clock.now(), ...(list[0]!.who ? { who: list[0]!.who } : {}), ...(list[0]!.pid ? { pid: list[0]!.pid } : {}) });
        } else msg = doneMessage(withSaid(list[0]!), { persona, locale: s.locale, ...(list[0]!.who ? { who: list[0]!.who } : {}), ...(list[0]!.pid ? { pid: list[0]!.pid } : {}) });
        return sendPush(s, msg, v, opts.fetcher, "high", opts.apns);
      }),
    );
    for (const r of results) if (r.gone) opts.store.unsubscribe(r.endpoint);
    sent(whyOf(list, morning, urgent), list.length, "push", { offers: offersIn(list), devices: results.filter((r) => r.status >= 200 && r.status < 300).length });
  };

  const tick = async () => {
    const now = clock.now();
    const quietNow = (it: Item) => !!it.decision && ["later", "aside", "over"].includes(opts.stands?.(it.decision.decisionId) ?? "");
    for (const [k, it] of items) if (seen(it) || pushed.has(k) || opts.claimed?.(k) || quietNow(it)) items.delete(k);
    const open = [...items.values()];
    if (!open.length) return;
    const ready = open.filter((it) => now - it.at >= hold);
    const next = open.map((it) => it.at + hold).filter((t) => t > now);
    const quiet = opts.store.settings().quiet;
    if (inQuiet(now, quiet)) {
      // Nothing breaks through (D52 Q12). Done pushes are dropped; decisions wait for the end.
      for (const it of ready) if (it.kind === "done") items.delete(it.key), pushed.add(it.key);
      heldByQuiet = ready.some((it) => it.kind === "decision") || heldByQuiet;
      return schedule(quietEndsAt(now, quiet) - now + 1000);
    }
    if (heldByQuiet) {
      heldByQuiet = false;
      const still = ready.filter((it) => it.kind === "decision");
      if (still.length) {
        await deliver(still, true);
        return next.length ? schedule(Math.min(...next) - now) : undefined;
      }
    }
    // An ask (and a failure) goes after the hold, at most one push per coalescing window.
    const wakes: number[] = [];
    const asks = ready.filter((it) => !batched(it));
    if (asks.length) {
      // D59: coalescing never holds a question past its own default. One whose default would go
      // before the window ends goes now, and the others waiting ride with it in the one push.
      const windowEnds = lastPushAt + coalesce;
      if (now - lastPushAt < coalesce && !asks.some((it) => defaultGoesAt(it) < windowEnds)) wakes.push(windowEnds);
      else await deliver(asks);
    }
    // D872: finished tasks wait for one push an hour; the first after a quiet hour
    // goes after the hold, so a single finish still comes promptly. Every one still unseen then
    // rides in it (a just-finished one too); none goes inside the asks' coalescing window.
    if (ready.some(batched)) {
      const t = clock.now();
      const due = Math.max(lastDoneAt + doneEvery, lastPushAt + coalesce);
      if (t < due) wakes.push(due);
      else await deliver([...items.values()].filter((it) => batched(it) && !pushed.has(it.key) && !seen(it)));
    }
    const t = clock.now();
    for (const it of items.values()) if (!pushed.has(it.key) && it.at + hold > t) wakes.push(it.at + hold);
    const soonest = wakes.filter((w) => w > t);
    if (soonest.length) schedule(Math.min(...soonest) - t);
  };
  const add = (it: Omit<Item, "at">) => {
    if (!enabled || pushed.has(it.key) || items.has(it.key)) return;
    items.set(it.key, { ...it, at: clock.now() });
    // A tick already due later (the done batch's hour) must not hold a new item past its hold.
    if (!timer || timerAt > clock.now() + hold) schedule(hold);
  };

  const off = opts.log.subscribe((e: LogEvent) => {
    switch (e.kind) {
      case "decision": {
        const d = e.body as Bodies["decision"];
        asked.set(d.decisionId, d);
        // D165: a find's next step rides in its note, which is the one notification.
        if (d.findId) return;
        if (d.handset?.said) return; // D1189: their own words lent it: nothing to answer
        // D453, D871: an offer never needs the person, so it is never pushed; a
        // time-sensitive to-do offer (a review request, a mention, due by tomorrow: D781) still is.
        if (d.offer && !d.src?.urgent) return;
        // D189 (5): a question from a live call goes out at once, also in quiet hours and inside
        // the coalescing window: the owner approved a live call, and someone is on the line.
        if (d.call?.kind === "question") {
          const key = `d:${d.decisionId}`;
          if (!enabled || pushed.has(key)) return;
          const who = opts.partnerOf?.(e);
          const pid = otherPartner(e);
          const it: Item = { key, seq: e.seq, conv: convOf(e), at: clock.now(), kind: "decision", decision: d, ...(who ? { who } : {}), ...(who && pid ? { pid } : {}) };
          running = running.then(() => deliver([it], false, true)).catch((err) => console.warn(`[push] call question: ${(err as Error).message}`));
          return;
        }
        const who = opts.partnerOf?.(e);
        const pid = otherPartner(e);
        add({ key: `d:${d.decisionId}`, seq: e.seq, conv: convOf(e), kind: "decision", decision: d, ...(who ? { who } : {}), ...(who && pid ? { pid } : {}) });
        return;
      }
      case "user_msg":
        // D516: any partner's conversation may be carried by a chat app; words passed on are no place.
        if (partnerOfStream(e.stream) !== undefined && !(e.body as Bodies["user_msg"]).passed) {
          const v = (e.body as Bodies["user_msg"]).via;
          lastVia = v === "share" ? undefined : v; // D537: a share is the phone's app
        }
        return;
      case "decision_resolved": {
        const r = e.body as Bodies["decision_resolved"];
        for (const k of items.keys()) if (k === `d:${r.decisionId}` || k.startsWith(`d:${r.decisionId}:`)) items.delete(k);
        return;
      }
      case "decision_later": {
        // D382: put off: nothing about it goes out until it is back.
        const id = (e.body as Bodies["decision_later"]).decisionId;
        for (const k of items.keys()) if (k === `d:${id}` || k.startsWith(`d:${id}:`)) items.delete(k);
        return;
      }
      case "decision_back": {
        // Its countdown waits until it is seen, so the notice names no time.
        const untimed = ({ defaultAt: _, ...rest }: Bodies["decision"]) => rest;
        // D382: back at its time: one notice, by the usual rules (unseen after the hold; quiet hours
        // hold it to their end, where it joins the morning's one). Brought back by the person: no push.
        const b = e.body as Bodies["decision_back"];
        if (b.by !== "time") return;
        const d = asked.get(b.decisionId) ?? opts.decisionOf?.(b.decisionId);
        if (!d || d.findId) return;
        const who = opts.partnerOf?.(e);
        const pid = otherPartner(e);
        add({ key: `d:${b.decisionId}:${e.seq}`, seq: e.seq, conv: convOf(e), kind: "decision", decision: untimed(d), ...(who ? { who } : {}), ...(who && pid ? { pid } : {}) });
        return;
      }
      case "read_receipt":
        reads.note(e);
        for (const [k, it] of items) if (seen(it)) items.delete(k);
        return;
      case "task_state": {
        const s = e.body as Bodies["task_state"];
        // D372: back at work before its notice went out (an errand Ducter retried on the smartest):
        // nothing ended, so nothing is said.
        if (s.attention === "working" || s.attention === "queued") {
          if (!pushed.has(`t:${s.taskId}`)) items.delete(`t:${s.taskId}`);
          return;
        }
        if ((s.attention !== "done" && s.attention !== "failed") || !opts.store.settings().done) return;
        // D-ISSUE177: it ended when its attention became done or failed; the tidy sweep's archive
        // (and every other residency-only move) leaves that attention where it was, so it says
        // nothing. The previous state comes from the Log, the task card's durable source, so a
        // restart between the end and the archive doesn't make the old end look new.
        const before = opts.log.read({ stream: e.stream, kinds: ["task_state"], beforeSeq: e.seq, limit: 1 }).at(-1);
        if (before && (before.body as Bodies["task_state"]).attention === s.attention) return;
        const who = opts.partnerOf?.(e);
        // D497: a task's owner is the partner whose conversation it is seen in; another than the
        // default's names it in the link, so the tap shows that partner, not the one last shown.
        const conv = convOf(e);
        const pid = isOtherChannel(conv) ? partnerOfStream(conv) : undefined;
        add({
          ...(who ? { who } : {}),
          ...(who && pid ? { pid } : {}),
          key: `t:${s.taskId}`,
          seq: e.seq,
          conv,
          kind: "done",
          done: { taskId: s.taskId, title: opts.taskTitle(s.taskId) ?? s.taskId, summary: opts.lastSummary?.(s.taskId), failed: s.attention === "failed" },
        });
        return;
      }
    }
  });

  return {
    pending: () => [...items.keys()].filter((k) => !pushed.has(k)),
    async idle() {
      // Until the chain stops growing: a tick queued while we wait is waited for too.
      for (let last: Promise<void> | undefined; last !== running; ) await (last = running);
    },
    async sendNow(make, only, why) {
      const v = await opts.store.vapid();
      const subs = liveSubs().filter((s) => !only || only(s));
      const results = await Promise.all(subs.map((s) => { const m = make(s); return sendPush(s, m, v, opts.fetcher, m.level === "passive" ? "low" : "high", opts.apns); }));
      for (const r of results) if (r.gone) opts.store.unsubscribe(r.endpoint);
      if (why && subs.length) sent(why, 1, "push", { devices: results.filter((r) => r.status >= 200 && r.status < 300).length });
      return results;
    },
    stop() {
      off();
      if (timer) clock.clearTimeout(timer);
    },
  };
}
