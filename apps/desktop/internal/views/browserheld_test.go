package views

import (
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// heldApp is a home whose one task waits for the browser of its server (D1230).
func heldApp(t *testing.T, lang i18n.Lang) (*App, string) {
	t.Helper()
	app, _, _ := devicesApp(t, lang, protocol.DeviceAbility{ID: "web", State: "unavailable", Reason: "browser_sandbox", Where: "ducter", Detail: "sudo sh -c 'x'"})
	name := app.S.Devices[0].Name
	line := app.L.T("wait.browser", name)
	truth := protocol.TaskTruth{State: protocol.TruthNeedsYou, Needs: "stopped", WaitsFor: line}
	title := map[i18n.Lang]string{i18n.ZH: "查下周末三家民宿的空房", i18n.EN: "Check three guesthouses"}[lang]
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{
		Tasks: []protocol.TaskCard{{TaskID: "t_web", Title: title, Place: protocol.Place{Kind: "browser"}, Harness: "claude-code",
			Attention: protocol.Blocked, Residency: "warm", Reason: browserHold + name, Truth: &truth}},
		Truth: &protocol.OnHandTruth{NeedsYou: []protocol.TruthItem{{TaskTruth: truth, TaskID: "t_web"}}},
	}})
	return app, name
}

func TestHeldForABrowser(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, _ := heldApp(t, lang)
		items := app.doorItems("")
		if len(items) != 1 {
			t.Fatalf("%s: %d items", lang, len(items))
		}
		if got := app.doorLineWords(items); !strings.Contains(got, map[i18n.Lang]string{i18n.ZH: "在等浏览器", i18n.EN: "is waiting for the browser"}[lang]) {
			t.Errorf("%s: the line over the composer says %q", lang, got)
		}
		app.Route = RouteOnHand
		tt := ui.NewTesterWith(app.View, 1150, 1100, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		tt.Frame()
		tt.Frame()
		for _, w := range tt.Texts() {
			if w != app.L.T("onhand.quiet.go") && w != app.L.T("onhand.line.stopped.one") {
				continue
			}
			t.Errorf("%s: Continue or a stop on a task that waits for a browser: %q", lang, tt.Texts())
		}
		if err := tt.Click(app.L.T("onhand.brief.browser.go")); err != nil {
			t.Fatalf("%s: %v (%q)", lang, err, tt.Texts())
		}
		tt.Frame()
		tt.Frame()
		if app.Route != RouteDevices || !hasText(tt, "sudo sh -c 'x'") {
			t.Errorf("%s: the button opened route %v: %q", lang, app.Route, tt.Texts())
		}
		app.Route = RouteConversation
		if !app.openDoor("") || app.Route != RouteDevices {
			t.Errorf("%s: the count's door opened route %v", lang, app.Route)
		}
	}
}

// A line run with administrator rights is read whole before it is copied: all of it on the card, wrapped inside its box.
func TestSandboxLineShownWhole(t *testing.T) {
	line := `sudo sh -c 'printf "abi <abi/4.0>,\ninclude <tunables/global>\nprofile ducter-chrome /home/ada/.ducter/browser/*/chrome-linux*/chrome flags=(unconfined) {\n  userns,\n}\n" > /etc/apparmor.d/ducter-chrome && apparmor_parser -r /etc/apparmor.d/ducter-chrome'`
	app, _, _ := devicesApp(t, i18n.EN, protocol.DeviceAbility{ID: "web", State: "unavailable", Where: "ducter", Reason: "browser_sandbox", Detail: line})
	app.Route = RouteDevices
	tt := ui.NewTesterWith(app.View, 1000, 1000, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	tt.Frame()
	if !hasText(tt, line) {
		t.Errorf("the line isn't there whole: %q", tt.Texts())
	}
}

// Browse is on, and only the browser a task needs can't start: the card says why, with the line when there is one.
func TestOwnBrowserTroubleOnTheCard(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, where := range []string{"ducter", "chrome"} {
			app, _, _ := devicesApp(t, lang, protocol.DeviceAbility{ID: "web", State: "on", Where: where, Own: &protocol.AbilityOwn{Reason: "browser_start", Detail: "in use on another computer (old)", Line: "rm 'x'"}})
			app.Route = RouteDevices
			tt := ui.NewTesterWith(app.View, 1150, 1100, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
			tt.Frame()
			tt.Frame()
			for _, want := range []string{app.L.T("ability.reason.browser_start", "in use on another computer (old)"), app.L.T("ability.reason.browser_line"), "rm 'x'"} {
				if !hasText(tt, want) {
					t.Errorf("%s, %s: no %q in %q", lang, where, want, tt.Texts())
				}
			}
		}
	}
	// An older Ducter there doesn't look again by itself.
	app, _, _ := devicesApp(t, i18n.EN, protocol.DeviceAbility{ID: "web", State: "unavailable", Where: "ducter", Reason: "browser_sandbox", Detail: "sudo x", Tap: true})
	app.Route = RouteDevices
	tt := ui.NewTesterWith(app.View, 1150, 1100, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	tt.Frame()
	if !hasText(tt, app.L.T("ability.reason.browser_sandbox.tap")) {
		t.Errorf("no word of the tap: %q", tt.Texts())
	}
}
