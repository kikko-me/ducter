// D363: where a computer's AI agents can be, so a worker (a systemd or launchd service, whose PATH
// is not the person's shell's) finds the ones the person installed themselves, and the ones Ducter
// put in its own tools folder. Three sources, widest first:
//   1. the login shell's PATH, captured when the service was installed and again when the worker
//      starts and whenever a device card asks it to look again (`$SHELL -lic`, so an nvm, fnm,
//      asdf or mise set up in .bashrc / .zshrc is in it);
//   2. the usual per-user places, looked at on every probe (no shell needed): ~/.local/bin, the
//      npm prefix in ~/.npmrc, ~/.npm-global/bin, every nvm node's bin, fnm, volta, asdf, mise,
//      bun, Homebrew on Linux (/home/linuxbrew), /usr/local/bin, /opt/homebrew/bin, and the CLI a Mac
//      app carries inside itself (DeepSeek Harness.app's dsh);
//   3. Ducter's own tools folder (<data>/tools/node/bin, <data>/tools/bin), last.
// The person's own copies come first: a Codex they installed wins over Ducter's. One exception,
// D386: when the person's own `nmem` is too old for Mem (the old Python CLI: no `connect`, no
// `doctor`) and Ducter put its own current copy in its tools folder, Ducter's `nmem` alone goes
// ahead of everything (<data>/tools/prefer holds only that one link), so Mem's plugins inside
// Claude Code and Codex find a working one. worker-mem.ts puts the link there and takes it away.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, posix, win32 } from "node:path";
import { DSH_APP_CLI, dshAppPaths, dshCredentialsFile } from "@ducter/protocol/src/dsh.ts";
import { ANTIGRAVITY } from "@ducter/protocol/src/harness-facts.ts";
import { delimiterOf, envGet, envSet, expandTilde, isAbs, joinPathDirs, pathDirs, type OsPlatform } from "@ducter/protocol/src/os-env.ts";

export interface AgentPathFs {
  exists(p: string): boolean;
  readdir(p: string): string[];
  read(p: string): string | undefined;
}

const realFs: AgentPathFs = {
  exists: existsSync,
  readdir: (p) => {
    try {
      return readdirSync(p);
    } catch {
      return [];
    }
  },
  read: (p) => {
    try {
      return readFileSync(p, "utf8");
    } catch {
      return undefined;
    }
  },
};

/** Ducter's own node (for npm-installed agents) and its own tools. */
export const toolsNodeBin = (dataDir: string) => join(dataDir, "tools", "node", "bin");
export const toolsOwnBin = (dataDir: string) => join(dataDir, "tools", "bin");
/** D386: a folder with only a link to Ducter's own `nmem`, first on PATH while the person's is too old. */
export const toolsPreferBin = (dataDir: string) => join(dataDir, "tools", "prefer");
/** Where the login shell's PATH is kept between runs. */
export const loginPathFile = (dataDir: string) => join(dataDir, "login-path");

