// D1053: a CPU sampler the home runs on itself, with no restart and no flag: JavaScriptCore's own
// sampling profiler (bun:jsc), which records a stack only while JavaScript runs, so an idle home
// costs nothing. Used two ways: `ducter profile` asks for N seconds of it, and a start that holds
// the event loop says where the time went on its own (the hel restart of 2026-12-16 held it 86 s
// with nothing in the log to say why).
//
// What it returns is aggregated here (self and inclusive samples per function, the heaviest
// stacks), and the folded stacks go to <dataDir>/profiles/ for a flame graph. Nothing leaves the
// home; function names and file paths only, never values.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ProfileReport } from "@ducter/protocol";

export type { ProfileReport };

type Frame = { name?: string; sourceURL?: string; line?: number };
type Trace = { timestamp: number; frames: Frame[] };
type Traces = { interval: number; traces: Trace[] };
// profile(fn) samples every thread of JavaScript while fn's promise is pending, then stops: no cost
// before or after (a sampler left on costs ~8% and keeps every sample; research/320).
type Jsc = { profile<T>(fn: () => Promise<T>, intervalUs?: number): Promise<{ stackTraces: Traces }> };

let jsc: Jsc | null | undefined;
let busy = false;

// Loaded synchronously: a start's first seconds are synchronous work, so the sampler has to be
// running before main() goes on (a dynamic import would start it only after they were over).
function load(): Jsc | undefined {
  if (jsc === undefined) {
    try {
      jsc = require("bun:jsc") as Jsc;
    } catch {
      jsc = null;
    }
  }
  return jsc ?? undefined;
}

/** Samples while `until` is pending (one window at a time); undefined when this runtime has no sampler. */
export async function sampleWhile(until: Promise<unknown>): Promise<Traces | undefined> {
  const j = load();
  if (!j || busy) return undefined;
  busy = true;
  try {
    const r = await j.profile(async () => {
      await until;
    }, 1000);
    return r.stackTraces;
  } catch {
    return undefined;
  } finally {
    busy = false;
  }
}

const RUNTIME = /^(?:\(module\)|anonymous|<anonymous>|)$/;
const short = (f: Frame) => {
  const file = (f.sourceURL ?? "").split(/[\\/]/).slice(-2).join("/");
  const line = f.line && f.line < 1e9 ? `:${f.line}` : "";
  const name = f.name && !RUNTIME.test(f.name) ? f.name : "(anon)";
  return file ? `${file}${line} ${name}` : name;
};

/** Aggregates traces into the report's numbers (pure, for tests). */
export function summarize(traces: Trace[], interval: number, wallMs: number, o: { top?: number; stacks?: number } = {}): Omit<ProfileReport, "seconds" | "maxLagMs" | "lagsOver1s" | "file"> {
  const self = new Map<string, number>();
  const incl = new Map<string, number>();
  const stacks = new Map<string, number>();
  for (const t of traces) {
    const names = t.frames.map(short);
    if (!names.length) continue;
    self.set(names[0]!, (self.get(names[0]!) ?? 0) + 1);
    for (const n of new Set(names)) incl.set(n, (incl.get(n) ?? 0) + 1);
    const key = names.slice(0, 8).reverse().join(" > ");
    stacks.set(key, (stacks.get(key) ?? 0) + 1);
  }
  const n = traces.length || 1;
  const pct = (x: number) => Math.round((1000 * x) / n) / 10;
  const top = [...incl.entries()]
    .sort((a, b) => (self.get(b[0]) ?? 0) - (self.get(a[0]) ?? 0) || b[1] - a[1])
    .slice(0, o.top ?? 25)
    .map(([fn, i]) => ({ fn, self: pct(self.get(fn) ?? 0), incl: pct(i) }));
  return {
    samples: traces.length,
    busy: wallMs > 0 ? Math.min(100, Math.round((traces.length * interval * 1000 * 100) / wallMs)) : 0,
    top,
    stacks: [...stacks.entries()].sort((a, b) => b[1] - a[1]).slice(0, o.stacks ?? 12).map(([stack, c]) => ({ stack, share: pct(c) })),
  };
}

