// D1160: 引用 / Quote on a line of code (design/remarks.md, design/workbench.md). In a task's
// workbench, a change's lines and an opened file's lines can be quoted into that task's composer:
// a mouse takes a line or a range by its numbers (a drag, or Shift and a click), the keyboard by the
// arrows with Shift and Enter, a finger by a tap (a second tap, with no note yet, grows the range).
// The note is written right under the lines, on the conversation's rules: Enter keeps it, ⌘/Ctrl+Enter
// keeps it and sends, Esc closes it, never while an IME composes. Each is the shared numbered chip in
// the composer. While the task works the lines are looked at again: moved ones follow, changed ones
// say so above the code instead of standing at a line that isn't theirs.
import { lineLabel, pickLines, placeQuotes, QUOTE_NOTE_MAX, type PatchLine, type QuoteLines, type SentLine } from "@ducter/protocol";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Fragment, type JSX } from "preact";
import { A } from "./app.ts";
import { Btn, Field } from "./controls.tsx";
import { editable } from "./edits-kept.ts";
import type { LineDraft } from "./follow.ts";
import { canEdit, editsIn, openEdit } from "./line-edit.tsx";
import { endOf, longRuns, LONG, START } from "./long-runs.ts";
import { PointChips, type ChipWords } from "./point-chips.tsx";
import type { Task } from "./store.ts";
import { usePhone } from "./wide.ts";
import { dataOf, openLines } from "./workbench.tsx";
import { ask } from "./workbench-ask.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
const WORDS: ChipWords = { list: "quote.chips", remove: "quote.remove", clear: "quote.clear", clearAbout: "quote.clear.about" };
const touch = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
const PAGE = 600;

/** Its number in the composer: after the pins, in the order quoted. */
const numberOf = (taskId: string, q: LineDraft) => (A.previewPoints.get(taskId)?.length ?? 0) + (A.lineQuotes.get(taskId) ?? []).indexOf(q) + 1;

/** The rows a quote stands on in what is shown (none: its lines aren't here). */
export function rowsOfLines(rows: readonly PatchLine[], l: QuoteLines): [number, number] | undefined {
  let a = -1;
  let b = -1;
  rows.forEach((r, i) => {
    const n = l.side === "old" ? r.a : r.b;
    if (r.k === "hunk" || n === undefined || n < l.from || n > l.to) return;
    if (a < 0) a = i;
    b = i;
  });
  return a < 0 ? undefined : [a, b];
}

/** The quoted lines go as the composer would send them: with what is written there. */
export function sendLines(task: Task): boolean {
  A.openLineNote(undefined);
  if (!A.sendToTask(task.id, A.taskDrafts.get(task.id) ?? "")) return false;
  A.taskDrafts.set(task.id, "");
  A.changed();
  return true;
}

/** Lines went to it, from here or the message box, and nothing has come back since: still on their way,
 *  refused, or not begun on. told: the newest event it had when they were sent. */
export function toldAndQuiet(task: Pick<Task, "events" | "lastReportSeq" | "sends">, told: number | undefined): boolean {
  if (task.sends.some((s) => s.quotes?.length && !s.seq)) return true;
  if (told === undefined) return false;
  if ((task.lastReportSeq ?? 0) > told) return false;
  for (let i = task.events.length - 1; i >= 0 && task.events[i]!.seq > told; i--) {
    const e = task.events[i]!;
    if (e.kind === "report" || (e.kind === "task_event" && ["assistant", "tool"].includes((e.body as { role?: string }).role ?? ""))) return false;
  }
  return true;
}

