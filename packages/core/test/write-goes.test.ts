// D774 (#353): 不用问我的 / Without asking, for connection writes. A go is kept for one action on
// one connection (by the person's words or their tap on the card); a covered write then runs with no
// card. Code guards every case here from facts, never from words: only own data the service declares,
// never destructive, never the floor, never after outside content, never retried after a failure,
// stopped by a burst or two errors in a row; Undo only where an inverse exists; Never is the
// connection's policy.deny. Fakes only (a fake MCP server, no model).
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { WRITE_BURST_MAX } from "@ducter/protocol";
import { toldLine, heldWords } from "@ducter/protocol/src/write-told.ts";
import { startCore } from "../src/core.ts";
import { standable } from "../src/connections.ts";
import { createDid } from "../src/did.ts";
import { fakeOwnMcp, type FakeServer } from "./fake-mcp.ts";
import { tempDir } from "./helpers.ts";
import { createPartner } from "../../partner/src/partner.ts";
import { fakeRunner } from "../../partner/test/fakes.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 300 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
};

async function boot(o: { fail?: () => boolean } = {}) {
  const t = tempDir();
  const srv: FakeServer = fakeOwnMcp(o);
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5 });
  stops.push(t.cleanup, () => core.stop(), () => srv.stop());
  core.settings.set({ language: "zh" });
  core.setPartner({ onTrigger: () => {} });
  const added = await core.connections.add({ url: `${srv.url}/mcp`, name: "Tasks" });
  if (!added.ok) throw new Error(`couldn't add: ${JSON.stringify(added)}`);
  return { core, srv, id: added.id };
}

const didOf = (core: Awaited<ReturnType<typeof boot>>["core"]) => createDid({ log: core.log, tasks: core.tasks });
const calls = (core: Awaited<ReturnType<typeof boot>>["core"]) => core.log.read({ kinds: ["connection_call"], limit: 500 }).map((e) => e.body as Bodies["connection_call"]);

/** A go kept by the person's words for one action (what without_asking records). */
function keep(core: Awaited<ReturnType<typeof boot>>["core"], id: string, action: string, more: { inverse?: { action: string; by: "you" | "service" }; account?: string } = {}) {
  const r = core.standing.hear(`k:${action}:${Math.random()}`, { kind: "grant", action: "connection_write", quote: "往清单里加待办不用问我", conn: { connectionId: id, connection: "Tasks", action, ...more } }, new Date().toISOString());
  return r!.kept!;
}

test("what the service declares decides: only own data, not destructive, not the floor can stand", async () => {
  const { core, id } = await boot();
  const f = async (a: string) => (await core.connections.facts!(id, a))!;
  expect(await f("add_task")).toMatchObject({ reach: "own", destructive: false, floor: false, title: "Add a to-do", kind: "write" });
  expect((await f("tag_task")).title).toBeUndefined(); // it names itself nothing: clients say it by kind
  expect((await f("send_message")).kind).toBe("message");
  expect(standable(await f("add_task"))).toBe(true);
  expect((await f("complete_task")).inverse).toBe("reopen_task");
  // Reaches people: the service says open world, or Ducter's classification says it's a send.
  expect((await f("share_task")).reach).toBe("people");
  expect((await f("send_message")).reach).toBe("people");
  // Destructive: marked so. D1301: marked nothing at all, with an input nobody can read: it can't be told, so it asks.
  expect((await f("clear_done")).destructive).toBe(true);
  expect(await f("tag_task")).toMatchObject({ destructive: true, reach: "people" });
  // The floor: paying, deleting.
  expect((await f("pay_invoice")).floor).toBe(true);
  expect((await f("delete_task")).floor).toBe(true);
  for (const a of ["share_task", "send_message", "clear_done", "tag_task", "pay_invoice", "delete_task"]) expect(standable(await f(a))).toBe(false);
});

test("Ask each time is the default; the card offers Always do this only for a write that can stand", async () => {
  const { core, id } = await boot();
  const wg = core.writeGoes!;
  const own = await wg.check({ connection: id, action: "add_task", input: { title: "buy milk" }, own: true });
  expect(own.covered).toBeUndefined();
  expect(own.always).toMatchObject({ action: "connection_write", where: [`${id} add_task`], conn: { connectionId: id, action: "add_task", title: "Add a to-do", kind: "write" } });
  for (const a of ["share_task", "send_message", "clear_done", "tag_task", "pay_invoice", "delete_task"]) {
    const g = await wg.check({ connection: id, action: a, input: {}, own: true });
    expect(g.always).toBeUndefined();
    expect(g.covered).toBeUndefined();
  }
});

