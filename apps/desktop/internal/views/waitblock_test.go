package views

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// waitingApp is the talk's group with its demo waiting on a booking: looked four times, nothing new.
func waitingApp(t *testing.T, lang i18n.Lang, change func(w *protocol.Waiter)) (*App, *[]any) {
	app, sent := focusApp(t, lang)
	now := app.Now()
	at := func(d time.Duration) string { return now.Add(d).UTC().Format(time.RFC3339) }
	reason := "the venue confirms the projector"
	if lang == i18n.ZH {
		reason = "场地确认投影仪"
	}
	w := protocol.Waiter{WaiterID: "w1", TaskID: "t2", Reason: reason, State: protocol.WaiterArmed, Kind: "check",
		Check: &protocol.CheckSpec{Argv: []string{"venue", "status", "--json"}}, EveryMs: 45 * 60_000, Looks: 4,
		ArmedAt: at(-3 * time.Hour), LastLookAt: at(-25 * time.Minute), NextLookAt: at(20 * time.Minute), Until: at(5 * 24 * time.Hour)}
	if change != nil {
		change(&w)
	}
	oh := *app.S.OnHand
	oh.Tasks = append([]protocol.TaskCard{}, oh.Tasks...)
	for i := range oh.Tasks {
		if oh.Tasks[i].TaskID == "t2" {
			oh.Tasks[i].Attention = protocol.Blocked
		}
	}
	oh.Waiters = []protocol.Waiter{w}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	return app, sent
}

// waitingAlone is the same task with no group around it.
func waitingAlone(t *testing.T, lang i18n.Lang, change func(w *protocol.Waiter)) (*App, *[]any) {
	app, sent := waitingApp(t, lang, change)
	app.S.OnHand.Groups = nil
	app.OpenTask("t2")
	return app, sent
}

func timesSaid(tt *ui.Tester, sub string) (n int) {
	for _, s := range tt.Texts() {
		if strings.Contains(s, sub) {
			n++
		}
	}
	return
}

// shownTimes is how many elements say exactly this (a button's name and its words are one).
func shownTimes(tt *ui.Tester, words string) (n int) {
	prev := ""
	for _, s := range tt.Texts() {
		if s == words && prev != words {
			n++
		}
		prev = s
	}
	return
}

// D1154: an opened task that waits says each thing once.
func TestWaitSaidOnce(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, group := range []bool{false, true} {
			var app *App
			var sent *[]any
			w := 1400
			if group {
				app, sent = waitingApp(t, lang, nil)
				app.OpenTask("t2")
				w = 1700
			} else {
				app, sent = waitingAlone(t, lang, nil)
			}
			tt := focusTester(app, w)
			L := app.L
			if n := timesSaid(tt, app.waitLine(app.S.WaiterFor("t2").Reason)); n != 1 {
				t.Errorf("%s group=%v: what it waits for is said %d times: %q", lang, group, n, tt.Texts())
			}
			for _, one := range []string{L.T("wait.every", 45), L.T("watch.nothing"), L.T("wait.look"), L.T("wait.cancel")} {
				if n := shownTimes(tt, one); n != 1 {
					t.Errorf("%s group=%v: %q is said %d times", lang, group, one, n)
				}
			}
			// Five days off, the day it gives up is the tooltip's; so is the count.
			until := app.waitCaption(app.S.WaiterFor("t2"))
			if hasText(tt, until) || hasText(tt, L.T("watch.tally", 4)) {
				t.Errorf("%s group=%v: the far deadline or the count is on the page", lang, group)
			}
			if _, tip := app.waitSays(app.S.Task("t2"), app.S.WaiterFor("t2"), &taskMemo{}); tip != until+"\n"+L.T("watch.tally", 4) {
				t.Errorf("%s: the tooltip is %q", lang, tip)
			}
			if err := tt.Click(L.T("wait.look")); err != nil {
				t.Fatal(err)
			}
			tt.Frame()
			if a, ok := lastSent[protocol.WaiterAction](*sent); !ok || a.Action != "look" || a.WaiterID != "w1" {
				t.Errorf("%s: Check now sent %+v", lang, a)
			}
			// How it checks still unfolds, from the line of facts.
			if hasText(tt, "venue status --json") {
				t.Errorf("%s: how it checks is out before it is asked for", lang)
			}
			if err := tt.Click(L.T("wait.how.title")); err != nil {
				t.Fatal(err)
			}
			tt.Frame()
			tt.Frame()
			if !hasText(tt, "venue status --json") {
				t.Errorf("%s: how it checks does not unfold: %q", lang, tt.Texts())
			}
		}
	}
}

