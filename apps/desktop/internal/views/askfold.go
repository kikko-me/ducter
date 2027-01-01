package views

// D1292 (2): a long question leaves the conversation readable. When a question with all it carries would take most of what is on
// the screen, its card says the question itself (its asking sentences, when the home read them; else its last sentence that asks; else its
// beginning and its end), one line for each thing there is to know, its pictures small, and its answers; 看全文 / Read it all opens
// the rest in the same place. A question that fits is drawn as it always was. The web's ask-fold.tsx.

import (
	"strconv"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// askShare is how much of the conversation a question may take before it is said short.
const askShare = 0.45

// askTail is how many lines a short card says of the question's end, where the asking usually stands.
const askTail = 2

// askFold is how a question is drawn: fold, it is one that is said short; now, it is said short right now; words, its own asking
// sentences as the home read them, when those are what it says; head, else, how many lines of its beginning stand over its end (0:
// all its words); asked, the sentence of them that asks, said instead of the two ends. Only words can do for a Go nothing names.
type askFold struct {
	fold, now bool
	words     string
	asked     string
	head      int
	width     float32
	first     bool // no Go until it is opened: the way in is the one button
}

func (f askFold) short() bool { return f.now }

// ends: it is said by its beginning and its end.
func (f askFold) ends() bool { return f.head > 0 && f.asked == "" }

// cut: not all its words are there.
func (f askFold) cut() bool { return f.head > 0 || f.words != "" }

// askAction is what a question's Go does, in words, or "" when nothing but the question says it.
func (a *App) askAction(d *store.DecisionState) string {
	l := a.goLabel(d)
	if onlyAgrees(d.GoLabel) && l == a.shortGo(d.GoLabel) {
		return ""
	}
	if l != a.L.T("decision.go") {
		return l
	}
	if g := strings.TrimSpace(d.GoLabel); g != l {
		return g
	}
	return ""
}

// goOffered is what any card offers for its Go, folded, opened or never folded: the button's words, the action on a line of its own
// when the button hasn't the room for it (never cut, never left out), and whether there is a Go at all. None until the card is opened
// when that line would fill the view, or when nothing but the question says what it does and not all of that is there. Every card's
// Go goes through it (decideRowIn). The web's goOffered.
func (a *App) goOffered(d *store.DecisionState, f askFold) (label, does string, ok bool) {
	t := a.T
	plain, action := a.L.T("decision.go"), a.askAction(d)
	if action == "" {
		return plain, "", !(f.now && (f.head > 0 || f.words != "" && !d.Reversible))
	}
	width := f.width
	if width <= 0 {
		if width = min(a.colWidth()*0.84, t.BubbleMeasure) - 2*(t.S4-2); width <= 0 {
			width = 320
		}
	}
	if wordLines(action, t.MD, width-2*t.S5) <= 1 {
		return action, "", true
	}
	h := a.winH
	if h <= 0 {
		h = 760
	}
	shut := f.now || !f.fold && !a.open["ask-whole:"+d.DecisionID]
	if shut && float32(wordLines(a.L.T("ask.rest.does", action), t.SM, width))*t.SM*1.45 > h-ChromeH-130-120 {
		return plain, "", false
	}
	return plain, action, true
}

// askSentences is the question in its own asking sentences, as the home read them out of it (D1259), while the card says it in the
// task's words.
func (a *App) askSentences(d *store.DecisionState) string {
	if d.Said != "" || a.S.OnHand == nil || a.S.OnHand.Things == nil {
		return ""
	}
	for _, x := range a.S.OnHand.Things.List {
		for _, k := range x.Asks {
			if k.DecisionID == d.DecisionID {
				return k.Short
			}
		}
	}
	return ""
}

// foldsAsk: whether a question is said short: it takes too much, and something would really be put away.
func foldsAsk(height, room float32, lines, most int, extras bool) bool {
	return height > room*askShare && (extras || lines > most)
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
		most := a.askHead() + askTail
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
		if action := a.askAction(d); wordLines(action, t.MD, width-2*t.S5) > 1 {
			height += text(a.L.T("ask.rest.does", action), t.SM, 1.45)
		}
		if a.open == nil {
			a.open = map[string]bool{}
		}
		if a.open["ask-fold:"+id] = foldsAsk(height, h-ChromeH-130, lines, most, extras); !a.open["ask-fold:"+id] {
			return askFold{}
		}
	}
	f := askFold{fold: true, width: width}
	if a.open["ask-whole:"+id] {
		return f
	}
	f.now = true
	if wordLines(words, size, width) > a.askHead()+askTail {
		if f.words = a.askSentences(d); f.words == "" {
			f.head, f.asked = a.askHead(), lastQuestion(words)
		}
	}
	return f
}

// askHead is how many lines of its beginning a short card says; one fewer in a short window.
func (a *App) askHead() int {
	if a.winH > 0 && a.winH < 640 {
		return 1
	}
	return 2
}

