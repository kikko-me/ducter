package views

// On hand as a workspace (D216): one list, the same rows as the phone and
// the web (apps/web/src/onhand.tsx). A row says what the task is on now in
// words (its latest step, what it waits for, its question, its result), and
// on a repo task its branch, +/−, and a draft PR or a merge. Find shows from
// ten tasks, By project from two projects; j/k walk the list and Enter
// opens; ⌘O opens the switcher.

import (
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// findFrom is how many tasks it takes before Find shows; projectsFrom how
// many projects before By project is offered (the web's FIND_FROM, PROJECTS_FROM).
const (
	findFrom     = 10
	projectsFrom = 2
	// onHandMeasure is On hand's one reading column (D270).
	onHandMeasure = 760
	// rowH is every task row's height, so the list reads as an even rhythm.
	rowH = 58
)

type onHandState struct {
	// D1234: what was at work in 进行中 since the page was opened, and the rounds drawn as their Auto's row
	// this frame (the Auto each opens).
	wayKept map[string]bool
	autoOf  map[string]string
	keep    keepState     // D511: the Keep whose page is open (keeps.go)
	focus   string        // the row the keys are on
	find    string        // Find's words
	past    findPastState // what Find asked about past tasks (D1099)
	order   []string      // the rows as drawn, for the keys
	// The switcher (⌘O).
	sw      bool
	swQuery string
	swAt    int
	steps   map[int64][]Block // a latest step's blocks, by seq
	// D498: a task's steps in sentences (cached until a new step lands), and
	// when each task's newest step was first drawn here (its pebble's beat).
	said  map[string]saidMemo
	beats map[string]beatMark
	// D244: "rail" while the sidebar draws (the board's Find is not its), else "".
	room string
	// D261: the strip's filter (0: none; 1–4: needs you, working,
	// waiting, done today), the lens drawn this frame, whether rows name
	// their project (all, with two groups or more), and whether the quiet
	// waits are unfolded.
	filter   int
	lens     string
	showProj bool
	quietOn  bool
	longOn   bool // the rest of what has waited two days or more
	wayOn    bool // D1122: 进行中 past eight is open
	// D467: whether yesterday's results are unfolded (this session), and
	// whether a to-do source's whole sort is open behind its summary.
	earlierOn, srcAll bool
	// D1257: the groups whose folded checks are open (this session).
	groupChecks map[string]bool
	// D467 round 2: what stands in the brief with its fix (never also a card).
	briefed map[string]bool
	// D287: the list's width this frame (the cards' room), and the new
	// results whose card has had its little moment.
	listW float32
	// rowFirst: the row being drawn is its sheet's first (D471).
	rowFirst bool
	// heading: the words the rows being drawn stand under, never said again on them (D1152).
	heading string
	// needsSheet: the sheet being drawn stands on the needs-you ledge, so its
	// rows' hover warms within that tint (D529).
	needsSheet bool
	// walked is the focus the keys last moved to (D471: the peek follows it,
	// never a focus kept from a task opened before).
	walked  string
	cheered map[string]bool
	// D315: the computer most of the board's tasks run on; a card names
	// its computer only when it is another.
	usual string
	// D1152: the project most of its tasks are in ("" when none is): it goes unsaid too.
	usualProj string
	cause     string // the shared wait the rows being drawn stand under (D1280)
	// D360: the group being renamed in place, and its draft name; the
	// selection's name for a new group (bulk 放进一个分组).
	groupRename, groupDraft string
	// D654 (private research, 2026-11-27 §3.2): the project being renamed in place, its
	// draft, and 来自 / From's filter (a source, never a lens).
	projRename, projDraft, source string
	projDone                      map[string]bool // by project: the projects whose finished ones are open (D1154)
	// A drag on a project row keeps the person's order (the Mac and the wide web).
	projDrag           bool
	projFrom, projOver string
	// D662: 列表 / List (onhandtable.go).
	tbl tableState
	// D966: the sidebar (sidebar.go).
	sb sidebarState

	// autosPaused (D1153): the Auto page's paused ones are unfolded.
	autosPaused bool
	// askOpen is the question of no task that stands whole on All tasks (openAsk).
	askOpen string
}

// latestStep is the task's latest step or words: the newest one this Mac
// holds, else the card's.
func latestStep(task *store.Task) *protocol.LogEvent {
	var held *protocol.LogEvent
	for i := len(task.Events) - 1; i >= 0; i-- {
		e := &task.Events[i]
		if e.Kind != protocol.KindTaskEvent {
			continue
		}
		var b protocol.TaskEvent
		if e.Decode(&b) != nil {
			continue
		}
		if b.Role == "tool" || (b.Role == "assistant" && (strings.TrimSpace(b.Text) != "" || len(b.Thinking) > 0)) {
			held = e
			break
		}
	}
	var card *protocol.LogEvent
	if task.Card != nil {
		card = task.Card.Latest
	}
	if held != nil && (card == nil || held.Seq >= card.Seq) {
		return held
	}
	return card
}

// rowStory is a row's second line: its mark (a step's kind, or ""), the
// words, the code beside them, a tone ("needs", "failed" or ""), and whether
// the words are the task's own raw report (D661: said muted behind 它说).
type rowStory struct {
	mark, words, code, tone string
	said                    bool
}

func (a *App) nowLine(task *store.Task) (rowStory, bool) {
	ev := latestStep(task)
	if ev == nil {
		return rowStory{}, false
	}
	return a.eventStory(task, ev)
}

// eventStory is one step or one thing said, in the row's words (D467: the
// peek's latest steps read the same way).
func (a *App) eventStory(task *store.Task, ev *protocol.LogEvent) (rowStory, bool) {
	if a.oh.steps == nil || len(a.oh.steps) > 2000 {
		a.oh.steps = map[int64][]Block{}
	}
	blocks, ok := a.oh.steps[ev.Seq]
	if !ok {
		blocks = blocksOf(task.Harness(), []protocol.LogEvent{*ev}, true)
		a.oh.steps[ev.Seq] = blocks
	}
	if len(blocks) == 0 {
		return rowStory{}, false
	}
	b := &blocks[len(blocks)-1]
	if b.K == "voice" {
		return rowStory{words: strings.SplitN(b.Text, "\n", 2)[0]}, true
	}
	if b.K != "steps" || len(b.Lines) == 0 {
		return rowStory{}, false
	}
	l := &b.Lines[len(b.Lines)-1]
	if l.K == "looks" {
		return rowStory{mark: "read", words: a.liveWords(blocks)}, true
	}
	w, code := a.rowWords(l.Row)
	mark := "thought"
	if l.Row.Step != nil {
		mark = l.Row.Step.Kind
	}
	if l.Row.Outcome == "error" {
		return rowStory{mark: "error", words: w, code: code, tone: "failed"}, true
	}
	return rowStory{mark: mark, words: w, code: code}, true
}

func (a *App) storyOf(task *store.Task) rowStory {
	att := task.Attention()
	if task.LeftStopped() || att == protocol.Blocked && task.HeldBy() != nil && task.TruthNow().Needs != "stopped" {
		return rowStory{words: a.L.T("subject.left")} // D1164, D1229
	}
	if task.Lent() && att == protocol.Blocked {
		return rowStory{words: a.L.T("term.state")} // D1161
	}
	rep := task.Report()
	// D645 (private research, 2026-11-27 §3.7, B1): no computer could read GitHub for it; after its quiet the
	// row says so, with the fix (install gh there, or read it on the home).
	if c := task.Card; c != nil && c.GitHubBlind != nil && (att == protocol.Blocked || att == protocol.Working || att == protocol.Queued) {
		if since, err := time.Parse(time.RFC3339, c.GitHubBlind.Since); err == nil && time.Since(since) >= 30*time.Minute {
			return rowStory{words: a.L.T("onhand.github.blind", a.pad(c.GitHubBlind.Device), a.pad(c.GitHubBlind.Home))}
		}
	}
	switch att {
	case protocol.NeedsYou:
		// D661 (private research, 2026-11-27 §3.3): the truth's one line of what it waits for is the row's
		// words; a question is never wrapped in 它说.
		if d := a.S.PendingDecision(task.ID); d != nil && d.Stalled != nil && d.Stalled.What != "" {
			return rowStory{words: d.Stalled.What, tone: "needs"} // D1164: the title is beside it
		}
		if line := a.handsetAskLine(a.S.PendingDecision(task.ID)); line != "" {
			return rowStory{words: line, tone: "needs"} // D1187: the same, for a phone to lend
		}
		if s := a.stopSaid(task); s != "" {
			return rowStory{words: s, tone: "needs"}
		}
		if t := task.Truth(); t != nil && strings.TrimSpace(t.WaitsFor) != "" {
			return rowStory{words: t.WaitsFor, tone: "needs"}
		}
		q := ""
		if d := a.S.PendingDecision(task.ID); d != nil {
			q = a.questionOf(d)
		} else if rep != nil && len(rep.Questions) > 0 {
			q = rep.Questions[0].Text
		} else if rep != nil {
			q = rep.Summary
		}
		if q == "" {
			q = a.stateLabel(att)
		}
		return rowStory{words: q, tone: "needs"}
	case protocol.Blocked:
		// D661 turn 2: a stopped task that needs the person says its fact, never a bare question.
		if s := a.stopSaid(task); s != "" {
			return rowStory{words: s, tone: "needs"}
		}
		// D382: a question put off: when it asks again, and what.
		if w, ok := a.laterRow(task); ok {
			return rowStory{words: w}
		}
		// D1280: what is left is theirs, though no question stands.
		if t := task.TruthNow(); t != nil && t.Wait != nil && t.Wait.Yours != "" {
			return rowStory{words: a.L.T("wait.yours", t.Wait.Yours)}
		}
		// D261: a wait always says what it waits for. A waiter names it; else
		// the state's reason; else what the task last reported; else that it
		// stopped without saying (true, and worth a look).
		// D297: whose limit it waits for, in the viewer's own words.
		if w := a.S.WaiterFor(task.ID); w != nil && w.Limit != nil {
			return rowStory{words: a.L.T("limit.line", harnessName(w.Limit.Harness))}
		}
		if w := a.S.WaiterFor(task.ID); w != nil && strings.TrimSpace(w.Reason) != "" {
			return rowStory{words: a.waitSaid(w.Reason, w.Round)}
		}
		if r := a.waitReason(task); r != "" {
			return rowStory{words: r}
		}
		// D656: a wait set while the task was still at work has no reason on its state yet;
		// the message it sent is the fact that says who it waits on.
		if bw := a.S.BridgeWaitFor(task.ID); bw != nil {
			who := bw.To
			if who == "" {
				who = bw.Agent
			}
			return rowStory{words: a.L.T("onhand.wait.agent", who)}
		}
		// D661 (private research, 2026-11-27 §3.3 rule 4): the report's one person-language line; without
		// one, the raw report is shown muted as what it said.
		if g := task.Gist(); g != nil && strings.TrimSpace(g.Text) != "" {
			return rowStory{words: g.Text}
		}
		if rep != nil && strings.TrimSpace(rep.Summary) != "" {
			raw := strings.SplitN(strings.TrimSpace(rep.Summary), "\n", 2)[0]
			return rowStory{words: a.L.T("onhand.said", raw), said: true}
		}
		return rowStory{words: a.unsaidStop(task)}
	case protocol.Working, protocol.Queued:
		if run := task.OwnRun(); run != "" {
			return rowStory{words: run}
		}
		// D498 (D152): this turn's latest line in a sentence, never a bare
		// command; a step that didn't work keeps the quiet ink (it went on).
		if ss := a.saidOf(task, turnStart(task)); len(ss) > 0 {
			s := ss[len(ss)-1]
			mark := s.k
			if s.bad {
				mark = "error"
			} else if mark == "voice" {
				if silent := a.silentFor(task); silent != "" {
					return rowStory{words: silent} // D1280: its last words are old
				}
				mark = ""
			}
			return rowStory{mark: mark, words: s.words}
		}
		if task.Card != nil && task.Card.TurnAt != "" && len(stepsHeld(task)) > 0 {
			return rowStory{words: a.L.T("onhand.turn.fresh")}
		}
		// D661 (private research, 2026-11-27 §3.3 rule 4): no live step yet; its latest report's one
		// person-language line says where it is.
		if g := task.Gist(); g != nil && strings.TrimSpace(g.Text) != "" {
			return rowStory{words: g.Text}
		}
		// A goal between two steps: what its last try came to.
		if u := task.Card; u != nil && u.Until != nil && u.Until.State == "on" && len(u.Until.Tries) > 0 {
			if s := strings.TrimSpace(u.Until.Tries[len(u.Until.Tries)-1].Summary); s != "" {
				return rowStory{words: s}
			}
		}
		return rowStory{words: a.stateLabel(att)}
	}
	// D472: a task that couldn't start says why in its row too (cant.go).
	if k := task.Cant(); att == protocol.Failed && k != nil {
		return rowStory{words: a.cantClause(k), tone: "failed"}
	}
	// D633: its last word may be the outside thing ending; the row says that.
	if s := settledOf(task); s != "" {
		return rowStory{words: s}
	}
	if rep != nil && att == protocol.Failed && failedReport(task) == "" {
		return rowStory{words: a.stuckFix(task).clause(), tone: "failed"} // what it had reported is not why it failed
	}
	s := rowStory{}
	// D661 (private research, 2026-11-27 §3.3 rule 4): its latest report's one person-language line; without
	// a gist, the raw report is shown muted as what it said.
	if g := task.Gist(); g != nil && strings.TrimSpace(g.Text) != "" {
		s.words = g.Text
	} else if rep != nil {
		if raw := strings.SplitN(strings.TrimSpace(rep.Summary), "\n", 2)[0]; raw != "" {
			s.words = a.L.T("onhand.said", raw)
			s.said = true
		}
	}
	if s.words == "" && stillGoing(task) {
		s.words = a.L.T("going.state") // D1099
	} else if s.words == "" {
		s.words = a.stateLabel(att)
	}
	if att == protocol.Failed {
		s.tone = "failed"
	}
	return s
}

// rowTime is how long it has been at it, or when it last changed.
func (a *App) rowTime(task *store.Task) string {
	att := task.Attention()
	if att == protocol.Working || att == protocol.Queued {
		at := turnStart(task) // D498 (D210): this turn's time, never since the task opened
		if at.IsZero() {
			return ""
		}
		m := int(time.Since(at).Minutes())
		switch {
		case m < 1:
			return a.L.T("time.now")
		case m < 60:
			return a.L.T("time.min", m)
		}
		return a.L.T("time.hour", m/60)
	}
	if task.Card == nil {
		return ""
	}
	return a.agoLong(task.Card.UpdatedAt) // "2 天前", never "61 小时前"
}

// integrated says whether the user merged the task's branch or opened a
// draft PR from Ducter, and which.
func integrated(task *store.Task) string {
	if f := task.Acted; f != nil && f.OK && (f.Action == "merge" || f.Action == "open_pr") {
		return f.Action
	}
	if task.Card != nil && task.Card.Integrated != nil {
		return task.Card.Integrated.Act
	}
	return ""
}

// haystack is what Find and the switcher match against.
func (a *App) haystack(task *store.Task) string {
	p := task.Place()
	parts := []string{task.Title(), a.nameWords(task), task.Project(), task.ProjectName(), p.RepoPath, p.Branch, p.Path, harnessName(task.Harness()), a.storyOf(task).words}
	if p.Kind != "none" && p.Device != "" {
		parts = append(parts, a.computerName(p.Device))
	}
	return strings.ToLower(strings.Join(parts, " "))
}

// findMatches: every word typed is somewhere in it, or one slip away, or the
// title's initials (D456).
func (a *App) findMatches(task *store.Task, q string) bool {
	hay := a.haystack(task)
	for _, w := range strings.Fields(strings.ToLower(q)) {
		if !looseMatch(w, hay, task.Title()+" "+task.Name()) {
			return false
		}
	}
	return true
}

// findExactly: every word typed is in it as typed (it ranks before a loose match).
func (a *App) findExactly(task *store.Task, q string) bool {
	hay := a.haystack(task)
	for _, w := range strings.Fields(strings.ToLower(q)) {
		if !strings.Contains(hay, w) {
			return false
		}
	}
	return true
}

// ---------- the list ----------

// onHandList is the list by attention (D467): what needs you (its asks
// answered in place, what stopped and what didn't work out, each with its
// one action), then what works, what waits, and what got done today, all in
// one card shape at one width.
func (a *App) onHandList(c *ui.Context, b store.Board) {
	t := a.T
	q := strings.TrimSpace(a.oh.find)
	keep := func(ts []*store.Task) []*store.Task {
		if q == "" {
			return ts
		}
		var out []*store.Task
		for _, x := range ts {
			if a.findMatches(x, q) {
				out = append(out, x)
			}
		}
		return out
	}
	// D360: a group stands as one card in its most urgent part's section
	// (not while finding; with a filter, only in its own
	// section); its tasks leave their own. Counts stay per task.
	var bgs []boardGroup
	inGroup := map[string]bool{}
	if q == "" {
		for _, g := range a.boardGroups(b) {
			if a.oh.filter == 0 || a.oh.filter == g.lane+1 {
				bgs = append(bgs, g)
				for id := range g.ids {
					inGroup[id] = true
				}
			}
		}
	}
	groupsIn := func(lane int) {
		for _, g := range bgs {
			if g.lane == lane {
				a.groupCard(c, g)
			}
		}
	}
	nGroups := func(lane int) int {
		n := 0
		for _, g := range bgs {
			if g.lane == lane {
				n++
			}
		}
		return n
	}
	// D507: each helper that is on is its own sheet, its work under it until
	// it lets go (the task ended and its PR merged or closed): never scattered
	// into 在做 or 今天做完. One whose work waits for the person stands at the
	// head of 等你, the rest under 你的帮手 after the waits. Find and the rail
	// show the tasks as rows, each with its helper's name.
	var hsYou, hsRest []protocol.HelperWork
	hidden := map[string]bool{}
	for id := range inGroup {
		hidden[id] = true
	}
	// D511: Auto takes the place of 你的帮手 and 一直在跑的
	// when the home sends Keeps: a task a Keep owns stands under it, never in
	// 在做 or 在等; one that waits for the person stays in 等你, naming it.
	// D702: with a filter on, only what the filter shows stands: a Keep, a helper or a to-do
	// source is not from that source and would contradict the 1 / 9 at the head.
	filtered := a.oh.source != ""
	keepsOn := a.S.OnHand != nil && a.S.OnHand.Keeps != nil
	if keepsOn && !filtered && q == "" && (a.oh.lens == "" || a.oh.lens == lensOther) {
		for id := range a.keepHidden() {
			hidden[id] = true
		}
	}
	if !keepsOn && !filtered && q == "" && (a.oh.lens == "" || a.oh.lens == lensOther) && a.S.OnHand != nil {
		for _, h := range a.S.OnHand.Helpers {
			for _, x := range h.Items {
				hidden[x.TaskID] = true
			}
			if a.helperWaits(h) > 0 {
				hsYou = append(hsYou, h)
			} else {
				hsRest = append(hsRest, h)
			}
		}
	}
	helperIDs := func(hs []protocol.HelperWork) []*store.Task {
		var out []*store.Task
		for _, h := range hs {
			for _, x := range h.Items {
				if task := a.S.Task(x.TaskID); task != nil {
					out = append(out, task)
				}
			}
		}
		return out
	}
	// D1234: an Auto at work now is one row under its own name, after the tasks; its rounds at rest are no
	// rows of what is on its way. While finding or filtered, the rows are the tasks as they are.
	var autos []*store.Task
	asAuto := func(ts []*store.Task) []*store.Task { return ts }
	if q == "" && !filtered && a.oh.filter == 0 {
		for _, x := range a.autosAtWork(b) {
			if !inGroup[x.task.ID] {
				autos = append(autos, x.task)
			}
		}
		rounds := a.roundIDs()
		asAuto = func(ts []*store.Task) []*store.Task {
			return slices.DeleteFunc(slices.Clone(ts), func(x *store.Task) bool { return rounds[x.ID] && !a.waitsForYou(x) })
		}
	} else {
		a.oh.autoOf = nil
	}
	sp := a.splitOf(b)
	needs := withoutGroups(keep(sp.needs), hidden)
	stopped := withoutGroups(keep(sp.stopped), hidden)
	ready := withoutGroups(keep(sp.ready), hidden)
	failed := withoutGroups(keep(sp.failed), hidden)
	working := asAuto(withoutGroups(keep(sp.working), hidden))
	waiting := asAuto(withoutGroups(keep(sp.waiting), hidden))
	going := withoutGroups(keep(sp.going), hidden)
	today := withoutGroups(keep(sp.today), hidden)
	earlier := withoutGroups(keep(sp.earlier), hidden)
	left := withoutGroups(keep(sp.left), hidden)
	// D498 (D427): a task in rounds, at work on a round or resting till the
	// next, stands under 一直在跑的 (its rhythm), never under 在做 or 在等; one
	// that asks or stopped stays in 等你. Beside an opened task, the lanes.
	var ongoing []*store.Task
	if !keepsOn {
		inRounds := func(x *store.Task) bool {
			att := x.Attention()
			return x.Card != nil && x.Card.Rounds != nil && (att == protocol.Working || att == protocol.Queued || att == protocol.Blocked)
		}
		split := func(ts []*store.Task) []*store.Task {
			var rest []*store.Task
			for _, x := range ts {
				if inRounds(x) {
					ongoing = append(ongoing, x)
				} else {
					rest = append(rest, x)
				}
			}
			return rest
		}
		working, waiting = split(working), split(waiting)
	}
	a.nav.rows = 0
	f := a.oh.filter
	if a.finding() {
		f = 0
	}
	show := func(i int) bool { return f == 0 || f == i }
	if q != "" && len(needs)+len(stopped)+len(ready)+len(failed)+len(working)+len(going)+len(waiting)+len(ongoing)+len(today)+len(earlier)+len(left)+len(inGroup) == 0 {
		a.oh.order = a.oh.order[:0]
		if len(a.foundPast(q)) == 0 {
			uiText(c.Key("none"), a.L.T("onhand.find.none")).FontSize(t.MD).TextColor(t.InkMuted)
		}
		a.foundPastSection(c, q)
		return
	}
	// D261: a wait nothing has changed on for a day folds away under the
	// fresh ones (it still looks on its own; one that doesn't has stopped
	// and stands in 等你); a result you have seen folds under 今天做完, a new
	// one never; yesterday's fold under them (D467). Find and the strip's
	// filter unfold them.
	var fresh, quiet, long, newer, seen []*store.Task
	for _, x := range waiting {
		if a.quietWait(x) && !a.longWait(x) {
			quiet = append(quiet, x)
		} else {
			fresh = append(fresh, x)
		}
	}
	// D297: tasks waiting on one account's limit share one reset: drawn
	// together under one line, after the other fresh waits.
	groups := a.groupLimits(fresh)
	causes := a.groupCauses(fresh)
	grouped := map[string]bool{}
	for _, g := range causes {
		for _, x := range g.tasks {
			grouped[x.ID] = true
		}
	}
	for _, g := range groups {
		for _, x := range g.tasks {
			grouped[x.ID] = true
		}
	}
	rest := fresh[:0:0]
	for _, x := range fresh {
		switch {
		case grouped[x.ID]:
		case a.longWait(x):
			long = append(long, x)
		default:
			rest = append(rest, x)
		}
	}
	fresh = rest
	// D1280 (7): what has waited two days or more with no known end never folds away: the oldest first, after the rest.
	sort.SliceStable(long, func(i, j int) bool { return a.waited(a.S.WaiterFor(long[i].ID)) > a.waited(a.S.WaiterFor(long[j].ID)) })
	longShown := long
	if !a.oh.longOn && f != 3 && q == "" {
		longShown = long[:min(len(long), longInSight)]
	}
	var inGroups []*store.Task
	for _, g := range causes {
		inGroups = append(inGroups, g.tasks...)
	}
	for _, g := range groups {
		inGroups = append(inGroups, g.tasks...)
	}
	for _, x := range today {
		if a.rowMarkOf(x) != stNew {
			seen = append(seen, x)
		} else {
			newer = append(newer, x)
		}
	}
	// D287: a fold earns its line from three; fewer stay in sight.
	quietFolds := len(quiet) >= foldFrom
	quietOpen := !quietFolds || a.oh.quietOn || f == 3 || q != ""
	seenFolds := len(seen) >= foldFrom
	doneOpen := !seenFolds || a.Local.Folded(doneOpenKey) || f == 4 || q != ""
	// D467: yesterday's results always fold: 今天做完 says today.
	earlierOpen := a.oh.earlierOn || q != ""
	a.oh.order = a.oh.order[:0]
	add := func(ok bool, ts ...[]*store.Task) {
		if !ok {
			return
		}
		for _, l := range ts {
			for _, x := range l {
				a.oh.order = append(a.oh.order, x.ID)
			}
		}
	}
	add(show(1), helperIDs(hsYou), needs, stopped, ready, failed)
	// D1122 (D1028 (2)): 进行中 takes the place of 在做, 在等 and 还没完的: everything on its way, by who
	// carries it, in the order it was opened, so a step landing moves nothing. What draws together (one
	// account's limit) and the folded quiet waits stand after the rows.
	var way []*store.Task
	if show(2) {
		way = concat(way, working, going)
	}
	if show(3) {
		way = concat(way, fresh)
		if !quietFolds {
			way = concat(way, quiet)
		}
	}
	way = a.wayUnder(a.wayOrder(way))
	wayAll := a.wayGroups(way)
	wayShown, wayFolds := way, false
	if f == 0 && q == "" && !filtered {
		// D1234: the fold takes only what waits, as in the sidebar.
		wayShown = wayFold(way, func(x *store.Task) bool { return a.staysInSight(x, a.oh.wayKept) })
		wayFolds = len(wayShown) < len(way)
	}
	folded := len(way) - len(wayShown)
	if a.oh.wayOn {
		wayShown = way
	}
	// Whose rows they are is said when more than one carries them (D1122).
	wayHeads := len(wayAll) > 1 || len(autos) > 0 && len(wayAll) == 1 && wayAll[0].at != 0
	add(true, wayShown, autos)
	add(show(3), inGroups, longShown)
	add(show(3) && quietFolds && quietOpen, quiet)
	add(show(2), helperIDs(hsRest), ongoing)
	add(f == 0, left)
	add(show(4), newer)
	add(show(4) && doneOpen, seen)
	add(show(4) && earlierOpen, earlier)
	// Only in all, and Other: what belongs to no task.
	var pds []*store.DecisionState
	var loose, missed []*protocol.Waiter
	var others []protocol.PartnerAsk // D312: another partner's own questions
	var looseNeeds []needItem        // D915: an Auto's item, a question with no card here
	if q == "" && (a.oh.lens == "" || a.oh.lens == lensOther) {
		loose, missed = a.looseWaiters(), a.S.MissedToday(time.Now())
		if !filtered {
			pds, others, looseNeeds = a.needsLoose(b)
		}
	}
	// What needs you comes first and takes no room when there is none (the
	// board's head says so in one calm sentence).
	if len(needs)+len(stopped)+len(ready)+len(failed)+len(pds)+len(others)+len(looseNeeds)+nGroups(0)+len(hsYou) > 0 && show(1) {
		a.listSection(c, "needs", a.L.T("lane.needs_you"), func() {
			for _, h := range hsYou {
				a.helperSheet(c, h)
			}
			groupsIn(0)
			a.needsRows(c.Key("needs"), pds, others, looseNeeds, concat(needs, stopped, ready, failed))
		})
	}
	nWay := len(way) + len(autos)
	if show(2) {
		nWay += nGroups(1)
	}
	if show(3) {
		nWay += nGroups(2) + len(loose) + len(inGroups) + len(long)
		if quietFolds {
			nWay += len(quiet)
		}
	}
	if nWay > 0 {
		name := "sidebar.way"
		switch f {
		case 2:
			name = "lane.working"
		case 3:
			name = "lane.waiting"
		}
		a.listSection(c, "inprogress", a.L.T(name), func() {
			if show(2) {
				groupsIn(1)
			}
			if show(3) {
				groupsIn(2)
			}
			runs := a.wayGroups(wayShown)
			switch {
			case len(autos) == 0:
			case wayHeads || len(runs) == 0:
				runs = append(runs, wayGroup{at: -1, name: a.L.T("keep.section"), tasks: autos})
			default:
				runs[0].tasks = concat(runs[0].tasks, autos) // one sheet
			}
			for _, g := range runs {
				key := "way:" + fmt.Sprint(g.at)
				ui.Column(c.Key(key)).Gap(t.S2).Children(func() {
					if wayHeads {
						a.subHead(c, key, g.name) // who carries it is said only when more than one does (D1122)
						a.oh.heading = g.name
						defer func() { a.oh.heading = "" }()
					}
					a.taskCards(c, g.tasks)
				})
			}
			if wayFolds {
				words := a.L.T("onhand.fold.close")
				if !a.oh.wayOn {
					words = a.L.T("sidebar.way.more", folded)
				}
				if a.foldLine(c, "way", words, a.oh.wayOn) {
					a.oh.wayOn = !a.oh.wayOn
				}
			}
			if !show(3) {
				return
			}
			for _, g := range causes {
				ui.Column(c.Key("cause:" + g.cause.Key)).Children(func() {
					a.causeHead(c, g)
					a.causeCards(c, g)
				})
			}
			for _, g := range groups {
				ui.Column(c.Key("limit:" + store.UsageKey(g.harness, g.device))).Children(func() {
					a.limitGroupHead(c, g)
					a.taskCards(c, g.tasks)
				})
			}
			for _, w := range loose {
				a.waiterRow(c.Key("w:"+w.WaiterID), w)
			}
			if len(long) > 0 {
				a.taskCards(c.Key("long"), longShown)
				if words := a.L.T("onhand.wait.long", len(long)-longInSight); len(long) > longInSight && f != 3 && q == "" {
					if a.oh.longOn {
						words = a.L.T("onhand.fold.close")
					}
					if a.foldLine(c, "long", words, a.oh.longOn) {
						a.oh.longOn = !a.oh.longOn
					}
				}
			}
			if quietFolds {
				if f != 3 && q == "" && a.foldLine(c, "quiet", a.L.T("onhand.wait.quiet", len(quiet)), quietOpen) {
					a.oh.quietOn = !a.oh.quietOn
				}
				if quietOpen {
					a.taskCards(c.Key("quiet"), quiet)
				}
			}
		})
	}
	if len(hsRest) > 0 && show(2) {
		a.listSection(c, "helpers", a.L.T("peers.helpers.title"), func() {
			for _, h := range hsRest {
				a.helperSheet(c, h)
			}
		})
	}
	if len(ongoing) > 0 && show(2) {
		a.listSection(c, "ongoing", a.L.T("og.tab"), func() {
			a.taskCards(c.Key("ongoing"), ongoing)
		})
	}
	// D1164: what the person left stopped: nothing comes of it by itself, and nobody waits for it.
	if len(left) > 0 && f == 0 {
		a.listSection(c, "left", a.L.T("onhand.left"), func() {
			a.taskCards(c.Key("left"), left)
		})
	}
	if len(today)+len(missed)+nGroups(3) == 0 && len(earlier) > 0 && show(4) {
		// D467 round 3: nothing of today's left to draw: yesterday's fold alone.
		if q == "" && a.foldLine(c, "earlier", a.L.T("onhand.done.yesterday", len(earlier)), earlierOpen) {
			a.oh.earlierOn = !a.oh.earlierOn
		}
		if earlierOpen {
			a.taskCards(c.Key("earlier"), earlier)
		}
	} else if len(today)+len(earlier)+len(missed)+nGroups(3) > 0 && show(4) {
		a.listSection(c, "done", a.L.T("lane.done"), func() {
			groupsIn(3)
			a.taskCards(c.Key("new"), newer)
			if len(seen)+len(missed) > 0 {
				seenFolds := seenFolds || len(seen)+len(missed) >= foldFrom
				if !seenFolds {
					doneOpen = true
					if len(newer) > 0 {
						a.subHead(c, "seen", a.L.T("onhand.done.seen.head"))
					}
				}
				if seenFolds && f != 4 && q == "" && a.foldLine(c, "seen", a.foldWords(seen, len(missed)), doneOpen) {
					a.Local.SetFolded(doneOpenKey, !doneOpen)
				}
				if doneOpen {
					for _, w := range missed {
						a.missedRow(c.Key("m:"+w.WaiterID), w)
					}
					a.taskCards(c.Key("seen"), seen)
				}
			}
			if len(earlier) > 0 {
				if q == "" && a.foldLine(c, "earlier", a.L.T("onhand.done.yesterday", len(earlier)), earlierOpen) {
					a.oh.earlierOn = !a.oh.earlierOn
				}
				if earlierOpen {
					a.taskCards(c.Key("earlier"), earlier)
				}
			}
		})
	}
	// D357: the person's to-dos in their own apps: one calm summary (D467).
	if q == "" && f == 0 && !filtered {
		a.todoGroup(c, a.oh.lens)
	}
	if a.finding() {
		a.foundPastSection(c, q) // D1099
	}
}

// concat joins runs of tasks in order.
func concat(runs ...[]*store.Task) []*store.Task {
	var out []*store.Task
	for _, r := range runs {
		out = append(out, r...)
	}
	return out
}

// foldWords is the fold of what finished: "you've seen" only when every row in it was opened on this Mac (D1276).
func (a *App) foldWords(tasks []*store.Task, others int) string {
	key := "onhand.done.seen"
	if others > 0 || slices.ContainsFunc(tasks, func(x *store.Task) bool { return !a.looked(x) }) {
		key = "onhand.done.more"
	}
	return a.L.T(key, len(tasks)+others)
}

// doneOpenKey is how this Mac remembers that 今天做完's seen results are
// unfolded (kept with the folded groups; folded is the default).
const doneOpenKey = "~done-open"

// foldLine is a quiet line that folds what is under it away: its words and
// a chevron (down when open).
func (a *App) foldLine(c *ui.Context, key, words string, open bool) bool {
	chev := 1
	if open {
		chev = 2
	}
	var hit bool
	ui.Row(c.Key("fold:" + key)).Children(func() {
		hit = a.quietButton(c, "fold:"+key, words, "", false, chev)
	})
	return hit
}

// listSection is a section's name on its sheets' edge (D270, D467: never a count, the brief says
// it), S2 over its first sheet; sheets and sections stand S5 apart (D1152).
func (a *App) listSection(c *ui.Context, key, name string, body func()) {
	t := a.T
	ui.Column(c.Key("sec:" + key)).Gap(t.S2).Children(func() {
		ui.Row(c.Key("head")).Gap(t.S2).AlignItems(ui.Baseline).MinWidth(0).Children(func() {
			uiText(c.Key("name"), name).FontSize(t.SM).FontWeight(700).LineHeight(1.4).TextColor(t.InkSoft).Role(ui.RoleHeading).SingleLine().Shrink(0)
			if key == "needs" {
				ui.Spacer(c)
				if open := a.defaultable(); len(open) >= 2 && a.button(c, a.L.T("decision.goall", len(open)), btnText, t.ControlSM, t.Bg) {
					a.GoOnAllDefaults()
				}
			}
		})
		ui.Column(c.Key("body:" + key)).Gap(t.S5).Children(body)
	})
}

// rowActs draws a row's one next step on hover and says whether it drew
// any: Merge or a draft PR for finished work with a branch, Pause for work
// under way.
func (a *App) rowActs(c *ui.Context, task *store.Task, hover bool) bool {
	t := a.T
	att := task.Attention()
	if task.Acting != "" {
		// D508: a merge or draft PR under way says so where the row's time stands.
		return true
	}
	// D508: 合进 {base} and 开草稿 PR are in the row's ⋯ (finishedItems), and
	// never offered once a PR holds the branch.
	if att == protocol.Working {
		ui.Row(c.Key("acts")).Shrink(0).Children(func() {
			if a.button(c, a.L.T("task.action.pause"), btnText, t.ControlSM, t.SurfaceRaised) {
				a.TaskAction(task.ID, "interrupt")
			}
		})
		return true
	}
	return false
}

// findField is Find: it narrows the list as you type; Esc lets go.
func (a *App) findField(c *ui.Context) ui.Element {
	t := a.T
	var in ui.Element
	// The lens's ink t.S2 from the words' and on their middle line (leadMark, glyphInput).
	ui.Row(c.Key("find")).Grow(1).Shrink(1).MinWidth(200).Height(40).Gap(t.S2).Padding(0, t.S3+2, 0, t.S3+2+lensInset(16)).AlignItems(ui.Center).
		Radius(t.RadiusSM).Background(t.Sunken).Children(func() {
		leadMark(c, 16, lensInset(16), drawLens(t.InkMuted))
		in = glyphInput(c.Key("find-in"), &a.oh.find, a.L.T("onhand.find.placeholder"), t.MD)
	})
	return in
}

// onHandKeys: j/k (or the arrows) walk the list, Enter opens, / finds,
// Esc lets go of Find first.
func (a *App) onHandKeys(c *ui.Context, find ui.Element) {
	if a.oh.sw || a.nt.open || a.addf.open {
		return
	}
	typing := find.Valid() && find.Focused()
	switch {
	case typing && c.Shortcut(0, ui.KeyEscape):
		a.oh.find = ""
	case typing:
		return
	case c.Shortcut(0, ui.KeySlash):
		if find.Valid() {
			find.Focus()
		} else {
			a.OpenSwitcher() // D1152: the sidebar's Find anything is the one Find there
		}
	case a.oh.filter != 0 && c.Shortcut(0, ui.KeyEscape):
		a.oh.filter = 0 // D261: Esc lets go of the strip's filter first
	case c.Shortcut(0, ui.KeyJ), c.Shortcut(0, ui.KeyDown):
		a.moveFocus(1)
	case c.Shortcut(0, ui.KeyK), c.Shortcut(0, ui.KeyUp):
		a.moveFocus(-1)
	case a.oh.focus != "" && (c.Shortcut(0, ui.KeyEnter) || c.Shortcut(0, ui.KeyO)):
		a.openWork(a.oh.focus)
	}
}

func (a *App) moveFocus(by int) {
	o := a.oh.order
	if len(o) == 0 {
		return
	}
	i := -1
	for n, id := range o {
		if id == a.oh.focus {
			i = n
		}
	}
	switch {
	case i < 0 && by > 0:
		i = 0
	case i < 0:
		i = len(o) - 1
	default:
		i = max(0, min(len(o)-1, i+by))
	}
	a.oh.focus = o[i]
	a.oh.walked = o[i]
}

// ---------- the switcher (⌘O) ----------

// switchList is every task with a title that matches, what needs you
// first, then the newest; a title match before a match elsewhere.
func (a *App) switchList(q string) []*store.Task {
	low := strings.ToLower(q)
	var out []*store.Task
	for _, x := range a.S.Tasks {
		if x.Title() == "" || x.Attention() == protocol.Superseded || !a.findMatches(x, q) {
			continue
		}
		out = append(out, x)
	}
	rank := func(x *store.Task) int {
		switch x.Attention() {
		case protocol.NeedsYou:
			return 0
		case protocol.Working, protocol.Queued:
			return 1
		case protocol.Blocked:
			return 2
		}
		return 3
	}
	named := func(x *store.Task) int {
		if low != "" && strings.Contains(strings.ToLower(a.nameWords(x)+"\n"+x.Title()), low) {
			return 0
		}
		if low == "" || a.findExactly(x, q) {
			return 1
		}
		return 2 // D456: a slip or the initials, after the words as typed
	}
	at := func(x *store.Task) string {
		if x.Card != nil {
			return x.Card.UpdatedAt
		}
		return x.OpenedAt
	}
	sort.SliceStable(out, func(i, j int) bool {
		if named(out[i]) != named(out[j]) {
			return named(out[i]) < named(out[j])
		}
		if rank(out[i]) != rank(out[j]) {
			return rank(out[i]) < rank(out[j])
		}
		return at(out[i]) > at(out[j])
	})
	if len(out) > 40 {
		out = out[:40]
	}
	return out
}

// OpenSwitcher opens 打开任务 / Open a task (⌘O), or closes it.
func (a *App) OpenSwitcher() {
	if a.nt.open {
		return
	}
	a.oh.sw = !a.oh.sw
	a.oh.swQuery, a.oh.swAt, a.pal.at = "", 0, 0
}

// switcher is 找任何东西 / Find anything while it is open (D391, palette.go).
func (a *App) switcher(c *ui.Context) {
	if !a.oh.sw {
		return
	}
	a.palette(c)
}
