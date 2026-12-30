package views

import (
	"encoding/json"
	"testing"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D804 (task 8dnq589f, 2026-12-02): Claude Code was too slow to pick
// up a long session, and the card said it hit an error as it started. Now
// the card says the literal thing, and a new session that carries on is
// said once in its own words.
func TestSlowOpenWords(t *testing.T) {
	cases := []struct {
		lang          i18n.Lang
		resume, start string
		freshSlow     string
	}{
		{i18n.ZH, "没能接着做：Claude Code 在 Macbook Pro M3 上接上次的会话太慢", "没能开始：Claude Code 在 Macbook Pro M3 上启动太慢", "接上次的会话太慢，换了个新会话，从保存的进度接着做"},
		{i18n.EN, "Couldn't carry on: Claude Code took too long to pick up the last session on Macbook Pro M3", "Couldn't start: Claude Code took too long to start on Macbook Pro M3", "Picking up the last session took too long; carrying on in a new session from its saved progress"},
	}
	for _, c := range cases {
		app, _ := iaApp(t, c.lang)
		k := protocol.CantStart{Why: "slow", Computer: "Macbook Pro M3", What: "Claude Code", Device: "d1f365f665", Harness: "claude-code", Resume: true}
		if got := app.cantLine(&k); got != c.resume {
			t.Errorf("%s resume: %q", c.lang, got)
		}
		k.Resume = false
		if got := app.cantLine(&k); got != c.start {
			t.Errorf("%s start: %q", c.lang, got)
		}
		b, ok := noteOf("picking up the last session took too long (claude did not answer get_settings within 180000 ms); started a new one", json.RawMessage(`{"fresh":"slow_open"}`))
		if !ok || b.Say != "fresh_slow" {
			t.Fatalf("fresh after a slow open: %+v %v", b, ok)
		}
		if got := app.L.T("note." + b.Say); got != c.freshSlow {
			t.Errorf("%s note: %q", c.lang, got)
		}
	}
	// D1247: slow to start, and started again at once.
	if b, ok := noteOf("DeepSeek Harness was slow to start; starting it again", json.RawMessage(`{"startAgain":{"harness":"deepseek-harness","ms":60000}}`)); !ok || b.Say != "mend_reopen" {
		t.Errorf("started again: %+v %v", b, ok)
	}
}
