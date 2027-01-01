// D1303: the home's account of each computer's disk: what Ducter takes there, what of it goes by itself and when, and for the
// rest why it stays and since when. It reads what the sweeps read and measures nothing of its own but the home's Log and media.
// It also carries a finished task's leftovers from "written down" to "gone" (left-over.ts decides, left-tidy.ts removes), and
// brings what has stayed a week before whoever can do something: the task itself, else the partner, once a week per computer.
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LogStore } from "@ducter/protocol/src/internal.ts";
import { tidySize, type DiskAccount, type DiskStay, type TidyRow } from "@ducter/protocol/src/tidy.ts";
import { type CopiesTidied, sh } from "./copy-tidy.ts";
import { handedOver } from "./left-over.ts";
import { LEFT_OVER_MS, type LeftFile, type LeftTidied } from "./left-tidy.ts";
import type { PlaceOps } from "./remote.ts";
import type { ScratchSize } from "./scratch-size.ts";
import { CONTAINERS_GO, PLAN_MS, type Went } from "./tidy-book.ts";

const GB = 1024 ** 3;
const DAY = 24 * 3600_000;
/** What has stayed this long comes before whoever can do something, when it adds up to this much. */
export const STAYS_MS = 7 * DAY;
const WORTH = GB;
/** How many files one pass reads the Log for: the rest have the next one. */
const ASKED = 60;
/** A finished task's worktree that stays for these is somebody's to look at; the others end by themselves. */
const STUCK = ["uncommitted", "unpushed", "other_branch", "mid_operation", "cant_tell"];

interface State {
  /** Files long over: what was read of each, up to where; named: handed over, never asked again. */
  files: Record<string, { sig: string; upto: number; named?: true }>;
  /** Containers a computer named once, by id. */
  boxes: Record<string, string[]>;
  /** What went and is in the Log. */
  heard: string[];
  told: Record<string, number>;
  said: Record<string, string>;
  last: Record<string, DiskAccount>;
}
export interface DiskBooksDeps {
  dataDir?: string;
  log: LogStore;
  now: () => number;
  /** It is finished a week ago, and nothing holds it. */
  over: (task: string) => boolean;
  /** Every task long over on this computer, for its containers; every task still going. */
  ended: (device: string) => string[];
  going: () => string[];
  /** Into the task's stream, and to the task itself if it is at work. */
  went: (g: Went, computer: string) => void;
  /** Tests: CONTAINERS_GO the other way. */
  containersGo?: boolean;
}

