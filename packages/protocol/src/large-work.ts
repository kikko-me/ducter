// D1250 (design/one-work.md §18): how to go about large work. Told to the one task that finds its work is
// many things, at the moment it says so (`checkpoint`'s `things`), and again where a session lost it. No
// other task ever reads it, and nobody asks the person whether work is large. Model-visible (snapshot-tested).
import type { Bodies, LogEvent } from "./index.ts";

export const LARGE_WORK = `This is work of several things. Go about it like this; what the user said or says later holds over all of it:
1. First what could sink the plan: make the one or two things you are least sure of really run, roughly, before anything is built on them.
2. Then get one thing far enough to look at. Report it (state "progress", with \`show\`) and go on; never wait for an answer to something that can be undone.
3. Then one thing after another, here in this session: finish it, check it, commit it (in a repo), report "progress" naming it and what shows that it works, and go straight on to the next.
4. Before a thing counts as done, have fresh eyes on it: a helper agent of yours that gets the user's words and the thing itself, not your account of it. Put right what it finds.
5. Don't ask whether to go on, how to split the work or in what order. End your turn only when all of it is done, the user says stop, or everything left needs something only they can give.
When things are added, merged or dropped, call \`checkpoint\` with the whole list in \`things\` again. Naming a thing there never means it is done.`;

/**
 * The one test of "large", for the list a person sees (one-work.md §13) and for how to go about it. The number guards
 * when a list helps the person; it is no judgement of how hard the work is. Who says what the things are is a model:
 * things that can each be checked by themselves, never steps. Below it, names are kept and nothing else happens.
 */
export const LARGE_FROM = 5;
export const isLarge = (things: readonly string[]): boolean => things.length >= LARGE_FROM;

/** What a call named, as the Log keeps it: whole names, none twice. One thing alone is no list. */
export function thingsOf(v: unknown): string[] {
  const names = (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = [...new Set(names)].slice(0, 100).map((x) => (x.length > 200 ? `${x.slice(0, 199)}…` : x));
  return out.length > 1 ? out : [];
}

/** The task's own list as it last gave it (oldest event first), from its checkpoints: its look at the work, never a word on what is done. */
export const lastThings = (checkpoints: readonly LogEvent[]): string[] => checkpoints.map((e) => (e.body as Bodies["checkpoint"]).things ?? []).filter((x) => x.length).at(-1) ?? [];

/** Whether it was already told how to go about large work: a list of its own was large once. */
export const toldLarge = (checkpoints: readonly LogEvent[]): boolean => checkpoints.some((e) => isLarge((e.body as Bodies["checkpoint"]).things ?? []));

/** For a session that no longer has it: how to go about it, and the things as last named. "" when the work isn't large. */
export const largeWorkAgain = (checkpoints: readonly LogEvent[]): string => (toldLarge(checkpoints) ? `${LARGE_WORK}\nThe things, as you last named them: ${lastThings(checkpoints).join("; ")}.` : "");
