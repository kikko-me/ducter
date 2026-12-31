package views

import (
	"fmt"
	"math"
	"strconv"

	"github.com/egoist/mygo/ui"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// The shared controls (design/ui.md "Shared controls"): every button,
// switch, choice, row and chip in a card or a settings page is one of
// these, or of the button family in components.go (button, buttonFor,
// iconButton, navButton), quiet.go (quietButton, quietLink) and the rows
// in settings.go and partner.go. TestSharedControlsOnly fails when a view
// draws a control any other way.

// switchControl is the one switch.
func (a *App) switchControl(c *ui.Context, key, label string, v *bool) bool {
	sw := ui.Switch(c.Key("sw:"+key), v).Label(label)
	a.sfTakeFocus(sw) // D663: a found setting's switch takes the keyboard
	return sw.Changed()
}

// switchControlDisabled is the one switch in its disabled form: shown, still, never changed
// (D348: Memory held off by how the home was started; the row's note says why). Settings P2: the
// view drew a raw ui.Switch for it. The web's Switch disabled.
func (a *App) switchControlDisabled(c *ui.Context, key, label string, on bool) {
	v := on
	ui.Switch(c.Key("sw:"+key), &v).Label(label).Disabled(true)
}

// dangerText is the destructive text button: failed ink, flat, a soft tint
// on hover (断开这台 MacBook, a connection's 断开).
func (a *App) dangerText(c *ui.Context, key, label, about string) bool {
	t := a.T
	acc := spoken(a.L, label, about)
	b := ui.Row(c.Key(key)).Height(t.ControlSM-4).Padding(0, t.S2).Radius(t.RadiusSM).AlignItems(ui.Center).Cursor(ui.CursorPointer).
		Role(ui.RoleButton).Label(acc).Focusable().Shrink(0)
	if a.settings.trailAlign {
		// D618: as quietDanger in a card's foot: the words end on the switches' edge.
		b.Margin(0, -t.S2, 0, t.S2)
	}
	if b.Hovered() || b.Pressed() {
		b.Background(t.Failed.Surface)
	}
	b.Children(func() {
		uiText(c, label).FontSize(t.SM).FontWeight(700).TextColor(t.Failed.Ink).SingleLine().AccessHidden(true)
	})
	return b.Clicked()
}

// moreButton is the one ⋯: it opens more in place (never a floating menu
// inside a card); open shows it pressed.
func (a *App) moreButton(c *ui.Context, key, label string, open bool) bool {
	t := a.T
	b := ui.Row(c.Key(key)).Padding(0, 6).Height(24).Radius(8).AlignItems(ui.Center).Cursor(ui.CursorPointer).
		Role(ui.RoleButton).Label(label).Focusable().Expanded(open).Shrink(0)
	fg := t.InkMuted
	if b.Hovered() || open {
		b.Background(t.Sunken)
		fg = t.Ink
	}
	b.Children(func() {
		uiText(c, "⋯").FontSize(t.MD).FontWeight(800).TextColor(fg).AccessHidden(true)
	})
	return b.Clicked()
}

// selectRow is one choice among a few, as a row: in a settings group
// (flat, a soft tint on hover, a check when chosen) or framed (a card of
// its own, its border ink when chosen). It reports a click.
func (a *App) selectRow(c *ui.Context, key, label string, on, framed, quiet bool, body func()) bool {
	return a.selectRowOpt(c, key, label, on, framed, quiet, false, false, body)
}

// choiceLine is selectRow in a list of days or files (D1212): the ring at its end says it can be chosen; off,
// one that can't be: no ring, no press. The web's SelectRow with off.
func (a *App) choiceLine(c *ui.Context, key, label string, on, off bool, body func()) bool {
	return a.selectRowOpt(c, key, label, on, false, false, true, off, body)
}

func (a *App) selectRowOpt(c *ui.Context, key, label string, on, framed, quiet, ring, off bool, body func()) bool {
	t := a.T
	b := ui.Row(c.Key(key)).Gap(t.S4).AlignItems(ui.Center).Role(ui.RoleRadio).Label(label).AccessSelected(on)
	if off {
		b.AccessDisabled(true)
	} else {
		b.Cursor(ui.CursorPointer).Focusable()
	}
	switch {
	case framed:
		b.Padding(t.S3).Radius(t.RadiusMD)
		if on {
			b.Border(2, t.Ink)
		} else {
			b.Border(1, t.Line)
		}
	case quiet:
		// D705 (issue 284): a choice row beside a step's words: its words on the text edge,
		// a tap settling a hair under the finger.
		b.Gap(t.S2).Padding(t.S2, 0)
		switch {
		case b.Pressed():
			if !c.Preferences().ReduceMotion {
				b.Translate(0, 1)
			}
			b.Background(t.Ink.Alpha(0.08))
		case b.Hovered():
			b.Background(t.Ink.Alpha(0.04))
		}
	default:
		b.Padding(t.S4, t.S5)
		if ring {
			b.Padding(0, t.S5).Height(dayLineH)
		}
		if b.Hovered() && !off {
			b.Background(t.Ink.Alpha(0.03))
		}
	}
	b.Children(func() {
		ui.Column(c).Gap(2).Grow(1).MinWidth(0).Children(body)
		if off {
			return
		}
		if quiet || ring {
			a.choiceMark(c, on)
		} else if on && !framed {
			a.glyph(c, 20, drawCheck(t.Ink))
		}
	})
	return !off && b.Clicked()
}

// dayLineH is a choiceLine's height.
const dayLineH = 60

// dayList is n choiceLines in a card, scrolling inside it when there are more than show of them.
func (a *App) dayList(c *ui.Context, n int, show float32, line func(i int)) {
	rows := func() {
		for i := range n {
			a.sep(c)
			line(i)
		}
	}
	if float32(n) <= show {
		ui.Column(c.Key("days")).Children(rows)
		return
	}
	ui.Scroll(c.Key("days")).Height(show * (dayLineH + 1)).Children(rows)
}

// goRow is one of a few to go on from (the step a new task starts at), a sunken row whose chevron says it leads
// on. body draws what stands before the chevron. It reports a click.
func (a *App) goRow(c *ui.Context, key, label string, body func()) bool {
	t := a.T
	b := ui.Row(c.Key(key)).Gap(t.S3).Padding(t.S3, t.S3+2).Radius(t.RadiusMD).AlignItems(ui.Start).MinWidth(0).
		Role(ui.RoleButton).Label(label).Cursor(ui.CursorPointer).Focusable().Shadow(0, 2, 0, 0, t.Line)
	if b.Hovered() || b.Focused() {
		b.Background(t.SurfaceSunken)
	} else {
		b.Background(t.SurfaceSunken.Mix(t.Surface, 0.45))
	}
	b.Children(func() {
		body()
		ui.Row(c.Key("go")).AlignSelf(ui.Center).Shrink(0).AccessHidden(true).Children(func() { a.glyph(c, 12, drawChevron(t.InkMuted, false)) })
	})
	return b.Clicked()
}

// choiceMark is D705 (issue 284)'s trailing choice affordance: an empty ring at rest, filled
// with the check once picked (the web's ChoiceMark). The ring is what a touch screen can see.
func (a *App) choiceMark(c *ui.Context, on bool) {
	t := a.T
	b := ui.Row(c).Size(18, 18).Radius(9).Shrink(0).AccessHidden(true)
	if on {
		b.Background(t.Ink).Justify(ui.Center).AlignItems(ui.Center).Children(func() { a.glyph(c, 11, drawCheck(t.Bg)) })
	} else {
		b.Border(1.5, t.InkMuted.Alpha(0.75)) // 3:1 and over on every ground; Line2 is a ledge's shade, near black in the dark
	}
}

// disclosureRow is a settings row that opens more under it, a chevron at
// its end. It reports a click.
func (a *App) disclosureRow(c *ui.Context, key, label, help string, open bool) bool {
	t := a.T
	b := ui.Row(c.Key(key)).Gap(t.S4).Padding(t.S4, t.S5).MinHeight(60).AlignItems(ui.Center).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label).Expanded(open).Focusable()
	a.rowHover(c, b, groundNeutral().in(t.S4, t.S5), false)
	b.Children(func() {
		ui.Column(c).Grow(1).Basis(0).MinWidth(0).Gap(2).Children(func() {
			uiText(c, label).FontSize(t.MD).FontWeight(700)
			if help != "" {
				uiText(c, help).FontSize(t.SM).TextColor(t.InkMuted)
			}
		})
		a.glyph(c, 16, drawChevron(t.InkMuted, open))
	})
	return b.Clicked()
}

