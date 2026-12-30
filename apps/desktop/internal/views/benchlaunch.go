package views

// D244: the workbench's edge, and its launcher.

import (
	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// benchGrip is the workbench's left edge (D244).
func (a *App) benchGrip(c *ui.Context) {
	w := a.bench.colW
	if w <= 0 {
		w = benchWidth
	}
	a.edgeGrip(c, "bench-grip", a.L.T("wb.resize"), true, w, benchMin, benchMax, a.Local.SetBenchWidth, func() { a.Local.SetBenchWidth(0) })
}

// edgeGrip is a pane's resizable edge, the one shared grip (D161; the workbench's and the
// sidebar's, D1026): nothing at rest, a grip on hover, a darker one while dragged. Dragging sets
// the width (kept on this Mac), the arrows do it with a keyboard, a double click puts it back.
// left: the grip is the pane's left edge (dragging left widens it), else its right edge.
func (a *App) edgeGrip(c *ui.Context, key, label string, left bool, w, lo, hi float32, set func(float32), reset func()) {
	t := a.T
	g := ui.Box(c.Key(key)).Absolute().Top(0).Bottom(0).Width(10).ZIndex(2).
		Cursor(ui.CursorResizeEW).Role(ui.RoleSeparator).Label(label).Focusable()
	if left {
		g.Left(0)
	} else {
		g.Right(0)
	}
	sign := float32(1)
	if left {
		sign = -1
	}
	dx, _, dragging := g.Dragged()
	// Where the hand is, past the room the pane has too: coming back, the edge waits for it.
	at := ui.Local(g, "at", func() float32 { return w })
	held := ui.Local(g, "held", func() bool { return false })
	if *held && !dragging {
		a.Local.SaveWidths() // once, as the hand lets go
	}
	*held = dragging
	if !dragging {
		*at = w
	} else if dx != 0 {
		*at += sign * dx
		set(max(lo, min(hi, *at)))
		c.Invalidate()
	}
	switch {
	case g.DoubleClicked():
		reset()
		a.Local.SaveWidths()
	case g.Focused() && c.Shortcut(0, ui.KeyLeft):
		set(max(lo, min(hi, w-sign*24)))
		a.Local.SaveWidths()
	case g.Focused() && c.Shortcut(0, ui.KeyRight):
		set(max(lo, min(hi, w+sign*24)))
		a.Local.SaveWidths()
	}
	var ink ui.Color
	shown := true
	switch {
	case dragging || g.Focused():
		ink = t.InkMuted
	case g.Hovered():
		ink = t.Line2
	default:
		shown = false
	}
	if shown {
		g.Draw(func(p *ui.Painter, r ui.Rect) {
			x := r.X + 3
			if !left {
				x = r.X + r.W - 7
			}
			p.Fill(ui.Rect{X: x, Y: r.Y + r.H/2 - 20, W: 4, H: 40}, ink, 2)
		})
	}
}

// benchLauncher is the open workbench with nothing to show: what can show
// up here, and when, as clay tiles; a page with something is raised and
// opens it. Never a blank, never closing on its own.
func (a *App) benchLauncher(c *ui.Context, task *store.Task) {
	t := a.T
	tabs := a.benchTabs(task)
	type tile struct {
		tab, title, when string
		mark             func(ui.Color) func(*ui.Painter, ui.Rect)
	}
	tiles := []tile{
		{"changes", a.L.T("wb.tab.changes_files"), a.L.T("wb.launcher.files"), drawFolder},
		{"preview", a.L.T("wb.tab.preview"), a.L.T("wb.launcher.preview"), drawWindowMark},
		{"browser", a.L.T("wb.tab.browser"), a.L.T("wb.launcher.browser"), drawGlobe},
		{"phone", a.L.T("wb.tab.phone"), a.L.T("wb.launcher.phone"), drawPhoneMark},
		{"made", a.L.T("wb.tab.made"), a.L.T("wb.launcher.made"), drawPicture},
	}
	ui.Row(c.Key("bench-head")).Padding(t.S3, t.S4).Gap(t.S2).AlignItems(ui.Center).MinHeight(56).Children(func() {
		uiText(c, a.L.T("wb.launcher")).FontSize(t.MD).FontWeight(800).TextColor(t.Ink)
		ui.Spacer(c)
		if a.button(c, a.L.T("wb.close"), btnText, t.ControlSM, t.BgDeep) {
			a.benchHide(task)
		}
	})
	ui.Scroll(c.Key("bench-launch")).Grow(1).MinHeight(0).Children(func() {
		ui.Column(c).Padding(t.S2, t.S4, t.S5, t.S4).Gap(t.S3).Children(func() {
			// The partner waits on its bench for something to show.
			ui.Row(c.Key("wait")).Justify(ui.Center).Padding(t.S2, 0, t.S3, 0).Children(func() {
				stillFace(c, "wait-face", theme.Waiting, 88)
			})
			for _, x := range tiles {
				on := contains(tabs, x.tab)
				card := ui.Row(c.Key("tile:"+x.tab)).Gap(t.S3).Padding(t.S3+2, t.S4).AlignItems(ui.Center).Radius(t.RadiusLG).Label(x.title)
				// White clay; a page with something is raised and opens.
				card.Background(t.Surface)
				if on {
					card.Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color).Cursor(ui.CursorPointer).Role(ui.RoleButton).Focusable()
					if card.Hovered() {
						card.Background(t.SurfaceRaised)
					}
				} else {
					card.Shadow(0, 2, 0, 0, t.Line)
				}
				card.Children(func() {
					ink := t.InkMuted
					if on {
						ink = t.Ink
					}
					ui.Box(c.Key("m")).Size(40, 40).Shrink(0).Radius(t.RadiusSM).Background(t.Sunken).AlignItems(ui.Center).Justify(ui.Center).Children(func() {
						a.glyph(c, 20, x.mark(ink))
					})
					ui.Column(c.Key("w")).Grow(1).MinWidth(0).Gap(2).Children(func() {
						w := uiText(c, x.title).FontSize(t.MD).FontWeight(700)
						if !on {
							w.TextColor(t.InkSoft)
						}
						uiText(c, x.when).FontSize(t.SM).TextColor(t.InkMuted)
					})
				})
				if on && card.Clicked() {
					a.bench.tab = x.tab
					a.benchLoad(task)
				}
			}
		})
	})
}

// drawWindowMark is a page in a window: a frame with its bar.
func drawWindowMark(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		s := r.W / 16
		p.Stroke(ui.Rect{X: r.X + 2*s, Y: r.Y + 3*s, W: 12 * s, H: 10 * s}, col, 2*s, 1.5)
		p.Line(r.X+2*s, r.Y+6*s, r.X+14*s, r.Y+6*s, 1.5, col)
	}
}

// drawPhoneMark is a phone: a tall rounded frame and its speaker.
func drawPhoneMark(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		s := r.W / 16
		p.Stroke(ui.Rect{X: r.X + 4.5*s, Y: r.Y + 1.5*s, W: 7 * s, H: 13 * s}, col, 2*s, 1.5)
		p.Line(r.X+7*s, r.Y+3.6*s, r.X+9*s, r.Y+3.6*s, 1.5, col)
	}
}