// D1229: a task that rests on its own wait can be stopped like one at work: the same button, in its composer.
func TestWaitHasStop(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, w := range []int{1000, 1150, 1400} {
			app, sent := waitingAlone(t, lang, nil)
			tt := focusTester(app, w)
			if err := tt.Click(app.L.T("task.action.pause")); err != nil {
				t.Fatalf("%s %d: %v", lang, w, err)
			}
			tt.Frame()
			if a, ok := lastSent[protocol.TaskAction](*sent); !ok || a.Action != "interrupt" || a.TaskID != "t2" {
				t.Errorf("%s %d: Pause sent %+v", lang, w, a)
			}
		}
	}
	app, _ := waitingAlone(t, i18n.EN, nil)
	if n := app.bulkPausable([]*store.Task{app.S.Task("t2")}); n != 1 {
		t.Errorf("Pause on a selection counts %d of one waiting task", n)
	}
}

// stoppedAlone is the same task once the person stopped it: no waiter, and what the Stop holds on its card.
func stoppedAlone(t *testing.T, lang i18n.Lang, held protocol.TruthHeld) (*App, *[]any) {
	app, sent := waitingAlone(t, lang, nil)
	oh := *app.S.OnHand
	oh.Tasks = append([]protocol.TaskCard{}, oh.Tasks...)
	for i := range oh.Tasks {
		if oh.Tasks[i].TaskID == "t2" {
			oh.Tasks[i].Truth = &protocol.TaskTruth{State: protocol.TruthStopped, Left: true, Held: &held}
		}
	}
	// A reminder about it that wakes the person isn't what it rests on.
	oh.Waiters = []protocol.Waiter{{WaiterID: "w_me", TaskID: "t2", Reason: "ask Kay", State: "armed", At: time.Now().Add(time.Hour).UTC().Format(time.RFC3339)}}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	return app, sent
}

// heldAs is that task finished, failed or asking, with their Stop on it.
func heldAs(t *testing.T, lang i18n.Lang, att protocol.Attention, state protocol.TruthState, held protocol.TruthHeld) (*App, *[]any) {
	app, sent := stoppedAlone(t, lang, held)
	oh := *app.S.OnHand
	oh.Tasks = append([]protocol.TaskCard{}, oh.Tasks...)
	for i := range oh.Tasks {
		if oh.Tasks[i].TaskID == "t2" {
			oh.Tasks[i].Attention = att
			oh.Tasks[i].Truth = &protocol.TaskTruth{State: state, Held: &held}
		}
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	return app, sent
}

// cameIn is what came in for that task, n of them from seq on.
func cameIn(app *App, seq int64, n int) {
	app.Receive(protocol.ServerFrame{T: "events", Events: func() (evs []protocol.LogEvent) {
		for i := range int64(n) {
			evs = append(evs, protocol.LogEvent{Seq: seq + i, TS: time.Now().UTC().Format(time.RFC3339), Stream: "task:t2", Origin: protocol.OriginSystem, Kind: protocol.KindTaskEvent,
				Body: json.RawMessage(`{"taskId":"t2","role":"user","from":"partner","text":"The branch moved."}`)})
		}
		return
	}()})
}

// D1229: what waits for a stopped task is one row with its count, and opens to each.
func TestWhatWaitsIsOneRow(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		app, _ := heldAs(t, lang, protocol.Done, protocol.TruthDone, protocol.TruthHeld{Stop: 90000, Came: 3})
		cameIn(app, 90001, 3)
		clear(againOpen)
		tt := focusTester(app, 1000)
		who := app.taskName(app.S.Task("t2"))
		one, many := app.L.T("relay.waits", who), app.L.T("relay.waits.many", who, 3)
		if shownTimes(tt, many) != 1 || shownTimes(tt, one) != 0 {
			t.Fatalf("%s: %q", lang, tt.Texts())
		}
		if err := tt.Click(many); err != nil {
			t.Fatal(err)
		}
		tt.Frame()
		tt.Frame()
		if shownTimes(tt, many) != 1 || shownTimes(tt, one) != 3 {
			t.Errorf("%s, opened: %q", lang, tt.Texts())
		}
	}
}

