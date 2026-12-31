package views

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// landApp is All tasks as the map over a made-up board: a place with one that
// asks and one that works, and an errand that waits. up: the home has the pictures.
func landApp(t *testing.T, knows, up bool) (*App, *ui.Tester, *[]any) {
	t.Helper()
	app, sent := iaApp(t, i18n.EN)
	app.Status, app.LocaleFixed = client.Connected, true
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !up {
			http.Error(w, "away", http.StatusBadGateway)
			return
		}
		http.StripPrefix("/app/land/", http.FileServer(http.Dir("../../../web/static/land"))).ServeHTTP(w, r)
	}))
	t.Cleanup(srv.Close)
	app.URL = strings.Replace(srv.URL, "http", "ws", 1) + "/ws"
	can := []string{}
	if knows {
		can = append(can, "land")
	}
	app.Receive(protocol.ServerFrame{T: "welcome", Can: can, Persona: "default", PersonaName: "Ducter"})
	place := &protocol.ThingPlace{Kind: "project", ID: "p", Name: "lantern"}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{
		Things: &protocol.Things{List: []protocol.ThingView{
			{ID: "a", Main: "a", Tasks: []string{"a"}, Name: "Pick a wick", State: "needs_you", Place: place, Asks: []protocol.ThingAsk{{TaskID: "a", Short: "Cotton or wood?"}}},
			{ID: "b", Main: "b", Tasks: []string{"b"}, Name: "Pour the wax", State: "working", Place: place},
			{ID: "c", Main: "c", Tasks: []string{"c"}, Name: "Post a letter", State: "waiting"},
		}},
		Land: &protocol.LandView{
			Places: []protocol.LandPlace{{Kind: "project", ID: "p", Name: "lantern", At: [2]int{0, 0}, Rows: 1, Ground: "lawn", Mark: "acorn"}},
			Seats:  []protocol.LandSeat{{ID: "a", At: [2]int{0, 0}, I: 1, Look: "hut-blue"}, {ID: "b", At: [2]int{0, 0}, I: 2, Look: "tall-red"}, {ID: "c", At: [2]int{0, 1}, I: 0, Look: "dome-sky"}},
		},
	}})
	app.Route = RouteOnHand
	app.oh.sb.hidden = true
	return app, ui.NewTesterWith(app.View, 1300, 860, ui.TesterOptions{}), sent
}

func spots(tt *ui.Tester) (out []string) {
	for _, x := range tt.AccessAll() {
		out = append(out, x.Name)
	}
	return
}

// An older home keeps no map: no switch, and nothing is asked of it.
func TestLandNotOffered(t *testing.T) {
	app, tt, sent := landApp(t, false, true)
	app.Local.SetBoardLand(true)
	tt.Frame()
	tt.Frame()
	if app.landShown() || hasText(tt, app.L.T("land.show")) || hasText(tt, app.L.T("land.list")) {
		t.Error("a home without the map offers it")
	}
	for _, f := range *sent {
		if _, ok := f.(protocol.LandShow); ok {
			t.Error("an older home was sent land_show")
		}
	}
}

func TestLandShows(t *testing.T) {
	app, tt, sent := landApp(t, true, true)
	tt.Frame()
	if len(app.land.art.pics) != 0 || app.land.scene != nil { // its index and its small picture are all the switch itself brings
		t.Fatal("the map's pictures were fetched before the person turned it on")
	}
	if err := tt.Click(app.L.T("land.show")); err != nil {
		t.Fatal(err)
	}
	for range 4 {
		tt.Frame()
	}
	if !slices.ContainsFunc(*sent, func(f any) bool { s, ok := f.(protocol.LandShow); return ok && s.On }) {
		t.Error("the home wasn't told that the map is shown")
	}
	all := strings.Join(spots(tt), "\n")
	for _, want := range []string{"Pick a wick, ", "Pour the wax, ", "Post a letter, ", app.L.T("land.near", "lantern")} {
		if !strings.Contains(all, want) {
			t.Errorf("nothing to press is called %q in:\n%s", want, all)
		}
	}
	for _, want := range []string{app.L.T("land.say.needs", "1"), app.L.T("land.sub.working", "1"), app.L.T("land.sub.waiting", "1"), "Cotton or wood?"} {
		if !hasText(tt, want) {
			t.Errorf("the page doesn't say %q", want)
		}
	}

	// Still, it asks for no frame and is not drawn again.
	tt.Advance(2 * time.Second)
	n := app.land.paints
	tt.Advance(30 * time.Second)
	if app.land.paints != n || tt.FramePending() {
		t.Errorf("a still map was drawn %d times in 30 s, pending %v", app.land.paints-n, tt.FramePending())
	}

	// Near a place and back, by Escape; the task opens from its own house.
	at, ok := tt.AccessByRole(ui.RoleButton, app.L.T("land.near", "lantern"))
	if !ok {
		t.Fatal("no way near the place")
	}
	app.Now = tt.Now
	tt.ClickAt(at.Bounds.X+at.Bounds.W/2, at.Bounds.Y+at.Bounds.H/2)
	tt.Advance(time.Second)
	if app.land.near != "project:p" {
		t.Fatalf("near %q", app.land.near)
	}
	tt.Key(0, ui.KeyEscape)
	tt.Advance(time.Second)
	if app.land.near != "" || app.Route != RouteOnHand {
		t.Fatalf("Escape from a place: near %q, route %v", app.land.near, app.Route)
	}
	house, _ := tt.AccessByRole(ui.RoleButton, "Pour the wax, "+app.L.T("land.st.working"))
	tt.ClickAt(house.Bounds.X+house.Bounds.W/2, house.Bounds.Y+house.Bounds.H/2)
	tt.Frame()
	if app.Route != RouteTask || app.TaskID != "b" {
		t.Errorf("a house opened %v %q", app.Route, app.TaskID)
	}
	// Back: the same land, in the first frame.
	app.Route = RouteOnHand
	n = app.land.paints
	if tt.Frame(); app.land.paints <= n || app.land.scene == nil || len(app.land.art.pics) == 0 {
		t.Errorf("back: drawn %d times in the first frame, scene %v, %d pictures", app.land.paints-n, app.land.scene != nil, len(app.land.art.pics))
	}
	// Left for long it lets go.
	app.Route = RouteConversation
	tt.Frame()
	tt.Advance(landHold + time.Second)
	if tt.Frame(); app.land.scene != nil || len(app.land.art.pics) != 0 {
		t.Error("the map is kept long after it is left")
	}
}

// With no pictures the list stands there, whole.
func TestLandWithoutPictures(t *testing.T) {
	app, tt, _ := landApp(t, true, false)
	app.Local.SetBoardLand(true)
	for range 3 {
		tt.Frame()
	}
	if app.land.paints != 0 {
		t.Error("a map was drawn with no pictures")
	}
	if !hasText(tt, app.L.T("land.list")) {
		t.Error("no way back to the list")
	}
}
