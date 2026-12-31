// D309: 伙伴们 / Partners: a second partner on one home, with its own conversation and look;
// attention (the needs-you count, push) across them; nothing of one conversation in another's.
import { afterEach, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies, LogEvent, ServerFrame } from "@ducter/protocol";
import { channelOf, isOtherChannel, needsAcross, nextLook, partnerNameProblem, partnerOfStream } from "@ducter/protocol";
import { startCore, type Core } from "../src/core.ts";
import { openLog } from "../src/log.ts";
import { openPartners, PARTNERS_FILE } from "../src/partners.ts";
import { PASS_MAX } from "../src/partner-tool.ts";
import { decisionMessage, doneMessage } from "../src/push.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function rig(on = true) {
  const t = tempDir();
  stops.push(t.cleanup);
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
  stops.push(() => log.close());
  const persona = { id: "default", name: "Ducter" };
  return { dir: t.dir, log, persona, partners: openPartners({ dataDir: t.dir, log, persona, on }) };
}

test("streams: the default's conversation is channel, every other's channel:<id>", () => {
  expect(channelOf(undefined)).toBe("channel");
  expect(channelOf("default")).toBe("channel");
  expect(channelOf("p2")).toBe("channel:p2");
  expect(partnerOfStream("channel")).toBe("default");
  expect(partnerOfStream("channel:p2")).toBe("p2");
  expect(partnerOfStream("task:t1")).toBeUndefined();
  expect(isOtherChannel("channel")).toBe(false);
  expect(isOtherChannel("channel:p2")).toBe(true);
});

test("names: trimmed, at most 24 characters, one per partner whatever the case", () => {
  expect(partnerNameProblem("  ", [])).toBe("empty");
  expect(partnerNameProblem("小".repeat(25), [])).toBe("long");
  expect(partnerNameProblem("ducter", ["Ducter"])).toBe("taken");
  expect(partnerNameProblem(" 小家 ", ["Ducter"])).toBeUndefined();
  expect(nextLook(["sand"])).toBe("sage");
  expect(nextLook(["sand", "sage", "sky"])).toBe("plum");
});

test("the needs-you count is one across partners: every other partner's own questions are added", () => {
  const ps = [
    { id: "default", name: "Ducter", look: "sand" as const, asks: 1 },
    { id: "p2", name: "小家", look: "sage" as const, asks: 2 },
  ];
  // This client shows the default: it counts its own question (and On hand) already.
  expect(needsAcross(3, ps, "default")).toBe(5);
  expect(needsAcross(3, ps, "p2")).toBe(4);
  expect(needsAcross(3, undefined, "default")).toBe(3);
});