/** A version folder name ("v22.11.0") as numbers, newest first when sorted with this. */
const byVersionDesc = (a: string, b: string) => {
  const n = (s: string) => (/(\d+)\.(\d+)\.(\d+)/.exec(s) ?? []).slice(1).map(Number);
  const x = n(a), y = n(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
  return 0;
};

/** The usual per-user places agents land (source 2), only those that exist. */
export function userAgentDirs(o: { home?: string; env?: Record<string, string | undefined>; fs?: AgentPathFs; platform?: OsPlatform } = {}): string[] {
  const home = o.home ?? homedir();
  const env = o.env ?? process.env;
  const fs = o.fs ?? realFs;
  const platform = o.platform ?? process.platform;
  if (platform === "win32") return windowsAgentDirs(home, env, fs);
  const dirs: string[] = [join(home, ".local", "bin")];
  // npm's own prefix setting, then the common hand-made one.
  const rc = fs.read(join(home, ".npmrc")) ?? "";
  const prefix = /^\s*prefix\s*=\s*(.+?)\s*$/m.exec(rc)?.[1]?.replace(/^~(?=\/)/, home).replace(/^\$\{?HOME\}?/, home);
  if (env.NPM_CONFIG_PREFIX) dirs.push(join(env.NPM_CONFIG_PREFIX, "bin"));
  if (prefix) dirs.push(join(prefix, "bin"));
  dirs.push(join(home, ".npm-global", "bin"), join(home, ".npm-packages", "bin"));
  // nvm: every installed node, the newest first (`nvm alias default` is usually it).
  const nvm = env.NVM_DIR || join(home, ".nvm");
  for (const v of fs.readdir(join(nvm, "versions", "node")).sort(byVersionDesc)) dirs.push(join(nvm, "versions", "node", v, "bin"));
  // fnm (both of its homes), volta, asdf, mise, bun, pnpm's global bin.
  for (const fnm of [join(home, ".local", "share", "fnm"), join(home, ".fnm")]) {
    for (const v of fs.readdir(join(fnm, "node-versions")).sort(byVersionDesc)) dirs.push(join(fnm, "node-versions", v, "installation", "bin"));
  }
  dirs.push(join(home, ".volta", "bin"), join(home, ".asdf", "shims"), join(home, ".local", "share", "mise", "shims"), join(home, ".bun", "bin"), join(home, ".local", "share", "pnpm"));
  // D600: agents whose own installer keeps them out of the usual bin folders.
  dirs.push(join(home, ".kimi-code", "bin"), join(home, ".opencode", "bin"), join(home, ".grok", "bin"));
  dirs.push(join(home, ".linuxbrew", "bin"), "/home/linuxbrew/.linuxbrew/bin", "/opt/homebrew/bin", "/usr/local/bin");
  // A Mac app that carries its agent's command line inside itself and never puts it on PATH:
  // DeepSeek Harness.app (0.2.2-rc.3 keeps `dsh` in Resources/runtime/cli/bin), in /Applications
  // or ~/Applications. Last, so a `dsh` the person put on PATH wins.
  for (const app of dshAppPaths(home)) dirs.push(join(app, ...DSH_APP_CLI));
  return [...new Set(dirs)].filter((d) => fs.exists(d));
}

/**
 * D684 (#270): native Windows' own per-user places. Claude Code's native installer lands in
 * %USERPROFILE%\.local\bin, Bun in %USERPROFILE%\.bun\bin, npm's global shims in %APPDATA%\npm,
 * Ducter's own bundle in %LOCALAPPDATA%\Programs\Ducter, and Git for Windows (the one prerequisite)
 * puts git.exe in %ProgramFiles%\Git\cmd. Homebrew and /usr/local have no meaning here.
 */
function windowsAgentDirs(home: string, env: Record<string, string | undefined>, fs: AgentPathFs): string[] {
  const w = win32.join;
  const appData = envGet(env, "APPDATA", "win32") || w(home, "AppData", "Roaming");
  const localAppData = envGet(env, "LOCALAPPDATA", "win32") || w(home, "AppData", "Local");
  const programFiles = envGet(env, "ProgramFiles", "win32") || "C:\\Program Files";
  const dirs: string[] = [w(home, ".local", "bin"), w(home, ".bun", "bin"), w(appData, "npm")];
  const rc = fs.read(w(home, ".npmrc")) ?? "";
  const raw = /^\s*prefix\s*=\s*(.+?)\s*$/m.exec(rc)?.[1];
  const prefix = raw ? expandTilde(raw, home, "win32") : undefined;
  if (envGet(env, "NPM_CONFIG_PREFIX", "win32")) dirs.push(envGet(env, "NPM_CONFIG_PREFIX", "win32")!);
  if (prefix) dirs.push(prefix);
  // nvm-windows: the symlink folder is the one that holds node.exe and the npm shims.
  for (const k of ["NVM_SYMLINK", "NVM_HOME"]) {
    const v = envGet(env, k, "win32");
    if (v) dirs.push(v);
  }
  dirs.push(
    w(localAppData, "Programs", "Ducter"),
    w(localAppData, "Programs", "nodejs"),
    w(programFiles, "Git", "cmd"),
    w(programFiles, "nodejs"),
    w(localAppData, "pnpm"),
    w(home, ".kimi-code", "bin"),
    w(home, ".opencode", "bin"),
    w(home, ".grok", "bin"),
  );
  return [...new Set(dirs)].filter((d) => fs.exists(d));
}

/** The login shell's PATH (source 1) as last captured, or none. */
export function savedLoginPath(dataDir: string, fs: AgentPathFs = realFs, platform: OsPlatform = process.platform): string[] {
  return (fs.read(loginPathFile(dataDir)) ?? "").trim().split(delimiterOf(platform)).filter((p) => p && isAbs(p, platform));
}

/** Pulls the PATH a login shell prints between the markers (an rc file may print anything around it). */
export function parseLoginPath(out: string, platform: OsPlatform = process.platform): string[] | undefined {
  const m = /__DUCTER_PATH__(.*?)__DUCTER_END__/s.exec(out);
  if (!m) return undefined;
  return m[1]!.trim().split(delimiterOf(platform)).filter((p) => p && isAbs(p, platform));
}

/**
 * The person's login shell's PATH: `$SHELL -lic` (interactive too, since Ubuntu's .bashrc, where
 * nvm puts itself, returns early for a non-interactive shell). Bounded at 8 s; undefined when the
 * shell fails or prints no markers. Never throws.
 */
export async function captureLoginPath(o: { shell?: string; run: (argv: string[], timeoutMs: number) => Promise<{ code: number; out: string }>; platform?: OsPlatform }): Promise<string[] | undefined> {
  // D684 (#270): never a login shell on Windows. `bash` there is usually WSL's System32
  // bash.exe, whose PATH is a Linux one; a normal logon has no $SHELL at all.
  if ((o.platform ?? process.platform) === "win32") return undefined;
  const shell = o.shell || process.env.SHELL || "/bin/sh";
  try {
    const r = await o.run([shell, "-lic", 'printf "__DUCTER_PATH__%s__DUCTER_END__" "$PATH"'], 8000);
    return parseLoginPath(r.out);
  } catch {
    return undefined;
  }
}

export function saveLoginPath(dataDir: string, dirs: string[], platform: OsPlatform = process.platform): void {
  try {
    mkdirSync(dirname(loginPathFile(dataDir)), { recursive: true });
    writeFileSync(loginPathFile(dataDir), dirs.join(delimiterOf(platform)) + "\n");
  } catch {
    /* a read-only data folder: the worker still widens from the usual places */
  }
}

/**
 * The PATH an agent probe and every task on this computer use: what the process has, then the
 * login shell's, then the usual places, then Ducter's tools folder; each once, in that order.
 * D386: Ducter's preferred nmem folder first, while it holds its link.
 */
export function agentPath(o: { dataDir: string; env?: Record<string, string | undefined>; home?: string; fs?: AgentPathFs; login?: string[]; platform?: OsPlatform }): string {
  const env = o.env ?? process.env;
  const fs = o.fs ?? realFs;
  const platform = o.platform ?? process.platform;
  // D386: Ducter's own nmem ahead, only while its link is there (a link to nothing is no link).
  const w = platform === "win32" ? win32 : posix;
  const prefer = w.join(o.dataDir, "tools", "prefer");
  const parts = [
    ...(fs.exists(w.join(prefer, platform === "win32" ? "nmem.exe" : "nmem")) ? [prefer] : []),
    ...pathDirs(env, platform).filter((p) => p !== prefer),
    ...(o.login ?? savedLoginPath(o.dataDir, fs, platform)),
    ...userAgentDirs({ ...(o.home ? { home: o.home } : {}), env, fs, platform }),
    w.join(o.dataDir, "tools", "node", "bin"),
    w.join(o.dataDir, "tools", "bin"),
  ];
  return joinPathDirs(parts.filter(Boolean), platform);
}

/** Sets env.PATH to agentPath (so Bun.which, every probe and every task's spawn see the same). */
export function widenAgentPath(o: Parameters<typeof agentPath>[0] & { env?: Record<string, string | undefined> }): boolean {
  const env = o.env ?? process.env;
  const platform = o.platform ?? process.platform;
  const next = agentPath(o);
  if (next === envGet(env, "PATH", platform)) return false;
  envSet(env, "PATH", next, platform);
  return true;
}

/**
 * The other side of widenAgentPath, when a home stops: this data folder's own tools folders
 * leave PATH. A process that starts many homes one after another (the partner eval, a test run)
 * otherwise carries every one's folders on, and every later look and spawn walks them all.
 */
export function narrowAgentPath(o: { dataDir: string; env?: Record<string, string | undefined>; platform?: OsPlatform }): boolean {
  const env = o.env ?? process.env;
  const platform = o.platform ?? process.platform;
  const w = platform === "win32" ? win32 : posix;
  const tools = w.join(o.dataDir, "tools");
  const norm = (d: string) => (platform === "win32" ? d.toLowerCase().replace(/[\\/]+$/, "") : d.replace(/\/+$/, ""));
  const root = norm(tools);
  const inside = (d: string) => norm(d) === root || norm(d).startsWith(`${root}${w.sep}`);
  const dirs = pathDirs(env, platform);
  const kept = dirs.filter((d) => !inside(d));
  if (kept.length === dirs.length) return false;
  envSet(env, "PATH", joinPathDirs(kept, platform), platform);
  return true;
}

/**
 * D1307: who is signed in, in Claude Code's own file, as a word that moves only when that does. Claude Code writes the file
 * every few seconds while anyone uses it (counts, caches, tips): its time says nothing about a sign-in. Read only when the
 * time moved; half a file (it is being written) or none to read leaves what was said before.
 */
const claudeSaid = new Map<string, { at: number; said: string }>();
function claudeSignIn(path: string, at: number | undefined, read: (p: string) => string): string {
  if (at === undefined) return claudeSaid.delete(path), "";
  const was = claudeSaid.get(path);
  if (was?.at === at) return was.said;
  let said = was?.said ?? "";
  try {
    const c = JSON.parse(read(path)) as { oauthAccount?: { accountUuid?: string; organizationUuid?: string }; primaryApiKey?: string };
    said = Bun.hash(JSON.stringify([c.oauthAccount?.accountUuid, c.oauthAccount?.organizationUuid, !!c.primaryApiKey])).toString(36);
  } catch {
    return said; // asked again at the next look
  }
  claudeSaid.set(path, { at, said });
  return said;
}

/**
 * D1307: asks every agent after a change, at once the first time and then at most once in `gapMs`, and never while the last
 * ask is still out. Each ask starts a dozen programs: a file that keeps moving must not keep them starting. The last change is
 * never lost: it is asked about when the gap is over.
 */
export function atMostEvery(ask: () => unknown, gapMs = 60_000): { changed(): void; stop(): void } {
  let last = -Infinity;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let owed = false;
  const go = () => {
    timer = undefined;
    if (busy) return void (owed = true);
    (busy = true), (owed = false), (last = performance.now());
    void (async () => ask())()
      .catch(() => {})
      .then(() => ((busy = false), owed && changed()));
  };
  const changed = () => {
    if (timer) return;
    const wait = last + gapMs - performance.now();
    if (wait <= 0) return go();
    timer = setTimeout(go, wait);
    (timer as { unref?: () => void }).unref?.();
  };
  return { changed, stop: () => (clearTimeout(timer), (timer = undefined), (owed = false)) };
}

/**
 * A cheap fingerprint of this computer's agents (no process started): where each agent's command
 * is on the widened PATH and when it last changed, and when each sign-in file last changed. The
 * worker looks every few seconds and probes for real only when it moves, so an agent installed or
 * signed in by hand in a terminal shows on its card within seconds.
 */
export function agentSignature(o: { dataDir: string; home?: string; env?: Record<string, string | undefined>; which: (cmd: string) => string | null; mtime?: (p: string) => number | undefined; read?: (p: string) => string }): string {
  const home = o.home ?? homedir();
  const env = o.env ?? process.env;
  const mtime =
    o.mtime ??
    ((p: string) => {
      try {
        return statSync(p).mtimeMs;
      } catch {
        return undefined;
      }
    });
  // D600: the four new commands too (agent is Cursor's CLI, not what Ducter runs; its SDK is its own).
  const cmds = ["claude", "codex", "pi", "dsh", "agy", "agent", "devin", "kimi", "kimi-code", "opencode", "dima", "dim-nightly", "dimn", "bub", "grok", "cursor-agent", "node"].map((c) => {
    const p = o.which(c);
    return `${c}=${p ?? ""}@${p ? (mtime(p) ?? "") : ""}`;
  });
  const files = [
    join(env.CODEX_HOME || join(home, ".codex"), "auth.json"),
    join(env.CLAUDE_CONFIG_DIR || join(home, ".claude"), ".credentials.json"),
    join(env.PI_CODING_AGENT_DIR || join(home, ".pi", "agent"), "auth.json"),
    join(env.PI_CODING_AGENT_DIR || join(home, ".pi", "agent"), "models.json"),
    // D371: DeepSeek Harness's own (its desktop app's 登录 or a key saved there lands here).
    dshCredentialsFile(env, home),
    // D416: agy at its official place (found even off PATH) and the desktop app (so "the app, not
    // its command line" changes when either does). D594: never where agy keeps its sign-in.
    join(home, ...ANTIGRAVITY.bin),
    join("/Applications", ANTIGRAVITY.app),
    // D600: where the four keep their sign-ins (presence/mtime only, never read). Cursor's SDK and
    // its CLI are separate stores; Kimi's OAuth file is what its ACP status reads.
    join(home, ".cursor", "sdk", "auth.json"),
    // D630: the pinned @cursor/sdk in Ducter's tools folder, so installing it moves the card.
    join(o.dataDir, "tools", "node", "lib", "node_modules", "@cursor", "sdk", "package.json"),
    join(o.dataDir, "tools", "node", "node_modules", "@cursor", "sdk", "package.json"),
    join(env.XDG_DATA_HOME || join(home, ".local", "share"), "opencode", "auth.json"),
    join(env.KIMI_CODE_HOME || join(home, ".kimi-code"), "credentials", "kimi-code.json"),
    // D1299: Grok Build's sign-in.
    join(env.GROK_HOME || join(home, ".grok"), "auth.json"),
    // D625: Dim's default home (its sign-in and provider catalog live in one SQLite there).
    // The folder's mtime is watched, never its contents; --home elsewhere is not watched.
    join(home, ".dimcode-alpha"),
    join(o.dataDir, "keys.env"),
  ].map((f) => `${f}@${mtime(f) ?? ""}`);
  const claude = join(env.CLAUDE_CONFIG_DIR || home, ".claude.json");
  const who = claudeSignIn(claude, mtime(claude), o.read ?? ((p) => readFileSync(p, "utf8")));
  return [...cmds, ...files, `${claude}@${who}`].join("|");
}
