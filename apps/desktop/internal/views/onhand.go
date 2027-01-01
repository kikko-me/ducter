package views

import (
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// onHand is the overview: the counts band, then four lanes.
func (a *App) onHand(c *ui.Context) {
	t := a.T
	b := a.S.Board()
	a.askTodos()
	empty := a.boardEmpty(b) && len(a.partnerDecisions()) == 0 && len(a.shownCalls()) == 0 && !a.todosToShow()
	a.placeBar(c, "onhand", RouteOnHand, func() {
		if !a.sidebarStands() {
			a.sidebarToggle(c) // D1121: as beside a task, so what stands after it stands still
		}
		a.crumb(c, a.L.T("nav.conversation"), RouteConversation)
		// D535: on a Keep's page, or narrowed to a project or a group, the breadcrumb is the way back,
		// at every width.
		if title, ok := a.keepCrumb(); ok {
			// D1154: the Auto page stands beside All tasks in the sidebar, never under it.
			if via, up := a.keepVia(); up != nil {
				a.crumbDo(c, via, up)
			} else if a.oh.keep.open != autosID {
				a.crumbDo(c, a.L.T("onhand.all"), a.goAllTasks)
			}
			a.chromeTitle(c, title)
			return
		}
		if name := a.narrowedTo(); name != "" {
			a.crumbDo(c, a.L.T("onhand.all"), a.goAllTasks)
			a.chromeTitle(c, name)
		} else {
			a.chromeTitle(c, a.L.T("onhand.all"))
		}
		if !empty && !a.landShown() {
			a.arrangeBar(c)
		}
		a.landSwitch(c) // D1288
	}, func() {
		// 新建 / New task: the place's own action, a clay button in the bar
		// like every other (D262), never a FAB (D128).
		if a.newTaskButton(c) {
			a.OpenNewTask(nil)
		}
	})
	var find ui.Element
	// D261: the project lens (a column, or a row of names when narrow), then
	// the board by state under its strip of counts.
	groups := a.lensGroups(b)
	lens := a.currentLens(groups)
	finding := a.finding()
	if finding {
		lens = "" // D1099: Find looks through every task; the lens is back when Find is empty
	}
	a.oh.lens, a.oh.showProj = lens, lensOn(groups) && lens == ""
	a.oh.usual, a.oh.usualProj = usualComputer(b), usualProject(b)
	w := a.winW
	if w <= 0 {
		w = 1280
	}
	// D511: a Keep's page takes the board's place, the other Keeps beside it.
	keepOpen := a.oh.keep.open != ""
	if keepOpen {
		empty = false
	}
	// D966: the one sidebar the person owns, in the project column's place; a
	// group's or a project's head narrows the board, as the lens did.
	// D1026: an opened Auto's page keeps the same sidebar (its row raised): the person's one
	// sidebar never trades places with another list.
	column := a.sidebarStands()
	sideW := a.sideW(w)
	// D1026: too narrow for it beside the board, the sidebar the person showed is a sheet over it.
	a.sidebarSheet(c, w, !sidebarOn(w) && a.oh.sb.shown)
	ui.Row(c.Key("onhand-body")).Grow(1).MinHeight(0).AlignItems(ui.Stretch).Children(func() {
		a.sidebarBeside(c, column)
		// D662: a selection's bar stands under the board, so the rows scroll above it.
		full := lensBoard(b, lens)
		if g := a.oh.sb.groupLens; g != "" && !finding {
			if a.handGroup(g) == nil {
				a.oh.sb.groupLens = "" // the group is gone: the whole board again
			} else {
				full = a.groupBoard(b, g)
			}
		}
		source := a.oh.source
		if finding {
			source = ""
		}
		lbAll := sourceBoard(full, source)
		barOn := !empty && !keepOpen && a.oneLine() && len(a.oh.tbl.sel) > 0
		paneW := w
		if column {
			paneW -= sideW
		}
		if turning := a.landTurning(c.Now()) > 0; turning {
			defer a.landPane(c, paneW, a.winH-ChromeH) // D1294: one goes, then the other comes
		} else if a.landPane(c, paneW, a.winH-ChromeH) {
			return // D1288: the map
		}
		ui.Column(c.Key("board-pane")).Grow(1).MinWidth(0).MinHeight(0).Opacity(a.landList(c.Now())).Children(func() {
			a.toastsOver(ui.Scroll(c.Key("board")).Grow(1).MinWidth(0).MinHeight(0)).Children(func() {
				ui.Column(c).Gap(t.S5).Padding(t.S5, t.S6, t.S6, t.S6).Children(func() {
					if empty {
						ui.Column(c.Key("empty")).Width(640).MaxWidthPercent(100).AlignSelf(ui.Center).Padding(t.S5, t.S5).Gap(t.S3).Radius(t.RadiusXL).Border(2, t.Line).BorderStyle(ui.BorderDashed).AlignItems(ui.Center).Children(func() {
							a.avatar(c, theme.Idle, 120)
							uiText(c, a.L.T("onhand.empty", a.S.PersonaName)).FontSize(t.LG).TextColor(t.InkSoft).TextAlign(ui.Center)
						})
						if !column { // D1154: the sidebar's foot says them where it stands
							ui.Column(c.Key("past")).Width(640).MaxWidthPercent(100).AlignSelf(ui.Center).Children(func() { a.pastEndLine(c) }) // D285
						}
						return
					}
					if keepOpen {
						avail := w - 2*t.S6
						if column {
							avail -= sideW
						}
						ui.Row(c.Key("keep-row")).Justify(ui.Center).Children(func() { a.keepPage(c, min(avail, 1060)) })
						return
					}
					lb := lbAll
					// D467: no day beside the board: it said again what the
					// column says. The list's width is the cards' room.
					avail := w - 2*t.S6
					if column {
						avail -= sideW
					}
					// D662: compact takes the board's width (up to listMax) and has no peek: the row is the peek.
					listOn := a.oneLine()
					// D467: from peekFrom the peek sits in on the focused task.
					peekOn := w >= peekFrom && !listOn && (!column || w >= threeFrom) // D966: from 1560 while the sidebar shows
					if peekOn {
						avail -= peekW + t.S6
					}
					a.oh.listW = min(float32(onHandMeasure), avail)
					if peekOn {
						a.oh.listW = max(min(float32(onHandMeasure+80), avail), 420)
					}
					if listOn {
						a.oh.listW = min(float32(listMax), avail)
					}
					ui.Row(c.Key("board-row")).Gap(t.S6).Justify(ui.Center).AlignItems(ui.Start).Children(func() {
						ui.Column(c.Key("list")).Gap(t.S5).Width(a.oh.listW).Shrink(1).MinWidth(0).Children(func() {
							if !column && lensOn(groups) {
								a.lensTabs(c, groups, lens)
							}
							find = a.boardTop(c, full, lb, groups, lens)
							if !listOn {
								a.filterLine(c, tableTasks(full), tableTasks(lb), false)
							}
							// D467 round 4: no forecast band: the brief's 接下来 says what comes next.
							if loose(lens) && a.oh.source == "" && (a.oh.filter == 0 || a.oh.filter == 2) {
								a.callRows(c) // D193: the calls, live and today's
							}
							a.oh.autoOf = map[string]string{}
							if !finding {
								for _, x := range a.autosAtWork(lb) {
									a.oh.autoOf[x.task.ID] = x.keep.ID
								}
							}
							if listOn {
								a.onHandTable(c, full, a.oh.listW)
								if !column {
									a.pastEndLine(c)
								}
								return
							}
							if a.Local.BoardByProject() && !finding {
								a.onHandProjects(c, full, lb)
								if !column {
									a.pastEndLine(c)
								}
								return
							}
							a.onHandList(c, lb)
							if a.oh.filter == 0 && a.oh.source == "" {
								switch lens {
								case "":
									if a.S.OnHand == nil || a.S.OnHand.Keeps == nil { // D511: routines are Keeps, under Auto
										a.routineShelf(c, false)
									}
								case lensOther:
									a.routineShelf(c, true)
								default:
									if g := groupOf(groups, lens); g != nil {
										a.lensRoutines(c, g)
									}
								}
							}
							// D285: 做过的事 › is On hand's last line, under the list.
							// research/109: as the row's third child it sat beside the
							// day and ran out of the window on a 1280 Mac. D702: with
							// the project column it lives in the rail's foot.
							if !column {
								a.pastEndLine(c)
							}
						})
						if peekOn {
							a.peek(c)
						}
					})
				})
			})
			if barOn {
				bar := ui.Row(c.Key("selbar-row")).Justify(ui.Center).Padding(t.S2, t.S6, t.S4, t.S6).Shrink(0).Children(func() {
					ui.Column(c.Key("selbar-col")).Width(a.oh.listW).MaxWidthPercent(100).Children(func() { a.bulkBar(c, tableTasks(lbAll)) })
				})
				a.toastsAbove(bar)
			}
		})
	})
	// D662: the list's own keys before On hand's (⌘1 / ⌘2 are the app's).
	if !empty && !keepOpen && !a.oh.sw && !a.nt.open && !a.addf.open {
		if a.oneLine() && !(find.Valid() && find.Focused()) && a.tableKeys(c) {
			return
		}
	}
	a.onHandKeys(c, find)
}

// narrowedTo is the project or group All tasks is narrowed to, by name ("" none).
func (a *App) narrowedTo() string {
	if g := a.handGroup(a.oh.sb.groupLens); g != nil {
		return g.Name
	}
	groups := a.lensGroups(a.S.Board())
	if g := groupOf(groups, a.currentLens(groups)); g != nil {
		return g.name
	}
	return ""
}

// arrangeBar is how All tasks stands, in its bar (D1154): by state or by project, and compact. Both
// are kept on this Mac.
func (a *App) arrangeBar(c *ui.Context) {
	if !a.arranges() {
		return
	}
	sel := 0
	if a.Local.BoardByProject() {
		sel = 1
	}
	a.ctlKeep, a.ctlBar = true, true // D1056: one line at every width and zoom
	ui.Row(c.Key("arrange")).Shrink(0).Children(func() {
		if pick := a.choices(c, "board-by", a.L.T("onhand.by"), []string{a.L.T("onhand.by.state"), a.L.T("onhand.by.project")}, sel); pick >= 0 && pick != sel {
			a.Local.SetBoardByProject(pick == 1)
			a.oh.focus = ""
		}
	})
	a.ctlKeep, a.ctlBar = false, false
	on := a.oneLine()
	a.chipButton(c, "compact", a.L.T("onhand.compact"), a.L.T("onhand.compact.about"), on, func() { a.setCompact(!on) })
}

// lensRoutines is what starts later or repeats in a project's folder
// (D185), under its tasks, and Nothing here yet for a project added by
// hand with neither.
func (a *App) lensRoutines(c *ui.Context, g *lensGroup) {
	t := a.T
	if len(g.routines) == 0 && len(g.tasks) > 0 {
		return
	}
	a.listSection(c, "routines", a.L.T("lane.routines"), func() {
		// D270: flat on the ground, as the task rows are.
		ui.Column(c.Key("rows")).Gap(t.S1 - 2).Children(func() {
			for i := range g.routines {
				a.projectRoutineRow(c.Key("rt:"+g.routines[i].RoutineID), &g.routines[i])
			}
			if len(g.routines) == 0 {
				ui.Row(c.Key("empty")).Height(56).Padding(0, t.S4+2).AlignItems(ui.Center).Children(func() {
					uiText(c, a.L.T("onhand.project.empty")).FontSize(t.SM).TextColor(t.InkMuted)
				})
			}
		})
	})
}

// partnerDecisions are the open decisions of no task: the partner's own
// asks.
func (a *App) partnerDecisions() []*store.DecisionState {
	var out []*store.DecisionState
	for _, d := range a.S.OpenDecisions() {
		// D385: a plan card shows inside its group's card while that stands.
		if d.Src != nil && d.Src.Kind == "plan" && a.handGroup(d.Src.GroupID) != nil {
			continue
		}
		if d.TaskID == "" {
			out = append(out, d)
		}
	}
	return out
}

func (a *App) boardEmpty(b store.Board) bool {
	for _, l := range b.Lanes {
		if len(l) > 0 {
			return false
		}
	}
	return len(a.looseWaiters()) == 0 && len(a.S.MissedToday(time.Now())) == 0
}

// looseWaiters are the armed waiters of no task: compact rows on On hand.
func (a *App) looseWaiters() []*protocol.Waiter {
	var out []*protocol.Waiter
	for _, w := range a.S.ArmedWaiters() {
		if w.TaskID == "" || a.S.Task(w.TaskID) == nil {
			out = append(out, w)
		}
	}
	return out
}

// waitBack is when a waiter on a time comes back ("21:59 再看" / "back
// at 21:59"), its own muted element beside the reason (D291); "" else.
func (a *App) waitBack(task *store.Task) string {
	if w := a.S.WaiterFor(task.ID); w != nil && w.Check == nil && w.Event == nil {
		if at := store.ParseTime(w.At); !at.IsZero() {
			return a.L.T("waiter.at", a.when(at))
		}
	}
	return ""
}

func isTaskID(s string) bool {
	if s == "" {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-') {
			return false
		}
	}
	return true
}

