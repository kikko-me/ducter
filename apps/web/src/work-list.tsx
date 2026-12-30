// A task with many things in it (design/one-work.md §13): one line on top of its talk (how far it is, what is
// worked on), the list beside the talk as the panel's first page, and the few lines the talk says of it. A
// task without a list draws nothing here. The home sorts and orders it; nothing is worked out on a client.
import type { AgreedLine, AgreedMark, AgreedPage, ListSaid, TaskListItem, TaskListLine } from "@ducter/protocol";
import { isMade } from "@ducter/protocol/src/pieces.ts";
import { A } from "./app.ts";
import { Btn, Fold, ListLineRow, MarkRow, MoreButton, PageLine, SectionHead, TextBox } from "./controls.tsx";
import { spoken } from "./format.ts";
import { Menu, MenuItem } from "./menu.tsx";
import { goToTurn } from "./transcript.tsx";
import { RowMark } from "./row.tsx";
import { type RowSign } from "./row-says.ts";
import { type Task } from "./store.ts";
import { listPage, toggleBench } from "./workbench.tsx";
import { useRef, useState } from "preact/hooks";

const t = (k: string, ...a: unknown[]) => A.L.t(k, ...a);
const named = (names: string[]) => names.join(t("list.sep"));

/** What is finished as a person says it. A home from before counts only what somebody checked. */
const madeOf = (l: Pick<TaskListLine, "done" | "made">) => l.made ?? l.done;
/** What nobody has finished yet. */
export const leftOf = (l: Pick<TaskListLine, "done" | "left" | "made">) => l.done + l.left - madeOf(l);
/** 做好 10 样，还剩 18 样. */
export function listLead(l: Pick<TaskListLine, "done" | "left" | "made" | "begun" | "given">): string {
  const [all, left] = [l.done + l.left, leftOf(l)];
  if (left && l.given) return t("pieces.part", madeOf(l), left);
  if (left) return !madeOf(l) && l.begun ? t("pieces.begun", l.begun, all) : t("pieces.line", madeOf(l), left);
  return l.given && l.left ? t("pieces.given") : all === 1 ? t("pieces.over.one") : t("pieces.over", all);
}
/** What it is on, or why nothing moves. */
export function listNow(l: TaskListLine): string {
  if (A.status === "offline") return t("pieces.offline");
  if (l.rest === "over") return "";
  if (l.rest !== "working" && l.rest !== "waiting") return t(`pieces.${l.rest}`);
  return l.now.length ? t("pieces.now", named(l.now)) : t(l.rest === "waiting" ? "pieces.waiting" : "pieces.working");
}
/** Somebody is at it this moment, as far as anybody can tell: only then does anything wear the color of work. */
const moves = (l: Pick<TaskListLine, "rest">) => A.status !== "offline" && (l.rest === "working" || l.rest === "waiting");
const signOf = (l: TaskListLine): RowSign | "held" => (A.status === "offline" && ["working", "waiting"].includes(l.rest) ? "held" : l.rest === "asked" ? "needs" : l.rest === "over" ? "done" : l.rest === "held" ? "stopped" : l.rest === "stopped" ? "held" : l.rest === "working" ? "working" : "waiting");

/** The line on top of the talk. `open`: the list isn't beside it, so a tap opens it. */
export function ListLine({ task, onOpen }: { task: Task; onOpen?: () => void }) {
  const l = task.card?.list;
  if (!l) return null;
  // The list has the same numbers a moment sooner or later than the row: the newer whole list wins.
  const v = A.S.lists.get(task.id);
  const at = v ? { done: v.done, left: v.left, ...(v.made ? { made: v.made } : {}), ...(v.begun ? { begun: v.begun } : {}), now: v.items.filter((i) => i.at === "now" && i.state !== "made").map((i) => i.name).slice(0, 3), rest: v.rest, ...(v.given ? { given: true as const } : {}) } : l;
  // Beside its open list the line is short while the work goes on: the list says what is worked on.
  const [lead, sub] = [listLead(at), !onOpen && at.rest === "working" && at.now.length > 0 && A.status !== "offline" ? "" : listNow(at)];
  const made = madeOf(at);
  // Begun, on the wire, holds what is made and not checked too.
  const under = !moves(at) ? 0 : Math.max(0, at.done + (at.begun ?? 0) - made);
  return <ListLineRow mark={<RowMark k={at.given && leftOf(at) ? "held" : signOf(at)} />} lead={lead} sub={sub} done={made} now={under} total={at.done + at.left} act={asksAll(at) && <ForAll taskId={task.id} l={at} />} open={onOpen && { label: t("pieces.show"), about: spoken(A.L, lead, sub, t("pieces.show")), go: onOpen }} />;
}

