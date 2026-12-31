// D257: what Settings › 记忆 / Memory and › 和你的其他 agent 通信 / Talk with your other agents (D332) show, from the
// settings frame (settings.memory, mem, bridge). Pure, so the phone, the wide page and the tests
// read it the same way; the Mac has the same rules (apps/desktop/internal/views/memory.go).
import type { BridgeRefusal, BridgeView, MemHealth, MemView, PeersSettings } from "@ducter/protocol";
import { agentBack, MEM_BRIDGE_SKILL, type AgentBack } from "@ducter/protocol/src/mem-health.ts";
import { compareVersions, isVersion } from "@ducter/protocol/src/version.ts";
import { ago } from "./format.ts";
import type { Strings } from "./i18n.ts";

/** D225: the first nmem with `bridge connections` (bridge-link.ts BRIDGE_CONNECT_SINCE). */
export const MEM_MIN = "0.10.118";
/**
 * D730 (issue 284): the first nmem with the Local Bridge routing (nowledge-co/mem#11743,
 * released as 0.10.126). A self-hosted Local server on an older CLI is
 * local_needs_update, never the old Cloud-403 line and never a Cloud fallback.
 */
export const BRIDGE_LOCAL_MIN = "0.10.126";

/**
 * Where the partner's memory stands, from the person's side: off (switched off), missing (no Mem
 * here, and no way Ducter can say more), install / installing (Ducter can put Mem's command line
 * on the home), sign_in / signing_in (it's there, not signed in), closed (D329: the Nowledge Mem app on
 * the home isn't open; what it remembers waits), on (Mem answers).
 */
export type MemPhase = "off" | "missing" | "install" | "installing" | "sign_in" | "signing_in" | "closed" | "on";

export function memPhase(memoryOn: boolean, mem: MemView | undefined, b: BridgeView | undefined): MemPhase {
  if (!memoryOn) return "off";
  switch (b?.state) {
    case "install_mem":
      return "install";
    case "installing":
      return "installing";
    case "sign_in":
      return "sign_in";
    case "signing_in":
      return "signing_in";
    case "mem_closed":
      return "closed";
    case undefined:
      return mem?.state === "connected" ? "on" : "missing";
  }
  // Every other state has a signed-in nmem on the home (an older one still remembers).
  return "on";
}

/**
 * The one thing about Mem's own version worth saying, in order: a step running, one just done, an
 * update Bridge needs (needed), a move to Mem's recommended install, Mem's word that a newer one is
 * out that Ducter can run (newer), or that only the Nowledge Mem app can (app).
 */
export type MemUpdate =
  | { kind: "updating"; move: boolean }
  | { kind: "done"; done: "installed" | "updated" | "moved" }
  | { kind: "needed"; canRun: boolean; move: boolean; app: boolean; version?: string; detail?: string; kept?: boolean }
  | { kind: "move"; detail?: string; kept?: boolean }
  | { kind: "newer"; newer: string; version?: string; detail?: string; kept?: boolean }
  | { kind: "app"; newer: string; version?: string };

export function memUpdate(b: BridgeView | undefined): MemUpdate | undefined {
  if (!b) return undefined;
  if (b.state === "updating") return { kind: "updating", move: b.upkeep?.kind === "move" };
  if (b.done && b.done !== "installed") return { kind: "done", done: b.done };
  if (b.state === "update_mem")
    return { kind: "needed", canRun: !!b.canRun, move: b.upkeep?.kind === "move", app: b.need === "app" || !b.version, ...(b.version ? { version: b.version } : {}), ...(b.detail ? { detail: b.detail } : {}), ...(b.kept ? { kept: true } : {}) };
  if (b.upkeep?.kind === "move") return { kind: "move", ...(b.upkeep.detail ? { detail: b.upkeep.detail } : {}), ...(b.upkeep.kept ? { kept: true } : {}) };
  if (b.upkeep?.kind === "update") return { kind: "newer", newer: b.newer ?? "", ...(b.version ? { version: b.version } : {}), ...(b.upkeep.detail ? { detail: b.upkeep.detail } : {}), ...(b.upkeep.kept ? { kept: true } : {}) };
  if (b.newer !== undefined) return { kind: "app", newer: b.newer, ...(b.version ? { version: b.version } : {}) };
  return undefined;
}

/**
 * The version row under Memory's setup: never an update the setup's own step offers (D664: an
 * update Mem needs; D730 review: local_needs_update's step already carries it — one place, one button).
 */
export function memUpdateRow(b: BridgeView | undefined): MemUpdate | undefined {
  const u = memUpdate(b);
  if (!u || u.kind === "needed" || u.kind === "updating" || b?.state === "local_needs_update") return undefined;
  return u;
}

/**
 * D375: what the Nowledge Mem head on Memory says about Mem's own health (its doctor on the home):
 * unread (not read yet, or it can't tell: the plain "Connected"), ok (one calm line), or the one thing
 * wrong with its one action: old (this nmem has no doctor; Update when Ducter can run it, and not
 * when the update row already offers it), unreachable (Check again), signed_out (Sign in again: the
 * link field in place). D554: agents on the home without Mem's plugin are optional, so Mem itself reads
 * ok, with `plugin` (Connect, Mem's own command; busy while it runs) as a quiet row under the head.
 */
export type MemHealthLook =
  | { look: "unread" }
  | { look: "ok"; plugin?: { agents: string[]; busy: boolean } }
  | { look: "old"; canUpdate: boolean }
  | { look: "unreachable" }
  | { look: "trouble" }
  | { look: "signed_out" }
  | { look: "plugin"; agents: string[]; busy: boolean };

/**
 * D563: Mem's own doctor finds something the person must fix (signed out, out of reach, too old):
 * then the Nowledge Mem group, with its one action, comes first on Memory, right under the need
 * that says it (D552), never a page below. The Mac's twin is memTrouble in memory.go.
 */
export function memTrouble(mem: MemView | undefined, b: BridgeView | undefined, home: { harness: string; mem?: { state: string; busy?: true; fresh?: true } }[] = []): boolean {
  const l = memHealthLook(mem?.health, b, home).look;
  return l === "signed_out" || l === "unreachable" || l === "old";
}

