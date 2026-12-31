// D469: Settings in On hand's language (D467), the same as the Mac's
// (apps/desktop/internal/views/settings_home.go). The partner reports on its own world in its own
// voice: the Settings list opens with its brief (the figure in its pose, one lead line, what needs
// you with the way to the fix, and — from 1000, where the rail is the list — the fact lines that each
// open their page). D754 (Batch A): the Overview is the brief only; the devices, the accounts
// and the week's usage moved to their panes (Your devices, Accounts, Partner). Every pushed page's
// head is the partner saying that page's state, never a description of the page.
import type { ConnectionView, DeviceHarness, DeviceView } from "@ducter/protocol";
import { A, type SettingsPage } from "./app.ts";
import { tilesOf, tileWords } from "./accounts.tsx";
import { linkedChats } from "./channels.tsx";
import { useEffect, useState } from "preact/hooks";
import { Btn } from "./controls.tsx";
import { harnessName, keepClauses, memWords, modelName, shownDeviceName } from "./format.ts";
import { memCant, memLine, memPluginRows, startMem } from "./mem-plugin.tsx";
import { landOn } from "./set-land.ts";
import { Said, say } from "./set-grid.tsx";
import { groupNoted, memNeeds, memPhase, memStateView, peersSwitchOn } from "./mem-view.ts";
import { peersReaching, peersSay } from "./memory.tsx";
import { memSetupNow } from "./mem-setup.tsx";
import { noBrain } from "./partner-story.tsx";
import { activeThemeName, pluginsSay } from "./plugins.tsx";
import { importsFrame } from "./imports.tsx";
import { savedPaper } from "./settings-more.tsx";
import { TS, seeTodos } from "./todos.tsx";
import { Avatar, type Face } from "./views.tsx";
const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** One thing on Settings that needs the person: the partner's sentence, and where its fix is. */
export type SetNeed = {
  key: string;
  text: string;
  go: string;
  page: Exclude<SettingsPage, "">;
  about?: string;
  /** D552: its fix is under way (更新中…): the button says so and takes no tap. */
  busy?: boolean;
  /** D697: on its own page the fix is the row (a Mem plugin's 更新 on Memory), so the page's head says
   *  the sentence alone. D773: on Overview the same update happens in place (`dv`, `h`). */
  row?: boolean;
  /** D773: the agent and computer of a Mem plugin's update, done in place on Overview. */
  dv?: DeviceView;
  h?: DeviceHarness;
  /** D773: the title of the row on `page` that holds the fix: the way there lands on it (landOn). */
  land?: string;
};

/** The name a source's card on Accounts draws (SourceCard's own). */
const srcName = (c: ConnectionView) => (c.source === "oo" ? t("acct.oo.name") : c.name);

const down = (c: ConnectionView) => c.state === "unreachable" || c.state === "unauthorized";
const sources = () => (A.connections ?? []).filter((c) => !c.phone);

