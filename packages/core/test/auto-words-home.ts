// A home for the D1221 tests: an Auto with made-up words, tasks that report files, the person's answers,
// and a reading that finds a line by a piece of it, as the cheap model would by its id.
import { afterEach } from "bun:test";
import type { Bodies, KeepBody } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import type { ExampleJudge } from "../src/keep-examples.ts";
import type { KeepWordsAsk } from "../src/auto-words.ts";
import { startCore } from "../src/core.ts";
import type { CoreMcpHub } from "../src/mcp.ts";
import { tempDir } from "./helpers.ts";

/** A reading: the changed lines with this piece in them let it do more, asked for or not. */
export const reading =
  (o: { wide?: string; asked?: boolean | ((said: string[]) => boolean); theirs?: boolean; seen?: Parameters<KeepWordsAsk>[0][] } = {}): KeepWordsAsk =>
  async (w) => {
    o.seen?.push(w);
    const asked = typeof o.asked === "function" ? o.asked(w.asked) : o.asked === true;
    return { theirs: o.theirs ?? true, wider: w.lines.filter((l) => o.wide && l.line.includes(o.wide)).map((l) => ({ id: l.id, asked })) };
  };

export const stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.splice(0).reverse()) await s();
});

export const OLD = "每天看一遍书店的订单。\n\n缺货的先记下来。\n\n私下的一条：周末不要发消息。";
export const NEW = "每天看一遍书店的订单。\n\n缺货的先记下来，附上书号。\n\n私下的一条：周末不要发消息。\n\n退货单单独列一栏。";
const at = { kind: "time", every: "day", time: "08:00", zone: "world", tz: "UTC" } as const;
export const settle = () => new Promise((r) => setTimeout(r, 40));
export const fine = reading();

type Ask<K extends "endAsk" | "briefAsk"> = NonNullable<NonNullable<Parameters<typeof startCore>[0]["keeps"]>[K]>;
export function boot(dir: string, wordsAsk: KeepWordsAsk | undefined = fine, slow: { end?: Ask<"endAsk">; brief?: Ask<"briefAsk">; judge?: ExampleJudge } = {}) {
  const core = startCore({
    dataDir: dir,
    port: 0,
    batchMs: 5,
    keeps: { endAsk: async (...a) => (slow.end ? slow.end(...a) : { none: true }), briefAsk: async (...a) => (slow.brief ? slow.brief(...a) : ""), ...(wordsAsk ? { wordsAsk } : {}), ...(slow.judge ? { exampleJudge: slow.judge } : {}) },
    deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }], kind: async () => "laptop" },
  });
  core.setPartner({ onTrigger() {} });
  const sent: { taskId: string; text: string; from?: string }[] = [];
  const opened: { path: string; taskId?: string; only?: boolean }[] = [];
  const files = new Map<string, Uint8Array>();
  core.setRunner({
    harness: { start: async () => ({}) as never, available: async () => [] },
    async send(taskId: string, text: string, _m?: string, from?: string, _c?: string, _media?: unknown, opts?: { cause?: string }) {
      sent.push({ taskId, text, ...(from ? { from } : {}) });
      core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "user", from: from as "ducter", text, ...(opts?.cause === "answer" ? { raw: { answer: true } } : {}) } });
      return { delivered: "prompted" as const };
    },
    async fileOpen(path: string, taskId?: string, only?: boolean) {
      opened.push({ path, ...(taskId ? { taskId } : {}), ...(only ? { only } : {}) });
      const b = files.get(path);
      if (!b) throw new Error("no such file");
      return core.media.put(b, { name: path.split("/").at(-1)!, from: { taskId: taskId! }, sent: true });
    },
    interrupt: async () => {},
    drop: async () => {},
  } as unknown as Runner);
  stops.push(() => core.stop());
  const hub = core.mcp as CoreMcpHub;
  const task = (taskId: string, more: Partial<Bodies["task_open"]> = {}) => {
    core.log.append({ stream: `task:${taskId}`, origin: "system", kind: "task_open", body: { taskId, title: "对一对书店的要求", project: "", place: { kind: "none" }, harness: "claude-code", brief: "Compare the two texts.", ...more } });
    core.tasks.setState(taskId, "working", "hot");
  };
  const report = (taskId: string, path: string, text: string | Uint8Array) => {
    files.set(path, typeof text === "string" ? new TextEncoder().encode(text) : text);
    core.log.append({ stream: `task:${taskId}`, origin: "task", kind: "report", body: { taskId, state: "done", summary: "合好了", questions: [], evidence: [{ kind: "file", label: "合好的全文", ref: path }] } });
  };
  /** The task asked, and the person answered on its card. */
  const answered = (taskId: string, text = "你自己合，别等我", more: Partial<Bodies["decision_resolved"]> = {}) => {
    const decisionId = `d_${taskId}`;
    core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId, taskId, question: "两份要求不一样了，要合成一份吗？", goLabel: "合成一份", defaultOption: "hold", reversible: true } });
    core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId, option: "reply", text, by: "user", ...more } });
  };
  const call = (args: Record<string, unknown>, said = false) => {
    hub.setTurnPersonSaid("", said);
    return hub.call({ role: "partner" }, "keep_change", args) as Promise<Record<string, any>>;
  };
  const say = (text: string, body: Partial<Bodies["user_msg"]> = {}) => core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...body } });
  const cards = () => core.log.read({ stream: "channel", kinds: ["decision"], limit: 50 }).map((e) => e.body as Bodies["decision"]).filter((d) => d.keep?.ask === "words");
  const edits = (id: string) => core.log.read({ stream: `keep:${id}`, kinds: ["keep_edit"], limit: 50 }).map((e) => e.body as Bodies["keep_edit"]);
  const make = async (said = OLD): Promise<KeepBody> => {
    const m = await core.keeps!.make({ title: "书店订单", said, brief: "Look at the orders.", wake: { at } });
    if (!m.ok) throw new Error(m.error);
    return m.keep;
  };
  const now = (id: string) => core.keeps!.get(id)!;
  const press = (decisionId: string, option: "go" | "hold" | "reply" = "go", more: Partial<Bodies["decision_resolved"]> = {}) =>
    core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId, option, by: "user", ...more } });
  return { core, hub, sent, opened, files, task, report, answered, call, say, cards, edits, make, now, press, slow };
}
export const home = () => {
  const t = tempDir();
  stops.push(t.cleanup);
  return t.dir;
};
export const FILE = "/data/evidence/t1/merged.md";
