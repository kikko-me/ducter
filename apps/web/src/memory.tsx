// D257: Settings › 记忆 / Memory and › 和你的其他 agent 通信 / Talk with your other agents (D332), each its own page;
// D295: both on the settings grid (D289). Memory shows the value first: the partner remembers you
// (what's new this week, the switch), what it noted this week and earlier (each forgettable, asking
// in place), what your other AI tools saved to Mem, then Nowledge Mem in human words (where it's
// kept, its name there, the raw ids behind 详情). Before Mem: a small empty state and the setup as
// steps. 和你的其他 agent 通信 / Talk with your other agents (D332) is the partner's link with the person's own agents,
// shown by who (peersShown). The Mac's: memory_pane.go, peers_pane.go.
// D321: Memory is "what it knows about you": Mem's own kinds as living groups (how you like things,
// what you decided, what it knows), each row fixable or forgettable in place with its source as a
// quiet line, a search, the week's check one tap away; other tools' working notes only as a count.
// D470: 和你的其他 agent 通信 says who reaches whom as a picture per agent with each broken way's fix, the
// exchanges as a thread per agent with what came of each, who may ask what, and the one switch first.
import type { BridgeView, MemCheckAnswer, MemCheckItem, MemFileTrouble, MemItem, PeersSettings } from "@ducter/protocol";
import { Fragment, type ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { A } from "./app.ts";
import { BrandTile, toolBrand } from "./brand.tsx";
import { Coin } from "./coin.tsx";
import { copy } from "./conv-copy.ts";
import { Btn, DangerButton, Facts, LinkBtn, MenuRow, Switch } from "./controls.tsx";
import { ago, calDay, harnessName, keepClauses, receiptWords, spoken } from "./format.ts";
import { aboutGroups, arrivalLine, bySource, exchangeThreads, groupNoted, keptLetter, MEM_MIN, memHealthLook, memOpenTarget, memPhase, memStateView, memTrouble, memUpdate, memUpdateRow, ownsAgents, peersNamesUpdate, peersPhase, peersShown, peersSwitchOn, awayFor, reachRows, reachSplit, recentHandoffs, SENDER_DAILY, standing, trustOf, TRUSTED_DAILY, unreadRows, type Exchange as PeerExchange, type MemStateView, type ReachRow, type MemPhase, type MemUpdate, type Thread, type UnreadRow } from "./mem-view.ts";
import { CopyLine } from "./lend.tsx";
import { GBlock, GConfirm, GFoot, GHead, GRow, Group, Kept, Said, say, Tile } from "./set-grid.tsx";
import { MemPluginRows } from "./mem-plugin.tsx";
import { needsOf } from "./settings-home.tsx";
import { landOn } from "./set-land.ts";
import { failedWhy, MemSetup, memSetupNow } from "./mem-setup.tsx";
import { keepWhy } from "./mem-keep.tsx";
import { chooseFilesPlace, filesPlaceLook, filesPlaceSaid, sharedSentence } from "./mem-place.ts";
import { KeepMark, keepBeatWords, openKeep } from "./keep.tsx";
import { Avatar, Check } from "./views.tsx";
import { title } from "./store.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
export const MEM_SITE = "https://mem.nowledge.co";
/**
 * mem-polish-1207: Nowledge Mem Cloud's own app, where a Cloud person's memories are (research/private/262
 * F2: `/app/` is the app's entry path). Never MEM_SITE, Mem's product page: "Open in Nowledge Mem"
 * opens the person's Mem, not an introduction to it. The Mac's memCloudApp.
 */
export const MEM_CLOUD_APP = "https://cloud.nowledge.co/app";

const homeOf = (b: BridgeView | undefined) => b?.home || A.homeName || "";

/**
 * D669 (#4): 去 Nowledge Mem 看 goes where Mem lives: the cloud's site, or the app on the
 * computer for a local Mem or the person's own server (whose label names the computer). None when
 * the frame doesn't say where, so the count never sends the person to the wrong place.
 */
/**
 * The switch's line while it is on. D730: a Local Bridge names the picked place; D801: what
 * turning it off reaches is Mem's own word (`revoke`): the server ends this computer's connection
 * (nmem 0.10.127), or only this computer stops (0.10.126). Before Mem has said, the place alone.
 */
export function peersOnNote(b: Pick<BridgeView, "backend" | "space" | "revoke"> | undefined): string {
  if (b?.backend !== "local" || !b.space?.label) return t("peers.switch.on");
  const k = b.revoke === "server" ? "peers.switch.on.local.server" : b.revoke === "device" ? "peers.switch.on.local" : "peers.switch.on.local.place";
  return t(k, b.space.label);
}

function memOpen(b: BridgeView | undefined): { how: "app" | "site"; href?: string; label: string } | undefined {
  // D691 (issue #277): a Mem of the person's own opens its own page (its host from api_url);
  // with no page to open, the row is left out rather than naming the home computer.
  if (b?.where === "server") return b.server?.page ? { how: "site", href: b.server.page, label: t("mem.all.open") } : undefined;
  const how = memOpenTarget(b);
  if (!how) return undefined;
  return how === "site" ? { how, href: MEM_CLOUD_APP, label: t("mem.all.open") } : { how, label: t("mem.all.open") };
}

/**
 * mem-polish-1207: the one way into the person's own Nowledge Mem, wherever it lives (D669 (#4),
 * D691): Cloud's app in a new tab, a server of their own at its page, the app on the home opened by
 * the home. Nothing when the frame doesn't say where, so it never opens the wrong place.
 */
export function MemOpenBtn({ label, kind = "text" }: { label?: string; kind?: "text" | "secondary" }) {
  const go = memOpen(A.bridge);
  if (!go) return null;
  const words = label ?? go.label;
  return go.how === "site" ? <LinkBtn kind={kind} size="sm" href={go.href ?? MEM_CLOUD_APP} label={words} /> : <Btn kind={kind} size="sm" label={words} about="Nowledge Mem" onClick={() => A.openBridgeMem()} />;
}


/**
 * The partner's own notebook, the blue one it always carries (its clay art), drawn in the same
 * clay: the cover on a darker ledge, the pages' edge, the strap and its clasp, a highlight along
 * the top. Memory's mark in Settings (D257): literal, not a new metaphor. Colours: --notebook-*.
 */
export function Notebook({ size }: { size: number }) {
  return (
    <svg class="notebook" viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
      <rect x="8.5" y="7.5" width="23" height="28" rx="5.5" fill="var(--notebook-ledge)" />
      <rect x="8.5" y="5" width="23" height="28" rx="5.5" fill="var(--notebook-cover)" />
      <rect x="27" y="7.5" width="3.2" height="23" rx="1.6" fill="var(--notebook-pages)" />
      <path d="M12 8.6c3.2-.9 8.2-1 12.4-.5" fill="none" stroke="var(--notebook-shine)" stroke-width="1.7" stroke-linecap="round" />
      <rect x="21.5" y="16.2" width="11" height="6.2" rx="3.1" fill="var(--notebook-strap)" />
      <circle cx="24.6" cy="19.3" r="1.75" fill="var(--notebook-clasp)" />
    </svg>
  );
}

/** D229: the detail behind a quiet disclosure: the main line stays in plain words. */
export function MemMore({ label, text }: { label: string; text: string | string[] }) {
  return (
    <details class="mem-more">
      <summary>{label}</summary>
      {typeof text === "string" ? <small>{text}</small> : text.map((x, i) => <small key={i} class="line">{x}</small>)}
    </details>
  );
}

/** D229: a failed install or update: one plain sentence, whether the old copy still works, the installer's words behind 细节. */
function MemFailed({ detail, kept, install }: { detail: string; kept?: boolean; install: boolean }) {
  return (
    <>
      <small class="mem-why">
        {install ? t("bridge.mem.install.failed") : t("bridge.mem.update.failed")}
        {kept ? ` ${t("bridge.mem.kept")}` : ""}
      </small>
      <MemMore label={t("bridge.mem.more")} text={detail} />
    </>
  );
}

// ---------- 记忆 / Memory (D295: on the settings grid) ----------

/** What it noted in the last 7 days. */
const weekCount = (noted: { at: string }[]) => groupNoted(noted).filter((g) => g.when !== "earlier").reduce((n, g) => n + g.items.length, 0);

/** 1284 → "1,284". */
const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

const NotebookTile = () => (
  <Tile>
    <Notebook size={40} />
  </Tile>
);

/** A noted line's mark: a small accent clay pebble on its ledge. */
const PebbleTile = () => (
  <Tile>
    <span class="mem-dot" />
  </Tile>
);

/** Nowledge Mem's own mark, its app icon (D314; it replaced the letter N); faded while it isn't set up. */
const MemTile = ({ faded }: { faded?: boolean }) => <BrandTile name="nowledge_mem" faded={faded} />;

// D314: Claude (the app) is Anthropic's starburst and ChatGPT OpenAI's knot, the same marks as the coins.
const TOOL_COINS: Record<string, string> = { "Claude Code": "claude-code", Claude: "claude-code", Codex: "codex", ChatGPT: "codex", pi: "pi", Antigravity: "antigravity" }; // D555: Antigravity has its own row

/** Another AI tool's mark: its clay coin when Ducter has one, else its own mark on a white clay tile (D314), else its first letter on a sunken pebble. */
const ToolTile = ({ from }: { from: string }) => {
  const h = TOOL_COINS[from];
  const b = toolBrand(from);
  if (!h && b) return <BrandTile name={b} />;
  return <Tile>{h ? <Coin harness={h} size={36} /> : <span class="mem-tool-letter">{[...from][0]?.toUpperCase()}</span>}</Tile>;
};

/**
 * Another agent's tile in 最近 and 不再听的: its tool's coin or mark by its name or the tool it runs in,
 * else the generic clay token every agent without a coin of its own wears (coin.tsx; D865:
 * clay beside clay, never a drawn line glyph among the coins).
 */
const PeerTile = ({ agent, host }: { agent: string; host?: string }) =>
  agent || host ? (
    <ToolTile from={agent ? peerTool(agent) : host!} />
  ) : (
    <Tile>
      <Coin harness="" size={36} />
    </Tile>
  );

/** The first group: the partner remembers you, what's new this week, the switch; the week's check (D304) one tap away. */
function MemHead() {
  const s = A.settings!;
  const n = weekCount(A.mem?.noted ?? []);
  const on = s.memory;
  // D348: held off by how the home was started (DUCTER_MEMORY=off): the switch shows, still, and says why.
  const pinned = !on && !!s.memoryPinned;
  return (
    <Group class="mem-g" label={t("settings.tab.memory")}>
      <GHead tile={<NotebookTile />} name={t("mem.hero.on")} line={!on ? t("mem.off.line") : n ? t("mem.week.count", String(n)) : undefined} tone={on && n ? "done" : undefined}>
        <Switch label={t("partner.memory.switch")} on={on} disabled={pinned} onChange={(memory) => A.setSettings({ memory })} />
      </GHead>
      <GFoot note={on ? t("mem.switch.note") : pinned ? t("mem.pinned") : t("partner.memory.off")}>{on && n > 0 && <Btn kind="text" size="sm" chev label={t("mem.head.check")} onClick={() => A.openLearned()} />}</GFoot>
    </Group>
  );
}

type Noted = NonNullable<typeof A.mem>["noted"][number];

/** A memory's row, tapped open in place: where it came from and when, 改 (its words, written to Mem), 忘掉 (asks). */
/** D582: a list with no tool's row (`bare`) has no tile column: its titles sit on the text edge. */
const bareList = (ms: MemItem[]) => !ms.some((m) => m.by === "tool" && m.from);

/** D710: the pair behind a corrected memory's quiet fact: what it said, who wrote it and when. */
export function PastPair({ past }: { past: NonNullable<MemItem["past"]> }) {
  const src = past.by ? bySource({ by: past.by, ...(past.from ? { from: past.from } : {}) }) : undefined;
  return (
    <span class="mem-past-pair">
      <small dir="auto">{t("mem.past.was", past.title)}</small>
      <Facts items={[src && <small>{t(src.key, ...src.args)}</small>, past.at && <small>{calDay(A.L, past.at)}</small>]} class="mem-past-who" />
    </span>
  );
}

function MemRow({ m, open, onOpen, bare }: { m: MemItem; open: boolean; onOpen: (id: string) => void; bare?: boolean }) {
  const [mode, setMode] = useState<"" | "fix" | "ask">("");
  const [words, setWords] = useState(m.title);
  const src = bySource(m);
  const busy = A.memBusy?.id === m.id ? A.memBusy : undefined;
  const failed = A.memFailed?.id === m.id ? A.memFailed : undefined;
  // D652: a refusal's one line, in the failed ink: which change, why in D590's words, and the
  // one way through that this state has (the head's own action, or trying again).
  // D764 (#354): a leftover copy is said on its own (the memory itself may already be right).
  const failLine = failed && (failed.why === "copy_left" ? t("mem.done.why.copy_left") : t(`mem.done.failed.${failed.op}`, t(`mem.done.why.${failed.why}`)));
  // D459: a row speaks only when it differs (D399): what the person told it is said once in the
  // section's note; only another tool's row carries a mark (its coin), never a dot on every row.
  const tile = m.by === "tool" && m.from ? <ToolTile from={m.from} /> : bare ? null : <span class="g-tile" aria-hidden="true" />;
  if (open && mode === "ask" && !busy)
    return <GConfirm ask={t("mem.item.forget.ask", m.title)} keep={t("mem.forget.keep")} go={t("partner.memory.forget")} about={m.title} onKeep={() => setMode("")} onGo={() => (A.memForget(m.id, m.title), setMode(""))} />;
  if (open && mode === "fix" && !busy) {
    const save = () => words.trim() && (A.memFix(m.id, words, m.kind), setMode(""));
    return (
      <GBlock>
        <input class="mem-fix" dir="auto" value={words} aria-label={t("learned.fix")} onInput={(e) => setWords((e.target as HTMLInputElement).value)} onKeyDown={(e) => (e.key === "Enter" ? save() : e.key === "Escape" && (setWords(m.title), setMode("")))} ref={(el) => el?.focus()} />
        <span class="g-acts">
          <Btn kind="text" size="sm" label={t("learned.cancel")} onClick={() => (setWords(m.title), setMode(""))} />
          <Btn kind="secondary" size="sm" label={t("learned.save")} disabled={!words.trim()} onClick={save} />
        </span>
      </GBlock>
    );
  }
  return (
    <>
      <button type="button" class={`chat-row${tile ? " tiled" : ""} mem-item${open ? " open" : ""}`} aria-expanded={open} onClick={() => onOpen(open ? "" : m.id)}>
        {tile}
        <span class="grow">
          <b dir="auto">{m.title}</b>
          {m.by !== "said" && <small>{t(src.key, ...src.args)}</small>}
          {/* D710: a corrected memory says so, quietly, with the day Mem recorded the correction. */}
          {m.past && <small class="mem-past-mark" dir="auto">{t("mem.past.fixed", calDay(A.L, m.past.fixedAt))}</small>}
        </span>
        {m.at && <span class="g-state">{ago(A.L, m.at)}</span>}
      </button>
      {/* D710: opened, the pair behind the fact: what it said before, who wrote the original and when. */}
      {open && m.past && !busy && <div class="chat-foot mem-item-past"><PastPair past={m.past} /></div>}
      {open && failed && (
        <div class="chat-foot mem-item-acts">
          <small class="grow mem-failed" role="alert">{failLine}</small>
        </div>
      )}
      {open && busy && (
        <div class="chat-foot mem-item-acts" aria-busy="true">
          <small class="grow mem-wait" role="status">
            <span class="spin sm" aria-hidden="true" /> {t("mem.done.wait")}
          </small>
        </div>
      )}
      {open && !busy && (
        <div class="chat-foot mem-item-acts">
          <small class="grow">{t("mem.item.wrong")}</small>
          <span class="g-acts">
            <Btn kind="text" size="sm" label={t("learned.fix")} about={m.title} onClick={() => (setMode("fix"), setWords(m.title))} />
            <DangerButton quiet label={t("partner.memory.forget")} about={m.title} onClick={() => setMode("ask")} />
          </span>
        </div>
      )}
    </>
  );
}

/** Search what it remembers: the words go to Mem a moment after the last key. */
function MemFind() {
  const [q, setQ] = useState(A.memQuery);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  const ask = (v: string) => {
    setQ(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => A.memFind(v), 350);
  };
  return (
    <label class="mem-find">
      <span class="sr-only">{t("mem.find.label")}</span>
      <SearchMark />
      <input type="search" dir="auto" enterKeyHint="search" autoComplete="off" spellcheck={false} placeholder={t("mem.find.placeholder")} aria-label={t("mem.find.label")} value={q} onInput={(e) => ask((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === "Enter" && (clearTimeout(timer.current), A.memFind(q))} />
      {q && <Btn kind="text" size="sm" label={t("mem.find.clear")} onClick={() => (setQ(""), clearTimeout(timer.current), A.memFind(""))} />}
    </label>
  );
}

/** A drawn magnifier (never a font's glyph). */
const SearchMark = () => (
  <svg class="mem-find-mark" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
    <circle cx="7" cy="7" r="4.6" />
    <path d="m10.6 10.6 3.2 3.2" />
  </svg>
);

/**
 * D321: what it knows about the person, by Mem's own kinds, each row correctable in place; a search
 * above them. Before Mem's glance arrives, the lines it noted in the conversation stand in.
 */
function MemAbout() {
  const [open, setOpen] = useState(A.memFocus);
  // D617: a task's recalled line lands here on one memory (Settings › 记忆, no per-memory deep link).
  useEffect(() => {
    if (!A.memFocus) return;
    setOpen(A.memFocus);
    A.memFocus = "";
  }, [A.memFocus]);
  const name = A.settings!.name;
  const g = A.mem?.glance;
  const found = A.memQuery ? A.memFound : undefined;
  const noted = A.mem?.noted ?? [];
  const asItems = (ns: Noted[]): MemItem[] => ns.filter((n) => n.memoryId).map((n) => ({ id: n.memoryId!, title: n.title, kind: "other", by: "said", at: n.at }));
  const items = g ? g.about : asItems(noted);
  const groups = aboutGroups(items);
  // D646: only a state where Mem can't be read is said here; a setup step keeps its own steps.
  const sv = memStateView(A.mem, A.bridge, homeOf(A.bridge), failedWhy(A.bridge?.detail));
  const down = sv && (sv.state === "unreachable" || sv.state === "signed_out") ? sv : undefined;
  return (
    <section class="set mem-sec">
      <h3>{t("mem.about.title")}</h3>
      <p class="g-note">{t("mem.about.note")}</p>
      {/* D444: what it knows, said back in its own words: the question goes to the conversation. */}
      {groups.length > 0 && !A.memQuery && (
        <div class="mem-ask">
          <Btn kind="text" size="sm" chev label={t("mem.about.ask")} onClick={() => A.askAboutMe(t("mem.about.ask.words"))} />
        </div>
      )}
      {(groups.length > 0 || !!A.memQuery) && <MemFind />}
      {A.memQuery ? (
        <Group class={`mem-g${found?.ok && bareList(found.items) ? " bare" : ""}`} label={t("mem.find.title")}>
          {!found ? (
            <GRow title={t("mem.find.title")} line="…" />
          ) : !found.ok ? (
            <GRow tile={<PebbleTile />} title={t("mem.find.failed")} />
          ) : !found.items.length ? (
            <GRow tile={<PebbleTile />} title={t("mem.find.none", A.memQuery)} />
          ) : (
            found.items.map((m) => <MemRow key={m.id} m={m} open={open === m.id} onOpen={setOpen} bare={bareList(found.items)} />)
          )}
        </Group>
      ) : !groups.length ? (
        // D646: with Mem out of reach or signed out and nothing cached, the head says Mem is out of
        // reach (D590's line), never 「我还不太了解你」: an empty page must not read as forgetting.
        // Batch D: a connected Mem already says it in the pane's head (say.memory.empty); the empty
        // card is for a Mem that isn't connected, so one page no longer says "nothing" three times.
        down ? (
          <Group class="mem-g" label={t("mem.about.title")}>
            <GRow tile={<PebbleTile />} title={t(down.title.key, ...down.title.args)} line={t(down.line.key, ...down.line.args)} />
          </Group>
        ) : A.mem?.state === "connected" ? null : (
          <Group class="mem-g" label={t("mem.about.title")}>
            {/* D675's leftovers: an empty page is not an ask: the partner's calm figure, never the noted line's pebble. */}
            <GRow tile={<Avatar size={40} state="idle" still />} title={t("mem.about.empty")} line={t("mem.hero.empty.body")} />
          </Group>
        )
      ) : (
        // D582: a kind is titled above its card, as every group (and the Mac); never a caption inside it.
        groups.map((gr) => (
          <Fragment key={gr.kind}>
            {!(groups.length === 1 && gr.kind === "other") && <h3 class="mem-kind">{t(`mem.kind.${gr.kind}`)}</h3>}
            <Group class={`mem-g${bareList(gr.items) ? " bare" : ""}`} label={t(`mem.kind.${gr.kind}`)}>
              {gr.items.map((m) => <MemRow key={m.id} m={m} open={open === m.id} onOpen={setOpen} bare={bareList(gr.items)} />)}
            </Group>
          </Fragment>
        ))
      )}
      {/* D459: a forget or a fix is answered once, in the partner's word, under what it changed. */}
      <Said k="mem-about" />
    </section>
  );
}

/** D465: an answer's words. */
const ANSWER_KEY: Record<MemCheckAnswer, string> = { newer: "mem.check.newer", older: "mem.check.older", both: "mem.check.both", use: "mem.check.use", not: "mem.check.not" };

const aboutOf = (it: MemCheckItem) => it.title ?? it.pair?.map((p) => p.title).join(" / ") ?? "";

/**
 * D569: the suggestion, said, then the answers: the suggested one first as the secondary clay, the
 * others quiet text buttons (the group's one primary is Take the suggestions). The partner's reason
 * when it judged; else Mem's own suggestion, named as Mem's.
 */
function CheckAnswers({ it }: { it: MemCheckItem }) {
  const about = aboutOf(it);
  return (
    <>
      {it.suggest && (
        <span class="mem-check-advice">
          <b>{t(it.why ? "mem.check.mine" : "mem.check.mems", t(ANSWER_KEY[it.suggest]))}</b>
          {it.why && <small dir="auto">{it.why}</small>}
        </span>
      )}
      <span class="g-acts mem-check-acts">
        {[...it.answers].sort((x, y) => Number(y === it.suggest) - Number(x === it.suggest)).map((a) => (
          <Btn key={a} kind={a === it.suggest ? "secondary" : "text"} size="sm" label={t(ANSWER_KEY[a])} about={about} onClick={() => (A.memSettle(it.id, a), say("mem-check", t(`said.mem.check.${a}`)))} />
        ))}
      </span>
    </>
  );
}

/** D465: two memories that disagree: both titles, earlier first. D961 (#631): the partner
 *  read both first, so the card says what differs, under its heading. */
function CheckContra({ it }: { it: MemCheckItem }) {
  const pair = it.pair ?? [];
  return (
    <GBlock>
      <b class="mem-check-q">{t("mem.check.contra")}</b>
      {it.differs && <small class="mem-check-body" dir="auto">{it.differs}</small>}
      <ol class="mem-pair">
        {pair.map((p, i) => (
          <li key={i}>
            <small class="mem-pair-when">{t(i ? "mem.check.later" : "mem.check.earlier")}</small>
            <span dir="auto">{p.title}</span>
          </li>
        ))}
      </ol>
      {A.memSettleFailed === it.id && <small class="mem-why">{t("mem.check.failed")}</small>}
      <CheckAnswers it={it} />
    </GBlock>
  );
}

/** D465: a rule Mem learned from how the person works, still a draft: its words, use it or not. */
function CheckRule({ it }: { it: MemCheckItem }) {
  return (
    <GBlock>
      <small class="mem-check-cap">{t("mem.check.rule")}</small>
      <b class="mem-check-q" dir="auto">{it.title}</b>
      {it.body && <small class="mem-check-body" dir="auto">{it.body}</small>}
      {A.memSettleFailed === it.id && <small class="mem-why">{t("mem.check.failed")}</small>}
      <CheckAnswers it={it} />
    </GBlock>
  );
}

/** D569: every ask with a suggestion, answered as suggested, one Mem answer each; said once. */
export function takeSuggestions(asks: MemCheckItem[]) {
  const todo = asks.filter((it) => it.suggest && it.answers.includes(it.suggest));
  for (const it of todo) A.memSettle(it.id, it.suggest!);
  if (todo.length) say("mem-check", todo.length === 1 ? t("said.mem.check.all.one") : t("said.mem.check.all", todo.length));
}

/**
 * D465, D569: what Nowledge Mem couldn't settle by itself (two memories that disagree, a rule it
 * learned) is its own bookkeeping, never a needs-you: one quiet row, 「Nowledge Mem 有 n 处拿不定」
 * with 看看; open, each ask with the partner's suggestion as its default and its reason, every answer
 * still one tap, and Take the suggestions for all of them. The rest stays in Mem, said once, never
 * counted. Nothing waiting: no section at all.
 */
function MemCheckSec() {
  const [open, setOpen] = useState(false);
  const c = A.mem?.check;
  if (!c || (!c.asks.length && !c.more)) return null;
  const n = c.asks.length;
  const suggested = c.asks.filter((it) => it.suggest).length;
  return (
    <section class="set mem-sec mem-check-sec">
      <Group class="mem-g" label={t("mem.check.title")}>
        {n > 0 ? (
          <GRow cls="act-under" tile={<PebbleTile />} title={keepClauses(n === 1 ? t("mem.check.unsure.one") : t("mem.check.unsure", n))} line={t("mem.check.line")}>
            <Btn kind="text" size="sm" chev expanded={open} label={t(open ? "mem.check.fold" : "mem.check.look")} about={t("mem.check.title")} onClick={() => setOpen(!open)} />
          </GRow>
        ) : (
          <GRow tile={<PebbleTile />} title={t("mem.check.clear")} />
        )}
        {open && n > 0 && suggested > 0 && (
          <GBlock>
            <span class="g-acts mem-check-all">
              <Btn kind="primary" size="sm" label={t("mem.check.take")} about={t("mem.check.title")} onClick={() => (takeSuggestions(c.asks), setOpen(false))} />
            </span>
          </GBlock>
        )}
        {open && c.asks.map((it) => (it.kind === "rule" ? <CheckRule key={it.id} it={it} /> : <CheckContra key={it.id} it={it} />))}
        {(open || n === 0) && c.more && (
          <GFoot note={t("mem.check.more")}>
            {/* D669 (#4): the way to Mem's own queue goes where Mem lives, like the count's. */}
            <MemOpenBtn />
          </GFoot>
        )}
      </Group>
      <Said k="mem-check" />
    </section>
  );
}

/** D465: the rules on in Nowledge Mem, read by every connected AI tool at a new conversation; each one tap to turn off. */
function MemRules() {
  const [asking, setAsking] = useState("");
  const rules = A.mem?.check?.rules ?? [];
  if (!rules.length) return null;
  const name = A.settings!.name;
  return (
    <section class="set mem-sec">
      <h3>{t("mem.rules.title")}</h3>
      <Group class="mem-g bare" label={t("mem.rules.title")}>
        {rules.map((r) =>
          asking === r.id ? (
            <GConfirm key={r.id} ask={t("mem.rules.off.ask", r.title)} keep={t("mem.forget.keep")} go={t("mem.rules.off")} about={r.title} onKeep={() => setAsking("")} onGo={() => (setAsking(""), A.memSettle(r.id, "not"), say("mem-rules", t("said.mem.rules.off", r.title)))} />
          ) : (
            <GRow key={r.id} title={r.title} line={r.body}>
              <Btn kind="text" size="sm" label={t("mem.rules.off")} about={r.title} onClick={() => setAsking(r.id)} />
            </GRow>
          ),
        )}
        <GFoot note={t("mem.rules.note")} />
      </Group>
      <Said k="mem-rules" />
    </section>
  );
}

/** D321: the person's other AI tools on the same Mem: who, and how many working notes this week; never their titles. */
function MemTools() {
  const tools = A.mem?.glance?.tools ?? [];
  if (!tools.length) return null;
  return (
    <section class="set mem-sec">
      <h3>{t("mem.tools.title")}</h3>
      <Group class="mem-g" label={t("mem.tools.title")}>
        {tools.map((x) => (
          <GRow key={x.from} tile={<ToolTile from={x.from} />} title={x.from} line={t(x.more ? "mem.tools.more" : "mem.tools.count", String(x.count))} />
        ))}
        <GFoot note={t("mem.tools.note", A.settings!.name)} />
      </Group>
    </section>
  );
}

/** Where the memories are kept, in the person's words. */
function memWhere(b: BridgeView | undefined): string {
  const home = homeOf(b);
  if (b?.where === "cloud") return t("mem.app.kept.cloud");
  if (b?.where === "server") return t("mem.app.kept.server");
  if (b?.where === "local" || b?.state === "local_mem") return t("mem.app.kept.local", home);
  return home ? t("mem.app.where", home) : "";
}

/** The literal facts for support, behind 详情. */
function MemFacts({ b }: { b: BridgeView }) {
  const rows: [string, string | undefined][] = [
    ["mem.details.home", homeOf(b)],
    ["mem.details.version", b.version],
    ["mem.details.identity", b.identity],
    ["mem.details.space", b.space?.label],
    ["mem.details.spaceid", b.space?.id],
    // D730 (issue 284): the configured endpoint behind 详情, for a self-hosted server.
    ["mem.details.transport", b.where === "server" ? b.transport : undefined],
    ["mem.details.code", b.code],
  ];
  return (
    <dl class="mem-facts">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{t(k)}</dt>
            <dd class="mono">{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/** A drawn arrow up: a newer Mem (never a font's arrow). */
const UpMark = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M8 13V3.5M4 7.5 8 3.5l4 4" />
  </svg>
);

/** The one thing about Mem's own version worth saying, as a row. */
function MemUpdateRow({ u, b }: { u: MemUpdate; b: BridgeView }) {
  const home = homeOf(b);
  const retry = (def: string) => ("detail" in u && u.detail ? t("bridge.retry") : def);
  let title = "";
  let line = "";
  let go: preact.ComponentChildren = null;
  if (u.kind === "updating") title = u.move ? t("bridge.mem.moving", home) : t("bridge.mem.updating", home);
  else if (u.kind === "done") title = t(`bridge.mem.done.${u.done}`, home);
  else if (u.kind === "needed") {
    title = t("mem.update.needed");
    line = u.canRun ? t(u.move ? "bridge.mem.update.move" : "bridge.mem.update", home, u.version ?? "", MEM_MIN) : u.app ? t("bridge.update", home) : t("bridge.mem.update.other", home, u.version ?? "", MEM_MIN);
    if (u.canRun) go = <Btn kind="primary" size="sm" label={retry(t("bridge.mem.update.go"))} about={home} onClick={() => A.installBridgeMem()} />;
  } else if (u.kind === "move") {
    title = t("bridge.mem.upkeep.move", home);
    line = t("bridge.mem.upkeep.move.how");
    go = <Btn kind="secondary" size="sm" label={retry(t("bridge.mem.upkeep.move.go"))} about={home} onClick={() => A.installBridgeMem()} />;
  } else {
    title = u.newer ? t("mem.update.newer", u.newer) : t("mem.update.newer.any");
    line = u.kind === "app" ? t("mem.update.app.body", home) : u.version ? t("mem.update.newer.body", home, u.version) : t("mem.update.newer.body.any");
    // mem-pane: a newer version is a choice, not a fix: secondary, as an agent plugin's 更新 beside it.
    if (u.kind === "newer") go = <Btn kind="secondary" size="sm" label={retry(t("bridge.mem.update.go"))} about={home} onClick={() => A.installBridgeMem()} />;
  }
  return (
    <>
      <GRow tile={<Tile>{u.kind === "done" ? <span class="mem-glyph done"><Check /></span> : <span class="mem-glyph"><UpMark /></span>}</Tile>} title={title} line={line}>
        {go}
      </GRow>
      {"detail" in u && u.detail && (
        <GBlock>
          <MemFailed detail={u.detail} kept={"kept" in u ? u.kept : undefined} install={false} />
        </GBlock>
      )}
    </>
  );
}

/** The agents as words: "Claude Code 和 Codex" / "Claude Code and Codex". */
const agentWords = (ids: string[]) => {
  const names = ids.map(harnessName);
  return names.length <= 1 ? (names[0] ?? "") : t("wmem.and", names.slice(0, -1).join(t("wmem.comma")), names.at(-1)!);
};

/**
 * D554: an agent on the home without Mem's plugin is an offer under the setup, never Mem itself in
 * the failed ink: 接上 runs Mem's own command for it (busy while it runs). D664: Mem's own trouble
 * (signed out, out of reach, too old) is a step of the setup, with that step's one action.
 */
function MemPluginOffer() {
  const homeDv = A.devices?.find((d) => d.home);
  const h = memHealthLook(A.mem?.health, A.bridge, homeDv?.harnesses ?? []);
  const p = h.look === "ok" ? h.plugin : undefined;
  if (!p) return null;
  const who = agentWords(p.agents);
  return (
    <GRow title={t("mem.health.plugin", who)} line={p.busy ? t("mem.health.plugin.busy", who) : keepClauses(t(p.agents.length === 1 ? "mem.health.plugin.why.one" : "mem.health.plugin.why"))}>
      {p.busy ? <Btn kind="secondary" size="sm" busy label={t("mem.health.plugin.going")} about={spoken(A.L, who, "Nowledge Mem")} onClick={() => {}} /> : homeDv && <Btn kind="secondary" size="sm" label={t("mem.health.plugin.go")} about={spoken(A.L, who, "Nowledge Mem")} onClick={() => p.agents.forEach((a) => A.installMem(homeDv.id, a))} />}
    </GRow>
  );
}

/**
 * Nowledge Mem itself (D664: the one setup group): its steps until all are done, then one calm line;
 * where it's kept and its name there while the steps are folded (open, the steps say them), how much
 * it holds, the one update worth a tap, the raw facts behind 详情.
 */
/** D773: whether Memory's head names an agent plugin's update as a need: then its row leads. */
export const memPluginPending = () => needsOf("memory").some((n) => n.row);

function MemLink({ b }: { b: BridgeView | undefined }) {
  const [more, setMore] = useState(false);
  const mem = A.mem;
  const u = memUpdate(b);
  const row = memUpdateRow(b);
  const where = memWhere(b);
  const open = memOpen(b);
  const lead = memPluginPending();
  return (
    <MemSetup
      after={(stepsShown) => (
        <>
          {/* D773: the update the page's head names, first in the group, right under it. */}
          {lead && <MemPluginRows />}
          {/* mem-pane: Mem's own update sits with the other things to do, before the facts (it sat under eight rows). */}
          {row && b && <MemUpdateRow u={row} b={b} />}
          <MemPluginOffer />
          {!stepsShown && where && <GRow title={t("mem.app.kept.title")} line={where} />}
          {!stepsShown && mem?.keptUnder && <GRow title={t("mem.app.name.title")} line={t("mem.app.name.line", mem.keptUnder)} />}
          {/* D582: the way to Mem goes under the count on a phone (it squeezed the count to four lines). */}
          <GRow cls="act-under" title={mem?.glance?.total ? t("mem.all.count", thousands(mem.glance.total)) : t("mem.all.note")}>
            {/* D669 (#4): the way to Mem goes where the memories live: the site for Cloud, the app on its computer otherwise. */}
            {open?.how === "site" ? (
              <LinkBtn kind="text" size="sm" href={open.href ?? MEM_CLOUD_APP} label={open.label} />
            ) : open ? (
              <Btn kind="text" size="sm" label={open.label} about="Nowledge Mem" onClick={() => A.openBridgeMem()} />
            ) : null}
          </GRow>
          <MemFilesRow />
          <MemTalkRow />
          <MemTodayRow />
          {/* D459: one story with Agent messaging: the same Mem is how the person's other agents reach it. */}
          {peersPageShown() && (
            <GRow cls="act-under" title={t("mem.peers.row")}>
              <Btn kind="text" size="sm" chev label={t("mem.peers.go")} onClick={() => A.openSettings("peers")} />
            </GRow>
          )}
          {/* D664: an update Mem needs before it works is the setup's first step, not a row here. */}
          {/* D466: an agent's Nowledge Mem with a newer version out, or in more than once: one row each, asked in place. */}
          {!lead && <MemPluginRows />}
          {more && b && (
            <GBlock>
              <MemFacts b={b} />
            </GBlock>
          )}
        </>
      )}
      foot={
        <GFoot note={b?.version ? t("mem.app.version", b.version) : ""}>
          <Btn kind="text" size="sm" chev label={t("mem.details")} about="Nowledge Mem" expanded={more} onClick={() => setMore(!more)} />
        </GFoot>
      }
    />
  );
}

/** The row's line about a file that isn't in Mem: it waits, it waited 30 days and never went (D1264), or why it wasn't taken. */
export function fileLine(tr: MemFileTrouble): string {
  const names = tr.names?.length ? tr.names : [tr.name];
  if (!tr.state) return t("memfile.trouble", tr.name, keepWhy(tr.why));
  if (names.length === 1) return t(`memfile.${tr.state}`, t("memfile.name", names[0]!));
  return t(`memfile.${tr.state}.many`, t("memfile.name", names[0]!), names.length - 1);
}

/**
 * D566: 做好的文件也存进 Nowledge Mem / Also keep files I make in Nowledge Mem (off by default): a
 * finished task's reports and documents go to Mem's 「Ducter」 folder by themselves. The last one
 * that didn't go says so here once, in Mem's words, until the next one is kept.
 */
function MemFilesRow() {
  const s = A.settings!;
  const tr = A.mem?.fileTrouble;
  const on = !!s.memFiles;
  return (
    <>
      <GRow cls={tr && on && tr.state !== "waits" ? "mem-files bad" : "mem-files"} title={t("memfile.row")} line={tr && on ? fileLine(tr) : t("memfile.row.line")}>
        <Switch label={t("memfile.row")} on={on} onChange={(v) => (A.setSettings({ memFiles: v }), say("memfiles", t(v ? "said.memfiles.on" : "said.memfiles.off")))} />
      </GRow>
      <Said k="memfiles" />
      <MemFilesPlaceRow />
    </>
  );
}

/**
 * D822: 让你别的 AI 也能找到我们聊过的 / Let your other AI tools find what we talk about (off by
 * default): each closed part's summary goes to the person's Mem, from now on. Its line says what goes
 * and what stays; the partner's word after a change says what happens to what is already there.
 */
export function MemTalkRow() {
  const s = A.settings!;
  const on = !!s.memTalk;
  return (
    <>
      <GRow cls="mem-talk" title={t("memtalk.row")} line={t("memtalk.row.line")}>
        <Switch label={t("memtalk.row")} on={on} onChange={(v) => (A.setSettings({ memTalk: v }), say("memtalk", t(v ? "said.memtalk.on" : "said.memtalk.off")))} />
      </GRow>
      <Said k="memtalk" />
    </>
  );
}

/**
 * D905: 让你别的 AI 知道我手上在忙什么 / Let your other AI tools know what I'm working on
 * (off by default): a few lines in the person's Working Memory, task names only. An nmem without
 * `working-memory patch` holds the switch off and its line says to update Nowledge Mem.
 */
export function MemTodayRow() {
  const s = A.settings!;
  const on = !!s.memToday;
  const cant = A.mem?.today?.cant === "old_nmem" && !on;
  return (
    <>
      <GRow cls="mem-today" title={t("memtoday.row")} line={t(cant ? "memtoday.cant" : "memtoday.row.line")}>
        <Switch label={t("memtoday.row")} on={on} disabled={cant} onChange={(v) => (A.setSettings({ memToday: v }), say("memtoday", t(v ? "said.memtoday.on" : "said.memtoday.off")))} />
      </GRow>
      <Said k="memtoday" />
    </>
  );
}

/**
 * D803 (D575 (c)): 文件存到哪 / Where files are kept: where files go from now on, by Mem's own name,
 * once a file is in play. 换个地方 / Switch place opens D575's own question under the row (the same
 * sentence and the same two answers as under a file, the current one pressed); a change counts for
 * future saves only and the partner's one line says files already kept stay. Not read: the real state
 * with 再试一次 (a read-only read again).
 */
function MemFilesPlaceRow() {
  const [open, setOpen] = useState(false);
  const p = A.mem?.filesPlace;
  if (!p) return null;
  const look = filesPlaceLook(A.L, p);
  const ask = look.ask;
  const shown = ask && (look.act === "ask" || open);
  const pick = (v: "personal" | "shared") => {
    setOpen(false);
    if (v === ask?.pick) return;
    chooseFilesPlace(v);
    say("memplace", filesPlaceSaid(A.L, v, ask!));
  };
  const answers = ask && (
    <div class="mk-line mem-place-ask" role="group" aria-label={t("memfile.place.row")}>
      {ask.personal && <Btn kind="text" size="sm" class="mk-fix" pressed={ask.pick === "personal"} label={t("memfile.pick.personal")} onClick={() => pick("personal")} />}
      <Btn kind="text" size="sm" class="mk-fix" pressed={ask.pick === "shared"} label={t("memfile.pick.shared", ask.label)} onClick={() => pick("shared")} />
    </div>
  );
  // Not yet answered: the row is the question itself (its sentence as the row's line, the answers
  // under it). Switch place: the question opens as a row of the group's own shape under it, so it
  // keeps the rows' text edge at every width.
  return (
    <>
      {look.act === "ask" ? (
        <div class="chat-row mem-place">
          <span class="grow">
            <b>{t("memfile.place.row")}</b>
            <small>{look.line}</small>
            {answers}
          </span>
        </div>
      ) : (
      <GRow cls="mem-place" title={t("memfile.place.row")} line={look.line}>
        {look.act === "change" && <Btn kind="text" size="sm" chev expanded={open} label={t("memfile.place.change")} onClick={() => setOpen(!open)} />}
        {look.act === "retry" && <Btn kind="text" size="sm" label={t("memfile.retry")} about={t("memfile.place.row")} onClick={() => chooseFilesPlace()} />}
      </GRow>
      )}
      {shown && look.act === "change" && (
        <div class="chat-row mem-place-q">
          <span class="grow">
            <small>{sharedSentence(A.L, ask)}</small>
            {answers}
          </span>
        </div>
      )}
      <Said k="memplace" />
    </>
  );
}

/** What Nowledge Mem is, before its steps (D552). Settings 3: the way to its site is a quiet link under
 *  the words, on their edge, as the sign-in step's 去注册 is: a button beside them left the words a
 *  column of four or five lines on a phone (D855's leftover). */
export function MemWhat({ line }: { line: string }) {
  return (
    <div class="chat-row mem-what">
      <span class="grow">
        <b>{t("mem.app.learn")}</b>
        <small>
          <Kept s={line} />
        </small>
        <LinkBtn kind="text" size="sm" class="flush" href={MEM_SITE} label={t("mem.app.site")} />
      </span>
    </div>
  );
}

/** Memory before Mem is there (D664: the one setup group): what Nowledge Mem is, then its steps. */
function MemFirst({ b }: { b: BridgeView | undefined }) {
  const home = homeOf(b);
  return (
    <MemSetup
      intro={
        /* D552: what Nowledge Mem is, before any step (a fresh user meets the steps cold). D855: its
           button is a short 查看 now, so the shared 12rem rule keeps it beside the line (D583 dropped a long one). */
        <MemWhat line={t("mem.app.what")} />
      }
      after={() => <MemPluginRows />}
      foot={<GFoot note={t("mem.setup.local", home || t("mem.setup.local.here"))} />}
    />
  );
}

export function MemoryPage() {
  const s = A.settings;
  if (!s) return null;
  const b = A.bridge;
  const phase = memPhase(s.memory, A.mem, b);
  if (phase === "off") return <MemHead />;
  if (phase === "closed")
    return (
      <>
        {/* D646, D664: the closed app is the setup's first step, with its one way to open it; what Mem holds waits. */}
        <MemSetup />
        <MemHead />
      </>
    );
  if (phase !== "on") return <MemFirst b={b} />;
  // D563, D664: while a step isn't done, the setup comes first: its fix sits under the line that says it.
  // D773: so does a plugin update the head names as a need: its row leads the group.
  const first = !memSetupNow(false).done || memPluginPending();
  return (
    <>
      {first && <MemLink b={b} />}
      <MemHead />
      <MemAbout />
      <MemCheckSec />
      <MemRules />
      <MemTools />
      {!first && <MemLink b={b} />}
    </>
  );
}

// ---------- 和你的其他 agent 通信 / Talk with your other agents (D332; D295: on the settings grid) ----------

/** Two of the person's agents' coins, overlapping: this page's mark; faded, grey as the Mac's (D374). */
const CoinsTile = ({ faded }: { faded?: boolean }) => (
  <Tile faded={faded}>
    <span class="mem-coins">
      <Coin harness="claude-code" size={24} />
      <Coin harness="codex" size={24} />
    </span>
  </Tile>
);

/** A colleague's agents: the same pair in the generic clay token, since the person doesn't know their
 *  tools (D865; it was a drawn glyph beside the clay coins). The Mac's teamTile. */
const TeamTile = () => (
  <Tile>
    <span class="mem-coins">
      <Coin harness="" size={24} />
      <Coin harness="" size={24} />
    </span>
  </Tile>
);

/** D324: the other home(s) that also answer, in the person's words: its name, or another computer. */
export const otherWhere = (b: BridgeView) => {
  const o = b.others ?? [];
  return o.length > 1 ? t("peers.where.many", o.length) : (o[0]?.home ?? t("peers.where.other"));
};

/** A drawn arrow for the picture (never a font's glyph): left to right, or back. */
const Way = ({ back }: { back?: boolean }) => (
  <svg class={`pp-arrow${back ? " back" : ""}`} viewBox="0 0 120 14" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    {back ? <path d="M118 7H4m6-5-6 5 6 5" /> : <path d="M2 7h114m-6-5 6 5-6 5" />}
  </svg>
);

/**
 * D332, Batch D: the page's picture, literal (D321 (6): no metaphor): the person's own agents'
 * coins and the partner facing each other on the clay ledge. The two ways are not labelled (D53,
 * D43 "shown, not explained"): the head and the switch foot say what they can do.
 */
function PeersPicture() {
  return (
    <figure class="peers-pic" aria-label={t("peers.pic.alt")}>
      <span class="pp-end">
        <span class="mem-coins">
          <Coin harness="claude-code" size={44} />
          <Coin harness="codex" size={44} />
        </span>
      </span>
      <span class="pp-ways">
        <span class="pp-way">
          <Way />
        </span>
        <span class="pp-way">
          <Way back />
        </span>
      </span>
      <span class="pp-end">
        <Avatar size={56} />
      </span>
    </figure>
  );
}

/** Two overlapping rounded sheets, drawn: copy. */
const CopyMark = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
    <rect x="5.5" y="5.5" width="8" height="8" rx="2" />
    <path d="M10.5 3.5v-.5a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" />
  </svg>
);

/**
 * D332: one example exchange, as a tiny conversation: who you say it to, the sentence in your own
 * bubble (a small copy button on it, 复制这句 → 已复制), a small arrow, and what the partner does.
 */
function Exchange({ to, words, then }: { to: string; words: string; then: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div class="ex">
      <small class="ex-to">{to}</small>
      <div class="ex-line">
        <span class="ex-say" dir="auto">{words}</span>
        <button type="button" class={`ex-copy${copied ? " done" : ""}`} aria-label={copied ? t("peers.try.copied") : t("peers.try.copy")} title={copied ? t("peers.try.copied") : t("peers.try.copy")} onClick={() => void copy(words).then((ok) => ok && (setCopied(true), setTimeout(() => setCopied(false), 1600)))}>
          {copied ? <Check /> : <CopyMark />}
        </button>
      </div>
      <svg class="ex-arrow" viewBox="0 0 12 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 1v13m-4-4 4 4 4-4" />
      </svg>
      <div class="ex-then">
        <Avatar size={22} />
        <span dir="auto">{then}</span>
      </div>
    </div>
  );
}

/** "an unnamed agent asked …" starts a line capitalised; names stay as they are. */
const capWho = (s: string) => (/^(an unnamed agent|an agent in |your |one of your own )/.test(s) ? s[0]!.toUpperCase() + s.slice(1) : s);
const peerTool = (agent: string) => (/claude/i.test(agent) ? "Claude Code" : /codex/i.test(agent) ? "Codex" : /\bpi\b/i.test(agent) ? "pi" : agent);
/** Who an agent is (D332): its name, else the tool it runs in, else unnamed (mem-view.ts peerCalled). */
// D418: one of the person's own agents named by its own words reads as theirs; one with no name at all, still theirs.
const whoOf = (h: { agent: string; host?: string; mine?: boolean; role?: string; selfNamed?: boolean }) =>
  h.mine && h.selfNamed && h.agent ? (h.role ? t("peer.yours.role", h.agent, h.role) : t("peer.yours", h.agent)) : h.agent || (h.host ? t("peer.in.host", h.host) : h.mine ? t("peer.own.someone") : t("peer.someone"));

/** D470: where an exchange leads: the task it became or came from, else its message in the conversation. */
function openExchange(x: PeerExchange) {
  A.sheet = null;
  const task = x.outcome.kind === "task" ? x.outcome.taskId : x.taskId;
  if (task) return A.go({ name: "task", id: task });
  A.go({ name: "conv" });
  setTimeout(() => A.jumpTo(x.seq), 350);
}

/** D448: the conversation's exchanges and a task's own (which never show there), in order. */
function peerFeed() {
  if (!A.S.taskPeers.length) return A.S.channel;
  const seen = new Set<number>();
  return [...A.S.channel, ...A.S.taskPeers].filter((e) => !seen.has(e.ev.seq) && (seen.add(e.ev.seq), true)).sort((a, b) => a.ev.seq - b.ev.seq);
}

/** A task's title, clipped (D448, D470). */
function taskTitle(taskId: string | undefined): string {
  const task = taskId ? A.S.tasks.get(taskId) : undefined;
  const s = task ? title(task).trim() : "";
  return s.length > 30 ? s.slice(0, 29) + "…" : s;
}

const clip = (s: string, n = 60) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** D433, D470: each agent the person runs and how it reaches the partner, from what this window holds. */
export const peersReachRows = (): ReachRow[] => reachRows(A.devices ?? [], A.ownAgents, recentHandoffs(peerFeed(), 50), A.bridge?.mailboxes);

/** D470: the partner's sentence at the head of Agent messaging: who and it reach each other now. */
export function peersSay(): string {
  const s = A.settings;
  // Batch D: the resting head is the pane's long name as its lede (Agent 通信 / 和你的其他 agent
  // 通信), so the short title and the long name are not two names one click apart.
  if (!s?.peers) return t("settings.lede.peers");
  const on = peersSwitchOn(s.peers.reach, A.bridge);
  if (!on) return t("say.peers.off");
  if (peersPhase(A.bridge, on) !== "on") return t("settings.lede.peers");
  const split = reachSplit(peersReachRows());
  const { oneWay, notYet } = split;
  // D489: both ways only where Mem said so; an agent whose way back Mem hasn't told is said as what it does.
  // D576: pi (it reads the reply when asked) talks both ways too.
  const both = split.both.filter((r) => standing(r) === "both" || standing(r) === "ask");
  const talk = notYet.filter((r) => standing(r) === "talk");
  const next = split.both.filter((r) => standing(r) === "next");
  const to = split.both.filter((r) => standing(r) === "to");
  const tools = (rs: ReachRow[]) => rs.map((r) => r.tool).join(t("acct.sep"));
  // D489: an agent a step from hearing back (its plugin's update) is said as the step it is, beside the ones that work.
  if (both.length && oneWay.length) return t("say.peers.mixed", tools(both), tools(oneWay));
  if (oneWay.length) return t("say.peers.oneway", tools(oneWay));
  // D560: one whose next session will hear back needs nothing from the person: said once, as what will happen.
  if (both.length && next.length) return t("say.peers.mixed.next", tools(both), tools(next));
  if (next.length) return t("say.peers.next", tools(next));
  if (both.length) return t("say.peers.both", tools(both));
  if (to.length) return t("say.peers.to", tools(to));
  if (talk.length) return t("say.peers.talk", tools(talk));
  // mem-pane: none of them read yet: say so, never that they all need the plugin.
  if (notYet.length && notYet.every((r) => standing(r) === "unknown")) return t("say.peers.unknown");
  if (notYet.length) return t("say.peers.notyet");
  return t("say.peers");
}

/** D470: the agents that reach the partner, for Overview's 也能找我 / Also in. */
export function peersReaching(): string[] {
  const s = A.settings;
  if (!s?.peers || peersPhase(A.bridge, peersSwitchOn(s.peers.reach, A.bridge)) !== "on") return [];
  const { both, oneWay } = reachSplit(peersReachRows());
  return [...both, ...oneWay].map((r) => r.tool);
}

/**
 * D489: 你的 agent / Your agents, one literal row per agent: its coin, its name, what it can do with the
 * partner said as what the person gets (never a diagram), and when it last came. D560: what the row says is
 * Mem's facts now (agentBack): one whose next session will hear back says so and offers nothing; one whose
 * plugin is older than that carries its one button, the plugin's update (while it runs, the row says so).
 * D576: pi's row stands the same way from its plugin (0.8.20+ carries Bridge itself: it reads the reply when
 * asked; older: its update, in its own words). A tool whose plugin carries no Bridge keeps one quiet row.
 */
function AgentRow({ r, unread }: { r: ReachRow; unread?: boolean }) {
  const st = standing(r);
  // D576: pi's update (talk) works the same way as the others' (old), in its own words.
  const fix = st === "old" || st === "talk";
  const updating = fix && !!r.busy;
  const line = unread ? undefined : updating ? t(st === "talk" ? "peers.st.updating.talk" : "peers.st.updating") : t(`peers.st.${st}`);
  const last = r.last && st !== "install" && st !== "unknown" ? t("peers.last", ago(A.L, r.last)) : "";
  const hear = fix && r.update && r.device && !updating;
  return (
    <GRow cls={`agent-row${hear ? " act-under" : ""}`} tile={<ToolTile from={r.tool} />} title={r.tool} line={line}>
      {st === "install" && r.device ? (
        <Btn kind="secondary" size="sm" label={t("peers.try.plugin.go")} about={r.deviceName ?? r.device} onClick={() => A.installMem(r.device!, r.harness)} />
      ) : hear ? (
        <Btn kind="secondary" size="sm" label={t(st === "talk" ? "peers.fix.talk" : "peers.fix.hear")} about={r.tool} onClick={() => A.installMem(r.device!, r.harness)} />
      ) : last ? (
        <small class="g-state">{last}</small>
      ) : null}
    </GRow>
  );
}

/** D489: the agents whose own Mem plugins carry no Bridge, as one quiet row: what Ducter's tasks on them can do. */
function NoBridgeRow({ rows, name }: { rows: ReachRow[]; name: string }) {
  const relay = rows.some((r) => r.can === "relay");
  const k = `peers.st.${relay ? "relay" : "none"}${rows.length > 1 ? "" : ".one"}`;
  return (
    <GRow
      cls="agent-row"
      tile={
        <Tile>
          <span class="mem-coins">
            {rows.map((r) => (
              <Coin key={r.harness} harness={r.harness} size={rows.length > 1 ? 28 : 36} />
            ))}
          </span>
        </Tile>
      }
      title={rows.map((r) => r.tool).join(t("acct.sep"))}
      line={relay ? t("peers.st.relay" + (rows.length > 1 ? "" : ".one")) : t(k)}
    />
  );
}

/**
 * D489: 你的 agent / Your agents: the agents whose Mem plugin carries Bridge, a row each; then the ones
 * whose plugin doesn't, together.
 */
function PeersAgents({ name }: { name: string }) {
  const rows = peersReachRows();
  const bridged = rows.filter((r) => r.can !== "relay" && r.can !== "none");
  const rest = rows.filter((r) => r.can === "relay" || r.can === "none");
  if (!rows.length) return null;
  // settings-mem-r1: while no agent's plugin is read yet, the head says so once; the rows are names.
  const unread = bridged.length > 0 && bridged.every((r) => standing(r) === "unknown");
  return (
    <section class="set mem-sec">
      <h3>{t("peers.agents.title")}</h3>
      <Group class="mem-g peers-agents" label={t("peers.agents.title")}>
        {bridged.map((r) => (
          <AgentRow key={r.harness} r={r} unread={unread} />
        ))}
        {rest.length > 0 && <NoBridgeRow rows={rest} name={name} />}
      </Group>
    </section>
  );
}

/**
 * D494: 你的帮手 / Your helpers, while there are any: each one's name (what the person's agents find it by
 * in Nowledge Mem), what it takes in the person's words, where its address stands, the work on hand and
 * this week's, each its own element; 停下 / Stop (its address closes; work on hand keeps going) and
 * 接着收 / Take work again. Its tile is its first letter on the sunken pebble: no metaphor.
 */
export function PeersHelpers() {
  const hs = A.helpers;
  if (!hs.length) return null;
  const state = (h: (typeof hs)[number]) => (h.state === "stopped" ? "stopped" : h.mem);
  return (
    <section class="set mem-sec">
      <h3>{t("peers.helpers.title")}</h3>
      <Group class="mem-g peers-helpers" label={t("peers.helpers.title")}>
        {hs.map((h) => {
          // D1069: it is an Auto: the Auto's own mark and its card's line, never its brief.
          const k = (A.S.onHand?.keeps ?? []).find((x) => x.address?.name === h.name);
          const beat = k ? keepBeatWords(k) : "";
          return (
          <div key={h.id} class="chat-row tiled helper-row">
            <Tile>{k ? <KeepMark life={k.life} size={40} /> : <span class="mem-tool-letter">{[...h.name][0]?.toUpperCase()}</span>}</Tile>
            <span class="grow">
              <b>{h.name}</b>
              {beat && <small class="helper-about">{beat}</small>}
              <small class={`helper-state ${state(h)}`} title={h.detail}>
                {t(`peers.helper.${state(h)}`)}
              </small>
              {(h.open > 0 || h.week > 0) && (
                <span class="helper-counts">
                  {h.open > 0 && <small>{t("peers.helper.open", h.open)}</small>}
                  {h.week > 0 && <small>{t("peers.helper.week", h.week)}</small>}
                </span>
              )}
            </span>
            {/* D511: a helper is a Keep with an address: its home is the Keep's page; this row only links to it. */}
            {k ? (
              <Btn kind="text" size="sm" label={t("keep.card.open")} about={h.name} onClick={() => ((A.sheet = null), openKeep(k.id))} />
            ) : (
              <Btn kind="text" size="sm" label={t(h.state === "stopped" ? "peers.helper.resume" : "peers.helper.stop")} about={h.name} onClick={() => A.stopHelper(h.id, h.state === "stopped")} />
            )}
          </div>
          );
        })}
        <GFoot note={t("peers.helpers.foot")} />
      </Group>
    </section>
  );
}

/** D470: what came of an exchange, in the partner's words, and the ink it is said in. */
function exLine(x: PeerExchange): { text: string; tone?: "needs" | "bad" } {
  const o = x.outcome;
  const st = "state" in o ? o.state : undefined;
  if (st === "waiting" || st === "back") return { text: t(`peers.ex.${st === "back" ? "back" : "kept"}`) }; // D1265
  if (x.way === "in") {
    switch (o.kind) {
      case "task":
        return { text: t("peers.ex.in.task", taskTitle(o.taskId) || "…") };
      case "replied":
        return { text: t("peers.ex.in.replied", clip(o.words)), ...(o.state === "failed" || o.state === "unconfirmed" ? { tone: "bad" as const } : {}) };
      case "card":
      case "told":
        return { text: t(`peers.ex.in.${o.kind}`), tone: "needs" };
      default:
        return { text: t(`peers.ex.in.${o.kind}`) };
    }
  }
  const head = x.way === "taskasked" ? "peers.ex.task." : "peers.ex.asked.";
  const tt = taskTitle(x.taskId) || "…";
  const args = x.way === "taskasked" ? [tt] : [];
  if (o.kind === "answered") return { text: t(head + "answered", ...args, clip(o.words)) };
  if (o.kind === "notsent" && o.state === "unconfirmed") return { text: t("peers.out.unconfirmed"), tone: "bad" }; // D1265: nobody knows, so never "didn't go"
  if (o.kind === "notsent" && o.state !== "unknown") return { text: t(head + "notsent", ...args), tone: "bad" };
  return { text: t(head + "waiting", ...args) };
}

/** D470: an exchange's right edge: a send that hasn't plainly gone says so, else when. */
function exWhen(x: PeerExchange): { text: string; bad?: boolean } {
  const o = x.outcome;
  const st = o.kind === "replied" ? o.state : o.kind === "notsent" ? o.state : undefined;
  // settings-mem-r1: a question that didn't go says so once, in its line; the edge keeps its time.
  const saidInLine = o.kind === "notsent" && (st === "failed" || st === "unconfirmed") || st === "back";
  if (st && !saidInLine) return { text: t(`peers.out.${st}`), bad: st === "failed" || st === "unconfirmed" };
  return { text: ago(A.L, x.at) };
}

/** D470: one agent's exchanges with the partner, its trust in its head (what it may ask), newest first. */
function PeersThread({ th, p }: { th: Thread; p: PeersSettings }) {
  const trust = trustOf(th, p);
  const line = trust === "trusted" ? t("peers.trust.trusted", TRUSTED_DAILY) : trust === "own" ? t("peers.trust.own") : trust === "team" ? t("peers.trust.team") : t("peers.muted", th.agent);
  const who = capWho(whoOf(th));
  const key = `peer-trust:${th.agent}`;
  return (
    <>
    <Group class="mem-g peer-thread" label={who}>
      <GHead tile={<PeerTile agent={th.agent} host={th.host} />} name={who} line={line}>
        {trust === "trusted" && (
          <Btn
            kind="text"
            size="sm"
            label={t("peers.trust.ask")}
            about={th.agent}
            onClick={() => {
              A.setSettings({ peers: { ...p, trusted: p.trusted.filter((x) => x !== th.agent) } });
              // D296: what will now happen, once the home's settings no longer have it trusted.
              A.sayAfter(key, t("said.peers.trust.ask", th.agent), () => !(A.settings?.peers?.trusted ?? []).includes(th.agent));
            }}
          />
        )}
        {trust === "team" && (
          <Btn
            kind="text"
            size="sm"
            label={t("peers.trust.mute")}
            about={th.agent}
            onClick={() => {
              A.setSettings({ peers: { ...p, muted: [...p.muted, th.agent], allowed: (p.allowed ?? []).filter((x) => x !== th.agent) } });
              A.sayAfter(key, t("said.peers.trust.mute", th.agent), () => (A.settings?.peers?.muted ?? []).includes(th.agent));
            }}
          />
        )}
      </GHead>
      <Said k={key} />
      {th.items.map((x) => {
        const l = exLine(x);
        const w = exWhen(x);
        // D619: what Mem said about the message this row shows, quiet under its time; nothing when it has no receipt.
        const receipt = x.outcome.kind === "notsent" ? "" : receiptWords(A.S.receiptOf(x.sent), A.L);
        const kept = keptLetter(x);
        const row = (
          <button type="button" key={x.seq} class="chat-row mem-item ex-item" onClick={() => openExchange(x)}>
            <span class="grow">
              <b dir="auto">{x.words}</b>
              <small class={l.tone ? `tone-${l.tone}` : undefined} dir="auto">
                {l.text}
              </small>
            </span>
            {!kept && (
              <span class={`g-state${w.bad ? " tone-bad" : ""}`}>
                <span>{w.text}</span>
                {receipt && <small class="receipt">{receipt}</small>}
              </span>
            )}
          </button>
        );
        if (!kept) return row;
        return (
          <div key={x.seq} class="ex-kept">
            {row}
            <Btn kind="text" size="sm" label={t("standin.undo")} about={x.words} busy={A.acting(`letter:${kept}`)} onClick={() => A.takeBackLetter(kept)} />
          </div>
        );
      })}
    </Group>
    </>
  );
}

/**
 * D470: 来往 / Back and forth: a thread per agent, each exchange with what was asked and what came of it.
 * Before the first one, an invitation: the partner says no agent has come yet, and the two examples.
 */
function PeersThreads({ name, threads, p }: { name: string; threads: Thread[]; p: PeersSettings }) {
  return (
    <section class="set mem-sec">
      <h3>{t("peers.ex.title")}</h3>
      {threads.length === 0 ? (
        <Group class="mem-g ex-invite" label={t("peers.ex.title")}>
          {/* Never "no agent has come yet" beside the Log's 上一条 … 到 (an exchange past the loaded window). */}
          {!A.bridge?.lastArrival && (
            <div class="ex-empty">
              <Avatar size={40} state="idle" />
              <p>{t("peers.ex.empty")}</p>
            </div>
          )}
          <GBlock>
            <TryPair name={name} />
          </GBlock>
        </Group>
      ) : (
        <div class="peer-threads">
          {threads.map((th) => (
            <PeersThread key={th.key} th={th} p={p} />
          ))}
        </div>
      )}
    </section>
  );
}

/** D321, D332: the two example exchanges, one each way, as a tiny conversation in the clay style. */
const TryPair = ({ name }: { name: string }) => (
  <div class="ex-pair">
    <Exchange to={t("peers.try.work.to")} words={t("peers.try.work", name)} then={t("peers.try.work.then", name)} />
    <Exchange to={t("peers.try.here.to", name)} words={t("peers.try.here")} then={t("peers.try.here.then", name)} />
  </div>
);

/** D321, D332: 试试看 / Try it, once something came and went (before that, the invitation holds the examples). */
function PeersTry({ name }: { name: string }) {
  return (
    <section class="set mem-sec">
      <h3>{t("peers.try.title")}</h3>
      <Group class="mem-g" label={t("peers.try.title")}>
        <GBlock>
          <TryPair name={name} />
        </GBlock>
      </Group>
    </section>
  );
}

/**
 * D470: 谁能让我做什么 / Who may ask me what, by the rules in code (bridge.md X1–X3): the person's own
 * agents (work after a Go, or straight ahead for one they trusted, SENDER_DAILY a day), teammates' agents
 * (ignored by default; asked once per sender; questions only), and the ones the person stopped hearing.
 */
function PeersRules({ p }: { p: PeersSettings }) {
  return (
    <section class="set mem-sec">
      <h3>{t("peers.rules.title")}</h3>
      <Group class="mem-g" label={t("peers.rules.title")}>
        <GRow tile={<CoinsTile />} title={t("peers.rules.own.title")} line={t("peers.rules.own.line", SENDER_DAILY)} />
        <GRow
          tile={<TeamTile />}
          title={t("peers.rules.team.title")}
          line={t("peers.rules.team.line")}
        />
        {p.muted.map((a) => (
          <GRow key={`m-${a}`} tile={<ToolTile from={peerTool(a)} />} title={t("peers.muted", a)}>
            <Btn
              kind="text"
              size="sm"
              label={t("peers.muted.undo")}
              about={a}
              onClick={() => {
                A.setSettings({ peers: { ...p, muted: p.muted.filter((x) => x !== a) } });
                A.sayAfter("peer-undo", t("said.peers.trust.undo", a), () => !(A.settings?.peers?.muted ?? []).includes(a));
              }}
            />
          </GRow>
        ))}
      </Group>
      <Said k="peer-undo" />
    </section>
  );
}

/**
 * D332: the one problem worth a row, each with its one fix: two homes reading (只留这台), another home
 * answering (改由这台收), Mem's refusal or failure (its step, 再试一次), Mem on this computer offering no
 * place, the Nowledge Mem app closed (D329: 打开 Nowledge Mem when the home can, else where to open it).
 * Undefined when nothing is wrong.
 */
function PeersProblem({ b }: { b: BridgeView }) {
  if (b.state === "connected") {
    if (b.pinned || !b.others?.length) return null;
    const where = otherWhere(b);
    const stuck = b.others.some((o) => o.stuck);
    if (A.bridgeHere) return <GConfirm ask={t("peers.twice.ask", where)} keep={t("bridge.undo.keep")} go={t("peers.twice.go")} about={b.identity} onKeep={() => ((A.bridgeHere = false), A.changed())} onGo={() => A.onlyHereBridge()} />;
    return (
      <GRow cls="act-under" title={t("peers.twice.title", where)} line={stuck ? t("peers.twice.stuck", where) : t("peers.twice.line")}>
        {!stuck && <Btn kind="secondary" size="sm" label={t("peers.twice.go")} about={b.identity} onClick={() => A.onlyHereBridge()} />}
      </GRow>
    );
  }
  if (b.state === "elsewhere") {
    if (A.bridgeHere) return <GConfirm ask={t("peers.elsewhere.ask", otherWhere(b))} keep={t("bridge.undo.keep")} go={t("peers.elsewhere.go")} about={b.identity} onKeep={() => ((A.bridgeHere = false), A.changed())} onGo={() => A.onlyHereBridge()} />;
    // D433: the other home Mem hasn't seen for over a day: its messages wait there, said plainly.
    const away = b.others?.length === 1 && awayFor(b.others[0]!.seenAt) ? b.others[0]! : undefined;
    return (
      <GRow cls="act-under" tile={<CoinsTile faded />} title={t(away ? "peers.elsewhere.away" : "peers.elsewhere.title", otherWhere(b))} line={away ? t("peers.away", otherWhere(b), ago(A.L, new Date(away.seenAt!).toISOString())) : t("peers.elsewhere.line")}>
        <Btn kind="secondary" size="sm" label={t("peers.elsewhere.go")} about={b.identity} onClick={() => A.onlyHereBridge()} />
      </GRow>
    );
  }
  // D664: every Mem state is a step of the one setup group (mem-setup.tsx), not a row here.
  return null;
}

// D404, D646: the home's own words for a failed connect, kept with the setup that says them (mem-setup.tsx).
export { FAILED_DETAILS, failedLine, failedWhy } from "./mem-setup.tsx";

/** Whether 和你的其他 agent 通信 has anything to show yet (D332: by who; J6). */
export const peersPageShown = () => A.peersAsked || peersShown(A.settings?.peers, A.bridge, A.S.channel.some((e) => e.peer), ownsAgents(A.ownAgents, A.devices ?? []));

/**
 * D332, D470: 和你的其他 agent 通信 / Talk with your other agents, in Settings' voice (D469). The head is the
 * partner saying who reaches it (PaneSays; D489: in its plain ink, the row carries the offer). On: the one switch
 * first, any problem with its fix, 你的 agent / Your agents as a literal row per agent (D489; the one-way
 * agent's offer under its row), 来往 / Back and forth as a thread per agent (what was asked, what came of it), who
 * may ask what, then 试试看. Before the first exchange the threads are an invitation with the examples.
 * Before Mem is ready: the picture, one sentence of what Nowledge Mem is, its steps in place; once it is,
 * the home connects by itself (no tap). Off: the picture and the switch. Identity, place, labels and ids
 * are never shown.
 */
export function PeersPage() {
  const s = A.settings;
  const p = s?.peers;
  const b = A.bridge;
  const on = peersSwitchOn(p?.reach, b);
  const phase = peersPhase(b, on);
  // Opening the page while Mem is ready is the ask: the home connects (the same call as at start).
  useEffect(() => {
    if (phase === "joining" && b?.state === "ready") A.connectBridge();
  }, [phase, b?.state]);
  if (!s || !p) return null;
  const name = s.name;
  const flip = (v: boolean) => {
    // D340: on a home that waits to be asked the switch already reads on in settings: flipping it is the ask.
    if (v && p.reach !== "off") A.connectBridge();
    else A.setSettings({ peers: { ...p, reach: v ? "own" : "off" } });
    say("peers", t(v ? "said.peers.on" : "said.peers.off", name));
  };
  // D470: the switch is the page's first group (the partner's sentence above says how things stand).
  const head = phase !== "getting" && phase !== "none" && (
    <section class="set mem-sec">
      <Group class="mem-g" label={t("settings.tab.peers")}>
        <GHead tile={<CoinsTile faded={!on} />} name={t("peers.switch.title")} line={on ? undefined : t("peers.switch.off")}>
          <Switch label={t("peers.switch")} on={on} onChange={flip} />
        </GHead>
        <GFoot note={on ? peersOnNote(b) : t("peers.off.kept")} />
      </Group>
      <Said k="peers" />
    </section>
  );
  const threads = phase === "on" ? exchangeThreads(peerFeed(), A.S.outOps, A.S.decisions.values()) : [];
  return (
    <>
      {phase === "on" ? (
        <>
          {head}
          {b && <PeersProblemGroup b={b} />}
          {b && <PeersNames b={b} />}
          {b?.stuck && <PeersStuck code={b.stuck.code} />}
          {b?.state === "connected" && b.notices && <PeersNotices />}
          <PeersAgents name={name} />
          <PeersHelpers />
          <PeersThreads name={name} threads={threads} p={p} />
          <PeersRules p={p} />
          {threads.length > 0 && <PeersTry name={name} />}
          {/* D664: the setup, done, as one calm line at the foot (its steps one tap away). */}
          {/* D757 (research/258 item 3): under the Nowledge Mem card, when the last message arrived. */}
          {/* settings-mem-r1: with nothing come yet, 来往 already says so (said once). */}
          <MemSetup mailbox foot={b?.state === "connected" && b.lastArrival ? <GFoot note={arrivalLine(A.L, b.lastArrival)} /> : undefined} />
        </>
      ) : (
        <>
          <PeersPicture />
          {head}
        </>
      )}
      {/* D664: the one Nowledge Mem setup, the same group as Memory's, with the mailbox as its last step. */}
      {(phase === "getting" || phase === "joining" || (phase === "problem" && b?.state !== "elsewhere")) && (
        <MemSetup
          mailbox
          intro={
            <MemWhat line={t("peers.mem.what")} />
          }
          foot={phase === "getting" ? <GFoot note={t("peers.mem.then")} /> : undefined}
        />
      )}
      {phase === "problem" && b?.state === "elsewhere" && (
        <Group class="mem-g" label={t("settings.tab.peers")}>
          <PeersProblem b={b} />
        </Group>
      )}
      {phase === "none" && (
        <Group class="mem-g" label={t("settings.tab.peers")}>
          <GRow title={t("peers.none")}>
            <Btn kind="secondary" size="sm" label={t("peers.mem.go")} onClick={() => landOn("memory", ["Nowledge Mem"])} />
          </GRow>
        </Group>
      )}
      {phase !== "on" && p.muted.length > 0 && (
        <section class="set mem-sec">
          <Group class="mem-g" label={t("peers.muted.title")}>
            {p.muted.map((a) => (
              <GRow key={`m-${a}`} tile={<ToolTile from={peerTool(a)} />} title={t("peers.muted", a)}>
                <Btn
                  kind="text"
                  size="sm"
                  label={t("peers.muted.undo")}
                  about={a}
                  onClick={() => {
                    A.setSettings({ peers: { ...p, muted: p.muted.filter((x) => x !== a) } });
                    A.sayAfter("peer-undo", t("said.peers.trust.undo", a), () => !(A.settings?.peers?.muted ?? []).includes(a));
                  }}
                />
              </GRow>
            ))}
          </Group>
          <Said k="peer-undo" />
        </section>
      )}
    </>
  );
}

/**
 * D364: an nmem too old to say who wrote (before 0.10.120) while a newer one is out: Mem's update as one
 * quiet row, said by what it gives here. The Nowledge Mem app's own copy is updated in the app.
 */
function PeersNames({ b }: { b: BridgeView }) {
  const u = peersNamesUpdate(b);
  if (!u) return null;
  const home = homeOf(b);
  const failed = u.kind === "newer" ? u.detail : undefined;
  return (
    <Group class="mem-g" label={t("peers.names.title")}>
      <GRow tile={<Tile><span class="mem-glyph"><UpMark /></span></Tile>} title={t("peers.names.title")} line={u.kind === "app" ? t("mem.update.app.body", home) : t("peers.names.line")}>
        {u.kind === "newer" && <Btn kind="secondary" size="sm" label={failed ? t("bridge.retry") : t("bridge.mem.update.go")} about={home} onClick={() => A.installBridgeMem()} />}
      </GRow>
      {u.kind === "newer" && failed && (
        <GBlock>
          <MemFailed detail={failed} kept={u.kept} install={false} />
        </GBlock>
      )}
    </Group>
  );
}

/**
 * D369: Mem said the partner's mailbox can't be read until Mem sorts it out on its side: one quiet line,
 * Mem's own code beside it, nothing to tap. Gone once a read works again.
 */
function PeersStuck({ code }: { code: string }) {
  return (
    <Group class="mem-g" label={t("peers.stuck.title")}>
      <GRow title={t("peers.stuck.title")} line={t("peers.stuck.line")} />
      {/* D669 (#4): Mem's code is a fact for support, behind 详情, never the line. */}
      <GBlock>
        <MemMore label={t("mem.details")} text={[t("mem.details.code"), code]} />
      </GBlock>
    </Group>
  );
}

/**
 * D400: Nowledge Mem itself also tells the person about mail to the partner's identity: one quiet line
 * that a message may announce itself twice, nothing to tap (Mem's settings are Mem's).
 */
function PeersNotices() {
  return (
    <Group class="mem-g" label={t("peers.notices.title")}>
      <GRow title={t("peers.notices.title")} line={t("peers.notices.line")} />
    </Group>
  );
}

/** The connected page's problem, if any, as its own group at the top. */
function PeersProblemGroup({ b }: { b: BridgeView }) {
  if (b.state !== "connected" || b.pinned) return null;
  const unread = unreadRows(b);
  if (!b.others?.length && !unread.length) return null;
  return (
    <Group class="mem-g" label={t("settings.tab.peers")}>
      <PeersProblem b={b} />
      <PeersUnread rows={unread} name={A.settings?.name ?? ""} />
    </Group>
  );
}

/**
 * D757 (research/258 item 3): the places Mem won't let this home read (D334's `unread`): one
 * quiet row each with the person's partner named, and 再试一次 where a recheck helps (read-only;
 * the revoke of a leftover connection stays the person's own 只留这台, never automatic).
 */
function PeersUnread({ rows, name }: { rows: UnreadRow[]; name: string }) {
  if (!rows.length) return null;
  return (
    <>
      {rows.map((u) => (
        <GRow cls="act-under" title={t("peers.unread.title", name, u.label)} line={t("peers.unread.line")}>
          {u.retry && <Btn kind="secondary" size="sm" label={t("bridge.retry")} about="Nowledge Mem" onClick={() => A.lookAtMemSetup(true)} />}
        </GRow>
      ))}
    </>
  );
}

// D332: the Partner page's quiet line for agents the person has of their own (你自己用的 agent 也能把
// 事交给我) lives in 伙伴's More tier since Batch B (partner-story.tsx MoreTier).
