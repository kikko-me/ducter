// Work over time on the phone (D112–D115): what a wait waits for (a small clay thing in a
// bubble) and its deadline groove with Ducter sitting at now; the try pebbles of a keep-going
// loop; the routine shelf and a routine's proposal card, each with one strip of beads for its
// next runs. Time is drawn; words are its quiet caption. How a wait checks (the command, how
// often, who judges) is only in the opened task, folded under How it checks. Copy: i18n.ts.
import type { Bodies, CheckSpec, RoutineView, UntilView, WaiterView } from "@ducter/protocol";
import { detect, inLanguage, scriptOfLang, words as byLang } from "@ducter/protocol/src/lang.ts";
import { DEFAULT_EVERY_MS, describeCheck, describePredicate } from "@ducter/protocol/src/checks.ts";
import { comesAt, waitForm, waitsSince } from "@ducter/protocol/src/wait-time.ts";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { A } from "./app.ts";
import { figArt, PartnerMark } from "./partners.tsx";
import { cjkPad, clock, day, harnessName, md, splitFacts, when } from "./format.ts";
import { Btn, Chev, Toggle } from "./controls.tsx";
import { stoppedWait, storyOf } from "./onhand.tsx";

const pad = (s: string) => cjkPad(A.L, s);
/** t with a time padded from the Chinese around it, without stray spaces at the ends or before punctuation. */
const tp = (key: string, v: string) => t(key, pad(v)).trim().replace(/ ([，。；：])/g, "$1");
import { attention, finished, heldBy, leftStopped, ownRun, title, type Task } from "./store.ts";
import { Facts } from "./controls.tsx";
import { UsageWhy } from "./usage-week.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** Which clay thing a wait shows: a PR, a cloud (CI, anything online), an envelope, a clock, a file. */
export function glyphOf(w: Pick<WaiterView, "check" | "event"> | undefined): "wait_pr" | "wait_ci" | "wait_mail" | "wait_clock" | "wait_file" {
  if (!w) return "wait_ci";
  if (w.event) return w.event.service === "gmail" || /mail|message/.test(w.event.trigger) ? "wait_mail" : "wait_ci";
  const argv = w.check?.argv ?? [];
  if (!argv.length) return "wait_clock";
  const cmd = argv[0]!.split("/").pop();
  if (cmd === "gh" && argv[1] === "pr" && argv[2] !== "checks") return "wait_pr";
  if (["test", "stat", "ls", "cat", "head", "tail", "wc", "grep"].includes(cmd ?? "")) return "wait_file";
  return "wait_ci";
}

/** The bubble with what it waits for. Still: it never moves on its own (D77). */
export function WaitBubble({ w, size = "sm" }: { w?: Pick<WaiterView, "check" | "event">; size?: "sm" | "lg" }) {
  return (
    <span class={`wait-bub ${size}`} aria-hidden="true">
      <img src={`app/art/${glyphOf(w)}.webp`} alt="" draggable={false} />
    </span>
  );
}

