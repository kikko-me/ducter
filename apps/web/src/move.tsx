// D1211 (design/box.md "Arriving, and leaving"): the page a new Ducter opens on, and the page while one is
// moving to another computer. One frame for every state: the figure, the title and what is under them keep
// their place, and only what changed comes in. The states are the door's (move-client.ts); move-screen.ts
// names the screen; nothing is decided here.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { BackupDay, FoundBackups, MoveBroke, MoveVerb, MoveView } from "@ducter/protocol/src/arrive.ts";
import type { BackupPlace, Left, Missing, Some } from "@ducter/protocol/src/backup.ts";
import { tidySize } from "@ducter/protocol/src/tidy.ts";
import { AgentRow } from "./agent-setup.tsx";
import { agentRowLook } from "./agent-setup-view.ts";
import { A, morph } from "./app.ts";
import { BucketHelp, homeFacts, PlaceFields, Places, PlaceTile, useHome, WhichOnes } from "./backup-places.tsx";
import { asideSaid, count as few, emptyForm, fieldOf, flawsSaid, formPick, joined, lacksSaid, lostSaid, namesSaid, olderSaid, wholeInstead, sent, whySaid, type PlaceForm } from "./backup-words.ts";
import { BrandTile } from "./brand.tsx";
import { BackRow, Btn, ClockMark, CodeToCopy, LinkBtn, Notice, SelectRow, SetupStep } from "./controls.tsx";
import { Coin } from "./coin.tsx";
import { GhSignIn } from "./gh-signin.tsx";
import { ClayCard, CopyLine } from "./lend.tsx";
import { memSetupNow } from "./mem-setup.tsx";
import { MoveClient, movePage, stageOf } from "./move-client.ts";
import { addressTyped, bodyOf, codeTyped, foundIn, HAND_MS, loopback, phoneAddress, screenOf, type GoingStep, type MoveAsk, type MoveScreen, type Picked } from "./move-screen.ts";
import { GField, GoRow, GRow, Group, Kept, Tile } from "./set-grid.tsx";
import { keepClauses, shownDeviceName, spoken } from "./format.ts";
import { Avatar, type Face } from "./views.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

// ---------- the one client, and what this device remembers of a move ----------

const KEEP = "ducter.move.v1";
const CAME = "ducter.move.came";
const TO = "ducter.move.to";
const local = (k: string, v?: string | null): string | null => {
  try {
    if (v === null) localStorage.removeItem(k);
    else if (v !== undefined) localStorage.setItem(k, v);
    else return localStorage.getItem(k);
  } catch {}
  return null;
};
type Remembered = { view: MoveView; opening?: boolean };
const kept = (): Remembered | undefined => {
  try {
    const k = JSON.parse(local(KEEP) ?? "null") as Remembered | null;
    return k?.view ? k : undefined;
  } catch {
    return undefined;
  }
};

/** Beside the door's own view: what the person opened, and when this stage was first seen. */
export const MV = {
  ask: {} as MoveAsk,
  seenAt: 0,
  /** What is being checked is a backup file (its verb went from this device). */
  opening: !!kept()?.opening,
  /** Settings' two steps: the letter, then where the new computer is. */
  step: "letter" as "letter" | "where",
  address: local(TO) ?? "",
  code: "",
  /** From a backup (D1212): the place chosen, what is typed for it, and the backup tried last. In this page's memory only. */
  picked: undefined as Picked | undefined,
  form: emptyForm(),
  /** The passphrase as it was typed: it stays through a try, so one that was refused can be put right. Gone once it opened something, or with the place. */
  pass: "",
  tried: "",
  /** The backups this page tried and found damaged; gone when another place is looked in. */
  damaged: new Set<string>(),
};

export function makeMove(base: () => URL, token: () => string | undefined): MoveClient {
  return new MoveClient({
    async ask(verb, signal) {
      const tok = token();
      const r = await fetch(new URL("move", base()), {
        method: verb ? "POST" : "GET",
        cache: "no-store",
        signal,
        headers: { ...(tok ? { authorization: `Bearer ${tok}` } : {}), ...(verb ? { "content-type": "application/json" } : {}) },
        ...(verb ? { body: JSON.stringify(verb) } : {}),
      });
      return { status: r.status, data: await r.json().catch(() => undefined) };
    },
    now: () => Date.now(),
    after: (ms, f) => {
      const h = setTimeout(f, ms);
      return () => clearTimeout(h);
    },
    hidden: () => typeof document === "object" && document.visibilityState === "hidden",
    keep: {
      get: () => kept()?.view,
      set: (view) => local(KEEP, view ? JSON.stringify({ view, ...(MV.opening ? { opening: true } : {}) } satisfies Remembered) : null),
    },
  });
}

let client: MoveClient | undefined;
/** The page's door, once main.tsx has said where home is. */
export const theMove = () => client;

/** The address the moved Ducter came by, once: what was held of the new one before it goes (boot and live). */
export function cameHere(v: MoveView | undefined): boolean {
  if (v?.arriving?.at !== "arrived") return false;
  const id = `${v.arriving.from}|${v.arriving.entries}`;
  if (local(CAME) === id) return false;
  local(CAME, id);
  return true;
}

/** Starts the client; `onArrived` is the moment the moved Ducter answers here for the first time. */
export function startMove(c: MoveClient, onArrived: () => void) {
  if (client === c) return;
  client = c;
  MV.seenAt = Date.now();
  let hand: ReturnType<typeof setTimeout> | undefined;
  // A hand-over that takes long shows the way by hand, with no answer to wake the page.
  const handOver = () => {
    clearTimeout(hand);
    const s = stageOf(c.view);
    if (s === "new:received" || s === "old:gone") hand = setTimeout(() => A.changed(), HAND_MS + 50);
  };
  handOver();
  if (cameHere(c.view)) onArrived();
  c.on((prev) => {
    const v = c.view;
    if (stageOf(prev) !== stageOf(v)) {
      MV.seenAt = Date.now();
      MV.ask = {};
      handOver();
      if (v?.arriving?.at !== "checking") MV.opening = false;
      if (cameHere(v)) onArrived();
      // It let go of trying, here in Settings: the reason is where the address was typed.
      if (v?.leaving?.at === "idle" && v.broke) toWhere();
    }
    // A sheet of the app it covers doesn't stand over it.
    if (movePage(v) === "arrive" && movePage(prev) !== "arrive") A.sheet = null;
    // The whole page comes or goes: one soft cross-fade, never a cut.
    if (movePage(prev) !== movePage(v)) morph(() => A.changed());
    else A.changed();
  });
  const back = () => c.wake();
  document.addEventListener("visibilitychange", back);
  addEventListener("online", back);
  addEventListener("pageshow", back);
  addEventListener("ducterresume", back);
  // Under the page nothing is drawn, so no shortcut of the app may act on it unseen.
  addEventListener("keydown", (e) => void (movePage(c.view) && !(A.sheet && moveSheets()) && e.key !== "Tab" && e.stopImmediatePropagation()), true);
}

