package views

// D677 (1, research/249): an opened task shows the work, not the partner's
// channel. What Ducter told the task (its PR watch, a wake, its own words)
// is one quiet line in the person's words, made from facts (「Ducter 告诉它
// #11230 合进去了」), the text the task read opening under it. A report is one
// result card with its objects drawn: each PR where it stood, what the branch
// changed, the summary once. A report that says the result before it again,
// and a turn Ducter opened that only said it again, fold under 「又确认了一次，
// 没有变化」 (taskresults.go decides "the same" from structure). The web draws
// the same (apps/web/src/task-result.tsx).

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

func shortPR(pr string) string {
	if i := strings.LastIndex(pr, "#"); i >= 0 {
		return pr[i:]
	}
	return pr
}

// relayWords is a relay line's words and the facts after it (CI's counts,
// how many more), each its own element.
func (a *App) relayWords(task *store.Task, n *RelayNews, yours bool) (string, []string) {
	who := a.taskName(task)
	if n == nil {
		if yours { // D1198
			return a.L.T("relay.yours", who), nil
		}
		return a.L.T("relay.said", who), nil
	}
	pr := shortPR(n.PR)
	k := ""
	if len(n.Kinds) > 0 {
		k = n.Kinds[0]
	}
	byKind := k == "comment" || k == "review" || k == "changes"
	var line string
	switch {
	case k == "" || byKind && n.By == "":
		line = a.L.T("relay.news", who, pr)
	case byKind:
		line = a.L.T("relay."+k, who, n.By)
	default:
		line = a.L.T("relay."+k, who, pr)
	}
	var more []string
	if n.Total != nil && (k == "ci" || k == "ci_failed") {
		p := 0
		if n.Passed != nil {
			p = *n.Passed
		}
		more = append(more, a.L.T("relay.counts", p, *n.Total))
	}
	if len(n.Kinds) > 1 {
		more = append(more, a.L.T("relay.more", len(n.Kinds)-1))
	}
	return line, more
}

// marginMark is the partner's mark at a margin note's size: its own clay
// figure, small and still (its owner's, D546/D565).
func (a *App) marginMark(c *ui.Context, task *store.Task) {
	a.stone(c, "margin", a.ownerLook(a.taskPartner(task)), 16)
}

// relayLine is one line for what Ducter told the task, a row of the
// transcript's one grammar (stepLineEnd): its mark, the words, then at the
// trailing edge the facts, the time and the chevron; with raw, the row is a
// button and the text the task read opens under it, in place.
// A wake (the task's own wait came true) has a small dot in place of the
// figure: it is no one's words, and a long loop draws hundreds of them.
func (a *App) relayLine(c *ui.Context, task *store.Task, key, line string, more []string, at, raw string, figure bool, note ...string) {
	t := a.T
	open := a.open[key]
	ui.Column(c.Key(key)).Gap(t.S1).MinWidth(0).Children(func() {
		label := spoken(a.L, append(append([]string{line}, more...), at)...)
		clicked := a.stepLineEnd(c, label, raw != "", open, func(ui.Element) {
			if figure {
				a.marginMark(c, task)
			} else {
				a.glyph(c, 16, drawDot(t.Faint))
			}
			// The words wrap to a second line before anything is cut.
			uiText(c, line).FontSize(stepSize).TextColor(t.InkMuted).MaxLines(2).MinWidth(0).Shrink(1).AccessHidden(true)
		}, func() {
			for i, m := range more {
				uiText(c.Key(fmt.Sprint("m", i)), m).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(0).FontFeatures("tnum").AccessHidden(true)
			}
			a.rowAt(c, at)
		})
		if clicked {
			a.open[key] = !open
		}
		if open && raw != "" {
			ui.Column(c.Key("raw")).Gap(t.S1).Padding(t.S2, t.S3).Margin(0, 0, t.S1, 24).Radius(t.RadiusSM).Background(t.SurfaceSunken).Children(func() {
				uiText(c.Key("rawtext"), raw).FontSize(t.XS).LineHeight(leadingFor(raw, 1.55)).TextColor(t.InkSoft).Selectable()
				for _, n := range note { // D1198: beside the person's words, what the partner added
					if n != "" {
						a.addedNote(c, task, n, t.XS, 0)
					}
				}
			})
		}
	})
}

