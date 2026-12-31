// D511: Auto (design/standing-work.md §6, the prototype apps/web/demo-standing-work.html).
// A Keep on On hand is one sheet under Auto: its mark, its title, its facts each its own element
// (D291), its last change, when it wakes next at the right, and the tasks at work on it set in under
// it. What waits for the person stands in 等你 once; the sheet only says how many. A tap opens the
// Keep's own page in the board's place (never Settings, never Bridge): its life, 你说的, 在等你,
// 手上的, 每一轮 (silent rounds folded), a talk box, and 怎么做 with 暂停 and 停下. The receipt
// card under the partner's words when one is made is here too.
import { KEEP_SPEC_FIELD_WORDS, cutAtWord, foldRounds, noOrphan, autosOnDuty, keepBeat, shortSha, type HandoffLine, type KeepCard, type KeepChange, type KeepEdit, type KeepEditLine, type KeepField, type KeepItem, type KeepItemRun, type KeepPage, type KeepProposal, type KeepRound, type KeepSheet, type KeepSpecFact, type KeepSpecField, type ServerFrame } from "@ducter/protocol";
import { Fragment, type ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";
import { createPortal } from "preact/compat";
import { A } from "./app.ts";
import { Btn, ChangeBox, Chev, DangerButton, EditRow, Facts, Field, MoreButton, NumberField, SectionHead, Seg, Tag, TextBox, TextLink, TimeCol, WorkHead } from "./controls.tsx";
import type { Change } from "./controls.tsx";
import { cutLine, openLines } from "./auto-ask.ts";
import { ComposerBox, echoed } from "./composer.tsx";
import { CopyLine } from "./lend.tsx";
import { ReadyCard } from "./keep-ready.tsx";
import { clock, colTime, harnessName, receiptWords, spoken, splitFacts, when } from "./format.ts";
import { prFacts, prPhaseWords } from "./onhand-pr.tsx";
import { holderFacts, latestOf, onTheWay, soon } from "./onhand.tsx";
import { healthLine, interval, rhythm } from "./past.tsx";
import { AutoRosterView } from "./auto-roster.tsx";
import { DecisionCard } from "./views.tsx";
import { GConfirm } from "./set-grid.tsx";
import { handoffGroups } from "./handoff.ts";
import { finished, type DecisionState } from "./store.ts";
import { markdown } from "./markdown.ts";
import { Menu, MenuItem, Select } from "./menu.tsx";
import { MarkdownHtml } from "./mermaid-view.tsx";
import { PartnerMark } from "./partners.tsx";
import { SEG_MAX, taskAgents, taskComputers } from "./partner-story.tsx";
import { GroupsRow, onChatGroups, onGroupsChanged, resetGroups } from "./keep-groups.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** RAIL_COLS: a title in the rail, two lines at its width (Han counts two), cut at a word's end past them. */
const RAIL_COLS = 38;

/** The Keep whose page is open (absent: On hand's list), the pages read, and the page's own state (talk: the words being typed, the clientId in flight, the Keep last told). */
export const K = {
  open: "",
  /** D1153: this Keep was opened from the Auto page, so going up returns there. */
  fromAutos: false,
  pages: new Map<string, KeepPage>(),
  pause: false,
  stop: false,
  /** D602: the held item whose 不用跟了 asks in place (its PR, else its task), or "". */
  release: "",
  undone: new Set<string>(),
  sig: "",
  askedAt: 0,
  /** The page's ask in flight (on which socket), and whether the home answered this page since it
   *  opened: one ask at a time, since a far home answers a second or more later (an ask every
   *  1.5 s, and one on every change of its sheet, piled page after page on a slow link). */
  pending: false,
  askSock: 0,
  answered: false,
  /** A retry timer while the page is missing (a request sent before the socket's welcome is dropped). */
  retry: undefined as ReturnType<typeof setTimeout> | undefined,
  retries: 0,
  talk: { text: "", sending: "", at: 0, sent: "" },
  // D533: the rule row open for a change (its drafts, on its way, its error), the person's words being
  // changed (reading them, the rules read from them), and the last change with its Undo.
  edit: { field: "" as KeepField | "", draft: {} as Record<string, string>, busy: false, error: "" },
  words: { open: false, draft: "", phase: "" as "" | "reading" | "read" | "saving", proposal: undefined as KeepProposal | undefined },
  done: undefined as { id: string; edits: KeepEdit[]; undo?: KeepChange; undone?: boolean } | undefined,
  // D620: the doorbell row's own state, and the URL only this page may show (once).
  bell: undefined as { id: string; url: string } | undefined,
  bellOpen: false,
  bellBusy: false,
  bellError: "",
  bellSending: "" as "" | "on" | "off" | "new",
  // D837: the quiet rule that takes what a teammate hands this Auto: the one open for removal.
  take: { open: "", busy: false, error: "" },
};

const freshEdit = () => ({ field: "" as KeepField | "", draft: {} as Record<string, string>, busy: false, error: "" });
const freshWords = () => ({ open: false, draft: "", phase: "" as const, proposal: undefined });

/** D1153: the Auto page itself stands where a Keep's page does, under this id. */
export const AUTOS = "autos";

/** D1153: opens the Auto page: who is on duty. */
export const openAutos = () => {
  A.sheet = null;
  openKeep(AUTOS);
};

/** A Keep's sheet, an Auto's or a task's that follows one thing. */
export const keepSheet = (id: string | undefined): KeepSheet | undefined => (id ? ((A.S.onHand?.keeps ?? []).find((k) => k.id === id) ?? A.S.follows.find((k) => k.id === id)) : undefined);

/** Whether the route stands at the whole screen now (a Keep's page and its tasks keep it, D542). */
const fullNow = () => A.route.name !== "conv" && !!A.route.full;

/** Opens a Keep's page in the board's place, and asks the home for it. D542: from a task at the
 *  whole screen (its rail) it stays at the whole screen. */
export function openKeep(id: string, field?: KeepField) {
  K.fromAutos = id !== AUTOS && (K.open === AUTOS || (K.open !== "" && K.fromAutos));
  K.open = id;
  K.retries = 0;
  clearTimeout(K.retry);
  K.retry = undefined;
  K.pause = K.stop = false;
  K.talk = { text: "", sending: "", at: 0, sent: "" };
  K.edit = { ...freshEdit(), ...(field ? { field } : {}) };
  K.words = freshWords();
  K.done = undefined;
  K.bell = undefined;
  K.bellOpen = false;
  K.bellBusy = false;
  K.bellError = "";
  K.bellSending = "";
  K.take = { open: "", busy: false, error: "" };
  resetGroups(id);
  K.answered = false;
  askKeep(keepSig(id));
  if (A.route.name !== "onhand") A.go(fullNow() ? { name: "onhand", full: true } : { name: "onhand" });
  else A.changed();
}

/** D542: the Keep whose own work a task is (a Keep in rounds: its rounds' task), so a row of it
 *  opens the Keep's page, never the round's task; a Keep's item (one PR it babysits) is its own task. */
export function keepOfTask(taskId: string): string | undefined {
  return (A.S.onHand?.keeps ?? []).find((k) => k.run !== "perItem" && k.taskIds.includes(taskId))?.id;
}

/** D542: a task opened from a Keep's page stays at the width the page stood at. */
const goTask = (id: string) => A.go({ name: "task", id, full: fullNow() });

/** D1153: where going up from the open page leads: a task's rounds to the task, an Auto opened from
 *  the Auto page to that page, else to the board. */
export function keepUp(): { label: string; go: () => void } {
  const follow = A.S.follows.find((k) => k.id === K.open);
  if (follow?.taskIds[0]) return { label: t("auto.follow.task"), go: () => goTask(follow.taskIds[0]!) };
  if (K.fromAutos) return { label: t("keep.section"), go: openAutos };
  return { label: t("onhand.all"), go: closeKeep };
}

export function closeKeep() {
  K.open = "";
  K.fromAutos = false;
  K.pause = K.stop = false;
  K.bell = undefined;
  K.bellOpen = false;
  A.changed();
}

/** D620: the home may hand the URL to the page once (a partner turned it on). */
const bellHref = (url: string) => (url.startsWith("/") ? `${location.origin}${url}` : url);

/** An unanswered ask for the open page is asked again after this long. */
const KEEP_ASK_WAIT = 8000;

/** What the open page follows of its sheet: the page is asked again when it changes. */
function keepSig(id: string): string {
  const s = keepSheet(id);
  return s ? [id, s.items?.length ?? 0, s.asks ?? 0, s.life, s.line ? s.line.at + s.line.text : "", s.lines ?? 0, s.nextAt ?? "", s.lookedAt ?? ""].join("|") : id;
}

/** Asks the home for the open page, as of its sheet's sig. */
function askKeep(sig: string) {
  K.sig = sig;
  K.askedAt = Date.now();
  K.pending = true;
  K.askSock = A.S.welcomes;
  if (K.open !== AUTOS) A.send({ t: "keep", id: K.open });
}

/** Asks for an Auto's page while the pointer rests on its row, so a click finds it there (a first
 *  open waits a round trip to the home). Once a minute at most per Auto. */
const ahead = new Map<string, number>();
export function prefetchKeep(id: string) {
  if (!A.S.welcomed || K.pages.has(id) || id === K.open) return;
  if (Date.now() - (ahead.get(id) ?? 0) < 60_000) return;
  ahead.set(id, Date.now());
  A.send({ t: "keep", id });
}

export function onKeepFrame(f: Extract<ServerFrame, { t: "keep_result" }>) {
  if (f.id === K.open) (K.pending = false), (K.answered = true);
  if (f.keep) K.pages.set(f.id, f.keep);
  else K.pages.delete(f.id);
  if (f.keep?.bell?.url) K.bell = { id: f.id, url: bellHref(f.keep.bell.url) };
  A.changed();
}

/** D533: an edit came back (closed with its line and Undo, or its error at the row), or the rules read from edited words. */
export function onKeepEdit(f: Extract<ServerFrame, { t: "keep_changed" | "keep_proposal" }>) {
  if (f.id !== K.open) return;
  // D893: the groups row's connect or remove.
  if (f.t === "keep_changed" && onGroupsChanged(f.ok, f.error)) return;
  if (f.t === "keep_proposal") {
    if (K.words.phase === "reading") (K.words.phase = "read"), (K.words.proposal = f.proposal);
  } else if (K.bellSending && f.id === K.open) {
    // D620: the doorbell row's answer: on/new keep the row open with the URL, off closes it.
    const was = K.bellSending;
    K.bellSending = "";
    K.bellBusy = false;
    if (f.ok) {
      K.bellError = "";
      if (was === "off") K.bell = undefined;
      if (f.bell) K.bell = { id: f.id, url: bellHref(f.bell.url) };
    } else {
      K.bellError = t("keep.edit.failed", f.error ?? "");
    }
  } else if (f.ok) {
    K.edit = freshEdit();
    if (K.words.phase === "saving") K.words = freshWords();
    K.done = f.undone ? { id: f.id, edits: f.edits ?? [], undone: true } : (f.edits ?? []).length ? { id: f.id, edits: f.edits!, ...(f.undo ? { undo: f.undo } : {}) } : undefined;
  } else {
    const err = t("keep.edit.failed", f.error ?? "");
    if (K.words.phase === "saving") (K.words.phase = "read"), (K.edit.error = err);
    else (K.edit.busy = false), (K.edit.error = err);
  }
  A.changed();
}

/** Sends a change on the one path the partner's keep_change takes (core checks it again). */
const sendChange = (id: string, change: KeepChange, undo?: boolean) => {
  A.send({ t: "keep_change", id, change, ...(undo ? { undo: true } : {}) });
  A.changed();
};

// ---------- D533: a change's words ----------

const SPEAKS = ["keep.speaks.news", "keep.speaks.default", "keep.speaks.every"] as const;

/** A field's value as the page says it (an absent one: what having none means). */
export function fieldWords(field: KeepField, v?: string): string {
  if (field === "every") return v ? t("keep.every", rhythm(Number(v) * 60_000)) : "";
  if (field === "agent") return !v || v === "auto" ? t("newtasks.auto") : harnessName(v);
  if (field === "where") return !v || v === "auto" ? t("newtasks.auto") : v;
  if (field === "cap") return v ? t("keep.cap", Number(v)) : "";
  if (field === "speaks") return v || t("keep.speaks.default");
  if (field === "until") return v || t("keep.until.none");
  if (field === "limits") return v || t("keep.limits.none");
  return v ?? "";
}

/** D1221: what a card that changes an Auto asks, in one sentence; undefined for any other ask, and for one without its lines (it stands as the home wrote it). */
export function autoAskLead({ keep: k }: Pick<DecisionState, "keep">): string | undefined {
  if (k?.ask === "set" && k.set?.edits.length) return t("keep.chg.set", k.title);
  if (k?.ask === "words" && k.words?.lines) return t(k.words.lines.some((l) => l.wide) ? "keep.chg.wider" : "keep.chg.plain", k.title);
  return undefined;
}

/**
 * D1221: what a Go changes in an Auto, on its card in the conversation, on its page and on the task that
 * wrote the words: what lets it do more first and open, the rest behind its count.
 */
export function autoAskOf(d: DecisionState): { lead: string; box: ComponentChildren } | undefined {
  const lead = autoAskLead(d);
  if (!lead) return undefined;
  const k = `chg${d.decisionId}`;
  const w = d.keep!.ask === "words" ? d.keep!.words : undefined;
  const lines = w?.lines ?? [];
  const all: Change[] = w
    ? lines.map((l) => {
        const short = cutLine(l.text);
        return { label: t(l.removed ? "keep.chg.removed" : "keep.chg.added"), ...(l.under ? { place: t("keep.chg.under", l.under) } : {}), text: l.text, ...(short ? { short } : {}), ...(l.removed ? { gone: true } : {}) };
      })
    : d.keep!.set!.edits.map((e) => ({ label: t(RULE_OF[e.field]), ...(e.from ? { from: fieldWords(e.field, e.from) } : {}), text: fieldWords(e.field, e.to) }));
  const more = lines.filter((l) => l.wide);
  const n = w ? openLines(more.length ? more : lines) : all.length;
  const left = all.length - n;
  const wide = more.length - n;
  return {
    lead,
    box: (
      <ChangeBox
        shown={all.slice(0, n)}
        folded={all.slice(n)}
        more={wide > 0 ? t("keep.chg.moreWide", left, wide) : t(left === 1 ? "keep.chg.more.n1" : "keep.chg.more", left)}
        less={t("keep.chg.less")}
        whole={t("keep.chg.whole")}
        about={d.keep!.title}
        notes={[...(w && !lines.length ? [t("keep.chg.layout")] : []), ...(w?.fileMoved ? [t("keep.chg.fileMoved")] : [])]}
        open={A.detailsOpen(k)}
        onToggle={() => A.toggleDetails(k)}
      />
    ),
  };
}

/** A value inside a sentence (D533): a rhythm as people say it (每 45 分钟一轮, every 45 minutes); a rule's
 *  words start lower case there, a name (a computer, an agent, an address) as it is. No language branch:
 *  Chinese has no case. */
function inSentence(field: KeepField, v?: string): string {
  if (field === "every") return v ? t("keep.edit.every", rhythm(Number(v) * 60_000)) : "";
  const w = fieldWords(field, v);
  if (field === "where" || field === "agent" || field === "address" || field === "title") return w;
  return /^[A-Z][^A-Z]/.test(w) ? w[0]!.toLowerCase() + w.slice(1) : w;
}

/** One change said in words, never an arrow (D533): 你把每 45 分钟一轮改成了每小时一轮 / You changed every 45 minutes to every hour. */
export function editSentence(by: KeepEditLine["by"], e: KeepEdit, persona?: string, file?: KeepEditLine["file"]): string {
  // D829: a change the Keep's file made names its commit (按 abc1234 的文件 / The file at abc1234).
  const who = by === "you" ? t("keep.edit.you") : by === "file" ? (file?.commit ? t("keep.edit.file", file.commit) : t("keep.edit.fileNoCommit")) : A.nameOf(persona);
  // D593: words added from now on are said as what was added; any other change to the words as a change.
  if (e.field === "said") return e.to ? t("keep.edit.added", who, e.to) : t("keep.edit.said", who);
  const shown = ["speaks", "until", "limits", "where", "agent"].includes(e.field);
  if ((e.from || shown) && (e.to || shown)) return t("keep.edit.line", who, inSentence(e.field, e.from), inSentence(e.field, e.to));
  return e.to ? t("keep.edit.set", who, inSentence(e.field, e.to)) : t("keep.edit.cleared", who, inSentence(e.field, e.from));
}

/** A change as lines among its rounds (core already took undone ones away and folded close ones together). */
export function editLines(r: KeepRound, persona?: string): string[] {
  const ed = r.edit;
  if (!ed) return [];
  // D829: bound to a file, or its file deleted (it stopped): one line each.
  if (ed.file?.bound) return [t("keep.file.bound", ed.file.bound.repo, ed.file.bound.path)];
  if (ed.file?.gone) return [ed.file.commit ? t("keep.file.gone", ed.file.commit) : t("keep.file.goneNoCommit")];
  return ed.edits.map((e) => editSentence(ed.by, e, persona, ed.file));
}

/** One part of a standing line: words, or a link to a page elsewhere (a PR). */
export type SpecPart = { text: string } | { label: string; href: string };

/** A sentence with one %s, around the parts that fill it (a PR link, a commit, named fields). The
 *  placeholder is filled with an invisible mark and split there, so a raw %s never reaches a person. */
function specAround(key: string, ...inner: SpecPart[]): SpecPart[] {
  const mark = "\u2063";
  const words = t(key, mark);
  const i = words.indexOf(mark);
  if (i < 0) return [{ text: words }];
  return [...(i > 0 ? [{ text: words.slice(0, i) }] : []), ...inner, ...(words.slice(i + mark.length) ? [{ text: words.slice(i + mark.length) }] : [])];
}

/**
 * D831 (design/auto.md §5.5): how a bound Auto stands against its file, in the design's
 * own words: the one quiet line under 规则写在 / Rules live in. Nothing when it runs as written, or
 * when the difference isn't the file's (the person paused it, it is quiet, it ended). A difference
 * is never called drift or a spec here.
 */
export function specStanding(spec: KeepSpecFact): SpecPart[] {
  const s = spec.standing;
  if (!s || s.kind === "quiet" || s.kind === "ended") return [];
  const pr = (n?: number): SpecPart[] => (n ? [{ label: `PR #${n}`, href: `https://github.com/${spec.repo}/pull/${n}` }] : []);
  const fields = (fs: KeepSpecField[]): SpecPart[] => fs.flatMap((f, i) => [...(i ? [{ text: t("keep.file.st.sep") }] : []), { text: KEEP_SPEC_FIELD_WORDS[A.L.lang][f] }] as SpecPart[]);
  switch (s.kind) {
    case "asWritten":
      return [{ text: t("keep.file.st.asWritten") }];
    case "changedHere":
      return s.pr ? specAround("keep.file.st.changedHere", ...pr(s.pr)) : [{ text: t("keep.file.st.changedHereNoPr") }];
    case "keptAfterClose":
      return specAround("keep.file.st.keptAfterClose", ...pr(s.pr));
    case "foreign":
      return specAround("keep.file.st.foreign", ...pr(s.pr));
    case "fileNewer":
      if (s.waits === "notNow") return specAround("keep.file.st.fileNewer.notNow", { text: shortSha(s.commit) });
      return [{ text: t(s.waits === "go" ? "keep.file.st.fileNewer.go" : "keep.file.st.fileNewer.look") }];
    case "bothChanged":
      return specAround("keep.file.st.bothChanged", ...fields(s.fields));
    case "unreadable":
      return [{ text: t("keep.file.st.unreadable", String(s.line ?? "?"), shortSha(s.commit)) }];
    case "paused":
      if (s.why === "fileDeleted") return s.commit ? specAround("keep.file.st.paused.fileDeleted", { text: shortSha(s.commit) }) : [{ text: t("keep.file.st.paused.fileDeletedNoCommit") }];
      if (s.why === "repoUnread") return [{ text: t("keep.file.st.paused.repoUnread") }];
      if (s.why === "renamedHome") return [{ text: t("keep.file.st.paused.renamedHome") }];
      return [];
    case "moving":
      return specAround("keep.file.st.moving", { text: s.to });
    default:
      return [];
  }
}

/** The rule a field stands under on the page. */
const RULE_OF: Record<KeepField, string> = { every: "keep.rule.wakes", at: "keep.rule.wakes", until: "keep.rule.until", speaks: "keep.rule.speaks", limits: "keep.rule.limits", cap: "keep.rule.limits", where: "keep.rule.where", agent: "keep.rule.where", address: "keep.rule.address", said: "keep.said", title: "keep.said" };

// ---------- the mark ----------

/**
 * An Auto's mark (§8, D1185): a clay lantern, a light left on while someone looks after something for
 * you. Lit on duty, its flame moving while a round is under way and brighter once after a round did
 * something; dim when paused; out with a tick when done, out when stopped. Three layers of one picture
 * (unlit body, window, flame), so every state is the same lantern. The one place it is drawn.
 */
export function KeepMark({ life, size = 40, beat, busy }: { life: KeepSheet["life"]; size?: number; beat?: boolean; busy?: boolean }) {
  const on = life === "on";
  return (
    <span class={`kp-mark ${life}${on && busy ? " busy" : on && beat ? " beat" : ""}`} style={{ width: `${size}px`, height: `${size}px` }} aria-hidden="true">
      <img src="app/art/auto_off.webp" alt="" draggable={false} />
      <img class="kp-glow" src="app/art/auto_glow.webp" alt="" draggable={false} />
      <span class="kp-win">
        <img class="kp-flame" src="app/art/auto_flame.webp" alt="" draggable={false} />
      </span>
      {life === "done" && (
        <svg viewBox="0 0 16 16">
          <circle cx="8" cy="8" r="7" fill="var(--done-dot)" stroke="var(--surface)" stroke-width="2" />
          <path d="M4.8 8.2l2.2 2.1 4-4.3" fill="none" stroke="var(--done-ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      )}
    </span>
  );
}

/** The lantern of the place itself: lit while any Auto is on duty, out when none is. */
export const AutoPlaceMark = () => <KeepMark life={A.S.beforeAutos || autosOnDuty(A.S.onHand?.keeps) > 0 ? "on" : "stopped"} size={20} />;

// ---------- the words of a Keep ----------

/** A round counts as a beat for an hour after it did something (told or asked). */
const beatNow = (k: KeepSheet, now = Date.now()) => !!k.line && now - Date.parse(k.line.at) < 60 * 60_000;

/** Its facts, each its own element: what it holds, what waits, its rhythm, its review standing. */
export function keepFacts(k: KeepSheet): { text: string; tone?: "needs" }[] {
  const out: { text: string; tone?: "needs" }[] = [];
  const work = k.items.filter((x) => x.at !== "you" && x.at !== "ready");
  if (k.run === "perItem" && k.items.length) out.push({ text: k.items.every((x) => x.pr) ? t("keep.holds.pr", k.items.length) : t("keep.holds", k.items.length) });
  else if (k.run === "fresh" && work.length > 1) out.push({ text: t("keep.holds", work.length) });
  if (k.asks) out.push({ text: t("keep.asks", k.asks), tone: "needs" });
  if (k.everyMs) out.push({ text: t("keep.every", rhythm(k.everyMs)) });
  else if (k.cadence) for (const part of splitFacts(k.cadence)) out.push({ text: part });
  if (k.reviews?.waiting) out.push({ text: t("keep.reviews", k.reviews.waiting) });
  return out;
}

/** D650: its end as the head says it: a testable sentence, or that their words gave none. */
export function keepEndWords(k: KeepSheet): string {
  return k.end?.sentence ?? (k.noEnd ? t("keep.end.none") : "");
}

/** How wide a run of text reads: a Han or full-width character two (the Mac's cols). */
export const textCols = (s: string) => [...s].reduce((n, c) => n + (/\p{Script=Han}/u.test(c) || (c >= "＀" && c <= "￯") ? 2 : 1), 0);

/** D929: the most an end may run on an Auto's card: a testable end (「#11230 合并时结束」) is short;
 *  longer words are a rule handed as an end (D650 says it is none), said whole on its page. */
export const KEEP_END_COLS = 48;

/** D929: the end as the card says it: the head's words when they fit KEEP_END_COLS, else none. */
export function keepCardEnd(k: KeepSheet): string {
  const e = keepEndWords(k);
  return e && textCols(e) <= KEEP_END_COLS ? e : "";
}

/** D650: how long it has run, in the person's words ("跑了 40 分钟"). */
export function keepAgeWords(k: KeepSheet, now = Date.now()): string {
  if (!k.since) return "";
  const ms = Math.max(0, now - Date.parse(k.since));
  // From a day and a half on, days ("10 天", never "240 小时"); the Mac's rule too.
  const span = ms >= 36 * 3_600_000 ? t("keep.age.day", Math.round(ms / 86_400_000)) : interval(ms);
  return t("keep.age", span);
}

/** Its line: how it keeps time when it doesn't, why Ducter paused it, else its last change. */
export function keepLine(k: KeepSheet): string {
  if (k.health) return healthLine(k.health).join("");
  if (k.pausedWhy) return k.pausedWhy;
  if (k.line) return t("keep.line", clock(k.line.at), k.line.text);
  return "";
}

/** At its right edge: when it wakes next, or why it doesn't. */
/** D988: a held round whose computer doesn't answer, while the Auto is on and no round runs: the
 *  head follows that round (never 随叫随到 beside a row that says 没响应). */
export const keepAwayRun = (k: KeepSheet) => (k.life === "on" && !k.running ? k.items.find((x) => x.run?.state === "away")?.run : undefined);
const awayWords = (r: KeepItemRun) => (r.computer ? t("keep.beat.away", r.computer) : t("keep.beat.awayShort"));

export function keepBeatWords(k: KeepSheet, now = Date.now()): string {
  const away = keepAwayRun(k);
  if (away) return awayWords(away);
  switch (keepBeat(k)) {
    case "arrives":
      return t("keep.beat.arrives");
    case "looked":
      return t("keep.beat.looked", soon(k.lookedAt!, now));
    case "next":
      return t("keep.beat.next", soon(k.nextAt!, now));
    case "running":
      return t("keep.beat.running");
    case "paused":
      return k.pausedUntil ? t("keep.beat.pausedUntil", soon(k.pausedUntil, now)) : t("keep.beat.paused");
    case "ended":
      return t(`keep.life.${k.life}`);
    default:
      return "";
  }
}

/** D988: a round at work in words: moving, resting on its own wait, its computer away. */
export const runWords = (r: KeepItemRun): { text: string; tone: "work" | "wait" } =>
  r.state === "resting" ? { text: t("keep.item.waits"), tone: "wait" } : r.state === "away" ? { text: r.computer ? t("keep.item.away", r.computer) : t("keep.item.awayHere"), tone: "wait" } : { text: t("keep.item.work"), tone: "work" };

const itemWords = (x: KeepItem): { text: string; tone: "needs" | "ok" | "work" | "wait" | "" } =>
  x.at === "ready" ? { text: t("keep.item.ready"), tone: "ok" } : x.at === "you" ? { text: x.yours || t("keep.item.you"), tone: "needs" } : x.said ? { text: prPhaseWords(x.said, undefined, x.pr), tone: "work" } : x.run ? runWords(x.run) : { text: t(`keep.item.${x.at}`), tone: x.at === "work" ? "work" : "" };

/** D988: a held item's mark: a round moving is the pebble at work (D498), beating once
 *  when a step lands (keyed by its newest step) and dimmed once none has come for a while; resting on
 *  its own wait the waiting dot; its computer away the quiet dot. */
function ItemMark({ x }: { x: KeepItem }) {
  if (x.run?.state !== "moving") return <i class={`kp-dot ${x.run ? (x.run.state === "resting" ? "wait" : "away") : x.at}`} aria-hidden="true" />;
  const task = A.S.tasks.get(x.taskId);
  const step = task ? latestOf(task) : undefined;
  const last = Math.max(step ? Date.parse(step.ts) : 0, x.run.at ? Date.parse(x.run.at) : 0);
  const still = last > 0 && Date.now() - last >= 10 * 60_000;
  return <i key={step?.seq ?? 0} class={`kp-peb${still ? " still" : ""}`} aria-hidden="true" />;
}

/** D988: the round an Auto's row speaks for: its first held item with a live round. */
export const runOf = (k: KeepSheet) => k.items.find((x) => x.run);

const prNum = (pr?: string) => (pr ? pr.replace(/^.*#/, "#") : "");

// ---------- On hand: one sheet ----------

/** One Keep under Auto: its head opens its page; its tasks at work nest under it (up to three). */
/** D602: a held item's quiet ⋯ on On hand's sheet: 不用跟了 / Stop following asks in place on the
 *  Keep's page; 打开任务 opens its task. */
function ItemMore({ keepId, x }: { keepId: string; x: KeepItem }) {
  const [open, setOpen] = useState(false);
  const at = useRef<HTMLSpanElement>(null);
  return (
    <span class={`kp-hmore${open ? " open" : ""}`} ref={at}>
      <MoreButton label={t("away.more", x.title)} open={open} onClick={() => setOpen(!open)} />
      {open &&
        createPortal(
          <Menu class="pmenu" label={x.title} anchor={at} onClose={() => setOpen(false)}>
            <MenuItem onClick={() => (setOpen(false), openKeep(keepId), (K.release = x.pr ?? x.taskId), A.changed())}>{t("keep.item.release")}</MenuItem>
            <MenuItem onClick={() => (setOpen(false), goTask(x.taskId))}>{t("keep.item.task")}</MenuItem>
          </Menu>,
          document.body,
        )}
    </span>
  );
}

/** The head's wake words; a round away says the computer, and only 这一轮没响应 on a narrow card. */
function BeatWords({ k, beat }: { k: KeepSheet; beat: string }) {
  const away = keepAwayRun(k);
  if (!away?.computer) return <span class="kp-beat">{beat}</span>;
  return (
    <span class="kp-beat wait" title={beat}>
      <span class="lw">{beat}</span>
      <span class="sw">{t("keep.beat.awayShort")}</span>
    </span>
  );
}

export function KeepSheetCard({ k, stacked }: { k: KeepSheet; stacked: boolean }) {
  const facts = keepFacts(k);
  const line = k.run === "perItem" && !k.health ? "" : keepLine(k);
  const beat = keepBeatWords(k);
  const end = keepCardEnd(k);
  const age = keepAgeWords(k);
  // D1122: a piece on its way is a row in 进行中, under this Auto's name; the sheet keeps the count.
  const nested = k.run === "perItem" ? k.items.filter((x) => x.at !== "you" && x.at !== "ready" && !(A.S.tasks.has(x.taskId) && onTheWay(A.S.tasks.get(x.taskId)!))) : [];
  const shown = nested.slice(0, 3);
  return (
    <div class={`kp-sheet${k.life === "paused" ? " paused" : ""}`} data-keep={k.id} data-look={A.lookOf(k.persona)}>
      <button class="kp-head" onClick={() => openKeep(k.id)} aria-label={spoken(A.L, t("keep.open", k.title), ...facts.map((f) => f.text), beat)}>
        <KeepMark life={k.life} beat={beatNow(k)} busy={k.running} size={28} />
        <span class="kp-tx">
          <span class="kp-title">
            <PartnerMark persona={k.persona} />
            {k.title}
          </span>
          {/* D677: one row grid: the title, then the reason, then the quiet facts. */}
          {line && <span class={`kp-line${k.health ? " late" : ""}`}>{line}</span>}
          {/* D929: one quiet line of facts, never a paragraph: what it holds and asks, its rhythm,
              then the head's tally (D650): its end when that is a short testable sentence, its
              rounds and age. Words longer than an end (a standing rule handed as one) stay on its page. */}
          {(facts.length > 0 || end || k.roundsRun > 0 || age) && (
            <span class="kp-facts">
              {facts.map((f) => (
                <span key={f.text} class={f.tone ? `f ${f.tone}` : "f"}>
                  {f.text}
                </span>
              ))}
              <span class="kp-tally">
                {end && (
                  <span class="e" title={end}>
                    {end}
                  </span>
                )}
                {k.roundsRun > 0 && <span>{t("keep.rounds.n", k.roundsRun)}</span>}
                {age && <span>{age}</span>}
              </span>
            </span>
          )}
          {stacked && beat && <BeatWords k={k} beat={beat} />}
        </span>
        {!stacked && beat && <BeatWords k={k} beat={beat} />}
      </button>
      {shown.length > 0 && (
        <div class="kp-held">
          {shown.map((x) => {
            const w = itemWords(x);
            return (
              <div key={x.pr ?? x.taskId} class="kp-hrow">
                <button class={`kp-h${x.run?.now ? " kp-now" : ""}`} onClick={() => goTask(x.taskId)} title={x.title}>
                  <ItemMark x={x} />
                  <span class="n">
                    <span class="nt">
                      {x.pr && !x.title.includes(prNum(x.pr)) && <b>{prNum(x.pr)}</b>}
                      <span>{x.title}</span>
                    </span>
                    {/* D988: what the round is doing now, its newest words, and when. */}
                    {x.run?.now && (
                      <span class="nw">
                        <span class="x">{x.run.now}</span>
                        {x.run.at && <span class="tm">{clock(x.run.at)}</span>}
                      </span>
                    )}
                  </span>
                  {/* A narrow card names no computer (the row's title is the item's own); its tooltip does. */}
                  {x.run?.state === "away" && !x.said ? (
                    <span class={`s ${w.tone}`} title={w.text}>
                      <span class="lw">{w.text}</span>
                      <span class="sw">{t("keep.item.awayShort")}</span>
                    </span>
                  ) : (
                    <span class={`s ${w.tone}`}>{w.text}</span>
                  )}
                </button>
                <ItemMore keepId={k.id} x={x} />
              </div>
            );
          })}
          {nested.length > shown.length && (
            <button class="kp-more" onClick={() => openKeep(k.id)}>
              {t("keep.more", nested.length - shown.length)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- its page ----------

export const PAUSES: { key: string; until: (now: number) => string | undefined }[] = [
  { key: "keep.pause.hour", until: (now) => new Date(now + 60 * 60_000).toISOString() },
  {
    key: "keep.pause.morning",
    until: (now) => {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(8, 0, 0, 0);
      return d.toISOString();
    },
  },
  { key: "keep.pause.week", until: (now) => new Date(now + 7 * 86_400_000).toISOString() },
  { key: "keep.pause.resume", until: () => undefined },
];

/** D715 (tapnow): the busy key of one of a Keep's life gestures. */
export const keepKey = (id: string, action: "pause" | "resume" | "look_now" | "stop") =>
  `keep:${id}:${action === "look_now" ? "look" : action}`;

const act = (id: string, a: { action: "pause"; until?: string } | { action: "resume" } | { action: "look_now" } | { action: "stop" }) => {
  K.pause = K.stop = false;
  A.keepAction(keepKey(id, a.action), id, a);
};

function wokeWords(r: KeepRound, k: KeepPage): string {
  switch (r.woke) {
    case "arrival":
      return r.wokeWhat ? t("keep.woke.arrival", r.wokeWhat) : t("keep.woke.arrival.bare");
    case "change":
      // D560: what changed, as a sentence: a pull request's own change (from its wait's command), a
      // condition that came true in its own words, or new activity on what it watches.
      if (r.wokePr) return t(`keep.woke.pr.${r.wokePr.what}`, r.wokePr.pr);
      if (r.wokeWhat && r.wokeMet) return t("keep.woke.met", r.wokeWhat);
      return r.wokeWhat ? t("keep.woke.change", r.wokeWhat) : t("keep.woke.change.bare");
    case "now":
      return t("keep.woke.now");
    case "ring":
      // D620: the caller's label is shown here, as their words, never as an instruction.
      return r.wokeWhat ? t("keep.woke.ring.about", r.wokeWhat) : t("keep.woke.ring");
    case "first":
      return t("keep.woke.first");
    default:
      return k.everyMs ? t("keep.woke.every", rhythm(k.everyMs)) : t("keep.woke.time");
  }
}

const outWords = (r: KeepRound) => (r.state === "running" ? t("keep.round.running") : r.state === "failed" ? t("keep.round.failed") : r.state === "skipped" ? t("keep.round.skipped") : t(`keep.round.${r.spoke}`));

/** D711: a run waiting for the person says 等你 and what it asks, once. */
const waitingWords = (w: NonNullable<KeepRound["waiting"]>) => (w.question ? t("keep.round.waiting", w.question) : t("keep.round.waiting.bare"));

/** D711: the round's ask is the one already shown in 待你处理 on this page: the round says
 *  only 问了你, and its 详情 (or a tap) goes to that card; the words are for an ask not here. */
export function roundAskShown(r: KeepRound, decisions: string[]): boolean {
  return !!r.waiting?.decisionId && decisions.includes(r.waiting.decisionId);
}

/** D519: one round: its time in the column, what woke it, what happened in one line to the person
 *  (the model's, once it has read the report), how it ended; the report as the task wrote it to
 *  Ducter only behind 看细节, with the way to its task. */
function Round({ r, k, open, onToggle, onAsk }: { r: KeepRound; k: KeepPage; open: boolean; onToggle: () => void; onAsk: (decisionId: string) => void }) {
  // D533: a change the person or the partner made stands among the rounds as who changed what.
  if (r.woke === "edit")
    return (
      <div class="kp-rd edit">
        <TimeCol at={r.at} text={colTime(A.L, r.at)} />
        <span class="body">
          {editLines(r, k.persona).map((l, i) => (
            <span key={i} class="did">
              {l}
            </span>
          ))}
        </span>
      </div>
    );
  // D711: an ask the page already shows in 待你处理 is said there; this row only says 问了你,
  // and its 详情 goes to that card (a tap on the row too).
  const askShown = roundAskShown(r, k.decisions);
  const more = !!r.report && !askShown;
  const goAsk = askShown ? () => onAsk(r.waiting!.decisionId!) : undefined;
  // D619: a round whose task answered a sender over Bridge says quietly who has read it; nothing when Mem has no receipt.
  const receipt = receiptWords(A.S.receiptOfTask(r.taskId), A.L);
  return (
    <div class={`kp-rd${open ? " open" : ""}${askShown ? " ask" : ""}`} onClick={goAsk}>
      <TimeCol at={r.at} text={colTime(A.L, r.at)} />
      <span class="body">
        <span class="why">{wokeWords(r, k)}</span>
        {r.waiting && !askShown && <span class="did waiting">{waitingWords(r.waiting)}</span>}
        {r.did && <span class="did">{r.did}</span>}
        {open && (
          <span class="kp-detail">
            {r.report && <span class="rep">{r.report}</span>}
            {r.taskId && <Btn kind="text" size="sm" chev label={t("keep.item.task")} onClick={() => goTask(r.taskId!)} />}
          </span>
        )}
      </span>
      <span class="end">
        <span class={`out o-${r.spoke}${r.state === "failed" ? " failed" : ""}`}>{outWords(r)}</span>
        {receipt && <small class="receipt">{receipt}</small>}
        {askShown && <Btn kind="text" size="sm" chev label={t("keep.round.details")} onClick={goAsk!} />}
        {more && <Btn kind="text" size="sm" chev expanded={open} label={t("keep.round.details")} onClick={onToggle} />}
      </span>
    </div>
  );
}

/** D550: a quiet run's span, each end its clock, with its day when not today (the end's only when
 *  the day changed): 20:55 到 22:25, 昨天 16:39 到 21:09, 昨天 23:24 到 0:54. */
function spanWords(from: string, to: string): [string, string] {
  const today = new Date().toDateString();
  const at = (iso: string) => (new Date(iso).toDateString() === today ? clock(iso) : `${colTime(A.L, iso)} ${clock(iso)}`);
  return [at(from), new Date(from).toDateString() === new Date(to).toDateString() ? clock(to) : at(to)];
}

/** D550: every run of quiet rounds is one row, the shared work head (D530) the opened task folds
 *  them with; a click opens it in place, its rounds under it. */
export function Rounds({ k }: { k: KeepPage }) {
  const [open, setOpen] = useState("");
  const [runs, setRuns] = useState<Set<string>>(new Set());
  if (!k.rounds.length) return <p class="kp-empty">{t("keep.rounds.none")}</p>;
  // D711: a round's ask shown in 待你处理 on this page: its 详情 (or a tap) finds that card
  // (centred, deepening once, the same find a notification's door uses).
  const onAsk = (decisionId: string) => ((A.flash = decisionId), A.changed());
  const round = (r: KeepRound) => {
    const id = `${r.at}|${r.taskId ?? ""}|${r.woke}`;
    return <Round key={id} r={r} k={k} open={open === id} onToggle={() => setOpen(open === id ? "" : id)} onAsk={onAsk} />;
  };
  return (
    <div class="kp-card kp-rounds">
      {foldRounds(k.rounds).map((x) => {
        if (!("fold" in x)) return round(x.round);
        const id = `${x.kind === "skipped" ? "k" : "q"}${x.to}`;
        const shown = runs.has(id);
        const [from, to] = spanWords(x.from, x.to);
        // D711: a run of skipped rounds is one row with its reason (上一轮还在跑，这次没跑),
        // never one row an hour; D550: a run of quiet rounds keeps its own words.
        const words = x.kind === "skipped" ? t("keep.fold.skipped", x.fold.length, x.fold[0]?.did ?? "", from, to) : t("loop.quiet", x.fold.length, from, to);
        return [
          <div key={id} class={`kp-quiet${shown ? " open" : ""}`}>
            <WorkHead
              words={words}
              failed={0}
              open={shown}
              onClick={() => {
                const next = new Set(runs);
                if (shown) next.delete(id);
                else next.add(id);
                setRuns(next);
              }}
            />
          </div>,
          ...(shown ? x.fold.map(round) : []),
        ];
      })}
    </div>
  );
}

/** D602: 不用跟了's one line under a held item: a finished task lets its PR go (it stays open on GitHub);
 *  one still at work is put down with it. Core's `end` does either. */
function ReleaseAsk({ x }: { x: KeepItem }) {
  const task = A.S.tasks.get(x.taskId);
  const done = !!task && finished(task);
  const ask = done ? t("keep.item.release.done", x.pr ? prNum(x.pr) : x.title) : t("keep.item.release.open", x.title.length > 40 ? cutAtWord(x.title, 40) : x.title);
  const key = "release:" + (x.pr ?? x.taskId);
  // D715 (tapnow): the tap landed; the ask left at once (a dismiss), the busy control
  // answers this frame, until the outcome carrying this tap's id arrives.
  if (A.acting(key))
    return (
      <div class="kp-release releasing">
        <span class="ask">{ask}</span>
        <Btn kind="secondary" size="sm" busy label={t("keep.item.releasing")} about={x.title} onClick={() => {}} />
      </div>
    );
  return (
    <div class="kp-release">
      <GConfirm ask={ask} keep={t("task.end.keep")} go={t("keep.item.release")} about={x.title} onKeep={() => ((K.release = ""), A.changed())} onGo={() => ((K.release = ""), A.releaseItem(key, x.taskId))} />
      {A.actErr(key) && <p class="kp-why" role="status">{A.actErr(key)}</p>}
    </div>
  );
}

/** D661: a held task's other holders, each its own fact (the row is under its Keep). */
function holderFactsOf(task: import("./store.ts").Task | undefined): string[] {
  return task ? holderFacts(task) : [];
}

function ItemRow({ x }: { x: KeepItem }) {
  const w = itemWords(x);
  // D624: the facts a board used to show (CI, draft, a conflict or changes, the head) stand on
  // the row through the same words On hand uses, each its own element. D661: another holder
  // of the same PR (作者… / 复审… / 交给…) is one of those facts too.
  const task = A.S.tasks.get(x.taskId);
  const facts = [...(x.said ? prFacts(x.said) : []), ...holderFactsOf(task)];
  return (
    <div class="kp-item">
      <i class={`kp-dot big ${x.at}`} aria-hidden="true" />
      <span class="body">
        <span class="t">
          {x.pr && !x.title.includes(prNum(x.pr)) && <b>{prNum(x.pr)}</b>}
          <span>{noOrphan(x.title)}</span>
        </span>
        <span class={`st ${w.tone}`}>{w.text}</span>
        {facts.length > 0 && <Facts class="kp-item-facts" items={facts} />}
      </span>
      <span class="acts">
        {!A.acting(`release:${x.pr ?? x.taskId}`) && (
          <>
            {x.pr && <Btn kind="text" size="sm" label={t("keep.item.pr")} onClick={() => window.open(`https://github.com/${x.pr!.replace("#", "/pull/")}`, "_blank", "noopener")} />}
            <Btn kind="text" size="sm" label={t("keep.item.task")} onClick={() => goTask(x.taskId)} />
            {/* D602: 不用跟了 / Stop following, asked in place under the row. */}
            <Btn kind="text" size="sm" label={t("keep.item.release")} about={x.title} onClick={() => ((K.release = x.pr ?? x.taskId), A.changed())} />
          </>
        )}
      </span>
      {(K.release === (x.pr ?? x.taskId) || A.acting(`release:${x.pr ?? x.taskId}`)) && <ReleaseAsk x={x} />}
    </div>
  );
}

/** D616: 不用跟了 on a hand-off nobody took: the same confirm line as D602, and the record is
 *  withdrawn; the sender hears it once. */
function WithdrawAsk({ h, title }: { h: HandoffLine; title: string }) {
  const ask = t("keep.handoff.release", h.to, title.length > 40 ? cutAtWord(title, 40) : title);
  const key = "withdraw:" + h.id;
  if (A.acting(key))
    return (
      <div class="kp-release releasing">
        <span class="ask">{ask}</span>
        <Btn kind="secondary" size="sm" busy label={t("keep.item.releasing")} about={title} onClick={() => {}} />
      </div>
    );
  return (
    <div class="kp-release">
      <GConfirm ask={ask} keep={t("task.end.keep")} go={t("keep.item.release")} about={title} onKeep={() => ((K.release = ""), A.changed())} onGo={() => ((K.release = ""), A.withdrawHandoff(key, h.id))} />
      {A.actErr(key) && <p class="kp-why" role="status">{A.actErr(key)}</p>}
    </div>
  );
}

/** D609: a hand-off's row in 手上的事. It is the task's own row once one has it; before that it
 *  is the item and who gave it, and a returned or declined one carries why it came back. */
function HandoffRow({ h, k }: { h: HandoffLine; k: KeepPage }) {
  const item = h.taskId ? k.items.find((x) => x.taskId === h.taskId) : undefined;
  if (item && h.state === "taken") return <ItemRow x={item} />;
  const title = h.item.title?.trim() || h.item.ref;
  const pr = h.item.kind === "pr" ? h.item.ref : "";
  const rel: KeepItem = { taskId: h.taskId ?? h.id, title, at: "work", ...(pr ? { pr } : {}) };
  const key = pr || h.taskId || h.id;
  const waiting = h.state === "given" || h.state === "unclaimed";
  const why = (h.why || h.outcome || "").trim();
  return (
    <div class="kp-item">
      <i class={`kp-dot big ${waiting ? "rest" : "work"}`} aria-hidden="true" />
      <span class="body">
        <span class="t">
          {pr && !title.includes(prNum(pr)) && <b>{prNum(pr)}</b>}
          <span>{noOrphan(title)}</span>
        </span>
        {waiting ? (
          <>
            <Facts items={[h.sender, when(A.L, h.givenAt)]} class="kp-handoff-facts" />
            {h.overCap && <span class="st">{noOrphan(t("keep.handoff.overCap", h.overCap))}</span>}
          </>
        ) : (
          <>
            {why && <span class="st">{why}</span>}
            {h.answer && <span class="st">{noOrphan(t(`keep.handoff.answer.${h.answer}`, h.sender))}</span>}
          </>
        )}
      </span>
      <span class="acts">
        {A.acting("take:" + h.id) && <Btn kind="text" size="sm" busy label={t("keep.handoff.taking")} about={title} onClick={() => {}} />}
        {!A.acting("take:" + h.id) && !A.acting("release:" + key) && !A.acting("withdraw:" + h.id) && (
          <>
            {waiting && <Btn kind="text" size="sm" label={t("keep.handoff.take")} about={title} onClick={() => A.takeHandoff("take:" + h.id, h.id)} />}
            {waiting && <Btn kind="text" size="sm" label={t("keep.item.release")} about={title} onClick={() => ((K.release = key), A.changed())} />}
            {h.taskId && !waiting && <Btn kind="text" size="sm" label={t("keep.item.task")} onClick={() => goTask(h.taskId!)} />}
            {h.taskId && !waiting && (
              <Btn kind="text" size="sm" label={t("keep.item.release")} about={title} onClick={() => ((K.release = key), A.changed())} />
            )}
          </>
        )}
      </span>
      {waiting && (K.release === key || A.acting("withdraw:" + h.id)) && <WithdrawAsk h={h} title={title} />}
      {h.taskId && !waiting && (K.release === key || A.acting("release:" + key)) && <ReleaseAsk x={rel} />}
      {A.actErr("take:" + h.id) && <p class="kp-why" role="status">{A.actErr("take:" + h.id)}</p>}
    </div>
  );
}

/** D609: 手上的事 grouped by state: 等接手 first (who gave it and when), then 在做, then 退回了
 *  and 没接. One card holds every group, each group's head inside it; the card's hairline runs
 *  between rows and before a group's head. Nothing is drawn for an empty group. */
function HandoffGroups({ k }: { k: KeepPage }) {
  const groups = handoffGroups(k.handoffs ?? [], k.items);
  const any = groups.some((g) => g.rows.length || g.legacy.length);
  if (!any) return <p class="kp-empty">{t("keep.holding.none")}</p>;
  return (
    <div class="kp-card kp-handoffs">
      {groups.map((g) =>
        g.rows.length || g.legacy.length ? (
          <Fragment key={g.key}>
            <SectionHead label={t(`keep.holding.${g.key}`)} />
            {g.rows.map((h) => (
              <HandoffRow key={h.id} h={h} k={k} />
            ))}
            {g.legacy.map((x) => <ItemRow key={x.pr ?? x.taskId} x={x} />)}
          </Fragment>
        ) : null,
      )}
    </div>
  );
}

function Items({ k }: { k: KeepPage }) {
  if (!k.items.length) return <p class="kp-empty">{t("keep.holding.none")}</p>;
  return (
    <div class="kp-card">
      {k.items.map((x) => (
        <ItemRow key={x.pr ?? x.taskId} x={x} />
      ))}
    </div>
  );
}

function wakeLines(k: KeepPage): string[] {
  return k.wakes.flatMap((w) =>
    w.kind === "arrives"
      ? [t("keep.wake.arrives")]
      : w.kind === "every"
        ? [t("keep.every", rhythm(w.everyMs))]
        : w.kind === "at"
          ? [...splitFacts(w.words), ...(w.does ? [w.does] : [])] // D291: the clock and its zone are two facts; D892: what that round does
          : [w.words ? t("keep.wake.changes", w.words) : t("keep.wake.changes.prs")],
  );
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * D533: each rule changes in place with its own control, through the one path the partner's
 * keep_change takes: what is checked here (a range, an empty field) is said at once in the person's
 * words; core checks it all again. A change applies at once; its line and Undo stand under the card.
 */
function HowItRuns({ k }: { k: KeepPage }) {
  const ended = k.life === "done" || k.life === "stopped";
  const ed = new Set(k.editable ?? []);
  const e = K.edit;
  const d = e.draft;
  const open = (field: KeepField, draft: Record<string, string>) => {
    K.edit = { field, draft, busy: false, error: "" };
    K.words = freshWords();
    K.done = undefined;
    A.changed();
  };
  const cancel = () => ((K.edit = freshEdit()), A.changed());
  const fail = (key: string) => ((K.edit.error = t(key)), A.changed());
  const set = (key: string) => (v: string) => ((K.edit.draft[key] = v), (K.edit.error = ""), A.changed());
  const save = () => {
    if (e.busy) return;
    const f = e.field;
    let change: KeepChange | undefined;
    if (f === "every") {
      const n = Number(d.every);
      if (!d.every || n < 5 || n > 10_080) return fail("keep.edit.every.range");
      change = { everyMinutes: n };
    } else if (f === "at") {
      if (!TIME.test(d.time ?? "")) return fail("keep.edit.at.bad");
      change = { at: { ...(k.at ?? {}), every: (d.every || k.at?.every || "day") as "day", time: d.time! } as KeepChange["at"] };
    } else if (f === "until" || f === "limits") change = { [f]: (d[f] ?? "").trim() };
    else if (f === "speaks") change = { speaks: d.speaks === "keep.speaks.default" ? "" : d.speaks === "custom" ? (k.speaks ?? "") : t(d.speaks ?? "") };
    else if (f === "cap") {
      const n = Number(d.cap);
      if (!d.cap || n < 1 || n > 30) return fail("keep.edit.cap.range");
      change = { cap: n };
    } else if (f === "where") change = { ...(d.where !== undefined ? { where: d.where } : {}), ...(d.agent !== undefined ? { agent: d.agent } : {}) };
    else if (f === "address") {
      if (!(d.address ?? "").trim()) return fail("keep.edit.empty");
      change = { address: d.address!.trim() };
    }
    if (!change || !Object.keys(change).length) return cancel();
    K.edit.busy = true;
    sendChange(k.id, change);
  };
  const row = (p: { field?: KeepField; label: string; values: string[]; muted?: string; draft?: () => Record<string, string>; editor?: () => ComponentChildren }) => (
    <EditRow
      key={p.label}
      label={t(p.label)}
      values={p.values}
      muted={p.muted}
      editable={!!p.field && ed.has(p.field) && !ended}
      open={!!p.field && e.field === p.field}
      busy={e.busy}
      error={e.error}
      onOpen={() => p.field && p.draft && open(p.field, p.draft())}
      onSave={save}
      onCancel={cancel}
    >
      {p.editor?.()}
    </EditRow>
  );
  // 在哪儿做 / 谁来做: the pickers of D510, each only where there is a choice; a task in rounds names one (no 自动).
  const comps = taskComputers();
  const agents = taskAgents();
  const idOf = (c: { home: boolean; id: string }) => (c.home ? "local" : c.id);
  const auto = k.run !== "same";
  const whereOpts = [...(auto ? [{ v: "auto", label: t("newtasks.auto") }] : []), ...comps.map((c) => ({ v: idOf(c), label: c.name }))];
  const whoOpts = [...(auto ? [{ v: "auto", label: t("newtasks.auto") }] : []), ...agents.map((h) => ({ v: h, label: harnessName(h) }))];
  const pick = (label: string, value: string, options: { v: string; label: string }[], on: (v: string) => void) =>
    options.length <= SEG_MAX ? <Seg label={label} value={value} options={options} onPick={on} /> : <Select label={label} value={value} options={options} onPick={on} />;
  const whereWords = [k.where?.deviceName ?? (k.where || k.device ? t("keep.where.home") : ""), k.where?.harness ? harnessName(k.where.harness) : k.agent ? harnessName(k.agent) : ""].filter(Boolean);
  const canWhere = ed.has("where") && whereOpts.length > 1;
  const canWho = ed.has("agent") && whoOpts.length > 1;
  const speaksKey = SPEAKS.find((s) => (s === "keep.speaks.default" ? !k.speaks : t(s) === k.speaks)) ?? "custom";
  const everyMin = k.everyMs ? String(Math.round(k.everyMs / 60_000)) : "";
  const wakeField: KeepField | undefined = ed.has("every") ? "every" : ed.has("at") ? "at" : undefined;
  const helper = k.run === "perItem";
  const rows = [
    // D829 (research/266): where its rules live and at which commit; the row opens the file there.
    // D831 (§5.5): one more quiet line under it says how it stands against that file, with its PR
    // as the shared link; nothing when it runs as written.
    ...(k.spec
      ? [
          (() => {
            const spec = k.spec!;
            const note = specStanding(spec);
            const gone = spec.standing?.kind === "paused" && spec.standing.why === "fileDeleted";
            const how = gone ? "" : note.length || spec.standing ? t("keep.file.how") : t(spec.waits === "go" ? "keep.file.waits.go" : spec.waits === "broken" ? "keep.file.waits.broken" : "keep.file.how");
            return (
              <div key="keep.rule.file" class="er-file">
                <EditRow
                  label={t("keep.rule.file")}
                  values={[spec.repo, spec.path, ...(spec.commit ? [t("keep.file.at", spec.commit)] : [])]}
                  muted={how}
                  editable={false}
                  open={false}
                  href={spec.url}
                  onOpen={() => {}}
                  onSave={() => {}}
                  onCancel={() => {}}
                />
                {note.length > 0 && (
                  <p class="er-note" role="status">
                    {note.map((x, i) => ("href" in x ? <TextLink key={i} href={x.href} label={x.label} /> : <span key={i}>{x.text}</span>))}
                  </p>
                )}
              </div>
            );
          })(),
        ]
      : []),
    row({
      field: wakeField,
      label: "keep.rule.wakes",
      values: wakeLines(k),
      draft: (): Record<string, string> => (wakeField === "every" ? { every: everyMin } : { every: k.at?.every ?? "day", time: k.at?.time ?? "" }),
      editor: () =>
        e.field === "every" ? (
          <NumberField value={d.every ?? ""} label={t("keep.rule.wakes")} unit={t("keep.edit.every.unit")} autoFocus onInput={set("every")} />
        ) : (
          <span class="er-two">
            <Seg
              label={t("keep.rule.wakes")}
              value={d.every}
              options={[{ v: "day", label: t("keep.edit.at.day") }, { v: "weekday", label: t("keep.edit.at.weekday") }, ...(k.at && k.at.every !== "day" && k.at.every !== "weekday" ? [{ v: k.at.every, label: wakeLines(k)[0] ?? k.at.every }] : [])]}
              onPick={set("every")}
            />
            <Field value={d.time ?? ""} label={t("keep.edit.at.time")} placeholder="08:00" maxLength={5} autoFocus onInput={set("time")} />
          </span>
        ),
    }),
    ...(k.until || k.noEnd
      ? [row({ field: "until", label: "keep.rule.until", values: [k.end?.sentence ?? t(k.noEnd ? "keep.end.none" : "keep.until.none")], draft: () => ({ until: k.until ?? "" }), editor: () => <Field value={d.until ?? ""} label={t("keep.rule.until")} placeholder={t("keep.edit.until.ph")} autoFocus onInput={set("until")} /> })]
      : []),
    row({
      field: "speaks",
      label: "keep.rule.speaks",
      values: [k.speaks ?? t("keep.speaks.default")],
      muted: t("keep.speaks.quiet"),
      draft: () => ({ speaks: speaksKey }),
      editor: () => <Seg label={t("keep.rule.speaks")} value={d.speaks} options={[...SPEAKS.map((s) => ({ v: s as string, label: t(s) })), ...(speaksKey === "custom" ? [{ v: "custom", label: k.speaks ?? "" }] : [])]} onPick={set("speaks")} />,
    }),
    ...(helper
      ? [row({ field: "cap", label: "keep.rule.limits", values: [t(k.capElsewhere ? "keep.cap.elsewhere" : "keep.cap", k.cap ?? 10)], draft: () => ({ cap: String(k.cap ?? 10) }), editor: () => <NumberField value={d.cap ?? ""} label={t("keep.rule.limits")} unit={t("keep.edit.cap.unit")} autoFocus onInput={set("cap")} /> })]
      : k.limits || ed.has("limits")
        ? [row({ field: "limits", label: "keep.rule.limits", values: [k.limits ?? t("keep.limits.none")], draft: () => ({ limits: k.limits ?? "" }), editor: () => <Field value={d.limits ?? ""} label={t("keep.rule.limits")} placeholder={t("keep.edit.limits.ph")} autoFocus onInput={set("limits")} /> })]
        : []),
    ...(whereWords.length || canWhere || canWho
      ? [
          row({
            field: canWhere || canWho ? "where" : undefined,
            label: "keep.rule.where",
            values: [whereWords.length ? whereWords.join(t("keep.where.sep")) : t("newtasks.auto")],
            draft: () => ({}),
            editor: () => (
              <span class="er-two">
                {canWhere && (
                  <span class="er-pick">
                    <span class="lb">{t("keep.where.label")}</span>
                    {pick(t("keep.where.label"), d.where ?? k.device ?? "auto", whereOpts, set("where"))}
                  </span>
                )}
                {canWho && (
                  <span class="er-pick">
                    <span class="lb">{t("keep.who.label")}</span>
                    {pick(t("keep.who.label"), d.agent ?? k.agent ?? "auto", whoOpts, set("agent"))}
                  </span>
                )}
              </span>
            ),
          }),
        ]
      : []),
    ...(k.address
      ? [row({ field: "address", label: "keep.rule.address", values: [t("keep.address.name", k.address.name), ...(k.address.spaces?.length ? [t("keep.address.spaces", k.address.spaces.map((s) => s.replace(/ /g, "\u00a0")).join(t("keep.address.sep")))] : [])], muted: t(`keep.address.${k.address.mem}`), draft: () => ({ address: k.address!.name }), editor: () => <Field value={d.address ?? ""} label={t("keep.rule.address")} placeholder={t("keep.edit.address.ph")} autoFocus onInput={set("address")} /> })]
      : []),
  ];
  const done = K.done?.id === k.id ? K.done : undefined;
  // D620: 门铃 / Doorbell: off by default; on, the URL is shown once with Copy and curl;
  // Regenerate and Turn off. A helper takes work at its address, so it has no rounds to ring.
  const bellUrl = K.bell?.id === k.id ? K.bell.url : "";
  const bellCurl = bellUrl ? `curl -X POST -H 'X-Ducter-About: CI #42' '${bellUrl}'` : "";
  const sendBell = (action: "on" | "off" | "new") => {
    if (K.bellBusy) return;
    K.bellSending = action;
    K.bellBusy = true;
    K.bellError = "";
    A.send({ t: "keep_change", id: k.id, change: { bell: action } });
    A.changed();
  };
  // D620: Done folds the block, never a Cancel: the URL is already there, nothing to undo.
  const foldBell = () => ((K.bellOpen = false), (K.bellError = ""), A.changed());
  const bellFoot = (
    <>
      {k.bell ? (
        <>
          <Btn kind="text" size="sm" label={t("keep.bell.new")} disabled={K.bellBusy} onClick={() => sendBell("new")} />
          <DangerButton quiet label={t("keep.bell.on.act")} about={k.title} onClick={() => sendBell("off")} />
        </>
      ) : (
        <Btn kind="secondary" size="sm" label={t("keep.bell.off.act")} disabled={K.bellBusy} onClick={() => sendBell("on")} />
      )}
      <span class="end">
        <Btn kind="primary" size="sm" label={t("keep.bell.done")} onClick={foldBell} />
      </span>
    </>
  );
  const bellRow = (
    <EditRow
      label={t("keep.rule.bell")}
      values={[k.bell ? t("keep.bell.on") : t("keep.bell.off")]}
      editable={!ended}
      open={K.bellOpen}
      busy={K.bellBusy}
      error={K.bellError}
      saveLabel={t("keep.bell.done")}
      onOpen={() => ((K.bellOpen = true), (K.bellError = ""), A.changed())}
      onSave={foldBell}
      onCancel={foldBell}
      foot={bellFoot}
    >
      {!k.bell && <span class="later-note">{t("keep.bell.off.what")}</span>}
      {k.bell && bellUrl && (
        <>
          <CopyLine text={bellUrl} kind="check" />
          <span class="later-note">{t("keep.bell.curl")}</span>
          <CopyLine text={bellCurl} kind="line" />
          <span class="later-note">{t("keep.bell.note.once")}</span>
          <span class="later-note">{t("keep.bell.note.where")}</span>
        </>
      )}
      {k.bell && !bellUrl && <span class="later-note">{t("keep.bell.hidden")}</span>}
    </EditRow>
  );
  return (
    <>
      <div class="kp-card kp-rules">
        {rows}
        {/* D837: 以后 {name} 交来的都接 / Whatever {name} hands it: one quiet line per
            teammate, shown as any other rule; opening it offers 移除 / Remove. */}
        {(k.takesFrom ?? []).map((r) => (
          <EditRow
            key={r.id}
            label={t("keep.rule.takesFrom")}
            values={[t("keep.takesFrom", r.who)]}
            editable={!ended}
            open={K.take.open === r.id}
            error={K.take.open === r.id ? K.take.error : ""}
            onOpen={() => ((K.take = { open: r.id, busy: false, error: "" }), A.changed())}
            onSave={() => {}}
            onCancel={() => ((K.take = { open: "", busy: false, error: "" }), A.changed())}
            foot={
              <>
                <DangerButton quiet label={t("keep.takesFrom.remove")} about={r.who} onClick={() => {
                  K.take = { open: "", busy: true, error: "" };
                  A.send({ t: "keep_change", id: k.id, change: { handRuleRemove: r.id } });
                  A.changed();
                }} />
                <Btn kind="text" size="sm" label={t("keep.takesFrom.keep")} onClick={() => ((K.take = { open: "", busy: false, error: "" }), A.changed())} />
              </>
            }
          />
        ))}
        {/* D893: the chat-app channels whose people can hand it work; opened, the picker. */}
        {helper && k.groups && <GroupsRow k={k} g={k.groups} ended={ended} />}
        {!helper && bellRow}
        {!ended && (
          <div class="acts">
            {(() => {
              // D715 (tapnow): one gesture at a time; the pressed control is busy until its
              // own outcome arrives, and a refusal leaves its why under the row.
              const resuming = A.acting(keepKey(k.id, "resume"));
              const pausing = A.acting(keepKey(k.id, "pause"));
              const looking = A.acting(keepKey(k.id, "look_now"));
              const stopping = A.acting(keepKey(k.id, "stop"));
              const busy = resuming || pausing || looking || stopping;
              const why = A.actErr(keepKey(k.id, "resume")) || A.actErr(keepKey(k.id, "pause")) || A.actErr(keepKey(k.id, "look_now")) || A.actErr(keepKey(k.id, "stop"));
              return (
                <>
                  {k.life === "paused" && (resuming ? (
                    <Btn kind="secondary" size="sm" grow busy label={t("keep.act.resuming")} onClick={() => {}} />
                  ) : !busy && (
                    <Btn kind="secondary" size="sm" grow label={t("keep.resume")} onClick={() => act(k.id, { action: "resume" })} />
                  ))}
                  {k.life !== "paused" && (pausing ? (
                    <Btn kind="secondary" size="sm" grow busy label={t("keep.act.pausing")} onClick={() => {}} />
                  ) : !busy && (
                    <Btn kind="secondary" size="sm" grow chev expanded={K.pause} label={t("keep.pause")} onClick={() => ((K.pause = !K.pause), (K.stop = false), A.changed())} />
                  ))}
                  {k.life === "on" && !k.wakes.every((w) => w.kind === "arrives" || (w.kind === "changes" && !w.words)) && (looking ? (
                    <Btn kind="secondary" size="sm" grow busy label={t("keep.act.looking")} onClick={() => {}} />
                  ) : !busy && <Btn kind="secondary" size="sm" grow label={t("keep.look")} onClick={() => act(k.id, { action: "look_now" })} />)}
                  {/* D592: 结束 / End ends it for good: the destructive one, last, apart, asking in place (D289, D583). */}
                  {!K.stop && !stopping && (
                    <span class="end">
                      <DangerButton quiet label={t("keep.stop")} about={k.title} onClick={() => ((K.stop = true), (K.pause = false), A.changed())} />
                    </span>
                  )}
                  {why && <p class="kp-why" role="status">{why}</p>}
                </>
              );
            })()}
          </div>
        )}
        {K.pause && (
          <Menu class="kp-menu" label={t("keep.pause")} focusFirst onClose={() => ((K.pause = false), A.changed())}>
            {PAUSES.map((p) => (
              <MenuItem key={p.key} onClick={() => act(k.id, { action: "pause", ...((u) => (u ? { until: u } : {}))(p.until(Date.now())) })}>
                {t(p.key)}
              </MenuItem>
            ))}
          </Menu>
        )}
        {(K.stop || A.acting(keepKey(k.id, "stop"))) && (
          <div class="kp-stop">
            <p>{t("keep.stop.ask")}</p>
            <span class="acts">
              {A.acting(keepKey(k.id, "stop")) ? (
                <Btn kind="secondary" size="sm" busy label={t("keep.act.stopping")} about={k.title} onClick={() => {}} />
              ) : (
                <>
                  <DangerButton label={t("keep.stop.go")} about={k.title} onClick={() => act(k.id, { action: "stop" })} />
                  <Btn kind="text" size="sm" label={t("keep.stop.keep")} onClick={() => ((K.stop = false), A.changed())} />
                </>
              )}
            </span>
          </div>
        )}
      </div>
      {done && <Changed done={done} id={k.id} />}
    </>
  );
}

/** D533: the last change in one line under the card, with its Undo (once undone, one line says so). */
function Changed({ done, id }: { done: NonNullable<typeof K.done>; id: string }) {
  // D592: two lines at most until 展开, on the card's text edge; its actions under it on that edge.
  const [full, setFull] = useState(false);
  const text = done.undone ? t("keep.edit.undone") : t("keep.edit.done", done.edits.map((e) => editSentence("you", e)).join(t("keep.where.sep")));
  const long = [...text].length > 56;
  return (
    <div class="kp-changed" role="status">
      <p class={`w${long && !full ? " clamp" : ""}`}>{text}</p>
      {(long || (!done.undone && done.undo)) && (
        <span class="acts">
          {long && <Btn kind="text" size="sm" label={t(full ? "keep.edit.less" : "keep.edit.more")} expanded={full} onClick={() => setFull(!full)} />}
          {!done.undone && done.undo && <Btn kind="text" size="sm" label={t("keep.edit.undo")} onClick={() => sendChange(id, done.undo!, true)} />}
        </span>
      )}
    </div>
  );
}

/**
 * D533: 你说的 / You said, changed as words: saving them asks the cheap model once which rules the new
 * words change (principle 21), shown as a small diff for one Go; 只改说的话 keeps the rules as they are.
 */
function Said({ k }: { k: KeepPage }) {
  const w = K.words;
  const can = (k.editable ?? []).includes("said");
  // D1221: headings and lists as they are set in a message, never their marks.
  const words = <MarkdownHtml class="md" dir="auto" html={markdown(k.said)} />;
  if (!w.open && !can)
    return (
      <div class="kp-said">
        <span class="er-head">
          <b>{t("keep.said")}</b>
        </span>
        {words}
      </div>
    );
  // D592: the whole well opens it, its chevron on the label line, as a rule row is; never a lone 改.
  // The button is the label line, stretched over the well: a link in the words stays a link.
  if (!w.open)
    return (
      <div class="kp-said er-well">
        <button type="button" class="er-head" aria-label={t("keep.said.edit.about")} onClick={() => ((K.words = { open: true, draft: k.said, phase: "", proposal: undefined }), (K.edit = freshEdit()), (K.done = undefined), A.changed())}>
          <b>{t("keep.said")}</b>
          <Chev />
        </button>
        {words}
      </div>
    );
  const cancel = () => ((K.words = freshWords()), A.changed());
  const read = () => {
    const v = w.draft.trim();
    if (!v) return;
    if (v === k.said.trim()) return cancel();
    K.words.phase = "reading";
    K.edit.error = "";
    A.send({ t: "keep_words", id: k.id, said: v });
    A.changed();
  };
  const apply = (change: KeepChange) => ((K.words.phase = "saving"), (K.edit.error = ""), sendChange(k.id, change));
  const p = w.phase === "read" || w.phase === "saving" ? w.proposal : undefined;
  const rules = p?.ok ? p.edits.filter((x) => x.field !== "said") : [];
  return (
    <div class="kp-said open">
      <b>{t("keep.said")}</b>
      <TextBox value={w.draft} label={t("keep.said")} onInput={(v) => ((K.words.draft = v), w.phase === "read" && ((K.words.phase = ""), (K.words.proposal = undefined)), A.changed())} />
      {w.phase === "reading" && (
        <p class="kp-reading" role="status">
          <i class="breath" aria-hidden="true" />
          {t("keep.said.edit.read")}
        </p>
      )}
      {p && (
        <div class="kp-diff">
          {p.ok && rules.length > 0 ? (
            <>
              <p class="hd">{t("keep.said.edit.diff")}</p>
              {rules.map((x) => (
                <div key={x.field} class="kp-drow">
                  <span class="k">{t(RULE_OF[x.field])}</span>
                  <span class="ch">
                    <span class="from">{fieldWords(x.field, x.from)}</span>
                    <span class="to">{fieldWords(x.field, x.to)}</span>
                  </span>
                </div>
              ))}
            </>
          ) : (
            <p class="hd">{p.ok ? t("keep.said.edit.same") : t("keep.said.edit.unread")}</p>
          )}
        </div>
      )}
      {K.edit.error && (
        <p class="er-err" role="alert">
          {K.edit.error}
        </p>
      )}
      <span class="er-acts">
        {p?.ok && <Btn kind="primary" size="sm" label={rules.length ? t("keep.said.edit.go") : t("keep.edit.save")} disabled={w.phase === "saving"} onClick={() => apply(p.change)} />}
        {p && !p.ok && <Btn kind="primary" size="sm" label={t("keep.said.edit.only")} disabled={w.phase === "saving"} onClick={() => apply({ said: p.said })} />}
        {!p && <Btn kind="primary" size="sm" label={w.phase === "reading" ? t("keep.edit.saving") : t("keep.edit.save")} disabled={w.phase === "reading" || !w.draft.trim()} onClick={read} />}
        {p && rules.length > 0 && <Btn kind="secondary" size="sm" label={t("keep.said.edit.only")} disabled={w.phase === "saving"} onClick={() => apply({ said: p.said })} />}
        <Btn kind="text" size="sm" label={t("keep.edit.cancel")} onClick={cancel} />
      </span>
    </div>
  );
}

/** How long the talk box waits for the home to have the words before it gives them back. */
const SEND_WAIT_MS = 10_000;

/** D519: the talk box is the conversation's composer (composer.tsx): the same card, the same round
 *  send. Sending: the words wait greyed and the send is pressed in until the home has them; then the
 *  box empties and one line says the partner has it. */
function Talk({ k }: { k: KeepPage }) {
  const tk = K.talk;
  const example = k.run === "perItem" ? t("keep.talk.helper") : k.everyMs ? t("keep.talk.every") : t("keep.talk.at");
  if (tk.sending && (echoed(tk.sending) || Date.now() - tk.at > SEND_WAIT_MS)) {
    const got = echoed(tk.sending);
    tk.sending = "";
    if (got) (tk.text = ""), (tk.sent = k.id);
  }
  const send = () => {
    const v = tk.text.trim();
    if (!v || tk.sending) return;
    tk.sending = `p${Date.now().toString(36)}keep`;
    tk.at = Date.now();
    tk.sent = "";
    A.send({ t: "send", text: v, clientId: tk.sending, keep: k.id });
    setTimeout(() => A.changed(), SEND_WAIT_MS + 50);
    A.changed();
  };
  const place = t("keep.talk", example);
  return (
    <div class="kp-talk">
      <ComposerBox id="keep-talk" value={tk.text} onInput={(v) => ((tk.text = v), (tk.sent = ""), A.changed())} onSend={send} sending={!!tk.sending} label={place} placeholder={place} />
      {tk.sent === k.id && !tk.text && (
        <p class="kp-sent" role="status">
          {t("keep.talk.sent", A.nameOf(k.persona))}
        </p>
      )}
    </div>
  );
}

/** The other Keeps beside an opened one (the rail beside an opened task, D244), wide only: each its
 *  mark, its title in two lines cut at a word's end, and one line; every row the same height, the
 *  open one raised as the knob. */
export function KeepRail() {
  const ks = A.S.onHand?.keeps ?? [];
  return (
    <aside class="kp-rail" aria-label={t("keep.section")}>
      {/* D535: no back link here: the way back is the header's breadcrumb (对话 / 任务 / the Keep). */}
      <SectionHead label={t("keep.section")} />
      {ks.map((k) => (
        <KeepRow key={k.id} k={k} on={k.id === K.open} />
      ))}
    </aside>
  );
}

/** One Auto as one row: its mark, its title in two lines cut at a word's end, and one line (what
 *  waits for the person, else its beat), beside a Keep's page. */
export function KeepRow({ k, on }: { k: KeepSheet; on: boolean }) {
  const facts = keepFacts(k).filter((f) => f.tone === "needs");
  // D988: a round at work says what it is doing now (its newest words), moving or
  // away, never its beat alone.
  const live = facts.length ? undefined : runOf(k);
  const run = live?.run;
  const runLine = run ? (run.state !== "away" && run.now ? run.now : runWords(run).text) : "";
  const line = facts[0]?.text ?? (runLine || keepBeatWords(k));
  const tone = facts.length ? " needs" : run?.state === "away" ? " wait" : "";
  return (
    <button class={`k${on ? " on" : ""}`} onClick={() => openKeep(k.id)} aria-current={on ? "page" : undefined} title={k.title}>
      <KeepMark life={k.life} size={32} />
      <span class="kp-rtx">
        <span class="t">{noOrphan(cutAtWord(k.title, RAIL_COLS))}</span>
        <span class={`l${tone}${run?.state === "moving" ? " moving" : ""}`}>
          {run?.state === "moving" && live && <ItemMark x={live} />}
          <span class="lx">{line}</span>
        </span>
      </span>
    </button>
  );
}

/** A Keep's own page, in the board's place. */
export function KeepPageView({ room }: { room: string }) {
  return K.open === AUTOS ? <AutoRosterView room={room} /> : <KeepPageOf room={room} />;
}

function KeepPageOf({ room }: { room: string }) {
  const k = K.pages.get(K.open);
  const sheet = keepSheet(K.open);
  // The page follows On hand: asked again when its sheet changed, or when the first ask went before the home was there.
  // One ask at a time; an ask not answered (sent before the welcome, on an older socket, or lost) is asked again.
  const sig = keepSig(K.open);
  const inFlight = K.pending && K.askSock === A.S.welcomes && Date.now() - K.askedAt < KEEP_ASK_WAIT;
  if ((sig !== K.sig || (!k && !K.answered)) && A.S.welcomed && !inFlight) queueMicrotask(() => askKeep(sig));
  // A page asked for before the connection's welcome is dropped (only task actions wait for it in
  // conn.ts), so a phone opened on #keep=… sat at 正在打开… forever with nothing to render it again.
  // Ask again on a timer until the page arrives (or a few tries: a page that is gone stays gone).
  if (k) {
    clearTimeout(K.retry);
    K.retry = undefined;
  } else if (!K.retry && K.retries < 8) {
    K.retries++;
    K.retry = setTimeout(() => ((K.retry = undefined), A.changed()), 1600);
  }
  if (!k) return <div class="kp-page loading">{sheet ? t("keep.loading") : t("keep.gone")}</div>;
  const wide = room === "full";
  // Its tasks' questions (its items', and its own loop's: D519), each once.
  const decisions = k.decisions.flatMap((id) => {
    const taskId = [...new Set([...k.taskIds, ...k.items.map((x) => x.taskId)])].find((x) => A.S.pendingDecision(x)?.decisionId === id);
    const d = taskId ? A.S.pendingDecision(taskId) : undefined;
    return d && taskId ? [{ d, taskId }] : [];
  });
  // D1221: a change to what it is told, or to how it runs, has no task: it is asked here too.
  const own = A.S.openDecisions().filter((d) => d.keep?.id === k.id && (d.keep.ask === "words" || d.keep.ask === "set"));
  const waiting = (
    <>
      <SectionHead label={t("keep.waiting")} />
      {own.map((d) => (
        <DecisionCard key={d.decisionId} d={d} />
      ))}
      {decisions.map(({ d, taskId }) => (
        <DecisionCard key={d.decisionId} d={d} taskId={taskId} />
      ))}
    </>
  );
  const endWords = keepEndWords(k);
  const chips: { text: string; tone: "on" | "needs" | "" }[] = [
    { text: t(`keep.life.${k.life}`), tone: k.life === "on" ? "on" : "" },
    ...(k.asks ? [{ text: t("keep.asks", k.asks), tone: "needs" as const }] : []),
    // D650: the head says its end and its rounds beside since.
    ...(endWords ? [{ text: endWords, tone: "" as const }] : []),
    ...(k.roundsRun > 0 ? [{ text: t("keep.rounds.n", k.roundsRun), tone: "" as const }] : []),
    { text: t("keep.since", when(A.L, k.since)), tone: "" },
    ...(k.run === "perItem" && k.week ? [{ text: t("keep.week", k.week), tone: "" as const }] : []),
  ];
  return (
    <div class={`kp-page${wide ? " wide" : ""}`}>
      {/* D535: the way back is the header's (‹ 任务 beside the conversation and on a phone). */}
      <div class="kp-main">
        <header class="kp-ph">
          <KeepMark life={k.life} size={64} beat={beatNow(k)} busy={k.running} />
          <div>
            <p class="kick">{k.duty === "following" ? t("auto.follow.kicker") : t("keep.kicker", A.nameOf(k.persona))}</p>
            <h1>{noOrphan(k.title)}</h1>
            <p class="kp-life">
              {chips.map((c) => (
                <Tag key={c.text} text={c.text} tone={c.tone} />
              ))}
            </p>
          </div>
        </header>
        {/* D1221: a change to the Auto itself is asked before what it is told now: its choices in reach on a phone. */}
        {own.length > 0 && waiting}
        <Said k={k} />
        {/* D890: 准备好了吗 / Ready check. */}
        <ReadyCard k={k} />
        {!own.length && decisions.length > 0 && waiting}
        {/* A Keep in rounds is its one task, never an item: it holds something only when that task keeps a PR open (D519). */}
        {(k.run !== "same" || k.items.length > 0 || k.handoffs !== undefined) && <SectionHead label={t("keep.holding")} />}
        {(k.run !== "same" || k.items.length > 0 || k.handoffs !== undefined) && (k.handoffs !== undefined ? <HandoffGroups k={k} /> : <Items k={k} />)}
        <SectionHead label={t("keep.rounds")} />
        <Rounds k={k} />
        {k.life !== "done" && k.life !== "stopped" && <Talk k={k} />}
      </div>
      <div class="kp-side">
        <SectionHead label={t("keep.how")} />
        <HowItRuns k={k} />
      </div>
    </div>
  );
}

// ---------- the receipt card under the partner's words ----------

/** D511: the first-made moment: the lantern lighting up once, its four lines, the first round's
 *  result, and 打开 · 改一下 · 撤销 (each its own button). */
export function KeepReceipt({ card }: { card: KeepCard }) {
  const undone = card.undone || K.undone.has(card.id);
  const rows = [
    { k: "keep.card.when", v: card.when },
    // D892: an inbox Auto's own times, and what it does then, each its own row.
    ...(card.also ? [{ k: "keep.card.also", v: card.also.when }] : []),
    ...(card.also?.does ? [{ k: "keep.card.alsoDoes", v: card.also.does }] : []),
    ...(card.speaks ? [{ k: "keep.card.speaks", v: card.speaks }] : []),
    ...(card.until ? [{ k: "keep.card.until", v: card.until }] : []),
    ...(card.where ? [{ k: "keep.card.where", v: card.where }] : []),
  ];
  return (
    <div class={`kp-receipt${undone ? " undone" : ""}`}>
      <div class="hd">
        <span class="lit-up">
          <KeepMark life={undone ? "stopped" : "on"} />
        </span>
        <span class="kp-rtx">
          <span class="kick">{t(undone ? "keep.life.stopped" : "keep.life.on")}</span>
          <span class="t">{card.title}</span>
        </span>
      </div>
      <div class="kp-rrows">
        {rows.map((r) => (
          <div key={r.k} class="kp-rrow">
            <span class="k">{t(r.k)}</span>
            <span class="v">{r.v}</span>
          </div>
        ))}
      </div>
      {card.first && !undone && <p class="first">{t("keep.card.first", card.first)}</p>}
      {undone ? (
        <p class="first">{t("keep.card.undone")}</p>
      ) : (
        <div class="acts">
          <Btn kind="secondary" size="sm" label={t("keep.card.open")} onClick={() => openKeep(card.id)} />
          <Btn kind="text" size="sm" label={t("keep.card.change")} onClick={() => A.fillComposer(t("keep.card.change.fill", card.title))} />
          <Btn kind="text" size="sm" label={t("keep.card.undo")} onClick={() => (K.undone.add(card.id), A.keepAction(`keep:${card.id}:stop`, card.id, { action: "stop" }))} />
        </div>
      )}
      {card.firstEver && !undone && <p class="ever">{t("keep.card.firstEver")}</p>}
    </div>
  );
}

A.openKeep = openKeep;
A.openAutos = openAutos;
A.upInPlace = () => (K.open ? (keepUp().go(), true) : false);
A.leftOnHand = () => {
  K.open = "";
  K.fromAutos = false;
  K.pause = K.stop = false;
};
A.onKeepFrame = onKeepFrame;
A.onKeepEdit = onKeepEdit;
A.onChatGroups = onChatGroups;
