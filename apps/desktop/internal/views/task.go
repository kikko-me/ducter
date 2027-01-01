package views

import (
	"encoding/json"
	"fmt"
	keycaps "github.com/wey-gu/ducter/apps/desktop/internal/keys"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/wey-gu/ducter/apps/desktop/internal/redact"

	"github.com/wey-gu/ducter/apps/desktop/internal/diff"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// task is an opened task, at conductor depth: one centered column on
// the conversation's measure, read top to bottom (D74). Where it stands in
// words; a pending ask; the outcome, said once, with how it knows and what
// to do next; what it did, its tool calls folded into one line per
// stretch; its changes as a list of files (a file's diff opens in place,
// none by default); then a quiet Details disclosure. The composer to talk
// to the task stays at the bottom, as in the conversation.
func (a *App) task(c *ui.Context) {
	if d := a.deskNow(); d != nil {
		a.deskView(c, d) // D1092, D1154: a task in a group opens in its layout
		return
	}
	task := a.S.Task(a.TaskID)
	if task == nil {
		task = &store.Task{ID: a.TaskID}
	}
	a.listLook(task)
	a.markOpenSeen(task)
	a.taskHeader(c, task)
	a.taskSolo(c, task)
}

// taskSolo is the one-column opened task: On hand's rail | the task | the workbench, as D244
// has laid it out.
func (a *App) taskSolo(c *ui.Context, task *store.Task) {
	// D244: On hand's rail | the task | the workbench (D214), as the
	// window has room; with room for two, the workbench takes the rail's
	// place. Each slides its width in and out.
	w := a.winW
	if w <= 0 {
		w = 1280
	}
	rail, bench, bw := a.taskPanes(w, task)
	// D1026: shown where the window is too narrow for it beside the task: a sheet over it.
	a.sidebarSheet(c, w, !rail && a.oh.sb.shown)
	// D271: the task's own column, for the locator (wide only).
	a.tpage.colW = w
	if rail {
		a.tpage.colW -= a.sideW(w)
	}
	if bench {
		a.tpage.colW -= bw
	}
	ui.Row(c.Key("benchrow")).Grow(1).MinHeight(0).AlignItems(ui.Stretch).Children(func() {
		a.sidebarBeside(c, rail)
		// D290, D343: keyed by the task, so one task to the next changes
		// this column alone (the bar, the rail and the head's place stay):
		// a quick cross-fade in place, no travel; instant under reduced
		// motion.
		still := c.Preferences().ReduceMotion
		stage := ui.Box(c.Key("taskstage")).Grow(1).MinWidth(0).MinHeight(0)
		a.dsk.row = stage.Bounds()
		a.toastsOver(stage) // D527: between On hand's rail and the workbench
		if !still {
			stage.ChildExit(ui.Motion{})
		}
		stage.Children(func() {
			col := ui.Column(c.Key("taskcol:" + task.ID)).Absolute().Fill()
			if !still {
				col.Transition(a.taskSwitch())
			}
			col.Children(func() { a.taskBody(c, task) })
			if a.sbLand().column { // D1154: a task carried here from the sidebar stands beside this one
				a.landMark(c, 1)
			}
			a.carryGhost(c)
		})
		if !bench {
			bw = 0
		}
		a.slide(c, "bench", bw, func(cw float32) { a.workbench(c, task, cw) })
	})
}

// columnBench is the workbench as a sheet over its own column (with several columns it never
// takes the rail's place, and never covers its neighbours).
func (a *App) columnBench(c *ui.Context, task *store.Task, colW float32) {
	t := a.T
	ui.Column(c.Key("colbench:" + task.ID)).Absolute().Fill().Background(t.BgDeep).Children(func() {
		a.workbench(c, task, max(320, colW))
	})
}

// taskHeader is the breadcrumb and the task's title; at its end, what can
// be done to the task itself (pause, drop) as quiet buttons. No chips: the
// state is in words under it, the rest is in Details.
func (a *App) taskHeader(c *ui.Context, task *store.Task) {
	a.placeBar(c, "task", RouteTask, func() {
		a.taskCrumbs(c)
		a.taskTitle(c, task)
	}, func() {
		a.taskActions(c, task)
	})
}

// taskCrumbs is an opened task's way back in the bar: the sidebar's own toggle where it is folded
// (⌃⌘S, D966), 对话, 全部任务. D679: a narrow bar keeps the name: 对话 goes first (⌘1 and the place
// buttons still go there).
func (a *App) taskCrumbs(c *ui.Context) {
	rail := a.sidebarStands()
	if a.deskNow() == nil {
		rail, _, _ = a.taskPanes(a.barW(), a.S.Task(a.TaskID))
	}
	if !rail {
		a.sidebarToggle(c)
	}
	if a.land.task.page { // D1297: opened from the map, one way back, to it
		if a.quietButton(c, "to-map", a.L.T("land.task.back"), "", true, -1) {
			a.landBackTo()
		}
		return
	}
	if !a.compactBar() {
		a.crumb(c, a.L.T("nav.conversation"), RouteConversation)
	}
	a.crumb(c, a.L.T("onhand.all"), RouteOnHand)
}

// taskTitle is the task's name in the bar (D270): the last crumb, at the
// bar's one size in full ink, its full title on hover. No line under it:
// who does it, where it stands and where are said once, in the task's head.
func (a *App) taskTitle(c *ui.Context, task *store.Task) {
	full := task.Title()
	title := shortTitle(full)
	if title == "" {
		title, full = a.L.T("task.unknown"), a.L.T("task.unknown")
	}
	// D813: a subagent's conversation open: the task is a crumb back to it, the subagent the title.
	if j, ok := a.agentJobFor(task); ok {
		a.crumbDo(c, title, func() { a.CloseAgent(task.ID) })
		name := shortTitle(j.Title)
		if name == "" {
			name = a.L.T("bg.untitled.agent")
		}
		a.chromeTitle(c, name).Tooltip(j.Title)
		return
	}
	a.chromeTitle(c, title).Tooltip(full)
}

// taskActions are what the user can do to the task itself while it is
// open: open its working copy (D198, any state) and watch its page (D190);
// Cancel task in the ⋯ at the end (D268). Stop sits by Send while it works;
// Try again for a task that ended sits with its outcome.
func (a *App) taskActions(c *ui.Context, task *store.Task) {
	t := a.T
	// D456: the walk between tasks, only while On hand's rail is not
	// beside (the rail is where it sits); its tooltips name the neighbours.
	// A narrow bar leaves it to ⋯ and the keys (⌘⇧[ ⌘⇧]); D1121: the task's name and the ways of
	// looking come first.
	if rail, _, _ := a.taskPanes(a.barW(), task); !rail && a.barW() >= barNav {
		a.taskNav(c, task.ID)
	}
	// D679: the task's PR (else its branch), opening the working-copy
	// panel (D220), and the one verb its state calls for.
	a.taskInfo(c, task)
	a.taskVerb(c, task)
	a.besideButton(c)
	// D214: the workbench, beside the task (⌥⌘B); D220: the simulators are looked for once.
	if b := a.benchOf(task.ID); b.simsAt.IsZero() {
		a.benchSims(task)
	}
	if a.benchOpenable(task) {
		a.benchToggle(c, task)
	}
	_ = t
	if a.openFailed != "" { // 打开 / Open's places are in ⋯ (openItems)
		c.Toast(a.L.T("task.open.failed", a.openFailed))
		a.openFailed = ""
	}
	switch task.Attention() {
	case protocol.Failed, protocol.Dropped, protocol.Done, protocol.DoneClaimed, protocol.Superseded:
	default:
		a.liveActions(c, task)
	}
	a.moreMenu(c, task)
}

// liveActions are what a task at work shows in the bar: its page in
// Ducter's own browser (D190), the person's apps (D235), Ducter's phone (D217).
func (a *App) liveActions(c *ui.Context, task *store.Task) {
	t := a.T
	// D190: the page it is working on in Ducter's own browser, live.
	if a.watchesBrowser(task) && a.button(c, a.L.T("live.watch.title"), btnText, t.ControlSM, t.Chrome) {
		a.OpenWatch(task.ID)
	}
	// D235: it is using the person's apps: where, and 停下 / Stop.
	a.computerTaskLine(c, task)
	// D238: the person's own phone is said in the task's head (handsetTaskLine), never here (D339).
	// D217: it is using Ducter's phone: watch it, in the workbench's Phone page (D220).
	if dev := a.S.Phoning(task.ID); dev != "" && a.button(c, a.L.T("phoneuse.watch"), btnText, t.ControlSM, t.Chrome) {
		a.benchShow(task, "phone")
	}
}

// moreMenu is the header's quiet ⋯ (D268): Cancel task, while the task can
// still be cancelled. Never by the composer, where a slip would cost the work.
func (a *App) moreMenu(c *ui.Context, task *store.Task) {
	t := a.T
	b := ui.Box(c.Key("more:"+task.ID)).Size(t.ControlSM, t.ControlSM).Radius(a.buttonRadius(t.ControlSM)).Label(a.L.T("task.more")).
		Tooltip(a.L.T("task.more")).Role(ui.RoleButton).Cursor(ui.CursorPointer).Focusable().Shrink(0)
	fg := a.buttonLook(c, b, btnText, t.ControlSM, t.Chrome)
	b.Draw(drawMore(fg))
	a.menuButton(c, b, func(m *ui.Menu) { a.taskMenuItems(c, m, task, nil) })
}

// taskMenuItems are the ⋯'s own: the steps to the task before and after, each naming it (D679);
// 打开 / Open's places (D198); a tab's own items in a layout (D1092); then cancel or end.
func (a *App) taskMenuItems(c *ui.Context, m *ui.Menu, task *store.Task, tab func(m *ui.Menu)) {
	sep := a.walkItems(m, task)
	if a.openableFolder(task) != "" {
		if sep {
			m.Separator()
		}
		sep = a.openItems(m, task) || sep
	}
	// D1099: pin it, and whether it is still going (a tab has its own way out of its group).
	if tab == nil || !store.Ended(task.Attention()) {
		if sep {
			m.Separator()
		}
		a.standItems(c, m, task, tab == nil)
		sep = true
	}
	if sep {
		m.Separator()
	}
	a.workItems(m, task, func() { a.naming, a.nameDraft = task.ID, task.Name() })
	sep = true
	if a.canTerminal(task) && m.Item(a.L.T("term.go")).Chosen() {
		a.terminalAsk = task.ID
	}
	if tab != nil {
		if sep {
			m.Separator()
		}
		tab(m)
		sep = true
	}
	if !dropless(task) {
		if sep {
			m.Separator()
		}
		a.dropItem(c, m, task)
	} else if !sep {
		a.dropItem(c, m, task) // its one quiet, disabled line
	}
}

// nameLine is 重命名 / Rename from the opened task's ⋯ (D1276): the name is typed in one line under the
// task's head, at any width, as 结束任务 asks there. The sidebar's row keeps its own field.
func (a *App) nameLine(c *ui.Context, task *store.Task) {
	if a.naming != task.ID {
		return
	}
	// The field's own edge stands on the title's.
	ui.Column(c.Key("naming")).MaxWidth(420).Margin(0, -a.T.S2).Children(func() {
		a.sbInline(c, "task-naming:"+task.ID, a.L.T("sidebar.task.rename"), &a.nameDraft, shortTitle(task.Name()), func(text string) {
			if text != task.Name() {
				a.renameTask(task.ID, text)
			}
		}, func() { a.naming = "" })
	})
}

// dropless: a finished task with nothing to end: ⋯ has no cancel or end.
func dropless(task *store.Task) bool {
	if endable(task) {
		return false
	}
	switch task.Attention() {
	case protocol.Failed, protocol.Dropped, protocol.Done, protocol.DoneClaimed, protocol.Superseded:
		return true
	}
	return false
}

// barW is the window's width for the bar's choices (1280 before the first frame).
func (a *App) barW() float32 {
	if a.winW > 0 {
		return a.winW
	}
	return 1280
}

// endable (D602): a finished task an open PR still holds on the board:
// 结束任务 / End task lets those PRs go (they stay open on GitHub).
func endable(task *store.Task) bool {
	att := task.Attention()
	return (att == protocol.Done || att == protocol.DoneClaimed) && task.Card != nil && len(store.PRsCarried(task.Card.PRs)) > 0
}

// endAsk is 结束任务's one line under the head (D602): what ending it lets
// go, Not now and End task.
func (a *App) endAsk(c *ui.Context, task *store.Task) {
	if a.ending != task.ID || !endable(task) {
		return
	}
	prs := store.PRsCarried(task.Card.PRs)
	ask := a.L.T("task.end.ask.many", len(prs))
	if len(prs) == 1 {
		ask = a.L.T("task.end.ask", prs[0].PR[strings.LastIndex(prs[0].PR, "#")+1:])
	}
	keep, end := a.confirmLine(c, "end:"+task.ID, ask, a.L.T("task.end.keep"), a.L.T("task.action.end"), task.Title())
	if keep {
		a.ending = ""
	}
	if end {
		a.EndTask(task.ID)
	}
}

// dropItem is Cancel task (不做了) in the ⋯ while the task can still be
// cancelled (D213, D268): it drops the task, undoable from its toast for
// UndoWindow. Past that, the menu says so, greyed.
func (a *App) dropItem(c *ui.Context, m *ui.Menu, task *store.Task) {
	// D602: finished, an open PR still holding it: End task, asked in place.
	if endable(task) {
		if m.Item(a.L.T("task.action.end")).Chosen() {
			a.ending = task.ID
		}
		return
	}
	switch task.Attention() {
	case protocol.Failed, protocol.Dropped, protocol.Done, protocol.DoneClaimed, protocol.Superseded:
		m.Item(a.L.T("task.more")).Disabled(true)
		return
	}
	if m.Item(a.L.T("task.action.drop")).Danger().Chosen() {
		a.DropTask(task.ID)
	}
}

// taskStanding is the head's one quiet meta line: the state in its ink,
// then when it started and who is doing it, in muted words. No links: who
// and why, and switching, live in Details.
func (a *App) taskStanding(c *ui.Context, task *store.Task) {
	t := a.T
	att := task.Attention()
	state := a.tagLabel(att) // D542: D525's native register (进行中, 等待中, 已完成, 没完成)
	tone := stateTone(att)
	if task.Lent() {
		state, tone = a.L.T("term.state"), tagWaiting // D1161: not done
	} else if a.heldStands(task) {
		state, tone = a.L.T("subject.left"), tagPlain // D1164
	} else if a.yourTurn(task) {
		state = a.L.T("task.your.turn")
	} else if a.stopIsYours(task) {
		state, tone = a.tagLabel(protocol.NeedsYou), tagNeeds // D1171: as the bar over its composer says
	} else if a.stoppedWait(task) {
		state = a.L.T("onhand.state.stopped") // D1286
	} else if stillGoing(task) {
		state = a.L.T("going.state") // D1099
	} else if att == protocol.Blocked {
		// D279: a wait of its own says when it comes back.
		if back := a.backWords(a.S.WaiterFor(task.ID)); back != "" {
			state = back
		}
	}
	// D210: while it works, the clock ticks in the foot over the composer;
	// here it says how long it took once finished.
	when := ""
	if finished(task) {
		when = a.taskClock(c, task)
	}
	// One quiet line (D152): where it stands and its one clock, then who does it and where.
	// D542: one wrapping line, as the web's: the state's Tag, its clock, the
	// to-do, who does it (once), where, and 换谁来做.
	ui.Row(c.Key("meta")).Gap(t.S3).AlignItems(ui.Center).Wrap().MinWidth(0).Children(func() {
		a.tag(c, "state", state, tone) // D542: the shared Tag, in its state's ink
		if when != "" {
			uiText(c, when).FontSize(t.SM).TextColor(t.InkMuted).FontFeatures("tnum").MinWidth(0)
		}
		a.todoHead(c, task) // D341: the to-do it is bound to, and its state word
		a.taskWho(c, task)
	})
}

// taskHeadline is the head's one big line, always there: the outcome's
// first sentence once it is finished (outcome says it), else what it is
// doing now in a sentence: why it waits, the latest word it sent, the
// latest thing it said, or its title.
func (a *App) taskHeadline(c *ui.Context, task *store.Task) {
	t := a.T
	line := ""
	switch {
	case task.Browsing() != "":
		line = a.L.T(task.BrowsingKey(), task.Browsing())
	case a.heldFor(task) != "":
		line = a.heldFor(task) // D1229: what it waited for keeps its place while it is stopped
	case task.OwnRun() != "", task.Attention() == protocol.Blocked && !task.Lent() && !a.heldStands(task):
		// D261: what it waits for, always: its waiter, its reason, what it
		// last reported, or that it stopped without saying.
		line = a.storyOf(task).words
	}
	// Else what the task is (D152): the agent's latest words are the
	// transcript's, in its own language, and are never said twice.
	if a.columnsOn { // D1154: the tab says the title
		if line != "" {
			uiText(c.Key("say"), autospace(redact.Text(line))).FontSize(t.PartnerSize).FontWeight(700).LineHeight(leadingFor(line, 1.5)).TextColor(t.Ink).MaxWidth(readMeasure).Selectable()
		}
	} else if line == "" {
		line = shortTitle(task.Title())
	}
	if !a.columnsOn {
		a.heading(c, autospace(redact.Text(line)), t.XXL).LineHeight(1.25).Balance().MaxWidth(headMeasure).Selectable()
	}
	if next := a.taskNext(task); len(next) > 0 {
		ui.Column(c.Key("next")).MaxWidth(headMeasure).Children(func() {
			a.facts(c, t.MD, t.InkSoft, next...)
		})
	}
}

// taskNext is what comes next for a waiting task, in one line (D261): when
// it looks again (or goes on), and, for a wait gone quiet, since when
// nothing has changed. Deterministic: the waiter's own times, never a model.
func (a *App) taskNext(task *store.Task) []string {
	// D279: a wait of its own says when it comes back in the state and the watch card.
	if task.Attention() != protocol.Blocked || a.S.WaiterFor(task.ID) != nil || task.Lent() || a.heldStands(task) {
		return nil
	}
	// D291: each its own fact, never joined by "·".
	var parts []string
	if a.quietWait(task) && task.Card != nil {
		parts = append(parts, a.tp("onhand.wait.since", a.agoLong(task.Card.UpdatedAt)))
	}
	if next, _ := a.waitNext(a.S.WaiterFor(task.ID)); next != "" {
		parts = append(parts, next)
	}
	if a.L.Cased() {
		for i, s := range parts {
			parts[i] = strings.ToUpper(s[:1]) + s[1:]
		}
	}
	return parts
}

// lastSaid is where the work stands in a sentence: the latest progress it
// saved, or the first sentence of the latest thing it said, whichever is newer.
func (a *App) lastSaid(task *store.Task) string {
	for i := len(task.Events) - 1; i >= 0; i-- {
		ev := task.Events[i]
		if ev.Kind == protocol.KindCheckpoint {
			var cp protocol.Checkpoint
			if ev.Decode(&cp) == nil && strings.TrimSpace(cp.Text) != "" {
				return cp.Text
			}
		}
		if ev.Kind != protocol.KindTaskEvent {
			continue
		}
		body, _ := ev.Typed()
		if b, _ := body.(*protocol.TaskEvent); b != nil && b.Role == "assistant" && strings.TrimSpace(b.Text) != "" && b.Tool == nil {
			head, _ := headline(strings.TrimLeft(firstLine(b.Text), "#*>- "))
			return head
		}
	}
	return ""
}

// saidSinceReport reports whether the task wrote words or saved progress
// after its latest report (a working task that has moved on).
func (a *App) saidSinceReport(task *store.Task) bool {
	if task.Attention() != protocol.Working {
		return false
	}
	for i := len(task.Events) - 1; i >= 0; i-- {
		ev := task.Events[i]
		switch ev.Kind {
		case protocol.KindReport:
			return false
		case protocol.KindCheckpoint:
			return true
		case protocol.KindTaskEvent:
			body, _ := ev.Typed()
			if b, _ := body.(*protocol.TaskEvent); b != nil && b.Role == "assistant" && strings.TrimSpace(b.Text) != "" && b.Tool == nil {
				return true
			}
		}
	}
	return false
}

// The measures of the opened task (D78): a headline and a paragraph stay
// near 68 Latin or 36 Chinese characters a line.
const (
	headMeasure = 620
	readMeasure = 640
)

// taskFaceW is the width of an opened task's state face: about the height
// of the meta line and a headline of two lines, so they read as one block.
const taskFaceW = 96

// stateTone is an attention state's Tag tint, in its state's ink (D542).
func stateTone(att protocol.Attention) tagTone {
	switch att {
	case protocol.NeedsYou:
		return tagNeeds
	case protocol.Working, protocol.Queued:
		return tagWorking
	case protocol.Blocked:
		return tagWaiting
	case protocol.Failed:
		return tagFailed
	case protocol.Done, protocol.DoneClaimed:
		return tagOn
	}
	return tagPlain
}

// tagLabel is the opened task's state Tag word (D542), in D525's register.
func (a *App) tagLabel(att protocol.Attention) string {
	if att == protocol.DoneClaimed {
		att = protocol.Done
	}
	return a.L.T("task.tag." + string(att))
}

// taskMarkW is the partner's mark inline before an opened task's title (D542).
const taskMarkW = 28

// taskPresence is the face an opened task shows: done, needs you (also
// for one that didn't work: it frowns and holds up its flag), working,
// napping while it waits, idle otherwise.
func taskPresence(task *store.Task) theme.Presence {
	switch task.Attention() {
	case protocol.Done, protocol.DoneClaimed:
		return theme.Done
	case protocol.NeedsYou, protocol.Failed:
		return theme.NeedsYou
	case protocol.Working:
		return theme.Working
	case protocol.Blocked:
		return theme.Waiting
	}
	return theme.Idle
}

// headline splits a report's summary into its first sentence, said as
// the outcome at 34, and the rest, said under it at the partner's size.
func headline(s string) (head, rest string) {
	s = strings.TrimSpace(s)
	rs := []rune(s)
	for i, r := range rs {
		end := false
		switch r {
		case '。', '！', '？':
			end = true
		case '.', '!', '?':
			end = i+1 == len(rs) || rs[i+1] == ' ' || rs[i+1] == '\n'
		case '\n':
			end = true
		}
		if end {
			head, rest = strings.TrimSpace(string(rs[:i+1])), strings.TrimSpace(string(rs[i+1:]))
			if r == '\n' {
				head = strings.TrimSpace(string(rs[:i]))
			}
			return head, rest
		}
	}
	return s, ""
}

// settledOf is D633's line: the task's latest step is the record of an outside thing ending
// ("#11389 已合并，这件结束。"), so its row and head say that, not an older report.
func settledOf(task *store.Task) string {
	if task == nil || task.Card == nil || task.Card.Latest == nil || task.Card.Latest.Kind != "task_event" {
		return ""
	}
	var te protocol.TaskEvent
	if err := json.Unmarshal(task.Card.Latest.Body, &te); err != nil || te.Role != "system" {
		return ""
	}
	var raw struct {
		Settled *struct {
			Text string `json:"text"`
		} `json:"settled"`
	}
	if err := json.Unmarshal(te.Raw, &raw); err != nil || raw.Settled == nil {
		return ""
	}
	return raw.Settled.Text
}

// outcome is the task's result, said once: its first sentence at 34/800,
// the rest of its report in the partner's size, how it knows on one quiet
// line, what went out. What to do next stands under its status (nextActs),
// and so does why one couldn't start (D549, taskpage.go).
func (a *App) outcome(c *ui.Context, task *store.Task) {
	t := a.T
	rep := task.Report()
	// D633: the last word may be the outside thing ending; the head says that, not the report
	// written while it still waited.
	text := ""
	if rep != nil {
		text = rep.Summary
	}
	if s := settledOf(task); s != "" {
		text = s
	}
	ui.Column(c.Key("outcome")).Gap(t.S3).Selectable().CopyData(autospaceCopy).Children(func() {
		// D677 (lead review): the head is the task's own title; the outcome is one line under it,
		// and its paragraph only when no result card in the transcript says it already.
		if !a.columnsOn { // D1154: the tab says it
			a.heading(c, autospace(task.Title()), t.Title).LineHeight(1.18).Balance().MaxWidth(headMeasure)
		}
		if text != "" {
			head, rest := headline(redact.Text(text))
			uiText(c.Key("outcome-line"), autospace(head)).FontSize(t.PartnerSize).FontWeight(700).LineHeight(leadingFor(head, 1.5)).TextColor(t.Ink).MaxWidth(readMeasure)
			if rest != "" && !a.outcomeSaidBefore(task) {
				uiText(c, autospace(rest)).FontSize(t.PartnerSize).LineHeight(leadingFor(rest, 1.65)).TextColor(t.InkSoft).MaxWidth(readMeasure)
			}
		}
		// D206: what it showed: its pictures and files, under the outcome.
		if rep != nil && len(rep.Media) > 0 {
			a.messageMedia(c, "outcome", rep.Media, nil, false, "task:"+task.ID)
		}
		evs := task.Evidence
		if rep != nil && len(rep.Evidence) > 0 {
			evs = rep.Evidence
		}
		if evs = outcomeProof(task, evs); len(evs) > 0 {
			a.proofLine(c, task, evs, false)
		}
		a.sentLine(c, task)
		a.lookLine(c, "outcome:"+task.ID, reportLookLeft(task)) // D437
		a.docLine(c, "outcome:"+task.ID, reportDocLeft(task))   // D439
	})
}

// nextActs is what to do about a finished task, the one place for it on an opened task: under its status,
// on the page's own left edge (the web's .btns). Its result's steps (Merge, Open draft PR, See PR), or for one
// that didn't work, tell it what to do instead (the primary opens the task's composer, D76) or try again.
// One they stopped has its Continue first in the same row (D1229).
func (a *App) nextActs(c *ui.Context, task *store.Task) {
	t := a.T
	if !finished(task) || task.Cant() != nil && task.Attention() == protocol.Failed {
		return
	}
	if task.Attention() != protocol.Failed {
		if offersResult(task) || mergedSays(task) != nil {
			ui.Column(c.Key("next-acts")).Gap(t.S3).MinWidth(0).Padding(t.S2, 0, 0, 0).Children(func() { a.resultActions(c, task, a.heldBeside(task)) })
		}
		return
	}
	if a.heldBeside(task) {
		return // beside its Continue (heldBlock)
	}
	ui.Row(c.Key("failed-acts")).Gap(t.S3).Wrap().AlignItems(ui.Center).Padding(t.S2, 0, 0, 0).Children(func() {
		if a.buttonFor(c, a.L.T("task.action.tell"), task.Title(), btnPrimary, t.ControlMD, t.Bg) {
			a.focusComposer = true
		}
		if a.buttonFor(c, a.L.T("task.action.retry"), task.Title(), btnSecondary, t.ControlMD, t.Bg) {
			a.TaskAction(task.ID, "reopen")
		}
	})
}

// cantStart (D395, D415, D472): a task that couldn't start where it was to
// work says why in plain words (never a bare path), what is known, and the
// fix that is really the fix as the primary (cant.go); 看看为什么 shows
// what the start said, a few lines, for a reason nobody knows yet.
func (a *App) cantStart(c *ui.Context, task *store.Task, k *protocol.CantStart) {
	t := a.T
	uiText(c.Key("cant-line"), noOrphan(a.cantLine(k))).FontSize(t.MD).LineHeight(1.5).TextColor(t.Ink).MaxWidth(readMeasure)
	// D415: the agent's own words, then what the fix does, muted under the reason.
	if d := cantDetail(k); d != "" {
		uiText(c.Key("cant-detail"), d).FontSize(t.SM).LineHeight(1.5).TextColor(t.InkMuted).MaxWidth(readMeasure)
	}
	if hint := a.cantHint(k); hint != "" {
		uiText(c.Key("cant-hint"), hint).FontSize(t.SM).LineHeight(1.5).TextColor(t.InkMuted).MaxWidth(readMeasure)
	}
	open := a.cantOpen[task.ID]
	ui.Row(c.Key("cant-btns")).Gap(t.S3).Wrap().AlignItems(ui.Center).Padding(t.S2, 0, 0, 0).Children(func() {
		for _, f := range a.cantFixes(k) {
			label := f.label
			if f.act == "why" && open {
				label = a.L.T("cant.why.close")
			}
			if a.buttonFor(c.Key("cant-fix:"+f.act), label, task.Title(), f.kind, t.ControlMD, t.Bg) {
				a.doCantFix(task.ID, k, f)
			}
		}
	})
	if more := cantMore(k); open && more != "" {
		ui.Column(c.Key("cant-more")).Padding(t.S2+2, t.S3, t.S2+2, t.S3).Radius(t.RadiusSM).Background(t.Sunken).MaxWidth(readMeasure).Children(func() {
			uiText(c, more).Font(t.Mono).Selectable().FontSize(t.SM).LineHeight(1.5).TextColor(t.InkSoft)
		})
	}
}

// decisionAnswered is an ask already answered: one quiet line.
func (a *App) decisionAnswered(c *ui.Context, d *store.DecisionState) {
	t := a.T
	msg := a.answeredWords(d)
	ui.Row(c.Key("answered")).Gap(t.S2).AlignItems(ui.Center).Children(func() {
		a.glyph(c, 16, drawCheck(t.InkMuted))
		// D291: what was answered, then its time as its own muted element.
		uiText(c, strings.TrimRight(msg, "：: ")).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft).Shrink(0)
		uiText(c, d.AnsweredAt.Local().Format("15:04")).FontSize(t.SM).TextColor(t.InkMuted).FontFeatures("tnum").Shrink(0)
		uiText(c, a.questionOf(d)).FontSize(t.SM).TextColor(t.InkMuted).SingleLine().Grow(1).MinWidth(0)
	})
}