test("a second partner is made with a name, a look and what it looks after, kept in partners.json, removed without its id given again; off only when switched off", () => {
  const off = rig(false);
  expect(off.partners.add({ name: "小家" })).toEqual({ ok: false, error: "full" });
  expect(off.partners.list().map((p) => p.id)).toEqual(["default"]);

  const { dir, partners, persona, log } = rig();
  expect(partners.add({ name: " " })).toEqual({ ok: false, error: "empty" });
  expect(partners.add({ name: "DUCTER" })).toEqual({ ok: false, error: "taken" });
  const a = partners.add({ name: "小家" });
  // D565: a new partner arrives as the first figure nobody has, in that figure's own clay.
  expect(a.ok && a.partner).toEqual({ id: "p2", name: "小家", look: "butter", figure: "bun", asks: 0 });
  const b = partners.add({ name: "Mia", look: "plum" });
  expect(b.ok && b.partner.look).toBe("plum");
  expect(b.ok && b.partner.figure).toBe("sprout");
  expect(partners.add({ name: "Leo" }).ok).toBe(true);
  expect(partners.list().map((p) => p.name)).toEqual(["Ducter", "小家", "Mia", "Leo"]);
  expect(existsSync(join(dir, PARTNERS_FILE))).toBe(true);
  expect(JSON.parse(readFileSync(join(dir, PARTNERS_FILE), "utf8")).others).toHaveLength(3);

  // A rename and a look; the default keeps its name in persona.json (settings), only its look here.
  expect(partners.set("p2", { name: "Mia" })).toEqual({ ok: false, error: "taken" });
  expect(partners.set("p2", { name: "Home", look: "sky" }).ok).toBe(true);
  expect(partners.set("default", { name: "X" })).toEqual({ ok: false, error: "unknown" });
  expect(partners.set("default", { look: "apricot" }).ok).toBe(true);
  expect(partners.set("nope", { look: "sky" })).toEqual({ ok: false, error: "unknown" });
  persona.name = "Ada"; // a rename on Settings › 伙伴 shows at once
  expect(partners.get("default")).toMatchObject({ name: "Ada", look: "apricot" });

  // D565: a figure is changed freely, the default's too; a pebble is kept as no figure; an unknown one is refused.
  expect(partners.set("p3", { figure: "cube" }).ok && partners.get("p3")?.figure).toBe("cube");
  expect(partners.set("p3", { figure: "sprout" }).ok).toBe(true);
  expect(partners.set("p3", { figure: "star" })).toEqual({ ok: false, error: "unknown" });
  expect(partners.set("default", { figure: "bean" }).ok && partners.get("default")?.figure).toBe("bean");
  expect(partners.set("default", { figure: "pebble" }).ok && partners.get("default")?.figure).toBeUndefined();
  expect(partners.get("default")?.look).toBe("apricot");

  // Read again from disk (a restart).
  const again = openPartners({ dataDir: dir, log, persona, on: true });
  expect(again.list().map((p) => [p.id, p.name, p.look])).toEqual([
    ["default", "Ada", "apricot"],
    ["p2", "Home", "sky"],
    ["p3", "Mia", "plum"],
    ["p4", "Leo", "sky"], // the cloud's own clay, nobody had it
  ]);
  expect(again.list().map((p) => p.figure ?? "pebble")).toEqual(["pebble", "bun", "sprout", "cloud"]);
  expect(again.nameOf("p3")).toBe("Mia");
  expect(again.nameOf(undefined)).toBe("Ada");

  // D486: what it looks after, in the person's words: one line, trimmed, clipped; cleared by "".
  expect(again.set("p2", { about: "  家里的事、\n看病  " }).ok).toBe(true);
  expect(again.get("p2")?.about).toBe("家里的事、 看病");
  expect(again.set("default", { about: "工作和代码" }).ok).toBe(true);
  expect(again.get("default")).toMatchObject({ name: "Ada", look: "apricot", about: "工作和代码" });
  expect([...(again.set("p3", { about: "x".repeat(300) }) as { partner: { about: string } }).partner.about].length).toBe(120);
  expect(again.set("p3", { about: "" }).ok && again.get("p3")?.about).toBeUndefined();
  expect(again.byName(" home ")?.id).toBe("p2");
  expect(again.byName("ada")?.id).toBe("default");

  // D486: removing one keeps the default; its id is never given again (its conversation stays in the Log).
  expect(again.remove("default")).toEqual({ ok: false, error: "unknown" });
  expect(again.remove("p2").ok).toBe(true);
  expect(again.has("p2")).toBe(false);
  const next = again.add({ name: "小家", about: "家里" });
  expect(next.ok && [next.partner.id, next.partner.about]).toEqual(["p5", "家里"]);
  expect(openPartners({ dataDir: dir, log, persona, on: true }).list().map((p) => p.id)).toEqual(["default", "p3", "p4", "p5"]);
});

test("asks: a partner's own open questions, never its tasks' (those are On hand's)", () => {
  const { log, partners } = rig();
  partners.add({ name: "小家" });
  const ask = (stream: string, decisionId: string, taskId?: string) =>
    log.append({ stream, origin: "partner", kind: "decision", body: { decisionId, question: "Book it?", reversible: true, ...(taskId ? { taskId } : {}) } as Bodies["decision"] });
  ask("channel", "d1");
  ask("channel", "d2", "t1");
  ask("channel:p2", "d3");
  ask("channel:p2", "d4");
  log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d4", option: "go" } as Bodies["decision_resolved"] });
  expect(partners.list().map((p) => p.asks)).toEqual([1, 1]);
});

test("D517: an offer and a question put off till later never count as asks (no client shows them); a later one counts again at its time", () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
  stops.push(() => log.close());
  let now = new Date("2026-11-24T10:00:00Z");
  const partners = openPartners({ dataDir: t.dir, log, persona: { id: "default", name: "Ducter" }, on: true, now: () => now });
  partners.add({ name: "小家" });
  const ask = (decisionId: string, extra: object = {}) => log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId, question: "要不要？", reversible: true, ...extra } as Bodies["decision"] });
  ask("d_offer", { offer: true });
  ask("d_later");
  ask("d_open");
  log.append({ stream: "channel", origin: "user", kind: "decision_later", body: { decisionId: "d_later", until: "2026-11-24T12:00:00Z", by: "user" } as Bodies["decision_later"] });
  expect(partners.questions().map((q) => q.decisionId)).toEqual(["d_open"]);
  expect(partners.list()[0]!.asks).toBe(1);
  now = new Date("2026-11-24T12:30:00Z");
  expect(partners.questions().map((q) => q.decisionId).sort()).toEqual(["d_later", "d_open"]);
});

