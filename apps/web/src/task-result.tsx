// D677 (1, research/249): an opened task shows the work, not the partner's channel. What Ducter
// told the task (its PR watch, a wake, its own words) is one quiet line in the person's words, made
// from facts (「Ducter 告诉它 #11230 合进去了」), the text the task read opening under it. A report is
// one result card with its objects drawn: each PR where it stood, what the branch changed, the
// summary once. A report that says the result before it again, and a turn Ducter opened that only
// said it again, fold under 「又确认了一次，没有变化」 (protocol results.ts decides "the same" from
// structure). The Mac draws the same (apps/desktop/internal/views/taskresult.go).
import { prUrl } from "@ducter/protocol/src/pr-state.ts";
import { resultsOf, type ResultFacts, type ResultPR, type TaskResults } from "@ducter/protocol/src/results.ts";
import { promptOf, type Block, type RelayNews } from "@ducter/protocol/src/transcript.ts";
import { useState } from "preact/hooks";
import { A } from "./app.ts";
import { BrandMark } from "./brand.tsx";
import { Chev, Facts, Tag, type TagTone } from "./controls.tsx";
import { clock } from "./format.ts";
import { markdown } from "./markdown.ts";
import { mermaidRef } from "./mermaid-view.tsx";
import { CopyButton } from "./copy-button.tsx";
import { prPhaseWords } from "./onhand-pr.tsx";
import { Stone } from "./partners.tsx";
import type { LogEvent, PartnerLook } from "@ducter/protocol";
import { heldBy, type Task } from "./store.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

// ---------- a task's results, once per change of its events ----------

const cache = new WeakMap<Task, { n: number; stop: number; r: TaskResults; members: Map<number, AgainMember> }>();
export type AgainMember = { id: string; first: boolean; n: number; at: string; /** Several in a row that wait under their Stop: one row with the count (D1229). */ waits?: true };
function memo(task: Task) {
  const c = cache.get(task);
  const stop = heldBy(task)?.stop ?? 0;
  if (c && c.n === task.events.length && c.stop === stop) return c;
  const r = resultsOf(task.events);
  const members = new Map<number, AgainMember>();
  for (const run of r.runs) {
    // What waits under their Stop opened no turn: nothing was looked at again (D1229).
    const keys = run.keys.filter((k) => !relayWaits(task, k));
    const id = `${task.id}:again:${keys[0]}`;
    keys.forEach((k, i) => members.set(k, { id, first: i === 0, n: keys.length, at: run.times[keys.length - 1] ?? "" }));
  }
  for (const g of waitRuns(task)) g.forEach((e, i) => members.set(e.seq, { id: `${task.id}:waits:${g[0]!.seq}`, first: i === 0, n: g.length, at: g.at(-1)!.ts, waits: true }));
  const m = { n: task.events.length, stop, r, members };
  cache.set(task, m);
  return m;
}
/** What waits under their Stop, by neighbours: two or more with nothing of the task's between them. */
function waitRuns(task: Task): LogEvent[][] {
  const runs: LogEvent[][] = [[]];
  for (const e of task.events) {
    if (e.kind !== "task_event" || !relayWaits(task, e.seq)) continue;
    const p = promptOf(e, true);
    if (p ? (p.k === "partner" && !p.yours) || p.k === "told" || p.k === "wake" : false) runs.at(-1)!.push(e);
    else if (p || (e.body as { role?: string }).role === "assistant") runs.push([]);
  }
  return runs.filter((g) => g.length > 1);
}
/** The turn (by its opening seq) that only said the result again, and its run. */
export const againTurn = (task: Task, seq: number): AgainMember | undefined => memo(task).members.get(seq);
/** A report that says what the result before it said. */
export const againReport = (task: Task, seq: number): boolean => memo(task).r.again.has(seq);
const factsOf = (task: Task, seq: number): ResultFacts | undefined => memo(task).r.facts.get(seq);

/** D677 (lead review): the outcome above the transcript (its latest report, D544) says what a card in
 *  the transcript already says: the head keeps its one line, never the paragraph twice. */
export function outcomeSaidBefore(task: Task): boolean {
  for (let i = task.events.length - 1; i >= 0; i--) {
    const e = task.events[i]!;
    if (e.kind === "report") return againReport(task, e.seq);
  }
  return false;
}

/** The runs and reports opened by a tap, this session; `againTick` redraws the turns they touch. */
export const againOpen = new Set<string>();
export let againTick = 0;
const toggle = (id: string) => (againOpen.has(id) ? againOpen.delete(id) : againOpen.add(id), againTick++, A.changed());

// ---------- what Ducter told it, as one line ----------

const shortPr = (pr: string) => pr.slice(pr.lastIndexOf("#"));

