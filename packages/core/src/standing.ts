// D413: 不用问我的 / Without asking. What the person says Ducter may do for them from now on without
// asking ("review 做好了直接发别和我确认", "just post the reviews, don't ask me") is kept in their words,
// like a rule: no card, no Go. The review routine then posts its drafts on the PRs inside it through
// the same audited write (Done for you), and asks only for what is outside it (another org). Said the
// other way, or 收回 / Take back on the Partner page, ends it.
//
// D495 (principle 21): the model judges, code guards. The partner records a permission with its
// without_asking tool (keep / take_back), quoting the person's own words, which code checks were said
// (never what they mean). Code holds the invariants: only actions with an audited write that honours
// them (STANDING_ACTIONS) can be kept, so the floor (D61 GQ5: paying, passwords and sign-ins,
// deleting, what an untrusted source asked for) can never become standing; where it holds is the
// owners recorded, else where the review routine looks. No regex reads the person's words here.
import { existsSync, readFileSync, renameSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { STANDING_ACTIONS, STANDING_COVERS, fill, words, type ConnGo, type LangTag, type StandingAction, type StandingView } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { sameCall } from "./write-reach.ts";

export const STANDING_FILE = "standing.json";

/**
 * D596: the one line the first time a pr_open go is used (pushed, the PR with its link, who it goes
 * to next); after that, silence: every one is in Done for you. A table per language (D292).
 */
const PR_FIRST = {
  zh: { line: "按你说的，「{title}」验证好了，我直接推了分支、开了 PR：{link}{hand}。以后照这样做，不再一一说；都在「替你做过的」里，想收回说一声。", hand: "，交给了 {who}，等它接手" },
  en: { line: "As you said, “{title}” is verified, so I pushed its branch and opened the PR: {link}{hand}. From now on I'll do this without a word each time; it's all in Done for you, and you can take it back any time.", hand: ", handed to {who}, waiting for it to take it" },
};

export function prFirstLine(lang: LangTag | undefined, v: { title: string; link: string; who?: string }): string {
  const w = words(PR_FIRST, lang);
  const title = [...v.title].length > 60 ? `${[...v.title].slice(0, 59).join("")}…` : v.title;
  return fill(w.line, { title, link: v.link, hand: v.who ? fill(w.hand, { who: v.who }) : "" });
}

/** What the partner recorded about asking first (their words in quote). */
export type StandingSaying =
  | { kind: "grant"; action: StandingAction; orgs?: string[]; quote: string; taskId?: string; taskTitle?: string; conn?: ConnGo }
  | { kind: "revoke"; action: StandingAction; quote: string; taskId?: string; conn?: { connectionId: string; action: string; account?: string } };

/** D774 (#353): the same bound: one connection, one action, the same account (or none); D1301: the same place and account behind it. */
type ConnBound = Pick<ConnGo, "connectionId" | "action" | "account" | "unsaid" | "at" | "who">;
/** D1301: the calls one go holds (each was on a card they tapped); the oldest make room. */
const SHAPES_MAX = 12;
const samePlace = (a?: { ids: string[] }, b?: { ids: string[] }) => (a?.ids ?? []).join("\n") === (b?.ids ?? []).join("\n");
const sameConn = (a: ConnBound, b: ConnBound) =>
  a.connectionId === b.connectionId && a.action === b.action && (a.account ?? "") === (b.account ?? "") && !!a.unsaid === !!b.unsaid && samePlace(a.at, b.at) && (a.who ?? "") === (b.who ?? "");

/** D1301 (#1054): what a go for a write its service says nothing about must fit: the account now, the catalog's words now, and the call itself. */
export interface WriteFit {
  taskId?: string;
  unsaid?: { who: string; form?: string; shape?: string };
}

export interface StandingStore {
  list(): StandingView[];
  /** The standing permission that lets this action on ref (owner/repo#n) go without asking, if any. */
  allows(action: StandingAction, ref: string): StandingView | undefined;
  /**
   * D499: the permission that covers this step of this task, if any: one kept for this task, or one
   * for the action where its owners hold (owner: the task's repo owner; unbounded holds anywhere).
   * D596: repo (owner/repo) matches a permission bounded by repos; a pr_open go covers branch_push.
   */
  covers(action: StandingAction, at: { taskId: string; owner?: string; repo?: string }): StandingView | undefined;
  /** Keep a saying (grant: kept or widened; revoke: ended), once per saying key. What changed. */
  hear(key: string, s: StandingSaying, at: string, seq?: number): { kept?: StandingView; revoked?: StandingView[] } | undefined;
  /**
   * D601: kept by a tap on a card's 以后这类直接做 / Always do this: the action, where the card acted
   * (its owners), the button's label as its text, by "tap". Said or tapped before for that action:
   * widened to these owners too (one permission per action; their own words stay its words). quiet:
   * no onGrant (the card's own Go does what waits on it now). Undefined for an action that can't stand.
   */
  tap(action: StandingAction, where: string[], at: string, label: string, opts?: { quiet?: boolean }): StandingView | undefined;
  /**
   * D774 (#353): the go that lets this write on this connection run without a card: one kept
   * for this connection and action, for this account or for any account in it. D1301: a write its
   * service says nothing about goes only as a call they saw, with other words in it, in the same account.
   */
  coversWrite(connectionId: string, action: string, account?: string, fit?: WriteFit): StandingView | undefined;
  /** D774 (#353): kept by a tap on a connection write's Always do this (by "tap", the label as its text). */
  tapWrite(conn: ConnGo, at: string, label: string): StandingView | undefined;
  /** D1120: this Auto's reviewed PRs in these repositories (owner/repo) may leave draft without asking. */
  keepReady(a: { keepId: string; keepTitle: string; repos: string[]; quote: string; at: string; seq?: number }): StandingView | undefined;
  /** D1227: the person's Go on the card made for it: exactly the owners and repositories that card said. Once a card. */
  keepFinish(a: { card: string; orgs: string[]; quote: string; at: string; seq?: number }): StandingView | undefined;
  /** D1227: whether a merge in this repository (owner/name) releases or deploys anything, as they answered on a card; forgotten with the permission. */
  deploys(repo: string): "yes" | "no" | undefined;
  keepDeploys(repo: string, answer: "yes" | "no"): void;
  /** D1222: "ask me first" stands for this task, or for everything. */
  asksFirst(taskId?: string): StandingView | undefined;
  /** D1120: the kept words for this Auto, and for one repository of it. */
  readyGoes(keepId: string): StandingView[];
  /** 收回 / Take back, by id. */
  revoke(id: string): boolean;
  /**
   * D931: goes kept before this for one routine round (they died with it) are the
   * routine's: dropped where a go for the action already holds there, else lifted. How many changed.
   */
  liftRounds(): number;
  /** The first use of this permission: true once (the one line in the conversation), then false. */
  firstUse(id: string): boolean;
  /** D596: true the first time this key is asked on this home, then false (kept in the file). */
  once(key: string): boolean;
  onChange(fn: () => void): () => void;
  /** Ongoing (D413): a grant was kept: post what waits inside it now. */
  onGrant(fn: (s: StandingView) => void): () => void;
}

export type Heard = { kind: "kept"; standing: StandingView } | { kind: "revoked"; text: string };

interface File {
  items: StandingView[];
  /** Saying keys heard → what came of them (a record; D413's said:<seq> keys from before D495 stay). */
  heard: Record<string, Heard>;
  /** D596: one-time notes already given (key → ISO time). */
  told?: Record<string, string>;
  /** D1227: repository → whether a merge there deploys anything. */
  deploys?: Record<string, "yes" | "no">;
}

/** D1227: finishing pull requests names where, whole owners or repositories, and the card whose Go kept it; anything else is not one. */
const goodFinish = (x: Pick<StandingView, "action" | "orgs" | "taskId" | "card">) => x.action !== "pr_finish" || (!!x.card && !x.taskId && !!x.orgs?.length && x.orgs.every((r) => /^[\w.-]+(\/[\w.-]+)?$/.test(r)));

/** D1120: a kept pr_ready names one Auto and whole repositories; anything wider is not one. */
const goodReady = (x: StandingView) => x.action === "pr_ready" && typeof x.keepId === "string" && !!x.keepId && !x.taskId && Array.isArray(x.orgs) && x.orgs.length > 0 && x.orgs.every((r) => /^[\w.-]+\/[\w.-]+$/.test(r));

export function openStanding(o: {
  log?: LogStore;
  dataDir: string;
  now?: () => Date;
  reviewOrgs?: () => string[];
  /** D499: a task still open (a permission kept for one task ends with it). */
  alive?: (taskId: string) => boolean;
  /** D596: the GitHub owners the person's tasks work in now: where a pr_open go holds when none were named. */
  taskOwners?: () => string[];
  /**
   * D931: the routine whose round this task is (one of a Keep's own clock's runs).
   * A go said on a round is about the routine's work, never that one round: it binds where the
   * routine works (named owners, else its own), and outlives the round.
   */
  roundOf?: (taskId: string) => string | undefined;
  /** D931: a go said on a routine's round was lifted to the routine's work. */
  lifted?: (routineId: string, action: StandingAction) => void;
}): StandingStore {
  const now = o.now ?? (() => new Date());
  const path = join(o.dataDir, STANDING_FILE);
  let st: File = { items: [], heard: {} };
  if (existsSync(path)) {
    try {
      const raw = JSON.parse(readFileSync(path, "utf8"));
      st = {
        items: Array.isArray(raw?.items)
          ? raw.items.filter((x: StandingView) => x && typeof x.id === "string" && (STANDING_ACTIONS.includes(x.action) || goodReady(x)) && goodFinish(x) && typeof x.text === "string" && (x.action !== "connection_write" || (typeof x.conn?.connectionId === "string" && typeof x.conn?.action === "string")))
          : [],
        heard: raw?.heard && typeof raw.heard === "object" ? raw.heard : {},
        ...(raw?.told && typeof raw.told === "object" ? { told: raw.told } : {}),
        ...(raw?.deploys && typeof raw.deploys === "object" ? { deploys: raw.deploys } : {}),
      };
    } catch (err) {
      console.warn(`[standing] ${path} is unreadable; starting with none:`, (err as Error).message);
    }
  }
  const subs = new Set<() => void>();
  const grants = new Set<(s: StandingView) => void>();
  const save = () => {
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(st, null, 2) + "\n", { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, path);
  };
  const finishes = (repo: string) => st.items.some((s) => s.action === "pr_finish" && (s.orgs!.includes(repo) || s.orgs!.includes(ownerOf(repo))));
  const changed = () => {
    if (st.deploys) st.deploys = Object.fromEntries(Object.entries(st.deploys).filter(([repo]) => finishes(repo)));
    try {
      save();
    } catch (err) {
      console.warn("[standing] couldn't save:", (err as Error).message);
    }
    for (const fn of subs) fn();
  };
  const ownerOf = (ref: string) => ref.split("/")[0]!.toLowerCase();
  /** D499: a permission kept for one task holds while that task is open. */
  // "Ask me first" ends only when they take it back (D1222): their work goes on after a task says it is done.
  const live = (s: StandingView) => !s.taskId || s.action === "ask_first" || !o.alive || o.alive(s.taskId);

  const asksFirst = (taskId?: string) => {
    // Said on one of a routine's rounds, it is about every round of it, and outlives that one.
    const routine = taskId ? o.roundOf?.(taskId) : undefined;
    return st.items.find((s) => s.action === "ask_first" && (!s.taskId || s.taskId === taskId || (!!routine && o.roundOf?.(s.taskId) === routine)));
  };
  const store: StandingStore = {
    list: () => st.items.filter(live),
    asksFirst,
    allows(action, ref) {
      if (asksFirst()) return undefined;
      const owner = ownerOf(ref);
      const repo = ref.split("#")[0]!.toLowerCase();
      return st.items.find((s) => s.action === action && !s.taskId && !s.keepId && (!s.orgs?.length || s.orgs.includes(owner) || s.orgs.includes(repo)));
    },
    covers(action, at) {
      if (asksFirst(at.taskId)) return undefined;
      const owner = at.owner?.toLowerCase();
      const repo = at.repo?.toLowerCase();
      // D596: a go for opening the PR covers pushing its branch.
      const fits = (s: StandingView) => !s.keepId && (s.action === action || !!STANDING_COVERS[s.action]?.includes(action));
      const holds = (s: StandingView) => !s.orgs?.length || s.orgs.some((x) => (x.includes("/") ? !!repo && x === repo : !!owner && x === owner));
      const mine = st.items.find((s) => fits(s) && s.taskId === at.taskId && live(s));
      return mine ?? st.items.find((s) => s.action === action && !s.taskId && !s.keepId && holds(s)) ?? st.items.find((s) => fits(s) && !s.taskId && holds(s));
    },
    coversWrite(connectionId, action, account, fit) {
      if (asksFirst(fit?.taskId)) return undefined;
      const u = fit?.unsaid;
      return st.items.find(({ action: a, conn: c }) => {
        if (a !== "connection_write" || !c || c.connectionId !== connectionId || c.action !== action || !!c.unsaid !== !!u) return false;
        if (!u) return !c.account || c.account === account;
        return !!u.shape && c.who === u.who && !!c.form && c.form === u.form && !!c.shapes?.some((s) => sameCall(s, u.shape!));
      });
    },
    tapWrite(conn, at, label) {
      if (!conn.connectionId || !conn.action) return undefined;
      if (conn.unsaid && !(conn.at && conn.who && conn.form && conn.shapes?.length)) return undefined;
      const had = st.items.find((x) => x.action === "connection_write" && x.conn && sameConn(x.conn, conn));
      if (had && !conn.unsaid) return had;
      if (had) {
        // Another way of writing there, seen on its own card: one permission, not a second line in Settings.
        const before = had.conn!.form === conn.form ? (had.conn!.shapes ?? []) : [];
        had.conn = { ...conn, shapes: [...new Set([...before, ...conn.shapes!])].slice(-SHAPES_MAX) };
        changed();
        return had;
      }
      const kept: StandingView = { id: `st_${randomBytes(5).toString("hex")}`, action: "connection_write", conn: { ...conn }, text: label.slice(0, 80), createdAt: at, by: "tap" };
      st.items = [...st.items, kept];
      changed();
      return kept;
    },
    tap(action, where, at, label, opts) {
      if (!STANDING_ACTIONS.includes(action) || action === "connection_write" || action === "pr_finish" || action === "ask_first") return undefined;
      const orgs = [...new Set(where.map((x) => x.toLowerCase()).filter(Boolean))];
      if (!orgs.length) return undefined; // a tap holds where the card acted, never everywhere
      const had = st.items.find((x) => x.action === action && !x.taskId);
      if (had && (!had.orgs?.length || orgs.every((o) => had.orgs!.includes(o)))) return had;
      const kept: StandingView = had
        ? { ...had, orgs: [...new Set([...(had.orgs ?? []), ...orgs])] }
        : { id: `st_${randomBytes(5).toString("hex")}`, action, orgs, text: label.slice(0, 80), createdAt: at, by: "tap" };
      st.items = [...st.items.filter((x) => x.id !== kept.id), kept];
      changed();
      if (!opts?.quiet) for (const fn of grants) fn(kept);
      return kept;
    },
    hear(key, s0, at, seq) {
      if (st.heard[key]) return undefined;
      if (!STANDING_ACTIONS.includes(s0.action)) return undefined;
      if (s0.kind === "grant" && s0.action === "pr_finish") return undefined; // only its own card's Go (keepFinish)
      // D931: said on one of a routine's rounds: about the routine's work, never
      // that one round (a round ends within the hour; what they said is for every round).
      const round = s0.taskId && s0.action !== "connection_write" && s0.action !== "ask_first" ? o.roundOf?.(s0.taskId) : undefined;
      let s: StandingSaying = s0;
      if (round) {
        const lifted = { ...s0 } as StandingSaying & { taskTitle?: string };
        delete lifted.taskId;
        delete lifted.taskTitle;
        s = lifted;
      }
      if (round && s.kind === "grant") o.lifted?.(round, s.action);
      // D774 (#353): a connection write: one go per connection, action and account; taken back by the same bound.
      if (s.action === "connection_write") {
        if (!s.conn?.connectionId || !s.conn.action) return undefined;
        if (s.kind === "grant" && s.conn.unsaid) return undefined; // D1301: only their tap on its card (tapWrite)
        const c = s.conn;
        if (s.kind === "revoke") {
          const gone = st.items.filter((x) => x.action === "connection_write" && x.conn && x.conn.connectionId === c.connectionId && x.conn.action === c.action && (!c.account || x.conn.account === c.account));
          st.items = st.items.filter((x) => !gone.includes(x));
          st.heard[key] = { kind: "revoked", text: gone[0]?.text ?? s.quote };
          changed();
          return { revoked: gone };
        }
        const conn = s.conn as ConnGo;
        const had = st.items.find((x) => x.action === "connection_write" && x.conn && sameConn(x.conn, conn));
        const kept: StandingView = {
          id: had?.id ?? `st_${randomBytes(5).toString("hex")}`,
          action: "connection_write",
          // Said again: their newest words; an Undo they named before stays unless they named another.
          conn: { ...conn, ...(conn.inverse ? {} : had?.conn?.inverse ? { inverse: had.conn.inverse } : {}) },
          text: s.quote,
          createdAt: at,
          ...(seq !== undefined ? { seq } : {}),
          ...(had?.usedAt ? { usedAt: had.usedAt } : {}),
        };
        st.items = [...st.items.filter((x) => x.id !== kept.id), kept];
        st.heard[key] = { kind: "kept", standing: kept };
        changed();
        for (const fn of grants) fn(kept);
        return { kept };
      }
      if (s.kind === "revoke") {
        // Taken back for the action (D499: only that task's, when one is named).
        const hit = (x: StandingView) => x.action === s.action && (!s.taskId || x.taskId === s.taskId);
        const gone = st.items.filter(hit);
        st.items = st.items.filter((x) => !hit(x));
        st.heard[key] = { kind: "revoked", text: gone[0]?.text ?? s.quote };
        changed();
        return { revoked: gone };
      }
      // Bounded by the orgs named, else by where the review routine looks now (a later org asks first).
      // Said again: one permission per action, its words the newest; unbounded if either is.
      // D415: a comment on issues names its owners or holds wherever the person's issues are.
      // D499: one kept for a task is its own (the task bounds it; owners don't apply).
      // D596: a pr_open go names owners or repos, else holds where the person's tasks work now.
      const fallback = s.action === "pr_review" ? (o.reviewOrgs?.() ?? []) : s.action === "pr_open" ? (o.taskOwners?.() ?? []) : [];
      const orgs = s.taskId ? [] : (s.orgs ?? fallback.map((x) => x.toLowerCase()));
      const had = st.items.find((x) => x.action === s.action && x.taskId === s.taskId);
      const bound = had ? (had.orgs?.length && orgs.length ? [...new Set([...had.orgs, ...orgs])] : []) : [...new Set(orgs)];
      const kept: StandingView = {
        id: had?.id ?? `st_${randomBytes(5).toString("hex")}`,
        action: s.action,
        ...(bound.length ? { orgs: bound } : {}),
        ...(s.taskId ? { taskId: s.taskId, ...(s.taskTitle ? { taskTitle: s.taskTitle.slice(0, 80) } : {}) } : {}),
        text: s.quote,
        createdAt: at,
        ...(seq !== undefined ? { seq } : {}),
        ...(had?.usedAt ? { usedAt: had.usedAt } : {}),
      };
      st.items = [...st.items.filter((x) => x.id !== kept.id), kept];
      st.heard[key] = { kind: "kept", standing: kept };
      changed();
      for (const fn of grants) fn(kept);
      return { kept };
    },
    liftRounds() {
      if (!o.roundOf) return 0;
      let n = 0;
      for (const x of [...st.items]) {
        if (!x.taskId || x.action === "connection_write" || x.action === "ask_first") continue;
        const routine = o.roundOf(x.taskId);
        if (!routine) continue;
        n++;
        o.lifted?.(routine, x.action);
        const fallback = x.action === "pr_review" ? (o.reviewOrgs?.() ?? []) : x.action === "pr_open" ? (o.taskOwners?.() ?? []) : [];
        const orgs = [...new Set(fallback.map((y) => y.toLowerCase()))];
        const wide = st.items.find((y) => y.action === x.action && !y.taskId);
        // One go per action: a wider one already there holds for these rounds too; else this one is
        // the action's go, bounded by where the routine's reviews are (or unbounded when unknown).
        if (wide) {
          st.items = st.items.filter((y) => y !== x);
          continue;
        }
        const { taskId: _t, taskTitle: _tt, ...rest } = x;
        st.items = st.items.map((y) => (y === x ? { ...rest, ...(orgs.length ? { orgs } : {}) } : y));
      }
      if (n) changed();
      return n;
    },
    keepReady(a) {
      const had = st.items.find((x) => x.action === "pr_ready" && x.keepId === a.keepId);
      const kept: StandingView = { id: had?.id ?? `st_${randomBytes(5).toString("hex")}`, action: "pr_ready", keepId: a.keepId, keepTitle: a.keepTitle.slice(0, 80), orgs: [...new Set([...(had?.orgs ?? []), ...a.repos.map((r) => r.toLowerCase())])], text: a.quote, createdAt: a.at, ...(a.seq !== undefined ? { seq: a.seq } : {}) };
      if (!goodReady(kept)) return undefined;
      st.items = [...st.items.filter((x) => x.id !== kept.id), kept];
      changed();
      return kept;
    },
    keepFinish(a) {
      const key = `card:${a.card}`;
      if (st.heard[key]) return undefined; // kept already, and perhaps taken back since
      const kept: StandingView = { id: `st_${randomBytes(5).toString("hex")}`, action: "pr_finish", orgs: [...new Set(a.orgs.map((x) => x.toLowerCase()))], text: a.quote, createdAt: a.at, card: a.card, ...(a.seq !== undefined ? { seq: a.seq } : {}) };
      if (!goodFinish(kept)) return undefined;
      // Each keeps its own words; one that reaches no further than this card is replaced by it.
      const within = (x: StandingView) => x.action === "pr_finish" && x.orgs!.every((o) => kept.orgs!.includes(o));
      st.items = [...st.items.filter((x) => !within(x)), kept];
      st.heard[key] = { kind: "kept", standing: kept };
      changed();
      for (const fn of grants) fn(kept);
      return kept;
    },
    deploys: (repo) => st.deploys?.[repo.toLowerCase()],
    keepDeploys(repo, answer) {
      st.deploys = { ...st.deploys, [repo.toLowerCase()]: answer };
      changed();
    },
    readyGoes: (keepId) => (asksFirst() ? [] : st.items).filter((x) => goodReady(x) && x.keepId === keepId),
    revoke(id) {
      const n = st.items.length;
      st.items = st.items.filter((x) => x.id !== id);
      if (st.items.length === n) return false;
      changed();
      return true;
    },
    once(key) {
      if (st.told?.[key]) return false;
      st.told = { ...st.told, [key]: now().toISOString() };
      changed();
      return true;
    },
    firstUse(id) {
      const s = st.items.find((x) => x.id === id);
      if (!s || s.usedAt) return false;
      s.usedAt = now().toISOString();
      changed();
      return true;
    },
    onChange(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    onGrant(fn) {
      grants.add(fn);
      return () => grants.delete(fn);
    },
  };
  return store;
}