function toWhere() {
  MV.step = "where";
  MV.code = "";
  A.sheet = { kind: "settings", page: "devices" };
}

/** Says a verb; what comes of it is the next view. */
export const say = (v: MoveVerb) => void client?.do(v);
const ask = (a: MoveAsk) => ((MV.ask = a), A.changed());
/** The address this page was opened by: the one the old computer types. */
const here = () => (A.base ?? new URL(".", location.href)).href.replace(/\/$/, "");
const bring = () => say({ do: "wait", address: here() });

/** The computer being left, by its name. */
export const oldName = () => {
  const n = A.devices?.find((d) => d.home)?.name || A.homeName || A.linkMemo.get().home;
  return n ? shownDeviceName(n) : t("mv.this");
};

/** The moment something was made, as a person says it. */
export function whenSaid(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(+d) ? "" : new Intl.DateTimeFormat(A.L.style.intl, { month: A.L.style.spaced ? "short" : "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}
/** Its time of day, set as whenSaid sets it. */
const clockSaid = (iso: string) => (whenSaid(iso) ? new Intl.DateTimeFormat(A.L.style.intl, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)) : "");
const count = (n: number) => new Intl.NumberFormat(A.L.style.intl).format(n);

// ---------- the frame ----------

let titled: string | undefined;
/** What had the focus went with its screen: the new one is read from its title. The first one shown leaves it be. */
function useTitle(body: string) {
  const h1 = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const was = titled;
    titled = body;
    if (was === undefined || was === body) return;
    if (!document.activeElement || document.activeElement === document.body) h1.current?.focus({ preventScroll: true });
    h1.current?.closest(".mv")?.scrollTo({ top: 0 });
  }, [body]);
  return h1;
}

/** The figure, the title, and what is under it, each in its place in every state. */
function Frame(p: { face: Face; title: string; body: string; busy?: boolean; back?: () => void; children: ComponentChildren }) {
  const h1 = useTitle(p.body);
  return (
    <main class="mv" aria-busy={p.busy}>
      {p.back && (
        <div class="mv-back">
          <BackRow label={t("arr.again")} onClick={p.back} />
        </div>
      )}
      <div class="mv-col">
        <div class="mv-face">
          <Avatar size={112} state={p.face} />
        </div>
        <h1 ref={h1} tabIndex={-1} key={p.title} class="mv-title" aria-live="polite">
          {p.title}
        </h1>
        <div class="mv-body" key={p.body}>
          {p.children}
        </div>
        <Heard />
      </div>
    </main>
  );
}

const Lead = (p: { children: ComponentChildren }) => <p class="mv-lead">{p.children}</p>;
const K = (p: { s: string }) => <Kept s={p.s} />;
const Small = (p: { s: string }) => (
  <p class="mv-small">
    <K s={p.s} />
  </p>
);
const Acts = (p: { children: ComponentChildren }) => <div class="mv-acts">{p.children}</div>;

/** Nobody answers, or a press didn't land: one line under everything, never in place of it. */
function Heard() {
  const c = client;
  const words = !c ? "" : c.quiet ? t(stageOf(c.view) === "new:starting" ? "arr.quiet.starting" : "arr.quiet") : c.missed ? t("arr.missed") : "";
  return (
    <p class={`mv-heard${words ? " on" : ""}`} role="status">
      {words}
    </p>
  );
}

function Bar(p: { at: number; about: string }) {
  const at = Math.max(0, Math.min(1, p.at || 0));
  return (
    <div class="mv-bar" role="progressbar" aria-label={p.about} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)}>
      <i style={{ transform: `scaleX(${at})` }} />
    </div>
  );
}

const busy = (d: MoveVerb["do"]) => client?.doing === d;

// ---------- the new computer ----------

function Choose() {
  const h1 = useTitle("choose");
  return (
    <main class="mv" data-doing={client?.doing}>
      <div class="mv-col choose">
        <h1 ref={h1} tabIndex={-1} class="mv-title">{t("arr.hello")}</h1>
        <div class="mv-body">
          <Lead>{t("arr.how")}</Lead>
          <div class="lend-kinds">
            <ClayCard arts={["idle"]} title={t("arr.fresh")} sub={t("arr.fresh.sub")} onClick={() => say({ do: "fresh" })} />
            <ClayCard arts={["dev_laptop_awake"]} title={t("arr.bring")} sub={t("arr.bring.sub")} onClick={bring} />
          </div>
          {/* Always here: a fresh server has no drive to offer, and its person has a bucket or a folder. */}
          <Acts>
            <Btn kind="text" two label={t("arr.have")} onClick={() => ask({ from: true })} />
          </Acts>
        </div>
        <Heard />
      </div>
    </main>
  );
}

type Wait = Extract<MoveScreen, { id: "wait" }>;
const WAIT_WORDS: Record<Exclude<NonNullable<Wait["said"]>, "wrong">, string> = { cut: "arr.cut", damaged: "arr.damaged", space: "arr.space", older: "arr.older", network: "arr.network", failed: "arr.failed" };
const waitTitle = (s: Wait) => (s.said && s.said !== "wrong" ? t(`${WAIT_WORDS[s.said]}.title`) : t("arr.wait.title"));

