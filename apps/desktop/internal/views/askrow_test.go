package views

import (
	"encoding/json"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

func plainDecision() protocol.Decision {
	return protocol.Decision{DecisionID: "d", TaskID: "t", Question: "Keep the old iterator for a release?", GoLabel: "Keep it", DefaultOption: "go", Reversible: true,
		DefaultAt: time.Now().Add(time.Hour).UTC().Format(time.RFC3339)}
}

// D1154: which asks are answered on their row, and which only open.
func TestWhichAsksAnswerInTheRow(t *testing.T) {
	app, _ := iaApp(t, i18n.EN)
	says := func(d protocol.Decision) bool { return app.answersInRow(&store.DecisionState{Decision: d}) }
	if !says(plainDecision()) {
		t.Fatal("a plain, recommended, undoable choice has no button")
	}
	// The words decide nothing: a question that only mentions commits is still a plain one.
	d := plainDecision()
	d.Question = "The branch is 23 commits behind (落后 23 个提交); rebase before the merge?"
	if !says(d) {
		t.Error("a question's words took its button away")
	}
	for name, change := range map[string]func(*protocol.Decision){
		"can't be undone":     func(d *protocol.Decision) { d.Reversible = false },
		"nothing recommended": func(d *protocol.Decision) { d.DefaultOption = "hold" },
		"a sentence":          func(d *protocol.Decision) { d.GoLabel = "Wait for you to sign in, then continue." },
		"put off":             func(d *protocol.Decision) { d.Later = "2030-01-01T00:00:00Z" },
		"an offer":            func(d *protocol.Decision) { d.Offer = true },
	} {
		d := plainDecision()
		change(&d)
		if says(d) {
			t.Errorf("%s: answered in the row", name)
		}
	}
	// Any field that makes the card more than its question: read first. A new field lands here too, so
	// it is either named in plainAsk or listed below with why it may stand beside a plain yes.
	mayStand := map[string]string{
		"Backstory": "how it came to be asked, for the opened card",
		"BackAt":    "it was put off and is back",
		"Again":     "asked once more, the same question",
		"HoldLabel": "Hold's words; the row has no Hold",
		"AfterGo":   "said after the answer",
		"Direct":    "who words it", "TaskID": "", "DecisionID": "", "Question": "", "GoLabel": "", "DefaultOption": "", "DefaultAt": "", "Reversible": "", "Later": "", "Offer": "",
	}
	typ := reflect.TypeOf(protocol.Decision{})
	for i := 0; i < typ.NumField(); i++ {
		f := typ.Field(i)
		if _, ok := mayStand[f.Name]; ok {
			continue
		}
		d := plainDecision()
		v := reflect.ValueOf(&d).Elem().Field(i)
		switch {
		case f.Type == reflect.TypeOf(json.RawMessage{}):
			v.SetBytes([]byte(`{}`))
		case f.Type.Kind() == reflect.Pointer:
			v.Set(reflect.New(f.Type.Elem()))
		case f.Type.Kind() == reflect.Slice:
			v.Set(reflect.MakeSlice(f.Type, 1, 1))
		case f.Type.Kind() == reflect.String:
			v.SetString("x")
		case f.Type.Kind() == reflect.Bool:
			v.SetBool(true)
		default:
			t.Fatalf("%s: a kind this test doesn't set", f.Name)
		}
		if says(d) {
			t.Errorf("a card with %s is answered in the row, unread", f.Name)
		}
	}
}

func TestAskGoWords(t *testing.T) {
	for _, x := range []struct {
		lang        i18n.Lang
		label, want string
	}{
		{i18n.EN, "Keep it", "Keep it"},
		{i18n.EN, "Keep the old iterator for one more release", ""}, // D1292: never a part of it
		{i18n.ZH, "OK", ""},
		{i18n.EN, "Wait for you to sign in, then continue.", ""},
		{i18n.ZH, "先留着", "好，先留着"},
		{i18n.ZH, "等待你完成登录后继续。", ""},
	} {
		app, _ := iaApp(t, x.lang)
		if got := app.askGo(&store.DecisionState{Decision: protocol.Decision{GoLabel: x.label}}); got != x.want {
			t.Errorf("%q reads %q, want %q", x.label, got, x.want)
		}
	}
}

// asksApp is a board of asks: one answered in its row, one that sends, the partner's own, an Auto's.
func asksApp(t *testing.T, lang i18n.Lang) (*App, *[]any) {
	app := autosHome(t, lang)
	var sent []any
	app.Send = func(f any) error { sent = append(sent, f); return nil }
	w := func(zh, en string) string { return map[i18n.Lang]string{i18n.ZH: zh, i18n.EN: en}[lang] }
	ts := app.Now().Add(-6 * time.Minute).UTC().Format(time.RFC3339)
	ask := func(seq int64, d protocol.Decision) protocol.LogEvent {
		return protocol.NewEvent(seq, ts, "default", "channel", protocol.OriginSystem, protocol.KindDecision, d)
	}
	soon := time.Now().Add(40 * time.Minute).UTC().Format(time.RFC3339)
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		ask(9001, protocol.Decision{DecisionID: "d_iter", TaskID: "t_iter", Question: w("两处调用一起改，还是先留着旧的？", "Move both callers now, or keep the old one for a release?"),
			GoLabel: w("先留着旧的", "Keep the old one"), DefaultOption: "go", DefaultAt: soon, Reversible: true}),
		ask(9002, protocol.Decision{DecisionID: "d_asc", TaskID: "t_asc", Question: w("把上架资料发给审核吗？", "Send the store listing for review?"),
			GoLabel: w("发过去", "Send it"), DefaultOption: "hold", Reversible: false, Write: &protocol.WriteAsk{}}),
		ask(9003, protocol.Decision{DecisionID: "d_brief", Question: w("周报改成周五下午给你，行吗？", "Shall I bring the weekly note on Friday afternoons instead?"),
			GoLabel: w("改到周五", "Move it to Friday"), DefaultOption: "go", DefaultAt: soon, Reversible: true}),
		ask(9004, protocol.Decision{DecisionID: "d_stall", Question: w("机票已经 6 轮没有新进展了，结束它吗？", "Nothing new on the flights for 6 rounds. Shall I stop?"),
			GoLabel: w("结束", "End it"), HoldLabel: w("再看 6 轮", "Six more rounds"), DefaultOption: "go", DefaultAt: soon, Reversible: true,
			Keep: &protocol.KeepAsk{ID: "a4", Title: w("盯里斯本的机票", "Flights to Lisbon"), Ask: "stall"}}),
	}})
	oh := *app.S.OnHand
	th := *oh.Truth
	th.NeedsYou = append(append([]protocol.TruthItem{}, th.NeedsYou...), protocol.TruthItem{DecisionID: "d_brief"}, protocol.TruthItem{DecisionID: "d_stall", KeepID: "a4"})
	oh.Truth = &th
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	app.Route = RouteOnHand
	return app, &sent
}

