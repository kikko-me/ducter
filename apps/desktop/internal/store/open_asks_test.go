package store

// D608: the Mac's open predicate reads the same fixture as the protocol and the web, so the
// needs-you count and every list agree across clients. A picks offer past its time is settled by
// the home and is not counted here either.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

type openAskFixture struct {
	Now   string `json:"now"`
	Cases []struct {
		Name     string              `json:"name"`
		Decision protocol.Decision   `json:"decision"`
		State    openAskFixtureState `json:"state"`
		Open     bool                `json:"open"`
	} `json:"cases"`
}

type openAskFixtureState struct {
	Resolved bool   `json:"resolved"`
	Pending  string `json:"pending"`
	Later    string `json:"later"`
	Aside    bool   `json:"aside"`
}

func TestOpenAskSharedFixture(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "packages", "protocol", "fixtures", "open-asks.json"))
	if err != nil {
		t.Fatal(err)
	}
	var f openAskFixture
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	now, err := time.Parse(time.RFC3339, f.Now)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range f.Cases {
		d := &DecisionState{Decision: c.Decision, Pending: c.State.Pending}
		d.Later, d.Aside = c.State.Later, c.State.Aside
		if c.State.Resolved {
			d.Resolved = &protocol.DecisionResolved{DecisionID: c.Decision.DecisionID, Option: "hold", By: "user"}
		}
		if got := OpenAsk(d, now); got != c.Open {
			t.Errorf("%s: open %v, want %v", c.Name, got, c.Open)
		}
	}
}

func TestOpenDecisionsDropsADueOffer(t *testing.T) {
	now := time.Now()
	due := now.Add(-time.Hour).UTC().Format(time.RFC3339)
	s := &Store{Decisions: map[string]*DecisionState{
		"d_picks": {Decision: protocol.Decision{DecisionID: "d_picks", Question: "今天能替你清掉这 3 个。", GoLabel: "交给Ducter", DefaultOption: "hold", DefaultAt: due, Reversible: false, Offer: true}},
		"d_ask":   {Decision: protocol.Decision{DecisionID: "d_ask", Question: "要现在再跑一轮吗？", GoLabel: "现在跑一次", DefaultOption: "hold", Reversible: true}},
	}}
	open := s.OpenDecisions()
	if len(open) != 1 || open[0].DecisionID != "d_ask" {
		t.Fatalf("open decisions %#v", open)
	}
}

// D1292: a question set aside with its task is held and shown nowhere, never as answered; and one this
// window closed only because the home once left it out is open again when the home lists it.
func TestAsksSetAsideAndLostAskBack(t *testing.T) {
	s := New()
	s.Decisions["d_put"] = &DecisionState{Decision: protocol.Decision{DecisionID: "d_put", TaskID: "t_unknown", Question: "Merge it?", DefaultOption: "hold"}, Seq: 1}
	s.reconcileAsks(&protocol.OpenAsks{IDs: []string{"d_put"}, AsOf: 2, Aside: []string{"d_put"}})
	if n := len(s.OpenDecisions()); n != 0 || s.Decisions["d_put"].Resolved != nil {
		t.Fatalf("aside: %d open, resolved %v", n, s.Decisions["d_put"].Resolved)
	}
	s.reconcileAsks(&protocol.OpenAsks{IDs: []string{"d_put"}, AsOf: 3})
	if n := len(s.OpenDecisions()); n != 1 {
		t.Fatalf("its task is back: %d open, want 1", n)
	}
	s.reconcileAsks(&protocol.OpenAsks{AsOf: 4})
	if n := len(s.OpenDecisions()); n != 0 {
		t.Fatalf("closed at the home: %d open", n)
	}
	s.reconcileAsks(&protocol.OpenAsks{IDs: []string{"d_put"}, AsOf: 5})
	if n := len(s.OpenDecisions()); n != 1 {
		t.Fatalf("listed again: %d open, want 1", n)
	}
}
