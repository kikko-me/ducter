package views

// D1154: one place, laid out by the person. The sidebar never changes, pressing a task always opens
// it, a group is a layout, and side by side starts from what is open.

import (
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// standBeside has the home hold ids as one pinned group, a column each, and opens front there; with no
// ids, front stands alone.
func standBeside(app *App, front string, ids ...string) {
	oh := protocol.OnHand{}
	if app.S.OnHand != nil {
		oh = *app.S.OnHand
	}
	in := append(slices.Clone(ids), front)
	oh.Groups = slices.Clone(oh.Groups)
	for i := range oh.Groups {
		oh.Groups[i].Members = slices.DeleteFunc(slices.Clone(oh.Groups[i].Members), func(m protocol.GroupMember) bool { return slices.Contains(in, m.TaskID) })
	}
	oh.Groups = slices.DeleteFunc(oh.Groups, func(g protocol.TaskGroup) bool { return g.ID == "side" })
	sv := protocol.SidebarView{}
	if oh.Sidebar != nil {
		sv = *oh.Sidebar
	}
	sv.Pins = slices.DeleteFunc(slices.Clone(sv.Pins), func(p protocol.SidebarRef) bool { return p.ID == "side" })
	if len(ids) > 0 {
		g := protocol.TaskGroup{ID: "side", Name: "Side by side", Order: "side_by_side", By: "you", Persona: "default"}
		var cols [][]string
		for _, id := range ids {
			g.Members = append(g.Members, protocol.GroupMember{TaskID: id})
			cols = append(cols, []string{id})
		}
		oh.Groups = append(oh.Groups, g)
		sv.Pins = append(sv.Pins, protocol.SidebarRef{Kind: "group", ID: "side"})
		sv.Layouts = map[string][][]string{"side": cols}
	}
	oh.Sidebar = &sv
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	app.Route = RouteOnHand
	app.OpenTask(front)
}

// homeAnswers is the home saying yes to all that is ahead of it: it names the groups made here, and
// turns a pinned group of the person's left with one task into that task's pin (D1137).
func homeAnswers(app *App) {
	app.aheadShow()
	oh := *app.S.OnHand
	sv := protocol.SidebarView{}
	if oh.Sidebar != nil {
		sv = *oh.Sidebar
	}
	pins := slices.Clone(sv.Pins)
	var gs []protocol.TaskGroup
	for _, g := range oh.Groups {
		if deskAhead(g.ID) {
			g.ID = fmt.Sprintf("made-%d", app.aheadSeq)
		}
		ref := protocol.SidebarRef{Kind: "group", ID: g.ID}
		if at := slices.Index(pins, ref); at >= 0 && g.By == "you" && len(groupTasks(&g)) <= 1 {
			pins = slices.Delete(pins, at, at+1)
			for _, id := range groupTasks(&g) {
				pins = slices.Insert(pins, at, protocol.SidebarRef{Kind: "task", ID: id})
			}
			continue
		}
		gs = append(gs, g)
	}
	sv.Pins = pins
	oh.Groups, oh.Sidebar = gs, &sv
	for _, o := range slices.Clone(app.ahead) {
		app.aheadAnswered(o.id, true, "")
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
}

func deskSettled(app *App, tt *ui.Tester) {
	for range 3 {
		sbSettle(tt)
		homeAnswers(app)
	}
	sbSettle(tt)
}

func pinsOf(app *App) (out []string) {
	for _, p := range app.sidebarView().Pins {
		out = append(out, sbKey(p))
	}
	return
}

// Every row that names a task opens it, from every place, whatever it is; a group's opens its layout.
func TestEveryPressOpens(t *testing.T) {
	for _, from := range []string{"all", "alone", "layout", "keep", "conversation"} {
		app, _ := focusApp(t, i18n.EN)
		tt := focusTester(app, 1400)
		for _, p := range app.sidebarParts(app.S.Board()) {
			for _, it := range p.rows {
				switch from {
				case "all":
					app.goAllTasks()
				case "alone":
					app.OpenTask("f1")
				case "layout":
					app.OpenTask("t2")
				case "keep":
					app.goAllTasks()
					app.oh.keep.open = "k"
				case "conversation":
					app.Route = RouteConversation
				}
				app.sbOpen(nil, it)
				switch {
				case it.task != nil && (app.Route != RouteTask || app.TaskID != it.task.ID):
					t.Errorf("from %s, %s opened %v %s", from, it.rowKey(), app.Route, app.TaskID)
				case it.group != nil && (app.deskNow() == nil || app.deskNow().group.ID != it.group.ID):
					t.Errorf("from %s, %s did not open its layout", from, it.rowKey())
				}
			}
		}
		// The author's own press: a pinned task, with the pointer.
		app.OpenTask("t1")
		sbSettle(tt)
		if err := tt.Click(app.L.T("sidebar.pinned")); err != nil && len(tt.Texts()) == 0 {
			t.Fatal(err)
		}
		for _, s := range app.oh.sb.slots {
			if s.item.rowKey() == "task:f1" {
				tt.ClickAt(s.r.X+s.r.W/2, s.r.Y+s.r.H/2)
			}
		}
		sbSettle(tt)
		if app.TaskID != "f1" || app.deskNow() != nil {
			t.Fatalf("from %s: pressed the pin f1, open %s", from, app.TaskID)
		}
	}
}

// The sidebar is the same column wherever Tasks is: the same rows in the same places; only what is
// raised moves. Its fixed places and its foot are each said once.
func TestOneSidebar(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, w := range []int{1000, 1150, 1400} {
			app, _ := focusApp(t, lang)
			app.S.OnHand.Keeps = []protocol.KeepSheet{{ID: "k", Title: "PR babysitter", Life: "on"}}
			app.goAllTasks()
			tt := focusTester(app, w)
			rows := func() (out []sbSlot) {
				sbSettle(tt)
				return slices.Clone(app.oh.sb.slots)
			}
			was := rows()
			for _, id := range []string{"f1", "t2", "p1"} {
				app.OpenTask(id)
				now := rows()
				if len(now) != len(was) {
					t.Fatalf("%s %d: %d rows with %s open, %d on All tasks", lang, w, len(now), id, len(was))
				}
				for i := range now {
					if d := now[i].r.Y - was[i].r.Y; now[i].item.rowKey() != was[i].item.rowKey() || d > 1 || d < -1 || now[i].r.X != was[i].r.X || now[i].r.W != was[i].r.W {
						t.Errorf("%s %d: %s open, row %s moved %v to %v", lang, w, id, now[i].item.rowKey(), was[i].r, now[i].r)
					}
				}
			}
			for _, name := range []string{app.L.T("onhand.all"), "Auto", app.L.T("past.link"), app.L.T("did.link")} {
				n := 0
				for _, x := range tt.AccessAll() {
					if x.Bounds.X < app.sideW(float32(w)) && x.Bounds.Y > ChromeH && (x.Role == ui.RoleLink || x.Role == ui.RoleButton) && strings.HasPrefix(x.Name, name) {
						n++
					}
				}
				if n != 1 {
					t.Errorf("%s %d: %q stands %d times in the sidebar", lang, w, name, n)
				}
			}
		}
	}
}

func TestSidebarOrderAndPinnedGroups(t *testing.T) {
	app, _ := focusApp(t, i18n.ZH)
	app.goAllTasks()
	parts := app.sidebarParts(app.S.Board())
	want := []string{"group:talk", "sub:task:t1", "sub:task:t4", "sub:task:t2", "sub:task:t3", "group:post", "sub:task:p1", "sub:task:x1", "sub:task:p2", "task:f1"}
	if parts[0].key != "pinned" || !reflect.DeepEqual(sbKeys(parts, "pinned"), want) {
		t.Fatalf("%s: %v, want %v", parts[0].key, sbKeys(parts, "pinned"), want)
	}
	for _, k := range sbKeys(parts, "inprogress") {
		t.Errorf("%s is pinned, and under way a second time", k)
	}
	app.S.OnHand.Sidebar.Folded = []string{"group:talk"}
	if got := sbKeys(app.sidebarParts(app.S.Board()), "pinned"); got[1] != "group:post" {
		t.Errorf("folded: %v", got)
	}
}

func TestPinnedKeys(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	app.goAllTasks()
	tt := focusTester(app, 1400)
	key := func(m ui.Modifiers, k ui.Key) { tt.Key(m, k); sbSettle(tt) }
	key(ui.Ctrl, ui.Key2)
	if d := app.deskNow(); d == nil || d.group.ID != "post" {
		t.Fatalf("⌃2: %+v", d)
	}
	key(ui.Ctrl, ui.Key3)
	if app.TaskID != "f1" || app.deskNow() != nil {
		t.Fatalf("⌃3: %s", app.TaskID)
	}
	key(ui.Ctrl, ui.Key1)
	key(ui.Ctrl, ui.KeyTab)
	if app.TaskID != "t2" {
		t.Fatalf("⌃1 ⌃Tab: %s", app.TaskID)
	}
	// Left and come back to, the layout has the same tab in front.
	key(ui.Ctrl, ui.Key3)
	key(ui.Ctrl, ui.Key1)
	if app.TaskID != "t2" {
		t.Errorf("⌃1 again: %s", app.TaskID)
	}
	key(ui.Cmd, ui.Key2)
	if app.Route != RouteOnHand {
		t.Fatalf("⌘2: %v", app.Route)
	}
	key(ui.Cmd, ui.Key2) // there already: it stays
	if app.Route != RouteOnHand {
		t.Fatalf("⌘2 twice: %v", app.Route)
	}
	key(ui.Cmd, ui.Key1)
	if app.Route != RouteConversation {
		t.Fatalf("⌘1: %v", app.Route)
	}
}

// One step back at a time: an opened task, All tasks, the conversation. ⌘W takes the task away first,
// then the window.
func TestOneStepBack(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	app.OpenTask("t3") // done: with one at work, Esc is about its work (taskEsc)
	tt := focusTester(app, 1400)
	tt.Key(0, ui.KeyEscape)
	sbSettle(tt)
	if app.Route != RouteOnHand {
		t.Fatalf("Esc from a layout: %v", app.Route)
	}
	tt.Key(0, ui.KeyEscape)
	sbSettle(tt)
	if app.Route != RouteConversation {
		t.Fatalf("Esc from All tasks: %v", app.Route)
	}
	app.OpenTask("f1")
	sbSettle(tt)
	if app.CloseWindowAsked() || app.Route != RouteOnHand {
		t.Fatalf("⌘W on a task: %v", app.Route)
	}
	if !app.CloseWindowAsked() {
		t.Error("⌘W on All tasks keeps the window")
	}
}

// ⌘[ leaves the layout rather than walking its tabs.
func TestTabsAreNoPlaces(t *testing.T) {
	app, _ := focusApp(t, i18n.ZH)
	app.Route = RouteConversation
	tt := focusTester(app, 1600)
	app.OpenGroup("talk")
	sbSettle(tt)
	app.OpenTask("t2")
	app.OpenTask("t3")
	sbSettle(tt)
	app.Back()
	if app.Route != RouteConversation {
		t.Fatalf("back went to %v %s", app.Route, app.TaskID)
	}
}

// Two tasks side by side become a pinned group in the first one's place, laid out, said once; Undo
// puts both back as they were.
func TestBesideMakesAGroup(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	app.OpenTask("f1")
	tt := focusTester(app, 1600)
	was := pinsOf(app)
	app.OpenBeside("p2")
	sbSettle(tt)
	if d := app.deskNow(); d == nil || !reflect.DeepEqual(d.cols, [][]string{{"f1"}, {"p2"}}) || app.TaskID != "p2" {
		t.Fatalf("not side by side at once: %+v", d)
	}
	if k := sbKeys(app.sidebarParts(app.S.Board()), "pinned"); slices.Contains(k, "task:f1") || !slices.Contains(k, "sub:task:f1") {
		t.Errorf("the group is not in the pin's place at once: %v", k)
	}
	deskSettled(app, tt)
	d := app.deskNow()
	if d == nil || deskAhead(d.group.ID) || !reflect.DeepEqual(d.cols, [][]string{{"f1"}, {"p2"}}) {
		t.Fatalf("settled: %+v", d)
	}
	if got := pinsOf(app); len(got) != 3 || got[2] != "group:"+d.group.ID {
		t.Errorf("pins: %v", got)
	}
	said := app.L.T("desk.made", d.group.Name)
	if !slices.Contains(tt.Texts(), said) {
		t.Errorf("nothing said %q", said)
	}
	if err := tt.Click(app.L.T("sidebar.undo")); err != nil {
		t.Fatal(err)
	}
	deskSettled(app, tt)
	if got := pinsOf(app); !reflect.DeepEqual(got, was) {
		t.Errorf("after Undo the pins are %v, were %v", got, was)
	}
	if app.groupOfTask("f1") != "" || app.groupOfTask("p2") != "post" {
		t.Errorf("after Undo f1 is in %q, p2 in %q", app.groupOfTask("f1"), app.groupOfTask("p2"))
	}
}

// A task put into a group's layout joins it; Undo takes it out again, back to the group it came from.
func TestBesideJoinsAGroup(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	app.OpenTask("t1")
	tt := focusTester(app, 1600)
	was := app.deskNow().cols
	app.OpenBeside("p1") // three columns stand: it is a tab in the last
	deskSettled(app, tt)
	if d := app.deskNow(); d == nil || !reflect.DeepEqual(d.cols, [][]string{{"t1", "t4"}, {"t2"}, {"t3", "p1"}}) || app.TaskID != "p1" {
		t.Fatalf("joined: %+v front %s", d, app.TaskID)
	}
	if err := tt.Click(app.L.T("sidebar.undo")); err != nil {
		t.Fatal(err)
	}
	deskSettled(app, tt)
	if got := app.deskFor("t1").cols; !reflect.DeepEqual(got, was) || app.groupOfTask("p1") != "post" {
		t.Errorf("Undo: %v, p1 in %q", got, app.groupOfTask("p1"))
	}
}

// Taken out of a pair, the group is spent (the home pins what is left); Undo makes it again.
func TestTabOutOfAPair(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	standBeside(app, "f1", "f1", "p2")
	tt := focusTester(app, 1600)
	was := pinsOf(app)
	app.tabOut(app.deskNow(), "f1")
	if app.TaskID != "p2" {
		t.Errorf("in front: %s", app.TaskID)
	}
	deskSettled(app, tt)
	if app.deskNow() != nil || !app.sidebarView().Pinned("task", "p2") {
		t.Fatalf("left alone: %v pins %v", app.deskNow(), pinsOf(app))
	}
	if err := tt.Click(app.L.T("sidebar.undo")); err != nil {
		t.Fatal(err)
	}
	deskSettled(app, tt)
	d := app.deskFor("f1")
	if d == nil || d.group.Name != "Side by side" || !reflect.DeepEqual(d.cols, [][]string{{"f1"}, {"p2"}}) || len(pinsOf(app)) != len(was) {
		t.Errorf("Undo: %+v pins %v, were %v", d, pinsOf(app), was)
	}
}

// The list ⌘\ opens: what is not here, found by its words, walked by the arrows, put beside by ⏎.
func TestPickBeside(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	app.OpenTask("f1")
	tt := focusTester(app, 1400)
	tt.Key(ui.Cmd, ui.KeyBackslash)
	sbSettle(tt)
	if app.dsk.pick.at != pickBeside || !slices.Contains(tt.Texts(), "Put beside this") {
		t.Fatalf("⌘\\ opened nothing: %+v", app.dsk.pick)
	}
	for _, x := range app.deskPickTasks("") {
		if x.ID == "f1" || x.ID == "x1" {
			t.Errorf("the list offers %s", x.ID)
		}
	}
	tt.Type("live demo")
	sbSettle(tt)
	tt.Key(0, ui.KeyEnter)
	sbSettle(tt)
	if d := app.deskNow(); d == nil || !d.has("t2") || app.TaskID != "t2" || app.dsk.pick.at != "" {
		t.Fatalf("⏎: %+v front %s", d, app.TaskID)
	}
	deskSettled(app, tt)
	tt.Key(ui.Cmd, ui.KeyBackslash)
	sbSettle(tt)
	tt.Key(0, ui.KeyEscape)
	sbSettle(tt)
	if app.dsk.pick.at != "" || app.Route != RouteTask {
		t.Errorf("Esc closes the list alone: %+v route %v", app.dsk.pick, app.Route)
	}
}

// carry drags a sidebar row to a point of the window, holding it there.
func carry(t *testing.T, app *App, tt *ui.Tester, key string, x, y float32) {
	t.Helper()
	sbSettle(tt)
	var r ui.Rect
	for _, s := range app.oh.sb.slots {
		if s.item.rowKey() == key {
			r = s.r
		}
	}
	if r.W == 0 {
		t.Fatalf("no row %s", key)
	}
	fx, fy := r.X+60, r.Y+r.H/2
	tt.Press(fx, fy)
	tt.Frame()
	for i := 1; i <= 8; i++ {
		tt.Move(fx+(x-fx)*float32(i)/8, fy+(y-fy)*float32(i)/8)
		tt.Frame()
	}
	tt.Frame()
}

func TestCarryARowToThePage(t *testing.T) {
	// To the right edge of a task alone: the two stand side by side.
	app, _ := focusApp(t, i18n.EN)
	app.OpenTask("f1")
	tt := focusTester(app, 1400)
	carry(t, app, tt, "sub:task:p2", 1300, 500)
	if !app.sbLand().column || !slices.Contains(tt.Texts(), "On the right") {
		t.Fatalf("no mark at the right edge: %+v", app.sbLand())
	}
	tt.Release(1300, 500)
	sbSettle(tt)
	if d := app.deskNow(); d == nil || !reflect.DeepEqual(d.cols, [][]string{{"f1"}, {"p2"}}) {
		t.Fatalf("let go at the edge: %+v", d)
	}
	// Let go in the middle of nothing: it springs back.
	app, _ = focusApp(t, i18n.EN)
	app.OpenTask("f1")
	tt = focusTester(app, 1400)
	carry(t, app, tt, "sub:task:p2", 420, 500)
	tt.Release(420, 500)
	sbSettle(tt)
	if app.deskNow() != nil || app.TaskID != "f1" || app.oh.sb.drag.on {
		t.Fatalf("let go away from the edge: %+v", app.deskNow())
	}
	// Among the tabs of a layout: a tab there.
	app, _ = focusApp(t, i18n.EN)
	app.OpenTask("t2")
	tt = focusTester(app, 1600)
	var tab ui.Rect
	for _, s := range app.dsk.tabs {
		if s.id == "t2" {
			tab = s.r
		}
	}
	carry(t, app, tt, "task:f1", tab.X+tab.W-6, tab.Y+tab.H/2)
	tt.Release(tab.X+tab.W-6, tab.Y+tab.H/2)
	sbSettle(tt)
	if d := app.deskNow(); d == nil || !reflect.DeepEqual(d.cols, [][]string{{"t1", "t4"}, {"t2", "f1"}, {"t3"}}) || app.TaskID != "f1" {
		t.Fatalf("let go among the tabs: %+v", d)
	}
	// Esc while it is held puts it back and closes nothing.
	carry(t, app, tt, "sub:task:p1", 1500, 500)
	tt.Key(0, ui.KeyEscape)
	tt.Release(1500, 500)
	sbSettle(tt)
	if app.deskNow().has("p1") || app.Route != RouteTask {
		t.Errorf("Esc while carrying: %+v route %v", app.deskNow(), app.Route)
	}
}

// Groups move whole among the pinned, by a drag.
func TestCarryAGroupAmongPins(t *testing.T) {
	app, sent := focusApp(t, i18n.EN)
	app.goAllTasks()
	tt := focusTester(app, 1400)
	var to ui.Rect
	for _, s := range app.oh.sb.slots {
		if s.item.rowKey() == "task:f1" {
			to = s.r
		}
	}
	carry(t, app, tt, "group:talk", to.X+60, to.Y+to.H-4)
	tt.Release(to.X+60, to.Y+to.H-4)
	sbSettle(tt)
	if f := lastSidebar(sent, "pins"); f == nil || !reflect.DeepEqual(pinsOf(app), []string{"group:post", "task:f1", "group:talk"}) {
		t.Fatalf("pins: %+v %v", f, pinsOf(app))
	}
}

// What a Mac kept before D1154 opens as what it became, with nothing to do and nothing said.
func TestKeptWaysOfLooking(t *testing.T) {
	dir := t.TempDir()
	l := hints.Open(dir)
	l.SetBoardCompact(true)
	app, _ := focusApp(t, i18n.EN)
	app.Local = hints.Open(dir)
	app.goTasks()
	if app.Route != RouteOnHand || !app.oneLine() {
		t.Error("a kept List is not All tasks, compact")
	}
	kept, _ := focusApp(t, i18n.EN)
	pins, layouts := pinsOf(kept), fmt.Sprint(kept.sidebarView().Layouts)
	keptFocus(t, dir, "group:talk", "t3")
	kept.Local = hints.Open(dir)
	kept.goTasks()
	if d := kept.deskNow(); d == nil || d.group.ID != "talk" || kept.TaskID != "t3" {
		t.Fatalf("a kept Focus opened %v %s", kept.Route, kept.TaskID)
	}
	kept.goTasks()
	if kept.Route != RouteOnHand {
		t.Error("⌘2 is All tasks from then on")
	}
	if !reflect.DeepEqual(pins, pinsOf(kept)) || layouts != fmt.Sprint(kept.sidebarView().Layouts) {
		t.Error("the pins or layouts changed by being opened")
	}
}

func TestHeadSaysThreeParts(t *testing.T) {
	app, _, _ := goingApp(t, i18n.EN)
	w, q, g := app.waySplit(app.S.Board(), "")
	if g == 0 || w+q+g != app.wayCount(app.S.Board(), "") {
		t.Fatalf("%d %d %d of %d", w, q, g, app.wayCount(app.S.Board(), ""))
	}
	line := app.headLine(app.S.Board(), "", app.stateCounts(app.S.Board(), ""))
	if want := fmt.Sprintf("%d still going", g); !strings.Contains(line, want) {
		t.Errorf("%q lacks %q", line, want)
	}
	if strings.Contains(line, ", 0 ") || strings.HasPrefix(line, "0 ") {
		t.Errorf("a part that is none is said: %q", line)
	}
}

// All tasks by project, in cards and in one line each: every task the other arrangement shows, once.
func TestByProject(t *testing.T) {
	for _, compact := range []bool{false, true} {
		app, tt, _ := listApp(t, i18n.EN, false)
		app.setCompact(compact)
		if err := tt.Click("By project"); err != nil {
			t.Fatal(err)
		}
		tt.SetSize(1400, 6000)
		sbSettle(tt)
		if !app.Local.BoardByProject() {
			t.Fatal("the choice is not kept")
		}
		seen := map[string]int{}
		for _, id := range app.oh.order {
			seen[id]++
		}
		for id, n := range seen {
			if n != 1 {
				t.Errorf("compact %v: %s stands %d times", compact, id, n)
			}
		}
		heads := 0
		for _, g := range app.lensGroups(app.S.Board()) {
			for _, n := range tt.AccessAll() {
				if n.Role == ui.RoleHeading && n.Name == g.name && n.Bounds.X > app.sideW(1400) {
					heads++
				}
			}
		}
		if heads < 2 {
			t.Errorf("compact %v: %d projects named", compact, heads)
		}
	}
}

// The bar's arrangement keeps one line and stays in the window (D1056).
func TestArrangeOneLine(t *testing.T) {
	for _, z := range []float32{1, 1.25, 1.5} {
		for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
			for _, w := range []int{760, 860, 1000, 1150, 1400} {
				app, tt, _ := listApp(t, lang, false)
				app.Local.SetZoom(z)
				tt.SetSize(w, 1000)
				app.winW = float32(w)
				tt.Frame()
				tt.Frame()
				n, ok := tt.AccessByRole(ui.RoleRadioGroup, app.L.T("onhand.by"))
				if !ok {
					t.Fatalf("%v %d: no By state / By project", lang, w)
				}
				one := (app.T.ControlSM+2*app.T.S1)*z + 1
				if n.Bounds.H > one {
					t.Errorf("zoom %v %v %d: %v tall (one line is %v): its options wrapped", z, lang, w, n.Bounds.H, one)
				}
				c, ok := tt.AccessByRole(ui.RoleButton, app.L.T("onhand.compact.about"))
				if !ok || c.Bounds.X+c.Bounds.W > float32(w) || c.Bounds.X < n.Bounds.X+n.Bounds.W {
					t.Errorf("zoom %v %v %d: Compact stands at %v, the choice at %v", z, lang, w, c.Bounds, n.Bounds)
				}
			}
		}
	}
}