/** Everything on Settings that needs the person, most blocking first (the Mac's setNeeds). */
export function setNeeds(): SetNeed[] {
  const out: SetNeed[] = [];
  if (A.settings && noBrain()) out.push({ key: "brain", text: t("need.brain"), go: t("need.go.signin"), page: "partner" });
  for (const c of sources()) if (down(c)) out.push({ key: `src:${c.id}`, text: t("need.source", c.name), go: t("need.go.look"), page: "accounts", land: srcName(c) });
  // D646: Mem's own states (signed out, closed, out of reach, too old) and any Agent messaging
  // problem that stops the partner hearing from the person's agents are needs here, with the same
  // line the pane says and the pane that holds the one fix (D552: never only in the pane's head).
  if (A.settings?.memory) {
    const peersOn = !!A.settings.peers && peersSwitchOn(A.settings.peers.reach, A.bridge);
    for (const n of memNeeds(A.mem, A.bridge, A.bridge?.home || homeName())) {
      if (n.page === "peers" && !peersOn) continue;
      // D773: the fix is a step of the one Nowledge Mem setup group; the way there lands on it.
      out.push({ key: n.key, text: t(n.key, ...n.args), go: t(n.key === "need.mem.signed_out" ? "need.go.signin" : "need.go.look"), page: n.page, land: "Nowledge Mem" });
    }
  }
  // D569: what Nowledge Mem couldn't settle by itself is its own bookkeeping, never a need: it waits,
  // one quiet row on Memory, the partner's suggestions in it.
  // D552: one per agent per computer, each saying which computer when there is more than one, so two
  // never read the same; one being updated stays, its fix the busy button, until the check clears it.
  // D569: only one that can run from here (the computer awake, any AI signed in there): its fix is the
  // pane's own Update, right here, never a 去更新 to a row with no button. One that can't is no need;
  // its row on Memory says why.
  const memp = memPluginRows(A.devices).filter(({ dv, h }) => h.mem?.state === "update" && !memCant(dv));
  // D646 (D590's leftover 6): while Mem itself has a way through, an agent plugin's update is
  // not a second need on the same head; its row on Memory stays an offer. D689: while the one
  // Nowledge Mem setup is not done (a sign-in waits), the plugin's update is not a need either: it
  // waits under the sign-in in the setup group, one thing to do at the top and the next after it.
  const memDown = out.some((n) => n.key.startsWith("need.mem."));
  const setupDone = !A.bridge || memSetupNow(false).done;
  const several = new Set(memp.map(({ dv }) => dv.id)).size > 1;
  for (const { dv, h } of memp) {
    if (memDown || !setupDone) continue;
    const w = memWords(A.L, memLine(dv, h), harnessName(h.harness), h.harness);
    if (!w.action && !w.busy) continue;
    // D569: a computer not the home is always named (haswell, not hel).
    // D1089: one tap starts it, so the sentence names the version it goes to when it is known.
    const to = h.mem?.state === "update" && h.mem.available ? h.mem.available : "";
    const named = several || !dv.home;
    const text = named
      ? to ? t("need.memplug.on.to", harnessName(h.harness), shownDeviceName(dv.name), to) : t("need.memplug.on", harnessName(h.harness), shownDeviceName(dv.name))
      : to ? t("need.memplug.to", harnessName(h.harness), to) : t("need.memplug", harnessName(h.harness));
    // D773 (over D697): on Overview this is the update itself, in place (the pane's own ask and
    // busy button); on Memory the row carries it and the head says the sentence alone (row).
    out.push({ key: `memp:${dv.id}:${h.harness}`, text, go: w.busy ?? w.action!, page: "memory", ...(w.busy ? { busy: true } : {}), row: true, dv, h, land: t("memp.row", harnessName(h.harness), shownDeviceName(dv.name)) });
  }
  // Batch C: an update is said once, in Its devices' own hero (macOS: 关于), never as a second need
  // with a second button here; the Settings list's 你的设备 row stays the quiet way in.
  return out;
}

export const needsOf = (page: SettingsPage) => setNeeds().filter((n) => n.page === page);

/** The accounts it reads, how many it keeps an eye on by itself, and the first apps' names, each once. */
export function watchedAccounts(): { total: number; watched: number; titles: string[] } {
  let total = 0;
  let watched = 0;
  const titles: string[] = [];
  for (const c of sources()) {
    for (const w of tilesOf(c)) {
      if (w.excluded) continue; // left out by the person: not read
      total++;
      if (w.watch) watched++;
      const [title] = tileWords(w);
      if (!titles.includes(title)) titles.push(title);
    }
  }
  return { total, watched, titles };
}

const homeName = () => A.devices?.find((d) => d.home)?.name || A.homeName || "";

// D475: each page's head is what is true there now, never what the page is for (the Mac's twins in
// settings_home.go: notifySay, todosSay, chatsSay, autofillSay).
function notifySay(): string {
  const s = A.settings;
  if (!s) return t("say.notify");
  if (!s.notify) return t("say.notify.off");
  return s.quiet ? t("say.notify.quiet") : t("say.notify.on");
}

/** The PRs waiting for the person's review, across the sources read. */
const reviewsWaiting = () => (TS.frame?.sources ?? []).reduce((n, s) => n + (s.state === "ok" && s.checkedAt ? (s.review ?? 0) : 0), 0);

function todosSay(): string {
  // Batch E: the head says what is asked, never the open count the card already says once.
  const asked = (TS.frame?.sources ?? []).filter((s) => s.state === "ok" && s.checkedAt && (s.review ?? 0) > 0);
  const items = asked.map((s) => t("say.todos.asked.item", s.kind === "github" ? "GitHub" : s.kind === "obsidian" ? "Obsidian" : "Jira"));
  // Settings P2: exactly one waiting asks whether to take it, never "which one first".
  if (asked.length === 1 && asked[0]!.review === 1) return t("say.todos.asked.one", items[0]!);
  return items.length ? t("say.todos.asked.n", items.join(t("say.todos.sep"))) : t("say.todos");
}