func (a *App) replacesReason(reason string) string {
	id, ok := strings.CutPrefix(reason, "replaces:")
	if !ok {
		id, ok = strings.CutPrefix(reason, "opened again as ")
	}
	if !ok || !isTaskID(id) {
		return ""
	}
	name := id
	if title := strings.TrimSpace(taskTitle(a.S.Task(id))); title != "" {
		name = title
	}
	return a.L.T("replaces.reason", name)
}

// waitReason is what a waiting task waits for, in words: its waiter's
// reason, else the state's reason (internal ones, as "report: blocked",
// are not words for people). When it comes back is waitBack.
func (a *App) waitReason(task *store.Task) string {
	if w := a.S.WaiterFor(task.ID); w != nil {
		return w.Reason
	}
	r := task.Reason()
	if reason := a.replacesReason(r); reason != "" {
		return reason
	}
	if w := a.computerWait(r); w != "" {
		return w
	}
	if strings.HasPrefix(r, "report:") || strings.HasSuffix(r, "by user") {
		return ""
	}
	return r
}

// computerWait is a reason that names a computer or its browser, in words
// ("" for any other): the one place that knows the runner's codes.
func (a *App) computerWait(r string) string {
	// The task's machine dropped (runner: unreachableReason); glossary 连不上 / Can't reach.
	if d, ok := strings.CutPrefix(r, "device:unreachable:"); ok {
		return a.L.T("device.unreachable", d)
	}
	// D157: waiting for a computer that said it was going to sleep.
	if d, ok := strings.CutPrefix(r, "device:asleep:"); ok {
		return a.L.T("where.waiting", d)
	}
	// D538: heavy work waiting for room on its computer.
	if d, ok := strings.CutPrefix(r, "device:room:"); ok {
		return a.L.T("where.waiting.room", d)
	}
	if d, ok := strings.CutPrefix(r, "device:closing:"); ok { // D1165
		if d == "local" {
			d = a.computerName(d)
		}
		return a.L.T("wait.closing", d)
	}
	if d, ok := strings.CutPrefix(r, "browser:mend:"); ok { // D1230
		return a.L.T("wait.browser", d)
	}
	if r == "browser:native_missing" { // D207
		return a.L.T("wait.native_missing")
	}
	return ""
}