// appTile is one app a source can read (D166): a literal rounded square
// with the app's mark, its label under it (the app, then the account).
// sel: its detail is open under the tray (a white lift); off: not watched
// (faded); grey: unreachable or excluded; add: the dashed tile at the
// tray's end (在 oo 里再连一个). about is the whole name (Slack · Nowledge
// Labs, Inc): what it is called aloud, and on hover when a line is cut
// short (D192). It reports a tap.
func (a *App) appTile(c *ui.Context, key, label, sub, about string, mark func(p *ui.Painter, r ui.Rect), sel, off, grey, add bool) bool {
	t := a.T
	acc := spoken(a.L, label, sub)
	if about != "" {
		acc = about
	}
	tile := ui.Column(c.Key("tile:"+key)).Width(appTileW).AlignItems(ui.Center).Gap(4).Padding(t.S2, 2, t.S2, 2).Radius(14).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(acc).Tooltip(acc).Focusable().AccessSelected(sel).Shrink(0)
	switch {
	case sel:
		tile.Background(t.Surface).Shadow(0, 2, 0, 0, t.Line2)
	case tile.Hovered():
		tile.Background(t.Surface.Alpha(0.55))
	}
	tile.Children(func() {
		sq := ui.Box(c.Key("tile-art:"+key)).Size(appTileArt, appTileArt).Radius(12).AccessHidden(true).Shrink(0)
		if add {
			sq.Draw(func(p *ui.Painter, r ui.Rect) {
				p.StrokeDashed(r, t.InkMuted.Alpha(0.6), 12, 1.5)
				cx, cy := r.X+r.W/2, r.Y+r.H/2
				p.Fill(ui.Rect{X: cx - 7, Y: cy - 1, W: 14, H: 2}, t.InkMuted, 1)
				p.Fill(ui.Rect{X: cx - 1, Y: cy - 7, W: 2, H: 14}, t.InkMuted, 1)
			})
		} else {
			sq.Background(t.Surface).Shadow(0, 3, 0, 0, t.Line)
			if tile.Pressed() && !c.Preferences().ReduceMotion {
				sq.Translate(0, 2)
			}
			if off || grey {
				sq.Opacity(0.5)
			}
			sq.Draw(mark)
		}
		lc := t.Ink
		if grey {
			lc = t.InkMuted
		}
		uiText(c, label).FontSize(t.XS).FontWeight(700).TextColor(lc).SingleLine().MaxWidth(appTileW - 8).AccessHidden(true)
		if sub != "" {
			uiText(c, sub).FontSize(t.XS).TextColor(t.InkMuted).MaxLines(2).TextAlign(ui.Center).MaxWidth(appTileW - 8).AccessHidden(true)
		}
	})
	return tile.Clicked()
}

const (
	appTileW   = 96
	appTileArt = 48
)

