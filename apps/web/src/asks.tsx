// D426: several things in one message, line by line under the person's own words: each thing in
// their words with its mark (the same tick, working bars, flag and cross On hand's groups draw),
// one quiet note of what came of it, and from four lines a count. Changes in place, never posts.
// A row opens the task that does it; D430: each line can be replied to on its own. Who does it (the agent) is never in the conversation; on a
// pointer device it shows quietly on hover, at the row's end (D426 (3)). The Mac draws the same
// (apps/desktop/internal/views/asks.go).
import type { AskLine, AsksBody } from "@ducter/protocol";
import { asksCount } from "@ducter/protocol";
import { DEFAULT_PARTNER } from "@ducter/protocol/src/partners.ts";
import { useRef, useState } from "preact/hooks";
import { A } from "./app.ts";
import { ChipButton } from "./controls.tsx";
import { harnessName } from "./format.ts";
import { HoverReply, replyKey, replyOfLine } from "./reply.tsx";
import { keepOfTask } from "./keep.tsx";
import { Menu, MenuHead, MenuItem, MenuSep } from "./menu.tsx";
import { harnessOf, title, type Task } from "./store.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** The line's mark: drawn, never a dot that means nothing (D69). */
export function AskMark({ state }: { state: AskLine["state"] }) {
  if (state === "working")
    return (
      <span class="amark s-working" aria-hidden="true">
        <span class="pulse">
          <i />
          <i />
          <i />
        </span>
      </span>
    );
  const path = state === "done" ? "M5 10.5l3.2 3.2L15 7" : state === "failed" ? "M6.5 6.5l7 7M13.5 6.5l-7 7" : "M10 5.5v5.5M10 14.2v.3";
  return (
    <span class={`amark s-${state}`} aria-hidden="true">
      <svg viewBox="0 0 20 20" width="18" height="18">
        <circle cx="10" cy="10" r="8.4" />
        <path d={path} fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </span>
  );
}

/** What the row says under its words: the task's note, else the state when it needs saying. */
export function askNote(l: AskLine): string {
  if (l.note) return l.note;
  if (l.state === "needs_you") return t("asks.needs");
  if (l.state === "failed") return t("asks.failed");
  return "";
}

/** The lines under one message: shown from two lines (one thing asked looks as it always did). */
export function AskLines({ a }: { a: AsksBody }) {
  if (a.lines.length < 2) return null;
  const count = asksCount(a.lines);
  return (
    <div class="asked" data-asks={a.msgSeq}>
      <ul>
        {a.lines.map((l, i) => {
          const task = l.taskId ? A.S.tasks.get(l.taskId) : undefined;
          const who = task ? harnessName(harnessOf(task)) : "";
          const note = askNote(l);
          // D430: 回复这一条 / Reply to this one: the pebble beside it, a long press or a right click.
          const rk = replyKey(replyOfLine(a.msgSeq, i, l.words));
          return (
            <li key={i} class={`asked-line s-${l.state}`} data-reply={rk}>
              <button type="button" class="ask-row" disabled={!l.taskId} aria-label={`${l.words}${note ? `: ${note}` : ""}`} onClick={() => l.taskId && A.openTaskPage(l.taskId)}>
                <AskMark state={l.state} />
                <span class="ask-text">
                  <span class="ask-words" dir="auto">
                    {l.words}
                  </span>
                  {note && (
                    <span class="ask-note" dir="auto">
                      {note}
                    </span>
                  )}
                </span>
                {who && (
                  <span class="ask-who" aria-hidden="true">
                    {who}
                  </span>
                )}
              </button>
              <HoverReply k={rk} />
            </li>
          );
        })}
      </ul>
      {count && <div class="asks-count">{t("asks.count", count.done, count.left)}</div>}
    </div>
  );
}

/** The other work a message could have been about: this partner's open or just finished, newest first. */
export function straightOthers(taskId: string | undefined): Task[] {
  const mine = taskId ? A.S.tasks.get(taskId) : undefined;
  const whose = mine ? A.taskPartner(mine) : (A.shownPartner()?.id ?? DEFAULT_PARTNER);
  const at = (x: Task) => Date.parse(x.card?.updatedAt ?? "") || 0;
  const since = Date.now() - 3 * 86_400_000;
  return [...A.S.tasks.values()]
    .filter((x) => x.id !== taskId && x.card && at(x) >= since && x.card.attention !== "failed" && x.card.attention !== "queued" && A.taskPartner(x) === whose && !keepOfTask(x.id))
    .sort((a, b) => at(b) - at(a))
    .slice(0, 5);
}