function WaitBody({ s }: { s: Wait }) {
  const [line, setLine] = useState(false);
  const how =
    !s.said || s.said === "wrong" ? t("arr.wait.how")
    : s.said === "space" ? (s.need !== undefined && s.free !== undefined ? t("arr.space.how", tidySize(s.need), tidySize(s.free)) : t("arr.space.how.plain"))
    : t(`${WAIT_WORDS[s.said]}.how`);
  return (
    <>
      <Lead>
        <K s={how} />
      </Lead>
      {loopback(s.address) && <Notice tone="alert" body={t("arr.loopback")} />}
      <section class="set-card mv-carry">
        <div class="mv-field" role="group" aria-label={t("arr.address")}>
          <span class="k">{t("arr.address")}</span>
          <CopyLine kind="check" text={s.address} />
        </div>
        <div class="mv-field">
          <span class="k">{t("arr.code")}</span>
          <div class="mv-code" key={s.code} aria-live="polite">
            <CodeToCopy code={s.code} label={t("arr.code")} />
          </div>
        </div>
      </section>
      {/* Under the card, so the code that just changed stays where it was. */}
      {s.said === "wrong" && <Notice body={t("arr.wrong")} />}
      <p class="mv-line" role="status">
        <ClockMark />
        <span>
          <K s={t("arr.waiting")} />
        </span>
      </p>
      <Acts>
        <Btn kind="text" size="sm" label={t("arr.line")} expanded={line} chev onClick={() => setLine(!line)} />
        {line && (
          <div class="mv-cmd">
            <small>{t("arr.line.how")}</small>
            <CopyLine kind="line" text={`ducter move --to ${s.address} --code ${s.code}`} />
          </div>
        )}
      </Acts>
    </>
  );
}

type Going = Extract<MoveScreen, { id: "going" }>;
/** The bar stands through all of it: empty until the first byte, full once everything is here. */
const barAt = (s: Going) => (s.step === "connected" || s.step === "looking" ? 0 : s.step === "receiving" ? (s.size ? s.got! / s.size : 0) : 1);
/** So long nothing new may come before that is said: the place is off, or the network is. */
const STILL_MS = 20_000;
function GoingBody({ s }: { s: Going }) {
  const [still, setStill] = useState(false);
  useEffect(() => {
    setStill(false);
    if (s.step !== "receiving") return;
    const after = setTimeout(() => setStill(true), STILL_MS);
    return () => clearTimeout(after);
  }, [s.step, s.got]);
  const line = s.step === "receiving" ? t(still ? "arr.receiving.still" : "arr.receiving.line", tidySize(s.got ?? 0), tidySize(s.size ?? 0)) : s.step === "looking" ? t("arr.looking.line", s.place) : t(`arr.${s.step}.line`);
  const canStop = s.step === "looking" || s.step === "connected" || s.step === "receiving" || s.step === "checking" || s.step === "opening";
  return (
    <>
      <Bar at={barAt(s)} about={t("arr.progress")} />
      <p class="mv-line going" role="status">
        <span class="spin" aria-hidden="true" />
        <span>
          <K s={line} />
        </span>
      </p>
      <Small s={s.step !== "looking" ? t("arr.close") : s.asks ? t("bk.asks", homeFacts().computer) : t("arr.looking.soon")} />
      {/* Its place is kept when it can no longer be stopped, so nothing under the title moves. */}
      <Acts>
        <span class={canStop ? "" : "mv-gone"}>
          <Btn kind="text" two label={t("arr.stop")} busy={busy("choose")} disabled={!canStop} onClick={() => say({ do: "choose" })} />
        </span>
      </Acts>
    </>
  );
}
const GOING_FACE: Record<GoingStep, Face> = { looking: "working", connected: "working", receiving: "working", checking: "working", opening: "working", received: "waiting", starting: "working" };

function Stuck({ wrong, whole, without, older }: { wrong?: boolean } & Left) {
  const [v, set] = useState("");
  const go = () => v.trim() && say({ do: "let_in", code: codeTyped(v) });
  return (
    <>
      <Lead>
        <K s={t(whole ? "arr.stuck.how" : "arr.moved.stuck")} />
      </Lead>
      {without && <Less without={without} how="arr.moved.less.how" moved />}
      {older && <Older older={older} />}
      <form class="mv-form" onSubmit={(e) => e.preventDefault()}>
        <GField id="mv-release" label={t("arr.stuck.code")} secret={false} code value={v} placeholder="ABCD-EFGH-JKMN-PQRS" wrong={wrong} err={wrong ? t("arr.stuck.wrong") : undefined} onInput={set} />
        <Btn kind="primary" size="lg" two label={t("arr.here")} disabled={!v.trim()} busy={busy("let_in")} onClick={go} />
      </form>
      <Acts>
        <Btn kind="text" two label={t("arr.stuck.gone")} onClick={() => ask({ sure: true })} />
        <Btn kind="text" two label={t("arr.stop")} busy={busy("choose")} onClick={() => say({ do: "choose" })} />
      </Acts>
    </>
  );
}

function Sure({ s }: { s: Extract<MoveScreen, { id: "sure" }> }) {
  return (
    <>
      <Lead>
        <K s={s.copy ? t("arr.sure.copy", whenSaid(s.asOf)) : t(s.whole ? "arr.sure.net" : "arr.moved.sure", s.from)} />
      </Lead>
      <Lead>
        <K s={t("arr.sure.why")} />
      </Lead>
      {s.missing && <LostEntries missing={s.missing} body={s.without ? undefined : t("arr.lost.rest")} />}
      {s.without && <Less without={s.without} how={s.copy ? "arr.sure.less.how" : "arr.moved.less.how"} moved={!s.copy} />}
      {s.older && <Older older={s.older} />}
      <Acts>
        <Btn kind="primary" size="lg" two label={t("arr.sure.yes")} busy={busy("other_gone")} onClick={() => say({ do: "other_gone" })} />
        <Btn kind="text" two label={t(s.copy ? "arr.sure.move" : "arr.sure.wait")} onClick={() => (s.copy ? bring() : ask({}))} />
        {s.copy && <Btn kind="text" two label={t("arr.sure.other")} busy={busy("choose")} onClick={() => say({ do: "choose" })} />}
      </Acts>
    </>
  );
}

/** What couldn't be brought back, or come along in a move: how much of it, and where it may still be; which ones, on demand. */
function Less({ without, how, moved }: { without: Some; how: string; moved?: boolean }) {
  const title = few(A.L, moved ? "arr.moved.less" : "arr.sure.less", without.n, without.n);
  return <Notice class="mv-less" title={keepClauses(title)} body={keepClauses(t(how))} more={<WhichOnes names={namesSaid(A.L, without)} about={title} />} />;
}

/** What is here as it was at another time. */
function Older({ older }: { older: NonNullable<Left["older"]> }) {
  const title = few(A.L, "bk.flaw.older", older.n, older.n);
  return <Notice class="mv-less" title={keepClauses(title)} body={keepClauses(t("bk.flaw.older.how"))} more={<WhichOnes names={olderSaid(A.L, older, whenSaid)} about={title} />} />;
}

