// D214: the opened task's workbench (工作台 / Workbench): what a developer looks at and works with
// beside a working agent. Its Changes, Files and Preview are read (and a file written) on the
// computer the task works on, inside the task's own working copy only (its worktree, or its
// folder), never Ducter's data folder (D207). One request/answer frame pair (`wb`) carries them;
// each op is small and capped, so a phone on a slow link never waits on a big answer.

/** A file or folder in the task's working copy (one level; folders open on a tap). */
export interface WbEntry {
  name: string;
  /** d: a folder; f: a file; l: a link (shown, not followed). */
  kind: "d" | "f" | "l";
  size?: number;
  /** Changed by the task (repo: vs its base; folder: vs the copy kept, D142). */
  changed?: "added" | "modified" | "deleted" | "renamed";
}

/** One file the task changed. adds/dels: lines; absent for a binary file. */
export interface WbChange {
  path: string;
  status: "added" | "modified" | "deleted" | "renamed";
  from?: string;
  adds?: number;
  dels?: number;
  binary?: boolean;
  /** D1285: a tool wrote it. */
  made?: import("./read-order.ts").Made;
  /** Its change is one and the same as others': its place in the answer's `alike`. */
  alike?: number;
  test?: true;
  /** Two sides changed the same lines and nobody has settled it yet: the marks are still in the file. */
  clash?: true;
  /** What the file is now (a hash of it; "gone" when it was deleted): what a look at it is kept by. */
  version?: string;
}

/** D1285: what the change is against the look before this one. Paths of files; a file in none of the lists is as it
 *  was then, and was seen. */
export interface WbLook {
  /** When they last looked. */
  at: string;
  /** Not the same as when they looked. */
  changed: string[];
  /** Not in the change when they looked. */
  fresh: string[];
  /** There when they looked, as it is now, and never read to its end. */
  unseen: string[];
  /** In the change when they looked, and as the base has it again. */
  gone: string[];
}

/** D1285: a line the person wrote in the task's change themselves, kept until the task is closed or they let it go. */
export interface WbEdit {
  id: string;
  path: string;
  /** Where its lines stand in the file now. */
  from: number;
  to: number;
  /** What they wrote, and what stood there before it. null: no line at all, taken out or not there yet. */
  text: string | null;
  before: string | null;
  at: string;
  /** The task wrote over it since: what stands there now (from..to). */
  now?: string | null;
  /** Its file isn't in the open pull request as it is here. */
  out?: true;
}

/** Lines both changed: from..to in `merged` (to is from - 1 where the task left none), as the task has them and as they do. */
export interface WbClash {
  from: number;
  to: number;
  now: string | null;
  yours: string | null;
}
/** The file as they chose it, clash by clash; one that isn't chosen stays the task's. */
export function composed(merged: string, clashes: readonly WbClash[], picks: readonly ("mine" | "its" | undefined)[]): string {
  const l = merged.split("\n");
  for (let i = clashes.length - 1; i >= 0; i--) {
    const c = clashes[i]!;
    if (picks[i] === "mine") l.splice(c.from - 1, c.to - c.from + 1, ...(c.yours === null ? [] : c.yours.split("\n")));
  }
  return l.join("\n");
}

/** A web page the task runs: a port listening on the task's computer. */
export interface WbPort {
  port: number;
  /** How it was found: the task said it (a URL in its output), or a process in its working copy listens there. */
  via: "said" | "listening";
  /** The process that listens, when it can be told (`node`, `bun`, `python3`). */
  command?: string;
  /** The page's own <title>, read once (best effort). */
  title?: string;
}

