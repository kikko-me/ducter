package views

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// landOpen is a map that stands, and a press on a house by its name.
func landOpen(t *testing.T) (*App, *ui.Tester, func(name string)) {
	t.Helper()
	seeded(t, landStatic)
	app, tt, _ := landApp(t, true, true)
	app.laterBy = func(work, done func()) { work(); done() }
	app.Local.SetBoardLand(true)
	tt.Advance(time.Second)
	tt.Frame()
	return app, tt, func(name string) {
		t.Helper()
		x, ok := tt.AccessByRole(ui.RoleButton, name)
		if !ok {
			t.Fatalf("no house %q in %q", name, spots(tt))
		}
		tt.ClickAt(x.Bounds.X+x.Bounds.W/2, x.Bounds.Y+x.Bounds.H/2)
		tt.Advance(time.Second)
		tt.Frame()
	}
}

// D1297: a house opens its task over the map, and every way back leads to the map as it was.
func TestTaskOverTheMap(t *testing.T) {
	app, tt, press := landOpen(t)
	wax := "Pour the wax, " + app.L.T("land.st.working")
	settle := func() {
		for range 3 { // it sets off in one frame and is there in a later one
			tt.Advance(500 * time.Millisecond)
			tt.Frame()
		}
	}
	back := func(how string) {
		t.Helper()
		settle()
		if app.Route != RouteOnHand || app.land.task.id != "" || app.land.aside != 0 {
			t.Fatalf("%s: route %v, holds %q, aside %v", how, app.Route, app.land.task.id, app.land.aside)
		}
	}
	over := func(id string) {
		t.Helper()
		if !app.landOver() || app.TaskID != id || app.land.task.id != id || app.level() != RouteOnHand || app.land.open != id {
			t.Fatalf("over %v, task %q, panel %q, house %q", app.landOver(), app.TaskID, app.land.task.id, app.land.open)
		}
	}
	press(wax)
	over("b")
	tt.Key(0, ui.KeyEscape)
	back("Escape")
	press(wax)
	press(wax)
	back("the same house")
	press(wax)
	tt.ClickAt(app.winW-app.landWide()+4, app.winH-4)
	back("the ground")
	press(wax)
	if err := tt.Click(app.L.T("land.task.back")); err != nil {
		t.Fatal(err)
	}
	back("the cross")
	press(wax)
	app.Back()
	back("Back")
	// What is empty in the panel isn't the ground.
	press(wax)
	at := panelRect(app.landWide(), app.winH-ChromeH)
	tt.ClickAt(app.winW-app.landWide()+at.X+at.W/2, ChromeH+at.Y+at.H*0.6)
	settle()
	over("b")
	// Another house changes what it holds, and is no step further.
	app.OpenTask("c")
	settle()
	over("c")
	app.Back()
	back("Back from the second")
}

func TestTaskOverTheMapToThePage(t *testing.T) {
	app, tt, press := landOpen(t)
	press("Pour the wax, " + app.L.T("land.st.working"))
	aside := app.land.aside
	app.taskDrafts["b"] = "half a sentence"
	if err := tt.Click(app.L.T("land.task.page")); err != nil {
		t.Fatal(err)
	}
	tt.Advance(time.Second)
	tt.Frame()
	if app.Route != RouteTask || app.landOver() || !app.land.task.page {
		t.Fatal("not the page")
	}
	if err := tt.Click(app.L.T("land.task.back")); err != nil {
		t.Fatal(err)
	}
	tt.Advance(time.Second)
	tt.Frame()
	if !app.landOver() || app.land.aside != aside || app.taskDrafts["b"] != "half a sentence" {
		t.Fatalf("over %v, aside %v, was %v, draft %q", app.landOver(), app.land.aside, aside, app.taskDrafts["b"])
	}
	// From the conversation it is today's page, and the list knows no panel.
	app.Route = RouteConversation
	tt.Frame()
	app.OpenTask("b")
	tt.Frame()
	if app.landOver() || app.land.task.page {
		t.Error("over the map from the conversation")
	}
	app.Route = RouteOnHand
	app.Local.SetBoardLand(false)
	tt.Frame()
	app.OpenTask("b")
	tt.Frame()
	if app.landOver() {
		t.Error("over the map from the list")
	}
}

