// The partner's Bridge port: requests from the user's other agents through Nowledge Bridge
// (design/bridge.md). On once the user connected the persona in Settings › 伙伴 (D205, core's
// bridge-link.ts runs that one `bridge connections connect` on their tap), or forced with
// DUCTER_BRIDGE=1 and DUCTER_BRIDGE_CONTEXT naming an Agent Context the user approved with nmem.
//
// Boundary
//   - The persona is the addressee (principle 17): Ducter uses the persona's Agent mailbox
//     (`nmem bridge inbox/open/reply`), never a native-session mailbox. Harness sessions are
//     caches (principle 1); an address bound to one would die at the next re-cut.
//   - The partner never sets anything up. It never calls `bridge setup --enable`, `session prepare`,
//     `agents enroll` or `keys create`. It reads the persona's inbox and replies to a message that
//     is already in the Log. It may also run `contacts` (read-only) and `send`, but `send` runs only
//     after the user tapped Go on a card naming the recipient (D105), and passive `setup` once to
//     learn the user's own member. After an unknown outcome it runs `outbox`, `inspect` and
//     `resume` on the same original, never a second send (D106). The Agent Context (identity +
//     exact Space) is the user's; Ducter passes its name and nothing else.
//   - A message body is untrusted task context from another agent, never the user's permission.
//     The partner can't open a task from it in a turn the user hasn't spoken in (partner.ts).
//   - The Log is the ledger: a message id already logged as `bridge_msg` is never opened again,
//     so a restart or a second check can't duplicate a message.
//   - Every failure comes back as { ok: false }; nothing here throws into a turn or a check.
//   - Tests inject a fake BridgeClient or point `bin` at a stub; nothing in tests reaches Mem.
//
// The nmem JSON shapes below are read tolerantly. nmem 0.10.118 against Mem Cloud (VERIFIED
// 2026-11-13, research/66 §7): `bridge inbox` lists `messages[]` of `{message}` only; `bridge open`
// returns `{message, body, reply_to, outgoing}` with no sender at all, `reply_to` being the message's
// own handle. Sender fields read below come from older shapes and stay as fallbacks (research/31).
// Mem PR #10278 (merged 2026-11-15, deployed on Mem Cloud; in the CLI after 0.10.119, research/66 §8):
// `inbox` messages and `open` add `sender: {actor_id, member?, agent?, agent_id?}` and `in_reply_to`
// (the actual parent; `reply_to` stays the message itself); contact cards add `agent_id` and
// `mailbox_available` (false = no registered mailbox now: no send arguments). Read below (D294).
//
// D334: the address is the identity, not the Space. A context reads one Space's inbox, so the client
// holds one context per Space the home reads (core's bridge-link.ts finds them) and reads each; every
// message keeps the Space it came in, and a reply, an open, an inspect or a resume runs with that
// Space's context. Contacts are looked up in every Space (`--all-spaces`); a send runs with the
// context of the Space its card came from. With Mem's one inbox for every Space (#10402, `wide`), the
// first context reads them all with `inbox --all-spaces` and the Space comes from each message.
//
// D400 (nmem 0.10.121, research/161): #10402 shipped as the default `bridge inbox` ("List incoming
// identity mail across currently authorized Spaces"), with no `--all-spaces`. Its help's words (or
// `--watch`) mean wide, whatever the connection says: one plain `inbox` with the home's context, each
// message's own Space, and an entry's `open_args` / `reply_args_prefix` (Mem's own argv) used for its
// open and reply. `--wait` takes 1–5 s there, so a wait is clamped to what the help states; `--watch`
// (JSON lines, never acknowledges) is the long-poll when offered. The plain-text "Select your approved
// Agent Context…" is `not_configured`; "Identity inbox cursor no longer matches…" restarts the read
// from page one. Contacts take the grouped default (one card per identity) first, `--all-spaces` after.
//
// D557 (nmem 0.10.123 against Mem Cloud, VERIFIED 2026-11-25 in the live trial that passed every check,
// research/226 §4): an identity-inbox entry is `{message, reference, sequence, space_id, state,
// eligible, mine, read, in_reply_to, created_at_us, expires_at_ms, open_args, reply_args_prefix,
// sender}`; `open` is `{message, body, reply_to, in_reply_to, sender, space_id, created_at_us,
// outgoing, status_observed_at_us, outcome_unknown}`; `sender` is `{actor_id, member: "Member <id>",
// agent, agent_id, host?}` (`host` only on a native session: "claude-code", its `agent` the generic
// "Bridge agent"); `in_reply_to` is null on an original and the parent's id on an answer. So a
// sender's tool is read from `sender.host` alone, a message's time from `created_at_us`, and on nmem
// 0.10.120 or later every message is in the linked shape (D249 (5)'s maybe-answered rule keeps only
// older CLIs). The other fallbacks above stay for nmem 0.10.118 and 0.10.119, which still run.
import type { BridgePlace, BridgeWhere } from "../../protocol/src/internal.ts";
import { randomUUID } from "node:crypto";
import { nmemEnv } from "./memory.ts";
import { ownAgentSelf } from "../../protocol/src/peer-self.ts";

export interface BridgeMessage {
  messageId: string; // the CLI's message handle (what `open` and `reply` take)
  from: string; // a readable sender: agent and member as the CLI returns them
  agent?: string; // the sending agent's own name
  host?: string; // the tool it runs in ("Claude Code"), when Mem says so and it has no name of its own
  mine?: boolean; // the sender belongs to the user (same member as the persona's owner)
  text: string; // clipped
  sentAt?: string;
  inReplyTo?: string; // set when this answers a message we sent (the CLI's in_reply_to)
  /**
   * D364: Mem's linked representation (nmem 0.10.120+, #10278) said `in_reply_to: null`: an original,
   * not an answer to anything Ducter sent.
   */
  linked?: true;
  space?: string; // D334: the exact Space it came in (its reply goes back there)
  spaceLabel?: string;
  shared?: boolean; // D334: it came in a Space the person shares with others (not their own place)
  member?: string; // D334: the sender's member by name, when Mem names one (never an id)
  /** D418: an own agent Mem doesn't name, by what its message says it is: `agent` its tool, `role` the rest. */
  selfNamed?: true;
  role?: string;
  /** D418: Mem's reply argv for it (`reply_args_prefix`), kept in the Log so a reply after a restart still goes Mem's way. */
  route?: string[];
  /** D444: what it hands over from Mem (references in its words or among Mem's typed references; a shared plan's card). */
  refs?: MessageRef[];
  /** D494: it came to one of the person's helpers (its id on the home), read with that helper's context. */
  helper?: string;
}

/** D444: one thing a message hands over from Nowledge Mem, before it is read. */
export interface MessageRef {
  uri?: string;
  title?: string;
  kind: "memory" | "artifact" | "thread" | "plan" | "other";
  /** D903: a shared plan's card as Mem's DocumentRef, kept whole: what `collab read --document-json` takes. */
  doc?: DocumentRef;
}

/**
 * D903: a shared document's reference as a Bridge card carries it (Mem's `bridge_im`
 * schema, VERIFIED on nmem 0.10.131: `{scope: {backend, authority, space_incarnation}, team_id,
 * document_id, generation}`). Passed back to Mem unchanged; Ducter reads only the ids.
 */
export interface DocumentRef {
  scope: Record<string, unknown>;
  team_id: string;
  document_id: string;
  generation: number;
}

/** One recipient card from `bridge contacts`: an opaque handle plus who and where, as returned. */
export interface BridgeContact {
  contact: string; // the opaque handle `send --to` takes; choosing it grants nothing
  label: string; // "agent (member)" when the member has a name, else the agent alone, for the user's card
  agent?: string;
  /** D559: the tool it runs in, when Mem says (a native session's `sender.host`): how the person reads a nameless one. */
  host?: string;
  /** D848 (nmem 0.10.129): the person's own name for a native session, as `bridge session prepare --name` set it. */
  named?: string;
  mine?: boolean; // the user's own agent
  description?: string;
  space?: string; // the exact Space the card came from, when the CLI says
  spaceLabel?: string; // D334
  spaceKind?: string; // D334: "personal" for the person's own place
  key?: string; // D334: one agent across Spaces (its id or name, and its member)
  /** D338: a card in a Space the home doesn't read (nmem 0.10.120's 404, nowledge-co/mem#10402): its answer may not reach the partner. */
  unheard?: true;
}

/** One outgoing operation as `bridge outbox` / `inspect` report it (tolerant; research/37 B8). */
export interface BridgeOp {
  operation: string; // the selector `inspect` and `resume` take
  /** D418: Mem listed this op with nothing but its selector and phase (nmem 0.10.121's outbox): only inspect tells what it is. */
  bare?: true;
  state: "sent" | "pending" | "failed" | "unknown";
  messageId?: string;
  inReplyTo?: string;
  body?: string;
  space?: string; // D334: the Space whose context's outbox listed it
  /** D555: whether the recipient opened what this op sent, where Mem gives a read receipt (nmem 0.10.123+). */
  read?: OpRead;
}

/**
 * D555 (research/226), D595: whether the recipient opened what an op sent. The contract, from Mem's
 * Bridge owner on nowledge-co/mem#11262 (2026-11-25) and VERIFIED read-only on nmem 0.10.124
 * (2026-11-26): each `outbox.operations[]` row and `inspect`'s top-level object carry
 * `receipt_available` and `read_state` (unread | partially_read | read) at the top; with a receipt,
 * `read_recipients` and `recipients` are integers (people) and `receipt_observed_at_us` the time it was
 * seen. Without one, `receipt_available: false` and `read_state: "unknown"`: a missing count is never a
 * zero. The nested `read_receipt` (the binary's older protocol, D555's guess) is read only as a fallback.
 */
export type OpRead = { state: "read" | "partly" | "unread"; count?: number; /** D619: people it went to, when Mem says (several readers read as 2/5). */ total?: number; at?: number };
export function receiptOf(o: any): OpRead | undefined {
  const nested = o?.read_receipt && typeof o.read_receipt === "object" ? o.read_receipt : o?.receipt && typeof o.receipt === "object" ? o.receipt : undefined;
  // D784 (VERIFIED live on a 0.10.127 Local server, research/private/259 §5.5): a Local outbox
  // item's `read_receipt: {state: "opened" | "unconfirmed", recipients, opened, last_read_at_us}`.
  // "opened" with a count is read (partly when fewer than all opened); "unconfirmed" with none opened
  // says nothing (Mem hasn't confirmed a read either way: never "unread").
  if (nested && typeof nested.state === "string" && /^(opened|unconfirmed)$/.test(nested.state) && Number.isInteger(nested.opened)) {
    const count = nested.opened as number;
    const total = Number.isInteger(nested.recipients) && nested.recipients >= 0 ? (nested.recipients as number) : undefined;
    if (count <= 0) return undefined;
    const at = typeof nested.last_read_at_us === "number" && nested.last_read_at_us > 0 ? Math.floor(nested.last_read_at_us / 1000) : undefined;
    return { state: total !== undefined && count < total ? "partly" : "read", count, ...(total !== undefined ? { total } : {}), ...(at ? { at } : {}) };
  }
  const r = o && typeof o === "object" && "receipt_available" in o ? o : nested;
  if (!r || typeof r !== "object" || r.receipt_available !== true) return undefined;
  const s = typeof r.read_state === "string" ? r.read_state : "";
  const state = s === "read" ? "read" : s === "partially_read" ? "partly" : s === "unread" ? "unread" : undefined;
  const rr = r.read_recipients ?? r.read_count;
  const count = Number.isInteger(rr) && rr >= 0 ? (rr as number) : Array.isArray(rr) ? rr.length : undefined;
  const rt = r.recipients;
  const total = Number.isInteger(rt) && rt >= 0 ? (rt as number) : Array.isArray(rt) ? rt.length : undefined;
  if (!state && count === undefined) return undefined;
  // D619: Mem's integer `recipients` says how many people it went to, so several readers read as
  // 2/5. A count with a larger total is partly read even if an older shape only said "read".
  const partly = count !== undefined && total !== undefined && count > 0 && count < total;
  const derived = partly ? "partly" : state;
  const at = typeof r.receipt_observed_at_us === "number" && r.receipt_observed_at_us > 0 ? Math.floor(r.receipt_observed_at_us / 1000) : undefined;
  return { state: derived ?? (count! > 0 ? "read" : "unread"), ...(count !== undefined ? { count } : {}), ...(total !== undefined ? { total } : {}), ...(at ? { at } : {}) };
}

/**
 * "busy": Mem's side couldn't take it right now and said it was NOT admitted (`outcome_unknown:
 * false`), after a short bounded retry (D294); nothing went out, so a later send is no replacement.
 * "unavailable": no answer, or Mem doesn't know; for a send or reply the outcome is UNKNOWN (D106).
 */
/**
 * D369: `stuck`: Mem said this mailbox can't be read until something on Mem's side is sorted out
 * (`cloud_mailbox_own_source_unreconciled`, VERIFIED 2026-11-18, research/139), not retryable and
 * nothing the person or Ducter can do from here; `code` is Mem's registered code, as it said it.
 */
export type BridgeFailure = {
  ok: false;
  reason: "not_configured" | "unavailable" | "busy" | "refused";
  message: string;
  operation?: string;
  code?: string;
  stuck?: true;
  /** D874: `follow` only: Mem no longer keeps this original's body (410), so it can't be followed again. */
  gone?: true;
};
export type BridgeResult<T> = ({ ok: true } & T) | BridgeFailure;