// againLine is 「又确认了一次，没有变化」: one row of the one grammar that
// opens what it folds.
func (a *App) againLine(c *ui.Context, key string, n int, at string) bool {
	t := a.T
	open := againOpen[key]
	words := a.L.T("again.one")
	if n > 1 {
		words = a.L.T("again.many", n)
	}
	clicked := false
	ui.Column(c.Key("again:" + key)).MinWidth(0).Children(func() {
		clicked = a.stepLineAt(c, spoken(a.L, words, at), at, true, open, func(ui.Element) {
			a.glyph(c, 16, drawCheck(t.Done.Ink.Alpha(0.7)))
			uiText(c, words).FontSize(stepSize).TextColor(t.InkMuted).SingleLine().MinWidth(0).Shrink(1).AccessHidden(true)
		})
	})
	if clicked {
		againOpen[key] = !open
		return true
	}
	return false
}

// waitsLine is what waits under their Stop, said once with its count (D1229): it opens the rows it folds.
func (a *App) waitsLine(c *ui.Context, task *store.Task, key string, n int, at string) {
	t := a.T
	open := againOpen[key]
	words := a.L.T("relay.waits.many", a.taskName(task), n)
	clicked := false
	ui.Column(c.Key("again:" + key)).MinWidth(0).Children(func() {
		clicked = a.stepLineAt(c, spoken(a.L, words, at), at, true, open, func(ui.Element) {
			a.marginMark(c, task)
			uiText(c, words).FontSize(stepSize).TextColor(t.InkMuted).MaxLines(2).MinWidth(0).Shrink(1).AccessHidden(true)
		})
	})
	if clicked {
		againOpen[key] = !open
	}
}

func (a *App) resultState(state string) (string, ui.Color) {
	t := a.T
	switch state {
	case "done":
		return a.L.T("result.done"), t.Done.Ink
	case "needs_input":
		return a.L.T("result.needs_input"), t.NeedsYou.Ink
	case "blocked":
		return a.L.T("result.blocked"), t.Waiting.Ink
	case "failed":
		return a.L.T("result.failed"), t.Failed.Ink
	case "dropped":
		return a.L.T("result.dropped"), t.InkMuted
	}
	return a.L.T("result.progress"), t.Working.Ink
}

func prTone(phase string) tagTone {
	switch phase {
	case store.PRMerged:
		return tagOn
	case store.PRReady:
		return tagNeeds
	case store.PRFailing, store.PRChanges, store.PRConflict:
		return tagFailed
	case store.PRClosed:
		return tagPlain
	}
	return tagWaiting
}

// resultPR is one PR of a result: GitHub's mark and its number (opening
// it), where it stood, its CI.
func (a *App) resultPR(c *ui.Context, p ResultPR) {
	t := a.T
	ui.Row(c.Key("pr:" + p.PR)).Gap(t.S2).AlignItems(ui.Center).Shrink(0).Children(func() {
		chip := ui.Row(c.Key("chip")).Gap(5).Height(22).Padding(0, t.S2).Radius(11).AlignItems(ui.Center).Background(t.SurfaceSunken).
			Shrink(0).Cursor(ui.CursorPointer).Role(ui.RoleLink).Label("PR " + shortPR(p.PR)).Focusable().Tooltip(p.PR)
		if chip.Hovered() {
			chip.Background(t.Sunken)
		}
		chip.Children(func() {
			if src := theme.Brand("github"); src != nil {
				ui.Image(c.Key("mark"), src).Size(12, 12).AccessHidden(true)
			}
			uiText(c.Key("n"), shortPR(p.PR)).FontSize(t.XS).FontWeight(700).TextColor(t.InkSoft).FontFeatures("tnum")
		})
		if chip.Clicked() {
			repo, n, _ := strings.Cut(p.PR, "#")
			c.OpenURL("https://github.com/" + repo + "/pull/" + n)
		}
		if p.Phase != "" {
			a.tag(c, "ph", a.prPhaseWords(store.PRSaid{Phase: p.Phase}, "main"), prTone(p.Phase))
		}
		if p.Total != nil && p.Phase != store.PRMerged && p.Phase != store.PRClosed {
			passed := 0
			if p.Passed != nil {
				passed = *p.Passed
			}
			ci := a.L.T("onhand.prs.passed", passed, *p.Total)
			if passed == *p.Total {
				ci = a.L.T("onhand.prs.allpassed")
			}
			uiText(c.Key("ci"), ci).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().FontFeatures("tnum")
		}
	})
}

