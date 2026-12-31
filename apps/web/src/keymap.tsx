// D456 (design/sessions.md "Keys"): every key in one place, and the opened task's place among what
// is on hand. 键盘 / Keyboard (⌘/) lists the keys by where they work; the task's header carries
// 3 / 9 with the steps to the task before and after (⌘⇧[ ⌘⇧]); ⌃1–⌃9 open the nth (onhand.tsx).
// The Mac draws the same list from the same rows (apps/desktop/internal/views/keymap.go).
import { useEffect } from "preact/hooks";
import { A } from "./app.ts";
import { Btn } from "./controls.tsx";
import { walk, walkOrder } from "./onhand.tsx";
import { SheetFrame } from "./sheet-frame.tsx";
import { useSheetMotion } from "./sheetmotion.ts";
import { IS_APPLE, keyHint } from "./keys-label.ts";
import { attention } from "./store.ts";
import { layerUp } from "./wide.ts";
import { waitStands } from "./work.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** The keys by where they work: [group, [words, keys][]]. "enter" is the Return key, "up"/"down" the arrow keys, drawn (D211). */
export const KEYMAP: [string, [string, string][]][] = [
  [
    "keys.g.any",
    [
      ["keys.find", "⌘K"],
      ["keys.compose", "⌘L"],
      ["keys.new", "⌘N"],
      ["keys.conv", "⌘1"],
      ["keys.onhand", "⌘2"],
      ["keys.devices", "⌘3"],
      ["keys.past", "⌘Y"],
      ["keys.settings", "⌘,"],
      ["keys.nth", "⌃1–⌃9"],
      ["keys.partner", "⌥⌘1–⌥⌘8"],
      ["keys.up", "esc"],
      ["keys.this", "⌘/"],
      ["keys.density", "⌘⇧D"],
    ],
  ],
  [
    "keys.g.task",
    [
      ["keys.walk", "⌘⇧[ ⌘⇧]"],
      ["keys.cols", "⌃Tab"],
      ["keys.beside", "⌘\\"],
      ["keys.bench", "⌥⌘B"],
      ["keys.pause", "⌘."],
    ],
  ],
  [
    "keys.g.changes",
    [
      ["keys.ch.line", "up down"],
      ["keys.ch.file", "n p"],
      ["keys.ch.note", "enter"],
      ["keys.ch.edit", "e"],
      ["keys.ch.send", "⌘enter"],
    ],
  ],
  [
    "keys.g.list",
    [
      ["keys.list.walk", "j k up down"],
      ["keys.list.open", "enter"],
      ["keys.list.pick", "x"],
      ["keys.list.extend", "⇧up ⇧down"],
      ["keys.list.all", "⌘A"],
      ["keys.list.find", "/"],
      ["keys.list.project", "g p"],
      ["keys.list.state", "g s"],
      ["keys.list.end", "e"],
      ["keys.list.pause", "p"],
      ["keys.list.move", "m"],
      ["keys.list.agent", "a"],
      ["keys.list.drop", "⌘delete"],
      ["keys.list.help", "?"],
    ],
  ],
  [
    "sidebar.keys",
    [
      ["keys.sb.next", "⌘J"],
      ["keys.sb.answer", "right enter"],
      ["keys.sb.pin", "⇧P"],
      ["keys.sb.group", "⇧G"],
      ["keys.sb.todo", "⇧T"],
      ["keys.sb.move", "⌥up ⌥down"],
      ["keys.sb.toggle", "⌃⌘S"],
    ],
  ],
  [
    "keys.g.find",
    [
      ["keys.rows", "⌃N ⌃P"],
      ["keys.open", "enter"],
      ["keys.continue", "⌘enter"],
      ["keys.redo", "⌥enter"],
      ["keys.seed", "⇧⌘enter"],
    ],
  ],
];

/** ⌘/ (Ctrl+/ elsewhere) shows or hides the list, from anywhere. */
export function keysKey(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.code !== "Slash" || A.live) return;
  if (A.sheet && A.sheet.kind !== "keys") return;
  e.preventDefault();
  A.sheet = A.sheet?.kind === "keys" ? null : { kind: "keys" };
  A.changed();
}

/** D679 (D677): ⌘L (Ctrl+L elsewhere) puts the keyboard in the message box of what is open: the
 *  task's composer on a task, else the conversation's. Never over a sheet or the live view. */
export function composeKey(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.code !== "KeyL" || A.live || A.sheet) return;
  const el = document.getElementById(A.route.name === "task" ? "composer-task" : "composer") ?? document.getElementById("composer");
  if (!(el instanceof HTMLTextAreaElement)) return;
  e.preventDefault();
  el.focus();
  el.setSelectionRange(el.value.length, el.value.length);
}

/** D1276: ⌘. (Ctrl+. elsewhere) is the Pause button of the opened task, also while its box is being typed in. */
export function pauseKey(e: KeyboardEvent) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key !== "." || e.repeat || A.route.name !== "task" || layerUp()) return;
  const task = A.S.tasks.get(A.route.id);
  if (!task || !(attention(task) === "working" || waitStands(task))) return;
  e.preventDefault();
  A.taskAction(task.id, "interrupt");
}