// sectionTitle heads a section of the opened task.
func (a *App) sectionTitle(c *ui.Context, text string) ui.Element {
	return a.heading(c, text, a.T.LG) // one step above the body's 15, not a jump
}

// ---------- what it did (tasksteps.go) ----------

func (a *App) reportLabel(task *store.Task, r *protocol.Report) string {
	key := "task.report"
	switch r.State {
	case "needs_input":
		key = "task.report.needs_input"
	case "done":
		key = "task.report.done"
	case "blocked":
		key = "task.report.blocked"
	case "failed":
		key = "task.report.failed"
	}
	return a.L.T(key, a.taskName(task))
}

// taskComposer is the box to talk to the task directly, at the bottom of
// the window on the conversation's measure.
func (a *App) taskComposer(c *ui.Context, task *store.Task) {
	t := a.T
	// D493: what sits over the task's composer shares its measure and edges.
	// D521: its agent's background work first, furthest from the words.
	if task.Card != nil && task.Card.Background != nil && len(task.Card.Background.Jobs) > 0 {
		a.aboveComposerAt(c, readMeasure, func() { a.bgTray(c, task) })
	}
	if a.held != nil && a.held.taskID == task.ID {
		a.aboveComposerAt(c, readMeasure, func() { a.heldLine(c) })
	}
	if task.Attention() == protocol.Dropped {
		// D1292: put down, it asks nothing here either; the bar below says so, with the way back.
	} else if d := a.S.PendingDecision(task.ID); d != nil && d.Resolved == nil && d.Pending == "" {
		var extra float32
		if task.Card != nil && task.Card.Background != nil && len(task.Card.Background.Jobs) > 0 {
			extra = 120
		}
		a.aboveComposerAt(c, readMeasure, func() { a.decisionCardBox(c, d, task.ID, a.dockedAskMaxH(extra)) })
	} else {
		// D1221: the words this task wrote for an Auto wait for a Go: asked here too, where they came from.
		for _, d := range a.S.OpenDecisions() {
			if d.Keep != nil && d.Keep.Words != nil && d.Keep.Words.Task == task.ID {
				a.aboveComposerAt(c, readMeasure, func() { a.decisionCardBox(c, d, "", a.dockedAskMaxH(0)) })
				break
			}
		}
	}
	if task.Attention() == protocol.Dropped {
		a.droppedBar(c, task) // D1092 (4)
		return
	}
	if a.terminalShown(task) {
		a.terminalBar(c, task) // D1161
		return
	}
	if a.stoppedWait(task) && a.S.PendingDecision(task.ID) == nil {
		a.stoppedBar(c, task) // D1171
	}
	draft := a.taskDrafts[task.ID]
	tray := "task:" + task.ID
	// D268, D325, D530: while it works, Return steers it (read at its next
	// step); ⌥↩, or the send's own menu (right-click), holds it for after
	// this turn; an agent that can't steer holds it either way and says so.
	// Stop sits by Send, one family of clay buttons. Held words are chips over
	// the composer.
	working := task.Attention() == protocol.Working && task.OwnRun() == ""
	agent := task.Harness()
	agentWord := harnessName(agent)
	if task.Card != nil && task.Card.HarnessName != "" {
		agentWord = task.Card.HarnessName // issue #343: an ACP agent plugin's own name
	}
	// issue #343: an ACP plugin agent's session can't take words mid-turn (canSteer false).
	steers := protocol.HarnessSteers(agent) && !(task.Card != nil && task.Card.Acp != nil)
	place := a.L.T("composer.task")
	if agent != "" {
		place = a.L.T("composer.task.agent", agentWord) // D677: who reads it
	}
	about := a.pieces.about[task.ID]
	switch {
	case about.id != "" && a.composerNarrow():
		place = a.L.T("piece.place.short")
	case about.id != "":
		place = a.L.T("piece.place", about.name)
	case a.composerNarrow() && agent != "":
		// A narrow column keeps the short "Tell {agent}…": a text area's placeholder wraps
		// but never sizes the box, so a long one would be cut in half.
	case working && steers:
		place = a.L.T("composer.steer.place")
	case working:
		place = a.L.T("composer.nosteer.place", agentWord)
	}
	mode := func(queue bool) string {
		switch {
		case !working:
			return ""
		case queue:
			return "queue"
		}
		return "steer"
	}
	padX := t.S5
	if a.columnsOn {
		padX = t.S4
	}
	// D929: the row under the words is measured first, so it stands on one
	// line and gives way in one order (cmpFit): the hints, the ring's word, the agent, the
	// effort's word; the model's name last.
	// The hint shows only while the box has the keyboard (calm at rest), and
	// only where it fits beside what the row already holds: it never makes
	// the row give anything up, so nothing moves when the box takes focus.
	hints := strings.TrimSpace(draft) == "" && !a.composerNarrow() && !warmOf(task, meterOfTask(task)) && a.ctune.focused == task.ID
	a.ctune.fit = 0
	if w := a.tpage.colW; w > 0 {
		rowW := min(w-2*padX, readMeasure) - 2*t.S2
		a.ctune.fit = a.cmpFit(c, task, rowW, false, working)
		if hints && a.cmpFit(c, task, rowW, true, working) > a.ctune.fit {
			hints = false
		}
	}
	defer func() { a.ctune.fit = 0 }()
	ui.Row(c).Justify(ui.Center).Padding(t.S2, padX, t.S4, padX).Children(func() {
		ui.Column(c).Grow(1).MaxWidth(readMeasure).MinWidth(0).Gap(t.S1).Children(func() {
			a.heldChips(c, task, working, steers)
			var over bool
			var box ui.Element
			ui.Row(c).MinWidth(0).Children(func() {
				box = a.composerBox(c, composerOpts{
					key: "taskcomposer:" + task.ID, draft: &draft, placeholder: place, label: a.L.T("composer.task"), lines: 6, focus: a.focusComposer && task.ID == a.TaskID,
					mentions: &mentionPlace{where: task.ID, task: true, harness: task.Harness(), device: placeDevice(task.Place().Device)}, // D534, #295
					onDraft:  func(text string) { a.taskDrafts[task.ID] = text },
					tray:     tray,                                                   // #68
					box:      func(box ui.Element) { over = a.takeDrops(box, tray) }, // D206
					before: func() {
						if over {
							a.dropHint(c)
						}
						a.aboutChip(c, task)
						a.taskPointChips(c, task.ID) // D706, #294: the pins pointed at in its pages
						a.taskLineChips(c, task)     // D1160: the lines quoted from its files
						a.picTray(c, tray)
					},
					lead: a.attachLead(c, tray),
					tools: func() {
						// D542: the model and effort, and the context ring (D288), in
						// the composer's own row before Stop and Send: no row under it.
						a.composerTune(c, task)
						a.contextRing(c, task)
					},
					// D547: Stop by Send at the row's end, kept apart from it; the words their own line.
					end: func() {
						// D677: how the box is steered, while it is empty: / and ⌘L in drawn caps.
						// They give way first: to a narrow column and to the warm ring's offer.
						if hints && !a.composerNarrow() {
							a.composerHints(c)
						}
						// D1229: one resting on its own wait too: what it waits for would start it again.
						if a.pausable(task) && a.roundButtonTip(c, a.L.T("task.action.pause"), a.L.T("task.action.pause")+" ("+keycaps.Hint("⌘.")+")", btnSecondary, drawStop) {
							a.TaskAction(task.ID, "interrupt")
						}
					},
					tiered: true,
					tight:  a.composerNarrow(),
					keys: func(k ui.TextKey) bool {
						if a.pictureKeys(tray, k) {
							return true
						}
						if k.Key == ui.KeyEnter && k.Mods == ui.Alt {
							if a.SendToTaskMode(task.ID, k.Text(), mode(true)) {
								k.SetText("")
								a.taskDrafts[task.ID] = ""
							}
							return true
						}
						return false
					},
					canSend: ptrBool(strings.TrimSpace(draft) != "" || len(a.med().trays[tray]) > 0 || len(a.taskPoints[task.ID]) > 0 || len(a.lines.by[task.ID]) > 0),
					sendMenu: func(m *ui.Menu) {
						if !working || !steers {
							return
						}
						if m.Item(a.L.T("send.steer")).Shortcut(0, ui.KeyEnter).Chosen() && a.SendToTaskMode(task.ID, draft, "steer") {
							draft, a.taskDrafts[task.ID] = "", ""
						}
						if m.Item(a.L.T("send.after")).Shortcut(ui.Alt, ui.KeyEnter).Chosen() && a.SendToTaskMode(task.ID, draft, "queue") {
							draft, a.taskDrafts[task.ID] = "", ""
						}
					},
					onSend: func(text string) bool {
						if !a.SendToTaskMode(task.ID, text, mode(false)) {
							return false
						}
						// D207: the key runs after this frame's draft was stored; empty the
						// stored one too, or the next frame puts the sent words back.
						a.taskDrafts[task.ID] = ""
						return true
					},
				})
				if a.focusComposer && task.ID == a.TaskID {
					a.focusComposer = false
				}
			})
			// D542: no row under the box, at rest or on focus (a row that came
			// with the focus moved the box under the pointer): Return's two ways
			// are in the words' place and the send's own menu; an agent that
			// can't steer says so in the words' place and over its held words.
			// D685: typing into a column gives it the keyboard (its head rises).
			if box.FocusWithin() && a.TaskID != task.ID {
				a.deskTab(task.ID)
			}
			switch focused := box.FocusWithin(); {
			case focused && a.ctune.focused != task.ID:
				a.ctune.focused = task.ID
				c.Invalidate() // the hint comes with the keyboard
			case !focused && a.ctune.focused == task.ID:
				a.ctune.focused = ""
				c.Invalidate()
			}
		})
	})
	a.taskDrafts[task.ID] = draft
}

