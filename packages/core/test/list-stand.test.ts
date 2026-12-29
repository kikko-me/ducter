// D676 (research/247 §5, "The List stands on its own"): a batch's answer says what it did not
// do and why (one group per reason), never only "ended 0"; and keep_make finds the Keep already on
// the same owner/repo#n and returns it, extended, instead of minting a second with its own rounds.
import { afterEach, describe, expect, test } from "bun:test";
import { createBulk, type BulkPort, type BulkTask } from "../src/bulk.ts";
import { startCore, type Core } from "../src/core.ts";
import { workRef } from "../src/keeps.ts";
import { tempDir } from "./helpers.ts";
import { createPartner } from "../../partner/src/partner.ts";
import { fakeRunner } from "../../partner/test/fakes.ts";

function fake(tasks: BulkTask[], refuse: string[] = []) {
  const calls: string[] = [];
  const byId = new Map(tasks.map((x) => [x.id, { ...x }]));
  const port: BulkPort = {
    task: (id) => byId.get(id),
    end: async (id) => (calls.push(`end:${id}`), byId.get(id)!.attention === "dropped" ? "ended" : "done"),
    interrupt: async (id) => void calls.push(`interrupt:${id}`),
    reopen: async (id) => void calls.push(`reopen:${id}`),
    drop: async (id) => void calls.push(`drop:${id}`),
    undrop: async () => ({ ok: true }),
    switch: async (id) => (calls.push(`switch:${id}`), refuse.includes(id) ? { ok: false, message: "That computer is asleep." } : { ok: true }),
    goOn: async () => true,
    keepOf: () => undefined,
    stopKeep: async () => ({ ok: true }),
    logBatch: () => undefined,
    now: () => 1_000_000,
  };
  return { port, calls };
}
const t = (id: string, attention: string, o: Partial<BulkTask> = {}): BulkTask => ({ id, title: id, attention, harness: "codex", device: "local", ...o });

describe("a batch says what it did not do", () => {
  test("End on 8 working: none ended yet, 8 pending, nothing silently skipped", async () => {
    const ts = Array.from({ length: 8 }, (_, i) => t(`w${i}`, "working"));
    const r = await createBulk(fake(ts).port).run({ op: "end", taskIds: ts.map((x) => x.id) });
    expect(r).toMatchObject({ total: 8, done: 0, pending: 8, skipped: 0, skips: [] });
  });

  test("Move names its skips by reason: finished, imported, and the one its path refused", async () => {
    const f = fake([t("a", "blocked"), t("b", "done"), t("c", "failed"), t("d", "working", { imported: true }), t("e", "needs_you")], ["e"]);
    const r = await createBulk(f.port).run({ op: "move", taskIds: ["a", "b", "c", "d", "e"], device: "hel" });
    expect(r.done).toBe(1);
    expect(r.skipped).toBe(4);
    expect(r.skips).toEqual([
      { why: "finished", n: 2 },
      { why: "imported", n: 1 },
      { why: "refused", n: 1 },
    ]);
    // The groups add up to the count, always.
    expect(r.skips.reduce((n, g) => n + g.n, 0)).toBe(r.skipped);
    expect(f.calls).toEqual(["switch:a", "switch:e"]);
  });

  test("Pause skips the idle, Continue the busy, each its own reason", async () => {
    const ts = [t("w", "working"), t("q", "queued"), t("b", "blocked"), t("n", "needs_you")];
    const p = await createBulk(fake(ts).port).run({ op: "pause", taskIds: ts.map((x) => x.id) });
    expect(p.skips).toEqual([{ why: "idle", n: 2 }]);
    const c = await createBulk(fake(ts).port).run({ op: "continue", taskIds: ts.map((x) => x.id) });
    expect(c.skips).toEqual([{ why: "busy", n: 2 }]);
  });

  test("An end on a task already put down is a skip, not a count, and has nothing to undo", async () => {
    const f = fake([t("a", "blocked"), t("x", "dropped")]);
    const bulk = createBulk(f.port);
    const r = await bulk.run({ op: "end", taskIds: ["a", "x"] });
    expect(r.done).toBe(1);
    expect(r.skips).toEqual([{ why: "finished", n: 1 }]);
    const u = await bulk.undo(r.batchId);
    expect(u).toMatchObject({ ok: true, undone: 1 });
    expect(f.calls).toEqual(["end:a", "end:x", "reopen:a"]);
  });
});

