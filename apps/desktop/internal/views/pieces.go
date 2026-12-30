package views

// A big piece of work is one task with a list Ducter keeps (design/one-work.md, "Big work"). Its
// page is every task's page, with one line and a bar on top and 清单 / List beside it, a page of the
// workbench (one place, one way between its pages). The home sorts it out and orders it; this only
// draws it. A task without a list draws nothing of this.

import (
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

const (
	// listStandsFrom is the window width the list stands beside the talk from by itself: the sidebar,
	// a talk of 560 and a list of 380 or more.
	listStandsFrom = 1280
	listStandsW    = 480
	// listAhead and listBehind are how many of what is next and what is finished show before a fold;
	// listHanded is how many are when all of it was handed over.
	listAhead, listBehind, listHanded = 2, 3, 8
	// listActWait is how long a tap on the list waits for the list that answers it.
	listActWait = 20 * time.Second
)

type piecesState struct {
	asked string // the task whose list this socket sends
	look  listLook
	// held is each list as it last came, to know what got done while it is open.
	held map[string]*protocol.TaskListView
	acts map[string]time.Time // taps not answered yet: "<task>:<thing>:<op>", and "<task>:off"
	// focus: the list was closed from the keyboard; its line takes the focus back.
	focus bool
	about map[string]aboutThing // by task: the thing what they say next is about
	edit  *agreedEdit           // the line of the page being changed
	pics  map[string]listPic    // the newest picture of each task, kept when its page of history is let go
}

// listLook is one opening of a task's page.
type listLook struct {
	task string
	// known: its card came; late: the list came after that, so nothing opens by itself this time.
	known, late bool
	done        map[string]time.Time // what got done while it is open
}

type listPic struct {
	ref protocol.MediaRef
	at  string
}

// ---------- what there is ----------

// listLine is the task's one line, from the list itself once it came; nil: it has none.
func (a *App) listLine(task *store.Task) *protocol.TaskListLine {
	if task == nil {
		return nil
	}
	if at, ok := a.pieces.acts[task.ID+":off"]; ok && a.Now().Sub(at) < listActWait {
		return nil // put away with a tap: gone at once
	}
	if v := task.List; v != nil && a.pieces.asked == task.ID {
		l := &protocol.TaskListLine{Done: v.Done, Left: v.Left, Made: v.Made, Begun: v.Begun, Rest: v.Rest, Given: v.Given}
		for _, it := range v.Items {
			if it.At == "now" && !it.Finished() && len(l.Now) < 3 {
				l.Now = append(l.Now, it.Name)
			}
		}
		return l
	}
	if task.Card != nil && task.Card.List != nil {
		return task.Card.List
	}
	return nil
}

func (a *App) hasList(task *store.Task) bool { return a.listLine(task) != nil }

// listLeft is what is left, for a row; 0 when that says nothing.
func (a *App) listLeft(task *store.Task) int {
	if l := a.listLine(task); l != nil && !l.Given {
		return l.ToMake()
	}
	return 0
}

// listStopped: big work stands still and Ducter is about to get it going itself, so it waits on
// nobody; when it can't, it asks and the task needs them.
func (a *App) listStopped(task *store.Task) bool {
	l := a.listLine(task)
	return l != nil && l.Rest == "stopped"
}

// listReachable: the home would hear a tap on the list.
func (a *App) listReachable() bool { return a.S.Welcomed && a.Status == client.Connected }

// ---------- opening it ----------

// listLook is called each frame a task's page is drawn: it notes when they last looked, and asks for
// the list once per socket. Only a card that says it has one is asked, so an older home never is.
func (a *App) listLook(task *store.Task) {
	k := &a.pieces.look
	if k.task != task.ID {
		*k = listLook{task: task.ID}
	}
	if !k.known && task.Card != nil {
		k.known, k.late = true, !a.hasList(task)
	}
	if a.pieces.asked != task.ID && a.listReachable() && task.Card != nil && task.Card.List != nil {
		a.pieces.asked = task.ID
		a.send(protocol.TaskListReq{T: "task_list", TaskID: task.ID})
	}
}

// listCame settles the taps it answers and notes what got done while the page is open.
func (a *App) listCame(id string) {
	task := a.S.Task(id)
	if task == nil {
		return
	}
	for k := range a.pieces.acts {
		if strings.HasPrefix(k, id+":") {
			delete(a.pieces.acts, k)
		}
	}
	if task.List == nil && task.Card != nil && task.Card.List != nil && a.pieces.asked == id {
		card := *task.Card
		card.List = nil // it has none now; the card says so in a moment too
		task.Card = &card
	}
	if a.pieces.held == nil {
		a.pieces.held = map[string]*protocol.TaskListView{}
	}
	if old, k := a.pieces.held[id], &a.pieces.look; old != nil && task.List != nil && k.task == id {
		was := map[string]bool{}
		for i := range old.Items {
			was[old.Items[i].ID] = old.Items[i].Finished()
		}
		for i := range task.List.Items {
			it := &task.List.Items[i]
			if w, ok := was[it.ID]; ok && !w && it.Finished() {
				if k.done == nil {
					k.done = map[string]time.Time{}
				}
				k.done[it.ID] = a.Now()
			}
		}
	}
	a.pieces.held[id] = task.List
}

// listAnswered is the home's word on a tap: it is no longer waited on. When the thing was gone
// meanwhile (not OK) the fresh list came first, and its row went with it.
func (a *App) listAnswered(f protocol.ServerFrame) {
	key := f.TaskID + ":" + f.ID + ":" + f.Op
	if f.Op == "off" {
		key = f.TaskID + ":off"
	}
	delete(a.pieces.acts, key)
}

// listRoom: a window this wide has room for the list beside the sidebar and the talk.
func (a *App) listRoom(w float32) bool {
	if w < listStandsFrom || a.columnsOn {
		return false
	}
	side := a.sideW(w)
	if a.oh.sb.hidden {
		side = 0
	}
	return w-side-sbTaskMin >= benchMin
}

// listStands: the list is beside the talk by itself: there is room, it was there when they opened
// the task, and they haven't put it away.
func (a *App) listStands(task *store.Task) bool {
	k := a.pieces.look
	return task != nil && a.deskNow() == nil && k.task == task.ID && k.known && !k.late &&
		a.listRoom(a.barW()) && a.hasList(task) && !a.Local.ListShut(task.ID)
}

// listShown: the list is the page beside the talk now.
func (a *App) listShown(task *store.Task) bool {
	tab := a.bench.tab
	if a.bench.at != task.ID {
		tab = a.bench.tabs[task.ID]
	}
	return a.benchShown(task) && (tab == "list" || !contains(a.benchTabs(task), tab))
}

// listEsc closes a list opened where it covers the sidebar.
func (a *App) listEsc() bool {
	if a.Route != RouteTask || !a.bench.open || a.bench.owner != a.TaskID || a.bench.tab != "list" || a.listRoom(a.barW()) {
		return false
	}
	a.bench.open, a.pieces.focus = false, true
	return true
}

// ---------- taps ----------

func (a *App) listAct(task *store.Task, op, id string) {
	key := task.ID + ":" + id + ":" + op
	if op == "off" {
		key = task.ID + ":off"
	}
	if at, ok := a.pieces.acts[key]; ok && a.Now().Sub(at) < listActWait {
		return
	}
	if a.pieces.acts == nil {
		a.pieces.acts = map[string]time.Time{}
	}
	a.pieces.acts[key] = a.Now()
	if op == "on" {
		delete(a.pieces.acts, task.ID+":off")
	}
	a.send(protocol.TaskListActReq{T: "task_list_act", TaskID: task.ID, Op: op, ID: id})
}

func (a *App) listBusy(task *store.Task, op, id string) bool {
	at, ok := a.pieces.acts[task.ID+":"+id+":"+op]
	return ok && a.Now().Sub(at) < listActWait
}

// listOff puts the list away for this task, with the way back on the toast.
func (a *App) listOff(c *ui.Context, task *store.Task) {
	a.listAct(task, "off", "")
	c.AddToast(ui.Toast{ID: "list-off:" + task.ID, Title: a.L.T("pieces.off.done"), Timeout: UndoWindow, Action: a.L.T("undo.action"), OnAction: func() {
		a.listAct(task, "on", "")
	}})
}

// ---------- the line and the bar ----------

// listLineWords is what the line says: how far, then where it is now.
func (a *App) listLineWords(l *protocol.TaskListLine) (lead, sub string) {
	switch n := l.Done + l.Left; {
	case l.Given && l.ToMake() > 0: // its maker is through, and some of it was not done
		lead = a.L.T("pieces.part", l.Finished(), l.ToMake())
	case l.ToMake() > 0 && l.Finished() == 0 && l.Begun > 0: // "0 done" would say that nothing happens
		lead = a.L.T("pieces.begun", l.Begun, n)
	case l.ToMake() > 0:
		lead = a.L.T("pieces.line", l.Finished(), l.ToMake())
	case l.Given && l.Left > 0:
		lead = a.L.T("pieces.given")
	case n == 1:
		lead = a.L.T("pieces.over.one")
	default:
		lead = a.L.T("pieces.over", n)
	}
	if !a.listReachable() {
		return lead, a.L.T("pieces.offline")
	}
	switch l.Rest {
	case "asked", "stopped", "held", "away":
		return lead, a.L.T("pieces." + l.Rest)
	case "over":
		return lead, ""
	}
	if len(l.Now) > 0 {
		return lead, a.L.T("pieces.now", strings.Join(l.Now, a.L.T("list.sep")))
	}
	if l.Rest == "waiting" {
		return lead, a.L.T("pieces.waiting")
	}
	return lead, a.L.T("pieces.working")
}

// listStrip is the line and the bar on top of the talk. It takes no room without a list, and one
// that comes while the page is open moves in over EnterDur.
func (a *App) listStrip(c *ui.Context, task *store.Task) {
	t := a.T
	l := a.listLine(task)
	box := ui.Column(c.Key("liststrip")).Shrink(0).MinWidth(0).ClipY()
	h := float32(0)
	if l != nil {
		h = listStripH
	}
	if c.Preferences().ReduceMotion {
		box.Height(h)
	} else {
		box.Height(box.AnimateTo("h", h, ui.Animation{Duration: t.EnterDur, Ease: ui.EaseOut}))
	}
	if l == nil {
		return
	}
	lead, sub := a.listLineWords(l)
	goes := ""
	if !a.listShown(task) {
		goes = a.L.T("pieces.show")
	} else if a.listReachable() && !listRests(l.Rest) && len(l.Now) > 0 {
		sub = "" // the list beside it says what is under way
	}
	padX := t.S5
	if a.columnsOn {
		padX = t.S4
	}
	box.Children(func() {
		ui.Row(c).Height(listStripH).Shrink(0).Justify(ui.Center).Padding(0, padX).BorderWidth(0, 0, 1, 0).BorderColor(t.Line).Children(func() {
			ui.Row(c).Grow(1).MaxWidth(readMeasure).MinWidth(0).AlignItems(ui.Center).Gap(t.S4).Children(func() {
				pressed := false
				ui.Column(c.Key("line")).Grow(1).Shrink(1).Basis(0).MinWidth(0).Children(func() {
					pressed = a.listLineRow(c, goes, spoken(a.L, lead, sub), func() {
						ui.Row(c).Gap(10).AlignItems(ui.Center).MinWidth(0).Height(24).AccessHidden(goes != "").Children(func() {
							a.listMark(c, task, l)
							uiText(c, lead).FontSize(t.MD).FontWeight(700).TextColor(t.Ink).SingleLine().Shrink(0).FontFeatures("tnum")
							uiText(c, sub).FontSize(t.MD).TextColor(t.InkSoft).SingleLine().Grow(1).Shrink(1).Basis(0).MinWidth(0)
							if goes != "" && !l.Given {
								uiText(c, goes).FontSize(t.SM).FontWeight(600).TextColor(t.InkSoft).SingleLine().Shrink(0)
							}
							if goes != "" {
								ui.Box(c).Margin(0, 0, 0, -6).Children(func() { a.glyph(c, 12, drawChevron(t.InkMuted, false)) })
							}
						})
						a.listBar(c, task, l)
					})
				})
				if l.Given { // the one place that asks, once for all of it
					a.listForAll(c, task, l.ToMake() > 0)
				}
				if pressed {
					a.benchShow(task, "list")
				}
			})
		})
	})
}

const (
	listStripH = 65
	// listSegMin is about twice the bar's height: a segment narrower than that reads as a dot.
	listSegMin = 14
)

// listForAll is their one word for all that was handed over: it is good, or, with some of it not
// done, those are to be done.
func (a *App) listForAll(c *ui.Context, task *store.Task, part bool) {
	op, label := "good", "pieces.all.good"
	if part {
		op, label = "rest", "pieces.rest"
	}
	if a.listBusy(task, op, "") {
		a.busyButton(c, a.L.T("pieces."+op+".busy"), "", a.T.ControlSM, a.T.Bg)
	} else if a.buttonForState(c, a.L.T(label), "", btnPrimary, a.T.ControlSM, a.T.Bg, !a.listReachable()) {
		a.listAct(task, op, "")
	}
}

// listMark is the state of the whole, the mark its row in the sidebar wears.
func (a *App) listMark(c *ui.Context, task *store.Task, l *protocol.TaskListLine) {
	switch {
	case l.Given && l.ToMake() > 0:
		a.pieceMark(c, "next", time.Time{}) // no tick: some of it was not done
	case l.Left == 0, l.Given:
		ui.Box(c.Key("m")).Size(markSize, markSize).Shrink(0).AccessHidden(true).Draw(drawGroupMark("done", a.T.Done.Dot, a.T.Surface))
	case !a.listReachable(), l.Rest == "stopped":
		a.pieceMark(c, "half", time.Time{}) // it stands still this moment, or nothing says it moves
	case l.Rest == "working":
		a.pieceMark(c, "doing", time.Time{}) // one with the bar under it, however long since its last step
	default:
		a.rowMark(c, a.signOf(task), task)
	}
}

// listBar is one segment a thing: done, under way, left. A thing getting done fills its segment
// from the left, the one motion of it.
func (a *App) listBar(c *ui.Context, task *store.Task, l *protocol.TaskListLine) {
	t := a.T
	n, made := l.Done+l.Left, l.Finished()
	now := max(0, l.Done+l.Begun-made) // begun, on the wire, holds what is made and not checked too
	if l.Rest == "over" {
		now = 0
	}
	bar := ui.Box(c.Key("listbar")).Height(8).MinWidth(0).AccessHidden(true)
	done := float32(made)
	if !c.Preferences().ReduceMotion {
		done = bar.AnimateTo("done", done, ui.Animation{Duration: 2 * t.EnterDur, Ease: ui.EaseInOut})
	}
	doing := t.Working.Dot
	if t.Dark {
		doing = t.Working.Ink
	}
	switch {
	case !a.listReachable(), listRests(l.Rest):
		doing = doing.Alpha(0.45) // not under way right now
	}
	green, rest, floor := t.Done.Dot, t.Line, made
	bar.Draw(func(p *ui.Painter, r ui.Rect) {
		if n <= 0 {
			return
		}
		const gap = 3
		rad := r.H / 2
		w := (r.W - gap*float32(n-1)) / float32(n)
		if w < listSegMin { // too many to tell apart: one unbroken bar, a run of each
			// Each run in its own place, never one over another: a round end would show the one under it.
			run := func(from, to float32, col ui.Color) {
				if to <= from {
					return
				}
				var round [4]float32 // the bar's own ends only
				if from <= 0 {
					round[0], round[3] = rad, rad
				}
				if to >= float32(n) {
					round[1], round[2] = rad, rad
				}
				x0, x1 := from*r.W/float32(n), to*r.W/float32(n)
				p.FillRadii(ui.Rect{X: r.X + x0, Y: r.Y, W: x1 - x0, H: r.H}, round, col)
			}
			mid := float32(min(n, floor+now))
			run(0, done, green)
			run(done, mid, doing)
			run(max(done, mid), float32(n), rest)
			return
		}
		for i := 0; i < n; i++ {
			x := r.X + float32(i)*(w+gap)
			col := rest
			if i >= floor && i < floor+now || i < floor && float32(i)+1 > done {
				col = doing
			}
			k := max(0, min(1, done-float32(i)))
			if k < 1 {
				p.Fill(ui.Rect{X: x, Y: r.Y, W: w, H: r.H}, col, rad)
			}
			if k > 0 {
				p.Fill(ui.Rect{X: x, Y: r.Y, W: w * k, H: r.H}, green, min(rad, w*k/2))
			}
		}
	})
}

// ---------- the list ----------

// listPage is 清单 / List: what is new, what was agreed, what is under way, finished and next.
func (a *App) listPage(c *ui.Context, task *store.Task) {
	t := a.T
	ui.Scroll(c.Key("bench-page:list")).Grow(1).MinHeight(0).Label(a.L.T("wb.tab.list")).Children(func() {
		ui.Column(c.Key("list:"+task.ID)).Padding(t.S4+t.S1, t.S5, t.S6, t.S5).MinWidth(0).Children(func() {
			v := task.List
			if v == nil {
				if a.listReachable() {
					a.benchNote(c, a.L.T("task.loading"))
				} else {
					a.benchNote(c, a.L.T("pieces.nolist"))
				}
				return
			}
			var now, begun, made, next, not []*protocol.TaskListItem
			for i := range v.Items {
				switch it := &v.Items[i]; a.listAt(v, it) {
				case "now":
					now = append(now, it)
				case "begun":
					begun = append(begun, it)
				case "made":
					made = append(made, it)
				case "not":
					not = append(not, it)
				default:
					next = append(next, it)
				}
			}
			first := !a.listNew(c, task, v)
			first = !a.agreedPage(c, task, v, first) && first
			sec := func(name string, items []*protocol.TaskListItem, show int, more, line string) {
				if len(items) == 0 {
					return
				}
				head := "pieces.sec." + name
				if name == "next" && a.listReachable() && (v.Rest == "working" || v.Rest == "waiting") {
					head += ".auto" // only while it is true
				}
				a.listHead(c, a.L.T(head), first)
				first = false
				a.listCard(c, name, func() {
					if len(items) <= show+1 {
						show = len(items) // one more is a row, not a fold
					}
					for i, it := range items[:show] {
						a.listThing(c, task, v, it, i == 0)
					}
					if rest := items[show:]; len(rest) > 0 {
						key := "pieces:" + task.ID + ":" + name
						if a.markRow(c, markedRow{key: name + ":more", name: a.L.T(more, len(rest)), line: line, muted: true, opens: true, open: a.open[key], mark: func(*ui.Context) {}}) {
							a.open[key] = !a.open[key]
						}
						if a.open[key] {
							for _, it := range rest {
								a.listThing(c, task, v, it, false)
							}
						}
					}
				})
			}
			sec("now", now, len(now), "", "")
			sec("begun", begun, len(begun), "", "")
			behind := listBehind
			if v.Rest == "over" {
				behind = listHanded
			}
			sec("not", not, behind, "pieces.done.more", "")
			sec("made", made, behind, "pieces.done.more", "")
			sec("next", next, listAhead, "pieces.next.more", a.listAdded(v))
		})
	})
}

func (a *App) listHead(c *ui.Context, name string, first bool) {
	t := a.T
	top := t.S5 + 2
	if first {
		top = 0
	}
	uiText(c.Key("lh:"+name), name).FontSize(t.SM).FontWeight(600).TextColor(t.InkMuted).Margin(top, 0, t.S2, 0).Role(ui.RoleHeading)
}

func (a *App) listCard(c *ui.Context, key string, body func()) {
	t := a.T
	ui.Column(c.Key("lc:"+key)).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, 4, 0, 0, t.Line2).Clip().MinWidth(0).Children(body)
}