/** Entries of the conversation and the tasks that couldn't be brought back, and from when they were. */
function LostEntries({ missing, body }: { missing: Missing[]; body?: string }) {
  const { title, stretches } = lostSaid(A.L, missing, { whole: whenSaid, clock: clockSaid });
  return <Notice class="mv-less" title={keepClauses(title)} body={body && keepClauses(body)} more={stretches && <WhichOnes names={stretches} about={title} />} />;
}

function Runs({ s }: { s: Extract<MoveScreen, { id: "runs" }> }) {
  return (
    <>
      <Lead>
        <K s={t("arr.runs.how")} />
      </Lead>
      <Acts>
        <Btn kind="primary" size="lg" two label={t("arr.runs.move")} busy={busy("wait")} onClick={bring} />
        <Btn kind="text" two label={t("arr.runs.off")} busy={busy("other_gone")} onClick={() => say({ do: "other_gone" })} />
      </Acts>
    </>
  );
}

const typePass = (v: string) => ((MV.pass = v), A.changed());
/** One that was refused is there as it was typed, selected: put right in place, or typed over. */
function useRefused(id: string, refused: boolean) {
  useEffect(() => {
    const x = refused && (document.getElementById(id) as HTMLInputElement | null);
    if (x) x.focus(), x.select();
  }, [refused]);
}

function FileBody({ s }: { s: Extract<MoveScreen, { id: "file" }> }) {
  const [name, setName] = useState(s.copies[0]?.name ?? "");
  const [v, set] = [MV.pass, typePass];
  useRefused("mv-pass", s.err === "passphrase");
  const on = s.copies.find((c) => c.name === name) ?? s.copies[0]!;
  const facts = (c: (typeof s.copies)[number]) => (
    <span class="mv-facts">
      <small>{whenSaid(c.at)}</small>
      <small>{tidySize(c.bytes)}</small>
    </span>
  );
  const go = () => {
    if (!v.trim()) return;
    MV.opening = true;
    say({ do: "copy", name: on.name, passphrase: v.trim() });
  };
  return (
    <>
      <Lead>
        <K s={t("arr.file.how")} />
      </Lead>
      <Group label={t("arr.file.label")} class="mv-copies">
        {s.copies.length === 1 ? (
          <div class="chat-row tiled one-line">
            <Tile art="app/art/wait_file.webp" />
            <span class="grow">
              <b>{on.name}</b>
              {facts(on)}
            </span>
          </div>
        ) : (
          <div role="radiogroup" aria-label={t("arr.file.label")}>
            {s.copies.map((c) => (
              <SelectRow key={c.name} label={c.name} on={c.name === on.name} onClick={() => setName(c.name)}>
                <b>{c.name}</b>
                {facts(c)}
              </SelectRow>
            ))}
          </div>
        )}
      </Group>
      <form class="mv-form" onSubmit={(e) => e.preventDefault()}>
        <GField id="mv-pass" label={t("arr.file.pass")} secret={false} value={v} placeholder="ABCD-EFGH-JKMN-PQRS" wrong={s.err === "passphrase"} err={s.err ? t(`arr.file.${s.err}`) : undefined} note={t("arr.file.pass.how")} onInput={set} />
        <Btn kind="primary" size="lg" two label={t("arr.file.open")} disabled={!v.trim()} busy={busy("copy")} onClick={go} />
      </form>
      <Acts>
        <Btn kind="text" two label={t("arr.file.move")} busy={busy("wait")} onClick={bring} />
      </Acts>
    </>
  );
}

/** From a backup: first where it is, then the passphrase (and what a folder or a bucket needs). */
function FromBody({ s }: { s: Extract<MoveScreen, { id: "from" }> }) {
  const pass = MV.pass;
  const p = s.picked;
  const pick = (x: Picked | undefined) => ((MV.picked = x), (MV.pass = ""), s.err ? (ask({ from: true }), say({ do: "choose" })) : ask({ from: true }));
  // Opened by a try that ended before this page did: what was typed is on the door, but for the key.
  const was = client?.view?.broke?.place;
  useState(() => {
    if (was?.kind === "bucket" && !MV.form.address) Object.assign(MV.form, { address: was.at, bucket: was.name });
    if (was?.kind === "folder" && !MV.form.folder) MV.form.folder = was.at;
  });
  const place: BackupPlace | undefined = !p ? undefined : p === "folder" ? { kind: p, name: MV.form.folder.split("/").filter(Boolean).at(-1) ?? "", at: "" } : p === "bucket" ? { kind: p, name: MV.form.bucket, at: "" } : { ...p, at: "" };
  const why = s.err && fromWhy(s.err, place?.name ? place : undefined);
  // Opened again after a try: with no place picked there is no field to say it at, so it is said over the places.
  const field = !p ? undefined : s.err === "passphrase" ? "pass" : place && s.err && isBackupWhy(s.err) ? fieldOf(s.err, place.kind) : undefined;
  useRefused("mv-from-pass", field === "pass");
  const said = why && !field && <Notice tone="alert" title={why.title && keepClauses(why.title)} body={keepClauses(why.how)} sub={t("arr.from.safe")} />;
  if (!p)
    return (
      <>
        <Lead>
          <K s={t("arr.from.how")} />
        </Lead>
        {said}
        <Places offers={s.places} onOffer={pick} onFolder={() => pick("folder")} onBucket={() => pick("bucket")}>
          {s.copies.length > 0 && <GoRow tile={<PlaceTile kind="file" />} title={t("arr.from.files")} line={t("arr.from.files.line")} onClick={() => ask({ file: true })} />}
        </Places>
      </>
    );
  const at = typeof p === "string" ? formPick(p, MV.form) : { offer: p.id };
  const go = async () => {
    if (!at || !pass.trim() || client?.doing) return;
    MV.damaged.clear();
    MV.tried = "";
    if (!(await client?.do({ do: "look", place: at, passphrase: pass.trim() }))) return;
    sent(MV.form);
    if (client?.view?.broke?.why === "key_refused") MV.form.held = undefined;
  };
  return (
    <>
      {p === "bucket" && (
        <div class="mv-lead bkp-lead">
          <BucketHelp s={t("arr.from.bucket")} />
        </div>
      )}
      {said}
      <form class="mv-form" onSubmit={(e) => (e.preventDefault(), void go())}>
        {typeof p === "string" ? (
          <PlaceFields kind={p} form={MV.form} set={(f: Partial<PlaceForm>) => ((MV.form = { ...MV.form, ...f }), A.changed())} why={s.err && isBackupWhy(s.err) ? s.err : undefined} place={place} />
        ) : (
          <Group label={p.name}>
            <GRow cls="one-line" tile={<PlaceTile kind={p.kind} app={p.app} />} title={p.name} line={p.account ?? t(`bk.kind.${p.kind}`)} />
          </Group>
        )}
        <GField id="mv-from-pass" label={t("bk.pass.label")} secret={false} code value={pass} placeholder="ABCD-EFGH-JKMN-PQRS" wrong={field === "pass"} err={field === "pass" ? t("arr.from.passphrase") : undefined} note={t("arr.from.pass.how")} onInput={typePass} />
        <Btn kind="primary" size="lg" two label={t("arr.file.open")} disabled={!at || !pass.trim()} busy={busy("look")} onClick={() => void go()} />
      </form>
      <Acts>
        <Btn kind="text" two label={t("arr.found.else")} onClick={() => pick(undefined)} />
      </Acts>
    </>
  );
}
/** A move's own reasons have their own words; the rest are a place's. */
const OWN: Partial<Record<MoveBroke, string>> = { no_space: "arr.file.no_space", older: "arr.file.older", damaged: "arr.from.damaged", broke_off: "arr.from.damaged" };
type PlaceWhy = Parameters<typeof whySaid>[1];
const isBackupWhy = (w: MoveBroke): w is MoveBroke & PlaceWhy => !OWN[w];
const fromWhy = (w: MoveBroke, place?: BackupPlace): { title?: string; how: string } => (w === "passphrase" ? { how: t("arr.from.passphrase") } : w === "no_space" ? { how: spaceSaid() } : isBackupWhy(w) ? whySaid(A.L, w, place, homeFacts(), true) : { how: t(OWN[w]!) });
/** How much it needs and how much there is, where the door knows. */
function spaceSaid() {
  const b = client?.view?.broke;
  return b?.need !== undefined && b.free !== undefined ? t("arr.from.space", tidySize(b.need), tidySize(b.free)) : t(OWN.no_space!);
}