/** Whether the line shows: once answered, only the last of several messages to the same task keeps it, as a
 *  messaging app says Read under the newest one. One not answered yet always shows. */
export function straightShows(a: AsksBody): boolean {
  const l = a.lines.length === 1 ? a.lines[0]! : undefined;
  if (!l?.straight) return false;
  if (l.straight !== "answered") return true;
  const next = A.S.channel.slice(A.S.channel.findIndex((e) => e.firstSeq === a.msgSeq) + 1).find((e) => e.user)?.asks?.lines;
  return !(next?.length === 1 && next[0]!.straight && next[0]!.taskId === l.taskId);
}

/**
 * D1194: the one line under words that went straight to a task: its name, and until it answers whether it
 * has seen them (as a messaging app says it), or that Ducter answers because it is busy (D-PENDING-ANSWER). A press opens the task or gives the words to other work.
 */
export function StraightLine({ a }: { a: AsksBody }) {
  const [open, setOpen] = useState(false);
  const at = useRef<HTMLButtonElement>(null);
  const l = a.lines[0]!;
  const close = () => setOpen(false);
  const task = l.taskId ? A.S.tasks.get(l.taskId) : undefined;
  const give = (taskId?: string) => () => (close(), A.straightMove(a.msgSeq, taskId));
  return (
    <div class="straight-under">
      <ChipButton
        btnRef={at}
        menu
        on={open}
        label={task ? title(task) : l.words}
        about={t("straight.about")}
        mark={
          <svg class="straight-mark" viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 2.5v3.8a2.2 2.2 0 0 0 2.2 2.2H11M8.4 5.9 11 8.5l-2.6 2.6" />
          </svg>
        }
        note={l.helps ? t("straight.helps") : l.straight === "answered" ? undefined : t(`straight.${l.straight}`)}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <Menu class="pmenu straight-menu" label={t("straight.about")} anchor={at} onClose={close}>
          <MenuItem onClick={() => (close(), l.taskId && A.openTaskPage(l.taskId))}>{t("straight.open")}</MenuItem>
          <MenuSep />
          <MenuHead>{t("straight.wrong")}</MenuHead>
          {straightOthers(l.taskId).map((x) => (
            <MenuItem key={x.id} onClick={give(x.id)}>
              {title(x)}
            </MenuItem>
          ))}
          <MenuItem onClick={give()}>{A.shownPartner()?.name ?? A.S.personaName}</MenuItem>
        </Menu>
      )}
    </div>
  );
}

/** The newest message whose lines include this task: its lines (all of them), for the opened task. */
export function asksOfTask(id: string): AsksBody | undefined {
  for (let i = A.S.channel.length - 1; i >= 0; i--) {
    const a = A.S.channel[i]!.asks;
    if (a && a.lines.length >= 2 && a.lines.some((l) => l.taskId === id)) return a;
  }
  return undefined;
}

/**
 * D430: the lines one part of a group does (a task's, or a member still held in line by its key),
 * from the newest message that has them: On hand's group card names a part by them.
 */
export function linesOfPart(taskId?: string, held?: string): AskLine[] {
  for (let i = A.S.channel.length - 1; i >= 0; i--) {
    const a = A.S.channel[i]!.asks;
    if (!a || a.lines.length < 2) continue;
    const mine = a.lines.filter((l) => (taskId ? l.taskId === taskId : !!held && l.held === held));
    if (mine.length) return mine;
  }
  return [];
}

/** In the opened task: the things of that message it does, with their marks (the agent is in its meta). */
export function TaskAsks({ id }: { id: string }) {
  const a = asksOfTask(id);
  if (!a) return null;
  const mine = a.lines.filter((l) => l.taskId === id);
  return (
    <div class="asked task-asked">
      <ul>
        {mine.map((l, i) => {
          const note = askNote(l);
          return (
            <li key={i} class={`asked-line s-${l.state}`}>
              <div class="ask-row">
                <AskMark state={l.state} />
                <span class="ask-text">
                  <span class="ask-words" dir="auto">
                    {l.words}
                  </span>
                  {note && (
                    <span class="ask-note" dir="auto">
                      {note}
                    </span>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