/** Settings pass 4: a few names as a sentence says them (Telegram 和微信, Telegram, Slack and WeChat), as the Mac's andList. */
export function andList(xs: readonly string[]): string {
  if (xs.length < 2) return xs.join("");
  return t("chats.and", xs.slice(0, -1).join(t("acct.sep")), xs[xs.length - 1]);
}

function chatsSay(): string {
  const names = linkedChats();
  return names.length ? t("say.chats.n", andList(names)) : t("say.chats");
}

export function autofillSay(): string {
  const f = A.saved;
  if (!f) return t("say.autofill");
  // D1156: one that stays in 1Password isn't kept here, so it isn't counted as locked here.
  const signins = f.items.filter((x) => x.kind === "signin" && !x.in).length;
  const cards = f.items.filter((x) => x.kind !== "signin").length;
  const items: string[] = [];
  const count = (n: number, key: string) => n && items.push(n === 1 ? t(`${key}.one`) : t(key, n));
  count(signins, "say.af.signins");
  count(cards, "say.af.cards");
  count(f.keys?.length ?? 0, "say.af.keys");
  return items.length ? t("say.autofill.n", items.join(t("acct.sep"))) : t("say.autofill");
}

/** The partner's sentence at the head of a page: what is true there now, in its voice. "" for none. */
export function paneSay(page: SettingsPage): string {
  switch (page) {
    case "accounts": {
      // D475: a source down is said by its need alone, never a count it can't keep.
      if (needsOf("accounts").length) return "";
      const { total, watched } = watchedAccounts();
      if (!total) return t("say.accounts.none");
      return watched ? t("say.accounts", watched) : t("say.accounts.ask", total);
    }
    case "devices":
      // The web is always a window on the home. D851: "always on" only when it is (a server,
      // or a computer that says so); a laptop home sleeps, and the sentence never claims otherwise.
      return homeName() ? t(homeAlwaysOn() ? "say.run.remote" : "say.run.remote.plain", homeName()) : "";
    case "memory": {
      if (!A.settings) return "";
      // D552: Mem down or signed out is said by its need alone, never 「我都记在 Nowledge Mem 里」.
      if (needsOf("memory").some((n) => n.key.startsWith("need.mem."))) return "";
      const ph = memPhase(!!A.settings.memory, A.mem, A.bridge);
      if (ph === "on") {
        // D697: a connected Mem with nothing kept yet must not say 「我都记在」; the state is the
        // beginning, and the empty card below says how to start.
        const g = A.mem?.glance;
        // D697: until the glance is here, the page says only that Mem is connected; then what is
        // true of the list (kept, or nothing yet).
        // settings-mem-r1: once the page lists what was noted, the head says what it keeps, not only
        // that Mem is connected (the Nowledge Mem group already says that).
        if ((A.mem?.noted?.length ?? 0) > 0 || (g?.about.length ?? 0) > 0) return t("say.memory.on");
        if (!g) return t("say.memory.connected");
        return t("say.memory.empty");
      }
      return ph === "off" ? t("say.memory.off") : ph === "closed" ? t("say.memory.closed") : t("say.memory.first");
    }
    case "notify":
      return notifySay();
    case "todos":
      return todosSay();
    case "import": {
      // D666, as the Mac: the state of what was brought in, never what the pane is for.
      const f = importsFrame();
      if (!f) return "";
      const n = f.sources.reduce((sum, s) => sum + (s.imported ?? 0), 0);
      return n === 0 ? t("say.import") : n === 1 ? t("say.import.one") : t("say.import.n", n);
    }
    case "plugins":
      return pluginsSay();
    case "chats":
      return chatsSay();
    case "autofill":
      return autofillSay();
    case "peers":
      return peersSay();
    case "phone": {
      // D501: the theme, the light and these screens' language, read back. The theme is the one in
      // use, by its own name (D673).
      const paper = savedPaper(), lang = A.uiLang;
      const theme = activeThemeName();
      if (paper === "system" && lang === "auto") return t("say.phone.auto", theme);
      return t("say.phone", theme, t(`say.look.paper.${paper}`), t(`say.look.lang.${lang}`));
    }
  }
  return "";
}

