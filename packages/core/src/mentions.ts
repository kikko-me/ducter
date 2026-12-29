// D534: the home's side of @ and / in the composers (design/mentions.md). Three things, all plain
// lookups, never a model:
//   - find: the @ list for what is typed after @ (tasks on hand and earlier, Keeps, partners, PRs
//     and issues Ducter knows; inside a task also files in its place);
//   - slash: the / list (Ducter's actions and the person's skills for the partner's composer; the
//     task agent's own commands and skills, from its registry facts and OAR's catalogs, and
//     Ducter's task actions for a task's composer);
//   - resolve: the ids a message carries turned into the real objects (title, state, the latest
//     report, a task's changes), for the partner's turn or the task's words. What to do with them
//     is the model's judgment.
import type { PartnerInfo, PastItem, TaskCard } from "@ducter/protocol";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { nameSaid } from "@ducter/protocol/src/task-name.ts";
import { HARNESS_FACTS } from "@ducter/protocol/src/harness-facts.ts";
import type { HarnessId } from "@ducter/protocol/src/harnesses.ts";
import type { NativeEntry } from "@ducter/protocol/src/internal.ts";
import { folderHolds, readSkillHere, skillShippable } from "@ducter/runner/src/skill-ship.ts";
import { carrySkills, labelOf, MENTION_ROWS, rank, type HeldRef, type MentionItem, type Ref, type SkillCarry, type SlashEntry } from "@ducter/protocol/src/mentions.ts";

/** What the @ list and the resolver read. Every source optional: a home without one just lists less. */
export interface MentionSources {
  persona: () => string;
  /** The person's language, for the word beside a name. */
  lang?: () => string;
  /** The live cards (every partner's: the list keeps this persona's). */
  tasks: () => TaskCard[];
  task: (id: string) => TaskCard | undefined;
  /** The Past index (D285): earlier tasks by words. */
  past?: (q: string, limit: number) => PastItem[];
  pastItem?: (id: string) => PastItem | undefined;
  /** Its last report in full, cut (Past.report). */
  pastReport?: (id: string) => string | undefined;
  keeps?: () => { id: string; title: string; life: string; persona?: string }[];
  keep?: (id: string) => { id: string; title: string; life: string; say?: string } | undefined;
  partners?: () => PartnerInfo[];
  /** Files in a task's place whose path matches q (the workbench's find). */
  files?: (taskId: string, q: string) => Promise<string[]>;
  /** A task's changed files against its base, for an @task read inside another task. */
  changes?: (taskId: string) => Promise<{ path: string; adds?: number; dels?: number }[] | undefined>;
  /** The task's agent's own commands and skills (runner.native). */
  native?: (taskId: string) => Promise<{ harness: string; commands?: NativeEntry[]; skills?: NativeEntry[]; partial?: true; live?: true } | undefined>;
  /** The person's own skills a task can run (Claude Code's on the home), for the partner's / list. */
  skills?: () => Promise<NativeEntry[] | undefined>;
  /** D782: the same skills per agent (each agent's user skills read in the home folder), when
   *  the home can say which agent lists which. Preferred over `skills` (merged here): a task's
   *  first / on that agent starts from its own group while its catalog is read. */
  skillGroups?: () => Promise<{ harness: string; entries: NativeEntry[] }[] | undefined>;
  /** D782: the commands a task's live session announced itself when it started (Claude
   *  Code's system/init slash_commands): names, at once, with no process spawned. Undefined when no
   *  session is open or it announced nothing yet. */
  /** D1229: it rests on a wait of its own: Pause holds that. */
  waits?: (taskId: string) => boolean;
  announced?: (taskId: string) => { harness: string; commands?: NativeEntry[] } | undefined;
  /** D782: where the last catalogs read are kept across restarts (stale-while-revalidate). */
  store?: { load(): unknown; save(data: unknown): void };
  /** D782: how long a / waits for a read before answering with what is known (default 250 ms);
   *  the read's answer follows as `later`. */
  graceMs?: number;
  /** #295: one agent's own commands or skills in a folder on another computer of this home (the
   *  New task card's Where + Who), read there (runner.nativeOn). */
  nativeOn?: (harness: string, kind: "commands" | "skills", device: string, cwd: string) => Promise<NativeEntry[] | undefined>;
  /** #386: the home computer's name, and a worker's by its id, for the words a carried skill says. */
  homeName?: () => string | undefined;
  deviceName?: (device: string) => string | undefined;
  /** #386: a SKILL.md on the home, read to be carried (default: the home's own disk). */
  readSkill?: (path: string) => { md: string; total: number; scripts: boolean; files?: boolean } | undefined;
  /** D1088: whether a home skill's whole folder can go with a task's words (default: skillShippable). */
  shippable?: (path: string) => boolean;
}

