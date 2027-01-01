package views

// D1092, D1154: a group is a layout. Its tasks, from any repositories, stand as tabs in one to three
// columns, each tab a whole task (its transcript, its own composer, its changes). There is no mode:
// opening any task of a group opens its layout, a task in none opens alone, and putting one task
// beside another makes a pinned group of the two. The columns are the group's and live on the home;
// which tab is in front is this Mac's own. The opened task stays the route (RouteTask), so the
// composer, the workbench and the keys work as on any opened task. design/on-hand.md "One place,
// laid out by the person".

import (
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

const (
	deskTabsH   = 56 // the row of tabs over a column
	deskTabMin  = 92 // a tab in a narrow column shortens to this before the row scrolls
	deskTabMax  = 260
	deskNewEdge = 96 // a tab let go this near the right edge makes a new column
	// The least a column needs: three from 1200 of room, two from 800, one below, the rest as tabs.
	deskColMin = 400
	barRoomy   = 1280 // under this an opened task's bar has its branch as a mark (D1121)
	barNav     = 1400 // and under this no ‹ › between tasks
)

// deskState is what this Mac holds of the layouts while the app runs.
type deskState struct {
	making *deskMaking // a group on its way to the home
	then   []func()    // what waits for it
	says   []ui.Toast  // the lines a change says once (a toast needs a frame)
	drag   tabDrag
	tabs   []tabSlot // the tabs as this frame lays them
	last   []tabSlot // and the last frame's, for a drop
	row    ui.Rect   // the columns' room, last frame
	pick   deskPick
}

// tabSlot is a tab's place in a frame.
type tabSlot struct {
	id  string
	col int
	r   ui.Rect
}

// tabDrag is a tab held and moved.
type tabDrag struct {
	id       string
	from     ui.Rect
	dx, dy   float32
	on       bool
	released bool
}

// ---------- which layout ----------

// deskFor is the layout a task opens in, or nil when it opens alone.
func (a *App) deskFor(id string) *desk {
	if id == "" || a.S.OnHand == nil {
		return nil
	}
	d := deskOf(a.sidebarView(), a.S.OnHand.Groups, id)
	if d != nil && deskAhead(d.group.ID) && a.dsk.making != nil {
		d.cols = layCols(a.dsk.making.cols, groupTasks(d.group)) // shown at once as it is about to be
	}
	return d
}

// deskNow is the layout drawn now.
func (a *App) deskNow() *desk {
	if a.level() != RouteTask {
		return nil
	}
	return a.deskFor(a.TaskID)
}

// deskAhead: the group is shown ahead of the home, which has not named it yet (D1036).
func deskAhead(groupID string) bool { return strings.HasPrefix(groupID, "ahead:") }

// deskKey is how this Mac remembers what was in front: a layout, or a task on its own.
func (a *App) deskKey(id string) string {
	if d := a.deskFor(id); d != nil {
		return "group:" + d.group.ID
	}
	return "task:" + id
}

// deskOpensOn is the task a layout opens on: the one looked at last there.
func (a *App) deskOpensOn(ids []string) string {
	recent := a.Local.FocusRecent()
	for i := len(recent) - 1; i >= 0; i-- {
		if slices.Contains(ids, recent[i]) {
			return recent[i]
		}
	}
	return ids[0]
}

// OpenGroup opens a group's layout on the tab looked at last; false when it holds no task.
func (a *App) OpenGroup(id string) bool {
	g := a.handGroup(id)
	if g == nil {
		return false
	}
	ids := groupTasks(g)
	if len(ids) == 0 {
		return false
	}
	if d := a.deskNow(); d == nil || d.group.ID != id { // in front already: it stays as it is
		a.OpenTask(a.deskOpensOn(ids))
	}
	return true
}

// deskTab brings a tab of the layout to the front, or the keyboard to its column: no travel, so ⌘[
// leaves the layout rather than walking its tabs.
func (a *App) deskTab(id string) {
	if a.Route == RouteTask && a.TaskID == id {
		return
	}
	a.navNote()
	a.showTask(id)
	a.conv.nav.cur = navAt{route: RouteTask, task: id}
}

// ---------- All tasks ----------

// goTasks is ⌘2, the bar's places and Find's Go to: 全部任务 / All tasks. A Mac that last looked at
// Tasks in 专注 (before D1154) opens once on what it had in front there.
func (a *App) goTasks() {
	if a.Local.TakeFocusMode() {
		if id := a.lastFront(); id != "" {
			a.OpenTask(id)
			return
		}
	}
	a.goAllTasks()
}

// goAllTasks is All tasks whole: no Auto's page over it, narrowed to no project or group.
func (a *App) goAllTasks() {
	a.closeKeep()
	a.oh.sb.groupLens = ""
	a.Local.SetLens("")
	a.Route = RouteOnHand
}

// lastFront is the task in front of what this Mac had open last, else of the first thing pinned.
func (a *App) lastFront() string {
	kind, id, _ := strings.Cut(a.Local.FocusLast(), ":")
	of := func(kind, id string) string {
		switch g := a.handGroup(id); {
		case kind == "group" && g != nil && len(groupTasks(g)) > 0:
			return a.deskOpensOn(groupTasks(g))
		case kind == "task" && a.S.Task(id) != nil:
			return id
		}
		return ""
	}
	if s := of(kind, id); s != "" {
		return s
	}
	for _, p := range a.sidebarView().Pins {
		if s := of(p.Kind, p.ID); s != "" {
			return s
		}
	}
	return ""
}

// ---------- changing a layout ----------

func (a *App) deskLayout(groupID string, cols [][]string) {
	if deskAhead(groupID) {
		if a.dsk.making != nil {
			a.dsk.making.cols = cols
		}
		return
	}
	a.sbSend(protocol.SidebarFrame{Op: "layout", GroupID: groupID, Cols: cols})
}

func sameCols(x, y [][]string) bool {
	return slices.EqualFunc(x, y, func(p, q []string) bool { return slices.Equal(p, q) })
}

// deskTabName is a tab's few words.
func (a *App) deskTabName(id string) string {
	if x := a.S.Task(id); x != nil {
		if s := wordCut(a.nameWords(x), 26); s != "" {
			return s
		}
	}
	return a.L.T("task.unknown")
}

// deskMaking is a group on its way: made at once on screen, then laid out and pinned when the home
// has named it.
type deskMaking struct {
	name, persona string
	ids           []string
	cols          [][]string
	pin           bool
	keep          []protocol.SidebarRef       // pins of its tasks that stay (an Undo: they stood beside it)
	before        *protocol.SidebarRef        // where among the pins; nil: its own tasks' place, else the end
	said          func(g *protocol.TaskGroup) // what is said once it stands; nil: nothing (an Undo)
}

func (a *App) deskMake(m deskMaking) {
	a.groupSend(protocol.TaskGroupFrame{Op: "make", TaskIDs: m.ids, Name: m.name, Persona: m.persona})
	a.dsk.making = &m
	a.aheadShow()
}

// deskPins is 置顶 as shown: a group being made stands where it is about to be pinned.
func (a *App) deskPins(pins []protocol.SidebarRef) []protocol.SidebarRef {
	m := a.dsk.making
	if m == nil || !m.pin || a.S.OnHand == nil {
		return pins
	}
	for _, g := range a.S.OnHand.Groups {
		if deskAhead(g.ID) && slices.Equal(groupTasks(&g), m.ids) {
			return m.pinned(pins, protocol.SidebarRef{Kind: "group", ID: g.ID})
		}
	}
	return pins
}

// takes: the group stands for this pin, one of its own tasks'.
func (m *deskMaking) takes(p protocol.SidebarRef) bool {
	return p.Kind == "task" && slices.Contains(m.ids, p.ID) && !slices.Contains(m.keep, p)
}

// pinned is the pins with the group in its place and its tasks' own pins gone.
func (m *deskMaking) pinned(pins []protocol.SidebarRef, ref protocol.SidebarRef) []protocol.SidebarRef {
	var out []protocol.SidebarRef
	placed := false
	for _, p := range pins {
		mine := m.takes(p)
		if !placed && (mine || m.before != nil && p == *m.before) {
			out, placed = append(out, ref), true
		}
		if !mine {
			out = append(out, p)
		}
	}
	if !placed {
		out = append(out, ref)
	}
	return out
}

// deskSettle runs before each frame is drawn: the group two tasks just made has come from the home,
// so it is pinned and laid out; then what a change has to say is said.
func (a *App) deskSettle(c *ui.Context) {
	if m := a.dsk.making; m != nil && a.S.OnHand != nil {
		for i := range a.S.OnHand.Groups {
			g := &a.S.OnHand.Groups[i]
			if deskAhead(g.ID) || slices.ContainsFunc(m.ids, func(id string) bool { return !slices.Contains(groupTasks(g), id) }) {
				continue
			}
			a.dsk.making = nil
			ref := protocol.SidebarRef{Kind: "group", ID: g.ID}
			if m.pin {
				was := a.sidebarView().Pins
				next := m.pinned(was, ref)
				f := protocol.SidebarFrame{Op: "pin", Ref: &ref}
				if at := slices.Index(next, ref); at+1 < len(next) {
					f.Before = &next[at+1]
				}
				a.sbSend(f)
				for _, p := range was {
					if m.takes(p) {
						one := p
						a.sbSend(protocol.SidebarFrame{Op: "unpin", Ref: &one})
					}
				}
			}
			made := *g
			a.deskLayout(g.ID, m.cols)
			if a.Route == RouteTask && slices.Contains(m.ids, a.TaskID) {
				a.Local.SetFocusFront("group:"+g.ID, a.TaskID)
			}
			if m.said != nil {
				m.said(&made)
			}
			a.aheadShow()
			break
		}
	}
	if a.dsk.making == nil && len(a.dsk.then) > 0 {
		do := a.dsk.then
		a.dsk.then = nil
		for _, f := range do {
			f()
		}
	}
	for _, s := range a.dsk.says {
		c.AddToast(s)
	}
	a.dsk.says = nil
}

// deskRefused: no group came of it.
func (a *App) deskRefused() { a.dsk.making, a.dsk.then = nil, nil }

// deskWas is how the groups a change touches stood before it, for 撤销 / Undo.
type deskWas struct {
	groups []groupWas
	pins   []protocol.SidebarRef
}

type groupWas struct {
	g    protocol.TaskGroup
	cols [][]string
}

func (a *App) deskKeep(ids ...string) deskWas {
	w := deskWas{pins: slices.Clone(a.sidebarView().Pins)}
	if a.S.OnHand == nil {
		return w
	}
	for i := range a.S.OnHand.Groups {
		g := a.S.OnHand.Groups[i]
		in := groupTasks(&g)
		if slices.ContainsFunc(ids, func(id string) bool { return slices.Contains(in, id) }) {
			g.Members = slices.Clone(g.Members)
			w.groups = append(w.groups, groupWas{g: g, cols: layCols(a.sidebarView().Layouts[g.ID], in)})
		}
	}
	return w
}

// deskBack puts the groups and their pins back as they stood. made is the group that came of the
// change ("" none).
func (a *App) deskBack(w deskWas, made string) {
	if made != "" {
		a.groupSend(protocol.TaskGroupFrame{Op: "dissolve", GroupID: made})
		ref := protocol.SidebarRef{Kind: "group", ID: made}
		a.sbSend(protocol.SidebarFrame{Op: "unpin", Ref: &ref})
	}
	a.aheadShow()
	after := func(ref protocol.SidebarRef) *protocol.SidebarRef { // the pin it stood before, if that is still one
		at := slices.Index(w.pins, ref)
		if at < 0 {
			return nil
		}
		for _, p := range w.pins[at+1:] {
			if a.sidebarView().Pinned(p.Kind, p.ID) {
				one := p
				return &one
			}
		}
		return nil
	}
	for _, x := range w.groups {
		ids := groupTasks(&x.g)
		cur := a.handGroup(x.g.ID)
		if cur == nil { // left with one task it was a pin again (D1137): it is made again
			ref := protocol.SidebarRef{Kind: "group", ID: x.g.ID}
			a.deskMake(deskMaking{name: x.g.Name, persona: x.g.Persona, ids: ids, cols: x.cols, keep: w.pins, pin: slices.Contains(w.pins, ref), before: after(ref)})
			continue
		}
		for _, id := range groupTasks(cur) {
			if !slices.Contains(ids, id) {
				a.groupSend(protocol.TaskGroupFrame{Op: "remove", GroupID: cur.ID, Member: id})
			}
		}
		if gone := slices.DeleteFunc(slices.Clone(ids), func(id string) bool { return slices.Contains(groupTasks(cur), id) }); len(gone) > 0 {
			a.groupSend(protocol.TaskGroupFrame{Op: "add", GroupID: cur.ID, TaskIDs: gone})
		}
		a.deskLayout(cur.ID, x.cols)
	}
	a.aheadShow()
	for i := len(w.pins) - 1; i >= 0; i-- {
		if p := w.pins[i]; p.Kind == "task" && !a.sidebarView().Pinned(p.Kind, p.ID) {
			a.sbSend(protocol.SidebarFrame{Op: "pin", Ref: &p, Before: after(p)})
			a.aheadShow()
		}
	}
}

// deskSay is a change said once, with its Undo.
func (a *App) deskSay(id, words string, undo func()) {
	a.dsk.says = append(a.dsk.says, ui.Toast{ID: id, Title: words, Timeout: sbUndoFor, Action: a.L.T("sidebar.undo"), OnAction: undo})
}

// deskPut puts a task with another (with): in its group, where to says; or, when that one stood
// alone, the two become a group, pinned where that one was and named after what they share.
func (a *App) deskPut(with, id string, to tabTo) {
	if id == "" || with == "" || id == with {
		return
	}
	g := a.handGroup(a.groupOfTask(with))
	if g != nil && deskAhead(g.ID) {
		a.dsk.then = append(a.dsk.then, func() { a.deskPut(with, id, to) }) // a moment: the home has not named it yet
		return
	}
	if g != nil && slices.Contains(groupTasks(g), id) { // there already: it only moves
		cols := layCols(a.sidebarView().Layouts[g.ID], groupTasks(g))
		if next := moveTab(cols, id, to); !to.none() && !sameCols(next, cols) {
			a.deskLayout(g.ID, next)
			a.aheadShow()
		}
		return
	}
	was, name := a.deskKeep(with, id), a.deskTabName(id)
	if g == nil {
		pair := a.pairName(with, id)
		a.deskMake(deskMaking{name: pair, ids: []string{with, id}, cols: [][]string{{with}, {id}}, pin: true, said: func(g *protocol.TaskGroup) {
			made := g.ID
			a.deskSay("desk-made:"+made, a.L.T("desk.made", g.Name), func() { a.deskBack(was, made) })
		}})
		return
	}
	cols := layCols(a.sidebarView().Layouts[g.ID], groupTasks(g))
	a.groupSend(protocol.TaskGroupFrame{Op: "add", GroupID: g.ID, TaskIDs: []string{id}})
	a.deskLayout(g.ID, moveTab(cols, id, to)) // past three columns it is a tab in the last (layCols)
	a.aheadShow()
	a.deskSay("desk-in:"+g.ID+":"+id, a.L.T("desk.joined", name, g.Name), func() { a.deskBack(was, "") })
}

// deskNameMax is the longest name the home keeps for a group (GROUP_NAME_MAX).
const deskNameMax = 40

// pairName names a group of two after the project they share, else after both of them, so its name
// is never one of the two rows under it.
func (a *App) pairName(x, y string) string {
	first, second := a.S.Task(x), a.S.Task(y)
	if first == nil {
		return a.L.T("task.unknown")
	}
	if p := first.ProjectName(); p != "" && second != nil && second.ProjectName() == p {
		return p
	}
	one, two := shortTitle(first.Name()), ""
	if second != nil {
		two = shortTitle(second.Name())
	}
	if one == "" || two == "" {
		return firstNonEmpty(cutAtWord(one+two, deskNameMax), a.L.T("task.unknown"))
	}
	// Both are always there: a long one gives way, never below half the room.
	n := func(s string) int { return len([]rune(s)) }
	room := deskNameMax - n(a.L.T("desk.pair", "x", "x")) + 2
	cut := func(s string, to int) string {
		if n(s) <= to {
			return s
		}
		return cutAtWord(s, to-1) + "…"
	}
	left := max(room/2, room-n(two))
	one = cut(one, left)
	return a.L.T("desk.pair", one, cut(two, room-n(one)))
}

// GoTasks is View › All Tasks.
func (a *App) GoTasks() { a.goTasks() }

// PickBeside is View › Open Side by Side (⌘\): the list of what to put beside the task open; from
// anywhere else, beside what was open last.
func (a *App) PickBeside() {
	a.landWhole() // D1297: side by side needs the page
	if a.Route != RouteTask {
		id := a.lastFront()
		if id == "" {
			a.goAllTasks()
			return
		}
		a.OpenTask(id)
	}
	a.OpenPick(pickBeside, tabTo{column: true})
}

// OpenBeside puts a task in a column of its own beside what is open (⌘-click, 并排打开 / Open side by
// side, a drop on the edge); with nothing open it simply opens.
func (a *App) OpenBeside(id string) { a.placeAt(id, tabTo{column: true}) }

func (a *App) placeAt(id string, to tabTo) {
	if id == "" {
		return
	}
	if a.Route != RouteTask || a.TaskID == id && to.column {
		a.OpenTask(id)
		return
	}
	a.landWhole()
	a.deskPut(a.TaskID, id, to)
	a.deskTab(id)
}

// tabOut is 移出分组 / Remove from group: the tab goes, the task stays; Undo puts it back where it
// stood.
func (a *App) tabOut(d *desk, id string) {
	g, name := d.group.ID, a.deskTabName(id)
	if deskAhead(g) {
		return
	}
	was, next := a.deskKeep(id), tabNeighbour(d.cols, id)
	a.groupSend(protocol.TaskGroupFrame{Op: "remove", GroupID: g, Member: id})
	a.aheadShow()
	if a.TaskID == id && next != "" {
		a.deskTab(next)
	}
	a.deskSay("desk-out:"+id, a.L.T("focus.out.done", name), func() { a.deskBack(was, "") })
}

// deskStep moves the keyboard to the neighbouring column (⌃Tab / ⌃⇧Tab).
func (a *App) deskStep(by int) {
	d := a.deskNow()
	if d == nil {
		return
	}
	cols := a.shownNow(d)
	for i, s := range cols {
		if s.front == a.TaskID {
			if j := i + by; j >= 0 && j < len(cols) {
				a.deskTab(cols[j].front)
			}
			return
		}
	}
}

// columnsIn is how many columns stand side by side in so much room.
func columnsIn(room float32) int { return max(1, min(deskColsMax, int(room/deskColMin))) }

// shownNow is the layout's columns as the window has room for them, each with its tab in front.
func (a *App) shownNow(d *desk) []shownCol {
	return shownCols(d.cols, columnsIn(a.deskRoom()), a.TaskID, a.Local.FocusRecent())
}

// deskRoom is the room beside the sidebar.
func (a *App) deskRoom() float32 {
	w := a.barW()
	if a.sidebarStands() {
		w -= a.sideW(w)
	}
	return w
}

// rowClick says whether a task's row was clicked, and opens it: ⌘-click (Ctrl-click off a Mac) puts
// it beside what is open; a plain click opens it.
func (a *App) rowClick(el ui.Element, id string) bool {
	if !el.Clicked() {
		return false
	}
	if m := el.ClickModifiers(); m&(ui.Cmd|ui.Ctrl) != 0 {
		a.OpenBeside(id)
	} else {
		a.OpenTask(id)
	}
	return true
}

// ---------- the view ----------

// deskView is a group's layout: its name in the bar, the sidebar as it always is, the columns.
func (a *App) deskView(c *ui.Context, d *desk) {
	t := a.T
	w := a.barW()
	rail := a.sidebarStands()
	a.placeBar(c, "task", RouteTask, func() {
		a.taskCrumbs(c)
		a.chromeTitle(c, d.group.Name)
	}, func() {
		a.besideButton(c)
		if a.newTaskButton(c) {
			a.NewTaskShortcut()
		}
	})
	a.sidebarSheet(c, w, !rail && a.oh.sb.shown)

	room := a.deskRoom()
	cols := a.shownNow(d)
	colW := (room - float32(len(cols)-1)) / float32(len(cols))
	a.tpage.colW = colW
	if a.infoOpen && !slices.ContainsFunc(cols, func(s shownCol) bool { return s.front == a.infoTask }) {
		a.infoOpen, a.infoTask = false, "" // its column shows another task now
	}
	a.columnsOn = true
	defer func() { a.columnsOn = false }()
	a.dsk.last = append(a.dsk.last[:0], a.dsk.tabs...)
	a.dsk.tabs = a.dsk.tabs[:0]
	to := a.tabTarget(d)
	if a.sbCarried() != "" {
		to = a.sbLand()
	}
	ui.Row(c.Key("benchrow")).Grow(1).MinHeight(0).AlignItems(ui.Stretch).Children(func() {
		a.sidebarBeside(c, rail)
		row := ui.Row(c.Key("deskrow")).Grow(1).MinWidth(0).MinHeight(0).AlignItems(ui.Stretch)
		a.dsk.row = row.Bounds()
		a.toastsOver(row) // what is said stands in the room beside the sidebar
		row.Children(func() {
			for i, s := range cols {
				task := a.S.Task(s.front)
				if task == nil {
					task = &store.Task{ID: s.front}
				}
				if s.front == a.TaskID {
					a.listLook(task)
				}
				a.markOpenSeen(task)
				col := ui.Column(c.Key("deskcol:" + s.tabs[0])).Grow(1).Basis(0).MinWidth(0).MinHeight(0)
				if i > 0 {
					col.BorderWidth(0, 0, 0, 1).BorderColor(t.ChromeLine)
				}
				focused := s.front == a.TaskID
				col.Children(func() {
					a.deskTabs(c, d, i, s, to)
					a.deskStanding(c, task, len(cols) == 1)
					a.deskActs(c, task, len(cols) == 1)
					ui.Column(c.Key("body:" + task.ID)).Grow(1).MinHeight(0).Children(func() { a.taskBody(c, task) })
					if focused && a.benchShown(task) {
						a.columnBench(c, task, colW)
					}
				})
			}
			if to.column {
				a.landMark(c, len(cols))
			}
			a.carryGhost(c)
		})
	})
	a.tabDrop(c, d, to)
}

// landMark is where a carried task lands as a column of its own: the room it is about to have.
func (a *App) landMark(c *ui.Context, cols int) {
	t := a.T
	words, at := a.L.T("desk.right"), ui.Start
	if a.deskRoom() < 2*deskColMin {
		at = ui.Center                 // it covers the page: clear of the task's title
		words = a.L.T("desk.together") // too narrow for two: it lands as a tab here, and a column on a wider window
	}
	box := ui.Box(c.Key("newcol")).Absolute().Top(t.S2).Right(t.S2).Bottom(t.S2).Width(a.edgeW(cols)-2*t.S2).Radius(t.RadiusMD).
		Padding(t.S5, 0, 0, 0).AlignItems(ui.Center).Justify(at).Background(t.Accent.Alpha(0.1)).Border(2, t.Accent.Alpha(0.55)).BorderStyle(ui.BorderDashed).
		IgnoreInput(true).ZIndex(4)
	box.Children(func() {
		uiText(c.Key("w"), words).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).SingleLine().Padding(t.S2, t.S3).Radius(t.RadiusSM).Background(t.Surface)
	})
}

