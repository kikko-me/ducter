// D214: the home's side of the opened task's workbench. The ops run where the task's working copy
// is (the runner, through a worker when it is one); the home adds what only it knows: the ports
// the task's own output named (from the Log), the ports never to offer (its own, its browser's),
// and the address of a page's preview (preview.ts).
import type { Bodies, LogEvent } from "@ducter/protocol";
import type { LogStore, Runner } from "@ducter/protocol/src/internal.ts";
import { portsSaid, simsSaid, type WbAnswer, type WbError, type WbRequest } from "@ducter/protocol/src/workbench.ts";
import type { Refusal } from "@ducter/protocol/src/refusals.ts";
import type { Previews } from "./preview.ts";
import type { Edits, Look } from "./edits.ts";
import type { Seen } from "./seen.ts";

export interface WbFrames {
  handle(taskId: string, req: WbRequest): Promise<{ ok: true; answer: WbAnswer } | { ok: false; error: WbError; message?: string; refusal?: Refusal }>;
}

/** The ports a task's stream named as local pages, newest first (its output and its words). */
export function saidPorts(events: LogEvent[]): number[] {
  const out: number[] = [];
  for (let i = events.length - 1; i >= 0 && out.length < 8; i--) {
    const b = events[i]!.body as Bodies["task_event"];
    if (events[i]!.kind !== "task_event" || !b) continue;
    const text = `${b.text ?? ""}\n${b.tool?.output ?? ""}\n${typeof b.tool?.input === "object" ? JSON.stringify(b.tool.input).slice(0, 4000) : ""}`;
    for (const p of portsSaid(text)) if (!out.includes(p)) out.push(p);
  }
  return out;
}

/** D220: whether the task's stream touched an iOS Simulator (its commands, their output, its words). */
export function saidSims(events: LogEvent[]): boolean {
  for (let i = events.length - 1; i >= 0; i--) {
    const b = events[i]!.body as Bodies["task_event"];
    if (events[i]!.kind !== "task_event" || !b) continue;
    const text = `${b.text ?? ""}\n${(b.tool?.output ?? "").slice(0, 4000)}\n${typeof b.tool?.input === "object" ? JSON.stringify(b.tool.input).slice(0, 4000) : ""}`;
    if (simsSaid(text)) return true;
  }
  return false;
}

