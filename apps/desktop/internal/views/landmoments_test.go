package views

import (
	"encoding/json"
	"os"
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
	seen, faded := false, float32(0)
	for n := 0; n < 400 && app.land.art.env != "night"; n++ {
		if len(app.land.art.pics) == 0 || !app.landShown() || hasText(tt, app.L.T("land.show")) {
			t.Fatal("the land was empty")
		}
		seen = seen || app.land.next != nil
		if app.land.fading() && app.land.coming.scene != nil {
			faded = max(faded, app.land.dusk(tt.Now()))
		}
		tt.Advance(20 * time.Millisecond)
		tt.Frame()
		time.Sleep(5 * time.Millisecond)
	}
	if faded < 0.8 {
		t.Errorf("the night came in to %.2f before the day went", faded)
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
	// Back in the middle of it: the sky that was going stays, and has its pixels again.
	turn(false)
	for n := 0; n < 400 && !app.land.fading(); n++ {
		tt.Advance(5 * time.Millisecond)
		tt.Frame()
		time.Sleep(5 * time.Millisecond)
	}
	if !app.land.fading() {
		t.Fatal("the day never began to come")
	}
	turn(true)
	for range 40 {
		tt.Advance(100 * time.Millisecond)
		tt.Frame()
		time.Sleep(5 * time.Millisecond)
	}
	for n, p := range app.land.art.pics {
		if p.gone || app.land.art.env != "night" {
			t.Fatalf("%s has no pixels, in the %s", n, app.land.art.env)
		}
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

// landSixty is All tasks as the map with sixty things at 1400 by 900, the board the web's numbers are checked on.
func landSixty(t *testing.T) (*App, *ui.Tester) {
	t.Helper()
	app, _, _ := landApp(t, true, true)
	b, err := os.ReadFile("../land/testdata/scenes.json")
	if err != nil {
		t.Fatal(err)
	}
	var boards []struct {
		Name   string
		Land   protocol.LandView
		States map[string]string
	}
	if err := json.Unmarshal(b, &boards); err != nil {
		t.Fatal(err)
	}
	at := slices.IndexFunc(boards, func(b struct {
		Name   string
		Land   protocol.LandView
		States map[string]string
	}) bool {
		return b.Name == "sixty"
	})
	if at < 0 || len(boards[at].Land.Seats) != 60 {
		t.Fatal("no board of sixty")
	}
	list := []protocol.ThingView{}
	for _, s := range boards[at].Land.Seats {
		x := protocol.ThingView{ID: s.ID, Main: s.ID, Tasks: []string{s.ID}, Name: "Mend the fence by " + s.ID, State: boards[at].States[s.ID]}
		if x.State == "needs_you" {
			x.Asks = []protocol.ThingAsk{{TaskID: s.ID, Short: "Oak or pine?"}}
		}
		list = append(list, x)
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Things: &protocol.Things{List: list}, Land: &boards[at].Land}})
	app.Local.SetBoardLand(true)
	tt := ui.NewTesterWith(app.View, 1400, 900, ui.TesterOptions{})
	app.Now = tt.Now
	return app, tt
}

// What sixty things take: the pictures of one sky, two while the night comes in, and one again after it. A frame of it is
// quick to build. Counted without a window: what the graphics card itself keeps is not (design/land.md).
func TestLandWeighs(t *testing.T) {
	ui.PaintOnImage = true // the time is the page's, not the test's own painter's
	defer func() { ui.PaintOnImage = false }()
	app, tt := landSixty(t)
	settleLand(tt)
	mb := func() float64 {
		n := app.land.art.bytes
		if app.land.next != nil {
			n += app.land.next.bytes
		}
		return float64(n) / 1e6
	}
	one := mb()
	if len(app.land.art.pics) == 0 || one > 120 {
		t.Fatalf("one sky takes %.0f MB", one)
	}
	frames := func() time.Duration {
		took := []time.Duration{}
		for range 60 {
			app.land.pressed, app.land.pressAt = "x", tt.Now() // the page is drawn anew each time
			t0 := time.Now()
			tt.Frame()
			took = append(took, time.Since(t0))
		}
		slices.Sort(took)
		return took[len(took)/2]
	}
	rest := frames()
	app.T = theme.PebbleDark()
	most, fade := 0.0, time.Duration(0)
	for n := 0; n < 600 && app.land.art.env != "night"; n++ {
		tt.Advance(20 * time.Millisecond)
		tt.Frame()
		if most = max(most, mb()); app.land.fading() && fade == 0 {
			fade = frames()
		}
		time.Sleep(5 * time.Millisecond)
	}
	settleLand(tt)
	t.Logf("pictures: %.0f MB, %.0f MB while the night comes in, %.0f MB after; a frame is built in %.1f ms, %.1f ms while it does", one, most, mb(), ms(rest), ms(fade))
	if app.land.art.env != "night" || most > 230 || mb() > 120 {
		t.Errorf("%s: %.0f MB while it turned, %.0f MB after", app.land.art.env, most, mb())
	}
	if rest > 60*time.Millisecond || fade == 0 || fade > 60*time.Millisecond {
		t.Errorf("a frame takes %v, %v while the sky turns", rest, fade)
	}
}

func ms(d time.Duration) float64 { return float64(d.Microseconds()) / 1000 }