// listNames is a few names in a line, the rest counted.
func (a *App) listNames(names []string) string {
	if len(names) > 3 {
		return a.L.T("pieces.names.n", strings.Join(names[:3], a.L.T("list.sep")), len(names))
	}
	return strings.Join(names, a.L.T("list.sep"))
}

// listAdded is what came to the list since yesterday, on the fold it went into.
func (a *App) listAdded(v *protocol.TaskListView) string {
	if v.Added == nil || len(v.Added.Names) == 0 {
		return ""
	}
	at := store.ParseTime(v.Added.At)
	if at.IsZero() || a.Now().Sub(at) > 48*time.Hour {
		return ""
	}
	return a.L.T("pieces.added", i18n.Day(a.L.Lang, at, a.Now()), len(v.Added.Names), a.listNames(v.Added.Names))
}

// listNew is the thing as it is now with what got done since they last looked; nothing when there is
// neither. It says whether it drew.
func (a *App) listNew(c *ui.Context, task *store.Task, v *protocol.TaskListView) bool {
	t := a.T
	since := ""
	if s := v.Since; s != nil { // the home's word for when they last looked, on whatever device
		switch {
		case s.Done > 0 && s.Begun > 0:
			since = a.L.T("pieces.since.both", s.Done, s.Begun)
		case s.Done > 0:
			since = a.L.T("pieces.since.done", s.Done)
		case s.Begun > 0:
			since = a.L.T("pieces.since.begun", s.Begun)
		}
	}
	pic := a.listPicture(task)
	if pic == nil {
		if since != "" {
			uiText(c.Key("since"), since).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.45)).MinWidth(0).Padding(0, t.S1)
		}
		return since != ""
	}
	a.listCard(c, "new", func() {
		w := a.bench.colW - 2*t.S5
		if pic != nil {
			h := w * 0.5
			if pic.ref.W > 0 {
				h = min(w*0.62, max(120, w*float32(pic.ref.H)/float32(pic.ref.W)))
			}
			ui.Box(c.Key("pic")).Height(h).Shrink(0).Clip().Children(func() {
				a.mediaTile(c, "list:"+task.ID, mediaItem{ref: &pic.ref}, 0, 0, w, h, 0, func(from ui.Rect) {
					a.OpenViewerFrom("task:"+task.ID, pic.ref.ID, from, []protocol.MediaRef{pic.ref})
				})
			})
		}
		ui.Column(c.Key("newlines")).Padding(t.S3, t.S4, t.S3+1, t.S4).Gap(2).MinWidth(0).Children(func() {
			if since != "" {
				uiText(c.Key("since"), since).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(a.leading(1.45)).MinWidth(0)
			}
			if pic != nil {
				uiText(c.Key("picat"), a.L.T("pieces.pic", a.whenOf(pic.at))).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.45)).MinWidth(0)
			}
		})
	})
	return true
}

