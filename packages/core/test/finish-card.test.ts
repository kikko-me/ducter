// D1227: `pr_finish` is kept by the person's own tap on the card made for it, for exactly the owners that card
// named, and by nothing else; "ask me first" said about a task holds after that task has ended.
import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { createFinishCard, ownersIn } from "../src/finish-card.ts";
import { openLog } from "../src/log.ts";
import { openStanding } from "../src/standing.ts";
import { tempDir } from "./helpers.ts";

const SAID = "acme 里我自己的 PR，别的任务复查过、检查全绿，就直接合并，不用问我";
function boot(t = tempDir(), alive: (id: string) => boolean = () => true) {
  const log = openLog({ path: join(t.dir, "d.db"), persona: "default" });
  const standing = openStanding({ dataDir: t.dir, alive } as never);
  const cards = () => log.read({ stream: "channel", kinds: ["decision"], limit: 50 }).map((e) => e.body as Bodies["decision"]);
  const done = () => new Set(log.read({ kinds: ["decision_resolved"], limit: 50 }).map((e) => (e.body as Bodies["decision_resolved"]).decisionId));
  const c = createFinishCard({ log, standing, open: () => cards().filter((d) => !done().has(d.decisionId)), lang: () => "zh" });
  const answer = (id: string, body: object = {}, origin = "user") => log.append({ stream: "channel", origin, kind: "decision_resolved", body: { decisionId: id, option: "go", by: "user", ...body } } as never);
  return { t, log, standing, c, cards, answer, close: () => (c.stop(), log.close()) };
}

test("F2: an owner counts only when said by its whole name; a repository named grants that repository", () => {
  const yes: [string[], string, string[]][] = [
    [["acme"], SAID, ["acme"]], [["@Acme"], "In @acme, merge my own", ["acme"]], [["acme"], "my PRs in acme.", ["acme"]], [["acme"], "acme里的都合", ["acme"]],
    [["acme/board"], "acme/board 里我的 PR", ["acme/board"]], [["acme/board"], "https://github.com/acme/board please", ["acme/board"]], [["acme", "umbra"], "acme 和 umbra 里的", ["acme", "umbra"]],
  ];
  for (const [orgs, said, want] of yes) expect([said, ownersIn(orgs, said)]).toEqual([said, want]);
  const no: [string[], string][] = [
    [["acme"], "acme-labs 里我的 PR"], [["acme"], "my-acme PRs"], [["view", "me"], "merge my reviewed PRs"], [["acme"], "acme/board 里我的 PR"], [["acme"], "acme.dev"], [["acme/board"], "acme/board-2 的"], [["acme/board"], "acme 里的"],
    [["acme", "other"], SAID], [[], SAID], [["*"], "everything *"], [["acme/board/pull"], "acme/board/pull"],
  ];
  for (const [orgs, said] of no) expect([said, ownersIn(orgs, said)]).toEqual([said, undefined]);
});

test("F1: words put up a card that says the scope; only their tap on it keeps that, once", () => {
  const b = boot();
  expect(b.c.ask({ orgs: ["acme"], said: "acme-labs" })).toBeUndefined();
  expect(b.c.ask({ orgs: ["acme"], said: SAID })).toEqual({ orgs: ["acme"] });
  expect(b.standing.list()).toEqual([]);
  expect(b.c.ask({ orgs: ["acme"], said: SAID })).toEqual({ orgs: ["acme"], already: true });
  const [d] = b.cards();
  expect(b.cards()).toHaveLength(1);
  expect(d).toMatchObject({ defaultOption: "hold", reversible: false, finish: { orgs: ["acme"], said: SAID } });
  expect(d!.defaultAt).toBeUndefined();
  for (const x of ["acme", "独立复查", "检查全绿", "草稿", "发版", "部署", "/lgtm"]) expect(d!.question).toContain(x);
  b.answer(d!.decisionId);
  expect(b.standing.list()).toEqual([expect.objectContaining({ action: "pr_finish", orgs: ["acme"], text: SAID, card: d!.decisionId })]);
  expect(!!b.standing.allows("pr_finish", "ACME/board#1")).toBe(true);
  for (const x of ["acme-labs/board#1", "other/acme#1"]) expect(b.standing.allows("pr_finish", x)).toBeUndefined();
  // It lets no task do anything.
  for (const x of ["branch_push", "pr_comment", "pr_open"] as const) expect(b.standing.covers(x, { taskId: "t", owner: "acme", repo: "acme/board" })).toBeUndefined();
  b.close(), b.t.cleanup();
});

