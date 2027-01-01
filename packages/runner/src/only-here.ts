// D1304: what is only in a working copy, before it is removed. The rule: everything in a copy is made again by a build, or the
// save has it and was compared with the copy, byte for byte. No answer from a remote is proof, neither by number nor by branch:
// the branch may go the day after (D1303). Anything else keeps the copy, and so does every question git or the disk didn't
// answer. This file finds what is beside the branches and the files, and says what keeps it.
//
// What the save (copy-tidy.ts) holds: HEAD, every branch, every stash, tags and notes, commits only a reflog names or only a
// remote's branch as this copy pushed it, what is staged; the files that differ from HEAD as they are on disk, and the ones git doesn't have, ignored ones
// too, as long as they aren't made by a build and take 200 MB at most.
import { createHash } from "node:crypto";
import { copyFile, lstat, mkdir, open, readFile, readdir, readlink, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { rebuildable } from "./scratch-tidy.ts";
import { each, git, gitAt, isThere, must, names, type Ran, told, unpacks, Unsure, words, zs } from "./run-git.ts";

/** Why a copy stays: a word for the count in the home's log. */
export type OnlyHere =
  | "mount" | "unreadable" | "no_answer" // git's
  | "partial" // a partial clone: it can't be fetched out of
  | "unborn" | "submodule" | "inner_repo" | "big_files" | "locked"
  | "odd_name" // a name that isn't UTF-8, which can't be asked for again
  | "no_room" // for the save
  | "not_compared"; // the save isn't the same as the copy

const there = (p: string) => stat(p).then(() => true, () => false);

/** Every folder of a copy once: the repositories inside it, the outermost first; whether another disk is in it, or a folder that can't be read. */
export async function survey(top: string): Promise<{ repos: string[]; why?: OnlyHere }> {
  const repos: string[] = [];
  const dev = (await lstat(top).catch(() => undefined))?.dev;
  let why: OnlyHere | undefined = dev === undefined ? "unreadable" : undefined;
  let level = [{ dir: top, git: false }];
  while (level.length && !why) {
    const next: typeof level = [];
    for (let i = 0; i < level.length && !why; i += 32)
      await Promise.all(level.slice(i, i + 32).map(async (d) => {
        const [s, es] = await Promise.all([lstat(d.dir), readdir(d.dir, { withFileTypes: true })]).catch(() => [undefined, undefined]);
        if (!s || !es) return void (why ??= "unreadable");
        if (s.dev !== dev) return void (why = "mount");
        if (!d.git && d.dir !== top && es.some((e) => e.name === ".git")) repos.push(d.dir);
        for (const e of es) if (e.isDirectory()) next.push({ dir: join(d.dir, e.name), git: d.git || e.name === ".git" });
      }));
    level = next;
  }
  return { repos: repos.sort((a, b) => a.split("/").length - b.split("/").length), ...(why ? { why } : {}) };
}

/** The git folders of submodules kept under this one, checked out now or not, and theirs. */
export async function modulesIn(gitDir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (d: string): Promise<void> => {
    const es = await readdir(d, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? [] : Promise.reject(e)));
    if (es.some((e) => e.name === "HEAD") && es.some((e) => e.name === "objects")) return out.push(d), walk(join(d, "modules"));
    for (const e of es) if (e.isDirectory()) await walk(join(d, e.name));
  };
  await walk(join(gitDir, "modules"));
  return out;
}

/** Every commit the reflogs under this folder name, both ends of each line. Remote branches' own are left out: what was fetched was there. */
export async function logged(logs: string, own = false): Promise<Set<string>> {
  const out = new Set<string>();
  const read = async (p: string): Promise<void> => {
    for (const l of (await readFile(p, "utf8")).split("\n")) for (const id of l.slice(0, 129).split(" ", 2)) if (/^[0-9a-f]{40,64}$/.test(id) && !/^0+$/.test(id)) out.add(id);
  };
  const walk = async (d: string): Promise<void> => {
    for (const e of await readdir(d, { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? [] : Promise.reject(e)))) {
      // A branch of one's own may be called remotes/…, too.
      if (e.isDirectory()) join(d, e.name) !== join(logs, "refs/remotes") && (await walk(join(d, e.name)));
      else await read(join(d, e.name));
    }
  };
  if (!own) await walk(logs);
  else if (await isThere(join(logs, "HEAD"))) await read(join(logs, "HEAD"));
  return out;
}

