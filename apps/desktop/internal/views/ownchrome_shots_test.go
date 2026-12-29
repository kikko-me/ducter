package views

// D-PENDING-CHROME: a site that turned the server's browser away: the card that says so once, with
// the person's own Chrome as its main button, and Signed-in sites with one row of each state. Run:
//
//	DUCTER_SHOTS_DIR=$PWD/.shots/own-chrome go test ./internal/views -run TestOwnChromeShots
import (
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// The cards' words, as browser/tools.ts whereWords says them.
var ownChromeWords = []struct{ name, zh, en, holdZh, holdEn string }{
	{"refused", "service.example 不接受 hel 上的浏览器。换到 MacBook，在你自己的 Chrome 里接着做？", "service.example doesn't accept the browser on hel. Continue on MacBook, in your own Chrome?", "还是在这里试", "Try here anyway"},
	{"step", "service.example 有一步要你来做：拖动滑块完成验证。换到 MacBook，在你自己的 Chrome 里接着做？", "service.example has a step only you can do: Drag the slider to show you're human. Continue on MacBook, in your own Chrome?", "我在这里做", "I'll do it here"},
	{"asleep", "service.example 不接受 hel 上的浏览器。MacBook 现在没醒：把它打开，再点「换过去」，就在你自己的 Chrome 里接着做。", "service.example doesn't accept the browser on hel. MacBook is asleep: open it, then tap “Move it there” to go on in your own Chrome.", "还是在这里试", "Try here anyway"},
	{"signedout", "通过 Google 登录 service.example 被拒绝了：Google 不接受 hel 上的浏览器。MacBook 上的 Codex 没登录：在那台 Mac 上登录它，再点「换过去」。", "Signing in to service.example through Google was refused: Google doesn't accept the browser on hel. Codex isn't signed in on MacBook: sign it in on that Mac, then tap “Move it there”.", "还是在这里试", "Try here anyway"},
}

func ownChromeCard(t *testing.T, lang i18n.Lang, card int) *App {
	t.Helper()
	app, _ := iaApp(t, lang)
	app.LocaleFixed = true
	say := func(z, e string) string {
		if lang == i18n.ZH {
			return z
		}
		return e
	}
	now := time.Now().UTC()
	at := func(min int) string { return now.Add(time.Duration(min-20) * time.Minute).Format(time.RFC3339) }
	title := say("查这双鞋现在多少钱", "What these shoes cost now")
	c := ownChromeWords[card]
	q := say(c.zh, c.en)
	d := protocol.Decision{DecisionID: "d1", TaskID: "t1", Question: q, GoLabel: say("换过去", "Move it there"), HoldLabel: say(c.holdZh, c.holdEn), DefaultOption: "hold", Reversible: true, Direct: true, SignInWhere: []byte(`{"site":"service.example","url":"https://service.example/item","to":"MacBook","refused":true}`)}
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		protocol.NewEvent(1, at(0), "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: say("帮我看看这双鞋现在多少钱。", "What do these shoes cost now?")}),
		protocol.NewEvent(2, at(1), "default", "channel", protocol.OriginSystem, protocol.KindTaskOpen, protocol.TaskOpen{TaskID: "t1", Title: title, Brief: title, Place: protocol.Place{Kind: "none"}}),
		protocol.NewEvent(3, at(1), "default", "channel", protocol.OriginSystem, protocol.KindDecision, d),
		protocol.NewEvent(4, at(1), "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: protocol.SubjectCard{Key: "task:t1", MsgSeq: 1, Title: title, State: protocol.SubjectWaiting, TaskID: "t1", At: at(1)}}),
	}})
	needs := protocol.TaskTruth{State: protocol.TruthNeedsYou, Needs: "question", WaitsFor: q}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: []protocol.TaskCard{{TaskID: "t1", Title: title, Attention: protocol.NeedsYou, Residency: protocol.Parked, PendingDecisionID: "d1", Truth: &needs}}, Truth: &protocol.OnHandTruth{NeedsYou: []protocol.TruthItem{{TaskTruth: needs, TaskID: "t1"}}, AsOf: 4}, OpenAsks: &protocol.OpenAsks{IDs: []string{"d1"}, AsOf: 4}, Waiters: []protocol.Waiter{}}})
	return app
}

func TestOwnChromeShots(t *testing.T) {
	dir := os.Getenv("DUCTER_SHOTS_DIR")
	if dir == "" {
		t.Skip("DUCTER_SHOTS_DIR not set")
	}
	save := func(name string, tt *ui.Tester) {
		f, err := os.Create(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		if err := png.Encode(f, tt.Image()); err != nil {
			t.Fatal(err)
		}
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, dark := range []bool{false, true} {
			mode := map[bool]string{false: "light", true: "dark"}[dark]
			opt := ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}}
			for card, c := range ownChromeWords {
				for _, w := range []int{1000, 1400} {
					app := ownChromeCard(t, lang, card)
					tt := ui.NewTesterWith(app.View, w, 760, opt)
					tt.SetScale(2)
					tt.SetDark(dark)
					tt.Frame()
					tt.Frame()
					save(fmt.Sprintf("mac-card-%s-%s-%s-%d.png", c.name, lang, mode, w), tt)
				}
			}
			app, _ := iaApp(t, lang)
			app.Status = client.Connected
			app.Receive(serverWith(protocol.DeviceAbility{ID: "web", State: "on", Where: "ducter", Detail: "157.0.8103.38"}))
			app.OpenDevices()
			app.devState().ability = protocol.AbilityWeb
			tt := ui.NewTesterWith(app.View, 1000, 1500, opt)
			tt.SetScale(2)
			tt.SetDark(dark)
			tt.Frame()
			tt.Frame()
			if err := tt.Click(map[i18n.Lang]string{i18n.ZH: "这是做什么的，上网", i18n.EN: "What this does, Browse"}[lang]); err != nil {
				t.Fatal(err)
			}
			ago := func(h int) string { return time.Now().Add(-time.Duration(h) * time.Hour).UTC().Format(time.RFC3339) }
			app.Receive(protocol.ServerFrame{T: "browser_sites", Ready: true, Sites: []protocol.SiteView{
				{Site: "github.com", SignedInAt: ago(50), Cookies: 12, State: "seen"},
				{Site: "xiaohongshu.com", SignedInAt: ago(120), Cookies: 9},
				{Site: "service.example", SignedInAt: ago(2), Cookies: 4, State: "refused"},
				{Site: "appstoreconnect.apple.com", SignedInAt: ago(220), Cookies: 0},
			}})
			tt.Frame()
			tt.Frame()
			save(fmt.Sprintf("mac-sites-%s-%s.png", lang, mode), tt)
		}
	}
}
