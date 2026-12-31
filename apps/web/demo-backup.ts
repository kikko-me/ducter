// D1212: the demo's `/backup` (packages/protocol/src/backup.ts), standing wherever the scene says, for drawing the
// backup row, its page and its passphrase without a real place. Served by demo-move.ts, on the same port:
//   DUCTER_PORT=7797 DEMO_LANG=zh DEMO_MOVE=idle DEMO_BACKUP=off bun apps/web/demo-move.ts
// `/backup/demo?scene=<name>` goes to another scene, `/backup/demo` lists them, &still=1 stays there. The happy way
// walks by itself. A bucket's secret "wrong" is refused, "region" wants its region; the offer "Backup Disk" holds this Ducter's own, which goes on from another computer.
import { BACKUP_PATH, type Backing, type BackupPlace, type BackupVerb, type BackupView, type BackupWhy, type Flaws, type Left, type Look, type PlaceOffer, type PlacePick } from "@ducter/protocol/src/backup.ts";

const GB = 1024 ** 3;
export const offers = (zh: boolean): PlaceOffer[] => [
  { id: "icloud", kind: "drive", app: "icloud", name: zh ? "iCloud 云盘" : "iCloud Drive" },
  { id: "gd-1", kind: "drive", app: "google_drive", name: "Google Drive", account: "ada@example.com" },
  { id: "gd-2", kind: "drive", app: "google_drive", name: "Google Drive", account: "studio@example.com" },
  { id: "dropbox", kind: "drive", app: "dropbox", name: "Dropbox" },
  { id: "disk", kind: "disk", name: "Backup Disk", free: 812 * GB },
  { id: "nas", kind: "share", name: "home-nas", free: 3400 * GB },
];
export function placeOf(p: PlacePick, zh: boolean): BackupPlace {
  if ("bucket" in p) return { kind: "bucket", name: p.bucket.bucket || "ducter-backup", at: p.bucket.address || "https://example.r2.cloudflarestorage.com" };
  if ("folder" in p) return { kind: "folder", name: p.folder.split("/").filter(Boolean).at(-1) ?? "Backups", at: p.folder, here: true };
  const o = offers(zh).find((x) => x.id === p.offer) ?? offers(zh)[1]!;
  return { kind: o.kind, name: o.name, ...(o.app ? { app: o.app } : {}), ...(o.account ? { account: o.account } : {}), at: `/Users/ada/${o.name}/Ducter Backup grand-panda-ribbon` };
}

