// D1276: 重命名 / Rename from an opened task's ⋯ (the phone's sheet too): the name is typed in one line
// under the task's head, at any width, as 结束任务 asks there. The sidebar's row keeps its own field.
import { useEffect, useRef } from "preact/hooks";
import { A } from "./app.ts";
import { SbInline } from "./sidebar.tsx";
import type { Task } from "./store.ts";
import { nameWords } from "./task-name.tsx";

export function nameTask(task: Task) {
  A.naming = { id: task.id, draft: nameWords(task) };
  A.changed();
}

export const RenameLine = ({ task }: { task: Task }) => (A.naming?.id === task.id ? <Naming task={task} n={A.naming} /> : null);

function Naming({ task, n }: { task: Task; n: { id: string; draft: string } }) {
  const ref = useRef<HTMLDivElement>(null);
  // The menu or sheet that asked for it gives the keyboard back to its ⋯ as it closes: the field takes it after that.
  useEffect(() => {
    const id = setTimeout(() => ref.current?.querySelector("input")?.select(), 0);
    return () => clearTimeout(id);
  }, []);
  return (
    <div class="task-naming" ref={ref}>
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