// when is a time of day, with the weekday when it is not today.
func (a *App) when(at time.Time) string {
	return i18n.When(a.L.Lang, at, a.Now())
}

// day is a date in words: 今天, 周五, 12 月 9 日 (i18n.Day).
func (a *App) day(at time.Time) string {
	return i18n.Day(a.L.Lang, at, a.Now())
}

// tp is a.L.T with a time or name padded from the Chinese around it, and
// no stray space at either end or before full-width punctuation. A table
// line that already spaces its slot ("最早 %s 回来") keeps one space, never
// two (research/109: 「最早  7:02  回来」).
func (a *App) tp(key string, v string) string {
	s := strings.TrimSpace(a.L.T(key, a.pad(v)))
	for strings.Contains(s, "  ") {
		s = strings.ReplaceAll(s, "  ", " ")
	}
	for _, p := range []string{"，", "。", "；", "："} {
		s = strings.ReplaceAll(s, " "+p, p)
	}
	return s
}

// pad spaces a time or name that starts or ends in Latin letters or digits
// from the Chinese around it ("最多等到" + "12 月 1 日 9:00" + "，…").
func (a *App) pad(s string) string {
	if !a.L.Han() || s == "" {
		return s
	}
	if s[0] < 0x80 {
		s = " " + s
	}
	if s[len(s)-1] < 0x80 {
		s += " "
	}
	return s
}

