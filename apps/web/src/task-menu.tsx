// D635: the opened task's secondary actions, in one ⋯ menu (D421) instead of a row of icons.
// A task beside the conversation or at the whole screen keeps one leading way up and one ⋯; the
// walk between tasks (each step naming the task it goes to), the working copy, Share and end
// live here (the workbench too, which a pane's narrow bar drops); D679: the PR chip, its
// verb and the workbench's toggle stand in the bar (task-head.tsx). The phone's one-column header keeps its Share + 这个任务 sheet (D484); a split/fold
// pane and every width from 700 up use this menu.
import { createPortal } from "preact/compat";
import { useRef, useState } from "preact/hooks";
import type { Task } from "./store.ts";
import { attention, endable, finished } from "./store.ts";
import { A } from "./app.ts";
import { StandItems, WorkItems } from "./going.tsx";
import { canTerminal } from "./in-terminal.tsx";
import { Menu, MenuHead, MenuItem, MenuSep } from "./menu.tsx";
import { MoreButton } from "./controls.tsx";
import { hasCopy, TaskInfo } from "./task-info.tsx";
import { neighbourTitle } from "./task-head.tsx";
import { benchable, benchShown, toggleBench } from "./workbench.tsx";
import { walk, walkOrder } from "./onhand.tsx";
import { nameTask } from "./rename-line.tsx";
import { ShareSheet, startShare } from "./task-sheet.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

export function TaskMenu({ task, state, out }: { task: Task; state: string; /** D1092: a tab in a group's layout: the way out of its group. */ out?: { label: string; run: () => void } }) {
  const [open, setOpen] = useState(false);
  // D1092: in a row of tabs that scrolls, the menu floats from its ⋯ rather than being cut by the row.
  const at = useRef<HTMLSpanElement>(null);
  const [info, setInfo] = useState(false);
  const [share, setShare] = useState(false);
  const o = walkOrder(task.id);
  const i = o.indexOf(task.id);
  const walkable = i >= 0 && o.length > 1;
  const a = attention(task);
  const droppable = !finished(task) && !["dropped", "superseded", "done"].includes(a);
  const ends = endable(task);
  const bench = benchable(task);
  const on = benchShown.taskId === task.id;
  const close = () => setOpen(false);
  return (
    <span class="more-menu task-more" ref={at}>
      <MoreButton label={t("task.more")} open={open} onClick={() => setOpen(!open)} />
      {open && (
        <Menu class="menu task-menu" anchor={out ? at : undefined} label={t("task.more")} onClose={close}>
          {walkable && (
            <>
              <MenuHead>{t("tv.pos", i + 1, o.length)}</MenuHead>
              {/* D679: each step names the task it goes to. */}
              <MenuItem disabled={i === 0} onClick={() => (close(), walk(-1))}>
                {i > 0 ? t("tv.prev.to", neighbourTitle(o[i - 1]!)) : t("tv.prev")}
              </MenuItem>
              <MenuItem disabled={i === o.length - 1} onClick={() => (close(), walk(1))}>
                {i < o.length - 1 ? t("tv.next.to", neighbourTitle(o[i + 1]!)) : t("tv.next")}
              </MenuItem>
              <MenuSep />
            </>
          )}
          <StandItems task={task} close={close} pin={!out} />
          <MenuSep />
          <WorkItems task={task} close={close} rename={() => nameTask(task)} />
          <MenuSep />
          {hasCopy(task) && <MenuItem onClick={() => (close(), setInfo(true))}>{t("info.about")}</MenuItem>}
          {/* The bar's panel mark too; a pane's narrow bar keeps it only here. */}
          {bench && (
            <MenuItem checked={on} onClick={() => (close(), toggleBench(task.id))}>
              {t("wb.toggle")}
            </MenuItem>
          )}
          {canTerminal(task) && <MenuItem onClick={() => (close(), A.askTerminal(task.id))}>{t("term.go")}</MenuItem>}
          <MenuItem onClick={() => (close(), void startShare(task, state, () => setShare(true)))}>{t("share.button")}</MenuItem>
          {out && <MenuItem onClick={() => (close(), out.run())}>{out.label}</MenuItem>}
          {(droppable || ends) && <MenuSep />}
          {droppable ? (
            <MenuItem danger onClick={() => (close(), A.drop(task.id))}>
              {t("task.action.drop")}
            </MenuItem>
          ) : ends ? (
            <MenuItem onClick={() => (close(), (A.ending = task.id), A.changed())}>{t("task.action.end")}</MenuItem>
          ) : null}
        </Menu>
      )}
      {info && <TaskInfo task={task} onClose={() => setInfo(false)} />}
      {share && createPortal(<ShareSheet task={task} state={state} onClose={() => setShare(false)} />, document.body)}
    </span>
  );
}
