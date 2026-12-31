// D1266: where a New task works. It took the folder of the newest task, whoever opened that: Ducter's own repair
// in one repository, three minutes earlier, put the person's research there. Their pick stands; else their words decide.
import { afterEach, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Place, ServerFrame } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../src/core.ts";
import { createPlaceRead, placeQuestion, type PlaceFolder } from "../src/place-read.ts";
import type { DecideQuestion } from "../src/decide.ts";
import { tempDir } from "./helpers.ts";

const stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});
type Opened = Parameters<Runner["openTask"]>[0];
type Answer = (q: DecideQuestion) => Promise<string>;

/** A home with two folders used: the person's own (older), then one only Ducter's own repair used. */
async function boot(answer?: Answer) {
  const t = tempDir();
  const asked: DecideQuestion[] = [];
  const read = async (q: DecideQuestion) => (asked.push(q), { pick: await answer!(q) });
  const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5, ...(answer ? { decide: { backend: () => ({ id: "model" as const, read }) } } : {}), deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }], kind: async () => "laptop" } });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  const opened: Opened[] = [];
  const restarted: { id: string; place: Place; over?: object }[] = [];
  core.setRunner({
    harness: { start: async () => ({}) as never, available: async () => [] },
    async openTask(input: Opened) {
      opened.push(input);
      const taskId = `new${opened.length}`;
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: input.title, project: input.project ?? "", place: input.place ?? { kind: "none" }, harness: "claude-code", brief: input.brief, origin: "you", ...(input.own ? { own: input.own } : {}), ...(input.placeBy ? { placeBy: input.placeBy } : {}), ...(input.placing ? { placing: true as const } : {}) } });
      return core.tasks.get(taskId)!;
    },
    restartAt: async (id: string, place: Place, o?: { over?: object }) => (restarted.push({ id, place, over: o?.over }), { ok: true }),
    send: async () => ({ delivered: "prompted" as const }),
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner);
  const folder = (name: string): Place => (mkdirSync(join(t.dir, name)), { kind: "folder", device: "local", path: join(t.dir, name) });
  const garden = folder("garden-notes");
  const choir = folder("choir");
  const open = (taskId: string, place: Place, more: object) => core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: taskId, project: "", place, harness: "claude-code", brief: "b", ...more } });
  open("t_mine", garden, { origin: "you", own: "tidy the garden notes", cause: { own: true } });
  await Bun.sleep(5);
  open("t_repair", choir, { cause: { routine: "kp_watch" } });
  const frames: ServerFrame[] = [];
  const ws = new WebSocket(core.url);
  ws.onmessage = (m) => frames.push(JSON.parse(String(m.data)));
  await new Promise<void>((r) => (ws.onopen = () => r()));
  stops.push(() => ws.close());
  const send = (f: object) => ws.send(JSON.stringify(f));
  send({ t: "hello" });
  const got = async <T extends ServerFrame["t"]>(k: T, pred: (f: Extract<ServerFrame, { t: T }>) => boolean = () => true) => {
    for (let i = 0; i < 500; i++) {
      const hit = frames.find((f) => f.t === k && pred(f as never));
      if (hit) return hit as Extract<ServerFrame, { t: T }>;
      await Bun.sleep(10);
    }
    throw new Error(`no ${k}`);
  };
  return { core, opened, restarted, asked, garden, choir, send, got };
}
const pathIn = (q: DecideQuestion, name: string) => new RegExp(`^(f\\d+): ${name}`, "m").exec(q.state)?.[1] ?? "none";

test("their own folders come before one only Ducter's own work used, however new that work is", async () => {
  const { send, got, garden, choir } = await boot();
  send({ t: "task_new_options" });
  expect((await got("task_new_options")).places.map((p) => p.place)).toEqual([garden, choir, { kind: "none" }]);
});

test("the words name a folder: it is said while they type, and the task opens there, marked as taken from the words", async () => {
  const { send, got, opened, garden, asked } = await boot(async (q) => pathIn(q, "garden-notes"));
  const words = "sort my garden notes by month";
  send({ t: "task_new_place", words, clientId: "p1" });
  expect((await got("task_new_place")).place?.place).toEqual(garden);
  send({ t: "task_new", words, find: true, clientId: "c1" });
  await got("task_new_result");
  expect(opened[0]).toMatchObject({ place: garden, placeBy: "words", own: words });
  expect(opened[0]!.placing).toBeUndefined();
  expect(asked).toHaveLength(1); // read once for both
  // Folder names and paths, and their words: nothing else is told.
  expect(asked[0]!.state).not.toContain("t_repair");
});

