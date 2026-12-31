package views

// D1036 (点了就有 / a tap shows at once): the person's own arrangement of Tasks (pins, drag
// order, folds, to-dos, groups) changes on screen in the frame the tap lands in, never a round
// trip to the home later. Each change goes out carrying its own id and is laid over the home's
// view as a change ahead of it; the home's answer that echoes the id settles it: a yes keeps it
// until the next On hand (which then holds the change itself), a no takes it back and says why
// once. A change with no answer within aheadWait is taken back the same way, so the screen
// never shows what the home doesn't have for long.
//
// Every sidebar and task_group frame is built here: a view that builds one elsewhere fails
// TestArrangementGoesAhead, the way D715's actions must go through actions.go.

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// aheadWait is how long a change may stay ahead of the home with no answer.
const aheadWait = 10 * time.Second

// aheadOp is one change in flight: the frame as sent, when, and whether the home said yes.
type aheadOp struct {
	id    string
	at    time.Time
	sb    *protocol.SidebarFrame
	group *protocol.TaskGroupFrame
	acked bool
}

// aheadID is a fresh id for one change.
func (a *App) aheadID() string {
	a.aheadSeq++
	return fmt.Sprintf("ahead-%d-%d", a.Now().UnixNano(), a.aheadSeq)
}

// sbSend sends one sidebar change and shows it at once.
func (a *App) sbSend(f protocol.SidebarFrame) {
	f.T = "sidebar"
	if f.ClientID == "" {
		f.ClientID = a.aheadID()
	}
	if f.Op != "todo_hand" { // handing over starts a task: the D715 busy row shows that one
		cp := f
		a.ahead = append(a.ahead, aheadOp{id: f.ClientID, at: a.Now(), sb: &cp})
	}
	a.send(f)
}

// groupSend sends one task_group change and shows it at once.
func (a *App) groupSend(f protocol.TaskGroupFrame) {
	f.T = "task_group"
	if f.ClientID == "" {
		f.ClientID = a.aheadID()
	}
	cp := f
	a.ahead = append(a.ahead, aheadOp{id: f.ClientID, at: a.Now(), group: &cp})
	a.send(f)
}

// aheadAnswered settles the change with this id: a yes waits for the next On hand, a no goes
// back with its one line.
func (a *App) aheadAnswered(id string, ok bool, why string) {
	i := slices.IndexFunc(a.ahead, func(o aheadOp) bool { return o.id == id })
	if i < 0 {
		if !ok {
			a.sidebarRefused()
		}
		return
	}
	if ok {
		a.ahead[i].acked = true
		return
	}
	a.ahead = slices.Delete(a.ahead, i, i+1)
	if strings.HasPrefix(why, "group_full:") { // D1257: more than a group holds
		a.deskRefused()
		a.toast(a.L.T("group.full"))
		return
	}
	a.sidebarRefused()
}

// aheadSettled drops what the home now holds itself: every change it said yes to, once a
// newer On hand has come.
func (a *App) aheadSettled() {
	a.ahead = slices.DeleteFunc(a.ahead, func(o aheadOp) bool { return o.acked })
}

// aheadExpire takes back a change with no answer after aheadWait (said once).
func (a *App) aheadExpire() {
	if !a.S.Welcomed || a.Status != client.Connected {
		return // waiting in the outbox for the link: it goes out after the welcome, then counts
	}
	now := a.Now()
	gone := false
	a.ahead = slices.DeleteFunc(a.ahead, func(o aheadOp) bool {
		if !o.acked && now.Sub(o.at) > aheadWait {
			gone = true
			return true
		}
		return false
	})
	if gone {
		a.sidebarRefused()
	}
}

// aheadTodoID is the id a to-do written here carries until the home names it.
func aheadTodoID(clientID string) string { return "ahead:" + clientID }