test("F1: no other yes keeps it: a default, a relayed one, the partner's, a Not now, another card, words", () => {
  const b = boot();
  const up = () => (b.c.ask({ orgs: ["acme"], said: SAID }), b.cards().at(-1)!.decisionId);
  b.answer(up(), { by: "default" });
  b.answer(up(), { by: "said" });
  b.answer(up(), { relayed: "a program" });
  b.answer(up(), {}, "partner");
  b.answer(up(), { option: "hold" });
  b.answer(up(), { option: "reply", text: "好" });
  for (const [origin, more] of [["partner", {}], ["task", { finish: { orgs: ["acme"], said: SAID } }]] as const) {
    b.log.append({ stream: "channel", origin, kind: "decision", body: { decisionId: `d_${origin}`, question: `${SAID}？`, goLabel: "以后直接合并", defaultOption: "hold", reversible: false, ...more } } as never);
    b.answer(`d_${origin}`);
  }
  expect(b.standing.hear("k", { kind: "grant", action: "pr_finish", orgs: ["acme"], quote: SAID }, "2026-05-04T01:00:00Z")).toBeUndefined();
  expect(b.standing.tap("pr_finish", ["acme"], "2026-05-04T01:00:00Z", "x")).toBeUndefined();
  expect(b.standing.list()).toEqual([]);
  b.close(), b.t.cleanup();
});

test("a stop between their tap and the keeping: kept at the next start; taken back stays taken back", () => {
  const a = boot();
  a.c.ask({ orgs: ["acme/board"], said: "acme/board 里我的" });
  a.c.stop(); // stopped: nobody hears the tap
  a.answer(a.cards()[0]!.decisionId);
  a.log.close();
  const b = boot(a.t);
  expect(b.standing.list()).toHaveLength(1);
  expect(b.standing.allows("pr_finish", "acme/other#1")).toBeUndefined();
  b.standing.revoke(b.standing.list()[0]!.id);
  b.close();
  const c = boot(a.t);
  expect(c.standing.list()).toEqual([]);
  c.close(), a.t.cleanup();
});

test("a kept one without its card, everywhere or for one task isn't read back", () => {
  const t = tempDir();
  const b = boot(t);
  b.standing.keepFinish({ card: "d_1", orgs: ["acme"], quote: SAID, at: "2026-05-04T01:00:00Z" });
  b.close();
  const path = join(t.dir, "standing.json");
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const [x] = raw.items;
  const { card: _c, ...bare } = x;
  writeFileSync(path, JSON.stringify({ ...raw, items: [bare, { ...x, id: "2", orgs: [] }, { ...x, id: "3", taskId: "t" }, { ...x, id: "4" }] }));
  const c = boot(t);
  expect(c.standing.list().map((s) => s.id)).toEqual(["4"]);
  c.close(), t.cleanup();
});

test("F4: ask me first, said about a task, holds after that task ended, until it is taken back", () => {
  let up = true;
  const b = boot(tempDir(), () => up);
  b.standing.hear("k1", { kind: "grant", action: "ask_first", taskId: "t1", quote: "这个先问我" }, "2026-05-04T01:00:00Z");
  up = false;
  expect(b.standing.asksFirst("t1")).toBeDefined();
  expect(b.standing.list().map((x) => x.action)).toEqual(["ask_first"]);
  b.standing.hear("k2", { kind: "revoke", action: "ask_first", taskId: "t1", quote: "不用了" }, "2026-05-04T02:00:00Z");
  expect(b.standing.asksFirst("t1")).toBeUndefined();
  b.close(), b.t.cleanup();
});

test("the permission taken back takes the answers about deployments with it, for good: kept again, and after a restart, they are asked anew", () => {
  const b = boot();
  const keep = (card: string) => (Bun.sleepSync(3), b.standing.keepFinish({ card, orgs: ["acme"], quote: SAID, at: new Date().toISOString() }), Bun.sleepSync(3));
  const deploys = () => b.c.deploys("acme/board", false);
  keep("d_one");
  b.c.deploys("acme/board", true);
  b.answer(b.cards().at(-1)!.decisionId);
  expect(deploys()).toBe("no");
  b.standing.revoke(b.standing.list()[0]!.id);
  keep("d_two");
  expect(deploys()).toBeUndefined();
  b.close();
  const again = boot(b.t);
  expect(again.c.deploys("acme/board", false)).toBeUndefined();
  again.c.deploys("acme/board", true);
  again.answer(again.cards().at(-1)!.decisionId, { option: "hold" });
  expect(again.c.deploys("acme/board", false)).toBe("yes");
  again.close();
  const last = boot(b.t);
  expect(last.c.deploys("acme/board", false)).toBe("yes");
  // Nothing kept any more: an old answer brings nothing back either.
  last.standing.revoke(last.standing.list()[0]!.id);
  last.close();
  const none = boot(b.t);
  expect(none.c.deploys("acme/board", false)).toBeUndefined();
  none.close();
});