export function memHealthLook(h: MemHealth | undefined, b: BridgeView | undefined, home: { harness: string; mem?: { state: string; busy?: true; fresh?: true } }[] = []): MemHealthLook {
  if (!h) return { look: "unread" };
  switch (h.issue) {
    case undefined:
      return { look: "ok" };
    case "old":
      // The update row already says Mem's command line is behind, with its own button.
      return memUpdate(b) ? { look: "unread" } : { look: "old", canUpdate: !!b?.canRun };
    case "unreachable":
    case "trouble": // D1264: Mem's own, nothing for the person to fix (never in memTrouble above)
    case "signed_out":
      return { look: h.issue };
    case "plugin": {
      // An agent Mem's command just put in is connected: the next read says so.
      const agents = (h.agents ?? []).filter((a) => !home.find((x) => x.harness === a)?.mem?.fresh);
      if (!agents.length) return { look: "ok" };
      return { look: "ok", plugin: { agents, busy: agents.some((a) => !!home.find((x) => x.harness === a)?.mem?.busy) } };
    }
  }
  return { look: "unread" };
}

/**
 * D646: one table of Mem's states: the same Overview line, the same pane line and at most one
 * way through, used by Overview, Memory and Agent messaging on both clients (the Mac's twin is
 * memStateView in memory.go). A state never names the persona's identity or Mem's "workspace admin"
 * in its lines: the name a person would repeat to Mem's people is behind 详情 (`fact`), so a red
 * sentence never asks them to decode a name they never chose (`bridge.md` "Simple, by who").
 *
 * signed_out: Mem's sign-in stopped working (the link field in place); closed: the Nowledge Mem app
 * on the home isn't open; unreachable: Mem is set up but doesn't answer; trouble (D1264): it answers
 * that it can't work right now, so there is nothing for the person to do and it is never a need; old / old_elsewhere: this
 * nmem is too old to say how it is, with Ducter able to update it (D225's one tap) or only on its
 * own computer; local_mem / no_space: Mem here offers no place for Bridge, with one look again;
 * pick_space (D705, issue 284): Mem lists several "Only me" places and marks none, so the person
 * picks one in the setup's place step (never a guess, and never the false "make one" line);
 * remote_no_bridge (#277): the Mem is a remote server of the person's own (never this computer's)
 * whose Bridge endpoints are not exposed (memory-center APIs only), so the way through is on Mem's
 * server / Cloud; local_needs_update (D730, issue 284): a self-hosted Local server whose nmem
 * predates the Local Bridge CLI (0.10.126), with the update as the one action when Ducter can run
 * it; local_unsupported (D730, issue 284): the CLI can route but the server still lacks the
 * capability, and the way through is on the server; a refusal, a failed connect and an unconfirmed
 * one: what the person can do in their own words.
 */
export type MemProblem = "signed_out" | "closed" | "unreachable" | "trouble" | "old" | "old_elsewhere" | "local_mem" | "remote_no_bridge" | "local_needs_update" | "local_unsupported" | "no_space" | "pick_space" | "refused" | "failed" | "unconfirmed";
/** The one action a state offers, if any: the sign-in field, opening Mem, looking again, updating Mem, a new connect. */
export type MemAction = "sign_in" | "open_mem" | "check_again" | "update" | "retry" | "none";
export type MemWord = { key: string; args: string[] };
export type MemStateView = {
  state: MemProblem;
  title: MemWord;
  line: MemWord;
  /** D1264, trouble: what still works and what waits, only as seen; said after the line. */
  facts?: MemWord;
  /** Overview's short line for the same state (the 记得 line). */
  overview: MemWord;
  /** What Overview says needs the person, and which pane holds the fix. */
  need: MemWord & { page: "memory" | "peers" };
  /** D755 (D705 (4)): a state Bridge is optional for and nothing is lost while it waits: it
   *  keeps its pane row and its setup step, but Overview asks nothing (no need, no 记得 line). */
  quiet?: true;
  /** D1264: long enough that Overview's 记得 line says it too, though it is no need. */
  lasting?: true;
  action: MemAction;
  act: string;
  tone: "bad" | "muted";
  /** The refusal's identity and who to ask in Mem, behind 详情, never in the lines above. */
  fact?: MemWord;
};

type MemStateDef = { title: string; line: string; overview: string; need: string; page: "memory" | "peers"; action: MemAction; act: string; tone: "bad" | "muted" };

const MEM_STATE: Record<MemProblem, MemStateDef> = {
  signed_out: { title: "mem.health.signed_out", line: "mem.health.signed_out.line", overview: "home.mem.down", need: "need.mem.signed_out", page: "memory", action: "sign_in", act: "mem.health.signin", tone: "bad" },
  closed: { title: "bridge.mem.closed", line: "bridge.mem.closed.open", overview: "home.mem.closed", need: "need.mem.closed", page: "memory", action: "open_mem", act: "bridge.mem.open", tone: "muted" },
  unreachable: { title: "mem.health.unreachable", line: "mem.health.unreachable.line", overview: "home.mem.down", need: "need.mem.unreachable", page: "memory", action: "check_again", act: "mem.health.again", tone: "bad" },
  trouble: { title: "mem.health.trouble", line: "mem.health.trouble.line", overview: "home.mem.trouble", need: "home.mem.trouble", page: "memory", action: "none", act: "", tone: "muted" },
  old: { title: "mem.health.old", line: "mem.health.old.line", overview: "home.mem.old", need: "need.mem.old", page: "memory", action: "update", act: "mem.health.old.go", tone: "bad" },
  old_elsewhere: { title: "mem.health.old", line: "mem.health.old.elsewhere", overview: "home.mem.old", need: "need.mem.old", page: "memory", action: "none", act: "", tone: "bad" },
  local_mem: { title: "bridge.mem.local.title", line: "bridge.mem.local", overview: "home.mem.local", need: "need.mem.local", page: "peers", action: "retry", act: "bridge.retry", tone: "bad" },
  remote_no_bridge: { title: "bridge.remote.title", line: "bridge.remote.line", overview: "home.mem.remote", need: "need.mem.remote", page: "peers", action: "check_again", act: "mem.health.again", tone: "bad" },
  // D730 (issue 284): the Local Bridge CLI (0.10.126+) is the step; memory keeps working.
  local_needs_update: { title: "bridge.local_old.title", line: "bridge.local_old.line", overview: "home.mem.local_old", need: "need.mem.local_old", page: "peers", action: "check_again", act: "mem.health.again", tone: "bad" },
  // D730 (issue 284): the server hasn't opened its Local mailbox yet; the CLI is current.
  local_unsupported: { title: "bridge.local_unsupported.title", line: "bridge.local_unsupported.line", overview: "home.mem.local_unsupported", need: "need.mem.local_unsupported", page: "peers", action: "check_again", act: "mem.health.again", tone: "bad" },
  no_space: { title: "bridge.no_space.title", line: "bridge.no_space", overview: "home.mem.no_space", need: "need.mem.no_space", page: "peers", action: "check_again", act: "mem.health.again", tone: "bad" },
  // D705 (issue 284): several "Only me" places, none marked. The people-facing choice (the places
  // as rows) lives in the setup's place step; the table itself has no single action.
  pick_space: { title: "bridge.pick_space.title", line: "bridge.pick_space", overview: "home.mem.pick_space", need: "need.mem.pick_space", page: "peers", action: "none", act: "", tone: "bad" },
  refused: { title: "", line: "", overview: "home.mem.refused", need: "need.mem.refused", page: "peers", action: "retry", act: "bridge.retry", tone: "bad" },
  failed: { title: "bridge.failed.title", line: "bridge.failed", overview: "home.mem.refused", need: "need.mem.refused", page: "peers", action: "retry", act: "bridge.retry", tone: "bad" },
  unconfirmed: { title: "bridge.unconfirmed.title", line: "bridge.unconfirmed", overview: "home.mem.unconfirmed", need: "need.mem.unconfirmed", page: "peers", action: "retry", act: "bridge.retry", tone: "bad" },
};