test("words that name none, no reader, a failed read: no folder, never the last one used", async () => {
  for (const answer of [async () => "none", undefined, async () => Promise.reject(new Error("no model"))] as (Answer | undefined)[]) {
    const { send, got, opened } = await boot(answer);
    send({ t: "task_new", words: "compare three ways to dry tomatoes", find: true, clientId: "c1" });
    await got("task_new_result");
    const o = opened[0]!;
    expect(o.place).toEqual({ kind: "none" });
    expect(await o.placing).toBeUndefined();
    expect(o.placeBy).toBeUndefined();
  }
});

test("Start before the answer: the task opens at once and its folder follows; a pick by hand is never read over", async () => {
  let answer!: (s: string) => void;
  const { send, got, opened, garden, choir, asked } = await boot((q) => new Promise((r) => (answer = () => r(pathIn(q, "garden-notes")))));
  send({ t: "task_new", words: "sort my garden notes", find: true, clientId: "c1" });
  await got("task_new_result");
  expect(opened[0]!.place).toEqual({ kind: "none" });
  answer("");
  expect(await opened[0]!.placing).toMatchObject({ place: garden, project: "garden-notes" });
  send({ t: "task_new", words: "sort my garden notes, again", place: choir, picked: true, clientId: "c2" });
  await got("task_new_result", (f) => f.clientId === "c2");
  expect(opened[1]!.place).toEqual(choir);
  expect(opened[1]!.placeBy).toBeUndefined();
  expect(asked).toHaveLength(1);
});

test("a folder taken from the words can be changed on the task; one they picked themselves can't be swapped that way", async () => {
  const { send, got, restarted, garden, choir } = await boot(async (q) => pathIn(q, "garden-notes"));
  send({ t: "task_new", words: "sort my garden notes", find: true, place: garden, clientId: "c1" });
  const { taskId } = await got("task_new_result");
  send({ t: "task_action", taskId, action: "start_in", place: choir });
  expect(await got("action_result" as never)).toMatchObject({ ok: true });
  expect(restarted).toEqual([{ id: taskId!, place: choir, over: { project: "choir", projectKey: expect.any(String), projectName: "choir" } }]);
  send({ t: "task_action", taskId: "t_mine", action: "start_in", place: choir });
  await Bun.sleep(100);
  expect(restarted).toHaveLength(1);
});

test("the reader's answer counts only for a folder on the list and by words that are in the message", () => {
  const folders: PlaceFolder[] = [{ name: "choir", path: "/h/choir", also: ["singers"], place: { kind: "folder", device: "local", path: "/h/choir" } }];
  const q = placeQuestion("A plan for the Choir, one page", folders);
  expect(q.state).toContain("f1: choir, also called singers (/h/choir)");
  expect(q.pickOf!({ words: "the choir", pick: "f1" })).toBe("f1");
  expect(q.pickOf!({ words: "the singers", pick: "f1" })).toBe("none"); // not what they said
  expect(q.pickOf!({ words: "", pick: "f1" })).toBe("none");
  expect(q.pickOf!({ pick: "none" })).toBe("none");
});

test("off the list, or no folders at all: none", async () => {
  const at = (pick: string) => createPlaceRead(async () => ({ pick, backend: "model", ms: 1 }));
  const f: PlaceFolder[] = [{ name: "a", path: "/a", place: { kind: "folder", device: "local", path: "/a" } }];
  expect(await at("f9")("a", f)).toBeUndefined();
  expect(await at("f1")("a", [])).toBeUndefined();
  expect((await at("f1")("a", f))?.folder).toBe(f[0]);
});

test("an app from before this sends the first folder it was offered: nobody picked it, so the words decide; any other place it sends was picked", async () => {
  const { send, got, opened, garden, choir } = await boot(async () => "none");
  send({ t: "task_new_options" });
  expect((await got("task_new_options")).places[0]!.place).toEqual(garden);
  const start = async (clientId: string, more: object) => {
    send({ t: "task_new", words: "compare three ways to dry tomatoes", clientId, ...more });
    await got("task_new_result", (f) => f.clientId === clientId);
    const o = opened.at(-1)!;
    return [o.place, await o.placing, o.placeBy];
  };
  expect(await start("a", { place: garden })).toEqual([{ kind: "none" }, undefined, undefined]);
  expect(await start("b", { place: choir })).toEqual([choir, undefined, undefined]);
  expect(await start("c", { place: garden, picked: true })).toEqual([garden, undefined, undefined]);
});

test("a folder picked on the task while the home still reads their words: that pick goes to the runner", async () => {
  const { core, send, got, restarted, choir } = await boot();
  core.log.append({ stream: "task:t_reading", origin: "system", kind: "task_open", body: { taskId: "t_reading", title: "x", project: "", place: { kind: "none" }, harness: "codex", brief: "x", origin: "you", placing: true } as never });
  await Bun.sleep(20);
  send({ t: "task_action", taskId: "t_reading", action: "start_in", place: choir });
  expect(await got("action_result" as never)).toMatchObject({ ok: true });
  expect(restarted).toMatchObject([{ id: "t_reading", place: choir }]);
});
