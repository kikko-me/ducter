package views

// D1276: Enter never answers a question that has just come: held, doubled, or not in sight. ⌘. pauses and
// Esc only goes back; a task's menus say the same things wherever they open.

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

func TestAskGate(t *testing.T) {
	q := "把它合并进主分支？"
	t0 := time.Unix(1000, 0)
	at := func(ms int) time.Time { return t0.Add(time.Duration(ms) * time.Millisecond) }
	for words, want := range map[string]time.Duration{"好？": settleMin, strings.Repeat("字", 25): time.Second, strings.Repeat("字", 400): settleMax} {
		if got := settleFor(words); got != want {
			t.Errorf("%d runes settle in %v, want %v", len([]rune(words)), got, want)
		}
	}
	var g askGate
	g.arrive(q, true, at(0))
	if g.due(false, at(699)) {
		t.Error("due before its moment")
	}
	g.unseen(at(600)) // scrolled away: the moment starts again
	if g.due(false, at(1200)) || !g.due(false, at(1300)) || g.press(false, at(1400)) {
		t.Error("the moment does not start again when the question comes into view")
	}
	// Doubled: the second press lands on the next question's card.
	g.arrive(q, true, at(900))
	if !g.press(false, at(1300)) || g.due(false, at(1700)) || !g.due(false, at(2000)) {
		t.Error("a doubled Enter")
	}
	// Held: nothing, for as long as it is down.
	g.arrive(q, true, at(900))
	for ms := 930; ms < 6000; ms += 30 {
		if !g.press(true, at(ms)) || g.due(true, at(ms)) {
			t.Fatal("a held Enter")
		}
	}
	if !g.due(false, at(6001)) {
		t.Error("let go, and the answer is not offered")
	}
	// One that can't be taken back.
	g.arrive(q, false, at(0))
	if g.due(false, at(60_000)) || !g.press(false, at(60_000)) {
		t.Error("one that can't be taken back is offered")
	}
}

// answersApp is two questions that can be taken back and one that can't, each on its own task.
func answersApp(t *testing.T) (*App, *ui.Tester, *[]any) {
	app, sent := focusApp(t, i18n.EN)
	now := time.Now().UTC()
	oh := *app.S.OnHand
	oh.Tasks = slices.Clone(oh.Tasks)
	for i := range oh.Tasks {
		switch oh.Tasks[i].TaskID {
		case "t1", "p1", "f1":
			oh.Tasks[i].Attention = protocol.NeedsYou
		case "t2":
			oh.Tasks[i].Attention = protocol.Working
		}
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	ask := func(seq int64, id, task, q string, can bool) protocol.LogEvent {
		def := "go"
		if !can {
			def = "hold"
		}
		return protocol.NewEvent(seq, now.Format(time.RFC3339), "default", "task:"+task, protocol.OriginSystem, protocol.KindDecision,
			protocol.Decision{DecisionID: id, TaskID: task, Question: q, GoLabel: "Keep it", DefaultOption: def, Reversible: can,
				DefaultAt: now.Add(time.Hour).Format(time.RFC3339)})
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		ask(9001, "d1", "t1", "Keep the old opening for now?", true),
		ask(9002, "d2", "p1", "Keep the longer title?", true),
		ask(9003, "d3", "f1", "Send it to the printer?", false),
	}})
	app.S.Welcomed, app.Status = true, client.Connected
	app.Route = RouteOnHand
	tt := focusTester(app, 1400)
	app.Now = tt.Now
	return app, tt, sent
}

func decidesOf(sent []any) (out []string) {
	for _, f := range sent {
		if d, ok := f.(protocol.Decide); ok {
			out = append(out, d.DecisionID+":"+d.Option)
		}
	}
	return out
}

