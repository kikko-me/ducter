// 全部更新 / Update all (D224): one card at the top of Settings › 你的设备 whenever anything is
// behind. Before: how many, the first few with from → to, the order in one line, what can't take
// part and why, one button. Under way: one calm list that ticks itself off, each step in the
// single update's own words, 停止剩下的. After: what happened, why for what didn't, 再试一次, and
// the offer to keep everything up to date. The plan lives on the home; this only shows it. Every
// control is a shared one (controls.tsx); the marks are drawn.
import type { UpdateAllItem, UpdateAllNotNow, UpdateAllPlan, UpdateAllView } from "@ducter/protocol";
import { useEffect, useState } from "preact/hooks";
import { A } from "./app.ts";
import { isSlow, keepWaiting, updatingWords } from "./agent-progress.ts";
import { Btn, Toggle } from "./controls.tsx";
import { harnessName, keepClauses } from "./format.ts";
import { CopyLine } from "./lend.tsx";
import { nativeInfo } from "./native.ts";
import { installerLines } from "./update-lines.ts";

// Batch C: the hero's reach and the one installer block are the same rules the Mac's About uses.
export { installerLines, updateLine, updatableFromHere } from "./update-lines.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
const SHOWN = 4;

/** Batch C: the offer's one hero line, the same words the Mac's About hero uses. */
export const offerLine = (n: number): string => t(n === 1 ? "need.update.one" : "need.update", n);

// D329: the home's Nowledge Mem is a step too; its states read as an agent's.
export const itemName = (i: Pick<UpdateAllItem, "kind" | "deviceName" | "harness">) => (i.kind === "ducter" ? t("upall.item.ducter", i.deviceName) : i.kind === "mem" ? t("upall.item.mem", i.deviceName) : t("upall.item.agent", harnessName(i.harness ?? ""), i.deviceName));

/** A running step in the single update's own words (devup.phase.*, agentv.phase.*); D227: or what it waits on. */
function runningWords(i: UpdateAllItem): string {
  if (i.wait === "reconnect") return t("upall.state.reconnect", i.deviceName);
  if (i.kind === "agent" && i.retried && (!i.phase || i.phase === "updating")) return t("upall.state.retry", i.to);
  if (i.kind === "ducter") {
    switch (i.phase) {
      case "downloading":
        return i.progress && i.progress > 0.01 ? t("devup.phase.downloading.pct", i.to, Math.round(i.progress * 100)) : t("devup.phase.downloading", i.to);
      case "verifying":
        return t("devup.phase.verifying", i.to);
      case "waiting":
        return t("devup.phase.waiting");
      case "restarting":
        return t("devup.phase.restarting");
    }
    return t("devup.phase.downloading", i.to);
  }
  // D329: Mem may not name its newer version: the bare word.
  if (i.kind === "mem" && !i.to && (!i.phase || i.phase === "updating")) return t("upall.state.updating.bare");
  switch (i.phase) {
    case "waiting":
      return t("agentv.phase.waiting");
    case "checking":
      return t("agentv.phase.checking", i.to);
  }
  // D362: what it is doing now, in words that move.
  return (i.kind === "agent" && updatingWords(i, i.to)) || t("agentv.phase.updating", i.to);
}

/** D362: a running agent step past its usual time on that computer (re-asked on every tick). */
export const slowStep = (i: UpdateAllItem, now = Date.now()) => i.kind === "agent" && i.state === "running" && i.wait !== "reconnect" && isSlow(i.key, i, now);

/** Where one step stands, in words. */
export function stateWords(i: UpdateAllItem): string {
  switch (i.state) {
    case "queued":
      return t("upall.state.queued");
    case "waiting":
      if (i.wait === "ducter") return t("upall.state.ducter", i.deviceName);
      return (i.busy ?? 1) <= 1 ? t("upall.state.waiting.one") : t("upall.state.waiting", i.busy);
    case "running":
      return runningWords(i);
    case "done":
      return i.to ? t("upall.state.done", i.to) : t("upall.state.done.bare");
    case "failed":
      return i.rolledBack ? t("upall.state.rolledback", i.from) : t("upall.state.failed");
    case "skipped":
      if (i.reason === "stale") return t("upall.state.stale");
      return i.reason === "home" ? t("upall.state.home", i.detail ?? "") : i.reason === "offline" ? t("upall.state.offline") : t("upall.state.stopped");
  }
}

