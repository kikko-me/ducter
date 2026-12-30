// The agents' sessions on one computer: opened, spoken to, stopped and closed by key, their events
// sent out as frames. Split from worker-host.ts (D1100 phase 2, design/link.md "The holder") so the
// process that holds sessions needs nothing else a computer does for the home.
import { isNotNow, NO_SESSION, SessionGoneError, spanText, stepsText, type HarnessEvent, type HarnessPort, type HarnessSession, type OwnCommands, type SessionSpec } from "@ducter/protocol/src/internal.ts";
import type { AcpSession } from "./acp.ts";
import { startBefore, startDeadlineMs } from "./open-wait.ts";
import { isSlowStart } from "@ducter/protocol/src/start-again.ts";
import { pressureNow } from "@ducter/protocol/src/pressure.ts";
import { basename, join } from "node:path";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

export interface SessionHostOptions {
  dataDir: string; // the computer's own ~/.ducter (worktrees, scratch)
  harness: HarnessPort;
  /** The main's http(s) base as this worker reaches it, e.g. https://ducter.example.com */
  mainBase: string;
  deviceToken: string;
  /** D1100: the address here where a session's agent reaches Ducter's tools (tools-door.ts); absent, the home's own. */
  toolsBase?: string;
  /** D1103: the home is this computer: only Ducter's own address is another one here, everything else on it stays as it is. */
  here?: boolean;
  /** D1100: the last number of a session's journal here, while it is kept (session-link.ts). */
  journalLast?(key: string): number | undefined;
  send(frame: object): void;
  /** D539: the keys Ducter keeps on this computer (key-shelf.ts): its ops, a session's keyRefs, and what a task's events never carry up. */
  keys?: import("@ducter/protocol/src/key-shelf.ts").KeyShelf;
  /** D994: a line for this computer's own log (the worker's stamped stdout); none in tests unless given. */
  log?(line: string): void;
  /** Test seam: the clock a start's own steps are measured with (default performance.now). */
  now?(): number;
  /**
   * Test seam: how long a start here may take before this computer gives it up itself, in ms
   * (default: the home's own wait less a margin, startDeadlineMs in open-wait.ts).
   */
  startDeadlineMs?(spec: SessionSpec): number;
}

export interface SessionHost {
  /** start · attach · send · interrupt · stopBackground · tune · compact · close, by a session's key. */
  ops: Record<"start" | "attach" | "send" | "interrupt" | "stopBackground" | "tune" | "compact" | "close", (a: any) => Promise<unknown>>;
  closeAll(): Promise<void>;
  closeIdle(): Promise<number>;
  closeOne(key: string): Promise<void>;
  count(): number;
  held(): string[];
  turning(): number;
  turningOn(harness: string): number;
  /** D1159: a session works, or opens, in this folder now. */
  workingIn(cwd: string): Promise<boolean>;
}

/** D1103: on the home itself only Ducter's own tools go through the door; the person's Mem and their own servers on this computer are where they were. */
export function toolsThroughDoor(spec: SessionSpec, mainBase: string, toolsBase: string): SessionSpec {
  const main = new URL(mainBase).port;
  return {
    ...spec,
    mcp: spec.mcp.map((m) => {
      if (!("url" in m) || !URL.canParse(m.url)) return m;
      const u = new URL(m.url);
      return /^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname) && u.port === main ? { ...m, url: toolsBase + u.pathname + u.search } : m;
    }),
  };
}

