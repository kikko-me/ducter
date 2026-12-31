package views

import (
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D653 (research/244 rules 1 and 8): one living card per subject under
// the message that started the work: its title in words, the state in one
// line, the newest real progress. It is revised in place and never a message
// of its own; the web draws the same (apps/web/src/subjects.tsx).
//
// #329: each card is a reply target of its own: hovering it shows D256's
// pebble in the gutter left of that card, a right click says 回复 / Reply,
// and the reply names the card, so core routes the words to its task.

// Client-only states of a card: a report's "it stopped to wait" that isn't the
// person's to answer (D1266).
const (
	cardStopped = "stopped"
	cardWaits   = "waits"
)

// cardState is a card's state as it is now. The card keeps "it stopped to
// wait" from the report; whether that is the person's is the task's one state
// (D661), the same word its row in Tasks says.
func (a *App) cardState(card protocol.SubjectCard) string {
	if card.State != protocol.SubjectWaiting || card.TaskID == "" {
		return card.State
	}
	if x := a.S.Task(card.TaskID); x != nil && x.Attention() == protocol.Blocked {
		switch a.signOf(x) {
		case signStopped:
			return cardStopped
		case signWaiting, signRounds:
			return cardWaits
		}
	}
	return card.State
}

// subjectStateWord is the card's state as its one word, top-level (the state
// is a fact of its own, never joined to the line with a separator).
func (a *App) subjectStateWord(state string) string {
	switch state {
	case protocol.SubjectWaiting:
		return a.L.T("subject.waiting")
	case protocol.SubjectLeft:
		return a.L.T("subject.left") // D1164
	case cardStopped:
		return a.L.T("onhand.state.stopped")
	case cardWaits:
		return a.L.T("onhand.state.waiting")
	case protocol.SubjectDone:
		return a.L.T("subject.done")
	case protocol.SubjectFailed:
		return a.L.T("subject.failed")
	default:
		return a.L.T("subject.working")
	}
}

func (a *App) subjectLine(line string) string {
	if w := a.computerWait(line); w != "" {
		return w // a code of the runner's is never shown
	}
	if reason := a.replacesReason(line); reason != "" {
		return reason
	}
	return line
}

// subjectCards draws the cards of the work this message started, under its
// words. A row opens the task that keeps the card.
func (a *App) subjectCards(c *ui.Context, e *store.Entry) {
	cards := a.cardsUnder(e)
	if len(cards) == 0 {
		return
	}
	t := a.T
	ui.Row(c.Key(fmt.Sprint("subjects:", e.FirstSeq))).Padding(4, 0, 0, 0).Children(func() {
		ui.Spacer(c)
		ui.Column(c.Key("stack")).Gap(4).MaxWidth(t.BubbleMeasure).MaxWidthPercent(76).Children(func() {
			for _, card := range cards {
				card := card
				at := e.FirstSeq
				if a.cardsStay[at] != nil {
					at = card.MsgSeq // it stands elsewhere now: a reply names it there
				}
				rt := &replyTo{seq: at, from: "partner", quote: card.Title, subject: card.Key, state: card.State, cardLine: card.Line, cardTask: card.TaskID}
				ui.Column(c.Key("card:"+card.Key)).Padding(4, 4, 4, 4).Radius(16).Background(t.Surface).Border(1, t.Line).Children(func() {
					a.subjectCardRow(c, card, rt)
				})
			}
		})
	})
}

func (a *App) subjectCardRow(c *ui.Context, card protocol.SubjectCard, rt *replyTo) {
	t := a.T
	card.State = a.cardState(card)
	word := a.subjectStateWord(card.State)
	line := a.subjectLine(card.Line)
	ink := t.InkMuted
	switch card.State {
	case protocol.SubjectWaiting:
		ink = t.NeedsYou.Ink
	case protocol.SubjectDone:
		ink = t.Done.Ink
	case protocol.SubjectFailed:
		ink = t.Failed.Ink
	}
	row := ui.Row(c.Key("row")).Gap(8).AlignItems(ui.Start).MinHeight(34).Padding(6, 10, 6, 6).Radius(12)
	pointed := rt != nil && (row.Hovered() || a.rp.held == rt.key())
	if card.TaskID != "" {
		if row.Hovered() {
			row.Background(t.SurfaceSunken).Cursor(ui.CursorPointer)
		}
		// A click on the pebble replies; anywhere else on the card opens its task.
		if row.Clicked() && (rt == nil || a.rp.held != rt.key()) {
			if comp, held := strings.CutPrefix(card.Line, browserHold); held && card.State == protocol.SubjectWaiting {
				a.mendBrowser(comp)
			} else {
				a.OpenTask(card.TaskID)
			}
		}
	}
	row.Label(card.Title + ": " + word)
	if rt != nil {
		a.replyMenu(c, row, rt, card.Title+"\n"+line)
	}
	row.Children(func() {
		if rt != nil {
			// D256's pebble, the person's side (the cards hang under their
			// message): in the gutter left of the card, on its bottom line;
			// the bridge keeps the hover while the pointer crosses the
			// card's inset.
			out := float32(4) + a.pebbleGap()
			reach := out + pebbleSize + 112
			ui.Row(c.Key("bridge")).Absolute().Left(-reach-6).Bottom(1).Width(reach).Height(pebbleSize).Padding(0, out, 0, 0).
				Justify(ui.End).AlignItems(ui.Center).AccessHidden(!pointed).Children(func() {
				if pointed {
					a.replyButton(c, rt, -1)
				}
			})
		}
		k := subjectMark(card.State)
		if card.State == protocol.SubjectLeft || card.State == cardStopped {
			ui.Box(c.Key("mark")).Size(20, 20).Shrink(0).AccessHidden(true).Draw(drawStoppedMark(t.InkMuted)) // the row's own glyph
		} else if card.State == cardWaits {
			ui.Box(c.Key("mark")).Size(20, 20).Shrink(0).AccessHidden(true).Draw(drawClock(t.Waiting.Ink))
		} else if k == "working" {
			ui.Box(c.Key("pulse")).Size(20, 20).Radius(10).Background(t.Working.Surface).Shrink(0).AccessHidden(true).Draw(drawPulseDisc(t.Working.Dot, phaseOf("subject"+card.Key), a.aliveResting(c)))
		} else {
			fill := map[string]ui.Color{"done": t.Done.Dot, "needs": t.NeedsYou.Dot, "failed": t.Failed.Dot}[k]
			ui.Box(c.Key("mark")).Size(20, 20).Shrink(0).AccessHidden(true).Draw(drawGroupMark(k, fill, t.Surface))
		}
		ui.Column(c.Key("words")).Grow(1).Shrink(1).MinWidth(0).Children(func() {
			ui.Row(c.Key("head")).Gap(8).AlignItems(ui.Center).Children(func() {
				uiText(c.Key("title"), autospace(card.Title)).FontSize(t.SM).FontWeight(600).LineHeight(1.5).TextColor(t.Ink).Wrap().Grow(1).Shrink(1).MinWidth(0)
				uiText(c.Key("state"), word).FontSize(t.XS).LineHeight(1.4).TextColor(ink).SingleLine().Shrink(0)
			})
			if line != "" {
				uiText(c.Key("line"), autospace(line)).FontSize(t.XS).LineHeight(1.4).TextColor(t.InkMuted).Wrap()
			}
			if card.Info != "" {
				uiText(c.Key("info"), autospace(card.Info)).FontSize(t.XS).LineHeight(1.4).TextColor(t.InkMuted).Wrap()
			}
			if card.Took > 0 {
				uiText(c.Key("took"), a.L.T("task.footer.took", a.duration(time.Duration(card.Took)*time.Millisecond))).FontSize(t.XS).LineHeight(1.4).TextColor(t.InkMuted).Wrap()
			}
			if card.Progress != "" && card.Progress != card.Line {
				uiText(c.Key("progress"), autospace(card.Progress)).FontSize(t.XS).LineHeight(1.4).TextColor(t.InkMuted).Wrap()
			}
		})
	})
}

// subjectMark is a card's state as drawGroupMark's kind (the same marks the
// lines under a message use).
func subjectMark(state string) string {
	switch state {
	case protocol.SubjectDone:
		return "done"
	case protocol.SubjectWaiting:
		return "needs"
	case protocol.SubjectFailed:
		return "failed"
	}
	return "working"
}
