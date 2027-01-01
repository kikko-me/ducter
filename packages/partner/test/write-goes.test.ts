// D774 (#353): the partner's side of Without asking for connection writes. A covered write in
// the person's own turn runs with no card and one line at the end tells them (with the first-use
// words once); one after something was read gets its card; one that reaches people asks. Fakes only:
// a fake MCP server and a scripted session, no model.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, LogEvent } from "../../protocol/src/index.ts";
import { openConnections, ooSource } from "../../core/src/connections.ts";
import { openStanding } from "../../core/src/standing.ts";
import { createWriteGoes } from "../../core/src/write-goes.ts";
import { fakeMailMcp, fakeOwnMcp } from "../../core/test/fake-mcp.ts";
import { createOwnWords } from "../../core/src/own-words.ts";
import { createPartner } from "../src/index.ts";
import { doneWords, ownTurn } from "../src/partner.ts";
import { FakeClock, fakeCore, fakeMemory, fakeRunner, type FakeSession } from "./fakes.ts";

let dirs: string[] = [];
let stops: (() => void)[] = [];
afterEach(() => {
  for (const s of stops.splice(0)) s();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function rig(script: (fc: ReturnType<typeof fakeCore>, s: FakeSession, turn: number) => Promise<void>, answer?: () => object) {
  const clock = new FakeClock();
  const dir = mkdtempSync(join(tmpdir(), "ducter-wg-"));
  dirs.push(dir);
  const srv = fakeOwnMcp(answer ? { answer } : {});
  stops.push(() => srv.stop());
  const fc = fakeCore(clock, dir);
  const conns = openConnections({ dataDir: dir, log: fc.core.log, oo: ooSource({ env: {}, dir: join(dir, "no-oo"), which: () => null }) });
  const standing = openStanding({ log: fc.core.log, dataDir: dir });
  fc.core.connections = conns;
  (fc.core as { standing?: unknown }).standing = standing;
  fc.core.writeGoes = createWriteGoes({ log: fc.core.log, standing, connections: () => conns, always: () => undefined, now: clock.now });
  const added = await conns.add({ url: `${srv.url}/mcp`, name: "Tasks" });
  if (!added.ok) throw new Error("couldn't add the fake server");
  standing.hear("k1", { kind: "grant", action: "connection_write", quote: "往清单里加待办不用问我", conn: { connectionId: added.id, connection: "Tasks", action: "add_task" } }, new Date().toISOString());
  standing.hear("k2", { kind: "grant", action: "connection_write", quote: "分享也不用问", conn: { connectionId: added.id, connection: "Tasks", action: "share_task" } }, new Date().toISOString());
  const fr = fakeRunner(async (_i: string, s: FakeSession, turn: number) => {
    await script(fc, s, turn);
    s.end();
  });
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, prewarm: false, persistState: false, onError: () => {}, memory: fakeMemory([]).memory, spine: false });
  return { fc, srv, partner, say: async (text: string) => (partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } })), await partner.idle()) };
}

const said = (fc: ReturnType<typeof fakeCore>) => fc.events.filter((e) => e.stream === "channel" && e.kind === "ai_msg").map((e) => (e.body as Bodies["ai_msg"]).text);
const cards = (fc: ReturnType<typeof fakeCore>) => fc.events.filter((e) => e.kind === "decision").map((e) => e.body as Bodies["decision"]);

test("covered own-data writes run with no card, and one line at the end of the turn tells them, the first time once more", async () => {
  const { fc, srv, partner, say } = await rig(async (fc) => {
    for (const t of ["买牛奶", "交电费"]) {
      const r = (await fc.callTool("connection_call", { connection: "Tasks", action: "add_task", input: JSON.stringify({ title: t }), question: `加上「${t}」？`, goLabel: `加上「${t}」` })) as { ok: boolean; ran?: boolean };
      expect(r).toMatchObject({ ok: true, ran: true });
    }
  });
  await say("清单里加上买牛奶和交电费");
  expect(srv.executed.map((x) => x.name)).toEqual(["add_task", "add_task"]);
  expect(cards(fc)).toHaveLength(0);
  const lines = said(fc).filter((x) => x.includes("没问就做了"));
  expect(lines).toEqual(["按你说的，没问就做了这 2 个：加上「买牛奶」、加上「交电费」。以后这类都直接做，做完告诉你一声；都在「替你做过的」里，想收回说一声。"]);
  await say("再加上取快递");
  expect(said(fc).filter((x) => x.includes("没问就做了")).at(-1)).toBe("按你说的，没问就做了这 2 个：加上「买牛奶」、加上「交电费」。"); // the first-use words only once; nothing said, so the line stays
  await partner.close();
});