// sentBubble is what the user said straight into the task, with how it
// was delivered: steered into this turn, as the next turn, or queued.
func (a *App) sentBubble(c *ui.Context, text string, lines []protocol.SentLine, sd *store.Send, queued bool, media ...protocol.MediaRef) {
	t := a.T
	note, tip, failed, waiting := "", "", false, false
	queued = queued && sd != nil && sd.Delivered == "queued" && sd.Failed == ""
	if sd != nil {
		switch {
		case sd.Failed != "":
			note, failed = a.L.T("delivery.failed", a.refusalLine(sd.Why, sd.Failed)), true
		case sd.Delivered == "queued" && queued:
			// D207: said only while it waits its turn (D210: 排队中, and
			// when it will see it); steered in or started at once, the
			// foot shows it at work.
			note, tip = a.L.T("delivery.queued.tag"), a.L.T("delivery.queued") // D291: the tag, why on hover
		case sd.Delivered != "":
		case sd.Seq == 0 && a.Now().Sub(sd.At) < 4*time.Second:
			// No ack yet. A server without "sent" acks never says; after a
			// few seconds the label just goes.
			note, waiting = a.L.T("delivery.sending"), true
			c.After(4*time.Second - a.Now().Sub(sd.At))
		}
	}
	if len(media) == 0 && sd != nil {
		media = sd.Media
	}
	ui.Column(c).Gap(t.S1).AlignItems(ui.End).Children(func() {
		if len(media) > 0 {
			key := "s"
			if sd != nil {
				key += sd.ClientID
			}
			a.messageMedia(c, key, media, nil, true, "task:"+a.TaskID)
		}
		if text == "" && len(lines) == 0 {
			goto note
		}
		if said, refs := splitRefs(text); len(refs) > 0 || len(lines) > 0 || said != text {
			// D534: the person's words with their @ chips; what Ducter put after them for the agent is never shown.
			// D1160: the lines they quoted are chips under the words.
			r := t.BubbleRadius
			b := ui.Column(c.Key("refs")).Background(t.UserBubble).Padding(9, t.S3).Radius(r[0]*0.8, r[1]*0.8, r[2], r[3]*0.8).MaxWidthPercent(80)
			if waiting {
				b.Opacity(0.7)
			}
			b.Gap(t.S1).Children(func() {
				if strings.TrimSpace(said) != "" && !a.wordsWithRefs(c, "w", said, refs, t.OnUserBubble, taskProse) {
					uiText(c, autospace(said)).FontSize(taskProse).LineHeight(leadingFor(said, 1.5)).TextColor(t.OnUserBubble).Selectable()
				}
				a.sentLines(c, "sent-lines", lines)
			})
			goto note
		}
		{
			r := t.BubbleRadius
			b := uiText(c, autospace(text)).FontSize(taskProse).LineHeight(leadingFor(text, 1.5)).TextColor(t.OnUserBubble).Background(t.UserBubble).
				Padding(9, t.S3).Radius(r[0]*0.8, r[1]*0.8, r[2], r[3]*0.8).MaxWidthPercent(80).Selectable()
			switch {
			case queued:
				// D268: waiting its turn: a dashed outline, no fill, muted words.
				b.Background(ui.Transparent).Border(1.5, t.Line2).BorderStyle(ui.BorderDashed).TextColor(t.InkMuted)
			case waiting:
				b.Opacity(0.7)
			}
		}
	note:
		if note == "" {
			return
		}
		ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			col := t.InkMuted
			if failed {
				col = t.Failed.Ink
			} else if !waiting {
				ui.Box(c).Size(16, 16).Draw(drawCheck(t.InkMuted))
			}
			nt := uiText(c, note).FontSize(t.XS).FontWeight(700).TextColor(col)
			if tip != "" {
				nt.Tooltip(tip)
			}
		})
		if failed && sd.Why != nil { // D1159: what can be done about it
			a.ways(c, "send:"+sd.ClientID, a.TaskID, sd.Why)
		}
	})
}

