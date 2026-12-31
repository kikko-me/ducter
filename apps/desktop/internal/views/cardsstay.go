package views

import (
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1266: a card goes to the newest words its work took in. Someone who has
// scrolled up and has it on their screen keeps it there, live, until it is out
// of their sight: nothing under their eyes moves (what changes above the view
// the list holds itself). The web's cardsStay (follow.ts) says the same.

// cardsUnder is the cards of work drawn under a message.
func (a *App) cardsUnder(e *store.Entry) []protocol.SubjectCard {
	if cs, ok := a.cardsStay[e.FirstSeq]; ok {
		return cs
	}
	return e.Cards
}

// keepCards decides, before the rows are built, which messages keep a card
// that moved on.
func (a *App) keepCards(rows []row) {
	first, last := a.list.Visible()
	away := !a.list.AtEnd()
	stay := map[int64][]protocol.SubjectCard{}
	shown := map[int64][]protocol.SubjectCard{}
	at := make(map[int64]int, len(rows))
	same := func(x, y protocol.SubjectCard) bool {
		return x.Key == y.Key || (x.TaskID != "" && x.TaskID == y.TaskID)
	}
	find := func(cs []protocol.SubjectCard, c protocol.SubjectCard) *protocol.SubjectCard {
		for i := range cs {
			if same(cs[i], c) {
				return &cs[i]
			}
		}
		return nil
	}
	for i, r := range rows {
		e := r.entry
		if e == nil {
			continue
		}
		at[e.FirstSeq] = i
		was := a.cardsShown[e.FirstSeq]
		left := false
		for _, c := range was {
			left = left || (!a.S.CardsWithdrawn[c.Key] && find(e.Cards, c) == nil)
		}
		if i0, ok := a.cardsAt[e.FirstSeq]; left && away && ok && i0 >= first && i0 <= last {
			var cs []protocol.SubjectCard
			for _, c := range was {
				if a.S.CardsWithdrawn[c.Key] {
					continue
				}
				for _, o := range rows { // as it is now, wherever it stands
					if o.entry == nil {
						continue
					}
					if now := find(o.entry.Cards, c); now != nil {
						c = *now
						break
					}
				}
				cs = append(cs, c)
			}
			for _, c := range e.Cards {
				if find(was, c) == nil {
					cs = append(cs, c)
				}
			}
			stay[e.FirstSeq] = cs
		}
		if cs, ok := stay[e.FirstSeq]; ok {
			shown[e.FirstSeq] = cs
		} else if len(e.Cards) > 0 {
			shown[e.FirstSeq] = append([]protocol.SubjectCard(nil), e.Cards...) // the store changes its list in place
		}
	}
	a.cardsStay, a.cardsShown, a.cardsAt = stay, shown, at
}
