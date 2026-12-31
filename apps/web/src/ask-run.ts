// D1276: ⌘J goes to the next thing that needs the person and puts the keyboard on its question, so it can be
// answered without the pointer. The keyboard first rests on the card, where Enter does nothing, and moves to
// the suggested answer only when all of these hold: the question can be taken back, every Enter and Space is up, and
// the card has stood in view for a moment (0.7 s, up to 1.5 s for a long question). A doubled press comes within
// half a second, a held one never lets go, so neither can answer a question that has just come. An Enter pressed on
// the card starts the moment again. One that can't be taken back never gets there by itself: → chooses first.

export const SETTLE_MIN_MS = 700;
export const SETTLE_MAX_MS = 1500;
/** An answer given by key waits this long on the device before it goes, so 撤销 / Undo is true. */
export const UNDO_ANSWER_MS = 6000;

/** How long an answer may wait on the device: never into the moment its question answers itself, whose answer may be
 *  the other one. 0: it goes at once, a promise of Undo too short to use is none. */
export function undoLeft(defaultAt: string | undefined, now: number): number {
  const due = Date.parse(defaultAt ?? "");
  const left = Number.isFinite(due) ? due - now - 1500 : UNDO_ANSWER_MS;
  return left < 2000 ? 0 : Math.min(UNDO_ANSWER_MS, left);
}

/** How long a question stands before Enter may answer it: longer for more words, within a moment. */
export const settleMs = (words: string) => Math.min(SETTLE_MAX_MS, Math.max(SETTLE_MIN_MS, [...words].length * 40));

/** The question ⌘J is opening: its card takes the keyboard as soon as it is drawn (ask-keys.ts). */
export const wanted = { id: "" };
export function wantAsk(id: string) {
  wanted.id = id;
}

/** The rule alone, on any clock: the Mac's askrun.go is the same, step for step. */
export class AskGate {
  private readyAt = 0;
  private down = new Set<string>();
  private wait = 0;
  /** Whether the answer may be chosen for the person at all. */
  suggests = false;
  on: "card" | "answer" = "card";

  arrive(words: string, suggests: boolean, now: number) {
    this.wait = settleMs(words);
    this.suggests = suggests;
    this.on = "card";
    this.readyAt = now + this.wait;
  }
  /** Enter or Space went down. True: it must answer nothing. */
  press(key: string, repeat: boolean, now: number, chord = false): boolean {
    if (!chord) this.down.add(key); // with ⌘ or Ctrl down a Mac never says that the key came up
    if (repeat) return true;
    if (this.on === "answer") return false;
    this.readyAt = now + this.wait;
    return true;
  }
  lift(key: string) {
    this.down.delete(key);
  }
  /** The window lost the keyboard: a key let go elsewhere is never heard. */
  blur() {
    this.down.clear();
  }
  /** Not in sight: the moment starts when it is. */
  unseen(now: number) {
    if (this.on === "card") this.readyAt = now + this.wait;
  }
  /** True the once, when the keyboard should move onto the suggested answer. */
  due(now: number): boolean {
    if (this.on !== "card" || !this.suggests || this.down.size || now < this.readyAt) return false;
    this.on = "answer";
    return true;
  }
  /** The person chose an answer with the arrows. */
  chose() {
    this.on = "answer";
  }
}
