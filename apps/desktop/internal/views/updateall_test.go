package views

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/update"
)

// D224: 全部更新 / Update all on Settings › 更新和关于, from the home's plan.

func uaDevices() []protocol.DeviceView {
	return []protocol.DeviceView{
		{ID: "local", Name: "hel", Kind: "server", Home: true, State: protocol.DeviceAwake, Version: "0.0.30",
			Update: &protocol.DeviceUpdate{Current: "0.0.30", Latest: "0.0.31", Available: true, How: "self"}},
		{ID: "w1", Name: "mini", Kind: "mini", State: protocol.DeviceAwake, Version: "0.0.30",
			Update: &protocol.DeviceUpdate{Current: "0.0.30", Latest: "0.0.31", Available: true, How: "self"}},
	}
}

func uaItems() []protocol.UpdateAllItem {
	at := time.Now().UTC().Format(time.RFC3339)
	return []protocol.UpdateAllItem{
		{Key: "ducter:local", Kind: "ducter", Device: "local", DeviceName: "hel", From: "0.0.30", To: "0.0.31", State: "queued", At: at},
		{Key: "ducter:w1", Kind: "ducter", Device: "w1", DeviceName: "mini", From: "0.0.30", To: "0.0.31", State: "queued", At: at},
		{Key: "agent:local:claude-code", Kind: "agent", Device: "local", DeviceName: "hel", Harness: "claude-code", From: "2.1.319", To: "2.1.322", State: "queued", At: at},
		{Key: "agent:w1:codex", Kind: "agent", Device: "w1", DeviceName: "mini", Harness: "codex", From: "0.160.0", To: "0.167.0", State: "queued", At: at},
	}
}

