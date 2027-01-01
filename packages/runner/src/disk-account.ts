// D1303: the home's account of each computer's disk: what Ducter takes there, what of it goes by itself and when, and for the
// rest why it stays and since when. It reads what the sweeps read and measures nothing of its own but the home's Log and media.
// It also carries a finished task's leftovers from "written down" to "gone" (left-over.ts decides, left-tidy.ts removes), and
// brings what has stayed a week before whoever can do something: the task itself, else the partner, once a week per computer.
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LogEvent } from "@ducter/protocol";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { tidySize, type DiskAccount, type DiskStay, type TidyRow } from "@ducter/protocol/src/tidy.ts";
import { type CopiesTidied, sh } from "./copy-tidy.ts";
import { type Asked, endsAtFolder, readNames, type Visits } from "./left-over.ts";
import { LEFT_OVER_MS, type LeftBox, type LeftFile, type LeftTidied } from "./left-tidy.ts";
import type { PlaceOps } from "./remote.ts";
import type { ScratchSize } from "./scratch-size.ts";
import type { TaskFolder } from "./work-elsewhere.ts";
import { PLAN_MS, type Went } from "./tidy-book.ts";

const GB = 1024 ** 3;
const DAY = 24 * 3600_000;
/** What has stayed this long comes before whoever can do something, when it adds up to this much. */
export const STAYS_MS = 7 * DAY;
const WORTH = GB;
/** One folder that keeps a computer from clearing anything isn't given a week. */
export const STOPS_MS = DAY;
/** Two computers' clocks are never quite the same. */
const SKEW_MS = 10 * 60_000;
/** How many files one pass asks about: the rest have the next one. */
const ASKED = 400;
/** A finished task's worktree that stays for these is somebody's to look at; the others end by themselves. */
const STUCK = ["uncommitted", "unpushed", "other_branch", "mid_operation", "cant_tell"];

interface State {
  /** Files long over: how far the Log was read for each, and whether it was named. Of one that isn't, `sig`: another in its place is read for anew. */
  files: Record<string, { sig: string; upto: number; named?: true }>;
  /** Containers a computer named, by computer and id. */
  boxes: Record<string, { upto: number; named?: true }>;
  visits: Visits;
  /** What went and is in the Log. */
  heard: string[];
  told: Record<string, number>;
  said: Record<string, string>;
  /** Folders the person was asked to hand back, by computer and path. */
  named?: string[];
  last: Record<string, DiskAccount>;
}
export interface DiskBooksDeps {
  dataDir?: string;
  log: LogStore;
  now: () => number;
  /** It is finished a week ago, and nothing holds it. */
  over: (task: string) => boolean;
  /** Every task long over on this computer, for its containers; whether one is still going; when it ended, if this home knows it. */
  ended: (device: string) => string[];
  going: (task: string) => boolean;
  endedAt: (task: string) => number | undefined;
  /** Up to this event the Log may be an older copy of one that went on (a backup put back): what was said of its tasks since is lost. 0: it is not. */
  lostUpTo?: () => number;
  /** Into the task's stream, and to the task itself if it is at work. */
  went: (g: Went, computer: string) => void;
}

