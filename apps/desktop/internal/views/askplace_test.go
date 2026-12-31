package views

import (
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D1291 (7): where another question stood a moment ago nothing is answered yet, its own place and a page the person moved are free.
func TestWhereAnotherQuestionStood(t *testing.T) {
	at := func(id string, y float32) askSpot { return askSpot{id, ui.Rect{Y: y, W: 100, H: 40}} }
	t0 := time.Unix(1000, 0)
	press := func(p *askPlaces, y float32, now time.Time) {
		p.input(ui.InputEvent{Kind: ui.InputPointerDown, X: 50, Y: y}, now)
		p.input(ui.InputEvent{Kind: ui.InputPointerUp, X: 50, Y: y}, now)
	}
	p := &askPlaces{}
	pass := func(ms int, l ...askSpot) time.Time {
		p.next = l
		now := t0.Add(time.Duration(ms) * time.Millisecond)
		p.pass(now)
		return now
	}
	now := pass(0, at("a", 0))
	press(p, 20, now)
	if !p.takes("a") {
		t.Fatal("a stands where it stood")
	}
	now = pass(1000, at("b", 0), at("a", 50)) // b came in above a
	press(p, 20, now)
	if p.takes("b") {
		t.Fatal("b took a's place and its press")
	}
	press(p, 70, now)
	if !p.takes("a") {
		t.Fatal("nobody stood where a is now")
	}
	now = now.Add(askStands)
	press(p, 20, now)
	if !p.takes("b") {
		t.Fatal("b has stood long enough")
	}
	p.input(ui.InputEvent{Kind: ui.InputKeyDown}, now)
	pass(3000, at("a", 0))
	if !p.takes("a") {
		t.Fatal("a key is nobody's pointer")
	}
	p.input(ui.InputEvent{Kind: ui.InputScroll}, now)
	now = pass(3100, at("c", 0), at("a", 50))
	press(p, 20, now)
	if !p.takes("c") {
		t.Fatal("the person moved the page themselves")
	}
}

// A new question comes in above the others in 需要你: the press meant for the first doesn't answer it.
func TestANewRowDoesNotTakeAnothersPress(t *testing.T) {
	app, tt, sent := answersApp(t)
	for range 4 {
		tt.Frame()
	}
	where := func(id string) ui.Rect {
		for _, s := range app.asksAt.now {
			if s.id == id {
				return s.r
			}
		}
		return ui.Rect{}
	}
	var first askSpot
	for _, s := range app.asksAt.now {
		if first.id == "" || s.r.Y < first.r.Y {
			first = s
		}
	}
	if first.id == "" || first.r.W == 0 {
		t.Fatalf("no row to answer: %v", app.asksAt.now)
	}
	button := func(id string) (float32, float32) {
		in := where(id)
		for _, x := range tt.AccessAll() {
			if x.Role == ui.RoleButton && strings.Contains(x.Name, app.S.Decisions[id].GoLabel) && x.Bounds.Y >= in.Y-1 && x.Bounds.Y < in.Y+in.H {
				return x.Bounds.X + x.Bounds.W/2, x.Bounds.Y + x.Bounds.H/2
			}
		}
		t.Fatalf("%s has no button for its answer", id)
		return 0, 0
	}
	x, y := button(first.id)
	oh := *app.S.OnHand
	oh.Tasks = slices.Clone(oh.Tasks)
	for i := range oh.Tasks {
		if oh.Tasks[i].TaskID == "t2" {
			oh.Tasks[i].Attention = protocol.NeedsYou
		}
	}
	// The one that stood there is settled elsewhere, or goes down a row: either way another stands there now.
	now := app.Now().UTC()
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{protocol.NewEvent(9100, now.Add(-time.Hour).Format(time.RFC3339), "default", "task:t2", protocol.OriginSystem, protocol.KindDecision,
		protocol.Decision{DecisionID: "d9", TaskID: "t2", Question: "Delete all of it?", GoLabel: "Delete it", DefaultOption: "go", Reversible: true, DefaultAt: now.Add(time.Hour).Format(time.RFC3339)})}})
	delete(app.S.Decisions, first.id)
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	tt.Frame()
	for range 3 {
		tt.Advance(20 * time.Millisecond)
		tt.Frame()
	}
	who := func() string {
		_, id := askAt(app.asksAt.now, "", x, y)
		return id
	}
	if who() == "" || who() == first.id {
		t.Fatalf("nothing else came to that place: %v", app.asksAt.now)
	}
	bx, by := button(who())
	if by < first.r.Y || by > first.r.Y+first.r.H {
		t.Fatal("the new answer isn't where the first question stood")
	}
	tt.ClickAt(bx, by)
	tt.Frame()
	tt.Frame()
	if got := decidesOf(*sent); len(got) != 0 {
		t.Fatalf("a press meant for %s answered %v", first.id, got)
	}
	tt.Advance(askStands + 50*time.Millisecond)
	tt.Frame()
	id := who()
	tt.ClickAt(button(id))
	tt.Frame()
	tt.Frame()
	if d := app.S.Decisions[id]; d == nil || d.Pending != "go" {
		t.Fatalf("%s isn't answered by its own press", id)
	}
}

// Whatever sends an answer by itself asks first whose press it was.
func TestEveryAnswerAsksWhosePress(t *testing.T) {
	files, _ := filepath.Glob("*.go")
	sends := regexp.MustCompile(`a\.send\(protocol\.Decide`)
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		b, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		for _, at := range sends.FindAllIndex(b, -1) {
			if from := string(b[max(0, at[0]-1100):at[0]]); !strings.Contains(from, "asksAt.takes(") {
				t.Errorf("%s sends an answer without asking whose press it is", f)
			}
		}
	}
}