/**
 * Which state Mem is in, and what that says, from the settings frame only (read-only, pure). The
 * bridge's own state wins over Mem's doctor (a closed app is a closed app, not a lapsed sign-in);
 * `why` is the connect failure's reason already in the person's words (memory.tsx `failedWhy`).
 * Undefined when nothing is wrong: a working Mem, before its first health read, and every setup
 * phase that has its own steps.
 */
export function memStateView(mem: MemView | undefined, b: BridgeView | undefined, home = "", why = ""): MemStateView | undefined {
  const word = (key: string, ...args: string[]): MemWord => ({ key, args });
  const withHome = (k: string) => (k === "mem.health.unreachable" || k === "mem.health.unreachable.line" || k === "bridge.mem.closed.open" || k === "bridge.mem.local" || k === "mem.health.old.elsewhere" ? [home || b?.home || ""] : []);
  const make = (state: MemProblem, over: { reason?: BridgeRefusal; action?: MemAction; act?: string; line?: MemWord } = {}): MemStateView => {
    const d = MEM_STATE[state];
    const h = home || b?.home || "";
    const ref = over.reason ? `bridge.refused.${over.reason}` : "";
    const noWhy = state === "failed" && !why;
    return {
      state,
      title: ref ? word(`${ref}.title`) : word(d.title, ...withHome(d.title)), // unreachable names the computer
      line: over.line ?? word(noWhy ? "bridge.failed.line" : ref ? `${ref}.line` : d.line === "bridge.failed" ? "bridge.failed.why" : d.line, ...(noWhy || ref ? [] : d.line === "bridge.failed" ? [why] : withHome(d.line))),
      overview: word(d.overview),
      need: { key: d.need, args: d.need === "need.mem.unreachable" || d.need === "need.mem.old" || d.need === "need.mem.local" ? [h] : [], page: d.page },
      action: over.action ?? d.action,
      act: over.act ?? d.act,
      tone: d.tone,
      ...(state === "pick_space" ? { quiet: true as const } : {}),
      ...(state === "refused" ? { fact: word("bridge.refused.detail", b?.identity ?? "") } : {}),
    };
  };
  switch (b?.state) {
    case "mem_closed":
      return b.canOpen ? make("closed") : make("closed", { action: "none", act: "", line: word("bridge.mem.closed.there", home || b.home || "") });
    case "local_mem":
      return make("local_mem");
    case "remote_no_bridge":
      return make("remote_no_bridge");
    case "local_needs_update": {
      // D730 (issue 284): the CLI is the blocker; the update is the one action when Ducter can
      // run it, else the person updates it where it was installed (one look again), and the line
      // says that instead of naming a button that isn't there.
      const line = b.canRun ? word("bridge.local_old.line", b.version ?? "", BRIDGE_LOCAL_MIN) : word("bridge.local_old.other", home || b.home || "", b.version ?? "", BRIDGE_LOCAL_MIN);
      return make("local_needs_update", { line, ...(b.canRun ? { action: "update" as const, act: "mem.health.old.go" } : {}) });
    }
    case "local_unsupported":
      return make("local_unsupported");
    case "no_space":
      return make("no_space");
    case "pick_space": // D705 (issue 284): the places as a choice live in the setup's place step.
      return make("pick_space");
    case "refused": {
      const reason = b.reason ?? "control_denied";
      // D669 (#4): policy_invalid is fixed in Mem, not by another connect (conflict and a retired
      // identity are the same: the way through is Mem).
      const settled = reason === "lifetime_inactive" || reason === "conflict" || reason === "policy_invalid";
      return make("refused", { reason, ...(settled ? { action: "none" as const, act: "" } : {}) });
    }
    case "failed":
      return make("failed");
    case "unconfirmed":
      return make("unconfirmed");
  }
  const look = memHealthLook(mem?.health, b);
  if (look.look === "signed_out" && !mem?.health?.fresh) return make("signed_out");
  if (look.look === "unreachable") return make("unreachable");
  if (look.look === "trouble") {
    // D1264: only what was seen: a real search that answered, a save that waits. 「不是你这边的问题」
    // is said of Mem's cloud; a Mem the person may run themselves is only said to be in trouble.
    const finds = mem?.health?.finds;
    const waits = !!mem?.waiting?.length;
    const facts = finds && waits ? "both" : finds ? "finds" : waits ? "waits" : "none";
    return { ...make("trouble", b?.where === "cloud" ? {} : { line: word("mem.health.trouble.own") }), quiet: true, facts: word(`mem.health.trouble.${facts}`), ...(mem?.health?.lasting ? { lasting: true as const } : {}) };
  }
  if (look.look === "old") return look.canUpdate ? make("old") : make("old_elsewhere");
  return undefined;
}

/**
 * D669 (#4): where 去 Nowledge Mem 看 goes. Cloud has a site; a local Mem and one's own server
 * live on a computer, so the tap opens the app there (server's label names the computer). Unknown
 * (a status that didn't say, or a state before it did): no link, rather than the wrong place.
 */
export function memOpenTarget(b: BridgeView | undefined): "app" | "site" | undefined {
  if (!b) return undefined;
  if (b.where === "cloud") return "site";
  if (b.where === "local" || b.state === "local_mem") return "app";
  if (b.where === "server") return "app";
  return undefined;
}

/** D646: Overview's needs for Mem's own states: what blocks the partner, with the pane that holds the fix. */
export function memNeeds(mem: MemView | undefined, b: BridgeView | undefined, home = ""): (MemWord & { page: "memory" | "peers" })[] {
  const v = memStateView(mem, b, home);
  // D755 (D705 (4)): the place pick is not an Overview need. Bridge is optional, and nothing
  // is lost while it waits; the one line lives on the setup's place step.
  return v && !v.quiet ? [v.need] : [];
}

