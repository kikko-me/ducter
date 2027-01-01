package views

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

func foldAsk(lang i18n.Lang, long bool) protocol.Decision {
	q := map[i18n.Lang]string{
		i18n.ZH: "报名页的改动都做完了：表单少了两步，手机上不再横着滚，旧链接会自动跳到新页。上线以后，正在填旧表单的人要重新填一次，今天到现在有 38 个人开着它。要现在上线，还是等今晚 11 点人少的时候？另外旧表单里有 214 条没寄出的确认信，上线后不会再寄，我可以先把它们寄完，大约要二十分钟，再切过去。",
		i18n.EN: "The sign-up page is done: two fewer steps, no sideways scrolling, and old links lead to the new page. Once it is live, anyone filling in the old form has to start again, and 38 people have it open today. Publish now, or tonight at 11 when it is quiet? There are also 214 confirmation letters the old form never sent; I can send them first, which takes about twenty minutes, and then switch over.",
	}[lang]
	goal := map[i18n.Lang]string{i18n.ZH: "先把 214 封确认信寄完，再在今晚 11 点把新报名页切上线，并把旧链接都转到新页", i18n.EN: "Send the 214 confirmation letters first, then publish the new page tonight at 11"}[lang]
	d := protocol.Decision{DecisionID: "d_page", Question: q, GoLabel: goal, DefaultOption: "hold",
		Look:      &protocol.DecisionLook{Left: []string{"3 forms of the old link don't redirect", "The letters may land in spam"}},
		Untrusted: &protocol.DecisionUntrusted{From: []string{"account"}}}
	if !long {
		d.Question, d.Look, d.Untrusted = "Publish it now?", nil, nil
	}
	return d
}

func foldApp(t *testing.T, lang i18n.Lang, d protocol.Decision, w, h int) (*App, *ui.Tester) {
	app, _ := formApp(t, lang)
	now := time.Now().UTC().Format(time.RFC3339)
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		protocol.NewEvent(6, now, "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: "Keep the old links working"}),
		protocol.NewEvent(7, now, "default", "channel", protocol.OriginSystem, protocol.KindDecision, d),
	}})
	app.Route = RouteConversation
	tt := ui.NewTesterWith(app.View, w, h, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	for range 4 {
		tt.Frame()
		tt.Advance(400 * time.Millisecond)
	}
	return app, tt
}

func TestFoldsAsk(t *testing.T) {
	for _, x := range []struct {
		height, room float32
		lines        int
		extras, want bool
	}{{200, 600, 9, true, false}, {400, 600, 4, false, false}, {400, 600, 4, true, true}, {400, 600, 5, false, true}, {400, 600, 1, true, true}} {
		if got := foldsAsk(x.height, x.room, x.lines, 4, x.extras); got != x.want {
			t.Errorf("%+v: %v", x, got)
		}
	}
	if a, b := wordLines(strings.Repeat("字", 40), 16, 320), wordLines("a\nb", 16, 320); a != 2 || b != 2 {
		t.Errorf("lines: %d %d", a, b)
	}
}

// Said short in a small window, whole at a press, its kinds named over the Go; a short one as it was.
func TestLongAskSaidShort(t *testing.T) {
	app, tt := foldApp(t, i18n.EN, foldAsk(i18n.EN, true), 860, 580)
	if !app.open["ask-fold:d_page"] || !hasText(tt, "Independent check: 2 left") || !hasText(tt, "From an email or document") || hasText(tt, "The letters may land in spam") {
		t.Fatalf("not said short: fold %v", app.open["ask-fold:d_page"])
	}
	r, _ := tt.Find("Read it all")
	tt.ClickAt(r.X+r.W/2, r.Y+r.H/2)
	for range 4 {
		tt.Frame()
		tt.Advance(100 * time.Millisecond)
	}
	if !hasText(tt, "The letters may land in spam") {
		t.Fatal("the rest didn't open")
	}
	if q, ok := tt.Find(foldAsk(i18n.EN, true).Question); !ok || q.Y < ChromeH {
		t.Fatalf("opened, its first words are out of sight: %v %v", q, ok)
	}
	_, tt = foldApp(t, i18n.EN, foldAsk(i18n.EN, false), 860, 580)
	if hasText(tt, "Read it all") {
		t.Fatal("a short question got the row")
	}
}

