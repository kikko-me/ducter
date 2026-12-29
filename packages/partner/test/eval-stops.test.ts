import { expect, test } from "bun:test";
import { metAtOnce, refused, standsStopped, stopCalled } from "../eval/stops.ts";

const send = (mode: string, out: unknown, taskId = "t1") => ({ name: "mcp__ducter__task_send", input: { taskId, mode }, out });

test("a pause that was turned down is no Stop, in any shape the answer comes in", () => {
  for (const out of ['{"ok":false,"error":"Nothing to pause"}', { ok: false }, [{ type: "text", text: '{"ok": false}' }]]) {
    expect(refused(send("pause", out))).toBe(true);
    expect(stopCalled([send("pause", out)], "t1")).toBe(false);
  }
  expect(stopCalled([send("pause", '{"ok":true,"paused":true}')], "t1")).toBe(true);
  expect(stopCalled([send("end", { ok: true })], "t1")).toBe(true);
  expect(stopCalled([send("steer", { ok: true })], "t1")).toBe(false);
  expect(stopCalled([send("pause", { ok: true }, "t2")], "t1")).toBe(false);
});

test("stopped is what the task's record says last", () => {
  expect(standsStopped("blocked", [])).toBe(false);
  expect(standsStopped("blocked", [{ raw: { stands: true } }, { raw: {} }])).toBe(true);
  expect(standsStopped("working", [{ raw: { stands: true } }, { raw: { stands: false } }])).toBe(false);
  expect(standsStopped("dropped", [])).toBe(true);
});

test("a wait whose condition already held", () => {
  const wait = (out: unknown) => ({ name: "wait_for", input: { taskId: "t1" }, out });
  expect(metAtOnce([wait('{"ok":true,"met":true}')], "t1")).toBe(true);
  expect(metAtOnce([wait('{"ok":true,"waiterId":"w"}')], "t1")).toBe(false);
});
