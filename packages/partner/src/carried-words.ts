// D1181: what the person typed into a task goes with the work when another task takes it over. They
// say much of what matters inside a task ("no web view", "search only my notes"), where the partner's
// turn never sees it; a brief written from the conversation alone loses it, and they have to say it
// again. The partner's own record says which tasks: the one it `replaces`, and the ones its brief
// names. Code then adds the person's lines word for word (never a retelling), what that task last
// reported, and where to read the rest. The partner writes only what changes now.
import type { Bodies, LogEvent, TaskCard } from "@ducter/protocol";
import { readMarks } from "@ducter/protocol/src/marked-note.ts";
import { hasHidden, redactKept } from "@ducter/protocol/src/redact.ts";

/** The room for them in a brief: the newest are kept, a longer line is cut. */
export const CARRIED_CHARS = 10_000;
const LINE_CHARS = 2_000;
const TASKS = 4;
/** D1197: a task's id since then: three words. */
const WORD_ID = /^[a-z]+-[a-z]+-[a-z]+$/;

interface Src {
  tasks: { get(id: string): TaskCard | undefined };
  log: { read(o: { stream?: string; kinds?: string[]; fromSeq?: number; limit?: number }): LogEvent[] };
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}… (cut)` : s);
const quoted = (s: string) => `> ${s.replace(/\n/g, "\n> ")}`;

/** The tasks a brief carries on: the one it replaces and what that one replaced, then the ones it names. */
export function carriedFrom(src: Src, persona: string, brief: string, replaces?: string): TaskCard[] {
  const out: TaskCard[] = [];
  const add = (id: string | undefined) => {
    for (let at = id; at && out.length < TASKS; ) {
      const c = src.tasks.get(at);
      if (!c || c.persona !== persona || out.some((x) => x.taskId === c.taskId)) return;
      out.push(c);
      const open = src.log.read({ stream: `task:${at}`, kinds: ["task_open"], limit: 20 }).at(-1)?.body as Bodies["task_open"] | undefined;
      at = open?.replaces;
    }
  };
  add(replaces);
  for (const id of new Set(brief.match(/\b[A-Za-z0-9_-]{4,40}\b/g) ?? [])) if (/\d/.test(id) || WORD_ID.test(id)) add(id);
  return out;
}

/** The part of a new task's brief that holds them ("" when the person typed nothing there and nothing is replaced). */
export function carriedWords(src: Src, persona: string, brief: string, replaces?: string): string {
  const parts: string[] = [];
  let room = CARRIED_CHARS;
  for (const c of carriedFrom(src, persona, brief, replaces)) {
    const events = src.log.read({ stream: `task:${c.taskId}`, kinds: ["task_open", "task_event", "report"], fromSeq: 0, limit: Number.MAX_SAFE_INTEGER });
    const seen = new Set<string>();
    const said = events.flatMap((e) => {
      const b = e.body as Bodies["task_event"];
      // D1198: their own words, passed on to it whole when it opened and since.
      const passed = e.kind === "task_open" ? (e.body as Bodies["task_open"]).brief : e.kind === "task_event" && b.role === "user" && b.from === "partner" && b.conversation ? b.text : undefined;
      if (passed)
        return (readMarks(passed)?.words ?? []).flatMap((w) => {
          const text = redactKept(w.text.trim());
          if (!text || brief.includes(text) || seen.has(text)) return [];
          seen.add(text);
          return [{ text, at: w.at ?? e.ts }];
        });
      const text = e.kind === "task_event" && b.role === "user" && b.from === "user" ? redactKept(b.text?.trim() ?? "") : "";
      return text && !brief.includes(text) ? [{ text, at: e.ts }] : [];
    });
    const kept: typeof said = [];
    for (const l of [...said].reverse()) {
      const text = cut(l.text, LINE_CHARS);
      if (text.length > room) break;
      room -= text.length;
      kept.unshift({ ...l, text });
    }
    const old = c.taskId === replaces;
    if (!kept.length && !said.length && !old) continue;
    const last = events.filter((e) => e.kind === "report").at(-1)?.body as Bodies["report"] | undefined;
    const lines = [`## From the task "${c.title}" (${c.taskId})${old ? ", whose work this carries on" : ""}`];
    if (kept.length) {
      lines.push(`The user said these to it or about it themselves, oldest first, word for word. They still hold unless something said later changes them:`);
      for (const l of kept) lines.push(`${l.at.slice(0, 16)}Z\n${quoted(l.text)}`);
      if (kept.some((l) => hasHidden(l.text))) lines.push("(A key they pasted there is hidden: ask for it with the tool for keys if you need it.)");
    }
    if (said.length > kept.length) lines.push(`${said.length - kept.length} earlier of their lines aren't here: read them there.`);
    if (old && last?.summary) lines.push(`Its last report (its own words, not the user's): ${cut(redactKept(last.summary), 800)}`);
    lines.push(`The rest of it: log_read stream "task:${c.taskId}".`);
    parts.push(lines.join("\n\n"));
  }
  return parts.length ? `\n\n${parts.join("\n\n")}` : "";
}
