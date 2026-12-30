package views

// D966 (design/on-hand.md "One sidebar the person owns"): one column, the same
// on the overview and beside an opened task, that the person arranges: 置顶,
// 最近, each group, each project, one row per Auto. A row is one line; a
// second line for what asks, why it stopped, or (D1122) where a task on its way
// stands. 进行中 / In progress is first: what is on its way stands there and nowhere
// else but in 置顶; no other change of state moves a row. The order, pins, folds and to-dos are kept on
// the home (OnHand.Sidebar) and changed by the sidebar and task_group frames.

import (
	"fmt"
	"math"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	keycaps "github.com/wey-gu/ducter/apps/desktop/internal/keys"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

const (
	sbDoneMax     = 5   // a part shows the finished (today and yesterday) up to five, then 还有 n 个做完的
	sbFrom        = 960 // the sidebar beside the board from here; narrower, the lens's row of names
	sbFirstPinFor = 4 * time.Second
	sbUndoFor     = 8 * time.Second
	sbDragStart   = 4 // points the pointer moves before a press is a drag
)

// sidebarWidth is the sidebar at a window w wide: 288 at 1400, 256 to 300.
func sidebarWidth(w float32) float32 {
	return float32(math.Round(float64(min(max(w*0.206, 256), 300))))
}

// The sidebar's dragged width stays in this room (D1026): never so narrow a title is a stub,
// never so wide the task beside it is squeezed under sbTaskMin.
const (
	sbMinW    = 220
	sbMaxW    = 440
	sbTaskMin = 560
)

// sideW is the sidebar at a window w wide: the width the person dragged on this Mac, else the
// window's own (D1026).
func (a *App) sideW(w float32) float32 {
	d := a.Local.SidebarWidth()
	if d <= 0 {
		return sidebarWidth(w)
	}
	return float32(math.Round(float64(max(sbMinW, min(d, sbMaxW, max(sbMinW, w-sbTaskMin))))))
}

// sidebarState is what this Mac holds while the sidebar is drawn.
type sidebarState struct {
	wayKept   map[string]bool     // D1234: at work in 进行中 since the window was last hidden
	hidden    bool                // ⌃⌘S folded it beside an opened task (this Mac only)
	shown     bool                // ⌃⌘S showed it where it folds by width
	over      bool                // D1026: drawn as the sheet over a window too narrow for it beside
	overAt    string              // the place the sheet opened over (it goes when that changes)
	more      map[string]bool     // parts whose finished rows beyond five are open
	todoAdd   string              // the part a new to-do is being written in ("" none)
	todoDraft string              // its words
	todoEdit  string              // the to-do edited in place
	editDraft string              // its words
	rename    string              // the task renamed in place (D1023)
	nameDraft string              // its new name
	nameNext  string              // a task just grouped: its new group opens its name in place
	firstPin  time.Time           // when the first pin said its one line
	raised    string              // D1137: the one row of what is open on the right ("" none)
	scroll    ui.ScrollState      // where its list stands, the same from one place to the next (D1154)
	shownFor  string              // and the last one scrolled into sight
	groupLens string              // a group's head narrowing the board ("" none)
	slots     []sbSlot            // the rows as this frame lays them
	last      []sbSlot            // and as the last frame laid them, for a drop
	focusFor  string              // a field just opened takes the keyboard once
	drag      sbDrag              // the row being dragged
	undo      *protocol.TaskGroup // a group just taken apart, for 撤销 / Undo
	tipSeen   bool                // the first pin's line has been shown on this Mac
	menus     map[string]*bool    // each row's and head's ⋯ menu, open or not, so its ⋯ stays while it is
}

// sbItem is one row: a task, an Auto, a to-do, or a pinned group or project.
type sbItem struct {
	ref   protocol.SidebarRef
	task  *store.Task
	keep  *protocol.KeepSheet
	round *store.Task // in 进行中, the round that Auto is at work on (D1234)
	todo  *protocol.SidebarTodo
	group *protocol.TaskGroup
	proj  *lensGroup
	part  string              // the part it stands in
	done  bool                // finished: it recedes after the open rows
	sub   bool                // a pinned group's own task or to-do, under its row, one step in (D1154)
	under bool                // it reviews or tests the work in the row above, one step in (D1226)
	in    *protocol.TaskGroup // and that group
	nth   int                 // its place among the pinned, from 1: ⌃1…⌃9 (0 none)
	at    time.Time
	began time.Time // D1245: on its way in a group: when its work was opened, which orders it there (else zero)
}

// sbPart is one part of the sidebar.
type sbPart struct {
	key   string // "pinned", "inprogress", "recent", "group:<id>", "project:<key>"
	name  string
	group *protocol.TaskGroup
	proj  *lensGroup
	rows  []sbItem // open, then finished (done)
	n     int      // how many are on their way in it: 进行中's rows, a group's own (D1245)
}

// sbSlot is a row's place in the last frame.
type sbSlot struct {
	item sbItem
	head bool // a part's head (a drop onto it joins the part)
	part string
	r    ui.Rect
}

// sbDrag is a row held and moved.
type sbDrag struct {
	key      string // the row's key ("" none)
	item     sbItem
	dy, dx   float32
	gx, gy   float32 // where in the row it was taken hold of
	on       bool    // moved far enough to be a drag
	from     ui.Rect
	canceled bool
	released bool
}

func sbKey(r protocol.SidebarRef) string { return r.Kind + ":" + r.ID }

// sidebarView is the home's sidebar, or an empty one.
func (a *App) sidebarView() *protocol.SidebarView {
	if a.S.OnHand != nil && a.S.OnHand.Sidebar != nil {
		return a.S.OnHand.Sidebar
	}
	return &protocol.SidebarView{}
}

// sbFolded is whether a part is folded: as the person just asked, until the
// home's sidebar says the same (a fold waits a round trip to the home, which
// can be a second or more; without this a click seemed to do nothing, and a
// second click undid the first).
func (a *App) sbFolded(key string) bool {
	return slices.Contains(a.sidebarView().Folded, key) // D1036: a fold is shown ahead of the home
}

// sidebarRefused is the home's no to a sidebar change: the folds asked for go
// back to how the home has them, and the person hears it once.
func (a *App) sidebarRefused() {
	a.deskRefused()
	a.toast(a.L.T("sidebar.refused"))
}

// sidebarParts lays the board into the person's parts.
func (a *App) sidebarParts(b store.Board) []sbPart {
	sv := a.sidebarView()
	var hidden map[string]bool
	if a.S.OnHand != nil && a.S.OnHand.Keeps != nil {
		hidden = a.roundIDs() // D966 (a): an Auto's rounds are never rows (what is handed to it is, D1122)
	}
	now := a.Now()
	y, m, d := now.Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, now.Location())
	taskAt := func(x *store.Task) time.Time {
		if x.Card != nil {
			return store.ParseTime(x.Card.UpdatedAt)
		}
		return time.Time{}
	}
	var tasks []*store.Task
	byID := map[string]*store.Task{}
	for _, l := range b.Lanes {
		for _, x := range l {
			if byID[x.ID] != nil || (hidden[x.ID] && !a.waitsForYou(x) && !(a.Route == RouteTask && a.TaskID == x.ID)) {
				continue
			}
			byID[x.ID] = x
			tasks = append(tasks, x)
		}
	}
	finished := func(x *store.Task) bool { return finishedAtt(x.Attention()) && !a.waitsForYou(x) && !a.onTheWay(x) } // D1099, D1122
	// Groups, as the home has them (the partner's in their order, then the person's).
	var groups []*protocol.TaskGroup
	if a.S.OnHand != nil {
		for i := range a.S.OnHand.Groups {
			g := &a.S.OnHand.Groups[i]
			if a.S.AwayNow[g.ID] {
				continue
			}
			groups = append(groups, g)
		}
	}
	projects := map[string]*lensGroup{}
	var projOrder []string
	lg := a.lensGroups(b)
	for i := range lg {
		g := &lg[i]
		if g.kind != "" || g.key == "" || g.key == lensOther || g.key == lensComputers {
			continue
		}
		projects[g.key] = g
		projOrder = append(projOrder, g.key)
	}
	parts := map[string]*sbPart{}
	order := []string{"pinned", "inprogress", "recent"} // D1154: what the person placed, then what is under way
	parts["inprogress"] = &sbPart{key: "inprogress", name: a.L.T("sidebar.way")}
	parts["pinned"] = &sbPart{key: "pinned", name: a.L.T("sidebar.pinned")}
	parts["recent"] = &sbPart{key: "recent", name: a.L.T("sidebar.recent")}
	for _, g := range groups {
		k := "group:" + g.ID
		parts[k] = &sbPart{key: k, name: g.Name, group: g}
		order = append(order, k)
	}
	for _, k := range projOrder {
		pk := "project:" + k
		parts[pk] = &sbPart{key: pk, name: projects[k].name, proj: projects[k]}
		order = append(order, pk)
	}

	used := map[string]bool{}
	// 置顶 / Pinned: in the person's order; a pinned task stays after it finishes.
	pins := a.deskPins(sv.Pins)
	held := map[string]bool{} // D1154: a pinned group's tasks stand under its row, and nowhere else
	for _, p := range pins {
		it := sbItem{ref: p, part: "pinned"}
		switch p.Kind {
		case "task":
			x := byID[p.ID]
			if x == nil {
				x = a.S.Task(p.ID)
			}
			if x == nil {
				continue
			}
			it.task, it.done, it.at = x, finished(x), taskAt(x)
		case "group":
			pt := parts["group:"+p.ID]
			if pt == nil {
				continue
			}
			it.group = pt.group
			for _, id := range groupTasks(pt.group) {
				held[id] = true
			}
		case "project":
			pt := parts["project:"+p.ID]
			if pt == nil {
				continue
			}
			it.proj = pt.proj
		case "keep":
			it.keep = a.keepSheetByID(p.ID)
			if it.keep == nil {
				continue
			}
		default:
			continue
		}
		used[sbKey(p)] = true
		pin := parts["pinned"]
		pin.n++
		it.nth = pin.n
		pin.rows = append(pin.rows, it)
		if it.group == nil || a.sbFolded("group:"+it.group.ID) {
			continue
		}
		// Its tasks, always listed, in the layout's own order (D1154).
		for _, id := range slices.Concat(layCols(sv.Layouts[it.group.ID], groupTasks(it.group))...) {
			if x := a.S.Task(id); x != nil {
				pin.rows = append(pin.rows, sbItem{ref: protocol.SidebarRef{Kind: "task", ID: id}, task: x, part: "pinned", sub: true, in: it.group, done: finished(x) || x.Attention() == protocol.Dropped, at: taskAt(x)})
			}
		}
		for i := range sv.Todos {
			if td := &sv.Todos[i]; td.GroupID == it.group.ID {
				pin.rows = append(pin.rows, sbItem{ref: protocol.SidebarRef{Kind: "todo", ID: td.ID}, todo: td, part: "pinned", sub: true, in: it.group, done: td.DoneAt != ""})
			}
		}
	}
	for _, x := range tasks {
		ref := protocol.SidebarRef{Kind: "task", ID: x.ID}
		if used[sbKey(ref)] || held[x.ID] {
			continue
		}
		done := finished(x)
		at := taskAt(x)
		// D1245: a group is whole: what is on its way in it stands there, and 进行中 has the rest. A review
		// goes where the work it reviews is.
		g := ""
		if h := a.groupHolding(x); h != nil {
			g = h.ID
		}
		if a.onTheWay(x) {
			if pt := parts["group:"+g]; g != "" && pt != nil && !used["group:"+g] {
				pt.n++
				pt.rows = append(pt.rows, sbItem{ref: ref, task: x, part: pt.key, at: at, began: openedAt(x)})
				continue
			}
			parts["inprogress"].rows = append(parts["inprogress"].rows, sbItem{ref: ref, task: x, part: "inprogress", at: at})
			continue
		}
		// D1082: yesterday's finished stay too (a task left unfinished last night was nowhere to be
		// seen in the morning); before that it is in 做过的事, found by ⌘K.
		if done && at.Before(today.AddDate(0, 0, -1)) {
			continue
		}
		part := "recent"
		if g != "" && parts["group:"+g] != nil {
			part = "group:" + g
		} else if k := lensKey(x); projects[k] != nil {
			part = "project:" + k
		}
		if used["group:"+strings.TrimPrefix(part, "group:")] && strings.HasPrefix(part, "group:") {
			continue // its group is pinned: the group's one row stands for it
		}
		if strings.HasPrefix(part, "project:") && used["project:"+strings.TrimPrefix(part, "project:")] {
			continue
		}
		parts[part].rows = append(parts[part].rows, sbItem{ref: ref, task: x, part: part, done: done, at: at})
	}
	// D1137: what is open on the right always has a row: a task finished long ago, put away, or one
	// whose PR another row holds stands in 最近 while it is open.
	if a.Route == RouteTask && !a.sbHas(parts, a.TaskID) {
		if x := a.S.Task(a.TaskID); x != nil && (x.Open != nil || x.Card != nil) {
			it := sbItem{ref: protocol.SidebarRef{Kind: "task", ID: x.ID}, task: x, part: "recent", done: finished(x), at: taskAt(x)}
			parts["recent"].rows = append(parts["recent"].rows, it)
		}
	}
	for i := range sv.Todos {
		td := &sv.Todos[i]
		part := "recent"
		switch {
		case used["group:"+td.GroupID]:
			continue // under its group's own row
		case td.GroupID != "" && parts["group:"+td.GroupID] != nil:
			part = "group:" + td.GroupID
		case td.ProjectKey != "" && parts["project:"+td.ProjectKey] != nil:
			part = "project:" + td.ProjectKey
		}
		at := store.ParseTime(td.At)
		parts[part].rows = append(parts[part].rows, sbItem{ref: protocol.SidebarRef{Kind: "todo", ID: td.ID}, todo: td, part: part, done: td.DoneAt != "", at: at})
	}
	// D1245: a group with an open task stands over 进行中; one all done stays under 最近.
	slices.SortStableFunc(order, func(x, y string) int { return sbStands(parts[x]) - sbStands(parts[y]) })
	var out []sbPart
	for _, k := range order {
		p := parts[k]
		switch k {
		case "pinned":
		case "inprogress":
			p.rows = a.standUnder(a.wayRows(p.rows))
			// D1234: an Auto at work now, after the tasks, unless it is pinned or its round has a row of its own.
			for _, x := range a.autosAtWork(b) {
				ref := protocol.SidebarRef{Kind: "keep", ID: x.keep.ID}
				if !used[sbKey(ref)] && !used["task:"+x.task.ID] && byID[x.task.ID] == nil {
					p.rows = append(p.rows, sbItem{ref: ref, keep: x.keep, round: x.task, part: k})
				}
			}
			p.n = len(p.rows)
		default:
			p.rows = a.standUnder(sbOrder(p.rows, sv.Order[k]))
		}
		mine := p.group != nil && p.group.By == "you" && !used[k] // pinned, its one row is in 置顶
		if len(p.rows) == 0 && !mine {
			continue
		}
		out = append(out, *p)
	}
	return out
}

