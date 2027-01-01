// Boot: pair if the page was opened from a `ducter pair` link (/pair#c=CODE), find out whether
// this browser may talk to core (local, or a paired device), then run the app.
import { PhoneInstallSheet, PhoneLiveSheet, phoneFrame } from "./phone-use.tsx";
import { HandsetGuideSheet, handsetFrame, handsetHello } from "./handset.tsx";
import { render, type ComponentChild } from "preact";
import { useEffect, useReducer, useState } from "preact/hooks";
import { A, savedPartner } from "./app.ts";
import { Api, baseUrl, codeFromHash, pair, storage, type Me, type PairError } from "./conn.ts";
import { kvSet } from "./idb.ts";
import { forgetGlance, loadGlance, type Glance } from "./glance.ts";
import { registerWorker } from "./push-client.ts";
import { deviceFromApp, inApp, tellApp, tellPaper } from "./native.ts";
import { startAutospace } from "./autospace.ts";
import { startPhrases } from "./phrases.ts";
import { listenForCodeCopy } from "./conv-copy.ts";
import { landShown, warmLand } from "./land/land.tsx";
import { Avatar, Conversation, OnHand, Places, Sheets, TaskView, Toasts } from "./views.tsx";
import { LiveView } from "./live.tsx";
import { startBackup } from "./backup-settings.tsx";
import { makeMove, MovePage, moveSheets, moveShown, startMove } from "./move.tsx";
import { TasksFull } from "./board.tsx";
import { sidebarKey } from "./sidebar.tsx";
import { deskNow, useColumnWidth } from "./desk.tsx";
import { isLayout } from "./desk-model.ts";
import { openKey, ROOMY_BENCH, ROOMY_LIST, useRoomy } from "./wide.ts";
import { PartnerList, clayFilter, partnerKey } from "./partners.tsx";
import { backOne, escUp, layerUp, phoneNow, syncBack, syncBackSoon, tabTitle, useFill, usePhone, useSplit, useWide } from "./wide.ts";
import { convFindKey } from "./conv-find.tsx";
import { benchKey, benchOpen, benchShown, listBeside, tabOf, Workbench } from "./workbench.tsx";
import { liveInBench } from "./live.tsx";
import { nthKey, walkKey } from "./onhand.tsx";
import { askPlacesSoon, watchAnswers } from "./ask-guard.ts";
import { watchAskKeys } from "./ask-keys.ts";
import { colsKey, composeKey, keysKey, pauseKey } from "./keymap.tsx";
import { markSeen } from "./seen.ts";
import { edgeSwipe, navBusy, overLand, popMove, pressThrough } from "./nav.ts";
import { layerHistory } from "./layer-history.ts";
import { installFocusTrap } from "./focus-trap.ts";
import { scrollToTop } from "./scroll-top.ts";
import { currentSplit, onFoldChange, wideNow } from "./fold.ts";
import { applyDensity, applyPaper, densityKey } from "./settings-more.tsx";
import { applyThemeTokens, savedPaper, savedTheme } from "./theme.ts";
import { keepAboveKeyboard } from "./keyboard.ts";
import { rideKeyboard } from "./kb-glide.ts";
import { watchTextSize } from "./text-scale.ts";
import { holdZoom } from "./zoom.ts";
import { BOOT_TIMEOUT_MS, BootWait, Guard, within, type BootState } from "./boot-wait.tsx";
import { BackRow, Notice } from "./controls.tsx";
import { createLinkWatch } from "./link.ts";
import { clearTaskPlaces } from "./task-place.ts";
import { askStandingWeb } from "@ducter/protocol/src/reach-verify-web.ts";

applyPaper(); // D307: this device's own light or dark, before the first paint
applyThemeTokens(savedTheme()); // #302 (D262): the look this device last wore, so the first frame isn't Pebble's
applyDensity(); // D457: and its own density
keepAboveKeyboard(); // D404: browser only; the iPhone and Android apps resize their own web view
if (inApp()) rideKeyboard(); // D1170: and tell the page how the keyboard moves

