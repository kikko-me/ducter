package views

// On hand with the partner at its head (D287): the partner's own clay
// figure over the board, its pose saying how the whole stands (its flag
// when something needs you, reading while anything works, on its bench
// while everything waits, smiling when what is left came back done), and
// one sentence in its voice made only from what is there. Under it what is
// alive stands as small clay cards: who does it (the agent's coin, rocking
// while it works), the title, what it is on in two lines, and a truthful
// heartbeat at the foot. On a wide window the day stands beside the board:
// what comes back next, now, and what came back today with its outcome.
// The web draws the same (apps/web/src/onhand.tsx, board.tsx).

import (
	"math"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

const (
	// foldFrom is from how many a fold folds: one or two quiet waits or
	// seen results stay in sight (a fold of one hides more than it saves).
	foldFrom = 3
	// longInSight: of those that have waited for two days or more, so many stand in sight.
	longInSight = 3
	// cardGap is the room between cards.
	cardGap = 12
)

// ---------- the head ----------

// moodOf is how the partner looks over the whole.
func moodOf(n [4]int) theme.Presence {
	switch {
	case n[0] > 0:
		return theme.NeedsYou
	case n[1] > 0:
		return theme.Working
	case n[2] > 0:
		return theme.Waiting
	case n[3] > 0:
		return theme.Done
	}
	return theme.Idle
}

// waitsAhead is when the soonest of the board's waits comes back, and how
// many of them have gone quiet.
func (a *App) waitsAhead(b store.Board, lens string) (first time.Time, quiet int) {
	now := a.Now()
	soonest := func(at time.Time) {
		if at.After(now) && (first.IsZero() || at.Before(first)) {
			first = at
		}
	}
	for _, task := range b.Lanes[store.LaneWaiting] {
		if a.stoppedWait(task) {
			continue // D467: it stands in 等你
		}
		if a.quietWait(task) {
			quiet++
			continue
		}
		soonest(a.comesOf(a.S.WaiterFor(task.ID)))
	}
	if loose(lens) {
		for _, w := range a.looseWaiters() {
			soonest(a.comesOf(w))
		}
	}
	return
}

// headSay is the partner's one sentence over the board: whether anything
// needs you, then what works, what waits and when the first comes back,
// and what got done today. Never a model: the Log's counts and times.
func (a *App) headSay(b store.Board, lens string, n [4]int) string {
	p := i18n.Pick(a.L, sayMarks)
	first := a.L.T("onhand.say.none")
	switch {
	case n[0] == 1:
		first = a.L.T("onhand.say.needs.one")
	case n[0] > 1:
		first = a.L.T("onhand.say.needs", n[0])
	}
	var parts []string
	if n[1] > 0 {
		parts = append(parts, a.L.T("onhand.say.working", n[1]))
	}
	if n[2] > 0 {
		at, quiet := a.waitsAhead(b, lens)
		var more []string
		if !at.IsZero() {
			if n[2] == 1 {
				more = append(more, a.tp("onhand.wait.next", a.soon(at)))
			} else {
				more = append(more, a.tp("onhand.say.first", a.soon(at)))
			}
		}
		switch {
		case quiet > 0 && quiet >= n[2]:
			more = append(more, a.L.T("onhand.say.quiet.all"))
		case quiet > 0:
			more = append(more, a.L.T("onhand.say.quiet", quiet))
		}
		s := a.L.T("onhand.say.waiting", n[2])
		if len(more) > 0 {
			s += p.colon + strings.Join(more, p.comma)
		}
		parts = append(parts, s)
	}
	if n[3] > 0 {
		parts = append(parts, a.L.T("onhand.say.done", n[3]))
	}
	if len(parts) == 0 {
		return first
	}
	rest := strings.Join(parts, p.semi) + p.stop
	if a.L.Cased() {
		rest = strings.ToUpper(rest[:1]) + rest[1:]
	}
	return first + p.gap + rest
}

// sayMarks are the head sentence's marks, per language (D292).
var sayMarks = map[string]struct{ colon, comma, semi, stop, gap string }{
	"zh": {"：", "，", "；", "。", ""},
	"en": {": ", ", ", "; ", ".", " "},
}

// headLine is On hand's own line under the partner (D315, D1152): the truth in the person's terms.
// First what is on its way, at work, waiting and still going apart (a part that is none is not said), then
// whether anything needs them: what asks, or, when only stops and failures do, each by its own
// fact, never a failure called a stop (D661). The full sentence (headSay) stays the menu bar's.
func (a *App) headLine(b store.Board, lens string, n [4]int) string {
	p := i18n.Pick(a.L, sayMarks)
	working, waiting, going, still := a.waySplit(b, lens)
	var parts []string
	if working > 0 {
		parts = append(parts, a.L.T("onhand.say.working", working))
	}
	if waiting > 0 {
		parts = append(parts, a.L.T("onhand.say.waiting", waiting))
	}
	if still > 0 {
		parts = append(parts, a.L.T("onhand.say.stopped", still))
	}
	if going > 0 {
		parts = append(parts, a.L.T("onhand.say.going", going))
	}
	way := ""
	if len(parts) > 0 {
		way = strings.Join(parts, p.comma) + p.stop + p.gap
	}
	var stopped, failed int
	if a.S.OnHand != nil && a.S.OnHand.Truth != nil {
		// D1286: whatever needs the person has something in it to answer or do, a stop too.
		if n[0] > 0 {
			return way + a.needsWords(n[0])
		}
		for _, it := range a.S.OnHand.Truth.Failed {
			if a.truthInLens(it, lens) {
				failed++
			}
		}
	} else {
		sp := a.splitOf(b)
		stopped, failed = len(sp.stopped), len(sp.failed)
		if n[0] > stopped+failed {
			return way + a.needsWords(n[0])
		}
	}
	switch {
	case stopped+failed > 0:
		return way + a.lookWords(stopped, failed)
	case way != "":
		return way + a.L.T("onhand.way.none")
	case n[1] > 0:
		return a.L.T("onhand.line.working")
	case n[2] > 0:
		at, quiet := a.waitsAhead(b, lens)
		switch {
		case !at.IsZero() && n[2]-quiet <= 1:
			return a.tp("onhand.line.one", a.soon(at))
		case !at.IsZero():
			return a.tp("onhand.line.first", a.soon(at))
		}
		if quiet < n[2] {
			return a.L.T("onhand.line.waiting")
		}
		return a.L.T("onhand.line.quiet")
	case n[3] > 0:
		return a.L.T("onhand.line.done")
	}
	return a.L.T("onhand.line.idle")
}

// oneKey is the key of a count's words: its ".one" when there is one ("1 needs you", "4 need you").
func oneKey(key string, n int) string {
	if n == 1 {
		return key + ".one"
	}
	return key
}

// needsWords is how many things need the person.
func (a *App) needsWords(n int) string {
	if n == 1 {
		return a.L.T("onhand.say.needs.one") // its words, no number
	}
	return a.L.T("onhand.say.needs", n)
}

// lookWords names a board whose needs are only stops and failures, each by its own fact (D661: a
// failure is never called a stop).
func (a *App) lookWords(stopped, failed int) string {
	switch {
	case failed == 1 && stopped == 0:
		return a.L.T("onhand.line.failed.one")
	case stopped == 0:
		return a.L.T("onhand.line.failed", failed)
	case stopped == 1 && failed == 0:
		return a.L.T("onhand.line.stopped.one")
	case failed == 0:
		return a.L.T("onhand.line.stopped", stopped)
	}
	return a.L.T("onhand.line.stopped.failed", stopped, failed)
}

// ---------- the cards ----------

// taskCards is a run of tasks as one clay sheet (D471): its tasks are rows on
// hairlines, every title on one edge and every time on another (D1152), what to do
// ending on the times' edge under them. The sheet stands on the needs-you ledge when
// what is on it stopped or didn't work out.
func (a *App) taskCards(c *ui.Context, tasks []*store.Task) { a.rowSheet(c, nil, tasks) }

// causeCards is that sheet under the line that says what they all wait for (D1280).
func (a *App) causeCards(c *ui.Context, g causeGroup) {
	a.oh.cause = g.cause.Key
	defer func() { a.oh.cause = "" }()
	a.rowSheet(c, nil, g.tasks)
}

// rowSheet is that sheet, led by what waits for the person and belongs to no task.
func (a *App) rowSheet(c *ui.Context, asks []looseAsk, tasks []*store.Task) {
	if len(asks)+len(tasks) == 0 {
		return
	}
	t := a.T
	w := a.oh.listW
	if w <= 0 {
		w = onHandMeasure
	}
	ledge, key := t.Line, ""
	if len(tasks) > 0 {
		key = tasks[0].ID
	}
	if len(asks) > 0 {
		ledge, key = t.NeedsYou.Ledge, asks[0].key
	}
	for _, x := range tasks {
		if _, _, mending := mendingOf(x); mending {
			continue // D473: at work, not the person's
		}
		if a.stopIsYours(x) || x.Attention() == protocol.Failed || x.Attention() == protocol.NeedsYou {
			ledge = t.NeedsYou.Ledge
		}
	}
	prev := a.oh.needsSheet
	a.oh.needsSheet = ledge == t.NeedsYou.Ledge
	defer func() { a.oh.needsSheet = prev }()
	ui.Column(c.Key("cards:"+key)).Width(w).Radius(16).Background(t.Surface).Clip().
		Shadow(0, 2, 0, 0, ledge).Shadow(0, 6, 14, -10, t.Ink.Alpha(0.16)).Children(func() {
		for i, x := range asks {
			a.oh.rowFirst = i == 0
			a.looseRow(c.Key(x.key), x, w)
		}
		for i, task := range tasks {
			a.oh.rowFirst = i+len(asks) == 0
			a.taskCard(c.Key(task.ID), task, w)
		}
	})
}

// taskCard is one task as a row of its sheet (D467, D1152): the mark, the title and one time; then
// one sentence with its facts at the end, or the facts on a line under it when they don't fit.
// What it says is rowSays'; here it is only drawn. What the person can do stands on the sentence's
// line, ending on the time's edge: a stop's that is theirs (D1286), a failure's and a quiet wait's always, the rest under
// the pointer (D508: never over the time).
func (a *App) taskCard(c *ui.Context, task *store.Task, w float32) {
	t := a.T
	st := a.rowMarkOf(task)
	in := a.rowCtxHere()
	in.wide = a.oh.room != "rail"
	s := a.rowSays(task, in)
	auto := a.keepSheetByID(a.oh.autoOf[task.ID]) // D1234: an Auto at work now: this row under the Auto's name
	spokenAs := a.spokenName(task)
	if auto != nil {
		s.title, s.whole, spokenAs = auto.Title, auto.Title, auto.Title
	}
	att := task.Attention()
	working := s.mark == signWorking
	if working {
		a.ensureHistory(task.ID) // D498: its line and pebble read its steps
	}
	focus := a.oh.focus == task.ID
	padY := float32(t.S3)
	if a.compact() {
		padY = t.S2 // D457
	}
	lineH := t.MD * 1.4
	card := ui.Row(c).Width(w).Gap(rowGap).Padding(padY, rowPad, padY, rowPad).AlignItems(ui.Start).
		Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(spokenAs).Focusable().Tooltip(s.tip())
	if !a.oh.rowFirst {
		card.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft)
	}
	// D529: the one row hover: the fill warms within the sheet's own ground.
	ground := groundNeutral()
	if a.oh.needsSheet {
		ground = groundLedge(&t.NeedsYou)
	}
	hover := a.rowHover(c, card, ground.in(padY, rowPad), false)
	a.doorRow(c, card, "t:"+task.ID) // D535: found by a needs-you count's door (over the hover's ground)
	still := c.Preferences().ReduceMotion
	if focus {
		card.Border(2, t.Accent.Alpha(0.75)).Radius(14)
		card.AccessSelected(true)
	}
	// A new result's little moment, once (D287): it swells a little and
	// settles once its page has landed.
	if st == stNew && !still {
		if a.oh.cheered == nil {
			a.oh.cheered = map[string]bool{}
		}
		if !a.oh.cheered[task.ID] {
			a.oh.cheered[task.ID] = true
			card.Jump("cheer", 0)
		}
		if k := card.AnimateTo("cheer", 1, ui.Animation{Duration: a.T.Pop, Ease: ui.Linear, Delay: a.navLanding(c)}); k > 0 && k < 1 {
			sc := cheerScale(k)
			card.Scale(sc, sc).Cache()
		}
	}
	acted := false
	do, labels := a.rowDo(c, task, s.mark, &acted)
	rests := s.mark == signStopped && a.stoppedWait(task) && !a.stopIsYours(task) // D1286: nobody has to answer it: its ways on come with the pointer
	reveal := finishedOf(task) != nil || att == protocol.Working && auto == nil
	words := keepWords(autospace(s.sentence))
	// The facts stand at the sentence's end where both fit on its line, else on one line under it.
	room := w - 2*rowPad - markCol - rowGap
	if reveal {
		room -= hoverW
	}
	for _, l := range labels {
		lw, _ := c.MeasureText(0, ui.Span{Text: l, Size: t.SM})
		room -= lw*1.06 + 2*toolPad + t.S1 // semibold, its own padding, the gap
	}
	if s.titled {
		beside := float32(0)
		if len(s.facts) > 0 {
			beside = t.S3 + a.rowFactsW(c, s.facts, t.S3)
		}
		fit := room - 2
		if fit-beside >= 160 { // else the facts take the line under it
			fit -= beside
		}
		words = keepWords(autospace(cutToFit(s.sentence, fit, func(x string) float32 {
			w, _ := c.MeasureText(0, ui.Span{Text: keepWords(autospace(x)), Size: t.SM})
			return w
		})))
	}
	under := false
	if len(s.facts) > 0 && words != "" {
		sw, _ := c.MeasureText(0, ui.Span{Text: words, Size: t.SM})
		under = sw+t.S3+a.rowFactsW(c, s.facts, t.S3) > room
	}
	bare := words == "" && len(s.facts) == 0 && do == nil // nothing to say but its name: one line
	acts := func() {
		if do == nil && !reveal {
			return
		}
		acts := ui.Row(c.Key("acts")).Gap(t.S1).AlignItems(ui.Center).Justify(ui.End).Shrink(0)
		if do == nil {
			acts.Width(hoverW).Height(prChipH)
		} else if rests {
			acts.Height(prChipH) // no taller than a row that waits
		}
		acts.Children(func() {
			if reveal {
				a.revealSlot(c, "reveal", hover, func() {
					a.rowActs(c, task, true)
					if f := finishedOf(task); f != nil && do != nil {
						a.finishedMore(c, *f) // its menu holds the remove the × would (D529)
					} else if f != nil {
						a.finishedActs(c, *f)
					}
				})
			}
			if rests {
				a.revealSlot(c, "rests", hover, do)
			} else if do != nil {
				do()
			}
		})
	}
	card.Children(func() {
		ui.Box(c.Key("markline")).Size(markCol, lineH).AlignItems(ui.Center).Justify(ui.Center).Shrink(0).Children(func() { a.rowMark(c, s.mark, task) })
		ui.Column(c.Key("tx")).Gap(3).Grow(1).Shrink(1).MinWidth(0).Children(func() {
			ui.Row(c.Key("l1")).Gap(t.S3).AlignItems(ui.Center).MinWidth(0).Children(func() {
				ink := t.Ink
				if s.mark == signDone {
					ink = t.InkSoft // what you have seen recedes, never greyed
				}
				uiText(c.Key("title"), keepWords(autospace(s.title))).FontSize(t.MD).FontWeight(600).LineHeight(1.4).TextColor(ink).SingleLine().Shrink(1).MinWidth(0)
				a.roleText(c, s.role)
				if s.partner != "" { // D312: only another partner's
					a.partnerMark(c, "c-"+task.ID, s.partner)
				}
				ui.Spacer(c)
				when, ink := s.time, t.InkMuted
				weight := 400
				if s.long { // D1280: two days or more: it stands out
					ink, weight = t.InkSoft, 600
				}
				if s.mark == signNeeds {
					ink = t.NeedsYou.Ink
				}
				if task.Acting != "" { // a merge or a draft PR under way says so where its time stood
					when = a.L.TFamily("result.acting."+task.Acting, task.Place().BaseBranch)
				}
				if bare {
					acts()
				}
				if when != "" {
					uiText(c.Key("when"), when).FontSize(t.XS).FontWeight(weight).TextColor(ink).FontFeatures("tnum").SingleLine().Shrink(0)
				}
			})
			if bare {
				return
			}
			ui.Row(c.Key("l2")).Gap(t.S3).AlignItems(ui.Start).MinWidth(0).Children(func() {
				ui.Column(c.Key("said")).Gap(3).Grow(1).Shrink(1).MinWidth(0).Children(func() {
					ui.Row(c.Key("say")).Gap(t.S3).AlignItems(ui.Center).MinHeight(prChipH).MinWidth(0).Children(func() {
						if words != "" {
							ink := t.InkSoft
							switch s.tone {
							case "needs":
								ink = t.NeedsYou.Ink
							case "failed":
								ink = t.Failed.Ink
							case "muted":
								ink = t.InkMuted
							}
							box := ui.Box(c.Key("line")).Shrink(1).MinWidth(0)
							shown := words
							if working {
								// D425: held for the dwell, a short entrance (a fade only under reduced motion).
								held, k := a.aliveHeld(c, "card:"+task.ID, words)
								shown = held
								box.Opacity(k)
								if !still {
									box.Translate(0, 3*(1-k))
								}
							}
							box.Children(func() {
								l2 := uiText(c.Key("l2"), shown).FontSize(t.SM).LineHeight(1.45).TextColor(ink)
								if s.lines() > 1 {
									l2.MaxLines(2)
								} else {
									l2.SingleLine()
								}
							})
						}
						if !under {
							a.rowFactsDraw(c, task, s.facts)
						}
					})
					if under {
						ui.Row(c.Key("facts")).Gap(t.S3).AlignItems(ui.Center).MinHeight(prChipH).MinWidth(0).Children(func() { a.rowFactsDraw(c, task, s.facts) })
					}
				})
				acts()
			})
			if att == protocol.NeedsYou {
				a.askReply(c, a.S.PendingDecision(task.ID), task.Title(), &acted)
			}
		})
	})
	// D454: a right click on a finished card says the same as its ⋯.
	if f := finishedOf(task); auto != nil {
		// Its Auto's page holds what can be done with it.
	} else if f != nil {
		a.contextMenu(c, card, func(m *ui.Menu) { a.finishedItems(c, m, *f, true) })
	} else {
		a.contextMenu(c, card, func(m *ui.Menu) { a.standItems(c, m, task, true) }) // D1099
	}
	clicked := card.Clicked() && !acted
	a.heroRow(card, task.ID, clicked || focus)
	a.stagger(c, card, a.nav.rows)
	a.nav.rows++
	if clicked {
		a.oh.focus = task.ID
		if m := card.ClickModifiers(); auto == nil && m&(ui.Cmd|ui.Ctrl) != 0 {
			a.OpenBeside(task.ID)
		} else {
			a.openWork(task.ID)
		}
	}
}

