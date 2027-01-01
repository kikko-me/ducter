package views

// On hand beside the opened task (D244, the Mac's half of D216's rail):
// an opened task is On hand's rail | the task | the workbench where the
// window has room, and Lody's two-slot rule where it has room for two
// only: opening the workbench swaps the rail out. A rail row has one
// status place, the partner's own small face (needs you > working > new
// result); a task that finished while nobody looked keeps its done face
// until it is opened, and a row seen working turns to it once.

import (
	"fmt"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// The window widths (points) the panes come at (D244).
const (
	threeFrom = 1560 // the rail, the task and the workbench
	slideDur  = 260 * time.Millisecond
)

// sidebarSheet is the sidebar where the window is too narrow for it beside the page (D1026): the
// same column, as a sheet from the left edge under the title bar. Escape, a click beside it or
// opening what it lists puts it away; ⌃⌘S and the bar's 任务栏 bring it.
func (a *App) sidebarSheet(c *ui.Context, w float32, on bool) {
	sb := &a.oh.sb
	if !on {
		sb.overAt = ""
		return
	}
	here := fmt.Sprintf("%d:%s", a.Route, a.TaskID)
	if sb.overAt != "" && sb.overAt != here {
		sb.shown, sb.overAt = false, "" // a row opened something: the sheet has done its work
		return
	}
	sb.overAt = here
	t := a.T
	_, h := c.Size()
	sw := min(a.sideW(w), w-t.S7)
	a.dialogBase(c, &sb.shown, func(back, panel ui.Element) {
		back.Background(t.Scrim).AlignItems(ui.Start).Justify(ui.Start).Padding(sheetTop(c), 0, 0, 0)
		panel.Width(sw).Height(max(240, h-sheetTop(c))).Background(t.BgDeep).Radius(0, t.RadiusXL, 0, 0).BorderWidth(0, 1, 0, 0).BorderColor(t.Line2).
			Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color).Label(a.L.T("sidebar"))
		sb.over = true
		a.sidebar(c, sw-1)
		sb.over = false
	})
}

// sidePanes is panes with the person's ⌃⌘S: the sidebar folded where it would
// show, or shown where the width folds it.
func (a *App) sidePanes(w float32, bench bool) (rail, benchOn bool) {
	rail, benchOn = panes(w, bench)
	switch {
	case rail && a.oh.sb.hidden:
		rail = false
	case !rail && a.oh.sb.shown && w >= 900 && !benchOn:
		rail = true
	}
	return
}

// taskPanes is sidePanes for an opened task, with the workbench's width: a task with a list has the
// three beside each other from listStandsFrom, whichever page is shown, so a page never moves the others.
func (a *App) taskPanes(w float32, task *store.Task) (rail, benchOn bool, bw float32) {
	bench := a.benchShown(task)
	if bench && a.listRoom(w) && a.hasList(task) {
		bw = a.Local.BenchWidth()
		if bw <= 0 {
			bw = listStandsW
		}
		side := a.sideW(w)
		if a.oh.sb.hidden {
			side = 0
		}
		return side > 0, true, max(benchMin, min(bw, benchMax, w-side-sbTaskMin))
	}
	rail, benchOn = a.sidePanes(w, bench)
	return rail, benchOn, a.benchW(w)
}

// panes says which of the rail and the workbench stand beside the task at
// a window w wide.
func panes(w float32, bench bool) (rail, benchOn bool) {
	switch {
	case bench && w >= threeFrom:
		return true, true
	case bench:
		return false, true // two slots: the workbench takes the rail's place
	}
	return sidebarOn(w), false // D1154: it stands beside a task wherever it stands beside All tasks
}

// ---------- what a row's status place says ----------

type rowMark string

const (
	stNone    rowMark = ""
	stNeeds   rowMark = "needs"
	stWorking rowMark = "working"
	stNew     rowMark = "new"
)

func finishedAtt(att protocol.Attention) bool {
	return att == protocol.Done || att == protocol.DoneClaimed || att == protocol.Failed
}

