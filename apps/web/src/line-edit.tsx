// D1285: 直接改 / a small edit in place (design/workbench.md). E on a line of a task's change, or 直接改 in its note box,
// opens the line to type in; ⌘Return saves it into the task's own working copy, Esc closes. The task isn't woken. The
// file's lines stand still while the box is open. What the task wrote elsewhere stays; on the same lines the person
// chooses. Nothing is called saved until the computer that holds the file has said so.
import type { PatchLine } from "@ducter/protocol";
import type { WbAnswer, WbEdit, WbError } from "@ducter/protocol/src/workbench.ts";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { A } from "./app.ts";
import { Btn, TextBox } from "./controls.tsx";
import { clashed, drafts, findAgain, keepEdits, linesIn, newText, onlyThis, rowsAt, typed, typedOn, unsavedEdits, type LineEdit, type SavedEdit } from "./edits-kept.ts";
import type { Spot } from "./file-edit.ts";
import { haptic } from "./native.ts";
import { attention, type Task } from "./store.ts";
import { ask } from "./workbench-ask.ts";
import { revealFile } from "./changes-page.tsx";
import { dataOf, loadChanges, loadDiff, openBenchAt, split } from "./workbench.tsx";

const t = (k: string, ...a: unknown[]) => A.L.t(k, ...a);
type Edited = Extract<WbAnswer, { op: "edit" }>;
type Read = Extract<WbAnswer, { op: "read" }>;

const saved = new Map<string, SavedEdit[]>();
const of = (id: string) => drafts.get(id) ?? [];
let n = 0;

const put = (id: string, list: LineEdit[]) => {
  if (list.length) drafts.set(id, list);
  else drafts.delete(id);
  keepEdits(drafts);
  // What stopped a merge is over with it.
  const task = A.S.tasks.get(id);
  if (task?.acted?.refusal?.code.startsWith("edit_unsaved") && !unsavedEdits(id).length) task.acted = undefined;
};
const drop = (task: Task, e: LineEdit) => put(task.id, of(task.id).filter((x) => x !== e));

/** The box that is open in this file: its lines are neither read again nor given back meanwhile. */
export const boxIn = (taskId: string, path: string) => of(taskId).some((e) => e.path === path && !e.shut);

/** Whether a line of this task's change can be typed in: its computer can, and the work isn't in already. */
export const canEdit = (task: Task) => !!dataOf(task.id).changes?.editable && !task.acting && task.card?.integrated?.act !== "merge" && !["dropped", "superseded"].includes(attention(task));

/** Asks now, or says at once that the home can't be reached: a save never waits unsaid for a link to come back. */
export const tell: typeof ask = (id, req) => (A.status === "connected" ? ask(id, req) : Promise.reject({ error: "home" }));
export const wrong = (e: unknown) => {
  const x = e as { error?: WbError | "home"; message?: string };
  if (x.error === "home") return t("edit.err.home");
  if (x.error === "offline") return t("edit.err.offline");
  if (x.error === "failed" && x.message === "timeout") return t("edit.err.quiet");
  if (x.error && ["missing", "too_big", "binary", "busy", "merging"].includes(x.error)) return t(`edit.err.${x.error}`);
  return x.error === "unsupported" || x.error === "conflict" ? t("wb.err.unsupported") : t("edit.err.failed");
};
const read = async (task: Task, path: string) => {
  const a = (await tell(task.id, { op: "read", path })) as Read;
  if (a.text === undefined) throw { error: a.tooBig ? "too_big" : "binary" };
  return a.text;
};
/** A file they had seen, changed by their own hand only, is still seen: they wrote it. Read before the save. */
const sawIt = (task: Task, path: string) => {
  const d = dataOf(task.id), l = d.changes?.look, f = d.changes?.files.find((x) => x.path === path);
  return !!f?.version && (d.saw.get(path) === f.version || (!!l && ![...l.changed, ...l.fresh, ...l.unseen].includes(path)));
};
const stillSeen = async (task: Task, path: string, version: string) => {
  const d = dataOf(task.id);
  if (!d.visit || d.keepsSeen === false) return;
  try {
    const a = (await tell(task.id, { op: "seen", visit: d.visit, files: [{ path, version }] })) as Extract<WbAnswer, { op: "seen" }>;
    if (a.kept.includes(path)) d.saw.set(path, version), d.toldSeen.set(path, version);
  } catch {
    // Not kept: it is only shown to them once more.
  }
};
/** The keyboard goes back to the lines, where it was in them. */
const back = (path: string) => requestAnimationFrame(() => {
  const at = document.activeElement;
  if (at && at !== document.body) return;
  [...document.querySelectorAll<HTMLElement>(".wb-changes [data-file]")].find((x) => x.dataset.file === path)?.querySelector<HTMLElement>(".code")?.focus({ preventScroll: true });
});
/** The file's lines as they are now, before what stood over them goes. */
const again = async (task: Task, path: string) => {
  const d = dataOf(task.id);
  await loadDiff(task, path, !!d.since && !!d.changes?.look?.changed.includes(path));
};