export function backupDemo(o: { zh: boolean; step: number; still: () => boolean; first?: string }) {
  const { zh } = o;
  const drive = placeOf({ offer: "gd-1" }, zh);
  const disk = placeOf({ offer: "disk" }, zh);
  const bucket = placeOf({ bucket: { address: "", bucket: "", id: "", secret: "" } }, zh);
  const folder = placeOf({ folder: zh ? "/Users/ada/Documents/备份" : "/Users/ada/Documents/Backups" }, zh);
  const words = ["K7PM-3XQD-R9TW-B4HN", "W8CE-6JYA-Q2VX-T5GK"];
  const hour = (h: number, m: number, days = 0) => {
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return new Date(d.getTime() - days * 86_400_000).toISOString();
  };
  const last = { at: hour(3, 12), sent: 3.1 * 1024 ** 2 };
  const SIZE = Math.round(1.31 * GB);
  const off = (): BackupView => ({ backup: { at: "off", offers: offers(zh) } });
  const on = (place = drive, more: Partial<Extract<Backing, { at: "on" }>> = {}): BackupView => ({ backup: { at: "on", place, last, offers: offers(zh), ...more } });
  const WHYS: BackupWhy[] = ["unreachable", "not_there", "key_refused", "no_bucket", "full", "clock", "not_allowed", "another", "newer", "damaged", "bad_place", "clock_here", "too_many_keys", "region", "no_space", "not_up", "key_gone", "key_shut", "settings_shut", "failed"];
  const about = (w: BackupWhy) => (["unreachable", "key_refused", "no_bucket", "clock", "bad_place", "region"].includes(w) ? bucket : w === "not_there" || w === "another" ? disk : drive);

  const secret = zh ? "私人/体检报告.pdf" : "Private/check-up.pdf";
  const OLDER = { n: 2, some: [{ path: "media/2026-12/thesis.md", at: hour(3, 12, 6) }, { path: "apps/trip/trip.db", torn: true as const }] };
  // What this Ducter came back without: it is the home's, wherever its backups stand.
  const LEFT: Record<string, Left> = {
    left: { without: { n: 5, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] }, again: true },
    left_gap: { again: true, without: { n: 1, some: ["media/2026-10/beach.jpg"] }, missing: [{ entries: 1204, from: hour(21, 40, 9), to: hour(8, 5, 7) }] },
    left_gaps: { missing: [{ entries: 96, to: hour(9, 10, 60) }, { entries: 1204, from: hour(21, 40, 9), to: hour(8, 5, 7) }] },
    older: { older: OLDER },
    older_away: { without: { n: 1, some: ["media/2026-10/beach.jpg"] }, older: OLDER, in: ["Backup Disk"] },
    ready: { without: { n: 5, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] }, again: true, ready: { files: 4, entries: 0 } },
    late: { damaged: true, came: { n: 1, some: [{ path: "From the backup/projects.json", at: hour(3, 12, 6), what: "own" }] } },
    ended: { came: { n: 3, some: [{ path: "From the backup/apps/trip/thesis.md", at: hour(3, 12, 6) }, { path: "From the backup/keys.env", at: hour(3, 12, 6), what: "keys" }, { path: "From the backup/saved/p.enc", at: hour(3, 12, 6), what: "saved" }] } },
    stuck: { without: { n: 1, some: ["media/2026-10/beach.jpg"] }, again: true, stuck: true },
    old: { without: { n: 5, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] }, old: [{ name: "Dropbox", at: "/Users/ada/Dropbox/Ducter Backup calm-otter-lamp" }] },
    in: { without: { n: 5, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] }, in: ["Google Drive"] },
  };
  const FLAWS: Record<string, Flaws> = {
    skipped: { skipped: { n: 1, some: [secret] } },
    lost: { lost: { n: 3, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] } },
    gone: { gone: [hour(3, 12, 24)] },
    kept: { kept: hour(3, 12, 4) },
    note: { note: hour(3, 12, 2) },
    kept_bucket: { kept: hour(3, 12, 4) },
    kept_drive: { kept: hour(3, 12, 4) },
    again: { again: { files: { n: 5, some: ["media/2026-12/scan.png", "media/2026-12/trip.mov", "saved/logins.json"] }, backups: [hour(3, 12)] } },
    again_one: { again: { files: { n: 1, some: ["media/2026-12/scan.png"] } } },
    unread: { unread: hour(3, 12, 4) },
    here: { here: { n: 3, days: [hour(12, 0, 9).slice(0, 10), hour(12, 0, 7).slice(0, 10), hour(12, 0, 5).slice(0, 10)] } },
    here_one: { here: { n: 1, days: [hour(12, 0, 9).slice(0, 10)] } },
    opens: { opens: hour(3, 12, 9) },
    newer: { newer: { at: hour(3, 12, 2), of: hour(3, 12, 6) } },
    all: { skipped: { n: 12, some: [secret, "apps/trip/", "media/2026-12/scan.png"] }, lost: { n: 3, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] }, again: { files: { n: 2, some: ["media/2026-12/scan.png", "media/2026-12/trip.mov"] } }, gone: [hour(3, 12, 24), hour(3, 12, 31)], kept: hour(3, 12, 4) },
  };

  const days = Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, at: hour(3, 12, i < 8 ? i : (i - 6) * 7), bytes: SIZE - i * 9 * 1024 ** 2, ...(i === 3 ? { without: 2 } : {}) }));
  const FORMER = [{ name: disk.name, at: disk.at }];
  const look = (l: Look): BackupView => ({ ...on(), look: l });
  const opened = (of: string): Look => ({ at: "opened", older: { n: 1, some: ["media/2026-12/thesis.md"] }, folder: `/Users/ada/Ducter backup ${new Date(of).toLocaleDateString("sv")} 03.12`, of, shut: { n: 41, some: ["channels.json", "devices.db", "home-key.pem", "keys.env", "partners.json"] }, without: { n: 2, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov"] }, missing: 1204 });
  const SCENES: Record<string, () => BackupView> = {
    off,
    off_no_places: () => ({ backup: { at: "off", offers: [] } }),
    off_stopped: () => ({ backup: { at: "off", offers: offers(zh), left: { place: drive, last: hour(3, 12, 9) } } }),
    checking: () => ({ backup: { at: "checking", place: drive } }),
    checking_asks: () => ({ backup: { at: "checking", place: drive, asks: true } }),
    checking_change: () => ({ backup: { at: "checking", place: bucket, was: drive } }),
    passphrase: () => ({ backup: { at: "passphrase", place: drive, passphrase: words[0]! } }),
    passphrase_bucket: () => ({ backup: { at: "passphrase", place: bucket, passphrase: words[0]! } }),
    passphrase_here: () => ({ backup: { at: "passphrase", place: folder, passphrase: words[0]! } }),
    passphrase_anew: () => ({ backup: { at: "passphrase", place: drive, passphrase: words[1]!, anew: true } }),
    passphrase_elsewhere: () => ({ backup: { at: "passphrase", place: drive } }),
    passphrase_fresh: () => ({ backup: { at: "passphrase", place: bucket, passphrase: words[1]!, fresh: true, was: drive } }),
    // Backups went elsewhere before: that opens only with the passphrase from then.
    on_former: () => ({ ...on(), former: FORMER }),
    on_aside: () => ({ ...on(), aside: 1.4 * GB }),
    on_former_aside: () => ({ ...on(), former: FORMER, aside: 1.4 * GB }),
    on_former_same: () => ({ ...on(), former: [{ name: drive.name, at: `${drive.at.slice(0, drive.at.lastIndexOf("/"))}/Ducter Backup quiet-heron-meadow` }] }),
    passphrase_anew_former: () => ({ backup: { at: "passphrase", place: drive, passphrase: words[1]!, anew: true }, former: FORMER }),
    passphrase_after_shut: () => ({ backup: { at: "passphrase", place: drive, passphrase: words[1]! }, former: [{ name: drive.name, at: `${drive.at.slice(0, drive.at.lastIndexOf("/"))}/Ducter Backup quiet-heron-meadow` }] }),
    passphrase_fresh_former: () => ({ backup: { at: "passphrase", place: bucket, passphrase: words[1]!, fresh: true, was: drive }, former: FORMER }),
    passphrase_fresh_off: () => ({ backup: { at: "passphrase", place: bucket, passphrase: words[1]!, fresh: true } }),
    passphrase_fresh_elsewhere: () => ({ backup: { at: "passphrase", place: bucket, fresh: true, was: drive } }),
    passphrase_unseen: () => ({ backup: { at: "passphrase", place: drive }, broke: { why: "failed", place: drive } }),
    first_starting: () => ({ backup: { at: "first", place: drive } }),
    first: () => ({ backup: { at: "first", place: drive, going: { done: Math.round(SIZE * 0.42), size: SIZE } } }),
    first_waiting: () => ({ backup: { at: "first", place: disk, trouble: { why: "not_there", since: hour(2, 0) } } }),
    on: () => on(),
    on_up: () => on(drive, { up: { at: "up" } }),
    on_unseen: () => on(drive, { up: { at: "unseen" } }),
    on_going_up: () => on(drive, { last: { ...last, at: hour(3, 12, 1) }, up: { at: "here", of: hour(3, 12), files: 14 } }),
    on_not_up: () => on(drive, { last: { ...last, at: hour(3, 12, 2) }, up: { at: "here", of: hour(3, 12), files: 214 }, trouble: { why: "not_up", since: hour(3, 12, 1) } }),
    on_not_up_long: () => on(drive, { last: { ...last, at: hour(3, 12, 9) }, up: { at: "here", of: hour(3, 12), files: 1_406 }, trouble: { why: "not_up", since: hour(3, 12, 8), long: true } }),
    first_here: () => ({ backup: { at: "first", place: drive, up: { at: "here", of: hour(3, 12), files: 81 } } }),
    first_not_up: () => ({ backup: { at: "first", place: drive, up: { at: "here", of: hour(3, 12), files: 81 }, trouble: { why: "not_up", since: hour(3, 12, 1) } } }),
    on_bucket: () => on(bucket),
    on_here: () => on(folder),
    on_unsure: () => on({ kind: "folder", name: "backup", at: "/backup/Ducter Backup calm-otter-harbor", unsure: true }),
    on_now: () => on(drive, { going: { done: Math.round(SIZE * 0.8), size: SIZE } }),
    ...Object.fromEntries(WHYS.map((w) => [`failing_${w}`, () => on(about(w), { last: { ...last, at: hour(3, 12, 2) }, trouble: { why: w, since: hour(3, 10, 1) } })])),
    ...Object.fromEntries(WHYS.map((w) => [`failing_long_${w}`, () => on(about(w), { last: { ...last, at: hour(3, 12, 9) }, trouble: { why: w, since: hour(3, 10, 8), long: true } })])),
    ...Object.fromEntries(WHYS.map((w) => [`broke_${w}`, () => ({ ...off(), broke: { why: w, place: about(w), ...(w === "another" ? { last: hour(4, 2, 1) } : {}) } })])),
    ...Object.fromEntries(Object.entries(FLAWS).map(([k, flaws]) => [`flaws_${k}`, () => on(k === "kept_bucket" ? bucket : k === "kept" ? disk : drive, { flaws })])),
    ...Object.fromEntries(Object.entries(LEFT).map(([k, left]) => [`flaws_${k}`, () => ({ ...on(), left })])),
    off_left: () => ({ ...SCENES.off_stopped!(), left: LEFT.in! }),
    shut_left: () => ({ ...SCENES.shut!(), left: LEFT.old! }),
    first_left: () => ({ ...SCENES.first_starting!(), left: LEFT.old! }),
    passphrase_left: () => ({ ...SCENES.passphrase_bucket!(), left: LEFT.in! }),
    again_asking: () => ({ ...on(), left: LEFT.left!, again: { at: "asking" } }),
    again_none: () => ({ ...on(), left: LEFT.left!, again: { at: "asked", files: 0, entries: 0 } }),
    shut: () => ({ backup: { at: "shut", offers: offers(zh) } }),
    look_listing: () => look({ at: "listing" }),
    look_days: () => look({ at: "days", backups: days }),
    look_none: () => look({ at: "days", backups: [] }),
    look_opening: () => look({ at: "opening", of: days[2]!.at, done: Math.round(SIZE * 0.42), size: SIZE }),
    look_opened: () => look({ ...opened(days[2]!.at), missing: 1204 } as Look),
    look_failed: () => ({ ...on(), broke: { why: "not_there", place: drive } }),
    broke_anew: () => ({ ...on(), broke: { why: "unreachable", place: bucket } }),
    broke_change: () => ({ ...on(), broke: { why: "key_refused", place: bucket } }),
  };
  const start = o.first ?? "off";
  if (!SCENES[start]) throw new Error(`DEMO_BACKUP is one of: ${Object.keys(SCENES).join(", ")}`);
  let view = SCENES[start]!();
  let ownKey = false; // the change on its way brings a passphrase of its own
  let still = false;
  let run = 0;
  const to = (v: BackupView) => void (view = v);
  function walk(...steps: (() => unknown)[]): void {
    const mine = ++run;
    if (still || o.still()) return;
    void (async () => {
      for (const s of steps) {
        await Bun.sleep(o.step);
        if (mine !== run) return;
        await s();
      }
    })();
  }
  const going = (put: (g: { done: number; size: number }) => BackupView, end: () => BackupView) => async () => {
    const mine = run;
    for (let i = 0; i <= 30 && mine === run; i++, await Bun.sleep(o.step / 6)) to(put({ done: Math.round((SIZE * i) / 30), size: SIZE }));
    if (mine === run) to(end());
  };
  const done = (place: BackupPlace) => on(place, { last: { at: new Date().toISOString(), sent: 106 * 1024 ** 2 } });

  function verb(v: BackupVerb, view0: BackupView): void {
    const b = view.backup;
    const now = b.at === "on" ? b.place : undefined;
    switch (v.do) {
      case "use": {
        const place = v.place ? placeOf(v.place, zh) : (view0.broke?.place ?? ("place" in b ? b.place : disk));
        const back = view;
        if (v.place) ownKey = !!v.fresh;
        const own = ownKey;
        to({ backup: { at: "checking", place, ...(now ? { was: now } : {}) } });
        if (v.place && "bucket" in v.place && v.place.bucket.secret === "wrong") return walk(() => to({ ...back, broke: { why: "key_refused", place } }));
        if (place.kind === "disk" && !v.fresh) return walk(() => to({ ...back, broke: { why: "another", place, last: hour(4, 2, 1) } }));
        if (v.place && "bucket" in v.place && v.place.bucket.secret === "region" && !v.place.bucket.region) return walk(() => to({ ...back, broke: { why: "region", place } }));
        if (own) return walk(() => to({ backup: { at: "passphrase", place, passphrase: words[1]!, fresh: true, ...(now ? { was: now } : {}) } }));
        return walk(() => to(now ? done(place) : { backup: { at: "passphrase", place, passphrase: words[0]! } }));
      }
      case "cancel":
        return to((b.at === "checking" || b.at === "passphrase") && b.was ? on(b.was) : off()), walk();
      case "written":
        if (b.at !== "passphrase") return;
        if (!b.passphrase) return to({ backup: b, broke: { why: "failed", place: b.place } });
        if (b.anew) return to(on(b.place)), walk();
        to({ backup: { at: "first", place: b.place } });
        return walk(going((g) => ({ backup: { at: "first", place: b.place, going: g } }), () => done(b.place)));
      case "new_passphrase":
        if (b.at === "off" || b.at === "checking") return;
        return to({ backup: { at: "passphrase", place: b.place, passphrase: words[1]!, ...(b.at === "on" ? { anew: true } : b.at === "passphrase" ? { ...(b.anew ? { anew: true } : {}), ...(b.fresh ? { fresh: true } : {}), ...(b.was ? { was: b.was } : {}) } : {}) } }), walk();
      case "now":
        if (b.at !== "on" && b.at !== "first") return;
        return walk(going((g) => (b.at === "on" ? on(b.place, { going: g }) : { backup: { at: "first", place: b.place, going: g } }), () => done(b.place)));
      case "again": {
        const l = view.left;
        if (l?.ready) return to(on(b.at === "on" ? b.place : drive)), walk();
        to({ ...view, again: { at: "asking" } });
        return walk(() => to({ ...on(), left: LEFT.ready!, again: { at: "asked", files: 4, entries: 0 } }));
      }
      case "forget":
        return to(b.at === "on" ? on(b.place) : view), walk();
      case "days":
        to({ ...view, look: { at: "listing" } });
        return walk(() => to(look({ at: "days", backups: days })));
      case "open": {
        const of = days.find((d) => d.id === v.id)?.at ?? days[0]!.at;
        to(look({ at: "opening", of, done: 0, size: 0 }));
        return walk(going((g) => look({ at: "opening", of, ...g }), () => look(opened(of))));
      }
      case "close":
        return to({ backup: view.backup }), walk();
      case "stop":
        return to({ backup: { at: "off", offers: offers(zh), ...("place" in b ? { left: { place: b.place, last: last.at } } : {}) } }), walk();
    }
  }

  return async (req: Request, url: URL): Promise<Response | undefined> => {
    if (url.pathname === `${BACKUP_PATH}/demo`) {
      const scene = url.searchParams.get("scene");
      if (scene && !SCENES[scene]) return new Response("no such scene\n", { status: 404 });
      if (scene) run++, (still = url.searchParams.get("still") === "1"), to(SCENES[scene]!());
      return Response.json({ scenes: Object.keys(SCENES), view });
    }
    if (url.pathname !== BACKUP_PATH) return undefined;
    if (req.method === "POST") {
      const before = view;
      view = { backup: view.backup, ...(view.left ? { left: view.left } : {}), ...(view.look ? { look: view.look } : {}) }; // what broke belongs to the last try
      verb((await req.json()) as BackupVerb, before);
    }
    return Response.json(view, { headers: { "cache-control": "no-store" } });
  };
}
