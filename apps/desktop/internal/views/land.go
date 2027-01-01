package views

import (
	"math"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/land"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
	"github.com/wey-gu/ducter/apps/desktop/internal/zhbreak"
)

// All tasks as a map (D1288, design/land.md): the same things as the list, each
// standing in a spot of its own. The home keeps who stands where; internal/land
// works the page out as the web does; this file draws it in one pass, puts what
// can be pressed over it, and says the words at their own size. Going near a
// place is one transform of that drawing. Nothing asks for a frame while
// nothing moves.

type landState struct {
	art    landArt
	scene  *land.Scene
	plan   *land.Plan
	kept   map[string]*land.Plan // how it was laid out when last seen, by window
	w, h   float32
	rows   int
	cardH  float32
	cardOf string  // whose card that was
	roomH  float32 // the tallest it has been since the page was opened
	card   bool    // the first question's card is being drawn: small buttons, small pictures
	cardW  float32 // and how wide its words may be
	roll   ui.ScrollState

	near     string // the place that is open, "" the whole land
	was      string
	from, to land.Cam
	since    time.Time
	grounds  []string // the part held of each ground, "" where another hides it
	order    []int    // the sprites as they are painted
	pressed  string
	pressAt  time.Time
	freeAt   time.Time
	up       string   // the question that is up: it stays until it is answered, put off, gone or turned
	next     *landArt // the sky that comes, while it is made ready (skyNow)
	nextAt   time.Time
	coming   *landState // the land under it, only to be drawn
	headW    float32    // the size of what the page says first
	headH    float32
	held     map[[2]int]bool // the rows places had when the page was opened
	stayed   bool            // the person has not looked away since the home was told
	tip      string          // what the pointer or the keyboard is on
	looked   bool
	paints   int  // how often it was drawn
	calm     bool // under reduced motion
	names    map[string][]string

	m      landMoments
	before *land.Scene // as it stood before what changed
	whole  bool        // it stands: every shape of it can be drawn

	task    landTask // the task that stands over it (landtask.go)
	open    string   // whose house that is
	openTip string   // named while it is open, though no name stands under it
	openAt  ui.Point // where the house is in the pane, were it not aside
	aside   float32  // how far all of it stands aside in this frame
	wide    float32  // how far its ground goes on past the pane
	holder  float32  // how much of the partner is gone: with its question, while a task is open

	packed, packing bool // the home's index was asked for
	packFail        time.Time
	awaits          time.Time // Show the map was pressed and its shapes aren't here yet
	turned          time.Time // when the list became the map, or the map the list
	left            time.Time // when the page was left
	warmed          time.Time
	warmFor         *protocol.LandView
}

const (
	landWay  = 620 * time.Millisecond
	landFade = 220 * time.Millisecond
	landDown = 90 * time.Millisecond
	landUp   = 260 * time.Millisecond
)

var landEase = ui.CubicBezier(0.3, 0, 0.1, 1)

// landKnown: the home keeps a map. An older one isn't asked, and no switch shows.
func (a *App) landKnown() bool {
	return a.S.KnowsLand && a.S.OnHand != nil && a.S.OnHand.Things != nil
}

// landHere: All tasks can be the map now: not narrowed, not finding, no Auto's page.
func (a *App) landHere() bool {
	return a.level() == RouteOnHand && a.landKnown() && a.oh.keep.open == "" && a.narrowedTo() == "" && !a.finding()
}

func (a *App) landShown() bool { return a.landHere() && a.Local.BoardLand() }

// landTell keeps the home told, on this socket, whether this Mac has the map on and whether it is looked at,
// and lets go of the pictures once it isn't.
func (a *App) landTell(hidden bool) {
	on := a.landShown()
	// Who has the map on is sent what stands on it on every page, as the web is: only then is it there at once on the way back,
	// from a task's page too, which had nothing to go back to (D1310).
	if tell := a.S.KnowsLand && a.Local.BoardLand(); tell != a.S.LandTold && a.Status == client.Connected && a.Send != nil {
		if a.S.LandTold = tell; tell {
			a.land.looked = false
		}
		_ = a.Send(protocol.LandShow{T: "land_show", On: tell})
	}
	if m := &a.land.m; hidden && m.left.IsZero() && m.knew != nil {
		m.left = a.Now()
		a.landKeepSeen(m.left)
	}
	if look := on && !hidden; look != a.land.looked && a.Status == client.Connected && a.Send != nil {
		a.land.looked = look
		_ = a.Send(protocol.ThingsLook{T: "things_look", On: look, Again: look && a.land.stayed})
	}
	if k := &a.land.task; !on && k.id != "" {
		was := *k
		if *k = (landTask{over: k.over, page: k.page, came: k.came}); k.page { // where the map stood for it, for the way back
			k.lean, k.leanID, k.leanW, k.rose, k.roseFrom, k.roseTo = was.lean, was.leanID, was.leanW, was.rose, was.roseFrom, was.roseTo
		}
	}
	a.land.stayed = on && !hidden && (a.land.stayed || a.land.looked)
	a.landLeft(on)
}

// landHold is how long the map stands behind another page as it was left: the same place, the same pictures, the first frame.
// Its pixels are only mapped from disk, so what that keeps is the arrangement and what the graphics card made of them.
const landHold = 15 * time.Minute

func (a *App) landLeft(on bool) {
	l := &a.land
	switch {
	case on:
		l.left = time.Time{}
	case l.scene == nil || a.landTurning(a.Now()) > 0: // still going
	case l.left.IsZero():
		a.landKeepSeen(a.Now())
		l.left = a.Now()
		// What happens meanwhile is told on coming back, as after any absence.
		l.m, l.next, l.coming, l.up, l.before, l.tip, l.pressed = landMoments{}, nil, nil, "", nil, "", ""
		l.since = time.Time{}
		if !a.Local.BoardLand() {
			l.near, l.was, l.to = "", "", land.Cam{K: 1}
		}
	case a.Now().Sub(l.left) > landHold:
		*l = landState{art: landArt{pack: l.art.pack, gen: l.art.gen + 1}, kept: l.kept, looked: l.looked, packed: l.packed, left: l.left, task: l.task}
	}
}

// landWarm has the map's pictures ready before it is looked at: for who has the map on, on any page, once things are quiet.
func (a *App) landWarm(c *ui.Context, w, h float32) {
	l, now := &a.land, c.Now()
	if a.S.OnHand == nil || a.S.OnHand.Land == nil || a.landShown() || a.Status != client.Connected || !a.landKnown() {
		return
	}
	if !a.Local.BoardLand() {
		if a.landHere() && l.art.pack == nil { // the way to it is offered here: its index and its shapes
			l.art.sky(a.landSky())
			a.landPack()
			a.landSoft(&l.art)
		}
		return
	}
	if l.warmFor == a.S.OnHand.Land || l.scene != nil && !l.left.IsZero() && now.Sub(l.left) < 3*time.Second {
		return
	}
	if l.warmed.IsZero() || now.Sub(l.warmed) > time.Minute {
		l.warmed = now // from now on, two quiet seconds
	}
	if d := 2*time.Second - now.Sub(l.warmed); d > 0 {
		c.After(d)
		return
	}
	l.art.sky(a.landSky())
	pack := a.landPack()
	if pack == nil || !a.landSoft(&l.art) {
		c.After(21 * time.Second)
		return
	}
	l.warmFor, l.warmed = a.S.OnHand.Land, time.Time{}
	if l.scene == nil {
		a.landLay(w, h, nil, now, true)
	}
}

// landWide is how wide All tasks' pane is, whatever page is shown.
func (a *App) landWide() float32 {
	if a.sidebarStands() {
		return a.winW - a.sideW(a.winW)
	}
	return a.winW
}

func (a *App) landSky() string {
	if a.T.Dark {
		return "night"
	}
	return "day"
}

// landTurn is how long the list takes to become the map, and back.
const landTurn = 300 * time.Millisecond

// landTurning is how much of that is still to go, 0 when it is done.
func (a *App) landTurning(now time.Time) float32 {
	if a.land.turned.IsZero() {
		return 0
	}
	return max(0, 1-float32(now.Sub(a.land.turned))/float32(landTurn))
}

