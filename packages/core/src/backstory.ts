// 前因后果 / How we got here, from the Log (D722). A needs-you card's backstory is computed
// when the card is asked, from facts only:
//   - the subject's key and the person's words that started the work (cause.ts, never the latest message);
//   - the task's own reports since, each as its gist (`task_gist`, else the report's own first
//     line) — never a new model summary;
//   - the person's own earlier answers on this subject (`decision_resolved` by the user, their
//     words when they replied, the option's words when they tapped);
//   - the partner's lines about it (`ack` / `ai_msg` with replyTo or decisionId), never the relay
//     of the card being drawn.
// The trail is a capped sample: the origin plus the newest four steps, the middle counted, never
// silently dropped. The thread (the conversation seqs of the subject) is what the lens filters by.
import type { Backstory, BackstoryStep, Bodies, LogEvent } from "@ducter/protocol";

import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { subjectLine } from "@ducter/protocol";
import { words, type LangTag } from "@ducter/protocol/src/lang.ts";
import { channelOf } from "@ducter/protocol/src/partners.ts";
import { startWords } from "./cause.ts";
import { langOfText } from "./lang.ts";

/** At most this many steps are kept beside the origin (the whole line is about 5 entries). */
const STEP_CAP = 4;
/** How far back the channel is read for answers and the partner's lines (a real home's day). */
const CHANNEL_READ = 4000;

const ANSWER = {
  zh: { hold: "先不用", go: (label: string) => `好，${label}` },
  en: { hold: "Not now", go: (label: string) => label },
};

/** The words of an answer the person gave by a tap (a reply keeps their own words). */
function tappedWords(d: Bodies["decision"], r: Bodies["decision_resolved"], lang: LangTag): string {
  const w = words(ANSWER, lang);
  if (r.option === "hold") return d.holdLabel?.trim() || w.hold;
  if (r.option === "go") return w.go(d.goLabel?.trim() || d.question.slice(0, 20));
  return "";
}

/** First line, one space, cut for a step (the client draws it at its own measure too). */
function oneLine(s: string, max = 220): string {
  const first = String(s ?? "")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => !!l) ?? "";
  return first.length > max ? first.slice(0, max - 1) + "…" : first;
}

/**
 * The subject's trail, computed from the Log for one task's card. Undefined when the work began
 * with a line of Ducter's own (no person's words to quote): the card stands alone as it always did.
 * `exceptReport` is the report event that is asking this very question: its words are the card's
 * own moment, never history.
 */