// pill is one property of a card that opens a short list under it (New
// task's place, branch, computer, who and when; D185): one height, flat on
// the sunken tint, a caret at its end; open, it stands white with an ink
// hairline, like a chosen choice. body draws what it holds. It returns
// the pill (the list's anchor) and whether it was clicked.
func (a *App) pill(c *ui.Context, key, about string, open bool, body func()) (ui.Element, bool) {
	t := a.T
	e := ui.Row(c.Key(key)).Height(t.ControlSM).Padding(0, t.S3, 0, t.S3).Gap(t.S2).Radius(t.RadiusSM).AlignItems(ui.Center).Shrink(1).MinWidth(0).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(about).Expanded(open).Focusable()
	switch {
	case open:
		e.Background(t.Surface).InsetShadow(0, 0, 0, 1.5, t.Ink)
	case e.Pressed():
		e.Background(t.Line)
	case e.Hovered():
		e.Background(t.SurfaceSunken.Mix(t.Line, 0.5))
	default:
		e.Background(t.SurfaceSunken)
	}
	e.Children(func() {
		body()
		ui.Box(c).Size(10, 10).Shrink(0).Draw(drawCaret(t.InkMuted)).AccessHidden(true)
	})
	return e, e.Clicked()
}

// menuRow is one choice in a list a pill opens: a compact row, a soft tint
// on hover, the chosen one sunken with a check at its end; off is greyed
// and can't be picked. body draws its words. It reports a pick.
func (a *App) menuRow(c *ui.Context, key, label string, on, off bool, body func()) bool {
	_, hit := a.menuRowEl(c, key, label, on, off, body)
	return hit
}

// menuRowEl is menuRow, with its row (to bring the chosen one into sight).
func (a *App) menuRowEl(c *ui.Context, key, label string, on, off bool, body func()) (ui.Element, bool) {
	return a.menuRowAs(c, key, label, on, off, false, body)
}

// menuTick is menuRow in a list where several may be chosen (issue #340,
// Languages I write in): the same look, a check box to a screen reader; a
// tick or an untick doesn't close the list.
func (a *App) menuTick(c *ui.Context, key, label string, on bool, body func()) bool {
	_, hit := a.menuRowAs(c, key, label, on, false, true, body)
	return hit
}

func (a *App) menuRowAs(c *ui.Context, key, label string, on, off, tick bool, body func()) (ui.Element, bool) {
	t := a.T
	row := ui.Row(c.Key(key)).MinHeight(t.ControlSM).Padding(t.S1+2, t.S3).Gap(t.S3).Radius(t.RadiusSM).AlignItems(ui.Center).
		Label(label)
	if tick {
		row.Role(ui.RoleCheckBox).Checked(on)
	} else {
		row.Role(ui.RoleRadio).AccessSelected(on)
	}
	switch {
	case off:
		row.Opacity(0.5)
	case on:
		row.Background(t.SurfaceSunken).Cursor(ui.CursorPointer).Focusable()
	case row.Hovered():
		row.Background(t.SurfaceSunken.Mix(t.Surface, 0.5)).Cursor(ui.CursorPointer).Focusable()
	default:
		row.Cursor(ui.CursorPointer).Focusable()
	}
	row.Children(func() {
		ui.Row(c).Grow(1).MinWidth(0).Gap(t.S3).AlignItems(ui.Center).AccessHidden(true).Children(body)
		if on {
			a.glyph(c, 14, drawCheck(t.Ink))
		}
	})
	return row, !off && row.Clicked()
}

// choice is one short choice in a row of them (New task's model and
// effort under the chosen agent, D202): the chosen one raised on the
// surface, the others sunken; tag "suggested" (推荐) or "default" (默认)
// beside its words. The web's `Choice`.
func (a *App) choice(c *ui.Context, key, label string, on bool, tag string) bool {
	t := a.T
	row := ui.Row(c.Key(key)).Height(28).Padding(0, t.S2+2).Gap(t.S1 + 1).Radius(t.RadiusSM).AlignItems(ui.Center).
		Role(ui.RoleRadio).Label(label).AccessSelected(on).Cursor(ui.CursorPointer).Focusable()
	if on {
		row.Background(t.Surface).Border(1, t.Line2)
	} else if row.Hovered() {
		row.Background(t.SurfaceSunken.Mix(t.Surface, 0.4))
	} else {
		row.Background(t.SurfaceSunken)
	}
	row.Children(func() {
		// D715 (tapnow): a choice's words are one line, clipped by construction.
		w := uiText(c, label).FontSize(t.SM).SingleLine().Shrink(1).MinWidth(0).MaxWidth(tagMaxW).AccessHidden(true)
		if on {
			w.FontWeight(700).TextColor(t.Ink)
		} else {
			w.TextColor(t.InkSoft)
		}
		switch tag {
		case "suggested":
			a.suggestedTag(c)
		case "default":
			uiText(c, a.L.T("newtask.effort.default")).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().AccessHidden(true)
		}
	})
	return !on && row.Clicked()
}

// listPanel is the floating list a pill opens: the card's surface, a
// hairline, the floating shadow, its title small above the rows.
func (a *App) listPanel(c *ui.Context, anchor ui.Element, open *bool, title string, width float32, body func()) {
	t := a.T
	ui.PopoverBase(c, anchor, open, func(panel ui.Element) {
		panel.Margin(t.S2, 0, 0, 0).Width(width).Padding(t.S2).Radius(t.RadiusMD).Background(t.Surface).
			Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color).Border(1, t.LineSoft).Label(title)
		uiText(c, title).FontSize(t.XS).FontWeight(700).TextColor(t.InkMuted).Padding(t.S2, t.S3, t.S1, t.S3)
		ui.Scroll(c.Key("list")).MaxHeight(360).Children(func() {
			ui.Column(c).Gap(2).Role(ui.RoleRadioGroup).Label(title).Children(body)
		})
	})
}

