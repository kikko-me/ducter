// D1154: which asks are answered where their row stands, and the button's words. The rule is
// protocol's `goInRow` (the ask's own fields, never its words); here is what only a client knows: an
// answer the stand-in has ready, and what a button holds. The Mac's answersInRow (views/askrow.go).
import { onlyAgrees } from "@ducter/protocol/src/ask-text.ts";
import { askOpen, goInRow } from "@ducter/protocol/src/open-asks.ts";
import { A } from "./app.ts";
import type { DecisionState } from "./store.ts";
const t = (k: string) => A.L.t(k);
import { shortGo } from "./transcript.tsx";

/** The recommended choice in its own words, whole: "" when the button can't hold them, or when they only agree and the row's
 *  question may be cut (D1292). The row opens it then. */
export function askGo(d: DecisionState): string {
  const words = shortGo(d.goLabel);
  return onlyAgrees(d.goLabel) || words === t("decision.go") ? "" : words;
}

/** Whether the row itself takes the answer; any other ask is read first. */
export const answersInRow = (d: DecisionState): boolean => askOpen(d, { resolved: !!d.resolved, pending: d.pending, later: d.later }) && goInRow(d) && askGo(d) !== "" && !A.standInReady.has(d.decisionId);

/** 「n 个都按默认」 / Go on all n defaults: what a row would answer, and nothing that is read first. */
export const defaultable = (): DecisionState[] => A.S.openDecisions().filter(answersInRow);

export function goOnAllDefaults(): void {
  for (const d of defaultable()) A.decide(d.decisionId, "go");
}
