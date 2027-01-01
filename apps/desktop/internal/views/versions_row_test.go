package views

import (
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D167, the author's Settings › 更新和关于 › 各台电脑上的 Ducter on 0.0.7.
func versionsApp(t *testing.T, devices ...protocol.DeviceView) (*App, *ui.Tester, *[]any) {
	t.Helper()
	app, sent := iaApp(t, i18n.ZH)
	app.Receive(protocol.ServerFrame{T: "devices", Devices: devices})
	app.Receive(protocol.ServerFrame{T: "settings", Settings: &protocol.Settings{}})
	app.openTab(TabAbout)
	tt := ui.NewTesterWith(app.View, 1280, 1800, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	return app, tt, sent
}

// D556: 检查更新, and 在查… in its place while it asks, sits in the card's last
// row beside the night switch, at its right: never in the home's row, where it
// pushed the home's version off the edge every other version ends on, and
// never on a line of its own.
func TestCheckingSitsBesideTheNightSwitch(t *testing.T) {
	at := time.Now().Add(-3 * time.Hour).UTC().Format(time.RFC3339)
	_, tt, _ := versionsApp(t,
		protocol.DeviceView{ID: "hel", Name: "hel", Kind: "server", Home: true, State: protocol.DeviceAwake, Version: "0.0.7",
			Update: &protocol.DeviceUpdate{Current: "0.0.7", Latest: "0.0.7", How: "self", CheckedAt: at}},
		protocol.DeviceView{ID: "w1", Name: "Siweis-MacBook-Pro", Kind: "laptop", State: protocol.DeviceAwake, Version: "0.0.7",
			Update: &protocol.DeviceUpdate{Current: "0.0.7", Latest: "0.0.7", How: "app", CheckedAt: at}},
	)
	name, _ := tt.Find("hel")
	mac, _ := tt.Find("Siweis-MacBook-Pro")
	night, _ := tt.Find("自动更新")
	beside := func(what string, r ui.Rect) {
		t.Helper()
		if !(r.Y > mac.Y && r.Y > night.Y-24 && r.Y < night.Y+48) {
			t.Errorf("%s at y=%v: not in the night switch's row (hel %v, the Mac %v, night %v)", what, r.Y, name.Y, mac.Y, night.Y)
		}
		if r.X < name.X+300 {
			t.Errorf("%s at x=%v: not at the row's right (name at %v)", what, r.X, name.X)
		}
	}
	check, ok := tt.Find("检查更新")
	if !ok {
		t.Fatalf("no 检查更新 in %q", tt.Texts())
	}
	beside("检查更新", check)
	if err := tt.Click("检查更新"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if hasText(tt, "检查更新") {
		t.Error("Check now stays while it asks")
	}
	checking, ok := tt.Find("正在检查…")
	if !ok {
		t.Fatalf("no 正在检查… in %q", tt.Texts())
	}
	beside("在查…", checking)
}

// 没更新成 shows only while the device still runs what it started from;
// tapped, it says why and the one next step under the row.
func TestFailedSaysWhyOnTapAndNeverOnTheTarget(t *testing.T) {
	failed := func(current string) protocol.DeviceView {
		return protocol.DeviceView{ID: "hel", Name: "hel", Kind: "server", Home: true, State: protocol.DeviceAwake, Version: current,
			Update: &protocol.DeviceUpdate{Current: current, Latest: "0.0.7", Available: current != "0.0.7", How: "self",
				Phase: "failed", From: "0.0.6", To: "0.0.7", Reason: "health", RolledBack: true, Detail: "0.0.7 didn't answer within 180 s"}}
	}
	_, tt, _ := versionsApp(t, failed("0.0.7"))
	if hasText(tt, "没能更新") || hasText(tt, "没能更新，已经换回 0.0.6") {
		t.Fatalf("on 0.0.7, it says it didn't update: %q", tt.Texts())
	}

	_, tt, sent := versionsApp(t, failed("0.0.6"))
	line := "没能更新，已经换回 0.0.6"
	if !hasText(tt, line) {
		t.Fatalf("no %q in %q", line, tt.Texts())
	}
	why := "那个版本在这里没能跑起来，所以换回了原来的。可以再试一次。"
	if hasText(tt, why) {
		t.Fatal("the why shows before the tap")
	}
	if err := tt.Click(line + ", hel"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if !hasText(tt, why) || !hasText(tt, "0.0.7 didn't answer within 180 s") {
		t.Fatalf("tapped: no why in %q", tt.Texts())
	}
	*sent = nil
	if err := tt.Click("再试一次"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	asked := false
	for _, f := range *sent {
		if r, ok := f.(protocol.DeviceUpdateReq); ok && r.Device == "hel" && !r.Check {
			asked = true
		}
	}
	if !asked {
		t.Errorf("Try again sent %v", *sent)
	}
}

// D690 (#280): every computer that can't be updated from here says why on its row with the one
// line to run (copyable); a Windows worker (how self) and a remote Mac app that can ask its app
// (D187) get the button; the night switch names the computers it covers.
func versionsRow(t *testing.T, devices ...protocol.DeviceView) (*App, *ui.Tester) {
	t.Helper()
	app, _ := iaApp(t, i18n.ZH)
	app.Receive(protocol.ServerFrame{T: "devices", Devices: devices})
	app.Receive(protocol.ServerFrame{T: "settings", Settings: &protocol.Settings{Quiet: &protocol.QuietHours{Start: "23:00", End: "08:00"}}})
	app.openTab(TabAbout)
	tt := ui.NewTesterWith(app.View, 1280, 2600, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	return app, tt
}

const homeRow = "hel"

func TestCantUpdateRowsSayWhyAndTheLine(t *testing.T) {
	at := time.Now().Add(-3 * time.Hour).UTC().Format(time.RFC3339)
	behind := func(id, name, platform, how string, extra ...func(*protocol.DeviceView)) protocol.DeviceView {
		d := protocol.DeviceView{ID: id, Name: name, Kind: "laptop", Platform: platform, State: protocol.DeviceAwake, Version: "0.1.108",
			Update: &protocol.DeviceUpdate{Current: "0.1.108", Latest: "0.1.109", Available: true, How: how, CheckedAt: at}}
		for _, f := range extra {
			f(&d)
		}
		return d
	}
	app, tt := versionsRow(t,
		protocol.DeviceView{ID: "local", Name: homeRow, Kind: "server", Home: true, State: protocol.DeviceAwake, Version: "0.1.109",
			Update: &protocol.DeviceUpdate{Current: "0.1.109", Latest: "0.1.109", How: "self", CheckedAt: at}},
		behind("w1", "Win Worker", "win32-x64", "self"),
		behind("w2", "Old Win", "win32-x64", "source"),
		behind("s1", "Source box", "linux-x64", "source"),
		behind("m1", "MacBook", "darwin-arm64", "app"),
		behind("m2", "Remote Mac", "darwin-arm64", "app", func(d *protocol.DeviceView) { d.Update.FromHere = true }),
		behind("sleepy", "Sleepy", "win32-x64", "self", func(d *protocol.DeviceView) { d.State = protocol.DeviceAsleep }),
	)
	texts := strings.Join(tt.Texts(), "\n")
	// A Windows worker is self: the one 更新 button, no dead end below.
	if !strings.Contains(texts, "更新，Win Worker") {
		t.Errorf("no 更新 for the Windows worker in %q", texts)
	}
	// An old Windows worker (reported source) says it is too old, and the one line to run, copyable.
	for _, want := range []string{"Old Win 上的 Ducter 太旧", "powershell -NoProfile -Command \"irm https://ducter.ai/install.ps1 | iex\""} {
		if !strings.Contains(texts, want) {
			t.Errorf("no %q in %q", want, texts)
		}
	}
	// A real source checkout says so, with git pull.
	for _, want := range []string{"这份 Ducter 是从源码运行的", "git pull"} {
		if !strings.Contains(texts, want) {
			t.Errorf("no %q in %q", want, texts)
		}
	}
	// Another Mac's app: run the installer line there once (D851: said once, with the line),
	// and its row's button only with fromHere.
	if !strings.Contains(texts, "在它上面运行一次下面这行") || !strings.Contains(texts, "curl -fsSL https://ducter.ai/install.sh | sh") {
		t.Errorf("the other Mac's app doesn't say to open it: %q", texts)
	}
	if !hasText(tt, "Remote Mac") || !hasText(tt, "更新") {
		t.Errorf("a remote Mac app with fromHere has no button: %q", texts)
	}
	// Settings P1 (D900): off, the switch's line describes no night plan; each row says how that
	// computer updates.
	if !strings.Contains(texts, "关着：有新版本时，等你点「更新」再更新。") || strings.Contains(texts, "hel、Win Worker") {
		t.Errorf("the night switch off still describes a night plan: %q", texts)
	}
	// On, it says which computers it covers: the self ones, and which aren't in it.
	app.Receive(protocol.ServerFrame{T: "settings", Settings: &protocol.Settings{AutoUpdate: true, Quiet: &protocol.QuietHours{Start: "23:00", End: "08:00"}}})
	tt.Frame()
	texts = strings.Join(tt.Texts(), "\n")
	for _, want := range []string{"自动更新", "hel、Win Worker", "Sleepy", "不自动更新"} {
		if !strings.Contains(texts, want) {
			t.Errorf("the night switch on doesn't say %q in %q", want, texts)
		}
	}
}