const base = baseUrl();
const token = () => storage.get()?.token;
/** D293: what the iPhone and Android apps keep so a page at another of the home's addresses is the same device. */
const recordForApp = () => {
  const r = storage.get();
  return r ? { deviceId: r.deviceId, name: r.name } : {};
};
const api = new Api(base, token);
const t = (k: string, ...a: unknown[]) => A.L.t(k, ...a);
/** D1211: this Ducter's `/move`; it starts from the view kept here, so a reload shows the same page at once. */
const move = makeMove(() => base, token);
/** The moved Ducter answers here now: what this browser kept is the new one's, which is gone. Its token went along. */
function newHome() {
  clearTaskPlaces();
  A.movedIn();
}

function App() {
  const [, bump] = useReducer((n: number, _: void) => n + 1, 0);
  useEffect(() => {
    const off = A.onChange(() => bump());
    // Frames that landed between A.start() and this effect (a fast socket beats the first
    // paint) changed nothing on screen: catch up once now that we're listening.
    bump();
    return () => void off();
  }, []);
  useEffect(askPlacesSoon);
  useEffect(() => {
    document.documentElement.lang = A.L.style.intl;
  });
  // The page's language settles after boot (it follows your first words): the app's own screens,
  // an update's card on Android (D181), follow it.
  const lang = A.L.lang;
  useEffect(() => {
    if (inApp()) {
      tellApp({ base: base.href, locale: lang, personaName: A.S.personaName });
      tellPaper(savedPaper());
    }
  }, [lang]);
  const r = A.route;
  // D497 / #374: the page's clay figure is in the shown partner's own clay (app.css --clay); a custom
  // figure painted in its own colours (figure.json tint "none") keeps them; one partner: as drawn.
  const shownWear = A.partners?.length ? A.speakerFor().wear : undefined;
  const clay = shownWear?.look ?? ""; // D568
  if (typeof document !== "undefined") {
    if ((document.documentElement.dataset.clay ?? "") !== clay) document.documentElement.dataset.clay = clay;
    if (shownWear?.tint !== undefined) {
      document.documentElement.style.setProperty("--clay", clayFilter(shownWear.look, shownWear.tint));
    } else if (document.documentElement.style.getPropertyValue("--clay")) {
      document.documentElement.style.removeProperty("--clay");
    }
  }
  // D176: wide enough for two (an iPad held across, a 13" iPad upright, a wide window): the
  // conversation stays on the left, and On hand, or the task opened from it, stands beside it.
  const wide = useWide();
  // D541: under 700 the list of partners is the level above the conversation; from 700 it stands beside.
  const phone = usePhone();
  // D182: on a foldable the panes split at the fold, left and right (a book) or top and bottom
  // (tabletop); app.css places them from --fold-a and --fold-gap.
  const split = useSplit();
  // D184: On hand, or an opened task, can take the whole screen as the Mac shows it; the two
  // panes stay the default and come back in one move (⌘2, the header's button, Esc).
  const fill = useFill();
  const winW = useColumnWidth();
  // D1154: the opened task stands in its group's layout at the whole screen.
  // D1297: a task over the land: the page is the land's, the task in a panel of it (land-task.tsx).
  const over = overLand(r) && landShown();
  const several = r.name === "task" && !over && fill && isLayout(deskNow()!);
  // D214: the opened task's workbench: wide, a column at the whole screen's right; else a sheet;
  // in a group's layout it opens as a sheet over the focused column.
  const benchTask = r.name === "task" ? A.S.tasks.get(r.id) : undefined;
  const roomyList = useRoomy(ROOMY_LIST);
  const benched = !over && (benchOpen(benchTask) || (listBeside(benchTask, fill && roomyList) && !several)) && (fill || !wide);
  A.liveInBenchId = liveInBench.taskId = benchShown.taskId = benched && benchTask ? benchTask.id : "";
  // D244: the sidebar, a task and its workbench all stand from 1560; under it an open workbench takes
  // the sidebar's place. On a book fold a task opened at the whole screen stands in the second half
  // with the sidebar in the first, nothing across the fold.
  const roomyBench = useRoomy(ROOMY_BENCH);
  // D635: a book unfolded flat (no hinge gap) is a plain wide screen: the book's half-and-half
  // rules apply only while the fold stands (half-open) or a real hinge parts the two screens.
  const bookFold = split?.kind === "book";
  const book = bookFold && !(split.flat && split.gap === 0);
  // D244: a task open on this device is seen, whatever it says now (seen.ts: 新结果 / New result).
  if (benchTask) markSeen(benchTask.id, benchTask.card?.updatedAt);
  // D262: a first open settles on the calm ground (at most 1.5 s) instead of flashing the system's
  // language before the person's. After every hook, so their order never changes.
  // D1211: a new Ducter's first page, and one that is moving, held or gone: the whole screen, and
  // nothing of the app under it. Settings may stand over the last one (a sign-in it opens).
  if (moveShown())
    return (
      <>
        <MovePage />
        {moveSheets() && <Sheets />}
        <Toasts />
      </>
    );
  if (A.settling()) return <main class="boot" aria-busy="true" />;
  return (
    <>
      {fill ? (
        <div class={`${book ? `full ${split!.kind}` : "full"}${benched && !bookFold && !several ? " benched" : ""}`}>
          <TasksFull task={r.name === "task" && !over ? { id: r.id, it: benchTask } : undefined} width={winW} bench={benched} tight={benched && !(tabOf(benchTask!) === "list" ? roomyList : roomyBench)} book={book} />
          {benched && benchTask && !several && <Workbench key={benchTask.id} task={benchTask} sheet={bookFold} />}
        </div>
      ) : wide ? (
        <div class={split ? `panes ${split.kind}` : "panes"}>
          {/* D513: with more than one partner, the list of them at the conversation's left; D541: on a
              fold the conversation's bar holds the others' faces instead, and the list opens over it. */}
          {!split && A.railMode !== "hidden" && <PartnerList at="side" thin={A.railMode === "thin"} />}
          {/* D541: picking a partner shows its conversation in place, in this frame (held, or peeked);
              the list, the bar and the composer stay still. */}
          <section class="pane conv" aria-label={t("nav.conversation")}>
            {split && A.partnersOpen && A.manyPartners() ? <PartnerList at="home" /> : <Conversation />}
          </section>
          <section class="pane side" aria-label={r.name === "task" && !over ? undefined : t("nav.onhand")}>
            {r.name === "task" && !over ? <TaskView key={r.id} id={r.id} /> : <OnHand />}
          </section>
        </div>
      ) : (
        <>
          {/* D513: a phone's list of partners is the level above the conversation. */}
          {r.name === "conv" &&
            (A.partnersOpen && A.manyPartners() ? (
              <PartnerList at="home" places={<Places onHand />} />
            ) : A.manyPartners() && !phone && A.railMode !== "hidden" ? (
              // D541: between a phone and two panes (700–999: an iPad upright, a foldable open), the
              // slim list of faces and numbers at the conversation's left, as from 1000.
              <div class="panes mid">
                <PartnerList at="side" slim thin={A.railMode === "thin"} />
                <section class="pane conv" aria-label={t("nav.conversation")}>
                  <Conversation />
                </section>
              </div>
            ) : (
              <Conversation />
            ))}
          {(r.name === "onhand" || over) && <OnHand />}
          {r.name === "task" && !over && <TaskView key={r.id} id={r.id} />}
          {benched && benchTask && <Workbench key={benchTask.id} task={benchTask} sheet />}
        </>
      )}
      <Sheets />
      <LiveView />
      <PhoneLiveSheet />
      <PhoneInstallSheet />
      <HandsetGuideSheet />
      <Toasts />
    </>
  );
}

