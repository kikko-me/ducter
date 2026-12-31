// D969 (research/299): the decision port. One typed question at a chat-app door,
// one pick back with a confidence when the backend has one. It never throws to the caller and it
// always falls back to what the door did before it existed: on a timeout, an error, words the backend
// refuses to read, a pick below
// the confidence the question asks, an answer that isn't one of the options, or a day's budget spent.
//
// What it may decide is meaning only (is this work, for which Auto; D1018: do the owner's words say yes to
// a card's step; D1022: which partner the person's own words in a new DM conversation are for, among
// their partners and the Autos those keep). Who sent it, who was addressed, which thread a task owns, which channel feeds which Auto
// and whose yes it was stay rules in the hub and the binding; no question here ever names a sender, is
// itself a yes, or picks a channel's owner.
//
// Backends: the person's own agent on its cheapest model (the default: nothing goes anywhere
// new), TypeSafe AI's Jev, and Google's Gemini Decision (both opt-in with the person's own key,
// sending the judged words to that vendor). Every read is logged as `decide_read` (which door,
// backend, pick, confidence, time, fell back or not), never with the words.
import type { Bodies } from "@ducter/protocol";
import { GeminiDecisionError, type GeminiDecisionClient } from "./gemini-decision.ts";
import type { JevClient } from "./jev.ts";

export type DecideDoor = "door" | "mention" | "answer" | "route" | "work" | "folder" | "reply" | "place";
export interface DecideOption {
  id: string;
  /** What picking it means, positively worded (a typed backend's criterion for it). */
  says: string;
}
export interface DecideQuestion {
  door: DecideDoor;
  /** The wording's id and version (e.g. "mention.v1"): a change of words splits the measurements. */
  id: string;
  /** For a typed backend: one positively worded question about the state. */
  question: string;
  /** For the cheapest model: its instructions, which ask for {"pick": "<an option id>", "why": "..."}
   *  unless `pickOf` reads the model's own answer (a wording measured before the port). */
  system: string;
  /** For the cheapest model: the pick in its JSON answer, when the instructions ask for another shape. */
  pickOf?: (answer: Record<string, unknown>) => string | undefined;
  /** The material read: fenced words, who the chat app says sent them, the candidates. */
  state: string;
  options: DecideOption[];
  /** What the door did before the port: an error, a timeout, a low pick or a spent budget returns it. */
  fallback: string;
  /** The least probability a pick other than the fallback needs (a backend that gives one). Default 0.7. */
  minP?: number;
  /** Someone waits on this one: give up sooner than the backend's own time. */
  timeoutMs?: number;
  /** The chat app it came through, for the log. */
  chat?: string;
}
export interface DecideRead {
  pick: string;
  /** The backend's own answer, before any fall-back. */
  said?: string;
  p?: number;
  backend: "model" | "jev" | "gemini" | "none";
  model?: string;
  ms: number;
  fell?: Bodies["decide_read"]["fell"];
}
export type Decide = (q: DecideQuestion) => Promise<DecideRead>;

/** What a backend answers: an option id (or anything else, then "other"), and its probability when it has one. */
export interface DecideBackend {
  id: "model" | "jev" | "gemini";
  read(q: DecideQuestion, signal: AbortSignal): Promise<{ pick: string; p?: number; model?: string }>;
}

/** A backend's answer that couldn't be read as a pick at all. */
export class Unreadable extends Error {}

/** The backend refused to read the words at all (its input policy), apart from a failure of ours or theirs. */
export class Blocked extends Error {}

export const DECIDE_TIMEOUT_MS = 30_000;
export const DECIDE_MIN_P = 0.7;
/** Reads a day per door, past which the fallback applies without a call (research/299 §4). */
export const DECIDE_BUDGET: Record<DecideDoor, number> = { door: 200, mention: 50, answer: 100, route: 50, work: 400, folder: 200, reply: 200, place: 400 };
const DAY = 86_400_000;