export interface BridgeClient {
  /**
   * New messages in the persona's inbox, with bodies, skipping ids the caller already has.
   * `reads`: the read status of our own sent messages, when the inbox reports it.
   * `receipts` (D619): the same rows with Mem's counts, for the quiet state beside a sent message.
   */
  /**
   * `receives` (D604): the Spaces this mailbox was read in on this check, by id and label: Mem's
   * identity inbox lists each Space it read (`spaces[]`, `status: "observed"`), or each place read.
   */
  check(known: Set<string>): Promise<BridgeResult<{ messages: BridgeMessage[]; reads?: Record<string, boolean>; receipts?: Record<string, OpRead>; stuckIn?: { code: string; space: string }; receives?: { id: string; label: string }[] }>>;
  /**
   * The handles in the inbox, without opening any (nothing is marked read). Used once, when Bridge
   * is first on for a persona: what is already there is not a request to it (B14, D170).
   */
  inboxIds?(): Promise<BridgeResult<{ ids: string[] }>>;
  /**
   * D335: whether this CLI's `bridge inbox` takes `--wait` (a long-poll; asked of Mem in
   * nowledge-co/mem#10402). Read from `inbox --help` once per nmem version, like D205's checks.
   */
  canWait?(): Promise<boolean>;
  /**
   * D335: one long-poll, `inbox --wait <seconds>` with that context (the home's when none is given):
   * the inbox's handles once something is there or the wait ends. Opens nothing; the caller checks when a handle is new to it.
   */
  /** D784: `held: false` when Mem says it didn't hold the wait (`wait_applied: false`). */
  waitInbox?(seconds: number, context?: string): Promise<BridgeResult<{ ids: string[]; held?: false }>>;
  /**
   * D335 with D334: the contexts to long-poll, one loop each: every place's own, or (wide) the
   * home's one, whose `inbox --all-spaces --wait` covers every Space. None given: one, the home's.
   */
  waitContexts?(): string[];
  /** D400: whether this CLI's `bridge inbox` takes `--watch` (nmem 0.10.121: JSON lines, never acknowledges). */
  canWatch?(): Promise<boolean>;
  /**
   * D656: whether this CLI lists `bridge follow` (nmem 0.10.125; read from its own `--help`
   * once per nmem version, like `--wait` and `--watch`). False on every older CLI.
   */
  canFollow?(): Promise<boolean>;
  /**
   * D656: one original's replies by `bridge follow <operation>` (one scan, no `--wait`; it
   * opens and acknowledges nothing). `space` is the Space it went out in: the follow runs with that
   * Space's context when the home reads it, else the home's own (the CLI follows the operation's
   * exact Space itself). `adopted: false` when the answer is not a shape this branch
   * reads: the caller then keeps the inbox path. The JSON shape is INFERRED (`design/bridge.md`)
   * until one real answer is read.
   */
  follow?(operation: string, space?: string): Promise<BridgeResult<{ messages: BridgeMessage[]; adopted: boolean }>>;
  /**
   * D848: `bridge contact-status <contact>` (nmem 0.10.129): whether Mem says this identity contact's
   * mailbox can receive now. One read-only call, never a watch and never a retry; offered only when the
   * CLI's own `contact-status --help` exits 0. A missing, refused or other answer is unknown (undefined),
   * never "offline" (D619). Named sessions are not identity contacts and are skipped by the caller.
   */
  contactStatus?(contact: string, space?: string): Promise<{ receives: true | false | undefined }>;
  /**
   * D400: one `inbox --watch` child with that context (the home's when none is given), running until
   * `stop()`. Each JSON line it prints calls `onChange` (the caller runs its usual check; nothing is
   * opened here). `ended` resolves when the child exits: ok after `stop()`, else why it ended.
   */
  watchInbox?(onChange: () => void, context?: string): { stop(): void; ended: Promise<BridgeResult<{}>> };
  /**
   * Reply to a received message; the CLI derives the recipient from that original.
   * A failure with reason "unavailable" means the outcome is UNKNOWN (D106): recover it, never resend.
   */
  reply(messageId: string, text: string, space?: string, route?: string[], request?: string): Promise<BridgeResult<{ messageId?: string; operation?: string }>>;
  /**
   * D560: which of the person's own AI tools Mem says can receive now: an active connection Mem labels
   * with that tool (`bridge connections list`, `client_label`: what a native session's prepare makes),
   * never Ducter's own identities. Only `open: true` comes back; a tool Mem says nothing about is left
   * out, never guessed closed from a name (D444's card-name reading, retired). Read only.
   */
  mailboxes?(): Promise<BridgeResult<{ list: { harness: string; open: boolean }[] }>>;
  /**
   * D444: one `nowledgemem://` reference a message handed over, resolved read-only (`resources get`):
   * Mem's title for it and its first words. undefined when Mem didn't answer.
   */
  resource?(uri: string): Promise<{ title?: string; text?: string } | undefined>;
  /**
   * D903: a shared plan a message handed over, read once, read only
   * (`collab read --online --document-json`: "without creating a writer"; never `join`, `edit` or
   * `sync`). Its title, its words and items (clipped) and Mem's version of it. undefined when Mem
   * didn't answer.
   */
  sharedPlan?(doc: DocumentRef): Promise<PlanView | undefined>;
  /** Read-only recipient discovery in every Space the home reads (D334; one bounded page each). */
  contacts?(query: string): Promise<BridgeResult<{ contacts: BridgeContact[]; more: boolean }>>;
  /** A new message to a contact handle the user confirmed on a card, sent in the card's Space. Failures as for `reply`. */
  send?(contact: string, text: string, space?: string, request?: string): Promise<BridgeResult<{ messageId?: string; operation?: string }>>;
  /** Recovery after an unknown outcome (D106): recent outgoing operations, then the one original. */
  outbox?(spaces?: string[]): Promise<BridgeResult<{ ops: BridgeOp[]; complete?: boolean }>>;
  inspect?(operation: string, space?: string): Promise<BridgeResult<{ op: BridgeOp }>>;
  /** Recover the exact operation; the CLI never sends a replacement. */
  resume?(operation: string, space?: string): Promise<BridgeResult<{ messageId?: string }>>;
}

export interface NmemBridgeOptions {
  context: string; // the approved named Agent Context (nmem --agent-context)
  /**
   * D334: every Space the home reads, each with its own context (the first is `context`'s own).
   * Default: `context` alone. wide: Mem reads every Space with one inbox (#10402).
   */
  places?: BridgePlace[];
  wide?: boolean;
  bin?: string; // default NMEM_CLI_PATH or "nmem"
  timeoutMs?: number; // per call, default CALL_TIMEOUT_MS (D409)
  maxOpen?: number; // bodies opened per check, default 5
  inboxPages?: number; // D367: inbox pages read per inbox, default 25 (20 messages each in nmem 0.10.120)
  /**
   * The user's member (id or display name), to tell the user's own agents from teammates'.
   * Default DUCTER_BRIDGE_MEMBER, else the member that passive `bridge setup` reports for the
   * persona's context. Unknown = every sender is treated as a teammate's (the safe side).
   */
  me?: string;
  env?: Record<string, string | undefined>;
  /**
   * D294: the waits before each retry of a call Mem answered "can't right now" (503, 429, `_busy`,
   * `_unavailable`, `_capacity`, `retryable`). Reads retry; a send or reply only when Mem said it was
   * not admitted (`outcome_unknown: false`), so a retry can never be a second copy. Default [400, 1200].
   */
  retryDelaysMs?: number[];
  /**
   * mem#11928 (#284): a Local send or reply whose outcome is unknown is outstanding. Core's
   * per-Space Context discovery must not run `agents context select` meanwhile: a reselected
   * Context refuses the exact replay and hides the original (D730). Called true when one is kept,
   * false once Mem answers. Never throws into a turn.
   */
  onHold?: (on: boolean) => void;
}

/** Mem's error answer, flat (`{error_code, http_status, retryable, outcome_unknown}`) or under
 *  `upstream` (a send's 409/503, VERIFIED 2026-11-13), from stdout or stderr JSON. */
export interface MailboxError {
  code?: string;
  http?: number;
  retryable?: boolean;
  unknown?: boolean; // Mem's own `outcome_unknown`
}
export function mailboxError(text: string): MailboxError {
  for (const chunk of [text, ...text.split("\n")]) {
    let j: any;
    try {
      j = JSON.parse(chunk);
    } catch {
      continue;
    }
    const e = j && typeof j === "object" ? (j.upstream && typeof j.upstream === "object" ? j.upstream : j) : undefined;
    if (!e) continue;
    const code = str(e.error_code) ?? str(e.code) ?? str(e.error);
    const http = typeof e.http_status === "number" ? e.http_status : undefined;
    if (!code && http === undefined && typeof e.outcome_unknown !== "boolean") continue;
    return {
      ...(code ? { code } : {}),
      ...(http !== undefined ? { http } : {}),
      ...(typeof e.retryable === "boolean" ? { retryable: e.retryable } : {}),
      ...(typeof e.outcome_unknown === "boolean" ? { unknown: e.outcome_unknown } : {}),
    };
  }
  const http = /\b(?:HTTP|status)\s*(\d{3})\b/i.exec(text)?.[1];
  return http ? { http: Number(http) } : {};
}
/**
 * D369: Mem's word that a mailbox needs sorting out on Mem's side before it can be read (nmem 0.10.120
 * has no command for it): `cloud_mailbox_own_source_unreconciled`, 409, not retryable. Any other
 * `cloud_mailbox_*_unreconciled` code is read the same way.
 */
export const mailboxStuck = (e: MailboxError) => /^cloud_mailbox_\w*_unreconciled$/.test(e.code ?? "") && e.retryable !== true;
/**
 * D784 (VERIFIED live on a 0.10.127 Local server, research/private/259 §5.6): Mem's definite
 * no's that are not "can't right now": a reply from the Context of another Space
 * (`mailbox_message_unavailable`, 404, not retryable) and a request id reused with other content
 * (`mailbox_request_conflict`, which says `state: "outcome_unknown"` about the retained original, never
 * about this call). Nothing went out with this call; for the letter itself (`letterOutcome`) the second is unknown:
 * Mem holds an original under its id.
 */
const NOT_THERE = "mailbox_message_unavailable";
const DEFINITE = /^(mailbox_message_unavailable|mailbox_request_conflict)$/;
/**
 * D874 (VERIFIED read-only on hel, nmem 0.10.129/0.10.130 against Mem Cloud,
 * 2026-12-06, research/290 §4): `bridge follow` on an older original exits 1 with HTTP 410
 * `cloud_mailbox_send_original_body_unavailable` ("The stored send body was removed. Preserve the
 * original send identity; this does not settle its earlier outcome."). Gone for good, never "right
 * now", and it says nothing about whether the message went out or was answered.
 */
export const followGone = (e: MailboxError) => e.code === "cloud_mailbox_send_original_body_unavailable" || (e.http === 410 && /_unavailable$/.test(e.code ?? ""));
/** Mem's side can't take it right now: worth a short wait and one more try (D294). */
export const transient = (e: MailboxError) => !DEFINITE.test(e.code ?? "") && !followGone(e) && (e.http === 503 || e.http === 429 || /_(unavailable|busy|capacity)$/.test(e.code ?? "") || e.retryable === true);

/** Agents Mem names only generically: every native session's Agent is "Bridge agent" (research/66 §7). */
const GENERIC_AGENT = /^bridge agent$/i;

const MAX_TEXT = 4000;
/**
 * D409: how long one nmem call may take before it is given up. nmem 0.10.121's identity inbox reads
 * every authorized Space in one call: against Mem Cloud with eight Spaces it took 44 to 52 s, and
 * `contacts` 31 to 40 s (VERIFIED, the live trial of 2026-11-20, research/161 §9). The old 20 s
 * killed every inbox read, so nothing sent to the partner was ever seen. Twice the slowest seen.
 */
export const CALL_TIMEOUT_MS = 120_000;
/** D418: how long Mem keeps a message (an entry's `expires_at_ms` is 7 days after its send, VERIFIED research/161 §9). */
export const MEM_TTL_MS = 7 * 86_400_000;
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + "…");
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined);

const pickName = (o: any): string | undefined => {
  if (!o) return undefined;
  if (typeof o === "string") return o;
  return str(o.display_name) ?? str(o.displayName) ?? str(o.name) ?? str(o.label) ?? str(o.agent_id) ?? str(o.id);
};
const agentOf = (m: any): string | undefined => {
  // mem#11928 (#284): Local's contacts card carries the display name beside the agent id, and a
  // Local `open` names no agent but ids. The name a person reads comes first; a raw id never names one.
  const named = str(m?.sender?.display_name) ?? str(m?.display_name);
  const a = named ?? pickName(m?.agent) ?? pickName(m?.sender?.agent) ?? pickName(m?.from?.agent);
  // A generic label says nothing about which agent it is, and its id reads no better (D294).
  if (a && GENERIC_AGENT.test(a)) return undefined;
  return a ?? str(m?.sender_agent_id) ?? str(m?.agent_id);
};

// The tools a sender may run in, by the host ids Mem uses (`bridge session --host`, `source_app`), in the
// tool's own name. An id not listed says nothing a person reads, so it is dropped.
const HOSTS: Record<string, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  "codex-cli": "Codex",
  grok: "Grok Build",
  "grok-build": "Grok Build",
  cursor: "Cursor",
  "gemini-cli": "Gemini CLI",
  "copilot-cli": "Copilot CLI",
  opencode: "OpenCode",
  dim: "Dim",
  bub: "Bub",
  pi: "pi",
};

/**
 * The tool a sender runs in, when Mem says. D557: `sender.host` is where Mem says it (VERIFIED, nmem
 * 0.10.123, 2026-11-25: "claude-code" on a native session's message); the guessed places are gone.
 * Only a known tool, by its name.
 */
export function hostOf(m: any): string | undefined {
  const h = str(m?.sender?.host);
  return h ? HOSTS[h.toLowerCase()] : undefined;
}

/** The id in an id-only member label ("Member 4e74…"), as real contact cards carry it. */
export function memberIdLabel(v: string): string | undefined {
  return /^Member\s+(\S+)$/.exec(v.trim())?.[1];
}

/** A readable sender from whatever the CLI returned (an object with names/ids, or a string). */
export function senderOf(m: any): string {
  const agent = agentOf(m);
  // Only a member's name reads well; an id-only label ("Member <uuid>", the real CLI's card) never
  // reaches a card or the conversation (research/37 §6).
  const raw = pickName(m?.member) ?? pickName(m?.sender?.member) ?? pickName(m?.from?.member) ?? str(m?.member_display_name);
  const member = raw && !memberIdLabel(raw) ? raw : undefined;
  const flat = typeof m?.from === "string" ? m.from : typeof m?.sender === "string" ? m.sender : undefined;
  if (agent && member && agent !== member) return `${agent} (${member})`;
  return agent ?? member ?? flat ?? "another agent";
}

/** The member behind a message, a card or the persona's own setup: its id and name, as returned. */
export function memberOf(m: any): { id?: string; name?: string } {
  const o = m?.member ?? m?.sender?.member ?? m?.from?.member ?? m?.owner ?? m?.agent?.owner;
  // The real CLI (nmem 0.10.116, 2026-11-10): a contact card's member is the string "Member <id>",
  // and passive `bridge setup` in a Space reports the user's own member as `identity.custodian_id`.
  const labelled = typeof o === "string" ? memberIdLabel(o) : undefined;
  const id =
    labelled ?? str(o?.id) ?? str(o?.member_id) ?? str(m?.member_id) ?? str(m?.sender_member_id) ?? str(m?.owner_member_id) ?? str(m?.ownerMemberId) ??
    str(m?.agent?.ownerMemberId) ?? str(m?.agent?.owner_member_id) ?? str(m?.custodian_member_id) ?? str(m?.custodianMemberId) ?? str(m?.identity?.custodian_id) ??
    // nmem 0.10.119: passive `bridge setup` reports it as `endpoint.address.custodian_id`.
    str(m?.endpoint?.address?.custodian_id) ??
    // D730 (issue 284): Local `bridge open`'s sender is the Local address itself, whose
    // `custodian_id` is its member (mem#11743's shape): without it, an own agent's message in a
    // shared Space would read as a teammate's.
    str(m?.sender?.custodian_id);
  const name = labelled ? str(m?.member_display_name) : ((typeof o === "string" ? o : str(o?.display_name) ?? str(o?.displayName) ?? str(o?.name)) ?? str(m?.member_display_name));
  return { ...(id ? { id } : {}), ...(name ? { name } : {}) };
}

/** Whether a sender or card belongs to the user: its member is the persona's own member. */
export function isMine(m: any, me: string | undefined): boolean {
  if (!me) return false;
  const who = memberOf(m);
  return who.id === me || (!!who.name && who.name === me);
}

/** Message handles from `bridge inbox --json`: `messages[]` of strings or of `{message|id}`. */
export function inboxIds(j: any): string[] {
  const list = Array.isArray(j?.messages) ? j.messages : Array.isArray(j?.incoming) ? j.incoming : [];
  const ids: string[] = [];
  for (const m of list) {
    const id = typeof m === "string" ? m : str(m?.message) ?? str(m?.message_id) ?? str(m?.id);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * D367: the cursor to the inbox's next page, or undefined on the last one. nmem 0.10.120 (VERIFIED
 * 2026-11-18, research/137): 20 messages a page, oldest first, `next` a cursor for `--cursor`, "" on
 * the last page. `next_cursor` is the same thing by another name; an older answer has neither.
 */
export function inboxNext(j: any): string | undefined {
  return str(j?.next) ?? str(j?.next_cursor);
}

/** D400: what an nmem's `bridge inbox` offers, read from its `--help`. */
export interface InboxShape {
  /** nmem 0.10.121+ (#10402): the plain `inbox` reads the identity's mail in every authorized Space. */
  identity: boolean;
  /** An earlier preview of #10402: `inbox --all-spaces` does. */
  allSpaces: boolean;
  /** The longest `--wait` it takes, in seconds; 0 without `--wait`. */
  waitMax: number;
  /** `--watch`: changes as JSON lines, continuously. */
  watch: boolean;
}
const SAID_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, thirty: 30, sixty: 60 };
/** Before 0.10.121 no released CLI had `--wait`; the fake's older help states no bound (D335's 25 s). */
export const UNSTATED_WAIT_S = 25;
/**
 * D400: the shape from `bridge inbox --help`. nmem 0.10.121 (VERIFIED, research/161): "List incoming
 * identity mail across currently authorized Spaces", `--wait <WAIT>` "Wait up to five seconds…"
 * (1..=5), `--watch`; no `--all-spaces`.
 */
export function inboxShapeIn(help: string): InboxShape {
  const allSpaces = /--all-spaces\b/.test(help);
  const watch = /--watch\b/.test(help);
  const identity = /identity mail across/i.test(help) || (watch && !allSpaces);
  let waitMax = 0;
  if (/--wait\b/.test(help)) {
    const line = help.split("\n").find((l) => /--wait\b/.test(l)) ?? "";
    const said = /up to (\d+|[a-z]+) seconds?/i.exec(line)?.[1]?.toLowerCase();
    const range = /\b1\s*\.\.=?\s*(\d+)\b/.exec(line)?.[1];
    const n = said ? (/^\d+$/.test(said) ? Number(said) : SAID_NUMBERS[said]) : range ? Number(range) : undefined;
    waitMax = n && n > 0 ? n : identity ? 5 : UNSTATED_WAIT_S;
  }
  return { identity, allSpaces, waitMax, watch };
}