export type WbRequest =
  | { op: "files"; path: string }
  | { op: "read"; path: string }
  // was: the file as the editor opened it; what the task wrote since is kept beside theirs. id: the client's own word for
  // this save, written once under it. base: that file's version, for a computer from before `was`: it refuses with `conflict`.
  // back: it is gone, and they want it there again with these words; never over one that is there.
  | { op: "write"; path: string; text: string; base: string; was?: string; id?: string; back?: true }
  // visit: one stay at the page, the client's own word for it. What changed is told against the look before it.
  | { op: "changes"; visit?: string }
  // since: against what they saw before this visit, not against the base; was: that text, from the home to the
  // computer the file is on.
  | { op: "diff"; path: string; since?: string; was?: string }
  // Files whose end stood still on their screen, by the version that was shown.
  | { op: "seen"; visit: string; files: { path: string; version: string }[] }
  // D1285: some lines rewritten in the file as it is now. was: the whole file as they had it, from and to its lines:
  // what the task changed elsewhere meanwhile stays, and where it changed the same lines nothing is written.
  // text null: those lines are taken out; to is from - 1 where there is no line and one is put in.
  // id: the client's own word for this edit; undo: it puts back what that edit replaced.
  | { op: "edit"; path: string; was: string; from: number; to: number; text: string | null; id?: string; undo?: true }
  // The same, only looked at.
  | { op: "edit_look"; path: string; was: string; from: number; to: number; text: string | null }
  // Files the person edited (head: where the copy stood then; version: as they left it, "" for taken away; lost: whether
  // it was written was never heard): which of them aren't in the pull request as they are in this copy. head: the commit GitHub has. Without it, for the page: its branch as this copy last heard of it.
  | { op: "edits_in"; files: { path: string; head?: string; version?: string; lost?: true }[]; head?: string }
  // The task wrote over it, and that is fine with them.
  | { op: "edit_done"; id: string }
  // Puts one file back as its base has it (repo: the merge base; a folder: D142's per-file undo).
  | { op: "revert"; path: string }
  | { op: "ports" }
  // The address the client shows this port's page at (a preview of its own, preview.ts).
  | { op: "preview"; port: number }
  // D706 (#294, Phase 2): 点选 / Point on the preview — while on, the proxy injects the overlay
  // script into this page's text/html answers (an opt-in at its reserved path, never anything
  // inline, nothing when off) and the workbench reloads once; off, the overlay leaves at once.
  // origin/dark/lang are the workbench's own: the overlay's one allowed talker and its look.
  | { op: "point"; port: number; on: boolean; origin?: string; dark?: boolean; lang?: string }
  // D220: the booted iOS Simulators on the task's computer, when they are this task's business
  // (it touched one, or its working copy is an app project); none elsewhere.
  | { op: "sims" }
  // One frame of a simulator's screen, its long edge at most `edge` px (a JPEG).
  | { op: "sim_frame"; udid: string; edge?: number }
  // One of the controls simctl has (research/64): Home, dark or light, text size, open a link, a
  // full screenshot. No taps: simctl has none.
  | { op: "sim_act"; udid: string; act: SimAct; value?: string }
  // D534: files in the working copy whose path matches q (the @ list in a task's composer): a
  // repo's tracked and untracked ones (git ls-files), else a folder's, walked to a bound.
  | { op: "find"; q: string }
  // D813: a subagent's own conversation (subagent.ts), from its harness's record; `size`: the
  // record's size the client already holds (an unchanged one answers with nothing).
  | { op: "agent"; job: string; size?: number; /** It still runs: a call under way waits for its result. */ running?: boolean };