// D1229: what to do about one that didn't work stands under its status on the page's left edge, stopped or not; stopped, beside Continue.
func TestFailedActsUnderStatus(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, w := range []int{1000, 1400} {
			left := float32(0)
			for _, stopped := range []bool{true, false} {
				app, _ := heldAs(t, lang, protocol.Failed, protocol.TruthFailed, protocol.TruthHeld{Stop: 41, Came: 1})
				second := app.L.T("onhand.quiet.go")
				if !stopped {
					app.S.Task("t2").Card.Truth.Held = nil
					second = app.L.T("task.action.retry")
				}
				tt := focusTester(app, w)
				tell, ok1 := tt.Find(app.L.T("task.action.tell"))
				other, ok2 := tt.Find(second)
				status, ok3 := tt.Find("Claude Code")
				if !ok1 || !ok2 || !ok3 {
					t.Fatalf("%s %d stopped=%v: %v %v %v %q", lang, w, stopped, ok1, ok2, ok3, tt.Texts())
				}
				first, next := tell, other
				if stopped {
					first, next = other, tell
				}
				if stopped {
					says, _ := tt.Find(app.L.T("held.over"))
					left = says.X
				}
				if first.Y < status.Y+status.H || first.X-left > 24 || first.X < left || next.X <= first.X || max(first.Y-next.Y, next.Y-first.Y) > 6 {
					t.Errorf("%s %d stopped=%v: status %v first %v next %v", lang, w, stopped, status, first, next)
				}
			}
		}
	}
}

// resultKinds are what a finished task may offer: a branch with a long name to merge, an open PR ready or still in checks.
var resultKinds = []string{"branch", "ready", "later"}

// resultAs is that task done with steps of its own to take, stopped or not (held nil).
func resultAs(t *testing.T, lang i18n.Lang, kind string, held *protocol.TruthHeld) *App {
	h := protocol.TruthHeld{}
	if held != nil {
		h = *held
	}
	app, _ := heldAs(t, lang, protocol.Done, protocol.TruthDone, h)
	c := app.S.Task("t2").Card
	c.Truth.Held = held
	c.Place = protocol.Place{Kind: "repo", Device: "local", RepoPath: "/r/talk", Branch: "ducter/live-demo", BaseBranch: "release/2026-12-conference"}
	if o := app.S.Task("t2").Open; o != nil {
		o.Place = c.Place
	}
	c.LastReport = &protocol.Report{TaskID: "t2", State: "done", Summary: map[i18n.Lang]string{i18n.EN: "The demo runs end to end, with a recording for the main part.", i18n.ZH: "演示能从头跑到尾，主讲部分用录屏。"}[lang], Branch: &protocol.BranchChanges{Commits: 2}}
	app.S.Task("t2").LastReport = c.LastReport
	if kind != "branch" {
		st := &protocol.OwnedStanding{At: c.UpdatedAt, ApprovedBy: []string{"hawkingrei"}, Checks: &protocol.OwnedChecks{Total: 12, Passed: 12}, Merge: "clean"}
		if kind == "later" {
			st = &protocol.OwnedStanding{At: c.UpdatedAt, Checks: &protocol.OwnedChecks{Total: 12, Passed: 7, Pending: []string{"build", "test", "lint", "types", "docs"}}}
		}
		c.PRs = []protocol.TaskPR{{PR: "nowledge-co/talk#41", URL: "https://github.com/nowledge-co/talk/pull/41", State: "open", At: c.UpdatedAt, Standing: st}}
	}
	return app
}

// lowest is the box of the lowest button named label (the head may hold the same verb).
func lowest(tt *ui.Tester, label string) (ui.Rect, bool) {
	var r ui.Rect
	ok := false
	for _, n := range tt.AccessAll() {
		if n.Role == ui.RoleButton && strings.HasPrefix(n.Name, label) && (!ok || n.Bounds.Y > r.Y) {
			r, ok = n.Bounds, true
		}
	}
	return r, ok
}

