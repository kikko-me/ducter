// D1260: a pull request whose checks failed is said with what happens next, quietly; red is for what really
// failed; and no name stands over an empty line. The made-up tasks are the Mac's too
// (packages/protocol/fixtures/checks-said.json, checks_said_d1260_test.go).
import { afterAll, expect, test } from "bun:test";
import { A } from "../src/app.ts";
import { strings } from "../src/i18n.ts";
import { signOf, rowSays, type RowRoom } from "../src/row-says.ts";
import { Store } from "../src/store.ts";
import { headChecks, prChipTone } from "../src/task-head.tsx";
import raw from "../../../packages/protocol/fixtures/checks-said.json";
import { stamped } from "./at-work-board.ts";

const had = { S: A.S, L: A.L, route: A.route, send: A.send };
afterAll(() => void Object.assign(A, had));
type Fx = { tasks: { taskId: string; prs?: { state: string }[] }[]; want: Record<string, { mark: string; ink: string; says: string; opened?: string[]; why?: string }> };
function home(lang: "en" | "zh", change?: (f: Fx) => void): Fx {
  const f = structuredClone(stamped(raw, lang)) as Fx;
  change?.(f);
  A.S = new Store();
  A.L = strings(lang);
  A.send = (() => true) as never;
  A.S.welcomed = true;
  A.route = { name: "conv" };
  A.receive({ t: "on_hand", onHand: { tasks: f.tasks, counts: {}, waiters: [] } } as never);
  return f;
}
const says = (id: string, room: RowRoom = "board") => rowSays(A.S.tasks.get(id)!, { room });

for (const lang of ["en", "zh"] as const)
  test(`each row says what happens next (${lang})`, () => {
    const f = home(lang);
    for (const room of ["board", "list", "phone"] as const)
      for (const [id, w] of Object.entries(f.want)) {
        const s = says(id, room);
        expect([id, room, s.mark, s.ink, s.sentence]).toEqual([id, room, w.mark, w.ink, w.says] as never);
      }
    for (const [id, w] of Object.entries(f.want)) if (w.opened) expect([id, headChecks(A.S.tasks.get(id)!)]).toEqual([id, w.opened] as never);
  });

test("being fixed ends with the work on it", () => {
  home("en", (f) => Object.assign(f.tasks.find((x) => x.taskId === "builds")!, { attention: "blocked", residency: "parked", truth: { state: "waiting" } }));
  expect(says("android").sentence).toBe("Some checks failed; nobody is on it yet");
});

test("the sidebar's calm row is its name alone, and what is wrong is in its tooltip", () => {
  home("en");
  const s = says("ios", "sidebar");
  expect([s.mark, s.sentence]).toEqual(["waiting", ""]);
  expect(s.left.join()).toContain("#42 Some checks failed");
});

test("where the pull request stands is never red by itself", () => {
  home("en");
  for (const p of ["failing", "changes", "conflict"] as const) expect(prChipTone(p)).toBe("");
  expect(signOf(A.S.tasks.get("theme")!)).toBe("waiting");
});
