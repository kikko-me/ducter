// D966 (3): the partner files a new task into a group the person made: it goes in as one more task
// (never held as a split's next part), the group says so once (filed), and taking it out clears it.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Place, TaskCard } from "@ducter/protocol";
import { createTaskGroups } from "../src/task-groups.ts";

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});
const repo: Place = { kind: "repo", device: "local", repoPath: "~/dev/mem" };

function rig() {
  const dir = mkdtempSync(join(tmpdir(), "ducter-filed-"));
  dirs.push(dir);
  const cards = new Map<string, TaskCard>();
  const card = (id: string, title: string, attention = "done") =>
    cards.set(id, { taskId: id, persona: "p", title, project: "", place: repo, harness: "claude-code", attention, residency: "parked", openedAt: "", updatedAt: "" } as TaskCard);
  const tasks = { get: (id: string) => cards.get(id), list: () => [...cards.values()], onHand: () => ({ tasks: [...cards.values()], counts: { needs_you: 0, working: 0, waiting: 0, done_today: 0 }, waiters: [] }), setState() {} };
  const make = () => createTaskGroups({ dataDir: dir, tasks, runner: () => ({ openTask: async () => { throw new Error("no open here"); } }), now: () => 1_700_000_000_000, changed: () => {} });
  return { g: make(), make, card };
}

test("a group the person made is named even with nothing live, and never holds a new task", async () => {
  const { g, card } = rig();
  card("a", "Redo Wrapped's year insights");
  const r = await g.frame({ t: "task_group", op: "make", name: "Wrapped", taskIds: ["a"] });
  expect(r.ok).toBe(true);
  expect(g.named("p", "Wrapped")?.by).toBe("you");
});

test("the partner files a task in: the group says so; taking it out clears it; it survives a restart", async () => {
  const { g, make, card } = rig();
  card("a", "Redo Wrapped's year insights");
  card("b", "A vertical share card for Wrapped", "working");
  const made = await g.frame({ t: "task_group", op: "make", name: "Wrapped", taskIds: ["a"] });
  const id = made.ok ? made.group!.id : "";
  g.join("p", "Wrapped", ["b"], "partner");
  const v = g.list().find((x) => x.id === id)!;
  expect(v.filed).toEqual({ taskId: "b", at: new Date(1_700_000_000_000).toISOString() });
  expect(v.members.map((m) => ("taskId" in m ? m.taskId : ""))).toEqual(["a", "b"]);
  expect(make().list().find((x) => x.id === id)?.filed?.taskId).toBe("b");
  await g.frame({ t: "task_group", op: "remove", groupId: id, member: "b" });
  expect(g.list().find((x) => x.id === id)?.filed).toBeUndefined();
});

test("the person adding a task never says filed", async () => {
  const { g, card } = rig();
  card("a", "one");
  card("b", "two");
  const made = await g.frame({ t: "task_group", op: "make", name: "Mine", taskIds: ["a"] });
  await g.frame({ t: "task_group", op: "add", groupId: made.ok ? made.group!.id : "", taskIds: ["b"] });
  expect(g.list()[0]?.filed).toBeUndefined();
});