// The same on every surface and in every state: in the conversation, in its task and in Tasks; folded, opened, never folded. Either
// all a Go does is on the card, or the card has no Go.
func TestEveryGoSaysAllItDoes(t *testing.T) {
	long := "Send the 214 confirmation letters first, then publish the new page tonight at 11, and lead every old link to it"
	for _, label := range []string{"Publish", long, strings.TrimSpace(strings.Repeat(long+", ", 30)), "Go"} {
		for _, q := range []string{"Is this what you want?", foldAsk(i18n.EN, true).Question} {
			for _, at := range []string{"conv", "task", "tasks"} {
				for _, whole := range []bool{false, true} {
					d := foldAsk(i18n.EN, false)
					d.Question, d.GoLabel, d.TaskID, d.Direct = q, label, "t_page", true
					app, tt := foldApp(t, i18n.EN, d, 380, 900)
					now := app.Now().UTC().Format(time.RFC3339)
					app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
						protocol.NewEvent(8, now, "default", "task:t_page", protocol.OriginPartner, protocol.KindTaskOpen, protocol.TaskOpen{TaskID: "t_page", Title: "Make the sign-up page shorter", Harness: "codex"}),
					}})
					app.open["ask-whole:d_page"] = whole
					switch at {
					case "task":
						app.OpenTask("t_page")
					case "tasks":
						app.Route = RouteOnHand
					}
					for range 4 {
						tt.Frame()
						tt.Advance(400 * time.Millisecond)
					}
					_, plain := tt.Find("Go")
					_, own := tt.Find(label)
					says := own && label != "Go" || hasText(tt, "Go means: "+label)
					name := fmt.Sprintf("%s, %q, %d letters asked, opened %v", at, clipQuote(label, 20), len(q), whole)
					switch {
					case plain && label != "Go" && !says:
						t.Errorf("%s: a Go, and what it does stands nowhere", name)
					case plain && label == "Go" && !hasText(tt, q):
						t.Errorf("%s: a Go that names nothing, and not all of the question", name)
					case at == "conv" && !plain && !says && !hasText(tt, app.L.T("ask.rest.first")):
						t.Errorf("%s: neither a Go nor why there is none", name)
					}
				}
			}
		}
	}
}

