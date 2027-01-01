# UI: Themes and Tokens

> 2026-11-08 · Style board: https://claude.ai/artifact/8MchNob8LFMSoKsGgX6v1H

## Decision

**Pebble is the default theme.** Volt, Paper, Signal, and Midnight are designed as
alternative themes; only Pebble ships. A theme is a **token set**; components never hard-code a
color, font, radius, or shadow, so adding or switching a theme is pure data. The same tokens drive
the MyGo desktop UI, the phone web client and the iPhone app's own screens. From (private research, 2026-11-28) phase 1 (D673) a look can be **installed as a plugin**: one `ducter-theme/1` token file, both
papers, the shipped faces, contrast-checked, applied by every client and reverted to Pebble in one
tap (`applyTheme`; Settings › 外观和声音 / Look and sound lists them, 换回 Pebble / Back to Pebble
always one tap away). An installed look covers every surface in both papers — the paper, cards,
chrome (sidebar, titlebar), sheets, menus, tooltips and the clay's ledges, bases and drops, all
derived from its own colours (a dark ledge goes toward black, a dark shadow stays black); the scenes
and the clay figures stay Pebble's. Pebble has a light and a dark paper: web, iPhone and
the Mac app follow the system's light or dark (the Mac: Settings › Look and sound can pin
浅色 / Light or 深色 / Dark, D302). Every theme is a **token set**; components never hard-code a color, font,
radius, or shadow, so adding or switching a theme is pure data.

## Token schema (every theme fills all of it)

| Group | Tokens |
|---|---|
| color | `bg`, `surface`, `surface-raised`, `ink`, `ink-muted`, `accent`, `on-accent`, `decide` (needs-you), `decide-surface`, `ok`, `ok-surface`, `progress`, `progress-surface`, `user-bubble`, `on-user-bubble`, `partner-bubble`, `on-partner-bubble`, `line` |
| type | `display` family + weight, `body` family, `mono` family, CJK fallbacks; scale `xs…xl` |
| shape | `radius-sm/md/lg/pill`, `bubble-shape` (asymmetric corners), `bubble-join`, `bubble-measure`, avatar shape |
| depth | `shadow-style`: `press` (Pebble: solid offset under), `offset` (Volt: hard drop), `hairline` (Paper/Signal), `glow` (Midnight); plus values |
| motion | `personality`: `bouncy` (Pebble), `snappy` (Volt), `calm` (Paper/Midnight), `stepped` (Signal); durations and easing |
| density | `comfortable` (default) / `compact` |
| mode | each theme declares light/dark variants. Midnight is dark-only. Pebble dark = Pebble shapes and motion on Midnight-like surfaces; web, iPhone and the Mac follow the system's dark mode with it (Mac `theme.PebbleDark`, the web's dark values; a change cross-fades every colour over 360 ms, at once under Reduce Motion; an art asset may have a `_dark` cast, D213, D302) |

## Pebble (default) values

> Restored 2026-11-09 from the approved artifacts (D76–D78). Prototype:
> https://claude.ai/artifact/51djLTYeekc14y1GsP7Wn5.

- color: bg `#FFF6EA`, bg-deep `#FCECD7`, surface `#FFFFFF`, sunken `#F7EBDA`, ink `#2B2118`,
  ink-2 `#4A3D30`, muted `#75654F`, line `#E8D9C4`, line-2 `#E0C9B0`, accent `#FF8A3D` (ledge
  `#C9642A`), decide-surface `#FFE3CF` / ink `#8A3A0C` / ledge `#F0C29E`, ok `#D6F5DC` / `#1F5E2F`,
  fail `#FBDDE4` / `#8A1F3B`, user-bubble `#FF8A3D` with ink, partner-bubble `#FFFFFF` (D129)
- type: Bricolage Grotesque (400/700/800) everywhere in the apps; zh body Noto Sans SC (PingFang
  SC on Apple); zh headings Resource Han Rounded CN Bold (D78); mono JetBrains Mono
- shape: radius 12/14/18 (buttons) · 16 (sheets) · 24 (cards) · 28 (hero cards, composer)
- depth: clay (D76): cards on a solid 4pt base, buttons on a ledge with a drop and a highlight
- motion: bouncy; buttons sink on press; character and scene breathe, status never (D77)

## Persona face

Pebble gives Ducter a face: a rounded pebble with two eyes. It is a state display, not
decoration: it blinks while idle, looks aside while working, nods on done, and raises its
brows when something needs you. Other themes render the same states in their own idiom
(Signal: lights; Midnight: glow pulse; Paper: a ink mark; Volt: a rotated badge).

## Pebble refinements (v2)

- **Semantic state colors** (dot / surface / ink): needs-you `#FF8A3D / #FFE3CF / #8A3A0C`,
  working `#4BA8F0 / #DCEFFF / #174A75`, waiting `#FFC94D / #FFF0BF / #6B5000`, done
  `#7FD99A / #D6F5DC / #1F5E2F`, failed `#E5577A / #FBDDE4 / #8A1F3B`. Each state also differs
  in lightness and shape (waiting = dashed outline), not only in hue.
- **Voices (D129):** a messaging app with one partner. The user's messages are accent bubbles
  (`user-bubble` `#FF8A3D` with ink, 6.9:1); the partner's are soft bubbles (`partner-bubble`:
  white on the paper, `#2A221B` in Pebble dark). A tapped answer is the user's shape in a soft wash
  (`tap-bubble` `#FFD9BD` with ink; dark `#5A3620` with `#FBEBDD`; a theme derives it) (D1167). Corners `bubble-shape` 20/20/6/20, mirrored
  for the partner (tail bottom-left); a bubble stacked on one of its voice tucks its tail
  side's top corner to `bubble-join` 6. One body size for both (16), at most `bubble-measure`
  ~38em wide. An ask's buttons sit in one compact tray under its bubble, a white card on a 3pt
  clay base. Other structured things (files, summaries) are white cards on the clay base (D76).
- **Task line:** a task in the partner's words is one quiet line: a drawn mark of where it
  stands, its title as a link, its status in muted words. No fill, no capsule, no dot (D69,
  D73).
- **Decision buttons (D482):** primary `Go / 好`, or the action itself in sentence case ("Rebase";
  zh "好，rebase"), as a dark press-down pebble button, **first** in the row; after it, quiet text:
  `Not now / 先不用`, `Reply… / 回复…`, `Ask me later / 晚点再问我`; under them the default, once. Reply…
  opens its field in place of the row (Send where Go stood, Cancel; Enter, Esc). At phone width the Go
  is the full width at 44 and the quiet ways sit under it, the first one hanging so its letters start at
  the card's edge. No seals or stamps (D22).
- **The decision card's measure and rhythm (D493):** docked over a composer it shares that composer's
  edges; inside its own task it carries no title; 24 around (16 on a phone), the question 16 above the
  row, the default 12 under it, its ring hanging at the column's edge on the first line.
- **A long question (D1292):** one that would take over 45 % of the screen says the asking sentences the home read, else its
  last sentence that asks (`lastQuestion`, never a reason for a Go), else its first and last two lines with a dashed line between; a line for each kind of thing put away at the card's whole width; pictures at 44, clean, in one row with
  **看全文 / Read it all** at its end, over the Go. An action too long for two lines of button stands whole over a plain Go
  (`.dk-does`, 13/600); where that has no room either, 看全文 / Read it all is the main button and a line says why. The web's `useAskFold`, `AskSaid`, `AskRest` and `goOffered` (`ask-fold.tsx`), the Mac's `askFoldOf`,
  `askEnds`, `askRestRow` and `goOffered` (`askfold.go`).
  Every card's Go goes through `goOffered`, folded or not: all it does is in view, or there is no Go. A row, a menu and a
  notification that can't show it whole open the question instead (`askGo`, `tray.go`, `goReads`).
  A holder of its own (a tray on the map) says the height it may take: `DecisionBody most={px}`.

## Components and tokens (canonical; polish pass 2026-11-09)

The rules every screen follows, on the desktop (`apps/desktop/internal/theme`,
`views/components.go`) and the phone (`apps/web/static/app.css`) alike. A new screen uses these
components and tokens; a value not in the scales below needs a token first.

**Scales.**