func TestAHeldEnterAnswersOne(t *testing.T) {
	app, tt, sent := answersApp(t)
	next := func(want string) {
		t.Helper()
		if app.TaskID != want {
			t.Fatalf("on %s, want %s", app.TaskID, want)
		}
	}
	stops := app.needStops(app.S.Board())
	if len(stops) != 3 {
		t.Fatalf("%d stops", len(stops))
	}
	// To the first that can be taken back.
	tt.Key(ui.Cmd, ui.KeyJ)
	for i := 0; i < 3 && app.TaskID == "f1"; i++ {
		tt.Key(ui.Cmd, ui.KeyJ)
	}
	first := app.TaskID
	d := app.S.PendingDecision(first).DecisionID
	tt.Advance(100 * time.Millisecond)
	if app.answering.gate.chosen {
		t.Fatal("the answer is offered before its moment")
	}
	tt.Key(0, ui.KeyEnter) // on the card: nothing
	if len(decidesOf(*sent)) != 0 || app.S.Decisions[d].Pending != "" {
		t.Fatal("Enter answered a question that had just come")
	}
	tt.Advance(2 * time.Second)
	if !app.answering.gate.chosen {
		r := &app.answering
		t.Fatalf("the answer is never offered: %+v on %q", r.gate, r.id)
	}
	// Held down for four seconds.
	tt.KeyDown(ui.KeyEnter)
	for range 120 {
		tt.Advance(30 * time.Millisecond)
		tt.KeyRepeat(0, ui.KeyEnter)
	}
	n := 0
	for _, x := range app.S.Decisions {
		if x.Pending != "" {
			n++
		}
	}
	if n != 1 || app.S.Decisions[d].Pending != "go" {
		t.Fatalf("a held Enter answered %d", n)
	}
	if app.TaskID == first {
		t.Fatal("it did not go on to the next")
	}
	if app.answering.gate.chosen {
		t.Error("the next answer is offered while the key is down")
	}
	tt.KeyUp(ui.KeyEnter)
	// Undo: the question stands again, and nothing was sent.
	if len(decidesOf(*sent)) != 0 {
		t.Fatalf("sent %v while it can be taken back", decidesOf(*sent))
	}
	if err := tt.Click("Undo"); err != nil {
		t.Fatal(err)
	}
	tt.Advance(50 * time.Millisecond)
	next(first)
	if app.S.Decisions[d].Pending != "" {
		t.Fatal("Undo left it answered")
	}
	// Again, and left alone: it goes once.
	tt.Advance(2 * time.Second)
	tt.Key(0, ui.KeyEnter)
	tt.Advance(undoAnswer + time.Second)
	if got := decidesOf(*sent); !slices.Equal(got, []string{d + ":go"}) {
		t.Fatalf("sent %v", got)
	}
}

func TestOneThatCantBeTakenBackIsChosenFirst(t *testing.T) {
	app, tt, sent := answersApp(t)
	for range 4 {
		if tt.Key(ui.Cmd, ui.KeyJ); app.TaskID == "f1" {
			break
		}
	}
	tt.Advance(5 * time.Second)
	tt.Key(0, ui.KeyEnter)
	if app.S.Decisions["d3"].Pending != "" || !hasText(tt, "choose an answer") {
		t.Fatal("Enter alone answered one that can't be taken back, or nothing says how")
	}
	tt.Key(0, ui.KeyRight)
	tt.Key(0, ui.KeyEnter)
	if got := decidesOf(*sent); !slices.Equal(got, []string{"d3:go"}) {
		t.Fatalf("sent %v", got)
	}
}

func TestQuittingSendsWhatWaits(t *testing.T) {
	app, _, sent := answersApp(t)
	app.decideHeld(app.S.Decisions["d1"], "hold")
	app.SendHeldAnswers()
	if got := decidesOf(*sent); !slices.Equal(got, []string{"d1:hold"}) {
		t.Fatalf("sent %v", got)
	}
}

func TestEscGoesBackAndCommandPeriodPauses(t *testing.T) {
	app, tt, sent := answersApp(t)
	acts := func() (out []string) {
		for _, f := range *sent {
			if a, ok := f.(protocol.TaskAction); ok {
				out = append(out, a.TaskID+":"+a.Action)
			}
		}
		return out
	}
	app.OpenTask("t2") // at work
	sbSettle(tt)
	tt.Key(0, ui.KeyEscape)
	sbSettle(tt)
	if app.Route != RouteOnHand || len(acts()) != 0 {
		t.Fatalf("Esc on a task at work: %v, sent %v", app.Route, acts())
	}
	app.OpenTask("t2")
	sbSettle(tt)
	tt.Key(ui.Cmd, ui.KeyPeriod)
	if got := acts(); !slices.Equal(got, []string{"t2:interrupt"}) {
		t.Fatalf("⌘. sent %v", got)
	}
}

