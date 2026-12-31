// D360: groups of tasks and their line, over a fake registry and a fake runner.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Attention, LogEvent, Place, TaskCard } from "@ducter/protocol";
import { createTaskGroups, lineOf, type HeldOpen } from "../src/task-groups.ts";

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

const repo = (path = "~/dev/app", device = "local"): Place => ({ kind: "repo", device, repoPath: path });

function rig() {
  const dir = mkdtempSync(join(tmpdir(), "ducter-groups-"));
  dirs.push(dir);
  const cards = new Map<string, TaskCard>();
  const opened: HeldOpen[] = [];
  let n = 0;
  const tasks = {
    get: (id: string) => cards.get(id),
    list: () => [...cards.values()],
    onHand: () => ({ tasks: [...cards.values()], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [] }),
    setState() {},
  };
  const runner = {
    async openTask(input: HeldOpen): Promise<TaskCard> {
      opened.push(input);
      const id = `t${++n}`;
      const place = input.place?.kind === "repo" ? { ...input.place, branch: `ducter/${id}` } : (input.place ?? { kind: "none" as const });
      const c = { taskId: id, persona: input.persona, title: input.title, project: "", place, harness: "claude-code", attention: "working", residency: "hot", openedAt: "", updatedAt: "" } as TaskCard;
      cards.set(id, c);
      return c;
    },
  };
  let changes = 0;
  const make = () => createTaskGroups({ dataDir: dir, tasks, runner: () => runner, now: () => 1_700_000_000_000, changed: () => changes++ });
  const g = make();
  const set = (id: string, attention: Attention, extra: Partial<TaskCard> = {}) => {
    Object.assign(cards.get(id)!, { attention, ...extra });
    const e = { seq: 1, ts: "", persona: "p", stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention, residency: "hot" } } as LogEvent;
    return e;
  };
  const input = (title: string, place?: Place): HeldOpen => ({ persona: "p", title, brief: `do ${title}`, ...(place ? { place } : {}) });
  return { g, make, cards, opened, set, input, changes: () => changes };
}

test("a split in one repo runs one after another: the later parts are held, not opened", async () => {
  const r = rig();
  const a = await r.g.open("p", "登录页重做", r.input("换表单", repo()));
  const b = await r.g.open("p", "登录页重做", r.input("短信验证码", repo()));
  const c = await r.g.open("p", "登录页重做", r.input("端到端测试", repo()));
  expect("card" in a).toBe(true);
  expect("held" in b && b.after).toBe("换表单");
  expect("held" in c && c.after).toBe("短信验证码");
  expect(r.opened.length).toBe(1); // no agent spent on what waits
  const v = r.g.list()[0]!;
  expect(v.name).toBe("登录页重做");
  expect(v.members.map((m) => ("taskId" in m ? m.taskId : m.title))).toEqual(["t1", "短信验证码", "端到端测试"]);
});

test("when a part is done the next opens from its branch, with a line saying which part it is", async () => {
  const r = rig();
  await r.g.open("p", "登录页重做", r.input("换表单", repo()));
  await r.g.open("p", "登录页重做", r.input("短信验证码", repo()));
  await r.g.open("p", "登录页重做", r.input("端到端测试", repo()));
  r.g.onEvent(r.set("t1", "working"));
  await r.g.pump();
  expect(r.opened.length).toBe(1); // still working: nothing moves
  r.g.onEvent(r.set("t1", "needs_you"));
  await r.g.pump();
  expect(r.opened.length).toBe(1); // it needs the person: the line waits with it
  // A task's result back is done_claimed until it is merged: the line moves on it (D216).
  r.set("t1", "done_claimed", { lastReport: { state: "done", summary: "the form uses the new component" } as never });
  await r.g.pump();
  expect(r.opened.length).toBe(2);
  const second = r.opened[1]!;
  expect(second.place).toMatchObject({ kind: "repo", baseBranch: "ducter/t1" });
  expect(second.brief).toContain('part 2 of 3 of "登录页重做"');
  expect(second.brief).toContain("the form uses the new component");
  expect(second.brief.endsWith("do 短信验证码")).toBe(true);
  expect(r.opened.length).toBe(2); // the third waits for the second
});

test("a merged part hands on no branch: the next starts from the repo's base", async () => {
  const r = rig();
  await r.g.open("p", "x", r.input("a", repo()));
  await r.g.open("p", "x", r.input("b", repo()));
  r.set("t1", "done", { integrated: { act: "merge", at: "" } });
  await r.g.pump();
  expect((r.opened[1]!.place as { baseBranch?: string }).baseBranch).toBeUndefined();
  expect(r.opened[1]!.brief).toContain("is done and merged");
});

