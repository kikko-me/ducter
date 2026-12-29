// D1146 (design/carry.md): the whole conversation of a task goes with it, to another computer or to
// another AI agent, as that agent's own session, so it goes on as if it had been there all along.
//
//   the same agent, another computer: its own session file is taken there and resumed by its id;
//   another agent (or the first computer can't be reached): Ducter writes the target agent's own
//     session from the task's Log, which holds every word and step whichever agent did them;
//   an agent whose session files Ducter can't write: the same record as text in the first message.
//
// VERIFIED (research/322): Claude Code 2.1.358 and codex-cli 0.180.0 both resume a session written
// this way, with steps under another agent's tool names, and use their own tools after it; a Codex
// session made on a Mac resumes on a Linux server by its id.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Bodies, LogEvent } from "@ducter/protocol";
import { sessionFiles } from "./account-carry.ts";

/** One step of the record: what was said, or a tool the agent used and what came back. */
export type Step =
  | { kind: "said"; by: "person" | "ducter" | "agent"; text: string; seq: number; at: string }
  | { kind: "tool"; name: string; input: unknown; output: string; ok?: boolean; seq: number; at: string };

const RECORD_MARK = "\n\nThe record of it, oldest first.";

/** The task's Log as steps, oldest first. Usage lines, thinking headings and the runner's own notes stay out. */
export function stepsOf(events: readonly LogEvent[]): Step[] {
  const out: Step[] = [];
  for (const e of events) {
    if (e.kind !== "task_event") continue;
    const b = e.body as Bodies["task_event"];
    const base = { seq: e.seq, at: e.ts };
    if (b.tool) {
      const kind = (b.raw as { kind?: string } | undefined)?.kind;
      // A call's own title, head or start line: the finished call says it all.
      if (kind === "tool_call_title" || kind === "tool_call_head" || kind === "tool_call_started") continue;
      out.push({ kind: "tool", name: b.tool.name, input: b.tool.input, output: b.tool.output ?? "", ...(b.tool.ok !== undefined ? { ok: b.tool.ok } : {}), ...base });
    } else if (b.text?.trim() && (b.role === "user" || b.role === "assistant")) {
      // A hand-over's own message holds an earlier record: never a record inside a record.
      const text = b.from === "user" ? b.text.trim() : b.text.split(RECORD_MARK)[0]!.trim();
      if (text) out.push({ kind: "said", by: b.role === "assistant" && !(b.raw as { front?: unknown } | undefined)?.front ? "agent" : b.from === "user" ? "person" : "ducter", text, ...base });
    }
  }
  return out;
}

/** About how many tokens a text takes: four ASCII characters, or one of any other script, make one. */
export function tokensOf(text: string): number {
  let other = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 127) other++;
  return Math.ceil((text.length - other) / 4 + other);
}