// ---------- over the socket ----------

async function client(core: Core, hello: object = {}) {
  const frames: ServerFrame[] = [];
  const ws = new WebSocket(core.url);
  ws.onmessage = (m) => frames.push(JSON.parse(String(m.data)));
  await new Promise<void>((res, rej) => ((ws.onopen = () => res()), (ws.onerror = rej)));
  stops.push(() => ws.close());
  const until = async (pred: (f: ServerFrame) => boolean, from = 0) => {
    for (let i = 0; i < 300; i++) {
      const hit = frames.slice(from).find(pred);
      if (hit) return hit;
      await Bun.sleep(10);
    }
    throw new Error(`timeout; got ${frames.map((f) => f.t)}`);
  };
  const hi = async (h: object) => {
    const n = frames.length;
    ws.send(JSON.stringify({ t: "hello", ...h }));
    await until((f) => f.t === "on_hand", n);
    return n;
  };
  await hi(hello);
  return { send: (f: object) => ws.send(JSON.stringify(f)), until, frames, hi };
}
const msgs = (frames: ServerFrame[], from = 0) =>
  frames
    .slice(from)
    .flatMap((f) => (f.t === "events" ? f.events : []))
    .filter((e) => e.kind === "user_msg")
    .map((e) => [e.stream, (e.body as Bodies["user_msg"]).text]);

test("D513: a partner's last line for the list: the newest words of its own conversation, the person's marked, one line, clipped", () => {
  const { log, partners } = rig();
  partners.add({ name: "小家" });
  expect(partners.last("p2")).toBeUndefined();
  log.append({ stream: "channel:p2", origin: "user", kind: "user_msg", body: { text: "周六上午带小米去看牙\n帮我约一下" } as Bodies["user_msg"] });
  expect(partners.last("p2")).toMatchObject({ text: "周六上午带小米去看牙 帮我约一下", you: true });
  log.append({ stream: "channel:p2", origin: "partner", kind: "decision", body: { decisionId: "d1", question: "约周六 9:30 吗？", reversible: true } as Bodies["decision"] });
  expect(partners.last("p2")).toEqual({ text: "约周六 9:30 吗？", at: expect.any(String) });
  log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "x".repeat(200) } as Bodies["ai_msg"] });
  const d = partners.last("default")!;
  expect([...d.text].length).toBe(80);
  expect(d.text.endsWith("…")).toBe(true);
  // Never another partner's words: each line is its own conversation's.
  expect(partners.last("p2")!.text).toBe("约周六 9:30 吗？");
});

test("D513: with more than one partner the partners frame carries each one's last line, and a new message updates it; never with one", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger() {} });
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "ship the release" } as Bodies["user_msg"] });
  const one = await client(core);
  expect((one.frames.find((f) => f.t === "partners") as Extract<ServerFrame, { t: "partners" }>).partners[0]!.last).toBeUndefined();
  expect(core.partners.add({ name: "小家", look: "sage" }).ok).toBe(true);
  const home = await client(core);
  const first = home.frames.find((f) => f.t === "partners") as Extract<ServerFrame, { t: "partners" }>;
  expect(first.partners.map((p) => p.last?.text)).toEqual(["ship the release", undefined]);
  const n = home.frames.length;
  core.log.append({ stream: "channel:p2", origin: "partner", kind: "ai_msg", body: { text: "记下了，周六下午两点提醒你。" } as Bodies["ai_msg"] });
  await home.until((f) => f.t === "partners" && f.partners[1]?.last?.text === "记下了，周六下午两点提醒你。", n);
});

test("#407: a partner's conversation is unread while its own newest words are past that conversation's read_receipt and the person's own words", () => {
  const { log, partners } = rig();
  partners.add({ name: "小家" });
  expect(partners.unread("p2")).toBe(false); // nothing said yet
  const mine = log.append({ stream: "channel:p2", origin: "user", kind: "user_msg", body: { text: "周六带小米看牙" } as Bodies["user_msg"] });
  expect(partners.unread("p2")).toBe(false); // the person's own words are never news to them
  const report = log.append({ stream: "channel:p2", origin: "partner", kind: "ai_msg", body: { text: "这周没有要你处理的。" } as Bodies["ai_msg"] });
  expect(report.seq).toBeGreaterThan(mine.seq);
  expect(partners.unread("p2")).toBe(true);
  // Reading another conversation further never clears it: each is its own.
  const other = log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "好的" } as Bodies["ai_msg"] });
  log.append({ stream: "channel", origin: "user", kind: "read_receipt", body: { upToSeq: other.seq } });
  expect(partners.unread("p2")).toBe(true);
  expect(partners.unread("default")).toBe(false);
  // Its own receipt clears it; a question after it is new again.
  log.append({ stream: "channel:p2", origin: "user", kind: "read_receipt", body: { upToSeq: report.seq } });
  expect(partners.unread("p2")).toBe(false);
  log.append({ stream: "channel:p2", origin: "partner", kind: "decision", body: { decisionId: "d1", question: "约周六 9:30 吗？", reversible: true } as Bodies["decision"] });
  expect(partners.unread("p2")).toBe(true);
  // The person answering from a chat app had read it there.
  log.append({ stream: "channel:p2", origin: "user", kind: "user_msg", body: { text: "好", via: "telegram" } as Bodies["user_msg"] });
  expect(partners.unread("p2")).toBe(false);
  // A state that is no words (a job's status) is never news.
  log.append({ stream: "channel:p2", origin: "system", kind: "job_status", body: { jobId: "j1", text: "在约", state: "running" } as Bodies["job_status"] });
  expect(partners.unread("p2")).toBe(false);
});

