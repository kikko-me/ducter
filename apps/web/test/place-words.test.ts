// D1266: the folder on New task's pill comes from the person's words, never from the task before; what they pick
// by hand stands; Start never waits for the answer.
import { afterAll, beforeEach, expect, test } from "bun:test";
import { A } from "../src/app.ts";
import { strings } from "../src/i18n.ts";

const garden = { place: { kind: "folder", device: "local", path: "/h/garden-notes" }, name: "garden-notes", usedAt: "2026-12-30" };
const choir = { place: { kind: "folder", device: "local", path: "/h/choir" }, name: "choir", usedAt: "2026-12-31" };
const api = { place: { kind: "repo", device: "local", repoPath: "/h/api" }, name: "api", remote: "github.com/acme/api" };
const none = { place: { kind: "none" }, name: "" };
let sent: any[] = [];
const say = (words: string) => ((A.nt.words = words), A.readPlaceOfWords(), sent.findLast((f) => f.t === "task_new_place"));
const answer = (ask: any, place?: object) => A.receive({ t: "task_new_place", clientId: ask.clientId, ...(place ? { place } : {}) } as any);
beforeEach(() => {
  A.L = strings("en");
  sent = [];
  A.send = (f) => void sent.push(f);
  A.S.welcomed = true;
  A.status = "connected";
  A.devices = undefined;
  A.nt.words = "";
  A.openNewTask();
  A.receive({ t: "task_new_options", places: [choir, garden, api, none], candidates: [{ harness: "claude-code", reason: { kind: "fit" } }] } as any);
  sent = [];
});
afterAll(() => {
  A.newTaskOptions = undefined;
  A.sheet = null;
  A.nt.words = "";
});

test("no folder until the words name one; then it is on the pill, and goes with Start", () => {
  expect(A.chosenPlace().place.kind).toBe("none");
  const ask = say("sort my garden notes by month");
  expect(ask).toMatchObject({ words: "sort my garden notes by month" });
  A.readPlaceOfWords();
  expect(sent.filter((f) => f.t === "task_new_place")).toHaveLength(1); // the same words are asked once
  answer(ask, garden);
  expect(A.chosenPlace().name).toBe("garden-notes");
  A.startNewTask();
  expect(sent.at(-1)).toMatchObject({ t: "task_new", place: garden.place, find: true });
});

test("Start before the answer, or with words changed since: the home finds it, no folder is claimed", () => {
  say("sort my garden notes");
  A.startNewTask();
  expect(sent.at(-1)).toMatchObject({ t: "task_new", find: true });
  expect(sent.at(-1).place).toBeUndefined();
  A.nt.sending = "";
  answer(say("the choir's plan"), choir);
  A.nt.words = "compare two ways to dry tomatoes";
  A.startNewTask();
  expect(sent.at(-1).place).toBeUndefined();
});

test("words that name none: no folder; an answer to older words changes nothing", () => {
  const old = say("the choir");
  const now = say("the weather this week");
  answer(old, choir);
  expect(A.chosenPlace().place.kind).toBe("none");
  answer(now);
  A.startNewTask();
  expect(sent.at(-1)).toMatchObject({ find: true });
  expect(sent.at(-1).place).toBeUndefined();
});

test("picked by hand, No folder included: nothing is read, and no late answer moves it", () => {
  const ask = say("sort my garden notes");
  A.pickPlace(choir as any);
  answer(ask, garden);
  expect(A.chosenPlace().name).toBe("choir");
  say("sort my garden notes, all of them");
  expect(sent.filter((f) => f.t === "task_new_place")).toHaveLength(1);
  A.startNewTask();
  expect(sent.at(-1)).toMatchObject({ place: choir.place });
  expect(sent.at(-1).find).toBeUndefined();
  A.nt.sending = "";
  A.pickPlace(none as any);
  A.startNewTask();
  expect([sent.at(-1).place, sent.at(-1).find]).toEqual([undefined, undefined]);
});

test("opened from a task, it stays in that task's folder, and nothing is read; a repository's to-do says which one", () => {
  A.openNewTask(garden.place as any);
  say("something about the choir");
  expect(sent.some((f) => f.t === "task_new_place")).toBe(false);
  expect(A.chosenPlace().name).toBe("garden-notes");
  A.openNewTask();
  A.nt.item = { source: "s", kind: "github", ref: "r", label: "#1", where: "acme/api", title: "Crash on start" } as any;
  say("Crash on start");
  expect(A.chosenPlace().name).toBe("api");
});
