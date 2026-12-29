// D1153: the Auto page: who is on duty (design/standing-work.md section 0). One sentence at the top
// with 新 Auto / New Auto beside it, then one sheet of rows: what needs the person first, the rest in
// the person's order, the paused ones folded under. A row is two lines, a third only for what waits
// or what is wrong; which computer, which agent, how often and past rounds are on the Auto's own page.
// What each row says is decided in packages/protocol/src/auto-roster.ts; the words are found here.
// Beside it, a task that follows one thing: its rhythm, pause and rounds on its own opened page.
import { autoRoster, autoRow, type AutoBack, type AutoFact, type AutoMark, type AutoRoster, type AutoRow, type KeepSheet } from "@ducter/protocol";
import { useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { A } from "./app.ts";
import { Btn, Chev, MoreButton, PlusMark } from "./controls.tsx";
import { ago, clock, day, spoken } from "./format.ts";
import { keepKey, KeepMark, openKeep, PAUSES, prefetchKeep } from "./keep.tsx";
import { Menu, MenuItem } from "./menu.tsx";
import { soon } from "./onhand.tsx";
import { healthLine, rhythm } from "./past.tsx";
import { RowMark } from "./row.tsx";
import { finished, type Task } from "./store.ts";
import { Avatar } from "./views.tsx";
import { backAt, heldStands } from "./work.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** The gestures a row or the strip sends. */
type Act = { action: "pause"; until?: string } | { action: "resume" } | { action: "look_now" };

/** The roster as this home and this person's order (the sidebar's) have it. */
export const rosterNow = (): AutoRoster<KeepSheet> => autoRoster(A.S.onHand?.keeps ?? [], A.S.onHand?.sidebar?.order?.auto ?? []);

// ---------- the words ----------

/** The one sentence at the top: how many are on duty, and all well or what isn't. */
export function rosterWords(r: Pick<AutoRoster<unknown>, "onDuty" | "needs" | "bad"> & { paused: unknown[] }): string {
  const parts = [r.onDuty ? t("auto.duty", r.onDuty) : t("auto.duty.none")];
  if (r.needs) parts.push(t(r.needs === 1 ? "auto.needs.one" : "auto.needs", r.needs));
  if (r.bad) parts.push(t("auto.bad", r.bad));
  if (!r.onDuty && !r.needs) parts.push(t("auto.resting", r.paused.length));
  else if (!r.needs && !r.bad) parts.push(t("auto.well"));
  // A count and its word never part at a line's end.
  return parts.map((p) => p.replace(/ /g, "\u00a0")).join(t("auto.and")) + t("auto.stop");
}

/** Words that stand on their own start with a capital where the script has one. */
const alone = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** When it is back, as people say it. */
export const backWords = (b: AutoBack, now = Date.now()): string => alone(backOf(b, now));
function backOf(b: AutoBack, now: number): string {
  switch (b.kind) {
    case "next":
      return backAt(b.at!, now);
    case "until":
      return t("keep.beat.pausedUntil", soon(b.at!, now));
    case "":
      return "";
    default:
      return t(`auto.back.${b.kind}`);
  }
}

/** The one fact: what waits for the person, or what is wrong. */
export function factWords(f: AutoFact, health?: KeepSheet["health"], now = Date.now()): string {
  switch (f.kind) {
    case "asks":
    case "stopped":
      return f.text;
    case "asksN":
      return t("auto.asks", f.n);
    case "failing":
      return t("og.h.failing", f.n);
    case "late": {
      const lines = health ? healthLine(health) : [];
      return lines[1] ?? lines[0] ?? "";
    }
    case "failed": {
      const d = day(A.L, f.at, now);
      if (d === day(A.L, new Date(now).toISOString(), now)) return t("auto.failed.today", clock(f.at));
      if (d === day(A.L, new Date(now - 86_400_000).toISOString(), now)) return t("auto.failed.yesterday");
      return t("auto.failed.day", d);
    }
  }
}

/** Its computer sleeps and another of the person's is awake: moves its rounds there, by its own work's record. */
function moveOf(k: KeepSheet): (() => void) | undefined {
  const to = k.life === "on" && k.health?.fix === "move" ? k.health.moveTo : undefined;
  const id = k.routineId ?? k.taskIds[0];
  if (!to || !id) return undefined;
  const kind = k.routineId ? ("routine" as const) : ("task" as const);
  return () => A.ongoingAction(`ongoing:${kind}:${id}:move`, kind, id, { action: "move", device: to.device });
}

// ---------- a row ----------

/** The row's one state, in every row's marks (D1152): asked, didn't work out, at work; between rounds, the
 *  lantern, lit on duty and dim when paused. */
function Mark({ m }: { m: AutoMark }) {
  return <span class="ar-mark">{m === "on" || m === "paused" ? <KeepMark life={m === "on" ? "on" : "paused"} size={24} /> : <RowMark k={m === "bad" ? "failed" : m === "work" ? "working" : "needs"} />}</span>;
}

/** Whether a round can be started by hand (work handed over starts its own). */
const canRun = (k: KeepSheet) => k.life === "on" && !k.running && !k.wakes.every((w) => w.kind === "arrives" || (w.kind === "changes" && !w.words));

function Row({ k, row }: { k: KeepSheet; row: AutoRow }) {
  const [open, setOpen] = useState(false);
  const at = useRef<HTMLSpanElement>(null);
  const back = backWords(row.back);
  const fact = row.fact ? factWords(row.fact, k.health) : "";
  const came = row.said.at ? ago(A.L, row.said.at) : "";
  const said = came || !fact ? row.said.text : "";
  const move = moveOf(k);
  const doIt = (a: Act) => (setOpen(false), A.keepAction(keepKey(k.id, a.action), k.id, a));
  return (
    <div class={`ar-row m-${row.mark}${open ? " open" : ""}`} data-auto={k.id} onContextMenu={(e) => (e.preventDefault(), setOpen(true))}>
      <button class="ar-main" onClick={() => openKeep(k.id)} onPointerEnter={() => prefetchKeep(k.id)} aria-label={spoken(A.L, k.title, back, fact, said, came)}>
        <Mark m={row.mark} />
        <span class="ar-tx">
          <span class="ar-1">
            <span class="t">{k.title}</span>
            {back && <span class="tm">{back}</span>}
          </span>
          {/* What waits or what is wrong comes first; then what it last brought. What it is for fills the
              line only while there is neither, so a row is two lines and at most three. */}
          {fact && <span class={`ar-3 ${row.mark === "needs" ? "needs" : "bad"}`}>{fact}</span>}
          {said && (
            <span class="ar-2">
              <span class="say">{said}</span>
              {came && <span class="came">{came}</span>}
            </span>
          )}
        </span>
      </button>
      <span class="ar-more" ref={at}>
        <MoreButton label={t("away.more", k.title)} open={open} onClick={() => setOpen(!open)} />
      </span>
      {open &&
        createPortal(
          <Menu class="pmenu" label={k.title} anchor={at} onClose={() => setOpen(false)}>
            {move && <MenuItem onClick={() => (setOpen(false), move())}>{t("og.move")}</MenuItem>}
            {canRun(k) && <MenuItem onClick={() => doIt({ action: "look_now" })}>{t("keep.look")}</MenuItem>}
            {k.life === "paused" ? (
              <MenuItem onClick={() => doIt({ action: "resume" })}>{t("og.resume")}</MenuItem>
            ) : (
              <MenuItem onClick={() => doIt({ action: "pause" })}>{t("keep.pause")}</MenuItem>
            )}
            <MenuItem onClick={() => (setOpen(false), openKeep(k.id))}>{t("auto.open")}</MenuItem>
          </Menu>,
          document.body,
        )}
    </div>
  );
}

// ---------- the page ----------

/** Words into the composer, never sent; a draft already there is kept above them. */
export function startAuto(words: string) {
  const had = A.draft.trim();
  A.fillComposer(had ? `${had}\n${words}` : words);
}

const EXAMPLES = ["auto.eg.clock", "auto.eg.watch", "auto.eg.hand"] as const;

/** This session's choice for the paused ones: folded until asked for. */
let pausedOpen = false;

export function AutoRosterView({ room }: { room: string }) {
  const r = rosterNow();
  const none = !r.rows.length && !r.paused.length;
  const face = none ? "idle" : r.needs ? "needsyou" : r.rows.some((x) => x.row.mark === "work") ? "working" : "idle";
  const add = <Btn kind={none ? "primary" : "secondary"} size="sm" label={t("auto.new")} onClick={() => startAuto(t("auto.new.fill"))} />;
  return (
    <div class={`ar-page r-${room}${none ? " none" : ""}`}>
      <header class="ar-top">
        {(none || room !== "phone") && <Avatar size={none ? 56 : 40} state={face} />}
        <h1>{none ? t("auto.none") : rosterWords(r)}</h1>
        {add}
      </header>
      {none && (
        <section class="ar-egs" aria-label={t("auto.egs")}>
          <h2>{t("auto.egs")}</h2>
          <div class="ar-sheet">
            {EXAMPLES.map((k) => (
              <button key={k} class="ar-eg" onClick={() => startAuto(t(k))}>
                <span>{t(k)}</span>
                <Chev />
              </button>
            ))}
          </div>
        </section>
      )}
      {r.rows.length > 0 && (
        <div class="ar-sheet">
          {r.rows.map((x) => (
            <Row key={x.k.id} {...x} />
          ))}
        </div>
      )}
      {r.paused.length > 0 && (
        <section class="ar-paused">
          <button class="fold-line" aria-expanded={pausedOpen} onClick={() => ((pausedOpen = !pausedOpen), A.changed())}>
            <span>{t("auto.paused", r.paused.length)}</span>
            <Chev open={pausedOpen} />
          </button>
          {pausedOpen && (
            <div class="ar-sheet">
              {r.paused.map((x) => (
                <Row key={x.k.id} {...x} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

// ---------- a task that follows one thing ----------

/** Its rhythm, its rounds and its pause, on its own opened page (it is a task, never an Auto). */
export function FollowStrip({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  const at = useRef<HTMLSpanElement>(null);
  const k = A.S.followOf(task.id);
  if (!k || finished(task) || (k.life !== "on" && k.life !== "paused")) return null;
  const paused = k.life === "paused";
  const act = (a: Act) => (setOpen(false), A.keepAction(keepKey(k.id, a.action), k.id, a));
  const says = paused ? (k.pausedUntil ? t("keep.beat.pausedUntil", soon(k.pausedUntil)) : t("keep.beat.paused")) : k.everyMs ? alone(t("keep.edit.every", rhythm(k.everyMs))) : t("auto.follow.back");
  const fact = autoRow(k).fact;
  const bad = fact && (fact.kind === "failing" || fact.kind === "failed" || fact.kind === "late") ? factWords(fact, k.health) : "";
  const move = moveOf(k);
  const rounds = k.roundsRun > 0 && <Btn kind="text" size="sm" chev label={t(k.roundsRun === 1 ? "auto.follow.round" : "auto.follow.rounds", k.roundsRun)} onClick={() => openKeep(k.id)} />;
  // D1229: stopped by them: the block under the head says so and has Continue; here only its rounds so far.
  if (heldStands(task)) return rounds ? <div class="ar-follow">{rounds}</div> : null;
  return (
    <div class="ar-follow">
      <span class="says">{says}</span>
      {bad && <span class="bad">{bad}</span>}
      {move && <Btn kind="text" size="sm" label={t("og.move")} onClick={move} />}
      {rounds}
      <span class="acts">
        {paused ? (
          <Btn kind="secondary" size="sm" label={t("og.resume")} busy={A.acting(keepKey(k.id, "resume"))} onClick={() => act({ action: "resume" })} />
        ) : (
          <>
            {!k.running && <Btn kind="text" size="sm" label={t("keep.look")} busy={A.acting(keepKey(k.id, "look_now"))} onClick={() => act({ action: "look_now" })} />}
            <span ref={at}>
              <Btn kind="text" size="sm" menu label={t("keep.pause")} expanded={open} busy={A.acting(keepKey(k.id, "pause"))} onClick={() => setOpen(!open)} />
            </span>
          </>
        )}
      </span>
      {open &&
        createPortal(
          <Menu class="pmenu" label={t("keep.pause")} anchor={at} onClose={() => setOpen(false)}>
            {PAUSES.map((p) => (
              <MenuItem key={p.key} onClick={() => act({ action: "pause", ...((u) => (u ? { until: u } : {}))(p.until(Date.now())) })}>
                {t(p.key)}
              </MenuItem>
            ))}
          </Menu>,
          document.body,
        )}
    </div>
  );
}

