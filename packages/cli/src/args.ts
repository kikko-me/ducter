// Argument parsing for `ducter`. Pure: no env, no I/O, so it is easy to test.

export type Command = "up" | "open" | "doctor" | "status" | "version" | "help" | "pair" | "devices" | "service" | "domain" | "tailscale" | "worker" | "uninstall" | "report" | "merge" | "undo" | "task" | "say" | "tail" | "answer" | "connect" | "disconnect" | "update" | "ability" | "browser" | "anywhere" | "git" | "reach" | "key" | "proactive" | "repairs" | "profile" | "usage" | "move" | "worktrees" | "import" | "plugin" | "partner" | "take" | "keep" | "auto" | "hold" | "updater" | "backup";

export interface Args {
  command: Command;
  port?: number;
  dataDir?: string;
  desktop: boolean; // false with --no-desktop
  json: boolean;
  verbose?: boolean; // doctor --verbose: every agent Ducter can think with, not only the two a person starts with
  headless?: boolean; // a server: no desktop, never opens anything
  worker?: boolean; // service install --worker; pair --worker (hidden alias: a code fixed to a worker)
  host?: string; // interface to bind; only ever set on purpose
  name?: string; // this device's name when joining as a worker
  join?: string; // worker: the main process's address (`ducter worker <address>`; --join is a hidden alias)
  code?: string; // worker: a pairing code
  service?: boolean; // worker --service (D347): also install the worker service
  rest?: string[]; // words after devices / service (e.g. "revoke <id>")
  all?: boolean; // uninstall --all: everything, not only the background item
  dryRun?: boolean; // uninstall --dry-run: only the plan
  yes?: boolean; // uninstall --all --yes: no typed confirmation
  includeConversation?: boolean; // report --include-conversation
  out?: string; // report --out <dir>
  repo?: string; // task --repo <dir> (or "none": no particular place); auto --repo <owner/name>
  dir?: string; // auto --dir <dir>: where the Auto files live
  prune?: boolean; // auto apply --prune: end the Autos whose files were deleted
  force?: boolean; // auto import --force: import from a path with changes that aren't committed
  agent?: string; // task --agent <name>: who does it (pinned for this task)
  effort?: string; // task --effort <level>: how hard it thinks (D202; one of the model's own levels)
  base?: string; // task --base <branch>: what it starts from
  timeout?: number; // say --timeout <seconds>
  remove?: boolean; // domain --remove: take Ducter's site out of Caddy; tailscale --remove: stop serving it
  anyway?: boolean; // ability add browser --anyway: in Ducter's container, having read what it means
  print?: boolean; // domain <name> --print: only print the Caddy block
  dnsCheck?: boolean; // false with domain --no-dns-check
  local?: boolean; // --local: a home command acts on this machine's Ducter (D147)
  home?: string; // --home <address>: a home command goes there, this once (D147)
  check?: boolean; // update --check: only report
  agents?: boolean; // update --agents: the AI agents' own versions (D156)
  to?: string; // update --to <version>: this version, even an older one
  finish?: string; // update --finish <plan.json> (internal: the restart helper, D148)
  token?: string; // anywhere on --token <token>: the person's own Cloudflare tunnel (D228)
  withToken?: boolean; // git login --with-token: a GitHub key read from stdin (D272)
  kind?: string; // reach add <address> --kind tailnet|domain|tunnel (D293)
  hostname?: string; // anywhere on --hostname <name>: the hostname that tunnel serves; anywhere step create --hostname
  days?: number; // proactive replay --days <n> (D388): how many days back, 1–7; usage --days <n> (D588): 1–31
  noWeb?: boolean; // proactive replay --no-web (D388): no web look for an open question
  weeks?: number; // proactive week --weeks <n> (D464): how many weeks back, 1–12
  week?: boolean; // proactive review --week (D674): only the last full week, the unit the gate counts
  labels?: string[]; // proactive review --label <id>=yes|no|stop (D674), repeatable
  plan?: boolean; // move --plan (D504): only the plan, nothing changed; move --to <computer> reuses `to`
  stop?: boolean; // plugin dev --stop (D741): take the local look off, back to the look before
  bundle?: string; // move --bundle <file>: one encrypted archive of what moves
  receive?: string; // move --receive <file>: import a bundle into an empty data folder
  listen?: boolean; // move --receive --listen: wait once for the old home (D627)
  unfreeze?: boolean; // move --unfreeze: lift a frozen home (D627)
  otherIsGone?: boolean; // move --other-is-gone: the other computer's Ducter is gone or will never run (D1210)
  fresh?: boolean; // backup to <place> --new-passphrase (D1212): with a key of its own
  discard?: boolean; // backup restore --discard: the copy that waits here goes (D1212)
  at?: string; // backup restore --at <day>; move --at <address>: where devices reach the new one (D1210)
  stream?: string | true; // plugin check <dir> --stream [<folder>]: run the reader against its fixture or a folder
  passphraseStdin?: boolean; // move --bundle/--receive: read the passphrase from stdin, never an argument
  note?: string; // take --note <file> (D809): the conversation's own hand-over
  ongoing?: string; // take --ongoing <words>: what keeps it going on its own (its standing goal and rhythm)
  session?: string; // take --session <id>: the conversation, when not run inside it
  cancel?: boolean; // take --cancel: stop waiting
  /** Hidden: who supervises a Windows worker (task | run), so a refused worker exits 0 instead of looping. */
  supervisor?: string;
  /** Hidden: append stdout and stderr here (a Scheduled Task has no terminal). */
  log?: string;
  /** Hidden: the Run-key fallback's parent loop, restarting the worker after a non-zero exit. */
  keep?: boolean;
}