/** One quote's note, where its lines are: written here, read here, taken off here. */
function LineNote({ task, q, away, onEdit }: { task: Task; q: LineDraft; /** D1285: 直接改, where these lines can be typed in. */ onEdit?: () => void; /** Its lines aren't in what is shown: it stands above the code with the first of them. */ away?: boolean }) {
  const open = A.lineNote === q.id;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLInputElement>(".field")?.focus();
  }, [open]);
  const done = () => {
    const code = box.current?.closest<HTMLElement>(".code");
    A.openLineNote(undefined);
    // Back to the arrows, where there is a keyboard.
    if (!touch()) code?.focus({ preventScroll: true });
  };
  return (
    <div class={`line-note${away ? " away" : ""}`} ref={box} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <div class="line-note-row">
        <b class="point-n" aria-hidden="true">
          {numberOf(task.id, q)}
        </b>
        {open ? (
          <Field
            value={q.note ?? ""}
            label={t("quote.note.place")}
            placeholder={t("quote.note.place")}
            maxLength={QUOTE_NOTE_MAX}
            onInput={(v) => A.noteLines(task.id, q.id, v)}
            onKeyDown={(ev) => {
              if (ev.isComposing || ev.keyCode === 229) return; // an IME's Enter and Esc are its own
              if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) {
                ev.preventDefault();
                sendLines(task);
                done();
              } else if (ev.key === "Enter" || ev.key === "Escape") ev.preventDefault(), ev.stopPropagation(), done();
            }}
          />
        ) : (
          <button type="button" class={`line-note-words${q.note?.trim() ? "" : " none"}`} dir="auto" onClick={() => A.openLineNote(q.id)}>
            {q.note?.trim() || t("quote.note.place")}
          </button>
        )}
        {open && onEdit && <Btn kind="text" size="sm" label={t("edit.open")} onClick={onEdit} />}
        <button type="button" class="line-note-x" aria-label={t("quote.remove")} title={t("quote.remove")} onClick={() => A.removeLines(task.id, q.id)}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
      {away && (
        <div class="line-note-was">
          <span>{t(q.gone ? "lines.changed" : "lines.away", lineLabel(q.lines))}</span>
          <code>{q.part.split("\n").find((l) => l.trim())?.trim() ?? ""}</code>
        </div>
      )}
    </div>
  );
}