test("parts in other folders, on other computers or with no place run side by side", async () => {
  const r = rig();
  await r.g.open("p", "发布", r.input("app", repo("~/dev/app")));
  const web = await r.g.open("p", "发布", r.input("site", repo("~/dev/site")));
  const other = await r.g.open("p", "发布", r.input("app on the server", repo("~/dev/app", "hel")));
  const none = await r.g.open("p", "发布", r.input("write the note"));
  expect(["card" in web, "card" in other, "card" in none]).toEqual([true, true, true]);
  expect(r.opened.length).toBe(4);
  expect(lineOf(repo("~/dev/app/"))).toBe(lineOf(repo("~/dev/app")));
});

test("a part that fails stops its line: the rest wait for the person, who can go on or drop them", async () => {
  const r = rig();
  await r.g.open("p", "g", r.input("a", repo()));
  await r.g.open("p", "g", r.input("b", repo()));
  await r.g.open("p", "g", r.input("c", repo()));
  r.set("t1", "failed");
  await r.g.pump();
  let v = r.g.list()[0]!;
  expect(v.stopped).toEqual({ taskId: "t1", why: "failed" });
  expect(r.opened.length).toBe(1);
  // Go on with the next: b opens (from no branch of a failed part) and says the one before didn't finish.
  const res = await r.g.frame({ t: "task_group", op: "next", groupId: v.id });
  expect(res.ok).toBe(true);
  expect(r.opened.length).toBe(2);
  expect(r.opened[1]!.title).toBe("b");
  expect(r.opened[1]!.brief).toContain("didn't finish");
  v = r.g.list()[0]!;
  expect(v.stopped).toBeUndefined();
  // Drop the rest: c never opens; the tasks stay.
  await r.g.frame({ t: "task_group", op: "drop_rest", groupId: v.id });
  r.set("t2", "done");
  await r.g.pump();
  expect(r.opened.length).toBe(2);
  expect(r.g.list()[0]!.members).toEqual([{ taskId: "t1" }, { taskId: "t2" }]);
});

test("a stopped part continued until it is done moves the line on by itself", async () => {
  const r = rig();
  await r.g.open("p", "g", r.input("a", repo()));
  await r.g.open("p", "g", r.input("b", repo()));
  r.set("t1", "dropped");
  await r.g.pump();
  expect(r.g.list()[0]!.stopped?.why).toBe("dropped");
  r.set("t1", "working");
  await r.g.pump();
  expect(r.g.list()[0]!.stopped).toBeUndefined();
  r.set("t1", "done");
  await r.g.pump();
  expect(r.opened.map((x) => x.title)).toEqual(["a", "b"]);
});

test("the person reorders what is held, switches to side by side, and takes a group apart without losing work", async () => {
  const r = rig();
  await r.g.open("p", "g", r.input("a", repo()));
  await r.g.open("p", "g", r.input("b", repo()));
  await r.g.open("p", "g", r.input("c", repo()));
  const v = r.g.list()[0]!;
  const c = v.members[2]!;
  await r.g.frame({ t: "task_group", op: "move", groupId: v.id, member: "key" in c ? c.key : "", to: 0 });
  expect(r.g.list()[0]!.members.map((m) => ("key" in m ? m.title : m.taskId))).toEqual(["t1", "c", "b"]);
  await r.g.frame({ t: "task_group", op: "order", groupId: v.id, order: "side_by_side" });
  expect(r.opened.map((x) => x.title)).toEqual(["a", "c", "b"]); // all at once now
  // Taking it apart: the tasks stay, the group goes.
  await r.g.frame({ t: "task_group", op: "dissolve", groupId: v.id });
  expect(r.g.list()).toEqual([]);
  expect(r.cards.size).toBe(3);
});

test("dissolving a group opens what was still held, on its own", async () => {
  const r = rig();
  await r.g.open("p", "g", r.input("a", repo()));
  await r.g.open("p", "g", r.input("b", repo()));
  await r.g.frame({ t: "task_group", op: "dissolve", groupId: r.g.list()[0]!.id });
  expect(r.opened.map((x) => x.title)).toEqual(["a", "b"]);
  expect(r.opened[1]!.brief).toBe("do b"); // no group line: it is on its own now
});

