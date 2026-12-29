package views

// D915: 待你处理 draws the count's items and only them. The tasks, the stopped
// lines and the partner's own questions already had their cards; what had none was an item that
// lives on an Auto (a routine Ducter paused, a held item with no task row) and a question whose
// card this Mac doesn't hold. Each stands in 待你处理 as a row (askrow.go): whose it is, what is
// asked, and the way on, so a person who followed 「1 个待你处理」 sees which thing and what to do at once.

import (
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// needsLoose splits the count's items that belong to no task (the 所有 / Other lens) into the
// rows that draw them: the partner's own open questions, another
// partner's, and the rest (an Auto's item, a question this Mac holds no card for).
// Under core's truth these are the count's own items; without it, the old lists.
func (a *App) needsLoose(b store.Board) (pds []*store.DecisionState, others []protocol.PartnerAsk, rest []needItem) {
	if !a.underTruth() {
		return a.partnerDecisions(), a.otherAsks(), nil
	}
	open := map[string]*store.DecisionState{}
	for _, d := range a.S.OpenDecisions() {
		open[d.DecisionID] = d
	}
	for _, it := range a.needsYouIn(b, true) {
		switch {
		case it.dec != nil:
			if d := open[it.dec.DecisionID]; d != nil && d.TaskID == "" {
				// D385: a plan card shows inside its group's card while that stands.
				if d.Src != nil && d.Src.Kind == "plan" && a.handGroup(d.Src.GroupID) != nil {
					continue
				}
				pds = append(pds, d)
				continue
			}
			if p := a.partnerByID(it.partner); p != nil && a.manyPartners() && it.partner != a.shownPartnerID() {
				others = append(others, protocol.PartnerAsk{Persona: it.partner, DecisionID: it.dec.DecisionID, Question: firstNonEmpty(it.line, it.dec.Question)})
				continue
			}
			rest = append(rest, it)
		case it.ask != nil:
			if p := a.partnerByID(it.partner); p != nil && a.manyPartners() && it.partner != a.shownPartnerID() {
				others = append(others, *it.ask)
				continue
			}
			rest = append(rest, it)
		case it.keep != "":
			rest = append(rest, it)
		}
	}
	return
}

// keepSheetOf is the Auto an item lives on, from the snapshot.
func (a *App) keepSheetOf(id string) *protocol.KeepSheet {
	if a.S.OnHand == nil || id == "" {
		return nil
	}
	for i := range a.S.OnHand.Keeps {
		if k := &a.S.OnHand.Keeps[i]; k.ID == id || (k.RoutineID != "" && k.RoutineID == id) {
			return k
		}
	}
	return nil
}

// doorLineWords is the conversation's door in words: with one item, which thing waits (its
// name), so the person knows before the tap; with more, how many.
func (a *App) doorLineWords(items []needItem) string {
	if len(items) != 1 {
		return a.L.T("door.line", len(items))
	}
	if name := a.needName(items[0]); name != "" {
		// D1213: waiting is a question they owe. A task that stopped says that.
		say := "door.line.one"
		if t := items[0].task; t != nil && t.Attention() == protocol.Blocked {
			say = "door.line.stopped"
		}
		if browserHeldOn(items[0].task) != "" {
			say = "door.line.browser"
		}
		return a.L.T(say, clipQuote(name, 18))
	}
	return a.L.T("door.line", 1)
}

// needName is an item's own name: its task's title, its line's group, its Auto's.
func (a *App) needName(it needItem) string {
	switch {
	case it.task != nil:
		return a.nameWords(it.task)
	case it.group != "":
		if g := a.handGroup(it.group); g != nil {
			return g.Name
		}
	case it.keep != "" || it.keepOf != "":
		if k := a.keepSheetOf(firstNonEmpty(it.keep, it.keepOf)); k != nil {
			return k.Title
		}
	}
	return ""
}