/** Handed over, or at rest with things left and nothing that brings it on: their one tap. */
const asksAll = (l: Pick<TaskListLine, "rest" | "given" | "done" | "left" | "made">) => !!l.given || (l.rest === "stopped" && leftOf(l) > 0);
/** The one place that asks for all of it: what was made is good; or, with some of it not done, those are to be done. */
const ForAll = ({ taskId, l }: { taskId: string; l: Pick<TaskListLine, "done" | "left" | "made"> }) => ((op) => <Btn kind="primary" size="sm" label={t(op === "rest" ? "pieces.rest" : "pieces.all.good")} disabled={A.status === "offline"} onClick={() => A.send({ t: "task_list_act", taskId, op })} />)(leftOf(l) ? "rest" as const : "good" as const);

const proofWords = (i: TaskListItem) => (i.proof?.kind === "merged" ? t("pieces.proof.merged") : i.proof?.kind !== "check" ? t("pieces.proof.person") : i.proof.who ? t("pieces.proof.by", i.proof.who) : t("pieces.proof.check"));
/** Its one line: who saw it, what is tried now, or what it waits for. Not begun, the heading over it has said it all. */
export function itemLine(i: TaskListItem, v?: { alone?: true; given?: true }): string {
  if (i.at === "done") return i.changed ? t("pieces.changed.done") : i.proof?.kind === "person" ? "" : proofWords(i); // their own yes needs no telling, eight times over
  // Finished: it asks for nothing. Whether somebody still looks is a fact beside it.
  if (isMade(i)) return i.checking ? t("pieces.checking") : i.changed ? t("pieces.changed") : v?.alone || v?.given ? "" : t("pieces.made");
  // Its maker is through and this was not done: why, when it said so. Nothing is tried now.
  if (v?.given) return i.note ?? (i.unsure ? t("pieces.unsure") : "");
  if (i.state === "failed") return i.note ? t("pieces.failed.why", i.note) : t("pieces.failed");
  if (i.note) return i.note;
  if (i.unsure) return t("pieces.unsure");
  if (i.state === "open") return i.after?.length ? t("pieces.after", i.after.join(t("list.sep"))) : "";
  return ""; // under way: its heading has said it
}
const markOf = (i: TaskListItem, given?: true): RowSign | "held" => (isMade(i) ? "done" : i.state === "failed" ? "failed" : i.at !== "now" || given || A.status === "offline" ? "held" : "working");

function Thing({ taskId, i, quiet }: { taskId: string; i: TaskListItem; quiet?: boolean }) {
  const [open, setOpen] = useState(false);
  const act = (op: "good" | "again") => A.send({ t: "task_list_act", taskId, op, id: i.id });
  // Their word closes what is said to be finished; while another AI looks there is nothing for them to decide.
  const theirs = i.at !== "done" && !i.checking && (i.state === "made" || !!i.unsure);
  const by = i.proof?.by && A.S.tasks.has(i.proof.by) ? i.proof.by : undefined;
  return (
    <MarkRow mark={<RowMark k={markOf(i, A.S.lists.get(taskId)?.given)} />} title={i.name} line={itemLine(i, A.S.lists.get(taskId))} quiet={quiet} open={open} onClick={() => setOpen(!open)}>
      {i.done && (
        <p>
          <small>{t("pieces.need")}</small>
          {i.done}
        </p>
      )}
      <div class="btns">
        {i.at !== "done" && A.S.lists.get(taskId)?.agreed && <Btn kind="secondary" size="sm" label={t("piece.talk")} about={i.name} onClick={() => talkTo(taskId, i.makers?.find((m) => m !== taskId && A.S.tasks.has(m)), i)} />}
        {by && <Btn kind="secondary" size="sm" label={t("pieces.see")} about={i.name} onClick={() => A.go({ name: "task", id: by })} />}
        {theirs && <Btn kind="secondary" size="sm" label={t("pieces.good")} about={i.name} onClick={() => act("good")} />}
        {(theirs || i.at === "done") && <Btn kind="secondary" size="sm" label={t("pieces.again")} about={i.name} onClick={() => act("again")} />}
      </div>
    </MarkRow>
  );
}