// sbStands is where a part stands among the parts: 置顶, the groups with a task that is open
// (on its way, or waiting for the person), then the rest as they come.
func sbStands(p *sbPart) int {
	switch {
	case p.key == "pinned":
		return 0
	case p.group != nil && slices.ContainsFunc(p.rows, func(r sbItem) bool { return r.task != nil && !r.done }):
		return 1
	}
	return 2
}

// sbHas says whether a task has a row in the parts, its own or its pinned group's or project's.
func (a *App) sbHas(parts map[string]*sbPart, id string) bool {
	for _, p := range parts {
		for _, r := range p.rows {
			if a.sbRowOf(r, id) != "" {
				return true
			}
		}
	}
	return false
}

// sbRowOf is what a row is to a task: "own", "in" (a pinned group or project it is part of), or "".
func (a *App) sbRowOf(r sbItem, id string) string {
	switch {
	case r.task != nil && r.task.ID == id:
		return "own"
	case r.group != nil && slices.ContainsFunc(r.group.Members, func(m protocol.GroupMember) bool { return m.TaskID == id }):
		return "in"
	case r.proj != nil && slices.ContainsFunc(r.proj.tasks, func(x *store.Task) bool { return x.ID == id }):
		return "in"
	}
	return ""
}

// rowKey is a row's key: a pinned group's own task is not that task's own pin.
func (it sbItem) rowKey() string {
	if it.sub {
		return "sub:" + sbKey(it.ref)
	}
	return sbKey(it.ref)
}

// The sidebar's two fixed places, as the row raised says them (D1154).
const (
	sbAll  = "place:all"
	sbAuto = "place:auto"
)

// sbRaisedIn is the one row raised (D1137): what is open on the right, never what was clicked last. A
// task's own row (under its group's, when that is pinned), else its folded group's or project's; an
// Auto's own, else Auto; on All tasks the project it is narrowed to, else All tasks.
func (a *App) sbRaisedIn(parts []sbPart) string {
	own, in := "", ""
	for _, p := range parts {
		for _, r := range p.rows {
			switch {
			case a.Route == RouteTask:
				switch a.sbRowOf(r, a.TaskID) {
				case "own":
					if own == "" || r.sub { // the same task can be a pin of its own and a tab of the layout in front
						own = r.rowKey()
					}
				case "in":
					if in == "" {
						in = r.rowKey()
					}
				}
			case a.Route != RouteOnHand:
			case a.oh.keep.open != "":
				if r.keep != nil && r.keep.ID == a.oh.keep.open {
					own = r.rowKey()
				}
			case r.group != nil && a.sbLensOn(&sbPart{group: r.group}), r.proj != nil && a.sbLensOn(&sbPart{proj: r.proj}):
				own = r.rowKey()
			}
		}
	}
	switch {
	case own != "" || in != "" || a.Route == RouteTask:
		return firstNonEmpty(own, in)
	case a.Route != RouteOnHand:
		return ""
	case a.oh.keep.open != "":
		return sbAuto
	case a.oh.sb.groupLens != "" || a.Local.Lens() != "":
		return "" // narrowed by a part's own head, which says so
	}
	return sbAll
}

// sbOrder: open rows first, then today's finished. Among the open, what the
// person never dragged comes first: what is on its way in the order it was
// opened (so a step moves no row), then newest come-back first; then the person's
// order. The finished, newest first.
func sbOrder(rows []sbItem, kept []string) []sbItem {
	pos := map[string]int{}
	for i, id := range kept {
		pos[id] = i + 1
	}
	sort.SliceStable(rows, func(i, j int) bool {
		x, y := rows[i], rows[j]
		if x.done != y.done {
			return !x.done
		}
		if x.done {
			return x.at.After(y.at)
		}
		px, py := pos[x.ref.ID], pos[y.ref.ID]
		switch {
		case px == 0 && py == 0 && !x.began.Equal(y.began):
			return x.began.After(y.began)
		case px == 0 && py == 0:
			return x.at.After(y.at)
		case px == 0 || py == 0:
			return px == 0
		}
		return px < py
	})
	return rows
}

// sbHeads: no heads at all while there is one kind of thing (D966), or one task on its way and
// nothing else (D1028).
func sbHeads(parts []sbPart) bool {
	return !(len(parts) == 1 && (parts[0].key == "recent" || parts[0].key == "inprogress" && len(parts[0].rows) == 1))
}

// sidebarOn says whether the sidebar stands beside the board at width w.
func sidebarOn(w float32) bool { return w >= sbFrom }

