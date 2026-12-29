// D585: a turn the person opened with their own words typed in the task (the conductor's direct
// exchange). The runner marks the task while such a turn runs; report_to_main reads the mark so a
// report made in it carries `direct` (kept out of the living message). Keyed by the core both share.
import type { CoreApi } from "@ducter/protocol/src/internal.ts";

const open = new WeakMap<object, Set<string>>();

const of = (core: CoreApi) => {
  let s = open.get(core);
  if (!s) open.set(core, (s = new Set()));
  return s;
};

export const directTurn = {
  start: (core: CoreApi, taskId: string) => void of(core).add(taskId),
  end: (core: CoreApi, taskId: string) => void of(core).delete(taskId),
  is: (core: CoreApi, taskId: string) => of(core).has(taskId),
};

/**
 * D585: Model-visible: the line under the person's own words as their agent reads them (never in the
 * Log, never shown): who wrote them, and that they read the reply right under them. Their words stay
 * exactly as typed, first. A slash command goes as typed, with nothing after it (D534/#295: the
 * same rule slashKeepsFirst holds for the notes that would otherwise sit before the words).
 */
export const DIRECT_NOTE = "(The user wrote this to you in this task's own box; they read your reply right under it.)";

/**
 * D1194: Model-visible: the same line when they said it in the conversation, not in the task's box. What
 * its agent says next is shown to them there as the answer, so it answers before it goes on working.
 */
export const TALK_NOTE =
  "(The user said this in their conversation with Ducter, and it came to you as they said it. You answer them: the first thing you say now is shown to them there as Ducter's answer, before anything else you do. One to three plain sentences, in the language of their words above whatever language the work is in: the answer itself, or what you take them to want and what you do about it now. No ids, no paths, no branches or commits, no headings, nothing about tasks or reports. Then go on with the work. What you say last in this turn is shown to them too: what came of it, just as short. If they changed what is wanted, their words hold over the brief.)";

/** Work with a list (core/src/front.ts): Ducter answers them there, and the one at work only takes their words in. */
export const FRONT_NOTE =
  "(The user said this about the whole work, and Ducter answers them. Don't reply to it. Take in what it changes for what you are doing, and go on; if it changes nothing for you, go on as you were.)";

export function withDirectNote(text: string, talk?: { shown?: string; front?: boolean }): string {
  if (!text.trim() || text.trimStart().startsWith("/")) return text;
  if (talk?.front) return `${text}\n\n${FRONT_NOTE}`;
  if (!talk) return `${text}\n\n${DIRECT_NOTE}`;
  return `${text}\n\n${TALK_NOTE}${talk.shown ? `\n(The last thing Ducter told them about this work, in its own words: "${talk.shown}")` : ""}`;
}