const inputText = (v: unknown) => (typeof v === "string" ? v : v === undefined || v === null ? "" : JSON.stringify(v));
/** Ducter's own messages in the record say so: only the person's words carry their authority. */
const wordsOf = (s: Extract<Step, { kind: "said" }>) => (s.by === "ducter" ? `[From Ducter, not typed by the user]\n${s.text}` : s.text);
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}… (cut)` : s);
const costOf = (s: Step) => (s.kind === "said" ? tokensOf(s.text) : tokensOf(inputText(s.input)) + tokensOf(s.output)) + 12;

/** The record made to fit: which steps went whole, shorter, or not at all. */
export interface Fitted {
  steps: Step[];
  total: number;
  /** Steps left out (each is in the Log), with the last one's seq: where to read back from. */
  left?: { count: number; from: number; to: number };
  shortened: number;
}

/** What a carried conversation may take: well under where tasks compact (160K), so there is room to work. */
export const CARRY_TOKENS = 60_000;
/** The same as text in one message, for an agent whose session Ducter can't write. */
export const CARRY_TEXT_TOKENS = 14_000;

/**
 * Newest first: the latest steps whole (60% of the room), the ones before with their input and
 * output shortened (to 90%), then only what was said. What the person themself said is kept from
 * the whole task, however old: it is what the work answers to.
 */
export function fit(steps: readonly Step[], budget = CARRY_TOKENS): Fitted {
  const kept: Step[] = [];
  let used = 0;
  let shortened = 0;
  let left: Fitted["left"];
  // The person's own words are paid for first, newest first, from up to a quarter of the room.
  const person = new Map<number, Step>();
  let words = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]!;
    if (s.kind !== "said" || s.by !== "person") continue;
    const w = { ...s, text: cut(s.text, 4000) };
    if (words + costOf(w) > budget / 4) break;
    words += costOf(w);
    person.set(s.seq, w);
  }
  used = words;
  let stage = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]!;
    const own = person.get(s.seq);
    if (own) {
      kept.push(own);
      continue;
    }
    let take: Step | undefined;
    if (stage === 0) {
      if (used + costOf(s) <= budget * 0.6) take = s;
      else stage = 1;
    }
    if (!take && stage === 1) {
      const small: Step = s.kind === "said" ? { ...s, text: cut(s.text, 1200) } : { ...s, input: shortInput(s.input), output: cut(s.output, 240) };
      if (used + costOf(small) <= budget * 0.9) take = small;
      else stage = 2;
    }
    if (!take && stage === 2 && s.kind === "said") {
      const small: Step = { ...s, text: cut(s.text, 400) };
      if (used + costOf(small) <= budget) take = small;
      else stage = 3;
    }
    if (!take) {
      left = left ? { count: left.count + 1, from: s.seq, to: left.to } : { count: 1, from: s.seq, to: s.seq };
      continue;
    }
    if (take !== s && costOf(take) < costOf(s)) shortened++;
    used += costOf(take);
    kept.push(take);
  }
  return { steps: kept.reverse(), total: steps.length, shortened, ...(left ? { left } : {}) };
}

function shortInput(v: unknown): unknown {
  if (typeof v === "string") return cut(v, 400);
  if (!v || typeof v !== "object" || Array.isArray(v)) return inputText(v).length > 400 ? cut(inputText(v), 400) : v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" ? cut(x, 400) : inputText(x).length > 400 ? cut(inputText(x), 400) : x]));
}

/** Where the rest of the record is, for whoever carries on. */
export function whereRest(f: Fitted, taskId: string): string {
  const out: string[] = [];
  if (f.shortened) out.push("Long outputs of older steps are cut.");
  if (f.left) out.push(`${f.left.count} older step${f.left.count === 1 ? " is" : "s are"} left out.`);
  out.push(`The full record is in Ducter's Log: log_read with stream "task:${taskId}"${f.left ? ` (the steps left out are between seq ${f.left.from} and ${f.left.to})` : ""}, or log_search in that stream. Look there before asking or redoing.`);
  return out.join(" ");
}

/** The words the record opens with, so nothing in it passes for the new agent's own memory. */
export function recordHead(o: { by: string; f: Fitted; taskId: string }): string {
  return `[Ducter] What follows is the record of this task so far, done by ${o.by}. The steps really ran, with ${o.by}'s own tools and names; use your own tools now, whatever a step here calls its tool. ${whereRest(o.f, o.taskId)}`;
}

// ---------- the record as each agent's own session ----------

/** The agents whose own session file Ducter can write and take across. */
export const CARRIES = new Set(["claude-code", "codex"]);