// foldHead is a group's name that folds the group (D244): the drawn
// chevron, the name and its count; it says whether it was pressed. With
// nothing in the group it is the name alone.
func (a *App) foldHead(c *ui.Context, name string, n int, folded bool) bool {
	t := a.T
	fold := ui.Row(c.Key("fold")).Gap(t.S2).AlignItems(ui.Center).Shrink(1).MinWidth(0).Padding(t.S1, t.S2, t.S1, 0).Radius(t.RadiusSM)
	if n > 0 {
		label := a.L.T("onhand.fold.close")
		if folded {
			label = a.L.T("onhand.fold.open")
		}
		fold.Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label + " " + name).Focusable()
	}
	fold.Children(func() {
		if n > 0 {
			ink := t.InkMuted
			if fold.Hovered() {
				ink = t.Ink
			}
			a.glyph(c, 14, drawChevron(ink, !folded))
		}
		a.heading(c, name, t.XL).SingleLine().Shrink(1).MinWidth(0)
		if n > 0 {
			a.heading(c, strconv.Itoa(n), t.XL).TextColor(t.InkMuted).FontFeatures("tnum")
		}
	})
	return n > 0 && fold.Clicked()
}

// ---------- D530: the opened task's steps ----------

// workHead is a turn's work under one quiet line (D530): the drawn stack
// (never a spinner: the live step's row or the live line carries it), "12 步，3 条消息" in 13 secondary
// ink, a small × in the failed ink with how many failed, the chevron, and a
// hairline on to the column's edge. Hovered, the words darken and nothing
// moves. It answers a click. The web's WorkHead.
func (a *App) workHead(c *ui.Context, key, words string, failed int, live, open bool) bool {
	return a.workHeadFacts(c, key, words, nil, failed, live, open)
}

// workHeadFacts is workHead with the work's counts after its words (D677:
// files edited, commands run, how long), each its own element. With counts
// it is a work object: a quiet sunken pill that holds only its own words
// (no ledge, never the column's width), its chevron inside it; without, it
// is a row of the transcript's one grammar (rowEnd). Never louder than a
// step: the words in the regular weight, the counts muted.
func (a *App) workHeadFacts(c *ui.Context, key, words string, facts []string, failed int, live, open bool) bool {
	t := a.T
	name := spoken(a.L, append([]string{words}, facts...)...)
	if failed > 0 {
		name = spoken(a.L, name, a.L.T("work.failed", failed))
	}
	counted := len(facts) > 0
	row := ui.Row(c.Key("work:" + key)).Gap(t.S2).MinHeight(stepRowH).AlignItems(ui.Center).MinWidth(0).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Focusable().Label(name)
	hover := row.Hovered()
	if counted {
		row.AlignSelf(ui.Start).MinHeight(stepPillH).Padding(0, t.S3, 0, t.S2).Radius(999).Background(t.SurfaceSunken).Shrink(1)
		if hover {
			row.Background(t.Sunken)
		}
	} else {
		row.Padding(0, 6).Margin(0, -6).Radius(t.RadiusXS)
		if hover {
			row.Background(t.SurfaceSunken.Mix(t.Bg, 0.4))
		}
	}
	row.Children(func() {
		ink := t.InkMuted
		if hover {
			ink = t.InkSoft
		}
		// D530: the head never spins (live or not): open, the live step's row
		// does; folded, the live line under it does.
		a.glyph(c, 16, drawStack(ink))
		wink := ink
		if counted && !hover {
			wink = t.InkSoft
		}
		uiText(c, words).FontSize(stepSize).TextColor(wink).SingleLine().MinWidth(0).Shrink(1).AccessHidden(true)
		for i, f := range facts {
			uiText(c.Key(fmt.Sprint("wf", i)), f).FontSize(stepSize).TextColor(t.InkMuted).SingleLine().Shrink(0).FontFeatures("tnum").AccessHidden(true)
		}
		if failed > 0 {
			ui.Row(c.Key("failed")).Gap(2).AlignItems(ui.Center).Shrink(0).Tooltip(a.L.T("work.failed", failed)).Children(func() {
				a.glyph(c, 12, drawCrossSmall(t.Failed.Ink))
				uiText(c, strconv.Itoa(failed)).FontSize(t.XS).TextColor(t.Failed.Ink).FontFeatures("tnum").AccessHidden(true)
			})
		}
		if counted {
			a.glyph(c, 12, drawChevron(t.Faint, open))
			return
		}
		a.rowEnd(c, nil, true, open)
	})
	return row.Clicked()
}

// stepLine is a row of the transcript's one grammar (D268, D530): 28 tall,
// its mark at 16, its words, then at the trailing edge its facts or time and
// the 12 chevron in faint ink when it opens (rowEnd: the chevron's room kept
// on every row, so the times stand in one column). Hovered, a soft tint
// under it that moves nothing (it pads into its own negative margin). It
// answers a click. Every event row of an opened task is one: a step, what
// Ducter told it, a restatement, saved progress, a fold. The web's .step.
func (a *App) stepLine(c *ui.Context, label string, expandable, open bool, children func(row ui.Element)) bool {
	return a.stepLineEnd(c, label, expandable, open, children, nil)
}

// stepLineAt is stepLine with its time at the trailing edge.
func (a *App) stepLineAt(c *ui.Context, label, at string, expandable, open bool, children func(row ui.Element)) bool {
	return a.stepLineEnd(c, label, expandable, open, children, func() { a.rowAt(c, at) })
}

// stepLineEnd is stepLine with what stands at its trailing edge (trail),
// before the chevron's place.
func (a *App) stepLineEnd(c *ui.Context, label string, expandable, open bool, children func(row ui.Element), trail func()) bool {
	t := a.T
	row := ui.Row(c.Key("line")).Gap(t.S2).MinHeight(stepRowH).Padding(0, 6).Margin(0, -6).Radius(t.RadiusXS).AlignItems(ui.Center).MinWidth(0).Label(label)
	if expandable {
		row.Cursor(ui.CursorPointer).Role(ui.RoleButton).Focusable()
		if row.Hovered() {
			row.Background(t.SurfaceSunken.Mix(t.Bg, 0.4))
		}
	}
	row.Children(func() {
		children(row)
		a.rowEnd(c, trail, expandable, open)
	})
	return expandable && row.Clicked()
}

