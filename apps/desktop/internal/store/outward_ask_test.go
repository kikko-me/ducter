package store

// D984: the words of a card whose Go would reach other people. The TypeScript predicate
// (packages/protocol/src/outward-ask.ts) reads the same fixture in
// packages/protocol/test/outward-ask.test.ts, so the two ports can never disagree.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"testing"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

type outwardAskFixture struct {
	Cases []struct {
		Question string `json:"question"`
		GoLabel  string `json:"goLabel"`
		Outward  bool   `json:"outward"`
	} `json:"cases"`
}

func TestOutwardAskSharedFixture(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "packages", "protocol", "fixtures", "outward-ask.json"))
	if err != nil {
		t.Fatal(err)
	}
	var f outwardAskFixture
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	if len(f.Cases) == 0 {
		t.Fatal("no cases")
	}
	for _, c := range f.Cases {
		if got := outwardWords(c.Question + "\n" + c.GoLabel); got != c.Outward {
			t.Errorf("%q / %q: outward %v, want %v", c.Question, c.GoLabel, got, c.Outward)
		}
	}
}

func TestSettlesByDefaultHoldsAnOutwardGo(t *testing.T) {
	past := "2026-11-23T09:00:00.000Z"
	quiet := &DecisionState{Decision: protocol.Decision{Question: "要现在再跑一轮吗？", GoLabel: "现在跑", DefaultOption: "go", DefaultAt: past, Reversible: true}}
	if !SettlesByDefault(quiet) {
		t.Error("a Go that stays at home still applies itself")
	}
	outward := &DecisionState{Decision: protocol.Decision{Question: "现在把分支推上去并开 PR 吗？", GoLabel: "推上去并开 PR", DefaultOption: "go", DefaultAt: past, Reversible: true}}
	if SettlesByDefault(outward) {
		t.Error("an outward Go must never apply itself")
	}
	outward.Look = &protocol.DecisionLook{By: "codex", Left: []string{"还漏了一处"}}
	if SettlesByDefault(outward) {
		t.Error("an outward Go with findings still open must never apply itself")
	}
	outward.Look = &protocol.DecisionLook{By: "codex"}
	if SettlesByDefault(outward) {
		t.Error("D1254: an outward Go a look read and found clean must never apply itself either")
	}
	deploy := &DecisionState{Decision: protocol.Decision{Question: "检查都过了，要触发官网的生产部署吗？", GoLabel: "触发部署", DefaultOption: "go", DefaultAt: past, Reversible: true}}
	if SettlesByDefault(deploy) {
		t.Error("D1254: a deploy must never apply itself")
	}
	hold := &DecisionState{Decision: protocol.Decision{Question: "要现在再跑一轮吗？", DefaultOption: "hold", DefaultAt: past}}
	if !SettlesByDefault(hold) {
		t.Error("a Hold default always applies")
	}
}

// TestOutwardStepsMatchTheTaskSteps: the Mac's list of outward steps is the TypeScript
// TASK_STEP_ACTIONS (packages/protocol/src/standing.ts), word for word.
func TestOutwardStepsMatchTheTaskSteps(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "packages", "protocol", "src", "standing.ts"))
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`TASK_STEP_ACTIONS[^=]*=\s*\[([^\]]*)\]`).FindSubmatch(raw)
	if m == nil {
		t.Fatal("TASK_STEP_ACTIONS not found")
	}
	want := map[string]bool{}
	for _, w := range regexp.MustCompile(`"([a-z_]+)"`).FindAllSubmatch(m[1], -1) {
		want[string(w[1])] = true
	}
	if len(want) != len(outwardSteps) {
		t.Fatalf("outwardSteps %v, TASK_STEP_ACTIONS %v", outwardSteps, want)
	}
	for k := range want {
		if !outwardSteps[k] {
			t.Errorf("outwardSteps lacks %q", k)
		}
	}
}