/** Which ones can't be used: the door says so, or this page tried them itself. The only one there is the one that was tried. */
function badHere(s: Extract<MoveScreen, { id: "found" }>) {
  if (s.err === "damaged") MV.damaged.add(!s.more && s.backups.length === 1 ? s.backups[0]!.id : MV.tried);
  return (x: BackupDay) => !!x.damaged || MV.damaged.has(x.id);
}

const allBad = (s: Extract<MoveScreen, { id: "found" }>) => foundIn(s).every((f) => f.backups.every(badHere(s)));

/** The latest one, by its time; the others behind one tap. Several folders the passphrase opens: whose, first. */
function FoundBody({ s: f }: { s: Extract<MoveScreen, { id: "found" }> }) {
  useEffect(() => void (MV.pass = ""), []); // it opened them
  const bad = badHere(f);
  const all = foundIn(f);
  const triedIn = Math.max(0, all.findIndex((x) => x.backups.some((b) => b.id === MV.tried)));
  const [at, setAt] = useState(triedIn);
  const s = { ...(all[at] ?? all[0]!), err: at === triedIn || f.err !== "damaged" ? f.err : undefined };
  return (
    <>
      <Lead>
        <K s={all.length > 1 ? t("arr.found.several", all.length) : t("arr.found.how", s.from)} />
      </Lead>
      {all.length > 1 && (
        <Group label={t("arr.found.whose")} class="mv-whose">
          <div role="radiogroup" aria-label={t("arr.found.whose")}>
            {all.map((x, i) => (
              <SelectRow key={i} label={spoken(A.L, x.from, x.folder ?? "")} on={i === at} onClick={() => setAt(i)}>
                <b>{x.from}</b>
                <span class="mv-facts">
                  <small>{t("arr.found.last", whenSaid(x.backups[0]!.at))}</small>
                  {x.folder && <small>{x.folder}</small>}
                </span>
              </SelectRow>
            ))}
          </div>
        </Group>
      )}
      <FoundDays key={at} s={s} bad={bad} />
    </>
  );
}
function FoundDays({ s, bad }: { s: FoundBackups & { err?: MoveBroke }; bad: (x: BackupDay) => boolean }) {
  const [id, setId] = useState("");
  const [open, setAll] = useState(false);
  const all = open || (!!s.err && s.backups.length > 1) || s.backups.some(bad);
  const good = s.backups.filter((x) => !bad(x));
  // A damaged one: the next earlier good one. (Which one it was may not be known: then the latest, the one offered first.)
  // Any other trouble is the place's, so the same one stays chosen.
  const tried = s.backups.findIndex((x) => x.id === MV.tried);
  const at = s.err === "damaged" ? Math.max(tried, 0) : tried - 1;
  const on = good.find((x) => x.id === id) ?? good.find((x) => s.backups.indexOf(x) > at) ?? good[0];
  const why = s.err && (s.err === "damaged" ? { title: undefined, how: t(on ? "arr.found.damaged" : "arr.found.none") } : fromWhy(s.err));
  // A newer one that can't be read: the first here is the latest that can.
  const latest = t(s.unread ? "arr.found.latest.read" : "arr.found.latest");
  // With entries missing too, what is damaged is said once, for both.
  const less = on?.without ?? 0;
  const more = less > 0 && s.backups.slice(s.backups.indexOf(on!) + 1).some((x) => !bad(x) && (x.without ?? 0) < less);
  // A gap in the latest one: the latest without is one press away, and so is the way back. A list shows them all already.
  const whole = wholeInstead(s.backups, s.backups[0], bad);
  const card = on ?? s.backups[0]!;
  const facts = (x: (typeof s.backups)[number]) => {
    const lacks = bad(x) ? [] : lacksSaid(A.L, x);
    return (
      <span class="mv-facts">
        {/* In the list each has one line: what it lacks matters more than its size. */}
        {!bad(x) && (!all || !lacks.length) && <small>{tidySize(x.bytes)}</small>}
        {lacks.map((s) => (
          <small key={s} class="lacks">
            {s}
          </small>
        ))}
        {x === s.backups[0] && all && lacks.length < 2 && <small>{latest}</small>}
        {bad(x) && <small class="bad">{t("arr.found.bad")}</small>}
      </span>
    );
  };
  return (
    <>
      {why && <Notice tone="alert" title={why.title && keepClauses(why.title)} body={keepClauses(why.how)} sub={t("arr.from.safe")} />}
      {!why && s.unread && <Notice title={keepClauses(t("arr.found.unread"))} body={keepClauses(t("arr.found.unread.how", whenSaid(s.unread)))} sub={s.place.kind === "drive" ? keepClauses(t("arr.found.unread.drive")) : undefined} />}
      <Group label={t("arr.found.which")} class={`mv-copies${all ? " all" : ""}`}>
        {all ? (
          <div role="radiogroup" aria-label={t("arr.found.which")}>
            {s.backups.map((x) => (
              <SelectRow key={x.id} label={spoken(A.L, whenSaid(x.at), ...(bad(x) ? [t("arr.found.bad")] : lacksSaid(A.L, x)))} on={x === on} off={bad(x)} onClick={() => setId(x.id)}>
                <b>{whenSaid(x.at)}</b>
                {facts(x)}
              </SelectRow>
            ))}
          </div>
        ) : (
          <div class="chat-row tiled one-line">
            <Tile art="app/art/set_folders.webp" />
            <span class="grow">
              <small>{card === s.backups[0] ? latest : t("arr.found.whole")}</small>
              <b>{whenSaid(card.at)}</b>
              {facts(card)}
            </span>
          </div>
        )}
      </Group>
      {(!!on?.missing || (on && on === whole)) && (
        <div class="mv-gap">
          <Small s={t(on === whole ? "arr.found.gap.on" : "arr.found.gap.how")} />
          {on !== whole && whole && !all && <Small s={t("arr.found.gap.whole", whenSaid(whole.at))} />}
          {whole && !all && <Btn kind="secondary" size="sm" label={t(on === whole ? "arr.found.latest.go" : "arr.found.whole.go")} onClick={() => setId(on === whole ? s.backups[0]!.id : whole.id)} />}
        </div>
      )}
      {less > 0 && !on?.missing && <Small s={`${t("arr.found.less.how")}${more ? `${A.L.style.spaced ? " " : ""}${t("arr.found.less.earlier")}` : ""}`} />}
      {!!on?.older && !less && !on.missing && <Small s={t("arr.found.older.how")} />}
      <Acts>
        {on && <Btn kind="primary" size="lg" two label={t("arr.found.go")} busy={busy("bring")} onClick={() => ((MV.tried = on.id), say({ do: "bring", id: on.id }))} />}
        {!all && s.backups.length > 1 && <Btn kind="text" two label={t("arr.found.earlier")} onClick={() => setAll(true)} />}
        <Btn kind="text" two label={t("arr.found.else")} busy={busy("choose")} onClick={elsewhere} />
      </Acts>
    </>
  );
}
/** Back to the places, from what was found in one of them. */
const elsewhere = async () => {
  MV.picked = undefined;
  if (await client?.do({ do: "choose" })) ask({ from: true });
};

