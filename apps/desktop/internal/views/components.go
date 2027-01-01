package views

import (
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	keycaps "github.com/wey-gu/ducter/apps/desktop/internal/keys"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// ---------- the persona face ----------

// FaceState is what the face shows.
type FaceState int

const (
	FaceIdle FaceState = iota
	FaceWorking
	FaceNeedsYou
)

func (a *App) faceState() FaceState {
	b := a.S.Board()
	switch {
	case b.Counts.NeedsYou > 0 || len(a.partnerDecisions()) > 0:
		return FaceNeedsYou
	case b.Counts.Working > 0:
		return FaceWorking
	}
	return FaceIdle
}

// face draws Ducter: a rounded pebble with two eyes. It blinks while idle,
// looks aside while working, and raises its brows when something needs
// you (design/ui.md, Persona face).
func (a *App) face(c *ui.Context, state FaceState, size float32, label string) ui.Element {
	t := a.T
	still := c.Preferences().ReduceMotion
	box := ui.Box(c).Size(size, size).Label(label).Role(ui.RoleImage)
	// Where the eyes look (-1 left … 1 right), eased.
	look := float32(0)
	if state == FaceWorking {
		look = 0.8
	}
	look = box.AnimateTo("look", look, ui.Smooth)
	lift := float32(0)
	if state == FaceNeedsYou {
		lift = 1
	}
	lift = box.AnimateTo("brows", lift, t.Bouncy)
	now := c.Now()
	blink := float32(1)
	if !still {
		// A blink of 160 ms every 4 s while idle; while working the eyes
		// drift slowly side to side.
		ms := now.UnixMilli() % 4000
		if state != FaceNeedsYou && ms < 160 {
			blink = 0.15 + 0.85*float32(math.Abs(float64(ms)-80)/80)
		}
		if state == FaceWorking {
			look += 0.25 * float32(math.Sin(float64(now.UnixMilli())/700))
			c.After(50 * time.Millisecond)
		} else if ms < 160 {
			c.After(16 * time.Millisecond)
		} else {
			c.After(time.Duration(4000-ms) * time.Millisecond)
		}
	}
	body, shade := t.Accent, t.NeedsYou.Strong
	box.Draw(func(p *ui.Painter, r ui.Rect) {
		s := r.W / 52
		x := func(v float32) float32 { return r.X + v*s }
		y := func(v float32) float32 { return r.Y + v*s }
		// The pebble: M8 26c0-12 8-20 19-20s19 7 19 18-8 22-20 22S8 38 8 26z
		var peb ui.Path
		peb.MoveTo(x(8), y(26))
		peb.CubeTo(x(8), y(14), x(16), y(6), x(27), y(6))
		peb.CubeTo(x(38), y(6), x(46), y(13), x(46), y(24))
		peb.CubeTo(x(46), y(35), x(38), y(46), x(26), y(46))
		peb.CubeTo(x(14), y(46), x(8), y(38), x(8), y(26))
		peb.Close()
		p.FillPath(&peb, body)
		// The shade along its bottom.
		var sh ui.Path
		sh.MoveTo(x(10), y(30))
		sh.CubeTo(x(12), y(40), x(19), y(45), x(27), y(45))
		sh.CubeTo(x(35), y(45), x(43), y(40), x(45), y(31))
		sh.CubeTo(x(42), y(39), x(35), y(43), x(27), y(43))
		sh.CubeTo(x(19), y(43), x(12), y(39), x(10), y(30))
		sh.Close()
		p.FillPath(&sh, shade)
		// Eyes: 5×9, rounded, shifted by look.
		eh := 9 * blink
		dx := look * 3
		for _, ex := range []float32{19, 30} {
			p.Fill(ui.Rect{X: x(ex + dx), Y: y(20 + (9-eh)/2 + lift), W: 5 * s, H: eh * s}, t.Ink, 2.5*s)
		}
		if lift > 0.02 {
			// Raised brows.
			for _, ex := range []float32{19, 30} {
				var b ui.Path
				b.MoveTo(x(ex+dx-1), y(17-2*lift))
				b.QuadTo(x(ex+dx+2.5), y(14.5-3*lift), x(ex+dx+6), y(17-2*lift))
				p.StrokePath(&b, 1.8*s*lift, t.Ink)
			}
		}
	})
	return box
}

// ---------- tasks in the partner's words ----------

// taskLine is a task inside the partner's words: a drawn mark of where it
// stands, its title as a link, and its status line in muted words. No
// fill, no capsule (D73): the words say the state.
func (a *App) taskLine(c *ui.Context, t *store.Task, detail string) {
	th := a.T
	att := t.Attention()
	title := t.Title()
	if h := t.Browsing(); h != "" {
		detail = a.L.T(t.BrowsingKey(), h)
	} else if t.Place().Kind == "browser" && !finished(t) {
		a.ensureHistory(t.ID) // browser status lines come with the task's stream
	}
	if sameWords(detail, title) {
		detail = "" // a status line that only repeats the title says nothing
	}
	if detail == "" {
		detail = a.stateLabel(att)
	}
	// Who is doing it ends the line while it is under way, with why when it
	// isn't Ducter's plain pick (D89): each its own muted element (D291).
	var who []string
	if w, why := a.whoLine(t); w != "" && !finished(t) && att != protocol.Dropped {
		who = append(a.bodyParts(t), why)
	}
	name := spoken(a.L, append([]string{title, detail}, who...)...)
	row := ui.Row(c.Key("task:" + t.ID)).Gap(th.S2).Wrap().AlignItems(ui.Center).Cursor(ui.CursorPointer).Role(ui.RoleLink).
		Label(name).Focusable().MinWidth(0)
	hover := row.Hovered()
	row.Children(func() {
		ui.Box(c).Size(16, 16).Draw(stateMark(att)(th.InkMuted)).Shrink(0)
		tl := uiText(c, title).FontSize(th.SM).FontWeight(700).TextColor(th.InkSoft).AccessHidden(true)
		if hover {
			tl.TextColor(th.Ink).Underline()
		}
		for _, f := range append([]string{detail}, who...) {
			if f != "" {
				uiText(c, f).FontSize(th.SM).TextColor(th.InkMuted).AccessHidden(true)
			}
		}
		a.glyph(c, 12, drawChevron(th.InkMuted, false))
	})
	if row.Clicked() {
		a.OpenTask(t.ID)
	}
}

// stateMark is the drawn mark of an attention state: → under way, clock
// waiting, a speech bubble asking you, ✓ done, × didn't work. "!" is never
// a state's mark: it reads as an alarm.
func stateMark(att protocol.Attention) func(ui.Color) func(*ui.Painter, ui.Rect) {
	switch att {
	case protocol.Blocked, protocol.Queued:
		return drawClock
	case protocol.NeedsYou:
		return drawAsk
	case protocol.Done, protocol.DoneClaimed:
		return drawCheck
	case protocol.Failed, protocol.Dropped, protocol.Superseded:
		return drawCross
	}
	return drawArrow
}

// quietLink is a quiet text link in a line of proof: its words in soft
// ink, then the drawn chevron (D213, never a font's ›); the words underline
// on hover. It wraps, never truncates.
func (a *App) quietLink(c *ui.Context, key, text, name string) bool {
	t := a.T
	row := ui.Row(c.Key("link:" + key)).Gap(2).AlignItems(ui.Center).Cursor(ui.CursorPointer).Role(ui.RoleLink).
		Label(name).Focusable().MinWidth(0).Shrink(1)
	hover := row.Hovered() || row.Pressed()
	row.Children(func() {
		col := t.InkSoft
		if hover {
			col = t.Ink
		}
		l := uiText(c, text).FontSize(t.SM).FontWeight(700).TextColor(col).MinWidth(0).Shrink(1).AccessHidden(true)
		if hover {
			l.Underline()
		}
		a.glyph(c, 12, drawChevron(col, false))
	})
	return row.Clicked()
}

// mark is a drawn glyph and plain words in one color: a line of proof
// ("✓ 50/50 pass"), or what went out ("↗ git push …").
func (a *App) mark(c *ui.Context, draw func(ui.Color) func(*ui.Painter, ui.Rect), text string, col ui.Color) ui.Element {
	return a.markIn(c, draw, col, text, col)
}

// markIn is a mark whose glyph has its own ink: a passed check's ✓ in the
// done ink beside muted words (D76).
func (a *App) markIn(c *ui.Context, draw func(ui.Color) func(*ui.Painter, ui.Rect), glyph ui.Color, text string, col ui.Color) ui.Element {
	t := a.T
	row := ui.Row(c).Gap(t.S1 + 2).AlignItems(ui.Center).MinWidth(0)
	row.Children(func() {
		if draw != nil {
			ui.Box(c).Size(16, 16).Draw(draw(glyph)).Shrink(0)
		}
		uiText(c, text).FontSize(t.SM).TextColor(col).MinWidth(0)
	})
	return row
}

// sameWords reports whether a status line only repeats the title
// (ignoring case, spaces and an ending's punctuation).
func sameWords(detail, title string) bool {
	norm := func(s string) string {
		return strings.ToLower(strings.TrimRight(strings.Join(strings.Fields(s), " "), ".。…"))
	}
	d := norm(detail)
	return d != "" && d == norm(title)
}

// countPebble is a count of what needs the person, on a figure's shoulder
// or beside a back button (D517, ui.md "Shared controls"): a clay pebble in
// the needs-you surface and ink on its ledge, ringed in the ground it sits
// on. The caller places it (Absolute, Top, Right).
func (a *App) countPebble(c *ui.Context, key string, n int, ground ui.Color) ui.Element {
	t := a.T
	return ui.Box(c.Key("pebble:"+key)).MinWidth(19).Height(18).Padding(0, 5).Radius(8).
		Background(t.NeedsYou.Surface).Border(1.5, ground).Shadow(0, 2, 0, 0, t.NeedsYou.Ledge).
		AlignItems(ui.Center).Justify(ui.Center).AccessHidden(true).Children(func() {
		uiText(c, strconv.Itoa(n)).FontSize(11).FontWeight(800).TextColor(t.NeedsYou.Ink)
	})
}

// newDot is something new said that needs nothing (#407, D810; ui.md
// "Shared controls"): a small round dot in the soft ink, never a state's
// colour (the accent is the needs-you dot's), never a number, no glow and no
// motion. Beside a name it stands in the row (ring 0); on a face it is
// ringed in the ground it sits on. The caller places it; the row's label
// says it in words.
func (a *App) newDot(c *ui.Context, key string, size, ring float32, ground ui.Color) ui.Element {
	d := size + 2*ring
	e := ui.Box(c.Key("newdot:"+key)).Size(d, d).Radius(d / 2).Background(a.T.InkSoft).Shrink(0).AccessHidden(true)
	if ring > 0 {
		e.Border(ring, ground)
	}
	return e
}

// needsDoor is a needs-you count as a door (D535, ui.md "Shared controls"):
// its words in the needs-you ink on a small clay pill of the needs-you
// surface, the drawn chevron after them; it sinks into its ledge as it is
// pressed and shows the keyboard's ring. A tap opens the next item.
func (a *App) needsDoor(c *ui.Context, key, words, about string) bool {
	t := a.T
	b := ui.Row(c.Key("door:"+key)).Gap(t.S1).AlignItems(ui.Center).Height(t.ChipSM+6).Padding(0, t.S2, 0, t.S3).
		Radius(t.Pill).Background(t.NeedsYou.Surface).Cursor(ui.CursorPointer).Role(ui.RoleLink).
		Label(spoken(a.L, words, about)).Focusable().Shrink(0)
	ledge := float32(2)
	switch {
	case b.Pressed():
		ledge = 0
		if !c.Preferences().ReduceMotion {
			b.Translate(0, 2)
		}
		b.Background(t.NeedsYou.Surface.Mix(t.NeedsYou.Dot, 0.24))
	case b.Hovered():
		b.Background(t.NeedsYou.Surface.Mix(t.NeedsYou.Dot, 0.14))
	}
	if ledge > 0 {
		b.Shadow(0, ledge, 0, 0, t.NeedsYou.Ledge)
	}
	if b.FocusVisible() {
		b.Border(2, t.Accent)
	}
	b.Children(func() {
		uiText(c, words).FontSize(t.SM).FontWeight(700).TextColor(t.NeedsYou.Ink).SingleLine().AccessHidden(true)
		a.glyph(c, 12, drawChevron(t.NeedsYou.Ink, false))
	})
	return b.Clicked()
}

// pebbleDoor is countPebble as a door (D535): the same pebble with a
// pointer's room round it (4 on each side); under the pointer it lifts a
// point off its ledge, pressed it sinks. The caller places the element and
// reads the bool (pressed). The pebble stays out of the accessibility tree:
// its row says the count and opens the same door from the keyboard.
func (a *App) pebbleDoor(c *ui.Context, key string, n int, ground ui.Color) (ui.Element, bool) {
	hit := ui.Box(c.Key("pdoor:" + key)).Padding(4).Cursor(ui.CursorPointer).AccessHidden(true)
	y := float32(0)
	switch {
	case hit.Pressed():
		y = 1
	case hit.Hovered():
		y = -1
	}
	hit.Children(func() {
		p := a.countPebble(c, key, n, ground)
		if !c.Preferences().ReduceMotion {
			p.Translate(0, p.AnimateTo("lift", y, a.T.Snappy))
		}
	})
	return hit, hit.Clicked()
}

// countDoor is 「n 个待你处理」 in the conversation's bar: the count's own words
// in the needs-you ink, a text button of the bar (the crumbs' tint under
// the pointer), the door to the next item; it says whether it was pressed.
func (a *App) countDoor(c *ui.Context, words string, tint ui.Color) bool {
	t := a.T
	l := uiText(c.Key("who-needs"), words).FontSize(t.XS).FontWeight(700).TextColor(t.NeedsYou.Ink).SingleLine().
		Padding(1, t.S1+2).Radius(t.RadiusXS).Cursor(ui.CursorPointer).Role(ui.RoleLink).
		Label(spoken(a.L, words, a.L.T("door.line.about"))).Focusable()
	if l.Hovered() || l.Pressed() {
		l.Background(tint)
	}
	if l.FocusVisible() {
		l.Border(2, t.Accent)
	}
	return l.Clicked()
}

// lift raises an element a little while hovered: the chip → card motion.
func (a *App) lift(c *ui.Context, e ui.Element, by float32) {
	if c.Preferences().ReduceMotion {
		return
	}
	p := ui.Pose{}
	if e.Hovered() {
		p = ui.Pose{Y: -by}
	}
	e.AnimatePose(p, a.T.Snappy)
}

// ---------- buttons ----------

// The one button family (design/ui.md, Components; D76):
//
//   - primary: the one thing to do. Ink, cream words.
//   - secondary: a choice beside it. Cream with a 1-point inner rim; on a
//     tinted card, white on the card's own ledge color.
//   - accent: the composer's send and the equip. Orange.
//   - text (quiet): words only, a soft ink tint under them on hover and
//     press; in a needs-you card, in its ink.
//   - icon: a square of any of these (iconButton).
//
// Every filled button is clay: it stands on a ledge in a darker shade of
// its fill (3 points; 4 at the large height), with a soft drop under it
// and a 1.5-point highlight along its inner top edge, and sinks into the
// ledge as it is pressed (70 ms). Text buttons, chips and containers are
// flat. Three heights (ControlSM/MD/LG: 36/44/52) with their own radius
// (12/14/18) and type (13/15/16, 700).
type btnKind int

const (
	btnPrimary     btnKind = iota // ink clay button
	btnSecondary                  // cream clay button
	btnText                       // text button
	btnTextPressed                // a quiet text toggle that is on: pressed in (sunken, no ledge)
	btnAccent                     // orange clay button: the composer's send
)

// controlHeight snaps a height to the family's three: small (chrome,
// inline lines), medium (cards, the conversation), large (setup screens,
// the composer's send, the equip).
func (a *App) controlHeight(h float32) float32 {
	t := a.T
	switch {
	case h <= (t.ControlSM+t.ControlMD)/2:
		return t.ControlSM
	case h < (t.ControlMD+t.ControlLG)/2:
		return t.ControlMD
	}
	return t.ControlLG
}

// buttonRadius is the corner radius of a button h tall.
func (a *App) buttonRadius(h float32) float32 {
	t := a.T
	switch a.controlHeight(h) {
	case t.ControlSM:
		return t.ButtonRadius[0]
	case t.ControlMD:
		return t.ButtonRadius[1]
	}
	return t.ButtonRadius[2]
}

// button is a button of the family. It reports a click.
func (a *App) button(c *ui.Context, label string, kind btnKind, height float32, onSurface ui.Color) bool {
	return a.buttonFor(c, label, "", kind, height, onSurface)
}

// textPad is a text button's side padding at control height h: its hover
// fill reaches that far past its words.
func (a *App) textPad(h float32) float32 {
	if a.controlHeight(h) == a.T.ControlSM {
		return a.T.S2 + 2
	}
	return a.T.S3
}

// textRow is a row that starts with text buttons, pulled left by their
// padding so their words line up with the card's text edge (the padding
// is for the hover fill, not for indenting).
func (a *App) textRow(c *ui.Context, h float32) ui.Element {
	return ui.Row(c).MarginStart(-a.textPad(h))
}

// actionRow is a row that starts with a clay button (or a chip): the clay's
// visible face sits on the card's text edge. A clay button's padding is its
// own face, so it is never pulled left; the drop and ledge may overhang, the
// face may not. textRow is for text buttons, whose words are their edge.
func (a *App) actionRow(c *ui.Context) ui.Element {
	return ui.Row(c)
}

// buttonFor is a button whose accessible name says what it acts on ("Go:
// rebase · Fix CI"), so two "Go" buttons on one screen are told apart
// by screen readers and automation; the visible text stays label.
func (a *App) buttonFor(c *ui.Context, label, about string, kind btnKind, height float32, onSurface ui.Color) bool {
	return a.buttonForState(c, label, about, kind, height, onSurface, false)
}

// buttonForState is buttonFor with a disabled state (改好 is not live until the
// words changed): the same clay at half opacity, no tap, still in the tab order
// and spoken as unavailable.
func (a *App) buttonForState(c *ui.Context, label, about string, kind btnKind, height float32, onSurface ui.Color, disabled bool) bool {
	t := a.T
	name := spoken(a.L, label, about)
	h := a.controlHeight(height)
	size, padX := t.MD, t.S5-4 // 15 / 20
	switch h {
	case t.ControlSM:
		size, padX = t.SM, t.S3+2 // 13 / 14
	case t.ControlLG:
		size, padX = t.Bubble, t.S5 // 16 / 24
	}
	if kind == btnText || kind == btnTextPressed {
		padX = a.textPad(h)
	}
	b := ui.Row(c.Key("btn:"+name)).Height(h).Padding(0, padX).Radius(a.buttonRadius(h)).
		Justify(ui.Center).AlignItems(ui.Center).Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(name).Focusable().Shrink(0)
	if disabled {
		b.Disabled(true)
	} else {
		a.askButton(c, b, kind, a.buttonRadius(h)) // D1276: in a question's row only
	}
	fg := a.buttonLook(c, b, kind, h, onSurface)
	b.Children(func() {
		uiText(c, label).FontSize(size).FontWeight(700).TextColor(fg).SingleLine().Shrink(1).MinWidth(0).AccessHidden(about != "")
	})
	return !disabled && b.Clicked()
}

// busyButton is a secondary button at work (D552: 更新中… while the
// update it started runs): the same clay standing on its ledge, the shared
// spinner before its words in the soft ink, no hover, no press, no click.
// The web's Btn with busy.
func (a *App) busyButton(c *ui.Context, label, about string, height float32, onSurface ui.Color) {
	t := a.T
	name := spoken(a.L, label, about)
	h := a.controlHeight(height)
	size, padX := t.MD, t.S5-4
	if h == t.ControlSM {
		size, padX = t.SM, t.S3+2
	}
	p := t.PressSecondary
	p.Offset = 3
	bg := t.Bg
	if st, ok := a.onTint(onSurface); ok {
		bg, p.Color, p.Rim = t.Surface, st.Ledge.Mix(st.Strong, 0.45), ui.Transparent
	}
	b := ui.Row(c.Key("busy:"+name)).Height(h).Padding(0, padX).Gap(t.S2).Radius(a.buttonRadius(h)).
		Justify(ui.Center).AlignItems(ui.Center).Role(ui.RoleButton).Label(name).Shrink(0).Background(bg)
	b.InsetShadow(0, 1.5, 0, 0, p.Hi)
	if p.Rim.A > 0 {
		b.InsetShadow(0, 0, 0, 1, p.Rim)
	}
	b.Shadow(0, t.Drop.Y, t.Drop.Blur, -4, t.Drop.Color)
	b.Shadow(0, p.Offset, 0, 0, p.Color)
	if p.Seam.A > 0 {
		b.Shadow(0, 1, 0, 0, p.Seam)
	}
	b.Children(func() {
		ui.Box(c).Size(12, 12).Shrink(0).Center().AccessHidden(true).Children(func() { ui.Spinner(c).Size(11, 11) })
		uiText(c, label).FontSize(size).FontWeight(700).TextColor(t.InkSoft).SingleLine().Shrink(1).MinWidth(0).AccessHidden(true)
	})
}

// onTint reports whether a surface is a tinted card's (needs you, done,
// didn't work), where a secondary button turns white on the card's ledge.
func (a *App) onTint(s ui.Color) (theme.StateColors, bool) {
	t := a.T
	for _, st := range []theme.StateColors{t.NeedsYou, t.Done, t.Failed, t.Working, t.Waiting} {
		if s == st.Surface {
			return st, true
		}
	}
	return theme.StateColors{}, false
}

// buttonLook styles b as a button of kind on onSurface, h tall: its
// fill, clay depth and hover/press states. It returns the ink for what is
// on it.
func (a *App) buttonLook(c *ui.Context, b ui.Element, kind btnKind, h float32, onSurface ui.Color) ui.Color {
	t := a.T
	hover, down := b.Hovered(), b.Pressed()
	ledge := float32(3)
	if h >= t.ControlLG {
		ledge = 4
	}
	switch kind {
	case btnPrimary:
		p := t.PressPrimary
		p.Offset = ledge
		top, bottom := p.Top, t.Ink
		if hover && !down {
			top, bottom = top.Mix(t.InkSoft, 0.4), bottom.Mix(t.InkSoft, 0.4)
		}
		// A vertical gradient: lighter at the top, ink at the bottom.
		b.Gradient(top, bottom, 180)
		a.press(c, b, p)
		return t.Bg
	case btnAccent:
		bg := t.Accent
		if hover && !down {
			bg = t.Accent.Mix(t.Surface, 0.1)
		}
		b.Background(bg)
		p := t.PressAccent
		p.Offset = ledge
		a.press(c, b, p)
		return t.OnAccent
	case btnSecondary:
		p := t.PressSecondary
		p.Offset = ledge
		bg := t.Bg
		if st, ok := a.onTint(onSurface); ok {
			// On a tinted card the ledge is a deeper shade of the card's own
			// tint, so a white button reads as tall as an ink one (its base
			// would otherwise vanish into the card).
			bg, p.Color, p.Rim = t.Surface, st.Ledge.Mix(st.Strong, 0.45), ui.Transparent
		}
		if hover && !down {
			bg = bg.Mix(t.Surface, 0.6)
		}
		b.Background(bg)
		a.press(c, b, p)
		return t.Ink
	}
	// A toggle that is on: pressed in, no ledge (design/ui.md, "Quiet text").
	if kind == btnTextPressed {
		bg := t.SurfaceSunken
		if hover && !down {
			bg = bg.Mix(t.Surface, 0.3)
		}
		b.Background(bg)
		b.AccessSelected(true)
		fg := t.Ink
		if st, ok := a.onTint(onSurface); ok {
			fg = st.Ink
		}
		return fg
	}
	// Text: no edge until the pointer comes over it.
	fg := t.InkSoft
	if st, ok := a.onTint(onSurface); ok {
		fg = st.Ink
	}
	if hover || down {
		tint := 0.06
		if down {
			tint = 0.11
		}
		b.Background(t.Ink.Alpha(float32(tint)))
	}
	return fg
}

// sink moves a flat control a point down while it is pressed.
func (a *App) sink(c *ui.Context, e ui.Element, down bool) {
	if c.Preferences().ReduceMotion {
		return
	}
	y := float32(0)
	if down {
		y = 1
	}
	e.Translate(0, e.AnimateTo("sink", y, ui.Animation{Duration: a.T.PressDur}))
}

// press gives a button its clay (D76): the highlight along its inner top
// edge and its rim, the ledge under it, and a soft drop; pressed, it
// sinks into the ledge (the ledge goes to 0, the drop tightens). Reduced
// motion keeps the change without the movement.
func (a *App) press(c *ui.Context, e ui.Element, press theme.Press) {
	if press.Offset == 0 {
		return
	}
	t := a.T
	target := float32(0)
	if e.Pressed() || a.pressAll {
		target = 1
	}
	k := target
	if !c.Preferences().ReduceMotion {
		k = e.AnimateTo("press", target, ui.Animation{Duration: t.PressDur})
	}
	y := press.Offset * k
	lerp := func(a, b float32) float32 { return a + (b-a)*k }
	if k > 0 && !c.Preferences().ReduceMotion {
		e.Translate(0, y)
	}
	e.InsetShadow(0, 1.5, 0, 0, press.Hi)
	if press.Rim.A > 0 {
		e.InsetShadow(0, 0, 0, 1, press.Rim)
	}
	// MyGo paints a later shadow over an earlier one (CSS is the other
	// way round): the soft drop first, then the ledge, then the seam (1
	// point, right under the fill); seam and ledge sink to nothing as it
	// is pressed.
	d, dp := t.Drop, t.DropPressed
	if press.Drop.A > 0 {
		d.Color = press.Drop
	}
	e.Shadow(0, lerp(d.Y, dp.Y), lerp(d.Blur, dp.Blur), lerp(-4, 0), d.Color.Mix(dp.Color, k))
	if l := press.Offset - y; l > 0.01 {
		e.Shadow(0, l, 0, 0, press.Color)
		if press.Seam.A > 0 {
			e.Shadow(0, min(1, l), 0, 0, press.Seam)
		}
	}
}

// navButton is a button of the window's chrome (Devices, On hand): a
// secondary button at the small height with a glyph before its word.
// here draws it as the place shown (D262): pressed into the bar, sunken
// with no ledge, its word in ink; a click on it does nothing new.
func (a *App) navButton(c *ui.Context, key, label, name string, glyph func(), here bool) bool {
	t := a.T
	left, right := t.S3, t.S3
	if glyph != nil {
		left = t.S2 - 2 // a glyph sits close to the edge, as in a chip
		if label == "" {
			right = left
		}
	}
	b := ui.Row(c.Key("nav:"+key)).Gap(t.S2).Height(t.ControlSM).Padding(0, right, 0, left).Radius(t.RadiusSM).
		AlignItems(ui.Center).Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(name).Focusable().Shrink(0)
	if label == "" {
		b.Tooltip(name)
	}
	var fg ui.Color
	if here {
		b.Background(t.SurfaceSunken)
		fg = t.Ink
	} else {
		fg = a.buttonLook(c, b, btnSecondary, t.ControlSM, t.Chrome)
	}
	b.Children(func() {
		if glyph != nil {
			glyph()
		}
		if label != "" {
			uiText(c, label).FontSize(t.SM).FontWeight(700).TextColor(fg).SingleLine().AccessHidden(true)
		}
	})
	return b.Clicked() && !here
}

// barFact is something under way said in the window's chrome (D1152): its glyph and a word in the
// muted ink, flat, as tall as the bar's controls. A press goes to where it is told whole.
func (a *App) barFact(c *ui.Context, key, label string, glyph func()) bool {
	t := a.T
	b := ui.Row(c.Key("fact:"+key)).Gap(t.S1+2).Height(t.ControlSM).Padding(0, t.S2).Radius(t.RadiusSM).
		AlignItems(ui.Center).Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label).Focusable().Shrink(0)
	fg := a.buttonLook(c, b, btnText, t.ControlSM, t.Chrome)
	if !b.Hovered() {
		fg = t.InkMuted
	}
	b.Children(func() {
		glyph()
		uiText(c, label).FontSize(t.SM).FontWeight(600).TextColor(fg).SingleLine().AccessHidden(true)
	})
	return b.Clicked()
}