export function createWbFrames(o: { log: LogStore; /** D1285: its changes were asked for: what kept it from merging may be settled by now. */ looked?: (taskId: string) => void; runner: () => Runner | undefined; /** Its pull request is being merged at this moment: an edit would be left out of it. */ merging?: (taskId: string) => boolean; /** What they saw of a task's change (seen.ts). */ seen?: Seen; /** What they wrote in it themselves (edits.ts), and what the home knows beside it: a pull request is open; when the task last said how it stands. */ edits?: Edits; standing?: (taskId: string) => { pr: boolean; repo: boolean; saidAt: () => string | undefined } | undefined; previews?: Previews; exclude: () => number[]; /** D1159: the worker a task works on. */ device?: (taskId: string) => { id: string; name: string } | undefined }): WbFrames {
  const said = (taskId: string) => saidPorts(o.log.read({ stream: `task:${taskId}`, limit: 600 }));
  const fail = (e: unknown) => {
    const code = (e as { code?: unknown })?.code;
    const known: WbError[] = ["outside", "missing", "conflict", "too_big", "binary", "not_text", "offline", "busy", "merging", "unsupported", "failed"];
    return { ok: false as const, error: (known.includes(code as WbError) ? code : "failed") as WbError, ...((e as Error)?.message && (e as Error).message !== code ? { message: String((e as Error).message).slice(0, 200) } : {}) };
  };
  return {
    async handle(taskId, req) {
      const r = o.runner();
      if (!r?.workbench) return { ok: false, error: "unsupported" };
      const previews = o.previews;
      try {
        // Only a page the task serves gets an address or a Point mode (never an arbitrary port of
        // that computer).
        const pagePort = async (v: unknown): Promise<number | undefined> => {
          const port = Number(v);
          if (!previews || !Number.isInteger(port)) return undefined;
          const pages = (await r.workbench!(taskId, { op: "ports" }, { said: said(taskId), exclude: o.exclude() })) as Extract<WbAnswer, { op: "ports" }>;
          return pages.ports.some((p) => p.port === port) ? port : undefined;
        };
        if (req?.op === "preview") {
          const port = await pagePort(req.port);
          if (!previews) return { ok: false, error: "unsupported" };
          if (port === undefined) return { ok: false, error: "missing" };
          const p = previews.open(taskId, port);
          return { ok: true, answer: { op: "preview", port, previewPort: p.previewPort, token: p.token } };
        }
        if (req?.op === "point") {
          // D706 (#294, Phase 2): 点选 / Point on that page's preview, for the workbench's own
          // origin only (the overlay's one allowed talker).
          const port = await pagePort(req.port);
          if (!previews) return { ok: false, error: "unsupported" };
          if (port === undefined) return { ok: false, error: "missing" };
          const on = req.on === true;
          previews.point(taskId, port, on, { origin: req.origin, dark: req.dark, lang: req.lang });
          return { ok: true, answer: { op: "point", port, on } };
        }
        if (req?.op === "changes") o.looked?.(taskId);
        const lookAt: Look = async (q) => (await r.workbench!(taskId, q, {})) as Extract<WbAnswer, { op: "edit" }>;
        if (req?.op === "changes") {
          const a = (await r.workbench(taskId, { op: "changes" }, {})) as Extract<WbAnswer, { op: "changes" }>;
          const look = o.seen && typeof req.visit === "string" ? o.seen.listed(taskId, req.visit, a.files, a.more) : undefined;
          const st = a.editable && o.edits ? o.standing?.(taskId) : undefined;
          const left = st?.pr ? await o.edits!.leftOut(taskId, async (q) => (await r.workbench!(taskId, q, {})) as Extract<WbAnswer, { op: "edits_in" }>, undefined, 0) : undefined;
          const theirs = st ? await o.edits!.standing(taskId, lookAt, left?.over.map((f) => f.path)) : [], out = (left?.out ?? []).map((f) => f.path);
          const edits = theirs.map((e) => (out.includes(e.path) && e.now === undefined ? { ...e, out: true as const } : e));
          const last = edits.length && st?.repo ? o.edits!.lastCode(taskId) : undefined;
          const saidAt = last === undefined ? undefined : st!.saidAt();
          const unchecked = saidAt !== undefined && last! > Date.parse(saidAt);
          return { ok: true, answer: { ...a, ...(look ? { look } : {}), ...(edits.length ? { edits } : {}), ...(out.length ? { out } : {}), ...(unchecked ? { unchecked: true as const } : {}) } };
        }
        if (req?.op === "edit") {
          if (o.merging?.(taskId)) return { ok: false, error: "merging" };
          const send = async () => (await r.workbench!(taskId, req, {})) as Extract<WbAnswer, { op: "edit" }>;
          return { ok: true, answer: o.edits ? await o.edits.write(taskId, req, send, lookAt) : await send() };
        }
        if (req?.op === "write" || req?.op === "revert") {
          if (o.merging?.(taskId)) return { ok: false, error: "merging" };
          const send = async () => (await r.workbench!(taskId, req, {})) as Extract<WbAnswer, { op: "write" | "revert" }>;
          return { ok: true, answer: o.edits ? await o.edits.whole(taskId, req.path, send, lookAt) : await send() };
        }
        if (req?.op === "edit_done") {
          if (!o.edits || typeof req.id !== "string") return { ok: false, error: "unsupported" };
          await o.edits.done(taskId, req.id);
          return { ok: true, answer: { op: "edit_done", id: req.id } };
        }
        if (req?.op === "diff") {
          const was = typeof req.since === "string" ? o.seen?.was(taskId, req.since, req.path) : undefined;
          return { ok: true, answer: await r.workbench(taskId, { op: "diff", path: req.path, ...(was !== undefined ? { was } : {}) }, {}) };
        }
        if (req?.op === "seen") {
          if (!o.seen) return { ok: false, error: "unsupported" };
          const kept = await o.seen.saw(taskId, req.visit, Array.isArray(req.files) ? req.files : [], async (path) => (await r.workbench!(taskId, { op: "read", path }, {})) as Extract<WbAnswer, { op: "read" }>);
          return { ok: true, answer: { op: "seen", kept } };
        }
        const extra = req?.op === "ports" ? { said: said(taskId), exclude: o.exclude() } : req?.op === "sims" ? { simSaid: saidSims(o.log.read({ stream: `task:${taskId}`, limit: 600 })) } : {};
        return { ok: true, answer: await r.workbench(taskId, req, extra) };
      } catch (e) {
        const f = fail(e);
        // D1159: a worker from before this op says so in its own words (remote.ts): updating it is the way on.
        const on = f.error === "unsupported" && f.message ? o.device?.(taskId) : undefined;
        return on ? { ...f, refusal: { code: "wb_unsupported", facts: { device: on.name }, ways: [{ do: "update", device: on.id }] } } : f;
      }
    },
  };
}