/** The sign-ins to do again, each by the sign-in it already has. */
function Redo({ redo }: { redo: { id: string; name: string }[] }) {
  const home = A.devices?.find((d) => d.home);
  const ready = A.S.welcomed;
  // Pressed before the home has looked at its agents (it takes some seconds right after a start): it goes as soon as it can.
  const [want, setWant] = useState("");
  const wanted = want ? home?.harnesses.find((x) => x.harness === want && !x.slot) : undefined;
  useEffect(() => {
    if (!wanted) return;
    setWant("");
    if (agentRowLook(wanted) === "signin") A.agentSetup("local", "login", { harness: wanted.harness });
  }, [wanted]);
  useEffect(() => {
    if (!ready) return;
    A.agentSetup("local", "look");
    if (redo.some((r) => r.id === "github")) A.ntGhStatus("local");
  }, [A.S, ready]);
  useEffect(() => {
    if (A.S.welcomed) A.send({ t: "devices" });
  }, [A.S, A.S.welcomed]);
  const agents = redo.filter((r) => r.id !== "github" && r.id !== "mem");
  return (
    <Group label={t("arr.redo")} class="mv-redo">
      {agents.map((r, i) => {
        const h = home?.harnesses.find((x) => x.harness === r.id && !x.slot);
        const first = i === 0 ? { signin: t("arr.redo.first"), install: t("arr.redo.install") } : undefined;
        if (home && h) return <AgentRow key={r.id} dv={home} h={h} quiet={i > 0} hint={first} />;
        return (
          <GRow key={r.id} cls="one-line" tile={<Tile><Coin harness={r.id} size={36} off /></Tile>} title={r.name} line={first?.signin ?? t("ag.signed_out")}>
            <Btn kind={i ? "secondary" : "primary"} size="sm" label={t("ag.signin")} about={r.name} busy={want === r.id} onClick={() => setWant(r.id)} />
          </GRow>
        );
      })}
      {redo.some((r) => r.id === "github") && <RedoGitHub ready={ready} />}
      {redo.some((r) => r.id === "mem") && (
        <GRow cls="one-line" tile={<BrandTile name="nowledge_mem" />} title="Nowledge Mem" line={t(memIn() ? "ag.ready" : "ag.signed_out")} lineCls={memIn() ? "tone-done" : undefined}>
          {!memIn() && <Btn kind="secondary" size="sm" label={t("ag.signin")} about="Nowledge Mem" disabled={!ready} onClick={() => A.openSettings("memory")} />}
        </GRow>
      )}
    </Group>
  );
}
const memIn = () => !!A.bridge && memSetupNow(false).done;
const ghIn = () => A.ghAt[A.ntDeviceArg("local") ?? ""]?.state === "signed_in";
function RedoGitHub({ ready }: { ready: boolean }) {
  const open = !!A.ghDev;
  return (
    <>
      <GRow cls="one-line" tile={<BrandTile name="github" />} title="GitHub" line={t(ghIn() ? "ag.ready" : "ag.signed_out")} lineCls={ghIn() ? "tone-done" : undefined}>
        {!ghIn() && !open && <Btn kind="secondary" size="sm" label={t("ag.signin")} about="GitHub" disabled={!ready} onClick={() => A.ntGhStart("local", "dev")} />}
      </GRow>
      {open && (
        <div class="mv-gh">
          <GhSignIn which="dev" inline />
        </div>
      )}
    </>
  );
}