export type WbAnswer =
  | { op: "files"; path: string; entries: WbEntry[]; more: number }
  | {
      op: "read";
      path: string;
      size: number;
      /** A content hash: what a write must name as its base. */
      version: string;
      text?: string;
      /** Not text (a NUL in its first 8 KB, or not UTF-8). */
      binary?: boolean;
      /** A picture small enough to show (data: URL). */
      image?: string;
      /** Over the cap: shown only as its size. */
      tooBig?: boolean;
    }
  // saved: theirs is in the file, and text is all of it as it is now. Else the task wrote on the same lines and nothing was
  // written: merged is what both can keep, with the task's own lines at each clash (`composed`). An older computer says neither.
  | { op: "write"; path: string; version: string; saved?: true; text?: string; merged?: string; clashes?: WbClash[]; /** The commit the copy stands on. */ head?: string }
  // saved: it is in the file. Else, of an edit, `now` is what the task wrote on the same lines (from..to), and nothing was
  // written; `yours` is theirs for just those lines. text: the whole file as it is.
  | { op: "edit"; path: string; version: string; text: string; from: number; to: number; saved?: true; now?: string | null; yours?: string | null; /** The commit the copy stands on. */ head?: string }
  // unsure: that couldn't be told. aside: it isn't in the copy any more either, though nothing with that file was
  // committed since: put aside, or changed back. Every other file is in. gone: so is the whole copy.
  | { op: "edits_in"; out: string[]; unsure: string[]; aside?: string[]; gone?: true }
  | { op: "edit_done"; id: string }
  | { op: "changes"; /** Its computer can take an edit in place. */ editable?: true; /** What they wrote in it themselves. */ edits?: WbEdit[]; /** Files they edited that aren't in the open pull request as they are here. */ out?: string[]; /** They edited code after the task last said how it stands. */ unchecked?: true; kind: "repo" | "folder" | "none"; base?: string; /** D1285: in the order to read them; an older computer sends them by path, without `alike`. */ files: WbChange[]; more: number; alike?: import("./read-order.ts").WbAlike[]; /** Only when they looked before. */ look?: WbLook }
  | { op: "diff"; path: string; patch: string; binary?: boolean; truncated?: boolean; /** The version it leads to. */ version?: string; /** It is against what they saw (`since`), not the base. */ since?: true }
  | { op: "seen"; kept: string[] }
  | { op: "revert"; path: string; message: string; /** The file as it left it; "" when it took it away. */ version?: string; head?: string }
  | { op: "ports"; ports: WbPort[] }
  | { op: "preview"; port: number; /** Where the page is, from the client's own address: a port of its own. */ previewPort: number; token: string }
  // D706 (#294, Phase 2): the preview's Point mode as it stands now.
  | { op: "point"; port: number; on: boolean }
  | { op: "sims"; sims: WbSim[] }
  | { op: "sim_frame"; udid: string; /** data: URL (JPEG) */ image: string; w: number; h: number }
  // shot: the full screenshot (a PNG data: URL); otherwise the simulator's settings after the act.
  | { op: "sim_act"; udid: string; act: SimAct; sim?: WbSim; image?: string }
  | { op: "find"; q: string; paths: string[] }
  | import("./subagent.ts").AgentRead;

/** D220: a booted iOS Simulator on the task's computer. */
export interface WbSim {
  udid: string;
  /** Its own name ("iPhone 16e"). */
  name: string;
  /** The runtime, said as Apple says it ("iOS 26.3"). */
  os: string;
  appearance?: "light" | "dark";
  text?: SimText;
}

export type SimAct = "home" | "appearance" | "text" | "url" | "shot";

/** Text size in four steps (research/64), each a content size category of iOS's own. */
export type SimText = "small" | "default" | "large" | "xlarge";
export const SIM_TEXT: Record<SimText, string> = { small: "small", default: "large", large: "extra-extra-large", xlarge: "accessibility-large" };

/** The step a content size category falls in (categories between steps go to the nearer one below). */
export function simTextOf(category: string): SimText | undefined {
  const order = ["extra-small", "small", "medium", "large", "extra-large", "extra-extra-large", "extra-extra-extra-large", "accessibility-medium", "accessibility-large", "accessibility-extra-large", "accessibility-extra-extra-large", "accessibility-extra-extra-extra-large"];
  const i = order.indexOf(category.trim().toLowerCase());
  if (i < 0) return undefined;
  if (i <= 2) return "small";
  if (i <= 4) return "default";
  if (i <= 7) return "large";
  return "xlarge";
}

/** A link a simulator may open: a scheme and something after it, no file: (that reads this computer). */
export function simLinkOk(u: unknown): u is string {
  return typeof u === "string" && u.length <= 2048 && /^[a-z][a-z0-9+.-]{0,30}:\S+$/i.test(u) && !/^file:/i.test(u);
}

