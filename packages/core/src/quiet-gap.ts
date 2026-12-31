// research/244 rule 6: offers wait for a quiet moment. A subject is live while the person wrote in
// the last few minutes, or while a card is open: a new to-do or an update note said then lands in
// the middle of their work. Quiet hours are night: nothing lands until morning. Both callers (the
// to-do sources and the update note) ask this one question, so they wait for the same moment.
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { inQuiet, type Quiet } from "./push.ts";

/** How recently the person wrote for their subject to count as live. */
export const SUBJECT_LIVE_MS = 3 * 60_000;

type Decisions = { openIds(): string[]; get?(id: string): { offer?: boolean } | undefined; stands?(id: string): string };

/** One card is open: it asks them now. Not an offer (it never needs them), nor one put off or set aside (D1292). */
export function cardOpen(open: Decisions): boolean {
  return open.openIds().some((id) => (open.stands ? open.stands(id) === "asks" : !open.get?.(id)?.offer));
}

/** The person wrote in the last few minutes. */
export function wroteJustNow(log: LogStore, now: number): boolean {
  const last = log.read({ stream: "channel", kinds: ["user_msg"], beforeSeq: log.head() + 1, limit: 1 }).at(-1);
  if (!last) return false;
  const at = Date.parse(last.ts);
  return Number.isFinite(at) && now - at < SUBJECT_LIVE_MS;
}

/** A subject is live: the person is here and something is in front of them. */
export function subjectLive(o: { log: LogStore; decisions: Decisions; now: number }): boolean {
  return cardOpen(o.decisions) || wroteJustNow(o.log, o.now);
}

/** Quiet: nothing live and not quiet hours. The moment an offer may be said. */
export function quietGap(o: { log: LogStore; decisions: Decisions; now: number; quiet: Quiet | null }): boolean {
  return !subjectLive(o) && !inQuiet(o.now, o.quiet);
}

/**
 * D781 (offers-batch): room for a to-do offer card. A quiet gap is not enough: hel's
 * 2026-11-29..12-02 Log had 31 to-do offer cards (15 on one day, 22 of them while an earlier offer
 * was still open, eight under 15 minutes apart), because an open offer never counted as live and
 * every poll that found something made its own card. So: one offer card at a time (any offer, the
 * morning picks too); the next waits OFFER_SPACING_MS after the last to-do offer appeared; at most
 * OFFER_DAILY in a day. Read from the decisions and the Log, so a restart keeps it. This governs
 * only the conversation's card: Tasks shows a new to-do on the look that finds it. Time-sensitive
 * ones (a review request, a mention, due by tomorrow) never ask it: the quiet gap alone.
 */
export const OFFER_SPACING_MS = 3 * 3_600_000;
export const OFFER_DAILY = 3;
const DAY_MS = 24 * 3_600_000;

/** A to-do offer card (a source's new to-dos), as logged; a time-sensitive one is outside the count. */
export function isTodoOffer(b: unknown): boolean {
  const x = b as { offer?: boolean; src?: { kind?: string; urgent?: boolean } } | undefined;
  return !!x?.offer && x.src?.kind === "offer" && !x.src.urgent;
}

/** An offer card is open (not answered, not faded). */
export function offerOpen(decisions: Decisions): boolean {
  return decisions.openIds().some((id) => !!decisions.get?.(id)?.offer);
}

/** The to-do offer cards that appeared in the last day, newest last (their times). */
export function todoOffersSince(log: LogStore, since: number): number[] {
  return log
    .read({ stream: "channel", kinds: ["decision"], beforeSeq: log.head() + 1, limit: 400 })
    .filter((e) => isTodoOffer(e.body))
    .map((e) => Date.parse(e.ts))
    .filter((t) => Number.isFinite(t) && t >= since);
}

/** Room for one more to-do offer card now: none open, spaced from the last, under the day's cap. */
export function offerRoom(o: { log: LogStore; decisions: Decisions; now: number }): boolean {
  if (offerOpen(o.decisions)) return false;
  const day = todoOffersSince(o.log, o.now - DAY_MS);
  if (day.length >= OFFER_DAILY) return false;
  const last = day.at(-1);
  return last === undefined || o.now - last >= OFFER_SPACING_MS;
}
