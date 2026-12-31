package views

// D1099: 还没完的 / Still going, and the two things a person says about any task from wherever its
// menu is: pin it, and whether it is still going. The home decides who is going
// (core/src/going.ts). The web's going.tsx.

import (
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// stillGoing: its last round is done and the person is still in it, so it stands with the open work.
func stillGoing(task *store.Task) bool {
	if task == nil || task.Card == nil || !task.Card.Going {
		return false
	}
	att := task.Attention()
	return att == protocol.Done || att == protocol.DoneClaimed
}

// listState is the state the list sorts, filters and says: core's own, and "going" for a task
// that is only done with its round.
func listState(task *store.Task) string {
	s := truthState(task)
	if s == "done" && stillGoing(task) {
		return "going"
	}
	return s
}

// stateWords is a row's state in words: one still going says its round is done, never the whole.
func (a *App) stateWords(task *store.Task) string {
	if task.Lent() {
		return a.L.T("term.state") // D1161
	}
	if task.LeftStopped() {
		return a.L.T("subject.left") // D1164
	}
	return a.boardStateWord(listState(task))
}

func (a *App) boardStateWord(s string) string {
	if s == "going" {
		return a.L.T("going.state")
	}
	return a.L.T("onhand.state." + s)
}

// setGoing says a task is still going, or finished. It shows at once; the home's next card settles it.
func (a *App) setGoing(task *store.Task, on bool) {
	if task.Card != nil {
		card := *task.Card
		card.Going = on
		task.Card = &card
	}
	a.send(protocol.PastMarkReq{T: "past_mark", TaskID: task.ID, Patch: protocol.PastMarkPatch{Going: &on}})
}

// standItems are 置顶 / Pin and 还没完，留在前面 / Keep it going (or their ways back), the same in
// every menu of a task. pin is false where the menu already has its own.
func (a *App) standItems(c *ui.Context, m *ui.Menu, task *store.Task, pin bool) {
	if pin {
		// No ⇧P beside it: that key is the sidebar's, on its own row.
		ref := protocol.SidebarRef{Kind: "task", ID: task.ID}
		on := a.sidebarView().Pinned("task", task.ID)
		word := a.L.T("sidebar.pin")
		if on {
			word = a.L.T("sidebar.unpin")
		}
		if m.Item(word).Chosen() {
			a.pin(c, ref, !on)
		}
	}
	if store.Ended(task.Attention()) {
		return
	}
	on := task.Card != nil && task.Card.Going
	word := a.L.T("going.on")
	if on {
		word = a.L.T("going.off")
	}
	if m.Item(word).Chosen() {
		a.setGoing(task, !on)
	}
	if a.hasList(task) && a.listReachable() && m.Item(a.L.T("pieces.off")).Chosen() {
		a.listOff(c, task)
	}
}

// pausable: pause answers the same as the button by the composer: at work, or resting on its own wait (D1229).
func (a *App) pausable(task *store.Task) bool {
	return task != nil && (task.Attention() == protocol.Working || a.waitStands(task))
}

// forkable: 从某一步开新任务… / New task from a step… is for a session with steps of its own.
func forkable(task *store.Task) bool {
	return task.Harness() != "" && task.Card != nil && task.Card.OpenedAt != ""
}

// workItems are what can be done to the work itself (D1276), the same in the sidebar's row, the task's ⋯
// and All tasks. The web's WorkItems.
func (a *App) workItems(m *ui.Menu, task *store.Task, rename func()) {
	if a.pausable(task) && m.Item(a.L.T("task.action.pause")).Chosen() {
		a.TaskAction(task.ID, "interrupt")
	}
	if forkable(task) && m.Item(a.L.T("past.redo.pick")).Chosen() {
		a.openRedoPick(task.ID)
	}
	if m.Item(a.L.T("sidebar.task.rename")).Chosen() {
		rename()
	}
}

func (a *App) renameTask(id, name string) {
	a.send(protocol.PastMarkReq{T: "past_mark", TaskID: id, Patch: protocol.PastMarkPatch{Name: &name}})
}

// ---------- Find, past the board ----------

// foundPastMax is how many past tasks Find lists.
const foundPastMax = 8

// findPastState is what the board's Find asked the home about past tasks.
type findPastState struct {
	typed   string
	typedAt time.Time
	sent    string
	wantID  string
	n       int
}

// finding: words are in the board's Find. It looks through every task at hand, whatever project,
// group or filter the board is narrowed to; the narrowing is back when Find is empty.
func (a *App) finding() bool {
	return a.oh.room != "rail" && strings.TrimSpace(a.oh.find) != ""
}

// askFoundPast asks the home once the words rest.
func (a *App) askFoundPast(c *ui.Context, q string) {
	s := &a.oh.past
	now := c.Now()
	if q != s.typed {
		s.typed, s.typedAt = q, now
	}
	if q == "" || q == s.sent {
		return
	}
	if left := pastDebounce - now.Sub(s.typedAt); left > 0 {
		c.After(left)
		return
	}
	s.n++
	s.sent, s.wantID = q, fmt.Sprintf("%s%d", store.FindID, s.n)
	a.send(protocol.PastReq{T: "past", ID: s.wantID, Query: protocol.PastQuery{Q: q}})
}

// foundPast is what the home found for these words that the board doesn't list already.
func (a *App) foundPast(q string) []protocol.PastItem {
	s := &a.oh.past
	r := a.S.Past.Find
	if r == nil || s.wantID == "" || r.ID != s.wantID || s.sent != q {
		return nil
	}
	here := map[string]bool{}
	for _, id := range a.oh.order {
		here[id] = true
	}
	var out []protocol.PastItem
	for _, it := range r.Items {
		if !here[it.TaskID] && len(out) < foundPastMax {
			out = append(out, it)
		}
	}
	return out
}

// foundPastSection is 以前的任务 / Past tasks under Find's rows, then the way to all of them.
func (a *App) foundPastSection(c *ui.Context, q string) {
	t := a.T
	a.askFoundPast(c, q)
	items := a.foundPast(q)
	if len(items) > 0 {
		a.listSection(c, "found-past", a.L.T("onhand.find.past"), func() {
			a.tableSheet(c, "found-past", a.L.T("onhand.find.past"), func() {
				for i := range items {
					it := &items[i]
					if i > 0 {
						a.tableRule(c, it.TaskID)
					}
					mark := signDone
					if it.Attention == protocol.Failed {
						mark = signFailed
					}
					hit, _ := a.tableRow(c, "past:"+it.TaskID, it.Title, rowAt{first: i == 0, last: i == len(items)-1}, false, func() {
						a.rowMark(c, mark, nil)
						uiText(c.Key("t"), sayName(it.Title, 80)).FontSize(t.SM).FontWeight(600).TextColor(t.Ink).SingleLine().Grow(2.2).Basis(0).MinWidth(0).Tooltip(it.Title)
						a.cell(c, "p", it.Project, 104, t.InkMuted)
						uiText(c.Key("age"), a.agoLong(it.UpdatedAt)).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Width(84).Shrink(0)
						line := palLine(it.Outcome)
						if it.Hit != nil && it.Hit.Field != "title" && it.Hit.Field != "name" {
							line = strings.Join(strings.Fields(it.Hit.Text), " ")
						}
						uiText(c.Key("s"), line).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Grow(1.4).Basis(0).MinWidth(0)
					})
					if hit {
						a.OpenTask(it.TaskID)
					}
				}
			})
		})
	}
	ui.Row(c.Key("all-past")).Children(func() { a.pastFindLink(c, q) }) // D285, under the sections' own edge
}