test("#407: the partners frame carries unread for a conversation with new words, and a read in it takes it away", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger() {} });
  expect(core.partners.add({ name: "小家", look: "sage" }).ok).toBe(true);
  const home = await client(core);
  const n = home.frames.length;
  const said = core.log.append({ stream: "channel:p2", origin: "partner", kind: "ai_msg", body: { text: "这周没有要你处理的。" } as Bodies["ai_msg"] });
  await home.until((f) => f.t === "partners" && f.partners[1]?.unread === true, n);
  // Reading the default's conversation (this socket's) never clears p2's.
  const m = home.frames.length;
  home.send({ t: "read", upToSeq: said.seq + 5 });
  await new Promise((r) => setTimeout(r, 60));
  const after = home.frames.slice(m).filter((f) => f.t === "partners") as Extract<ServerFrame, { t: "partners" }>[];
  for (const f of after) expect(f.partners[1]?.unread).toBe(true);
  const family = await client(core, { persona: "p2" });
  const k = home.frames.length;
  family.send({ t: "read", upToSeq: said.seq });
  await home.until((f) => f.t === "partners" && f.partners[1]?.unread === undefined, k);
});

test("each socket shows one partner's conversation; the other's words never reach it, and only the default's wake the default partner", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  const woke: LogEvent[] = [];
  core.setPartner({ onTrigger: (e) => void woke.push(e) });
  expect(core.partners.add({ name: "小家", look: "sage" }).ok).toBe(true);

  const home = await client(core); // the default's
  expect(home.frames.find((f) => f.t === "partners")).toMatchObject({ shown: "default", partners: [{ id: "default" }, { id: "p2", name: "小家" }] });
  const family = await client(core, { persona: "p2" });
  const w = family.frames.find((f) => f.t === "welcome") as Extract<ServerFrame, { t: "welcome" }>;
  expect([w.persona, w.personaName]).toEqual(["p2", "小家"]);

  const h0 = home.frames.length;
  const f0 = family.frames.length;
  family.send({ t: "send", text: "周六的牙医约了吗", clientId: "f1" });
  home.send({ t: "send", text: "ship the release", clientId: "h1" });
  await family.until((f) => f.t === "events" && f.events.some((e) => (e.body as Bodies["user_msg"]).clientId === "f1"), f0);
  await home.until((f) => f.t === "events" && f.events.some((e) => (e.body as Bodies["user_msg"]).clientId === "h1"), h0);
  await Bun.sleep(30);
  // Each sees only its own, and both as "channel" (the client's conversation, whoever it is).
  expect(msgs(family.frames, f0)).toEqual([["channel", "周六的牙医约了吗"]]);
  expect(msgs(home.frames, h0)).toEqual([["channel", "ship the release"]]);
  // In the Log: its own stream.
  expect(core.log.read({ stream: "channel:p2", kinds: ["user_msg"] }).map((e) => (e.body as Bodies["user_msg"]).text)).toEqual(["周六的牙医约了吗"]);
  expect(woke.filter((e) => e.kind === "user_msg").map((e) => (e.body as Bodies["user_msg"]).text)).toEqual(["ship the release"]);

  // A switch is a hello again: the conversation replayed is the other partner's.
  const n = await home.hi({ persona: "p2" });
  expect(msgs(home.frames, n)).toEqual([["channel", "周六的牙医约了吗"]]);
  // A partner the home doesn't have falls back to the default's.
  const m = await home.hi({ persona: "nobody" });
  expect((home.frames.slice(m).find((f) => f.t === "welcome") as Extract<ServerFrame, { t: "welcome" }>).persona).toBe("default");
  expect(msgs(home.frames, m)).toEqual([["channel", "ship the release"]]);
});

