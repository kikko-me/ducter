package views

// D1276's keys where they broke when somebody else read them: each of these failed before it was mended.

import (
	"slices"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// breakAt brings the keyboard onto the suggested answer of one that can be taken back.
func breakAt(t *testing.T) (*App, *ui.Tester, *[]any, string, string) {
	t.Helper()
	app, tt, sent := answersApp(t)
	tt.Key(ui.Cmd, ui.KeyJ)
	for i := 0; i < 3 && app.TaskID == "f1"; i++ {
		tt.Key(ui.Cmd, ui.KeyJ)
	}
	tt.Advance(2 * time.Second)
	if !app.answering.gate.chosen {
		t.Fatal("setup: the answer is not offered")
	}
	return app, tt, sent, app.TaskID, app.S.PendingDecision(app.TaskID).DecisionID
}

func breakAsk(app *App, id, task, q string, can bool) {
	def := "go"
	if !can {
		def = "hold"
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{protocol.NewEvent(9100, time.Now().UTC().Format(time.RFC3339), "default", "task:"+task,
		protocol.OriginSystem, protocol.KindDecision, protocol.Decision{DecisionID: id, TaskID: task, Question: q, GoLabel: "Delete it", DefaultOption: def, Reversible: can,
			DefaultAt: time.Now().UTC().Add(time.Hour).Format(time.RFC3339)})}})
}

func TestBreakNewQuestionOfTheSameTask(t *testing.T) {
	app, tt, sent, task, _ := breakAt(t)
	breakAsk(app, "dNEW", task, "Delete the live table?", false)
	tt.Frame()
	t.Logf("shown %q, new words drawn %v, run %q chosen %v", app.S.PendingDecision(task).DecisionID, hasText(tt, "Delete the live table?"), app.answering.id, app.answering.gate.chosen)
	tt.Key(0, ui.KeyEnter)
	tt.Advance(100 * time.Millisecond)
	if got := decidesOf(*sent); len(got) != 0 || app.S.Decisions["dNEW"].Pending != "" {
		t.Fatalf("Enter answered a question that had just come: %v, pending %q", got, app.S.Decisions["dNEW"].Pending)
	}
}

func TestBreakTheWordsChangeUnderTheKeyboard(t *testing.T) {
	app, tt, sent, task, id := breakAt(t)
	breakAsk(app, id, task, "Delete the live table?", true)
	tt.Frame()
	if q := app.S.Decisions[id].Question; q != "Delete the live table?" {
		t.Skipf("the store keeps the old words: %q", q)
	}
	t.Logf("new words drawn %v, run %q chosen %v, card has the keyboard %v", hasText(tt, "Delete the live table?"), app.answering.id, app.answering.gate.chosen, app.answering.card != nil)
	tt.Key(0, ui.KeyEnter)
	t.Logf("pending %q", app.S.Decisions[id].Pending)
	tt.Advance(undoAnswer + time.Second)
	if got := decidesOf(*sent); len(got) != 0 {
		t.Fatalf("Enter answered words that had just come: %v", got)
	}
}

func TestBreakOnlyTheQuestionChangesUnderTheKeyboard(t *testing.T) {
	app, tt, sent, _, id := breakAt(t)
	d := app.S.Decisions[id].Decision
	d.Question = "Delete the live table and everything that was in it?"
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{protocol.NewEvent(9101, time.Now().UTC().Format(time.RFC3339), "default", "task:"+d.TaskID,
		protocol.OriginSystem, protocol.KindDecision, d)}})
	tt.Frame()
	if !hasText(tt, "Delete the live table and everything") {
		t.Fatal("setup: the new words are not drawn")
	}
	tt.Key(0, ui.KeyEnter)
	tt.Advance(undoAnswer + time.Second)
	if got := decidesOf(*sent); len(got) != 0 {
		t.Fatalf("Enter answered words drawn one frame before: %v", got)
	}
}

