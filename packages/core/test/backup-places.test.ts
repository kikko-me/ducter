// D1212: the places offered by name, from made-up trees: nobody's real folders are looked at here.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, findPlaces, insides, offerOf, parseMounts } from "../src/backup-places.ts";
import { setUpBackup } from "../src/backup-home.ts";

let home: string;
beforeEach(() => void (home = mkdtempSync(join(tmpdir(), "ducter-places-"))));
afterEach(() => rmSync(home, { recursive: true, force: true }));
const make = (...paths: string[]) => paths.forEach((p) => mkdirSync(join(home, p), { recursive: true }));
/** Every drive's app is here and running. */
const APPS = { providers: "     com.google.drivefs.fpext(116.0)\n     com.getdropbox.dropbox.fileprovider(1)\n     com.microsoft.OneDrive.FileProvider(1)\n", domains: {}, running: ["/Applications/Nutstore.app/Contents/MacOS/Nutstore", "onedrive", "dropbox", "OneDrive.exe", "Dropbox.exe"] };
const find = (o: Partial<Parameters<typeof findPlaces>[0]> = {}) => findPlaces({ home, platform: "darwin", env: {}, dataDir: join(home, ".ducter"), mounts: "", ...APPS, ...o });
const said = async (o?: Parameters<typeof find>[0]) => (await find(o)).map((p) => [p.kind, p.name, ...(p.account ? [p.account] : [])].join(" / "));

test("a Mac's drives by their names, an account only where it tells two apart, each folder once", async () => {
  make("Library/Mobile Documents/com~apple~CloudDocs", "Library/CloudStorage/GoogleDrive-ada@example.com/My Drive", "Library/CloudStorage/GoogleDrive-studio@example.com", "Library/CloudStorage/Dropbox", "Library/CloudStorage/OneDrive-Personal", "Library/CloudStorage/SomethingElse", "Nutstore Files");
  symlinkSync(join(home, "Library/CloudStorage/Dropbox"), join(home, "Dropbox"));
  symlinkSync(join(home, "Library/CloudStorage/GoogleDrive-ada@example.com"), join(home, "Google Drive"));
  expect(await said()).toEqual(["drive / iCloud Drive", "drive / Dropbox", "drive / Google Drive / ada@example.com", "drive / Google Drive / studio@example.com", "drive / OneDrive", "drive / Nutstore"]);
  const all = await find();
  expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
  expect((await find()).map((p) => p.id)).toEqual(all.map((p) => p.id)); // the same the next time it is asked
  for (const p of all) expect(JSON.stringify(offerOf(p))).not.toContain(home); // a path is nobody's to see
});

test("a folder whose app isn't here any more is no drive: not offered, and by hand it is a folder on this computer", async () => {
  make("Library/Mobile Documents/com~apple~CloudDocs", "Library/CloudStorage/GoogleDrive-ada@example.com/My Drive", "Library/CloudStorage/GoogleDrive-ada@example.com (2023-3-20 17:23)", "Library/CloudStorage/Dropbox", "Nutstore Files", ".ducter");
  symlinkSync(join(home, "Library/CloudStorage/Dropbox"), join(home, "Dropbox"));
  const google = join(home, "Library/CloudStorage/GoogleDrive-ada@example.com");
  const domains = { [google]: "com.google.drivefs.fpext/1234" };
  const others = "     com.apple.CloudDocs.iCloudDriveFileProvider(1.0)\n     com.tencent.xinWeChat.WeChatFileProviderExtension(4.2.1)\n";
  expect(await said({ providers: others, domains, running: ["Finder"] })).toEqual(["drive / iCloud Drive"]);
  expect(describe(join(google, "My Drive"), join(home, ".ducter"), await find({ providers: others, domains, running: [] }))).toEqual({ kind: "folder", name: "My Drive", here: true });
  // The app is back: its own folder is, and what it left behind years ago isn't.
  expect(await said({ providers: `${others}     com.google.drivefs.fpext(116.0)\n`, domains, running: [] })).toEqual(["drive / iCloud Drive", "drive / Google Drive"]);
  // Switched off in the system's settings.
  expect(await said({ providers: "-    com.google.drivefs.fpext(116.0)\n", domains, running: [] })).toEqual(["drive / iCloud Drive"]);
  // A folder in the home is its app's while that runs; a link to one the system keeps is as that one is.
  expect(await said({ providers: others, domains, running: ["/Applications/Nutstore.app/Contents/MacOS/Nutstore", "/Applications/Dropbox.app/Contents/MacOS/Dropbox"] })).toEqual(["drive / iCloud Drive", "drive / Nutstore"]);
  // Nobody could say: not offered.
  expect(await said({ providers: "", domains: {}, running: [] })).toEqual(["drive / iCloud Drive"]);
});