// waiterRow is a task-less waiter: one compact line in the Waiting lane.
func (a *App) waiterRow(c *ui.Context, w *protocol.Waiter) {
	t := a.T
	// D270: a row on the ground like the task rows, its wait's clay bubble
	// the one picture.
	ui.Row(c).Gap(t.S3).Padding(t.S2, t.S3+2).MinHeight(rowH).Radius(t.RadiusMD).AlignItems(ui.Center).
		Label(w.Reason).Children(func() {
		if w.Check != nil || w.Event != nil {
			a.waitBubble(c, waitGlyph(w.Check, w.Event), 40)
		} else {
			a.glyph(c, 18, drawClock(t.InkMuted))
		}
		// Already under the Waiting lane's header: the reason alone, and
		// how it looks (or its time) under it.
		ui.Column(c).Gap(2).Grow(1).MinWidth(0).Children(func() {
			title := w.Reason
			if w.Check != nil || w.Event != nil {
				title = a.waitLine(w.Reason)
			}
			uiText(c, keepWords(autospace(title))).FontSize(14).FontWeight(500).TextColor(t.Ink).MaxLines(2)
			if w.Check != nil || w.Event != nil {
				a.groove(c, w)
			}
			if line := a.waitCaption(w); line != "" {
				uiText(c, line).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").MaxLines(2)
			}
		})
	})
}

// missedRow is a wait that ended without its condition (D145): kept in
// the finished area for the day, with what happened in plain words and a
// quiet Keep waiting that arms it again as it was.
func (a *App) missedRow(c *ui.Context, w *protocol.Waiter) {
	t := a.T
	why := w.Unmet
	if why == "" {
		why = a.L.T("wait.missed.ranout")
	}
	ui.Row(c).Gap(t.S3).Padding(t.S2, t.S3+2).MinHeight(rowH).Radius(t.RadiusMD).AlignItems(ui.Center).
		Label(w.Reason).Children(func() {
		a.waitBubble(c, waitGlyph(w.Check, w.Event), 32)
		ui.Column(c).Gap(2).Grow(1).MinWidth(0).Children(func() {
			uiText(c, keepWords(autospace(w.Reason))).FontSize(14).FontWeight(500).TextColor(t.Ink).MaxLines(2)
			uiText(c, a.L.T("wait.missed", why)).FontSize(t.XS).TextColor(t.InkMuted).MaxLines(2)
		})
		if a.button(c, a.L.T("wait.rearm"), btnText, t.ControlSM, t.Bg) {
			a.actWaiter("w:"+w.WaiterID+":rearm", w.WaiterID, "rearm")
		}
	})
}

// forecastBand says when the user will be needed next: defaults taking
// effect and waits coming due, as one quiet line of muted words, and only
// when more than one thing is coming (one is already its own card, D127).
func (a *App) forecastBand(c *ui.Context, b store.Board) {
	t := a.T
	type coming struct{ when, text string }
	var items []coming
	for _, task := range b.Lanes[store.LaneNeedsYou] {
		d := a.S.PendingDecision(task.ID)
		if d == nil {
			continue
		}
		at := store.ParseTime(d.DefaultAt)
		if at.IsZero() || !d.Reversible || d.DefaultOption != "go" || !store.SettlesByDefault(d) {
			continue
		}
		items = append(items, coming{a.when(at), a.nameWords(task)})
	}
	for _, task := range b.Lanes[store.LaneWaiting] {
		if w := a.S.WaiterFor(task.ID); w != nil {
			// D315, D1280: a time only where one is known, as its card and the
			// head say, never its next look or the end of its watch.
			if at := a.comesOf(w); at.After(a.Now()) {
				items = append(items, coming{a.when(at), a.nameWords(task)})
			}
		}
	}
	for _, w := range a.looseWaiters() {
		if at := a.comesOf(w); at.After(a.Now()) {
			items = append(items, coming{a.when(at), w.Reason})
		}
	}
	if len(items) < 2 {
		return
	}
	// D291: each thing coming is its own element, its time in tabular
	// figures, spaced by a gap; never one dotted line.
	ui.Row(c.Key("forecast")).Gap(t.S4).AlignItems(ui.Center).Padding(0, t.S3+2).MinWidth(0).Clip().
		Tooltip(spoken(a.L, func() []string {
			out := []string{}
			for _, it := range items {
				out = append(out, it.when+" "+it.text)
			}
			return out
		}()...)).Children(func() {
		uiText(c, a.L.T("onhand.next")).FontSize(t.XS).FontWeight(600).TextColor(t.InkMuted).SingleLine().Shrink(0)
		// Each one reads as a phrase: its time, then what it is.
		for _, it := range items {
			uiText(c, it.when+" "+it.text).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(1).MinWidth(0)
		}
	})
}

