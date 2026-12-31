package views

// 前因后果 / How we got here (D722): a needs-you card's subject trail, from the Log, drawn
// as one quiet line above the question that opens into a short timeline in place. Every entry is
// a fact the core chose (the person's own words, the task's report gists, their earlier answers,
// the partner's lines), never a model summary. The subject lens (a filter on the one
// conversation) filters by the thread the same backstory carries.

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// subjectName is an answer's subject, as the line names it: the task's title, else the question's
// first clause, cut at a word's end (the web's subjectNameOf). Never invented words.
func subjectNameMac(q, title string) string {
	if s := strings.TrimSpace(title); s != "" {
		return sayWords(s, 44)
	}
	s := strings.TrimSpace(q)
	if i := strings.IndexAny(s, "，。！？；,.!?;"); i >= 0 {
		s = strings.TrimSpace(s[:i])
	}
	return sayWords(s, 44)
}

// bkStepMax is the longest an opened timeline entry is said, in columns (the web's
// BACKSTORY_STEP_MAX): the origin is what the person asked, so the timeline says more of it.
const bkStepMax = 160

// taskShortMac is a task's short title as an entry's who (the web's taskShortName): the title's
// head before its first colon, else the title, cut at a word's end.
func taskShortMac(title string) string {
	s := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(title), "…"))
	if i := strings.Index(s, "："); i > 0 {
		s = s[:i]
	} else if i := strings.Index(s, ": "); i > 0 {
		s = s[:i]
	}
	return sayWords(strings.TrimSpace(s), 24)
}

// taskTitle is a task's own title, or "" (the backstory names the subject only when it has one).
func taskTitle(t *store.Task) string {
	if t == nil {
		return ""
	}
	return t.Title()
}

// lensState is the subject lens: while it is on, the conversation keeps this subject's lines and
// folds every other row to a count in place (never removed, never reordered). The chip at the
// conversation's head and Esc leave it; a switch of partner leaves it too.
type lensState struct {
	persona string
	key     string
	title   string
	thread  map[int64]bool
}

// backstory is the row above a needs-you card's question: the collapsed line, or the timeline.
// inConv is true where an entry may go somewhere (the conversation); prevSeq is the entry right
// above the card (0 where the surface has no conversation), so a card under its own fresh ask
// stays quiet.
func (a *App) backstory(c *ui.Context, d *store.DecisionState, taskTitle string, prevSeq int64, inConv bool) {
	if d == nil {
		return
	}
	b := d.Backstory
	// Only on a card that still needs the person: an answered card is history, and stays quiet.
	if b == nil || (b.Origin.Seq <= 0 && !b.Origin.Own) || !openAsk(d) {
		return
	}
	// Nothing happened since and its own words are right above: the card stands alone as before.
	if b.Total == 0 && (!inConv || prevSeq == 0 || prevSeq == b.Origin.Seq) {
		return
	}
	key := d.DecisionID
	quote := a.L.T("backstory.quote", a.whenOf(b.Origin.At), sayWords(b.Origin.Text, 34))
	count := ""
	if b.Total == 1 {
		count = a.L.T("backstory.steps.one")
	} else if b.Total > 1 {
		count = a.L.T("backstory.steps", b.Total)
	}
	a.backstoryLine(c, key, quote, count, spoken(a.L, quote, count), a.bkOpen[key], func() {
		a.bkOpen[key] = !a.bkOpen[key]
	}, func() {
		a.backstoryTimeline(c, d, taskTitle, b, inConv)
	})
}