/** A pushed page's head under its title (D469): the partner, in the pose for this page, says what is true here; what needs you here follows. */
export function PaneSays({ page }: { page: SettingsPage }) {
  const say = paneSay(page);
  // D489: on Agent messaging the agent's own row carries its offer; the head says it once, as the partner.
  // D801: on Accounts a source down is said once, on its own first row with 再试一次 (Overview's
  // need lands there); the head never says the fault a second time.
  const needs = page === "peers" || page === "accounts" ? [] : needsOf(page);
  // research/264 finding 9: Your devices with nothing to think: where I run is said with the one
  // thing missing there, and the door to it (Settings › Partner's Add an AI agent).
  const blind = page === "devices" && !!A.settings && noBrain();
  if (!say && !needs.length && !blind) return null;
  return (
    <div class={`pane-says${needs.length || blind ? " needs" : ""}`}>
      <Avatar size={36} state={needs.length || blind ? "needsyou" : "idle"} />
      <div class="ps-words">
        {say && <p class="ps-say">{keepClauses(say)}</p>}
        {/* Settings 3: the PRs the head names are one tap away (Tasks' review list); the head never
            names something the pane can't show. */}
        {page === "todos" && reviewsWaiting() > 0 && (
          <Btn kind="text" size="sm" flush chev label={t(reviewsWaiting() === 1 ? "say.todos.asked.see.one" : "say.todos.asked.see")} onClick={() => seeTodos({ review: true })} />
        )}
        {blind && (
          <div class="ps-blind">
            <p class="ps-need">{t("need.brain")}</p>
            <Btn kind="text" size="sm" flush label={t("key.agent.go")} onClick={() => A.openSettings("partner")} />
          </div>
        )}
        {needs.map((n) => (
          // D697: a need on its own page is the sentence alone; the fix is the row below it
          // (Memory's plugin update), never a second button for one act.
          <p key={n.key} class="ps-need">
            {n.text}
          </p>
        ))}
      </div>
    </div>
  );
}

/** The lead line of the brief. */
export function homeLead(needs: SetNeed[]): string {
  if (A.settings && noBrain()) return t("home.lead.first");
  if (needs.length === 1) return t("home.lead.one");
  if (needs.length > 1) return t("home.lead.many", needs.length);
  // Never "all's well" over a line that says otherwise: this page can't reach the home, or Mem has been
  // in trouble a while (D1264).
  if (A.status === "offline") return t("conn.offline", homeName());
  return t(memLasting() ? "home.lead.here" : "home.lead.ok");
}

/** The home is known to stay on: a server, or a computer that says it is always on (D851:
 *  never claimed for a home whose kind isn't known yet). */
function homeAlwaysOn(): boolean {
  const h = A.devices?.find((d) => d.home);
  return !!h && (!!h.alwaysOn || h.kind === "server");
}

function homeLives(): string {
  const name = homeName();
  if (!name) return "";
  return homeAlwaysOn() ? t("home.lives.on", name) : name;
}

/** D568: what the partner you are talking with thinks with: its own agent when it has one, else the default's. */
export function speakerThinks(): string {
  const own = A.speakerBrain(A.speakerFor());
  if (!own) return homeThinks();
  const agent = harnessName(own.harness);
  if (!own.model) return agent;
  const m = (A.brainOptions?.find((o) => o.harness === own.harness)?.models ?? (A.brainNow?.harness === own.harness ? A.brainNow.models : [])).find((x) => x.id === own.model);
  return t("home.thinks", agent, m?.label || modelName(own.model));
}

export function homeThinks(): string {
  const b = A.brainNow ?? A.settings?.brain;
  if (!b) return "";
  const agent = harnessName(b.harness);
  const models = A.brainNow?.harness === b.harness ? A.brainNow.models : [];
  const m = models.find((x) => x.id === b.model) ?? models.find((x) => x.default);
  return m ? t("home.thinks", agent, m.label || modelName(m.id)) : agent;
}

function homeReads(): string {
  const { total, titles } = watchedAccounts();
  if (!total) return t("home.reads.none");
  return t("home.reads", titles.slice(0, 3).join(t("acct.sep")), total);
}

