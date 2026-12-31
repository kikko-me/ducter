// D1212: where a backup goes, or is looked for: the places this computer already has, by name, then a folder
// and the person's own bucket. One list and two short forms, shared by Settings and a new Ducter's first page.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { BackupPlace, BackupWhy, PlaceOffer } from "@ducter/protocol/src/backup.ts";
import { tidySize } from "@ducter/protocol/src/tidy.ts";
import { A } from "./app.ts";
import { fieldOf, wantsRegion, whySaid, type PlaceForm, type WhyFacts } from "./backup-words.ts";
import { BrandTile } from "./brand.tsx";
import { Btn, LinkBtn } from "./controls.tsx";
import { shownDeviceName } from "./format.ts";
import { GField, OnwardRow, Group, Kept, Tile } from "./set-grid.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
const R2_KEYS = "https://developers.cloudflare.com/r2/api/tokens/";

/** The computer Ducter runs on: the one whose folders these are, never the one this page is open on. */
export function homeFacts(): WhyFacts {
  const d = A.devices?.find((x) => x.home);
  const n = d?.name || A.homeName || A.linkMemo.get().home;
  return { computer: n ? shownDeviceName(n) : t("mv.this"), mac: (d?.platform ?? "").startsWith("darwin") };
}

/** Which computers there are, asked for once: a new Ducter's first page opens before anything else has. */
export function useHome() {
  useEffect(() => {
    if (A.S.welcomed && !A.devices) A.send({ t: "devices" });
  }, [A.S, A.S.welcomed]);
}

// One family of marks in the line's ink, on the same white clay tile the products' own marks stand on.
const MARKS = {
  drive: "M7 18.5a4.2 4.2 0 0 1-.6-8.36 5.6 5.6 0 0 1 10.9 1.1A3.7 3.7 0 0 1 16.8 18.5z",
  disk: "M6.2 6.5h11.6a2 2 0 0 1 2 1.7l1 6.3v2.5a2 2 0 0 1-2 2H5.2a2 2 0 0 1-2-2v-2.5l1-6.3a2 2 0 0 1 2-1.7zM3.5 14.2h17M16.8 16.7h.5",
  share: "M7 3.5h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM9.7 7.5v6M14.3 7.5v6M9.7 17.2h.1M14.3 17.2h.1",
  folder: "M3.5 8a2 2 0 0 1 2-2h3.6l2.2 2.3h7.2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z",
  bucket: "M4.7 7c0-1.5 3.3-2.7 7.3-2.7s7.3 1.2 7.3 2.7-3.3 2.7-7.3 2.7S4.7 8.5 4.7 7zM4.7 7l1.5 10.4c.2 1.5 2.7 2.6 5.8 2.6s5.6-1.1 5.8-2.6L19.3 7",
  file: "M7 3.5h6.5L18.5 8.5V18.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM13.3 3.7v5h5M8.7 13h6.5M8.7 16.5h4",
} as const;
const BRANDS: Record<string, string> = { google_drive: "googledrive", dropbox: "dropbox", icloud: "icloud", box: "box" };

/** A place's picture: the product's own mark, or what kind of thing it is. */
export function PlaceTile({ kind, app }: { kind: keyof typeof MARKS; app?: string }) {
  if (app && BRANDS[app]) return <BrandTile name={BRANDS[app]!} />;
  return (
    <Tile mark>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d={MARKS[kind]} />
      </svg>
    </Tile>
  );
}
export const PlaceMark = ({ place }: { place: BackupPlace }) => <PlaceTile kind={place.kind} app={place.app} />;

/** What stands under a place's name: whose account when there are two, else what kind it is and the room there. */
const offerFacts = (o: PlaceOffer) => (o.account ? [o.account] : [t(`bk.kind.${o.kind}`), ...(o.free !== undefined ? [t("bk.free", tidySize(o.free))] : [])]);

export function Places(p: { offers: PlaceOffer[]; onOffer: (o: PlaceOffer) => void; onFolder: () => void; onBucket: () => void; children?: ComponentChildren }) {
  const some = p.offers.length > 0;
  return (
    <Group label={t("bk.places")} class="bkp-places">
      {p.offers.map((o) => (
        <OnwardRow key={o.id} tile={<PlaceTile kind={o.kind} app={o.app} />} title={o.name} facts={offerFacts(o)} onClick={() => p.onOffer(o)} />
      ))}
      <OnwardRow tile={<PlaceTile kind="folder" />} title={t(some ? "bk.folder.more" : "bk.folder")} line={some ? t("bk.folder.more.line", homeFacts().computer) : t("bk.folder.line")} onClick={p.onFolder} />
      <OnwardRow tile={<PlaceTile kind="bucket" />} title={t("bk.bucket")} line={t("bk.bucket.line")} onClick={p.onBucket} />
      {p.children}
    </Group>
  );
}

/** The folder's one field, or the bucket's four. What was wrong with the last try stands under its own field. */
export function PlaceFields({ kind, form, set, why, place, reads }: { kind: "folder" | "bucket"; form: PlaceForm; set: (f: Partial<PlaceForm>) => void; why?: BackupWhy; place?: BackupPlace; /** Only to come back from. */ reads?: boolean }) {
  const f = homeFacts();
  const at = why && fieldOf(why, kind);
  const said = why ? whySaid(A.L, why, place, f, reads ? "read" : true) : undefined;
  const err = (k: typeof at) => (at === k && said ? A.L.t("bk.err", said.title, said.how) : undefined);
  if (kind === "folder")
    return <GField id="bkp-folder" label={t("bk.folder.field")} secret={false} value={form.folder} placeholder={f.mac ? "/Volumes/Backup" : "/mnt/backup"} wrong={at === "folder"} err={err("folder")} note={t("bk.folder.note", f.computer)} onInput={(folder) => set({ folder })} />;
  return (
    <>
      <GField id="bkp-address" label={t("bk.address")} secret={false} value={form.address} placeholder="https://…" wrong={at === "address"} err={err("address")} onInput={(address) => set({ address })} />
      <GField id="bkp-bucket" label={t("bk.bucket.field")} secret={false} value={form.bucket} placeholder="ducter-backup" wrong={at === "bucket"} err={err("bucket")} onInput={(bucket) => set({ bucket })} />
      {wantsRegion(form, why) && <GField id="bkp-region" label={t("bk.region")} secret={false} value={form.region ?? ""} placeholder="us-east-1" wrong={at === "region"} err={err("region")} note={t("bk.region.note")} onInput={(region) => set({ region })} />}
      <GField id="bkp-id" label="Access Key ID" secret={false} value={form.id} placeholder="" wrong={at === "key" || why === "no_access"} onInput={(id) => set({ id })} />
      <GField id="bkp-secret" label="Secret Access Key" value={form.secret} placeholder="" wrong={at === "key"} err={err("key")} note={form.held ? t("bk.secret.held") : t("bk.secret.note", f.computer)} onInput={(secret) => set({ secret })} />
    </>
  );
}

export const BucketHelp = ({ s }: { s: string }) => (
  <>
    <Kept s={s} />
    <LinkBtn kind="text" size="sm" href={R2_KEYS} label={t("bk.bucket.link")} />
  </>
);

/** Which ones, behind one tap: a file, a folder, or when. */
export function WhichOnes({ names, about }: { names: string[]; about: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn kind="text" size="sm" flush chev expanded={open} class="bkp-which" label={t("bk.flaw.which")} about={about} onClick={() => setOpen(!open)} />
      {open && (
        <ul class="bkp-names">
          {names.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
    </>
  );
}
