// D1222: Done for you counts only what changed; what was settled without asking is said apart.
import { expect, test } from "bun:test";
import type { DidItem } from "@ducter/protocol";
import { didCounts, didDecided, didFilters, didNothingOut, didUnsure } from "../src/did-counts.ts";

test("a decision is no change, and a send taken back never went", () => {
  const it = (x: Partial<DidItem>) => ({ id: "e", at: "", who: { by: "you" }, ...x }) as DidItem;
  const day = [it({ kind: "changed", sub: "auto" }), it({ kind: "changed", sub: "auto", decided: true }), it({ kind: "changed", sub: "auto", decided: true }), it({ kind: "sent", sub: "mail", text: "hi", undone: true })];
  expect(didCounts(day)).toEqual([["changed", 1]]);
  expect(didDecided(day)).toBe(2);
});

test("D1265: the counts name only what was confirmed; the rest has its own count", () => {
  const it = (x: Partial<DidItem>) => ({ id: "e", at: "", who: { by: "you" }, kind: "sent", sub: "agent", ...x }) as DidItem;
  const day = [it({}), it({ unsure: "unconfirmed" }), it({ unsure: "unconfirmed" }), it({ waiting: true })];
  expect([didCounts(day), didUnsure(day)]).toEqual([[["sent", 1]], 2]);
});

test("D1265: an agent is named as Agent messaging names it", async () => {
  const { A } = await import("../src/app.ts");
  const { lineOf } = await import("../src/did.tsx");
  const it = (x: Partial<DidItem>) => ({ id: "e", at: "", who: { by: "you" }, kind: "sent", sub: "agent", to: "another agent", via: "Nowledge Bridge", ...x }) as DidItem;
  const peer = { agent: "Claude Code", mine: true, selfNamed: true, role: "terminal" };
  const yours = A.L.t("peer.yours.role", "Claude Code", "terminal");
  expect(lineOf(it({ peer }))).toBe(A.L.t("did.l.sent.agent", yours));
  expect(lineOf(it({ peer, unsure: "unconfirmed" }))).toBe(A.L.t("did.l.kept", yours));
  expect(lineOf(it({ to: "reviewer (dev team)" }))).toBe(A.L.t("did.l.sent.agent", "reviewer (dev team)"));
  expect(lineOf(it({}))).toBe(A.L.t("did.l.sent.agent", A.L.t("did.agent.someone")));
});

test("nothing went out is said only when it is known", () => {
  const it = (x: Partial<DidItem>) => ({ id: "e", at: "", who: { by: "you" }, kind: "changed", sub: "auto", ...x }) as DidItem;
  expect(didNothingOut([])).toBe(true);
  expect(didNothingOut([it({ decided: true }), it({ sub: "merge" })])).toBe(true);
  expect(didNothingOut([it({ decided: true, letGo: true })])).toBe(false);
  expect(didNothingOut([it({ kind: "sent" })])).toBe(false);
});

test("filters show only when there is something to choose between", () => {
  expect(didFilters({}, "all")).toEqual([]);
  expect(didFilters({ changed: 3 }, "all")).toEqual([]);
  expect(didFilters({ changed: 3, read: 1 }, "all")).toEqual(["all", "changed", "read"]);
  // Chosen already: the way out stays.
  expect(didFilters({ changed: 3 }, "changed")).toEqual(["all", "changed"]);
});

test("D1222: what was decided comes first, its question under it; a step is said as done only when Ducter took it", async () => {
  const { A } = await import("../src/app.ts");
  const { didOwn, lineOf } = await import("../src/did.tsx");
  const it = (x: Partial<DidItem>) => ({ id: "e", at: "", who: { by: "you" }, kind: "changed", sub: "auto", ...x }) as DidItem;
  expect([lineOf(it({ line: "loosen no check", asked: "late comments?" })), didOwn(it({ line: "x", asked: "late comments?" }))]).toEqual(["loosen no check", A.L.t("did.asked", "late comments?")]);
  expect(lineOf(it({ kind: "sent", line: "Mark it", step: "mark_ready", to: "acme/board#41" }))).toBe(A.L.t("did.l.step.mark_ready", "acme/board#41"));
  expect(lineOf(it({ kind: "sent", line: "Push it", step: "push_own_branch" }))).toBe(A.L.t("did.l.step.push_own_branch.none"));
  expect(lineOf(it({ line: "fix it", says: "allowed" }))).toBe(A.L.t("did.l.letGo", "fix it"));
  expect(lineOf(it({ line: "post it", says: "refused" }))).toBe(A.L.t("did.l.refused", "post it"));
});