// resultCard is a report as one result card: its state, its objects, its
// summary once; a clay card on its ledge.
func (a *App) resultCard(c *ui.Context, task *store.Task, b *Block) {
	t := a.T
	r, _ := resultsFor(task)
	f, ok := r.facts[b.Seq]
	if !ok {
		f = ResultFacts{State: b.State}
	}
	word, ink := a.resultState(b.State)
	ui.Column(c.Key("result")).Gap(t.S2).Padding(t.S3, t.S4).Radius(t.RadiusMD).Background(t.Surface).Shadow(0, 3, 0, 0, t.Line).MinWidth(0).Label(word).Children(func() {
		ui.Row(c.Key("head")).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			switch b.State {
			case "done":
				a.glyph(c, 16, drawPlanDone(ink))
			case "progress":
				a.glyph(c, 16, drawPlanDoing(ink))
			case "failed":
				a.glyph(c, 16, drawCrossSmall(ink))
			default:
				a.glyph(c, 16, drawPlanTodo(ink))
			}
			uiText(c, word).FontSize(t.SM).FontWeight(700).TextColor(ink).SingleLine()
			ui.Spacer(c)
			if at := clock(a.tsOf(task, b.Seq)); at != "" {
				uiText(c, at).FontSize(t.XS).TextColor(t.Faint).FontFeatures("tnum").SingleLine()
			}
			// The card carries Copy for the message it stands for (the same words said once).
			if strings.TrimSpace(b.Text) != "" {
				key := fmt.Sprintf("result-copy:%s:%d", task.ID, b.Seq)
				a.copyLink(c, key, b.Text, a.justCopied(c, key))
			}
		})
		if len(f.PRs) > 0 || f.Adds != nil || f.Files != nil {
			ui.Row(c.Key("objects")).GapX(t.S4).GapY(t.S2).Wrap().AlignItems(ui.Center).MinWidth(0).Children(func() {
				for _, p := range f.PRs {
					a.resultPR(c, p)
				}
				if f.Files != nil || f.Adds != nil || f.Dels != nil {
					ui.Row(c.Key("diff")).Gap(t.S2).AlignItems(ui.Center).Shrink(0).Children(func() {
						if f.Files != nil {
							w := a.L.T("result.card.files", *f.Files)
							if *f.Files == 1 {
								w = a.L.T("result.card.files.one")
							}
							uiText(c, w).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum")
						}
						if f.Adds != nil {
							uiText(c.Key("add"), fmt.Sprintf("+%d", *f.Adds)).Font(t.Mono).FontSize(t.XS).TextColor(t.Done.Ink)
						}
						if f.Dels != nil {
							uiText(c.Key("del"), fmt.Sprintf("−%d", *f.Dels)).Font(t.Mono).FontSize(t.XS).TextColor(t.Failed.Ink)
						}
					})
				}
			})
		}
		if strings.TrimSpace(b.Text) != "" {
			uiText(c.Key("sum"), autospace(b.Text)).FontSize(taskProse).LineHeight(leadingFor(b.Text, 1.6)).TextColor(t.Ink).Selectable()
		}
		// D680: the agent's own last words, one tap away on the card they were said before.
		if b.Said != nil && strings.TrimSpace(b.Said.Text) != "" {
			key := fmt.Sprintf("result-said:%s:%d", task.ID, b.Seq)
			open := a.open[key]
			chev := 1
			if open {
				chev = 2
			}
			if a.quietButton(c, key, a.L.T("result.said"), "", false, chev) {
				a.open[key] = !open
			}
			if open {
				uiText(c.Key("said"), autospace(b.Said.Text)).FontSize(taskProse).LineHeight(leadingFor(b.Said.Text, 1.6)).TextColor(t.InkSoft).Selectable().
					Padding(t.S2, t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).MinWidth(0)
				if b.Said.Full > 0 {
					a.showAll(c, task, b.Said.Seq, b.Said.Full, false)
				}
			}
		}
		a.messageMedia(c, fmt.Sprint("r", b.Seq), b.Media, nil, false, "task:"+task.ID)
		if b.Full > 0 {
			a.showAll(c, task, b.Seq, b.Full, false)
		}
	})
}

// outcomeSaidBefore (D677, lead review): the outcome above the transcript (its
// latest report, D544) says what a card in the transcript already says.
func (a *App) outcomeSaidBefore(task *store.Task) bool {
	r, _ := resultsFor(task)
	for i := len(task.Events) - 1; i >= 0; i-- {
		if task.Events[i].Kind == protocol.KindReport {
			return r.again[task.Events[i].Seq]
		}
	}
	return false
}

// reportBlock is a report in the transcript: its result card, or, when it
// says the result before it again, its folded line (the card under it once
// opened).
func (a *App) reportBlock(c *ui.Context, task *store.Task, b *Block) {
	r, _ := resultsFor(task)
	if !r.again[b.Seq] {
		a.resultCard(c, task, b)
		return
	}
	key := fmt.Sprintf("%s:again-report:%d", task.ID, b.Seq)
	a.againLine(c, key, 1, clock(a.tsOf(task, b.Seq)))
	if againOpen[key] {
		a.resultCard(c, task, b)
	}
}

