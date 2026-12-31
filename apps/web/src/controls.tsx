// The shared controls (design/ui.md "Shared controls"): every button, switch, chip, coin and
// row a card or a settings page shows is one of these. test/controls.test.ts fails when the
// device card draws a control any other way. A new control is added here, never inline.
import { askMark } from "./ask-guard.ts";
import type { DecisionState } from "./store.ts";
import type { ComponentChildren, Ref } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { A, routeHash } from "./app.ts";
import { haptic, inApp } from "./native.ts";
import { Coin } from "./coin.tsx";
import { keepClauses, spoken } from "./format.ts";
import { Menu, MenuItem } from "./menu.tsx";
import { askTokens } from "@ducter/protocol/src/ask-text.ts";
import { copyAndSay } from "./conv-copy.ts";
import { COPY_GLYPH } from "./markdown.ts";
import { CHECK_GLYPH } from "./copy-button.tsx";
import { lookRowStep } from "./look-step.ts";
import { ASK_KIND_GLYPHS, ASK_KIND_STROKE } from "@ducter/protocol/src/ask-kind.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

/** One clay button family (D76): primary first in a row, on the left (D533), at most one per group. chev: a text button
 *  that goes somewhere ends in a right chevron, turned down while open; menu: a menu opener points down at every
 *  width (it opens in place, D421), never a font's
 *  arrow: iOS draws some of those as an emoji or a missing glyph; D211). */
export function Btn(p: { kind: "primary" | "secondary" | "text" | "accent"; size?: "sm" | "lg"; onClick: () => void; label: string; about?: string; disabled?: boolean; grow?: boolean; class?: string; expanded?: boolean; /** A toggle that is on: the shared pressed state (sunken, no ledge), as a quiet text button that stays open reads. */ pressed?: boolean; chev?: boolean; menu?: boolean; busy?: boolean; fill?: boolean; /** D710: a quiet text button that starts a line in a card (a fact that opens more): no side padding, so its words keep the card's one left edge (design/ui.md Buttons). */ flush?: boolean; /** #327: words that are not ours (a choice, an agent's own Go) may take two lines rather than run past the column. */ two?: boolean; /** It answers a question on its row (ask-guard.ts). */ answers?: Pick<DecisionState, "decisionId" | "goLabel"> }) {
  // D552: busy, the button's own working state (更新中…): its clay stays, the shared spinner before
  // its words, and it takes no tap until what it started answers. D678 (D677 part 4): fill,
  // an install's short clay fill instead of the spinner: the accent rises across the button
  // under a second and holds until the answer (still under reduced motion: only the words).
  return (
    <button
      class={`btn ${p.kind}${p.size ? ` ${p.size}` : ""}${p.grow ? " grow" : ""}${p.busy ? " busy" : ""}${p.busy && p.fill ? " filling" : ""}${p.flush ? " flush" : ""}${p.two ? " two" : ""}${p.class ? ` ${p.class}` : ""}`}
      onClick={p.onClick}
      title={p.kind === "primary" ? p.label : p.about}
      aria-label={p.about ? spoken(A.L, p.label, p.about) : undefined}
      disabled={p.disabled || p.busy}
      aria-busy={p.busy || undefined}
      aria-expanded={p.expanded}
      aria-pressed={p.pressed}
      {...askMark(p.answers)}
    >
      {p.busy && !p.fill && <span class="spin sm" aria-hidden="true" />}
      {p.busy && p.fill && <span class="btn-fill" aria-hidden="true" />}
      <span class="lbl">{p.label}</span>
      {(p.chev || p.menu) && <Chev cls={`btn-chev${p.menu ? " down" : ""}`} />}
    </button>
  );
}

/** D262: a button of the shell's bar (a place's own action, the way to another place): the
 *  secondary clay at the small size, a drawn glyph before its word. here: the place shown, pressed
 *  into the bar (sunken, no ledge). icon: the glyph alone, its name the tooltip and the label. */
export function NavBtn(p: { label: string; onClick: () => void; glyph?: ComponentChildren; here?: boolean; icon?: boolean; about?: string; cls?: string; short?: string; /** D1152: something under way, said flat in the bar: a glyph and a word, no raised key. */ quiet?: boolean }) {
  return (
    <button
      class={`btn ${p.quiet ? "text" : "secondary"} sm nav${p.here ? " is-here" : ""}${p.icon ? " icon" : ""}${p.cls ? ` ${p.cls}` : ""}`}
      onClick={() => !p.here && p.onClick()}
      aria-current={p.here ? "page" : undefined}
      aria-label={p.icon ? p.label : p.about}
      title={p.icon ? p.label : p.about}
    >
      {p.glyph}
      {!p.icon && <span class="lbl">{p.label}</span>}
      {/* D446: what a phone shows in place of the words (the update pill's count). */}
      {!p.icon && p.short && (
        <span class="lbl-short" aria-hidden="true">
          {p.short}
        </span>
      )}
    </button>
  );
}

/** D264, D270: the places as one control: a small sunk track of drawn marks, the place shown a
 *  raised knob in it, the others flat. Marks alone at every width: each says its name as tooltip
 *  and accessible name. */
export function PlaceSeg(p: { segs: { key: string; label: string; about: string; glyph: ComponentChildren; on: boolean; go: () => void }[] }) {
  return (
    <nav class="places">
      {/* D290: the knob is its own piece under the marks, so it slides to the place shown. */}
      {p.segs.some((s) => s.on) && <span class="knob" aria-hidden="true" style={{ "--i": p.segs.findIndex((s) => s.on) }} />}
      {p.segs.map((s) => (
        <button
          key={s.key}
          class={`place${s.on ? " on" : ""}`}
          aria-current={s.on ? "page" : undefined}
          aria-label={s.about}
          title={s.label}
          onClick={() => !s.on && s.go()}
        >
          {s.glyph}
        </button>
      ))}
    </nav>
  );
}

/** D548: the places on a narrow phone: one button (44, a drawn grid of nine dots) that opens the one
 *  clay menu (D421) with each place, its mark and its name, the place shown checked; a quiet accent
 *  dot on the button while an update waits (its row first in the menu). The wider bars keep
 *  PlaceSeg. */
