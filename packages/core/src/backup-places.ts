// D1212 (design/backup.md): the places a backup can go that this computer already has, by the name a person knows them
// by: a folder an app keeps in sync with the cloud, an external disk, a NAS. Offered from names alone: nothing inside
// any of them is looked at until the person presses one, so macOS asks its own question then and not before.
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, statSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { inImage } from "@ducter/protocol/src/image.ts";
import type { BackupPlace, DriveApp, PlaceOffer } from "@ducter/protocol/src/backup.ts";

/** An offer, with where it is: the path stays here. */
export interface Found extends PlaceOffer {
  path: string;
}
export interface PlacesInput {
  home?: string;
  platform?: string;
  env?: Record<string, string | undefined>;
  /** The data folder: its own disk is no backup place by name. */
  dataDir: string;
  /** Test seams: `/sbin/mount`'s words or `/proc/mounts`, and the letters of a Windows computer. */
  mounts?: string;
  letters?: string[];
  volumes?: string;
  /** Test seams of what serves a drive's folder: the providers macOS has registered (`pluginkit`'s words), whose each folder is, and the programs that run. */
  providers?: string;
  domains?: Record<string, string>;
  running?: string[];
}

const APP_NAMES: Record<DriveApp, string> = { google_drive: "Google Drive", dropbox: "Dropbox", onedrive: "OneDrive", icloud: "iCloud Drive", box: "Box", nutstore: "Nutstore", synology: "Synology Drive" };
/** ~/Library/CloudStorage/<App>[-<account>] */
const CLOUD: [RegExp, DriveApp][] = [
  [/^GoogleDrive(?:-(.+))?$/, "google_drive"],
  [/^Dropbox(?:-(.+))?$/, "dropbox"],
  [/^OneDrive(?:-(.+))?$/, "onedrive"],
  [/^Box(?:-(.+))?$/, "box"],
  [/^SynologyDrive(?:-(.+))?$/, "synology"],
];
/** Folders the same apps keep in the home folder: older ones on a Mac, and on other systems. */
const AT_HOME: [string, DriveApp][] = [
  ["Dropbox", "dropbox"],
  ["Google Drive", "google_drive"],
  ["OneDrive", "onedrive"],
  ["Box", "box"],
  ["Nutstore Files", "nutstore"],
  ["SynologyDrive", "synology"],
];

/** The app of a drive, by the program that runs: a folder it left behind isn't one. */
const RUNS: Record<DriveApp, RegExp> = {
  google_drive: /google ?drive/i,
  dropbox: /dropbox/i,
  onedrive: /onedrive/i,
  icloud: /./,
  box: /(^|[/\\])box( sync|\.exe)?$/i,
  nutstore: /nutstore|坚果云/i,
  synology: /synology ?drive|cloud-drive-/i,
};
/** Its own part in macOS, by the maker's name in it. */
const PROVIDERS: Partial<Record<DriveApp, RegExp>> = { google_drive: /\.google\./i, dropbox: /dropbox/i, onedrive: /onedrive/i, box: /\.box\./i, synology: /synology/i };

const names = (dir: string): string[] => {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
};
const isDir = (path: string) => lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
/** Where a link leads, one step, without going there. */
const linked = (path: string) => {
  try {
    return lstatSync(path).isSymbolicLink() ? resolve(dirname(path), readlinkSync(path)) : path;
  } catch {
    return path;
  }
};

function drives(home: string, platform: string, env: Record<string, string | undefined>, letters: string[]): Found[] {
  const out: Found[] = [];
  const add = (app: DriveApp, path: string, account?: string) => {
    const real = linked(path);
    if (!out.some((d) => d.path === real)) out.push({ id: "", kind: "drive", app, name: APP_NAMES[app], path: real, ...(account ? { account } : {}) });
  };
  if (platform === "darwin") {
    const icloud = join(home, "Library", "Mobile Documents", "com~apple~CloudDocs");
    if (isDir(icloud)) add("icloud", icloud);
    const cloud = join(home, "Library", "CloudStorage");
    for (const n of names(cloud))
      for (const [re, app] of CLOUD) {
        const m = re.exec(n);
        if (m) add(app, join(cloud, n), m[1]);
      }
  }
  if (platform === "win32") {
    for (const v of ["OneDriveConsumer", "OneDriveCommercial", "OneDrive"]) if (env[v] && isDir(env[v]!)) add("onedrive", env[v]!, v === "OneDriveCommercial" ? basename(env[v]!).replace(/^OneDrive\s*-\s*/, "") : undefined);
    for (const l of letters) if (MY_DRIVE.some((n) => isDir(join(l, n)))) add("google_drive", l);
  }
  // Dropbox says itself where its folders are.
  for (const f of platform === "win32" ? [env.APPDATA, env.LOCALAPPDATA].filter(Boolean).map((d) => join(d!, "Dropbox", "info.json")) : [join(home, ".dropbox", "info.json")]) {
    try {
      const all = JSON.parse(readFileSync(f, "utf8")) as Record<string, { path?: string }>;
      for (const [kind, x] of Object.entries(all)) if (typeof x?.path === "string") add("dropbox", x.path, kind);
    } catch {}
  }
  for (const [n, app] of AT_HOME) if (lstatSync(join(home, n), { throwIfNoEntry: false }) && (isDir(join(home, n)) || linked(join(home, n)) !== join(home, n))) add(app, join(home, n));
  return out;
}
/** An account is only said when it tells two apart. */
function apart(all: Found[]): Found[] {
  for (const d of all) if (all.filter((x) => x.app === d.app).length < 2) delete d.account;
  return all;
}