// sidebar is the column itself: the needs line, the parts, the foot.
func (a *App) sidebar(c *ui.Context, w float32) {
	t := a.T
	a.aheadTick(c) // D1036
	b := a.S.Board()
	parts := a.sidebarParts(b)
	a.oh.sb.raised = a.sbRaisedIn(parts)
	a.sidebarKeys(c, parts)
	a.sidebarNameNext()
	prev := a.oh.room
	a.oh.room = "rail"
	defer func() { a.oh.room = prev }()
	a.oh.sb.last = append(a.oh.sb.last[:0], a.oh.sb.slots...)
	a.oh.sb.slots = a.oh.sb.slots[:0]
	col := ui.Column(c.Key("sidebar")).Width(w).Shrink(0).MinHeight(0).Background(t.BgDeep).Label(a.L.T("sidebar"))
	if a.oh.sb.over {
		col.Grow(1)
	} else {
		col.BorderWidth(0, 1, 0, 0).BorderColor(t.LineSoft)
	}
	col.Children(func() {
		// Find and what needs the person stay put; the parts scroll under them.
		ui.Column(c.Key("sb-head")).Shrink(0).Gap(t.S3).Padding(t.S4, t.S2, t.S2, t.S2).Children(func() { a.sidebarTop(c, b) })
		ui.Box(c.Key("sb-list")).Grow(1).MinHeight(0).Children(func() {
			ui.Scroll(c.Key("sb-scroll")).TrackScroll(&a.oh.sb.scroll).Grow(1).MinHeight(0).Children(func() {
				ui.Column(c.Key("sb-in")).Gap(t.S4).Padding(t.S2, t.S2, t.S7, t.S2).Children(func() {
					heads := sbHeads(parts)
					for i := range parts {
						a.sidebarPart(c, &parts[i], heads)
					}
					if a.oh.sb.todoAdd == "recent" && !slices.ContainsFunc(parts, func(p sbPart) bool { return p.key == "recent" }) {
						a.todoField(c, "recent")
					}
					// D455: ＋ 添加文件夹 on any computer of the home.
					if ok, _ := a.afComputers(); len(ok) > 0 {
						ui.Row(c.Key("add")).Padding(0, t.S2).Children(func() {
							if a.quietButton(c, "onhand-add-folder", "＋ "+a.L.T("onhand.addfolder"), a.L.T("addfolder.about"), false, 0) {
								a.OpenAddFolder()
							}
						})
					}
				})
			})
			// The list fades into the foot, so a row going under it reads as scrolled, never cut.
			ui.Box(c.Key("sb-fade")).Absolute().Left(0).Right(0).Bottom(0).Height(t.S5).AccessHidden(true).
				LinearGradient(ui.LinearGradient{From: t.BgDeep.Alpha(0), To: t.BgDeep, Angle: 180})
		})
		ui.Column(c.Key("sb-foot")).Shrink(0).BorderWidth(1, 0, 0, 0).BorderColor(t.Line).
			Padding(t.S2, t.S3, t.S4, t.S3).Gap(1).Children(func() {
			if a.quietButton(c, "rail-past", a.L.T("past.link"), "", false, 1) {
				a.OpenPast("")
			}
			a.didLink(c, "rail-did")
		})
		// D1026: its right edge is the shared grip (drag, arrows, a double click puts it back).
		if !a.oh.sb.over {
			a.edgeGrip(c, "sb-grip", a.L.T("sidebar.resize"), false, w, sbMinW, sbMaxW, a.Local.SetSidebarWidth, func() { a.Local.SetSidebarWidth(0) })
		}
	})
	a.sidebarDrop(c)
}

// sidebarBeside is the sidebar beside a page, the same column wherever Tasks is (D1154): it holds
// still while the page beside it comes in, and slides away only when it is folded.
func (a *App) sidebarBeside(c *ui.Context, on bool) {
	w := float32(0)
	if on {
		w = a.sideW(a.barW())
	}
	box := a.slide(c, "rail", w, func(cw float32) { a.sidebar(c, cw) })
	still := float32(0)
	if a.nav.from == RouteOnHand || a.nav.from == RouteTask {
		still = -1
	}
	a.pagePose(c, box, still)
}

// sidebarToggle is the bar's 任务栏: it shows the sidebar where it is folded (⌃⌘S).
func (a *App) sidebarToggle(c *ui.Context) {
	label := a.L.T("sidebar")
	if a.iconButtonTip(c, "sidebar-toggle", label, label+" (⌃⌘S)", a.T.ControlSM, btnText, drawSidebarGlyph) {
		a.ToggleSidebar()
	}
}

// sidebarTop is Find (D1036: 新建 in the bar is the one way to a new task or to-do), then {n} 个待你处理 with
// 下一个 while anything needs the person, the pinned apps, and the two fixed places: 全部任务 and Auto (D1154).
func (a *App) sidebarTop(c *ui.Context, b store.Board) {
	t := a.T
	ui.Row(c.Key("sb-top")).Gap(t.S2).AlignItems(ui.Center).Children(func() {
		// D966: Find wears the shared find field (找设置's) and opens 找什么都行 (⌘K).
		ui.Box(c.Key("sb-find-box")).Grow(1).MinWidth(0).Children(func() {
			if a.findOpener(c, "sb-find", a.L.T("pal.label"), "⌘K") {
				a.OpenSwitcher()
			}
		})
	})
	needs := a.needsYouIn(b, true)
	if len(needs) > 0 {
		a.sidebarNeeds(c, b, len(needs))
	}
	a.sidebarApps(c)
	ui.Column(c.Key("sb-places")).Gap(1).Children(func() {
		n, rounds := 0, a.roundIDs()
		for _, x := range tableTasks(b) {
			if rounds[x.ID] && !a.waitsForYou(x) && !a.atWork(x) {
				continue // an Auto counts while it works (D1234)
			}
			if !finishedAtt(x.Attention()) || a.waitsForYou(x) || a.onTheWay(x) {
				n++
			}
		}
		if a.sidebarPlace(c, sbAll, a.L.T("onhand.all"), n, "⌘2", func(ink ui.Color) { a.glyph(c, 18, drawOnHand(ink)) }) {
			a.goAllTasks()
		}
		// Always there, so its page is found with none on it too (D1153); its number is how many are on duty.
		if a.sidebarPlace(c, sbAuto, a.L.T("keep.section"), a.ongoingCount(), "", func(ui.Color) { a.keepMark(c, "auto", a.autoPlaceLife(), 20) }) {
			a.OpenOngoing()
		}
	})
}

// sidebarPlace is one of the sidebar's fixed places (D1154; one of the shared controls, D161):
// sidebarRow's shape with the place's own glyph for its mark and how many it holds at the right. Its
// key is its tooltip's.
func (a *App) sidebarPlace(c *ui.Context, key, name string, n int, keys string, mark func(ink ui.Color)) bool {
	t := a.T
	count := ""
	if n > 0 {
		count = fmt.Sprint(n)
	}
	tip := name
	if keys != "" {
		tip += " (" + keycaps.Hint(keys) + ")"
	}
	row := ui.Row(c.Key(key)).Gap(t.S2+2).Padding(t.S2-1, t.S3, t.S2-1, t.S2+2).Radius(t.RadiusMD).AlignItems(ui.Center).
		Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(spoken(a.L, name, count)).Tooltip(tip).Focusable()
	ink := t.InkSoft
	if a.oh.sb.raised == key {
		a.knob(row)
		row.AccessSelected(true)
		ink = t.Ink
	} else {
		a.rowHover(c, row, groundNeutral(), false)
	}
	row.Children(func() {
		ui.Box(c.Key("mk")).Size(20, t.SM*1.45).AlignItems(ui.Center).Justify(ui.Center).Shrink(0).Children(func() { mark(ink) })
		uiText(c.Key("t"), name).FontSize(t.SM).FontWeight(500).LineHeight(1.45).TextColor(t.Ink).SingleLine().Grow(1).MinWidth(0)
		if count != "" {
			uiText(c.Key("n"), count).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(0)
		}
	})
	return row.Clicked()
}

func (a *App) sidebarNeeds(c *ui.Context, b store.Board, n int) {
	t := a.T
	ui.Row(c.Key("sb-needs")).Gap(t.S2).AlignItems(ui.Center).Padding(t.S1, t.S2, t.S1, t.S3).Radius(t.RadiusMD).Background(t.NeedsYou.Surface).Children(func() {
		uiText(c, a.L.T(oneKey("sidebar.needs", n), n)).FontSize(t.SM).FontWeight(600).TextColor(t.NeedsYou.Ink).SingleLine().Grow(1).MinWidth(0)
		if a.quietButton(c, "sb-next", a.L.T("sidebar.next"), a.L.T("sidebar.next")+" (⌘J)", true, 1) {
			a.nextNeeds(b)
		}
	})
}

// sidebarApps are the pinned mini apps (D1109), whichever partner made them: a
// row each with its own line, above the tasks, in one place beside a task too.
func (a *App) sidebarApps(c *ui.Context) {
	var pins []protocol.AppMeta
	for _, m := range a.shelfApps() {
		if m.Pinned && len(pins) < 4 {
			pins = append(pins, m)
		}
	}
	if len(pins) == 0 {
		return
	}
	ui.Column(c.Key("sb-apps")).Children(func() {
		for i := range pins {
			if a.sidebarAppRow(c, &pins[i]) {
				a.openApp(pins[i].ID)
			}
		}
	})
}

// sidebarAppRow is a pinned app's row: sidebarRow's shape with the app's clay for its mark.
func (a *App) sidebarAppRow(c *ui.Context, m *protocol.AppMeta) bool {
	t := a.T
	line := strings.TrimSpace(m.Summary)
	row := ui.Row(c.Key("sb-app:"+m.ID)).Gap(t.S2+2).Padding(t.S2-1, t.S3, t.S2-1, t.S2+2).Radius(t.RadiusMD).AlignItems(ui.Start).
		Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(spoken(a.L, a.L.T("board.open", m.Name), line)).Focusable()
	a.rowHover(c, row, groundNeutral(), false)
	row.Children(func() {
		ui.Box(c.Key("mk")).Size(20, t.SM*1.45).AlignItems(ui.Center).Justify(ui.Center).Shrink(0).Children(func() { a.appClay(c, "tile", 20, m, false) })
		ui.Column(c.Key("tx")).Grow(1).Shrink(1).MinWidth(0).Gap(1).Children(func() {
			uiText(c.Key("t"), autospace(m.Name)).FontSize(t.SM).FontWeight(500).LineHeight(1.45).TextColor(t.Ink).SingleLine().MinWidth(0).Tooltip(m.Name)
			if line != "" {
				uiText(c.Key("l2"), autospace(line)).FontSize(t.XS).LineHeight(1.4).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().MinWidth(0)
			}
		})
	})
	return row.Clicked()
}