// ---------- D532: the link to the home, by D520's rule ----------

/** The home's name for the pair screen's line: its own name, else this address. */
const goneHome = () => A.homeName || A.linkMemo.get().home || base.host;

/**
 * Something refused this device's token. Only the home's verified word (or an old home's 401 held
 * over OLD_HOME_WINDOW_MS) clears it; anything else keeps the token, the screen and the retrying.
 */
const watch = createLinkWatch({
  deps: () => {
    const r = storage.get();
    return r?.token ? { base, token: r.token, fp: r.fp, memo: A.linkMemo } : undefined;
  },
  me: async () => (await api.call<Me>("api/me")).status,
  gone: async (why) => {
    // The home said this device is disconnected (or no longer known): nothing it showed stays here.
    A.conn?.stop();
    forgetGlance();
    // D543: what waited to be sent, and the tasks kept for reading, were this pairing's.
    A.outbox.clear();
    void A.taskWins.clear();
    clearTaskPlaces();
    storage.clear();
    await kvSet("token", undefined);
    return boot({ busy: false, code: "", error: why });
  },
});
const refused = (now = false) => watch.unauthorized(now);
const socketRefused = (now = false) => watch.refused(now);

/** Once a page, after a welcome: whether this home can say a standing at all (then no 401 is ever taken alone). */
let probed = false;
async function probeStanding() {
  const r = storage.get();
  if (probed || !r?.token || !r.fp || A.linkMemo.get().standing) return;
  probed = true;
  if ((await askStandingWeb(base, r.token, r.fp)) === "live") A.linkMemo.set({ ...A.linkMemo.get(), standing: true });
}