export interface Mount {
  at: string;
  type: string;
  readOnly: boolean;
  hidden?: boolean;
}
const unescape = (s: string) => s.replace(/\\([0-7]{3})/g, (_, o: string) => String.fromCharCode(Number.parseInt(o, 8)));
export function parseMounts(words: string, platform: string): Mount[] {
  const out: Mount[] = [];
  for (const line of words.split("\n")) {
    if (platform === "darwin") {
      const m = /^.+? on (.+) \(([^()]+)\)$/.exec(line);
      const flags = m?.[2]!.split(", ") ?? [];
      if (m) out.push({ at: m[1]!, type: flags[0]!, readOnly: flags.includes("read-only"), ...(flags.includes("nobrowse") ? { hidden: true } : {}) });
    } else {
      const [, at, type, flags] = line.split(" ");
      if (at && type) out.push({ at: unescape(at), type, readOnly: flags?.split(",").includes("ro") === true });
    }
  }
  return out;
}
const SHARE = /^(smbfs|smb3?|cifs|nfs4?|afpfs|webdav|davfs|sshfs|fuse\.(sshfs|davfs2|rclone)|9p|virtiofs)$/;
/** Where people's disks and shares are on Linux; in a container, whatever was mounted beside the data. */
const LINUX_AT = /^\/(media|run\/media|mnt|volumes?|volume\d+|backups?|srv)(\/|$)/;

function disks(o: PlacesInput, platform: string): Found[] {
  if (platform === "win32" || (o.env ?? process.env).DUCTER_BACKUP_DISKS === "off") return [];
  let words = o.mounts;
  if (words === undefined) {
    try {
      words = platform === "darwin" ? Bun.spawnSync(["/sbin/mount"], { stdout: "pipe", stderr: "ignore", timeout: 3000 }).stdout.toString() : readFileSync("/proc/mounts", "utf8");
    } catch {
      words = "";
    }
  }
  const out: Found[] = [];
  for (const m of parseMounts(words, platform)) {
    if (m.readOnly || m.hidden || (o.dataDir + sep).startsWith(m.at + sep)) continue;
    if (platform === "darwin" ? !m.at.startsWith("/Volumes/") : !LINUX_AT.test(m.at) || /^(tmpfs|overlay|proc|sysfs|autofs|squashfs|fuse\.portal)$/.test(m.type)) continue;
    if (/^(com\.apple\.|\.)|Time ?Machine/i.test(basename(m.at))) continue; // a disk that is Time Machine's own
    if (!out.some((d) => d.path === m.at)) out.push({ id: "", kind: SHARE.test(m.type) ? "share" : "disk", name: basename(m.at), path: m.at });
  }
  return out;
}

