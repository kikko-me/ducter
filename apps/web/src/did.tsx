// D300: 替你做过的 / Done for you (design/did.md): every outward action Ducter took for the
// person, day by day: what it sent, paid, called, signed in to or filled, changed, deleted, and
// which accounts it looked at (counts only). Each card says who asked, the Go, where, links its
// task, and offers Undo only where one truly exists. A sheet like Past tasks: a centred panel
// when wide, the whole screen on a phone. Facts are separate elements (D291), never joined.
import type { DidItem, DidKind, ServerFrame } from "@ducter/protocol";
import { DID_GLYPH_STROKE, DID_OUTWARD, DID_TINTS, didGlyph } from "@ducter/protocol";
import { useEffect, useRef } from "preact/hooks";
import { A } from "./app.ts";
import { figArt } from "./partners.tsx";
import { Btn, Facts } from "./controls.tsx";
import { didCounts, didDecided, didFilters, didNothingOut, didUnsure } from "./did-counts.ts";
import { clock, day, keepClauses } from "./format.ts";
import { peerCalled } from "./mem-view.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
type Result = Extract<ServerFrame, { t: "did_result" }>;

const DAY = 24 * 3600_000;
const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** What the sheet holds between renders. */
export const D = {
  q: "",
  kind: "all" as "all" | DidKind,
  days: 7,
  res: undefined as Result | undefined,
  asked: "",
  n: 0,
  undoing: new Set<string>(),
  /** D850 addendum: each item whose 撤回同意 went out, until the list comes back. */
  timer: 0 as unknown as ReturnType<typeof setTimeout> | 0,
};

/** Opens 替你做过的 (On hand's end, the morning note, the Mac's menu). */
export function openDid() {
  D.q = "";
  D.kind = "all";
  D.days = 7;
  D.res = undefined;
  A.sheet = { kind: "did" };
  ask(true);
  A.changed();
}

function ask(now = false) {
  if (D.timer) clearTimeout(D.timer);
  const go = () => {
    D.timer = 0;
    D.asked = `d${++D.n}`;
    const since = new Date(startOfDay(Date.now()) - (D.days - 1) * DAY).toISOString();
    A.send({ t: "did", id: D.asked, query: { since, ...(D.kind !== "all" ? { kinds: [D.kind] } : {}), ...(D.q.trim() ? { q: D.q.trim() } : {}) } });
  };
  if (now) go();
  else D.timer = setTimeout(go, 120);
}

/** did_result from the home (app.ts hands it here). */
export function onDidFrame(f: Result) {
  if (f.id !== D.asked) return;
  D.res = f;
  A.changed();
}

function close() {
  A.sheet = null;
  A.changed();
}

// ---------- the pictures: one drawn glyph per kind, sharper per sub-kind (D211: never emoji; D314: one table with the Mac) ----------

const TINT = DID_TINTS;