const answers = new Map<string, { at: number; said: Promise<Map<string, string> | undefined> }>();
/** What an address says it has now, by name, which is no proof of anything (only whether a copy is worth putting back unasked); undefined: no answer. Asked once in ten minutes, however many copies are of it. */
export function advertised(url: string, ask: (args: string[], ms: number) => Promise<Ran>): Promise<Map<string, string> | undefined> {
  const was = answers.get(url);
  if (was && Date.now() - was.at < 10 * 60_000) return was.said;
  const said = ask(["ls-remote", "--", url], 60_000).then((r) => (r.ok ? new Map(r.out.split("\n").filter(Boolean).map((l) => l.split("\t") as [string, string]).map(([id, name]) => [name, id])) : undefined));
  answers.set(url, { at: Date.now(), said });
  return said;
}

/** What this copy itself put on a remote's branch, as its own record says: commits made here, whose own branch may be gone since. */
async function pushed(logs: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (d: string): Promise<void> => {
    for (const n of await names(d)) {
      const at = join(d, n);
      if ((await lstat(at)).isDirectory()) await walk(at);
      else for (const l of (await words(at)).split("\n")) if (l.endsWith("\tupdate by push")) out.push(l.split(" ")[1]!);
    }
  };
  await walk(join(logs, "refs/remotes"));
  return out;
}

/** Remote branches with nothing to tell who put them there: their record was emptied, or never kept. What came with the clone is in one file, without a record each. */
async function unsaid(common: string, refs: { id: string; name: string }[]): Promise<string[]> {
  return (await each(refs.filter((r) => r.name.startsWith("refs/remotes/") && !r.name.endsWith("/HEAD")), 8, async (r) => {
    const log = join(common, "logs", r.name);
    return (await isThere(log)) ? ((await words(log)).trim() ? [] : [r.id]) : (await isThere(join(common, r.name))) ? [r.id] : [];
  })).flat();
}

/**
 * Before the record of a worktree (`own`, in its repository's worktrees folder) goes: every line of commits only that record names gets
 * a ref in the repository, which stays. It doesn't matter what HEAD is on now, nor what a remote has. Throws where anything can't be read or written.
 */