// carryGhost is the sidebar's row while it is over the page: its mark and its words, just under
// the pointer, so the mark of where it lands stays in sight.
func (a *App) carryGhost(c *ui.Context) {
	id := a.sbCarried()
	if id == "" {
		return
	}
	t := a.T
	x, y := a.oh.sb.drag.at()
	r := a.dsk.row
	ui.Row(c.Key("ghost")).Absolute().Left(max(t.S2, min(x-r.X-t.S5, r.W-248))).Top(y-r.Y+t.S3).Width(240).Gap(t.S2).Padding(t.S2, t.S3).AlignItems(ui.Center).
		Radius(t.RadiusMD).Background(t.Surface).Border(1, t.Line).Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color).IgnoreInput(true).AccessHidden(true).ZIndex(6).Children(func() {
		a.sbMark(c, sbItem{task: a.S.Task(id)})
		uiText(c.Key("t"), a.deskTabName(id)).FontSize(t.SM).FontWeight(500).TextColor(t.Ink).SingleLine().Shrink(1).MinWidth(0)
	})
}

// edgeW is how wide the edge that takes a task as a new column is: the share it is about to have.
func (a *App) edgeW(cols int) float32 {
	if a.deskRoom() < 2*deskColMin {
		return a.dsk.row.W
	}
	return a.dsk.row.W / float32(cols+1)
}