const COMMAND = /^(commandExecution|Bash|run_command|exec_command|shell|bash|execute_command|terminal)$/i;
/** A step that ran a command, whatever its agent calls it: the command. */
function commandOf(s: Extract<Step, { kind: "tool" }>): string | undefined {
  if (!COMMAND.test(s.name)) return undefined;
  if (typeof s.input === "string") return s.input;
  const i = (s.input ?? {}) as Record<string, unknown>;
  const c = i.command ?? i.cmd ?? i.CommandLine;
  return typeof c === "string" ? c : Array.isArray(c) ? c.join(" ") : undefined;
}
const objectInput = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : v === undefined || v === null || v === "" ? {} : { input: typeof v === "string" ? v : JSON.stringify(v) });
/** A tool name both model APIs take: letters, digits, _ and -, at most 64. */
const toolName = (n: string) => n.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) || "tool";
const outputOf = (s: Extract<Step, { kind: "tool" }>) => s.output || (s.ok === false ? "(failed, no output)" : "(no output)");

export interface Written {
  sessionId: string;
  lines: string[];
}

/** The record as a Claude Code session. */
export function claudeSession(o: { head: string; steps: readonly Step[]; cwd: string; version?: string; id?: string }): Written {
  const sessionId = o.id ?? randomUUID();
  const out: string[] = [];
  let parent: string | null = null;
  const rec = (type: "user" | "assistant", message: Record<string, unknown>, at: string) => {
    const uuid = randomUUID();
    out.push(JSON.stringify({ parentUuid: parent, isSidechain: false, userType: "external", cwd: o.cwd, sessionId, version: o.version ?? "2.1.0", gitBranch: "", type, message, uuid, timestamp: at }));
    parent = uuid;
  };
  const agent = (content: Record<string, unknown>, stop: "end_turn" | "tool_use", at: string) =>
    rec("assistant", { id: `msg_${randomUUID().replaceAll("-", "").slice(0, 24)}`, type: "message", role: "assistant", model: "<synthetic>", content: [content], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } }, at);
  rec("user", { role: "user", content: o.head }, o.steps[0]?.at ?? new Date().toISOString());
  for (const s of o.steps) {
    if (s.kind === "said") {
      if (s.by === "agent") agent({ type: "text", text: s.text }, "end_turn", s.at);
      else rec("user", { role: "user", content: wordsOf(s) }, s.at);
      continue;
    }
    const id = `toolu_${randomUUID().replaceAll("-", "").slice(0, 24)}`;
    const command = commandOf(s);
    agent({ type: "tool_use", id, name: command !== undefined ? "Bash" : toolName(s.name), input: command !== undefined ? { command } : objectInput(s.input) }, "tool_use", s.at);
    rec("user", { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: outputOf(s), ...(s.ok === false ? { is_error: true } : {}) }] }, s.at);
  }
  return { sessionId, lines: out };
}

/** The record as a Codex rollout. */
export function codexSession(o: { head: string; steps: readonly Step[]; cwd: string; version?: string; id?: string }): Written {
  const sessionId = o.id ?? randomUUID();
  const now = new Date().toISOString();
  const out: string[] = [JSON.stringify({ timestamp: now, type: "session_meta", payload: { id: sessionId, session_id: sessionId, timestamp: now, cwd: o.cwd, originator: "ducter", cli_version: o.version ?? "0.180.0", source: "cli", model_provider: "openai" } })];
  const item = (payload: Record<string, unknown>, at: string) => out.push(JSON.stringify({ timestamp: at, type: "response_item", payload }));
  const said = (role: "user" | "assistant", text: string, at: string) => item({ type: "message", role, content: [{ type: role === "user" ? "input_text" : "output_text", text }] }, at);
  said("user", o.head, o.steps[0]?.at ?? now);
  for (const s of o.steps) {
    if (s.kind === "said") {
      said(s.by === "agent" ? "assistant" : "user", wordsOf(s), s.at);
      continue;
    }
    const call_id = `call_${randomUUID().replaceAll("-", "").slice(0, 24)}`;
    const command = commandOf(s);
    item({ type: "function_call", name: command !== undefined ? "exec_command" : toolName(s.name), arguments: JSON.stringify(command !== undefined ? { cmd: command } : objectInput(s.input)), call_id }, s.at);
    item({ type: "function_call_output", call_id, output: outputOf(s) }, s.at);
  }
  return { sessionId, lines: out };
}

