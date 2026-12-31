// D375: Nowledge Mem's own health on the home, for Settings › 记忆 / Memory's Nowledge Mem head
// (research/144). Mem's own `nmem --json doctor`, read-only, at most once per TTL, in the
// background: the page never waits for it (it shows "Connected" until the first answer, and nothing
// at all when nmem can't tell). Gated like the glance (memory on, Mem connected, never a test
// without a fake nmem). Only the issue travels to the person's clients, never a detail line.
// D1264: Mem in trouble itself (it answers with a 5xx) is not this computer out of reach. One passing
// 500 says nothing; one still there a minute later is said, and Ducter keeps looking by itself, so it
// goes away on the next good answer with nobody opening a page.
import { memHealthOf, type MemHealth } from "@ducter/protocol";
import type { NmemCall } from "./bridge-link.ts";

const TTL_MS = 5 * 60_000;
/** D1264: a trouble is said only when Mem still answers so this long after the first time. */
export const CONFIRM_MS = 60_000;
/** D1264: after this long it is worth one line on Overview (saves have waited, other agents' mail too). */
export const LASTING_MS = 30 * 60_000;
/** D1264: a search that answered this lately says looking back works. */
export const FOUND_MS = 30 * 60_000;

export function createMemHealth(o: {
  run: NmemCall;
  on: () => boolean;
  /** The AI agents installed on the home (harness ids). */
  agents: () => Promise<string[]>;
  changed: () => void;
  now?: () => number;
  ttlMs?: number;
  /** D1264: the reader's own next look, while something is wrong (default: an unref'd timer). */
  later?: (fn: () => void, ms: number) => void;
}) {
  const now = o.now ?? Date.now;
  const ttl = o.ttlMs ?? TTL_MS;
  const later = o.later ?? ((fn: () => void, ms: number) => void (setTimeout(fn, ms) as { unref?: () => void }).unref?.());
  let last: MemHealth | undefined;
  let at: number | undefined;
  let loading: Promise<void> | undefined;
  // D1264: Mem in trouble: since its first such answer; shown once it still answers so a minute later.
  let since: number | undefined;
  let shown = false;
  /** A look during the trouble that got no answer at all: one is no change, a second in a row is. */
  let missed = false;
  /** When a real search last answered; undefined once one failed. */
  let foundAt: number | undefined;
  let due: { at: number } | undefined;
  let told = "";

  const view = (): MemHealth | undefined => {
    if (since === undefined || !shown) return last;
    const t = now();
    return {
      issue: "trouble",
      since: new Date(since).toISOString(),
      ...(t - since >= LASTING_MS ? { lasting: true as const } : {}),
      ...(foundAt !== undefined && foundAt >= since && t - foundAt <= FOUND_MS ? { finds: true as const } : {}),
      ...(at !== undefined ? { checkedAt: new Date(at).toISOString() } : {}),
    };
  };
  // The time it was read alone is no change worth a frame.
  const tell = () => {
    const h = view();
    const key = h ? JSON.stringify({ ...h, checkedAt: 0 }) : "";
    if (key === told) return;
    told = key;
    o.changed();
  };
  /** Looks again by itself while something is wrong; one look waiting at a time, the soonest asked for. */
  const arm = (ms: number) => {
    const mine = { at: now() + ms };
    if (due && due.at <= mine.at) return;
    due = mine;
    later(() => {
      if (due !== mine) return;
      due = undefined;
      if (o.on()) void refresh();
    }, ms);
  };
  const take = (h: MemHealth | undefined, t: number) => {
    if (h?.issue === "trouble") {
      since ??= t;
      missed = false;
      if (t - since >= CONFIRM_MS) shown = true;
      return arm(shown ? ttl : CONFIRM_MS);
    }
    // No answer at all, or none that can be read, in the middle of it: not the good answer that ends it.
    if (since !== undefined && (!h || (h.issue === "unreachable" && !missed))) {
      missed = !!h;
      return arm(CONFIRM_MS);
    }
    since = undefined;
    shown = missed = false;
    last = h;
    if (h?.issue === "unreachable") arm(ttl);
  };
  const refresh = (): Promise<void> => {
    if (loading) return loading;
    loading = (async () => {
      const [r, agents] = await Promise.all([o.run(["doctor"]).catch(() => undefined), o.agents().catch(() => [])]);
      at = now();
      const h = memHealthOf(r, agents, new Date(at).toISOString());
      // On the home Mem was answering (the page shows only then): Mem's built-in default not
      // answering here means it went away, not that it was never set up.
      take(h?.issue === "signed_out" && h.fresh ? { issue: "unreachable", ...(h.checkedAt ? { checkedAt: h.checkedAt } : {}) } : h, at);
      tell();
    })().finally(() => (loading = undefined));
    return loading;
  };
  return {
    /** What's known now; a stale or missing read is started in the background (a fresh settings frame follows). */
    get(): MemHealth | undefined {
      if (!o.on()) return undefined;
      if (at === undefined || now() - at >= ttl) void refresh();
      return view();
    },
    /** Read it again now (再看一次, after a sign-in or an agent connected). */
    refresh: () => (o.on() ? refresh() : Promise.resolve()),
    /** D1264: a real search in Mem answered, or didn't: what may be said about looking back. */
    searched(ok: boolean) {
      foundAt = ok ? now() : undefined;
      if (shown) tell();
    },
  };
}
