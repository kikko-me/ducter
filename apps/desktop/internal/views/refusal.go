package views

import (
	"maps"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1159: a no with its ways on. The home answers a tap that didn't go with a
// code, its facts and what can be done about it; this says it in the person's
// language and draws each way as a button that does it: one line for the
// result, the working copy and the workbench. The web's twin is refusal.tsx.

// refusalLine is the refusal's words, or the home's own sentence for a code
// this app doesn't know.
func (a *App) refusalLine(r *protocol.Refusal, message string) string {
	return firstNonEmpty(a.L.Refusal(r), message)
}

// takeWay does one way on; each is an action the app has already.
func (a *App) takeWay(taskID string, r *protocol.Refusal, w protocol.RefusalWay) {
	task := a.S.Task(taskID)
	switch w.Do {
	case "act":
		if w.Action == "undrop" {
			a.TaskAction(taskID, "reopen")
		} else if resume := a.edits.held[taskID]; resume != nil && w.How == "as_is" && strings.HasPrefix(r.Code, "edit_unsaved") {
			resume()
		} else if w.Action != "" {
			pr, _ := r.Facts["pr"].(string)
			a.integrateAt(taskID, w.Action, w.How, seenPR{pr, w.Head, w.Base})
		}
	case "ask":
		if words := a.L.RefusalAsk(r); words != "" {
			// Said as the person's own message; what stopped it is the task's now.
			a.sendToTask(firstNonEmpty(w.Task, taskID), words, "")
			if task != nil {
				task.Acted = nil
			}
		}
	case "sign_in":
		if dv := a.computerOf(w.Device); dv != nil {
			a.OpenDevices()
			a.startDevLogin(dv.ID)
		} else {
			a.OpenDevices()
		}
	case "open":
		a.openLink(w.URL)
	case "changes":
		if task != nil && strings.HasPrefix(r.Code, "edit_unsaved") {
			a.goUnsaved(task)
		} else if task != nil {
			a.benchShow(task, "changes")
		}
	case "update":
		a.OpenDevices()
	}
}

// integrate sends merge, open_pr or merge_pr, how it goes on past what
// stopped it, and for a PR the one the tap was made on.
func (a *App) integrate(taskID, action, how string) {
	a.integrateAt(taskID, action, how, seenPR{})
}

// seenPR is a PR with the commit and base the person saw it at.
type seenPR struct{ PR, Head, Base string }

// integrateAt is integrate where a refusal's words said which PR, commit and
// base (saw); else they are what the task's card shows. The home refuses
// anything else that is on GitHub by then.
func (a *App) integrateAt(taskID, action, how string, saw seenPR) {
	task := a.S.Task(taskID)
	a.why.asked(taskID)
	// D1285: it would go without what they typed and didn't save: said first, nothing asked of anyone.
	if files := a.edits.unsaved(taskID); task != nil && how != "stop" && len(files) > 0 {
		r := &protocol.Refusal{Code: "edit_unsaved", Facts: map[string]any{"files": files}, Ways: []protocol.RefusalWay{{Do: "changes"}, {Do: "act", Action: action, How: "as_is"}}}
		if action == "open_pr" {
			r.Code = "edit_unsaved_pr"
		}
		if a.edits.held == nil {
			a.edits.held = map[string]func(){}
		}
		a.edits.held[taskID] = func() { a.integrateNow(taskID, action, how, saw) }
		task.Acted = &protocol.ServerFrame{T: "action_result", TaskID: taskID, Action: action, Message: a.L.Refusal(r), Refusal: r}
		a.S.ActionResults = append(a.S.ActionResults, *task.Acted)
		return
	}
	a.integrateNow(taskID, action, how, saw)
}

func (a *App) integrateNow(taskID, action, how string, saw seenPR) {
	delete(a.edits.held, taskID)
	task := a.S.Task(taskID)
	var at seenPR
	if task != nil {
		task.Acted = nil
		if how != "stop" { // taking it back is not a merge under way
			task.Acting = action
		}
		if p := prNamed(task, saw.PR); p != nil && action == "merge_pr" {
			at.PR = p.PR
			if how == "stop" {
			} else if saw.Head != "" {
				at.Head, at.Base = saw.Head, saw.Base
			} else if p.Standing != nil {
				at.Head, at.Base = p.Standing.Head, p.Standing.Base
			}
		}
	}
	a.actTask("task:"+taskID+":"+action, taskID, action, func(f *protocol.TaskAction) {
		f.How, f.PR, f.Head, f.Base = how, at.PR, at.Head, at.Base
	})
}

// ways are the ways on as buttons: the first a clay one, the rest quiet.
func (a *App) ways(c *ui.Context, key, taskID string, r *protocol.Refusal) {
	ws := a.L.RefusalWays(r)
	if len(ws) == 0 {
		return
	}
	t := a.T
	about := ""
	if task := a.S.Task(taskID); task != nil {
		about = task.Title()
	}
	ui.Row(c.Key("ways:" + key)).Gap(t.S3).Wrap().AlignItems(ui.Center).Children(func() {
		for i, w := range ws {
			kind := btnText
			if i == 0 {
				kind = btnSecondary
			}
			if a.buttonFor(c, w.Label, about, kind, t.ControlSM, t.Surface) {
				a.takeWay(taskID, r, w.RefusalWay)
			}
		}
	})
}

// refusal is what stopped it, then what can be done.
func (a *App) refusal(c *ui.Context, key, taskID string, r *protocol.Refusal, message string) {
	words := a.refusalLine(r, message)
	if words == "" {
		return
	}
	t := a.T
	// Room under the ways for a button's ledge before the next row.
	ui.Column(c.Key("refusal:"+key)).Gap(t.S2).Padding(0, 0, t.S2, 0).MinWidth(0).Role(ui.RoleStatus).Children(func() {
		uiText(c, words).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft).MinWidth(0).Selectable()
		a.ways(c, key, taskID, r)
	})
}