// iconButton is a square button that draws its icon, in one of the
// family's kinds.
func (a *App) iconButton(c *ui.Context, label string, size float32, kind btnKind, draw func(fg ui.Color) func(p *ui.Painter, r ui.Rect)) bool {
	t := a.T
	b := ui.Box(c.Key("icon:"+label)).Size(size, size).Radius(a.buttonRadius(size)).Label(label).
		Role(ui.RoleButton).Cursor(ui.CursorPointer).Focusable().Shrink(0)
	fg := a.buttonLook(c, b, kind, size, t.Surface)
	b.Draw(draw(fg))
	return b.Clicked()
}

// iconButtonTip is iconButton whose tooltip says more than its name (its
// key: D567's 铺满（⌘Return）), kept by key so a toggle that renames itself
// keeps the focus.
func (a *App) iconButtonTip(c *ui.Context, key, label, tip string, size float32, kind btnKind, draw func(fg ui.Color) func(p *ui.Painter, r ui.Rect)) bool {
	t := a.T
	b := ui.Box(c.Key("icon:"+key)).Size(size, size).Radius(a.buttonRadius(size)).Label(label).Tooltip(keycaps.Words(tip)).
		Role(ui.RoleButton).Cursor(ui.CursorPointer).Focusable().Shrink(0)
	fg := a.buttonLook(c, b, kind, size, t.Surface)
	b.Draw(draw(fg))
	return b.Clicked()
}