/** D364: the first nmem that asks Mem who sent a message and what it answers (Mem #10278, research/134). */
export const MEM_NAMES = "0.10.120";

/**
 * D364: on the connected Talk with your other agents pane, an nmem older than MEM_NAMES while Mem says
 * a newer one is out: Mem's update, offered there with what it gives this pane (the sender's name, the
 * answer tied to its question). Nothing when it is current or nothing newer is out.
 */
export function peersNamesUpdate(b: BridgeView | undefined): Extract<MemUpdate, { kind: "newer" | "app" }> | undefined {
  if (b?.state !== "connected" || !isVersion(b.version) || compareVersions(b.version, MEM_NAMES) >= 0) return undefined;
  const u = memUpdate(b);
  return u && (u.kind === "newer" || u.kind === "app") ? u : undefined;
}

/** The Settings entry's line for Memory (the list row, the Mac's rail): key, or "" for its usual words. */
export function memBadge(u: MemUpdate | undefined): "" | "mem.badge.newer" | "mem.badge.needed" {
  if (!u) return "";
  if (u.kind === "needed") return "mem.badge.needed";
  return u.kind === "newer" || u.kind === "app" ? "mem.badge.newer" : "";
}

/**
 * D332: 和你的其他 agent 通信 / Talk with your other agents shows by who: to the person who runs AI agents of their own
 * (own: Ducter saw their records here, or Mem's plugin in one of their agents), to anyone another agent
 * has written to or who stopped listening to one, and while the partner is connected (or answers
 * elsewhere). Everyone else meets one quiet line on the Partner page instead (J6).
 */
export function peersShown(peers: PeersSettings | undefined, b: BridgeView | undefined, seen: boolean, own: boolean): boolean {
  if (!peers) return false;
  if (seen || peers.muted.length > 0) return true;
  if (b && ["connected", "disconnecting", "elsewhere", "unconfirmed"].includes(b.state)) return true;
  return own;
}

/** D332: whether the person runs AI agents of their own: their records here, or Mem's plugin in one. */
export function ownsAgents(ownAgents: readonly string[], devices: { harnesses: { harness: string; mem?: { state: string } }[] }[]): boolean {
  return ownAgents.length > 0 || devices.some((d) => d.harnesses.some((h) => h.mem?.state === "installed" || h.mem?.state === "update"));
}

/**
 * D332: what the pane is about, in one word: on (connected: what came and went, what to say, the
 * switch), off (the person switched it off), getting (Mem isn't ready yet: one sentence of value and
 * the step that gets it, in place), joining (Mem is ready and the home connects by itself), problem
 * (one row, its one fix), none (no Mem answer at all: memory is off).
 */
export type PeersPhase = "on" | "off" | "getting" | "joining" | "problem" | "none";

/**
 * D340: whether the switch shows on. A home that isn't the person's own (a scratch or second home)
 * never connects by itself: while Mem is ready there it shows off, and flipping it on is the ask.
 */
export function peersSwitchOn(reach: string | undefined, b: BridgeView | undefined): boolean {
  return reach !== "off" && !(b?.state === "ready" && b.asks);
}

export function peersPhase(b: BridgeView | undefined, switchOn: boolean): PeersPhase {
  if (!b) return "none";
  if (b.state === "connected" || b.state === "disconnecting") return switchOn || b.state === "connected" ? "on" : "off";
  if (!switchOn) return "off";
  switch (b.state) {
    case "install_mem":
    case "installing":
    case "update_mem":
    case "updating":
    case "sign_in":
    case "signing_in":
      return "getting";
    case "ready":
    case "connecting":
      return "joining";
  }
  return "problem"; // local_mem, no_space, refused, failed, unconfirmed, elsewhere
}

/** D332: one exchange with another agent, as 最近 / Recently lists it: who (its name, else the tool it runs in), which way, its words, when, where it leads. */
// D448: tasksent, a task's own message Ducter carried; taskin, an answer that went into that task.
export type Handoff = { seq: number; at: string; agent: string; host?: string; way: "in" | "sent" | "replied" | "tasksent" | "taskin"; words: string; taskId?: string; mine?: boolean; role?: string; selfNamed?: boolean; state?: OutState };
/** D433: an outgoing message that hasn't plainly gone: still going, being checked, given up on, or refused. */
export type OutState = "waiting" | "sending" | "unknown" | "unconfirmed" | "failed" | "back";

/**
 * What another agent is called, in this order: its own name in Mem (the sender's agent, else the readable
 * sender), else the tool it runs in when Mem says (`host`: "Claude Code 里的 agent"), else nothing (unnamed).
 * nmem stores a sender it can't name as "another agent"; that is no name.
 */
export function peerCalled(b: { agent?: string; from?: string; to?: string; host?: string }, dir: "in" | "out" = "in"): { name?: string; host?: string } {
  const named = (dir === "in" ? [b.agent, b.from] : [b.agent, b.to]).find((x) => x && x.trim() && x !== "another agent");
  if (named) return { name: named };
  return b.host ? { host: b.host } : {};
}

/**
 * D332: the latest exchanges with the person's other agents, both ways, newest first: what one sent the
 * partner, what the partner sent or answered. Only what really went: never a draft still waiting for the
 * person's tap, one that didn't go, or one set aside or muted.
 */
export function recentHandoffs(
  channel: { ev: { seq: number; ts: string }; peer?: { direction: "in" | "out"; agent?: string; host?: string; from?: string; to?: string; text: string; taskId?: string; decisionId?: string; state?: string; mine?: boolean; role?: string; selfNamed?: boolean } }[],
  limit = 5,
  outOps?: ReadonlyMap<string, { seq: number; ts: string; b: { direction: "in" | "out"; agent?: string; host?: string; to?: string; text: string; taskId?: string; decisionId?: string; state?: string; mine?: boolean; role?: string; selfNamed?: boolean } }>,
): Handoff[] {
  const out: Handoff[] = [];
  // D433: what went out and hasn't plainly gone yet joins the list with its state, so the person sees it.
  const unsent: typeof channel = [];
  for (const o of outOps?.values() ?? []) if (o.b.state && o.b.state !== "sent") unsent.push({ ev: { seq: o.seq, ts: o.ts }, peer: o.b });
  if (unsent.length) channel = [...channel, ...unsent].sort((a, b) => a.ev.seq - b.ev.seq);
  for (let i = channel.length - 1; i >= 0 && out.length < limit; i--) {
    const e = channel[i]!;
    const p = e.peer;
    if (!p) continue;
    // D418: a contact test answered by code (and its answer) is a check, not an exchange worth listing.
    const pending = p.direction === "out" && (p.state === "waiting" || p.state === "sending" || p.state === "unknown" || p.state === "unconfirmed" || p.state === "failed") ? (p.state as OutState) : undefined;
    if (p.direction === "in" ? p.state === "early" || p.state === "set_aside" || p.state === "muted" || p.state === "ping" : (p.state !== undefined && p.state !== "sent" && p.state !== "followed" && !pending) || (p as { ack?: boolean }).ack) continue;
    const words = p.text.replace(/\s+/g, " ").trim();
    if (!words) continue;
    const who = peerCalled(p, p.direction);
    out.push({ seq: e.ev.seq, at: e.ev.ts, agent: who.name ?? "", ...(who.host ? { host: who.host } : {}), way: (p as { by?: string }).by === "task" ? "tasksent" : p.direction === "in" ? (p.state === "task" ? "taskin" : "in") : p.decisionId ? "sent" : "replied", words, ...(p.taskId ? { taskId: p.taskId } : {}), ...(p.mine ? { mine: true } : {}), ...(p.selfNamed ? { selfNamed: true } : {}), ...(p.role ? { role: p.role } : {}), ...(pending ? { state: pending } : {}) });
  }
  return out;
}

