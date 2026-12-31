package views

// D679 (D677 part 3): an opened coding task's header is built around
// its pull request. The branch slug gives way to a PR chip (#11064 and where
// it stands in a word or two, "+1" when it holds more), opening the same
// working-copy panel, the branch in its tooltip and in the panel. Beside it
// the one verb its state calls for: 到 GitHub 合并 when the PR is ready
// (the person's own merge on GitHub is the Go; Ducter never merges a PR
// itself here), 开草稿 PR when a finished branch has changes and no PR, 看改动
// when there are changes to see. 工作台 is a panel toggle drawn as a panel,
// pressed while the workbench stands beside the conversation. The walk
// between tasks leaves the bar when On hand's rail stands beside (the rail
// is where it sits), and otherwise keeps two arrows whose tooltips name the
// task before and after; the ⋯ menu names them too, and holds 打开 / Open.
// The web reads the same (apps/web/src/task-head.tsx).

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// headPRs is the PR the header speaks of (an open one it carries, else the
// newest) and how many more it holds.
func headPRs(task *store.Task) (*protocol.TaskPR, int) {
	if task == nil || task.Card == nil || len(task.Card.PRs) == 0 {
		return nil, 0
	}
	return store.PROf(task.Card.PRs), len(task.Card.PRs) - 1
}

// headPRNum is "#11064" from "owner/repo#11064".
func headPRNum(id string) string {
	if i := strings.LastIndex(id, "#"); i >= 0 {
		return id[i:]
	}
	return id
}

// prChipWord is a PR's phase in the chip's few words: 已合并, 检查 11/12,
// 要改, 草稿, 可合并.
func (a *App) prChipWord(s store.PRSaid) string {
	if s.Phase == store.PRChecks && s.Checks != nil && s.Checks.Total > 0 {
		return a.L.T("head.pr.checks.n", s.Checks.Passed, s.Checks.Total)
	}
	return a.L.T("head.pr." + s.Phase)
}

// prChipInk is the chip word's ink: done for merged and ready, else
// quiet: red is for what really failed (D1260).
func prChipInk(t *theme.Tokens, phase string) ui.Color {
	switch phase {
	case store.PRMerged, store.PRReady:
		return t.Done.Ink
	}
	return t.InkSoft
}

// taskVerb is the one verb the task's state calls for, beside its chip.
// Every one is an existing path: the PR's merge (merge_pr, D1159), the
// workbench's Changes page. 开草稿 PR stands by the result, once (D1159).
func (a *App) taskVerb(c *ui.Context, task *store.Task) {
	t := a.T
	if task.Acting != "" {
		return
	}
	if pr, _ := headPRs(task); pr != nil && mergeOffer(task) == "now" {
		if a.buttonFor(c, a.L.T("onhand.prs.merge"), task.Title(), btnSecondary, t.ControlSM, t.Chrome) {
			a.integrate(task.ID, "merge_pr", "")
		}
		return
	}
	if files, _, _ := a.infoStat(task); files > 0 && a.benchOpenable(task) && !(a.benchShown(task) && a.bench.tab == "changes") {
		if a.buttonFor(c, a.L.T("head.verb.changes"), task.Title(), btnText, t.ControlSM, t.Chrome) {
			a.benchShow(task, "changes")
			a.benchOf(task.ID).page.keys.start = true
		}
	}
}

// prLink is a PR's address from its identity ("owner/repo#123").
func prLink(id string) string {
	i := strings.LastIndex(id, "#")
	if i < 0 {
		return ""
	}
	return "https://github.com/" + id[:i] + "/pull/" + id[i+1:]
}