test("a go said for one action: that action runs with no card; another action on the same connection still asks", async () => {
  const { core, srv, id } = await boot();
  const go = keep(core, id, "add_task");
  const wg = core.writeGoes!;
  const g = await wg.check({ connection: id, action: "add_task", input: { title: "buy milk" }, own: true });
  expect(g.covered?.id).toBe(go.id);
  expect((await wg.check({ connection: id, action: "complete_task", input: { id: "t1" }, own: true })).covered).toBeUndefined();
  const r = await core.connections.runCovered!(id, "add_task", { title: "buy milk" }, undefined, { standing: go.id, said: go.text, what: "加上「买牛奶」" });
  expect(r.ok).toBe(true);
  expect(srv.executed.map((x) => x.name)).toEqual(["add_task"]);
  expect(calls(core).at(-1)).toMatchObject({ op: "write", state: "done", standing: go.id, said: "往清单里加待办不用问我", what: "加上「买牛奶」" });
  // Done for you: their words, and plainly no Undo here (the service names no inverse for add_task).
  const it = didOf(core).query({}).items.find((x) => x.line === "加上「买牛奶」")!;
  expect(it.go).toMatchObject({ by: "said", words: "往清单里加待办不用问我" });
  expect(it.noUndo).toBe(true);
  expect(it.undoWrite).toBeUndefined();
});

test("a write prompted by something read (not the person's own turn) still gets a card, even with a go", async () => {
  const { core, id } = await boot();
  keep(core, id, "add_task");
  const g = await core.writeGoes!.check({ connection: id, action: "add_task", input: { title: "from the mail" }, own: false });
  expect(g.covered).toBeUndefined();
  expect(g.held).toBe("read");
});

test("a write that reaches people never gets a go, said or tapped", async () => {
  const { core, id } = await boot();
  // Even if a go were somehow kept for it, code doesn't run it: its facts say it reaches people.
  keep(core, id, "share_task");
  const g = await core.writeGoes!.check({ connection: id, action: "share_task", input: { to: "lina" }, own: true });
  expect(g.covered).toBeUndefined();
  expect(g.always).toBeUndefined();
});

test("the tap: Go now, a go kept by tap for that connection and action, the next one runs with no card", async () => {
  const { core, srv, id } = await boot();
  const g = await core.writeGoes!.check({ connection: id, action: "add_task", input: { title: "buy milk" }, own: true });
  const body: Bodies["decision"] = { decisionId: "d_tap", question: "往清单里加「买牛奶」？", goLabel: "加上", defaultOption: "hold", reversible: false, write: { connection: id, action: "add_task" }, always: g.always! };
  expect(core.connections.stage(id, "add_task", { title: "buy milk" }, body.decisionId).ok).toBe(true);
  core.log.append({ stream: "channel", origin: "partner", kind: "decision", body });
  const r = core.always!.tap("d_tap");
  expect(r.ok).toBe(true);
  expect(core.decisions.resolution("d_tap")).toMatchObject({ option: "go", always: true });
  const kept = core.standing.list();
  expect(kept).toHaveLength(1);
  expect(kept[0]).toMatchObject({ action: "connection_write", by: "tap", text: "以后这类直接做", conn: { connectionId: id, action: "add_task" } });
  await until(() => srv.executed.length === 1); // the card's own Go ran it, once
  const next = await core.writeGoes!.check({ connection: id, action: "add_task", input: { title: "pay rent reminder" }, own: true });
  expect(next.covered?.id).toBe(kept[0]!.id);
  // A tap is said as a tap in Done for you, never as their words.
  await core.connections.runCovered!(id, "add_task", { title: "x" }, undefined, { standing: kept[0]!.id, said: kept[0]!.text, tapped: true, what: "加上「x」" });
  expect(didOf(core).query({}).items.find((x) => x.line === "加上「x」")!.go).toMatchObject({ by: "said", tapped: true });
});

test("GQ4: two plain Go's on the same action in the same connection, and the next card leads with the offer", async () => {
  const { core, id } = await boot();
  for (const n of [1, 2]) {
    const g = await core.writeGoes!.check({ connection: id, action: "add_task", input: { title: `t${n}` }, own: true });
    expect(g.always?.often).toBeUndefined();
    const body: Bodies["decision"] = { decisionId: `d_${n}`, question: "加？", goLabel: "加上", defaultOption: "hold", reversible: false, write: { connection: id, action: "add_task" }, always: g.always! };
    core.log.append({ stream: "channel", origin: "partner", kind: "decision", body });
    core.decisions.decide(body.decisionId, "go");
  }
  const third = await core.writeGoes!.check({ connection: id, action: "add_task", input: { title: "t3" }, own: true });
  expect(third.always?.often).toBe(true);
});