export async function openEdit(task: Task, path: string, got: { from: number; to: number; text: string }) {
  if (!canEdit(task)) return;
  const had = of(task.id).find((e) => e.path === path && !e.lost && (e.at ?? e).from === got.from && (e.at ?? e).to === got.to);
  if (had) return reopen(task, had);
  let was: string;
  try {
    was = await read(task, path);
  } catch (e) {
    return A.toast(t(`wb.err.${(e as { error?: string }).error?.replace("home", "offline") ?? "generic"}`).replace("%s", ""));
  }
  // The task wrote there a moment ago: what they pointed at isn't what is in the file.
  if (linesIn(was, got.from, got.to) !== got.text) {
    A.toast(t("edit.moved"));
    return void again(task, path);
  }
  for (const e of of(task.id)) if (!e.shut) close(task, e);
  noNote(task, path, got.from, got.to);
  put(task.id, [...of(task.id), { id: `e${Date.now().toString(36)}${++n}`, path, from: got.from, to: got.to, was, before: got.text, text: got.text, at: { from: got.from, to: got.to } }]);
  A.openLineNote(undefined);
}
/** To what was typed and isn't saved, where it stands. */
export function goUnsaved(task: Task) {
  const e = of(task.id).find(typed);
  openBenchAt(task, "changes");
  if (!e) return;
  if (e.shut) reopen(task, e);
  revealFile(task, e.path);
  A.changed();
}
/** A note on those lines that says nothing goes as they are opened to type in; one with words stays. */
function noNote(task: Task, path: string, from: number, to: number) {
  for (const q of A.lineQuotes.get(task.id) ?? []) if (!q.note?.trim() && q.lines.path === path && q.lines.side === "new" && q.lines.from <= to && q.lines.to >= from) A.removeLines(task.id, q.id);
}
function reopen(task: Task, e: LineEdit) {
  noNote(task, e.path, (e.at ?? e).from, (e.at ?? e).to);
  for (const x of of(task.id)) if (x !== e && !x.shut) close(task, x);
  delete e.shut;
  A.openLineNote(undefined);
}
/** Closed: what was typed is still here, and says it isn't saved; nothing typed leaves nothing. */
function close(task: Task, e: LineEdit) {
  if (typed(e)) (e.shut = true), delete e.err, keepEdits(drafts);
  else drop(task, e);
  dataOf(task.id).got.delete(e.path);
  A.changed();
}

async function save(task: Task, e: LineEdit, over?: LineEdit["clash"]) {
  if (e.saving) return;
  if (!over && !typed(e)) return close(task, e);
  if (e.was === undefined && !over) return;
  e.saving = true;
  delete e.err;
  A.changed();
  const had = sawIt(task, e.path), id = e.id, before = e.before, sent = newText(e);
  try {
    const a = (await tell(task.id, over ? { op: "edit", path: e.path, was: over.text, from: over.from, to: over.to, text: over.yours, id: e.id } : { op: "edit", path: e.path, was: e.was!, from: e.from, to: e.to, text: sent, id: e.id })) as Edited;
    if (!a.saved) clashed(e, a, `e${Date.now().toString(36)}${++n}`);
    else {
      haptic("light");
      if (had && !over && onlyThis(e.was!, e.from, e.to, sent, a.text)) await stillSeen(task, e.path, a.version);
      await again(task, e.path);
      // Typed on while it was on its way: that stays in the box, and isn't saved.
      if (of(task.id).includes(e) && !over && typedOn(e, sent, a, `e${Date.now().toString(36)}${++n}`)) keepEdits(drafts);
      else drop(task, e);
      saved.set(task.id, [...(saved.get(task.id) ?? []).filter((x) => x.id !== id), { id, path: e.path, from: a.from, to: a.to, file: a.text, before: over ? over.now : before }]);
      void loadChanges(task).then(() => back(e.path));
    }
  } catch (err) {
    e.err = wrong(err);
  }
  delete e.saving;
  A.changed();
}

