package views

import (
	"math"
	"sync"
	"time"

	"github.com/egoist/mygo/ui"
)

// D290: the window's way between zoom levels and places (research/96;
// design/ui.md, Motion). The page is the only thing that moves: going a
// level deeper (the conversation → On hand → a task) the new page comes in
// from the trailing side while the one left recedes and fades, and the
// card you opened grows into the task's head; coming back is the reverse,
// the head going back into its card's place; one place to another (the
// places control) slides a little toward where its mark sits while the
// knob slides to it; one task to the next (the rail, ⌘⇧], j/k) is no move
// in depth: nothing travels, the task's column alone cross-fades in place
// (D343), the rail, the bar and the head's place staying put. The bar never travels with
// its page: it holds still while the words in it cross-fade, as a native
// toolbar does. Under reduced motion every page fades in place (MyGo's
// transitions do that themselves) and nothing else moves.

// navDir is the kind of move that brought the page shown.
type navDir int

const (
	navNone   navDir = iota
	navDeeper        // a level down
	navBack          // a level up
	navAcross        // a place beside the one left (sign says which side)
	navTask          // one task to another, the page staying
)

// navState remembers the page shown, to tell the next move's kind.
type navState struct {
	route Route
	from  Route // the one before it
	task  string
	set   bool
	dir   navDir
	sign  float32 // navAcross: +1 toward the trailing side, -1 the leading
	// seq counts the moves; at is when the last began.
	seq int
	at  time.Time
	// left is the task the last move left, whose card the way back to On
	// hand grows into (its Match).
	left string
	// rows counts the list's rows as this frame builds them (stagger).
	rows int
}

// navDepth is a route's zoom level: the conversation, then a place (On
// hand, Devices, Settings), then a task.
func navDepth(r Route) int {
	switch r {
	case RouteConversation:
		return 0
	case RouteTask:
		return 2
	}
	return 1
}

// navOrder is a place's slot in the places control (devices · on hand ·
// settings), so a move between places goes the way its knob goes.
func navOrder(r Route) float32 {
	switch r {
	case RouteDevices:
		return 0
	case RouteOnHand:
		return 1
	case RoutePartner, RouteSettings:
		return 2
	}
	return 1
}

// navStep notes the route of this frame and returns the move that brought
// it (the same until the next move).
func (a *App) navStep(c *ui.Context) navDir {
	n := &a.nav
	r, task := a.level(), ""
	if r == RouteTask {
		task = a.TaskID
	}
	if !n.set {
		n.route, n.task, n.set = r, task, true
		return navNone
	}
	if r == n.route && task == n.task {
		return n.dir
	}
	from := n.route
	if from == RouteTask {
		n.left = n.task
	}
	switch d0, d1 := navDepth(from), navDepth(r); {
	case r == RouteTask && from == RouteTask, r == RouteTask && a.land.task.page && from == RouteOnHand, from == RouteTask && a.landOver():
		n.dir = navTask // D1297: between the map's panel and the page the paper itself goes, nothing else travels
	case d1 > d0:
		n.dir = navDeeper
	case d1 < d0:
		n.dir = navBack
	default:
		n.dir, n.sign = navAcross, 1
		if navOrder(r) < navOrder(from) {
			n.sign = -1
		}
		if (r == RoutePartner) != (from == RoutePartner) && navOrder(r) == navOrder(from) {
			n.dir = navAcross // Settings ↔ its partner tab: a quiet cross-fade
			n.sign = 0
		}
	}
	n.route, n.task, n.from = r, task, from
	n.seq++
	n.at = c.Now()
	return n.dir
}

// navEnter is where the page comes in from for the move, and navExit where
// the page left goes. Opacity 0 (the zero) fades them; under reduced motion
// MyGo keeps only the fade.
func (a *App) navMotions(d navDir) (enter, exit ui.Motion) {
	m := a.T.Nav
	switch d {
	case navDeeper:
		return ui.Motion{X: m.Depth}, ui.Motion{X: -m.Recede}
	case navBack:
		return ui.Motion{X: -m.Recede}, ui.Motion{X: m.Depth * 0.6}
	case navAcross:
		s := a.nav.sign
		return ui.Motion{X: m.Shift * s}, ui.Motion{X: -m.Shift * 0.5 * s}
	}
	return ui.Motion{}, ui.Motion{}
}

