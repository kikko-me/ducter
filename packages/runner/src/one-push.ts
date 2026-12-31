// D1277: the one way a branch leaves this computer. Every push Ducter makes is sendBranch: one named branch to one
// named repository, whatever the git settings of the place say, because a task can write those.
//
// Where it goes is worked out once, by git itself, with every level of settings and every rewrite taken into
// account, and read as host + owner + repository. Then the branch goes to that very address from an empty
// repository of Ducter's own that only borrows the place's objects. Its settings are the ones read a moment
// before: how to sign in and reach a host, and nothing that names a remote, a branch, a refspec or a rewrite
// (KEEP, by name; the rest isn't there). So what is written into the place in between changes nothing either.
//
// Never --force, a deletion, a tag, a submodule, the repository's default branch or the task's base.
//
// The place's own pre-push hook runs as it always did (as the person, in the place, with none of Ducter's keys), because
// Git LFS sends its files there and teams check there: `hooks` starts it with the words git gives one. No git that
// reads the place's settings speaks to a server. A hook is a program: what it sends by itself is its own. A task's own
// clone in its scratch folder runs none (clone-push.ts).
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { FirstPush } from "@ducter/protocol/src/untrusted.ts";
import { gitEnv } from "@ducter/protocol/src/tool-env.ts";
import { gitWithin, type Limit } from "./long-git.ts";
import { git } from "./places.ts";

export interface SendBranch {
  /** The place: a working copy, or its repository. */
  cwd: string;
  branch: string;
  /** The branch the work goes into: never pushed. */
  base?: string;
  /** Only to this repository, as `to` of an earlier push said it. */
  to?: string;
  /** The person was told that it may become the repository's own branch, and why. Only then, and only while that is so. any: they moved the task themselves, so no card said it. */
  first?: FirstPush | "any";
  /** The one address, already checked by the caller (clone-push.ts); absent: the place's origin. */
  address?: string;
  /** Look that its submodules can be got, and run the place's pre-push hook, first. */
  hooks?: boolean;
  /** Leave the place knowing where its branch went, as `git push -u` does. */
  track?: boolean;
  limit: Limit;
}

export type Sent =
  /** already: it was there at this commit. */
  | { ok: true; to: string; sha: string; already?: true }
  /** elsewhere: it would have gone to another repository, or it can't be told which. own: the repository's own branch. trust: only the place says which certificate to take. */
  | { ok: false; why: "no_remote" | "no_branch" | "elsewhere" | "own" | "trust" | "git" | "unseen"; to?: string; err: string };

type Setting = { scope: string; key: string; value: string | undefined };
/** Settings that can't be the place's own: the person's, the computer's, or given to this very process. */
const PERSONS = new Set(["system", "global", "command"]);
const KEEP = /^(?:credential\.|http\.|safe\.|pack\.|core\.(?:sshcommand|askpass|longpaths|compression|bigfilethreshold)$|ssh\.variant$)/;
/**
 * What the place itself may not say, for any host, because it would let another machine answer for it: whether and by
 * what a certificate is checked, where a name leads, where a redirect may go, how ssh is given its port. The person's
 * own settings may, and a client's own certificate and key only say who asks.
 */
const TRUST = /^(?:http\.(?:.*\.)?(?:(?!ssl(?:cert|key|certtype|keytype|certpasswordprotected)$)ssl\w*|schannel\w*|proxyssl\w*|pinnedpubkey|followredirects|curloptresolve)|ssh\.variant)$/;
/** In the clear a proxy is the host. */
const PROXY = /^http\.(?:.*\.)?proxy$/;

/** Every setting git would use here, with whose it is; undefined: it can't be read. */
export async function settingsOf(cwd: string): Promise<Setting[] | undefined> {
  const r = await git(cwd, ["config", "--list", "--show-scope", "-z"]);
  if (!r.ok) return undefined;
  const x = r.out.split("\0");
  const all: Setting[] = [];
  for (let i = 0; i + 1 < x.length; i += 2) {
    const at = x[i + 1]!.indexOf("\n");
    all.push({ scope: x[i]!.trim(), key: at < 0 ? x[i + 1]! : x[i + 1]!.slice(0, at), value: at < 0 ? undefined : x[i + 1]!.slice(at + 1) });
  }
  return all;
}
/** Those the place itself holds, at any level (its config, its worktree's, a file either includes). */
export const placesOwn = (all: Setting[]): Setting[] => all.filter((s) => !PERSONS.has(s.scope));