async function undo(task: Task, s: SavedEdit) {
  if (s.undoing) return;
  s.undoing = true;
  delete s.err;
  A.changed();
  const had = sawIt(task, s.path);
  const gone = () => saved.set(task.id, (saved.get(task.id) ?? []).filter((x) => x !== s));
  try {
    const a = (await tell(task.id, { op: "edit", path: s.path, was: s.file, from: s.from, to: s.to, text: s.before, id: s.id, undo: true })) as Edited;
    if (a.saved && had && onlyThis(s.file, s.from, s.to, s.before, a.text)) await stillSeen(task, s.path, a.version);
    await again(task, s.path);
    // The task wrote on it since: theirs isn't there to take back. The page says that with both versions.
    gone();
    if (!a.saved) A.toast(t("edit.undo.over"));
    void loadChanges(task).then(() => back(s.path));
  } catch (err) {
    const code = (err as { error?: string }).error ?? "";
    s.err = t(["home", "offline"].includes(code) ? `edit.undo.${code}` : "edit.undo.failed");
  }
  delete s.undoing;
  A.changed();
}

/** The task wrote over a line of theirs: its version stays, or theirs is put back. */
async function settle(task: Task, e: WbEdit, mine: boolean) {
  try {
    if (!mine) await tell(task.id, { op: "edit_done", id: e.id });
    else {
      const was = await read(task, e.path);
      // It moved on between the page and the press: read again, nothing written.
      if (linesIn(was, e.from, e.to) !== e.now) return void (A.toast(t("edit.moved")), loadChanges(task));
      const a = (await tell(task.id, { op: "edit", path: e.path, was, from: e.from, to: e.to, text: e.text, id: `e${Date.now().toString(36)}${++n}` })) as Edited;
      if (!a.saved) return void (A.toast(t("edit.moved")), loadChanges(task));
      haptic("light");
      await again(task, e.path);
    }
    // Settled: what was said of it when it was saved is over with it.
    saved.set(task.id, (saved.get(task.id) ?? []).filter((x) => x.id !== e.id));
    await loadChanges(task);
    back(e.path);
  } catch (err) {
    A.toast(wrong(err));
  }
}

/** Where the drafts of a file stand once its lines were read again. */
async function place(task: Task, e: LineEdit) {
  try {
    if (e.was === undefined) {
      const file = await read(task, e.path), at = findAgain(file, e);
      if (!at) e.lost = true;
      else (e.was = file), (e.from = at.from), (e.to = at.to), (e.at = at), delete e.lost;
      return A.changed();
    }
    const a = (await tell(task.id, { op: "edit_look", path: e.path, was: e.was, from: e.from, to: e.to, text: newText(e) })) as Edited;
    const moved = a.now !== undefined ? "here" : a.text !== e.was ? "elsewhere" : undefined;
    // The open box's lines stay where they are drawn.
    if (e.shut) e.at = { from: a.from, to: a.to };
    if (moved) e.moved = moved;
    else delete e.moved;
    A.changed();
  } catch {
    // Away, or the file is gone: said when they save.
  }
}

export const clashSaid = (now: string | null) => t(now === null ? "edit.clash.gone" : now.includes("\n") ? "edit.clash.n" : "edit.clash");

const Code = ({ text }: { text: string }) => <pre class="line-edit-code">{text || " "}</pre>;

/** The same with its line numbers, and the lines beside it, quieter. */
const Lines = ({ text, from, above, below }: { text: string | null } & Spot) => (
  <pre class="line-edit-code numbered">
    {[above && { ...above, near: true }, ...(text === null ? [] : text.split("\n").map((l, i) => ({ n: from + i, text: l, near: false }))), below && { ...below, near: true }].map((l) => l && (
      <span key={`${l.near}${l.n}`} class={l.near ? "near" : undefined}>
        <i>{l.n}</i>
        <span>{l.text || " "}</span>
      </span>
    ))}
  </pre>
);