// landSwitch is the way between the list and the map, in the bar.
func (a *App) landSwitch(c *ui.Context) {
	if !a.landHere() {
		return
	}
	on, word := a.Local.BoardLand(), "land.show"
	if on {
		word = "land.list"
	}
	l, now := &a.land, c.Now()
	if !l.awaits.IsZero() {
		// The press was heard; until the map's shapes are here the list stays whole. The app brings them, so only a set it
		// doesn't know, or a build without one, comes by here.
		a.busyButton(c, a.L.T(word), "", a.T.ControlSM, a.T.Bg)
		l.art.sky(a.landSky())
		switch pack := a.landPack(); {
		case on:
			l.awaits = time.Time{}
		case pack != nil && a.landSoft(&l.art):
			a.landTurnTo(c, true)
		case !l.packFail.IsZero() && pack == nil || !l.art.fail.IsZero() || now.Sub(l.awaits) > 8*time.Second:
			l.awaits = time.Time{}
			a.toast(a.L.T("land.lost"))
			c.Invalidate()
		default:
			c.After(8*time.Second + time.Millisecond - now.Sub(l.awaits))
		}
		return
	}
	if !a.button(c, a.L.T(word), btnText, a.T.ControlSM, a.T.Bg) {
		return
	}
	l.art.fail, l.packFail = time.Time{}, time.Time{}
	if !on {
		l.art.sky(a.landSky())
		if a.landPack() == nil || !a.landSoft(&l.art) {
			l.awaits = now
			c.Invalidate()
			return
		}
	}
	a.landTurnTo(c, !on)
}

func (a *App) landTurnTo(c *ui.Context, on bool) {
	a.land.awaits = time.Time{}
	if a.landOver() {
		a.Route, a.land.task = RouteOnHand, landTask{}
	}
	a.Local.SetBoardLand(on)
	if !c.Preferences().ReduceMotion {
		a.land.turned = c.Now()
	}
	c.Invalidate()
}

// landGone is how long what leaves takes: it is gone before the other comes, so two titles are never in one frame.
const landGone = 80 * time.Millisecond

// landFaces is how much of the one that leaves and the one that comes is seen.
func (a *App) landFaces(now time.Time) (out, in float32) {
	turning := a.landTurning(now)
	if turning == 0 {
		return 0, 1
	}
	at, gone := (1-turning)*float32(landTurn), float32(landGone)
	return max(0, 1-at/gone), landEase(max(0, (at-gone)/(float32(landTurn)-gone)))
}

// landList is how much of the list is seen.
func (a *App) landList(now time.Time) float32 {
	out, in := a.landFaces(now)
	if a.landTurning(now) > 0 && a.landShown() {
		return out
	}
	return in
}

type landAsk struct {
	id, key, name, ask string
	keep               string
	d                  *store.DecisionState
	open               func()
}

// thingTask is the task a press opens: what asks, else the work itself; once that no longer is as the house says, the part of
// it that is, so the two agree.
func (a *App) thingTask(x *protocol.ThingView) string {
	for _, q := range x.Asks {
		if q.TaskID != "" {
			return q.TaskID
		}
	}
	main := x.Main
	if main == "" && len(x.Tasks) > 0 {
		main = x.Tasks[0]
	}
	if x.Checking || x.State != "working" && x.State != "waiting" {
		return main
	}
	is := func(id string) bool {
		t := a.S.Task(id)
		return t != nil && (x.State == "working" && t.Attention() == protocol.Working || x.State == "waiting" && t.Attention() == protocol.Blocked)
	}
	if !is(main) {
		for _, id := range x.Tasks {
			if is(id) {
				return id
			}
		}
	}
	return main
}

func (a *App) openThing(x *protocol.ThingView, task string) {
	if x.Auto != "" {
		a.openKeep(x.Auto)
	} else if task != "" {
		a.OpenTask(task)
	}
}

// landAsks is what needs the person: the home's one answer, in the list's order.
func (a *App) landAsks() []landAsk {
	stops, out := a.needStops(a.S.Board()), []landAsk{}
	taken := map[string]bool{}
	things := a.S.OnHand.Things.List
	for i := range things {
		x := &things[i]
		if x.State != "needs_you" {
			continue
		}
		asks := x.Asks
		if len(asks) == 0 {
			asks = []protocol.ThingAsk{{}}
		}
		for _, q := range asks {
			d, task := a.S.Decisions[q.DecisionID], q.TaskID
			if answered(d) {
				continue
			}
			if task == "" {
				task = a.thingTask(x)
			}
			l := landAsk{id: x.ID, keep: x.Auto, key: "x:" + x.ID, name: x.Name, d: d, open: func() { a.openThing(x, task) }}
			switch {
			case q.TaskID != "":
				l.key = "t:" + q.TaskID
			case q.DecisionID != "":
				l.key = "d:" + q.DecisionID
			}
			switch {
			case d != nil:
				l.ask = a.questionOf(d)
			case q.Short != "":
				l.ask = q.Short
			default:
				l.ask = a.thingSays(x)
			}
			taken[l.key], taken["k:"+x.Auto] = true, true
			out = append(out, l)
		}
	}
	for _, s := range stops { // the partner's own, no thing's
		if s.dec == nil || s.task != nil || s.keep != "" || taken[s.key] || answered(s.dec) {
			continue
		}
		d := s.dec
		out = append(out, landAsk{key: s.key, name: a.S.PersonaName, ask: a.questionOf(d), d: d, open: func() { a.oh.askOpen = d.DecisionID; a.Local.SetBoardLand(false) }})
	}
	turn := func(l landAsk) int {
		for i, s := range stops {
			if s.key == l.key || (l.d != nil && s.dec == l.d) || (l.keep != "" && s.keep == l.keep) {
				return i
			}
		}
		return len(stops)
	}
	slices.SortStableFunc(out, func(x, y landAsk) int { return turn(x) - turn(y) })
	if at := slices.IndexFunc(out, func(l landAsk) bool { return l.key == a.land.up }); at > 0 {
		out = append(slices.Clone(out[at:]), out[:at]...)
	}
	a.land.up = ""
	if len(out) > 0 {
		a.land.up = out[0].key
	}
	return out
}

func (a *App) thingSays(x *protocol.ThingView) string {
	switch x.State {
	case "needs_you":
		if len(x.Asks) > 0 && x.Asks[0].Act != "" {
			return a.L.T("land.st.act", x.Asks[0].Act)
		}
		return a.L.T("land.st.needs")
	case "working":
		if x.Doing != "" {
			return x.Doing
		} else if x.Checking {
			return a.L.T("land.st.checking")
		}
		return a.L.T("land.st.working")
	case "waiting":
		w := x.Wait
		switch {
		case w == nil:
		case w.Aside:
			return a.L.T("land.wait.aside")
		case w.Line != "":
			return w.Line
		case w.What != "":
			return a.L.T("land.wait.for", w.What)
		case w.At != "":
			if at, err := time.Parse(time.RFC3339, w.At); err == nil {
				return a.L.T("land.wait.at", a.when(at))
			}
		}
	case "stopped":
		if x.Left {
			return a.L.T("land.st.left")
		}
	}
	return a.thingState(x)
}

// thingState is the same in a word, where the whole line has no room.
func (a *App) thingState(x *protocol.ThingView) string {
	switch x.State {
	case "needs_you":
		return a.L.T("land.st.needs")
	case "working":
		if x.Checking {
			return a.L.T("land.st.checks")
		}
		return a.L.T("land.st.working")
	case "waiting":
		return a.L.T("land.wait.some")
	case "stopped":
		return a.L.T("land.st.stopped")
	case "failed":
		return a.L.T("land.st.failed")
	}
	return a.L.T("land.st.done")
}

// landReady works the page out for a pane w by h, and says whether it can stand: once its shapes are here, long before its
// pictures are.
func (a *App) landReady(w, h float32, asks []landAsk, now time.Time, still bool) bool {
	l := &a.land
	l.art.sky(l.skyNow(a.landSky(), now))
	if a.S.OnHand.Land == nil || a.landPack() == nil || w < 300 || h < 200 {
		return false
	}
	return a.landLay(w, h, asks, now, still)
}