/** A simulator's udid as simctl prints it. */
export const isUdid = (u: unknown): u is string => typeof u === "string" && /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i.test(u);

/** Whether a task's own words or commands touched an iOS Simulator (the home reads them from the Log). */
export function simsSaid(text: string): boolean {
  return /\bsimctl\b|\biOS Simulator\b|\bSimulator\.app\b|\biphonesimulator\b|\bxcodebuild\b[^\n]{0,240}\bsimulator\b/i.test(text);
}

/** Whether a folder's entries say it holds an iOS app (an Xcode project or workspace, or an ios/ folder). */
export const appProject = (names: string[]): boolean => names.some((n) => /\.(xcodeproj|xcworkspace)$/i.test(n) || n === "ios");

/** Why a workbench op was refused (the client says it in words). */
export type WbError = "outside" | "missing" | "conflict" | "too_big" | "binary" | "not_text" | "offline" | "busy" | /** Its work is being merged at this moment. */ "merging" | "unsupported" | "failed";

/** Caps: what a read shows, what a write takes, how many entries a folder lists. */
export const WB_READ_CAP = 1024 * 1024;
export const WB_IMAGE_CAP = 2 * 1024 * 1024;
export const WB_WRITE_CAP = 1024 * 1024;
export const WB_LIST_CAP = 2000;
export const WB_DIFF_CAP = 400 * 1024;
export const WB_CHANGES_CAP = 1000;

/** Folders never listed: a repo's own git folder; dependency trees are listed but never opened by default. */
export const WB_HIDDEN = new Set([".git", ".DS_Store"]);
export const WB_HEAVY = new Set(["node_modules", ".next", "dist", "build", "target", ".venv", "__pycache__", ".turbo", ".cache"]);

/** A relative path inside a working copy: "/"-separated, no "..", no leading "/", no NUL. */
export function cleanRel(p: unknown): string | undefined {
  if (typeof p !== "string" || p.length > 4096 || p.includes("\0")) return undefined;
  const parts = p.replace(/\\/g, "/").split("/").filter((s) => s && s !== ".");
  if (parts.some((s) => s === "..")) return undefined;
  return parts.join("/");
}

/** Local addresses a task prints for a page it serves (`http://localhost:5173/`, `127.0.0.1:3000`). */
const LOCAL_URL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::(\d{2,5}))\b/gi;

/** The ports a text names as local pages, in the order they appear (no duplicates). */
export function portsSaid(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(LOCAL_URL)) {
    const n = Number(m[1]);
    if (n >= 1024 && n <= 65535 && !out.includes(n)) out.push(n);
  }
  return out;
}

/** The language a file is highlighted as, from its name (a small fixed set; the rest plain). */
export function langOf(path: string): string {
  const name = path.split("/").pop()!.toLowerCase();
  if (name === "dockerfile") return "shell";
  if (name === "makefile") return "make";
  const ext = name.includes(".") ? name.split(".").pop()! : "";
  const map: Record<string, string> = {
    ts: "ts", tsx: "ts", mts: "ts", cts: "ts", js: "js", jsx: "js", mjs: "js", cjs: "js",
    json: "json", jsonc: "json", go: "go", rs: "rust", py: "py", rb: "rb", swift: "swift", kt: "kotlin", kts: "kotlin", java: "java",
    c: "c", h: "c", cc: "c", cpp: "c", hpp: "c", m: "c", cs: "c",
    css: "css", scss: "css", less: "css", html: "html", htm: "html", vue: "html", svelte: "html", xml: "html", svg: "html",
    md: "md", mdx: "md", markdown: "md", yml: "yaml", yaml: "yaml", toml: "toml", ini: "toml",
    sh: "shell", bash: "shell", zsh: "shell", fish: "shell", sql: "sql",
  };
  return map[ext] ?? "plain";
}