// besideButton is 并排打开 / Open side by side in an opened task's bar (⌘\): the list of what to put
// beside it. Under barRoomy it is its glyph alone.
func (a *App) besideButton(c *ui.Context) {
	label := a.L.T("desk.beside")
	box := ui.Box(c.Key("beside")).Shrink(0)
	box.Children(func() {
		if a.iconButtonTip(c, "desk-beside", label, label+" (⌘\\)", a.T.ControlSM, btnText, drawBeside) {
			a.OpenPick(pickBeside, tabTo{column: true})
		}
	})
	a.deskPicker(c, box, pickBeside)
}

// drawBeside is two columns side by side: a layout, and the way to one.
func drawBeside(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		for _, x := range []float32{-7, 1} {
			p.Stroke(ui.Rect{X: cx + x, Y: cy - 6, W: 6, H: 12}, col, 2, 1.7)
		}
	}
}

// deskStanding is the one quiet line under a column's tabs: its state, its clock, who does it and
// where. The tab is the task's name, so nothing under it says it again, and the line stands at the
// same height in every column.
func (a *App) deskStanding(c *ui.Context, task *store.Task, solo bool) {
	if _, ok := a.agentJobFor(task); ok {
		return // a subagent's own conversation has its own head
	}
	t := a.T
	ui.Row(c.Key("standing")).Justify(ui.Center).Shrink(0).Padding(t.S4, t.S4, 0, t.S4).Children(func() {
		col := ui.Column(c.Key("in")).Grow(1).MinWidth(0)
		if solo {
			col.MaxWidth(readMeasure)
		}
		a.tpage.headAt = col.Bounds()
		col.Children(func() { a.taskStanding(c, task) })
	})
}

