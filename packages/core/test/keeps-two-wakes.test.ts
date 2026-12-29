// D892 (the author's call, 2026-12-07): one Auto may have both an inbox and a `when`.
// "收报销，每月 1 日把上个月的导出成 CSV" is one Keep: work handed to its address wakes it piece by
// piece (perItem, as before), and its own clock wakes a fresh round with its own words in the Auto's
// context. One card, one owner, one page: the routine under its clock is never a routine or a Keep
// of its own, and its rounds stand among the Auto's.
import { afterEach, describe, expect, test } from "bun:test";
import type { KeepBody, TaskCard } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../src/core.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

const briefs: string[] = [];
function boot(dir: string) {
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, keeps: { endAsk: async () => ({}) }, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }], kind: async () => "laptop" } });
  core.setPartner({ onTrigger: () => {} });
  let n = 0;
  core.setRunner({
    harness: { start: async () => ({}) as never, available: async () => [] },
    async openTask(input: Parameters<Runner["openTask"]>[0]): Promise<TaskCard> {
      const taskId = `run${++n}`;
      briefs.push(input.brief);
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: input.title, project: "", place: { kind: "none" }, harness: input.harness ?? "claude-code", brief: input.brief } });
      core.tasks.setState(taskId, "working", "hot");
      return core.tasks.get(taskId)!;
    },
    send: async () => ({ delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner);
  return core;
}

const monthly = { kind: "time" as const, every: "month" as const, dayOfMonth: 1, time: "09:00", zone: "personal" as const, tz: "Asia/Shanghai" };
const said = "帮我照看报销，名字叫「报销核对」，收件地址用 expense-claims。每笔报销核对票据和金额，不对就问提交的人。每月 1 日把上个月的记录导出成 CSV 给我。";

