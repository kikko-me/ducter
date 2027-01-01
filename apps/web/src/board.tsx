// 任务 / Tasks at the whole screen (D184, D216, D1154): one frame for all of it, so opening a task
// never changes the place: the bar with its crumbs, the sidebar the person lays out, and on the right
// 全部任务 / All tasks, one task, or a group in its layout. Wide, the conversation with a pane beside it
// stays the default. The Mac app draws the same (apps/desktop/internal/views/onhand.go, desk.go).
import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import { A } from "./app.ts";
import { BackGlyph, Facts, IconBtn, NavBtn, PlusMark } from "./controls.tsx";
import { spoken, when } from "./format.ts";
import { LANE, title } from "./store.ts";
import { nameWords } from "./task-name.tsx";
import { shortTitle } from "./transcript.tsx";
import { Avatar, Places, stateSentenceOf } from "./views.tsx";
import { useCanFill, useFill } from "./wide.ts";
import { RoutineShelf } from "./work.tsx";
import { narrowedTo, OnHandList, Peek, wholeTasks } from "./onhand.tsx";
import { Arrange } from "./onhand-list.tsx";
import { landShown, LandPage, LandSwitch } from "./land/land.tsx";
import { SB, Sidebar, sidebarStands, toggleSidebar } from "./sidebar.tsx";
import { BesideButton, DeskRow, layoutName } from "./desk.tsx";
import { barKey, TaskHeadActs, useBarTight } from "./task-head.tsx";
import { TaskMenu } from "./task-menu.tsx";
import type { Task } from "./store.ts";
import { AUTOS, closeKeep, K, keepUp } from "./keep.tsx";
import { cutAtWord } from "@ducter/protocol";
import { settlesByDefault } from "@ducter/protocol/src/open-asks.ts";
import { keyHint } from "./keys-label.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

// ---------- the take-the-whole-screen button, both ways ----------

