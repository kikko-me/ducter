// D1257: a group the person made or named keeps its heading while anything in it is open, also when all but one
// of its tasks are checks folded under the work they check. The made-up cases are the Mac's too
// (packages/protocol/fixtures/group-stays.json, group_stays_d1257_test.go).
import { afterAll, expect, test } from "bun:test";
import { A } from "../src/app.ts";
import { strings } from "../src/i18n.ts";
import { checksWords, groupsOn, L } from "../src/onhand.tsx";
import { finishedGroup } from "../src/groups-view.ts";
import { Store } from "../src/store.ts";
import raw from "../../../packages/protocol/fixtures/group-stays.json";
import { stamped } from "./at-work-board.ts";

const had = { S: A.S, L: A.L, route: A.route, send: A.send };
afterAll(() => void Object.assign(A, had));
type Case = { what: string; by: string; named?: boolean; members: string[]; want: { lane: number; rows: string[]; review: number; test: number } | null };
const f = stamped(raw, "en") as { tasks: { taskId: string }[]; cases: Case[] };
function on(c: Case) {
  A.S = new Store();
  A.L = strings("en");
  A.send = (() => true) as never;
  A.S.welcomed = true;
  A.route = { name: "conv" };
  Object.assign(L, { group: "", find: "", source: "", tfilter: {} });
  const group = { id: "g1", name: "Reading app", order: "one_by_one", by: c.by, ...(c.named ? { named: true } : {}), persona: "default", createdAt: "", members: c.members.map((taskId) => ({ taskId })) };
  // The board holds the group's own tasks and the work its checks are of.
  A.receive({ t: "on_hand", onHand: { tasks: structuredClone(f.tasks), groups: [group], counts: {}, waiters: [] } } as never);
  return groupsOn("");
}

for (const c of f.cases)
  test(c.what, () => {
    const bs = on(c);
    const got = bs.map((b) => ({ lane: b.lane, rows: b.rows.map((r) => (r.kind === "task" ? r.taskId : r.key)), review: b.aside.filter((r) => r.as === "review").length, test: b.aside.filter((r) => r.as === "test").length }));
    expect(got).toEqual(c.want ? [c.want] : []);
    if (bs[0]?.aside.length) expect(finishedGroup(bs[0]!)).toBeUndefined();
  });

test("the open checks are said by what they are, and another project's page has no heading for them", () => {
  const b = on(f.cases[0]!)[0]!;
  expect(checksWords(b.aside)).toBe("2 reviews, 1 test");
  A.L = strings("zh");
  expect(checksWords(b.aside)).toBe("2 个复审，1 个实测");
  expect(groupsOn("github.com/acme/other")).toEqual([]);
  // Another group's own page is that group's.
  A.S.onHand!.groups!.push({ ...A.S.onHand!.groups![0]!, id: "g2", name: "Trip", members: [{ taskId: "asks" }] });
  L.group = "g2";
  expect(groupsOn("").map((x) => x.g.id)).toEqual(["g2"]);
  L.group = "";
});