export function DidGlyph({ k, sub, size = 20 }: { k: DidKind; sub?: string; size?: number }) {
  return (
    <svg class="pg" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d={didGlyph(k, sub)} fill="none" stroke="currentColor" stroke-width={DID_GLYPH_STROKE} stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

// ---------- words ----------

/** The card's line, from the table by kind and sub-kind (design/did.md). */
/** D443: the row's own words; a filled detail is named in the person's language (电话, not "Phone"). */
export function didOwn(it: DidItem): string | undefined {
  if (it.sub === "auto") return it.asked ? t("did.asked", it.asked) : undefined; // its line is the title already; D1222: what was decided, then the question
  if (it.detail) {
    const k = `did.detail.${it.detail}`;
    const s = t(k);
    if (s !== k) return s;
  }
  return it.line;
}

/** D1265: an agent, named as Agent messaging names it; one nobody named is 另一个 agent / another agent. */
function agentOf(it: DidItem): string {
  const p = it.peer;
  if (p?.mine && p.selfNamed && p.agent) return p.role ? t("peer.yours.role", p.agent, p.role) : t("peer.yours", p.agent);
  const w = peerCalled({ ...p, ...(it.to ? { to: it.to } : {}) }, "out");
  return w.name ?? (w.host ? t("peer.in.host", w.host) : p?.mine ? t("peer.own.someone") : t("did.agent.someone"));
}

export function lineOf(it: DidItem): string {
  const app = it.via || t("did.app");
  // D832 (research/271 §4.1): a send in their words taken back in its window: it never went.
  if (it.undone && it.text !== undefined) return t(it.sub === "mail" ? "did.never.mail" : "did.never.message", it.to ?? "");
  if (it.sub === "agent" && it.unsure) return t("did.l.kept", agentOf(it)); // D1265: written; "sent" only once Mem said so
  if (it.finish) return t(`did.l.finish.${it.finish.state}`, it.to ?? ""); // D1227
  switch (`${it.kind}.${it.sub}`) {
    case "sent.answer":
      return t("did.l.sent.answer", it.to ?? "");
    case "sent.agent":
      return t("did.l.sent.agent", agentOf(it));
    case "sent.mail":
      return t(`did.l.${it.kind}.${it.sub}`, it.to ?? it.via ?? "");
    case "sent.message":
      return it.to ? t("did.l.sent.message", it.to) : t("did.l.sent.message.none");
    case "paid.card":
    case "paid.checkout":
    case "called.call":
    case "filled.signin":
    case "filled.detail":
    case "filled.key":
      return t(`did.l.${it.kind}.${it.sub}`, it.to ?? "");
    case "changed.calendar":
    case "deleted.calendar":
      return t(`did.l.${it.kind}.calendar.${it.cal ?? "create"}`);
    case "changed.merge":
      return it.to ? t("did.l.changed.merge", it.to) : t("did.l.changed.merge.none");
    case "changed.files":
      return t("did.l.changed.files", it.count ?? 0);
    case "read.account":
      return t("did.l.read.account", it.via ?? "");
    // D850: an Auto's act for a teammate: the act itself is the title ("Marked kai's claim E-104 agreed").
    case "changed.auto":
    case "sent.auto":
      // D1222: a step Ducter took is said as done; one only let go, or refused, never is.
      if (it.step) return it.to ? t(`did.l.step.${it.step}`, it.to) : t(`did.l.step.${it.step}.none`);
      if (it.says === "refused") return t("did.l.refused", it.line ?? "");
      return (it.letGo || it.says === "allowed") && it.line ? t("did.l.letGo", it.line) : it.line ?? t("did.l.changed.write", app);
    default:
      return t(`did.l.${it.kind}.${it.sub}`, app);
  }
}

function whoOf(it: DidItem): string {
  if (it.finish?.review) return t("did.finish.review", it.finish.review);
  if (it.who.by === "routine") return t("did.who.routine", it.who.routine ?? it.who.title ?? "");
  if (it.who.by === "auto") return t("did.who.auto", it.who.auto ?? "");
  if (it.who.by === "partner") return t("did.who.partner");
  if (it.who.by === "task" && it.who.title) return t("did.who.task", it.who.title);
  return t("did.who.you");
}

function goOf(it: DidItem): string {
  if (!it.go) return "";
  if (it.go.by === "you") return t("did.go.you", it.go.at ? clock(it.go.at) : "");
  // D774 (#353): a go kept by a tap is said as a tap, never as their words.
  if (it.go.by === "said") return t(it.go.tapped ? "did.go.tapped" : "did.go.said", it.go.words ?? "");
  if (it.go.by === "handed") return it.go.answered ? t("did.go.answered") : it.go.words ? t("did.go.handed", it.go.words) : t(it.undoHow ? "did.go.method" : "did.go.earlier"); // D1222
  if (it.go.by === "standin") return it.go.words ? t("did.go.standin", it.go.words) : t("did.go.standin.default"); // D965; D967 phase 2: a default rests on no quote
  if (it.go.by === "paid") return t("did.go.paid", it.go.at ? clock(it.go.at) : ""); // D436
  if (it.go.by === "words") return t(it.undone ? "did.go.words.never" : "did.go.words", it.go.words ?? ""); // D832 (research/271 §4.1): not sent, only their words
  return t(`did.go.${it.go.by}`);
}

function whereOf(it: DidItem): string {
  const w = it.where;
  if (!w) return "";
  if (w.kind === "ducter_phone" || w.kind === "own_number") return t(`did.where.${w.kind}`);
  if (w.kind === "browser") return w.name ? t("did.where.computer", w.name) : t("did.where.browser");
  // A read or an account's write is said once, as the account itself: "through Gmail" would repeat it.
  if (w.kind === "home") return it.kind === "read" || !w.name || w.name === it.via ? "" : t("did.where.home", w.name);
  return w.name ? t(`did.where.${w.kind}`, w.name) : "";
}

/** The day header's label: 今天, 昨天, else the weekday (its date beside it, its own element). */
function dayLabel(dayStart: number): { name: string; date?: string } {
  const today = startOfDay(Date.now());
  if (dayStart === today) return { name: t("did.day.today") };
  if (dayStart === today - DAY) return { name: t("did.day.yesterday") };
  const d = new Date(dayStart);
  return { name: d.toLocaleDateString(A.L.lang, { weekday: "long" }), date: day(A.L, d.toISOString()) };
}

// ---------- pieces ----------

function undo(it: DidItem) {
  if (!it.undo && !it.undoWrite && !it.undoMem && !it.takeBack && !it.letter) return;
  D.undoing.add(it.id);
  // D961: two memories the partner settled: both kept in Mem, then the list is read again.
  if (it.undoMem) {
    A.send({ t: "mem_undo", seq: it.undoMem.seq });
    setTimeout(() => ask(true), 800);
    A.toast(t("did.undo.sent"));
    return;
  }
  // D1265: a letter that waits: it never goes, and is no longer listed.
  if (it.letter) return void (A.takeBackLetter(it.letter), setTimeout(() => ask(true), 600));
  // D965: an answer given as they said: taken back, the question is theirs again.
  if (it.takeBack) return void (A.standInUndo(it.takeBack.decisionId), setTimeout(() => ask(true), 600));
  // D774 (#353): a connection write done without asking: its inverse runs once, then the list is read again.
  if (it.undoWrite) A.send({ t: "write_undo", callId: it.undoWrite.callId }), setTimeout(() => ask(true), 600);
  else A.folderAction(it.undo!.taskId, "undo");
  A.toast(t("did.undo.sent"));
}

// D834 (research/271 §4.3): a send that says the old thing. The tap is the person speaking: the
// partner drafts the correction from the newer fact and stages it as a card (Ducter wrote it).
function correct(it: DidItem) {
  if (!it.correct) return;
  const to = it.to ? t("did.correct.to", it.to) : "";
  const ask = t(it.correct.kind === "edit" ? "did.edit.ask" : "did.correct.ask", to, it.line ?? it.text ?? "");
  close();
  A.sendMessage(ask);
}

function Card({ it }: { it: DidItem }) {
  const openTask = it.taskId && A.S.tasks.get(it.taskId) ? it.taskId : undefined;
  const folderUndo = !!it.undo && Date.parse(it.undo.until) > Date.now() && !D.undoing.has(it.id);
  const undoable = folderUndo || ((!!it.undoWrite || !!it.undoMem || !!it.takeBack || !!it.letter) && !D.undoing.has(it.id));
  const tint = TINT[it.kind];
  return (
    <div class={`pcard did ${it.kind}${it.undone && it.text !== undefined ? " never" : ""}`} data-id={it.id}>
      <div class="pmain did-main">
        <span class="did-time">{clock(it.at)}</span>
        <span class={`pebble${tint ? ` own tint-${tint}` : " guess"}`} style={{ width: 36, height: 36 }} aria-hidden="true">
          <DidGlyph k={it.kind} sub={it.sub} />
        </span>
        <span class="pbody">
          <span class="pl1">
            {/* An Auto's act names a claim (E-104): its words and ids kept whole, never 「E-」 then 「104」. */}
            <span class="pt">{it.sub === "auto" ? keepClauses(lineOf(it)) : lineOf(it)}</span>
          </span>
          {didOwn(it) && <span class={`pl2 did-what${it.sub === "auto" ? " whole" : ""}`}>{didOwn(it)}</span>}
          {it.text && <span class="did-text">{it.text}</span>}
          <Facts
            class="did-facts"
            items={[
              it.unsure && <b class="unsure">{t(it.waiting ? "did.waiting" : `did.unsure.${it.unsure}`)}</b>,
              it.kind === "read" && it.count ? t("did.times", it.count) : null,
              it.files && it.files.added > 0 && t("did.files", it.files.added),
              it.files && it.files.changed > 0 && t("did.files.changed", it.files.changed),
              it.files && it.files.removed > 0 && t("did.files.removed", it.files.removed),
              whoOf(it),
              goOf(it),
              // D774 (#353): done without asking: undone, or said plainly that it can't be undone here.
              it.undone && t("did.undone"),
              it.noUndo && t("did.noUndo"),
              // D1222: settled without asking: how it is taken back.
              it.undoHow !== undefined && (it.undoHow ? t("did.undoHow", it.undoHow) : t("did.undoTell")),
              it.finish && t("did.finish.stop"),
              whereOf(it),
              it.kind !== "read" && it.via && it.where?.kind === "home" && it.sub !== "agent" && it.sub !== "auto" && t("did.where.home", it.via),
            ]}
          />
        </span>
      </div>
      {/* D850 addendum: the amount has one place, the card's trailing slot level with the title, its ways on under it (a payment's). */}
      {it.amount && <span class="did-amount">{it.amount}</span>}
      {(openTask || it.link || undoable || it.correct) && (
        <span class="pacts on did-acts">
          {folderUndo && <span class="did-until">{t("did.undo.until", day(A.L, it.undo!.until))}</span>}
          {undoable && <Btn kind="secondary" size="sm" label={t(it.takeBack || it.letter ? "standin.undo" : "did.undo")} onClick={() => undo(it)} />}
          {it.correct && <Btn kind="text" size="sm" label={t(it.correct.kind === "edit" ? "did.edit" : "did.correct")} onClick={() => correct(it)} />}
          {it.link && <Btn kind="text" size="sm" label={t("did.see")} onClick={() => window.open(it.link, "_blank", "noopener")} />}
          {openTask && <Btn kind="text" size="sm" label={t("did.open")} onClick={() => (close(), A.go({ name: "task", id: openTask }))} />}
        </span>
      )}
    </div>
  );
}

function Chips() {
  const counts = D.res?.counts ?? {};
  const keys = didFilters(counts, D.kind);
  if (!keys.length) return null;
  return (
    <div class="pchips" role="radiogroup">
      {keys.map((k) => (
        <button key={k} role="radio" aria-checked={D.kind === k} class={`pchip${D.kind === k ? " on" : ""}`} onClick={() => ((D.kind = D.kind === k ? "all" : k), ask(true), A.changed())}>
          <span>{t(`did.k.${k}`)}</span>
          {k !== "all" && counts[k] ? <span class="did-n">{counts[k]}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** D1222: settled without asking, with nothing changed by it: said as decided, never as a change. */
const unsureOf = (items: DidItem[]) => ((n) => (n ? [t("did.n.unsure", n)] : []))(didUnsure(items)); // D1265
const decidedOf = (items: DidItem[]) => ((n) => (n ? [t(n === 1 ? "did.n.decided.one" : "did.n.decided", n)] : []))(didDecided(items));

/** Today with nothing sent, paid or called: the character with its notebook, and what did happen. */
function EmptyDay({ items }: { items: DidItem[] }) {
  const rest = didCounts(items).filter(([k]) => !DID_OUTWARD.includes(k));
  const decided = decidedOf(items);
  return (
    <div class="did-empty">
      <img src={figArt("idle", A.shownWear())} alt="" draggable={false} />
      <p>{t("did.empty")}</p>
      {/* What did happen: the changes are the cards right below, so the count says so once (D850). */}
      <Facts class="did-facts center" items={rest.length || decided.length ? [...rest.map(([k, n]) => (k === "changed" ? t(n === 1 ? "did.empty.below.one" : "did.empty.below", n) : t(`did.n.${k}`, n))), ...decided] : [t("did.empty.else")]} />
    </div>
  );
}

function DayHead({ start, items, hero }: { start: number; items: DidItem[]; hero?: boolean }) {
  const l = dayLabel(start);
  const n = didCounts(items);
  return (
    <div class="did-dayhead">
      <h3>
        <span>{l.name}</span>
        {l.date && <span class="did-date">{l.date}</span>}
      </h3>
      {/* Under the empty day's character the counts are said there, not twice. */}
      {!hero && <Facts class="did-facts" items={[...n.map(([k, c]) => t(`did.n.${k}`, c)), ...unsureOf(items), ...decidedOf(items)]} />}
    </div>
  );
}

export function DidSheet() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  const items = D.res?.items ?? [];
  const browsing = D.kind === "all" && !D.q.trim();
  const today = startOfDay(Date.now());
  const days = new Map<number, DidItem[]>();
  if (browsing) days.set(today, []);
  for (const it of items) {
    const s = startOfDay(Date.parse(it.at));
    if (!days.has(s)) days.set(s, []);
    days.get(s)!.push(it);
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault(), e.stopPropagation();
    if (D.q) return void ((D.q = ""), ask(true), A.changed());
    close();
  };
  return (
    <>
      <div class="scrim" onClick={close} />
      <div class="past-sheet did-sheet" role="dialog" aria-modal="true" aria-label={t("did.title")} onKeyDown={keys}>
        <div class="past-head">
          <h2>{t("did.title")}</h2>
          <button class="past-x" aria-label={t("nav.back")} onClick={close}>
            ×
          </button>
        </div>
        <label class="past-find">
          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M8.8 13.6a4.8 4.8 0 1 0 0-9.6 4.8 4.8 0 0 0 0 9.6zM12.3 12.3 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          </svg>
          <input ref={ref} value={D.q} placeholder={t("did.find")} aria-label={t("did.find")} autocomplete="off" spellcheck={false} onInput={(e) => ((D.q = e.currentTarget.value), ask(), A.changed())} />
        </label>
        <Chips />
        <div class="past-list did-list">
          {D.res && !items.length && !browsing && <p class="past-none">{t("did.none")}</p>}
          {[...days.entries()]
            .sort((a, b) => b[0] - a[0])
            .map(([start, list]) => (
              <section key={start} class="past-sec did-day">
                <DayHead start={start} items={list} hero={browsing && start === today && !!D.res && didNothingOut(list)} />
                {browsing && start === today && D.res && didNothingOut(list) && <EmptyDay items={list} />}
                {list.map((it) => (
                  <Card key={it.id} it={it} />
                ))}
              </section>
            ))}
          {D.res && (
            <div class="did-foot">
              <button class="past-link" onClick={() => ((D.days += 7), ask(true))}>
                <span>{t("did.earlier")}</span>
              </button>
              <p class="did-coverage">{t("did.coverage")}</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
