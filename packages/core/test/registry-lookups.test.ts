// 2027-01-01 (hel, `ducter profile`): 37 % of Ducter's work was two questions asked once for every task in every
// list it draws: which tasks have this pull request, and which repositories Ducter knows. Each copied every
// card. They answer from the cards themselves now, and copy none. Counted.
import { afterEach, expect, spyOn, test } from "bun:test";
import { join } from "node:path";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import * as plain from "../src/plain-copy.ts";
import { createRegistry } from "../src/registry.ts";
import { tempDir } from "./helpers.ts";

let cleanup = () => {};
afterEach(() => cleanup());

test("the tasks of a pull request and the repositories Ducter knows are answered without copying a card", () => {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-16T06:00:00Z"));
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default", clock });
  cleanup = () => {
    log.close?.();
    t.cleanup();
  };
  const tasks = createRegistry(log, clock);
  const open = (id: string, projectKey: string) =>
    log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: id, project: "site", projectKey, place: { kind: "none" }, harness: "claude-code", brief: "Fix it." } as never });
  open("t1", "github.com/Acme/Site");
  open("t2", "/home/ada/notes");
  open("t3", "/home/ada/notes");
  const pr = (id: string, ref: string) => log.append({ stream: `task:${id}`, origin: "task", kind: "owned_news", body: { taskId: id, pr: ref, seen: { state: "open" } } as never });
  pr("t2", "Acme/Docs#7");
  pr("t3", "acme/docs#8");

  const copy = spyOn(plain, "plainCopy");
  try {
    expect(tasks.onPr("acme/docs#7")).toEqual(["t2"]);
    expect(tasks.onPr("acme/docs#70")).toEqual([]);
    expect([...tasks.repos()].sort()).toEqual(["acme/docs", "acme/site"]);
    expect(copy).not.toHaveBeenCalled();
  } finally {
    copy.mockRestore();
  }
  // What a task gets later counts at once.
  pr("t1", "acme/site#9");
  expect(tasks.onPr("Acme/Site#9")).toEqual(["t1"]);
});