// poseTile is one pose of a figure card that opens it large
// (D867; the web's IconBtn .pd-pose-btn): the whole cell is the
// button, named by what it does and which state it is, its tooltip the
// action; a zoom-in pointer, a sunken ground on hover with the face lifted
// 2, the face settled again on a press. face draws the figure into its
// square; at reports where that square sat (to grow out of and back into).
func (a *App) poseTile(c *ui.Context, key, label, tip string, h, face float32, draw func(p *ui.Painter, r ui.Rect)) (clicked bool, at ui.Rect) {
	t := a.T
	b := ui.Box(c.Key(key)).Grow(1).Height(h).AlignItems(ui.Center).Justify(ui.End).Padding(0, 0, 2, 0).Radius(t.RadiusSM).
		Role(ui.RoleButton).Label(label).Tooltip(tip).Cursor(ui.CursorZoomIn).Focusable()
	lift := float32(0)
	if b.Hovered() {
		b.Background(t.SurfaceSunken)
		lift = -2
	}
	if b.Pressed() {
		lift = 0
	}
	b.Children(func() {
		f := ui.Box(c.Key("f")).Size(face, face).Shrink(0).AccessHidden(true).Draw(draw)
		f.AnimatePose(ui.Pose{Y: lift}, t.Snappy)
		at = f.Bounds()
	})
	return b.Clicked(), at
}

// ---------- notices ----------

// noticeTone is what a notice is about.
type noticeTone int

const (
	noticeInfo  noticeTone = iota // the app telling or offering something
	noticeDone                    // something good happened
	noticeAlert                   // something held, to look at
)

// notice is the app speaking, never the partner: a slim, quiet strip just
// above the composer, in small type, with a glyph tile at its start and
// small buttons at its end. The partner speaks in large type on the paper
// and in cards; a notice is neither, so it is never mistaken for a
// message. body writes its words; actions its buttons (ControlSM).
func (a *App) notice(c *ui.Context, key string, tone noticeTone, glyph func(), body func(), actions func()) ui.Element {
	t := a.T
	bg := t.SurfaceSunken.Mix(t.Bg, 0.45)
	switch tone {
	case noticeDone:
		bg = t.Done.Surface
	case noticeAlert:
		bg = t.Failed.Surface
	}
	row := ui.Row(c.Key(key)).Gap(t.S3).Wrap().Padding(t.S2, t.S2, t.S2, t.S3).MinHeight(t.ControlSM + 2*t.S2).
		Radius(t.RadiusMD).Background(bg).AlignItems(ui.Center).Role(ui.RoleStatus)
	if tone == noticeAlert {
		row.Role(ui.RoleAlert)
	}
	a.enter(c, row)
	row.Children(func() {
		if glyph != nil {
			glyph()
		}
		ui.Column(c).Grow(1).Basis(240).MinWidth(0).Gap(2).Children(body)
		if actions != nil {
			ui.Row(c).Gap(t.S1).AlignItems(ui.Center).Shrink(0).Children(actions)
		}
	})
	return row
}

// aboveComposer centers what it holds on the conversation's column, just
// above the composer: where notices go.
func (a *App) aboveComposer(c *ui.Context, body func()) { a.aboveComposerAt(c, convWidth, body) }

// aboveComposerAt is aboveComposer on a composer of another measure (the
// opened task's, D493): whatever sits over it shares its edges.
func (a *App) aboveComposerAt(c *ui.Context, measure float32, body func()) {
	t := a.T
	ui.Row(c).Justify(ui.Center).Padding(0, t.S5, t.S2, t.S5).Children(func() {
		ui.Column(c).Grow(1).MaxWidth(measure).MinWidth(0).Children(body)
	})
}

// glyph is a drawn mark at the start of a notice or a row: the glyph
// alone, in its ink, never on a tile (D73).
func (a *App) glyph(c *ui.Context, size float32, draw func(p *ui.Painter, r ui.Rect)) {
	ui.Box(c).Size(size, size).Draw(draw).Shrink(0)
}

// drawPrompt is a terminal's prompt: a chevron and a cursor line.
func drawPrompt(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		m.MoveTo(cx-6, cy-4.5)
		m.LineTo(cx-1.5, cy)
		m.LineTo(cx-6, cy+4.5)
		m.MoveTo(cx+0.5, cy+5)
		m.LineTo(cx+6.5, cy+5)
		p.StrokePath(&m, 2, col)
	}
}

func drawCheck(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		m.MoveTo(cx-5, cy)
		m.LineTo(cx-1.5, cy+3.5)
		m.LineTo(cx+5.5, cy-3.5)
		p.StrokePath(&m, 2.6, col)
	}
}

func drawClock(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		m.Circle(cx, cy, 6.5)
		p.StrokePath(&m, 2, col)
		var h ui.Path
		h.MoveTo(cx, cy-3.5)
		h.LineTo(cx, cy)
		h.LineTo(cx+2.5, cy+1.8)
		p.StrokePath(&h, 2, col)
	}
}

// drawArrow is a forward arrow: something under way.
func drawArrow(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		m.MoveTo(cx-5.5, cy)
		m.LineTo(cx+5.5, cy)
		m.MoveTo(cx+1.5, cy-4)
		m.LineTo(cx+5.5, cy)
		m.LineTo(cx+1.5, cy+4)
		p.StrokePath(&m, 2.2, col)
	}
}

// drawOut is a ↗: something went out.
func drawOut(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		m.MoveTo(cx-4.5, cy+4.5)
		m.LineTo(cx+4.5, cy-4.5)
		m.MoveTo(cx-2, cy-4.5)
		m.LineTo(cx+4.5, cy-4.5)
		m.LineTo(cx+4.5, cy+2)
		p.StrokePath(&m, 2, col)
	}
}

// drawCross is an ×: it didn't work.
func drawCross(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		m.MoveTo(cx-4, cy-4)
		m.LineTo(cx+4, cy+4)
		m.MoveTo(cx+4, cy-4)
		m.LineTo(cx-4, cy+4)
		p.StrokePath(&m, 2.2, col)
	}
}

// drawAsk is a small speech bubble: it is asking you. The calm mark of
// needs you, beside ✓ for what it does on its own.
func drawAsk(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		l, rt, top, bot, k := cx-6, cx+6, cy-5.5, cy+3, float32(3)
		var m ui.Path
		m.MoveTo(l+k, top)
		m.LineTo(rt-k, top)
		m.QuadTo(rt, top, rt, top+k)
		m.LineTo(rt, bot-k)
		m.QuadTo(rt, bot, rt-k, bot)
		m.LineTo(cx-1, bot)
		m.LineTo(cx-4, cy+6.5)
		m.LineTo(cx-3.8, bot)
		m.LineTo(l+k, bot)
		m.QuadTo(l, bot, l, bot-k)
		m.LineTo(l, top+k)
		m.QuadTo(l, top, l+k, top)
		m.Close()
		p.StrokePath(&m, 1.9, col)
	}
}

// drawBang is an !: an alert notice's glyph (a held message), never a
// state's mark.
func drawBang(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		m.MoveTo(cx, cy-5)
		m.LineTo(cx, cy+1.5)
		p.StrokePath(&m, 2.4, col)
		p.Fill(ui.Rect{X: cx - 1.3, Y: cy + 3.5, W: 2.6, H: 2.6}, col, 1.3)
	}
}

// ---------- decisions ----------

// decisionStyle sizes a decision's controls by where it shows.
type decisionStyle struct {
	height   float32  // of the buttons
	quietBg  ui.Color // the light button, on the decision's surface
	question float32  // font size; 0 hides the question
	// after adds controls after Reply… in the same row (Details).
	after func()
	// under is drawn under the row (D482: the default, said once).
	under func()
}

// defaultBelow is the default under an On hand card's or a sheet's row
// (D482), in the needs-you ink; a where ask says its own lines above instead.
func (a *App) defaultBelow(c *ui.Context, d *store.DecisionState) func() {
	if d.Where != nil || d.Cal != nil {
		return nil
	}
	return func() { a.defaultUnder(c, d, a.T.NeedsYou.Ink, a.T.SM, nil) }
}

// decisionButtons builds Go / Hold / Reply… and the reply field, or how
// the decision was resolved.
func (a *App) decisionButtons(c *ui.Context, d *store.DecisionState, st decisionStyle) {
	t := a.T
	if d.Checkout != nil {
		a.checkoutButtons(c, d, st) // D436: 去付款 opens the checkout live; the person pays
		return
	}
	if d.SignIn != nil && d.SignIn.Step != "" {
		a.stepButtons(c, d, st) // D436: a step on the page that's the person's
		return
	}
	if d.SignIn != nil {
		a.signInButtons(c, d, st) // D151: Sign in opens the live view
		return
	}
	if d.DeviceSignIn != nil {
		a.deviceSignInButtons(c, d, st) // D599: Open {service}, the code with Copy, settled by itself
		return
	}

	if d.Phone != nil {
		a.phoneButtons(c, d, st) // D217: a Go for one tap, or the user's turn on the phone
		return
	}
	if d.Pay != nil {
		a.payButtons(c, d, st) // D191: merchant, amount, card, the code
		return
	}
	if d.Fill != nil {
		a.fillButtons(c, d, st)
		return
	}
	if d.Key != nil {
		a.keyButtons(c, d, st) // D233: what and why, the masked field, remember or once
		return
	}
	if d.CopyKey != nil {
		a.copyKeyButtons(c, d, st) // D539: what, from, to, the note; 先不 · 复制
		return
	}
	if d.Handset != nil && d.Handset.Kind == "record" {
		a.handsetRecordButtons(c, d, st) // D280: the person's turn on the phone, to allow a recording
		return
	}
	if d.Form != nil {
		a.formButtons(c, d, st) // D1077: the fields and their Send; sent, the values given
		return
	}
	if d.Resolved != nil || d.Pending != "" {
		msg := a.answeredWords(d)
		ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			a.glyph(c, 16, drawCheck(t.InkMuted))
			uiText(c, msg).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
		})
		a.leftDraft(c, d, st)
		return
	}
	// D403: a reply already written: its first line, 先等等 and 看草稿 (the card in the
	// conversation, where the words are); never Send away from the card.
	if d.Draft != nil && d.FindID != "" {
		if d.Draft.First != "" {
			uiText(c, d.Draft.First).FontSize(t.SM).TextColor(t.InkMuted).SingleLine()
		}
		ui.Row(c.Key("draft-acts:" + d.DecisionID)).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			if a.buttonFor(c, a.L.T("draft.see"), d.Question, btnPrimary, st.height, st.quietBg) {
				a.draftJump = d.FindID
				a.Route = RouteConversation
				a.markRead()
			}
			if a.buttonFor(c, a.L.T("decision.hold"), d.Question, btnSecondary, st.height, st.quietBg) {
				a.Decide(d.DecisionID, "hold", "")
			}
		})
		return
	}
	// D382: put off: when it asks again, and Decide now; back: said once.
	if a.laterAway(c, d, st.quietBg) {
		return
	}
	a.laterBack(c, d)
	a.decideRow(c, d, a.decisionAbout(d), st.height, st.quietBg, st.after, st.under)
}

// decideRow is an ask's one grammar (D482), on every surface a go/hold ask
// stands (the conversation's card, On hand, the opened task, a sheet), as on
// the web (views.tsx DecideRow): the one action that says exactly what happens
// leads; the other ways follow it as quiet text, each meaning one thing (先不用 /
// Not now declines, 回复… / Reply… says something else, 晚点再问我 / Ask me later
// brings it back at a time); then under, the default said once. Reply… opens
// its field in place of the row, with its own 发送 / Send where Go stood and
// 取消 / Cancel (Enter sends, Esc closes): nothing else sends while it is open.
func (a *App) decideRow(c *ui.Context, d *store.DecisionState, about string, height float32, bg ui.Color, after, under func()) {
	// D493: the row and what stands under it keep one step of the scale
	// apart (12; the Go's ledge takes 4 of it), on every surface.
	a.askAnswers(c, d, func() {
		a.handsetNote(c, d) // D1187: what lending the phone means, over its two buttons
		a.decideRowIn(c, d, about, height, bg, after, under, nil)
	})
}

// decideRowLead is decideRow with lead drawn where Go stands (D599: Open
// {service} on a one-time-code sign-in, a page to open, not a Go).
func (a *App) decideRowLead(c *ui.Context, d *store.DecisionState, about string, height float32, bg ui.Color, lead, under func()) {
	a.askAnswers(c, d, func() { a.decideRowIn(c, d, about, height, bg, nil, under, lead) })
}