// listPicture is the newest picture the work itself showed: the thing as it was last seen.
func (a *App) listPicture(task *store.Task) *listPic {
	if a.pieces.pics == nil {
		a.pieces.pics = map[string]listPic{}
	}
	had, ok := a.pieces.pics[task.ID]
	for i := len(task.Events) - 1; i >= 0; i-- {
		ev := &task.Events[i]
		if ev.Kind != protocol.KindReport || ok && ev.TS <= had.at {
			continue
		}
		body, _ := ev.Typed()
		r, is := body.(*protocol.Report)
		if !is {
			continue
		}
		for j := len(r.Media) - 1; j >= 0; j-- {
			if r.Media[j].IsImage() {
				p := listPic{ref: r.Media[j], at: ev.TS}
				a.pieces.pics[task.ID] = p
				return &p
			}
		}
	}
	if !ok {
		return nil
	}
	return &had
}

// listState is a thing's one line and whether it steps back.
func (a *App) listState(v *protocol.TaskListView, it *protocol.TaskListItem) (line string, muted bool) {
	L := a.L.T
	switch {
	case it.At == "done" && it.Changed:
		return L("pieces.changed.done"), true
	case it.At == "done" && it.Proof != nil && it.Proof.Kind == "person":
		return "", true // their own yes needs no telling; the row says it opened
	case it.At == "done":
		return a.listProof(it), true
	case it.Finished(): // it asks for nothing; whether somebody still looks is a fact beside it
		switch {
		case it.Checking:
			return L("pieces.checking"), true
		case it.Changed:
			return L("pieces.changed"), true
		case v.Alone || v.Given:
			return "", true
		}
		return L("pieces.made"), true
	case v.Given && it.Note != "": // its maker is through: why it was not done, when it said so
		return it.Note, true
	case v.Given && it.Unsure:
		return L("pieces.unsure"), true
	case v.Given:
		return "", true
	case it.State == "failed" && it.Note != "":
		return L("pieces.failed.why", it.Note), false
	case it.State == "failed":
		return L("pieces.failed"), false
	case it.Note != "":
		return it.Note, it.At == "next"
	case it.Unsure:
		return L("pieces.unsure"), false
	case a.listAt(v, it) == "now" && it.Checking:
		return L("pieces.checking"), false
	case it.Changed:
		return L("pieces.changed"), false
	case it.At == "next" && len(it.After) == 1:
		return L("pieces.after", it.After[0]), true
	}
	return "", true // the heading over it has said it
}

