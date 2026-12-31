// `ducter status`: one look at the running process over its client WebSocket.
import type { Bodies, LogEvent, OnHand, ServerFrame, TaskCard } from "@ducter/protocol";
import { prOf } from "@ducter/protocol/src/pr-state.ts";
import type { T } from "./i18n.ts";
import { plainStyle, type Style } from "./doctor.ts";
import { nameSaid } from "@ducter/protocol/src/task-name.ts";
import { appAddress, GREETING_MS, openSocket, type Target } from "./home.ts";

export interface Snapshot {
  personaName: string;
  url: string;
  onHand: OnHand;
  decisions: Bodies["decision"][]; // still open
}

/** Says hello, collects welcome + replayed events + on_hand, then closes. */
export async function fetchSnapshot(target: Target | number, timeoutMs?: number): Promise<Snapshot | undefined> {
  const t: Target = typeof target === "number" ? { kind: "local", port: target } : target;
  timeoutMs ??= t.kind === "remote" ? GREETING_MS.remote : GREETING_MS.local;
  return new Promise((resolve) => {
    let ws: WebSocket;
    try {
      ws = openSocket(t);
    } catch {
      return resolve(undefined);
    }
    let personaName = "Ducter";
    let events: LogEvent[] = [];
    let settled = false;
    const done = (v: Snapshot | undefined) => {
      if (settled) return; // Bun fires onclose synchronously inside close()
      settled = true;
      clearTimeout(timer);
      resolve(v);
      try {
        ws.close();
      } catch {}
    };
    const timer = setTimeout(() => done(undefined), timeoutMs);
    ws.onopen = () => ws.send(JSON.stringify({ t: "hello" }));
    ws.onerror = () => done(undefined);
    ws.onclose = () => done(undefined);
    ws.onmessage = (m) => {
      let f: ServerFrame;
      try {
        f = JSON.parse(String(m.data));
      } catch {
        return;
      }
      if (f.t === "welcome") personaName = f.personaName;
      else if (f.t === "events") events = events.concat(f.events);
      // The header shows what a person opens, not the client socket.
      else if (f.t === "on_hand") done({ personaName, url: appAddress(t), onHand: f.onHand, decisions: openDecisions(events, f.onHand) });
    };
  });
}

/** The questions that ask now: the home's word on what is open and what is set aside (D481, D1292), and none put off to a time. */
export function openDecisions(events: LogEvent[], onHand?: Pick<OnHand, "openAsks">): Bodies["decision"][] {
  const asks = onHand?.openAsks;
  const quiet = new Set(asks?.aside);
  const later = new Set<string>();
  const open = new Map<string, Bodies["decision"]>();
  for (const e of events) {
    if (e.kind === "decision") {
      const b = e.body as Bodies["decision"];
      open.set(b.decisionId, b);
    } else if (e.kind === "decision_later") later.add((e.body as Bodies["decision_later"]).decisionId);
    else if (e.kind === "decision_back") later.delete((e.body as Bodies["decision_back"]).decisionId);
    else if (e.kind === "decision_resolved") open.delete((e.body as Bodies["decision_resolved"]).decisionId);
  }
  return [...open.values()].filter((d) => !later.has(d.decisionId) && !quiet.has(d.decisionId) && (!asks || asks.ids.includes(d.decisionId)));
}

/** A finished repo task whose commits aren't merged yet: it waits for the user's Merge. The task's
 *  own PR is the truth: one that merged, closed or was let go (a duplicate, not needed) never stands
 *  here, even when its branch still has commits the base doesn't. */
export function toMerge(c: TaskCard): boolean {
  if (c.place.kind !== "repo" || c.residency === "archived") return false;
  if (c.attention !== "done" && c.attention !== "done_claimed") return false;
  // A PR is where the work merges: merged, closed and let go are already done, and an open one
  // merges on GitHub, never through this local-merge list.
  if (prOf(c.prs)) return false;
  if (c.integrated?.act === "merge") return false;
  const r = c.lastReport;
  if (r?.branch) return r.branch.commits > 0;
  return Boolean(r?.evidence?.some((e) => e.kind === "diff"));
}

/** What the lists call a task, the word beside its name after it. */
export const called = (c: TaskCard, lang = "en") => nameSaid(c, lang);

/** The tasks a name picks: its id, else a case-insensitive part of its name or its title. The name a review wears
 *  is its work's: it means the work, never the review, which is picked by its title, its word or its id. */
export function pickTask(cards: TaskCard[], name: string): TaskCard[] {
  const n = name.trim().toLowerCase();
  if (!n) return [];
  const byId = cards.filter((c) => c.taskId.toLowerCase() === n);
  if (byId.length) return byId;
  const called = cards.filter((c) => !c.role?.of && c.name?.toLowerCase() === n);
  if (called.length) return called; // its whole name, over a title that only mentions it
  const has = (s: string | undefined) => !!s?.toLowerCase().includes(n);
  const named = cards.filter((c) => !c.role?.of && has(c.name));
  return cards.filter((c) => {
    if (!c.role?.of) return has(c.name) || has(c.title);
    const byWord = !has(c.name) && (has(nameSaid(c, "zh")) || has(nameSaid(c, "en")));
    return byWord || (has(c.title) && !named.some((w) => w.taskId === c.role!.of) && (!!c.role.read || !has(c.name)));
  });
}