test("disks and shares: not this one, not a read-only one, not Time Machine's", async () => {
  const mac = `/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)
/dev/disk3s5 on /System/Volumes/Data (apfs, local, journaled, nobrowse, protect)
/dev/disk5s1 on /Volumes/Backup Disk (Two) (apfs, local, nodev, nosuid, journaled, noowners)
/dev/disk6s1 on /Volumes/Installer (hfs, local, nodev, nosuid, read-only, noowners, quarantine)
/dev/disk7s1 on /Volumes/Time Machine (apfs, local, nodev)
//ada@home-nas._smb._tcp.local/stuff on /Volumes/stuff (smbfs, nodev, nosuid, mounted by ada)
map auto_home on /System/Volumes/Data/home (autofs, automounted, nobrowse)`;
  expect(await said({ mounts: mac })).toEqual(["disk / Backup Disk (Two)", "share / stuff"]);
  const linux = `/dev/sda1 / ext4 rw,relatime 0 0
proc /proc proc rw 0 0
/dev/sdb1 /media/ada/My\\040Disk ext4 rw 0 0
nas:/vol /mnt/nas nfs4 rw 0 0
/dev/sdc1 /mnt/data ext4 rw 0 0
/dev/loop1 /mnt/snap squashfs ro 0 0
tmpfs /mnt/tmp tmpfs rw 0 0`;
  expect(await said({ platform: "linux", mounts: linux, dataDir: "/mnt/data/ducter" })).toEqual(["disk / My Disk", "share / nas"]);
  // In a container: what was mounted beside the data.
  expect(await said({ platform: "linux", mounts: "overlay / overlay rw 0 0\n/dev/sda1 /data ext4 rw 0 0\n/dev/sda1 /etc/hosts ext4 rw 0 0\n/dev/sdb1 /backup ext4 rw 0 0", dataDir: "/data/.ducter" })).toEqual(["disk / backup"]);
  expect(parseMounts("nonsense\n\n", "darwin")).toEqual([]);
});

test("Windows and Linux: where the apps themselves say their folders are", async () => {
  make("OneDrive - Studio", "OneDrive", "Boxes/Dropbox", "G/My Drive", "D");
  mkdirSync(join(home, "Roaming", "Dropbox"), { recursive: true });
  writeFileSync(join(home, "Roaming", "Dropbox", "info.json"), JSON.stringify({ personal: { path: join(home, "Boxes/Dropbox") } }));
  const env = { OneDrive: join(home, "OneDrive"), OneDriveCommercial: join(home, "OneDrive - Studio"), APPDATA: join(home, "Roaming") };
  expect(await said({ platform: "win32", env, letters: [join(home, "D"), join(home, "G")] })).toEqual(["drive / OneDrive / Studio", "drive / OneDrive", "drive / Google Drive", "drive / Dropbox"]);
  mkdirSync(join(home, ".dropbox"));
  writeFileSync(join(home, ".dropbox", "info.json"), "not json");
  expect(await said({ platform: "linux" })).toEqual(["drive / OneDrive"]);
});

test("in Google Drive our folder goes into the person's own drive, whatever its name is there", async () => {
  const at = "Library/CloudStorage/GoogleDrive-ada@example.com";
  make(`${at}/Shared drives`, `${at}/Mi unidad`, `${at}/.hidden`, ".ducter");
  const [g] = await find();
  expect(insides(g!)[0]).toEndWith("Mi unidad");
  rmSync(join(home, at, "Mi unidad"), { recursive: true });
  make(`${at}/A name nobody knew`);
  if (process.getuid?.() !== 0) {
    // Google's own levels take no folder: the first that does is the person's.
    chmodSync(join(home, at, "Shared drives"), 0o500);
    chmodSync(join(home, at), 0o500);
    const r = await setUpBackup(join(home, ".ducter"), { offer: g!.id }, { places: { home, platform: "darwin", env: {}, mounts: "", ...APPS } });
    chmodSync(join(home, at), 0o700);
    expect(r).toMatchObject({ ok: true, place: { kind: "drive", name: "Google Drive", app: "google_drive", at: expect.stringMatching(/A name nobody knew\/Ducter Backup [a-z]+-[a-z]+-[a-z]+$/) } });
  }
});

test("a folder chosen by its path is said as what it is in; one on this computer's own disk says so", async () => {
  make("Library/CloudStorage/Dropbox/Work", "Documents/Backups", ".ducter");
  const known = await find();
  expect(describe(join(home, "Library/CloudStorage/Dropbox/Work"), join(home, ".ducter"), known)).toEqual({ kind: "drive", name: "Dropbox", app: "dropbox" });
  expect(describe(join(home, "Documents/Backups"), join(home, ".ducter"), known)).toEqual({ kind: "folder", name: "Backups", here: true });
});

test("a folder on the system's own disk is on this computer, also when the data has a disk of its own: a mount point with nothing mounted", () => {
  // On a Mac "/" and a person's folders are two disks, as a container's own layer and its /data are.
  expect(describe("/", mkdtempSync(join(tmpdir(), "ducter-data-")), [])).toMatchObject({ kind: "folder", here: true });
});
