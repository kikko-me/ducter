package views

// D1159: a no is a line with its ways on, in the person's language, and each
// way does what it says; a PR's merge is offered now, once it can, or taken
// back; a tap whose line is out of sight is answered in a toast.

import (
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

const refusalAt = "2026-12-20T10:00:00Z"

func refusalPR(merge *protocol.PRMerge, passed int, pending ...string) protocol.TaskPR {
	st := &protocol.OwnedStanding{At: refusalAt, Head: "h1", Base: "main", Checks: &protocol.OwnedChecks{Total: passed + len(pending), Passed: passed, Pending: pending}}
	if len(pending) == 0 {
		st.ApprovedBy, st.Merge = []string{"ana"}, "clean"
	}
	return protocol.TaskPR{PR: "o/r#7", URL: "https://github.com/o/r/pull/7", State: "open", At: refusalAt, Standing: st, Merge: merge}
}

func refusalApp(t *testing.T, lang i18n.Lang, prs ...protocol.TaskPR) (*App, *[]any) {
	app, _ := iaApp(t, lang)
	var sent []any
	app.Send = func(f any) error { sent = append(sent, f); return nil }
	files := 2
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: []protocol.TaskCard{{
		TaskID: "t1", Title: "Fix the 403", Persona: "default", Harness: "claude-code",
		Place:     protocol.Place{Kind: "repo", Device: "local", RepoPath: "/r", Branch: "ducter/x", BaseBranch: "main"},
		Attention: protocol.Done, OpenedAt: refusalAt, UpdatedAt: refusalAt, PRs: prs,
		LastReport: &protocol.Report{State: "done", Summary: "Fixed.", Branch: &protocol.BranchChanges{Commits: 2, Files: &files}},
	}}}})
	app.OpenTask("t1")
	return app, &sent
}

func refusalTester(app *App) *ui.Tester {
	tt := ui.NewTesterWith(app.View, 1400, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
	tt.Frame()
	tt.Frame()
	return tt
}

func lastIntegrate(sent []any) *protocol.TaskAction {
	for i := len(sent) - 1; i >= 0; i-- {
		if f, ok := sent[i].(protocol.TaskAction); ok {
			return &f
		}
	}
	return nil
}

func drawnText(tt *ui.Tester) string { return strings.Join(tt.Texts(), " | ") }

func TestARefusalSaysItsWaysOn(t *testing.T) {
	r := &protocol.Refusal{Code: "key_files", Facts: map[string]any{"files": []any{".env"}}, Ways: []protocol.RefusalWay{{Do: "act", Action: "open_pr", How: "without"}, {Do: "changes"}}}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, sent := refusalApp(t, lang)
		tt := refusalTester(app)
		app.Receive(protocol.ServerFrame{T: "action_result", TaskID: "t1", Action: "open_pr", Message: "the home's own words", Refusal: r})
		tt.Frame()
		tt.Frame()
		all := texts(tt)
		if n := strings.Count(all, app.L.Refusal(r)); n != 1 {
			t.Fatalf("%s: the no is said %d times, want once and no toast over it: %s", lang, n, all)
		}
		if strings.Contains(all, "the home's own words") {
			t.Fatalf("%s: the home's English beside the words: %s", lang, all)
		}
		ways := app.L.RefusalWays(r)
		if len(ways) != 2 || tt.Click(ways[0].Label) != nil {
			t.Fatalf("%s: no way on to tap in %s", lang, all)
		}
		if f := lastIntegrate(*sent); f == nil || f.Action != "open_pr" || f.How != "without" {
			t.Fatalf("%s: the way sent %+v", lang, f)
		}
	}
}

func TestARefusalFromAnotherHome(t *testing.T) {
	// A code this app doesn't know, and a home from before codes: its own sentence, and no dead button.
	for _, r := range []*protocol.Refusal{nil, {Code: "from_the_future", Ways: []protocol.RefusalWay{{Do: "dance"}}}} {
		app, _ := refusalApp(t, i18n.EN)
		tt := refusalTester(app)
		app.Receive(protocol.ServerFrame{T: "action_result", TaskID: "t1", Action: "merge", Message: "the home's own words", Refusal: r})
		tt.Frame()
		tt.Frame()
		if all := texts(tt); strings.Count(all, "the home's own words") != 1 {
			t.Fatalf("the home's sentence isn't said once: %s", all)
		}
	}
}

func TestARefusalOutOfSightIsAToast(t *testing.T) {
	app, _ := refusalApp(t, i18n.EN, refusalPR(nil, 3))
	app.Route = RouteOnHand
	tt := refusalTester(app)
	r := &protocol.Refusal{Code: "pr_draft", Facts: map[string]any{"pr": "#7"}, Ways: []protocol.RefusalWay{{Do: "act", Action: "merge_pr", How: "ready"}}}
	app.Receive(protocol.ServerFrame{T: "action_result", TaskID: "t1", Action: "merge_pr", Message: "x", Refusal: r})
	tt.Frame()
	tt.Frame()
	if all := texts(tt); !strings.Contains(all, app.L.Refusal(r)) || !strings.Contains(all, app.L.RefusalWays(r)[0].Label) {
		t.Fatalf("no toast with its way on: %s", all)
	}
}