/** Why a step didn't update, in one plain line (none for a step that only waited on another). */
export function whyWords(i: UpdateAllItem): string {
  if (i.state !== "failed") return "";
  if (i.reason === "no_answer") return t("upall.why.no_answer");
  if (i.reason === "interrupted") return t("upall.why.interrupted", i.deviceName);
  const key = i.kind === "ducter" ? `devup.why.${i.reason ?? "failed"}` : `agentv.why.${i.reason ?? "failed"}`;
  const s = t(key);
  return s === key ? t("devup.why.failed") : s;
}

/** From → to; D329: Mem may not name its newer version, then only the version it is on. */
export const versions = (i: Pick<UpdateAllItem, "from" | "to">) => (i.to && i.to !== i.from ? t("upall.versions", i.from, i.to) : i.from);

/**
 * The offer's rows on the card: the first few, and D329: the home's Nowledge Mem always (it comes last
 * in the plan, and a row hidden under "N more" is a step the person didn't see).
 */
export function shownOffer(items: UpdateAllItem[], max = SHOWN): UpdateAllItem[] {
  if (items.length <= max) return items;
  const mem = items.filter((i) => i.kind === "mem");
  if (!mem.length) return items.slice(0, max);
  return [...items.filter((i) => i.kind !== "mem").slice(0, Math.max(0, max - mem.length)), ...mem];
}

/** The order note: D329 names Nowledge Mem when it is a step. */
export function orderWords(items: UpdateAllItem[], home: string, computers: number): string {
  const mem = items.some((i) => i.kind === "mem");
  // The home comes first only when its own Ducter is a step here (never one in a container, D1208).
  const first = items.some((i) => i.kind === "ducter" && i.device === "local");
  if (computers > 1 && home && first) return t(mem ? "upall.order.mem" : "upall.order", home);
  return t(mem ? "upall.order.solo.mem" : "upall.order.solo");
}

/** The card's title for a plan. */
export function planTitle(p: UpdateAllPlan): string {
  if (!p.finishedAt && p.supersededBy) return t("upall.superseded", p.supersededBy);
  if (!p.finishedAt) return t(p.items.length === 1 ? "upall.running.one" : "upall.running");
  const done = p.items.filter((i) => i.state === "done").length;
  const failed = p.items.filter((i) => i.state === "failed").length;
  const stale = p.items.filter((i) => i.state === "skipped" && i.reason === "stale").length;
  if (p.stopped) return t("upall.done.stopped", done);
  return failed + stale ? t("upall.done.some", done, failed + stale) : t("upall.done.all");
}

/**
 * The computers the offer can't take in, one sentence per reason: two Macs behind in the same way
 * are one line naming both, never the same sentence twice with a different name. The same rule as
 * the Mac's (updAllNotNowLines).
 */
export function notNowNotes(nn: UpdateAllNotNow[]): string[] {
  const groups: { why: string; names: string[] }[] = [];
  for (const x of nn) {
    const why = x.why === "offline" || x.why === "app_old" ? x.why : "other";
    const g = groups.find((g) => g.why === why);
    if (g) g.names.push(x.deviceName);
    else groups.push({ why, names: [x.deviceName] });
  }
  return groups.map(({ why, names }) => t(names.length === 1 ? `upall.notnow.${why}` : `upall.notnow.${why}.many`, names.join(t("acct.sep"))));
}

