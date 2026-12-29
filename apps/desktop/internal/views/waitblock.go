package views

// D1154: an opened task that waits says it once. Its title is what it waits for and its state when it
// is back; under them one quiet line of facts and the two things to do about it. No ring, no track, and
// the transcript's own wait line is left out while this stands.

import (
	"math"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// waitStands: the head says what this task waits for (taskHeadline), so nothing under it does.
func (a *App) waitStands(task *store.Task) bool {
	return a.S.WaiterFor(task.ID) != nil && (task.Attention() == protocol.Blocked || task.OwnRun() != "") && task.Browsing() == ""
}

// heldStands (D1229): whether its page says the person stopped it, with Continue. One that stopped by
// itself has its bar over the composer (D1171).
func (a *App) heldStands(task *store.Task) bool {
	return task.Attention() == protocol.Blocked && (task.LeftStopped() || task.HeldBy() != nil && !a.stoppedWait(task))
}

// heldBeside (D1229): finished, or asking, and their Stop stands on it all the same: its state stays, and
// one block says the rest.
func (a *App) heldBeside(task *store.Task) bool {
	return task.HeldBy() != nil && !a.stoppedWait(task) && (finished(task) || task.Attention() == protocol.NeedsYou)
}

// heldFor is what a task the person stopped was waiting for (or what its rounds do), in the words it had while it waited; "" when nothing.
func (a *App) heldFor(task *store.Task) string {
	if h := task.HeldBy(); h != nil && h.Name != "" && !finished(task) && task.Attention() != protocol.NeedsYou {
		return a.waitSaid(h.Name, h.Kind == "rounds")
	}
	return ""
}

// heldWhy is why nothing comes by itself now, or that the time it had has passed.
func (a *App) heldWhy(task *store.Task) string {
	h := task.HeldBy()
	if h == nil {
		h = &protocol.TruthHeld{}
	}
	if h.Away != "" {
		return a.tp("held.away", h.Away)
	}
	if r := h.Round; r != nil {
		at := store.ParseTime(r.Next)
		switch {
		case r.Goal:
			return a.L.T("held.goal", r.Name)
		case at.IsZero():
			return a.L.T("held.round", r.Name)
		case onDay(at, a.Now()):
			return a.L.T("held.round.at", r.Name, a.pad(a.soon(at)))
		}
		return a.L.T("held.round.day", r.Name, a.pad(a.soon(at)))
	}
	if finished(task) {
		return a.L.T("held.over")
	}
	if task.Attention() == protocol.NeedsYou {
		return a.L.T("held.asks")
	}
	past := func(at time.Time) bool { return !at.IsZero() && !at.After(a.Now()) }
	if at := store.ParseTime(h.At); past(at) {
		return a.tp("held.passed", a.soon(at))
	}
	if at := store.ParseTime(h.Until); past(at) {
		return a.tp("held.passed.until", a.soon(at))
	}
	switch h.Kind {
	case "look", "time", "rounds":
		return a.L.T("held." + h.Kind)
	}
	return a.L.T("held.rest")
}

// heldSays is heldWhy and, a fact of its own, how much came in while it was stopped.
func (a *App) heldSays(task *store.Task) []string {
	says := []string{a.heldWhy(task)}
	if h := task.HeldBy(); h != nil && h.Came == 1 {
		says = append(says, a.L.T("held.came.one"))
	} else if h != nil && h.Came > 1 {
		says = append(says, a.L.T("held.came", h.Came))
	}
	return says
}

// heldBlock stands where the wait stood while the person's Stop holds it (D1229): the title keeps what it
// waited for, this says why nothing comes, and 接着做 / Continue is its row's own button.
func (a *App) heldBlock(c *ui.Context, task *store.Task) {
	t := a.T
	c.After(30 * time.Second) // its time may pass meanwhile
	ui.Column(c.Key("wait")).Gap(t.S3).MaxWidth(readMeasure).MinWidth(0).Children(func() {
		ui.Row(c.Key("line")).GapX(t.S3).GapY(t.S1).Wrap().MinWidth(0).Children(func() {
			for i, s := range a.heldSays(task) {
				uiText(c.Key(i), s).FontSize(t.SM).LineHeight(1.45).TextColor(t.InkMuted).FontFeatures("tnum").MinWidth(0)
			}
		})
		if !offersResult(task) { // else they stand in its result's own row (nextActs)
			a.fixButtons(c, "acts", a.heldActs(task), t.Bg, nil)
		}
	})
}

// heldActs is what their Stop offers on the task's own page. The one to press stands last (fixButtons draws
// them from the end), so Continue is first here. Put down stays on its row and in ⋯.
func (a *App) heldActs(task *store.Task) stuckFix {
	f := a.heldFix(task.ID)
	f.buttons = f.buttons[:1]
	if task.Attention() == protocol.Failed && task.Cant() == nil {
		f.buttons = append([]fixButton{{a.L.T("task.action.tell"), btnText, func() { a.focusComposer = true }, "", ""}}, f.buttons...)
	}
	if r := task.HeldBy().Rounds(); r != nil {
		key := "ongoing:routine:" + r.ID + ":pause"
		f.buttons = append([]fixButton{{a.L.T("held.pause"), btnText, func() { a.actOngoing(key, "routine", r.ID, "pause", nil) }, key, a.L.T("held.pause")}}, f.buttons...)
	}
	return f
}

// heldAround puts them around a result's own steps, in its row: Continue now, the quiet rest when the steps are drawn.
func (a *App) heldAround(c *ui.Context, task *store.Task) func() {
	bs := a.heldActs(task).buttons
	a.fixButton(c, bs[len(bs)-1], a.actsHeight(true), a.T.Bg)
	return func() {
		for _, b := range slices.Backward(bs[:len(bs)-1]) {
			a.fixButton(c, b, a.actsHeight(true), a.T.Bg)
		}
	}
}

// waitSays is the wait's facts, each its own: when it looks again, how often, when it last looked and
// what it found, and the day it gives up once that is within a day. tip is the rest: that day while it
// is further off, and how many times it has looked. A wait on a time alone has none.
func (a *App) waitSays(task *store.Task, w *protocol.Waiter, m *taskMemo) (says []string, tip string) {
	if w.Check == nil && w.Event == nil {
		return nil, ""
	}
	if _, left, ok := a.backOf(w); ok {
		says = append(says, a.nextWords(left))
	}
	if w.Check != nil {
		every := w.EveryMs
		if every <= 0 {
			every = 5 * 60_000
		}
		says = append(says, a.L.T("wait.every", max(1, int(math.Round(float64(every)/60_000)))))
	} else {
		says = append(says, a.L.T("wait.each_new"))
	}
	wakes, woke := a.wakesOf(task, m.blocks)
	looked := store.ParseTime(w.LastLookAt)
	last := woke
	if looked.After(last) {
		last = looked
	}
	if !last.IsZero() {
		says = append(says, a.tp("watch.last", hhmm(last)))
		if !looked.IsZero() && !looked.Before(woke) {
			says = append(says, a.L.T("watch.nothing"))
		}
	}
	var more []string
	if until := store.ParseTime(w.Until); !until.IsZero() {
		if words := a.waitCaption(w); until.Sub(a.Now()) <= 24*time.Hour {
			says = append(says, words)
		} else {
			more = append(more, words)
		}
	}
	switch n := wakes + w.Looks; {
	case n == 1:
		more = append(more, a.L.T("watch.tally.one"))
	case n > 1:
		more = append(more, a.L.T("watch.tally", n))
	}
	return says, strings.Join(more, "\n")
}

// waitBlock is what stands under the title of a task resting on a wait of its own: the facts (a
// chevron after the last unfolds how it checks), then 现在就去看一次 / Check now and 不用再去看了 / Stop checking. When the wait
// comes true it says so for a moment, then the task carries on.
func (a *App) waitBlock(c *ui.Context, task *store.Task, m *taskMemo) {
	t := a.T
	w := a.S.WaiterFor(task.ID)
	if w == nil && (a.heldStands(task) || a.heldBeside(task)) {
		a.heldBlock(c, task)
		return
	}
	if w == nil {
		at, ok := a.S.Arrived[task.ID]
		left := 2600*time.Millisecond - c.Now().Sub(at)
		if !ok || left <= 0 {
			return
		}
		c.After(left)
		ui.Row(c.Key("wait")).Gap(t.S2).AlignItems(ui.Center).Role(ui.RoleStatus).Children(func() {
			ui.Box(c.Key("mark")).Size(20, 20).Shrink(0).AccessHidden(true).Draw(drawGroupMark("done", t.Done.Dot, t.Bg))
			uiText(c, a.L.T("watch.met")).FontSize(t.SM).FontWeight(600).TextColor(t.Ink)
		})
		return
	}
	if task.Attention() != protocol.Blocked && task.OwnRun() == "" {
		return
	}
	c.After(30 * time.Second) // its minutes move only as time does
	if w.Limit != nil {
		a.limitCard(c, w)
		return
	}
	says, tip := a.waitSays(task, w, m)
	if len(says) == 0 {
		return
	}
	key := "endwait:" + task.ID
	open := a.open[key]
	ui.Column(c.Key("wait")).Gap(t.S3).MaxWidth(readMeasure).MinWidth(0).Children(func() {
		ui.Column(c.Key("said")).MinWidth(0).Children(func() {
			how := a.L.T("wait.how.title")
			line := ui.Row(c.Key("line")).GapX(t.S3).GapY(t.S1).AlignItems(ui.Center).Wrap().MinWidth(0)
			if tip != "" {
				line.Tooltip(tip)
			}
			line.Children(func() {
				for i, s := range says {
					ui.Row(c.Key(i)).Gap(t.S1).AlignItems(ui.Center).MinWidth(0).Children(func() {
						uiText(c, s).FontSize(t.SM).LineHeight(1.45).TextColor(t.InkMuted).FontFeatures("tnum").MinWidth(0).Shrink(1)
						// The chevron stays beside the last fact, wherever that wraps.
						if i == len(says)-1 && a.iconButtonTip(c, "how", how, how, 20, btnText, func(col ui.Color) func(p *ui.Painter, r ui.Rect) { return drawChevron(col, open) }) {
							a.open[key] = !open
						}
					})
				}
			})
			if open {
				a.waitHow(c, task)
			}
		})
		ui.Row(c.Key("acts")).Gap(t.S2).AlignItems(ui.Center).Wrap().Children(func() {
			if a.button(c, a.L.T("wait.look"), btnSecondary, t.ControlSM, t.Bg) {
				a.actWaiter("w:"+w.WaiterID+":look", w.WaiterID, "look")
			}
			if a.button(c, a.L.T("wait.cancel"), btnText, t.ControlSM, t.Bg) {
				a.actWaiter("w:"+w.WaiterID+":cancel", w.WaiterID, "cancel")
			}
		})
	})
}