/** Arrows out: take the whole screen. Arrows in: back beside the conversation. */
export const Spread = ({ out }: { out: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path
      d={out ? "M14 4h6v6M20 4l-6 6M10 20H4v-6M4 20l6-6" : "M4 10h6V4M10 10L4 4M20 14h-6v6M14 14l6 6"}
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
);

/** D184: the one control both ways, at the right end of the level's header (⌘2 does the same). */
export function FillButton({ level }: { level: "onhand" | "task" }) {
  const fill = useFill();
  const can = useCanFill(level);
  if (!can) return null;
  const label = fill ? t("pane.beside") : t("pane.fill");
  return (
    <button class="plus fill" aria-label={label} title={level === "onhand" ? `${label} (${keyHint("⌘2")})` : label} onClick={() => A.fill(!fill)}>
      <Spread out={!fill} />
    </button>
  );
}

// ---------- the header at the whole screen: the Mac's crumbs ----------

/** 对话 / 全部任务 [/ the task, or its group]: each crumb but the last goes there; the last is the title. */
export function FullTop({ task, layout, children }: { task?: Task; /** The group whose layout is open. */ layout?: string; children?: ComponentChildren }) {
  // D535: on a Keep's page the breadcrumb is the way back: 对话 / 全部任务 / the Keep.
  const keep = !task && K.open ? (K.pages.get(K.open)?.title ?? A.S.onHand?.keeps?.find((k) => k.id === K.open)?.title ?? t("keep.section")) : "";
  // D1154: All tasks narrowed to a project or a group is a step in too, and the crumb the way out.
  const part = !task && !keep ? narrowedTo() : "";
  // D1153: 对话 / Auto / the Auto, opened from the Auto page.
  const via = keep && K.open !== AUTOS ? keepUp() : undefined;
  const toBoard = () => (keep ? closeKeep() : part ? void wholeTasks() : A.go({ name: "onhand", full: true }));
  const name = layout || (task ? shortTitle(title(task)) || t("task.unknown") : keep ? cutAtWord(keep, 40) : part || t("onhand.all"));
  // D544: a bar too narrow for the trail (a book fold's half, a pane) says only the way up, as a
  // phone's does (D535); the place's name is its page's own head. CSS picks one.
  const over = !!(task || keep || part);
  // D1297: a page grown out of the panel over the land goes back into it.
  const map = task && A.route.name === "task" && A.route.land === "page" ? { label: t("land.task.back"), go: () => A.landBack() } : undefined;
  const up = map ?? via ?? (over ? { label: t("onhand.all"), go: toBoard } : { label: t("nav.conversation"), go: () => A.go({ name: "conv" }) });
  return (
    <header class={`top crumbs${layout ? " of-group" : task ? "" : " of-board"}`}>
      <button class="back crumb-up" aria-label={up.label} onClick={up.go}>
        <BackGlyph />
        {up.label}
      </button>
      <nav class="trail" aria-label={t("nav.onhand")}>
        <button class="crumb" onClick={() => A.go({ name: "conv" })}>
          {t("nav.conversation")}
        </button>
        <span class="slash" aria-hidden="true">/</span>
        {over && (
          <>
            <button class="crumb" onClick={map?.go ?? toBoard}>
              {map?.label ?? t("onhand.all")}
            </button>
            <span class="slash" aria-hidden="true">/</span>
          </>
        )}
        {via && via.label !== t("onhand.all") && (
          <>
            <button class="crumb" onClick={via.go}>
              {via.label}
            </button>
            <span class="slash" aria-hidden="true">/</span>
          </>
        )}
        {/* D270: the current crumb at the bar's one size, in full ink, not a button; no line under
            it (who does a task, where it stands and where are said once, in the task's head). */}
        <h1 class="here" title={layout || (task ? title(task) : keep || part || undefined)}>
          {name}
        </h1>
      </nav>
      {!task && !keep && !landShown() && <Arrange />}
      {/* D262: the bar's one anatomy: this place's own actions, then the way to the other places. */}
      <span class="acts">
        {children}
        {!layout && <FillButton level={task ? "task" : "onhand"} />}
        {/* D290: Devices and Settings open over the board; the knob goes there and comes back. */}
        <Places here={A.sheet?.kind === "settings" ? (A.sheet.page === "devices" ? "devices" : "settings") : task ? undefined : "onhand"} />
      </span>
    </header>
  );
}

// ---------- On hand at the whole screen ----------


/** One thing coming on its own: its time and what it is, two elements (D291). */
export type Coming = { at: number; when: string; text: string };

/** 接下来 / Next: what comes on its own, soonest first, only when more than one thing is coming (D127). */
export function forecast(now = Date.now()): Coming[] {
  const b = A.S.board();
  const items: Coming[] = [];
  const add = (iso: string | undefined, text: string) => {
    const at = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(at) && at > now - 60_000) items.push({ at, when: when(A.L, iso, now), text });
  };
  for (const task of b.lanes[LANE.needs]!) {
    const d = A.S.pendingDecision(task.id);
    if (d && d.reversible && d.defaultOption === "go" && settlesByDefault(d)) add(d.defaultAt, nameWords(task));
  }
  for (const task of b.lanes[LANE.waiting]!) {
    const w = A.S.waiterFor(task.id);
    if (w) add(w.until || w.at, nameWords(task));
  }
  for (const w of A.S.armedWaiters().filter((w) => !w.taskId)) add(w.at, w.reason);
  if (items.length < 2) return [];
  return items.sort((a, b) => a.at - b.at);
}

/** The Next line: its label, then each thing coming as its own element, its time muted and in
 *  tabular figures before its name, spaced by a gap, never one dotted string (D291). */
export function NextLine({ items }: { items: Coming[] }) {
  if (!items.length) return null;
  return (
    <p class="next" title={spoken(A.L, ...items.map((i) => `${i.when} ${i.text}`))}>
      <b>{t("onhand.next")}</b>
      <Facts
        items={items.map((i) => (
          <>
            <span class="tm">{i.when}</span> {i.text}
          </>
        ))}
      />
    </p>
  );
}