describe("workRef: one key per pull request or issue", () => {
  test("the form and its GitHub links are one key; anything else is none", () => {
    expect(workRef("Wey-Gu/ducter#578")).toBe("wey-gu/ducter#578");
    expect(workRef("https://github.com/wey-gu/Ducter/pull/578")).toBe("wey-gu/ducter#578");
    expect(workRef("https://github.com/wey-gu/ducter/issues/578#issuecomment-1")).toBe("wey-gu/ducter#578");
    expect(workRef("#578")).toBeUndefined();
    expect(workRef("盯到 #578 合并")).toBeUndefined();
  });
});

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function boot(dir: string, endAsk: Parameters<typeof startCore>[0]["keeps"] extends { endAsk?: infer A } | undefined ? A : never = async () => ({})): Core {
  const core = startCore({
    dataDir: dir,
    port: 0,
    batchMs: 5,
    partners: true,
    keeps: { endAsk, endLook: async () => "open", wordsAsk: async () => ({ theirs: true, wider: [] }) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger() {} });
  stops.push(() => core.stop());
  return core;
}

const at = { kind: "time" as const, every: "day" as const, time: "09:00", zone: "personal" as const, tz: "Asia/Shanghai" };

describe("keep_make: one Keep per owner/repo#n", () => {
  test("a second make on the same PR (its link this time) returns the first, extended, and mints no routine", async () => {
    const d = tempDir();
    stops.push(d.cleanup);
    const core = boot(d.dir);
    const first = await core.keeps!.make({ title: "盯 #578", said: "每天早上看一眼 #578", brief: "Look at wey-gu/ducter#578 and say what changed.", wake: { at }, pr: "Wey-Gu/ducter#578" });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.keep.pr).toBe("wey-gu/ducter#578");
    const routines = core.work.routines.views().length;

    // D1221: what it adds to the first one's words is a change like any other: asked for in the person's own message.
    core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "帮我盯到 #578 合并，有新评论就说" } });
    const again = await core.keeps!.make({ turn: { personSaid: true }, title: "跟 578", said: "帮我盯到 #578 合并，有新评论就说", brief: "Watch it.", wake: { at: { ...at, time: "18:00" } }, until: "#578 合并时结束", speaks: "有新评论时", pr: "https://github.com/wey-gu/ducter/pull/578" });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.already).toBe(true);
    expect(again.keep.keepId).toBe(first.keep.keepId);
    // Extended with what it lacked, never re-titled or re-timed.
    expect(again.keep.until).toBe("#578 合并时结束");
    expect(again.keep.speaks).toBe("有新评论时");
    expect(again.keep.title).toBe("盯 #578");
    expect(again.card.id).toBe(first.keep.keepId);
    expect(core.work.routines.views().length).toBe(routines);
    expect(core.keeps!.all().filter((k) => k.life === "on").length).toBe(1);

    // Another PR is another Keep.
    const other = await core.keeps!.make({ title: "盯 #579", said: "也看看 #579", brief: "Look at #579.", wake: { at }, pr: "wey-gu/ducter#579" });
    expect(other.ok && !other.already && other.keep.keepId !== first.keep.keepId).toBe(true);
  });

  test("the PR a Keep's end reads is the same work; a stopped Keep is not, and a bad pr is refused", async () => {
    const d = tempDir();
    stops.push(d.cleanup);
    const core = boot(d.dir, async () => ({ sentence: "#11230 合并时结束", look: { kind: "pr", ref: "pingcap/tidb#11230", what: "merged" } }));
    // A second partner's session: the one that registers its own keep_make (keep-owner-243).
    const added = core.partners.add({ name: "小家" });
    const p2 = added.ok ? added.partner.id : "";
    const p = createPartner(core.partnerView(p2), fakeRunner(() => {}).runner, { dir: core.partnerDir(p2), prewarm: false, spine: false, persistState: false, onError: () => {} });
    stops.push(() => p.close());
    const tool = async (args: Record<string, unknown>) => (await core.mcp.call({ role: "partner", persona: p2 }, "keep_make", { at: { every: "day", time: "10:00" }, ...args })) as { ok: boolean; id: string; already?: boolean; error?: string };

    // Made with no pr: its end, read once by the cheap model (here a fake) on the next sync, names the PR.
    const first = await tool({ title: "盯 11230", said: "盯到 #11230 合并", brief: "Watch pingcap/tidb#11230." });
    expect(first.ok).toBe(true);
    core.keeps!.sync();
    for (let i = 0; i < 50 && !core.keeps!.get(first.id)?.end; i++) await Bun.sleep(10);
    expect(core.keeps!.get(first.id)?.end?.look).toMatchObject({ ref: "pingcap/tidb#11230" });

    const through = await tool({ title: "11230", said: "帮我跟一下 11230", brief: "Follow it.", pr: "pingcap/TiDB#11230" });
    expect(through).toMatchObject({ ok: true, id: first.id, already: true });
    // The default partner's make on the same PR is refused, never a second Keep: it is p2's.
    const theirs = await core.keeps!.make({ title: "11230", said: "盯 11230", brief: "x", wake: { at }, pr: "pingcap/tidb#11230" });
    expect(theirs.ok).toBe(false);
    if (!theirs.ok) expect(theirs.error).toContain("盯 11230");

    expect((await core.keeps!.change(first.id, { act: { action: "stop" } }, { by: "you" })).ok).toBe(true);
    const fresh = await tool({ title: "再盯 11230", said: "再盯一次 #11230", brief: "Watch it again.", pr: "pingcap/tidb#11230" });
    expect(fresh.ok && !fresh.already && fresh.id !== first.id).toBe(true);

    const bad = await core.keeps!.make({ title: "x", said: "x", brief: "x", wake: { at }, pr: "#11230" });
    expect(bad).toMatchObject({ ok: false });
  });
});