async function made(core: ReturnType<typeof boot>) {
  const r = await core.keeps!.make({ title: "报销核对", said, brief: "核对每笔交来的报销。", wake: { address: true, at: monthly }, atDoes: "把上个月的记录导出成 CSV", inbox: "expense-claims" });
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe("D892: one Auto, an inbox and its own times", () => {
  test("one Keep with both wakes; its clock is never a routine or a Keep of its own", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    const core = boot(t.dir);
    stops.push(() => core.stop());
    const keeps = core.keeps!;
    const before = keeps.all().length;
    const r = await made(core);
    const k = keeps.get(r.keep.keepId)!;
    expect(k.from.kind).toBe("helper");
    expect(k.run).toBe("perItem");
    expect(k.clock?.does).toBe("把上个月的记录导出成 CSV");
    expect(k.wakes.map((w) => w.kind)).toEqual(["arrives", "changes", "at"]);
    expect(k.wakes[2]).toMatchObject({ kind: "at", does: "把上个月的记录导出成 CSV" });
    // The card shows both wakes, each its own row.
    expect(r.card.when).toBeTruthy();
    expect(r.card.also).toMatchObject({ does: "把上个月的记录导出成 CSV" });
    expect(r.card.also!.when).toBe((k.wakes[2] as { words: string }).words);

    // The routine under its clock is marked with the Auto, and no sync makes a second Keep of it.
    const rt = core.work.routines.get(k.clock!.routineId)!;
    expect(rt.keep).toBe(k.keepId);
    expect(rt.brief).toContain("把上个月的记录导出成 CSV");
    expect(rt.brief).toContain("报销核对");
    keeps.sync();
    expect(keeps.all().length).toBe(before + 1);
    expect(keeps.all().filter((x) => x.from.kind === "routine" && x.from.routineId === rt.routineId)).toHaveLength(0);
    // Not in Ongoing, and not in the routines a client lists.
    expect(core.ongoing.list(core.persona.id).some((x) => x.id === rt.routineId)).toBe(false);

    // Its sheet says when its clock wakes next; its page offers its times to change.
    const s = keeps.sheet(k.keepId)!;
    expect(s.nextAt).toBeTruthy();
    expect(s.wakes.some((w) => w.kind === "arrives")).toBe(true);
    const p = keeps.page(k.keepId)!;
    expect(p.editable).toEqual(expect.arrayContaining(["at", "cap", "address"]));
    expect(p.at).toMatchObject({ every: "month", dayOfMonth: 1, time: "09:00" });

    // Its file holds both: `inbox` and `when`.
    const spec = keeps.specOf(k.keepId);
    expect(spec.ok).toBe(true);
    if (spec.ok) {
      expect(spec.spec.address).toBe("expense-claims");
      expect(spec.spec.at).toMatchObject({ every: "month", dayOfMonth: 1, time: "09:00" });
    }
  });

  test("Look now runs its timed round, recorded among the Auto's rounds, and it hears the Auto's rules", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    const core = boot(t.dir);
    stops.push(() => core.stop());
    const keeps = core.keeps!;
    const r = await made(core);
    const id = r.keep.keepId;
    const rid = keeps.get(id)!.clock!.routineId;
    expect(await keeps.act(id, { action: "look_now" }, "tap")).toMatchObject({ ok: true });
    for (let i = 0; i < 50 && !core.work.routines.get(rid)?.running; i++) await Bun.sleep(10);
    const task = core.work.routines.get(rid)!.running!;
    expect(task).toBeTruthy();
    expect(briefs.at(-1)).toContain("把上个月的记录导出成 CSV");
    // Its round is the Auto's: on its page, on its sheet, and its task names the Auto.
    const page = keeps.page(id)!;
    expect(page.rounds.some((x) => x.woke === "time" && x.taskId === task)).toBe(true);
    expect(keeps.sheet(id)!.taskIds).toContain(task);
    expect(keeps.ofTask(task)).toMatchObject({ id, name: "报销核对" });
    // A rule changed later is what its next timed round hears.
    await keeps.change(id, { speaks: "导出完成就告诉我" }, { by: "you" });
    expect(keeps.rulesFor({ routineId: rid })).toContain("导出完成就告诉我");
  });

  test("its times change on its page; a pause holds both wakes; a stop ends both", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    const core = boot(t.dir);
    stops.push(() => core.stop());
    const keeps = core.keeps!;
    const r = await made(core);
    const id = r.keep.keepId;
    const rid = keeps.get(id)!.clock!.routineId;
    const c = await keeps.change(id, { at: { ...monthly, dayOfMonth: 2 } }, { by: "you" });
    expect(c.ok).toBe(true);
    expect(core.work.routines.get(rid)!.trigger).toMatchObject({ dayOfMonth: 2 });
    const at = keeps.get(id)!.wakes.find((w) => w.kind === "at") as { words: string; does?: string };
    expect(at.words).toBe(core.work.routines.get(rid)!.triggerWords);
    expect(at.does).toBe("把上个月的记录导出成 CSV");

    expect((await keeps.act(id, { action: "pause" }, "tap")).ok).toBe(true);
    expect(core.work.routines.get(rid)!.state).toBe("paused");
    expect((await keeps.act(id, { action: "resume" }, "tap")).ok).toBe(true);
    expect(core.work.routines.get(rid)!.state).toBe("active");
    await keeps.act(id, { action: "stop" });
    expect(core.work.routines.get(rid)!.state).toBe("ended");
    expect(keeps.get(id)!.life).toBe("stopped");
  });

  test("an inbox Auto takes its own times by talking; a watch beside an address is refused; old Keeps are unchanged", async () => {
    const t = tempDir();
    stops.push(t.cleanup);
    const core = boot(t.dir);
    stops.push(() => core.stop());
    const keeps = core.keeps!;
    const plain = await keeps.make({ title: "发票归档", said: "开个帮手，我的 agent 把发票交给它归档", brief: "归档发票。", wake: { address: true } });
    if (!plain.ok) throw new Error(plain.error);
    const k0: KeepBody = keeps.get(plain.keep.keepId)!;
    expect(k0.clock).toBeUndefined();
    expect(k0.wakes).toEqual([{ kind: "arrives" }, { kind: "changes" }]);
    expect(plain.card.also).toBeUndefined();
    // The page doesn't offer times it hasn't got; the partner may give it some.
    expect(keeps.page(k0.keepId)!.editable).not.toContain("at");
    expect(await keeps.change(k0.keepId, { at: monthly }, { by: "you" })).toMatchObject({ ok: false });
    const c = await keeps.change(k0.keepId, { at: monthly }, { by: "partner", keepAnyway: true });
    expect(c.ok).toBe(true);
    if (c.ok) expect(c.edits).toEqual([{ field: "at", to: expect.any(String) }]);
    expect(keeps.get(k0.keepId)!.clock?.routineId).toBeTruthy();

    const bad = await keeps.make({ title: "x", said: "x", brief: "x", wake: { address: true, watch: { kind: "condition", condition: "x", watch: { kind: "page", url: "https://example.com" } } as never } });
    expect(bad.ok).toBe(false);
    const once = await keeps.make({ title: "y", said: "y", brief: "y", wake: { address: true, at: { ...monthly, every: "once", date: "2027-01-01" } } });
    expect(once.ok).toBe(false);
  });
});