func (a *App) decideRowIn(c *ui.Context, d *store.DecisionState, about string, height float32, bg ui.Color, after, under, lead func()) {
	t := a.T
	id := d.DecisionID
	var fold askFold
	if a.foldNow.id == id {
		fold = a.foldNow.f
	}
	opens := a.foldNow.open
	a.foldNow.id, a.foldNow.open = "", nil
	goWords, does, offered := a.goOffered(d, fold)
	// D601 (D61 GQ4): said go to this kind twice here: the offer leads, in one line.
	if d.Always != nil && d.Always.Often && !a.replyOpen[id] {
		uiText(c, a.L.T("always.often")).FontSize(t.SM).FontWeight(700).TextColor(t.NeedsYou.Ink).LineHeight(1.45)
	}
	// D1301 (#1054): what Always do this would cover, and what the service doesn't say, before the press.
	if s := a.writeScope(d); s != "" && offered && lead == nil && d.Key == nil && !a.replyOpen[id] && a.standInReady(id) == nil {
		uiText(c.Key("ask-scope"), autospace(s)).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.45)).MinWidth(0)
	}
	// D967: an answer the stand-in has ready is this card's own choice: its words above, 好，就这样 the
	// primary, 改一下 opening the reply with them, 晚点再问我 kept (one set of actions, as the web).
	var sr *protocol.StandInPrepared
	if lead == nil && d.Key == nil && d.Asker == nil && d.Deploys == nil {
		sr = a.standInReady(id)
	}
	// D1227: a question of fact has two equal answers, neither suggested.
	goKind, holdKind := btnPrimary, btnText
	if d.Deploys != nil {
		goKind, holdKind = btnSecondary, btnSecondary
	}
	if a.replyOpen[id] {
		a.replyField(c, d, about, height, bg)
	} else if sr != nil {
		a.standInReadyBlock(c, sr)
		ui.Row(c.Key("decide:" + id)).Gap(t.S1).Wrap().AlignItems(ui.Center).Children(func() {
			if a.buttonFor(c, a.L.T("standin.ready.go"), about, btnPrimary, height, bg) {
				a.giveAnswer(id, "reply", sr.Answer)
			}
			ui.Box(c).Width(t.S2).Shrink(0)
			if a.buttonFor(c, a.L.T("standin.ready.edit"), about, btnText, height, bg) {
				a.replyDraft[id] = sr.Answer
				a.replyOpen[id] = true
				delete(a.laterOpen, id)
			}
			a.laterToggle(c, d, about, height, bg)
		})
	} else {
		named := (lead == nil || d.Form != nil) && d.Key == nil // its Go's own words, not another way in
		first := !offered && named
		if opens == nil {
			opens = func() {
				if a.open == nil {
					a.open = map[string]bool{}
				}
				a.open["ask-whole:"+id] = true
				a.asksAt.turned, a.asksAt.turnedAt = id, a.Now()
				c.Invalidate()
			}
		}
		a.foldNow.go_ = goWords
		if first { // D1292 (2): why there is no Go yet
			uiText(c.Key("ask-first"), autospace(a.L.T("ask.rest.first"))).FontSize(t.SM).FontWeight(600).TextColor(t.Ink).LineHeight(a.leading(1.45)).MinWidth(0)
		}
		if does != "" && named { // D1292 (2): more than the button holds, whole
			uiText(c.Key("ask-does"), autospace(a.L.T("ask.rest.does", does))).FontSize(t.SM).FontWeight(600).TextColor(t.Ink).LineHeight(a.leading(1.45)).MinWidth(0)
		}
		ui.Row(c.Key("decide:" + id)).Gap(t.S1).Wrap().AlignItems(ui.Center).Children(func() {
			if first {
				if a.buttonFor(c, a.L.T("ask.rest.open"), about, btnPrimary, height, bg) {
					opens()
				}
				ui.Box(c).Width(t.S2).Shrink(0)
			} else if lead != nil {
				lead()
				ui.Box(c).Width(t.S2).Shrink(0)
			} else if d.Key == nil && offered {
				// D233: a key card's Go is its own, carrying the key; a plain Go
				// here could only be refused by the home and hide the card.
				if a.buttonFor(c, goWords, about, goKind, height, bg) {
					a.giveAnswer(id, "go", "")
				}
				ui.Box(c).Width(t.S2).Shrink(0)
			}
			// D601: 以后这类直接做 / Always do this, the second choice beside Go
			// (secondary, never the default): Go now and from now on.
			if (d.Always != nil || d.HandFrom != nil) && offered && lead == nil && d.Key == nil {
				if a.buttonFor(c, a.alwaysLabel(d), about, btnSecondary, height, bg) {
					a.DecideAlways(id)
				}
				ui.Box(c).Width(t.S2).Shrink(0)
			}
			// D493: the quiet ways are one group: beside the Go, or under it with the first word at the card's edge.
			quiet := func(draw func()) { draw() }
			if d.Deploys == nil {
				quiet = func(draw func()) {
					pad := a.textPad(height)
					if lead != nil || d.Key == nil && (offered || first) {
						ui.Box(c).Width(pad - t.S1).Shrink(0)
					}
					ui.Row(c.Key("quiet")).Gap(t.S1).Wrap().AlignItems(ui.Center).MinWidth(0).MarginStart(-pad).Children(draw)
				}
			}
			quiet(func() {
				if d.Asker != nil && d.Asker.Other != "" {
					// X1 (D170): the asking agent's second option, answered in its own
					// words (a reply), never Hold.
					if a.buttonFor(c, d.Asker.Other, about, btnText, height, bg) {
						a.giveAnswer(id, "reply", d.Asker.Other)
					}
				} else if a.buttonFor(c, a.holdLabel(d), about, holdKind, height, bg) {
					a.giveAnswer(id, "hold", "")
				}
				if d.Deploys != nil {
					ui.Box(c).Width(t.S2).Shrink(0)
				}
				// D650: the stall ask's third choice: change when it ends, on its page.
				if d.Keep != nil && d.Keep.Ask == "stall" {
					if a.buttonFor(c, a.L.T("keep.ask.changeEnd"), about, btnText, height, bg) {
						a.openKeepEdit(d.Keep.ID, "until")
					}
				}
				// D650: a Keep's own ask (stall, budget) has its own choices; no Reply or Ask me later
				// on it (the page is where the person says more).
				if d.Keep == nil && d.Budget == nil {
					if a.buttonFor(c, a.L.T("decision.reply"), about, btnText, height, bg) {
						a.replyOpen[id] = true
						delete(a.laterOpen, id)
					}
					a.laterToggle(c, d, about, height, bg)
				}
				if after != nil {
					after()
				}
			})
		})
	}
	if d.Asker != nil && d.Asker.Suggests {
		uiText(c, a.L.T("peer.suggests", d.GoLabel)).FontSize(t.XS).FontWeight(700).TextColor(t.NeedsYou.Ink)
	}
	if under != nil {
		under()
	}
	if !a.replyOpen[id] {
		a.laterTimes(c, d, bg)
	}
}

// alwaysLabel (D601) is the second choice's words: 以后直接发 / Always post on
// a review round's card, else 以后这类直接做 / Always do this.
func (a *App) alwaysLabel(d *store.DecisionState) string {
	if d.HandFrom != nil {
		return a.L.T("hand.takeAlways", d.HandFrom.Name) // D837: 以后 {name} 交来的都接
	}
	if d.Always != nil && d.Always.Action == "pr_review" {
		return a.L.T("always.post")
	}
	return a.L.T("always.do")
}

// replyField is an ask's reply, opened from Reply… in place of its row
// (D482, D1184): answerBox, with 取消 / Cancel back to the buttons.
func (a *App) replyField(c *ui.Context, d *store.DecisionState, about string, height float32, bg ui.Color) {
	id := d.DecisionID
	draft := a.replyDraft[id]
	a.answerBox(c, answerOpts{
		key: "reply:" + id, label: a.L.T("decision.reply.placeholder"), about: about, draft: &draft, height: height, bg: bg, autoFocus: true,
		onSend: func(text string) {
			a.giveAnswer(id, "reply", text)
			draft = ""
		},
		onCancel: func() { a.replyOpen[id] = false },
	})
	a.replyDraft[id] = draft
}

// defaultUnder is an ask's default said once under its row (D482): what
// happens if the person doesn't answer, as a sentence; with a small ring of
// the time left when it goes by itself.
func (a *App) defaultUnder(c *ui.Context, d *store.DecisionState, ink ui.Color, size float32, after func()) {
	t := a.T
	line := a.defaultLine(c, d)
	if line == "" && after == nil {
		return
	}
	// D493: at the column's edge (under the Go's own edge), the ring centred
	// on the sentence's first line, so a sentence that wraps hangs under itself.
	ui.Row(c.Key("dflt:" + d.DecisionID)).Gap(t.S2).Wrap().AlignItems(ui.Start).Children(func() {
		if left, ok := a.defaultIn(d); ok && d.DefaultOption == "go" && d.Reversible && d.Where == nil && store.SettlesByDefault(d) {
			frac := float32(1)
			if total := store.ParseTime(d.DefaultAt).Sub(a.decisionTime(d)); total > 0 {
				frac = max(0, float32(left)/float32(total))
			}
			ui.Box(c).Size(16, 16).Shrink(0).Margin(max(0, (size*1.45-16)/2), 0, 0, 0).Draw(drawRing(ink.Alpha(0.45), t.Accent, frac)).AccessHidden(true)
		}
		if line != "" {
			uiText(c, autospace(line)).FontSize(size).TextColor(ink).LineHeight(1.45).MinWidth(0).Shrink(1)
		}
		if after != nil {
			// D584: a quiet button (28 tall, its words centred) sits on the sentence's first line,
			// not 4pt under it: lifted by half the difference of the two heights.
			ui.Row(c.Key("dflt-after")).Margin(min(0, (size*1.45-28)/2), 0, 0, 0).Children(after)
		}
	})
}

// leftDraft (D481): words typed into this card's reply box while it was
// answered somewhere else: kept, and offered as a message to the partner
// quoting the card, never dropped with the box.
func (a *App) leftDraft(c *ui.Context, d *store.DecisionState, st decisionStyle) {
	t := a.T
	draft := strings.TrimSpace(a.replyDraft[d.DecisionID])
	if draft == "" || d.Pending != "" {
		return
	}
	ui.Column(c.Key("left:"+d.DecisionID)).Gap(t.S2).Padding(t.S3, t.S3, t.S3, t.S3).Radius(t.RadiusMD).Background(t.Surface).Children(func() {
		uiText(c, a.L.T("decision.left.line")).FontSize(t.SM).TextColor(t.InkMuted)
		uiText(c, draft).FontSize(t.MD).TextColor(t.Ink).LineHeight(1.5)
		ui.Row(c.Key("left-acts:" + d.DecisionID)).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			ui.Spacer(c)
			if a.buttonFor(c, a.L.T("decision.left.drop"), draft, btnText, st.height, st.quietBg) {
				delete(a.replyDraft, d.DecisionID)
			}
			if a.buttonFor(c, a.L.T("decision.left.send"), draft, btnSecondary, st.height, st.quietBg) {
				delete(a.replyDraft, d.DecisionID)
				a.sendLeftDraft(d, draft)
			}
		})
	})
}

// writeScope is, for a write whose service says nothing of itself (D1301),
// what a tap on Always do this keeps, and what the service left unsaid.
func (a *App) writeScope(d *store.DecisionState) string {
	if d.Always == nil || d.Always.Conn == nil || !d.Always.Conn.Unsaid {
		return ""
	}
	conn := d.Always.Conn
	scope := a.L.T("always.scope.all")
	if conn.At != nil {
		scope = a.L.T("always.scope.here")
		if conn.At.Name != "" {
			scope = a.L.T("always.scope.at", conn.At.Name)
		}
	}
	join := " "
	if a.L.Lang == i18n.ZH {
		join = ""
	}
	return scope + join + a.L.T("standing.write.unsaid", conn.Connection)
}

// holdLabel is Hold's words: 先等等, or what holding means for a where ask
// (等它醒) or the closing card (先不搬) (D157).
func (a *App) holdLabel(d *store.DecisionState) string {
	switch {
	case d.HoldLabel != "":
		return d.HoldLabel // D334: 不理 / Ignore, as the card's code said it
	case d.Where != nil:
		return a.whereAskHold(d.Where)
	case d.Closing != nil:
		return a.L.T("move.closing.hold")
	case d.MemPlugin != nil:
		return a.L.T("memp.card.hold") // D169: 先不装 / Not now
	case d.Trust != nil:
		return a.L.T("peers.trust.hold") // X2: 还是先问我
	case d.Call != nil:
		return a.L.T("call.hold") // D189: 先不打 / Not now
	case d.Cal != nil:
		return a.calHold(d.Cal) // D222: 暂不添加 / 保留日程 …
	case d.Handset != nil && d.Handset.Kind == "setup":
		return a.L.T("handset.setup.hold") // D247: 先不用 / Not now
	case d.Handset != nil && d.Handset.Kind == "record":
		return a.L.T("handset.record.hold") // D280: 不录了 / Skip recording
	case d.Handset != nil:
		return a.L.T("handset.ask.hold") // D238: 不借 / Not now
	}
	return a.L.T("decision.hold")
}

// goLabel is the Go button's words: the action itself when it is a short
// verb ("Rebase"; zh "好，rebase"), else Go / 好: never a sentence (D127).
func (a *App) goLabel(d *store.DecisionState) string {
	if d.Where != nil {
		return a.whereAskGo(d.Where)
	}
	if d.Closing != nil {
		return a.L.T("move.closing.go")
	}
	if d.MemPlugin != nil {
		return a.L.T("memp.card.go")
	}
	if d.Call != nil {
		if d.Call.Kind == "sheet" {
			return a.L.T("call.sheet.done") // D215: 打完了 / Done calling
		}
		if d.Call.Plan != nil && d.Call.Plan.At != "" {
			return a.L.T("call.then") // D208: 到点再打 / Call then (现在就打 sits by the time)
		}
		return a.L.T("call.go") // D189: 打过去 / Call
	}
	if d.Cal != nil {
		return a.calGo(d) // D222: the action itself (添加到日历 / Move it …)
	}
	if d.Asker != nil {
		return d.GoLabel // X1: the asking agent's own option, as it named it
	}
	if d.Sender != nil {
		return d.GoLabel // D334: 答应 / Let it, as the card's code said it
	}
	if d.Src != nil && d.GoLabel != "" {
		return d.GoLabel // D341: 留言 / 留言并关掉 / 停下, as the card's code said it
	}
	if d.Loop != nil && d.Loop.Move != "" && d.GoLabel != "" {
		return d.GoLabel // D429: 换到醒着的电脑上跑 / Run it on an awake computer, whole
	}
	if d.Setting != nil && d.GoLabel != "" {
		return d.GoLabel // D815: 打开 Agent 通信 / Turn on Agent messaging, whole
	}
	if (d.Finish != nil || d.Deploys != nil) && d.GoLabel != "" {
		return d.GoLabel // D1227: 以后不用问我 / Don't ask me again, whole
	}
	if d.Handover != nil && d.GoLabel != "" {
		return d.GoLabel // D809: 等你在那边退出就接上 / Pick it up when you close it there, whole
	}
	if d.Computer != nil && d.Computer.Kind == "user" {
		return a.L.T("computeruse.user.done") // D235: their own turn in an app: 好了 / Done
	}
	if d.Handset != nil && d.Handset.Kind == "setup" {
		return a.L.T("handset.setup.go") // D247: 去打开 / Turn it on (the guide opens on that phone)
	}
	if d.Handset != nil {
		return a.L.T("handset.ask.go") // D238: 借给它 / Lend it
	}
	if d.Stalled != nil && d.GoLabel != "" {
		return d.GoLabel // D1164: 换 {agent} 接着做 / Hand it to {agent}, whole
	}
	if d.HandFrom != nil && d.GoLabel != "" {
		return d.GoLabel // D837: 接下 / Take it, whole
	}
	if d.Phone != nil && d.Phone.Kind == "user" && d.Phone.On != nil {
		return a.L.T("handset.user.done") // D238: their own step on their own phone: 好了 / Done
	}
	if d.Form != nil && d.GoLabel != "" {
		return d.GoLabel // D1077: its send, as the card named it
	}
	return a.shortGo(d.GoLabel)
}