// newResult: it finished after this Mac last had it open, and after this
// Mac began keeping track (a fresh install shows none).
func (a *App) newResult(task *store.Task) bool {
	if !finishedAtt(task.Attention()) || task.Card == nil || task.Card.UpdatedAt == "" {
		return false
	}
	if a.Route == RouteTask && a.TaskID == task.ID {
		return false
	}
	at := store.ParseTime(task.Card.UpdatedAt)
	if since := store.ParseTime(a.Local.SeenSince(a.Now())); !since.IsZero() && !at.After(since) {
		return false
	}
	if seen := store.ParseTime(a.Local.SeenAt(task.ID)); !seen.IsZero() && !at.After(seen) {
		return false
	}
	return true
}

// rowMarkOf is what a row's one status place shows.
func (a *App) rowMarkOf(task *store.Task) rowMark {
	switch task.Attention() {
	case protocol.NeedsYou:
		return stNeeds
	case protocol.Working, protocol.Queued:
		return stWorking
	}
	if a.newResult(task) {
		return stNew
	}
	return stNone
}

// markOpenSeen keeps the open task seen at its card's latest time.
func (a *App) markOpenSeen(task *store.Task) {
	if task == nil || task.Card == nil {
		return
	}
	a.Local.MarkSeen(task.ID, task.Card.UpdatedAt, func(id string) bool { return a.S.Task(id) != nil })
}

// stillFace is a clay face drawn still (a row's: rows never breathe).
func stillFace(c *ui.Context, key string, p theme.Presence, size float32) ui.Element {
	return stillFaceAs(c, key, "", p, size)
}

// stillFaceAs is stillFace in a partner's clay (D546: a row's face is its task's owner's).
func stillFaceAs(c *ui.Context, key, look string, p theme.Presence, size float32) ui.Element {
	bmp := theme.FaceAs(look, p, size*2)
	return ui.Box(c.Key(key)).Size(size, size).Shrink(0).AccessHidden(true).Draw(func(pt *ui.Painter, r ui.Rect) {
		if bmp != nil {
			pt.Image(bmp, figureIn(bmp, r, look, fitIn(bmp, r)), ui.Contain)
			standMarkOn(pt, r, look, p) // #374
		}
	})
}

// ---------- the rail ----------

// railOrder is the tasks in the rail's order (what ⌘⇧] walks), whether
// the rail is drawn or not.
func (a *App) railOrder() []string {
	return a.sidebarOrder() // D966: ⌘⇧] ⌘⇧[ in the sidebar's order, a layout's tabs in theirs
}

// WalkTask opens the next (by 1) or the previous (by -1) task in the
// rail's order, from wherever the window is (⌘⇧] and ⌘⇧[).
func (a *App) WalkTask(by int) {
	o := a.railOrder()
	if len(o) == 0 {
		return
	}
	cur := a.TaskID
	if a.Route != RouteTask {
		cur = a.oh.focus
	}
	i := -1
	for n, id := range o {
		if id == cur {
			i = n
		}
	}
	switch {
	case i < 0 && by > 0:
		i = 0
	case i < 0:
		i = len(o) - 1
	default:
		i = max(0, min(len(o)-1, i+by))
	}
	a.oh.focus = o[i]
	if o[i] != a.TaskID || a.Route != RouteTask {
		a.OpenTask(o[i])
	}
}