// navAnim is the spring a move's page comes in on.
func (a *App) navAnim(d navDir) ui.Animation {
	if d == navDeeper || d == navBack {
		return a.T.Nav.Push
	}
	return a.T.Nav.Across
}

// navLanding is how long until the page shown has come to rest from the
// move that brought it, zero once it has (or when no move brought it). A
// moment of the page's own (a done card's cheer) waits for it: played as
// the page slides in, it is lost in the move, and its scaled card, shadows
// and all, is what makes a moving frame slow to paint on the CPU.
func (a *App) navLanding(c *ui.Context) time.Duration {
	if a.nav.seq == 0 || c.Preferences().ReduceMotion {
		return 0
	}
	land := a.navAnim(a.nav.dir).Spring.Duration
	if a.nav.dir == navTask {
		land = a.T.Nav.Switch
	}
	return max(0, land-c.Now().Sub(a.nav.at))
}

// pageTransition is the page's own. Its opacity comes in on a quick curve
// (EnterDur, ease-out: a spring from rest starts slowly, and a page half
// there reads as a wash); its way in is a pose on the move's spring
// (pagePose), so the bar can hold still against it. The page left stays
// opaque under it as it recedes, gone once the new one covers it: two
// pages are never washed together.
func (a *App) pageTransition(d navDir) ui.ElementTransition {
	_, exit := a.navMotions(d)
	exit.Opacity = 1
	enter := a.T.EnterDur
	if k := &a.land.task; d == navTask && k.over { // D1297: the same paper, so only its words change
		enter = panelTurn
	} else if d == navTask && k.page {
		enter = panelWords
	}
	return ui.ElementTransition{
		Duration:     enter,
		Ease:         ui.EaseOut,
		ExitDuration: a.T.Nav.Leave,
		ExitEase:     ui.EaseOut,
		Colors:       true,
		Enter:        &ui.Motion{},
		Exit:         &exit,
	}
}

// pagePose moves a page in from where the move says, once, as it is first
// built: paint only. The bar's holdBar is the same pose turned back, so the
// two cancel and the bar stays where it is.
func (a *App) pagePose(c *ui.Context, e ui.Element, sign float32) {
	if c.Preferences().ReduceMotion {
		return
	}
	d := a.nav.dir
	enter, _ := a.navMotions(d)
	seen := ui.Local(e, "posed", func() int { return -1 })
	p := ui.Pose{}
	if *seen != a.nav.seq {
		if *seen == -1 && enter.X != 0 && c.Now().Sub(a.nav.at) < 50*time.Millisecond {
			p = ui.Pose{X: enter.X * sign}
			c.Invalidate()
		}
		*seen = a.nav.seq
	}
	e.AnimatePose(p, wholeSteps(a.navAnim(d), enter.X))
}

// holdBar keeps the bar still while its page comes in (pagePose turned
// back): only the words in it cross-fade, as a native toolbar's do.
func (a *App) holdBar(c *ui.Context, bar ui.Element) { a.pagePose(c, bar, -1) }

// heroMatch is the identity an opened task shares between its card (On
// hand's row, the rail's) and its head on the task's page.
type heroMatch struct{ id string }

// heroTransition flies the task's card into its head and back (Hero).
func (a *App) heroTransition(id string) ui.ElementTransition {
	an := a.T.Nav.Hero
	return ui.ElementTransition{Animation: &an, Match: heroMatch{id}, Fly: true, Shadows: true}
}

// heroRow gives a task's row the hero's identity while it is the card the
// task would grow from (under the pointer, or the focused one, so the frame
// before the click already holds it) or goes back into (the task just
// left, as On hand comes back). Never while that task is open beside it:
// one element holds a Match at a time.
func (a *App) heroRow(row ui.Element, id string, focused bool) {
	// D343: the rail's rows never fly: from the rail, the task opened is
	// a sibling of the one shown, and its head stays where heads are.
	if a.Route == RouteTask {
		return
	}
	if focused || row.Hovered() || (a.Route == RouteOnHand && a.nav.dir == navBack && a.nav.left == id) {
		row.Transition(a.heroTransition(id))
	}
}

