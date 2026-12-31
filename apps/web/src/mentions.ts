// D534: what the composers' @ and / lists hold between renders (design/mentions.md): the home's
// answer for what is typed after @ (asked as the words change, the newest answer kept), each
// composer's / list (asked once per place, kept for five minutes) and what a picked entry does.
// The popover itself is composer.tsx's MentionPop; the words and the picked references are the
// composer's (A.refsFor).
import type { MentionItem, Ref, ServerFrame, SlashEntry } from "@ducter/protocol";
import { MENTION_ROWS, rank } from "@ducter/protocol";
import { A } from "./app.ts";

type MentionRes = Extract<ServerFrame, { t: "mention_list" }>;
type SlashRes = Extract<ServerFrame, { t: "slash_list" }>;

export const M = {
  n: 0,
  /** The @ list's newest ask, and its answer. */
  asked: "",
  q: "",
  where: "",
  items: undefined as MentionItem[] | undefined,
  timer: 0 as ReturnType<typeof setTimeout> | 0,
  /** The / lists by where: the partner's (""), a task's, a New task's "new", each keyed at ask
   *  time by (place, agent, computer, folder), with when they came — a /switch to another agent
   *  or computer is a new key at once, and a stale answer is never read. */
  slash: new Map<string, { entries: SlashEntry[]; harness?: string; device?: string; at: number; pending?: boolean }>(),
  slashAsked: new Map<string, string>(),
  /** D782: an answer that said pending: its full answer follows under the same id. */
  slashFollows: new Map<string, string>(),
};

const FRESH = 5 * 60_000;

/** The / list a composer reads: the partner's (""), a task's (its id, on its own agent and
 *  computer), or a New task's chosen computer and agent (its folder as the cwd). */
export function slashKey(where: string, o: { harness?: string; device?: string; cwd?: string } = {}): string {
  return `${where}\u0000${o.harness ?? ""}\u0000${o.device ?? ""}\u0000${o.cwd ?? ""}`;
}

/** A task's or a New task's computer as a cache key: the home is "" (a worker's id stays). */
export const deviceKey = (d: string | undefined) => (d && d !== "local" ? d : "");

/** Asks the home for the @ list for q (a moment after the last keystroke). A task's box names the
 *  task; a New task's (or the partner's, where "") asks the home's own lists. */
export function askMentions(where: string, q: string, task = true) {
  if (M.timer) clearTimeout(M.timer);
  if (M.where !== where || M.q !== q) M.items = M.where === where ? M.items : undefined;
  M.where = where;
  M.q = q;
  M.timer = setTimeout(() => {
    M.timer = 0;
    M.asked = `m${++M.n}`;
    A.send({ t: "mention_find", id: M.asked, q, ...(where && task ? { taskId: where } : {}) });
  }, 90);
}

/** The / list for a place, asked when missing or old (keyed by agent and computer too, #295). A
 *  task's box names its task; a New task's names the chosen agent, computer and folder instead. */
export function slashOf(where: string, o: { task?: boolean; harness?: string; device?: string; cwd?: string } = {}): { entries: SlashEntry[]; harness?: string; device?: string; pending?: boolean } | undefined {
  const key = slashKey(where, o);
  const have = M.slash.get(key);
  // A pending answer's follow-up is on its way; one lost with a dropped socket is asked again.
  const following = have?.pending && Date.now() - have.at < 90_000;
  if ((!have || have.pending || Date.now() - have.at > FRESH) && !M.slashAsked.has(key) && !following) {
    const id = `s${++M.n}`;
    M.slashAsked.set(key, id);
    A.send({ t: "slash_find", id, ...(o.task && where ? { taskId: where } : {}), ...(o.harness ? { harness: o.harness } : {}), ...(o.device ? { device: o.device } : {}), ...(o.cwd ? { cwd: o.cwd } : {}) });
  }
  return have;
}

