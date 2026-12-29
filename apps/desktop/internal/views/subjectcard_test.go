package views

import (
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D653 (research/244 rules 1 and 8): one living card per subject under the
// message that started the work: title in words, state in one line, newest
// progress; revised in place, one per subject even when the task later joins
// its hand-off's PR. zh and en, 1000 and 1400 wide, light and dark are walked
// by the shots; this checks the drawn words.

func subjectCardApp(t *testing.T, lang i18n.Lang) *App {
	t.Helper()
	app, _ := iaApp(t, lang)
	app.LocaleFixed = true
	now := time.Now().UTC()
	at := func(min int) string { return now.Add(time.Duration(min-10) * time.Minute).Format(time.RFC3339) }
	evs := []protocol.LogEvent{
		protocol.NewEvent(1, at(0), "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: "官网下载页的下载按钮点不了，帮我修一下。"}),
		protocol.NewEvent(2, at(0), "default", "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: "我去看看下载按钮，修好了告诉你。", ReplyTo: 1}),
		protocol.NewEvent(3, at(1), "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: protocol.SubjectCard{
			Key: "task:fix", MsgSeq: 1, Title: "修官网下载页的下载按钮", State: protocol.SubjectWorking,
			Line: "改好了，在等 CI", TaskID: "fix", At: at(1),
		}}),
		// The hand-off joins the task to its PR: the card's key moves and the one card replaces the first.
		protocol.NewEvent(4, at(2), "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: protocol.SubjectCard{
			Key: "pr:acme/site#578", MsgSeq: 1, Title: "官网下载页的下载按钮", State: protocol.SubjectWaiting,
			Line: "CI 的缓存要不要清掉重跑？", TaskID: "fix", At: at(2),
		}}),
		protocol.NewEvent(5, at(3), "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: protocol.SubjectCard{
			Key: "pr:acme/site#578", MsgSeq: 1, Title: "官网下载页的下载按钮", State: protocol.SubjectDone,
			Line: "PR #578 合并了", Info: "第一次运行用了 102K token。", Took: 17 * 60 * 1000, TaskID: "fix", At: at(3),
		}}),
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: evs})
	return app
}

func TestSubjectCardUnderTheMessage(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app := subjectCardApp(t, lang)
		for _, w := range []int{1000, 1400} {
			tt := ui.NewTesterWith(app.View, w, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
			tt.Frame()
			tt.Frame()
			for _, want := range []string{"官网下载页的下载按钮", app.L.T("subject.done"), "PR #578 合并了", "第一次运行用了 102K token。", app.L.T("task.footer.took", app.duration(17*time.Minute))} {
				if !hasText(tt, want) {
					t.Errorf("%s %d: no %q in %q", lang, w, want, tt.Texts())
				}
			}
			// The card is state, the partner's message is speech: its sentence is never the card's line.
			if hasText(tt, "合并了，线上下载按钮好了。") {
				t.Errorf("%s %d: the partner's sentence came back on the card: %q", lang, w, tt.Texts())
			}
			// One card per subject: the old key's line is gone.
			if hasText(tt, "改好了，在等 CI") {
				t.Errorf("%s %d: the first card was not replaced", lang, w)
			}
			n := 0
			for _, got := range tt.Texts() {
				if got == "官网下载页的下载按钮" {
					n++
				}
			}
			if n != 1 {
				t.Errorf("%s %d: the title is drawn %d times, want 1: %q", lang, w, n, tt.Texts())
			}
		}
	}
}

// A reason that is a code of the runner's is said in words on the card (D-PENDING-BROWSER).
func TestSubjectCardSaysTheWaitInWords(t *testing.T) {
	app := subjectCardApp(t, i18n.EN)
	for _, r := range []string{"browser:mend:studio", "device:asleep:studio", "device:unreachable:studio"} {
		if got := app.subjectLine(r); strings.Contains(got, ":") || !strings.Contains(got, "studio") {
			t.Errorf("%s is said as %q", r, got)
		}
	}
	if got := app.subjectLine("Reading the page"); got != "Reading the page" {
		t.Errorf("its own words changed: %q", got)
	}
}

