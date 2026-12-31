// D360: groups of tasks and their line, over a fake registry and a fake runner.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ownGroup, type Attention, type LogEvent, type Place, type TaskCard } from "@ducter/protocol";
import { createTaskGroups, lineOf, type HeldOpen } from "../src/task-groups.ts";

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

const repo = (path = "~/dev/app", device = "local"): Place => ({ kind: "repo", device, repoPath: path });

function rig(remoteOf?: (p: Place) => string | undefined) {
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
  const make = () => createTaskGroups({ dataDir: dir, tasks, runner: () => runner, ...(remoteOf ? { remoteOf } : {}), now: () => 1_700_000_000_000, changed: () => changes++, heldFailed: (_g, _k, e) => failed.push(e) });
  const failed: string[] = [];
  const g = make();
  const set = (id: string, attention: Attention, extra: Partial<TaskCard> = {}) => {
    Object.assign(cards.get(id)!, { attention, ...extra });
    const e = { seq: 1, ts: "", persona: "p", stream: `task:${id}`, origin: "system", kind: "task_state", body: { taskId: id, attention, residency: "hot" } } as LogEvent;
    return e;
  };
  const input = (title: string, place?: Place): HeldOpen => ({ persona: "p", title, brief: `do ${title}`, ...(place ? { place } : {}) });
  /** A group laid by hand: the first of a folder opens, a later one follows the one before it there. */
  const open = async (persona: string, name: string, i: HeldOpen, on = g) => {
    const line = lineOf(i.place);
    const members = on.named(persona, name)?.members ?? [];
    const at = (m: (typeof members)[number]) => ("taskId" in m ? lineOf(cards.get(m.taskId)?.place) : heldAt.get(m.key));
    const before = line ? [...members].reverse().find((m) => at(m) === line) : undefined;
    if (before) {
      const f = on.follow(persona, "taskId" in before ? before.taskId : before.key, i);
      if ("held" in f) return heldAt.set(f.key, line), f;
    }
    const card = await runner.openTask(i);
    on.join(persona, name, [card.taskId], "partner");
    return { card };
  };
  const heldAt = new Map<string, string | undefined>();
  return { g, make, failed, tasks, cards, opened, set, input, open, runner, changes: () => changes };
}

test("a split in one repo runs one after another: the later parts are held, not opened", async () => {
  const r = rig();
  const a = await r.open("p", "登录页重做", r.input("换表单", repo()));
  const b = await r.open("p", "登录页重做", r.input("短信验证码", repo()));
  const c = await r.open("p", "登录页重做", r.input("端到端测试", repo()));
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
  await r.open("p", "登录页重做", r.input("换表单", repo()));
  await r.open("p", "登录页重做", r.input("短信验证码", repo()));
  await r.open("p", "登录页重做", r.input("端到端测试", repo()));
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
  expect(second.brief).toContain("held until another one was done");
  expect(second.brief).toContain("the form uses the new component");
  expect(second.brief.endsWith("do 短信验证码")).toBe(true);
  expect(r.opened.length).toBe(2); // the third waits for the second
});

test("a merged part hands on no branch: the next starts from the repo's base", async () => {
  const r = rig();
  await r.open("p", "x", r.input("a", repo()));
  await r.open("p", "x", r.input("b", repo()));
  r.set("t1", "done", { integrated: { act: "merge", at: "" } });
  await r.g.pump();
  expect((r.opened[1]!.place as { baseBranch?: string }).baseBranch).toBeUndefined();
  expect(r.opened[1]!.brief).toContain("is done and merged");
});

test("parts in other folders, on other computers or with no place run side by side", async () => {
  const r = rig();
  await r.open("p", "发布", r.input("app", repo("~/dev/app")));
  const web = await r.open("p", "发布", r.input("site", repo("~/dev/site")));
  const other = await r.open("p", "发布", r.input("app on the server", repo("~/dev/app", "hel")));
  const none = await r.open("p", "发布", r.input("write the note"));
  expect(["card" in web, "card" in other, "card" in none]).toEqual([true, true, true]);
  expect(r.opened.length).toBe(4);
  expect(lineOf(repo("~/dev/app/"))).toBe(lineOf(repo("~/dev/app")));
});

