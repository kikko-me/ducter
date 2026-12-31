package views

import (
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/wey-gu/ducter/apps/desktop/internal/client"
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

// D1286: All tasks with two stops that ask nothing, one stop with a step of the person's and a question.
func TestStopsInAllTasks(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		w := func(z, e string) string {
			if lang == i18n.ZH {
				return z
			}
			return e
		}
		app, _ := iaApp(t, lang)
		app.Status, app.LocaleFixed = client.Connected, true
		ago := func(d time.Duration) string { return time.Now().Add(-d).UTC().Format(time.RFC3339) }
		th := &protocol.OnHandTruth{}
		var cards []protocol.TaskCard
		add := func(id, title string, att protocol.Attention, at time.Duration, report, last string, tr protocol.TaskTruth) {
			tr.Since = ago(at)
			cards = append(cards, protocol.TaskCard{TaskID: id, Persona: "default", Title: title, Project: "shanque-app", Harness: "codex", Attention: att, Residency: "parked", OpenedAt: ago(9 * time.Hour), UpdatedAt: ago(at),
				LastReport: &protocol.Report{TaskID: id, State: report, Summary: last}, Truth: &tr})
			it := protocol.TruthItem{TaskTruth: tr, TaskID: id}
			switch tr.State {
			case protocol.TruthNeedsYou:
				th.NeedsYou = append(th.NeedsYou, it)
			case protocol.TruthWorking:
				th.Working = append(th.Working, it)
			default:
				th.Stopped = append(th.Stopped, it)
			}
		}
		add("t_key", w("支付页接上新的密钥", "Use the new key on the pay page"), protocol.Blocked, 70*time.Minute, "blocked", "x",
			protocol.TaskTruth{State: protocol.TruthNeedsYou, Needs: "stopped", WaitsFor: w("测试商店的密钥过期了，要你在后台重新开一把。", "The test shop's key has expired; you have to make a new one in its console.")})
		add("t_ring", w("提醒到点不响", "Reminders don't ring on time"), protocol.Working, 12*time.Minute, "progress", w("找到了，时区算错了一处。", "Found it: one time zone was wrong."), protocol.TaskTruth{State: protocol.TruthWorking})
		quiet := map[string]string{
			"t_search": w("看了现在的搜索，慢在第一次建索引。", "Looked at the search: building its index the first time is slow."),
			"t_margin": w("等设计那边定留白的大小。", "Design has yet to settle the margins."),
		}
		add("t_search", w("设置页搜索变慢", "Settings search got slow"), protocol.Blocked, 2*time.Hour, "progress", quiet["t_search"], protocol.TaskTruth{State: protocol.TruthStopped})
		add("t_margin", w("导出图片时留白不对", "Exported pictures have the wrong margins"), protocol.NeedsYou, 3*time.Hour, "blocked", quiet["t_margin"], protocol.TaskTruth{State: protocol.TruthStopped})
		app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: cards, Truth: th}})
		app.Route = RouteOnHand
		tt := ui.NewTesterWith(app.View, 1400, 820, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		app.winW = 1400
		tt.SetDark(lang == i18n.EN)
		tt.Frame()
		tt.Advance(time.Second)
		tt.Frame()
		saidShot(t, tt, "rests-list-"+string(lang)+"-1400")
		// The ways on of a stop nobody has to answer come with the pointer; the row stays as tall.
		tt.Move(900, 395)
		tt.Advance(time.Second)
		tt.Frame()
		saidShot(t, tt, "rests-list-hover-"+string(lang)+"-1400")
		for id, last := range quiet {
			if app.signOf(app.S.Task(id)) != signStopped || app.waitsForYou(app.S.Task(id)) {
				t.Errorf("%s %s: sign %v", lang, id, app.signOf(app.S.Task(id)))
			}
			if want := app.L.T("onhand.wait.rests", last); !hasText(tt, want) {
				t.Errorf("%s: no %q in %q", lang, want, tt.Texts())
			}
		}
		if n := app.stateCounts(app.S.Board(), "")[0]; n != 1 {
			t.Errorf("%s: %d need you", lang, n)
		}
	}
}