// A row's grid on the overview: its padding, the gap from its mark to its words, and the room kept
// on the sentence's line for what the pointer reveals (× and ⋯ at the shared icon size, D529).
const (
	rowPad = 16
	rowGap = 12
	hoverW = 76
)

// rowDo is what a row always offers and its buttons' words, or nil: a stop's or a failure's fixes, another agent for a limit
// used up (D297), a quiet wait's 立即运行 (D929: only one with something to look at), a ready PR's merge.
func (a *App) rowDo(c *ui.Context, task *store.Task, mark rowSign, acted *bool) (do func(), labels []string) {
	t := a.T
	att := task.Attention()
	wt := a.S.WaiterFor(task.ID)
	stopped := a.stoppedWait(task)
	_, _, mending := mendingOf(task)
	switch {
	case mending:
		return nil, nil // D473: Ducter is on it
	case att == protocol.NeedsYou && !mergeHere(task):
		return a.askDo(c, a.S.PendingDecision(task.ID), task.Title(), acted, func() { a.OpenTask(task.ID) })
	case stopped || a.heldStands(task) || att == protocol.Failed: // D1164: Continue and Put down stay beside what was left
		f := a.stuckFix(task)
		if a.heldStands(task) {
			f = a.heldFix(task.ID)
		}
		for _, b := range f.buttons {
			labels = append(labels, b.label)
		}
		return func() { a.fixButtons(c, "fix", f, t.Surface, acted) }, labels
	case att == protocol.Blocked && wt != nil && wt.Limit != nil && wt.Limit.HandTo != nil:
		label := a.L.T("limit.handoff", harnessName(wt.Limit.HandTo.Harness))
		return func() {
			if a.button(c, label, btnSecondary, t.ControlSM, t.Surface) {
				*acted = true
				a.actWaiter("w:"+wt.WaiterID+":handoff", wt.WaiterID, "handoff")
			}
		}, []string{label}
	case att == protocol.Blocked && a.quietWait(task) && wt != nil && (wt.Check != nil || wt.Event != nil):
		return func() {
			if a.button(c, a.L.T("onhand.quiet.look"), btnSecondary, t.ControlSM, t.Surface) {
				*acted = true
				a.actWaiter("w:"+wt.WaiterID+":look", wt.WaiterID, "look")
			}
		}, []string{a.L.T("onhand.quiet.look")}
	case mergeHere(task): // D508, D1159: the one thing a ready PR needs, here
		return func() {
			if a.button(c, a.L.T("onhand.prs.merge"), btnSecondary, t.ControlSM, t.Surface) {
				*acted = true
				a.integrate(task.ID, "merge_pr", "")
			}
		}, []string{a.L.T("onhand.prs.merge")}
	}
	return nil, nil
}