export { folderHolds, readSkillHere } from "@ducter/runner/src/skill-ship.ts";

/** Whether a skill's folder holds anything that runs (folderHolds). */
export function holdsScripts(dir: string): boolean {
  return folderHolds(dir).scripts;
}

/** One / answer. `pending`: the agent's own catalog is still being read; the full answer follows
 *  through `later` (D782). */
export interface SlashAnswer {
  entries: SlashEntry[];
  harness?: string;
  device?: string;
  pending?: true;
}

export interface Mentions {
  find(q: string, taskId?: string): Promise<MentionItem[]>;
  /** D782: answers at once with what the home knows (the last catalog read, kept across
   *  restarts; the live session's announced commands; the agent's own skill group), never waiting
   *  on a cold read past `graceMs`; when a read is still going it says `pending` and calls `later`
   *  once with the full answer. */
  slash(taskId?: string, later?: (r: SlashAnswer) => void): Promise<SlashAnswer>;
  /** #295: the / list for a New task's chosen computer and agent (mentions.md): its skills as
   *  references only — the words become a brief, so no native command could ever run. */
  slashFor(o: { harness: string; device?: string; cwd?: string }, later?: (r: SlashAnswer) => void): Promise<SlashAnswer>;
  resolve(refs: Ref[], o?: { forTask?: string }): Promise<HeldRef[]>;
  /** #386: the words a task on `device` (undefined: the home) is sent, each skill reference's
   *  SKILL.md made readable there: its own path when that computer lists the skill, else the
   *  home's text carried in the words, never a path that computer can't read. */
  carry(text: string, device?: { id: string; name: string }): string;
}

const ACTIVE = new Set(["queued", "working", "needs_you", "blocked", "done_claimed"]);

/** A task's state in a word the model reads (never shown). */
const STATE: Record<string, string> = { queued: "queued", working: "working", needs_you: "waiting for the person", blocked: "blocked", done_claimed: "done, unchecked", done: "done", failed: "didn't work", dropped: "dropped" };

/** Ducter's own entries in the partner's / list, in order. Worded by the client (slash.<name>). */
export const PARTNER_ACTIONS: SlashEntry[] = [
  { name: "new", group: "ducter", run: "new_task" },
  { name: "keep", group: "ducter", ref: { kind: "action", id: "keep", label: "keep" } },
  { name: "remind", group: "ducter", ref: { kind: "action", id: "remind", label: "remind" } },
  { name: "handover", group: "ducter", run: "handover" },
  { name: "find", group: "ducter", run: "find" },
];

/** Ducter's own entries in a task's / list. */
export const TASK_ACTIONS: SlashEntry[] = [
  { name: "pause", group: "task", run: "pause" },
  { name: "switch", group: "task", run: "switch" },
  { name: "fork", group: "task", run: "fork" },
];

