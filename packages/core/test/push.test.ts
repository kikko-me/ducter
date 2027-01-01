import { afterEach, describe, expect, test } from "bun:test";
import type { Bodies } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import {
  b64u,
  coalescedMessage,
  createPusher,
  decisionMessage,
  doneBatchMessage,
  doneMessage,
  defaultLine,
  encryptPayload,
  fitMessage,
  MAX_SUBS,
  MAX_SUBS_PER_DEVICE,
  sendPush,
  inQuiet,
  isPushEndpoint,
  newVapid,
  openPushStore,
  quietEndsAt,
  vapidAuth,
  type PushSub,
} from "../src/push.ts";
import { tempDir } from "./helpers.ts";

const stops: (() => void)[] = [];
afterEach(() => stops.splice(0).forEach((f) => f()));

// ---------- the receiving side of RFC 8291, to check what we send decrypts ----------

async function receiver() {
  const kp = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { kp, keys: { p256dh: b64u.enc(pub), auth: b64u.enc(auth) }, pub, auth };
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) {
  const k = await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource }, k, n * 8));
}

async function decrypt(body: Uint8Array, r: Awaited<ReturnType<typeof receiver>>): Promise<string> {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset + 16, 4).getUint32(0);
  const idlen = body[20]!;
  const asPub = body.slice(21, 21 + idlen);
  const sealed = body.slice(21 + idlen);
  expect(rs).toBe(4096);
  const asKey = await crypto.subtle.importKey("raw", asPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, r.kp.privateKey, 256));
  const te = new TextEncoder();
  const info = new Uint8Array([...te.encode("WebPush: info\0"), ...r.pub, ...asPub]);
  const ikm = await hkdf(r.auth, shared, info, 32);
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, sealed));
  expect(plain.at(-1)).toBe(2); // the last-record delimiter
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe("push endpoints", () => {
  test("only the browsers' push services", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/QGx",
      "https://wns2-db5p.notify.windows.com/w/?token=abc",
    ])
      expect(isPushEndpoint(ok)).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/x",
      "https://fcm.googleapis.com.evil.example/x",
      "https://evilpush.apple.com/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "not a url",
    ])
      expect(isPushEndpoint(bad)).toBe(false);
  });
  test("a stored subscription to anywhere else is dropped, never posted to", async () => {
    let posted = false;
    const r = await sendPush({ endpoint: "https://10.0.0.5/x", keys: { p256dh: "x", auth: "y" }, deviceId: "d", locale: "en", platform: "web", createdAt: "" }, coalescedMessage(1, { persona: "D", locale: "en" }), await newVapid(), async () => ((posted = true), new Response(null, { status: 201 })));
    expect(r).toMatchObject({ gone: true, status: 0 });
    expect(posted).toBe(false);
  });
});

