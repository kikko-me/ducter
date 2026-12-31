// D869 (research/292): 从 ChatGPT 带进来 / Bring in from ChatGPT. A person leaving a
// consumer AI brings their partner's side of it along: what it noted about them, the instructions
// they gave it, and the tasks it ran on a schedule. This file reads the export they downloaded (the
// zip, or the folder it unpacks to), on this computer, and turns it into one proposal; nothing here
// writes anywhere. `applyMoveIn` is the Go: memories and instructions to the person's own Mem, each
// scheduled task as a routine draft that runs only after its own Go.
//
// What the export holds is in research/292. In short: ChatGPT's export has no file of saved
// memories or scheduled tasks (OpenAI documents that tasks are not included; memories are absent),
// and its custom instructions ride inside each conversation (the hidden `user_editable_context`
// node, with `metadata.user_context_message_data`; seen in a published real export). So the
// instructions are the newest such node; a memory is a note the model wrote with its memory tool
// (`recipient: "bio"`) and a task one it made with its tasks tool (`recipient:
// "automations.create"`, an iCalendar schedule), where a conversation still holds that call
// (INFERRED, research/292 §1.5): what was noted then, which the person may have changed since, so
// the proposal says so and the partner asks for the rest. Every string kept passes the one secret
// detector first (D327).
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import type { RoutineTrigger } from "@ducter/protocol";
import { redactKept } from "@ducter/protocol/src/redact.ts";
import { unzip } from "../doc-check.ts";

type TimeTrigger = Extract<RoutineTrigger, { kind: "time" }>;

/** The longest memory, instruction or task prompt kept, in characters. */
export const MOVE_IN_TEXT_MAX = 2000;
/** The most of each kind a proposal carries (an export of years can hold thousands of notes). */
export const MOVE_IN_MEMORIES_MAX = 300;
export const MOVE_IN_TASKS_MAX = 50;
/** How many examples of each kind the proposal shows. */
export const MOVE_IN_EXAMPLES = 3;
/** The largest export read whole (a zip, or one conversations file), in bytes. */
export const MOVE_IN_BYTES_MAX = 1024 * 1024 * 1024;

export interface MoveInMemory {
  text: string;
  /** Its own title in Mem, when the export gives one (a Claude.ai memory's section heading). */
  title?: string;
  /** When it was noted (ISO), from the message's own time. */
  at?: string;
  /** The conversation it was noted in. */
  conversation?: string;
}
export interface MoveInInstructions {
  /** 关于你 / About you: what they told it to know about them. */
  aboutYou?: string;
  /** 怎么回答 / How it should respond. */
  howToRespond?: string;
  /** The newest conversation that carried them (ISO). */
  at?: string;
}
export interface MoveInTask {
  title: string;
  prompt: string;
  /** The schedule as the export wrote it (iCalendar). */
  schedule?: string;
  /** The schedule as a routine's trigger, when Ducter can say it the same way. */
  trigger?: TimeTrigger;
  at?: string;
}
/** D959: one Claude.ai project, what it was told and what it remembered there. */
export interface MoveInProject {
  name: string;
  description?: string;
  /** The project's instructions (`prompt_template`). */
  instructions?: string;
  /** What Claude remembered inside the project (`memories.json` › `project_memories`). */
  memory?: string;
  /** Its knowledge files' names: counted and named, never brought (their words stay on this computer). */
  docs: string[];
  at?: string;
}
export interface MoveInConversations {
  count: number;
  messages: number;
  first?: string;
  last?: string;
}
export type MoveInRead =
  | {
      ok: true;
      from: "chatgpt" | "claude";
      conversations: MoveInConversations;
      memories: MoveInMemory[];
      instructions?: MoveInInstructions;
      tasks: MoveInTask[];
      /** Claude.ai's projects (D959); ChatGPT's export has none. */
      projects?: MoveInProject[];
      /** Kept out: pictures and files (never read), and lines that held a secret. */
      skipped: { attachments: number; secrets: number; overLimit: number };
      /** The export's own files that were read (names only). */
      files: string[];
    }
  | { ok: false; why: "not_found" | "not_an_export" | "unreadable" | "too_large"; detail?: string };