const NewTaskButton = () => (
  // 新建 / New task: a quiet text button, never a floating one (D128).
  <NavBtn label={t("newtask.button")} about={`${t("newtask.button")} (${keyHint("⌘N")})`} glyph={<PlusMark />} onClick={() => A.command("new")} />
);

const SidebarMark = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
    <rect x="3" y="4" width="14" height="12" rx="2.6" />
    <path d="M8 4v12" />
  </svg>
);
/** The way to the sidebar while it is folded, at the bar's left, where it comes back. */
function SidebarButton() {
  const label = `${t("keys.sb.toggle")} (${keyHint("⌃⌘S")})`;
  return (
    <IconBtn cls="sb-show" label={label} tip={label} onClick={toggleSidebar}>
      <SidebarMark />
    </IconBtn>
  );
}

/** 任务 / Tasks at the whole screen. taskId: what is open; bench: its workbench is; tight: the window has no
 *  room for the sidebar beside an open workbench; book: a fold in view, the sidebar in its first half. */
export function TasksFull({ task, width, bench, tight, book }: { task?: { id: string; it?: Task }; width: number; bench: boolean; tight: boolean; book: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const layout = task ? layoutName() : "";
  const it = task?.it;
  // A bar too narrow for the PR and its verb leaves them to the task's head (D635).
  const narrow = useBarTight(row, `${barKey(it)}|${layout}`, !!it && !layout);
  SB.tight = !!task && !layout && tight && !book;
  const side = book || sidebarStands();
  return (
    <>
      <FullTop task={it} layout={layout}>
        {!side && <SidebarButton />}
        {it && !layout && !narrow && <TaskHeadActs task={it} />}
        {task && !book && <BesideButton />}
        {it && !layout && <TaskMenu task={it} state={stateSentenceOf(it)} />}
        {!task && <LandSwitch words />}
        {(!task || !!layout) && <NewTaskButton />}
      </FullTop>
      <div class={`sb-board${side ? "" : " folded"}`} ref={row}>
        {side && <Sidebar />}
        {task ? <DeskRow width={book ? 0 : width} bench={bench} tight={narrow} /> : landShown() ? <LandPage room="full" /> : <AllTasks />}
      </div>
    </>
  );
}

/** 全部任务 / All tasks at the whole screen: the one list on a wide measure, with Find, how it is
 *  arranged, keys and selection; or a Keep's page in its place. */
function AllTasks() {
  const b = A.S.board();
  const loose = A.S.armedWaiters().filter((w) => !w.taskId);
  const routines = A.S.routines().filter((r) => r.state === "active" || r.state === "paused");
  const calls = A.S.onHand?.calls ?? [];
  // A Keep's page open is never "nothing on hand" (an Auto with no task of its own yet still has its page).
  const nothing = !K.open && b.lanes.slice(0, 4).every((l) => !l.length) && !A.S.partnerDecisions().length && !loose.length && !A.S.missedToday().length && !routines.length && !calls.length;
  return (
    <main class="scroll board">
      {nothing ? (
        <div class="board-empty">
          <Avatar size={120} state="idle" />
          <p>{t("onhand.empty", A.S.personaName)}</p>
        </div>
      ) : (
        <div class="board-wrap">
          <div class={`board-col${K.open ? " keep" : ""}`}>
            {/* D467 round 4: no 接下来 line over the board: the brief's 接下来 says what comes back next. */}
            <OnHandList room="full" />
            {!K.open && !A.S.onHand?.keeps && <RoutineShelf />}
          </div>
          {/* D467: the peek, the conductor's "sit in": the focused task live (D966: from 1560 beside the sidebar). */}
          {!K.open && (
            <div class="peek-col">
              <Peek />
            </div>
          )}
        </div>
      )}
    </main>
  );
}