// nextNeeds opens the next thing that needs the person after the one open (⌘J).
func (a *App) nextNeeds(b store.Board) {
	items := a.needsYouIn(b, true)
	if len(items) == 0 {
		return
	}
	at := -1
	for i, it := range items {
		if it.task != nil && a.Route == RouteTask && it.task.ID == a.TaskID {
			at = i
		}
	}
	for n := 1; n <= len(items); n++ {
		it := items[(at+n+len(items))%len(items)]
		switch {
		case it.task != nil:
			a.OpenTask(it.task.ID)
			return
		case it.keep != "":
			a.Route = RouteOnHand
			a.openKeep(it.keep)
			return
		}
	}
	a.Route = RouteOnHand // a question of no task: it is on the board's 等你
}

// sidebarPart is one part: its head (when heads show), its open rows, today's finished.
func (a *App) sidebarPart(c *ui.Context, p *sbPart, heads bool) {
	t := a.T
	folded := a.sbFolded(p.key)
	ui.Column(c.Key("sbp:" + p.key)).Gap(1).Children(func() {
		if heads {
			a.sidebarHead(c, p, folded)
		}
		if folded && heads {
			// D1137: folded, a part still shows what is open on the right.
			for _, r := range p.rows {
				if r.rowKey() == a.oh.sb.raised {
					a.sidebarRow(c, r)
				}
			}
			return
		}
		if p.key == "inprogress" {
			a.sidebarWay(c, p)
			return
		}
		var open, done []sbItem
		for _, r := range p.rows {
			if r.done && p.key != "pinned" {
				done = append(done, r)
			} else {
				open = append(open, r)
			}
		}
		for i, r := range open {
			a.sidebarRow(c, r)
			if g := firstGroup(r.group, r.in); g != nil && p.key == "pinned" && a.oh.sb.todoAdd == "group:"+g.ID && (i+1 == len(open) || open[i+1].in != g) {
				a.todoField(c, "group:"+g.ID) // a pinned group's new to-do is written under its rows
			}
		}
		shown := done
		if len(done) > sbDoneMax && !a.oh.sb.more[p.key] {
			shown = slices.Clone(done[:sbDoneMax])
			for _, r := range done[sbDoneMax:] {
				if r.rowKey() == a.oh.sb.raised {
					shown = append(shown, r)
				}
			}
		}
		for _, r := range shown {
			a.sidebarRow(c, r)
		}
		if len(shown) < len(done) {
			ui.Row(c.Key("more")).Padding(t.S1, t.S3).Children(func() {
				if a.quietButton(c, "sb-more:"+p.key, a.L.T("sidebar.more", len(done)-len(shown)), "", false, 2) {
					if a.oh.sb.more == nil {
						a.oh.sb.more = map[string]bool{}
					}
					a.oh.sb.more[p.key] = true
				}
			})
		}
		if a.oh.sb.todoAdd == p.key {
			a.todoField(c, p.key)
		}
	})
}

func firstGroup(x, y *protocol.TaskGroup) *protocol.TaskGroup {
	if x != nil {
		return x
	}
	return y
}

// sbFocus gives a field just opened the keyboard, once.
func (a *App) sbFocus(in ui.Element, key string) {
	if a.oh.sb.focusFor != key {
		a.oh.sb.focusFor = key
		in.Focus()
	}
}

// sbInline is every field the sidebar opens in place (D1023): a new to-do, a
// to-do's words, a group's or a task's name. Each closes the same ways: Enter
// keeps it, Esc or its ✕ leaves it as it was, and a press anywhere else keeps
// what was written (an empty field just closes), as Reminders and Finder do.
func (a *App) sbInline(c *ui.Context, key, label string, v *string, placeholder string, keep func(text string), done func()) {
	t := a.T
	row := ui.Row(c.Key("inline:"+key)).Gap(t.S1).AlignItems(ui.Center).Padding(t.S1, t.S2)
	closed := false
	finish := func(save bool) {
		if closed {
			return
		}
		closed = true
		if text := strings.TrimSpace(*v); save && text != "" {
			keep(text)
		}
		*v = ""
		a.oh.sb.focusFor = ""
		done()
	}
	row.Children(func() {
		in := a.lineFieldW(c, "sbf:"+key, label, v, placeholder, false, 0, func() { finish(true) })
		in.Grow(1)
		a.sbFocus(in, key)
		cancel := a.L.T("sidebar.field.cancel")
		if a.iconButtonTip(c, "sbx:"+key, cancel, cancel+" (Esc)", 20, btnText, drawCrossSmall) {
			finish(false)
		}
	})
	if row.PressedOutside() {
		finish(true)
	}
}

// todoField writes a new to-do into a part.
func (a *App) todoField(c *ui.Context, part string) {
	a.sbInline(c, "todo-add:"+part, a.L.T("sidebar.todo"), &a.oh.sb.todoDraft, a.L.T("sidebar.todo"), func(text string) {
		f := protocol.SidebarFrame{Op: "todo_add", Text: text}
		switch {
		case strings.HasPrefix(part, "group:"):
			f.GroupID = strings.TrimPrefix(part, "group:")
		case strings.HasPrefix(part, "project:"):
			f.ProjectKey = strings.TrimPrefix(part, "project:")
		}
		a.sbSend(f)
	}, func() { a.oh.sb.todoAdd = "" })
}

// sidebarHead is a part's head (D966; one of the shared controls, D161): the
// chevron folds it, kept on the home; a group's or project's name narrows the
// board; its ⋯ (right-click) pins, renames, takes a group apart.
func (a *App) sidebarHead(c *ui.Context, p *sbPart, folded bool) {
	t := a.T
	if a.groupNaming(c, p.group) {
		return
	}
	head := ui.Row(c.Key("head")).Gap(t.S1).AlignItems(ui.Center).MinHeight(28).Padding(t.S2, t.S2, 2, t.S1).Radius(t.RadiusSM)
	a.oh.sb.slots = append(a.oh.sb.slots, sbSlot{head: true, part: p.key, r: head.Bounds()})
	dropOn := a.oh.sb.drag.on && a.sbTarget().head && a.sbTarget().part == p.key
	if dropOn {
		head.Background(t.SurfaceSunken)
	}
	head.Children(func() {
		label := a.L.T("onhand.fold.close")
		if folded {
			label = a.L.T("onhand.fold.open")
		}
		chev := ui.Box(c.Key("chev")).Size(20, 20).Radius(10).AlignItems(ui.Center).Justify(ui.Center).Shrink(0).
			Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(label + " " + p.name).Focusable()
		ink := t.InkMuted
		if chev.Hovered() || head.Hovered() {
			ink = t.InkSoft
		}
		chev.Children(func() { a.glyph(c, 12, drawChevron(ink, !folded)) })
		if chev.Clicked() {
			a.sbFold(p.key)
		}
		narrows := p.group != nil || p.proj != nil
		name := ui.Row(c.Key("name")).Gap(t.S2).AlignItems(ui.Baseline).Grow(1).MinWidth(0)
		if narrows {
			name.Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(p.name).Focusable()
		}
		on := a.sbLensOn(p)
		name.Children(func() {
			ink := t.InkMuted
			if on || (narrows && name.Hovered()) {
				ink = t.Ink
			}
			uiText(c, p.name).FontSize(t.XS).FontWeight(700).TextColor(ink).SingleLine().Shrink(1).MinWidth(0).Tooltip(p.name).Role(ui.RoleHeading)
			if p.key == "inprogress" || p.group != nil && p.n > 0 {
				uiText(c.Key("n"), fmt.Sprint(p.n)).FontSize(t.XS).FontWeight(500).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(0)
			}
			if p.proj != nil && len(p.proj.where) > 0 {
				uiText(c.Key("where"), p.proj.where[0]).FontSize(t.XS).TextColor(t.Faint).SingleLine().Shrink(0)
			}
		})
		if narrows && name.Clicked() && (p.group == nil || !a.OpenGroup(p.group.ID)) { // D1154: a group is its layout
			a.sbNarrow(p)
		}
		// D677: a project's ＋ under the pointer or the focus: a new task there.
		if p.proj != nil && (head.Hovered() || head.FocusWithin()) {
			label := a.tp("onhand.project.new", p.proj.name)
			if a.iconButtonTip(c, "pplus:"+p.proj.key, label, label+" (⌘N)", 20, btnText, drawPlus) {
				a.newTaskIn(p.proj)
			}
		}
		if p.group != nil && p.group.By == "you" && (head.Hovered() || head.FocusWithin()) {
			if a.iconButtonTip(c, "todo:"+p.key, a.L.T("sidebar.todo"), a.L.T("sidebar.todo.add"), 20, btnText, drawPlus) {
				a.oh.sb.todoAdd, a.oh.sb.todoDraft = p.key, ""
			}
		}
		// D1023: what the right-click holds is also one visible ⋯, under the pointer or the focus.
		if sbHeadHasMenu(p) && (head.Hovered() || head.FocusWithin() || a.sbMenuOpen("h:"+p.key)) {
			a.sbMenuMark(c, "h:"+p.key, a.tp("sidebar.more.of", p.name), func(m *ui.Menu) { a.headMenu(c, m, p) })
		}
	})
	if p.key != "inprogress" { // nothing to do to it but fold it
		a.contextMenu(c, head, func(m *ui.Menu) { a.headMenu(c, m, p) })
	}
}

// groupNaming draws a group's name as a field in its head's or its pinned row's place while the person
// is renaming it.
func (a *App) groupNaming(c *ui.Context, g *protocol.TaskGroup) bool {
	if g == nil || a.oh.groupRename != g.ID {
		return false
	}
	a.sbInline(c, "rename:"+g.ID, a.L.T("group.rename"), &a.oh.groupDraft, a.L.T("group.make.name"), func(n string) {
		if n != g.Name {
			a.groupSend(protocol.TaskGroupFrame{Op: "rename", GroupID: g.ID, Name: n})
		}
	}, func() { a.oh.groupRename = "" })
	return true
}

// sbFold folds or opens a part, or a pinned group's rows: at once here (D1036), the home's a round
// trip later.
func (a *App) sbFold(key string) {
	op := "fold"
	if a.sbFolded(key) {
		op = "unfold"
	}
	a.sbSend(protocol.SidebarFrame{Op: op, Section: key})
}

