package views

import (
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1280: what several waiting tasks wait for together, and how long one at work has been quiet: the web's
// CauseGroup and silentFor (apps/web/src/onhand.tsx), from what the home found in its records.

// causeFrom is how many of a section's tasks make a shared cause.
const causeFrom = 3

type causeGroup struct {
	cause protocol.WaitCause
	tasks []*store.Task
}

// groupCauses is the home's shared causes with only the tasks that stand in this section. The limit has its own
// group, which knows when it ends.
func (a *App) groupCauses(tasks []*store.Task) []causeGroup {
	if !a.underTruth() {
		return nil
	}
	var out []causeGroup
	for _, cause := range a.S.OnHand.Truth.Causes {
		if cause.Kind == "limit" {
			continue
		}
		g := causeGroup{cause: cause}
		for _, x := range tasks {
			if slices.Contains(cause.Tasks, x.ID) {
				g.tasks = append(g.tasks, x)
			}
		}
		if len(g.tasks) >= causeFrom {
			out = append(out, g)
		}
	}
	return out
}

func (a *App) causeWords(c protocol.WaitCause) string {
	switch c.Kind {
	case "pr":
		n := c.Key[strings.LastIndex(c.Key, "#")+1:]
		if c.What == "" {
			return a.L.T("wait.cause.pr.bare", n)
		}
		return a.L.T("wait.cause.pr", n, c.What)
	case "device":
		return a.L.T("wait.cause.device", a.computerName(c.What))
	}
	return a.L.T("wait.cause.check", c.What)
}

// causeHead is the one line over them: the thing itself, then what is being done about it, or how many they are.
func (a *App) causeHead(c *ui.Context, g causeGroup) {
	t := a.T
	apart := a.L.T("wait.cause.n", len(g.tasks))
	if g.cause.Mend != "" {
		apart = a.L.T("wait.cause." + g.cause.Mend)
	}
	ui.Row(c.Key("causehead:"+g.cause.Key)).Gap(t.S3).AlignItems(ui.Center).Padding(6, 14).MinWidth(0).Children(func() {
		uiText(c, keepWords(autospace(a.causeWords(g.cause)))).FontSize(t.XS).FontWeight(600).TextColor(t.InkSoft).FontFeatures("tnum").Grow(1).MinWidth(0).MaxLines(1)
		uiText(c, apart).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(0)
	})
}

// silentFrom is how long a task's last words stand for what it does now. Past it they are old, and the row says
// how long it has been quiet (research/350).
const silentFrom = 5 * time.Minute

func (a *App) silentFor(task *store.Task) string {
	at := lastStepAt(task)
	if at.IsZero() {
		return ""
	}
	d := a.Now().Sub(at)
	if d < silentFrom {
		return ""
	}
	if m := int(d.Minutes()); m < 60 {
		return a.L.T("row.silent", m)
	}
	return a.L.T("row.silent.h", int(d.Hours()))
}

// noteOpened tells the home, once each time, that Tasks was opened: when and which face, nothing else.
func (a *App) noteOpened() {
	if a.level() != RouteOnHand {
		a.openedSaid = false
		return
	}
	if a.openedSaid || !slices.Contains(a.homeCan, "tasks_opened") {
		return
	}
	a.openedSaid = true
	a.send(protocol.TasksOpened{T: "tasks_opened", Face: "list"})
}
