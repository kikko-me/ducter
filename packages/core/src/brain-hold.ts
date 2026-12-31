// D435: the partner never goes quiet when its own agent runs out. When a partner turn fails on the
// agent it thinks with (out of credit, throttled, or its turns failing), that agent is held until
// it is tried again: the reset the agent named (D297's reading, @ducter/protocol limit-hit.ts), else
// what the account said, else a short wait of Ducter's own. While it is held, the next signed-in
// agent that may be the partner answers (PARTNER_FALLBACK order, never one a rule of the person's
// rules out, never one whose own limit is used up); with none, messages wait and are answered when
// the time comes, in order. A turn on the held agent that goes through ends the hold.
//
// The holds are in the Log (partner_session brain_held / brain_back on the "partner" stream), so a
// restart keeps them; who answers is worked out each time it is asked, never stored.
import { HARNESSES, HARNESS_IDS, PARTNER_FALLBACK, harnessName, troubleHere, troubleIsYours, type Bodies, type BrainHeld, type AiTrouble, type FreeProvider, type HarnessId, type RuleView } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import type { AccountUsageBook } from "./account-usage.ts";
import { realClock, type Clock } from "./clock.ts";
import { RESET_GRACE_MS, THROTTLE_RETRY_MS, UNKNOWN_RETRY_MS } from "./limits.ts";

/** Turns that fail for another reason (not a limit): tried again this soon. */
export const ERROR_RETRY_MS = 10 * 60_000;
/** D1247: its computer was too slow to start it: what it read is still in memory for a while, so soon. */
export const SLOW_START_RETRY_MS = 2 * 60_000;
/** A hit this soon after the last hold's time counts as the same time out (said once, not again). */
const AGAIN_MS = 30 * 60_000;

export type HoldWhy = BrainHeld["why"];

/** What a partner turn that failed on its agent says (the runner's LimitHit shape, or an error). */
export interface BrainHit {
  harness: string;
  failure: HoldWhy;
  resetsAt?: string;
  source?: string;
  said?: string;
  /** D449: the cap is this free tier's (the line names the provider and its own reset). */
  free?: FreeProvider;
  /** D1224 (#980): what went wrong, read from the provider's own answer (ai-trouble.ts). */
  trouble?: AiTrouble;
}

/** The hold on what it thinks with now: who answers meanwhile (`to`), or nobody (`waits`). */
export type HoldNow = BrainHeld & { to?: HarnessId };

export interface BrainHold {
  /** The hold on the agent the partner thinks with, with who answers now; undefined when none. */
  now(): HoldNow | undefined;
  /** A partner turn failed on its agent: hold it. tell: as owed(). Never counts as told: only told() does. */
  hit(h: BrainHit): Promise<{ now?: HoldNow; tell: boolean }>;
  /**
   * D1224: the person hasn't heard of the hold as it is now. Owed until told() or an answer gets through:
   * the hold running out, being hit again or a restart (the Log has it) settles nothing.
   */
  owed(): boolean;
  /** D1224: the hold as it is now was just said to the person: called by what says the line, nowhere else. */
  told(): void;
  /**
   * D446: before a partner turn. A task on the home waits for the reset of the same agent's account
   * (D297): the account is read, and when it says its limit is used up (or can't say, and the task's
   * reset is still to come) the agent is held now, as hit() would after one failed turn. held: a
   * hold was made just now (the partner drops its session and says it, when tell).
   */
  ahead(): Promise<{ now?: HoldNow; tell: boolean; held: boolean }>;
  /** A turn on this agent went through: its hold, if any, is over. */
  ok(harness: string): void;
  /**
   * D1224 (#980): the person did something about an agent whose turns fail (another key, another
   * model): its hold ends now, so what waited is answered at once instead of at the next try.
   * Never a limit with a known reset: nothing they pasted moves that.
   */
  again(harness: string): void;
  /** A hold was set or ended, or its time came (D440: or something to think with arrived). */
  onChange(fn: () => void): () => void;
  /** D440: nothing on the home can think: its agents were read and none that may be the partner is installed and signed in. */
  blind(): boolean;
  /** D440: the home's agents were read again (core calls it on every devices change): a home that could not think and now can, or another agent that can answer, wakes what waited. */
  seen(): void;
  stop(): void;
  /** D536: the same holds as a partner thinking with another agent sees them (its own base). */
  as(base: () => HarnessId): Pick<BrainHold, "now" | "ahead" | "hit" | "owed" | "told" | "ok" | "again" | "onChange" | "blind">;
}