function Arrived({ s }: { s: Extract<MoveScreen, { id: "arrived" }> }) {
  const phone = phoneAddress(here(), s.phone);
  const n = count(s.entries);
  // Moved back, this computer's sign-ins are still here: settled at the first look, so signing in moves no line.
  const home = A.devices?.find((d) => d.home);
  const still = useRef<boolean>();
  if (still.current === undefined && home) still.current = s.redo.every((r) => (r.id === "github" ? ghIn() : r.id === "mem" ? memIn() : home.harnesses.some((h) => h.harness === r.id && h.installed && h.loggedIn)));
  const redo = s.redo.length > 0 && !still.current;
  const line = s.copy ? t(s.whole ? "arr.back.line" : "arr.back.line.less", whenSaid(s.copy)) : t(s.whole ? "arr.arrived.line" : "arr.arrived.line.less", n);
  // Once it can think here, talking is the next step; until then, looking round is the quiet way on.
  const first = s.redo.find((r) => r.id !== "github" && r.id !== "mem");
  const can = !first || !!home?.harnesses.some((h) => h.harness === first.id && h.installed && h.loggedIn);
  return (
    <>
      <Lead>
        <K s={joined(A.L, line, redo ? t("arr.redo.line") : "")} />
      </Lead>
      {s.without && <Less without={s.without} how={s.copy ? "arr.back.less.how" : "arr.moved.less.how"} moved={!s.copy} />}
      {s.missing && <LostEntries missing={s.missing} body={s.without ? undefined : t("arr.back.less.how")} />}
      {s.older && <Older older={s.older} />}
      {flawsSaid(A.L, { left: { came: s.came, damaged: s.damaged } }, { kind: "folder", name: "", at: "" }, { computer: "", mac: false }).map((x) => (
        <Notice key={x.id} class="mv-less" title={keepClauses(x.title)} body={keepClauses(x.how)} more={x.names && <WhichOnes names={x.names} about={x.title} />} />
      ))}
      {s.aside && <Notice class="mv-less" title={keepClauses(t("arr.aside"))} body={keepClauses(t("arr.aside.how", asideSaid(A.L, s.aside.what)))} sub={s.aside.at} />}
      {redo && <Redo redo={s.redo} />}
      {(!s.copy || phone) && <Small s={s.copy ? t("arr.back.apps", phone!) : t("arr.arrived.apps")} />}
      <Acts>
        <Btn kind={can ? "primary" : "text"} size={can ? "lg" : undefined} label={t(can ? "arr.talk" : "arr.later")} busy={busy("close")} onClick={() => say({ do: "close" })} />
      </Acts>
    </>
  );
}

// ---------- the old computer ----------