/** `at`: it stands alone, not among its file's lines, so it says where it is. */
export function Both({ said, now, yours, at, busy, err, onTheirs, onMine, focus }: { at?: Spot; said: string; now: string | null; yours: string | null; busy?: boolean; err?: string; onTheirs: () => void; onMine: () => void; focus?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus) box.current?.querySelector<HTMLElement>(".btn.primary")?.focus({ preventScroll: true });
  }, [focus]);
  return (
    <div class="line-edit-both" role="group" aria-label={said} ref={box}>
      <p>{said}</p>
      {at ? <Lines text={now} {...at} /> : now !== null && <Code text={now} />}
      <p>{t(yours === null ? "edit.yours.none" : "edit.yours")}</p>
      {yours !== null && (at ? <Lines text={yours} from={at.from} /> : <Code text={yours} />)}
      <div class="line-edit-foot">
        <span role="status">{err}</span>
        <div class="line-edit-acts">
          <Btn kind="secondary" size="sm" label={t("edit.use.its")} disabled={busy} onClick={onTheirs} />
          <Btn kind="primary" size="sm" label={t("edit.use.mine")} busy={busy} onClick={onMine} />
        </div>
      </div>
    </div>
  );
}

function EditBox({ task, e, lines }: { task: Task; e: LineEdit; lines: number }) {
  const d = dataOf(task.id);
  const box = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(e.text);
  const timer = useRef(0);
  useEffect(() => {
    const el = box.current?.querySelector("textarea");
    if (el && !e.clash) el.focus({ preventScroll: true }), el.setSelectionRange(el.value.length, el.value.length), box.current!.scrollIntoView({ block: "nearest" });
    return () => (clearTimeout(timer.current), keepEdits(drafts));
  }, [e.box ?? e.id, !!e.clash]);
  // The task went on: whether it wrote in this file, and where.
  useEffect(() => void place(task, e), [d.seq]);
  const leave = () => {
    const code = box.current?.closest<HTMLElement>(".code");
    close(task, e);
    code?.focus({ preventScroll: true });
  };
  const keys = (ev: KeyboardEvent) => {
    if (ev.isComposing || ev.keyCode === 229) return; // an IME's Enter and Esc are its own
    const mod = ev.metaKey || ev.ctrlKey;
    if (mod && (ev.key === "Enter" || ev.key.toLowerCase() === "s")) {
      ev.preventDefault(), ev.stopPropagation();
      if (!ev.repeat) void save(task, e);
    } else if (ev.key === "Escape") ev.preventDefault(), ev.stopPropagation(), leave();
    else if (ev.key === "Tab" && !ev.shiftKey && !mod && !ev.altKey) {
      ev.preventDefault();
      const el = ev.currentTarget as HTMLTextAreaElement;
      el.setRangeText(/^\t/m.test(e.before ?? "") ? "\t" : "  ", el.selectionStart, el.selectionEnd, "end");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };
  if (e.clash) {
    const c = e.clash;
    return (
      <div class="line-edit" ref={box} onKeyDown={(ev) => ev.key === "Escape" && (ev.preventDefault(), ev.stopPropagation(), delete e.clash, leave())}>
        <Both focus said={clashSaid(c.now)} now={c.now} yours={c.yours} busy={e.saving} err={e.err} onTheirs={() => (drop(task, e), again(task, e.path), A.changed())} onMine={() => void save(task, e, c)} />
      </div>
    );
  }
  return (
    <div class="line-edit" ref={box}>
      <TextBox
        class="line-edit-text"
        label={t(lines > 1 ? "edit.label.n" : "edit.label", e.from)}
        placeholder={t(lines > 1 ? "edit.empty.n" : "edit.empty")}
        rows={1}
        code
        value={text}
        onInput={(v) => {
          e.text = v;
          setText(v);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => keepEdits(drafts), 400);
        }}
        onKeyDown={keys}
      />
      <div class="line-edit-foot">
        <span role="status" class={e.err ? "bad" : undefined}>{e.err ?? (e.moved ? t(`edit.${e.moved}`) : "")}</span>
        <div class="line-edit-acts">
          <Btn kind="text" size="sm" label={t("wb.cancel")} onClick={leave} />
          <Btn kind="primary" size="sm" label={t(e.err ? "edit.again" : "wb.save")} busy={e.saving} onClick={() => void save(task, e)} />
        </div>
      </div>
    </div>
  );
}

const X = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" class="line-note-x" aria-label={label} title={label} onClick={onClick}>
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  </button>
);

/** Typed and not saved: said under its line until it is. */
function Unsaved({ task, e }: { task: Task; e: LineEdit }) {
  const d = dataOf(task.id);
  useEffect(() => void place(task, e), [d.seq]);
  return (
    <div class="line-edit-said">
      <b>{t(e.lost ? "edit.lost" : "edit.unsaved")}</b>
      <code>{e.text.split("\n").find((l) => l.trim())?.trim() || t("edit.yours.none")}</code>
      {!e.lost && canEdit(task) && <Btn kind="text" size="sm" label={t("edit.go.on")} onClick={() => reopen(task, e)} />}
      <X label={t("edit.drop")} onClick={() => (drop(task, e), A.changed())} />
    </div>
  );
}

