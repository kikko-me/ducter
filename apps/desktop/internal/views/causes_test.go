package views

import (
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1280: the home's shared causes gather a section's tasks from three on, and say what is being done about it.
func TestSharedCauses(t *testing.T) {
	app, _, _ := limitApp(t, i18n.EN)
	var tasks []*store.Task
	for _, id := range []string{"t_l1", "t_l2", "t_l3"} {
		tasks = append(tasks, app.S.Task(id))
	}
	pr := protocol.WaitCause{Key: "pr:acme/app#466", Kind: "pr", What: "Move the queue", Tasks: []string{"t_l1", "t_l2", "t_l3", "gone"}, Mend: "none"}
	app.S.OnHand = &protocol.OnHand{Truth: &protocol.OnHandTruth{Causes: []protocol.WaitCause{pr, {Key: "limit:claude-code:local", Kind: "limit", What: "claude-code", Tasks: pr.Tasks}}}}
	g := app.groupCauses(tasks)
	if len(g) != 1 || len(g[0].tasks) != 3 {
		t.Fatalf("one group of three, and the limit keeps its own: %+v", g)
	}
	if w := app.causeWords(pr); w != "All waiting for #466: Move the queue" {
		t.Fatalf("words: %q", w)
	}
	if g := app.groupCauses(tasks[:2]); len(g) != 0 {
		t.Fatalf("two are as quickly read apart: %+v", g)
	}
}

// D1280: the home hears that Tasks was opened once each time, and only a home that keeps it.
func TestTasksOpenedIsSaidOnce(t *testing.T) {
	app, _, sent := limitApp(t, i18n.EN)
	n := func() (k int) {
		for _, f := range *sent {
			if o, ok := f.(protocol.TasksOpened); ok && o.Face == "list" {
				k++
			}
		}
		return k
	}
	app.Route, app.homeCan = RouteOnHand, nil
	app.noteOpened()
	if n() != 0 {
		t.Fatal("an older home was told")
	}
	app.homeCan = []string{"tasks_opened"}
	app.noteOpened()
	app.noteOpened()
	if n() != 1 {
		t.Fatalf("said %d times while open", n())
	}
	app.Route = RouteTask
	app.noteOpened()
	app.Route = RouteOnHand
	app.noteOpened()
	if n() != 2 {
		t.Fatalf("opened twice, said %d times", n())
	}
}

// D1280: what is left is theirs, and the row says so.
func TestAWaitThatIsTheirs(t *testing.T) {
	app, _, _ := limitApp(t, i18n.EN)
	task := app.S.Task("t_l1")
	task.Card.Truth = &protocol.TaskTruth{State: protocol.TruthWaiting, WaitsFor: "x", Wait: &protocol.TruthWait{Name: "x", Key: "person", Yours: "send the build to the store"}}
	if s := app.storyOf(task); s.words != "Waiting for you: send the build to the store" {
		t.Fatalf("%q", s.words)
	}
}

// D1280: under the shared line a row says only what is its own, and how long it has waited, never its next look.
func TestRowsUnderASharedLine(t *testing.T) {
	app, _, _ := limitApp(t, i18n.EN)
	task := app.S.Task("t_l1")
	ago := func(d time.Duration) string { return app.Now().Add(-d).UTC().Format(time.RFC3339) }
	w := app.S.WaiterFor("t_l1")
	w.Limit, w.At, w.Reason = nil, "", "acme/app#482 to merge"
	w.Check, w.ArmedAt, w.NextLookAt = &protocol.CheckSpec{Argv: []string{"x"}}, ago(20*time.Minute), ago(-5*time.Minute)
	task.Card.Truth = &protocol.TaskTruth{State: protocol.TruthWaiting, Wait: &protocol.TruthWait{Key: "pr:acme/app#482"}}
	in := rowCtx{room: roomBoard, wide: true, cause: "pr:acme/app#482"}
	if s := app.rowSays(task, in); s.sentence != "" || s.time != "waiting 20 min" || s.long {
		t.Fatalf("%+v", s)
	}
	task.Card.Truth.Wait.Besides, w.Reason, w.WaitedFrom = true, "the bank to answer", ago(73*time.Hour)
	if s := app.rowSays(task, in); s.sentence == "" || s.time != "waiting 3 days" || !s.long {
		t.Fatalf("%+v", s)
	}
	check, at := w.Check, app.Now().Add(90*time.Minute).UTC().Format(time.RFC3339)
	w.Check, w.At, w.Wakes = nil, at, "task"
	if s := app.rowSays(task, in); s.long || s.time != app.backSaid("onhand.wait.at", store.ParseTime(at)) {
		t.Fatalf("a wait besides has its own time: %+v", s)
	}
	task.Card.Truth.Wait.Besides = false
	if s := app.rowSays(task, in); s.time != "waiting 3 days" {
		t.Fatalf("its own timer to look at that pull request is no time: %+v", s)
	}
	w.Check, w.At, w.Wakes = check, "", ""
	w.ArmedAt, w.WaitedFrom = "", ""
	if s := app.rowSays(task, in); s.time != "" {
		t.Fatalf("the records don't say, the row does: %q", s.time)
	}
}

// D1280 (7): what has waited two days or more with no known end stands in sight, the oldest first, three of them.
func TestLongWaitsStayInSight(t *testing.T) {
	app, _, _ := limitApp(t, i18n.EN)
	ago := func(d time.Duration) string { return app.Now().Add(-d).UTC().Format(time.RFC3339) }
	var cards []protocol.TaskCard
	var ws []protocol.Waiter
	for i, days := range []int{3, 7, 5, 4, 6} {
		id := "t_long" + string(rune('a'+i))
		old := ago(time.Duration(days) * 24 * time.Hour)
		cards = append(cards, protocol.TaskCard{TaskID: id, Title: "Long " + string(rune('a'+i)), Attention: protocol.Blocked, OpenedAt: old, UpdatedAt: old, Place: protocol.Place{Kind: "none"}})
		ws = append(ws, protocol.Waiter{WaiterID: "w_" + id, TaskID: id, State: protocol.WaiterArmed, Reason: "their answer", Check: &protocol.CheckSpec{Argv: []string{"x"}}, ArmedAt: old, NextLookAt: ago(-time.Minute)})
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: cards, Waiters: ws}})
	app.Route = RouteOnHand
	order := func() string { // without the fixture's own four, which wait for a known reset
		var ids []string
		for _, id := range app.oh.order {
			if strings.HasPrefix(id, "t_long") {
				ids = append(ids, id)
			}
		}
		return strings.Join(ids, " ")
	}
	tt := ui.NewTesterWith(app.View, 1400, 1400, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	tt.Frame()
	if got := order(); got != "t_longb t_longe t_longc" {
		t.Fatalf("in sight: %q", got)
	}
	if !hasText(tt, "2 more, waiting for over two days") || hasText(tt, "5 more, quiet for over a day") {
		t.Fatalf("the fold: %q", texts(tt))
	}
	if err := tt.Click("2 more, waiting for over two days"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if got := order(); got != "t_longb t_longe t_longc t_longd t_longa" {
		t.Fatalf("opened: %q", got)
	}
}