// defaultLine says what happens if the user doesn't answer.
func (a *App) defaultLine(c *ui.Context, d *store.DecisionState) string {
	if d.Call != nil || d.Cal != nil || d.Draft != nil || d.Form != nil {
		return "" // D1077: a form waits for its Send; D189 (4), D222: it waits for the owner; no default, no countdown (D403: a drafted reply waits in its card)
	}
	if d.Handset != nil && d.Handset.Kind == "record" {
		return a.handsetRecordLeft(c, d) // D280: how long Android's prompt on the phone still waits
	}
	if d.Asker != nil {
		return a.L.T("peer.default") // silence never answers for the user (D164)
	}
	if d.Saying != nil {
		return a.L.T("decision.saying.default") // D379: nothing waits on it; unanswered, it still goes by their words
	}
	a.standInAsk() // D967 phase 2: which open cards wait on the stand-in's undoable default
	if _, ok := a.S.StandInDefaults[d.DecisionID]; ok {
		// D967 phase 2: the stand-in's undoable default goes unanswered; when the person is away it
		// says when (the core sets goesAt only then).
		if p := a.standInDefaultOf(d.DecisionID); p != nil {
			if at := store.ParseTime(p.Default.GoesAt); !at.IsZero() {
				return a.L.T("standin.default.foot.in", strconv.Itoa(max(1, int(math.Ceil(at.Sub(a.Now()).Minutes())))))
			}
		}
		return a.L.T("standin.default.foot")
	}
	if d.Deploys != nil {
		return a.L.T("decision.deploys.open") // D1227: a question of fact, with nothing to do or not do
	}
	if !d.Reversible {
		return a.L.T("decision.no_default") // never claim it can be undone
	}
	if d.Keep != nil && d.Keep.Ask == "cap" {
		return a.L.T("keep.ask.capDefault") // D1252
	}
	if d.DefaultOption != "go" {
		return a.L.T("decision.default.hold")
	}
	// D984: findings still open, or a Go that reaches other people unread: the home never applies
	// it, so the card says it waits for the person (the words a new home's held card has) rather
	// than count down to nothing.
	if !store.SettlesByDefault(d) {
		return a.L.T("decision.default.hold")
	}
	left, ok := a.defaultIn(d)
	if !ok {
		return a.L.T("decision.default.hold")
	}
	if left <= 0 {
		return a.L.T("decision.default.due")
	}
	// Tick each second under a minute, else each minute.
	if left < time.Minute {
		c.After(time.Second)
	} else {
		c.After(left % time.Minute)
	}
	// D493: the sentence quotes the Go button exactly as it reads (按「好，30
	// 分钟后再试」办 / go with "Try again in 30 minutes"), never splices the
	// model's label in as a verb ("29 分钟后我就 30 分钟后再试"); a Go that
	// names no action (好 / Go) has nothing to quote: 我就接着做 / I'll go ahead.
	// D315: only its own end mark goes ("等你登录后继续。，").
	label := strings.TrimRight(strings.TrimSpace(a.goLabel(d)), "。．.！!；;，,")
	if label == "" || label == a.L.T("decision.go") {
		return a.L.T("decision.default.goon", a.duration(left+time.Second*59/60))
	}
	return a.L.T("decision.default.go", a.duration(left+time.Second*59/60), label)
}

// decisionAbout names what a decision is about, for its buttons'
// accessible names: its task's title, else the question's start.
func (a *App) decisionAbout(d *store.DecisionState) string {
	if t := a.S.Task(d.TaskID); t != nil && t.Title() != "" {
		return t.Title()
	}
	if d.Cal != nil {
		return a.calAsk(d.Cal) // D642: a reader hears the short ask, never the title again
	}
	if d.Keep != nil && d.Keep.Title != "" {
		return d.Keep.Title // #379: a Keep's own ask is about that Keep
	}
	q := []rune(plainWords(d.Question))
	if len(q) > 40 {
		return string(q[:40]) + "…"
	}
	return string(q)
}

// ---------- the one row hover (D529) ----------

// rowGround is what a row or card stands on, for its hover (D529): the
// neutral clay card, a neutral card on a tinted ledge (a sheet in 等你), or
// a card tinted in a state's own surface.
type rowGround struct {
	tint *theme.StateColors // nil: neutral
	own  bool               // the row's own fill is the tint's surface
	page bool               // a row lying flat on the page's paper, no card under it
	well bool               // D592: a sunken well that opens (a Keep's 你的原话)
	// D1166: the row runs edge to edge in its card, so the fill is a slab laid in it (rowSlab), y
	// and x in from the row's sides.
	across bool
	y, x   float32
}

// slabOut is how far a row's slab stands out from the row's words, on every side (D1166).
const slabOut = 8

// in says the row runs edge to edge in its card, with these paddings (D1166): it has no corners of
// its own, so its hover is the slab, slabOut out from its words, never the whole square row.
func (g rowGround) in(padY, padX float32) rowGround {
	g.across, g.y, g.x = true, max(2, padY-slabOut), padX-slabOut
	return g
}

// rowSlab fills a rounded slab inside el, y and x in from its sides, under what it holds (D1166):
// the one shape of a tint on a row that runs edge to edge. Its corners are the medium radius,
// the small one on a low row.
func (a *App) rowSlab(el ui.Element, y, x float32, col ui.Color) {
	md, sm := a.T.RadiusMD, a.T.RadiusSM
	el.Draw(func(p *ui.Painter, r ui.Rect) {
		s := ui.Rect{X: r.X + x, Y: r.Y + y, W: r.W - 2*x, H: r.H - 2*y}
		rad := md
		if s.H < 44 {
			rad = sm
		}
		p.Fill(s, col, rad)
	})
}

func groundWell() rowGround { return rowGround{well: true} }

func groundNeutral() rowGround                    { return rowGround{} }
func groundPage() rowGround                       { return rowGround{page: true} }
func groundLedge(s *theme.StateColors) rowGround  { return rowGround{tint: s} }
func groundTinted(s *theme.StateColors) rowGround { return rowGround{tint: s, own: true} }

// rowHoverFill is the fill a hovered row takes on its ground: a neutral
// card warms toward SurfaceSunken (light) or lifts toward SurfaceRaised
// (dark, where sunken is the darker); a card on a tinted ledge warms within
// that tint; a tinted card deepens a little within its own. Never grey.
func (a *App) rowHoverFill(g rowGround) (rest, hover ui.Color) {
	t := a.T
	switch {
	case g.page:
		return t.Bg, t.Sunken // the paper warms to its sunken tint
	case g.well:
		return t.SurfaceSunken, t.SurfaceSunken.Mix(t.LineSoft, 0.5) // the well deepens within itself
	case g.tint != nil && g.own:
		return g.tint.Surface, g.tint.Surface.Mix(g.tint.Ledge, 0.28)
	case g.tint != nil && t.Dark:
		return t.Surface, t.Surface.Mix(g.tint.Surface, 0.45)
	case g.tint != nil:
		return t.Surface, t.Surface.Mix(g.tint.Surface, 0.5)
	case t.Dark:
		return t.Surface, t.Surface.Mix(t.SurfaceRaised, 0.9)
	}
	return t.Surface, t.Surface.Mix(t.SurfaceSunken, 0.55)
}

// rowPressFill is a pressed row's fill: a step deeper within the same
// ground (sunk, in dark too).
func (a *App) rowPressFill(g rowGround) ui.Color {
	t := a.T
	switch {
	case g.page:
		return t.Sunken.Mix(t.SurfaceSunken, 0.6)
	case g.well:
		return t.SurfaceSunken.Mix(t.LineSoft, 0.8)
	case g.tint != nil && g.own:
		return g.tint.Surface.Mix(g.tint.Ledge, 0.5)
	case g.tint != nil:
		return t.Surface.Mix(g.tint.Surface, 0.8)
	}
	return t.Surface.Mix(t.SurfaceSunken, 0.9)
}

// rowHover is the one row hover (D529), for every row and card a pointer
// can open: the fill cross-fades to rowHoverFill over Hover (140 ms; at
// once under reduced motion) and nothing else changes: no size, no line
// break, no position. on adds a reason of the caller's to show it (the
// keys on it, its menu open). Its corners are always round (D1166): the row's
// own Radius, or, for a row that runs edge to edge in its card, the slab its
// ground names (rowGround.in). It says whether the row is revealed (pointed
// at, the keyboard focus inside it, or on), for revealSlot.
func (a *App) rowHover(c *ui.Context, row ui.Element, g rowGround, on bool) bool {
	revealed := on || row.Hovered() || row.FocusWithin()
	rest, hover := a.rowHoverFill(g)
	k := float32(0)
	if revealed {
		k = 1
	}
	if !c.Preferences().ReduceMotion {
		k = row.AnimateTo("hover", k, a.T.Hover)
	}
	fill := func(col ui.Color) {
		if g.across {
			a.rowSlab(row, g.y, g.x, col)
			return
		}
		row.Background(col)
	}
	switch {
	case row.Pressed():
		fill(a.rowPressFill(g))
	case k >= 0.999:
		fill(hover)
	case k > 0.001:
		fill(rest.Mix(hover, k))
	case g.own:
		row.Background(rest)
	}
	return revealed
}

// cardLift is a free-standing card's hover (Past tasks; D76, D529): it
// lifts by its shadow alone (the drop opens, the ledge deepens), never by
// moving, over Hover; at once under reduced motion. It returns how far.
func (a *App) cardLift(c *ui.Context, card ui.Element, on bool) float32 {
	k := float32(0)
	if on {
		k = 1
	}
	if !c.Preferences().ReduceMotion {
		k = card.AnimateTo("lift", k, a.T.Hover)
	}
	return k
}

// revealSlot holds a row's hover-revealed controls (×, ⋯, Pause; D529).
// They are always built, so their room is kept and the keyboard reaches
// them (Tab into the row reveals them, as hover does); they cross-fade in
// over Hover and never push anything. A row that already shows actions
// puts its slot in that same action group.
func (a *App) revealSlot(c *ui.Context, key string, on bool, build func()) ui.Element {
	slot := ui.Row(c.Key(key)).Gap(2).AlignItems(ui.Center).Shrink(0)
	k := float32(0)
	if on {
		k = 1
	}
	if !c.Preferences().ReduceMotion {
		k = slot.AnimateTo("reveal", k, a.T.Hover)
	}
	slot.Opacity(k).Children(build)
	return slot
}

// leadMark is a drawn glyph beside a row's words (a find field's lens, a chip's ×): drawn in its
// size box, the blank inset either side of its ink cut from the box, so the row's gap beside it
// runs from the ink as the eye measures it. inset is the glyph's own (lensInset, lookInset,
// 5-crossSmallReach); a row that keeps the ink where its whole box stood pads by inset more.
func leadMark(c *ui.Context, size, inset float32, draw func(p *ui.Painter, r ui.Rect)) {
	ui.Box(c).Size(size-2*inset, size).Shrink(0).AccessHidden(true).Draw(func(p *ui.Painter, r ui.Rect) {
		draw(p, ui.Rect{X: r.X - inset, Y: r.Y, W: size, H: size})
	})
}

// inkBelowLineMiddle is how far a line of words of size fs sits its ink below the middle of its
// line box, about an eighteenth of the size. Measured on the app's fonts at 15, 17 and 18
// (findalign_test.go): ideographs' ink middles 1.0 to 1.5 below it (找设置, 免打扰), Latin's from
// 0.25 above (capitals only) to 1.0 below (with descenders); the share sits each within 1 of the
// glyph. The line box runs from the font's ascent (14.5 at 15, room above the capitals and the
// ideographs) to its descent (3.2), and MyGo's TextInput centres that box in the height it gets
// (layoutInput), so beside a glyph centred on the row the words read low.
func inkBelowLineMiddle(fs float32) float32 { return fs / 18 }

// glyphInput is the words of a field a drawn glyph leads (the find fields), at size fs: MyGo's
// TextInputBase, without TextInput's own padding (10 each side, which stood between the glyph and
// the words), background and border (the track has them); as tall as the track so a click anywhere
// on it lands; its line lifted by inkBelowLineMiddle so the words' ink is centred on the row as the
// glyph's is (a bottom margin of twice the lift moves the stretched box up by it).
func glyphInput(key *ui.Context, v *string, label string, fs float32) ui.Element {
	return ui.TextInputBase(key, v).Placeholder(label).Label(label).FontSize(fs).Grow(1).MinWidth(0).
		AlignSelf(ui.Stretch).MarginBottom(2 * inkBelowLineMiddle(fs))
}

// stepNumber is a step's number in a short numbered sequence: a sunken disc
// with the number (the lend sheet's three steps; D518 a sign-in's two).
func (a *App) stepNumber(c *ui.Context, n int) {
	t := a.T
	ui.Row(c).Size(26, 26).Shrink(0).Radius(13).Background(t.Sunken).Justify(ui.Center).AlignItems(ui.Center).AccessHidden(true).Children(func() {
		uiText(c, strconv.Itoa(n)).FontSize(t.SM).FontWeight(800).TextColor(t.InkSoft)
	})
}

// findBox is the shared find field (D663; the web's FindField): the sunken track with a drawn lens,
// the words, and a drawn clear × once there are words; 40 tall, the one accent ring while typing.
// 找设置 / Find a setting wears it at the top of Settings' rail. submit runs on Return.
func (a *App) findBox(c *ui.Context, key, label string, v *string, submit func()) ui.Element {
	t := a.T
	var in ui.Element
	// The lens's ink t.S2 from the words' (leadMark, glyphInput), where it stood in its 16 box.
	track := ui.Row(c.Key("findbox:"+key)).Height(40).Gap(t.S2).Padding(0, t.S1, 0, t.S3+2+lensInset(16)).AlignItems(ui.Center).
		Radius(t.RadiusSM).Background(t.Sunken)
	track.Children(func() {
		leadMark(c, 16, lensInset(16), drawLens(t.InkMuted))
		in = glyphInput(c.Key("findbox-in:"+key), v, label, t.MD)
		if submit != nil {
			in.OnSubmit(submit)
		}
		if *v != "" {
			x := ui.Box(c.Key("findbox-clear:"+key)).Size(28, 28).Radius(14).Shrink(0).Cursor(ui.CursorPointer).
				Role(ui.RoleButton).Label(a.L.T("setfind.clear")).Focusable()
			col := t.InkMuted
			if x.Hovered() {
				x.Background(t.Line)
				col = t.Ink
			}
			x.Draw(drawCross(col))
			if x.Clicked() {
				*v = ""
				in.Focus()
			}
		}
	})
	// A hairline at rest, so the track reads on a dark rail too; the accent ring while typing.
	if in.Focused() {
		track.Border(2, t.Accent)
	} else {
		track.Border(1, t.Line)
	}
	return in
}

