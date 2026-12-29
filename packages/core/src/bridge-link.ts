// D205: the persona's own Bridge connection, made from Settings › 伙伴 with one tap
// (design/bridge.md "Connecting the persona"). Nowledge Mem 0.10.118 can represent an existing
// identity with the user's ordinary Mem sign-in (`nmem bridge connections connect`), so Ducter
// finds the persona's context by itself (D170 (9)) instead of asking the user to make one by hand.
//
// What Ducter runs, all with the home's own nmem:
//   - read-only: `nmem --version` (and, for a version it can't place, `bridge connections --help`)
//     to know the command exists; passive `bridge setup` (no context, no Space, never --enable) for
//     the user's places, of which exactly one with kind "personal" ("Only me") is the persona's;
//     `bridge connections list` once per start, to drop a connection revoked elsewhere.
//   - only on the user's tap: `bridge connections connect --space-id <that exact id> --agent-id
//     <the persona's identity> --context <its context>`, then passive `--agent-context <ctx> bridge
//     setup` to confirm it acts as that identity; 断开 / Disconnect: `bridge connections revoke <id>`.
// Never another identity, another place or another credential: a refusal is said as Mem said it,
// with the step the user takes in Mem, and nothing else is tried. No place is guessed: no single
// personal place means nothing is offered.
//
// D755 (D705 (4)): the anchor is Mem's own answer, read first and without asking (mem-place.ts:
// the write target when it is the person's own place, else the one `write_default` mark, else
// `recommended`, else the single personal place). The person's remembered pick still wins. Several
// personal places with no answer at all (Mem's own `state: "selection_needed"`) are the person's
// pick: pick_space lists them, so they choose one in Settings (the pick is kept in
// <dataDir>/bridge-space-pick.json, per home); a pick no longer listed asks again, never the old id.
// The connect still runs only on the person's tap, with that exact place.
//
// The confirmed connection is kept in <dataDir>/bridge-connection.json; its context turns the
// partner's Bridge on (partner/src/bridge.ts bridgeFor) without DUCTER_BRIDGE=1.
//
// D225: the home's own Mem command line comes first, on the same row: no `nmem` here, or one too
// old for `bridge connections`, is one tap that puts it in or updates it (mem-cli.ts: Mem's official
// route, the same source it came from); not signed in to Nowledge Mem, a one-time connect link the
// user pastes (`nmem connect --skip-tools <link>`, never logged or kept). Then the same row goes on
// to 连上. Mem's agent-facing detail ("stop, don't mint another key") is never shown to the user:
// every registered code is a plain line; anything else is clipped as "what Mem said".
//
// D324: one partner, one mailbox, one home answering it. The identity stays the partner's (D141,
// D312's `ducter-<id>`); the connection is the home's own, named for it (`<identity>-on-<home>-<key
// tag>`, the tag from the home's D293 key), so Mem's own list says which computer holds each one. A
// home that finds another home's active connection for the same identity never connects beside it on
// its own: the row says where the partner answers now (elsewhere) and offers one action, 改由这台收 /
// Receive here instead, which connects here and then revokes the other (the tap is the Go for both).
// A home connected beside another (two from before D324) says so (others) with 只留这台 / Keep only
// this one. A revoke Mem won't do from here (another login's connection) is said, with where to do it.
//
// D334: the address is the identity, not the Space. A Mem context is (identity, one exact Space) and
// `bridge inbox` reads only its context's Space, while the identity is a contact in every Space the
// person is in: a message sent to the partner from a team Space was delivered and never read. So the
// home reads in every Space the identity is reachable in: beside the connection's own context, one
// local context per other Space (`agents context select`, a local write), named `<its label>-in-<space
// slug>`, found at connect and again at the 30-minute recheck (a new Space is added, a gone one
// dropped). A Space Mem won't give a reader for is kept as `unread`: one quiet problem row. Once Mem
// reads every Space with one inbox (nowledge-co/mem#10402; seen as `--all-spaces` in `bridge inbox
// --help`), the per-Space contexts are no longer used: the connection's context alone reads them all.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import type { BridgeCandidate, BridgeRefusal, BridgeView, MemLinkPage } from "@ducter/protocol";
import type { BridgeLinkApi } from "@ducter/protocol/src/internal.ts";
import { nmemTooOld } from "@ducter/protocol";
import { scrub } from "./worker-mem.ts";
import { bridgePlaceFrom, personalSpaces, pickCandidates, shortSpaceId, writeTargetFrom, type PersonalPlace, type PlaceWhy } from "./mem-place.ts";
import { connectLinkFrom, MEM_CLOUD, copyOf, copyPython, externallyManaged, extraBins, findNmem, installPlan, joinPath, MEM_INSTALL_MS, PY_PROBE, realSys, toolOf, updatePlan, type MemCopy, type MemFacts, type MemPlan, type MemStep, type MemSys } from "./mem-cli.ts";
import { nmemEnv, toolEnv } from "@ducter/protocol/src/tool-env.ts";

export { personalSpaces, pickCandidates, shortSpaceId, type PersonalPlace } from "./mem-place.ts";
export const BRIDGE_CONNECTION_FILE = "bridge-connection.json";
/**
 * D705 (issue 284): the personal place the person picked in Settings when Mem listed several
 * "Only me" places and marked none (`bridge-space-pick.json`, per home; the connect still runs
 * only on the person's tap). A pick is kept until it disappears from Mem's candidates.
 */
export const BRIDGE_SPACE_PICK_FILE = "bridge-space-pick.json";
/** The first nmem with `bridge connections` (Mem PR #9996, in 0.10.118). */
export const BRIDGE_CONNECT_SINCE = [0, 10, 118] as const;
/**
 * D730 (issue 284): the first nmem with the backend-neutral Local Bridge CLI (nowledge-co/mem
 * #11743, "route Bridge commands to configured Local backend", merged 2026-11-29; released as
 * 0.10.126 on PyPI 2026-11-30). Before it, a
 * self-hosted Local server's Cloud-only `bridge setup` answers 403 and the journey can't start;
 * after it, the CLI itself routes setup, connections, contacts, inbox, send, reply, outbox,
 * inspect and resume to the Local mailbox. Ducter gates the Local journey on this version, never
 * on the URL or on a 403.
 */
export const BRIDGE_LOCAL_SINCE = [0, 10, 126] as const;
const PROBE_TTL_MS = 5 * 60_000;
/** D664: a look again from Settings reads nmem at most this often (a pane opened twice in a row reads once). */
export const LOOK_AGAIN_MS = 10_000;
const ID = /^[a-z0-9][a-z0-9_.:-]{0,119}$/; // Mem's canonical Agent id (valid_agent_id)

/** One kept connection: what Mem returned for the connect Ducter ran on the user's tap. */
export interface BridgeConnectionRecord {
  context: string;
  agentId: string;
  spaceId: string;
  spaceLabel: string;
  connectionId: string;
  identityBirth?: string;
  /** The passive setup afterwards said it acts as agentId; only then is Bridge on. */
  confirmed: boolean;
  at: string;
  /** D334: the other Spaces the home reads the identity's mailbox in, each through its own local context. */
  places?: { context: string; spaceId: string; spaceLabel: string; kind?: string }[];
  /**
   * D334: Spaces where Mem refused a reader (`agents context select`): the problem row's. D338: why
   * (Mem's code, the HTTP status) and, for a 404, when it was tried and with which nmem: it is tried
   * again once a day, or as soon as nmem's version changes.
   */
  unread?: { spaceId: string; spaceLabel: string; code?: string; status?: number; at?: string; nmem?: string }[];
  /** D334: Mem reads every Space with one inbox (#10402): the connection's context alone. */
  wide?: boolean;
  /**
   * D730 (issue 284): the Bridge backend this connection was made against (mem#11743's Local
   * CLI routing): "local" on a self-hosted Local server. Tells the recheck and the views that the
   * connection list is this device's Contexts (never another home) and that revoke clears only
   * this device.
   */
  backend?: "cloud" | "local";
  /**
   * D730 (issue 284): written as "selected_space_only" on Local before D784; no longer written
   * (Mem says its coverage on each answer, and the partner reads each Space with its own Context).
   * Kept on the type so an older record still parses.
   */
  coverage?: "selected_space_only";
  /**
   * D400: `bridge notices status` (local) said Mem also tells the person about mail to this identity:
   * a second voice for what the partner already handles. `noticesBy`: the nmem version it was read with.
   */
  notices?: boolean;
  noticesBy?: string;
}

/** How the description Ducter enrolls an identity with begins (mem-identity.ts): a card Ducter may keep current. */
export const CARD_MARK = "Ducter, a personal AI partner.";
/**
 * D333, D334, D338: the identity's card in Mem (its public profile description, shown on `bridge
 * contacts` cards in every Space) says where it reads its messages, on its one home, and that it
 * answers in the Space a message came from. `reads`: the labels of the Spaces the home reads now;
 * absent (Mem reads every Space with one inbox, #10402) it says every Space. Otherwise it names only
 * those, and says plainly that a message sent to it in any other Space is not read yet: a card that
 * claimed every Space sent the author's Codex to a mailbox nobody reads (nmem 0.10.120's 404).
 */