test("Undo only where an inverse exists: it runs once through the same audited path, then says undone", async () => {
  const { core, srv, id } = await boot();
  const go = keep(core, id, "complete_task");
  expect(go.conn?.inverse).toBeUndefined(); // the service's inverse is read from its facts at run time
  const r = await core.connections.runCovered!(id, "complete_task", { id: "t1" }, undefined, { standing: go.id, said: go.text, what: "勾掉「买牛奶」" });
  expect(r.ok).toBe(true);
  const done = calls(core).at(-1)!;
  expect(done.inverse).toBe("reopen_task");
  let it = didOf(core).query({}).items.find((x) => x.line === "勾掉「买牛奶」")!;
  expect(it.undoWrite).toEqual({ callId: done.callId });
  const u = await core.connections.undo(done.callId);
  expect(u.ok).toBe(true);
  expect(srv.executed.map((x) => x.name)).toEqual(["complete_task", "reopen_task"]);
  expect(srv.executed[1]!.args).toEqual({ id: "t1" });
  expect(calls(core).at(-1)).toMatchObject({ action: "reopen_task", state: "done", undoOf: done.callId });
  it = didOf(core).query({}).items.find((x) => x.line === "勾掉「买牛奶」")!;
  expect(it.undone).toBe(true);
  expect(it.undoWrite).toBeUndefined();
  expect((await core.connections.undo(done.callId)).ok).toBe(false); // once
  expect(srv.executed).toHaveLength(2);
});

test("an inverse the person named when allowing is its Undo", async () => {
  const { core, srv, id } = await boot();
  const go = keep(core, id, "add_task", { inverse: { action: "complete_task", by: "you" } });
  const r = await core.connections.runCovered!(id, "add_task", { id: "t9" }, undefined, { standing: go.id, said: go.text, inverse: "complete_task", what: "加上" });
  expect(r.ok).toBe(true);
  const done = calls(core).at(-1)!;
  expect(done.inverse).toBe("complete_task");
  expect((await core.connections.undo(done.callId)).ok).toBe(true);
  expect(srv.executed.at(-1)!.name).toBe("complete_task");
});

test("a failure is never retried: the same write asks next time, and two errors in a row stop the go", async () => {
  let fail = true;
  const { core, srv, id } = await boot({ fail: () => fail });
  const go = keep(core, id, "add_task");
  const wg = core.writeGoes!;
  const r1 = await core.connections.runCovered!(id, "add_task", { title: "a" }, undefined, { standing: go.id, said: go.text });
  expect(r1.ok).toBe(false);
  expect(srv.executed).toHaveLength(1); // once, never again by itself
  expect(wg.ran(go, false).stopped).toBeUndefined();
  // The same write: it asks (a card), with the failure said first.
  expect((await wg.check({ connection: id, action: "add_task", input: { title: "a" }, own: true })).held).toBe("failed");
  // Another write still goes; a second error in a row stops the go.
  expect((await wg.check({ connection: id, action: "add_task", input: { title: "b" }, own: true })).covered?.id).toBe(go.id);
  await core.connections.runCovered!(id, "add_task", { title: "b" }, undefined, { standing: go.id, said: go.text });
  expect(wg.ran(go, false).stopped).toBe("errors");
  expect(core.standing.list()).toHaveLength(0);
  fail = false;
  expect((await wg.check({ connection: id, action: "add_task", input: { title: "c" }, own: true })).covered).toBeUndefined();
});

test("a burst holds the next one and the go stays (D1301)", async () => {
  const { core, id } = await boot();
  const go = keep(core, id, "add_task");
  const wg = core.writeGoes!;
  for (let i = 0; i < WRITE_BURST_MAX; i++) {
    const g = await wg.check({ connection: id, action: "add_task", input: { title: `t${i}` }, own: true });
    expect(g.covered?.id).toBe(go.id);
    await core.connections.runCovered!(id, "add_task", { title: `t${i}` }, undefined, { standing: go.id, said: go.text });
  }
  const g = await wg.check({ connection: id, action: "add_task", input: { title: "one too many" }, own: true });
  expect(g.covered).toBeUndefined();
  expect(g.held).toBe("burst");
  expect(core.standing.list()).toHaveLength(1);
});

test("a go bounded to one account holds only there", async () => {
  const { core, id } = await boot();
  keep(core, id, "add_task", { account: "home" });
  expect((await core.writeGoes!.check({ connection: id, action: "add_task", account: "home", input: {}, own: true })).covered).toBeDefined();
  expect((await core.writeGoes!.check({ connection: id, action: "add_task", account: "work", input: {}, own: true })).covered).toBeUndefined();
});

