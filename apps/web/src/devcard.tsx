// 你的设备 / Your devices on the phone (D148, D155, D156, D161): one line per device, and a tap
// pushes its character sheet: the device's clay big on top, its name renamed in place, one
// status line, its AI agents as coins whose detail opens in place, its abilities as chips, one
// line of how it is connected (⋯ opens the connections in place), Ducter's version only with an
// update, one 断开这台 {device}. Every control here is a shared one (controls.tsx).
import { SFState } from "./set-land.ts";
import { computerOf } from "./where.ts";
import { BACKUP_PANE, BackupRow, BackupSettings } from "./backup-settings.tsx";
import { MOVE_PANE, MoveRow, MoveSettings } from "./move-settings.tsx";
import { KeyRow } from "./settings-more.tsx";
import { PhoneBlock, PhoneInfo, startInstall } from "./phone-use.tsx";
import { ComputerBlock, ComputerInfo } from "./computer-use.tsx";
import { Guard, HandsetBody, HandsetChip } from "./handset.tsx";
import { updatingWords } from "./agent-progress.ts";
import type { DeviceHarness, DeviceUpdate, DeviceVia, DeviceView, ExitView, ReachWay } from "@ducter/protocol";
import { inApp } from "./native.ts";
import { AppUpdateRow, androidAppVersion } from "./app-update.tsx";
import { clientShape, computerKey, computerName, moreAccounts, tasksDevice, tasksOn, TRY_LIVE, type TaskAccounts } from "@ducter/protocol";
import { changelogUrl } from "@ducter/protocol/src/version.ts";
import { tidySize } from "@ducter/protocol/src/tidy.ts";
import { Fragment, type ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { A } from "./app.ts";
import { AddRow, BackRow, Btn, Chip, LinkBtn, CoinButton, DangerButton, Facts, Field, Fold, How, ListRow, MoreButton, RenameTitle, Seg, SocketButton, TextBox, Toggle, TextLink } from "./controls.tsx";
import { Coin } from "./coin.tsx";
import { noBrain, webOptIn } from "./partner-story.tsx";
import { AboutComputer } from "./about-computer.tsx";
import { openKeep } from "./keep.tsx";
import { ago, behind, harnessName, keepNames, memWords, phaseLine as phaseWords, spoken } from "./format.ts";
import { agentBehind, agentRunning, androidApp, chipsFor, type ChipLook, type Client, lendWord, listWord, statusLine, versionFacts, viaText } from "./sheet.ts";
import { attention, placeOf } from "./store.ts";
import { disablePush } from "./push-client.ts";
import { turnOnPush } from "./views.tsx";
import { liveSize } from "./live.tsx";
import { Mark, UpdateAllCard } from "./updateall.tsx";
import { isWin, UPDATE_LINE_IMAGE, updateLine, updatableFromHere, updatesAtNight } from "./update-lines.ts";
import { Qr } from "./phone.tsx";
import { AnywhereInfo } from "./anywhere-info.tsx";
import { AddDeviceRow, CopyLine, LendSheet } from "./lend.tsx";
import { AgentRow, SetupAnswer, canSignOut } from "./agent-setup.tsx";
import { MemOnDevice } from "./worker-mem.tsx";
import { ACP, AcpAddPart, AcpCoinDetail } from "./devacp.tsx";
import { MemAction } from "./mem-plugin.tsx";
import { RecordsOnDevice } from "./worker-records.tsx";
import { KeptKeys } from "./autofill.tsx";
import { FolderRow } from "./folder-row.tsx";
import { GhRow } from "./gh-row.tsx";
import { Said } from "./set-grid.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
const art = (n: string) => `app/art/${n}.webp`;

// D690 (#280): the one line to run on a computer whose Ducter can't be updated from here: its
// platform's installer, or the checkout's own update. A Windows worker from before this release
// reports source although it is a compiled zip install, so it gets the installer, and self-update
// works from then on. Batch C: the list row speaks only where the hero can't update the computer.
export { updateLine };

// D155: one computer, one card. The command line (and the app window on a computer that does
// tasks) folds into its computer's card; alone, it stands as its computer, never "CLI on …".
const isCli = (cl: Client) => cl.form === "cli" || (!cl.form && cl.name.startsWith("CLI on "));
function clientComputer(cl: Client): string {
  if (cl.computer) return computerName(cl.computer); // D310: never "Mac.lan"
  if (isCli(cl)) return computerName(cl.name.replace(/^CLI on /, ""));
  return /^(darwin|linux|win)/i.test(cl.platform) ? computerName(cl.name) : "";
}
const clientName = (cl: Client) => (isCli(cl) && cl.name.startsWith("CLI on ") ? clientComputer(cl) || cl.name : cl.name);

/** Which clients fold into which card ("dev:id" | "cl:id"), and which get none of their own. */
export function foldClients(devices: DeviceView[], clients: Client[]): { hidden: Set<string>; members: Map<string, Client[]> } {
  const key = computerKey; // D310: one computer by any of its names
  const workers = new Map<string, string>();
  for (const dv of devices) if (!dv.home) workers.set(key(dv.computer || dv.name), `dev:${dv.id}`);
  const apps = new Map<string, string>();
  for (const cl of clients) {
    const k = key(clientComputer(cl));
    if (k && !isCli(cl) && !apps.has(k)) apps.set(k, `cl:${cl.id}`);
  }
  const hidden = new Set<string>();
  const members = new Map<string, Client[]>();
  for (const cl of clients) {
    const k = key(clientComputer(cl));
    if (!k) continue;
    const owner = workers.get(k) ?? (isCli(cl) ? apps.get(k) : undefined);
    if (!owner) continue;
    hidden.add(cl.id);
    members.set(owner, [...(members.get(owner) ?? []), cl]);
  }
  return { hidden, members };
}

/** What a phone or a window is, for its accessible name (the clay says it on screen). */
function clientKind(cl: Client): string {
  const p = cl.platform.toLowerCase();
  if (isCli(cl)) return t("device.kind.cli");
  if (p.includes("ios") || p.includes("iphone")) {
    const kind = cl.name.startsWith("iPad") ? "ipad" : "iphone"; // an iPad pairs as "iPad" (D176, D291)
    return t(`device.kind.${kind}.${p.includes("app") ? "app" : "safari"}`); // the app says "-app" (D291)
  }
  if (p.includes("android")) return t(androidApp(cl) ? "device.kind.android.app" : "device.kind.android"); // the Android app (D178)
  if (p.startsWith("darwin") || p.includes("mac")) return t("device.kind.mac.app");
  return p ? t("device.kind.browser") : t("device.kind.other");
}

const homeName = () => A.devices?.find((d) => d.home)?.name ?? "";

/** Tasks working on a device now. */
export function runningOn(dv: DeviceView): number {
  let n = 0;
  for (const task of A.S.tasks.values()) {
    const d = placeOf(task).device;
    if (attention(task) === "working" && d && (d === dv.id || d === dv.name)) n++;
  }
  return n;
}

/** The device's clay in its state. */
export function deviceArt(dv: DeviceView): string {
  if (dv.state === "unreachable") return art("dev_device_unreachable");
  if (dv.kind === "phone") return art("dev_phone");
  const kind = dv.kind === "mini" || dv.kind === "server" ? dv.kind : "laptop";
  return art(`dev_${kind}_${dv.state === "asleep" ? "asleep" : "awake"}`);
}
/** A client's clay: a computer for an app window, else its handheld's shape (D263: a tablet, a foldable, a phone). */
export const clientArt = (cl: Client) =>
  /^(darwin|linux|win)/i.test(cl.platform) && !/ios|iphone|android|web/i.test(cl.platform) ? art(cl.connected ? "dev_laptop_awake" : "dev_laptop_asleep") : art(`dev_${clientShape(cl)}`);

// The coins whose update just landed pop once (§7); the phase seen last time, per coin.
const lastPhase = new Map<string, string>();
const popped = new Map<string, number>();

/**
 * The card a 你的设备 tap opened (`dev:<id>` or `cl:<id>`), while it is still there to show (D311:
 * the page's own ‹ 设置 and title step aside for it, so one way back shows, to the list it came from).
 */
export function deviceCardShown(open: string | null): boolean {
  if (A.lend) return true; // D347, D358: the add sheet brings its own back row
  if (open === MOVE_PANE || open === BACKUP_PANE) return true; // D1211, D1212: their pages bring their own way back
  if (!open || !A.devices?.length) return false;
  if (open.startsWith("dev:")) return A.devices.some((d) => `dev:${d.id}` === open);
  const f = foldClients(A.devices, A.reach?.clients ?? []);
  return !!A.reach?.clients.some((c) => `cl:${c.id}` === open && !f.hidden.has(c.id));
}

/** 你的设备 / Your devices: one line each; a tap pushes the device's sheet (the page holds which, D311). */
export function DevicesSection({ open, setOpen }: { open: string | null; setOpen: (v: string | null) => void }) {
  // Every time it opens: the home also reads the latest release again when its answer is older
  // than 15 minutes, so "up to date" is never stale here.
  useEffect(() => {
    if (A.S.welcomed) A.send({ t: "devices" });
  }, []);
  const to = SFState.land?.dev;
  useEffect(() => {
    // D1230: a landing on one computer's card opens it (SetLanding finds the part).
    const dv = to && A.devices?.length ? computerOf(to) : undefined;
    if (!dv) return;
    delete SFState.land?.dev;
    setOpen(`dev:${dv.id}`);
  }, [to, !!A.devices?.length]);
  // D347: the sheet doesn't wait for the list (the partner's card opens it before Devices has come).
  if (A.lend) return <LendSheet />;
  if (open === MOVE_PANE) return <MoveSettings close={() => setOpen(null)} />;
  if (open === BACKUP_PANE) return <BackupSettings close={() => setOpen(null)} />;
  const list = A.devices;
  if (!list?.length) return null;
  const f = foldClients(list, A.reach?.clients ?? []);
  for (const dv of list)
    for (const h of dv.harnesses) {
      const k = `${dv.id}|${h.harness}`;
      const ph = h.update?.phase ?? "";
      const prev = lastPhase.get(k);
      if (prev !== undefined && ph === "done" && prev && prev !== "done" && prev !== "failed") popped.set(k, Date.now());
      lastPhase.set(k, ph);
    }
  const shownDev = open?.startsWith("dev:") ? list.find((d) => `dev:${d.id}` === open) : undefined;
  const shownCl = open?.startsWith("cl:") ? A.reach?.clients.find((c) => `cl:${c.id}` === open && !f.hidden.has(c.id)) : undefined;
  if (shownDev || shownCl)
    return (
      <section class="set devices">
        <BackRow label={t("devices.title")} onClick={() => setOpen(null)} />
        {shownDev ? <DeviceSheet dv={shownDev} folded={f.members.get(`dev:${shownDev.id}`) ?? []} go={(id) => setOpen(`dev:${id}`)} /> : <ClientSheet cl={shownCl!} folded={f.members.get(`cl:${shownCl!.id}`) ?? []} />}
      </section>
    );
  return (
    <section class="set devices">
      <UpdateAllCard />
      <div class="plist">
        {list.map((dv) => {
          const w = listWord(A.L, dv, { persona: A.S.personaName, running: runningOn(dv), blind: !!A.settings && noBrain() });
          // Batch C: only a computer the one 更新 can't reach speaks in its row; the others are in the hero.
          return <ListRow key={dv.id} art={deviceArt(dv)} name={dv.name} word={w.text} tone={w.tone} update={dv.update && behind(dv.update) && !updatableFromHere(dv) && !updatesAtNight(dv) ? t("devices.update_word") : undefined} onClick={() => setOpen(`dev:${dv.id}`)} />;
        })}
        {A.reach?.clients
          .filter((cl) => !f.hidden.has(cl.id))
          .map((cl) => {
            const lend = lendWord(A.L, cl); // D398: can be lent, or lent now
            return (
              <ListRow
                key={cl.id}
                art={clientArt(cl)}
                name={clientName(cl)}
                word={lend ? lend.text : cl.connected ? t("list.state.now") : cl.lastSeen ? t("list.state.seen", ago(A.L, cl.lastSeen)) : t("device.client.never")}
                tone={lend?.tone}
                onClick={() => setOpen(`cl:${cl.id}`)}
              />
            );
          })}
        {/* D358: one way to add a device, a row like the others; its sheet asks what it is for. */}
        <AddDeviceRow />
      </div>
      {/* D1212: 备份 / Backup, where it stands. */}
      <BackupRow open={() => setOpen(BACKUP_PANE)} />
      {/* D1211: 搬到另一台电脑 / Move to another computer (while this Ducter is new: bring mine here). */}
      <MoveRow open={() => setOpen(MOVE_PANE)} />
      {/* D273: the version line and the night's updates, one group, the control at the right edge. */}
      <div class="set-card">
        <Versions />
        {/* D365: what the night's updates do is the switch's own line, as on the Mac, not a stray note under the card. */}
        {A.settings && (
          <Toggle
            label={t("settings.versions.night")}
            // Settings pass 3: each computer's name stays whole (「MacBook / Air」 broke at 1180).
            help={keepNames(nightHelp(list, A.settings))}
            how={t("settings.versions.night.how")}
            checked={!!A.settings.autoUpdate}
            onChange={(v) => A.setSettings({ autoUpdate: v })}
          />
        )}
      </div>
    </section>
  );
}

/** Never "latest" without when it was read, said as one phrase as on the Mac (D296): 3 分钟前看过，已经是最新的. */
function upToDate(u: DeviceUpdate): string {
  if (!u.checkedAt) return t("devup.current");
  const age = Date.now() - Date.parse(u.checkedAt);
  return age < 2 * 60_000 ? t("settings.versions.current.now") : t("settings.versions.current", ago(A.L, u.checkedAt));
}

/**
 * D690 (#280): the night's plan covers only the computers that update themselves (how "self");
 * the switch says which ones, so it never reads as "everything". An app, a source checkout or an
 * old one is named apart, and its row says how it updates. Off, there is no night plan to describe:
 * it says what off means (Settings P3: a new version waits for 更新; "each row says how" pointed at rows that
 * said nothing when every computer was current).
 */
export function nightHelp(devices: DeviceView[], s: NonNullable<typeof A.settings>): string {
  const said = (xs: string[]) => xs.join(t("acct.sep"));
  // D1232: a container's own updater isn't this switch's.
  const own = devices.filter((d) => d.update?.nightly).map((d) => d.name);
  const apart = own.length ? t("settings.versions.night.apart", said(own)) : "";
  if (!s.autoUpdate) return t("settings.versions.night.off") + apart;
  const covered = devices.filter((d) => d.update?.how === "self").map((d) => d.name);
  if (!covered.length) return apart.trim() || t("settings.versions.night.none");
  const others = devices.filter((d) => d.update && d.update.how !== "self" && !d.update.nightly).map((d) => d.name);
  // D719's words, taken by the web (D870): one computer agrees in number.
  const tail = others.length ? t(others.length === 1 ? "settings.versions.night.other1" : "settings.versions.night.others", said(others)) : "";
  return (s.quiet?.start ? t("settings.versions.night.quiet", s.quiet.start, s.quiet.end, said(covered)) : t("settings.versions.night.note", said(covered))) + tail + apart;
}

/**
 * D161 (5): the card says Ducter's version only with an update; when it is current, the list says
 * so once, with 检查更新 (在查… in the same place while it asks, D167). D374: a row like the switch
 * under it (its name, its line, the button at the right edge), as the Mac's versions card.
 */
function Versions() {
  const home = A.devices?.find((d) => d.home);
  const u = home?.update;
  if (!home || !u || !u.latest || u.available || u.phase) return null;
  return (
    <div class="set-row dc-versions">
      <span class="grow">
        <b>{t("settings.versions.title")}</b>
        <small>{upToDate(u)}</small>
      </span>
      {A.checkingUpdates ? <small class="dc-checking">{t("devup.checking")}</small> : <Btn kind="secondary" size="sm" label={t("devup.checknow")} onClick={() => A.checkUpdates(home.id)} />}
    </div>
  );
}

/** The clay, big, standing on its own little ground. */
function Hero({ src, grey, tall, shape, motion }: { src: string; grey?: boolean; tall?: boolean; shape?: string; motion: string }) {
  return (
    <div class="dc-hero" aria-hidden="true">
      <div class="ground" />
      <img class={`art${tall ? " tall" : ""}${shape ? ` ${shape}` : ""}${grey ? " grey" : ""} ${motion}`} src={src} alt="" />
      {grey && <div class="mist" />}
    </div>
  );
}

function DeviceSheet({ dv, folded, go }: { dv: DeviceView; folded: Client[]; go: (id: string) => void }) {
  const s = statusLine(A.L, dv, { persona: A.S.personaName, home: homeName(), running: runningOn(dv), ago: dv.lastSeen ? ago(A.L, dv.lastSeen) : "" });
  const motion = dv.state === "awake" ? (dv.kind === "server" ? "drift" : "float") : dv.state === "asleep" ? "blanket" : "";
  // D363: the card opened: that computer looks at its AI agents again (one installed by hand shows now).
  useEffect(() => {
    if (dv.state === "awake") A.agentSetup(dv.home ? "local" : dv.id, "look");
  }, [dv.id]);
  return (
    <div class="dc" role="group" aria-label={dv.name}>
      <Hero src={deviceArt(dv)} grey={dv.state === "unreachable"} tall={dv.kind === "phone"} motion={motion} />
      <div class="dc-name">
        <RenameTitle id={dv.id} name={dv.name} renamable />
      </div>
      {s.state && (
        <div class={`dc-state ${s.tone}`}>
          <i class="sdot" aria-hidden="true" />
          {s.state}
        </div>
      )}
      {s.text && <div class={`dc-status${s.state ? "" : ` ${s.tone}`}`}>{s.text}</div>}
      <CoinTray dv={dv} />
      {/* D366: Nowledge Mem on a computer for tasks, under its AI agents (only when the home has Mem). */}
      {!dv.home && dv.mem && <div class="dc-mem"><MemOnDevice dv={dv} /></div>}
      {/* D377: the person's own agents' records there, read only after their yes on this card. */}
      {!dv.home && dv.records && <div class="dc-mem"><RecordsOnDevice dv={dv} /></div>}
      {/* D307: on the home's card, a key instead of a subscription (D298), beside its AI agents. */}
      {dv.home && <KeyRow instead />}
      <Chips dv={dv} go={go} />
      {/* D398, D420: what a computer for tasks uses and never sees; on the home, where the conversation is kept. */}
      <Guard words={t(dv.home ? "home.g" : "worker.g", A.S.personaName)} />
      {/* D611: this computer's Ducter folder, a rule row like every other (D592). */}
      <FolderRow dv={dv} />
      <Said k={`folder:${dv.id}`} />
      {/* D1145: this computer's GitHub sign-in, for its tasks' git. */}
      {dv.kind !== "phone" && <GhRow dv={dv} />}
      <DucterLine dv={dv} />
      {/* D514: what Ducter tidied away here, one quiet line; nothing before the first. */}
      {dv.tidied && dv.tidied.count > 0 && <div class="dc-status dc-tidied">{A.L.t("card.tidied", dv.tidied.count, tidySize(dv.tidied.bytes))}</div>}
      {/* D890: an Auto this computer serves isn't ready: one quiet line each, its name opens its page. */}
      {(dv.notReady ?? []).map((x) => (
        <div key={x.keepId} class="dc-status dc-notready">
          <TextLink label={A.L.t("ready.device", x.title)} onClick={() => openKeep(x.keepId)} />
        </div>
      ))}
      {/* D538: what this computer measured of itself, and the person's rules about it. */}
      {dv.kind !== "phone" && <AboutComputer dv={dv} />}
      {/* D539: the keys Ducter keeps on this computer for its tasks here (names only), folded. */}
      {dv.kind !== "phone" && (
        <Fold title={t("kept.title")}>
          <KeptKeys device={dv.home ? "local" : dv.id} />
        </Fold>
      )}
      {/* D293, D398: the home's addresses, or how a worker is connected and its one 断开, folded at the foot. */}
      {dv.home && <Ways home={dv.name} />}
      {!dv.home && (
        <Fold title={t("reach.how")} summary={dv.state === "awake" && dv.via ? t(`reach.via.${dv.via.kind}`) : ""}>
          {dv.state === "awake" && <HowConnected via={dv.via} />}
          <Via card={`dev:${dv.id}`} list={folded} computer={dv.computer || dv.name} />
        </Fold>
      )}
      {!dv.home && <Foot id={dv.id} folded={folded} name={dv.name} means="device.disconnect.means" />}
    </div>
  );
}

function ClientSheet({ cl, folded }: { cl: Client; folded: Client[] }) {
  const name = clientName(cl);
  const mine = A.me?.deviceId === cl.id;
  const lend = mine ? undefined : lendWord(A.L, cl, true); // D398: ready to lend, or lent now
  const line = mine ? t("card.status.this") : lend ? lend.text : cl.connected ? t("device.client.now") : cl.lastSeen ? t("device.client.seen", ago(A.L, cl.lastSeen)) : t("device.client.never");
  const src = clientArt(cl);
  return (
    <div class="dc" role="group" aria-label={spoken(A.L, name, clientKind(cl))}>
      <Hero src={src} tall={src.endsWith("dev_phone.webp")} shape={/dev_(tablet|foldable)\.webp$/.exec(src)?.[1]} motion={cl.connected ? "float" : ""} />
      <div class="dc-name">
        <RenameTitle id={cl.id} name={name} renamable />
      </div>
      <div class={`dc-status${lend?.tone ? ` ${lend.tone}` : ""}`}>{line}</div>
      {mine && <NotifyChip />}
      {/* D342: this phone, in the Android app: the app's own version and 检查更新. */}
      {mine && androidAppVersion() && (
        <div class="set-card">
          <AppUpdateRow />
        </div>
      )}
      <HandsetChip cl={cl} />
      <HandsetBody cl={cl} />
      {/* D398: how it's connected waits folded; its one 移除 stands under it (D1139). */}
      <Fold title={t("reach.how")} summary={cl.connected && cl.via ? t(`reach.via.${cl.via.kind}`) : ""}>
        {cl.connected && <HowConnected via={cl.via} />}
        <Via card={`cl:${cl.id}`} list={[cl, ...folded]} computer={clientComputer(cl)} only={!folded.length} />
      </Fold>
      <Foot id={cl.id} folded={folded} name={name} confirm={isCli(cl) ? t("device.cli.name", clientComputer(cl)) : name} means={isCli(cl) ? "device.disconnect.means.cli" : "device.disconnect.means.client"} />
    </div>
  );
}

/**
 * D293: how a connected device reaches the home now, and whether anyone in between can read it.
 * Two facts, each its own line (D291); nothing when the home is too old to say.
 */
function HowConnected({ via }: { via?: DeviceVia }) {
  if (!via) return null;
  const line = via.kind === "local" ? "reach.private.local" : via.sealed ? "reach.private" : via.kind === "lan" ? "reach.open.plain" : "reach.open.cloudflare";
  return (
    <div class="dc-reach" role="group" aria-label={t("reach.how")}>
      <div class="dc-reach-list">
        <div class="rw">
          <span class="t">
            <b>{t(`reach.via.${via.kind}`)}</b>
            <small class={via.sealed ? "" : "open"}>{t(line)}</small>
          </span>
        </div>
      </div>
    </div>
  );
}

/** The page's own origin is this way (the web client stays where it was opened, D293). */
const isHere = (url: string) => {
  try {
    return typeof location === "object" && new URL(url).origin === location.origin;
  } catch {
    return false;
  }
};

/**
 * D293: on the home's card, every address that reaches it: what kind, the address, and whether it
 * answers (the home's own check, or a device connected through it now).
 */
function Ways({ home }: { home: string }) {
  const ways = A.reach?.ways;
  if (!ways?.length) return null;
  const here = (w: ReachWay) => !inApp() && isHere(w.url);
  // D398: folded at the card's foot; the summary is the way in use (or the first one).
  const now = ways.find(here) ?? ways[0]!;
  return (
    <Fold title={t("reach.ways.short")} summary={t(`reach.kind.${now.kind}`)}>
    <div class="dc-reach" role="group" aria-label={t("reach.ways", home)}>
      <div class="dc-reach-list" role="list">
        {ways.map((w) => (
          <div class="rw" role="listitem" key={w.url}>
            <span class="t">
              <b>{t(`reach.kind.${w.kind}`)}</b>
              <small>{w.url.replace(/^https?:\/\//, "")}</small>
            </span>
            <span class={`st ${here(w) ? "up" : (w.state ?? "unknown")}`}>{t(here(w) ? "reach.state.here" : `reach.state.${w.state ?? "unknown"}`)}</span>
          </div>
        ))}
      </div>
      {ways.some((w) => w.kind === "tunnel") && <div class="small sub dc-reach-note">{t("reach.note.tunnel")}</div>}
      {!inApp() && ways.length > 1 && <div class="small sub dc-reach-note">{t("reach.note.web")}</div>}
    </div>
    </Fold>
  );
}

/** This phone's own 通知 chip: one tap on or off. */
function NotifyChip() {
  const [info, setInfo] = useState(false);
  const on = A.push === "on";
  const can = on || (A.push === "off" && !!A.me?.push.publicKey);
  return (
    <>
      <div class="dc-chips">
        <Chip
          label={t("chip.notify")}
          art={art("wait_mail")}
          look={on ? "on" : can ? "add" : "off"}
          infoOpen={info}
          onInfo={() => setInfo(!info)}
          onClick={async () => {
            if (on) A.push = await disablePush(A.api);
            else if (can) A.push = await turnOnPush();
            else setInfo(true);
            A.changed();
          }}
        />
      </div>
      {info && <div class="dc-note">{t("chip.notify.about")}</div>}
    </>
  );
}

// ---------- what it carries ----------

function CoinTray({ dv }: { dv: DeviceView }) {
  const [open, setOpen] = useState("");
  // D363: one being installed arrives as its coin (a ring while it goes in); the rest wait in the socket.
  const arriving = (h: DeviceHarness) => h.setup?.phase === "installing" || h.setup?.phase === "queued";
  const shown = dv.harnesses.filter((h) => h.installed || arriving(h));
  const missing = dv.harnesses.filter((h) => !h.installed && !arriving(h));
  // D772: the socket is always there on a computer: an ACP agent on it is added from here
  // even when every agent Ducter installs is already on it.
  const socket = missing.length > 0 || dv.harnesses.length > 0;
  const n = shown.length + (socket ? 1 : 0);
  const idx = open === "+" ? shown.length : shown.findIndex((h) => h.harness === open);
  // D772: an ACP agent just added opens on its own tile (what it runs, and 打开 / Turn on).
  useEffect(() => {
    const s = ACP.select;
    if (s?.device === dv.id && shown.some((h) => h.harness === s.id)) {
      ACP.select = undefined;
      setOpen(s.id);
    }
  });
  // D518: tiles are as wide as their names, so the notch points at the chosen tile where it is drawn.
  const tray = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const sel = tray.current?.querySelector<HTMLElement>(".coin-tile.sel");
    const box = tray.current?.getBoundingClientRect();
    const r = sel?.getBoundingClientRect();
    setAt(r && box ? r.left + r.width / 2 - box.left : undefined);
  });
  if (!n) return null;
  const notch = at !== undefined ? `${at}px` : `${((idx + 0.5) / n) * 100}%`;
  return (
    <>
      <div class="dc-tray" ref={tray} role="group" aria-label={t("devices.accounts", dv.name)}>
        {shown.map((h) => {
          const name = harnessName(h.harness);
          const dot = agentBehind(h);
          // D772: an ACP agent is off until its Go, never "signed out".
          const label = spoken(A.L, name, dv.name, !h.loggedIn && t(h.acp ? "acp.dev.off" : "coin.signed_out"), dot && t("agentv.available", h.latest));
          const k = `${dv.id}|${h.harness}`;
          return (
            <CoinButton
              key={h.harness}
              harness={h.harness}
              name={name}
              label={label}
              off={!h.loggedIn || h.trouble?.kind === "root" || dv.state !== "awake"}
              dot={dot}
              running={agentRunning(h) || arriving(h)}
              pop={Date.now() - (popped.get(k) ?? 0) < 600}
              sel={open === h.harness}
              onClick={() => setOpen(open === h.harness ? "" : h.harness)}
            />
          );
        })}
        {socket && <SocketButton label={t("coin.socket")} sel={open === "+"} onClick={() => setOpen(open === "+" ? "" : "+")} />}
      </div>
      {idx >= 0 && (
        <div class="dc-detail" style={{ "--notch": notch }}>
          {open === "+" ? (
            <>
              {!!missing.length && <div class="ln">{t("coin.socket.there", dv.name)}</div>}
              {missing.map((h) => (
                <AgentRow key={h.harness} dv={dv} h={h} />
              ))}
              <SetupAnswer dv={dv} />
              {/* D363: Ducter puts them there itself; only one it can't install is left to that computer. */}
              {/* D416: agy goes to ~/.local/bin, not Ducter's folder (its own row says so). */}
              {/* D625: a coming agent has nothing to do on that computer; its own row says so. */}
              {/* D1299: Grok Build's row and the older Cursor's each say where they come from themselves. */}
              {missing.some((h) => h.trouble?.kind !== "coming" && h.harness !== "grok" && h.harness !== "cursor") && (
                <div class="ln small">{t(missing.some((h) => h.installable && !["antigravity", "grok", "cursor"].includes(h.harness)) ? "ag.where" : "coin.there", dv.name)}</div>
              )}
              {/* D772: the ACP agents on this computer, added here like any other agent. */}
              <AcpAddPart dv={dv} />
            </>
          ) : shown[idx]!.acp ? (
            <AcpCoinDetail dv={dv} h={shown[idx]!} />
          ) : (
            <CoinDetail dv={dv} h={shown[idx]!} />
          )}
        </div>
      )}
    </>
  );
}

/** D820 (where.md §21): an agent's other accounts on the home, under its own: who each is, its
 *  limit, 移除; one being signed in shows its sign-in in place; then 另一个 {agent} 账号. */
function OtherAccounts({ dv, h }: { dv: DeviceView; h: DeviceHarness }) {
  if (!moreAccounts(h.harness) || h.billing === "usage") return null;
  const mine = (dv.accounts ?? []).filter((x) => x.harness === h.harness);
  return (
    <>
      {mine.map((x) => (
        <AgentRow key={x.slot} dv={dv} h={x} />
      ))}
      {dv.state === "awake" && <AddRow flush label={t("loadout.acct.another", harnessName(h.harness))} help={t("loadout.acct.another.line")} onClick={() => A.agentSetup(dv.id, "login", { harness: h.harness, slot: "new" })} />}
    </>
  );
}

/** The slot for more per-agent lines in a coin's detail (D169: its Nowledge Mem line, below). */
export const coinLines: ((dv: DeviceView, h: DeviceHarness) => string)[] = [];
/** What a coinLines line offers to do, right under the lines, with shared controls only (D169: 装上 Nowledge Mem). */
export const coinActions: ((dv: DeviceView, h: DeviceHarness) => ComponentChildren)[] = [];

function agentPhase(u: NonNullable<DeviceHarness["update"]>): string {
  switch (u.phase) {
    case "waiting":
      return t("agentv.phase.waiting");
    case "updating":
      return updatingWords(u, u.to ?? "") ?? t("agentv.phase.updating", u.to ?? ""); // D362
    case "checking":
      return t("agentv.phase.checking", u.to ?? "");
    case "done":
      return t("agentv.phase.done", u.to ?? u.from);
    case "failed":
      return u.rolledBack ? t("agentv.phase.rolledback", u.from) : t("agentv.phase.failed");
  }
  return "";
}

function CoinDetail({ dv, h }: { dv: DeviceView; h: DeviceHarness }) {
  const name = harnessName(h.harness);
  // D363: being put there, or there and not signed in: its row, with 登录 and the sign-in in place.
  // D416: its own sign-out running (or refused) shows in its row too.
  // D549: it won't run as root there: its row says so and why, never 用它做事 or 登录.
  const root = h.installed && h.trouble?.kind === "root";
  if (root || !h.installed || !h.loggedIn || h.login?.state === "signing_out" || h.login?.reason === "signout_failed")
    return (
      <>
        <AgentRow dv={dv} h={h} />
        <SetupAnswer dv={dv} />
        {h.installed && !h.login && !root && h.trouble?.kind !== "node_old" && <div class="ln">{t("coin.signin.why", dv.name)}</div>}
      </>
    );
  const others = (A.devices ?? []).filter((o) => o.id !== dv.id && o.harnesses.some((x) => x.harness === h.harness && x.installed && x.loggedIn)).map((o) => o.name);
  const shared = !!h.allowance && (h.allowance.sharedBy ?? 0) > 1 && others.length > 0;
  const u = h.update;
  const behindNow = agentBehind(h);
  const retry = u?.phase === "failed" && !!h.available;
  const answer = A.agentAnswer?.device === dv.id && A.agentAnswer.harness === h.harness ? A.agentAnswer.reason : undefined;
  // D1218 (#972): this agent on this computer; with one computer, the whole switch as before.
  const accounts = A.settings?.taskAccounts as TaskAccounts | undefined;
  const at = tasksDevice(dv);
  const on = tasksOn(accounts, h.harness, undefined, at);
  const many = (A.devices ?? []).filter((d) => d.kind !== "phone").length > 1;
  const left = dv.harnesses.some((x) => x.harness !== h.harness && x.installed && x.loggedIn && tasksOn(accounts, x.harness, undefined, at));
  return (
    <>
      <div class="dh">
        <b>{name}</b>
      </div>
      {/* D518: the moment its own check said signed in, said once where the person is looking. */}
      {h.login?.state === "done" && <div class="ln ok" role="status">{t("ag.login.done")}</div>}
      {h.version && (
        <div class="ln soft">
          <Facts items={versionFacts(A.L, h)} />
        </div>
      )}
      {h.how === "unknown" && <div class="ln">{t("agentv.how.unknown")}</div>}
      {(h.standing === "newer" || h.standing === "older") && <div class="ln">{t("agentv.unverified")}</div>}
      {shared && <div class="ln">{t("coin.shared", others.join(t("card.via.and")))}</div>}
      {coinLines.map((f) => f(dv, h)).filter(Boolean).map((line) => (
        <div class="ln">{line}</div>
      ))}
      {coinActions.map((f, i) => (
        <Fragment key={i}>{f(dv, h)}</Fragment>
      ))}
      {(behindNow || retry || (u && agentPhase(u)) || answer) && (
        <div class="dc-upd">
          <div class="tx">
            {u && agentPhase(u) ? <b class={u.phase}>{agentPhase(u)}</b> : behindNow ? <b>{t("agentv.available", h.latest)}</b> : null}
            {u?.phase === "failed" && u.reason && <small>{t(`agentv.why.${u.reason}`)}</small>}
            {(behindNow || retry) && h.latestVerified === false && <small>{t("agentv.latest.unverified", h.latest)}</small>}
            {(behindNow || retry) && dv.state !== "awake" && <small>{t("agentv.away", dv.name)}</small>}
            {answer && <small class="warn">{t(`agentv.why.${answer}`)}</small>}
          </div>
          {(behindNow || retry) && dv.state === "awake" && <Btn kind="primary" size="sm" label={t(retry ? "agentv.retry" : "agentv.button")} about={name} onClick={() => A.updateAgent(dv.id, h.harness)} />}
        </div>
      )}
      {A.settings && (
        <Toggle
          label={many ? t("loadout.acct.tasks.here", dv.name) : t("loadout.acct.tasks")}
          help={many && !on ? t(left ? "loadout.acct.tasks.here.off" : "loadout.acct.tasks.here.none") : undefined}
          checked={on}
          onChange={(v) => A.setSettings({ taskAccounts: { [h.harness]: { on: { [at]: v } } } })}
        />
      )}
      {/* D868 (#469): an agent that can't keep the person's setup out of web pages takes
          them only after its own switch, with what that lets it see said under it (D777's line moves here). */}
      {A.settings && h.noWebTasks && <Toggle label={t("loadout.acct.web")} help={t("loadout.acct.web.help")} checked={webOptIn(h.harness)} onChange={(v) => A.setSettings({ taskAccounts: { [h.harness]: { web: v } } })} />}
      {/* D820 (where.md §21): its other accounts here, each a row of its own, and one more. */}
      {dv.home && <OtherAccounts dv={dv} h={h} />}
      {/* D416: an agent Ducter can sign out with its own sign-out (Antigravity). */}
      {canSignOut(h.harness) ? (
        dv.state === "awake" && <Btn kind="text" size="sm" label={t("ag.signout")} about={name} onClick={() => A.agentSetup(dv.id, "logout", { harness: h.harness })} />
      ) : (
        <div class="ln small">{t("coin.there", dv.name)}</div>
      )}
    </>
  );
}

// ---------- what it can do ----------

/** The reasons whose detail is the one line to run. */
const LINE_WHY: ReadonlySet<string> = new Set(["browser_deps", "browser_sandbox", "browser_image"]);

function Chips({ dv, go }: { dv: DeviceView; go: (id: string) => void }) {
  const [info, setInfo] = useState("");
  const chips = chipsFor(dv, A.devices ?? []);
  if (!chips.length) return null;
  const web = dv.abilities.find((a) => a.id === "web");
  // D1230: Ducter's own browser can't start: on its own chip, or beside a 上网 that is on (the person's Chrome, or only a task's browser).
  const stuck = web?.own ?? (web?.where === "ducter" && web.state === "unavailable" && web.reason !== "env_off" ? web : undefined);
  const about = (id: string) => (id === "web" && web?.where === "chrome" ? "ability.web.about.chrome" : id === "web" && web?.where === "ducter" ? (web.experimental ? "ability.web.about.container" : "ability.web.about.ducter") : id === "phone" && chips.find((c) => c.id === id)?.look === "later" ? "ability.phone.later" : id === "computer" && chips.find((c) => c.id === id)?.look === "later" ? "ability.computer.later" : `ability.${id}.about`);
  const set = (id: string, on: boolean) => A.send({ t: "ability", device: dv.id, ability: id as "web", on });
  // D228: From outside on the home: failed shows as failed; being set up or kept off is no "+".
  const any = dv.home ? A.reach?.anywhere : undefined;
  const lookOf = (c: { id: string; look: ChipLook }): ChipLook => {
    if (c.id !== "remote" || !any) return c.look;
    if (any.state === "failed" || any.setup?.steps.some((x) => x.state === "failed")) return "fail";
    return any.state === "setup" || any.state === "off" ? "off" : c.look;
  };
  const look = (id: string) => {
    const c = chips.find((x) => x.id === id);
    return c && lookOf(c);
  };
  const elsewhere = (id: string) => chips.find((x) => x.id === id)?.at;
  return (
    <>
      <div class="dc-chips">
        {chips.map((c) => (
          <Chip
            key={c.id}
            label={t(c.id === "web" && web?.experimental ? "chip.web.experimental" : `chip.${c.id}`)}
            art={art(c.look === "later" ? `ab_${c.id}_later` : `ab_${c.id}`)}
            look={lookOf(c)}
            {...(c.at ? { where: c.at.more ? t("chip.elsewhere.more", c.at.name, c.at.more) : t("chip.elsewhere", c.at.name) } : {})}
            {...(c.id === "call" && c.look === "fail" ? { state: t("chip.call.signed_out") } : {})}
            {...(c.id === "remote" && (any?.state === "starting" || any?.state === "setup") ? { state: t(any.state === "setup" ? "chip.remote.setup" : "chip.remote.starting") } : {})}
            infoOpen={info === c.id}
            onInfo={() => setInfo(info === c.id ? "" : c.id)}
            onClick={() => {
              // D237: the home has it through another computer: open that one's card.
              if (c.at) return go(c.at.id);
              // D199: 打电话 lives in Accounts (the phone card); + starts the same Tuwa sign-in as its offer.
              if (c.id === "call") return A.openCalls(c.look === "add");
              // D217: + 用手机 opens what it downloads and Google's licenses; on, the ⓘ says where it lives.
              if (c.id === "phone") return c.look === "add" || c.look === "fail" ? startInstall(dv.id) : setInfo(info === c.id ? "" : c.id);
              if (c.look === "later" || c.id === "remote" || c.look === "off" || c.look === "fail") return setInfo(info === c.id ? "" : c.id);
              if (dv.state === "awake") set(c.id, c.look !== "on");
            }}
          />
        ))}
      </div>
      {web?.where === "ducter" && web.state === "on" && <Browsing dv={dv} />}
      <PhoneBlock dv={dv} />
      <ComputerBlock dv={dv} />
      {web?.where === "ducter" && web.setup === "installing" && <div class="dc-note">{t("web.installing")}</div>}
      {stuck && web && (
        <div class="dc-note mend">
          {LINE_WHY.has(stuck.reason ?? "") ? t(`web.${stuck.reason!.slice("browser_".length)}${web.tap ? ".tap" : ""}`) : web.reason === "browser_unfenced" ? t("web.unfenced") : web.reason === "browser_experiment" ? t("web.experiment") : stuck.reason === "browser_disk" ? t("web.disk") : stuck.reason === "browser_memory" ? t("web.memory") : t(stuck.reason === "browser_start" ? "web.start" : "web.failed", stuck.detail ?? "")}
          {web.own?.line && <div class="small">{t("web.start.line")}</div>}
          {(LINE_WHY.has(stuck.reason ?? "") || web.own?.line) && <CopyLine text={web.own?.line ?? stuck.detail ?? ""} kind="line" />}
          <div class="acts">
            {web.reason === "browser_unfenced" || web.reason === "browser_experiment" ? (
              <>
                <Btn kind="secondary" size="sm" label={t(web.reason === "browser_unfenced" ? "web.anyway" : "web.turnOn")} onClick={() => A.send({ t: "ability", device: dv.id, ability: "web", on: true, anyway: true })} />
                <Btn kind="text" size="sm" label={t("web.leaveOff")} onClick={() => set("web", false)} />
              </>
            ) : (
              <Btn kind="secondary" size="sm" label={t("web.retry")} onClick={() => set("web", true)} />
            )}
          </div>
        </div>
      )}
      {info && (
        <div class="dc-note">
          {elsewhere(info) ? t(`ability.${info}.elsewhere`, elsewhere(info)!.name) : t(about(info))}
          {info === "call" && <div class="small sub">{t(look("call") === "fail" ? "ability.call.signed_out" : "ability.call.where")}</div>}
          {info === "web" && web?.where === "ducter" && web.state === "on" && !web.setup && <Sites dv={dv} />}
          {info === "web" && <ExitBlock dv={dv} />}
          {info === "phone" && !elsewhere(info) && look(info) !== "later" && <PhoneInfo dv={dv} />}
          {info === "computer" && !elsewhere(info) && <ComputerInfo dv={dv} />}
          {info === "remote" && dv.home && <AnywhereInfo dv={dv} />}
          {info !== "remote" && look(info) === "off" && dv.state !== "awake" && <div class="small sub">{t("ability.reason.asleep")}</div>}
        </div>
      )}
    </>
  );
}

/** D190: the tasks using Ducter's browser on this computer now, each with 看看 / Watch. */
function Browsing({ dv }: { dv: DeviceView }) {
  const busy = (A.S.onHand?.tasks ?? []).filter((c) => c.browsing?.device === dv.id && ["working", "queued", "needs_you", "blocked"].includes(c.attention));
  if (!busy.length) return null;
  return (
    <div class="dev-browsing">
      {busy.map((c) => (
        <div class="dev-site" key={c.taskId}>
          <div class="dev-site-what">
            <div class="small">{t("live.using", c.title)}</div>
          </div>
          <Btn kind="secondary" size="sm" label={t("live.watch")} about={c.title} onClick={() => A.watchLive(c.taskId, liveSize())} />
        </div>
      ))}
    </div>
  );
}

/** A site's button: Sign out only where there is a sign-in to end; one the site ended itself, or that refused this browser, is only removed. */
export const siteAct = (s: { state?: string; cookies: number }) => (s.state === "refused" || !s.cookies ? "sites.chrome.remove" : "sites.signout");

/** D151/D154: Ducter's own browser: Try it, then the sites signed in to (in 上网's ⓘ). */
function Sites({ dv }: { dv: DeviceView }) {
  const [clearing, setClearing] = useState(false);
  useEffect(() => A.send({ t: "browser_sites" }), []);
  const sites = A.sites?.sites ?? [];
  return (
    <div class="dev-web">
      {dv.state === "awake" && (
        <div class="dev-try">
          <div class="small">{t("web.try.about")}</div>
          <Btn kind="secondary" size="sm" label={t("web.try")} about={t("web.title")} onClick={() => A.openLive(TRY_LIVE, "example.com", liveSize(), true, dv.id)} />
        </div>
      )}
      <div class="dev-sub">{t("sites.title")}</div>
      {!sites.length && <div class="small">{chromeMac(dv) ? t("sites.none.mac", chromeMac(dv)) : t("sites.none")}</div>}
      {sites.map((s) => (
        <div class="dev-site" key={s.site}>
          <div class="dev-site-what">
            <div class="dev-site-name">{s.site}</div>
            <div class="small">{s.state === "refused" ? t("sites.refused") : !s.cookies ? t("sites.gone") : t(s.state === "seen" ? "sites.when" : "sites.unsure", ago(A.L, s.signedInAt))}</div>
          </div>
          <Btn kind="text" size="sm" label={t(siteAct(s))} about={s.site} onClick={() => A.send({ t: "browser_site_signout", site: s.site })} />
        </div>
      ))}
      {!!sites.length &&
        (clearing ? (
          <>
            <div class="small">{t("sites.clear.ask")}</div>
            <div class="btns">
              <Btn kind="primary" size="sm" label={t("sites.clear.go")} onClick={() => (setClearing(false), A.send({ t: "browser_sites_clear" }))} />
              <Btn kind="secondary" size="sm" label={t("sites.keep")} onClick={() => setClearing(false)} />
            </div>
          </>
        ) : (
          <Btn kind="text" size="sm" label={t("sites.clear")} onClick={() => setClearing(true)} />
        ))}
      <ChromeSites />
    </div>
  );
}

/**
 * D840 (issue #433): 出口 / Exit, under 上网 / Browse's ⓘ. Direct (the default) or through a
 * proxy, for every site or only the listed ones. The setting is this computer's own (its
 * browser-exit.json), read at each start of its Chrome; a change says 下次打开时生效 while it is
 * running. A proxy's password is never here: it lives in 密码和银行卡 / Passwords & cards.
 */
function ExitBlock({ dv }: { dv: DeviceView }) {
  const web = dv.abilities.find((a) => a.id === "web");
  const mine = A.exit && (A.exit.device ?? "local") === dv.id ? A.exit : undefined;
  const view: ExitView | undefined = mine?.exit ?? dv.exit;
  const [mode, setMode] = useState<"direct" | "proxy">(view?.mode === "proxy" ? "proxy" : "direct");
  const [address, setAddress] = useState(view?.proxy?.address ?? "");
  const [scope, setScope] = useState<"listed" | "all">(view?.proxy?.scope === "all" ? "all" : "listed");
  const [sites, setSites] = useState((view?.proxy?.sites ?? []).join("\n"));
  // Ask each time this card opens: the answer also says whether its browser is running now.
  useEffect(() => {
    A.send({ t: "browser_exit", device: dv.id });
  }, [dv.id]);
  // The computer's own setting as it stands: a save's answer (or someone else's change) reseeds the form.
  const seed = view ? `${view.mode}\u0000${view.proxy?.address ?? ""}\u0000${view.proxy?.scope ?? ""}\u0000${(view.proxy?.sites ?? []).join(",")}` : "";
  useEffect(() => {
    if (!view) return;
    setMode(view.mode === "proxy" ? "proxy" : "direct");
    setAddress(view.proxy?.address ?? "");
    setScope(view.proxy?.scope === "all" ? "all" : "listed");
    setSites((view.proxy?.sites ?? []).join("\n"));
  }, [seed]);
  if (web?.where !== "ducter" || web.state !== "on" || web.setup) return null;
  // The Mac's browser is started by cua-driver, which takes no flags: said plainly, never a dead end.
  if ((dv.platform ?? "").startsWith("darwin")) return <div class="small sub exit-block">{t("exit.later")}</div>;
  const answer = mine && typeof mine.ok === "boolean" ? mine : undefined;
  const shown = view?.proxy;
  const same = mode === (view?.mode ?? "direct") && (mode === "direct" || (address === (shown?.address ?? "") && scope === (shown?.scope ?? "listed") && sites === (shown?.sites ?? []).join("\n")));
  const canSave = mode === "proxy" ? !!address.trim() && !same : view?.mode === "proxy";
  const hasUser = address.includes("@");
  const kept = hasUser && !!shown?.passwordKept && shown.address === address.trim();
  const running = view?.running;
  return (
    <div class="dev-web exit-block">
      <div class="dev-sub">{t("exit.title")}</div>
      <div class="small">{t("exit.about")}</div>
      <Seg
        label={t("exit.title")}
        value={mode}
        options={[
          { v: "direct", label: t("exit.direct") },
          { v: "proxy", label: t("exit.proxy") },
        ]}
        onPick={(v) => setMode(v)}
      />
      {mode === "proxy" && (
        <>
          <div class="small">{t("exit.address")}</div>
          <Field value={address} label={t("exit.address")} placeholder={t("exit.address.ph")} onInput={setAddress} />
          <Seg
            label={t("exit.scope")}
            value={scope}
            options={[
              { v: "listed", label: t("exit.scope.listed") },
              { v: "all", label: t("exit.scope.all") },
            ]}
            onPick={(v) => setScope(v)}
          />
          {scope === "listed" ? (
            <>
              <div class="small">{t("exit.sites")}</div>
              <TextBox value={sites} label={t("exit.sites")} class="exit-sites" onInput={setSites} />
              <div class="small sub">{t("exit.sites.note")}</div>
            </>
          ) : (
            <div class="small sub">{t("exit.scope.all.note")}</div>
          )}
          {hasUser && (
            <div class="small sub">
              {kept ? t("exit.password.kept") : t("exit.password.need")}{" "}
              <TextLink label={t("exit.password.open")} onClick={() => A.openSettings("autofill")} />
            </div>
          )}
        </>
      )}
      <div class="acts">
        <Btn kind="primary" size="sm" label={t("exit.save")} disabled={!canSave} onClick={() => A.send({ t: "browser_exit", device: dv.id, exit: { mode, ...(mode === "proxy" ? { address: address.trim(), scope, sites: sites.split(/\s+/).filter(Boolean) } : {}) } })} />
      </div>
      {running && <div class="small sub">{t("exit.next")}</div>}
      {answer?.ok === true && <div class="small ok" role="status">{t("exit.saved")}</div>}
      {answer?.ok === false && <div class="small warn" role="alert">{t(`exit.why.${answer.problem ?? "failed"}`)}</div>}
      <div class="small sub">{t("exit.stays")}</div>
    </div>
  );
}

/** D505 (rev.): another computer, a Mac whose 上网 is the person's own Chrome, that a sign-in here can go to (its name), or "". */
function chromeMac(dv: DeviceView): string {
  const mac = A.devices?.find((d) => d.id !== dv.id && (d.platform ?? "").startsWith("darwin") && d.abilities.some((a) => a.id === "web" && a.state === "on" && a.where === "chrome"));
  return mac?.name ?? "";
}

/** D505 (rev.): the sites whose sign-ins go straight to the person's own Chrome (换过去 on a site's first card), each with 移除 / Remove. */
function ChromeSites() {
  const list = A.settings?.chromeSites ?? [];
  if (!list.length) return null;
  return (
    <>
      <div class="dev-sub">{t("sites.chrome.title")}</div>
      <div class="small">{t("sites.chrome.about")}</div>
      <div class="chrome-sites">
        {list.map((site) => (
          <div class="chrome-site" key={site}>
            <span class="dev-site-name">{site}</span>
            <DangerButton quiet label={t("sites.chrome.remove")} about={site} onClick={() => A.setSettings({ chromeSites: list.filter((x) => x !== site) })} />
          </div>
        ))}
      </div>
    </>
  );
}

// ---------- Nowledge Mem in this agent (D169) ----------

// D169, D466: the action under the line (install, update, keep one, sort out) lives in mem-plugin.tsx,
// shared with Settings › 记忆's rows.
coinLines.push((_dv, h) => (h.mem && h.installed ? memWords(A.L, h.mem, harnessName(h.harness)).line : ""));
coinActions.push((dv, h) => <MemAction dv={dv} h={h} />);

// ---------- how it's connected ----------

/** The confirm in place: what disconnecting means, 断开 or 算了. */
function Confirm({ id, also = [], name, means, onDone }: { id: string; also?: string[]; name: string; means: string; onDone: () => void }) {
  return (
    <div class="dev-cut">
      <div class="dev-cut-q">{t("device.disconnect.ask", name)}</div>
      <div class="small sub">{t(means)}</div>
      <div class="btns">
        <Btn kind="secondary" size="sm" label={t("device.disconnect.ok")} about={name} onClick={() => ([...also, id].forEach((x) => A.disconnectDevice(x)), onDone())} />
        <Btn kind="text" size="sm" label={t("device.disconnect.cancel")} onClick={onDone} />
      </div>
    </div>
  );
}

/** D398: only, a phone that is just itself: nothing to manage, its one 断开 is the card's own, right under. */
function Via({ card, list, computer, only }: { card: string; list: Client[]; computer: string; only?: boolean }) {
  const [open, setOpen] = useState(false);
  const [cutting, setCutting] = useState("");
  if (!list.length) return null;
  return (
    <>
      <div class="dc-via">
        {viaText(A.L, list)}
        {!only && <MoreButton label={t("card.via.more")} open={open} onClick={() => setOpen(!open)} />}
      </div>
      {open && (
        <div class="dc-conns" id={`conns-${card}`}>
          {list.map((cl) => {
            const cli = isCli(cl);
            const way = cli ? "cli" : /ios|iphone/i.test(cl.platform) && !/app/i.test(cl.platform) ? "safari" : /^(darwin|ios)/i.test(cl.platform) ? "app" : "browser";
            const name = computer ? t(cli ? "device.cli.name" : "device.app.name", computer) : clientName(cl);
            if (cutting === cl.id) return <Confirm key={cl.id} id={cl.id} name={name} means={cli ? "device.disconnect.means.cli" : "device.disconnect.means.client"} onDone={() => setCutting("")} />;
            return (
              <div class="dc-conn" key={cl.id}>
                <b>{t(`card.conn.${way}`)}</b>
                <small>{cl.connected ? t("device.client.now") : cl.lastSeen ? ago(A.L, cl.lastSeen) : t("device.client.never")}</small>
                <DangerButton label={t("device.disconnect")} about={name} onClick={() => setCutting(cl.id)} />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

// ---------- the foot ----------

/** D1232: a Ducter in a container that updates itself at night: when it last looked, and the line to
 *  run by hand behind a tap; open, with why, once some nights went by without. */
function NightLine({ dv }: { dv: DeviceView }) {
  const n = dv.update!.nightly!;
  if (n.missed)
    return (
      <>
        <div class="small sub">{t(`devup.night.${n.missed.why}`, n.missed.nights)}</div>
        <CopyLine text={updateLine(dv)} kind="line" />
      </>
    );
  return (
    <>
      <div class="small sub">{t("devup.night", ago(A.L, n.lookedAt).replace(/(\d) /, "$1\u00a0"))}</div>
      <How label={t("devup.night.now")} about={dv.name} detail={t("devup.night.line")}>
        <CopyLine text={updateLine(dv)} kind="line" />
      </How>
    </>
  );
}

/** Ducter's own version, only when it says something: an update, its steps, how it ended. */
function DucterLine({ dv }: { dv: DeviceView }) {
  const [why, setWhy] = useState(false);
  const u = dv.update;
  const answer = A.deviceAnswer?.device === dv.id ? A.deviceAnswer.reason : undefined;
  if (u?.nightly && !behind(u) && !u.phase && !answer) return <div class="dc-status dc-tidied">{t("devup.night", ago(A.L, u.nightly.lookedAt).replace(/(\d) /, "$1\u00a0"))}</div>;
  if (!u || (!behind(u) && !u.phase && !answer)) return null;
  const line = phaseWords(A.L, u as DeviceUpdate);
  const offer = behind(u) || (u.phase === "failed" && u.available);
  const failed = u.phase === "failed";
  // D187: a Mac that updates with its app updates from here too, when its Ducter can ask the app.
  const here = u.how === "self" || (u.how === "app" && Boolean(u.fromHere));
  return (
    <div class="dc-ver">
      <div class="row1">
        {!line && behind(u) && <i class="vd" aria-hidden="true" />}
        {failed ? (
          // D167: 没更新成 opens its why (and what was seen) on a tap.
          <Btn kind="text" size="sm" two class="tx failed" label={line} about={dv.name} expanded={why} onClick={() => setWhy(!why)} />
        ) : (
          <span class={`tx ${u.phase ?? ""}`}>{line || t("card.ducter.update", u.latest)}</span>
        )}
        {offer && here && dv.state === "awake" && <Btn kind="secondary" size="sm" label={t(u.phase === "failed" ? "devup.retry" : "devup.button")} about={dv.name} onClick={() => A.updateDevice(dv.id)} />}
      </div>
      {failed && why && <div class="small sub">{t(`devup.why.${u.reason ?? "failed"}`)}</div>}
      {failed && why && u.detail && <div class="small sub">{u.detail}</div>}
      {u.phase === "downloading" && !!u.progress && (
        <div class="dev-bar">
          <i style={{ width: `${Math.round(u.progress * 100)}%` }} />
        </div>
      )}
      {behind(u) && (u.how === "self" || u.how === "image") && u.notesBy?.[A.L.lang]?.map((n) => <div class="small sub">{n}</div>)}
      {behind(u) && u.latest && <NotesLink version={u.latest} />}
      {offer && !failed && here && u.how === "app" && dv.state === "awake" && <div class="small sub">{t("devup.how.app.here", dv.name)}</div>}
      {offer && !here && u.nightly && <NightLine dv={dv} />}
      {offer && !here && !u.nightly && (
        <>
          <div class="small sub">{u.how === "app" ? t("devup.how.app", dv.name) : u.how === "image" ? t(u.newImage ? "devup.how.newimage" : "devup.how.image", dv.name) : u.how === "manual" || (u.how === "source" && isWin(dv)) ? t("devup.how.manual", dv.name) : t("devup.how.source")}</div>
          {/* D690 (#280): never a dead end: the one line to run on that computer, with Copy. */}
          {updateLine(dv) && <CopyLine text={updateLine(dv)} kind="line" />}
        </>
      )}
      {/* D1300: it didn't run in that container: never only Try again. */}
      {offer && here && u.tried && (
        <>
          <div class="small sub">{t("devup.tried")}</div>
          <CopyLine text={UPDATE_LINE_IMAGE} kind="line" />
        </>
      )}
      {offer && here && dv.state !== "awake" && <div class="small sub">{t("devup.how.away", dv.name)}</div>}
      {answer && <div class="small warn">{t(answer === "name_taken" ? "device.rename.name_taken" : `devup.why.${answer}`)}</div>}
    </div>
  );
}

/**
 * D344: 看看都改了什么 / See what changed: the whole of that version's notes on the website (one
 * anchor per release); opening them counts as read, so the partner doesn't say them again today.
 */
export function NotesLink({ version }: { version: string }) {
  return <LinkBtn kind="text" size="sm" class="dc-notes" href={changelogUrl(version)} label={t("devup.notes")} onOpen={() => A.notesSeen(version)} />;
}

/** A hairline, then one 移除 {device}, confirmed in place. D1139: its app window and command line go
 *  with it, so it doesn't come back as a card of what is left; the window in use stays. */
function Foot({ id, folded = [], name, confirm, means }: { id: string; folded?: Client[]; name: string; confirm?: string; means: string }) {
  const [asking, setAsking] = useState(false);
  const also = folded.filter((cl) => cl.id !== A.me?.deviceId).map((cl) => cl.id);
  return (
    <div class="dc-foot">
      {asking ? <Confirm id={id} also={also} name={confirm ?? name} means={also.length < folded.length ? "device.disconnect.means.here" : means} onDone={() => setAsking(false)} /> : <DangerButton label={t("card.disconnect.device", name)} onClick={() => setAsking(true)} />}
    </div>
  );
}
