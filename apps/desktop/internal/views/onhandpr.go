package views

// D508: a task whose result is an open pull request is not done. Its work
// goes on in the PR (CI, reviews, the merge), so On hand stands it under
// where that PR is: ready to merge waits for you (等你, with the one thing
// to do, 到 GitHub 合并); every other open phase waits (在等); merged or
// closed is done. Its row says the phase in plain words with its facts,
// each its own element, never a local merge or a new draft PR. The web
// reads the same (apps/web/src/onhand-pr.tsx); the phase is
// store.SayPR, over the protocol's shared fixture.

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// prRow is the open PR a finished task's work goes on in, where it stands
// and where the board stands it ("needs" or "waiting"), or nil.
func prRow(task *store.Task) (*protocol.TaskPR, store.PRSaid, string) {
	att := task.Attention()
	if att != protocol.Done && att != protocol.DoneClaimed {
		return nil, store.PRSaid{}, ""
	}
	return task.PRGoesOn()
}

// hasPR: the task made or holds a pull request (its card's, its report's,
// a draft PR Ducter opened). Then the branch lives in that PR: no local
// merge and no new draft PR is offered.
func hasPR(task *store.Task) bool {
	if task.Card != nil && len(task.Card.PRs) > 0 {
		return true
	}
	label, _ := outcomeOf(task)
	return label != ""
}

// prWords is a PR's phase in the person's words.
func (a *App) prWords(task *store.Task, s store.PRSaid) string {
	base, pr := "", ""
	if task != nil {
		base = task.Place().BaseBranch
		if p, _ := headPRs(task); p != nil {
			pr = p.PR
		}
	}
	return a.prStandsWords(s, base, pr)
}

// prStandsWords are prPhaseWords for a PR we know: failed checks say what happens next (D1260).
func (a *App) prStandsWords(s store.PRSaid, base, pr string) string {
	if s.Phase != store.PRFailing || pr == "" {
		return a.prPhaseWords(s, base)
	}
	next, after := a.checksNext(pr)
	if next == "after" {
		return a.L.T("onhand.prs.failing.after", after)
	}
	return a.L.T("onhand.prs.failing." + next)
}

// prPhaseWords is a PR's phase in words, every name filled: who asked for
// changes, the base it conflicts with; without one, the words without it
// (D519: a babysitter's row read 「%s 要求修改」).
func (a *App) prPhaseWords(s store.PRSaid, base string) string {
	switch s.Phase {
	case store.PRChanges:
		var by []string
		for _, b := range s.By {
			if strings.TrimSpace(b) != "" {
				by = append(by, b)
			}
		}
		if len(by) == 0 {
			return a.L.T("onhand.prs.changes.anon")
		}
		return a.L.T("onhand.prs.changes", strings.Join(by, a.L.T("onhand.prs.sep")))
	case store.PRConflict:
		if base == "" {
			base = "main"
		}
		return a.L.T("onhand.prs.conflict", base)
	case store.PRDuplicate:
		// D602: let go as a duplicate (重复草稿，可关), never the CI it no longer waits on.
		if s.Draft {
			return a.L.T("onhand.prs.duplicate.draft")
		}
		return a.L.T("onhand.prs.duplicate")
	}
	return a.L.T("onhand.prs." + s.Phase)
}

// prFacts are what a row says beside the phase, each its own element
// (D291): who it waits on or who approved, what failed, how CI stands.
func (a *App) prFacts(s store.PRSaid) []string {
	sep := a.L.T("onhand.prs.sep")
	var out []string
	switch s.Phase {
	case store.PRReview:
		if len(s.By) > 0 {
			out = append(out, a.L.T("onhand.prs.awaiting", strings.Join(s.By, sep)))
		}
	case store.PRReady:
		if len(s.By) > 0 {
			out = append(out, a.L.T("onhand.prs.approved", strings.Join(s.By, sep)))
		}
	case store.PRFailing:
		if len(s.Failed) > 0 {
			out = append(out, a.L.T("onhand.prs.failed", strings.Join(s.Failed, sep)))
		}
	}
	if c := s.Checks; c != nil && s.Phase != store.PRFailing && s.Phase != store.PRReady {
		if c.Passed == c.Total {
			out = append(out, a.L.T("onhand.prs.allpassed"))
		} else {
			out = append(out, a.L.T("onhand.prs.passed", c.Passed, c.Total))
		}
	}
	// D624: a draft whose phase is something else, and the head commit, each its own fact.
	if s.Draft && s.Phase != store.PRDraft && s.Phase != store.PRDuplicate {
		out = append(out, a.L.T("onhand.prs.draft"))
	}
	if s.Sha != "" {
		out = append(out, a.L.T("onhand.prs.head", s.Sha))
	}
	return out
}

// prLine is a PR row's one quiet line: the phase in the state's ink, then
// its facts in the muted ink, each its own element, wrapping.
func (a *App) prLine(c *ui.Context, task *store.Task, s store.PRSaid, stands string) {
	t := a.T
	ink := t.Waiting.Ink
	if stands == "needs" {
		ink = t.NeedsYou.Ink
	}
	ui.Row(c.Key("prl")).Gap(t.S3).Wrap().AlignItems(ui.Baseline).MinWidth(0).Children(func() {
		uiText(c.Key("ph"), a.prWords(task, s)).FontSize(t.SM).FontWeight(600).LineHeight(1.45).TextColor(ink).SingleLine().Shrink(1).MinWidth(0)
		for i, f := range a.prFacts(s) {
			uiText(c.Key(fmt.Sprint("pf", i)), f).FontSize(t.SM).LineHeight(1.45).TextColor(t.InkMuted).SingleLine().Shrink(1).MinWidth(0)
		}
	})
}