// While its PR is what is left a task isn't finished and has no outcome: its
// head holds the merge, and nothing asks for a reply.
func TestPRNextOnAnUnfinishedTask(t *testing.T) {
	for _, tc := range []struct {
		pr    protocol.TaskPR
		at    protocol.Attention
		truth *protocol.TaskTruth
		want  []string
		never []string
	}{
		{refusalPR(nil, 1, "build"), protocol.Blocked, nil, []string{"Merge when it's ready"}, nil},
		{refusalPR(&protocol.PRMerge{State: "waiting", At: refusalAt}, 1, "build"), protocol.Blocked, nil, []string{"Merges as soon as it can", "Stop waiting"}, []string{"Merge when it's ready"}},
		{refusalPR(nil, 1, "build"), protocol.Working, nil, nil, []string{"Merge when it's ready"}},
		{refusalPR(nil, 3), protocol.NeedsYou, &protocol.TaskTruth{State: protocol.TruthNeedsYou, Needs: "ready"}, []string{"Merge PR"}, []string{"Over to you"}},
	} {
		app, _ := refusalApp(t, i18n.EN, tc.pr)
		card := *app.S.Task("t1").Card
		card.Attention, card.Truth = tc.at, tc.truth
		app.S.Task("t1").Card, app.S.Task("t1").State = &card, nil
		all := drawnText(refusalTester(app))
		for _, w := range tc.want {
			if !strings.Contains(all, w) {
				t.Errorf("%s: missing %q in %s", tc.at, w, all)
			}
		}
		for _, w := range tc.never {
			if strings.Contains(all, w) {
				t.Errorf("%s: %q shouldn't be there: %s", tc.at, w, all)
			}
		}
	}
}

func TestMergePRFromTheTask(t *testing.T) {
	app, sent := refusalApp(t, i18n.EN, refusalPR(nil, 3))
	if got := mergeOffer(app.S.Task("t1")); got != "now" {
		t.Fatalf("a ready PR offers %q", got)
	}
	app.integrate("t1", "merge_pr", "")
	if f := lastIntegrate(*sent); f == nil || f.Action != "merge_pr" || f.PR != "o/r#7" || f.How != "" || f.Head != "h1" || f.Base != "main" {
		t.Fatalf("sent %+v", f)
	}
	if app.S.Task("t1").Acting != "merge_pr" {
		t.Fatal("the merge under way isn't said")
	}

	app, sent = refusalApp(t, i18n.EN, refusalPR(nil, 1, "build"))
	tt := refusalTester(app)
	if tt.Click(app.L.T("pr.merge.later")) != nil {
		t.Fatalf("no merge once it can: %s", texts(tt))
	}
	if f := lastIntegrate(*sent); f == nil || f.How != "when_ready" {
		t.Fatalf("sent %+v", f)
	}

	app, sent = refusalApp(t, i18n.ZH, refusalPR(&protocol.PRMerge{State: "waiting", At: refusalAt}, 1, "build"))
	tt = refusalTester(app)
	if !strings.Contains(texts(tt), app.L.T("pr.merge.waiting")) || tt.Click(app.L.T("pr.merge.stop")) != nil {
		t.Fatalf("a waiting merge can't be taken back: %s", texts(tt))
	}
	if f := lastIntegrate(*sent); f == nil || f.How != "stop" || app.S.Task("t1").Acting != "" {
		t.Fatalf("sent %+v, acting %q", f, app.S.Task("t1").Acting)
	}

	if got := mergeOffer(&store.Task{Card: &protocol.TaskCard{PRs: []protocol.TaskPR{{PR: "o/r#7", State: "merged"}}}}); got != "" {
		t.Fatalf("a merged PR offers %q", got)
	}
}

// D1161: while the person has it in their terminal nothing new of it is
// merged; a merge that waits on GitHub goes on, and can still be stopped.
func TestNoMergeWhileLent(t *testing.T) {
	for _, tc := range []struct {
		pr    protocol.TaskPR
		label string
		stays bool
	}{
		{refusalPR(nil, 3), "onhand.prs.merge", false},
		{refusalPR(nil, 1, "build"), "pr.merge.later", false},
		{refusalPR(&protocol.PRMerge{State: "waiting", At: refusalAt}, 1, "build"), "pr.merge.stop", true},
	} {
		app, _ := refusalApp(t, i18n.EN, tc.pr)
		if tt := refusalTester(app); !strings.Contains(texts(tt), app.L.T(tc.label)) {
			t.Fatalf("%s isn't there before: %s", tc.label, texts(tt))
		}
		app.S.Task("t1").Card.Terminal = &protocol.TaskTerminal{State: "yours"}
		if tt := refusalTester(app); strings.Contains(texts(tt), app.L.T(tc.label)) != tc.stays {
			t.Errorf("%s while lent: %s", tc.label, texts(tt))
		}
	}
}

