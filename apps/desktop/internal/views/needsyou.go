package views

// D517: the person's one count, from one source. Every number that says
// "needs you" (the Dock badge, the menu bar, a partner's badge in the list
// of partners, the conversation's line and On hand's head) counts the
// items needsYou returns, and On hand draws each of them under 等你 with
// its one action. Before, three counts disagreed: the badges counted the
// tasks that ask and the open questions (the home's count of a partner's
// questions also held offers and questions put off till later), while On
// hand's head also counted what stopped, what didn't work out and a PR
// ready to merge; and a group card whose part stopped stood under 在做 or
// 在等, so the head said "2 stopped" and the list showed neither.
//
// What only needs a look (a stop, a failure, a PR ready to merge) leaves
// the count once the person has opened it after it last changed (on this
// device); a question leaves it when it is answered.

import (
	"slices"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// onDay: at falls on now's local date (a zero time counts as today).
func onDay(at, now time.Time) bool {
	if at.IsZero() {
		return true
	}
	y, m, d := now.Date()
	ay, am, ad := at.In(now.Location()).Date()
	return ay == y && am == m && ad == d
}

// needItem is one thing the person's count counts.
type needItem struct {
	task    *store.Task
	group   string // a stopped line (D360), counted once as the line
	dec     *store.DecisionState
	ask     *protocol.PartnerAsk
	keep    string // a truth item that lives on a Keep or a routine, with no task row
	partner string
	// line is what the item asks, in one line (core's waitsFor); need is why (a paused routine,
	// a Keep's held item); keepOf names the Auto a question comes from (D915).
	line   string
	need   string
	keepOf string
}

// looked: a stop, a failure or a PR ready to merge the person opened after
// it last changed (this device's seen mark). A question is never "looked".
func (a *App) looked(task *store.Task) bool {
	if task == nil || task.Attention() == protocol.NeedsYou || task.Card == nil || task.Card.UpdatedAt == "" {
		return false
	}
	seen := store.ParseTime(a.Local.SeenAt(task.ID))
	return !seen.IsZero() && !store.ParseTime(task.Card.UpdatedAt).After(seen)
}

// needsYouIn is what needs the person on a board: its tasks (and stopped
// lines) always, the questions of no task with all (they belong to no
// project's lens).
//
// D661 (private research, 2026-11-27 §3.3): when the snapshot carries core's one truth, the items and only
// the items in its needs-you list are the person's count, in 等你's group order; the old split is
// the fallback for a home without it.
func (a *App) needsYouIn(b store.Board, all bool) []needItem {
	items := a.needsYouAll(b, all)
	return slices.DeleteFunc(items, func(it needItem) bool { // D1276: answered here, whatever the home still says
		return it.task != nil && answered(a.S.PendingDecision(it.task.ID))
	})
}

// needsYouAll is needsYouIn with the ones just answered still in their places (⌘J goes on from there).
func (a *App) needsYouAll(b store.Board, all bool) []needItem {
	if a.S.OnHand != nil && a.S.OnHand.Truth != nil {
		return a.needsYouOfTruth(b, all)
	}
	return a.needsYouOfSplit(b, all)
}

// needsYouOfTruth builds 等你 from the snapshot's one truth (D661, private research, 2026-11-27 §3.3): the
// truth's needs-you items, a stopped line counting once. Nothing outside that list is added, but a
// task's own newer word (the stream past the snapshot) is its word.
func (a *App) needsYouOfTruth(b store.Board, all bool) []needItem {
	th := a.S.OnHand.Truth
	onBoard := map[string]bool{}
	for _, l := range b.Lanes {
		for _, x := range l {
			onBoard[x.ID] = true
		}
	}
	// D915: a task's own newest word decides (needsUnderTruth), so a task the
	// stream has moved on from leaves the count with its row, and one the stream just made ask
	// joins it with its row; the list's order stays the count's order.
	needs := map[string]bool{}
	var order []string
	for _, it := range th.NeedsYou {
		if it.TaskID != "" {
			if n, _ := a.needsUnderTruth(a.S.Task(it.TaskID)); n && !needs[it.TaskID] {
				needs[it.TaskID] = true
				order = append(order, it.TaskID)
			}
		}
	}
	for _, l := range b.Lanes {
		for _, x := range l {
			if n, _ := a.needsUnderTruth(x); n && !needs[x.ID] {
				needs[x.ID] = true
				order = append(order, x.ID)
			}
		}
	}
	listed := map[string]bool{}
	// A stopped line (D360) counts once: if any of its parts is in the truth's needs-you, the
	// card is the item and those parts are not counted again.
	inLine := map[string]bool{}
	var out []needItem
	for _, g := range a.boardGroups(b) {
		if g.stopped == nil {
			continue
		}
		hit := false
		for id := range g.ids {
			if needs[id] {
				hit = true
				break
			}
		}
		if !hit {
			continue
		}
		who := protocol.DefaultPartner
		for id := range g.ids {
			inLine[id] = true
			if x := a.S.Task(id); x != nil {
				who = a.taskPartner(x)
			}
		}
		out = append(out, needItem{group: g.g.ID, partner: who})
	}
	for _, id := range order {
		// A part of a stopped line is the line's; a task off this board (another lens) is not
		// in this count.
		if inLine[id] || !onBoard[id] || listed[id] {
			continue
		}
		if x := a.S.Task(id); x != nil {
			listed[id] = true
			out = append(out, needItem{task: x, partner: a.taskPartner(x)})
		}
	}
	// An open question of the partner's own that this Mac holds is drawn as its own card, so the
	// count and the cards agree (D915).
	now := time.Now()
	live := a.partnerDecisions()
	routineOf := func(it protocol.TruthItem) string {
		if it.RoutineID != "" || it.KeepID == "" {
			return it.RoutineID
		}
		if k := a.keepSheetOf(it.KeepID); k != nil {
			return k.RoutineID
		}
		return ""
	}
	askOfItem := func(it protocol.TruthItem) *store.DecisionState {
		if it.CallID != "" || it.WaiterID != "" {
			return nil
		}
		r := routineOf(it)
		// Its own question first: an Auto with two open at once has two cards, never the first one
		// twice (D1114).
		for _, d := range live {
			if d.DecisionID == firstNonEmpty(it.DecisionID, it.AskID) {
				return d
			}
		}
		for _, d := range live {
			if (it.KeepID != "" && d.Keep != nil && d.Keep.ID == it.KeepID) ||
				(r != "" && d.RoutineID == r) {
				return d
			}
		}
		return nil
	}
	drawn := map[string]bool{}
	listedAsk := map[string]bool{}
	for _, it := range th.NeedsYou {
		if id := firstNonEmpty(it.DecisionID, it.AskID); id != "" {
			listedAsk[id] = true
		}
	}
	for _, it := range th.NeedsYou {
		if it.TaskID == "" && all {
			// D915: a question this Mac already holds answered is gone (the snapshot
			// is behind); an Auto's or a routine's item is its open question when one asks for it.
			if d := a.S.Decisions[firstNonEmpty(it.DecisionID, it.AskID)]; d != nil && !store.OpenAsk(d, now) {
				continue
			}
			if d := askOfItem(it); d != nil {
				if !drawn[d.DecisionID] {
					drawn[d.DecisionID] = true
					out = append(out, needItem{dec: d, partner: personaOr(it.Persona), keepOf: it.KeepID, line: it.WaitsFor})
				}
				continue
			}
		}
		switch {
		case it.TaskID != "":
			// Counted above, by its own newest word.
		case it.DecisionID != "":
			if !all {
				continue
			}
			d := a.S.Decisions[it.DecisionID]
			if d == nil {
				d = &store.DecisionState{Decision: protocol.Decision{DecisionID: it.DecisionID, Question: it.WaitsFor}}
			}
			out = append(out, needItem{dec: d, partner: personaOr(it.Persona), keepOf: it.KeepID, line: it.WaitsFor})
		case it.AskID != "":
			if !all {
				continue
			}
			x := protocol.PartnerAsk{Persona: it.Persona, DecisionID: it.AskID, Question: it.WaitsFor, At: it.Since}
			out = append(out, needItem{ask: &x, partner: personaOr(it.Persona), keepOf: it.KeepID, line: it.WaitsFor})
		case it.KeepID != "" || it.RoutineID != "":
			if !all {
				continue
			}
			out = append(out, needItem{keep: firstNonEmpty(it.KeepID, it.RoutineID), partner: personaOr(it.Persona), line: firstNonEmpty(it.WaitsFor, it.Line), need: it.Needs})
		}
	}
	// A question of the partner's own asked after the snapshot (the stream ahead of it) counts
	// with its card, as a task the stream just made ask does.
	if all {
		for _, d := range live {
			if drawn[d.DecisionID] || listedAsk[d.DecisionID] {
				continue
			}
			out = append(out, needItem{dec: d, partner: a.shownPartnerID()})
		}
	}
	return out
}

// personaOr is the partner an item belongs to, the default when it names none.
func personaOr(p string) string {
	if p == "" {
		return protocol.DefaultPartner
	}
	return p
}

// needsYouOfSplit is the old count from the board's split: the fallback for a home that does not
// carry the one truth.
func (a *App) needsYouOfSplit(b store.Board, all bool) []needItem {
	sp := a.splitOf(b)
	inLine := map[string]bool{}
	var out []needItem
	for _, g := range a.boardGroups(b) {
		if g.stopped == nil {
			continue
		}
		who := protocol.DefaultPartner
		for id := range g.ids {
			inLine[id] = true
			if x := a.S.Task(id); x != nil {
				who = a.taskPartner(x)
			}
		}
		out = append(out, needItem{group: g.g.ID, partner: who})
	}
	for _, l := range [][]*store.Task{sp.needs, sp.stopped, sp.ready, sp.failed} {
		for _, x := range l {
			// A part that didn't work out in a stopped line is the line's.
			if x.Attention() == protocol.Failed && inLine[x.ID] {
				continue
			}
			out = append(out, needItem{task: x, partner: a.taskPartner(x)})
		}
	}
	if all {
		for _, d := range a.partnerDecisions() {
			out = append(out, needItem{dec: d, partner: a.shownPartnerID()})
		}
		for _, x := range a.otherAsks() {
			x := x
			out = append(out, needItem{ask: &x, partner: x.Persona})
		}
	}
	return out
}

// underTruth: the snapshot carries core's one truth (D661).
func (a *App) underTruth() bool { return a.S.OnHand != nil && a.S.OnHand.Truth != nil }

// needsUnderTruth is whether a task stands in core's needs-you list (D661).
// D915: under the truth this, and only this, says a task stands in 待你处理: a look
// on this Mac never moves one out (the count is core's and counts it still), and a failure is
// not in it (core lists it as failed; it stands with what finished on its day).
//
// The list says it, unless the stream has moved past the task's card (store.Task.TruthNow): then
// its live word is newer than the snapshot. ok is false for a home without the one truth.
func (a *App) needsUnderTruth(x *store.Task) (needs, ok bool) {
	if x == nil || a.S.OnHand == nil || a.S.OnHand.Truth == nil {
		return false, false
	}
	if x.Card != nil && x.Card.Truth != nil && x.TruthNow() == nil {
		return x.Attention() == protocol.NeedsYou, true // the stream moved past the snapshot
	}
	for _, it := range a.S.OnHand.Truth.NeedsYou {
		if it.TaskID == x.ID {
			return true, true
		}
	}
	return false, true
}

// needsYou is the person's one count's items, across partners.
func (a *App) needsYou() []needItem { return a.needsYouIn(a.S.Board(), true) }

// needsOf counts the items of one partner ("" for all).
func needsOf(items []needItem, partner string) int {
	if partner == "" {
		return len(items)
	}
	n := 0
	for _, it := range items {
		if it.partner == partner {
			n++
		}
	}
	return n
}