// A task alone shows no tabs; its tabs name a repository only where the group mixes them.
func TestTabsOnlyInAGroup(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	app.OpenTask("f1")
	tt := focusTester(app, 1400)
	for _, n := range tt.AccessAll() {
		if n.Role == ui.RoleTab && n.Bounds.Y > ChromeH && n.Bounds.Y < ChromeH+deskTabsH {
			t.Errorf("a tab over a task alone: %s", n.Name)
		}
	}
	app.OpenTask("t1")
	sbSettle(tt)
	d := app.deskNow()
	if s := app.tabPlace(d, app.S.Task("t1")); s != "" {
		t.Errorf("one repository, and the tab says %q", s)
	}
	app.S.Task("t2").Card.ProjectName = "site"
	app.S.Task("t1").Card.ProjectName = "talk"
	if s := app.tabPlace(d, app.S.Task("t1")); s != "talk" {
		t.Errorf("two repositories, and the tab says %q", s)
	}
}

// keptFocus writes the state a Mac kept while 专注 / Focus was its way of looking, as 0.1.285 did.
func keptFocus(t *testing.T, dir, last, task string) {
	t.Helper()
	b := fmt.Sprintf(`{"boardMode":"focus","focusLast":%q,"focusRecent":[%q],"focusTold":true,"beside":["t1","t2"]}`, last, task)
	if err := os.WriteFile(filepath.Join(dir, hints.StateFile), []byte(b), 0o600); err != nil {
		t.Fatal(err)
	}
}