export function createDiskBooks(d: DiskBooksDeps) {
  const path = d.dataDir ? join(d.dataDir, "disk-account.json") : undefined;
  let st: State = { files: {}, boxes: {}, visits: { upto: 1, by: {} }, heard: [], told: {}, said: {}, last: {} };
  try {
    if (path && existsSync(path)) st = { ...st, ...(JSON.parse(readFileSync(path, "utf8")) as Partial<State>) };
  } catch {}
  const save = () => {
    if (!path) return;
    try {
      writeFileSync(`${path}.tmp`, JSON.stringify(st), { mode: 0o600 });
      renameSync(`${path}.tmp`, path);
    } catch {}
  };
  const size = tidySize;

  /** The containers each computer named last: asked about in the Log by the next pass. */
  const listed = new Map<string, LeftBox[]>();
  /** One pass over a computer's leftovers. `plan`: it only says what would go; `off`: nothing at all. */
  async function left(device: string, name: string, ops: Pick<PlaceOps, "leftTidy">, list: ScratchSize[], mode: "on" | "plan" | "off"): Promise<LeftTidied | undefined> {
    if (mode === "off") return undefined;
    const all = list.filter((s) => s.big.length && d.over(s.task)).flatMap((s) => s.big.map((f): LeftFile => ({ task: s.task, ...f }))).filter((f) => f.idleMs >= LEFT_OVER_MS && f.ino !== undefined);
    const key = (f: LeftFile) => `${device}|${f.task}/${f.path}`;
    const sig = (f: LeftFile) => `${f.ino}|${f.size}|${f.mtimeMs}|${Bun.hash((f.beside ?? []).join("/")).toString(36)}`; // another name beside it is asked about from the start
    const here = new Set(all.map(key));
    for (const k of Object.keys(st.files)) if (k.startsWith(`${device}|`) && !here.has(k)) delete st.files[k];
    /** Nothing before its task began can name what is the task's. */
    const began = new Map<string, LogEvent | undefined>();
    const start = (task: string) => (began.has(task) ? began : began.set(task, d.log.read({ stream: `task:${task}`, fromSeq: 1, limit: 1 })[0])).get(task);
    const was = (f: LeftFile) => st.files[key(f)];
    const asked = all.sort((a, b) => b.bytes - a.bytes).filter((f) => !was(f)?.named).slice(0, ASKED);
    const files = asked.map((f) => ({ f, t: { task: f.task, name: f.path, beside: f.beside, upto: was(f)?.sig === sig(f) ? was(f)!.upto : (start(f.task)?.seq ?? 1) } as Asked }));
    const boxes = (listed.get(device) ?? []).map((b) => ({ b, t: { task: b.task, name: b.name, id: b.id, ...(st.boxes[`${device}|${b.id}`] ?? { upto: start(b.task)?.seq ?? 1 }) } as Asked }));
    const read = await readNames(d.log, [...files, ...boxes].map((x) => x.t), st.visits, (task) => d.endedAt(task) !== undefined).catch(() => false);
    for (const { f, t } of files) st.files[key(f)] = { sig: sig(f), upto: t.upto, ...(t.named ? { named: true as const } : {}) };
    for (const { b, t } of boxes) st.boxes[`${device}|${b.id}`] = { upto: t.upto, ...(t.named ? { named: true as const } : {}) };
    const closed = new Map<string, boolean>();
    /** It went on after the last this Log knows of it: a file of its is newer than its end. Or it may have, and nothing says so. What it said then, and named, is lost. */
    const wentOn = (task: string) => {
      const ended = d.endedAt(task);
      const upTo = d.lostUpTo?.() ?? 0;
      return ended === undefined || (upTo > 0 && (start(task)?.seq ?? 0) <= upTo) || list.some((s) => s.task === task && s.big.some((f) => Math.max(f.mtimeMs, f.newest ?? 0) > ended + SKEW_MS));
    };
    /** Its last words name a folder, or an agent still at it was in its scratch. Reading took time: a task that went on meanwhile keeps everything. */
    const whole = (task: string) => closed.get(task) ?? (closed.set(task, !read || !d.over(task) || wentOn(task) || endsAtFolder(d.log, task) || (st.visits.by[task] ?? []).some(d.going)), closed.get(task)!);
    const folder = (f: LeftFile) => `${f.task}/${f.path.slice(0, f.path.lastIndexOf("/") + 1)}`;
    /** One that is named keeps every one in its folder, and so does a folder too full to ask about. */
    const shared = new Set(all.filter((f) => was(f)?.named || !f.beside).map(folder));
    const may = files.filter(({ f, t }) => !t.named && !shared.has(folder(f)) && !whole(f.task)).map(({ f: { beside: _, ...f } }) => f);
    /** Made while its task was at work: its label says whose it is, and this that it can be. */
    const inLife = (b: LeftBox) => ((at, from, to) => !!from && to !== undefined && at >= Date.parse(from.ts) - SKEW_MS && at <= to + SKEW_MS)(Date.parse(b.created), start(b.task), d.endedAt(b.task));
    const mayBoxes = boxes.filter(({ b, t }) => !t.named && !whole(b.task) && inLife(b)).map((x) => x.b.id);
    save();
    const keptBytes = all.reduce((n, f) => n + f.bytes, 0) - may.reduce((n, f) => n + f.bytes, 0);
    if (all.length) console.warn(`[tidy] ${name}: ${all.length} big files of tasks long over (${size(all.reduce((n, f) => n + f.bytes, 0))}); ${all.length - may.length} stay, since something names them or their folder (${size(keptBytes)})`);
    if (mode === "plan") {
      if (may.length) console.warn(`[tidy] ${name}: ${may.length} of them would go (${size(may.reduce((n, f) => n + f.bytes, 0))})`);
      const r = await ops.leftTidy({ files: [], ended: d.ended(device), plan: true }).catch(() => undefined);
      for (const b of r?.boxes ?? []) console.warn(`[tidy] ${name}: container ${b.name} of ${b.task} would go (${size(b.bytes)})`);
      return undefined;
    }
    const r = await ops.leftTidy({ files: may, ended: d.ended(device), boxes: mayBoxes }).catch(() => undefined);
    if (!r) return undefined;
    listed.set(device, r.boxes);
    for (const k of Object.keys(st.boxes)) if (k.startsWith(`${device}|`) && !r.boxes.some((b) => k === `${device}|${b.id}`)) delete st.boxes[k];
    for (const f of r.would) console.warn(`[tidy] ${name}: ${f.task}/${f.path} would go (${size(f.bytes)}, last written ${new Date(f.mtimeMs).toISOString().slice(0, 10)}): named nowhere; it goes with a later sweep if nothing changes`);
    for (const b of r.boxes) if (!st.boxes[`${device}|${b.id}`]) console.warn(`[tidy] ${name}: container ${b.name} of ${b.task} would go (${size(b.bytes)})`);
    for (const g of r.gone) {
      if (st.heard.includes(g.id)) continue;
      st.heard.push(g.id);
      console.warn(`[tidy] ${name}: ${g.container ? `container ${g.path}` : g.saved ? `work saved on ${g.saved.slice(0, 10)} from ${g.path}` : g.path} of ${g.task} went (${size(g.bytes)})`);
      d.went(g, name);
    }
    st.heard = st.heard.slice(-5000);
    save();
    return r;
  }

  const sum = (xs: { bytes: number }[]) => xs.reduce((n, x) => n + x.bytes, 0);
  /** Adds up one computer from what the last sweeps read there. */
  async function account(o: { device: string; name?: string; free?: number; total?: number; sizes?: ScratchSize[]; copies?: CopiesTidied; left?: LeftTidied; outside?: TaskFolder[]; rows: (TidyRow & { finishedAt?: number })[] }): Promise<DiskAccount> {
    const now = d.now();
    const trees = (o.sizes ?? []).reduce((n, s) => n + (s.outside ?? 0), 0);
    const scratch = sum(o.sizes ?? []) - trees;
    const copies = o.copies?.copyBytes ?? 0;
    const loose = (o.sizes ?? []).reduce((n, s) => n + (s.loose ?? 0), 0);
    const soon = new Date(now + PLAN_MS).toISOString();
    const goes: DiskAccount["goes"] = [];
    if (o.copies?.planned?.length) goes.push({ what: "copies", n: o.copies.planned.length, bytes: sum(o.copies.planned), from: soon });
    if (o.left?.would.length) goes.push({ what: "files", n: o.left.would.length, bytes: sum(o.left.would), from: soon });
    if (o.left?.boxes.length) goes.push({ what: "containers", n: o.left.boxes.length, bytes: sum(o.left.boxes), from: soon });
    if (o.copies?.savedGoes) goes.push({ what: "saved", ...o.copies.savedGoes });
    const tidy = o.rows.filter((r) => r.verdict.tidy);
    if (tidy.length) goes.push({ what: "worktrees", n: tidy.length, bytes: tidy.reduce((n, r) => n + (r.bytes ?? 0), 0), from: new Date(now).toISOString() });
    const stays: DiskStay[] = [
      ...(o.copies?.stays ?? []).map((s): DiskStay => ({ path: s.path, bytes: s.bytes, keep: s.keep, ...(s.why ? { why: s.why } : {}), since: s.since, taskId: s.task, ...(s.follows ? { follows: true as const } : {}), ...(s.giveTo ? { giveTo: s.giveTo } : {}) })),
      ...(o.copies?.stopped ?? []).map((s): DiskStay => ({ path: s.path, bytes: s.bytes, keep: "stopped", why: `${s.why}${s.n ? `; until then ${s.n} copies here stay, which it may lean on` : "; until then no copy here is cleared"}`, since: s.since ?? new Date(now).toISOString(), stops: s.n, ...(s.task ? { taskId: s.task } : {}) })),
      ...o.rows.flatMap((r): DiskStay[] => (!r.verdict.tidy && STUCK.includes(r.verdict.keep) && r.finishedAt !== undefined ? [{ path: r.path, bytes: r.bytes ?? 0, keep: r.verdict.keep, since: new Date(r.finishedAt).toISOString(), taskId: r.taskId }] : [])),
    ].sort((a, b) => b.bytes - a.bytes);
    const a: DiskAccount = {
      device: o.device,
      ...(o.name ? { computer: o.name } : {}),
      at: new Date(now).toISOString(),
      ...(o.free !== undefined ? { free: o.free } : {}),
      ...(o.total !== undefined ? { total: o.total } : {}),
      scratch,
      copies,
      loose,
      builds: Math.max(0, scratch - copies - loose),
      trees,
      saved: o.copies?.savedBytes ?? 0,
      worktrees: o.rows.reduce((n, r) => n + (r.bytes ?? 0), 0),
      ...(o.outside?.length ? { outside: o.outside.map(({ task, ...x }) => ({ taskId: task, ...x })) } : {}),
      ...(o.device === "local" && d.dataDir ? await homeBytes(d.dataDir) : {}),
      goes,
      stays,
      ...(o.copies?.link ? { link: true as const } : {}),
    };
    st.last[o.device] = a;
    save();
    return a;
  }
  /** Once per computer and day, in the home's log. */
  function say(a: DiskAccount) {
    const day = a.at.slice(0, 10);
    if (st.said[a.device] === day) return;
    st.said[a.device] = day;
    save();
    const by = new Map<string, { n: number; bytes: number }>();
    for (const s of a.stays) if (s.stops === undefined) by.set(s.keep, ((x) => ({ n: x.n + 1, bytes: x.bytes + s.bytes }))(by.get(s.keep) ?? { n: 0, bytes: 0 }));
    const held = [...by].map(([k, v]) => `${k} ${v.n} (${size(v.bytes)})`).join(", ");
    console.warn(
      `[disk] ${a.computer ?? "this computer"}: ${a.free !== undefined ? `${size(a.free)} free of ${size(a.total ?? 0)}; ` : ""}tasks' scratch ${size(a.scratch)} (copies ${size(a.copies)}, builds ${size(a.builds)}, loose files ${size(a.loose)}), worktrees ${size(a.worktrees)}, Bazel ${size(a.trees)}, saved work ${size(a.saved)}${a.outside ? `, ${a.outside.length} of tasks' own folders outside scratch ${size(sum(a.outside))} (only counted)` : ""}${a.log !== undefined ? `, Log ${size(a.log)}, media ${size(a.media ?? 0)}` : ""}; goes by itself: ${a.goes.map((g) => `${g.n} ${g.what === "saved" ? "saves of work" : g.what} (${size(g.bytes)}${g.what === "saved" ? `, the first on ${g.from.slice(0, 10)}, sooner if room is short` : ""})`).join(", ") || "what each task leaves, as it ends"}; stays: ${held || "nothing"}${a.stays[0] ? `, the longest since ${a.stays.map((s) => s.since).sort()[0]!.slice(0, 10)}` : ""}${a.link ? "; its scratch folder is a link to somewhere else, so nothing in it is tidied" : ""}`,
    );
  }
  /** What has stayed over a week, when it is worth a look and this computer's week is over. Those whose task goes on go to it (`tell`). */
  function news(a: DiskAccount, tell: (s: DiskStay) => boolean): DiskStay[] {
    const now = d.now();
    const key = `${a.device}|stops`;
    const stops = a.stays.filter((s) => s.stops !== undefined && now - Date.parse(s.since) >= STOPS_MS);
    if (stops.length && now - (st.told[key] ?? Number.NEGATIVE_INFINITY) >= STAYS_MS) {
      st.told[key] = now;
      save();
      return stops.filter((s) => !tell(s));
    }
    const old = a.stays.filter((s) => s.stops === undefined && !s.follows && !s.giveTo && s.keep !== "in_use" && now - Date.parse(s.since) >= STAYS_MS);
    if (sum(old) < WORTH || now - (st.told[a.device] ?? Number.NEGATIVE_INFINITY) < STAYS_MS) return [];
    st.told[a.device] = now;
    save();
    return old.filter((s) => !tell(s));
  }
  /** Folders only the person can hand back (a container made them as another user), after a week, when they are worth a look: each is named once, ever. */
  function notOurs(a: DiskAccount): DiskStay[] {
    const now = d.now();
    const key = `${a.device}|owner`;
    const named = new Set(st.named ?? []);
    const old = a.stays.filter((s) => s.giveTo && now - Date.parse(s.since) >= STAYS_MS && !named.has(`${a.device}|${s.path}`));
    if (sum(old) < WORTH || now - (st.told[key] ?? Number.NEGATIVE_INFINITY) < STAYS_MS) return [];
    const some = old.slice(0, 20);
    st.told[key] = now;
    st.named = [...named, ...some.map((s) => `${a.device}|${s.path}`)].slice(-2000);
    save();
    return some;
  }
  return { left, account, say, news, notOurs, last: () => Object.values(st.last), forget: (device: string) => void (delete st.last[device], save()) };
}

/** The Log's own files, and the media kept beside it. */
async function homeBytes(dataDir: string): Promise<{ log: number; media: number }> {
  let log = 0;
  try {
    for (const n of readdirSync(dataDir)) if (/\.(db|sqlite)(-wal|-shm)?$/.test(n)) log += statSync(join(dataDir, n)).size;
  } catch {}
  const r = await sh(["du", "-sk", join(dataDir, "media")], { ms: 60_000 });
  return { log, media: r.ok ? (Number(r.out.split(/\s/)[0]) || 0) * 1024 : 0 };
}
