package views

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// A long question that asks with no question mark is said by its two ends, and on the map's card those once had no height: what came
// under them was drawn over them (the author's screen, 2027-01-01). Every line and button of the card stands clear of the others.
func TestLandCardLongAsk(t *testing.T) {
	long := "Push and open a draft PR \"feat(candle-shop): review wick batches without waiting for each other (#123)\", from ab-slice2-body.md.\n\nThe branch is ducter/task-plain-otter-lantern-review-wick-batches."
	for _, x := range []struct {
		name, q, goal string
		look          bool
	}{
		{"ends", long, "Open draft PR", true},
		{"ends-bare", strings.Repeat(long+" ", 3), "Open draft PR", false},
		{"ends-long-go", long, "Send the 214 letters first, then publish the page tonight at 11", true},
		{"ends-no-go", long, "OK", true},
		{"asked", long + " Shall I open it now?", "Open draft PR", true},
		{"short", "Open the draft PR?", "Open draft PR", false},
	} {
		for _, sz := range [][2]int{{1000, 700}, {1391, 926}} {
			app, tt, _ := landOpen(t)
			tt.SetSize(sz[0], sz[1])
			tt.SetScale(2)
			d := protocol.Decision{DecisionID: "d_a", TaskID: "a", Question: x.q, GoLabel: x.goal, DefaultOption: "hold"}
			if x.look {
				d.Look = &protocol.DecisionLook{Left: []string{"One batch may be read twice"}}
				d.Untrusted = &protocol.DecisionUntrusted{From: []string{"forwarded"}}
				d.Media = []protocol.MediaRef{{ID: "f1", Name: "ab-slice2-body.md"}, {ID: "f2", Name: "notes.md"}}
			}
			app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
				protocol.NewEvent(900, time.Now().UTC().Format(time.RFC3339), "default", "channel", protocol.OriginSystem, protocol.KindDecision, d),
			}})
			app.S.OnHand.Things.List[0].Asks = []protocol.ThingAsk{{TaskID: "a", DecisionID: "d_a"}} // the home has read no asking line yet
			for range 8 {
				tt.Advance(500 * time.Millisecond)
				tt.Frame()
			}
			name := fmt.Sprintf("landcard-%s-%d", x.name, sz[0])
			shotTester(t, tt, name)
			if strings.HasPrefix(x.name, "ends") && !app.askFoldOf(app.S.Decisions["d_a"], x.q, app.T.AskSize, 320).ends() {
				t.Fatalf("%s: not said by its two ends", name)
			}
			left := float32(app.land.scene.Card.X)
			var in []ui.AccessInfo
			for _, a := range tt.AccessAll() {
				if b := a.Bounds; a.Name != "" && b.X >= left && b.Y+b.H > float32(sz[1])-app.land.cardH-app.T.S5 && (a.Role == ui.RoleButton || a.Role == ui.RoleText) {
					in = append(in, a)
				}
			}
			if len(in) < 4 {
				t.Fatalf("%s: only %v from %v in %v", name, in, left, tt.AccessAll())
			}
			for i, a := range in {
				for _, b := range in[i+1:] {
					w := min(a.Bounds.X+a.Bounds.W, b.Bounds.X+b.Bounds.W) - max(a.Bounds.X, b.Bounds.X)
					h := min(a.Bounds.Y+a.Bounds.H, b.Bounds.Y+b.Bounds.H) - max(a.Bounds.Y, b.Bounds.Y)
					if w > 1 && h > 1 && a.Name != b.Name {
						t.Errorf("%s: %q %v over %q %v", name, a.Name, a.Bounds, b.Name, b.Bounds)
					}
				}
			}
		}
	}
}
