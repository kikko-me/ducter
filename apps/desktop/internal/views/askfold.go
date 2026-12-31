package views

// D1292 (2): a long question leaves the conversation readable. When a question with all it carries would take most of what is on
// the screen, its card says its first lines, one line for each thing there is to know, its pictures small, and its answers;
// 看全文 / Read it all opens the rest in the same place. A question that fits is drawn as it always was. The web's ask-fold.tsx.

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// askShare is how much of the conversation a question may take before it is said short.
const askShare = 0.45

// askFold is how a question is drawn: fold, it is one that is said short; lines, how many of its words now (0: all of it).
type askFold struct {
	fold  bool
	lines int
}

func (f askFold) short() bool { return f.lines > 0 }

// foldsAsk: whether a question is said short: it takes too much, and something would really be put away.
func foldsAsk(height, room float32, lines, most int, extras bool) bool {
	return height > room*askShare && (extras || lines > most+1)
}

// wordLines is about how many lines words take at size in width: a Chinese letter is as wide as the size, the others about half.
func wordLines(s string, size, width float32) int {
	n := 0
	for _, p := range strings.Split(strings.TrimSpace(s), "\n") {
		w := float32(0)
		for _, r := range p {
			if r >= 0x2e80 {
				w += size
			} else {
				w += size * 0.52
			}
		}
		n += max(1, int((w+width-1)/width))
	}
	return n
}

// askFoldOf is how d's question is drawn in a card width wide.
func (a *App) askFoldOf(d *store.DecisionState, words string, size, width float32) askFold {
	t := a.T
	id := d.DecisionID
	if !openAsk(d) {
		if !a.open["ask-fold:"+id] {
			return askFold{}
		}
	} else {
		h := a.winH
		if h <= 0 {
			h = 760
		}
		most := a.askWordLines()
		lines := wordLines(words, size, width)
		text := func(s string, size, lead float32) float32 { return float32(wordLines(s, size, width)) * size * lead }
		height := float32(lines)*size*leadingFor(words, 1.5) + 2*t.S3 + 116 // its words, the Go's row and the default under it
		extras := false
		if pics, files := split(d.Media); len(d.Media) > 0 {
			extras = true
			height += float32(len(files)) * 56
			if len(pics) > 0 {
				sizes := make([]protocol.Size, len(pics))
				for i := range pics {
					sizes[i] = mediaItem{ref: &pics[i]}.size()
				}
				_, ph := gridSize(protocol.Grid(sizes), a.colWidth())
				height += ph + t.S2
			}
		}
		if d.Look != nil && len(d.Look.Left) > 0 {
			extras = true
			height += 28 + text(strings.Join(d.Look.Left, "\n"), t.SM, 1.45)
		}
		if d.Untrusted != nil {
			extras = true
			height += 28
		}
		if g := goesOf(d); g != nil && g.Text != "" {
			extras = true
			height += float32(len(g.Facts))*20 + 44 + text(g.Text, t.SM, 1.6)
		}
		if a.open == nil {
			a.open = map[string]bool{}
		}
		if a.open["ask-fold:"+id] = foldsAsk(height, h-ChromeH-130, lines, most, extras); !a.open["ask-fold:"+id] {
			return askFold{}
		}
	}
	if a.open["ask-whole:"+id] {
		return askFold{fold: true}
	}
	return askFold{fold: true, lines: a.askWordLines()}
}

// askWordLines is how many lines of words a short card says; one fewer in a short window.
func (a *App) askWordLines() int {
	if a.winH > 0 && a.winH < 640 {
		return 2
	}
	return 3
}

