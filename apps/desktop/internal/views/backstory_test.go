package views

// D722 — 前因后果 / How we got here, on the Mac: one quiet line above a needs-you card's
// question, its timeline opened in place, the subject lens (the one conversation folded to this
// subject), an answer that names its question when another question follows it, and the way back
// floating over the list's foot (D1128). The real case, in fake words at real length.

import (
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

type bkCase struct {
	origin, quote, title, short, question, goLabel, said, report, earlier, relay, askedQ, offerQ, offerA, other string
}

var bkCases = map[i18n.Lang]bkCase{
	i18n.ZH: {
		origin:   "我想先看看关键的设计和简报，这是一个大 feature，先别动手。开始前想先确认关键设计、改动前后的差别，以及引入这个机制之后会带来什么影响，再细审 Mem #10545。",
		title:    "细审 Mem #10545：关键设计、改动前后与影响",
		question: "关键设计和改动前后整理好了。可以给这次评审 GitHub 只读权限，补核 PR 状态、讨论和 CI 吗？",
		goLabel:  "给只读权限",
		said:     "我整理好了关键设计和改动前后，还想补核 GitHub 上这个 PR 的状态、讨论和 CI，可以给这次评审只读权限吗？不回的话，13 分钟后我就先按这个办，之后还能改回来。",
		report:   "读完了 Mem 的代码，在设计文档里标出了关键改动，正在整理改动前后的差别。",
		earlier:  "好，继续",
		relay:    "它想问你：先按这个方向整理？",
		askedQ:   "先按这个方向整理？",
		short:    "细审 Mem #10545",
		offerQ:   "你的待办里有 14 个新的，要我开始吗？",
		offerA:   "先不用",
		other:    "顺便把下周的日历也理一下吧，有三个会撞在一起了。",
	},
	i18n.EN: {
		origin:   "I want to see the key design and the brief first. This is a big feature, so don't start yet. Before we begin, I want the key design, the before/after, and what introducing this mechanism will affect — then review Mem #10545 closely.",
		title:    "Review Mem #10545: the key design, before and after, and its impact",
		question: "The key design and the before/after are ready. May the review read GitHub read-only to check the PR's state, discussion and CI?",
		goLabel:  "Give read-only access",
		said:     "I've put the key design and the before/after together, and I'd like to check this PR's state, discussion and CI on GitHub. May this review read it read-only? If you don't reply, I'll go this way in 13 minutes; it can be changed back.",
		report:   "Read Mem's code and marked the key changes in the design doc; the before/after is being put together.",
		earlier:  "Go on",
		relay:    "It asks: put it together this way first?",
		askedQ:   "Put it together this way first?",
		short:    "Review Mem #10545",
		offerQ:   "You have 14 new to-dos. Should I start on them?",
		offerA:   "Not now",
		other:    "Also sort next week's calendar while you're at it; three meetings collide.",
	},
}

// bkNow is when the case was made: its times are read against it, never a later minute.
var bkNow time.Time

// bkApp is the case's conversation: the person's ask, an unrelated to-dos offer answered 先不用,
// then the review's question with its backstory, a partner line, and one unrelated message.
func bkApp(t *testing.T, lang i18n.Lang, width, height int) (*App, *ui.Tester, map[string]int64) {
	t.Helper()
	w := bkCases[lang]
	app, _ := iaApp(t, lang)
	app.Status = client.Connected
	app.LocaleFixed = true
	app.Route = RouteConversation
	now := time.Now()
	bkNow = now
	seqs := map[string]int64{}
	n := int64(0)
	at := func(ago time.Duration, stream string, origin protocol.Origin, kind string, body any) protocol.LogEvent {
		n++
		return protocol.NewEvent(n, now.Add(-ago).UTC().Format(time.RFC3339Nano), "default", stream, origin, kind, body)
	}
	user := at(50*time.Minute, "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: w.origin})
	seqs["origin"] = user.Seq
	offer := at(40*time.Minute, "channel", protocol.OriginPartner, protocol.KindDecision, protocol.Decision{DecisionID: "d_offer", Question: w.offerQ, GoLabel: "开始", DefaultOption: "hold", Reversible: false, Offer: true})
	seqs["offer"] = offer.Seq
	offerA := at(39*time.Minute, "channel", protocol.OriginUser, protocol.KindDecisionResolved, protocol.DecisionResolved{DecisionID: "d_offer", Option: "hold", By: "user", Text: w.offerA})
	seqs["offerA"] = offerA.Seq
	open := at(35*time.Minute, protocol.TaskStream("t_rev"), protocol.OriginPartner, protocol.KindTaskOpen, protocol.TaskOpen{TaskID: "t_rev", Title: w.title, Harness: "codex", Place: protocol.Place{Kind: "none"}, Brief: "…", Language: "zh"})
	seqs["open"] = open.Seq
	gist := at(20*time.Minute, protocol.TaskStream("t_rev"), protocol.OriginTask, protocol.KindReport, protocol.Report{TaskID: "t_rev", State: "progress", Summary: w.report})
	seqs["report"] = gist.Seq
	earlier := at(18*time.Minute, "channel", protocol.OriginUser, protocol.KindDecisionResolved, protocol.DecisionResolved{DecisionID: "d_earlier", Option: "go", By: "user"})
	seqs["earlier"] = earlier.Seq
	relay := at(17*time.Minute, "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: w.relay, DecisionID: "d_earlier"})
	seqs["relay"] = relay.Seq
	back := &protocol.Backstory{
		Key:    "task:t_rev",
		Origin: protocol.BackstoryOrigin{Seq: user.Seq, At: user.TS, Text: w.origin},
		Steps: []protocol.BackstoryStep{
			{Kind: "report", At: gist.TS, Text: w.report},
			{Kind: "answer", At: earlier.TS, Text: w.earlier, Seq: 0},
			{Kind: "ask", At: relay.TS, Text: w.askedQ, Seq: relay.Seq, DecisionID: "d_earlier"},
		},
		Total:  3,
		Thread: []int64{user.Seq, relay.Seq},
	}
	d := at(13*time.Minute, "channel", protocol.OriginSystem, protocol.KindDecision, protocol.Decision{DecisionID: "d_rev", TaskID: "t_rev", Question: w.question, GoLabel: w.goLabel, DefaultOption: "go", Reversible: true, DefaultAt: now.Add(13 * time.Minute).UTC().Format(time.RFC3339Nano), Backstory: back})
	seqs["card"] = d.Seq
	other := at(9*time.Minute, "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: w.other})
	seqs["other"] = other.Seq
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{user, offer, offerA, open, gist, earlier, relay, d, other}})
	tt := ui.NewTesterWith(app.View, width, height, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
	tt.Frame()
	tt.Frame()
	return app, tt, seqs
}

func bkLineLabel(app *App, w bkCase) string {
	quote := app.L.T("backstory.quote", app.whenOf(bkNow.Add(-50*time.Minute).UTC().Format(time.RFC3339Nano)), sayWords(w.origin, 34))
	return spoken(app.L, quote, app.L.T("backstory.steps", 3))
}

func TestBackstoryLineAndTimeline(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		w := bkCases[lang]
		app, tt, _ := bkApp(t, lang, 1100, 1180)
		all := texts(tt)
		if !strings.Contains(all, sayWords(w.origin, 34)) || !strings.Contains(all, app.L.T("backstory.steps", 3)) {
			t.Errorf("%s: the collapsed backstory line doesn't show its quote and count: %q", lang, all)
		}
		if !strings.Contains(all, w.question) {
			t.Errorf("%s: the question is gone under the backstory: %q", lang, all)
		}
		if err := tt.Click(bkLineLabel(app, w)); err != nil {
			t.Fatalf("%s: the backstory line isn't one press: %v", lang, err)
		}
		tt.Frame()
		all = texts(tt)
		for _, want := range []string{sayWords(w.origin, bkStepMax), sayWords(w.report, bkStepMax), w.earlier, app.L.T("backstory.asked", w.askedQ), app.L.T("backstory.lens.open")} {
			if !strings.Contains(all, want) {
				t.Errorf("%s: the opened timeline is missing %q: %q", lang, want, all)
			}
		}
		// each entry its own caption, oldest first, the newest step above the question
		time := app.whenOf(bkNow.Add(-20 * time.Minute).UTC().Format(time.RFC3339Nano))
		if !strings.Contains(all, app.L.T("backstory.lead.task", w.short, time)) {
			t.Errorf("%s: a report step isn't named by its task's short title: %q", lang, all)
		}
		// every entry names who: never 它 / it
		for _, s := range tt.Texts() {
			if strings.HasPrefix(s, "它 ") || strings.HasPrefix(s, "It, ") || strings.HasPrefix(s, "它想问你") {
				t.Errorf("%s: an entry names nobody: %q", lang, s)
			}
		}
		// the middle is silent here (3 steps); the lens's foot is there
		if strings.Contains(all, app.L.T("backstory.middle", 3)) {
			t.Errorf("%s: a short subject counts a middle it doesn't have: %q", lang, all)
		}
	}
}

// D722's rule, held by the shape since D1167: an answer hangs right under its own question, closer
// to it than to the question that follows, so it is never read as the answer to that one.
func TestAnAnswerHangsUnderItsOwnQuestion(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app := ttApp(t, lang)
		tt := ui.NewTesterWith(app.View, 1150, 1240, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		tt.Frame()
		tt.Frame()
		q, _ := tt.Find(app.S.Decisions["d2"].Question)
		a, _ := tt.Find(app.L.T("decision.hold"))
		next, _ := tt.Find(app.S.Decisions["d3"].Question)
		up, down := a.Y-(q.Y+q.H), next.Y-(a.Y+a.H)
		if up <= 0 || down < up+6 {
			t.Errorf("%s: the answer is %.0f under its question and %.0f over the next one", lang, up, down)
		}
	}
}

func TestSubjectLensFoldsEverythingElse(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		w := bkCases[lang]
		app, tt, _ := bkApp(t, lang, 1180, 1180)
		if err := tt.Click(bkLineLabel(app, w)); err != nil {
			t.Fatal(err)
		}
		tt.Frame()
		if err := tt.Click(app.L.T("backstory.lens.open")); err != nil {
			t.Fatalf("%s: the lens isn't one press from the timeline: %v", lang, err)
		}
		tt.Frame()
		all := texts(tt)
		if !strings.Contains(all, app.L.T("backstory.lens.only", sayWords(w.title, 44))) {
			t.Errorf("%s: no chip names the subject the lens shows: %q", lang, all)
		}
		if strings.Contains(all, w.offerQ) || strings.Contains(all, w.other) {
			t.Errorf("%s: another subject's lines stay whole under the lens: %q", lang, all)
		}
		if !strings.Contains(all, app.L.T("conv.lens.folded", 2)) && !strings.Contains(all, app.L.T("conv.lens.folded.one")) {
			t.Errorf("%s: the folded lines aren't counted: %q", lang, all)
		}
		if !strings.Contains(all, w.question) {
			t.Errorf("%s: the lens lost the subject's own question: %q", lang, all)
		}
		tt.Key(0, ui.KeyEscape)
		tt.Frame()
		all = texts(tt)
		if strings.Contains(all, app.L.T("backstory.lens.only", sayWords(w.title, 44))) || !strings.Contains(all, w.offerQ) {
			t.Errorf("%s: Esc didn't leave the lens and restore the conversation: %q", lang, all)
		}
	}
}

func TestBackstoryFitsEveryWidth(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		w := bkCases[lang]
		for _, width := range []int{1000, 1180, 1400} {
			app, tt, _ := bkApp(t, lang, width, 1180)
			for _, text := range tt.Texts() {
				r, ok := tt.Find(text)
				if !ok || r.W == 0 {
					continue
				}
				if r.X < -0.5 || r.X+r.W > float32(width)+0.5 {
					t.Errorf("%s at %d: %q runs past the window (%.1f..%.1f)", lang, width, text, r.X, r.X+r.W)
				}
			}
			q := app.L.T("backstory.quote", app.whenOf(bkNow.Add(-50*time.Minute).UTC().Format(time.RFC3339Nano)), sayWords(w.origin, 34))
			if r, ok := tt.Find(q); !ok || r.H < app.T.XS || r.W < 40 {
				t.Errorf("%s at %d: the backstory line didn't draw at its size (%.1f×%.1f)", lang, width, r.W, r.H)
			}
		}
	}
}

