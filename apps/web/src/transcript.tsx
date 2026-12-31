// An opened task as a conversation with the agent, turn by turn (D210, after D152; D268): each
// turn opens with what someone said to the agent (the brief as a quiet folded card, your words, the
// partner's) and holds its answer in order: its words at the reading measure, and between them its
// steps, a run of them as one line in words ("Read 9 files, ran 2 commands"), a failure said in
// words, a subagent and thinking each their own line, each opening to what it holds. A finished
// turn folds under how long it worked; while it works, the working line ends the transcript.
// @ducter/protocol's transcript.ts builds the turns (keys hidden there too) and steps.ts names the
// steps, the same on every harness and on the Mac.
import { refusalLine, Ways } from "./refusal.tsx";
import type { HandoffLine, Place } from "@ducter/protocol";
import { HIDDEN, redact } from "@ducter/protocol/src/redact.ts";
import { unwrapShell, type Step } from "@ducter/protocol/src/steps.ts";
import { inTurn, lastSeq, latestVoice, quietRuns, serviceName, tallyOf, turnsOf, type Block, type Line, type StepRow, type Tally, type Turn } from "@ducter/protocol/src/transcript.ts";
import { builtTurns, indexOf, lowerBound, slotsOf, type SessionIndex, type Slot, type TurnCache } from "@ducter/protocol/src/session.ts";
import { landmarkNear, landmarksIn, landmarksOf, type Landmark } from "@ducter/protocol/src/landmarks.ts";
import { isLent, splitRefs, tokensShort } from "@ducter/protocol";
import { WordsWithRefs } from "./composer.tsx";
import type { MediaRef, WaiterView } from "@ducter/protocol";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { RefObject } from "preact";
import { scaledRow } from "./text-scale.ts";
import { heldStands, limitAt, WaitHow, waitSaid, waitStands } from "./work.tsx";
import { clock, day, shownDeviceName, span, spoken, stamp, when } from "./format.ts";
import { Component, type JSX } from "preact";
import { Btn, Chev, CodeChip, Facts, FileChip, Tag, TextBox, TextLink, WorkHead, type TagTone } from "./controls.tsx";
import { composerTune } from "./composer-tune.tsx";
import { chipText, fileKind, fileName, itemsOf, saidOut, toolAct, workOf, type Item, type Work } from "@ducter/protocol/src/stepview.ts";
import { openFileLink } from "./fileview.tsx";
import { SourceChip } from "./todos.tsx";
import { escArmed } from "./esc.ts";
import { A, effortWord } from "./app.ts";
import { handoffTaskWords } from "./handoff.ts";
import { duration, harnessName, modelName } from "./format.ts";
import { markdown } from "./markdown.ts";
import { MarkdownHtml } from "./mermaid-view.tsx";
import { CopyButton } from "./copy-button.tsx";
import { cantClause, cantLine } from "./cant.tsx";
import { MediaBlock } from "./media.tsx";
import { DocLine } from "./doc-line.tsx";
import { attention, effortOf, endable, finished, harnessOf, leftStopped, modelOf, ownRun, placeOf, title, yourTurn, type Task } from "./store.ts";
import { openAgentTask } from "./agent-view.tsx";
import { computerName, manyComputers, taskWhere } from "./where.ts";
import { rangeOf, topsOf } from "./vlist.ts";
import { Menu, MenuItem, MenuSep } from "./menu.tsx";
import { benchable, toggleBench } from "./workbench.tsx";
import { AgreedSays, ListSays } from "./work-list.tsx";
import { SentLines } from "./line-quotes.tsx";
import { useCanFill, useFill } from "./wide.ts";
import { GConfirm } from "./set-grid.tsx";
import { prsCarried } from "@ducter/protocol/src/pr-state.ts";
import { providerError, providerErrorKey } from "./task-words.ts";
import { terminalText } from "@ducter/protocol/src/terminal.ts";
import { AddedNote, AgainLine, againOpen, AgainReport, againReport, againTick, againTurn, PartnerRelay, RelayLine, relayWaits, ResultCard, WaitsLine } from "./task-result.tsx";
import { handOn, shiftUnder } from "./follow.ts";
import type { TaskScrollBridge } from "./task-place.ts";

export { goRelay } from "@ducter/protocol/src/transcript.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
const has = (key: string) => A.L.t(key) !== key;

// ---------- words ----------

/** The Go button's words: the action when it is a short verb ("好，继续" / "Continue"), else plain
 *  好 / Go; never a sentence with a full stop (D127). */
export function shortGo(label: string | undefined): string {
  const l = (label ?? "").trim().replace(/[.。!！]+$/, "").trim();
  if (!l || !shortVerb(l)) return t("decision.go");
  return t("decision.go.label", !A.L.style.cased ? l : l.charAt(0).toUpperCase() + l.slice(1));
}

/** At most 6 Chinese characters, or 5 English words in 28 letters (D493: "30 分钟后再试" is "Try again
 *  in 30 minutes"), and no sentence in it. */
export function shortVerb(l: string): boolean {
  if (/[，,；;：:。]/.test(l)) return false;
  const words = l.split(/\s+/).filter(Boolean).length;
  const han = [...l].filter((c) => c.codePointAt(0)! >= 0x2e80).length;
  return han > 0 ? han <= 6 && words <= 2 : words <= 5 && l.length <= 28;
}

// D471, D482: how a name is said is one implementation, shared with the home (packages/protocol/src/names.ts).
import { sayName, shortTitle, untrail } from "@ducter/protocol";
export { sayName, shortTitle, untrail };

/** A step's summary in words: "在 Chrome 里打开 appstoreconnect.apple.com". */
export function stepWords(st: Step): string {
  if (st.kind === "edited" && st.more) return t("step.edited.more", st.target ?? "", st.more);
  const key = `step.${st.kind}${st.act ? `.${st.act}` : ""}`;
  const tr = (k: string): string | undefined => {
    const v = A.L.t(k);
    if (v === k) return undefined;
    return v.includes("%[") ? A.L.t(k, st.target ?? "", st.app ?? "") : v;
  };
  if (st.app) {
    const v = tr(`${key}.app`);
    if (v !== undefined) return v;
  }
  if (!st.target) {
    const v = tr(`${key}.bare`);
    if (v !== undefined) return v;
  }
  const v = tr(key);
  if (v !== undefined && (st.target || !A.L.t(key).includes("%[1]"))) return v;
  return st.target || t(`step.label.${st.kind}`);
}

/** An English step starts on a capital: a step is its own line (D210). */
const capFirst = (s: string) => (!A.L.style.cased || !s ? s : s.charAt(0).toUpperCase() + s.slice(1));

/** A command, a path, a pattern: it reads in mono on the inline code tint. */
const codeLike = (st: Step) => !!st.target && !st.act && ["ran", "read", "edited", "searched"].includes(st.kind);

/** A step's sentence and, apart, the code it names (in mono): the agent's own words when its
 *  harness gave them; "没找到 nmem" for a probe that found nothing; "运行 nmem doctor". */
export function rowWords(r: StepRow): [string, string] {
  // A thought says its first heading (D291: never the label joined to it).
  if (!r.step) return [(r.thought ?? "").split("\n")[0] || t("step.label.thought"), ""];
  const st = r.step;
  if (r.outcome === "missing") {
    const base = `step.${st.kind}${st.act ? `.${st.act}` : ""}.missing`;
    const k = st.act === "cmd" && (st.target ?? "").includes(" ") ? `${base}.some` : base;
    return has(k) ? [t(k, st.target ?? ""), ""] : [t("step.missing"), st.target ?? ""];
  }
  // D210: its own words, and beside them what it ran.
  if (st.says) return [st.says, unwrapShell(r.command ?? "").split("\n")[0]!];
  if (codeLike(st)) return [t(`step.label.${st.kind}`), st.target!];
  return [capFirst(stepWords(st)), ""];
}

// ---------- marks ----------

const G = (p: { children: JSX.Element | JSX.Element[] }) => (
  <svg class="g" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    {p.children}
  </svg>
);
const GLYPHS: Record<string, () => JSX.Element> = {
  ran: () => <G><path d="M3 4.5 6.5 8 3 11.5M8.5 12h5" /></G>,
  read: () => <G><path d="M3.5 2h6.5l2.5 2.5V14h-9z M6 8h4M6 11h4" /></G>,
  edited: () => <G><path d="M3 13l.8-3.4 6.8-6.8 2.6 2.6-6.8 6.8z M8.8 4.6l2.6 2.6" /></G>,
  searched: () => <G><circle cx="7" cy="7" r="4.2" /><path d="M10.1 10.1 13 13" /></G>,
  browsed: () => <G><circle cx="8" cy="8" r="6" /><path d="M2 8h12M8 2q-3.6 6 0 12M8 2q3.6 6 0 12" /></G>,
  computer: () => <G><rect x="1.5" y="3" width="13" height="8" rx="1.6" /><path d="M8 11v3M5 14h6" /></G>,
  waited: () => <G><circle cx="8" cy="8" r="6" /><path d="M8 4.5V8l2.5 1.8" /></G>,
  delegated: () => <G><path d="M2.5 8h11M9.5 4l4 4-4 4" /></G>,
  other: () => <G><circle cx="8" cy="8" r="2.2" fill="currentColor" stroke="none" /></G>,
  thought: () => <G><circle cx="3.5" cy="8" r="1.3" fill="currentColor" stroke="none" /><circle cx="8" cy="8" r="1.3" fill="currentColor" stroke="none" /><circle cx="12.5" cy="8" r="1.3" fill="currentColor" stroke="none" /></G>,
  error: () => <G><path d="M4 4l8 8M12 4l-8 8" /></G>,
  flag: () => <G><path d="M4.5 14V2.5l8 2.5-8 2.5" /></G>,
  key: () => <G><circle cx="5" cy="8" r="2.8" /><path d="M7.8 8H14M12 8v2.6M14 8v2" /></G>,
  chev: () => <G><path d="M6 3.5 10.5 8 6 12.5" /></G>,
  group: () => <G><path d="M3 4.5h10M3 8h10M3 11.5h6" /></G>,
  // D530: a step through a connected service (never a bare dot), and the earlier steps of a stretch.
  plug: () => <G><path d="M5.5 2v3M10.5 2v3M3 5h10v2.5Q13 11 8 11T3 7.5zM8 11v3.5" /></G>,
  more: () => <G><circle cx="3.5" cy="8" r="1.1" fill="currentColor" stroke="none" /><circle cx="8" cy="8" r="1.1" fill="currentColor" stroke="none" /><circle cx="12.5" cy="8" r="1.1" fill="currentColor" stroke="none" /></G>,
  // D521: a watch (Claude Code's Monitor), an ended one's tick, and Stop's square.
  watch: () => <G><path d="M1.8 8q6.2-7.4 12.4 0q-6.2 7.4-12.4 0z" /><circle cx="8" cy="8" r="1.9" /></G>,
  check: () => <G><path d="M3.5 8.4 6.6 11.4 12.5 4.8" /></G>,
  stop: () => <G><rect x="4.5" y="4.5" width="7" height="7" rx="1.6" fill="currentColor" stroke="none" opacity="0.7" /></G>,
};

/** A step's drawn mark by its kind (D216: On hand's latest line uses the transcript's marks). */
export const StepMark = ({ k }: { k: string }) => (GLYPHS[k] ?? GLYPHS.other)!();

/** An ask's default as a small kitchen timer: a rim, and the time still left as a wedge. */
export function TimerPie({ frac }: { frac: number }) {
  const f = Math.max(0, Math.min(1, frac));
  const r = 5.5;
  const a = -Math.PI / 2 + 2 * Math.PI * f;
  const x = 8 + r * Math.cos(a), y = 8 + r * Math.sin(a);
  return (
    <svg class="pie" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.45" />
      {f >= 0.999 ? <circle cx="8" cy="8" r={r} class="left" /> : f > 0 && <path class="left" d={`M8 8V${8 - r}A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z`} />}
    </svg>
  );
}

// ---------- the blocks ----------

const working = (task: Task) => ["working", "queued"].includes(attention(task)) && !ownRun(task); // D1214: at work, with no turn to show or pause
// D320: the page is every turn of the task's session index, each built from its own held events
// and kept while they are the same (TurnCache), so a page landing or a live event builds only its
// own turns; a turn with nothing held is a placeholder of the index's height. A frame that
// changes nothing in the task (the clock's tick, another task's event) reuses all of it. Until
// the home's index comes (or from a home before D320), an index of what is held stands in.
type Memo = { v: number; n: number; ix?: SessionIndex; ixn: number; live: boolean; slots: Slot[]; blocks: Block[]; turns: Turn[]; inTurn: boolean };
const blockCache = new WeakMap<Task, Memo>();
const TAIL_TURNS = 6;
const turnCache = new WeakMap<Task, TurnCache>();
const memo = (task: Task): Memo => {
  const live = working(task);
  const c = blockCache.get(task);
  const ixn = task.index ? task.index.n : -1;
  if (c && c.v === task.version && c.n === task.events.length && c.ix === task.index && c.ixn === ixn && c.live === live) return c;
  // D271: its last stretch is live only while a turn is under way.
  const now = inTurn(task.events);
  let cache = turnCache.get(task);
  if (!cache) turnCache.set(task, (cache = new Map()));
  const slots = slotsOf(harnessOf(task), task.index ?? indexOf(task.events), task.events, live && now, cache);
  // What the rest of the page reads (the end line, the foot, On hand's row): the newest turns held.
  const turns = builtTurns(slots.slice(-TAIL_TURNS));
  const blocks = turns.flatMap((t) => (t.prompt ? [t.prompt, ...t.body] : t.body));
  const m: Memo = { v: task.version, n: task.events.length, ...(task.index ? { ix: task.index } : {}), ixn, live, slots, blocks, turns, inTurn: now };
  blockCache.set(task, m);
  return m;
};
export const taskBlocks = (task: Task): Block[] => memo(task).blocks;
/** The task's turns built from what is held (D271, D320). */
export const taskTurns = (task: Task): Turn[] => memo(task).turns;
/** How many of the task's turns are built and kept (tests: a page builds only what it draws). */
export const builtCount = (task: Task): number => turnCache.get(task)?.size ?? 0;
/** D320: every turn of the task's session, built or a placeholder. */
export const taskSlots = (task: Task): Slot[] => memo(task).slots;
/** D320: the locator's turns: every turn of the session, what opened it from the index when it isn't held. */
const locCache = new WeakMap<Slot[], Turn[]>();
export const locatorTurns = (task: Task): Turn[] => {
  const slots = taskSlots(task);
  let l = locCache.get(slots);
  if (!l) locCache.set(slots, (l = slots.map((s) => ({ seq: s.it.seq, ...(s.it.p ? { prompt: s.it.p } : {}), body: [] }))));
  return l;
};
/** When the person last spoke to the task (its last turn of theirs), or undefined. */
export function saidAt(task: Task): string | undefined {
  const turns = memo(task).turns;
  for (let i = turns.length - 1; i >= 0; i--) {
    const p = turns[i]!.prompt;
    if (p?.k !== "you") continue;
    for (let j = task.events.length - 1; j >= 0; j--) if (task.events[j]!.seq === p.seq) return task.events[j]!.ts;
    return undefined;
  }
  return undefined;
}
/** Whether a turn is under way now: something since its last turn ended (D271). */
export const taskInTurn = (task: Task): boolean => working(task) && memo(task).inTurn;

