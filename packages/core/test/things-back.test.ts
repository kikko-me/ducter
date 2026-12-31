// D1259: what happened since the person last had the Tasks page in front of them, one time for all their devices.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { ThingView } from "@ducter/protocol";
import { FakeClock } from "../src/clock.ts";
import { openLog } from "../src/log.ts";
import { createThingsBack, SAME_LOOK_MS } from "../src/things-back.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => void)[] = [];
afterEach(() => (stops.reverse().forEach((f) => f()), (stops = [])));
const phone = {}, mac = {};
const HOUR = 3_600_000;

function boot() {
  const t = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-30T08:00:00Z"));
  const log = openLog({ path: join(t.dir, "log.db"), persona: "default", clock });
  let backs = createThingsBack({ log, clock });
  stops.push(t.cleanup, () => log.close?.(), () => backs.stop());
  const add = (kind: string, body: object) => log.append({ stream: "task:x", origin: "system", kind, body } as never);
  const parts: Record<string, string> = { r: "site", m1: "auto:k1" };
  const view = (id: string, state: ThingView["state"], more: Partial<ThingView> = {}) => ({ id, persona: "default", ...(id.startsWith("auto:") ? { auto: "k1" } : { main: id }), name: `The ${id}`, askedAt: "", tasks: [id, ...Object.keys(parts).filter((p) => parts[p] === id)], state, ...more }) as ThingView;
  return {
    clock, log, view,
    look: (who: object, on: boolean) => backs.look(who, on),
    restart: () => (backs.stop(), (backs = createThingsBack({ log, clock }))),
    since: () => backs.since(),
    seen: () => log.read({ kinds: ["things_seen"], limit: 99 }).length,
    ends: (taskId: string, attention = "done", residency = "parked") => add("task_state", { taskId, attention, residency }),
    reports: (taskId: string, news = false, waits = "") => ((e) => add("task_gist", { taskId, reportSeq: e.seq, text: `Of ${taskId}`, waits, ...(news ? { news: true } : {}) }))(add("report", { taskId, state: "progress", summary: "", questions: [], evidence: [] })),
    of: (...list: ThingView[]) => backs.of({ list, thingOf: (id) => parts[id] ?? id, mainOf: (id) => (id.startsWith("auto:") ? undefined : id), nameOf: (id) => (id === "gone" ? undefined : `The ${id}`) }),
  };
}

test("never looked: nothing is said; a look's end is written once, the last device's", () => {
  const x = boot();
  x.ends("site");
  expect(x.of(x.view("site", "done"))).toBeUndefined();
  x.look(phone, true), x.look(mac, true), x.look(mac, true);
  x.look(phone, false), x.look(phone, false);
  expect(x.seen()).toBe(0);
  x.look(mac, false);
  expect([x.seen(), x.since()]).toEqual([1, undefined]); // within the same look: still their first
  x.clock.advance(SAME_LOOK_MS);
  expect(x.since()).toBe(x.clock.now() - SAME_LOOK_MS);
});

test("through one look nothing they read goes away; a screen left for a moment is the same look; the next one starts anew", () => {
  const x = boot();
  x.look(phone, true), x.look(phone, false);
  x.clock.advance(HOUR);
  x.ends("site");
  x.clock.advance(HOUR);
  const done = [{ id: "site", name: "The site" }];
  x.look(phone, true);
  expect(x.of()?.done).toEqual(done);
  x.look(phone, false), x.clock.advance(SAME_LOOK_MS / 2), x.look(mac, true);
  expect(x.of()?.done).toEqual(done);
  x.look(mac, false), x.clock.advance(SAME_LOOK_MS), x.look(mac, true);
  expect(x.of()).toBeUndefined();
});

test("a start in between keeps the time", () => {
  const x = boot();
  x.look(phone, true), x.look(phone, false);
  x.clock.advance(HOUR);
  x.ends("site");
  x.restart();
  expect(x.of()?.done).toEqual([{ id: "site", name: "The site" }]);
});

test("a thing counts once and as its own task came out; one still open, an Auto's round and one they can't see don't", () => {
  const x = boot();
  x.ends("old");
  x.look(phone, true), x.look(phone, false);
  x.clock.advance(HOUR);
  x.ends("old"); // its session closed: it was done before
  x.ends("cv", "failed");
  x.ends("site"), x.ends("r", "failed");
  x.ends("open"), x.ends("m1"), x.ends("gone"), x.ends("put", "dropped");
  const got = x.of(x.view("open", "working"), x.view("auto:k1", "working"));
  expect([got?.done, got?.failed]).toEqual([[{ id: "site", name: "The site" }], [{ id: "cv", name: "The cv" }]]);
  x.ends("cv", "working", "hot"); // taken up again
  expect(x.of()?.failed).toBeUndefined();
});

test("told is the newest line worth it, of a thing under way; what only looked, asks, is done or is an Auto's isn't", () => {
  const x = boot();
  x.reports("before", true);
  x.look(phone, true), x.look(phone, false);
  const list = [x.view("before", "working"), x.view("a", "working"), x.view("b", "waiting"), x.view("c", "waiting"), x.view("asks", "needs_you"), x.view("d", "done"), x.view("auto:k1", "working")];
  for (const [id, news] of [["a", true], ["b", true], ["c", false], ["asks", true], ["d", true], ["m1", true]] as const) x.clock.advance(HOUR), x.reports(id, news);
  const got = x.of(...list)!;
  expect(got.told).toMatchObject({ id: "b", line: "Of b" });
  expect(got.changed).toEqual(["a", "b", "c", "asks", "d", "auto:k1"]);
});