func (a *App) lane(c *ui.Context, lane store.Lane, tasks []*store.Task, grow, basis float32) {
	t := a.T
	names := [...]string{"lane.needs_you", "lane.working", "lane.waiting", "lane.done"}
	ui.Column(c.Key(lane)).Grow(grow).Basis(basis).MinWidth(0).MaxWidth(basis * 2.2).Gap(t.S5).Children(func() {
		ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
			a.heading(c, a.L.T(names[lane]), t.XL)
			n := len(tasks)
			switch lane {
			case store.LaneNeedsYou:
				n += len(a.partnerDecisions())
			case store.LaneWaiting:
				n += len(a.looseWaiters())
			case store.LaneDone:
				n += len(a.S.MissedToday(time.Now()))
			}
			// The count in muted ink: the lane's name says which lane it is, not a color.
			a.heading(c, fmt.Sprint(n), t.XL).TextColor(t.InkMuted).FontFeatures("tnum")
			if lane == store.LaneNeedsYou {
				ui.Spacer(c)
				// 都按默认 / Go on all defaults: only worth it with two or more.
				a.goAllButton(c, func(label string) bool { return a.button(c, label, btnText, t.ControlSM, t.Bg) })
			}
		})
		waiters := []*protocol.Waiter(nil)
		if lane == store.LaneWaiting {
			waiters = a.looseWaiters()
		}
		if lane == store.LaneDone {
			waiters = a.S.MissedToday(time.Now())
		}
		if len(tasks) == 0 && len(waiters) == 0 && lane != store.LaneNeedsYou {
			ui.Box(c).Padding(t.S4, t.S4).Radius(t.RadiusLG).Border(2, t.LineSoft).BorderStyle(ui.BorderDashed).Children(func() {
				uiText(c, a.L.T("lane.empty")).FontSize(t.SM).TextColor(t.InkMuted)
			})
			return
		}
		switch lane {
		case store.LaneNeedsYou:
			for _, d := range a.partnerDecisions() {
				a.partnerDecisionCard(c.Key("pd:"+d.DecisionID), d)
			}
			for _, task := range tasks {
				a.needsCard(c.Key(task.ID), task)
			}
		case store.LaneWorking:
			for _, task := range tasks {
				a.workingCard(c.Key(task.ID), task)
			}
		case store.LaneWaiting:
			for _, task := range tasks {
				a.waitingCard(c.Key(task.ID), task)
			}
			for _, w := range waiters {
				a.waiterRow(c.Key("w:"+w.WaiterID), w)
			}
		case store.LaneDone:
			for _, w := range waiters {
				a.missedRow(c.Key("m:"+w.WaiterID), w)
			}
			if len(tasks) > 0 {
				a.doneList(c, tasks)
			}
		}
	})
}

// whereWhy is where a task runs and why there, as separate short facts
// (Codex, MacBook, 你的规则「后端用 Codex」), each its own muted element
// (D291). The model, the repo, the branch and the rest of the reason are
// in the opened task's Details.
func (a *App) whereWhy(task *store.Task) []string {
	where := ""
	if p := task.Place(); a.manyComputers() {
		// D157: with two or more computers every row names its computer.
		where = a.computerName(p.Device)
	} else if p.Kind != "" {
		where = a.device(p.Device)
	}
	return nonEmpty(harnessName(task.Harness()), where, firstClause(task.BodyReason()))
}

// firstClause is a reason's first clause: up to its first comma or full
// stop outside quotes.
func firstClause(s string) string {
	depth := 0
	for i, r := range s {
		switch r {
		case '「', '“', '(', '（':
			depth++
		case '」', '”', ')', '）':
			depth--
		case '"':
			if depth > 0 {
				depth--
			} else {
				depth++
			}
		case '，', '。', '；':
			if depth <= 0 {
				return strings.TrimSpace(s[:i])
			}
		case ',', ';', '.':
			if depth <= 0 && (i+1 == len(s) || s[i+1] == ' ') {
				return strings.TrimSpace(s[:i])
			}
		}
	}
	return strings.TrimSpace(s)
}