// isLink reports whether an evidence ref opens somewhere.
func isLink(ref string) bool {
	return strings.HasPrefix(ref, "http://") || strings.HasPrefix(ref, "https://") || strings.HasPrefix(ref, "file:") || strings.HasPrefix(ref, "/")
}

// toolName is a tool's name for people: an MCP tool loses its
// mcp__server__ prefix.
func toolName(name string) string {
	if strings.HasPrefix(name, "mcp__") {
		if i := strings.LastIndex(name, "__"); i > 4 {
			return name[i+2:]
		}
	}
	return name
}

// toolWords is what a tool call did, without the tool's name when its
// input says it (a command, a path).
func toolWords(tool *protocol.ToolCall) string {
	s := toolSummary(tool)
	if i := strings.Index(s, "  "); i >= 0 {
		return s[i+2:]
	}
	return s
}

func toolSummary(tool *protocol.ToolCall) string {
	s := toolName(tool.Name)
	if len(tool.Input) == 0 {
		return s
	}
	var in map[string]any
	if json.Unmarshal(tool.Input, &in) == nil {
		for _, k := range []string{"command", "cmd", "code", "file_path", "path", "pattern", "url", "query"} {
			if v, ok := in[k].(string); ok && v != "" {
				return s + "  " + firstLine(v)
			}
		}
	}
	var str string
	if json.Unmarshal(tool.Input, &str) == nil {
		return s + "  " + firstLine(str)
	}
	return s + "  " + firstLine(string(tool.Input))
}

