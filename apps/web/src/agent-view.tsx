// D813: 打开子 agent 的对话 / a subagent's own conversation, standing in its task's place when
// its tray row is opened: what the task's agent asked it, its steps folded as the task's own are, its
// words and its result. Read only; read from the record its harness keeps on the task's computer (a
// `wb` op `agent`, never the Log), asked again every 1.5 s while it runs. Built from the transcript the
// task uses (WhatItDid over a pseudo task of its events): no new look. Back, Esc or its back row
// return to the task. The Mac's views/agentview.go.
import type { BgJob, LogEvent, TaskCard } from "@ducter/protocol";
import { AGENT_POLL_MS, agentKey, type AgentRead } from "@ducter/protocol/src/subagent.ts";
import type { WbError } from "@ducter/protocol/src/workbench.ts";
import { blocksOf } from "@ducter/protocol/src/transcript.ts";
import { useEffect } from "preact/hooks";
import { A } from "./app.ts";
import { BackRow, Tag } from "./controls.tsx";
import { harnessName } from "./format.ts";
import { harnessOf, type Task } from "./store.ts";
import { bgSpan, bgState } from "./bg-tray.tsx";
import { safe, StepMark, stateTone, WhatItDid } from "./transcript.tsx";
import { backName } from "./task-name.tsx";
import { ask } from "./workbench-ask.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** One subagent's conversation as read so far. */
interface Conv {
  size?: number;
  events: LogEvent[];
  cut?: number;
  error?: WbError;
  loaded: boolean;
  /** The pseudo task the transcript draws (kept while its events stay the same: its caches key by it). */
  task?: Task;
  asking?: boolean;
  /** The job's state when it was last read (a finished one is read once more, whole). */
  ran?: boolean;
}
const convs = new Map<string, Conv>();
const convOf = (taskId: string, job: string): Conv => {
  const k = agentKey(taskId, job);
  let c = convs.get(k);
  if (!c) convs.set(k, (c = { events: [], loaded: false }));
  return c;
};

/** Ask once: the whole record, or (while it runs) only whether it grew. */
export async function readConv(taskId: string, job: BgJob): Promise<void> {
  const c = convOf(taskId, job.id);
  if (c.asking) return;
  const running = job.state === "running";
  // A job that just ended is read whole once, so a call it left open is said.
  const fresh = !c.loaded || (c.ran === true && !running);
  c.asking = true;
  try {
    const a = (await ask(taskId, { op: "agent", job: job.id, running, ...(!fresh && c.size !== undefined ? { size: c.size } : {}) })) as AgentRead;
    c.error = undefined;
    c.ran = running;
    c.size = a.size;
    if (!a.same) {
      c.events = a.events ?? [];
      c.cut = a.cut;
      c.task = undefined;
    }
  } catch (e) {
    c.error = (e as { error?: WbError }).error ?? "failed";
  } finally {
    c.loaded = true;
    c.asking = false;
    A.changed();
  }
}

/** The pseudo task its transcript is drawn from: the parent's card (who, where, whose look), its own events and state. */
function convTask(parent: Task, job: BgJob, c: Conv): Task {
  const running = job.state === "running";
  const attention = running ? "working" : job.state === "done" ? "done" : job.state === "failed" ? "failed" : "done";
  if (c.task && c.task.state?.attention === attention) return c.task;
  const id = agentKey(parent.id, job.id);
  const card = parent.card ? ({ ...parent.card, taskId: id, attention, background: undefined, truth: undefined, handoff: undefined } as TaskCard) : undefined;
  c.task = {
    id,
    checkpoints: [],
    evidence: [],
    events: c.events,
    seqs: new Set(c.events.map((e) => e.seq)),
    historyLoaded: true,
    sends: [],
    spans: [],
    version: (c.task?.version ?? 0) + 1,
    state: { taskId: id, attention, residency: running ? "hot" : "cold" } as Task["state"],
    ...(card ? { card } : {}),
  } as Task;
  return c.task;
}

