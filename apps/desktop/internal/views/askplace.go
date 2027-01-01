package views

// D1291 (7): an answer goes to the question that was under the pointer, and to no other. Rows and cards that ask come,
// go and change places by themselves, on every page; Decide and the few answers that don't go through it ask here first.
// Where another question stood a moment ago nothing is answered yet: by time, whatever moves or doesn't. Such a press is never
// silent: the question it fell on is ringed and one line says that it didn't count. The web's ask-guard.ts.

import (
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// askStands is how long a question has to have stood where it is before it can be answered there.
const askStands = 600 * time.Millisecond

type askSpot struct {
	id string
	r  ui.Rect
}

type askWere struct {
	to time.Time
	l  []askSpot
}

// askPlaces is where questions stand, and stood lately, in window DIPs.
type askPlaces struct {
	now, next []askSpot
	were      []askWere
	x, y      float32
	where     string    // the page it went down on
	id        string    // the question under the pointer when it went down
	at        time.Time // when it did
	passes    int       // passes left in which an answer is that press's
	scrolled  bool
	heard     bool      // the press was asked for its question (takes)
	refused   string    // the question a press fell on that didn't count
	ringTo    time.Time // how long that is shown
	say       string    // the line that is owed
	turned    string    // the question opened whole or said short last (D1292), and when
	turnedAt  time.Time
}

// askRinged is how long a press that didn't count is seen on the question.
const askRinged = 1600 * time.Millisecond

func askAt(l []askSpot, id string, x, y float32) (mine bool, other string) {
	for _, s := range l {
		if x < s.r.X || x > s.r.X+s.r.W || y < s.r.Y || y > s.r.Y+s.r.H {
			continue
		}
		if s.id == id {
			mine = true
		} else {
			other = s.id
		}
	}
	return mine, other
}

// pass takes in what the last pass drew. Reports whether anything moved, so one more look is owed.
func (p *askPlaces) pass(now time.Time) bool {
	next := p.next
	p.next = nil
	if p.passes > 0 {
		p.passes--
	}
	same := len(next) == len(p.now)
	for i := range next {
		if !same {
			break
		}
		a, b := next[i], p.now[i]
		same = a.id == b.id && max(a.r.X-b.r.X, b.r.X-a.r.X, a.r.Y-b.r.Y, b.r.Y-a.r.Y, a.r.W-b.r.W, b.r.W-a.r.W, a.r.H-b.r.H, b.r.H-a.r.H) < 1
	}
	if p.scrolled { // the person moved the page: nothing came under the pointer by itself
		p.scrolled, p.were, p.now = false, nil, next
		return !same
	}
	if same {
		return false
	}
	if len(p.now) > 0 {
		p.were = append(p.were, askWere{to: now, l: p.now})
	}
	keep := p.were[:0]
	for _, w := range p.were {
		if now.Sub(w.to) < askStands {
			keep = append(keep, w)
		}
	}
	p.were, p.now = keep, next
	return true
}

// input is the pointer and the wheel, wherever they are in the window. It takes nothing.
func (p *askPlaces) input(ev ui.InputEvent, now time.Time) {
	switch ev.Kind {
	case ui.InputPointerDown:
		p.x, p.y, p.at, p.passes, p.heard = ev.X, ev.Y, now, 0, false
		_, p.id = askAt(p.now, "", ev.X, ev.Y)
	case ui.InputPointerUp:
		p.passes = 3
	case ui.InputKeyDown:
		p.passes = 0
	case ui.InputScroll:
		p.scrolled = true
	}
}

// refuse has it seen and said that a press didn't count: on id, or with the question gone, on nothing.
func (p *askPlaces) refuse(id string, now time.Time) {
	p.refused, p.ringTo, p.say = id, now.Add(askRinged), "ask.press.other"
	if id == "" {
		p.say = "ask.press.gone"
	}
}

// answers is takes for a press of a button: what it can't answer is seen and said.
func (a *App) answers(id string) bool {
	p := &a.asksAt
	p.heard = true
	if p.takes(id) {
		return true
	}
	p.refuse(id, a.Now())
	if p.justTurned(id) {
		p.say = "" // the same question, only longer or shorter now: ringed, not said to be another
	}
	return false
}

// askWhere is the page in front.
func (a *App) askWhere() string { return fmt.Sprint(a.Route, a.TaskID, a.oh.keep.open) }

// askLost: the question went from under a pointer that was down on it, so no button heard the press.
func (a *App) askLost() {
	p := &a.asksAt
	if p.passes != 1 || p.heard || p.id == "" {
		return
	}
	mine, other := askAt(p.now, p.id, p.x, p.y)
	if mine || p.where != a.askWhere() {
		return // it is still there, or the press led elsewhere: what was pressed is no answer
	}
	if d := a.S.Decisions[p.id]; d != nil && d.Resolved == nil && !slices.ContainsFunc(p.now, func(s askSpot) bool { return s.id == p.id }) {
		return // put off by that very press
	}
	p.refuse(other, a.Now())
	if strings.HasPrefix(p.id, "all:") {
		p.say = "ask.press.other" // the button changed, none of its questions is gone
	}
}

// askSaysRefused says it, once however often it is pressed: the same toast stays.
func (a *App) askSaysRefused(c *ui.Context) {
	p := &a.asksAt
	if p.say != "" {
		c.AddToast(ui.Toast{ID: "ask-press", Title: a.L.T(p.say), Timeout: 4 * time.Second})
		p.say = ""
	}
	if p.refused != "" {
		if left := p.ringTo.Sub(a.Now()); left > 0 {
			c.After(left)
		} else {
			p.refused = ""
		}
	}
}

// takes reports whether the press being answered now may answer id. A key, a voice and a word from elsewhere always may.
func (p *askPlaces) takes(id string) bool {
	if p.passes == 0 {
		return true
	}
	if p.id != "" && p.id != id {
		return false
	}
	if p.justTurned(id) {
		return false
	}
	// This pass has already laid id under the pointer, and the one before had another there.
	if here, _ := askAt(p.next, id, p.x, p.y); here {
		if mine, other := askAt(p.now, id, p.x, p.y); !mine && other != "" {
			return false
		}
	}
	for _, w := range p.were {
		if mine, other := askAt(w.l, id, p.x, p.y); p.at.Sub(w.to) < askStands && !mine && other != "" {
			return false
		}
	}
	return true
}

// justTurned: the press came while id's card was still growing or shrinking under it (D1292).
func (p *askPlaces) justTurned(id string) bool {
	return p.turned == id && p.at.After(p.turnedAt) && p.at.Sub(p.turnedAt) < askStands
}

// askStandsAt marks el, rounded by radius, as what holds d's answers.
func (a *App) askStandsAt(el ui.Element, d *store.DecisionState, radius float32) {
	if openAsk(d) {
		a.askSpotAt(el, d.DecisionID, radius)
	}
}

func (a *App) askSpotAt(el ui.Element, id string, radius float32) {
	inner := slices.ContainsFunc(a.asksAt.next, func(s askSpot) bool { return s.id == id && s.r.Contains(el.Bounds().X, el.Bounds().Y) }) // a card's own row of answers
	a.asksAt.next = append(a.asksAt.next, askSpot{id: id, r: el.Bounds()})
	if a.asksAt.refused != id || inner {
		return
	}
	ink := a.T.NeedsYou.Ink
	el.DrawOver(func(p *ui.Painter, r ui.Rect) {
		const out = 3
		p.Stroke(ui.Rect{X: r.X - out, Y: r.Y - out, W: r.W + 2*out, H: r.H + 2*out}, ink, radius+out, 2)
	})
}