// rowEnd is a row's trailing edge in the one grammar: what came before it
// pushed left, its facts or time (trail), then the chevron, or its room
// kept empty.
func (a *App) rowEnd(c *ui.Context, trail func(), opens, open bool) {
	ui.Spacer(c)
	if trail != nil {
		trail()
	}
	chev := ui.Box(c.Key("chev")).Size(12, 12).Shrink(0)
	if opens {
		chev.Draw(drawChevron(a.T.Faint, open))
	}
}

// rowAt is a row's time at its trailing edge: 12, tabular, muted.
func (a *App) rowAt(c *ui.Context, at string) {
	if at == "" {
		return
	}
	t := a.T
	uiText(c.Key("at"), at).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(0).AccessHidden(true)
}

// stepChip is a step's object in mono on the inline code tint (D530): a
// command cut at a word's end, a pattern, a service's object; one line,
// cut with an ellipsis, its whole on hover. Never pressable on its own.
// The web's .chip.code.
func (a *App) stepChip(c *ui.Context, text, tip string) {
	t := a.T
	if tip == "" {
		tip = text
	}
	ui.Row(c.Key("chip")).Height(stepChipH).Padding(0, 6).Radius(t.RadiusXS).Background(chipGround(t)).AlignItems(ui.Center).MinWidth(0).Shrink(1).Tooltip(tip).Children(func() {
		uiText(c, text).Font(t.Mono).FontSize(t.XS).TextColor(t.InkSoft).SingleLine().MinWidth(0).Shrink(1).AccessHidden(true)
	})
}

// fileChip is a file a step read or edited (D530): its kind's small mark and
// its name in mono on the inline code tint, its tail on hover; when the
// path is known it opens the file inside Ducter (D356's viewer), a deeper
// tint under it on hover. The web's FileChip.
func (a *App) fileChip(c *ui.Context, key, tail, path, taskID string) {
	t := a.T
	name := chipFileName(tail)
	el := ui.Row(c.Key("file:"+key)).Gap(4).Height(stepChipH).Padding(0, 6, 0, 4).Radius(t.RadiusXS).Background(chipGround(t)).
		AlignItems(ui.Center).MinWidth(0).Shrink(1).Tooltip(tail)
	if path != "" {
		el.Cursor(ui.CursorPointer).Role(ui.RoleButton).Focusable().Label(a.L.T("file.open", name))
		if el.Hovered() {
			el.Background(t.LineSoft)
		}
		if el.Clicked() {
			a.OpenFileLink(path, taskID)
		}
	}
	el.Children(func() {
		mark := drawPage
		if chipFileKind(tail) == "picture" {
			mark = drawPictureSM
		}
		a.glyph(c, 12, mark(t.InkMuted))
		uiText(c, name).Font(t.Mono).FontSize(t.XS).TextColor(t.InkSoft).SingleLine().MinWidth(0).Shrink(1).AccessHidden(true)
	})
}

// chipGround is a step chip's ground (D530): the inline code tint in the
// light; in the dark one step above it (Surface), so the chip reads on the
// page. The web's --chip-ground.
func chipGround(t *theme.Tokens) ui.Color {
	if t.Dark {
		return t.Surface
	}
	return t.Sunken
}

// trayLine is one dense row of a quiet tray (D521, the opened task's 后台 /
// In the background): a drawn mark (markAbout names it), its words on one
// line cut with an ellipsis, its facts at the right edge (a state word, a
// time in mono), a chevron when it opens (open non-nil), and an action slot
// apart at its far right (act; reserve keeps the slot empty so the columns
// line up). head: the tray's own head row (stronger words). goes (D591):
// the row goes elsewhere (a task), named by these words; pressable, its
// chevron pointing on, never open. fold: the row that folds the rest, its
// words in the muted ink (the web's tone "fold").
type trayLine struct {
	key, words, markAbout string
	goes                  string
	fold                  bool
	mark                  func(ui.Color) func(*ui.Painter, ui.Rect)
	markInk               ui.Color
	head                  bool
	state, time           string
	stateInk              ui.Color
	open                  *bool
	act                   func()
	reserve               bool
	// here (D813): the row whose conversation is open now: the warmed
	// surface and its words in ink, said to a screen reader as selected.
	here bool
}