// One place for actions on an opened task: a result's steps stand under its status, on the page's left edge, the one decision last (ui.md's Buttons), as on the web; stopped, Continue is first in their row.
func TestResultActsUnderStatus(t *testing.T) {
	auto := &protocol.TruthHeld{Stop: 41, Came: 2, Round: &protocol.HeldRound{ID: "r1", Name: "Mem upkeep"}}
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, w := range []int{1000, 1400} {
			for _, kind := range resultKinds {
				for _, held := range []*protocol.TruthHeld{nil, auto} {
					app := resultAs(t, lang, kind, held)
					L := app.L
					want := map[string][]string{"branch": {L.T("result.pr"), L.T("result.merge", "release/2026-12-conference")}, "ready": {L.T("info.pr.open"), L.T("onhand.prs.merge")}, "later": {L.T("info.pr.open"), L.T("pr.merge.later")}}[kind]
					if held != nil {
						want = append(append([]string{L.T("onhand.quiet.go")}, want...), L.T("held.pause"))
					}
					tt := focusTester(app, w)
					status, _ := tt.Find("Claude Code")
					left, _ := tt.Find(L.T("task.tag.done"))
					var x, y float32
					for i, label := range want {
						r, ok := lowest(tt, label)
						if !ok || r.Y < status.Y+status.H {
							t.Fatalf("%s %d %s held=%v: %q at %v, status %v: %q", lang, w, kind, held != nil, label, r, status, tt.Texts())
						}
						if i == 0 && (r.X < left.X-24 || r.X > left.X+24) {
							t.Errorf("%s %d %s held=%v: %q at %v, status tag %v", lang, w, kind, held != nil, label, r, left)
						}
						if i > 0 && (r.Y != y || r.X <= x) {
							t.Errorf("%s %d %s held=%v: %q is out of order, or on another line", lang, w, kind, held != nil, label)
						}
						x, y = r.X, r.Y
					}
				}
			}
		}
	}
}

// D1229: a Stop on finished work: it still reads as finished, says it is stopped and what came in, and has one Continue.
func TestStopOnFinishedWork(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for att, state := range map[protocol.Attention]protocol.TruthState{protocol.Done: protocol.TruthDone, protocol.Failed: protocol.TruthFailed, protocol.NeedsYou: protocol.TruthNeedsYou} {
			app, sent := heldAs(t, lang, att, state, protocol.TruthHeld{Stop: 41, Came: 3})
			tt := focusTester(app, 1000)
			why := map[bool]string{true: "held.asks", false: "held.over"}[att == protocol.NeedsYou]
			if timesSaid(tt, app.L.T(why)) != 1 || timesSaid(tt, app.L.T("held.came", 3)) != 1 || slices.Contains(tt.Texts(), app.L.T("subject.left")) || hasText(tt, app.L.T("task.action.pause")) || hasText(tt, app.L.T("task.action.retry")) {
				t.Errorf("%s %s: %q", lang, att, tt.Texts())
			}
			if err := tt.Click(app.L.T("onhand.quiet.go")); err != nil {
				t.Fatalf("%s %s: %v", lang, att, err)
			}
			if a, ok := lastSent[protocol.PastContinue](*sent); !ok || a.Stop != 41 || !a.Tap {
				t.Errorf("%s %s: Continue sent %+v", lang, att, a)
			}
		}
	}
}

// D1229: a stopped round of an Auto without a goal names the next one, which runs all the same, and can pause the Auto.
func TestStoppedRoundNamesTheNext(t *testing.T) {
	next := time.Now().Add(26 * time.Hour)
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		app, sent := stoppedAlone(t, lang, protocol.TruthHeld{Round: &protocol.HeldRound{ID: "r1", Name: "Mem upkeep", Next: next.UTC().Format(time.RFC3339)}})
		tt := focusTester(app, 1000)
		if want := app.L.T("held.round.day", "Mem upkeep", app.pad(app.soon(next))); timesSaid(tt, want) != 1 {
			t.Errorf("%s: %q isn't said: %q", lang, want, tt.Texts())
		}
		if err := tt.Click(app.L.T("held.pause")); err != nil {
			t.Fatal(err)
		}
		if a, ok := lastSent[protocol.OngoingAct](*sent); !ok || a.Kind != "routine" || a.ID != "r1" || a.Action != "pause" {
			t.Errorf("%s: Pause sent %+v", lang, a)
		}
		app, _ = stoppedAlone(t, lang, protocol.TruthHeld{Round: &protocol.HeldRound{ID: "r1", Name: "Mem upkeep", Goal: true}})
		tt = focusTester(app, 1000)
		if timesSaid(tt, app.L.T("held.goal", "Mem upkeep")) != 1 || hasText(tt, app.L.T("held.pause")) {
			t.Errorf("%s: with a goal: %q", lang, tt.Texts())
		}
	}
}