/** The line's words, and the facts after it (how many more, CI's counts), each its own element. */
export function relayWords(who: string, news: RelayNews | undefined, yours = false): { line: string; more: string[] } {
  if (!news) return { line: t(yours ? "relay.yours" : "relay.said", who), more: [] };
  const pr = shortPr(news.pr);
  const k = news.kinds[0];
  const byKind = k === "comment" || k === "review" || k === "changes";
  const line = !k || (byKind && !news.by) ? t("relay.news", who, pr) : byKind ? t(`relay.${k}`, who, news.by) : t(`relay.${k}`, who, pr);
  const more: string[] = [];
  if (news.total !== undefined && (k === "ci" || k === "ci_failed")) more.push(t("relay.counts", news.passed ?? 0, news.total));
  if (news.kinds.length > 1) more.push(t("relay.more", news.kinds.length - 1));
  return { line, more };
}

/** D1229: it came in under their Stop, so the task hasn't heard it: the line never says it was told. */
export const relayWaits = (task: Task, seq: number): boolean => ((h) => !!h?.stop && seq > h.stop)(heldBy(task));

/** The partner's mark at a margin note's size: its own clay figure, small and still (its owner's,
 *  D546/D565; with one partner, the figure as drawn). */
function MarginMark({ persona }: { persona?: string }) {
  const w = A.wearOf(persona);
  return (
    <span class="rl-mark" aria-hidden="true">
      <Stone look={w?.look as PartnerLook} figure={w?.figure} size={16} who={A.nameOf(persona)} />
    </span>
  );
}

/**
 * One line for what Ducter told the task (its PR watch, a wake, a note, its own words): the pebble,
 * the words, the facts, the time; with `raw`, the whole line is a button and the text the task read
 * opens under it, in place.
 */
export function RelayLine({ line, more = [], at, raw, note, persona, figure = true }: { line: string; more?: string[]; at: string; raw?: string; /** D1198: what the partner added beside the person's words in `raw`. */ note?: string; persona?: string; /** A wake (its own wait came true) is no one's words: a small dot in place of the figure. */ figure?: boolean }) {
  const [open, setOpen] = useState(false);
  const body = (
    <>
      {figure ? <MarginMark persona={persona} /> : <span class="rl-mark rl-dot" aria-hidden="true" />}
      <span class="rl-words">{line}</span>
      {more.length > 0 && <Facts class="rl-facts" items={more} />}
      {at && <time class="rl-at">{at}</time>}
      {raw && <Chev open={open} />}
    </>
  );
  return (
    <div class={`relay-line${open ? " open" : ""}`}>
      {raw ? (
        <button type="button" class="rl-head" aria-expanded={open} aria-label={`${line}, ${t("relay.open")}`} onClick={() => setOpen(!open)}>
          {body}
        </button>
      ) : (
        <div class="rl-head">{body}</div>
      )}
      {open && raw && (
        <div class="rl-raw" dir="auto">
          {raw}
          {note && <AddedNote note={note} persona={persona} />}
        </div>
      )}
    </div>
  );
}

/** D1198: what the partner added beside the person's words: its own label over its own words, one step quieter. */
export function AddedNote({ note, persona }: { note: string; persona?: string }) {
  return (
    <div class="added-note">
      <small>{t("task.asked.added", A.nameOf(persona))}</small>
      <div class="added-text">{note}</div>
    </div>
  );
}

/** A partner prompt as its relay line. */
export function PartnerRelay({ task, b, at }: { task: Task; b: Extract<Block, { k: "partner" }>; at: string }) {
  const who = A.nameOf(task.card?.persona);
  const w = !b.yours && relayWaits(task, b.seq) ? { line: t("relay.waits", who), more: [] } : relayWords(who, b.news, b.yours);
  return <RelayLine line={w.line} more={w.more} at={at} raw={b.text} note={b.note} persona={task.card?.persona} />;
}

// ---------- a restatement, folded ----------

/** 「又确认了一次，没有变化」: one quiet line that opens what it folds. */
export function AgainLine({ id, n, at }: { id: string; n: number; at: string }) {
  const open = againOpen.has(id);
  const words = n > 1 ? t("again.many", n) : t("again.one");
  return (
    <div class="again-line">
      <button type="button" class="rl-head" aria-expanded={open} onClick={() => toggle(id)}>
        <svg class="again-mark" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
        <span class="rl-words">{words}</span>
        {at && <time class="rl-at">{at}</time>}
        <Chev open={open} />
      </button>
    </div>
  );
}