// trayRow draws one trayLine; it says whether the row was pressed (only a
// row that opens is pressable). The web's TrayRow.
func (a *App) trayRow(c *ui.Context, r trayLine) bool {
	t := a.T
	clicked := false
	ui.Row(c.Key("tray:" + r.key)).AlignItems(ui.Center).MinWidth(0).Children(func() {
		main := ui.Row(c.Key("trm")).Gap(t.S2).AlignItems(ui.Center).Grow(1).Shrink(1).MinWidth(0).
			MinHeight(t.ControlSM).Padding(0, t.S3).Radius(t.RadiusSM)
		hover := false
		if r.open != nil || r.goes != "" {
			name := r.words
			switch {
			case r.goes != "":
				name = spoken(a.L, r.goes, r.state, r.time)
			case *r.open:
				name = spoken(a.L, r.words, a.L.T("bg.hide"))
			default:
				name = spoken(a.L, r.words, a.L.T("bg.show"))
			}
			main.Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(name).Focusable()
			hover = main.Hovered()
			if r.here {
				main.Selected(true)
			}
			if main.Pressed() {
				main.Background(t.LineSoft)
			} else if hover || r.here {
				main.Background(t.Surface)
			}
			clicked = main.Clicked()
		}
		main.Children(func() {
			if r.mark != nil {
				ink := t.InkMuted
				if r.markInk != (ui.Color{}) {
					ink = r.markInk
				}
				g := ui.Box(c).Size(16, 16).Draw(r.mark(ink)).Shrink(0)
				if r.markAbout != "" {
					g.Label(r.markAbout).Tooltip(r.markAbout)
				}
			}
			ink, w := t.InkSoft, 500
			if r.head {
				w = 700
			}
			if r.fold {
				ink = t.InkMuted
			}
			if hover || r.here {
				ink = t.Ink
			}
			uiText(c, r.words).FontSize(t.SM).FontWeight(w).TextColor(ink).SingleLine().MinWidth(0).Shrink(1).Grow(1).Tooltip(r.words)
			if r.state != "" {
				si := t.InkMuted
				if r.stateInk != (ui.Color{}) {
					si = r.stateInk
				}
				uiText(c, r.state).FontSize(t.XS).TextColor(si).SingleLine().Shrink(0)
			}
			if r.time != "" {
				uiText(c, r.time).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(0)
			}
			if r.open != nil || r.goes != "" {
				ci := t.InkMuted
				if hover {
					ci = t.Ink
				}
				a.glyph(c, 12, drawChevron(ci, r.open != nil && *r.open))
			}
		})
		if r.act != nil || r.reserve {
			ui.Row(c.Key("tra")).Width(t.ControlSM).Height(t.ControlSM).Justify(ui.Center).AlignItems(ui.Center).Shrink(0).Children(func() {
				if r.act != nil {
					r.act()
				}
			})
		}
	})
	return clicked
}

// pillFact is one fact on a factPill: the lead in ink, one in the needs ink,
// the rest muted; each its own element (D291).
type pillFact struct {
	text  string
	lead  bool
	needs bool
}

// factPill is a slim clay pill on the reading measure (D544: a task in
// rounds' line under the bar): a 24 mark, then its facts, the whole one
// action. It reports a click.
func (a *App) factPill(c *ui.Context, key, label string, mark func(), facts []pillFact) bool {
	t := a.T
	row := ui.Row(c.Key(key)).Grow(1).MaxWidth(readMeasure).MinHeight(36).Gap(t.S3).Padding(4, 14, 4, 8).AlignItems(ui.Center).
		Radius(999).Background(t.Surface).Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color).Border(1, t.LineSoft).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Focusable().Label(label)
	if row.Hovered() {
		row.Background(t.SurfaceRaised)
	}
	row.Children(func() {
		ui.Box(c.Key("mk")).Size(24, 24).Shrink(0).AlignItems(ui.Center).Justify(ui.Center).Children(mark)
		for i, f := range facts {
			// D715 (tapnow): a pill's facts are one line each, clipped by construction.
			tx := uiText(c.Key(i), f.text).FontSize(t.SM).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(1).MinWidth(0).MaxWidth(tagMaxW)
			switch {
			case f.lead:
				tx.FontWeight(700).TextColor(t.Ink)
			case f.needs:
				tx.FontWeight(600).TextColor(t.NeedsYou.Ink)
			}
		}
	})
	return row.Clicked()
}

// othersStack (shared, D545) is the way back to the list of partners while
// it is hidden: the
// other partners' own figures, a small stack in their clays, with the
// number of what waits on the person in them (the web's PartnersBack).
func (a *App) othersStack(c *ui.Context) {
	if !a.manyPartners() || a.Local.RailMode() != "hidden" {
		return
	}
	t := a.T
	shown := a.shownPartnerID()
	var others []protocol.PartnerInfo
	n := 0
	for _, p := range a.S.Partners {
		if p.ID != shown {
			others = append(others, p)
			n += a.partnerNeeds(p)
		}
	}
	label := a.L.T("partners.back")
	if n > 0 {
		label = a.L.T(oneKey("partners.back.asks", n), n)
	}
	// #407: a face of a partner with words not read yet carries the quiet dot.
	fresh := false
	for _, p := range others {
		fresh = fresh || protocol.PartnerNewDot(p, shown)
	}
	if fresh {
		label = a.L.T("partners.new", label)
	}
	b := ui.Row(c.Key("others-stack")).Height(t.ControlSM).AlignItems(ui.Center).Padding(0, t.S1).Radius(t.RadiusSM).Shrink(0).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label).Focusable()
	if b.Hovered() || b.Pressed() || b.FocusVisible() {
		b.Background(t.SurfaceSunken.Mix(t.Chrome, 0.45))
	}
	b.Children(func() {
		ui.Box(c.Key("faces")).Shrink(0).Children(func() {
			ui.Row(c).Children(func() {
				for i, p := range others {
					if i >= 3 {
						break
					}
					disc := ui.Box(c.Key("d"+p.ID)).Size(24, 24).Radius(12).Background(t.SurfaceSunken).Border(2, t.Chrome).AlignItems(ui.Center).Justify(ui.End).Shrink(0)
					if i > 0 {
						disc.Margin(0, 0, 0, -7)
					}
					disc.ZIndex(3 - i)
					disc.Children(func() {
						a.stone(c, "stack-"+p.ID, p.Look, 20)
						// #407: the faces overlap, so the dot sits centred under its face.
						if protocol.PartnerNewDot(p, shown) {
							a.newDot(c, "stack-"+p.ID, 6, 0, t.Chrome).Absolute().Left(7).Bottom(-9)
						}
					})
				}
			})
			if n > 0 {
				a.countPebble(c, "others", n, t.Chrome).Absolute().Right(-19).Top(-9)
			}
		})
		if n > 0 {
			ui.Box(c).Width(16).Shrink(0)
		}
	})
	if b.Clicked() {
		a.setRail("")
	}
}