// groupItems are what a group's menu holds wherever the group stands, after pinning.
func (a *App) groupItems(c *ui.Context, m *ui.Menu, g *protocol.TaskGroup) {
	if m.Item(a.L.T("sidebar.todo.add")).Chosen() {
		a.oh.sb.todoAdd, a.oh.sb.todoDraft = "group:"+g.ID, ""
		if a.sbFolded("group:" + g.ID) {
			a.sbFold("group:" + g.ID)
		}
	}
	if m.Item(a.L.T("desk.inall")).Chosen() {
		a.sbNarrow(&sbPart{group: g})
	}
	if m.Item(a.L.T("group.rename")).Chosen() {
		a.oh.groupRename, a.oh.groupDraft = g.ID, g.Name
	}
	if m.Item(a.L.T("group.ungroup")).Danger().Chosen() {
		a.ungroup(c, g)
	}
}

// headMenu is a part head's menu.
func (a *App) headMenu(c *ui.Context, m *ui.Menu, p *sbPart) {
	sv := a.sidebarView()
	var ref protocol.SidebarRef
	switch {
	case p.group != nil:
		ref = protocol.SidebarRef{Kind: "group", ID: p.group.ID}
	case p.proj != nil:
		ref = protocol.SidebarRef{Kind: "project", ID: p.proj.key}
	}
	if ref.Kind != "" {
		a.pinItem(c, m, ref, sv)
	}
	if p.group != nil {
		a.groupItems(c, m, p.group)
		return
	}
	if m.Item(a.L.T("sidebar.todo.add")).Chosen() {
		a.oh.sb.todoAdd, a.oh.sb.todoDraft = p.key, ""
	}
}

// pinItem is 置顶 / 取消置顶 in a menu.
func (a *App) pinItem(c *ui.Context, m *ui.Menu, ref protocol.SidebarRef, sv *protocol.SidebarView) {
	if sv.Pinned(ref.Kind, ref.ID) {
		if m.Item(a.L.T("sidebar.unpin")).Shortcut(ui.Shift, ui.KeyP).Chosen() {
			a.pin(c, ref, false)
		}
		return
	}
	if m.Item(a.L.T("sidebar.pin")).Shortcut(ui.Shift, ui.KeyP).Chosen() {
		a.pin(c, ref, true)
	}
}

// pin pins or unpins; the first pin on this Mac says its one line, once.
func (a *App) pin(c *ui.Context, ref protocol.SidebarRef, on bool) {
	op := "unpin"
	if on {
		op = "pin"
	}
	r := ref
	a.sbSend(protocol.SidebarFrame{Op: op, Ref: &r})
	if on && ref.Kind != "task" && ref.Kind != "group" && len(a.sidebarView().Pins) == 0 && !a.oh.sb.tipSeen && c != nil {
		a.oh.sb.tipSeen = true
		c.AddToast(ui.Toast{ID: "sb-first-pin", Title: a.L.T("sidebar.pin.first"), Timeout: sbFirstPinFor})
	}
}

// ungroup takes a group apart: its tasks go back where they were, 撤销 for 8 s.
func (a *App) ungroup(c *ui.Context, g *protocol.TaskGroup) {
	keep := *g
	a.groupSend(protocol.TaskGroupFrame{Op: "dissolve", GroupID: g.ID})
	if c == nil {
		return
	}
	c.AddToast(ui.Toast{ID: "sb-ungroup:" + g.ID, Title: a.L.T("sidebar.group.deleted", g.Name), Timeout: sbUndoFor, Action: a.L.T("sidebar.undo"), OnAction: func() {
		var ids []string
		for _, mb := range keep.Members {
			if mb.TaskID != "" {
				ids = append(ids, mb.TaskID)
			}
		}
		a.groupSend(protocol.TaskGroupFrame{Op: "make", Name: keep.Name, TaskIDs: ids, Persona: keep.Persona})
	}})
}

// sbLensOn: this part's head narrows the board now.
func (a *App) sbLensOn(p *sbPart) bool {
	if a.Route != RouteOnHand {
		return false
	}
	switch {
	case p.group != nil:
		return a.oh.sb.groupLens == p.group.ID
	case p.proj != nil:
		return a.oh.sb.groupLens == "" && a.Local.Lens() == p.proj.key
	}
	return false
}

// sbNarrow narrows the board to a group or a project (a second press lets go).
func (a *App) sbNarrow(p *sbPart) {
	on := a.sbLensOn(p)
	a.Route = RouteOnHand
	a.oh.sb.groupLens = ""
	a.Local.SetLens("")
	if on {
		return
	}
	switch {
	case p.group != nil:
		a.oh.sb.groupLens = p.group.ID
	case p.proj != nil:
		a.Local.SetLens(p.proj.key)
	}
}

// groupBoard narrows a board to a group's tasks.
func (a *App) groupBoard(b store.Board, id string) store.Board {
	in := map[string]bool{}
	if a.S.OnHand != nil {
		for _, g := range a.S.OnHand.Groups {
			if g.ID == id {
				for _, m := range g.Members {
					in[m.TaskID] = true
				}
			}
		}
	}
	var out store.Board
	for i, l := range b.Lanes {
		for _, x := range l {
			if in[x.ID] {
				out.Lanes[i] = append(out.Lanes[i], x)
			}
		}
	}
	out.Counts = protocol.Counts{NeedsYou: len(out.Lanes[store.LaneNeedsYou]), Working: len(out.Lanes[store.LaneWorking]), Waiting: len(out.Lanes[store.LaneWaiting]), DoneToday: store.DoneToday(out.Lanes[store.LaneDone], time.Now())}
	return out
}

// sbRowWords is a row's title, its right-hand words, its second line and that line's ink.
func (a *App) sbRowWords(it sbItem) (title, role, right, second string, ink ui.Color) {
	t := a.T
	ink = t.InkMuted
	switch {
	case it.task != nil:
		s := a.rowSays(it.task, rowCtx{room: roomSidebar, partner: a.shownPartnerID()})
		role = s.role
		title, right, second = keepWords(autospace(shortTitle(s.title))), s.time, s.sentence
		if n := a.listLeft(it.task); n > 0 {
			right = a.L.T("pieces.left", n) // big work: what is left says more than a time
		}
		if s.tone == "needs" {
			ink = t.NeedsYou.Ink
		} else if s.tone == "failed" {
			ink = t.Failed.Ink
		}
	case it.round != nil:
		s := a.rowSays(it.round, rowCtx{room: roomSidebar, partner: a.shownPartnerID()})
		title, role, right = keepWords(autospace(it.keep.Title)), s.role, s.time
	case it.keep != nil:
		k := it.keep
		title = k.Title
		if k.Life != "on" || k.Running || keepAwayRun(k) != nil {
			right = a.keepBeat(k) // 已暂停, 已结束; between rounds it only waits, and says no time (D1152)
		}
		// D988 (amends D966 (5) for an Auto): a round at work says where it stands on
		// the right (正在做, 在等, 这一轮没响应: the computer's name is the card's) and what it is
		// doing now on its second line.
		if run := keepRunOf(k); run != nil {
			right, _ = a.keepRunWords(run)
			if run.State == "away" {
				right = a.L.T("keep.beat.awayShort")
			}
			second = run.Now
		}
		if k.Asks > 0 {
			second, ink = a.L.T("keep.asks", k.Asks), t.NeedsYou.Ink // the only Auto row with a second line
		}
	case it.todo != nil:
		title = it.todo.Text
	case it.group != nil:
		title = it.group.Name // its tasks stand under it: how many needs no saying
		if it.nth > 0 && it.nth <= 9 {
			right = keycaps.Hint("⌃" + fmt.Sprint(it.nth))
		}
	case it.proj != nil:
		title = it.proj.name
		if n := len(it.proj.tasks); n > 0 {
			right = fmt.Sprint(n)
		}
	}
	return
}