/** Main's loopback MCP URL → the main's address as seen from here, plus the device token. */
export function rewriteMcp(spec: SessionSpec, mainBase: string, deviceToken: string, toolsBase?: string): SessionSpec {
  const base = mainBase.replace(/\/+$/, "");
  // D393: Mem carried from the home: its relay and its plugin's copy, on the main's address. They
  // carry their own per-task key (never the device token: a sandbox here must not hold that).
  const home = (raw: string) => {
    try {
      const u = new URL(raw);
      return /^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname) ? base + u.pathname + u.search : raw;
    } catch {
      return raw;
    }
  };
  const env = spec.env?.NMEM_API_URL ? { ...spec.env, NMEM_API_URL: home(spec.env.NMEM_API_URL) } : spec.env;
  return {
    ...spec,
    ...(env ? { env } : {}),
    ...(spec.pluginUrls ? { pluginUrls: spec.pluginUrls.map(home) } : {}),
    mcp: spec.mcp.map((m) => {
      if (!("url" in m)) return m;
      let u: URL;
      try {
        u = new URL(m.url);
      } catch {
        return m;
      }
      if (!/^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname)) return m;
      if (toolsBase) return { ...m, url: toolsBase + u.pathname + u.search };
      return { ...m, url: base + u.pathname + u.search, headers: { ...m.headers, "X-Ducter-Device": deviceToken } };
    }),
  };
}

/** HarnessEvent.raw can hold anything; keep what the runner reads, and only if it's JSON-safe. */
function wireEvent(ev: HarnessEvent): HarnessEvent {
  if (ev.raw === undefined) return ev;
  try {
    JSON.stringify(ev.raw);
    return ev;
  } catch {
    const r = ev.raw as { kind?: unknown; outcome?: unknown };
    return { ...ev, raw: { kind: r?.kind, outcome: r?.outcome } };
  }
}