// reorderState is one list's drag (D975): the row held, how far it has moved, the
// slot it would land in, and an epoch that starts the rows' parting afresh after each drop.
type reorderState struct {
	id       string
	dy       float32
	lifted   bool
	from     int
	over     int
	epoch    int
	dropTo   int
	dropping bool
}

// reorderDrag (D975, D161) is a row of a list the person orders by dragging it:
// the web's twin is controls.tsx DragGrip with partner-drag.ts useReorder. A press that moves 6
// points lifts the row onto the floating clay under the pointer; the rows it passes part on
// Snappy; the drop is kept in st until the list is drawn (reorderDone), so one frame never shows
// half the rows moved. ⌥↑ and ⌥↓ on the focused row move it one place (move). It returns whether
// this press was a drag, so the row's click is not also a switch.
func (a *App) reorderDrag(c *ui.Context, row ui.Element, st *reorderState, id string, i, n int, step float32, move func(to int)) (dragged bool) {
	t := a.T
	switch {
	case row.Shortcut(ui.Alt, ui.KeyUp) && i > 0:
		move(i - 1)
	case row.Shortcut(ui.Alt, ui.KeyDown) && i < n-1:
		move(i + 1)
	}
	_, dy, held := row.Dragged()
	if held && st.id == "" && !st.dropping && n > 1 {
		st.id, st.dy, st.lifted, st.from, st.over = id, 0, false, i, i
	}
	if st.id == id {
		if held {
			st.dy += dy
			if !st.lifted && (st.dy >= 6 || st.dy <= -6) {
				st.lifted = true
			}
			lo, hi := -float32(i)*step-12, float32(n-1-i)*step+12
			st.dy = max(lo, min(hi, st.dy))
			st.over = max(0, min(n-1, i+int(math.Round(float64(st.dy/step)))))
		} else if !st.dropping {
			st.dropping, st.dropTo = true, st.over
		}
		if st.lifted {
			row.Translate(0, st.dy).ZIndex(5).Cursor(ui.CursorGrabbing).Background(t.Surface).
				Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color)
		}
		return st.lifted
	}
	target := float32(0)
	if st.id != "" && st.lifted {
		switch {
		case st.from < st.over && i > st.from && i <= st.over:
			target = -step
		case st.from > st.over && i >= st.over && i < st.from:
			target = step
		}
	}
	key := fmt.Sprintf("part%d", st.epoch)
	var off float32
	if c.Preferences().ReduceMotion {
		off = row.Jump(key, target)
	} else {
		off = row.AnimateTo(key, target, t.Snappy)
	}
	if off != 0 {
		row.Translate(0, off)
	}
	return false
}

// reorderDone ends a drop once the whole list was drawn with it (reorderDrag): the row lands where
// it was let go, and the rows' parting starts over for the next drag.
func reorderDone(st *reorderState, move func(id string, to int)) {
	if !st.dropping {
		return
	}
	id, lifted, from, to := st.id, st.lifted, st.from, st.dropTo
	*st = reorderState{epoch: st.epoch + 1}
	if lifted && to != from {
		move(id, to)
	}
}

// previewOrder is where each row stands while one is dragged: the list as it would be dropped now.
func (st *reorderState) previewOrder(ids []string) []string {
	if st.id == "" || !st.lifted || st.from == st.over {
		return ids
	}
	return protocol.MovePartnerID(ids, st.id, st.over)
}

// partnerChip (shared) is a small sunken chip with a partner's stone and a
// few words, on the right under or over the person's words: who passed them on
// (D486) or who has them now. With a look it is one action (show that
// partner) and says whether it was pressed; with none it is only words.
func (a *App) partnerChip(c *ui.Context, key, look, words string) bool {
	t := a.T
	b := ui.Row(c.Key(key)).Gap(6).AlignItems(ui.Center).Padding(2, t.S2).Radius(999).Background(t.Sunken).Label(words)
	if look != "" {
		b.Cursor(ui.CursorPointer).Role(ui.RoleButton).Focusable()
		if b.Hovered() {
			b.Background(t.SurfaceRaised)
		}
	}
	b.Children(func() {
		if look != "" {
			a.stone(c, "st", look, 14)
		}
		uiText(c, keepWords(autospace(words))).FontSize(t.XS).FontWeight(700).TextColor(t.InkSoft).SingleLine()
	})
	return look != "" && b.Clicked()
}

// stackFold is a fold whose line sits under its title and wraps (D1010, a
// task's sections; the web's Fold with stack): its title (with a short tag in
// the done tint), its muted line, a chevron at the top right; the row
// sinks on hover. It returns whether it was pressed; what opens under it is
// the caller's. Callers put the hairline above it.
func (a *App) stackFold(c *ui.Context, key, title, tag, line string, open bool) bool {
	t := a.T
	row := ui.Row(c.Key(key)).Gap(t.S2).AlignItems(ui.Start).Padding(t.S2+2, t.S2).Margin(0, -t.S2).Radius(t.RadiusSM).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(spoken(a.L, title, tag, line)).Expanded(open).Focusable()
	if row.Hovered() {
		row.Background(t.Sunken)
	}
	row.Children(func() {
		ui.Column(c).Gap(3).Grow(1).MinWidth(0).AccessHidden(true).Children(func() {
			ui.Row(c).Gap(t.S2).AlignItems(ui.Center).MinWidth(0).Children(func() {
				uiText(c, title).FontSize(t.MD).FontWeight(700).TextColor(t.Ink).SingleLine().Shrink(1).MinWidth(0)
				if tag != "" {
					a.tag(c, key+":tag", tag, tagOn)
				}
			})
			if line != "" {
				uiText(c, line).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.45))
			}
		})
		ui.Box(c).Margin(4, 0, 0, 0).Children(func() { a.glyph(c, 12, drawChevron(t.InkMuted, open)) })
	})
	return row.Clicked()
}

