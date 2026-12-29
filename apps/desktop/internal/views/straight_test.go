package views

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1194: the person's words went straight to the task that does the work. One
// line under them names it and says whether it has seen them; a press gives
// them to other work. The web draws the same (apps/web/src/asks.tsx).
func straightApp(t *testing.T, lang i18n.Lang) (*App, *[]any) {
	t.Helper()
	app, _ := iaApp(t, lang)
	app.LocaleFixed = true
	sent := &[]any{}
	app.Send = func(v any) error { *sent = append(*sent, v); return nil }
	w := func(zh, en string) string { return appWords(lang, zh, en) }
	page := w("民宿预订页", "Guesthouse booking page")
	line := func(seq int64, phase, state string) protocol.LogEvent {
		return mev(seq+100, 0, "channel", protocol.OriginSystem, protocol.KindAsks, protocol.Asks{MsgSeq: seq, Lines: []protocol.AskLine{{Words: page, TaskID: "t_page", State: state, Straight: phase}}})
	}
	user := func(seq int64, ago time.Duration, text string) protocol.LogEvent {
		return mev(seq, ago, "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: text})
	}
	by := func(seq int64, ago time.Duration, to int64, text string) protocol.LogEvent {
		return mev(seq, ago, "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: text, ReplyTo: to, By: &protocol.ByTask{TaskID: "t_page"}})
	}
	open := func(seq int64, id, title string) []protocol.LogEvent {
		return []protocol.LogEvent{
			mev(seq, time.Hour, "task:"+id, protocol.OriginPartner, protocol.KindTaskOpen, protocol.TaskOpen{TaskID: id, Title: title, Harness: "claude-code", Place: protocol.Place{Kind: "none"}}),
			mev(seq+1, time.Hour, "task:"+id, protocol.OriginSystem, protocol.KindTaskState, protocol.TaskState{TaskID: id, Attention: protocol.Working, Residency: protocol.Hot}),
		}
	}
	evs := append(open(1, "t_page", page), open(3, "t_trip", w("京都五天的行程", "Five days in Kyoto"))...)
	evs = append(evs,
		user(10, 9*time.Minute, w("按钮换成深绿，标题别动", "Make the button dark green, leave the title")),
		by(11, 9*time.Minute, 10, w("好，按钮换成深绿，标题不动。", "Dark green button, title as it is.")),
		user(12, 3*time.Minute, w("现在页面上写的价格是多少？", "What price is on the page now?")),
		user(13, time.Minute, w("手机上看字有点小", "The text is a bit small on a phone")),
		by(14, time.Minute, 10, w("按钮换好了，现在是深绿。", "The button is dark green now.")),
		line(10, "answered", protocol.AskDone), line(12, "read", protocol.AskWorking), line(13, "sent", protocol.AskWorking),
	)
	app.Receive(protocol.ServerFrame{T: "events", Events: evs})
	at := app.Now().Add(-time.Minute).UTC().Format(time.RFC3339)
	for _, id := range []string{"t_page", "t_trip"} {
		task := app.S.Task(id)
		task.Card = &protocol.TaskCard{TaskID: id, Title: store.Task{}.ID, Attention: protocol.Working, UpdatedAt: at, Place: protocol.Place{Kind: "none"}, Harness: "claude-code"}
		task.Card.Title = taskTitle(task)
	}
	return app, sent
}

// helped: that task is deep in a step, so Ducter answers the question (D-PENDING-ANSWER).
func helped(app *App, lang i18n.Lang) {
	page := appWords(lang, "民宿预订页", "Guesthouse booking page")
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{mev(120, 0, "channel", protocol.OriginSystem, protocol.KindAsks, protocol.Asks{MsgSeq: 12, Lines: []protocol.AskLine{{Words: page, TaskID: "t_page", State: protocol.AskWorking, Straight: "read", Helps: true}}})}})
}

func TestStraightLine(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, sent := straightApp(t, lang)
		tt := passedTester(app, 1000, 900, false)
		for _, k := range []string{"straight.sent", "straight.read"} {
			if !hasText(tt, app.L.T(k)) {
				t.Errorf("%s: no %q in %q", lang, app.L.T(k), tt.Texts())
			}
		}
		page := appWords(lang, "民宿预订页", "Guesthouse booking page")
		helped(app, lang)
		tt.Frame()
		if !hasText(tt, app.L.T("straight.helps")) || hasText(tt, app.L.T("straight.read")) {
			t.Errorf("%s: Ducter answers for it: %q", lang, tt.Texts())
		}
		// The answered one gives its line to the next message to the same task.
		if _, ok := tt.Find(spoken(app.L, page, app.L.T("straight.about"))); ok {
			t.Errorf("%s: an answered message keeps its line", lang)
		}
		if err := tt.Click(spoken(app.L, page, app.L.T("straight.sent"), app.L.T("straight.about"))); err != nil {
			t.Fatal(err)
		}
		tt.Frame()
		tt.Frame()
		if err := tt.Click(appWords(lang, "京都五天的行程", "Five days in Kyoto")); err != nil {
			t.Fatalf("%s: %v in %q", lang, err, tt.Texts())
		}
		tt.Frame()
		var got *protocol.StraightMove
		for _, f := range *sent {
			if m, ok := f.(protocol.StraightMove); ok {
				got = &m
			}
		}
		if got == nil || got.MsgSeq != 13 || got.TaskID != "t_trip" {
			t.Errorf("%s: moved %+v", lang, got)
		}
	}
}

// DUCTER_SHOTS=1 DUCTER_SHOTS_DIR=$PWD/../../.shots/straight go test ./internal/views -run StraightShots
func TestStraightShots(t *testing.T) {
	if os.Getenv("DUCTER_SHOTS") == "" {
		t.Skip("DUCTER_SHOTS not set")
	}
	dir := shotsDir(t)
	for _, s := range []struct {
		lang i18n.Lang
		dark bool
		w    int
		menu bool
	}{{i18n.ZH, false, 1000, false}, {i18n.ZH, true, 1000, true}, {i18n.EN, false, 1400, true}, {i18n.EN, true, 1000, false}} {
		app, _ := straightApp(t, s.lang)
		if !s.menu {
			helped(app, s.lang)
		}
		tt := passedTester(app, s.w, 860, s.dark)
		if s.menu {
			page := appWords(s.lang, "民宿预订页", "Guesthouse booking page")
			if err := tt.Click(spoken(app.L, page, app.L.T("straight.read"), app.L.T("straight.about"))); err != nil {
				t.Fatal(err)
			}
			for i := 0; i < 4; i++ {
				tt.Advance(200 * time.Millisecond)
				tt.Frame()
			}
		}
		f, err := os.Create(filepath.Join(dir, "mac-"+string(s.lang)+map[bool]string{true: "-dark", false: "-light"}[s.dark]+".png"))
		if err != nil {
			t.Fatal(err)
		}
		if err := png.Encode(f, tt.Image()); err != nil {
			t.Fatal(err)
		}
		f.Close()
	}
}
