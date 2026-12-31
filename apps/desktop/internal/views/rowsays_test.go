package views

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// factWords are a row's facts as words, in their order.
func (s rowSays) factWords() []string {
	var out []string
	for _, f := range s.facts {
		out = append(out, f.words)
	}
	return out
}

// rowSaid is every fact a task's row on the overview knows: drawn, then left to its tooltip.
func rowSaid(app *App, id string) []string {
	s := app.rowSays(app.S.Task(id), app.rowCtxHere())
	return append(s.factWords(), s.left...)
}

// oneRowCtx is the made-up board's own context: webshop on the usual computer goes unsaid.
func oneRowCtx(app *App, heading string) rowCtx {
	b := app.S.Board()
	return rowCtx{room: roomBoard, heading: heading, projects: true, project: "webshop", computer: usualComputer(b), partner: "default"}
}

// D1152: what each kind of row says. One table: the mark, one time, one sentence, at most three facts.
func TestRowSays(t *testing.T) {
	app := oneRowApp(t, i18n.EN, oneRowAsks)
	for _, c := range []struct {
		name, id, heading string
		mark              rowSign
		time, sentence    string
		tone              string
		facts             []string
		left              []string // among what the tooltip says
	}{
		{"working, a goal with 12 parts", "goal", "You asked", signWorking, "6 min", "The third entry point's key order is right; the filter bar is next.", "",
			[]string{"2 of 12 done"}, []string{"webshop", "2 running in the background", "Try 3"}},
		{"waiting on a PR to merge, handed off", "release", "You asked", signWaiting, "", "Waiting until PR #1573 is merged", "",
			nil, []string{"Handed to release-desk", "By Codex on MacBook"}},
		{"waiting on a time, on another computer", "backup", "You asked", signWaiting, "", "Waiting until the restore drill finishes", "", nil, nil},
		{"its PR in review", "pricing", "You asked", signWaiting, "", "Waiting for lin to review", "", []string{"#1573"}, nil},
		{"round done and still going, its PR merged", "index", "You asked", signGoing, "", "The index is live; the slow query takes 0.18 s", "", []string{"#15773 Merged", "api"}, nil},
		{"an Auto's, under its own heading", "ssl", "Dependency updates", signWaiting, "", "", "", nil, []string{"Handed to release-desk"}},
		{"an Auto's PR in trouble", "node", "Dependency updates", signWaiting, "", "Some checks failed; nobody is on it yet", "", nil, nil},
		{"asks", "ask", "", signNeeds, "4 min ago", "Do orders already placed keep the old 14 days, or get 30 as well?", "needs", nil, []string{"webshop"}},
		{"stopped", "stop", "", signNeeds, "", "", "needs", nil, nil},
		{"failed", "fail", "", signFailed, "", "", "failed", []string{"infra"}, []string{"+44 −3"}},
		{"ready to merge", "merge", "", signNeeds, "", "", "needs", nil, nil},
		{"done with a merged PR", "d1", "", signDone, "", "An empty cart no longer offers checkout, with a test", "muted", []string{"#1569 Merged"}, []string{"+31 −9"}},
		{"another partner's", "other", "", signWorking, "12 min", "Nothing said yet", "muted", nil, nil},
	} {
		s := app.rowSays(app.S.Task(c.id), oneRowCtx(app, c.heading))
		if s.mark != c.mark || s.tone != c.tone || (c.time != "" && s.time != c.time) || (c.sentence != "" && s.sentence != c.sentence) {
			t.Errorf("%s: %s, %q, %q (%s)", c.name, s.mark, s.time, s.sentence, s.tone)
		}
		if (s.time == "") != (c.id == "pricing" || c.id == "ssl" || c.id == "node") || s.sentence == "" || s.title != app.S.Task(c.id).Title() {
			t.Errorf("%s: a part is missing: %+v", c.name, s)
		}
		if c.facts != nil && !slices.Equal(s.factWords(), c.facts) {
			t.Errorf("%s: facts %q, want %q", c.name, s.factWords(), c.facts)
		}
		for _, w := range c.left {
			if !slices.Contains(s.left, w) {
				t.Errorf("%s: the tooltip leaves out %q: %q", c.name, w, s.left)
			}
		}
	}
	if s := app.rowSays(app.S.Task("other"), oneRowCtx(app, "")); s.partner != "ops" {
		t.Errorf("another partner's row does not say whose it is: %q", s.partner)
	}
	if s := app.rowSays(app.S.Task("goal"), oneRowCtx(app, "")); s.partner != "" {
		t.Errorf("the partner you are with is named on its own row: %q", s.partner)
	}
	// In rounds: the last round's fact, and what is left goes to the tooltip.
	x := app.S.Task("backup")
	x.Card.Rounds = &protocol.TaskRounds{EveryMs: 45 * 60_000, NextAt: app.Now().Add(20 * time.Minute).UTC().Format(time.RFC3339)}
	s := app.rowSays(x, oneRowCtx(app, ""))
	if s.mark != signRounds || s.time == "" || !slices.Contains(s.left, "A round every 45 minutes") {
		t.Errorf("a row between rounds: %+v", s)
	}
}