/** Code as rows whose lines can be quoted: a change's (both numbers) or a file's (its own). */
export function CodeRows({ task, path, rows, html, file, among, since }: { task: Task; path: string; rows: PatchLine[]; html: string[]; file?: boolean; among?: boolean; /** Against their last look: a removed line is in neither the file nor the base, so nothing is said on it here. */ since?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const plus = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState(among && rows.length > LONG ? START + 1 : PAGE);
  // The lines being picked: where it began and where it is now (a drag's, the keyboard's).
  const [pick, setPick] = useState<[number, number] | undefined>();
  const dragging = useRef<[number, number] | undefined>();
  // The line the arrows go on from, and whether the keyboard is what brought it there: only then is it marked.
  const cursor = useRef(-1);
  const keyed = useRef(false);
  const [more, setMore] = useState<Record<number, number>>({});
  const cuts = useMemo(() => (among ? longRuns(rows, more) : []), [among, rows, more]);
  const end = file ? rows.length : endOf(rows.length, cuts, shown);
  const cutAt = (i: number) => cuts.find((c) => i >= c.from && i < c.to);
  const mine = (A.lineQuotes.get(task.id) ?? []).filter((q) => q.lines.path === path);
  const still = (r: PatchLine | undefined) => r?.k === "hunk" || (!!since && r?.k === "del");
  const at = mine.map((q) => ({ q, rows: q.gone || (since && q.lines.side === "old") ? undefined : rowsOfLines(rows, q.lines) }));
  const picked = pick && pickLines(rows, pick[0], pick[1])?.rows;

  // D1285: 直接改 / a small edit in place: not on a phone, where a note says it, nor on lines that are gone.
  const phone = usePhone();
  const canType = !!among && !phone && canEdit(task);
  const own = among ? editsIn(task, path, rows) : [];
  const under = own.filter((x) => x.after >= 0 && x.after < end), over = own.filter((x) => !under.includes(x));
  const hidden = (i: number) => under.some((x) => x.rows && i >= x.rows[0] && i <= x.rows[1] && rows[i]!.k !== "del");
  const type = (a: number, b: number) => {
    const got = canType ? editable(rows, a, b) : undefined;
    if (got) setPick(undefined), (cursor.current = b), void openEdit(task, path, got);
    return !!got;
  };
  const typeAt = (q: LineDraft, r?: [number, number]) =>
    canType && r && q.lines.side === "new" && editable(rows, r[0], r[1])
      ? () => {
          if (!q.note?.trim()) A.removeLines(task.id, q.id);
          type(r[0], r[1]);
        }
      : undefined;

  const quote = (from: number, to: number, extend = false) => {
    const open = extend ? at.find((x) => x.q.id === A.lineNote && !x.q.note?.trim())?.rows : undefined;
    // Growing the open one: from its own lines to here, while they are in one piece of the change.
    const grown = open && pickLines(rows, to < open[0] ? open[1] : open[0], to);
    const got = grown && grown.rows[0] <= to && to <= grown.rows[1] ? grown : pickLines(rows, from, to);
    setPick(undefined);
    cursor.current = to;
    if (got) A.quoteLines(task.id, { path, ...got.lines }, got.code, got === grown, got.near);
  };

  const rowAt = (el: EventTarget | null) => {
    const r = (el as HTMLElement | null)?.closest?.<HTMLElement>("[data-i]");
    const i = r && box.current?.contains(r) ? Number(r.dataset.i) : -1;
    return rows[i] && !still(rows[i]) ? i : -1;
  };
  const start = (i: number, e: PointerEvent) => {
    e.preventDefault();
    if (e.shiftKey && A.lineNote) return quote(i, i, true);
    dragging.current = [i, i];
    setPick([i, i]);
    const move = (ev: PointerEvent) => {
      const j = rowAt(document.elementFromPoint(ev.clientX, ev.clientY));
      if (j < 0 || !dragging.current || dragging.current[1] === j) return;
      dragging.current = [i, j];
      setPick([i, j]);
    };
    const stop = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      const d = dragging.current;
      dragging.current = undefined;
      if (d && ev.type === "pointerup") quote(d[0], d[1]);
      else setPick(undefined);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
  // The mouse's one mark follows it down the numbers (moved in place: no redraw per line).
  const hover = (e: JSX.TargetedPointerEvent<HTMLDivElement>) => {
    const b = plus.current;
    if (!b || e.pointerType === "touch" || dragging.current) return;
    if (e.target === b || b.contains(e.target as Node)) return;
    const i = rowAt(e.target);
    b.hidden = i < 0;
    if (i < 0) return;
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-i]")!;
    b.dataset.at = String(i);
    // In a change it stands on the sign, between the numbers and the code; in a file on the number.
    b.style.left = `${row.querySelector<HTMLElement>(".tx")!.offsetLeft - (file ? 30 : 20)}px`;
    b.style.top = `${row.offsetTop + row.offsetHeight / 2}px`;
  };
  const keys = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.metaKey || e.ctrlKey || e.altKey) return;
    const dir = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (dir) {
      let j = pick ? pick[1] + dir : cursor.current >= 0 ? cursor.current : dir > 0 ? 0 : end - 1;
      for (let c; (still(rows[j]) && j < end) || (c = cutAt(j)); ) j = c ? (dir > 0 ? c.to : c.from - 1) : j + dir;
      // Past its last line or over its first: on to the file beside it, where there is one (changes-page.tsx).
      if (j < 0 || j >= end) return among ? setPick(undefined) : e.preventDefault();
      e.preventDefault();
      keyed.current = true;
      setPick(e.shiftKey && pick ? [pick[0], j] : [j, j]);
      cursor.current = j;
      requestAnimationFrame(() => box.current?.querySelector(`[data-i="${j}"]`)?.scrollIntoView({ block: "nearest" }));
    } else if (pick && (e.key === "Enter" || e.key === " ")) e.preventDefault(), quote(pick[0], pick[1]);
    else if (pick && e.key.toLowerCase() === "e" && !e.shiftKey && type(pick[0], pick[1])) e.preventDefault(), e.stopPropagation();
    else if (pick && e.key === "Escape") e.preventDefault(), e.stopPropagation(), setPick(undefined);
  };

  // Opened from a chip: its lines come into view once they are here.
  const d = dataOf(task.id);
  const goal = d.goto?.path === path ? rowsOfLines(rows, d.goto) : undefined;
  useEffect(() => {
    if (!d.goto || d.goto.path !== path || !rows.length) return;
    const under = goal && cutAt(goal[1]);
    if (under) return setMore({ ...more, [under.run]: (more[under.run] ?? 0) + goal[1] - under.from + PAGE });
    if (goal && goal[1] >= end) return setShown(goal[1] + PAGE);
    const to = goal?.[0];
    d.goto = undefined;
    if (to !== undefined) requestAnimationFrame(() => box.current?.querySelector(`[data-i="${to}"]`)?.scrollIntoView({ block: "center" }));
  });

  // The keyboard comes from the file beside it, or by its name: its first line, or its last.
  useEffect(() => {
    const k = d.keyTo, el = box.current;
    if (!k || k.path !== path || !el || !rows.length) return;
    d.keyTo = undefined;
    const at = document.activeElement;
    if (at && at !== document.body && !el.closest(".fc")?.contains(at)) return; // it went on elsewhere
    let j = k.last ? end - 1 : 0;
    for (let c; j >= 0 && j < end && (still(rows[j]) || (c = cutAt(j))); ) j = c ? (k.last ? c.from - 1 : c.to) : j + (k.last ? -1 : 1);
    if (j < 0 || j >= end) return;
    cursor.current = j;
    el.focus({ preventScroll: true });
    keyed.current = true;
    setPick([j, j]);
    requestAnimationFrame(() => el.querySelector(`[data-i="${j}"]`)?.scrollIntoView({ block: "nearest" }));
  });

  // The file moved on: the keyboard stays on its line, wherever that went.
  const was = useRef(rows);
  useEffect(() => {
    const r = was.current[cursor.current];
    if (was.current === rows || !r) return void (was.current = rows);
    was.current = rows;
    const near = rows.flatMap((x, i) => (x.k !== "hunk" && x.text === r.text ? [i] : [])).sort((a, b) => Math.abs(a - cursor.current) - Math.abs(b - cursor.current))[0];
    if (near === undefined || near === cursor.current) return;
    if (pick && pick[0] === pick[1] && pick[1] === cursor.current) setPick([near, near]);
    cursor.current = near;
  }, [rows]);

  const quotedRow = (i: number) => at.some((x) => x.rows && i >= x.rows[0] && i <= x.rows[1] && inSide(rows[i]!, x.q.lines));
  return (
    <>
      {at.filter((x) => !x.rows).map((x) => <LineNote key={x.q.id} task={task} q={x.q} away />)}
      {over.map((x) => x.node)}
      <div
        ref={box}
        class={`code ${file ? "view" : "wdiff"} pickable`}
        role="grid"
        aria-multiselectable="true"
        aria-label={t("lines.grid", path.split("/").pop())}
        tabIndex={0}
        aria-activedescendant={pick ? `ln-${task.id}-${path}-${pick[1]}` : undefined}
        onKeyDown={keys}
        onFocus={(e) => {
          if (e.target !== e.currentTarget) return;
          // Tabbed to: its line shows where the keys are. Back from a note: as it was before it.
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) keyed.current = e.currentTarget.matches(":focus-visible");
          const i = Math.max(cursor.current, rows.findIndex((r) => !still(r)));
          if (keyed.current && !pick && i >= 0 && i < end) setPick([i, i]);
        }}
        onBlur={() => !dragging.current && pick && setPick(undefined)}
        onPointerOver={hover}
        onPointerLeave={() => plus.current && (plus.current.hidden = true)}
        onPointerDown={(e) => {
          keyed.current = false;
          if (e.pointerType === "touch" || e.button !== 0) return;
          const i = rowAt(e.target);
          const code = i >= 0 ? (e.target as HTMLElement).closest("[data-i]")!.querySelector(".tx") : undefined;
          // Left of the code is the handle, an empty number's place too; on the code, words are selected.
          if (code && e.clientX < code.getBoundingClientRect().left) start(i, e);
        }}
        onClick={(e) => {
          // A finger has no hover and no thin gutter to hit: the whole line is the target.
          if (!touch() || window.getSelection()?.toString()) return;
          const i = rowAt(e.target);
          if (i >= 0) quote(i, i, true);
        }}
      >
        {rows.slice(0, end).map((l, i) => {
          const cut = cutAt(i);
          if (cut)
            return i !== cut.from ? null : (
              <button key={i} class={`qlink wb-more in ${cut.k}`} onClick={() => setMore({ ...more, [cut.run]: (more[cut.run] ?? 0) + PAGE })}>
                {t(`lines.rest.${cut.k}`, cut.to - cut.from)}
              </button>
            );
          const on = picked && i >= picked[0] && i <= picked[1];
          return (
            <Fragment key={i}>
              {!hidden(i) && <div id={`ln-${task.id}-${path}-${i}`} data-i={i} role="row" aria-selected={!!on || undefined} class={`${file ? "cl" : `wl ${l.k}`}${l.k === "hunk" && !l.text ? " bare" : ""}${on ? " picked" : quotedRow(i) ? " quoted" : ""}${on && keyed.current && i === pick![1] ? " here" : ""}`}>
                <span class="ln" aria-hidden="true">{l.b ?? l.a ?? ""}</span>
                {!file && <span class="sg" aria-hidden="true">{l.k === "add" ? "+" : l.k === "del" ? "−" : ""}</span>}
                <span class="tx" role="gridcell" dangerouslySetInnerHTML={{ __html: html[i] || " " }} />
              </div>}
              {under.filter((x) => x.after === i).map((x) => x.node)}
              {at.filter((x) => x.rows?.[1] === i).map((x) => <LineNote key={x.q.id} task={task} q={x.q} onEdit={typeAt(x.q, x.rows)} />)}
            </Fragment>
          );
        })}
        <button
          ref={plus}
          type="button"
          class="line-plus"
          tabIndex={-1}
          hidden
          aria-label={t("lines.quote")}
          title={t("lines.quote")}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.button === 0) start(Number(e.currentTarget.dataset.at), e);
          }}
        >
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
            <path d="M8 3.5v9M3.5 8h9" />
          </svg>
        </button>
        {rows.length > end && (
          <button class="qlink wb-more" onClick={() => setShown(shown + PAGE)}>
            {t("lines.rest", rows.length - end)}
          </button>
        )}
      </div>
    </>
  );
}
const inSide = (r: PatchLine, l: QuoteLines) => (l.side === "old" ? r.a : r.b) !== undefined;