func uaApp(t *testing.T, lang i18n.Lang, ua *protocol.UpdateAllView, auto bool) (*App, *ui.Tester, *[]any) {
	t.Helper()
	app, sent := iaApp(t, lang)
	app.Receive(protocol.ServerFrame{T: "devices", Devices: uaDevices(), UpdateAll: ua})
	app.Receive(protocol.ServerFrame{T: "settings", Settings: &protocol.Settings{AutoUpdate: auto}})
	app.openTab(TabAbout)
	tt := ui.NewTesterWith(app.View, 1280, 1800, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	return app, tt, sent
}

func TestUpdateAllOffer(t *testing.T) {
	_, tt, sent := uaApp(t, i18n.ZH, &protocol.UpdateAllView{Offer: uaItems(), NotNow: []protocol.UpdateAllNotNow{{Device: "w2", DeviceName: "MacBook", Why: "offline", Items: 2}}}, false)
	// Batch C: one hero line, the same words as the need's, instead of a count title.
	for _, w := range []string{"有 4 项更新可以装。", "hel 上的 Ducter", "mini 上的 Codex", "2.1.319 → 2.1.322",
		"MacBook 现在连不上，醒来后再更新。", "先更新 hel，再更新其他电脑，最后是各台电脑上的 AI。正在做的事不会被打断。"} {
		if !hasText(tt, w) {
			t.Errorf("no %q in %q", w, tt.Texts())
		}
	}
	hero, _ := tt.Find("有 4 项更新可以装。")
	if night, ok := tt.Find("自动更新"); ok && night.Y < hero.Y {
		t.Error("Update all isn't first on the tab")
	}
	if err := tt.Click("全部更新"); err != nil {
		t.Fatal(err)
	}
	last := (*sent)[len(*sent)-1]
	if r, ok := last.(protocol.UpdateAllReq); !ok || r.T != "update_all" || r.Stop || r.Dismiss {
		t.Fatalf("sent %#v", last)
	}
}

func TestUpdateAllNotNowOneLinePerReason(t *testing.T) {
	_, tt, _ := uaApp(t, i18n.ZH, &protocol.UpdateAllView{Offer: uaItems(), NotNow: []protocol.UpdateAllNotNow{
		{Device: "w2", DeviceName: "MacBook", Why: "app_old", Items: 1},
		{Device: "w3", DeviceName: "MacBook Air", Why: "app_old", Items: 1},
		{Device: "w4", DeviceName: "old-mac", Why: "offline", Items: 1},
	}}, false)
	grouped := "MacBook、MacBook Air 上的 Ducter 要在那台 Mac 上各更新一次。"
	if !hasText(tt, grouped) {
		t.Fatalf("no grouped line %q in %q", grouped, tt.Texts())
	}
	// The same sentence once per computer is what this replaces.
	if hasText(tt, "MacBook 上的 Ducter 要在那台 Mac 上更新一次。") {
		t.Error("the same exception once per computer")
	}
	if !hasText(tt, "old-mac 现在连不上，醒来后再更新。") {
		t.Errorf("no offline line in %q", tt.Texts())
	}
	// The order reads before the computers that can't take part (the web's card says the same order).
	order, ok := tt.Find(i18n.New(i18n.ZH).T("upall.order", "hel"))
	if !ok {
		t.Fatalf("no order line in %q", tt.Texts())
	}
	ex, ok := tt.Find(grouped)
	if !ok || order.Y > ex.Y {
		t.Errorf("the order does not come before the exceptions: %v then %v", order.Y, ex.Y)
	}
}

func TestUpdateAllRunningAndFinished(t *testing.T) {
	items := uaItems()
	items[0].State = "done"
	items[1].State, items[1].Phase, items[1].Progress = "running", "downloading", 0.42
	items[2].State, items[2].Busy = "waiting", 2
	plan := &protocol.UpdateAllPlan{ID: "ua-1", By: "user", Items: items}
	_, tt, sent := uaApp(t, i18n.ZH, &protocol.UpdateAllView{Plan: plan}, false)
	for _, w := range []string{"正在全部更新", "已更新到 0.0.31", "等用它的 2 个任务停下", "排队中"} {
		if !hasText(tt, w) {
			t.Errorf("running: no %q in %q", w, tt.Texts())
		}
	}
	if err := tt.Click("停止剩下的"); err != nil {
		t.Fatal(err)
	}
	if r, ok := (*sent)[len(*sent)-1].(protocol.UpdateAllReq); !ok || !r.Stop {
		t.Fatalf("stop sent %#v", (*sent)[len(*sent)-1])
	}

	// Finished with a failure: said, its why on a tap, 再试一次, the switch.
	items = uaItems()
	items[0].State = "failed"
	items[0].Reason, items[0].RolledBack, items[0].Detail = "health", true, "0.0.31 didn't answer within 180 s"
	items[1].State, items[1].Reason, items[1].Detail = "skipped", "home", "hel"
	items[2].State = "done"
	items[3].State = "done"
	done := &protocol.UpdateAllPlan{ID: "ua-2", By: "user", FinishedAt: time.Now().UTC().Format(time.RFC3339), Items: items}
	_, tt, sent = uaApp(t, i18n.ZH, &protocol.UpdateAllView{Plan: done}, false)
	for _, w := range []string{"已更新 2 项，1 项没能更新", "没能更新，已换回 0.0.30", "hel 没能更新，这台保持原版本", "再试一次", "以后自动更新"} {
		if !hasText(tt, w) {
			t.Errorf("finished: no %q in %q", w, tt.Texts())
		}
	}
	why := "那个版本在这里没能跑起来，所以换回了原来的。可以再试一次。"
	if hasText(tt, why) {
		t.Error("the why shows before the tap")
	}
	if err := tt.Click("没能更新，已换回 0.0.30, hel 上的 Ducter"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if !hasText(tt, why) {
		t.Errorf("no why after the tap: %q", tt.Texts())
	}
	if err := tt.Click("完成"); err != nil {
		t.Fatal(err)
	}
	if r, ok := (*sent)[len(*sent)-1].(protocol.UpdateAllReq); !ok || !r.Dismiss {
		t.Fatalf("dismiss sent %#v", (*sent)[len(*sent)-1])
	}
	// The switch shows only while it's off.
	_, tt, _ = uaApp(t, i18n.EN, &protocol.UpdateAllView{Plan: done}, true)
	if hasText(tt, "Keep everything up to date") {
		t.Error("the switch shows while already on")
	}
	if !hasText(tt, "1 updated, 1 didn't") && !hasText(tt, "2 updated, 1 didn't") {
		t.Errorf("en title missing: %q", tt.Texts())
	}
}

func TestUpdateAllSuperseded(t *testing.T) {
	items := uaItems()
	items[0].State = "failed"
	items[1].State, items[1].From, items[1].To = "done", "0.1.264", "0.1.264"
	items[2].State, items[2].Busy = "waiting", 1
	items[3].State, items[3].Reason = "skipped", "stale"
	plan := &protocol.UpdateAllPlan{ID: "old", Items: items, SupersededBy: "0.1.264"}
	offer := uaItems()[:1]
	offer[0].To = plan.SupersededBy
	view := &protocol.UpdateAllView{Plan: plan, Offer: offer}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, tester, sent := uaApp(t, lang, view, false)
		title, stale := "又有新版本 0.1.264 了，这次没更完", "等太久了，未更新"
		dismiss, latest := "完成", "更新到最新版"
		if lang == i18n.EN {
			title, stale = "0.1.264 is out now; this update did not finish", "Waited too long; not updated"
			dismiss, latest = "Done", "Update to latest"
		}
		if !hasText(tester, title) || !hasText(tester, stale) || hasText(tester, app.L.T("upall.stop")) {
			t.Fatalf("unexpected outdated banner: %q", tester.Texts())
		}
		if n, running := app.updatesWaiting(); running || n != 1 {
			t.Fatalf("the header still says it is updating: %d %v", n, running)
		}
		if got := app.updAllVersions(&items[1]); got != "0.1.264" {
			t.Fatalf("worker version %q", got)
		}
		for _, label := range []string{latest, dismiss} {
			if err := tester.Click(label); err != nil {
				t.Fatal(err)
			}
			last := (*sent)[len(*sent)-1]
			if req, ok := last.(protocol.UpdateAllReq); !ok || req.T != "update_all" || req.Stop || req.Dismiss != (label == dismiss) {
				t.Fatalf("%s sent %#v", label, last)
			}
		}
	}
	items[0].State = "running"
	plan.SupersededBy = ""
	_, tester, _ := uaApp(t, i18n.ZH, view, false)
	if hasText(tester, "更新到最新版") || hasText(tester, "完成") || !hasText(tester, "停止剩下的") {
		t.Fatalf("a running step must block replacement: %q", tester.Texts())
	}
}

func TestUpdateAllHiddenWithNothing(t *testing.T) {
	_, tt, _ := uaApp(t, i18n.ZH, &protocol.UpdateAllView{}, false)
	if hasText(tt, "全部更新") || hasText(tt, "正在全部更新") {
		t.Errorf("the card shows with nothing behind: %q", tt.Texts())
	}
}

// This app's own step: listed last when it talks to a home elsewhere; it
// fetches at the tap, and restarts once, for the plan this window started,
// when nothing in it is mid-way.
func TestUpdateAllOwnAppStep(t *testing.T) {
	app, _ := iaApp(t, i18n.ZH)
	app.URL = "wss://hel.example.com/ws"
	fu := &fakeUpdates{st: update.Status{State: update.UpToDate, Current: "0.0.30"}}
	app.Updates = fu
	restarted := 0
	app.RestartToUpdate = func() { restarted++ }
	app.Receive(protocol.ServerFrame{T: "devices", Devices: uaDevices(), UpdateAll: &protocol.UpdateAllView{Offer: uaItems()[:1]}})
	if own := app.ownAppStep(); !own.show || own.ready || own.to != "0.0.31" {
		t.Fatalf("own step %+v", own)
	}
	app.startUpdateAll()
	time.Sleep(50 * time.Millisecond)
	if len(fu.hints) != 1 || fu.hints[0] != "0.0.31" {
		t.Fatalf("hints %v", fu.hints)
	}
	app.Receive(protocol.ServerFrame{T: "update_all_result", OK: true, ID: "ua-1"})
	fu.st = update.Status{State: update.Ready, Current: "0.0.30", Version: "0.0.31"}
	items := uaItems()[:2]
	items[0].State = "running"
	app.Receive(protocol.ServerFrame{T: "devices", Devices: uaDevices(), UpdateAll: &protocol.UpdateAllView{Plan: &protocol.UpdateAllPlan{ID: "ua-1", By: "user", Items: items}}})
	if restarted != 0 {
		t.Fatal("restarted while the home's step runs")
	}
	items[0].State, items[1].State = "done", "done"
	app.Receive(protocol.ServerFrame{T: "devices", Devices: uaDevices(), UpdateAll: &protocol.UpdateAllView{Plan: &protocol.UpdateAllPlan{ID: "ua-1", By: "user", Items: items, SupersededBy: "0.0.32"}}})
	app.restartForPlan()
	if restarted != 0 {
		t.Fatal("restarted for an outdated batch")
	}
	app.Receive(protocol.ServerFrame{T: "devices", Devices: uaDevices(), UpdateAll: &protocol.UpdateAllView{Plan: &protocol.UpdateAllPlan{ID: "ua-1", By: "user", Items: items}}})
	app.Receive(protocol.ServerFrame{T: "devices", Devices: uaDevices(), UpdateAll: &protocol.UpdateAllView{Plan: &protocol.UpdateAllPlan{ID: "ua-1", By: "user", Items: items}}})
	if restarted != 1 {
		t.Fatalf("restarted %d times, want once", restarted)
	}
	// Another client's plan never closes this window.
	app.Receive(protocol.ServerFrame{T: "devices", Devices: uaDevices(), UpdateAll: &protocol.UpdateAllView{Plan: &protocol.UpdateAllPlan{ID: "ua-9", By: "user", Items: items}}})
	if restarted != 1 {
		t.Fatal("restarted for a plan another client started")
	}
	// On this Mac (local), the app is the home's own step: no extra row.
	app.URL = ""
	if app.ownAppStep().show {
		t.Error("a local home lists the app twice")
	}
}

// D227: a step says what it waits on: its computer's Ducter updating, its
// computer to reconnect, or that it was cut off and started again; a step
// cut off twice says why.
func TestUpdateAllWaitWords(t *testing.T) {
	items := uaItems()
	items[0].State = "done"
	items[1].State, items[1].Phase, items[1].Wait = "running", "restarting", "reconnect"
	items[2].State, items[2].Phase, items[2].Retried = "running", "updating", true
	items[3].State, items[3].Wait = "waiting", "ducter"
	plan := &protocol.UpdateAllPlan{ID: "ua-1", By: "user", Items: items}
	_, tt, _ := uaApp(t, i18n.ZH, &protocol.UpdateAllView{Plan: plan}, false)
	for _, w := range []string{"等 mini 重新连上", "刚才被打断了，正在重新更新到 2.1.322", "等 mini 上的 Ducter 更新完"} {
		if !hasText(tt, w) {
			t.Errorf("running: no %q in %q", w, tt.Texts())
		}
	}
	_, tt, _ = uaApp(t, i18n.EN, &protocol.UpdateAllView{Plan: plan}, false)
	for _, w := range []string{"Waiting for mini to reconnect", "Cut off; updating to 2.1.322 again", "Waiting for Ducter on mini to finish updating"} {
		if !hasText(tt, w) {
			t.Errorf("en running: no %q in %q", w, tt.Texts())
		}
	}
	items = uaItems()
	for i := range items {
		items[i].State = "done"
	}
	items[3].State, items[3].Reason, items[3].Retried = "failed", "interrupted", true
	done := &protocol.UpdateAllPlan{ID: "ua-2", By: "user", FinishedAt: time.Now().UTC().Format(time.RFC3339), Items: items}
	app, _, _ := uaApp(t, i18n.ZH, &protocol.UpdateAllView{Plan: done}, false)
	if got := app.updAllWhy(&items[3]); got != "更新时 mini 上的 Ducter 重启了，把它打断了；重新试了一次，还是没更新完。" {
		t.Errorf("why %q", got)
	}
}

// D227: this app's own restart for a plan waits while a step is still to do
// on this Mac, or while an AI agent updates here.
func TestUpdateAllOwnRestartWaitsForThisMac(t *testing.T) {
	app, _ := iaApp(t, i18n.ZH)
	app.URL = "wss://hel.example.com/ws"
	app.ThisComputer = "Siweis-MacBook-Pro"
	fu := &fakeUpdates{st: update.Status{State: update.Ready, Current: "0.0.30", Version: "0.0.31"}}
	app.Updates = fu
	restarted := 0
	app.RestartToUpdate = func() { restarted++ }
	agentsHere := []string{}
	app.AgentUpdating = func() []string { return agentsHere }
	devs := uaDevices()
	devs[1].Computer = "Siweis-MacBook-Pro"
	app.updAllMine = "ua-1"
	items := uaItems()
	items[0].State, items[1].State, items[2].State = "done", "done", "done"
	items[3].State, items[3].Wait = "waiting", "ducter"
	frame := func() {
		app.Receive(protocol.ServerFrame{T: "devices", Devices: devs, UpdateAll: &protocol.UpdateAllView{Plan: &protocol.UpdateAllPlan{ID: "ua-1", By: "user", Items: items}}})
		app.restartForPlan()
	}
	frame()
	if restarted != 0 {
		t.Fatal("restarted while a step on this Mac is still to do")
	}
	items[3].State, items[3].Wait = "done", ""
	agentsHere = []string{"codex"}
	frame()
	if restarted != 0 {
		t.Fatal("restarted while an AI agent updates on this Mac")
	}
	agentsHere = nil
	frame()
	if restarted != 1 {
		t.Fatalf("restarted %d, want once when nothing on this Mac is left", restarted)
	}
}