func (a *App) listProof(it *protocol.TaskListItem) string {
	L := a.L.T
	if it.Proof == nil {
		return ""
	}
	switch it.Proof.Kind {
	case "merged":
		return L("pieces.proof.merged")
	case "person":
		return L("pieces.proof.person")
	}
	if it.Proof.Who != "" {
		return L("pieces.proof.by", it.Proof.Who)
	}
	return L("pieces.proof.check")
}

// pieceMark is a thing's mark, the same five as everywhere: done, under way, waiting its turn, a
// wait, a failure.
func (a *App) pieceMark(c *ui.Context, kind string, landed time.Time) {
	t := a.T
	box := ui.Box(c.Key("pm:"+kind)).Size(markSize, markSize).Shrink(0)
	switch kind {
	case "done":
		box.Draw(drawCheck(t.Done.Dot))
		if !landed.IsZero() && !c.Preferences().ReduceMotion && a.Now().Sub(landed) < time.Second {
			pop := t.Bouncy
			box.Transition(ui.ElementTransition{Animation: &pop, Enter: &ui.Motion{Scale: 0.2}})
		}
	case "failed":
		box.Draw(drawGroupMark("failed", t.Failed.Dot, t.Surface))
	case "wait":
		box.Draw(drawClock(t.Waiting.Ink))
	case "doing", "half":
		dot := t.Working.Dot
		if t.Dark {
			dot = t.Working.Ink
		}
		box.Draw(drawPebble(dot, time.Time{}, kind == "half"))
	default:
		box.Draw(drawDashedRing(t.InkMuted))
	}
}

