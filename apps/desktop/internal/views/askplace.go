package views

// D1291 (7): an answer goes to the question that was under the pointer, and to no other. Rows and cards that ask come,
// go and change places by themselves, on every page; Decide and the few answers that don't go through it ask here first.
// Where another question stood a moment ago nothing is answered yet: by time, whatever moves or doesn't. The web's ask-guard.ts.

import (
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
	id        string    // the question under the pointer when it went down
	at        time.Time // when it did
	passes    int       // passes left in which an answer is that press's
	scrolled  bool
}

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
		same = a.id == b.id && absf(a.r.X-b.r.X)+absf(a.r.Y-b.r.Y)+absf(a.r.W-b.r.W)+absf(a.r.H-b.r.H) < 2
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
		p.x, p.y, p.at, p.passes = ev.X, ev.Y, now, 0
		_, p.id = askAt(p.now, "", ev.X, ev.Y)
	case ui.InputPointerUp:
		p.passes = 3
	case ui.InputKeyDown:
		p.passes = 0
	case ui.InputScroll:
		p.scrolled = true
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

// askStandsAt marks el as what holds d's answers.
func (a *App) askStandsAt(el ui.Element, d *store.DecisionState) {
	if openAsk(d) {
		a.asksAt.next = append(a.asksAt.next, askSpot{id: d.DecisionID, r: el.Bounds()})
	}
}