const clip = (s: string | undefined, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const prLabel = (pr: string) => {
  const m = /([^/]+)#(\d+)$/.exec(pr);
  return m ? `${m[1]}#${m[2]}` : pr;
};

/**
 * The / entries for a task's agent: its fixed ones (Ducter's /model and /effort, /compact where it
 * reaches the agent), then what its catalogs list in the task's place, minus the hidden ones.
 * Skills listed as commands (Claude Code) stay commands; skills of their own are written in the
 * agent's form (Codex $name, pi /skill:name). #295: an agent with no verified skill form (a skill
 * reference) lists its skills as references instead: a chip that carries the skill's name,
 * description and SKILL.md path for the task to read — never dressed up as a command.
 * Exported for the tests.
 */
export function nativeEntries(harness: string, found?: { commands?: NativeEntry[]; skills?: NativeEntry[]; live?: true }): SlashEntry[] {
  // D769 (#295's remainder): an ACP plugin agent has no registry facts; what it announced
  // itself in this session (available_commands_update) is its whole list: no fixed ones (Ducter's
  // /model and /effort don't reach it), no skills (no verified form).
  const facts = HARNESS_FACTS[harness as HarnessId]?.nativeCommands.value ?? (found?.live ? { fixed: [] as string[], hidden: [] as string[], skillForm: undefined, discover: [] as string[] } : undefined);
  if (!facts) return [];
  const hidden = new Set(facts.hidden);
  const out: SlashEntry[] = [];
  const seen = new Set<string>();
  const add = (e: SlashEntry) => {
    if (seen.has(e.name) || hidden.has(e.name) || e.name.startsWith("_")) return;
    seen.add(e.name);
    out.push(e);
  };
  for (const name of facts.fixed) add({ name, group: "native", insert: `/${name} `, source: "builtin" });
  for (const c of found?.commands ?? []) {
    if (c.userInvocable === false || !/^[\w:.-]+$/.test(c.name)) continue;
    add({ name: c.name, group: "native", insert: `/${c.name} `, ...(c.description ? { about: clip(c.description, 140) } : {}), ...(c.source ? { source: c.source } : {}) });
  }
  if (facts.skillForm)
    for (const s of found?.skills ?? []) {
      if (s.userInvocable === false || s.enabled === false || !/^[\w:.-]+$/.test(s.name)) continue;
      const form = facts.skillForm.replace("{name}", s.name);
      // #295: a verified native form is a command the agent runs ($name, /skill:name): it stands
      // under {agent}'s commands, as Claude Code's commands do, never under the references.
      add({ name: form.replace(/^[/$]/, ""), group: "native", insert: `${form} `, ...(s.description ? { about: clip(s.description, 140) } : {}), ...(s.source ? { source: s.source } : {}) });
    }
  // #295: no verified form of its own: the skill is a reference the task reads (SKILL.md at path).
  // userInvocable false is the agent saying "not runnable by name", which is exactly why it comes
  // as a reference; a disabled skill is never offered.
  else if (facts.discover.includes("skills"))
    for (const s of found?.skills ?? []) {
      if (s.enabled === false || !/^[\w:.-]+$/.test(s.name)) continue;
      add({ name: s.name, group: "skills", ...(s.description ? { about: clip(s.description, 140) } : {}), ...(s.source ? { source: s.source } : {}), ref: { kind: "skill", id: s.name, label: s.name } });
    }
  return out;
}

/**
 * #295: a New task's / list: the chosen agent's skills as references only. A New task's words become
 * its brief, so a native command typed there would reach the agent as plain words — D534's bar
 * keeps it out; a skill reference carries the skill's name, description and SKILL.md path instead.
 * Exported for the tests.
 */
export function skillRefEntries(found?: { skills?: NativeEntry[] }): SlashEntry[] {
  const out: SlashEntry[] = [];
  const seen = new Set<string>();
  for (const s of found?.skills ?? []) {
    if (s.enabled === false || seen.has(s.name) || !/^[\w:.-]+$/.test(s.name)) continue;
    seen.add(s.name);
    out.push({ name: s.name, group: "skills", ...(s.description ? { about: clip(s.description, 140) } : {}), ...(s.source ? { source: s.source } : {}), ref: { kind: "skill", id: s.name, label: s.name } });
  }
  return out;
}

/** #295: what wins when the same skill is listed in two places: project, then user, then a
 *  plugin (managed), then the agent's builtin, then what didn't say. */
const SCOPE_RANK: Record<string, number> = { project: 0, user: 1, managed: 2, builtin: 3, other: 4 };

/**
 * #295: a skill's SKILL.md path as the file it points at, following symlinks anywhere in the path
 * (a skill manager may project skills that way), with a cycle guard: a chain that loops, or one
 * longer than `max` links, keeps the last path reached. Never touches a path on another computer
 * (the home list only; the core is the home).
 */
export function followLinksSafe(path: string, max = 64): string {
  let cur = path;
  const seen = new Set<string>();
  for (let i = 0; i < max; i++) {
    if (seen.has(cur)) return cur; // a cycle: keep the path we were at
    seen.add(cur);
    try {
      const next = realpathSync(cur);
      if (next === cur) return cur;
      cur = next;
    } catch {
      return cur;
    }
  }
  return cur;
}

/**
 * #295: the person's skills as their tasks see them, merged across the harnesses this home really
 * has: one row per canonical name (case-folded), the higher-precedence copy winning (project > user
 * > plugin/managed > builtin > other; a tie keeps the earlier list, so the order is deterministic),
 * and a symlinked SKILL.md followed (with a cycle guard) so one file under two roots is one skill.
 * Disabled rows are dropped. Exported for the tests.
 */
export function mergeSkills(groups: { harness: string; entries: NativeEntry[] }[]): NativeEntry[] {
  const byName = new Map<string, NativeEntry>();
  for (const g of groups) {
    for (const e of g.entries) {
      if (e.enabled === false || !/^[\w:.-]+$/.test(e.name)) continue;
      const key = e.name.trim().toLowerCase();
      const had = byName.get(key);
      if (!had) {
        byName.set(key, e);
        continue;
      }
      if ((SCOPE_RANK[e.scope ?? "other"] ?? 4) < (SCOPE_RANK[had.scope ?? "other"] ?? 4)) byName.set(key, e);
    }
  }
  return [...byName.values()].map((e) => (e.path ? { ...e, path: followLinksSafe(e.path) } : e));
}

export function createMentions(src: MentionSources): Mentions {
  type NativeHit = { harness: string; commands?: NativeEntry[]; skills?: NativeEntry[]; partial?: true; live?: true };
  type Group = { harness: string; entries: NativeEntry[] };
  // #295: keyed by (task, agent, computer) — a /switch to another agent or computer is a new
  // entry at once; and an answer that couldn't be read (a worker away, the place not provisioned
  // yet) is never kept, so the next / asks again. D782: an old entry is still shown at once
  // (stale-while-revalidate) while a fresh read runs in the background; and the entries are kept
  // across restarts (src.store), so a / after a restart is as quick as the one before it.
  const nativeCache = new Map<string, { at: number; v: NativeHit }>();
  const nativeOnCache = new Map<string, { at: number; v: { skills?: NativeEntry[] } }>();
  let home: { at: number; list: NativeEntry[]; groups?: Group[] } | undefined;
  /** When the home's skills were last asked for (a failed read waits FRESH too). */
  let homeAsked = 0;
  const FRESH = 5 * 60_000;
  const GRACE = src.graceMs ?? 250;
  /** How many tasks' catalogs are kept on disk (the newest). */
  const KEEP = 40;

  const load = (): void => {
    try {
      const d = src.store?.load() as { v?: number; tasks?: Record<string, { at: number; v: NativeHit }>; on?: Record<string, { at: number; v: { skills?: NativeEntry[] } }>; home?: { at: number; list: NativeEntry[]; groups?: Group[] } } | undefined;
      if (!d || d.v !== 1) return;
      for (const [k, x] of Object.entries(d.tasks ?? {})) if (x?.v?.harness && typeof x.at === "number") nativeCache.set(k, x);
      for (const [k, x] of Object.entries(d.on ?? {})) if (x?.v && typeof x.at === "number") nativeOnCache.set(k, x);
      if (d.home && Array.isArray(d.home.list) && typeof d.home.at === "number") home = d.home;
    } catch {
      /* a cache that can't be read is an empty one: the next / reads again */
    }
  };
  load();
  const persist = (): void => {
    if (!src.store) return;
    const newest = <T extends { at: number }>(m: Map<string, T>) => Object.fromEntries([...m].sort((a, b) => b[1].at - a[1].at).slice(0, KEEP));
    try {
      src.store.save({ v: 1, tasks: newest(nativeCache), on: newest(nativeOnCache), ...(home ? { home } : {}) });
    } catch {
      /* kept in memory still */
    }
  };

  /** One read per key at a time: a second / while it runs waits on the same read. */
  const inflight = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, run: () => Promise<T>): Promise<T> => {
    let p = inflight.get(key) as Promise<T> | undefined;
    if (!p) {
      p = run().finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    return p;
  };
  /** The read's answer if it lands within the grace, else undefined (it keeps going). */
  const within = async <T>(p: Promise<T>): Promise<{ v: T } | undefined> => {
    let stop = () => {};
    const r = await Promise.race([
      p.then((v) => ({ v })),
      new Promise<undefined>((ok) => {
        const timer = setTimeout(ok, GRACE);
        stop = () => clearTimeout(timer);
      }),
    ]);
    stop();
    return r;
  };

  /** Rows that can only belong to the folder they were read in (a project's own skills and
   *  commands): never carried over to another folder's list. Claude Code labels a project command's
   *  description "(project)"; a skill says its scope. */
  const ofFolder = (e: NativeEntry) => e.scope === "project" || /\(project\)$/.test(e.description ?? "");
  const userOnly = <T extends { commands?: NativeEntry[]; skills?: NativeEntry[] }>(v: T): T => ({ ...v, ...(v.commands ? { commands: v.commands.filter((e) => !ofFolder(e)) } : {}), ...(v.skills ? { skills: v.skills.filter((e) => !ofFolder(e)) } : {}) });

  /** The agent's own skill group from the home's list, in the shape its catalog takes: an agent
   *  that lists its skills as commands (Claude Code) gets them as commands. Home only. */
  const seedOf = (harness: string, device: string): NativeHit | undefined => {
    if (device) return undefined;
    const g = home?.groups?.find((x) => x.harness === harness);
    if (!g?.entries.length) return undefined;
    const facts = HARNESS_FACTS[harness as HarnessId]?.nativeCommands.value;
    if (!facts) return undefined;
    const asCommands = facts.discover.includes("commands") && !facts.discover.includes("skills") && !facts.skillForm;
    return userOnly(asCommands ? { harness, commands: g.entries } : { harness, skills: g.entries });
  };
  /** What another task of the same agent on the same computer last read, its folder's own rows
   *  left out: the person's commands and skills are the same in every folder. */
  const similarOf = (harness: string, device: string): NativeHit | undefined => {
    let best: { at: number; v: NativeHit } | undefined;
    for (const [k, x] of nativeCache) {
      const [, h, d] = k.split("\u0000");
      if (h === harness && d === device && (!best || x.at > best.at)) best = x;
    }
    return best ? userOnly(best.v) : undefined;
  };
  /** The live session's announced names over the best catalog known: every announced name is
   *  offered (a skill added since the last read included), with the catalog's description. */
  const withLive = (live: { harness: string; commands?: NativeEntry[] } | undefined, base: NativeHit | undefined): NativeHit | undefined => {
    if (!live?.commands?.length) return base;
    const by = new Map((base?.commands ?? []).map((e) => [e.name, e]));
    const seen = new Set<string>();
    const commands: NativeEntry[] = [];
    for (const e of [...live.commands.map((c) => by.get(c.name) ?? c), ...(base?.commands ?? [])]) if (!seen.has(e.name)) seen.add(e.name), commands.push(e);
    return { ...(base ?? {}), harness: live.harness, commands };
  };

  /** The home's own skills (the partner's / list), read once per FRESH in the background. */
  const readHome = (): Promise<void> =>
    once("home", async () => {
      homeAsked = Date.now();
      if (src.skillGroups) {
        const groups = await src.skillGroups().catch(() => undefined);
        if (groups) home = { at: Date.now(), list: mergeSkills(groups), groups };
      } else if (src.skills) {
        const list = await src.skills().catch(() => undefined);
        if (list) home = { at: Date.now(), list };
      }
      if (home) persist();
    });

  /** The computer of a place as a key: the home is "" (a worker's id, or its name, stays). */
  const keyDevice = (place: TaskCard["place"] | undefined): string => {
    const d = (place as { device?: string } | undefined)?.device?.trim();
    return d && d !== "local" ? d : "";
  };

  /** The skill one ref names, from where the person could have picked it: this task's catalog
   *  (its key, whatever agent or computer it is on now), the person's home list, or a New task's
   *  chosen computer's catalog. Its description and SKILL.md path ride with the reference. */
  const skillEntryFor = (name: string, forTask?: string): NativeEntry | undefined => {
    if (forTask) {
      for (const [key, hit] of nativeCache) {
        if (key.startsWith(`${forTask}\u0000`) && hit.v) {
          const s = hit.v.skills?.find((x) => x.name === name);
          if (s) return s;
        }
      }
      return undefined;
    }
    return home?.list.find((x) => x.name === name) ?? [...nativeOnCache.values()].map((h) => h.v.skills).flat().find((x) => x?.name === name);
  };

  const mine = (c: { persona?: string }) => !c.persona || c.persona === src.persona();

  /** D1226: what the lists call it, with what it is to that work: no two rows are the same words. */
  const calledWhat = (c: TaskCard) => nameSaid(c, src.lang?.() ?? "en");

  function taskItem(c: TaskCard): MentionItem {
    return { kind: "task", id: c.taskId, label: labelOf(calledWhat(c)), sub: c.project || undefined, attention: c.attention };
  }

  return {
    async find(q, taskId) {
      const live = src
        .tasks()
        .filter((c) => mine(c) && c.taskId !== taskId && c.attention !== "dropped")
        .sort((a, b) => Number(ACTIVE.has(b.attention)) - Number(ACTIVE.has(a.attention)) || b.updatedAt.localeCompare(a.updatedAt));
      const tasks = rank(live, q, (c) => calledWhat(c), (c) => `${c.title} ${c.project} ${c.place.kind === "repo" ? (c.place.branch ?? "") : ""}`).map(taskItem);
      // Earlier ones from the Past index, by what anyone said (only with words: the list starts with what's on hand).
      if (q.trim() && src.past)
        for (const p of src.past(q, MENTION_ROWS)) {
          if (p.taskId === taskId || tasks.some((x) => x.id === p.taskId)) continue;
          tasks.push({ kind: "task", id: p.taskId, label: labelOf(p.title), sub: p.project || undefined, attention: p.attention });
        }
      const keeps = rank((src.keeps?.() ?? []).filter((k) => mine(k) && k.life !== "stopped"), q, (k) => k.title).map((k): MentionItem => ({ kind: "keep", id: k.id, label: labelOf(k.title) }));
      const partners = rank((src.partners?.() ?? []).filter((p) => p.id !== src.persona()), q, (p) => p.name, (p) => p.about ?? "").map((p): MentionItem => ({ kind: "partner", id: p.id, label: labelOf(p.name), ...(p.about ? { sub: clip(p.about, 40) } : {}) }));
      // PRs and issues Ducter knows: the ones its tasks opened or work on.
      const code: MentionItem[] = [];
      for (const c of src.tasks().filter(mine)) {
        for (const pr of c.prs ?? []) if (!code.some((x) => x.id === pr.url)) code.push({ kind: "pr", id: pr.url, label: prLabel(pr.pr), sub: clip(calledWhat(c), 40), attention: pr.state });
        if (c.source?.kind === "github" && c.source.url && !code.some((x) => x.id === c.source!.url))
          code.push({ kind: c.source.pr ? "pr" : "issue", id: c.source.url, label: labelOf(`${c.source.label} ${c.source.title}`), sub: c.source.where, ...(c.source.state ? { attention: c.source.state } : {}) });
      }
      const codeHits = rank(code, q, (x) => x.label, (x) => x.sub ?? "");
      let files: MentionItem[] = [];
      if (taskId && src.files && q.trim()) files = (await src.files(taskId, q).catch(() => [])).map((p) => ({ kind: "file" as const, id: p, label: labelOf(p.slice(p.lastIndexOf("/") + 1)), sub: p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : undefined }));
      return [...tasks.slice(0, MENTION_ROWS), ...files.slice(0, MENTION_ROWS), ...keeps.slice(0, 3), ...partners.slice(0, 3), ...codeHits.slice(0, 4)];
    },

    async slash(taskId, later) {
      if (!taskId) {
        const partner = (pending?: true): SlashAnswer => {
          const skills = (home?.list ?? [])
            .filter((s) => s.userInvocable !== false && s.enabled !== false && /^[\w:.-]+$/.test(s.name))
            // The person's own first, then what the agent brings.
            .sort((a, b) => Number(/built/.test(a.source ?? "")) - Number(/built/.test(b.source ?? "")))
            .map((s): SlashEntry => ({ name: s.name, group: "skills", ...(s.description ? { about: clip(s.description, 140) } : {}), ...(s.source ? { source: s.source } : {}), ref: { kind: "skill", id: s.name, label: s.name } }));
          return { entries: [...PARTNER_ACTIONS, ...skills], ...(pending ? { pending } : {}) };
        };
        // A read that failed waits FRESH too before the next try; the old list stays meanwhile.
        if ((!src.skills && !src.skillGroups) || Date.now() - Math.max(home?.at ?? 0, homeAsked) < FRESH) return partner();
        const p = readHome();
        if (await within(p)) return partner();
        if (later) void p.then(() => later(partner()));
        return partner(true);
      }
      const card = src.task(taskId);
      const harness = card?.harness ?? "";
      const device = keyDevice(card?.place);
      const key = `${taskId}\u0000${harness}\u0000${device}`;
      const busy = card && ACTIVE.has(card.attention) && card.attention !== "done_claimed";
      const acts = TASK_ACTIONS.filter((a) => a.run !== "pause" || busy || src.waits?.(taskId));
      // What is known now: this task's last catalog (however old), else another task's of the same
      // agent on the same computer, else the agent's own skills from the home's list; with what the
      // live session announced itself laid over it.
      const known = (): NativeHit | undefined => withLive(src.announced?.(taskId), nativeCache.get(key)?.v ?? similarOf(harness, device) ?? seedOf(harness, device));
      const answer = (v: NativeHit | undefined, pending?: true): SlashAnswer => ({ entries: [...nativeEntries(v?.harness ?? harness, v), ...acts], harness: v?.harness ?? harness, device, ...(pending ? { pending } : {}) });
      const kept = nativeCache.get(key);
      if ((kept && Date.now() - kept.at < FRESH) || !src.native) return answer(known());
      // Nothing known for this agent at all yet: the home's skill groups give a first list next time.
      if (!kept && !home && !homeAsked && (src.skillGroups || src.skills) && !similarOf(harness, device)) void readHome();
      const p = once(`t\u0000${key}`, async () => {
        const found = await src.native!(taskId).catch(() => undefined);
        // #295: a partial answer (the place isn't provisioned, the computer is away) is shown for
        // this / but never kept: it would go stale the moment the place lands or the computer returns.
        // An ACP agent's own announcement is live (it may change mid-session): read each time, never kept.
        if (found && !found.partial && !found.live) {
          nativeCache.set(key, { at: Date.now(), v: found });
          persist();
        }
        return found;
      });
      // An ACP agent's live announcement is the whole list; anything else lands in the cache.
      const settled = (found: NativeHit | undefined) => answer(found?.live ? found : known());
      const quick = await within(p);
      if (quick) return settled(quick.v);
      if (later) void p.then((found) => later(settled(found)));
      return answer(known(), true);
    },

    async slashFor(o, later) {
      const harness = o.harness;
      const device = o.device && o.device !== "local" ? o.device : "";
      const cwd = o.cwd?.trim() || undefined;
      if (!harness) return { entries: [], harness, device };
      const key = `new\u0000${harness}\u0000${device}\u0000${cwd ?? ""}`;
      const known = (): { skills?: NativeEntry[] } | undefined => {
        const hit = nativeOnCache.get(key)?.v;
        if (hit) return hit;
        // Another folder's read on the same computer and agent, its folder's own skills left out;
        // else the agent's own group from the home's list.
        let best: { at: number; v: { skills?: NativeEntry[] } } | undefined;
        for (const [k, x] of nativeOnCache) {
          const [, h, d] = k.split("\u0000");
          if (h === harness && d === device && (!best || x.at > best.at)) best = x;
        }
        if (best) return userOnly(best.v);
        const g = device ? undefined : home?.groups?.find((x) => x.harness === harness);
        return g ? userOnly({ skills: g.entries }) : undefined;
      };
      const answer = (pending?: true): SlashAnswer => ({ entries: skillRefEntries(known()), harness, device, ...(pending ? { pending } : {}) });
      const kept = nativeOnCache.get(key);
      if ((kept && Date.now() - kept.at < FRESH) || !src.nativeOn) return answer();
      // #295: a worker away or a folder that can't be read yet says undefined and is never kept:
      // the person's / asks again (and a Where or Who change is a new key at once). No folder
      // picked: the agent's user skills still answer from that computer's home (nativeOn).
      const p = once(key, async () => {
        const skills = await src.nativeOn!(harness, "skills", device, cwd ?? "").catch(() => undefined);
        if (skills) {
          nativeOnCache.set(key, { at: Date.now(), v: { skills } });
          persist();
        }
      });
      if (await within(p)) return answer();
      if (later) void p.then(() => later(answer()));
      return answer(true);
    },

    async resolve(refs, o = {}) {
      const out: HeldRef[] = [];
      for (const r of refs) {
        switch (r.kind) {
          case "task": {
            const c = src.task(r.id);
            const p = c ? undefined : src.pastItem?.(r.id);
            if (!c && !p) {
              out.push({ ...r, missing: true });
              break;
            }
            const title = c?.title ?? p!.title;
            const state = STATE[c?.attention ?? p!.attention] ?? (c?.attention ?? p!.attention);
            const report = c?.lastReport?.summary ?? src.pastReport?.(r.id) ?? p?.outcome;
            const lines: string[] = [`Its title: ${clip(title, 120)}.`];
            if (report) lines.push(`Its latest report: ${clip(report, 900)}`);
            const place = c?.place;
            if (place?.kind === "repo") lines.push(`Its code: branch ${place.branch ?? "(none yet)"} off ${place.baseBranch ?? "its base"} in ${place.worktree ?? place.repoPath}${c?.changes ? `, ${c.changes.files ?? "?"} files +${c.changes.adds ?? 0} -${c.changes.dels ?? 0}` : ""}.`);
            else if (place?.kind === "folder") lines.push(`Its folder: ${place.path}.`);
            for (const pr of c?.prs ?? []) lines.push(`Its PR: ${pr.url} (${pr.state}).`);
            // Inside another task: what it changed, file by file, so that task can read or reuse it.
            if (o.forTask && c && src.changes) {
              const files = await src.changes(c.taskId).catch(() => undefined);
              if (files?.length) lines.push(`What it changed (${files.length} files): ${files.slice(0, 30).map((f) => `${f.path}${f.adds != null ? ` +${f.adds}` : ""}${f.dels != null ? ` -${f.dels}` : ""}`).join(", ")}${files.length > 30 ? ", …" : ""}. Read its full diff in its working copy with git when you need it.`);
            }
            out.push({ ...r, label: r.label, state, about: lines.join("\n") });
            break;
          }
          case "keep": {
            const k = src.keep?.(r.id);
            out.push(k ? { ...r, state: k.life, ...(k.say ? { about: clip(k.say, 600) } : {}) } : { ...r, missing: true });
            break;
          }
          case "partner": {
            const p = src.partners?.().find((x) => x.id === r.id);
            out.push(p ? { ...r, ...(p.about ? { about: `What it looks after: ${clip(p.about, 200)}` } : {}) } : { ...r, missing: true });
            break;
          }
          case "pr":
          case "issue": {
            const owner = src.tasks().find((c) => c.prs?.some((x) => x.url === r.id) || c.source?.url === r.id);
            const pr = owner?.prs?.find((x) => x.url === r.id);
            out.push({ ...r, url: r.id, ...(pr ? { state: pr.state } : owner?.source?.state ? { state: owner.source.state } : {}), ...(owner ? { about: `Ducter's task on it: "${clip(owner.title, 80)}" (${owner.taskId}).` } : {}) });
            break;
          }
          case "file":
            out.push({ ...r, about: `Path in the task's place: ${r.id}` });
            break;
          case "skill": {
            // #295: what the task reads: the skill's description, and its SKILL.md path on the
            // computer the task runs on (a task's own catalog, the home's list, or a New task's
            // chosen computer's), so the reference is a skill to read, never a pretend command.
            const s = skillEntryFor(r.id, o.forTask);
            out.push({ ...r, ...(s?.description ? { about: clip(s.description, 300) } : {}), ...(s?.path ? { path: s.path } : {}) });
            break;
          }
          case "action":
            out.push({ ...r });
            break;
        }
      }
      return out;
    },

    carry(text, device) {
      const here = device ? [device.id, device.name].filter(Boolean) : [""];
      const on = (d: string) => here.includes(d);
      // Every skill a catalog this home has read lists, by the computer it was read on ("" the home).
      const listed: { d: string; e: NativeEntry }[] = [];
      for (const e of home?.list ?? []) listed.push({ d: "", e });
      for (const [k, x] of nativeOnCache) for (const e of x.v.skills ?? []) listed.push({ d: k.split("\u0000")[2] ?? "", e });
      for (const [k, x] of nativeCache) for (const e of [...(x.v.skills ?? []), ...(x.v.commands ?? [])]) listed.push({ d: k.split("\u0000")[2] ?? "", e });
      const nameOf = (d: string) => (d ? (src.deviceName?.(d) ?? d) : (src.homeName?.() ?? "the home computer"));
      return carrySkills(text, (name, path): SkillCarry | undefined => {
        // The task's own computer lists this very path: read there as it is.
        if (listed.some((x) => on(x.d) && x.e.path === path)) return undefined;
        const from = listed.find((x) => x.e.path === path);
        // D1088: the home's own skill, for a task elsewhere: the home's copy is the one the person
        // picked, so its whole folder goes with the words (never a worker's older copy of the same name).
        if (from && !from.d && device && (src.shippable ?? skillShippable)(path)) return { ship: path, from: nameOf("") };
        const own = listed.find((x) => on(x.d) && x.e.name === name && x.e.path);
        if (own && (!from || from.d)) return { path: own.e.path! };
        // Read nowhere this home knows: left as it was written.
        if (!from) return undefined;
        // Read on the home, the task elsewhere, its folder too big to go: its text comes with the words.
        if (!from.d) {
          const s = (src.readSkill ?? readSkillHere)(path);
          return s ? { md: s.md, from: nameOf(""), ...(s.total > s.md.length ? { total: s.total } : {}), ...(s.scripts ? { scripts: true } : {}), ...(s.files ? { files: true } : {}) } : { away: nameOf("") };
        }
        return { away: nameOf(from.d) };
      });
    },
  };
}