const iso = (sec: unknown): string | undefined => (typeof sec === "number" && Number.isFinite(sec) && sec > 0 ? new Date(sec * 1000).toISOString() : undefined);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const clean = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
export const norm = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");

/** One message's words: its text parts (a picture or file part is counted, never read). */
function partsText(content: any): { text: string; attachments: number } {
  if (!content || typeof content !== "object") return { text: "", attachments: 0 };
  if (typeof content.text === "string") return { text: content.text, attachments: 0 };
  let attachments = 0;
  const texts: string[] = [];
  for (const p of Array.isArray(content.parts) ? content.parts : []) {
    if (typeof p === "string") texts.push(p);
    else if (p && typeof p === "object") {
      if (typeof p.text === "string") texts.push(p.text);
      else attachments++;
    }
  }
  return { text: texts.join("\n"), attachments };
}

/** The messages of one conversation, oldest first, from its tree: the branch it ended on, else every node by time. */
function messagesOf(conv: any): any[] {
  const mapping = conv && typeof conv.mapping === "object" && conv.mapping ? conv.mapping : {};
  const out: any[] = [];
  const seen = new Set<string>();
  let id: string | undefined = typeof conv.current_node === "string" ? conv.current_node : undefined;
  while (id && mapping[id] && !seen.has(id)) {
    seen.add(id);
    if (mapping[id].message) out.push(mapping[id].message);
    id = typeof mapping[id].parent === "string" ? mapping[id].parent : undefined;
  }
  if (out.length) return out.reverse();
  return Object.values(mapping)
    .map((n: any) => n?.message)
    .filter(Boolean)
    .sort((a: any, b: any) => (a.create_time ?? 0) - (b.create_time ?? 0));
}

/** A string that held a secret is kept out whole, never stored with a hole in it. */
export function safe(s: string): string | undefined {
  return redactKept(s) === s ? s : undefined;
}

/**
 * The custom instructions a conversation carries, in either shape the export has used
 * (research/292 §1.4): `content_type: "user_editable_context"` with `user_profile` and
 * `user_instructions`, or the older system message's `metadata.user_context_message_data`.
 */
function instructionsOf(m: any): { aboutYou?: string; howToRespond?: string } | undefined {
  const c = m?.content ?? {};
  // The plain words first (a real export carries both on one node; research/292 §1.4).
  const d = m?.metadata?.user_context_message_data;
  if (d && typeof d === "object") {
    const about = clean(str(d.about_user_message));
    const how = clean(str(d.about_model_message));
    if (about || how) return { ...(about ? { aboutYou: about } : {}), ...(how ? { howToRespond: how } : {}) };
  }
  if (c.content_type === "user_editable_context") {
    const about = clean(str(c.user_profile));
    const how = clean(str(c.user_instructions));
    return about || how ? { ...(about ? { aboutYou: about } : {}), ...(how ? { howToRespond: how } : {}) } : undefined;
  }
  return undefined;
}

/**
 * The export's own wrapping around the instructions ("The user provided the following information
 * about themselves…", then the person's words in a ``` fence) is not theirs: the fenced words when
 * there is a fence, else what follows a known label, else the text as it is (research/292 §1.4).
 */