type PairView = { busy: boolean; error?: PairError | "revoked" | "unknown"; code: string };

function Pairing({ initial, onPaired, onBack }: { initial: PairView; onPaired: () => void; onBack?: () => void }) {
  const [v, setV] = useState<PairView>(initial);
  const submit = async (code: string) => {
    setV({ ...v, code, busy: true, error: undefined });
    const r = await pair(base, code);
    if ("error" in r) return setV({ code, busy: false, error: r.error });
    storage.set(r);
    await kvSet("token", r.token);
    onPaired();
  };
  useEffect(() => {
    if (initial.busy && initial.code) void submit(initial.code);
  }, []);
  const err =
    v.error === "revoked"
      ? t("connect.revoked", goneHome())
      : v.error === "unknown"
        ? t("connect.unknown", goneHome())
      : v.error === "locked"
        ? t("connect.err.locked")
        : v.error === "unreachable"
          ? t("connect.err.unreachable", base.host)
          : v.error
            ? t("connect.err.code")
            : "";
  // D532: the home's own word that this device was disconnected leads the screen, in its words; a
  // wrong code stays under the field it is about.
  const gone = v.error === "revoked" || v.error === "unknown";
  return (
    <div class="pairing">
      {onBack && !v.busy && <BackRow label={t("connect.back")} onClick={onBack} />}
      <div class="face">
        <Avatar size={140} state={v.busy ? "working" : "idle"} />
      </div>
      <h1>{v.busy ? t("connect.pairing") : t("connect.title")}</h1>
      {!v.busy && (
        <>
          {gone && <Notice body={err} />}
          <p>{t("connect.phone.body")}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (v.code.trim()) void submit(v.code.trim());
            }}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <div class="field">
              <label for="code">{t("connect.code")}</label>
              <input
                id="code"
                autocomplete="one-time-code"
                autocapitalize="characters"
                spellcheck={false}
                placeholder={t("connect.code.placeholder")}
                value={v.code}
                onInput={(e) => setV({ ...v, code: (e.target as HTMLInputElement).value })}
              />
            </div>
            {err && !gone && (
              <div class="err" role="alert">
                {err}
              </div>
            )}
            <button class="btn primary lg" type="submit" disabled={!v.code.trim()}>
              {t("connect.go")}
            </button>
          </form>
          <p class="small">{t("connect.phone.safe")}</p>
          <p class="small">
            {t("connect.address")}{A.L.style.colon}<code>{base.host}</code>
          </p>
        </>
      )}
    </div>
  );
}

const root = document.getElementById("app")!;
watchTextSize(); // D452: rows that stack at the largest text sizes
holdZoom(); // D743: a page zoomed by accident goes back to 1 on a resize or a turn
startAutospace(document.body); // the CJK-Latin gap where the browser lacks text-autospace (D78)
startPhrases(document.body); // a Chinese line breaks between words, never inside one (D827)
// D254: every code block's own Copy, wherever a message draws one.
listenForCodeCopy(() => ({ copy: t("reply.copy"), copied: t("conv.copied"), failed: t("conv.copy.failed") }), (s) => A.toast(s));