export function createSessionHost(o: SessionHostOptions): SessionHost {
  const now = o.now ?? (() => performance.now());
  const sessions = new Map<string, HarnessSession>();
  const closing = new Map<string, Promise<void>>();
  const harnessOf = new Map<string, string>(); // session key -> its AI agent (D156)
  const cwdOf = new WeakMap<HarnessSession, string>(); // the folder each works in
  const opening = new Set<{ cwd: string }>();
  /** D206: a picture the home sent with a message, kept in <dataDir>/media-in under its own name. */
  const keepPicture = (i: { name?: unknown; mediaType?: unknown; data?: unknown }) => {
    const name = basename(String(i.name ?? "")).replace(/[^A-Za-z0-9._-]/g, "") || "picture";
    const dir = join(o.dataDir, "media-in");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const path = join(dir, name);
    if (!existsSync(path)) writeFileSync(path, Buffer.from(String(i.data ?? ""), "base64"), { mode: 0o600 });
    return { path, mediaType: String(i.mediaType ?? "image/png") };
  };
  /**
   * D259: a file the user sent, kept here under its own name (one folder per file on the home), and
   * the text's mention of the home's path turned into this worker's.
   */
  const keepFiles = (text: string, files: unknown): string => {
    if (!Array.isArray(files)) return text;
    for (const f of files as { name?: unknown; home?: unknown; data?: unknown }[]) {
      const home = String(f.home ?? "");
      const name = basename(String(f.name ?? "").replace(/\\/g, "/")).replace(/[\u0000-\u001f:]/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";
      const slot = basename(home.slice(0, home.length - basename(home).length - 1)).replace(/[^A-Za-z0-9_-]/g, "") || "f";
      const dir = join(o.dataDir, "media-in", "files", slot);
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      const path = join(dir, name);
      if (!existsSync(path)) writeFileSync(path, Buffer.from(String(f.data ?? ""), "base64"), { mode: 0o600 });
      if (home) text = text.split(home).join(path);
    }
    return text;
  };
  const busyOf = (s: HarnessSession) => {
    try {
      return Boolean(s.busy());
    } catch {
      return false;
    }
  };
  const idOf = (s: HarnessSession) => {
    try {
      return s.id || undefined;
    } catch {
      return undefined;
    }
  };

  /**
   * D1155: a home from before it (a Mac's app updates before its home) has no list of its own for words
   * that can't go into the turn that runs: it asks for them to be queued, or steers into a turn just over,
   * and counts on them arriving. They wait here, each its own next turn as an agent's own queue did, and
   * after its Stop they go with the next words. A home from D1155 on says `keeps`, and hears "not now".
   */
  interface Kept { text: string; images?: Parameters<HarnessSession["send"]>[2]; inputId?: string }
  const kept = new Map<HarnessSession, { words: Kept[]; stopped?: boolean }>();
  const goesNext = (s: HarnessSession) => ((k) => !!k?.words.length && !k.stopped)(kept.get(s));
  const keep = (s: HarnessSession, w: Kept) => {
    const k = kept.get(s) ?? { words: [] };
    kept.set(s, k);
    k.words.push(w);
  };
  async function sayKept(key: string, s: HarnessSession) {
    if (busyOf(s) || !goesNext(s)) return;
    const k = kept.get(s)!;
    const w = k.words.shift()!;
    try {
      await s.send(w.text, "turn", w.images, undefined, w.inputId);
    } catch (err) {
      if (kept.get(s) === k && (isNotNow(err) || busyOf(s))) return void k.words.unshift(w); // a turn of its own began first
      unsaid(key, s, [w], err);
    }
  }
  const unsaid = (key: string, s: HarnessSession, words: Kept[], err: unknown) => {
    for (const w of words) o.send({ t: "ev", key, ev: hideKept({ role: "system", text: `delivery failed: ${String(err instanceof Error ? err.message : err).slice(0, 300)}. It didn't hear: ${w.text.slice(0, 500)}` }), busy: busyOf(s), sessionId: idOf(s) });
  };

  /**
   * D1165: what the session can do and what it says of itself, the same for a start and an attach.
   * `canCompact` is always said, so a home knows a computer from before it by its absence.
   */
  const facts = (s: HarnessSession) => {
    const own = ownOf(s);
    return {
      sessionId: idOf(s),
      canSteer: s.canSteer,
      canCompact: typeof s.compact === "function",
      ...(typeof s.stopBackground === "function" ? { canStop: true } : {}),
      ...(typeof s.tune === "function" ? { canTune: true } : {}),
      ...("onPermission" in s ? { asks: true, ...((p) => (p ? { perm: p } : {}))((s as AcpSession).pendingPermission()) } : {}),
      ...(own ? { own } : {}),
    };
  };
  /** The commands the agent itself announced (D769, D782), or nothing yet. */
  const ownOf = (s: HarnessSession): OwnCommands | undefined => {
    const commands = s.commands?.();
    const announced = s.announced?.();
    return commands || announced ? { ...(commands ? { commands } : {}), ...(announced ? { announced } : {}) } : undefined;
  };

  async function pump(key: string, s: HarnessSession) {
    let error: string | undefined;
    let said = "";
    /** With the first event after they changed. */
    const news = () => {
      const own = ownOf(s);
      const now = own ? JSON.stringify(own) : said;
      return now === said ? {} : ((said = now), { own });
    };
    try {
      for await (const ev of s.events()) {
        o.send({ t: "ev", key, ev: hideKept(wireEvent(ev)), busy: busyOf(s) || goesNext(s), sessionId: idOf(s), ...news() });
        if (ev.turnEnd) void sayKept(key, s);
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    unsaid(key, s, kept.get(s)?.words.splice(0) ?? [], "its session ended first");
    kept.delete(s);
    if (sessions.get(key) === s) sessions.delete(key);
    o.send({ t: "end", key, ...(error ? { error } : {}) });
  }

  /** D539: a key kept here that a task's command printed never leaves this computer in its events. */
  const hideKept = (ev: HarnessEvent): HarnessEvent => {
    const vs = (o.keys?.values() ?? []).filter((v) => v.length >= 6).map((v) => JSON.stringify(v).slice(1, -1));
    if (!vs.length) return ev;
    const raw = JSON.stringify(ev);
    if (!vs.some((v) => raw.includes(v))) return ev;
    let out = raw;
    for (const v of vs.sort((a, b) => b.length - a.length)) out = out.split(v).join("••••••");
    return JSON.parse(out) as HarnessEvent;
  };

  const need = (key: string) => {
    const s = sessions.get(key);
    if (!s) throw new SessionGoneError(NO_SESSION);
    return s;
  };

  const ops: SessionHost["ops"] = {
    async start(a) {
      // D539: the keys this task holds here go into its environment here; the home never sent a value.
      const spec = o.here && o.toolsBase ? toolsThroughDoor(a.spec, o.mainBase, o.toolsBase) : rewriteMcp(a.spec, o.mainBase, o.deviceToken, o.toolsBase);
      // D994: what this start did and how long each step took, in this computer's log and
      // back to the home with the answer (research/316: a 9-minute resume said nothing anywhere).
      const t0 = now();
      const what = `${String(a.spec?.harness ?? "?")}${a.spec?.resumeSessionId ? " resume" : ""}`;
      o.log?.(`session start (${what}) in ${String(a.spec?.cwd ?? "?")}`);
      let s: HarnessSession;
      const mine = { cwd: String(a.spec?.cwd ?? "") };
      opening.add(mine);
      try {
        s = await startBefore(o.harness.start(o.keys ? o.keys.withKeys(spec) : spec), (o.startDeadlineMs ?? startDeadlineMs)(spec), String(a.spec?.harness ?? "the agent"), (late) => {
          // The home was told this start took too long and carries on with a new session: one that
          // opens after all is closed here, never left running with no one listening (research/317 P3).
          o.log?.(`session start (${what}) opened after ${spanText(now() - t0)}, after this computer gave it up: closed`);
          void late.close().catch(() => {});
        });
      } catch (err) {
        // D1247: out of time says what this computer was short of; its words may hold a path, and add nothing.
        const slow = isSlowStart(err);
        const short = slow ? pressureNow() : undefined;
        o.log?.(`session start (${what}) failed after ${spanText(now() - t0)}: ${slow ? `it didn't start in time${short ? ` (${short})` : ""}` : String(err instanceof Error ? err.message : err).slice(0, 300)}`);
        throw err;
      } finally {
        opening.delete(mine);
      }
      const steps = s.openSteps ?? [];
      o.log?.(`session start (${what}) took ${spanText(now() - t0)}${steps.length ? `: ${stepsText(steps)}` : ""}`);
      sessions.set(a.key, s);
      cwdOf.set(s, mine.cwd);
      harnessOf.set(a.key, String(a.spec?.harness ?? ""));
      // D772: an ACP agent here asking for permission: up to the home, where the person decides.
      const asks = "onPermission" in s;
      if (asks) (s as AcpSession).onPermission((p) => o.send({ t: "perm", key: a.key, p }));
      // Answer first, then stream: the main registers its listener when the answer lands.
      setTimeout(() => void pump(a.key, s), 0);
      return { ...facts(s), ...(steps.length ? { steps } : {}) };
    },
    // D1100: a session the home knows from before it restarted: what it is now, or null when it is gone.
    // One that ended while nobody listened still has its last words in the journal.
    async attach(a) {
      const key = String(a.key ?? "");
      await closing.get(key); // the home before this one was closing it: gone, once it has
      const s = sessions.get(key);
      const last = o.journalLast?.(key);
      if (!s) return last ? { canSteer: false, canCompact: false, busy: false, last } : null;
      return { ...facts(s), busy: busyOf(s), last: last ?? 0, ...((await s.gone?.().catch(() => false)) ? { gone: true } : {}) };
    },
    async send(a) {
      const s = need(a.key);
      // D772: an open ACP permission request is what the person's words answer, as on the home.
      if ("pendingPermission" in s && (s as AcpSession).pendingPermission()) {
        // D1155: `taken` false: they were none of its options, the request is cancelled, and the words are still the home's to say.
        const text = String(a.text ?? "");
        const taken = await (s as AcpSession).answerPermission(text);
        if (!taken && a.keeps !== true) keep(s, { text });
        return { taken, busy: busyOf(s) || goesNext(s) };
      }
      // D206: pictures from the home, written here once (by their content-addressed name).
      const images = Array.isArray(a.images) ? a.images.map((i: { name?: unknown; mediaType?: unknown; data?: unknown }) => keepPicture(i)) : undefined;
      // D325: the steer's input id, so its echo matches by id there too (a main before it sends none).
      // D1155: up to which of its events here nothing can be from these words: a turn's own come after what
      // there was before it, a steer's after what there was as it was taken.
      const turn = a.mode !== "steer";
      const before = o.journalLast?.(a.key);
      const w: Kept = { text: keepFiles(a.text, a.files), ...(images?.length ? { images } : {}), ...(typeof a.inputId === "string" ? { inputId: a.inputId } : {}) };
      if (a.keeps !== true) {
        const k = kept.get(s);
        // The next words after a Stop: what waited goes with them, in the order given.
        if (k?.stopped) {
          kept.delete(s);
          w.text = [...k.words.map((x) => x.text), w.text].join("\n\n");
          const all = [...k.words.flatMap((x) => x.images ?? []), ...(w.images ?? [])];
          if (all.length) w.images = all;
        }
        const later = () => (keep(s, w), void sayKept(a.key, s), { busy: true });
        if (a.mode === "queue") return later();
        try {
          await s.send(w.text, a.mode, w.images, undefined, w.inputId);
        } catch (err) {
          if (isNotNow(err)) return later();
          if (k?.stopped) kept.set(s, k); // its sender hears of its own words only
          throw err;
        }
        return { busy: busyOf(s) };
      }
      const got = await s.send(w.text, a.mode, w.images, undefined, w.inputId);
      return { busy: busyOf(s), ...(Array.isArray(a.seqs) ? { took: a.seqs } : {}), ...(got?.behind ? { behind: got.behind } : {}), ...(o.journalLast ? { since: ((turn ? before : o.journalLast(a.key)) ?? 0) + (got?.behind ?? 0) } : {}) };
    },
    async interrupt(a) {
      const s = need(a.key);
      const k = kept.get(s);
      if (k?.words.length) k.stopped = true;
      await s.interrupt();
      return {};
    },
    // D1151: another model or effort between two turns, with the process kept.
    async tune(a) {
      const s = need(a.key);
      if (!s.tune) throw new Error("this agent can't change it in a running session");
      await s.tune({ ...(typeof a.model === "string" ? { model: a.model } : {}), ...(typeof a.effort === "string" ? { effort: a.effort } : {}) });
      return {};
    },
    // D282, D1165: the agent's own compaction, asked between two turns.
    async compact(a) {
      const s = need(a.key);
      if (!s.compact) throw new Error("this agent can't be asked to compact here");
      await s.compact();
      return { busy: busyOf(s) };
    },
    // D521: one background job of a session here, stopped by its agent's own stop.
    async stopBackground(a) {
      const s = need(a.key);
      if (!s.stopBackground) throw new Error("this agent can't stop one job by itself");
      await s.stopBackground(String(a.id ?? ""));
      return {};
    },
    async close(a) {
      const s = sessions.get(a.key);
      sessions.delete(a.key);
      if (s) closing.set(a.key, s.close().catch(() => {}).finally(() => closing.delete(a.key)));
      await closing.get(a.key); // asked twice: both hear it once its process has ended (D1161)
      return {};
    },
  };

  return {
    ops,
    async closeAll() {
      const all = [...sessions.values()];
      sessions.clear();
      await Promise.all(all.map((s) => s.close().catch(() => {})));
    },
    async closeIdle() {
      const idle = [...sessions].filter(([, s]) => !busyOf(s) && !(s as { backgroundLive?(): number }).backgroundLive?.());
      await Promise.all(idle.map(([, s]) => s.close().catch(() => {})));
      return idle.length;
    },
    async closeOne(key) {
      await sessions.get(key)?.close().catch(() => {});
    },
    count: () => sessions.size,
    held: () => [...new Set([...sessions.keys(), ...closing.keys()])], // one still closing is here until its process has ended
    turning: () => [...sessions.values()].filter(busyOf).length,
    turningOn: (h) => [...sessions.entries()].filter(([k, s]) => harnessOf.get(k) === h && busyOf(s)).length,
    async workingIn(cwd) {
      if ([...opening].some((x) => x.cwd === cwd)) return true;
      for (const s of sessions.values()) if (cwdOf.get(s) === cwd && busyOf(s) && !(await s.gone?.().catch(() => false))) return true;
      return false;
    },
  };
}