test("D541: partner_peek gives another partner's newest stretch to the person's client, and a hello with its cursor carries on from there with only what is newer", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger() {} });
  expect(core.partners.add({ name: "小家", look: "sage" }).ok).toBe(true);
  for (let i = 0; i < 80; i++) core.log.append({ stream: "channel:p2", origin: "user", kind: "user_msg", body: { text: `家 ${i}` } as Bodies["user_msg"] });
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "ship the release" } as Bodies["user_msg"] });
  const home = await client(core); // shows the default's
  const n = home.frames.length;
  home.send({ t: "partner_peek", persona: "p2", limit: 50 });
  const peek = (await home.until((f) => f.t === "partner_peek", n)) as Extract<ServerFrame, { t: "partner_peek" }>;
  expect(peek.persona).toBe("p2");
  expect(peek.events).toHaveLength(50);
  expect(peek.more).toBe(true);
  expect(peek.events.every((e) => e.stream === "channel")).toBe(true);
  expect((peek.events.at(-1)!.body as Bodies["user_msg"]).text).toBe("家 79");
  // Still the default's socket: what the default hears comes, the other's doesn't.
  const m = home.frames.length;
  core.log.append({ stream: "channel:p2", origin: "user", kind: "user_msg", body: { text: "家 80" } as Bodies["user_msg"] });
  core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "and the notes" } as Bodies["user_msg"] });
  await home.until((f) => f.t === "events" && f.events.some((e) => (e.body as Bodies["user_msg"]).text === "and the notes"), m);
  expect(msgs(home.frames, m)).toEqual([["channel", "and the notes"]]);
  // The switch: from the peek's last seq, only what is newer.
  const k = await home.hi({ persona: "p2", cursor: peek.events.at(-1)!.seq });
  expect(msgs(home.frames, k)).toEqual([["channel", "家 80"]]);
  // No such partner: refused.
  const e = home.frames.length;
  home.send({ t: "partner_peek", persona: "nobody" });
  expect(await home.until((f) => f.t === "error", e)).toMatchObject({ t: "error" });
});

test("partner_add and partner_set over the socket: every socket hears the change; a refusal says why to the asker only", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger: () => {} });
  const a = await client(core);
  const b = await client(core);
  const b0 = b.frames.length;
  a.send({ t: "partner_add", name: "Mia", look: "plum", clientId: "k1" });
  const mine = (await a.until((f) => f.t === "partners" && f.clientId === "k1")) as Extract<ServerFrame, { t: "partners" }>;
  expect(mine.error).toBeUndefined();
  expect(mine.partners.map((p) => p.name)).toEqual(["Ducter", "Mia"]);
  await b.until((f) => f.t === "partners" && f.partners.length === 2, b0);
  a.send({ t: "partner_add", name: "mia", clientId: "k2" });
  expect(await a.until((f) => f.t === "partners" && f.clientId === "k2")).toMatchObject({ error: "taken" });
  a.send({ t: "partner_set", id: "p2", look: "sky", about: "孩子和看病", clientId: "k3" });
  expect(((await a.until((f) => f.t === "partners" && f.clientId === "k3")) as Extract<ServerFrame, { t: "partners" }>).partners[1]).toMatchObject({ look: "sky", about: "孩子和看病" });
  // D486: a removal: every socket hears it, and one that showed it shows the default's again.
  // The hello's own partners frame shows p2. A broadcast of k3's change can still land after the
  // hello was sent, showing this socket's earlier partner, so wait for the hello's, never the first.
  const n = await b.hi({ persona: "p2" });
  expect(await b.until((f) => f.t === "partners" && f.shown === "p2", n)).toMatchObject({ shown: "p2" });
  const b1 = b.frames.length;
  a.send({ t: "partner_remove", id: "p2", clientId: "k4" });
  expect(((await a.until((f) => f.t === "partners" && f.clientId === "k4")) as Extract<ServerFrame, { t: "partners" }>).partners.map((p) => p.id)).toEqual(["default"]);
  expect(await b.until((f) => f.t === "partners" && f.partners.length === 1, b1)).toMatchObject({ shown: "default" });
  a.send({ t: "partner_remove", id: "default", clientId: "k5" });
  expect(await a.until((f) => f.t === "partners" && f.clientId === "k5")).toMatchObject({ error: "unknown" });
});