// providerErrorText is the web's providerError (task-words.ts): a provider's
// raw error printed as the agent's message is a failure, never its own words,
// so saidOnce never folds it into a result card.
var providerErrorText = regexp.MustCompile(`^\s*(?:\x{26A0}\x{FE0F}?\s*)?(?:(?:API )?Error:?\s*)?([A-Z][A-Z_]{2,})\s*\((?:code|status|HTTP)\s*:?\s*(\d{3})\)\s*:?\s*([\s\S]*)$`)

// saidOnce (D680, after D677's lead review) says a result once.
//   - The agent's message whose words a later report says again is drawn
//     only as the card: the same text once its spaces are one (an identity,
//     never a likeness). Its words need no tap.
//   - The turn's LAST message, when a report follows directly (no step, no
//     other message between them), is drawn only as that card too, its
//     words one tap away on it (Block.Said): the structure says the same
//     result, so a few changed words in the summary no longer show it twice.
func saidOnce(body []Block) []Block {
	norm := func(s string) string { return strings.Join(strings.Fields(s), " ") }
	last := -1
	for i := len(body) - 1; i >= 0; i-- {
		if body[i].K == "voice" {
			last = i
			break
		}
	}
	merge := -1
	if last >= 0 && last+1 < len(body) && body[last+1].K == "report" && !providerErrorText.MatchString(body[last].Text) {
		n := norm(body[last].Text)
		same := false
		for _, r := range body[last+1:] {
			if r.K == "report" && norm(r.Text) == n {
				same = true
				break
			}
		}
		if !same {
			merge = last
		}
	}
	out := make([]Block, 0, len(body))
	for i, b := range body {
		if b.K == "voice" {
			if i == merge {
				continue
			}
			n, dup := norm(b.Text), false
			for _, r := range body[i+1:] {
				if r.K == "report" && norm(r.Text) == n {
					dup = true
					break
				}
			}
			if dup {
				continue
			}
		}
		if merge >= 0 && b.K == "report" && i == merge+1 {
			v := body[merge]
			b.Said = &Block{K: "voice", Seq: v.Seq, Text: v.Text, Full: v.Full}
		}
		out = append(out, b)
	}
	return out
}

// workFacts is a turn's work as counts after its steps, each its own
// element: the files it edited, the commands it ran, how long it worked.
func (a *App) workFacts(body []Block, took time.Duration) []string {
	files := map[string]bool{}
	cmds := 0
	for i := range body {
		if body[i].K != "steps" {
			continue
		}
		for _, l := range body[i].Lines {
			rows := l.Rows
			if l.K == "row" && l.Row != nil {
				rows = []StepRow{*l.Row}
			}
			for _, r := range rows {
				if r.Step == nil {
					continue
				}
				switch r.Step.Kind {
				case "edited":
					k := r.Path
					if k == "" {
						k = r.Step.Target
					}
					if k == "" {
						k = fmt.Sprint(r.Seq)
					}
					files[k] = true
				case "ran":
					cmds += r.N
				}
			}
		}
	}
	var out []string
	switch {
	case len(files) == 1:
		out = append(out, a.L.T("work.edits.one"))
	case len(files) > 1:
		out = append(out, a.L.T("work.edits", len(files)))
	}
	switch {
	case cmds == 1:
		out = append(out, a.L.T("work.cmds.one"))
	case cmds > 1:
		out = append(out, a.L.T("work.cmds", cmds))
	}
	if took >= time.Second {
		out = append(out, a.shortDur(took))
	}
	return out
}

// addedNote is what the partner added beside the person's words (D1198): its
// own label over its own words, one step quieter than theirs.
func (a *App) addedNote(c *ui.Context, task *store.Task, note string, size float32, lines int) {
	t := a.T
	ui.Column(c.Key("added")).Gap(2).Margin(t.S1, 0, 0, 0).Children(func() {
		uiText(c, a.L.T("task.asked.added", a.taskName(task))).FontSize(t.XS).FontWeight(700).TextColor(t.InkMuted)
		tx := uiText(c, note).FontSize(size).LineHeight(leadingFor(note, 1.55)).TextColor(t.InkMuted).Selectable()
		if lines > 0 {
			tx.MaxLines(lines)
		}
	})
}

// noteWidth is a note's length in letters, a CJK one as two: whether it can
// pass the three lines the card shows.
func noteWidth(s string) int {
	n := 0
	for _, r := range s {
		n++
		if r >= 0x2e80 {
			n++
		}
	}
	return n
}
