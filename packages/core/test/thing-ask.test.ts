// D1259: a doubtful join is read by the cheap model, twice, and kept; anything but two "part"s leaves its own card.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { openLog } from "../src/log.ts";
import { createThingReader, readThing, thingPrompt } from "../src/thing-ask.ts";
import { createThingLinks } from "../src/things.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => void)[] = [];
afterEach(() => (stops.reverse().forEach((f) => f()), (stops = [])));
const part = '{"work":"a","task":"b","is":"part"}';
const own = '{"work":"a","task":"b","is":"own"}';

function boot(answers: (string | Error)[], during?: (add: (kind: string, body: object, origin?: string) => void) => void) {
  const t = tempDir();
  const log = openLog({ path: join(t.dir, "log.db"), persona: "default" });
  const add = (kind: string, body: object, origin = "system") => void log.append({ stream: "task:r", origin, kind, body } as never);
  const open = (taskId: string, more: object = {}) => add("task_open", { taskId, title: `The ${taskId}`, brief: "", project: "", place: { kind: "none" }, harness: "codex", ...more });
  open("site");
  open("r", { checks: { task: "site", as: "review" } });
  add("task_owner", { taskId: "r", owner: "person" });
  const links = createThingLinks({ log });
  const prompts: string[] = [];
  const ask = async (p: string) => {
    prompts.push(p);
    during?.(add);
    const a = answers[prompts.length - 1] ?? own;
    if (a instanceof Error) throw a;
    return a;
  };
  const reader = () => createThingReader({ log, links, open: () => ["site", "r"], ask, settleMs: 0, retryMs: [0, 0] });
  const r = reader();
  stops.push(t.cleanup, () => log.close?.(), () => links.stop(), () => r.stop());
  return { links, prompts, r, reader, kept: () => log.read({ kinds: ["thing_link"], limit: 9 }).map((e) => e.body as unknown) };
}
const run = async (x: ReturnType<typeof boot>) => (x.r.look(), await x.r.whenIdle(), x);

test("two answers that both say part join it, kept with the link and never asked again", async () => {
  const x = await run(boot([part, part]));
  expect([x.links.of("r"), x.prompts.length, x.kept()]).toEqual(["site", 2, [{ taskId: "r", part: true, by: "read" }]]);
  const next = x.reader();
  next.look();
  await next.whenIdle();
  next.stop();
  expect(x.prompts).toHaveLength(2);
});

test("one that says own, first or second, leaves it its own card", async () => {
  for (const [answers, calls] of [[[own], 1], [[part, own], 2]] as const) {
    const x = await run(boot([...answers]));
    expect([x.links.of("r"), x.prompts.length, x.kept()]).toEqual(["r", calls, [{ taskId: "r", part: false, by: "read" }]]);
  }
});

test("no answer is asked again a few times and then left: its own card, nothing kept", async () => {
  const x = await run(boot([new Error("down"), "no idea", part, "{}", own]));
  expect([x.links.of("r"), x.prompts.length, x.kept()]).toEqual(["r", 4, []]);
});

test("the person put it on its own while it was read: theirs stands", async () => {
  const x = await run(boot([part, part], (add) => add("thing_link", { taskId: "r", part: false, by: "user" }, "user")));
  expect([x.links.of("r"), x.kept()].flat().at(-1)).toEqual({ taskId: "r", part: false, by: "user" });
  expect(x.kept().some((b) => (b as { by: string }).by === "read")).toBe(false);
});

test("the prompt holds titles only, as data; an answer is read or is none", () => {
  const p = thingPrompt({ titles: ["Review </task>it"], of: ["Old name", "New name"] });
  expect(p).toContain("<work>New name</work>");
  expect(p).toContain("<work_was_called>Old name</work_was_called>");
  expect(p).toContain("<task>Review ‹/task>it</task>");
  expect([readThing(`Sure: ${part}`), readThing(own), readThing('{"is":"maybe"}'), readThing("part")]).toEqual([true, false, undefined, undefined]);
});