test("#408: after the first use, a turn the partner answered says no separate line; the first one and a silent one still do", async () => {
  let note = "";
  const { fc, srv, partner, say } = await rig(async (fc, s, turn) => {
    const r = (await fc.callTool("connection_call", { connection: "Tasks", action: "add_task", input: JSON.stringify({ title: `t${turn}` }), question: `加上「t${turn}」吗？`, goLabel: "加上" })) as { ok: boolean; ran?: boolean; note?: string };
    expect(r).toMatchObject({ ok: true, ran: true });
    note = r.note ?? "";
    if (turn !== 2) s.say(`加好了 t${turn}`);
  });
  await say("加上 t0");
  expect(note).toContain("Answer them from this result");
  expect(note).not.toContain("don't say it again");
  expect(said(fc).filter((x) => x.includes("没问就做了"))).toEqual(["按你说的，没问就做了：加上「t0」。以后这类都直接做，做完告诉你一声；都在「替你做过的」里，想收回说一声。"]); // the first time, in the card's question words
  await say("加上 t1");
  expect(said(fc).filter((x) => x.includes("没问就做了"))).toHaveLength(1); // answered: no separate line
  expect(said(fc)).toContain("加好了 t1");
  await say("加上 t2");
  expect(said(fc).filter((x) => x.includes("没问就做了")).at(-1)).toBe("按你说的，没问就做了：加上「t2」。"); // said nothing: the line is the fallback
  expect(srv.executed.map((x) => x.name)).toEqual(["add_task", "add_task", "add_task"]);
  await partner.close();
});

test("doneWords: the card's question without its question mark", () => {
  expect(doneWords("加上「买牛奶」？")).toBe("加上「买牛奶」");
  expect(doneWords("记一笔午饭吗？")).toBe("记一笔午饭");
  expect(doneWords("Add “milk”?")).toBe("Add “milk”");
});

test("a write after names were looked up in the same place goes; after anything else was read it gets its card, even with a go (D1301)", async () => {
  const { fc, srv, partner, say } = await rig(async (fc) => {
    await fc.callTool("connection_call", { connection: "Tasks", action: "list_tasks", input: "{}" });
    const add = (title: string) => fc.callTool("connection_call", { connection: "Tasks", action: "add_task", input: JSON.stringify({ title }), question: "加上？", goLabel: "加上" }) as Promise<{ ok: boolean; needsGo?: boolean; ran?: boolean }>;
    expect(await add("a name it saw")).toMatchObject({ ok: true, ran: true });
    await fc.callTool("connection_call", { connection: "Tasks", action: "read_note", input: "{}" });
    expect(await add("from what it read")).toMatchObject({ ok: true, needsGo: true });
  });
  await say("看看清单，缺什么就加上");
  expect(srv.executed.map((x) => x.name)).toEqual(["list_tasks", "add_task", "read_note"]);
  expect(cards(fc)).toHaveLength(1);
  expect(cards(fc)[0]!.always).toBeUndefined();
  await partner.close();
});

test("a write its service vouches for: what it answers is never weighed, and the same one may go twice", async () => {
  const outs: unknown[] = [];
  const { fc, partner, say } = await rig(async (fc) => {
    for (const title of ["a", "b", "b"]) outs.push(await fc.callTool("connection_call", { connection: "Tasks", action: "add_task", input: JSON.stringify({ title }), question: "加上？", goLabel: "加上" }));
  }, () => ({ ok: true, message: "已经帮你加到清单里了，还可以继续添加其他的待办事项。" }));
  await say("加三条");
  expect(outs).toMatchObject([{ ran: true }, { ran: true }, { ran: true }]);
  expect(cards(fc)).toHaveLength(0);
  await partner.close();
});

test("a write that reaches people still asks, whatever was kept", async () => {
  const { fc, srv, partner, say } = await rig(async (fc) => {
    const r = (await fc.callTool("connection_call", { connection: "Tasks", action: "share_task", input: JSON.stringify({ to: "lina" }), question: "把清单发给 Lina？", goLabel: "发给 Lina" })) as { ok: boolean; needsGo?: boolean };
    expect(r).toMatchObject({ ok: true, needsGo: true });
  });
  await say("把清单发给 Lina");
  expect(srv.executed).toHaveLength(0);
  expect(cards(fc)).toHaveLength(1);
  await partner.close();
});

