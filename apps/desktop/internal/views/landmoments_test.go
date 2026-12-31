package views

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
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

// The question that is up stays when another comes, and goes on to the next when it is gone.
func TestLandQuestionStays(t *testing.T) {
	app, tt, _ := landApp(t, true, true)
	app.Local.SetBoardLand(true)
	settleLand(tt)
	oh := *app.S.OnHand
	list := []protocol.ThingView{}
	for _, x := range oh.Things.List {
		if x.ID == "b" || x.ID == "c" {
			x.State, x.Asks = "needs_you", []protocol.ThingAsk{{TaskID: x.ID, Short: "Which one, " + x.ID + "?"}}
		}
		list = append(list, x)
	}
	slices.Reverse(list)
	oh.Things = &protocol.Things{List: list}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	settleLand(tt)
	if !hasText(tt, "Cotton or wood?") {
		t.Fatal("the question that was up made way for one that came")
	}
	oh.Things = &protocol.Things{List: slices.Clone(list)}
	for i := range oh.Things.List {
		if oh.Things.List[i].ID == "a" {
			oh.Things.List[i].State, oh.Things.List[i].Asks = "working", nil
		}
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	settleLand(tt)
	if hasText(tt, "Cotton or wood?") || !hasText(tt, "Which one, c?") {
		t.Error("the next one didn't come up")
	}
}

// The land is never empty while the sky turns, holds one sky once it has, and stays in the old one when the theme turns back.
func TestLandDusk(t *testing.T) {
	app, tt, _ := landApp(t, true, true)
	app.Now = tt.Now
	app.Local.SetBoardLand(true)
	settleLand(tt)
	turn := func(dark bool) {
		if app.T = theme.Pebble(); dark {
			app.T = theme.PebbleDark()
		}
		tt.Frame()
	}
	full := app.land.art.bytes
	turn(true)
	seen := false
	for n := 0; n < 400 && app.land.art.env != "night"; n++ {
		if len(app.land.art.pics) == 0 || !app.landShown() || hasText(tt, app.L.T("land.show")) {
			t.Fatal("the land was empty")
		}
		seen = seen || app.land.next != nil
		tt.Advance(20 * time.Millisecond)
		tt.Frame()
		time.Sleep(5 * time.Millisecond)
	}
	if app.land.art.env != "night" || !seen {
		t.Fatalf("env %q, a second sky was ready behind the first: %v", app.land.art.env, seen)
	}
	settleLand(tt)
	if app.land.next != nil || app.land.art.bytes > full*3/2 {
		t.Errorf("two skies are kept: %d bytes after %d", app.land.art.bytes, full)
	}
	turn(false)
	turn(true)
	settleLand(tt)
	if app.land.art.env != "night" || app.land.next != nil {
		t.Error("the theme turned back, and the sky went anyway")
	}
}

// Dragging the window's edge: the land follows at every width, and what is kept for each stays small.
func TestLandDrag(t *testing.T) {
	app, tt, _ := landApp(t, true, true)
	app.Local.SetBoardLand(true)
	settleLand(tt)
	for w := 1300; w >= 760; w -= 7 {
		tt.SetSize(w, 860)
		tt.Frame()
		if !hasText(tt, "Cotton or wood?") || app.land.scene == nil {
			t.Fatalf("no land at %d", w)
		}
	}
	tt.Frame()
	if app.land.w != 761 {
		t.Errorf("fitted to %.0f, the pane is 761", app.land.w)
	}
	if len(app.land.kept) > 8 {
		t.Errorf("%d sizes are kept", len(app.land.kept))
	}
}

// Near a place who is at work there hops once, and then nothing is drawn.
func TestLandHello(t *testing.T) {
	for _, still := range []bool{false, true} {
		app, _, _ := landApp(t, true, true)
		tt := ui.NewTesterWith(app.View, 1300, 860, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: still}})
		app.Now = tt.Now
		app.Local.SetBoardLand(true)
		settleLand(tt)
		at, ok := tt.AccessByRole(ui.RoleButton, app.L.T("land.near", "lantern"))
		if !ok {
			t.Fatal("no way near")
		}
		tt.ClickAt(at.Bounds.X+at.Bounds.W/2, at.Bounds.Y+at.Bounds.H/2)
		hopped := map[int]bool{}
		for range 120 {
			tt.Advance(20 * time.Millisecond)
			got, _ := app.land.hello(tt.Now(), still)
			for i := range got {
				hopped[i] = true
			}
		}
		if want := map[bool]int{false: 2, true: 0}[still]; len(hopped) != want {
			t.Errorf("reduced motion %v: %d hopped, want %d", still, len(hopped), want)
		}
		n := app.land.paints
		tt.Advance(10 * time.Second)
		if app.land.paints != n || tt.FramePending() {
			t.Errorf("reduced motion %v: it is drawn on", still)
		}
	}
}