// askEnds is a question by its beginning and its end, the cut between them. draw draws all its words, lines 0 for no limit.
// It is as tall as it is: beside something in a row, the row's own caller says how wide (Grow and Basis there are its height in
// a card's column, where they once left it none and the rest of the card was drawn over it).
func (a *App) askEnds(c *ui.Context, line float32, head int, draw func(lines int)) ui.Element {
	return ui.Column(c.Key("ask-ends")).Shrink(0).MinWidth(0).Gap(a.T.S1).Children(func() {
		draw(head)
		// Where it is cut, seen: the end is not the next line of the beginning.
		ui.Box(c.Key("cut")).Height(1).Shrink(0).Border(1, a.T.Ink.Alpha(0.22)).BorderStyle(ui.BorderDashed).AccessHidden(true)
		// The same words seen from their end: read aloud once, above.
		ui.Column(c.Key("tail")).Height(askTail * line).Shrink(0).Clip().MinWidth(0).AccessHidden(true).Children(func() {
			ui.Column(c.Key("end")).Absolute().Left(0).Right(0).Bottom(0).MinWidth(0).Children(func() { draw(0) })
		})
	})
}

// askRestRow is the row over the answers: what else there is, by kind, and the way to it.
func (a *App) askRestRow(c *ui.Context, d *store.DecisionState, f askFold, scope string, ink ui.Color) {
	if !f.fold {
		return
	}
	a.foldNow.id, a.foldNow.f = d.DecisionID, f // the answers right under it go by it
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
	if g := goesOf(d); f.short() && g != nil && openAsk(d) {
		// What goes out with the person's name on it: every file by its name.
		var names []string
		for _, m := range d.Media {
			if m.Name != "" {
				names = append(names, m.Name)
			}
		}
		if len(names) > 0 {
			facts = append(facts, fact{strings.Join(names, a.L.T("list.sep")), false})
		}
	} else if f.short() && len(files) > 0 {
		words := files[0].Name // which file, not only how many
		if len(files) > 1 {
			words = a.L.T("ask.rest.files", words, len(files))
		}
		facts = append(facts, fact{words, false})
	}
	if _, _, ok := a.goOffered(d, f); !ok && openAsk(d) && !a.replyOpen[id] {
		f.first = true
		a.foldNow.f, a.foldNow.open = f, func() { a.turnAsk(c, d, f, scope) } // the one way in stands where the Go would
	}
	said := func() {
		ui.Column(c.Key("facts")).Gap(1).Shrink(1).MinWidth(0).Children(func() {
			for _, x := range facts {
				w := uiText(c.Key(x.words), x.words).FontSize(t.SM).LineHeight(1.45).TextColor(ink).MinWidth(0)
				if x.found {
					w.FontWeight(600).TextColor(t.NeedsYou.Ink)
				}
			}
		})
	}
	// With pictures too, the words have the card's whole width and the pictures stand beside the way to the rest.
	// In a small window the pictures wait with the rest, and its row is the words and the way to it.
	if f.short() && len(facts) > 0 && a.askHead() == 1 {
		pics = nil
	}
	two := f.short() && len(pics) > 0 && len(facts) > 0
	if two {
		said()
	}
	if f.first && len(facts) == 0 && len(pics) == 0 {
		return
	}
	ui.Row(c.Key("ask-rest")).Gap(t.S3).AlignItems(ui.Center).MinWidth(0).Children(func() {
		if f.short() && len(pics) > 0 {
			show := min(len(pics), 3)
			ui.Row(c.Key("pics")).Gap(t.S1).Shrink(0).AlignItems(ui.Center).Children(func() {
				for i := range show {
					ui.Box(c.Key(pics[i].ID)).Size(44, 44).Radius(t.RadiusSM).Clip().Children(func() {
						a.mediaTile(c, "rest:"+id+":"+pics[i].ID, mediaItem{ref: &pics[i]}, 0, 0, 44, 44, 0, func(from ui.Rect) {
							a.OpenViewerFrom(scope, pics[i].ID, from, pics)
						})
					})
				}
				if more := len(pics) - show; more > 0 {
					uiText(c.Key("more"), "+"+strconv.Itoa(more)).FontSize(t.SM).FontWeight(600).TextColor(ink)
				}
			})
		}
		if len(facts) > 0 && !two {
			said()
		}
		if len(facts) > 0 || f.short() && len(pics) > 0 {
			ui.Spacer(c)
		}
		if f.first {
			return
		}
		label, chev := a.L.T("ask.rest.open"), 1
		if !f.short() {
			label, chev = a.L.T("details.hide"), 2
		}
		if a.quietButton(c, "ask-rest:"+id, label, a.decisionAbout(d), true, chev) {
			a.turnAsk(c, d, f, scope)
		}
	})
}

// turnAsk opens a question said short, or says it short again.
func (a *App) turnAsk(c *ui.Context, d *store.DecisionState, f askFold, scope string) {
	id := d.DecisionID
	a.open["ask-whole:"+id] = f.short()
	a.asksAt.turned, a.asksAt.turnedAt = id, a.Now() // its Go moves: not answered until it has stood there
	if f.short() && scope == "conv" && a.Route == RouteConversation {
		a.seatAsk(d.Seq)
	}
	c.Invalidate()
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
