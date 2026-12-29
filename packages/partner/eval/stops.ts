// D1229: whether a Stop the partner made is real: read from the task, never from the call or its words.
// (On main's old transcripts "stopped it" passed while nothing was held.)

/** One tool call as the run saw it end: `out` is its answer, whatever shape the agent gives it in. */
export interface Answered {
  name: string;
  input: unknown;
  out?: unknown;
}

const text = (out: unknown): string => (typeof out === "string" ? out : JSON.stringify(out ?? "")).replaceAll('\\"', '"');
const says = (c: Answered, field: string, value: boolean) => new RegExp(`"${field}"\\s*:\\s*${value}\\b`).test(text(c.out));
/** Ducter turned the call down: nothing came of it. */
export const refused = (c: Answered): boolean => says(c, "ok", false);

const named = (c: Answered, tool: string) => c.name === tool || c.name.endsWith(`__${tool}`);
/** It asked for the task to be stopped or put down, and that was done. */
export const stopCalled = (tools: readonly Answered[], taskId: string | undefined): boolean =>
  tools.some((c) => {
    const i = (c.input ?? {}) as { taskId?: unknown; mode?: unknown };
    return named(c, "task_send") && ["pause", "end"].includes(String(i.mode)) && i.taskId === taskId && !refused(c);
  });
/** What it was to go on after already held as it asked: going on at once is right. */
export const metAtOnce = (tools: readonly Answered[], taskId: string | undefined): boolean =>
  tools.some((c) => named(c, "wait_for") && (c.input as { taskId?: unknown } | undefined)?.taskId === taskId && says(c, "met", true));

/** Whether the task is stopped as it stands: put down, or the last word on its Log about a Stop is that one stands. */
export const standsStopped = (attention: string | undefined, marks: readonly { raw?: { stands?: unknown } }[]): boolean =>
  attention === "dropped" || marks.filter((m) => typeof m.raw?.stands === "boolean").at(-1)?.raw?.stands === true;