const sameWords = (a: string, b: string) => a.trim().replace(/[\s。.]+$/, "") === b.trim().replace(/[\s。.]+$/, "");

/** The brief, or what the partner passed on: a quiet card under who said it, three lines until
 *  opened; a hidden key said so; its pictures small under the words. */
function PromptCard({ task, b, label }: { task: Task; b: Block & { text: string; note?: string; media?: MediaRef[] }; label: string }) {
  const [open, setOpen] = useState(false);
  const el = useRef<HTMLElement>(null);
  // Before it is laid out, a guess by length; then whether a line of it is really cut at this width.
  const guess = b.text.split("\n").length > 3 || [...b.text].length > 180 || (!!b.note && (b.note.split("\n").length > 3 || b.note.replace(/[\u2e80-\uffff]/g, "xx").length > 130));
  const [cut, setCut] = useState<boolean>();
  useLayoutEffect(() => {
    const card = el.current;
    if (open || !card) return;
    const read = () => {
      const parts = [...card.querySelectorAll<HTMLElement>(".brief-text, .added-text")].filter((x) => x.clientHeight > 0);
      if (parts.length) setCut(parts.some((x) => x.scrollHeight > x.clientHeight + 1));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(read);
    ro.observe(card);
    return () => ro.disconnect();
  }, [open, b.text, b.note]);
  const long = open || (cut ?? guess);
  const hidden = b.text.includes(HIDDEN) || !!b.note?.includes(HIDDEN);
  return (
    <section ref={el} class={`brief${open ? " open" : ""}`} aria-label={label}>
      <small>{label}</small>
      <div class="brief-text">{b.text}</div>
      {b.note ? <AddedNote note={b.note} persona={task.card?.persona} /> : null}
      {b.media?.length ? <MediaBlock media={b.media} side="task" ctx={{ kind: "task", taskId: task.id }} /> : null}
      {(hidden || long) && (
        <div class="brief-foot">
          {hidden && (
            <span class="hidden-key">
              {GLYPHS.key!()}
              {t("secret.hidden")}
            </span>
          )}
          <span class="grow" />
          {long && (
            <button class="qlink" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? t("task.asked.less") : t("task.asked.more")}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function placedName(task: Task): string {
  const p = placeOf(task);
  return (p.kind === "repo" ? p.repoPath : p.kind === "folder" ? p.path : "").replace(/\/+$/, "").split("/").pop() || task.card?.project || ""; // the folder's own name, as the head says it
}

/** D1266: the folder a task that has begun would leave its work in when it starts over in another; "" for one that hasn't. */
export const leftIn = (task: Task): string => (task.card?.placeBy && task.card.attention !== "queued" ? placedName(task) : "");

/**
 * D1266: the folder Ducter took from their words, under those words, with one tap to another while the task is
 * open; and before that, that it is being looked for. Nothing for a folder they picked themselves, or for none.
 */
function PlacedLine({ task }: { task: Task }) {
  const c = task.card;
  if (!c || !["queued", "working", "needs_you", "blocked"].includes(c.attention)) return null;
  const reading = !!c.placing && c.attention === "queued";
  if (!reading && !c.placeBy && !c.placeGone) return null;
  const p = placeOf(task);
  const name = placedName(task);
  if (!reading && !c.placeGone && !name) return null;
  return (
    <div class="placed">
      <span>{reading ? t("task.placing") : c.placeGone ? t("task.placed.gone", c.placeGone) : manyComputers() ? t("task.placed.on", name, computerName((p as { device?: string }).device)) : t("task.placed", name)}</span>
      <Btn kind="text" size="sm" label={t("task.placed.change")} about={t("cant.pick.title")} onClick={() => A.openFolderFor(task.id, p.kind === "repo" || p.kind === "folder" ? p.device : undefined)} />
    </div>
  );
}

/**
 * D617 (D590's leftover): what memory brought into this task's first turn, under the brief:
 * one muted line that unfolds into the memories' titles (each opens Settings › Memory on it) and
 * 修正这条记忆 / Correct this memory. D895 (#529): that fixes the memory in place, as the 想起了
 * card's 改 does (D708): the row's title becomes the shared multi-line field with 改好 / Done fixing
 * and 取消 / Cancel; the words go back to Nowledge Mem, which retires the old memory (D652); the row
 * waits for Mem, says why in the failed ink on a refusal, and shows the corrected words with 你改过 /
 * You fixed it. Nothing is sent to the conversation. Nothing shows when nothing was brought in.
 */
function RecalledLine({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  const notes = task.recalled ?? [];
  if (!notes.length) return null;
  return (
    <div class="recalled">
      <Btn kind="text" size="sm" class="recalled-toggle" chev expanded={open} label={t("task.recalled.line", String(notes.length))} about={t("task.recalled.line.about")} onClick={() => setOpen(!open)} />
      {open && (
        <div class="recalled-list">
          {notes.map((n, i) => (n.id ? <RecalledRow key={n.id} id={n.id} title={n.title} /> : (
            <div class="recalled-row" key={`${i}:${n.title}`}>
              <span class="recalled-title" dir="auto">{n.title}</span>
            </div>
          )))}
        </div>
      )}
    </div>
  );
}

/** D895: one memory the task was given, fixed where it is shown (D708's editor, D652's wait). */
export function RecalledRow({ id: givenId, title: givenTitle }: { id: string; title: string }) {
  const [fixing, setFixing] = useState(false);
  const [words, setWords] = useState(givenTitle);
  const box = useRef<HTMLDivElement>(null);
  // A fix is a new memory under a new id: the row shows the corrected words and names the new one.
  const fx = A.memFixedHere.get(givenId);
  const id = fx?.id ?? givenId;
  const title = fx?.title ?? givenTitle;
  const busy = A.memBusy?.id === id && A.memBusy.op === "fix";
  const failed = A.memFailed?.id === id && A.memFailed.op === "fix" ? A.memFailed : undefined;
  // The turn above it redraws only when its own events change (TurnView), so while Mem is asked
  // this row listens for the answer itself.
  const [, redraw] = useState(0);
  useLayoutEffect(() => {
    if (!busy) return;
    const off = A.onChange(() => redraw((n) => n + 1));
    return () => void off();
  }, [busy]);
  useEffect(() => {
    if (!fixing) return;
    const el = box.current?.querySelector("textarea");
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [fixing]);
  const changed = !!words.trim() && words.replace(/\s+/g, " ").trim() !== title;
  const save = () => {
    if (changed) A.memFix(id, words);
    setFixing(false);
  };
  const cancel = () => (setWords(title), setFixing(false));
  if (fixing)
    return (
      <div class="recalled-row fixing">
        <div
          class="recall-fix recalled-fix"
          ref={box}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) e.preventDefault(), save();
            if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), cancel();
          }}
        >
          <TextBox value={words} label={t("learned.fix")} onInput={setWords} />
          <div class="recall-acts fix">
            {/* D533: the group's primary first, on the left; the quiet way out after it. */}
            <Btn kind="primary" size="sm" label={t("recall.fix.save")} disabled={!changed} onClick={save} />
            <Btn kind="text" size="sm" label={t("learned.cancel")} onClick={cancel} />
          </div>
        </div>
      </div>
    );
  return (
    <div class="recalled-row">
      <TextLink class="recalled-title" label={title} about={t("task.recalled.open")} onClick={() => A.openMemory(id, title)} />
      {busy ? (
        <p class="recalled-wait mem-wait" role="status" aria-busy="true">
          <span class="spin sm" aria-hidden="true" /> {t("mem.done.wait")}
        </p>
      ) : fx ? (
        <span class="recalled-done learned-ok">
          <Check />
          {t("learned.fixed")}
        </span>
      ) : (
        <Btn kind="text" size="sm" class="recalled-wrong" label={t("task.recalled.wrong")} about={title} onClick={() => (setWords(title), setFixing(true))} />
      )}
      {failed && (
        <p class="recalled-failed mem-failed" role="alert">
          {failed.why === "copy_left" ? t("mem.done.why.copy_left") : t("mem.done.failed.fix", t(`mem.done.why.${failed.why}`))}
        </p>
      )}
    </div>
  );
}

/** At most this many lines of a step's output show before "n more lines". */
const OUTPUT_LINES = 12;

/** What a step ran and printed: its first lines, the rest on a tap. */
/**
 * D320: the whole of a text the transcript cut (a megabyte of output, a pasted log): read from its
 * held event and opened as plain text in the browser's own viewer, never laid out in the page.
 */
function fullText(seq: number): string {
  // D813: a subagent's conversation open in its place reads its own events.
  const task = openAgentTask() ?? (A.route.name === "task" ? A.S.tasks.get(A.route.id) : undefined);
  const ev = task?.events[lowerBound(task.events, seq)];
  if (!ev || ev.seq !== seq) return "";
  const b = ev.body as { text?: string; summary?: string; brief?: string; tool?: { output?: string } };
  if (b.tool?.output !== undefined) return terminalText(redact(b.tool.output));
  return redact(b.text ?? b.summary ?? b.brief ?? "");
}

function ShowAll({ seq, n }: { seq: number; n: number }) {
  const open = () => {
    const text = fullText(seq);
    if (!text) return;
    const href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    window.open(href, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  };
  return (
    <button type="button" class="qlink more" onClick={open}>
      {t("text.all", n.toLocaleString())}
    </button>
  );
}

function Output({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  // D636: a progress bar's frames and ANSI tints are the terminal's, not the page's: last state
  // per line, escapes stripped, then the "n more lines" note.
  const clean = terminalText(text);
  const lines = clean.split("\n");
  const cut = !all && lines.length > OUTPUT_LINES;
  return (
    <div class="raw">
      <pre>{cut ? lines.slice(0, OUTPUT_LINES).join("\n") : clean}</pre>
      {cut && (
        <button class="qlink more" onClick={() => setAll(true)}>
          {t("step.lines.more", lines.length - OUTPUT_LINES)}
        </button>
      )}
    </div>
  );
}

/** An edit's lines (D210): what it put in on the done tint, what it took out on the failed tint. */
function Diff({ r }: { r: StepRow }) {
  return (
    <div class="diff" role="group" aria-label={t("step.label.edited")}>
      {r.diff!.map((l, i) =>
        l.startsWith("@@ ") ? (
          <div key={i} class="dl head">
            {l.slice(3)}
          </div>
        ) : l === "@@" ? (
          <div key={i} class="dl gap" aria-hidden="true">
            ⋯
          </div>
        ) : (
          <div key={i} class={`dl${l[0] === "+" ? " add" : l[0] === "-" ? " del" : ""}`}>
            <span class="sign" aria-hidden="true">
              {l[0] === "-" ? "−" : l[0] === "+" ? "+" : " "}
            </span>
            {l.slice(1)}
          </div>
        ),
      )}
      {r.diffMore ? <div class="dl gap">{t("step.lines.more", r.diffMore)}</div> : null}
    </div>
  );
}

// ---------- D268: a run in words, a failure in words, how long ----------

/** A span of time as a person says it: "4 秒", "3 分 12 秒" / "4s", "3m 12s". */
export function dur(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return t("dur.s", s);
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? t("dur.ms", m, s % 60) : t("dur.m", m);
  return t("dur.hm", Math.floor(m / 60), m % 60);
}

/** A run of steps in one line (D268): at most two phrases, in the tally's priority, the rest counted. */
export function groupWords(tally: Tally[]): string {
  const one = (x: Tally) => (x.kind === "used" ? (x.n === 1 ? t("tally.used.one", x.name ?? "") : t("tally.used", x.name ?? "", x.n)) : x.n === 1 ? t(`tally.${x.kind}.one`) : t(`tally.${x.kind}`, x.n));
  const rest = tally.slice(2).reduce((a, x) => a + x.n, 0);
  const s = tally.slice(0, 2).map(one).join(t("tally.and")) + (rest ? (rest === 1 ? t("tally.rest.one") : t("tally.rest", rest)) : "");
  return capFirst(s);
}

/** What a step is doing now, present tense (D268): its words, and apart the subject it names (in mono). */
export function liveRow(r: StepRow): [string, string] {
  if (!r.step) return [t("live.thinking"), ""];
  const st = r.step;
  if (st.kind === "other" && st.via) return [t("live.used", serviceName(st.via)), ""];
  const subject = st.kind === "ran" ? unwrapShell(r.command ?? "").split("\n")[0]! || st.target || "" : st.target ?? "";
  if (subject && !st.act && ["ran", "read", "edited", "searched"].includes(st.kind)) return [t(`live.${st.kind}`, "\u0001").split("\u0001")[0]!.trimEnd(), subject];
  return rowWords(r);
}

/** A failure in words (D268): what the service said, with its HTTP status, never its raw JSON. */
export function failWords(r: StepRow): string {
  const st = r.step;
  const code = r.code;
  const via = st?.kind === "other" && st.via ? serviceName(st.via) : "";
  const file = /file|content|blob/i.test(st?.target ?? "");
  const say = (base: string, f = false) => {
    const k = `${base}${f ? ".file" : ""}${via ? ".via" : ""}`;
    return via ? t(k, via, code) : t(k, code);
  };
  if (code === 404) return say("fail.404", file);
  if (code === 401 || code === 403) return say("fail.403");
  if (code === 429) return say("fail.429");
  if (code && code >= 500) return say("fail.5xx");
  if (code) return t("fail.code", r.hint ?? "", code);
  return r.hint ?? "";
}

const HAN = /[⺀-⿿぀-ヿ㐀-䶿一-鿿豈-﫿]/;
/** Reading text is 1.75 high when it holds Chinese, else 1.6: per text, not per app language (D268). */
export const hanClass = (s: string) => (HAN.test(s) ? " han" : "");

const Check = () => (
  <svg class="g ok" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
  </svg>
);

// ---------- D530: the steps as rows ----------

/** What a step's row says, apart: a plain verb, its object as a mono chip or a file chip, muted words. */
export type Parts = { verb: string; code?: string; file?: string; path?: string; words?: string; more?: string; tip?: string };

/** A step's drawn mark (D530): a web search a globe, a service's tool a plug, else its kind's. */
const stepMarkOf = (st: Step): string => (st.kind === "searched" && st.act === "web" ? "browsed" : st.kind === "other" && st.via ? "plug" : st.kind);

/** A step in its row's words (D530): a plain verb (the present tense while it is the live one) and
 *  the object it acted on, never a verb alone and never a raw tool name. */
export function rowParts(r: StepRow, live = false): Parts {
  const now = (k: string, past: string) => (live ? t(`now.${k}`) : past);
  const label = (k: string) => t(`step.label.${k}`);
  if (!r.step) {
    const head = (r.thought ?? "").split("\n")[0]!.trim();
    const took = r.ms !== undefined && r.ms >= 1000 ? t("think.took", dur(r.ms)) : t("think.brief");
    return { verb: now("thought", took), words: head };
  }
  const st = r.step;
  if (r.outcome === "missing") {
    const [verb, code] = rowWords(r);
    return { verb, ...(code ? { code } : {}) };
  }
  const cmd = unwrapShell(r.command ?? "");
  switch (st.kind) {
    case "delegated":
      return { verb: now("sub", label("sub")), ...(st.target ? { words: st.target } : {}) };
    case "other":
      if (st.via) {
        const { act, object } = toolAct(st.target ?? "");
        return { verb: t("use.say", serviceName(st.via), t(`use.act.${act}`)), ...(object ? { code: object } : {}) };
      }
      if (st.target) return { verb: label("other"), code: st.target };
      break;
    case "ran": {
      const code = cmd ? chipText(cmd) : st.target ?? "";
      const verb = st.act ? capFirst(stepWords(st)) : code ? now("ran", label("ran")) : t("step.ran.bare");
      return { verb, ...(code ? { code } : {}), tip: st.says || cmd.split("\n")[0]! };
    }
    case "read":
      if (st.act === "list" && st.target) return { verb: label("list"), code: st.target };
      if (st.act) return { verb: capFirst(stepWords(st)) };
      if (st.target) return { verb: now("read", label("read")), file: st.target, ...(r.path ? { path: r.path } : {}) };
      return { verb: t("step.read.bare") };
    case "edited":
      if (st.act) return { verb: capFirst(stepWords(st)) };
      if (st.target) return { verb: now("edited", label("edited")), file: st.target, ...(r.path ? { path: r.path } : {}), ...(st.more ? { more: t("step.edited.others", st.more) } : {}) };
      return { verb: t("step.edited.bare") };
    case "searched":
      if (st.act === "web" && st.target) return { verb: now("web", label("web")), words: st.target };
      if (!st.act && st.target) return { verb: now("searched", label("searched")), code: st.target };
      if (!st.act) return { verb: t("step.searched.bare") };
      break;
  }
  return { verb: capFirst(stepWords(st)) };
}

/** The task the transcript is shown in, for a file chip's open (D356 finds it by the path, too). */
const shownTask = () => (A.route.name === "task" ? A.route.id : undefined);

/** A file chip of a step (D530): opens the file in Ducter's viewer when its path is known. */
const StepFile = ({ tail, path, cls }: { tail: string; path?: string; cls?: string }) => (
  <FileChip name={fileName(tail)} tail={tail} picture={fileKind(tail) === "picture"} {...(cls ? { cls } : {})} {...(path ? { onOpen: () => openFileLink(path, shownTask()) } : {})} />
);

/** A clock that ticks once a second while it is shown: how long since `from`. */
function Since({ from }: { from: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(h);
  }, []);
  return <span class="took">{dur(Date.now() - from)}</span>;
}

/** One step (D530): its row 28 tall (the mark, the verb in 13 medium, its object in a chip, muted
 *  words, its counts, at the right what it took or that it failed, a chevron when it opens), a
 *  failure's words under it, and what it ran and printed, its diff or its thinking once opened. */
function Row({ r, live, task }: { r: StepRow; live?: boolean; task?: Task }) {
  const [open, setOpen] = useState(false);
  const p = rowParts(r, live);
  const st = r.step;
  const lines = [st?.says, r.command && `$ ${unwrapShell(r.command)}`, r.output].filter(Boolean);
  const detail = !st ? ((r.thought ?? "").includes("\n") || [...(p.words ?? "")].length >= 60 ? r.thought ?? "" : "") : !r.diff && (r.command || r.output) ? lines.join("\n") : "";
  const opens = !!detail || !!r.diff;
  const bad = r.outcome === "error";
  const cls = `step${bad ? " bad" : ""}${st?.kind === "background" ? " bg" : ""}${r.outcome === "missing" ? " quiet" : ""}${open ? " open" : ""}${live ? " running" : ""}`;
  const at = live && task ? tsOf(task, r.seq) : NaN;
  const inner = (
    <>
      {live ? <span class="spin sm" aria-hidden="true" /> : bad ? GLYPHS.error!() : !st ? GLYPHS.thought!() : (GLYPHS[stepMarkOf(st)] ?? GLYPHS.other)!()}
      <span class="verb" title={p.tip || p.verb}>
        {p.verb}
      </span>
      {p.file && <StepFile tail={p.file} {...(p.path ? { path: p.path } : {})} />}
      {p.code && <CodeChip text={p.code} title={r.command ? unwrapShell(r.command) : p.code} />}
      {p.words && (
        <span class={`words${hanClass(p.words)}`} title={p.words}>
          {p.words}
        </span>
      )}
      {p.more && <span class="times">{p.more}</span>}
      {r.n > 1 && <span class="times">×{r.n}</span>}
      {r.added ? <span class="plus">+{r.added}</span> : null}
      {r.removed ? <span class="minus">−{r.removed}</span> : null}
      <span class="grow" />
      {live && Number.isFinite(at) ? (
        <Since from={at} />
      ) : st?.kind === "delegated" && r.ms !== undefined ? (
        <span class="took">
          <Check />
          {r.ms >= 1000 ? dur(r.ms) : ""}
        </span>
      ) : bad && st?.kind !== "background" ? (
        <span class="bad-tag">{t("step.label.error")}</span>
      ) : null}
      {opens && <span class="chev">{GLYPHS.chev!()}</span>}
    </>
  );
  const hint = bad ? failWords(r) : "";
  return (
    <div class="sline">
      {opens ? (
        <button class={cls} aria-expanded={open} onClick={() => setOpen(!open)}>
          {inner}
        </button>
      ) : (
        <div class={cls}>{inner}</div>
      )}
      {hint && !open && (r.code ? <div class={`failline${hanClass(hint)}`}>{hint}</div> : <div class="failline raw" title={hint}><code>{hint}</code></div>)}
      {open && !st && (
        <div class="thought-text">
          {(r.thought ?? "")
            .split("\n")
            .filter(Boolean)
            .map((h, i) => (
              <p key={i}>{h}</p>
            ))}
        </div>
      )}
      {open && st && (r.diff ? <Diff r={r} /> : <Output text={detail} />)}
      {open && r.outputFull ? <ShowAll seq={r.seq} n={r.outputFull} /> : null}
    </div>
  );
}

/** A run of file reads as one row (D530): "读了 3 个文件" and the files' chips, the rest counted. */
const FILES_SHOWN = 3;
function FilesRow({ rows }: { rows: StepRow[] }) {
  const names = rows.map((r) => fileName(r.step!.target!));
  return (
    <div class="sline">
      <div class="step files" aria-label={[t("step.read.files", rows.length), ...names].join(" ")}>
        {GLYPHS.read!()}
        <span class="verb">{t("step.read.files", rows.length)}</span>
        {rows.slice(0, FILES_SHOWN).map((r, i) => (
          <StepFile key={r.seq} tail={r.step!.target!} {...(i ? { cls: "extra" } : {})} {...(r.path ? { path: r.path } : {})} />
        ))}
        {rows.length > FILES_SHOWN && (
          <span class="times more-wide" title={names.slice(FILES_SHOWN).join("\n")}>
            {t("step.files.more", rows.length - FILES_SHOWN)}
          </span>
        )}
        {/* D530: at a phone's width, the first file and the rest counted (app.css). */}
        <span class="times more-narrow" title={names.slice(1).join("\n")}>
          {t("step.files.more", rows.length - 1)}
        </span>
      </div>
    </div>
  );
}

/** How many of a long stretch's rows show under "前面还有 n 步" (D530), which opens the rest in place. */
const STEP_TAIL = 8;

/** A stretch of steps (D530, D1037). What the person reads is the agent's words and its thinking;
 *  the tools between are how it got there, so each run of two or more steps between them is one
 *  quiet line in words that opens in place, folded by default, the live turn too. A thought, a
 *  failure and the live step (present tense) always stand as their own rows. */
function Stretch({ task, b, live }: { task: Task; b: Extract<Block, { k: "steps" }>; live: boolean }) {
  const items: Item[] = itemsOf(b.lines);
  let now: Item | undefined;
  if (live && items.length) {
    const last = items.pop()!;
    if (last.k === "files") {
      const rest = last.rows.slice(0, -1);
      if (rest.length >= 2) items.push({ k: "files", seq: rest[0]!.seq, rows: rest });
      else for (const r of rest) items.push({ k: "row", row: r });
      now = { k: "row", row: last.rows.at(-1)! };
    } else now = last;
  }
  const out: JSX.Element[] = [];
  let run: Item[] = [];
  const flush = () => {
    if (run.length) out.push(<StepRun key={`run${firstSeq(run[0]!)}`} task={task} run={run} />);
    run = [];
  };
  for (const it of items) {
    if (it.k === "row" && (!it.row.step || it.row.outcome === "error")) {
      flush();
      out.push(<Row key={it.row.seq} r={it.row} task={task} live={false} />);
    } else run.push(it);
  }
  flush();
  if (now) out.push(now.k === "files" ? <FilesRow key={`f${now.seq}`} rows={now.rows} /> : <Row key={now.row.seq} r={now.row} task={task} live />);
  return <div class="lines">{out}</div>;
}

const firstSeq = (it: Item) => (it.k === "files" ? it.seq : it.row.seq);

/** How many steps a run holds, and its rows for the tally. */
function runSteps(run: Item[]): [number, StepRow[]] {
  let n = 0;
  const rows: StepRow[] = [];
  for (const it of run) {
    if (it.k === "files") {
      n += it.rows.length;
      rows.push(...it.rows);
    } else if (it.row.step) {
      n += Math.max(it.row.n, 1);
      rows.push(it.row);
    }
  }
  return [n, rows];
}

/** One run of steps between the agent's words (D1037): one step as its own row; two or more as one
 *  line in words, folded until pressed, its rows under it once open (the last STEP_TAIL of a long
 *  one under "前面还有 n 步"). */
function StepRun({ task, run }: { task: Task; run: Item[] }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [n, rows] = runSteps(run);
  const draw = (it: Item) => (it.k === "files" ? <FilesRow key={`f${it.seq}`} rows={it.rows} /> : <Row key={it.row.seq} r={it.row} task={task} live={false} />);
  if (n < 2 || !rows.length) return <>{run.map(draw)}</>;
  const from = !all && run.length > STEP_TAIL ? run.length - STEP_TAIL : 0;
  return (
    <>
      <div class="sline">
        <button class="step earlier-steps run" aria-expanded={open} onClick={() => setOpen(!open)}>
          {GLYPHS.more!()}
          <span class="words">{groupWords(tallyOf(rows))}</span>
        </button>
      </div>
      {open && (
        <div class="run-in">
          {from > 0 && (
            <div class="sline">
              <button class="step earlier-steps" onClick={() => setAll(true)}>
                {GLYPHS.more!()}
                <span class="words">{t("steps.earlier", runSteps(run.slice(0, from))[0])}</span>
              </button>
            </div>
          )}
          {run.slice(from).map(draw)}
        </div>
      )}
    </>
  );
}

/** The agent's plan (D268): its items, a ring to do, a dashed ring under way, a check once done. */
function PlanCard({ b }: { b: Extract<Block, { k: "plan" }> }) {
  const done = b.items.filter((i) => i.state === "done").length;
  return (
    <section class="plan" aria-label={t("plan.title")}>
      <header>
        <b>{t("plan.title")}</b>
        <span>{t("plan.progress", done, b.items.length)}</span>
      </header>
      <ul>
        {b.items.map((i, n) => (
          <li key={n} class={i.state}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
              {i.state === "done" ? (
                <>
                  <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" />
                  <path d="M5 8.3 7 10.3 11 5.8" stroke="var(--surface)" stroke-width="1.7" />
                </>
              ) : (
                <circle cx="8" cy="8" r="6" stroke-dasharray={i.state === "doing" ? "2.4 2.2" : undefined} />
              )}
            </svg>
            <span>{i.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A time of day, with its day only when it isn't today (D297's reset). */
function soonClock(iso: string, now = Date.now()): string {
  return day(A.L, iso, now) === day(A.L, new Date(now).toISOString(), now) ? clock(iso) : when(A.L, iso, now);
}

/** What fills a note's %s (D207): a computer, an agent, an effort; a computer it didn't name is said plainly. */
/** D282: a switch inside the task: another agent, another model or effort, another computer. Its
 *  time is drawn apart (D291); a model with its effort reads "Sonnet（高）". */
export function switchLine(b: Extract<Block, { k: "note" }>): string {
  if (b.say === "retuned") {
    const m = b.name && modelName(b.name), e = b.effort && effortWord(A.L, b.effort);
    return t("note.retuned", m && e ? t("who.name", m, e) : m || e || t("note.retuned.default"));
  }
  return t(`note.${b.say}`, b.name || t("note.computer"));
}

/** D299: where an outside session's earlier turns began: the agent and the day. */
export function earlierLine(b: Extract<Block, { k: "note" }>): string {
  const agent = b.name || t("note.earlier.agent");
  const ms = b.at ? Date.parse(b.at) : NaN;
  if (!Number.isFinite(ms)) return t("note.earlier.undated", agent);
  const day = new Date(ms).toLocaleDateString(A.L.lang, { month: "short", day: "numeric" });
  return t("note.earlier", agent, day);
}

function noteName(b: Extract<Block, { k: "note" }>): string {
  if (b.say === "effort_dropped") return b.name ? effortWord(A.L, b.name) : "";
  if (b.say === "offline" || b.say === "reconnecting" || b.say === "back" || b.say === "waiting_device") return b.name || t("note.computer");
  if (b.say === "closing") return b.name || computerName("local");
  return b.name ?? "";
}

/** The agent's words (D271): then one quiet line, 保存了进度 when it saved them, and on hover its
 *  time, how long its turn worked and Copy. D492: a finished turn's last words (its answer) keep
 *  that line in view, and a touch screen shows it always; Copy is a button with the copy mark. */
function Voice({ task, b, took, times, last }: { task: Task; b: Extract<Block, { k: "voice" }>; took?: string; times?: number; last?: boolean }) {
  const err = providerError(b.text);
  if (err) return <ErrVoice task={task} b={b} code={err.code} times={times ?? 1} />;
  const ms = tsOf(task, b.seq);
  const at = Number.isFinite(ms) ? clock(new Date(ms).toISOString()) : "";
  return (
    <div class="voice">
      <MarkdownHtml class={`tx assistant md${hanClass(b.text)}`} dir="auto" html={markdown(b.text, t("reply.copy"), true)} />
      {b.full ? <ShowAll seq={b.seq} n={b.full} /> : null}
      <small class={`vmeta${b.saved || last ? " kept" : ""}${last ? " shown" : ""}`}>
        {b.saved && <span class="saved">{t("task.saved")}</span>}
        <span class="hov">
          {at && <span>{at}</span>}
          {took && <span>{took}</span>}
          <CopyButton cls="qlink vcopy" text={() => b.text} />
        </span>
      </small>
    </div>
  );
}


/**
 * D484: a provider's raw error that an agent printed as its words (a warning sign, then "INVALID_ARGUMENT (code 400):
 * * GenerateContentRequest.tools[0]…") is said as a failed step: who refused and its code apart,
 * how many times in a row, and the original verbatim behind 看看为什么. Never a headline of JSON.
 */
function ErrVoice({ task, b, code, times }: { task: Task; b: Extract<Block, { k: "voice" }>; code: number; times: number }) {
  const [open, setOpen] = useState(false);
  const who = harnessName(harnessOf(task)) || t("note.computer");
  const line = t(providerErrorKey(code), who);
  return (
    <div class="sline perr">
      <div class="step bad">
        {GLYPHS.error!()}
        <span class="sum" title={line}>
          {line}
        </span>
        <code class="subj mono">{code}</code>
        {times > 1 && <span class="times">{t("perr.times", times)}</span>}
      </div>
      <button type="button" class="qlink perr-why" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t("perr.hide") : t("perr.why")}
      </button>
      {open && <Output text={b.text.replace(/^\s*\u26A0\uFE0F?\s*/, "")} />}
    </div>
  );
}

/**
 * D484: a provider's error said again in the same turn (the nudge after it got the same answer) is
 * one line with how many times; the runner's own "something went wrong" right after it says
 * nothing the line doesn't.
 */
export function foldErrors(body: Block[]): { b: Block; times: number }[] {
  const out: { b: Block; times: number }[] = [];
  let lastErr: { b: Block; times: number } | undefined;
  for (const b of body) {
    if (b.k === "voice" && providerError(b.text)) {
      if (lastErr && (lastErr.b as { text: string }).text === b.text) {
        lastErr.times++;
        continue;
      }
      out.push((lastErr = { b, times: 1 }));
      continue;
    }
    if (b.k === "note" && b.say === "error" && lastErr) continue;
    // "It stopped without reporting back" then "it stopped without saying how it went, so I'm
    // working out how to carry on": the second says the first and what comes next.
    const prev = out.at(-1)?.b;
    if (b.k === "note" && b.say === "mend_stall" && prev?.k === "note" && prev.say === "stalled") out.pop();
    if (b.k !== "note") lastErr = undefined;
    out.push({ b, times: 1 });
  }
  return out;
}

/** D349: it saved its progress, its own note: only 保存了进度, its time on hover, never the note. */
function Saved({ task, b }: { task: Task; b: Extract<Block, { k: "saved" }> }) {
  const ms = tsOf(task, b.seq);
  const at = Number.isFinite(ms) ? clock(new Date(ms).toISOString()) : "";
  return (
    <div class="voice saved-only">
      <small class="vmeta kept">
        <span class="saved">{t("task.saved")}</span>
        {at && <span class="hov">{at}</span>}
      </small>
    </div>
  );
}

/** D609: one quiet line under a task's last report: given → taken → its outcome. No card, no
 *  button: what the helper did with the work, in words. */
export function HandoffNote({ h }: { h: HandoffLine }) {
  return <p class={`handoff-line ${h.state}`}>{handoffTaskWords(h, A.L)}</p>;
}

/** D680: the agent's own last words, folded on the result card they were said before: a quiet
 *  「它的原话」 / "Its own words" that opens them in place, never a second copy of the result. */
function SaidWords({ b }: { b: Extract<Block, { k: "report" }> }) {
  const [open, setOpen] = useState(false);
  if (!b.said || !b.said.text.trim()) return null;
  return (
    <div class={`rc-said${open ? " open" : ""}`}>
      <Btn kind="text" size="sm" chev expanded={open} label={t("result.said")} onClick={() => setOpen(!open)} />
      {open && (
        <div class="rc-said-body" dir="auto">
          <MarkdownHtml class="tx assistant md" html={markdown(b.said.text, undefined, true)} />
          {b.said.full ? <ShowAll seq={b.said.seq} n={b.said.full} /> : null}
        </div>
      )}
    </div>
  );
}

function BlockView({ task, b, live, took, times, last }: { task: Task; b: Block; live?: boolean; took?: string; times?: number; last?: boolean }) {
  switch (b.k) {
    case "voice":
      return <Voice task={task} b={b} took={took} times={times} last={last} />;
    case "saved":
      return <Saved task={task} b={b} />;
    case "steps":
      return <Stretch task={task} b={b} live={!!live && !!b.live} />;
    case "plan":
      return <PlanCard b={b} />;
    case "list":
      return <ListSays task={task} s={b.said} at={seqClock(task, b.seq)} />;
    case "report": {
      // D677: a result once, as a card with its objects; the same result again, folded.
      const extra = (
        <>
          {/* D680: the turn's last words, directly before this report, open on the card. */}
          <SaidWords b={b} />
          {b.media?.length ? <MediaBlock media={b.media} side="task" ctx={{ kind: "task", taskId: task.id }} /> : null}
          <DocLine left={b.docLeft} at={`report:${task.id}`} />
        </>
      );
      const Card = againReport(task, b.seq) ? AgainReport : ResultCard;
      return (
        <Card task={task} b={b} at={seqClock(task, b.seq)}>
          {extra}
        </Card>
      );
    }
    case "note": {
      // D268: a compaction or an interruption is a hairline with its word; a retry is said only by
      // the working line, while it is the latest thing.
      if (b.say === "retry") return null;
      if (b.say === "compacted" || b.say === "interrupted")
        return (
          <div class="tx-divider" role="separator">
            {/* D288: with its size before and after when known (上下文从 152k 压缩到了 31k). */}
            <span>{b.say === "compacted" && b.from && b.to ? t("note.compacted.size", tokensShort(b.from), tokensShort(b.to)) : b.say === "compacted" && b.from ? t("note.compacted.from", tokensShort(b.from)) : t(`note.${b.say}`)}</span>
          </div>
        );
      // D299: a session from outside Ducter: its earlier turns follow (在 Claude Code 里开始的，11月12日).
      if (b.say === "terminal")
        return (
          <div class="tx-divider" role="separator">
            <span>{t(b.bad ? "term.note.unread" : b.from === -1 ? "term.note.cut" : b.from ? "term.note.left" : "term.note", b.from)}</span>
          </div>
        );
      if (b.say === "earlier")
        return (
          <div class="tx-divider earlier" role="separator">
            <span>{earlierLine(b)}</span>
          </div>
        );
      // D297: the agent's limit ran out: a calm hairline, never an error; when it resets apart (D291).
      if (b.say === "limit")
        return (
          <div class="tx-divider limit" role="separator">
            <span>{t("note.limit", b.name ?? "")}</span>
            {b.at && <span class="when">{t("limit.state", soonClock(b.at))}</span>}
          </div>
        );
      // D282: who does it changed inside the task: one hairline, its time apart (D291).
      if (b.say === "switched" || b.say === "retuned" || b.say === "moved" || b.say === "account" || b.say === "account_other")
        return (
          <div class="tx-divider wake" role="separator">
            <span>{switchLine(b)}</span>
            {seqClock(task, b.seq) && <span class="when">{seqClock(task, b.seq)}</span>}
          </div>
        );
      // D698 (#289): OAR refused a session that would have run another model than the one
      // asked for (codex's readback). Never a silent substitute: one clear line, both names.
      if (b.say === "model_refused") {
        const who = harnessName(harnessOf(task)) || t("note.computer");
        const asked = b.name ? modelName(b.name) : "";
        const line = b.reported ? t("note.model_refused", who, asked, modelName(b.reported)) : t("note.model_refused.bare", who, asked);
        return (
          <div class="step note bad">
            {GLYPHS.error!()}
            <span class="bad-tag">{t("step.label.error")}</span>
            <span class="sum" title={b.text}>
              {line}
            </span>
          </div>
        );
      }
      // D207: the runner's lines in the user's words; the line as logged only on hover, for an error.
      // D472: an attempt that couldn't start says its real reason (its cant), as the page does.
      // D471 round 2: the same failure again is one line with how many tries.
      // #363: words that didn't get through say why inline (消息没送到：windows-book 上还没装 pi), never only on hover.
      const line =
        b.say === "error_delivery" && b.cant
          ? t("note.error_delivery.why", cantClause(b.cant))
          : (b.tries ?? 1) > 1
            ? b.cant
              ? t("note.tries", b.tries, cantClause(b.cant))
              : t("note.tries.bare", b.tries)
            : b.cant
              ? cantLine(b.cant)
              : b.refusal && refusalLine(b.refusal)
                ? t("note.compact_failed.why", refusalLine(b.refusal))
                : t(`note.${b.say}`, noteName(b));
      return (
        <div class={`step note${b.bad ? " bad" : ""}`}>
          {b.bad ? GLYPHS.error!() : GLYPHS.other!()}
          {b.bad && <span class="bad-tag">{t("step.label.error")}</span>}
          <span class="sum" title={b.bad ? b.text : line}>
            {line}
          </span>
        </div>
      );
    }
  }
  return null;
}

/** D325: how the person's words went in (the runner's `delivered`), from the held events. */
function deliveredOf(task: Task, seq: number): string | undefined {
  const evs = task.events;
  let lo = 0, hi = evs.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (evs[m]!.seq < seq) lo = m + 1;
    else hi = m;
  }
  const e = evs[lo];
  return e?.seq === seq ? ((e.body as { raw?: { delivered?: string } }).raw?.delivered ?? undefined) : undefined;
}

/** D325: a receipt for the person's steer, only while it says something: sent while it works and not
 *  read yet, 它做到下一步就会看到; the newest one its next step took in, 它看到了 (with a check). */
export function steerReceipt(task: Task, seq: number): "wait" | "read" | undefined {
  if (task.reads?.has(seq)) return seq === Math.max(...task.reads) ? "read" : undefined;
  return deliveredOf(task, seq) === "steer" && working(task) ? "wait" : undefined;
}

/** Your words to the task, with how they went in (D207, D268, D325). */
function YouWords({ text }: { text: string }) {
  const s = splitRefs(text);
  return <WordsWithRefs text={s.text} refs={s.refs} />;
}

function YouBubble({ task, b }: { task: Task; b: Extract<Block, { k: "you" }> }) {
  const r = steerReceipt(task, b.seq);
  if (b.agreed) return <AgreedSays mark={b.agreed} text={b.text} />;
  return (
    <>
      {b.about && <small class="you-about">{t("piece.to", b.about)}</small>}
      <div class="tx you" dir="auto">
        {b.media?.length ? <MediaBlock media={b.media} side="task" ctx={{ kind: "task", taskId: task.id }} /> : null}
        {/* D534: the person's words with their @ chips; what Ducter put after them for the agent is never shown. */}
        <YouWords text={b.text} />
        <SentLines task={task} lines={b.quoted} />
      </div>
      {r && (
        <div class={`rcpt ${r}`} role="status">
          {r === "read" ? (
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
            </svg>
          ) : (
            <span class="dot" aria-hidden="true" />
          )}
          <span>{t(r === "read" ? "delivery.steer.read" : "delivery.steer.wait")}</span>
        </div>
      )}
    </>
  );
}

// Each event's time by seq, for how long a turn worked (made again when the task's events change).
const tsCache = new WeakMap<Task, { n: number; map: Map<number, string> }>();
function tsOf(task: Task, seq: number): number {
  let c = tsCache.get(task);
  if (!c || c.n !== task.version) tsCache.set(task, (c = { n: task.version, map: new Map(task.events.map((e) => [e.seq, e.ts])) }));
  const ts = c.map.get(seq);
  if (ts) return Date.parse(ts);
  // D320: a turn not held: its time from the session index (when it began, or its last event).
  const ix = task.index;
  if (!ix) return NaN;
  const it = ix.turns[lowerBound(ix.turns, seq + 1) - 1];
  return Date.parse(it?.seq === seq ? it.at : it?.end === seq ? it.endAt : "");
}

/** D279: how many times a task's own wait came true (each wake in its transcript), and when the
 *  latest did: the rounds of a loop, for the watch card's tally. D320: the whole session's, from
 *  its index when it has one. */
export function wakesOf(task: Task): { n: number; lastAt: number } {
  if (task.index) return { n: task.index.wakes, lastAt: Date.parse(task.index.lastWakeAt ?? "") };
  let n = 0, last = NaN;
  for (const b of taskBlocks(task)) if (b.k === "wake") (n++, (last = tsOf(task, b.seq)));
  return { n, lastAt: last };
}

/** A turn's body (D268): a finished turn folds its steps and interim words under "Worked for 3m
 *  12s", keeping its last words in view; the live turn never folds. */
/** D530: a turn's work in words: "12 步，3 条消息" / "12 steps, 3 messages". */
export function workWords(w: Work): string {
  if (!w.steps) return t("work.thought");
  const s = w.steps === 1 ? t("work.steps.one") : t("work.steps", w.steps);
  return s + (w.messages === 1 ? t("work.msgs.one") : w.messages > 1 ? t("work.msgs", w.messages) : "");
}

/** D677: a turn's work as counts after its steps, each its own element: the files it edited, the
 *  commands it ran, how long it worked. */
export function workFacts(blocks: Block[], took: string): string[] {
  const files = new Set<string>();
  let cmds = 0;
  for (const b of blocks) {
    if (b.k !== "steps") continue;
    for (const l of b.lines)
      for (const r of l.k === "row" ? [l.row] : l.rows) {
        if (r.step?.kind === "edited") files.add(r.path || r.step.target || String(r.seq));
        if (r.step?.kind === "ran") cmds += r.n;
      }
  }
  const out: string[] = [];
  if (files.size) out.push(files.size === 1 ? t("work.edits.one") : t("work.edits", files.size));
  if (cmds) out.push(cmds === 1 ? t("work.cmds.one") : t("work.cmds", cmds));
  if (took && took !== dur(0)) out.push(took);
  return out;
}

/** The live turns folded by the person (task:turn), which the live line reads (D530). */
const liveShut = new Set<string>();

/** A turn's answer (D530): its work (everything before its last words; all of it while it works)
 *  under one quiet head, folded once the turn is done and open while it works; its last words after. */
// ---------- D544: rounds that changed nothing, folded ----------

type QuietMember = { id: string; first: boolean; n: number; from: string; to: string };
const quietCache = new WeakMap<Task, { n: number; m: Map<number, QuietMember> }>();
/** Each folded round's key (its wake's seq, or its report's) to its run (protocol quietRuns). */
export function quietOf(task: Task): Map<number, QuietMember> {
  const c = quietCache.get(task);
  if (c && c.n === task.events.length) return c.m;
  const m = new Map<number, QuietMember>();
  for (const r of quietRuns(task.events)) {
    const id = `${task.id}:${r.keys[0]}`;
    r.keys.forEach((k, i) => m.set(k, { id, first: i === 0, n: r.keys.length, from: r.from, to: r.to }));
  }
  quietCache.set(task, { n: task.events.length, m });
  return m;
}
/** The runs opened by a tap, this session; `quietTick` redraws the turns they touch. */
const quietOpen = new Set<string>();
let quietTick = 0;

function QuietFold({ q }: { q: QuietMember }) {
  const open = quietOpen.has(q.id);
  return (
    <div class="quiet-fold">
      <WorkHead
        words={t("loop.quiet", q.n, clock(q.from), clock(q.to))}
        failed={0}
        open={open}
        onClick={() => (open ? quietOpen.delete(q.id) : quietOpen.add(q.id), quietTick++, A.changed())}
      />
    </div>
  );
}

/** A turn's blocks with its quiet rounds (no wake of their own: one turn holding many) folded: each
 *  round's blocks up to its report go, the run's first leaves the fold row in their place. */
type Drawn = Block | { k: "qfold"; seq: number; q: QuietMember };
function foldQuietBody(task: Task, body: Block[]): Drawn[] {
  const q = quietOf(task);
  if (!q.size) return body;
  const out: Drawn[] = [];
  let unit: Block[] = [];
  for (const b of body) {
    unit.push(b);
    if (b.k !== "report") continue;
    const m = q.get(b.seq);
    if (!m) out.push(...unit);
    else {
      if (m.first) out.push({ k: "qfold", seq: b.seq, q: m });
      if (quietOpen.has(m.id)) out.push(...unit);
    }
    unit = [];
  }
  out.push(...unit);
  return out;
}

/** D680 (D677, lead review): a result said once.
 *  (a) The agent's message whose words a later report says again is drawn only as the card: the
 *      same text once spaces are one (an identity, never a likeness). Its words need no tap.
 *  (b) The turn's LAST message, when a report follows directly (no step, no other message between
 *      them), is drawn only as that card too, its words one tap away on the card: the structure
 *      says the same result, so a few changed words in the summary no longer show it twice. */
export function saidOnce(body: Block[]): Block[] {
  const norm = (x: string) => x.replace(/\s+/g, " ").trim();
  let lastVoice = -1;
  for (let i = body.length - 1; i >= 0; i--)
    if (body[i]!.k === "voice") {
      lastVoice = i;
      break;
    }
  // The structural case only when the words are not an identity anywhere after it (that keeps (a)),
  // and never for a provider's raw error: that is a failure, not the agent's own words.
  const last = lastVoice >= 0 ? (body[lastVoice] as Extract<Block, { k: "voice" }>) : undefined;
  let merge = -1;
  if (last && body[lastVoice + 1]?.k === "report" && !providerError(last.text)) {
    const words = norm(last.text);
    const sameLater = body.slice(lastVoice + 1).some((b) => b.k === "report" && norm(b.text) === words);
    if (!sameLater) merge = lastVoice;
  }
  const out: Block[] = [];
  body.forEach((b, i) => {
    if (b.k === "voice") {
      if (i === merge) return;
      const n = norm(b.text);
      const sameLater = body.slice(i + 1).some((r) => r.k === "report" && norm(r.text) === n);
      if (sameLater) return;
    }
    if (merge >= 0 && i === merge + 1 && b.k === "report") {
      out.push({ ...b, said: { seq: last!.seq, text: last!.text, ...(last!.full ? { full: last!.full } : {}) } });
      return;
    }
    out.push(b);
  });
  return out;
}

function TurnBody({ task, turn, live }: { task: Task; turn: Turn; live: boolean }) {
  const [done, setDone] = useState(false);
  // The live turn's fold is shared with the live line (D530: it shows only while folded).
  const key = `${task.id}:${turn.seq}`;
  const toggled = live ? liveShut.has(key) : done;
  const [, bump] = useState(0);
  const setToggled = (v: boolean) => (live ? (v ? liveShut.add(key) : liveShut.delete(key), bump((n) => n + 1), A.changed()) : setDone(v));
  // D544: the rounds that changed nothing, folded (a fold row stands in a block's place).
  const body = saidOnce(foldQuietBody(task, turn.body) as Block[]);
  // D680: the answer is the agent's last words, or the report they now draw as.
  let lastAnswer = -1;
  for (let i = body.length - 1; i >= 0; i--) {
    const b = body[i]!;
    if (b.k === "voice" || (b.k === "report" && b.said)) {
      lastAnswer = i;
      break;
    }
  }
  const head = live ? body : lastAnswer >= 0 ? body.slice(0, lastAnswer) : body;
  const foldable = head.some((b) => b.k === "steps");
  const from = body.length ? tsOf(task, turn.prompt?.seq ?? body[0]!.seq) : NaN;
  const to = body.length ? tsOf(task, lastSeq(body.at(-1)!)) : NaN;
  const took = dur(Number.isFinite(from) && Number.isFinite(to) ? Math.max(0, to - from) : 0);
  const worked = !live && Number.isFinite(from) && Number.isFinite(to) && to > from ? t("turn.worked", took) : "";
  const answer = !live && lastAnswer >= 0 ? body[lastAnswer]!.seq : undefined;
  const draw = (bs: Block[]) =>
    foldErrors(bs).map(({ b, times }) => ((b as Drawn).k === "qfold" ? <QuietFold key={`q${b.seq}`} q={(b as unknown as Extract<Drawn, { k: "qfold" }>).q} /> : <BlockView key={`${b.k}${b.seq}`} task={task} b={b} live={live} took={worked} times={times} last={b.seq === answer} />));
  if (!foldable) return <>{draw(body)}</>;
  // Done: folded until opened. While it works: open until folded.
  const open = live ? !toggled : toggled;
  // D585: a turn the person opened with their own words is a conversation with them: the fold holds
  // its steps only; what the agent said to them (its words, a report) stays out, in order.
  const asked = turn.prompt?.k === "you";
  const w = asked ? { ...workOf(head), messages: 0 } : workOf(head);
  return (
    <>
      <WorkHead words={workWords(w)} facts={workFacts(head, live ? "" : took)} failed={w.failed} live={live} open={open} onClick={() => setToggled(!toggled)} />
      {open ? <div class="worked-body">{draw(head)}</div> : draw(head.filter((b) => b.k === "list" || (asked && saidOut(b))))}
      {draw(body.slice(head.length))}
    </>
  );
}

/** A turn: what someone said to the agent, then its answer in order. Drawn again only when its
 *  own blocks changed (its key carries its last seq), or the language did. */
class TurnView extends Component<{ task: Task; turn: Turn; queued: boolean; live: boolean; version: string; seq?: number }> {
  shouldComponentUpdate(next: { version: string; queued: boolean; live: boolean }) {
    return next.version !== this.props.version || next.queued !== this.props.queued || next.live !== this.props.live;
  }
  render() {
    const { task, turn, live } = this.props;
    const p = turn.prompt;
    // D544: a round that changed nothing, opened by its own wake: folded into its run's one row.
    const waits = !!p && relayWaits(task, p.seq);
    const q = p?.k === "wake" && !live && !waits ? quietOf(task).get(p.seq) : undefined;
    if (q && !quietOpen.has(q.id))
      return (
        <section class="turn quiet" data-seq={this.props.seq ?? turn.seq}>
          {q.first && <QuietFold q={q} />}
        </section>
      );
    // D677: a turn Ducter opened that only said the result again: its run's one line.
    const ag = !q && p && !live ? againTurn(task, p.seq) : undefined;
    if (ag && !againOpen.has(ag.id))
      return (
        <section class="turn quiet" data-seq={this.props.seq ?? turn.seq}>
          {ag.first && (ag.waits ? <WaitsLine task={task} id={ag.id} n={ag.n} at={clockOf(ag.at)} /> : <AgainLine id={ag.id} n={ag.n} at={clockOf(ag.at)} />)}
        </section>
      );
    return (
      <section class="turn" data-seq={this.props.seq ?? turn.seq}>
        {q?.first && <QuietFold q={q} />}
        {ag?.first && (ag.waits ? <WaitsLine task={task} id={ag.id} n={ag.n} at={clockOf(ag.at)} /> : <AgainLine id={ag.id} n={ag.n} at={clockOf(ag.at)} />)}
        {/* D677: what Ducter told it, one line in the person's words; what it read opens under it. */}
        {(p?.k === "wake" || p?.k === "told") && <RelayLine line={waits ? t("relay.waits", A.nameOf(task.card?.persona)) : promptLine(p, A.nameOf(task.card?.persona))} at={seqClock(task, p.seq)} raw={p.text || undefined} persona={task.card?.persona} figure={p.k === "told"} />}
        {/* D1154: a brief that is only the title says nothing the head or the tab over it hasn't. */}
        {p?.k === "brief" && (!sameWords(p.text, title(task)) || !!p.note || !!p.media?.length) && <PromptCard task={task} b={p} label={p.by === "you" ? t("task.asked.you") : p.by === "agent" ? t("agent.asked", harnessName(harnessOf(task))) : t("task.asked", A.nameOf(task.card?.persona))} />}
        {p?.k === "brief" && <PlacedLine task={task} />}
        {p?.k === "brief" && <RecalledLine task={task} />}
        {p?.k === "partner" && <PartnerRelay task={task} b={p} at={seqClock(task, p.seq)} />}
        {p?.k === "you" && <YouBubble task={task} b={p} />}
        {p?.k === "go" && (
          <div class="tx go-chip" title={p.text}>
            <span>{goWords(p)}</span>
            <time>{atOf(task, p.seq)}</time>
          </div>
        )}
        <TurnBody task={task} turn={turn} live={live} />
      </section>
    );
  }
}

const turnLast = (tu: Turn) => (tu.body.at(-1) ?? tu.prompt)?.seq ?? tu.seq;
const lastLive = (tu: Turn) => tu.body.at(-1)?.k === "steps" && !!(tu.body.at(-1) as { live?: boolean }).live;

/** The opened task's conversation with the agent (D210): its turns, then what you sent that the
 *  Log has yet to carry, then while it works the working line (D268). */
export function WhatItDid({ task, blocks, scroll }: { task: Task; blocks: Block[]; scroll?: RefObject<TaskScrollBridge> }) {
  if (!task.historyLoaded && !task.events.length) return <div class="small">{t("task.loading")}</div>;
  // D271: the last turn is live only while a turn is under way.
  const own = blocks === taskBlocks(task);
  const turns = own ? taskTurns(task) : turnsOf(blocks);
  const moving = taskInTurn(task);
  // D617: the brief's turn redraws when memory's record lands (a live task whose history
  // already drew the brief before the runner logged it).
  const recalled = task.recalled?.map((n) => n.id ?? n.title).join("|") ?? "";
  const view = (tu: Turn, last: boolean, seq?: number) => (
    <TurnView key={seq ?? tu.seq} seq={seq} task={task} turn={tu} queued={last && !tu.body.length} live={last && moving} version={`${A.L.lang}:${task.card?.placing ? "placing" : (task.card?.placeBy ?? task.card?.placeGone ?? "")}:${manyComputers()}:${task.card?.attention === "done"}:${task.card?.project ?? ""}:${turnLast(tu)}:${tu.body.length}:${lastLive(tu)}:${task.sends.length}:${task.reads?.size ?? 0}:${working(task)}:${quietTick}:${againTick}:${tu.prompt ? `${againTurn(task, tu.prompt.seq)?.n ?? 0}${relayWaits(task, tu.prompt.seq) ? "w" : ""}` : 0}:${recalled}`} />
  );
  const items: JSX.Element[] = own ? [] : turns.map((tu, i, shown) => view(tu, i === shown.length - 1));
  // D207: a receipt only when it says something: sending, it waits its turn, or it failed.
  for (const sd of task.sends.filter((s) => !s.seq)) {
    const queued = sd.delivered === "queued";
    const receipt = sd.failed ? t("delivery.failed", refusalLine(sd.why, sd.failed)) : sd.delivered ? "" : t("delivery.sending");
    items.push(
      <div key={`s${sd.at}`} class={`tx you${queued ? " queued" : sd.failed ? " failed" : !sd.delivered ? " waits" : ""}`} dir="auto">
        {sd.pics?.length ? <MediaBlock pics={sd.pics} side="task" ctx={{ kind: "task", taskId: task.id }} /> : null}
        {queued && <small class="qtag">{t("delivery.queued.tag")}</small>}
        {sd.text}
        <SentLines task={task} lines={sd.quotes} />
        {(receipt || (sd.failed && sd.retry)) && (
          <small>
            {receipt}
            {sd.failed && sd.retry && (
              <button type="button" class="btn text sm" onClick={sd.retry}>
                {t("media.retry")}
              </button>
            )}
            {sd.why && <Ways taskId={task.id} r={sd.why} />}
          </small>
        )}
      </div>,
    );
  }
  if (!own)
    return (
      <div class="turns">
        {items}
        <EndLine task={task} blocks={blocks} turns={turns} />
      </div>
    );
  return (
    <div class="turns virtual">
      <VTurns task={task} slots={taskSlots(task)} view={view} scroll={scroll} />
      {items}
      <EndLine task={task} blocks={blocks} turns={turns} />
    </div>
  );
}

// ---------- D320: the turns as a virtual list ----------

/** Each task's turns' drawn heights (px), by the turn's first seq: measured once drawn. */
const heightCache = new WeakMap<Task, Map<number, number>>();
const heightsOf = (task: Task) => {
  let m = heightCache.get(task);
  if (!m) heightCache.set(task, (m = new Map()));
  return m;
};

/** The rows the page lays out, one per turn of the session (a turn is built only when drawn). */
const rowsOf = (slots: Slot[]) => slots.map((s, i) => ({ s, i }));

/** The open virtual lists, by task: a locator click far away goes through them (D320). */
const vlists = new Map<string, { goTo(seq: number, near?: boolean): boolean }>();

/**
 * D320: the turns on screen and about a screen either side are in the page; the rest are two
 * spacers of their heights (measured once drawn, else the index's guess). The reader's place is
 * kept by the first turn on screen: when turns above it are measured or a page lands, the page
 * moves by what they changed, so nothing under the reader jumps. It tells the app which turns
 * are on screen and which way the reader moves, and the window follows (A.view).
 */
function VTurns({ task, slots, view, scroll }: { task: Task; slots: Slot[]; view: (tu: Turn, last: boolean, seq?: number) => JSX.Element; scroll?: RefObject<TaskScrollBridge> }) {
  const box = useRef<HTMLDivElement>(null);
  const [, tick] = useState(0);
  const bridge = scroll?.current;
  const st = useRef({ atEnd: bridge ? bridge.following : false, y: NaN, h: 900, top: 0, dir: 0 as -1 | 0 | 1, gap: 28, anchor: undefined as { seq: number; top: number } | undefined, key: "", flash: 0 });
  const rows = rowsOf(slots);
  const hs = heightsOf(task);
  const tops = topsOf(rows.map(({ s }) => hs.get(s.it.seq) ?? s.it.h * 16), st.current.gap);
  let initialY = tops[rows.length]!;
  if (bridge && !bridge.following) {
    if (bridge.initialSeq != null) {
      const k = rows.findIndex(({ s }) => s.it.seq === bridge.initialSeq);
      if (k >= 0) initialY = tops[k]!;
    } else {
      initialY = 0;
    }
  }
  const y = Number.isNaN(st.current.y) ? initialY : st.current.y;
  const r = rangeOf(tops, y, st.current.h, st.current.h);
  const scroller = () => box.current?.closest(".scroll") as HTMLElement | null;
  const boxTop = (el: HTMLElement, sc: HTMLElement) => el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
  const turnTop = (seq: number): number | undefined => {
    const el = box.current, sc = scroller();
    if (!el || !sc) return undefined;
    const curRows = rowsOf(taskSlots(task));
    const k = curRows.findIndex(({ s }) => s.it.seq === seq);
    if (k < 0) return undefined;
    const tp = topsOf(curRows.map(({ s }) => hs.get(s.it.seq) ?? s.it.h * 16), st.current.gap);
    return boxTop(el, sc) + tp[k]!;
  };
  const jumpToTop = (target: number) => {
    const sc = scroller();
    if (!sc) return;
    st.current.anchor = undefined;
    st.current.atEnd = false;
    sc.scrollTop = Math.max(0, Math.min(Math.max(0, sc.scrollHeight - sc.clientHeight), Math.round(target)));
    scroll?.current?.syncTop(sc.scrollTop);
    look();
  };
  const jumpToTurn = (seq: number, offset = 0): boolean => {
    const el = box.current, sc = scroller();
    if (!el || !sc) return false;
    const curRows = rowsOf(taskSlots(task));
    const k = curRows.findIndex(({ s }) => s.it.seq === seq);
    if (k < 0) return false;
    const tp = topsOf(curRows.map(({ s }) => hs.get(s.it.seq) ?? s.it.h * 16), st.current.gap);
    st.current.anchor = undefined;
    st.current.atEnd = false;
    const maxScroll = Math.max(0, sc.scrollHeight - sc.clientHeight);
    sc.scrollTop = Math.max(0, Math.min(maxScroll, Math.round(boxTop(el, sc) + tp[k]! + offset)));
    scroll?.current?.syncTop(sc.scrollTop);
    look();
    return true;
  };
  const look = () => {
    const el = box.current, sc = scroller();
    if (!el || !sc) return;
    const top = boxTop(el, sc);
    const ny = sc.scrollTop - top;
    const s = st.current;
    if (!Number.isNaN(s.y) && ny !== s.y) s.dir = ny < s.y ? -1 : 1;
    const b = scroll?.current;
    (s.y = ny), (s.h = sc.clientHeight), (s.top = top), (s.atEnd = b ? b.following : sc.scrollHeight - sc.scrollTop - sc.clientHeight < 48);
    // The first turn on screen, and where it is: the place to keep.
    // Where it sits in the content (not on screen), so a scroll is never undone as a shift.
    s.anchor = undefined;
    const vr = sc.getBoundingClientRect();
    const vrBottom = vr.bottom > vr.top ? vr.bottom : vr.top + sc.clientHeight;
    for (const n of el.querySelectorAll<HTMLElement>(":scope > .turn[data-seq]")) {
      const b = n.getBoundingClientRect();
      if (b.bottom > vr.top && b.top < vrBottom) {
        // D1132: one that is drawn, when any is: a blank one still changes its own height, and
        // keeping its top pushed everything read below it down the page.
        const blank = n.classList.contains("ph");
        if (!s.anchor || !blank) s.anchor = { seq: Number(n.dataset.seq), top: b.top - vr.top + sc.scrollTop };
        if (!blank) break;
      }
    }
    const rows = rowsOf(taskSlots(task));
    const tp = topsOf(rows.map(({ s }) => hs.get(s.it.seq) ?? s.it.h * 16), s.gap);
    const nr = rangeOf(tp, ny, s.h, s.h);
    const key = `${nr.from}:${nr.to}`;
    if (rows.length) A.view(task.id, { first: rows[Math.min(nr.first, rows.length - 1)]!.i, last: rows[Math.max(0, Math.min(nr.last, rows.length - 1))]!.i, dir: s.dir });
    if (key !== s.key) (s.key = key), tick((x) => x + 1);
  };
  useLayoutEffect(() => {
    const b = scroll?.current;
    if (b) {
      b.turnTop = turnTop;
      b.jumpToTurn = jumpToTurn;
      b.jumpToTop = jumpToTop;
    }
    const el = box.current, sc = scroller();
    if (!el || !sc) return;
    const s = st.current;
    s.gap = parseFloat(getComputedStyle(el).rowGap) || 28;
    // Measure the turns drawn; keep the reader's place unless they are at the end (it follows).
    let changed = false;
    for (const n of el.querySelectorAll<HTMLElement>(":scope > .turn[data-seq]:not(.ph)")) {
      const seq = Number(n.dataset.seq), h = n.offsetHeight;
      if (hs.get(seq) !== h) hs.set(seq, h), (changed = true);
    }
    // A reader at the end (as it last looked) stays at the end as rows above change.
    const followEnd = b ? b.following : s.atEnd;
    const a = s.anchor;
    if (followEnd) {
      if (!handOn(sc)) sc.scrollTop = sc.scrollHeight;
      b?.syncTop(sc.scrollTop);
      s.atEnd = true;
      s.anchor = undefined;
    } else if (a) {
      const n = el.querySelector<HTMLElement>(`:scope > .turn[data-seq="${a.seq}"]`);
      const d = n ? n.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - a.top : 0;
      if (Math.abs(d) > 0.5) shiftUnder(sc, el, d) && (a.top += d), b?.syncTop(sc.scrollTop);
    }
    if (changed) tick((x) => x + 1);
    else look();
  });
  useEffect(() => {
    const b = scroll?.current;
    if (b) {
      b.turnTop = turnTop;
      b.jumpToTurn = jumpToTurn;
      b.jumpToTop = jumpToTop;
    }
    const sc = scroller();
    if (!sc) return;
    let frame = 0;
    const on = () => void (frame ||= requestAnimationFrame(() => ((frame = 0), look())));
    sc.addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    vlists.set(task.id, {
      goTo(seq, near) {
        const rows = rowsOf(taskSlots(task));
        // near: said into a turn under way, or before the first: the turn it stands in.
        const k = near ? Math.max(0, rows.filter(({ s }) => s.it.seq <= seq).length - 1) : rows.findIndex(({ s }) => s.it.seq === seq);
        if (!rows[k]) return false;
        const tp = topsOf(rows.map(({ s }) => hs.get(s.it.seq) ?? s.it.h * 16), st.current.gap);
        // Far: there at once, its placeholder (or the turn) at the top; the window follows.
        scroll?.current?.detach();
        st.current.anchor = undefined;
        st.current.atEnd = false;
        sc.scrollTop = st.current.top + tp[k]! - landOffset(sc);
        scroll?.current?.syncTop(sc.scrollTop);
        st.current.flash = rows[k]!.s.it.seq;
        look();
        return true;
      },
    });
    return () => {
      const cur = scroll?.current;
      if (cur) {
        delete cur.turnTop;
        delete cur.jumpToTurn;
        delete cur.jumpToTop;
      }
      sc.removeEventListener("scroll", on);
      removeEventListener("resize", on);
      cancelAnimationFrame(frame);
      vlists.delete(task.id);
    };
  }, [task.id]);
  // A turn the locator jumped to wears its tint once it is drawn (D284).
  useEffect(() => {
    const seq = st.current.flash;
    if (!seq) return;
    const n = box.current?.querySelector<HTMLElement>(`:scope > .turn[data-seq="${seq}"]:not(.ph)`);
    if (!n) return;
    st.current.flash = 0;
    n.classList.remove("flash");
    void n.offsetWidth;
    n.classList.add("flash");
    setTimeout(() => n.classList.remove("flash"), 1700);
  });
  const g = st.current.gap;
  const lastBuilt = rows.length - 1;
  return (
    <div class="vturns" ref={box}>
      {r.from > 0 && <div class="vt-pad" style={{ height: `${Math.max(0, tops[r.from]! - g)}px` }} aria-hidden="true" />}
      {rows.slice(r.from, r.to).map(({ s }, k) =>
        s.turn ? view(s.turn, r.from + k === lastBuilt, s.it.seq) : <section key={s.it.seq} class="turn ph" data-seq={s.it.seq} style={{ height: `${s.held ? 0 : s.it.h * 16}px` }} aria-hidden="true" />,
      )}
      {r.to < rows.length && <div class="vt-pad" style={{ height: `${Math.max(0, tops[rows.length]! - tops[r.to]! - g)}px` }} aria-hidden="true" />}
    </div>
  );
}

/** D320: a locator click: the virtual list goes to the turn (false: no such list or turn). */
export const goToTurn = (taskId: string, seq: number, near?: boolean) => vlists.get(taskId)?.goTo(seq, near) ?? false;

/** The transcript's last line (D271), from state, never a guess: a turn under way says what it
 *  does; a task resting on its wait says what it waits for and when it looks again, how it checks
 *  a click away; anything else, nothing (the head says the state). */
function EndLine({ task, blocks, turns }: { task: Task; blocks: Block[]; turns: Turn[] }) {
  if (taskInTurn(task)) return <WorkingLine task={task} blocks={blocks} turns={turns} />;
  const w = A.S.waiterFor(task.id);
  // D1154: the block under the head says the wait; the end of the words doesn't say it again.
  if (w && !waitStands(task) && attention(task) !== "needs_you" && !finished(task)) return <WaitLine task={task} w={w} />;
  return null;
}

/** The end line of a task resting on its wait: what it waits for and when it looks next. */
function WaitLine({ task, w }: { task: Task; w: WaiterView }) {
  const [open, setOpen] = useState(false);
  const watches = !!(w.check || w.event);
  const next = watches ? w.nextLookAt : w.at;
  // D291: what it waits for, and apart, in muted tabular figures, when it comes back.
  // D297: a wait on the agent's limit: whose, and the reset (or the next try).
  const lim = w.limit ? limitAt(w) : undefined;
  const words = w.limit ? t("limit.line", harnessName(w.limit.harness)) : next ? waitSaid(w) : t("end.wait.bare", w.reason);
  const back = w.limit ? (lim ? t(w.limit.resetKnown ? "limit.state" : "end.wait", soonClock(lim)) : "") : next ? (soonClock(next) === clock(next) ? t("end.wait", clock(next)) : t("watch.back.day", soonClock(next))) : "";
  const inner = (
    <>
      {GLYPHS.waited!()}
      <span class="sum" title={words}>
        {words}
      </span>
      {back && <span class="when">{back}</span>}
      {watches && <span class="chev">{GLYPHS.chev!()}</span>}
    </>
  );
  return (
    <div class="sline wait-end" role="status">
      {watches ? (
        <button class={`step${open ? " open" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          {inner}
        </button>
      ) : (
        <div class="step">{inner}</div>
      )}
      {open && (
        <div class="wait-how">
          <WaitHow task={task} />
        </div>
      )}
    </div>
  );
}

/** The transcript's foot while a turn is under way (D530): a hairline, then one muted line in the
 *  step rows' rhythm: the shared spinner (the one thing on the page that moves while it works) and
 *  what it is doing now in plain words with the turn's clock, 「正在跑命令，41 秒」; 「还在做」 when its
 *  latest is words; a retry takes its words while it is the latest thing. Never the link's blue. */
function WorkingLine({ task, blocks, turns }: { task: Task; blocks: Block[]; turns: Turn[] }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(h);
  }, []);
  const last = blocks.at(-1);
  const [doing, seq] = footWords(blocks);
  const tu = turns.at(-1);
  const folded = !!tu && tu.body.some((b) => b.k === "steps") && liveShut.has(`${task.id}:${tu.seq}`);
  const retry = last?.k === "note" && last.say === "retry";
  // One indicator for the moment (D530): unfolded, the live step's row carries the spinner and its
  // clock, and there is no line; folded, the step and that step's time; with no step under way,
  // the turn's total, labeled.
  if (!retry && seq && !folded) return null;
  const since = (ms: number) => (Number.isFinite(ms) ? dur(Date.now() - ms) : "");
  const stepTime = seq ? since(tsOf(task, seq)) : "";
  const turnTime = tu ? since(tsOf(task, tu.seq)) : "";
  const words = retry ? t("note.retry", (last as { name?: string }).name ?? "") : seq ? (stepTime ? t("foot.live", doing, stepTime) : doing) : turnTime ? t("foot.live", doing, t("foot.turn", turnTime)) : doing;
  return (
    <div class={`work-foot${seq ? " folded" : ""}`} role="status" aria-label={words}>
      <span class="spin sm" aria-hidden="true" />
      <span class="state" aria-hidden="true">
        {words}
      </span>
    </div>
  );
}

/** What the agent is doing now, said plainly for the live line (D530): its latest step's kind in
 *  the present, never its command or a tool's name (the step's own row says those). The Mac's
 *  footWords. */
export function footWords(blocks: Block[]): [string, number] {
  const b = blocks.at(-1);
  if (b?.k !== "steps" || !b.live) return [t("foot.still"), 0];
  const l = b.lines.at(-1);
  if (!l) return [t("foot.still"), 0];
  if (l.k === "group" && !l.rows.length) return [footKind(l.tally[0]?.kind ?? ""), l.seq];
  const r = l.k === "group" ? l.rows.at(-1)! : l.row;
  if (!r.step) return [t("foot.thought"), r.seq];
  return [footKind(r.step.kind, r.step.act, r.step.via), r.seq];
}

function footKind(kind: string, act?: string, via?: string): string {
  if (kind === "other" && via) return t("foot.used", serviceName(via));
  if ((kind === "searched" && act === "web") || kind === "web") return t("foot.web");
  if (kind === "delegated") return t("foot.sub");
  return ["ran", "read", "edited", "searched", "browsed", "computer", "waited"].includes(kind) ? t(`foot.${kind}`) : t("foot.still");
}

/** When a turn's prompt came, as a clock ("21:59"), or "". */
const clockOf = (iso: string) => (Number.isFinite(Date.parse(iso)) ? clock(iso) : "");
function seqClock(task: Task, seq: number): string {
  const ms = tsOf(task, seq);
  return Number.isFinite(ms) ? clock(new Date(ms).toISOString()) : "";
}

/** A wake's or what Ducter told the agent, as a hairline's words (D271); its time is drawn apart (D291). */
function promptLine(p: Extract<Block, { k: "wake" } | { k: "told" }>, who: string): string {
  if (p.k === "wake" && p.limit) return t("wake.limit", p.text);
  if (p.k === "wake") return t(p.timer ? "wake.timer" : "wake.over");
  if (p.say === "lent") return t("told.lent", p.name ?? "");
  // D280: the loan of the person's phone ended (taken back, given back, lost), named by the phone.
  if (p.say === "taken_back" || p.say === "given_back" || p.say === "loan_lost") return t(`told.${p.say}`, shownDeviceName(p.name ?? ""));
  if (p.say === "returned") return p.name ? t("told.returned.name", p.name) : t("told.returned");
  if (p.say === "other") return t("told.other", who); // D546: the task's own partner
  // D967: the stand-in answered the task's question for the person, or they took it back.
  if (p.say === "standin" || p.say === "standin_default") return t(`told.${p.say}`, who, p.name ?? "");
  if (p.say === "standin_back") return t("told.standin_back", p.name ?? "");
  // D437: the name is the AI that looked (Claude Code, Codex).
  if (p.say === "looked") return t("told.looked", p.name ?? "");
  return t(`told.${p.say}`);
}

/** D284: a turn opened by what someone said (the brief, the person's own words, the partner's). */

/** D284: the person's Go on a card, said as they pressed it: 你点了「好，Done」. */
export function goWords(p: Extract<Block, { k: "go" }>): string {
  return t("turn.go", shortGo(p.label));
}

function atOf(task: Task, seq: number): string {
  const ms = tsOf(task, seq);
  return Number.isFinite(ms) ? clock(new Date(ms).toISOString()) : "";
}

/** D325: one row of the locator's list, said: its words, the brief's quiet label, its time apart (D291). */
export type LocRow = { k: Landmark["k"]; line: string; tag?: string; at: string; quiet: boolean };

/** D325: a landmark in words (the list draws only the rows near its view, so only those are said).
 *  D526: with its task, the task handed over says what the task is (its title, the partner's plain
 *  sentence), never the brief's words to the agent; its kind is said in the spoken label only. */
export function locatorRow(lm: Landmark, now = Date.now(), task?: Task): LocRow {
  const at = lm.endAt ? span(A.L, lm.at, lm.endAt, now) : stamp(A.L, lm.at, now);
  switch (lm.k) {
    case "brief":
      return { k: lm.k, line: (task && title(task)) || lm.text || "", tag: t("locator.brief"), at, quiet: false };
    case "you":
    case "partner":
      return { k: lm.k, line: lm.text ?? t("locator.media"), at, quiet: false };
    case "report":
      return { k: lm.k, line: lm.text ?? t("locator.report"), ...(lm.s === "ask" ? { tag: t("locator.ask") } : {}), at, quiet: false };
    case "quiet": {
      if (lm.n) return { k: lm.k, line: t(lm.wakes ? "locator.wakes" : "locator.quiet", lm.n), at, quiet: true };
      const p = lm.p!;
      const line = p.k === "wake" || p.k === "told" ? promptLine(p, A.nameOf(task?.card?.persona)) : p.k === "go" ? goWords(p) : "text" in p ? p.text.split("\n")[0]! : "";
      return { k: lm.k, line, at, quiet: true };
    }
  }
  return { k: lm.k, line: t(`locator.${lm.k}`), at, quiet: true };
}

/** D325: the session's landmarks, made once per index (a session of any length: from its index alone). */
const lmCache = new WeakMap<Slot[], Landmark[]>();
export const taskLandmarks = (task: Task): Landmark[] => {
  const slots = taskSlots(task);
  let l = lmCache.get(slots);
  if (!l) lmCache.set(slots, (l = landmarksOf(slots.map((s) => s.it))));
  return l;
};

/** D526: a landmark's mark, the same on the rail and in its card: its shape (dot: someone said it;
 *  sq: a task handed over; ring: a result; ask: an ask, waiting or answered; faint: anything quiet),
 *  its tone class (whose, or how it stood), and its rank where two meet on a crowded rail. */
export type LocMark = { shape: "dot" | "sq" | "ring" | "ask" | "faint"; tone: string; rank: number };
export function markOf(lm: Landmark, waiting: boolean): LocMark {
  switch (lm.k) {
    case "you":
      return { shape: "dot", tone: "t-you", rank: 5 };
    case "partner":
      return { shape: "dot", tone: "t-partner", rank: 4 };
    case "brief":
      return { shape: "sq", tone: lm.by === "you" ? "t-you" : "t-partner", rank: 5 };
    case "report":
      if (lm.s === "ask") return waiting ? { shape: "ask", tone: "t-wait", rank: 7 } : { shape: "ask", tone: "t-progress", rank: 3 };
      if (lm.s === "done") return { shape: "ring", tone: "t-done", rank: 3 };
      if (lm.s === "failed") return { shape: "ring", tone: "t-failed", rank: 6 };
      return { shape: "ring", tone: "t-progress", rank: 2 };
  }
  return { shape: "faint", tone: "t-faint", rank: 0 };
}

/** D526: the newest ask, while the task still waits on the person (else -1). */
export function lastAsk(lms: Landmark[], waiting: boolean): number {
  if (!waiting) return -1;
  for (let i = lms.length - 1; i >= 0; i--) if (lms[i]!.k === "report") return lms[i]!.s === "ask" ? i : -1;
  return -1;
}

/** D526: the rail's marks, one per landmark in order (`y` in px from the rail's top); where two would
 *  touch the one that matters more is drawn, so a rail of thousands never smears. */
export function railMarks(lms: Landmark[], h: number, ask: number, room = 7): (LocMark & { i: number; y: number })[] {
  const out: (LocMark & { i: number; y: number })[] = [];
  for (let i = 0; i < lms.length; i++) {
    const m = { ...markOf(lms[i]!, i === ask), i, y: railY(i, lms.length, h) };
    const last = out.at(-1);
    if (last && m.y - last.y < room) {
      if (m.rank > last.rank) out[out.length - 1] = m;
      continue;
    }
    out.push(m);
  }
  return out;
}

/** D526: the rail is the card's list drawn small: landmark `i` of `n` on a rail `h` tall. */
const RAIL_INSET = 6;
export const railY = (i: number, n: number, h: number) => (n <= 1 ? h / 2 : RAIL_INSET + ((h - 2 * RAIL_INSET) * i) / (n - 1));
export const railAt = (y: number, n: number, h: number) => (n <= 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((y - RAIL_INSET) / (h - 2 * RAIL_INSET)) * (n - 1)))));
export const LOC_MARK_GAP = 12;
/** D526: the marks a rail at rest shows (the person's words, a task handed over, a failure, an ask that waits). */
export const LOC_REST_RANK = 5;

/** D526: a mark, drawn. */
const Mark = ({ m, y }: { m: LocMark; y?: number }) => <i class={`m m-${m.shape} ${m.tone}${y !== undefined && m.rank < LOC_REST_RANK ? " lo" : ""}`} style={y === undefined ? undefined : { top: `${y}px` }} aria-hidden="true" />;

/** D325: the list's rows are one height, so it draws only those near its view. */
export const LOC_ROW = 28;
export const LOC_MAX = 420;

/** D325: the rows to draw for a list scrolled to `top` (its view `view` tall), with a few either side. */
export function locWindow(top: number, view: number, n: number, row = LOC_ROW, over = 6): [number, number] {
  const from = Math.max(0, Math.floor(top / row) - over);
  return [from, Math.min(n, Math.ceil((top + view) / row) + over)];
}

/** D325: where a key moves the list's choice (undefined: not the list's key). */
export function locKey(sel: number, n: number, key: string): number | undefined {
  if (!n) return undefined;
  const page = Math.floor(LOC_MAX / LOC_ROW) - 1;
  switch (key) {
    case "ArrowUp":
      return Math.max(0, sel - 1);
    case "ArrowDown":
      return Math.min(n - 1, sel + 1);
    case "PageUp":
      return Math.max(0, sel - page);
    case "PageDown":
      return Math.min(n - 1, sel + page);
    case "Home":
      return 0;
    case "End":
      return n - 1;
  }
  return undefined;
}

/** D325: the scroll that shows row `i`: centered (it was pointed at), or just into view (keys moved it). */
export function locScrollFor(i: number, top: number, view: number, n: number, center: boolean, row = LOC_ROW): number {
  const max = Math.max(0, n * row - view);
  if (center) return Math.max(0, Math.min(max, i * row + row / 2 - view / 2));
  if (i * row < top) return i * row;
  if ((i + 1) * row > top + view) return Math.min(max, (i + 1) * row - view);
  return top;
}

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/**
 * D284: the locator's jump, calm: an eased glide to the turn (280–640 ms by distance; from more
 * than three screens away it lands a screen short first, then glides), at once under reduced
 * motion; then the turn's soft clay tint fades (`.turn.flash`).
 */
/**
 * D348: how far below the scroller's top edge a jump lands a turn: under anything stuck to the top
 * inside it, then the page's own top room (at least 16, so the turn's 10-px tint is whole), never
 * the 8 it was, which put the turn's first line against the edge (research/124 F8).
 */
export function landOffset(scroller: HTMLElement): number {
  let cover = 0;
  const top = scroller.getBoundingClientRect().top;
  for (const el of Array.from(scroller.children) as HTMLElement[]) {
    const cs = getComputedStyle(el);
    if (cs.position !== "sticky" && cs.position !== "fixed") continue;
    const r = el.getBoundingClientRect();
    if (r.top <= top + 1) cover = Math.max(cover, r.bottom - top);
  }
  return Math.max(0, cover) + Math.max(16, parseFloat(getComputedStyle(scroller).paddingTop) || 0);
}

export function glideTo(scroller: HTMLElement, target: HTMLElement) {
  const off = landOffset(scroller);
  const aim = () => Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - off));
  const goal = aim();
  const flash = () => {
    target.classList.remove("flash");
    void target.offsetWidth; // the tint starts again on a second jump
    target.classList.add("flash");
    setTimeout(() => target.classList.remove("flash"), 1700);
  };
  if (reduced()) {
    scroller.scrollTop = goal;
    return flash();
  }
  const view = scroller.clientHeight;
  let from = scroller.scrollTop;
  if (Math.abs(goal - from) > 3 * view) from = scroller.scrollTop = goal - Math.sign(goal - from) * view;
  const span = goal - from;
  const ms = Math.min(640, Math.max(280, 200 + Math.abs(span) / 4));
  const t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / ms);
    scroller.scrollTop = from + span * easeInOut(k);
    if (k < 1) requestAnimationFrame(step);
    else {
      // Turns drawn on the way can change height (content-visibility): land where the turn is now.
      scroller.scrollTop = aim();
      flash();
    }
  };
  requestAnimationFrame(step);
}

/** The locator (D271, wide only): a thin rail at the transcript's right edge, one small bar per
 *  turn (a quiet one's shorter), a soft clay thumb behind those in view that glides as the page
 *  moves. D325: hovered or clicked, a clay card rises out of the rail listing the session's
 *  landmarks (what was said, reports, compactions, switches, quiet runs folded), centered on the
 *  one nearest the pointer, those in view marked; the arrow keys (and the wheel) move through it,
 *  a click or Return goes there (D284's glide near, D320's jump far), Esc closes; leaving it
 *  closes it after a moment unless a click pinned it. Only the rows near the list's view are drawn. */
export function Locator({ task, scroller, onJump }: { task: Task; scroller: RefObject<HTMLElement>; onJump?: () => void }) {
  // D320: the whole session, from its index: a turn not held says what opened it from there.
  const turns = locatorTurns(task);
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [sel, setSel] = useState(-1);
  const [top, setTop] = useState(0);
  const frame = useRef(0);
  const shut = useRef<ReturnType<typeof setTimeout>>();
  const list = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const want = useRef<{ i: number; center: boolean } | undefined>();
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const look = () => {
      frame.current = 0;
      const top = el.getBoundingClientRect().top, bottom = top + el.clientHeight;
      const s = new Set<number>();
      for (const n of el.querySelectorAll<HTMLElement>(".turns .turn[data-seq]")) {
        const r = n.getBoundingClientRect();
        if (r.bottom > top && r.top < bottom) s.add(Number(n.dataset.seq));
      }
      setSeen((o) => (o.size === s.size && [...s].every((x) => o.has(x)) ? o : s));
    };
    const onScroll = () => void (frame.current ||= requestAnimationFrame(look));
    look();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => (el.removeEventListener("scroll", onScroll), cancelAnimationFrame(frame.current));
  }, [scroller.current, turns.length]);
  const close = () => (clearTimeout(shut.current), setOpen(false), setPinned(false));
  // A pinned card closes on a press anywhere else.
  useEffect(() => {
    if (!pinned) return;
    const away = (e: PointerEvent) => !nav.current?.contains(e.target as Node) && close();
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [pinned]);
  useEffect(() => () => clearTimeout(shut.current), []);
  // The row chosen is shown: centered when pointed at, else just into view.
  useLayoutEffect(() => {
    const w = want.current, el = list.current;
    if (!w || !el || !open) return;
    want.current = undefined;
    const n = taskLandmarks(task).length;
    const y = locScrollFor(w.i, el.scrollTop, (el.clientHeight || LOC_MAX) - 12, n, w.center, scaledRow(LOC_ROW));
    if (y !== el.scrollTop) (el.scrollTop = y), setTop(y);
  });
  if (turns.length < 3) return null;
  const lms = taskLandmarks(task);
  if (!lms.length) return null;
  // The turns in view, as indexes of the session's turns.
  let first = -1, last = -1;
  turns.forEach((tu, i) => {
    if (seen.has(tu.seq)) (first = first < 0 ? i : first), (last = i);
  });
  let [hereLo, hereHi] = first >= 0 ? landmarksIn(lms, first, last) : [0, 0];
  if (first >= 0 && hereHi <= hereLo) [hereLo, hereHi] = [Math.max(0, landmarkNear(lms, first)), Math.max(0, landmarkNear(lms, first)) + 1];
  const choose = (i: number, center: boolean) => {
    want.current = { i, center };
    setSel(i);
  };
  // `at`: the landmark under the pointer; else the one nearest the turns in view.
  const show = (center: boolean, at?: number) => {
    clearTimeout(shut.current);
    const k = at ?? landmarkNear(lms, first >= 0 ? Math.round((first + last) / 2) : turns.length - 1);
    if (!open) setOpen(true);
    choose(k, center);
  };
  const go = (seq: number) => {
    onJump?.();
    const el = scroller.current;
    const target = el?.querySelector<HTMLElement>(`.turns .turn[data-seq="${seq}"]:not(.ph)`);
    // Near and drawn: the calm glide (D284); else straight there, its placeholder first (D320).
    if (el && target) glideTo(el, target);
    else goToTurn(task.id, seq);
    close();
  };
  // D526: one place per landmark, in order: the row the pointer chooses is the mark under it.
  const h = Math.min(Math.max(lms.length * LOC_MARK_GAP, 64), 360);
  const waiting = attention(task) === "needs_you";
  const ask = lastAsk(lms, waiting);
  const marks = railMarks(lms, h, ask);
  const look = A.partners?.find((p) => p.id === task.card?.persona)?.look;
  // The landmark under the pointer on the rail.
  const turnAtY = (e: MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return railAt(e.clientY - r.top, lms.length, h);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      nav.current?.querySelector<HTMLElement>(".loc-rail")?.focus();
      return;
    }
    if (e.key === "Enter" && sel >= 0 && sel < lms.length) {
      e.preventDefault();
      return go(lms[sel]!.seq);
    }
    const k = locKey(Math.max(0, sel), lms.length, e.key);
    if (k === undefined) return;
    e.preventDefault();
    setPinned(true);
    choose(k, false);
  };
  const row = scaledRow(LOC_ROW);
  const [from, to] = locWindow(top, LOC_MAX, lms.length, row);
  const now = Date.now();
  const id = (i: number) => `loc-${task.id}-${i}`;
  return (
    <nav
      ref={nav}
      class={`locator${open ? " open" : ""}`}
      aria-label={t("locator.name")}
      onMouseEnter={() => clearTimeout(shut.current)}
      onMouseLeave={() => {
        if (pinned) return;
        clearTimeout(shut.current);
        shut.current = setTimeout(() => setOpen(false), 260);
      }}
      onKeyDown={onKey}
      onBlurCapture={(e) => !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && !pinned && setOpen(false)}
    >
      <div
        class="loc-rail"
        style={{ height: `${h}px` }}
        data-look={look}
        tabIndex={0}
        role="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("locator.name")}
        onMouseMove={(e) => !pinned && show(true, turnAtY(e))}
        onClick={(e) => {
          if (pinned) return close();
          setPinned(true);
          show(true, turnAtY(e));
          requestAnimationFrame(() => list.current?.focus());
        }}
        onFocus={() => !open && show(true)}
      >
        {first >= 0 && <b class="thumb" style={{ top: `${railY(hereLo, lms.length, h)}px`, height: `${railY(hereHi - 1, lms.length, h) - railY(hereLo, lms.length, h) + 14}px` }} />}
        {marks.map((m) => (
          <Mark key={m.i} m={m} y={m.y} />
        ))}
        {open && sel >= 0 && sel < lms.length && <s class="loc-chosen" style={{ top: `${railY(sel, lms.length, h)}px` }} />}
      </div>
      <div
        ref={list}
        class="loc-list"
        role="listbox"
        tabIndex={open ? 0 : -1}
        aria-label={t("locator.name")}
        aria-hidden={!open}
        aria-activedescendant={open && sel >= 0 ? id(sel) : undefined}
        inert={!open}
        style={{ height: `${Math.min(LOC_MAX, Math.max(1, lms.length) * row + 14)}px` }}
        onScroll={(e) => setTop((e.currentTarget as HTMLElement).scrollTop)}
      >
        <div class="loc-rows" style={{ height: `${lms.length * row}px` }}>
          {lms.slice(from, to).map((lm, k) => {
            const i = from + k;
            const r = locatorRow(lm, now, task);
            const here = i >= hereLo && i < hereHi;
            return (
              <div
                key={`${lm.seq}:${lm.k}:${i}`}
                id={id(i)}
                role="option"
                aria-selected={i === sel}
                aria-label={spoken(A.L, r.tag, r.line, r.at)}
                class={`loc-row k-${r.k}${here ? " here" : ""}${r.quiet ? " quiet" : ""}${i === sel ? " sel" : ""}`}
                style={{ top: `${i * row}px`, height: `${row}px` }}
                onMouseMove={() => i !== sel && setSel(i)}
                onClick={() => go(lm.seq)}
              >
                <span class="mk">
                  <Mark m={markOf(lm, i === ask)} />
                </span>
                <span class="w">{r.line}</span>
                {r.at && <small class="at">{r.at}</small>}
              </div>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

/** What the agent is on now, in a few words (On hand's row): its latest step, or "" when its latest is something it said. */
export function liveWords(blocks: Block[]): string {
  const b = blocks.at(-1);
  if (b?.k !== "steps") return "";
  const l = b.lines.at(-1);
  if (!l) return "";
  const r = l.k === "group" ? l.rows.at(-1)! : l.row;
  const [w, code] = b.live ? liveRow(r) : l.k === "group" ? [groupWords(l.tally), ""] : rowWords(r);
  return code ? `${w} ${code}` : w;
}

/** Over the composer (D210, D268): when it's over to you, saying so; Esc pressed once, the second
 *  that pauses it. Its clock and latest step are the working line's; Cancel task is in the header's
 *  More menu, Stop beside Send. */
export function TaskFoot({ task }: { task: Task; blocks?: Block[] }) {
  const a = attention(task);
  const yours = yourTurn(task, !!A.S.pendingDecision(task.id));
  const armed = a === "working" && escArmed(task.id);
  if (yours)
    return (
      <div class="task-foot st-needs_you" role="status">
        <b>{t("task.your.turn")}</b>
        <span class="now">{t("task.your.turn.hint")}</span>
      </div>
    );
  if (!armed) return null;
  return (
    <div class="task-foot st-working" role="status">
      <span class="esc">{t("foot.esc")}</span>
      <span class="grow" />
      <Btn kind="text" size="sm" label={t("foot.keep")} onClick={() => ((A.escAt = undefined), A.changed())} />
      <Btn kind="secondary" size="sm" label={t("task.action.pause")} onClick={() => ((A.escAt = undefined), A.taskAction(task.id, "interrupt"))} />
    </div>
  );
}

/** D602: 结束任务's one line, asked in place under the task's head: what ending it lets go, and Go. */
export function EndAsk({ task }: { task: Task }) {
  if (A.ending !== task.id || !endable(task)) return null;
  const prs = prsCarried(task.card?.prs);
  const ask = prs.length === 1 ? t("task.end.ask", prs[0]!.pr.replace(/^.*#/, "")) : t("task.end.ask.many", prs.length);
  return (
    <div class="end-ask">
      <GConfirm ask={ask} keep={t("task.end.keep")} go={t("task.action.end")} about={title(task)} onKeep={() => ((A.ending = undefined), A.changed())} onGo={() => A.endTask(task.id)} />
    </div>
  );
}

/** The task's More menu in its header (D268): Cancel task, while it can still be cancelled; D602:
 *  End task, when it is finished and an open PR still holds it. */
export function TaskMore({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  // D636: when the whole-screen bar runs out of room (the title's 9 em first), the two
  // secondary marks go into this one menu rather than taking the title's line (D421).
  const [tight, setTight] = useState(false);
  useEffect(() => {
    const el = document.querySelector(".top.crumbs");
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setTight((e?.contentRect.width ?? 0) < 1100));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fill = useFill();
  const canFill = useCanFill("task");
  const a = attention(task);
  const droppable = !finished(task) && !["dropped", "superseded", "done"].includes(a);
  const ends = endable(task);
  const bench = benchable(task);
  const overflow = tight && (bench || canFill);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => !(e.target as Element)?.closest?.(".more-menu") && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setOpen(false));
    addEventListener("pointerdown", close, true);
    addEventListener("keydown", esc, true);
    return () => (removeEventListener("pointerdown", close, true), removeEventListener("keydown", esc, true));
  }, [open]);
  if (!droppable && !ends && !overflow) return null;
  return (
    <span class="more-menu">
      <button class="plus more-btn" aria-label={t("task.more")} title={t("task.more")} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
          <circle cx="3.5" cy="8" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="12.5" cy="8" r="1.4" />
        </svg>
      </button>
      {open && (
        <Menu class="menu" onClose={() => setOpen(false)}>
          {droppable ? (
            <MenuItem danger onClick={() => (setOpen(false), A.drop(task.id))}>
              {t("task.action.drop")}
            </MenuItem>
          ) : (
            <MenuItem onClick={() => (setOpen(false), (A.ending = task.id), A.changed())}>{t("task.action.end")}</MenuItem>
          )}
          {overflow && <MenuSep />}
          {tight && bench && (
            <MenuItem onClick={() => (setOpen(false), toggleBench(task.id))}>{t("wb.toggle")}</MenuItem>
          )}
          {tight && canFill && (
            <MenuItem onClick={() => (setOpen(false), A.fill(!fill))}>{t(fill ? "pane.beside" : "pane.fill")}</MenuItem>
          )}
        </Menu>
      )}
    </span>
  );
}


/** What the task said or saved after its latest report, its first line, or "" (keys hidden). */
export function saidSince(task: Task): string {
  return latestVoice(taskBlocks(task));
}

// ---------- the meta line ----------

function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}

/** Where it runs, as separate facts (D291): the repo and its branch, the folder, the machine when it isn't this one. */
export function whereParts(p: Place): string[] {
  const last = (s?: string) => (s ?? "").replace(/\/+$/, "").split("/").at(-1) ?? "";
  const parts: string[] = [];
  if (p.kind === "repo") parts.push(last(p.repoPath), p.branch ?? "");
  else if (p.kind === "folder") parts.push(last(p.path));
  else if (p.kind === "browser" && (p as { profile?: string }).profile !== "default") parts.push((p as { profile?: string }).profile ?? "");
  const d = (p as { device?: string }).device;
  // D157: with two or more computers the computer is said apart (taskWhere), on every task.
  if (d && d !== "local" && d !== "this" && !manyComputers()) parts.push(t("task.where.on", d));
  return parts.filter(Boolean);
}

/** One quiet line (D152): where it stands, how long it took once finished (while it works the clock
 *  is in the foot, D210), who does it, where, and Switch who does it. */
/** D542: an attention state's Tag tint, in its state's ink (never link blue). */
export function stateTone(a: string): TagTone {
  if (a === "needs_you") return "needs";
  if (a === "working" || a === "queued") return "working";
  if (a === "blocked") return "waiting";
  if (a === "failed") return "failed";
  if (a === "done" || a === "done_claimed") return "on";
  return "";
}

/** D542: who does it, said once: the agent; its model and effort only when the composer's chip
 *  doesn't already show them. Where: the project (and the computer, taskWhere); the branch is the
 *  bar's (its branch button, or ⋯ on a phone), never said twice. */
export function headFacts(task: Task, chip: boolean, placed = false): string[] {
  const m = modelOf(task);
  const e = effortOf(task);
  const p = placeOf(task);
  const where = placed ? [] : whereParts(p).filter((x) => p.kind !== "repo" || x !== p.branch);
  return [task.card?.harnessName ?? harnessName(harnessOf(task)), !chip && m && modelName(m), !chip && e && effortWord(A.L, e), ...where].filter((x): x is string => !!x);
}

export function TaskMeta({ task, stateLabel, needs, placed }: { task: Task; stateLabel: string; /** It counts as needing you (D1171). */ needs?: boolean; /** Its tab says the project. */ placed?: boolean }) {
  const a = attention(task);
  const done = finished(task);
  const [whyFor, setWhy] = useState(""); // the task whose why is open (a tap; one task at a time)
  const why = whyFor === task.id;
  // D291: who does it and where, each fact its own small element; D542: each said once.
  const facts = headFacts(task, !!composerTune(task), placed);
  const start = task.openedAt ? Date.parse(task.openedAt) : NaN;
  let when = "";
  if (!Number.isNaN(start)) {
    // D210: while it works the clock ticks in the foot over the composer; here, how long it took.
    if (done) {
      const end = Date.parse(task.events.at(-1)?.ts ?? "");
      if (!Number.isNaN(end) && end > start) when = t("task.footer.took", duration(A.L, end - start));
    }
  }
  const p = placeOf(task) as { repoPath?: string; path?: string };
  // D157: which computer, and what it uses there; why on hover (desktop) or a tap (phone).
  const on = taskWhere(task);
  return (
    <>
    <div class={`standing st-${a}`}>
      {/* Where it stands and how long it took, then who and where: two groups, so a phone keeps
          the first beside the face and gives the facts the page's whole width (one line on a wide
          screen, as before). */}
      <span class="st-line">
        {/* D542: the state in the shared Tag, on its state's tint. */}
        <Tag text={stateLabel} tone={needs ? stateTone("needs_you") : isLent(task.card) ? "waiting" : leftStopped(task) || heldStands(task) ? "" : stateTone(a)} />
        {when && <span class="when">{when}</span>}
      </span>
      <span class="st-facts">
        {facts.length > 0 && (
          <span class="who" title={p.repoPath || p.path || undefined}>
            <Facts items={facts} />
          </span>
        )}
        {on.line && (
          <span class="who where">
            {on.why ? (
              <button class="where-on" title={on.why} aria-expanded={why} onClick={() => setWhy(why ? "" : task.id)}>
                {on.line}
              </button>
            ) : (
              <span>{on.line}</span>
            )}
          </span>
        )}
        {/* D341: the to-do it is bound to: its app's mark and number, opening it there. */}
        {task.card?.source && <SourceChip src={task.card.source} />}
      </span>
    </div>
    {why && on.why && <div class="where-why small sub">{on.why}</div>}
    {task.card?.acp && task.card.acp.degraded.length > 0 && (
      <div class="where-why small sub" role="status">
        {task.card.acp.degraded.map((k) => t(`acp.cant.${k}`)).join(" ")}
      </div>
    )}
    </>
  );
}

/** A task title or line with any key in it hidden (the home hides them already; this is the second wall). */
export const safe = (s: string) => redact(s);