/** The task composer's quoted lines: the shared chips; a tap opens the lines with their note. */
export function LineQuoteChips({ task }: { task: Task }) {
  const qs = A.lineQuotes.get(task.id) ?? [];
  // The files move on while they write: looked at again shortly after the task does something.
  useEffect(() => {
    if (!qs.length) return;
    const id = setTimeout(() => {
      if (document.visibilityState === "hidden") return;
      void placeQuotes(A.lineQuotes.get(task.id) ?? [], (r) => ask(task.id, r)).then((p) => A.placeLineQuotes(task.id, p));
    }, 1300);
    return () => clearTimeout(id);
  }, [task.id, qs.length, task.events.length, task.card?.changes?.at, task.card?.folder?.at]);
  if (!qs.length) return null;
  return (
    <PointChips
      cls="line-chips"
      items={qs.map((q) => ({ id: q.id, label: lineLabel(q.lines), title: `${q.lines.path}\n${q.part}`, mono: true, ...(q.note?.trim() ? { note: q.note.trim() } : {}), ...(q.gone ? { mark: t("lines.changed.mark") } : {}) }))}
      first={(A.previewPoints.get(task.id)?.length ?? 0) + 1}
      words={WORDS}
      open={A.lineNote}
      onOpen={(id) => {
        const q = qs.find((x) => x.id === id);
        if (q) A.openLineNote(id), openLines(task, q.lines);
      }}
      onRemove={(id) => A.removeLines(task.id, id)}
      onClear={qs.length > 1 ? () => A.removeLines(task.id) : undefined}
    />
  );
}