// openPR is the task's open PR that Merge speaks of, or nil.
func openPR(task *store.Task) *protocol.TaskPR {
	if p := prOfTask(task); p != nil && p.State == "open" && p.LetGo == nil {
		return p
	}
	return nil
}

// mergedSays is what is to say of a PR that is merged: it went into another
// branch than the one they tapped it for, or an edit of their own isn't in it
// (D1285); or nil.
func mergedSays(task *store.Task) *protocol.PRMerge {
	if p := prOfTask(task); p != nil && p.Merge != nil && p.Merge.Refusal != nil && (p.Merge.Refusal.Code == "pr_merged_elsewhere" || strings.HasPrefix(p.Merge.Refusal.Code, "edit_late")) {
		return p.Merge
	}
	return nil
}

// prNamed is the task's PR called id, or the open one it speaks of.
func prNamed(task *store.Task, id string) *protocol.TaskPR {
	if id != "" && task.Card != nil {
		for i := range task.Card.PRs {
			if task.Card.PRs[i].PR == id {
				return &task.Card.PRs[i]
			}
		}
	}
	return openPR(task)
}

// prOfTask is the PR a task speaks of, or nil.
func prOfTask(task *store.Task) *protocol.TaskPR {
	if task == nil || task.Card == nil {
		return nil
	}
	return store.PROf(task.Card.PRs)
}

// mergeOffer is what Merge offers on an open PR: "now", "later" (its checks
// or a review are what it waits for), or "" (nothing here).
func mergeOffer(task *store.Task) string {
	p := openPR(task)
	// D1161: nothing new of it is merged while the person works on it; a merge that waits goes on.
	if p == nil || task.Lent() || p.Merge != nil && p.Merge.State == "waiting" {
		return ""
	}
	switch store.SayPR(*p).Phase {
	case store.PRReady:
		return "now"
	case store.PRChecks, store.PRReview:
		return "later"
	}
	return ""
}

// mergeWaits: a merge the person asked for waits until the PR can.
func mergeWaits(task *store.Task) bool {
	p := openPR(task)
	return p != nil && p.Merge != nil && p.Merge.State == "waiting" && task.Attention() != protocol.Working && task.Attention() != protocol.Queued
}

// mergeHere: the task's PR can merge and that is what it needs of the person,
// so its row merges it (D508).
func mergeHere(task *store.Task) bool {
	if mergeOffer(task) != "now" {
		return false
	}
	if t := task.Truth(); t != nil && t.Needs == "ready" {
		return true
	}
	_, _, stands := prRow(task)
	return stands == "needs"
}

// mergePRButton is 合并 PR / Merge PR, or 能合并时就合并 / Merge when it's ready.
func (a *App) mergePRButton(c *ui.Context, task *store.Task, height float32) {
	t := a.T
	switch mergeOffer(task) {
	case "now":
		if a.buttonFor(c, a.L.T("onhand.prs.merge"), task.Title(), btnPrimary, height, t.Surface) {
			a.integrate(task.ID, "merge_pr", "")
		}
	case "later":
		if a.buttonFor(c, a.L.T("pr.merge.later"), task.Title(), btnSecondary, height, t.Surface) {
			a.integrate(task.ID, "merge_pr", "when_ready")
		}
	}
}