test("Never is the connection's own policy.deny: listed, refused, and taken back", async () => {
  const { core, id } = await boot();
  expect(core.connections.setNever!(id, "share_task", true)).toBe(true);
  // Said by what it does until the service's own name for it is looked up; never by its id.
  expect(core.connections.nevers()).toEqual([{ connectionId: id, connection: "Tasks", action: "share_task", kind: "write" }]);
  await core.connections.facts!(id, "share_task");
  expect(core.connections.nevers()[0]).toMatchObject({ title: "Share a to-do" });
  expect(core.connections.stage(id, "share_task", {}, "d_never").ok).toBe(false);
  expect(core.connections.setNever!(id, "share_task", false)).toBe(true);
  expect(core.connections.nevers()).toEqual([]);
  expect(core.connections.stage(id, "share_task", {}, "d_never2").ok).toBe(true);
});

test("taken back by words: it asks again", async () => {
  const { core, id } = await boot();
  keep(core, id, "add_task");
  core.standing.hear("rv", { kind: "revoke", action: "connection_write", quote: "加待办还是先问我", conn: { connectionId: id, action: "add_task" } }, new Date().toISOString());
  expect(core.standing.list()).toHaveLength(0);
  expect((await core.writeGoes!.check({ connection: id, action: "add_task", input: {}, own: true })).covered).toBeUndefined();
});

test("the one line: what went, the first time once more, a stop said plainly; the fallback card's first words", () => {
  expect(toldLine("zh", { done: ["加上「买牛奶」"] })).toBe("按你说的，没问就做了：加上「买牛奶」。");
  expect(toldLine("zh", { done: ["加上「买牛奶」", "加上「交电费」"], first: true })).toContain("以后这类都直接做");
  expect(toldLine("en", { done: ["a", "b", "c", "d", "e"] })).toBe("Done 5 without asking, as you said: a, b, c, and 2 more.");
  expect(toldLine("en", { done: [], stopped: { why: "errors", what: "Add “milk”" } })).toContain("failed twice in a row");
  expect(toldLine("en", { done: [] })).toBeUndefined();
  expect(heldWords("zh", "lost", "Tasks")).toContain("说不准 Tasks 做成没有");
});

test("a second partner's writes get the same: Always do this on its card, and a kept go covers it", async () => {
  const t = tempDir();
  const srv: FakeServer = fakeOwnMcp();
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5, partners: true });
  stops.push(t.cleanup, () => core.stop(), () => srv.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setPartnerFactory(() => ({ onTrigger: () => {} }));
  const added = await core.connections.add({ url: `${srv.url}/mcp`, name: "Tasks" });
  if (!added.ok) throw new Error("couldn't add the fake server");
  const p = core.partners.add({ name: "小臭", about: "记账" });
  const view = core.partnerView(p.ok ? p.partner.id : "");
  const wg = view.writeGoes;
  expect(wg).toBeDefined();
  const offered = await wg!.check({ connection: added.id, action: "add_task", input: { title: "buy milk" }, own: true });
  expect(offered.always).toMatchObject({ action: "connection_write", conn: { connectionId: added.id, action: "add_task" } });
  const go = keep(core, added.id, "add_task");
  expect((await wg!.check({ connection: added.id, action: "add_task", input: { title: "buy milk" }, own: true })).covered?.id).toBe(go.id);
});

test("a second partner keeps a go in the person's own words to it, and its next write is covered", async () => {
  const t = tempDir();
  const srv: FakeServer = fakeOwnMcp();
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5, partners: true });
  stops.push(t.cleanup, () => core.stop(), () => srv.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setPartnerFactory(() => ({ onTrigger: () => {} }));
  const added = await core.connections.add({ url: `${srv.url}/mcp`, name: "Tasks" });
  if (!added.ok) throw new Error("couldn't add the fake server");
  const made = core.partners.add({ name: "小臭", about: "记账" });
  const p2 = made.ok ? made.partner.id : "";
  const view = core.partnerView(p2);
  expect(view.standing).toBe(core.standing);
  const p = createPartner(view, fakeRunner(() => {}).runner, { dir: core.partnerDir(p2), prewarm: false, spine: false, persistState: false, onError: () => {} });
  stops.push(() => p.close());
  const call = (args: Record<string, unknown>) => core.mcp.call({ role: "partner", persona: p2 }, "without_asking", args) as Promise<{ ok: boolean; error?: string }>;
  const ask = { do: "keep", action: "connection_write", connection: added.id, write: "add_task", said: "加待办不用问我" };
  // Words the person never said to it are refused.
  expect((await call(ask)).ok).toBe(false);
  view.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "以后加待办不用问我" } });
  expect(await call(ask)).toMatchObject({ ok: true });
  const g = await view.writeGoes!.check({ connection: added.id, action: "add_task", input: { title: "buy milk" }, own: true });
  expect(g.covered?.text).toBe("加待办不用问我");
});
