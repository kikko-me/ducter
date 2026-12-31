// D1280: when somebody opened Tasks, and on which face. One line each in <dataDir>/tasks-opened.jsonl, and nothing
// else: no device, no person, no task. It stays on the home, is sent nowhere, and holds the newest lines only.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { realClock, type Clock } from "./clock.ts";

export const TASKS_OPENED = "tasks-opened.jsonl";
/** About a year at the busiest measured day (30 openings). */
export const OPENED_MAX = 10_000;

const linesOf = (file: string): string[] => {
  try {
    return readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
};

export function createTasksOpened(dataDir: string, clock: Pick<Clock, "now"> = realClock): (face: "list") => void {
  const file = join(dataDir, TASKS_OPENED);
  let n: number | undefined;
  let cut = false;
  return (face) => {
    try {
      if (n === undefined || n >= OPENED_MAX) {
        let lines = linesOf(file);
        if (lines.length >= OPENED_MAX) {
          lines = lines.slice(-OPENED_MAX / 2);
          writeFileSync(file, `${lines.join("\n")}\n`, { mode: 0o600 });
        }
        n = lines.length;
        cut = !readFileSync(file, { encoding: "utf8", flag: "a+" }).endsWith("\n") && n > 0; // a crash left half a line
      }
      appendFileSync(file, `${cut ? "\n" : ""}${JSON.stringify({ at: new Date(clock.now()).toISOString(), face })}\n`, { mode: 0o600 });
      cut = false;
      n++;
    } catch {
      // A count nobody waits for: a full disk is said elsewhere.
    }
  };
}