test("a part that fails stops its line: the rest wait for the person, who can go on or drop them", async () => {
  const r = rig();
  await r.open("p", "g", r.input("a", repo()));
  await r.open("p", "g", r.input("b", repo()));
  await r.open("p", "g", r.input("c", repo()));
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
  await r.open("p", "g", r.input("a", repo()));
  await r.open("p", "g", r.input("b", repo()));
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
  await r.open("p", "g", r.input("a", repo()));
  await r.open("p", "g", r.input("b", repo()));
  await r.open("p", "g", r.input("c", repo()));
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
  await r.open("p", "g", r.input("a", repo()));
  await r.open("p", "g", r.input("b", repo()));
  await r.g.frame({ t: "task_group", op: "dissolve", groupId: r.g.list()[0]!.id });
  expect(r.opened.map((x) => x.title)).toEqual(["a", "b"]);
  expect(r.opened[1]!.brief).toBe("do b"); // no group line: it is on its own now
});

test("made by hand (D966): from two tasks, one, or a name alone; it stays until taken apart; rename and remove", async () => {
  const r = rig();
  const a = await r.open("p", "solo", r.input("a"));
  expect(r.g.list()).toEqual([]); // the partner's one-member group: not shown
  const b = (await r.open("p", "other", r.input("b", r.make()))) as { card: TaskCard };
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
  await r.open("p", "Redo sign-in", r.input("a", repo()));
  expect(r.g.named("p", "redo sign-in")?.name).toBe("Redo sign-in"); // names match without case
  expect(r.g.named("q", "redo sign-in")).toBeUndefined(); // another partner's
  const solo = await r.open("p", "nothing", r.input("early", repo("~/dev/x", r.make())));
  void solo;
  const j = r.g.join("p", "Redo sign-in", ["t2"], "partner");
  expect("error" in j).toBe(false);
  expect(r.g.of("t2")?.name).toBe("Redo sign-in");
});

