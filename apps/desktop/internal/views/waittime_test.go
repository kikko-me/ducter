package views

import (
	"encoding/json"
	"os"
	"testing"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1280: a wait promises a time only where one is really known, over the web's own cases.
func TestWaitTimesMatchTheWeb(t *testing.T) {
	raw, err := os.ReadFile("../../../../packages/protocol/fixtures/wait-time.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Forms map[string][]string
		Cases []struct {
			Why, Key, Comes string
			Wait            protocol.Waiter
		}
	}
	if err := json.Unmarshal(raw, &f); err != nil || len(f.Cases) == 0 {
		t.Fatal(err, len(f.Cases))
	}
	for want, rs := range f.Forms {
		for _, r := range rs {
			if got := waitForm(r); got != want {
				t.Errorf("%q: said as a %s, want %s", r, got, want)
			}
		}
	}
	for _, c := range f.Cases {
		if got, want := comesAt(&c.Wait, c.Key), store.ParseTime(c.Comes); !got.Equal(want) {
			t.Errorf("%s: %v, want %v", c.Why, got, want)
		}
	}
}