// prNext is on a task's page while its PR is what is left (it isn't finished
// then, so there is no outcome to hold them): Merge when it's ready, a merge
// that waits, and why one didn't go. Merge PR itself is the head's verb.
func (a *App) prNext(c *ui.Context, task *store.Task) {
	pr := openPR(task)
	if pr == nil {
		return
	}
	later := mergeOffer(task) == "later" && task.Attention() != protocol.Working && task.Acting == "" && task.Unsure == ""
	if !later && task.Acting == "" && task.Unsure == "" && pr.Merge == nil && stopped(task) == nil {
		return
	}
	t := a.T
	col := ui.Column(c.Key("pr-next"))
	a.saysWhy(task.ID, col)
	col.Gap(t.S2).Padding(t.S2, 0, 0, 0).MinWidth(0).AlignItems(ui.Start).Children(func() {
		if task.Acting != "" {
			uiText(c.Key("acting"), a.L.TFamily("result.acting."+task.Acting, "")).FontSize(t.SM).TextColor(t.InkMuted)
		}
		if task.Unsure != "" {
			a.unsure(c, task)
		}
		if later {
			a.mergePRButton(c, task, t.ControlMD)
		}
		a.mergeLines(c, "next:"+task.ID, task)
	})
}

// unsure: the answer was lost with the connection, and nothing since says
// what became of it.
func (a *App) unsure(c *ui.Context, task *store.Task) {
	t := a.T
	ui.Row(c.Key("unsure")).Gap(t.S2).Wrap().AlignItems(ui.Center).Children(func() {
		uiText(c, a.L.T("result.unsure")).FontSize(t.SM).TextColor(t.InkMuted)
		if a.buttonFor(c, a.L.T("task.action.retry"), task.Title(), btnSecondary, t.ControlMD, t.Surface) {
			a.RetryAction(task)
		}
	})
}

// stopped is why the last merge or PR didn't go, or nil.
func stopped(task *store.Task) *protocol.ServerFrame {
	if f := task.Acted; f != nil && !f.OK && (f.Action == "merge" || f.Action == "open_pr" || f.Action == "merge_pr") {
		return f
	}
	return nil
}

// mergeLines are a merge the person asked for that waits, with the way back,
// and what stopped the last try.
func (a *App) mergeLines(c *ui.Context, key string, task *store.Task) {
	a.why.stands(task.ID)
	here := a.why.tells(task.ID, a.why.here())
	if task.Acting != "" {
		return
	}
	t := a.T
	var merge *protocol.PRMerge
	if p := openPR(task); p != nil {
		merge = p.Merge
	} else {
		merge = mergedSays(task)
	}
	if merge != nil && merge.State == "waiting" {
		ui.Row(c.Key("merge-waits:" + key)).Gap(t.S3).Wrap().AlignItems(ui.Center).MinWidth(0).Role(ui.RoleStatus).Children(func() {
			uiText(c, a.L.T("pr.merge.waiting")).FontSize(t.SM).TextColor(t.InkSoft)
			if a.buttonFor(c, a.L.T("pr.merge.stop"), task.Title(), btnText, t.ControlSM, t.Surface) {
				a.integrate(task.ID, "merge_pr", "stop")
			}
		})
	}
	f := stopped(task)
	if !here {
		f = nil
	}
	// Tried or not, what is in the way is said once.
	if r := stuckNow(task); r != nil {
		if why := a.L.Stuck(r); why != "" {
			uiText(c.Key("stuck:"+key), why).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft).MinWidth(0).Selectable()
			if f != nil && f.Refusal != nil && (f.Refusal.Code == r.Code || f.Action == "merge") {
				f = nil
			}
		}
	}
	switch {
	case f != nil && f.Action == "open_pr" && noRemote(task):
		// How the repository is, not something that went wrong: muted.
		uiText(c.Key("noremote:"+key), a.L.T("result.pr.noremote")).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Selectable()
	case f != nil:
		a.refusal(c, key, task.ID, f.Refusal, a.refusedWords(f))
	case here && merge != nil && merge.State == "stopped":
		a.refusal(c, key, task.ID, merge.Refusal, "")
	}
}

// whyPlaces is D1285's: why a merge or a PR didn't go is said where it was
// pressed, and only there: a finished task's steps can stand twice in one
// window, under its result and at the end of its changes. Pressed in a place
// that is gone, or by a key, it is said wherever the steps are. The web's twin
// is why-place.ts.
type whyPlaces struct {
	place    string            // being drawn: "" is the task's page
	at       map[string]string // where it was asked for, by task
	now, was map[string]bool   // the places drawn in this frame and the last
}

