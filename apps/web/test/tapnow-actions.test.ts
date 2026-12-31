// D715 (tapnow): every tap that sends an action goes through the shared path in app.ts: its
// own id, the busy book (src/acts.ts), the outcome matched by that id, the second-tap guard and
// the timeout. The guard is deny-by-default, like the shared-controls guard: a view that builds
// an action frame itself fails, and so does an action frame sent without an id.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

const dir = new URL("../src/", import.meta.url);
const src = (f: string) => readFileSync(new URL(f, dir), "utf8");

const ACTION_FRAMES = [
  "task_action",
  "keep_action",
  "handoff_take",
  "handoff_withdraw",
  "letter_take_back",
  "ongoing_action",
  "routine_action",
  "waiter_action",
  "until_action",
  "past_continue",
];

describe("actions go through the shared path (tapnow)", () => {
  test("the shared path exists once, in app.ts, and every action result resolves it", () => {
    const app = src("app.ts");
    for (const frame of ACTION_FRAMES) expect({ frame, hits: app.includes(`t: "${frame}"`) }).toEqual({ frame, hits: true });
    expect(app).toContain("readonly acts = new Acts()");
    expect(app).toContain("this.acts.resolve(f.clientId");
    expect(app).toContain("this.acts.sweep(");
    expect(app).toContain("this.acts.clear()");
  });

  test("a view never builds an action frame itself", () => {
    for (const f of readdirSync(dir).filter((x) => /\.tsx?$/.test(x) && x !== "app.ts")) {
      const body = src(f);
      for (const frame of ACTION_FRAMES) {
        expect({ f, frame, hits: body.includes(`t: "${frame}"`) }).toEqual({ f, frame, hits: false });
      }
    }
  });

  test("app.ts builds every action frame with its tap's id", () => {
    const app = src("app.ts");
    for (const frame of ACTION_FRAMES) {
      const at = app.indexOf(`t: "${frame}"`);
      expect(at).toBeGreaterThan(-1);
      // The object around it: the clientId stands in the same literal (a short window either side).
      const window = app.slice(Math.max(0, at - 260), at + 260);
      expect({ frame, id: /clientId\s*[:,]/.test(window) }).toEqual({ frame, id: true });
    }
  });

  test("the Keep page's release, take, withdraw and life gestures use the shared path", () => {
    const keep = src("keep.tsx");
    for (const call of ["A.releaseItem(", "A.takeHandoff(", "A.withdrawHandoff(", "A.keepAction("]) expect({ call, hit: keep.includes(call) }).toEqual({ call, hit: true });
    // The buttons read the book: busy in the frame, the why one line under, siblings held.
    expect(keep).toContain("A.acting(");
    expect(keep).toContain("A.actErr(");
  });
});