// findOpener wears findBox's look (the sunken track, the drawn lens, the words in the placeholder
// ink, 40 tall, a hairline at rest) with its key at the right, and opens a find that lives
// elsewhere: the sidebar's 找什么都行 opens Find anything (⌘K; D966). It reports a press.
func (a *App) findOpener(c *ui.Context, key, label, keys string) bool {
	t := a.T
	track := ui.Row(c.Key("findopen:"+key)).Height(40).Gap(t.S2).Padding(0, t.S2, 0, t.S3+2+lensInset(16)).AlignItems(ui.Center).
		Radius(t.RadiusSM).Background(t.Sunken).Border(1, t.Line).Cursor(ui.CursorText).Role(ui.RoleButton).Label(label + " (" + keycaps.Hint(keys) + ")").Focusable()
	if track.Hovered() {
		track.Border(1, t.Line2)
	}
	track.Children(func() {
		leadMark(c, 16, lensInset(16), drawLens(t.InkMuted))
		uiText(c, label).FontSize(t.MD).TextColor(t.InkMuted).SingleLine().Grow(1).MinWidth(0).AccessHidden(true)
		ui.Box(c.Key("keys")).Shrink(0).AccessHidden(true).Children(func() { a.keycap(c, "fo:"+key, keys) })
	})
	return track.Clicked()
}

// setupStep is one live step of a setup checklist (D664: Nowledge Mem's setup; the web's
// SetupStep). Its mark on the step number's sunken disc says how it stands: the number while it is
// next (ringed in the accent) or later (muted), a drawn check on the done tint, the shared spinner
// while it runs or is looked at again, a drawn cross on the failed tint. Its title, one line, then
// the next step's one action (aside) under the words. state says it in words for VoiceOver.
func (a *App) setupStep(c *ui.Context, n int, look, title, line, state string, aside func()) {
	a.setupStepTail(c, n, look, title, line, nil, state, aside)
}

// setupStepTail is setupStep with words that end its line (a quiet link: the waiting sign-in's
// 去注册 ›, D870), on the line itself where it fits, as on the web.
func (a *App) setupStepTail(c *ui.Context, n int, look, title, line string, tail func(), state string, aside func()) {
	t := a.T
	ui.Row(c.Key("setup-step:" + strconv.Itoa(n))).Gap(t.S3).AlignItems(ui.Start).Label(state + " " + title).Children(func() {
		ui.Row(c).Width(40).Shrink(0).Justify(ui.Center).Padding(1, 0, 0, 0).Children(func() {
			disc := ui.Row(c).Size(26, 26).Radius(13).Justify(ui.Center).AlignItems(ui.Center).AccessHidden(true)
			switch look {
			case "done":
				disc.Background(t.Done.Surface).Shadow(0, 2, 0, 0, t.Done.Ledge)
			case "failed":
				disc.Background(t.Failed.Surface).Shadow(0, 2, 0, 0, t.Failed.Ledge)
			case "now":
				disc.Background(t.Surface).InsetShadow(0, 0, 0, 1.5, t.Accent).Shadow(0, 2, 0, 0, t.Line2)
			case "later":
				disc.Background(t.Sunken)
			default:
				disc.Background(t.Sunken).Shadow(0, 2, 0, 0, t.Line2)
			}
			disc.Children(func() {
				switch look {
				case "done":
					a.glyph(c, 14, drawCheck(t.Done.Ink))
				case "failed":
					a.glyph(c, 12, drawCross(t.Failed.Ink))
				case "busy":
					ui.Box(c).Size(12, 12).Center().Children(func() { ui.Spinner(c).Size(11, 11) })
				default:
					col := t.Ink
					if look == "later" {
						col = t.InkMuted
					}
					uiText(c, strconv.Itoa(n)).FontSize(t.SM).FontWeight(800).TextColor(col).LineHeight(1)
				}
			})
		})
		ui.Column(c).Grow(1).Basis(0).MinWidth(0).Gap(t.S2).Children(func() {
			col := t.Ink
			if look == "later" {
				col = t.InkMuted
			}
			// The title and its line read as one, as a row's do (gap 2); the action stands apart.
			ui.Column(c).Gap(2).MinWidth(0).Children(func() {
				uiText(c, keepClauses(title)).FontSize(t.MD).FontWeight(600).LineHeight(a.leading(1.5)).TextColor(col)
				switch {
				case line != "" && tail != nil:
					ui.Row(c.Key("step-line")).Gap(t.S1).AlignItems(ui.Center).Wrap().Children(func() {
						uiText(c, keepClauses(line)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
						tail()
					})
				case line != "":
					uiText(c, keepClauses(line)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
				case tail != nil:
					tail()
				}
			})
			if aside != nil {
				aside()
			}
		})
	})
}

// lineField is the shared one-line field (D536; the web's Field): the
// control height, as wide as its column allows up to 420, a hairline that
// becomes the one accent ring while typing in it. strong: a name, bolder.
func (a *App) lineField(c *ui.Context, key, label string, v *string, placeholder string, strong bool, submit func()) ui.Element {
	return a.lineFieldW(c, key, label, v, placeholder, strong, 420, submit)
}

// lineFieldW is lineField at a width: 0 takes the rest of its row (a quote's
// note beside its number, D737).
func (a *App) lineFieldW(c *ui.Context, key, label string, v *string, placeholder string, strong bool, width float32, submit func()) ui.Element {
	t := a.T
	in := ui.TextInput(c.Key("input:"+key), v).Placeholder(placeholder).Label(label).
		FontSize(t.MD).Height(t.ControlMD).Padding(0, t.S3).Radius(t.RadiusSM).Background(t.Surface).
		MaxWidthPercent(100)
	if width > 0 {
		in.Width(width)
	} else {
		in.Grow(1).MinWidth(0)
	}
	if strong {
		in.FontWeight(700)
	}
	if in.Focused() {
		in.Border(2, t.Accent)
	} else {
		in.Border(1, t.Line2)
	}
	if submit != nil {
		in.OnSubmit(submit)
	}
	return in
}

// wordsWell is the shared multi-line words box (D840; the web's TextBox):
// a sunken well from `min` to `max` lines, a hairline that becomes the one
// accent ring while typing in it. Its label is spoken (D536's field); the
// caller draws the visible label above it.
func (a *App) wordsWell(c *ui.Context, key, label string, v *string, placeholder string, min, max int) ui.Element {
	t := a.T
	in := ui.TextArea(c.Key("words:"+key), v).Lines(min, max).Placeholder(placeholder).Label(label).
		FontSize(t.MD).LineHeight(a.leading(1.5)).Padding(t.S2+2, t.S3).Radius(t.RadiusSM).Background(t.Sunken).Border(1, t.LineSoft)
	if in.Focused() {
		in.Border(2, t.Accent)
	}
	return in
}

// codeWell is lines of code to type in, in the code's own type and with no
// ground of its own (D1285; the web's TextBox with code): what holds it has the ring.
func (a *App) codeWell(c *ui.Context, key, label string, v *string, placeholder string) ui.Element {
	t := a.T
	return ui.TextArea(c.Key("code:"+key), v).Lines(1, 16).MinHeight(0).Placeholder(placeholder).Label(label).
		Font(t.Mono).FontSize(t.MonoSM).LineHeight(a.leading(1.55)).Padding(t.S1, 0).
		Border(0, t.Surface).Background(t.Surface).FocusRing(false).FontFeatures("liga=0", "calt=0")
}

// codeLines are lines of code said in a card, whole.
func (a *App) codeLines(c *ui.Context, key, text string) {
	t := a.T
	uiText(c.Key("code:"+key), text).Font(t.Mono).FontSize(t.MonoSM).LineHeight(a.leading(1.55)).TextColor(t.Ink).FontFeatures("liga=0", "calt=0").
		Padding(t.S1+2, t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).FillWidth().MinWidth(0).Selectable()
}

// pageLine is one line of a page the person keeps (说好的 / What we agreed; the web's PageLine): plain
// words that are a button, for what changes them stands in their place. It says whether it was pressed.
func (a *App) pageLine(c *ui.Context, key, text, about string) bool {
	t := a.T
	row := ui.Row(c.Key("pl:"+key)).Grow(1).Shrink(1).Basis(0).MinWidth(0).MinHeight(36).AlignItems(ui.Center).Padding(6, t.S4).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(spoken(a.L, text, about)).Focusable()
	a.rowHover(c, row, groundNeutral().in(6, t.S4), false)
	row.Children(func() {
		uiText(c, text).FontSize(t.MD).TextColor(t.Ink).LineHeight(a.leading(1.55)).MinWidth(0).AccessHidden(true)
	})
	return row.Clicked()
}

// ---------- the ask cards' kind marks (D642) ----------

// kindMark is one drawn mark per kind of Go card: the same 20-grid family as Done for you's
// pictures (D314), in one ink. The calendar's own mark is dateLeaf, because a date is the thing.
func (a *App) kindMark(c *ui.Context, kind string, size float32, col ui.Color) {
	if kind == "" {
		return
	}
	a.glyph(c, size, drawAskKind(kind, col))
}

// dateLeaf is a calendar entry's date: the month on a band, the day large, the weekday under it. It is
// a small clay tile standing on its own 2-pt base; the calendar's own colour is the band's dot, never
// a bar. done: a drawn check; cancel: the day struck quietly; failed: a cross.
func (a *App) dateLeaf(c *ui.Context, month, day, weekday string, color ui.Color, state string) {
	t := a.T
	dim := t.InkMuted
	leaf := ui.Column(c.Key("cal-leaf")).Width(56).Shrink(0).Radius(t.RadiusSM).Background(t.SurfaceRaised).
		Shadow(0, 2, 0, 0, t.Line).Clip().AccessHidden(true)
	leaf.Children(func() {
		ui.Row(c.Key("band")).Height(17).Padding(0, 5).AlignItems(ui.Center).Gap(4).Background(t.SurfaceRaised.Mix(color, 0.14)).Children(func() {
			uiText(c, month).FontSize(t.XS - 1).FontWeight(700).TextColor(t.InkMuted).SingleLine()
			ui.Box(c.Key("dot")).Size(5, 5).Radius(2.5).Shrink(0).Background(color)
		})
		ui.Column(c.Key("num")).AlignItems(ui.Center).Padding(2, 0, 3, 0).Gap(0).Children(func() {
			d := uiText(c, day).FontSize(t.XL).FontWeight(800).TextColor(t.Ink).LineHeight(1.15)
			if state == "cancel" {
				d.TextColor(dim)
			}
			uiText(c, weekday).FontSize(t.XS - 1).TextColor(t.InkMuted).LineHeight(1.3)
		})
	})
	if state == "done" || state == "failed" || state == "cancel" {
		leaf.Draw(func(p *ui.Painter, r ui.Rect) {
			if state == "cancel" {
				// The quiet strike: one fine diagonal across the day, inset from the leaf's edges and
				// clipped to the tile below its month band (never through the band or the rounded corners).
				p.Clip(ui.Rect{X: r.X + 2, Y: r.Y + 17, W: r.W - 4, H: r.H - 19}, t.RadiusSM-2, func() {
					var m ui.Path
					m.MoveTo(r.X+14, r.Y+24)
					m.LineTo(r.X+38, r.Y+50)
					p.StrokePath(&m, 1.5, t.InkMuted.Alpha(0.55))
				})
				return
			}
			disc, ink := t.Done.Surface, t.Done.Ink
			if state == "failed" {
				disc, ink = t.Failed.Surface, t.Failed.Ink
			}
			bx, by := r.X+r.W-13, r.Y+r.H-13
			p.Fill(ui.Rect{X: bx, Y: by, W: 12, H: 12}, disc, 6)
			if state == "done" {
				drawCheck(ink)(p, ui.Rect{X: bx + 2, Y: by + 2, W: 8, H: 8})
			} else {
				drawCross(ink)(p, ui.Rect{X: bx + 2.5, Y: by + 2.5, W: 7, H: 7})
			}
		})
	}
}

// ---------- D662: the dense table's row and the selection's bar ----------

// tableRowH is one row of the dense table (列表 / List, D662; D702: 40, room to read
// a title and its last step beside each other, still dense enough for forty tasks).
const tableRowH = 40

// rowAt is where a table row stands: the keys on it, and whether it is at the sheet's rounded top
// or foot. holds: a button of its own stands in it, so the row is a link to assistive tech (what
// is inside a button is hidden from it).
type rowAt struct{ on, first, last, holds bool }

// tableSheet is the rounded sheet a table's rows lie on (D662).
func (a *App) tableSheet(c *ui.Context, key, label string, rows func()) {
	t := a.T
	ui.Column(c.Key(key)).Radius(t.RadiusMD).Background(t.Surface).Border(1, t.LineSoft).Clip().Label(label).Children(rows)
}

// tableRule is the hairline above a table row.
func (a *App) tableRule(c *ui.Context, key string) {
	ui.Box(c.Key("rule:" + key)).Height(1).Background(a.T.LineSoft).Shrink(0)
}

// tableRow is one row of the dense table (D662, private research, 2026-11-27 §3.5; D702: 40
// tall, the cells side by side, the keys' row outlined in the accent, a
// picked row in its own tint, the one row hover (D529) otherwise. The
// whole row is one press; it reports the press and the modifiers held, so
// ⌘-click and ⇧-click can pick (the caller decides). It holds cells, not a
// meaning: the columns belong to the list. The web's TableRow.
func (a *App) tableRow(c *ui.Context, key, label string, at rowAt, sel bool, cells func(), menus ...func(m *ui.Menu)) (bool, ui.Modifiers) {
	t := a.T
	role := ui.RoleButton
	if at.holds {
		role = ui.RoleLink
	}
	row := ui.Row(c.Key("tr:"+key)).Height(tableRowH).Shrink(0).Gap(t.S3).Padding(0, t.S4).AlignItems(ui.Center).MinWidth(0).
		Cursor(ui.CursorPointer).Role(role).Label(label).AccessSelected(sel).Focusable()
	if sel {
		row.Background(t.Accent.Alpha(0.12))
	} else {
		a.rowHover(c, row, groundNeutral().in(0, t.S4), false)
	}
	// D1099: at the sheet's end the row takes the sheet's own corners, so the outline runs whole
	// round them; square, the sheet cut its corners off.
	top, foot := float32(0), float32(0)
	if at.first {
		top = t.RadiusMD - 1 // inside the sheet's 1 pt line
	}
	if at.last {
		foot = t.RadiusMD - 1
	}
	row.Radius(top, top, foot, foot)
	if at.on {
		row.InsetShadow(0, 0, 0, 2, t.Accent) // outlined inside: nothing in the row moves
	}
	if len(menus) > 0 && menus[0] != nil {
		a.contextMenu(c, row, menus[0])
	}
	row.Children(cells)
	return row.Clicked(), row.ClickModifiers()
}

// selectionBar is the bar a selection raises at the list's foot (D662):
// its count, the actions (or the one ask) the caller draws, and 取消选择 /
// Deselect at the far end. A floating clay sheet, so the rows scroll under
// it. It says whether Deselect was pressed. The web's SelectionBar.
func (a *App) selectionBar(c *ui.Context, label, clearLabel string, body func()) bool {
	t := a.T
	cleared := false
	ui.Row(c.Key("selbar")).Gap(t.S2).Padding(t.S2, t.S3).AlignItems(ui.Center).Wrap().MinWidth(0).
		Radius(t.RadiusMD).Background(t.Surface).Border(1, t.Line).Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color).
		Role(ui.RoleToolbar).Label(label).Children(func() {
		uiText(c.Key("n"), label).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).SingleLine().Shrink(0)
		body()
		ui.Spacer(c)
		cleared = a.quietButton(c, "sel-clear", clearLabel, "", false, 0)
	})
	return cleared
}

