package views

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// goesOf is what a card's Go sends from the person's account, or nil.
func goesOf(d *store.DecisionState) *protocol.GoesOut {
	if d.Write == nil {
		return nil
	}
	return d.Write.Goes
}

// goesOutBox (D1134) shows it exactly: who and what about, a quiet label
// before each, then the words whole. The question stands above, the files with it.
func (a *App) goesOutBox(c *ui.Context, d *store.DecisionState, short bool) {
	g := goesOf(d)
	if g == nil {
		return
	}
	t := a.T
	ui.Column(c.Key("goes")).Gap(t.S3).Padding(t.S3, t.S4).Radius(t.RadiusMD).Background(t.Surface).MinWidth(0).Children(func() {
		if len(g.Facts) > 0 {
			ui.Column(c.Key("facts")).Gap(2).Children(func() {
				for _, f := range g.Facts {
					ui.Row(c.Key("f:" + f.Label)).Gap(t.S2).MinWidth(0).Children(func() {
						uiText(c, f.Label).FontSize(t.SM).TextColor(t.InkSoft).Shrink(0).SingleLine()
						uiText(c, f.Value).FontSize(t.SM).FontWeight(600).TextColor(t.Ink).LineHeight(a.leading(1.45)).Grow(1).MinWidth(0).Selectable()
					})
				}
			})
		}
		if g.Text != "" {
			if len(g.Facts) > 0 {
				ui.Box(c.Key("rule")).Height(1).Background(t.LineSoft).AccessHidden(true)
			}
			if short { // D1292: two lines of its words; the rest is one press away on the same card
				uiText(c, strings.Join(strings.Fields(g.Text), " ")).FontSize(t.SM).LineHeight(a.leading(1.45)).TextColor(t.Ink).MinWidth(0).MaxLines(2)
				return
			}
			uiText(c, g.Text).FontSize(t.SM).LineHeight(a.leading(1.55)).TextColor(t.Ink).MinWidth(0).Selectable()
		}
	})
}