func asksTester(app *App) *ui.Tester {
	app.oh.sb.hidden = true
	tt := ui.NewTesterWith(app.View, 1400, 1200, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	tt.Frame()
	return tt
}

func TestAsksAreRows(t *testing.T) {
	app, sent := asksApp(t, i18n.EN)
	tt := asksTester(app)
	decided := func() (out []protocol.Decide) {
		for _, f := range *sent {
			if d, ok := f.(protocol.Decide); ok {
				out = append(out, d)
			}
		}
		return
	}
	for _, want := range []string{"Keep the old one", "Move it to Friday", "Flights to Lisbon", "Releases"} {
		if !hasText(tt, want) {
			t.Errorf("no %q in %q", want, tt.Texts())
		}
	}
	for _, not := range []string{"Send it", "End it", "Six more rounds", "Not now"} {
		if hasText(tt, not) {
			t.Errorf("a row offers %q", not)
		}
	}
	click := func(name string) {
		t.Helper()
		if err := tt.Click(name); err != nil {
			t.Fatal(err)
		}
		tt.Frame()
		tt.Frame()
	}
	title := app.S.Task("t_iter").Title()
	// Reply… opens its field in the row; writing in it opens nothing, Enter sends the words.
	click("Reply…, " + title)
	if app.Route != RouteOnHand || !app.replyOpen["d_iter"] {
		t.Fatalf("Reply… went to %v", app.Route)
	}
	click(app.L.T("decision.reply.placeholder"))
	if app.Route != RouteOnHand {
		t.Fatal("a click in the reply's field opened the task")
	}
	tt.Type("Move them on Monday")
	tt.Key(0, ui.KeyEnter)
	tt.Frame()
	if d := decided(); len(d) != 1 || d[0].DecisionID != "d_iter" || d[0].Text != "Move them on Monday" {
		t.Fatalf("the reply sent %+v", d)
	}
	// The main button answers there.
	click("Move it to Friday, " + app.S.PersonaName)
	if d := decided(); len(d) != 2 || d[1].DecisionID != "d_brief" || d[1].Option != "go" || app.Route != RouteOnHand {
		t.Fatalf("the choice sent %+v on %v", d, app.Route)
	}
	// What sends only opens, and says nothing for the person.
	click("Open, " + app.S.Task("t_asc").Title())
	if app.Route != RouteTask || app.TaskID != "t_asc" || len(decided()) != 2 {
		t.Fatalf("Open: %v %q, %d answers", app.Route, app.TaskID, len(decided()))
	}
}

// A question the conversation no longer draws opens whole where its row stood.
func TestOpenAskStandsWhole(t *testing.T) {
	app, _ := asksApp(t, i18n.EN)
	app.S.Decisions["d_stall"].Seq = 0
	tt := asksTester(app)
	if err := tt.Click("Open, Flights to Lisbon"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	tt.Frame()
	if all := strings.Join(tt.Texts(), "|"); app.Route != RouteOnHand || !strings.Contains(all, "Six more rounds") {
		t.Fatalf("%v: %s", app.Route, all)
	}
}

func TestAutoAtRestWearsItsLantern(t *testing.T) {
	for _, m := range []string{"on", "paused"} {
		if s, ok := autoSigns[m]; ok {
			t.Errorf("%s wears %s, not the lantern", m, s)
		}
	}
	for m, want := range map[string]rowSign{"needs": signNeeds, "bad": signFailed, "work": signWorking} {
		if autoSigns[m] != want {
			t.Errorf("%s wears %q", m, autoSigns[m])
		}
	}
}

// The one press on all of them answers only what a row would answer: an ask to be read first, or one
// whose default is to hold, is neither counted nor answered.
func TestGoOnAllAnswersOnlyWhatARowWould(t *testing.T) {
	app, sent := iaApp(t, i18n.EN)
	ask := func(id string, change func(*protocol.Decision)) protocol.LogEvent {
		d := protocol.Decision{DecisionID: id, Question: "Move the note to Friday?", GoLabel: "Move it", DefaultOption: "go", Reversible: true}
		change(&d)
		return ev("channel", protocol.KindDecision, d)
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		ask("a1", func(*protocol.Decision) {}),
		ask("a2", func(*protocol.Decision) {}),
		ask("hold", func(d *protocol.Decision) { d.DefaultOption = "hold" }),
		ask("sends", func(d *protocol.Decision) { d.FindID = "f1" }),
		ask("forever", func(d *protocol.Decision) { d.Reversible = false }),
	}})
	if got := len(app.defaultable()); got != 2 {
		t.Fatalf("counts %d, want 2", got)
	}
	*sent = nil
	app.GoOnAllDefaults()
	got := []string{}
	for _, f := range *sent {
		if d, ok := f.(protocol.Decide); ok {
			got = append(got, d.DecisionID+":"+d.Option)
		}
	}
	slices.Sort(got)
	if !slices.Equal(got, []string{"a1:go", "a2:go"}) {
		t.Errorf("answered %q", got)
	}
}