// D1229: between rounds, and stopped between two, it says what a round does: nothing waits for that.
func TestRoundIsNoWait(t *testing.T) {
	for lang, does := range map[i18n.Lang][2]string{i18n.EN: {"look at new feedback", "Look at new feedback"}, i18n.ZH: {"看一遍新的反馈", "看一遍新的反馈"}} {
		on, _ := waitingAlone(t, lang, roundOf(does[0]))
		off, _ := stoppedAlone(t, lang, protocol.TruthHeld{Name: does[0], Kind: "rounds"})
		for _, app := range []*App{on, off} {
			tt := focusTester(app, 1000)
			if !hasText(tt, does[1]) || timesSaid(tt, app.waitLine(does[0])) != 0 {
				t.Errorf("%s: a round is said as a wait: %q", lang, tt.Texts())
			}
		}
	}
}

// roundOf makes the wait the time of the task's next round.
func roundOf(does string) func(w *protocol.Waiter) {
	return func(w *protocol.Waiter) {
		w.Check, w.Kind, w.NextLookAt, w.LastLookAt, w.Until, w.Looks = nil, "timer", "", "", "", 0
		w.At, w.Wakes, w.Round, w.Reason = time.Now().Add(40*time.Minute).UTC().Format(time.RFC3339), "task", true, does
	}
}

// D1229: after a Stop the page still says what it waited for, why nothing comes, and offers its row's Continue.
func TestStoppedWaitStays(t *testing.T) {
	soon := time.Now().Add(time.Hour).UTC().Format(time.RFC3339)
	gone := time.Now().Add(-time.Hour).UTC().Format(time.RFC3339)
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, k := range []struct {
			held protocol.TruthHeld
			why  string
			past bool
		}{
			{protocol.TruthHeld{Name: "PR #1592's CI passes", Kind: "look", Until: soon}, "held.look", false},
			{protocol.TruthHeld{Name: "PR #1592's CI passes", Kind: "look", Until: gone}, "held.passed.until", true},
			{protocol.TruthHeld{Name: "the event ends", Kind: "time", At: soon}, "held.time", false},
			{protocol.TruthHeld{Name: "the event ends", Kind: "time", At: gone}, "held.passed", true},
			{protocol.TruthHeld{Name: "new feedback", Kind: "rounds"}, "held.rounds", false},
			{protocol.TruthHeld{Name: "PR #1592's CI passes", Kind: "look", Until: gone, Away: "MacBook Pro"}, "held.away", true},
			{protocol.TruthHeld{}, "held.rest", false},
		} {
			for _, w := range []int{1000, 1400} {
				app, sent := stoppedAlone(t, lang, k.held)
				tt := focusTester(app, w)
				if k.held.Name != "" && timesSaid(tt, app.waitSaid(k.held.Name, k.held.Kind == "rounds")) != 1 {
					t.Errorf("%s %d %+v: what it waited for isn't said once: %q", lang, w, k.held, tt.Texts())
				}
				why := app.L.T(k.why)
				if k.past {
					said := strings.SplitN(app.L.T(k.why, "|"), "|", 2)
					if why = said[0]; why == "" {
						why = said[1]
					}
				}
				if timesSaid(tt, why) != 1 {
					t.Errorf("%s %d %+v: %q isn't said once: %q", lang, w, k.held, why, tt.Texts())
				}
				for _, no := range []string{app.L.T("wait.look"), app.L.T("wait.cancel"), app.L.T("task.action.pause")} {
					if hasText(tt, no) {
						t.Errorf("%s %d %+v: a stopped task offers %q", lang, w, k.held, no)
					}
				}
				if err := tt.Click(app.L.T("onhand.quiet.go")); err != nil {
					t.Fatal(err)
				}
				tt.Frame()
				if a, ok := lastSent[protocol.PastContinue](*sent); !ok || a.TaskID != "t2" || !a.Tap || a.Words != app.L.T("onhand.quiet.go") {
					t.Errorf("%s %d: Continue sent %+v", lang, w, a)
				}
				if !hasText(tt, app.L.T("onhand.quiet.go.busy")) {
					t.Errorf("%s %d: Continue doesn't say it is on its way", lang, w)
				}
			}
		}
	}
}