// benchToggle is 工作台 / Workbench as a panel: a drawn panel with its right
// side filled while the workbench stands beside the conversation (⌥⌘B).
func (a *App) benchToggle(c *ui.Context, task *store.Task) {
	t := a.T
	on := a.benchShown(task)
	label := a.L.T("wb.toggle")
	// D270: while it shows, the toggle stays pressed into the bar (sunken,
	// no ledge), never a second clay button.
	box := ui.Box(c.Key("wb-on")).Radius(a.buttonRadius(t.ControlSM)).Shrink(0)
	if on {
		box.Background(t.SurfaceSunken)
	}
	clicked := false
	box.Children(func() {
		clicked = a.iconButtonTip(c, "wb-on", label, label+" (⌥⌘B)", t.ControlSM, btnText, func(fg ui.Color) func(p *ui.Painter, r ui.Rect) {
			return drawPanelRight(fg, on)
		})
	})
	if clicked {
		// D685 (D677 (2)): the column's own workbench; from another column the keyboard goes
		// there so its sheet is drawn over the column it belongs to.
		if a.benchShown(task) {
			a.benchHide(task)
		} else {
			a.benchShow(task, "")
			a.deskTab(task.ID)
		}
	}
}

// drawPanelRight is a window with a column at its right; filled when shown.
func drawPanelRight(col ui.Color, filled bool) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		s := float32(16)
		x, y := r.X+(r.W-s)/2, r.Y+(r.H-s)/2
		var m ui.Path
		m.Cap(ui.RoundCap).Join(ui.RoundJoin)
		roundRect(&m, x+1.5, y+2.5, 13, 11, 2.2)
		m.MoveTo(x+9.6, y+2.5)
		m.LineTo(x+9.6, y+13.5)
		p.StrokePath(&m, 1.6, col)
		if filled {
			var f ui.Path
			roundRect(&f, x+9.6, y+3.3, 4.1, 9.4, 1.4)
			p.FillPath(&f, col)
		}
	}
}

// neighbours are the tasks before and after this one in On hand's order,
// "" at either end.
func (a *App) neighbours(id string) (prev, next string, at, of int) {
	o := a.railOrder()
	for n, x := range o {
		if x == id {
			if n > 0 {
				prev = o[n-1]
			}
			if n < len(o)-1 {
				next = o[n+1]
			}
			return prev, next, n + 1, len(o)
		}
	}
	return "", "", 0, len(o)
}

// neighbourTitle is a neighbour's short title, cut at a word's end.
func (a *App) neighbourTitle(id string) string {
	if x := a.S.Task(id); x != nil {
		return wordCut(a.nameWords(x), 36)
	}
	return ""
}

// wordCut keeps s within n runes, cut at a word's end where there is one.
func wordCut(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	cut := string(r[:n-1])
	if i := strings.LastIndex(cut, " "); i > len(cut)/2 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, " ,，、") + "…"
}

// walkItems are the ⋯ menu's steps to the task before and after, each
// naming it.
func (a *App) walkItems(m *ui.Menu, task *store.Task) bool {
	prev, next, _, _ := a.neighbours(task.ID)
	if prev == "" && next == "" {
		return false
	}
	if prev != "" && m.Item(a.L.T("tv.prev.to", a.neighbourTitle(prev))).Chosen() {
		a.WalkTask(-1)
	}
	if next != "" && m.Item(a.L.T("tv.next.to", a.neighbourTitle(next))).Chosen() {
		a.WalkTask(1)
	}
	return true
}

// openItems are 打开 / Open's places as a submenu of ⋯ (D198, D201): the
// working copy in Finder, each editor, each terminal.
func (a *App) openItems(m *ui.Menu, task *store.Task) bool {
	path := a.openableFolder(task)
	if path == "" {
		return false
	}
	m.Submenu(a.L.T("task.open.about"), func(m *ui.Menu) {
		if m.Item(a.L.T("task.open.finder")).Chosen() {
			a.openFolder("finder", path)
		}
		if len(a.Editors) > 0 {
			m.Separator()
		}
		for _, e := range a.Editors {
			if m.Item(a.L.T("task.open.editor", e.Name)).Chosen() {
				a.openFolder(e.App, path)
			}
		}
		m.Separator()
		for _, e := range a.terminals() {
			label := a.L.T("task.open.in", e.Name)
			if e.Bundle == appleTerminal {
				label = a.L.T("task.open.terminal")
			}
			if m.Item(label).Chosen() {
				a.openFolder(e.App, path)
			}
		}
	})
	return true
}