/** What waits under their Stop, said once with its count (D1229): it opens the rows it folds. */
export function WaitsLine({ task, id, n, at }: { task: Task; id: string; n: number; at: string }) {
  const open = againOpen.has(id);
  return (
    <div class="relay-line">
      <button type="button" class="rl-head" aria-expanded={open} onClick={() => toggle(id)}>
        <MarginMark persona={task.card?.persona} />
        <span class="rl-words">{t("relay.waits.many", A.nameOf(task.card?.persona), n)}</span>
        {at && <time class="rl-at">{at}</time>}
        <Chev open={open} />
      </button>
    </div>
  );
}

// ---------- a result, as a card ----------

const TONE: Partial<Record<string, TagTone>> = { merged: "on", ready: "needs", failing: "failed", changes: "failed", conflict: "failed", closed: "" };
const STATE_TONE: Record<string, string> = { done: "done", progress: "working", needs_input: "needs", blocked: "waiting", failed: "failed", dropped: "quiet" };

function StateMark({ state }: { state: string }) {
  return (
    <svg class="rc-mark" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      {state === "done" ? (
        <>
          <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" />
          <path d="M5 8.3 7 10.3 11 5.8" stroke="var(--surface)" stroke-width="1.7" />
        </>
      ) : state === "failed" ? (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M6 6l4 4M10 6l-4 4" />
        </>
      ) : state === "progress" ? (
        <circle cx="8" cy="8" r="6" stroke-dasharray="2.4 2.2" />
      ) : (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M8 5v3.2l2 1.3" />
        </>
      )}
    </svg>
  );
}

/** One PR of a result: GitHub's mark and its number (opening it), where it stood, its CI. */
function PrObject({ p }: { p: ResultPR }) {
  const words = p.phase ? prPhaseWords({ phase: p.phase }) : "";
  const ci = p.total !== undefined && p.phase !== "merged" && p.phase !== "closed" ? (p.passed === p.total ? t("onhand.prs.allpassed") : t("onhand.prs.passed", p.passed ?? 0, p.total)) : "";
  return (
    <span class="rc-pr">
      <a class="ochip" href={prUrl(p.pr)} target="_blank" rel="noopener noreferrer" title={p.pr}>
        <BrandMark name="github" size={12} />
        <span>{shortPr(p.pr)}</span>
      </a>
      {words && <Tag text={words} tone={TONE[p.phase!] ?? "waiting"} />}
      {ci && <span class="rc-ci">{ci}</span>}
    </span>
  );
}

/** What the branch changed: its files, lines added and removed, each its own element. */
function Changed({ f }: { f: ResultFacts }) {
  if (f.adds === undefined && f.dels === undefined && f.files === undefined) return null;
  return (
    <span class="rc-diff">
      {f.files !== undefined && <span>{f.files === 1 ? t("result.card.files.one") : t("result.card.files", f.files)}</span>}
      {f.adds !== undefined && <span class="plus">+{f.adds}</span>}
      {f.dels !== undefined && <span class="minus">−{f.dels}</span>}
    </span>
  );
}

/** A report as one result card: its state, its objects, its summary once. */
export function ResultCard({ task, b, at, children }: { task: Task; b: Extract<Block, { k: "report" }>; at: string; children?: preact.ComponentChildren }) {
  const f = factsOf(task, b.seq) ?? { state: b.state, prs: [] };
  const tone = STATE_TONE[b.state] ?? "working";
  return (
    <section class={`result-card ${tone}`} aria-label={t(`result.${b.state}`)}>
      <header class="rc-head">
        <StateMark state={b.state} />
        <b>{t(`result.${b.state}`)}</b>
        {at && <time class="rl-at">{at}</time>}
        {b.text && <CopyButton cls="qlink vcopy" text={() => b.text} />}
      </header>
      {(f.prs.length > 0 || f.adds !== undefined || f.files !== undefined) && (
        <div class="rc-objects">
          {f.prs.map((p) => (
            <PrObject key={p.pr} p={p} />
          ))}
          <Changed f={f} />
        </div>
      )}
      {b.text && <div class="rc-sum tx assistant md" dir="auto" ref={mermaidRef} dangerouslySetInnerHTML={{ __html: markdown(b.text, undefined, true) }} />}
      {children}
    </section>
  );
}

/** A report that said the result again: its own folded line, the card under it once opened. */
export function AgainReport({ task, b, at, children }: { task: Task; b: Extract<Block, { k: "report" }>; at: string; children?: preact.ComponentChildren }) {
  const id = `${task.id}:again-report:${b.seq}`;
  return (
    <>
      <AgainLine id={id} n={1} at={at} />
      {againOpen.has(id) && (
        <ResultCard task={task} b={b} at={at}>
          {children}
        </ResultCard>
      )}
    </>
  );
}

export const atClock = (ms: number) => (Number.isFinite(ms) ? clock(new Date(ms).toISOString()) : "");