// The budget: never more than three facts, never the heading's own words again, no sentence twice;
// and in the sidebar a second line only for what asks or why it stopped.
func TestRowBudget(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app := oneRowApp(t, lang, oneRowAsks)
		var all []*store.Task
		for _, l := range app.S.Board().Lanes {
			all = append(all, l...)
		}
		if len(all) < 20 {
			t.Fatalf("only %d tasks", len(all))
		}
		for _, x := range all {
			for _, heading := range []string{"", app.L.T("way.asked"), x.ProjectName(), "Dependency updates", "依赖升级", "PR watch", "PR 巡检"} {
				for _, room := range []rowRoom{roomBoard, roomList, roomSidebar} {
					in := oneRowCtx(app, heading)
					in.room = room
					s := app.rowSays(x, in)
					if len(s.facts) > rowFacts || (room == roomSidebar && len(s.facts) > 0) {
						t.Errorf("%s: %d facts", x.ID, len(s.facts))
					}
					for _, w := range append(s.factWords(), s.left...) {
						if w == "" || (heading != "" && w == heading) || w == s.sentence {
							t.Errorf("%s under %q says %q", x.ID, heading, w)
						}
					}
					if s.mark == signWaiting && strings.ContainsAny(s.sentence, "「」“”·:：") {
						t.Errorf("%s: %q", x.ID, s.sentence)
					}
					if room == roomSidebar && s.sentence != "" && s.mark != signNeeds && s.mark != signFailed {
						t.Errorf("%s: a calm sidebar row has a second line: %q", x.ID, s.sentence)
					}
					if room == roomSidebar && s.mark == signWaiting && s.time != "" {
						t.Errorf("%s: a waiting sidebar row says a time: %q", x.ID, s.time)
					}
				}
			}
		}
	}
}

// D1152: an Auto's rounds are one row of the list, its latest, named by the Auto; the count opens the
// rest under it, newest first. The filters still count every task.
func TestListRoundsAreOneRow(t *testing.T) {
	app := oneRowApp(t, i18n.EN, oneRowCalm)
	app.setCompact(true)
	tt := oneRowTester(app, 1400, 1300)
	shown := func() (n int) {
		for _, id := range app.oh.order {
			if strings.HasPrefix(id, "round") {
				n++
			}
		}
		return
	}
	if n := shown(); n != 1 || !slices.Contains(app.oh.order, "round0") || !hasText(tt, "9 rounds") {
		t.Fatalf("%d rounds drawn: %v", n, app.oh.order)
	}
	at, ok := tt.Find("9 rounds")
	if !ok {
		t.Fatal("no way to the rounds")
	}
	tt.ClickAt(at.X+at.W/2, at.Y+at.H/2)
	sbSettle(tt)
	if app.Route != RouteOnHand {
		t.Fatal("the count opened the task")
	}
	i := slices.Index(app.oh.order, "round0")
	if shown() != 9 || app.oh.order[i+1] != "round1" || app.oh.order[i+8] != "round8" {
		t.Fatalf("opened: %v", app.oh.order)
	}
	app.oh.find = "PR watch"
	sbSettle(tt)
	if n := shown(); n != 9 || hasText(tt, "9 rounds") {
		t.Errorf("finding folds the matches: %d", n)
	}
}

// A wait with no return known says no time, and waits wear one mark on every surface.
func TestWaitSaysNoOtherTime(t *testing.T) {
	app := oneRowApp(t, i18n.ZH, oneRowCalm)
	for id, want := range map[string]string{"release": "等了", "backup": "回来", "pricing": "", "react": ""} { // D1280: a next look is no return
		s := app.rowSays(app.S.Task(id), app.rowCtxHere())
		if s.mark != signWaiting || !strings.Contains(s.time, want) || (want == "" && s.time != "") {
			t.Errorf("%s: %s %q", id, s.mark, s.time)
		}
	}
}

// The truth's line names its task, for the places with no title; a row has the title, so it says the
// question alone.
func TestRowAskSaysTheQuestionAlone(t *testing.T) {
	app := oneRowApp(t, i18n.EN, oneRowAsks)
	task := app.S.Task("ask")
	q := app.rowSays(task, app.rowCtxHere()).sentence
	if q == "" {
		t.Fatal("the fixture's task asks nothing")
	}
	named := "“" + task.Title() + "” is waiting for you: " + q
	task.Card.Truth = &protocol.TaskTruth{State: protocol.TruthNeedsYou, Needs: "question", WaitsFor: named}
	if s := app.rowSays(task, app.rowCtxHere()); s.sentence != q {
		t.Errorf("the row says %q, want %q", s.sentence, q)
	}
}