// prChipBody draws the chip's inside: the PR mark, its number, where it
// stands, and +n when the task holds more.
func (a *App) prChipBody(c *ui.Context, pr *protocol.TaskPR, more int, fg ui.Color) {
	t := a.T
	s := store.SayPR(*pr)
	a.glyph(c, 14, drawAskKind("pr", fg))
	uiText(c.Key("n"), headPRNum(pr.PR)).FontSize(t.SM).FontWeight(700).TextColor(fg).FontFeatures("tnum").SingleLine().AccessHidden(true)
	uiText(c.Key("w"), a.prChipWord(s)).FontSize(t.SM).TextColor(prChipInk(t, s.Phase)).FontFeatures("tnum").SingleLine().AccessHidden(true)
	if more > 0 {
		uiText(c.Key("m"), a.L.T("head.pr.more", more)).FontSize(t.XS).FontWeight(700).TextColor(t.InkMuted).SingleLine().AccessHidden(true)
	}
}

// prChipSpoken is the chip's name for VoiceOver and its tooltip: the PR,
// where it stands, the branch.
func (a *App) prChipSpoken(task *store.Task, pr *protocol.TaskPR, more int) (name, tip string) {
	s := store.SayPR(*pr)
	parts := []string{pr.PR, a.prWords(task, s)}
	if more > 0 {
		parts = append(parts, a.L.T("head.pr.others", more))
	}
	tip = pr.PR + "\n" + a.prWords(task, s)
	if b := task.Place().Branch; b != "" {
		parts = append(parts, a.L.T("head.pr.branch", b))
		tip += "\n" + a.L.T("head.pr.branch", b)
	}
	return spoken(a.L, parts...), tip
}

// headPRRows are the working-copy panel's pull requests, each its number,
// where it stands and 看 PR.
func (a *App) headPRRows(c *ui.Context, task *store.Task) {
	t := a.T
	if task.Card == nil || len(task.Card.PRs) == 0 {
		return
	}
	a.infoRow(c, "prs", "pr", a.L.T("head.pr.label"), func() {
		for i, p := range task.Card.PRs {
			s := store.SayPR(p)
			names := failedChecks(&task.Card.PRs[i])
			words, beside := a.prStandsWords(s, task.Place().BaseBranch, p.PR), ""
			if len(names) == 0 {
				beside = words
			}
			ui.Row(c.Key(fmt.Sprintf("pr:%d", i))).Gap(t.S2).AlignItems(ui.Center).Children(func() {
				uiText(c, headPRNum(p.PR)).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).FontFeatures("tnum").SingleLine()
				uiText(c, beside).FontSize(t.SM).TextColor(prChipInk(t, s.Phase)).SingleLine().Grow(1).MinWidth(0)
				if a.quietLink(c.Key("see"), fmt.Sprintf("info-pr:%d", i), a.L.T("onhand.prs.see"), spoken(a.L, a.L.T("onhand.prs.see"), p.PR)) {
					a.infoOpen = false
					c.OpenURL(firstNonEmpty(p.URL, prLink(p.PR)))
				}
			})
			if len(names) > 0 { // D1260: what happens next, whole, and which ones failed, only here
				uiText(c.Key(fmt.Sprintf("next:%d", i)), words).FontSize(t.SM).LineHeight(1.45).TextColor(t.Ink).MinWidth(0)
				uiText(c.Key(fmt.Sprintf("failed:%d", i)), a.L.T("onhand.prs.failed", strings.Join(names, a.L.T("onhand.prs.sep")))).FontSize(t.XS).LineHeight(1.45).TextColor(t.InkMuted).MinWidth(0)
			}
		}
	})
}