func firstLine(s string) string {
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		s = s[:i] + " …"
	}
	if len(s) > 120 {
		s = s[:120] + "…"
	}
	return s
}

// ---------- changes (diff) ----------

// diffPane is a task's worktree diff, read in the background.
type diffPane struct {
	loading, again bool
	err            string
	files          []diffFile
	at             time.Time
	worktree       string
}

type diffFile struct {
	name           string
	added, deleted int
	state          *editor.DiffState
	binary         bool
}

// refreshDiff reads the open task's worktree diff again, unless a read is
// running (then once more after it).
func (a *App) refreshDiff(id string) {
	task := a.S.Task(id)
	if task == nil {
		return
	}
	p := task.Place()
	if p.Kind == "folder" {
		a.askFolder(id)
		return
	}
	// A remote Ducter's worktree path is on the server: never run git on that
	// path here (it may name some other repo on this Mac, chosen by a model).
	if p.Kind != "repo" || p.Worktree == "" || !a.onThisMachine() {
		return
	}
	// D415: its worktree is still being made: nothing to read yet, and a git
	// there now would race the one making it (hel, 2026-11-20: index.lock).
	if task.Residency() == protocol.Provisioning {
		return
	}
	pane := a.diffs[id]
	if pane == nil {
		pane = &diffPane{}
		a.diffs[id] = pane
	}
	if pane.loading {
		pane.again = true
		return
	}
	pane.loading, pane.worktree = true, p.Worktree
	work := func() (diff.Result, error) { return diff.Worktree(p.Worktree, p.BaseBranch) }
	done := func(r diff.Result, err error) {
		pane.loading = false
		pane.at = a.Now()
		if err != nil {
			pane.err = err.Error()
		} else {
			pane.err = ""
			pane.files = parseFiles(r.Patch)
		}
		if pane.again {
			pane.again = false
			a.refreshDiff(id)
		}
	}
	if a.Win == nil {
		done(work())
		return
	}
	go func() {
		r, err := work()
		a.Win.Update(func() { done(r, err) })
	}()
}

