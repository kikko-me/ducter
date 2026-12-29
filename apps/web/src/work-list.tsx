// A task with many things in it (design/one-work.md §13): one line on top of its talk (how far it is, what is
// worked on), the list beside the talk as the panel's first page, and the few lines the talk says of it. A
// task without a list draws nothing here. The home sorts and orders it; nothing is worked out on a client.
import type { ListSaid, TaskListItem, TaskListLine } from "@ducter/protocol";
import { A } from "./app.ts";
import { Btn, Fold, ListLineRow, MarkRow, SectionHead } from "./controls.tsx";
import { spoken } from "./format.ts";
import { dur } from "./transcript.tsx";
import { RowMark } from "./row.tsx";
import { type RowSign } from "./row-says.ts";
import { type Task } from "./store.ts";
import { listPage } from "./workbench.tsx";
import { useState } from "preact/hooks";

const t = (k: string, ...a: unknown[]) => A.L.t(k, ...a);
const named = (names: string[]) => names.join(t("list.sep"));

/** 做完 10，还剩 18. */
export const listLead = (l: Pick<TaskListLine, "done" | "left" | "begun">): string => (l.left && !l.done && l.begun ? t("pieces.begun", l.begun, l.left) : l.left ? t("pieces.line", l.done, l.left) : l.done === 1 ? t("pieces.over.one") : t("pieces.over", l.done));
/** What it is on, or why nothing moves. */
export function listNow(l: TaskListLine): string {
  if (A.status === "offline") return t("pieces.offline");
  if (l.rest === "over") return "";
  if (l.rest !== "working" && l.rest !== "waiting") return t(`pieces.${l.rest}`);
  return l.now.length ? t("pieces.now", named(l.now)) : t(l.rest === "waiting" ? "pieces.waiting" : "pieces.working");
}
const signOf = (l: TaskListLine): RowSign => (l.rest === "asked" ? "needs" : l.rest === "over" ? "done" : l.rest === "held" ? "stopped" : l.rest === "working" || l.rest === "stopped" ? "working" : "waiting");

/** The line on top of the talk. `open`: the list isn't beside it, so a tap opens it. */
export function ListLine({ task, onOpen }: { task: Task; onOpen?: () => void }) {
  const l = task.card?.list;
  if (!l) return null;
  // The list has the same numbers a moment sooner or later than the row: the newer whole list wins.
  const v = A.S.lists.get(task.id);
  const at = v ? { done: v.done, left: v.left, ...(v.begun ? { begun: v.begun } : {}), now: v.items.filter((i) => i.at === "now").map((i) => i.name).slice(0, 3), rest: v.rest } : l;
  // Beside its open list the line is short while the work goes on: the list says what is worked on.
  const [lead, sub] = [listLead(at), !onOpen && at.rest === "working" && at.now.length > 0 && A.status !== "offline" ? "" : listNow(at)];
  return <ListLineRow mark={<RowMark k={signOf(at)} />} lead={lead} sub={sub} done={at.done} now={at.begun ?? 0} total={at.done + at.left} open={onOpen && { label: t("pieces.show"), about: spoken(A.L, lead, sub, t("pieces.show")), go: onOpen }} />;
}

const proofWords = (i: TaskListItem) => (i.proof?.kind === "merged" ? t("pieces.proof.merged") : i.proof?.kind !== "check" ? t("pieces.proof.person") : i.proof.who ? t("pieces.proof.by", i.proof.who) : t("pieces.proof.check"));
/** Its one line: who saw it, what is tried now, or what it waits for. Not begun, the heading over it has said it all. */
export function itemLine(i: TaskListItem): string {
  if (i.at === "done") return i.changed ? t("pieces.changed.done") : proofWords(i);
  if (i.state === "failed") return i.note ? t("pieces.failed.why", i.note) : t("pieces.failed");
  if (i.note) return i.note;
  if (i.unsure) return t("pieces.unsure");
  if (i.changed && !i.checking) return t("pieces.changed");
  if (i.state === "made") return t(i.checking ? "pieces.checking" : "pieces.made");
  if (i.state === "open") return i.after?.length ? t("pieces.after", i.after.join(t("list.sep"))) : "";
  return ""; // under way: its heading has said it
}
const markOf = (i: TaskListItem): RowSign | "held" => (i.at === "done" ? "done" : i.state === "failed" ? "failed" : i.at === "next" ? "held" : i.at === "begun" && i.state === "made" ? "waiting" : "working");