// needsCard is a task's ask on On hand, one clay card in the needs-you
// tint, read at one glance (D127): who and what (the agent's coin and the
// task's short title, the way into the task), one plain question, its
// default as a small clock ring and a caption, then Reply… / Hold / Go.
// Where it runs and why are in the opened task, on the coin's hover.
func (a *App) needsCard(c *ui.Context, task *store.Task) {
	t := a.T
	d := a.S.PendingDecision(task.ID)
	// D632: the section's S5 body gap separates cards; the card carries no bottom margin (was D493's 8).
	card := ui.Column(c).Padding(t.S5, t.S5).Gap(t.S3).Radius(t.RadiusXL).Background(t.NeedsYou.Surface).
		Shadow(0, t.Raised.Y, 0, 0, t.NeedsYou.Ledge)
	a.doorCard(c, card, "t:"+task.ID) // D535
	card.Children(func() {
		a.askerRow(c, task)
		if d != nil {
			a.backstory(c, d, task.Title(), 0, false)
		}
		rep := task.Report()
		q := ""
		if d != nil {
			q = a.questionOf(d)
		} else if rep != nil && len(rep.Questions) > 0 {
			q = rep.Questions[0].Text
		}
		if q != "" {
			var under []string
			if d != nil && d.Stalled != nil {
				q, under = stalledWords(d, false)
			}
			a.askQuestion(c, keepTail(autospace(q))).MaxLines(4).Tooltip(q)
			a.stalledUnder(c, under)
		}
		if d != nil {
			a.askFiles(c, d, "conv")  // D640 (#254): what came with the question
			a.askWarns(c, d)          // D1292: never a Go here without what another AI found, or where it came from
			a.wroteUnder(c, d)        // D1265
			a.goesOutBox(c, d, false) // D1134: who it goes to and its exact words
			a.todoAskBody(c, d)       // D341: the comment as it goes out, or the to-do's chip
			a.whereLines(c, d)
			// D493: the question 16 above the row (the card's gap of 12 and 4 more).
			ui.Column(c).Padding(t.S4-t.S3, 0, 0, 0).Children(func() {
				a.decisionButtons(c, d, decisionStyle{height: 40, quietBg: t.NeedsYou.Surface, under: a.defaultBelow(c, d)})
			})
		}
	})
}

// ownedTitle (D546) is a card's title with whose task it is before it: its
// partner's mark, once there is more than one.
func (a *App) ownedTitle(c *ui.Context, task *store.Task, size float32) {
	if !a.manyPartners() {
		uiText(c, keepWords(autospace(shortTitle(task.Title())))).FontSize(size).FontWeight(800).Balance()
		return
	}
	ui.Row(c.Key("owned")).Gap(a.T.S2).AlignItems(ui.Center).MinWidth(0).Children(func() {
		a.partnerMark(c, "t-"+task.ID, a.taskPartner(task))
		uiText(c, keepWords(autospace(shortTitle(task.Title())))).FontSize(size).FontWeight(800).Balance().Grow(1).Shrink(1).MinWidth(0)
	})
}

// askerRow is what the ask is about: the task's short title as a link
// (its hover says the whole title, who and where), and how long ago. No
// coin: at this size it reads as an emoji (D213).
func (a *App) askerRow(c *ui.Context, task *store.Task) {
	t := a.T
	ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
		title := shortTitle(task.Title())
		tip := task.Title()
		for _, why := range a.whereWhy(task) {
			tip += "\n" + why
		}
		a.partnerMark(c, "ask-"+task.ID, a.taskPartner(task)) // D546: whose task asks
		l := ui.Row(c.Key("asker")).Gap(2).AlignItems(ui.Center).Grow(1).MinWidth(0).Cursor(ui.CursorPointer).
			Role(ui.RoleLink).Label(task.Title()).Focusable().Tooltip(tip)
		hover := l.Hovered() || l.Pressed()
		l.Children(func() {
			col := t.InkSoft
			if hover {
				col = t.Ink
			}
			tx := uiText(c, title).FontSize(t.SM).FontWeight(700).TextColor(col).MinWidth(0).Shrink(1).SingleLine().AccessHidden(true)
			if hover {
				tx.Underline()
			}
			a.glyph(c, 12, drawChevron(col, false))
		})
		a.rowClick(l, task.ID)
		if at := store.ParseTime(task.OpenedAt); !at.IsZero() {
			opened := a.L.T("time.opened.now")
			if d := a.Now().Sub(at); d >= time.Minute {
				opened = a.L.T("time.opened", a.duration(d))
			}
			uiText(c, opened).FontSize(t.XS).TextColor(t.InkMuted).Shrink(0)
		}
	})
}

// shortTitle is a task's title as a card says it: what it is, without the
// parenthetical details ("准备 App Store Connect（截图、描述、隐私）" →
// "准备 App Store Connect"). The full title is on hover and in the task.
func shortTitle(title string) string {
	s := strings.TrimSpace(title)
	for _, pair := range [][2]string{{"（", "）"}, {"(", ")"}, {"【", "】"}, {"[", "]"}} {
		for {
			i := strings.Index(s, pair[0])
			if i < 0 {
				break
			}
			j := strings.Index(s[i:], pair[1])
			if j < 0 {
				break
			}
			cut := strings.TrimSpace(s[:i] + " " + s[i+j+len(pair[1]):])
			if cut == "" {
				break
			}
			s = cut
		}
	}
	s = strings.Join(strings.Fields(s), " ")
	s = strings.TrimRight(s, " ,，:：-—")
	s = untrail(s) // D471: a title a source cut is said to its last word, never cut again
	if s == "" {
		return strings.TrimSpace(title)
	}
	return s
}