/** The task `ducter merge` or `ducter undo` means: picked among all of them, and only then asked whether it `can`, so
 *  a work that can't is never answered with its review. What was only read from a title (`role.read`) counts for
 *  nothing here: neither its word nor the name it borrows. */
export function pickToAct(cards: TaskCard[], name: string, can: (c: TaskCard) => boolean): { task?: TaskCard; many?: TaskCard[] } {
  const plain = cards.map((c) => (c.role?.read ? { ...c, role: undefined, name: c.role.of ? undefined : c.name } : c));
  const ids = new Set(pickTask(plain, name).map((c) => c.taskId));
  const found = cards.filter((c) => ids.has(c.taskId));
  if (!found.some(can)) return {};
  return found.length > 1 ? { many: found } : { task: found[0] };
}

type ActionResult = { ok: boolean; message?: string; ref?: string; confirm?: { count: number; files: string[] } };

/** Sends one task_action over the client socket and waits for its action_result. */
export async function taskAction(target: Target | number, taskId: string, action: "merge" | "undo", timeoutMs = 5 * 60_000, extra: { force?: boolean } = {}): Promise<ActionResult | undefined> {
  return new Promise((resolve) => {
    let ws: WebSocket;
    try {
      ws = openSocket(target);
    } catch {
      return resolve(undefined);
    }
    let settled = false;
    const done = (v: ActionResult | undefined) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(v);
      try {
        ws.close();
      } catch {}
    };
    const timer = setTimeout(() => done(undefined), timeoutMs);
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: "hello" }));
      ws.send(JSON.stringify({ t: "task_action", taskId, action, ...extra }));
    };
    ws.onerror = () => done(undefined);
    ws.onclose = () => done(undefined);
    ws.onmessage = (m) => {
      let f: ServerFrame;
      try {
        f = JSON.parse(String(m.data));
      } catch {
        return;
      }
      if (f.t === "action_result" && f.taskId === taskId && f.action === action) done({ ok: f.ok, ...(f.message ? { message: f.message } : {}), ...(f.ref ? { ref: f.ref } : {}), ...(f.confirm ? { confirm: f.confirm } : {}) });
    };
  });
}

const LANES: { key: "status.needsYou" | "status.toMerge" | "status.working" | "status.waiting"; match: (c: TaskCard) => boolean; hint?: true }[] = [
  { key: "status.needsYou", match: (c) => c.attention === "needs_you" },
  // Fresh-user QA: finished work nobody merged was invisible here.
  { key: "status.toMerge", match: toMerge, hint: true },
  { key: "status.working", match: (c) => !toMerge(c) && (c.attention === "working" || c.attention === "queued" || c.attention === "done_claimed") },
  { key: "status.waiting", match: (c) => c.attention === "blocked" },
];

const hhmm = (iso: string) => {
  const d = new Date(iso);
  return isNaN(+d) ? iso : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export function formatSnapshot(s: Snapshot, t: T, style: Style = plainStyle): string {
  const lines = [style.bold(t("status.header", { name: s.personaName, url: s.url })), ""];
  let any = false;
  for (const lane of LANES) {
    const cards = s.onHand.tasks.filter(lane.match);
    if (!cards.length) continue;
    any = true;
    lines.push(`${t(lane.key)} (${cards.length})`);
    for (const c of cards) {
      const why = c.reason || c.lastReport?.summary;
      lines.push(`  • ${called(c, t.lang)}${c.project ? style.dim(`  ${c.project}`) : ""}`);
      if (why) lines.push(`    ${style.dim(why.split("\n")[0]!.slice(0, 100))}`);
    }
    if (lane.hint) lines.push(style.dim(`  ${t("status.mergeHint")}`));
    lines.push("");
  }
  if (s.decisions.length) {
    any = true;
    lines.push(`${t("status.decisions")} (${s.decisions.length})`);
    for (const d of s.decisions) {
      lines.push(`  ? ${d.question}`);
      const go = `${t("status.go")}: ${d.goLabel}`;
      const def = d.defaultAt ? `  ${style.dim(t("status.default", { option: d.defaultOption === "go" ? t("status.go") : t("status.hold"), time: hhmm(d.defaultAt) }))}` : "";
      lines.push(`    [${go}] [${t("status.hold")}]${def}`);
    }
    lines.push("");
  }
  const done = s.onHand.counts.done_today;
  if (done) lines.push(t("status.doneLine", { n: done }));
  if (!any && !done) lines.push(t("status.noTasks"));
  return lines.join("\n").trimEnd();
}
