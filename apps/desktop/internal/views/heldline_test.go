package views

import (
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D1274: the line the partner just wrote stands in the waiting row until its
// message comes, without starting the step's time again.
func TestHeldLine(t *testing.T) {
	words := map[i18n.Lang][4]string{
		i18n.ZH: {"#402 又有人留言了", "我去看看 #402 的新留言，该改的先改掉。", "两条留言都改好了，已经推到 #402。", "在想…"},
		i18n.EN: {"Someone commented on #402 again", "I'll read the new comments on #402 and fix what needs fixing.", "Both comments are fixed and pushed to #402.", "Thinking…"},
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, width := range []int{1000, 1400} {
			for _, dark := range []bool{false, true} {
				w := words[lang]
				app, _ := iaApp(t, lang)
				app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{chEv(1, protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: w[0]})}})
				now := time.Now().UTC().Format(time.RFC3339)
				act := func(step, saying string) {
					app.Receive(protocol.ServerFrame{T: "activity", Activity: &protocol.PartnerActivity{Step: step, Saying: saying, Since: now, StepSince: now}})
				}
				clock := time.Now()
				app.Now = func() time.Time { return clock }
				tt := ui.NewTesterWith(app.View, width, 820, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
				tt.SetDark(dark)
				frame := func(name string) {
					clock = clock.Add(2 * time.Second) // past the words' dwell and their entrance
					tt.Frame()
					clock = clock.Add(time.Second)
					tt.Advance(time.Second) // the ground fades to dark on the window's own clock
					tt.Frame()
					dir := os.Getenv("DUCTER_HELD_SHOTS")
					if dir == "" {
						return
					}
					mode := "light"
					if dark {
						mode = "dark"
					}
					f, err := os.Create(filepath.Join(dir, "mac-"+string(lang)+"-"+itoa(int64(width))+"-"+mode+"-"+name+".png"))
					if err != nil {
						t.Fatal(err)
					}
					defer f.Close()
					if err := png.Encode(f, tt.Image()); err != nil {
						t.Fatal(err)
					}
				}
				act("thinking", "")
				frame("1-thinking")
				if g := app.T.Bg; tt.Image().RGBAAt(width/2, 600) != (color.RGBA{g.R, g.G, g.B, 255}) {
					t.Fatalf("the page is not on the theme's ground")
				}
				if !hasText(tt, w[3]) {
					t.Fatalf("no waiting line: %q", tt.Texts())
				}
				idle, busy := app.L.T("header.summary.none"), app.L.T("header.summary.turn")
				if !hasText(tt, busy) || hasText(tt, idle) {
					t.Errorf("the header says nothing is on while it works: %q", tt.Texts())
				}
				at := app.S.ActivityAt
				act("thinking", w[1])
				frame("2-saying")
				if !hasText(tt, w[1]) || hasText(tt, w[3]) {
					t.Errorf("the held line isn't the waiting line: %q", tt.Texts())
				}
				if !app.S.ActivityAt.Equal(at) {
					t.Error("the held line started the step's time again")
				}
				app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{chEv(2, protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: w[2], ReplyTo: 1})}})
				app.Receive(protocol.ServerFrame{T: "activity"})
				frame("3-reply")
				if hasText(tt, w[1]) || !hasText(tt, w[2]) || !hasText(tt, idle) {
					t.Errorf("the held line stays after its message: %q", tt.Texts())
				}
			}
		}
	}
}