// nonEmpty keeps the strings that say something.
func nonEmpty(s ...string) []string {
	var out []string
	for _, v := range s {
		if v != "" {
			out = append(out, v)
		}
	}
	return out
}

// whereLines is what stands above an On hand ask's buttons: a where ask's
// own lines (D157: what waiting means, what moving does); a card of its own
// kind (pay, a key, a phone…) keeps its default there, by its clock. Every
// other ask says its default once, under its buttons (D482, defaultUnder).
func (a *App) whereLines(c *ui.Context, d *store.DecisionState) {
	switch {
	case d.Where != nil:
		a.whereAskLines(c, d.Where)
	case !genericAsk(d):
		if line := a.defaultLine(c, d); line != "" {
			a.mark(c.Key("default"), drawClock, line, a.T.NeedsYou.Ink)
		}
	}
}

// genericAsk is a go/hold ask drawn by decideRow (D482), not a card of its own kind.
func genericAsk(d *store.DecisionState) bool {
	return d.Checkout == nil && d.SignIn == nil && d.Phone == nil && d.Pay == nil && d.Fill == nil && d.Key == nil && d.CopyKey == nil &&
		!(d.Handset != nil && d.Handset.Kind == "record") && !(d.Draft != nil && d.FindID != "") && d.Form == nil
}

// decisionTime is when a decision was asked: its event's time.
func (a *App) decisionTime(d *store.DecisionState) time.Time {
	if at := store.ParseTime(d.AskedAt); !at.IsZero() {
		return at
	}
	if task := a.S.Task(d.TaskID); task != nil {
		for _, ev := range task.Events {
			if ev.Seq == d.Seq {
				return store.ParseTime(ev.TS)
			}
		}
	}
	for _, e := range a.S.Channel {
		if e.Event.Seq == d.Seq {
			return store.ParseTime(e.Event.TS)
		}
	}
	return a.Now().Add(-time.Minute)
}

func (a *App) cardLink(c *ui.Context, card ui.Element, task *store.Task) {
	card.Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(task.Title())
	a.lift(c, card, 3)
	a.rowClick(card, task.ID)
}

func (a *App) workingCard(c *ui.Context, task *store.Task) {
	t := a.T
	card := ui.Column(c).Padding(t.S4, t.S4).Gap(t.S3).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color)
	a.cardLink(c, card, task)
	// Its wait just came true (D115): it springs in from the Waiting lane (at once, fading
	// only, when the Mac asks for less motion), its bubble popping as it lands.
	arrived := a.arrived(c, task.ID)
	if arrived {
		entered := ui.Local(card, "arrived", func() bool { return false })
		p := ui.Pose{}
		if !*entered {
			p, *entered = ui.Pose{X: 360, Scale: 0.98, Fade: 0.6}, true
			c.Invalidate()
		}
		card.AnimatePose(p, t.Bouncy)
	}
	card.Children(func() {
		if arrived {
			pop := ui.Box(c.Key("pop")).Absolute().Left(-10).Top(-10).Size(40, 36).Radius(40).Background(t.SurfaceRaised).PassThrough().AccessHidden(true)
			grown := ui.Local(pop, "grown", func() bool { return false })
			p := ui.Pose{}
			if !*grown {
				*grown = true
				c.Invalidate()
			} else {
				p = ui.Pose{Scale: 1.4, Fade: 1}
			}
			pop.AnimatePose(p, ui.Animation{Duration: 320 * time.Millisecond})
		}
		a.ownedTitle(c, task, t.MD)
		if u := task.Card; u != nil && u.Until != nil && u.Until.State == "on" {
			// A keep-going loop (D113): its tries, then where it stands.
			a.goal(c, u.Until, a.taskLook(task), false)
			if line := a.untilLine(u.Until); line != "" {
				uiText(c, line).FontSize(t.SM).LineHeight(1.5).TextColor(t.InkSoft).MaxLines(3)
			}
		} else if rep := task.Report(); rep != nil && rep.Summary != "" {
			uiText(c, rep.Summary).FontSize(t.SM).LineHeight(1.5).TextColor(t.InkSoft).MaxLines(3)
		} else if r := a.waitReason(task); r != "" {
			uiText(c, r).FontSize(t.SM).LineHeight(1.5).TextColor(t.InkSoft)
		}
		meta := a.whereWhy(task)
		if task.Card != nil && task.Card.FromRoutine != nil {
			meta = append([]string{a.L.T("routine.from", task.Card.FromRoutine.Name)}, meta...)
		}
		if task.Card != nil && task.Card.UpdatedAt != "" {
			meta = append(meta, a.L.T("onhand.reported", a.ago(task.Card.UpdatedAt)))
		}
		a.facts(c, t.XS, t.InkMuted, meta...)
	})
}