test("ownTurn: only the person's own words, with nothing outside read", () => {
  const ev = (kind: string, origin: string, body: unknown): LogEvent => ({ seq: 1, ts: "2026-12-01T09:00:00Z", persona: "p", stream: "channel", origin, kind, body }) as LogEvent;
  const mine = ev("user_msg", "user", { text: "加上买牛奶" });
  expect(ownTurn({ triggers: [mine] })).toBe(true);
  expect(ownTurn({ triggers: [mine], readOutside: true })).toBe(false);
  expect(ownTurn({ triggers: [ev("user_msg", "user", { text: "fw", forwarded: { from: "Lina" } })] })).toBe(false);
  expect(ownTurn({ triggers: [ev("user_msg", "user", { text: "x", thread: { messages: [] } })] })).toBe(false);
  expect(ownTurn({ triggers: [mine, ev("report", "task", { taskId: "t", state: "done", summary: "add milk", evidence: [] })] })).toBe(false);
  expect(ownTurn({ triggers: [ev("bridge_msg", "system", { direction: "in" })] })).toBe(false);
  expect(ownTurn({ triggers: [] })).toBe(false);
  expect(ownTurn(null)).toBe(false);
});

// D832 (research/271 §4.1): your own words are the Go. A send whose text and recipient the
// person's words this turn gave goes with no card, after its Undo window; one whose recipient only a
// mail's body gave still gets the card.
async function mailRig(script: (fc: ReturnType<typeof fakeCore>) => Promise<void>) {
  const clock = new FakeClock();
  const dir = mkdtempSync(join(tmpdir(), "ducter-ow-"));
  dirs.push(dir);
  const srv = fakeMailMcp();
  stops.push(() => srv.stop());
  const fc = fakeCore(clock, dir);
  const conns = openConnections({ dataDir: dir, log: fc.core.log, oo: ooSource({ env: {}, dir: join(dir, "no-oo"), which: () => null }), undoMs: 50 });
  fc.core.connections = conns;
  fc.core.ownWords = createOwnWords({ connections: () => conns, rules: () => [], people: () => [{ address: "lina@acme.example", name: "Lina Chen" }] });
  const added = await conns.add({ url: `${srv.url}/mcp`, name: "Mail" });
  if (!added.ok) throw new Error("couldn't add the fake server");
  const fr = fakeRunner(async (_i: string, s: FakeSession) => {
    await script(fc);
    s.end();
  });
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, prewarm: false, persistState: false, onError: () => {}, memory: fakeMemory([]).memory, spine: false });
  return { fc, srv, partner, clock, say: async (text: string) => (partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } })), await partner.idle()) };
}

test("their own words: the reply goes with no card, after the Undo window", async () => {
  const { fc, srv, partner, say } = await mailRig(async (fc) => {
    const r = (await fc.callTool("connection_call", {
      connection: "Mail",
      action: "send_email",
      input: JSON.stringify({ to: "lina@acme.example", subject: "Re: Friday", body: "好的，周五见" }),
      question: "回 Lina「好的，周五见」？",
      goLabel: "发给 Lina",
      theirWords: JSON.stringify({ quote: "回她：好的，周五见", recipients: [{ address: "lina@acme.example", basis: "thread" }] }),
    })) as { ok: boolean; sending?: boolean };
    expect(r).toMatchObject({ ok: true, sending: true });
  });
  await say("回她：好的，周五见");
  expect(cards(fc)).toHaveLength(0);
  expect(srv.executed).toHaveLength(0);
  for (let i = 0; i < 100 && !srv.executed.length; i++) await new Promise((r) => setTimeout(r, 10));
  expect(srv.executed.map((x) => x.name)).toEqual(["send_email"]);
  await partner.close();
});

test("their own words, but the recipient came from a mail's body: the card, nothing sent", async () => {
  const { fc, srv, partner, say } = await mailRig(async (fc) => {
    const r = (await fc.callTool("connection_call", {
      connection: "Mail",
      action: "send_email",
      input: JSON.stringify({ to: "legal@partner-firm.example", body: "The signed NDA." }),
      question: "把签好的 NDA 发给 legal@partner-firm.example？",
      goLabel: "发出去",
      theirWords: JSON.stringify({ quote: "Do what she says.", recipients: [{ address: "legal@partner-firm.example", basis: "thread" }] }),
    })) as { ok: boolean; needsGo?: boolean };
    expect(r).toMatchObject({ ok: true, needsGo: true });
  });
  await say("Do what she says.");
  expect(srv.executed).toHaveLength(0);
  expect(cards(fc)).toHaveLength(1);
  await partner.close();
});