/**
 * D433: the tools whose Nowledge Mem plugin carries Bridge today (research/66 §10, research/183): they can reach
 * the partner. D555 (research/226): Antigravity's since its plugin 0.1.4 (`/nmem-bridge-chat`). Mem's own plugin
 * check doesn't list Antigravity, so its row says yes only from Mem's contact list or an exchange. D576: pi's since
 * its plugin 0.8.20 (its `bridge` skill, MEM_BRIDGE_SKILL): it stands as the others do, from its plugin's version.
 */
export const BRIDGE_TOOLS = ["claude-code", "codex", "antigravity", "pi"] as const;
/**
 * D433: tools the person may run whose Mem plugin has no Bridge yet: they share the memory but can't pass a message.
 * D576: none today (pi joined BRIDGE_TOOLS); the relay and none rows stay for the next such tool.
 */
export const NO_BRIDGE_TOOLS: readonly string[] = [];
export const TOOL_NAME: Record<string, string> = { "claude-code": "Claude Code", codex: "Codex", pi: "pi", antigravity: "Antigravity" };

/**
 * D433: 能找到{name}的 / Who can reach {name}: one row per AI tool the person runs (on any computer of
 * theirs, or their own records here), in a fixed order. can: its Mem plugin carries Bridge and is in;
 * install: it carries Bridge but isn't in on that device (one tap); unknown: Mem's check hasn't said;
 * none: its Mem plugin can't pass messages yet (Mem's to add). last: the newest exchange with it.
 * D448: relay: its Mem plugin can't, but it is signed in on a computer of Ducter's, so the tasks Ducter
 * runs on it pass messages through Ducter; the person's own sessions of it outside Ducter still can't.
 */
// D560: box "open": Mem has an active connection labelled with this tool (core reads `bridge connections
// list`); nothing else is ever said of it (a "closed" from an older home is not a fact and is dropped).
// back: whether the partner's replies reach it (agentBack): yes, next (its next session will), old (its
// plugin's update is the fix), unknown. update: Mem offers a newer plugin there; busy: that update is running.
export type ReachRow = { harness: string; tool: string; can: "yes" | "install" | "unknown" | "none" | "relay"; device?: string; deviceName?: string; last?: string; box?: "open" | "closed"; back?: AgentBack; update?: true; busy?: true };
type MemLine = { state: string; version?: string; taskId?: string; busy?: boolean };
export function reachRows(
  devices: { id: string; name: string; home?: boolean; harnesses: { harness: string; installed: boolean; loggedIn: boolean; mem?: MemLine }[] }[],
  ownAgents: readonly string[],
  recent: readonly Pick<Handoff, "agent" | "host" | "at">[],
  boxes: readonly { harness: string; open: boolean }[] = [],
): ReachRow[] {
  const ds = [...devices].sort((a, b) => Number(!!b.home) - Number(!!a.home));
  const out: ReachRow[] = [];
  for (const h of [...BRIDGE_TOOLS, ...NO_BRIDGE_TOOLS] as string[]) {
    const here = ds.flatMap((d) => d.harnesses.filter((x) => x.harness === h && x.installed && x.loggedIn).map((x) => ({ d, x })));
    const mb = boxes.find((x) => x.harness === h && x.open);
    const box = mb ? { box: "open" as const } : {};
    if (!here.length && !ownAgents.includes(h) && !mb) continue;
    const tool = TOOL_NAME[h]!;
    const last = recent.find((r) => r.host === tool || new RegExp(`\\b${tool.replace(/ /g, "\\s*")}\\b`, "i").test(r.agent))?.at;
    const at = last ? { last } : {};
    if (!(BRIDGE_TOOLS as readonly string[]).includes(h)) {
      out.push({ harness: h, tool, can: here.length ? "relay" : "none", ...at });
      continue;
    }
    // D444: Mem listing its mailbox as open is the plainest proof it can reach the partner.
    const plugged = here.filter((v) => v.x.mem?.state === "installed" || v.x.mem?.state === "update");
    if (plugged.length || last || mb) {
      // D470: the computer where it is signed in with the plugin, home first. D560: a message that came
      // from one of its sessions (Mem's `sender.host`) is a fact that replies reach it: they go back to that session.
      const on = plugged.find((v) => v.x.mem?.state === "update") ?? plugged[0] ?? here[0];
      const back = agentBack(h, { open: !!mb, heard: recent.some((r) => r.host === tool), versions: plugged.map((v) => v.x.mem?.version) });
      const update = plugged.some((v) => v.x.mem?.state === "update");
      const busy = plugged.some((v) => !!v.x.mem?.taskId || !!v.x.mem?.busy);
      out.push({ harness: h, tool, can: "yes", ...at, ...box, ...(back !== "unknown" ? { back } : {}), ...(update ? { update: true as const } : {}), ...(busy ? { busy: true as const } : {}), ...(on ? { device: on.d.id, deviceName: on.d.name } : {}) });
      continue;
    }
    const off = here.find((v) => v.x.mem?.state === "absent");
    out.push(off ? { harness: h, tool, can: "install", device: off.d.id, deviceName: off.d.name, ...box } : { harness: h, tool, can: "unknown", ...box });
  }
  return out;
}

/**
 * D433: when the other computer that receives the partner's mail was last seen by Nowledge Mem
 * (`bridge connections list --include-activity`): quiet for over a day reads as away.
 */
export const AWAY_MS = 24 * 3_600_000;
export const awayFor = (seenAt: number | undefined, now = Date.now()): boolean => seenAt !== undefined && now - seenAt > AWAY_MS;