describe("web push wire format", () => {
  test("payloads decrypt on the receiving side (RFC 8291, aes128gcm)", async () => {
    const r = await receiver();
    const body = await encryptPayload(new TextEncoder().encode('{"title":"Ducter · 修测试","body":"要 rebase 吗？"}'), r.keys);
    expect(JSON.parse(await decrypt(body, r))).toEqual({ title: "Ducter · 修测试", body: "要 rebase 吗？" });
  });

  test("VAPID: an ES256 JWT for the push service's origin, signed by the key it names", async () => {
    const v = await newVapid();
    const h = await vapidAuth("https://fcm.googleapis.com/fcm/send/abc", v, Date.parse("2026-11-09T00:00:00Z"));
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h)!;
    expect(m).toBeTruthy();
    expect(m[4]).toBe(v.publicKey);
    const claims = JSON.parse(Buffer.from(m[2]!, "base64url").toString());
    expect(claims.aud).toBe("https://fcm.googleapis.com");
    expect(claims.exp).toBe(Date.parse("2026-11-09T00:00:00Z") / 1000 + 12 * 3600);
    expect(claims.sub).toMatch(/^(https:|mailto:)/);
    const pub = await crypto.subtle.importKey("raw", b64u.dec(v.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, b64u.dec(m[3]!), new TextEncoder().encode(`${m[1]}.${m[2]}`));
    expect(ok).toBe(true);
  });

  test("keys are made once and kept 0600 in the data dir", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    const a = await openPushStore(t.dir).vapid();
    const b = await openPushStore(t.dir).vapid();
    expect(b.publicKey).toBe(a.publicKey);
    const { statSync } = await import("node:fs");
    expect(statSync(`${t.dir}/push.json`).mode & 0o777).toBe(0o600);
  });

  test("a long question still fits one push (≤ 4096 bytes) and decrypts", async () => {
    const r = await receiver();
    const v = await newVapid();
    const d: Bodies["decision"] = { decisionId: "d_long", taskId: "t1", question: "要不要把这个分支变基到主干上？".repeat(200), goLabel: "变基".repeat(100), defaultOption: "go", reversible: false };
    const msg = decisionMessage(d, { persona: "Ducter", task: "修测试".repeat(100), locale: "zh", platform: "android", now: 0 });
    expect(new TextEncoder().encode(JSON.stringify(msg)).length).toBeGreaterThan(4096); // what used to be sent
    let sent: Uint8Array | undefined;
    const res = await sendPush({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: r.keys, deviceId: "local", locale: "zh", platform: "android", createdAt: "" }, msg, v, async (_u, init) => {
      sent = init.body as Uint8Array;
      return new Response(null, { status: 201 });
    });
    expect(res.status).toBe(201);
    expect(sent!.length).toBeLessThanOrEqual(4096);
    const got = JSON.parse(await decrypt(sent!, r));
    expect(got.decisionId).toBe("d_long");
    expect(got.body.startsWith("要不要把这个分支")).toBe(true);
    expect(got.actions.map((a: { action: string }) => a.action)).toEqual(["hold"]); // D1292: what its Go does is too long to read there
    // A short one goes out exactly as written.
    expect(JSON.parse(new TextDecoder().decode(fitMessage(coalescedMessage(2, { persona: "Ducter", locale: "en" }))))).toEqual(coalescedMessage(2, { persona: "Ducter", locale: "en" }));
  });

  test("subscriptions are bounded per device and in total; push.json is replaced atomically", () => {
    const t = tempDir();
    stops.push(t.cleanup);
    const s = openPushStore(t.dir);
    const sub = (i: number, deviceId = "dev1"): PushSub => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${deviceId}/${i}`, keys: { p256dh: "x", auth: "y" }, deviceId, locale: "en", platform: "web", createdAt: "" });
    for (let i = 0; i < 100; i++) s.subscribe(sub(i));
    expect(s.subs().map((x) => x.endpoint)).toEqual([95, 96, 97, 98, 99].map((i) => `https://fcm.googleapis.com/fcm/send/dev1/${i}`));
    for (let i = 0; i < 100; i++) s.subscribe(sub(0, `d${i}`));
    expect(s.subs().length).toBe(MAX_SUBS);
    expect(openPushStore(t.dir).subs().length).toBe(MAX_SUBS);
    const { existsSync } = require("node:fs") as typeof import("node:fs");
    expect(existsSync(`${t.dir}/push.json.tmp`)).toBe(false);
    expect(MAX_SUBS_PER_DEVICE).toBe(5);
  });
});