// D1310: a home sends what stands on the map only to who shows it. The way back from the page works with a real one,
// however long the page was open, and however the map has gone meanwhile.
func TestBackToTheMapFromAHomeThatTells(t *testing.T) {
	app, tt, press := landOpen(t)
	whole := *app.S.OnHand
	told := true
	send := app.Send
	app.Send = func(f any) error {
		if x, ok := f.(protocol.LandShow); ok {
			told = x.On
		}
		return send(f)
	}
	board := func(land bool) {
		oh := whole
		if !land {
			oh.Land = nil
		}
		app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	}
	settle := func() {
		for range 6 {
			tt.Advance(300 * time.Millisecond)
			tt.Frame()
			board(told)
		}
	}
	page := func() {
		t.Helper()
		press("Pour the wax, " + app.L.T("land.st.working"))
		if err := tt.Click(app.L.T("land.task.page")); err != nil {
			t.Fatal(err)
		}
		settle()
		if !app.land.task.page {
			t.Fatal("not the page")
		}
	}
	back := app.L.T("land.task.back")
	page()
	if err := tt.Click(back); err != nil {
		t.Fatal(err)
	}
	settle()
	if !app.landOver() {
		t.Fatalf("the press did nothing: route %v, page %v", app.Route, app.land.task.page)
	}
	app.Up()
	settle()
	// The line just came back and the map hasn't: the press still leads to it.
	page()
	board(false)
	if err := tt.Click(back); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if app.Route != RouteOnHand || app.land.task.page {
		t.Fatalf("the press did nothing without the map: route %v, page %v", app.Route, app.land.task.page)
	}
	settle()
	if app.land.scene == nil || !app.landShown() {
		t.Fatal("the map didn't come")
	}
	// Away from it the home goes on telling; the list, once chosen, ends that.
	app.Route = RouteConversation
	settle()
	if !told || app.S.OnHand.Land == nil {
		t.Error("the map isn't kept ready on another page")
	}
	app.Route = RouteOnHand
	app.Local.SetBoardLand(false)
	settle()
	if told {
		t.Error("the list is shown, and the home still tells of the map")
	}
}

// A work with a list has no room in the panel: its house opens the page at once, and one press leads back out.
func TestListPageFromTheMapGoesStraightBack(t *testing.T) {
	app, tt, press := landOpen(t)
	tt.SetSize(1500, 900)
	oh := *app.S.OnHand
	oh.Tasks = []protocol.TaskCard{{TaskID: "b", Title: "Pour the wax", Attention: "working", List: &protocol.TaskListLine{Done: 2, Left: 5, Begun: 1}}}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	settle := func() {
		for range 6 {
			tt.Advance(300 * time.Millisecond)
			tt.Frame()
		}
	}
	settle()
	press("Pour the wax, " + app.L.T("land.st.working"))
	settle()
	if app.landOver() || !app.land.task.page {
		t.Fatal("not the page")
	}
	if err := tt.Click(app.L.T("land.task.back")); err != nil {
		t.Fatal(err)
	}
	settle()
	if app.Route != RouteOnHand || app.land.task.page || app.land.task.id != "" {
		t.Fatalf("route %v, page %v, panel %q", app.Route, app.land.task.page, app.land.task.id)
	}
}