// deskActs is what the task in front asks for (its PR or branch, one verb), on the page's edge.
func (a *App) deskActs(c *ui.Context, task *store.Task, solo bool) {
	t := a.T
	pr, _ := headPRs(task)
	if k := task.Place().Kind; pr == nil && k != "repo" && k != "folder" {
		return
	}
	ui.Row(c.Key("acts")).Justify(ui.Center).Shrink(0).Padding(t.S2+2, t.S4, 0, t.S4).Children(func() {
		row := ui.Row(c.Key("in")).Gap(t.S2).AlignItems(ui.Center).Wrap().Grow(1).MinWidth(0)
		if solo {
			row.MaxWidth(readMeasure)
		}
		row.Children(func() {
			a.taskInfo(c, task)
			if pr != nil || !finished(task) {
				a.taskVerb(c, task) // a result's own actions stand in the task's head, said once
			}
		})
	})
}

// deskTabs is a column's tabs, then ＋.
func (a *App) deskTabs(c *ui.Context, d *desk, col int, s shownCol, to tabTo) {
	t := a.T
	dr := &a.dsk.drag
	ui.Row(c.Key("tabs")).Height(deskTabsH).Shrink(0).Gap(t.S1).Padding(0, t.S3, 0, t.S4).AlignItems(ui.Center).
		BorderWidth(0, 0, 1, 0).BorderColor(t.Line).Children(func() {
		in := func() {
			ui.Row(c.Key("in")).Gap(t.S1).Height(deskTabsH - 1).AlignItems(ui.Center).MinWidth(0).Role(ui.RoleTabList).Label(a.L.T("focus.tabs")).Children(func() {
				for _, id := range s.tabs {
					a.deskTabOne(c, d, col, id, id == s.front, to)
				}
			})
		}
		if dr.on || float32(len(s.tabs))*(deskTabMin+t.S1)+80 <= a.tpage.colW-60 {
			ui.Box(c.Key("fit")).Shrink(1).MinWidth(0).Children(in) // they fit once shortened
		} else {
			ui.ScrollHorizontal(c.Key("scroll")).Shrink(1).MinWidth(0).Scrollbars(false).Children(in)
		}
		// ＋ is this column's: what it takes stands after the tab in front.
		label, at := a.L.T("desk.pick.tab"), "col:"+s.tabs[0]
		box := ui.Box(c.Key("add")).Shrink(0)
		box.Children(func() {
			if a.iconButtonTip(c, "focus-new:"+s.front, label, label, t.ControlSM, btnText, drawPlus) {
				a.OpenPick(at, tabTo{after: s.front})
			}
		})
		a.deskPicker(c, box, at)
	})
}

