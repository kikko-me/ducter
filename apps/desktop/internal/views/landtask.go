package views

import (
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// A task over the map (D1297, design/land.md): the opened task itself, its talk, its question and its composer, in a panel that
// comes out of its house and goes back into it. The map stays under it as it was: it only glides aside when the house would lie
// under the panel. The route is the task's, as on its page, so every key and every way to it works as there.

type landTask struct {
	over bool // the opened task stands over the map
	page bool // it is the whole page, opened from the map: the way back leads there

	id    string // what the panel holds, until it is back in its house
	phase landPhase
	at    time.Time // when that began
	swap  time.Time // when another house was pressed
	bench bool      // its workbench was open when it came
	came  bool      // it became the page by itself, for its list: one press in, so one out

	lean, leanWas float32 // how far the map stands aside, and where it came from
	leanAt        time.Time
	leanID        string
	leanW         float32
	rose          bool // the map rolled by itself to show the house, from there to there
	roseFrom      float32
	roseTo        float32
	down          ui.Point // where the ground was pressed
	away          bool     // the question's card is away: it is the window's, and comes back when paper and map are still
	asksAt        time.Time
}

type landPhase int

const (
	panelStands landPhase = iota
	panelComes
	panelGoes
	panelToPage
	panelFromPage
)

const (
	panelEdge  = 12
	panelIn    = 420 * time.Millisecond
	panelWords = 130 * time.Millisecond // the words come while the paper settles
	panelSaid  = 140 * time.Millisecond
	panelHush  = 80 * time.Millisecond // and go before it
	panelOut   = 320 * time.Millisecond
	panelLeaf  = 200 * time.Millisecond
	panelAsks  = 160 * time.Millisecond // the card comes back where it stands
	panelTurn  = 60 * time.Millisecond  // the page's own words go first
	// landBeside is the pane from which there is room for a house beside the panel.
	landBeside = 700
)

var (
	panelEase  = ui.CubicBezier(0.22, 0.8, 0.2, 1)
	panelGlide = ui.CubicBezier(0.3, 0.05, 0.1, 1) // the map under it sets off softly: it has far to go
	panelAway  = ui.CubicBezier(0.4, 0, 0.6, 0.4)
)

// landOver: the opened task stands over the map, not on a page of its own.
func (a *App) landOver() bool { return a.Route == RouteTask && a.land.task.over }

// level is the page shown: the map's own while a task stands over it.
func (a *App) level() Route {
	if a.landOver() {
		return RouteOnHand
	}
	return a.Route
}

// landTakes says how a task about to open will stand: over the map when that is what is looked at.
func (a *App) landTakes() {
	k := &a.land.task
	wasPage := a.Route == RouteTask && k.page
	k.over = a.landShown() && a.land.scene != nil && a.land.whole // what isn't there yet has nothing to stand over
	k.page, k.came = !k.over && wasPage, false
}

// landWhole makes the opened task the page at once; landPageUp does it as one motion.
func (a *App) landWhole() {
	if k := &a.land.task; a.landOver() {
		k.over, k.page = false, true
	}
}

func (a *App) landPageUp(now time.Time, still bool) {
	if still {
		a.landWhole()
		return
	}
	a.land.task.phase, a.land.task.at = panelToPage, now
}

// landBackTo leads from the page back into the panel over the map.
func (a *App) landBackTo() {
	k := &a.land.task
	if k.came {
		k.page, k.came, a.Route = false, false, RouteOnHand
		return
	}
	k.over, k.page = true, false
	k.id, k.phase = a.TaskID, panelFromPage
	k.at = a.Now()
	k.bench = true // what is open there stays the page's own
	if k.leanID != a.TaskID {
		k.leanID = ""
	}
	if !a.landShown() {
		k.over, a.Route = false, RouteOnHand // the list, or narrowed meanwhile
	}
}

// panelRect is where the panel stands in a pane w by h.
func panelRect(w, h float32) ui.Rect {
	pw := min(w-2*panelEdge, max(420, min(640, float32(int(w*0.5)))))
	if w < landBeside { // no room for a house beside it
		pw = w - 2*panelEdge
	}
	return ui.Rect{X: w - panelEdge - pw, Y: panelEdge, W: pw, H: h - 2*panelEdge}
}

// thingOf is the thing on the map that holds a task.
func thingOf(things map[string]*protocol.ThingView, task string) *protocol.ThingView {
	var in *protocol.ThingView
	for _, x := range things {
		if x.Main == task {
			return x
		}
		for _, id := range x.Tasks {
			if id == task {
				in = x
			}
		}
	}
	return in
}

// leanNow is how far the map stands aside in this frame.
func (k *landTask) leanNow(now time.Time) (float32, bool) {
	f := float32(now.Sub(k.leanAt)) / float32(panelIn)
	if f >= 1 || k.leanAt.IsZero() {
		return k.lean, false
	}
	return k.leanWas + (k.lean-k.leanWas)*panelGlide(max(0, f)), true
}

func (k *landTask) leanTo(to float32, now time.Time, still bool) {
	if to == k.lean {
		return
	}
	k.leanWas, _ = k.leanNow(now)
	k.lean, k.leanAt = to, now
	if still {
		k.leanAt = time.Time{}
	}
}

// landTaskStep settles what the panel holds and where the map stands for it, before either is drawn.
func (a *App) landTaskStep(c *ui.Context, things map[string]*protocol.ThingView, w, h float32, now time.Time, still bool) {
	l, k := &a.land, &a.land.task
	over := a.landOver()
	switch {
	case over && (k.id == "" || k.phase == panelGoes):
		fresh := k.id == ""
		k.id, k.phase, k.at, k.bench = a.TaskID, panelComes, now, a.benchShown(a.S.Task(a.TaskID))
		if fresh {
			k.leanID = ""
		}
	case over && k.id != a.TaskID:
		k.id, k.swap, k.bench = a.TaskID, now, a.benchShown(a.S.Task(a.TaskID))
	case !over && k.id != "" && k.phase != panelGoes:
		k.phase, k.at = panelGoes, now
		k.leanTo(0, now, still)
		if k.rose && absf(l.roll.Y-k.roseTo) < 4 { // unless somebody rolled it meanwhile
			l.roll.ScrollTo(0, k.roseFrom, rollWay(still))
		}
		k.rose = false
	}
	if still && k.phase != panelStands && k.phase != panelGoes {
		k.phase = panelStands
	}
	l.open = ""
	if k.id == "" {
		return
	}
	x := thingOf(things, k.id)
	if x == nil {
		return
	}
	for i := range l.scene.Spots {
		sp := &l.scene.Spots[i]
		if sp.Kind != "thing" || sp.ID != x.ID {
			continue
		}
		cam, _, _ := l.cam(now)
		if l.near != "" {
			cam = l.to
		}
		hx, hy := float32(cam.X+(sp.X+sp.W/2)*cam.K), float32(cam.Y+(sp.Y+sp.H/2)*cam.K)-l.roll.Y
		l.openAt = ui.Point{X: hx, Y: hy}
		if !over {
			return
		}
		l.open = sp.ID
		if sp.Named == "" && !sp.Lone {
			l.openTip = "thing/" + sp.ID
		} else {
			l.openTip = ""
		}
		if k.leanID == k.id && k.leanW == w {
			return
		}
		// Said once for each house, when it opens: what happens on the map meanwhile moves nothing.
		placed := k.phase == panelFromPage || k.leanW != 0 && k.leanW != w
		k.leanID, k.leanW = k.id, w
		if w < landBeside {
			k.leanTo(0, now, true)
			return
		}
		room, half := panelRect(w, h).X, max(80, float32(sp.W*cam.K)/2)
		if l.near != "" {
			half = max(90, half)
		}
		if hx-k.lean-half <= 8 || hx-k.lean+half >= room-8 {
			k.leanTo(float32(int(max(0, hx-room*0.62))), now, still || placed)
		}
		if l.near == "" && (hy < 60 || hy > h-60) { // opened from the sidebar: it comes into view up and down too
			y := max(0, min(float32(l.scene.Height)-h, l.roll.Y+hy-h*0.45))
			if !k.rose {
				k.rose, k.roseFrom = true, l.roll.Y
			}
			k.roseTo = y
			l.roll.ScrollTo(0, y, rollWay(still || placed))
		}
		return
	}
}

func rollWay(still bool) ui.Animation {
	if still {
		return ui.Animation{}
	}
	return ui.Animation{Duration: panelIn, Ease: panelEase}
}

func span01(d, long time.Duration) float32 { return max(0, min(1, float32(d)/float32(long))) }

func mixRect(a, b ui.Rect, f float32) ui.Rect {
	m := func(x, y float32) float32 { return x + (y-x)*f }
	return ui.Rect{X: m(a.X, b.X), Y: m(a.Y, b.Y), W: m(a.W, b.W), H: m(a.H, b.H)}
}

// landTaskPanel draws the panel: one sheet of paper, and on it the opened task at the width it will have, so nothing in it moves.
func (a *App) landTaskPanel(c *ui.Context, w, h float32, now time.Time, still bool) {
	t, l, k := a.T, &a.land, &a.land.task
	if k.id == "" {
		return
	}
	at, all := panelRect(w, h), ui.Rect{W: w, H: h}
	in := now.Sub(k.at)
	box, seen, said, radius, done := at, float32(1), float32(1), t.RadiusLG, false
	lean, _ := k.leanNow(now)
	small := ui.Rect{X: l.openAt.X - lean - at.W*0.03, Y: l.openAt.Y - at.H*0.03, W: at.W * 0.06, H: at.H * 0.06}
	switch k.phase {
	case panelComes:
		box, seen, said = mixRect(small, at, panelEase(span01(in, panelIn))), span01(in, panelIn/26), span01(in-panelWords, panelSaid)
		done = in >= panelIn
	case panelGoes:
		f := span01(in-panelHush, panelOut-panelHush)
		box, seen, said = mixRect(at, small, panelAway(f)), 1-span01(in-panelOut+50*time.Millisecond, 50*time.Millisecond), 1-span01(in, panelHush)
		if in >= panelOut || still {
			k.id, k.phase, k.leanID, k.leanW = "", panelStands, "", 0
			return
		}
	case panelToPage:
		f := panelEase(span01(in-20*time.Millisecond, panelLeaf))
		box, said, radius = mixRect(at, all, f), 1-span01(in, 60*time.Millisecond), radius*(1-f)
		if in >= panelLeaf-20*time.Millisecond { // all but there: the page takes over under its words
			a.landWhole()
			c.Invalidate()
		}
	case panelFromPage:
		in -= panelTurn
		f := panelEase(span01(in, panelLeaf))
		box, said, radius = mixRect(all, at, f), span01(in-80*time.Millisecond, panelWords), radius*f
		done = in >= panelLeaf+20*time.Millisecond
	}
	if done {
		k.phase = panelStands
		box, seen, said, radius = at, 1, 1, t.RadiusLG
	}
	if f := span01(now.Sub(k.swap), 160*time.Millisecond); k.phase == panelStands && !k.swap.IsZero() && f < 1 && !still {
		said = f
		c.AnimationFrame()
	}
	if k.phase != panelStands {
		c.AnimationFrame()
	}
	task := a.S.Task(k.id)
	if task == nil {
		task = &store.Task{ID: k.id}
	}
	if k.phase == panelStands && a.landOver() {
		// Its workbench needs the room of the whole page.
		if open := a.benchShown(task); open && !k.bench {
			k.came = !a.bench.open || a.bench.owner != task.ID
			a.landPageUp(now, still)
			c.Invalidate()
		} else {
			k.bench = open
		}
	}
	name := a.houseName(task)
	if name == "" {
		name = a.L.T("task.unknown")
	}
	paper := ui.Box(c.Key("task-paper")).Absolute().Left(box.X).Top(box.Y).Size(box.W, box.H).Radius(radius).Background(t.Bg).Clip().Opacity(seen).
		Shadow(0, 0, 0, 1, t.Line).Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color).Role(ui.RoleRegion).Label(name)
	if k.phase == panelGoes || k.phase == panelToPage {
		paper.IgnoreInput(true)
	}
	paper.Children(func() {
		if said <= 0 && in < 30*time.Millisecond || k.phase == panelGoes && said <= 0 {
			return // the paper answers the press first
		}
		col := ui.Column(c.Key("in")).Absolute().Left(at.X-box.X).Top(at.Y-box.Y).Size(at.W, at.H).Opacity(said)
		a.toastsOver(col)
		a.columnsOn, a.tpage.colW, a.dsk.row = true, at.W, ui.Rect{}
		defer func() { a.columnsOn = false }()
		if a.landOver() {
			a.listLook(task)
		}
		a.markOpenSeen(task)
		col.Children(func() {
			ui.Row(c.Key("bar")).Height(52).Shrink(0).Gap(2).AlignItems(ui.Center).Padding(0, t.S2, 0, t.S4).BorderWidth(0, 0, 1, 0).BorderColor(t.Line).Children(func() {
				ui.Box(c.Key("name")).Grow(1).MinWidth(0).Children(func() {
					uiText(c, autospace(name)).Font(t.Display).FontSize(t.MD + 1).FontWeight(700).TextColor(t.Ink).SingleLine().Role(ui.RoleHeading).Tooltip(task.WholeTitle())
				})
				a.moreMenu(c, task)
				if label := a.L.T("land.task.page"); a.iconButtonTip(c, "page", label, label, t.ControlSM, btnText, drawSpread) {
					a.landPageUp(now, still)
				}
				if label := a.L.T("land.task.back"); a.iconButtonTip(c, "back", label, label+" (Esc)", t.ControlSM, btnText, drawCross) {
					a.Route = RouteOnHand
				}
			})
			ui.Column(c.Key("task:" + task.ID)).Grow(1).MinHeight(0).Children(func() {
				a.deskStanding(c, task, true)
				a.deskActs(c, task, true)
				ui.Column(c.Key("body")).Grow(1).MinHeight(0).Children(func() { a.taskBody(c, task) })
			})
		})
	})
}

// houseName is what its house is called, so the two say the same; a part of the work that isn't the work itself has its own.
func (a *App) houseName(task *store.Task) string {
	if a.S.OnHand != nil && a.S.OnHand.Things != nil {
		for i := range a.S.OnHand.Things.List {
			if x := &a.S.OnHand.Things.List[i]; x.Auto == "" && x.Name != "" && (x.Main == task.ID || len(x.Tasks) == 1 && x.Tasks[0] == task.ID) {
				return x.Name
			}
		}
	}
	return a.nameWords(task)
}

// drawSpread is two arrows to opposite corners: it takes the whole page.
func drawSpread(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		for _, s := range []float32{1, -1} {
			m.MoveTo(cx+1.7*s, cy-6.7*s).LineTo(cx+6.7*s, cy-6.7*s).LineTo(cx+6.7*s, cy-1.7*s)
			m.MoveTo(cx+6.7*s, cy-6.7*s).LineTo(cx+1.7*s, cy-1.7*s)
		}
		m.Cap(ui.RoundCap).Join(ui.RoundJoin)
		p.StrokePath(&m, 1.9, col)
	}
}
