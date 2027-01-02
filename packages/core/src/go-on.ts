// D1229 (design/work-engine.md §6): the one Continue. Whichever button it is (the row's, the page's, Past tasks',
// several at once, Undo, Resume, an app from before), it comes here, and what it does depends only on how the task
// stands: pressed twice, or on two devices, the second press finds nothing to do. The one Stop is the runner's
// `interrupt`; words of theirs to the task are no Continue, they go as words (Runner.send).
import { words, type Delivery } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { langOfText } from "./lang.ts";
import type { CoreRegistry } from "./registry.ts";

export interface GoOnDeps {
  tasks: Pick<CoreRegistry, "get" | "stopOf">;
  runner: () => Runner | undefined;
  /** It rests on a wait of its own that comes by itself (never its agent's limit). */
  waits: (taskId: string) => boolean;
  /** The waits a Stop held are back, and those they had paused before it. False: there were none. */
  bringBack: (taskId: string) => boolean;
  /** It is paused after stopping again and again: its card asks, or they left it so (D1164). */
  paused: (taskId: string) => boolean;
  /** A question of its has no answer yet. */
  asks?: (taskId: string) => boolean;
  /** D1312: what its screen says it needs of the person, while that is no question on a card. */
  needs?: (taskId: string) => string | undefined;
}

const PRESSED = {
  zh: { said: "用户看到这个任务在等自己：「{what}」，点了「接着做」。这只说明用户希望它继续，不是批准，也不代表那一步已经做完。能做的现在就做。真要用户亲自做的，现在用 report_to_main 报 needs_input 问一个具体的问题，写清要用户做什么、为什么。其实是在等别人或等检查的，就报清楚等的是谁、等什么，别写成等用户。" },
  en: { said: "The user saw this task waiting for them: \"{what}\", and pressed Continue. It means only that they want it to go on. It is no approval, and the step isn't done by it. Do now whatever you can. If something really is the user's to do, ask now with report_to_main needs_input, one concrete question: what they should do, and why. If it is someone else or a check you wait for, report who and what, and don't word it as waiting for the user." },
};

/** back: the Stop is over, and nobody had to be told; told: the agent heard Continue; nothing: it already goes on. */
export type WentOn = { ok: true; did: "back" | "told" | "nothing"; delivered?: Delivery } | { ok: false; message: string };

/** What the button said in an app from before it said it was a tap: these words alone are a press, not words of theirs. */
const LABELS = new Set(["接着做", "Continue", "再试一次", "Try it again"]);
export const isPress = (f: { tap?: boolean; words?: string }): boolean => !!f.tap || !f.words?.trim() || LABELS.has(f.words.trim());

const FINISHED = new Set(["done", "done_claimed", "failed", "dropped", "superseded"]);

/**
 * words: what the button says, as the agent hears it in the task's own conversation; none: Ducter's own word to go on.
 * stop: which Stop the screen showed (TaskStop.seq). When that one is over, somebody else pressed first.
 */
export function createGoOn(d: GoOnDeps) {
  /** Two at once are one after the other: the second sees what the first did. */
  const line = new Map<string, Promise<unknown>>();
  return (taskId: string, o: { words?: string; stop?: number } = {}): Promise<WentOn> => {
    const next = (line.get(taskId) ?? Promise.resolve()).then(() => press(taskId, o));
    const over = next.catch(() => {}).then(() => void (line.get(taskId) === over && line.delete(taskId)));
    line.set(taskId, over);
    return next;
  };
  async function press(taskId: string, o: { words?: string; stop?: number }): Promise<WentOn> {
    const c = d.tasks.get(taskId);
    if (!c) return { ok: false, message: "I can't find that task." };
    const r = d.runner();
    if (!r?.reopen) return { ok: false, message: "Continue isn't available here." };
    // D1292: put down with a question open: it is back where it was, that question asks again, and nothing starts:
    // there is nothing to go on with until they answer.
    if (c.attention === "dropped" && r.undrop && d.asks?.(taskId)) return ((u) => (u.ok ? { ok: true as const, did: "back" as const } : { ok: false as const, message: u.message ?? "" }))(await r.undrop(taskId));
    const st = d.tasks.stopOf(taskId);
    if (o.stop !== undefined && st?.seq !== o.stop) return { ok: true, did: "nothing" };
    // D1312: where the screen says it needs them, the press reaches it, whatever it also waits for and however its state
    // is written: they can do no more there. At work, or with its computer away, the screen doesn't say so for this.
    const rests = c.residency !== "hot" && c.residency !== "provisioning" && c.residency !== "offline" && c.attention !== "queued" && !FINISHED.has(c.attention);
    const needs = !st && !d.paused(taskId) && !d.asks?.(taskId) && rests ? d.needs?.(taskId) : undefined;
    if (needs) return { ok: true, did: "told", ...(await r.send(taskId, words(PRESSED, langOfText(needs)).said.replace("{what}", () => needs), undefined, "ducter", undefined, undefined, { cause: "person" })) };
    // Under the Stop it may be paused for stopping again and again as well: that ends only as it hears them.
    if (st?.why === "stop" && c.attention !== "dropped" && !d.paused(taskId)) {
      const over = c.attention === "done" || c.attention === "done_claimed";
      const held = !!st.rested && d.bringBack(taskId);
      // Nothing of its was cut off: it goes on as it stood, with what came in meanwhile, and a question asks again.
      if (held || over || (st.rested && (st.came > 0 || c.attention === "needs_you"))) return r.endStop?.(taskId), { ok: true, did: "back" };
    } else if (!st && !d.paused(taskId) && (c.attention === "working" || c.attention === "queued" || (c.attention === "needs_you" && !!c.pendingDecisionId) || c.residency === "offline" || (!FINISHED.has(c.attention) && d.waits(taskId)))) return { ok: true, did: "nothing" };
    const told = o.words && c.attention !== "dropped" ? await r.send(taskId, o.words, undefined, "user", `past_${Date.now().toString(36)}`, undefined, { cause: "person" }) : await r.reopen(taskId);
    if (st?.why === "stop") d.bringBack(taskId); // only once it was told: their Stop ended with it, a wait they had paused before it didn't
    return { ok: true, did: "told", ...told };
  }
}