test("made by hand (D966): from two tasks, one, or a name alone; it stays until taken apart; rename and remove", async () => {
  const r = rig();
  const a = await r.g.open("p", "solo", r.input("a"));
  expect(r.g.list()).toEqual([]); // the partner's one-member group: not shown
  const b = (await r.make().open("p", "other", r.input("b"))) as { card: TaskCard };
  void b;
  expect((await r.g.frame({ t: "task_group", op: "make" })).ok).toBe(false); // no task, no name
  const one = await r.g.frame({ t: "task_group", op: "make", taskIds: ["t1"], name: "Wrapped" });
  expect(one.ok && one.group?.members.length).toBe(1); // 新建分组… from one row
  const named = await r.g.frame({ t: "task_group", op: "make", name: "读书", persona: "p" });
  expect(named.ok && named.group?.members.length).toBe(0); // a name alone, filled later
  const ok = await r.g.frame({ t: "task_group", op: "make", taskIds: ["t1", "t2"], name: "  周末  出行 " });
  expect(ok.ok && ok.group?.name).toBe("周末 出行");
  expect(ok.ok && ok.group?.by).toBe("you");
  const id = (ok as { group: { id: string } }).group.id;
  await r.g.frame({ t: "task_group", op: "rename", groupId: id, name: "周末" });
  expect(r.g.of("t2")?.name).toBe("周末");
  await r.g.frame({ t: "task_group", op: "remove", groupId: id, member: "t2" });
  expect(r.g.list().some((g) => g.id === id)).toBe(true); // the person's: it stays with one task
  await r.g.frame({ t: "task_group", op: "dissolve", groupId: id });
  expect(r.g.list().some((g) => g.id === id)).toBe(false); // 取消分组: gone, its tasks stay
  void a;
});

test("the partner's name finds its live group; join takes an early-opened part in", async () => {
  const r = rig();
  await r.g.open("p", "Redo sign-in", r.input("a", repo()));
  expect(r.g.wouldHold("p", "redo sign-in", repo())).toBe(true); // names match without case
  expect(r.g.wouldHold("p", "redo sign-in", repo("~/dev/other"))).toBe(false);
  expect(r.g.wouldHold("q", "redo sign-in", repo())).toBe(false); // another partner's
  const solo = await r.make().open("p", "nothing", r.input("early", repo("~/dev/x")));
  void solo;
  const j = r.g.join("p", "Redo sign-in", ["t2"], "partner");
  expect("error" in j).toBe(false);
  expect(r.g.of("t2")?.name).toBe("Redo sign-in");
});

test("groups and what is held survive a restart, and the line moves after it", async () => {
  const r = rig();
  await r.g.open("p", "g", r.input("a", repo()));
  await r.g.open("p", "g", r.input("b", repo()));
  const again = r.make();
  expect(again.list()[0]!.members.length).toBe(2);
  r.set("t1", "done");
  await again.pump();
  expect(r.opened.map((x) => x.title)).toEqual(["a", "b"]);
});

test("a held part that couldn't open is reported, never left waiting in silence (D638)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-groups-"));
  dirs.push(dir);
  const failed: string[] = [];
  const g = createTaskGroups({
    dataDir: dir,
    tasks: { get: () => undefined, list: () => [], onHand: () => ({ tasks: [], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [] }), setState() {} } as never,
    runner: () => ({ openTask: async () => { throw new Error("现在没有 AI agent 能接这个任务。"); } }) as never,
    now: () => 1_700_000_000_000,
    heldFailed: (_groupId, _key, error) => failed.push(error),
  });
  const grp = g.create("p", "记忆提炼", { order: "side_by_side", hand: { shape: "side_by_side", items: [], cap: 3 } });
  g.hold(grp.id, [{ open: { persona: "p", title: "换表单", brief: "do it" } }]);
  for (let i = 0; i < 200 && !failed.length; i++) await new Promise((r) => setTimeout(r, 10));
  expect(failed).toEqual(["现在没有 AI agent 能接这个任务。"]);
  // It stays held (and its line stopped by pump's break), but never silently: the card is told.
  expect(g.get(grp.id)!.members.length).toBe(1);
});

// D1257: a name the person gave makes the group theirs, whoever made it, also after a restart.
test("a group of the partner's that was renamed keeps its one task; one that wasn't is let go", async () => {
  const r = rig();
  for (const name of ["Reading app", "Trip"]) for (const [i, at] of ["a", "b"].entries()) await r.g.open("p", name, r.input(`${name} ${i}`, repo(`~/dev/${name}-${at}`)));
  const [read, trip] = r.g.list();
  expect(read!.named).toBeUndefined();
  await r.g.frame({ t: "task_group", op: "rename", groupId: read!.id, name: "Reader" });
  for (const g of [read!, trip!]) await r.g.frame({ t: "task_group", op: "remove", groupId: g.id, member: (g.members[0] as { taskId: string }).taskId });
  expect(r.make().list().map((g) => [g.name, g.named, g.members.length])).toEqual([["Reader", true, 1]]);
});

