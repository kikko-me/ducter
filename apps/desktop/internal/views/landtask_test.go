package views

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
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
			t.Fatalf("no house %q", name)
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