export const writeSession = (harness: string, o: Parameters<typeof claudeSession>[0]): Written | undefined => (harness === "claude-code" ? claudeSession(o) : harness === "codex" ? codexSession(o) : undefined);

/** The record as text, for an agent whose session Ducter can't write, and for one coming back to its own. */
export function recordText(f: Fitted, taskId: string): string {
  if (!f.steps.length) return "";
  const line = (s: Step) =>
    s.kind === "said"
      ? `<${s.by === "person" ? "user" : s.by}>\n${s.text}\n</${s.by === "person" ? "user" : s.by}>`
      : `<step tool="${s.name}"${s.ok === false ? ' failed="true"' : ""}>\n${cut(commandOf(s) ?? inputText(s.input), 600)}\n--\n${cut(s.output, 800)}\n</step>`;
  return `${RECORD_MARK} ${whereRest(f, taskId)}\n<record>\n${f.steps.map(line).join("\n")}\n</record>`;
}

// ---------- a session file, on the computer that has it or gets it ----------

/** A session over this (packed) isn't taken across: the record from the Log goes instead. */
export const SESSION_MAX = 8 << 20;
const RAW_MAX = 96 << 20;

export interface TakenSession {
  /** Its path under the agent's own folder, and its bytes, gzipped. */
  rel: string;
  gz: string;
  /** Which account it ran under, as a word that says nothing but same or not. */
  account?: string;
}

/** The account an agent's folder is signed in to, hashed: a model's private reasoning opens only for its own. */
export function accountMark(harness: string, home: string, read: (p: string) => string | undefined = readOr): string | undefined {
  const json = (p: string) => {
    try {
      return JSON.parse(read(p) ?? "") as any;
    } catch {
      return undefined;
    }
  };
  const id = harness === "codex" ? json(join(home, "auth.json"))?.tokens?.account_id : (json(join(home, ".claude.json")) ?? json(join(dirname(home), ".claude.json")))?.oauthAccount?.organizationUuid;
  return typeof id === "string" && id ? Bun.hash(`ducter:${id}`).toString(36) : undefined;
}

function realOr(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

function readOr(p: string): string | undefined {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return undefined;
  }
}

/** Reads one session here. "none": it isn't here; "big": too large to take across. */
export function takeSession(o: { harness: string; home: string; sessionId: string }): TakenSession | { why: "none" | "big" } {
  const rel = CARRIES.has(o.harness) ? sessionFiles(o.harness, o.home, o.sessionId)[0] : undefined;
  if (!rel) return { why: "none" };
  const path = join(o.home, rel);
  if (statSync(path).size > RAW_MAX) return { why: "big" };
  const gz = gzipSync(readFileSync(path));
  if (gz.length > SESSION_MAX) return { why: "big" };
  const account = accountMark(o.harness, o.home);
  return { rel, gz: Buffer.from(gz).toString("base64"), ...(account ? { account } : {}) };
}

/**
 * The same session for the folder it goes on in. Only the records' own folder field changes, never a
 * word of the conversation (the first message there says what a path became). The model's private
 * reasoning goes when it can't be opened there: Codex's is sealed for its account; Claude's is tied to
 * the exact system prompt before it, which names the computer and folder. Every word and step stays.
 */