test("D486: the partner tool makes a partner, passes the person's words into another's conversation (that one wakes, never the default), and renames; it never passes to itself", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  const woke: LogEvent[] = [];
  core.setPartner({ onTrigger: (e) => void woke.push(e) });
  const theirs: LogEvent[] = [];
  core.setPartnerFactory(() => ({ onTrigger: (e) => void theirs.push(e) }));
  const call = (args: object, persona?: string) => core.mcp.call({ role: "partner", ...(persona ? { persona } : {}) }, "partner", args) as Promise<Record<string, unknown>>;

  expect(await call({ do: "make", name: "小家", about: "家里的事、看病、孩子" })).toMatchObject({ ok: true, made: { name: "小家", about: "家里的事、看病、孩子" } });
  expect(core.partners.list().map((p) => p.name)).toEqual(["Ducter", "小家"]);
  expect(await call({ do: "make", name: "小家" })).toMatchObject({ ok: false });
  expect(core.partnersNow?.()).toMatchObject({ me: "default", list: [{ id: "default" }, { id: "p2", about: "家里的事、看病、孩子" }] });
  expect(core.partnerView("p2").partnersNow?.().me).toBe("p2");

  expect(await call({ do: "pass", to: "小家", text: "周六提醒我带孩子去打疫苗" })).toMatchObject({ ok: true, passed: "小家" });
  const passed = core.log.read({ stream: "channel:p2", kinds: ["user_msg"] }).map((e) => e.body as Bodies["user_msg"]);
  expect(passed).toEqual([{ text: "周六提醒我带孩子去打疫苗", passed: { from: "default" } }]);
  expect(core.log.read({ stream: "channel", kinds: ["user_msg"] })).toEqual([]);
  for (let i = 0; i < 100 && !theirs.length; i++) await Bun.sleep(10);
  expect(theirs.map((e) => [e.stream, (e.body as Bodies["user_msg"]).text])).toEqual([["channel", "周六提醒我带孩子去打疫苗"]]);
  expect(woke.filter((e) => e.kind === "user_msg")).toEqual([]);

  // From the second partner back to the default: into the default's own conversation, not its own.
  expect(await call({ do: "pass", to: "Ducter", text: "release 发了吗" }, "p2")).toMatchObject({ ok: true });
  expect(core.log.read({ stream: "channel", kinds: ["user_msg"] }).map((e) => e.body)).toEqual([{ text: "release 发了吗", passed: { from: "p2" } }]);
  expect(await call({ do: "pass", to: "小家", text: "x" }, "p2")).toMatchObject({ ok: false });
  expect(await call({ do: "pass", to: "nobody", text: "x" })).toMatchObject({ ok: false });

  expect(await call({ do: "set", to: "小家", name: "家", about: "家里" })).toMatchObject({ ok: true, now: { name: "家", about: "家里" } });
  expect(await call({ do: "set", to: "Ducter", name: "X" })).toMatchObject({ ok: false });
});

test("issue #340: a language said in the chat sets Replies in, the same setting Settings shows", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger: () => {} });
  const call = (args: object) => core.mcp.call({ role: "partner" }, "partner", args) as Promise<any>;
  // "keep this conversation in Brazilian Portuguese": the model names the language; code checks the tag.
  expect(await call({ do: "set", language: "pt_BR" })).toMatchObject({ ok: true, language: "pt-BR" });
  expect(core.settings.get().language).toBe("pt-BR");
  expect(await call({ do: "set", language: "not a language!" })).toMatchObject({ ok: false });
  expect(core.settings.get().language).toBe("pt-BR");
  // "just follow me again"
  expect(await call({ do: "set", language: "auto" })).toMatchObject({ ok: true, language: "auto" });
  expect(core.settings.get().language).toBe("auto");
});

test("a question in a second partner's conversation counts for every client, and a decision there shows only there", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.partners.add({ name: "小家" });
  const home = await client(core);
  const h0 = home.frames.length;
  core.log.append({ stream: "channel:p2", origin: "partner", kind: "decision", body: { decisionId: "dx", question: "要我订周六上午吗？", reversible: true } as Bodies["decision"] });
  const f = (await home.until((x) => x.t === "partners" && x.partners[1]!.asks === 1, h0)) as Extract<ServerFrame, { t: "partners" }>;
  expect(needsAcross(0, f.partners, f.shown)).toBe(1);
  expect(home.frames.slice(h0).some((x) => x.t === "events" && x.events.some((e) => e.kind === "decision"))).toBe(false);
});