/** A drawn mark for a step's state (never a symbol a phone might draw as an emoji). */
export function Mark({ state }: { state: UpdateAllItem["state"] }) {
  const ring = <circle cx="9" cy="9" r="6.5" fill="none" stroke="var(--line)" stroke-width="1.8" />;
  return (
    <svg class={`ua-mark ${state}`} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      {state === "done" ? (
        <>
          <circle cx="9" cy="9" r="8" fill="var(--done-surface)" />
          <path d="M5.4 9.3l2.4 2.4 4.8-5.2" fill="none" stroke="var(--done-ink)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </>
      ) : state === "failed" ? (
        <>
          <circle cx="9" cy="9" r="8" fill="var(--failed-surface)" />
          <path d="M9 5v4.6" stroke="var(--failed-ink)" stroke-width="1.9" stroke-linecap="round" />
          <circle cx="9" cy="12.4" r="1.1" fill="var(--failed-ink)" />
        </>
      ) : state === "running" ? (
        <>
          {ring}
          <path class="spin" d="M9 2.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke="var(--working-ink)" stroke-width="1.8" stroke-linecap="round" />
        </>
      ) : state === "waiting" ? (
        <>
          {ring}
          <path d="M7.4 6.6v4.8M10.6 6.6v4.8" stroke="var(--ink-muted)" stroke-width="1.6" stroke-linecap="round" />
        </>
      ) : state === "skipped" ? (
        <>
          {ring}
          <path d="M6.2 9h5.6" stroke="var(--ink-muted)" stroke-width="1.6" stroke-linecap="round" />
        </>
      ) : (
        ring
      )}
    </svg>
  );
}

/** D362: one quiet line under a slow step, and its two choices (停止 stops only this step). */
function SlowLine({ i, onWait }: { i: UpdateAllItem; onWait: () => void }) {
  return (
    <div class="ua-slow">
      <span class="ua-slow-line">{t("upall.slow")}</span>
      <span class="ua-slow-act">
        <Btn kind="text" size="sm" label={t("upall.slow.wait")} onClick={() => (keepWaiting(i.key, i), onWait())} />
        <Btn kind="secondary" size="sm" label={t("upall.slow.stop")} onClick={() => A.send({ t: "update_all", stopItem: i.key })} />
      </span>
    </div>
  );
}

function Row({ i, words, onWait, marker = true }: { i: UpdateAllItem; words?: boolean; onWait?: () => void; marker?: boolean }) {
  const why = words ? whyWords(i) : "";
  return (
    <div class={`ua-row ${i.state}${marker ? "" : " no-mark"}`} role="listitem" aria-label={`${itemName(i)}, ${versions(i)}${words ? `, ${stateWords(i)}` : ""}`}>
      {marker && <Mark state={i.state} />}
      <span class="ua-what">
        <span class="ua-name">{itemName(i)}</span>
        <span class="ua-ver">{versions(i)}</span>
      </span>
      {words && <span class={`ua-state ${i.state}`}>{stateWords(i)}</span>}
      {why && <span class="ua-why">{why}</span>}
      {words && onWait && slowStep(i) && <SlowLine i={i} onWait={onWait} />}
    </div>
  );
}

/** A few names as a sentence says them (MacBook Pro 和 MacBook Air), as settings-home's andList. */
const sayNames = (xs: string[]) => (xs.length < 2 ? xs.join("") : t("chats.and", xs.slice(0, -1).join(t("acct.sep")), xs[xs.length - 1]));

/** What the apps do themselves at the end: the phone page reloads, the Android app checks. */
function clientLine(v: UpdateAllView): string {
  const items = v.plan?.items ?? v.offer;
  if (nativeInfo()?.platform === "android") return t("upall.android");
  return items.some((i) => i.kind === "ducter" && i.device === "local") ? t("upall.page.reload") : "";
}