// keyCaps says a list's keys once at its foot (D457's drawn caps): each
// pair a cap and what it does, wrapping. The web's KeyCaps.
func (a *App) keyCaps(c *ui.Context, key string, items [][2]string) {
	t := a.T
	ui.Row(c.Key("keycaps:" + key)).Gap(t.S3).Wrap().AlignItems(ui.Center).MinWidth(0).Children(func() {
		for i, x := range items {
			a.keyHint(c, strconv.Itoa(i), x[0], x[1])
		}
	})
}

// ---------- Plugins: the card, the clay fill and the try bar (D678, D677 part 4) ----------

// plugCard is what one look's card on Plugins says (the web's PluginCard props, D731): its
// preview, its name, its character in a word or two, the trust fact only when it tells the person
// something, a status line when there is one, and its state at the foot.
type plugCard struct {
	key  string
	name string
	// char is the look's character (暖色，默认 / 冷色); trust the quiet fact for a look from outside
	// the official repository ("" for official and built in).
	char  string
	trust string
	// stage is the preview's ground; art draws on it (w and h are the stage's size).
	stage ui.Color
	art   func(w, h float32)
	// locked: its files don't match; on: it is the look in use.
	locked, on bool
	// line is one status line (withdrawn, locked, can't install, a removal's ask), in tone.
	line     string
	lineTone sideTone
	// foot draws the state controls; more fills the card's ⋯ (nil: no ⋯).
	foot func()
	more func(m *ui.Menu)
}

// plugArtH is a card's preview height: the same on every card, so names and lines share rows.
const plugArtH = 132

// pluginCard is one look's clay card on Plugins (the web's PluginCard, D731): the preview runs
// to the card's top edge inside the card's own radius (no inner frame), then one inner grid, the
// same on every card: the name row, the character line, an optional status line, and the actions
// at the card's foot, so a row of cards (stretched to one height) puts its actions on one baseline.
// w is the card's width from the shelf's grid.
func (a *App) pluginCard(c *ui.Context, w float32, p plugCard) {
	t := a.T
	card := ui.Column(c.Key("plugcard:"+p.key)).Width(w).Shrink(0).Radius(t.RadiusLG).Clip().
		Background(t.Surface).Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color).Role(ui.RoleGroup).Label(p.name)
	card.Children(func() {
		stage := ui.Box(c.Key("stage")).Height(plugArtH).Shrink(0).Background(p.stage).Clip().AccessHidden(true)
		if p.locked {
			stage.Opacity(0.45).Grayscale()
		}
		stage.Children(func() {
			if p.art != nil {
				p.art(w, plugArtH)
			}
		})
		ui.Column(c.Key("words")).Gap(2).Padding(t.S3, t.S3, 0, t.S4).MinWidth(0).Children(func() {
			ui.Row(c.Key("head")).Gap(t.S2).AlignItems(ui.Center).MinWidth(0).Height(t.ControlSM).Children(func() {
				uiText(c.Key("name"), p.name).Font(t.Display).FontSize(t.MD).FontWeight(700).TextColor(t.Ink).SingleLine().Grow(1).Basis(0).MinWidth(0)
				if p.more != nil {
					a.menuDots(c, "plugmore:"+p.key, a.L.T("plugins.more"), p.more)
				}
			})
			ui.Row(c.Key("char")).Gap(t.S2).AlignItems(ui.Center).MinWidth(0).Height(24).Children(func() {
				uiText(c.Key("chartext"), p.char).FontSize(t.SM).TextColor(t.InkSoft).SingleLine().Shrink(1).MinWidth(0)
				if p.trust != "" {
					a.tag(c, "trust:"+p.key, p.trust, tagPlain)
				}
			})
			if p.line != "" {
				ui.Row(c.Key("line")).Gap(t.S1).AlignItems(ui.Start).Padding(t.S1, 0, 0, 0).Role(ui.RoleStatus).Children(func() {
					if p.locked {
						a.glyph(c, 14, drawLock(t.Failed.Ink))
					}
					uiText(c, keepClauses(p.line)).FontSize(t.XS).LineHeight(a.leading(1.45)).TextColor(a.sideInk(p.lineTone)).Grow(1).Basis(0).MinWidth(0)
				})
			}
		})
		ui.Spacer(c)
		if p.on {
			// Batch E: the look in use wears the shared selected ring in accent, over the card.
			ui.Box(c.Key("ring")).Absolute().Left(0).Top(0).Right(0).Bottom(0).Radius(t.RadiusLG).Border(2, t.Accent).
				ZIndex(1).IgnoreInput(true).AccessHidden(true)
		}
		// One left edge: the foot starts on the words column, so 正在用 and the 预览 / 安装 row
		// line up with the title. A text button's own pull (textRow) keeps its words there too.
		ui.Row(c.Key("foot")).Gap(t.S1).Padding(t.S2, t.S3, t.S3, t.S4).Height(t.ControlSM + t.S2 + t.S3).Shrink(0).AlignItems(ui.Center).Children(func() {
			if p.foot != nil {
				p.foot()
			}
		})
	})
}

// plugOn is a card's 正在用 / In use: the word alone on the accent; the ring is the state.
func (a *App) plugOn(c *ui.Context, key, label string) {
	t := a.T
	ui.Row(c.Key("on:"+key)).Gap(t.S1).Padding(3, 0).AlignItems(ui.Center).Shrink(0).Label(label).Children(func() {
		uiText(c, label).FontSize(t.SM).FontWeight(700).TextColor(t.Accent).SingleLine().AccessHidden(true)
	})
}

// lookChoice is one look in Look and sound's picker: its own paper (tokens in the window's light or
// dark), its name, whether it is the one in use, and a line only when it can't be worn.
type lookChoice struct {
	id, name string
	// spoken is what a screen reader says for the tile ("" is the name); Pebble's, while another
	// look is in use, is 换回 Pebble, the one tap back.
	spoken string
	lt     *theme.Tokens
	on     bool
	// line is why it can't be worn now (broken, wants a newer Ducter), in the failed ink; the tile
	// is faded by colour (D374).
	line string
}

// lookTileW is a look's tile in the picker: the miniature (lookMini) inside the ring's room.
const lookTileW, lookTileH = 136, 86

// lookTiles (D802) is Look and sound's looks as one row of tiles, the one way a look is shown
// in a list: each is the look's own window in miniature (lookMini, the drawing Plugins' cards use,
// without its words), its name under it; the look in use wears the shared selected ring in accent
// (Plugins' card ring) with its name in ink 700, the others in the soft ink. A tile lifts on
// hover, sinks on press and shows the accent focus ring from the keyboard; reduced motion keeps
// the colours without the movement. It returns the id clicked ("" for none, never the one in use).
func (a *App) lookTiles(c *ui.Context, key string, looks []lookChoice) string {
	t := a.T
	hit := ""
	row := ui.Row(c.Key("lookpick:" + key)).Gap(t.S4).Wrap().AlignItems(ui.Start).Role(ui.RoleRadioGroup).Label(a.L.T("settings.look.group"))
	// D812 (the web's LookTiles): one tab stop, the look in use (else the first); the arrows
	// move the focus within the group (moveLookFocus), Space or Enter wears the focused one.
	stop := 0
	for i, l := range looks {
		if l.on {
			stop = i
		}
	}
	tiles := make([]ui.Element, 0, len(looks))
	row.Children(func() {
		for i, l := range looks {
			l := l
			label := l.name
			if l.spoken != "" {
				label = l.spoken
			}
			tile := ui.Column(c.Key("look:" + l.id)).Width(lookTileW + 8).Gap(t.S2).Shrink(0).Cursor(ui.CursorPointer).
				Role(ui.RoleRadio).Label(label).AccessSelected(l.on).TabStop(i == stop)
			tiles = append(tiles, tile)
			a.lift(c, tile, 2)
			a.sink(c, tile, tile.Pressed())
			tile.Children(func() {
				// The ring's room is always there (2 pt ring, 2 pt air), so choosing never moves a tile.
				frame := ui.Box(c.Key("frame")).Size(lookTileW+8, lookTileH+8).Padding(4).Radius(t.RadiusMD + 4).Shrink(0)
				switch {
				case l.on:
					frame.Border(2, t.Accent)
				case tile.FocusVisible():
					frame.Border(2, t.Accent.Alpha(0.55))
				case tile.Hovered():
					frame.Border(2, t.Line2)
				}
				frame.Children(func() { a.lookMini(c, l.id, l.lt, lookTileW, lookTileH, l.line != "") })
				fg, weight := t.InkSoft, 600
				if l.on {
					fg, weight = t.Ink, 700
				}
				ui.Column(c.Key("words")).Gap(2).Padding(0, 4).MinWidth(0).AccessHidden(true).Children(func() {
					uiText(c.Key("name"), l.name).FontSize(t.SM).FontWeight(weight).TextColor(fg).SingleLine().MaxWidth(lookTileW)
					if l.line != "" {
						uiText(c.Key("line"), keepClauses(l.line)).FontSize(t.XS).LineHeight(a.leading(1.4)).TextColor(t.Failed.Ink).MaxWidth(lookTileW)
					}
				})
			})
			if tile.Clicked() && !l.on {
				hit = l.id
			}
		}
	})
	moveLookFocus(row, tiles)
	return hit
}

// moveLookFocus is the look tiles' arrows (the web's LookTiles keys): Left and Right move the
// focus one tile, wrapping at the ends; Up and Down move it a row, to the tile nearest above or
// below, and one tile while the group is one row (a radio group's own Up and Down). The rows are
// read from the tiles' places in the last frame.
func moveLookFocus(row ui.Element, tiles []ui.Element) {
	at := -1
	for i, tl := range tiles {
		if tl.Focused() {
			at = i
		}
	}
	if at < 0 || len(tiles) < 2 {
		return
	}
	n := len(tiles)
	boxes := func() []ui.Rect {
		out := make([]ui.Rect, n)
		for i, tl := range tiles {
			out[i] = tl.Bounds()
		}
		return out
	}
	to := -1
	switch {
	case row.Shortcut(0, ui.KeyRight):
		to = (at + 1) % n
	case row.Shortcut(0, ui.KeyLeft):
		to = (at - 1 + n) % n
	case row.Shortcut(0, ui.KeyDown):
		to = lookRowStep(boxes(), at, 1)
	case row.Shortcut(0, ui.KeyUp):
		to = lookRowStep(boxes(), at, -1)
	}
	if to >= 0 && to != at {
		tiles[to].Focus()
	}
}

// lookRowStep is the tile a row below (dir 1) or above (dir -1) the one at i, the nearest across;
// on one row the next or previous tile, wrapping (a radio group's own Up and Down); past the last
// row down or the first up, -1 (it stays). The web's twin is controls.tsx lookRowStep.
func lookRowStep(boxes []ui.Rect, i, dir int) int {
	here := boxes[i]
	best, bestDy, bestDx := -1, float32(0), float32(0)
	for j, b := range boxes {
		dy := (b.Y - here.Y) * float32(dir)
		if dy < 1 {
			continue
		}
		dx := b.X - here.X
		if dx < 0 {
			dx = -dx
		}
		if best < 0 || dy < bestDy-1 || (dy <= bestDy+1 && dx < bestDx) {
			best, bestDy, bestDx = j, dy, dx
		}
	}
	if best >= 0 {
		return best
	}
	if boxes[0].Y != boxes[len(boxes)-1].Y {
		return -1 // the last row down, or the first up: it stays
	}
	return (i + dir + len(boxes)) % len(boxes)
}

// plugFillMS is how long the install's clay fill runs to 90% (under a second).
const plugFillMS = 700

// fillButton is the secondary button while an install runs (the web's Btn with fill): its track
// fills with the accent's tint left to right over 700 ms and holds at 90% until the home answers,
// the words saying it installs. Under Reduce Motion nothing moves; the words say it.
func (a *App) fillButton(c *ui.Context, label, about string, since time.Time) {
	t := a.T
	h := t.ControlSM
	k := float32(0.9)
	if !c.Preferences().ReduceMotion {
		x := float32(c.Now().Sub(since)) / float32(plugFillMS*time.Millisecond)
		if x < 1 {
			k = 0.9 * (1 - (1-x)*(1-x)*(1-x))
			c.After(16 * time.Millisecond)
		}
	}
	b := ui.Row(c.Key("fill:"+about)).Height(h).Padding(0, t.S3+2).Radius(a.buttonRadius(h)).Justify(ui.Center).AlignItems(ui.Center).
		Background(t.SurfaceSunken).Clip().Shrink(0).Label(spoken(a.L, label, about)).Role(ui.RoleStatus)
	b.Children(func() {
		ui.Box(c.Key("track")).Absolute().Left(0).Top(0).Bottom(0).WidthPercent(k * 100).Background(t.Accent.Alpha(0.28))
		uiText(c, label).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft).SingleLine().AccessHidden(true)
	})
}