describe("push copy", () => {
  const d: Bodies["decision"] = { decisionId: "d1", taskId: "t1", question: "要 rebase 吗？", goLabel: "rebase", defaultOption: "go", reversible: true, defaultAt: "2026-11-09T00:30:00Z" };
  const now = Date.parse("2026-11-09T00:00:00Z");

  test("quotes the question and the card's default line exactly", () => {
    expect(defaultLine(d, "zh", now)).toBe("30 分钟后你没回，我就按「rebase」办，之后还能改回来。");
    expect(defaultLine(d, "en", now)).toBe("If you don't answer, in 30 min I'll go with “rebase”. It can be undone.");
    expect(defaultLine({ ...d, reversible: false }, "zh", now)).toBe("你说好，我再做。");
    // D984: an older home's outward Go no look read, or one with findings open, never counts down.
    const pr = { ...d, question: "现在把分支推上去并开 PR 吗？", goLabel: "推上去并开 PR" };
    expect(defaultLine(pr, "zh", now)).toBe(defaultLine({ ...d, defaultOption: "hold" }, "zh", now));
    expect(defaultLine({ ...d, look: { by: "codex", left: ["还漏了一处"] } }, "en", now)).toBe(defaultLine({ ...d, defaultOption: "hold" }, "en", now));
    // D1254: nor one a look read and found clean.
    expect(defaultLine({ ...pr, look: { by: "codex", left: [] } }, "zh", now)).toBe(defaultLine({ ...d, defaultOption: "hold" }, "zh", now));
    const m = decisionMessage(d, { persona: "Ducter", task: "修 fix-ci", locale: "zh", platform: "android", now });
    expect(m.title).toBe("修 fix-ci");
    // D493: the default quotes the Go button as the push shows it (iOS shows none: the option itself).
    expect(m.body).toBe("要 rebase 吗？ 30 分钟后你没回，我就按「好，rebase」办，之后还能改回来。");
    expect(decisionMessage(d, { persona: "Ducter", locale: "zh", platform: "ios", now }).body).toBe("要 rebase 吗？ 30 分钟后你没回，我就按「rebase」办，之后还能改回来。");
    expect(defaultLine({ ...d, goLabel: "" }, "zh", now)).toBe("30 分钟后你没回，我就接着做，之后还能改回来。");
    expect(m.url).toBe("app#d=d1");
  });

  test("D1164: under the task's own title, a task that kept stopping isn't named again", () => {
    const s: Bodies["decision"] = { ...d, question: "「盯着发版」连着停了 3 次，没说做完没有。换 Codex 接着做吗？\n\n它最后说的是：「CI 还在跑。」", goLabel: "换 Codex 接着做", defaultOption: "hold", defaultAt: undefined, stalled: { n: 3, what: "连着停了 3 次，没说做完没有", ask: "连着停了 3 次，没说做完没有。换 Codex 接着做吗？", said: "它最后说的是：「CI 还在跑。」" } };
    expect(decisionMessage(s, { persona: "Ducter", task: "盯着发版", locale: "zh", platform: "android", now }).body).toStartWith("连着停了 3 次，没说做完没有。换 Codex 接着做吗？ ");
    expect(decisionMessage(s, { persona: "Ducter", locale: "zh", platform: "android", now }).body).toStartWith("「盯着发版」连着停了 3 次");
  });

  test("iOS gets tap-to-open only (D52 Q11); Android gets Go / Hold", () => {
    expect(decisionMessage(d, { persona: "D", locale: "zh", platform: "ios", now }).actions).toBeUndefined();
    expect(decisionMessage(d, { persona: "D", locale: "zh", platform: "android", now }).actions).toEqual([
      { action: "go", title: "好，rebase" },
      { action: "hold", title: "先等等" },
    ]);
    expect(coalescedMessage(3, { persona: "D", locale: "en", morning: true }).body).toBe("Morning. 3 need you.");
  });

  test("D1292: a notification's Go only where what it does reads whole there; else the tap opens the question", () => {
    const acts = (more: Partial<Bodies["decision"]>) => decisionMessage({ ...d, ...more }, { persona: "D", locale: "zh", platform: "android", now }).actions!.map((a) => a.action);
    expect(acts({ goLabel: "先把 214 封确认信寄完，再在今晚 11 点把新报名页切上线" })).toEqual(["hold"]);
    expect(acts({ goLabel: "好", question: "现在上线吗？" })).toEqual(["go", "hold"]);
    expect(acts({ goLabel: "好", question: "字".repeat(200) })).toEqual(["hold"]);
  });

  test("D170: another agent's question says who asks, waits on silence, and has no Hold button", () => {
    const q: Bodies["decision"] = { decisionId: "d2", question: "现在推，还是等 macOS？", goLabel: "等 macOS 跑完", defaultOption: "hold", reversible: false, asker: { messageId: "m", agent: "terminal-claude", mine: true } };
    const m = decisionMessage(q, { persona: "小鸭", locale: "zh", platform: "android", now });
    expect(m.title).toBe("terminal-claude 问你");
    // D273: by what it is and where it works.
    expect(decisionMessage({ ...q, asker: { ...q.asker!, where: "~/dev/ducter" } }, { persona: "D", locale: "en", platform: "ios", now }).title).toBe("terminal-claude (~/dev/ducter) asks you");
    expect(m.body).toBe("现在推，还是等 macOS？ 没回就让它先等着。");
    expect(m.actions).toBeUndefined();
  });
});

describe("quiet hours", () => {
  const q = { start: "23:00", end: "08:00", tz: "Asia/Shanghai" };
  test("across midnight, in the phone's zone", () => {
    expect(inQuiet(Date.parse("2026-11-09T15:30:00Z"), q)).toBe(true); // 23:30 Shanghai
    expect(inQuiet(Date.parse("2026-11-09T23:59:00Z"), q)).toBe(true); // 07:59
    expect(inQuiet(Date.parse("2026-11-10T00:00:00Z"), q)).toBe(false); // 08:00
    expect(inQuiet(Date.parse("2026-11-09T14:59:00Z"), q)).toBe(false); // 22:59
    expect(inQuiet(Date.now(), null)).toBe(false);
  });
  test("end time", () => {
    expect(new Date(quietEndsAt(Date.parse("2026-11-09T15:30:00Z"), q)).toISOString()).toBe("2026-11-10T00:00:00.000Z");
  });
});

