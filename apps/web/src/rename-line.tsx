// D1276: 重命名 / Rename from an opened task's ⋯ (the phone's sheet too): the name is typed in one line
// under the task's head, at any width, as 结束任务 asks there. The sidebar's row keeps its own field.
import { A } from "./app.ts";
import { SbInline } from "./sidebar.tsx";
import type { Task } from "./store.ts";
import { nameWords } from "./task-name.tsx";

export function nameTask(task: Task) {
  A.naming = { id: task.id, draft: nameWords(task) };
  A.changed();
}

export function RenameLine({ task }: { task: Task }) {
  const n = A.naming;
  if (n?.id !== task.id) return null;
  return (
    <div class="task-naming">
      <SbInline
        label={A.L.t("sidebar.task.rename")}
        placeholder={nameWords(task)}
        value={n.draft}
        maxLength={120}
        onInput={(v) => (n.draft = v)}
        keep={(s) => s !== nameWords(task) && A.send({ t: "past_mark", taskId: task.id, patch: { name: s } })}
        close={() => (A.naming = undefined)}
      />
    </div>
  );
}