/** A few words of a system program; "" when it doesn't answer. Never a wait for whoever is served meanwhile. */
async function asked(cmd: string[]): Promise<string> {
  try {
    const p = Bun.spawn(cmd, { stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 3000, windowsHide: true });
    return await new Response(p.stdout).text();
  } catch {
    return "";
  }
}
async function programs(platform: string): Promise<string[]> {
  if (platform === "win32") return (await asked(["tasklist", "/fo", "csv", "/nh"])).split(/\r?\n/).map((l) => /^"([^"]+)"/.exec(l)?.[1] ?? "");
  if (platform === "darwin") return (await asked(["/bin/ps", "-axo", "comm="])).split("\n");
  return names("/proc").filter((n) => /^\d+$/.test(n)).map((n) => {
    try {
      return readFileSync(`/proc/${n}/comm`, "utf8").trim();
    } catch {
      return "";
    }
  });
}
/** D1256: a folder is a drive only while something serves it. A folder an app left behind years ago takes files as any other does, and nobody sends them. */
async function served(all: Found[], platform: string, letters: string[], o: PlacesInput): Promise<Found[]> {
  const kept = (d: Found) => platform === "darwin" && d.path.includes("/Library/CloudStorage/");
  // iCloud Drive is the system's own, and Google's letter on Windows is there only while its app is.
  const own = (d: Found) => d.app === "icloud" || (d.app === "google_drive" && letters.includes(d.path));
  const system = all.filter(kept);
  // "+" or nothing before it: in use. "-": switched off by the person.
  const providers = system.length ? (o.providers ?? (await asked(["/usr/bin/pluginkit", "-m", "-p", "com.apple.fileprovider-nonui"]))).split("\n").flatMap((l) => /^\s*\+?\s*(\w[\w.-]*)\(/.exec(l)?.[1] ?? []) : [];
  const domains = o.domains ?? Object.fromEntries(await Promise.all(system.map(async (d) => [d.path, (await asked(["/usr/bin/xattr", "-p", "com.apple.file-provider-domain-id", d.path])).trim()] as const)));
  const by = (d: Found) => domains[d.path]?.split("/")[0];
  const running = all.some((d) => !kept(d) && !own(d)) ? (o.running ?? (await programs(platform))) : [];
  return all.filter((d) => {
    if (own(d)) return true;
    if (!kept(d)) return running.some((x) => RUNS[d.app!].test(x));
    if (by(d)) return providers.includes(by(d)!);
    // It says nothing of whose it is: only when none beside it does.
    return !system.some((x) => x.app === d.app && by(x)) && providers.some((x) => PROVIDERS[d.app!]?.test(x));
  });
}

/** What this computer has, drives first. Names only; a NAS that has gone quiet holds nothing up. */
export async function findPlaces(o: PlacesInput): Promise<Found[]> {
  if (process.env.NODE_ENV === "test" && o.home === undefined) return []; // a test never sees this computer's own
  const platform = o.platform ?? process.platform;
  const letters = o.letters ?? (platform === "win32" ? "DEFGHIJKLMNOPQRSTUVWXYZ".split("").map((l) => `${l}:\\`).filter((d) => existsSync(d)) : []);
  const home = o.home ?? homedir();
  const all = [...apart(await served(drives(home, platform, o.env ?? process.env, letters), platform, letters, o)), ...disks(o, platform)];
  await Promise.all(
    all.map(async (p) => {
      p.id = `${p.kind}-${Bun.hash(p.path).toString(36)}`;
      if (p.kind !== "disk") return;
      const s = await Promise.race([statfs(p.path).catch(() => undefined), Bun.sleep(400).then(() => undefined)]);
      if (s) p.free = Number(s.bavail) * Number(s.bsize);
    }),
  );
  return all;
}
export const offerOf = ({ path: _, ...o }: Found): PlaceOffer => o;

/** "My Drive" as Google writes it where people live; any other language is found by trying. */
const MY_DRIVE = ["My Drive", "我的云端硬盘", "我的雲端硬碟", "マイドライブ", "내 드라이브", "Mon Drive", "Meine Ablage", "Mi unidad", "Meu Drive", "Il mio Drive", "Мой диск", "Mijn Drive"];
/** Where in a drive a folder of ours can be: Google's own top level takes none. Looks inside, so a Mac may ask first. */
export function insides(place: Found): string[] {
  if (place.app !== "google_drive") return [place.path];
  const all = readdirSync(place.path).filter((n) => !n.startsWith(".") && isDir(join(place.path, n)));
  const known = all.filter((n) => MY_DRIVE.includes(n));
  return [...known, ...all.filter((n) => !known.includes(n))].map((n) => join(place.path, n)).concat(known.length ? [] : [place.path]);
}

export const OUR_FOLDER = "Ducter Backup";
/** "Ducter Backup calm-otter-lamp": one for each key (wordsOf). Its name is for people; whose it is says the key in it. */
export const isOurs = (name: string) => name.startsWith(OUR_FOLDER);

const realOf = (path: string) => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};
/** What a chosen folder is, in the words of the screens. `path` exists. */
export function describe(path: string, dataDir: string, known: Found[]): Omit<BackupPlace, "at"> {
  const under = known.filter((k) => [k.path, realOf(k.path)].some((x) => (path + sep).startsWith(x + sep))).sort((a, b) => b.path.length - a.path.length)[0];
  if (under) return { ...said(under), ...diskOf(under.path, dataDir, under.kind) };
  return { kind: "folder", name: basename(path) || path, ...diskOf(path, dataDir) };
}
const said = ({ kind, name, app, account }: Found) => ({ kind, name, ...(app ? { app } : {}), ...(account ? { account } : {}) });
/** One of the offers, as a place. */
export const placeOf = (f: Found, dataDir: string): Omit<BackupPlace, "at"> => ({ ...said(f), ...diskOf(f.path, dataDir, f.kind) });
/**
 * `here`: on the very disk Ducter's own folder is on, or the system's (a mount point with nothing mounted, a container's own layer):
 * they go together. `unsure`: a container is given folders, and never told which disk they are on. A drive's folder is in the cloud
 * as well, and a share on another machine.
 */
function diskOf(path: string, dataDir: string, kind?: Found["kind"], boxed = inImage() || existsSync("/.dockerenv") || existsSync("/run/.containerenv")): { here?: true; unsure?: true } {
  if (kind === "drive" || kind === "share") return {};
  try {
    if ([dataDir, "/"].some((x) => statSync(x).dev === statSync(path).dev)) return { here: true };
  } catch {}
  return boxed ? { unsure: true } : {};
}