func TestWaitDeadlineWithinADay(t *testing.T) {
	app, _ := waitingAlone(t, i18n.EN, func(w *protocol.Waiter) { w.Until = time.Now().Add(5 * time.Hour).UTC().Format(time.RFC3339) })
	if tt := focusTester(app, 1400); !hasText(tt, app.waitCaption(app.S.WaiterFor("t2"))) {
		t.Errorf("a deadline within a day is not said: %q", tt.Texts())
	}
}

// A wait on a time alone is its title and its state.
func TestWaitOnATime(t *testing.T) {
	app, _ := waitingAlone(t, i18n.EN, func(w *protocol.Waiter) {
		w.Check, w.Kind, w.NextLookAt, w.LastLookAt, w.Until, w.Looks, w.EveryMs = nil, "timer", "", "", "", 0, 0
		w.At = time.Now().Add(90 * time.Minute).UTC().Format(time.RFC3339)
	})
	tt := focusTester(app, 1400)
	w := app.S.WaiterFor("t2")
	if timesSaid(tt, app.waitLine(w.Reason)) != 1 || !hasText(tt, app.backWords(w)) {
		t.Errorf("not its title and its state: %q", tt.Texts())
	}
	for _, no := range []string{app.L.T("wait.look"), app.L.T("wait.cancel"), app.L.T("wait.each_new")} {
		if hasText(tt, no) {
			t.Errorf("a wait on a time says %q", no)
		}
	}
}