func (a *App) landLay(w, h float32, asks []landAsk, now time.Time, still bool) bool {
	l, view, pack, env := &a.land, a.S.OnHand.Land, a.land.art.pack, a.land.art.env
	things, autos := map[string]*protocol.ThingView{}, map[string]string{}
	for i := range a.S.OnHand.Things.List {
		x := &a.S.OnHand.Things.List[i]
		things[x.ID] = x
		if x.Auto != "" && (x.State == "needs_you" || x.State == "working") {
			autos[x.Auto] = x.State
		}
	}
	ids := []string{}
	for _, q := range asks {
		id := q.id
		if q.keep != "" {
			id = "auto:" + q.keep
		}
		ids = append(ids, id)
	}
	in := land.PlanIn{Land: view, W: float64(w), H: float64(h), Asks: len(asks) > 0, Cause: a.landCause() != nil}
	rows := 0
	for _, s := range view.Seats {
		rows = max(rows, s.At[1]+1)
	}
	key := strconv.Itoa(int(w)) + "/" + strconv.Itoa(int(h))
	if l.w != w || l.h != h {
		l.before, l.whole = nil, false
		was := l.kept[key]
		if l.kept == nil || len(l.kept) > 6 { // a dragged edge passes hundreds of sizes
			l.kept = map[string]*land.Plan{}
		}
		l.plan, l.w, l.h, l.rows, l.near, l.held = land.Again(in, was), w, h, rows, "", land.HeldRows(view)
		l.from, l.to, l.since = land.Cam{K: 1}, land.Cam{K: 1}, time.Time{}
		l.kept[key] = l.plan
	} else if l.plan != nil {
		l.plan = land.NewPlan(in, l.plan)
		l.kept[key] = l.plan
	}
	is := land.In{Land: view, Things: things, Pack: pack, Env: env, W: float64(w), H: float64(h), Autos: autos, Asks: ids, Cause: in.Cause, Rows: l.rows, Held: l.held, Plan: l.plan, CardH: float64(l.cardH), RoomH: float64(l.roomH)}
	if a.skyTurns(is, now, still) {
		l.skyChange(now, still)
		is.Env = l.art.env
	}
	l.scene = land.New(is)
	if _, ok := l.scene.Boxes[l.near]; !ok {
		l.near = "" // the place that was open has nothing left
	}
	var names map[string]float64
	l.order, l.grounds, names = l.needs(l.scene, pack, is.Env, float64(w))
	soft, all := a.landSoft(&l.art), a.landFetch(&l.art, names)
	l.whole = soft || all
	if !l.whole {
		return false
	}
	rests := now.Sub(l.since) > landWay
	if l.near != "" && rests {
		full := map[string]float64{}
		for i := range l.scene.Sprites {
			if x := &l.scene.Sprites[i]; x.Place == l.near && x.E.Full != nil {
				full[l.fullSheet(pack, x)] = 0
				names[l.fullSheet(pack, x)] = 0
			}
		}
		a.landFetch(&l.art, full)
	}
	if rests && all {
		l.art.settle(names)
	}
	return true
}

// needs is how a scene is drawn: its sprites from the back, the part of each ground that shows, and the sheets all that takes.
func (l *landState) needs(s *land.Scene, pack *land.Pack, env string, w float64) (order []int, grounds []string, names map[string]float64) {
	// How far each stands from what asks first: the order they are asked for in.
	names = map[string]float64{}
	eye := land.Point{X: w / 2, Y: float64(l.h) / 3}
	if len(s.Bubbles) > 0 {
		eye = land.Point{X: s.Bubbles[0].X, Y: s.Bubbles[0].Y}
	}
	add := func(x *land.Sprite, d float64) {
		n := l.sheet(pack, x)
		if was, ok := names[n]; !ok || d < was {
			names[n] = d
		}
	}
	for i := range s.Sprites {
		x := &s.Sprites[i]
		order = append(order, i)
		add(x, 1+math.Hypot(x.X-eye.X, x.Y-eye.Y))
	}
	for i := range s.Peek {
		add(&s.Peek[i], 1)
	}
	near := pack.Ground["near"].File(env) // the one that is solid to its edges
	for i, x := range s.Tiles {
		n := ""
		if !slices.ContainsFunc(s.Tiles[i+1:], func(o land.Tile) bool { // a later one hides it whole
			return o.F == near && o.X <= 0 && o.Y <= 0 && o.X+o.W >= w && o.Y+o.H >= s.Height
		}) {
			n = groundName(x, s.Height)
			names[n] = 0
		}
		grounds = append(grounds, n)
	}
	slices.SortStableFunc(order, func(i, j int) int {
		x, y := &s.Sprites[i], &s.Sprites[j]
		if x.Layer != y.Layer {
			return x.Layer - y.Layer
		}
		return x.Z - y.Z
	})
	return order, grounds, names
}

func quietly(name string, rest bool) string {
	if rest {
		return name + "|rest"
	}
	return name
}
func (l *landState) sheet(p *land.Pack, x *land.Sprite) string {
	return quietly(p.Sheets[x.E.S].F, x.Rest)
}
func (l *landState) fullSheet(p *land.Pack, x *land.Sprite) string {
	return quietly(p.Sheets[x.E.Full.S].F, x.Rest)
}

func (a *App) landCause() *protocol.WaitCause {
	if a.S.OnHand.Truth == nil {
		return nil
	}
	var out *protocol.WaitCause
	for i := range a.S.OnHand.Truth.Causes {
		if c := &a.S.OnHand.Truth.Causes[i]; c.Kind != "limit" && (out == nil || len(c.Tasks) > len(out.Tasks)) {
			out = c
		}
	}
	return out
}

func (l *landState) cam(now time.Time) (land.Cam, float64, bool) {
	f := float32(now.Sub(l.since)) / float32(landWay)
	if l.since.IsZero() || f >= 1 {
		return l.to, 1, false
	}
	e := float64(landEase(max(f, 0)))
	mix := func(a, b float64) float64 { return a + (b-a)*e }
	return land.Cam{X: mix(l.from.X, l.to.X), Y: mix(l.from.Y, l.to.Y), K: mix(l.from.K, l.to.K)}, e, true
}

func (l *landState) go_(place string, now time.Time, still bool) {
	l.from, _, _ = l.cam(now)
	l.was, l.near, l.since, l.tip = l.near, place, now, ""
	l.to = land.Cam{K: 1}
	if b, ok := l.scene.Boxes[place]; ok {
		l.to = land.CamFor(b, l.scene.S, float64(l.w), float64(l.h), float64(l.roll.Y), strings.HasPrefix(place, "auto:"))
	}
	if still {
		l.since = now.Add(-landWay)
	}
}

// landEsc goes back to the whole land from a place.
func (a *App) landEsc() bool {
	if a.landOver() || !a.landShown() || a.land.near == "" || a.land.scene == nil {
		return false
	}
	a.land.go_("", a.Now(), false)
	return true
}

// landPane is the map in All tasks' place; false: the list, until it is ready.
func (a *App) landPane(c *ui.Context, w, h float32) bool {
	// One goes, then the other comes: while they change both are on the page, never both to be seen.
	turning := a.landTurning(c.Now())
	if !a.landShown() && (turning == 0 || a.land.scene == nil || !a.landHere()) {
		return false
	}
	out, in := a.landFaces(c.Now())
	if !a.landShown() {
		in = out
	}
	root := ui.Box(c.Key("land")).Clip()
	if turning > 0 {
		c.AnimationFrame()
		root.Absolute().Left(a.winW-w).Top(0).Size(w, h).Opacity(in)
	} else {
		root.Grow(1).MinWidth(0).MinHeight(0)
	}
	return a.landStands(c, root, w, h) && turning == 0
}

func (a *App) landStands(c *ui.Context, root ui.Element, w, h float32) bool {
	asks := a.landAsks()
	pane := ui.Local(ui.Box(c.Key("land-size")).Height(0), "size", func() ui.Rect { return ui.Rect{W: w, H: h} })
	if !a.landReady(pane.W, pane.H, asks, c.Now(), c.Preferences().ReduceMotion) {
		if k := &a.land.task; a.landOver() && k.phase == panelFromPage {
			k.over, a.Route = false, RouteOnHand // asked for the map: it comes, the task back in its house
		}
		a.landWhole() // D1297: nothing left to stand over
		*pane = ui.Rect{W: w, H: h}
		if !a.land.packFail.IsZero() && a.land.art.pack == nil || !a.land.art.fail.IsZero() {
			c.After(21 * time.Second) // the list meanwhile, and the pictures asked for again
			return false
		}
		a.landFirst(c, root, asks)
		return true
	}
	if !a.land.art.fail.IsZero() {
		c.After(21 * time.Second) // what didn't come stands out of focus, and is asked for again
	}
	root.Background(a.T.Bg)
	if r := root.Bounds(); r.W > 0 && (absf(r.W-pane.W) > 0.5 || absf(r.H-pane.H) > 0.5) {
		*pane = ui.Rect{W: r.W, H: r.H}
		c.Invalidate()
	}
	a.landNews(c, asks)
	a.toastsOver(root).Children(func() { a.landView(c, pane.W, pane.H, asks) })
	return true
}