export function createDecide(o: { backend: () => DecideBackend | undefined; now: () => number; log?: (b: Bodies["decide_read"]) => void; timeoutMs?: number | ((b: DecideBackend["id"]) => number); budget?: Partial<Record<DecideDoor, number>> }): Decide {
  const used = new Map<string, number>();
  const write = (q: DecideQuestion, r: DecideRead) => {
    try {
      o.log?.({ door: q.door, backend: r.backend, ...(r.model ? { model: r.model } : {}), question: q.id, options: q.options.map((x) => x.id), pick: r.pick, ...(r.said !== undefined ? { said: r.said } : {}), ...(r.p !== undefined ? { p: Math.round(r.p * 1000) / 1000 } : {}), ms: r.ms, ...(r.fell ? { fell: r.fell } : {}), ...(q.chat ? { chat: q.chat } : {}) });
    } catch {
      // Logging never fails a read.
    }
    return r;
  };
  return async (q) => {
    const t0 = o.now();
    const fall = (fell: DecideRead["fell"], backend: DecideRead["backend"], extra: Partial<DecideRead> = {}) => write(q, { pick: q.fallback, backend, ms: Math.max(0, o.now() - t0), fell, ...extra });
    const b = o.backend();
    if (!b) return fall("off", "none");
    const key = `${q.door}:${Math.floor(t0 / DAY)}`;
    const n = used.get(key) ?? 0;
    if (n >= (o.budget?.[q.door] ?? DECIDE_BUDGET[q.door])) return fall("budget", b.id);
    used.set(key, n + 1);
    if (used.size > 8) for (const k of [...used.keys()].slice(0, used.size - 8)) used.delete(k);
    const stop = new AbortController();
    const most = typeof o.timeoutMs === "function" ? o.timeoutMs(b.id) : (o.timeoutMs ?? DECIDE_TIMEOUT_MS);
    const ms = Math.min(most, q.timeoutMs ?? most);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const r = await Promise.race([
        b.read(q, stop.signal),
        new Promise<"timeout">((res) => {
          timer = setTimeout(() => res("timeout"), ms);
        }),
      ]);
      if (r === "timeout") {
        stop.abort();
        return fall("timeout", b.id);
      }
      const got = { said: r.pick, ...(r.p !== undefined ? { p: r.p } : {}), ...(r.model ? { model: r.model } : {}) };
      if (!q.options.some((x) => x.id === r.pick)) return fall("other", b.id, got);
      if (r.pick !== q.fallback && r.p !== undefined && r.p < (q.minP ?? DECIDE_MIN_P)) return fall("low", b.id, got);
      return write(q, { pick: r.pick, backend: b.id, ms: Math.max(0, o.now() - t0), ...got });
    } catch (e) {
      return fall(e instanceof Blocked ? "blocked" : "error", b.id);
    } finally {
      clearTimeout(timer);
    }
  };
}

// ---------- the cheapest model (the default backend) ----------