func parseFiles(patch string) []diffFile {
	fps, err := editor.ParsePatch(patch)
	if err != nil {
		return nil
	}
	var out []diffFile
	for _, fp := range fps {
		name := fp.NewName
		if name == "" {
			name = fp.OldName
		}
		f := diffFile{name: name, binary: fp.Binary}
		for _, h := range fp.Hunks {
			for _, l := range h.Lines {
				if l == "" {
					continue
				}
				switch l[0] {
				case '+':
					f.added++
				case '-':
					f.deleted++
				}
			}
		}
		if !fp.Binary {
			d := &editor.DiffState{Layout: editor.DiffUnified, FitContent: true, NoScrollbars: true}
			d.SetPatch(fp)
			f.state = d
		}
		out = append(out, f)
	}
	return out
}

// changes is the task's changes as a list of files, each with what it
// added and removed; a file opens its diff in place, full width. No diff
// shows by default (D74), and a task that works in no repo has no section.
func (a *App) changes(c *ui.Context, task *store.Task) {
	t := a.T
	p := task.Place()
	if p.Kind == "folder" {
		a.folderChanges(c, task) // D142: a folder that isn't a repo
		return
	}
	if p.Kind != "repo" || p.Worktree == "" {
		return
	}
	pane := a.diffs[task.ID]
	// Nothing changed yet (or a task that changes no code, D127): no section,
	// no "no changes" and no Refresh to push. Core's count (D128) shows the
	// header before the files are read.
	counted := taskChanges(task)
	if (pane == nil || len(pane.files) == 0) && (counted == nil || pane == nil || !pane.loading) {
		return
	}
	ui.Column(c.Key("changes")).Gap(t.S3).Children(func() {
		// 改动 · 3 个文件 +42 −7 (D128): the files read here, else core's count.
		ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			a.sectionTitle(c, a.L.T("task.side.changes"))
			files, added, deleted := 0, 0, 0
			if pane != nil && len(pane.files) > 0 {
				files = len(pane.files)
				for _, f := range pane.files {
					added += f.added
					deleted += f.deleted
				}
			} else if counted != nil {
				files, added, deleted = counted.Files, counted.Adds, counted.Dels
			}
			if files > 0 {
				uiText(c, a.filesLabel(files)).FontSize(t.SM).TextColor(t.InkMuted).FontFeatures("tnum")
				uiText(c, fmt.Sprintf("+%d", added)).Font(t.Mono).FontSize(t.MonoSM).TextColor(t.Done.Ink).Margin(0, 0, 0, t.S1)
				uiText(c, fmt.Sprintf("−%d", deleted)).Font(t.Mono).FontSize(t.MonoSM).TextColor(t.Failed.Ink)
			}
			ui.Spacer(c)
			if pane != nil && pane.loading {
				ui.Spinner(c).Size(16, 16)
			}
			if pane != nil && a.button(c, a.L.T("task.changes.refresh"), btnText, t.ControlSM, t.Bg) {
				a.refreshDiff(task.ID)
			}
		})
		switch {
		case pane == nil || (pane.loading && pane.files == nil):
			uiText(c, a.L.T("task.loading")).FontSize(t.SM).TextColor(t.InkMuted)
		case pane.err != "":
			uiText(c, a.L.T("task.changes.error", pane.err)).FontSize(t.SM).TextColor(t.InkMuted)
		case len(pane.files) == 0:
			uiText(c, a.L.T("task.changes.none")).FontSize(t.SM).TextColor(t.InkMuted)
		default:
			ui.Column(c).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color).Clip().
				Dividers(1, t.LineSoft).Children(func() {
				for i := range pane.files {
					a.fileRow(c.Key(pane.files[i].name), task, &pane.files[i])
				}
			})
		}
	})
}