type LeavingS = Extract<MoveScreen, { id: "leaving" }>;
function LeavingBody({ s }: { s: LeavingS }) {
  const name = oldName();
  const line = (i: number) =>
    i !== s.step ? undefined
    : i === 1 ? (s.running.length ? t("mv.s1.line", s.running.length) : t("mv.s1.line.none"))
    : i === 2 ? t("mv.s2.line")
    : i === 3 ? (s.checking ? t("mv.s3.check") : s.quiet ? t("mv.s3.quiet") : t("mv.s3.line", tidySize(s.sent ?? 0), tidySize(s.size ?? 0)))
    : t("mv.s4.line");
  return (
    <>
      <section class="set-card mv-steps">
        <ol class="chat-steps">
          {[1, 2, 3, 4].map((i) => (
            <SetupStep key={i} n={i} look={i < s.step ? "done" : i === s.step ? "busy" : "later"} title={t(`mv.s${i}`)} line={line(i)} state={t(i < s.step ? "mv.done" : i === s.step ? "mv.busy" : "mv.later")}>
              {i === 1 && s.step === 1 && s.running.length > 0 && (
                <>
                  <ul class="mv-running">
                    {s.running.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                  <small>{t("mv.s1.now.how")}</small>
                  <Btn kind="secondary" size="sm" label={t("mv.s1.now")} busy={busy("go_now")} onClick={() => say({ do: "go_now" })} />
                </>
              )}
              {i === 3 && s.step === 3 && <Bar at={s.checking ? 1 : s.size ? s.sent! / s.size : 0} about={t("mv.sent")} />}
            </SetupStep>
          ))}
        </ol>
      </section>
      <Acts>
        <span class={s.step < 4 ? "" : "mv-gone"}>
          <Btn kind="text" two label={t("mv.stay.go", name)} busy={busy("stay")} disabled={s.step === 4} onClick={() => say({ do: "stay" })} />
        </span>
      </Acts>
    </>
  );
}

/** The words for what ended a try, on the old computer. */
export function whyWords(b: MoveView["broke"]): string {
  if (!b) return "";
  if (b.why === "no_space" && b.here) return b.need !== undefined && b.free !== undefined ? t("mv.err.no_space.here", tidySize(b.need), tidySize(b.free)) : t("mv.err.no_space.here.plain");
  if (b.why === "no_space") return b.need !== undefined && b.free !== undefined ? t("mv.err.no_space", tidySize(b.need), tidySize(b.free)) : t("mv.err.no_space.plain");
  if (b.why === "tasks_lent") return t("mv.err.tasks_lent", (b.tasks ?? []).join(t("acct.sep")));
  const k = `mv.err.${b.why}`;
  const w = t(k);
  return w === k ? t("mv.err.failed") : w;
}

export const goTo = (address: string, code: string) => {
  const a = addressTyped(address);
  local(TO, a);
  MV.address = a;
  say({ do: "go", address: a, code: codeTyped(code) });
};

function Held({ s }: { s: Extract<MoveScreen, { id: "held" }> }) {
  const [code, setCode] = useState("");
  const [address, setAddress] = useState(MV.address || s.address || "");
  // Known from the try before: only the code is new. Another device types both.
  const [known] = useState(!!address);
  const why = client?.view?.broke;
  const at = why?.why === "unreachable" || why?.why === "not_home_network";
  const said = why && why.why !== "broke_off" && why.why !== "failed" ? whyWords(why) : undefined;
  const ok = !!code.trim() && !!address.trim();
  return (
    <>
      <Lead>
        <K s={t("mv.held.how", oldName())} />
      </Lead>
      <form class="mv-form" onSubmit={(e) => e.preventDefault()}>
        {(!known || at) && <GField id="mv-addr" label={t("arr.address")} secret={false} value={address} placeholder="http://192.168.1.20:7777" wrong={at} onInput={setAddress} />}
        <GField id="mv-code" label={t("mv.held.code")} secret={false} code value={code} placeholder="ABCD-EFGH-JKMN" wrong={why?.why === "wrong_code"} err={said} onInput={setCode} />
        <Btn kind="primary" size="lg" two label={t("mv.held.again")} disabled={!ok} busy={busy("go")} onClick={() => ok && goTo(address, code)} />
      </form>
      <Acts>
        <Btn kind="secondary" two label={t("mv.held.stay", oldName())} busy={busy("stay")} onClick={() => say({ do: "stay" })} />
      </Acts>
    </>
  );
}

function Gone({ address }: { address?: string }) {
  const name = oldName();
  return (
    <>
      <Lead>
        <K s={t("mv.gone.how")} />
      </Lead>
      {address && (
        <Acts>
          <LinkBtn kind="primary" class="lg" href={`${address.replace(/\/$/, "")}/app`} label={t("mv.gone.open")} />
          <Small s={t("mv.gone.web")} />
        </Acts>
      )}
      <Group label={t("mv.gone.keep")}>
        <GRow tile={<Tile art="app/art/dev_laptop_awake.webp" />} title={t("mv.gone.keep")} line={t("mv.gone.keep.line")} />
      </Group>
      <Acts>
        <Btn kind="text" two label={t("mv.gone.back", name)} onClick={() => ask({ back: true })} />
        <Btn kind="text" two label={t("mv.gone.lost")} onClick={() => ask({ sure: true })} />
      </Acts>
    </>
  );
}

function Back() {
  const name = oldName();
  return (
    <>
      <Lead>
        <K s={t("mv.back.how")} />
      </Lead>
      <Lead>
        <K s={t("mv.back.signins", name)} />
      </Lead>
      <Acts>
        <Btn kind="primary" size="lg" two label={t("mv.back.go")} busy={busy("wait")} onClick={bring} />
        <Btn kind="text" two label={t("mv.back.not")} onClick={() => ask({})} />
      </Acts>
    </>
  );
}

function Lost({ since }: { since: string }) {
  return (
    <>
      <Lead>
        <K s={t("mv.lost.how", whenSaid(since))} />
      </Lead>
      <Lead>
        <K s={t("mv.lost.why")} />
      </Lead>
      <Acts>
        <Btn kind="primary" size="lg" two label={t("arr.sure.yes")} busy={busy("other_gone")} onClick={() => say({ do: "other_gone" })} />
        <Btn kind="text" two label={t("mv.lost.wait")} onClick={() => ask({})} />
      </Acts>
    </>
  );
}

// ---------- the page ----------

/** Whether a move page has the whole screen now. */
export const moveShown = () => movePage(client?.view);

/** On the last page a sign-in may open its sheet over it. */
export const moveSheets = () => client?.view?.arriving?.at === "arrived";

export function MovePage() {
  const c = client;
  const v = c?.view;
  useHome();
  const s = screenOf(v, { ...MV.ask, picked: MV.picked }, Date.now() - MV.seenAt, MV.opening);
  if (!c || !s) return null;
  if (s.id === "choose") return <Choose />;
  const f = (face: Face, title: string, children: ComponentChildren, o: { busy?: boolean; back?: () => void } = {}) => (
    <Frame face={face} title={title} body={bodyOf(s)} {...o}>
      {children}
    </Frame>
  );
  // Only opened here: closing it is nobody else's business. A try that failed is cleared at the door.
  const again = () => {
    const to: MoveAsk = v?.arriving?.at === "choose" ? { from: true } : {};
    if (!v?.broke) return ask(to);
    MV.ask = to;
    say({ do: "choose" });
  };
  switch (s.id) {
    case "from":
      return f(s.err ? "needsyou" : "idle", t("arr.from"), <FromBody key={`${!!s.picked}`} s={s} />, {
        back: () => {
          const picked = s.picked;
          MV.picked = undefined;
          MV.ask = picked ? { from: true } : {};
          if (v?.broke) say({ do: "choose" });
          else A.changed();
        },
      });
    case "found":
      return f(s.err ? "needsyou" : "done", t(!s.err ? "arr.found" : allBad(s) ? "arr.found.no" : "arr.found.which"), <FoundBody key={s.err ?? ""} s={s} />, { back: () => void elsewhere() });
    case "file":
      return f("idle", t("arr.file"), <FileBody s={s} />, { back: again });
    case "wait":
      return f(s.said && s.said !== "wrong" ? "needsyou" : "waiting", waitTitle(s), <WaitBody s={s} />, { back: () => say({ do: "choose" }) });
    case "going":
      return f(GOING_FACE[s.step], t(s.copy && s.step === "receiving" ? "arr.restoring" : `arr.${s.step}`), <GoingBody s={s} />, { busy: true });
    case "stuck":
      return f("needsyou", t("arr.stuck"), <Stuck {...s} />);
    case "sure":
      return f("waiting", t("arr.sure", s.from), <Sure s={s} />, { back: () => say({ do: "choose" }) });
    case "runs":
      return f("needsyou", t("arr.runs", s.from), <Runs s={s} />, { back: () => say({ do: "choose" }) });
    case "arrived":
      return f("done", t(s.copy ? "arr.back" : "arr.arrived"), <Arrived s={s} />);
    case "leaving":
      return f("working", t("mv.moving"), <LeavingBody s={s} />, { busy: true });
    case "held":
      return f("needsyou", t("mv.held"), <Held s={s} />);
    case "untaken":
      return f(
        "waiting",
        t("mv.untaken"),
        <>
          <Lead>
            <K s={t("mv.untaken.how", oldName())} />
          </Lead>
          <section class="set-card mv-carry long">
            <div class="mv-field">
              <span class="k">{t("mv.untaken.code")}</span>
              <CodeToCopy code={s.code} label={t("mv.untaken.code")} />
            </div>
          </section>
          <Acts>
            <Btn kind="text" two label={t("mv.untaken.gone")} onClick={() => ask({ sure: true })} />
          </Acts>
        </>,
      );
    case "gone":
      return f("done", t("mv.gone"), <Gone address={s.address} />);
    case "back":
      return f("idle", t("mv.back", oldName()), <Back />);
    case "lost":
      return f("waiting", t("mv.lost"), <Lost since={s.since} />);
    case "newruns":
      return f(
        "needsyou",
        t("mv.runs"),
        <>
          <Lead>
            <K s={s.address ? t("mv.runs.how", s.address) : t("mv.runs.how.plain")} />
          </Lead>
          <Acts>
            <Btn kind="primary" size="lg" two label={t("mv.back", oldName())} onClick={() => ask({ back: true })} />
            {s.address && <LinkBtn kind="text" href={`${s.address.replace(/\/$/, "")}/app`} label={t("mv.gone.open")} />}
          </Acts>
        </>,
      );
  }
}
