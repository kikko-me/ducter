package views

import (
	"encoding/json"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// A Ducter in its container image (design/box.md) updates with a new image: About says so once, with
// the line to run, and offers no 更新 for it.
func TestImageUpdateSaysTheLine(t *testing.T) {
	for _, tc := range []struct {
		newImage bool // D1300: it updates itself, but not to a version that needs a newer image
		why      string
	}{{false, "devup.how.image.one"}, {true, "devup.how.newimage.one"}} {
		for _, lg := range []i18n.Lang{i18n.ZH, i18n.EN} {
			imageSaysTheLine(t, lg, tc.newImage, tc.why)
		}
	}
}

func imageSaysTheLine(t *testing.T, lg i18n.Lang, newImage bool, why string) {
	{
		app, sent := iaApp(t, lg)
		app.Receive(protocol.ServerFrame{T: "devices",
			Devices: []protocol.DeviceView{{ID: "local", Name: "NAS", Kind: "server", Home: true, State: protocol.DeviceAwake, Version: "0.1.330",
				Update: &protocol.DeviceUpdate{Current: "0.1.330", Latest: "0.1.331", Available: true, How: "image", NewImage: newImage}}},
			UpdateAll: &protocol.UpdateAllView{NotNow: []protocol.UpdateAllNotNow{{Device: "local", DeviceName: "NAS", Why: "image", Items: 1}}}})
		app.Receive(protocol.ServerFrame{T: "settings", Settings: &protocol.Settings{}})
		app.openTab(TabAbout)
		tt := ui.NewTesterWith(app.View, 1280, 1800, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		tt.Frame()
		for _, w := range []string{updateLineImage, app.L.T("devup.available", "0.1.331"), keepClauses(app.L.T(why, "NAS"))} {
			if !hasText(tt, w) {
				t.Errorf("%s: no %q in %q", lg, w, tt.Texts())
			}
		}
		if hasText(tt, app.L.T("say.about.ok")) {
			t.Errorf("%s: says it is up to date with a new version out", lg)
		}
		if hasText(tt, app.L.T("upall.notnow.other", "NAS")) {
			t.Errorf("%s: said a second time", lg)
		}
		n := len(*sent)
		if err := tt.Click(app.L.T("devup.button")); err == nil && len(*sent) > n {
			t.Errorf("%s: an Update button that can't work sent %#v", lg, (*sent)[len(*sent)-1])
		}
	}
}

// D1300: a version that didn't run in the container: Try again, and the image's line beside it.
func TestTriedInContainerSaysTheLineToo(t *testing.T) {
	for _, lg := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, _ := iaApp(t, lg)
		app.Receive(protocol.ServerFrame{T: "devices",
			Devices: []protocol.DeviceView{{ID: "local", Name: "NAS", Kind: "server", Home: true, State: protocol.DeviceAwake, Version: "0.1.400",
				Update: &protocol.DeviceUpdate{Current: "0.1.400", Latest: "0.1.401", Available: true, How: "self", Tried: true, Phase: "failed", From: "0.1.400", To: "0.1.401", Reason: "health", RolledBack: true}}}})
		app.Receive(protocol.ServerFrame{T: "settings", Settings: &protocol.Settings{}})
		app.OpenDevices()
		app.devState().sel = "local"
		tt := ui.NewTesterWith(app.View, 1280, 1800, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		tt.Frame()
		tt.Frame()
		for _, w := range []string{app.L.T("devup.retry"), keepClauses(app.L.T("devup.tried")), updateLineImage} {
			if !hasText(tt, w) {
				t.Errorf("%s: no %q in %q", lg, w, tt.Texts())
			}
		}
	}
}

// D1232: with an updater beside the container, it says it updates itself at night and when it last
// looked, with nothing owed; the line is behind a tap, and open with why after some nights without.
func TestImageUpdatesAtNight(t *testing.T) {
	now := time.Date(2026, 12, 30, 8, 0, 0, 0, time.UTC)
	missed := func(why string) *protocol.NightUpdater {
		n := &protocol.NightUpdater{}
		if err := json.Unmarshal([]byte(`{"lookedAt":"2026-12-30T04:00:00Z","missed":{"nights":4,"why":"`+why+`"}}`), n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	for _, lg := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, tc := range []struct {
			name   string
			behind bool
			n      *protocol.NightUpdater
			tap    bool // the line needs a tap
			words  []any
		}{
			{"current", false, &protocol.NightUpdater{LookedAt: "2026-12-30T04:00:00Z"}, false, []any{"devup.night"}},
			{"behind", true, &protocol.NightUpdater{LookedAt: "2026-12-30T04:00:00Z"}, true, []any{"devup.night"}},
			{"busy", true, missed("busy"), false, []any{"devup.night.busy", 4}},
			{"other", true, missed("other"), false, []any{"devup.night.other", 4}},
		} {
			for _, dark := range []bool{false, true} {
				theme.UseDarkArt(false)
				app, _ := iaApp(t, lg)
				app.Now = func() time.Time { return now }
				if dark {
					app.T = theme.PebbleDark()
					theme.UseDarkArt(true)
				}
				u := &protocol.DeviceUpdate{Current: "0.1.340", Latest: "0.1.340", How: "image", CheckedAt: "2026-12-30T07:00:00Z", Nightly: tc.n}
				if tc.behind {
					u.Latest, u.Available = "0.1.341", true
				}
				app.Receive(protocol.ServerFrame{T: "devices",
					Devices: []protocol.DeviceView{
						{ID: "local", Name: "NAS", Kind: "server", Home: true, State: protocol.DeviceAwake, Version: "0.1.340", Update: u},
						{ID: "w1", Name: "MacBook Pro", Kind: "laptop", State: protocol.DeviceAwake, Version: "0.1.340", Update: &protocol.DeviceUpdate{Current: "0.1.340", Latest: "0.1.340", How: "self"}},
					}, UpdateAll: &protocol.UpdateAllView{NotNow: []protocol.UpdateAllNotNow{{Device: "local", DeviceName: "NAS", Why: "image", Items: 1}}}})
				app.Receive(protocol.ServerFrame{T: "settings", Settings: &protocol.Settings{AutoUpdate: true}})
				words := app.L.T(tc.words[0].(string), append(tc.words[1:], app.agoLong(tc.n.LookedAt))[0])
				if tc.n.Missed == nil {
					if words = app.nightLooked(tc.n); !strings.Contains(words, "4\u00a0") {
						t.Errorf("%s: the number and its unit may part: %q", lg, words)
					}
				}
				for _, tab := range []string{"about", "devices"} {
					if tab == "about" {
						app.openTab(TabAbout)
					} else {
						app.OpenDevices()
						app.devState().sel = "local"
					}
					app.open = map[string]bool{}
					tt := ui.NewTesterWith(app.View, 1280, 900, ui.TesterOptions{Now: now, Dark: dark, Preferences: ui.Preferences{ReduceMotion: true}})
					tt.Frame()
					tt.Frame()
					at := fmt.Sprintf("%s %s tab %v", lg, tc.name, tab)
					if !hasText(tt, words) {
						t.Errorf("%s: no %q in %q", at, words, tt.Texts())
					}
					if hasText(tt, keepClauses(app.L.T("devup.how.image.one", "NAS"))) || hasText(tt, app.L.T("upall.notnow.other", "NAS")) {
						t.Errorf("%s: also says it can't", at)
					}
					if got := hasText(tt, updateLineImage); got != (tc.behind && !tc.tap) {
						t.Errorf("%s: the line shown before a tap: %v", at, got)
					}
					nightShot(t, tt, fmt.Sprintf("mac-%s-%v-%s-dark=%v", tc.name, tab, lg, dark))
					if tc.tap {
						if err := tt.Click(app.L.T("devup.night.now")); err != nil {
							t.Fatalf("%s: %v in %q", at, err, tt.Texts())
						}
						tt.Frame()
						if !hasText(tt, updateLineImage) {
							t.Errorf("%s: no line after the tap", at)
						}
						nightShot(t, tt, fmt.Sprintf("mac-%s-open-%v-%s-dark=%v", tc.name, tab, lg, dark))
					}
				}
			}
		}
	}
}

func nightShot(t *testing.T, tt *ui.Tester, name string) {
	dir := os.Getenv("DUCTER_NIGHT_SHOTS")
	if dir == "" {
		return
	}
	f, err := os.Create(filepath.Join(dir, name+".png"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, tt.Image()); err != nil {
		t.Fatal(err)
	}
}