// backstoryTimeline: the origin, the middle counted (and opened in place), the newest four, each
// its own element; the newest ends just above the question.
func (a *App) backstoryTimeline(c *ui.Context, d *store.DecisionState, taskTitle string, b *protocol.Backstory, inConv bool) {
	t := a.T
	key := "bktl:" + d.DecisionID
	ui.Column(c.Key(key)).MinWidth(0).Gap(t.S1).Padding(t.S2, 0, 0, 0).Children(func() {
		ui.Box(c).Height(1).Background(t.LineSoft)
		// Every entry names who (every line stands alone): the person, the partner by its name, or
		// the task by its short title, never 它 / it; a task's earlier ask reads as the task asking.
		who := taskShortMac(firstNonEmpty(taskTitle, subjectNameMac(d.Question, "")))
		step := func(kind, at, text string, seq int64) {
			lead := a.L.T("backstory.lead.you", a.whenOf(at))
			switch kind {
			case "report", "ask":
				lead = a.L.T("backstory.lead.task", who, a.whenOf(at))
			case "partner":
				lead = a.L.T("backstory.lead.name", firstNonEmpty(a.S.PersonaName, "Ducter"), a.whenOf(at))
			}
			var click func()
			if inConv && seq > 0 {
				click = func() { a.jumpTo(c, seq, "") }
			}
			words := sayWords(text, bkStepMax)
			if kind == "ask" {
				words = a.L.T("backstory.asked", words)
			}
			a.backstoryStep(c, fmt.Sprintf("%s:%d:%s", d.DecisionID, seq, words), lead, words, spoken(a.L, lead, words), click)
		}
		step("origin", b.Origin.At, b.Origin.Text, b.Origin.Seq)
		all := a.bkAll[d.DecisionID]
		if !all && b.Omitted > 0 {
			label := a.L.T("backstory.middle", b.Omitted)
			if b.Omitted == 1 {
				label = a.L.T("backstory.middle.one")
			}
			if a.quietButton(c, "bkmid:"+d.DecisionID, label, "", false, 0) {
				a.bkAll[d.DecisionID] = true
			}
		}
		steps := b.Steps
		if !all && len(steps) > 4 {
			steps = steps[len(steps)-4:]
		}
		for _, s := range steps {
			step(s.Kind, s.At, s.Text, s.Seq)
		}
		if inConv && b.Key != "" && a.lens == nil {
			ui.Box(c).Height(1).Background(t.LineSoft)
			if a.quietButton(c, "bklens:"+d.DecisionID, a.L.T("backstory.lens.open"), "", false, 0) {
				title := taskTitle
				if title == "" {
					title = d.Question
				}
				th := map[int64]bool{}
				for _, n := range b.Thread {
					th[n] = true
				}
				th[d.Seq] = true
				a.lens = &lensState{persona: a.shownPartnerID(), key: b.Key, title: title, thread: th}
			}
		}
	})
}

// lensHead is the chip at the conversation's head while the lens is on: the subject it shows, the
// drawn × (the whole pill is the one press), its words for a reader.
func (a *App) lensHead(c *ui.Context) {
	t := a.T
	if a.lens == nil {
		return
	}
	// In the conversation's own column, on its left edge, below the bar (never at the window's
	// corner or under the traffic lights).
	ui.Row(c.Key("lenshead")).Justify(ui.Center).Padding(t.S2, t.S5, t.S1, t.S5).Children(func() {
		ui.Column(c).Grow(1).MaxWidth(convWidth).Children(func() {
			ui.Row(c).Children(func() { // the chip takes its words' width, never the column's
				a.chipButtonClose(c, "lens:"+a.lens.key, a.L.T("backstory.lens.only", sayWords(a.lens.title, 44)), a.L.T("conv.lens.off"), true, true, func() {
					a.lens = nil
				})
			})
		})
	})
}

// lensFold is the line a run of folded (other-subject or unknown-subject) messages leaves behind:
// how many, in place, so nothing is removed and the reader knows nothing is lost.
func (a *App) lensFold(c *ui.Context, n int) {
	t := a.T
	label := a.L.T("conv.lens.folded", n)
	if n == 1 {
		label = a.L.T("conv.lens.folded.one")
	}
	ui.Row(c.Key(fmt.Sprintf("lensfold:%d", n))).Justify(ui.Center).Padding(t.S2, t.S5, t.S2, t.S5).Children(func() {
		ui.Column(c).Grow(1).MaxWidth(convWidth).Children(func() {
			ui.Row(c).AlignItems(ui.Center).Gap(t.S2).Children(func() {
				ui.Box(c).Height(1).Grow(1).Background(t.LineSoft)
				uiText(c, label).FontSize(t.XS).FontWeight(600).TextColor(t.InkMuted).Shrink(0)
				ui.Box(c).Height(1).Grow(1).Background(t.LineSoft)
			})
		})
	})
}