// A merge covers what the person saw: the card's commit, or the one a no's
// words named. Its answer lost with the socket, the card settles it.
func TestAMergeCoversWhatWasSeen(t *testing.T) {
	app, sent := refusalApp(t, i18n.EN, refusalPR(nil, 3))
	r := &protocol.Refusal{Code: "pr_moved", Facts: map[string]any{"pr": "o/r#7", "head": "h9", "base": "release"}, Ways: []protocol.RefusalWay{{Do: "act", Action: "merge_pr", Head: "h9long", Base: "release"}}}
	if w := app.L.RefusalWays(r); len(w) != 1 || w[0].Label != "Merge this commit" {
		t.Fatalf("ways %+v", w)
	}
	app.takeWay("t1", r, r.Ways[0])
	if f := lastIntegrate(*sent); f == nil || f.PR != "o/r#7" || f.Head != "h9long" || f.Base != "release" {
		t.Fatalf("sent %+v", f)
	}
	if app.actSent["t1"] != "merge_pr" {
		t.Fatalf("not followed over a dropped socket: %v", app.actSent)
	}
	task := app.S.Task("t1")
	app.inDoubt = map[string]string{"t1": "merge_pr"}
	app.settleInDoubt()
	if task.Acting != "" || task.Unsure != "merge_pr" {
		t.Fatalf("acting %q unsure %q", task.Acting, task.Unsure)
	}
	task.Card.PRs = []protocol.TaskPR{refusalPR(&protocol.PRMerge{State: "waiting", At: refusalAt}, 3)}
	task.Acting, task.Unsure = "merge_pr", ""
	app.inDoubt = map[string]string{"t1": "merge_pr"}
	app.settleInDoubt()
	if task.Acting != "" || task.Unsure != "" {
		t.Fatalf("a wait the card shows: acting %q unsure %q", task.Acting, task.Unsure)
	}
}

// Merged into another branch than the one tapped: the task says so once it is
// merged, and never "Merged into main".
func TestAMergeIntoAnotherBranchIsSaid(t *testing.T) {
	r := &protocol.Refusal{Code: "pr_merged_elsewhere", Facts: map[string]any{"pr": "o/r#7", "base": "release", "saw": "main"}, Ways: []protocol.RefusalWay{{Do: "open", URL: "https://github.com/o/r/pull/7"}}}
	pr := refusalPR(&protocol.PRMerge{State: "stopped", At: refusalAt, Refusal: r}, 3)
	pr.State = "merged"
	app, _ := refusalApp(t, i18n.EN, pr)
	all := drawnText(refusalTester(app))
	for _, w := range []string{app.L.Refusal(r), "See it on GitHub"} {
		if !strings.Contains(all, w) {
			t.Errorf("missing %q in %s", w, all)
		}
	}
	if strings.Contains(all, app.L.T("result.merged", "main")) {
		t.Errorf("said merged into main: %s", all)
	}
	pr.Merge = nil
	app, _ = refusalApp(t, i18n.EN, pr)
	if all := drawnText(refusalTester(app)); strings.Contains(all, "See it on GitHub") {
		t.Errorf("a line on an ordinary merge: %s", all)
	}
}

// D1285: an edit left in another task's working copy is that task's to put in;
// merged without one, the page says so and offers a new PR.
func TestAnEditLeftOutIsSaid(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		out := &protocol.Refusal{Code: "edit_out_there", Facts: map[string]any{"pr": "o/r#7", "task": "Tidy the notes", "files": []any{"src/api/trash.ts"}}, Ways: []protocol.RefusalWay{{Do: "ask", Task: "t2"}, {Do: "act", Action: "merge_pr", How: "as_is", Head: "h1", Base: "main"}}}
		app, sent := refusalApp(t, lang, refusalPR(nil, 3))
		tt := refusalTester(app)
		app.Receive(protocol.ServerFrame{T: "action_result", TaskID: "t1", Action: "merge_pr", Message: "not merged", Refusal: out})
		tt.Frame()
		tt.Frame()
		if all := drawnText(tt); !strings.Contains(all, app.L.Refusal(out)) {
			t.Errorf("not said: %s", all)
		}
		saidShot(t, tt, "refusal-"+string(lang)+"-another-task")
		app.takeWay("t1", out, out.Ways[0])
		to := ""
		for _, f := range *sent {
			if m, ok := f.(protocol.TaskSend); ok {
				to = m.TaskID
			}
		}
		if to != "t2" {
			t.Errorf("asked %q", to)
		}
		late := &protocol.Refusal{Code: "edit_late", Facts: map[string]any{"pr": "o/r#7", "files": []any{"src/api/trash.ts"}}, Ways: []protocol.RefusalWay{{Do: "ask"}}}
		pr := refusalPR(&protocol.PRMerge{State: "stopped", At: refusalAt, Refusal: late}, 3)
		pr.State = "merged"
		app, _ = refusalApp(t, lang, pr)
		tt = refusalTester(app)
		for _, w := range []string{app.L.Refusal(late), app.L.RefusalWays(late)[0].Label} {
			if w == "" || !strings.Contains(drawnText(tt), w) {
				t.Errorf("missing %q in %s", w, drawnText(tt))
			}
		}
		saidShot(t, tt, "refusal-"+string(lang)+"-merged-without")
	}
}