// landFirst is the ground and its light, before anything is known of what stands there.
func (a *App) landFirst(c *ui.Context, root ui.Element, asks []landAsk) {
	t := a.T
	top, low := ui.Hex("#f3eee3"), ui.Hex("#b0ce99")
	if t.Dark {
		top, low = ui.Hex("#262b3e"), ui.Hex("#406473")
	}
	root.Draw(func(p *ui.Painter, r ui.Rect) {
		p.Fill(r, low, 0)
		p.FillGradient(ui.Rect{X: r.X, Y: r.Y, W: r.W, H: r.H * 0.14}, ui.LinearGradient{From: top, To: low, Angle: 180}, 0)
	}).Children(func() {
		if len(asks) > 0 {
			uiText(c, a.L.N("land.say.needs", len(asks), strconv.Itoa(len(asks)))).Absolute().Left(t.S5).Top(t.S4).Font(t.Display).FontSize(t.XXL - 2).FontWeight(700).TextColor(t.Ink).SingleLine()
		}
	})
}

func absf(v float32) float32 { return float32(math.Abs(float64(v))) }

func (a *App) landView(c *ui.Context, w, h float32, asks []landAsk) {
	t, l, s := a.T, &a.land, a.land.scene
	now, still := c.Now(), c.Preferences().ReduceMotion
	_, _, moving := l.cam(now)
	if moving {
		c.After(landWay - now.Sub(l.since))
	}
	things := map[string]*protocol.ThingView{}
	for i := range a.S.OnHand.Things.List {
		things[a.S.OnHand.Things.List[i].ID] = &a.S.OnHand.Things.List[i]
	}
	words := a.landWords(things, asks)
	a.landTaskStep(c, things, w, h, now, still)
	over, k := a.landOver(), &l.task
	aside, gliding := k.leanNow(now)
	// The question's card and who holds it are the window's: gone first when a task opens, and back only once its paper is gone
	// and the map stands, never under a finger on the way.
	away := over || k.id != "" || gliding || k.away && now.Sub(k.at) < panelIn && !still
	if !away && k.away {
		k.asksAt = now
	}
	k.away = away
	back := float32(1)
	if !k.asksAt.IsZero() && !still {
		back = span01(now.Sub(k.asksAt), panelAsks)
	}
	if l.holder = 1 - back; away {
		l.holder = 1
		if over && !still && k.phase == panelComes {
			l.holder = span01(now.Sub(k.at), 160*time.Millisecond)
		}
	}
	if gliding || back < 1 || away && !over {
		c.AnimationFrame()
	}
	l.aside, l.wide = aside, 0
	if k.id != "" || aside != 0 {
		l.wide = w - panelRect(w, h).X*0.62
	}
	if away {
		asks = nil // the opened task asks for itself
	}
	down, tip := "", ""
	inner := func() {
		ui.Box(c.Key("drawing")).Absolute().Left(0).Top(0).Size(w+l.wide, float32(s.Height)).AccessHidden(true).Draw(func(p *ui.Painter, r ui.Rect) {
			l.paint(p, r, t, words, still)
		})
		if l.fading() {
			f := l.dusk(now)
			ui.Box(c.Key("coming")).Absolute().Left(0).Top(0).Size(w+l.wide, float32(s.Height)).AccessHidden(true).Opacity(f).Draw(func(p *ui.Painter, r ui.Rect) {
				l.coming.wide, l.coming.holder = l.wide, l.holder
				l.coming.world(p, r, true)
			})
			ui.Box(c.Key("names")).Absolute().Left(0).Top(0).Size(w+l.wide, float32(s.Height)).AccessHidden(true).Draw(func(p *ui.Painter, r ui.Rect) {
				l.lettering(p, r, t, words, still)
			})
			c.AnimationFrame()
		}
		if moving {
			return // nothing to press on the way
		}
		if over {
			// The ground closes it; a drag over it doesn't.
			g := ui.Box(c.Key("ground")).Absolute().Left(0).Top(0).Size(w+l.wide, float32(s.Height)).AccessHidden(true)
			x, y, _ := g.PointerPosition()
			if at := (ui.Point{X: x, Y: y}); g.Pressed() && k.down == (ui.Point{}) {
				k.down = at
			} else if g.Clicked() {
				if k.down == (ui.Point{}) || absf(at.X-k.down.X)+absf(at.Y-k.down.Y) < 8 {
					a.Route = RouteOnHand
				}
			}
			if !g.Pressed() {
				k.down = ui.Point{}
			}
		}
		for i := range s.Spots {
			sp := &s.Spots[i]
			if l.near != "" && (sp.Kind != "thing" || sp.Place != l.near) {
				continue
			}
			label, do := "", func() {}
			switch sp.Kind {
			case "place":
				label, do = a.L.T("land.near", words.names[sp.ID]), func() {
					if over {
						a.Route = RouteOnHand
						return
					}
					l.go_(sp.ID, now, still)
				}
			case "auto":
				say := words.auto(sp.ID)
				label, do = say.name+", "+say.says, func() { a.openKeep(sp.ID) }
			default:
				x := things[sp.ID]
				if x == nil {
					continue
				}
				label = x.Name + ", " + a.thingSays(x)
				do = func() {
					if !over && sp.Named == "" && l.near == "" && sp.Place != "" && !sp.Done {
						l.go_(sp.Place, now, still)
					} else if over && sp.ID == l.open {
						a.Route = RouteOnHand // pressed again: back into it
					} else {
						a.openThing(x, a.thingTask(x))
					}
				}
			}
			z := l.to.K
			at := ui.Rect{X: float32(l.to.X + sp.X*z), Y: float32(l.to.Y + sp.Y*z), W: float32(sp.W * z), H: float32(sp.H * z)}
			if over && at.X+at.W/2-k.lean > panelRect(w, h).X {
				continue // the panel lies over it
			}
			b := a.landSpot(c, sp.Kind+"/"+sp.ID, label, at)
			if over && sp.ID == l.open {
				b.Current(ui.CurrentItem)
			}
			if b.Pressed() {
				down = sp.ID
			}
			if b.Hovered() || b.Focused() {
				tip = sp.Kind + "/" + sp.ID
			}
			if b.Clicked() {
				do()
			}
		}
		if down != "" && down != l.pressed {
			l.pressed, l.pressAt, l.freeAt = down, now, time.Time{}
		} else if down == "" && l.pressed != "" && l.freeAt.IsZero() {
			l.freeAt = now
		}
		if l.tip = tip; tip == "" && over {
			l.tip = l.openTip
		}
		a.landHand(c, down != "")
		if len(asks) > 0 && !s.Card.Pinned && l.near == "" && !(l.m.play != nil && l.m.play.kind == "ask" && now.Sub(l.m.play.at) < landCardAt) {
			a.landCard(c, asks, back, ui.Rect{X: float32(s.Card.X), Y: float32(s.Card.Y), W: float32(s.Card.W)}, h)
		}
		if s.Empty > 0 {
			ui.Column(c.Key("start")).Absolute().Left(0).Top(float32(s.Empty)).Width(w).AlignItems(ui.Center).Gap(t.S4).Children(func() {
				ui.Box(c.Key("say")).Padding(t.S2, t.S4, t.S2, t.S4).Radius(t.RadiusMD).Background(t.Surface.Alpha(0.88)).MaxWidth(w - 2*t.S5).Children(func() {
					uiText(c, a.L.T("onhand.empty", a.S.PersonaName)).Font(t.Display).FontSize(t.LG).FontWeight(700).TextColor(t.Ink).TextAlign(ui.Center).LineHeight(1.45)
				})
				if a.button(c, a.L.T("land.start"), btnPrimary, t.ControlMD, t.Bg) {
					a.OpenNewTask(nil)
				}
			})
		}
	}
	if l.near == "" && !moving {
		ui.Scroll(c.Key("roll")).Absolute().Left(-aside).Top(0).Size(w+l.wide, h).TrackScroll(&l.roll).Children(func() {
			ui.Box(c.Key("in")).Size(w+l.wide, float32(s.Height)).Children(inner)
		})
	} else {
		ui.Box(c.Key("still")).Absolute().Left(-aside).Top(-l.roll.Y).Size(w+l.wide, float32(s.Height)).Children(inner)
	}
	a.landHead(c, asks, things, now, still)
	a.landLine(c, w, h)
	if l.near == "" && !moving && !away {
		a.landEdges(c, w, h, asks, still)
	}
	if len(asks) > 0 && s.Card.Pinned && l.near == "" && !moving {
		at := ui.Rect{X: w - float32(s.Card.W) - t.S5, Y: h - max(l.cardH, 120) - t.S5, W: float32(s.Card.W)}
		if l.cardH < h-110 {
			peek := func(key string, of *landState, f float32) {
				ui.Box(c.Key(key)).Absolute().Left(at.X-80).Top(at.Y-200).Size(at.W+200, 204).AccessHidden(true).PassThrough().Opacity(f).Draw(func(p *ui.Painter, r ui.Rect) {
					for i := range of.scene.Peek {
						if of.art.pack == nil {
							return
						}
						of.sprite(p, &of.scene.Peek[i], ui.Rect{X: r.X + 80, Y: r.Y + 200}, false, 1)
					}
				})
			}
			peek("peek", l, back)
			if l.fading() {
				peek("peek coming", l.coming, back*l.dusk(now))
			}
		}
		a.landCard(c, asks, back, at, h)
	}
	a.landTaskPanel(c, w, h, now, still)
}