func TestSubjectCardOpensItsTask(t *testing.T) {
	app := subjectCardApp(t, i18n.ZH)
	tt := ui.NewTesterWith(app.View, 1000, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	tt.Frame()
	if _, ok := tt.Find("官网下载页的下载按钮"); !ok {
		t.Fatalf("no card title: %q", tt.Texts())
	}
	tt.Click("官网下载页的下载按钮: 做完了")
	tt.Frame()
	tt.Frame()
	if app.TaskID != "fix" {
		t.Errorf("the card row did not open its task (task=%q)", app.TaskID)
	}
}

// #329: every task card under a message is a reply target of its own. With
// a mouse, hovering a card shows D256's pebble in the gutter left of that
// card (never on it, never beside its sibling); the pebble and a right
// click reply to that card, naming its key, so core routes the words to its
// task; the composer's imprint is the card's title and state. A click on
// the card still opens its task.
func TestSubjectCardReply(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app := subjectCardApp(t, lang)
		now := time.Now().UTC().Format(time.RFC3339)
		app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
			protocol.NewEvent(6, now, "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: protocol.SubjectCard{
				Key: "task:ttl", MsgSeq: 1, Title: "TTL 测试改成假时钟", State: protocol.SubjectFailed,
				Line: "CI 的 e2e 没过", TaskID: "ttl", At: now,
			}}),
		}})
		tt := ui.NewTesterWith(app.View, 1180, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		tt.Frame()
		tt.Frame()
		word := app.L.T("reply.action")
		if _, ok := tt.Find(word); ok {
			t.Fatalf("%s: a card's pebble shows without a hover", lang)
		}
		first, ok := tt.Find("官网下载页的下载按钮")
		if !ok {
			t.Fatalf("%s: no first card: %q", lang, tt.Texts())
		}
		second, ok := tt.Find("TTL 测试改成假时钟")
		if !ok {
			t.Fatalf("%s: no second card: %q", lang, tt.Texts())
		}
		tt.Move(second.X+second.W/2, second.Y+second.H/2)
		tt.Frame()
		tt.Frame()
		p, ok := tt.Find(word)
		if !ok {
			t.Fatalf("%s: hovering a card shows no %q: %q", lang, word, tt.Texts())
		}
		// In the gutter left of the card, beside the pointed card, not its sibling.
		if p.X+p.W > second.X-4 {
			t.Errorf("%s: the pebble %+v sits on the card %+v", lang, p, second)
		}
		if p.Y < first.Y+first.H || p.Y > second.Y+second.H+24 {
			t.Errorf("%s: the pebble %+v isn't beside the pointed card %+v (first %+v)", lang, p, second, first)
		}
		tt.Move(p.X+p.W/2, p.Y+p.H/2)
		tt.Frame()
		tt.Frame()
		if err := tt.Click(word); err != nil {
			t.Fatal(err)
		}
		tt.Frame()
		rp := app.rp.replying
		if rp == nil || rp.subject != "task:ttl" || rp.seq != 1 || rp.from != "partner" {
			t.Fatalf("%s: the pebble didn't reply to the card: %+v", lang, rp)
		}
		if w := rp.want(); w.Subject != "task:ttl" || w.Seq != 1 || w.Ask != nil {
			t.Fatalf("%s: the reply doesn't name the card: %+v", lang, w)
		}
		if app.Route != RouteConversation || app.TaskID == "ttl" {
			t.Errorf("%s: replying opened the task (route %v)", lang, app.Route)
		}
		// The composer's imprint is the card: its title and its state, then its line.
		n := 0
		for _, s := range tt.Texts() {
			if s == "TTL 测试改成假时钟" {
				n++
			}
		}
		if n < 2 || !hasText(tt, app.L.T("subject.failed")) {
			t.Errorf("%s: the composer doesn't show the card it replies to: %q", lang, tt.Texts())
		}
		app.CancelReply()
		tt.Move(5, 5)
		tt.Frame()
		// A right click on the other card says Reply (never Read aloud), and replies to that card.
		if err := tt.RightClick("官网下载页的下载按钮"); err != nil {
			t.Fatal(err)
		}
		if menu := strings.Join(tt.Menu(), "|"); !strings.Contains(menu, word) || strings.Contains(menu, app.L.T("voice.read")) {
			t.Fatalf("%s: card menu: %q", lang, menu)
		}
		if err := tt.ChooseMenuItem(word); err != nil {
			t.Fatal(err)
		}
		tt.Frame()
		if rp := app.rp.replying; rp == nil || rp.subject != "pr:acme/site#578" {
			t.Fatalf("%s: the menu didn't reply to the card: %+v", lang, rp)
		}
		app.CancelReply()
		// A plain click still opens its task.
		if err := tt.Click("TTL 测试改成假时钟: " + app.L.T("subject.failed")); err != nil {
			t.Fatal(err)
		}
		tt.Frame()
		tt.Frame()
		if app.TaskID != "ttl" {
			t.Errorf("%s: the card row did not open its task (task=%q)", lang, app.TaskID)
		}
	}
}

// #329: a sent reply to a card shows the card as core logged it.
func TestSentReplyToCard(t *testing.T) {
	ref := &protocol.ReplyRef{Seq: 1, From: "partner", Kind: "task", Quote: "修官网下载页", Subject: "task:fix", State: protocol.SubjectFailed, Line: "CI 的 e2e 没过"}
	r := replyOfRef(ref)
	if r.subject != "task:fix" || r.state != protocol.SubjectFailed || r.cardLine != "CI 的 e2e 没过" || r.quote != "修官网下载页" || r.from != "partner" {
		t.Fatalf("%+v", r)
	}
}