// sidebarRow is one row (D966; one of the shared controls, D161): its mark on the
// ground, one line of title, the right-hand words; a second line only for
// what asks or why it stopped. It opens what it names (D542), drags to
// reorder, onto another row to group, onto 置顶 to pin.
func (a *App) sidebarRow(c *ui.Context, it sbItem) {
	t := a.T
	key := it.rowKey()
	if a.groupNaming(c, it.group) {
		return
	}
	title, says, right, second, ink := a.sbRowWords(it)
	opened := a.oh.sb.raised == key
	if it.todo != nil && a.oh.sb.todoEdit == it.todo.ID {
		td := it.todo
		a.sbInline(c, "edit:"+td.ID, a.L.T("sidebar.todo"), &a.oh.sb.editDraft, "", func(text string) {
			if text != td.Text {
				a.sbSend(protocol.SidebarFrame{Op: "todo_edit", TodoID: td.ID, Text: text})
			}
		}, func() { a.oh.sb.todoEdit = "" })
		return
	}
	if it.task != nil && a.oh.sb.rename == it.task.ID {
		x := it.task
		a.sbInline(c, "task-name:"+x.ID, a.L.T("sidebar.task.rename"), &a.oh.sb.nameDraft, shortTitle(x.Name()), func(text string) {
			if text != x.Name() {
				n := text
				a.send(protocol.PastMarkReq{T: "past_mark", TaskID: x.ID, Patch: protocol.PastMarkPatch{Name: &n}})
			}
		}, func() { a.oh.sb.rename = "" })
		return
	}
	role := ui.RoleLink
	row := ui.Row(c.Key("row:"+key)).Gap(t.S2+2).Padding(t.S2-1, t.S3, t.S2-1, t.S2+2).Radius(t.RadiusMD).AlignItems(ui.Start).
		Cursor(ui.CursorPointer).Role(role).Label(strings.ReplaceAll(spoken(a.L, title, says, right, second), "\u2060", "")).Focusable()
	if it.sub || it.under {
		row.Padding(t.S2-1, t.S3, t.S2-1, t.S5)
	}
	d := &a.oh.sb.drag
	if d.key == key && a.sbCarried() != "" {
		row.Opacity(0.5) // it is over the page (carryGhost): its place here waits for it
	} else if d.key == key && d.on && !d.canceled {
		row.Translate(0, d.dy).ZIndex(5).Opacity(0.92).Background(t.Surface).Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color)
	} else if opened {
		a.knob(row)
		row.AccessSelected(true)
	} else {
		a.rowHover(c, row, groundNeutral(), false)
	}
	tg := a.sbTarget()
	if d.on && !tg.head && d.key != key && (tg.item.rowKey() == key || tg.item.in != nil && tg.item.in == it.group) {
		if tg.item.keep != nil || d.item.keep != nil {
			row.Opacity(0.5) // an Auto takes no drop
		} else if d.item.group == nil && d.item.proj == nil {
			row.Border(2, t.Accent.Alpha(0.55)) // the drop ring: letting go makes a group
		}
	}
	faded := it.done || (it.keep != nil && it.keep.Life != "on")
	if opened && a.oh.sb.shownFor != key && !d.on {
		a.oh.sb.shownFor = key
		row.ScrollIntoView() // opened from anywhere: Find, the conversation, a key
	}
	a.oh.sb.slots = append(a.oh.sb.slots, sbSlot{item: it, part: it.part, r: row.Bounds()})
	lineH := t.SM * 1.45
	row.Children(func() {
		ui.Box(c.Key("mk")).Size(20, lineH).AlignItems(ui.Center).Justify(ui.Center).Shrink(0).Children(func() {
			if it.group != nil && !d.on && (row.Hovered() || row.FocusWithin()) {
				a.sbGroupFold(c, it.group)
				return
			}
			a.sbMark(c, it)
		})
		ui.Column(c.Key("tx")).Grow(1).Shrink(1).MinWidth(0).Gap(1).Children(func() {
			ui.Row(c.Key("l1")).Gap(t.S2).AlignItems(ui.Center).MinWidth(0).Children(func() {
				ti := uiText(c.Key("t"), title).FontSize(t.SM).FontWeight(500).LineHeight(1.45).TextColor(t.Ink).SingleLine().Shrink(1).MinWidth(0)
				if says == "" {
					ti.Grow(1)
				}
				if it.task != nil {
					ti.Tooltip(a.rowSays(it.task, rowCtx{room: roomSidebar, partner: a.shownPartnerID()}).tip())
				} else {
					ti.Tooltip(title)
				}
				if it.sub && opened {
					ti.FontWeight(650)
				}
				if faded {
					ti.TextColor(t.Ink.Alpha(0.6)).FontWeight(400)
				}
				if it.todo != nil && it.done {
					ti.TextColor(t.InkMuted)
				}
				word := a.roleText(c, says)
				// The right end is one slot (D1122): at rest the time on the row's text edge; under the
				// pointer or the keyboard, or on the row that is open, the ⋯ (D1023) takes its place, as
				// the web's row does. The slot keeps its width, so nothing comes, goes or moves (D529).
				// A clicked row that is not open keeps the focus, not the ⋯.
				more := row.Hovered() || opened && a.listLeft(it.task) == 0 || row.FocusVisible() || (row.FocusWithin() && !row.Focused()) || a.sbMenuOpen("r:"+key)
				re := ui.Row(c.Key("re")).MinWidth(20).Height(lineH).AlignItems(ui.Center).Justify(ui.End).Shrink(0)
				if says != "" && opened {
					re.Grow(1) // the name takes its own width, its word right after it
				} else if says != "" {
					re.Absolute().Right(0).Top(0) // a name and its word may need the whole line: the ⋯ comes over the word, as over a time
					if more {
						word.Opacity(0)
					}
				}
				re.Children(func() {
					if right != "" {
						r := uiText(c.Key("r"), right).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(0)
						if more {
							r.Opacity(0)
						}
					}
					mb := ui.Box(c.Key("more")).Absolute().Right(0).Top((lineH-20)/2).Size(20, 20)
					if !more {
						mb.Opacity(0).AccessHidden(true)
					}
					mb.Children(func() {
						a.sbMenuMark(c, "r:"+key, a.tp("sidebar.more.of", title), func(m *ui.Menu) { a.rowMenu(c, m, it) })
					})
				})
			})
			if second != "" {
				ui.Row(c.Key("l2r")).Gap(t.S1 + 2).AlignItems(ui.Center).MinWidth(0).Children(func() {
					// D988: an Auto's round moving: D498's pebble, beating once when a step lands.
					if it.keep != nil && it.round == nil && it.keep.Asks == 0 {
						if run := keepRunOf(it.keep); run != nil && run.State == "moving" {
							var beat time.Time
							if x := a.S.Task(keepRunTask(it.keep)); x != nil {
								beat = a.beatOf(x)
							}
							ui.Box(c.Key("peb")).Size(8, 8).Shrink(0).AccessHidden(true).Draw(drawPebble(t.Working.Dot, beat, a.aliveResting(c)))
						}
					}
					uiText(c.Key("l2"), keepWords(autospace(second))).FontSize(t.XS).LineHeight(1.4).TextColor(ink).SingleLine().Shrink(1).MinWidth(0).Tooltip(second)
				})
			}
		})
	})
	if !it.sub || it.task != nil {
		a.sbDragRow(c, row, key, it)
	}
	if it.keep != nil && row.Hovered() {
		a.prefetchKeep(it.keep.ID)
	}
	if row.Clicked() && !(d.on && d.key == key) {
		// D685 said ⌘-click on the rail's row; D1122: the sidebar that took its place does it too.
		if it.task != nil && row.ClickModifiers()&(ui.Cmd|ui.Ctrl) != 0 {
			a.OpenBeside(it.task.ID)
		} else {
			a.sbOpen(c, it)
		}
	}
	a.contextMenu(c, row, func(m *ui.Menu) { a.rowMenu(c, m, it) })
}

// sbOpen opens what a row names.
func (a *App) sbOpen(c *ui.Context, it sbItem) {
	a.oh.focus = sbKey(it.ref)
	switch {
	case it.task != nil:
		a.OpenTask(it.task.ID)
	case it.keep != nil:
		a.Route = RouteOnHand
		a.openKeep(it.keep.ID)
	case it.todo != nil:
		// D1036: a to-do opens as a new task with its words, one Start from handed over;
		// rewording it is on its menu (改名).
		if it.todo.DoneAt == "" {
			a.OpenNewTaskFromTodo(it.todo.ID, it.todo.Text)
		}
	case it.group != nil:
		if !a.OpenGroup(it.group.ID) { // its layout (D1092); with no task yet, All tasks narrowed to it
			a.sbNarrow(&sbPart{group: it.group})
		}
	case it.proj != nil:
		a.sbNarrow(&sbPart{proj: it.proj})
	}
}

// rowMenu is a row's menu: pin; put in a group, a new one, or out of it; a to-do's own.
func (a *App) rowMenu(c *ui.Context, m *ui.Menu, it sbItem) {
	sv := a.sidebarView()
	if it.todo == nil {
		a.pinItem(c, m, it.ref, sv)
	}
	if g := it.group; g != nil {
		word := a.L.T("onhand.fold.close")
		if a.sbFolded("group:" + g.ID) {
			word = a.L.T("onhand.fold.open")
		}
		if m.Item(word).Chosen() {
			a.sbFold("group:" + g.ID)
		}
		a.groupItems(c, m, g)
	}
	if x := it.task; x != nil {
		if a.canBeside(x.ID) && m.Item(a.L.T("desk.beside")).Chosen() {
			a.OpenBeside(x.ID)
		}
		a.standItems(c, m, x, false)
		in := a.groupOfTask(x.ID)
		m.Submenu(a.L.T("sidebar.group.put"), func(sm *ui.Menu) {
			if sm.Item(a.L.T("sidebar.group.new")).Shortcut(ui.Shift, ui.KeyG).Chosen() {
				a.newGroup([]string{x.ID}, shortTitle(x.Name()))
			}
			if a.S.OnHand != nil {
				for _, g := range a.S.OnHand.Groups {
					if g.ID == in || a.S.AwayNow[g.ID] {
						continue
					}
					if sm.Item(g.Name).Chosen() {
						a.groupSend(protocol.TaskGroupFrame{Op: "add", GroupID: g.ID, TaskIDs: []string{x.ID}})
					}
				}
			}
		})
		if in != "" && m.Item(a.L.T("group.out")).Chosen() {
			a.groupSend(protocol.TaskGroupFrame{Op: "remove", GroupID: in, Member: x.ID})
		}
		if m.Item(a.L.T("sidebar.task.rename")).Chosen() {
			a.oh.sb.rename, a.oh.sb.nameDraft = x.ID, x.Name()
		}
		// D1023: a task still at work can be cancelled from its row; 撤销 comes with it (issue #293).
		if !finished(x) && x.Attention() != protocol.Dropped && m.Item(a.L.T("task.action.drop")).Danger().Chosen() {
			a.DropTask(x.ID)
		}
	}
	if td := it.todo; td != nil {
		if m.Item(a.L.T("sidebar.todo.hand", a.S.PersonaName)).Chosen() {
			a.sbSend(protocol.SidebarFrame{Op: "todo_hand", TodoID: td.ID})
		}
		check, op := a.L.T("sidebar.todo.check"), "todo_check"
		if td.DoneAt != "" {
			check, op = a.L.T("sidebar.todo.uncheck"), "todo_uncheck"
		}
		if m.Item(check).Chosen() {
			a.sbSend(protocol.SidebarFrame{Op: op, TodoID: td.ID})
		}
		if m.Item(a.L.T("group.rename")).Chosen() {
			a.oh.sb.todoEdit, a.oh.sb.editDraft = td.ID, td.Text
		}
		if m.Item(a.L.T("away.remove")).Danger().Chosen() {
			a.sbSend(protocol.SidebarFrame{Op: "todo_remove", TodoID: td.ID})
		}
	}
}

// groupOfTask is the group a task is in ("" none).
func (a *App) groupOfTask(id string) string {
	if a.S.OnHand == nil {
		return ""
	}
	for _, g := range a.S.OnHand.Groups {
		for _, m := range g.Members {
			if m.TaskID == id {
				return g.ID
			}
		}
	}
	return ""
}

// newGroup makes the person's group from rows; its name opens in place,
// filled with the guess (⏎ keeps it, Esc keeps it too).
func (a *App) newGroup(ids []string, name string) {
	a.groupSend(protocol.TaskGroupFrame{Op: "make", TaskIDs: ids, Name: cutAtWord(name, 40)})
	if len(ids) > 0 {
		a.oh.sb.nameNext = ids[0]
	}
}