// The menus, pressed for real: pause, a new task from a step, and the name, from the sidebar's row and the ⋯.
func TestTheMenusSayTheSame(t *testing.T) {
	app, sent := focusApp(t, i18n.EN)
	app.S.Welcomed = true
	tt := focusTester(app, 1400)
	app.OpenTask("f1")
	sbSettle(tt)
	name := app.S.Task("f1").Name()
	if err := tt.Click("More for “" + name + "”"); err != nil {
		t.Fatal(err)
	}
	row := tt.Menu()
	tt.CloseMenu()
	if err := tt.Click(app.L.T("task.more")); err != nil {
		t.Fatalf("%v: %v %q", err, app.Route, tt.Texts())
	}
	head := tt.Menu()
	t.Logf("row  %q\nhead %q", row, head)
	for _, w := range []string{"Pause", "New task from a step…", app.L.T("sidebar.task.rename")} {
		if !slices.Contains(row, w) || !slices.Contains(head, w) {
			t.Errorf("%q is not in both menus", w)
		}
	}
	if err := tt.ChooseMenuItem("New task from a step…"); err != nil {
		t.Fatal(err)
	}
	sbSettle(tt)
	if !app.past.redo.open || app.Route != RouteTask {
		t.Fatal("no sheet of steps over the task")
	}
	if app.S.Past.Steps == nil {
		app.S.Past.Steps = map[string]*protocol.PastStepsFrame{}
	}
	app.S.Past.Steps["f1"] = &protocol.PastStepsFrame{TaskID: "f1", Repo: true, Steps: []protocol.PastStep{
		{N: 1, Who: "you", Text: "Prepare the live demo"}, {N: 2, Who: "you", Text: "Show a recording for the main part"}}}
	sbSettle(tt)
	if err := tt.Click("Show a recording for the main part"); err != nil { // the newest is first
		t.Fatal(err)
	}
	sbSettle(tt)
	if !hasText(tt, "New task from step 2") {
		t.Fatalf("the step's sheet: %q", tt.Texts())
	}
	if err := tt.Click("Start"); err != nil {
		t.Fatal(err)
	}
	var fork *protocol.PastFork
	for _, f := range *sent {
		if p, ok := f.(protocol.PastFork); ok {
			fork = &p
		}
	}
	if fork == nil || fork.TaskID != "f1" || fork.Step != 2 {
		t.Fatalf("sent %+v", fork)
	}
	app.past.redo.open = false
	sbSettle(tt)
	// The name, typed under the head.
	if err := tt.Click(app.L.T("task.more")); err != nil {
		t.Fatal(err)
	}
	if err := tt.ChooseMenuItem(app.L.T("sidebar.task.rename")); err != nil {
		t.Fatal(err)
	}
	sbSettle(tt)
	tt.Key(0, ui.KeyEscape) // leaves the name as it was, and the person where they are
	sbSettle(tt)
	if app.naming != "" || app.Route != RouteTask {
		t.Fatalf("Esc in the name: still open %q, %v", app.naming, app.Route)
	}
	if err := tt.Click(app.L.T("task.more")); err != nil {
		t.Fatal(err)
	}
	if err := tt.ChooseMenuItem(app.L.T("sidebar.task.rename")); err != nil {
		t.Fatal(err)
	}
	sbSettle(tt)
	tt.Key(ui.Cmd, ui.KeyA)
	tt.Type("The demo")
	tt.Key(0, ui.KeyEnter)
	named := ""
	for _, f := range *sent {
		if p, ok := f.(protocol.PastMarkReq); ok && p.Patch.Name != nil {
			named = p.TaskID + ":" + *p.Patch.Name
		}
	}
	if named != "f1:The demo" || app.naming != "" {
		t.Fatalf("named %q, still open %q", named, app.naming)
	}
}