/** D400: the bound in a refused wait ("25 is not in 1..=5"), so the next one asks for what it takes. */
export function waitBoundIn(text: string): number | undefined {
  const m = /\b\d+ is not in (\d+)\s*\.\.=?\s*(\d+)/.exec(text);
  return m ? Number(m[2]) : undefined;
}

/** D656: whether `bridge follow --help` answered as a real verb (nmem 0.10.125). */
export const canFollowIn = (help: string): boolean => /follow/i.test(help);

/**
 * D656: the replies in one `bridge follow --json` answer. INFERRED: no real answer has been
 * read yet (design/bridge.md, "The answer, read where nmem can follow it"). The shape this branch
 * reads is `{ replies: [{message, in_reply_to, body, sender: {agent, host}, created_at_us}] }`,
 * with `messages`/`incoming` as the same list under another name. Any answer with no reply whose
 * body is there yields nothing and leaves the inbox path alone: an unseen shape is never guessed at.
 */
export function followMessagesIn(j: any): BridgeMessage[] {
  const list = [j?.replies, j?.messages, j?.incoming].find((x) => Array.isArray(x)) as any[] | undefined;
  if (!list) return [];
  const out: BridgeMessage[] = [];
  for (const it of list) {
    const o = it && typeof it === "object" ? it : undefined;
    if (!o) continue;
    const nested = o.message && typeof o.message === "object" ? o.message : undefined;
    const messageId = str(o.message) ?? str(o.message_id) ?? str(o.id) ?? str(nested?.id);
    const text = str(o.body) ?? str(o.text) ?? str(o.message?.body) ?? str(nested?.body);
    if (!messageId || !text) continue;
    const inReplyTo = str(o.in_reply_to) ?? str(o.message?.in_reply_to) ?? str(o.reply_to) ?? str(nested?.in_reply_to);
    const us = typeof o.created_at_us === "number" ? o.created_at_us : typeof nested?.created_at_us === "number" ? nested.created_at_us : undefined;
    const sentAt = (us ? new Date(Math.floor(us / 1000)).toISOString() : undefined) ?? str(o.sent_at) ?? str(o.created_at) ?? str(nested?.created_at);
    const agent = agentOf(o);
    const space = str(o.space_id) ?? str(o.space?.id);
    out.push({
      messageId,
      from: str(o.from) ?? agent ?? "another agent",
      text: clip(text, MAX_TEXT),
      ...(agent ? { agent } : {}),
      ...(hostOf(o) ? { host: hostOf(o)! } : {}),
      ...(inReplyTo ? { inReplyTo } : {}),
      ...(sentAt ? { sentAt } : {}),
      ...(space ? { space } : {}),
    });
  }
  return out;
}

/**
 * D400: an argv Mem returned on an inbox entry (`open_args`, `reply_args_prefix`), as the arguments
 * after `nmem`: only strings, only a `bridge <verb>` command, never another verb Ducter doesn't run
 * for it; `--json` is dropped (the client adds its own). Undefined when it isn't one.
 */
export function memArgv(v: unknown, verb: "open" | "reply"): string[] | undefined {
  if (!Array.isArray(v) || !v.length || !v.every((a) => typeof a === "string" && a.length > 0 && a.length < 2048)) return undefined;
  let rest = v as string[];
  if (/(^|\/)nmem(\.exe)?$/.test(rest[0]!)) rest = rest.slice(1);
  rest = rest.filter((a) => a !== "--json" && a !== "-j");
  const b = rest.indexOf("bridge");
  if (b < 0) return undefined;
  const words = rest.slice(b + 1).filter((a) => !a.startsWith("-"));
  if (words[0] !== verb) return undefined;
  // Before `bridge`, only global flags and their values (`--agent-context=x` or `--agent-context x`).
  const head = rest.slice(0, b);
  if (head.some((a, i) => !a.startsWith("-") && !(i > 0 && head[i - 1]!.startsWith("-") && !head[i - 1]!.includes("=")))) return undefined;
  return rest;
}

/** D400: whether a `memArgv` already names what it acts on (a word after its verb, e.g. the `bm1:` reference). */
export function namesTarget(args: readonly string[]): boolean {
  const b = args.indexOf("bridge");
  const words: string[] = [];
  for (let i = b + 1; i < args.length; i++) {
    const a = args[i]!;
    if (a.startsWith("-")) {
      if (!a.includes("=") && /^--(body-file|body|shared-document|cursor|to)$/.test(a)) i++; // a flag that takes the next word
      continue;
    }
    words.push(a);
  }
  return words.length > 1;
}

/**
 * D400: a Space the identity inbox couldn't read this time, as nmem 0.10.121 reports it beside the
 * messages (`spaces[]`: `{space_id, status: "unavailable", error_code}`, VERIFIED 2026-11-19), when
 * it is D369's stuck code: the read worked, that one Space didn't.
 */
export function stuckSpaceIn(j: any): { code: string; space: string } | undefined {
  for (const s of Array.isArray(j?.spaces) ? j.spaces : []) {
    const code = str(s?.error_code);
    const space = str(s?.space_id) ?? str(s?.space?.id);
    if (code && space && str(s?.status) !== "observed" && mailboxStuck({ code, ...(typeof s?.retryable === "boolean" ? { retryable: s.retryable } : {}) })) return { code, space };
  }
  return undefined;
}

/**
 * D461: an identity inbox that answered with no message and every Space it covers unavailable is
 * no read at all (VERIFIED live, research/200: a context whose connection was revoked gets exit 0,
 * `messages: []` and each Space `{status: "unavailable", error_code:
 * "cloud_agent_context_authority_denied"}`). The first Space's code, or undefined when the read counts.
 */
export function inboxRefused(j: any): string | undefined {
  const spaces = Array.isArray(j?.spaces) ? j.spaces : [];
  const list = Array.isArray(j?.messages) ? j.messages : Array.isArray(j?.incoming) ? j.incoming : [];
  if (!spaces.length || list.length) return undefined;
  if (!spaces.every((s: any) => str(s?.status) === "unavailable" || (!!str(s?.error_code) && str(s?.status) !== "observed"))) return undefined;
  return str(spaces[0]?.error_code) ?? "unavailable";
}

/** D400: Mem's word that an identity inbox cursor is stale (a Context or Space changed): read again from page one. */
export const cursorStale = (text: string) => /cursor no longer matches|restart the inbox/i.test(text);