// sbApplyAhead lays the changes in flight over the home's sidebar (a copy; the home's stays).
func sbApplyAhead(home *protocol.SidebarView, ops []aheadOp, now time.Time) *protocol.SidebarView {
	v := &protocol.SidebarView{
		Pins:   slices.Clone(home.Pins),
		Folded: slices.Clone(home.Folded),
		Todos:  slices.Clone(home.Todos),
		Order:  map[string][]string{},

		Layouts: maps.Clone(home.Layouts),
	}
	for k, o := range home.Order {
		v.Order[k] = slices.Clone(o)
	}
	find := func(id string) int {
		return slices.IndexFunc(v.Todos, func(t protocol.SidebarTodo) bool { return t.ID == id })
	}
	same := func(x, y protocol.SidebarRef) bool { return x.Kind == y.Kind && x.ID == y.ID }
	for _, op := range ops {
		f := op.sb
		if f == nil {
			continue
		}
		switch f.Op {
		case "pin":
			if f.Ref == nil {
				continue
			}
			r := *f.Ref
			v.Pins = slices.DeleteFunc(v.Pins, func(p protocol.SidebarRef) bool { return same(p, r) })
			at := -1
			if f.Before != nil {
				at = slices.IndexFunc(v.Pins, func(p protocol.SidebarRef) bool { return same(p, *f.Before) })
			}
			if at < 0 {
				v.Pins = append(v.Pins, r)
			} else {
				v.Pins = slices.Insert(v.Pins, at, r)
			}
		case "unpin":
			if f.Ref != nil {
				r := *f.Ref
				v.Pins = slices.DeleteFunc(v.Pins, func(p protocol.SidebarRef) bool { return same(p, r) })
			}
		case "pins":
			var kept []protocol.SidebarRef
			for _, r := range f.Refs {
				if slices.ContainsFunc(v.Pins, func(p protocol.SidebarRef) bool { return same(p, r) }) {
					kept = append(kept, r)
				}
			}
			rest := slices.DeleteFunc(slices.Clone(v.Pins), func(p protocol.SidebarRef) bool {
				return slices.ContainsFunc(kept, func(r protocol.SidebarRef) bool { return same(p, r) })
			})
			v.Pins = append(kept, rest...)
		case "order":
			v.Order[f.Section] = slices.Clone(f.IDs)
		case "layout":
			if v.Layouts == nil {
				v.Layouts = map[string][][]string{}
			}
			v.Layouts[f.GroupID] = f.Cols
		case "fold", "unfold":
			v.Folded = slices.DeleteFunc(v.Folded, func(x string) bool { return x == f.Section })
			if f.Op == "fold" {
				v.Folded = append(v.Folded, f.Section)
			}
		case "todo_add":
			v.Todos = append(v.Todos, protocol.SidebarTodo{ID: aheadTodoID(f.ClientID), Text: f.Text, At: now.UTC().Format(time.RFC3339Nano), GroupID: f.GroupID, ProjectKey: f.ProjectKey})
		case "todo_edit":
			if i := find(f.TodoID); i >= 0 {
				v.Todos[i].Text = f.Text
			}
		case "todo_move":
			if i := find(f.TodoID); i >= 0 {
				v.Todos[i].GroupID, v.Todos[i].ProjectKey = f.GroupID, ""
				if f.GroupID == "" {
					v.Todos[i].ProjectKey = f.ProjectKey
				}
			}
		case "todo_check":
			if i := find(f.TodoID); i >= 0 {
				v.Todos[i].DoneAt = now.UTC().Format(time.RFC3339Nano)
			}
		case "todo_uncheck":
			if i := find(f.TodoID); i >= 0 {
				v.Todos[i].DoneAt = ""
			}
		case "todo_remove":
			if i := find(f.TodoID); i >= 0 {
				v.Todos = slices.Delete(v.Todos, i, i+1)
			}
		}
	}
	return v
}

// groupsApplyAhead lays the group changes in flight over the home's groups (a copy). A group
// made here shows under its own id until the home's comes.
func groupsApplyAhead(home []protocol.TaskGroup, ops []aheadOp, persona string, now time.Time) []protocol.TaskGroup {
	gs := make([]protocol.TaskGroup, len(home))
	for i, g := range home {
		gs[i] = g
		gs[i].Members = slices.Clone(g.Members)
	}
	find := func(id string) int {
		return slices.IndexFunc(gs, func(g protocol.TaskGroup) bool { return g.ID == id })
	}
	drop := func(taskID string) {
		for i := range gs {
			gs[i].Members = slices.DeleteFunc(gs[i].Members, func(m protocol.GroupMember) bool { return m.TaskID == taskID })
		}
	}
	for _, op := range ops {
		f := op.group
		if f == nil {
			continue
		}
		switch f.Op {
		case "make":
			who := f.Persona
			if who == "" {
				who = persona
			}
			g := protocol.TaskGroup{ID: "ahead:" + f.ClientID, Name: f.Name, Order: "side_by_side", By: "you", Persona: who, CreatedAt: now.UTC().Format(time.RFC3339Nano)}
			for _, id := range f.TaskIDs {
				drop(id)
				g.Members = append(g.Members, protocol.GroupMember{TaskID: id})
			}
			gs = append(gs, g)
		case "rename":
			if i := find(f.GroupID); i >= 0 {
				gs[i].Name = f.Name
			}
		case "add":
			if i := find(f.GroupID); i >= 0 {
				for _, id := range f.TaskIDs {
					drop(id)
					gs[i].Members = append(gs[i].Members, protocol.GroupMember{TaskID: id})
				}
			}
		case "remove":
			if i := find(f.GroupID); i >= 0 {
				gs[i].Members = slices.DeleteFunc(gs[i].Members, func(m protocol.GroupMember) bool { return m.TaskID == f.Member })
			}
		case "dissolve":
			if i := find(f.GroupID); i >= 0 {
				gs = slices.Delete(gs, i, i+1)
			}
		}
	}
	return gs
}

// aheadShow lays the changes in flight over the home's latest On hand: the sidebar and the
// groups every view reads are the home's plus what this Mac just did. A new On hand is taken as
// the home's, kept aside, and laid over again.
func (a *App) aheadShow() {
	o := a.S.OnHand
	if o == nil {
		return
	}
	if o != a.aheadBase {
		a.aheadBase, a.homeSidebar, a.homeGroups = o, o.Sidebar, o.Groups
	}
	if len(a.ahead) == 0 {
		o.Sidebar, o.Groups = a.homeSidebar, a.homeGroups
		return
	}
	home := a.homeSidebar
	if home == nil {
		home = &protocol.SidebarView{}
	}
	now := a.Now()
	o.Sidebar = sbApplyAhead(home, a.ahead, now)
	o.Groups = groupsApplyAhead(a.homeGroups, a.ahead, "", now)
}

// aheadTick takes back what waited too long and looks again in a second while anything is ahead.
func (a *App) aheadTick(c *ui.Context) {
	if len(a.ahead) == 0 {
		return
	}
	a.aheadExpire()
	a.aheadShow()
	if len(a.ahead) > 0 {
		c.After(time.Second)
	}
}