func (a *App) waitingCard(c *ui.Context, task *store.Task) {
	t := a.T
	card := ui.Column(c).Padding(t.S4, t.S4).Gap(t.S2).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color)
	a.cardLink(c, card, task)
	card.Children(func() {
		a.ownedTitle(c, task, t.MD)
		// What it waits for, said alone: the clock or the wait's bubble
		// already says it is waiting (D291); when it comes back is its own
		// muted time.
		reason := a.waitReason(task)
		if reason == "" {
			reason = a.stateLabel(protocol.Blocked)
		}
		back := a.waitBack(task)
		w := a.S.WaiterFor(task.ID)
		ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			if w != nil && (w.Check != nil || w.Event != nil) {
				a.waitBubble(c, waitGlyph(w.Check, w.Event), 36)
			} else {
				a.glyph(c, 18, drawClock(t.InkMuted))
			}
			uiText(c, reason).FontSize(t.SM).LineHeight(1.5).TextColor(t.InkSoft).Grow(1).MinWidth(0)
			if back != "" {
				uiText(c, back).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(0)
			}
		})
		if w != nil && (w.Check != nil || w.Event != nil) {
			a.groove(c, w)
			if line := a.waitCaption(w); line != "" {
				uiText(c, line).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").MaxLines(2)
			}
		}
		if rep := task.Report(); rep != nil && rep.Summary != "" {
			uiText(c, rep.Summary).FontSize(t.XS).TextColor(t.InkMuted).MaxLines(2)
		}
	})
}

func (a *App) doneList(c *ui.Context, tasks []*store.Task) {
	t := a.T
	ui.Column(c).Padding(t.S2, t.S4).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color).
		Dividers(1, t.LineSoft).Children(func() {
		for _, task := range tasks {
			row := ui.Column(c.Key(task.ID)).Gap(t.S2).Padding(t.S3, 0).Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(task.Title())
			row.Children(func() {
				ui.Row(c).Gap(t.S2).AlignItems(ui.Start).Children(func() {
					uiText(c, keepWords(autospace(task.Title()))).FontSize(t.MD).FontWeight(700).Grow(1).MinWidth(0).MaxLines(2).Balance()
					if task.Attention() == protocol.Failed {
						// The exception, in words in its ink; no capsule.
						uiText(c, a.stateLabel(protocol.Failed)).FontSize(t.XS).FontWeight(700).TextColor(t.Failed.Ink).Shrink(0)
					}
				})
				// The result itself: its first line, and its first machine check.
				rep := task.Report()
				if rep == nil {
					return
				}
				if line := summaryLine(rep.Summary); line != "" {
					uiText(c, line).FontSize(t.XS).LineHeight(1.45).TextColor(t.InkSoft).MaxLines(2).Tooltip(rep.Summary)
				}
				if ev, ok := headlineEvidence(rep.Evidence); ok && task.Attention() != protocol.Failed {
					var draw func(ui.Color) func(*ui.Painter, ui.Rect)
					if ev.Check == "verified" { // D1150
						draw = drawCheck
					}
					a.mark(c.Key("ev"), draw, ev.Label, t.InkMuted)
				}
			})
			a.rowClick(row, task.ID)
		}
	})
}

// partnerDecisionCard is the partner's own ask, of no task: the question,
// its default, and Go / Hold / Reply.
func (a *App) partnerDecisionCard(c *ui.Context, d *store.DecisionState) {
	t := a.T
	if d.Call != nil {
		ui.Column(c).Padding(t.S5, t.S5).Gap(t.S3).Radius(t.RadiusXL).Background(t.NeedsYou.Surface).
			Shadow(0, t.Raised.Y, 0, 0, t.NeedsYou.Ledge).Children(func() { a.callBody(c, d) })
		return
	}
	card := ui.Column(c).Padding(t.S5, t.S5).Gap(t.S3).Radius(t.RadiusXL).Background(t.NeedsYou.Surface).
		Shadow(0, t.Raised.Y, 0, 0, t.NeedsYou.Ledge)
	a.doorCard(c, card, "d:"+d.DecisionID) // D535
	card.Children(func() {
		// D650: a Keep's own ask names the Keep and links to its page (a question stands alone).
		if d.Keep != nil {
			if a.quietButton(c, "keepask:"+d.Keep.ID, d.Keep.Title, d.Keep.Title, true, 1) {
				a.openKeep(d.Keep.ID)
			}
		} else if d.Asker != nil {
			// X1 (D170): the agent's coin and who it is stand where a task's title would.
			a.peerAskerRow(c, d.Asker)
		} else {
			ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
				a.avatar(c, theme.NeedsYou, 28)
				uiText(c, a.S.PersonaName).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
			})
		}
		lines := 4
		if openAsk(d) {
			a.foldNow.id, a.foldNow.f = d.DecisionID, askFold{fold: true} // its Go is never said less than it is
			if a.askAction(d) == "" {
				lines = 0
			}
		}
		a.askWords(c, d, a.questionOf(d), lines)
		a.askFiles(c, d, "conv") // D640 (#254): what came with the question
		a.askWarns(c, d)         // D1292
		a.wroteUnder(c, d)       // D1265
		if d.RoutineID != "" {
			a.routineFacts(c, d.RoutineID, t.NeedsYou.Ink)
		}
		a.whereLines(c, d)
		// D493: the question 16 above the row (the card's gap of 12 and 4 more).
		ui.Column(c).Padding(t.S4-t.S3, 0, 0, 0).Children(func() {
			a.decisionButtons(c, d, decisionStyle{height: 40, quietBg: t.NeedsYou.Surface, under: a.defaultBelow(c, d)})
		})
	})
}