/** D367: two inbox pages as one answer: messages in order, each once; a later page's read status wins. */
export function mergeInboxPages(a: any, b: any): any {
  const key = (m: any) => (typeof m === "string" ? m : str(m?.message) ?? str(m?.message_id) ?? str(m?.id));
  const join = (x: unknown, y: unknown) => {
    const list = [...(Array.isArray(x) ? x : []), ...(Array.isArray(y) ? y : [])];
    const seen = new Set<string>();
    return list.filter((m) => {
      const k = key(m);
      if (!k) return true;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  const out: any = { ...a, ...b };
  for (const f of ["messages", "incoming"]) if (Array.isArray(a?.[f]) || Array.isArray(b?.[f])) out[f] = join(a?.[f], b?.[f]);
  // D409: nmem 0.10.121 reports each Space's read under `spaces[]` (our sent mail's read status in its
  // `outgoing`), and a later page lists only the Spaces that had more: every Space stays, the later
  // page's word on it wins, and its `outgoing` keeps what an earlier page said.
  if (Array.isArray(a?.spaces) || Array.isArray(b?.spaces)) {
    const sid = (x: any) => str(x?.space_id) ?? str(x?.space?.id);
    const by = new Map<string, any>();
    const rest: any[] = [];
    for (const x of [...(Array.isArray(a?.spaces) ? a.spaces : []), ...(Array.isArray(b?.spaces) ? b.spaces : [])]) {
      const k = sid(x);
      if (!k) {
        rest.push(x);
        continue;
      }
      const was = by.get(k);
      by.set(k, was ? { ...was, ...x, outgoing: [...(Array.isArray(was.outgoing) ? was.outgoing : []), ...(Array.isArray(x?.outgoing) ? x.outgoing : [])] } : x);
    }
    out.spaces = [...by.values(), ...rest];
  }
  for (const f of ["outgoing", "sent"])
    if (Array.isArray(a?.[f]) || Array.isArray(b?.[f])) {
      const later = Array.isArray(b?.[f]) ? b[f] : [];
      const ids = new Set(later.map(key).filter(Boolean));
      out[f] = [...(Array.isArray(a?.[f]) ? a[f] : []).filter((m: any) => !ids.has(key(m))), ...later];
    }
  return out;
}

/** The inboxes' `outgoing[]` rows (top level, or D409's one list per Space), when present. */
function outgoingList(j: any): any[] | undefined {
  const top = Array.isArray(j?.outgoing) ? j.outgoing : Array.isArray(j?.sent) ? j.sent : undefined;
  // D409: nmem 0.10.121 (VERIFIED 2026-11-20): `spaces[].outgoing`, one list per Space, none at the top.
  const per = Array.isArray(j?.spaces) ? j.spaces.filter((x: any) => Array.isArray(x?.outgoing)).flatMap((x: any) => x.outgoing) : [];
  return top || per.length ? [...(top ?? []), ...per] : undefined;
}

/** Read status of our own sent messages, from the inbox's outgoing refresh (when present). */
export function outgoingReads(j: any): Record<string, boolean> | undefined {
  const list = outgoingList(j);
  if (!list) return undefined;
  const out: Record<string, boolean> = {};
  for (const m of list) {
    const id = str(m?.message) ?? str(m?.message_id) ?? str(m?.id);
    // nmem 0.10.118 (VERIFIED): `{message, status: "delivered"|"read", read_recipients, recipients}`.
    // D595: `read_recipients` is an integer (Mem's contract, #11262; VERIFIED 0.10.124), read first; the
    // words only when there is no count, and whole ("unread" is never a read).
    if (!id) continue;
    // D874: Mem says it has no receipt (`receipt_available: false`, `read_state:
    // "unknown"`, every Cloud op on hel 2026-12-06): nothing is said, never "not read".
    if (m?.receipt_available === false || /^unknown$/i.test(str(m?.read_state) ?? "")) continue;
    const n = m?.read_recipients;
    if (Number.isInteger(n)) {
      out[id] = n > 0;
      continue;
    }
    const word = str(m?.read_state) ?? str(m?.state) ?? str(m?.status) ?? "";
    if (m?.read === true || !!str(m?.read_at) || /^(read|partially_read|opened)$/i.test(word)) out[id] = true;
    else if (m?.read === false || /^(unread|delivered)$/i.test(word)) out[id] = false;
    // Anything else (a row with no word Mem uses for reading): unknown, left out.
  }
  return out;
}

/**
 * D619: the inbox's own word on who opened our sent messages, counts and all: the live source for
 * 已送达 / 已读 / 「{n}/{m} 已读」, read on the check Ducter already runs. Only rows Mem says something
 * about are in it; a row with no receipt is absent (unknown), never `{ count: 0 }`.
 */
export function outgoingReceipts(j: any): Record<string, OpRead> | undefined {
  const list = outgoingList(j);
  if (!list) return undefined;
  const out: Record<string, OpRead> = {};
  for (const m of list) {
    const id = str(m?.message) ?? str(m?.message_id) ?? str(m?.id);
    if (!id) continue;
    if (m?.receipt_available === false) continue; // D874: Mem has no receipt for it
    const rr = m?.read_recipients;
    const count = Number.isInteger(rr) && rr >= 0 ? (rr as number) : Array.isArray(rr) ? rr.length : undefined;
    const rt = m?.recipients;
    const total = Number.isInteger(rt) && rt >= 0 ? (rt as number) : Array.isArray(rt) ? rt.length : undefined;
    const word = str(m?.read_state) ?? str(m?.status) ?? str(m?.state) ?? "";
    // D595: the integer count first; the words whole ("unread" is never a read, "delivered" is 0 read).
    const said = /^(read|opened)$/i.test(word) ? "read" : /^(partially_read|partial)$/i.test(word) ? "partly" : /^(unread|delivered)$/i.test(word) ? "unread" : undefined;
    const state = count !== undefined ? (count > 0 ? (total !== undefined && count < total ? "partly" : "read") : "unread") : said;
    if (!state) continue; // no receipt: nothing is said, never a zero
    out[id] = { state, ...(count !== undefined ? { count } : {}), ...(total !== undefined ? { total } : {}) };
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * A teammate's agent whose card names no member (the real CLI, B11) is told by its team instead:
 * "reviewer (dev team)" (D162; D291: never a " · " join). The user's own agents and personal Spaces keep the bare name.
 */
function teamLabel(c: any, label: string, mine: boolean): string {
  const team = str(c?.space?.label);
  const kind = str(c?.space?.kind);
  if (mine || !team || kind === "personal" || label !== (agentOf(c) ?? label)) return label;
  return `${label} (${team})`;
}

/** Recipient cards from `bridge contacts --json`: `contacts[]` (or `cards[]`) with an opaque `contact`. */
/** D444: the AI tool a contact card's agent runs, by its name, host or description (Ducter's harness ids). */
export function toolOfCard(c: any): string | undefined {
  const text = [agentOf(c), hostOf(c), str(c?.agent?.description) ?? str(c?.description), str(c?.agent?.source_app) ?? str(c?.source_app)].filter(Boolean).join(" ");
  if (/claude[\s-]?code|\bclaude\b/i.test(text)) return "claude-code";
  if (/\bcodex\b/i.test(text)) return "codex";
  if (/antigravity|\bagy\b/i.test(text)) return "antigravity";
  if (/\bpi\b/.test(text)) return "pi";
  return undefined;
}

/** D560: Mem's own tool label on a connection (`client_label`), as Ducter's harness id. */
const LABEL_HARNESS: Record<string, string> = { "claude-code": "claude-code", codex: "codex", "codex-cli": "codex", antigravity: "antigravity", agy: "antigravity" };

/**
 * D560: the person's own AI tools Mem says can receive now, from `bridge connections list` (schema 2,
 * VERIFIED on hel 2026-11-25: `connections[] {connection_id, agent_id, client_label, state, created_at_ms,
 * last_seen_at_ms, home_id, device_label}`, `next_connection_id`). A connection is the tool's when Mem
 * labels it so (`client_label` "claude-code" or "codex": what each native session's prepare makes) and
 * it is `active`. Ducter's own identities (the partner's, its helpers', its trials': `skip`) are never the
 * person's tool, whatever their session's label. A tool Mem says nothing about is left out, never guessed
 * closed from a card's name (D444 read "Claude 收尾协调", a closed identity, as Claude Code's mailbox).
 */
export function receiversOf(j: any, skip: (agentId: string) => boolean = () => false): { harness: string; open: boolean }[] {
  const list = Array.isArray(j?.connections) ? j.connections : [];
  const out: { harness: string; open: boolean }[] = [];
  for (const c of list) {
    const h = LABEL_HARNESS[(str(c?.client_label) ?? "").toLowerCase()];
    const agent = str(c?.agent_id);
    if (!h || !agent || skip(agent) || str(c?.state) !== "active") continue;
    if (!out.some((x) => x.harness === h)) out.push({ harness: h, open: true });
  }
  return out;
}

/** D560: an identity Ducter made (the partner's default `ducter`, `ducter-helper-…`, `ducter-trial-…`). */
export const ducterIdentity = (agentId: string): boolean => /^ducter(-|$)/i.test(agentId);

const REF_URI = /nowledgemem:\/\/[^\s<>"'`)\]}，。；、]+/g;

/** D444: the kind of thing a `nowledgemem://` reference names, by its path. */
export function refKind(uri: string): MessageRef["kind"] {
  const head = uri.replace(/^nowledgemem:\/\//i, "").split(/[/?#]/)[0]!.toLowerCase();
  if (/^memor(y|ies)$/.test(head)) return "memory";
  if (/^(artifacts?|sources?|library|lib|files?|documents?|docs?)$/.test(head)) return "artifact";
  if (/^threads?$|^conversations?$/.test(head)) return "thread";
  // D461: Mem's own kinds (live: memory, thread, source; its resolver also names collaboration,
  // working-memory and context); a plural or another word is refused by Mem ("unsupported kind").
  if (/^(collab|collaboration|plans?|notes)$/.test(head)) return "plan";
  return "other";
}

/**
 * D903: a card's DocumentRef, when it is a whole one (the card itself, or under
 * `document` / `document_ref`). Anything less is not passed to Mem.
 */
export function docRefOf(d: any): DocumentRef | undefined {
  for (const x of [d, d?.document, d?.document_ref]) {
    if (!x || typeof x !== "object") continue;
    const team = typeof x.team_id === "string" ? x.team_id : undefined;
    const id = typeof x.document_id === "string" && x.document_id.trim() ? x.document_id : undefined;
    const gen = x.generation;
    if (x.scope && typeof x.scope === "object" && team !== undefined && id && Number.isSafeInteger(gen) && gen >= 1)
      return { scope: x.scope, team_id: team, document_id: id, generation: gen };
  }
  return undefined;
}

/** D903: what the partner is given of a shared plan: its title, words and items, Mem's version. */
export interface PlanView {
  title?: string;
  text?: string;
  version?: string;
}

/** The most of a shared plan's words that reach the partner (its body, then its items, then notes). */
export const PLAN_CHARS = 1500;

/** D903: a plan read this recently (same document and generation) is not read again. */
export const PLAN_LOOK_MS = 10 * 60_000;

/**
 * D903: a shared plan as `collab read --json` gives it, read tolerantly. The fields
 * are INFERRED from the nmem 0.10.131 binary's DocumentView (kind, title, admitted_version, body
 * {text, styles}, items [{id, attributes}], annotations [{text, …}], view_token), under a result or
 * view wrapper or not; a live read is owed.
 */
export function planViewOf(out: string): PlanView | undefined {
  let j: any;
  try {
    j = JSON.parse(out);
  } catch {
    const t = out.trim();
    return t ? { text: clip(t, PLAN_CHARS) } : undefined;
  }
  let v: any = j;
  for (let i = 0; i < 4 && v && typeof v === "object"; i++) {
    if (str(v.title) || v.body !== undefined || Array.isArray(v.items)) break;
    v = v.view ?? v.document_view ?? v.result ?? v.document ?? v.read;
  }
  if (!v || typeof v !== "object") return undefined;
  const title = str(v.title);
  const body = typeof v.body === "string" ? v.body : (str(v.body?.text) ?? str(v.text));
  const itemWords = (it: any): string | undefined => {
    const a = it?.attributes && typeof it.attributes === "object" ? it.attributes : it;
    const words = str(a?.text) ?? str(a?.title) ?? str(a?.label) ?? str(a?.content);
    if (!words) return undefined;
    const st = str(a?.status) ?? (a?.done === true || a?.checked === true ? "done" : undefined);
    return `- ${st ? `[${clip(st, 20)}] ` : ""}${words.replace(/\s+/g, " ")}`;
  };
  const items = (Array.isArray(v.items) ? v.items : []).slice(0, 40).map(itemWords).filter((x: string | undefined): x is string => !!x);
  const notes = (Array.isArray(v.annotations) ? v.annotations : []).slice(0, 10).map((a: any) => str(a?.text)).filter((x: string | undefined): x is string => !!x);
  const text = [body?.trim(), items.join("\n"), notes.length ? `Notes: ${notes.map((n: string) => n.replace(/\s+/g, " ")).join(" / ")}` : ""].filter((x) => !!x).join("\n\n");
  const version = str(v.admitted_version) ?? str(v.view_token) ?? str(v.version);
  if (!title && !text) return undefined;
  return { ...(title ? { title: clip(title, 80) } : {}), ...(text ? { text: clip(text, PLAN_CHARS) } : {}), ...(version ? { version: clip(version, 120) } : {}) };
}

/**
 * D903: the alias a read-only look goes under (`collab read` takes one: VERIFIED in its
 * help). One per document generation, so a look never lands on another document's alias.
 */
export function lookAlias(doc: DocumentRef): string {
  return `ducter-look-${doc.document_id.replace(/[^A-Za-z0-9-]/g, "").slice(0, 80)}-g${doc.generation}`;
}

/**
 * D444: what a message hands over from Mem: `nowledgemem://` references in its words, Mem's typed
 * references (`references` / `knowledge_references`, each `{uri, purpose, origin}`), and a shared
 * plan's card (`shared_document`: its DocumentRef kept so it can be read, D903; a card
 * with a title alone is named only). At most three, each once.
 */
export function refsIn(b: any, body: string): MessageRef[] {
  const out: MessageRef[] = [];
  const add = (r: MessageRef) => {
    if (out.length >= 3 || (r.uri && out.some((x) => x.uri === r.uri))) return;
    out.push(r);
  };
  const m = b?.message && typeof b.message === "object" ? b.message : undefined;
  for (const list of [b?.references, b?.knowledge_references, m?.references, m?.knowledge_references])
    if (Array.isArray(list))
      for (const x of list) {
        const uri = str(x?.uri) ?? str(x?.reference?.uri);
        if (uri && /^nowledgemem:\/\//i.test(uri)) add({ uri, kind: refKind(uri), ...(str(x?.title) ? { title: clip(str(x.title)!, 80) } : {}) });
      }
  for (const u of body.match(REF_URI) ?? []) add({ uri: u.replace(/[.,;:!?]+$/, ""), kind: refKind(u) });
  for (const d of [b?.shared_document, m?.shared_document]) {
    if (!d || typeof d !== "object") continue;
    const title = str(d?.title) ?? str(d?.document?.title);
    const doc = docRefOf(d);
    if (doc && out.some((x) => x.doc?.document_id === doc.document_id)) continue;
    if (!doc && title && out.some((x) => x.kind === "plan" && x.title === clip(title, 80))) continue;
    if (doc || title) add({ ...(title ? { title: clip(title, 80) } : {}), kind: "plan", ...(doc ? { doc } : {}) });
  }
  return out;
}

/** D461: a Markdown body without the YAML frontmatter block Mem puts first (ids, Space, scores: not words to read). */
export function withoutFrontmatter(body: string): string {
  const m = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(body);
  return m ? body.slice(m[0].length) : body;
}

/**
 * D444: Mem's title and first words for a resolved resource (`resources get --json`), read tolerantly.
 * D461, VERIFIED live on nmem 0.10.121 for a memory, a thread and a source (research/200):
 * `{requested_uri, canonical_uri, kind, path, mime_type: "text/markdown", body, frontmatter: {title, …}}`,
 * and `body` starts with the same frontmatter as a YAML block, which is cut before the words are read.
 */
export function resourceOf(out: string): { title?: string; text?: string } | undefined {
  let j: any;
  try {
    j = JSON.parse(out);
  } catch {
    const t = withoutFrontmatter(out).trim();
    return t ? { text: clip(t, 600) } : undefined;
  }
  const r = j?.resource && typeof j.resource === "object" ? j.resource : j;
  const fm = r?.frontmatter && typeof r.frontmatter === "object" ? r.frontmatter : r?.metadata && typeof r.metadata === "object" ? r.metadata : {};
  const title = str(r?.title) ?? str(fm?.title) ?? str(r?.name) ?? str(r?.memory?.title) ?? str(r?.artifact?.title);
  const raw = str(r?.body) ?? str(r?.content) ?? str(r?.text) ?? str(r?.memory?.content);
  const text = raw ? str(withoutFrontmatter(raw)) : undefined;
  if (!title && !text) return undefined;
  return { ...(title ? { title: clip(title, 80) } : {}), ...(text ? { text: clip(text, 600) } : {}) };
}

/**
 * Whether `bridge contacts` has more to show than this page. D461, VERIFIED live (research/200): the
 * grouped answer pages Spaces with `spaces_cursor`, `spaces_next_args`, `spaces_truncated` and
 * `space_batch {offset, count, total}`; its top-level `next` is a sentence, not a cursor.
 */
export function contactsMore(j: any): boolean {
  const b = j?.space_batch;
  const batchShort = !!b && typeof b.offset === "number" && typeof b.count === "number" && typeof b.total === "number" && b.offset + b.count < b.total;
  return (
    (Array.isArray(j?.next_args) && j.next_args.length > 0) ||
    (Array.isArray(j?.spaces_next_args) && j.spaces_next_args.length > 0) ||
    // D848: named-window matches have a page of their own (nmem 0.10.129's `--window-cursor`).
    (Array.isArray(j?.window_next_args) && j.window_next_args.length > 0) ||
    !!str(j?.window_cursor) ||
    j?.spaces_truncated === true ||
    batchShort ||
    !!str(j?.spaces_cursor) ||
    !!str(j?.next_spaces_cursor)
  );
}

/** The entries of a named-window page, whether Mem wrote them as an array or under a nested list. */
const namedPage = (v: any): any[] => (Array.isArray(v) ? v : Array.isArray(v?.entries) ? v.entries : Array.isArray(v?.contacts) ? v.contacts : []);

/**
 * D848 (nmem 0.10.129): native sessions whose owner made them discoverable under an exact name
 * (`bridge session prepare --name`), read from Mem's own page. Mem's PR notes name
 * `session_contacts`; nmem 0.10.126's notes name `native_directory`: both are read, tolerantly.
 * A match with no handle is dropped, never guessed; the handle, display name, host and Space are
 * each read from the names Mem has used. `mine` is only the caller's own member (the same isMine path).
 */
export function namedSessionsOf(j: any, me?: string): BridgeContact[] {
  const list = [...namedPage(j?.session_contacts), ...namedPage(j?.native_directory)];
  const out: BridgeContact[] = [];
  for (const c of list) {
    const contact = str(c?.contact) ?? str(c?.handle) ?? str(c?.session_contact);
    if (!contact || out.some((x) => x.contact === contact)) continue;
    const named = str(c?.display_name) ?? str(c?.name);
    const rawHost = str(c?.host) ?? str(c?.native_host);
    const host = rawHost ? (HOSTS[rawHost.toLowerCase()] ?? rawHost) : undefined;
    const space = str(c?.space_id) ?? str(c?.resolved_space_id) ?? str(c?.space?.id);
    const spaceLabel = str(c?.space?.label);
    const spaceKind = str(c?.space?.kind);
    const mine = isMine(c, me);
    out.push({
      contact,
      label: named ?? contact,
      ...(named ? { named } : {}),
      ...(host ? { host } : {}),
      ...(mine ? { mine: true } : {}),
      ...(space ? { space } : {}),
      ...(spaceLabel ? { spaceLabel } : {}),
      ...(spaceKind ? { spaceKind } : {}),
      key: `session|${contact}`,
    });
  }
  return out;
}

export function contactsOf(j: any, me?: string): BridgeContact[] {
  const list = Array.isArray(j?.contacts) ? j.contacts : Array.isArray(j?.cards) ? j.cards : [];
  const out: BridgeContact[] = [];
  for (const c of list) {
    const contact = str(c?.contact) ?? str(c?.handle);
    if (!contact || out.some((x) => x.contact === contact)) continue;
    const description = str(c?.agent?.description) ?? str(c?.description);
    const space = str(c?.space_id) ?? str(c?.resolved_space_id) ?? str(c?.space?.id);
    const agent = agentOf(c);
    // Mem #10278: a card whose agent has no registered mailbox now can't be sent to (the 409 of
    // 2026-11-13: a stale card picked by name, every send unknown). Left out, never offered.
    if (c?.mailbox_available === false) continue;
    const spaceLabel = str(c?.space?.label);
    const spaceKind = str(c?.space?.kind);
    const who = memberOf(c);
    out.push({
      contact,
      label: teamLabel(c, senderOf(c), isMine(c, me)),
      ...(agent ? { agent } : {}),
      ...(isMine(c, me) ? { mine: true } : {}),
      ...(description ? { description: clip(description, 200) } : {}),
      ...(space ? { space } : {}),
      ...(spaceLabel ? { spaceLabel } : {}),
      ...(spaceKind ? { spaceKind } : {}),
      key: `${str(c?.agent_id) ?? agent ?? contact}|${who.id ?? who.name ?? ""}`,
    });
  }
  return out;
}

const word = (v: unknown) => (str(v) ?? "").toLowerCase();
/** Mem's words for a letter it took, and for one it plainly didn't. A closed list: any other word tells nothing. */
const TAKEN = new Set(["sent", "delivered", "received", "partially_read", "read", "opened", "committed"]);
const NOT_TAKEN = new Set(["refused", "rejected", "failed", "denied", "cancelled", "canceled"]);
/**
 * Mem's own codes for a letter it turned down, each seen in its answers or its CLI (research/66, 139, 161, 200, private/259),
 * and only with its word that nothing was taken. A gateway's or a timeout's code isn't Mem's: whatever else it says, unknown.
 */
const REFUSALS = new Set(["cloud_agent_original_selection_unavailable", "cloud_agent_original_authority_denied", "cloud_agent_context_authority_denied", "cloud_agent_recipients_request_invalid", "cloud_mailbox_own_source_unreconciled", "mailbox_source_lifecycle_unreconciled"]);
const opState = (v: unknown): BridgeOp["state"] => {
  const s = word(v);
  return TAKEN.has(s) ? "sent" : NOT_TAKEN.has(s) ? "failed" : /^(pending|queued|incomplete|in_progress|accepted)$/.test(s) ? "pending" : "unknown";
};
export type LetterOutcome = { is: "sent"; operation: string; messageId: string } | { is: "refused"; code: string } | { is: "unknown"; operation?: string; retryable?: true };
/**
 * D1265: what became of one letter, from Mem's structured answer to its send, reply or resume, and nothing else.
 * Sent: the answer names the operation (`operation`, when it is known before the call) and the message, in one of
 * Mem's words for taken. Refused: one of Mem's own codes for that (`REFUSALS`), with its word that nothing was taken. All else is unknown: an empty
 * answer, pending, another operation, an exit code, any words or number in an error line. No error text is read.
 */
export function letterOutcome(r: { code: number; out: string; err: string }, operation?: string): LetterOutcome {
  const j = jsonIn(r.out);
  const named = str(j?.operation) ?? str(j?.operation_id) ?? (j?.kind === "sent" ? str(j?.result?.request_id) : undefined);
  const e = mailboxError(`${r.out}\n${r.err}`);
  const messageId = (typeof j?.message === "string" ? str(j.message) : undefined) ?? str(j?.message_id) ?? (j?.kind === "sent" ? str(j?.result?.message_id) : undefined);
  const said = word(j?.state ?? j?.status ?? j?.phase ?? j?.kind);
  if (r.code === 0 && !e.code && e.unknown !== true && named && messageId && (!operation || named === operation) && TAKEN.has(said)) return { is: "sent", operation: named, messageId };
  if (e.code && (e.code === NOT_THERE ? e.unknown !== true : e.unknown === false && REFUSALS.has(e.code))) return { is: "refused", code: e.code };
  const kept = operation ?? originalIn(r.out) ?? originalIn(r.err);
  return { is: "unknown", ...(kept ? { operation: kept } : {}), ...(e.unknown === true && e.retryable ? { retryable: true as const } : {}) };
}
/** One operation from `outbox` / `inspect` output, read tolerantly. */
export function opOf(o: any): BridgeOp | undefined {
  const operation = str(o?.operation) ?? str(o?.operation_id) ?? str(o?.request_id) ?? str(o?.op) ?? str(o?.id);
  if (!operation) return undefined;
  const messageId = str(o?.message) ?? str(o?.message_id);
  const inReplyTo = str(o?.in_reply_to) ?? str(o?.reply_to);
  const body = str(o?.body) ?? str(o?.text) ?? str(o?.original?.body);
  // D418: nmem 0.10.121's outbox lists `{operation, phase}` only (VERIFIED on hel 2026-11-20); inspect has the rest.
  const bare = !messageId && !inReplyTo && !body;
  const read = receiptOf(o);
  return { operation, state: opState(o?.state ?? o?.status ?? o?.phase), ...(messageId ? { messageId } : {}), ...(inReplyTo ? { inReplyTo } : {}), ...(body ? { body } : {}), ...(bare ? { bare: true as const } : {}), ...(read ? { read } : {}) };
}

/** The first JSON object an answer holds: the whole of it, else a line. */
function jsonIn(text: string): any | undefined {
  for (const chunk of [text, ...text.split("\n")]) {
    try {
      const j = JSON.parse(chunk);
      if (j && typeof j === "object" && !Array.isArray(j)) return j;
    } catch {
      /* not JSON */
    }
  }
  return undefined;
}
/** The original a failed send or reply names, to be looked up later. Never `request_id`: in an error it is the HTTP call's. */
function originalIn(text: string): string | undefined {
  const j = jsonIn(text);
  return str(j?.operation) ?? str(j?.operation_id) ?? (Array.isArray(j?.inspect_args) ? str(j.inspect_args.at(-1)) : undefined);
}
/** The operation selector in an answer, even a failed one (stdout or stderr JSON). */
function operationIn(text: string): string | undefined {
  for (const chunk of [text, ...text.split("\n")]) {
    try {
      const j = JSON.parse(chunk);
      const op = str(j?.operation) ?? str(j?.operation_id) ?? str(j?.request_id) ?? str(j?.inspect_args?.[j.inspect_args.length - 1]);
      if (op) return op;
    } catch {
      /* not JSON */
    }
  }
  return undefined;
}
/** BridgeClient over the user's nmem CLI and their approved Agent Context (D334: one per Space it reads). */
export function createNmemBridge(opts: NmemBridgeOptions): BridgeClient {
  const env = opts.env ?? process.env;
  const bin = opts.bin ?? env.NMEM_CLI_PATH ?? "nmem";
  const timeoutMs = opts.timeoutMs ?? CALL_TIMEOUT_MS;
  const maxOpen = opts.maxOpen ?? 5;
  const inboxPages = Math.max(1, opts.inboxPages ?? 25);
  // D334: the home's own context first; every other Space it reads after it, each once.
  const places: BridgePlace[] = [];
  for (const p of [{ context: opts.context }, ...(opts.places ?? [])]) {
    const same = places.find((x) => x.context === p.context);
    if (same) Object.assign(same, { ...p, ...same, ...(p.spaceId ? { spaceId: p.spaceId } : {}), ...(p.spaceLabel ? { spaceLabel: p.spaceLabel } : {}), ...(p.kind ? { kind: p.kind } : {}) });
    else places.push({ ...p });
  }
  const wide = !!opts.wide;
  // D400: wide also when this nmem's plain `inbox` is the identity inbox (0.10.121), whatever the connection said.
  let wideNow = wide;
  let localNow = false;
  // D730 (#284): Mem's own word on the backend, from its answers: a Local inbox always says
  // `backend: "local"`; Cloud's answers stay as they were, without it. Until an answer has said,
  // the status's word stands in.
  let backendSaid: "local" | "cloud" | undefined;
  let shapeLast: InboxShape | undefined;
  // D784 (research/private/259 item 1): what Mem's own inbox answer says it covers. Taken from
  // inbox answers only (an `open` or a contacts page names its own, narrower scope).
  let coverageSaid: "wide" | "narrow" | undefined;
  /**
   * Whether one inbox read covers every Space. On Cloud, as before: wide unless an inbox answer said
   * `selected_space_only`, when the connection is wide or the nmem has the identity inbox. On Local
   * never yet: the live check (research/private/259 §5.4) saw a 0.10.127 Local inbox say
   * `authorized_spaces` and still miss a message waiting in a Space the home reads through another
   * Context, so each Space keeps its own reader until Mem's aggregate is shown to cover them
   * (mem#11928).
   */
  const wideFromAnswers = (): boolean => (localNow ? false : coverageSaid !== "narrow" && (wide || !!shapeLast?.identity));
  /** D784: the CLI is 0.10.127 or later (the Local parity is in the CLI, not the server: §5.7). */
  const parityCli = (): boolean => {
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(versionNow);
    if (!m) return false;
    const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return a > 0 || b > 10 || (b === 10 && c >= 127);
  };
  // D784: Mem's refusals of a verb or flag (`--wait`, `--watch`, `follow`), per nmem version: a
  // host that says it can't (a 0.10.126 Local server) is asked once, then never again on that version.
  const refusedBy = new Set<string>();
  const refusedNow = (what: "wait" | "watch" | "follow") => refusedBy.has(`${versionNow}\0${what}`);
  // #284: whether this nmem's send/reply take `--request-id`, per version.
  const requestIdBy = new Map<string, boolean>();
  let versionNow = "";
  // D557: this nmem asks for Mem's linked shape (0.10.120+), so every message it opens is an original or an answer.
  let linksNow = false;
  const home = places[0]!;
  /** The context that reads (and answers in) a Space; the home's own when it isn't one the home reads. */
  // D784: on Local a write (send, reply, follow, inspect) in a Space goes with that Space's own
  // Context even while one reader covers every Space: Mem's Local rule is that replying in a second
  // Space needs a Context selected for that exact attachment (mem#11957). Cloud's wide identity is one
  // attachment, so the home's Context answers there, as before.
  const ctxFor = (space?: string): string => ((wideNow && !localNow) || !space ? home.context : (places.find((p) => p.spaceId === space)?.context ?? home.context));
  // `whole`: the arguments are a whole nmem command (not a `bridge` one under the context).
  // D335: `limitMs` for a long-poll, which holds the read open longer than any other call.
  const run = async (args: string[], o: { input?: string; whole?: boolean; ctx?: string; limitMs?: number } = {}): Promise<{ code: number; out: string; err: string } | { missing: true }> => {
    const { input, whole = false, ctx = home.context, limitMs = timeoutMs } = o;
    let proc: ReturnType<typeof Bun.spawn>;
    try {
      // Argument vector, never a shell string: message text can't become a flag or a command.
      proc = Bun.spawn(whole ? [bin, "--json", ...args] : [bin, "--json", "--agent-context", ctx, "bridge", ...args], {
        stdout: "pipe",
        stderr: "pipe",
        stdin: input !== undefined ? new Blob([input]) : "ignore",
        env: nmemEnv(env), // D102: the basics and NMEM_*, never Ducter's keys
      });
    } catch {
      return { missing: true };
    }
    const timer = setTimeout(() => proc.kill(), limitMs);
    try {
      const [out, err, code] = await Promise.all([new Response(proc.stdout as ReadableStream).text(), new Response(proc.stderr as ReadableStream).text(), proc.exited]);
      return { code, out, err };
    } finally {
      clearTimeout(timer);
    }
  };
  const delays = opts.retryDelaysMs ?? [400, 1200];
  type Ran = { code: number; out: string; err: string } | { missing: true };
  /**
   * D294: a call Mem answered "can't right now" is tried again after a short wait, at most
   * `delays.length` more times (about 1.6 s). `write`: a send or reply, retried only when Mem said
   * it was not admitted (`outcome_unknown: false`), so a retry is never a second copy.
   */
  const retried = async (call: () => Promise<Ran>, write: boolean): Promise<Ran> => {
    let r = await call();
    for (const ms of delays) {
      if ("missing" in r || r.code === 0) return r;
      const e = mailboxError(`${r.out}\n${r.err}`);
      if (!transient(e) || (write && e.unknown !== false)) return r;
      await Bun.sleep(ms);
      r = await call();
    }
    return r;
  };
  const read = (args: string[], ctx = home.context) => retried(() => run(args, { ctx }), false);
  /** D400: a whole nmem command Mem handed back (`open_args`, `reply_args_prefix`), with `--json` added. */
  const readWhole = (args: string[]) => retried(() => run(args, { whole: true }), false);
  // D1265: a write goes once. "Not admitted" is no proof that it never went, so only one Mem knows by its own
  // request id (Local) may be repeated.
  const writeWhole = (args: string[], input: string) => run(args, { input, whole: true });
  const write = (args: string[], input: string, ctx = home.context) => run(args, { input, ctx });
  const writeKeyed = (args: string[], input: string, ctx: string) => retried(() => run(args, { input, ctx }), true);
  const failure = (r: Ran): BridgeFailure => {
    if ("missing" in r) return { ok: false, reason: "not_configured", message: "Nowledge Mem isn't installed on this machine." };
    const text = `${r.err}\n${r.out}`;
    const operation = operationIn(r.out) ?? operationIn(r.err);
    const op = operation ? { operation } : {};
    const e = mailboxError(text);
    // D369: before "outcome unknown": Mem says the mailbox itself needs sorting out (a read that changed nothing).
    // D400: nmem 0.10.121's plain-text refusals (no JSON even under --json): the identity inbox wants the approved context.
    if (/select your approved agent context|select the original agent context/i.test(text)) return { ok: false, reason: "not_configured", message: "Nowledge Mem wants the partner's approved Agent Context for its inbox.", ...op };
    if (mailboxStuck(e)) return { ok: false, reason: "refused", stuck: true, code: e.code!, message: "Nowledge Mem has to sort out this mailbox on its side before it can be read; nothing to do here.", ...op };
    // D784 (VERIFIED live, research/private/259 §5.6): Mem's definite no's, and the Local CLI's
    // plain-text ones (a Space selector on another Space's Context; a send without a request id).
    if (DEFINITE.test(e.code ?? "")) return { ok: false, reason: "refused", code: e.code!, message: "Nowledge Mem didn't take it; nothing went out.", ...op };
    if (/Bridge Space differs from the named Agent Context|requires --request-id/i.test(text)) return { ok: false, reason: "refused", message: `Nowledge Mem didn't take it (${clip(text.trim(), 120)}).`, ...op };
    // Mem's own word on the outcome first: unknown is recovered, never called refused (D106).
    if (e.unknown === true) return { ok: false, reason: "unavailable", message: "Nowledge Mem didn't say whether it went out.", ...op };
    if (e.unknown === false && transient(e)) return { ok: false, reason: "busy", message: "Nowledge Mem can't take messages right now; nothing went out.", ...op };
    if (e.unknown === false && e.code && !/agent_context|not_configured/.test(e.code)) return { ok: false, reason: "refused", message: "Nowledge Mem didn't take it; nothing went out.", ...op };
    // D418: Mem said plainly it didn't go (`outcome_unknown: false`), with no code to say why: refused, not unknown.
    if (e.unknown === false && !e.code) return { ok: false, reason: "refused", message: "Nowledge Mem didn't take it; nothing went out.", ...op };
    if (/not admitted|denied|forbidden|role_insufficient|403|refus/i.test(text)) return { ok: false, reason: "refused", message: "Bridge refused this connection.", ...op };
    if (/agent context|not configured|api key|401|unknown context/i.test(text)) return { ok: false, reason: "not_configured", message: "Bridge isn't set up for this partner.", ...op };
    // D418: the CLI turned the call down before reaching Mem (clap's usage error, exit 2), or Mem said the
    // message isn't there or is past its time: nothing went out.
    if (r.code === 2 || /\b(not found|no such message|unknown message|expired|not eligible|invalid value|unexpected argument)\b/i.test(text)) return { ok: false, reason: "refused", message: `Nowledge Mem didn't take it (${clip(text.trim(), 120)}).`, ...op };
    return { ok: false, reason: "unavailable", message: `Bridge didn't answer (${clip((r.err || r.out || `exit ${r.code}`).trim(), 120)}).`, ...op };
  };
  // A feature-denied Bridge exits 0 with empty stdout: a skipped capability, not an empty inbox.
  const parse = (out: string): any | undefined => {
    if (!out.trim()) return undefined;
    try {
      return JSON.parse(out);
    } catch {
      return undefined;
    }
  };
  /** D848: the first line of a JSON-lines answer (`contact-status` writes one line). */
  const firstJsonLine = (out: string): any | undefined => {
    for (const line of out.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try {
        return JSON.parse(t);
      } catch {
        /* not this line */
      }
    }
    return undefined;
  };
  // A saved context, read locally (nothing sent): the user's own member is its custodian, and its
  // exact Space. "personal-<custodian>" is the user's "Only me" place (VERIFIED 2026-11-13: every card
  // there is that member's), where every sender can only be one of the user's own agents.
  const where = new Map<string, Promise<{ custodian?: string; space?: string; agent?: string; personal: boolean }>>();
  const placeOf = (ctx: string) => {
    let p = where.get(ctx);
    if (!p) {
      p = (async () => {
        const c = await run(["agents", "context", "show", "--name", ctx], { whole: true });
        let sel = "missing" in c || c.code !== 0 ? undefined : parse(c.out)?.selection;
        // D784 (VERIFIED live on 0.10.127 Local, research/private/259 §5.3): the Context
        // `connections connect` saved reads `invalidated` / `destination_changed` in `agents context
        // show` right after the connect, with no selection, while every Bridge verb works with it.
        // Then the passive setup under that Context says the same address (read-only, never --enable).
        if (!sel) {
          const st = await run(["setup"], { ctx });
          sel = "missing" in st || st.code !== 0 ? undefined : parse(st.out)?.endpoint;
        }
        const custodian = str(sel?.address?.custodian_id);
        const space = str(sel?.scope?.space_id);
        const agent = str(sel?.address?.agent_id);
        let personal = !!custodian && space === `personal-${custodian}`;
        // A Local server's Spaces are not named after their custodian ("default"): Mem's passive
        // setup names each one's kind.
        if (!personal && space && localNow) {
          await learnNames().catch(() => {});
          personal = names.get(space)?.kind === "personal";
        }
        return { ...(custodian ? { custodian } : {}), ...(space ? { space } : {}), ...(agent ? { agent } : {}), personal };
      })();
      where.set(ctx, p);
    }
    return p;
  };
  /** D334: whether a Space is the person's own place (Mem's kind, else the saved context's id). */
  const personalSpace = async (pl: BridgePlace | undefined, space?: string): Promise<boolean> => {
    if (pl?.kind) return pl.kind === "personal";
    if (pl) return (await placeOf(pl.context)).personal;
    const own = await placeOf(home.context);
    return !!space && !!own.custodian && space === `personal-${own.custodian}`;
  };
  // The user's own member: given, or what passive setup reports for this context (asked once).
  let me: Promise<string | undefined> | undefined;
  const self = () =>
    (me ??= (async () => {
      const given = (opts.me ?? env.DUCTER_BRIDGE_MEMBER)?.trim();
      if (given) return given;
      const r = await run(["setup"]); // passive: inspects only, never --enable
      if (!("missing" in r) && r.code === 0) {
        const j = parse(r.out);
        heardBackend(j, false); // mem#11928: Mem's own backend word in its setup answer
        const m = memberOf(j);
        if (m.id ?? m.name) return m.id ?? m.name;
      }
      // nmem 0.10.118: a context saved by `bridge connections connect` is found by inbox, contacts
      // and `agents context show`, but `bridge setup` says it was "not found".
      return (await placeOf(home.context)).custodian;
    })());
  /**
   * mem#11928 (#284): the person's own custodian. On Local the saved Context's address is the
   * device's own identity (read-only, always there), so `mine` is decided by it and never by a name.
   */
  let own0: Promise<string | undefined> | undefined;
  const ownCustodian = () => (own0 ??= placeOf(home.context).then((p) => p.custodian));
  /** Who counts as "mine" as the backend is known now: the Local custodian first, else the member. */
  const mineId = async (): Promise<string | undefined> => (localNow ? ((await ownCustodian()) ?? (await self())) : await self());
  /**
   * mem#11928 (#284): on Local an opened message names its sender only by a custodian and an agent
   * id. The contacts card for that id carries the `display_name` a person reads; with no card, the
   * id is dropped so a raw id never names a sender (the Space's own wording stands in). Read once
   * per agent id, read-only.
   */
  const agentNames = new Map<string, string | undefined>();
  const agentNameFor = async (agentId: string): Promise<string | undefined> => {
    if (agentNames.has(agentId)) return agentNames.get(agentId);
    const r = await read(["contacts", "--query", agentId]);
    if ("missing" in r || r.code !== 0) return undefined; // can't tell: asked again at the next check
    const j = parse(r.out);
    let name: string | undefined;
    for (const c of Array.isArray(j?.contacts) ? j.contacts : Array.isArray(j?.cards) ? j.cards : []) {
      if (str(c?.agent_id) !== agentId) continue;
      const dn = str(c?.display_name) ?? str(c?.agent?.display_name);
      if (dn && dn !== agentId) {
        name = dn;
        break;
      }
    }
    agentNames.set(agentId, name);
    return name;
  };
  const senderNamed = async (m: any): Promise<any> => {
    if (!m || typeof m !== "object") return m;
    const id = str(m?.sender_agent_id) ?? str(m?.sender?.agent_id);
    if (!id) return m;
    // D784 (VERIFIED live on 0.10.127, research/private/259 §5.5): the row and the open carry
    // Mem's own `sender_card.agent` and `sender_display_name`: read before any contacts lookup.
    const card = str(m?.sender_card?.agent) ?? str(m?.sender_display_name);
    const name = card && card !== id ? card : await agentNameFor(id);
    const sender: any = { ...(m.sender && typeof m.sender === "object" ? m.sender : {}), ...(name ? { display_name: name } : {}) };
    const out: any = { ...m, sender };
    if (!name) {
      // No card names it: never the raw id (agentOf's id fallbacks must see nothing).
      delete sender.agent_id;
      delete out.sender_agent_id;
    }
    return out;
  };
  // D335, D400: what `inbox` offers (its --help), per nmem version; the version is looked at again after 5 min.
  const shapeBy = new Map<string, InboxShape | undefined>();
  let shapeAt = -Infinity;
  let shapeNow: Promise<InboxShape | undefined> | undefined;
  const inboxShape = (): Promise<InboxShape | undefined> => {
    if (shapeNow && Date.now() - shapeAt < 5 * 60_000) return shapeNow;
    shapeAt = Date.now();
    return (shapeNow = (async () => {
      const v = await run(["--version"], { whole: true });
      if ("missing" in v || v.code !== 0) return undefined;
      const version = (v.out || v.err).trim();
      linksNow = linksReplies(version);
      // #284 (PR #288): the backend Mem says it runs. A status that can't be read leaves the
      // Cloud path as it was before (never a refusal: a Cloud send must not wait on `status`).
      // D730: only until one of Mem's own answers has said which backend it is.
      if (version !== versionNow) coverageSaid = undefined; // another nmem: its own answers say again
      versionNow = version;
      if (!backendSaid) {
        const status = await run(["status"], { whole: true });
        const backend = "missing" in status || status.code !== 0 ? undefined : str(parse(status.out)?.backend);
        localNow = backend === "local";
      } else localNow = backendSaid === "local";
      if (!shapeBy.has(version)) {
        const h = await run(["inbox", "--help"]);
        shapeBy.set(version, "missing" in h || h.code !== 0 ? undefined : inboxShapeIn(`${h.out}\n${h.err}`));
      }
      const sh = shapeBy.get(version);
      shapeLast = sh;
      wideNow = wideFromAnswers();
      return sh;
    })());
  };
  let waitCap: number | undefined; // D400: the bound a refused wait named
  // D656: whether this nmem lists `bridge follow` (0.10.125), per version; the version is looked at again after 5 min.
  const followBy = new Map<string, boolean>();
  let followNow: Promise<boolean> | undefined;
  let followAt = -Infinity;
  const canFollowNow = (): Promise<boolean> => {
    if (followNow && Date.now() - followAt < 5 * 60_000) return followNow;
    followAt = Date.now();
    return (followNow = (async () => {
      const v = await run(["--version"], { whole: true });
      if ("missing" in v || v.code !== 0) return false;
      const version = (v.out || v.err).trim();
      if (!followBy.has(version)) {
        const h = await run(["follow", "--help"]);
        followBy.set(version, !("missing" in h) && h.code === 0 && canFollowIn(`${h.out}\n${h.err}`));
      }
      return followBy.get(version)!;
    })());
  };
  // D848: whether this nmem lists `bridge contact-status` (0.10.129), per version; asked once and
  // cached like `canFollowNow`, so two cards on one version read the help once.
  const statusBy = new Map<string, boolean>();
  const statusRefused = new Set<string>(); // nmem versions whose contact-status Mem answered 400 (this run)
  let statusNow: Promise<boolean> | undefined;
  let statusAt = -Infinity;
  const canContactStatusNow = (): Promise<boolean> => {
    if (statusNow && Date.now() - statusAt < 5 * 60_000) return statusNow;
    statusAt = Date.now();
    return (statusNow = (async () => {
      const v = await run(["--version"], { whole: true });
      if ("missing" in v || v.code !== 0) return false;
      const version = (v.out || v.err).trim();
      if (!statusBy.has(version)) {
        const h = await run(["contact-status", "--help"]);
        statusBy.set(version, !("missing" in h) && h.code === 0);
      }
      return statusBy.get(version)!;
    })());
  };
  const replyBy = new Map<string, string[]>(); // D400: Mem's reply argv prefix per message handle (this run)
  /** D418: Mem's reply argv for a message, from a fresh read of the inbox (its entry stays listed until it expires). */
  const routeFor = async (messageId: string): Promise<string[] | undefined> => {
    for (const { pl, args } of await inboxes()) {
      const got = await readInbox(args, pl.context);
      if ("fail" in got) continue;
      const list = Array.isArray(got.j?.messages) ? got.j.messages : [];
      for (const m of list) {
        const id = typeof m === "object" ? (str(m?.message) ?? str(m?.message_id) ?? str(m?.id)) : undefined;
        const r = id && typeof m === "object" ? memArgv(m?.reply_args_prefix, "reply") : undefined;
        if (id && r) replyBy.set(id, r);
      }
      if (replyBy.has(messageId)) return replyBy.get(messageId);
    }
    return undefined;
  };
  /** What a write came to (`letterOutcome`). `operation`: the one it must name, when it was known before the call. */
  const sent = (r: Ran, operation?: string): BridgeResult<{ messageId?: string; operation?: string }> => {
    if ("missing" in r) return failure(r); // never started: nothing left this computer
    if (r.code === 0) heardBackend(parse(r.out), false); // mem#11928: a send/reply answer's own backend word (Mem keeps Cloud's as it was)
    const o = letterOutcome(r, operation);
    if (o.is === "sent") return { ok: true, messageId: o.messageId, operation: o.operation };
    if (o.is === "refused") return { ok: false, reason: "refused", code: o.code, message: "Nowledge Mem didn't take it; nothing went out." };
    return { ok: false, reason: "unavailable", message: "Nowledge Mem didn't say whether it went out.", ...(o.operation ? { operation: o.operation } : {}) };
  };
  /**
   * D730 (#284): Mem's own backend, from an answer. An inbox answer without the word is Cloud's (Mem
   * keeps Cloud's JSON as it was); another answer counts only when it says. D784: an inbox
   * answer's `coverage` decides whether one read covers every Space (`wideFromAnswers`), on both backends.
   */
  const heardBackend = (j: any, inbox: boolean) => {
    if (!j || typeof j !== "object" || Array.isArray(j)) return;
    const b = str(j.backend);
    if (inbox) {
      const c = str(j.coverage);
      if (c === "authorized_spaces") coverageSaid = "wide";
      else if (c === "selected_space_only") coverageSaid = "narrow";
      else if (!(b ?? backendSaid) || (b ?? backendSaid) === "cloud") coverageSaid = undefined; // Cloud's older answers: as before
    }
    if (b === "local" || b === "cloud") backendSaid = b;
    else if (inbox) backendSaid = "cloud";
    else return;
    localNow = backendSaid === "local";
    wideNow = wideFromAnswers();
  };
  /**
   * D784: whether a failed wait, watch or follow is Mem (or the CLI) saying it can't do that here,
   * not a moment's trouble: clap's usage error (exit 2) or a typed "unsupported". Remembered per version.
   */
  const refusal = (what: "wait" | "watch" | "follow", r: Ran) => {
    if ("missing" in r || r.code === 0) return;
    const text = `${r.err}\n${r.out}`;
    // 0.10.126's Local refusals are plain text, exit 1, no code (VERIFIED live, research/private/259 §5.7).
    if (r.code === 2 || /supports a passive selected-Space page|has no Local identity-mailbox adapter|unexpected argument|unrecognized (argument|subcommand)|not supported/i.test(text)) refusedBy.add(`${versionNow}\0${what}`);
  };
  /** #284: a stable request ID only where this nmem's send takes one (nowledge-co/mem#11743); 0.10.125 manages it itself. */
  const takesRequestId = async (): Promise<boolean> => {
    if (!localNow) return false;
    if (!requestIdBy.has(versionNow)) {
      const h = await run(["send", "--help"]);
      requestIdBy.set(versionNow, !("missing" in h) && h.code === 0 && /--request-id\b/.test(`${h.out}\n${h.err}`));
    }
    return !!requestIdBy.get(versionNow);
  };
  /**
   * D730 (#284): an uncertain Local send or reply, kept exactly: its argv (the verb, the target and the
   * request id), its body, the Context it went with and that Context's revision. Mem takes the same
   * request id with the same arguments and body as the same original; anything else is another.
   */
  type LocalOp = { args: string[]; text: string; ctx: string; revision?: string; retryable: boolean };
  const localOps = new Map<string, LocalOp>();
  /**
   * mem#11928 (#284): while a Local send or reply is outcome_unknown, core's per-Space Context
   * discovery must not run `agents context select`: a reselected Context refuses the exact replay
   * and hides the original (D730). The hold is on while any such original is kept, off once Mem
   * answers; it says nothing new while it waits.
   */
  let holding = false;
  const holdNow = () => {
    const on = localOps.size > 0;
    if (on === holding) return;
    holding = on;
    try {
      opts.onHold?.(on);
    } catch {
      /* core's own bookkeeping never breaks a turn */
    }
  };
  /** The saved Context's revision (read locally, nothing sent); undefined when it can't be read. */
  const revisionOf = async (ctx: string): Promise<string | undefined> => {
    const c = await run(["agents", "context", "show", "--name", ctx], { whole: true });
    if ("missing" in c || c.code !== 0) return undefined;
    const j = parse(c.out);
    return str(j?.revision) ?? str(j?.context?.revision) ?? str(j?.selection?.revision);
  };
  /**
   * D730: one Local send or reply. While Mem says the outcome is unknown and `retryable`, the very same
   * call is repeated (the same argv, body and Context, never another Context revision: a reselected
   * Context is another sender, and Mem refuses it). It goes out once; the request id is the operation.
   */
  const localWrite = async (requestId: string, op: Omit<LocalOp, "retryable">): Promise<BridgeResult<{ messageId?: string; operation?: string }>> => {
    let r = await writeKeyed(op.args, op.text, op.ctx);
    const now = () => ("missing" in r ? undefined : letterOutcome(r, requestId));
    for (const ms of delays) {
      const o = now();
      if (o?.is !== "unknown" || !o.retryable) break;
      if ((await revisionOf(op.ctx)) !== op.revision) break;
      await Bun.sleep(ms);
      r = await writeKeyed(op.args, op.text, op.ctx);
    }
    const o = now();
    if (o?.is === "unknown") localOps.set(requestId, { ...op, retryable: !!o.retryable });
    else localOps.delete(requestId);
    holdNow();
    return sent(r, requestId);
  };
  /**
   * The inboxes to read: each place's own, or (wide) the home's one inbox for every Space: D400, the
   * plain `inbox` on an identity-inbox nmem (0.10.121), else `inbox --all-spaces`.
   */
  const inboxes = async (): Promise<{ pl: BridgePlace; args: string[] }[]> => {
    const sh = await inboxShape();
    // D784 (VERIFIED live, research/private/259 §5.4): on Local with a 0.10.127 CLI each place is
    // read with its Space named (`bridge --space-id <id> inbox` on that Space's own Context): the
    // unscoped read of a Context `select`ed for a Space answered that Space `unavailable` and missed
    // its mail; the named Space returned it.
    if (!wideNow && localNow && parityCli()) return places.map((pl) => ({ pl, args: pl.spaceId ? ["--space-id", pl.spaceId, "inbox"] : ["inbox"] }));
    if (!wideNow) return places.map((pl) => ({ pl, args: ["inbox"] }));
    return [{ pl: home, args: sh?.identity && !sh.allSpaces ? ["inbox"] : ["inbox", "--all-spaces"] }];
  };
  /**
   * D400: the person's Spaces by id, from passive `bridge setup` (no context, nothing chosen), read once
   * when the identity inbox names a Space only by id (nmem 0.10.121's entries carry `space_id` alone).
   */
  const names = new Map<string, { spaceLabel?: string; kind?: string }>();
  let namesRead: Promise<void> | undefined;
  const learnNames = () =>
    (namesRead ??= (async () => {
      const r = await run(["bridge", "setup"], { whole: true });
      if ("missing" in r || r.code !== 0) return void (namesRead = undefined);
      for (const c of Array.isArray(parse(r.out)?.candidates) ? parse(r.out).candidates : []) {
        const id = str(c?.id);
        if (id) names.set(id, { ...(str(c?.label) ? { spaceLabel: str(c.label) } : {}), ...(str(c?.kind) ? { kind: str(c.kind) } : {}) });
      }
    })());
  /** D334: the Space an inbox entry or an opened message names (wide), else its place's. */
  const spaceIn = (o: any, pl: BridgePlace): { id?: string; label?: string; kind?: string } => {
    const id = str(o?.space_id) ?? str(o?.resolved_space_id) ?? str(o?.space?.id) ?? (typeof o?.space === "string" ? o.space : undefined);
    if (wideNow && id) {
      const known = places.find((p) => p.spaceId === id) ?? names.get(id);
      const label = str(o?.space?.label) ?? str(o?.space_label) ?? str(o?.space_name) ?? known?.spaceLabel;
      const kind = str(o?.space?.kind) ?? str(o?.space_kind) ?? known?.kind;
      return { id, ...(label ? { label } : {}), ...(kind ? { kind } : {}) };
    }
    return { ...(pl.spaceId ? { id: pl.spaceId } : {}), ...(pl.spaceLabel ? { label: pl.spaceLabel } : {}), ...(pl.kind ? { kind: pl.kind } : {}) };
  };
  /**
   * D367: the rest of an inbox after its first page, as one answer. Mem answers oldest first, so the
   * newest mail is on the last page: every page is read, at most `inboxPages`. A page that fails or
   * adds nothing ends it with what came so far (the next check reads again).
   */
  const restOfInbox = async (first: any, args: string[], ctx: string): Promise<any> => {
    let all = first;
    let page = first;
    let restarted = false;
    for (let n = 1; n < inboxPages; n++) {
      const cursor = inboxNext(page);
      if (!cursor) break;
      const r = await read([...args, "--cursor", cursor], ctx);
      // D400: an identity cursor goes stale when a Context or Space changes: once, from page one again.
      if (!("missing" in r) && r.code !== 0 && !restarted && cursorStale(`${r.err}\n${r.out}`)) {
        restarted = true;
        const again = await read(args, ctx);
        const p0 = "missing" in again || again.code !== 0 ? undefined : parse(again.out);
        if (p0 === undefined) break;
        all = mergeInboxPages(all, p0);
        page = p0;
        n = 0;
        continue;
      }
      if ("missing" in r || r.code !== 0) break;
      const p = parse(r.out);
      if (p === undefined) break;
      const had = inboxIds(all).length;
      all = mergeInboxPages(all, p);
      if (inboxIds(all).length === had) break; // nothing new: never a loop on a cursor that repeats
      page = p;
    }
    return all;
  };
  /** One inbox, every page (D367): the answer, or why it didn't come. */
  const readInbox = async (args: string[], ctx: string): Promise<{ j: any } | { fail: BridgeFailure }> => {
    const r = await read(args, ctx);
    if ("missing" in r || r.code !== 0) return { fail: failure(r) };
    const j = parse(r.out);
    if (j === undefined) return { fail: { ok: false, reason: "unavailable", message: "Bridge gave no answer (it may be switched off for this account)." } };
    heardBackend(j, true);
    return { j: await restOfInbox(j, args, ctx) };
  };
  return {
    async check(known) {
      const messages: BridgeMessage[] = [];
      let reads: Record<string, boolean> | undefined;
      let receipts: Record<string, OpRead> | undefined;
      let stuckIn: { code: string; space: string } | undefined;
      let answered = false;
      let lastFail: BridgeFailure | undefined;
      // D604: the Spaces this mailbox was read in, so the home knows (and says) where it receives.
      const receives: { id: string; label: string }[] = [];
      const receivesIn = async (j: any, pl: BridgePlace) => {
        const seen = Array.isArray(j?.spaces) ? j.spaces.filter((x: any) => str(x?.status) === "observed" && str(x?.space_id)) : [];
        if (wideNow && seen.length) {
          if (seen.some((x: any) => !str(x?.space?.label) && !places.some((p) => p.spaceId === str(x.space_id) && p.spaceLabel) && !names.has(str(x.space_id)!))) await learnNames().catch(() => {});
          for (const x of seen) {
            const sp = spaceIn(x, pl);
            if (sp.id && !receives.some((r) => r.id === sp.id)) receives.push({ id: sp.id, label: sp.label ?? sp.id });
          }
        } else if (pl.spaceId && !receives.some((r) => r.id === pl.spaceId)) {
          // D784: never a Space the answer itself says it didn't read (`spaces[]` naming it unavailable).
          const said = Array.isArray(j?.spaces) ? j.spaces.find((x: any) => str(x?.space_id) === pl.spaceId) : undefined;
          if (said && str(said.status) !== "observed") return;
          receives.push({ id: pl.spaceId, label: pl.spaceLabel ?? pl.spaceId });
        }
      };
      for (const { pl, args } of await inboxes()) {
        // D784: the home's read (first) said it covers every Space: the other readers are not asked.
        if (wideNow && pl !== home) continue;
        const got = await readInbox(args, pl.context);
        if ("fail" in got) {
          lastFail = got.fail;
          continue; // one Space not answering doesn't hide the others'
        }
        const j = got.j;
        // D461: every Space refused: not an empty inbox, and not a read.
        const refused = inboxRefused(j);
        if (refused) {
          lastFail = { ok: false, reason: /_denied$|_forbidden$/.test(refused) ? "refused" : "unavailable", code: refused, message: /_denied$|_forbidden$/.test(refused) ? "Bridge refused this connection." : "Nowledge Mem couldn't read any of the partner's Spaces just now." };
          continue;
        }
        answered = true;
        stuckIn ??= stuckSpaceIn(j);
        await receivesIn(j, pl);
        const list = Array.isArray(j?.messages) ? j.messages : Array.isArray(j?.incoming) ? j.incoming : [];
        const entry = (id: string) => list.find((m: any) => (typeof m === "string" ? m : str(m?.message) ?? str(m?.message_id) ?? str(m?.id)) === id);
        // D400: nmem 0.10.121 marks an entry it won't open (`eligible: false`, e.g. `state: "expired"`,
        // VERIFIED 2026-11-19): never opened, so it isn't tried again every check.
        const closed = (id: string) => {
          const e = entry(id);
          return !!e && typeof e === "object" && (e.eligible === false || /^expired$/i.test(str(e.state) ?? ""));
        };
        const fresh = inboxIds(j).filter((id) => !known.has(id) && !closed(id) && !messages.some((m) => m.messageId === id)).slice(0, Math.max(0, maxOpen - messages.length));
        // mem#11928: on Local, the person's own custodian decides "mine" (a name never does).
        const mine = fresh.length ? await mineId() : undefined;
        if (fresh.length && wideNow && fresh.some((id) => {
          const e = entry(id);
          const sid = typeof e === "object" ? str(e?.space_id) ?? str(e?.space?.id) : undefined;
          return !!sid && !str(e?.space?.label) && !places.some((p) => p.spaceId === sid && p.spaceLabel) && !names.has(sid);
        })) await learnNames();
        for (const id of fresh) {
          // D400: Mem's own argv for this entry when it gives one (the identity inbox: the Context it came by).
          const e0 = entry(id);
          const openArgs = typeof e0 === "object" ? memArgv(e0?.open_args, "open") : undefined;
          const listed = typeof e0 === "object" ? memArgv(e0?.reply_args_prefix, "reply") : undefined;
          if (listed) replyBy.set(id, listed);
          // `open` records this recipient's first read: Ducter has the body in its Log from here on.
          // nmem 0.10.121 (VERIFIED 2026-11-19): Mem's argv already ends in the entry's `reference` (`bm1:…`).
          const o = openArgs ? await readWhole(namesTarget(openArgs) ? openArgs : [...openArgs, id]) : await read(["open", id], pl.context);
          if ("missing" in o || o.code !== 0) continue; // left unread; the next check tries again
          const b = parse(o.out);
          const body = str(b?.body) ?? str(b?.message?.body) ?? str(b?.text);
          if (!body) continue;
          // mem#11928 (#284): Mem's own backend word in the open answer, before anything it decides.
          heardBackend(b, false);
          // D595: nmem 0.10.124's `open` returns the same scoped reply argv as the entry (#11277 via #11288,
          // VERIFIED read-only 2026-11-26): the opened message's own is taken first, the entry's for an older nmem.
          const replyArgs = memArgv(b?.reply_args_prefix, "reply") ?? listed;
          if (replyArgs) replyBy.set(id, replyArgs);
          // D418: nmem 0.10.121's `open` carries no time; its entry's `expires_at_ms` is 7 days after the send
          // (VERIFIED, research/161 §9), so a message read late still says when it was sent.
          const exp = typeof e0 === "object" && typeof e0?.expires_at_ms === "number" ? e0.expires_at_ms : undefined;
          // D557: nmem 0.10.123's `open` and entry carry `created_at_us` (VERIFIED 2026-11-25), read first.
          const us = typeof b?.created_at_us === "number" ? b.created_at_us : typeof e0 === "object" && typeof e0?.created_at_us === "number" ? e0.created_at_us : undefined;
          const sentAt = (us ? new Date(Math.floor(us / 1000)).toISOString() : undefined) ?? str(b?.sent_at) ?? str(b?.created_at) ?? str(b?.message?.created_at) ?? (typeof e0 === "object" ? str(e0?.sent_at) ?? str(e0?.created_at) : undefined) ?? (exp ? new Date(exp - MEM_TTL_MS).toISOString() : undefined);
          // nmem 0.10.118's `open` (VERIFIED): `{message, body, reply_to, outgoing}`, where `reply_to` is
          // the handle `reply` takes, the message's own id. Only a different one names a parent.
          const handle = str(b?.reply_to);
          const inReplyTo = str(b?.in_reply_to) ?? str(b?.message?.in_reply_to) ?? (handle && handle !== id ? handle : undefined);
          // D364: `in_reply_to: null` is Mem's linked shape saying this is an original, not an answer
          // (nmem 0.10.120+; 0.10.119 never sends the key on an original). D557: on nmem 0.10.120 or later
          // every message is in that shape (VERIFIED live 2026-11-25), so one without a parent is an original.
          const linked = !inReplyTo && (linksNow || (!!b && typeof b === "object" && b.in_reply_to === null) || (!!b?.message && typeof b.message === "object" && b.message.in_reply_to === null) || (typeof e0 === "object" && e0?.in_reply_to === null));
          let who = b?.message && typeof b.message === "object" ? { ...b, ...b.message } : b;
          // mem#11928 (#284): Local names the sender by a custodian and an agent id; the contacts card
          // is where the name a person reads is (never the raw id).
          if (localNow) who = await senderNamed(who);
          const agent = agentOf(who);
          const sp = spaceIn(typeof entry(id) === "object" ? { ...entry(id), ...who } : who, pl);
          // In the user's "Only me" place every sender is one of their own agents, named or not
          // (D249; D294: Mem #10278's `sender.member` may be a display name, not the custodian id).
          // Elsewhere, only a sender whose member is the user's own.
          const said = memberOf(who);
          const byMember = !!(said.id || said.name) && isMine(who, mine);
          // The saved context is read only when it decides something (an own sender in an unnamed Space doesn't).
          const personal = sp.kind ? sp.kind === "personal" : byMember && !sp.id ? false : await personalSpace(wideNow ? places.find((p) => p.spaceId === sp.id) : pl, sp.id);
          const own = byMember || personal;
          // D334: a teammate's agent is told by its Space ("reviewer (dev team)", "AI agent (Everyone)").
          const shared = !personal && !!sp.id;
          // D418: an own agent Mem doesn't name, by what it says it is ("我是 Wey 的 Mem 协作 Codex"); never a teammate's.
          const self = own && !agent ? ownAgentSelf(body) : undefined;
          // D470 round 2 (hel, 2026-11-22): a sender Mem names in no way but that is known (its agent, or one of
          // the person's own that says what it is) is logged by that name, never "another agent".
          const said0 = senderOf(who);
          const from = said0 === "another agent" ? (agent ?? self?.agent ?? said0) : said0;
          const named = !own && sp.label ? `${agent ?? (from === "another agent" ? "AI agent" : from)} (${sp.label})` : from;
          messages.push({
            messageId: id,
            from: named,
            ...(!own && said.name && !memberIdLabel(said.name) && said.name !== agent ? { member: said.name } : {}),
            ...(agent ? { agent } : self ? { agent: self.agent, selfNamed: true as const, ...(self.role ? { role: self.role } : {}) } : {}),
            ...(!agent && !self && hostOf(who) ? { host: hostOf(who) } : {}),
            ...(own ? { mine: true } : {}),
            ...(replyArgs ? { route: replyArgs } : {}),
            text: clip(body, MAX_TEXT),
            ...(sentAt ? { sentAt } : {}),
            ...(inReplyTo ? { inReplyTo } : {}),
            ...(linked ? { linked: true as const } : {}),
            ...(sp.id ? { space: sp.id } : {}),
            ...(sp.label ? { spaceLabel: sp.label } : {}),
            ...(shared ? { shared: true } : {}),
            ...((refs) => (refs.length ? { refs } : {}))(refsIn(b, body)),
          });
        }
        // D784 (amends D730's skip): read or unread only where Mem says it has a receipt. A Local
        // inbox lists no outgoing rows (`spaces[].outgoing: null`, VERIFIED): its receipts are in the
        // outbox, read below; a 0.10.126 host has none anywhere, so nothing is said there.
        const rd = outgoingReads(j);
        if (rd) reads = { ...(reads ?? {}), ...rd };
        const rc = outgoingReceipts(j);
        if (rc) receipts = { ...(receipts ?? {}), ...rc };
        if (localNow && !outgoingList(j)) {
          const ob = await read(["outbox"], pl.context);
          const items = "missing" in ob || ob.code !== 0 ? [] : (parse(ob.out)?.items ?? []);
          for (const it of Array.isArray(items) ? items : []) {
            const mid = str(it?.message);
            const rr = mid ? receiptOf(it) : undefined;
            if (mid && rr) receipts = { ...(receipts ?? {}), [mid]: rr };
          }
        }
      }
      if (!answered && lastFail) return lastFail;
      return { ok: true, messages, ...(reads ? { reads } : {}), ...(receipts ? { receipts } : {}), ...(stuckIn ? { stuckIn } : {}), ...(receives.length ? { receives } : {}) };
    },
    async inboxIds() {
      const ids: string[] = [];
      for (const { pl, args } of await inboxes()) {
        if (wideNow && pl !== home) continue; // D784: the home's read covered every Space
        const got = await readInbox(args, pl.context);
        if ("fail" in got) return got.fail;
        for (const id of inboxIds(got.j)) if (!ids.includes(id)) ids.push(id);
      }
      return { ok: true, ids };
    },
    // D335: a long-poll when the CLI offers one, asked once per nmem version.
    // D784: on both backends, from the CLI's help and Mem's own refusals; never the backend's name.
    // D784: on Local only while the home reads one Space: a Local wait or watch observes the
    // unscoped inbox of its Context, which the live check saw miss another Space's mail (§5.4), and
    // the partner rests its minute timer while every reader waits.
    async canWait() {
      const sh = await inboxShape();
      // Wide through `--all-spaces` (an earlier #10402 preview): the wait must take it too.
      return !refusedNow("wait") && (!localNow || places.length === 1) && !!sh && sh.waitMax > 0 && (!wideNow || sh.identity || sh.allSpaces);
    },
    // D400: `--watch` (nmem 0.10.121): the identity inbox only, never with a Space selector.
    async canWatch() {
      const sh = await inboxShape();
      return !refusedNow("watch") && (!localNow || places.length === 1) && !!sh && sh.watch && (sh.identity || !wideNow);
    },
    // D656: `follow <operation>` (nmem 0.10.125): one original, one scan, no `--wait`.
    async canFollow() {
      await inboxShape();
      return !refusedNow("follow") && canFollowNow();
    },
    async follow(operation, space) {
      const r = await run(["follow", operation, "--max-pages", "3"], { ctx: ctxFor(space) });
      refusal("follow", r);
      if (!("missing" in r) && r.code !== 0) {
        // D874: the body is gone on Mem's side; the inbox is the path for this one.
        const e = mailboxError(`${r.err}\n${r.out}`);
        if (followGone(e)) return { ok: false, reason: "refused", gone: true, code: e.code ?? "http_410", message: "Nowledge Mem no longer keeps this message, so it can't be followed; the inbox still brings its answer." };
      }
      if ("missing" in r || r.code !== 0) return failure(r);
      const j = parse(r.out);
      if (j === undefined) return { ok: false, reason: "unavailable", message: "Bridge gave no answer." };
      const messages = followMessagesIn(j);
      // An answer whose shape this branch doesn't know is not adopted: the inbox finds the reply as before.
      return { ok: true, messages, adopted: messages.length > 0 };
    },
    // D848: `contact-status <contact>` (nmem 0.10.129), one read-only line, never a watch or a retry.
    async contactStatus(contact, space) {
      // A named session's handle is not an identity contact (its page says so); never ask about it.
      if (/^ss-/.test(contact)) return { receives: undefined };
      if (!(await canContactStatusNow())) return { receives: undefined };
      if (statusRefused.has(versionNow)) return { receives: undefined };
      // Five seconds, no --watch, with the Space's own Context (D784's Local rule).
      const r = await run(["contact-status", contact], { ctx: ctxFor(space), limitMs: 5_000 });
      if (!("missing" in r) && r.code !== 0) {
        // D874: Mem Cloud answered 400 (`cloud_agent_recipients_request_invalid`) from 2026-11-26
        // until its 2026-12-08 deploy (D595, D848; it answers since, D913). A 400 is Mem's
        // request failing, not this contact: "can't tell", asked once per nmem version, so no later
        // card waits on the same refusal.
        const e = mailboxError(`${r.err}\n${r.out}`);
        if (e.http === 400 || /_request_invalid$/.test(e.code ?? "")) statusRefused.add(versionNow);
      }
      if ("missing" in r || r.code !== 0) return { receives: undefined };
      // D913 (VERIFIED on hel 2026-12-08, nmem 0.10.129, Mem Cloud): one line
      // `{event: "contact_snapshot", backend, coverage, space_id, contact, mailbox_state}` with
      // `mailbox_state` "available" or "not_registered" (an identity with no mailbox: it can't receive).
      const state = str(firstJsonLine(r.out)?.mailbox_state)?.toLowerCase();
      if (state === "available") return { receives: true };
      if (state === "unavailable" || state === "not_registered" || state === "disabled" || state === "unregistered" || state === "revoked") return { receives: false };
      return { receives: undefined };
    },
    // D335 with D334: one long-poll per place's context, or (wide) one on the home's for every Space.
    waitContexts() {
      return wideNow ? [home.context] : places.map((pl) => pl.context);
    },
    async waitInbox(seconds, context) {
      const all0 = await inboxes();
      const at0 = all0.find(({ pl }) => pl.context === context) ?? all0[0]!;
      // The wait is the CLI's unscoped inbox (VERIFIED on Local; a Space selector with --wait is not).
      const at = { pl: at0.pl, args: at0.args.filter((a, i, xs) => a !== "--space-id" && xs[i - 1] !== "--space-id") };
      // D400: never longer than this CLI takes (nmem 0.10.121: 1..=5 s), and once more at the bound a refusal names.
      const sh = await inboxShape();
      const cap = waitCap ?? (sh?.waitMax || seconds);
      let s = Math.max(1, Math.min(seconds, cap));
      let r = await run([...at.args, "--wait", String(s)], { ctx: at.pl.context, limitMs: s * 1000 + timeoutMs });
      const bound = "missing" in r || r.code === 0 ? undefined : waitBoundIn(`${r.err}\n${r.out}`);
      if (bound && bound > 0 && bound < s) {
        waitCap = bound;
        s = bound;
        r = await run([...at.args, "--wait", String(s)], { ctx: at.pl.context, limitMs: s * 1000 + timeoutMs });
      }
      refusal("wait", r);
      if ("missing" in r || r.code !== 0) return failure(r);
      const j = parse(r.out);
      if (j === undefined) return { ok: false, reason: "unavailable", message: "Bridge gave no answer." };
      // D367: the wait answers the first page (oldest first); new mail is on the last one.
      // D784 (VERIFIED live, §5.7): `wait_applied: false` is Mem saying it didn't hold (it returns
      // at once while any entry is pending, and opened entries stay pending): `held: false`.
      return { ok: true, ids: inboxIds(await restOfInbox(j, at.args, at.pl.context)), ...(j?.wait_applied === false ? { held: false as const } : {}) };
    },
    watchInbox(onChange, context) {
      const ctx = context ?? home.context;
      let stopped = false;
      let proc: ReturnType<typeof Bun.spawn> | undefined;
      try {
        proc = Bun.spawn([bin, "--json", "--agent-context", ctx, "bridge", "inbox", "--watch"], { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: nmemEnv(env) });
      } catch {
        return { stop() {}, ended: Promise.resolve({ ok: false as const, reason: "not_configured" as const, message: "Nowledge Mem isn't installed on this machine." }) };
      }
      const p = proc;
      const ended = (async (): Promise<BridgeResult<{}>> => {
        let other = "";
        let lastPage: string | undefined;
        const lines = (async () => {
          const dec = new TextDecoder();
          let buf = "";
          for await (const chunk of p.stdout as ReadableStream<Uint8Array>) {
            buf += dec.decode(chunk, { stream: true });
            let i: number;
            while ((i = buf.indexOf("\n")) >= 0) {
              const line = buf.slice(0, i).trim();
              buf = buf.slice(i + 1);
              if (!line) continue;
              const pj = parse(line);
              if (pj !== undefined) {
                // D784 (VERIFIED live on 0.10.127 Local, §5.7): a line may be a whole inbox page
                // (no `event`): one at the start, one per change. A page whose handles are the last
                // page's says nothing new; the first one only sets what was there.
                if (!pj?.event && Array.isArray(pj?.messages)) {
                  const ids = inboxIds(pj).join("\n");
                  const was = lastPage;
                  lastPage = ids;
                  if (was === undefined || was === ids) continue;
                }
                if (!stopped) onChange();
              } else other = clip(`${other}\n${line}`, 2000);
            }
          }
          if (buf.trim()) other = clip(`${other}\n${buf.trim()}`, 2000);
        })();
        const [err, code] = await Promise.all([new Response(p.stderr as ReadableStream).text(), p.exited, lines]);
        if (stopped) return { ok: true };
        if (code === 0) return { ok: false, reason: "unavailable", message: "Bridge's watch ended." };
        refusal("watch", { code, out: other, err });
        return failure({ code, out: other, err });
      })();
      return {
        stop() {
          if (stopped) return;
          stopped = true;
          p.kill();
        },
        ended,
      };
    },
    async reply(messageId, text, space, route, request) {
      await inboxShape();
      if (localNow && space && !places.some((place) => place.spaceId === space)) return { ok: false, reason: "unavailable", message: "No Local Agent Context is selected for that Space." };
      if (localNow && (await takesRequestId())) {
        const requestId = request ?? randomUUID(); // D1265: the letter's own, kept in the Log
        const ctx = ctxFor(space);
        return localWrite(requestId, { args: ["reply", "--request-id", requestId, "--body-file", "-", messageId], text, ctx, revision: await revisionOf(ctx) });
      }
      // Body through stdin (--body-file -): text starting with "-" can't parse as a flag.
      // D400: Mem's own reply argv when the inbox gave one (it keeps the original's Context and Space).
      // D418: the one kept in the Log with the message first (this run's map is empty after a restart);
      // with neither, on an identity-inbox nmem, the inbox is read again for it: the bare id with the
      // home's context is not how 0.10.121 replies (on hel, 2026-11-20, three replies to mail in another
      // Space went that way and Mem took none of them).
      let pre = memArgv(route, "reply") ?? replyBy.get(messageId);
      // (Only once this run has read the inbox's shape: a check always comes before a reply.)
      if (!pre && shapeNow && (await shapeNow)?.identity) pre = await routeFor(messageId);
      if (pre) return sent(await writeWhole([...pre, "--body-file", "-", ...(namesTarget(pre) ? [] : [messageId])], text));
      // D334: in the Space the message came in, with that Space's context.
      return sent(await write(["reply", "--body-file", "-", messageId], text, ctxFor(space)));
    },
    // Read-only discovery, then a send the user confirmed (design/bridge.md, S2). D334: in every
    // Space the person reads (`--all-spaces`); an nmem without it, the home's own Space. D400: on an
    // identity-inbox nmem (0.10.121) the plain `contacts` groups one card per identity across Spaces
    // and a send resolves it in the home's Space; `--all-spaces` (one card per Space) if that fails.
    async contacts(query) {
      const sh = await inboxShape();
      const plain = () => read(["contacts", "--query", query]);
      const every = () => read(["contacts", "--all-spaces", "--query", query]);
      // mem#11928 (#284): Local's contacts are this device's inventory in one answer (no Cloud
      // `--all-spaces`), so the plain read comes first there too.
      const plainFirst = !!sh?.identity || localNow;
      let r = plainFirst ? await plain() : await every();
      if (plainFirst) {
        if (!localNow && !("missing" in r) && r.code !== 0) r = await every();
      } else if (!("missing" in r) && r.code !== 0 && /all-spaces|unexpected argument|unrecognized/i.test(`${r.err}\n${r.out}`)) r = await plain();
      if ("missing" in r || r.code !== 0) return failure(r);
      const j = parse(r.out);
      if (j === undefined) return { ok: false, reason: "unavailable", message: "Bridge gave no answer (it may be switched off for this account)." };
      heardBackend(j, false); // mem#11928: Mem's own backend word in the contacts answer
      const more = contactsMore(j);
      // D848: a native session the person named is an S2 recipient beside Mem's contacts, once per handle.
      const me = await mineId();
      const all: BridgeContact[] = [];
      for (const c of [...contactsOf(j, me), ...namedSessionsOf(j, me)]) if (!all.some((x) => x.contact === c.contact)) all.push(c);
      // A card without a Space came from the home's own.
      const cards = all.map((c) => (c.space ? c : { ...c, ...(home.spaceId ? { space: home.spaceId } : {}), ...(home.spaceLabel ? { spaceLabel: home.spaceLabel } : {}) }));
      // D338: a card in a Space the home doesn't read (known only when every place names its Space).
      const known = !wideNow && places.every((p) => !!p.spaceId);
      for (const c of cards) if (known && c.space && !places.some((p) => p.spaceId === c.space)) c.unheard = true;
      return { ok: true, contacts: cards, more };
    },
    async mailboxes() {
      // D560: Mem's connections in the home's Space (the login's whole list, the same in every Space:
      // VERIFIED on hel), a few pages at most; the partner's own identity is never one of the person's tools.
      const own = await placeOf(home.context);
      const space = home.spaceId ?? own.space;
      const skip = (a: string) => ducterIdentity(a) || a === own.agent;
      const found = new Map<string, { harness: string; open: boolean }>();
      let after: string | undefined;
      for (let page = 0; page < 5; page++) {
        const r = await read(["connections", "list", ...(space ? ["--space-id", space] : []), ...(after ? ["--after-connection-id", after] : [])]);
        if ("missing" in r || r.code !== 0) return failure(r);
        const j = parse(r.out);
        if (j === undefined) return { ok: false, reason: "unavailable", message: "Bridge gave no answer." };
        for (const x of receiversOf(j, skip)) found.set(x.harness, x);
        after = str(j?.next_connection_id);
        if (!after) break;
      }
      return { ok: true, list: [...found.values()] };
    },
    async resource(uri) {
      if (!/^nowledgemem:\/\/[^\s]{1,400}$/i.test(uri)) return undefined;
      const r = await retried(() => run(["--agent-context", home.context, "resources", "get", "--", uri], { whole: true, limitMs: Math.min(timeoutMs, 10_000) }), false);
      if ("missing" in r || r.code !== 0) return undefined;
      return resourceOf(r.out);
    },
    async sharedPlan(doc) {
      // D903: read only, on the home, with the Context of the plan's own Space when the
      // home reads it (Mem refuses a descriptor of another selected Space). `--online` fetches the
      // current view; never `join`, `edit` or `sync`: no writer, nothing that keeps syncing.
      const space = (doc.scope as { authority?: { space_id?: unknown } }).authority?.space_id;
      const ctx = (typeof space === "string" && places.find((p) => p.spaceId === space)?.context) || home.context;
      const r = await retried(() => run(["--agent-context", ctx, "collab", "read", "--online", "--document-json", JSON.stringify(doc), lookAlias(doc)], { whole: true, limitMs: Math.min(timeoutMs, 15_000) }), false);
      if ("missing" in r || r.code !== 0) return undefined;
      return planViewOf(r.out);
    },
    async send(contact, text, space, request) {
      await inboxShape();
      if (localNow && space && !places.some((place) => place.spaceId === space)) return { ok: false, reason: "unavailable", message: "No Local Agent Context is selected for that Space." };
      if (localNow && (await takesRequestId())) {
        const requestId = request ?? randomUUID(); // D1265: the letter's own, kept in the Log
        const ctx = ctxFor(space);
        return localWrite(requestId, { args: ["send", "--to", contact, "--request-id", requestId, "--body-file", "-"], text, ctx, revision: await revisionOf(ctx) });
      }
      return sent(await write(["send", "--to", contact, "--body-file", "-"], text, ctxFor(space)));
    },
    // Recovery of an unknown outcome (D106): read-only, then resume the same original.
    async outbox(spaces) {
      const ops: BridgeOp[] = [];
      let answered = false;
      let complete = true;
      let lastFail: BridgeFailure | undefined;
      await inboxShape();
      // D418 (wide): the home's outbox, and each other Space an op went out in by Mem's Space selector
      // (`--resolved-space-id <id>` with the home's context answers that Space's, VERIFIED read-only on hel).
      const home0 = (await placeOf(home.context)).space ?? home.spaceId;
      // D784: on Local each Context's outbox lists only its own originals (Mem's Local rule), so
      // it is read per place even while one reader covers every Space.
      const reads: { ctx: string; args: string[]; space?: string }[] = wideNow && !localNow
        ? [{ ctx: home.context, args: ["outbox"] }, ...[...new Set(spaces ?? [])].filter((x) => x && x !== home0).map((x) => ({ ctx: home.context, args: ["--resolved-space-id", x, "outbox"], space: x }))]
        : places.map((pl) => ({ ctx: pl.context, args: ["outbox"], ...(pl.spaceId ? { space: pl.spaceId } : {}) }));
      for (const at of reads) {
        const r = await read(at.args, at.ctx);
        if ("missing" in r || r.code !== 0) {
          lastFail = failure(r);
          complete = false;
          continue;
        }
        const j = parse(r.out);
        if (j === undefined) {
          complete = false;
          continue;
        }
        answered = true;
        // D418: only Mem's own word that this is the whole of it lets a missing op count as never sent.
        // D784 (VERIFIED live, §5.5): the Local outbox says it with `has_more: false` and
        // `next_cursor: null` (no top-level outcome_unknown).
        const whole = j?.outcome_unknown === false || (j?.has_more === false && (j?.next_cursor === null || j?.next_cursor === undefined));
        if (!whole || !!str(j?.next) || !!str(j?.next_cursor)) complete = false;
        const list = Array.isArray(j?.operations) ? j.operations : Array.isArray(j?.outgoing) ? j.outgoing : Array.isArray(j?.items) ? j.items : Array.isArray(j) ? j : [];
        for (const o of list.map(opOf).filter((o: BridgeOp | undefined): o is BridgeOp => !!o)) ops.push({ ...o, ...(at.space ? { space: at.space } : {}) });
      }
      if (!answered) return lastFail ?? { ok: false, reason: "unavailable", message: "Bridge gave no answer." };
      return { ok: true, ops, complete };
    },
    async inspect(operation, space) {
      const r = await read(["inspect", operation], ctxFor(space));
      if ("missing" in r || r.code !== 0) return failure(r);
      const said = opOf(parse(r.out));
      const op = said?.operation === operation ? said : undefined; // an answer about another one tells nothing
      // mem#11928 (#284): Mem's committed (or failed) receipt settles the kept original; the hold
      // ends with it. Still unknown: the replay window is open, so the Context stays untouched.
      if (op && (op.state === "sent" || op.state === "failed") && localOps.delete(operation)) holdNow();
      return op ? { ok: true, op: { ...op, ...(space ? { space } : {}) } } : { ok: false, reason: "unavailable", message: "Bridge gave no answer." };
    },
    async resume(operation, space) {
      // D730: a kept uncertain Local send is recovered by repeating it exactly, only while Mem said
      // `retryable` and its Context is still the same revision; Local `resume` only confirms a
      // committed receipt (it never replays an unresolved original), so otherwise it is asked that.
      const kept = localOps.get(operation);
      if (kept?.retryable && (await revisionOf(kept.ctx)) === kept.revision) {
        const r = await localWrite(operation, kept);
        return r.ok ? { ok: true, ...(r.messageId ? { messageId: r.messageId } : {}) } : r;
      }
      if (kept) {
        localOps.delete(operation);
        holdNow();
      }
      return sent(await run(["resume", operation], { ctx: kept?.ctx ?? ctxFor(space) }), operation);
    },
  };
}

/**
 * D557: whether an nmem (its `--version` line) asks Mem for the linked shape (0.10.120+, #10278), where
 * an answer names its question and an original says so. A pre-release counts; an unreadable one doesn't.
 */
export function linksReplies(version: string): boolean {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!m) return false;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return a > 0 || b > 10 || (b === 10 && c >= 120);
}

/**
 * The Agent Context Bridge runs with, or undefined when it is off (D205). `connected`: the context
 * the user's connection in Settings › 伙伴 saved (core's bridge link), which turns Bridge on by
 * itself. D557: that is the default (D170 (9) met by the live trial of 2026-11-25): the person's own
 * home connects by itself once Mem is ready (core's bridge-auto, D332), with no flag. DUCTER_BRIDGE=0
 * is the off switch for the whole home; DUCTER_BRIDGE=1 pins a context made by hand (tests, the fake)
 * and needs DUCTER_BRIDGE_CONTEXT; DUCTER_BRIDGE_CONTEXT overrides the name.
 * Never a guessed identity or Space: with neither, it is off.
 */
export function bridgeContextFor(env: Record<string, string | undefined>, connected?: string): string | undefined {
  if (env.DUCTER_BRIDGE === "0") return undefined;
  const named = env.DUCTER_BRIDGE_CONTEXT?.trim() || undefined;
  if (env.DUCTER_BRIDGE === "1") return named;
  return connected?.trim() ? (named ?? connected.trim()) : undefined;
}

/**
 * The Bridge client for the environment and the user's connection, or null when Bridge is off.
 * D334: `where`, the Spaces the connection reads (core's bridge link); a context named by hand
 * (DUCTER_BRIDGE_CONTEXT) reads its own Space alone. mem#11928: `onHold` tells core when a Local
 * send's outcome is unknown, so it never reselects a Context meanwhile.
 */
export function bridgeFor(env: Record<string, string | undefined>, connected?: string, where?: BridgeWhere, onHold?: (on: boolean) => void): BridgeClient | null {
  const context = bridgeContextFor(env, connected);
  if (!context) return null;
  const own = !env.DUCTER_BRIDGE_CONTEXT?.trim() && where?.places[0]?.context === context;
  return createNmemBridge({ context, env, ...(own ? { places: where!.places, wide: where!.wide } : {}), ...(onHold ? { onHold } : {}) });
}

/** D334: what decides the partner's client: its context and every Space it reads (a change makes a new one). */
export function bridgeKeyFor(env: Record<string, string | undefined>, connected?: string, where?: BridgeWhere): string | undefined {
  const context = bridgeContextFor(env, connected);
  return context ? JSON.stringify([context, where?.wide ?? false, (where?.places ?? []).map((p) => [p.context, p.spaceId ?? ""])]) : undefined;
}

/** The Bridge client from the environment alone (DUCTER_BRIDGE=1 + DUCTER_BRIDGE_CONTEXT), or null. */
export function bridgeFromEnv(env: Record<string, string | undefined> = process.env): BridgeClient | null {
  return env.DUCTER_BRIDGE === "1" ? bridgeFor(env) : null;
}