// listAt is where a thing stands: now (worked on or looked at this moment), begun (and it rests), next
// made (finished, looked at or not) or not (its maker is through and it was not done). The home says which; with the home out of reach nobody can say that a thing is worked on.
func (a *App) listAt(v *protocol.TaskListView, it *protocol.TaskListItem) string {
	if it.Finished() {
		return "made"
	}
	if v.Given {
		return "not"
	}
	if it.At == "now" && (!a.listReachable() || listRests(v.Rest)) {
		return "begun"
	}
	return it.At
}

// listRests: nothing on the list is worked on this moment, whatever stands under way on it.
func listRests(rest string) bool {
	return rest == "held" || rest == "away" || rest == "stopped" || rest == "asked"
}

func (a *App) pieceKind(v *protocol.TaskListView, it *protocol.TaskListItem) string {
	switch {
	case it.Finished():
		return "done"
	case it.State == "failed":
		return "failed"
	case it.At == "next", v.Given:
		return "next"
	case a.listAt(v, it) == "now":
		return "doing"
	}
	return "half"
}

// listThing is one thing; it opens to what it needs to count as done, who checked it, and what the
// person can say about it.
func (a *App) listThing(c *ui.Context, task *store.Task, v *protocol.TaskListView, it *protocol.TaskListItem, first bool) {
	t := a.T
	key := "piece:" + task.ID + ":" + it.ID
	line, muted := a.listState(v, it)
	kind := a.pieceKind(v, it)
	ui.Column(c.Key("th:" + it.ID)).MinWidth(0).Children(func() {
		if a.markRow(c, markedRow{key: it.ID, name: it.Name, line: line, muted: muted, first: first, opens: true, open: a.open[key],
			mark: func(c *ui.Context) { a.pieceMark(c, kind, a.pieces.look.done[it.ID]) }}) {
			a.open[key] = !a.open[key]
		}
		if !a.open[key] {
			return
		}
		ui.Column(c.Key("in")).Padding(0, t.S4, t.S4, t.S4+markCol+t.S3).Gap(t.S2).MinWidth(0).Children(func() {
			need := func(mark, words, when string) {
				ui.Row(c.Key("need:" + mark + words)).Gap(t.S2).AlignItems(ui.Start).MinWidth(0).Children(func() {
					ui.Box(c).Size(markSize, 20).Shrink(0).AlignItems(ui.Center).Justify(ui.Center).Children(func() { a.pieceMark(c, mark, time.Time{}) })
					uiText(c, words).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(1.5).Grow(1).Shrink(1).Basis(0).MinWidth(0)
					if when != "" {
						uiText(c, when).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(0).Margin(3, 0, 0, 0)
					}
				})
			}
			uiText(c, a.L.T("pieces.need")).FontSize(t.XS).FontWeight(600).TextColor(t.InkMuted)
			closed := it.At == "done"
			if it.Done != "" {
				switch {
				case closed:
					need("done", it.Done, "")
				case it.At == "next":
					need("next", it.Done, "")
				default:
					need(kind, it.Done, "")
				}
			}
			switch {
			case closed:
				need("done", a.listProof(it), a.whenOf(it.ClosedAt))
			case kind == "doing" && it.Checking:
				need("doing", a.L.T("pieces.need.check"), "")
			case kind == "done" && it.Checking:
				need("doing", a.L.T("pieces.need.check"), "")
			case !v.Alone && !v.Given:
				need("next", a.L.T("pieces.need.check"), "")
			}
			a.listThingActs(c, task, it)
		})
	})
}