export async function keepLines(repo: string, own: string): Promise<void> {
  if ((await modulesIn(own)).length) throw new Unsure("a submodule's own history is in it");
  const ids = new Set<string>();
  const one = (text: string) => /^[0-9a-f]{40,64}$/.test(text.trim()) && !/^0+$/.test(text.trim()) && ids.add(text.trim());
  if (await isThere(join(own, "reftable"))) {
    // Git's newer way to keep its refs and their records: no files to read, so git is asked, of this worktree's alone.
    const ask = (args: string[]) => must(repo, ["--git-dir", own, ...args]);
    const head = (await ask(["rev-parse", "--verify", "HEAD"])).trim();
    const log = (await ask(["log", "-g", "--format=%H", "HEAD", "--"])).split("\n").filter(Boolean);
    if (!log.length) throw new Unsure("its record can't be read");
    for (const x of [head, ...log, ...(await ask(["for-each-ref", "--format=%(objectname)", "refs/worktree", "refs/bisect", "refs/rewritten"])).split("\n")]) one(x);
    const first = await gitAt(own, ["rev-parse", "-q", "--verify", `HEAD@{${log.length}}`]); // what stood there before its oldest line
    if (first.ok) one(first.out);
  } else {
    // A record that isn't where it is looked for is no empty one, unless git was told to keep none.
    if (!(await isThere(join(own, "logs/HEAD"))) && (await git(repo, ["config", "--type=bool", "--get", "core.logAllRefUpdates"])).out.trim() !== "false") throw new Unsure("its record isn't there");
    for (const x of await logged(join(own, "logs"), true)) ids.add(x);
  }
  const head = await readFile(join(own, "HEAD"), "utf8");
  if (!head.startsWith("ref: ") && !one(head)) throw new Unsure("its HEAD can't be read");
  for (const f of ["MERGE_AUTOSTASH", "rebase-merge/autostash", "rebase-apply/autostash"]) one(await words(join(own, f)));
  const walk = async (dir: string): Promise<void> => {
    for (const n of await names(dir)) (await lstat(join(dir, n))).isDirectory() ? await walk(join(dir, n)) : one(await words(join(dir, n)));
  };
  await walk(join(own, "refs"));
  if (!ids.size) return;
  const have = (await must(repo, ["cat-file", "--batch-check=%(objectname) %(objecttype)"], 60_000, [...ids, ""].join("\n"), { GIT_NO_LAZY_FETCH: "1" })).split("\n").filter((l) => l.endsWith(" commit")).map((l) => l.split(" ")[0]!);
  if (!have.length) return;
  const only = (await must(repo, ["rev-list", "--parents", "--stdin", "--not", "--branches", "--tags", "--glob=refs/ducter/left/*"], 2 * 60_000, [...have, ""].join("\n"))).split("\n").filter(Boolean).map((l) => l.split(" "));
  const before = new Set(only.flatMap((l) => l.slice(1)));
  const tips = only.map((l) => l[0]!).filter((x) => !before.has(x));
  if (tips.length) await must(repo, ["update-ref", "--stdin"], 60_000, tips.map((x) => `update refs/ducter/left/${x.slice(0, 12)} ${x}\n`).join(""));
}

