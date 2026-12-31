// D1152: a task's row, drawn. The one set of marks (a state is drawn once in its row, by the same glyph
// in the sidebar, the overview, the List, Focus, the peek and a phone, on the ground with no tile) and
// the row's words, as row-says.ts decided them.
import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { cutAtWord, nameWidth } from "@ducter/protocol/src/names.ts";
import { useDwell } from "./alive.tsx";
import { rowLines, signStill, signOf, type RowFact, type RowSays, type RowSign } from "./row-says.ts";
import { Outcome } from "./onhand-brief.tsx";
import { latestOf } from "./onhand.tsx";
import { PartnerMark } from "./partners.tsx";
import { RoleWord } from "./task-name.tsx";
import { shortTitle } from "./transcript.tsx";
import { RepeatGlyph } from "./past.tsx";
import type { Task } from "./store.ts";

const TICK = "M5.6 10.4l3 3L14.4 7.4";
const CROSS = "M6.8 6.8l6.4 6.4M13.2 6.8l-6.4 6.4";
const BANG = "M10 5.6v5.4M10 14.1v.3";
const FILLED: Partial<Record<RowSign, string>> = { needs: BANG, failed: CROSS, new: TICK, done: TICK };

/**
 * One state's glyph. At work, a pebble that beats once when a step lands (`beat` is the newest step)
 * and rests between, dimmed once no step has come for a while (D498, research/216); waiting, a
 * clock; a part of a group held in line, a dashed ring; its round done and still going, a ring with its centre lit; asked, `!`; didn't work out, a
 * cross; done, a tick, filled in color until it is seen.
 */
export function RowMark({ k, beat, still }: { k: RowSign | "held"; beat?: number; still?: boolean }) {
  const d = k === "held" ? undefined : FILLED[k];
  return (
    <span class={`rmark k-${k}${still ? " still" : ""}`} aria-hidden="true">
      {k === "working" ? (
        <span key={beat ?? 0} class="peb" />
      ) : k === "waiting" ? (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="7.2" class="rim" />
          <path d="M10 6v4l2.8 2" class="rim" />
        </svg>
      ) : k === "going" ? (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="7.8" class="rim" />
          <circle cx="10" cy="10" r="3.4" class="disc" />
        </svg>
      ) : k === "held" ? (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="7.2" class="rim" stroke-dasharray="2.6 3" />
        </svg>
      ) : k === "rounds" ? (
        <RepeatGlyph task={false} />
      ) : (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r={d ? 8.4 : 7.6} class={d ? "disc" : "rim"} />
          <path d={d ?? "M7.4 7.4l5.2 5.2M12.6 7.4l-5.2 5.2"} class={d ? "in" : "rim"} />
        </svg>
      )}
    </span>
  );
}

/** A task's mark. */
export function TaskMark({ x, rest }: { x: Task; rest?: boolean }) {
  return <RowMark k={signOf(x)} beat={latestOf(x)?.seq} still={signStill(x) || rest} />;
}

/** A row's facts, each its own element (D291): the PR a chip that opens it, the rest words. */
export function RowFacts({ facts, task }: { facts: RowFact[]; task: Task }) {
  return (
    <span class="tr-facts">
      {facts.map((f) => (f.kind === "pr" ? <Outcome key="pr" task={task} fact={f} /> : <span key={f.kind}>{f.words}</span>))}
    </span>
  );
}

let ruler: CanvasRenderingContext2D | null | undefined;

/** The whole title as the row's quiet second line, cut at a word's end to the room it has (D1226). The
 *  room is the line's, less the facts beside it; where they would leave too little they take the line under it. */
function TitleLine({ words, ink }: { words: string; ink: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(words);
  useLayoutEffect(() => {
    const line = ref.current?.parentElement;
    if (!line) return;
    if (ruler === undefined) ruler = document.createElement("canvas").getContext("2d");
    const fit = () => {
      const cs = getComputedStyle(ref.current!);
      if (!ruler) return setShown(words);
      ruler.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const beside = [...line.children].reduce((n, e) => (e === ref.current ? n : n + e.getBoundingClientRect().width + (parseFloat(getComputedStyle(line).columnGap) || 0)), 0);
      const all = line.clientWidth - 2;
      const room = all - beside < 160 ? all : all - beside;
      const wide = (s: string) => ruler!.measureText(s).width;
      let lo = 1;
      let hi = nameWidth(words);
      if (wide(words) <= room) return setShown(words);
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (wide(cutAtWord(words, mid)) <= room) lo = mid;
        else hi = mid - 1;
      }
      setShown(cutAtWord(words, lo));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(line);
    return () => ro.disconnect();
  }, [words]);
  return (
    <span ref={ref} class={`tr-say ${ink}`}>
      {shown}
    </span>
  );
}

/** A row: its mark, its title and one time; under them its sentence, with the facts at the end where
 *  they fit, else on a line of their own. more: what stands after the facts (an Auto's rounds). */
export function RowBody({ s, task, rest, more }: { s: RowSays; task: Task; rest?: boolean; more?: ComponentChildren }) {
  const working = s.mark === "working";
  // D425: what it is on is held for a moment before it changes, and comes in with a short entrance.
  const held = useDwell(s.sentence);
  const say = working ? held : s.sentence;
  return (
    <>
      <TaskMark x={task} rest={rest} />
      <span class="tr-tx">
        <span class="tr-1">
          <span class="t">{shortTitle(s.title)}</span>
          <RoleWord word={s.role} />
          {s.partner && <PartnerMark persona={s.partner} />}
          {s.time && <span class={`tm${s.mark === "needs" ? " needs" : s.long ? " long" : ""}`}>{s.time}</span>}
        </span>
        {(say || s.facts.length > 0 || more) && (
          <span class="tr-2">
            {s.titled && <TitleLine words={s.sentence} ink={s.ink} />}
            {say && !s.titled && (
              <span key={working ? say : ""} class={`tr-say ${s.ink}${rowLines(s) > 1 ? " two" : ""}${working ? " now" : ""}`}>
                {say}
              </span>
            )}
            {s.facts.length > 0 && <RowFacts facts={s.facts} task={task} />}
            {more}
          </span>
        )}
      </span>
    </>
  );
}
