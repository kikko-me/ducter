// How a Chrome of Ducter's is started here (D1228): the one place that may leave out Chrome's
// own sandbox, and only as root or in Ducter's container image (known by its mark, never guessed).
//
// Chrome's sandbox needs user namespaces, or a root helper that may make them. Docker gives a
// container neither unless the person hands out more rights (VERIFIED, Docker 28, its default
// profiles: "No usable sandbox!" with the helper too). So in the image, where namespaces really are
// refused, Chrome runs inside the image's own fence (docker/fence.py): its program, its profile, its
// temp folder and its downloads, and nothing else of /data, no other process, and not Ducter's port.
// A kernel before 5.13 can't hold the fence: there the container alone is the wall, and Chrome starts
// only after the person has said yes to exactly that (`bare`). With the fence too, 上网 in the image is an
// experiment nobody independent has checked: it asks once per computer before the first Chrome (askHere).
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { containerYes } from "./container-yes.ts";
import { inImage } from "@ducter/protocol/src/image.ts";

export const FENCE = "/usr/local/lib/ducter/fence.py";
const SYSTEM = ["/usr", "/lib", "/lib64", "/bin", "/etc", "/sys", "/var/cache/fontconfig"];
/** What Chrome is told of Ducter's environment inside the fence: never a key someone put in the compose file. */
const ENV = /^(PATH|LANG|LC_\w+|TZ|LD_LIBRARY_PATH|DBUS_SESSION_BUS_ADDRESS|(https?|all|no)_proxy|SSL_CERT_\w+)$/i;

export interface RunSys {
  image: boolean;
  /** Whether a command runs here and says yes. */
  works(argv: string[]): boolean;
  exists(p: string): boolean;
  real(p: string): string;
  tmp: string;
  env: Record<string, string | undefined>;
}

const known = new Map<string, boolean>();
const thisSystem = (): RunSys => ({
  image: inImage(),
  works(argv) {
    const key = argv.join(" ");
    let yes = known.get(key);
    if (yes === undefined) {
      try {
        yes = Bun.spawnSync(argv, { stdout: "ignore", stderr: "ignore", stdin: "ignore", timeout: 10_000 }).exitCode === 0;
      } catch {
        yes = false;
      }
      known.set(key, yes);
    }
    return yes;
  },
  exists: existsSync,
  real: realpathSync,
  tmp: tmpdir(),
  env: process.env,
});

/** What stands between a harmful page and this machine: Chrome's sandbox, the image's fence, or the container alone. */
export type Wall = "sandbox" | "fence" | "none";
export function chromeWall(o: { root?: boolean; sys?: RunSys } = {}): Wall {
  const sys = o.sys ?? thisSystem();
  if (!sys.image) return "sandbox";
  if (!o.root && sys.works(["unshare", "--user", "--map-root-user", "--pid", "--net", "--fork", "true"])) return "sandbox";
  return sys.works([FENCE, ...fenceWords(SYSTEM.filter(sys.exists), []), "--", "/usr/bin/true"]) ? "fence" : "none";
}

/** What 上网 asks before it starts here, one question at most: in the image it is an experiment, and where no
 *  fence stands the container is the only wall. A yes to the first is none to the second. */
export type BrowserAsk = "experiment" | "unfenced";
export function askHere(dataDir: string, sys: RunSys = thisSystem()): BrowserAsk | undefined {
  if (!sys.image) return undefined;
  const yes = containerYes(dataDir);
  if (yes === "none") return undefined;
  return chromeWall({ sys }) === "none" ? "unfenced" : yes ? undefined : "experiment";
}

const fenceWords = (read: string[], write: string[]) => [...read.flatMap((p) => ["--read", p]), ...write.flatMap((p) => ["--write", p])];

const shut = new Set<number>();
/** The port Ducter itself listens on: closed to a fenced Chrome too (it also wants a key: local-key.ts). */
export const keepFromChrome = (port: number): void => void shut.add(port);

/** Where a fenced Chrome puts downloads (downloads.ts moves them on): its parent isn't Chrome's to change. */
export const downloadsOf = (profileDir: string): string => join(dirname(dirname(profileDir)), "browser", "downloads", basename(profileDir));

export interface ChromeRun {
  argv: string[];
  /** The whole environment to start it with; absent: Ducter's own. */
  env?: Record<string, string>;
}

/** The command that starts `chrome` with these flags here. `write`: the folders it may change (they exist).
 *  `bare`: the person said yes to a Chrome with the container as its only wall. */
export function chromeRun(chrome: string, args: string[], o: { root?: boolean; write: string[]; bare?: boolean; sys?: RunSys }): ChromeRun {
  const sys = o.sys ?? thisSystem();
  const root = o.root ? ["--no-sandbox"] : [];
  if (!sys.image) return { argv: [chrome, ...root, ...args] };
  // Docker gives 64 MB of shared memory, less than one heavy page wants: Chrome uses its temp folder.
  const shm = "--disable-dev-shm-usage";
  const wall = chromeWall({ ...(o.root ? { root: true } : {}), sys });
  if (wall === "sandbox") return { argv: [chrome, shm, ...args] };
  if (wall === "none" && !o.bare) throw new Error("this system can't hold Ducter's browser apart from the rest of the container, and nobody has said to go on without that: Browse the web (上网) on its card in Devices asks");
  const tmp = join(sys.tmp, "ducter-browser");
  mkdirSync(tmp, { recursive: true, mode: 0o700 });
  const env = Object.fromEntries(Object.entries(sys.env).filter((e): e is [string, string] => e[1] !== undefined && ENV.test(e[0])));
  const run = [chrome, "--no-sandbox", shm, ...args];
  const read = [...SYSTEM, dirname(sys.real(chrome))].filter((p) => sys.exists(p));
  const fence = wall === "fence" ? [FENCE, ...fenceWords(read, [...o.write, tmp]), ...[...shut].flatMap((p) => ["--not-port", String(p)]), "--"] : [];
  return { argv: [...fence, ...run], env: { ...env, HOME: tmp, TMPDIR: tmp } };
}