// askRestRow is the row over the answers: what else there is, by kind, and the way to it.
func (a *App) askRestRow(c *ui.Context, d *store.DecisionState, f askFold, scope string, ink ui.Color) {
	if !f.fold {
		return
	}
	t := a.T
	id := d.DecisionID
	pics, files := split(d.Media)
	type fact struct {
		words string
		found bool
	}
	var facts []fact
	n := func(key string, n int) string {
		if n == 1 {
			return a.L.T(key + ".one")
		}
		return a.L.T(key, n)
	}
	if f.short() && openAsk(d) {
		if d.Look != nil && len(d.Look.Left) > 0 {
			facts = append(facts, fact{n("ask.rest.found", len(d.Look.Left)), true})
		}
		if g := goesOf(d); g != nil && g.Text != "" {
			facts = append(facts, fact{a.L.T("ask.rest.goes"), false})
		}
		if d.Untrusted != nil {
			for _, k := range d.Untrusted.From {
				facts = append(facts, fact{a.L.T("ask.rest.from." + k), false})
			}
		}
	}
	if f.short() && len(files) > 0 {
		words := files[0].Name // which file, not only how many
		if len(files) > 1 {
			words = a.L.T("ask.rest.files", words, len(files))
		}
		facts = append(facts, fact{words, false})
	}
	// A question said short names its whole action: 好 / Go alone would agree to words that are put away.
	if goes := strings.TrimSpace(d.GoLabel); openAsk(d) && goes != "" && a.goLabel(d) == a.L.T("decision.go") {
		w := uiText(c.Key("ask-does"), autospace(a.L.T("ask.rest.does", goes))).FontSize(t.SM).FontWeight(600).TextColor(t.Ink).LineHeight(a.leading(1.45)).MinWidth(0)
		if f.short() {
			w.MaxLines(2)
		}
	}
	ui.Row(c.Key("ask-rest")).Gap(t.S3).AlignItems(ui.Center).MinWidth(0).Children(func() {
		if f.short() && len(pics) > 0 {
			show := min(len(pics), 3)
			if len(facts) > 0 {
				show = 1
			}
			ui.Row(c.Key("pics")).Gap(t.S1).Shrink(0).Children(func() {
				for i := range show {
					more := 0
					if i == show-1 {
						more = len(pics) - show
					}
					ui.Box(c.Key(pics[i].ID)).Size(44, 44).Radius(t.RadiusSM).Clip().Children(func() {
						a.mediaTile(c, "rest:"+id+":"+pics[i].ID, mediaItem{ref: &pics[i]}, 0, 0, 44, 44, more, func(from ui.Rect) {
							a.OpenViewerFrom(scope, pics[i].ID, from, pics)
						})
					})
				}
			})
		}
		if len(facts) > 0 {
			ui.Column(c.Key("facts")).Gap(1).Shrink(1).MinWidth(0).Children(func() {
				for _, x := range facts {
					w := uiText(c.Key(x.words), x.words).FontSize(t.SM).LineHeight(1.45).TextColor(ink).MinWidth(0)
					if x.found {
						w.FontWeight(600).TextColor(t.NeedsYou.Ink)
					}
				}
			})
			ui.Spacer(c)
		}
		label, chev := a.L.T("ask.rest.open"), 1
		if !f.short() {
			label, chev = a.L.T("details.hide"), 2
		}
		if a.quietButton(c, "ask-rest:"+id, label, a.decisionAbout(d), true, chev) {
			a.open["ask-whole:"+id] = f.short()
			a.asksAt.turned, a.asksAt.turnedAt = id, a.Now() // its Go moves: not answered until it has stood there
			if f.short() && scope == "conv" && a.Route == RouteConversation {
				a.seatAsk(d.Seq)
			}
			c.Invalidate()
		}
	})
}

// seatAsk: opened whole, a question is read from its first words.
func (a *App) seatAsk(seq int64) {
	for i, r := range a.rp.rows {
		if e := r.entry; e != nil && e.Living == nil && (e.FirstSeq == seq || e.Event.Seq == seq) {
			a.list.ScrollTo(i, ui.Start)
			return
		}
	}
}

// askWarns is what another AI still found and where the task came from, on a card of Tasks: its Go is the same Go.
func (a *App) askWarns(c *ui.Context, d *store.DecisionState) {
	if d.Look != nil && d.Resolved == nil {
		a.lookLine(c, "oh:"+d.DecisionID, d.Look.Left)
	}
	if d.Untrusted != nil && d.Resolved == nil {
		uiText(c.Key("untrusted"), a.untrustedLine(d.Untrusted.From)).FontSize(a.T.SM).TextColor(a.T.InkSoft).LineHeight(1.45)
	}
}