// landHead is what the page says first: what needs the person, then what stands here in which state.
func (a *App) landHead(c *ui.Context, asks []landAsk, things map[string]*protocol.ThingView, now time.Time, still bool) {
	t, l := a.T, &a.land
	if l.near != "" {
		ui.Box(c.Key("back")).Absolute().Left(t.S5).Top(t.S4).Children(func() {
			if a.button(c, a.L.T("land.back"), btnSecondary, t.ControlSM, t.Bg) {
				l.go_("", now, still)
			}
		})
		return
	}
	asks = a.landAsks() // said also while a task is open
	say := a.L.T("land.say.none")
	if len(asks) > 0 {
		say = a.L.N("land.say.needs", len(asks), strconv.Itoa(len(asks)))
	} else if len(things) == 0 && len(a.S.OnHand.Land.Slope) == 0 {
		say = a.L.T("land.say.empty")
	}
	cut := a.linkWords() // what stands here is the last that was known
	n := [3]int{}
	for _, s := range a.S.OnHand.Land.Seats {
		if x := things[s.ID]; x != nil {
			switch {
			case x.State == "working":
				n[0]++
			case x.State == "waiting" || x.State == "stopped" && !x.Left:
				n[1]++
			case x.State == "failed":
				n[2]++
			}
		}
	}
	for _, x := range things {
		if x.Auto != "" && x.State == "working" {
			n[0]++
		}
	}
	head := ui.Column(c.Key("head")).Absolute().Left(t.S5).Top(t.S4).PassThrough()
	over := a.landOver()
	if over { // beside the panel: a count that no longer fits whole goes
		head.Width(max(120, panelRect(l.w, l.h).X-2*t.S5))
	}
	if r := head.Bounds(); !over && (absf(r.W-l.headW) > 1 || absf(r.H-l.headH) > 1) {
		l.headW, l.headH = r.W, r.H
		c.Invalidate()
	}
	head.Children(func() {
		uiText(c, say).Font(t.Display).FontSize(t.XXL - 2).FontWeight(700).TextColor(t.Ink).SingleLine()
		if cut != "" {
			uiText(c, cut).FontSize(t.SM + 1).FontWeight(500).TextColor(t.InkSoft).SingleLine()
			return
		}
		row := ui.Row(c).Gap(t.S3 + 2)
		if over {
			row.Wrap().Height((t.SM + 1) * 1.5).Clip()
		}
		row.Children(func() {
			for i, k := range []string{"land.sub.working", "land.sub.waiting", "land.sub.failed"} {
				if n[i] > 0 {
					uiText(c, a.L.T(k, strconv.Itoa(n[i]))).FontSize(t.SM + 1).FontWeight(500).TextColor(t.InkSoft).SingleLine()
				}
			}
		})
	})
}

// landEdges says by name what asks out of sight, above or below; a press goes there.
func (a *App) landEdges(c *ui.Context, w, h float32, asks []landAsk, still bool) {
	t, l, s := a.T, &a.land, a.land.scene
	seen := s.Card.Pinned || float32(s.Card.Y) < l.roll.Y+h-80 && float32(s.Card.Y)+200 > l.roll.Y
	said := map[string]bool{}
	// The words at the lower edge keep clear of the card: in the middle of what is left beside it.
	left := w
	if s.Card.Pinned {
		left = w - float32(s.Card.W) - t.S5
	} else if y := float32(s.Card.Y) - l.roll.Y; len(asks) > 0 && y < h && y+l.cardH > h-90 {
		left = float32(s.Card.X)
	}
	for i, q := range asks {
		if i == 0 && seen {
			continue
		}
		for j := range s.Spots {
			sp := &s.Spots[j]
			if q.keep != "" && !(sp.Kind == "auto" && sp.ID == q.keep || sp.Kind == "place" && sp.ID == "auto:"+q.keep) || q.keep == "" && (sp.Kind != "thing" || sp.ID != q.id) {
				continue
			}
			side, y := "", float32(sp.Y)
			if y+float32(sp.H) < l.roll.Y+40 {
				side = "up"
			} else if y+float32(sp.H)*0.6 > l.roll.Y+h {
				side = "down"
			}
			if side == "" || said[side] {
				break
			}
			said[side] = true
			row := ui.Row(c.Key("edge:" + side)).Absolute().Left(0).Width(w).Justify(ui.Center).PassThrough()
			if side == "up" {
				row.Top(t.S4)
			} else {
				row.Top(h-t.ControlSM-t.S4).Width(left).Padding(0, t.S3, 0, t.S3)
			}
			row.Children(func() {
				if a.button(c, a.L.T("land."+side, q.name), btnSecondary, t.ControlSM, t.Bg) {
					way := ui.Animation{Duration: 320 * time.Millisecond, Ease: landEase}
					if still {
						way.Duration = 0
					}
					l.roll.ScrollTo(0, max(0, y-h/2), way)
				}
			})
			break
		}
	}
}

// landCard is the first question: the task's own card, whole, on this ground.
func (a *App) landCard(c *ui.Context, asks []landAsk, back float32, at ui.Rect, h float32) {
	t, l, q := a.T, &a.land, asks[0]
	most := h * 0.66
	card := ui.Column(c.Key("card:"+q.key)).Absolute().Left(at.X).Top(at.Y).Width(at.W).Radius(t.RadiusLG).Background(t.Surface).
		Shadow(0, t.Raised.Y, 0, 0, t.NeedsYou.Ledge).Shadow(0, 18, 34, -14, t.Scrim)
	if l.cardOf != q.key {
		card.Opacity(0) // until it is measured
	} else if back < 1 {
		card.Opacity(back).IgnoreInput(true)
	}
	if r := card.Bounds(); r.H > 0 && l.cardOf != q.key {
		l.cardOf = q.key
		c.Invalidate()
	}
	if r := card.Bounds(); r.H > 0 && absf(r.H-l.cardH) > 2 {
		l.cardH, l.roomH = r.H, max(l.roomH, r.H)
		c.Invalidate()
	}
	settle := q.d != nil && a.askCard(c, card, q.d, t.RadiusLG)
	card.Children(func() {
		ui.Scroll(c.Key("ask")).MaxHeight(most).Children(func() {
			ui.Column(c).Padding(t.S4, t.S5-2, t.S4, t.S5-2).Gap(t.S2).MinWidth(0).Children(func() {
				ui.Row(c).Gap(t.S3).Justify(ui.SpaceBetween).AlignItems(ui.Center).Children(func() {
					uiText(c, q.name).FontSize(t.SM).FontWeight(600).TextColor(t.InkMuted).SingleLine().Shrink(1).MinWidth(0)
					if n := len(asks) - 1; n > 0 {
						if a.button(c, a.L.T("land.more", strconv.Itoa(n)), btnText, t.ControlSM, t.Surface) {
							l.up = asks[1].key
						}
					}
				})
				if q.d != nil {
					l.card, l.cardW = true, at.W-2*(t.S5-2)
					a.decisionBody(c, q.d, q.d.TaskID)
					l.card = false
					return
				}
				uiText(c, q.ask).Font(t.Display).FontSize(t.LG).FontWeight(700).TextColor(t.Ink).LineHeight(1.45)
				a.actionRow(c).Children(func() {
					if a.buttonFor(c, a.L.T("land.open"), q.name, btnPrimary, t.ControlMD, t.Surface) {
						q.open()
					}
				})
			})
		})
		if settle {
			a.askSettle(c, card)
		}
	})
}