/** A sent message's quoted lines; a tap opens them. */
export function SentLines({ task, lines }: { task: Task; lines?: SentLine[] }) {
  if (!lines?.length) return null;
  return (
    <PointChips
      cls="sent-quotes line-chips"
      items={lines.map((q, i) => ({ id: String(i), label: lineLabel(q.lines), title: q.lines.path, mono: true, ...(q.note ? { note: q.note } : {}), ...(q.changed ? { mark: t("lines.changed.mark") } : {}) }))}
      words={WORDS}
      onOpen={(id) => openLines(task, lines[Number(id)]!.lines)}
    />
  );
}

/** On a phone the workbench covers the composer: what is quoted and not sent, and Send. With something
 *  begun in the composer it is the way back to it instead: what can't be seen here never goes with them. */
export function LineFoot({ task, onBack, onSent }: { task: Task; onBack: () => void; onSent: () => void }) {
  const n = A.lineQuotes.get(task.id)?.length ?? 0;
  if (!n) return null;
  const begun = !!A.taskDrafts.get(task.id)?.trim() || !!A.picks.get(task.id)?.length || !!A.previewPoints.get(task.id)?.length;
  return (
    <div class="line-foot">
      <span>{t("lines.unsent", n)}</span>
      <Btn kind="primary" size="sm" label={t(begun ? "lines.back" : "lines.send")} onClick={() => (begun ? onBack() : sendLines(task) && onSent())} />
    </div>
  );
}