export function UpdateAllCard() {
  const v = A.updateAll;
  // D362: a running agent step's elapsed time and its slow line move on their own, once a second.
  const live = !!v?.plan && !v.plan.finishedAt && v.plan.items.some((i) => i.kind === "agent" && i.state === "running");
  const [, tick] = useState(0);
  useEffect(() => {
    if (!live) return;
    const h = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(h);
  }, [live]);
  if (!v) return null;
  const p = v.plan;
  if (!p && !v.offer.length) return null;
  const items = p?.items ?? v.offer;
  const home = A.devices?.find((d) => d.home)?.name ?? "";
  const computers = new Set(items.map((i) => i.device)).size + v.notNow.length;
  const foot = clientLine(v);
  // D675's leftovers: a single item is not a list; its lone ring read as a checkbox.
  const marker = items.length > 1;
  if (!p) {
    const n = items.length;
    // Batch C: the one update is said once, here: the hero line and the shared primary 更新. The
    // computers the hero can't reach share one installer block under the list (their line to run).
    const installers = installerLines(A.devices ?? []);
    return (
      <section class="ua" aria-label={offerLine(n)}>
        <div class="ua-head">
          <b>{offerLine(n)}</b>
        </div>
        <div class="ua-list" role="list">
          {shownOffer(items).map((i) => (
            <Row key={i.key} i={i} marker={marker} />
          ))}
          {n > shownOffer(items).length && <div class="ua-more">{t("upall.more", n - shownOffer(items).length)}</div>}
        </div>
        <div class="ua-note">{orderWords(items, home, computers)}</div>
        {/* Settings pass 3: the one 更新 comes after what it updates and in which order (it stood
            above them: a button before its object), and before what it can't reach, which is the
            person's own step. As the Mac's About hero. */}
        {/* D851: what the page does at the end of this 更新 is said with it, before the line
            to run elsewhere (after that line it read as what running the line does). */}
        {foot && <div class="ua-note quiet">{foot}</div>}
        <div class="ua-act go">
          <Btn kind="primary" grow label={t(n === 1 ? "upall.button.one" : "upall.button")} onClick={() => A.startUpdateAll()} />
        </div>
        {/* A Mac the block below names isn't said twice: its line to run says it (said once). */}
        {notNowNotes(v.notNow.filter((x) => !A.devices?.some((d) => (d.home ? "local" : d.id) === x.device && d.update?.nightly)).filter((x) => x.why === "offline" || !installers.some((g) => g.names.includes(x.deviceName) && (x.why === "app_old" || !!g.why)))).map((line) => (
          <div class="ua-note quiet" key={line}>
            {line}
          </div>
        ))}
        {installers.map((g) => (
          <div class="ua-install" key={g.line}>
            <div class="ua-note quiet">{g.why ? keepClauses(t(g.why, sayNames(g.names))) : t(g.names.length === 1 ? "upall.run.one" : "upall.run.many", g.names.join(t("acct.sep")))}</div>
            <CopyLine text={g.line} kind="line" />
          </div>
        ))}
      </section>
    );
  }
  const over = !!p.finishedAt;
  const superseded = !!p.supersededBy;
  const dismissible = over || superseded;
  const canStart = superseded ? v.offer.length > 0 : over && p.items.some((i) => i.state === "failed");
  return (
    <section class={`ua${over ? " over" : ""}`} aria-label={planTitle(p)} aria-live="polite">
      <div class="ua-head">
        <b>{planTitle(p)}</b>
      </div>
      <div class="ua-list" role="list">
        {p.items.map((i) => (
          <Row key={i.key} i={i} words marker={marker} onWait={() => tick((n) => n + 1)} />
        ))}
      </div>
      {!dismissible && foot && <div class="ua-note quiet">{foot}</div>}
      <div class="ua-act">
        {!dismissible && p.items.some((i) => i.state === "queued" || i.state === "waiting") && <Btn kind="text" size="sm" label={t("upall.stop")} onClick={() => A.stopUpdateAll()} />}
        {/* D314: the card's one decision is a small secondary clay button; with something to retry, that is 再试一次 and 完成 steps back to quiet text before it. */}
        {dismissible && <Btn kind={canStart ? "text" : "secondary"} size="sm" label={t("upall.dismiss")} onClick={() => A.dismissUpdateAll()} />}
        {canStart && <Btn kind="secondary" size="sm" label={t(superseded ? "upall.start_latest" : "upall.retry")} onClick={() => A.startUpdateAll()} />}
      </div>
      {over && A.settings && !A.settings.autoUpdate && <Toggle label={t("upall.auto")} help={t("upall.auto.note")} checked={false} onChange={(on) => A.setSettings({ autoUpdate: on })} />}
    </section>
  );
}
