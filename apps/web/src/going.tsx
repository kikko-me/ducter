// D1099: 还没完的 / Still going, and the two things a person says about any task from wherever its
// menu is: pin it, and whether it is still going. The home decides who is going (core/src/going.ts).
import { A } from "./app.ts";
import { MenuItem } from "./menu.tsx";
import { startRedo } from "./past-preview.tsx";
import { attention, harnessOf, type Task } from "./store.ts";
import { nameWords } from "./task-name.tsx";
import { waitStands } from "./work.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** Its last round is done and the person is still in it: it stands with the open work. */
export const isGoing = (x: Task): boolean => !!x.card?.going && ["done", "done_claimed"].includes(attention(x));

export function setGoing(x: Task, on: boolean) {
  if (x.card) on ? (x.card.going = true) : delete x.card.going; // at once; the home's card settles it
  A.send({ t: "past_mark", taskId: x.id, patch: { going: on } });
  A.changed();
}

export const taskPinned = (id: string) => (A.S.onHand?.sidebar?.pins ?? []).some((p) => p.kind === "task" && p.id === id);
export function pinTask(id: string, on: boolean) {
  A.send({ t: "sidebar", op: on ? "pin" : "unpin", ref: { kind: "task", id } });
}

/** Pause answers the same as the button by the composer: at work, or resting on its own wait (D1229). */
export const pausable = (x: Task): boolean => attention(x) === "working" || waitStands(x);
/** 从某一步开新任务… / New task from a step…: a session with steps of its own. */
export const forkable = (x: Task): boolean => !!harnessOf(x) && !!x.card?.openedAt;
export const forkTask = (x: Task) => startRedo({ taskId: x.id, title: nameWords(x), harness: harnessOf(x)! });

/** D1276: what can be done to the work itself, the same in the sidebar's row, the task's ⋯ and On hand. */
export function WorkItems({ task, close, rename }: { task: Task; close: () => void; rename: () => void }) {
  return (
    <>
      {pausable(task) && (
        <MenuItem keys="⌘." onClick={() => (close(), A.taskAction(task.id, "interrupt"))}>
          {t("task.action.pause")}
        </MenuItem>
      )}
      {forkable(task) && <MenuItem onClick={() => (close(), forkTask(task))}>{t("pv.redo.any")}</MenuItem>}
      <MenuItem onClick={() => (close(), rename())}>{t("sidebar.task.rename")}</MenuItem>
    </>
  );
}

/** 置顶 / Pin and 还没完，留在前面 / Keep it going (or their ways back), the same in every task menu. */
export function StandItems({ task, close, pin = true }: { task: Task; close: () => void; pin?: boolean }) {
  const a = attention(task);
  const on = taskPinned(task.id);
  const over = a === "dropped" || a === "superseded";
  return (
    <>
      {pin && <MenuItem onClick={() => (close(), pinTask(task.id, !on))}>{t(on ? "sidebar.unpin" : "sidebar.pin")}</MenuItem>}
      {!over && <MenuItem onClick={() => (close(), setGoing(task, !task.card?.going))}>{t(task.card?.going ? "going.off" : "going.on")}</MenuItem>}
    </>
  );
}