// The transcript keeps its wait line where the title says something else.
func TestWaitLineWhereTheTitleDoesNot(t *testing.T) {
	app, _ := waitingAlone(t, i18n.EN, nil)
	if !app.waitStands(app.S.Task("t2")) {
		t.Fatal("the block does not stand")
	}
	oh := *app.S.OnHand
	oh.Tasks = append([]protocol.TaskCard{}, oh.Tasks...)
	for i := range oh.Tasks {
		if oh.Tasks[i].TaskID == "t2" {
			oh.Tasks[i].Attention = protocol.Working
		}
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	if app.waitStands(app.S.Task("t2")) {
		t.Error("the block stands for a task at work")
	}
}

// A group's part wears its own row's mark: a wait is the clock.
func TestGroupPartsWearRowMarks(t *testing.T) {
	app, _ := waitingApp(t, i18n.EN, nil)
	for id, want := range map[string]rowSign{"t1": signWorking, "t2": signWaiting, "t3": app.signOf(app.S.Task("t3")), "x1": ""} {
		if got := app.partSign(groupRow{taskID: id, att: app.S.Task(id).Attention()}); got != want {
			t.Errorf("part %s wears %q, want %q", id, got, want)
		}
	}
	if got := app.partSign(groupRow{key: "held"}); got != "" {
		t.Errorf("a part in line wears %q", got)
	}
}

// DUCTER_WAITING_SHOTS=<dir> go test ./internal/views -run WaitingShots
func TestWaitingShots(t *testing.T) {
	dir := os.Getenv("DUCTER_WAITING_SHOTS")
	if dir == "" {
		t.Skip("DUCTER_WAITING_SHOTS=<dir> to write the shots")
	}
	_ = os.MkdirAll(dir, 0o755)
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, dark := range []bool{false, true} {
			paper := map[bool]string{false: "light", true: "dark"}[dark]
			shot := func(app *App, name string, w int) {
				tt := ui.NewTesterWith(app.View, w, 860, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
				tt.SetScale(2)
				tt.SetDark(dark)
				tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
				sbSettle(tt)
				goingShot(t, tt, filepath.Join(dir, "waiting-"+name+"-"+strconv.Itoa(w)+"-"+string(lang)+"-"+paper+".png"), nil)
			}
			for _, w := range []int{1000, 1400} {
				app, _ := waitingAlone(t, lang, nil)
				shot(app, "task", w)
				reason := app.S.WaiterFor("t2").Reason
				app, _ = stoppedAlone(t, lang, protocol.TruthHeld{Name: reason, Kind: "look"})
				shot(app, "stopped", w)
				app, _ = stoppedAlone(t, lang, protocol.TruthHeld{})
				shot(app, "stopped-rest", w)
				app, _ = stoppedAlone(t, lang, protocol.TruthHeld{Away: "MacBook Pro"})
				shot(app, "stopped-away", w)
				does := map[i18n.Lang]string{i18n.EN: "look at new feedback", i18n.ZH: "看一遍新的反馈"}[lang]
				auto := map[i18n.Lang]string{i18n.EN: "Mem upkeep", i18n.ZH: "Mem 日常维护"}[lang]
				app, _ = stoppedAlone(t, lang, protocol.TruthHeld{Came: 2, Round: &protocol.HeldRound{ID: "r1", Name: auto, Next: time.Now().Add(26 * time.Hour).UTC().Format(time.RFC3339)}})
				shot(app, "held-round", w)
				app, _ = stoppedAlone(t, lang, protocol.TruthHeld{Round: &protocol.HeldRound{ID: "r1", Name: auto, Goal: true}})
				shot(app, "held-goal", w)
				app, _ = heldAs(t, lang, protocol.Done, protocol.TruthDone, protocol.TruthHeld{Stop: 90000, Came: 3})
				cameIn(app, 90001, 3)
				shot(app, "held-done", w)
				app, _ = heldAs(t, lang, protocol.Failed, protocol.TruthFailed, protocol.TruthHeld{Stop: 90000, Came: 1})
				cameIn(app, 90001, 1)
				shot(app, "held-failed", w)
				app, _ = heldAs(t, lang, protocol.Failed, protocol.TruthFailed, protocol.TruthHeld{})
				app.S.Task("t2").Card.Truth.Held = nil
				shot(app, "failed", w)
				for _, kind := range resultKinds {
					shot(resultAs(t, lang, kind, nil), "result-"+kind, w)
					shot(resultAs(t, lang, kind, &protocol.TruthHeld{Stop: 90000, Came: 2, Round: &protocol.HeldRound{ID: "r1", Name: auto, Next: time.Now().Add(26 * time.Hour).UTC().Format(time.RFC3339)}}), "held-result-"+kind, w)
				}
				app, _ = stoppedAlone(t, lang, protocol.TruthHeld{Name: does, Kind: "rounds"})
				shot(app, "stopped-rounds", w)
				app, _ = waitingAlone(t, lang, roundOf(does))
				shot(app, "rounds", w)
			}
			app, _ := waitingApp(t, lang, nil)
			app.OpenTask("t2")
			shot(app, "group-3", 1700)
			app, _ = waitingAlone(t, lang, nil)
			app.open["endwait:t2"] = true
			shot(app, "how", 1400)
			app, _ = waitingAlone(t, lang, func(w *protocol.Waiter) {
				w.Check, w.Kind, w.NextLookAt, w.LastLookAt, w.Until, w.Looks = nil, "timer", "", "", "", 0
				w.At = time.Now().Add(90 * time.Minute).UTC().Format(time.RFC3339)
			})
			shot(app, "time", 1000)
			app, _ = waitingApp(t, lang, nil)
			app.Route = RouteOnHand
			shot(app, "group-card", 1400)
			limit, _, _ := limitApp(t, lang)
			limit.OpenTask("t_l1")
			limit.S.Task("t_l1").HistoryLoaded = true
			shot(limit, "limit", 1000)
		}
	}
}

// D1214: its own program still runs while it rests: at work, said by what runs, its wait block kept.
func TestOwnRunIsWork(t *testing.T) {
	const run = "The program it waits for is still running, until the browser tests end"
	app, _ := waitingAlone(t, i18n.EN, nil)
	oh := *app.S.OnHand
	oh.Tasks = append([]protocol.TaskCard{}, oh.Tasks...)
	for i := range oh.Tasks {
		if oh.Tasks[i].TaskID == "t2" {
			oh.Tasks[i].Residency = "warm"
			oh.Tasks[i].Truth = &protocol.TaskTruth{State: protocol.TruthWorking, Wait: &protocol.TruthWait{Name: run}}
		}
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	task := app.S.Task("t2")
	if task.Attention() != protocol.Working || app.signOf(task) != signWorking {
		t.Errorf("not at work: %v %v", task.Attention(), app.signOf(task))
	}
	if got := app.storyOf(task).words; got != run {
		t.Errorf("its row says %q", got)
	}
	tt := focusTester(app, 1400)
	if timesSaid(tt, run) != 1 || !hasText(tt, app.L.T("wait.look")) {
		t.Errorf("the page doesn't say it once, with its wait's own buttons: %q", tt.Texts())
	}
}
