package views

// D1154, the second look: what a row at work says, one set behind the needs-you number, columns
// under their tabs, a pair's name, where Undo stands, and the Auto page's own row.

import (
	"strings"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// A tool's step is no sentence for a row: the task's own last words are, else that there are none yet (D1260).
func TestRowAtWorkSaysItsOwnWords(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, _, _ := listApp(t, lang, false)
		n := 0
		for _, x := range tableTasks(app.S.Board()) {
			if x.Attention() != protocol.Working {
				continue
			}
			if app.ownWords(x) != "" {
				continue
			}
			n++
			if s := app.rowSays(x, rowCtx{room: roomBoard}); s.sentence != app.unsaid(x, s.mark) || s.tone != "muted" {
				t.Errorf("%s: %q has only run tools and says %q", lang, x.Title(), s.sentence)
			}
		}
		if n == 0 {
			t.Fatal("nothing in the fixture has only run tools")
		}
	}
	app, _ := focusApp(t, i18n.EN)
	now := time.Now().UTC()
	at := now.Add(-time.Minute).Format(time.RFC3339)
	ev := protocol.NewEvent(9, at, "default", "task:t1", protocol.OriginTask, protocol.KindTaskEvent,
		protocol.TaskEvent{TaskID: "t1", Role: "tool", Tool: &protocol.ToolCall{Name: "Bash", Input: []byte(`{"command":"make slides"}`)}})
	x := app.S.Task("t1")
	app.Receive(protocol.ServerFrame{T: "task_history", TaskID: "t1", Events: append(append([]protocol.LogEvent(nil), x.Events...), ev)})
	if s := app.rowSays(app.S.Task("t1"), rowCtx{room: roomList}).sentence; !strings.HasPrefix(s, "Page three is redone.") {
		t.Errorf("after a tool's step the row says %q", s)
	}
}

// A failed task whose last report was that it was done never says so in red.
func TestFailedNeverSaysDone(t *testing.T) {
	for _, state := range []string{"done", "progress"} {
		app, _ := focusApp(t, i18n.EN)
		oh := *app.S.OnHand
		oh.Tasks = []protocol.TaskCard{{TaskID: "z", Title: "Nightly build", Attention: protocol.Failed, OpenedAt: time.Now().Add(-time.Hour).UTC().Format(time.RFC3339), UpdatedAt: time.Now().UTC().Format(time.RFC3339),
			LastReport: &protocol.Report{TaskID: "z", State: state, Summary: "Nightly build: done."}}}
		app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
		for _, room := range []rowRoom{roomBoard, roomList, roomSidebar} {
			s := app.rowSays(app.S.Task("z"), rowCtx{room: room})
			if s.mark != signFailed || s.sentence == "" || strings.Contains(s.sentence, "done") {
				t.Errorf("report %q, room %d: mark %q says %q", state, room, s.mark, s.sentence)
			}
		}
	}
}