// sidebarNameNext opens the name of a group just made by a drag or ⇧G, once it arrives.
func (a *App) sidebarNameNext() {
	id := a.oh.sb.nameNext
	if id == "" || a.S.OnHand == nil {
		return
	}
	for _, g := range a.S.OnHand.Groups {
		if g.By != "you" || strings.HasPrefix(g.ID, "ahead:") {
			continue // D1036: shown ahead; its name opens once the home's own group has come
		}
		for _, m := range g.Members {
			if m.TaskID == id {
				a.oh.groupRename, a.oh.groupDraft = g.ID, g.Name
				a.oh.sb.nameNext = ""
				return
			}
		}
	}
}

// cutAtWord cuts s to n runes at a word's end.
func cutAtWord(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= n {
		return string(r)
	}
	cut := n
	for i := n; i > n/2; i-- {
		if r[i] == ' ' {
			cut = i
			break
		}
	}
	return strings.TrimSpace(string(r[:cut]))
}

// sbMark is a row's state mark, drawn on the ground with no tile: the flag
// (needs), the pebble (works), the ring (waits), the tick, the cross; a dashed
// ring for a to-do; the Auto's lantern.
func (a *App) sbMark(c *ui.Context, it sbItem) {
	t := a.T
	mark := func() ui.Element { return ui.Box(c.Key("m")).Size(18, 18).AccessHidden(true) }
	switch {
	case it.round != nil:
		a.rowMark(c, a.signOf(it.round), it.round)
		return
	case it.keep != nil:
		a.keepMark(c, it.keep.ID, it.keep.Life, 20)
		return
	case it.todo != nil:
		done := it.done
		hit := ui.Box(c.Key("check")).Size(18, 18).Radius(9).Cursor(ui.CursorPointer).Role(ui.RoleLink).
			Label(a.L.T("sidebar.todo.check")).Focusable()
		ink := t.InkMuted
		if hit.Hovered() {
			ink = t.InkSoft
		}
		if done {
			hit.Draw(drawGroupMark("done", t.InkMuted, t.Surface))
		} else {
			hit.Draw(drawDashedRing(ink))
		}
		if hit.Clicked() {
			op := "todo_check"
			if done {
				op = "todo_uncheck"
			}
			a.sbSend(protocol.SidebarFrame{Op: op, TodoID: it.todo.ID})
		}
		return
	case it.group != nil:
		// Its tasks' own marks stand under it; folded, it wears its most urgent one's.
		if a.sbFolded("group:" + it.group.ID) {
			var in []*store.Task
			for _, id := range groupTasks(it.group) {
				if x := a.S.Task(id); x != nil {
					in = append(in, x)
				}
			}
			if st, of, _ := a.foldMark(in); st == stNeeds || st == stWorking {
				a.rowMark(c, a.signOf(of), of)
				return
			}
		}
		mark().Draw(drawBeside(t.InkSoft))
		return
	case it.proj != nil:
		mark().Draw(drawPastGlyph("build", t.InkSoft))
		return
	}
	a.rowMark(c, a.signOf(it.task), it.task)
}

// sbGroupFold is a pinned group's chevron, in its mark's place under the pointer or the keys.
func (a *App) sbGroupFold(c *ui.Context, g *protocol.TaskGroup) {
	key := "group:" + g.ID
	folded := a.sbFolded(key)
	label := a.L.T("onhand.fold.close")
	if folded {
		label = a.L.T("onhand.fold.open")
	}
	if a.iconButtonTip(c, "fold:"+key, label+" "+g.Name, label, 20, btnText, func(col ui.Color) func(p *ui.Painter, r ui.Rect) { return drawChevron(col, !folded) }) {
		a.sbFold(key)
	}
}

// drawSidebarGlyph is the bar's 任务栏: On hand's mark at the size of the bar's glyphs.
func drawSidebarGlyph(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	in := drawOnHand(col)
	return func(p *ui.Painter, r ui.Rect) {
		const s = 16
		in(p, ui.Rect{X: r.X + (r.W-s)/2, Y: r.Y + (r.H-s)/2, W: s, H: s})
	}
}

// drawDashedRing is a to-do's mark: a dashed ring, nothing in it yet.
func drawDashedRing(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		const n = 10
		for i := 0; i < n; i++ {
			a0 := float64(i) * 2 * math.Pi / n
			var m ui.Path
			m.MoveTo(cx+6.5*float32(math.Cos(a0)), cy+6.5*float32(math.Sin(a0)))
			m.LineTo(cx+6.5*float32(math.Cos(a0+0.36)), cy+6.5*float32(math.Sin(a0+0.36)))
			p.StrokePath(&m, 1.6, col)
		}
	}
}

// ---------- the drag ----------

// sbDragRow follows a press on a row: past a few points it is a drag; the row
// rides the pointer; letting go drops it where the pointer is.
func (a *App) sbDragRow(c *ui.Context, row ui.Element, key string, it sbItem) {
	d := &a.oh.sb.drag
	dx, dy, pressed := row.Dragged()
	if pressed {
		if d.key != key {
			*d = sbDrag{key: key, item: it, from: row.Bounds()}
			d.gx, d.gy, _ = row.PointerPosition()
		}
		d.dx += dx
		d.dy += dy
		if !d.on && (abs32(d.dy) >= sbDragStart || abs32(d.dx) >= sbDragStart) {
			d.on = true
		}
		if d.on {
			c.After(16 * time.Millisecond)
		}
		return
	}
	if d.key == key {
		d.released = true // the press ended: sidebarDrop drops it
	}
}

// sbWhole: a group or a project held is moved whole among the pinned; it goes into nothing.
func (d *sbDrag) whole() bool { return d.item.group != nil || d.item.proj != nil }

// at is where the pointer is while a row is held.
func (d *sbDrag) at() (x, y float32) { return d.from.X + d.gx + d.dx, d.from.Y + d.gy + d.dy }

// sbBlocks are the last frame's slots with a pinned group's rows as one with its own: what a reorder
// goes between.
func (a *App) sbBlocks() []sbSlot {
	var out []sbSlot
	for _, s := range a.oh.sb.last {
		if s.item.sub && len(out) > 0 {
			o := &out[len(out)-1].r
			o.H = s.r.Y + s.r.H - o.Y
			continue
		}
		out = append(out, s)
	}
	return out
}

// sbTarget is the slot under the dragged row's middle.
func (a *App) sbTarget() sbSlot {
	d := &a.oh.sb.drag
	if !d.on || d.canceled || a.sbCarried() != "" {
		return sbSlot{}
	}
	slots := a.oh.sb.last
	if d.whole() {
		slots = a.sbBlocks()
	}
	y := d.from.Y + d.from.H/2 + d.dy
	for _, s := range slots {
		if !s.head && s.item.rowKey() == d.key {
			continue
		}
		if y >= s.r.Y && y < s.r.Y+s.r.H {
			return s
		}
	}
	return sbSlot{}
}

// sbCarried is the task a row held is carrying over the page beside the sidebar ("" none).
func (a *App) sbCarried() string {
	d := &a.oh.sb.drag
	if !d.on || d.canceled || d.item.task == nil || a.Route != RouteTask || a.dsk.row.W == 0 {
		return ""
	}
	if x, _ := d.at(); x < a.dsk.row.X {
		return ""
	}
	return d.item.task.ID
}

// sbLand is where that task would go if it were let go now (none: it springs back).
func (a *App) sbLand() tabTo {
	id := a.sbCarried()
	if id == "" {
		return tabTo{}
	}
	x, y := a.oh.sb.drag.at()
	if d := a.deskNow(); d != nil {
		return a.landAt(d, id, x, y, a.edgeW(len(a.shownNow(d))))
	}
	if r := a.dsk.row; id != a.TaskID && x <= r.X+r.W && x > r.X+r.W-a.edgeW(1) {
		return tabTo{column: true}
	}
	return tabTo{}
}

// sbOnto: the pointer is in the middle half of the target row (onto it), not at its edge (between).
func (a *App) sbOnto(s sbSlot) bool {
	d := a.oh.sb.drag
	y := d.from.Y + d.from.H/2 + d.dy
	q := s.r.H / 4
	return y >= s.r.Y+q && y < s.r.Y+s.r.H-q
}

// sidebarDrop ends a drag: letting go drops, unless Esc put the row back (tabEsc).
func (a *App) sidebarDrop(c *ui.Context) {
	d := &a.oh.sb.drag
	if d.key == "" {
		return
	}
	if !d.released {
		return
	}
	if d.on && !d.canceled {
		if id := a.sbCarried(); id != "" {
			if to := a.sbLand(); !to.none() {
				a.deskPut(a.TaskID, id, to)
				a.deskTab(id)
			}
		} else {
			a.sbDropAt(c, a.sbTarget())
		}
	}
	*d = sbDrag{}
}

// takenAlong is the dragged task with the checks drawn under it: a work goes to another group with its
// reviews (D1226).
func (a *App) takenAlong(it sbItem) []string {
	if it.task == nil {
		return nil
	}
	ids := []string{it.task.ID}
	for _, x := range a.oh.sb.last {
		r := x.item
		if !it.under && r.under && r.part == it.part && r.task != nil && r.task.Card.Role.Of == it.task.ID && !slices.Contains(ids, r.task.ID) {
			ids = append(ids, r.task.ID)
		}
	}
	return ids
}