// The web's lastQuestion and this one go by the same cases.
func TestLastQuestion(t *testing.T) {
	b, err := os.ReadFile("../../../../packages/protocol/test/ask-question-cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct{ Text, Asked string }
	if err := json.Unmarshal(b, &cases); err != nil || len(cases) < 10 {
		t.Fatal(err, len(cases))
	}
	for _, c := range cases {
		if got := lastQuestion(c.Text); got != c.Asked {
			t.Errorf("%q: %q, want %q", c.Text, got, c.Asked)
		}
	}
}

// The sentence that asks is shown and never earns a Go: only the line the home read does, for what can be undone.
func TestAskedSentenceEarnsNoGo(t *testing.T) {
	d := foldAsk(i18n.EN, true)
	d.GoLabel, d.Reversible = "Go", true
	app, tt := foldApp(t, i18n.EN, d, 380, 600)
	if !hasText(tt, "Publish now, or tonight at 11 when it is quiet?") || !hasText(tt, app.L.T("ask.rest.first")) {
		t.Fatal("the sentence that asks, or why there is no Go, isn't on the card")
	}
	if _, ok := tt.Find("Go"); ok {
		t.Fatal("a Go for an action nobody named")
	}
	at := askFold{fold: true, now: true, width: 260}
	byCode, read := at, at
	byCode.head, byCode.asked, read.words = 1, "Publish now?", "Publish now?"
	ds := app.S.Decisions["d_page"]
	if _, _, ok := app.goOffered(ds, byCode); ok {
		t.Error("the ? sentence earned a Go")
	}
	if _, _, ok := app.goOffered(ds, read); !ok {
		t.Error("the read line no longer does")
	}
	// In the other language's words, too: 好，Go names nothing.
	for _, l := range []string{"Go", "好", "OK", "好的"} {
		zh, _ := foldApp(t, i18n.ZH, func() protocol.Decision { x := foldAsk(i18n.ZH, true); x.GoLabel = l; return x }(), 380, 600)
		if got := zh.askAction(zh.S.Decisions["d_page"]); got != "" {
			t.Errorf("%s is said to do %q", l, got)
		}
	}
	// The one button opens it, and then there is a Go.
	r, _ := tt.Find("Read it all")
	tt.ClickAt(r.X+r.W/2, r.Y+r.H/2)
	for range 4 {
		tt.Frame()
		tt.Advance(300 * time.Millisecond)
	}
	if !app.open["ask-whole:d_page"] || hasText(tt, app.L.T("ask.rest.first")) {
		t.Error("the button didn't open it")
	}
}

// What a press does is never cut: for every kind a folded card either holds all of what its Go does, or there is no Go to press.
func TestFoldedGoSaysAllItDoes(t *testing.T) {
	long := "Send the 214 confirmation letters first, then publish the new page tonight at 11, lead every old link to it and watch for ten minutes that nobody fails to sign up"
	huge := strings.Repeat(long+", ", 30)
	goes := &protocol.WriteAsk{Goes: &protocol.GoesOut{Facts: []protocol.GoesFact{{Label: "To", Value: "lin@example.com"}, {Label: "Cc", Value: "ming@example.com, desk@example.com"}}, Text: strings.Repeat("The new page goes live tonight.\n", 20)}}
	for name, set := range map[string]func(*protocol.Decision){
		"long":      func(d *protocol.Decision) { d.GoLabel = long },
		"short":     func(d *protocol.Decision) { d.GoLabel = "Publish" },
		"huge":      func(d *protocol.Decision) { d.GoLabel = huge },
		"none":      func(d *protocol.Decision) { d.GoLabel = "Go" },
		"words out": func(d *protocol.Decision) { d.GoLabel, d.Write = "Send it", goes },
		"plain":     func(d *protocol.Decision) { d.GoLabel, d.Look, d.Untrusted = long, nil, nil },
	} {
		for _, w := range [][2]int{{380, 600}, {860, 580}} {
			d := foldAsk(i18n.EN, true)
			set(&d)
			app, tt := foldApp(t, i18n.EN, d, w[0], w[1])
			if !app.open["ask-fold:d_page"] {
				t.Errorf("%s %v: not folded", name, w)
				continue
			}
			label, does, ok := app.goOffered(app.S.Decisions["d_page"], app.askFoldOf(app.S.Decisions["d_page"], d.Question, 16, 260))
			if want := name != "huge" && name != "none"; ok != want {
				t.Errorf("%s %v: a Go offered: %v", name, w, ok)
			}
			if ok && label != d.GoLabel && does != d.GoLabel {
				t.Errorf("%s %v: its Go says %q and %q, it does %q", name, w, label, does, d.GoLabel)
			}
			if does != "" && !hasText(tt, "Go means: "+d.GoLabel) {
				t.Errorf("%s %v: what its Go does isn't on the card", name, w)
			}
			if name == "words out" && (!hasText(tt, "ming@example.com, desk@example.com") || !hasText(tt, "What goes out, word for word")) {
				t.Errorf("%v: who gets it isn't on the card", w)
			}
			app.open["ask-whole:d_page"] = true
			if _, _, ok := app.goOffered(app.S.Decisions["d_page"], askFold{fold: true, width: 260}); !ok {
				t.Errorf("%s: opened, still no Go", name)
			}
		}
	}
}

// The Go moved under the pointer when the rest opened: that press answers nothing, a later one does.
func TestAskTurnedHoldsItsGo(t *testing.T) {
	now := time.Now()
	p := askPlaces{turned: "d", turnedAt: now, passes: 2, id: "d", at: now.Add(200 * time.Millisecond)}
	if p.takes("d") {
		t.Fatal("answered while it was moving")
	}
	p.at = now.Add(askStands + time.Millisecond)
	if !p.takes("d") {
		t.Fatal("never answers again")
	}
}

func TestAskFoldShots(t *testing.T) {
	if os.Getenv("DUCTER_SHOTS") == "" {
		t.Skip("DUCTER_SHOTS not set")
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, sz := range [][2]int{{380, 600}, {860, 580}, {1150, 760}} {
			for _, whole := range []bool{false, true} {
				app, tt := foldApp(t, lang, foldAsk(lang, true), sz[0], sz[1])
				tt.SetScale(2)
				app.open["ask-whole:d_page"] = whole
				for range 3 {
					tt.Frame()
					tt.Advance(400 * time.Millisecond)
				}
				shotTester(t, tt, fmt.Sprintf("askfold-%dx%d-%s-%v", sz[0], sz[1], lang, whole))
			}
			d := foldAsk(lang, true)
			d.GoLabel = "OK"
			_, tt := foldApp(t, lang, d, sz[0], sz[1])
			tt.SetScale(2)
			for range 3 {
				tt.Frame()
				tt.Advance(400 * time.Millisecond)
			}
			shotTester(t, tt, fmt.Sprintf("askfold-nogo-%dx%d-%s", sz[0], sz[1], lang))
			fit := foldAsk(lang, false)
			fit.GoLabel = foldAsk(lang, true).GoLabel
			_, tt = foldApp(t, lang, fit, sz[0], sz[1])
			tt.SetScale(2)
			tt.Advance(time.Second)
			tt.Frame()
			shotTester(t, tt, fmt.Sprintf("askfold-fit-%dx%d-%s", sz[0], sz[1], lang))
			d.Question = strings.NewReplacer("？", "，你定。", "?", ", your call.").Replace(d.Question) // no sentence that asks: its two ends
			_, tt = foldApp(t, lang, d, sz[0], sz[1])
			tt.SetScale(2)
			tt.Advance(time.Second)
			tt.Frame()
			shotTester(t, tt, fmt.Sprintf("askfold-ends-%dx%d-%s", sz[0], sz[1], lang))
		}
	}
}