export function computeBackstory(log: LogStore, taskId: string, decisionId?: string, exceptReport?: number): Backstory | undefined {
  if (!taskId) return undefined;
  const open = log.read({ stream: `task:${taskId}`, fromSeq: 0, limit: 1, kinds: ["task_open"] })[0];
  if (!open) return undefined;
  // The conversation of the partner this task belongs to: another partner's words are no history of it.
  const channel = channelOf(open.persona);

  // The subject's key, from the latest card for the task.
  let key = `task:${taskId}`;
  const cards = log.read({ stream: channel, limit: CHANNEL_READ, kinds: ["subject_card"] });
  for (let i = cards.length - 1; i >= 0; i--) {
    const c = (cards[i]!.body as Bodies["subject_card"]).card;
    if (c?.taskId === taskId) {
      key = c.key || key;
      break;
    }
  }
  // D1266: the words that started it, by its own record. None recorded: nobody is quoted.
  const origin = startWords(log, taskId);
  if (!origin) return undefined;
  const originSeq = origin.seq;

  // This task's own questions, and how the person answered them (before this card).
  const decisions = log.read({ stream: channel, limit: CHANNEL_READ, kinds: ["decision"] });
  const mine = new Map<string, { d: Bodies["decision"]; seq: number }>();
  for (const e of decisions) {
    const d = e.body as Bodies["decision"];
    if (d?.taskId === taskId && d.decisionId !== decisionId) mine.set(d.decisionId, { d, seq: e.seq });
  }
  const resolved = new Map<string, { r: Bodies["decision_resolved"]; seq: number }>();
  for (const e of log.read({ stream: channel, limit: CHANNEL_READ, kinds: ["decision_resolved"] })) {
    const r = e.body as Bodies["decision_resolved"];
    if (r?.decisionId && mine.has(r.decisionId)) resolved.set(r.decisionId, { r, seq: e.seq });
  }

  const steps: BackstoryStep[] = [];
  const seen = new Set<string>();

  // The task's reports since it opened: the gist it already has, else its own first line.
  const reports = log.read({ stream: `task:${taskId}`, fromSeq: open.seq, limit: 500, kinds: ["report"] });
  const gists = new Map<number, string>();
  for (const e of log.read({ stream: `task:${taskId}`, fromSeq: open.seq, limit: 500, kinds: ["task_gist"] })) {
    const g = e.body as Bodies["task_gist"];
    if (g?.reportSeq) gists.set(g.reportSeq, String(g.text ?? "").trim());
  }
  for (const e of reports) {
    if (exceptReport && e.seq === exceptReport) continue; // the card's own question is not its history
    const r = e.body as Bodies["report"];
    const text = oneLine(gists.get(e.seq) || r?.summary || "");
    if (!text) continue;
    steps.push({ kind: "report", at: e.ts, text, seq: 0 });
  }

  // The person's own earlier answers on this subject, and the partner's lines about them.
  const answerSeqs = new Set<number>();
  for (const { r, seq } of resolved.values()) {
    if (r.by !== "user") continue; // a default, Ducter's word for them, or what happened is not their answer
    const own = r.msgSeq ? log.read({ stream: channel, fromSeq: r.msgSeq, limit: 1, kinds: ["user_msg"] })[0] : undefined;
    const verbatim = own && own.seq === r.msgSeq ? String((own.body as Bodies["user_msg"]).text ?? "").trim() : "";
    const text = oneLine(verbatim || r.text?.trim() || tappedWords(mine.get(r.decisionId)!.d, r, langOfText(r.text, mine.get(r.decisionId)!.d.question)) || "");
    if (!text) continue;
    const at = verbatim ? own!.ts : seqAt(log, channel, seq) ?? new Date().toISOString();
    steps.push({ kind: "answer", at, text, seq: verbatim ? own!.seq : 0, decisionId: r.decisionId });
    if (r.msgSeq) answerSeqs.add(r.msgSeq);
  }

  // The partner's lines: the ack of the ask that started the work, and messages about this
  // subject's questions (the relay of the card being asked is its own line, not history).
  const mineDecisions = new Set([...mine.keys(), ...(decisionId ? [decisionId] : [])]);
  const mineSeqs = new Set([...mine.values()].map((x) => x.seq));
  if (decisionId) for (const e of decisions) if ((e.body as Bodies["decision"])?.decisionId === decisionId) mineSeqs.add(e.seq);
  for (const e of log.read({ stream: channel, limit: CHANNEL_READ, kinds: ["ai_msg", "ack"] })) {
    if (e.seq <= (originSeq || open.seq)) continue;
    let text = "";
    if (e.kind === "ack") {
      const a = e.body as Bodies["ack"];
      if (!originSeq || a?.replyTo !== originSeq) continue;
      text = a.text;
    } else {
      const m = e.body as Bodies["ai_msg"];
      if (m?.decisionId && m.decisionId === decisionId) continue; // the relay for this very card
      // The relay of one of the task's earlier questions is the task's ask: its own question's
      // words, named by the task on the client (never the relay's 「它想问你」).
      const asked = m?.decisionId ? mine.get(m.decisionId) : undefined;
      if (asked) {
        const q = oneLine(asked.d.question);
        if (q) steps.push({ kind: "ask", at: e.ts, text: q, seq: e.seq, decisionId: m.decisionId });
        continue;
      }
      const aboutDecision = !!m?.decisionId && mineDecisions.has(m.decisionId);
      const aboutReply = !!m?.replyTo && ((!!originSeq && m.replyTo === originSeq) || answerSeqs.has(m.replyTo) || mineSeqs.has(m.replyTo));
      if (!aboutDecision && !aboutReply) continue;
      text = m.text;
    }
    const line = oneLine(text);
    if (line) steps.push({ kind: "partner", at: e.ts, text: line, seq: e.seq });
  }

  // Oldest first, one entry per fact; a repeated line said twice is one entry.
  steps.sort((a, b) => (a.at === b.at ? a.seq - b.seq : a.at < b.at ? -1 : 1));
  const kept: BackstoryStep[] = [];
  for (const s of steps) {
    const k = `${s.kind}:${s.seq}:${s.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (kept.length && kept.at(-1)!.text === s.text && kept.at(-1)!.kind === s.kind) continue;
    kept.push(s);
  }

  const total = kept.length;
  // The whole trail rides with the card (the client shows the newest four beside the origin and
  // counts the middle); `omitted` is what the client folds until the person opens it in place.
  const omitted = Math.max(0, total - STEP_CAP);

  const thread = new Set<number>([originSeq]);
  for (const s of kept) if (s.seq) thread.add(s.seq);
  for (const x of mine.values()) thread.add(x.seq);
  if (decisionId) for (const e of decisions) if ((e.body as Bodies["decision"])?.decisionId === decisionId) thread.add(e.seq);

  return {
    key,
    origin: { seq: originSeq, at: origin.at, text: subjectLine(origin.text, 400), ...(originSeq ? {} : { own: true as const }) },
    steps: kept,
    total,
    omitted,
    thread: [...thread].filter((n) => n > 0).sort((a, b) => a - b),
  };
}

/** One channel event's time, for an answer that has no bubble of its own. */
function seqAt(log: LogStore, channel: string, seq: number): string | undefined {
  return log.read({ stream: channel, fromSeq: seq, limit: 1 })[0]?.ts;
}