describe("the pusher", () => {
  async function setup(o: { start?: string; channelUp?: (via: string) => boolean; conversationOf?: (e: import("@ducter/protocol").LogEvent) => string | undefined; partnerOf?: (e: import("@ducter/protocol").LogEvent) => string | undefined; roundOf?: (taskId: string) => boolean; stands?: (id: string) => import("../src/decisions.ts").AskStands } = {}) {
    const t = tempDir();
    const clock = new FakeClock(Date.parse(o.start ?? "2026-11-09T04:00:00Z")); // 12:00 Shanghai
    const log = openLog({ path: `${t.dir}/d.db`, persona: "default", clock });
    const store = openPushStore(t.dir, { tz: "Asia/Shanghai" }); // the default quiet hours (D59) in Shanghai
    const r = await receiver();
    const sub: PushSub = { endpoint: "https://fcm.googleapis.com/fcm/send/1", keys: r.keys, deviceId: "phone", locale: "zh", platform: "ios", createdAt: "" };
    const sent: { url: string; body: Uint8Array }[] = [];
    const make = () =>
      createPusher({
        log,
        store,
        clock,
        personaName: () => "Ducter",
        taskTitle: () => "修 fix-ci",
        holdMs: 30_000,
        coalesceMs: 15 * 60_000,
        fetcher: async (url, init) => (sent.push({ url, body: init.body as Uint8Array }), new Response(null, { status: 201 })),
        ...(o.channelUp ? { channelUp: o.channelUp } : {}),
        ...(o.conversationOf ? { conversationOf: o.conversationOf } : {}),
        ...(o.partnerOf ? { partnerOf: o.partnerOf } : {}),
        ...(o.roundOf ? { roundOf: o.roundOf } : {}),
        ...(o.stands ? { stands: o.stands } : {}),
      });
    const pusher = make();
    const restart = () => {
      const next = make();
      stops.push(() => next.stop());
      return next;
    };
    stops.push(() => pusher.stop(), () => log.close(), t.cleanup);
    return { log, store, sub, sent, pusher, restart, clock, r };
  }
  const decision = (log: Awaited<ReturnType<typeof setup>>["log"], id: string) =>
    log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: id, taskId: "t1", question: "要 rebase 吗？", goLabel: "rebase", defaultOption: "go", reversible: true } });

  test("D277: while the person last wrote from iMessage and its bridge is on, the push stays quiet", async () => {
    let up = true;
    const s = await setup({ channelUp: (via) => via === "imessage" && up });
    s.store.subscribe(s.sub);
    s.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "看下 CI", via: "imessage" } });
    decision(s.log, "d1");
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(0); // iMessage carried it
    up = false; // the bridge went off: the phone gets the next one
    decision(s.log, "d2");
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    up = true;
    s.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "在 app 里说的" } });
    decision(s.log, "d3");
    s.clock.advance(16 * 60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(2); // the last words came from an app: push as before
  });

  test("D1292: a question put down with its task, or put off, before its push goes is told to nobody", async () => {
    let now: import("../src/decisions.ts").AskStands = "aside";
    const s = await setup({ stands: () => now });
    s.store.subscribe(s.sub);
    for (const [id, to] of [["d1", "aside"], ["d2", "later"], ["d3", "over"]] as const) {
      now = to;
      decision(s.log, id);
      s.clock.advance(31_000);
      await s.pusher.idle();
    }
    expect(s.sent.length).toBe(0);
    now = "asks";
    decision(s.log, "d4");
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
  });

  test("a decision nobody read within the hold earns one push; a read or an answer cancels it", async () => {
    const s = await setup();
    const r = s.r;
    s.store.subscribe(s.sub);
    decision(s.log, "d1");
    s.clock.advance(29_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(0);
    s.clock.advance(2_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    const msg = JSON.parse(await decrypt(s.sent[0]!.body, r));
    expect(msg).toMatchObject({ title: "修 fix-ci", url: "app#d=d1" });
    expect(msg.actions).toBeUndefined(); // the phone is an iPhone

    const seen = decision(s.log, "d2");
    s.log.append({ stream: "channel", origin: "user", kind: "read_receipt", body: { upToSeq: seen.seq } });
    decision(s.log, "d3");
    s.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d3", option: "go", by: "user" } });
    s.clock.advance(60 * 60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
  });

  test("D59: coalescing never holds a question past its own default; one that waits for the person still waits", async () => {
    const s = await setup();
    s.store.subscribe(s.sub);
    decision(s.log, "d1");
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    // Inside the 15-minute window: a question with no default of its own waits for the window.
    decision(s.log, "d2");
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    // One whose default goes in 5 minutes goes now, and d2 rides with it (a Go that stays at home:
    // an outward one no look read never goes by itself, D984).
    const at = new Date(s.clock.now() + 5 * 60_000).toISOString();
    s.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d3", taskId: "t1", question: "要再跑一轮测试吗？", goLabel: "再跑一轮", defaultOption: "go", defaultAt: at, reversible: true } });
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(2);
    expect(JSON.parse(await decrypt(s.sent[1]!.body, s.r)).body).toContain("2");
    // A default past the window's end changes nothing: it waits like any other.
    const later = new Date(s.clock.now() + 60 * 60_000).toISOString();
    s.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: "d4", taskId: "t1", question: "要发布吗？", goLabel: "发布", defaultOption: "go", defaultAt: later, reversible: true } });
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(2);
  });

  test("#407: reading one partner's conversation never marks another's unseen question seen", async () => {
    const s = await setup();
    s.store.subscribe(s.sub);
    // Partner b asks in its own conversation; the person reads further in the default's.
    const b = s.log.append({ stream: "channel:b", origin: "system", kind: "decision", body: { decisionId: "db", taskId: "t1", question: "要 rebase 吗？", goLabel: "rebase", defaultOption: "go", reversible: true } });
    const later = s.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "好的" } });
    s.log.append({ stream: "channel", origin: "user", kind: "read_receipt", body: { upToSeq: later.seq } });
    expect(later.seq).toBeGreaterThan(b.seq);
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1); // b's question was never seen: it is pushed
    // A read in b's own conversation is what cancels b's next one.
    const b2 = s.log.append({ stream: "channel:b", origin: "system", kind: "decision", body: { decisionId: "db2", taskId: "t1", question: "要合并吗？", goLabel: "合并", defaultOption: "go", reversible: true } });
    s.log.append({ stream: "channel:b", origin: "user", kind: "read_receipt", body: { upToSeq: b2.seq } });
    s.clock.advance(20 * 60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
  });

  test("#407: a task's done is seen by reading its own partner's conversation, not another's", async () => {
    const s = await setup({ conversationOf: (e) => (e.stream === "task:t1" ? "channel:b" : undefined) });
    s.store.subscribe(s.sub);
    s.store.setSettings({ done: true });
    const done = s.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "done", residency: "warm" } });
    s.log.append({ stream: "channel", origin: "user", kind: "read_receipt", body: { upToSeq: done.seq + 1 } });
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
  });

  test("D1031 (#736): an Auto's round opens the conversation where the partner said it, with its line", async () => {
    const s = await setup({
      conversationOf: (e) => (e.stream === "task:r2" ? "channel:p2" : undefined),
      partnerOf: (e) => (e.stream === "task:r2" ? "小家" : "Ducter"),
      roundOf: (id) => id.startsWith("r"),
    });
    s.store.subscribe(s.sub);
    s.store.setSettings({ done: true });
    s.log.append({ stream: "task:r2", origin: "system", kind: "task_state", body: { taskId: "r2", attention: "done", residency: "warm" } });
    s.log.append({ stream: "channel:p2", origin: "partner", kind: "ai_msg", body: { text: "今天的账单都对上了，有一笔 ¥38 的重复扣款，我记下了。", aboutTask: "r2" } });
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(JSON.parse(await decrypt(s.sent[0]!.body, s.r))).toMatchObject({ body: "今天的账单都对上了，有一笔 ¥38 的重复扣款，我记下了。", url: "app#p=p2/" });
    // A task handed over keeps its own page.
    s.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "done", residency: "warm" } });
    s.clock.advance(61 * 60_000);
    await s.pusher.idle();
    expect(JSON.parse(await decrypt(s.sent[1]!.body, s.r))).toMatchObject({ url: "app#task=t1" });
  });

  test("D1031 (#736): a batch of one partner's rounds opens its conversation; a mixed batch, Tasks", () => {
    expect(doneBatchMessage(["早报", "账单"], { persona: "Ducter", locale: "zh", rounds: {} }).url).toBe("app");
    expect(doneBatchMessage(["早报", "账单"], { persona: "小家", locale: "zh", rounds: { pid: "p2" } }).url).toBe("app#p=p2/");
    expect(doneBatchMessage(["早报", "修 CI"], { persona: "Ducter", locale: "zh" }).url).toBe("app#onhand");
  });

  test("D497: another partner's task, done, links to that partner first; the default's task links as before", async () => {
    const s = await setup({
      conversationOf: (e) => (e.stream === "task:t2" ? "channel:p2" : undefined),
      partnerOf: (e) => (e.stream === "task:t2" ? "小家" : "Ducter"),
    });
    s.store.subscribe(s.sub);
    s.store.setSettings({ done: true });
    s.log.append({ stream: "task:t2", origin: "system", kind: "task_state", body: { taskId: "t2", attention: "done", residency: "warm" } });
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    expect(JSON.parse(await decrypt(s.sent[0]!.body, s.r))).toMatchObject({ title: "小家：修 fix-ci", url: "app#p=p2/task=t2" });
    s.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "done", residency: "warm" } });
    s.clock.advance(61 * 60_000); // D872: the next finished task waits for the hour
    await s.pusher.idle();
    expect(s.sent.length).toBe(2);
    expect(JSON.parse(await decrypt(s.sent[1]!.body, s.r))).toMatchObject({ url: "app#task=t1" });
  });

  test("at most one push per 15 min: the rest go out together", async () => {
    const s = await setup();
    const r = s.r;
    s.store.subscribe(s.sub);
    decision(s.log, "d1");
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    decision(s.log, "d2");
    decision(s.log, "d3");
    s.clock.advance(60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    s.clock.advance(15 * 60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(2);
    expect(JSON.parse(await decrypt(s.sent[1]!.body, r)).body).toBe("2 个待你处理");
  });

  test("D453: an offer card is never pushed; a time-sensitive to-do offer is (D781)", async () => {
    const s = await setup();
    s.store.subscribe(s.sub);
    const offer = (id: string, urgent?: boolean) =>
      s.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: id, question: "这 3 个待办我可以接", goLabel: "接", defaultOption: "hold", reversible: false, offer: true, src: { kind: "offer", ...(urgent ? { urgent: true } : {}) } } as Bodies["decision"] });
    offer("o1");
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(0);
    offer("o2", true);
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
  });

  test("D871: each push that goes out is in the Log as push_sent (why, how many, never words)", async () => {
    const s = await setup({ start: "2026-11-09T15:00:00Z" }); // 23:00 Shanghai
    s.store.setSettings({ quiet: { start: "23:00", end: "08:00", tz: "Asia/Shanghai" }, done: true });
    s.store.subscribe(s.sub);
    const pushes = () => s.log.read({ stream: "partner", kinds: ["push_sent"] }).map((e) => e.body);
    decision(s.log, "d1");
    decision(s.log, "d2");
    s.clock.advance(4 * 3600_000);
    await s.pusher.idle();
    expect(pushes()).toEqual([]);
    s.clock.advance(5 * 3600_000 + 120_000); // past 08:00
    await s.pusher.idle();
    expect(pushes()).toEqual([{ why: "morning", count: 2, via: "push", devices: 1 }]);
    s.clock.advance(20 * 60_000);
    s.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "done", residency: "hot" } });
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(pushes().at(-1)).toEqual({ why: "done", count: 1, via: "push", devices: 1 });
    await s.pusher.sendNow(() => coalescedMessage(1, { persona: "D", locale: "en" }), undefined, "now");
    expect(pushes().at(-1)).toEqual({ why: "now", count: 1, via: "push", devices: 1 });
    await s.pusher.sendNow(() => coalescedMessage(1, { persona: "D", locale: "en" })); // a test message: not counted
    expect(pushes().length).toBe(3);
    expect(JSON.stringify(pushes())).not.toContain("rebase");
  });

  test("quiet hours: nothing breaks through; one push at the end if it still waits", async () => {
    const s = await setup({ start: "2026-11-09T15:00:00Z" }); // 23:00 Shanghai
    s.store.setSettings({ quiet: { start: "23:00", end: "08:00", tz: "Asia/Shanghai" } });
    const r = s.r;
    s.store.subscribe(s.sub);
    decision(s.log, "d1");
    s.clock.advance(4 * 3600_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(0);
    s.clock.advance(5 * 3600_000 + 120_000); // past 08:00
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    expect(JSON.parse(await decrypt(s.sent[0]!.body, r)).body).toBe("早上好。1 个待你处理。");
  });

  test("D382: put off, nothing goes out; back at its time, one push; brought back by the person, none", async () => {
    const s = await setup();
    s.store.subscribe(s.sub);
    decision(s.log, "d1");
    s.log.append({ stream: "channel", origin: "user", kind: "decision_later", body: { decisionId: "d1", until: "2026-11-09T12:00:00Z", by: "user" } });
    s.clock.advance(60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(0);
    s.clock.advance(3600_000);
    s.log.append({ stream: "channel", origin: "system", kind: "decision_back", body: { decisionId: "d1", by: "time" } });
    s.clock.advance(31_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    expect(JSON.parse(await decrypt(s.sent[0]!.body, s.r))).toMatchObject({ url: "app#d=d1" });
    decision(s.log, "d2");
    s.log.append({ stream: "channel", origin: "user", kind: "decision_later", body: { decisionId: "d2", until: "2026-11-09T12:00:00Z", by: "user" } });
    s.log.append({ stream: "channel", origin: "user", kind: "decision_back", body: { decisionId: "d2", by: "user" } });
    s.clock.advance(20 * 60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
  });

  describe("D872: finished tasks, one push an hour", () => {
    const finish = (log: Awaited<ReturnType<typeof setup>>["log"], id: string, failed = false) =>
      log.append({ stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention: failed ? "failed" : "done", residency: "warm" } });
    const pushes = (s: Awaited<ReturnType<typeof setup>>) => s.log.read({ stream: "partner", kinds: ["push_sent"] }).map((e) => e.body);
    const body = async (s: Awaited<ReturnType<typeof setup>>, i: number) => JSON.parse(await decrypt(s.sent[i]!.body, s.r));
    async function after(s: Awaited<ReturnType<typeof setup>>, ms: number) {
      s.clock.advance(ms);
      await s.pusher.idle();
    }

    test("a single finish after a quiet hour still goes after the hold, on its own", async () => {
      const s = await setup();
      s.store.subscribe(s.sub);
      s.store.setSettings({ done: true });
      finish(s.log, "t1");
      await after(s, 31_000);
      expect(s.sent.length).toBe(1);
      expect(await body(s, 0)).toMatchObject({ body: "做完了：修 fix-ci", url: "app#task=t1" });
    });

    test("5 finishes in 40 minutes: no push inside the hour, then one with all 5, push_sent logged once", async () => {
      const s = await setup();
      s.store.subscribe(s.sub);
      s.store.setSettings({ done: true });
      finish(s.log, "t0");
      await after(s, 31_000);
      expect(s.sent.length).toBe(1); // the hour starts here
      for (let i = 1; i <= 5; i++) {
        await after(s, 8 * 60_000);
        finish(s.log, `t${i}`);
      }
      await after(s, 15 * 60_000); // 55 min after the first push
      expect(s.sent.length).toBe(1);
      await after(s, 6 * 60_000);
      expect(s.sent.length).toBe(2);
      expect(await body(s, 1)).toMatchObject({ title: "Ducter", body: "做完了 5 个任务：修 fix-ci、修 fix-ci，还有 3 个", tag: "ducter:done", url: "app#onhand" });
      expect(pushes(s)).toEqual([
        { why: "done", count: 1, via: "push", devices: 1 },
        { why: "done", count: 5, via: "push", devices: 1 },
      ]);
      await after(s, 3 * 3600_000);
      expect(s.sent.length).toBe(2);
    });

    test("a failure inside the hour pushes alone and doesn't take the held ones with it", async () => {
      const s = await setup();
      s.store.subscribe(s.sub);
      s.store.setSettings({ done: true });
      finish(s.log, "t0");
      await after(s, 31_000);
      finish(s.log, "t1");
      await after(s, 16 * 60_000);
      finish(s.log, "t2", true);
      await after(s, 31_000);
      expect(s.sent.length).toBe(2);
      expect(await body(s, 1)).toMatchObject({ body: "没成：修 fix-ci", url: "app#task=t2" });
      await after(s, 45 * 60_000);
      expect(s.sent.length).toBe(3);
      expect(await body(s, 2)).toMatchObject({ body: "做完了：修 fix-ci", url: "app#task=t1" });
      expect(pushes(s).map((p) => p.count)).toEqual([1, 1, 1]);
    });

    test("what the person already saw on a device drops out of the batch", async () => {
      const s = await setup();
      s.store.subscribe(s.sub);
      s.store.setSettings({ done: true });
      finish(s.log, "t0");
      await after(s, 31_000);
      finish(s.log, "t1");
      const seenUpTo = finish(s.log, "t2");
      s.log.append({ stream: "channel", origin: "user", kind: "read_receipt", body: { upToSeq: seenUpTo.seq } });
      finish(s.log, "t3");
      finish(s.log, "t4");
      await after(s, 61 * 60_000);
      expect(s.sent.length).toBe(2);
      expect(pushes(s).at(-1)).toEqual({ why: "done", count: 2, via: "push", devices: 1 });
      // everything seen: nothing goes at all
      finish(s.log, "t5");
      const last = finish(s.log, "t6");
      s.log.append({ stream: "channel", origin: "user", kind: "read_receipt", body: { upToSeq: last.seq } });
      await after(s, 2 * 3600_000);
      expect(s.sent.length).toBe(2);
    });

    test("in English, and a restart keeps the hour", async () => {
      const s = await setup();
      s.store.subscribe({ ...s.sub, locale: "en" });
      s.store.setSettings({ done: true });
      finish(s.log, "t0");
      await after(s, 31_000);
      s.pusher.stop();
      const again = s.restart();
      finish(s.log, "t1");
      finish(s.log, "t2");
      finish(s.log, "t3");
      s.clock.advance(5 * 60_000);
      await again.idle();
      expect(s.sent.length).toBe(1);
      s.clock.advance(56 * 60_000);
      await again.idle();
      expect(s.sent.length).toBe(2);
      expect((await body(s, 1)).body).toBe("3 tasks done: 修 fix-ci, 修 fix-ci and 1 more");
    });

    test("quiet hours: finished tasks still say nothing at night and none wait for the morning", async () => {
      const s = await setup({ start: "2026-11-09T14:30:00Z" }); // 22:30 Shanghai
      s.store.setSettings({ quiet: { start: "23:00", end: "08:00", tz: "Asia/Shanghai" }, done: true });
      s.store.subscribe(s.sub);
      finish(s.log, "t0");
      await after(s, 31_000);
      expect(s.sent.length).toBe(1);
      await after(s, 40 * 60_000); // 23:11
      finish(s.log, "t1");
      finish(s.log, "t2");
      await after(s, 4 * 3600_000);
      expect(s.sent.length).toBe(1);
      await after(s, 6 * 3600_000); // past 08:00
      expect(s.sent.length).toBe(1);
    });
  });

  test("doneBatchMessage: two named, the rest counted; long titles cut", () => {
    expect(doneBatchMessage(["订牙医", "修 CI"], { persona: "Ducter", locale: "zh" }).body).toBe("做完了 2 个任务：订牙医、修 CI");
    expect(doneBatchMessage(["Book the dentist", "Fix CI"], { persona: "Ducter", locale: "en" }).body).toBe("2 tasks done: Book the dentist and Fix CI");
    expect(doneBatchMessage(["a".repeat(80), "b", "c"], { persona: "Ducter", locale: "en" }).body).toBe(`3 tasks done: ${"a".repeat(39)}…, b and 1 more`);
  });

  test("done results push only when the user asked for them", async () => {
    const s = await setup();
    s.store.subscribe(s.sub);
    s.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "done", residency: "warm" } });
    s.clock.advance(60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(0);
    s.store.setSettings({ done: true });
    s.log.append({ stream: "task:t2", origin: "system", kind: "task_state", body: { taskId: "t2", attention: "done", residency: "warm" } });
    s.clock.advance(60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
  });

  test("D-ISSUE177: a finished task's archive sends no second done push, also after a restart", async () => {
    const s = await setup();
    s.store.subscribe(s.sub);
    s.store.setSettings({ done: true });
    s.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "done", residency: "warm" } });
    s.clock.advance(60_000);
    await s.pusher.idle();
    expect(s.sent.length).toBe(1);
    s.pusher.stop(); // a restart between the end and the tidy sweep
    const restarted = s.restart();
    s.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "done", residency: "parked" } });
    s.log.append({ stream: "task:t1", origin: "system", kind: "task_state", body: { taskId: "t1", attention: "done", residency: "archived" } });
    s.clock.advance(60_000);
    await restarted.idle();
    expect(s.sent.length).toBe(1);
  });

  test("a subscription the push service says is gone is dropped", async () => {
    const s = await setup();
    s.store.subscribe(s.sub);
    const res = await s.pusher.sendNow(() => coalescedMessage(1, { persona: "D", locale: "en" }));
    expect(res[0]!.status).toBe(201);
    const gone = createPusher({ log: s.log, store: s.store, personaName: () => "D", taskTitle: () => "", fetcher: async () => new Response(null, { status: 410 }) });
    stops.push(() => gone.stop());
    await gone.sendNow(() => coalescedMessage(1, { persona: "D", locale: "en" }));
    expect(s.store.subs().length).toBe(0);
  });
});

// D497: a question in another partner's own conversation opens that partner first.
test("another partner's question links to its conversation", () => {
  const d = { decisionId: "d_home", question: "约周六 9:30 吗？", defaultOption: "hold" } as Parameters<typeof decisionMessage>[0];
  expect(decisionMessage(d, { persona: "Ducter", locale: "zh", platform: "android", now: 0, who: "小家", pid: "p2" }).url).toBe("app#p=p2/d=d_home");
  expect(decisionMessage(d, { persona: "Ducter", locale: "zh", platform: "android", now: 0 }).url).toBe("app#d=d_home");
});

test("D497: another partner's finished task links to that partner first", () => {
  const t = { taskId: "t_mail", title: "看邮件" };
  expect(doneMessage(t, { persona: "Ducter", locale: "zh", who: "小家", pid: "p2" }).url).toBe("app#p=p2/task=t_mail");
  expect(doneMessage(t, { persona: "Ducter", locale: "zh" }).url).toBe("app#task=t_mail");
});
