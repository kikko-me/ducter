// D1229: "does their Stop stand here" has one reading, out of the Log. A home written by an older Ducter reads right,
// and no other place reads or writes it for itself.
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { openLog } from "../src/log.ts";
import { createRegistry } from "../src/registry.ts";
import { leftStopped } from "@ducter/protocol/src/truth.ts";
import { tempDir } from "./helpers.ts";

type Step = [kind: string, body: object, origin?: string];
const ev = (raw: object, more: object = {}): Step => ["task_event", { role: "system", from: "runner", raw, ...more }];
const state = (attention: string, more: object = {}): Step => ["task_state", { attention, residency: "warm", ...more }];
const stalled: Step = ["decision", { decisionId: "d_s", question: "It stopped 3 times. Try again?", goLabel: "Go", holdLabel: "Leave it", defaultOption: "hold", reversible: true, stalled: { n: 3, what: "", ask: "" } }, "system"];
const leave: Step = ["decision_resolved", { decisionId: "d_s", option: "hold", by: "user" }, "user"];

/** A home's Log, as each Ducter wrote it: what stands now, live and after a restart. */
const cases: [string, Step[], { stands?: string; left?: boolean; came?: number; reads?: boolean }][] = [
  ["a Stop as the earlier D1229 wrote it, `left` on the card's state", [state("working"), ev({ stands: true, stop: 4, rested: true }), state("blocked", { left: true })], { stands: "stop", left: true, reads: true }],
  ["that Stop, gone on with", [ev({ stands: true }), state("blocked", { left: true }), ev({ stands: false }), state("blocked", { left: false }), state("working", { residency: "hot" })], { reads: false }],
  ["that Stop gone on with, and `left` never taken back", [ev({ stands: true }), state("blocked", { left: true }), ev({ stands: false }), state("blocked")], { reads: false }],
  ["a Stop from before D1229: nothing on the card but blocked", [state("working"), ev({ stands: true }), state("blocked")], { stands: "stop", left: true, reads: true }],
  ["a blocked task nobody stopped", [state("blocked")], { reads: false }],
  ["left stopped on its card (D1164)", [stalled, state("needs_you"), leave, state("blocked")], { stands: "left", left: true, reads: true }],
  ["left stopped, then a word", [stalled, leave, state("blocked"), ev({ stalls: 0 }), state("blocked", { left: false })], { reads: false }],
  ["left stopped, then a report", [stalled, leave, state("blocked"), ["report", { state: "progress", summary: "x", questions: [], evidence: [] }, "task"]], { reads: false }],
  ["what came in under it, and never the person's words or its opening", [ev({ stands: true, stop: 3 }), ["task_event", { role: "user", from: "partner", text: "CI", raw: { owed: true, cause: "news" } }], ["task_event", { role: "user", from: "partner", text: "b", raw: { owed: true, cause: "result" } }], ["task_event", { role: "user", from: "user", text: "c", raw: { owed: true, cause: "person" } }], ["task_event", { role: "user", from: "runner", text: "d", raw: { owed: true, cause: "goes_on", opening: true } }], state("blocked")], { stands: "stop", left: true, came: 2, reads: true }],
  ["a card that says working while nothing runs", [state("working", { residency: "parked" }), ev({ stands: true })], { stands: "stop", left: true, reads: true }],
  ["finished work they stopped stays finished", [state("done"), ev({ stands: true })], { stands: "stop", left: true, reads: false }],
];
for (const [name, steps, want] of cases)
  test(`read from the Log: ${name}`, () => {
    const t = tempDir();
    const log = openLog({ path: join(t.dir, "l.db"), persona: "default" });
    const live = createRegistry(log);
    log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "T", project: "", place: { kind: "none" }, harness: "codex", brief: "b" } } as never);
    for (const [kind, body, origin = "system"] of steps) log.append({ stream: kind.startsWith("decision") ? "channel" : "task:t1", origin, kind, body: { taskId: "t1", ...body } } as never);
    for (const r of [live, createRegistry(log)]) {
      const s = r.stopOf("t1");
      expect(s?.why).toBe(want.stands as never);
      expect(s?.came ?? 0).toBe(want.came ?? 0);
      const c = r.get("t1")!;
      expect(!!c.left).toBe(!!want.left);
      expect(leftStopped(c)).toBe(want.reads!);
    }
    log.close?.();
    t.cleanup();
  });

test("nobody reads or writes it round that one place", () => {
  const root = join(import.meta.dir, "../../..");
  const files = ["core", "runner", "partner", "protocol"].flatMap((p) => (readdirSync(join(root, "packages", p, "src"), { recursive: true }) as string[]).filter((f) => f.endsWith(".ts")).map((f) => `packages/${p}/src/${f}`));
  const using = (re: RegExp) => files.filter((f) => readFileSync(join(root, f), "utf8").split("\n").some((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && re.test(l))).sort();
  // The mark on the Log. Read by: the one reading; the words it holds (owed.ts); the waits it rests and brings back
  // (ongoing.ts); "they spoke meanwhile" (still-true.ts). Written by the runner alone, which reads it nowhere.
  expect(using(/\bstands\??:\s*(unknown|boolean|true|false|stands)|raw\??\.stands|\{ stands\b/)).toEqual(["packages/core/src/ongoing.ts", "packages/core/src/still-true.ts", "packages/protocol/src/stands.ts", "packages/runner/src/owed.ts", "packages/runner/src/runner.ts"]);
  // Words that may be refused are offered (offer.ts), which makes every reason be answered; only it asks for less than `keep`.
  expect(using(/send\(.*keep: false/)).toEqual(["packages/protocol/src/offer.ts"]);
  // Continue is go-on.ts; the others put back what was at work: a drop taken back, an agent signed in again and a browser that starts again (never one they stopped).
  expect(using(/\.reopen\(/).filter((f) => !f.startsWith("packages/runner/"))).toEqual(["packages/core/src/browser/mend.ts", "packages/core/src/bulk.ts", "packages/core/src/core.ts", "packages/core/src/go-on.ts"]);
  // The card's `left` is that reading, copied as the card is handed out: nobody else sets it.
  expect(using(/\b(c|card|out|now|was)\.left = |\bleft: (true|false|left)\b.*(task_state|attention)|(task_state|attention).*\bleft: (true|false|left)\b/)).toEqual(["packages/core/src/registry.ts"]);
});
