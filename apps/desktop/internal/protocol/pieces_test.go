package protocol

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

// The same file as packages/protocol/test/pieces.test.ts: every screen decodes whole, and each Log line says the same.
func TestPiecesFixture(t *testing.T) {
	data, err := os.ReadFile("../../../../packages/protocol/fixtures/pieces.json")
	if err != nil {
		t.Fatal(err)
	}
	var f struct {
		Screens map[string]struct {
			Card TaskCard        `json:"card"`
			List json.RawMessage `json:"list"`
		} `json:"screens"`
		Said []struct {
			Kind string          `json:"kind"`
			Body json.RawMessage `json:"body"`
			Want *ListSaid       `json:"want"`
		} `json:"said"`
	}
	if err := json.Unmarshal(data, &f); err != nil {
		t.Fatal(err)
	}
	if len(f.Screens) != 10 || len(f.Said) == 0 {
		t.Fatalf("%d screens, %d lines", len(f.Screens), len(f.Said))
	}
	for name, s := range f.Screens {
		if s.List == nil {
			continue
		}
		var v TaskListView
		if err := json.Unmarshal(s.List, &v); err != nil {
			t.Fatal(name, err)
		}
		// Nothing of the frame is lost on the way through the Go types.
		back, _ := json.Marshal(v)
		var a, b any
		_ = json.Unmarshal(s.List, &a)
		_ = json.Unmarshal(back, &b)
		if !reflect.DeepEqual(a, b) {
			t.Errorf("%s: a field is missing in Go:\n%s\n%s", name, s.List, back)
		}
		if s.Card.List == nil || s.Card.List.Done != v.Done || s.Card.List.Left != v.Left {
			t.Errorf("%s: the card says %+v, the list %d and %d", name, s.Card.List, v.Done, v.Left)
		}
	}
	for _, c := range f.Said {
		if got := ListSaidOf(c.Kind, c.Body); !reflect.DeepEqual(got, c.Want) {
			t.Errorf("%s %s: %+v, want %+v", c.Kind, c.Body, got, c.Want)
		}
	}
}