export interface Address {
  /** As written: ssh looks it up in the person's settings with its case. Absent: a folder on this computer. */
  host?: string;
  port?: string;
  ssh: boolean;
  /** Owner and repository, or the folder. */
  path: string;
}
/** An address as its parts, read strictly: undefined for anything two programs could read differently. */
export function addressOf(url: string, cwd = "/"): Address | undefined {
  const HOST = "([A-Za-z0-9][A-Za-z0-9._-]*|\\[[0-9A-Fa-f:]+\\])";
  if (/[\s\x00-\x1f\x7f]/.test(url.replace(/ /g, "")) || /^[\w+.-]*::/.test(url) || url.startsWith("-")) return undefined;
  const path = (p: string) => p.replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.git$/i, "");
  const web = new RegExp(`^(https?|ssh|git\\+ssh|ssh\\+git|git)://(?:[^@/\\\\]*@)?${HOST}(?::(\\d+))?/([^\\\\?#]+)$`, "i").exec(url);
  if (web) {
    const ssh = /ssh/i.test(web[1]!);
    const usual = ssh ? "22" : /^https$/i.test(web[1]!) ? "443" : /^http$/i.test(web[1]!) ? "80" : "9418";
    return { host: web[2]!, ...(web[3] && web[3] !== usual ? { port: web[3] } : {}), ssh, path: path(web[4]!) };
  }
  if (/^file:\/\//i.test(url)) return /^file:\/\/\/[^%?#]+$/i.test(url) ? { ssh: false, path: url.slice(7) } : undefined;
  if (/^[A-Za-z][\w+.-]*:\/\//.test(url)) return undefined;
  const folder = isAbsolute(url) || /^[A-Za-z]:[\\/]/.test(url);
  const scp = folder ? null : new RegExp(`^(?:[^@/:\\\\]+@)?${HOST}:([^\\\\]+)$`).exec(url);
  if (scp) return { host: scp[1]!, ssh: true, path: path(scp[2]!) };
  return url.trim() ? { ssh: false, path: folder ? url : resolve(cwd, url) } : undefined;
}

/** The hosts' own other names, for ssh through a firewall. */
const SAME: Record<string, string> = { "ssh.github.com": "github.com", "www.github.com": "github.com", "altssh.gitlab.com": "gitlab.com", "altssh.bitbucket.org": "bitbucket.org" };
const hostOf = (host: string): string => ((h) => SAME[h] ?? h)(host.toLowerCase());
/** One repository's one name: owner/repo on github.com, host/path elsewhere, a folder as it is; undefined: no repository's. */
export function nameOf(a: Address): string | undefined {
  if (!a.host) return a.path;
  const host = hostOf(a.host);
  // GitHub's names have no case, and are exactly an owner and a repository.
  if (host === "github.com") return /^[\w.-]+\/[\w.-]+$/.test(a.path) && !/(^|\/)\.{1,2}(\/|$)/.test(a.path) ? a.path : undefined;
  return a.path ? `${host}${a.port ? `:${a.port}` : ""}/${a.path}` : undefined;
}
export const sameRepository = (a: string, b: string): boolean => a === b || (/^[\w.-]+\/[\w.-]+$/.test(a) && a.toLowerCase() === b.toLowerCase());

/** The words of an ssh command; undefined: another program. From the place itself, only words that choose a key or a file of the person's own. */
function plainSsh(command: string, persons: boolean): string[] | undefined {
  const home = homedir();
  const words: string[] = [];
  const word = /\s*(?:"([^"$`\\]*)"|'([^']*)'|([^\s"'`;&|<>()$\\]+|\$HOME[^\s"'`;&|<>()$\\]*))(?=\s|$)/y;
  while (word.lastIndex < command.trimEnd().length) {
    const m = word.exec(command);
    if (!m) return undefined;
    words.push(m[1] ?? m[2] ?? m[3]!.replace(/^(?:~|\$HOME)(?=\/|$)/, home));
  }
  const [bin, ...rest] = words;
  if (!bin || !/^(?:ssh|ssh\.exe|\/usr\/bin\/ssh|[A-Za-z]:\/Windows\/System32\/OpenSSH\/ssh\.exe)$/i.test(bin)) return undefined;
  for (let i = 0; !persons && i < rest.length; i++) {
    const w = rest[i]!;
    if (/^-[qv46Tax]+$/.test(w)) continue;
    if (w === "-i") i++;
    else if (w === "-F") {
      const f = resolve(rest[++i] ?? "");
      if (f !== "/dev/null" && !f.startsWith(join(home, ".ssh") + "/")) return undefined;
    } else if (w === "-o" || w.startsWith("-o")) {
      if (!/^(?:IdentitiesOnly|IdentityFile|IdentityAgent|AddKeysToAgent|UseKeychain|BatchMode|ConnectTimeout|ServerAlive\w+|LogLevel|PreferredAuthentications)[= ]/i.test(w === "-o" ? (rest[++i] ?? "") : w.slice(2))) return undefined;
    } else return undefined;
  }
  return [bin, ...rest];
}

/** The host an ssh name stands for in the person's ssh settings (`Host work` → github.com). */
async function sshHost(host: string, words: string[]): Promise<string> {
  try {
    const p = Bun.spawn([...words, "-G", host], { stdin: "ignore", stdout: "pipe", stderr: "ignore", env: gitEnv() });
    const late = setTimeout(() => p.kill(), 10_000);
    const out = await new Response(p.stdout).text();
    clearTimeout(late);
    return ((await p.exited) === 0 && /^hostname (\S+)$/m.exec(out)?.[1]?.toLowerCase()) || host;
  } catch {
    return host;
  }
}

export interface Goes {
  /** The address itself, and the repository's name. */
  address: string;
  to: string;
  settings: Setting[];
}
/** Where the place's origin would take a push now, every setting counted; or why that can't be told. */
export async function goesTo(cwd: string, given?: string): Promise<Goes | Extract<Sent, { ok: false }>> {
  const no = (err: string, to?: string) => ({ ok: false as const, why: "elsewhere" as const, err, ...(to ? { to } : {}) });
  const settings = await settingsOf(cwd);
  if (!settings) return no("Ducter couldn't read this repository's git settings");
  const own = placesOwn(settings);
  // GIT_SSH_COMMAND is the person's own, and git uses it before any setting.
  const env = gitEnv() as Record<string, string | undefined>;
  const command = settings.findLast((s) => s.key === "core.sshcommand");
  const words = plainSsh(env.GIT_SSH_COMMAND ?? command?.value ?? "ssh", !!env.GIT_SSH_COMMAND || !command || PERSONS.has(command.scope));
  const named = async (url: string): Promise<string | undefined> => {
    const a = addressOf(url, cwd);
    if (!a) return undefined;
    if (a.ssh && !env.GIT_SSH_COMMAND && command && !PERSONS.has(command.scope) && !words) return undefined;
    return nameOf(a.ssh && words && !env.GIT_SSH ? { ...a, host: await sshHost(a.host!, words) } : a);
  };
  const rewrites = own.some((s) => /^url\..*\.(?:push)?insteadof$/.test(s.key));
  if (given && rewrites) return no("this repository's own git settings rewrite addresses");
  let address = given && rewritten(given, settings);
  if (!address) {
    const all = await git(cwd, ["remote", "get-url", "--push", "--all", "origin"]);
    const each = [...new Set(all.out.split("\n").filter(Boolean))];
    if (!all.ok || !each.length) return { ok: false, why: "no_remote", err: all.err };
    if (each.length > 1) return no(`its origin pushes to ${each.length} places at once: ${(await Promise.all(each.map(async (u) => (await named(u)) ?? "one Ducter can't read"))).join(" and ")}`);
    address = each[0]!;
  }
  // The person's own rewrite of an address given is only the way there.
  const to = await named(given ?? address);
  if (!to) return no("Ducter can't tell which repository its origin is");
  // A rewrite the place itself holds may choose the way there, never another repository. The person's own may.
  if (rewrites) {
    const raw = (settings.findLast((s) => s.key === "remote.origin.pushurl") ?? settings.findLast((s) => s.key === "remote.origin.url"))?.value;
    const said = raw ? await named(raw) : undefined;
    if (!said || !sameRepository(said, to)) return no(`this repository's own git settings send ${said ?? "its origin"} to ${to}`, to);
  }
  const a = addressOf(address, cwd);
  if (!a) return no("Ducter can't tell which repository its origin is");
  // GitHub is https or ssh, whatever scheme, port or other name of its own is written; a folder goes by its whole path,
  // since the push runs from another repository.
  if (a.host && !a.ssh && hostOf(a.host) === "github.com") return { address: `https://${/^[a-z]+:\/\/([^@/]*@)?/i.exec(address)?.[1] ?? ""}github.com/${a.path}.git`, to, settings };
  return { address: a.host || /^file:/i.test(address) ? address : a.path, to, settings };
}

/** Which folder an address is right now; undefined: none, or it isn't a folder's. */
function folderAt(address: string, cwd: string): string | undefined {
  const a = addressOf(address, cwd);
  if (!a || a.host) return undefined;
  try {
    const path = realpathSync(/^file:/i.test(address) ? fileURLToPath(address) : a.path);
    const s = statSync(path, { bigint: true });
    return `${path} ${s.dev} ${s.ino}`;
  } catch {
    return undefined;
  }
}

/** An address as git would push to it: the longest `pushInsteadOf` that fits, else the longest `insteadOf`. */
function rewritten(url: string, settings: Setting[]): string {
  for (const kind of [".pushinsteadof", ".insteadof"]) {
    let best: { from: string; to: string } | undefined;
    for (const { key, value } of settings) if (value && key.startsWith("url.") && key.endsWith(kind) && url.startsWith(value) && value.length > (best?.from.length ?? 0)) best = { from: value, to: key.slice(4, -kind.length) };
    if (best) return best.to + url.slice(best.from.length);
  }
  return url;
}

/** What the push may use of the settings read above. */
function kept(settings: Setting[], address: string): [string, string][] {
  const clear = !/^https:/i.test(address);
  return settings.flatMap((s): [string, string][] => {
    if (!KEEP.test(s.key)) return [];
    if (!PERSONS.has(s.scope) && (TRUST.test(s.key) || (clear && PROXY.test(s.key)) || (/\.extraheader$/.test(s.key) && /^\s*host\s*:/i.test(s.value ?? "")))) return [];
    return [[s.key, s.value ?? "true"]];
  });
}

/** git's own environment with those settings, and no other setting from anywhere. */
function onlyWith(settings: [string, string][]): Record<string, string> {
  const env = Object.fromEntries(Object.entries(gitEnv()).filter(([k, v]) => v !== undefined && !/^GIT_(?:CONFIG|DIR$|COMMON_DIR$|WORK_TREE$|INDEX_FILE$|OBJECT_DIRECTORY$|ALTERNATE_|NAMESPACE$|PREFIX$|SHALLOW_FILE$)/.test(k))) as Record<string, string>;
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null", GIT_CONFIG_COUNT: String(settings.length), GIT_OPTIONAL_LOCKS: "0" });
  settings.forEach(([k, v], i) => Object.assign(env, { [`GIT_CONFIG_KEY_${i}`]: k, [`GIT_CONFIG_VALUE_${i}`]: v }));
  return env;
}

/** An empty repository of Ducter's own to speak to that address from, with nothing of the place's but how to sign in there. */
async function speaker(cwd: string, goes: Goes, limit: Limit, more: string[] = []) {
  const { address } = goes;
  const from = mkdtempSync(join(tmpdir(), "ducter-push-"));
  const partial = placesOwn(goes.settings).some((s) => s.key === "extensions.partialclone" || /^remote\..*\.promisor$/.test(s.key));
  const env = onlyWith([...kept(goes.settings, address), ...(partial ? ([["remote.ducter.url", address], ["remote.ducter.promisor", "true"]] as [string, string][]) : [])]);
  // From the place's folder (a credential helper may name a file there), in the repository made here.
  const here = (...args: string[]) => gitWithin(cwd, [`--git-dir=${from}`, ...args], limit, env);
  const end = () => rmSync(from, { recursive: true, force: true });
  const made = await gitWithin(cwd, ["init", "--quiet", "--bare", "--template=", ...more, from], limit, env).catch((err) => (end(), Promise.reject(err)));
  // Nothing at all there: no branch, no tag.
  const empty = async () => ((r) => r.ok && !r.out)(await here("ls-remote", address));
  /** What the repository says of its own branch and of this one. */
  const seen = async (ref: string) => {
    const r = await here("ls-remote", "--symref", address, "HEAD", ref);
    const lines = r.out.split("\n").map((l) => l.trim().split(/\s+/));
    // Two kinds of line: `ref: <branch> HEAD`, and `<commit> <name>`.
    const commit = (name: string) => lines.find((x) => x.length === 2 && x[0] !== "ref:" && x[1] === name)?.[0];
    const [own, head, at] = [lines.find((x) => x.length === 3 && x[0] === "ref:" && x[2] === "HEAD")?.[1], commit("HEAD"), commit(ref)];
    // An old server doesn't name its own branch: the one at the same commit may be it. One whose own branch isn't there
    // names none either, so any branch that isn't there either may be it: that is only told apart from a repository with nothing in it.
    const is = !r.ok ? "unread" : head ? ((own ? own === ref : at === head) ? "own" : "open") : at ? "open" : (await empty()) ? "empty" : "unsure";
    return { ...r, at, is } as const;
  };
  return { from, partial, here, made, seen, end };
}
const ownWords = (branch: string, to: string) => `${branch} is ${to}'s own branch`;
const MAY_BE: Record<FirstPush, (branch: string, to: string) => string> = {
  empty: (branch, to) => `${to} is empty, and ${branch} would become its first branch`,
  unsure: (branch, to) => `Ducter can't tell which branch of ${to} is its main one, and ${branch} could become it`,
};

/** What git said when it wouldn't take a host's certificate and only the place names one: what that means, and what the person can do. */
function certificate(err: string, goes: Goes): string | undefined {
  const named = placesOwn(goes.settings).findLast((s) => /^http\.(?:.*\.)?sslca(?:info|path)$/.test(s.key) && s.value);
  if (!named || !/certificate|\bSSL\b/i.test(err)) return undefined;
  const at = /^https:\/\/(?:[^@/]*@)?[^/]+\//i.exec(goes.address)?.[0].replace(/\/\/[^@/]*@/, "//") ?? "";
  const key = /path$/.test(named.key) ? "sslCAPath" : "sslCAInfo";
  return `the certificate for ${goes.to.split("/")[0]} is named only in this repository's own git settings, and Ducter takes that only from the person's own. If they trust it, they can run: git config --global "http.${at}.${key}" "${named.value}"`;
}

/** The place's pre-push hook, wherever its settings keep it, started by git's own shell with the words git gives one. */
const HOOK = `!f() { h=$(git rev-parse --git-path hooks/pre-push) || exit 1; [ -x "$h" ] && [ ! -d "$h" ] || exit 0; case $h in */*) ;; *) h=./$h;; esac; exec "$h" "$1" "$2" <"$3"; }; f`;

/**
 * Asks the place's pre-push checks. Newer gits keep them in the settings too (`hook.<name>.event`), and `git hook run`
 * runs those with the file's. A git without it has only the file.
 */
async function prePush(cwd: string, address: string, line: string, limit: Limit) {
  const can = await gitWithin(cwd, ["hook", "-h"], limit);
  return `${can.out}${can.err}`.includes("--to-stdin")
    ? gitWithin(cwd, ["hook", "run", "--ignore-missing", `--to-stdin=${line}`, "pre-push", "--", "origin", address], limit)
    : gitWithin(cwd, ["-c", `alias.ducter-pre-push=${HOOK}`, "ducter-pre-push", "origin", address, line], limit);
}

/** Submodules at a commit no remote of theirs has, in what goes out: nobody else could get it. In git's own words (integrate.ts reads them). */
async function unsentModules(cwd: string, sha: string, limit: Limit): Promise<string | undefined> {
  const log = await gitWithin(cwd, ["-c", "log.showSignature=false", "log", "--format=", "--raw", "--no-abbrev", "--no-renames", "--no-ext-diff", "--no-color", "--ignore-submodules=none", "-m", "-z", sha, "--not", "--remotes=origin"], limit);
  if (!log.ok) return log.err || "git log failed";
  const at = new Map<string, Set<string>>();
  for (const m of log.out.matchAll(/:\d{6} 160000 [0-9a-f]+ ([0-9a-f]+) \w+\0([^\0]+)/g)) at.set(m[2]!, (at.get(m[2]!) ?? new Set()).add(m[1]!));
  const missing: string[] = [];
  for (const [path, commits] of at) {
    const sub = join(cwd, path);
    // Not here: nothing in it was made here.
    if (!existsSync(join(sub, ".git"))) continue;
    const left = await gitWithin(sub, ["rev-list", "-n", "1", ...commits, "--not", "--remotes"], limit);
    if (left.ok && left.out) missing.push(path);
  }
  return missing.length ? `The following submodule paths contain changes that can\nnot be found on any remote:\n${missing.map((p) => `  ${p}`).join("\n")}\n` : undefined;
}

/** Sends the branch, or says why nothing went. Throws TooLong past its limit, as gitWithin does. */
export async function sendBranch(o: SendBranch): Promise<Sent> {
  const { cwd, branch, limit } = o;
  const ref = `refs/heads/${branch}`;
  if (branch.startsWith("-") || !(await git(cwd, ["check-ref-format", ref])).ok) return { ok: false, why: "no_branch", err: `${branch} isn't a branch's name` };
  const goes = await goesTo(cwd, o.address);
  if ("ok" in goes) return goes;
  const { address, to } = goes;
  const no = (why: "elsewhere" | "own" | "trust" | "git" | "unseen" | "no_branch", err: string): Sent => ({ ok: false, why, to, err });
  if (o.to && !sameRepository(o.to, to)) return no("elsewhere", `it would go to ${to} now, not to ${o.to}`);
  if (branch === o.base) return no("own", `${branch} is the branch the work goes into`);
  const head = await git(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  if (!head.ok || !head.out) return no("no_branch", `there is no branch ${branch}`);
  const sha = head.out;
  const [objects, shallow, format] = (await Promise.all([["--git-path", "objects"], ["--git-path", "shallow"], ["--show-object-format"]].map((a) => git(cwd, ["rev-parse", ...a])))).map((r) => (r.ok ? r.out : ""));
  if (!objects) return no("git", "Ducter couldn't read this repository's objects");

  const { from, partial, here, made, seen, end } = await speaker(cwd, goes, limit, format === "sha256" ? ["--object-format=sha256"] : []);
  try {
    if (!made.ok) return no("git", made.err);
    mkdirSync(join(from, "objects", "info"), { recursive: true });
    writeFileSync(join(from, "objects", "info", "alternates"), `${resolve(cwd, objects)}\n`);
    if (shallow && existsSync(resolve(cwd, shallow))) copyFileSync(resolve(cwd, shallow), join(from, "shallow"));
    if (partial) for (const [k, v] of [["core.repositoryformatversion", "1"], ["extensions.partialclone", "ducter"]] as const) await here("config", k, v);
    const placed = await here("update-ref", ref, sha);
    if (!placed.ok) return no("git", placed.err);

    const now = await seen(ref);
    if (now.is === "unread") return ((c) => (c ? no("trust", c) : no("git", now.err)))(certificate(now.err, goes));
    // It may become the repository's own branch: only when that is what they said Go to.
    const may = now.is === "empty" || now.is === "unsure" ? now.is : undefined;
    const told = o.first === "any" ? may : o.first;
    if (may && told !== may) return no("elsewhere", MAY_BE[may](branch, to));
    // It went on the try before, and only the reading back failed.
    if (told && now.at === sha) return await done(o, { ok: true, to, sha, already: true });
    if (told !== may) return no("elsewhere", told === "empty" ? `${to} isn't empty any more` : `${to} isn't as the card said any more`);
    if (now.is === "own") return no("own", ownWords(branch, to));
    if (now.at === sha) return await done(o, { ok: true, to, sha, already: true });
    const folder = folderAt(address, cwd);
    if (o.hooks) {
      const missing = await unsentModules(cwd, sha, limit);
      if (missing) return no("git", missing);
      const line = join(from, "pre-push-line");
      writeFileSync(line, `${ref} ${sha} ${ref} ${now.at ?? "0".repeat(sha.length)}\n`);
      const said = await prePush(cwd, address, line, limit);
      if (!said.ok) return no("git", said.err || said.out || "the repository's own pre-push check said no");
    }
    if (folderAt(address, cwd) !== folder) return no("elsewhere", `${to} is another folder now`);
    // The hook may have taken a while.
    if (told && (await seen(ref)).is !== told) return no("elsewhere", `${to} changed meanwhile`);
    const pushed = await here("push", "--no-verify", "--no-follow-tags", "--recurse-submodules=no", address, `${ref}:${ref}`);
    if (!pushed.ok) return no("git", pushed.err);
    // Pushed means the repository holds the commit now, read back from it (D973).
    const back = await seen(ref);
    if (back.at !== sha) return no("unseen", back.at ? `it has ${back.at.slice(0, 7)}` : "");
    return await done(o, { ok: true, to, sha });
  } finally {
    end();
  }
}

/** What `git push -u` leaves behind: origin's branch as it is now, and the branch following it. */
async function done(o: SendBranch, sent: Extract<Sent, { ok: true }>): Promise<Sent> {
  if (!o.track) return sent;
  const maps = await git(o.cwd, ["config", "--get-all", "remote.origin.fetch"]);
  if (!maps.out.split("\n").includes("+refs/heads/*:refs/remotes/origin/*")) return sent;
  await git(o.cwd, ["update-ref", "--no-deref", `refs/remotes/origin/${o.branch}`, sent.sha]);
  await git(o.cwd, ["branch", `--set-upstream-to=origin/${o.branch}`, o.branch]);
  return sent;
}

/** Where a push from a place would go now, read as the task asks: what its card says and its Go is for. */
export interface PushTo {
  /** The repository (`Question.to`); absent: nothing would go, and `why`. */
  to?: string;
  /** It may become the repository's own branch (`Question.first`). */
  first?: FirstPush;
  why?: string;
  /** The folder the question named is the task's own copy: its own branch is meant. */
  own?: true;
  /** Else that folder by its one real path. */
  dir?: string;
}
/** How long a repository has to answer: a task waits for it as it asks. One that doesn't isn't called empty. */
const ASK_MS = 6_000;
export async function pushTarget(cwd: string, branch: string, address?: string): Promise<PushTo> {
  const goes = await goesTo(cwd, address);
  if ("ok" in goes) return { why: goes.why === "no_remote" ? "this repository has no origin to push to" : goes.err };
  const { to } = goes;
  let s: Awaited<ReturnType<typeof speaker>> | undefined;
  try {
    s = await speaker(cwd, goes, { ms: ASK_MS });
    const now = await s.seen(`refs/heads/${branch}`);
    const cert = now.is === "unread" ? certificate(now.err, goes) : undefined;
    return cert ? { why: cert } : now.is === "own" ? { why: ownWords(branch, to) } : now.is === "empty" || now.is === "unsure" ? { to, first: now.is } : { to };
  } catch {
    return { to };
  } finally {
    s?.end();
  }
}