func (a *App) listThingActs(c *ui.Context, task *store.Task, it *protocol.TaskListItem) {
	t := a.T
	type act struct{ op, id string }
	var acts []act
	if p := it.Proof; p != nil {
		if strings.HasPrefix(p.PR, "http") {
			acts = append(acts, act{"pr", p.PR})
		} else if p.By != "" && a.S.Task(p.By) != nil {
			acts = append(acts, act{"see", p.By})
		}
	}
	if a.listReachable() {
		// The person looked at it themselves: their word closes it, or opens it again.
		// Not while another AI is at it: there is nothing for them to decide then.
		open := it.At != "done" && !it.Checking && (it.State == "made" || it.Unsure)
		if open {
			acts = append(acts, act{"good", it.ID})
		}
		if open || it.At == "done" {
			acts = append(acts, act{"again", it.ID})
		}
	}
	if a.listReachable() && it.At != "done" && task.List != nil && task.List.Agreed != nil {
		acts = append(acts, act{"talk", it.ID})
	}
	if len(acts) == 0 {
		return
	}
	ui.Row(c.Key("acts")).Gap(t.S4).Wrap().AlignItems(ui.Center).MinWidth(0).Children(func() {
		for _, x := range acts {
			switch x.op {
			case "pr":
				if a.quietLink(c, "pr:"+it.ID, a.L.T("pieces.pr"), spoken(a.L, a.L.T("pieces.pr"), it.Name)) {
					c.OpenURL(x.id)
				}
			case "see":
				if a.quietLink(c, "see:"+it.ID, a.L.T("pieces.see"), spoken(a.L, a.L.T("pieces.see"), it.Name)) {
					a.OpenTask(x.id)
				}
			case "talk":
				if a.quietButton(c, "talk:"+it.ID, a.L.T("piece.talk"), spoken(a.L, a.L.T("piece.talk"), it.Name), true, 0) {
					a.talkTo(task, it)
				}
			default:
				label := a.L.T("pieces." + x.op)
				if a.listBusy(task, x.op, it.ID) {
					a.busyButton(c, a.L.T("pieces."+x.op+".busy"), it.Name, t.ControlSM, t.Surface)
				} else if a.quietButton(c, x.op+":"+it.ID, label, spoken(a.L, label, it.Name), x.op == "good", 0) {
					a.listAct(task, x.op, it.ID)
				}
			}
		}
	})
}