// What happens around an open panel: the task asks, the window changes, a drag, words half written.
func TestTaskOverTheMapStands(t *testing.T) {
	app, tt, press := landOpen(t)
	wax := "Pour the wax, " + app.L.T("land.st.working")
	settle := func() {
		for range 3 {
			tt.Advance(500 * time.Millisecond)
			tt.Frame()
		}
	}
	press(wax)
	box, ok := tt.AccessByRole(ui.RoleTextField, app.L.T("composer.task"))
	if !ok {
		t.Fatal("no composer in the panel")
	}
	tt.ClickAt(box.Bounds.X+20, box.Bounds.Y+box.Bounds.H/2)
	tt.Frame()
	tt.Type("half a sentence")
	settle()
	if app.taskDrafts["b"] != "half a sentence" {
		t.Fatalf("the composer of the panel doesn't take the keys: %q", app.taskDrafts["b"])
	}
	// It asks: nothing that is being written or looked at moves.
	oh := *app.S.OnHand
	things := *oh.Things
	things.List = append([]protocol.ThingView(nil), things.List...)
	things.List[1].State, things.List[1].Asks = "needs_you", []protocol.ThingAsk{{TaskID: "b", Short: "Which mould?"}}
	oh.Things = &things
	aside := app.land.aside
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	settle()
	if !app.landOver() || app.land.aside != aside || app.taskDrafts["b"] != "half a sentence" {
		t.Fatalf("an ask moved it: over %v, aside %v was %v, draft %q", app.landOver(), app.land.aside, aside, app.taskDrafts["b"])
	}
	// A drag on the ground doesn't close it.
	x, y := app.winW-app.landWide()+6, app.winH-120
	tt.Press(x, y)
	tt.Frame()
	tt.Move(x, y-60)
	tt.Frame()
	tt.Release(x, y-60)
	settle()
	if !app.landOver() {
		t.Fatal("a drag closed it")
	}
	// A narrow window gives the panel all of its width.
	tt.SetSize(660, 860)
	settle()
	if at := panelRect(app.landWide(), app.winH-ChromeH); !app.landOver() || at.X != panelEdge || at.W != app.landWide()-2*panelEdge {
		t.Fatalf("narrow: %+v in %v", at, app.landWide())
	}
	tt.SetSize(1300, 860)
	settle()
	tt.Key(0, ui.KeyEscape)
	settle()
	if app.Route != RouteOnHand || app.taskDrafts["b"] != "half a sentence" {
		t.Fatalf("closed: route %v, draft %q", app.Route, app.taskDrafts["b"])
	}
	// The list instead of the map: no panel without a map.
	app.OpenTask("c")
	settle()
	if err := tt.Click(app.L.T("land.list")); err != nil {
		t.Fatal(err)
	}
	settle()
	if app.Route != RouteOnHand || app.Local.BoardLand() || app.land.task.id != "" {
		t.Error("the list isn't shown by itself")
	}
}

// The panel is called what its house is called, and opens the part of the work that is as the house says.
func TestTaskOverTheMapAgrees(t *testing.T) {
	app, tt, press := landOpen(t)
	for id, x := range map[string]protocol.TaskCard{
		"b":  {TaskID: "b", Title: "Pour the wax into the moulds on the second shelf", Attention: protocol.Done, Truth: &protocol.TaskTruth{State: protocol.TruthDone}},
		"b2": {TaskID: "b2", Title: "Trim the wicks", Attention: protocol.Working, Truth: &protocol.TaskTruth{State: protocol.TruthWorking}},
	} {
		app.S.Tasks[id] = &store.Task{ID: id, Card: &x}
	}
	oh := *app.S.OnHand
	things := *oh.Things
	things.List = append([]protocol.ThingView(nil), things.List...)
	things.List[1].Tasks = []string{"b", "b2"}
	oh.Things = &things
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	if got := app.thingTask(&things.List[1]); got != "b2" {
		t.Errorf("under way, its own task done: a press opens %q", got)
	}
	things.List[1].Checking = true
	if got := app.thingTask(&things.List[1]); got != "b" {
		t.Errorf("only checked any more: a press opens %q", got)
	}
	tt.Advance(time.Second)
	tt.Frame()
	press("Pour the wax, " + app.L.T("land.st.checking"))
	if x, ok := tt.AccessByRole(ui.RoleRegion, "Pour the wax"); !ok || app.TaskID != "b" {
		t.Errorf("task %q, panel %+v", app.TaskID, x)
	}
}