func TestBreakTheDefaultComesInsideTheUndo(t *testing.T) {
	app, tt, sent, _, id := breakAt(t)
	app.S.Decisions[id].DefaultAt = tt.Now().Add(3 * time.Second).UTC().Format(time.RFC3339Nano)
	tt.Key(0, ui.KeyRight) // hold, against a default of go
	tt.Key(0, ui.KeyEnter)
	if app.S.Decisions[id].Pending != "hold" {
		t.Fatalf("setup: %q", app.S.Decisions[id].Pending)
	}
	tt.Advance(2900 * time.Millisecond)
	if got := decidesOf(*sent); !slices.Equal(got, []string{id + ":hold"}) {
		t.Fatalf("the default (go) is due now and the person's hold is still on this Mac: sent %v", got)
	}
}

func TestBreakTheNameLeftByAKeyTakesTheNextEsc(t *testing.T) {
	app, tt, sent := answersApp(t)
	app.OpenTask("t2")
	sbSettle(tt)
	app.naming, app.nameDraft = "t2", app.S.Task("t2").Name()
	sbSettle(tt)
	tt.Key(ui.Cmd, ui.KeyA)
	tt.Type("The demo")
	tt.Key(ui.Cmd, ui.KeyJ)
	sbSettle(tt)
	at := app.TaskID
	t.Logf("on %s, naming %q draft %q", at, app.naming, app.nameDraft)
	named := false
	for _, f := range *sent {
		if p, ok := f.(protocol.PastMarkReq); ok && p.Patch.Name != nil {
			named = true
		}
	}
	tt.Key(0, ui.KeyEscape)
	sbSettle(tt)
	if app.Route == RouteTask {
		t.Errorf("Esc on %s did nothing: it closed a field on another page", at)
	}
	if !named && app.nameDraft == "" {
		t.Error("the typed name is gone, never kept and never asked")
	}
}

func TestBreakCommandJUnderTheStepsSheet(t *testing.T) {
	app, tt, sent := answersApp(t)
	app.OpenTask("t2")
	sbSettle(tt)
	app.openRedoPick("t2")
	sbSettle(tt)
	if !app.past.redo.open {
		t.Skip("no sheet")
	}
	tt.Key(ui.Cmd, ui.KeyJ)
	tt.Advance(3 * time.Second)
	t.Logf("on %s, sheet %v, chosen %v", app.TaskID, app.past.redo.open, app.answering.gate.chosen)
	if app.past.redo.open && app.TaskID != "t2" {
		t.Errorf("⌘J moved to %s under the open sheet", app.TaskID)
	}
	tt.Key(0, ui.KeyEnter)
	tt.Advance(undoAnswer + time.Second)
	if got := decidesOf(*sent); len(got) != 0 && app.past.redo.open {
		t.Errorf("Enter answered a question under the sheet: %v", got)
	}
}

func TestBreakUndoAfterItWasSettledElsewhere(t *testing.T) {
	app, tt, sent, _, id := breakAt(t)
	tt.Key(0, ui.KeyEnter)
	tt.Frame()
	offered := func() bool { return slices.Contains(tt.Texts(), "Undo") }
	if !offered() {
		t.Fatalf("setup: no Undo: %q", tt.Texts())
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{protocol.NewEvent(9200, time.Now().UTC().Format(time.RFC3339), "default", "task:t1",
		protocol.OriginSystem, protocol.KindDecisionResolved, protocol.DecisionResolved{DecisionID: id, Option: "hold", By: "user"})}})
	tt.Advance(500 * time.Millisecond) // it leaves in a few frames
	if offered() {
		t.Errorf("Undo still offered for an answer that was never given: another device settled it: %q", tt.Texts())
	}
	tt.Advance(undoAnswer + time.Second)
	t.Logf("sent %v", decidesOf(*sent))
}