| Scale | Values | Use |
|---|---|---|
| type | (11, only the reply imprint's who-line, D236) · 12 · 13 · 15 · 16 · 18 · 20 · 28 · 34 · 56; mono 13 (JetBrains Mono) | captions · labels and small controls · body and controls · both bubbles and the composer (D129) · an ask card's question (D586: the reading face at 18/600, tokens `AskSize`/`AskWeight`, `--ask-*`) · card titles · section titles · screen titles and a task's outcome · hero numbers |
| space | 4 · 8 · 12 · 16 · 24 · 32 · 48 (`S1…S7`) | inside a group S2–S3; between groups S4–S5; a screen's sections S6–S7 |
| radius | 8 · 12 · 14 · 16 · 18 · 24 · 28 | inline code, diff boxes · small buttons, fields · buttons · sheets, notices · large buttons · cards · hero cards, the composer |
| controls | 36 · 44 · 52 | chrome and inline lines · cards and the conversation · setup screens and the equip |
| bar | 60 (`--bar-h`, `min(3.75rem, 90px)`), with `--safe-top` added once; every header: the conversation, the whole screen's crumbs, the rail beside a task, the partners list, the workbench's column | one height for every bar, so a sidebar's rule and the main area's rule meet on one line (D270, D613) |
| touch | 44 tall, always (D311) | anything smaller than 44 that a finger taps keeps its look and gets an invisible box (`::before`) 44 tall, where the space around it allows; a track that scrolls sideways clips it, so its chips grow instead (Past tasks' and Done for you's chips 36 in a 44 track) |
| text size (D452) | the web client's type is in rem over a 16px root: the numbers above at the default size, all of them times the person's text size (the browser's font size; in the iPhone app `--text-scale`, iOS's body size over 17, from 1 up to 3.12 at the largest accessibility size) | spacing, radii, art and icons stay in px; a control that holds words is `height: max(Npx, N/16 rem)` (the same at the default size and under every rule that overrides it, taller as the text grows), never a bare px height; a list whose rows are one height in code (the locator, the files tree) multiplies its row by the root's size (`text-scale.ts`); words drawn inside a picture (the clay phone miniature, the calendar badge, a glyph in a fixed circle) stay px |
| chips | 24 · 28 · 32 (`ChipSM/Chip/ChipLG`) | a state tag · evidence and metadata · a task in the conversation |
| motion | press 70 ms · a row's hover 140 ms easing out (`Hover`, `--t-hover`; D529) · lift `Snappy` · enter 220 ms (6-pt rise + fade: a Settings panel, a notice) · moving between views by D290's vocabulary (below) · `Bouncy` for the living message and the equip | reduced motion: no movement, colors still change |

**Depth: one clay (D76).** Every solid thing stands on clay; how it stands says what it does.
- A **card** (the living message, the composer, On hand cards, Devices cards, a page's cards)
  rests on a solid 4pt base in `line`: `0 4 0 #E8D9C4`. It never moves or presses. A tinted
  card's base is its own ledge color (needs you: `#F0C29E`). A sheet over the page adds
  `Floating` (0 10 32, ink at 14%). Inline parts (a file list, a diff, a proof line) are flat.
  Cards stacked in one lane stand `S5` apart, so the 4pt base clears the next card with 20pt of
  air, and the next lane's head starts `S6` after the last card. A card carries no vertical margin
  of its own: its section's one gap sets the rhythm for decision cards, sheets and helper sheets.
- A **button** stands on a 3pt ledge in a darker shade of its fill, with a soft drop (`0 7 12 −4`,
  ink at 28%) and a 1.5pt inner top highlight; pressed, it sinks (translate 3, ledge 0, drop
  `0 1 3` at 22%, 70 ms). The drop and the highlight are what keep an ink button standing on
  an ink surface, where an ink ledge alone disappears.
- Text buttons (回复… / Reply…, 不用了 / No thanks, 看细节 / Details, 都按默认 / Go on all
  defaults in a section's header) are flat: ink only, a soft tint under them on hover and
  press.
- There are no chips for status, evidence or metadata (D73, "No pills" below).

**Faded (D374).** A thing not set up, down or coming soon is faded by colour, never by transparency:
a drawn mark in `InkMuted` (its white holes the tile's ground), a picture grey with its tone times
`Faded` (0.72 light, 0.85 dark; web `--faded-art`), so its middle keeps 3:1 on the card. Its tile keeps
its clay.

**Buttons** (one family): primary (ink filled from `#3B2D22` at the top, cream text, highlight cream at 26%, a 1pt rim of `#FFECD6` at 8%, a 1pt warm seam `#5A4434` above a `#140D07` ledge, drop at 38%: an ink ledge alone vanishes),
secondary (cream `#FFF6EA` with a 1pt inner rim of ink at 9%, ledge `#CDAE8C` under a 1pt `#EAD6BC` seam (darker than the paper so it reads as tall as the ink button); on a tinted card
it turns white on the card's ledge deepened 45% toward the state's strong tone, e.g. `#E99A65` on Needs you), accent (orange, ledge `#C9642A` under a 1pt `#FFA466` seam, highlight white at
38%: the composer's send, the equip), text (flat), and icon (a square of any of them). Heights
36 / 44 / 52 with radius 12 / 14 / 18 and type 13 / 15 / 16 (700); the 52 size stands on a 4pt
ledge. The same hover (a shade lighter), press (sink) and keyboard focus ring on all of them.
In a row the primary is first, on the left, the others after it (D482's grammar on every
surface; D543 put every card on it), and the row reads from its left edge: it is never pushed
to the right end, where a primary that comes first would stand in the middle. A quiet text button
that starts a line inside a card (a fact that opens more, a corrected memory's **改过了 {day}**) is
**flush** (`Btn flush`, no side padding): its words keep the card's one left edge, and inline after
other facts the row's own gap still parts it. A card's foot starts on that same edge too: **正在用 /
In use** or the first action begins on the words column, never a step left of the title (Batch E;
the Mac's `textRow`, the web's `--end-pad` pull on a leading text button). A button whose words are not Ducter's own (a
choice the partner offered, an agent's own Go, a card's Hold) is **two** (`Btn two`, web
`.btn.two`): its one-line height is its least, its words wrap (anywhere a long token needs it) to
at most two lines, and it is never wider than what holds it; the conversation never scrolls
sideways (issue 327). At most one
primary shows per group. A settings card's end line (`actions`, `cardEnd`, D314) follows the
rule too: its clay first, then the quiet way out (Cancel, Back); a quiet aside that isn't an
answer (Remove…, Use a key instead, the keys' hints) goes after the room at the row's end. One
named exception: **a row whose words come first** (a hint, a question, a status) keeps its
buttons after the words, primary first among them, because the words are what the buttons
answer and they are read first.

**The in-place ask.** An action on a card that changes something outside Ducter asks where it
stands, never in a floating layer: a sunken block on the page's ground (`Bg`, radius 12,
padding 12) with one bold question, one note saying what changes and where, then the secondary
button and a text Cancel (`disconnectConfirm` in `views/devupdate.go`, `.dev-cut` on the phone).
Used by 断开 / Disconnect and by an agent's Nowledge Mem line in its coin detail (D169, `views/memplugin.go`,
`MemAction` in `apps/web/src/devcard.tsx`), drawn through the coin detail's `coinLines` (its line) and `coinActions` (its action) slots; a new action of that kind uses it, not a new control.

**Pictures (D206, `media.md`).** A message's pictures sit in one rounded box (`--r-pics`, the 18
of the radius scale), tiles `--pic-gap` (2) apart, laid out by `gridLayout` (one at its own shape,
2–4 in a grid, "+n" on a `--pic-dim` veil). One picture fits `--pics-w` (~70% of the column) and
`--pics-h` (~a third of the screen). Space is kept from the picture's size; its blurred preview
(else `sunken`) fades to it over `t-med`. The user's stand above their bubble, a task's under the
partner's. A file is a white card on the clay base, one line. The upload ring is white on
`--ring-back`. The viewer lies on the theme's paper (`--viewer-scrim`: Pebble's paper at 97%, the
dark ground at 96%), its controls text buttons in ink; it grows out of the tile and shrinks back,
and only fades under reduced motion. Mac: `ViewerScrim`, `Lightbox` and `LightboxInk` (a tile's veils), `MediaGap`. A figure card's
pose opens in the same viewer on two grounds (D867): `--pose-light` (#fff6ea) and
`--pose-dark` (#17120e), the same in both themes so a cutout is checked against both whatever
the app's theme; each ground has the `--line` hairline and the base drop. Mac: `PoseLight`,
`PoseDark`, on `ViewerScrim` (the web's `--viewer-scrim`) with the theme's ink (D870); the
Mac's picture viewer lies on the same `ViewerScrim` with the same ink (D875), and `Lightbox`
is only a tile's own veil (the "+n", the upload ring's back).
D286: five to nine in rows (2+3, 3+3, a 2:1 banner over 3+3, 2+3+3, 3×3), inner corners
`--r-tile` (4); a picture clears out of its blurred preview (blur, scale 1.04, opacity over
`t-med`); a pressed tile sinks to .965 over `t-press`; a landed picture's ring closes, ticks and
lets go, its tile settles over `t-pop` on `--spring`. A file's badge is a page whose band is the
family's colour, `--fam-{pdf,code,text,doc,sheet,slides,archive,audio,video,picture,other}` with
`--fam-on` for the extension on it (muted clay tints; lighter ones in dark); Mac `Family`,
`FamilyOn`. The viewer's strip slides over `t-med` on `ease`; Remove on a tray tile is a small
surface pebble, never an ink disc.

**Replies: the imprint (D236, research/72).** The message replied to as a small copy of its own
bubble pressed into the reply: `--r-imprint` (14/14/14/4, the partner's tail bottom-left;
`--r-imprint-you` mirrored), debossed by `--imprint-deboss`: the reverse of a raised button, its
shadow under the top and left rims and a lit lower edge, no border line. Its floor sits a little
below the bubble it is pressed into: `--imprint-on-user` (the orange, 10% toward ink),
`--imprint-on-partner` (a partner answer's, pressed into the top of its bubble), `--imprint-on-surface`
(the composer). Quote at 12 (`--xs`) in `--imprint-ink` / `--imprint-ink-on-user`, at most two
lines; who-line at 11 (`--xxs`, a new step below captions, only here), 800. Motion: the swipe mark (the reply pebble at 32,
`--swipe-mark`) eases in with the drag and settles to accent with a spring
at the arming point; the bubble springs home over `--t-back` (320 ms); the composer's imprint
rises in (`--t-med`, spring); a sent imprint is pressed in (`--t-press-in`, 300 ms, from raised
`--imprint-raised` to sunken); found = the original's own tint deepens once (`--found-user`,
`--found-partner`, 1.4 s). The reply mark and × are drawn, never text glyphs. Mac: the same tokens
in `apps/desktop/internal/theme`.

**The reply pebble (D256).** With a mouse, pointing at a message shows one small clay pebble in
the gutter beside it: 30 high, the secondary button's clay at a pebble's size (`--surface`, the
`--hi-secondary` inset light, `--rim`, `--seam-quiet`, the 3 px `--press-quiet` ledge, `--drop`), a
slightly uneven round (16/15/16/14 over 15/16/14/16). 8 px of gutter; its ledge on the message's
bottom line; left of the user's bubble, right of the partner's bubble itself, beside the words under
a message's pictures (pictures alone: beside them), outside a note's card beside a find (the card's
14 inset, then the gutter). It never sits on a bubble's or a card's content; with a mouse a partner
bubble always leaves the room (at most 100% − 44 px). Its mark in `--ink-muted`, `--accent` while
pointed at, when (900 wide and up) it widens away from the message to say **回复 / Reply** at
`--sm` 700 in `--ink`. Motion: it settles in from the bubble's side (6 px, from 0.82, the spring,
380 ms); pressed, it sinks 2 px onto its ledge; none under reduced motion. Touch never shows it.
**The reply mark** is Ducter's own: the drawn chevron (D213) pointing back on a single line that
sweeps back from below, a 16-unit grid at a 1.8 stroke (web `REPLY_PATHS`, Mac `drawReply`), the
same in the pebble, the swipe, the menu and the composer. Mac: `replyButton` (Surface, a
3 pt Line ledge, the Raised shadow softened, `Bouncy`).

**Task lines.** A task line says its title once, then where it stands: the job's status line
when it adds something, else the state (a status line that only repeats the title falls back to
the state). A finished task reads 做完了 / Done: `done?` shows as Done until something actually
checks the result ("在检查 / checking" only while a check runs). In the conversation a task line
lives inside a message's Details (D104); On hand and the opened task show it directly.

**Results (D104; was D73).** The partner's result message already says the outcome in words. In
the conversation, under it: what went out only when something did (a drawn ↗ and the literal
action, "↗ git push -u origin ducter/fix-ci"; never folded), then one quiet row of 13pt text
buttons on the paper: **合进 main / Merge into main** (ink 700) when it is the next step, and
**看细节 / Details ›** (**收起 / Hide** while open). Details opens in place, set in from a 1.5pt
`line` hairline: the line of proof (a drawn ✓, × for a task that didn't work, and plain words per
check; "2 files changed ›" opening the task at its changes; the task's title as a quiet link),
**开草稿 PR / Open draft PR** as a quiet link, and the message's **记下了 / Noted** lines with
**忘掉 / Forget**. The opened task (D74) keeps Merge into main / Open draft PR as clay buttons.
Its PR is one control: an outcome that offers 看 PR / See PR (or 看草稿 PR, or the merge beside
them) does not repeat the same PR as a bare "PR ›" link in its proof line; with no PR action the
bare link stays (D685 (9)).
Neither action shows when the task's branch holds nothing its base doesn't: core checks the
branch (commits ahead, uncommitted work) when a done or failed report lands and carries it on the
report (`branch`); unknown keeps them, and the action itself still refuses in words.
No blockquote rule, no label column, no capsules. Full note: `design/quiet-conversation.md`.

**Notices: the app speaking, never the partner.** The partner speaks in 18px on the paper and
in cards; a system notice (the CLI offer, the first-result celebration, a held message) is a
slim strip just above the composer: radius 16, a sunken tint (done: done-surface; alert:
failed-surface), a drawn glyph at its start (no tile), 13/12px text, small (32) buttons at its end.
Something that needs no answer ("ducter now works in Terminal") is a toast instead.

**Toasts: one slot (D527).** A toast is one sentence the app says after something done or
something that happened by itself (已更新到 0.1.38 / Updated to 0.1.38, 已拷贝 / Copied, an undo).
It needs no answer and goes by itself. Every toast on the Mac shows in **one slot**, drawn by
**one card** (`toastSlot`, `toastCard` in `views/toasts.go`); a view only says what (`c.Toast`,
`c.AddToast`, `a.toast`), never where or how.
- **Where:** centred over the place's own content, never the whole window: the conversation
  beside the list of partners, On hand's board beside its projects, a Settings pane beside its
  rail, an opened task between On hand's rail and the workbench (each place names its content
  with `toastsOver`). Its foot stands `S3` above the top of the place's foot (`toastsAbove`: the
  composer with every notice, card and voice strip over it), else `S5` above the content's
  bottom edge. It never covers the composer's words or buttons, nor a notice's. At most 520 wide,
  two lines; newer ones stack above, three at most, `S2` apart.
- **Look:** the ink card of the primary button's family on its ledge (`PressPrimary`, 3) and the
  `Floating` drop: inverse on both papers. The sentence at 13/700 in the paper's colour; an action
  (撤销 / Undo) a text button in the accent at the card's end. Radius `RadiusMD`, 44 tall.
- **Motion (D290):** in from 6 below and a fade over `EnterDur` (220 ms); out 6 down and a fade
  over `Nav.Leave` (260 ms); a toast pushed up by a newer one moves to its place. Reduced motion:
  it only fades.
- **Time:** 4 s, 8 s with an action; it holds while the pointer rests on it or the keyboard is
  in it (Tab reaches its action), and Escape closes it there.
- **Guards:** `TestToastsGoThroughTheOneSlot` (no `ToastViewportBase` or `ToastBase` outside
  `toasts.go`), `TestToastSlotPlacesEveryToast` (centred, clear of the composer, at 1000 and 1400;
  the pointer holds it). Shots: `.shots/whats-new-notice/`.
- The web's `Toasts` (`views.tsx`, `.toasts`) is the same ink card on the phone, bottom-centred
  over the composer's height; on a wide web window it still centres on the window (a todo).

**Shown, not dotted; no pills (anti-slop rule, D69, D73).** No pulsing or glowing status dots,
no decorative identity-color dots, no status that animates on its own (breathing rings, gliding
bars, ticking clocks); only the clay character and scene may breathe (D77). **Status and evidence are never capsules**, on any surface: no state
chip, no evidence chip, no metadata pill, no tag row. State is said in words (in its ink when
it is the exception), evidence is a drawn mark and words, metadata is plain muted text or
lives in Details. On hand needs no state chip: the lane is the state.
- State is shown by the thing itself (D43): the clay art (an awake laptop, the napping one
  under its blanket, a filled or empty slot), the chip's tint and its own words, the face.
- Words appear only for exceptions, plainly ("睡着了 · 醒来就接着做", "连不上 · 2 小时前");
  the normal state says nothing more (an awake worker's line only says what it is, "另一台电脑 ·
  替 Ducter 做事", D84; Ducter's home says "Ducter 在这儿" quietly).
- A state in text is plain text in the state's ink (a failed status line, "Didn't work" on a
  Done row), never a chip and never with a dot in front. Counts are never colored by state: a
  lane's count is in muted ink, and the lane's name says which lane it is.
- A mark is a drawn glyph that means something (✓ done, clock waiting, → under way, a small
  speech bubble for asking you (needs you, and the "asks you first" list), × didn't work or a
  check not met, ↗ went out), in muted ink (or the state's ink for an exception), never on a
  colored tile, never a colored dot. "!" is never a state's mark (it reads as an alarm); it is
  only the glyph of an alert notice (a held message).
- **No emoji, and no symbol the phone can't draw as text (D211).** iOS takes a symbol no text
  font in the stack has from the emoji font, so ↩, ⌄, ⓘ, ✔ and their kind are never UI text, and
  U+FE0E doesn't rescue them (on iOS it draws a box). A mark is a drawn glyph; an "opens more"
  text button ends in the drawn chevron (`Btn chev`); keys use ⌘ ⇧ ⌥ ⌃ ⏎. Only symbols seen drawn
  as text on iOS may appear in words; `scripts/check-glyphs.ts` (in `bun test`) holds the list.
- **One drawn chevron (D213).** Every link, text button or row that opens more ends in the same
  drawn chevron, never a font's › ‹ ⌄: 12 pt, a 1.8 stroke with round ends, in its text's ink (a
  row's in the faint ink), on the text's baseline 3 pt after it; it turns down (90°, 160 ms; none
  under reduced motion) while what it opens is open, and points left for the way back. Web:
  `Chev` (`controls.tsx`, which `Btn chev` uses); Mac: `drawChevron` through `glyph`. A path
  in words ("Settings › Accounts") is prose, not an affordance, and keeps its ›.
- **The agent's coin only where it stands as an object (D213):** 28 pt and up (the who list, the
  switch list, the device tray, Settings › Partner, the account sheet). Smaller, beside a line of
  text (a pill, a meta line, an ask's heading, a quiet line, a row), a sculpted coin reads as an
  emoji; there the agent's name alone says who, in the line's own ink, and where the line has no
  name, nothing stands in for it.
- A small action at the end of a line ("How I know") is a text button like every other one:
  flat, no underline.
- A one-time highlight (a decision found from a notification) deepens the card's own tint;
  it never glows.
- Selection on a card is a 2-point ink hairline (cards are containers: no ledge). A chosen thing
  (a look on Plugins) is the exception the state needs: a 2-point **accent** ring inset on the card
  and the word **正在用 / In use** once, never the done tint or a second check (Batch E).
- On the devices stage (D81), every word sits on a small clay tag (a cream card on a 2pt base)
  and no two overlap at 1280 or 900 wide; an ability is labelled by its name only; under an
  island only what is unusual; the accessible name carries the full state. The chosen island
  is shown by brighter foam and an ink hairline on its tag, never a ring round the island.
- The partner's clay face may blink or breathe: it is the thing itself, not a status dot.
- A ✓ is only for what Ducter checked itself (D1150), in the done ink; × for a thing named and not found; the task's own word has no mark.

**Times read like a person says them (D115).** One rule on the desktop and the phone, tested
against the same cases (`packages/protocol/fixtures/when.json`): 今天 18:00 · 明天 9:00 · 周五
9:00 · 12 月 1 日 9:00 · 2027 年 1 月 4 日 / today 18:00 · tomorrow 9:00 · Fri 9:00 · Dec 1, 9:00;
no leading zero on the hour; never 12-01 09:00. A groove's "now" caption sits under Ducter; near
the start it takes the start's place, near the deadline it gives way.

**A keep-going loop shows its goal; a routine shows its next day (D115, legible).** A counted
goal is a row of clay lights lit as its checks pass (`goal_light_on/off`); items a judge counts
use the same lights; when nothing can be counted, Ducter at work and the latest try in one line
(no invented progress picture). A time routine leads with a tear-off clay calendar (`routine_calendar`) showing
the next date big, its cadence in words beside it.

**Time is drawn; words are its caption (D115).** A wait with a deadline is a sunken groove from
when it started to its deadline with the little Ducter on its bench at now. (The routine strip and
the try pebbles were replaced, see above.) No ticking numbers; nothing moves on its
own. Waiting is Ducter's sixth pose (on a bench, looking out) with a small cream bubble holding
the clay thing awaited (PR, cloud, envelope, clock, file; `design/art/assets/alpha/wait_*`).

**A task resting on its own wait (D279; it says it once, D1157).** Its state in the head's meta line is when it comes
back, **21:59 回来 / Back at 21:59**, in the waiting ink. Under the head, on the page's own left edge
(D542), one block says the rest once. Line 1 (`--md` 700): what it waits for, **等 lina 评审 #2226**; on a
page of its own whose bar has the task's name, that is the page's title instead, over the state. Line 2 (`--sm`, muted ink, tabular),
each fact its own element: **20 分钟后再看 / Next look in 20 min**, **每 30 分钟看一次 / Looks every 30 min**,
**上次 21:31 / Last at 21:31**, **还没有新的 / Nothing new yet** (or what the look found), and the day it gives
up only when that is within a day; else that day and how many looks there were are its tooltip; a small chevron after the last opens how it
checks. Then
**现在就去看一次** (secondary, small) and **不用再去看了** (text, small); gaps 8. A wait on a time alone is line 1
and the state. A usage limit (D297) is the same block with its own buttons. While it stands, the head's own line and the
transcript's end line are left out: a wait is never said twice. When it comes true, **等到了，接着做** stands
there in `--done-ink` for 2.6 s. No ring, no pebbles, no deadline track: they drew what the words say.

**Keeping your place (D254).** The way back over the composer is a clay pebble, not a pill: the
secondary button's clay (`--surface` fill, `--hi-secondary` inset highlight, `--rim`, `--seam-quiet`,
the `--ledge` of `--press-quiet`) with `--floating`, a slightly uneven radius (21/20/22/19 over
20/22/19/21), the arrow drawn in `--accent` (16, stroke 1.9). Round, 40, when the reader is more
than about a screen up; it floats 12 over the transcript's foot and takes no height, so nothing moves
as it comes and goes (D1128), at the end of the reading column, clear of the cards that start at the
other side, and only the button takes the pointer (D1131); with news it widens (12 side padding, gap 6) to "{n} 条新消息" at `--sm` 700
in `--ink`, tabular figures. Mac: Surface, a 3pt Line ledge and the Raised shadow, ControlMD high.
Motion: it settles in on `--spring` (420 ms: from 14pt below at 0.86 scale, one overshoot); a new
count eases up 3pt (260 ms); pressed, it sinks 2pt onto its ledge; a new row glides up from below
(smooth scroll; MyGo's Smooth follow); none of it under reduced motion. **新消息 / New messages**:
the time lines' voice (12, centred, 700) in `--accent`, a hairline of the accent at 35% either side.
A code block's **拷贝** sits at its top right (28 high, `--xs` 700, `--ink-muted`, `--surface` on
hover, `--done-ink` once copied); the block's text starts 34 down to leave it room. The message
menu's first line is its time (`--xs`, `--ink-muted`). **选择文字 / Select text** is a sheet over
`--scrim` (`--r-lg`, `--surface`, the menu's ledge), the words at body size with the system's own
selection, **全部拷贝** (secondary) and **完成** (primary) under them.

**Motion: character and scene may breathe; status never blinks (D77).**

| Thing | Idle motion |
|---|---|
| the clay partner | breathes (scale 1.012 × 1.03 from its feet, 3.8 s); blinks (150 ms, every 3–6 s, sometimes twice): the same render with its eyes closed (each eye filled from the clay round it, `tools/art/eyes.py`) shows through an upper lid that comes down and a lower lid that rises late, a crease riding the upper lid's edge; it differs from the open face only inside the lids, so no patch can show. The phone swaps to that closed frame. Reduced motion: no blink |
| the clay partner while you wait (D425) | acts out the step it is on: think, glance, read, lean, look (the waiting line, above); only breathes past 45 s on one step; still when the window is hidden, after 90 s with no input, and under reduced motion |
| an awake device | floats 5pt (5.6 s) |
| a cloud machine | drifts ±4pt (11 s) |
| a sleeping device | its blanket rises and falls (scale-y 1.045 from the bottom, 4.8 s) |
| Ducter's phone asleep in a live view (D248) | the same blanket over the drawn dozing phone (scale-y 1.045 from its bottom, 4.8 s); a live screen that opens again: the held frame, the new stream fading in once (360 ms, an event, not idle motion) |
| an ability that is on (Devices stage) | floats 5pt like an awake device (5.6 s), its own phase |
| the sea and sky (Devices stage) | clouds drift ±16pt (70 s); slow light on the water drifts and fades (11–19 s); repainted at 12 fps |
| parcels on a bridge | cross at a steady 40 scene-points a second, only while a task runs on that device (a state that is true, not decoration); still mode freezes them in place so "working" still reads |
| an AI agent's coin (D183) | working, rocks on its base 5° each way (4.2 s); waiting on you, bobs 2pt (2.6 s); still otherwise. Since D213 no coin stands for a running task (those were the small ones), so every coin shown is still |
| a device that joins | its island rises out of the water (0.55 s), then the device drops on with the equip's squash and sparkles |
| the equip | peel (14%) → arc (50%) → snap (62–69%), 0.82 s, a tock and a 10 ms haptic |
| the title moment (D87) | once per Mac: dawn rises, a 3% push-in with parallax, the eyes open on the tone, the logotype lit by a passing light; see `onboarding.md` |

**Moving between views (D290, research/96).** A move says where you went; it is never waited on.
Tokens (Mac `theme.Nav`; web `:root`): push 380 ms (`--t-push`, `--ease-push`, Mac a spring of 380
ms, bounce 0.08), across 300 ms (`--t-across`), hero 440 ms (`--t-hero` on `--ease-push`, Mac bounce
0.06: a long flight must not overshoot its place), leave 260 ms (`--t-leave`), stagger 22 ms (`--t-stagger`, 8 rows at most), look 620 ms
(`--t-look`, tilt 7°, Mac bounce 0.45), switch 140 ms (`--t-switch`, ease-out, D343); depth 28 · recede 10 · shift 14 · rise 6 (`--nav-*`).

| Move | Mac (toned down) | Phone web | Wide web (the pane) |
|---|---|---|---|
| go deeper (conversation → On hand → task) | page in from 28 pt on the push spring, its fade on a quick ease-out (`EnterDur`); the page left recedes 10, opaque under it | a full push from the trailing edge; the page left recedes a third and dims | the pane's page in from 28px; the one left recedes and fades |
| come back | the reverse | the page left slides off the trailing edge on top | the reverse |
| the card you opened | On hand's row (held on hover or focus) grows into the task's head (`Match` + `Fly`), and the head goes back into it | the row's `.tmain` and the head share `hero` | the same |
| one partner to the next (the list of partners, ⌥⌘1–8; D541, D787) | not a move in depth: the conversation is shown in place at once, where it was left (no fade, no rise); the knob glides (D517); the bar's face and name change where they stand; bar and composer stay | the same (from the list, the phone's row goes deeper as D513 has it) | the same |
| one task to the next (rail, ⌘⇧], j/k; D343) | not a move in depth: nothing travels and no card flies; the task's column cross-fades in place on 140 ms ease-out (`Nav.Switch`), the head's words changing where they stand; bar and rail stay; reduced motion: at once | the new page fades in place (`--t-switch` 140 ms, ease-out), never a view transition, so the next tab or row pressed at once still opens (D1154) | the same, and so between All tasks and a task at the whole screen |
| a column opened beside the focused one (D685, D677 (2)) | the new column slides in from 22 pt right and fades, 220 ms ease-out; instant under reduced motion; the columns left stay still | the same | the same |
| a place beside another | page 14 toward its mark; the knob (its own piece under the marks) slides there | — | the knob goes to Devices or Settings while their sheet is over the board |
| the bar | held still against its page (a pose turned back); its words cross-fade | named `bar`: stays, cross-fades | — (two bars) |
| sheets | the New task card springs in (unchanged) | spring up; close back down; drag down from the grab or a top-scrolled sheet (past a quarter or a flick), else spring home | centred: sink 4% and fade |
| Settings pages | panels rise 6 (enter) | a pushed page from the trailing side; the list back from the leading side | the same |
| a list's first paint | On hand's rows rise 6 one after another | the same (CSS, per group) | the same |
| the partner, back at the conversation | glances round (−7°) and settles on a clay wobble | the same (`look-round`) | — |
| edge swipe back | — | from the leading 24px where the browser has none (the app's web view, an installed page, Chrome); the browser's own back never doubled (`hasUAVisualTransition`) | — |

Overshoot only on small objects (the knob on `--spring-soft`, the face), never a page of text or a long flight. Transform and opacity only.
Reduced motion: MyGo fades in place by itself; the web skips view transitions and the CSS stops
every animation; the knob jumps, the face is still. Frames: `.shots/d290/` (Mac tester and headless
Chrome, zh and en); `navmotion_test.go` logs a move's frame time.

Delays are staggered so nothing moves in unison. A device that can't be reached is still and a
little grey. One exception (D87): the title moment's "Press any key" breathes (60–100%, 3.4 s); it
is an invitation, not a status. Status, chips, lines and buttons never animate on their own. Reduced motion: all
of it stops; the equip cross-fades; colors and words are unchanged.

**Chinese typography (D78).** Bricolage sets Latin and digits; Chinese has its own faces and rules.
- Faces: headings (≥ 20, where Latin is 800) Resource Han Rounded CN Bold (OFL 1.1) at 94%
  (`size-adjust`); a native client that can't scale one fallback face sets zh heading sizes one
  step down (34→32, 28→26, 20→19). Body Noto Sans SC (PingFang SC on Apple); controls 700.
  Fallback for headings: Noto Sans SC 800. One token swaps the heading face.
- Letter-spacing on CJK is always 0; Latin tightening (−0.5pt at ≥ 28) applies to Latin runs only.
- Line-height for zh reading text 1.75 (Latin 1.55–1.65); same component, per language.
- A 1/4-em gap between CJK and Latin or digits: written into copy (zh strings have spaces);
  dynamic text (the partner's words, user input, titles) gets it at display time
  (`text-autospace` where supported, else an inserted U+2005); copied text is unchanged.
- Kinsoku: 。，、？！）」』 never start a line, （「『 never end one (`line-break: strict`);
  adjacent punctuation is compressed (`text-spacing-trim`).
- A Chinese line breaks between words, never inside one (D827): between clauses first (a
  run of up to six characters, ten in a Mac row, is whole), then between the words of a longer
  run; never one character alone at either end of a run, and a clause's last four stay together.
  The words are where BudouX's phrase model and the platform's word segmenter (ICU on the web,
  Core Foundation on the Mac) both start one, a lone character leaning on its neighbour. The
  web keeps runs whole with `word-break: keep-all` on the zh page and puts a zero-width space
  between words in every text on screen (`phrases.ts`); the Mac joins each word with word
  joiners (`keepClauses`, `keepWords`). Copied and read text is unchanged.
- Balanced wrapping (`text-wrap: balance`) is for short headings only (names, screen and
  section titles). A question or an outcome is a sentence: it fills the measure
  (`text-wrap: pretty`), since balancing a long CJK sentence leaves short ragged lines. On a
  phone (≤ 600) a decision's question is set one step down, 18 instead of 20.
- Inline code in a zh line: JetBrains Mono at 0.86em on the same baseline, the same 1/4-em gap,
  short tokens never broken (D73).

**On hand's head and task cards (D287).** The board opens with the partner's figure (76; 56 in the
side pane and on the phone) in the pose for the whole and one sentence beside it (`--lg` 18/600,
the display face, balanced). Working tasks, fresh waits and new results are task cards: `--surface`
on a 2-pt `--line` ledge and a soft drop, radius 20, 14/16 padding, two to a row from 612; the
coin 28, the title `--md` 15/600, two lines of `--sm` 13, the heartbeat foot `--xs` 12/600 in the
state's ink (working bars in `--working-dot`, the wait ring in `--waiting-ink`, done in
`--done-ink`). Washes: working blue and new-result green at the top only; a new result's glow and
one pop on `--spring` for `--t-pop`. Hover lifts 2 pt (`--t-fast`); the keys' card has an accent
outline. The day column (248) is a 2-pt `--line` rule with 10-pt beads.

**On hand cards.** A task's ask is one clay card in the needs-you tint, the same as the ask in
the conversation: the task's title as a small link in the needs-you ink at its top (no solid
colored band), the question, the default and its bar, Reply… · Hold · Go. Working, Waiting
and Done items are the normal card (no dashed outline; a dashed border is not a state). Under
a card, at most one short muted line of where it runs and why ("Codex · MacBook · 你的规则
「后端用 Codex」"); the model, the repo, the branch and the full reason are in the opened task's
Details.

**Conversation rhythm.** Top-aligned (no empty band above a short conversation). 12 between
two things one voice says, 24 where the turn passes; 12 inside a message (text → chip → sheet
→ actions); the composer 24 from the window's edges.

**The shell: one bar for every place (D262).** Every place's top bar has the same anatomy, on the
Mac (`placeBar`, `placeNav` in `views/chrome.go`) and the web (`Top`, `Places` in `views.tsx`,
`FullTop` in `board.tsx`):

| Slot | What goes there | Component |
|---|---|---|
| Left: where you are | **D548, a phone up to 560 wide: one line.** The shown partner's own face leads the stack at 44 (D717: the others tucked behind it in their own 24-point discs, two figures at most, the number on it, no chevron) when there are others; the shown partner's name (14/600, one line) over its one count line (D535's door alone when something waits, else its first fact, never two lines); with one partner a 24 face before the name; the places' one button at the right; every target 44. **One type size in the bar (D270): 14/600.** The conversation: the partner, two ways in: on a wide bar the face (44) and the name (14/600 ink) open its page; on a phone the face group opens the list and the name opens its page; the counts line under it (12 muted, keeping its height while empty) is its own quiet link to On hand, narrowed to what it names when it names one thing; each tints on its own under the pointer. Elsewhere the crumbs (14/600 muted text buttons, `/` faint) and the current one at the same size and weight in full ink, not a button; no line under it (an opened task's agent · state · where is said once, in its head). A page's own large heading lives in its content, never in the bar. A phone's inner page: **‹ 对话 / ‹ Conversation** | `crumb`, `chromeTitle` · `.back`, `.level`, `.trail`, `.here` |
| Right, first: this place's own actions | 新建 / New task (On hand); an opened task's working copy, workbench and ⋯; 铺满 / Full screen | **at most one worded clay button per bar** (D270): the place's primary action (新建), the bar button (secondary clay, 36, a drawn glyph before the word). Every other action is a quiet text or icon button with no ledge until hovered; a view toggle that is open stays pressed in (sunken, no ledge). Spacing alone parts these from the places: no hairline |
| Right, last: the way to the other places | **更新 / Update** only while something waits to update (the accent pebble with its arrow; *n 项更新 / n updates*; 正在更新 while 全部更新 runs; it opens 更新和关于 on the Mac, 你的设备 on the web; on a phone, up to 600 wide, the pebble with the count, its words the tooltip and accessible name, so the counts under the partner's name keep their line, each count never broken inside, D446); then the places as **one segmented control** (D264, D270): a small sunk track (34) holding three drawn marks, each about 28 square: **设备 · 任务 · 设置** in that order (a laptop and phone; three things in hand; the gear). **Always the marks alone, at every width**; tooltips and accessible names give the words. The place shown is **the knob** (the card's white raised on a 2-pt clay ledge and a soft drop), its own piece under the marks that slides to the place shown (D290), and does nothing; the others lie flat and tint on hover. **D548: on a phone up to 560 wide** the places are one 44-pt button (a drawn grid of nine dots, `PlacesMenu`) opening the one clay menu (D421): 更新 first while one waits (an accent dot on the button), then 任务, 小应用, 设备, 设置, each with its mark, the place shown checked | `placeSegments`, `knob` · `PlaceSeg`, `PlacesMenu` |

One way to the places per screen: wide (the panes side by side) it is in the conversation's bar,
whose 任务 is dropped because On hand stands beside it (D176); the side pane's bar holds only
its own actions. A phone has room for **任务** (from the conversation) and Settings' drawn
gear, in the same track; 设备 is Settings' first page there (deliberate, see
"Mac and phone" below). A Mac window under 1060 pt cuts an opened task's branch to 18 characters
so the task's name keeps room. The partner's face and name are a second way into Settings › 伙伴
(pointing at either tints the name and says "{name} 的设置"; the face never changes for the
pointer: a face says what the partner is doing, D77, D112); the counts line is never part of that
button (D270).

**The list of partners (D513, `personas.md`).** Only with more than one partner. On a computer a
column at the conversation's left, its own hairline (`--line` / `ChromeLine`) and the chrome's
ground; on the Mac it holds the traffic lights (the conversation's bar then starts at 24). D517:
it owns the title bar's zone as a Mac sidebar does: a top band 60 tall in the chrome's tint with
the lights centred in it, ending on the header's bottom rule (one T where the list's divider meets
it); nothing of the list sits in the band; the first figure 16 below the rule. Its
title **伙伴们** at the bar's one size (14/600) in the bar's height; rows 64 tall, radius `--r-md`:
the figure (40) in its own clay, breathing and blinking out of step with the others, with its
number on its shoulder (D517: a clay pebble 18 tall, radius 8, the needs-you surface and ink on the
needs-you ledge, a 1.5-pt ring of the ground it sits on), the name (15/700 ink) and the last line
(13 muted, one line, cut with an ellipsis). The row shown is the knob (the surface on its 4-pt
ledge), one element gliding from row to row on a spring (420 ms, bounce about 0.2), the chosen
figure 6% taller; hover is a light sunken ground; no tooltip. A figure hops once (700 ms) when
something new comes from its partner. D517: 272 wide from 1200 on the Mac and 1360 on the web;
under that 88 wide, each figure with its name under it (11/700). Reduce Motion: no glide, no
breath, no blink, no hop. D541: a pick shows that partner's conversation in place in the next
frame, held or peeked (no fade, no rise, never blank); the bar and the composer don't move.
On a phone it is a page of its own: the bar's **伙伴们** as a level's name with the places, rows 76
tall (figure 52, name 18/700, line 15), the add row at its foot; the conversation's bar starts with
the way up (D541): the drawn chevron (`Chev back`, 16) and the other partners' own figures, a stack
of up to three 24-pt discs in their clays (each on the sunken ground with a 1.5 ring of the page,
overlapping 9, the nearest on top), the others' number as a `CountPebble` on the stack's shoulder;
44 tall; at 360 and under, one figure and the number. A lone ‹ read as "back"; the faces say who is
there. The same in a fold's conversation pane (no column stands beside there); the list then opens
over that pane. From 700 to 999 (an iPad upright, a foldable open: one column) the slim list (88)
stands at the conversation's left and the column grows by its width. D545: the bar's first control
(a drawn window with its side column, `IconBtn` / `iconButton`) narrows the list to its faces (thin:
30-pt figures on a 56-pt strip on the web, 60 on the Mac, the number above each head), hides it, and
brings it back, remembered per device; hidden, the others' faces in the bar are the way back. The
list's width changes once at the press and then the list alone slides in 14 on `--t-across`; on the
Mac, thin, its band joins the bar's chrome under the window's controls. No pills, no coloured edge, no
" · " joins: each fact its own element.
- **Two faces of one page** (D1294: Tasks as a list and as a map): what leaves is gone in 80 ms, then the other comes
  over the plain page, `--t-across` in all, so two titles are never in one frame; the bar answers at once, the sidebar stands still; at once under reduced motion. Web `navMove("face")`, Mac `landTurn`.

**The knob (D270).** One look for "chosen", everywhere: the card's white raised on a 2-pt clay
ledge and a soft drop (`knob` on the Mac, `--knob` on the web). The place shown in the bar, the
strip's filter on On hand, the project chosen in the lens column, the row open beside the rail or
under the keys. Never a vertical bar at an edge, for selection or for state. Metadata (model, place, project) is never in the bar: it is in the
task's Details (D74).

**The button set (D262).** Exactly four kinds, and where each may stand:

| Kind | Look | Allowed |
|---|---|---|
| Primary | ink clay | the one decision of a card or sheet (Go, Merge, Update all), last in its row, at most one per group; never in a bar. An ask's Go leads its row instead (D482) |
| Secondary | cream clay | the other choices of a card or sheet (Hold, Not now); in a bar, **at most one worded one** (the place's primary action, e.g. 新建) and Update, at 36 (D270) |
| Accent | orange clay | send, and the equip; nothing else |
| Quiet text | flat ink, a tint under it on hover | crumbs, Reply…, Details, Cancel, 都按默认; every other action in a bar (branch, 工作台, ⋯, watch, full screen), pressed in while open; the conversation's counts link; never the way to a place |

A card's last line follows the set (D314): its one decision is a clay button at the right edge (a lone acknowledgement such as **完成 / Done** or **好 / OK** is a small secondary, never quiet text standing alone, which reads as a grey button under the pointer); a quiet text button stands only beside a clay one, at the left. Heights are the three constants (36, 44, 52), never a raw number.

**A tap that sends an action answers in the frame it lands in (D715, tapnow).** One path per client (`actions.go`; web `acts.ts`): the tap gets its own id, the pressed control turns to the busy control (the D552 spinner and soft ink), the item's siblings are held, and a second tap of it is ignored. It stays busy until the frame carrying that id's outcome arrives (the request's `clientId` echoed on `action_result`), the item leaves, or core answers no — then the one-line why stands under the row in the failed ink and the control is tappable again; 15 s with no word releases it with a gentle line, never a stuck spinner. A dismiss whose outcome is certain (不用跟了) closes its ask at once and keeps the row busy until the answer; a refusal brings the buttons and the why back. A decision card's Go/Hold is the exception: the card's answered state is the same-frame response.

**Mac and phone (D262).** The same places and the same bar on both, with these deliberate
differences: Settings is a place with a rail on the Mac and a pushed sheet on the phone (D150);
设备 is a place on the Mac and Settings' 你的设备 page on the phone, so a phone's bar has no 设备
button (wide web has it, opening that page); both follow the system's light or dark (D302).

**The first frame is the settled one (D262).** A launch never shows one state and then switches:
the Mac starts in the language it last followed from the person's words (`hints.StartLang`,
`SpokeLang`) and with the partner's name as last shown, its counts line says nothing for the
first second (no 连接中… flash) and keeps its height, and the page does not replay its entrance
when the home says welcome. The web starts in the language it followed last (`ducter.spoke`,
`startLang`), its kept screen (D209) names its language before the first paint, and a first open
with nothing kept shows only the calm ground until the home answers (at most 1.5 s, `settling`).
The ground comes at most once per page: once anything else has shown, it never comes back (D474;
before, a tab that painted its kept screen and caught up with an empty conversation fell back to
it for good). Past it, the page is never blank: the partner waiting with words, or why it
couldn't open with Try again (D474, `system.md`).

**Decisions in the conversation (D104; was D73).** The living message has no card. When the
user was away (it came before the window opened and was unread, or while the window was in the
background), a centered 12pt time line "你不在的时候 · 10:40 / While you were away · 10:40". A
task that didn't work is one sentence in the partner's voice with Details; work under way and
waits are not said. Each ask is the partner's words (18, regular), then its default in one 13pt
line in the needs-you ink with Details, then, on the ask whose default comes soonest only, one
36pt row: Reply… (text) · Hold (secondary) · Go-as-the-action (primary, last; zh "好，rebase").
The other open asks gather in one 13pt line, "还有 1 个等你定 › / 1 more waiting on you ›" and
"都按默认 · 2 / Go on all defaults · 2". The count shows only in the header. An answered ask
keeps its question and says the outcome once. Time lines (12pt, centered, muted) stand before
the first message, wherever 15 minutes passed, and at the first message of each half hour (D1183). Short code tokens in a message never break
mid-word; only a long path may wrap.

**The waiting line (D104, D425).** While the user waits on a reply, the clay partner (32pt) and
one 15pt muted line sit where the reply will land, from the moment of sending; the line follows
the partner's step and a 13pt reassurance joins it past 15 s and 45 s on one step. Words in
`design/quiet-conversation.md`. The header no longer says 在想…. The first line the
partner writes, while Ducter holds it, stands there in place of the step's words (D1274): the same
muted 15pt, wrapping under itself, at most 120 characters. **The partner acts out the step**
(D425): a loop of its own per step on its own art, about its feet, transform only, at most 6° and
2pt, starting and ending at rest: **think** (the idle face blinking; a sway −3° / +2.5° with a 1-pt
lift, `--t-alive-think` 2.8 s), **glance** (to −5° and 1.5pt left, a hold, to +4° right, a hold,
`--t-alive-glance` 3.6 s), **read** (the reading pose; still, then a nod of 2.5° and 1.5pt down
with a 2% squash, `--t-alive-read` 2.2 s), **lean** (in to 6° and 2pt, a hold, back,
`--t-alive-lean` 2.4 s), **look** (−6° and +6° each with a 2-pt lift, `--t-alive-look` 3.2 s);
past 45 s on one step only the breath. Mac: `aliveLoops` in `alive.go`, the same keyframes,
eased between keys, at the idle 30 fps. A new line comes in over `--t-say` (240 ms) on `--ease`:
opacity 0 → 1 and 3pt up; a line stays at least 1.4 s. Still while the page or window is hidden
and after 90 s with no input; reduced motion: the step's pose, still, the words cross-fade only.
The same line, with its figure as a slot (`AliveLine`, `aliveLine`), is every row that waits: On
hand's working card holds and fades what the task is on the same way and rests its coin and bars
with it; one message's many asks are each a row with its own figure (the agent's coin at 20).

### Shared controls (D161)

The author's rule: a card or a settings page shows **only shared controls**; no view styles a
button, switch, chip or row of its own. Each is defined once, per client, and a test fails when a
covered view draws a control any other way (Mac: `TestSharedControlsOnly` in
`apps/desktop/internal/views/shared_controls_test.go`; phone: `apps/web/test/controls.test.ts`).
A new control is added to the set (and to this table) before it is used.

| Control | Mac (`apps/desktop/internal/views`) | Phone (`apps/web/src/controls.tsx`) |
|---|---|---|
| The button family: primary, secondary, accent, text (D76), and the same clay disabled (half its opacity, no tap) | `button`, `buttonFor`, `buttonForState` (`components.go`); `iconButton`, `navButton` | `Btn` (its `disabled`) |
| A secondary button at work (更新中… / Updating… while what it started runs; D552): its clay on its ledge, the shared spinner before its words in the soft ink, no hover, no press, no tap | `busyButton` (`components.go`) | `Btn` with `busy` |
| A tap that sends an action: its own id, the pressed control busy in that frame, its item's siblings held, a second tap ignored, released by that id's outcome, the item leaving, one line of why, or 15 s with a gentle line (D715, tapnow). Every action frame is built here; the guard fails a view that builds one itself | `actions.go`: `actTask`, `actKeep`, `actHandoff`, `actOngoing`, `actWaiter`, `actUntil`, `actRoutine`, `actTaskButton`, `actKeepButton`, `actHandoffButton`, `actTaskDanger`, `actKeepDanger`, `actLine` | `Acts` (`acts.ts`) through `A.keepAction` / `A.releaseItem` / `A.takeHandoff` / `A.withdrawHandoff` / `A.ongoingAction` / `A.continueTask` and the existing action methods; `Btn` with `busy` |
| A no with its ways on (D1159): the sentence in the soft ink, then its ways, the first a small secondary, the rest text; a wait the person asked for with Stop waiting in the same shape | `refusal`, `ways` (`refusal.go`) | `RefusalLine`, `Ways` (`refusal.tsx`) |
| A bar button: a place's own action, the way to another place, Update (D262) | `navButton` (`components.go`), `placeNav`, `newTaskButton` (`chrome.go`) | `NavBtn` |
| Something under way said in the bar (an update running, D1152): its glyph and a word, flat and muted; a press opens where it is told whole | `barFact` (`components.go`) | the bar's own quiet fact |
| The chip under a message for the work it started (D653), by state: 在做 / Working its working mark; 等你 / Needs you the accent mark and ink; 做完了 / Done the check; 没做成 / Didn't work the failed ink; D1164's 你让它先停着 / You left it stopped the muted cross and muted words, no line under it | `views/subjectcard.go` | `SubjectCards` (`subjects.tsx`) |
| Quiet text button and link (检查更新, 看日志) | `quietButton`, `quietLink` (`quiet.go`) | `Btn` kind `text` |
| A button that opens a page elsewhere in a new tab (打开 Cloudflare, the sign-in link of 从外面连; D228; as a quiet text link with its chevron, 打开 BotFather, D283) | `button` then `openLink` (`abilities.go`); `quietLink` then `openLink` | `LinkBtn` (kind `text` for the quiet link) |
| A page named in running words that must wrap inside its column (a source under 怎么知道的, D482) | `wrapLink` (`finds.go`): underlined words, a link to the reader; D611: `TextLink` with `onClick` is the same look for a place in the app | `TextLink` |
| Switch; in a card whose other rows carry the 40 mark column its words start on that text column (Passwords & cards' keys; D720 setpolish-web) | `switchControl` (`shared.go`), inside `switchRow`, `toggleRow` | `Toggle` (`col`) |
| 怎么做到的 / How it works: an explanation one quiet tap away, under a row, a group's note or a pane's lede note (D424) | `how`, `explainedRow`, `groupHow`, `ledeHow` (`settings.go`) | `How` (its own `label` for 现在就更新 / Update it now); `Toggle`'s `how` |
| Segmented choice; the words take their own width before the options fold (a fold is one hairline list), and a phone's full-width track is capped to the card (D644) | `choices` (`partner.go`) | `Seg` (`sized`) |
| A row whose one line says a state in its tone (D731): the failed ink for a fault, the muted for a fact; an importer's row on Plugins | `tileRowTone` (`settings_rows.go`) | `GRow` with `tone="bad"` (`set-grid.tsx`) |
| A row's one-line path, its middle folded by the row's own width (Settings P3): the head ends in … only when the line is too narrow, the last folder (about 14 Latin letters, a Chinese character counting two) stays whole, the whole path in its tooltip; Accounts' notes and folders | the Mac's rows are wide enough for the fixed fold (`library.go`) | `GRow` with `lineTail` (`libPathSplit`, `.lib-path.split`) |
| A choice of a few as a row: its title on the text column, the choice at the right edge, on a phone under the words at the text column's width (D432); a group's choice rows share one column, the widest track's, so their left edges line up too (D618) | `tileRow` with `choices`; `choiceCol` (`settings.go`) | `chat-row` with `Seg` (`todo-src`'s shared 21rem); any card with `choice-col` (its tracks one width, `--choice-col`, 17rem by default; This computer, D720 setpolish-web) |
| A wait the person watches, across its card (a move's bytes, D1211): the update bar's groove and accent, 6 high at the column's width, gliding between two answers so it never ticks; a place is kept for it only while bytes move | `progressWide` (`devupdate.go`; `progressBar` is the small one in a card's corner) | the move page's bar |
| A pane still being read: its first group's shape, a soft sunken square and the word; the square breathes (1.6 s, still under reduced motion) on both (D432, D445) | `paneWait` (`settings_rows.go`) | `Waiting` (`set-grid.tsx`) |
| A line to copy (a command to run on a computer) with 复制 → 已复制 (D432); a line to run is a dark slab in both papers — the ink's slab in the light, `surface-sunken` with the ink in the dark, never the ink inverted to a cream slab (Batch C) — the accent's $ in bold mono; under 360 wide the whole line first, Copy under it (web); a check or a sentence to say on the sunken tint (D459) | `lendCopy` kind `line` / `check` / `ask` (`lend.go`); `codeLineColors` | `CopyLine` (`lend.tsx`); `--cmd-ground` / `--cmd-ink` |
| A pane's one switch: its first group's head row (mark, who it is about, this week in a few words, the switch), where it shows up as the group's last line, the said line under the group (D459) | `headRow` + `footRow` (`memory_pane.go`, `peers_pane.go`) | `GHead` + `Switch` + `GFoot` (`memory.tsx`) |
| A pane's lede under its title, every pane (D459) | `panelHead` | `PANE_LEDE` (`views.tsx`), or the pane's own lede with its note |
| A row's words beside its control while they keep 160, else the control under them on the text edge (D445; on a phone the web keeps a 12rem column, where English lines no longer come out under about 160) | `wordsThenControl` (`settings_rows.go`; `row`, `tileRow`, `headRow`) | `chat-row` / `set-item` (D273), and a group's head row `chat-head` by the same rule (D589, D618; never its switch); `Seg` stacks when its own words overflow |
| A live preview stage on the paper: the page's choices drawn as the thing they change, the partner smiling a moment after a change (D150, D445) | `lookPreview`, `notifyPreview` (`settings_delight.go`), `cheer` | `LookPreview`, `NotifyPreview`, `cheer` (`settings-delight.tsx`) |
| The partner's voice under a language choice: a small partner bubble in that language (D445) | `talkSample` | `TalkSample` |
| One of a few to go on from, the whole row its button, a chevron at its end (a step to start a new task from; D1276) | `goRow` (`shared.go`) | `GoRow` (`controls.tsx`) |
| Choice row (a theme, Remove's plan; D705 #284: a quiet variant for the personal places to pick from, its words on the step's text edge) | `selectRow` (`shared.go`; `quiet`) | `SelectRow` (`controls.tsx`; `quiet`; `off`: listed, not to be chosen, the row says why, D1212) |
| A clock mark beside a waiting line (a sign-in's wait, D955): a ring and two hands in the line's muted ink | `drawClock` (`components.go`) | `ClockMark` (`controls.tsx`) |
| A choice mark at a row's trailing edge (D705 #284): an empty ring at rest, filled with the check once picked; the ring is the affordance a touch screen can see, never a hint of its own; it is muted ink at 75%, 3:1 or more on every ground in both themes | `choiceMark` (`shared.go`) | `ChoiceMark` (`controls.tsx`) |
| A video's or a sound's player (D1179; the Mac's `playBar`, `scrubber`, D1195, with no full screen of its own): the position on the stepped control's groove (8, the accent up to the ringed thumb of 20) with a 44 hit area, then play, time, speed, sound and full screen as 44 glyph buttons; on a phone on its side all in one row; a clay play button of 64 on the picture only while it is paused | opens in the Mac's own app | `Player` (`player.tsx`) |
| A value row's side link (检查更新 and its 正在检查…, 没能更新 ›; D167) | `sideLink` inside `valueRow` (`settings.go`) | the `Versions` line under the device list (`Btn` kind `text`) |
| Disclosure row (素材和致谢) and link row | `disclosureRow` (`shared.go`), `linkRow` (`settings.go`) | — |
| Settings rail tab (D754, Batch A: from 1000 the wide web is the Mac's rail: its clay at 40, its name, its one line and badge, the chosen one standing on the sliding knob, 概览 first) | `railTab` (`settings.go`), the rail `settingsRail` | `RailTab` (`controls.tsx`); the rail itself `SettingsRail` (`views.tsx`) |
| Destructive text button (移除 MacBook, a connection's 移除; D1139) | `dangerText` (`shared.go`) | `DangerButton` |
| ⋯ that opens more in place | `moreButton` (`shared.go`) | `MoreButton` |
| A list the person orders by dragging (伙伴们 / Your partners; D975): the row held lifts onto Floating under the pointer, the rows it passes part on Snappy, the chosen pebble glides to where it will land, one order sent on the drop; a click stays a click (6 points first), a finger holds a row 350 ms first so a swipe still scrolls; the keys ⌥↑ ⌥↓ on a row (and ↑ ↓ on the grip) | the row itself, `reorderDrag` + `reorderDone` (`shared.go`) | `DragGrip` (six dots in the muted ink, a 44-tall target, at the row's end in Settings only; the list beside the conversation and a phone's list are dragged by the row, as the Mac's) with `useReorder` (`partner-drag.ts`) |
| A row's ⋯ that opens the one clay menu (Import's source row; D655) | `menuDots` (`menu.go`) | `MoreButton` with `Menu` |
| A name renamed in place | `cardName` (`devupdate.go`) | `RenameTitle` |
| An agent's coin in a tray, and the socket | `coinTile`, `socketTile` (`devicecard.go`); `trayToken` (`loadout.go`) | `CoinButton`, `SocketButton` |
| An ability chip with its ⓘ | `abilityChip` (`devicecard.go`) | `Chip` |
| One thing on a task's list (one-work.md §13): its state's mark, its name, its one line; open, what counts as done and the person's own word on it (没问题 / 再做一遍); a line with one button beside it, never inside the line's own press (都没问题 / All good, 把剩下的做了 / Do the rest) | `markRow` (`shared.go`) | `MarkRow`; `ListLineRow` with `act` |
| One line of a page the person keeps (说好的 / What we agreed, work-engine.md §5a): plain words that are a button; pressed, what changes them (the words box, Save, Cancel, Where you said it, Take off) stands in their place; a note under it only for what they must see without opening | `pageLine` (`components.go`) | `PageLine` |
| How far a task with a list is, on top of its talk: the count, what is worked on, one bead a thing (one bar in three lengths past 40); a button only where the list isn't beside the talk | `listLineRow` (`shared.go`) | `ListLineRow` |
| A card's foot that folds what can wait: how it's connected, its addresses (D398); 移除 stands under it, in sight (D1139) | `sheetFold` (`devguard.go`) | `Fold` |
| A fold read before it opens (D1010, a task's sections): its title with a short tag in the done tint, its muted line under it, wrapping, the chevron at the top right; each on the card's hairline | `stackFold` (`shared.go`) | `Fold` with `stack` and `tag` |
| A thing on a list that opens in place (big work's 清单 / List): its mark, its name, one line under it, the chevron at the right; what opens under it is the caller's, a hairline between two | `markRow` (`shared.go`) | — |
| The line on top of big work: its words over its bar; where the list isn't beside it the whole line is the way there and says so (看清单 / See the list), beside it plain words | `listLineRow` (`shared.go`) | — |
| A live step of a setup checklist (Nowledge Mem's setup, D664): its mark on the step number's sunken disc says how it stands (the number while next or later, the next one ringed in the accent; a drawn check on the done tint; the shared spinner while it runs or is looked at again; a drawn cross on the failed tint), its title, one line, then the next step's one action under the words; a later step muted with nothing to tap; its state also said in words for a screen reader | `setupStep` (`components.go`) | `SetupStep` |
| An optional step as one framed row that opens in place (锁屏时也能借给任务 ›; D398) | `extraStep` (`devguard.go`) | `StepRow` |
| A figure chip in 它的样子 / How it looks: the six, and in a partner's open row the person's own figure folders first, named by the folder, the worn one chosen (#374, D800); D956: behind 换个样子 (the quiet text button with its chevron), with folders two groups, 你加的样子 (up to 4 a row, 3 on a phone, chips wider with two-line names) over 自带的样子 (3 × 2) | `figurePick` (`figures.go`); 换个样子 `quietButton` | `FigurePick` (`partners.tsx`), `.fig-pick`, `.fig-groups`, `.fig-pick.yours`; 换个样子 `Btn` text `chev` |
| A partner's own figure with no frame for the state it shows (#374, D791 (b), D800): its idle wearing the state's drawn mark on a clay pebble in the state's surface and ink, ringed in the ground, on its ledge, at the figure's top right where the count pebble sits, a third of the face and never under 14; resting, the idle faded instead | `standMark`, `standMarkOn` (`customfigs.go`) | `.pose-mark` in `Avatar` (`views.tsx`) |
| A step's number in a short numbered sequence, a sunken disc (the lend sheet's three steps; a sign-in's two, D518) | `stepNumber` (`components.go`) | `StepNumber`; the lend sheet's `.lend-steps li::before` |
| One line in a list of devices | `listRow` (`abilities.go`) | `ListRow` |
| An app a source can read, on the accounts card (D166; the dashed 再连一个 too) | `appTile` (`shared.go`) | `AppTile` |
| The one card at an opened task's composer (D387, D1144): the effort's stepped control, then a line for 模型, 谁来做 and 哪台电脑, each turning the card to its list (its picture at 28, name, one quiet line, a tick; greyed with why when it can't); another agent or computer waits for the one Go at the card's width; a refusal under it in the failed ink | `tuneCard`, `tuneLine`, `tuneRow` over `menuRowEl` (`composertune.go`) | `TuneCard`, `Line`, `Row` (`composer-tune.tsx`) |
| A property pill that opens a short list, and that list's rows (New task's where, branch, computer, who, when; D185) | `pill`, `menuRow`, `menuRowEl` (the row too, to bring the chosen one into sight; `shared.go`; the list is `listPanel`) | `Pill`, `MenuRow` |
| Several of many in one pill (Languages I write in, D750): the list ticks and unticks and stays open, each chosen row checked | `pill` + `listPanel` + `menuTick` (`shared.go`; a check box to a screen reader; `menuRowAs` draws both its row and `menuRow`'s) | `MultiSelect` (`menu.tsx`, a listbox with `aria-multiselectable`) |
| One short choice in a row of them, the chosen one raised (New task's model and effort under the chosen agent; D202) | `choice` (`shared.go`) | `Choice` |
| A card folded by its own head, the chevron first (a file of a change, a group of them; D1285) | `cardFold` (`shared.go`) | `.fh-fold` with `Chev` (`changes-page.tsx`) |
| A count that opens its list, and a row of it that goes to its place (12 个文件; D1285) | `listOpener`, `listGo` (`shared.go`), the list a `listPanel` | `.wb-all`, `FileList` (`changes-page.tsx`) |
| Words cut to two lines that a press shows whole (你要的, over a change; D1285) | `wordsFold` (`shared.go`) | `Asked` (`changes-page.tsx`) |
| The way to code lines left out, as wide as the code (D1285) | `restLine` (`shared.go`) | the cut's row in `CodeRows` (`line-quotes.tsx`) |
| A group's name that folds it, with its count (By project; D244) | `foldHead` (`shared.go`) | the folding `Section` in `onhand.tsx` |
| A find field's look that opens a find living elsewhere (the sidebar's 找什么都行 opens Find anything; D966): findBox's sunken track, drawn lens and 40 height, the words in the placeholder ink, its key drawn at the right | `findOpener` (`components.go`) | `FindOpener` |
| The word beside a task's name (D1226): 复审 / Review, 实测 / Test, a round's time; 12 muted 500, a small gap after the name, never cut (the name gives way) | `roleText` (`taskname.go`) | `RoleWord` (`task-name.tsx`) |
| The sidebar's part head (D966): a 12-point chevron that folds the part (kept on the home), the part's name in the small 700 muted type that narrows the board when it is a group's or a project's, its right-click menu (置顶, + 待办, 重命名, 取消分组); its count beside the name where the number is the point (进行中, D1122) | `sidebarHead` (`sidebar.go`) | `SidebarHead` |
| A place at the head of the sidebar (D1154): 全部任务 / All tasks, Auto: the sidebar row's shape and measure with the place's own glyph for its mark and how many it holds at the right; no ⋯, no drag | `sidebarPlace` (`sidebar.go`) | `SidebarPlace` |
| The sidebar's row (D966): its state mark drawn on the ground with no tile (flag, pebble, ring, tick, cross; a dashed ring for a to-do that checks it; the Auto's lantern), one line of title cut with …, the right-hand words never cut; a second line only for what asks (the needs-you ink) or why it stopped, and in 进行中 where it stands, with its project at the right under the time where there is room (D1122); the knob for the open one; drags to reorder, onto a row to group, onto 置顶 to pin; its ⋯, in the time's place on the right text edge under the pointer (D1122), and right-click menu | `sidebarRow` (`sidebar.go`) | `SidebarRow` |
| Who carries the rows under it, in 进行中 (你交代的, an Auto's name; D1122): the quiet small type on the titles' own edge, not pressed | `sidebarSub` (`inprogress.go`) | `SidebarSub` |
| A pinned mini app's row in the sidebar (D1109): the sidebar row's shape with the app's clay (20) for its mark, its name, its own line under it in the quiet small type; at most four, above the tasks | `sidebarAppRow` (`sidebar.go`) | `SidebarApps` (`apps-shelf.tsx`) |
| How 全部任务 / All tasks is arranged (D1154): 按状态 按项目 as the segmented choice, then 紧凑 as a chip, in the bar after the crumb, from eight tasks or once chosen. The web still has D1121's 概览 列表 专注 | `arrangeBar` (`onhand.go`) over `choices` and `chipButton` | `Looks`, `LooksRow` (`focus.tsx`) over `Seg`, `.looks-row` |
| A fixed place in the sidebar (D1154: 全部任务, Auto): the sidebar row's shape, the place's own glyph for its mark, how many it holds at the right, the knob while it is open | `sidebarPlace` (`sidebar.go`) | not yet |
| A group's tabs (D1092, D1154): a 56 row over a column, each tab its task's state mark and short name on the ground, 36 tall (44 on a phone), the chosen one raised on the knob with its ⋯; the project after the name where the tabs' tasks are in different ones; the rest shorten to 92 before the row scrolls; ＋ after them; a carried tab shows a 3-point accent bar where it lands | `workTab` (`components.go`), its row `deskTabs` (`desk.go`) | `Tabs`, `Tab` (`focus.tsx`), `.ftab` |
| Back to the list | the chrome's crumb | `BackRow` |
| A system notice above the composer (the app speaking: a long outage of the link to the home, D532; see "Notices"); `more` opens under its words (which files, D1212) | `notice`, `aboveComposer` (`components.go`) | `Notice` |
| A group's add row: a drawn ＋ in the tile column, title, one line (D273); under an agent's own rows, on the agent row's geometry (no side inset, the ＋ centred on the coin's 36 column, the title on the agent's name; D820, another account); in Accounts' source tiles, the ＋ fills the tile column and the words sit on the group's text edge (`addRowEdge`, D847) | `addRow`, `agentAddRow`, `addRowEdge`, all by `addRowIn` (`settings_rows.go`) | `AddRow`, `AddRow flush` |
| A destructive action before it is confirmed (停用 OOMOL, 断开 Tuwa, 断开 Telegram; D289): quiet text, the failed ink only under the pointer; it asks in place, and the confirmation is `dangerText`; in a card's foot its words, not its tap padding, end on the switches' edge (D618; D582 keeps the padding) | `quietDanger` (`settings_rows.go`; the ask is `confirmRow`) | `DangerButton` with `quiet`; `.chat-foot`'s last action pulls its `--end-pad` |
| A row's or a group's last line's several actions as one group (换个账号 with 断开 Telegram, 看看我读了什么 with 停用 OOMOL, 去 Tuwa 录 with 录好了; D583): they share a line when they fit, the destructive one last; on a phone the group drops under the words at the right edge as one, and wraps inside itself only when even it alone can't fit; the last action's words end on the switches' edge (D618) | the control `Row` of `chatRow` / `chatFoot` | `g-acts` (`GFoot`, or a `span.g-acts` in `GRow` / the chat apps' foot) |
| A rare destructive action of something a row opens (移除 a partner; D583): inside the open row, at the far end of its actions line, across from the primary, as `quietDanger`; the row at rest shows only what is done often. Not a ⋯ menu: a menu of one item is a menu for nothing (D421) | `quietDanger` after a growing spacer | `DangerButton quiet` in `.partner-remove` |
| A row that opens more under it, a switch apart at its right edge (a source's service, a setup's step; D289); in a list with no mark to draw, no tile column (D582); under rows that end in their chevron (伙伴 / Partner's 默认用什么想事情, 做事的 and 更多, Settings P2) the chevron at the trailing edge on their line, never after the title | `openRow`, `openRowOn`, `openRowEnd` (both through `openRowAt`, `settings_rows.go`) | `OpenRow` (`end`); a `chat-row` with no tile |
| A row that goes elsewhere with its tile in the tile column (AI accounts → Devices with the agents' coins; D296) | `tileLinkRow` (`settings_rows.go`) | the phone's Settings list rows |
| A row whose whole body is the act (伙伴们's rows: the row opens that partner's edit in place; its stone and words, 正在聊 when it is, and the chevron at the trailing edge; Batch B) | `actRow` (`settings_rows.go`) | `RowAct` (`controls.tsx`) |
| The one switch alone at a row's right edge, its words the row's own (Memory's head row, D295; 用我的声音打, D296); a bare switch in a pushed page keeps its 44 × 26 box (the finger's 44 square under coarse), never a 56-tall padded row (D644); held off by how the home started (Memory pinned off, D348), its disabled form: shown, still, never changed (Settings P2) | `switchControl`; `switchControlDisabled` inside the row's control | `Switch` (`disabled`) |
| Words someone may edit in place before they go out (a reply already written in a find, D403) | `ui.TextArea` in a sunken well (`findDraft`) | `TextBox` |
| Several lines that are data, not prose (the sites an Exit lists, D840): a sunken well from `min` to `max` lines, a hairline that becomes the one accent ring while typing, its spoken label the caller's visible one above | `wordsWell` (`components.go`) | `TextBox` |
| Lines of code to type in, and code said in a card (直接改, D1285): the code's own type, no ground or ring of its own, as what holds it has the one ring | `codeWell`, `codeLines` (`components.go`) | `TextBox` with `code`, `.line-edit-code` |
| One line of words someone types (a partner's name, what it looks after; D536): 44 tall, a hairline that becomes the one accent ring while typing, never a second focus ring outside it | `lineField` (`components.go`) | `Field` |
| One numbered step of a setup on the tile column: its sentence, then its link or field (Chat apps; 从 1Password 用 / Use from 1Password, D1156) | `chatStep` (`chats.go`) | `Step` (`set-grid.tsx`) in `ol.chat-steps` |
| A row that goes on to its own page or next step (D1211, D1212): the whole row one press, its tile (or none), its title, one line or a few short facts, the chevron; the facts in the failed ink only when it says something is wrong for long | `onwardRow`, and `tileLinkRow` where it leaves the page, both by `onwardRowOpt` (`settings_rows.go`); a destructive question in its place keeps the title, with one more line for whoever needs it: `confirmRowTitled` (`more`) | `OnwardRow` (`set-grid.tsx`): 备份 / Backup and 搬到另一台电脑 / Move to another computer in Your devices, every place for a backup; the question, `GConfirm` with `title` and `more` |
| One of several days or files to choose (D1212): its time or name over its facts, the ring at the end; one that can't be used is muted, says why in the failed ink and has no ring and no press; more than fit in five and a half lines (three and a half under a notice) scroll inside the card | `choiceLine` in `dayList`, by `selectRowOpt` (`shared.go`) | `SelectRow` (`off`) in `.mv-copies` |
| A place for backups, as a picture (D1212): the product's own mark (Google Drive, Dropbox, iCloud, Box), else a drawn drive, disk, network share, folder, bucket or file in the line's ink; always on the white clay tile | `placeTile` (`backup_places.go`), over `brandTile` and `markTile` | `PlaceTile` (`backup-places.tsx`), over `BrandTile` and `Tile` |
| One part of a path's breadcrumb that steps back there (the folder browser, D457) | the crumbs in `folderBrowser` (`newtaskfind.go`) | `CrumbStep` |
| A row of a list walked with ↑↓, the keys' row tinted, hover moving it (the folder browser, D457) | `browseRow` (`newtaskfind.go`) | `OptionRow` |
| A drawn glyph alone as a button, its name the tooltip and the label (a tray row's 停下 / Stop; D521); a tooltip that adds its key, a toggle's state (the file viewer's 铺满 / Fill the window, ⌘Return; D567) | `iconButton`, `iconButtonTip` (`components.go`), kind text | `IconBtn` (`tip`, `pressed`, `cls`) |
| A figure card's pose that opens it large (D867): the whole cell is the button, heard as **放大看 / See it large** and the state, the action its tooltip; a zoom-in pointer, a sunken ground and the face lifted 2 on hover, settled on a press; D956: a partner's figure in its open row in Settings (heard with its name), opening its six states | `poseTile` (`components.go`; `rowFace`, `figures.go`) | `IconBtn` (`cls="pd-pose-btn"`; `.partner-face`) |
| The other partners' faces, a stack of up to three 24-pt discs in their clays with what waits in them on a `CountPebble`, the way up to (or back to a hidden) list of partners (D541, D545) | `othersStack` (`shared.go`) | `PartnersBack` |
| A partner's figure (D565): the six as a 3 × 2 grid of chips on a sunken track, each the figure in the partner's colour at one optical size with its name under it, the chosen one as the shared choices show theirs (a white surface on its 2-point base, ink 700); and the meeting, the six on a sunken stage breathing and blinking, the chosen raised and hopping, its name and manner beneath | `figurePick`, `meetStage` (`figures.go`) | `FigurePick`, `Meet` (`partners.tsx`) |
| The looks in Look and sound (D802): one wrapping row of tiles, Pebble first, each the look's own window in miniature in its own tokens in the current paper (the paper and its soft line, the person's bubble, the partner's stone beside the reply's bubble, what it noted; Plugins' card drawing without its words, which can't be read at 136 × 86), its name under it; the look in use wears the accent ring (2 pt, 2 pt of air, its room always kept) with its name in ink 700, the others in the soft ink; hover lifts 2, press sinks for 70 ms, the keyboard's focus is the ring at half strength; one tab stop (the look in use, else the first), Left and Right move one tile, wrapping, Up and Down a row to the nearest tile (one tile while they are one row), Space or Enter wears it, on both clients (D812); a look that can't be worn is grey by colour (D374) with its why under its name; two to a row on a phone. Never a palette strip or a trailing check | `lookTiles`, `lookMini` (`components.go`, `plugins_market.go`) | `LookTiles` (`controls.tsx`), `.look-tiles`, `.lt-mini`; `miniVars` (`plugins.tsx`) shared with Plugins' `.plug-preview` |
| One dense row of a quiet tray: a drawn mark, its words on one line, its facts at the right edge (a state word, a time in mono), a chevron when it opens, an action slot apart at the far right (the opened task's 后台 / In the background; D521; with nothing running and its finished ones folded it is no tray, one quiet row of the transcript's grammar, D949); a row that goes elsewhere (a task), its chevron pointing on and never expanded (伙伴 / Partner's 这周的额度用在了哪儿; D591, moved by D754) | `trayRow` (`shared.go`), `goes` | `TrayRow`, `goes` |
| A key drawn in its cap and what it does, in the small muted type (the working composer's 「↩ 插一句」, 「⌥↩ 等它做完再说」; D530) | `keyHint`, `keycap` (`palette.go`) | `KeyHint` |
| A dense table's row (列表 / List, D662; D702): 40 tall, its cells side by side (the columns belong to the list and appear only while they differ), the one row hover (D529), the row the keys are on ringed whole, its ring following the sheet's own corners on the first and last row (D1099; Mac `tableSheet`, `rowAt`; web `.lrow.at`), a picked row in the accent's 12% tint, the keys' row outlined inside in the accent (nothing moves); the whole row one press, ⌘-click and ⇧-click pick; a right-click (Control-click) opens the one clay menu with the actions that fit the row and their keys as hints; on a phone a held row starts picking (there is no standing Select); stopped is its own grey ⊗ with a muted title, never the needs ! | `tableRow` (`components.go`) | `TableRow` |
| One PR fact in a list row (D702): the drawn PR mark, `#n`, and where it stands in a word or two (`检查 2/3`, `已合并`, `可合并`) in the phase's ink; one cell, never the number and CI as two columns | `prCell` (`onhandtable.go`) | `PrCell` (`onhand-list.tsx`) |
| A filter that is on, at the head of the list (D702): one sunken clay band across the table, `筛选` in 13/700, each active fact its own element, the shown/total count `1 / 9` in tabular figures, then 清除筛选 and 存成视图 as quiet text buttons; drawn only while a filter is on | `filterLine` (`onhandtable.go`) | `FilterLine` (`onhand-list.tsx`) |
| The bar a selection raises at a list's foot (D662): **已选 n 个 / n selected** in 13/700, the actions that fit (or the one ask that names the count and what is skipped, with its Go and 先不), **取消选择 / Deselect** at the far end; a floating clay sheet the rows scroll under | `selectionBar` (`components.go`) | `SelectionBar` |
| A list's keys said once at its foot (D457's drawn caps): each pair a cap and what it does, wrapping | `keyCaps` (`components.go`, from `keyHint`) | `KeyCaps` |
| A look as a clay card on Settings › 插件 / Plugins (D678; D731): in a grid that fills the pane (at least 260 wide; two or more cards share the whole width; one column on a phone), the preview 132 tall running to the card's top edge inside its radius (the look's own paper, its live mini-window in its own tokens rising from the stage's foot; no inner frame, never a swatch strip), then one inner grid on every card: the name row 36 in the display face (⋯ when installed), the character line 24 in one line (measured: 暖色, 冷色, 素色, 深色; Pebble 暖色，默认) with a trust tag only from outside the official repository (Ducter 查过, 你加的仓库, 你自己加的; never stars), an optional status line, and the actions at the foot on one baseline across the row (装上, 试试, 换上, 正在用 with a drawn check, 更新); in use a 2-pt done ring drawn over the card; locked its preview faded under a drawn lock; an install's button fills with the accent under a second (web `Btn` `fill`, Mac `fillButton`; the in-use check `plugOn`, the lock `drawLock`) | `pluginCard` (`components.go`), the grid `plugGridW` (`plugins_market.go`) | `PluginCard`, `.plug-grid` |
| 试试 / Try it's bar (D678, D677 part 4): a floating clay pill at the window's foot while a look is worn for ten seconds, its accent pebble, 正在试{name} over 还没装，留着才装, 换回 {look} and 留着 at its end, a 3-pt accent track draining along its foot (none under reduced motion) | `tryBar` (`components.go`) | `TryBar` |
| A find field (找设置 / Find a setting, D663): the sunken 40 track (44 under a finger) with a drawn lens, the words, a drawn clear × once there are words; a hairline at rest, the one accent ring while typing; Esc with words clears them and stops there | `findBox` (`components.go`) | `FindField` |
| A setting a find found (D663): the pane's clay in the tile column, the setting's words over the pane it lives in (its own line, never joined), its value at the right edge, a chevron; the whole row one press, at least 64 tall; the keys' row tinted only where there are keys | `findHitRow` (`settings_rows.go`) | `OptionRow` with `set-row sf-row` |
| A turn's work folded under one quiet line, a row of the one grammar (D949): the stack, 「12 步，3 条消息」 / "12 steps, 3 messages" in 13 regular muted ink, a small × in the failed ink with how many failed, the chevron at the trailing edge (D530) | `workHead` (`shared.go`) | `WorkHead` (`.work-head`) |
| A turn's work with its counts, a work object (D677): the same head as a quiet sunken pill 24 tall that holds only its own words (never the column's width, no ledge: no louder than the rows it folds, D949), 「8 步，1 条消息」 in soft ink at 13 regular, then 「改了 3 个文件」 「跑了 5 条命令」 「1 分 12 秒」 muted, each its own element, the chevron inside the pill; no hairline | `workHeadFacts` (`shared.go`) | `WorkHead` with `facts` (`.work-head.counted`) |
| What Ducter told a task, as a margin note (D677): the owner partner's own figure at 16 (a wake, the task's own wait come true, a small faint dot instead: no one's words, and a loop draws hundreds), one line in the person's words made from facts (「Ducter 告诉它 #11230 合进去了」) at 13 muted, a row of the one grammar (D949): its facts and its time at the trailing edge, then the chevron; the whole row opens the text the task read under it, in a sunken well, in place | `relayLine` (`taskresult.go`) | `RelayLine` (`task-result.tsx`) |
| A restatement folded (D677): a muted check in the done ink, 「又确认了一次，没有变化」 / 「又确认了 3 次，没有变化」 at 13 muted, a row of the one grammar (the time and the chevron at the trailing edge; D949); the whole row opens what it folds | `againLine` (`taskresult.go`) | `AgainLine` (`task-result.tsx`) |
| A task's result, once (D677): a clay card on its ledge, the state's mark and word in its ink with the time at the right, its objects in a wrapping row (each PR's chip opening it, where it stood as a `tag`, its checks; the branch's files and +n −n), then the summary at the reading measure; when the card stands for the agent's last message (D680), a quiet **它的原话 / Its own words** with a chevron opens those words in place on the sunken well | `resultCard` (`taskresult.go`) | `ResultCard` (`task-result.tsx`) |
| One step of an opened task, and the one row grammar every event row of the transcript shares (D530, D949: a step, what Ducter told it, a restatement, saved progress, a fold, the background's finished ones): 28 tall, a 16 drawn mark, the words in 13 regular (a step: a plain verb, its object; a full 40-character hash said by its first 7, the whole on hover), then at the trailing edge its facts or time (12, tabular, muted) and the 12 chevron when it opens, the chevron's room kept on every row so the times stand in one column; rows that follow rows stand as one list; hover a soft tint that pads into its own negative margin, so nothing moves | `stepLine`, `stepLineAt`, `stepLineEnd`, `rowEnd` (`shared.go`) | `.sline > .step` in `transcript.tsx` |
| A step's object in mono 12 on the inline code tint (`Sunken`; one step up, `Surface`, in the dark: `chipGround`, web `--chip-ground`), 20 tall, radius 8, one line cut with an ellipsis, its whole on hover; never pressable (D530) | `stepChip` (`shared.go`) | `CodeChip` (`.chip-code`) |
| A one-time code to type on another page (登录 GitHub's 8694-B656; D599): the code large in mono on the paper set into the card, selectable whole, 复制 / Copy at its right saying 已复制 / Copied for a moment; faded and struck through once it ran out, with no Copy | `codeToCopy` (`asktext.go`) | `CodeToCopy` |
| An ask's own words (D599): selectable; each link a real link, underlined in the needs-you ink, opening in the browser (Safari on an iPhone); each code (in backticks, or a one-time code as a CLI prints it) on the inline code tint with the drawn copy mark, one tap copies it and the mark turns to the check | `askText` (`asktext.go`) | `AskText` |
| A file a step read or edited: a 12 page (or picture) mark and its name in mono 12 on the inline code tint, its tail on hover; it opens the file in Ducter's viewer (D356) when the path is known; under 480 wide a run of reads shows its first file and counts the rest (D530) | `fileChip` (`shared.go`) | `FileChip` (`.chip-file`) |
| An Auto's mark (D1185): a clay lantern, lit on duty, the flame alive while a round runs, dim when paused, out when stopped, out with a tick when it ended well; needs you and trouble use the row marks in its place. From 20 to 64 | `keepMark` (`keeps.go`) | `KeepMark`, `AutoPlaceMark` (`keep.tsx`) |
| A Go card's kind mark (D642): one drawn mark at the leading edge of its words, for the thing being approved before it is read (a mail, a message, a call, a payment, a checkout, a PR, a comment, a close, a file, a task write, a reminder, a sign-in, a key, a phone, a computer, a plugin, a rule, a loop, a tunnel); monochrome on the 20-point grid, never an emoji or a filled tile | `kindMark` (`components.go`) | `KindMark` (`controls.tsx`) |
| A calendar entry's date leaf (D642): a small clay tile, the month on a band with the calendar's own colour as a dot (never a bar), the day large, the weekday under it; a drawn check after Go, a cross on failure, a quiet strike through the day for a removed event | `dateLeaf` (`components.go`) | `CalLeaf` (`controls.tsx`) |
| The drawn chevron of anything that opens more (D213) | `drawChevron` through `glyph` (`quiet.go`) | `Chev` |
| A group of separate facts, spaced, wrapping (D291) | `facts` (`facts.go`) | `Facts` |
| A toast: one sentence that goes by itself, with an optional action (D527) | `toastSlot`, `toastCard` (`toasts.go`), said through `c.Toast` / `c.AddToast` / `a.toast` | `Toasts` (`views.tsx`), said through `A.toast` |
| Any menu: a ⋯, a right-click or long-press menu, a short pop-up choice (D421) | `menuButton`, `contextMenu` (`menu.go`) | `Menu`, `MenuItem`, `MenuSep`, `MenuHead`, `Select` (`menu.tsx`) |
| The locator: a long transcript's rail at its right edge and its card, one drawn mark per landmark, the same mark in the card's row (D526); where it stands it is the page's one scroll indicator, the list's own bar hidden (D949) | `locator` (`taskpage.go`), `markOf`, `drawMark` (`locmarks.go`) | `Locator`, `Mark`, `markOf`, `railMarks` (`transcript.tsx`) |
| A count of what needs you on a figure or a back button (D517): a clay pebble 18 tall, radius 8, the needs-you surface and ink on the needs-you ledge, a 1.5-pt ring of the ground it sits on | `countPebble` (`components.go`) | `CountPebble` (`.pl-n`) |
| Something new said that needs nothing (D810, #407): an 8-point round dot in the soft ink, never a state's colour (the accent is the needs-you dot's), never a number, no glow and no motion. At a partner's row's trailing edge, on the name line's middle, right-aligned with the row's end (a long name is cut before it, never under it); where the row has no line for it (the slim and thin lists) on the face's top-left shoulder (the count's is the top-right), ringed 2 in the ground it sits on; in the bar's stack of faces, 6 round, centred under its face. Its words are the row's label (「{name}，有新消息」 / "{name}, new message") | `newDot` (`components.go`) | `NewDot` (`.new-dot`) |
| A needs-you count as a door (D535): a pebble with a pointer's room round it that lifts a point under the pointer; the bar's 「n 个待你处理」 as a quiet text button in the needs-you ink; the line over the composer as a clay pill 30 tall in the needs-you surface on its 2-pt ledge, its words 13/700 and the drawn chevron, sinking 2 pt pressed. A tap opens the next item that waits | `pebbleDoor`, `countDoor`, `needsDoor` (`components.go`) | `CountPebble` in a door row, `CountDoor`, `NeedsDoor` (`.sum-needs`, `.needs-door`) |
| **The composer**: words for the partner or a task with the round accent send (the conversation, an opened task, a Keep's talk box, a small app's ask, which comes up on 修改, ⌘L or / and is never a bar under an app at rest (D603), a call's reply; D519). One card (`Surface`, `RadiusXL`, `Raised`), words growing to five lines then scrolling inside (the cap from their own line height), the caret in the accent, one 2-pt accent ring on the card on focus with a pointer (none on a phone); the placeholder the longest of its list that fits one line, never cut. D547: every button in its row (attach, the mic, Stop, Send) one size (44, the Mac's `ControlMD`), round, `S2` from the card's edge, on one bottom line, the words' single line centred on their centre, so as the words grow only the card's top moves; attach and the mic quiet (under 420 wide the mic steps aside while there are words), Stop the secondary clay kept 20 from Send (there while the task works, and while it rests on a wait of its own, D1229); the pictures picked inside the card above the words; an opened task's card tiered at every width (the words their own line, under them attach, the model chip, the meter, then Stop and Send at the right edge, every control on the row's one centre line; D929: the row is measured first and gives way in one order, the hints, then the meter's word, the agent's name and the effort's word, the model's name cutting last; the hint, 「/ 能做的」 alone, shows only while the box has the keyboard and is empty, and only where it fits beside what the row holds, so taking focus moves nothing; at rest no key legend, D949; under 340 the meter's number goes before its ring; the web measures at every width, so a narrow pane keeps what fits, D936). After this turn is the send's alternate in its menu (right-click, a long press on a phone). The send in three states: empty (sunken and flat, its arrow muted, not pressable), ready (the raised accent, a small pop as it becomes so), sending (pressed into its ledge, the words greyed, until the home has them) | `composerBox`, `sendButton`, `roundButton` (`composer.go`) | `ComposerBox`, `SendButton`, `AutoText` (`composer.tsx`) |
| **An answer in the person's own words**, where a card asks (a question card's 自己说 / Reply on every surface, a plan's change, a call's question; D1184): the composer itself pressed into the card, never a field and a button of the view's own. A well with the card's padding round it (sunken on a plain card, `Surface` on the needs-you peach, where the sunken tint is mud), 6 round a `ControlSM` send (36, 48 to a thumb), corners half the send plus 6, a line's rim that turns accent on focus; empty, the send wears whichever of the two the well doesn't; the words grow to five lines, the send stays at the bottom right. Under it only 取消 / Cancel, quiet, its letters on the card's text edge. Enter sends, Esc goes back; it rises in 220 ms, still under reduced motion | `answerBox` (`composer.go`) | `AnswerBox` (`composer.tsx`) |
| **An ask with a card of its own** (a loan, a tap on the phone, a recording, a sign-in, a step, a checkout, a payment, a key; D1187): the partner's words in their bubble with the kind's mark one line tall on the first line's middle, then one card: facts, the note (with the closed eye when Ducter doesn't look), then the action and the quiet ways out in one row, 44 tall to a thumb. Beside a wide conversation the card is as wide as its words, 24rem at least. Answered, the person's own turn says the button's words and only facts stay | `decisionTray`, `decideRow`, `handsetNote` | `AskCard`, `EyeNote` (`views.tsx`, `live.tsx`; `.ask-card`, `.ask-acts`) |
| Numbered chips in a composer (D704, D706; #307's quotes): the shared ref-chip with its number bead in the accent, what it points at (a pin's name, or a quote in the language's marks, a code quote in mono), the person's note in muted ink, × to drop one, and **清空 / Clear** (the shared text button) from two; a chip whose label opens something (a quote's note; a sent quote's message) has the label as the button and stands pressed in while open; read-only (no ×) in a sent bubble | `pointChips` (`pointchips.go`; the app window's pins, the conversation's quotes and its sent bubble, the opened task's pins) | `PointChips` (`point-chips.tsx`; `items`, `onOpen`, `words`) |
| Lines quoted from code (D1160): the same chips, the label in mono as file and lines, `已变 / changed` as a quiet mark; the picked lines on an accent wash; a drawn + at the number under a mouse; the note a shared field under the lines | `quoteLines`, `linePlus`, `lineNote` (`linequotes.go`) | `line-quotes.tsx` |
| What stands where the words go while the person has the task in their terminal (D1161): a quiet panel in the composer's place, a title, one muted line, the command in mono, buttons at the end with one primary | `terminalBar` (`interminal.go`) | `TerminalBar` (`in-terminal.tsx`, `.term-bar`) |
| A section's name over its card (待你处理, 手上的, 每一轮, 怎么做; D519): XS 600 muted, a heading; inside a card's own groups (D616: 手上的事) | `secHead` (`composer.go`); `secHeadIn` for a group inside a card | `SectionHead` (inside a card, its flush variant is the same control) |
| A small state word on its tint (照看中, 1 件在等你, 11 月 22 日起; D519): on (done), needs, plain (sunken); D542: working, waiting, failed for an opened task's state; one line, clipped to its column by construction (Shrink 1, MinWidth 0, at most 320; the web `max-width: 100%`), with an ellipsis and the whole word on hover — a length of data such as a Keep's end never draws past its column (D715, tapnow) | `tag` (`composer.go`) | `Tag` |
| A quiet chip that is itself a small button (D685, D677 (2): 「旁边还有 1 个」 over the folded columns; D1194: with a drawn mark before and a quieter word after, opening the clay menu, the Mac's `chipMenu`): a sunken clay pill 30 tall in the muted ink, the surface and its knob when open; never a grey button, and never louder than the one clay verb beside it; D722: with a small drawn × after its words when the whole pill is one act that leaves a mode (the subject lens's chip), the × its affordance, never a second target | `chipButton`, `chipButtonClose` (`components.go`) | `ChipButton` |
| **What goes out on a Go** (D1134): under a write card's question, above its buttons, one `Surface` box: who and what about, each a muted label and its value at `SM` 600, a `LineSoft` hairline, then the words whole at `SM`, selectable, never shortened | `goesOutBox` (`goes_out.go`) | `GoesOutBox` (`controls.tsx`) |
| **What a Go changes** (D1221): under a card's question, above its buttons (inside the same card in the conversation), each change under an `XS` 700 label and the heading it stands under: what comes in at `SM` 600, what goes struck; a setting's old value struck over the new. What lets an Auto do more is first and open (four lines, fewer when they are long); the rest is behind one line with a count and opens in place; a line past 200 columns is cut with 看全句 / Show it whole. In the conversation its lines and its choices start where the question's words do, open and answered alike. Drawn from the card's data (`keep.words.lines`, `keep.set.edits`), never read back from its text; a card without the data stands as written | `changeBox` (`autoask.go`) | `ChangeBox` (`controls.tsx`) |
| **The backstory line and its timeline** (D722, 前因后果 / How we got here): above a needs-you card's question, one quiet line at `XS` 600 in the muted ink — the person's own words that started the subject, with when, and how many steps since as its own element with the drawn chevron; the whole line is one press that opens the timeline in place. The timeline: a `LineSoft` hairline, then each step its own element, never dot-joined (D291) — a caption (who and when, `XS` 500 muted, tabular figures; the person, the partner by name, or the task by its short title, never 它 / it) and its words (`SM` 400 in the body ink, up to three lines, cut at a word's end); a step with a place in the conversation is one press (hover warms within the ground, D529) that goes there and is found; a report step is a line. The middle of a long subject is its own quiet text button (「中间还有 n 步」), opening the rest in place; the foot is 「只看这事 / Only this subject」 (the lens) where the surface is the conversation. Never a box, a tinted panel or a bar down the side (D441); the question stays the loudest thing on the card | `backstoryLine`, `backstoryStep` (`components.go`), `backstory` (`backstory.go`) | `BackstoryLine`, `BackstoryStep` (`controls.tsx`), `AskBackstory` (`views.tsx`) |
| A column's title as the way to focus it (D685, D677 (2)): one line of the display ink, cut where the column ends, the whole title in its tooltip and spoken name | gone (D1154) | the column head's title button (`task-cols.tsx`) |
| One folded column, opened as a tab at this width (D685, D677 (2)): a small pill in the muted ink, the focused one on the surface and its knob | gone (D1154) | the tabs row (`task-cols.tsx`) |
| A slim clay pill on the reading measure, a 24 mark then its facts (the lead in ink, one in the needs ink, the rest muted), the whole one action (D544: a task in rounds' line under the bar: 看守中, 1 个在等你, 下一轮 18:49, 第 302 轮) | `factPill` (`shared.go`) | `FactPill` |
| Where the person's words were written, over the first of a run from one chat app (D1209): the app's own mark at 14 and 来自 Slack / via Slack in muted `XS`, no fill, ending on the bubble's words' edge, 4 over the bubble; beside it a text button at the same size (前面 6 条 / 6 earlier messages, the drawn chevron) that unfolds the thread before them on `Sunken`, plain text under each name, 8 over the bubble | `saidIn` (`saidin.go`), `quietSmall` (`quiet.go`) | `SaidIn` (`said-in.tsx`) |
| A small sunken chip on the right, a partner's stone then a few words, one action when it names a partner (show them): who passed the person's words on (D486), who has them now (D972) | `partnerChip` (`shared.go`) | `PassedFrom`, `PassedTo` (`partners.tsx`) |
| A list's time column (a Keep's rounds; D519): one line, tabular figures, one width (`--time-col` 76, Mac `timeColW`); today its clock, else its day (`colTime` / `i18n.ColTime`) | `timeCol` (`composer.go`) | `TimeCol` |
| The @ and / list over a composer (D534): sections with drawn glyphs, ↑↓ Enter Tab Esc, hover and click without taking the focus, above the caret and never past the window, a sheet with 48-tall rows on a phone or under 560; and a reference in a sent message, its glyph and name on the bubble's own ink at 13% | `mentionPop`, `refChip`, `drawKind` (`mentions.go`) | `MentionPop`, `RefChip`, `KindGlyph` (`composer.tsx`) |
| A button of the family that opens the clay menu under it (a Keep's 暂停 with its choices; D421, D519) | `menuOpener` (`composer.go`) | `Btn` with `chev` and a `Menu` |
| A rule row changed in place (a Keep's 怎么做, D533): its name XS 700 muted and its value lines; D592: while it may change the whole row is the button, the drawn chevron at the name's right (Faint, muted under the pointer), the one row hover padding into its own negative margin, its name for a reader 修改「…」 with the value (never a lone 改); open, the control in its slot, then 保存 (primary, first, on the left; `saveLabel` / `savingLabel` where the action is 搬过去 / 在搬…, D611) and 取消; the open control takes the keys, Enter saves, Escape cancels; a value may be a path in mono (`mono`, D611); an error under the control in the failed ink; D1145: with nothing to edit and one action, a secondary button at the row's right end (`act`: GitHub 登录's 登录) | `editRow`, `openWell` for a well (`edit.go`) | `EditRow`; the `.er-well` button in `keep.tsx` |
| A whole number with its unit word after it ([45] 分钟一轮, [10] 个一天; D533): on D536's one-line field, digits only, tabular figures, 88 wide; the caller checks its range and says it in the failed ink | `numberField` (`edit.go`) | `NumberField` |
| A task's row as a link (D578): the row's own look, an `<a href="#task=…">`, so middle-click, ⌘-click and Copy Link open it in a tab; a plain click opens it in place; On hand's ⌘-click and Shift-click still pick; Space opens it as Enter does | — (the Mac has no tabs) | `TaskLink` (`.task-link`) |

**Deny by default (D519).** The guards cover every view file, never a list: Mac
`TestSharedControlsEverywhere` walks every `.go` file in `views` but the files that define the set
(`components.go`, `quiet.go`, `shared.go`, `menu.go`, `composer.go`, each with its reason), and web
`apps/web/test/controls.test.ts` walks every `src/*.tsx` but `controls.tsx`, `composer.tsx` and
`menu.tsx`. Views that drew raw controls before the rule stand on a ceiling list that may only
shrink (`todo.md`). The composer has its own check on both: no send, arrow or words-and-send pair
outside `composer.go` / `composer.tsx`.
| The one row hover (D529), every row and card a pointer opens (On hand's rows of every kind, a helper's and a Keep's head, Past tasks' cards, Settings rows, the Devices list, the rail): **never reflows** (its size, line breaks and positions stay; what it reveals keeps its room, or comes in over the time in a fixed slot, by opacity); **the fill warms within its ground** (a neutral card toward `SurfaceSunken` at 55%, in dark toward `SurfaceRaised`; a row on a sheet standing on the needs-you ledge within the needs-you surface; a row on the paper to `Sunken`; never ink over it, never grey); a free-standing card lifts by its shadow alone, never by moving (D76); **revealed controls** are the shared icon buttons at `ControlSM` (×, ⋯, Pause), on the row's line, and Tab reaches them (focus inside the row reveals them as hover does); a row that already shows its actions (看看为什么, 再试一次) puts its ⋯ last in that group, never a second line; 140 ms easing out, no fades under reduced motion; **its corners are always round** (D1166): the row's own radius, or, on a row that runs edge to edge in its card, one slab laid in it, 8 out from its words, never the whole square row | `rowHover` with `rowGround.in(padY, padX)`, `rowSlab`, `rowHoverFill`, `revealSlot`, `cardLift` (`components.go`); `finishedActs`, `finishedMore` (`away.go`); guarded by `rowhover_test.go` (every row hovered at 1000, 1150, 1400: no box moves) | `--slab` (a state sets it, never `background`), `--row-hover`, `--row-hover-needs`, `--t-hover`; `FinishedActs` with `menuOnly` inside `.oacts`; guarded by `row-hover.test.ts` (row :hover rules change paint only) |

### One menu (D421)

The author, on the Mac's 你的小应用 ⋯ (a grey system menu, the system font, 删掉 unmarked):
"我们好多下拉菜单忘了样式哈". Every menu and every short pop-up choice in both clients is **one
clay component per client**, and a test fails on any other:

- **Look, from tokens:** the card's `Surface`, a `LineSoft` hairline, `RadiusMD` corners, the
  `Floating` shadow, `S1+2` padding (the same as `listPanel` and the Ongoing popovers); rows of
  the `SM` type with `S2`×`S3` padding and `RadiusXS` corners that warm to `SurfaceSunken` on
  hover, keyboard focus and press (never the accent's fill); a destructive row in `Failed.Ink`
  (Mac `Danger()`, web `danger`); an optional leading glyph, drawn (Mac `menuGlyph`, web
  `glyph`), never an emoji; a `LineSoft` hairline between groups. Light and dark from the same
  tokens. Labels size the menu (no width cap that cuts a short label).
- **Keys and roles:** Up/Down, Home/End, a first letter, Enter/Space, Escape back to the opener; a row's own key, when it has one, is a small muted cap at the row's end (`MenuItem.Shortcut` on the Mac, `keys` on the web's `MenuItem`), never part of its words;
  the Mac's drawn menus read as menu button, menu and menu item (MyGo `PopoverMenuButton` /
  `PopoverMenu` under `menu.go`'s theme); the web's `role="menu"`/`menuitem`, `listbox`/`option`
  for `Select`.
- **Placement:** inside the window. The Mac menu flips to the side with room; the web panel goes
  above its opener or slides in from an edge (`keepInside`), and `Select`'s list floats on the
  page's top layer, pinned to its control, so no card clips it.
- **Chevron (D702):** a menu opener's drawn chevron points **down** at every width (the web
  menu opens in place, above or below its control), and stays down while open; a link that goes
  somewhere keeps the right chevron. Never a right chevron for a menu on a phone and a down one
  on the Mac for the same control.
- **Native only where macOS expects it:** the menu bar and the menu bar extra (`main.go`), and a
  text field's own editing menu. Under a finger on the phone, a small app's `k-select` opens the
  phone's own picker.
- **The small-app kit:** `select.k-select` is the kit's clay select (closed: a sunken field with a
  drawn caret; opened with a mouse: the kit's `.k-menu` list, `APP_KIT_JS`). The home's lint
  rejects any other `<select>`.
- **Guards:** Mac `TestMenusGoThroughTheClayMenu` (no `Menu(`, `ContextMenu(`, `PopoverMenu*(`
  or `ui.MenuBase` outside `menu.go`); web `apps/web/test/menus.test.ts` (no `role="menu"` or
  `<select` outside `menu.tsx`, and the kit's lint).
- **Not menus:** pickers that hold more than rows (the pills' `listPanel` lists with their
  checks, the Marks popover, Ongoing's ⋯ that unfolds the 改时间 form in place) stay clay
  popovers of their own.

### The locator's marks (D526)

The author, on the locator over a PR review: 「这个 mini map 的三个 message 点很没有美感，缺乏打磨」. The
rail at an opened task's right edge is the card's list drawn small: one place per landmark, in
order, 12 apart while it has room (at most 360 tall), so the row the pointer chooses is the mark
under it. Each landmark has one small drawn mark, the same on the rail and in its row. **Shape says
what it is, tone says whose**, every colour a token:

| Landmark | Mark | Tone (Mac `Locator.*` / web `--mark-*`) |
|---|---|---|
| The person's words | a dot, 5 | `You`: their bubble's orange a step deeper on light (`#C85F1A`; the bubble's `#FF8A3D` is 2.3:1 on white), the bubble's own on dark |
| The partner's words | a dot, 5 | the partner's clay: `ClayMark` / `--mark-clay` (the default's sand clay deepened, never the person's orange), another partner's recoloured by its look's hue turn and saturation (`theme.LookTone`; web `filter: var(--clay)` under `data-look`, D497) |
| A task handed over | a rounded square, 5.5, corners 1.5 | whose hand it came from: `You` or the partner's clay |
| A result | a ring, 6, 1.5 stroke | `Done`, `Failed`, `Progress` |
| An ask | a ring round a dot, 7.5, 1.25 stroke, dot 3 | `Ask` while the task still waits on it; `Progress` once answered |
| Anything quiet (a wake, a note, a compaction, a switch, a move) | a dot, 2.5 | `Quiet` |

**Contrast:** every mark is a graphic and keeps 3:1 (WCAG 1.4.11) on every ground it is drawn on (the
page, the card, the sunken track and a chosen row, the knob), in both themes and in every partner's
clay; so is the knob's hairline and the chosen ring (`theme/locator_contrast_test.go`, which also holds
the web's `--mark-*` to the same values). A mark is never dimmed below full: one at 70% loses it.

- **At rest** the rail shows only the marks that matter (the person's words, a task handed over, a
  failure, an ask that waits), in full; the rest are hidden. Pointed at, open or focused, a sunken
  track (`SurfaceSunken`) fades in behind it (`Snappy`, web `--t-fast`) and every mark shows.
- **Where you are** is the places' knob (D264): `SurfaceRaised`, a 1-pt `Locator.KnobRim` hairline
  (3:1 on the page in both themes) on a 1.5-pt `Line` ledge, 10 wide, over the landmarks in view; its
  ends glide (`Smooth`, web 260 ms).
- **Crowded:** where two marks would touch (closer than 7) the one that matters more is drawn: an ask
  that waits, a failure, the person's words or a task handed over, the partner's words, a result,
  progress, quiet.
- **The mark chosen** in the card wears a 12-wide `Locator.Chosen` ring that glides to it (`Snappy`, web
  `--spring`); its row is the sunken clay.
- **The card** is the one menu's card (D421): `Surface`, a `LineSoft` hairline, `RadiusMD`, `Floating`,
  6 in, 340 wide, at most 420 tall; rows 28 high: the mark in a 12 cell, one line at `SM` 400, the
  time in a right column (at least 40, right-aligned, `XS`, `InkMuted`, tabular). One weight for every
  row: in view `Ink`, else `InkSoft`, quiet `InkMuted`; never bold, never a pill. The task handed
  over reads as the task's title, never the brief's words to the agent; 交给它的事 and 问了你 are
  spoken labels only.
- **Motion:** the card rises out of the rail over `EnterDur` (220, scale 0.94 and 6 from the side;
  120 out). Reduced motion: nothing moves; colours still change.
- Shots: `.shots/minimap/`.

### No joined text (D291)

The author, on the Mac's device cards ("iPhone · Ducter", "14 小时前" under it): "不能有这样的文本拼接的
UI 设计". A line built by gluing facts together with a separator ("连不上 · 最后在线 3 小时前",
`[harness, model, effort].join(" · ")`) hands the reader a string to take apart again, and it reads
as a database row, not as a partner talking. **The UI never encodes structure by joining strings
with a separator.** Each fact is its own element with its own role:

| The fact | Its element | Example |
|---|---|---|
| The thing's name | The title, alone. Never a kind or brand appended to it | iPhone (not "iPhone · Ducter") |
| What it is doing, said | One secondary line, only when it reads as a natural phrase or sentence in the partner's voice | 14 小时前在线 / Online 14 hours ago; 在 hel 上跑 / Running on hel |
| State | A state word in its color with its dot, its own element (`StateTag`, a dot) | 连不上 / Can't reach in the failed ink |
| A count or a time | Its own muted element, right-aligned in a row or after the line, tabular figures | 3 个 / 3; 21:59 |
| A kind | The icon or the art (a device's art already says it is the Ducter app) | the iPad art, no "Ducter app" words |
| A group of metadata | Separate small elements spaced by a gap token (`facts` / `Facts`, S3), free to wrap | Claude Code  Opus  深入 |
| Provenance, a source | A quiet chip or a small label of its own | 经过 oo |
| A plain-text surface (a push, a notification, a copied or shared line, a toast) | One natural sentence | 修好了 compaction 测试，连跑 50 遍全过。 |
| An accessible name (aria-label, a Mac control's Label) | Spoken: the facts read as a list aloud, "，" / ", " (`spoken`) | 打开，iPhone，14 小时前在线 |

Decide case by case which of these a line needs; never swap "·" for another glyph, a slash, "|",
or "，" and call it done. A secondary line that would need two clauses usually means one of them
is a state (a dot) or a time (its own element), or should not be there at all.

Allowed, because they are typography, not joiners: an en dash in a range (23:03–23:04, 3–5 次);
"/" inside a path or a name the world spells that way; a separator inside a third party's own
name or a quoted string the person wrote. Out of scope: the CLI's terminal output
(`packages/cli`), logs and exported debug text, the site's page titles, the partner's own
messages (model-written), and words only a model reads (a tool result, a brief). The guard is
`scripts/check-joins.ts` (`scripts/joins.test.ts` runs it in every test run): it fails on a
separator in any client's words or view code, the protocol and core words that reach a screen
or a push, with a short, commented allowlist.

Devices are named by their model ("iPhone", "iPad", "Pixel Fold"); the platform (`ios-app`,
`android-app`) says it is the app. Names paired before D291 ("iPad · Ducter") are renamed once by
the core (the old name kept as a former name, D84) and shown without the suffix by both clients.

### Lines under things, not boxes (D441)

A short state said under a result, a card's row or a search (what another AI still found, a name
no one has, a loop that is late, an unsure find) is a **line**: its lead in the state's ink at 600,
what explains it in `ink-soft` or `ink-muted` at 500, on the same text edge as the actions under
it. Never a bar down its side, never a tinted box round it, never a pill for one word next to
another pill. Good news (a loop back on time) is said once in `ink-soft`, not in the done green.
A row's hover is `surface-sunken` on both clients, whatever the row's state. A receipt's label sits
on its value's baseline (`pay-facts`, the Mac's checkout facts), and a list inside it keeps the
value column's edge. Before/after: `.shots/deslop/`.

### The first time (D451)

A thing that can't say what it is for (a loop Ducter keeps, chips read from a sentence, another AI's
look, the page check) meets the person once with **one line under it**: the partner's clay face at
18, held still, then one sentence in its first person in `ink-soft` at 500, on the thing's text edge
(`.first-meet` on the web, `firstMeetLine` on the Mac). It rises in 3 px over 320 ms and the face
nods once; reduced motion: neither. Only the first such thing on a screen carries it; read (1.5 s
on screen, or the person acts on the thing) it is met on the home (`settings.met`) and never shows
again on any device, though it stays where it is for that page's life. Never a tour, sheet, pill,
badge, sparkle, arrow, ring or button. Consent cards (hold to talk, talk hands-free), states (no key
yet) and promises said every time (the checkout's) are not this pattern. Names and words:
`packages/protocol/src/first-meet.ts`, `research/196`. Shots: `.shots/first-meet/`.

### Asks Ducter makes of its own (D584)

What Ducter itself asks at the conversation's end (to notify this computer, to connect a phone) is
one row on the surface: the partner's face at 48 in its needs-you pose, held still; the question at
the body's size (15) and 700, never the 18/600 of an ask card's question (D586); the note under it in `ink-muted`
at 13; the buttons under both, on the words' edge (a phone: under the face). Mac `askRow`
(`asks.go`), web `.ask.notify-ask`. A question the person has to answer for work is a decision card;
this is the app asking about itself, and says so by being smaller.

**Two smaller rules from the same pass.** A quiet button at the end of a smaller line (详情 after an
ask's default) sits on that line's first line, never 4 pt under it (`defaultUnder`). Links in a
note's foot that wrap start on one left edge (`.note-foot`).

### Control words and state words (D592)

The author, on a Keep's page: "这个改字的 edit 按钮，太他们奇怪了。还有'现在看一次'、'停下'的表达". D212's
rule (a control speaks like a product, the partner like a person) holds; these are the words for
the acts that come up everywhere, so one act has one word on every surface. Checked against how
Apple zh, WeChat, Feishu and Things say them.

- **Edit is a place, not a word.** A row whose value can change is itself the button: the whole row,
  the drawn chevron at its label's right, the one row hover (`editRow` / `EditRow`, a Keep's 你的原话
  as its well). Where a word is needed it is **修改 / Edit**; a name is **重命名 / Rename**; the
  commit is **保存 / Save**. Never 改, 改一下, 改好了 or 改名字 on a control.
- **Pause and End are different acts with different words.** **暂停 / Pause** holds something that
  will come back (its menu says how long: 暂停 1 小时, 暂停到明天早上, 暂停一周, 一直暂停，直到我恢复),
  **恢复 / Resume** brings it back. **结束看守 / End** (a Keep, a routine: 结束) ends it for good, is
  the destructive one, last on its line and apart, and asks in place (D289). **停止 / Stop** halts
  something running right now (a background run, the computer or phone a task is using). Never
  停下 on a control.
- **Run now is 立即运行 / Run now**, for a Keep, a routine and a quiet look alike. Never 现在看一次.
- **Cancel and not now.** A dismiss is **取消**; a not-now is **以后再说** or **暂不 + verb**
  (暂不发送, 暂不购买, 暂不关闭); D212's 先不用 stays only as an ask's decline. Never 算了, 先不,
  先不X or 不X了 (不登录了, 不连了, 不借了) on a control.
- **Details is 详情.** Never 看细节. Looking at a list is 查看; 看看 is the partner's word, not a
  button's. Every row link says one of 查看, 怎么做到的 or 详情 and nothing else.
- **Switch is 换到 {name} / Switch to {name}** for one partner; a list of agents is **换一个 AI
  agent / Switch AI agent**, never a bare 换一个 (Batch D).
- **State words say the fact.** Under way **正在 + verb** (正在做, 正在保存…, 正在连接…; 这一轮正在做),
  done **已 + verb** (已停止, 已结束, 已撤销), failed **没能 + verb** (没能完成, 没能保存). What woke a
  round says it plainly (按计划（每 45 分钟一轮）, 你让它立即运行, 第一轮), and a round that said nothing
  **没打扰你 / Kept quiet**, never 没出声. A helper that waits for work is **随叫随到 / On call**, never
  有活就接. Never 到点了, 进行中 inside a sentence, 有新动静 or 出声.
- **A long line under a card is two lines at most, then 展开 / Show all** (收起 / Show less), and its
  actions (撤销) stand under it on the same text edge, never floating at the far right of a block.
- **Install and connect are 安装 and 连接**, never 装上 or 接上. A plugin's card says **安装 / Install**
  and **预览 / Preview** (D592); the look in use says **正在用 / In use** once.
- **A row that only says where to find the partner is four words** (在 Telegram 里找我 / Find me in
  Telegram); the long privacy sentence belongs to the setup's first step, where the person decides.

## Platform conventions (D573)

What every hand already knows is a contract (research/233). Every change a person can see is
checked against this list, and a new window, sheet or key joins it. The guards: `TestStandardMenuBar`
and `TestEveryWindowRemembersItsPlace` (apps/desktop), `TestDialogsCloseWithCmdW` (views), the web's
`d573-conventions.test.ts`; D578's `TestFileOnMac` (views) and `d578-conventions.test.ts`.

**Mac**
- The standard menu bar, in order: the app menu (About, Check for Updates, Settings… ⌘,, Services,
  Hide ⌘H, Hide Others ⌥⌘H, Show All, Quit ⌘Q); File (New Task… ⌘N, Open Task… ⌘O, Find Anything…
  ⌘K, Edit This App… ⌘L in a small app's window (D603), Close Window ⌘W); Edit (Undo, Redo, Cut, Copy, Paste, Paste and Match Style, Delete, Select
  All, Find › ⌘F ⌘G ⇧⌘G (in Settings, ⌘F is 找设置 / Find a setting, D663), Speech); View (Back ⌘[, Forward ⌘], the places ⌘1–⌘5 (⌘2 is All Tasks), Open Side by Side ⌘\ (D1154), Actual Size ⌘0,
  Zoom In ⌘=, Zoom Out ⌘−, Enter Full Screen ⌃⌘F); Window (macOS's, with the window list); Help
  (macOS's search, Ducter Docs, Keyboard Shortcuts ⌘/). Menu words are macOS's own in each language
  (文件, 编辑, 显示, 窗口, 帮助; Title Case in English). A key lives on one item only.
- ⌘W closes what is in front: the sheet or viewer on top (one per press), then Settings (back to
  where the person was), then the opened task (one step back, D1154), then the window (hidden; Ducter keeps working). Every dialog is built with
  `dialogBase`, never `ui.DialogBase` directly.
- Esc closes the top sheet, popover or menu, one per press; then a subject lens (D722), before it goes up a level.
- ⌘[ ⌘], a two-finger swipe and a mouse's side buttons go back and forward through places seen.
- Every window has a `StateKey`: it comes back where and as large as it was. The Dock icon with no
  window open brings the main window back.
- ↩ sends, ⇧↩ breaks the line, ⌘↩ sends too; the same in every composer.
- Messages are selectable and copyable; rows and messages have the right-click clay menu (D421).
- A file is a file (D578): a file card's right-click has Open, Save a copy and, when the file is on
  this Mac, 在访达中显示 / Show in Finder (the viewer's bar too); a card, and the viewer's file mark
  as a proxy icon, drag the file out to Finder or another app (`fileonmac.go`, `TestFileOnMac`).
- Spelling: not yet. MyGo's text input has no spell checker and its `TextRanges` style only colour
  and weight (todo).
- Reduce Motion, Dark Mode switching live, VoiceOver labels on every control (D161).

**Web**
- One key, one step: Esc closes the top layer only (a sheet, the live view, a viewer, an open menu, a subject lens
  hold the place still); ⌘/Ctrl+K finds; ⌘/Ctrl+↩ sends or starts.
- Off a Mac the drawn hints are words, not glyphs (D684, #270): Ctrl, Alt, Enter, Backspace,
  and the 键盘 sheet, the palette, tooltips and sentences all say them (`keys-label.ts`). Two keys
  are handled, not relabelled: ⌃1–9 becomes Alt+1–9 (Ctrl+1/2 are the places and the browser's
  tabs) and ⌥⌘1–8 becomes Ctrl+Shift+1–8 (Ctrl+Alt+digit is AltGr on many European layouts).
  The Windows app (D1162) says and binds the same ones through `internal/keys`, and ⌃N ⌃P is Alt+N Alt+P.
  Its words are the Mac's tables read through `i18n/pc.go`: a new string with a key, "this Mac" or
  Finder in it needs nothing more, and `TestWindowsWords` names the ones that do.
- The browser's Back with a layer up closes it and keeps the place; otherwise it goes up a level.
  A sheet, the live view or a viewer is a history entry of its own (D578, `layer-history.ts`), so
  Back from the tab's first page closes it and stays in Ducter; closed any other way, its entry goes.
- Every modal sheet and dialog (`aria-modal`) keeps Tab inside it and gives the focus back to what
  opened it (D578, `focus-trap.ts`, one watcher; never a text field on a touch screen).
- A task's row is a link (`TaskLink`, D578): middle-click and ⌘-click open it in a tab; On hand's
  board keeps ⌘-click and Shift-click to pick.
- External links open in a new tab with noopener; ⌘F is the browser's except in the file viewer and
  in Settings, where it is 找设置 / Find a setting (D663).
- The tab title says what waits: 「(3) Ducter」.

**Phone**
- Android Back closes the top layer first, then goes up a level, then leaves (`ducterBack`). With
  more than one partner, the conversation's level up is the list of partners (D513), for Back and
  the edge swipe alike. At the top (the list, or one partner's conversation with nothing open) the
  page tells the app (`{ t: "back", can: false }`) and Android's own predictive Back to the home
  screen plays (D911).
- iOS: the keyboard never covers the composer; long-press opens the message's menu; the share
  sheet shares. Edge-to-edge insets on Android (`--safe-*`).
- **The page never moves under a finger (D1132).** While a finger or a wheel moves a list, nothing else
  writes its place: the first move up lets go of the end. In Safari, too, the header stays with the
  keyboard up, and a drag begun on something that doesn't scroll moves nothing.
- **The composer rides the keyboard (D1170).** In the iPhone and Android apps the page is laid out once and glides
  the difference as a transform on the keyboard's own curve (`kb-glide.ts`); a sheet's field, reduced motion and Safari
  take the new size at once.
- **A task that needs you has something to press (D1171).** With no question to answer, its page says over the
  composer why it stopped, on the needs-you surface, with 接着做 / Continue and 放下 / Put down.
- iOS: the page's layout changes once for the keyboard (D877). While the page is fitted above the
  keyboard nothing but a finger scrolls the document (WebKit's focus reveal is undone in the same
  frame), and the app hands the page its bottom inset with its new size (`--native-safe-bottom`,
  preferred by `--safe-bottom`), so the header never moves and the composer never hops. Every
  bottom inset in the styles reads `--safe-bottom`, never `env(safe-area-inset-bottom)` directly.
- **The status bar stays on the paper (D880).** Nothing a person reads passes under
  the clock: the page lays itself out under the bars and the band behind them is always a bar's or a
  frame's own paper (`--safe-top` inside one bar height, D270; a whole-screen sheet's frame, D865),
  never a scroller's padding and never a native scrim. A whole-screen sheet's list fades out over its
  own top padding (a `mask-image` over `--s3`, at rest only padding), so what scrolls up softens into
  the paper instead of a hard cut under the clock. Every top inset reads `--safe-top`; only `:root`
  reads `env(safe-area-inset-top)` (Android's app sets `--safe-top` itself).
- iOS: one back gesture on the left edge, the page's own (WebKit's history swipe is off, D578); a
  tap on the status bar moves the view being read to its top (a relay view, `ducterTop`).
- **No form bar, bars on the paper (D758).** The iPhone app's keyboard has no WebKit bar above it
  (no ‹ › 完成 / Done): the web view's content view answers a nil `inputAccessoryView` (a runtime
  subclass, guarded), so the page's composer is the whole bar and typing, dictation and the
  predictive bar stay the keyboard's own. The bars follow the paper the page is in: the page tells
  the app whether it is in a forced light or dark paper (or the phone's own), and the iPhone
  window's interface style and status bar, and Android's status and navigation bar icons, take that
  paper's light or dark, never the phone's setting alone.
- **Native feel (D743).** Never zoomed by accident: the viewport is `width=device-width,
  initial-scale=1, maximum-scale=1, viewport-fit=cover, interactive-widget=resizes-content`, the
  shell is `touch-action: manipulation` (no double-tap zoom, no tap delay), the iPhone app's scroll
  view and the Android WebView neither pinch nor double-tap into a zoom, and a page zoomed anyway (a
  browser that ignores the cap) is set back to 1 on the next resize or turn (`zoom.ts`). The text
  size is the person's own and never a zoom: iOS's Dynamic Type is the root size (D452), Android's
  font scale is the WebView's text zoom, a browser's own zoom (⌘+) is untouched.
- **Chrome is not text, content is (D743).** A button, a link drawn as a button, a switch, a
  tab, a menu, a label, a chip (`Tag`), a section head, a time column, a key, a list row and the
  try bar never start a selection or the system's callout, with a mouse or a finger. On a touch
  screen the whole app is denied by default and content is let back in by class: the fields, code
  (`.code`, `CodeChip`, `CodeToCopy`), a document (`.fv-doc`), a file, an opened task's transcript,
  Markdown outside the bubbles, an ask's words, and 选择文字 / Select text's words. A partner's
  message keeps D254: selectable with a mouse (D236's part, #307's Quote); on a touch screen a long
  press is Ducter's menu, whose Select text gives the words a sheet of their own. A new shared
  control is put in a list in `native-feel.test.ts` (deny by default), which checks every one
  under the real app.css in headless Chrome, with a mouse and with touch.
- **Edges (D743).** The page never rubber-bands as a whole (`overscroll-behavior: none` on the
  root; the iPhone's web scroll view doesn't bounce; Android's WebView never overscrolls); each
  list scrolls and bounces in its own view. No grey tap flash (`-webkit-tap-highlight-color:
  transparent`), the shared controls' own pressed state instead. No picture or link is dragged out
  or previewed by the system (`-webkit-user-drag`, `-webkit-touch-callout: none`, iOS link previews
  off). The shell's ground is the look's paper (D721), so nothing flashes white.


v1 has five places, and every one is reachable from the menu bar, a shortcut and the window:

| Place | Reach it | What it is for |
|---|---|---|
| 对话 / Conversation | ⌘1, Esc from any other place | Home: talk, decide, see results |
| 任务 / Tasks | ⌘2 (全部任务 / All tasks on the Mac, D1154), 任务 at the end of every bar (D262) | Every task and what waits for you |
| 设备 / Devices | ⌘3, 设备 (the clay device) at the end of every bar | The setup surface: devices, what they can do, AI accounts (sign in, install, sign out on this Mac), Connect a phone or computer |
| 伙伴 / Partner | ⌘4, the partner's own face and name | Settings' first tab (D150), below |
| 设置 / Settings | ⌘, Settings… in the app menu and the menu bar extra, and **设置** at the end of every bar (D262) | One place for everything you can set (D150), below; an update waiting is **更新** in every bar |

An opened task is the third zoom level under On hand. The **menu bar extra** (the clay partner)
is the handheld moment and the glance (D306): its mark is quiet (the pebble, a template), at work
(its eyes look down, still a template) or needs you (the pebble in the bar's ink and a soft clay
dot in the accent at its shoulder, drawn for a light or dark bar; never a number, never red). Its
accessible name says Ducter and that state in On hand's words (**Ducter，在做 / Ducter, Working**;
quiet: **没有要你定的事 / Nothing needs you**), its tooltip the sentence (D310). Its
menu opens with On hand's one sentence, lists what needs you, each with Go / Hold / Reply… / Open
the Task, then Open Ducter, Settings…, Don't Show in the Menu Bar (back from Settings › Look and
sound). On the phone (D306) one thing the person chose, or a live call, shows on the iPhone's Lock
Screen and Dynamic Island (`apps/ios/LiveShared/Glance.swift`: the same pebble mark at 34 on the
card, 18 compact, 16 minimal; the paper, the ink and the accent from Pebble) and in Android's
notification shade (the pebble as a one-colour icon).

**The mini window (D438, research/187).** 小窗 / Mini window: the partner beside whatever the person
works in. A Mac panel 380 wide, frameless, radius 16, on `Bg`, above every app's windows on every
Space (MyGo `Panel`), shown with `ShowInactive` so it never takes the keyboard; its height follows
what it shows (128–520), top edge kept; its place and whether it was open are remembered. At first
it sits at the top right of the screen, 16 in and 12 under the menu bar, under the menu bar's own
partner. Its head moves it: the clay partner at 44 (its presence face; while the person waits on a
reply, the waiting line's figure and loop, D425), then the name (13/700, `InkMuted`), the count
pill **{n} 个待你处理** (`NeedsYou.Surface`, a 7-pt `NeedsYou.Dot`, 12/700 `NeedsYou.Ink`; only while
something needs the person; the window's only accent) and **收起** (a ControlSM text icon button);
under them one line at 15/1.45, at most two lines, held and cross-faded like the waiting line (the
partner's words and a question in `Ink`, the rest `InkSoft`). Under the head the field: a `Surface`
card, radius LG, the Raised shadow, the conversation's draft (1–4 lines), the mic (D305) and Send.
Hold to talk's strip and cards sit between the head and the field and the window grows for them.
⌃⌥⌘Space or **小窗 / Mini Window** (View; the menu bar extra's menu) shows and hides it. The menu
bar's mark is unchanged by it (D306). When another app holds ⌃⌥⌘Space (D446), both menu items show no
key and say **快捷键被别的应用占用了 / Its shortcut is taken by another app** under their name, and the
first-time line points at the menu instead of the key. The partner in its head has 5 pt of empty box
round it (`aliveFigureIn`, `partnerFaceIn`), so its sway and breath are never cut at the box's side.
What the conversation says under a Go or a result stays here too (D450): under the line, one line
at 13/600 in `NeedsYou.Ink`, **独立复查：{first point}** (else a document's **看过每一页：
{first}**), cut with an ellipsis, the whole on hover. While the partner's own agent is held (D435),
nobody answering makes the line **{time} 接着回你**; another answering adds a muted 12-pt note
**这会儿先用 {agent} 想事情** under the line. The menu bar extra's Go submenu starts with the same
独立复查 line, disabled, above Go.

**Settings (D150).** A game's settings menu. On the left a rail (264 wide, on the chrome's cream
with a hairline) of chunky clay tabs, 56 tall, radius 16: each the clay thing it is about at 40
(the partner's face; `wait_clock`; `wait_mail`; Pebble's paper, accent and ink as three clay
pebbles; `mini_awake`; an arrow up on an accent pebble) and its name 15/700. The tab shown is a
white surface on the card's 4pt base in ink 800 (D296: the knob, its own piece under the tabs,
sliding from the tab left to the tab shown on `Nav.Across`, as the places' knob does, D290); the
others lie flat in soft ink, tinted and on a 2pt base under the pointer, and sink while pressed.
A pane comes in with a short rise (12) from the side the knob came from: down the rail from
below, up the rail from above (`paneEnter`); from another place, the route's own entrance. The build number sits at the rail's foot in
12 muted. On the right one section at a time (max 820, centered): **伙伴 / Partner** · **通知 /
Notifications** · **账号 / Accounts** · **外观和声音 / Look and sound** · **在哪儿运行 / Where it
runs** · **更新和关于 / Updates and about**. Deep links land on their tab: ⌘4 and the partner's face
on Partner, About Ducter and the update line on Updates and about (whose update block is one
slot, `updateSection`).

One vocabulary on every tab:
- **Type:** the tab's name 28 heading (or the hero card's name), a one-line lede 15 muted; a
  section's header 13/700 `ink-soft` on the text edge (D289, as D273 set for the phone; it was a
  20 heading on the paper), its note 13 muted; a row's label 15/700; its helper 13 muted (zh
  1.75); captions 12. 8 from a header to its group, 24 between sections.
- **The grid (D289, `settings_rows.go`):** two edges only, the card's and the text edge 24 in;
  one row anatomy (the 40 tile column, the title, one muted line, the control at the right edge):
  `headRow` (a group that is one thing: its tile, its name 18/800, how it stands in the state's
  ink), `tileRow`, `openRow` (opens more under it; a switch apart at its right), `textBlock`
  (what a row opened, on the text column), `addRow`, `footRow` (the group's quiet note and quiet
  actions) and `confirmRow` (a destructive action asking in place; before that it is
  `quietDanger`); `confirmLine` is the same ask outside a group, with no rule and no tile column
  (D602: 结束任务 under a task's meta line; web `GConfirm` in `.end-ask`; its `title` keeps the row's own title over the question, D1212). Art lives small in the tile column or in an empty state, never as a hero
  inside a group. **Accounts** (D289): 发现了就说 as a section; under 它能看的 one group per
  source (the connection, a row per app and account with whether Ducter reads it and its switch,
  the add row, the last line); 再连一个账号服务 as an add row; under 打电话 Tuwa, its offer and
  用你自己的号码打 as groups in the same flow; the AI accounts row last (D296: the agents' three
  coins in the tile column, the title **AI 账号 / AI accounts**, where they sign in as its line).
  A service row says its state only where it differs from its source's first row (D296,
  `settings.md`): the switch says the rest.
- **The partner's word after a change (D296, `saidLine` / `Said`):** where a change has a
  consequence the control doesn't show (quiet hours, the default wait, a service's watch
  switch), one line in the partner's voice under the group on the text edge: a 12 clay pebble on
  the done ink popping in on Bouncy's spring, the line in the soft ink rising 4; gone after 4 s;
  never a toast. `settings.md` has the words.
- **Groups:** the header on the paper, then a white card (radius 24, the 4pt clay base) of rows.
  A row is 68 high at least, padded 16 × 24, its label and one-line helper on the left and the
  control at the right end: a switch, a segmented control, a small secondary button, or a ›
  (a link row: the whole row is the button; ↗ for a page outside the app). A 1pt `line-soft`
  hairline, set in 24 from the card's sides, between rows.
- **Actions:** a card's primary (clay) buttons sit at the right end of its last line; a quiet
  text button (Cancel, Add one with an address and key) at the left of the same line. Remove
  Ducter is a quiet text button after the last group, never centered.
- **Partner:** one calm clay header (the partner at 112, its name 34 with Rename, one line "在
  hel 上运行，用 Codex 想事情" (D358); with a model, "用 Claude Code 的 Opus 想事情", D296), then the tray titled **{device} 上的 AI agent**, What I think with
  (the clay well holding the token; the token flies into it on Switch), Who does the tasks, How it
  talks, On its own or asks you first (two lists side by side in one card). Single column; the faces strip is gone.
- **Memory** (D257; D295 on D289's grid; its mark the partner's own blue notebook, drawn in clay from `--notebook-*` / `Tokens.Notebook`):
  one group (the notebook in the tile column, **{name} 记得你**, **这周新记了 N 条** in the done ink, the switch at
  the right edge, its foot what the switch does); **这周记下的** and **更早记下的** as sections (an accent pebble
  in the tile column, the title, its age, a quiet **忘掉** that asks in place; the last foot Mem's count and
  **去 Nowledge Mem 看**); **你别的 AI 记下的** (the tool's coin or letter, the title, **{tool} 记的**, its age at
  the right; read-only); **Nowledge Mem** as one group (its app icon as the tile, D314, **已连上**, **记在哪儿**,
  **它的名字**, an update as a row, the raw facts behind **详情**, the version as the foot). Before Mem: the partner
  small on the paper (an empty state), then one group with the two setup steps. `design/memory.md`.
- **To-do sources / 待办来源** (D341; D348): its rail mark `set_todos`, a cream clay note page with one box
  ticked in mint and one still open (made like `set_chats`: `design/art/assets/batch_todos.json`,
  `prompts/set_todos.md`; Mac `art/clay/set_todos@256.png`, web `art/set_todos.webp`). Each source's
- **Accounts' source tiles 通讯录 / 笔记 / 文件夹** (D847): one clay family, as the rail's:
  `set_contacts` (a person and a card; master `design/art/assets/alpha/set_contacts.png`, Mac
  `art/clay/set_contacts@256.png`, web `art/set_contacts.webp`), the partner's own `notebook` for Notes
  (the mark Memory's page carries), and `set_folders` (contracts in a folder; same three files as
  `set_contacts`). One text edge per tile: the head's title, the 会看 / 先问你 labels, every row and the
  add row start on the same edge, never behind an empty slot (rows keep the tile column even without
  a mark of their own).
  filters are labelled fields like Chat apps' (label 13/700 over a 44-tall white input with a hairline).
  `design/task-sources.md`.
- **The pile / 你的待办 on On hand** (D359, research/130): the partner in clay beside a stack of cream
  clay pages, four states on one canvas, bottom-aligned so a change never moves the layout: `pile_big`
  (≥ 100, a stack as tall as the partner, three pages in its arms), `pile_mid` (20–99), `pile_small`
  (1–19, one page in its hands), `pile_clear` (0, one ticked page on the floor, the partner sitting back);
  made like `set_todos` (`design/art/assets/batch_pile.json`, `prompts/pile_*.md`, cut by `tools/cut.swift`;
  web `art/pile_*.webp` 320×256, Mac `art/clay/pile_*@640.png`). The count is literal type beside it
  (Display 34/800, tabular); a clear rolls it down 240 ms and lifts a page off (500 ms); reduced
  motion changes the number in place.
- **Chat apps / 聊天软件** (D276; D283): its rail mark is clay art like its neighbours, two puffy
  clay speech bubbles, a cream one behind and a sky one in front with three ink dots
  (`set_chats`, made like `set_autofill`: `design/art/assets/batch_chats.json`, cut with
  `tools/cut.swift`; Mac `art/clay/set_chats@256.png`, web `art/set_chats.webp`). The page is D273's
  grid: the lede, then one raised group per chat app (Telegram, Slack, iMessage), whose first row is
  the app (its own mark on the small white clay tile, D314, the name 18/800 heading, its state 13 in the state's
  ink), never a title on the paper above it; a setup's steps carry a 26 sunken step mark centred in
  the tile column and one 15 sentence on the text column, with a mono chip, a quiet link or a field
  (label 13/700 over a white input with a hairline) under it; the last line is the privacy note
  (13 muted) and the group's one button at the right edge. `design/channels.md` §6.
- **和你的其他 agent 通信 / Talk with your other agents** (D332; was D257's 连上的 AI agent; two of the person's agents' coins as its
  mark): the lede; on, problems first (one row each), **最近** (each exchange a row: the agent's mark, its words,
  which way, the age at the right), **试试看** (two example exchanges, one each way: who you say it to, the sentence in your own bubble (the user-bubble
  tokens) with a small drawn copy button, 复制这句 → a check, a small drawn down arrow, then the partner's 22 face and what
  it does; never a prompt glyph; an agent missing Mem's plugin as one row with 装上 in its own group), the switch as its own group with the partner's word
  under it; before Mem, the picture on a sunken clay slab (the coins at 44, two drawn arrows in muted ink, each
  said in words, the partner at 56), Mem's group with its two steps; only **已不再听 X** rows. Shown by who.
- **Look and sound** opens on a preview stage: the partner, one message of yours and its answer
  in this window's language, and Details folded or shown as set. The partner smiles (its done
  face, cross-faded) for 1.6 s after any choice there, and while **试听 / Play** plays the
  intro's sound (stopped after 5 s). Reduced motion: the face still changes, nothing moves.
- **The phone** shows the same sections as a list (a card of rows: the clay thing at 40, the
  name, a helper, ›) under a partner card; a tap pushes the section (a 24pt slide from the right,
  280 ms; none under reduced motion) with **‹ 设置** to go back. Its fourth section is **这台手机 /
  This phone** (language, Details); its Notifications page also holds this phone's own push.
  `#settings=<section>` deep-links a page.
- **Settings has one exit at every width (D707, D801).** A pushed page's way back is its own
  **‹ 设置**; the phone's list opens with **‹ 对话 / Conversation** (D644); a wide sheet's rail has
  its own **‹ 对话**. The sheet's **关闭** is never drawn in Settings on the web: under the list's last
  row it was a second way out. A swipe down, the scrim and Escape still close the sheet.
- **One fact, one place (D801).** A row carries one count and at most one door (a source's
  **558 个没做完 ›**, never a second link beside it); a fault is said once, on the row that holds its
  fix (Accounts' **连不上了，它连着的账号先看不到** with **再试一次**), not again in the pane's head.
- **One left edge inside a card (D707).** A card's left-aligned clay action's face sits on the
  card's text column; its drop and ledge may overhang, the face may not. A leading text button's
  words sit there, so its hover padding is pulled into the row. The update card's **更新**, the
  device update card's **更新/重启**, the laptop's **合上之前搬走** and the imports consent's lone
  **先不** follow it.
- **A pushed page on the phone keeps the list's discipline (D273).** Two edges only: the page edge
  (‹ 设置, the title, every group) and the text edge one row inset (16) in: section headers (13/700
  `ink-soft`, not the 20 heading), notes and ledes (13 muted), and every row's 40 icon tile and
  words. One row anatomy everywhere: an optional 40 tile (clay art, a coin, a product's own mark on a white clay tile, a letter pebble for a thing with no mark, or an
  add row's drawn ＋ with no tile under it), the title 15/700, one muted line, the control or › at
  the right edge. The rows of one section sit in one raised group (radius 24, the clay base) with
  `line-soft` hairlines; a switch alone is its own one-row group; never a card inside a card, never
  a centred poster (a source, 打电话 and 用你自己的号码打 show their art in the tile column, name and
  line beside it, actions at the right). Rhythm: 8 within a section, 24 between sections. A
  composer's attach button is the drawn paperclip (D273), the picture mark only where it means a
  picture.

Screenshots: `.shots/settings/` (desktop 1280 every tab zh/en, the Partner tab on a Mac and on a
Codex-only server; phone 390 every page light/dark).

**Switching what it thinks with** (D89) is the one game moment on Partner: Switch lifts the
tray tokens that can go in (the others step back and say why: Install first, Pick a model
first, Coming later), a tap flies the token into the socket with the equip's lift → arc →
tock (`research/26`; reduced motion: a cross-fade), then one line: "{name} thinks with {agent}
now". Nothing blinks; only the partner breathes.

**Languages (D292).** The interface language is a BCP 47 tag resolved to a table through a
fallback chain (zh-TW → zh-Hant → zh → en; ko → en), so a system set to Korean shows English words,
never a key; only zh and en have tables and only they are offered. A task's report, summary and
proof labels are shown against that task's own language (then the conversation's), never the
interface's alone. Every bubble with the person's or the partner's words carries `dir="auto"`, and
list indents use logical properties, so Arabic and Hebrew read right to left in a left-to-right
app. The reply-language choice lists languages by their own names (한국어, Español), never
translated. On the Mac, MyGo's own words (menu roles, text and Markdown menus, dialogs, the code and
diff viewers) follow the interface language live, in MyGo's zh-Hans, with the glossary's words over
it where they differ (拷贝 / 已拷贝 for Copy, D254; `internal/i18n/mygo/`, #377).

**Choices** (talk language, interface language, the default wait) are a segmented clay control
(D76): a sunken track (`#F3E6D3`, radius 16, 4pt inset), the chosen one a white surface on a 2pt
`#E0C9B0` base in ink 700, the others muted 500; switches are the platform's. The options
share the track equally while every label fits on one line; when they don't (a 320 phone, the
longer language), the control stacks its options one per row, under its label, and a label longer
than its row wraps inside it. Nothing ever spills out of the track. A page's cards
stand on the card base; an
empty list (no noted lines) is left out with its heading. Screenshots:
`.shots/ia-2026-11-09/` (native zh/en, full-length headless, the phone sheet).

**Wide screens: the phone client on an iPad (D176).** The phone client lays itself out from the
width it has, never the device or orientation, and changes in place. Under 1000 CSS px it is
the phone's one column (at most 640): a phone, iPad Split View's thirds, halves and two-thirds,
an 11" iPad upright, both displays of iPhone Duo. From 1000 (an iPad held across, a 13" iPad
upright, a wide window) it is two panes: the conversation on the left at its 720 measure, and on
a 1pt `line` hairline the side pane (40% of the width, 400–560: the width On hand and the opened
task were drawn for) showing On hand, or the task opened from it. The side pane's header names
the level (14/600, the bar's one size, D270) with the bar button **＋ 新建** (D262); an opened task's crumb there is
**‹ 任务 / Tasks**. The conversation's header drops its On hand button; the face lives
only in the conversation's header. Sheets from 700 × 640 stand centered as a card (radius 24 all
round, no grab). Keys as on the Mac (⌘N, ⌘1–⌘4, ⌘,, ⌘K, Esc), in the iPad app's menu bar.
Screens: `.shots/ipad/`.

**The whole screen, as the Mac shows it (D184).** The two panes stay the default. At the right
end of the side pane's header a 44-point button with two arrows out (**铺满 / Full screen**) takes
the level shown to the whole screen; there the same button with the arrows in (**放回对话旁边 /
Back beside the conversation**) brings it back, and so do ⌘2 (a toggle for On hand), the crumb
**对话** and Esc (one level up: a whole-screen task goes to the whole-screen On hand). On hand at
the whole screen is the Mac's On hand: a 60-high header on the chrome's hairline with the crumbs
(14/600 muted, `/` faint, the current one 14/600 ink; D270) and **新建** (the bar button, `NavBtn`, D262), then
the one list (D216, below) on one 760 reading column. An opened task at the whole screen keeps its page on
the 720 measure under the crumbs **对话 / 任务 / {task}**; **暂停 / 取消任务** are in its foot
(D210, D213, D212); from 1120 CSS px On hand stands beside it as a rail (`clamp(300px, 22vw,
340px)`, D244), and all three (rail, task, workbench) from 1560; narrower with the workbench open,
the workbench takes the rail's place (task | workbench, Lody's two-slot rule). The move between
them is one view transition (`level` and `conv`, 320 ms, `--ease`; none under reduced motion). On
a book fold held half-open On hand never takes the whole screen (the book is conversation | On
hand); unfolded flat with no hinge it is plain wide, so On hand fills and comes back with the same
arrows (D635); a task opened at the whole screen stands in the second half with the rail in
the first on a half-open fold, and follows the ordinary wide rule when flat (D244, D252); a
tabletop offers neither. On a phone-class bar (a fold's half, an iPad in Split View, a large phone
across), an opened task keeps one leading way up, one ⋯ menu for its own actions (the walk, the
working copy, the workbench, Share, end) and one fill; the tasks' bar keeps back/level, 新建 and
fill, and the places are one button on a touch screen or under 1000. The partner rail's toggle is
only in a bar with a list beside it; a phone or fold gets the partners' back. Every action in a
bar is 44×44 and the bar never wraps (D635). Screens:
`.shots/onhand-wide/` (D184), `.shots/onhand-redesign/` (D216), `.shots/onhand-rail/` (D244),
`.shots/two-col-header/` (D635).

**On hand beside the opened task (D244), on the Mac and the web.** The rail is not web-only (D216
built it for the web alone; the Mac's opened task used to replace the window). The Mac
(`task.go`, `onhandrail.go`): under the window's header (crumbs and the task's actions stay full
width), **rail | task | workbench (520)**: the rail `clamp(22% of the window, 300, 340)` pt on
`bg-deep` with no hairline, from 1100 pt; all three from 1560; narrower with the workbench open,
task | workbench; under 1100 the task alone. It stands beside any opened task when there is room;
with no task open On hand stays the 760 list. Rail and workbench slide their widths (260 ms,
Pebble's ease; snap under reduced motion). **⌘⇧] / ⌘⇧[** (the View menu's **下一个任务 / Next
Task** · **上一个任务 / Previous Task**) open the next and previous task in the rail's order from
anywhere, the composer included; j/k when no field has the keys. **The rail row** is D216's
two-line row, narrower (13/16 padding; no branch, computer or agent on line two). Line one ends
in **one status place**, needs you > working > new result: the partner's own clay face at 24 pt,
still (needs you: the raised flag; working: reading; new result: the done face, the flag for one
that didn't work). An active row shows only its title and face; a resting row its `+a −d` and
time (Draft PR stays off the narrow rail). The rows lie flat on the rail's ground; the task open beside it is the knob (D270). Elsewhere (the 760 list,
beside the conversation, the phone) only **新结果 / New result** takes the place, before the
time, and that row does not recede. **The handover:** a row seen working that turns into a new
result plays once: the reading face sinks 5pt and fades as the done face pops from 0.55 on a
back-out curve (about 560 ms); under reduced motion a cross-fade only. **Folded groups:** By
project's groups fold from their name (a drawn chevron); a folded group carries its most urgent
task's face, its counts on hover (**1 个待你处理 · 2 个在做 · 3 个新结果**).

**Several tasks side by side (D685; D677 (2), `sessions.md`).** From two columns the
opened-task depth is the rail at the left and the columns beside it: each column a whole prepared
task on the paper, parted by one 1-pt `ChromeLine` / `--line` seam, never a tab strip. Each head
is D679's: the state Tag, the title (14/800 ink, cut at the column's edge), the quiet
**旁边还有 n 个 / n more beside** chip when others folded away, the ⋯, the ×, then the PR chip, the
one verb and the workbench on a second line. **The focused head is the knob** (D270: `Surface` on
a 2-pt `Line` and the raised shadow, radius 16, 8 margin); the others lie flat on the paper, so the
one holding the keyboard reads at once. Three columns from 1500 px, two from 1040, one below
(`columnsAt`); the folded ones are kept in order and the chip opens them as a row of small tabs
(surface and ledge on the one shown). A phone never splits. The column's page keeps its own 16 px
insets and a 40 px face; the composer sits at its foot as any opened task's. A new column comes in
from the right on D290's Across (220–320 ms; instant under reduced motion). Screens:
`.shots/sidebyside/`.

**On hand is one list (D216).** The phone, the pane beside the conversation, the whole screen and
the rail draw the same rows (`apps/web/src/onhand.tsx`, `apps/desktop/internal/views/onhandlist.go`).
Sections small and quiet (D270): 12/600 muted, the count 12/500 faint; what needs you is its
decision card, answered in place (in the rail, a row); every other section's rows **lie flat on
the ground** (no card around them), 2 apart, each at least 58 high (54 in the rail) with radius
16, so the list reads as one even rhythm. A row is two lines, 8/14 padding: the title 14/500
(settled: 400 at 70% ink), then on the right `+a −d` (mono 12, the done and failed inks), **草稿 PR
/ 已合并** (12/700 soft), the state word only by project (12/700, needs and failed inks), the time
(12 muted, tabular); line two one muted line at 12: the step's drawn mark (14, the transcript's)
and what is happening now in words, the command in mono 12 muted, then on wide where (project,
computer; 12 muted). State is said by the small glyph or face, never a bar. Waiting rows lead with
their wait bubble and carry the groove; a keep-going loop its lights. Hover (pointer) is a faint
ink tint (4%) and puts the one next step in the time's place. The row the keys are on, and the
task open beside the rail: **the knob** (D270); selected for many at once: `working-surface`.
The strip of counts over the list (D261, D270) is a small sunk track (as the places are) of four
cells, each a calm numeral (14/600, tabular; what needs you in its ink) and its state's name
(13/500 muted) on one line; a zero is faint and does nothing; the filter chosen is the knob. The
partner's calm sentence over it keeps its voice (15, soft ink); **接下来 / Next** is one quiet
12 line.
Find is a 40-high `sunken` field (radius 12, a drawn lens) beside **按状态 · 按项目** (`Seg`). The
bulk bar is a raised white card (radius 24, `floating` + base) stuck to the list's foot, rising
8pt in 200 ms. The switcher (⌘O) is a white card (radius 28) 10vh from the top, at most 640 wide:
a 18 field, then rows (15/700 title, the project · branch in mono 12, the state word), the chosen
one on `sunken`.

**At a foldable's fold (D182).** A fold in view splits the panes at the fold, at any width: held
like a book (the fold top to bottom, flat or half-open, each side ≥ 320 CSS px) the conversation
runs from the left edge to the fold and On hand or the task from the fold to the right; stood up
half-open (tabletop) the conversation sits above the fold and On hand below it, at the
conversation's 720 measure. A hinge's width stays empty; each pane keeps only the insets of its
outer edges (`data-split`, `--fold-a`, `--fold-gap`; `apps/web/src/fold.ts`). Flat with the fold
across, and folded, it is one column. The Android app's own screens follow the rule: the connect
screen spreads partner | form across the two halves, connecting and can't-reach keep to the first
half, an update card stands in the half past the fold. Screens: `.shots/android/`.

**The home older than the app (D200).** The iPhone/iPad and Android apps' one native line over
the page, at the bottom in the Android update card's form (surface, hairline rim, the clay Quiet
and Primary buttons side by side: **知道了 · 去更新**), one phone-wide column (≤ 520) on an iPad;
it slides up once and goes with either button. Simulator shot: `.shots/d200/`.

## Three zoom levels (Core UI canvas: https://claude.ai/artifact/U9r15Tpm8AL7aGQZwrtbDL)

1. **The conversation** (default). One partner, no machinery: its words, and one quiet row
   (Merge into main, Details) under a message with something behind it (D104). The header line
   says in words what needs you and what is being worked on, and **任务 / Tasks** is a plain
   button. The ask due soonest carries Go / Hold / Reply in one small row, so most days the user
   never leaves this view.
2. **任务 / Tasks** (overview for decisions, all personas).
   - The top is one quiet line, **接下来 / Next**, only when more than one thing is coming
     (defaults taking effect, waits coming due; D127). The sections' names carry the counts.
   - Below it is one list (D216): **待你处理 / Needs you** (wide decision cards read at one glance,
     D127: the task's short title with the drawn chevron (no coin, D213), one question, the default as a small
     timer and one caption, Reply… · Hold · a short Go), then **在做 / Working**, **在等 / Waiting**
     and **今天做完 / Done today**, each one card of two-line rows saying what the task is doing
     now, its question, what it waits for, or its result.
   - By state, or by project from two projects. Find from ten tasks; keys, hover actions,
     selection and the rail where there is a keyboard, a pointer and room. "Go on all defaults"
     is a text button at the end of the Needs you section's name.
   - On mobile, decisions are a swipeable stack: swipe left takes the default, swipe right
     means later.
   - Routines appear as one card each, with the next firing time.
3. **An opened task** (conductor depth; D74, D90). One centered column on the reading measure
   (D268: 640 pt on the Mac, 40 em on the web, head, transcript, changes and composer alike), read top to bottom; the window's header is the breadcrumb and the title only.
   D535: the breadcrumb is the one way back at every level (a Keep's page: 对话 / 任务 / {the Keep}), Esc
   goes up one level, every needs-you count opens its next item; the table is `on-hand.md` "Navigation".
   1. **The head is one block** (D90; D542: the partner's mark at 28 inline before the title, on
      the reading column's left edge, at every width and density; never the 96 face beside the
      page), then one quiet meta line under the title (D152): the state in the shared `Tag` on its
      state's tint, in D525's register (进行中, 待你处理, 等待中, 已完成, 没完成; D542; never link blue), the task's one clock once finished ("用了 18 分钟 / took 18
      min"; while it works the clock ticks on the working line, D268), the agent (D542: the model and effort only when the composer's chip doesn't show them; no coin, D213), where
      (the project, a folder, "在 hel 上 / on hel" for another machine; nothing for no
      place; D542: never the branch, which is the bar's own button); a group that wraps to a new line never starts with "·"; then a headline that is always there (D152: the task's short title, or where a browser or a wait stands; never the agent's latest sentence, which the transcript says): before D152, while it works, what it is doing now in a
      sentence (why it waits, its latest report, its latest saved progress, else its title)
      at 28/800; finished, the outcome at 34/800. No link chain in the head.
   2. A pending ask, as in the conversation. Who does it, the model and the computer are changed
      in one card at the composer (D1144), never here.
   3. The outcome, said once: the report in the partner's size, the line of proof, what went
      out, then Merge / Open draft PR (Try again for one that didn't work). It replaces the
      result banner and the "Told Ducter · done" card.
   4. **The conversation with the agent, turn by turn** (D210, after D152; no heading), turns
      24 apart. A turn opens with what was said to the agent: the brief **你交给它的事 / What you
      asked** on a quiet sunken card (Surface Sunken, radius MD, no base), SM, three lines until
      **展开 / Show all**, a hidden key saying **隐藏了一段密钥 / A key is hidden** with a small
      drawn key; under the words, what the partner added, one step quieter (XS bold label **{name} 补充的 / {name} added**,
      SM Ink Muted, three lines until opened, D1198); under the card, when the runner's own memory filled the first turn, one muted line
      **带进来 {n} 条记忆 / Brought {n} memories** that unfolds (the shared chevron) into the
      memories' titles, each a link to Settings › 记忆 on that memory, with **修正这条记忆 / Correct this
      memory** in the row's quiet action column at the right (D617; nothing when nothing was
      brought in), which turns the row into D708's editor across both columns, then the wait (a line under the
      title), a refusal's line, or **你改过 / You fixed it** in the action column (D895); your words as your bubble (the user's Go too); what the partner or Ducter's PR watch told
      it as one margin-note line (D680, after D677: the owner's figure at 16, words made from
      facts such as **{name} 告诉它 #11230 合进去了 / {name} told it #11230 merged**, the time, a
      chevron opening the text the task read); a report as one result card (the state, each PR
      with where it stood, the branch's files and +n −n, the summary), and a report or a turn
      Ducter opened that only says the result again folded under **又确认了一次，没有变化 /
      Checked again, nothing changed**. Pictures in a turn stay small (about 15
      rem / 240 pt). Then the agent's answer in order, items 12 apart (D268): its messages
      (D349: a checkpoint is its own note and never shows; it is **保存了进度 / Progress saved**
      under the words it just said, else that line alone as a row of the one grammar: a small
      flag, the words, its time at the trailing edge; D949) at 14, leading
      1.6, or 1.75 when the text holds Han, autospaced (paragraphs 10 apart, list items 4, h1/h2
      body+3/body+1 at 600, inline code a step down in mono on a faint fill, code blocks radius
      8), and between them **each run of steps as one summary line**: the tally in at most two
      phrases by priority, then the rest counted (**看了 9 个文件，跑了 2 条命令，还做了 3 样别的 /
      Read 9 files, ran 2 commands, and 3 other things**; a service by its name, **用了 GitHub 9 次
      / Used GitHub 9 times**); a single step keeps its own line. A step line: min 24, gap 6,
      a 16 glyph in muted ink, the words at 13 in InkSoft, its subject (command, path) in mono
      in ink, an edit's **+n** / **−n**, ×n, then at the trailing edge its time or clock and a 12
      chevron in Faint only when it opens (D949: the one row grammar); 2 between
      step lines, padding 1/6 bleeding past the column so a hover reads as a row. While the
      run is live its line shows only its latest step in the present tense (**正在跑 bun test /
      Running bun test**) with an 11 spinner. Opened, its steps indented 22, scrolling past 288.
      A failure, a subagent and thinking stand alone: a failure with a small × and **出错 /
      Error** in secondary ink, its words under it at 13 soft ink (**GitHub 找不到这个文件（404）**),
      never red mono; a subagent **交给一个子 agent：{what}** with a check and how long; thinking
      **想了 4 秒 / Thought for 4s**, opening to its headings at 13/1.5 muted. The plan is one card
      (Surface, a LineSoft hairline, radius MD): an empty ring, a dashed accent ring, a check
      (done faded), **计划 · n/m 完成**. A compaction or an interruption is a hairline with an 11
      label. A step whose output says nothing doesn't open. Opened, a step shows `$ command` and
      its output on Sunken (mono 12, radius 8, 12 lines then **还有 n 行 / n more lines**), an
      edit its diff on Sunken: put-in lines on the done surface in the done ink, taken-out lines
      on the failed surface in the failed ink, context plain, "@@ path" headers bold muted, ⋯
      between hunks. A finished turn folds its work under **做了 3 分 12 秒 › / Worked for 3m 12s
      ›** (13 muted over a hairline), keeping its last words; the live one never folds. While it
      works, one indicator says the moment (D530): with the work unfolded, the live step's own
      row carries the shared spinner and its clock, and nothing is drawn under it; folded, a
      live line under the head says the step with that step's time in 13 muted ink, 「正在跑命令，
      42 秒」; with no step under way, 「还在做，这一轮 5 分 1 秒」 (the turn's total only labeled).
      The work's head never spins. A queued message is a dashed
      outline, no fill, muted words, **排队中 / Queued**. Every turn is drawn (D271: the Mac
      builds only the turns near the view; the web skips settled turns off screen).
   6. **改动 / Changes**: the changed files, each with +added −removed (the workbench's page of the
      same name shows every file in one scroll, D1285, `workbench.md`); a file opens its diff in place, full width, under a quiet header. No diff shows by default; a task in no repo,
      or with nothing changed yet, has no section (D127). The phone names the changes in the proof line and shows no diff.
   7. After the transcript's end, one quiet row at most (D1138): **发出去 {n} 项 / Sent out {n}
      things**, folded, opened in place; a single thing is its own sentence. A keep-going goal and
      how it checks stand at the head, and go with the next brief once it ended. A hand-off's line
      stands only at rest; one that is over goes with the person's next words. What runs in the
      background folds to one row of the same grammar over the composer, a tray only when open.
      No Details table (D152).

   Type and rhythm (D90): section headings 18/800, one step above the 15 body; gaps 8 / 16 /
   24 / 32; a headline or paragraph at most about 68 Latin or 36 Chinese characters a line
   (D78 Chinese rules: leading 1.75, no tracking).
   The box to talk to the task stays at the bottom of the window, as the conversation's
   composer does, on the same 640 measure (D268); a pending ask sits over it (D152). While it
   works, a round **暂停 / Pause** button sits by Send, 20 apart (one family with it: the secondary
   and the accent clay), ⌥↩ or the send's menu (right-click; a long press on a phone) holds the words
   for **等它做完再说 / After this turn**; D547 (amending D542): the box is tiered at every width, the
   words their own line on the whole measure and under them, inside the card, attach, the model chip
   and the context meter (its ring and **上下文 22%**; under 420 the chip's name short, under 340 the
   chip its level alone and the meter its ring alone, its label carrying the share), then Pause and
   Send at the right edge; nothing is drawn under the box, at rest or on focus (a row that came with
   the focus moved the box under the pointer). Over it, **the foot** says only the moment (D268):
   over to you, **等你回复** in the needs ink and
   the hint muted. Where it is at is the working line at the transcript's end. Every task opens
   at its latest, a finished one too; a task the person left scrolled up reopens at that turn
   (the web keeps it per device), and a reader at the end follows the newest step. One who
   scrolled up gets **回到最新 / Jump to latest**, a 40 pt round raised button (Surface, the
   floating shadow) centred over the transcript's foot, finished or not. D271: the Mac's
   page is one `ui.List` (MyGo's virtual list) of rows (the head, each turn, the tail), keyed
   by the turn's seq, `FollowEnd` on every task (a finished one opens at its latest too, D716
   #306), so only turns near the view are built and the end is followed only while the reader is at it; the transcript is made once per
   change of the events, never per frame (1,501 events: 69 ms a frame before, 2.7 ms after, in
   the test renderer). Nothing inside the page scrolls on its own: an opened run grows in place,
   60 steps then **还有 n 步**. A task resting on its wait opens at its end too. The **locator**
   (wide windows only, the Mac's task column ≥ 760 pt, the web's full view over 900 px): a rail
   18 pt in from the right edge, one 8×2.5 rounded bar per turn evenly spaced (at most 360
   tall), faint ink, the turns in view 10 wide in ink; hovered or focused, a clay card (Surface,
   the floating shadow, 300 wide, at most 420 tall) lists each turn's first line, newest at the
   bottom, those in view in ink with their mark (D526); a click goes to that turn. D284: the page opens from what the client holds and asks the home for its newest 200 events, painted the moment they land. D320: every turn of the session is a row from its session index (the locator draws all of them); pages of 300 come as the reader scrolls, ahead of the scroll, and a turn not loaded yet is a blank of its height, never a spinner; the web draws only the turns within a screen of the view. The locator lists only what was said (the brief, the person's, the partner's); a run of quiet turns between them is one muted line with a faint dot (D526), and the rail draws one mark per landmark with the knob over those in view (D526); the card rises out of the rail (scale 0.94 → 1 and fade from its bottom right, 180–200 ms in, 120 ms out); a click eases to the turn (the Mac row by row, ease-in-out 260–520 ms; the web 280–640 ms, landing a screen short first from afar), at once under reduced motion, and the turn wears the accent at 14–16% that rises fast and fades over 1.6 s. A Go the person gave on a card is a pill on their side (the sunken clay, 13 secondary ink, its time at 11 muted), never their bubble. The locator's look and marks are D526's ("The locator's marks" above): one mark per landmark, the rail the list drawn small, the knob where you are, the card in the one menu's clay. D325, the list of landmarks: the card (340 wide since D526, at most 420 tall, out of the rail's flow so the rail never moves under the pointer) lists the session's landmarks from its index alone (`packages/protocol/src/landmarks.ts`, its Go port `views/landmarks.go`, both on `fixtures/landmarks.json`): each said turn (the brief with its quiet label), each report (its first line, carried by the index's mark with its time; a ring, D526), each compaction, switch, move or interruption (muted, a faint dot, **压缩了上下文 / Context compacted** · **换了做事的 AI agent / Switched who does it** · **换到另一台电脑上接着做 / Moved to another computer** · **中断了 / Interrupted**), and between them each run of quiet turns once (a round that reports is its report, so a review loop reads as what it found). Rows are one height (28) and only those near the list's view are drawn. Pointing at the rail chooses the landmark under the pointer (D526: the rail is the list drawn small) and centers the list on it; the chosen row is the sunken clay; those in view are in ink, one weight for all (D526). A click on the rail pins the card and gives it the keys: ↑ ↓, Page Up/Down, Home, End move the choice (just into view), Return goes there (D284's glide near, D320's jump far), Esc closes and stays on the task; pointing at a row chooses it, a click goes there; unpinned, leaving it closes it after 260 ms; closed by a key or a click under the pointer, it opens again only once the pointer has left; Tab to the rail opens it pinned on the turns in view. Times (D325): an item's time alone today, with its day otherwise (**昨天 9:47**); a run's range always in order, its day before it when not today, and both days when it crosses one (**昨天 22:10–今天 1:05 / yesterday 22:10–today 1:05**); never "10:46–10:32"; within one minute, one time.
   words carry one quiet line at 11: **保存了进度** when saved (no icon), and on hover their time ·
   how long the turn worked · **拷贝**, drawn over the gap below so nothing moves. Header actions: **打开 / Open** (D198: a menu, Show in
   Finder; then Open in each of Cursor / Visual Studio Code / Zed installed; then, D201, Open
   in each terminal installed, Terminal / iTerm2 / Ghostty / Warp, and Rex or con once they
   open folders; a separator between the groups, the one used last first in each) in every state while its working copy is on this Mac;
   **取消任务 / Cancel task** is in the header's quiet **⋯ / More** (D268), **暂停 / Pause** by Send.
   The header's title (D270): the task's name as the last crumb at the bar's one size (14/600, ink)
   on one line, its full title on hover; no line under it (who, state and where are in the head). Over its changes, the working copy's path,
   `~/…`, mono, small and selectable (D198).
   **工作台 / Workbench** (D214, `design/workbench.md`): on the Mac a drawn panel mark in the
   header; on the web and mobile a row in the task's ⋯ menu (D635; ⌥⌘B on both),
   only when the task has something to show; wide, a column at the right (`--bench-w`, 42%,
   380–760 px, resizable) on `--bg-deep` with a hairline, its strip of pages on the sunken track
   with the one shown raised (the Seg look); on a phone a sheet over the task whose pages swipe.
   Code reads in a well of `--code-bg` with `--tk-*` token colours and `--code-add` / `--code-del`
   lines, numbers in the faint ink, ligatures off. Screens a task drives (browser, phone,
   computer) share one frame: a chip of who is driving (working tint for it, waiting tint for
   you, a clay bead), then the screen on a raised surface.

## Prototype canvases

| Canvas | URL | Covers | Status |
|---|---|---|---|
| Style Directions | https://claude.ai/artifact/8MchNob8LFMSoKsGgX6v1H | 5 themes on one screen | reviewed (Pebble chosen) |
| Core UI | https://claude.ai/artifact/U9r15Tpm8AL7aGQZwrtbDL | 3 zoom levels, desktop + mobile | draft (vocabulary updated) |
| Flows | https://claude.ai/artifact/LKuVp3knPDJ4EdoyWBGSWN | 21 key screens for groups A, B, D, E, C | draft |
| Concept art | https://claude.ai/artifact/HAPoyBbrSkm6sYjqGoNMze | character and screen art directions, rounds 1–2 | round 2 recommended: puffy matte clay |
| Loadout (2D) | https://claude.ai/artifact/CUpw7P1bPjKQKQYeLkUVzG | devices / AI accounts / ability-sticker interaction | grammar prototype; art to be replaced |
| Work over time | https://claude.ai/artifact/CMBoqncshR96q9fzgUhpXy | waits, keep-going tries, routines: On hand, the opened task, proposal cards, the phone (D112–D115) | v5, reviewed by the lead; author review pending |
| Quiet conversation (D104) | https://claude.ai/artifact/8ZaW9XS7a7NEBX1ATD4Khr | before / after on the demo seed, the waiting line, where each removed line went, three users (zh/en) | proposal, pending the author's review |
| Big work: one task with a list (draft D1240) | `design/prototypes/big-work.html` (open from the repo; shots in `.shots/big-work/`) | A small task and a big one on the same page, day 1 to the end, a change of mind, one that failed, a stop that went on by itself, one question; a trip in the same words (`?world=trip`); 1400, 1000 and the phone |
| Where a task runs (draft D157) | `design/prototypes/where.html` (open from the repo; shots in `.shots/where/`) | New task with and without a computer choice, the where line, Switch who does it with the island strip, the sleeping-Mac ask, the parcel landing / waiting / moving, closing the laptop; zh/en, motion / still | draft, pending the author's review |
| Your other agents ask you (draft D163, D164) | `design/prototypes/bridge-asks.html` (open from the repo; shots in `.shots/bridge/`) | X1 "有事问 Ducter": the terminal side, the phone card with the asker's coin and suggestion, answered → 已回复; the same ask in On hand's Needs you beside a task; X2's offer "直接接" and Settings › 伙伴's learned rules with X3's team switch and a muted sender; zh/en, motion / still | draft, pending the author's review (`design/bridge.md` "Beyond itself") |
| Device card as a character sheet (D161) | `design/prototypes/device-card.html` (open from the repo; shots in `.shots/device-card-v2/`) | before → after on the MacBook, the Mac's Devices page, five card states, the phone's Settings › Devices, and D157's switch sheet, where line, ask and rules in the same coin language; zh/en, motion / still | decided 2026-11-10 and built on both clients (`design/ui-devices-card.md` §12; built shots `.shots/device-card-built/`) |
| Where a task runs (D157) | `design/prototypes/where.html` (open from the repo; shots in `.shots/where/`) | New task with and without a computer choice, the where line, Switch who does it with the island strip, the sleeping-Mac ask, the parcel landing / waiting / moving, closing the laptop; zh/en, motion / still | decided (D157); the build follows it |
| Accounts and proactive help (drafts D165, D166) | `design/prototypes/accounts.html` (open from the repo; shots in `.shots/accounts/`) | today's card → the source as a character sheet; the first account (the 3-day look, the one question); the morning note in the conversation and on the lock screen; a silent day; an aha find becoming a Go-gated 上网 task; 有用 / 这类不用告诉我 → a rule; the other kinds; the Mac's Accounts page with four sources and a tile's detail; the phone; zh/en, motion / still | draft, pending the author's review (`design/connectors.md` Part A) |
| Use this phone (D238) | `design/prototypes/use-this-phone.html` (open from the repo; shots in `.shots/use-this-phone/`, the emulator's in the same folder) | the indicator's seven candidates with the naive raters' readings; the pill in the task's turn and the person's turn on a phone; the guide's three steps (Android's own pages in clay with the fingertip, zh/en) and the demo of a loan; the ask and a Go on the person's phone | draft, pending the author's review |
| Reply to one message (D236) | `design/prototypes/reply.html` (open from the repo; built shots in `.shots/reply/`) | the seven candidates for how a reply looks (research/72) and the chosen imprint: the swipe and its mark at rest and armed, the composer with the imprint, the sent reply, two replies in a row with their answers and the answer's tab, the found original, the long-press menu, light and dark, zh/en | draft, pending the author's review |
| Context loop | `design/context-loop.html` (open from the repo) | how the partner keeps its context: the Log, the session, the re-cut, the cache, tasks; 11 scenes, every number in its `FACTS` block | built and measured parts marked per scene |
| Auto and Neo-Corp | `design/neo-corp-auto.html` (open from the repo; a deck: → / Space / click for the next slide, ← back, D for details; `#why` … `#route` or `?s=wake` opens one slide, `?bare=1` for an iframe; shots in `.shots/neo-corp-auto/`) | the problem and what an Auto is (a PR review before and after), the auto/1 `SKILL.md`, the one rule, the wake ladder, the four levels with the 2026-12-08 runs, where it lives (a skill in Mem or a file in a repository), people and agents over Bridge and Mem, four real Autos, routing; zh/en, light/dark, every number in its `FACTS` block | design page for the 2026-12 talk; statuses per section |
| Answered as you said | `design/stand-in.html` (open from the repo, or https://ducter.ai/talks/stand-in; a deck with the same keys as neo-corp-auto.html; `#wait` … `#close`; shots in `.shots/standin-deck/`) | 按你说过的答 for an audience: a run waiting on what you already said, the cost of the interruption, the answered card that quotes you, the three fears each with one proof (the never-list, labels and take-back, the ladder per kind), where it knows you from, the read-only agent, the honest status; zh/en, light/dark, every number in its `FACTS` block | design page for the 2026-12-11 talk; statuses per slide |
| Phone web (built) | `.shots/phone-*.png` (390×844, zh/en, light/dark) | the real `apps/web` client: conversation, decisions, On hand, opened task, pairing, notifications | built, pending review |
| Tasks as one place (D1154) | `design/prototypes/one-place.html` (open from the repo; `#all`, `#one`; shots in `.shots/one-place/`) | the constant sidebar, All tasks by state or project, a group's columns and tabs, a second task put beside the first, the phone; drag, ⌘-click, ⌘\\, ⌃1…⌃9 work | v1, author review pending |
| 专注 / Focus (D1092) | https://claude.ai/artifact/RQcaMdamM2JGMJDSTJxaFe | a pinned group as three columns (light, zh), two columns (dark, en), the phone, the first pin | v1, author review pending |

### Screenshots of the built clients (2026-11-09)

These are screenshots of the real clients, not canvases. Like the canvases, they decide nothing;
they show what the code does today, for review against the docs. They are not in git (D75): the
tools write to `.shots/` (gitignored), the maintainer's archive is `~/dev/ducter-evidence` (same
relative paths as before), and each review is shown as a published gallery.

| Set | Files | How it was made | Shows |
|---|---|---|---|
| Desktop, mock | `.shots/desktop/{conversation,conversation-done,onhand,task,task-sent,task-done}.png` | headless renderer, mock server | the three zoom levels; README images |
| Desktop, first run | `.shots/desktop/firstrun-first-result.png` | headless renderer | the first-result line |
| First screen (D149) | `.shots/first-screen/{desktop,phone}-{new,developer,returning-news,typing}-*.png` | desktop: headless renderer 1280 (`welcome_test.go` FirstScreenShots); phone: headless Chrome 390@2x against scratch homes, zh/en, light/dark | the greeting by time of day, life-first starters, the news line, the partner leaning in |
| Desktop, first run live | `.shots/desktop/firstrun-live-{empty,ack,first-result,result-message}.png` | live: real `ducter up` + sonnet (`onboarding.md`) | the first five minutes, timed |
| Desktop, live | `.shots/desktop/live-*.png` | live backend, real harness | ack, early send, task sent/done/result, On hand, reconnecting |
| Desktop, remote | `.shots/desktop/remote-{conversation,onhand,device-unreachable}.png`, `connect{,-badcode,-revoked}.png` | VM over an SSH tunnel (`research/29`); connect cards headless | Connect to your Ducter, a worker that can't be reached |
| Ducter.app | `.shots/desktop/app-*.png` | setup screens headless (fake backend); `app-live-first-reply` live; `app-dmg-finder`, `app-gatekeeper-macos15` real macOS screenshots; `app-icon` the drawn icon | checking, blocked, name, starting, stopped, CLI offer, Gatekeeper |
| Polish pass | `.shots/desktop/polish-{before,after}-*.png` | native window (cua-driver) on a scripted backend, plus the headless renderer | the components above: buttons, chips, notices, the result sheet, rhythm |
| Taste review | `.shots/desktop/review-{before,after}-{zh-1280,en-900}-*.png` | headless renderer, mock (`DUCTER_REVIEW`) | every screen at 1280 and 900 px, before and after the taste pass |
| Phone web | `.shots/phone-*.png` | headless browser at 390×844 on a demo core; `phone-real-sonnet-result-zh` from a real sonnet run | conversation, decision sheet, decided, On hand, task, result, pairing, notify ask, iOS hint, offline; dark variants |
| Design QA (D73, D74) | `.shots/qa-2026-11-09/{before,after}-*.png`, index in its `README.md` | native desktop window (cua-driver) on the demo seed, iOS Simulator, headless Chromium at 390 and 1440 (phone web, site) | no pills, the result line, the living message, On hand, the one-column task (done, working, didn't work), devices, setup, the site |
| Quiet conversation (D104) | `~/dev/ducter-evidence/quiet-conversation/{desktop,web}/` | native desktop window (cua-driver) on the demo seed with its scripted partner, scratch HOME; headless Chromium at 390 | before / after zh and en, Details open, the waiting line at 0.15–3.2 s and past 15 s / 45 s, Settings |

## Devices stage: the Isles (D81)

The decision is D81 (and D82 for the shared line); the evidence is `research/33` (seven scene
metaphors, 96 rater calls: Isles 129/180 against the literal floor's 106, felt better 16 vs 11
of 20), building on `research/24`, `26`, `28` and D65's equip snap. Built in
`apps/desktop/internal/views/isles.go` (the scene), `pairing.go` (the jetty and its sign) and
`devicecard.go` (the chosen device's card); the scripted demo has a scene for every state
(`MOCK_SCENE` / `GET /demo/scene?name=…` on the mock server).

| In the scene | What it is | States |
|---|---|---|
| the big island in the middle, Ducter on its grass beside the laptop | the Mac (or server) Ducter lives on | Ducter's face: idle, working (reading), done after an equip, napping when home sleeps |
| a smaller island round it, far ones smaller | another computer (D84), or a phone / app window that reaches Ducter | awake floats; asleep under its blanket; can't reach: soft mist, the device a little grey, one line of words |
| a plank-and-rope bridge from home | the connection (only ever to home) | pale when the device can't be reached; relaxed when asleep; never slack or broken |
| parcels crossing a bridge | a task running on that device now | none when nothing runs there |
| a compact row of clay coins on an island (D398: no name tags; the name is the coin's tooltip and spoken label; at least 28 pt, overlapping to 62%, then **+N**) | the AI agents signed in on that device | tap one: every island where it is signed in lifts |
| full-size clay objects on home's plank pier, joined to home by a short walk (D398; a globe in a browser frame, a hand on a laptop, a little lighthouse, a hand tapping a phone, a handset on its base) | the home's abilities that are on (another device's are on its card only, D398) | bob gently; the equip flies in; not yet: the same object desaturated and a little see-through (the list beside the stage) |
| a stitched clay socket beside them, the object faint inside it | an ability that can be added (or needs a fix first) | dashed accent ring while one is held over the stage, hovered or in flight |
| a jetty from home, a ring of still water, a sign | the one-time code is out, waiting for a device (D83) | the scene makes room for the sign; the new island rises in that water |

The website draws the same scene (`apps/site`, a wide and a narrow layout). Its narrow layout is
spaced for a ~360 px stage; on a smaller phone the words on the tags shrink with the stage, down
to 11 px (10 px on an account's tag), so neighbouring tags never meet.

Layout: home in the middle; six spots round it (back right, back left, front right, front
left, far left, far right), an island keeps its spot while it is there, and with more than six the
computers that run tasks come first (D1142); the abilities' row sits
under home's name and below the front islands' words. The scene frames itself to fit what is on
stage (one device large, up to 1.35×; six fill it) and eases when that changes. Art: the islands
are clay renders (`design/art/assets/alpha/island_big.png`, `island_small.png`, 1600 wide,
runtime @1280); the sea, sky, foam, reflections, bridges and parcels are drawn from the
`Isles` tokens (`theme.go`).

A handheld stands on its island in its own shape (D263): `phone` (an iPhone, an Android phone,
anything unknown), `tablet` (an iPad, an Android tablet: the phone's bezel and face, 3 : 4, a head
taller on the island) and `foldable` (a book-style fold such as a Pixel Fold: drawn half open
like a book, one screen across the crease, Ducter on its right half). The same art is the list's
icon and the card's hero, on the Mac and the web. The shape comes from `clientShape`
(`packages/protocol`): its Android app's hinge (D317), else the model it reports, else what its
page said in its hello (`shapeFromBrowser`: the app's own `DucterShape/…` in the user agent, then
more than one viewport segment or a "folded" device posture, then the model in the user agent, an
iPad, an Android screen 600 px wide or more), else an "iPad …" name, else a phone. Flips (Galaxy Z
Flip, Razr, Magic V Flip, Find N Flip, MIX Flip) open into a phone and stay one. Masters `design/art/assets/alpha/tablet.png`, `foldable.png` (prompts
`prompts/tablet.md`, `foldable.md`, batch `batch_forms.json`, the phone as the first reference);
`python3 tools/art/devices.py` writes the Mac's @640 and the web's `dev_*.webp`.

## Art direction (D53)

- **Medium:** puffy matte clay 3D illustrations, pre-rendered as assets and composed in a 2D
  UI (MyGo native). No real-time 3D.
- **Lighting rules:** one soft key light from the top left, gentle ambient occlusion and
  contact shadows. Never glow, neon, bloom, rainbow gradients, lens flare, or over-gloss.
- **Character:** the round-2 clay Ducter (`design/art/concepts/r2/r2_char_clay.jpg`) is the
  identity reference for every pose.
- **Capability screen:** device cards on the left, the Isles scene in the middle (D81), the
  chosen device's card and the ability grid on the right. (First drafted as round-2 board v2,
  `r2_board_2.jpg`: the hero device on a pedestal with slots, AI-account tokens with
  allowance rings at the bottom.)
- **The AI agents' coins (D183):** each agent's real mark sculpted as a small free-standing
  clay toy (Claude Code's starburst, Codex's cloud with `>_`, DeepSeek's whale, pi's blocks), in
  the same clay, light and camera as the character; one family by material and optical size,
  told apart by silhouette. Two looks: the coin, and the same object in grey clay when signed
  out (`*_off`); a coin whose clay would vanish on the dark ground has a third, the dark theme's
  (`*_dark`, D213): the same object re-cast in a pale clay, its form and top light kept (Codex's
  charcoal knot becomes bone clay, the way the mark itself turns light on a dark page). Shown at
  28 pt and up only (D213). An agent plugged in over the Agent Client Protocol with no icon of
  its own gets ACP's mark in clay (`acp`, D760), not the plain token. Pipeline and sources:
  `design/art/LOGOS.md`, `tools/art/coins.py`.
- **Marks (D314): three families, one rule each.** A third-party product (Telegram, Slack,
  Messages, WeChat, Gmail, Google Calendar, GitHub, Discord, OOMOL, Tuwa, Nowledge Mem, and the
  AI tools in Memory: Cursor, Cline, Windsurf, Gemini, Zed, Raycast) is shown by its own mark,
  drawn faithfully from the owner's paths, never redrawn or recoloured, at 24 on the small white
  clay tile (`brandTile` / `BrandTile`); its ink parts are `currentColor`, so on the dark paper
  they turn light as the owners' own dark marks do; an app whose mark is its app icon (Nowledge
  Mem) shows that icon as the tile. The AI agents keep their clay coins (D183). Ducter's own
  concepts are clay art (a mailbox for a source of the person's own, the handset for 打电话 and
  用你自己的号码打). Kinds of action are drawn glyphs in one family: SVG path data on a 20-point
  grid, stroked 1.6 with round ends (Done for you's `did-glyphs.ts`, shared with the Mac through
  `fixtures/did-glyphs.json`; Past tasks' glyphs). A thing with no faithful mark (a website in
  Autofill, an unknown tool) keeps its first letter on a sunken pebble. Sources and usage notes:
  `design/art/LOGOS.md`.
- **Whose figure (D568):** a figure is the product's (the brand pebble as drawn: About, the app
  icon, the update pebble), the partner you talk with (a pane that says 「我」), or a given partner
  (its row, what it owns), from one resolver per client (`speakerFor`); never one partner's clay
  beside another's name (personas.md "Whose figure").
- **The partners' figures (D565):** six figures of one clay family (pebble, bun, sprout, cloud,
  cube, bean; personas.md "Figures"): each the pebble's six poses and its blink, generated with the
  pebble's own pose as the reference beside the figure's idle (`gemini-3.1-flash-image`, curated by
  hand, raw renders in `.shots/figure-cast-build/`), cut out (`tools/cut.swift`) to 1024 masters
  `design/art/assets/alpha/<figure>_<pose>.png`. `tools/art/figures.py` makes every size from them:
  the Mac's crops (`theme/art/fig/crop`, 128 and 256) and squares (`theme/art/fig`, 160 and 400, each
  figure on the pebble's stage for that pose), the closed idle and its lid boxes (`theme.figureLids`,
  `figureSquare`), the web's frames (`static/art/fig`, 360 long, the crease baked into the closed one)
  and `packages/core/src/web-figures.ts`. The state faces follow one spec (Pebble's): needs you is
  small level brows, done ^ ^, napping a closed arc. A figure's part the colour never turns (the
  sprout's leaves) is its own layer (`*_leaf`); the web gets the sprout ready in each colour.
  Clients draw a figure by its **wear** (its figure and colour: `theme.Wear`, the web's `figArt`), fitted into the same square as the pebble on its feet, then scaled by the figure's **optical size** (`figures.py` emits the one table: `theme/figures_gen.go`, `protocol/src/figures-gen.ts`), so a tall bean or a wide cloud reads as the pebble's size everywhere.
- **CI's wait (D565):** `wait_ci` is a cream clay tablet with a row of three check lights (two
  green, one still yellow), no longer a cloud: the Cloud partner's waiting figure sits on the same
  groove, and two clouds read as one thing.
- **Equip motion:** sticker peel-and-stick (`research/26`, `research/28` timings).
- **Asset pipeline:** generate with the reference images for consistency, select, clean up,
  and export at 1×/2×/3× with transparent backgrounds. Only final exports go into git, plain
  git with no LFS (D64); raw generations stay in the concept-art canvas. Labels are always live UI text, never
  baked into art.
- **The tab and the app tile (D641):** one master, `design/art/assets/alpha/ducter_idle.png`.
  The tab icon is the character alone on true transparency at 88% of the square (16/32/48 in an
  `.ico`, plus named 32/48 PNGs) so a browser tab never shows a tile; the app tile, apple-touch
  icon and manifest `any` icons stay opaque cream with the character at 65%; the `maskable` tiles
  put the character at 60%, inside Android's middle-80% safe zone. `tools/art/icons.py` makes every
  size from the master; an SVG is not used because the clay art is raster.