// Find over an open panel: Escape closes the box, then the panel; what is picked takes the panel over.
func TestTaskOverTheMapFind(t *testing.T) {
	app, tt, press := landOpen(t)
	step := func() {
		for range 3 {
			tt.Advance(500 * time.Millisecond)
			tt.Frame()
		}
	}
	press("Pour the wax, " + app.L.T("land.st.working"))
	app.OpenSwitcher()
	step()
	tt.Key(0, ui.KeyEscape)
	step()
	if app.oh.sw || !app.landOver() || app.TaskID != "b" {
		t.Fatalf("the first Escape: box %v, over %v", app.oh.sw, app.landOver())
	}
	for _, id := range []string{"c", "elsewhere"} { // one on the map, one that stands nowhere on it
		app.OpenSwitcher()
		step()
		app.palClose()
		app.OpenTask(id)
		step()
		if !app.landOver() || app.land.task.id != id {
			t.Fatalf("%s picked: over %v, holds %q", id, app.landOver(), app.land.task.id)
		}
		if on := app.land.open; on != map[string]string{"c": "c"}[id] {
			t.Errorf("%s picked: the house %q is marked", id, on)
		}
	}
	tt.Key(0, ui.KeyEscape)
	step()
	if app.Route != RouteOnHand || app.land.aside != 0 {
		t.Errorf("then Escape: route %v, aside %v", app.Route, app.land.aside)
	}
}

// The question's card is the window's: gone while a task is open, and back only where it stands, once paper and map are still.
func TestTaskOverTheMapCardWaits(t *testing.T) {
	app, tt, press := landOpen(t)
	for range 4 { // until the card is measured
		tt.Advance(100 * time.Millisecond)
		tt.Frame()
	}
	card := func() (ui.Rect, bool) {
		x, ok := tt.AccessByRole(ui.RoleButton, app.L.T("land.open")+", Pick a wick")
		return x.Bounds, ok
	}
	stands, ok := card()
	if !ok {
		t.Fatalf("no card in %q", spots(tt))
	}
	press("Pour the wax, " + app.L.T("land.st.working"))
	if _, ok := card(); ok {
		t.Fatal("the card stands beside an open task")
	}
	tt.Key(0, ui.KeyEscape)
	came := 0
	for ms := 16; ms < 1000; ms += 16 {
		tt.Advance(16 * time.Millisecond)
		tt.Frame()
		at, ok := card()
		if !ok {
			continue
		}
		if came == 0 {
			came = ms
			if app.land.task.id != "" || app.land.aside != 0 {
				t.Errorf("%d ms: back while the paper is %q and the map %v aside", ms, app.land.task.id, app.land.aside)
			}
			// Pressed while it comes: nothing.
			tt.ClickAt(at.X+at.W/2, at.Y+at.H/2)
			if app.Route != RouteOnHand {
				t.Error("it answered a press before it was there")
			}
		}
		if at != stands {
			t.Errorf("%d ms: at %+v, stands at %+v", ms, at, stands)
		}
	}
	if came == 0 {
		t.Error("it never came back")
	}
}

// What a Go does is never cut (D1292), and the panel is narrower than the window: words that don't fit its button stand over it.
func TestTaskOverTheMapGoFits(t *testing.T) {
	app, tt, press := landOpen(t)
	tt.SetSize(1000, 800) // the panel at its narrowest
	tt.Advance(time.Second)
	tt.Frame()
	goal := "Send the 214 letters first, then publish the page tonight at 11"
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		protocol.NewEvent(900, time.Now().UTC().Format(time.RFC3339), "default", "channel", protocol.OriginSystem, protocol.KindDecision, protocol.Decision{DecisionID: "d_go", TaskID: "b", Question: "Publish it now?", GoLabel: goal, DefaultOption: "hold"}),
	}})
	press("Pour the wax, " + app.L.T("land.st.working"))
	for range 4 {
		tt.Advance(300 * time.Millisecond)
		tt.Frame()
	}
	if !app.landOver() {
		t.Fatalf("no panel in %q", spots(tt))
	}
	// Too long for one line there: it is said whole over a plain Go, never squeezed into the button.
	if _, ok := tt.AccessByRole(ui.RoleButton, goal+", Publish it now?"); ok || !hasText(tt, app.L.T("ask.rest.does", goal)) {
		t.Fatalf("its words squeezed into the button (%v) in %q", ok, spots(tt))
	}
	if x, ok := tt.AccessByRole(ui.RoleButton, app.L.T("decision.go")+", Publish it now?"); !ok || x.Bounds.X+x.Bounds.W > app.winW-8 {
		t.Fatalf("its Go: %v, %v", ok, x.Bounds)
	}
}