// slide is a column that comes in to w wide and goes (0) on Pebble's ease;
// under less motion it snaps. Its content is built while it shows. A width that changes while it
// stands (its edge dragged, the window resized) is taken at once, so the edge, what is in it and
// the page beside it move together (D1244).
func (a *App) slide(c *ui.Context, key string, w float32, body func(w float32)) ui.Element {
	box := ui.Column(c.Key(key)).Shrink(0).MinHeight(0).ClipX()
	in := float32(0)
	if w > 0 {
		in = 1
	}
	in = box.AnimateTo("in", in, ui.Animation{Duration: slideDur, Ease: ui.EaseInOut})
	if a.slid == nil {
		a.slid = map[string]float32{}
	}
	if w > 0 {
		a.slid[key] = w // closing, the content keeps its width and is cut
	}
	full := a.slid[key]
	box.Width(full * in)
	if full*in < 1 {
		return box
	}
	box.Children(func() {
		ui.Row(c.Key("in")).Width(full).Shrink(0).Grow(1).MinHeight(0).AlignItems(ui.Stretch).Children(func() { body(full) })
	})
	return box
}

// benchW is the workbench's width at a window w wide: as dragged (520 by
// default), leaving the task at least 560.
func (a *App) benchW(w float32) float32 {
	bw := a.Local.BenchWidth()
	if bw <= 0 {
		bw = benchWidth
	}
	return max(benchMin, min(bw, benchMax, w-560))
}

// benchOpenable says whether the open workbench stands beside this task:
// it has pages, or it had while it was open (then it shows the launcher,
// never a blank and never closing on its own).
func (a *App) benchOpenable(task *store.Task) bool {
	return len(a.benchTabs(task)) > 0 || a.bench.had == task.ID
}

// foldMark is a folded group's one mark: the face of its most urgent
// task, and the counts in words for the hover and a screen reader.
func (a *App) foldMark(tasks []*store.Task) (st rowMark, of *store.Task, words string) {
	var needs, working, fresh int
	rank := map[rowMark]int{stNeeds: 3, stWorking: 2, stNew: 1}
	for _, x := range tasks {
		s := a.rowMarkOf(x)
		switch s {
		case stNeeds:
			needs++
		case stWorking:
			working++
		case stNew:
			fresh++
		}
		if rank[s] > rank[st] {
			st, of = s, x
		}
	}
	var parts []string
	if needs > 0 {
		parts = append(parts, a.L.T("onhand.fold.needs", needs))
	}
	if working > 0 {
		parts = append(parts, a.L.T("onhand.fold.working", working))
	}
	switch {
	case fresh == 1:
		parts = append(parts, a.L.T("onhand.fold.new.one"))
	case fresh > 1:
		parts = append(parts, a.L.T("onhand.fold.new", fresh))
	}
	return st, of, spoken(a.L, parts...)
}

// ToggleSidebar shows or folds the sidebar (⌃⌘S, the bar's 任务栏), on this Mac.
func (a *App) ToggleSidebar() {
	w := a.winW
	if w <= 0 {
		w = 1280
	}
	if a.oh.sb.shown && a.oh.sb.overAt != "" {
		a.oh.sb.shown = false // D1026: the sheet over a narrow window goes as it came
		return
	}
	shown := sidebarOn(w)
	if a.level() == RouteTask {
		if task := a.S.Task(a.TaskID); task != nil {
			shown, _, _ = a.taskPanes(w, task)
		}
	} else if a.oh.sb.hidden {
		shown = false
	}
	a.oh.sb.hidden, a.oh.sb.shown = shown, !shown
}

// railKeys: ⌘⇧] and ⌘⇧[ walk the tasks from anywhere, the composer
// included; j and k too when no field has the keys.
func (a *App) railKeys(c *ui.Context) {
	if a.oh.sw || a.nt.open {
		return
	}
	switch {
	case c.Shortcut(ui.Ctrl|ui.Cmd, ui.KeyS):
		a.ToggleSidebar() // D966
	case c.Shortcut(ui.Cmd|ui.Shift, ui.KeyBracketRight):
		a.WalkTask(1)
	case c.Shortcut(ui.Cmd|ui.Shift, ui.KeyBracketLeft):
		a.WalkTask(-1)
	case a.Route == RouteTask && c.Shortcut(0, ui.KeyJ):
		a.WalkTask(1)
	case a.Route == RouteTask && c.Shortcut(0, ui.KeyK):
		a.WalkTask(-1)
	}
}

var _ = fmt.Sprint
