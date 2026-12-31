import { stat } from "node:fs/promises";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { testTempDir } from "../../../scripts/test/tmp.ts";

/** A temp dir under the run's one root (scripts/test/tmp.ts): removed by the test, and by the run
 *  on failure or a signal even if the test's own cleanup never ran. */
export function tempDir(): { dir: string; cleanup: () => void } {
  return testTempDir("ducter-core-");
}

export function openTask(log: LogStore, taskId: string, title = "Fix the flaky test", brief = "Fix it.") {
  return log.append({
    stream: `task:${taskId}`,
    origin: "partner",
    kind: "task_open",
    body: { taskId, title, project: "foo", place: { kind: "none" }, harness: "claude-code", brief },
  });
}

export function report(log: LogStore, taskId: string, r: Partial<import("@ducter/protocol").Bodies["report"]>) {
  return log.append({
    stream: `task:${taskId}`,
    origin: "task",
    kind: "report",
    body: { taskId, state: "progress", summary: "Working on it.", questions: [], evidence: [], ...r },
  });
}

/** One turn of the loop, and one trip to the disk behind whatever is already there: what the code under
 *  test started is waited for by its own queue, not by a guess at how long a busy machine takes. */
export const tick = async () => {
  await new Promise((r) => setTimeout(r, 0));
  await stat(import.meta.path);
};

/** D1254: this question was read, and nothing in it goes out: only then may its default go by itself. */
export function quietRead(log: { append: (e: never) => unknown }, question: string, more: object = {}): string {
  const id = `a_${crypto.randomUUID().slice(0, 8)}`;
  log.append({ stream: "asks", origin: "system", kind: "ask_read", body: { id, question, would: "ask", why: "silence", acts: ["own_work"], inside: true, ...more } } as never);
  return id;
}
