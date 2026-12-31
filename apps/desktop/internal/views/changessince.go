package views

import (
	"crypto/rand"
	"encoding/hex"
	"slices"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1285: 你看过之后 / Since you looked: what is worth reading again of a task's
// change, and when a file has been seen. The home keeps what was seen (core
// seen.ts); the web's twin is changes-since.ts.

const (
	seenStill = 800 * time.Millisecond // how long a file's end is on the screen before it was seen
	seenThere = 2 * time.Minute        // without a touch this long, nobody is there
	seenAway  = time.Minute            // away this long, coming back is a new visit
)

// changesSeen is one stay at a task's changes.
type changesSeen struct {
	visit   string // the client's own word for this stay
	arrived bool   // its first answer, which says what is shown, hasn't come yet
	since   bool   // only what changed since the stay before is shown
	left    time.Time
	saw     map[string]string    // files whose end stood on the screen, by version
	asked   map[string]string    // and those the home was told of
	none    bool                 // a home that keeps none
	ends    []string             // whose end stands in view, this frame
	inView  map[string]time.Time // and since when each does
	folded  map[string]bool      // of those, with lines left out at the end
	past    map[string]string    // gone past with them left out: reached, and still not seen
	atY     float32
	touched time.Time
	px, py  float32
	// The other view's files, kept while this one is shown.
	otherFiles map[string]*fileDiff
	otherTall  map[string]float32
}

// newVisit begins a stay: what changed is told against the one before it.
func (p *changesPage) newVisit() {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	p.seen.visit, p.seen.arrived = hex.EncodeToString(b), true
}

// showSince turns between what changed since they looked and all of it.
func (p *changesPage) showSince(on bool) {
	if p.seen.since == on {
		return
	}
	s := &p.seen
	if s.otherFiles == nil {
		s.otherFiles, s.otherTall = map[string]*fileDiff{}, map[string]float32{}
	}
	p.files, s.otherFiles = s.otherFiles, p.files
	p.tall, s.otherTall = s.otherTall, p.tall
	s.since = on
	p.scroll.Y, p.list = 0, false
	p.keys.here = changesHere{row: -1}
}

// readChanges takes in the change as the home tells it.
func (p *changesPage) readChanges(ans *protocol.WbAnswer) {
	s := &p.seen
	p.seq++
	if s.arrived {
		s.arrived, s.saw, s.asked, s.past = false, map[string]string{}, map[string]string{}, map[string]string{}
		moved := movedOn(ans.Look) && p.aim == ""
		if s.since {
			p.files, p.tall = map[string]*fileDiff{}, map[string]float32{}
			p.scroll.Y = 0
		} else {
			s.otherFiles, s.otherTall = nil, nil
		}
		p.showSince(moved)
	}
	if ans.Look == nil {
		p.showSince(false)
	}
}

// movedOn: the change isn't what it was when they looked; only then is there a
// choice to make.
func movedOn(l *protocol.WbLook) bool {
	return l != nil && len(l.Changed)+len(l.Fresh)+len(l.Gone) > 0
}

// toRead is what to read since they looked: what changed, what is new, and
// what they never got to; same is the rest.
func toRead(files []protocol.WbChange, l *protocol.WbLook) (read, same []protocol.WbChange) {
	for _, f := range files {
		// One that can't be told (no version) is shown, never said to be the same.
		if slices.Contains(l.Changed, f.Path) || slices.Contains(l.Fresh, f.Path) || !startsShut(f) && (f.Version == "" || slices.Contains(l.Unseen, f.Path)) {
			read = append(read, f)
		} else {
			same = append(same, f)
		}
	}
	return read, same
}

// notReached is the files whose end was never on their screen as they are now,
// on this stay or before it; one closed by rule and never opened isn't spoken
// of (closed). ok is false when it can't be told: some aren't listed, or their
// computer's Ducter is older and says no versions.
func (p *changesPage) notReached(ch *protocol.WbAnswer) (left []protocol.WbChange, closed, ok bool) {
	hand := 0
	for _, f := range ch.Files {
		if shut, set := p.folds[f.Path]; startsShut(f) && (!set || shut) {
			closed = true
			continue
		}
		hand++
		if f.Version == "" {
			return nil, closed, false
		}
		l := ch.Look
		before := l != nil && !slices.Contains(l.Changed, f.Path) && !slices.Contains(l.Fresh, f.Path) && !slices.Contains(l.Unseen, f.Path)
		if p.seen.saw[f.Path] != f.Version && p.seen.past[f.Path] != f.Version && !before {
			left = append(left, f)
		}
	}
	return left, closed, hand > 0 && ch.More == 0
}

// changesReached is what was passed by, where there was something to miss: how
// many files' ends never came on the screen, and the way to the first; else
// that every one did. It says what was shown, never that it was read.
func (a *App) changesReached(c *ui.Context, b *benchTask) {
	t, p := a.T, &b.page
	left, closed, ok := p.notReached(b.changes)
	if !ok || p.seen.none || p.scroll.MaxY <= 0 {
		return
	}
	n, first := 0, ""
	for _, f := range left {
		if _, now := p.seen.inView[f.Path]; !now && p.seen.asked[f.Path] != f.Version { // else it is about to count
			if n++; n == 1 {
				first = f.Path
			}
		}
	}
	switch {
	case n > 0:
		say := a.L.T("changes.left", n)
		if n == 1 {
			say = a.L.T("changes.left.one")
		}
		ui.Row(c.Key("left")).Margin(0, 0, 0, -t.S3).Shrink(0).Children(func() { // its words on the page's edge
			if a.button(c, say, btnText, t.ControlSM, t.BgDeep) {
				p.reveal(b.changes, first, nil)
				c.Invalidate()
			}
		})
	case len(left) == 0:
		key := "changes.reached"
		if closed {
			key = "changes.reached.open"
		}
		uiText(c, a.L.T(key)).FontSize(t.SM).TextColor(t.InkSoft).SingleLine().Shrink(0)
	}
}

// changesPoint is where the pointer stands on the page: moved, somebody is there.
func (a *App) changesPoint(p *changesPage, x, y float32, over bool) {
	if s := &p.seen; over && (x != s.px || y != s.py) {
		s.px, s.py, s.touched = x, y, a.Now()
	}
}

// changesTurn notes, once a frame, the page that went out of sight.
func (a *App) changesTurn(c *ui.Context) {
	now := a.changesNow
	if c.WindowHidden() {
		now = ""
	}
	if a.changesWas != "" && a.changesWas != now {
		a.benchOf(a.changesWas).page.seen.left = a.Now()
	}
	a.changesWas, a.changesNow = now, ""
}

// changesBack: the page is in sight; after a while away it is a new stay.
func (a *App) changesBack(c *ui.Context, task *store.Task, p *changesPage) {
	a.changesNow = task.ID
	s := &p.seen
	if s.left.IsZero() || c.WindowHidden() {
		return
	}
	away := a.Now().Sub(s.left)
	s.left, s.touched = time.Time{}, a.Now()
	if away > seenAway {
		p.newVisit()
		a.benchLoad(task)
	}
}

// changesSaw notes the files whose end was in view a moment while somebody was
// there (slow reading scrolls all the time, a flick past the end is no look at it): open, all of it shown, between the page's bar and its foot.
func (a *App) changesSaw(c *ui.Context, task *store.Task, b *benchTask) {
	p := &b.page
	s, now := &p.seen, a.Now()
	ends := s.ends
	s.ends = nil
	if p.scroll.Y != s.atY || p.keys.has && p.keys.keyed || s.touched.IsZero() {
		s.touched = now
	}
	s.atY = p.scroll.Y
	in := map[string]time.Time{}
	for _, e := range ends {
		if in[e] = now; !s.inView[e].IsZero() {
			in[e] = s.inView[e]
		}
	}
	s.inView = in
	if s.none || s.saw == nil || len(ends) == 0 || !c.WindowActive() || c.WindowHidden() || now.Sub(s.touched) > seenThere {
		return
	}
	var files []protocol.WbSeen
	wait := time.Duration(0)
	for _, f := range b.changes.Files {
		if !slices.Contains(ends, f.Path) {
			continue
		}
		version := f.Version
		if d := p.files[f.Path]; d != nil && !f.Binary {
			version = d.version
		}
		if version != "" && s.asked[f.Path] != version {
			if s.folded[f.Path] && s.past[f.Path] == version {
				continue
			}
			if left := seenStill - now.Sub(in[f.Path]); left > 0 {
				if wait == 0 || left < wait {
					wait = left
				}
				continue
			}
			if s.folded[f.Path] {
				s.past[f.Path] = version
				c.Invalidate()
				continue
			}
			files = append(files, protocol.WbSeen{Path: f.Path, Version: version})
		}
	}
	if wait > 0 {
		c.After(wait)
	}
	if len(files) == 0 {
		return
	}
	saw, asked := s.saw, s.asked
	for _, f := range files {
		asked[f.Path] = f.Version
	}
	a.wbAskHome(task.ID, protocol.WbRequest{Op: "seen", Visit: s.visit, Files: files}, func(ans *protocol.WbAnswer, code, _ string) {
		s.none = s.none || code == "unsupported"
		for _, f := range files {
			switch {
			case ans == nil: // told again when it stands still once more
				delete(asked, f.Path)
			case slices.Contains(ans.Kept, f.Path):
				saw[f.Path] = f.Version
			}
		}
	})
}

func (a *App) lookedAt(iso string) string {
	at, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		return ""
	}
	at = at.Local()
	if y, m, d := a.Now().Local().Date(); at.Year() == y && at.Month() == m && at.Day() == d {
		return a.tp("changes.looked.at", i18n.Clock(at))
	}
	return a.tp("changes.looked", a.when(at))
}

// backAsItWas is a file they saw changed that is as the base has it again.
func (a *App) backAsItWas(c *ui.Context, file string) {
	t := a.T
	ui.Row(c.Key("back:"+file)).Height(changesHeadH).Gap(t.S2).Padding(0, t.S4, 0, t.S3+12+t.S2).AlignItems(ui.Center).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, 2, 0, 0, t.Line).MinWidth(0).Children(func() {
		a.changeName(c, protocol.WbChange{Path: file}, false)
		uiText(c, a.L.T("changes.back")).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(0)
	})
}