/** What moved since they last had it open. */
export const sinceWords = (s: { done: number; begun: number }): string => (s.done && s.begun ? t("pieces.since.both", s.done, s.begun) : s.done ? t("pieces.since.done", s.done) : t("pieces.since.begun", s.begun));
/** How many of the next and of the finished things stand open; the rest is one fold. All handed over, more of them do. */
const NEXT = 4;
const MADE = 3;
const MADE_ALL = 8;
export function ListPage({ task }: { task: Task }) {
  const v = A.S.lists.get(task.id);
  if (!v) return <p class="bench-note quiet">{t("task.loading")}</p>;
  const of = (at: TaskListItem["at"]) => v.items.filter((i) => i.at === at && !isMade(i) && !v.given);
  const rows = (is: TaskListItem[], quiet?: boolean) => is.map((i) => <Thing key={i.id} taskId={task.id} i={i} quiet={quiet} />);
  // One left over is shown, not folded.
  const cut = (is: TaskListItem[], n: number): [TaskListItem[], TaskListItem[]] => (is.length > n + 1 ? [is.slice(0, n), is.slice(n)] : [is, []]);
  const [now, begun, [next, later], [made, before]] = [of("now"), of("begun"), cut(of("next"), NEXT), cut(v.items.filter(isMade), v.rest === "over" ? MADE_ALL : MADE)];
  const [not, others] = cut(v.items.filter((i) => v.given && !isMade(i)), MADE_ALL);
  const forAll = v.given && <ForAll taskId={task.id} l={v} />;
  return (
    <div class="work-list">
      {v.since && <p class="bench-note quiet">{sinceWords(v.since)}</p>}
      {v.agreed && <Agreed taskId={task.id} page={v.agreed} />}
      {now.length > 0 && <Part label={t("pieces.sec.now")}>{rows(now)}</Part>}
      {begun.length > 0 && <Part label={t("pieces.sec.begun")}>{rows(begun)}</Part>}
      {not.length > 0 && (
        <Part label={t("pieces.sec.not")} end={forAll}>
          {rows(not, true)}
          {others.length > 0 && <Fold title={t("pieces.done.more", others.length)}>{rows(others, true)}</Fold>}
        </Part>
      )}
      {made.length > 0 && (
        <Part label={t("pieces.sec.made")} end={!not.length && forAll}>
          {rows(made, true)}
          {before.length > 0 && <Fold title={t("pieces.done.more", before.length)}>{rows(before, true)}</Fold>}
        </Part>
      )}
      {next.length > 0 && (
        <Part label={t("pieces.sec.next")}>
          {rows(next, true)}
          {later.length > 0 && <Fold title={t("pieces.next.more", later.length)}>{rows(later, true)}</Fold>}
        </Part>
      )}
    </div>
  );
}
/** Past this many lines the page folds: it stands on top of the list, and the list is to be seen. */
const LINES = 8;
type Edit = { id?: string; text: string };
/** A line being changed, by task: it outlives the row it began in, for another device may change that line meanwhile. */
const edits = new Map<string, Edit>();
function Agreed({ taskId, page }: { taskId: string; page: AgreedPage }) {
  const [, redraw] = useState(0);
  const edit = edits.get(taskId);
  const away = A.status === "offline";
  const set = (e: Edit | undefined) => (e ? edits.set(taskId, e) : edits.delete(taskId), redraw((n) => n + 1));
  const send = (op: "edit" | "yes" | "no" | "both", id?: string, text?: string) => A.send({ t: "task_agreed", taskId, op, ...(id ? { id } : {}), ...(text !== undefined ? { text } : {}), clientId: A.cid("a") });
  const focus = (id: string) => requestAnimationFrame(() => ((el) => (el?.querySelector("button") ?? el)?.focus({ preventScroll: true }))(document.getElementById(`pl-${id}`)));
  const close = () => (set(undefined), focus(edit?.id ?? "add"));
  const save = () => {
    if (!edit || away) return;
    const was = page.lines.find((l) => l.id === edit.id)?.text;
    if (edit.text.trim() && edit.text.trim() !== was) send("edit", edit.id, edit.text.trim());
    close();
  };
  const editor = (l?: AgreedLine, moved?: boolean) => (
    <div
      class="pline-in"
      role="group"
      onKeyDown={(e) => {
        if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), close();
        if (e.key === "Enter" && e.target instanceof HTMLTextAreaElement && !e.isComposing) e.preventDefault(), save();
      }}
      ref={(el) => {
        const box = el?.querySelector("textarea");
        if (el && box && !el.contains(document.activeElement)) box.focus({ preventScroll: true }), box.setSelectionRange(box.value.length, box.value.length);
      }}
    >
      <TextBox value={edit!.text} label={t(edit!.id ? "agreed.edit" : "agreed.add")} onInput={(text) => set({ ...edit!, text })} />
      {moved && <small>{t("agreed.moved")}</small>}
      {l?.was?.map((w) => <small key={w.seq}>{t("agreed.was", w.text)}</small>)}
      <div class="btns">
        <Btn kind="primary" size="sm" label={t("agreed.save")} disabled={away || !edit!.text.trim()} onClick={save} />
        <Btn kind="text" size="sm" label={t("agreed.cancel")} onClick={close} />
        {l && <LineMore l={l} away={away} onSeen={() => (set(undefined), seeSaid(taskId, l.seq))} onOff={() => (send("edit", l.id), set(undefined))} />}
      </div>
    </div>
  );
  // The other one of the same question goes; what they keep stays theirs.
  const twins = (l: AgreedLine) => page.lines.filter((x) => x.both && x.both === l.both);
  const keep = (l: AgreedLine) => twins(l).forEach((x) => x.id !== l.id && send("edit", x.id));
  const unsure = (l: AgreedLine) => (
    <>
      {t("agreed.unsure")}
      {!away && <Btn kind="text" size="sm" flush label={t("agreed.keep.both")} onClick={() => send("both", l.both)} />}
    </>
  );
  const line = (l: AgreedLine) => (
    <PageLine key={l.id} id={`pl-${l.id}`} text={l.text} about={t("agreed.edit")} open={edit?.id === l.id} onClick={() => set({ id: l.id, text: l.text })} note={l.both && twins(l).at(-1)?.id === l.id ? (l.unsure ? unsure(l) : t("agreed.both")) : l.about ? t("agreed.only", l.about) : undefined} end={l.both && !away ? <Btn kind="secondary" size="sm" label={t("agreed.keep")} about={l.text} onClick={() => keep(l)} /> : undefined}>
      {edit?.id === l.id && editor(l)}
    </PageLine>
  );
  const lost = !!edit?.id && !page.lines.some((l) => l.id === edit.id);
  const cut = openLines(page.lines);
  const more = page.lines.filter((l) => !cut.includes(l));
  const r = page.readers;
  const foot = away ? t("pieces.offline") : page.unread ? t("agreed.unread") : r && page.changed ? (r.read < r.at ? t("agreed.read.not", r.at - r.read) : r.at === 1 ? t("agreed.read.one") : t("agreed.read.all", r.at)) : t("agreed.foot");
  return (
    <section>
      <SectionHead label={t("agreed.sec")} />
      <div class="things agreed">
        {!page.lines.length && !edit && <p class="agreed-none">{t("agreed.none")}</p>}
        {more.length > 0 && <Fold title={t("agreed.more", more.length)}>{more.map(line)}</Fold>}
        {cut.map(line)}
        {edit && (lost || !edit.id) && <div class="pline open">{editor(undefined, lost)}</div>}
        <div class="agreed-foot">
          <small role="status">{foot}</small>
          {!edit && !away && (
            <span id="pl-add">
              <Btn kind="text" size="sm" flush label={t("agreed.add")} onClick={() => set({ text: "" })} />
            </span>
          )}
        </div>
        {page.asks?.map((a) => (
          <div class="agreed-ask" key={a.id}>
            <small>{t("agreed.ask", A.nameOf(A.S.tasks.get(taskId)?.card?.persona))}</small>
            <p>{a.text}</p>
            {a.over?.map((id) => page.lines.find((l) => l.id === id)).map((l) => l && <small key={l.id}>{t("agreed.ask.over", l.text)}</small>)}
            <div class="btns">
              <Btn kind="secondary" size="sm" label={t("agreed.yes")} about={a.text} disabled={away} onClick={() => send("yes", a.id)} />
              <Btn kind="text" size="sm" label={t("agreed.no")} about={a.text} disabled={away} onClick={() => send("no", a.id)} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
/** The lines that aren't folded. What was said last matters most, so the fold holds the earliest; and never two lines that wait for the person. */
export function openLines(lines: AgreedLine[]): AgreedLine[] {
  if (lines.length <= LINES + 1) return lines;
  const newest = new Set([...lines].sort((a, b) => b.seq - a.seq).slice(0, LINES));
  return lines.filter((l) => newest.has(l) || l.both);
}
/** The rest of what can be done with a line, under the one ⋯: seldom wanted, and never beside Save. */
function LineMore({ l, away, onSeen, onOff }: { l: AgreedLine; away: boolean; onSeen: () => void; onOff: () => void }) {
  const [open, setOpen] = useState(false);
  const at = useRef<HTMLSpanElement>(null);
  const label = t("agreed.acts");
  return (
    <span class="pline-more" ref={at}>
      <MoreButton label={label} open={open} onClick={() => setOpen(!open)} />
      {open && (
        <Menu class="pmenu" label={label} anchor={at} onClose={() => setOpen(false)}>
          <MenuItem onClick={onSeen}>{t("agreed.seen")}</MenuItem>
          {!away && <MenuItem onClick={onOff}>{t("agreed.off")}</MenuItem>}
        </Menu>
      )}
    </span>
  );
}
/** In the talk: what they did on the page, as one small thing: the old line struck, the new one under it. */
export function AgreedSays({ mark, text }: { mark: AgreedMark; text: string }) {
  return (
    <div class="you-agreed">
      <small>{t(mark.off ? "agreed.did.off" : mark.yes ? "agreed.did.yes" : mark.was ? "agreed.did.edit" : "agreed.did.add")}</small>
      {mark.was && !mark.yes && <s aria-label={t("agreed.was", mark.was)}>{mark.was}</s>}
      {text && <p>{text}</p>}
    </div>
  );
}
/** The list is a sheet over the talk (a phone, a narrow window). */
const coversTalk = () => !!document.querySelector(".bench.by-box");
/** Where they said it, in the talk: on a phone the list steps aside for it. */
function seeSaid(taskId: string, seq: number) {
  const go = () => goToTurn(taskId, seq, true);
  if (coversTalk()) toggleBench(taskId, false), setTimeout(go, 260);
  else go();
}
/** What they say next is for the one making this: its own task when it has one, else the box here, with its name on it. */
function talkTo(taskId: string, own: string | undefined, i: TaskListItem) {
  if (own) return A.go({ name: "task", id: own });
  A.about.set(taskId, { id: i.id, name: i.name });
  if (coversTalk()) toggleBench(taskId, false);
  A.changed();
  requestAnimationFrame(() => document.getElementById("composer-task")?.focus());
}

listPage.draw = (task) => <ListPage task={task} />;
const Part = ({ label, end, children }: { label: string; end?: preact.ComponentChildren; children: preact.ComponentChildren }) => (
  <section>
    <SectionHead label={label} end={end || undefined} />
    <div class="things">{children}</div>
  </section>
);

/** What the talk says of the list, in the partner's words. */
export function listSaidWords(s: ListSaid): string {
  if (s.say === "list") return t("pieces.said.list", s.n);
  if (s.say === "off") return t("pieces.said.off");
  const back = (names: string[]) => t("pieces.said.back", named(names));
  if (s.say === "grew") {
    const grew = t("pieces.said.grew", s.names.length, named(s.names));
    return s.back ? t("pieces.said.both", grew, back(s.back)) : grew;
  }
  if (s.say === "back") return s.yours ? t("pieces.said.yours", named(s.names)) : back(s.names);
  if (s.say === "changed" || s.say === "dropped") return t(`pieces.said.${s.say}`, named(s.names));
  return t("pieces.said.theirs", named(s.names));
}
export function ListSays({ task, s, at }: { task: Task; s: ListSaid; at: string }) {
  // The way back stands beside what happened, while it still can be taken back.
  const act = s.say === "list" && task.card?.list ? "off" : s.say === "off" && !task.card?.list ? "on" : undefined;
  return (
    <div class="list-says">
      <span>{listSaidWords(s)}</span>
      {act && <Btn kind="text" size="sm" flush label={t(`pieces.${act}`)} onClick={() => A.send({ t: "task_list_act", taskId: task.id, op: act })} />}
      {at && !act && <time>{at}</time>}
    </div>
  );
}
