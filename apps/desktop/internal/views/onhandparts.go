package views

// D467: On hand reads by attention, in one card shape. A wait nothing will
// bring back on its own (no waiter of any kind, not a question put off, not
// a computer that will come back) has stopped: it stands in 等你 with its one
// action, never as a grey row under 在等. A task that didn't work out stands
// there too. 今天做完 holds what finished today; yesterday's fold under it.
// The strip, the partner's line, the sections and the keys all read this
// one split. The web reads the same (apps/web/src/onhand.tsx).

import (
	"strings"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// stopAfter is how long a wait with nothing to bring it back may stand
// before it is said to have stopped (an agent arms its waiter just after
// it reports; that moment is not a stop).
const stopAfter = 30 * time.Minute

// stoppedWait: a waiting task nothing will bring back on its own.
func (a *App) stoppedWait(task *store.Task) bool {
	if task.Attention() != protocol.Blocked || task.Lent() || task.LeftStopped() {
		return false
	}
	// D796 (issue #387): when core has said where the task stands (D661), that is the
	// answer, never second-guessed by a rule of the client's own. A wait core named (a PR on CI
	// or a reviewer, the next round, an answer put off, another agent, a computer, a blind read in
	// its half hour) comes back by itself: never a stop. A stop core already aged is one. Only a
	// fresh stop is aged here, by the same clock, because the snapshot is older than now.
	if truth := task.TruthNow(); truth != nil {
		switch truth.State {
		case protocol.TruthWaiting:
			return false
		case protocol.TruthNeedsYou:
			return truth.Needs == "stopped"
		}
	}
	if _, later := a.laterRow(task); later {
		return false // D382: it asks again at its time
	}
	if a.S.WaiterFor(task.ID) != nil {
		return false // a time, a check, an event or a limit's reset brings it back
	}
	if r := task.Reason(); strings.HasPrefix(r, "device:asleep:") || strings.HasPrefix(r, "device:closing:") {
		return false // a computer that said it would sleep wakes by itself (D157), and a session still ending ends (D1165)
	}
	if a.S.BridgeWaitFor(task.ID) != nil {
		return false // D656: another agent's answer will come into it
	}
	// D467 round 4: one that went away (device:unreachable) for half an hour needs the person.
	at := task.FinishedAt()
	return !at.IsZero() && a.Now().Sub(at) >= stopAfter
}

// stopIsYours (D1286): a stop that is the person's: the home says there is something in it to answer or
// do. Any other is only stopped. The web's stopIsYours (onhand.tsx).
func (a *App) stopIsYours(task *store.Task) bool {
	if !a.stoppedWait(task) {
		return false
	}
	needs, ok := a.needsUnderTruth(task)
	return needs || !ok
}

// finishedToday: finished well (or being checked) on today's date.
func (a *App) finishedToday(task *store.Task) bool {
	att := task.Attention()
	if att != protocol.Done && att != protocol.DoneClaimed {
		return false
	}
	at := task.FinishedAt()
	if at.IsZero() {
		return true
	}
	now := a.Now()
	y, m, d := now.Date()
	ay, am, ad := at.In(now.Location()).Date()
	return ay == y && am == m && ad == d
}

// boardSplit is the board's tasks by section (D467).
type boardSplit struct {
	// ready (D508): a finished task whose PR is ready to merge: the merge is
	// the person's. A finished task whose PR waits on CI or a reviewer is in
	// waiting; only a merged or closed one is done.
	needs, stopped, ready, failed, working, waiting, today, earlier []*store.Task
	// going (D1099): its round is done and the person is still in it.
	going []*store.Task
	// left (D1164): the person left it stopped: a rest of its own.
	left []*store.Task
}

func (a *App) splitOf(b store.Board) boardSplit {
	var s boardSplit
	s.needs = b.Lanes[store.LaneNeedsYou]
	s.working = append([]*store.Task(nil), b.Lanes[store.LaneWorking]...)
	for _, x := range b.Lanes[store.LaneWaiting] {
		if _, _, ok := mendingOf(x); ok {
			s.working = append(s.working, x) // D473, D471: Ducter is mending it: at work, not yours yet
			continue
		}
		// D915: under core's truth, its needs-you list says it (a look here never
		// takes a stop out of a count that still counts it).
		if needs, ok := a.needsUnderTruth(x); ok {
			if needs {
				s.stopped = append(s.stopped, x)
			} else {
				s.waiting = append(s.waiting, x)
			}
			continue
		}
		// D517: a stop the person has looked at waits with the rest (its card keeps 接着做).
		if a.stoppedWait(x) && !a.looked(x) {
			s.stopped = append(s.stopped, x)
		} else {
			s.waiting = append(s.waiting, x)
		}
	}
	truth := a.underTruth()
	for _, x := range b.Lanes[store.LaneDone] {
		_, _, mending := mendingOf(x)
		needs, _ := a.needsUnderTruth(x)
		switch {
		case x.LeftStopped():
			s.left = append(s.left, x)
		case mending:
			s.working = append(s.working, x)
		case x.Lent() && !needs: // D1161: in the person's terminal, not done
			s.waiting = append(s.waiting, x)
		// D915: under core's truth a failure is a fact, not a question: it is not
		// in the count, so it stands with what finished on its day (its card keeps 再试一次); a
		// PR to merge stands in 待你处理 exactly while the count counts it.
		case truth && needs:
			s.ready = append(s.ready, x)
		case truth && x.Attention() == protocol.Failed:
			if onDay(x.FinishedAt(), a.Now()) {
				s.today = append(s.today, x)
			} else {
				s.earlier = append(s.earlier, x)
			}
		case truth && prStandsAt(x) != "":
			s.waiting = append(s.waiting, x)
		// D517: a failure or a PR ready to merge the person has looked at
		// leaves 等你: the failure stands with what finished on its day, the PR
		// with what waits (each card keeps its action).
		case x.Attention() == protocol.Failed && a.looked(x):
			if onDay(x.FinishedAt(), a.Now()) {
				s.today = append(s.today, x)
			} else {
				s.earlier = append(s.earlier, x)
			}
		case x.Attention() == protocol.Failed:
			s.failed = append(s.failed, x)
		case prStandsAt(x) == "needs" && a.looked(x):
			s.waiting = append(s.waiting, x)
		case prStandsAt(x) == "needs":
			s.ready = append(s.ready, x)
		case prStandsAt(x) == "waiting":
			s.waiting = append(s.waiting, x)
		case stillGoing(x):
			s.going = append(s.going, x)
		case a.finishedToday(x):
			s.today = append(s.today, x)
		default:
			s.earlier = append(s.earlier, x)
		}
	}
	return s
}

// prStandsAt is where the board stands a finished task under its open PR
// ("needs", "waiting"), or "" when it has none open (D508).
func prStandsAt(task *store.Task) string {
	_, _, st := prRow(task)
	return st
}

// mendingOf: a failure or a stop Ducter is mending right now (D473): its
// newest event is a repair under way, not the partner's rethink (which may
// still ask the person). how and name say it in the steps' words.
func mendingOf(task *store.Task) (how, name string, ok bool) {
	att := task.Attention()
	if att != protocol.Failed && att != protocol.Blocked {
		return
	}
	// The home's word on the card first (it read the task's newest event);
	// else what streamed since.
	if m := task.Card; m != nil && m.Mending != nil {
		if m.Mending.Cls == "stall" {
			return "stall", "", true
		}
		how := m.Mending.How
		if how == "" {
			how = "reopen"
		}
		return how, m.Mending.Name, true
	}
	for i := len(task.Events) - 1; i >= 0; i-- {
		e := &task.Events[i]
		switch e.Kind {
		case protocol.KindTaskState, protocol.KindReport:
			return
		case "mend":
			var b struct{ Cls, Rung, How, Name, State string }
			if e.Decode(&b) != nil || b.State != "going" || b.Rung == "rethink" {
				return
			}
			if b.Cls == "stall" {
				return "stall", "", true
			}
			if b.How == "" {
				b.How = "reopen"
			}
			return b.How, b.Name, true
		}
	}
	// A client that just connected: the home's word on the card.
	if m := task.Card; m != nil && m.Mending != nil {
		if m.Mending.Cls == "stall" {
			return "stall", "", true
		}
		how := m.Mending.How
		if how == "" {
			how = "reopen"
		}
		return how, m.Mending.Name, true
	}
	return
}