// ---------- the drawing ----------

// landSay is what is written on the land, worked out where the store is read.
type landSay struct {
	names  map[string]string // by place
	small  map[string][]string
	asks   map[string]bool
	things map[string]landLine
	autos  map[string]landLine
	next   string
	cause  [2]string
	some   string
}
type landLine struct {
	name, says, word, state string
	n                       int
}

func (s *landSay) auto(id string) landLine { return s.autos[id] }

func (a *App) landWords(things map[string]*protocol.ThingView, asks []landAsk) *landSay {
	view := a.S.OnHand.Land
	s := &landSay{names: map[string]string{}, small: map[string][]string{}, asks: map[string]bool{}, things: map[string]landLine{}, autos: map[string]landLine{}}
	first := time.Time{}
	titles := map[string]string{}
	for i := range a.S.OnHand.Keeps {
		k := &a.S.OnHand.Keeps[i]
		titles[k.ID] = k.Title
		line := landLine{name: k.Title, says: a.L.T("land.rest")}
		if at, err := time.Parse(time.RFC3339, k.NextAt); err == nil && k.Life == "on" {
			line.says = a.L.T("land.next", a.when(at))
			if first.IsZero() || at.Before(first) {
				first = at
			}
		}
		if x := things["auto:"+k.ID]; x != nil && (x.State == "needs_you" || x.State == "working") {
			line.state, line.says, line.n = x.State, a.thingState(x), len(x.Asks)
		}
		s.autos[k.ID] = line
	}
	if !first.IsZero() {
		s.next = a.L.T("land.next", a.when(first))
	}
	for id, x := range things {
		s.things[id] = landLine{name: x.Name, says: a.thingSays(x), word: a.thingState(x), state: x.State, n: len(x.Asks)}
	}
	for _, p := range view.Places {
		k, n := land.Key(p), [3]int{}
		if s.names[k] = p.Name; p.Kind == "auto" && titles[p.ID] != "" {
			s.names[k] = titles[p.ID]
		}
		for _, x := range things {
			if x.Auto == "" && x.Place != nil && x.Place.Kind == p.Kind && x.Place.ID == p.ID {
				switch {
				case x.State == "needs_you":
					n[0]++
				case x.State == "working":
					n[1]++
				case x.State == "waiting" || x.State == "stopped" && !x.Left:
					n[2]++
				}
			}
		}
		for i, w := range []string{"land.sign.asks", "land.sign.working", "land.sign.waiting"} {
			if n[i] > 0 {
				s.small[k] = append(s.small[k], a.L.T(w, strconv.Itoa(n[i])))
			}
		}
		s.asks[k] = n[0] > 0 || p.Kind == "auto" && s.autos[p.ID].state == "needs_you"
	}
	if c := a.landCause(); c != nil {
		s.cause = [2]string{a.causeWords(*c), a.L.T("land.held", strconv.Itoa(len(c.Tasks)))}
	}
	return s
}

func (l *landState) sprite(p *ui.Painter, x *land.Sprite, r ui.Rect, near bool, alpha float32) {
	e, name := x.E, l.sheet(l.art.pack, x)
	u, v, pw := e.U, e.V, e.PW
	if near && e.Full != nil {
		if full := l.fullSheet(l.art.pack, x); l.art.pics[full] != nil {
			name, u, v, pw = full, e.Full.U, e.Full.V, e.Full.PW
		}
	}
	pic := l.art.pics[name]
	at := ui.Rect{X: r.X + float32(x.X), Y: r.Y + float32(x.Y), W: float32(x.W), H: float32(x.H)}
	f := pic.focus(p.Now(), l.calm)
	if q := l.art.pack.Sheets[x.E.S].Q; f < 1 && len(q) == 2 {
		k := l.art.pack.Soft.K
		l.shape(p, x.Rest, ui.Rect{X: float32(q[0] + x.E.U/k), Y: float32(q[1] + x.E.V/k), W: float32(x.E.PW / k), H: float32(x.E.PW * x.E.H / x.E.W / k)}, at, alpha*under(f))
	}
	if pic == nil {
		return
	}
	p.ImageRegion(pic.bm, ui.Rect{X: float32(u), Y: float32(v), W: float32(pw), H: float32(pw * e.H / e.W)}, at, tinted(alpha*f))
}

func tinted(alpha float32) (o ui.ImageOptions) {
	if alpha < 0.999 {
		o.Tint = ui.RGBA(255, 255, 255, alpha)
	}
	return o
}

// under is how much of a shape is still seen beneath its picture: all of it until that covers it.
func under(f float32) float32 { return min(1, (1-f)*2.5) }

// shape draws a part of the land out of focus.
func (l *landState) shape(p *ui.Painter, rest bool, from, to ui.Rect, alpha float32) {
	bm := l.art.soft[0]
	if rest {
		bm = l.art.soft[1]
	}
	if bm != nil {
		p.ImageRegion(bm, from, to, tinted(alpha))
	}
}

func (l *landState) paint(p *ui.Painter, r ui.Rect, t *theme.Tokens, say *landSay, still bool) {
	if l.scene == nil || l.art.pack == nil {
		return // left in this very frame
	}
	l.paints++
	l.calm = still
	busy := l.world(p, r, still) || !still && p.Now().Sub(l.art.came) < landFocus
	if l.fading() {
		return // the sky that comes and the names have their own layers over this
	}
	if l.lettering(p, r, t, say, still) || busy {
		p.AnimationFrame()
	}
}

// lettering is what is written over the land.
func (l *landState) lettering(p *ui.Painter, r ui.Rect, t *theme.Tokens, say *landSay, still bool) bool {
	now := p.Now()
	_, _, moving := l.cam(now)
	fade := float32(1)
	if !still && !l.since.IsZero() {
		if moving {
			fade = 0
		} else if in := now.Sub(l.since) - landWay; in < landFade {
			fade, moving = float32(in)/float32(landFade), true
		}
	}
	l.veil(p, r, t)
	if fade > 0 {
		l.words(p, r, t, say, fade)
	}
	return moving
}

// world is the ground and all that stands on it, in the sky l holds.
func (l *landState) world(p *ui.Painter, r ui.Rect, still bool) (busy bool) {
	now := p.Now()
	cam, e, moving := l.cam(now)
	// The rest steps back as one place comes near, and forward again.
	dim := func(place string) float32 {
		a0, a1 := 1.0, 1.0
		if l.was != "" && place != l.was {
			a0 = 0.16
		}
		if l.near != "" && place != l.near {
			a1 = 0.16
		}
		return float32(a0 + (a1-a0)*e)
	}
	squash, springing := l.squash(now, still)
	hello, greets := l.hello(now, still)
	last := []func(){} // what is carried goes over the rest
	p.Transform(ui.Scaling(float32(cam.K), float32(cam.K)).Then(ui.Translation(float32(cam.X), float32(cam.Y))), r.X, r.Y, func() {
		for i, x := range l.scene.Tiles {
			if l.grounds[i] == "" {
				continue
			}
			n, pic := l.art.ground(l.grounds[i])
			f := pic.focus(now, still)
			if q := l.art.pack.SoftGround(x.F); f < 1 && len(q) == 4 {
				l.shape(p, false, ui.Rect{X: float32(q[0]), Y: float32(q[1]), W: float32(q[2]), H: float32(q[3])}, ui.Rect{X: r.X + float32(x.X), Y: r.Y + float32(x.Y), W: float32(x.W), H: float32(x.H)}, 1)
			}
			if pic != nil {
				y0, y1 := groundAt(n)
				to := ui.Rect{X: r.X + float32(x.X), Y: r.Y + float32(x.Y+y0*x.H), W: float32(x.W), H: float32((y1 - y0) * x.H)}
				p.ImageRegion(pic.bm, ui.Rect{}, to, tinted(f))
				if l.wide > 0 { // aside, its ground goes on past the pane
					more := tinted(f)
					to.X, more.FlipX = to.X+to.W-1, true
					p.ImageRegion(pic.bm, ui.Rect{}, to, more)
				}
			}
		}
		for _, i := range l.order {
			x := &l.scene.Sprites[i]
			near := l.near != "" && x.Place == l.near && !moving
			if squash != 0 && x.Layer == land.LayerBody && l.pressed != "" && (x.ID == l.pressed || strings.HasPrefix(x.Key, "mark/"+l.pressed+"/") || strings.HasPrefix(x.Key, "auto/"+l.pressed+"/")) {
				p.Transform(ui.Scaling(1+0.05*squash, 1-0.08*squash), r.X+float32(x.X+x.W/2), r.Y+float32(x.Foot), func() { l.sprite(p, x, r, near, dim(x.Place)) })
				continue
			}
			if h, ok := hello[i]; ok {
				up := -h.up * float32(l.scene.S) * 0.16
				p.Transform(ui.Scaling(h.w, h.h).Then(ui.Translation(0, up)), r.X+float32(x.X+x.W/2), r.Y+float32(x.Y+x.H), func() { l.sprite(p, x, r, near, dim(x.Place)) })
				continue
			}
			if q, ox, oy, over, ok := l.pose(x, now); ok && over {
				last = append(last, func() { l.posed(p, x, r, q, ox, oy, 1) })
			} else if ok {
				l.posed(p, x, r, q, ox, oy, 1)
			} else {
				l.sprite(p, x, r, near, dim(x.Place)*l.lampAt(x, now)*l.held01(x))
			}
		}
		l.helpers(p, r, now)
		for _, f := range last {
			f()
		}
	})
	return moving || springing || greets || l.lights(now) || l.m.play != nil
}