/**
 * D543 (D535's leftover): every draw into the page goes through here. Preact's first render into a
 * root that already holds other DOM diffs against it instead of replacing it: it reuses an element
 * of the same tag and leaves the rest where they are. index.html's static boot ground is a <main>:
 * at a phone's width the app's own <main> took it over (so it seemed to go), at two panes (from
 * about 1000 wide) nothing matched and it stayed in #app beside the app, a full-height block over
 * it. D535 removed it only before the app's own render; any other first draw (and a cached older
 * bundle) left it. So the first draw, whichever it is, empties the root of what Preact didn't make.
 */
let painted = false;
function paint(vnode: ComponentChild) {
  if (!painted) {
    painted = true;
    root.replaceChildren();
  }
  render(vnode, root);
}

/** D474: the ground while the page can't show the app yet, or why it couldn't, with Try again. */
function wait(state: BootState) {
  paint(<BootWait t={t} state={state} onRetry={() => void boot()} />);
}

/** D474: whatever goes wrong while opening, the page says so with Try again; it never stays blank. */
async function boot(pairing?: PairView) {
  try {
    await opening(pairing);
  } catch (e) {
    console.error("[ducter] opening the page failed", e);
    paint(<BootWait t={t} state={{ kind: "broken" }} onRetry={() => location.reload()} />);
  }
}

async function opening(pairing?: PairView) {
  if (pairing) {
    paint(<Pairing initial={pairing} onPaired={() => void boot()} />);
    return;
  }
  // D293: the app opened the home at another of its addresses (another origin, empty storage):
  // it hands back the device record it kept, so nothing is paired again.
  if (!token() && inApp()) {
    const rec = await deviceFromApp();
    if (rec?.token && rec.deviceId) {
      storage.set({ token: rec.token, deviceId: rec.deviceId, name: rec.name ?? "", ...(rec.personaName ? { personaName: rec.personaName } : {}), pairedAt: new Date().toISOString() });
      await kvSet("token", rec.token);
    }
  }
  const had = token();
  // D1211: where it stands with a move, asked alongside. Only a first open waits for the answer, so a
  // new Ducter's two choices never come up over a conversation that showed for a moment.
  const asked = move.look();
  // D209: a paired device, or this machine's page with a last screen kept, paints at once: the
  // last screen from the glance, the socket opening alongside, and who we are asked meanwhile.
  // Nothing waits on a round trip before the first frame.
  const device = storage.get()?.deviceId ?? (had ? "" : "local");
  const glance = device ? loadGlance(device, undefined, savedPartner()) : undefined;
  if (had || glance) {
    if (!glance) await within(asked, 1500, undefined);
    const me: Me = glance?.me ?? { via: had ? "device" : "local", personaName: storage.get()?.personaName ?? "Ducter", push: { supported: false } };
    // D543: what an earlier page sent and the home hasn't got shows again in the first frame.
    await within(A.outbox.load(device || "local"), 500, []);
    run(me, had, device, glance);
    void api.call<Me>("api/me").then(async (r) => {
      if (r.status === 401) {
        // D532: a paired device asks the home; a 401 alone (a proxy while the home restarts) keeps
        // the token and the screen. This machine's own page with no token has nothing to keep.
        if (had) return void refused(true);
        A.conn?.stop();
        forgetGlance();
        return boot({ busy: false, code: "", error: undefined });
      }
      if (r.status !== 200 || !r.data) return;
      A.me = r.data;
      if (r.data.personaName && !A.S.welcomed) A.S.personaName = r.data.personaName;
      if (r.data.personaName !== me.personaName) tellApp({ token: had, base: base.href, locale: A.L.lang, personaName: A.S.personaName, ...recordForApp() });
      A.changed();
    });
    return;
  }
  // A first open (nothing kept on this device) asks who it is before anything: the partner waits on
  // the page meanwhile, and a home that doesn't answer in time is said, with Try again (D474).
  wait({ kind: "waiting" });
  const r = await within(api.call<Me>("api/me"), BOOT_TIMEOUT_MS, { status: 0 });
  if (r.status === 401) return boot({ busy: false, code: "", error: undefined });
  if (r.status === 0) return wait({ kind: "unreachable", host: base.host });
  const me: Me = r.data ?? { via: "local", personaName: "Ducter", push: { supported: false } };
  await within(A.outbox.load("local"), 500, []);
  await within(asked, 1500, undefined);
  run(me, had, "local");
}