export function whereCard(home: string, reads?: readonly string[]): string {
  const head = `${CARD_MARK} Its conversation and its tasks write to Mem as this identity.`;
  if (!reads) return `${head} It reads messages sent to it in every Space it is in, on its home computer ${home}, and replies in the Space the message came from.`;
  const names = [...new Set(reads)].map((l) => `"${l}"`);
  const list = names.length <= 1 ? (names[0] ?? '""') : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${head} It reads messages sent to it only in ${names.length === 1 ? "the Space" : "the Spaces"} ${list}, on its home computer ${home}, and replies in the Space the message came from. A message sent to it in any other Space is not read yet: send to it in ${names.length === 1 ? "that one" : "one of those"}.`;
}

/** D338: the labels of the Spaces a connection reads now, or undefined when Mem reads every Space (wide). */
export function readsOf(r: BridgeConnectionRecord): string[] | undefined {
  return r.wide ? undefined : [r.spaceLabel, ...(r.places ?? []).map((p) => p.spaceLabel)];
}

/** D338: the HTTP status in a failed nmem answer (`http_status`, or "HTTP 404" / "status 404" in its text). */
export function httpStatusIn(out: string, err: string): number | undefined {
  for (const j of jsonIn(out, err)) {
    const s = j?.http_status ?? j?.upstream?.http_status ?? j?.error?.http_status ?? j?.status_code;
    if (typeof s === "number" && s >= 100 && s < 600) return s;
  }
  const m = /\b(?:HTTP|status)[\s:/]*(\d{3})\b/i.exec(`${out}\n${err}`);
  return m ? Number(m[1]) : undefined;
}

/** D444: read again when the pane is looked at and older than this. D560: Mem's connection list (one quick read, not the 30 s contact list), so a session the person just opened shows within minutes. */
export const MAILBOXES_TTL_MS = 5 * 60_000;

/** D338: a Space Mem answered 404 for is tried again once a day, or when nmem's version changes. */
export const UNREAD_RETRY_MS = 24 * 3_600_000;

/** D334: a Space's name as a context name part: lowercase letters, digits and hyphens, at most 16 (else from its id). */
export function spaceSlug(label: string, id: string): string {
  const of = (t: string) => t.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 16).replace(/-+$/, "");
  return of(label) || of(id) || "space";
}

/** D334: the home's local context for one more Space: its connection's label, then `-in-<space slug>`. */
export function placeContext(base: string, label: string, id: string, taken: ReadonlySet<string>): string {
  const head = `${base}-in-${spaceSlug(label, id)}`;
  if (!taken.has(head)) return head;
  for (let n = 2; ; n++) if (!taken.has(`${head}-${n}`)) return `${head}-${n}`;
}

/** D334: every place passive `bridge setup` lists (the person's Spaces), by exact id. */
export function candidatesIn(setup: any): { id: string; label: string; kind?: string }[] | undefined {
  if (!Array.isArray(setup?.candidates)) return undefined;
  return setup.candidates
    .filter((c: any) => c && typeof c.id === "string" && c.id)
    .map((c: any) => ({ id: c.id, label: typeof c.label === "string" && c.label.trim() ? c.label.trim() : c.id, ...(typeof c.kind === "string" ? { kind: c.kind } : {}) }));
}

/** D334: the Spaces whose cards (`bridge contacts --all-spaces`) name this identity. */
export function identitySpaces(j: any, agent: string): Set<string> {
  const list = Array.isArray(j?.contacts) ? j.contacts : Array.isArray(j?.cards) ? j.cards : [];
  const out = new Set<string>();
  for (const c of list) {
    const who = c?.agent_id ?? c?.agent?.agent_id ?? c?.agent?.id ?? (typeof c?.agent === "string" ? c.agent : undefined);
    const space = c?.resolved_space_id ?? c?.space_id ?? c?.space?.id;
    if (who === agent && typeof space === "string" && space) out.add(space);
  }
  return out;
}

/**
 * D334: whether this nmem reads every Space with one inbox (Mem #10402) by `bridge inbox --help`. D400:
 * nmem 0.10.121 shipped it as the plain `inbox` ("List incoming identity mail across currently
 * authorized Spaces", with `--watch`, without `--all-spaces`, research/161); an earlier preview's
 * `--all-spaces` still counts.
 */
export function wideInboxIn(help: string): boolean {
  return /--all-spaces\b/.test(help) || /identity mail across/i.test(help) || /--watch\b/.test(help);
}

/**
 * D400: whether Mem would also tell the person about mail to this identity (`bridge notices status`,
 * nmem 0.10.121, local only): a subscription or target naming the identity or its context with an OS
 * (person-facing) channel on. The shape is not public: read tolerantly, and only a clear yes counts.
 */
export function noticesForIn(j: any, ids: readonly string[]): boolean {
  if (!j || typeof j !== "object") return false;
  const want = new Set(ids.filter(Boolean));
  const lists: any[] = [];
  for (const k of ["subscriptions", "targets", "stream_targets", "entries", "bindings", "observing"]) if (Array.isArray(j[k])) lists.push(...j[k]);
  const names = (o: any): boolean => {
    for (const k of ["agent_id", "agent", "identity", "identity_key", "context", "agent_context", "target", "address"]) {
      const v = o?.[k];
      if (typeof v === "string" && want.has(v)) return true;
      if (v && typeof v === "object" && names(v)) return true;
    }
    return false;
  };
  const osOn = (o: any): boolean => {
    const ch = o?.channels ?? o?.channel ?? o?.routes;
    if (o?.os === true || o?.os_notifications === true || o?.notify_os === true) return true;
    if (typeof ch === "string") return /\bos\b/i.test(ch);
    if (Array.isArray(ch)) return ch.some((c) => (typeof c === "string" ? /^os$/i.test(c) : c && /^os$/i.test(c.channel ?? c.kind ?? "") && c.enabled !== false));
    if (ch && typeof ch === "object") return ch.os === true || ch.os?.enabled === true;
    return false;
  };
  return lists.some((o) => o && typeof o === "object" && names(o) && osOn(o) && o.enabled !== false && o.state !== "disabled");
}

/** Mem's registered refusal codes (nmem-wire cloud_bridge_setup) and what Ducter calls each. */
export const REFUSALS: Record<string, BridgeRefusal> = {
  cloud_bridge_setup_role_authority_missing: "authority_missing",
  cloud_bridge_setup_role_custody_birth_missing: "custody_birth_missing",
  cloud_bridge_setup_role_lifetime_inactive: "lifetime_inactive",
  cloud_bridge_setup_role_attachment_mismatch: "attachment_mismatch",
  cloud_bridge_setup_role_control_denied: "control_denied",
  cloud_bridge_setup_connection_revoked: "revoked",
  cloud_bridge_setup_binding_conflict: "conflict",
  // D225, the rest of nmem 0.10.118's registered codes (research/66 §2).
  cloud_bridge_setup_authority_denied: "control_denied",
  cloud_bridge_setup_authority_retired: "lifetime_inactive",
  cloud_bridge_setup_unavailable: "unavailable",
  cloud_bridge_setup_busy: "unavailable",
  cloud_bridge_setup_capacity: "unavailable",
  cloud_bridge_setup_outcome_unknown: "unknown",
  // D669 (#4): Mem just opened a workspace to Bridge but hasn't let this computer exchange
  // messages yet. One line, no Try again: the way through is in Mem, not another connect.
  cloud_bridge_setup_policy_invalid: "policy_invalid",
};

/**
 * D669 (#4): the refusal a Mem code is, exact or by the family it belongs to (a newer Mem may
 * add a suffix to a registered family, e.g. `cloud_bridge_setup_policy_invalid_scope`).
 */
export function refusalOf(code: string | undefined): BridgeRefusal | undefined {
  if (!code) return undefined;
  if (REFUSALS[code]) return REFUSALS[code];
  if (code.startsWith("cloud_bridge_setup_policy_invalid")) return "policy_invalid";
  return undefined;
}

/** D669 (#4): Mem's words for a failed step, only when they are not one of its raw codes. */
export function wordsIn(out: string, err: string): string | undefined {
  const d = detailIn(out, err);
  return d && !/cloud_bridge_setup_|policy_invalid/.test(d) ? d : undefined;
}

export type NmemCall = (args: string[]) => Promise<{ code: number; out: string; err: string } | undefined>;

/** `nmem --json <args>` with a timeout; undefined when nmem can't be started. */
export function nmemCall(opts: { bin?: string; env?: Record<string, string | undefined>; timeoutMs?: number } = {}): NmemCall {
  const env = opts.env ?? process.env;
  return async (args) => {
    let proc: ReturnType<typeof Bun.spawn>;
    try {
      // An argument vector, never a shell string.
      proc = Bun.spawn([opts.bin ?? env.NMEM_CLI_PATH ?? "nmem", "--json", ...args], { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: nmemEnv(env) }); // D102
    } catch {
      return undefined;
    }
    const timer = setTimeout(() => proc.kill(), opts.timeoutMs ?? 30_000);
    try {
      const [out, err, code] = await Promise.all([new Response(proc.stdout as ReadableStream).text(), new Response(proc.stderr as ReadableStream).text(), proc.exited]);
      return { code, out, err };
    } finally {
      clearTimeout(timer);
    }
  };
}

/** "nmem 0.10.118-rc2" → [0, 10, 118]; undefined when no version is in it. */
export function parseNmemVersion(text: string): [number, number, number] | undefined {
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : undefined;
}

/** Whether this version has `bridge connections` (a pre-release of 0.10.118 counts). */
export function versionConnects(v: readonly number[] | undefined): boolean {
  if (!v) return false;
  for (let i = 0; i < 3; i++) if (v[i] !== BRIDGE_CONNECT_SINCE[i]) return v[i]! > BRIDGE_CONNECT_SINCE[i]!;
  return true;
}

/** D730 (issue 284): whether this version has the Local Bridge CLI routing (0.10.126+, mem#11743). */
export function versionLocal(v: readonly number[] | undefined): boolean {
  if (!v) return false;
  for (let i = 0; i < 3; i++) if (v[i] !== BRIDGE_LOCAL_SINCE[i]) return v[i]! > BRIDGE_LOCAL_SINCE[i]!;
  return true;
}

/** JSON objects in nmem's output (stdout, then stderr; whole text, then line by line). */
/**
 * D432: the one command that puts pipx in on this home, for its own system: shown to copy, never run.
 * D445: on Linux, the package manager the home has says which (Fedora's dnf, Arch's pacman, openSUSE's
 * zypper); none found, apt's line (the commonest).
 */
export const pipxCmd = (platform: string = process.platform, has: (tool: string) => boolean = () => false) => {
  if (platform === "darwin") return "brew install pipx";
  if (has("apt-get")) return "sudo apt install pipx";
  if (has("dnf")) return "sudo dnf install pipx";
  if (has("pacman")) return "sudo pacman -S python-pipx";
  if (has("zypper")) return "sudo zypper install python3-pipx";
  return "sudo apt install pipx";
};

function jsonIn(...texts: string[]): any[] {
  const out: any[] = [];
  for (const t of texts) {
    for (const chunk of [t, ...t.split("\n")]) {
      const s = chunk.trim();
      if (!s.startsWith("{")) continue;
      try {
        out.push(JSON.parse(s));
      } catch {
        /* not JSON */
      }
    }
  }
  return out;
}

/** The registered error code in a failed nmem answer, wherever the CLI put it. */
export function errorCodeIn(out: string, err: string): string | undefined {
  for (const j of jsonIn(out, err)) {
    const c = j?.error_code ?? j?.upstream?.error_code ?? j?.error?.error_code;
    if (typeof c === "string" && c) return c;
  }
  return undefined;
}

const clip = (s: string, n = 160) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length <= n ? one : one.slice(0, n - 1) + "…";
};
export const detailIn = (out: string, err: string): string => {
  for (const j of jsonIn(out, err)) if (typeof j?.detail === "string" && j.detail.trim()) return clip(j.detail);
  // research/124: `nmem --json` says `{"error": "not_found", …}` or `{"message": …}`; the row shows those words, never the braces.
  for (const j of jsonIn(out, err))
    for (const w of [j?.message, j?.error?.message, j?.error]) if (typeof w === "string" && w.trim()) return clip(w.replace(/_/g, " "));
  return clip(err || out || "no answer");
};

/**
 * The one personal place among passive setup's candidates ("Only me"), or undefined. One is it;
 * several: only the one Mem marks `write_default` (else the one it marks `recommended`), and only
 * when exactly one carries that mark: never a guess (#277). D269: Mem on this computer (the app, a
 * Vault) may hold one place of another kind: that one. The live link resolves with mem-place's one
 * resolver (write target first, D755); this stays for callers that only have the setup answer.
 */
export function personalSpace(setup: any, local = false): { id: string; label: string } | undefined {
  const list = (Array.isArray(setup?.candidates) ? setup.candidates : []).filter((c: any) => c && typeof c.id === "string" && c.id);
  if (local && list.length === 1) {
    const c = list[0];
    return { id: c.id, label: typeof c.label === "string" && c.label.trim() ? c.label.trim() : "Only me" };
  }
  const personal = personalSpaces(setup);
  let pick = personal;
  if (personal.length > 1) {
    const defaults = personal.filter((c) => c.writeDefault);
    pick = defaults.length ? defaults : personal.filter((c) => c.recommended);
  }
  if (pick.length !== 1) return undefined;
  return { id: pick[0].id, label: pick[0].label };
}

/**
 * D295: `nmem status`.backend in the person's words, as older callers and tests still read it
 * (mem-glance.test.ts): the cloud, this computer, or their own server. #277: real detection reads
 * the whole status (`whereFrom`): a self-hosted remote answers backend "local" and is still remote.
 */
/** Where Mem lives from its backend alone, or (#277, PR #281) with what `nmem status` also says: then
 * mode + api_url decide as in whereFrom, so a self-hosted remote is never "local". */
export const whereOf = (backend: string, info?: { mode?: string; apiUrl?: string }): "cloud" | "local" | "server" =>
  info && (info.mode || info.apiUrl)
    ? whereFrom({ backend, mode: info.mode, api_url: info.apiUrl })
    : backend === "cloud" ? "cloud" : backend === "local" ? "local" : "server";

/** The host of an api_url, lowercased and without IPv6 brackets; undefined when it isn't a URL. */
function hostIn(apiUrl: unknown): string | undefined {
  if (typeof apiUrl !== "string" || !apiUrl.trim()) return undefined;
  try {
    const h = new URL(apiUrl.trim()).hostname.toLowerCase();
    return h.startsWith("[") && h.endsWith("]") ? h.slice(1, -1) : h;
  } catch {
    return undefined;
  }
}
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const cloudHost = (host: string) => host === "nowledge.co" || host.endsWith(".nowledge.co");

/**
 * #277: a server of the person's own, named by the api_url `nmem status` reports (`host`, with its
 * port) and the page to open there (Mem's web app, `<origin>/app`, research/231). Undefined for
 * anything but an http(s) URL: then there is no page to open.
 */
export function serverFrom(apiUrl: unknown): { host: string; page: string } | undefined {
  if (typeof apiUrl !== "string" || !apiUrl.trim()) return undefined;
  try {
    const u = new URL(apiUrl.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    return { host: u.host, page: `${u.origin}/app` };
  } catch {
    return undefined;
  }
}
const modeOf = (sj: any): string | undefined => (typeof sj?.mode === "string" && sj.mode.trim() ? sj.mode : undefined);
const apiUrlOf = (sj: any): string | undefined => (typeof sj?.api_url === "string" && sj.api_url.trim() ? sj.api_url : undefined);

/**
 * #277: where Mem lives, from `nmem status` (`mode` + `api_url` + `backend`), in the person's words:
 * - mode "local": the Nowledge Mem app or a Vault on this computer;
 * - mode "remote" (or no mode but backend "cloud"): a loopback api_url is a local server the app
 *   exposes (local), a Nowledge Cloud host is the cloud, anything else (a self-hosted remote, and a
 *   missing api_url when the backend is "local") is a server the person runs;
 * - no mode: backend "local" is an older nmem's local Mem; any other backend is their server.
 * A remote Mem is never classified local-only.
 */
export function whereFrom(status: { mode?: unknown; api_url?: unknown; backend?: unknown } | undefined | null): "cloud" | "local" | "server" {
  const mode = typeof status?.mode === "string" ? status.mode.trim().toLowerCase() : "";
  const backend = typeof status?.backend === "string" ? status.backend.trim().toLowerCase() : "";
  if (mode === "local") return "local";
  if (mode === "remote" || (!mode && backend === "cloud")) {
    const host = hostIn(status?.api_url);
    if (host && LOOPBACK_HOSTS.has(host)) return "local";
    // The URL decides once it is there: Nowledge Cloud's host is the cloud, anything else is a
    // server the person runs (never this computer). Without a URL, the backend's own word
    // "cloud" still names the cloud; anything else (a self-hosted remote, backend "local") is server.
    if (host) return cloudHost(host) ? "cloud" : "server";
    return backend === "cloud" ? "cloud" : "server";
  }
  return backend === "local" ? "local" : "server";
}

/**
 * D816 (research/258 item 4): Mem Cloud's Connectors page, where "Any AI agent" generates the
 * sign-in link. Mem's own web app accepts this path as an entry to its Connectors (integrations) page
 * (research/private/262: the path Mem itself links to for that page; an unknown path still lands on the app).
 */
export const MEM_CONNECTORS = `${MEM_CLOUD}/app/settings/integrations`;

/**
 * D816: where the person gets a sign-in link, for where their Mem is (`nmem status`, #277):
 * the Nowledge Mem app on the home when Mem lives there and the app is installed (the home opens it);
 * a Mem server of their own (or one on the home without the app) at its own page; otherwise Mem
 * Cloud's Connectors page. Never guessed from anything else.
 */
export function memLinkPage(p: { where?: "cloud" | "local" | "server"; apiUrl?: string } | undefined, appHere: boolean): MemLinkPage {
  if (p?.where === "local" && appHere) return { at: "app" };
  if (p?.where === "server" || p?.where === "local") {
    const own = serverFrom(p.apiUrl);
    if (own) return { at: "server", url: own.page };
  }
  return { at: "cloud", url: MEM_CONNECTORS };
}

/** D324: a computer's name as a connection label part: lowercase letters, digits and hyphens, at most 24. */
export function homeSlug(home: string): string {
  const s = home.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24).replace(/-+$/, "");
  return s || "home";
}

/** D324: six hex characters of the home's key fingerprint (D293). */
export function keyTag(fp: string | undefined): string | undefined {
  if (!fp) return undefined;
  const raw = Buffer.from(fp, "base64url");
  return (raw.length >= 3 ? raw.subarray(0, 3) : createHash("sha256").update(fp).digest().subarray(0, 3)).toString("hex");
}

/**
 * D324: the home's own name for its connection (Mem's `--context`, which Mem shows as the
 * connection's label): `<identity>-on-<home>-<key tag>`, then `-2`... after a revoked one (Mem never
 * reopens a revoked connection under its old name).
 */
export function homeLabel(agent: string, home: string, fp?: string, gen = 1): string {
  const tag = keyTag(fp);
  return [agent.slice(0, 80), "on", homeSlug(home), ...(tag ? [tag] : []), ...(gen > 1 ? [String(gen)] : [])].join("-");
}

/** D324: which home a connection's label names (its slug and key tag); undefined: a label from before D324 (or not Ducter's). */
export function labelHome(label: string, agent: string): { home: string; tag?: string; gen: number } | undefined {
  const head = `${agent}-on-`;
  if (!label.startsWith(head)) return undefined;
  const parts = label.slice(head.length).split("-").filter(Boolean);
  let gen = 1;
  if (parts.length > 1 && /^[2-9]$/.test(parts.at(-1)!)) gen = Number(parts.pop());
  const tag = parts.length > 1 && /^[0-9a-f]{6}$/.test(parts.at(-1)!) ? parts.pop() : undefined;
  return parts.length ? { home: parts.join("-"), ...(tag ? { tag } : {}), gen } : undefined;
}

/**
 * D757 (research/258 item 3): a per-place reader's label is its home connection's label with
 * `-in-<space slug>` on the end (D334's local context). It reads one place for this home; it is not
 * another home answering the mailbox, and never becomes 只留这台.
 */
export function isPlaceReader(label: string, agent: string): boolean {
  const head = `${agent}-on-`;
  if (!label.startsWith(head)) return false;
  for (let i = label.indexOf("-in-", head.length); i >= 0; i = label.indexOf("-in-", i + 1)) {
    const slug = label.slice(i + 4).replace(/^-+|-+$/g, "");
    if (slug && labelHome(label.slice(0, i), agent)) return true;
  }
  return false;
}

/**
 * D757 (research/258 item 3): when the last message arrived, from the Log's incoming
 * `bridge_msg` events (oldest first). A message Ducter handed over locally (D598's `local`) never
 * came through Mem. Undefined until one has arrived.
 */
export function lastArrivalIn(events: readonly { ts: string; body: unknown }[]): number | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const b = events[i]?.body as { direction?: string; local?: boolean } | undefined;
    if (!b || b.direction !== "in" || b.local) continue;
    const at = Date.parse(events[i]!.ts);
    if (Number.isFinite(at)) return at;
  }
  return undefined;
}

/** One connection in Mem's list for the identity, as Ducter reads it (D324). */
export interface MemConnection {
  connectionId: string;
  label: string;
  active: boolean;
  /** D433: when Mem last saw that connection's computer (ms), from `--include-activity`; advisory. */
  seenAt?: number;
  /** D784: Mem's own home and device label for the connection (`--include-activity`), when it says. */
  homeId?: string;
  deviceLabel?: string;
}

/**
 * D433: Mem's advisory last-seen time on one connection of `connections list --include-activity`.
 * D461, VERIFIED live on nmem 0.10.121 (research/200): the answer is `schema_version: 2` with
 * `activity_available` once for the whole list (not per connection) and, per connection,
 * `created_at_ms`, `last_seen_at_ms` (null until Mem has seen it), `home_id` and `device_label`
 * (null). `last_seen_at_ms` is read only when the list says activity is there; undefined otherwise:
 * never a guess. (`list`: the whole answer; a per-connection flag is still honoured.)
 */
export function seenAtOf(c: any, list?: any): number | undefined {
  const a = c?.activity && typeof c.activity === "object" ? c.activity : c;
  if (list?.activity_available === false || a?.activity_available === false || c?.activity_available === false) return undefined;
  const v = a?.last_seen_at_ms ?? c?.last_seen_at_ms;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined;
}

/** D329: the Nowledge Mem app's bundle, as macOS keeps it in Applications. */
export const MEM_APP = "Nowledge Mem.app";

/**
 * D329: a failed `nmem status` that says Mem on this very computer didn't answer (the Mem app, or a
 * Vault, closed): a refused or failed connection to a loopback address. Anything else (no sign-in, a
 * remote server down) is not "closed".
 */
export function memClosedIn(text: string): boolean {
  return /(connection refused|tcp connect error|error sending request|couldn'?t connect|failed to connect)/i.test(text) && /(127\.0\.0\.1|localhost|\[::1\])/i.test(text);
}

export interface BridgeLink extends BridgeLinkApi {
  /** The row for Settings › 伙伴; undefined when memory is off (nothing shows). */
  view(): Promise<BridgeView | undefined>;
  connect(how?: { here?: boolean }): Promise<void>;
  /** D324: this home alone answers the partner's mailbox: connect here if needed, then end the other homes' connections. */
  onlyHere(): Promise<void>;
  /** D324: reads Mem's list again (read-only) and drops this home's connection if another home ended it. */
  recheck(): Promise<void>;
  /**
   * D664: look at the home's Nowledge Mem again now (read-only: --version, status, passive setup,
   * the connection list), past the probe's cache, at most once in LOOK_AGAIN_MS; a change is told.
   */
  lookAgain(): Promise<void>;
  disconnect(): Promise<void>;
  /** D225: puts in (or updates) the home's `nmem` with Mem's official route, on the user's tap. */
  installMem(): Promise<void>;
  /** D225: signs the home's `nmem` in with a one-time connect link (never logged or kept). */
  signInMem(link: string): Promise<void>;
  /** D329: mem_closed: opens the Nowledge Mem app on the home (a Mac with the app), then looks again. */
  openMem(): Promise<void>;
  /** D329: Mem answered here at the last look, signed in (the first words' line); false before any look. */
  memSignedIn(): boolean;
  /**
   * D329: Update all's Mem step. behind: the home's nmem has a newer version Mem names and Ducter can
   * update this copy (from: now, to: Mem's newer, "" when unnamed); cached: the same from the last
   * look, without asking; update: the update (installMem's), then how it went.
   */
  memUpdate: {
    behind(): Promise<{ from: string; to: string } | undefined>;
    cached(): { from: string; to: string } | undefined;
    run(): Promise<{ ok: true } | { ok: false; detail?: string }>;
  };
  /** Mem became usable here after an install or a sign-in: core binds the persona's identity. */
  onMemReady(fn: () => void): () => void;
  /**
   * D494: a helper's own address: its Mem identity enrolled (or brought up to date, when Ducter
   * enrolled it) with its name and card, then the home's one connection for it in the person's own
   * place, confirmed by a passive setup. Only Mem's identity inbox (nmem 0.10.121+) reads it in every
   * Space; on an older nmem it waits, said so.
   */
  connectAs(agentId: string, name: string, card: string): Promise<{ ok: true; context: string; connectionId: string; spaceId: string } | { ok: false; why: "waiting" | "refused"; detail: string }>;
  /** D494: ends one of the home's own connections (a stopped helper's). True when Mem says it is ended. */
  revokeConnection(connectionId: string): Promise<boolean>;
  /** D887: a new card for an identity Ducter enrolled (a stopped helper's says it takes
   *  nothing now), so other agents see it in `bridge contacts`; never someone else's. True when Mem took it. */
  describe(agentId: string, card: string): Promise<boolean>;
  /**
   * D705 (issue 284): the person picked which of the several "Only me" places the home uses for
   * the connect (shown only on pick_space). A local write for this home, never a Mem write: the
   * connect itself still runs only on the person's tap.
   */
  pickSpace(spaceId: string): Promise<void>;
}

/** Runs one install or update command (an argument vector); undefined when it can't start. */
export type MemExec = (argv: string[], timeoutMs: number) => Promise<{ code: number; out: string; err: string } | undefined>;

export function memExec(env: Record<string, string | undefined> = process.env): MemExec {
  return async (argv, timeoutMs) => {
    let proc: ReturnType<typeof Bun.spawn>;
    try {
      // D102: the basics and the installers' own settings, never Ducter's keys.
      proc = Bun.spawn(argv, { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: { ...toolEnv({ own: /^(?:PIP_|PIPX_|UV_|HOMEBREW_|PYTHON)/, inherited: env }), PIP_NO_INPUT: "1", PIPX_NO_COLOR: "1", NO_COLOR: "1" } });
    } catch {
      return undefined;
    }
    const timer = setTimeout(() => proc.kill(), timeoutMs);
    try {
      const [out, err, code] = await Promise.all([new Response(proc.stdout as ReadableStream).text(), new Response(proc.stderr as ReadableStream).text(), proc.exited]);
      return { code, out, err };
    } finally {
      clearTimeout(timer);
    }
  };
}

/** The last meaningful line of an installer's output, clipped, with any URL's query dropped. */
export function lastLine(text: string): string {
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l && !/^(hint|note|warning):/i.test(l));
  return clip((lines.at(-1) ?? "").replace(/(https?:\/\/[^\s?]+)\?\S*/g, "$1"));
}

export function createBridgeLink(opts: {
  dataDir: string;
  /** The persona's Mem identity (D141); undefined until bound. */
  identity: () => string | undefined;
  /** The id connect uses before it is bound (the persona's own, D141: `ducter`). */
  fallbackIdentity?: () => string;
  /** Memory on (Settings › 记得什么 and the run); off: nothing shows. */
  memoryOn?: () => boolean;
  /** The computer the row is about: the home. */
  home: () => string;
  /** D324: the home's key fingerprint (D293), carried in its connection's label. */
  homeFp?: () => string | undefined;
  run?: NmemCall;
  exec?: MemExec;
  sys?: MemSys;
  env?: Record<string, string | undefined>;
  now?: () => number;
  /** D340: false: this home connects only when asked, and its ready view says so (asks). */
  byItself?: () => boolean;
  /** D369: Mem's code when the partner's mailbox needs sorting out on Mem's side (the partner says so). */
  trouble?: () => { code: string } | undefined;
  /** D757 (research/258 item 3): when the last message arrived (ms), read from the Log's
   *  `bridge_msg` events (lastArrivalIn); undefined before the first one. The view carries it. */
  lastArrival?: () => number | undefined;
  /** D329: where the Nowledge Mem app is on this computer (a Mac); undefined: none to open. Tests inject it. */
  memApp?: () => string | undefined;
  /** D329: how long openMem waits for the app to answer, looking every `openEveryMs`. */
  openWaitMs?: number;
  openEveryMs?: number;
}): BridgeLink {
  const env = opts.env ?? process.env;
  const run = opts.run ?? nmemCall({ env });
  const exec = opts.exec ?? memExec(env);
  const sys = opts.sys ?? realSys();
  const now = opts.now ?? Date.now;
  const path = join(opts.dataDir, BRIDGE_CONNECTION_FILE);
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((fn) => fn());
  // D444: Mem's grouped contact list (the person's own agents and whether their mailboxes take
  // messages), read by the partner's Bridge client when the pane was looked at and it is stale.
  let boxes: { list: { harness: string; open: boolean }[]; at: number } | undefined;
  let boxesWanted = false;
  const readyFns = new Set<() => void>();

  // A service's PATH often lacks the user's own bin folder: a `nmem` there is found once, at start.
  if (!env.NMEM_CLI_PATH && !sys.which("nmem", env.PATH ?? "")) {
    const found = findNmem(env, sys);
    if (found) {
      joinPath(env, dirname(found));
      env.NMEM_CLI_PATH = found;
    }
  }

  const read = (): BridgeConnectionRecord | undefined => {
    try {
      if (!existsSync(path)) return undefined;
      const r = JSON.parse(readFileSync(path, "utf8")) as BridgeConnectionRecord;
      return r && typeof r.context === "string" && typeof r.connectionId === "string" && typeof r.agentId === "string" ? r : undefined;
    } catch {
      return undefined;
    }
  };
  const write = (r: BridgeConnectionRecord) => {
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(r, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, path);
  };
  const drop = () => rmSync(path, { force: true });

  // D705 (issue 284): the person's pick among several "Only me" places, per home, and when.
  const pickPath = join(opts.dataDir, BRIDGE_SPACE_PICK_FILE);
  type SpacePick = { spaceId: string; at: string };
  const readPick = (): SpacePick | undefined => {
    try {
      if (!existsSync(pickPath)) return undefined;
      const p = JSON.parse(readFileSync(pickPath, "utf8")) as SpacePick;
      return p && typeof p.spaceId === "string" && p.spaceId ? p : undefined;
    } catch {
      return undefined;
    }
  };
  const writePick = (p: SpacePick) => {
    const tmp = `${pickPath}.tmp`;
    writeFileSync(tmp, JSON.stringify(p, null, 2) + "\n", { mode: 0o600 });
    renameSync(tmp, pickPath);
  };

  /** DUCTER_BRIDGE_CONTEXT names it; else the identity, as Mem's own default. */
  // D324: else the home's own label for the identity (a later generation past a revoked one).
  const contextFor = (agent: string, conns?: MemConnection[], taken?: Set<string>) => {
    const forced = env.DUCTER_BRIDGE_CONTEXT?.trim();
    if (forced) return forced;
    const fp = opts.homeFp?.();
    for (let gen = 1; gen < 9; gen++) {
      const l = homeLabel(agent, opts.home(), fp, gen);
      if (!conns?.some((c) => c.label === l && !c.active) && !taken?.has(l)) return l;
    }
    return homeLabel(agent, opts.home(), fp, 9);
  };
  /**
   * Context names on this computer this connection can't have. nmem keeps them across Mems: a Local
   * connect saves its name as a "manual" selection, and a Cloud connect then refuses that name for
   * good, whichever server it was for (as any connect does a name kept for another server, identity
   * or place). They are left as they are; this home takes its next name. An nmem that can't list
   * them: none, as before. A Local server that keeps each device's connections saves their names
   * under its own address, so this home's own look like another server's: there, none either, or
   * every retry would leave one more connection behind.
   */
  const namesTaken = async (agent: string, spaceId: string, local: boolean): Promise<Set<string>> => {
    if (local && listManaged) return new Set();
    const l = await run(["agents", "context", "list"]);
    const all = l && l.code === 0 ? jsonIn(l.out)[0]?.contexts : undefined;
    const mine = (c: any) => c?.agent_id === agent && c?.space_id === spaceId && c?.matches_destination !== false && (local || c?.source !== "manual");
    return new Set((Array.isArray(all) ? all : []).filter((c: any) => typeof c?.name === "string" && !mine(c)).map((c: any) => c.name as string));
  };
  const stuck = new Set<string>(); // D324: other homes' connections Mem wouldn't revoke from here
  /** D324: a connection this home made (its record's, or its own label with its own key tag). */
  const ownConn = (c: MemConnection, r: BridgeConnectionRecord | undefined, agent: string) => {
    if (r && c.connectionId === r.connectionId) return true;
    const h = labelHome(c.label, agent);
    const tag = keyTag(opts.homeFp?.());
    return !!h && !!tag && h.tag === tag && h.home === homeSlug(opts.home());
  };
  /** D324: other homes' active connections for the identity (one a revoke from here didn't end is stuck). */
  // D494: only a home's own connection is a receiver: Ducter's label for it (`<identity>-on-<home>-…`,
  // or the bare identity a home used before D324). A task's agent that set up a Bridge session as the
  // partner's identity (hel, 2026-11-23: Codex's plugin, `client_label: "codex"`, made 4 s after the
  // task started) is not another computer receiving, and is never offered for 只留这台.
  // D757 (research/258 item 3): a per-place reader (D334's `<label>-in-<space>` context) reads
  // one place for this home; it is not another home, and is never offered for 只留这台 either.
  const homeConn = (c: MemConnection, agent: string) => c.label === agent || (!!labelHome(c.label, agent) && !isPlaceReader(c.label, agent));
  const othersIn = (conns: MemConnection[] | undefined, r: BridgeConnectionRecord | undefined, agent: string) => {
    // D784: on a Local host whose list is its own inventory (server-managed, VERIFIED on
    // 0.10.127), another home is a connection with another `home_id` than this home's own; Mem's
    // labels there are device labels, never Ducter's `<identity>-on-<home>`.
    if (localBridgeNow() && listManaged) {
      const own = (conns ?? []).find((c) => r && c.connectionId === r.connectionId);
      return (conns ?? [])
        .filter((c) => c.active && (!r || c.connectionId !== r.connectionId) && (!own?.homeId || !c.homeId || c.homeId !== own.homeId) && !(!r && c.deviceLabel && c.deviceLabel === opts.home().trim().slice(0, 64)))
        .map((c) => ({ label: c.label, connectionId: c.connectionId, ...(c.deviceLabel ? { home: c.deviceLabel } : {}), ...(stuck.has(c.connectionId) ? { stuck: true as const } : {}), ...(c.seenAt ? { seenAt: c.seenAt } : {}) }));
    }
    return localBridgeNow()
      ? []
      : (conns ?? [])
          .filter((c) => c.active && !ownConn(c, r, agent) && homeConn(c, agent) && !r?.places?.some((p) => p.context === c.label))
          .map((c) => {
            const h = labelHome(c.label, agent);
            return { label: c.label, connectionId: c.connectionId, ...(h ? { home: h.home } : {}), ...(stuck.has(c.connectionId) ? { stuck: true as const } : {}), ...(c.seenAt ? { seenAt: c.seenAt } : {}) };
          });
  };
  const pinned = () => env.DUCTER_BRIDGE === "1" && !!env.DUCTER_BRIDGE_CONTEXT?.trim();
  /**
   * D730 (issue 284): this home's Bridge is Mem's Local backend. Its `connections list` is
   * this device's Context inventory (including the per-Space readers Ducter made), not other
   * homes answering the mailbox, so it must never raise 只留这台 or revoke a reader.
   */
  const localBridgeNow = () => (probe?.bridgeBackend ?? read()?.backend) === "local";
  const agentNow = () => opts.identity() ?? opts.fallbackIdentity?.() ?? "ducter";

  type Probe = { at: number; version?: string; supported: boolean; signedIn: boolean; closed?: boolean; backend?: string; mode?: string; apiUrl?: string; where?: "cloud" | "local" | "server"; space?: { id: string; label: string }; /** D755 (D705 (4)): why the place was resolved, in Mem's own order or the person's pick. */ placeWhy?: PlaceWhy; /** D705 (issue 284): several "Only me" places: on pick_space the list the person chooses between; on a resolved place, the same places so the setup's done step can offer 换个地方. */ choices?: BridgeCandidate[]; /** #277: passive `bridge setup` failed: Mem's HTTP status and its clipped words (the row's reason for a remote_no_bridge). */ setupFailed?: { status?: number; detail: string }; server?: { host: string; page: string }; updateAvailable?: boolean; latest?: string; conns?: MemConnection[]; /** D730 (issue 284): a self-hosted Local server whose nmem predates the Local Bridge CLI (0.10.126): the row is local_needs_update, and even the passive Cloud probe is skipped (it would 403 for nothing). */ localOld?: boolean; /** D730 (issue 284): a self-hosted Local server on a routing CLI that still lacks the Local capability: local_unsupported, with Mem's clipped words. */ localUnsupported?: { detail: string }; /** D730 (issue 284): the Bridge backend Mem itself reports in its Bridge answer (setup's `backend`, D730), the status's word only when the setup said none: "local" on a self-hosted server; never guessed from the URL. */ bridgeBackend?: "cloud" | "local" };
  let probe: Probe | undefined;
  let probeAt = 0; // when "no nmem here" was last seen (probe stays undefined)
  let probing: Promise<Probe | undefined> | undefined;
  const supportedBy = new Map<string, boolean>(); // per version string: `bridge connections` exists
  async function look(force = false): Promise<Probe | undefined> {
    if (!force && (probe ? now() - probe.at : now() - probeAt) < PROBE_TTL_MS && (probe || probeAt)) return probe;
    if (probing) return probing;
    probing = (async () => {
      const v = await run(["--version"]);
      if (!v || v.code !== 0) {
        probeAt = now();
        return (probe = undefined); // no nmem here
      }
      const version = (v.out || v.err).trim();
      let supported = supportedBy.get(version);
      if (supported === undefined) {
        supported = versionConnects(parseNmemVersion(version)) || (await run(["bridge", "connections", "--help"]))?.code === 0;
        supportedBy.set(version, supported);
      }
      const shortVersion = parseNmemVersion(version)?.join(".") ?? version;
      if (!supported) return (probe = { at: now(), version: shortVersion, supported, signedIn: false });
      // Signed in to a Nowledge Mem workspace here? (read-only)
      const st = await run(["status"]);
      const sj = st && st.code === 0 ? jsonIn(st.out)[0] : undefined;
      const signedIn = !!sj && (sj.status === "healthy" || sj.status === "ok");
      // D329: the Mem it talks to is this computer's own (the app) and nothing answers there: the app is closed.
      const closed = !sj && !!st && st.code !== 0 && memClosedIn(`${st.err}\n${st.out}`);
      if (closed) return (probe = { at: now(), version: shortVersion, supported, signedIn: false, closed });
      const backend = typeof sj?.backend === "string" ? sj.backend : undefined;
      // #277: where Mem lives is classed from mode + api_url + backend, never backend alone.
      const where = sj ? whereFrom(sj) : undefined;
      // #277: a server of the person's own is named by its api_url, and opens its own page.
      const server = where === "server" ? serverFrom(sj?.api_url) : undefined;
      // Mem's own word that a newer nmem is out (`status`.update; its command is only a hint).
      const updateAvailable = sj?.update?.update_available === true;
      // D257: the newer version's number, when Mem names it (said beside 有新版本 / New version).
      const latest = updateAvailable && typeof sj?.update?.latest === "string" ? parseNmemVersion(sj.update.latest)?.join(".") : undefined;
      let space: { id: string; label: string } | undefined;
      let placeWhy: PlaceWhy | undefined;
      let choices: BridgeCandidate[] | undefined;
      let setupFailed: { status?: number; detail: string } | undefined;
      let localUnsupported: { detail: string } | undefined;
      let bridgeBackend: "cloud" | "local" | undefined;
      // D730 (issue 284): a self-hosted server answering backend "local" is the Local Bridge
      // topology. Its CLI must carry mem#11743's backend routing (0.10.126+); before that the Cloud
      // route 403s for nothing, so the row names the CLI limitation without probing.
      const localRemote = where === "server" && backend === "local";
      if (signedIn && localRemote && !versionLocal(parseNmemVersion(version))) {
        return (probe = { at: now(), version: shortVersion, supported, signedIn, backend, where, ...(apiUrlOf(sj) ? { apiUrl: apiUrlOf(sj) } : {}), ...(server ? { server } : {}), localOld: true, ...(updateAvailable ? { updateAvailable } : {}), ...(latest ? { latest } : {}) });
      }
      if (signedIn) {
        // D755 (D705 (4)): Mem's own answer read first — the read-only `context` bundle's
        // write target (the same read mem-files uses), never a write and never a guess.
        const wt = await run(["context", "--no-ensure", "--no-working-memory"]);
        const target = wt && wt.code === 0 ? writeTargetFrom(wt.out).target : undefined;
        // Passive: no context, no Space, never --enable. It lists the user's places and picks none.
        // D269: asked of every Mem, the cloud's and this computer's own (the app, a Vault): Mem says
        // whether it connects agents, never Ducter's guess from where it runs.
        const s = await run(["bridge", "setup"]);
        if (s && s.code === 0) {
          const setup = jsonIn(s.out)[0];
          // D730 (issue 284): the setup's own backend word, when this CLI gives one. On a
          // self-hosted Local server the status already says "local": never guessed from the URL.
          if (setup?.backend === "local" || setup?.backend === "cloud") bridgeBackend = setup.backend;
          // D755 (D705 (4)): one resolver for the place: the person's remembered pick, else
          // Mem's write target (personal), else its write_default, else recommended; several
          // places with no answer are the person's pick under Mem's own selection_needed. The
          // list rides along so the setup's done step can offer 换个地方.
          const ans = bridgePlaceFrom(setup, target, readPick()?.spaceId, { local: where === "local" });
          if (ans.place) {
            space = ans.place;
            if (ans.why) placeWhy = ans.why;
          }
          if (ans.choices?.length) choices = ans.choices;
        } else if (s) {
          const status = httpStatusIn(s.out, s.err);
          const detail = detailIn(s.out, s.err);
          setupFailed = { ...(status ? { status } : {}), detail };
          // D730 (issue 284): on the Local backend a routing CLI that still can't reach the
          // Local mailbox is a specific server limitation, not "this Mem only shares memory".
          if (localRemote && (status === 403 || status === 404 || status === 405 || status === 501 || /(unsupported|not (?:supported|available)|capabilit|local bridge)/i.test(detail))) localUnsupported = { detail };
        }
      }
      // D730: the Bridge backend is Mem's own word in its Bridge answer (setup's `backend`); the
      // status's word stands in only when the setup didn't say. Never the URL's shape.
      if (!bridgeBackend && localRemote) bridgeBackend = "local";
      // D324: every connection Mem holds for the identity in that place (read-only): which homes answer it.
      const r = read();
      const where2 = r ? { space: r.spaceId, agent: r.agentId } : space ? { space: space.id, agent: agentNow() } : undefined;
      const conns = signedIn && where2 ? await listConns(where2.space, where2.agent, shortVersion) : undefined;
      return (probe = { at: now(), version: shortVersion, supported, signedIn, ...(backend ? { backend } : {}), ...(modeOf(sj) ? { mode: modeOf(sj) } : {}), ...(apiUrlOf(sj) ? { apiUrl: apiUrlOf(sj) } : {}), ...(where ? { where } : {}), ...(server ? { server } : {}), ...(bridgeBackend ? { bridgeBackend } : {}), ...(space ? { space } : {}), ...(placeWhy ? { placeWhy } : {}), ...(choices ? { choices } : {}), ...(setupFailed ? { setupFailed } : {}), ...(localUnsupported ? { localUnsupported } : {}), ...(updateAvailable ? { updateAvailable } : {}), ...(latest ? { latest } : {}), ...(conns ? { conns } : {}) });
    })().finally(() => (probing = undefined));
    return probing;
  }

  /** Mem's whole list for the identity in one place; undefined when it can't be told (a failure, a partial page). */
  // D433: whether this nmem's list takes --include-activity (its help says so), read once per version.
  const activityBy = new Map<string, boolean>();
  /** D784: the last connection list Mem gave is the host's own inventory (server-managed), not this device's. */
  let listManaged = false;
  /** D784: the last connect was answered `mailbox_transport_disabled`: the server's Local mailbox is off. */
  let mailboxOff: string | undefined;
  async function listConns(spaceId: string, agentId: string, version?: string): Promise<MemConnection[] | undefined> {
    const base = ["bridge", "connections", "list", "--space-id", spaceId, "--agent-id", agentId];
    const ver = version ?? probe?.version ?? "";
    let activity = activityBy.get(ver);
    if (activity === undefined) {
      const h = await run(["bridge", "connections", "list", "--help"]);
      activity = !!h && h.code === 0 && /--include-activity/.test(`${h.out}\n${h.err}`);
      activityBy.set(ver, activity);
    }
    let l = await run(activity ? [...base, "--include-activity"] : base);
    // An activity read Mem refuses never costs the list: once more without it.
    if (activity && (!l || l.code !== 0)) l = await run(base);
    if (!l || l.code !== 0) return undefined;
    const j = jsonIn(l.out)[0];
    if (!Array.isArray(j?.connections) || j.next_connection_id) return undefined; // a partial page proves nothing
    // D784 (VERIFIED live on a 0.10.127 Local server, research/private/259 §5.8): the list says
    // whether it is the host's own inventory (`coverage: "server_managed"`, `revoke_scope:
    // "server_connection"`), with each connection's home and device label; 0.10.126's Local list is
    // this device's Contexts (`this_device_context`).
    listManaged = j.coverage === "server_managed" || j.revoke_scope === "server_connection";
    return j.connections
      .filter((c: any) => typeof c?.connection_id === "string" && (c.agent_id === undefined || c.agent_id === agentId))
      .map((c: any) => {
        const seenAt = seenAtOf(c, j);
        const homeId = typeof c.home_id === "string" && c.home_id ? c.home_id : undefined;
        const deviceLabel = typeof c.device_label === "string" && c.device_label ? c.device_label : undefined;
        return { connectionId: c.connection_id, label: typeof c.client_label === "string" ? c.client_label : "", active: c.state === "active", ...(seenAt ? { seenAt } : {}), ...(homeId ? { homeId } : {}), ...(deviceLabel ? { deviceLabel } : {}) };
      });
  }

  // A connection revoked somewhere else (Mem's own list) is dropped here. D324: the list is read with
  // every probe, so a home whose connection another home ended notices at its next look.
  function verify(r: BridgeConnectionRecord, conns: MemConnection[] | undefined): boolean {
    if (!conns) return true; // can't tell: keep it
    const mine = conns.find((c) => c.connectionId === r.connectionId);
    if (mine?.active) return true;
    drop();
    probe = undefined; // the next look reads Mem's list again: which home answers now
    probeAt = 0;
    changed();
    return false;
  }

  // D333: the card says where this home reads. Only an identity Ducter enrolled (source app
  // `ducter`) and only over a description Ducter wrote (or none): the person's own words stay.
  // Once per place and home a run; a failure is tried again at the next recheck.
  let carded: string | undefined;
  async function publishWhere(r: BridgeConnectionRecord) {
    if (!r.confirmed || env.DUCTER_BRIDGE_CONTEXT?.trim()) return;
    const want = whereCard(opts.home(), readsOf(r));
    const key = `${r.agentId}\0${want}`;
    if (carded === key) return;
    const shown = await run(["agents", "show", r.agentId]);
    const j = shown && shown.code === 0 ? jsonIn(shown.out)[0] : undefined;
    const a = j?.agent ?? j?.profile ?? j;
    if (!a || typeof a !== "object") return;
    const app = a.source_app ?? a.sourceApp;
    const desc = typeof a.description === "string" ? a.description.trim() : "";
    if (app !== "ducter" || (desc && !desc.startsWith(CARD_MARK))) return void (carded = key);
    if (desc === want) return void (carded = key);
    const set = await run(["agents", "set", r.agentId, "--description", want]);
    if (set?.code === 0) carded = key;
  }

  // D334: the home reads the identity's mailbox in every Space it is reachable in. Read-only looks
  // (`bridge inbox --help`, passive `bridge setup`, `bridge contacts --all-spaces`, `agents context
  // show`), and for a Space not read yet, `agents context select` (a local context; Mem checks it on
  // use). Never a connect, an enrol or `--enable`: a Space Mem refuses stays unread, said once.
  const wideBy = new Map<string, boolean>(); // per nmem version: one inbox for every Space (#10402)
  async function wideInbox(): Promise<boolean> {
    // Local identity inboxes are scoped to their selected Agent Context even
    // when the shared CLI help describes Cloud's wide identity inbox.
    // mem#11928: Mem's own word in its setup answer first; the status only until it has said.
    if ((probe?.bridgeBackend ?? probe?.backend) === "local") return false;
    const v = probe?.version ?? "";
    const known = wideBy.get(v);
    if (known !== undefined) return known;
    const h = await run(["bridge", "inbox", "--help"]);
    const wide = !!h && h.code === 0 && wideInboxIn(`${h.out}\n${h.err}`);
    if (h) wideBy.set(v, wide);
    return wide;
  }
  // D400: flags a subcommand's help offers, per nmem version (`connections connect --device-label`).
  const helpBy = new Map<string, string>();
  async function helpOf(cmd: string[]): Promise<string> {
    const key = `${probe?.version ?? ""}\0${cmd.join(" ")}`;
    const known = helpBy.get(key);
    if (known !== undefined) return known;
    const h = await run([...cmd, "--help"]);
    const text = h && h.code === 0 ? `${h.out}\n${h.err}` : "";
    if (h) helpBy.set(key, text);
    return text;
  }
  /**
   * D400: once per connection and nmem version, `bridge notices status` (nmem 0.10.121: "Inspect bounded
   * local configuration without a backend request"): does Mem also tell the person about this
   * identity's mail? Kept on the record; nothing in Mem is changed.
   */
  async function readNotices(r0: BridgeConnectionRecord) {
    if (!r0.confirmed || env.DUCTER_BRIDGE_CONTEXT?.trim()) return;
    const v = probe?.version ?? "";
    if (r0.noticesBy === v) return;
    const help = await helpOf(["bridge", "notices"]);
    let on = false;
    if (/\bstatus\b/.test(help)) {
      const s = await run(["--agent-context", r0.context, "bridge", "notices", "status"]);
      if (!s || s.code !== 0) return; // can't tell: asked again at the next recheck
      on = noticesForIn(jsonIn(s.out)[0], [r0.agentId, r0.context]);
    }
    const cur = read();
    if (!cur || cur.connectionId !== r0.connectionId) return;
    const next: BridgeConnectionRecord = { ...cur, noticesBy: v, ...(on ? { notices: true } : {}) };
    if (!on) delete next.notices;
    if (JSON.stringify(next) === JSON.stringify(cur)) return;
    write(next);
    if (!!cur.notices !== on) changed();
  }
  let discovering: Promise<void> | undefined;
  // mem#11928 (#284): a Local send or reply whose outcome is unknown is outstanding: no Context is
  // selected (or reselected) until Mem answers. A reselected Context refuses the exact replay and
  // hides the original (D730), so discovery waits and says nothing new.
  let selectHeld = false;
  function discover(r0: BridgeConnectionRecord): Promise<void> {
    return (discovering ??= (async () => {
      if (!r0.confirmed || env.DUCTER_BRIDGE_CONTEXT?.trim()) return;
      if (selectHeld) return;
      const save = (next: BridgeConnectionRecord) => {
        const cur = read();
        if (!cur || cur.connectionId !== r0.connectionId) return; // ended meanwhile
        const keep = { ...cur, places: next.places, unread: next.unread, wide: next.wide };
        if (!keep.places?.length) delete keep.places;
        if (!keep.unread?.length) delete keep.unread;
        if (!keep.wide) delete keep.wide;
        if (JSON.stringify(keep) === JSON.stringify(cur)) return;
        write(keep);
        changed();
      };
      if (await wideInbox()) return save({ ...r0, places: [], unread: [], wide: true });
      // Every Space the person reads (passive: no context, nothing chosen).
      const s = await run(["bridge", "setup"]);
      const spaces = s && s.code === 0 ? candidatesIn(jsonIn(s.out)[0]) : undefined;
      if (!spaces) return; // can't tell: keep what the home reads now
      // The Spaces whose cards name the identity; none told (Mem hides the caller's own card, or the
      // look failed): every Space the person reads.
      const c = await run(["--agent-context", r0.context, "bridge", "contacts", "--all-spaces", "--query", r0.agentId]);
      const named = c && c.code === 0 ? identitySpaces(jsonIn(c.out)[0], r0.agentId) : new Set<string>();
      named.delete(r0.spaceId);
      const want = spaces.filter((x) => x.id !== r0.spaceId && (named.size ? named.has(x.id) : true));
      const before = new Map((r0.places ?? []).map((p) => [p.spaceId, p]));
      const taken = new Set<string>([r0.context, ...(r0.places ?? []).map((p) => p.context)]);
      const places: NonNullable<BridgeConnectionRecord["places"]> = [];
      const unread: NonNullable<BridgeConnectionRecord["unread"]> = [];
      const refused = new Map((r0.unread ?? []).map((u) => [u.spaceId, u]));
      // The nmem in use now, looked up (cached 5 min) only when a 404 Space is to be decided.
      let nmemNow: string | undefined;
      const nmemVersion = async () => (nmemNow ??= (await look().catch(() => probe))?.version ?? "");
      for (const sp of want) {
        const had = before.get(sp.id);
        if (had) {
          places.push({ ...had, spaceLabel: sp.label, ...(sp.kind ? { kind: sp.kind } : {}) });
          continue;
        }
        // D338: a Space Mem answered 404 for (nmem 0.10.120: the identity is a contact there but can't
        // be selected, nowledge-co/mem#10402) is asked again once a day, or with another nmem.
        const was = refused.get(sp.id);
        if (was?.status === 404 && was.at && now() - Date.parse(was.at) < UNREAD_RETRY_MS && (was.nmem ?? "") === (await nmemVersion())) {
          unread.push({ ...was, spaceLabel: sp.label });
          continue;
        }
        // A context by that name already (an earlier run's) is used when it is this identity in this
        // Space; one that is something else keeps its name, and this one takes the next.
        // mem#11928 (#284): only a name `agents context show` positively says is free is selected.
        // A reselected Context refuses the exact replay of an uncertain send and hides the original
        // (D730), so a name whose state can't be read is left alone: wait, say nothing new.
        let name = placeContext(r0.context, sp.label, sp.id, taken);
        let reuse = false;
        let free = false;
        for (let tries = 0; tries < 3; tries++) {
          const shown = await run(["agents", "context", "show", "--name", name]);
          if (!shown || shown.code !== 0) break; // can't tell what that name is: never select blind
          const sj = jsonIn(shown.out)[0];
          if (!sj?.configured) {
            free = true;
            break;
          }
          if (sj.selection?.address?.agent_id === r0.agentId && sj.selection?.scope?.space_id === sp.id) {
            reuse = true;
            break;
          }
          taken.add(name);
          name = placeContext(r0.context, sp.label, sp.id, taken);
        }
        if (reuse) {
          taken.add(name);
          places.push({ context: name, spaceId: sp.id, spaceLabel: sp.label, ...(sp.kind ? { kind: sp.kind } : {}) });
          continue;
        }
        if (!free) continue; // couldn't tell, or no free name: the next look tries again
        taken.add(name);
        const sel = await run(["agents", "context", "select", "--name", name, "--agent-id", r0.agentId, "--space-id", sp.id]);
        const j = sel && sel.code === 0 ? jsonIn(sel.out)[0] : undefined;
        const said = j?.selection ?? j?.context?.selection;
        const ok = !!sel && sel.code === 0 && (!said || ((said.address?.agent_id ?? r0.agentId) === r0.agentId && (said.scope?.space_id ?? sp.id) === sp.id));
        if (ok) places.push({ context: name, spaceId: sp.id, spaceLabel: sp.label, ...(sp.kind ? { kind: sp.kind } : {}) });
        else if (sel) {
          const code = errorCodeIn(sel.out, sel.err);
          const status = httpStatusIn(sel.out, sel.err);
          const v = status === 404 ? await nmemVersion() : "";
          unread.push({ spaceId: sp.id, spaceLabel: sp.label, ...(code ? { code } : {}), ...(status ? { status } : {}), ...(status === 404 ? { at: new Date(now()).toISOString(), ...(v ? { nmem: v } : {}) } : {}) });
        }
      }
      save({ ...r0, places, unread, wide: false });
    })().finally(() => (discovering = undefined)));
  }

  type Busy = "connecting" | "disconnecting" | "installing" | "updating" | "signing_in";
  let busy: Busy | undefined;
  let busyMove = false; // the running update moves the copy (D229)
  let outcome: { state: "refused"; reason: BridgeRefusal } | { state: "failed"; detail?: string; code?: string } | undefined;
  let undoFailed: string | undefined;
  let memFailed: string | undefined; // the last install/update didn't work: what it said
  let memKept = false; // ...and the old copy is still there, working
  let memDone: { kind: "installed" | "updated" | "moved"; at: number } | undefined;
  let signIn: BridgeView["signIn"];
  let signInDetail: string | undefined;

  // D225/D229: what a plan needs to know, asked once each (a python's pip, a password-free sudo).
  const facts: MemFacts = { python: {} };
  let sudoAsked = false;
  async function learnPython(py: string) {
    if (facts.python![py] !== undefined) return;
    const r = await exec([py, "-c", PY_PROBE], 20_000);
    const word = r && r.code === 0 ? r.out.trim().split("\n").at(-1)?.trim() : undefined;
    facts.python![py] = word === "ok" || word === "managed" ? word : "nopip";
  }
  async function learnSudo() {
    if (sudoAsked || sys.platform !== "linux" || sys.uid === 0) return;
    sudoAsked = true;
    const r = await exec(["sudo", "-n", "true"], 10_000); // -n: never asks for a password
    facts.sudo = !!r && r.code === 0;
  }
  async function freshPlan(): Promise<MemPlan | undefined> {
    const first = installPlan(env, sys, facts);
    if (first) return first;
    await learnSudo();
    const py = sys.which("python3", env.PATH ?? "");
    if (py) await learnPython(py);
    return installPlan(env, sys, facts);
  }
  async function copyPlan(copy: MemCopy): Promise<MemPlan | undefined> {
    if (copy.channel === "pip" && copy.userSite && copy.python) {
      await learnPython(copyPython(copy, env, sys));
      if (facts.python![copyPython(copy, env, sys)] === "managed") await learnSudo();
    }
    return updatePlan(copy, env, sys, facts);
  }
  const copyHere = () => {
    const bin = findNmem(env, sys);
    return bin ? copyOf(bin, sys) : undefined;
  };
  /** D229: with Mem working here, the one quiet thing worth doing to its copy, if any. */
  async function upkeepFor(p: Probe): Promise<{ plan: MemPlan; kind: "move" | "update" } | undefined> {
    const copy = copyHere();
    if (!copy) return undefined;
    const plan = await copyPlan(copy);
    if (plan?.how === "move") return { plan, kind: "move" };
    if (plan && p.updateAvailable) return { plan, kind: "update" };
    return undefined;
  }
  /** One step: a command found by name once an earlier step put it in; pip past the mark when the copy already is. */
  async function runStep(st: MemStep) {
    const head = st.argv[0]!;
    const argv = !head.includes("/") && head !== "sudo" && head !== "env" ? [toolOf(head, env, sys) ?? head, ...st.argv.slice(1)] : st.argv;
    let r = await exec(argv, MEM_INSTALL_MS);
    if (r && r.code !== 0 && st.pastMark && externallyManaged(r.out + r.err)) r = await exec([...argv.slice(0, -1), "--break-system-packages", argv.at(-1)!], MEM_INSTALL_MS);
    return r;
  }
  const DONE_SHOWN_MS = 10 * 60_000;

  const memReady = () => readyFns.forEach((fn) => fn());
  /** D329: Update all's view of the home's Mem: behind, from the last look (refreshed by every view and behind()). */
  let behindNow: { from: string; to: string } | undefined;
  const memAppHere = opts.memApp ?? (() => (sys.platform !== "darwin" ? undefined : [join("/Applications", MEM_APP), join(sys.home, "Applications", MEM_APP)].find(sys.exists)));
  let opening = false;

  const shown = (o: { label: string; home?: string; stuck?: true; seenAt?: number }) => ({ label: o.label, ...(o.home ? { home: o.home } : {}), ...(o.stuck ? { stuck: true as const } : {}), ...(o.seenAt ? { seenAt: o.seenAt } : {}) });
  /** D324: end other homes' connections for the identity (on the person's tap); one Mem won't end from here stays, marked stuck. */
  async function revokeOthers(r: BridgeConnectionRecord) {
    const conns = await listConns(r.spaceId, r.agentId);
    for (const o of othersIn(conns, r, r.agentId)) {
      const v = await run(["bridge", "connections", "revoke", o.connectionId]);
      const j = v && v.code === 0 ? jsonIn(v.out)[0] : undefined;
      const gone = (j?.connection?.connection_id === o.connectionId && j?.connection?.state === "revoked") || (!!v && errorCodeIn(v.out, v.err) === "cloud_bridge_setup_connection_revoked");
      if (gone) stuck.delete(o.connectionId);
      else stuck.add(o.connectionId);
    }
  }

  const view = async (): Promise<BridgeView | undefined> => {
    if (env.DUCTER_BRIDGE === "0") return undefined;
    if (opts.memoryOn && !opts.memoryOn()) return undefined;
    const agent = agentNow();
    if (pinned() && opts.identity()) return { state: "connected", identity: agent, pinned: true };
    const r = read();
    const p = await look();
    const home = opts.home();
    const space = r ? { id: r.spaceId, label: r.spaceLabel } : p?.space;
    // D730 (issue 284): the Bridge backend, from Mem's own status/setup (never the URL), and
    // what is reachable on Local: one Context reads one exact Space.
    const bridgeBackend = (r?.backend ?? p?.bridgeBackend) as "cloud" | "local" | undefined;
    // D755 (D705 (4)): the one place from Mem's own answer rides as `space` (its label, never
    // its id) with how it was resolved; the several places ride along only before the connect, so
    // the setup's done step offers 换个地方 and never a bare id.
    const base = { identity: r?.agentId ?? agent, ...(space ? { space } : {}), ...(bridgeBackend ? { backend: bridgeBackend } : {}) };
    const failed = memFailed ? { detail: memFailed, ...(memKept ? { kept: true as const } : {}) } : {};
    if (busy) return { state: busy, ...base, ...(busy === "installing" || busy === "updating" || busy === "signing_in" ? { home } : {}), ...(busy === "updating" && busyMove ? { upkeep: { kind: "move" as const } } : {}) };
    // D229: a quiet line under any working state: just done (a warm word), or the one thing worth doing.
    // D257: on every working state, the home's Mem version and Mem's own word that a newer one is
    // out (newer: its number, "" when Mem didn't name it), so Settings › 记忆 says so even for a
    // copy Ducter can't update (the Nowledge Mem app's).
    const said = (q: Probe): Partial<BridgeView> => ({ home, ...(q.version ? { version: q.version } : {}), ...(q.where ? { where: q.where } : {}), ...(q.server ? { server: q.server } : {}), ...(q.apiUrl && q.where === "server" ? { transport: q.apiUrl } : {}), ...(q.updateAvailable ? { newer: q.latest ?? "" } : {}), ...(q.supported && !q.signedIn ? { getLink: memLinkPage(q, !!memAppHere()) } : {}) });
    const extras = async (): Promise<Partial<BridgeView>> => {
      if (!p) return {};
      if (memDone && now() - memDone.at < DONE_SHOWN_MS) return { ...said(p), done: memDone.kind };
      if (!p.supported) return said(p);
      // D730 (issue 284): local_needs_update — the CLI predates the Local Bridge routing. The
      // row says the version and, when Ducter can update this copy, offers the update (the same
      // plan as a too-old Bridge copy, from the way it was installed).
      if (p.localOld) {
        const copy = copyHere();
        const plan = copy && (await copyPlan(copy));
        behindNow = plan && p.version ? { from: p.version, to: p.latest ?? "" } : undefined;
        if (plan) return { ...said(p), canRun: true, upkeep: { kind: plan.how === "move" ? ("move" as const) : ("update" as const), ...(memFailed ? { detail: memFailed, ...(memKept ? { kept: true as const } : {}) } : {}) } };
        return { ...said(p), canRun: false, ...(copy?.channel === "app" ? { need: "app" as const } : {}) };
      }
      const u = await upkeepFor(p);
      behindNow = u?.kind === "update" && p.version ? { from: p.version, to: p.latest ?? "" } : undefined;
      return u ? { ...said(p), upkeep: { kind: u.kind, ...(memFailed ? { detail: memFailed, ...(memKept ? { kept: true as const } : {}) } : {}) } } : said(p);
    };
    if (r && p?.supported && !verify(r, p.conns)) return view(); // revoked elsewhere: the row as it is now
    if (r && p?.supported) {
      if (!r.confirmed) return { state: "unconfirmed", ...base, ...(undoFailed ? { detail: undoFailed } : {}) };
      const others = othersIn(p.conns, r, r.agentId);
      // D334: a Space Mem refused a reader in: one quiet problem row (never a list of Spaces otherwise).
      const unread = r.unread?.length ? { unread: r.unread.map((u) => ({ label: u.spaceLabel, ...(u.code ? { code: u.code } : {}), ...(u.status ? { status: u.status } : {}) })) } : {};
      // D757 (research/258 item 3): which places this home reads (the connection's own first,
      // then each per-Space reader), and when the last message arrived (the Log, read-only).
      const reads: NonNullable<BridgeView["reads"]> = [{ id: r.spaceId, label: r.spaceLabel }, ...(r.wide ? [] : (r.places ?? []).map((pl) => ({ id: pl.spaceId, label: pl.spaceLabel, ...(pl.kind ? { kind: pl.kind } : {}) })))];
      const arrival = opts.lastArrival?.();
      const stuck = opts.trouble?.();
      if (!boxes || now() - boxes.at >= MAILBOXES_TTL_MS) boxesWanted = true;
      const mailboxes = boxes?.list.length ? { mailboxes: boxes.list.map((m) => ({ ...m, at: boxes!.at })) } : {};
      // D730 (issue 284): on Local, "which of your own agents can receive" is a Cloud concept
      // (the local connection list is this device's Contexts, not the person's tools): nothing to say.
      const local = r.backend === "local" || bridgeBackend === "local";
      // D801 (research/private/259 §5.8): what 断开 reaches on Local, in Mem's own word from
      // the list just read: the server's own inventory revokes this computer's connection there;
      // a device list clears only this computer's Context. Unread: nothing is claimed.
      const revoke = local && p.conns ? { revoke: listManaged ? ("server" as const) : ("device" as const) } : {};
      return { state: "connected", ...(await extras()), ...base, ...revoke, reads, ...(r.wide ? { wide: true as const } : {}), ...(arrival ? { lastArrival: arrival } : {}), ...(p?.choices?.length ? { candidates: p.choices } : {}), ...(others.length && !local ? { others: others.map(shown) } : {}), ...unread, ...(local ? {} : mailboxes), ...(stuck ? { stuck: { code: stuck.code } } : {}), ...(r.notices ? { notices: true as const } : {}), ...(undoFailed ? { detail: undoFailed } : {}) };
    }
    if (!p) {
      const plan = await freshPlan();
      return { state: "install_mem", identity: agent, home, canRun: !!plan, ...(plan ? {} : { need: "pipx" as const, cmd: pipxCmd(process.platform, (tool) => !!toolOf(tool, env, sys)) }), ...failed };
    }
    if (!p.supported) {
      const copy = copyHere();
      const plan = copy && (await copyPlan(copy));
      return { state: "update_mem", identity: agent, home, version: p.version, canRun: !!plan, ...(plan?.how === "move" ? { upkeep: { kind: "move" as const } } : {}), ...(plan ? {} : { need: copy?.channel === "app" ? ("app" as const) : ("other" as const) }), ...failed };
    }
    if (p.closed) {
      const app = memAppHere();
      return { state: "mem_closed", identity: agent, home, ...(p.version ? { version: p.version } : {}), ...(app ? { canOpen: true } : {}) };
    }
    if (!p.signedIn) return { state: "sign_in", identity: agent, home, version: p.version, getLink: memLinkPage(p, !!memAppHere()), ...(memDone && now() - memDone.at < DONE_SHOWN_MS ? { done: memDone.kind } : {}), ...(signIn ? { signIn } : {}), ...(signInDetail ? { detail: signInDetail } : {}) };
    // D730 (issue 284): a self-hosted Local server whose nmem predates mem#11743's Local
    // Bridge routing (0.10.126): the row names the CLI as the blocker, offers its update when
    // Ducter can run it, and never claims the server is "memory only" or falls back to Cloud.
    if (p.localOld) return { state: "local_needs_update", ...(await extras()), ...base };
    // D730 (issue 284): a routing CLI on a Local server that still lacks the capability: the
    // specific server limitation, in plain words; memory keeps working.
    if (p.localUnsupported) return { state: "local_unsupported", ...(await extras()), ...base, detail: p.localUnsupported.detail };
    if (mailboxOff && !r) return { state: "local_unsupported", ...(await extras()), ...base, detail: mailboxOff };
    // #277: signed in to a remote Mem whose Bridge endpoints are not exposed: `bridge setup` answered
    // HTTP 403 ("Target endpoint is not exposed in remote mode…"). Memory works; Bridge is the remote
    // Mem's own setting, so the way through is on Mem's server / Cloud. Never local_mem, never a
    // plain no_space, for this (the failure itself names the reason, and where says the person's own
    // server — a remote Mem is never classed as this computer's).
    if (p.setupFailed?.status === 403 && !p.space && (p.where === "server" || /remote mode|not exposed/i.test(p.setupFailed.detail)))
      return { state: "remote_no_bridge", identity: agent, home, detail: p.setupFailed.detail, ...(await extras()) };
    // D730 (issue 284): any other setup failure on a Mem of the person's own with no place
    // named is a failed look, never the false "make a place" (the failure is Mem's, not an empty
    // roster); on a Local backend this is how an unavailable capability that doesn't match the
    // words above still reads as a specific problem, not as no_space.
    if (p.setupFailed && !p.space && !p.choices?.length && p.where === "server") return { state: "failed", identity: agent, detail: p.setupFailed.detail, ...(await extras()) };
    // D269, #277: only a Mem on this very computer (the app, a Vault) with no place offered is local_mem.
    if (p.where === "local" && !p.space && !p.choices?.length) return { state: "local_mem", identity: agent, home, ...(await extras()) };
    if (outcome) return { ...outcome, ...base };
    // D705 (issue 284): several "Only me" places, none marked: the person picks one in Settings
    // (never a guess, and never the false "make a place" no_space line while places exist).
    if (!p.space) {
      if (p.choices?.length) return { state: "pick_space", ...(await extras()), ...base, candidates: p.choices };
      return { state: "no_space", identity: agent, ...(await extras()) };
    }
    // D324: another home answers this partner's mailbox now: say where, never connect beside it.
    const others = othersIn(p.conns, undefined, agent);
    if (others.length) return { state: "elsewhere", ...(await extras()), ...base, others: others.map(shown), ...(p?.placeWhy ? { placeWhy: p.placeWhy } : {}), ...(p?.choices?.length ? { candidates: p.choices } : {}) };
    return { state: "ready", ...(await extras()), ...base, ...(p?.placeWhy ? { placeWhy: p.placeWhy } : {}), ...(p?.choices?.length ? { candidates: p.choices } : {}), ...(opts.byItself?.() === false ? { asks: true as const } : {}) };
  };

  const api: BridgeLink = {
    mailboxesNow: () => boxes?.list, // D480: for the partner's line
    // mem#11928 (#284): the partner holds every per-Space Context selection while a Local send's
    // outcome is unknown; discovery waits, and says nothing new.
    holdSelect(on: boolean) {
      selectHeld = !!on;
    },
    takeMailboxWant() {
      const w = boxesWanted && !!read()?.confirmed;
      boxesWanted = false;
      return w;
    },
    setMailboxes(list) {
      const next = list.filter((m) => typeof m.harness === "string" && m.harness).map((m) => ({ harness: m.harness, open: !!m.open }));
      const same = JSON.stringify(next) === JSON.stringify(boxes?.list);
      boxes = { list: next, at: now() };
      if (!same) changed();
    },
    context() {
      const r = read();
      return r?.confirmed ? r.context : undefined;
    },
    places() {
      const r = read();
      if (!r?.confirmed) return undefined;
      return {
        wide: !!r.wide,
        places: [{ context: r.context, spaceId: r.spaceId, spaceLabel: r.spaceLabel }, ...(r.wide ? [] : (r.places ?? []).map((p) => ({ context: p.context, spaceId: p.spaceId, spaceLabel: p.spaceLabel, ...(p.kind ? { kind: p.kind } : {}) })))],
      };
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    onMemReady(fn) {
      readyFns.add(fn);
      return () => readyFns.delete(fn);
    },
    view,
    async connect(how) {
      const agent = agentNow();
      if (busy || pinned() || !ID.test(agent) || (opts.memoryOn && !opts.memoryOn())) return;
      busy = "connecting";
      outcome = undefined;
      undoFailed = undefined;
      changed();
      try {
        const p = await look(true);
        if (!p?.supported || !p.signedIn || !p.space) return; // the row says why (install, update, sign in, no_space)
        // D730 (issue 284): the Local journey is gated on the CLI; a server without the
        // capability has nowhere to connect. The row says which, with its one action.
        if (p.localOld || p.localUnsupported) return;
        // D324: another home answers it: only 改由这台收 (here) connects beside it, and then ends that one.
        if (!how?.here && othersIn(p.conns, undefined, agent).length) return;
        const space = p.space;
        // mem#11928: Mem's own word in the setup answer first; the status only until it has said.
        const local = (p.bridgeBackend ?? p.backend) === "local";
        const ctx = contextFor(agent, p.conns, await namesTaken(agent, space.id, local));
        // The one write, on the user's tap: this identity, this exact place, this context. D400: with
        // the home's name as Mem's device label when this nmem takes one (0.10.121); never proof of
        // reach. D730 (issue 284): never on Local — Mem answers device_label_scope
        // "not_registered" (the Context itself is the device's identity), so the flag would claim more.
        const label = (!local || listManaged) && /--device-label\b/.test(await helpOf(["bridge", "connections", "connect"])) ? opts.home().trim().slice(0, 64) : "";
        const c = await run(["bridge", "connections", "connect", "--space-id", space.id, "--agent-id", agent, "--context", ctx, ...(label ? ["--device-label", label] : [])]);
        if (!c) {
          outcome = { state: "failed", detail: "nmem didn't start" };
          return;
        }
        const j = c.code === 0 ? jsonIn(c.out)[0] : undefined;
        const conn = j?.connection;
        const ok =
          j?.state === "connected" &&
          conn?.agent_id === agent &&
          conn?.state === "active" &&
          typeof conn?.connection_id === "string" &&
          (j.agent_context ?? ctx) === ctx &&
          (j.selection?.scope?.space_id ?? space.id) === space.id;
        if (!ok) {
          const code = errorCodeIn(c.out, c.err);
          // D784 (VERIFIED live, research/private/259 §5.2): a headless server whose Local mailbox
          // is off answers the connect (not the passive setup) `mailbox_transport_disabled` (501):
          // the row says the server hasn't opened messaging, the fix on the server.
          if (code === "mailbox_transport_disabled") {
            mailboxOff = wordsIn(c.out, c.err) ?? "Local mailbox communication is not enabled";
            return;
          }
          const reason = refusalOf(code);
          // D669 (#4): a registered code is a plain line; an unregistered one is the generic
          // failed line with the code as its own fact behind 详情, never `Nowledge Mem: <code>` on screen.
          const words = wordsIn(c.out, c.err);
          outcome = reason
            ? { state: "refused", reason }
            : { state: "failed", ...(c.code === 0 && !words ? { detail: "Mem answered with another identity or place" } : {}), ...(words ? { detail: words } : {}), ...(code ? { code } : {}) };
          return;
        }
        // Passive: does the saved context act as this identity? (never --enable)
        const s = await run(["--agent-context", ctx, "bridge", "setup"]);
        const sj = s && s.code === 0 ? jsonIn(s.out)[0] : undefined;
        const said = sj?.endpoint?.address?.agent_id ?? sj?.identity?.agent_id;
        let confirmed = !!sj && sj.state !== "mailbox_unavailable" && (said === undefined || said === agent);
        // nmem 0.10.118: `bridge setup` says a context saved by `connections connect` was "not
        // found", while `agents context show` and the inbox use it. Then the saved context must name
        // this identity and place, and the inbox must answer with it (both read-only).
        if (!confirmed && s && /agent context .* was not found/i.test(`${s.err}\n${s.out}`)) {
          const shown = await run(["agents", "context", "show", "--name", ctx]);
          const sel = shown && shown.code === 0 ? jsonIn(shown.out)[0]?.selection : undefined;
          if (sel?.address?.agent_id === agent && sel?.scope?.space_id === space.id) {
            const inbox = await run(["--agent-context", ctx, "bridge", "inbox"]);
            confirmed = !!inbox && inbox.code === 0 && jsonIn(inbox.out).length > 0;
          }
        }
        mailboxOff = undefined;
        write({ context: ctx, agentId: agent, spaceId: space.id, spaceLabel: space.label, connectionId: conn.connection_id, ...(typeof conn.identity_birth === "string" ? { identityBirth: conn.identity_birth } : {}), ...((j?.backend === "local" || j?.backend === "cloud" ? j.backend === "local" : local) ? { backend: "local" as const } : {}), confirmed, at: new Date(now()).toISOString() });
        if (!confirmed) {
          // D730 (issue 284): Local's own mailbox_unavailable is the mailbox not being active:
          // the person's step is in Mem, never a raw code or the CLI's English sentence.
          undoFailed = sj?.state === "mailbox_unavailable" ? "Nowledge Mem 说这个身份的信箱还没准备好；在 Mem 里看看它，再试一次。" : s ? detailIn(s.out, s.err) : "nmem didn't start";
        } else if (how?.here) await revokeOthers(read()!);
        if (confirmed) await discover(read()!).catch(() => {});
        if (confirmed) await publishWhere(read()!).catch(() => {});
        if (confirmed) await readNotices(read()!).catch(() => {});
        await look(true);
      } finally {
        busy = undefined;
        changed();
      }
    },
    async lookAgain() {
      // D784: 再看一次 after the server's mailbox was off: the next tap tries the connect again.
      if (mailboxOff && !busy) {
        mailboxOff = undefined;
        changed();
      }
      if (busy || (probe && now() - probe.at < LOOK_AGAIN_MS) || (!probe && probeAt && now() - probeAt < LOOK_AGAIN_MS)) return;
      const seen = () => JSON.stringify(probe ? { ...probe, at: 0 } : null);
      const before = seen();
      await look(true).catch(() => undefined);
      if (seen() !== before) changed();
    },
    async recheck() {
      // D324: a connection another home ended (改由这台收 there) stops this home's checks at the next recheck.
      const r = read();
      if (!r || busy || pinned()) return;
      const conns = await listConns(r.spaceId, r.agentId);
      if (!verify(r, conns)) return;
      // D334: Spaces the identity was added to or left since the last look.
      await discover(r).catch(() => {});
      await publishWhere(read() ?? r).catch(() => {});
      await readNotices(read() ?? r).catch(() => {});
    },
    async onlyHere() {
      // D324: 改由这台收 / 只留这台: connected here first (never a moment with nobody answering), then the others end.
      const r = read();
      if (!r?.confirmed) return this.connect({ here: true });
      if (busy || pinned()) return;
      busy = "connecting";
      changed();
      try {
        await revokeOthers(r);
        await look(true);
      } finally {
        busy = undefined;
        changed();
      }
    },
    async disconnect() {
      const r = read();
      if (busy || !r || pinned()) return;
      busy = "disconnecting";
      undoFailed = undefined;
      changed();
      try {
        const v = await run(["bridge", "connections", "revoke", r.connectionId]);
        const j = v && v.code === 0 ? jsonIn(v.out)[0] : undefined;
        const gone = (j?.connection?.connection_id === r.connectionId && j?.connection?.state === "revoked") || (!!v && errorCodeIn(v.out, v.err) === "cloud_bridge_setup_connection_revoked");
        if (gone) {
          drop();
          outcome = undefined;
          await look(true); // D324: Mem's list as it is now, so this home's own ended one isn't read as another's
        } else {
          const code = v ? errorCodeIn(v.out, v.err) : undefined;
          undoFailed = code && REFUSALS[code] === "unavailable" ? "Nowledge Mem can't take it right now" : v ? detailIn(v.out, v.err) : "nmem didn't start";
        }
      } finally {
        busy = undefined;
        changed();
      }
    },
    async openMem() {
      const app = memAppHere();
      if (!app || opening || (opts.memoryOn && !opts.memoryOn())) return;
      opening = true;
      changed();
      try {
        // The person's tap is the Go; `open` hands it to macOS, which starts the app as the person would.
        await exec(["/usr/bin/open", "-a", app], 15_000);
        const until = now() + (opts.openWaitMs ?? 20_000);
        const every = opts.openEveryMs ?? 2000;
        for (;;) {
          const q = await look(true);
          if (q && !q.closed) {
            if (q.signedIn) memReady();
            break;
          }
          if (now() >= until) break;
          await new Promise((r) => setTimeout(r, every));
        }
      } finally {
        opening = false;
        changed();
      }
    },
    async connectAs(agentId, name, card) {
      if (!ID.test(agentId)) return { ok: false, why: "refused", detail: "not an identity Mem takes" };
      if (opts.memoryOn && !opts.memoryOn()) return { ok: false, why: "waiting", detail: "memory is off" };
      const p = await look();
      if (!p) return { ok: false, why: "waiting", detail: "no Nowledge Mem here" };
      if (!p.supported) return { ok: false, why: "waiting", detail: `nmem ${p.version ?? "?"} is too old` };
      // D730 (issue 284): a helper's Local mailbox waits on the same CLI/server gates.
      if (p.localOld) return { ok: false, why: "waiting", detail: `nmem ${p.version ?? "?"} can't use the Local Bridge yet (0.10.126 or later)` };
      if (p.localUnsupported) return { ok: false, why: "waiting", detail: "this Local Nowledge Mem server doesn't offer the mailbox yet" };
      if (!p.signedIn) return { ok: false, why: "waiting", detail: "Nowledge Mem isn't signed in" };
      if (!p.space) return { ok: false, why: "waiting", detail: "no personal Space" };
      if ((p.bridgeBackend ?? p.backend) !== "local" && !(await wideInbox())) return { ok: false, why: "waiting", detail: "this nmem has no identity inbox (0.10.121 or later)" };
      // Its identity: enrolled by Ducter with its name and card; one Ducter enrolled before is kept current.
      const shown = await run(["agents", "show", agentId]);
      const sj = shown && shown.code === 0 ? jsonIn(shown.out)[0] : undefined;
      const a = sj?.agent ?? sj?.profile ?? sj;
      const missing = !shown || shown.code !== 0 || !a || typeof a !== "object" || errorCodeIn(shown.out, shown.err) === "not_found" || sj?.error === "not_found";
      if (missing) {
        const e = await run(["agents", "enroll", agentId, "--name", name, "--source-app", "ducter", "--description", card]);
        if (!e || e.code !== 0) return { ok: false, why: e ? "refused" : "waiting", detail: e ? detailIn(e.out, e.err) : "nmem didn't start" };
      } else if ((a.source_app ?? a.sourceApp) === "ducter") {
        await run(["agents", "set", agentId, "--name", name, "--description", card]);
      } else return { ok: false, why: "refused", detail: "that identity is someone else's" };
      const conns = await listConns(p.space.id, agentId, p.version);
      // mem#11928: the answer's backend first; the status only until it has said.
      const local = (p.bridgeBackend ?? p.backend) === "local";
      const ctx = contextFor(agentId, conns, await namesTaken(agentId, p.space.id, local));
      const mine = conns?.find((c) => c.active && c.label === ctx);
      const label = (!local || listManaged) && /--device-label\b/.test(await helpOf(["bridge", "connections", "connect"])) ? opts.home().trim().slice(0, 64) : "";
      let connectionId = mine?.connectionId;
      if (!connectionId) {
        const c = await run(["bridge", "connections", "connect", "--space-id", p.space.id, "--agent-id", agentId, "--context", ctx, ...(label ? ["--device-label", label] : [])]);
        const j = c && c.code === 0 ? jsonIn(c.out)[0] : undefined;
        const conn = j?.connection;
        if (!(j?.state === "connected" && conn?.agent_id === agentId && conn?.state === "active" && typeof conn?.connection_id === "string")) {
          const code = c ? errorCodeIn(c.out, c.err) : undefined;
          const reason = refusalOf(code);
          const why = reason && reason !== "unavailable" && reason !== "unknown" ? "refused" : "waiting";
          return { ok: false, why, detail: !c ? "nmem didn't start" : (wordsIn(c.out, c.err) ?? (reason ? "Mem refused this connection" : "Mem didn't answer as expected")) };
        }
        connectionId = conn.connection_id as string;
      }
      // Passive: the saved context acts as the helper (never --enable).
      const s = await run(["--agent-context", ctx, "bridge", "setup"]);
      const said = s && s.code === 0 ? (jsonIn(s.out)[0]?.endpoint?.address?.agent_id ?? jsonIn(s.out)[0]?.identity?.agent_id) : undefined;
      if (!s || s.code !== 0 || (said !== undefined && said !== agentId)) return { ok: false, why: "waiting", detail: s ? detailIn(s.out, s.err) : "nmem didn't start" };
      return { ok: true, context: ctx, connectionId: connectionId!, spaceId: p.space.id };
    },
    async revokeConnection(connectionId) {
      const v = await run(["bridge", "connections", "revoke", connectionId]);
      const j = v && v.code === 0 ? jsonIn(v.out)[0] : undefined;
      return (j?.connection?.connection_id === connectionId && j?.connection?.state === "revoked") || (!!v && errorCodeIn(v.out, v.err) === "cloud_bridge_setup_connection_revoked");
    },
    async describe(agentId, card) {
      if (!ID.test(agentId)) return false;
      const shown = await run(["agents", "show", agentId]);
      const sj = shown && shown.code === 0 ? jsonIn(shown.out)[0] : undefined;
      const a = sj?.agent ?? sj?.profile ?? sj;
      if (!a || typeof a !== "object" || (a.source_app ?? a.sourceApp) !== "ducter") return false;
      const set = await run(["agents", "set", agentId, "--description", card]);
      return set?.code === 0;
    },
    async pickSpace(spaceId) {
      // D705 (issue 284): the person's pick among the places the row lists. A local write for this
      // home; the connect itself still runs only on the person's tap (never a guess here either).
      // D755: when this home already answers in another place, the tap moves the connection
      // itself — revoke the old, connect the picked one (the same two Mem writes 接上 would run).
      if (busy || pinned() || (opts.memoryOn && !opts.memoryOn())) return;
      const p = await look();
      const want = p?.choices?.find((c) => c.id === spaceId);
      if (!want) return; // not among the current choices: the row says where the pick belongs
      const before = read();
      writePick({ spaceId: want.id, at: new Date(now()).toISOString() });
      await look(true);
      if (before?.confirmed && before.spaceId !== want.id) {
        await this.disconnect();
        // Only if the old connection really ended: never land two (D324).
        if (!read()) await this.connect();
      }
      changed();
    },
    memSignedIn: () => !!probe?.supported && probe.signedIn,
    memUpdate: {
      async behind() {
        if (env.DUCTER_BRIDGE === "0" || (opts.memoryOn && !opts.memoryOn())) return (behindNow = undefined);
        const p = await look();
        if (!p?.supported || !p.signedIn || busy) return (behindNow = undefined);
        const u = await upkeepFor(p);
        return (behindNow = u?.kind === "update" && p.version ? { from: p.version, to: p.latest ?? "" } : undefined);
      },
      cached: () => (opts.memoryOn && !opts.memoryOn() ? undefined : behindNow),
      async run() {
        if (busy) return { ok: false, detail: "busy" };
        await api.installMem();
        if (memDone?.kind === "updated" || memDone?.kind === "moved") {
          behindNow = undefined;
          return { ok: true };
        }
        return { ok: false, ...(memFailed ? { detail: memFailed } : {}) };
      },
    },
    async installMem() {
      if (busy || (opts.memoryOn && !opts.memoryOn())) return;
      const p = await look(true);
      let plan: MemPlan | undefined;
      if (!p) {
        plan = await freshPlan();
      } else {
        const copy = copyHere();
        // Too old for Bridge: its update (D229: a move, for a copy past the system's mark);
        // working: the quiet upkeep the row offered (the move, or Mem's own "a newer one is out").
        // D730 (issue 284): a CLI too old for the Local Bridge updates from the way it was
        // installed, the same path as a copy too old for `bridge connections`.
        plan = !p.supported || p.localOld ? copy && (await copyPlan(copy)) : (await upkeepFor(p))?.plan;
      }
      if (!plan) return changed(); // the row says what the user does instead
      busy = p ? "updating" : "installing";
      busyMove = plan.how === "move";
      memFailed = undefined;
      memKept = false;
      memDone = undefined;
      changed();
      try {
        let removed = false;
        for (const st of plan.steps) {
          const r = await runStep(st);
          if (!r || r.code !== 0) {
            memFailed = !r ? `${st.argv[0]} didn't start` : externallyManaged(r.out + r.err) ? "pip: externally-managed-environment" : lastLine(r.err || r.out) || `exit ${r.code}`;
            // A move that took the old copy out but couldn't put the new one in: the old one goes back.
            if (removed && plan.undo) {
              const u = await runStep(plan.undo);
              memKept = !!u && u.code === 0;
            } else memKept = !!p;
            return;
          }
          if (st.argv.includes("uninstall")) removed = true;
        }
        // Where the new nmem is: its folder joins this process's PATH (later spawns find it).
        const bin = findNmem({ ...env, NMEM_CLI_PATH: undefined }, sys) ?? extraBins(sys).map((d) => join(d, "nmem")).find(sys.exists);
        if (bin) {
          joinPath(env, dirname(bin));
          if (!sys.which("nmem", env.PATH ?? "") || env.NMEM_CLI_PATH) env.NMEM_CLI_PATH = bin;
        }
        supportedBy.clear();
        facts.python = {};
        const q = await look(true);
        if (!q) memFailed = "installed, but nmem doesn't answer";
        else if (!q.supported) memFailed = `nmem ${q.version ?? "?"}: still too old`;
        else {
          memDone = { kind: plan.how === "move" ? "moved" : p ? "updated" : "installed", at: now() };
          if (q.signedIn) memReady();
        }
      } finally {
        busy = undefined;
        busyMove = false;
        changed();
      }
    },
    async signInMem(link) {
      if (busy || (opts.memoryOn && !opts.memoryOn())) return;
      signInDetail = undefined;
      // D370: Mem copies a whole prompt (a token and its Mem's address); the link is made from it.
      const made = connectLinkFrom(link);
      if (!made) {
        signIn = "bad";
        return changed();
      }
      link = made;
      // D386: never to an nmem that can't take it (an old one has no `connect`): the row offers the update instead, the link unspent.
      const p = await look(true);
      if (p && !p.supported) return changed();
      busy = "signing_in";
      signIn = undefined;
      changed();
      try {
        // Saves the sign-in only: no AI tool's settings change (D169 does that, on its own tap).
        const r = await run(["connect", "--skip-tools", link]);
        if (!r || r.code !== 0) {
          const text = r ? `${r.out}\n${r.err}` : "";
          signIn = /\b410\b|gone|already used|expired/i.test(text) ? "used" : "failed";
          if (signIn === "failed" && !nmemTooOld(text)) signInDetail = r ? scrub(lastLine(r.err || r.out), link) : "nmem didn't start";
          return;
        }
        const q = await look(true);
        if (q?.signedIn) memReady();
        else signIn = "failed";
      } finally {
        busy = undefined;
        changed();
      }
    },
  };
  return api;
}