/** What it waits for, named as awaited: "等 PR #1592 通过" / "Waiting until PR #1592 passes". */
export function waitLine(reason: string): string {
  let r = reason.trim();
  // D496: a condition the task wrote in another language than the screen's is its own words,
  // quoted under the screen's, never glued into a sentence of another language ("等 PR #10847 is merged").
  const d = r ? detect(r) : undefined;
  if (d && !inLanguage(r, A.L.lang) && (d.sure || d.script !== scriptOfLang(A.L.lang))) return t("wait.quote", r);
  // "Waiting until the domain renewal email arrives": a capital that only starts the sentence goes.
  if (A.L.style.cased && /^[A-Z][a-z]/.test(r)) r = r[0]!.toLowerCase() + r.slice(1);
  return t(`wait.${waitForm(r)}`, !A.L.style.spaced && /^[A-Za-z0-9#]/.test(r) ? ` ${r}` : r);
}

/** What a task's own wait is for; the time of its next round says what the round does, which nothing waits for (D1229). */
export const waitSaid = (w: { reason: string; round?: boolean }): string => (w.round ? roundLine(w.reason) : waitLine(w.reason));
const roundLine = (does: string): string => ((r) => r && r[0]!.toUpperCase() + r.slice(1))(does.trim());

/** What a wait's card says under it, in words: its deadline, or when a timer is due. */
export function waitCaption(w: WaiterView): string {
  if (w.until) return tp("wait.until.cap", (when(A.L, w.until)));
  if (w.at && !w.check && !w.event) return t("waiter.at", when(A.L, w.at));
  return "";
}

const frac = (from: string | undefined, to: string | undefined) => {
  const a = Date.parse(from ?? ""), b = Date.parse(to ?? "");
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return undefined;
  return Math.min(1, Math.max(0, (Date.now() - a) / (b - a)));
};

/** D546: whose a wait is: its task's partner, else the partner that set it (absent: the default). */
export function waitOwner(w: WaiterView): string | undefined {
  return (w.taskId ? A.S.tasks.get(w.taskId)?.card?.persona : undefined) ?? w.persona;
}

/** The deadline groove: a sunken clay groove from when it started to its deadline, the little
 *  Ducter on its bench sitting at now. Only for a wait with a deadline. */
export function Groove({ w }: { w: WaiterView }) {
  // Ducter moves only as time does: draw again after about a three-hundredth of the wait.
  const [, tick] = useState(0);
  const span = Date.parse(w.until ?? "") - Date.parse(w.armedAt ?? "");
  useEffect(() => {
    if (!(span > 0)) return;
    const h = setInterval(() => tick((n) => n + 1), Math.max(1000, span / 300));
    return () => clearInterval(h);
  }, [span]);
  const f = frac(w.armedAt, w.until);
  if (f === undefined) return null;
  const pct = `${Math.round(f * 1000) / 10}%`;
  return (
    <span class="groove-track" role="img" aria-label={waitCaption(w)} data-look={A.lookOf(waitOwner(w))}>
      <span class="groove" />
      <span class="gone" style={{ width: pct }} />
      <span class="who" style={{ left: pct }}>
        <img src={figArt("waiting", A.wearOf(waitOwner(w)))} alt="" draggable={false} />
      </span>
      <span class="end" />
    </span>
  );
}

/** A keep-going loop's goal, as everyone reads it (D115): when it can be counted (checks that
 *  must pass, or items a judge counted), a row of clay lights lit as they pass ("6 盏灯里亮了 4
 *  盏", "16 处里好了 12 处"); when nothing can be counted, no picture of progress at all: Ducter
 *  at work and the latest try in one line ("第 2 次 · 还在改"). */
export function Goal({ u, big }: { u: UntilView; big?: boolean }) {
  const last = [...u.tries].reverse().find((x) => x.progress);
  const met = u.state === "met";
  const n = nowTry(u);
  if (last?.progress && last.progress.total > 0) {
    const { total, unit } = last.progress;
    const done = met ? total : last.progress.done;
    // More than twelve: ten lights, each a tenth.
    const slots = total <= 12 ? total : 10;
    const lit = total <= 12 ? done : Math.round((done / total) * 10);
    const words = countWords(done, total, unit);
    return (
      <span class={`goal lights${big ? " big" : ""}`} role="img" aria-label={words}>
        <span class="row-of">
          {Array.from({ length: slots }, (_, i) => (
            <img key={i} src={`app/art/${i < lit ? "goal_light_on" : "goal_light_off"}.webp`} alt="" draggable={false} />
          ))}
        </span>
        <Facts class="cap" items={[words, t("until.n", n)]} />
      </span>
    );
  }
  const latest = u.tries.at(-1);
  // D291: which try, and what the latest one says, each its own element.
  return (
    <span class={`goal plain${big ? " big" : ""}`}>
      {!met && <img class="worker" src="app/art/working.webp" alt="" draggable={false} />}
      {met ? <span class="cap">{t("until.met", u.tries.length)}</span> : <Facts class="cap" items={[t("until.n", n), latest ? latest.summary : t("until.now")]} />}
    </span>
  );
}

/** The try it is on; resting (D1175), the last one it made. */
const nowTry = (u: UntilView) => u.tries.length + (u.state === "on" && !u.rests ? 1 : 0);

/** "6 盏灯里亮了 4 盏" / "4 of 6 lights on", or for items a judge counted "16 处里好了 12 处" / "12 of 16 done". */
function countWords(done: number, total: number, unit?: "checks" | "items"): string {
  const key = unit === "items" ? "until.items" : "until.lights";
  return t(key, done, total);
}

/** A keep-going loop's line under its goal: only how it ended (while it runs, the goal says it). */
export function untilLine(u: UntilView): string {
  if (u.state === "met") return t("until.met", u.tries.length);
  if (u.state === "stopped") return t(`until.stop.${u.stop ?? "max"}`, u.tries.length);
  return "";
}

/** D1175: a judged goal in the opened task: its lights, each with the part it stands for. What a part waits
 *  on is said here unless the task rests on it: then the line under its title says so already. */
function Parts({ u, parts }: { u: UntilView; parts: NonNullable<UntilView["parts"]> }) {
  const on = (p: (typeof parts)[number]) => u.state === "met" || p.state === "done";
  return (
    <div class="goal parts">
      <Facts class="cap" items={[countWords(parts.filter(on).length, parts.length, "items"), t("until.n", nowTry(u))]} />
      <ul>
        {parts.map((p) => (
          <li key={p.what} class={on(p) ? "on" : ""}>
            <img src={`app/art/${on(p) ? "goal_light_on" : "goal_light_off"}.webp`} alt="" draggable={false} />
            <span>
              {p.what}
              <span class="sr">{t(on(p) ? "until.part.done" : "until.part.left")}</span>
              {!on(p) && p.on && u.state === "on" && !u.rests && <small>{t("until.part.waits", p.on)}</small>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The keep-going loop in an opened task: the goal first, then each try in a quiet line; how it
 *  judges, folded. */
export function TryStrip({ task }: { task: Task }) {
  const u = A.S.untilOf(task);
  // D1138: a goal that ended is not what a task at work is on now.
  if (!u || (u.state !== "on" && ["working", "queued"].includes(attention(task)))) return null;
  return (
    <section class="section">
      <h2 class="sec-title">{t("until.title", u.condition)}</h2>
      {u.parts && u.parts.length > 1 ? <Parts u={u} parts={u.parts} /> : <><Goal u={u} big />
      <ol class="tries">
        {u.tries.map((x) => (
          <li key={x.n}>
            <b>{t("until.n", x.n)}</b> {x.progress ? countWords(x.progress.done, x.progress.total, x.progress.unit) : x.summary}
          </li>
        ))}
      </ol></>}
      <div class="small">{t("until.rule", u.maxTries)}</div>
      <details class="how">
        <summary>{t("wait.how.title")}</summary>
        <div class="kv">
          <span class="k">{t("wait.looks.at")}</span>
          <span class="v">{u.check ? <CheckLine spec={u.check} /> : t("until.judge.report")}</span>
          <span class="k">{t("until.stops")}</span>
          <span class="v">{t("until.stops.v", u.maxTries)}</span>
        </div>
      </details>
      {u.state === "on" && (
        <div class="btns">
          <button class="btn text" onClick={() => A.untilAction(task.id)}>{t("until.stop")}</button>
        </div>
      )}
    </section>
  );
}

function CheckLine({ spec }: { spec: CheckSpec }) {
  return (
    <>
      <code class="check">{describeCheck(spec)}</code>
      <span class="sub">{t("wait.met_when", describePredicate(spec.succeedWhen))}</span>
    </>
  );
}

const minutes = (ms?: number) => Math.max(1, Math.round((ms ?? 0) / 60_000));

/** D279: when a wait comes back on its own, from the waiter's own times, never a model: the next
 *  look (a check, an event that is polled) or the time it wakes; nothing when it only comes back when
 *  something happens. */
/** D1280: how long it has waited, by the records: 「等了 20 分钟」, 「等了 2 天」; "" when they don't say, or only just. */
export function waitedWords(w: WaiterView | undefined, now = Date.now()): string {
  const m = Math.floor((now - Date.parse(waitsSince(w) ?? "")) / 60_000);
  return !(m >= 1) ? "" : m < 60 ? t("row.waited.min", m) : m < 48 * 60 ? t("row.waited.hour", Math.floor(m / 60)) : t("row.waited.day", Math.floor(m / 1440));
}
/** From two days on a wait stands out. */
export const waitsLong = (w: WaiterView | undefined, now = Date.now()): boolean => !w?.limit && now - Date.parse(waitsSince(w) ?? "") >= 48 * 3600_000;
/** D1280: the time this wait may promise (comesAt), with what its task waits for. */
/** Two days or more, and nobody knows until when. */
export const longWait = (x: Task, now = Date.now()): boolean => ((w) => attention(x) === "blocked" && waitsLong(w, now) && !(Date.parse(comesOf(w) ?? "") > now))(A.S.waiterFor(x.id));
export const comesOf = (w: WaiterView | undefined): string | undefined => {
  const waits = w?.taskId ? A.S.tasks.get(w.taskId)?.card?.truth?.wait : undefined;
  return comesAt(w, waits?.besides ? "" : waits?.key); // a wait besides that has its own time
};

export function backOf(w: WaiterView | undefined, now = Date.now()): { at?: string; left?: number } {
  if (!w) return {};
  const at = w.check || w.event ? w.nextLookAt : w.at;
  const next = Date.parse(at ?? "");
  return Number.isFinite(next) && next > now ? { at, left: next - now } : {};
}

/** Whether an opened task rests on a wait of its own, said once in its block under the head: the head's
 *  line and the transcript's end line both leave it to that block (D1154). */
export const waitStands = (task: Task): boolean => (attention(task) === "blocked" || !!ownRun(task)) && !!A.S.waiterFor(task.id);

const DAY_MS = 86_400_000;

/** 接着做 / Continue: the one button that sets a stopped task going again, on its row and on its own page. */
export function GoOn({ id, about, words }: { id: string; about: string; words?: string }) {
  const key = `past:${id}:continue`;
  return <Btn kind="secondary" size="sm" label={A.acting(key) ? t("onhand.quiet.go.busy") : t("onhand.quiet.go")} busy={A.acting(key)} about={about} onClick={() => A.continueTask(key, id, words ?? t("onhand.quiet.go"))} />;
}

/** What a task the person stopped was waiting for (or what its rounds do), in the words it had while it waited (D1229); "" when nothing. */
export const heldFor = (task: Task): string => finished(task) || attention(task) === "needs_you" ? "" : ((h) => (h?.name ? waitSaid({ reason: h.name, round: h.kind === "rounds" }) : ""))(heldBy(task));

/** D1229: whether its page says it is stopped, with Continue. One that stopped by itself has its bar over the composer (D1171). */
export const heldStands = (task: Task): boolean => attention(task) === "blocked" && (leftStopped(task) || (!!heldBy(task) && !stoppedWait(task)));

/** D1229: finished, or asking, and their Stop stands on it all the same: its state stays, and one block says the rest. */
export const heldBeside = (task: Task): boolean => !!heldBy(task) && !stoppedWait(task) && (finished(task) || attention(task) === "needs_you");

/** Why nothing comes by itself now, or that the time it had has passed. */
export function heldWhy(task: Task, now = Date.now()): string {
  const h = heldBy(task) ?? {};
  if (h.away) return tp("held.away", h.away);
  if (h.round?.goal) return t("held.goal", h.round.name);
  if (h.round) return h.round.next ? t(day(A.L, h.round.next, now) === day(A.L, new Date(now).toISOString(), now) ? "held.round.at" : "held.round.day", h.round.name, pad(soonish(h.round.next, now))) : t("held.round", h.round.name);
  if (finished(task)) return t("held.over");
  if (attention(task) === "needs_you") return t("held.asks");
  const past = (iso?: string) => !!iso && Date.parse(iso) <= now;
  if (past(h.at)) return tp("held.passed", soonish(h.at!));
  if (past(h.until)) return tp("held.passed.until", soonish(h.until!));
  return t(h.kind === "look" ? "held.look" : h.kind === "time" ? "held.time" : h.kind === "rounds" ? "held.rounds" : "held.rest");
}

/** heldWhy and, a fact of its own, how much came in while it was stopped. */
export function heldSays(task: Task): string[] {
  const n = heldBy(task)?.came ?? 0;
  return [heldWhy(task), ...(n ? [n === 1 ? t("held.came.one") : t("held.came", n)] : [])];
}

/** The Auto whose next round runs all the same: only this round is stopped, so the way to pause it stands beside Continue. */
export const heldRound = (task: Task) => ((r) => (r && !r.goal ? r : undefined))(heldBy(task)?.round);

/** A stopped task's one row: its Continue, the steps it offers besides, then the quiet rest. */
export type HeldActs = (go: ComponentChildren, rest: ComponentChildren) => ComponentChildren;

/** D1229: a task the person stopped, where its wait stood: what it waited for still, why it isn't looking now, and Continue.
 *  acts puts a finished task's own next steps in the one row, after Continue. */
function HeldCard({ task, titled, acts }: { task: Task; titled?: boolean; acts?: HeldActs }) {
  const what = titled ? "" : heldFor(task);
  const auto = heldRound(task);
  const pause = auto ? `ongoing:routine:${auto.id}:pause` : "";
  const go = <GoOn id={task.id} about={title(task)} />;
  const rest = auto && <Btn kind="text" size="sm" label={t("held.pause")} busy={A.acting(pause)} about={auto.name} onClick={() => A.ongoingAction(pause, "routine", auto.id, { action: "pause" })} />;
  return (
    <section class="watch wait-held">
      {what && <p class="watch-for">{what}</p>}
      <div class="watch-facts">
        {heldSays(task).map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
      {acts ? acts(go, rest) : <div class="btns">{go}{rest}</div>}
    </section>
  );
}

/** An opened task resting on its wait, said once (D1154): what it waits for; then, muted,
 *  each fact its own: when it looks again, how often, when it last looked and what it found, and the day
 *  it gives up once that is within a day, with how it checks behind the chevron after the last; then 现在就去看一次 and 不用再去看了. A wait
 *  on a time alone is its first line, and the state above says when. When it comes true, one line says
 *  so, then the task carries on. titled: the page's title is what it waits for already. */
export function WatchCard({ task, wakes, wokeAt, titled, acts }: { task: Task; wakes: number; wokeAt: number; titled?: boolean; acts?: HeldActs }) {
  const w = A.S.waiterFor(task.id);
  const [how, setHow] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(h);
  }, []);
  const held = !w && (heldStands(task) || heldBeside(task));
  const met = !w && !held && A.S.justArrived(task.id, Date.now(), 2600);
  useEffect(() => {
    if (!met) return;
    const h = setTimeout(() => tick((n) => n + 1), 2700);
    return () => clearTimeout(h);
  }, [met]);
  if (met)
    return (
      <section class="watch met" role="status">
        <p class="watch-for">{t("watch.met")}</p>
      </section>
    );
  if (held) return <HeldCard task={task} {...(titled ? { titled } : {})} {...(acts ? { acts } : {})} />;
  if (!w || !waitStands(task)) return null;
  const said = titled ? null : <p class="watch-for">{storyOf(task).words}</p>;
  if (w.limit) return <LimitCard w={w} said={said} />;
  if (!w.check && !w.event) return said && <section class="watch">{said}</section>;
  const left = backOf(w).left;
  const looks = wakes + (w.looks ?? 0);
  const looked = Date.parse(w.lastLookAt ?? "") || 0;
  const last = Math.max(looked, wokeAt || 0);
  const ends = w.until ? waitCaption(w) : "";
  const soonOver = !!w.until && Date.parse(w.until) - Date.now() < DAY_MS;
  const facts = [
    left ? nextWords(left) : "",
    w.check ? t("wait.every", minutes(w.everyMs ?? DEFAULT_EVERY_MS)) : t("wait.each_new"),
    last ? tp("watch.last", soonish(new Date(last).toISOString())) : "",
    last ? (looked >= (wokeAt || 0) ? t("watch.nothing") : (A.S.looksOf(task).at(-1)?.summary ?? "")) : "",
    soonOver ? ends : "",
  ].filter(Boolean);
  const tip = [looks > 1 ? t("watch.tally", looks) : looks ? t("watch.tally.one") : "", soonOver ? "" : ends].filter(Boolean).join("\n");
  return (
    <section class="watch">
      {said}
      <div class="watch-facts" title={tip || undefined}>
        {facts.map((f, i) => (
          <span key={f}>
            {f}
            {/* The chevron stays beside the last fact, wherever that wraps. */}
            {i === facts.length - 1 && (
              <button type="button" class="watch-how" aria-expanded={how} aria-label={t("wait.how.title")} title={t("wait.how.title")} onClick={() => setHow(!how)}>
                <Chev open={how} />
              </button>
            )}
          </span>
        ))}
      </div>
      {how && <WaitHow task={task} brief />}
      <div class="btns">
        <Btn kind="secondary" size="sm" label={t("wait.look")} onClick={() => A.waiterAction(w.waiterId, "look")} />
        <Btn kind="text" size="sm" label={t("wait.cancel")} onClick={() => A.waiterAction(w.waiterId, "cancel")} />
      </div>
    </section>
  );
}

/** When a watch looks next, in a few words (D355): "20 分钟后再看" / "Next look in 20 min". */
function nextWords(ms: number): string {
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return m < 60 ? t("watch.next.min", m) : m < 48 * 60 ? t("watch.next.hour", Math.round(m / 60)) : t("watch.next.day", Math.round(m / 1440));
}

/** When a wait comes back, as its state (D279), where a time is known; else how long it has waited (D1280): "21:59 回来" / "Back at 21:59", "有动静就回来" /
 *  "Back when it happens"; "" for a wait that doesn't come back on its own. */
export function backWords(w: WaiterView | undefined, now = Date.now()): string {
  if (!w) return "";
  if (w.limit) return limitState(w, now);
  const at = comesOf(w);
  if (at && Date.parse(at) > now) return backAt(at, now);
  const waited = waitedWords(w, now); // D1280: its next look is no time it comes back at
  return waited ? waited[0]!.toUpperCase() + waited.slice(1) : w.event ? t("watch.back.when") : "";
}

/** D297: when a limit wait comes back: the reset itself (its grace minute left out), or the next try. */
export function limitAt(w: WaiterView): string | undefined {
  const at = Date.parse(w.at ?? "");
  if (!Number.isFinite(at)) return undefined;
  return new Date(w.limit?.resetKnown ? at - LIMIT_GRACE_MS : at).toISOString();
}

/** D297: a task waiting on its agent's limit, as its state: 额度 3:12 恢复 / Limit resets 3:12. */
export function limitState(w: WaiterView, now = Date.now()): string {
  const at = limitAt(w);
  return w.limit?.resetKnown && at && Date.parse(at) > now ? t("limit.state", soonish(at, now)) : t("limit.state.unknown");
}

/** D297: the reset's grace minute (core/src/limits.ts RESET_GRACE_MS). */
const LIMIT_GRACE_MS = 60_000;

/** D297: a task resting on its agent's usage limit, under what it waits for and its state (which says when
 *  a known one resets): when it tries again if the reset isn't known, what used most of it, Hand it to {agent} now when another signed-in agent can take it, Stop waiting, and under them the choice to
 *  hand off right away next time. */
export function LimitCard({ w, said }: { w: WaiterView; said?: ComponentChildren }) {
  const l = w.limit!;
  const at = limitAt(w);
  const to = l.handTo;
  return (
    <section class="watch limit">
      {said}
      <div class="watch-facts">
        {at && !l.resetKnown && <span>{t("limit.back.unknown", soonish(at))}</span>}
        {/* D591: what used most of this agent this week. */}
        <UsageWhy harness={l.harness} {...(w.taskId ? { taskId: w.taskId } : {})} />
      </div>
      <div class="btns">
        {to && <button class="btn secondary" onClick={() => A.waiterAction(w.waiterId, "handoff")}>{t("limit.handoff", harnessName(to.harness))}</button>}
        <button class="btn text" onClick={() => A.waiterAction(w.waiterId, "cancel")}>{t("limit.cancel")}</button>
      </div>
      {(to || w.limitAuto) && <Toggle label={t("limit.auto")} checked={!!w.limitAuto} onChange={(v) => A.setSettings({ limitHandoff: v })} />}
    </section>
  );
}

/** A time of day, with its day only when it isn't today. */
/** "Back at 21:59", or with its day "Back tomorrow 9:00". */
export const backAt = (iso: string, now = Date.now()): string => tp(day(A.L, iso, now) === day(A.L, new Date(now).toISOString(), now) ? "watch.back" : "watch.back.day", soonish(iso, now));

function soonish(iso: string, now = Date.now()): string {
  return day(A.L, iso, now) === day(A.L, new Date(now).toISOString(), now) ? clock(iso) : when(A.L, iso, now);
}

/** How a wait checks: the check itself and its judge, how often and when it last looked, what it saw.
 *  brief: under a block that already says how often and when. */
export function WaitHow({ task, brief }: { task: Task; brief?: boolean }) {
  const w = A.S.waiterFor(task.id);
  if (!w || (!w.check && !w.event)) return null;
  const looks = A.S.looksOf(task);
  const n = w.looks ?? looks.length;
  return (
    <div class="kv">
      <span class="k">{t("wait.looks.at")}</span>
      <span class="v">
        {w.check ? <CheckLine spec={w.check} /> : t("wait.event", w.event!.connection, w.event!.trigger)}
        {w.judge && <span class="sub">{t("wait.judge", w.judge)}</span>}
      </span>
      {!brief && (
        <>
          <span class="k">{t("wait.often")}</span>
          <span class="v">
            {w.event ? t("wait.each_new") : t("wait.every", minutes(w.everyMs))}
            {w.lastLookAt && <span class="sub">{tp("wait.last", when(A.L, w.lastLookAt))}</span>}
          </span>
        </>
      )}
      {looks.length > 0 && (
        <>
          <span class="k">{t("wait.looks")}</span>
          <span class="v">
            <span>{n === 1 ? t("watch.tally.one") : t("watch.tally", n)}</span>
            {looks.slice(-6).map((l, i) => (
              <span class="sub" key={i}>{l.summary}</span>
            ))}
          </span>
        </>
      )}
    </div>
  );
}

/** The desk calendar's words: under the date, its month or weekday; a monthly date as "1 号" / 1. */
const BADGE: Record<"zh" | "en", { month(d: Date): string; weekday(d: Date): string; monthDay(d: Date): string | number }> = {
  zh: { month: (d) => `${d.getMonth() + 1} 月`, weekday: (d) => ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][d.getDay()]!, monthDay: (d) => `${d.getDate()} 号` },
  en: { month: (d) => d.toLocaleString("en", { month: "short" }), weekday: (d) => d.toLocaleString("en", { weekday: "short" }), monthDay: (d) => d.getDate() },
};
/** A routine's next run on a clay tear-off desk calendar (D115): the date big, its weekday (or
 *  "1 号" for a monthly one) under it, a few pages behind to say it comes again. */
export function CalendarBadge({ r, big }: { r: RoutineView; big?: boolean }) {
  const next = r.nextAt ?? r.upcoming?.[0];
  if (!next) return null;
  const d = new Date(next);
  // A monthly one, and a one-time start (D185), say the month under the date.
  const monthly = r.trigger.kind === "time" && (r.trigger.every === "month" || r.trigger.every === "once");
  const w = byLang(BADGE, A.L.lang);
  const sub = monthly ? w.month(d) : w.weekday(d);
  return (
    <span class={`cal-badge${big ? " big" : ""}`} role="img" aria-label={when(A.L, next)}>
      <img src="app/art/routine_calendar.webp" alt="" draggable={false} />
      <b>{monthly ? w.monthDay(d) : d.getDate()}</b>
      <em>{sub}</em>
    </span>
  );
}

/** The next few runs, for the proposal card: each date its own fact (D291). */
function nextFew(r: RoutineView): string[] {
  return (r.upcoming ?? []).slice(0, 4).map((x) => md(x));
}

/** Why a routine is paused, in words: "已暂停：连着 3 次你没看", "已暂停：你停下的". */
export function pausedWhy(r: RoutineView): string {
  const why = r.pauseReason ?? "asked";
  if (why !== "asked") return t(`routine.paused.${why}`);
  return r.pausedBy === "user" ? t("routine.paused.by_you") : t("routine.paused.by_partner", A.nameOf(r.persona));
}

/** D245: how late a run started, said only when it was: "晚了 12 分钟 / 12 min late"; its own fact (D291). */
function lateWords(min: number | undefined): string {
  if (!min) return "";
  return min < 90 ? t("routine.late.m", min) : t("routine.late.h", Math.round(min / 60));
}

/** D245: what it costs, honestly: a watch or a check looks without the AI; only a run spends. */
function routineCost(r: RoutineView): string {
  if (r.trigger.kind !== "condition" || r.trigger.judge) return t("routine.cost");
  return t(r.trigger.watch ? "routine.cost.change" : "routine.cost.when");
}

/** One routine on the shelf: its name and when in words, its next runs as beads, then where it
 *  stands, with Pause / Resume. */
export function RoutineRow({ r }: { r: RoutineView }) {
  const paused = r.state === "paused";
  const once = r.trigger.kind === "time" && r.trigger.every === "once"; // D185: a start at a time
  const lines: string[] = [];
  if (paused) lines.push(pausedWhy(r));
  else if (r.running) lines.push(t("routine.running"));
  // D245: kept from running by an account error: why in words, and when it tries again by itself.
  else if (r.backoff) lines.push(t(`routine.cant.${r.backoff.trouble}`), tp("routine.retry", when(A.L, r.backoff.nextTryAt)));
  else if (once) lines.push(t("routine.once.starts"));
  else if (r.lastRun?.state === "failed" && r.lastRun.retryAt) lines.push(tp("routine.retry", when(A.L, r.lastRun.retryAt)));
  else if (r.nextAt) lines.push(tp("routine.next", (when(A.L, r.nextAt))));
  if (r.lastRun) lines.push(tp(`routine.last.${r.lastRun.state}`, (day(A.L, r.lastRun.at))), lateWords(r.lastRun.lateMin));
  return (
    <div class={`row routine${paused ? " paused" : ""}`}>
      {r.trigger.kind === "time" ? (
        <CalendarBadge r={r} />
      ) : (
        <WaitBubble w={{ check: r.trigger.check, event: r.trigger.event }} />
      )}
      <span class="main">
        <span class="t">
          <PartnerMark persona={r.persona} />
          {r.name}
        </span>
        {/* A condition routine's name already says its condition. */}
        {r.trigger.kind === "time" && !r.name.includes(r.triggerWords) && <span class="m">{r.triggerWords}</span>}
        {lines.some(Boolean) && (
          <span class="m cap">
            <Facts items={lines} />
          </span>
        )}
      </span>
      {once && !paused ? (
        <button class="btn text sm" onClick={() => A.routineAction(r.routineId, "end")}>{t("routine.cancel")}</button>
      ) : paused ? (
        <button class="btn secondary sm" onClick={() => A.routineAction(r.routineId, "resume")}>{t("routine.resume")}</button>
      ) : (
        <button class="btn text sm" onClick={() => A.routineAction(r.routineId, "pause")}>{t("routine.pause")}</button>
      )}
    </div>
  );
}

/** The shelf at the bottom of On hand: every routine that is on or paused. */
export function RoutineShelf() {
  const list = A.S.routines().filter((r) => r.state === "active" || r.state === "paused");
  if (!list.length) return null;
  return (
    <section class="section shelf">
      <h3>
        {t("lane.routines")} <span class="n">{list.length}</span>
      </h3>
      {list.map((r) => (
        <RoutineRow key={r.routineId} r={r} />
      ))}
    </section>
  );
}

/** A routine's proposal card body (D29): when (words and its next runs as beads), what it
 *  does, how it reports, what it may touch, what it costs in plain words, its review date. */
export function RoutineFacts({ routineId }: { routineId: string }) {
  const r = A.S.routine(routineId);
  if (!r) return null;
  return (
    <div class="kv routine-facts">
      <span class="k">{t("routine.when")}</span>
      <span class="v">
        {r.trigger.kind === "time" ? (
          <span class="when-cal">
            <CalendarBadge r={r} big />
            <span>
              {/* D291: the clock and its zone are two facts, never one dot-joined line. */}
              <Facts items={splitFacts(r.triggerWords)} />
              {nextFew(r).length > 0 && (
                <span class="sub">
                  <Facts items={nextFew(r)} />
                </span>
              )}
            </span>
          </span>
        ) : (
          <Facts items={splitFacts(r.triggerWords)} />
        )}
      </span>
      <span class="k">{t("routine.does")}</span>
      <span class="v">{r.brief.split("\n")[0]}</span>
      <span class="k">{t("routine.reports")}</span>
      <span class="v">{t(`routine.reports.${r.reports}`)}</span>
      <span class="k">{t("routine.touch")}</span>
      <span class="v">{t(`routine.effect.${r.effect}`)}</span>
      <span class="k">{t("routine.budget")}</span>
      <span class="v">{routineCost(r)}</span>
      <span class="k">{t("routine.review")}</span>
      <span class="v">{tp("routine.review.v", (day(A.L, r.reviewAt)))}</span>
    </div>
  );
}
