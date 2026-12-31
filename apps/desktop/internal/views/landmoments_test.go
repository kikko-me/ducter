package views

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// landFinish sends the board again with one thing done and in the garden.
func landFinish(app *App, id string) {
	b, _ := json.Marshal(app.S.OnHand)
	var oh protocol.OnHand
	_ = json.Unmarshal(b, &oh)
	for i := range oh.Things.List {
		if oh.Things.List[i].ID == id {
			oh.Things.List[i].State = "done"
		}
	}
	seats := []protocol.LandSeat{}
	for _, s := range oh.Land.Seats {
		if s.ID != id {
			seats = append(seats, s)
			continue
		}
		oh.Land.Garden = append(oh.Land.Garden, protocol.LandBed{ID: id, Look: s.Look})
	}
	oh.Land.Seats = seats
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
}

func settleLand(tt *ui.Tester) {
	for range 10 {
		tt.Advance(700 * time.Millisecond)
		tt.Frame()
	}
}

// What finishes is carried to the garden and said once; a second one waits for
// the first, and then is said.
func TestLandCarriesWhatIsDone(t *testing.T) {
	app, tt, _ := landApp(t, true, true)
	app.Local.SetBoardLand(true)
	settleLand(tt)
	landFinish(app, "b")
	tt.Frame()
	tt.Frame()
	if m := app.land.m; m.play == nil || m.play.kind != "done" || m.play.id != "b" {
		t.Fatalf("nothing is carried: %+v", m.play)
	}
	if got := strings.Join(tt.Announcements(), "|"); !strings.Contains(got, "Pour the wax") {
		t.Errorf("said %q", got)
	}
	landFinish(app, "c")
	tt.Frame()
	if len(app.land.m.rest) != 1 || app.land.m.play.id != "b" {
		t.Errorf("the second did not wait: %+v", app.land.m.rest)
	}
	settleLand(tt)
	if app.land.m.play != nil || len(app.land.m.rest) != 0 {
		t.Error("it never ended")
	}
	if got := strings.Join(tt.Announcements(), "|"); !strings.Contains(got, "Post a letter") {
		t.Errorf("the second was never said: %q", got)
	}
}

// Under reduced motion nothing is carried, and it is still said.
func TestLandStillSays(t *testing.T) {
	app, _, _ := landApp(t, true, true)
	tt := ui.NewTesterWith(app.View, 1300, 860, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	app.Local.SetBoardLand(true)
	settleLand(tt)
	landFinish(app, "b")
	tt.Frame()
	tt.Frame()
	if app.land.m.play != nil {
		t.Error("it moves under reduced motion")
	}
	if got := strings.Join(tt.Announcements(), "|"); !strings.Contains(got, "Pour the wax") {
		t.Errorf("said %q", got)
	}
}

func TestLandHappened(t *testing.T) {
	was := map[string]string{"a": "working", "b": "working", "k": "working"}
	got := landHappened(was, []protocol.ThingView{{ID: "a", State: "done"}, {ID: "b", State: "working"}, {ID: "k", State: "done", Auto: "k"}, {ID: "n", State: "working"}})
	if len(got) != 2 || got[0].kind != "done" || got[1].kind != "come" {
		t.Errorf("%+v", got)
	}
}

// What is kept of the last look is ids and states: never a name.
func TestLandKeepsNoNames(t *testing.T) {
	b, err := json.Marshal(landSeen{Seen: landLooks([]protocol.ThingView{{ID: "a", Name: "Pour the wax", State: "needs_you"}})})
	if err != nil || strings.Contains(string(b), "wax") || !strings.Contains(string(b), "needs_you") {
		t.Errorf("%s %v", b, err)
	}
}
