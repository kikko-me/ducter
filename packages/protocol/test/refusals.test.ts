// D1159: one table of refusal words. The Mac embeds it (apps/desktop/internal/i18n/refusals.json)
// and passes the same cases (fixtures/refusals.json, i18n/refusals_test.go). Changed the words:
// UPDATE_REFUSALS=1 bun test packages/protocol/test/refusals.test.ts writes both.
import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mergeStep, type PrFacts } from "../src/pr-merge.ts";
import { moveRefusal, refuse, REFUSAL_WORDS, refusalAsk, refusalSaid, saidThere, waysOf, type Refusal } from "../src/refusals.ts";

const MAC = join(import.meta.dir, "../../../apps/desktop/internal/i18n/refusals.json");
const CASES = join(import.meta.dir, "../fixtures/refusals.json");
const json = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`;

const cases: { _: string; refusal: Refusal }[] = [
  { _: "a few files, and what to ask the task", refusal: { code: "conflict", facts: { branch: "ducter/fix", base: "main", files: ["a.ts", "b.ts"] }, ways: [{ do: "ask" }, { do: "changes" }] } },
  { _: "many files are counted past three", refusal: { code: "key_files", facts: { files: [".env", "a.pem", "b.pem", "c.pem", "d.pem"] }, ways: [{ do: "act", action: "open_pr", how: "without" }, { do: "ask" }] } },
  { _: "numbers", refusal: { code: "pr_checks", facts: { pr: "me/repo#7", done: 3, total: 9 }, ways: [{ do: "act", action: "merge_pr", how: "when_ready" }, { do: "open", url: "https://github.com/me/repo/pull/7" }] } },
  { _: "a way this side doesn't know, an unsafe link and an ask without words are left out", refusal: { code: "github_unreachable", ways: [{ do: "teleport" as never }, { do: "open", url: "javascript:alert(1)" }, { do: "ask" }, { do: "act", action: "open_pr" }] } },
  { _: "a code this side doesn't know has no words, and its ways still show", refusal: { code: "later_one", ways: [{ do: "update", device: "w1" }] } },
  { _: "a tap that covers the commit the sentence names", refusal: { code: "pr_moved", facts: { pr: "me/repo#7", head: "abc1234", base: "main" }, ways: [{ do: "act", action: "merge_pr", head: "abc1234def", base: "main" }, { do: "act", action: "merge_pr", how: "when_ready", head: "abc1234def", base: "main" }] } },
  { _: "their own edit isn't in the PR: its ask has a name of its own", refusal: { code: "edit_out", facts: { pr: "me/repo#7", files: ["b.txt"] }, ways: [{ do: "ask" }, { do: "act", action: "merge_pr", how: "as_is", head: "h1", base: "main" }] } },
  { _: "typed and not saved", refusal: { code: "edit_unsaved", facts: { files: ["b.txt"] }, ways: [{ do: "changes" }, { do: "act", action: "merge", how: "as_is" }] } },
  { _: "put down", refusal: { code: "task_dropped", ways: [{ do: "act", action: "undrop" }] } },
  { _: "a move whose words the client has already", refusal: moveRefusal({ why: "diverged", to: "vps-2", from: "hel" }, "w1", "ducter/fix") },
];
const want = cases.map((c) => ({
  ...c,
  ...Object.fromEntries((["zh", "en"] as const).map((l) => [l, { said: refusalSaid(c.refusal, l) ?? "", ask: refusalAsk(c.refusal, l) ?? "", ways: waysOf(c.refusal, l).map((w) => w.label) }])),
}));

if (process.env.UPDATE_REFUSALS) {
  writeFileSync(MAC, json(REFUSAL_WORDS));
  writeFileSync(CASES, json({ cases: want }));
}

test("the Mac's table and the shared cases are this table's", () => {
  expect(readFileSync(MAC, "utf8")).toBe(json(REFUSAL_WORDS));
  expect(readFileSync(CASES, "utf8")).toBe(json({ cases: want }));
});

test("both languages say every code with the same facts, and plainly", () => {
  const slots = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
  for (const table of [REFUSAL_WORDS.say, REFUSAL_WORDS.ask, REFUSAL_WORDS.stands, REFUSAL_WORDS.way] as { zh: Record<string, string>; en: Record<string, string> }[]) {
    expect(Object.keys(table.zh).sort()).toEqual(Object.keys(table.en).sort());
    for (const k of Object.keys(table.en)) {
      expect(`${k} ${slots(table.zh[k]!)}`).toBe(`${k} ${slots(table.en[k]!)}`);
      expect(`${table.zh[k]} ${table.en[k]}`).not.toMatch(/ · |—|[\u{1F300}-\u{1FAFF}]/u);
    }
  }
});

test("what an ask says to the task never needs a fact its refusal doesn't have", () => {
  for (const l of ["zh", "en"] as const)
    for (const [k, v] of Object.entries(REFUSAL_WORDS.ask[l])) {
      if (k === "move_diverged") continue;
      const has = (REFUSAL_WORDS.say.en as Record<string, string>)[k]!;
      // The base is named in the ask of a conflict only: its sentence names it too.
      for (const s of v!.match(/\{\w+\}/g) ?? []) expect(`${k} ${has}`).toContain(s);
    }
});

test("made once: the English sentence, the record, and a worker's name put in", () => {
  expect(refuse("still_working")).toEqual({ ok: false, message: "It's still working. Try again when it stops.", refusal: { code: "still_working" } });
  const r = refuse("gh_signed_out_here", undefined, [{ do: "sign_in" }]).refusal;
  expect(saidThere(r, undefined)).toBe(r);
  expect(saidThere(r, { id: "w1", name: "vps-2" })).toEqual({ code: "gh_signed_out", facts: { device: "vps-2" }, ways: [{ do: "sign_in", device: "w1" }] });
});

const clean: PrFacts = { pr: "o/r#1", id: "x", url: "https://github.com/o/r/pull/1", state: "OPEN", draft: false, head: "h", base: "main", mergeable: "MERGEABLE", status: "CLEAN", canUpdate: true, queue: false, queued: false, awaiting: [], permission: "WRITE", method: "merge", checks: { total: 0, done: 0, failed: [], pending: false } };

test("a PR's next step: only a clean one is merged; a rule, a review or a check is never gone around", () => {
  expect(mergeStep(clean).do).toBe("merge");
  expect(mergeStep({ ...clean, status: "HAS_HOOKS" }).do).toBe("merge");
  for (const over of [{ status: "BLOCKED" }, { review: "REVIEW_REQUIRED" }, { review: "CHANGES_REQUESTED" }, { draft: true }, { status: "DIRTY" }, { mergeable: "CONFLICTING" }, { state: "CLOSED" as const }, { permission: "READ" }, { status: "BEHIND", canUpdate: false }, { status: "UNKNOWN" }, { mergeable: "UNKNOWN" }, { checks: { total: 1, done: 0, failed: [], pending: true } }, { checks: { total: 1, done: 1, failed: ["lint"], pending: false } }])
    expect(`${JSON.stringify(over)} ${mergeStep({ ...clean, ...over }).do}`).not.toEndWith(" merge");
  // Merge when it's ready waits for a review somebody was asked for, though no rule asks for one; Merge now is their word.
  expect(mergeStep({ ...clean, awaiting: ["ann"] }, "when_ready").do).toBe("wait");
  expect(mergeStep({ ...clean, awaiting: ["ann"] }).do).toBe("merge");
  expect(mergeStep({ ...clean, status: "BEHIND" }).do).toBe("update");
  expect(mergeStep({ ...clean, status: "BEHIND", queue: true }).do).toBe("merge"); // the queue updates it
});