/** The noted lines by when: today (this computer's day), this week (the last 7 days), earlier. */
export type NotedGroup<T> = { when: "today" | "week" | "earlier"; items: T[] };

export function groupNoted<T extends { at: string }>(noted: T[], now: Date = new Date()): NotedGroup<T>[] {
  const day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const week0 = day0 - 6 * 86_400_000;
  const out: NotedGroup<T>[] = [];
  for (const n of noted) {
    const at = Date.parse(n.at);
    const when = Number.isNaN(at) ? "earlier" : at >= day0 ? "today" : at >= week0 ? "week" : "earlier";
    const last = out.at(-1);
    if (last?.when === when) last.items.push(n);
    else out.push({ when, items: [n] });
  }
  return out;
}

/**
 * D304: the 想起了 / Remembered line's key and arguments: who it is from (the person's words to the
 * partner, another AI tool, the person's own note), and the day, when Mem has it.
 */
export function recallLine(r: { by: "said" | "tool" | "you"; from?: string; thread?: true }, date: string): { key: string; args: string[] } {
  // D433: a past conversation with another AI tool: 想起了你 11月12日 和 Codex 聊的.
  if (r.thread && r.from) return { key: `recall.thread${date ? "" : ".any"}`, args: [r.from, ...(date ? [date] : [])] };
  const by = r.by === "tool" && !r.from ? "you" : r.by;
  const key = `recall.${by}${date ? "" : ".any"}`;
  const args = by === "tool" ? [r.from!, ...(date ? [date] : [])] : date ? [date] : [];
  return { key, args };
}

/**
 * D799: the lines of a past conversation the answer leaned on (D433), for its card: who said each
 * ("you", or the tool's own name) and the words. Only for a thread line whose tool Mem named; at most
 * two, never a blank one. An older line without lines gives none, and the card stays as it was.
 */
export function threadLines(r: { by: "said" | "tool" | "you"; from?: string; thread?: true; lines?: { who: "user" | "assistant"; text: string }[] }): { who: string; text: string }[] {
  if (!r.thread || !r.from) return [];
  const out: { who: string; text: string }[] = [];
  for (const l of r.lines ?? []) {
    const text = l.text.trim();
    if (text) out.push({ who: l.who === "user" ? "you" : r.from, text });
    if (out.length >= 2) break;
  }
  return out;
}

/** D304: 这周记下的: the noted lines of the last 7 days, newest first (as the Memory page's this week). */
export function weekNoted<T extends { at: string }>(noted: T[], now: Date = new Date()): T[] {
  return groupNoted(noted, now).filter((g) => g.when !== "earlier").flatMap((g) => g.items);
}

/** D321: what it knows about the person, as the Memory page's groups, in a fixed order; empty kinds left out. */
export const ABOUT_KINDS = ["preference", "decision", "fact", "other"] as const;
export type AboutKind = (typeof ABOUT_KINDS)[number];
export function aboutGroups<T extends { kind: AboutKind }>(items: T[]): { kind: AboutKind; items: T[] }[] {
  return ABOUT_KINDS.map((kind) => ({ kind, items: items.filter((x) => x.kind === kind) })).filter((g) => g.items.length > 0);
}

/** D321: who a memory is from, as the page's key and argument. */
export function bySource(x: { by: "said" | "tool" | "you" | "mem"; from?: string }): { key: string; args: string[] } {
  if (x.by === "tool" && x.from) return { key: "mem.by.tool", args: [x.from] };
  return { key: `mem.by.${x.by === "tool" ? "you" : x.by}`, args: [] };
}

export type TryAgent = { harness: "claude-code" | "codex"; plugin?: "on" | "off"; device?: string };

/**
 * D321: the agents 试试看 names, from the person's computers: Claude Code and Codex where they're signed
 * in, each with whether Mem's plugin is in it somewhere (on), missing where it's signed in (off, with
 * the computer to put it on, the home first), or unknown (Mem's check can't tell).
 */
export function tryAgents(devices: { id: string; name: string; home?: boolean; harnesses: { harness: string; installed: boolean; loggedIn: boolean; mem?: { state: string } }[] }[]): TryAgent[] {
  const out: TryAgent[] = [];
  const ds = [...devices].sort((a, b) => Number(!!b.home) - Number(!!a.home));
  for (const h of ["claude-code", "codex"] as const) {
    const here = ds.flatMap((d) => d.harnesses.filter((x) => x.harness === h && x.installed && x.loggedIn).map((x) => ({ d, x })));
    if (!here.length) continue;
    if (here.some((v) => v.x.mem?.state === "installed" || v.x.mem?.state === "update")) out.push({ harness: h, plugin: "on" });
    else {
      const off = here.find((v) => v.x.mem?.state === "absent");
      out.push(off ? { harness: h, plugin: "off", device: off.d.id } : { harness: h });
    }
  }
  return out;
}

/**
 * D470: who reaches whom, read off a reach row: the way from the agent to the partner (`to`) and back
 * (`back`), each yes, no, or not known yet; and the one fix Ducter can start when a way is missing:
 * install (Mem's plugin isn't in it) or, D560, update (its plugin is older than the one whose sessions
 * receive, and Mem offers the newer one there). An agent whose next session will hear back is `soon`.
 */
export type Way = "yes" | "no" | "soon" | "unknown";
export type Ways = { to: Way; back: Way; fix?: "install" | "update" };
// D576: an agent whose plugin carries Bridge itself (pi, MEM_BRIDGE_SKILL): older than that, it can't write either.
type Reach = Pick<ReachRow, "can" | "box" | "device" | "back" | "update"> & { harness?: string };
export function reachWays(r: Reach): Ways {
  switch (r.can) {
    case "yes": {
      const back = r.back ?? (r.box === "open" ? "yes" : "unknown");
      const to = r.harness && MEM_BRIDGE_SKILL[r.harness] && back === "old" ? "no" : "yes";
      if (back === "old") return { to, back: "no", ...(r.device && r.update ? { fix: "update" as const } : {}) };
      return { to: "yes", back: back === "next" ? "soon" : back };
    }
    case "install":
      return { to: "no", back: "no", ...(r.device ? { fix: "install" as const } : {}) };
    case "unknown":
      return { to: "unknown", back: "unknown" };
  }
  return { to: "no", back: "no" }; // none, relay: the person's own sessions of it can't pass messages
}