export function createDiskBooks(d: DiskBooksDeps) {
  const path = d.dataDir ? join(d.dataDir, "disk-account.json") : undefined;
  let st: State = { files: {}, boxes: {}, heard: [], told: {}, said: {}, last: {} };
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
  const boxesGo = d.containersGo ?? CONTAINERS_GO;

  /** One pass over a computer's leftovers. `on`: false: it only says what would go, and asks that computer nothing. */
  async function left(device: string, name: string, ops: Pick<PlaceOps, "leftTidy">, list: ScratchSize[], on: boolean): Promise<LeftTidied | undefined> {
    const all = list.filter((s) => s.big.length && d.over(s.task)).flatMap((s) => s.big.map((f): LeftFile => ({ task: s.task, ...f }))).filter((f) => f.idleMs >= LEFT_OVER_MS && f.ino !== undefined);
    const key = (f: LeftFile) => `${device}|${f.task}/${f.path}`;
    const sig = (f: LeftFile) => `${f.ino}|${f.size}|${f.mtimeMs}`;
    const files: LeftFile[] = [];
    const going = all.length ? d.going() : [];
    const asked = all.sort((a, b) => b.bytes - a.bytes).filter((f) => !(st.files[key(f)]?.named && st.files[key(f)]!.sig === sig(f))).slice(0, ASKED);
    for (const task of new Set(asked.map((f) => f.task))) {
      const mine = asked.filter((f) => f.task === task);
      const r = await handedOver(d.log, task, mine.map((f) => f.path), (p) => ((x) => (x ? x.upto : 1))(st.files[`${device}|${task}/${p}`]), going.filter((g) => g !== task)).catch(() => undefined);
      if (!r) continue;
      for (const f of mine) {
        st.files[key(f)] = { sig: sig(f), upto: r.upto, ...(r.named.has(f.path) ? { named: true as const } : {}) };
        // Reading the Log took time: a task that went on meanwhile keeps everything.
        if (!r.named.has(f.path) && d.over(task)) files.push(f);
      }
    }
    const here = new Set(all.map(key));
    for (const k of Object.keys(st.files)) if (k.startsWith(`${device}|`) && !here.has(k)) delete st.files[k];
    save();
    if (!on) {
      if (files.length) console.warn(`[tidy] ${name}: ${files.length} big files of tasks long over would go (${size(files.reduce((n, f) => n + f.bytes, 0))})`);
      return undefined;
    }
    const r = await ops.leftTidy({ files, ended: d.ended(device), boxes: st.boxes[device] ?? [] }).catch(() => undefined);
    if (!r) return undefined;
    if (r.boxes.length) st.boxes[device] = r.boxes.map((b) => b.id);
    else delete st.boxes[device];
    for (const f of r.would) console.warn(`[tidy] ${name}: ${f.task}/${f.path} would go (${size(f.bytes)}, last written ${new Date(f.mtimeMs).toISOString().slice(0, 10)}): named nowhere; it goes with a later sweep if nothing changes`);
    for (const b of r.boxes) console.warn(`[tidy] ${name}: container ${b.name} of ${b.task} would go (${size(b.bytes)})${boxesGo ? "" : "; none goes yet"}`);
    for (const g of r.gone) {
      if (st.heard.includes(g.id)) continue;
      st.heard.push(g.id);
      console.warn(`[tidy] ${name}: ${g.container ? "container " : ""}${g.container ? g.path : `${g.task}/${g.path}`} of ${g.task} went (${size(g.bytes)})`);
      d.went(g, name);
    }
    st.heard = st.heard.slice(-5000);
    save();
    return r;
  }

  const sum = (xs: { bytes: number }[]) => xs.reduce((n, x) => n + x.bytes, 0);
  /** Adds up one computer from what the last sweeps read there. */
  async function account(o: { device: string; name?: string; free?: number; total?: number; sizes?: ScratchSize[]; copies?: CopiesTidied; left?: LeftTidied; rows: (TidyRow & { finishedAt?: number })[] }): Promise<DiskAccount> {
    const now = d.now();
    const trees = (o.sizes ?? []).reduce((n, s) => n + (s.outside ?? 0), 0);
    const scratch = sum(o.sizes ?? []) - trees;
    const copies = o.copies?.copyBytes ?? 0;
    const loose = (o.sizes ?? []).reduce((n, s) => n + (s.loose ?? 0), 0);
    const soon = new Date(now + PLAN_MS).toISOString();
    const goes: DiskAccount["goes"] = [];
    if (o.copies?.planned?.length) goes.push({ what: "copies", n: o.copies.planned.length, bytes: sum(o.copies.planned), from: soon });
    if (o.left?.would.length) goes.push({ what: "files", n: o.left.would.length, bytes: sum(o.left.would), from: soon });
    const waits: NonNullable<DiskAccount["waits"]> = o.copies?.savedWaits ? [{ what: "saved", ...o.copies.savedWaits }] : [];
    if (o.left?.boxes.length) {
      const all = { what: "containers" as const, n: o.left.boxes.length, bytes: sum(o.left.boxes) };
      if (boxesGo) goes.push({ ...all, from: soon });
      else waits.push({ ...all, since: o.left.boxes.map((b) => b.since ?? soon).sort()[0]! });
    }
    const tidy = o.rows.filter((r) => r.verdict.tidy);
    if (tidy.length) goes.push({ what: "worktrees", n: tidy.length, bytes: tidy.reduce((n, r) => n + (r.bytes ?? 0), 0), from: new Date(now).toISOString() });
    const stays: DiskStay[] = [
      ...(o.copies?.stays ?? []).map((s): DiskStay => ({ path: s.path, bytes: s.bytes, keep: s.keep, ...(s.why ? { why: s.why } : {}), since: s.since, taskId: s.task, ...(s.follows ? { follows: true as const } : {}) })),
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
      ...(o.device === "local" && d.dataDir ? await homeBytes(d.dataDir) : {}),
      goes,
      stays,
      ...(waits.length ? { waits } : {}),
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
    for (const s of a.stays) by.set(s.keep, ((x) => ({ n: x.n + 1, bytes: x.bytes + s.bytes }))(by.get(s.keep) ?? { n: 0, bytes: 0 }));
    const held = [...by].map(([k, v]) => `${k} ${v.n} (${size(v.bytes)})`).join(", ");
    console.warn(
      `[disk] ${a.computer ?? "this computer"}: ${a.free !== undefined ? `${size(a.free)} free of ${size(a.total ?? 0)}; ` : ""}tasks' scratch ${size(a.scratch)} (copies ${size(a.copies)}, builds ${size(a.builds)}, loose files ${size(a.loose)}), worktrees ${size(a.worktrees)}, Bazel ${size(a.trees)}, saved work ${size(a.saved)}${a.log !== undefined ? `, Log ${size(a.log)}, media ${size(a.media ?? 0)}` : ""}; goes by itself: ${a.goes.map((g) => `${g.n} ${g.what} (${size(g.bytes)})`).join(", ") || "what each task leaves, as it ends"}; stays: ${held || "nothing"}${a.stays[0] ? `, the longest since ${a.stays.map((s) => s.since).sort()[0]!.slice(0, 10)}` : ""}${a.waits ? `; kept until Ducter may let it go: ${a.waits.map((w) => `${w.n} ${w.what === "saved" ? "saves" : w.what} (${size(w.bytes)}, the oldest from ${w.since.slice(0, 10)})`).join(", ")}` : ""}${a.link ? "; its scratch folder is a link to somewhere else, so nothing in it is tidied" : ""}`,
    );
  }
  /** What has stayed over a week, when it is worth a look and this computer's week is over. Those whose task goes on go to it (`tell`). */
  function news(a: DiskAccount, tell: (s: DiskStay) => boolean): DiskStay[] {
    const now = d.now();
    const old = a.stays.filter((s) => !s.follows && s.keep !== "in_use" && now - Date.parse(s.since) >= STAYS_MS);
    if (sum(old) < WORTH || now - (st.told[a.device] ?? Number.NEGATIVE_INFINITY) < STAYS_MS) return [];
    st.told[a.device] = now;
    save();
    return old.filter((s) => !tell(s));
  }
  return { left, account, say, news, last: () => Object.values(st.last), forget: (device: string) => void (delete st.last[device], save()) };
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