/** D685, D1154: ⌃Tab / ⌃⇧Tab move the keyboard between a group's columns; ⌘\ (Ctrl+\ off a Mac) opens
 *  the list of tasks to put beside the open one. In Tasks at the whole screen ⌘1 is the conversation
 *  and ⌘2 全部任务 / All tasks, where the browser leaves them to the page (an installed app does). */
export function colsKey(e: KeyboardEvent) {
  if (A.sheet || A.live || A.route.name === "conv") return;
  const chord = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
  if (chord && A.route.full && (e.metaKey || !IS_APPLE) && (e.code === "Digit1" || e.code === "Digit2")) {
    e.preventDefault();
    return void A.command(e.code === "Digit1" ? "conv" : "onhand");
  }
  if (chord && (e.code === "Backslash" || e.key === "\\")) {
    e.preventDefault();
    return void A.pickBeside?.();
  }
  if (A.route.name !== "task") return;
  if (e.key === "Tab" && e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    A.deskStep?.(e.shiftKey ? -1 : 1);
    return;
  }
  // A browser keeps ⌃Tab for its own tabs: the same move on a chord it leaves to the page.
  if ((e.metaKey || e.ctrlKey) && e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    e.preventDefault();
    A.deskStep?.(e.key === "ArrowRight" ? 1 : -1);
    return;
  }
}

/** A key or keys as the keyboard shows them; Return drawn (D211: no symbol that may turn emoji). */
export function Keys({ keys }: { keys: string }) {
  return (
    <span class="keys-caps">
      {keys.split(" ").map((k) => {
        const ret = k.endsWith("enter");
        const right = k === "right";
        const up = !ret && k.endsWith("up");
        const down = !ret && k.endsWith("down");
        const mods = ret ? k.slice(0, -5) : up ? k.slice(0, -2) : down ? k.slice(0, -4) : right ? "" : k;
        return (
          <kbd key={k}>
            {mods}
            {(up || down || right) && (
              <svg class="k-ret" width="10" height="10" viewBox="0 0 10 10" aria-label={up ? "up" : down ? "down" : "right"}>
                <path d={up ? "M5 8.5V2.5M2.5 5L5 2.5 7.5 5" : down ? "M5 1.5v6M2.5 5L5 7.5 7.5 5" : "M1.5 5h6M5 2.5L7.5 5 5 7.5"} fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            )}
            {ret && (
              <svg class="k-ret" width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M10 2.5v4H3M5 4.5 3 6.5l2 2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            )}
          </kbd>
        );
      })}
    </span>
  );
}

export function KeysSheet() {
  const { sheet, body, scrim, close } = useSheetMotion(() => ((A.sheet = null), A.changed()));
  // D702: opened from All tasks, its own keys come first: that is what ? is asking.
  const groups = A.route.name === "onhand" && A.route.full ? [...KEYMAP].sort((a, b) => (a[0] === "keys.g.list" ? -1 : b[0] === "keys.g.list" ? 1 : 0)) : KEYMAP;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), close());
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, []);
  return (
    <SheetFrame label={t("keys.title")} class="keys-sheet" frame={sheet} body={body} scrim={scrim} onScrim={close}>
      <h2>{t("keys.title")}</h2>
      {groups.map(([g, rows]) => (
        <section key={g} class="keys-group">
          <h3>{t(g)}</h3>
          <ul>
            {rows.map(([w, k]) => (
              <li key={`${g}:${w}`}>
                <span>{t(w)}</span>
                <Keys keys={keyHint(k)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p class="keys-note">{t("keys.loose")}</p>
      <Btn kind="secondary" class="sheet-close" label={t("sheet.close")} onClick={close} />
    </SheetFrame>
  );
}

/** The opened task's place among what is on hand, and the steps to the one before and after. */
export function TaskNav({ id }: { id: string }) {
  const o = walkOrder(id);
  const i = o.indexOf(id);
  if (i < 0 || o.length < 2) return null;
  return (
    <span class="tv-nav" role="group" aria-label={t("tv.pos", i + 1, o.length)}>
      <button class="tv-step" disabled={i === 0} aria-label={t("tv.prev")} title={`${t("tv.prev")} (${keyHint("⌘⇧[")})`} onClick={() => walk(-1)}>
        <StepMark by={-1} />
      </button>
      <span class="tv-pos" aria-hidden="true">
        <b>{i + 1}</b>
        <span>/</span>
        <span>{o.length}</span>
      </span>
      <button class="tv-step" disabled={i === o.length - 1} aria-label={t("tv.next")} title={`${t("tv.next")} (${keyHint("⌘⇧]")})`} onClick={() => walk(1)}>
        <StepMark by={1} />
      </button>
    </span>
  );
}

/** The step's own drawn chevron (a font's or a shared glyph's would turn with its context). */
const StepMark = ({ by }: { by: 1 | -1 }) => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d={by > 0 ? "M4.5 2.5 8 6l-3.5 3.5" : "M7.5 2.5 4 6l3.5 3.5"} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