/** The home's answers (app.ts hands them here); a stale @ answer is dropped. */
export function onMentionFrame(f: MentionRes | SlashRes) {
  if (f.t === "mention_list") {
    if (f.id !== M.asked) return;
    M.items = f.items;
  } else {
    // #295: store under the key it was asked with (the agent or computer may have switched since).
    // D782: a pending answer is what the home knew at once; the full one follows, same id.
    const key = [...M.slashAsked.entries()].find(([, id]) => id === f.id)?.[0] ?? M.slashFollows.get(f.id);
    if (!key) return;
    M.slashAsked.delete(key);
    if (f.pending) M.slashFollows.set(f.id, key);
    else M.slashFollows.delete(f.id);
    M.slash.set(key, { entries: f.entries, ...(f.harness ? { harness: f.harness } : {}), ...(f.device ? { device: f.device } : {}), at: Date.now(), ...(f.pending ? { pending: true } : {}) });
  }
  A.changed();
}
queueMicrotask(() => (A.mentionFrame = onMentionFrame));

/** Forgets the @ list (the popover closed). */
export function closeMentions() {
  if (M.timer) clearTimeout(M.timer);
  M.timer = 0;
  M.asked = "";
  M.items = undefined;
  M.q = "";
}

/** D782: a row's identity, so the selection stays on it when the list fills in under it. */
export function rowKey(r: PopRow): string {
  return r.kind === "ref" ? `r\u0000${r.item.kind}\u0000${r.item.id}` : `s\u0000${r.entry.group}\u0000${r.entry.name}`;
}

/** One section of the popover: its name's key and its rows. */
export interface PopSection {
  key: string;
  rows: PopRow[];
}
export type PopRow = { kind: "ref"; item: MentionItem } | { kind: "slash"; entry: SlashEntry };

const REF_GROUPS: { key: string; kinds: MentionItem["kind"][] }[] = [
  { key: "mention.group.tasks", kinds: ["task"] },
  { key: "mention.group.files", kinds: ["file"] },
  { key: "mention.group.keeps", kinds: ["keep"] },
  { key: "mention.group.partners", kinds: ["partner"] },
  { key: "mention.group.code", kinds: ["pr", "issue"] },
];

/** The @ list in its sections (the home ranked it). */
export function mentionSections(items: MentionItem[]): PopSection[] {
  return REF_GROUPS.map((g) => ({ key: g.key, rows: items.filter((i) => g.kinds.includes(i.kind)).map((item): PopRow => ({ kind: "ref", item })) })).filter((s) => s.rows.length);
}

/** The / list for q in its sections: Ducter's own entries by their words, the rest by name. */
export function slashSections(entries: SlashEntry[], q: string, word: (e: SlashEntry) => string): PopSection[] {
  const order: SlashEntry["group"][] = ["task", "ducter", "native", "skills"];
  const out: PopSection[] = [];
  for (const g of order) {
    const of = entries.filter((e) => e.group === g);
    const hits = rank(of, q, (e) => (e.group === "ducter" || e.group === "task" ? `${e.name} ${word(e)}` : e.name), (e) => e.about ?? "").slice(0, g === "native" || g === "skills" ? 60 : MENTION_ROWS);
    if (hits.length) out.push({ key: `slash.group.${g}`, rows: hits.map((entry): PopRow => ({ kind: "slash", entry })) });
  }
  return out;
}

/** Runs one of Ducter's own / entries at once, its sheet opening where it has one. */
export async function runSlash(run: NonNullable<SlashEntry["run"]>, where: string) {
  switch (run) {
    case "new_task":
      return A.command("new");
    case "find":
      return A.command("switch");
    case "handover":
      return (await import("./handover.tsx")).openHand({ door: "find" });
    case "pause":
      return void (where && A.taskAction(where, "interrupt"));
    case "switch":
      return void (where && A.openSwitch(where));
    case "fork": {
      const task = where ? A.S.tasks.get(where) : undefined;
      if (!task) return;
      const { harnessOf, title } = await import("./store.ts");
      (await import("./past-preview.tsx")).startRedo({ taskId: task.id, title: title(task), harness: harnessOf(task) });
      return;
    }
  }
}

/** Adds a picked reference to a composer's (once). */
export function pickRef(where: string, r: Ref) {
  const have = A.refsFor.get(where) ?? [];
  if (!have.some((x) => x.kind === r.kind && x.id === r.id && x.label === r.label)) A.refsFor.set(where, [...have, r]);
}