function Thing({ taskId, i, quiet }: { taskId: string; i: TaskListItem; quiet?: boolean }) {
  const [open, setOpen] = useState(false);
  const act = (op: "good" | "again") => A.send({ t: "task_list_act", taskId, op, id: i.id });
  // Their word closes what is said to be finished; while another AI looks there is nothing for them to decide.
  const theirs = i.at !== "done" && !i.checking && (i.state === "made" || !!i.unsure);
  const by = i.proof?.by && A.S.tasks.has(i.proof.by) ? i.proof.by : undefined;
  return (
    <MarkRow mark={<RowMark k={markOf(i)} still={i.at === "begun"} />} title={i.name} line={itemLine(i)} quiet={quiet} open={open} onClick={() => setOpen(!open)}>
      {i.done && (
        <p>
          <small>{t("pieces.need")}</small>
          {i.done}
        </p>
      )}
      <div class="btns">
        {by && <Btn kind="secondary" size="sm" label={t("pieces.see")} about={i.name} onClick={() => A.go({ name: "task", id: by })} />}
        {theirs && <Btn kind="secondary" size="sm" label={t("pieces.good")} about={i.name} onClick={() => act("good")} />}
        {(theirs || i.at === "done") && <Btn kind="secondary" size="sm" label={t("pieces.again")} about={i.name} onClick={() => act("again")} />}
      </div>
    </MarkRow>
  );
}

/** What moved since they last had it open. */
export const sinceWords = (s: { done: number; begun: number }): string => (s.done && s.begun ? t("pieces.since.both", s.done, s.begun) : s.done ? t("pieces.since.done", s.done) : t("pieces.since.begun", s.begun));
/** How many of the next and of the done things stand open; the rest is one fold. */
const NEXT = 4;
const DONE = 2;
export function ListPage({ task }: { task: Task }) {
  const v = A.S.lists.get(task.id);
  if (!v) return <p class="bench-note quiet">{t("task.loading")}</p>;
  const of = (at: TaskListItem["at"]) => v.items.filter((i) => i.at === at);
  const rows = (is: TaskListItem[], quiet?: boolean) => is.map((i) => <Thing key={i.id} taskId={task.id} i={i} quiet={quiet} />);
  // One left over is shown, not folded.
  const cut = (is: TaskListItem[], n: number): [TaskListItem[], TaskListItem[]] => (is.length > n + 1 ? [is.slice(0, n), is.slice(n)] : [is, []]);
  const [now, begun, [next, later], [done, before]] = [of("now"), of("begun"), cut(of("next"), NEXT), cut(of("done"), DONE)];
  return (
    <div class="work-list">
      {v.since && <p class="bench-note quiet">{sinceWords(v.since)}</p>}
      {now.length > 0 && <Part label={t("pieces.sec.now")}>{rows(now)}</Part>}
      {begun.length > 0 && <Part label={t("pieces.sec.begun")}>{rows(begun)}</Part>}
      {next.length > 0 && (
        <Part label={t(A.status !== "offline" && ["working", "waiting"].includes(v.rest) ? "pieces.sec.next.auto" : "pieces.sec.next")}>
          {rows(next, true)}
          {later.length > 0 && <Fold title={t("pieces.next.more", later.length)}>{rows(later, true)}</Fold>}
        </Part>
      )}
      {done.length > 0 && (
        <Part label={t("pieces.sec.done")}>
          {rows(done, true)}
          {before.length > 0 && <Fold title={t("pieces.done.more", before.length)}>{rows(before, true)}</Fold>}
        </Part>
      )}
      {v.decided && (
        <div class="things">
          <Fold title={t("pieces.sec.said")}>
            <ul class="decided">
              {v.decided.map((d) => (
                <li key={d.at + d.text}>{d.text}</li>
              ))}
            </ul>
          </Fold>
        </div>
      )}
    </div>
  );
}
listPage.draw = (task) => <ListPage task={task} />;
const Part = ({ label, children }: { label: string; children: preact.ComponentChildren }) => (
  <section>
    <SectionHead label={label} />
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
  if (s.say === "renewed") return s.name ? t("pieces.said.renewed", s.name) : t("pieces.said.renewed.bare");
  if (s.say === "theirs") return t("pieces.said.theirs", named(s.names));
  return s.name ? t("pieces.said.again", dur(s.ms), s.name) : t("pieces.said.again.bare", dur(s.ms));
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
