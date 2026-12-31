package views

import (
	"testing"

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