export type ParseResult = { ok: true; args: Args } | { ok: false; error: { key: "err.unknownCommand" | "err.unknownFlag" | "err.missingValue" | "err.badPort" | "err.badTimeout" | "err.badCount"; vars: Record<string, string> } };

const COMMANDS = new Set<Command>(["up", "open", "doctor", "status", "version", "help", "pair", "devices", "service", "domain", "tailscale", "worker", "uninstall", "report", "merge", "undo", "task", "say", "tail", "answer", "connect", "disconnect", "update", "ability", "browser", "anywhere", "git", "reach", "key", "proactive", "repairs", "profile", "usage", "move", "worktrees", "import", "plugin", "partner", "take", "keep", "auto", "hold", "updater", "backup"]);
/** Commands that take words after them (`ducter devices revoke a1b2`, `ducter service install`). */
const WITH_REST = new Set<Command>(["profile", "devices", "service", "domain", "merge", "undo", "open", "task", "say", "tail", "answer", "connect", "ability", "browser", "anywhere", "git", "reach", "key", "proactive", "worktrees", "import", "plugin", "partner", "keep", "auto", "hold", "updater", "backup"]);
const ALIASES: Record<string, Command> = {
  "-v": "version",
  "--version": "version",
  "-h": "help",
  "--help": "help",
  start: "up",
};