/** Folded stacks (`a;b;c count`), what flame graph tools read. */
export function folded(traces: Trace[]): string {
  const m = new Map<string, number>();
  for (const t of traces) {
    const k = t.frames.map(short).reverse().join(";");
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].map(([k, c]) => `${k} ${c}`).join("\n") + "\n";
}

/** Watches how long the event loop is held, every 100 ms, until stopped. */
export function lagWatch(): { stop(): { maxLagMs: number; lagsOver1s: number } } {
  let last = performance.now();
  let max = 0;
  let over = 0;
  const id = setInterval(() => {
    const now = performance.now();
    const lag = now - last - 100;
    if (lag > max) max = lag;
    if (lag > 1000) over++;
    last = now;
  }, 100);
  return {
    stop() {
      clearInterval(id);
      return { maxLagMs: Math.max(0, Math.round(max)), lagsOver1s: over };
    },
  };
}

/**
 * `ducter profile`: N seconds (5–120) of samples, aggregated, the folded stacks kept under
 * <dataDir>/profiles. One at a time: a second ask while one runs is refused.
 */
export async function profileFor(seconds: number, dataDir?: string): Promise<ProfileReport> {
  const s = Math.min(120, Math.max(5, Math.round(seconds)));
  if (busy) throw new Error("a profile is already running");
  if (!load()) throw new Error("this Ducter's runtime has no sampler");
  const lag = lagWatch();
  const t0 = performance.now();
  const got = await sampleWhile(Bun.sleep(s * 1000));
  const wall = performance.now() - t0;
  const l = lag.stop();
  if (!got) throw new Error("a profile is already running");
  const r: ProfileReport = { seconds: s, ...summarize(got.traces, got.interval, wall), ...l };
  if (dataDir) {
    try {
      const dir = join(dataDir, "profiles");
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}.folded`);
      writeFileSync(file, folded(got.traces));
      r.file = file;
    } catch {
      /* the numbers still stand */
    }
  }
  return r;
}

/**
 * A start that held the loop: samples from the process start until `done()`; when the start took
 * longer than `slowMs`, one block of log lines says where the time went.
 */
export function watchStart(o: { slowMs?: number; capMs?: number; log?: (line: string) => void; dataDir?: () => string | undefined } = {}) {
  const t0 = performance.now();
  const lag = lagWatch();
  const marks: [string, number][] = [];
  let finish!: () => void;
  const ended = new Promise<void>((r) => (finish = r));
  // Bounded either way: the window closes at done() or after capMs, whichever is first.
  const cap = setTimeout(finish, o.capMs ?? 5 * 60_000);
  const sampled = process.env.DUCTER_START_PROFILE === "off" ? Promise.resolve(undefined) : sampleWhile(ended);
  let said = false;
  return {
    mark(name: string) {
      marks.push([name, Math.round(performance.now() - t0)]);
    },
    async done() {
      if (said) return;
      said = true;
      const wall = performance.now() - t0;
      const l = lag.stop();
      clearTimeout(cap);
      finish();
      const got = await sampled;
      const log = o.log ?? ((x: string) => console.log(x));
      if (wall < (o.slowMs ?? 15_000)) return;
      log(`[ducter] start took ${Math.round(wall / 1000)} s (the event loop held up to ${Math.round(l.maxLagMs / 1000)} s): ${marks.map(([n, ms]) => `${n} ${Math.round(ms / 100) / 10}s`).join(", ")}`);
      if (!got?.traces.length) return;
      const r = summarize(got.traces, got.interval, wall, { top: 12, stacks: 5 });
      for (const f of r.top) log(`[ducter]   ${String(f.self).padStart(5)}% self ${String(f.incl).padStart(5)}% in  ${f.fn}`);
      for (const st of r.stacks) log(`[ducter]   ${String(st.share).padStart(5)}%  ${st.stack}`);
      const home = o.dataDir?.();
      if (home)
        try {
          const dir = join(home, "profiles");
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, `start-${new Date().toISOString().replace(/[:.]/g, "-")}.folded`), folded(got.traces));
        } catch {
          /* the lines above still stand */
        }
    },
  };
}
