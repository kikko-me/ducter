// The counts one-work.md §21 goes by (scripts/pieces-stops.ts): who went on with work that stood, and what the check
// would have done, told from the record alone.
import { expect, test } from "bun:test";
import { joined, sample, stopsOf, sum, type Row } from "../../../scripts/pieces-stops.ts";

const at = (min: number) => new Date(Date.parse("2026-12-29T08:00:00Z") + min * 60_000).toISOString();
const home = (rows: [number, string, object][]): Row[] => rows.map(([min, kind, body], i) => ({ seq: i + 1, ts: at(min), stream: "task:t1", origin: "system", kind, body: { taskId: "t1", ...body } }));
const state = (attention: string) => ({ attention, residency: "warm", ...(attention === "working" ? { residency: "hot" } : {}) });
const told = (min: number): Row[] => [[0, "rest"], [min, "told"]].map(([m, act], i) => ({ seq: i + 1, ts: at(m as number), stream: "shadow:t1", origin: "system", kind: "piece_shadow", body: { taskId: "t1", act, ...(act === "told" ? { why: "stopped", piece: "p1" } : { rest: "waiting" }) } }));
const LIFE: [number, string, object][] = [[1, "task_state", state("working")], [10, "task_state", state("blocked")]];
const last = (more: [number, string, object][]) => stopsOf(joined(home([...LIFE, ...more].sort((a, b) => a[0] - b[0])), told(20)), "t1").at(-1)!;

test("how long it stood, who went on with it, and that it would have been told first", () => {
  const s = last([[90, "task_event", { role: "user", from: "user", text: "Go on." }], [90, "task_state", state("working")]]);
  expect(s).toMatchObject({ min: 80, by: "person", told: { min: 10, piece: "p1" } });
  expect(sum([s])).toMatchObject({ stops: 1, startedBy: { person: 1 }, wouldStart: 1, soonerMin: { most: 70 }, underStop: 0, afterItsEnd: 0, afterTheirWords: 0 });
});

test("a mistake is found from the record: under a stop, after its end, after words of theirs, a merge under way", () => {
  const stop = (stands: boolean): object => ({ role: "system", from: "runner", raw: { stands } });
  expect(last([[12, "task_event", stop(true)]]).underStop).toBe(true);
  expect(last([[12, "task_event", stop(true)], [13, "task_event", stop(false)]]).underStop).toBeUndefined();
  expect(last([[12, "task_state", state("done")]])).toMatchObject({ afterEnd: true, over: true });
  expect(last([[30, "task_state", state("done")]]).afterEnd).toBeUndefined(); // done only later
  expect(last([[11, "task_event", { role: "user", from: "user", text: "Leave it for today." }]]).spoke).toBe(true);
  expect(last([[12, "pr_merge", { pr: "o/r#1", state: "waiting" }]]).prs).toBe("merging");
  expect(last([[12, "owned_news", { pr: "o/r#1", seen: { state: "merged" } }]]).prs).toBe("over");
});

test("a draw is the same for the same seed, and not the first ones", () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ taskId: "t1", from: at(i), min: 1, at: [i] as [number] }));
  const drawn = (seed: number) => sample(many, 20, seed).map((x) => x.from).join();
  expect([drawn(1) === drawn(1), drawn(1) === drawn(2), drawn(1) === many.slice(0, 20).map((x) => x.from).join()]).toEqual([true, false, false]);
});