// ---------- the talk ----------

// listSaid is a line of the list's in the talk: it came, it grew, it stopped and goes on, it is off.
func (a *App) listSaid(c *ui.Context, task *store.Task, b *Block) {
	t := a.T
	s := b.List
	if s == nil {
		return
	}
	words, more, op := "", "", ""
	back := func(names []string) string {
		return a.L.T("pieces.said.back", strings.Join(names, a.L.T("list.sep")))
	}
	switch s.Say {
	case "list":
		words = a.L.T("pieces.said.list", s.N)
		if a.hasList(task) && a.lastListLine(task) == b.Seq {
			op = "off"
		}
	case "off":
		words = a.L.T("pieces.said.off")
		if !a.hasList(task) && a.lastListLine(task) == b.Seq {
			op = "on"
		}
	case "grew":
		words = a.L.T("pieces.said.grew", len(s.Names), strings.Join(s.Names, a.L.T("list.sep")))
		if len(s.Back) > 0 {
			more = back(s.Back)
		}
	case "back":
		if words = back(s.Names); s.Yours {
			words = a.L.T("pieces.said.yours", strings.Join(s.Names, a.L.T("list.sep")))
		}
	case "changed", "dropped":
		words = a.L.T("pieces.said."+s.Say, strings.Join(s.Names, a.L.T("list.sep")))
	case "renewed":
		if words = a.L.T("pieces.said.renewed.bare"); s.Name != "" {
			words = a.L.T("pieces.said.renewed", s.Name)
		}
	case "theirs":
		words = a.L.T("pieces.said.theirs", strings.Join(s.Names, a.L.T("list.sep")))
	case "again":
		d := a.L.T("pieces.min", max(1, int((s.Ms+30_000)/60_000)))
		if s.Ms >= 3_600_000 {
			d = a.shortDur(time.Duration(s.Ms) * time.Millisecond)
		}
		if words = a.L.T("pieces.said.again.bare", d); s.Name != "" {
			words = a.L.T("pieces.said.again", d, s.Name)
		}
	default:
		return
	}
	if !a.listReachable() {
		op = ""
	}
	if more != "" { // one line of the Log did both: each says itself
		defer func() {
			uiText(c.Key("listsaid-more"), more).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5)).MinWidth(0).Wrap()
		}()
	}
	ui.Row(c.Key("listsaid")).Gap(t.S3).Wrap().AlignItems(ui.Center).MinWidth(0).Children(func() {
		uiText(c, words).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5)).Shrink(1).MinWidth(0)
		if op != "" {
			if a.quietButton(c, "list:"+op, a.L.T("pieces."+op), "", true, 0) {
				if op == "off" {
					a.listOff(c, task)
				} else {
					a.listAct(task, "on", "")
				}
			}
		}
	})
}

// lastListLine is the newest line that said the list came or went: the one its button sits on.
func (a *App) lastListLine(task *store.Task) int64 {
	for i := len(task.Events) - 1; i >= 0; i-- {
		ev := &task.Events[i]
		if ev.Kind != protocol.KindPieces {
			continue
		}
		body, _ := ev.Typed()
		if e, ok := body.(*protocol.ListEvent); ok && e.Said != nil && (e.Said.Say == "list" || e.Said.Say == "off") {
			return ev.Seq
		}
	}
	return 0
}

// piecesAsk is the question of big work that stopped: the question, and where it is stuck under it.
func piecesAsk(d *store.DecisionState) (ask string, under []string, ok bool) {
	if d.Pieces == nil {
		return "", nil, false
	}
	ps := strings.Split(d.Question, "\n\n")
	return ps[0], ps[1:], true
}