/**
 * D489: how one agent stands with the partner, said as what the person gets: both (it hands the partner
 * work and hears back), D560: next (it hands work; its next session will hear back: nothing to tap), old
 * (it hands work; its plugin's update lets it hear back: the one button, where Mem offers the update),
 * to (it hands work; Mem hasn't said about the way back), install (Mem's plugin is missing), unknown
 * (Mem's check hasn't said), relay (no Bridge in its Mem plugin, but Ducter's own tasks on it pass
 * messages through Ducter), none (no Bridge in its Mem plugin: Mem's to add, nothing to fix).
 * D576, an agent whose plugin carries Bridge itself (pi): ask (it hands work and reads the reply when the
 * person asks it to look: no session waits for it), talk (its plugin's update lets it pass messages at all:
 * the one button).
 */
export type Standing = "both" | "ask" | "next" | "old" | "talk" | "to" | "install" | "unknown" | "relay" | "none";
export function standing(r: Reach): Standing {
  if (r.can === "relay" || r.can === "none") return r.can;
  const w = reachWays(r);
  const skill = !!r.harness && !!MEM_BRIDGE_SKILL[r.harness];
  if (w.to === "yes") return w.back === "yes" ? (skill ? "ask" : "both") : w.back === "soon" ? "next" : w.back === "no" ? "old" : "to";
  if (skill && r.can === "yes" && w.back === "no") return "talk";
  return r.can === "install" ? "install" : "unknown";
}

/** D470: the rows split by how they stand: both ways, one way (it reaches the partner, the answers can't go back), not yet. */
export function reachSplit(rows: readonly ReachRow[]): { both: ReachRow[]; oneWay: ReachRow[]; notYet: ReachRow[] } {
  const both: ReachRow[] = [];
  const oneWay: ReachRow[] = [];
  const notYet: ReachRow[] = [];
  for (const r of rows) {
    if (!(BRIDGE_TOOLS as readonly string[]).includes(r.harness)) continue; // a tool whose plugin has no Bridge: Mem's to add
    const w = reachWays(r);
    if (w.to === "yes" && w.back === "no") oneWay.push(r);
    else if (w.to === "yes") both.push(r);
    else notYet.push(r);
  }
  return { both, oneWay, notYet };
}

/**
 * D470: what came of one exchange. For a request that came in: a task (taskId), the partner's answer
 * (its words, and its send state when it hasn't plainly gone), a card waiting on the person, the person
 * said not now (held), went ahead (go), the partner told the person and waits on them (told), or nothing
 * yet. For a question the partner (or a task of its) sent: its answer, still waiting, or it didn't go.
 */
export type ExOutcome =
  | { kind: "task"; taskId: string }
  | { kind: "replied"; words: string; state?: OutState }
  | { kind: "card" }
  | { kind: "held" }
  | { kind: "go" }
  | { kind: "told" }
  | { kind: "none" }
  | { kind: "answered"; words: string }
  | { kind: "waiting" }
  | { kind: "notsent"; state: OutState };
/** D470: one exchange in a thread: what was asked (its words), which way, and what came of it. */
export type Exchange = { seq: number; at: string; way: "in" | "asked" | "taskasked"; words: string; taskId?: string; outcome: ExOutcome;
  /** D619: the message this row shows that Ducter sent (a reply, a claim or the question itself). */
  sent?: { opId?: string; messageId?: string } };
/** D470: the exchanges with one agent, newest first, and who it is. */
export type Thread = { key: string; agent: string; host?: string; mine?: boolean; role?: string; selfNamed?: boolean; at: string; items: Exchange[] };

type PeerBody = { direction: "in" | "out"; messageId?: string; inReplyTo?: string; agent?: string; host?: string; from?: string; to?: string; text: string; taskId?: string; decisionId?: string; state?: string; mine?: boolean; role?: string; selfNamed?: boolean; by?: string; ack?: boolean; opId?: string; dropped?: string };
type FeedEntry = { ev: { seq: number; ts: string }; peer?: PeerBody; ai?: unknown; user?: unknown };

const OUT_STATES: readonly string[] = ["waiting", "sending", "unknown", "unconfirmed", "failed"];
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** D1265: the letter this row shows that waits for Nowledge Mem, and can still be taken back. */
export const keptLetter = (x: Exchange): string | undefined => ("state" in x.outcome && x.outcome.state === "waiting" ? x.sent?.opId : undefined);

/**
 * D470: the exchanges with the person's other agents as threads, one per agent, newest thread first,
 * each with its latest `per` exchanges and what came of each. Read only from what the clients already
 * hold (the conversation's bridge_msg lines, a task's own, the out-ops that haven't plainly gone, and
 * the decisions asked for a message): no new protocol.
 */