function run(me: Me, had: string | undefined, device: string, glance?: Glance) {
  if (had) void kvSet("token", had);
  tellApp({ token: had, base: base.href, locale: A.L.lang, personaName: me.personaName, ...recordForApp() });
  tellPaper(savedPaper()); // D758: the app's status bar and bar icons follow this paper
  if (!inApp()) void registerWorker(base); // the app's notifications are its own (APNs)
  A.glanceDevice = device;
  A.onPhoneFrame = phoneFrame; // D217
  A.onHandsetFrame = handsetFrame; // D238
  A.onHandsetWelcome = () => void handsetHello();
  // D532: a refused socket, Retry now and a welcome reach the link's judge; 用连接码连接 opens the pair
  // screen over the app (Back returns to it; the token stays until a new pairing replaces it).
  watch.reset();
  A.onMove = () => void move.look();
  A.onLinkRefused = () => {
    void socketRefused();
    void move.look(); // D1211: it may have moved, or be moving
  };
  A.onLinkRetry = () => void socketRefused(true);
  A.onLinkHeard = () => void probeStanding();
  A.onLinkAgain = () => paint(<Pairing initial={{ busy: false, code: "" }} onPaired={() => location.reload()} onBack={showApp} />);
  // D-new: a resume that finds nothing drawn draws the page again from the state it holds.
  A.onRepaint = () => ((appMount += 1), paint(<Guard t={t}><App key={appMount} /></Guard>));
  if (glance) A.restore(glance);
  A.restoreOutbox(); // D543
  startMove(move, newHome);
  startBackup(() => base, token);
  A.start(base, api, me, token);
  A.fromHash();
  // D685: the columns of the last window come back; the URL (a link, Back) still wins.
  // The app's menus and hardware-keyboard shortcuts (⌘N, ⌘1…⌘4, ⌘, and ⌘K, as on the Mac; D176).
  (globalThis as { ducterCommand?: (c: string) => void }).ducterCommand = (c) => A.command(c);
  // D573: the Android app's Back asks the page first: the layer on top closes, else the place goes
  // up; false at the top, where Back leaves the app. Keep the Android shell synced for Predictive Back.
  (globalThis as { ducterBack?: () => boolean }).ducterBack = backOne;
  A.onChange(syncBackSoon);
  onFoldChange(syncBackSoon);
  syncBack();
  // D578: the iPhone app relays a tap on the status bar: the view being read goes to its top.
  (globalThis as { ducterTop?: () => boolean }).ducterTop = () => scrollToTop();
  // D573: the tab says what waits for the person.
  const title = () => {
    const t = tabTitle(A.needsCount());
    if (document.title !== t) document.title = t;
  };
  A.onChange(title);
  A.onChange(warmLand); // D1294: the map, whole at the first look
  title();
  // D344: the Android app's own update card opened a version's notes (its 看看都改了什么).
  (globalThis as { ducterNotesSeen?: (v: string) => void }).ducterNotesSeen = (v) => A.notesSeen(String(v));
  addEventListener("keydown", (e) => void benchKey(e));
  // D1291 (7): before any button. One line at a time, however often it is pressed.
  let said = -Infinity;
  watchAnswers(window, (gone) => {
    if (performance.now() - said < 2500) return;
    said = performance.now();
    A.toast(A.L.t(gone ? "ask.press.gone" : "ask.press.other"));
  });
  watchAskKeys(window); // D1276: which Enter is still held
  addEventListener("keydown", escUp);
  addEventListener("keydown", pauseKey); // D1276: ⌘.
  addEventListener("keydown", openKey);
  addEventListener("keydown", convFindKey); // D838 (#437): ⌘F in the conversation, never the browser's
  addEventListener("keydown", sidebarKey); // D966: ⌃⌘S, ⌘J, ⇧P ⇧G ⇧T, the sidebar's arrows
  addEventListener("keydown", walkKey);
  addEventListener("keydown", nthKey);
  addEventListener("keydown", partnerKey); // D497, D787: ⌥⌘1–⌥⌘8
  addEventListener("keydown", keysKey);
  addEventListener("keydown", composeKey); // D677: ⌘L, the message box
  addEventListener("keydown", colsKey); // D685: ⌃Tab between columns, ⌘\ opens beside
  addEventListener("keydown", densityKey); // D457
  installFocusTrap(); // D578: Tab stays in the sheet on top; its opener has the focus back after
  // D290: back and forward move as a level does (nav.ts), unless the browser drew its own; a
  // hashchange that follows a pop lands after the move has its old picture.
  // D573: Back with a sheet, a viewer or a menu over the place closes that first and keeps the place
  // (its address is put back), as a phone's Back does.
  let shown = location.hash;
  A.onChange(() => void (shown = location.hash));
  // D578: a sheet, the live view or a viewer is a history entry of its own, so Back closes it and
  // stays in Ducter even from the tab's first page; a menu (no entry) is still closed by Back below.
  const layers = layerHistory(history, () => location.href, () => !!(A.sheet || A.live || A.viewer || A.fileView || A.fileLink || A.agentView || A.partnersUp()));
  A.onChange(() => layers.sync());
  layers.sync();
  addEventListener("popstate", (e) => {
    const k = layers.pop(e.state);
    if (k === "ours" || k === "stale") return;
    if (k === "close") return void backOne();
    if (layerUp()) {
      history.pushState(null, "", shown || location.pathname);
      backOne();
      return;
    }
    popMove(e, A.route, () => A.fromHash());
  });
  document.addEventListener("click", pressThrough, true);
  addEventListener("hashchange", () => !navBusy() && A.fromHash());
  const page = document.getElementById("app");
  if (page)
    edgeSwipe(
      page,
      // D513: in a conversation with more than one partner, the swipe goes up to the list of them.
      // D545: and on any width, with the list hidden, it brings the list back.
      // The whole screen is a level of its own at every width: on an iPad held across, a task or a
      // Keep opened from Tasks has no browser edge gesture, so the page's own swipe takes it back.
      () =>
        !layerUp() &&
        ((A.route.name !== "conv" && (!wideNow() || !!A.route.full)) ||
          (A.route.name === "conv" && A.manyPartners() && !A.partnersOpen && (phoneNow() || !!currentSplit() || A.railMode === "hidden"))),
      () => {
        if (A.route.name === "conv") return A.railMode === "hidden" && !phoneNow() && !currentSplit() ? A.setRail("") : A.showPartners();
        if (backOne()) return;
        history.replaceState(null, "", location.pathname);
        A.applyRoute({ name: "conv" });
      },
      { inApp: inApp() },
    );
  navigator.serviceWorker?.addEventListener("message", (e: MessageEvent) => {
    if (e.data?.t === "open") location.href = e.data.url;
  });
  showApp();
}

// D-new: a resume with an empty shell mounts the page again, keyed so Preact rebuilds it.
let appMount = 0;
function showApp() {
  // D535, D543: index.html's static boot ground never stays beside the app (paint empties the root
  // of what Preact didn't draw on the first draw, whichever draw that is).
  paint(
    <Guard t={t}>
      <App />
    </Guard>,
  );
}

// A pairing link carries its code in the fragment, which never reaches a server log. Take it,
// and drop it from the address bar and history at once.
const code = location.pathname.endsWith("/pair") ? codeFromHash(location.hash) : "";
if (location.pathname.endsWith("/pair")) history.replaceState(null, "", new URL("app", base).pathname);
void boot(code ? { busy: true, code } : undefined);