func (a *App) deskTabOne(c *ui.Context, d *desk, col int, id string, front bool, to tabTo) {
	x := a.S.Task(id)
	full := a.L.T("task.unknown")
	if x != nil {
		full = x.WholeTitle()
	}
	dr := &a.dsk.drag
	held := dr.on && dr.id == id
	b := a.workTab(c, workTabProps{
		key: id, label: a.deskTabName(id), about: full, place: a.tabPlace(d, x), on: front, needs: x != nil && x.Attention() == protocol.NeedsYou,
		held: held, before: to.before == id, after: to.after == id,
		mark: func() {
			if x != nil {
				a.sbMark(c, sbItem{task: x})
			}
		},
		menu: func(m *ui.Menu) {
			if x != nil {
				a.taskMenuItems(c, m, x, func(m *ui.Menu) {
					if a.benchOpenable(x) && m.Item(a.L.T("wb.toggle")).Shortcut(ui.Alt|ui.Cmd, ui.KeyB).Chosen() {
						if a.benchShown(x) {
							a.benchHide(x)
						} else {
							a.deskTab(id)
							a.benchShow(x, "")
						}
					}
					if m.Item(a.L.T("focus.out")).Chosen() {
						a.tabOut(d, id)
					}
				})
			}
		},
	})
	if held {
		b.Translate(dr.dx, dr.dy).ZIndex(5)
	}
	a.dsk.tabs = append(a.dsk.tabs, tabSlot{id: id, col: col, r: b.Bounds()})
	if front && !dr.on {
		b.ScrollIntoView()
	}
	if b.Clicked() && !held {
		a.deskTab(id)
	}
	dx, dy, pressed := b.Dragged()
	switch {
	case pressed:
		if dr.id != id {
			*dr = tabDrag{id: id, from: b.Bounds()}
		}
		dr.dx += dx
		dr.dy += dy
		if abs32(dr.dx)+abs32(dr.dy) >= 5 {
			dr.on = true
		}
		if dr.on {
			c.After(16 * time.Millisecond)
		}
	case dr.id == id:
		dr.released = true
	}
}