// tryBar is 试试 / Try it's bar (the web's TryBar): a floating clay pill at the window's bottom
// centre while a look is worn for a moment: the look's pebble, 正在试{name} and that nothing is
// installed, the countdown draining, then 换回 {name} and 留着. left is what remains of the try (1 to
// 0); still draws the countdown as words (Reduce Motion). It says which was pressed.
func (a *App) tryBar(c *ui.Context, mark ui.Color, title, note, backLabel, keepLabel string, left float32, secs int, still bool) (back, keep bool) {
	t := a.T
	ui.Row(c.Key("trybar")).Gap(t.S3).Padding(t.S2, t.S2, t.S2, t.S4).AlignItems(ui.Center).Radius(t.RadiusXL).
		Background(t.Surface).Border(1, t.LineSoft).Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color).
		Role(ui.RoleToolbar).Label(title).Children(func() {
		ui.Box(c.Key("mark")).Size(22, 22).Shrink(0).AccessHidden(true).Draw(func(p *ui.Painter, r ui.Rect) {
			clayDot(p, r.X+11, r.Y+10, 9, mark, mark.Mix(ui.Hex("#000000"), 0.25), t.Surface.Alpha(0.6))
		})
		ui.Column(c.Key("words")).Gap(4).MinWidth(0).Shrink(1).Children(func() {
			uiText(c.Key("title"), title).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).SingleLine()
			if still {
				uiText(c.Key("note"), note+"  "+strconv.Itoa(secs)+"s").FontSize(t.XS).TextColor(t.InkMuted).SingleLine()
			} else {
				uiText(c.Key("note"), note).FontSize(t.XS).TextColor(t.InkMuted).SingleLine()
			}
			ui.Box(c.Key("track")).Height(3).Width(140).Radius(2).Background(t.SurfaceSunken).Clip().AccessHidden(true).Children(func() {
				ui.Box(c.Key("left")).Height(3).WidthPercent(max(0, min(1, left)) * 100).Radius(2).Background(t.Accent)
			})
		})
		ui.Box(c).Width(t.S2).Shrink(0)
		back = a.buttonFor(c, backLabel, title, btnText, t.ControlSM, t.Surface)
		keep = a.buttonFor(c, keepLabel, title, btnPrimary, t.ControlSM, t.Surface)
	})
	return back, keep
}

// drawLock is a small drawn padlock (a locked card's line): the shackle and the body, stroked.
func drawLock(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		s := r.W / 14
		var sh ui.Path
		sh.MoveTo(r.X+4.5*s, r.Y+6.5*s)
		sh.LineTo(r.X+4.5*s, r.Y+4.5*s)
		sh.CubeTo(r.X+4.5*s, r.Y+1.5*s, r.X+9.5*s, r.Y+1.5*s, r.X+9.5*s, r.Y+4.5*s)
		sh.LineTo(r.X+9.5*s, r.Y+6.5*s)
		p.StrokePath(&sh, 1.4*s, col)
		var b ui.Path
		b.MoveTo(r.X+3*s, r.Y+6.5*s)
		b.LineTo(r.X+11*s, r.Y+6.5*s)
		b.LineTo(r.X+11*s, r.Y+12.5*s)
		b.LineTo(r.X+3*s, r.Y+12.5*s)
		b.Close()
		p.FillPath(&b, col)
	}
}

// chipButton is the quiet chip that is itself a small button (D685, D677 (2): 「旁边还有 1 个」
// over the folded columns): a sunken clay pill 30 tall in the muted ink, the surface and its knob
// when open; it never reads as a grey button, and never louder than the one clay verb beside it.
func (a *App) chipButton(c *ui.Context, key, label, about string, on bool, click func()) bool {
	return a.chipButtonClose(c, key, label, about, on, false, click)
}

// chipMenu is the chip that opens the clay menu (D1194): a drawn mark, its
// words, a quieter word after them. The web's ChipButton with mark and note.
func (a *App) chipMenu(c *ui.Context, key, label, note, about string, mark func(*ui.Painter, ui.Rect), build func(m *ui.Menu)) {
	t := a.T
	b := ui.Row(c.Key("chipm:"+key)).Height(30).Padding(0, t.S3).Gap(t.S2-1).Radius(15).AlignItems(ui.Center).Shrink(1).MinWidth(0).MaxWidth(420).
		Role(ui.RoleButton).Label(spoken(a.L, label, note, about)).Tooltip(about).Focusable().Cursor(ui.CursorPointer).
		Background(t.SurfaceSunken).Border(1, t.LineSoft)
	ink := t.InkMuted
	if b.Hovered() {
		b.Background(t.Surface)
		ink = t.Ink
	}
	b.Children(func() {
		ui.Box(c.Key("mark")).Size(13, 13).Shrink(0).AccessHidden(true).Draw(mark)
		uiText(c, autospace(label)).FontSize(t.XS).FontWeight(700).TextColor(ink).SingleLine().Shrink(1).MinWidth(0).AccessHidden(true)
		if note != "" {
			uiText(c, note).FontSize(t.XS).FontWeight(500).TextColor(t.InkMuted).SingleLine().Shrink(0).AccessHidden(true)
		}
	})
	a.menuButton(c, b, build)
}

// chipButtonClose is the chip with D722's small × after its words (the subject lens's chip:
// the whole pill is one press and leaves the lens; the × is its affordance, never a second target).
func (a *App) chipButtonClose(c *ui.Context, key, label, about string, on, close bool, click func()) bool {
	t := a.T
	b := ui.Box(c.Key("chip:"+key)).Height(30).Padding(0, t.S3).Radius(15).Shrink(1).MinWidth(0).MaxWidth(tagMaxW).
		Role(ui.RoleButton).Label(about).Tooltip(about).Focusable().Cursor(ui.CursorPointer)
	b.Background(t.SurfaceSunken)
	if on {
		b.AccessSelected(true)
		b.Background(t.Surface)
		b.Shadow(0, 2, 0, 0, t.Line)
	}
	if b.Hovered() {
		b.Background(t.Surface)
	}
	// On, the words take the full ink, as the web's .chip-btn.on (D1077: a pick-any's picks read at a glance in dark).
	ink := t.InkMuted
	if on {
		ink = t.Ink
	}
	b.Children(func() {
		// D715 (tapnow): a chip's words are one line, clipped by construction.
		if !close {
			ui.Row(c).Height(30).AlignItems(ui.Center).Shrink(1).MinWidth(0).Children(func() {
				uiText(c, label).FontSize(t.XS).FontWeight(700).TextColor(ink).SingleLine().Shrink(1).MinWidth(0).MaxWidth(tagMaxW)
			})
			return
		}
		// D722: the words and the × on one centred line, the pill's full height
		ui.Row(c).Height(30).Gap(t.S2).AlignItems(ui.Center).Shrink(1).MinWidth(0).Children(func() {
			uiText(c, label).FontSize(t.XS).FontWeight(700).TextColor(t.InkMuted).SingleLine().Shrink(1).MinWidth(0).MaxWidth(tagMaxW)
			// The ×'s ink t.S2 after the words' (leadMark): its 10 box less the blank round its ink.
			leadMark(c, 10, 5-crossSmallReach, drawCrossSmall(t.InkMuted))
		})
	})
	if b.Clicked() {
		click()
		return true
	}
	return false
}

// workTabProps is one tab over a column of a layout (D1092).
type workTabProps struct {
	key, label, about string
	place             string // the repository, where the layout holds more than one
	on                bool   // in front of its column: raised on the knob, with its ⋯
	needs             bool   // it asks: the needs-you ink
	held              bool   // carried by the pointer
	before, after     bool   // the carried tab lands at this edge
	mark              func()
	menu              func(m *ui.Menu)
}

// workTab is a task as a tab: its state mark and short name, 36 tall; the chosen one stands on the
// knob, the rest lie flat and shorten before their row scrolls.
func (a *App) workTab(c *ui.Context, p workTabProps) ui.Element {
	t := a.T
	b := ui.Row(c.Key("worktab:"+p.key)).Height(36).MinWidth(deskTabMin).MaxWidth(deskTabMax).Gap(t.S2).Padding(0, t.S3, 0, t.S2+2).Radius(t.RadiusMD).
		AlignItems(ui.Center).Role(ui.RoleTab).Label(spoken(a.L, p.label, p.place)).Tooltip(p.about).Focusable().Cursor(ui.CursorPointer)
	ink := t.InkMuted
	if p.needs {
		ink = t.NeedsYou.Ink
	}
	switch {
	case p.on || p.held:
		a.knob(b)
		ink = t.Ink
		b.Shrink(0)
	case b.Hovered():
		b.Background(t.Ink.Alpha(0.05)).Shrink(1)
		ink = t.Ink
	default:
		b.Shrink(1)
	}
	if p.on {
		b.AccessSelected(true).Padding(0, t.S1, 0, t.S2+2)
	}
	if p.held {
		b.Opacity(0.88)
	}
	b.Children(func() {
		ui.Box(c.Key("mk")).Size(18, 18).Shrink(0).Children(p.mark)
		uiText(c.Key("t"), p.label).FontSize(t.SM).FontWeight(600).TextColor(ink).SingleLine().Shrink(1).MinWidth(0)
		if p.place != "" {
			uiText(c.Key("pl"), p.place).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(0).MaxWidth(88)
		}
		if p.on {
			a.menuMark(c, "worktab:"+p.key, a.tp("sidebar.more.of", p.label), 28, p.menu)
		}
		if p.before || p.after {
			bar := ui.Box(c.Key("lands")).Absolute().Top(6).Bottom(6).Width(3).Radius(1.5).Background(t.Accent).AccessHidden(true).ZIndex(6)
			if p.before {
				bar.Left(-4)
			} else {
				bar.Right(-4)
			}
		}
	})
	return b
}

// droppedBar stands where a dropped task's words would go: that it was put down, and the way back.
func (a *App) droppedBar(c *ui.Context, task *store.Task) {
	t := a.T
	ui.Row(c.Key("dropped")).Justify(ui.Center).Padding(0, t.S4, t.S4, t.S4).Shrink(0).Children(func() {
		ui.Row(c.Key("bar")).Grow(1).MaxWidth(readMeasure).MinHeight(52).Gap(t.S3).Padding(t.S2, t.S2, t.S2, t.S4).Radius(t.RadiusMD).
			Background(t.SurfaceSunken).AlignItems(ui.Center).Children(func() {
			uiText(c, a.L.T("composer.dropped")).FontSize(t.SM).TextColor(t.InkMuted).Grow(1).MinWidth(0).SingleLine()
			if a.button(c, a.L.T("composer.undrop"), btnSecondary, t.ControlSM, t.SurfaceSunken) {
				a.actTask("task:"+task.ID+":reopen", task.ID, "reopen", nil)
			}
		})
	})
}

// stoppedBar (D1171) says over the composer why this task stopped, with the same ways on as its row in
// Tasks: 接着做 / Continue and 放下 / Put down. In the colour of what needs you only when it does (D1286).
func (a *App) stoppedBar(c *ui.Context, task *store.Task) {
	t := a.T
	f := a.stuckFix(task)
	why := firstNonEmpty(a.stopSaid(task), f.clause())
	bg, ink := t.SurfaceSunken, t.InkMuted
	if a.stopIsYours(task) {
		bg, ink = t.NeedsYou.Surface, t.NeedsYou.Ink
	}
	a.aboveComposerAt(c, readMeasure, func() {
		ui.Row(c.Key("stopped-bar")).MinHeight(52).Gap(t.S3).Padding(t.S2, t.S2, t.S2, t.S4).Radius(t.RadiusMD).
			Background(bg).AlignItems(ui.Center).Role(ui.RoleGroup).Label(why).Children(func() {
			uiText(c, keepWords(autospace(why))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(ink).Grow(1).Shrink(1).MinWidth(0).MaxLines(3)
			ui.Row(c.Key("do")).Shrink(0).Children(func() { a.fixButtons(c, "fix", f, bg, nil) })
		})
	})
}

// D722 — 前因后果 / How we got here: the backstory line above a needs-you card's question
// (the web's BackstoryLine). One quiet line — the person's own words that started the subject,
// with when, and how many steps since — and the whole line is one press that opens the timeline
// in place (children). Never a box, never a bar (D441): a line on the card's own text edge.
func (a *App) backstoryLine(c *ui.Context, key, quote, count, label string, open bool, toggle func(), children func()) {
	t := a.T
	// On the question bubble's measure, so the line and its timeline end where the question ends;
	// the count follows the quote (never pushed to the far edge).
	ui.Column(c.Key("bk:" + key)).MaxWidth(t.BubbleMeasure).MinWidth(0).Children(func() {
		line := ui.Row(c.Key("bkline:" + key)).AlignItems(ui.Center).Gap(t.S2).MinWidth(0).Cursor(ui.CursorPointer).
			Role(ui.RoleButton).Label(label).Focusable()
		line.Padding(1, 0, 2, 0)
		line.Children(func() {
			uiText(c, quote).FontSize(t.XS).FontWeight(600).TextColor(t.InkMuted).MaxLines(2).Shrink(1).MinWidth(0)
			if count != "" {
				uiText(c, count).FontSize(t.XS).FontWeight(600).TextColor(t.InkMuted).Shrink(0)
			}
			a.glyph(c, 12, drawChevron(t.InkMuted, open))
		})
		if line.Clicked() {
			toggle()
		}
		if open && children != nil {
			children()
		}
	})
}

// D722: one step of the backstory timeline (the web's BackstoryStep): its caption (who and
// when) and its words, apart, never dot-joined (D291). A step with a place in the conversation is
// one press that goes there and is found; a report step has no channel seq and stays a line.
func (a *App) backstoryStep(c *ui.Context, key, lead, words, about string, click func()) {
	t := a.T
	// The hover wash reaches 6 past the words; the margin gives it back, so the words keep the
	// line's left edge.
	row := ui.Column(c.Key("bkstep:"+key)).Gap(1).MinWidth(0).Padding(3, 6).Margin(0, -6).Radius(t.RadiusXS)
	if click != nil {
		row.Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(about).Focusable()
		if row.Hovered() {
			row.Background(t.SurfaceSunken)
		}
		if row.Clicked() {
			click()
		}
	}
	row.Children(func() {
		// the who and when: a small muted caption; the words: regular body ink at the body-small size
		uiText(c, lead).FontSize(t.XS).FontWeight(500).TextColor(t.InkMuted).SingleLine()
		uiText(c, words).FontSize(t.SM).FontWeight(400).TextColor(t.Ink).LineHeight(1.5).MaxLines(3)
	})
}
