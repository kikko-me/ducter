package views

// research/349: the Mac app walked as somebody who works in it all day, against the made-up board of
// apps/web/demo-conductor.ts. Shots, and where each key leads. A live run only:
//
//	DUCTER_CONDUCTOR_URL=ws://127.0.0.1:7349/ws DUCTER_SHOTS=1 DUCTER_SHOTS_DIR=<repo>/.shots/conductor-up/now \
//	  go test ./internal/views -run ConductorWalk -v

import (
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
)

func TestConductorWalk(t *testing.T) {
	url := os.Getenv("DUCTER_CONDUCTOR_URL")
	if url == "" {
		t.Skip("DUCTER_CONDUCTOR_URL not set")
	}
	h := newLive(t, url, i18n.ZH)
	h.app.LocaleFixed, h.app.L = true, i18n.New(i18n.ZH)
	h.app.Local.SetAppearance("light")
	size := func(w, hh int) {
		h.tt = ui.NewTesterWith(h.app.View, w, hh, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		h.tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
	}
	rest := func() { quiet(h, 500*time.Millisecond); h.tt.Frame() }
	at := func(what string) {
		title := ""
		if x := h.app.S.Task(h.app.TaskID); x != nil && h.app.Route == RouteTask {
			title = x.Title()
		}
		t.Logf("%-28s route=%v task=%s %s", what, h.app.Route, h.app.TaskID, title)
	}
	key := func(what string, m ui.Modifiers, k ui.Key) { h.tt.Key(m, k); rest(); at(what) }
	size(1400, 900)
	rest()
	h.app.Route = RouteOnHand
	rest()
	h.shot("mac-all-1400")
	for i := 0; i < 4; i++ {
		key("cmd J", ui.Cmd, ui.KeyJ)
	}
	h.shot("mac-next")
	key("esc", 0, ui.KeyEscape)
	h.app.OpenTask("sign")
	rest()
	h.shot("mac-sign")
	key("opt cmd B", ui.Cmd|ui.Alt, ui.KeyB)
	h.shot("mac-bench")
	if err := h.tt.Click("src/auth/signin.ts"); err != nil {
		t.Log(err)
	}
	rest()
	h.shot("mac-diff")
	key("opt cmd B", ui.Cmd|ui.Alt, ui.KeyB)
	h.app.OpenTask("sync")
	rest()
	h.shot("mac-sync")
	h.app.OpenTask("db")
	rest()
	key("esc on a task at work", 0, ui.KeyEscape)
	h.shot("mac-esc")
	h.app.OpenBeside("gate")
	rest()
	h.shot("mac-beside")
	h.app.Route = RouteOnHand
	rest()
	key("cmd K", ui.Cmd, ui.KeyK)
	h.tt.Type("提醒")
	rest()
	h.shot("mac-find")
	h.tt.Key(0, ui.KeyEscape)
	rest()
	key("cmd N", ui.Cmd, ui.KeyN)
	h.shot("mac-new")
	h.tt.Key(0, ui.KeyEscape)
	rest()
	h.app.Route = RouteOnHand
	size(1000, 800)
	rest()
	h.shot("mac-all-1000")
	t.Log(strings.Join(h.tt.Texts(), " | "))
}

// D1276's first part on the Mac, for the before and after: each language, light and dark, 1000 and 1400. What an
// older build doesn't have is logged as missing. The native menus are logged, since they aren't drawn in the window.
func TestConductorStepOne(t *testing.T) {
	url := os.Getenv("DUCTER_CONDUCTOR_URL")
	if url == "" {
		t.Skip("DUCTER_CONDUCTOR_URL not set")
	}
	lang, tag := i18n.ZH, "zh"
	if os.Getenv("DUCTER_CONDUCTOR_LANG") == "en" {
		lang, tag = i18n.EN, "en"
	}
	for _, look := range []string{"light", "dark"} {
		for _, w := range []int{1400, 1000} {
			h := newLive(t, url, lang)
			h.app.LocaleFixed, h.app.L = true, i18n.New(lang)
			h.app.Local.SetAppearance(look)
			h.tt = ui.NewTesterWith(h.app.View, w, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
			h.tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
			rest := func() { quiet(h, 500*time.Millisecond); h.tt.Frame() }
			n := 0
			shot := func(what string) { n++; rest(); h.shot(fmt.Sprintf("mac-%s-%d-%s-%d-%s", tag, w, look, n, what)) }
			press := func(s string) {
				if err := h.tt.Click(s); err != nil {
					t.Logf("%s %d %s MISSING %v", tag, w, look, err)
				}
				rest()
			}
			rest()
			h.app.Route = RouteOnHand
			shot("tasks")
			for i := 0; i < 3; i++ {
				h.tt.Key(ui.Cmd, ui.KeyJ)
				rest()
				quiet(h, 1700*time.Millisecond)
				shot("next-" + h.app.TaskID)
			}
			h.app.OpenTask("db")
			shot("working")
			press(h.app.L.T("task.more"))
			t.Logf("%s head menu %q", tag, h.tt.Menu())
			if err := h.tt.ChooseMenuItem(h.app.L.T("sidebar.task.rename")); err != nil {
				t.Log("MISSING", err)
			}
			shot("rename")
			h.tt.Key(0, ui.KeyEscape)
			rest()
			press(h.app.L.T("task.more"))
			if err := h.tt.ChooseMenuItem(h.app.L.T("pal.act.redo")); err != nil {
				t.Log("MISSING", err)
			}
			shot("step")
			h.tt.Key(0, ui.KeyEscape)
			rest()
			h.tt.Key(0, ui.KeyEscape)
			rest()
			shot("esc")
			for i := 0; i < 4 && h.app.TaskID != "sign"; i++ {
				h.tt.Key(ui.Cmd, ui.KeyJ)
				rest()
			}
			quiet(h, 1700*time.Millisecond)
			h.tt.Key(0, ui.KeyEnter)
			shot("answered")
		}
	}
}

// TestConductorStepTwo shoots All tasks in a window tall enough for what several tasks wait for together (D1280).
func TestConductorStepTwo(t *testing.T) {
	url := os.Getenv("DUCTER_CONDUCTOR_URL")
	if url == "" {
		t.Skip("DUCTER_CONDUCTOR_URL not set")
	}
	lang, tag := i18n.ZH, "zh"
	if os.Getenv("DUCTER_CONDUCTOR_LANG") == "en" {
		lang, tag = i18n.EN, "en"
	}
	tall := 1900
	if os.Getenv("DUCTER_CONDUCTOR_LONG") != "" { // a home with waits of days (DEMO_LONG)
		tall = 2800
	}
	for _, look := range []string{"light", "dark"} {
		for _, w := range []int{1400, 1000} {
			h := newLive(t, url, lang)
			h.app.LocaleFixed, h.app.L = true, i18n.New(lang)
			h.app.Local.SetAppearance(look)
			h.tt = ui.NewTesterWith(h.app.View, w, tall, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
			h.tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
			quiet(h, 500*time.Millisecond)
			h.app.Route = RouteOnHand
			quiet(h, 900*time.Millisecond)
			h.tt.Frame()
			h.shot(fmt.Sprintf("mac-%s-%d-%s-causes", tag, w, look))
			h.tt.SetSize(w, 900)
			h.app.OpenTask("sync")
			quiet(h, 1500*time.Millisecond)
			h.tt.Frame()
			h.shot(fmt.Sprintf("mac-%s-%d-%s-task", tag, w, look))
		}
	}
}