function Saved({ task, s, out }: { task: Task; s: SavedEdit; out: boolean }) {
  return (
    <div class="line-edit-said" role="status">
      <span>{s.err ?? t(out ? "edit.saved.pr" : "edit.saved")}</span>
      <Btn kind="text" size="sm" label={t("edit.undo")} busy={s.undoing} onClick={() => void undo(task, s)} />
    </div>
  );
}

const Over = ({ task, e }: { task: Task; e: WbEdit }) => (
  <div class="line-edit over">
    <Both said={t(e.now === null ? "edit.over.gone" : "edit.over")} now={e.now ?? null} yours={e.text} onTheirs={() => void settle(task, e, false)} onMine={() => void settle(task, e, true)} />
  </div>
);

export interface Placed {
  key: string;
  /** Rows it stands in for. */
  rows?: [number, number];
  /** The row it stands under; -1: its line isn't in what is shown. */
  after: number;
  node: ComponentChildren;
}
/** What is written, or being written, by the person in this file, and where in its rows. */
export function editsIn(task: Task, path: string, rows: readonly PatchLine[]): Placed[] {
  const all = dataOf(task.id).changes?.edits ?? [];
  const out: Placed[] = [];
  for (const e of of(task.id)) {
    if (e.path !== path) continue;
    const at = e.lost || !e.at ? { after: -1 } : rowsAt(rows, e.at.from, e.at.to);
    const key = e.box ?? e.id;
    if (e.shut) out.push({ key, after: at.after, node: <Unsaved key={key} task={task} e={e} /> });
    else out.push({ key, ...at, node: <EditBox key={key} task={task} e={e} lines={e.to - e.from + 1} /> });
  }
  // The open box's file is shown as it was: what is known of it now is said once it is read again.
  if (boxIn(task.id, path)) return out;
  for (const e of all) if (e.path === path && e.now !== undefined) out.push({ key: `o${e.id}`, ...rowsAt(rows, e.from, e.to), node: <Over key={e.id} task={task} e={e} /> });
  for (const s of saved.get(task.id) ?? []) {
    const e = all.find((x) => x.id === s.id);
    if (s.path !== path || e?.now !== undefined) continue;
    out.push({ key: s.id, after: rowsAt(rows, e?.from ?? s.from, e?.to ?? s.to).after, node: <Saved key={s.id} task={task} s={s} out={!!e?.out} /> });
  }
  return out;
}

/** Theirs in files that aren't among the changes any more: said at the end, by name. */
export function LooseEdits({ task }: { task: Task }) {
  const files = new Set(dataOf(task.id).changes?.files.map((f) => f.path));
  const paths = [...new Set([...of(task.id), ...(dataOf(task.id).changes?.edits ?? []), ...(saved.get(task.id) ?? [])].map((e) => e.path))].filter((p) => !files.has(p));
  const got = paths.map((p) => ({ p, own: editsIn(task, p, []) })).filter((x) => x.own.length);
  if (!got.length) return null;
  return (
    <>
      {got.map(({ p, own }) => (
        <section key={p} class="fc line-edit-loose">
          <header class="fh">
            <span class="wb-path" title={p}>
              <span class="nm">{split(p)[1]}</span>
              <span class="dir">{split(p)[0].replace(/\/$/, "")}</span>
            </span>
          </header>
          {own.map((x) => x.node)}
        </section>
      ))}
    </>
  );
}

/** Left the page: what was saved is simply in the file from now on. */
export const leftChanges = (taskId: string) => void saved.delete(taskId);

/** Beside the end's buttons: what is said to be fine, or to be out for review, was so before their own edit. */
export function EditedSince({ task }: { task: Task }) {
  const c = dataOf(task.id).changes;
  const out = !!c?.out?.length;
  if (!c?.unchecked && !out) return null;
  // Each goes to the task as their own words, on their press only.
  const say = (key: string) => A.sayToTask(task.id, t(key));
  return (
    <div class="wb-edited">
      {c?.unchecked && (
        <p>
          <span>{t("edit.unchecked")}</span>
          <Btn kind="text" size="sm" label={t("edit.check")} onClick={() => say("edit.check.say")} />
        </p>
      )}
      {out && (
        <p>
          <span>{t("edit.out")}</span>
          <Btn kind="text" size="sm" label={t("edit.pr")} onClick={() => say("edit.pr.say")} />
        </p>
      )}
    </div>
  );
}