/** The last JSON object in a model's text (fenced or not); undefined when there is none. */
export function lastJson(text: string): Record<string, unknown> | undefined {
  const body = text.replace(/```(?:json)?/g, "");
  for (let s = body.indexOf("{"); s >= 0; s = body.indexOf("{", s + 1))
    for (let e = body.lastIndexOf("}"); e > s; e = body.lastIndexOf("}", e - 1)) {
      try {
        return JSON.parse(body.slice(s, e + 1)) as Record<string, unknown>;
      } catch {
        /* a shorter span next */
      }
    }
  return undefined;
}

type Ask = (prompt: string) => Promise<{ text: string }>;

/**
 * The person's own agent on its cheapest model: the question's system words, the state as the
 * prompt, two tries at one JSON object with a `pick`. It gives no probability (a model's own stated
 * confidence isn't calibrated, research/299 §2): its "unsure" is an option the question offers.
 * `askFor` makes a tool-less ask with those instructions (core: createHarnessAsk, cheap).
 */
export function modelBackend(askFor: (door: DecideDoor, system: string) => Ask, model?: () => string | undefined): DecideBackend {
  const asks = new Map<string, Ask>();
  return {
    id: "model",
    async read(q) {
      const k = `${q.door}\n${q.system}`;
      let ask = asks.get(k);
      if (!ask) asks.set(k, (ask = askFor(q.door, q.system)));
      for (let t = 0; t < 2; t++) {
        const j = lastJson((await ask(t ? `${q.state}\n\nYour previous answer could not be read as JSON. Answer with exactly one JSON object.` : q.state)).text);
        const pick = j ? (q.pickOf ? q.pickOf(j) : typeof j.pick === "string" ? j.pick.trim() : undefined) : undefined;
        if (pick !== undefined) return { pick, ...(model?.() ? { model: model!()! } : {}) };
      }
      throw new Unreadable("no pick in two tries");
    },
  };
}

// ---------- Jev (opt-in) ----------

/** The question as one Jev `choice`: the instruction positively worded, each option its own criterion. */
export function jevQuestion(q: DecideQuestion): { type: "choice"; instructions: string; criteria: Record<string, string> } {
  return { type: "choice", instructions: q.question, criteria: Object.fromEntries(q.options.map((x) => [x.id, x.says])) };
}

export function jevBackend(client: JevClient): DecideBackend {
  return {
    id: "jev",
    async read(q, signal) {
      const r = await client.ask({ state: q.state, questions: { pick: jevQuestion(q) } }, signal);
      const a = r.answers.pick;
      if (!a || a.type !== "choice" || typeof a.choice !== "string") throw new Unreadable("no choice in Jev's answer");
      const p = typeof a.probabilities?.[a.choice] === "number" ? a.probabilities[a.choice] : a.confidence;
      return { pick: a.choice, ...(typeof p === "number" ? { p } : {}), ...(r.model ? { model: r.model } : {}) };
    },
  };
}

// ---------- Gemini (opt-in; issue #906, D1158) ----------

const SAFE_GEMINI_OPTION = /^[A-Za-z0-9_-]{1,64}$/;
const isSafeGeminiOption = (id: string) => SAFE_GEMINI_OPTION.test(id) && id !== "__proto__" && !Object.prototype.hasOwnProperty.call(Object.prototype, id);

/**
 * The question as one Gemini Decision `choice`, with a deterministic bijective key map. Google takes
 * wider option ids than these (docs/decisions: up to 128 characters), but the narrow set can't trip its
 * rules on whitespace and length, and ids containing colons or other characters (e.g. `auto:<id>` in route-read.ts) round-trip cleanly.
 */
export function geminiDecisionQuestion(q: DecideQuestion): { question: { type: "choice"; instructions: string; criteria: Record<string, string> }; reverse: Map<string, string> } {
  const unique: DecideOption[] = [];
  const seenIds = new Set<string>();
  for (const opt of q.options) {
    if (seenIds.has(opt.id)) continue;
    seenIds.add(opt.id);
    unique.push(opt);
  }
  if (unique.length < 2) throw new Unreadable("Gemini Decision choice needs at least 2 options");
  const used = new Set<string>();
  for (const opt of unique) {
    if (isSafeGeminiOption(opt.id)) used.add(opt.id);
  }
  const criteria: Record<string, string> = {};
  const reverse = new Map<string, string>();
  let nextIdx = 0;
  for (const opt of unique) {
    let key: string;
    if (isSafeGeminiOption(opt.id)) {
      key = opt.id;
    } else {
      do {
        key = `opt_${nextIdx++}`;
      } while (used.has(key));
      used.add(key);
    }
    criteria[key] = opt.says;
    reverse.set(key, opt.id);
  }
  return { question: { type: "choice", instructions: q.question, criteria }, reverse };
}

export function geminiDecisionBackend(client: GeminiDecisionClient): DecideBackend {
  return {
    id: "gemini",
    async read(q, signal) {
      const { question, reverse } = geminiDecisionQuestion(q);
      const r = await client.ask({ input: q.state, questions: { pick: question } }, signal).catch((e: unknown) => {
        throw e instanceof GeminiDecisionError && e.why === "blocked" ? new Blocked("Gemini refused the input") : e;
      });
      const a = r.answers.pick;
      if (!a) throw new Unreadable("no choice in Gemini Decision's answer");
      const pick = reverse.get(a.choice);
      if (pick === undefined) throw new Unreadable("unknown choice key in Gemini Decision's answer");
      const p = typeof a.probabilities?.[a.choice] === "number" ? a.probabilities[a.choice] : a.confidence;
      return { pick, ...(typeof p === "number" ? { p } : {}), ...(r.model ? { model: r.model } : {}) };
    },
  };
}