export function rehome(harness: string, lines: readonly string[], o: { cwd: string; sameAccount: boolean }): string[] {
  const out: string[] = [];
  // A record that held only private reasoning goes; what came after it hangs on what came before.
  const gone = new Map<string, string | null>();
  const upTo = (id: unknown) => {
    let at = id as string | null;
    while (typeof at === "string" && gone.has(at)) at = gone.get(at)!;
    return at;
  };
  for (const l of lines) {
    if (!l.trim()) continue;
    let j: any;
    try {
      j = JSON.parse(l);
    } catch {
      continue; // a line cut short by a crash
    }
    if (harness === "claude-code") {
      if (typeof j.cwd === "string") j.cwd = o.cwd;
      if (!o.sameAccount && j.type === "session-owner") continue;
      if (j.type === "assistant" && Array.isArray(j.message?.content)) {
        j.message.content = j.message.content.filter((c: any) => c?.type !== "thinking" && c?.type !== "redacted_thinking");
        if (!j.message.content.length) {
          gone.set(j.uuid, j.parentUuid ?? null);
          continue;
        }
      }
      if (typeof j.parentUuid === "string") j.parentUuid = upTo(j.parentUuid);
      if (typeof j.logicalParentUuid === "string") j.logicalParentUuid = upTo(j.logicalParentUuid);
      if (typeof j.leafUuid === "string") j.leafUuid = upTo(j.leafUuid);
    } else {
      if ((j.type === "session_meta" || j.type === "turn_context") && typeof j.payload?.cwd === "string") j.payload.cwd = o.cwd;
      if (!o.sameAccount && j.type === "response_item" && j.payload?.type === "reasoning") continue;
      if (!o.sameAccount && j.type === "compacted" && Array.isArray(j.payload?.replacement_history)) j.payload.replacement_history = j.payload.replacement_history.filter((x: any) => x?.type !== "reasoning");
    }
    out.push(JSON.stringify(j));
  }
  return out;
}

/** Writes a session where that agent looks for its own on this computer. */
export function putSession(o: { harness: string; home: string; sessionId: string; cwd: string; taken?: TakenSession; lines?: string[] }): { ok: true; sameAccount?: boolean } | { ok: false; why: string } {
  if (!CARRIES.has(o.harness) || !/^[\w-]+$/.test(o.sessionId)) return { ok: false, why: "not a session Ducter can write" };
  if (!existsSync(o.home)) return { ok: false, why: `${o.home} isn't there` };
  let lines = o.lines;
  let sameAccount: boolean | undefined;
  let rel: string;
  const day = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  if (o.harness === "claude-code") {
    // Claude Code names the folder after the real path; one over 200 characters gets a hash of its own.
    const folder = realOr(o.cwd).replace(/[^A-Za-z0-9]/g, "-");
    if (folder.length > 200) return { ok: false, why: "the folder's path is too long" };
    rel = join("projects", folder, `${o.sessionId}.jsonl`);
  }
  else {
    const date = [day.getFullYear(), two(day.getMonth() + 1), two(day.getDate())];
    rel = join("sessions", ...date.map(String), `rollout-${date.join("-")}T${two(day.getHours())}-${two(day.getMinutes())}-${two(day.getSeconds())}-${o.sessionId}.jsonl`);
  }
  if (o.taken) {
    const mark = accountMark(o.harness, o.home);
    sameAccount = !!mark && mark === o.taken.account;
    lines = rehome(o.harness, gunzipSync(Buffer.from(o.taken.gz, "base64"), { maxOutputLength: RAW_MAX * 2 }).toString("utf8").split("\n"), { cwd: o.cwd, sameAccount });
  }
  if (!lines?.length) return { ok: false, why: "nothing in it" };
  // An older copy of the same session here (the task was here before): this newer one takes its place.
  const had = sessionFiles(o.harness, o.home, o.sessionId)[0];
  const path = join(o.home, had && (o.harness === "codex" || had === rel) ? had : rel);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  // Claude Code finds no session at all when two folders hold one id: the older copy steps aside.
  if (o.harness === "claude-code" && had && had !== rel) renameSync(join(o.home, had), join(o.home, `${had}.before-move`));
  writeFileSync(`${path}.ducter`, lines.join("\n") + "\n", { mode: 0o600 });
  renameSync(`${path}.ducter`, path);
  return { ok: true, ...(sameAccount !== undefined ? { sameAccount } : {}) };
}