export interface BrainHoldDeps {
  log: LogStore;
  clock?: Clock;
  /** Where a line for the home's log goes. */
  say?: (line: string) => void;
  /** What the partner thinks with before any hold (brain.ts effectiveBrain's harness). */
  base: () => HarnessId;
  /** The home's agents as last read (signed in or not); undefined before the first read. */
  home: () => { harness: string; loggedIn: boolean; installed?: boolean }[] | undefined;
  /** The person's rules: a never rule with no words and no kind of work rules an agent out here too. */
  rules?: () => RuleView[];
  /** D288: an agent whose account says its limit is used up doesn't take over. */
  usage?: AccountUsageBook;
  /** D446: the limit waits of tasks on the home (D297's armed waits: whose account, when it wakes, whether that is the reset). */
  waits?: () => { harness: string; at?: string; resetKnown: boolean }[];
}

/** Hold.causes' marks for who answers meanwhile: another agent, or nobody. */
const SOMEONE = "@to";
const NOBODY = "@none";

interface Hold {
  harness: HarnessId;
  why: HoldWhy;
  /** The time it is tried again (the reset itself when resetKnown), ms. */
  until: number;
  resetKnown: boolean;
  /** When this time out began (a hit again soon after keeps it). */
  since: number;
  source?: string;
  said?: string;
  /** What the person was told last for it: who answers ("codex"), or "none". */
  told?: string;
  /** D1224: what was said since an answer last got through, each once: the causes, and who answers (SOMEONE, NOBODY). */
  causes?: string[];
  /** D449: a free tier's cap. */
  free?: FreeProvider;
  trouble?: AiTrouble;
}

/** When a hold is tried again: a known reset gets a little slack, so the first turn isn't refused at the edge. */
const tryAt = (h: Hold) => h.until + (h.resetKnown ? RESET_GRACE_MS : 0);

/** The latest reset a used-up window names (limits.ts usageReset). */
function usageReset(windows: { used: number; resetsAt?: string }[] | undefined, now: number): number | undefined {
  let best: number | undefined;
  for (const w of windows ?? []) {
    const t = Date.parse(w.resetsAt ?? "");
    if (!Number.isFinite(t) || t <= now || w.used < 0.999) continue;
    if (best === undefined || t > best) best = t;
  }
  return best;
}

const isHarness = (h: string): h is HarnessId => (HARNESS_IDS as readonly string[]).includes(h);