// sbDropAt carries out a drop.
func (a *App) sbDropAt(c *ui.Context, s sbSlot) {
	d := a.oh.sb.drag
	it := d.item
	ids := a.takenAlong(it)
	switch {
	case d.whole():
		if !s.head && s.part == "pinned" {
			a.sbReorder(s) // moved whole among the pinned, and nowhere else
		}
	case it.sub && s.part == "pinned" && (s.head || s.item.in == nil && s.item.group == nil || s.item.in == it.in):
		// a group's own task let go among the pinned, or among its own: it springs back
	case it.sub && s.part != "" && s.part != "pinned" && !strings.HasPrefix(s.part, "group:"):
		a.groupSend(protocol.TaskGroupFrame{Op: "remove", GroupID: it.in.ID, Member: it.task.ID}) // carried out of it
	case !s.head && s.item.in != nil:
		if it.task != nil { // among a pinned group's tasks: it joins them
			a.groupSend(protocol.TaskGroupFrame{Op: "add", GroupID: s.item.in.ID, TaskIDs: ids})
		} else if it.todo != nil {
			a.todoMove(it.todo.ID, "group:"+s.item.in.ID)
		}
	case !s.head && s.item.group != nil && it.task != nil && a.sbOnto(s):
		// D1092: onto a pinned group's row: the task joins it
		a.groupSend(protocol.TaskGroupFrame{Op: "add", GroupID: s.item.group.ID, TaskIDs: ids})
	case s.head && s.part == "pinned", !s.head && s.part == "pinned" && it.part != "pinned":
		if it.todo == nil {
			a.pin(c, it.ref, true)
		}
	case s.head && strings.HasPrefix(s.part, "group:") && it.task != nil:
		a.groupSend(protocol.TaskGroupFrame{Op: "add", GroupID: strings.TrimPrefix(s.part, "group:"), TaskIDs: ids})
	case s.head && it.todo != nil:
		a.todoMove(it.todo.ID, s.part)
	case s.head:
		// a part that takes no row by a drag (a project, Auto): it springs back
	case s.item.keep != nil || it.keep != nil && s.part != "pinned":
		// an Auto takes no drop and goes nowhere but among the pinned
	case it.task != nil && s.item.task != nil && a.sbOnto(s) && s.part != "pinned":
		// onto another row: a group (or into the target's group)
		if slices.Contains(ids, s.item.task.ID) {
			return // onto its own review
		}
		if g := a.groupOfTask(s.item.task.ID); g != "" {
			if g != a.groupOfTask(it.task.ID) {
				a.groupSend(protocol.TaskGroupFrame{Op: "add", GroupID: g, TaskIDs: ids})
			}
			return
		}
		a.newGroup(append([]string{s.item.task.ID}, ids...), shortTitle(s.item.task.Name()))
	case s.part == "inprogress":
		// its order is when each was opened: a row or a to-do let go here springs back
	case s.part == it.part && s.part != "":
		a.sbReorder(s)
	case it.todo != nil && s.part != "":
		a.todoMove(it.todo.ID, s.part)
	case it.task != nil && strings.HasPrefix(s.part, "group:"):
		a.groupSend(protocol.TaskGroupFrame{Op: "add", GroupID: strings.TrimPrefix(s.part, "group:"), TaskIDs: ids})
	case it.task != nil && s.part == "recent" && strings.HasPrefix(it.part, "group:"):
		for _, id := range ids {
			a.groupSend(protocol.TaskGroupFrame{Op: "remove", GroupID: strings.TrimPrefix(it.part, "group:"), Member: id})
		}
	}
}

// todoMove moves a to-do into a part.
func (a *App) todoMove(id, part string) {
	f := protocol.SidebarFrame{Op: "todo_move", TodoID: id}
	switch {
	case strings.HasPrefix(part, "group:"):
		f.GroupID = strings.TrimPrefix(part, "group:")
	case strings.HasPrefix(part, "project:"):
		f.ProjectKey = strings.TrimPrefix(part, "project:")
	}
	a.sbSend(f)
}

// sbReorder keeps the part's new order: the dragged row before the target, or after it past its middle.
func (a *App) sbReorder(s sbSlot) {
	d := a.oh.sb.drag
	var ids []string
	var refs []protocol.SidebarRef
	for _, x := range a.sbBlocks() {
		if x.head || x.part != s.part || x.item.rowKey() == d.key {
			continue
		}
		after := d.from.Y+d.from.H/2+d.dy >= x.r.Y+x.r.H/2
		if sbKey(x.item.ref) == sbKey(s.item.ref) && !after {
			ids = append(ids, d.item.ref.ID)
			refs = append(refs, d.item.ref)
		}
		ids = append(ids, x.item.ref.ID)
		refs = append(refs, x.item.ref)
		if sbKey(x.item.ref) == sbKey(s.item.ref) && after {
			ids = append(ids, d.item.ref.ID)
			refs = append(refs, d.item.ref)
		}
	}
	if s.part == "pinned" {
		a.sbSend(protocol.SidebarFrame{Op: "pins", Refs: refs})
		return
	}
	a.sbSend(protocol.SidebarFrame{Op: "order", Section: s.part, IDs: ids})
}

// ---------- keys ----------

// sidebarKeys: ⇧P pin, ⇧G group, ⇧T to-do, ⌘J the next that needs you, ⌥↑ ⌥↓ move.
func (a *App) sidebarKeys(c *ui.Context, parts []sbPart) {
	if a.oh.sw || a.nt.open {
		return
	}
	cur, ok := a.sbCurrent(parts)
	switch {
	case c.Shortcut(ui.Cmd, ui.KeyJ):
		a.nextNeeds(a.S.Board())
	case c.Shortcut(ui.Shift, ui.KeyT):
		part := "recent"
		if ok && (strings.HasPrefix(cur.part, "group:") || strings.HasPrefix(cur.part, "project:")) {
			part = cur.part
		}
		a.oh.sb.todoAdd, a.oh.sb.todoDraft = part, ""
	case ok && cur.todo == nil && c.Shortcut(ui.Shift, ui.KeyP):
		a.pin(c, cur.ref, !a.sidebarView().Pinned(cur.ref.Kind, cur.ref.ID))
	case ok && cur.task != nil && c.Shortcut(ui.Shift, ui.KeyG):
		if a.groupOfTask(cur.task.ID) == "" {
			a.newGroup([]string{cur.task.ID}, shortTitle(cur.task.Name()))
		}
	case ok && c.Shortcut(ui.Alt, ui.KeyUp):
		a.sbStep(parts, cur, -1)
	case ok && c.Shortcut(ui.Alt, ui.KeyDown):
		a.sbStep(parts, cur, 1)
	}
}

// sbCurrent is the row the keys act on: the keyboard's, else the opened task's.
func (a *App) sbCurrent(parts []sbPart) (sbItem, bool) {
	want := a.oh.focus
	if a.Route == RouteTask && a.TaskID != "" {
		want = "task:" + a.TaskID
	}
	for _, p := range parts {
		for _, r := range p.rows {
			if sbKey(r.ref) == want {
				return r, true
			}
		}
	}
	return sbItem{}, false
}

// sbStep moves a row one place up or down in its part (⌥↑ ⌥↓).
func (a *App) sbStep(parts []sbPart, cur sbItem, by int) {
	for _, p := range parts {
		if p.key != cur.part || p.key == "inprogress" { // its order is when each was opened
			continue
		}
		// A work and the checks standing under it are one block, whichever of them is moved or passed:
		// they are drawn together wherever they are kept.
		var blocks [][]protocol.SidebarRef
		for _, r := range p.rows {
			if r.sub || r.done && p.key != "pinned" {
				continue
			}
			if n := len(blocks); r.under && n > 0 {
				blocks[n-1] = append(blocks[n-1], r.ref)
			} else {
				blocks = append(blocks, []protocol.SidebarRef{r.ref})
			}
		}
		i := slices.IndexFunc(blocks, func(b []protocol.SidebarRef) bool { return slices.Contains(b, cur.ref) })
		j := i + by
		if i < 0 || j < 0 || j >= len(blocks) {
			return
		}
		blocks[i], blocks[j] = blocks[j], blocks[i]
		refs := slices.Concat(blocks...)
		if p.key == "pinned" {
			a.sbSend(protocol.SidebarFrame{Op: "pins", Refs: refs})
			return
		}
		ids := make([]string, len(refs))
		for k, r := range refs {
			ids[k] = r.ID
		}
		a.sbSend(protocol.SidebarFrame{Op: "order", Section: p.key, IDs: ids})
		return
	}
}

// sidebarOrder is the tasks in the sidebar's order, for ⌘⇧] ⌘⇧[: a pinned group's stand in the order of its columns.
// A folded one's are walked too.
func (a *App) sidebarOrder() []string {
	var out []string
	seen := map[string]bool{}
	for _, p := range a.sidebarParts(a.S.Board()) {
		for _, r := range p.rows {
			if r.task != nil && !seen[r.task.ID] {
				seen[r.task.ID] = true
				out = append(out, r.task.ID)
			}
		}
	}
	return out
}

var _ = theme.Idle

// sbHeadHasMenu: a part's head has something in its menu (D1023).
func sbHeadHasMenu(p *sbPart) bool {
	return p.group != nil || p.proj != nil || p.key != "inprogress"
}

// sbMenuOpen: that ⋯'s menu shows now.
func (a *App) sbMenuOpen(key string) bool {
	o := a.oh.sb.menus[key]
	return o != nil && *o
}

// sbMenuMark is a sidebar row's or head's ⋯ (D1023): the shared menuMark, kept
// on screen while its menu is open.
func (a *App) sbMenuMark(c *ui.Context, key, label string, build func(m *ui.Menu)) {
	if a.oh.sb.menus == nil {
		a.oh.sb.menus = map[string]*bool{}
	}
	o := a.oh.sb.menus[key]
	if o == nil {
		o = new(bool)
		a.oh.sb.menus[key] = o
	}
	a.menuMark(c, "sb:"+key, strings.ReplaceAll(label, "\u2060", ""), 20, build, o)
}

// sbEsc closes a field the sidebar opened in place, leaving things as they
// were (D1023). The window's Esc comes first (a text field leaves Esc to the
// shortcuts), so it asks here before anything else: the field the person is in
// is the nearest thing Esc can close.
func (a *App) sbEsc() bool {
	sb := &a.oh.sb
	if sb.todoAdd == "" && sb.todoEdit == "" && sb.rename == "" && a.oh.groupRename == "" {
		return false
	}
	sb.todoAdd, sb.todoDraft, sb.todoEdit, sb.editDraft, sb.rename, sb.nameDraft = "", "", "", "", "", ""
	a.oh.groupRename, a.oh.groupDraft = "", ""
	sb.focusFor = ""
	return true
}

// autoPlaceLife is the lantern of Auto's own place: lit while any Auto is on duty, out when none is.
func (a *App) autoPlaceLife() string {
	if a.beforeAutos() || a.ongoingCount() > 0 {
		return "on"
	}
	return "stopped"
}