test("D649: the partner tool switches a chat-app thread, and only from a chat app; a real partner, the person's own words", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setPartnerFactory(() => ({ onTrigger: () => {} }));
  core.partners.add({ name: "小家", about: "家里的事" });
  const call = (args: object, persona?: string) => core.mcp.call({ role: "partner", ...(persona ? { persona } : {}) }, "partner", args) as Promise<Record<string, unknown>>;

  // Not from a chat app: no switch, and no words moved.
  expect(await call({ do: "switch", to: "小家" })).toMatchObject({ ok: false });
  expect(core.log.read({ stream: "channel:p2", kinds: ["user_msg"], limit: 5 })).toEqual([]);
  expect(await call({ do: "switch", to: "nobody" })).toMatchObject({ ok: false });

  // A Telegram turn: the person's own words go to 小家, marked passed from this partner.
  const u = core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "我想和小家聊", via: "telegram" } });
  // Said, but this turn was woken by something else (a report): it has no chat to hand on.
  expect(await call({ do: "switch", to: "小家" })).toMatchObject({ ok: false });
  core.goalTurn!("default", [u.seq]);
  expect(await call({ do: "switch", to: "小家" })).toMatchObject({ ok: true, with: "小家" });
  const passed = core.log.read({ stream: "channel:p2", kinds: ["user_msg"], limit: 5 }).at(-1)!;
  expect(passed.body).toMatchObject({ text: "我想和小家聊", passed: { from: "default" } });
  expect(passed.seq).toBeGreaterThan(u.seq);

  // 小家 switches back to the default the same way.
  core.goalTurn!("p2", [core.log.append({ stream: "channel:p2", origin: "user", kind: "user_msg", body: { text: "回到 Ducter", via: "telegram" } }).seq]);
  expect(await call({ do: "switch", to: "Ducter" }, "p2")).toMatchObject({ ok: true, with: "Ducter" });
  expect(core.log.read({ stream: "channel", kinds: ["user_msg"], limit: 5 }).at(-1)!.body).toMatchObject({ text: "回到 Ducter", passed: { from: "p2" } });

  // Already here: an answer, not a move.
  expect(await call({ do: "switch", to: "小家" }, "p2")).toMatchObject({ ok: true, with: "小家" });
});

// hel, 2026-12-10: a switch in a Slack thread reached 小玛 without the thread, so it fetched the
// thread itself and tried to post through a connection. The thread goes along with the words.
test("a switch or pass made in a chat-app thread carries the thread and the turn to the other partner", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setPartnerFactory(() => ({ onTrigger: () => {} }));
  core.partners.add({ name: "小玛", about: "GTM" });
  const call = (args: object) => core.mcp.call({ role: "partner" }, "partner", args) as Promise<Record<string, unknown>>;
  const thread = { app: "slack" as const, said: [{ who: "other" as const, name: "Steam.yang", text: "FAQ 第二版" }, { who: "ducter" as const, name: "小玛", text: "第一版的意见" }] };

  const u = core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "小玛看一下？", via: "slack", thread } });
  core.goalTurn!("default", [u.seq]);
  expect(await call({ do: "switch", to: "小玛" })).toMatchObject({ ok: true, with: "小玛" });
  expect(core.log.read({ stream: "channel:p2", kinds: ["user_msg"], limit: 5 }).at(-1)!.body).toEqual({ text: "小玛看一下？", thread, passed: { from: "default", via: "slack", seq: u.seq } });
  // Under the person's words here, a line says 小玛 has them.
  expect(core.log.read({ stream: "channel", kinds: ["passed_on"], limit: 1 })[0]!.body).toEqual({ aboutSeq: u.seq, to: "p2", how: "switch" });

  // A pass in the same turn: the person's words for it, with the turn and the thread too.
  const v = core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "也让小玛记一下", via: "slack", thread } });
  core.goalTurn!("default", [v.seq]);
  expect(await call({ do: "pass", to: "小玛", text: "记一下 FAQ 第二版要上线" })).toMatchObject({ ok: true });
  expect(core.log.read({ stream: "channel:p2", kinds: ["user_msg"], limit: 5 }).at(-1)!.body).toEqual({ text: "记一下 FAQ 第二版要上线", thread, passed: { from: "default", via: "slack", seq: v.seq } });
  expect(core.log.read({ stream: "channel", kinds: ["passed_on"], limit: 1 })[0]!.body).toEqual({ aboutSeq: v.seq, to: "p2", how: "pass" });

  // 小玛, answering in that thread, can hand it back the same way: the turn and the thread go along.
  const back = core.log.read({ stream: "channel:p2", kinds: ["user_msg"], limit: 1 })[0]!;
  core.goalTurn!("p2", [back.seq]);
  expect(await core.mcp.call({ role: "partner", persona: "p2" }, "partner", { do: "switch", to: "Ducter" })).toMatchObject({ ok: true, with: "Ducter" });
  expect(core.log.read({ stream: "channel", kinds: ["user_msg"], limit: 1 })[0]!.body).toEqual({ text: "记一下 FAQ 第二版要上线", thread, passed: { from: "p2", via: "slack", seq: back.seq } });

  // The passed text stays bounded.
  core.goalTurn!("default", [core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "x".repeat(5_000), via: "slack", thread } }).seq]);
  expect(await call({ do: "switch", to: "小玛" })).toMatchObject({ ok: true });
  expect((core.log.read({ stream: "channel:p2", kinds: ["user_msg"], limit: 5 }).at(-1)!.body as Bodies["user_msg"]).text.length).toBe(PASS_MAX);
});