/** What tools begin their own hooks with, and write again. Its very line: the name alone may stand in anybody's hook. */
const TOOL_HOOK = [/^command -v git-lfs >\/dev\/null/, /^# husky$/i, /^# Hook created by Husky/, /^\. "\$\(dirname (-- )?"\$0"\)\/(_\/)?(husky\.sh|h)"$/, /^if \[ "\$LEFTHOOK(_VERBOSE)?" = /, /^# File generated by pre-commit: https:\/\/pre-commit\.com/, /^if \[ "\$SKIP_SIMPLE_GIT_HOOKS" = /, /^# ?yorkie/, /^# Entrypoint for Overcommit hook integration/];
/** Hooks somebody wrote, from the repository's own folder: they live only in this copy. */
export async function ownHooks(common: string): Promise<string[]> {
  const out: string[] = [];
  const inside = async (dir: string): Promise<void> => {
    for (const e of await readdir(join(common, dir), { withFileTypes: true })) e.isDirectory() ? await inside(`${dir}/${e.name}`) : out.push(`${dir}/${e.name}`);
  };
  for (const n of await names(join(common, "hooks"))) if ((await lstat(join(common, "hooks", n))).isDirectory()) await inside(`hooks/${n}`);
    else if (!n.endsWith(".sample") && !(await words(join(common, "hooks", n)).catch(() => "")).split("\n").slice(0, 6).some((l) => TOOL_HOOK.some((t) => t.test(l)))) out.push(`hooks/${n}`);
  return out;
}

/** What somebody told git of this copy alone: what to ignore or how to treat files. The files git makes hold only comments. */
export async function ownInfo(common: string): Promise<string[]> {
  const out: string[] = [];
  for (const n of ["info/exclude", "info/attributes", "info/sparse-checkout", "config.worktree"]) if ((await words(join(common, n))).split("\n").some((l) => l.trim() && !l.startsWith("#"))) out.push(n);
  return out;
}
/** What git itself writes into a clone's settings. */
const PLAIN_SETTING = /^(core\.(repositoryformatversion|filemode|bare|logallrefupdates|ignorecase|precomposeunicode|symlinks)|remote\.origin\.(url|fetch|tagopt|promisor|partialclonefilter)|branch\..*\.(remote|merge)|submodule\..*|extensions\..*)$/;
/** Whether somebody set something in this copy's settings. */
export const ownSettings = async (copy: string) => zs(await must(copy, ["config", "--local", "--name-only", "--list", "-z"])).some((k) => !PLAIN_SETTING.test(k));

/** What a copy has beside HEAD, its branches, its last stash and its files. */
export interface Extras {
  /** Older stashes, the oldest first, and the newest one's own words. */
  stashes: { id: string; words: string }[];
  last?: string;
  refs: { id: string; name: string }[];
  /** Commits no branch or tag here names, only a reflog or a remote's branch: the last of each line of them. */
  left: string[];
  /** Whether any of it is more than its remotes say they have, too: then the copy is put back for its task, and else only named. All of it is saved either way. */
  own: boolean;
}
/**
 * Finds them. `linked`: a worktree's own git folder: its repository stays, with all but this HEAD and what its reflog names.
 * Throws where git or the disk doesn't answer.
 */
export async function extras(copy: string, common: string, o: { linked?: string; elsewhere: boolean }): Promise<Extras> {
  if (await isThere(join(common, "reftable"))) throw new Unsure("its reflogs aren't files");
  const refs = (await must(copy, ["for-each-ref", "--format=%(objectname) %(refname)"])).split("\n").filter(Boolean).map((l) => ({ id: l.slice(0, l.indexOf(" ")), name: l.slice(l.indexOf(" ") + 1) }));
  const plain = /^refs\/(heads|remotes)\/|^refs\/stash$/;
  // What a worktree alone has. Everything else is in the repository that stays.
  let more = refs.filter((r) => (o.linked ? /^refs\/(worktree|bisect|rewritten)\// : { test: (n: string) => !plain.test(n) }).test(r.name));
  // What Ducter itself named while it put a copy back stands for nothing new; a commit only it names is one that was left.
  const ours = /^refs\/ducter\/(?!left\/)/;
  const named = more.filter((r) => ours.test(r.name)).map((r) => r.id);
  more = more.filter((r) => !ours.test(r.name));
  let own = more.length > 0;
  if (!o.linked && o.elsewhere && own) {
    const urls = [...new Set([...(await must(copy, ["remote", "-v"])).matchAll(/^\S+\t(.*) \(fetch\)$/gm)].map((m) => m[1]!).filter((u) => !u.startsWith("-")))].slice(0, 5);
    const said = (await Promise.all(urls.map((u) => advertised(u, (a, ms) => git(copy, a, ms))))).filter((m) => m !== undefined);
    own = more.some((r) => !said.some((m) => m.get(r.name) === r.id));
  }
  const stashes = o.linked ? [] : (await words(join(common, "logs/refs/stash"))).split("\n").filter(Boolean).map((l) => ({ id: l.split(" ")[1]!, words: l.slice(l.indexOf("\t") + 1) }));
  const head = await told(copy, ["rev-parse", "-q", "--verify", "HEAD"]);
  const theirs = refs.filter((r) => r.name.startsWith("refs/remotes/")).map((r) => r.id);
  const not = [...refs.filter((r) => plain.test(r.name) && !r.name.startsWith("refs/remotes/")), ...more, ...stashes].map((r) => r.id).concat(head ? [head] : []);
  const ids = [...(await logged(join(o.linked ?? common, "logs"), !!o.linked)), ...named];
  if (!o.linked) {
    ids.push(...(await pushed(join(common, "logs"))));
    // No record of what was done here: then nothing tells a commit made here from one that was fetched.
    if ((await told(copy, ["config", "--bool", "core.logAllRefUpdates"])) === "false") ids.push(...theirs);
    else ids.push(...(await unsaid(common, refs)));
    // A worktree whose folder somebody deleted: what its HEAD was on is still here.
    for (const w of await names(join(common, "worktrees"))) ids.push(...(await logged(join(common, "worktrees", w, "logs"), true)));
  }
  const asked = [...new Set(ids)].filter((x) => !not.includes(x));
  if (!asked.length) return { stashes, refs: more, left: [], own };
  // One its reflog names and git has long thrown away is nowhere, here or elsewhere.
  const have = (await must(copy, ["cat-file", "--batch-check=%(objectname) %(objecttype)"], 60_000, `${asked.join("\n")}\n`)).split("\n").filter((l) => l.endsWith(" commit")).map((l) => l.split(" ")[0]!);
  if (!have.length) return { stashes, refs: more, left: [], own };
  const beyond = (args: string[], what: string[], less: string[]) => must(copy, ["rev-list", ...args, "--stdin"], 2 * 60_000, `${[...what, ...new Set(less.map((x) => `^${x}`))].join("\n")}\n`);
  const only = (await beyond(["--parents"], have, not)).split("\n").filter(Boolean).map((l) => l.split(" "));
  const before = new Set(only.flatMap((l) => l.slice(1)));
  const left = only.map((l) => l[0]!).filter((x) => !before.has(x));
  if (left.length && !own) own = !o.elsewhere || (await beyond(["--count"], left, [...not, ...theirs])).trim() !== "0";
  return { stashes, refs: more, left, own };
}

/** Whether a tool is known to make a file again: some folder it is in, inside the copy, carries the mark of the tool that made it. `untracked`: git would take it, so only an install's or Python's own count. */
export function madeAgain(copy: string): (file: string, untracked?: boolean) => Promise<boolean> {
  const seen = new Map<string, Promise<boolean>>();
  const made = async (dir: string, untracked: boolean): Promise<boolean> => {
    const name = dir.slice(dir.lastIndexOf("/") + 1);
    return ((name === "node_modules" || !untracked) && (await rebuildable(join(copy, dir), name))) || there(join(copy, dir, "pyvenv.cfg"));
  };
  return async (file, untracked = false) => {
    const parts = file.split("/");
    if (parts.at(-2) === "__pycache__" && file.endsWith(".pyc")) return true;
    for (let i = 1; i < parts.length; i++) {
      const dir = parts.slice(0, i).join("/");
      const key = `${dir}|${untracked}`;
      if (!seen.has(key)) seen.set(key, made(dir, untracked));
      if (await seen.get(key)) return true;
    }
    return false;
  };
}

const blob = (b: Buffer, hex: number) => createHash(hex === 64 ? "sha256" : "sha1").update(`blob ${b.length}\0`).update(b).digest("hex");
/** Two files, folders or links that are the same: kind, rights, and every byte, read piece by piece. */
export async function sameEntry(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([lstat(a), lstat(b)]);
  if ((x.mode & 0o170000) !== (y.mode & 0o170000)) return false;
  if (x.isSymbolicLink()) return (await readlink(a)) === (await readlink(b));
  if ((x.mode & 0o777) !== (y.mode & 0o777)) return false;
  if (x.isDirectory()) return true;
  if (!x.isFile() || x.size !== y.size) return false;
  const fs = [await open(a)];
  try {
    fs.push(await open(b));
    const [p, q] = [Buffer.alloc(1 << 20), Buffer.alloc(1 << 20)];
    for (let at = 0; at < x.size; ) {
      const n = Math.min(p.length, x.size - at);
      const got = await Promise.all([fs[0]!.read(p, 0, n, at), fs[1]!.read(q, 0, n, at)]);
      if (got[0].bytesRead !== got[1].bytesRead || !got[0].bytesRead) return false;
      if (!p.subarray(0, got[0].bytesRead).equals(q.subarray(0, got[0].bytesRead))) return false;
      at += got[0].bytesRead;
    }
    return true;
  } finally {
    await Promise.all(fs.map((f) => f.close()));
  }
}

/**
 * Puts the save (`at`) together again beside the copy and compares, before anything is removed. The files git has: an index of HEAD with
 * the saved names taken out and the saved changes put in must be the folder as it stands, and each changed file's own bytes the saved
 * ones (a filter, as Git LFS's, keeps only a pointer). The others: unpacked, and compared byte for byte.
 */
export async function compared(copy: string, own: string, common: string, at: string, loose: string[], tip: string, sh: (cmd: string[], ms: number) => Promise<Ran>): Promise<boolean> {
  const tmp = join(at, "check");
  const env = { GIT_INDEX_FILE: join(tmp, "index"), GIT_OBJECT_DIRECTORY: join(tmp, "objects"), GIT_ALTERNATE_OBJECT_DIRECTORIES: join(common, "objects") };
  const run = (args: string[], input?: string) => git(copy, args, 10 * 60_000, input, env);
  try {
    await mkdir(env.GIT_OBJECT_DIRECTORY, { recursive: true, mode: 0o700 });
    if (tip) {
      await copyFile(join(own, "index"), env.GIT_INDEX_FILE).catch(() => {}); // what it knows of each file's time saves reading them all
      if (!(await run(["read-tree", "--reset", tip])).ok) return false;
    }
    const gone = await words(join(at, "deleted.txt"));
    if (gone && !(await run(["update-index", "-z", "--force-remove", "--stdin"], gone)).ok) return false;
    const diff = join(at, "changes.diff");
    if ((await isThere(diff)) && !(await run(["apply", "--cached", "--binary", "--whitespace=nowarn", diff])).ok) return false;
    await run(["update-index", "-q", "--refresh"]);
    const off = await run(["diff-files", "--name-only", "-z", "--ignore-submodules=dirty"]);
    if (!off.ok || off.out) return false;
    const changed = tip ? await run(["diff-index", "--cached", "--name-only", "--no-renames", "--diff-filter=d", "-z", tip]) : await run(["ls-files", "-z"]);
    const all = await run(["ls-files", "-s", "-z"]);
    if (!changed.ok || !all.ok) return false;
    const entry = new Map(zs(all.out).map((l) => [l.slice(l.indexOf("\t") + 1), l.split(" ")] as const));
    for (const f of zs(changed.out)) {
      const e = entry.get(f);
      if (!e) return false;
      if (e[0]!.startsWith("100") && blob(await readFile(join(copy, f)), e[1]!.length) !== e[1]) return false;
    }
    if (loose.length) {
      const out = join(tmp, "files");
      await mkdir(out);
      if (!(await sh(["tar", ...(await unpacks()), "-C", out, "-xzf", join(at, "files.tgz")], 60 * 60_000)).ok) return false;
      for (const f of loose) if (!(await sameEntry(join(copy, f), join(out, f)))) return false;
    }
    return true;
  } catch {
    return false;
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
/** Objects one repository here borrows from others: itself, the submodules kept in it, and those its worktrees have. Throws where that can't be read. */
export async function borrowsFrom(common: string): Promise<string[]> {
  const out: string[] = [];
  const trees = (await names(join(common, "worktrees"))).map((w) => join(common, "worktrees", w));
  const mods: string[] = [];
  for (const d of [common, ...trees]) mods.push(...(await modulesIn(d)));
  for (const d of [common, ...mods]) for (const l of (await words(join(d, "objects/info/alternates"))).split("\n")) if (l && !l.startsWith("#")) out.push(l.startsWith("/") ? l : join(d, "objects", l));
  return out;
}
/** The git folder a copy shares with its worktrees, read by hand where git won't say. Undefined: there is none any more. */
export async function commonByHand(copy: string): Promise<string | undefined> {
  const at = join(copy, ".git");
  const s = await lstat(at).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? undefined : Promise.reject(e)));
  if (!s) return undefined;
  const own = s.isFile() ? /^gitdir: (.+)$/m.exec(await words(at))?.[1]?.trim() : at;
  if (!own) return undefined;
  const dir = resolve(copy, own);
  const up = (await words(join(dir, "commondir"))).trim();
  return up ? resolve(dir, up) : dir;
}