// A task that leaves its group from elsewhere (another device, the partner) leaves the layout quietly:
// what is in front stays, and if it was the one in front it opens alone.
func TestLeavingFromElsewhere(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	app.OpenTask("t2")
	tt := focusTester(app, 1600)
	leave := func(id string) {
		oh := *app.S.OnHand
		oh.Groups = slices.Clone(oh.Groups)
		oh.Groups[0].Members = slices.DeleteFunc(slices.Clone(oh.Groups[0].Members), func(m protocol.GroupMember) bool { return m.TaskID == id })
		app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
		sbSettle(tt)
	}
	leave("t3")
	if d := app.deskNow(); d == nil || d.has("t3") || app.TaskID != "t2" {
		t.Fatalf("t3 left: %+v in front %s", d, app.TaskID)
	}
	leave("t2")
	if app.deskNow() != nil || app.Route != RouteTask || app.TaskID != "t2" {
		t.Fatalf("t2 left: %+v route %v %s", app.deskNow(), app.Route, app.TaskID)
	}
}

// The workbench of a column opens as a sheet over it (D685).
func TestWorkbenchOverItsColumn(t *testing.T) {
	app, _ := focusApp(t, i18n.ZH)
	app.OpenTask("p1")
	app.bench.had = "p1"
	app.bench.open, app.bench.owner = true, "p1"
	tt := focusTester(app, 1400)
	if !hasText(tt, app.L.T("wb.toggle")) && !hasText(tt, app.L.T("wb.tab.changes")) {
		t.Errorf("no workbench over its column: %q", tt.Texts())
	}
	if d := app.deskNow(); d == nil || len(app.dsk.tabs) != 3 {
		t.Errorf("the layout left with the workbench open: %+v", d)
	}
}