// tabPlace is the repository a tab names: only where the layout holds tasks of more than one, so a
// task is never taken for its neighbour's (D1154).
func (a *App) tabPlace(d *desk, x *store.Task) string {
	if x == nil || x.ProjectName() == "" {
		return ""
	}
	for _, id := range d.all() {
		if y := a.S.Task(id); y != nil && y.ProjectName() != x.ProjectName() {
			return wordCut(x.ProjectName(), 14)
		}
	}
	return ""
}

// tabTarget is where the tab held now would go.
func (a *App) tabTarget(d *desk) tabTo {
	dr := a.dsk.drag
	if !dr.on {
		return tabTo{}
	}
	return a.landAt(d, dr.id, dr.from.X+dr.from.W/2+dr.dx, dr.from.Y+dr.from.H/2+dr.dy, deskNewEdge)
}

// landAt is where a task carried to (x, y) goes: among the tabs under it, a new column at the right
// edge (edge wide) while there is one to have, else the end of the column under it.
func (a *App) landAt(d *desk, id string, x, y, edge float32) tabTo {
	row := a.dsk.row
	if x < row.X || x > row.X+row.W || y < row.Y || y > row.Y+row.H {
		return tabTo{}
	}
	alone := slices.ContainsFunc(d.cols, func(c []string) bool { return len(c) == 1 && c[0] == id })
	if !alone && len(d.cols) < min(deskColsMax, columnsIn(a.deskRoom())) && (edge <= deskNewEdge || y > row.Y+deskTabsH) && x > row.X+row.W-edge {
		return tabTo{column: true}
	}
	n := 0
	for _, s := range a.dsk.last {
		n = max(n, s.col+1)
	}
	if n == 0 {
		return tabTo{}
	}
	col := min(n-1, int((x-row.X)/(row.W/float32(n))))
	to := tabTo{}
	for _, s := range a.dsk.last {
		if s.col != col || s.id == id {
			continue
		}
		if x < s.r.X+s.r.W/2 {
			return tabTo{before: s.id}
		}
		to = tabTo{after: s.id}
	}
	return to
}

// tabDrop ends a drag: Esc cancels; letting go moves the tab.
func (a *App) tabDrop(c *ui.Context, d *desk, to tabTo) {
	dr := &a.dsk.drag
	if dr.id == "" {
		return
	}
	if !dr.released {
		return
	}
	id, on := dr.id, dr.on
	*dr = tabDrag{}
	if !on || to.none() {
		return
	}
	if next := moveTab(d.cols, id, to); !sameCols(next, d.cols) {
		a.deskLayout(d.group.ID, next)
		a.aheadShow()
	}
	a.deskTab(id)
	c.Invalidate()
}

// tabEsc puts back a tab, or a sidebar row, being carried (Esc's nearest thing).
func (a *App) tabEsc() bool {
	if d := &a.oh.sb.drag; d.on && !d.canceled {
		d.canceled = true // it stays down until the press ends (sidebarDrop)
		return true
	}
	if !a.dsk.drag.on {
		return false
	}
	a.dsk.drag = tabDrag{}
	return true
}