// fileRow is one changed file: its path, +added −deleted, and its diff
// under it once opened.
func (a *App) fileRow(c *ui.Context, task *store.Task, f *diffFile) {
	t := a.T
	key := "file:" + task.ID + ":" + f.name
	open := a.open[key]
	ui.Column(c).Children(func() {
		row := ui.Row(c).Gap(t.S3).Padding(t.S3, t.S4).AlignItems(ui.Center).Cursor(ui.CursorPointer).Role(ui.RoleButton).
			Label(f.name).Focusable()
		a.rowHover(c, row, groundNeutral().in(t.S3, t.S4), open)
		row.Children(func() {
			a.glyph(c, 12, drawChevron(t.InkMuted, open))
			uiText(c, f.name).Font(t.Mono).FontSize(t.MonoSM).Grow(1).MinWidth(0).SingleLine().AccessHidden(true)
			uiText(c, fmt.Sprintf("+%d", f.added)).Font(t.Mono).FontSize(t.MonoSM).TextColor(t.Done.Ink)
			uiText(c, fmt.Sprintf("−%d", f.deleted)).Font(t.Mono).FontSize(t.MonoSM).TextColor(t.Failed.Ink)
		})
		if row.Clicked() {
			a.open[key] = !open
		}
		if open && f.state != nil {
			ui.Column(c).BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft).Children(func() {
				editor.DiffView(c, f.state).FillWidth()
			})
		}
	})
}

