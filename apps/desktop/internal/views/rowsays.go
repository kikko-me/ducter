package views

// D1152: one row, one budget. What a task's row says is decided here, once, for the overview, the
// list, the sidebar and Focus: its one mark, its title, one time, one sentence and at most three
// facts. A new fact takes another's place or goes to left (the row's tooltip and the opened task);
// it never adds a line. Nothing here draws; rowMark draws the mark.

import (
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// rowSign is a row's one state: one glyph for it on every surface.
type rowSign string

const (
	signNeeds   rowSign = "needs"   // it asks, it stopped, or its PR is the person's to merge
	signStopped rowSign = "stopped" // it stopped and the person has looked: nothing brings it back
	signFailed  rowSign = "failed"  // it didn't work out
	signWorking rowSign = "working"
	signWaiting rowSign = "waiting"
	signRounds  rowSign = "rounds" // between two rounds
	signGoing   rowSign = "going"  // its round is done and it is still going (D1099)
	signNew     rowSign = "new"    // done, not seen yet
	signDone    rowSign = "done"
)

// rowRoom is where a row is drawn.
type rowRoom int

const (
	roomBoard rowRoom = iota
	roomList
	roomSidebar
)

// rowCtx is what is around a row: what its place already says, and what goes without saying.
type rowCtx struct {
	room     rowRoom
	wide     bool   // All tasks at its full width: room for the whole title under a short name (D1226)
	heading  string // the heading it stands under, never said again
	projects bool   // the board shows more than one project
	project  string // the project most of the board is in ("" when none is)
	computer string // the computer most of the board runs on
	partner  string // the partner the person is with
	cause    string // what the rows here all wait for, said over them (D1280): a row says only what is its own
}

// rowFacts is the budget.
const rowFacts = 3

// rowFact is one fact beside the sentence: "pr" (its number and state), "count" or "where".
type rowFact struct {
	kind, words, url string
}

// rowSays is all a row says.
type rowSays struct {
	mark     rowSign
	title    string // what lists call it (D1226)
	role     string // what it is to that work: 复审 / Review
	whole    string // the whole title, for the tooltip
	time     string
	long     bool // it has waited two days or more: its time stands out (D1280)
	sentence string
	titled   bool   // the sentence is the whole title, for want of any news: cut at a word's end
	tone     string // "needs", "failed", "muted" (seen, or the report's own words) or ""
	facts    []rowFact
	left     []string // what the budget left out, for the tooltip
	partner  string   // whose it is, when it isn't the partner the person is with
}

// lines is how many lines the sentence may take: two only for what needs the person.
func (s rowSays) lines() int {
	if s.mark == signNeeds || s.mark == signFailed {
		return 2
	}
	return 1
}

// rowCtxHere is the context of the overview's rows.
func (a *App) rowCtxHere() rowCtx {
	return rowCtx{room: roomBoard, heading: a.oh.heading, projects: a.oh.showProj, project: a.oh.usualProj, computer: a.oh.usual, partner: a.shownPartnerID(), cause: a.oh.cause}
}

// signOf is a task's one state.
func (a *App) signOf(task *store.Task) rowSign {
	att := task.Attention()
	_, _, mending := mendingOf(task)
	asks := a.waitsForYou(task)
	switch {
	case mending:
		return signWorking
	case att == protocol.NeedsYou || (asks && att != protocol.Failed):
		return signNeeds
	case task.Lent() && !asks:
		return signWaiting // D1161: in the person's terminal
	case att == protocol.Failed:
		return signFailed
	case att == protocol.Working || att == protocol.Queued:
		return signWorking
	case task.LeftStopped():
		return signStopped // D1164
	case prStandsAt(task) != "":
		return signWaiting
	case att == protocol.Blocked && a.stoppedWait(task):
		return signStopped
	case att == protocol.Blocked && task.Card != nil && task.Card.Rounds != nil:
		return signRounds
	case att == protocol.Blocked:
		return signWaiting
	case stillGoing(task):
		return signGoing
	case a.newResult(task):
		return signNew
	}
	return signDone
}

// rowSays decides a task's row.
func (a *App) rowSays(task *store.Task, in rowCtx) rowSays {
	s := rowSays{mark: a.signOf(task), title: task.Name(), role: a.roleWord(task), whole: task.WholeTitle()}
	s.sentence, s.tone = a.rowSentence(task, s.mark, in.room)
	if s.mark == signDone && s.tone == "" {
		s.tone = "muted" // what you have seen recedes
	}
	shared := in.cause != "" && s.mark == signWaiting && task.Card.PendingDecision == nil
	if shared {
		s.sentence, s.tone = a.besides(task, in.cause), ""
	}
	// D1226: 「Slack 连接」 alone doesn't say what is being done. An Auto's round has only its Auto's name to say.
	round := task.Card != nil && task.Card.Role != nil && task.Card.Role.As == "round"
	if full := shortTitle(s.whole); in.wide && !shared && s.sentence == "" && !round && full != "" && !sameName(full, shortTitle(s.title)) {
		s.sentence, s.tone, s.titled = full, "muted", true
	}
	// D1260: a name over nothing leaves one unable to say how it is; the sidebar is for finding.
	if s.sentence == "" && !shared && in.room != roomSidebar {
		s.sentence, s.tone = a.unsaid(task, s.mark), firstNonEmpty(s.tone, "muted")
	}
	s.time = a.rowWhen(task, s.mark)
	if w := a.S.WaiterFor(task.ID); s.mark == signWaiting && a.waitsLong(w) && !a.comesOf(w).After(a.Now()) {
		s.long = true
	}
	if in.room == roomSidebar {
		// The sidebar is for finding: a second line only for what asks or why it stopped, and a
		// waiting row's ring already says how long.
		if s.mark != signNeeds && s.mark != signFailed {
			s.sentence, s.tone = "", ""
		}
		if s.mark == signWaiting || s.mark == signRounds || s.role != "" { // two short words fit beside a name, not three
			s.time = ""
		}
	}
	if c := task.Card; c != nil && a.manyPartners() && c.Persona != "" && c.Persona != in.partner {
		s.partner = c.Persona
	}
	add := func(f rowFact) {
		switch {
		case f.words == "" || f.words == in.heading:
		case in.room == roomSidebar || len(s.facts) >= rowFacts:
			s.left = append(s.left, f.words)
		default:
			s.facts = append(s.facts, f)
		}
	}
	pr := a.prFact(task)
	if num, _ := prChipParts(pr); num != "" && in.room == roomBoard && (shared || a.prSaid(task, s.mark) || (s.sentence != "" && s.sentence == a.prTrouble(task))) {
		pr.words = num // the sentence is that word already, with who or what
	}
	add(pr)
	add(a.countFact(task))
	if l := a.listLine(task); l != nil && l.ToMake() > 0 && !l.Given {
		add(rowFact{kind: "count", words: a.L.T("pieces.line", l.Finished(), l.ToMake())})
	}
	proj, comp := a.rowWhere(task)
	usualProj, usualComp := !in.projects || proj == in.project, comp == "" || task.Place().Device == in.computer
	switch {
	case proj != "" && !usualProj:
		add(rowFact{kind: "where", words: proj})
		if comp != "" {
			s.left = append(s.left, comp)
		}
	case !usualComp:
		add(rowFact{kind: "where", words: comp})
		if proj != "" {
			s.left = append(s.left, proj)
		}
	default:
		for _, w := range []string{proj, comp} {
			if w != "" {
				s.left = append(s.left, w)
			}
		}
	}
	s.left = a.rowLeft(task, s, in)
	return s
}

// tip is the row's tooltip: the whole title, then what the row left out, each on its own line.
func (s rowSays) tip() string {
	if len(s.left) == 0 && s.whole == s.title {
		return longTitleTip(s.title) // a short title alone would only repeat itself
	}
	return strings.Join(append([]string{s.whole}, s.left...), "\n")
}

// peekWords are all its facts but the PR (the peek draws that chip by itself).
func (s rowSays) peekWords() []string {
	var out []string
	for _, f := range s.facts {
		if f.kind != "pr" {
			out = append(out, f.words)
		}
	}
	return dedupe(append(out, s.left...))
}

// rowWhere is a task's project and computer in words ("" when it has none, or there is one computer).
func (a *App) rowWhere(task *store.Task) (project, computer string) {
	if k := lensOf(task); k != lensOther && k != lensComputers {
		project = task.ProjectName()
	}
	if p := task.Place(); a.manyComputers() && p.Kind != "none" && p.Device != "" {
		computer = a.computerName(p.Device)
	}
	return
}

// prFact is the task's PR in one chip: its number and where it stands (#15773 已合并).
func (a *App) prFact(task *store.Task) rowFact {
	num, url := outcomeOf(task)
	word := ""
	if task.Card != nil {
		if p := store.PROf(task.Card.PRs); p != nil {
			word = a.prChipWord(store.SayPR(*p))
		}
	}
	if word == "" {
		switch integrated(task) {
		case "merge":
			word = a.L.T("onhand.pr.merged")
		case "open_pr":
			word = a.L.T("onhand.pr.draft")
		}
	}
	if num != "" && !finishedAtt(task.Attention()) && word == "" {
		return rowFact{} // a number an earlier report mentioned is not where the work under way stands
	}
	return rowFact{kind: "pr", words: strings.TrimSpace(num + " " + word), url: url}
}

// prSaid: the row's sentence is who its PR waits for, so the chip is the number alone.
func (a *App) prSaid(task *store.Task, mark rowSign) bool {
	_, said, stands := prRow(task)
	if stands == "" || mark == signWorking {
		return false
	}
	return said.Phase == store.PRReview
}

// countFact is how much of a countable goal holds (12 处里好了 0 处).
func (a *App) countFact(task *store.Task) rowFact {
	if task.Card == nil || task.Card.Until == nil || task.Card.Until.State != "on" {
		return rowFact{}
	}
	tries := task.Card.Until.Tries
	for i := len(tries) - 1; i >= 0; i-- {
		if p := tries[i].Progress; p != nil && p.Total > 0 {
			return rowFact{kind: "count", words: a.countWords(p.Done, p.Total, p.Unit)}
		}
	}
	return rowFact{}
}

// rowLeft is what the row leaves to its tooltip and the opened task.
func (a *App) rowLeft(task *store.Task, s rowSays, in rowCtx) []string {
	left := s.left
	c := task.Card
	if c == nil {
		return left
	}
	if t := taskTodo(task); t != nil {
		left = append(left, t.Label)
	}
	switch {
	case c.Keep != nil:
		left = append(left, c.Keep.Name)
	case c.Helper != nil:
		left = append(left, c.Helper.Name)
	}
	for _, h := range c.Holders {
		left = append(left, a.holderFact(h))
	}
	if n := protocol.BgRunning(c.Background); n > 0 && !store.Ended(task.Attention()) {
		left = append(left, a.L.T("bg.onhand", n))
	}
	if ch := taskChanges(task); ch != nil {
		var d []string
		if ch.Adds > 0 {
			d = append(d, fmt.Sprintf("+%d", ch.Adds))
		}
		if ch.Dels > 0 {
			d = append(d, fmt.Sprintf("−%d", ch.Dels))
		}
		left = append(left, strings.Join(d, " "))
	}
	if u := c.Until; u != nil && u.State == "on" {
		left = append(left, a.L.T("until.n", len(u.Tries)+1))
	}
	if r := c.Rounds; r != nil && r.EveryMs > 0 {
		left = append(left, a.L.T("og.round.every", a.rhythm(time.Duration(r.EveryMs)*time.Millisecond)))
	}
	if s.mark == signWorking {
		if last := lastStepAt(task); !last.IsZero() && a.Now().Sub(last) >= quietStep {
			left = append(left, a.tp("onhand.progress.last", a.agoLong(last.UTC().Format(time.RFC3339))))
		}
	}
	var out []string
	for _, w := range dedupe(left) {
		if w != "" && w != in.heading && w != s.sentence {
			out = append(out, w)
		}
	}
	return out
}

// rowSentence is what it is on, what it waits for, why it stopped, or what came of it, and its tone.
func (a *App) rowSentence(task *store.Task, mark rowSign, room rowRoom) (words, tone string) {
	if how, name, ok := mendingOf(task); ok {
		return a.L.T("note.mend_"+how, name), "" // D473
	}
	if task.Lent() && mark == signWaiting {
		return a.L.T("term.state"), "" // D1161
	}
	story := a.storyOf(task)
	words, tone = story.words, story.tone
	if task.LeftStopped() {
		return words, "" // D1164
	}
	if story.code != "" {
		words += "  " + story.code
	}
	if story.said {
		tone = "muted" // D661: the raw report behind 它说 is context, not the row's voice
	}
	att := task.Attention()
	if story.mark != "" {
		words, tone = a.ownWords(task), "" // a tool's step says nothing here: the task's own words, or none
	}
	pr, said, stands := prRow(task)
	switch {
	case att == protocol.NeedsYou:
		// The title says which task it is: the question alone, never the title said again before it
		// (the truth's line names it, for the places with no title). The web's row-says.ts.
		if tr := task.Truth(); tr == nil || tr.Needs != "stopped" {
			q := ""
			if d := a.S.PendingDecision(task.ID); d != nil {
				if d.Stalled != nil && d.Stalled.What != "" {
					q = d.Stalled.What // D1164
				} else if d.CopyKey == nil {
					q = firstNonEmpty(a.handsetAskLine(d), a.questionOf(d))
				}
			} else if r := task.Report(); r != nil && len(r.Questions) > 0 {
				q = r.Questions[0].Text
			}
			if q = strings.TrimSpace(q); q != "" {
				return q, "needs"
			}
		}
		return words, "needs"
	case mark == signNeeds && stands != "" && pr.Merge != nil && pr.Merge.State == "stopped": // D1159
		return firstNonEmpty(a.L.Refusal(pr.Merge.Refusal), a.prWords(task, said)), "needs"
	case mark == signNeeds && stands != "":
		if f := a.prFacts(store.PRSaid{Phase: said.Phase, By: said.By}); len(f) > 0 {
			return f[0], "needs"
		}
		return a.prWords(task, said), "needs"
	case mark == signNeeds, mark == signStopped, att == protocol.Failed:
		tone = map[bool]string{true: "failed", false: "needs"}[att == protocol.Failed]
		if mark == signStopped {
			tone = "" // looked at: a fact, no longer an ask
		}
		if room == roomSidebar {
			if r := task.Report(); story.said && r != nil { // D966: never 它说 there
				words = strings.SplitN(strings.TrimSpace(r.Summary), "\n", 2)[0]
			}
			return words, tone
		}
		// D1286: a stop that asks nothing says that it stopped, and what it said last.
		if tr := task.TruthNow(); mark == signStopped && tr != nil && tr.State == protocol.TruthStopped {
			if r := task.Report(); story.said && r != nil {
				words = strings.SplitN(strings.TrimSpace(r.Summary), "\n", 2)[0]
			}
			if words == "" || words == a.unsaidStop(task) || words == a.stateLabel(att) {
				return a.unsaidStop(task), tone
			}
			return a.L.T("onhand.wait.rests", words), tone
		}
		// D661 turn 2: its fact when core has one; else what to do, never the log (D467).
		if t := task.Truth(); t == nil || t.Needs != "stopped" || strings.TrimSpace(t.WaitsFor) == "" {
			f := a.stuckFix(task)
			words = f.clause()
			if f.kind == "failed" { // the mark says it didn't work out; the words are only why
				words = firstSentence(failedReport(task), 60)
			}
		}
		return words, tone
	case mergeWaits(task): // D1159
		return a.L.T("pr.merge.waiting"), ""
	case a.prTrouble(task) != "":
		// D1260: quiet, with what happens next; which checks is in the opened task.
		if att == protocol.Working || att == protocol.Queued {
			if words == a.stateLabel(att) {
				words = ""
			}
			if words == "" && len(headChecks(task)) > 0 {
				words = a.prTrouble(task)
			}
			return words, "" // it is on it: what it is doing; the chip says what is wrong
		}
		return a.prTrouble(task), ""
	case pr != nil && said.Phase == store.PRDraft && story.words != "":
		return words, tone // the chip says it is a draft; the sentence, what came of it
	case pr != nil:
		if said.Phase == store.PRReview && len(said.By) > 0 {
			return a.L.T("onhand.prs.review.by", a.namesAnd(said.By)), ""
		}
		return a.prWords(task, said), ""
	case att == protocol.Working, att == protocol.Queued, att == protocol.Blocked:
		// D988: a piece of work an Auto runs says its run's newest words.
		if run := a.handedRun(task.ID); run != nil && run.State == "away" {
			return a.L.T("keep.beat.awayShort"), ""
		} else if run != nil && run.Now != "" {
			return run.Now, ""
		}
		if att == protocol.Working && words == a.stateLabel(att) {
			return "", "" // the mark says that much
		}
		if att != protocol.Blocked {
			return words, tone
		}
		if mark == signRounds { // D498: the last round's fact
			if f := a.roundsLine(task.Card.Rounds); len(f) > 0 {
				return f[0], ""
			}
		}
		return a.waitCardWords(task, words), tone // D467: never the title again
	}
	return words, tone
}

// justStarted is how long a task at work that has said nothing yet has only just started.
const justStarted = 5 * time.Minute

// unsaid is what a row with no news says: its last report, or that there is none yet; at rest, how it
// stands.
func (a *App) unsaid(task *store.Task, mark rowSign) string {
	att := task.Attention()
	if r := task.Report(); r != nil {
		if last := strings.TrimSpace(strings.SplitN(strings.TrimSpace(r.Summary), "\n", 2)[0]); last != "" && last != task.Title() {
			return last
		}
	}
	if mark == signWorking && att != protocol.Queued {
		if at := turnStart(task); !at.IsZero() && a.Now().Sub(at) < justStarted {
			return a.L.T("onhand.unsaid.new")
		}
		return a.L.T("onhand.unsaid")
	}
	if mark == signStopped {
		return a.L.T("onhand.state.stopped")
	}
	if s := a.stopSaid(task); s != "" {
		return s
	}
	if tr := task.Truth(); tr != nil && strings.TrimSpace(tr.WaitsFor) != "" {
		return strings.TrimSpace(tr.WaitsFor)
	}
	return a.stateLabel(att)
}

// ownWords is the latest thing a task at work said this turn, in its own words; "" while it has only
// run tools ("Ran a command" is no news of it: its mark says it works).
func (a *App) ownWords(task *store.Task) string {
	ss := a.saidOf(task, turnStart(task))
	for i := len(ss) - 1; i >= 0; i-- {
		if ss[i].k == "voice" {
			return ss[i].words
		}
	}
	return ""
}

// failedReport is why a failed task says it failed; "" when its last report was of something else (it
// said "done", or how far it was, and then broke): that is never the reason, nor what came of it.
func failedReport(task *store.Task) string {
	if r := task.Report(); r != nil && r.State != "done" && r.State != "progress" {
		return r.Summary
	}
	return ""
}

// rowWhen is a row's one time: how long this turn has run, when a wait is back, else when it last
// changed (a finished one by the clock today). The same words on every surface.
func (a *App) rowWhen(task *store.Task, mark rowSign) string {
	if task.Card == nil {
		return ""
	}
	working := mark == signWorking
	if r := task.Card.Rounds; r != nil && (working || mark == signRounds) {
		return a.roundsBeat(task, r, working)
	}
	switch mark {
	case signWorking:
		if d := a.rowTime(task); d != a.L.T("time.now") {
			return d
		}
		return a.L.T("onhand.card.started")
	case signWaiting:
		// D1280: a time only where one is known, else how long it has waited.
		if task.Attention() == protocol.Blocked {
			if next, _ := a.waitNext(a.S.WaiterFor(task.ID)); next != "" {
				return next
			}
		}
		return "" // the records don't say
	case signGoing, signNew, signDone:
		if at := store.ParseTime(task.Card.UpdatedAt); !at.IsZero() {
			if onDay(at, a.Now()) {
				return a.soon(at)
			}
		}
	}
	return a.agoLong(task.Card.UpdatedAt)
}

// namesAnd is a few names said together: mei and lin; mei、lin 和 bo.
func (a *App) namesAnd(names []string) string {
	if n := len(names); n > 1 {
		return strings.Join(names[:n-1], a.L.T("onhand.prs.sep")) + a.L.T("flow.and") + names[n-1]
	}
	return strings.Join(names, "")
}

// ---------- the mark ----------

// markSize is the mark on every surface; markCol the column it stands in.
const (
	markSize = 18
	markCol  = 20
)

// rowMark draws a state's one glyph, on the ground with no tile. task (may be nil) gives the
// pebble its beat.
func (a *App) rowMark(c *ui.Context, sign rowSign, task *store.Task) {
	t := a.T
	box := ui.Box(c.Key("m")).Size(markSize, markSize).Shrink(0).AccessHidden(true)
	switch sign {
	case signNeeds:
		box.Draw(drawGroupMark("needs", t.NeedsYou.Dot, t.Surface))
	case signStopped:
		box.Draw(drawStoppedMark(t.InkMuted))
	case signFailed:
		box.Draw(drawGroupMark("failed", t.Failed.Dot, t.Surface))
	case signWorking:
		// D498 (research/216): a pebble that beats once when a step lands and rests between;
		// dimmed once no step has come for a while.
		dot := t.Working.Dot
		if t.Dark {
			dot = t.Working.Ink // on the dark ground with no tile, the brighter ink
		}
		var beat time.Time
		still := false
		if task != nil {
			last := lastStepAt(task)
			if ts := turnStart(task); ts.After(last) {
				last = ts
			}
			still = !last.IsZero() && a.Now().Sub(last) >= quietStep
			beat = a.beatOf(task)
		}
		box.Draw(drawPebble(dot, beat, still || a.aliveResting(c)))
	case signRounds:
		box.Draw(drawPastGlyph("repeat", t.InkSoft)) // D498: Ongoing's own
	case signWaiting:
		box.Draw(drawClock(t.Waiting.Ink)) // one mark for every wait; when it is back is the time's to say
	case signGoing:
		box.Draw(drawOpenRound(t.Done.Dot))
	case signNew:
		box.Draw(drawGroupMark("done", t.Done.Dot, t.Surface))
	default:
		box.Draw(drawGroupMark("done", t.InkMuted.Alpha(0.7), t.Surface))
	}
}

// drawOpenRound is a ring with its centre still lit: this round is done, the work is open. Never the
// tick, which says it is over.
func drawOpenRound(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy, rad := r.X+r.W/2, r.Y+r.H/2, min(r.W, r.H)/2-1
		var ring, dot ui.Path
		ring.Circle(cx, cy, rad-0.5)
		p.StrokePath(&ring, 2, col)
		dot.Circle(cx, cy, rad*0.42)
		p.FillPath(&dot, col)
	}
}

// ---------- the facts ----------

// rowFactsDraw is a row's facts, each its own element (D291): the PR a chip to open, the rest words.
func (a *App) rowFactsDraw(c *ui.Context, task *store.Task, facts []rowFact) {
	t := a.T
	for _, f := range facts {
		if f.kind == "pr" {
			a.prChip(c, "chip", task, f)
			continue
		}
		uiText(c.Key("f:"+f.kind), autospace(f.words)).FontSize(t.XS).TextColor(t.InkMuted).FontFeatures("tnum").SingleLine().Shrink(0).MaxWidth(220)
	}
}

// prChipH and prChipPad are the PR chip's height and side padding.
const (
	prChipH   = 22
	prChipPad = 8
)

// rowFactsW is how wide the facts are on one line, gap between each.
func (a *App) rowFactsW(c *ui.Context, facts []rowFact, gap float32) float32 {
	w := float32(0)
	for i, f := range facts {
		if i > 0 {
			w += gap
		}
		fw, _ := c.MeasureText(0, ui.Span{Text: autospace(f.words), Size: a.T.XS})
		if f.kind == "pr" {
			fw = fw*1.06 + 12 + 5 + 2*prChipPad // its number is bold
		}
		w += min(fw, 220)
	}
	return w
}
