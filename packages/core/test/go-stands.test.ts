// D1277: a Go on a push is for one target (repository, branch, folder), and Ducter asks again right before each try
// whether it still stands. Whatever the person does through a client is in the task's record. Fakes only.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, Runner, TaskCard } from "@ducter/protocol";
import { startCore } from "../src/core.ts";
import { actOf } from "../src/said-since.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});
const rest = () => new Promise((r) => setTimeout(r, 40));
const OWN = { kind: "repo", device: "local", repoPath: "/r/widget", clone: "acme/widget", branch: "fix/one", worktree: "/w/widget" } as const;
interface Push { clone?: { at: { dir: string; branch: string } }; to?: string }

function home(place: unknown = OWN) {
  const t = tempDir();
  const world = { fails: true, during: undefined as (() => void) | undefined, repo: "acme/widget" as string | undefined, elsewhere: false };
  const pushes: Push[] = [];
  const firsts: unknown[] = [];
  const core = startCore({ dataDir: join(t.dir, "data"), port: 0, push: false, batchMs: 5 });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setRunner({
    harness: { start: async () => Promise.reject(new Error("no model")), available: async () => [] },
    openTask: async (): Promise<TaskCard> => Promise.reject(new Error("no")),
    send: async () => ({ delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
    pushBranch: async (_id: string, clone?: Push["clone"], to?: string, first?: string) => {
      firsts.push(first);
      pushes.push({ ...(clone ? { clone } : {}), ...(to ? { to } : {}) });
      world.during?.();
      if (world.elsewhere) return { ok: false, elsewhere: true as const, message: "It would go somewhere else." };
      return world.fails ? { ok: false, message: "GitHub didn't take it." } : { ok: true, message: "Pushed.", ref: "fix/one", sha: "4f1c2d9e8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e" };
    },
    openPr: async () => ({ ok: false, message: "no" }),
  } as unknown as Runner);
  const open = (p: unknown = place) => {
    core.log.append({ stream: "task:t1", origin: "system", kind: "task_open", body: { taskId: "t1", title: "Fix the widget", project: "", place: p, harness: "codex", brief: "Fix it", untrusted: { from: ["agent"] } } as Bodies["task_open"] });
    core.tasks.setState("t1", "working", "hot");
  };
  open();
  const cards = () => core.log.read({ stream: "channel", kinds: ["decision"], limit: 500 }).map((e) => e.body as Bodies["decision"]);
  const asks = (extra: object = {}): Bodies["decision"] | undefined => {
    const n = cards().length;
    core.log.append({ stream: "task:t1", origin: "task", kind: "report", body: { taskId: "t1", state: "needs_input", summary: "Fixed.", evidence: [], questions: [{ id: "q", text: "Push the fix?", blocking: true, default: "Push", reversible: true, step: "branch_push", ...(world.repo ? { to: world.repo } : {}), ...extra }] } });
    return cards()[n];
  };
  const go = async (extra: object = {}) => {
    const card = asks(extra)!;
    core.decisions.decide(card.decisionId, "go");
    await rest();
    return card;
  };
  /** Asked again: a card, or the pushes made on the Go they had. */
  const again = async (extra: object = {}) => {
    const n = pushes.length;
    world.fails = false;
    const card = asks(extra);
    await rest();
    return { card: !!card, pushes: pushes.slice(n) };
  };
  return { core, world, pushes, firsts, open, asks, go, again };
}
const ASKED = { card: true, pushes: [] };
const clone = (dir: string, branch = "fix/one") => ({ repoDir: dir, branch });

test("the card says where the branch goes, and every push on its Go is held to that repository", async () => {
  const h = home();
  const card = await h.go({ laterPushes: true });
  expect(card.question).toContain("Goes to acme/widget, branch fix/one.");
  expect(card.untrusted).toMatchObject({ branch: "fix/one", to: "acme/widget" });
  expect(await h.again()).toEqual({ card: false, pushes: [{ to: "acme/widget" }] });
  expect(h.pushes.every((p) => p.to === "acme/widget")).toBe(true);
});

const OTHERS: [string, object, (h: ReturnType<typeof home>) => void][] = [
  ["another clone and branch", clone("/s/t1/other", "never-asked"), () => {}],
  ["another clone, the branch by the same name", clone("/s/t1/other"), () => {}],
  ["another repository", {}, (h) => (h.world.repo = "someone/else")],
  ["a repository that can't be read", {}, (h) => (h.world.repo = undefined)],
  ["the same repository, empty now", { first: "empty" }, () => {}],
  ["its branch by another name now", {}, (h) => h.open({ ...OWN, branch: "fix/two" })],
];
for (const failed of [true, false])
  for (const [what, extra, change] of OTHERS)
    test(`a Go ${failed ? "whose push failed" : "for later pushes"} never takes ${what}`, async () => {
      const h = home();
      h.world.fails = failed;
      await h.go(failed ? {} : { laterPushes: true });
      change(h);
      expect(await h.again(extra)).toEqual(ASKED);
    });

test("a Go to an empty repository's first branch: said on the card in the task's language, held to it, and for this push only", async () => {
  const h = home();
  const card = await h.go({ first: "empty", laterPushes: true });
  expect(card.question).toContain("Goes to acme/widget, branch fix/one.\nacme/widget is empty: this branch becomes its first one.");
  expect(card.untrusted!.laterPushes).toBeUndefined();
  expect(h.firsts).toEqual(["empty", "empty"]); // the try, and once more
  expect(await h.again()).toEqual(ASKED); // not empty any more
  const unsure = home().asks({ first: "unsure", laterPushes: true })!;
  expect(unsure.question).toContain("Ducter can't tell which branch of acme/widget is its main one: this one could become it.");
  expect(unsure.untrusted!.laterPushes).toBeUndefined();
  const zh = home();
  expect(zh.asks({ text: "把修复推上去吗？", first: "empty" })!.question).toContain("推到 acme/widget，分支 fix/one。\nacme/widget 还是空的：这个分支会成为它的第一个分支。");
});

test("a failed push is tried again the same way, never from another folder or branch", async () => {
  const h = home();
  await h.go(clone("/s/t1/other", "fix/two"));
  expect(h.pushes).toEqual(Array(2).fill({ clone: { at: { dir: "/s/t1/other", branch: "fix/two" }, fromClone: true }, to: "acme/widget" }));
  const own = home();
  await own.go();
  expect(own.pushes).toEqual(Array(2).fill({ to: "acme/widget" }));
});

test("the branch on the card is the one that goes, whatever the task called it", async () => {
  const h = home();
  expect((await h.go({ branch: "something-else" })).question).toContain("branch fix/one.");
  expect(h.pushes[0]).toEqual({ to: "acme/widget" });
});

test("words that come while the first try runs: no second try, and the Go is over", async () => {
  const h = home();
  h.world.during = () => h.core.log.append({ stream: "task:t1", origin: "task", kind: "task_event", body: { taskId: "t1", role: "user", from: "user", text: "Wait.", raw: { cause: "person" } } });
  await h.go();
  expect(h.pushes).toHaveLength(1);
  h.world.during = undefined;
  expect(await h.again()).toEqual(ASKED);
});

test("a card that could say no destination: its Go pushes nothing, and it is asked again once there is one", async () => {
  const h = home();
  h.world.repo = undefined;
  h.world.fails = false;
  await h.go({ laterPushes: true });
  expect(h.pushes).toEqual([]);
  h.world.repo = "acme/widget";
  expect(await h.again()).toEqual(ASKED);
});

test("a Go once refused as going elsewhere is over, also when its repository is back", async () => {
  const h = home();
  h.world.elsewhere = true;
  await h.go();
  h.world.elsewhere = false;
  expect(await h.again()).toEqual(ASKED);
});

const WORDS: [string, unknown[]][] = [
  ["with words of its own", ["Yes, only this one."]],
  ["in a chat thread", [undefined, { thread: { said: "ok, just this once", messageId: "m1" } }]],
  ["by a message in the conversation", [undefined, { msgSeq: 1 }]],
];
for (const [how, said] of WORDS)
  test(`a Go given ${how} is for one push, never the later ones`, async () => {
    const h = home();
    h.world.fails = false;
    h.core.decisions.decide(h.asks({ laterPushes: true })!.decisionId, "go", ...(said as []));
    await rest();
    expect(h.pushes).toHaveLength(1);
    expect(await h.again()).toEqual(ASKED);
  });

test("what a client only looks at is no act; whatever else it asks of a task is", () => {
  const act = (f: object) => actOf(f as never)?.act;
  for (const t of ["task_history", "task_index", "task_list", "file_open", "open_task", "mention_find"]) expect(act({ t, taskId: "t1" })).toBeUndefined();
  expect(act({ t: "wb", taskId: "t1", req: { op: "read" } })).toBeUndefined();
  expect(act({ t: "wb", taskId: "t1", req: { op: "seen", visit: "v", files: [] } })).toBeUndefined(); // D1285: reading a change to its end
  expect(act({ t: "wb", taskId: "t1", req: { op: "write" } })).toBe("wb write");
  expect(act({ t: "task_action", taskId: "t1", action: "interrupt" })).toBe("task_action interrupt");
  expect(actOf({ t: "task_bulk", taskIds: ["t1", "t2"], op: "later" } as never)?.tasks).toEqual(["t1", "t2"]);
  for (const f of [{ t: "pin", taskId: "t1" }, { t: "past_mark", taskId: "t1", patch: { starred: true } }]) expect(act(f)).toBeUndefined();
  expect(act({ t: "past_mark", taskId: "t1", patch: { going: false } })).toBe("past_mark");
  expect(act({ t: "a_button_nobody_built", taskId: "t1" })).toBe("a_button_nobody_built");
});

test("a button pressed in a client ends the Go; looking at the task doesn't", async () => {
  const h = home();
  const socket = new WebSocket(`${h.core.url}`);
  stops.push(() => socket.close());
  await new Promise((r) => (socket.onopen = r));
  const ws = { send: (f: object) => socket.send(JSON.stringify(f)) };
  ws.send({ t: "hello" });
  await h.go();
  h.core.log.append({ stream: "task:t1", origin: "user", kind: "pieces", body: { taskId: "t1", by: "person", changes: [], seen: true } } as never); // they opened its list
  ws.send({ t: "task_history", taskId: "t1" });
  ws.send({ t: "task_list", taskId: "t1" });
  ws.send({ t: "wb", id: "1", taskId: "t1", req: { op: "changes" } });
  await Bun.sleep(300);
  expect((await h.again()).card).toBe(false);
  h.world.fails = true;
  await h.go({ text: "Push the other fix?" });
  ws.send({ t: "task_action", taskId: "t1", action: "keep" });
  await Bun.sleep(300);
  expect(await h.again()).toEqual(ASKED);
});
