// D1212 (design/backup.md "The clock"): a clock that can't be right does nothing. Asked at one place, before a night
// begins: with it wrong there is no backup, nothing is deleted, and no date is written down anywhere.
declare const DUCTER_BUILT: string | undefined; // packages/cli/build.sh

const DAY = 86_400_000;
/** No Ducter runs before it was made. */
export const BUILT = Date.parse(typeof DUCTER_BUILT === "string" ? DUCTER_BUILT : "2026-01-01");
/** Before the last backup by more than a clock is ever put right by. */
export const isDoubt = (now: number, last: string | undefined, built = BUILT): boolean => now < built || (last !== undefined && now < Date.parse(last) - DAY);
/**
 * Of the two, this clock and the date of the last backup, one is wrong. Before `built` it is the clock, whoever says otherwise. Else the person's
 * word (`sure`) counts, or a second clock that agrees with this one: then that date was the wrong one, and one bad night long ago stops nothing.
 */
export async function isClockRight(now: number, last: string | undefined, o: { built?: number; sure?: boolean; other?: () => Promise<number | undefined> }): Promise<boolean> {
  if (!isDoubt(now, last, o.built)) return true;
  if (now < (o.built ?? BUILT)) return false;
  const other = o.sure ? now : await o.other?.().catch(() => undefined);
  return other !== undefined && Math.abs(other - now) < DAY;
}
/** For a restore, which waits for nobody's clock: at least as late as the newest backup there. */
export const saneNow = (now: number, latest: number): number => (now < BUILT ? Math.max(latest, BUILT) : now);
