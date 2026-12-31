package views

// D1260: a pull request whose checks failed is said with what happens next, quietly; red is for what
// really failed; and no name stands over an empty line. The made-up tasks are the web's too
// (packages/protocol/fixtures/checks-said.json, checks-said-d1260.test.ts).

import (
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

type checksSaid struct {
	Tasks []protocol.TaskCard `json:"tasks"`
	Want  map[string]struct {
		Mark   string   `json:"mark"`
		Ink    string   `json:"ink"`
		Says   string   `json:"says"`
		Opened []string `json:"opened"`
		Head   bool     `json:"head"`
	} `json:"want"`
}

func checksSaidApp(t *testing.T, lang i18n.Lang, change func(*checksSaid)) (*App, checksSaid) {
	t.Helper()
	var f checksSaid
	readStamped(t, "checks-said.json", lang, &f)
	if change != nil {
		change(&f)
	}
	app, _ := iaApp(t, lang)
	app.Status, app.LocaleFixed, app.S.Welcomed = client.Connected, true, true
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: f.Tasks}})
	app.Route = RouteOnHand
	return app, f
}

func TestChecksSaid(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		app, f := checksSaidApp(t, lang, nil)
		for id, w := range f.Want {
			for _, room := range []rowRoom{roomBoard, roomList} {
				s := app.rowSays(app.S.Task(id), rowCtx{room: room, partner: "default"})
				if string(s.mark) != w.Mark || s.tone != w.Ink || s.sentence != w.Says {
					t.Errorf("%s %s: %s %q %q, want %+v", lang, id, s.mark, s.tone, s.sentence, w)
				}
			}
			if got := headChecks(app.S.Task(id)); w.Opened != nil && !slices.Equal(got, w.Opened) {
				t.Errorf("%s: the opened task names %q, want %q", id, got, w.Opened)
			}
			if got := app.storyOf(app.S.Task(id)).words; w.Head && got != w.Says {
				t.Errorf("%s: the opened task's head says %q, want %q", id, got, w.Says)
			}
		}
	}
}

func TestChecksSaidEndsWithTheWork(t *testing.T) {
	app, _ := checksSaidApp(t, i18n.EN, func(f *checksSaid) {
		for i := range f.Tasks {
			if c := &f.Tasks[i]; c.TaskID == "builds" {
				c.Attention, c.Residency, c.Truth.State = protocol.Blocked, "parked", "waiting"
			}
		}
	})
	if s := app.rowSays(app.S.Task("android"), rowCtx{room: roomBoard}); s.sentence != "Some checks failed; nobody is on it yet" {
		t.Errorf("nobody is at work on it: %q", s.sentence)
	}
	s := app.rowSays(app.S.Task("ios"), rowCtx{room: roomSidebar})
	if s.mark != signWaiting || s.sentence != "" || !strings.Contains(strings.Join(s.left, "|"), "#42 Some checks failed") {
		t.Errorf("the sidebar's calm row: %+v", s)
	}
}

// The board, and the opened task with which checks failed.
//
//	DUCTER_SHOTS=1 DUCTER_SHOTS_DIR=$PWD/../../.shots/checks-said go test ./internal/views -run ChecksSaidShots
func TestChecksSaidShots(t *testing.T) {
	if os.Getenv("DUCTER_SHOTS") == "" {
		t.Skip("DUCTER_SHOTS not set")
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, dark := range []bool{false, true} {
			for _, how := range []string{"board", "open", "stopped"} {
				app, _ := checksSaidApp(t, lang, nil)
				mode := "light"
				if dark {
					app.T, mode = theme.PebbleDark(), "dark"
				}
				if how != "board" {
					app.OpenTask(map[string]string{"open": "sync", "stopped": "unsaid"}[how])
					app.infoOpen = true
				}
				tt := ui.NewTesterWith(app.View, 1280, 1100, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
				tt.SetScale(2)
				tt.SetDark(dark)
				tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
				for i := 0; i < 4; i++ {
					tt.Frame()
					tt.Advance(120 * time.Millisecond)
				}
				shotTester(t, tt, "mac-"+how+"-"+string(lang)+"-"+mode)
			}
		}
	}
}