// stagger brings a list's row in on the list's first paint: up from Rise
// and faded, each a Stagger after the one above, for the first
// StaggerRows rows; the rows after them come with the last. A row built
// before stays as it is. Paint only (a pose).
func (a *App) stagger(c *ui.Context, e ui.Element, i int) {
	if c.Preferences().ReduceMotion {
		return
	}
	m := a.T.Nav
	shown := ui.Local(e, "staggered", func() bool { return false })
	p := ui.Pose{}
	if !*shown {
		*shown = true
		// Only while the page is coming in: a row arriving later (a new
		// task) has its own way in.
		if c.Now().Sub(a.nav.at) > 400*time.Millisecond && a.nav.seq > 0 {
			return
		}
		p = ui.Pose{Y: m.Rise, Fade: 1}
		c.Invalidate()
	}
	an := a.T.Snappy
	an.Delay = time.Duration(min(i, m.StaggerRows)) * m.Stagger
	e.AnimatePose(p, an)
}

// lookAround is the partner's small reaction as you come back to the
// conversation: its face tilts as if glancing at where you were, then
// settles on a springy clay wobble.
func (a *App) lookAround(c *ui.Context, face ui.Element) {
	if c.Preferences().ReduceMotion {
		return
	}
	seen := ui.Local(face, "looked", func() int { return -1 })
	p := ui.Pose{}
	if *seen != a.nav.seq {
		if a.nav.dir == navBack && c.Now().Sub(a.nav.at) < 50*time.Millisecond {
			p = ui.Pose{Rotate: -a.T.Nav.LookTilt, X: -2}
			c.Invalidate()
		}
		*seen = a.nav.seq
	}
	face.TransformOrigin(0.5, 1).AnimatePose(p, a.T.Nav.Look)
}

// placeKnob is the places control's knob's identity: it slides from the
// place left to the place shown.
type placeKnob struct{}

// taskSwitch is the task's column's own (D343): one task to the next at
// the same level is not a move in depth, so nothing travels. The new
// column fades in over the one left as that fades out, both on a quick
// ease-out (Switch), in place: the head's words change where they stand.
// Under reduced motion the switch is instant (switchStill).
func (a *App) taskSwitch() ui.ElementTransition {
	return ui.ElementTransition{
		Duration:     a.T.Nav.Switch,
		Ease:         ui.EaseOut,
		ExitDuration: a.T.Nav.Switch,
		ExitEase:     ui.EaseOut,
		Enter:        &ui.Motion{},
		Exit:         &ui.Motion{},
	}
}

// wholeSteps returns an, a spring, as the curve it draws, its progress
// rounded so that a pose moving dist points (either way) stands on whole
// points every frame, and ending where it comes to stand on its end. A
// page on its way so lands on whole pixels, at 1x and 2x alike, and MyGo
// folds its translation into what it paints (scene.TranslationFolder):
// its text, its pictures and the layer it fades in as are drawn as at
// rest. Between pixels, every pixel of the page is resampled each frame:
// on the CPU (the test renderer, a CI runner) the move in to On hand took
// ~45 ms a frame so, against ~13 ms on whole points; a GPU takes its
// general shader for the simple one. The way is the spring's; only its
// last fractions of a point, as it settles, go in steps. The delay stays
// an's.
func wholeSteps(an ui.Animation, dist float32) ui.Animation {
	dist = float32(math.Abs(float64(dist)))
	if dist == 0 || an.Duration > 0 {
		return an
	}
	sp := an.Spring
	key := wholeKey{sp, dist}
	wholeMu.Lock()
	d, ok := wholeDur[key]
	if !ok {
		// The last moment its rounded place is not its end: from then on
		// it stands still, and the curve ends there.
		const step = time.Millisecond
		for t := sp.SettleTime(); t > 0; t -= step {
			if math.Round((1-sp.Progress(t))*float64(dist)) != 0 {
				d = t + step
				break
			}
		}
		d = max(d, step)
		wholeDur[key] = d
	}
	wholeMu.Unlock()
	return ui.Animation{Duration: d, Delay: an.Delay, Ease: func(k float32) float32 {
		if k >= 1 {
			return 1
		}
		p := sp.Progress(time.Duration(float64(d) * float64(k)))
		return float32(math.Round(p*float64(dist))) / dist
	}}
}

// wholeDur keeps each spring's curve's length over a distance: pagePose
// asks for it every build.
type wholeKey struct {
	sp   ui.SpringOptions
	dist float32
}

var (
	wholeMu  sync.Mutex
	wholeDur = map[wholeKey]time.Duration{}
)