// TestWayBackFloats: the way back stands over the list's foot and takes no
// height: the list is as tall with it as without (D1128).
func TestWayBackFloats(t *testing.T) {
	lang := i18n.ZH
	app, _ := iaApp(t, lang)
	app.Status = client.Connected
	app.Route = RouteConversation
	now := time.Now()
	var evs []protocol.LogEvent
	for i := 0; i < 24; i++ {
		evs = append(evs, protocol.NewEvent(int64(i+1), now.Add(-time.Duration(24-i)*time.Minute).UTC().Format(time.RFC3339Nano), "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: fmt.Sprintf("第 %d 条消息：先把关键设计和改动前后都看一遍，再决定下一步怎么走。", i+1)}))
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: evs})
	for _, width := range []int{1000, 1180, 1400} {
		app.ToLatest()
		tt := ui.NewTesterWith(app.View, width, 620, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
		tt.Frame()
		tt.Frame()
		if _, ok := tt.Find(app.L.T("jump.latest")); ok {
			t.Fatalf("%d: the way back is drawn at the end", width)
		}
		tt.Wheel(float32(width)/2, 300, 0, -900)
		tt.Frame()
		tt.Frame()
		wb, ok := tt.Find(app.L.T("jump.latest"))
		if !ok {
			t.Fatalf("%d: the way back isn't drawn after scrolling up", width)
		}
		// The list reaches the composer under the button: a lane would end it above.
		var list ui.Rect
		for _, e := range tt.AccessAll() {
			if b := e.Bounds; e.Role == ui.RoleList && b.X <= wb.X && b.X+b.W >= wb.X+wb.W && b.H > list.H {
				list = b
			}
		}
		if list.Y+list.H < wb.Y+wb.H {
			t.Errorf("%d: the list ends at %.1f, above the way back's foot %.1f: it took a lane", width, list.Y+list.H, wb.Y+wb.H)
		}
		// D1131: at the end of the reading column, clear of the cards that start at the other side.
		if end := list.X + list.W - max(app.T.S5, (list.W-convWidth)/2); wb.X+wb.W < end-1.5 || wb.X+wb.W > end+1.5 {
			t.Errorf("%d: the way back ends at %.1f, the column at %.1f", width, wb.X+wb.W, end)
		}
		// Only the button takes the pointer: the page beside it still scrolls, all the way down.
		tt.Wheel(wb.X-120, wb.Y+wb.H/2, 0, 4000)
		tt.Frame()
		tt.Frame()
		if _, ok := tt.Find(app.L.T("jump.latest")); ok {
			t.Errorf("%d: the wheel beside the way back doesn't reach the page", width)
		}
		// And a press on the button itself still goes to the newest.
		tt.Wheel(float32(width)/2, 300, 0, -900)
		tt.Frame()
		tt.Frame()
		if err := tt.Click(app.L.T("jump.latest")); err != nil {
			t.Fatalf("%d: %v", width, err)
		}
		for i := 0; i < 90; i++ {
			tt.Frame()
		}
		if _, ok := tt.Find(app.L.T("jump.latest")); ok {
			t.Errorf("%d: a press on the way back didn't go to the newest", width)
		}
	}
}

// TestBackstoryShots: the four states at 1000, 1180 and 1400, zh and en, light and dark, 2x.
//
//	DUCTER_SHOTS=1 DUCTER_SHOTS_DIR=$PWD/.shots/backstory/mac go test ./internal/views -run BackstoryShots
func TestBackstoryShots(t *testing.T) {
	if os.Getenv("DUCTER_SHOTS") == "" {
		t.Skip("set DUCTER_SHOTS=1 to write the shots")
	}
	dir := shotsDir(t)
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		w := bkCases[lang]
		for _, dark := range []bool{false, true} {
			paper := "light"
			if dark {
				paper = "dark"
			}
			for _, width := range []int{1000, 1180, 1400} {
				app, tt, _ := bkApp(t, lang, width, 1180)
				tt.SetScale(2)
				if dark {
					tt.SetDark(true)
					tt.Advance(time.Second) // the appearance, settled
				}
				shot := func(state string) {
					tt.Frame()
					tt.Frame()
					f, err := os.Create(filepath.Join(dir, fmt.Sprintf("mac-%s-%d-%s-%s-%s.png", "after", width, lang, paper, state)))
					if err != nil {
						t.Fatal(err)
					}
					if err := png.Encode(f, tt.Image()); err != nil {
						f.Close()
						t.Fatal(err)
					}
					f.Close()
				}
				shot("collapsed")
				if err := tt.Click(bkLineLabel(app, w)); err == nil {
					shot("opened")
					if err := tt.Click(app.L.T("backstory.lens.open")); err == nil {
						shot("lens")
					}
				}
				// the answer that names its question (the offer is above the review's card)
				tt.Key(0, ui.KeyEscape)
				tt.Frame()
				shot("named")
				// a shorter window scrolled up a little: the way back shows under the review's card
				_, ts, _ := bkApp(t, lang, width, 600)
				ts.SetScale(2)
				if dark {
					ts.SetDark(true)
					ts.Advance(time.Second) // the appearance, settled
				}
				ts.Frame()
				ts.Frame()
				ts.Wheel(float32(width)/2, 300, 0, -120)
				ts.Frame()
				ts.Frame()
				if f, err := os.Create(filepath.Join(dir, fmt.Sprintf("mac-after-%d-%s-%s-scrolled.png", width, lang, paper))); err == nil {
					png.Encode(f, ts.Image())
					f.Close()
				}
			}
		}
	}
}

// TestAnsweredCardKeepsQuiet: the backstory is for a card that still needs the person; once the
// review's question is answered, its line goes (an answered card is history).
func TestAnsweredCardKeepsQuiet(t *testing.T) {
	w := bkCases[i18n.ZH]
	app, tt, _ := bkApp(t, i18n.ZH, 1180, 1180)
	quote := sayWords(w.origin, 34)
	if !strings.Contains(texts(tt), quote) {
		t.Fatalf("the open card has no backstory line: %q", texts(tt))
	}
	ev := protocol.NewEvent(100, time.Now().UTC().Format(time.RFC3339Nano), "default", "channel", protocol.OriginUser, protocol.KindDecisionResolved, protocol.DecisionResolved{DecisionID: "d_rev", Option: "go", By: "user"})
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{ev}})
	tt.Frame()
	tt.Frame()
	if strings.Contains(texts(tt), quote) {
		t.Errorf("an answered card still carries its backstory line: %q", texts(tt))
	}
}

// D1266: a task they opened themselves: its line quotes what they typed there, and there is no bubble to go to.
func TestBackstoryOwnWords(t *testing.T) {
	app, tt, _ := bkApp(t, i18n.EN, 1100, 1180)
	d := app.S.Decisions["d_rev"]
	d.Backstory.Origin = protocol.BackstoryOrigin{At: d.Backstory.Origin.At, Text: "Compare three hydrangeas", Own: true}
	tt.Frame()
	if all := texts(tt); !strings.Contains(all, "Compare three hydrangeas") {
		t.Errorf("the words they opened the task with aren't quoted: %q", all)
	}
	d.Backstory.Origin.Own = false
	tt.Frame()
	if all := texts(tt); strings.Contains(all, "Compare three hydrangeas") {
		t.Errorf("a start nobody said is quoted: %q", all)
	}
}
