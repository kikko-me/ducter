// Pure projection: OAR Event -> Ducter HarnessEvent. Only structural OAR shapes are used here
// (type imports are free; values stay in oar.ts), so no OAR type leaks out of this package.
import type { TurnOutcome as OarTurnOutcome } from "@botiverse/oar/browser";
import type { HarnessEvent, TurnEnded } from "@ducter/protocol/src/internal.ts";
import type { NativeUsage } from "./native-usage.ts";
import { readFreeLimit } from "@ducter/protocol/src/free-budget.ts";
import { keepReason } from "@ducter/protocol/src/ai-trouble.ts";

export const PREVIEW_MAX = 2048;

export function preview(s: string | undefined, max = PREVIEW_MAX): string | undefined {
  if (s == null) return undefined;
  if (s.length <= max) return s;
  const head = s.slice(0, max - 40);
  return `${head}\n…[truncated ${s.length - head.length} chars]`;
}

/** Tool input: parse JSON when it is small enough to keep, else a truncated string preview. */
export function previewInput(input: string | undefined): unknown {
  if (input == null || input === "") return undefined;
  if (input.length <= PREVIEW_MAX) {
    try {
      return JSON.parse(input);
    } catch {
      return input;
    }
  }
  return preview(input);
}

type OarEventLike = { kind: string; agentPath?: readonly string[]; [k: string]: any };

/**
 * D266: a task the harness runs beside its turn (OAR `task_started`: a Claude Code background
 * shell, Monitor or background subagent; a Codex subagent thread). `shown` once it is known to
 * run in the background: flagged so (`background`, at its start or by a later `task_updated`), or
 * still live when the turn that started it ended (a foreground one always ends first).
 */
interface HarnessTask {
  type: string;
  description?: string;
  background: boolean;
  ambient: boolean;
  shown: boolean;
  ended: boolean;
  /** D515: a tool call still running when its turn completed (a Codex background terminal), by its call id. */
  call?: boolean;
  /** D521: the tool that started it (Claude Code's Monitor names a watch). */
  tool?: string;
  /** D1253: the `agentPath` its own steps carry (a background subagent), once the harness said it. */
  path?: readonly string[];
  /** D1253: when a sign of life of it was last passed on. */
  beat?: number;
}

/** D1253: a background job's steps are passed on as one sign of life, at most this often: never a line each. */
export const LIFE_EVERY_MS = 5 * 60_000;

/** D515: how much of a background job's own output its end carries to the task (the tail: where results are). */
export const BG_OUTPUT_TAIL = 1500;

/** A background act as the runner logs it (raw.background), and blocksOf reads it. */
export type BackgroundAct = "started" | "ended" | "stopped" | "failed";

/** D515: what a background job's end says beyond its words: its exit code, its output's tail, the harness's summary, the file its output went to. */
export type BackgroundSaid = { exitCode?: number; output?: string; summary?: string; outputFile?: string };

/** The last `max` characters of a text, marked when cut. */
function tail(s: string, max: number): string {
  return s.length <= max ? s : `…${s.slice(s.length - max + 1)}`;
}