export function PlacesMenu(p: { segs: { key: string; label: string; glyph: ComponentChildren; on: boolean; go: () => void }[]; dot?: boolean }) {
  const [open, setOpen] = useState(false);
  const at = useRef<HTMLSpanElement>(null);
  const label = A.L.t("nav.places");
  return (
    <span class="places-menu" ref={at}>
      <button type="button" class={`places-btn${open ? " open" : ""}`} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg class="nav-g" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
          {[4, 9, 14].flatMap((y) => [4, 9, 14].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" fill="currentColor" />))}
        </svg>
        {p.dot && <span class="places-dot" aria-hidden="true" />}
      </button>
      {open && (
        <Menu class="pmenu places-list" label={label} anchor={at} focusFirst onClose={() => setOpen(false)}>
          {p.segs.map((s) => (
            <MenuItem key={s.key} glyph={s.glyph} checked={s.on || undefined} onClick={() => (setOpen(false), !s.on && s.go())}>
              {s.label}
            </MenuItem>
          ))}
        </Menu>
      )}
    </span>
  );
}

/** On hand's mark: three things in hand, a dot and a line each. */
export const OnHandMark = () => (
  <svg class="nav-g" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
    {[9, 7, 8].map((w, i) => (
      <g key={i}>
        <circle cx="3" cy={4 + i * 5} r="1.4" fill="currentColor" />
        <path d={`M6.4 ${4 + i * 5}h${w}`} stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </g>
    ))}
  </svg>
);
/** Devices' mark: a laptop with a phone standing in front. */
export const DevicesMark = () => (
  <svg class="nav-g" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
    <path d="M4 11.5V4h10v3" />
    <path d="M1.5 13.5h8.5" stroke-linecap="round" />
    <path d="M12 8.5h4.5V16H12z" />
  </svg>
);

/** D410: 你的小应用 / Your apps' mark: a small shelf of four rounded tiles, one of them filled. */
export const AppsMark = () => (
  <svg class="nav-g" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
    <rect x="2" y="2" width="6" height="6" rx="1.8" fill="currentColor" />
    <rect x="10" y="2" width="6" height="6" rx="1.8" />
    <rect x="2" y="10" width="6" height="6" rx="1.8" />
    <rect x="10" y="10" width="6" height="6" rx="1.8" />
  </svg>
);

/** The drawn marks of the bar (D262): Settings' gear, New task's ＋, the update pebble. */
export const Gear = () => {
  return (
    <svg class="nav-g" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <circle cx="10" cy="10" r="5.4" fill="none" stroke="currentColor" stroke-width="2.6" />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        return <path key={i} d={`M${10 + Math.cos(a) * 6} ${10 + Math.sin(a) * 6}L${10 + Math.cos(a) * 8.6} ${10 + Math.sin(a) * 8.6}`} stroke="currentColor" stroke-width="3.6" stroke-linecap="round" />;
      })}
    </svg>
  );
}
export const PlusMark = () => {
  return (
    <svg class="nav-g" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
      <path d="M7 2v10M2 7h10" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
    </svg>
  );
}
/** D1023: the ✕ that leaves a field opened in place as it was (the Mac's drawCrossSmall). */
export const CrossMark = () => {
  return (
    <svg class="nav-g" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
      <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    </svg>
  );
}
export const UpdatePebble = () => {
  return (
    <svg class="nav-g up" viewBox="0 0 22 22" width="22" height="22" aria-hidden="true">
      <circle cx="11" cy="12" r="9" fill="var(--press-accent, #C9642A)" />
      <circle cx="11" cy="11" r="9" fill="var(--accent)" />
      <path d="M11 15V7M7.6 10.2 11 6.8l3.4 3.4" fill="none" stroke="var(--surface)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** A Btn that opens a page elsewhere (a sign-in, a vendor's site) in a new tab: the same look. */
export function LinkBtn(p: { kind: "primary" | "secondary" | "text"; size?: "sm"; href: string; label: string; class?: string; onOpen?: () => void }) {
  return (
    <a class={`btn ${p.kind}${p.size ? ` ${p.size}` : ""}${p.class ? ` ${p.class}` : ""}`} href={p.href} target="_blank" rel="noopener noreferrer" onClick={p.onOpen ? () => p.onOpen!() : undefined}>
      <span class="lbl">{p.label}</span>
      {p.kind === "text" && <Chev cls="btn-chev" />}
    </a>
  );
}

/** D482: a page named in running words (a source under 怎么知道的): underlined words that wrap
 *  inside their column, never a one-line button past the card's edge; its chevron after them. */
export function TextLink(p: { href?: string; label: string; class?: string; about?: string; onClick?: () => void; expanded?: boolean }) {
  // D566: about, what a short link acts on ("Open": the file in Nowledge Mem), for its accessible name.
  // D611: onClick makes it a link to somewhere in the app (a row in Settings), not a page elsewhere.
  if (p.onClick)
    return (
      <button type="button" class={`tlink${p.class ? ` ${p.class}` : ""}`} aria-label={p.about ? spoken(A.L, p.label, p.about) : undefined} aria-expanded={p.expanded} onClick={p.onClick}>
        {p.label}
        <Chev cls="btn-chev" open={p.expanded} />
      </button>
    );
  return (
    <a class={`tlink${p.class ? ` ${p.class}` : ""}`} href={p.href} target="_blank" rel="noopener noreferrer" aria-label={p.about ? spoken(A.L, p.label, p.about) : undefined}>
      {p.label}
      <Chev cls="btn-chev" />
    </a>
  );
}

/** The one drawn chevron (D211, D213): every text link, button or row that opens more ends in it,
 *  in its text's ink; it turns down while what it opens is open (open, or an aria-expanded parent);
 *  back points the way back. Never a font's › ‹ ⌄: iOS draws some of those as an emoji or a
 *  missing glyph, and each font draws them at its own size and weight. */
export function Chev(p: { open?: boolean; back?: boolean; cls?: string }) {
  return (
    <svg class={`chev-g${p.open ? " open" : ""}${p.back ? " back" : ""}${p.cls ? ` ${p.cls}` : ""}`} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** D535: a needs-you count as a door (the Mac's needsDoor): its words in the needs-you ink on a small
 *  clay pill of the needs-you surface, the drawn chevron after them; it sinks into its ledge pressed.
 *  A tap opens the next item that waits (app.css .needs-door). */
export function NeedsDoor(p: { words: string; about: string; onClick: () => void; cls?: string }) {
  return (
    <button type="button" class={`needs-door${p.cls ? ` ${p.cls}` : ""}`} aria-label={spoken(A.L, p.words, p.about)} onClick={p.onClick}>
      <span>{p.words}</span>
      <Chev />
    </button>
  );
}

/** D535: 「n 个待你处理」 in the conversation's bar (the Mac's countDoor): the count's own words in the
 *  needs-you ink, a quiet button of the bar, the door to the next item. */
export function CountDoor(p: { words: string; about: string; onClick: () => void }) {
  return (
    <button type="button" class="sum-needs" aria-label={spoken(A.L, p.words, p.about)} onClick={p.onClick}>
      {p.words}
    </button>
  );
}

/** D517: a count of what needs you, on a figure's shoulder or beside a back button: a clay pebble in
 *  the needs-you surface and ink on its ledge (app.css .pl-n), the Mac's countPebble. */
export function CountPebble(p: { n: number }) {
  return (
    <span class="pl-n" aria-hidden="true">
      {p.n}
    </span>
  );
}

/** #407 (D810): something new said that needs nothing: a small quiet dot in the accent (app.css
 *  .new-dot), beside a partner's name or on its face in the bar. Never a number and never counted
 *  (D517); the words for a reader are the row's own label. The Mac's newDot. */
export function NewDot(p: { on?: "face" }) {
  return <span class={p.on === "face" ? "new-dot on-face" : "new-dot"} aria-hidden="true" />;
}

/** D273: a group's "add" row, the row anatomy of every Settings row: a plus in its icon tile, the
 *  title, one muted line. */
/** `flush` (D820, another account): under an agent's own rows, on the agent row's geometry:
 *  no side inset and the ＋ in a column as wide as its coin, so the ＋ centres on the coin above
 *  and the title starts on the agent's name. */
export function AddRow(p: { label: string; help?: string; flush?: boolean; onClick: () => void }) {
  return (
    <button class={`set-row set-add${p.flush ? " flush" : ""}`} onClick={p.onClick}>
      <span class="set-tile" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 14 14">
          <path d="M7 2.5v9M2.5 7h9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        </svg>
      </span>
      <span class="grow">
        <b>{p.label}</b>
        {p.help && <small>{p.help}</small>}
      </span>
    </button>
  );
}

/** The one switch, with its words and an optional note. `col` (D720, setpolish-web): in a card
 *  whose other rows carry the 40 mark column, its words start on that text column, not the inset. */
export function Toggle(p: { label: string; help?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; lead?: ComponentChildren; how?: string; col?: boolean }) {
  const row = (
    <label class={`switch${p.lead ? " lead" : ""}${p.col ? " col" : ""}`}>
      {p.lead}
      <span>
        {p.label}
        {p.help && <small>{p.help}</small>}
      </span>
      {/* D758: a switch is one of the moments a phone app gives a light tap; nothing else added. */}
      <input type="checkbox" role="switch" checked={p.checked} disabled={p.disabled} onChange={(e) => (haptic("light"), p.onChange((e.target as HTMLInputElement).checked))} />
    </label>
  );
  // D424: the explanation one quiet tap away, outside the label so the tap never flips the switch.
  if (!p.how) return row;
  return (
    <div class="switch-how">
      {row}
      <How about={p.label} detail={p.how} />
    </div>
  );
}

/** 怎么做到的 / How it works (D424): an explanation kept reachable, not shown. The quiet link with
 *  its drawn chevron; pressed, the words open under it in the muted ink and it reads 收起 / Hide.
 *  With a `label` of its own (现在就更新 / Update it now) it keeps that, and what opens may be more than words. */
export function How(p: { about: string; label?: string; detail?: string; children?: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  const label = p.label ?? t(open ? "how.less" : "how.more");
  return (
    <div class={`how${open ? " open" : ""}`}>
      <button type="button" class="qlink how-tap" aria-expanded={open} aria-label={spoken(A.L, p.about, label)} onClick={() => setOpen(!open)}>
        {label}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d={open ? "M3 4.5l3 3 3-3" : "M4.5 3l3 3-3 3"} />
        </svg>
      </button>
      {open && p.detail && <p class="how-text">{p.detail}</p>}
      {open && p.children}
    </div>
  );
}

/** The destructive text button: failed ink, flat (断开这台 MacBook, a connection's 断开). `quiet`
 *  (D289): before it is confirmed, the soft ink, the failed ink only under the pointer. */
export function DangerButton(p: { label: string; about?: string; quiet?: boolean; onClick: () => void }) {
  return (
    <button class={`danger-text${p.quiet ? " quiet" : ""}`} aria-label={p.about ? spoken(A.L, p.label, p.about) : undefined} onClick={p.onClick}>
      {p.label}
    </button>
  );
}

/** The one ⋯: it opens more in place, never a floating menu. */
export function MoreButton(p: { label: string; open: boolean; onClick: () => void }) {
  return (
    <button class={`more-btn${p.open ? " open" : ""}`} aria-label={p.label} title={p.label} aria-expanded={p.open} onClick={p.onClick}>
      ⋯
    </button>
  );
}

/**
 * D975: the grip that reorders a list by dragging (Settings › Partner › Your
 * partners). Six dots in the muted ink, a full touch target, ↑ and ↓ move its row one place. The
 * list beside the conversation and a phone's list are dragged by the row itself, as the Mac's are
 * (`reorderDrag`), with ⌥↑ and ⌥↓ on a row.
 */
export function DragGrip(p: { id: string; label: string; onStart: (e: PointerEvent) => void; onKey: (e: KeyboardEvent) => void }) {
  return (
    <button
      type="button"
      class="drag-grip"
      data-partner-grip={p.id}
      aria-label={p.label}
      aria-keyshortcuts="ArrowUp ArrowDown"
      onPointerDown={(e) => {
        e.stopPropagation();
        p.onStart(e as unknown as PointerEvent);
      }}
      onKeyDown={(e) => p.onKey(e as unknown as KeyboardEvent)}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="currentColor">
        <circle cx="4.75" cy="3.25" r="1.15" />
        <circle cx="9.25" cy="3.25" r="1.15" />
        <circle cx="4.75" cy="7" r="1.15" />
        <circle cx="9.25" cy="7" r="1.15" />
        <circle cx="4.75" cy="10.75" r="1.15" />
        <circle cx="9.25" cy="10.75" r="1.15" />
      </svg>
    </button>
  );
}

/** A name that renames in place: a tap makes it a field; Enter keeps it, Esc puts it back. */
export function RenameTitle({ id, name, renamable }: { id: string; name: string; renamable: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    const next = (draft ?? "").trim();
    if (next && next !== name) A.renameDevice(id, next);
    setDraft(null);
  };
  if (draft === null)
    return renamable ? (
      <button class="dev-name" aria-label={spoken(A.L, t("device.rename"), name)} onClick={() => setDraft(name)}>
        {name}
        <span class="pen" aria-hidden="true" />
      </button>
    ) : (
      <div class="dev-name">{name}</div>
    );
  return (
    <div class="dev-edit">
      <input
        class="dev-input"
        value={draft}
        aria-label={t("device.rename")}
        autoFocus
        onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") e.stopPropagation(), setDraft(null);
        }}
        onBlur={save}
      />
      <div class="small sub">{t("device.rename.keys")}</div>
    </div>
  );
}

/** A coin in a device's tray, its name under it; the dot when there is an update; a ring while one runs. */
export function CoinButton(p: { harness: string; name: string; label: string; off: boolean; dot: boolean; running: boolean; pop: boolean; sel: boolean; onClick: () => void }) {
  return (
    <button class={`coin-tile${p.sel ? " sel" : ""}${p.off ? " off" : ""}`} aria-label={p.label} aria-pressed={p.sel} onClick={p.onClick}>
      <span class={`c${p.pop ? " pop" : ""}`}>
        <Coin harness={p.harness} size={52} off={p.off} />
        {p.dot && !p.running && <i class="cdot" />}
        {p.running && !p.sel && <i class="cring" />}
      </span>
      <span class="cn">{p.name}</span>
    </button>
  );
}

/** The dashed coin-sized socket at the tray's end: 再登录一个. */
export function SocketButton(p: { label: string; sel: boolean; onClick: () => void }) {
  return (
    <button class={`coin-tile socket${p.sel ? " sel" : ""}`} aria-pressed={p.sel} onClick={p.onClick}>
      <span class="c">+</span>
      <span class="cn">{p.label}</span>
    </button>
  );
}

/**
 * An ability as a toggle chip: its clay and 2–5 words; on, off, can be added (dashed) or failed; ⓘ
 * beside it. D199: later is a ghost (the desaturated clay and 以后会有): it only explains itself.
 * D237: elsewhere is the home having it through another computer: full clay, flat on the page,
 * `where` (在 MacBook Pro M3 上) and a chevron; a tap opens that computer's card.
 * `state` words a failed chip's trouble when it isn't "didn't start" (打电话: 需要重新登录).
 */
export function Chip(p: { label: string; art?: string; look: "on" | "off" | "add" | "fail" | "later" | "elsewhere"; state?: string; where?: string; info?: string; infoOpen?: boolean; onClick: () => void; onInfo?: () => void }) {
  const [squish, setSquish] = useState(0);
  const still = p.look === "later" || p.look === "elsewhere";
  const state = p.state ?? (p.look === "on" ? t("chip.state.on") : p.look === "off" ? t("chip.state.off") : p.look === "fail" ? t("chip.failed") : p.look === "later" ? t("chip.state.later") : p.look === "elsewhere" ? (p.where ?? "") : "");
  return (
    <span class="chip-wrap">
      <button
        key={squish}
        class={`ach ${p.look}${squish ? " squish" : ""}`}
        aria-pressed={still ? undefined : p.look === "on"}
        aria-label={p.look === "add" ? `+ ${p.label}` : spoken(A.L, p.label, state)}
        onClick={() => (still || setSquish(squish + 1), p.onClick())}
      >
        {p.art && <img src={p.art} alt="" />}
        {p.look === "add" ? `+ ${p.label}` : p.label}
        {p.look === "later" && (
          <small class="ach-later" aria-hidden="true">
            {t("chip.state.later")}
          </small>
        )}
        {p.look === "elsewhere" && (
          <small class="ach-where" aria-hidden="true">
            <span>{p.where}</span>
            <i class="ach-go" />
          </small>
        )}
      </button>
      {p.onInfo && (
        <button class={`chip-i${p.infoOpen ? " open" : ""}`} aria-label={spoken(A.L, t("chip.info"), p.label)} aria-expanded={!!p.infoOpen} onClick={p.onInfo}>
          i
        </button>
      )}
    </span>
  );
}

/**
 * D398: a card's foot: a hairline, then one quiet row (its title, a muted summary, a chevron) that
 * opens in place, pushing what is under it down, never over anything. The Mac's sheetFold.
 */
export function Fold({ title, summary, tag, stack, children }: { title: string; summary?: string; /** D1010: a short tag after the title (推荐 / Recommended), the shared Tag. */ tag?: string; /** D1010: the summary under the title, wrapping (a task's fold: its line is read before it opens). */ stack?: boolean; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <div class={`dc-fold${stack ? " stack" : ""}`}>
      <button class="dc-fold-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        {stack ? (
          <span class="grow">
            <span class="dc-fold-head">
              <b>{title}</b>
              {tag && <Tag text={tag} tone="on" />}
            </span>
            {summary && <small>{summary}</small>}
          </span>
        ) : (
          <>
            <b>{title}</b>
            {tag && <Tag text={tag} tone="on" />}
            {summary && <small>{summary}</small>}
          </>
        )}
        <Chev open={open} />
      </button>
      {open && <div class="dc-fold-body">{children}</div>}
    </div>
  );
}

/** A step's number in a short numbered sequence: a sunken disc (the lend sheet's three steps' look; D518 a sign-in's two). */
export function StepNumber({ n }: { n: number }) {
  return (
    <span class="step-n" aria-hidden="true">
      {n}
    </span>
  );
}

/** D398: an optional step as one framed row (its mark, its title, a muted line, a chevron); open, the step is under it. */
export function StepRow({ mark, title, sub, open, onClick }: { mark: ComponentChildren; title: string; sub?: string; open: boolean; onClick: () => void }) {
  return (
    <button class={`hs-lock${open ? " open" : ""}`} aria-expanded={open} onClick={onClick}>
      {mark}
      <span class="grow">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      <Chev open={open} />
    </button>
  );
}

/** One thing on a task's list (one-work.md §13): its mark, its name, its one line; open, what is under it. The Mac's markRow. */
export function MarkRow({ mark, title, line, quiet, open, onClick, children }: { mark: ComponentChildren; title: string; line?: string; quiet?: boolean; open: boolean; onClick: () => void; children?: ComponentChildren }) {
  return (
    <div class={`thing${quiet ? " quiet" : ""}`}>
      <button type="button" class="thing-row" aria-expanded={open} onClick={onClick}>
        {mark}
        <span class="grow">
          <b>{title}</b>
          {line && <small>{line}</small>}
        </span>
        <Chev open={open} />
      </button>
      {open && <div class="thing-in">{children}</div>}
    </div>
  );
}

/** One line of a page the person keeps (说好的 / What we agreed): plain words that are a button; open, what changes it
 *  stands in its place. `note`: under it, for what they must see without opening. The Mac's pageLine. */
export function PageLine({ id, text, note, about, open, onClick, children, end }: { id: string; text: string; note?: ComponentChildren; about: string; open?: boolean; onClick: () => void; children?: ComponentChildren; end?: ComponentChildren }) {
  if (open) return <div class="pline open">{children}</div>;
  return (
    <div class="pline">
      <div class="pline-top">
        <button type="button" class="pline-row" id={id} aria-label={spoken(A.L, text, about)} onClick={onClick}>
          {text}
        </button>
        {end}
      </div>
      {note && <small class="pline-note">{note}</small>}
    </div>
  );
}

/** How far a task with a list is, on top of its talk: its mark, the count, what is worked on, one bead a thing. A
 *  button where the list isn't beside it. The Mac's listLineRow. */
export function ListLineRow(p: { mark: ComponentChildren; lead: string; sub?: string; done: number; now: number; total: number; /** Beside it, never inside the button it may be. */ act?: ComponentChildren; open?: { label: string; about: string; go: () => void } }) {
  const inner = (
    <>
      <span class="wbar-l">
        {p.mark}
        <span class="wbar-t">
          <b>{p.lead}</b>
          {p.sub && <span>{p.sub}</span>}
        </span>
        {p.open && (
          <span class="wbar-see">
            {!p.act && p.open.label}
            <Chev />
          </span>
        )}
      </span>
      {p.total > BEADS ? (
        <span class="beads whole" aria-hidden="true">
          <i class="d" style={{ flexGrow: p.done }} />
          <i class="w" style={{ flexGrow: p.now }} />
          <i style={{ flexGrow: Math.max(0, p.total - p.done - p.now) }} />
        </span>
      ) : (
        <span class="beads" aria-hidden="true">
          {Array.from({ length: p.total }, (_, i) => (
            <i key={i} class={i < p.done ? "d" : i < p.done + p.now ? "w" : ""} />
          ))}
        </span>
      )}
    </>
  );
  const line = p.open ? (
    <button type="button" class={p.act ? "wbar-open" : "work-bar"} aria-label={p.open.about} onClick={p.open.go}>
      {inner}
    </button>
  ) : (
    <div class={p.act ? "wbar-open" : "work-bar"}>{inner}</div>
  );
  return p.act ? (
    <div class="work-bar with-act">
      {line}
      {p.act}
    </div>
  ) : (
    line
  );
}
/** Past this many a bead is too thin to see on a phone: one bar in three lengths. */
const BEADS = 40;

/**
 * D664: one live step of a setup checklist (Nowledge Mem's). Its mark on the step number's sunken
 * disc says how it stands: the number while it is next or later, a drawn check when a fact says it
 * is done, the shared spinner while it runs or is looked at again, a drawn cross in the failed ink.
 * Its title, one line in its tone, then the next step's one action (children). A later step is
 * muted and carries nothing. The state is said in words too (`state`), for a screen reader.
 */
export function SetupStep(p: { n: number; look: "done" | "now" | "failed" | "busy" | "later"; title: string; line?: string; state: string; children?: ComponentChildren }) {
  return (
    <li class={`chat-step setup-step look-${p.look}`} aria-busy={p.look === "busy" || undefined}>
      <span class="chat-mark setup-mark" aria-hidden="true">
        {p.look === "done" ? (
          <svg width="14" height="14" viewBox="0 0 14 14">
            <path d="M3 7.4l2.6 2.6L11 4.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        ) : p.look === "busy" ? (
          <span class="spin sm" />
        ) : p.look === "failed" ? (
          <svg width="12" height="12" viewBox="0 0 12 12">
            <path d="M3 3l6 6M9 3l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        ) : (
          p.n
        )}
      </span>
      <span class="grow">
        <p>
          <span class="sr-only">{p.state} </span>
          {p.title}
        </p>
        {p.line && <small>{p.line}</small>}
        {p.children}
      </span>
    </li>
  );
}

/**
 * One line in a list of devices: clay, the name alone, and under it one short line: what it is
 * doing (14 小时前在线 / Online 14 hours ago), or a state word in its color with its dot; 有更新 a
 * fact of its own beside it (D291: never "iPhone · 14 小时前"). Each line ellipsizes on its own.
 */
export function ListRow(p: { art: string; name: string; word: string; tone?: string; update?: string; plus?: boolean; onClick: () => void; children?: ComponentChildren }) {
  return (
    <button class={p.plus ? "li-row add" : "li-row"} aria-label={spoken(A.L, p.name, p.word, p.update)} onClick={p.onClick}>
      <img src={p.art} alt="" />
      {/* D358: 加一台设备's row: a plus drawn on the empty slot (never a typed glyph). */}
      {p.plus && <i class="li-plus" aria-hidden="true" />}
      <span class="t">
        <b>{p.name}</b>
        {(p.word || p.update) && (
          <span class="li-line">
            {p.word && (
              <small class={p.tone ?? ""}>
                {p.tone && <i class="sdot" aria-hidden="true" />}
                {p.word}
              </small>
            )}
            {p.update && <small class="update">{p.update}</small>}
          </span>
        )}
      </span>
      <span class="chev" aria-hidden="true">
        <Chev />
      </span>
    </button>
  );
}

/** Back to the list a page was pushed from. */
/** A Settings rail tab (D754, Batch A: the wide web's Settings rail; the Mac's `railTab`,
 *  settings.go): the clay at 40, the name, its one quiet line of state; the chosen one stands on
 *  the sliding knob. Shared: design/ui.md "Shared controls", the Settings rail tab row. */
export function RailTab(p: { art: ComponentChildren; label: string; line?: string; on?: boolean; badge?: string; onClick: () => void }) {
  return (
    <button
      class={`sr-tab${p.on ? " on" : ""}`}
      onClick={p.onClick}
      aria-current={p.on ? "page" : undefined}
      aria-label={p.line || p.badge ? spoken(A.L, p.label, p.line ?? "", p.badge ?? "") : p.label}
    >
      <span class="g-tile">{p.art}</span>
      <span class="grow">
        <b>{p.label}</b>
        {p.line && <small>{keepClauses(p.line)}</small>}
        {p.badge && <small class="sr-badge">{p.badge}</small>}
      </span>
    </button>
  );
}

export function BackRow(p: { label: string; onClick: () => void }) {
  return (
    <button class="set-back" onClick={p.onClick}>
      <span class="back-chev" aria-hidden="true">
        <Chev back />
      </span>
      {p.label}
    </button>
  );
}

/** A segmented single choice (D76): the chosen one a white surface on its base; stacks when the words don't fit. */
export function Seg<V extends string | number>(p: { label: string; value: V | undefined; options: { v: V; label: string }[]; onPick: (v: V) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const words = p.options.map((o) => o.label).join("\n");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.classList.remove("stack", "two", "sized");
      // D445: a choice whose own words overflow it counts too (the buttons shrink before the row does:
      // To-do sources' "Take it directly" ran into "Don't tell me" at 390).
      const row = el.closest(".chat-row") as HTMLElement | null;
      const wide = () =>
        el.scrollWidth > el.clientWidth + 1 ||
        [...el.children].some((b) => b.scrollWidth > b.clientWidth + 1) ||
        // A choice in a row that is already past the card (a full-width phone track) is no fit,
        // however wide the choice itself grew.
        (!!row && row.scrollWidth > row.clientWidth + 1);
      // D1158: whichever is chosen: its words are bolder, so a track that fitted at rest ran "Gemini
      // (experimental)" into its edge once picked. Measured with each one chosen, a pick never refolds it.
      const words = [...el.children] as HTMLElement[];
      const spill = () => {
        try {
          return words.some((on) => {
            for (const b of words) b.style.fontWeight = b === on ? "700" : "500";
            return wide();
          });
        } finally {
          for (const b of words) b.style.fontWeight = "";
        }
      };
      if (!spill()) return;
      // Long words first take their own width and share the room left: an English "Follow the
      // system" beside Light and Dark fits one track this way, where equal thirds stacked three
      // tall rows for one choice. Only a line that still spills folds.
      el.classList.add("sized");
      if (!spill()) return;
      el.classList.remove("sized");
      // D468: four that don't fit in a line sit two by two while their words fit (发现了就说 stood four
      // lines tall on a phone); else one per line.
      if (el.children.length === 4) {
        el.classList.add("two");
        if (!spill()) return;
        el.classList.remove("two");
      }
      el.classList.add("stack");
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== w) (w = el.clientWidth), fit();
    });
    ro.observe(el);
    // Fonts arriving late change the words' widths.
    document.fonts?.ready.then(fit).catch(() => {});
    return () => ro.disconnect();
  }, [words]);
  return (
    <div class="seg" role="radiogroup" aria-label={p.label} ref={ref}>
      {p.options.map((o) => (
        <button key={String(o.v)} role="radio" aria-checked={o.v === p.value} class={o.v === p.value ? "on" : ""} onClick={() => o.v !== p.value && p.onPick(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * D166: one app a source can read, on the accounts card: a literal rounded square with the app's
 * mark, its label under it (the app, then the account). sel: its detail is open; off: not watched
 * (faded); grey: excluded or unreachable; add: the dashed tile at the tray's end (再连一个).
 */
export function AppTile(p: { label: string; sub?: string; about?: string; sel?: boolean; off?: boolean; grey?: boolean; add?: boolean; onClick: () => void; children?: ComponentChildren }) {
  // about is the whole name (Slack · Nowledge Labs, Inc): what it is called aloud, and on hover when a line is cut short (D192).
  const acc = p.about || spoken(A.L, p.label, p.sub);
  return (
    <button class={`app-tile${p.sel ? " sel" : ""}${p.off ? " off" : ""}${p.grey ? " grey" : ""}${p.add ? " add" : ""}`} aria-label={acc} title={acc} aria-pressed={p.add ? undefined : !!p.sel} onClick={p.onClick}>
      <span class="sq" aria-hidden="true">
        {p.add ? "+" : p.children}
      </span>
      <span class="an" aria-hidden="true">
        {p.label}
      </span>
      {p.sub && (
        <span class="as" aria-hidden="true">
          {p.sub}
        </span>
      )}
    </button>
  );
}

/**
 * D185: one property of a sheet that opens a short list under it (New task's place, branch,
 * computer, who and when): one height, flat on the sunken tint, a caret at its end; open, white
 * with an ink hairline. The Mac's `pill`.
 */
export function Pill(p: { label: string; about: string; open: boolean; onClick: () => void; children: ComponentChildren }) {
  return (
    <button class={`pill${p.open ? " open" : ""}`} aria-label={spoken(A.L, p.about, p.label)} aria-expanded={p.open} onClick={p.onClick}>
      {p.children}
      <svg class="caret" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M2 3.5 5 6.7 8 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  );
}

/** D202: one short choice in a row of them (a model, an effort): the chosen one raised. The Mac's `choice`. */
export function Choice(p: { label: string; on: boolean; onClick: () => void; children: ComponentChildren }) {
  return (
    <button class={`nt-chip${p.on ? " on" : ""}`} role="radio" aria-checked={p.on} aria-label={p.label} onClick={() => !p.on && p.onClick()}>
      {p.children}
    </button>
  );
}

/** The clock mark beside a waiting line (the Mac's `drawClock`): a ring and its two hands, stroked
 *  in the line's own ink, never filled. */
export function ClockMark(p: { size?: number }) {
  const n = p.size ?? 16;
  return (
    <svg class="clock-mark" width={n} height={n} viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 4.5V8l2.5 1.8" />
    </svg>
  );
}

/**
 * D705 (issue 284): the choice mark at a row's trailing edge: an empty ring at rest, filled
 * with the check once picked (the Mac's `choiceMark`). The ring is the affordance a touch screen
 * needs; it is never a hint of its own.
 */
export function ChoiceMark(p: { on: boolean }) {
  return (
    <span class={`choice-mark${p.on ? " on" : ""}`} aria-hidden="true">
      {p.on && (
        <svg viewBox="0 0 14 14" width="11" height="11">
          <path d="M2.5 7.4 5.6 10.4 11.5 3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      )}
    </span>
  );
}

/** D705 (issue 284): a choice row — one of several, a quiet row whose trailing mark is an empty
 *  ring at rest and a filled check once picked (the Mac's `selectRow` quiet). quiet keeps its words
 *  on the surrounding text's edge. */
/** `off`: listed, but not to be chosen; the row itself says why. */
export function SelectRow(p: { label: string; on: boolean; off?: boolean; onClick: () => void; quiet?: boolean; children: ComponentChildren }) {
  return (
    <button type="button" class={`select-row${p.on ? " on" : ""}${p.quiet ? " quiet" : ""}`} role="radio" aria-checked={p.on} aria-label={p.label} disabled={p.off} onClick={() => !p.on && p.onClick()}>
      <span class="select-row-words">{p.children}</span>
      {!p.off && <ChoiceMark on={p.on} />}
    </button>
  );
}

/** D1276: one of a few to go on from (the step a new task starts at), the whole row its button, its chevron saying
 *  that it leads on. The Mac's `goRow`. */
export function GoRow(p: { onClick: () => void; autoFocus?: boolean; children: ComponentChildren }) {
  return (
    <button type="button" class="go-row" onClick={p.onClick} autoFocus={p.autoFocus}>
      {p.children}
      <Chev />
    </button>
  );
}

/** D185: one choice in the list a Pill opens: the chosen one sunken with a check, off greyed. The Mac's `menuRow`. */
export function MenuRow(p: { label: string; on: boolean; off?: boolean; why?: string; onClick: () => void; children: ComponentChildren }) {
  return (
    <button class={`menu-row${p.on ? " on" : ""}`} role="radio" aria-checked={p.on} aria-label={p.label} disabled={p.off} title={p.why} onClick={p.onClick}>
      <span class="mr-body">{p.children}</span>
      {p.on && (
        <svg class="mr-check" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M2.5 7.4 5.6 10.4 11.5 3.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      )}
    </button>
  );
}

/** A group of separate facts (D291): each its own small element, spaced by a gap token and free to
 *  wrap, never one string joined by "·". Empty facts drop out; nothing renders when none is left.
 *  A fact with a role of its own (a state word with its dot, a time) is passed as an element. */
export function Facts(p: { items: (ComponentChildren | false | null | undefined)[]; class?: string }) {
  const xs = p.items.filter((x) => x !== false && x != null && x !== "");
  if (!xs.length) return null;
  return <span class={`facts${p.class ? ` ${p.class}` : ""}`}>{xs.map((x, i) => <span key={i}>{x}</span>)}</span>;
}

/** D642: one drawn mark per kind of Go card (design/ui.md "Shared controls"; the same 20-grid
 *  family as Done for you's pictures, D314). Monochrome, stroked, never a filled tile or an emoji.
 *  The calendar's mark is `CalLeaf` below, because a date is the thing. */
export function KindMark(p: { kind: string; size?: number; class?: string }) {
  return (
    <svg class={`kind-mark${p.class ? ` ${p.class}` : ""}`} width={p.size ?? 18} height={p.size ?? 18} viewBox="0 0 20 20" aria-hidden="true">
      <path d={ASK_KIND_GLYPHS[p.kind] ?? ASK_KIND_GLYPHS.ask!} fill="none" stroke="currentColor" stroke-width={ASK_KIND_STROKE} stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/** D642: a calendar entry's date leaf: the month on a band, the day large, the weekday under it.
 *  A small clay tile standing on its own 2-pt base; the calendar's own colour is the dot on the band,
 *  never a bar. done: a drawn check; cancel: a quiet strike through the day; failed: a cross. */
export function CalLeaf(p: { month: string; day: string; weekday: string; color?: string; state?: "open" | "done" | "failed" | "cancel"; class?: string }) {
  const state = p.state ?? "open";
  const style = p.color && /^#[0-9a-f]{3,8}$/i.test(p.color) ? { "--cal-color": p.color } : undefined;
  return (
    <span class={`cal-leaf ${state}${p.class ? ` ${p.class}` : ""}`} style={style} aria-hidden="true">
      <span class="cal-leaf-band">
        <span>{p.month}</span>
        <i class="cal-leaf-dot" />
      </span>
      <span class="cal-leaf-day">{p.day}</span>
      <span class="cal-leaf-wd">{p.weekday}</span>
      {state === "done" && (
        <span class="cal-leaf-badge done">
          <svg width="11" height="11" viewBox="0 0 12 12">
            <path d="M2.4 6.3l2.3 2.3 4.9-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
      )}
      {state === "failed" && (
        <span class="cal-leaf-badge failed">
          <svg width="10" height="10" viewBox="0 0 12 12">
            <path d="M3.4 3.4l5.2 5.2M8.6 3.4l-5.2 5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </span>
      )}
      {state === "cancel" && (
        <svg class="cal-leaf-strike" viewBox="0 0 56 60" preserveAspectRatio="none" aria-hidden="true">
          <line x1="14" y1="24" x2="38" y2="50" />
        </svg>
      )}
    </span>
  );
}

/** D289: a row that opens more under it (a source's service, a setup's step): its tile, words and
 *  chevron are the button; a switch may stand apart at its right edge. The Mac's `openRow`.
 *  Settings sweep 2: the line is the closed row's state, so it goes while the row is open (what
 *  opens under it says it); keep holds a line that names the row (Slack / Slack bot) or says what
 *  nothing under it repeats (做事的's allowance), the Mac's `openRowKept`. */
/** An email address with a break opportunity after its @, so a narrow row wraps it as
 *  weyl.gu@ / gmail.com rather than at the domain's dot (weyl.gu@gmail. / com); a domain's own
 *  hyphen stays a break (keeping a domain whole as one block made w@ / nowledge- / labs.ai three
 *  lines). Anything else as it is. */
function atBreak(s: string): ComponentChildren {
  const i = s.indexOf("@");
  if (i <= 0 || i === s.length - 1 || /\s/.test(s)) return s;
  return (
    <>
      {s.slice(0, i + 1)}
      <wbr />
      {s.slice(i + 1)}
    </>
  );
}

/** `end` (Settings P2, ui.md row-as-action): the chevron at the row's trailing edge, as 伙伴们's
 *  RowAct rows draw it, for a pane whose rows stand under those (伙伴 / Partner). */
export function OpenRow(p: { tile: ComponentChildren; title: string; line?: string; keep?: boolean; warn?: boolean; end?: boolean; state?: { text: string; tone?: "done" | "bad" }; open: boolean; onClick: () => void; sw?: { label: string; on: boolean; onChange: (v: boolean) => void } }) {
  const line = p.open && !p.keep ? undefined : p.line;
  return (
    <div class="g-open-row">
      <button class="g-open" aria-expanded={p.open} onClick={p.onClick}>
        {p.tile}
        <span class="grow">
          <b>
            {/* D857: the title is its own piece that may wrap inside a long address, so its
                chevron never runs into the switch at 320 (ada.l@example.com ›). */}
            {/* Settings P2: an address breaks after its @ (weyl.gu@ / gmail.com), never mid-domain. */}
            <span class="g-open-t">{atBreak(p.title)}</span>
            {!p.end && <Chev open={p.open} />}
          </b>
          {/* The settings sweep: a line of several facts (做事的's allowance per agent) is one fact
              per line, never one run-on line; the Mac's openRow. */}
          {line &&
            line.split("\n").map((l, i) => (
              <small key={i} class={p.warn ? "warn" : undefined}>
                {l}
              </small>
            ))}
        </span>
        {p.end && (
          <span class="g-open-end">
            <Chev open={p.open} />
          </span>
        )}
      </button>
      {p.state && <span class={`g-state${p.state.tone ? ` tone-${p.state.tone}` : ""}`}>{p.state.text}</span>}
      {p.sw && <Switch label={p.sw.label} on={p.sw.on} onChange={p.sw.onChange} />}
    </div>
  );
}

/** Batch B: a row whose whole body is the act (伙伴们's rows: the row opens that partner's edit
 *  in place; 正在聊 and its chevron sit at its trailing edge). `open` is the row's opened state,
 *  for the chevron and for a reader. The Mac's `actRow` (`settings_rows.go`). */
export function RowAct(p: { label: string; open?: boolean; children: ComponentChildren; onClick: () => void }) {
  return (
    <button type="button" class="g-row-act" aria-label={p.label} aria-expanded={p.open} onClick={p.onClick}>
      {p.children}
    </button>
  );
}

/** The one switch alone at a row's right edge, its words being the row's own (D289, D295). */
export function Switch(p: { label: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label class="switch bare">
      <input type="checkbox" role="switch" aria-label={p.label} checked={p.on} disabled={p.disabled} onChange={(e) => p.onChange((e.target as HTMLInputElement).checked)} />
    </label>
  );
}

/** D403: words someone may edit in place before they go out (a reply in a find): a sunken well that grows with its text up to 40vh, no grip (as D385's notes); CSS field-sizing does it where the browser can. */
export function TextBox(p: { value: string; label: string; lang?: string; class?: string; placeholder?: string; rows?: number; /** D1285: code: nothing corrects it as they type. */ code?: boolean; onKeyDown?: (e: KeyboardEvent) => void; onInput: (v: string) => void }) {
  const fit = (el: HTMLTextAreaElement | null) => {
    if (!el || CSS.supports?.("field-sizing", "content")) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, window.innerHeight * 0.4)}px`;
  };
  return (
    <textarea class={`textbox${p.class ? ` ${p.class}` : ""}`} value={p.value} rows={p.rows ?? 2} lang={p.lang} aria-label={p.label} placeholder={p.placeholder} {...(p.code ? { spellcheck: false, autoCapitalize: "off", autoCorrect: "off", autoComplete: "off" } : {})} onKeyDown={p.onKeyDown} ref={fit} onInput={(e) => (fit(e.target as HTMLTextAreaElement), p.onInput((e.target as HTMLTextAreaElement).value))} />
  );
}

/** D536: one line of words someone types (a partner's name, what it looks after): 44 tall, a hairline
 *  that becomes the one accent ring while typing in it (never the page's outer focus ring on top).
 *  The Mac's `lineField`. */
export function Field(p: { value: string; label: string; placeholder?: string; maxLength?: number; autoFocus?: boolean; strong?: boolean; onInput: (v: string) => void; onKeyDown?: (e: KeyboardEvent) => void; onBlur?: () => void }) {
  return (
    <input
      class={`field${p.strong ? " strong" : ""}`}
      value={p.value}
      aria-label={p.label}
      placeholder={p.placeholder}
      maxLength={p.maxLength}
      autoFocus={p.autoFocus}
      onInput={(e) => p.onInput((e.target as HTMLInputElement).value)}
      onKeyDown={p.onKeyDown}
      onBlur={p.onBlur}
    />
  );
}

/** D663: a find field: the sunken 40 (44 under a finger) track with a drawn lens, the words, and a
 *  drawn clear × once there are words. On hand's Find and 找设置 / Find a setting wear it; the
 *  Mac's `findBox`. Esc with words clears them and stops there (the sheet stays open). */
export function FindField(p: { value: string; label: string; id?: string; class?: string; inputRef?: Ref<HTMLInputElement>; onInput: (v: string) => void; onKeyDown?: (e: KeyboardEvent) => void }) {
  return (
    <label class={`find-field${p.class ? ` ${p.class}` : ""}`}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
        <circle cx="7" cy="7" r="4.4" />
        <path d="M10.3 10.3 13.5 13.5" />
      </svg>
      <input
        id={p.id}
        ref={p.inputRef}
        type="search"
        enterKeyHint="go"
        value={p.value}
        placeholder={p.label}
        aria-label={p.label}
        autocomplete="off"
        spellcheck={false}
        onInput={(e) => p.onInput(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && p.value) return void (e.stopPropagation(), e.preventDefault(), p.onInput(""));
          p.onKeyDown?.(e);
        }}
      />
      {p.value && (
        <button type="button" class="find-clear" aria-label={t("setfind.clear")} onClick={(e) => (e.preventDefault(), p.onInput(""), (e.currentTarget.parentElement?.querySelector("input") as HTMLInputElement | null)?.focus())}>
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
          </svg>
        </button>
      )}
    </label>
  );
}

/** D457: one part of a path's breadcrumb that steps back there (the folder browser's). */
export function CrumbStep(p: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={p.onClick}>
      {p.label}
    </button>
  );
}

/** D457: a row of a list walked with the keys (↑↓): `at` is the row the keys are on; hovering moves it there. */
export function OptionRow(p: { at: boolean; class?: string; onClick: () => void; onHover?: () => void; children: ComponentChildren }) {
  return (
    <button type="button" role="option" aria-selected={p.at} class={`${p.class ?? ""}${p.at ? " at" : ""}`} onClick={p.onClick} onMouseMove={p.onHover}>
      {p.children}
    </button>
  );
}

/** D519: a section's name over its card, the quiet label On hand's sections wear (a heading). */
export function SectionHead(p: { label: string; end?: ComponentChildren }) {
  return (
    <h2 class="sec-head">
      <span class="nm">{p.label}</span>
      {p.end && <span class="end">{p.end}</span>}
    </h2>
  );
}

/** D519: a small state word on its own tint (an Auto's 运行中, 1 件在等你, 从 11 月 22 日起): on, needs, or plain. */
/** D542: a Tag's tint: on (done), needs, and the other states' own (working, waiting, failed); plain sunken. */
export type TagTone = "on" | "needs" | "working" | "waiting" | "failed" | "";
export function Tag(p: { text: string; tone?: TagTone }) {
  // The title carries the whole word once the chip clips it (D715, tapnow).
  return (
    <span class={`tag${p.tone ? ` ${p.tone}` : ""}`} title={p.text}>
      {p.text}
    </span>
  );
}

/** A quiet chip that is itself a small button (D685, D677 (2): 「旁边还有 1 个」 over the
 *  folded columns): a sunken clay pill 30 tall in the muted ink, the accent when open. Never a
 *  grey button: it stays quieter than the one clay verb beside it. The Mac's `chipButton`.
 *  D722: `close` draws the small × after the words (the subject lens's chip: the whole
 *  pill is one press and leaves the lens; the × is its affordance, never a second target). */
export function ChipButton(p: { label: string; about?: string; on?: boolean; close?: boolean; /** It opens a menu: `on` is whether it is open. */ menu?: boolean; /** D1194: a drawn mark before the words, and a quieter word after them. */ mark?: ComponentChildren; note?: string; btnRef?: Ref<HTMLButtonElement>; onClick: () => void }) {
  const cut = p.close || !!p.mark || !!p.note;
  return (
    <button ref={p.btnRef} type="button" class={`chip-btn${p.on ? " on" : ""}${cut ? " close" : ""}`} aria-label={p.about || p.note ? spoken(A.L, p.label, p.note, p.about) : p.label} aria-pressed={p.menu ? undefined : p.on} aria-haspopup={p.menu ? "menu" : undefined} aria-expanded={p.menu ? !!p.on : undefined} title={p.about} onClick={p.onClick}>
      {p.mark}
      {cut ? <span class="cw" dir="auto">{p.label}</span> : p.label}
      {p.note && <span class="cn">{p.note}</span>}
      {p.close && (
        <svg class="chip-x" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 2l6 6M8 2 2 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
      )}
    </button>
  );
}

/**
 * D1134 — what goes out on a Go, exactly: who and what about, a quiet label before each, then the
 * words whole. The card's question stands above it and its files below.
 */
export function GoesOutBox({ goes }: { goes: import("@ducter/protocol/src/connection-files.ts").GoesOut }) {
  return (
    <div class="goes" dir="auto">
      {goes.facts.length > 0 && (
        <dl>
          {goes.facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {goes.text && <p>{goes.text}</p>}
    </div>
  );
}

/** One change on a ChangeBox: a line that comes or goes, or a setting from one value to another. */
export interface Change {
  /** 加上 / Added, or the setting's name. */
  label: string;
  /** The heading the line stands under. */
  place?: string;
  /** The words, or the setting's new value. */
  text: string;
  /** The words cut short, when they are long. */
  short?: string;
  gone?: boolean;
  from?: string;
}

/**
 * D1221 — what a Go changes, on the card under its question: each change under a small label, what goes
 * struck, what comes in strong ink; the rest behind one line with a count, opened in place. A long line
 * is cut with the way to see it whole.
 */
export function ChangeBox(p: { shown: Change[]; folded: Change[]; more: string; less: string; whole: string; about: string; notes?: string[]; open: boolean; onToggle: () => void }) {
  return (
    <div class="chg" dir="auto">
      <ChangeLines items={p.shown} whole={p.whole} />
      {p.open && p.folded.length > 0 && <ChangeLines items={p.folded} whole={p.whole} quiet />}
      {p.notes?.map((n) => <p key={n} class="chg-note">{n}</p>)}
      {p.folded.length > 0 && <TextLink class="chg-more" label={p.open ? p.less : p.more} about={p.about} expanded={p.open} onClick={p.onToggle} />}
    </div>
  );
}

function ChangeLines({ items, whole, quiet }: { items: Change[]; whole: string; quiet?: boolean }) {
  const [seen, setSeen] = useState<number[]>([]);
  return (
    <ul class={quiet ? "quiet" : undefined}>
      {items.map((x, i) => {
        const prev = items[i - 1];
        const cut = x.short && !seen.includes(i);
        return (
          <li key={i}>
            {(!prev || prev.label !== x.label || prev.place !== x.place) && (
              <small>
                <b>{x.label}</b>
                {x.place && <span>{x.place}</span>}
              </small>
            )}
            {x.from && <del>{x.from}</del>}
            {x.gone ? <del>{cut ? x.short : x.text}</del> : <span class="to">{cut ? x.short : x.text}</span>}
            {cut && <TextLink label={whole} about={x.short} onClick={() => setSeen([...seen, i])} />}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * D722 — 前因后果 / How we got here: a needs-you card's one quiet line, above its question.
 * Collapsed it says the person's own words that started this subject, with when, and how many
 * steps happened since; a press opens the timeline in place (the newest step ends just above the
 * question). Each entry its own element, a caption and its words, never dot-joined (D291). Words
 * come from `backstoryWords` (packages/protocol/src/backstory.ts), the facts from the Log.
 */
export function BackstoryLine(p: { quote: string; count?: string; open: boolean; label: string; onToggle: () => void; children?: ComponentChildren }) {
  return (
    <div class={`bk${p.open ? " open" : ""}`}>
      <button type="button" class="bk-line" aria-expanded={p.open} aria-label={p.label} onClick={p.onToggle}>
        <span class="bk-quote">{p.quote}</span>
        {p.count && <span class="bk-count">{p.count}</span>}
        <Chev open={p.open} />
      </button>
      {p.open && <div class="bk-tl" role="list">{p.children}</div>}
    </div>
  );
}

/**
 * D722: one step of the backstory timeline — its own element: a caption (who and when) and
 * the words, apart. A step with a place in the conversation is one press that goes there and is
 * found (a report step has no channel seq: it stays a line). The Mac's `backstoryStep`.
 */
export function BackstoryStep(p: { lead: string; words: string; about?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span class="bk-lead">{p.lead}</span>
      <span class="bk-words">{p.words}</span>
    </>
  );
  return p.onClick ? (
    <button type="button" class="bk-step" role="listitem" aria-label={p.about} onClick={p.onClick}>
      {inner}
    </button>
  ) : (
    <div class="bk-step" role="listitem">
      {inner}
    </div>
  );
}

/** D519: a list's time column: one line, tabular figures, one fixed width, so the rows line up (today
 *  its clock, else its day: format.ts colTime). */
export function TimeCol(p: { at: string; text: string }) {
  return (
    <time class="time-col" dateTime={p.at}>
      {p.text}
    </time>
  );
}

/**
 * D533, D592: a rule row changed in place (a Keep's 怎么做): at rest, when it may change, the whole row is the button with the drawn chevron at the name's
 * right while it may change, its value lines and a muted one. Open: the control in the slot under
 * the name, then 保存 / Save (primary, first, on the left) and 取消 / Cancel; Enter saves, Escape cancels. `error`
 * stands under the control in the failed ink; `busy` says the change is on its way.
 */
export function EditRow(p: {
  label: string;
  values: string[];
  muted?: string;
  editable: boolean;
  open: boolean;
  busy?: boolean;
  /** D611: the primary action's name when it isn't 保存 / Save (a path is 搬过去 / Move it). */
  saveLabel?: string;
  busyLabel?: string;
  mono?: boolean;
  error?: string;
  onOpen: () => void;
  onSave: () => void;
  onCancel: () => void;
  children?: ComponentChildren;
  /** A foot of the row's own (the doorbell's quiet actions and one primary Done): replaces 保存/取消. */
  foot?: ComponentChildren;
  /** D829: a row that opens a page elsewhere (a Keep's file on GitHub): the same row, a link, its chevron. */
  href?: string;
  /** D893: the values (by index) that are a quiet fact about the one before (a channel's count), muted. */
  soft?: number[];
  /** D1145: with nothing to edit, the row's one action, a button at its right end (登录 / Sign in); onOpen does it. */
  act?: string;
}) {
  if (p.act && !p.editable && !p.open)
    return (
      <div class="edit-row er-act">
        <span class="grow">
          <span class="er-head">
            <span class="k">{p.label}</span>
          </span>
          {p.values.map((v) => (
            <span key={v} class="v">
              {v}
            </span>
          ))}
          {p.muted && <span class="v m">{p.muted}</span>}
        </span>
        <Btn kind="secondary" size="sm" label={p.act} about={p.label} onClick={p.onOpen} />
      </div>
    );
  if (p.href && !p.editable)
    return (
      <a class="edit-row er-btn" href={p.href} target="_blank" rel="noopener noreferrer" aria-label={spoken(A.L, p.label, ...p.values, p.muted)}>
        <span class="er-head" aria-hidden="true">
          <span class="k">{p.label}</span>
          <Chev />
        </span>
        {p.values.map((v, i) => (
          <span key={v} class={`v${p.mono ? " mono" : ""}${p.soft?.includes(i) ? " m" : ""}`} aria-hidden="true">
            {v}
          </span>
        ))}
        {p.muted && (
          <span class="v m" aria-hidden="true">
            {p.muted}
          </span>
        )}
      </a>
    );
  // D592: at rest, a row that may change is one button (iOS Settings' way, never a lone 改): its name
  // with the drawn chevron at the right, its values; the one row hover (D529); 修改「…」 for a reader.
  if (p.editable && !p.open)
    return (
      <button type="button" class="edit-row er-btn" aria-label={spoken(A.L, t("keep.edit.about", p.label), ...p.values, p.muted)} onClick={p.onOpen}>
        <span class="er-head" aria-hidden="true">
          <span class="k">{p.label}</span>
          <Chev />
        </span>
        {p.values.map((v, i) => (
          <span key={v} class={`v${p.mono ? " mono" : ""}${p.soft?.includes(i) ? " m" : ""}`} aria-hidden="true">
            {v}
          </span>
        ))}
        {p.muted && (
          <span class="v m" aria-hidden="true">
            {p.muted}
          </span>
        )}
      </button>
    );
  return (
    <div
      class={`edit-row${p.open ? " open" : ""}`}
      onKeyDown={(e) => {
        if (!p.open) return;
        if (e.key === "Escape") e.stopPropagation(), p.onCancel();
        if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLAnchorElement)) e.preventDefault(), p.onSave();
      }}
    >
      <span class="er-head">
        <span class="k">{p.label}</span>
      </span>
      {!p.open &&
        p.values.map((v, i) => (
          <span key={v} class={`v${p.mono ? " mono" : ""}${p.soft?.includes(i) ? " m" : ""}`}>
            {v}
          </span>
        ))}
      {!p.open && p.muted && <span class="v m">{p.muted}</span>}
      {p.open && (
        <>
          <div
            class="er-slot"
            ref={(el) => {
              // Open: the keys are the row's at once (Escape cancels, Enter saves), even when its control is a choice, not a field.
              if (el && !el.closest(".edit-row")?.contains(document.activeElement)) (el.querySelector<HTMLElement>("input, textarea, [aria-checked=true], button") ?? el).focus({ preventScroll: true });
            }}
          >
            {p.children}
          </div>
          {p.error && (
            <p class="er-err" role="alert">
              {p.error}
            </p>
          )}
          {p.foot !== undefined ? (
            <div class="er-acts er-foot">{p.foot}</div>
          ) : (
            <span class="er-acts">
              <Btn kind="primary" size="sm" label={p.busy ? (p.busyLabel ?? t("keep.edit.saving")) : (p.saveLabel ?? t("keep.edit.save"))} disabled={p.busy} onClick={p.onSave} />
              <Btn kind="text" size="sm" label={t("keep.edit.cancel")} onClick={p.onCancel} />
            </span>
          )}
        </>
      )}
    </div>
  );
}

/** D533: a whole number with its unit word after it ([45] 分钟一轮), on D536's Field: digits only; the caller checks its range. */
export function NumberField(p: { value: string; label: string; unit: string; autoFocus?: boolean; onInput: (v: string) => void }) {
  return (
    <span class="num-field">
      <Field value={p.value} label={p.label} maxLength={5} autoFocus={p.autoFocus} onInput={(v) => p.onInput(v.replace(/[^\d]/g, "").slice(0, 5))} />
      <span class="unit">{p.unit}</span>
    </span>
  );
}

/** D521: a drawn glyph alone as a button (a row's 停下 / Stop): its name the tooltip and the label,
 *  the hit area the row's height (28, 44 on a phone), the glyph in the muted ink, warming under the
 *  pointer (danger: the failed ink). The Mac's `iconButton`. */
export function IconBtn(p: { label: string; about?: string; tip?: string; pressed?: boolean; cls?: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: ComponentChildren }) {
  // tip: the tooltip when it says more than the name (its key, D567's 铺满 ⌘Return); pressed: a toggle's state.
  return (
    <button type="button" class={`icon-btn${p.danger ? " danger" : ""}${p.cls ? ` ${p.cls}` : ""}`} title={p.tip ?? p.label} aria-label={p.about ? spoken(A.L, p.label, p.about) : p.label} aria-pressed={p.pressed} disabled={p.disabled} onClick={p.onClick}>
      {p.children}
    </button>
  );
}

/**
 * D521: one dense row of a quiet tray (the opened task's 后台 / In the background): a drawn mark,
 * its words cut with an ellipsis (the whole in the tooltip), its facts at the right edge in mono
 * (a time, a state), an optional chevron when it opens (open: what it holds, under it), and an
 * optional action apart at its far right (an IconBtn). head: the tray's own head row (stronger
 * words). goes (D591): the row goes elsewhere (a task), its chevron pointing on, never expanded. The
 * Mac's `trayRow`.
 */
export function TrayRow(p: { mark?: ComponentChildren; markAbout?: string; words: string; /** D813: what a tap does, spoken (a row that goes: 打开它的对话，{words}). */ about?: string; head?: boolean; tone?: string; side?: ComponentChildren; open?: boolean; goes?: boolean; onClick?: () => void; act?: ComponentChildren; children?: ComponentChildren }) {
  const inner = (
    <>
      {p.mark && (
        <span class="tray-mark" role={p.markAbout ? "img" : undefined} aria-label={p.markAbout} title={p.markAbout}>
          {p.mark}
        </span>
      )}
      <span class="tray-words" title={p.words}>
        {p.words}
      </span>
      {p.side && <span class="tray-side">{p.side}</span>}
      {p.onClick && (p.open !== undefined || p.goes) && <Chev open={!!p.open} cls="tray-chev" />}
    </>
  );
  return (
    <div class={`tray-row${p.head ? " head" : ""}${p.tone ? ` ${p.tone}` : ""}${p.act !== undefined ? " has-act" : ""}`}>
      <div class="tray-line">
        {p.onClick ? (
          <button type="button" class="tray-main" aria-expanded={p.open} aria-label={p.about} aria-current={p.tone?.split(" ").includes("here") ? "true" : undefined} onClick={p.onClick}>
            {inner}
          </button>
        ) : (
          <span class="tray-main">{inner}</span>
        )}
        {p.act !== undefined && <span class="tray-act">{p.act}</span>}
      </div>
      {p.open && p.children}
    </div>
  );
}

/**
 * D532: a system notice, the app speaking (design/ui.md "Notices"; the Mac's `notice`): a slim strip
 * just above the composer, a sunken tint (done, alert: their own surfaces), a drawn glyph at its
 * start, 13/12px words, small buttons at its end.
 */
export function Notice(p: { tone?: "info" | "done" | "alert"; glyph?: "pebble"; title?: string; body?: string; sub?: string; /** D1212: what opens under its words (which ones). */ more?: ComponentChildren; actions?: ComponentChildren; class?: string }) {
  return (
    <div class={`notice ${p.tone ?? "info"}${p.class ? ` ${p.class}` : ""}`} role={p.tone === "alert" ? "alert" : "status"}>
      {p.glyph === "pebble" && (
        <svg class="notice-g" viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
          <ellipse cx="9" cy="11" rx="7" ry="5.4" fill="var(--ink-muted)" opacity="0.45" />
          <ellipse cx="9" cy="9.6" rx="7" ry="5.4" fill="var(--ink-muted)" />
          <ellipse cx="7.2" cy="7.6" rx="2.6" ry="1.3" fill="var(--surface)" opacity="0.35" />
        </svg>
      )}
      <div class="notice-w">
        {p.title && <b>{p.title}</b>}
        {p.body && <span>{p.body}</span>}
        {p.sub && <small>{p.sub}</small>}
        {p.more}
      </div>
      {p.actions && <div class="notice-a">{p.actions}</div>}
    </div>
  );
}

// ---------- D530: the opened task's steps ----------

const StackMark = () => (
  <svg class="g" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
    <path d="M3 4.5h10M3 8h10M3 11.5h6" />
  </svg>
);

/** D530: a turn's work under one quiet line: the drawn stack (the shared spinner while it works),
 *  "12 步，3 条消息", a small × in the failed ink with how many failed, the chevron, and a hairline on
 *  to the column's edge. The Mac's workHead. */
export function WorkHead(p: { words: string; failed: number; live?: boolean; open: boolean; onClick: () => void; /** D677: the work's counts after its words (files edited, commands run, how long), each its own element. */ facts?: string[] }) {
  const failed = p.failed > 0 ? t("work.failed", p.failed) : "";
  const facts = (p.facts ?? []).filter(Boolean);
  return (
    <button type="button" class={`work-head${p.open ? " open" : ""}${facts.length ? " counted" : ""}`} aria-expanded={p.open} aria-label={spoken(A.L, p.words, ...facts, failed)} onClick={p.onClick}>
      <StackMark />
      <span class="words">{p.words}</span>
      {facts.map((f) => (
        <span key={f} class="wf">
          {f}
        </span>
      ))}
      {failed && (
        <span class="failed" title={failed} aria-hidden="true">
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <path d="M3.5 3.5l5 5M8.5 3.5l-5 5" />
          </svg>
          {p.failed}
        </span>
      )}
      <Chev open={p.open} />
    </button>
  );
}

/** D530: a step's object in mono on the inline code tint: one line, cut with an ellipsis, its whole
 *  on hover. Never pressable on its own. The Mac's stepChip. */
export function CodeChip(p: { text: string; title?: string }) {
  return (
    <code class="chip-code" title={p.title ?? p.text}>
      {p.text}
    </code>
  );
}

const PageMark = () => (
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
    <path d="M2.5 1.5h4.8l2.2 2.2v6.8h-7z M4.5 6h3M4.5 8.2h3" />
  </svg>
);
const PictureMark = () => (
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round">
    <path d="M1.5 2.5h9v7h-9z M1.5 8.5l3-2.8 2.2 2 1.3-1 2.5 1.8" />
    <circle cx="8" cy="4.6" r="0.9" fill="currentColor" stroke="none" />
  </svg>
);

/** D530: a file a step read or edited: its kind's small mark and its name in mono on the inline code
 *  tint, its tail on hover; with onOpen it opens the file inside Ducter (D356's viewer). The Mac's
 *  fileChip. */
export function FileChip(p: { name: string; tail: string; picture?: boolean; cls?: string; onOpen?: () => void }) {
  const cls = `chip-file${p.cls ? ` ${p.cls}` : ""}`;
  const inner = (
    <>
      {p.picture ? <PictureMark /> : <PageMark />}
      <span>{p.name}</span>
    </>
  );
  return p.onOpen ? (
    <button
      type="button"
      class={cls}
      title={p.tail}
      aria-label={t("file.open", p.name)}
      onClick={(e) => {
        e.stopPropagation();
        p.onOpen!();
      }}
    >
      {inner}
    </button>
  ) : (
    <span class={cls} title={p.tail}>
      {inner}
    </span>
  );
}

/** D530: a key drawn in its cap and what it does, in the small muted type: the working composer's
 *  「↩ 插一句」 and 「⌥↩ 等它做完再说」. Keys are drawn, never typed glyphs. The Mac's keyHint. */
export function KeyHint(p: { opt?: boolean; words: string }) {
  return (
    <span class="key-hint">
      <kbd aria-hidden="true">
        {p.opt && (
          <svg width="11" height="11" viewBox="0 0 12 12">
            <path d="M1.5 3h3l3.3 6h2.7M7.2 3h3.3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        )}
        <svg width="11" height="11" viewBox="0 0 12 12">
          <path d="M10 2.5v4H3M5 4.5 3 6.5l2 2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </kbd>
      {p.words}
    </span>
  );
}

/** D544: a slim clay pill on the reading measure: a 24 mark, then its facts (the lead in ink, one in
 *  the needs ink, the rest muted; each its own element, D291), the whole one action. The Mac's
 *  factPill (shared.go). */
export function FactPill(p: { mark: ComponentChildren; facts: { text: string; lead?: boolean; needs?: boolean }[]; label: string; on: boolean; onClick: () => void }) {
  return (
    <button class={`fact-pill${p.on ? " on" : ""}`} tabIndex={p.on ? 0 : -1} aria-hidden={!p.on} onClick={p.onClick} aria-label={p.label}>
      <span class="fp-mk" aria-hidden="true">
        {p.mark}
      </span>
      {p.facts.map((f, i) => (
        <span key={i} class={f.lead ? "fp lead" : f.needs ? "fp needs" : "fp"} aria-hidden="true">
          {f.text}
        </span>
      ))}
    </button>
  );
}

/** D578: a click a task's link leaves to the browser (a new tab or window): ⌘ or Ctrl, Shift, or a
 *  button other than the first; never in the iPhone and Android apps, whose web view has no tabs. */
export const newTabClick = (e: Pick<MouseEvent, "metaKey" | "ctrlKey" | "shiftKey" | "button">, app: boolean): boolean =>
  !app && (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0);

/**
 * D578: a task's row as a real link to it (#task=<id>), so middle-click, ⌘-click and Copy Link work
 * as on any page, and the address shows on hover. A plain click opens it in place (onOpen). A row that
 * takes a modified click itself (On hand's ⌘-click and Shift-click to pick, D216) says so in onPick,
 * which runs first; a middle-click still opens a tab there. Space opens it, as on the button it was.
 */
export function TaskLink(p: { id: string; full?: boolean; href?: string; class?: string; title?: string; label?: string; current?: boolean; onOpen: () => void; onPick?: (e: MouseEvent) => boolean; children: ComponentChildren }) {
  return (
    <a
      class={`task-link${p.class ? ` ${p.class}` : ""}`}
      href={p.href ?? routeHash({ name: "task", id: p.id, ...(p.full ? { full: true } : {}) })}
      title={p.title}
      aria-label={p.label}
      aria-current={p.current ? "page" : undefined}
      onClick={(e) => {
        if (p.onPick?.(e)) return void e.preventDefault();
        if (newTabClick(e, inApp())) return;
        e.preventDefault();
        p.onOpen();
      }}
      onKeyDown={(e) => {
        if (e.key !== " ") return;
        e.preventDefault();
        (e.currentTarget as HTMLElement).click();
      }}
    >
      {p.children}
    </a>
  );
}

/** The bar's way back (‹ 对话, ‹ 任务): the one drawn back mark, 18. */
export const BackGlyph = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M11 4L6 9l5 5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

/** D599: copy this text now, with the light tap; a refusal says how to pick it by hand. */
const copyNow = (text: string, done: (ok: boolean) => void) => void copyAndSay(text, (ok) => (ok ? done(true) : (A.toast(A.L.t("dsi.copy.failed")), done(false))));

/** D599: the one copy button's state: 复制 → 已复制 for a moment. */
function useCopied(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  return [
    copied,
    (text: string) =>
      copyNow(text, (ok) => {
        if (!ok) return;
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1600);
      }),
  ];
}

/**
 * D599: a one-time code to type on another page (登录 GitHub's 8694-B656): the code large in mono on
 * the sunken tint, selectable as a whole, and 复制 / Copy beside it that says 已复制 / Copied. `copied`
 * lets the card's Open show it copied too; `off` is a code that ran out (faded, no Copy). The Mac's
 * codeToCopy.
 */
export function CodeToCopy(p: { code: string; label: string; copied?: boolean; off?: boolean; onCopy?: () => void }) {
  const [copied, copy] = useCopied();
  const shown = copied || p.copied;
  return (
    <div class={`otc${p.off ? " off" : ""}`} role="group" aria-label={p.label}>
      <code translate={false}>{p.code}</code>
      {!p.off && <Btn kind="secondary" label={A.L.t(shown ? "dsi.copied" : "dsi.copy")} about={p.code} onClick={() => (copy(p.code), p.onCopy?.())} />}
    </div>
  );
}

/** D599: one piece of code in an ask's words: tap copies it; the drawn mark turns to the check. */
function CopyCode({ text }: { text: string }) {
  const [copied, copy] = useCopied();
  return (
    <button type="button" class={`ask-code${copied ? " done" : ""}`} aria-label={A.L.t(copied ? "dsi.copied" : "ask.copy", text)} onClick={() => copy(text)}>
      <code translate={false}>{text}</code>
      <span class="g" aria-hidden="true" dangerouslySetInnerHTML={{ __html: copied ? CHECK_GLYPH : COPY_GLYPH }} />
    </button>
  );
}

/**
 * D599: an ask's words as the person reads them (ask-text.ts): selectable, its links real links that
 * open in the browser (Safari on an iPhone), each code its own piece copied with one tap. The Mac's
 * askText.
 */
export function AskText({ text }: { text: string }) {
  return (
    <span class="ask-said">
      {askTokens(text).map((p, i) =>
        p.kind === "link" ? (
          <a key={i} class="ask-link" href={p.text} target="_blank" rel="noopener noreferrer">
            {p.label ?? p.text}
          </a>
        ) : p.kind === "code" ? (
          <CopyCode key={i} text={p.text} />
        ) : (
          p.text
        ),
      )}
    </span>
  );
}

/**
 * D662 (private research, 2026-11-27 §3.5): one row of the dense table (列表 / List). A shared control so the
 * list view draws no row of its own: 32 pt, the keys' row outlined, a picked row's own tint, the
 * whole row one click that opens it (⌘-click and Shift-click pick: the caller says through onPick).
 * It holds cells, not a title: the columns and their order belong to the list (the shared table
 * row keeps the row, never the table's meaning).
 */
/** D676: how long a finger rests on a row before it picks it (no hover on a phone). */
export const HOLD_MS = 450;

export function TableRow(p: { at: boolean; selected: boolean; label: string; /** Its tooltip: what the row leaves out. */ tip?: string; row?: string; class?: string; onOpen: () => void; onPick?: (e: MouseEvent) => boolean; onHold?: () => void; onMenu?: (x: number, y: number) => void; children: ComponentChildren }) {
  // D676 (research/247 §5.4): a finger held on a row picks it, as ⌘-click does with a mouse;
  // the click that follows the hold is the hold's, never an open. A move cancels it (a scroll).
  const hold = useRef<{ timer?: ReturnType<typeof setTimeout>; x: number; y: number; fired: boolean }>({ x: 0, y: 0, fired: false });
  const stop = () => {
    if (hold.current.timer) clearTimeout(hold.current.timer);
    hold.current.timer = undefined;
  };
  return (
    <div
      role="row"
      data-row={p.row}
      tabIndex={-1}
      aria-selected={p.selected}
      aria-label={p.label}
      title={p.tip}
      class={`table-row${p.at ? " at" : ""}${p.selected ? " sel" : ""}${p.class ? ` ${p.class}` : ""}`}
      onPointerDown={
        p.onHold
          ? (e) => {
              if (e.pointerType === "mouse") return;
              stop();
              hold.current = { x: e.clientX, y: e.clientY, fired: false, timer: setTimeout(() => ((hold.current.fired = true), (hold.current.timer = undefined), p.onHold?.()), HOLD_MS) };
            }
          : undefined
      }
      onPointerMove={p.onHold ? (e) => Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > 8 && stop() : undefined}
      onPointerUp={p.onHold ? stop : undefined}
      onPointerCancel={p.onHold ? stop : undefined}
      onContextMenu={
        (e) => {
          if (p.onMenu) {
            e.preventDefault();
            p.onMenu(e.clientX, e.clientY);
            return;
          }
          if (p.onHold) hold.current.fired && e.preventDefault();
        }
      }
      onClick={(e) => {
        if (hold.current.fired) {
          hold.current.fired = false;
          return;
        }
        if ((e.target as Element | null)?.closest?.("button, a")) return;
        if (p.onPick?.(e)) return;
        p.onOpen();
      }}
    >
      {p.children}
    </div>
  );
}

/**
 * D662 (private research, 2026-11-27 §3.5): the bar a selection raises at the list's foot. Its count, exactly
 * the actions that fit the selection, its one ask in place, and 取消选择 / Clear; the whole bar is
 * the shared control, so every client's many-at-once reads the same.
 */
export function SelectionBar(p: { label: string; children: ComponentChildren; onClear?: () => void; clearLabel?: string; phone?: boolean }) {
  // D676 (research/247 §5.4): on a phone the bar stands at the screen's foot over the safe
  // area: the count and Done on its first row, the actions in a thumb-sized grid under it.
  if (p.phone)
    return (
      <div class="sel-bar phone" role="toolbar" aria-label={p.label}>
        <div class="sel-bar-head">
          <b>{p.label}</b>
          <span class="grow" />
          {p.onClear && <Btn kind="text" size="sm" class="sel-clear" label={p.clearLabel ?? p.label} onClick={p.onClear} />}
        </div>
        {p.children && <div class="sel-bar-acts">{p.children}</div>}
      </div>
    );
  return (
    <div class="sel-bar" role="toolbar" aria-label={p.label}>
      <b>{p.label}</b>
      {p.children}
      {p.onClear && (
        <>
          <span class="grow" />
          <Btn kind="text" size="sm" class="sel-clear" label={p.clearLabel ?? p.label} onClick={p.onClear} />
        </>
      )}
    </div>
  );
}

/** D662 (private research, 2026-11-27 §3.5): the keys said once at a list's foot (D457's drawn caps): each pair
 *  a cap and what it does, in the small muted type. The Mac's `keyCaps`. */
export function KeyCaps(p: { items: { keys: string; words: string }[] }) {
  return (
    <span class="key-caps">
      {p.items.map((x) => (
        <span key={x.keys} class="key-cap">
          <kbd>{x.keys}</kbd>
          <span>{x.words}</span>
        </span>
      ))}
    </span>
  );
}

/** D678, D731: a look as a clay card on Settings › 插件 / Plugins. The preview runs to the card's
 *  top edge inside the card's own radius (no inner frame); then one inner grid, the same on every
 *  card: the name row (and its ⋯), the character line in a word or two (and the trust fact only when
 *  it tells the person something), an optional status line, and the actions at the card's foot, so a
 *  row of cards (one height in the grid) puts its actions on one baseline. locked: its files don't
 *  match what was registered (faded, nothing to tap); on: the look in use, ringed. The Mac's
 *  `pluginCard`. */
export function PluginCard(p: { id?: string; name: string; art: ComponentChildren; char: string; trust?: string; line?: string; bad?: boolean; foot: ComponentChildren; more?: ComponentChildren; locked?: boolean; on?: boolean; stage?: string }) {
  return (
    <article class={`plug-card${p.locked ? " locked" : ""}${p.on ? " on" : ""}`} aria-label={p.name} data-plugin={p.id} aria-disabled={p.locked || undefined}>
      <div class="plug-art" aria-hidden="true" style={p.stage ? { background: p.stage } : undefined}>
        {p.art}
      </div>
      <div class="plug-words">
        <span class="plug-name-row">
          <b class="plug-name">{p.name}</b>
          {p.more}
        </span>
        <span class="plug-char">
          <span class="plug-char-words">{p.char}</span>
          {p.trust && <Tag text={p.trust} />}
        </span>
        {p.line && (
          <small class={`plug-state${p.bad ? " bad" : ""}`} role="status">
            {p.line}
          </small>
        )}
      </div>
      <div class="plug-foot">{p.foot}</div>
    </article>
  );
}

/** One look in Look and sound's tiles: its miniature's paper (`--mw-*` vars of its own tokens in the
 *  current paper), its name, whether it is in use, and a line only when it can't be worn. */
export type LookTile = { id: string; name: string; spoken?: string; on: boolean; line?: string; vars: Record<string, string> };

/** D802: Look and sound's looks as one row of tiles, the one way a look is shown in a list
 *  (the Mac's `lookTiles`): each is the look's own window in miniature (Plugins' card drawing
 *  without its words, which can't be read at this size: the bubbles as their shapes), its name under
 *  it; the look in use wears the accent ring (Plugins' card ring) with its name in ink 700. A radio
 *  group: arrows move between tiles, Enter or Space wears one; reduced motion keeps the colours
 *  without the lift. A look that can't be worn is grey by colour (D374) with its why under the name. */
export function LookTiles(p: { label: string; looks: LookTile[]; stone: ComponentChildren; onPick: (id: string) => void }) {
  const at = p.looks.findIndex((l) => l.on);
  const key = (e: KeyboardEvent, i: number) => {
    const across = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const down = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!across && !down) return;
    e.preventDefault();
    const tiles = [...((e.currentTarget as HTMLElement).parentElement?.children ?? [])] as HTMLElement[];
    const n = across ? (i + across + tiles.length) % tiles.length : lookRowStep(tiles.map((t) => t.getBoundingClientRect()), i, down);
    if (n >= 0) tiles[n]?.focus();
  };
  return (
    <div class="look-tiles" role="radiogroup" aria-label={p.label}>
      {p.looks.map((l, i) => (
        <button
          type="button"
          key={l.id}
          class={`look-tile${l.on ? " on" : ""}${l.line ? " faded" : ""}`}
          role="radio"
          aria-checked={l.on}
          aria-label={l.spoken ?? l.name}
          tabIndex={i === (at < 0 ? 0 : at) ? 0 : -1}
          onKeyDown={(e) => key(e as unknown as KeyboardEvent, i)}
          onClick={() => !l.on && (haptic("light"), p.onPick(l.id))}
        >
          <span class="lt-frame" aria-hidden="true">
            <span class="lt-mini" style={l.vars}>
              <i class="lt-you" />
              <span class="lt-them">
                {p.stone}
                <span class="lt-talk">
                  <i class="lt-reply" />
                  <span class="lt-noted">
                    <svg width="11" height="11" viewBox="0 0 20 20">
                      <path d="M5 10.5l3.5 3.5L15 6.5" />
                    </svg>
                    <i />
                  </span>
                </span>
              </span>
            </span>
          </span>
          <span class="lt-name" aria-hidden="true">
            {l.name}
          </span>
          {l.line && (
            <small class="lt-line" aria-hidden="true">
              {l.line}
            </small>
          )}
        </button>
      ))}
    </div>
  );
}

/** D678 (D677 part 4): 试试 / Try it's bar: a floating clay pill at the window's foot while a
 *  look is worn for a moment, its mark, what is being tried and that nothing is installed yet, a
 *  track that drains over the try, and 换回 {look} / 留着. The Mac's `tryBar`. */
export function TryBar(p: { mark: ComponentChildren; title: string; note: string; ms: number; back: string; keep: string; onBack: () => void; onKeep: () => void }) {
  return (
    <div class="try-bar" role="region" aria-label={p.title}>
      <span class="try-mark" aria-hidden="true">
        {p.mark}
      </span>
      <span class="try-words">
        <b>{p.title}</b>
        <small>{p.note}</small>
      </span>
      <span class="try-acts">
        <Btn kind="text" size="sm" label={p.back} onClick={p.onBack} />
        <Btn kind="primary" size="sm" label={p.keep} onClick={p.onKeep} />
      </span>
      <span class="try-track" aria-hidden="true">
        <i style={{ animationDuration: `${p.ms}ms` }} />
      </span>
    </div>
  );
}

/** D966: a find field's look that opens a find living elsewhere (the sidebar's 找什么都行 opens Find
 *  anything): FindField's sunken track and drawn lens, the words in the placeholder ink, its key
 *  drawn at the right. A button, so the focus never comes back to reopen it. The Mac's `findOpener`. */
export function FindOpener(p: { label: string; keys?: string; class?: string; onClick: () => void }) {
  return (
    <button type="button" class={`find-field find-opener${p.class ? ` ${p.class}` : ""}`} aria-label={p.keys ? `${p.label} (${p.keys})` : p.label} onClick={p.onClick}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
        <circle cx="7" cy="7" r="4.4" />
        <path d="M10.3 10.3 13.5 13.5" />
      </svg>
      <span class="fo-words">{p.label}</span>
      {p.keys && (
        <kbd class="fo-keys" aria-hidden="true">
          {p.keys}
        </kbd>
      )}
    </button>
  );
}

/** D966: the sidebar's part head: a 12 chevron that folds the part (kept on the home), the part's
 *  name in the small 700 muted type (a button that narrows the board when it is a group's or a
 *  project's), its own end (a project's ＋, a group's + 待办) and its right-click menu. The Mac's
 *  `sidebarHead`. */
export function SidebarHead(p: { name: string; /** How many it holds, where the number is the point (进行中, a group at work). */ n?: number; folded: boolean; foldLabel: string; on?: boolean; drop?: boolean; onFold: () => void; onName?: () => void; onMenu?: (e: MouseEvent) => void; end?: ComponentChildren; more?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class={`sb-head${p.on ? " on" : ""}${p.drop ? " drop" : ""}`} onContextMenu={p.onMenu && ((e) => (e.preventDefault(), p.onMenu!(e)))}>
      <button type="button" class="sb-chev" aria-label={`${p.foldLabel} ${p.name}`} aria-expanded={!p.folded} onClick={p.onFold}>
        <Chev open={!p.folded} />
      </button>
      {p.onName ? (
        <button type="button" class="sb-name" aria-pressed={p.on} title={p.name} onClick={p.onName}>
          {p.name}
          {!!p.n && <span class="sb-n">{p.n}</span>}
        </button>
      ) : (
        <span class="sb-name" title={p.name}>
          {p.name}
          {!!p.n && <span class="sb-n">{p.n}</span>}
        </span>
      )}
      {p.children}
      {(p.end || p.more) && (
        <span class="sb-head-end">
          {p.end}
          {p.more}
        </span>
      )}
    </div>
  );
}

/** D1154: one of the sidebar's fixed places (全部任务 / All tasks, Auto) over the person's own parts: the
 *  row's shape with the place's own glyph for its mark and how many it holds at the right; the knob while
 *  it is the one open. The Mac's `sidebarPlace`. */
export function SidebarPlace(p: { id: string; name: string; n?: number; keys?: string; glyph: ComponentChildren; on: boolean; onOpen: () => void }) {
  return (
    <div class={`sb-row sb-place${p.on ? " on" : ""}`} data-place={p.id}>
      <button type="button" class="sb-main" aria-current={p.on ? "page" : undefined} title={p.keys ? `${p.name} (${p.keys})` : p.name} onClick={p.onOpen}>
        <span class="sb-mark">{p.glyph}</span>
        <span class="sb-tx">
          <span class="sb-l1">
            <span class="sb-t">{p.name}</span>
            {!!p.n && <span class="sb-r">{p.n}</span>}
          </span>
        </span>
      </button>
    </div>
  );
}

/** D1122: who carries the rows under it (你交代的, an Auto's name), inside 进行中: a quiet word on the
 *  titles' own edge, never a head of its own. The Mac's `sidebarSub`. */
export const SidebarSub = ({ name }: { name: string }) => <p class="sb-sub">{name}</p>;

/** D966: the sidebar's row: its state mark drawn on the ground with no tile, one line of title cut
 *  with …, the right-hand words never cut; a second line only for what asks (the needs-you ink) or
 *  why it stopped; the knob for the open one. A task's row is a real link (D578). It drags to
 *  reorder, onto a row to group, onto 置顶 to pin; its ⋯ and its right-click open its menu. The
 *  Mac's `sidebarRow`. */
export function SidebarRow(p: {
  id: string;
  href?: string;
  mark: ComponentChildren;
  title: string;
  /** The small word beside a task's name (D1226). */
  role?: string;
  full?: string;
  right?: string;
  /** Whose task it is, once there is more than one partner (D312's stone, before the right-hand words). */
  who?: ComponentChildren;
  second?: string;
  tone?: "needs" | "failed";
  on?: boolean;
  faded?: boolean;
  checked?: boolean;
  drop?: "ring" | "no" | "";
  dragging?: boolean;
  /** Carried past the sidebar: its place here waits, faint. */
  away?: boolean;
  label: string;
  onOpen: (e?: MouseEvent) => void;
  /** ⌘-click (Ctrl-click off a Mac) is the row's own (beside the opened task), not a new tab. */
  beside?: boolean;
  onMenu?: (e: MouseEvent) => void;
  onPointerDown?: (e: PointerEvent) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  more?: ComponentChildren;
  /** The mark is its own button (a to-do's ring checks it, a pinned group's folds it). */
  markAct?: { label: string; onClick: () => void; expanded?: boolean };
}) {
  const cls = `sb-row${p.markAct ? " acts" : ""}${p.on ? " on" : ""}${p.faded ? " faded" : ""}${p.checked ? " checked" : ""}${p.drop ? ` drop-${p.drop}` : ""}${p.dragging ? " dragging" : ""}${p.away ? " away" : ""}${p.second ? " two" : ""}`;
  const inner = (
    <>
      {!p.markAct && <span class="sb-mark">{p.mark}</span>}
      <span class="sb-tx">
        <span class="sb-l1">
          <span class="sb-t" title={p.full ?? p.title}>
            {p.title}
          </span>
          {p.role && <span class="t-role">{p.role}</span>}
          {p.who}
          {p.right && <span class="sb-r">{p.right}</span>}
        </span>
        {p.second && (
          <span class={`sb-l2${p.tone ? ` ${p.tone}` : ""}`} title={p.second}>
            {p.second}
          </span>
        )}
      </span>
    </>
  );
  const menu = p.onMenu && ((e: MouseEvent) => (e.preventDefault(), p.onMenu!(e)));
  return (
    <div class={cls} data-sb={p.id} onContextMenu={menu} onPointerDown={p.onPointerDown}>
      {p.markAct && (
        <button type="button" class="sb-mark sb-check" aria-label={p.markAct.label} aria-expanded={p.markAct.expanded} title={p.markAct.label} onClick={p.markAct.onClick}>
          {p.mark}
        </button>
      )}
      {p.href ? (
        <a
          class="sb-main"
          href={p.href}
          aria-label={p.label}
          aria-current={p.on ? "page" : undefined}
          draggable={false}
          onClick={(e) => {
            if (!(p.beside && e.button === 0 && !e.shiftKey && !e.altKey) && newTabClick(e, inApp())) return;
            e.preventDefault();
            p.onOpen(e);
          }}
          onKeyDown={p.onKeyDown}
        >
          {inner}
        </a>
      ) : (
        <button type="button" class="sb-main" aria-label={p.label} aria-current={p.on ? "page" : undefined} onClick={() => p.onOpen()} onKeyDown={p.onKeyDown}>
          {inner}
        </button>
      )}
      {p.more && <span class="sb-more">{p.more}</span>}
    </div>
  );
}