/** A size in the words a person reads (2.4 MB). */
const mb = (n: number) => (n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** The subagent's state in a few words: 在做，3 分 / 做完了，用了 4 分 / 已停止，用了 2 分. */
export function agentStateWords(j: BgJob, now = Date.now()): string {
  if (j.state === "running") return t("agent.running", bgSpan(now - Date.parse(j.at)));
  const ran = j.endedAt ? Date.parse(j.endedAt) - Date.parse(j.at) : NaN;
  const span = Number.isFinite(ran) ? bgSpan(ran) : "";
  if (j.state === "done") return span ? t("agent.done", span) : t("bg.st.done");
  return span ? t("agent.ended", bgState(j), span) : bgState(j);
}

/** The conversation itself, in the task page's place: its back row, its head, its turns. */
export function AgentPage({ task, job }: { task: Task; job: BgJob }) {
  const c = convOf(task.id, job.id);
  const running = job.state === "running";
  useEffect(() => {
    void readConv(task.id, job);
    if (!running) return;
    const h = setInterval(() => void readConv(task.id, job), AGENT_POLL_MS);
    return () => clearInterval(h);
  }, [task.id, job.id, running]);
  // Esc (and a phone's Back, which says Esc to the layer on top) goes back to the task.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const el = document.activeElement;
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return;
      e.preventDefault();
      A.closeAgent();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);
  const sub = convTask(task, job, c);
  const blocks = blocksOf(harnessOf(task), c.events, running);
  const who = harnessName(harnessOf(task));
  const parent = backName(task) || t("task.unknown");
  const title = job.title || t("bg.untitled.agent");
  const tone = stateTone(running ? "working" : job.state === "done" ? "done" : job.state === "failed" ? "failed" : "");
  return (
    <div class="agent-page" data-job={job.id}>
      <BackRow label={t("agent.back", parent)} onClick={() => A.closeAgent()} />
      <div class="task-head agent-head">
        <span class="face agent-mark" role="img" aria-label={t("bg.kind.agent")}>
          <StepMark k="delegated" />
        </span>
        <div class="head-words">
          <h1 title={safe(title)}>{safe(title)}</h1>
          <div class={`standing st-${running ? "working" : job.state}`}>
            <span class="st-line">
              <Tag text={agentStateWords(job)} tone={tone} />
            </span>
            <span class="st-facts">
              <span class="who">{t("bg.kind.agent")}</span>
            </span>
          </div>
        </div>
      </div>
      {c.cut ? <p class="agent-note">{t("agent.cut", mb(c.cut))}</p> : null}
      {!c.loaded ? (
        <div class="agent-wait" role="status">
          <span class="spin sm" aria-hidden="true" />
          <span>{t("agent.loading")}</span>
        </div>
      ) : c.error && !c.events.length ? (
        <p class="agent-note" role="status">
          {c.error === "missing" ? t("agent.missing", who) : t(`wb.err.${c.error}`)}
        </p>
      ) : !c.events.length ? (
        <p class="agent-note" role="status">
          {t("agent.empty")}
        </p>
      ) : (
        <WhatItDid task={sub} blocks={blocks} />
      )}
    </div>
  );
}

/** Its foot, where the task's composer stands: read only, said once. */
export function AgentFoot() {
  return (
    // In the composer's dock, so it keeps the composer's measure and padding at every width.
    <div class="bg-dock agent-dock">
      <p class="agent-foot" role="note">
        {t("agent.readonly")}
      </p>
    </div>
  );
}

/** The pseudo task drawn now, when a subagent's conversation is open (its Show all reads it). */
export function openAgentTask(): Task | undefined {
  const v = A.agentView;
  if (!v) return undefined;
  return convs.get(agentKey(v.taskId, v.job))?.task;
}

/** For tests: forget what was read. */
export function forgetConvs() {
  convs.clear();
}