// The number and the rows under Needs you are one set, in every arrangement, whether the home sends
// its one truth or not, and whether a failure has been looked at or not.
func TestOneNeedsSet(t *testing.T) {
	for _, truth := range []bool{false, true} {
		for _, looked := range []bool{false, true} {
			app, tt, _ := listApp(t, i18n.EN, false)
			if !looked {
				app.Local.MarkSeen("t_seen5", "2001-01-01T00:00:00Z", nil)
			}
			if truth {
				oh := *app.S.OnHand
				oh.Truth = &protocol.OnHandTruth{NeedsYou: []protocol.TruthItem{{KeepID: "k1", WaitsFor: "Ship 2.4.0 now?", Needs: "asks"}}, Failed: []protocol.TruthItem{{TaskID: "t_seen5"}}}
				for _, x := range oh.Tasks {
					if x.Attention == protocol.NeedsYou {
						oh.Truth.NeedsYou = append(oh.Truth.NeedsYou, protocol.TruthItem{TaskID: x.TaskID, Needs: "asks"})
					}
				}
				oh.Keeps = []protocol.KeepSheet{{ID: "k1", Title: "Releases", Life: "on", Asks: 1, Asking: "Ship 2.4.0 now?"}}
				app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
			}
			b := app.S.Board()
			want := len(app.needsYouIn(b, true))
			if want < 2 {
				t.Fatalf("the fixture has %d that need the person", want)
			}
			items := app.tableItems(app.tableRows(tableTasks(b), protocol.TaskFilter{}, "", "", ""))
			got := 0
			for _, s := range app.tableSections(items, b) {
				for _, it := range s.items {
					if (s.key == "needs") != app.waitsForYou(it.task) {
						t.Errorf("truth %v looked %v: %q under %q", truth, looked, it.task.Title(), s.key)
					}
				}
				if s.key == "needs" {
					got += len(s.items)
				}
			}
			pds, others, loose := app.needsLoose(b)
			if got += len(pds) + len(others) + len(loose); got != want {
				t.Errorf("truth %v looked %v: %d under Needs you in Compact, the head says %d", truth, looked, got, want)
			}
			sp := app.splitOf(b)
			if n := len(sp.needs) + len(sp.stopped) + len(sp.ready) + len(sp.failed) + len(pds) + len(others) + len(loose); n != want {
				t.Errorf("truth %v looked %v: %d under Needs you by state, the head says %d", truth, looked, n, want)
			}
			if n := app.stateCounts(b, "")[0]; n != want {
				t.Errorf("the head's count is %d, the set %d", n, want)
			}
			if truth { // the Auto's question stands in every arrangement
				for _, how := range []func(){func() {}, func() { app.setCompact(true) }, func() { app.Local.SetBoardByProject(true) }, func() { app.setCompact(false) }} {
					how()
					tt.Frame()
					tt.Frame()
					if !hasText(tt, "Ship 2.4.0 now?") {
						t.Errorf("compact %v by project %v: the Auto's question is nowhere", app.Local.BoardCompact(), app.Local.BoardByProject())
					}
				}
			}
		}
	}
}

// Under a tab a column says its state first, on one line across the columns, and never its name again.
func TestColumnsSayTheNameOnce(t *testing.T) {
	for _, w := range []int{1400, 1600} {
		app, _ := focusApp(t, i18n.EN)
		// One of them stands in no repository: its column has no branch line, and still lines up.
		app.S.Task("t2").Card.Place = protocol.Place{Kind: "none"}
		app.S.Task("t2").Card.Model, app.S.Task("t3").Card.Model = "sonnet", "haiku"
		app.OpenTask("t1")
		tt := focusTester(app, w)
		// The cover's tab stands behind another: its name is in the sidebar and on its tab, no more.
		times := func(id string) (n int) {
			for _, s := range tt.Texts() {
				if s == app.S.Task(id).Title() {
					n++
				}
			}
			return
		}
		for _, id := range []string{"t2", "t3"} {
			if times(id) != times("t4") {
				t.Errorf("%d: %q is said %d times, a task behind a tab %d", w, app.S.Task(id).Title(), times(id), times("t4"))
			}
		}
		var ys []float32
		for i, m := range []string{"Opus", "Sonnet", "Haiku"} {
			if i >= len(app.shownNow(app.deskNow())) {
				break
			}
			r, ok := tt.Find(m)
			if !ok {
				t.Fatalf("%d: no %s in %q", w, m, tt.Texts())
			}
			if ys = append(ys, r.Y); r.Y != ys[0] || r.Y > 200 {
				t.Errorf("%d: the state lines stand at %v", w, ys)
			}
		}
	}
	// Alone, the title stands and the brief that only repeats it does not.
	app, _ := focusApp(t, i18n.EN)
	app.OpenTask("f1")
	app.Receive(protocol.ServerFrame{T: "task_history", TaskID: "f1", Events: []protocol.LogEvent{
		protocol.NewEvent(1, time.Now().UTC().Format(time.RFC3339), "default", "task:f1", protocol.OriginPartner, protocol.KindTaskOpen, protocol.TaskOpen{TaskID: "f1", Title: "The Focus view", Brief: "The Focus view.", Harness: "claude-code"})}})
	tt := focusTester(app, 1400)
	if hasText(tt, app.L.T("task.asked", app.taskName(app.S.Task("f1")))) {
		t.Error("the brief says the title again")
	}
	if briefIsTitle(app.S.Task("f1"), &Block{Text: "The Focus view, with a plan first"}) {
		t.Error("a brief of its own is left out")
	}
}