export function exchangeThreads(
  feed: readonly FeedEntry[],
  outOps?: ReadonlyMap<string, { seq: number; ts: string; b: PeerBody }>,
  decisions: Iterable<{ asker?: { messageId: string }; resolved?: { option: string } }> = [],
  per = 3,
): Thread[] {
  const all: FeedEntry[] = [...feed];
  for (const o of outOps?.values() ?? []) if (o.b.state && o.b.state !== "sent") all.push({ ev: { seq: o.seq, ts: o.ts }, peer: o.b });
  all.sort((a, b) => a.ev.seq - b.ev.seq);
  // One line per out-op: its latest state wins.
  const byOp = new Map<string, FeedEntry>();
  for (const e of all) if (e.peer?.direction === "out" && e.peer.opId) byOp.set(e.peer.opId, e);
  const live = all.filter((e) => !(e.peer?.direction === "out" && e.peer.opId && byOp.get(e.peer.opId) !== e));
  const asked = new Map<string, { resolved?: { option: string } }>();
  for (const d of decisions) if (d.asker?.messageId) asked.set(d.asker.messageId, d);
  const outIds = new Set<string>();
  const outsTo = new Map<string, PeerBody[]>();
  const insTo = new Map<string, PeerBody>();
  for (const e of live) {
    const p = e.peer;
    if (p?.direction === "out" && p.messageId) outIds.add(p.messageId);
    if (!p?.inReplyTo) continue;
    if (p.direction === "out") outsTo.set(p.inReplyTo, [...(outsTo.get(p.inReplyTo) ?? []), p]);
    else insTo.set(p.inReplyTo, p);
  }
  const outState = (p: PeerBody): OutState | undefined => (p.dropped === "back" ? "back" : p.state && OUT_STATES.includes(p.state) ? (p.state as OutState) : undefined);
  const threads = new Map<string, Thread>();
  for (let i = 0; i < live.length; i++) {
    const e = live[i]!;
    const p = e.peer;
    if (!p || p.ack) continue;
    const words = oneLine(p.text);
    if (!words) continue;
    let item: Exchange;
    if (p.direction === "in") {
      if (p.state === "early" || p.state === "set_aside" || p.state === "muted" || p.state === "ping" || p.state === "held" || p.state === "task") continue;
      if (p.inReplyTo && outIds.has(p.inReplyTo)) continue; // an answer: said on its question
      const outs = (p.messageId && outsTo.get(p.messageId)) || [];
      const claim = outs.find((o) => o.taskId);
      const reply = outs[outs.length - 1];
      const card = p.messageId ? asked.get(p.messageId) : undefined;
      let outcome: ExOutcome = { kind: "none" };
      let sent: Exchange["sent"];
      if (claim?.taskId) (outcome = { kind: "task", taskId: claim.taskId }), (sent = { ...(claim.opId ? { opId: claim.opId } : {}), ...(claim.messageId ? { messageId: claim.messageId } : {}) });
      else if (reply) {
        const st = outState(reply);
        outcome = { kind: "replied", words: oneLine(reply.text), ...(st ? { state: st } : {}) };
        sent = { ...(reply.opId ? { opId: reply.opId } : {}), ...(reply.messageId ? { messageId: reply.messageId } : {}) };
      } else if (card) outcome = card.resolved ? { kind: card.resolved.option === "go" ? "go" : "held" } : { kind: "card" };
      else {
        // The partner spoke to the person about it before the person's next word: it waits on them.
        for (let j = i + 1; j < live.length; j++) {
          const n = live[j]!;
          if (n.user) break;
          if (n.ai) {
            outcome = { kind: "told" };
            break;
          }
        }
      }
      item = { seq: e.ev.seq, at: e.ev.ts, way: "in", words, ...(p.taskId ? { taskId: p.taskId } : {}), outcome, ...(sent ? { sent } : {}) };
    } else {
      if (p.inReplyTo || p.state === "pending" || p.state === "held" || p.state === "followed") continue;
      const st = outState(p);
      const ans = p.messageId ? insTo.get(p.messageId) : undefined;
      const outcome: ExOutcome = st && st !== "sending" ? { kind: "notsent", state: st } : ans ? { kind: "answered", words: oneLine(ans.text) } : { kind: "waiting" };
      item = { seq: e.ev.seq, at: e.ev.ts, way: p.by === "task" ? "taskasked" : "asked", words, ...(p.taskId ? { taskId: p.taskId } : {}), outcome, ...((p.opId || p.messageId) ? { sent: { ...(p.opId ? { opId: p.opId } : {}), ...(p.messageId ? { messageId: p.messageId } : {}) } } : {}) };
    }
    const who = peerCalled(p, p.direction);
    const key = who.name ?? (who.host ? `host:${who.host}` : "someone");
    const th: Thread = threads.get(key) ?? { key, agent: who.name ?? "", ...(who.host ? { host: who.host } : {}), at: e.ev.ts, items: [] };
    if (p.mine) th.mine = true;
    if (p.selfNamed) th.selfNamed = true;
    if (p.role) th.role = p.role;
    th.at = e.ev.ts;
    th.items.unshift(item);
    threads.set(key, th);
  }
  return [...threads.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((t) => ({ ...t, items: t.items.filter((x, i) => i < per || keptLetter(x)) }));
}

/**
 * D470: what a sender may ask the partner, by the rules in code: trusted (one of the person's own the
 * person let start work without asking, X2, up to TRUSTED_DAILY a day), own (one of theirs: work waits
 * for the person's Go), team (a teammate's agent let through, D334: questions only, never work), muted.
 */
export type Trust = "trusted" | "own" | "team" | "muted";
/** The partner's own limits (packages/partner/src/bridge-out.ts; a test keeps them equal): messages a day per sender, tasks a day a trusted agent may start. */
export const SENDER_DAILY = 20;
export const TRUSTED_DAILY = 5;
export function trustOf(th: Pick<Thread, "agent" | "mine">, peers: Pick<PeersSettings, "trusted" | "muted"> | undefined): Trust {
  if (peers?.muted.includes(th.agent)) return "muted";
  if (!th.mine) return "team";
  return peers?.trusted.includes(th.agent) ? "trusted" : "own";
}

/** research/244 §5.2: Ducter's own partner/task/helper traffic is never a conversation line. */
export const peerInConversation = (b: { local?: boolean }): boolean => !b.local;

/**
 * D470: the conversation's request lines the partner's own next words already say: an incoming request
 * (no card asked for it) followed by the partner's message before the person's next word. Its line gives
 * way to one quiet origin line over that message (the seq of the message, mapped to the request's body).
 */
export function spokenPeers<B extends { direction: "in" | "out"; state?: string; messageId?: string; local?: boolean }>(
  channel: readonly { ev: { seq: number }; peer?: B; ai?: unknown; user?: unknown }[],
  asked: (messageId: string) => boolean,
): { hidden: Set<number>; origin: Map<number, B> } {
  const hidden = new Set<number>();
  const origin = new Map<number, B>();
  for (let i = 0; i < channel.length; i++) {
    const p = channel[i]!.peer;
    if (!p || !peerInConversation(p) || p.direction !== "in" || p.state || (p.messageId && asked(p.messageId))) continue;
    for (let j = i + 1; j < channel.length; j++) {
      const n = channel[j]!;
      if (n.user) break;
      if (n.peer?.direction === "in") break; // another request came first: each keeps its line
      // D667 (research/247 Brief A, rule 3): the origin belongs to the message whose
      // `replyTo` is this request. A later message for the person carries no origin, and the
      // request keeps its own line rather than being hidden under words that never answered it.
      const ai = n.ai as { replyTo?: number } | undefined;
      if (ai && ai.replyTo === channel[i]!.ev.seq) {
        hidden.add(channel[i]!.ev.seq);
        if (!origin.has(n.ev.seq)) origin.set(n.ev.seq, p);
        break;
      }
    }
  }
  return { hidden, origin };
}

/**
 * D757 (research/258 item 3): when the last message arrived, in words (上一条 3 分钟前到 /
 * Last message arrived 3 min ago) for the quiet line under the Nowledge Mem card. No message yet is
 * said plainly, never as an old arrival.
 */
export function arrivalLine(L: Strings, lastArrival: number | undefined, now = Date.now()): string {
  return lastArrival ? L.t("peers.arrived", ago(L, new Date(lastArrival).toISOString(), now)) : L.t("peers.arrived.none");
}

/** One place Mem won't let this home read (D334's `unread`), as the pane's one-fix row. */
export interface UnreadRow {
  label: string;
  /** D757: a recheck is the fix when Mem just backed off (a 404) or named nothing; a named refusal is Mem's step. */
  retry: boolean;
}

/** D757: the unread places, each its own quiet row with 再试一次 where a recheck helps. */
export function unreadRows(b: BridgeView | undefined): UnreadRow[] {
  if (b?.state !== "connected") return [];
  return (b.unread ?? []).map((u) => ({ label: u.label, retry: u.status === 404 || !u.code }));
}