// aboutTokens is a rough token count in the reader's own units, one token as one
// word: "4.5 万字",
// "120 万字" in Chinese; "45k", "1.2M" in English. Rough on purpose: the
// sentence says "about".
func (a *App) aboutTokens(n int64) string {
	trim := func(f float64) string { return strings.TrimSuffix(fmt.Sprintf("%.1f", f), ".0") }
	// Each table's own units: Chinese counts in 万 and 亿, English in k and M.
	return i18n.Pick(a.L, map[string]func() string{
		"zh": func() string {
			switch {
			case n >= 100_000_000:
				return trim(float64(n)/1e8) + " 亿字"
			case n >= 1_000_000:
				return fmt.Sprintf("%.0f 万字", float64(n)/1e4)
			case n >= 10_000:
				return trim(float64(n)/1e4) + " 万字"
			}
			return fmt.Sprint(n) + " 字"
		},
		"en": func() string {
			switch {
			case n >= 1_000_000:
				return trim(float64(n)/1e6) + "M"
			case n >= 10_000:
				return fmt.Sprintf("%.0fk", float64(n)/1e3)
			case n >= 1000:
				return trim(float64(n)/1e3) + "k"
			}
			return fmt.Sprint(n)
		},
	})()
}

// filesLabel counts changed files: "2 files", "1 file".
func (a *App) filesLabel(n int) string {
	if n == 1 {
		return a.L.T("task.files.one")
	}
	return a.L.T("task.files", n)
}
