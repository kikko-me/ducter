// D1229: words for a task from a sender that has another way to go when the task can't take them now (a round that
// would start as a task of its own, a result that goes on without the task). Everybody else's words are kept: `send`
// says them when it can. A refusal has a reason, and each reason is answered where the words were offered: "the person
// stopped it" was once caught as "its session is gone", and the round they stopped started again beside it.
import type { Delivery, MediaRef } from "./index.ts";
import type { Runner, SendOpts } from "./internal.ts";

export const NOT_TAKEN = ["stopped", "gone", "away", "failed"] as const;
/**
 * stopped: the person's Stop stands, or it is paused after stopping again and again: nothing goes around that.
 * gone: this task never hears anything again (put down, its session lost for good).
 * away: its computer isn't connected.
 * failed: anything else that kept them out just now.
 */
export type NotTaken = (typeof NOT_TAKEN)[number];

export const notTaken = (err: unknown): NotTaken => ((why) => (NOT_TAKEN.includes(why as NotTaken) ? (why as NotTaken) : "failed"))((err as { notTaken?: unknown } | undefined)?.notTaken);
/** The same error, with why the words weren't taken. */
export const markNotTaken = <E>(err: E, why: NotTaken): E => (err && typeof err === "object" ? Object.assign(err, { notTaken: why }) : err);

/** What the sender does for each reason: all of them, so none is taken for another. */
export type Refused<T> = Record<NotTaken, (err: Error) => T>;
/** The same for every reason: only where none could be the person's Stop taken for something else (their own words). */
export const anyRefusal = <T>(fn: (err: Error) => T): Refused<T> => ({ stopped: fn, gone: fn, away: fn, failed: fn });

export async function offer<T>(
  runner: Pick<Runner, "send">,
  w: { taskId: string; text: string; mode?: "steer" | "queue"; from?: "user" | "partner" | "ducter"; clientId?: string; media?: MediaRef[] } & Omit<SendOpts, "keep">,
  refused: Refused<T>,
): Promise<{ delivered: Delivery } | Awaited<T>> {
  const { taskId, text, mode, from, clientId, media, ...opts } = w;
  try {
    // The one sender that may ask for less than `keep`: here every reason is answered.
    return await runner.send(taskId, text, mode, from as "ducter", clientId, media, { ...opts, keep: false } as unknown as SendOpts);
  } catch (err) {
    return await refused[notTaken(err)](err as Error);
  }
}
