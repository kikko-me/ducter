// D1276: ask-run.ts's rule on the page: which question has the keyboard, and what its keys do.
import { useEffect } from "preact/hooks";
import type { RefObject } from "preact";
import { A } from "./app.ts";
import { AskGate, wanted } from "./ask-run.ts";
import { answersInRow } from "./ask-row.ts";
import type { DecisionState } from "./store.ts";
import { nameWords } from "./task-name.tsx";
import { answeredWords } from "./views.tsx";

const gate = new AskGate();
/** id: the question that has the keyboard; byKey: the last press on it was a key. */
const run = { id: "", byKey: false };
const TICK_MS = 50;

/** For tests. */
export const askRun = () => ({ ...run, on: gate.on });

/** One to choose for them: the same rule as an answer on its row (it can be taken back, the home recommends it, and
 *  the card is nothing but its question). */
export const suggestsAnswer = (d: DecisionState): boolean =>
  answersInRow(d);

const go = (e: KeyboardEvent) => e.key === "Enter" || e.key === " ";
/** Heard before anything else, from anywhere: a key held since the last question is still held on the next. */
export function watchAskKeys(win: Window) {
  win.addEventListener("keydown", (e) => go(e) && !(e.target as HTMLElement | null)?.closest?.(".decision") && gate.press(e.key, e.repeat, Date.now()), true);
  win.addEventListener("keyup", (e) => go(e) && gate.lift(e.key), true);
  win.addEventListener("blur", () => gate.blur());
}

const answers = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>(".dk-acts button, .ask-acts button, .btns button")].filter((b) => !b.disabled);
const seen = (el: HTMLElement) => {
  if (document.visibilityState !== "visible" || !document.hasFocus()) return false;
  const r = (el.querySelector(".q") ?? el).getBoundingClientRect();
  return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight;
};

let tick: ReturnType<typeof setInterval> | undefined;
let at: HTMLElement | undefined;
function letGo() {
  clearInterval(tick);
  at?.classList.remove("has-keys", "choose");
  at = undefined;
  run.id = "";
}
/** The keyboard comes to this card, and onto its answer once the gate says so. */
function take(el: HTMLElement, d: DecisionState) {
  letGo();
  wanted.id = "";
  Object.assign(run, { id: d.decisionId, byKey: false });
  at = el;
  gate.arrive(d.said || d.question, suggestsAnswer(d), Date.now());
  el.classList.add("has-keys");
  el.classList.toggle("choose", !gate.suggests);
  el.focus({ preventScroll: true });
  tick = setInterval(() => {
    const now = A.S.decisions.get(d.decisionId);
    if (!el.isConnected || !el.contains(document.activeElement) || !now || now.resolved || now.pending) return letGo();
    if (!seen(el)) gate.unseen(Date.now());
    else if (document.activeElement === el && gate.due(Date.now())) (el.querySelector<HTMLButtonElement>(".dk-acts .btn.primary:not(:disabled)") ?? el).focus({ preventScroll: true });
  }, TICK_MS);
}

export function useAskKeys(ref: RefObject<HTMLDivElement>, d: DecisionState) {
  useEffect(() => {
    if (ref.current && wanted.id === d.decisionId && !d.resolved && !d.pending) take(ref.current, d);
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const down = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement;
      if (on instanceof HTMLTextAreaElement || on instanceof HTMLInputElement) return void (run.byKey = true);
      if (go(e)) {
        // A held key answers nothing, on any card; on the card itself Enter only starts the moment again.
        const none = gate.press(e.key, e.repeat, Date.now());
        if (e.repeat || on === el || (run.id === d.decisionId && none)) return void (e.preventDefault(), e.stopPropagation());
        run.byKey = true;
        return;
      }
      const by = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!by || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const all = answers(el);
      const i = all.indexOf(on as HTMLButtonElement);
      if (on !== el && i < 0) return;
      const to = all[on === el ? 0 : Math.max(0, Math.min(all.length - 1, i + by))];
      if (!to) return;
      e.preventDefault();
      e.stopPropagation();
      gate.chose();
      to.focus();
    };
    const into = (e: FocusEvent) => e.target !== el && gate.chose();
    const point = () => (run.byKey = false);
    el.addEventListener("keydown", down);
    el.addEventListener("focusin", into);
    el.addEventListener("pointerdown", point);
    return () => {
      el.removeEventListener("keydown", down);
      el.removeEventListener("focusin", into);
      el.removeEventListener("pointerdown", point);
    };
  }, []);
}

/** An answer from a card's row. Given by key after ⌘J, the keyboard goes on to the next question. */
export function giveAnswer(d: DecisionState, option: "go" | "hold" | "reply", text?: string) {
  if (run.id !== d.decisionId || !run.byKey) return A.decide(d.decisionId, option, text);
  letGo();
  const task = d.taskId ? A.S.tasks.get(d.taskId) : undefined;
  if (d.reversible && option !== "reply" && A.linkUp()) A.decideHeld(d.decisionId, option, () => ({ words: answeredWords(d), ...(task ? { name: nameWords(task) } : {}) }));
  else A.decide(d.decisionId, option, text);
  A.nextNeeds?.();
}