// held01 is how much is seen of who holds a question up: none of it while a task is open.
func (l *landState) held01(x *land.Sprite) float32 {
	if l.holder > 0 && (strings.HasPrefix(x.Key, "me/") || strings.HasPrefix(x.Key, "rest/") || strings.HasPrefix(x.Key, "held/")) {
		return 1 - l.holder
	}
	return 1
}

// squash is how far the pressed thing is pressed in: down at once, back with one small bounce.
func (l *landState) squash(now time.Time, still bool) (float32, bool) {
	if l.pressed == "" {
		return 0, false
	}
	in := min(1, float32(now.Sub(l.pressAt))/float32(landDown))
	if still {
		in = 1
	}
	if l.freeAt.IsZero() {
		return in, in < 1
	}
	f := float32(now.Sub(l.freeAt)) / float32(landUp)
	if f >= 1 || still {
		l.pressed = ""
		return 0, false
	}
	return float32(math.Cos(float64(f)*math.Pi*1.5)) * (1 - f), true
}

// veil keeps the page's title readable on the hills.
func (l *landState) veil(p *ui.Painter, r ui.Rect, t *theme.Tokens) {
	const w, h = 520, 130
	y := r.Y + l.roll.Y
	x := r.X + l.aside // the window's own
	p.Transform(ui.Scaling(1, h/float32(w)), x, y, func() {
		p.FillRadialGradient(ui.Rect{X: x, Y: y, W: w, H: w}, ui.RadialGradient{Center: ui.Point{X: 0.0001, Y: 0.0001}, Radius: w, Stops: []ui.GradientStop{
			{Color: t.Bg.Alpha(0.9), At: 0.25}, {Color: t.Bg.Alpha(0), At: 1},
		}}, 0)
	})
}

// nameLines breaks a name where a word ends, two lines at most or one, cut at a
// word's end when there is more.
func (l *landState) nameLines(p *ui.Painter, name string, sp ui.Span, room float32, one bool) []string {
	key, most := name+"|", 2
	if one {
		key, most = key+"1|", 1
	}
	key += sp.Font + strconv.Itoa(int(sp.Size)) + "|" + strconv.Itoa(int(room))
	if got, ok := l.names[key]; ok {
		return got
	}
	rs := []rune(name)
	cut := map[int]bool{}
	for _, i := range zhbreak.PhraseStarts(rs) {
		cut[i] = true
	}
	parts, from := []string{}, 0
	for i := 1; i <= len(rs); i++ {
		if i == len(rs) || rs[i-1] == ' ' || cut[i] && !strings.ContainsRune("，。、；：！？）」”%", rs[i]) {
			parts, from = append(parts, string(rs[from:i])), i
		}
	}
	wide := func(s string) float32 {
		sp.Text = strings.TrimSpace(s)
		w, _ := p.MeasureText(0, sp)
		return w
	}
	lay := func(parts []string, end string) ([]string, bool) {
		out := []string{""}
		for i, x := range parts {
			if i == len(parts)-1 {
				x = strings.TrimRight(x, " ") + end
			}
			if at := len(out) - 1; out[at] == "" || wide(out[at]+x) <= room {
				out[at] += x
			} else {
				out = append(out, x)
			}
		}
		for i := range out {
			out[i] = strings.TrimSpace(out[i])
			if wide(out[i]) > room+0.5 {
				return out, false
			}
		}
		return out, len(out) <= most
	}
	out, ok := lay(parts, "")
	for n := len(parts) - 1; !ok && n > 0; n-- {
		out, ok = lay(parts[:n], "…")
	}
	if !ok { // one word longer than the room: cut in it
		n := len(rs)
		for n > 1 && wide(string(rs[:n])+"…") > room {
			n--
		}
		out = []string{string(rs[:n]) + "…"}
	}
	if len(l.names) > 600 || l.names == nil {
		l.names = map[string][]string{}
	}
	l.names[key] = out
	return out
}

type landPlate struct {
	open        bool // its task stands open
	name        string
	big         bool // a place's
	low         bool // the smallest land: a place's name in the size of a thing's
	one         bool // one line: another row stands right under it
	small       []string
	asks, quiet bool
	cx, y       float32
	lo, hi      float32
	beside      bool // its small words after the name, on its line, and it ends at cx
}

func (l *landState) plate(p *ui.Painter, t *theme.Tokens, q landPlate, a float32) ui.Rect {
	bg, ledge, ink, soft := t.Surface, t.Line, t.Ink, t.InkMuted
	font, size, weight, lead, pad, radius := t.Display, t.SM, 700, float32(16), t.S2, t.RadiusXS
	if q.big {
		size, lead, pad, radius = t.Bubble, 19, 9, 10
		if q.low {
			size, lead, pad = t.SM, 16, 6
		}
	}
	switch {
	case q.asks:
		bg, ledge, ink, soft = t.Accent, t.PressAccent.Color, t.OnAccent, t.OnAccent
	case q.quiet:
		bg, ledge, ink, font, weight = t.Surface.Alpha(0.78), ui.Transparent, t.InkSoft, t.Body, 500
	}
	sp := ui.Span{Font: font, Size: size, Weight: weight, Color: ink.Alpha(a)}
	lines := l.nameLines(p, q.name, sp, q.hi-q.lo-2*pad, q.one)
	w := float32(0)
	for _, x := range lines {
		sp.Text = x
		tw, _ := p.MeasureText(0, sp)
		w = max(w, tw)
	}
	ssp := ui.Span{Font: t.Body, Size: t.XS, Weight: 500, Color: soft.Alpha(a)}
	const gap = 7
	sw := float32(0)
	small := q.small
	for i, x := range small {
		ssp.Text = x
		tw, _ := p.MeasureText(0, ssp)
		if i > 0 {
			tw += gap
		}
		if sw+tw > q.hi-q.lo-2*pad+1 {
			small = small[:i] // what doesn't fit isn't said here; the place open says it
			break
		}
		sw += tw
	}
	box := ui.Rect{W: max(w, sw) + 2*pad, H: float32(len(lines))*lead + 3, Y: q.y}
	if q.beside {
		box.W, box.H = w+2*pad, lead+4
		if sw > 0 {
			box.W += sw + t.S2
		}
		box.X = q.cx - box.W
		box.Y -= box.H / 2
	} else {
		if len(small) > 0 {
			box.H += 14.5
		}
		box.X = max(q.lo, min(q.cx-box.W/2, q.hi-box.W))
	}
	if !q.quiet {
		p.Shadow(box, radius, 0, 4, 8, -4, t.Scrim.Alpha(0.4*a))
		p.Fill(ui.Rect{X: box.X, Y: box.Y + 2, W: box.W, H: box.H}, ledge.Alpha(a), radius)
	}
	if q.quiet {
		p.Fill(box, bg.Alpha(0.78*a), radius)
	} else {
		p.Fill(box, bg.Alpha(a), radius)
	}
	if q.open {
		p.Stroke(box, t.Ink.Alpha(a), radius, 2)
	}
	y := box.Y + 1
	for _, x := range lines {
		sp.Text = x
		tw, th := p.MeasureText(0, sp)
		at := box.X + (box.W-tw)/2
		if q.beside {
			at = box.X + pad
		}
		p.RichText(at, y+(lead-th)/2, 0, sp)
		y += lead
	}
	x := box.X + (box.W-sw)/2
	if q.beside {
		x, y = box.X+pad+w+t.S2, box.Y+(lead-14.5)/2+2
	}
	for _, s := range small {
		ssp.Text = s
		tw, th := p.MeasureText(0, ssp)
		p.RichText(x, y+(14.5-th)/2, 0, ssp)
		x += tw + gap
	}
	return box
}