func (w *whyPlaces) here() string    { return firstNonEmpty(w.place, "page") }
func (w *whyPlaces) asked(id string) { putIn(&w.at, id, w.here()) }

func (w *whyPlaces) stands(id string) { putIn(&w.now, w.here()+" "+id, true) }

func (w *whyPlaces) tells(id, here string) bool {
	at := firstNonEmpty(w.at[id], "page")
	return here == at || !w.now[at+" "+id] && !w.was[at+" "+id]
}

// turn begins a frame; true when the places changed in the last one, so what
// was drawn before that was known is drawn again.
func (w *whyPlaces) turn() bool {
	changed := !maps.Equal(w.now, w.was)
	w.was, w.now = w.now, nil
	return changed
}

func putIn[V any](m *map[string]V, k string, v V) {
	if *m == nil {
		*m = map[string]V{}
	}
	(*m)[k] = v
}

// inPlace draws a task's steps in another place than its page.
func (a *App) inPlace(place string, draw func()) {
	was := a.why.place
	a.why.place = place
	draw()
	a.why.place = was
}

// refusedWords says an older home's sentence for a merge or a PR.
func (a *App) refusedWords(f *protocol.ServerFrame) string {
	if f.Action == "open_pr" {
		return a.L.T("result.pr.failed", f.Message)
	}
	return a.L.T("result.action.failed", f.Message)
}

// stuckNow is what keeps a finished task's branch from being merged as it
// stands, or nil: nothing is known against it, or a PR says it itself (D1285).
func stuckNow(task *store.Task) *protocol.Refusal {
	if !finished(task) || !task.CanIntegrate() || task.Acting != "" || hasPR(task) || task.Card == nil || task.Card.Changes == nil {
		return nil
	}
	return task.Card.Changes.Stuck
}

// canDraft: a draft PR takes a branch that conflicts with its base; it takes
// no half-merged copy.
func canDraft(task *store.Task) bool {
	r := stuckNow(task)
	return !noRemote(task) && (r == nil || strings.HasPrefix(r.Code, "conflict"))
}

// stuckButton stands in the merge's place: the task settling what is in the way.
func (a *App) stuckButton(c *ui.Context, task *store.Task, r *protocol.Refusal, kind btnKind, height float32) {
	for _, w := range a.L.RefusalWays(r) {
		if w.Do == "ask" {
			if a.buttonFor(c, w.Label, task.Title(), kind, height, a.T.Surface) {
				a.takeWay(task.ID, r, w.RefusalWay)
			}
			return
		}
	}
}

// saysWhy notes that e, in view in this frame, is where the task's own line
// stands: a toast would say it twice.
func (a *App) saysWhy(taskID string, e ui.Element) {
	if !a.why.tells(taskID, a.why.here()) {
		return
	}
	if r := e.Bounds(); r.H > 0 && r.Y < float32(a.winH) && r.Y+r.H > 0 {
		if a.says == nil {
			a.says = map[string]bool{}
		}
		a.says[taskID] = true
	}
}

// refusedToast says a merge or a PR that didn't go: on the task where its
// line is, else in a toast with its first way on.
func (a *App) refusedToast(c *ui.Context, f *protocol.ServerFrame) {
	task := a.S.Tasks[f.TaskID]
	if f.Action == "merge_pr" && f.Refusal == nil && strings.HasPrefix(f.Message, "unknown action") {
		// A home from before merge_pr: the merge is one tap away, on GitHub.
		f.Refusal = &protocol.Refusal{Code: "home_old"}
		if p := openPR(task); p != nil {
			f.Refusal.Ways = []protocol.RefusalWay{{Do: "open", URL: firstNonEmpty(p.URL, prLink(p.PR))}}
		}
		if task != nil && task.Acted != nil {
			task.Acted.Refusal = f.Refusal
		}
	}
	if a.says[f.TaskID] {
		return
	}
	a.toastRefusal(c, f.TaskID, f.Refusal, a.refusalLine(f.Refusal, a.refusedWords(f)))
}

func (a *App) toastRefusal(c *ui.Context, taskID string, r *protocol.Refusal, words string) {
	ts := ui.Toast{ID: "refused:" + taskID, Title: words, Timeout: 6 * time.Second}
	if ws := a.L.RefusalWays(r); len(ws) > 0 {
		var w i18n.LabelledWay = ws[0]
		ts.Timeout, ts.Action, ts.OnAction = 10*time.Second, w.Label, func() { a.takeWay(taskID, r, w.RefusalWay) }
	}
	c.AddToast(ts)
}