function homeMem(): string {
  if (!A.settings) return "";
  if (!A.settings.memory) return t("home.mem.off");
  // D646: the 记得 line says Mem's real state, the same one the pane says: closed is
  // 「Nowledge Mem 没开着」, never 「还没连上」.
  const sv = memStateView(A.mem, A.bridge, A.bridge?.home || homeName());
  // Agent messaging off by the person's own choice is not a problem to raise here.
  if (sv && (!sv.quiet || sv.lasting) && (sv.need.page === "memory" || (!!A.settings.peers && peersSwitchOn(A.settings.peers.reach, A.bridge)))) return t(sv.overview.key, ...sv.overview.args);
  const ph = memPhase(true, A.mem, A.bridge);
  if (ph === "on") {
    const n = groupNoted(A.mem?.noted ?? []).filter((g) => g.when !== "earlier").reduce((k, g) => k + g.items.length, 0);
    return n > 0 ? t("home.mem.week", n) : t("home.mem.on");
  }
  return t("home.mem.none");
}

function homeReach(): string {
  const names = linkedChats();
  return names.length ? t("home.reach", names.join(t("acct.sep"))) : "";
}

/** D1264: a phone's list has no fact lines, so a trouble of Mem's own that lasts is the Memory row's line. */
export function memLasting(): string {
  if (!A.settings?.memory) return "";
  const sv = memStateView(A.mem, A.bridge, A.bridge?.home || homeName());
  return sv?.lasting ? t(sv.overview.key, ...sv.overview.args) : "";
}

/** D470: the person's own agents that reach the partner, standalone (never a leading-comma fragment). */
function homeReachAgents(): string {
  const names = peersReaching();
  if (!names.length) return "";
  return t("home.reach.agents", names.join(t("acct.sep")));
}

/** The labelled lines of the brief, each opening its page. */
type HomeLine = { key: string; label: string; text: string; page: Exclude<SettingsPage, "">; more?: { label: string; text: string; page: Exclude<SettingsPage, ""> } };
export function homeLines(): HomeLine[] {
  const out: HomeLine[] = [];
  const lives = homeLives();
  if (lives) out.push({ key: "lives", label: t("home.l.lives"), text: lives, page: "devices" });
  if (A.settings && !noBrain()) {
    const th = speakerThinks(); // D568: the brief speaks as the partner you are talking with
    if (th) out.push({ key: "thinks", label: t("home.l.thinks"), text: th, page: "partner" });
  }
  // D582: not said before the accounts are known (never 还没有 over accounts still on their way).
  if (A.connections) out.push({ key: "reads", label: t("home.l.reads"), text: homeReads(), page: "accounts" });
  const mem = homeMem();
  if (mem) out.push({ key: "mem", label: t("home.l.mem"), text: mem, page: "memory" });
  const reach = homeReach();
  const agents = homeReachAgents();
  // D470: the agents that reach it follow the chat apps, each part opening its own page with standalone words.
  if (reach) out.push({ key: "reach", label: t("home.l.reach"), text: reach, page: "chats", ...(agents ? { more: { label: t("settings.short.peers"), text: agents, page: "peers" as const } } : {}) });
  else if (agents) out.push({ key: "reach", label: t("home.l.reach"), text: agents, page: "peers" });
  return out;
}