// words puts the names on their own small plates, at their own size, never
// scaled with the land.
func (l *landState) words(p *ui.Painter, r ui.Rect, t *theme.Tokens, say *landSay, a float32) {
	s, k := l.scene, float32(l.to.K)
	at := func(x, y float64) (float32, float32) {
		return r.X + float32(l.to.X) + float32(x)*k, r.Y + float32(l.to.Y) + float32(y)*k
	}
	tags := []ui.Rect{}
	says := func(x landLine, room float32) []string { // the whole line where it fits, else how it stands
		w, _ := p.MeasureText(0, ui.Span{Text: x.says, Font: t.Body, Size: t.XS, Weight: 500})
		if w <= room-2*t.S2 {
			return []string{x.says}
		}
		return []string{x.word}
	}
	tag := func(sp *land.Spot, room float32, line bool) {
		x := say.things[sp.ID]
		cx, y := at(sp.Mid, sp.Foot)
		q := landPlate{name: x.name, asks: x.state == "needs_you", quiet: x.state != "needs_you" && x.state != "working" && x.state != "failed", open: sp.ID == l.open, cx: cx, y: y, lo: cx - room/2, hi: cx + room/2}
		if line {
			q.small = says(x, room)
		}
		tags = append(tags, l.plate(p, t, q, a))
	}
	for i := range s.Spots {
		sp := &s.Spots[i]
		switch {
		case sp.Kind != "thing" || sp.Done:
		case l.near != "":
			if sp.Place == l.near {
				tag(sp, float32(sp.Room)*k, true)
			}
		case sp.Named != "":
			tag(sp, float32(sp.Room), sp.Named == "line")
		case sp.Lone:
			x := say.things[sp.ID]
			_, y := at(sp.Mid, sp.Foot)
			l.plate(p, t, landPlate{name: x.name, one: !sp.Two, asks: x.state == "needs_you", quiet: x.state != "needs_you" && x.state != "working" && x.state != "failed", open: sp.ID == l.open, cx: r.X + float32(sp.Mid), y: y, lo: r.X + float32(sp.Left), hi: r.X + float32(sp.Right)}, a)
		}
	}
	if l.near != "" {
		cx := r.X + l.w/2
		if l.open != "" { // in the middle of what is left beside the panel, clear of the way back
			cx = r.X + l.aside + max(200, panelRect(l.w, l.h).X/2)
		}
		y := r.Y + l.roll.Y + t.S4
		sp := ui.Span{Text: say.names[l.near], Font: t.Display, Size: t.XL, Weight: 700, Color: t.Ink.Alpha(a)}
		w, h := p.MeasureText(0, sp)
		// How many of it ask, work and wait, as its sign has them from far.
		ssp := ui.Span{Font: t.Body, Size: t.SM, Weight: 500, Color: t.InkSoft.Alpha(a)}
		small, sw, sh := say.small[l.near], float32(0), float32(0)
		for i, x := range small {
			ssp.Text = x
			tw, th := p.MeasureText(0, ssp)
			if sw, sh = sw+tw, th; i > 0 {
				sw += t.S3
			}
		}
		wide := max(w, sw)
		box := ui.Rect{X: cx - wide/2 - 14, Y: y, W: wide + 28, H: h + sh + 6}
		p.Fill(ui.Rect{X: box.X, Y: box.Y + 2, W: box.W, H: box.H}, t.Line.Alpha(a), 13)
		p.Fill(box, t.Surface.Alpha(a), 13)
		p.RichText(cx-w/2, y+3, 0, sp)
		x := cx - sw/2
		for _, v := range small {
			ssp.Text = v
			tw, _ := p.MeasureText(0, ssp)
			p.RichText(x, y+2+h, 0, ssp)
			x += tw + t.S3
		}
		return
	}
	for _, b := range s.Bubbles {
		n := 1
		if id, ok := strings.CutPrefix(b.ID, "auto:"); ok {
			n = say.autos[id].n
		} else {
			n = say.things[b.ID].n
		}
		l.bubble(p, t, r.X+float32(b.X), r.Y+float32(b.Y)-3, float32(b.Size), n, a)
	}
	for _, x := range s.Signs {
		q := landPlate{name: say.names[x.Place], big: true, low: s.Tiny, asks: say.asks[x.Place], cx: r.X + float32(x.Mid), y: r.Y + float32(x.Y), lo: r.X + float32(x.Left), hi: r.X + float32(x.Right)}
		if x.Two {
			q.small = say.small[x.Place]
		}
		for _, o := range tags { // up to the words that stand beside it
			if o.X > q.cx && o.Y < q.y+44 && o.Y+o.H > q.y {
				q.hi = min(q.hi, o.X-6)
			}
		}
		l.plate(p, t, q, a)
	}
	if s.Autos != (land.Point{}) && (l.aside < 1 || float32(s.Autos.X)-l.aside > 360) { // it yields to the page's first words
		q := landPlate{name: "Auto", big: true, beside: true, cx: r.X + float32(s.Autos.X), y: r.Y + float32(s.Autos.Y), lo: r.X, hi: r.X + float32(s.Autos.X)}
		if say.next != "" {
			q.small = []string{say.next}
			// Beside the page's first words there may be room for its name alone.
			w, _ := p.MeasureText(0, ui.Span{Text: q.name, Font: t.Display, Size: t.Bubble, Weight: 700})
			sw, _ := p.MeasureText(0, ui.Span{Text: say.next, Font: t.Body, Size: t.XS, Weight: 500})
			if float32(s.Autos.Y)-14 < t.S4+l.headH && float32(s.Autos.X)-w-sw-t.S2-18 < t.S5+l.headW+t.S3 {
				q.small = nil
			}
		}
		l.plate(p, t, q, a)
	}
	if s.Cause != (land.Point{}) && say.cause[0] != "" {
		cx := r.X + float32(s.Cause.X)
		l.plate(p, t, landPlate{name: say.cause[0], small: []string{say.cause[1]}, cx: cx, y: r.Y + float32(s.Cause.Y), lo: cx - 120, hi: cx + 120}, a)
	}
	kind, id, _ := strings.Cut(l.tip, "/")
	for i := range s.Spots {
		sp := &s.Spots[i]
		if l.tip == "" || sp.Kind != kind || sp.ID != id || sp.Named != "" || kind == "place" || sp.Lone && id == l.open { // the open one has its name there already
			continue
		}
		x := say.things[id]
		if kind == "auto" {
			x = say.autos[id]
		}
		cx, y := at(sp.Mid, sp.Foot)
		lo := max(r.X+6, min(cx-150, r.X+l.w-306))
		l.plate(p, t, landPlate{name: x.name, small: says(landLine{says: x.says, word: x.word}, 300), asks: x.state == "needs_you", open: id == l.open, cx: cx, y: y, lo: lo, hi: lo + 300}, a)
	}
}

// bubble is the mark over what asks and has no name shown: a drop, its point down.
func (l *landState) bubble(p *ui.Painter, t *theme.Tokens, x, y, d float32, n int, a float32) {
	drop := func(dy float32, c ui.Color) {
		cy := y - d*0.72 + dy
		p.Transform(ui.Rotation(45), x, cy, func() {
			p.FillRadii(ui.Rect{X: x - d/2, Y: cy - d/2, W: d, H: d}, [4]float32{d / 2, d / 2, 3, d / 2}, c.Alpha(a))
		})
	}
	drop(2, t.PressAccent.Color)
	drop(0, t.Accent)
	word := "?"
	if n > 1 {
		word = strconv.Itoa(n)
	}
	sp := ui.Span{Text: word, Font: t.Display, Size: d * 0.66, Weight: 800, Color: t.OnAccent.Alpha(a)}
	w, h := p.MeasureText(0, sp)
	p.RichText(x-w/2, y-d*0.72-h/2, 0, sp)
}