export function stripPreamble(s: string): string {
  const fence = s.match(/```\s*([\s\S]*?)\s*```/);
  if (fence) return clean(fence[1]!);
  const label = s.match(/(?:User profile|User's Instructions|how they would like you to respond)\s*:\s*([\s\S]*)$/i);
  if (label) return clean(label[1]!);
  return clean(s.replace(/^The user provided the (following |additional )?(info|information)[^:\n]*:\s*/i, ""));
}

const DAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/**
 * A task's iCalendar schedule as a routine's time trigger, or undefined when Ducter can't say the
 * same rhythm (an interval of more than one, an end date, a count): then the partner asks in
 * words instead of guessing. `tz` is the person's own zone when the schedule names none.
 */
export function scheduleToTrigger(schedule: string, tz: string): TimeTrigger | undefined {
  const lines = schedule.replace(/\r/g, "").split(/\n|\\n/).map((l) => l.trim());
  const rrule = lines.find((l) => /^RRULE:/i.test(l))?.slice(6);
  const dt = lines.find((l) => /^DTSTART/i.test(l));
  const zone = dt?.match(/TZID=([^:;]+)/i)?.[1] ?? tz;
  const stamp = dt?.match(/:(\d{8})(?:T(\d{2})(\d{2}))?/);
  const r: Record<string, string> = {};
  for (const kv of (rrule ?? "").split(";")) {
    const [k, v] = kv.split("=");
    if (k && v) r[k.toUpperCase()] = v.toUpperCase();
  }
  const hour = r.BYHOUR ?? stamp?.[2];
  const minute = r.BYMINUTE ?? stamp?.[3] ?? "0";
  if (hour === undefined || /,/.test(hour) || /,/.test(minute)) return undefined;
  const time = `${String(Number(hour)).padStart(2, "0")}:${String(Number(minute)).padStart(2, "0")}`;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return undefined;
  const base = { kind: "time" as const, time, zone: "personal" as const, tz: zone };
  if (!rrule) {
    if (!stamp) return undefined;
    const d = stamp[1]!;
    return { ...base, every: "once", date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` };
  }
  if ((r.INTERVAL && r.INTERVAL !== "1") || r.COUNT || r.UNTIL) return undefined;
  const days = r.BYDAY ? r.BYDAY.split(",").map((d) => DAYS[d.replace(/^[+-]?\d+/, "")]) : undefined;
  if (days?.some((d) => d === undefined)) return undefined;
  switch (r.FREQ) {
    case "DAILY":
      return days ? { ...base, every: "week", days: days as number[] } : { ...base, every: "day" };
    case "WEEKLY": {
      const ds = (days ?? (stamp ? [new Date(`${stamp[1]!.slice(0, 4)}-${stamp[1]!.slice(4, 6)}-${stamp[1]!.slice(6, 8)}T12:00:00Z`).getUTCDay()] : undefined)) as number[] | undefined;
      if (!ds?.length) return undefined;
      const sorted = [...new Set(ds)].sort();
      if (sorted.join(",") === "1,2,3,4,5") return { ...base, every: "weekday" };
      if (sorted.length === 7) return { ...base, every: "day" };
      return { ...base, every: "week", days: sorted };
    }
    case "MONTHLY": {
      const dom = r.BYMONTHDAY ? Number(r.BYMONTHDAY) : stamp ? Number(stamp[1]!.slice(6, 8)) : NaN;
      if (r.BYDAY || !(dom === -1 || (dom >= 1 && dom <= 31))) return undefined;
      return { ...base, every: "month", dayOfMonth: dom };
    }
    default:
      return undefined;
  }
}

/** A task tool call's arguments: JSON in the message's text (research/292 §1.5). */
function taskOf(m: any, text: string, tz: string): MoveInTask | undefined {
  let a: any;
  try {
    a = JSON.parse(text);
  } catch {
    return undefined;
  }
  const title = clean(str(a?.title));
  const prompt = clean(str(a?.prompt));
  if (!title && !prompt) return undefined;
  const schedule = str(a?.schedule) || undefined;
  const trigger = schedule ? scheduleToTrigger(schedule, tz) : undefined;
  return {
    title: (title || prompt).slice(0, 120),
    prompt: (prompt || title).slice(0, MOVE_IN_TEXT_MAX),
    ...(schedule ? { schedule } : {}),
    ...(trigger ? { trigger } : {}),
    ...(iso(m.create_time) ? { at: iso(m.create_time)! } : {}),
  };
}

/** Reads the parsed conversations list(s) of a ChatGPT export. */
export function readChatGptConversations(lists: unknown[][], o: { tz: string; files?: string[] }): Extract<MoveInRead, { ok: true }> {
  const conversations: MoveInConversations = { count: 0, messages: 0 };
  const memories = new Map<string, MoveInMemory>();
  const tasks = new Map<string, MoveInTask>();
  const skipped = { attachments: 0, secrets: 0, overLimit: 0 };
  let instructions: MoveInInstructions | undefined;
  for (const list of lists)
    for (const conv of list as any[]) {
      if (!conv || typeof conv !== "object") continue;
      conversations.count++;
      const created = iso(conv.create_time);
      const updated = iso(conv.update_time) ?? created;
      if (created && (!conversations.first || created < conversations.first)) conversations.first = created;
      if (updated && (!conversations.last || updated > conversations.last)) conversations.last = updated;
      const title = clean(str(conv.title)) || undefined;
      for (const m of messagesOf(conv)) {
        const role = m?.author?.role;
        const at = iso(m.create_time) ?? updated;
        const found = instructionsOf(m);
        if (found && (!instructions || (at ?? "") >= (instructions.at ?? ""))) {
          const about = found.aboutYou ? stripPreamble(found.aboutYou) : "";
          const how = found.howToRespond ? stripPreamble(found.howToRespond) : "";
          const a = about && safe(about);
          const h = how && safe(how);
          if ((about && !a) || (how && !h)) skipped.secrets++;
          if (a || h) instructions = { ...(a ? { aboutYou: a.slice(0, MOVE_IN_TEXT_MAX) } : {}), ...(h ? { howToRespond: h.slice(0, MOVE_IN_TEXT_MAX) } : {}), ...(at ? { at } : {}) };
          continue;
        }
        const { text, attachments } = partsText(m.content);
        if (role === "user" || role === "assistant") {
          if (m.recipient === "all" || m.recipient === undefined || role === "user") conversations.messages++;
          if (role === "user") skipped.attachments += attachments;
        }
        if (role !== "assistant") continue;
        const recipient = str(m.recipient);
        // The model writing to its memory: the note it kept, in its own words.
        if (recipient === "bio") {
          const t = clean(text);
          if (!t) continue;
          const s = safe(t);
          if (!s) {
            skipped.secrets++;
            continue;
          }
          const key = norm(s);
          const had = memories.get(key);
          if (!had || (at ?? "") > (had.at ?? "")) memories.set(key, { text: s.slice(0, MOVE_IN_TEXT_MAX), ...(at ? { at } : {}), ...(title ? { conversation: title } : {}) });
          continue;
        }
        // The model making a scheduled task.
        if (recipient === "automations.create") {
          const t = taskOf(m, text, o.tz);
          if (!t) continue;
          if (!safe(`${t.title}\n${t.prompt}`)) {
            skipped.secrets++;
            continue;
          }
          const key = norm(`${t.title}|${t.schedule ?? ""}`);
          const had = tasks.get(key);
          if (!had || (t.at ?? "") > (had.at ?? "")) tasks.set(key, t);
        }
      }
    }
  const byTime = <T extends { at?: string }>(xs: T[]) => xs.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  const mem = byTime([...memories.values()]);
  const tk = byTime([...tasks.values()]);
  skipped.overLimit = Math.max(0, mem.length - MOVE_IN_MEMORIES_MAX) + Math.max(0, tk.length - MOVE_IN_TASKS_MAX);
  return {
    ok: true,
    from: "chatgpt",
    conversations,
    memories: mem.slice(0, MOVE_IN_MEMORIES_MAX),
    ...(instructions ? { instructions } : {}),
    tasks: tk.slice(0, MOVE_IN_TASKS_MAX),
    skipped,
    files: o.files ?? [],
  };
}

/** `conversations.json`, or the numbered parts a large export is split into (`conversations-000.json`, …). */
export const CONVERSATIONS_RE = /(^|\/)conversations(-\d+)?\.json$/;

/**
 * Reads a ChatGPT export the person gave: its zip, the folder it unpacks to, or its conversations
 * file on its own. Only the
 * conversations files are opened; pictures, audio and other files in it are never read.
 */
export function readChatGptExport(path: string, o: { tz: string; /** The file's own name when it is stored under another (a sent file). */ name?: string }): MoveInRead {
  if (!existsSync(path)) return { ok: false, why: "not_found" };
  const files: { name: string; text: () => string }[] = [];
  try {
    const st = statSync(path);
    if (st.isDirectory()) {
      const walk = (dir: string, rel: string, depth: number) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory() && depth < 2) walk(join(dir, e.name), r, depth + 1);
          else if (e.isFile() && CONVERSATIONS_RE.test(r)) files.push({ name: r, text: () => readFileSync(join(dir, e.name), "utf8") });
        }
      };
      walk(path, "", 0);
    } else {
      if (st.size > MOVE_IN_BYTES_MAX) return { ok: false, why: "too_large" };
      const bytes = new Uint8Array(readFileSync(path));
      // A conversations file sent on its own (a large export's zip unpacked, that one file sent).
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        const name = o.name ?? basename(path);
        if (CONVERSATIONS_RE.test(name)) files.push({ name, text: () => new TextDecoder().decode(bytes) });
      } else {
        // Only the conversations entries are inflated: pictures and other files are never read.
        const entries = unzip(bytes, (n) => CONVERSATIONS_RE.test(n));
        for (const [name, b] of entries) files.push({ name, text: () => new TextDecoder().decode(b) });
      }
    }
  } catch (e) {
    return { ok: false, why: "unreadable", detail: (e as Error).message };
  }
  if (!files.length) return { ok: false, why: "not_an_export" };
  files.sort((a, b) => a.name.localeCompare(b.name));
  const lists: unknown[][] = [];
  for (const f of files) {
    try {
      const v = JSON.parse(f.text());
      if (!Array.isArray(v)) return { ok: false, why: "not_an_export", detail: basename(f.name) };
      lists.push(v);
    } catch (e) {
      return { ok: false, why: "unreadable", detail: `${basename(f.name)}: ${(e as Error).message}` };
    }
  }
  return readChatGptConversations(lists, { tz: o.tz, files: files.map((f) => f.name) });
}

// ---------- The proposal ----------

export interface MoveInProposal {
  /** The card's head line. */
  head: string;
  /** One section per kind that has something, in this order: memories, instructions, projects, tasks, conversations. */
  sections: { kind: "memories" | "instructions" | "projects" | "tasks" | "conversations"; line: string; examples: string[] }[];
  /** Said once under the sections: where it goes and what never leaves. */
  note: string;
  go: string;
  hold: string;
  /** Nothing worth bringing: one line instead of a card. */
  empty?: string;
}

const W = {
  en: {
    head: "From ChatGPT",
    memories: (n: number) => `${n === 1 ? "1 thing" : `${n} things`} it noted about you: they go to your memory, as noted then.`,
    instructions: "What you told it about you and how to answer: kept as how you like things done.",
    aboutYou: "About you",
    howToRespond: "How to answer",
    colon: ": ",
    month: (y: number, m: number) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`,
    tasks: (n: number, k: number) => `${n === 1 ? "1 scheduled task" : `${n} scheduled tasks`}: each comes in as a draft and starts only after its own Go${k ? `; ${k === 1 ? "1 needs" : `${k} need`} its time said again` : ""}.`,
    conversations: (n: number, a?: string, b?: string) => `${n === 1 ? "1 conversation" : `${n} conversations`}${a && b ? `, ${a} to ${b}` : ""}: they stay on this computer for now.`,
    note: "It goes only to your own memory. Nothing is sent to anyone, and nothing runs until you say Go.",
    go: "Bring them in",
    hold: "Not now",
    empty: "That export holds no notes, instructions or scheduled tasks to bring in.",
  },
  zh: {
    head: "从 ChatGPT 带进来",
    memories: (n: number) => `它记下的 ${n} 件关于你的事：放进你的记忆，照当时记下的样子。`,
    instructions: "你告诉它的关于你、以及想要它怎么回答：记成你喜欢的做法。",
    aboutYou: "关于你",
    howToRespond: "怎么回答",
    colon: "：",
    month: (y: number, m: number) => `${y} 年 ${m} 月`,
    tasks: (n: number, k: number) => `${n} 个定时任务：带进来是草稿，每个都等你点「好」才开始${k ? `；其中 ${k} 个的时间要你再说一次` : ""}。`,
    conversations: (n: number, a?: string, b?: string) => `${n} 段对话${a && b ? `（${a}到${b}）` : ""}：先留在这台电脑上。`,
    note: "只放进你自己的记忆，不发给任何人；你点「好」之前什么都不会跑。",
    go: "带进来",
    hold: "先不",
    empty: "这份导出里没有可以带进来的记忆、说明或定时任务。",
  },
} as const;

/**
 * D959: Claude.ai's own words where they differ. Its export holds what Claude
 * remembers as written sections (not one note per fact) and projects with their instructions; it
 * holds no scheduled tasks and no personal preferences.
 */
const CLAUDE = {
  en: {
    head: "From Claude.ai",
    memories: (n: number) => (n === 1 ? "What it remembered about you: it goes to your memory, as written then." : `${n} parts of what it remembered about you: they go to your memory, as written then.`),
    projects: (n: number) => `${n === 1 ? "1 project" : `${n} projects`}: what you asked it to do there and what it remembered there go to your memory, one note per project.`,
    empty: "That export holds no memory or project instructions to bring in.",
    unnamed: "A Claude.ai project",
  },
  zh: {
    head: "从 Claude.ai 带进来",
    memories: (n: number) => (n === 1 ? "它记得的关于你的事：放进你的记忆，照当时写下的样子。" : `它记得的关于你的 ${n} 段：放进你的记忆，照当时写下的样子。`),
    projects: (n: number) => `${n} 个项目：你让它在里面怎么做、它在里面记得的，放进你的记忆，每个项目一条。`,
    empty: "这份导出里没有可以带进来的记忆或项目说明。",
    unnamed: "一个 Claude.ai 项目",
  },
} as const;

const day = (s: string | undefined, lang: "zh" | "en") => {
  if (!s) return undefined;
  const d = new Date(s);
  return W[lang].month(d.getUTCFullYear(), d.getUTCMonth() + 1);
};
const short = (s: string, n = 90) => {
  const one = s.replace(/\s+/g, " ").trim();
  if ([...one].length <= n) return one;
  const cut = [...one].slice(0, n - 1).join("");
  // At a word end when the words are spaced (never mid-word); CJK text cuts anywhere.
  const space = cut.lastIndexOf(" ");
  return `${(space > cut.length * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:，；：]+$/, "")}…`;
};
/** Claude's memory is Markdown: a heading or a bold line on its own reads as a label on the card, list marks and bold dropped. */
const unmark = (s: string) =>
  s
    .replace(/^#{1,6}\s+(.+?)\s*#*\s*$/gm, "$1:")
    .replace(/^\*\*([^*\n]+?)\*\*:?\s*$/gm, "$1:")
    .replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/gm, "")
    .replace(/\*\*/g, "");

/** The proposal the partner shows: counts, a few examples of each, Go and Hold, in the person's language. */
export function moveInProposal(r: Extract<MoveInRead, { ok: true }>, lang: "zh" | "en", describe?: (t: TimeTrigger) => string): MoveInProposal {
  const w = W[lang];
  const c = r.from === "claude" ? CLAUDE[lang] : undefined;
  const sections: MoveInProposal["sections"] = [];
  if (r.memories.length) sections.push({ kind: "memories", line: (c ?? w).memories(r.memories.length), examples: r.memories.slice(0, MOVE_IN_EXAMPLES).map((m) => short(m.title ? `${m.title}${w.colon}${unmark(m.text.replace(/^.*\n/, ""))}` : unmark(m.text))) });
  if (r.instructions)
    sections.push({
      kind: "instructions",
      line: w.instructions,
      examples: [r.instructions.aboutYou && `${w.aboutYou}${w.colon}${short(r.instructions.aboutYou)}`, r.instructions.howToRespond && `${w.howToRespond}${w.colon}${short(r.instructions.howToRespond)}`].filter((x): x is string => !!x),
    });
  if (c && r.projects?.length)
    sections.push({
      kind: "projects",
      line: c.projects(r.projects.length),
      examples: r.projects.slice(0, MOVE_IN_EXAMPLES).map((p) => {
        // A project's memory opens with its own label (Purpose): the words after it say more.
        const what = p.instructions ?? (p.memory && unmark(p.memory).replace(/^[^:\n]{1,40}:\s*/, "")) ?? p.description;
        const name = p.name || c.unnamed;
        return what ? `${short(name, 40)}${w.colon}${short(unmark(what), 80)}` : short(name, 60);
      }),
    });
  if (r.tasks.length)
    sections.push({
      kind: "tasks",
      line: w.tasks(r.tasks.length, r.tasks.filter((t) => !t.trigger).length),
      examples: r.tasks.slice(0, MOVE_IN_EXAMPLES).map((t) => (t.trigger && describe ? `${short(t.title, 60)}${w.colon}${describe(t.trigger)}` : short(t.title, 60))),
    });
  const base = { head: (c ?? w).head, note: w.note, go: w.go, hold: w.hold };
  if (!sections.length) return { ...base, sections, empty: (c ?? w).empty };
  if (r.conversations.count) sections.push({ kind: "conversations", line: w.conversations(r.conversations.count, day(r.conversations.first, lang), day(r.conversations.last, lang)), examples: [] });
  return { ...base, sections };
}

// ---------- Go ----------

/**
 * The one Mem verb the Go needs: the partner's MemoryClient.add (packages/partner/src/memory.ts),
 * passed in by core (core never imports the partner).
 */
export type { MoveInMemoryAdd } from "@ducter/protocol/src/move-in.ts";
import type { MoveInMemoryAdd } from "@ducter/protocol/src/move-in.ts";

export interface MoveInDeps {
  memory: MoveInMemoryAdd;
  persona: string;
  /** Proposes one routine draft (core's `routines.propose`): nothing runs until its own Go. */
  propose?: (d: { name: string; trigger: TimeTrigger; triggerWords?: string; brief: string; reports: "every"; effect: "read_only" }) => Promise<unknown>;
  /** A routine with this name and brief is already here (brought in before): not proposed again. */
  already?: (t: { name: string; brief: string }) => boolean;
}

export interface MoveInResult {
  memories: { saved: number; waiting: number; failed: number };
  instructions: "saved" | "waiting" | "failed" | "none";
  /** Tasks proposed as drafts, and tasks whose time Ducter couldn't say the same way (the partner asks). */
  drafts: number;
  askAgain: MoveInTask[];
  /** Mem missing, off or signed out: nothing was written, and why. */
  noMem?: string;
  noMemWhy?: "off" | "missing" | "signed_out" | "unreachable";
  /** Tasks already here as routines from an earlier Go: not proposed again. */
  already: number;
  /** Claude.ai's projects, one note each (D959). */
  projects?: { saved: number; waiting: number; failed: number };
}

const keyOf = (from: string, kind: string, text: string) => `${from}-${kind}-${createHash("sha256").update(norm(text)).digest("hex").slice(0, 16)}`;
const titleOf = (text: string) => short(text, 60);

/** A Claude.ai project as the one note the person's Mem keeps of it, in English (Mem's own words are the person's). */
export function projectNote(p: MoveInProject): { title: string; content: string } {
  const lines = [p.name ? `My Claude.ai project "${p.name}"${p.description ? `: ${p.description}` : ""}.` : "A Claude.ai project of mine (its name wasn't in the export)."];
  if (p.instructions) lines.push(`What I asked Claude to do in it:\n${p.instructions}`);
  if (p.memory) lines.push(`What Claude remembered there:\n${p.memory}`);
  if (p.docs.length) lines.push(`Its knowledge files (not brought over): ${p.docs.join(", ")}`);
  return { title: short(p.name ? `Claude.ai project: ${p.name}` : "A Claude.ai project", 80), content: lines.join("\n\n") };
}

/**
 * The Go: each memory as a fact in the person's own Mem (an upsert key, so bringing the same export
 * in twice writes each once), the instructions as one preference (D487: the partner reads it every
 * session), and each task as a routine draft. Mem unreachable stops at the first refusal and says why.
 */
export async function applyMoveIn(r: Extract<MoveInRead, { ok: true }>, deps: MoveInDeps): Promise<MoveInResult> {
  const out: MoveInResult = { memories: { saved: 0, waiting: 0, failed: 0 }, instructions: "none", drafts: 0, askAgain: [], already: 0 };
  const stop = (a: { reason: string; message: string; why?: string }) => {
    out.noMem = a.message;
    out.noMemWhy = a.why === "off" || a.why === "missing" || a.why === "signed_out" ? a.why : a.reason === "not_configured" ? "off" : "unreachable";
    return out;
  };
  const provenance = { persona: deps.persona };
  const LABEL = r.from === "claude" ? "from-claude" : "from-chatgpt";
  for (const m of r.memories) {
    const a = await deps.memory.add({
      title: m.title ?? titleOf(m.text),
      content: m.text,
      importance: 0.5,
      unitType: "fact",
      labels: [LABEL],
      id: keyOf(r.from, "m", m.text),
      plain: true,
      provenance,
    });
    if (!a.ok && (a.reason === "not_configured" || a.why)) return stop(a);
    if (!a.ok) out.memories.failed++;
    else if (a.waiting) out.memories.waiting++;
    else out.memories.saved++;
  }
  if (r.instructions) {
    const parts = [r.instructions.aboutYou && `About me: ${r.instructions.aboutYou}`, r.instructions.howToRespond && `How I like answers: ${r.instructions.howToRespond}`].filter(Boolean).join("\n\n");
    const a = await deps.memory.add({
      title: `How I like my AI to work (from ${r.from === "claude" ? "Claude.ai" : "ChatGPT"})`,
      content: parts,
      importance: 0.8,
      unitType: "preference",
      labels: [LABEL, "custom-instructions"],
      id: keyOf(r.from, "i", parts),
      plain: true,
      provenance,
    });
    if (!a.ok && (a.reason === "not_configured" || a.why)) return stop(a);
    out.instructions = !a.ok ? "failed" : a.waiting ? "waiting" : "saved";
  }
  // A project's instructions are that project's, not the person's everyday way of working: a fact
  // the partner recalls when the project comes up, never a preference read every session.
  if (r.projects?.length) {
    out.projects = { saved: 0, waiting: 0, failed: 0 };
    for (const p of r.projects) {
      const n = projectNote(p);
      const a = await deps.memory.add({ ...n, importance: 0.6, unitType: "fact", labels: [LABEL, "claude-project"], id: keyOf(r.from, "p", n.content), plain: true, provenance });
      if (!a.ok && (a.reason === "not_configured" || a.why)) return stop(a);
      if (!a.ok) out.projects.failed++;
      else if (a.waiting) out.projects.waiting++;
      else out.projects.saved++;
    }
  }
  for (const t of r.tasks) {
    if (!t.trigger || !deps.propose) {
      out.askAgain.push(t);
      continue;
    }
    if (deps.already?.({ name: t.title, brief: t.prompt })) {
      out.already++;
      continue;
    }
    await deps.propose({ name: t.title, trigger: t.trigger, brief: t.prompt, reports: "every", effect: "read_only" });
    out.drafts++;
  }
  return out;
}
