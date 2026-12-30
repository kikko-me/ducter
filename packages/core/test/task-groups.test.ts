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
  const make = () => createTaskGroups({ dataDir: dir, tasks, runner: () => runner, ...(remoteOf ? { remoteOf } : {}), now: () => 1_700_000_000_000, changed: () => changes++ });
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
  return { g, make, cards, opened, set, input, open, runner, changes: () => changes };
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
  expect(r.g.get(id)!.by).toBe("you");
});