/** D515: a background terminal said by its command, without the shell wrapper Codex runs it in (`/bin/zsh -lc '…'`). */
function commandWords(input: string | undefined): string | undefined {
  const s = (input ?? "").trim();
  if (!s) return undefined;
  const m = /^\S*\/(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/.exec(s);
  return m ? m[2] : s;
}

/** What a background task is said as: its own description; a Codex subagent's last path part. */
function taskWords(d: string | undefined): string | undefined {
  const s = (d ?? "").split("\n")[0]!.trim();
  if (!s) return undefined;
  const tail = /^\/[\w/-]+$/.test(s) ? s.split("/").filter(Boolean).at(-1) : s;
  return tail ? tail.slice(0, 160) : undefined;
}

interface PendingTool {
  name: string;
  mcp?: boolean; // an MCP server's tool (never a background terminal)
  stale?: boolean; // open when a turn was aborted or failed: never counted as background work
  input?: string;
  partial?: string; // streamed input so far (until a title is found)
  titled?: boolean;
  headed?: boolean; // the head before "brief" was emitted (or given up on)
}

/**
 * The top-level fields of a streamed JSON object written before `key` starts, parsed, or null
 * while `key` hasn't started yet. `{"title":"x","place":{…},"brief":"…` → {title, place}.
 */
export function headBefore(partial: string, key: string): Record<string, unknown> | null {
  let depth = 0;
  let inStr = false;
  for (let i = 0; i < partial.length; i++) {
    const c = partial[i]!;
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    else if (c === '"') {
      if (depth === 1 && partial.startsWith(`"${key}"`, i)) {
        const rest = partial.slice(i + key.length + 2);
        if (/^\s*$/.test(rest)) return null; // can't tell yet whether it is the key
        if (/^\s*:/.test(rest)) {
          const before = partial.slice(0, i).replace(/,\s*$/, "");
          try {
            const v = JSON.parse(`${before}}`);
            return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
          } catch {
            return null;
          }
        }
      }
      inStr = true;
    }
  }
  return null;
}

/** The events that stand in order with the words around them, so the words before them are said first. */
const ORDERED = new Set(["user_message", "tool_call_started", "tool_call_input", "tool_call_ended", "task_started", "task_updated", "task_ended", "turn_ended", "exited", "control_rejected", "input_dropped", "retry", "compaction_started", "compaction_ended"]);

/**
 * Stateful normalizer for one session. Text deltas are buffered and flushed as one
 * assistant event when anything else happens; tool start+input+end collapse into one
 * tool event carrying input and an output preview.
 */
export class Normalizer {
  private text = "";
  /** D462: the native message the buffered text belongs to (Codex agentMessage item, Claude API message). */
  private textMsg: string | undefined;
  private thought = "";
  private tools = new Map<string, PendingTool>();
  private lastContext: number | undefined;
  private tasks = new Map<string, HarnessTask>();
  /** D288: the session's totals at the previous turn end (a turn is their difference). */
  private turnBase: { input: number; output: number; cached: number; written: number } | undefined;
  /** D1224: Claude Code's own name for the error its turn is about to end on (`model_not_found`). */
  private errorNative: string | undefined;
  /** D1255: compacted, its size after not known yet: the next call of the main agent says it. */
  private sizeOwed = false;

  /** D521: canStop: the session can stop one task by its id (OAR stopTask); a start says so for the ones it can (never a Codex background terminal: OAR has no stop for a tool call). */
  constructor(
    private readonly usage: () => HarnessEvent["usage"] | undefined,
    private readonly opts: { canStop?: boolean } = {},
  ) {}

  /**
   * D288: what OAR leaves in the native frame, read before the frame's events are pushed: the
   * account's limits as the session said them (an event of their own); and after a compaction, the
   * context of the first call. OAR's own reading comes at the turn's end, which may be a hundred calls later.
   */
  native(n: NativeUsage | undefined): HarnessEvent[] {
    if (!n) return [];
    if (n.error) this.errorNative = n.error;
    const out: HarnessEvent[] = n.limits ? [{ role: "system", limits: n.limits, raw: { kind: "limits" } }] : [];
    if (n.context && this.sizeOwed) {
      this.sizeOwed = false;
      this.lastContext = n.context;
      out.push({ role: "system", usage: { contextTokens: n.context }, raw: { kind: "usage" } });
    }
    return out;
  }

  /** D288: this turn alone, from the session's running totals. */
  private turnOf(u: HarnessEvent["usage"] | undefined): HarnessEvent["usage"] | undefined {
    if (!u || (u.inputTokens === undefined && u.outputTokens === undefined)) return u;
    const now = { input: u.inputTokens ?? 0, output: u.outputTokens ?? 0, cached: u.cacheRead ?? 0, written: u.cacheWrite ?? 0 };
    const b = this.turnBase && now.input >= this.turnBase.input && now.output >= this.turnBase.output ? this.turnBase : { input: 0, output: 0, cached: 0, written: 0 };
    this.turnBase = now;
    return {
      ...u,
      turn: {
        input: now.input - b.input,
        output: now.output - b.output,
        ...(u.cacheRead !== undefined ? { cached: Math.max(0, now.cached - b.cached) } : {}),
        ...(u.cacheWrite !== undefined ? { written: Math.max(0, now.written - b.written) } : {}),
      },
    };
  }

  push(ev: OarEventLike): HarnessEvent[] {
    const out: HarnessEvent[] = [];
    // Root agent only: subagent chatter stays in the native transcript. That it took a step is passed on (D1253).
    if (ev.agentPath && ev.agentPath.length > 0) return this.life(ev.agentPath);
    if (ev.kind === "text_delta") {
      // D462: two messages of one turn stay two lines (Codex writes a line, then another, with no
      // tool between: joined, "…告诉你。我去帮你找…" read as one two-sentence ack).
      const id = typeof ev.messageId === "string" ? ev.messageId : undefined;
      if (id !== undefined && this.textMsg !== undefined && id !== this.textMsg && this.text.trim()) this.flushText(out);
      if (id !== undefined) this.textMsg = id;
      this.text += ev.text ?? "";
      return out;
    }
    if (ev.kind === "tool_call_input_delta") {
      const t = this.tools.get(ev.callId);
      if (t && !t.headed) {
        t.partial = (t.partial ?? "") + (ev.delta ?? "");
        // Early title: the partner acks a task_open by its title before the brief is written.
        const m = t.titled ? null : /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(t.partial);
        if (m) {
          t.titled = true;
          let title = m[1]!;
          try {
            title = JSON.parse(`"${m[1]}"`);
          } catch {}
          // D360: the group written before it, so a later part of a split isn't acked on its own.
          const g = /"group"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(t.partial);
          let group: string | undefined;
          try {
            group = g ? JSON.parse(`"${g[1]}"`) : undefined;
          } catch {}
          out.push({ role: "tool", tool: { name: t.name, input: { title, ...(group ? { group } : {}) } }, raw: { kind: "tool_call_title", callId: ev.callId } });
        }
        // Early head (D120): everything written before the "facts" key (title, place, …; "brief" before
        // D1198), so the partner can open the task while the model is still writing it.
        const head = headBefore(t.partial, "facts") ?? headBefore(t.partial, "brief");
        if (head) {
          t.headed = true;
          t.partial = undefined;
          out.push({ role: "tool", tool: { name: t.name, input: head }, raw: { kind: "tool_call_head", callId: ev.callId } });
        } else if (t.partial.length > 8192) t.headed = true; // no facts key early on: give up
      }
      return out;
    }
    if (ev.kind === "reasoning") {
      // Thinking is kept as its headings only, for the opened task's Thinking lines (D127).
      if (ev.content?.kind === "text" && typeof ev.content.text === "string") this.thought += ev.content.text;
      return out;
    }
    if (ev.kind === "usage") {
      // Not logged (usage is folded into turnEnd), but the context size goes out as it grows, so
      // a task is asked to save its progress before its harness compacts (D135).
      // D1255: pi counts tokens at each call with no context in it: what usage() has then is the last run's reading.
      if (ev.usage && ev.usage.context === undefined) return out;
      const u = this.usage();
      const c = u?.contextTokens;
      if (c) this.sizeOwed = false;
      if (c && c !== this.lastContext) {
        this.lastContext = c;
        out.push({ role: "system", usage: { contextTokens: c, ...(u?.contextWindow ? { contextWindow: u.contextWindow } : {}) }, raw: { kind: "usage" } });
      }
      return out;
    }
    if (ev.kind === "tool_call_progress") return this.alive([String(ev.callId)]); // a Codex terminal still printing after its turn
    if (ev.kind === "task_updated" && !this.taskUpdated(ev)) return this.alive([String(ev.taskId)]);
    // D1024: only what stands in order with the words ends them: a lifecycle report arriving
    // mid-message (an MCP server's startup, model, turn_started, …) never cuts one message in two
    // (live: a reply cut at "[" when Ducter's own server reported ready while it streamed).
    if (!ORDERED.has(ev.kind)) return out;
    this.flushText(out);
    switch (ev.kind) {
      case "user_message":
        // Native echo of host input. The runner logs what it sends itself, so the echo is never
        // logged; D325: it says the agent took the words in, which marks a steer as seen.
        // The input id where the agent keeps one (Claude Code's uuid, Codex's clientId, DeepSeek
        // Harness's id) matches the steer exactly; pi's echo has words only. Live (research/116):
        // each agent echoes at the step its model reads the words, so the echo goes out at once.
        if (typeof ev.input === "string" && ev.input.trim()) out.push({ role: "system", raw: { kind: "user_echo", input: ev.input.slice(0, 4000), ...(typeof ev.inputId === "string" && ev.inputId ? { inputId: ev.inputId } : {}) } });
        break;
      case "tool_call_started": {
        // One name form on every harness: an MCP tool is mcp__<server>__<tool> (claude's own
        // form; codex and pi report the server and tool apart, D85).
        const name = ev.server && ev.toolName ? `mcp__${ev.server}__${ev.toolName}` : ev.tool;
        this.tools.set(ev.callId, { name, input: ev.input, ...(ev.server ? { mcp: true } : {}) });
        // Early signal (no output yet): lets the partner turn its held line into an ack as
        // soon as the model starts a task_open call, not after it finishes writing the brief.
        // The runner does not log these (the ended event carries the full call).
        out.push({ role: "tool", tool: { name }, raw: { kind: "tool_call_started", callId: ev.callId } });
        break;
      }
      case "tool_call_input": {
        const t = this.tools.get(ev.callId);
        if (t) t.input = ev.input;
        else this.tools.set(ev.callId, { name: "unknown", input: ev.input });
        break;
      }
      case "tool_call_ended": {
        const t = this.tools.get(ev.callId) ?? { name: "unknown" };
        this.tools.delete(ev.callId);
        const output = toolOutputText(ev.content);
        out.push({
          role: "tool",
          tool: { name: t.name, input: previewInput(t.input), output: preview(output), ok: ev.result ? ev.result === "ok" : undefined },
          raw: { kind: ev.kind, callId: ev.callId, exitCode: ev.exitCode },
        });
        // D515: a call that outlived its turn (a Codex background terminal) ended: its end, with its output's tail.
        const task = this.tasks.get(ev.callId);
        if (task?.call && !task.ended) {
          task.ended = true;
          const failed = ev.result ? ev.result !== "ok" : typeof ev.exitCode === "number" && ev.exitCode !== 0;
          out.push(this.bgEvent(ev.callId, task, failed ? "failed" : "ended", { ...(typeof ev.exitCode === "number" ? { exitCode: ev.exitCode } : {}), ...(output ? { output: tail(output, BG_OUTPUT_TAIL) } : {}) }));
        }
        break;
      }
      case "task_started": {
        const id = String(ev.taskId ?? "");
        if (!id) break;
        const task: HarnessTask = { type: String(ev.taskType ?? "other"), description: ev.description, background: ev.background === true, ambient: ev.ambient === true, shown: false, ended: false, ...(ev.childAgentPath?.length ? { path: ev.childAgentPath } : {}) };
        const by = typeof ev.toolCallId === "string" ? this.tools.get(ev.toolCallId)?.name : undefined;
        if (by && /^monitor$/i.test(by)) task.tool = by;
        this.tasks.set(id, task);
        if (task.background) this.show(id, task, out);
        break;
      }
      case "task_updated":
        // taskUpdated() said it is shown now: it went to the background, or it runs again.
        this.show(String(ev.taskId), this.tasks.get(String(ev.taskId))!, out);
        break;
      case "task_ended": {
        const id = String(ev.taskId ?? "");
        const task = this.tasks.get(id);
        if (!task || task.ended) break;
        task.ended = true;
        // D515: what the harness says of its end (Claude Code's summary and output file, DSH's detail).
        const said = { ...(typeof ev.summary === "string" && ev.summary.trim() ? { summary: tail(ev.summary.trim(), 500) } : {}), ...(typeof ev.outputFile === "string" && ev.outputFile ? { outputFile: ev.outputFile } : {}) };
        if (task.shown) out.push(this.bgEvent(id, task, ev.status === "failed" ? "failed" : ev.status === "stopped" ? "stopped" : "ended", said));
        break;
      }
      case "turn_ended": {
        // A task still running when the turn that started it ended runs in the background, flagged or not.
        for (const [id, task] of this.tasks) if (!task.ended && !task.shown) this.show(id, task, out);
        const o = (ev.outcome ?? {}) as OarTurnOutcome;
        // D515 (research/222): a tool call still running when its turn completed goes on beside the
        // session: Codex 0.172 keeps a command past its yield as a background terminal and says its
        // end (tool_call_ended, its output) after the turn, with no turn of its own. Counted and shown
        // as background work, so the session isn't parked under it and its result reaches the task.
        if (o.kind === "completed")
          for (const [callId, t] of this.tools)
            if (!t.mcp && !t.stale && !this.tasks.has(callId)) {
              const task: HarnessTask = { type: "shell", description: commandWords(t.input), background: true, ambient: false, shown: false, ended: false, call: true };
              this.tasks.set(callId, task);
              this.show(callId, task, out);
            }
        // An aborted or failed turn's open calls are not counted (no end may ever come for them).
        if (o.kind !== "completed") for (const t of this.tools.values()) t.stale = true;
        const text = o.kind === "completed" ? "turn completed" : o.kind === "aborted" ? "turn aborted" : `turn failed (${o.failure ?? "unknown"}): ${o.reason ?? ""}`;
        // D297: a usage limit's reset, when the agent named it (OAR's quota resetsAt), and its own words.
        // D449: or the provider's own words on a free tier's cap (pi on a free key), whatever OAR called it; kept long enough to hold its X-RateLimit-* headers.
        // D1224 (#980): every failure keeps its reason and status: without them a refused key, an empty account
        // and a model that is gone were all just "unknown" (ai-trouble.ts reads them).
        const limit = o.kind === "failed" && (o.failure === "quota" || o.failure === "rate_limited" || !!readFreeLimit(String(o.reason ?? ""), Date.now()));
        out.push({ role: "system", text, turnEnd: true, usage: this.turnOf(this.usage()), raw: { kind: "turn_ended", outcome: o.kind, ...(o.kind === "failed" ? { failure: o.failure } : {}), ...(limit && "resetsAt" in o && o.resetsAt ? { resetsAt: o.resetsAt } : {}), ...(o.kind === "failed" && o.reason ? { reason: keepReason(String(o.reason)) } : {}), ...(o.kind === "failed" && typeof o.status === "number" ? { status: o.status } : {}), ...(o.kind === "failed" && this.errorNative ? { type: this.errorNative } : {}) } satisfies TurnEnded });
        this.errorNative = undefined;
        break;
      }
      case "exited":
        out.push({ role: "system", text: `harness exited${ev.code != null ? ` (code ${ev.code})` : ""}${ev.reason ? `: ${ev.reason}` : ""}`, raw: { kind: "exited" } });
        break;
      case "control_rejected":
        out.push({ role: "system", text: `${ev.action} rejected: ${ev.reason}`, raw: { kind: "control_rejected", code: ev.code } });
        break;
      case "input_dropped":
        out.push({ role: "system", text: `input dropped (${ev.reason})`, raw: { kind: "input_dropped", reason: ev.reason, ...(typeof ev.message === "string" ? { message: ev.message } : {}), ...(typeof ev.inputId === "string" && ev.inputId ? { inputId: ev.inputId } : {}) } });
        break;
      case "retry":
        out.push({ role: "system", text: `retry ${ev.attempt}${ev.reason ? `: ${ev.reason}` : ""}`, raw: { kind: "retry", ...(ev.reason ? { reason: keepReason(String(ev.reason)) } : {}) } });
        break;
      case "compaction_started":
        out.push({ role: "system", text: "compaction started", raw: { kind: "compaction_started", trigger: ev.trigger } });
        break;
      case "compaction_ended": {
        this.lastContext = undefined;
        // D288, D1255: the whole context's sizes, where the agent says them (OAR's tokensBefore, tokensAfter). Claude
        // Code's own `post_tokens` counts the kept messages alone (18k where the next call read 75k), so OAR leaves it
        // out and the first call after says the size (native, above).
        if (ev.outcome === "completed") this.sizeOwed = !ev.tokensAfter;
        const sizes = { ...(ev.tokensBefore ? { before: ev.tokensBefore } : {}), ...(ev.tokensAfter ? { after: ev.tokensAfter } : {}) };
        out.push({ role: "system", text: `compaction ${ev.outcome}`, raw: { kind: "compaction_ended", outcome: ev.outcome, trigger: ev.trigger, ...sizes } });
        break;
      }
      default:
        break; // model/effort/turn_started/etc. are lifecycle noise for the Log
    }
    return out;
  }

  /** D266: the background tasks the harness said it started and hasn't said ended. */
  backgroundLive(): number {
    let n = 0;
    for (const t of this.tasks.values()) if (t.shown && !t.ended) n++;
    return n;
  }

  /**
   * D1253: a subagent took a step: the job whose steps carry that path is alive. A step that belongs to none
   * known speaks for every subagent whose path the harness didn't say (all of them, when it said each): one
   * of them moves, and which can't be told.
   */
  private life(path: readonly string[]): HarnessEvent[] {
    const agents = [...this.tasks].filter(([, t]) => t.type === "agent");
    const its = agents.filter(([, t]) => t.path && t.path.every((p, i) => p === path[i]));
    const unsaid = agents.filter(([, t]) => !t.path);
    return this.alive((its.length ? its : unsaid.length ? unsaid : agents).map(([id]) => id));
  }

  private alive(ids: string[]): HarnessEvent[] {
    const now = Date.now();
    const jobs = ids.filter((id) => ((t) => t?.shown && !t.ended && now - (t.beat ?? 0) >= LIFE_EVERY_MS)(this.tasks.get(id)));
    for (const id of jobs) this.tasks.get(id)!.beat = now;
    return jobs.length ? [{ role: "system", raw: { kind: "job_alive", jobs } }] : [];
  }

  /** A task_updated patch applied; true when the task is to be shown now. */
  private taskUpdated(ev: OarEventLike): boolean {
    const task = this.tasks.get(String(ev.taskId ?? ""));
    if (!task) return false;
    if (typeof ev.description === "string" && ev.description) task.description ??= ev.description;
    if (ev.background === true) task.background = true;
    if (ev.childAgentPath?.length) task.path = ev.childAgentPath;
    // A Codex subagent given more work after it completed (OAR: a later task_updated says so).
    if (task.ended && ev.status === "running") {
      task.ended = false;
      task.shown = false;
      return !task.ambient;
    }
    return !task.ended && !task.shown && task.background && !task.ambient;
  }

  private show(id: string, task: HarnessTask, out: HarnessEvent[]) {
    if (task.ambient || task.shown || task.ended) return; // ambient: the harness's own upkeep (OAR)
    task.shown = true;
    out.push(this.bgEvent(id, task, "started"));
  }

  private bgEvent(id: string, task: HarnessTask, act: BackgroundAct, said: BackgroundSaid = {}): HarnessEvent {
    const what = taskWords(task.description);
    const text = { started: "running in the background", ended: "finished in the background", stopped: "stopped in the background", failed: "failed in the background" }[act];
    const stop = act === "started" && this.opts.canStop && !task.call;
    return { role: "system", text: what ? `${text}: ${what}` : text, raw: { kind: "background", background: { id, act, type: task.type, ...(task.tool ? { tool: task.tool } : {}), ...(what ? { what } : {}), ...said, ...(stop ? { stop: true } : {}) } } };
  }

  /** Flush buffered text (e.g. on stream end). */
  flush(): HarnessEvent[] {
    const out: HarnessEvent[] = [];
    this.flushText(out);
    return out;
  }

  private flushText(out: HarnessEvent[]) {
    const heads = thinkingHeadings(this.thought);
    this.thought = "";
    if (heads.length) out.push({ role: "assistant", thinking: heads });
    const text = stripThinking(this.text);
    if (text.trim()) out.push({ role: "assistant", text });
    this.text = "";
  }
}

/**
 * The headings of a stretch of thinking (Codex's reasoning summaries open each part with a bold
 * line: "**Opening App Store Connect**"); a markdown heading counts too. Its body is never kept:
 * the opened task shows the headings alone (D127). At most three, each once.
 */
export function thinkingHeadings(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    const m = /^\s*\*\*([^*\n]{2,120}?)\*\*\s*$/.exec(line) ?? /^\s*#{1,4}\s+(.{2,120}?)\s*#*\s*$/.exec(line);
    const h = m?.[1]?.trim().replace(/[:：]$/, "");
    if (h && !out.includes(h)) out.push(h);
    if (out.length === 3) break;
  }
  return out;
}

/**
 * Reasoning some models write into the reply itself (MiniMax through pi: "…</think>\n\nNo."),
 * which the harness does not separate when the model is not marked as reasoning. It never
 * reaches the user. A block with no opening tag runs from the start of the text.
 */
export function stripThinking(text: string): string {
  let t = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  const close = t.indexOf("</think>");
  if (close >= 0) t = t.slice(close + "</think>".length);
  if (t !== text) t = t.replace(/^\s+/, "");
  return t;
}

function toolOutputText(content: readonly any[] | undefined): string | undefined {
  if (!content || content.length === 0) return undefined;
  return content
    .map((p) => (p.type === "text" ? p.text : p.type === "image" ? `[image ${p.mediaType}]` : JSON.stringify(p.value)))
    .join("\n");
}