export function createBrainHold(o: BrainHoldDeps): BrainHold {
  const clock = o.clock ?? realClock;
  const holds = new Map<HarnessId, Hold>();
  const subs = new Set<() => void>();
  const timers = new Map<HarnessId, unknown>();
  /** Agents whose account said, at the last hit, that their limit is used up (read async, used sync). */
  const spent = new Map<string, number>();
  let stopped = false;

  const emit = () => {
    for (const f of subs) {
      try {
        f();
      } catch (err) {
        console.warn(`[brain-hold] ${(err as Error).message}`);
      }
    }
  };
  const arm = (h: Hold) => {
    if (timers.has(h.harness)) clock.clearTimeout(timers.get(h.harness));
    const ms = tryAt(h) - clock.now();
    if (ms <= 0 || stopped) return void timers.delete(h.harness);
    timers.set(
      h.harness,
      clock.setTimeout(() => {
        timers.delete(h.harness);
        if (!stopped) emit();
      }, ms),
    );
  };
  const active = (h: Hold | undefined, now = clock.now()): h is Hold => !!h && now < tryAt(h);

  // The holds as the Log has them (a restart keeps them).
  for (const e of o.log.read({ stream: "partner", kinds: ["partner_session"], beforeSeq: o.log.head() + 1, limit: 2000 })) {
    const b = e.body as Bodies["partner_session"];
    if (!isHarness(b.harness)) continue;
    if (b.event === "brain_back") holds.delete(b.harness);
    else if (b.event === "brain_held" && b.held) {
      const until = Date.parse(b.held.until);
      if (!Number.isFinite(until)) continue;
      holds.set(b.harness, { harness: b.harness, why: b.held.why, until, resetKnown: b.held.resetKnown, since: Date.parse(b.held.since) || until, ...(b.held.source ? { source: b.held.source } : {}), ...(b.held.said ? { said: b.held.said } : {}), ...(b.held.told ? { told: b.held.told } : {}), ...(b.held.told || b.held.causes ? { causes: [...new Set([...(b.held.causes ?? []), ...(b.held.told ? [b.held.told === "none" ? NOBODY : SOMEONE] : [])])] } : {}), ...(b.held.free ? { free: b.held.free } : {}), ...(b.held.trouble ? { trouble: b.held.trouble } : {}) });
    }
  }
  for (const h of holds.values()) arm(h);

  const record = (h: Hold) => {
    o.log.append({
      stream: "partner",
      origin: "system",
      kind: "partner_session",
      body: {
        event: "brain_held",
        harness: h.harness,
        held: { why: h.why, until: new Date(h.until).toISOString(), resetKnown: h.resetKnown, since: new Date(h.since).toISOString(), ...(h.source ? { source: h.source } : {}), ...(h.said ? { said: h.said } : {}), ...(h.told ? { told: h.told } : {}), ...(h.causes ? { causes: h.causes } : {}), ...(h.free ? { free: h.free } : {}), ...(h.trouble ? { trouble: h.trouble } : {}) },
      },
    });
  };

  /** Never an agent the person's rules say never to use for anything (no words, no kind of work). */
  const ruledOut = (id: string) => (o.rules?.() ?? []).some((r) => r.never && !r.notice && r.harness === id && !r.model && !r.match.length && !r.kinds?.length);

  /** The next agent that can answer now: signed in on the home, may be the partner, not held, not spent, not ruled out. */
  function next(): HarnessId | undefined {
    const home = o.home();
    if (!home) return undefined;
    const now = clock.now();
    const order = [...PARTNER_FALLBACK, ...HARNESS_IDS.filter((h) => !PARTNER_FALLBACK.includes(h))];
    for (const id of order) {
      if (!HARNESSES[id].partner || !home.find((x) => x.harness === id && x.installed !== false)?.loggedIn) continue; // a key kept for an agent that isn't here (D1247: pi, in a container)
      if (active(holds.get(id), now) || ruledOut(id)) continue;
      if ((spent.get(id) ?? 0) > now) continue;
      return id;
    }
    return undefined;
  }

  function view(base: HarnessId = o.base()): HoldNow | undefined {
    const h = holds.get(base);
    if (!active(h)) return undefined;
    const to = next();
    return { from: base, why: h.why, until: new Date(h.until).toISOString(), resetKnown: h.resetKnown, ...(to ? { to } : { waits: true as const }), ...(h.free ? { free: h.free } : {}), ...(h.trouble ? { trouble: h.trouble, say: troubleHere(h.trouble, harnessName(base), to ? harnessName(to) : undefined), ...(troubleIsYours(h.trouble) ? { yours: true as const } : {}) } : {}) };
  }

  /** D1224: what the person must have heard of the hold as it is now. */
  function toSay(base: HarnessId): string[] {
    const v = view(base);
    const h = holds.get(base);
    if (!v || !h) return [];
    // Another agent taking over from the one answering is only shown, not said. A cause is news when it is one
    // the person can act on; a network that comes and goes is not (it is said with who answers).
    return [v.to ? SOMEONE : NOBODY, ...(h.trouble && troubleIsYours(h.trouble) ? [h.trouble.kind] : [])];
  }
  const owedOn = (base: HarnessId) => toSay(base).some((x) => !holds.get(base)!.causes?.includes(x));
  function toldOn(base: HarnessId) {
    const say = toSay(base);
    const h = holds.get(base);
    if (!h || !say.length || !owedOn(base)) return;
    h.told = next() ?? "none";
    h.causes = [...new Set([...(h.causes ?? []), ...say])];
    record(h);
  }

  /** Read the usage book for the agents that could take over, so next() can skip one already spent. */
  async function readSpent() {
    if (!o.usage) return;
    const now = clock.now();
    const home = o.home() ?? [];
    await Promise.all(
      home
        .filter((x) => x.loggedIn && x.installed !== false && isHarness(x.harness) && HARNESSES[x.harness].partner && !active(holds.get(x.harness as HarnessId), now))
        .map(async (x) => {
          const u = await o.usage!.get(x.harness).catch(() => undefined);
          if (u?.usage?.limited) spent.set(x.harness, usageReset(u.usage.windows, now) ?? now + UNKNOWN_RETRY_MS);
          else spent.delete(x.harness);
        }),
    );
  }

  /** D440: the agents were read and none that may be the partner can run and is signed in. */
  const blind = (): boolean => {
    const home = o.home();
    return !!home && !home.some((x) => isHarness(x.harness) && HARNESSES[x.harness].partner && x.loggedIn && x.installed !== false);
  };
  /** Who could answer, as last looked. */
  const canAnswer = () => `${blind()} ${next() ?? ""}`;
  let could = canAnswer();

  const api: BrainHold = {
    now: () => view(),
    blind,
    ahead: () => aheadOn(o.base()),
    seen() {
      const was = could;
      could = canAnswer();
      if (could !== was && !blind() && !stopped) emit();
    },
    hit: (hit) => hitOn(o.base(), hit),
    owed: () => owedOn(o.base()),
    told: () => toldOn(o.base()),
    ok(harness) {
      // An answer got through on another agent: that nobody can answer is news again if it comes back.
      for (const h of holds.values())
        if (h.harness !== harness && h.causes?.includes(NOBODY)) (h.causes = h.causes.filter((x) => x !== NOBODY)), record(h);
      if (!isHarness(harness) || !holds.has(harness)) return;
      holds.delete(harness);
      if (timers.has(harness)) clock.clearTimeout(timers.get(harness)), timers.delete(harness);
      o.log.append({ stream: "partner", origin: "system", kind: "partner_session", body: { event: "brain_back", harness } });
      emit();
    },
    again(harness) {
      const h = isHarness(harness) ? holds.get(harness) : undefined;
      if (h && !h.resetKnown) api.ok(harness);
    },
    onChange(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    stop() {
      stopped = true;
      for (const t of timers.values()) clock.clearTimeout(t);
      timers.clear();
      subs.clear();
    },
    // D536: a partner that thinks with its own agent sees the holds from that agent: the same holds
    // (one per agent account, whichever partner's turn found it out), another base.
    as: (base) => ({
      now: () => view(base()),
      ahead: () => aheadOn(base()),
      hit: (hit) => hitOn(base(), hit),
      owed: () => owedOn(base()),
      told: () => toldOn(base()),
      ok: (h) => api.ok(h),
      again: (h) => api.again(h),
      onChange: (fn) => api.onChange(fn),
      blind,
    }),
  };

  async function aheadOn(base: HarnessId): Promise<{ now?: HoldNow; tell: boolean; held: boolean }> {
    const none = { tell: false, held: false };
    const now = clock.now();
    if (active(holds.get(base), now)) return none;
    const waits = (o.waits?.() ?? []).filter((w) => w.harness === base && Date.parse(w.at ?? "") > now);
    if (!waits.length) return none;
    // The account itself, as last read (or read now): room left means the turn goes as it is.
    const read = o.usage ? (await o.usage.get(base).catch(() => undefined))?.usage : undefined;
    if (read && !read.limited) return none;
    // The reset: the account's used-up window, else the task's own known reset (its wait wakes a little after).
    const known = waits.filter((w) => w.resetKnown).map((w) => Date.parse(w.at!) - RESET_GRACE_MS);
    const reset = usageReset(read?.windows, now) ?? (known.length ? Math.max(...known) : undefined);
    // Nothing read and no reset known: only a guess; the turn tries (and is held if it fails).
    if (!read && reset === undefined) return none;
    const r = await hitOn(base, { harness: base, failure: "quota", ...(reset !== undefined && reset > now ? { resetsAt: new Date(reset).toISOString() } : {}), source: "account" });
    return { ...r, held: true };
  }

  async function hitOn(baseNow: HarnessId, hit: BrainHit): Promise<{ now?: HoldNow; tell: boolean }> {
    if (!isHarness(hit.harness)) return { tell: false };
    const harness = hit.harness;
    const now = clock.now();
    let until = Date.parse(hit.resetsAt ?? "");
    let known = Number.isFinite(until) && until > now;
    // D297's order: the agent's own word; else what the account says is used up.
    if (!known && hit.failure === "quota" && o.usage) {
      const u = await o.usage.get(harness).catch(() => undefined);
      const r = usageReset(u?.usage?.windows, now);
      if (r) (until = r), (known = true);
    }
    if (!known) until = now + (hit.failure === "rate_limited" ? THROTTLE_RETRY_MS : hit.failure === "quota" ? UNKNOWN_RETRY_MS : hit.trouble?.kind === "slow" ? SLOW_START_RETRY_MS : ERROR_RETRY_MS);
    const prev = holds.get(harness);
    const same = !!prev && now - tryAt(prev) < AGAIN_MS;
    // What was said stays said until an answer gets through; only a new time, long after the one promised, is news.
    const heard = same || (!!prev && !known);
    const h: Hold = {
      harness,
      why: hit.failure,
      until,
      resetKnown: known,
      since: same ? prev!.since : now,
      ...(hit.source ? { source: hit.source } : {}),
      ...(hit.said ? { said: hit.said.slice(0, 300) } : {}),
      ...(heard && prev!.told ? { told: prev!.told } : {}),
      ...(heard && prev!.causes ? { causes: prev!.causes } : {}),
      ...(hit.free ? { free: hit.free } : {}),
      ...(hit.trouble ? { trouble: hit.trouble } : {}),
    };
    holds.set(harness, h);
    // The home's journal said nothing of it (#980): the kind and the status only, never the provider's sentence.
    o.say?.(`[partner] ${harnessName(harness)} couldn't answer: ${h.trouble?.kind ?? h.why}${h.trouble?.status ? ` (HTTP ${h.trouble.status})` : ""}`);
    await readSpent();
    // What the person hears is about the agent they think with: who answers now, or nobody.
    const v = view(baseNow);
    record(h);
    arm(h);
    could = canAnswer();
    emit();
    return { ...(v ? { now: v } : {}), tell: owedOn(baseNow) };
  }
  return api;
}