// D1257: a group holds twelve works. A review or test of a work in it takes no work's place, and what doesn't fit is said.
const checksOf = (work: string) => ({ role: { as: "review" as const, of: work } });
async function full(r: ReturnType<typeof rig>, works: number, checks: number) {
  const ids: string[] = [];
  for (let i = 0; i < works; i++) ids.push(((await r.g.open("p", "Reading app", r.input(`w${i}`))) as { card: TaskCard }).card.taskId);
  const c: string[] = [];
  for (let i = 0; i < checks; i++) {
    const card = await opens(r, `check ${i}`);
    r.set(card, "working", checksOf(ids[0]!));
    c.push(card);
  }
  if (c.length) await r.g.frame({ t: "task_group", op: "add", groupId: r.g.list()[0]!.id, taskIds: c });
  return { ids, checks: c, group: () => r.g.list().find((g) => g.name === "Reading app")! };
}
/** A task on its own, outside any group. */
async function opens(r: ReturnType<typeof rig>, title: string): Promise<string> {
  const { card } = (await r.g.open("p", `alone ${title}`, r.input(title))) as { card: TaskCard };
  return card.taskId;
}
const idsOf = (g: { members: object[] }) => g.members.map((m) => (m as { taskId?: string }).taskId);

test("D1257: reviews filed in a group take no work's place, by every way in", async () => {
  const r = rig();
  const f = await full(r, 2, 11);
  expect(f.group().members.length).toBe(13);
  const added = await opens(r, "added");
  expect((await r.g.frame({ t: "task_group", op: "add", groupId: f.group().id, taskIds: [added] })).ok).toBe(true);
  const joined = await opens(r, "joined");
  expect(r.g.join("p", "Reading app", [joined], "partner")).not.toHaveProperty("error");
  const opened = (await r.g.open("p", "Reading app", r.input("opened"))) as { card: TaskCard };
  expect(idsOf(f.group())).toEqual([...f.ids, ...f.checks, added, joined, opened.card.taskId]);
  const again = await r.g.frame({ t: "task_group", op: "make", name: "Again", taskIds: idsOf(f.group()) as string[] });
  expect(again.ok && again.group!.members.length).toBe(16);
});

test("D1257: a thirteenth work is refused, said, and stays where it was", async () => {
  const r = rig();
  const f = await full(r, 12, 1);
  const home = (await r.g.frame({ t: "task_group", op: "make", name: "Mine", taskIds: [await opens(r, "x")] })) as { group: { id: string; members: object[] } };
  const x = idsOf(home.group)[0]!;
  expect(await r.g.frame({ t: "task_group", op: "add", groupId: f.group().id, taskIds: [x] })).toEqual({ ok: false, error: expect.stringMatching(/^group_full: /) });
  expect(r.g.of(x)?.name).toBe("Mine");
  expect(r.g.join("p", "Reading app", [x], "partner")).toEqual({ error: expect.stringMatching(/^group_full: /) });
  expect(r.g.of(x)?.name).toBe("Mine");
  const groups = r.g.list().length;
  expect((await r.g.frame({ t: "task_group", op: "make", name: "All", taskIds: [...f.ids, x] })).ok).toBe(false);
  expect(r.g.join("p", "All of them", [...f.ids, x], "partner")).toHaveProperty("error");
  expect(r.g.list().length).toBe(groups); // no empty group left behind
  expect(f.group().members.length).toBe(13);
  // One more review of a work in it still fits.
  const c = await opens(r, "late review");
  r.set(c, "working", checksOf(f.ids[3]!));
  expect((await r.g.frame({ t: "task_group", op: "add", groupId: f.group().id, taskIds: [c] })).ok).toBe(true);
  // A review of a work outside the group is a work here.
  r.set(x, "working", checksOf("elsewhere"));
  expect((await r.g.frame({ t: "task_group", op: "add", groupId: f.group().id, taskIds: [x] })).ok).toBe(false);
});

test("D1257: every to-do of a hand-over is held, up to the most one takes, and one past that is given back", () => {
  const r = rig();
  const failed: string[] = [];
  const g = createTaskGroups({ dataDir: dirs[0]!, tasks: { get: (id: string) => r.cards.get(id) } as never, runner: () => undefined, heldFailed: (_g, key, _e, bind) => failed.push(bind![0]!.ref) && void key });
  const made = g.create("p", "Sweep", { order: "one_by_one", hand: { shape: "one_by_one", items: [] } as never });
  const parts = Array.from({ length: 41 }, (_, i) => ({ open: r.input(`todo ${i}`, repo()), bind: [{ ref: `r${i}` } as never] }));
  expect(g.hold(made.id, parts)!.members.length).toBe(40);
  expect(failed).toEqual(["r40"]);
});