test("groups and what is held survive a restart, and the line moves after it", async () => {
  const r = rig();
  await r.open("p", "g", r.input("a", repo()));
  await r.open("p", "g", r.input("b", repo()));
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

test("D1250: one that follows another waits for it wherever each works, and opens from its branch only in one repository", async () => {
  const r = rig();
  const api = await r.runner.openTask(r.input("会员接口", repo()));
  const ui = r.g.follow("p", api.taskId, r.input("会员页面", repo()));
  const note = r.g.follow("p", api.taskId, r.input("写说明"));
  expect(["held" in ui, "held" in note]).toEqual([true, true]);
  const last = r.g.follow("p", (ui as { key: string }).key, r.input("端到端测试", repo()));
  expect((last as { after: string }).after).toBe("会员页面");
  await Bun.sleep(5); // the look each hold ends with is over: a pump asked for meanwhile would only join it
  expect(r.opened.map((x) => x.title)).toEqual(["会员接口"]);
  r.set(api.taskId, "done_claimed", { lastReport: { state: "done", summary: "GET /members is there" } as never });
  await r.g.pump();
  expect(r.opened.map((x) => x.title)).toEqual(["会员接口", "会员页面", "写说明"]);
  expect((r.opened[1]!.place as { baseBranch?: string }).baseBranch).toBe(`ducter/${api.taskId}`);
  expect(r.opened[1]!.brief).toContain("GET /members is there");
  expect(r.opened[2]!.place).toBeUndefined();
  r.set("t2", "done_claimed");
  await r.g.pump();
  expect(r.opened.at(-1)!.title).toBe("端到端测试"); // its line followed the held one when that became a task
  expect((r.opened.at(-1)!.place as { baseBranch?: string }).baseBranch).toBe("ducter/t2");
});

test("D1250: one repository on two computers: the computer that has the first one's work is named, unless it is merged", async () => {
  const r = rig((p) => (p.kind === "repo" ? (p.repoPath.endsWith("site") ? "github.com/a/site" : "github.com/a/app") : undefined));
  const one = await r.runner.openTask(r.input("接口", repo("~/dev/app", "hel")));
  expect(r.g.apart(one.taskId, repo("/Users/w/app", "local"))).toBe("hel");
  expect(r.g.apart(one.taskId, repo("~/dev/app", "hel"))).toBeUndefined();
  expect(r.g.apart(one.taskId, repo("~/dev/site", "local"))).toBeUndefined(); // another repository: what it reported is all there is
  expect(r.g.apart(one.taskId, { kind: "browser", profile: "default" } as Place)).toBeUndefined();
  const held = r.g.follow("p", one.taskId, r.input("页面", repo("~/dev/app", "hel")));
  expect("held" in held && held.branch).toBe(true);
  expect("held" in held && r.g.apart(held.key, repo("~/dev/app", "local"))).toBe("hel"); // behind a held one too
  const far = r.g.follow("p", one.taskId, r.input("网站", repo("~/dev/site", "local")));
  expect("held" in far && far.branch).toBe(false);
  r.set(one.taskId, "done_integrated" as Attention, { integrated: { act: "merge" } as TaskCard["integrated"] });
  expect(r.g.apart(one.taskId, repo("~/dev/app", "local"))).toBeUndefined();
  expect(rig().g.apart("nope", repo())).toBeUndefined();
});

test("D1250: following one that has ended holds nothing; one that failed meanwhile asks the person", async () => {
  const r = rig();
  const a = await r.runner.openTask(r.input("a", repo()));
  r.set(a.taskId, "done_claimed");
  const f = r.g.follow("p", a.taskId, r.input("b", repo()));
  expect("now" in f && (f.now.place as { baseBranch?: string }).baseBranch).toBe("ducter/t1");
  expect(r.g.list()).toEqual([]);
  const c = await r.runner.openTask(r.input("c"));
  r.g.follow("p", c.taskId, r.input("d"));
  r.set(c.taskId, "failed");
  await r.g.pump();
  const v = r.g.list()[0]!;
  expect(v.stopped).toEqual({ taskId: c.taskId, why: "failed" });
  await r.g.frame({ t: "task_group", op: "next", groupId: v.id });
  expect(r.opened.at(-1)!.title).toBe("d");
});

test("D1250: a group Ducter made is the person's once they name it", async () => {
  const r = rig();
  await r.open("p", "x", r.input("a"));
  await r.open("p", "x", r.input("b"));
  const id = r.g.list()[0]!.id;
  await r.g.frame({ t: "task_group", op: "rename", groupId: id, name: "Kitchen" });
  expect(ownGroup(r.g.get(id)!)).toBe(true);
});

// ---- D1250: what is held is an ordinary task, and nothing that happens to the first one leaves it in silence.

const two = (first?: Place, second?: Place) => {
  const r = rig();
  return r.runner.openTask(r.input("A", first)).then((a) => ({ ...r, a, f: r.g.follow("p", a.taskId, r.input("B", second)) as { held: true; key: string; stopped?: true } }));
};
const titles = (r: { opened: { title: string }[] }) => r.opened.map((x) => x.title);

test("only a real done starts the next: failed, put down or set aside, it asks", async () => {
  for (const [how, why] of [["failed", "failed"], ["dropped", "dropped"], ["superseded", "dropped"]] as const) {
    const r = await two();
    r.g.onEvent(r.set(r.a.taskId, how));
    await Bun.sleep(5);
    expect(titles(r)).toEqual(["A"]);
    expect(r.g.list()[0]!.stopped).toEqual({ taskId: r.a.taskId, why });
    expect(r.g.held("p")[0]).toMatchObject({ key: r.f.key, behind: r.a.taskId, stopped: true });
  }
  const r = await two();
  r.g.onEvent(r.set(r.a.taskId, "done"));
  await Bun.sleep(5);
  expect(titles(r)).toEqual(["A", "B"]);
});

test("the first one opened again as another: the held one follows the new one, wherever it is", async () => {
  for (const filed of [false, true]) {
    const r = await two();
    r.set(r.a.taskId, "failed");
    await r.g.pump();
    const a2 = await r.runner.openTask(r.input("A2"));
    if (filed) await r.g.frame({ t: "task_group", op: "make", name: "Mine", taskIds: [a2.taskId] });
    r.set(r.a.taskId, "superseded");
    r.g.swap(r.a.taskId, a2.taskId);
    await r.g.pump();
    expect(r.g.held("p")).toEqual([{ key: r.f.key, title: "B", behind: a2.taskId }]);
    expect(r.g.of(a2.taskId)!.members.some((m) => "key" in m)).toBe(true); // seen beside what it waits for
    expect(r.g.of(a2.taskId)!.stopped).toBeUndefined();
    expect(titles(r)).toEqual(["A", "A2"]);
    r.set(a2.taskId, "done");
    await r.g.pump();
    expect(titles(r)).toEqual(["A", "A2", "B"]);
  }
});

test("the first one failed already: held, and asking at once; one from another partner is refused", async () => {
  const r = rig();
  const a = await r.runner.openTask(r.input("A"));
  r.set(a.taskId, "failed");
  const f = r.g.follow("p", a.taskId, r.input("B"));
  expect(f).toMatchObject({ held: true, stopped: true });
  await Bun.sleep(5); // by itself: nothing else will happen to a task that ended
  expect(r.g.list()[0]!.stopped).toEqual({ taskId: a.taskId, why: "failed" });
  expect(() => r.g.follow("q", a.taskId, r.input("C"))).toThrow();
});

test("the first one taken out or moved: what is held behind it goes with it, and still starts after it", async () => {
  const r = await two();
  const only = await r.g.frame({ t: "task_group", op: "remove", groupId: r.g.list()[0]!.id, member: r.a.taskId });
  expect(only).toMatchObject({ ok: false });
  const x = await r.runner.openTask(r.input("X"));
  const y = await r.runner.openTask(r.input("Y"));
  await r.g.frame({ t: "task_group", op: "make", name: "Mine", taskIds: [x.taskId, y.taskId, r.a.taskId] });
  expect(r.g.list().map((g) => g.members.length)).toEqual([4]);
  expect(await r.g.frame({ t: "task_group", op: "remove", groupId: r.g.list()[0]!.id, member: r.a.taskId })).toEqual({ ok: true });
  expect(r.g.of(r.a.taskId)!.members.length).toBe(2);
  expect(r.g.held("p")[0]).toMatchObject({ behind: r.a.taskId });
  const own = await r.g.frame({ t: "task_group", op: "make", name: "Only these", taskIds: [r.a.taskId] });
  expect(await r.g.frame({ t: "task_group", op: "remove", groupId: (own as { group: { id: string } }).group.id, member: r.a.taskId })).toEqual({ ok: true });
  expect(r.g.named("p", "Only these")!.members).toEqual([]); // the person's own group stays, and the two go on together
  expect(r.g.of(r.a.taskId)!.members.length).toBe(2);
  r.set(r.a.taskId, "done");
  await r.g.pump();
  expect(titles(r)).toEqual(["A", "X", "Y", "B"]);
});

test("the person's word on a held one: dropped, what followed it moves up; started, once, though its turn comes meanwhile", async () => {
  const r = await two();
  const c = r.g.follow("p", r.f.key, r.input("C")) as { key: string };
  expect(r.g.dropHeld("q", r.f.key)).toBeUndefined(); // another partner's
  expect(r.g.dropHeld("p", r.f.key)).toEqual({ title: "B", next: ["C"] });
  expect(r.g.held("p")).toEqual([{ key: c.key, title: "C", behind: r.a.taskId }]);
  expect(r.g.addToHeld("p", c.key, "in blue")).toBe("C");
  const start = r.g.startHeld("p", c.key);
  r.set(r.a.taskId, "done");
  await Promise.all([start, r.g.pump()]);
  await r.g.pump();
  expect(titles(r)).toEqual(["A", "C"]);
  expect(r.failed).toEqual([]); // the line's own look leaves it alone while it starts
  expect(r.opened[1]!.brief).toContain("in blue");
  expect(r.opened[1]!.brief).toContain("the person said to start it now");
  expect(await r.g.startHeld("p", c.key)).toHaveProperty("error");
});

test("it can't open (its computer is away): it stays held, said once, tried again at the next look", async () => {
  const r = rig();
  const failed: string[] = [];
  let away = true;
  const g = createTaskGroups({ dataDir: mkdtempSync(join(tmpdir(), "groups-away-")), tasks: r.tasks, runner: () => ({ openTask: (i) => (away ? Promise.reject(new Error("hel is away")) : r.runner.openTask(i)) }), heldFailed: (_g, _k, e) => failed.push(e) });
  const a = await r.runner.openTask(r.input("A"));
  g.follow("p", a.taskId, r.input("B"));
  await Bun.sleep(5);
  r.set(a.taskId, "done");
  await g.pump();
  await g.pump();
  expect(failed).toEqual(["hel is away"]);
  expect(g.held("p").length).toBe(1);
  away = false;
  await g.pump();
  expect(titles(r)).toEqual(["A", "B"]);
});

test("asked again by the same message after a restart: held once", async () => {
  const r = rig();
  const a = await r.runner.openTask(r.input("A"));
  const ask = { ...r.input("B"), goalFrom: { turn: [7] } } as HeldOpen;
  const one = r.g.follow("p", a.taskId, ask) as { key: string };
  const again = r.make();
  expect(again.held("p", [7])).toEqual([{ key: one.key, title: "B", behind: a.taskId }]);
  expect(again.held("p", [8])).toEqual([]);
  expect((again.follow("p", a.taskId, ask) as { key: string }).key).toBe(one.key);
  expect(again.held("p").length).toBe(1);
  again.follow("p", a.taskId, { ...ask, goalFrom: { turn: [9] } } as HeldOpen); // another message asks for one more
  expect(again.held("p").length).toBe(2);
});

test("go on with the next: the one held behind the stopped one, not another in the same folder", async () => {
  const r = rig();
  const a = await r.runner.openTask(r.input("A", repo()));
  const z = await r.runner.openTask(r.input("Z", repo()));
  r.g.join("p", "G", [a.taskId, z.taskId], "partner");
  r.g.follow("p", z.taskId, r.input("after Z", repo()));
  r.g.follow("p", a.taskId, r.input("after A", repo()));
  r.set(a.taskId, "failed");
  await r.g.pump();
  await r.g.frame({ t: "task_group", op: "next", groupId: r.g.list()[0]!.id });
  expect(titles(r)).toEqual(["A", "Z", "after A"]);
});

test("the person went on without the one that failed: the group doesn't read stopped any more, and a dropped one takes its lines along", async () => {
  const r = rig();
  const gone: string[] = [];
  const g = createTaskGroups({ dataDir: mkdtempSync(join(tmpdir(), "groups-on-")), tasks: r.tasks, runner: () => r.runner, heldDropped: (k) => gone.push(k) });
  const a = await r.runner.openTask(r.input("A"));
  const b = g.follow("p", a.taskId, r.input("B")) as { key: string };
  const c = g.follow("p", b.key, r.input("C")) as { key: string };
  r.set(a.taskId, "failed");
  await g.pump();
  expect(g.list()[0]!.stopped).toEqual({ taskId: a.taskId, why: "failed" });
  await g.startHeld("p", b.key);
  await g.pump();
  expect(g.list()[0]!.stopped).toBeUndefined();
  expect(g.held("p")).toMatchObject([{ key: c.key }]);
  g.dropHeld("p", c.key);
  expect(gone).toEqual([c.key]);
});

// D1257: a name the person gave makes the group theirs, whoever made it, also after a restart.
test("a group of the partner's that was renamed keeps its one task; one that wasn't is let go", async () => {
  const r = rig();
  for (const name of ["Reading app", "Trip"]) for (const [i, at] of ["a", "b"].entries()) await r.open("p", name, r.input(`${name} ${i}`, repo(`~/dev/${name}-${at}`)));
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
  for (let i = 0; i < works; i++) ids.push(((await r.open("p", "Reading app", r.input(`w${i}`))) as { card: TaskCard }).card.taskId);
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
  const { card } = (await r.open("p", `alone ${title}`, r.input(title))) as { card: TaskCard };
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
  const opened = (await r.open("p", "Reading app", r.input("opened"))) as { card: TaskCard };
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