// dedupe keeps the first of each string, in order.
func dedupe(ss []string) []string {
	seen := make(map[string]bool, len(ss))
	out := ss[:0:0]
	for _, s := range ss {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

// holderFact is one other holder of an outside thing in the row's words (D661,
// (private research, 2026-11-27 §3.3 rule 5): the role and who holds it. A task's who is its agent, with the
// computer it runs on when that is known; a Keep is its name; a hand-off is who it went to.
func (a *App) holderFact(h protocol.TruthAttr) string {
	who := ""
	switch {
	case h.Keep != "":
		who = h.Keep
	case h.Role == "handoff" && h.To != "":
		who = h.To
	case h.Harness != "" || h.Device != "":
		agent := harnessName(h.Harness)
		switch {
		case h.Device != "" && agent != "":
			who = a.L.T("onhand.holder.on", a.computerName(h.Device), agent)
		case h.Device != "":
			who = a.computerName(h.Device)
		default:
			who = agent
		}
	case h.To != "":
		who = h.To
	}
	if who == "" {
		return ""
	}
	switch h.Role {
	case "author":
		return a.L.T("onhand.holder.author", who)
	case "review":
		return a.L.T("onhand.holder.review", who)
	case "handoff":
		return a.L.T("onhand.holder.handoff", who)
	}
	return ""
}

// usualComputer is the computer most of the board's placed tasks run on.
func usualComputer(b store.Board) string {
	n := map[string]int{}
	best, most := "", 0
	for _, l := range b.Lanes {
		for _, x := range l {
			if p := x.Place(); p.Kind != "none" && p.Device != "" {
				n[p.Device]++
				if n[p.Device] > most {
					best, most = p.Device, n[p.Device]
				}
			}
		}
	}
	return best
}

// usualProject is the project more than half of the board's tasks with one are in, or "": it goes
// without saying on their rows (D1152).
func usualProject(b store.Board) string {
	n, all := map[string]int{}, 0
	for _, l := range b.Lanes {
		for _, x := range l {
			if k := lensOf(x); k != lensOther && k != lensComputers && x.ProjectName() != "" {
				n[x.ProjectName()]++
				all++
			}
		}
	}
	for name, k := range n {
		if 2*k > all {
			return name
		}
	}
	return ""
}

// drawPulse is three soft bars rising and falling out of step (still
// under reduced motion).
// drawPulseDisc is drawPulse in the middle of a round ground of its own (a subject's card), never
// taller than the disc.
func drawPulseDisc(col ui.Color, phase float64, rest bool) func(p *ui.Painter, r ui.Rect) {
	draw := drawPulse(col, phase, rest)
	return func(p *ui.Painter, r ui.Rect) {
		const w, h = 13, 9
		draw(p, ui.Rect{X: r.X + (r.W-w)/2, Y: r.Y + (r.H-h)/2, W: w, H: h})
	}
}

func drawPulse(col ui.Color, phase float64, rest bool) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		still := p.Preferences().ReduceMotion || rest // D425: resting with the coin
		for i := range 3 {
			h := float32(0.7)
			if !still {
				f := cycle(p.Now(), 1600*time.Millisecond, phase+float64(i)*0.34)
				h = 0.35 + 0.65*float32(0.5-0.5*math.Cos(2*math.Pi*f))
			}
			x := r.X + float32(i)*5 + 1.5
			var d ui.Path
			d.MoveTo(x, r.Y+r.H).LineTo(x, r.Y+r.H-r.H*h).Cap(ui.RoundCap)
			p.StrokePath(&d, 3, col)
		}
		if !still {
			idleFrame(p)
		}
	}
}

// subHead is a sheet's own quiet head inside a section: who carries it, or what it holds. Every
// sheet of the section has one, or none has.
func (a *App) subHead(c *ui.Context, key, words string) {
	t := a.T
	uiText(c.Key("sub:"+key), words).FontSize(t.SM).LineHeight(1.4).TextColor(t.InkMuted).SingleLine()
}

// cheerScale is a done card's size k of the way through its cheer: it
// swells to about 1.02 a third of the way in and settles back to its size
// at rest, which it starts from, so the cheer can wait for its page to land.
func cheerScale(k float32) float32 {
	return 1 + 0.035*float32(math.Sin(math.Pi*float64(k)))*(1-k)
}