// markedRow is a row of a list of things: its mark, its name, one line under it, and a chevron
// when it opens in place.
type markedRow struct {
	key, name, line string
	said            string // its state in words, for a screen reader
	mark            func(c *ui.Context)
	muted           bool // finished or not begun: the line steps back
	first           bool // no hairline over it
	opens, open     bool
}

// markRow draws a markedRow edge to edge in its card; it says whether it was pressed.
func (a *App) markRow(c *ui.Context, r markedRow) bool {
	t := a.T
	row := ui.Row(c.Key("mr:"+r.key)).Gap(t.S3).AlignItems(ui.Start).Padding(14, t.S4).MinWidth(0)
	if !r.first {
		row.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft)
	}
	if r.opens {
		row.Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(spoken(a.L, r.name, r.said, r.line)).Expanded(r.open).Focusable()
		a.rowHover(c, row, groundNeutral().in(14, t.S4), false)
	}
	row.Children(func() {
		if r.mark != nil {
			ui.Box(c).Size(markCol, 22).Shrink(0).AlignItems(ui.Center).Justify(ui.Center).AccessHidden(true).Children(func() { r.mark(c) })
		}
		ui.Column(c).Gap(2).Grow(1).Shrink(1).Basis(0).MinWidth(0).AccessHidden(r.opens).Children(func() {
			uiText(c, keepWords(autospace(r.name))).FontSize(t.MD).FontWeight(600).TextColor(t.Ink).LineHeight(1.45).MinWidth(0)
			if r.line != "" {
				ink := t.InkSoft
				if r.muted {
					ink = t.InkMuted
				}
				l := uiText(c, r.line).FontSize(t.SM).TextColor(ink).LineHeight(1.45).MinWidth(0)
				if !r.open {
					l.MaxLines(2)
				}
			}
		})
		if r.opens {
			ui.Box(c).Size(14, 22).Shrink(0).AlignItems(ui.Center).Justify(ui.Center).AccessHidden(true).Children(func() {
				a.glyph(c, 14, drawChevron(t.InkMuted, r.open))
			})
		}
	})
	return r.opens && row.Clicked()
}

// listLineRow is the line on top of big work. Where its list isn't beside it the whole line opens
// it (goes says where to); beside it, it is words. It says whether it was pressed.
func (a *App) listLineRow(c *ui.Context, goes, said string, body func()) bool {
	t := a.T
	row := ui.Column(c.Key("listline")).MinWidth(0).Gap(t.S2).Padding(t.S3, 0)
	if goes == "" {
		row.Role(ui.RoleStatus).Children(body)
		return false
	}
	row.Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(spoken(a.L, said, goes)).Focusable().Radius(t.RadiusSM)
	a.rowHover(c, row, groundPage().in(t.S1, t.S3), false)
	if a.pieces.focus {
		a.pieces.focus = false
		row.Focus()
	}
	row.Children(body)
	return row.Clicked()
}

// cardFold is a card's own head as the button that folds it (D1285: a file of
// a change, a group of them): the chevron first, then what body draws. It
// returns the head, for what the caller hangs on it.
func (a *App) cardFold(c *ui.Context, label string, open bool, body func()) ui.Element {
	t := a.T
	fold := ui.Row(c.Key("fold")).Gap(t.S2).MinHeight(changesHeadH).AlignItems(ui.Center).Grow(1).Shrink(1).MinWidth(0).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label).Tooltip(label).Expanded(open).Focusable()
	fold.Children(func() {
		ink := t.InkMuted
		if fold.Hovered() {
			ink = t.Ink
		}
		a.glyph(c, 12, drawChevron(ink, open))
		body()
	})
	return fold
}

// listOpener is a count that opens its list (12 files ›), flat, a sunken
// ground under the pointer and while it is open. It returns the list's anchor.
func (a *App) listOpener(c *ui.Context, key, label string, open bool) ui.Element {
	t := a.T
	e := ui.Row(c.Key(key)).Gap(t.S1).AlignItems(ui.Center).Padding(t.S1, t.S2, t.S1, t.S1).Radius(t.RadiusSM).Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label).Expanded(open).Focusable()
	if e.Hovered() || open {
		e.Background(t.SurfaceSunken)
	}
	e.Children(func() {
		uiText(c, label).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).AccessHidden(true)
		a.glyph(c, 12, drawChevron(t.InkMuted, true))
	})
	return e
}

// listGo is a row of such a list that goes to its place. It reports a click.
func (a *App) listGo(c *ui.Context, key, label string, body func()) bool {
	t := a.T
	row := ui.Row(c.Key(key)).Gap(t.S2).Padding(t.S2, t.S3).Radius(t.RadiusSM).AlignItems(ui.Center).MinWidth(0).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label).Tooltip(label).Focusable()
	if row.Hovered() || row.Focused() {
		row.Background(t.SurfaceSunken)
	}
	row.Children(body)
	return row.Clicked()
}

// wordsFold is words cut to two lines that a press shows whole (what was
// asked, over a change). It reports a click.
func (a *App) wordsFold(c *ui.Context, key, label string, open bool, body func()) bool {
	t := a.T
	box := ui.Column(c.Key(key)).Gap(t.S1).Padding(0, t.S1).MinWidth(0).Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label).Expanded(open).Focusable()
	box.Children(body)
	return box.Clicked()
}

// restLine is the way to lines left out, a quiet row as wide as the code.
func (a *App) restLine(c *ui.Context, key, label string) bool {
	t := a.T
	row := ui.Row(c.Key(key)).FillWidth().Height(32).AlignItems(ui.Center).Padding(0, t.S4).Background(t.SurfaceSunken).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label).Focusable()
	ink := t.InkSoft
	if row.Hovered() {
		ink = t.Ink
	}
	row.Children(func() {
		uiText(c, label).FontSize(t.SM).FontWeight(600).TextColor(ink).SingleLine().AccessHidden(true)
	})
	return row.Clicked()
}