/** `argv` is the user part only (process.argv.slice(2)). No command means `up`. */
export function parseArgs(argv: string[]): ParseResult {
  const args: Args = { command: "up", desktop: true, json: false };
  let commandSeen = false;
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i]!;
    let inline: string | undefined;
    if (a.startsWith("--") && a.includes("=")) [a, inline] = [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)];
    const value = () => {
      if (inline !== undefined) return inline;
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("-")) return undefined;
      i++;
      return v;
    };
    if (!commandSeen && ALIASES[a]) {
      args.command = ALIASES[a]!;
      commandSeen = true;
      continue;
    }
    switch (a) {
      case "--port":
      case "-p": {
        const v = value();
        if (v === undefined) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        const n = Number(v);
        if (!/^\d+$/.test(v) || n < 1 || n > 65535) return { ok: false, error: { key: "err.badPort", vars: { value: v } } };
        args.port = n;
        continue;
      }
      case "--data-dir": {
        const v = value();
        if (v === undefined) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args.dataDir = v;
        continue;
      }
      case "--no-desktop":
        args.desktop = false;
        continue;
      case "--worker":
        args.worker = true;
        continue;
      case "--service":
        args.service = true; // worker <address> --code <code> --service (D347): join, then keep it running
        continue;
      case "--headless":
        args.headless = true;
        args.desktop = false;
        continue;
      case "--host":
      case "--name":
      case "--join":
      case "--code": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args[a.slice(2) as "host" | "name" | "join" | "code"] = v.trim();
        continue;
      }
      case "--supervisor": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args.supervisor = v.trim();
        continue;
      }
      case "--log": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args.log = v.trim();
        continue;
      }
      case "--keep":
        args.keep = true;
        continue;
      case "--json":
        args.json = true;
        continue;
      case "--verbose":
        args.verbose = true; // doctor --verbose: the builder's detail too
        continue;
      case "--local":
        args.local = true;
        continue;
      case "--home": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args.home = v.trim();
        continue;
      }
      case "--all":
        args.all = true;
        continue;
      case "--dir": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args.dir = v.trim();
        continue;
      }
      case "--force":
        args.force = true;
        continue;
      case "--prune":
        args.prune = true;
        continue;
      case "--dry-run":
        args.dryRun = true;
        continue;
      case "--yes":
      case "-y":
        args.yes = true;
        continue;
      case "--remove":
        args.remove = true;
        continue;
      case "--anyway":
        args.anyway = true;
        continue;
      case "--print":
        args.print = true;
        continue;
      case "--no-dns-check":
        args.dnsCheck = false;
        continue;
      case "--with-token":
        args.withToken = true;
        continue;
      case "--include-conversation":
        args.includeConversation = true;
        continue;
      case "--repo":
      case "--agent":
      case "--effort":
      case "--base": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args[a.slice(2) as "repo" | "agent" | "base" | "effort"] = a === "--effort" ? v.trim().toLowerCase() : v.trim();
        continue;
      }
      case "--note":
      case "--ongoing":
      case "--session": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args[a.slice(2) as "note" | "ongoing" | "session"] = v.trim();
        continue;
      }
      case "--cancel":
        args.cancel = true;
        continue;
      case "--timeout": {
        const v = value();
        if (v === undefined) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        if (!/^\d+$/.test(v) || Number(v) < 1) return { ok: false, error: { key: "err.badTimeout", vars: { value: v } } };
        args.timeout = Number(v);
        continue;
      }
      case "--check":
        args.check = true;
        continue;
      case "--days": {
        const v = value();
        if (v === undefined) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        if (!/^\d+$/.test(v) || Number(v) < 1) return { ok: false, error: { key: "err.badCount", vars: { value: v } } };
        args.days = Number(v);
        continue;
      }
      case "--weeks": {
        const v = value();
        if (v === undefined) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        if (!/^\d+$/.test(v) || Number(v) < 1) return { ok: false, error: { key: "err.badCount", vars: { value: v } } };
        args.weeks = Number(v);
        continue;
      }
      case "--no-web":
        args.noWeb = true;
        continue;
      case "--week":
        args.week = true;
        continue;
      case "--label": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        (args.labels ??= []).push(v.trim());
        continue;
      }
      case "--plan":
        args.plan = true;
        continue;
      case "--stop":
        args.stop = true;
        continue;
      case "--passphrase-stdin":
        args.passphraseStdin = true;
        continue;
      case "--bundle": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args.bundle = v.trim();
        continue;
      }
      case "--receive": {
        // D627: `--receive <file>` imports a file; `--receive --listen` waits once instead.
        const v = value();
        if (v === undefined) args.listen = true;
        else args.receive = v.trim();
        continue;
      }
      case "--listen":
        args.listen = true;
        continue;
      case "--stream": {
        // plugin check <dir> --stream [<folder>]: the folder `~` means; none is the plugin's fixture/.
        const v = value();
        args.stream = v === undefined ? true : v;
        continue;
      }
      case "--unfreeze":
        args.unfreeze = true;
        continue;
      case "--new-passphrase":
        args.fresh = true;
        break;
      case "--discard":
        args.discard = true;
        break;
        continue;
      case "--other-is-gone":
        args.otherIsGone = true;
        continue;
      case "--at": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args.at = v.trim();
        continue;
      }
      case "--agents":
        args.agents = true;
        continue;
      case "--to":
      case "--finish":
      case "--token":
      case "--hostname":
      case "--kind": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args[a.slice(2) as "to" | "finish" | "token" | "hostname" | "kind"] = v.trim();
        continue;
      }
      case "--out": {
        const v = value();
        if (v === undefined || !v.trim()) return { ok: false, error: { key: "err.missingValue", vars: { flag: a } } };
        args.out = v;
        continue;
      }
      case "-h":
      case "--help":
        args.command = "help";
        continue;
    }
    if (a.startsWith("-")) return { ok: false, error: { key: "err.unknownFlag", vars: { flag: a } } };
    if (commandSeen && WITH_REST.has(args.command)) {
      (args.rest ??= []).push(a);
      continue;
    }
    // `ducter worker <address> --code <code>` (D83): the address is the one word it takes.
    if (commandSeen && args.command === "worker" && args.join === undefined) {
      args.join = a;
      continue;
    }
    if (commandSeen) return { ok: false, error: { key: "err.unknownCommand", vars: { cmd: a } } };
    if (!COMMANDS.has(a as Command)) return { ok: false, error: { key: "err.unknownCommand", vars: { cmd: a } } };
    args.command = a as Command;
    commandSeen = true;
  }
  return { ok: true, args };
}
