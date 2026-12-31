package views

import (
	"strings"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D1171: a task that counts as needing you says why over its composer, with its ways on; opened, it
// used to show nothing to press (the author, 2026-12-26).
func TestStoppedTaskHasItsWaysOn(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, w := range []int{1000, 1400} {
			app, _, tt := newTaskApp(t, lang)
			at := time.Now().Add(-40 * time.Minute).UTC().Format(time.RFC3339)
			why := "合入前的复核都通过了，但这个任务没有合并权限，请维护者在 GitHub 上转正式并合并。"
			if lang == i18n.EN {
				why = "Every check before the merge passed, but this task may not merge: a maintainer has to mark it ready and merge it on GitHub."
			}
			card := protocol.TaskCard{TaskID: "t_stop", Persona: "default", Title: "Flow #56", Harness: "codex", Attention: protocol.Blocked, Residency: "parked",
				OpenedAt: at, UpdatedAt: at, LastReport: &protocol.Report{TaskID: "t_stop", State: "blocked", Summary: why},
				Truth: &protocol.TaskTruth{State: protocol.TruthNeedsYou, Needs: "stopped", WaitsFor: why, Since: at}}
			app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: []protocol.TaskCard{card}}})
			app.OpenTask("t_stop")
			tt.SetDark(w == 1400)
			tt.SetSize(w, 800)
			tt.Frame()
			tt.Advance(time.Second)
			tt.Frame()
			saidShot(t, tt, "stopped-"+string(lang)+map[int]string{1000: "-1000", 1400: "-1400"}[w])
			for _, k := range []string{"onhand.quiet.go", "onhand.quiet.drop"} {
				if !hasText(tt, app.L.T(k)) {
					t.Errorf("%s at %d: no %q over the composer: %q", lang, w, app.L.T(k), tt.Texts())
				}
			}
		}
	}
}

// D1286: a stop that asks nothing is only stopped: its ways on stay, and nothing on it says it needs you.
func TestStopThatAsksNothing(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, w := range []int{1000, 1400} {
			app, _, tt := newTaskApp(t, lang)
			at := time.Now().Add(-3 * time.Hour).UTC().Format(time.RFC3339)
			title, last := "修好登录页", "看到 #41 合并了，检查全过。"
			if lang == i18n.EN {
				title, last = "Fix the login page", "Saw that #41 merged with every check passed."
			}
			tr := protocol.TaskTruth{State: protocol.TruthStopped, Since: at}
			card := protocol.TaskCard{TaskID: "t_rest", Persona: "default", Title: title, Harness: "codex", Attention: protocol.Blocked, Residency: "parked",
				OpenedAt: at, UpdatedAt: at, LastReport: &protocol.Report{TaskID: "t_rest", State: "progress", Summary: last}, Truth: &tr}
			app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: []protocol.TaskCard{card}, Truth: &protocol.OnHandTruth{Stopped: []protocol.TruthItem{{TaskTruth: tr, TaskID: "t_rest"}}}}})
			task := app.S.Task("t_rest")
			if !app.stoppedWait(task) || app.stopIsYours(task) || app.waitsForYou(task) || app.signOf(task) != signStopped {
				t.Errorf("stopped %v, yours %v, waits for you %v, sign %v", app.stoppedWait(task), app.stopIsYours(task), app.waitsForYou(task), app.signOf(task))
			}
			if got := app.stuckFix(task).clause(); got != app.L.T("onhand.wait.unsaid") {
				t.Errorf("%s: it says %q", lang, got)
			}
			if line := app.headLine(app.S.Board(), "", app.stateCounts(app.S.Board(), "")); !strings.Contains(line, app.L.T("onhand.say.stopped", 1)) {
				t.Errorf("%s: the head says %q", lang, line)
			}
			app.OpenTask("t_rest")
			tt.SetDark(w == 1400)
			tt.SetSize(w, 800)
			tt.Frame()
			tt.Advance(time.Second)
			tt.Frame()
			saidShot(t, tt, "rests-"+string(lang)+map[int]string{1000: "-1000", 1400: "-1400"}[w])
			for _, k := range []string{"onhand.quiet.go", "onhand.quiet.drop", "onhand.wait.unsaid", "onhand.state.stopped"} {
				if !hasText(tt, app.L.T(k)) {
					t.Errorf("%s at %d: no %q: %q", lang, w, app.L.T(k), tt.Texts())
				}
			}
		}
	}
}