// A pair with no project in common is named after both, within what the home keeps.
func TestPairName(t *testing.T) {
	app, _ := focusApp(t, i18n.EN)
	for _, id := range []string{"f1", "p2", "t1", "t2"} {
		app.S.Task(id).Card.Place = protocol.Place{Kind: "none"}
	}
	if got := app.pairName("f1", "p2"); got != "The Focus view and Pictures for the post" {
		t.Errorf("named %q", got)
	}
	if got := app.pairName("t1", "t2"); len([]rune(got)) > deskNameMax || !strings.Contains(got, "Write the") || !strings.Contains(got, "and Prepare the") {
		t.Errorf("a long pair is %q", got)
	}
	zh, _ := focusApp(t, i18n.ZH)
	for _, id := range []string{"f1", "p2"} {
		zh.S.Task(id).Card.Place = protocol.Place{Kind: "none"}
	}
	if got := zh.pairName("f1", "p2"); got != "专注视图和配文章的图" {
		t.Errorf("named %q", got)
	}
	app.S.Task("f1").Card.ProjectName, app.S.Task("p2").Card.ProjectName = "site", "site"
	if got := app.pairName("f1", "p2"); got != "site" {
		t.Errorf("a shared project names it, not %q", got)
	}
}

// What is said with Undo stands in the middle of the room beside the sidebar.
func TestUndoStandsBesideTheSidebar(t *testing.T) {
	for _, w := range []int{1000, 1400} {
		app, _ := focusApp(t, i18n.EN)
		app.OpenTask("f1")
		tt := focusTester(app, w)
		app.OpenBeside("p2")
		deskSettled(app, tt)
		r, ok := tt.Find(app.L.T("desk.made", app.deskNow().group.Name))
		u, ok2 := tt.Find(app.L.T("sidebar.undo"))
		if !ok || !ok2 {
			t.Fatalf("%d: nothing said: %q", w, tt.Texts())
		}
		side := app.sideW(float32(w))
		mid := (r.X + u.X + u.W) / 2
		if want := side + (float32(w)-side)/2; mid < want-16 || mid > want+16 || r.X < side+app.T.S4 {
			t.Errorf("%d: said from %.0f, centred on %.0f, want %.0f", w, r.X, mid, want)
		}
	}
}

// Auto has its row in the sidebar with none yet too, and its cards are off All tasks.
func TestAutoRowAlways(t *testing.T) {
	app, _ := pastApp(t, i18n.EN)
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Keeps: []protocol.KeepSheet{}}})
	app.Route = RouteOnHand
	tt := rosterTester(app)
	click(t, tt, "Auto")
	if app.oh.keep.open != autosID || app.sbRaisedIn(app.sidebarParts(app.S.Board())) != sbAuto {
		t.Errorf("Auto opened %q, the raised row %q", app.oh.keep.open, app.sbRaisedIn(app.sidebarParts(app.S.Board())))
	}
	if hasText(tt, app.L.T("onhand.all")+" /") {
		t.Error("the Auto page is under All tasks")
	}
	app.Up()
	if app.Route != RouteConversation || app.oh.keep.open != "" {
		t.Errorf("up from the Auto page led to route %v, keep %q", app.Route, app.oh.keep.open)
	}

	home, _ := rosterHome(t, i18n.EN)
	home.Route = RouteOnHand
	tt = rosterTester(home)
	if hasText(tt, "Check the backup.") || hasText(tt, "Backups") {
		t.Errorf("an Auto's card is still on All tasks: %q", tt.Texts())
	}
	home.OpenOngoing()
	tt.Frame()
	tt.Frame()
	if got := home.backSaid("onhand.wait.next", home.Now().AddDate(0, 0, 1)); !strings.HasPrefix(got, "back tomorrow ") {
		t.Errorf("another day's return reads %q", got)
	}
	if !hasTextLike(tt.Texts(), "Back at ") {
		t.Errorf("a return says no back: %q", tt.Texts())
	}
}
