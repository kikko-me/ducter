// D1297 (design/land.md, A task over the land): the opened task itself, its talk and its composer, in a panel that comes out of its
// house and goes back into it. The land stays under it as it was: it only glides aside when the house would lie under the panel.
// On a phone it is a sheet up to under the bar, pulled down to go back.
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { A, leafing } from "../app.ts";
import { Spread } from "../board.tsx";
import { Chev, IconBtn } from "../controls.tsx";
import { still } from "../nav.ts";
import { EASE, MOVE, slide, type Slide } from "../slide.ts";
import { title } from "../store.ts";
import { TaskMenu } from "../task-menu.tsx";
import { shortTitle } from "../transcript.tsx";
import { TaskView } from "../views.tsx";
import { benchOpen, Close, toggleBench } from "../workbench.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
/** The way back into the house: its words first, then its paper. */
export const BACK = 320;
const WORDS = 80;
/** From here the land has room for a panel beside a house; narrower, the panel is a sheet. */
export const BESIDE = 700, EDGE = 12;
export const panelWidth = (w: number) => Math.round(Math.min(640, Math.max(420, w * 0.5)));
/** Somebody is typing, or has words selected: the sheet holds still. */
const inUse = () => !!document.activeElement?.closest(".land-task :is(textarea, input, [contenteditable])") || !(getSelection()?.isCollapsed ?? true) || (!!visualViewport && visualViewport.height < innerHeight - 120);

export function LandTask({ id, sheet, from, leaving, still: at, width }: { id: string; sheet: boolean; /** Its house, from the land's corner; undefined: it stands nowhere on it. */ from?: { x: number; y: number }; leaving: boolean; /** It stood here when the page came: nothing travels. */ still: boolean; width: number }) {
  const el = useRef<HTMLElement>(null), words = useRef<HTMLDivElement>(null), slides = useRef<Slide>(), runs = useRef<Animation[]>([]);
  const task = A.S.tasks.get(id);
  // Empty paper grows out of the house, and the words come while it settles (past about 85% of its size): none are drawn small, and nobody waits before a blank sheet.
  const go = (out: boolean) => {
    const n = el.current!, p = n.parentElement!, x0 = n.offsetLeft, y0 = n.offsetTop, f = from ?? { x: x0 + n.offsetWidth / 2, y: p.clientHeight };
    n.style.transformOrigin = `${f.x - x0}px ${f.y - y0}px`;
    for (const a of runs.current) a.cancel();
    const small = { transform: "scale(.06)", opacity: 0 }, seen = { opacity: 1 }, whole = { transform: "none", opacity: 1 };
    runs.current = out
      ? [n.animate([small, { ...seen, offset: 0.12 }, whole], { duration: MOVE, easing: EASE }), words.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, delay: 130, fill: "backwards", easing: "ease-out" })]
      : [words.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: WORDS, fill: "forwards" }), n.animate([whole, { ...seen, offset: 0.8 }, small], { duration: BACK - WORDS, delay: WORDS, easing: "cubic-bezier(.4,0,.6,.4)", fill: "forwards" })];
  };
  // Between the panel and the whole page the paper alone changes its size, its words away meanwhile.
  const leaf = (whole: boolean, then?: () => void) => {
    const n = el.current!, i = words.current!, box = n.parentElement!, cs = getComputedStyle(n);
    const mine = { top: cs.top, right: cs.right, bottom: cs.bottom, width: cs.width, borderRadius: cs.borderRadius }, all = { top: "0px", right: "0px", bottom: "0px", width: `${box.clientWidth}px`, borderRadius: "0px" };
    const took = sheet ? 120 : 200; // a sheet has only its last few px to go
    i.style.boxSizing = "border-box";
    i.style.width = `${i.offsetWidth}px`;
    i.animate(whole ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], { duration: whole ? 60 : 130, delay: whole ? 0 : took - 120, fill: "both" }).onfinish = (e) => !whole && (e.target as Animation).cancel();
    const a = n.animate(whole ? [mine, all] : [all, mine], { duration: took, delay: whole ? 20 : 0, easing: EASE, fill: whole ? "both" : "none" });
    if (then) setTimeout(then, took - 40); // all but there: the page takes over under its words
    else a.onfinish = () => (i.style.width = "");
  };
  const toPage = () => (still() ? A.overToPage() : leaf(true, () => (leafing("on", 200), A.overToPage())));
  useLayoutEffect(() => {
    if (A.fromPage && !still()) leaf(false);
    if (benchOpen(task)) toggleBench(id, false); // it has no room here: opened from the panel it is the whole page's
    el.current!.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    if (!sheet) return void (!at && !still() && go(true));
    const n = el.current!, down = () => n.offsetHeight + 40, s = (slides.current = slide(n, { rest: () => [0, down()], to: (to) => to === 1 && A.landBack(), from: () => !inUse() }));
    if (!at) s.glide(0, { by: down() });
    return () => (s.end(), void (slides.current = undefined));
  }, [sheet]);
  useLayoutEffect(() => {
    if (!leaving || still()) return;
    if (slides.current) slides.current.glide(1);
    else go(false);
  }, [leaving]);
  // Another house pressed: the panel stands, what it holds changes.
  const was = useRef(id);
  useLayoutEffect(() => {
    if (was.current === id) return;
    was.current = id;
    if (!still()) words.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
  }, [id]);
  // Its workbench needs the room of the whole page.
  const bench = benchOpen(task);
  useEffect(() => void (bench && !leaving && toPage()), [bench]);
  const name = (task && shortTitle(title(task))) || t("task.unknown"), back = t("land.task.back");
  return (
    <section ref={el} tabIndex={-1} class={`land-task${sheet ? " low" : ""}`} style={sheet ? undefined : { width: `${width}px` }} aria-label={name} inert={leaving}>
      <div ref={words} class="desk-col" data-col={id}>
        <header class="lt-bar">
          {sheet && <span class="grip" aria-hidden="true" />}
          <h2 title={task && title(task)}>{name}</h2>
          {task && <TaskMenu task={task} state={name} />}
          <IconBtn label={t("land.task.page")} onClick={toPage}>
            <Spread out />
          </IconBtn>
          <IconBtn label={back} tip={sheet ? back : `${back} (Esc)`} onClick={() => A.landBack()}>
            {sheet ? <Chev cls="down" /> : <Close />}
          </IconBtn>
        </header>
        <TaskView key={id} id={id} column />
      </div>
    </section>
  );
}