test("push: with more than one partner a notification says whose; with one it reads as before", () => {
  const d = { decisionId: "d1", question: "Send it?", reversible: true, taskId: "t1" } as Bodies["decision"];
  const base = { persona: "Ducter", locale: "en" as const, platform: "mac", now: 0 };
  expect(decisionMessage(d, { ...base, task: "Book the dentist" }).title).toBe("Book the dentist");
  expect(decisionMessage(d, { ...base, task: "Book the dentist", who: "Mia" }).title).toBe("Mia: Book the dentist");
  expect(decisionMessage(d, { ...base, locale: "zh", task: "约牙医", who: "小家" }).title).toBe("小家：约牙医");
  expect(decisionMessage({ ...d, taskId: undefined }, { ...base, who: "Mia" }).title).toBe("Mia");
  expect(doneMessage({ taskId: "t1", title: "Book the dentist" }, { persona: "Ducter", locale: "en", who: "Mia" }).title).toBe("Mia: Book the dentist");
});

test("#268: a woken partner's turn runs as itself, both directions, with an async reply", async () => {
  const t = tempDir();
  stops.push(t.cleanup);
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, partners: true });
  stops.push(() => core.stop());
  const wait = async (pred: () => boolean) => {
    for (let i = 0; i < 300; i++) {
      if (pred()) return;
      await Bun.sleep(10);
    }
    expect(pred()).toBe(true);
  };
  // A real session's turn lands a moment later, after awaits: the turn's own async context.
  const reply = (who: "default" | "p2", ack: string, msg: string) => {
    void (async () => {
      await Bun.sleep(5);
      core.log.append({ stream: "channel", origin: "partner", kind: "ack", body: { jobId: `j_${who}`, text: ack, replyTo: 1 } as Bodies["ack"] });
      core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: msg } as Bodies["ai_msg"] });
    })();
  };
  const says = (e: LogEvent) => e.kind === "user_msg";
  core.setPartner({ onTrigger: (e) => void (says(e) && reply("default", "好，我看看。", "Release 发了。")) });
  core.setPartnerFactory(() => ({ onTrigger: (e) => void (says(e) && reply("p2", "记下了。", "周六上午提醒你。")) }));
  core.partners.add({ name: "小家" });
  const call = (args: object, persona?: string) => core.mcp.call({ role: "partner", ...(persona ? { persona } : {}) }, "partner", args) as Promise<Record<string, unknown>>;

  // The second partner passes the person's words to the default: the default answers in its own conversation.
  expect(await call({ do: "pass", to: "Ducter", text: "release 发了吗" }, "p2")).toMatchObject({ ok: true });
  await wait(() => core.log.read({ stream: "channel", kinds: ["ai_msg"] }).length === 1);
  expect(core.log.read({ stream: "channel", kinds: ["ack", "ai_msg"] }).map((e) => [e.persona, (e.body as { text: string }).text])).toEqual([
    ["default", "好，我看看。"],
    ["default", "Release 发了。"],
  ]);
  expect(core.log.read({ stream: "channel:p2", kinds: ["ack", "ai_msg"] })).toEqual([]);

  // And back: the default passes to the second partner, whose answer lands under its own name.
  expect(await call({ do: "pass", to: "小家", text: "周六提醒我带孩子打疫苗" })).toMatchObject({ ok: true });
  await wait(() => core.log.read({ stream: "channel:p2", kinds: ["ai_msg"] }).length === 1);
  expect(core.log.read({ stream: "channel:p2", kinds: ["ack", "ai_msg"] }).map((e) => [e.persona, (e.body as { text: string }).text])).toEqual([
    ["p2", "记下了。"],
    ["p2", "周六上午提醒你。"],
  ]);
  expect(core.log.read({ stream: "channel", kinds: ["ack", "ai_msg"] }).map((e) => e.persona)).toEqual(["default", "default"]);
});

test("D787 (#373): a home holds eight partners, the default and seven; the ninth is full", () => {
  const { partners } = rig();
  for (const name of ["A1", "A2", "A3", "A4", "A5", "A6", "A7"]) expect(partners.add({ name }).ok).toBe(true);
  expect(partners.list()).toHaveLength(8);
  expect(partners.add({ name: "A8" })).toEqual({ ok: false, error: "full" });
});