/** The Settings list's head (D469): the partner's brief on its own world. */
export function SetBrief({ go }: { go: (p: SettingsPage) => void }) {
  const needs = setNeeds();
  const lines = homeLines();
  const pose = needs.length ? "needsyou" : A.status === "offline" ? "napping" : memLasting() ? "idle" : "done";
  useHomeMempSaid();
  if (phoneWidth()) return <PhoneBrief needs={needs} pose={pose} go={go} />;
  return (
    <div class={`set-brief${needs.length ? " needs" : ""}`}>
      <span class="sb-face">
        <Avatar size={88} state={pose} />
      </span>
      <div class="sb-says">
        <p class="sb-lead" aria-live="polite">
          {homeLead(needs)}
        </p>
        <div class="sb-lines">
          {needs.length > 0 && (
            <div class="sb-line need">
              <span class="sb-label">{t("lane.needs_you")}</span>
              <span class="sb-body">
                {needs.map((n) => (
                  <NeedLine key={n.key} n={n} go={go} />
                ))}
              </span>
            </div>
          )}
          {/* D773: the partner's word after a Mem plugin's update took, where it was asked. */}
          <Said k="home-memp" />
          {lines.map((l) => (
            <div key={l.key} class="sb-line">
              <span class="sb-label">{l.label}</span>
              <span class="sb-body">
                <button class="sb-text" onClick={() => go(l.page)}>
                  {l.text}
                </button>
                {l.more && (
                  <button class="sb-text" onClick={() => go(l.more!.page)}>
                    {l.more.text}
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** D547: Overview on a phone: one column for a thumb. */
const phoneWidth = () => typeof matchMedia === "function" && matchMedia("(max-width: 599px)").matches;

/**
 * D547: the brief on a phone, one column for a thumb, the most important first: the partner and its
 * lead on one line, then what needs you (each sentence with its fix, a full 44 button) on the
 * needs tint. D754 (Batch A): no fact rows here — the panes' own list comes right under it and
 * the list's lines say them; never the wide brief's two columns squeezed.
 */
function PhoneBrief({ needs, pose, go }: { needs: SetNeed[]; pose: Face; go: (p: SettingsPage) => void }) {
  return (
    <div class={`set-brief phone${needs.length ? " needs" : ""}`}>
      <div class="sb-top">
        <span class="sb-face">
          <Avatar size={48} state={pose} />
        </span>
        <p class="sb-lead" aria-live="polite">
          {homeLead(needs)}
        </p>
      </div>
      {needs.length > 0 && (
        <div class="set-card sb-needs" role="group" aria-label={t("lane.needs_you")}>
          {needs.map((n) => (
            <NeedLine key={n.key} n={n} go={go} phone />
          ))}
        </div>
      )}
      <Said k="home-memp" />
    </div>
  );
}

/**
 * One thing that needs you, and its fix. D773 (over D697): a Mem plugin's update is the Memory
 * row's own act, here: 更新 starts it at once (D1089), the busy button, the partner's word when it took.
 * Any other need's way lands on the row that holds its fix (landOn), never at its pane's top.
 */
function NeedLine({ n, go, phone }: { n: SetNeed; go: (p: SettingsPage) => void; phone?: boolean }) {
  if (n.dv && n.h) {
    const { dv, h } = n;
    const m = memLine(dv, h);
    const w = memWords(A.L, m, harnessName(h.harness), h.harness);
    if (w.busy) homeMempSeen.add(`${dv.id}:${h.harness}`);
    const answer = A.memAnswer?.device === dv.id && A.memAnswer.harness === h.harness ? A.memAnswer.reason : undefined;
    const why = w.busy ? "" : answer ? t(`memp.why.${answer}`) : m.stuck && m.state === "update" ? t("memp.stuck") : "";
    return (
      <span class="sb-need">
        <span class="sb-words">{n.text}</span>
        {w.busy ? (
          <Btn kind="secondary" {...(phone ? {} : { size: "sm" as const })} label={w.busy} about={n.text} busy onClick={() => {}} />
        ) : (
          w.action && <Btn kind="secondary" {...(phone ? {} : { size: "sm" as const })} label={w.action} about={n.text} onClick={() => startMem(dv, h)} />
        )}
        {why && <small class="sb-why">{why}</small>}
      </span>
    );
  }
  const press = () => (n.land ? landOn(n.page, [n.land]) : go(n.page));
  return (
    <span class="sb-need">
      <span class="sb-words">{n.text}</span>
      <Btn kind="secondary" {...(phone ? {} : { size: "sm" as const })} label={n.go} about={n.text} busy={n.busy} onClick={press} />
    </span>
  );
}

/** D773: the Mem plugin updates Overview saw under way, by "device:harness". */
export const homeMempSeen = new Set<string>();

/**
 * D296 on Overview: once the home's check says an update seen under way took, the partner's word
 * where it was asked: the version reached and that the agent uses it from its next start.
 */
export function homeMempSaid() {
  for (const key of [...homeMempSeen]) {
    const at = key.lastIndexOf(":");
    const harness = key.slice(at + 1);
    const h = A.devices?.find((d) => d.id === key.slice(0, at))?.harnesses?.find((x) => x.harness === harness);
    if (h?.mem?.updated && h.mem.version) {
      homeMempSeen.delete(key);
      say("home-memp", t("memp.updated", h.mem.version, harnessName(harness)));
    }
  }
}

const useHomeMempSaid = () => useEffect(homeMempSaid);

/** The partner's calm last word under the list (the Mac's home-foot). */
export function SetFoot() {
  return (
    <p class="set-foot">
      <Avatar size={28} state="idle" still />
      <span>{t("home.foot")}</span>
    </p>
  );
}