func TestBreakHiddenWindow(t *testing.T) {
	_, tt, sent, _, id := breakAt(t)
	tt.Key(0, ui.KeyEnter)
	tt.SetWindowHidden(true)
	tt.Advance(100 * time.Millisecond)
	if got := decidesOf(*sent); !slices.Equal(got, []string{id + ":go"}) {
		t.Fatalf("hidden: sent %v", got)
	}
}

func TestBreakSwitchingPartnerInsideTheUndo(t *testing.T) {
	app, tt, sent, _, id := breakAt(t)
	app.S.Partners = []protocol.PartnerInfo{{ID: protocol.DefaultPartner, Name: "Ducter", Look: "sand"}, {ID: "p_moss", Name: "Moss", Look: "moss"}}
	d := app.S.Decisions[id]
	tt.Key(0, ui.KeyEnter)
	if d.Pending != "go" {
		t.Fatalf("setup: %q", d.Pending)
	}
	app.SwitchPartner("p_moss")
	tt.Advance(undoAnswer + time.Second)
	if got := decidesOf(*sent); !slices.Equal(got, []string{id + ":go"}) {
		t.Fatalf("the answer never went and nothing says so: sent %v, still held %d, the card still reads as answered (%q)", got, len(app.answering.held), d.Pending)
	}
}

func TestBreakTheLinkDropsInsideTheUndo(t *testing.T) {
	app, tt, sent, _, id := breakAt(t)
	tt.Key(0, ui.KeyEnter)
	app.Status = client.Connecting
	tt.Advance(undoAnswer + time.Second)
	kept := 0
	for _, f := range app.outbox {
		if d, ok := f.(protocol.Decide); ok && d.DecisionID == id {
			kept++
		}
	}
	if kept != 1 || len(decidesOf(*sent)) != 0 {
		t.Fatalf("kept %d, sent %v", kept, decidesOf(*sent))
	}
}

func TestBreakEscClosesTheStepsSheetAlone(t *testing.T) {
	app, tt, _ := answersApp(t)
	app.OpenTask("t2")
	sbSettle(tt)
	app.openRedoPick("t2")
	sbSettle(tt)
	tt.Key(0, ui.KeyEscape)
	sbSettle(tt)
	if app.past.redo.open || app.Route != RouteTask {
		t.Fatalf("Esc over the sheet: open %v, %v", app.past.redo.open, app.Route)
	}
}

func TestBreakEscLeavesTheTaskWithSomethingOpen(t *testing.T) {
	for name, x := range map[string]struct {
		open func(app *App, task *store.Task, id string)
		is   func(app *App, id string) bool
	}{
		"the reply being typed":     {func(app *App, _ *store.Task, id string) { app.replyOpen[id] = true }, func(app *App, id string) bool { return app.replyOpen[id] }},
		"the times of Ask me later": {func(app *App, _ *store.Task, id string) { app.laterOpen[id] = true }, func(app *App, id string) bool { return app.laterOpen[id] }},
		"a waiting message being changed": {func(app *App, task *store.Task, _ string) {
			task.Card.Held = []protocol.HeldMsg{{ID: "h1", Text: "And the slides"}}
			app.heldEditing = &heldEdit{taskID: task.ID, id: "h1", text: "And the slides, please"}
		}, func(app *App, _ string) bool { return app.heldEditing != nil }},
	} {
		t.Run(name, func(t *testing.T) {
			app, tt, _ := answersApp(t)
			app.OpenTask("t1")
			sbSettle(tt)
			id := app.S.PendingDecision("t1").DecisionID
			x.open(app, app.S.Task("t1"), id)
			sbSettle(tt)
			if !x.is(app, id) || app.Route != RouteTask {
				t.Fatal("setup")
			}
			tt.Key(0, ui.KeyEscape)
			if app.Route != RouteTask || x.is(app, id) {
				t.Errorf("Esc: on the task %v, still open %v", app.Route == RouteTask, x.is(app, id))
			}
		})
	}
}
