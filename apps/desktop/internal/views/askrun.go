package views

// D1276: ⌘J goes to the next thing that needs the person and puts the keyboard on its question, so it can
// be answered without the pointer. The keyboard first rests on the card, where Enter does nothing, and
// moves to the suggested answer only when all of these hold: the question can be taken back, Enter and
// Space are up, and the card has stood in view for a moment (0.7 s, up to 1.5 s for a long question). A
// doubled press comes within half a second, a held one never lets go, so neither can answer a question
// that has just come. An Enter pressed on the card starts the moment again. One that can't be taken back
// never gets there by itself: → chooses first. The web's ask-run.ts and ask-keys.ts, step for step.

import (
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

const (
	settleMin = 700 * time.Millisecond
	settleMax = 1500 * time.Millisecond
	// undoAnswer is how long an answer given by key waits on this Mac before it goes, so 撤销 / Undo is true.
	undoAnswer = 6 * time.Second
)

// settleFor is how long a question stands before Enter may answer it: longer for more words, within a moment.
func settleFor(words string) time.Duration {
	return min(settleMax, max(settleMin, time.Duration(utf8.RuneCountInString(words))*40*time.Millisecond))
}

// askGate is the rule alone, on any clock.
type askGate struct {
	readyAt time.Time
	wait    time.Duration
	// suggests: the answer may be chosen for the person at all.
	suggests bool
	// chosen: the keyboard is on an answer, not on the card.
	chosen bool
}

func (g *askGate) arrive(words string, suggests bool, now time.Time) {
	*g = askGate{wait: settleFor(words), suggests: suggests}
	g.readyAt = now.Add(g.wait)
}

// press is Enter or Space going down. True: it must answer nothing.
func (g *askGate) press(repeat bool, now time.Time) bool {
	if repeat {
		return true
	}
	if g.chosen {
		return false
	}
	g.readyAt = now.Add(g.wait)
	return true
}

// unseen: not in sight; the moment starts when it is.
func (g *askGate) unseen(now time.Time) {
	if !g.chosen {
		g.readyAt = now.Add(g.wait)
	}
}

// due is true the once, when the keyboard should move onto the suggested answer.
func (g *askGate) due(held bool, now time.Time) bool {
	if g.chosen || !g.suggests || held || now.Before(g.readyAt) {
		return false
	}
	g.chosen = true
	return true
}

// askRun is the question the keyboard is on.
type askRun struct {
	// want is the question ⌘J is opening: its card takes the keyboard as soon as it is drawn.
	want string
	id   string
	// read is what the person reads of it before they answer; when any of it changes, it is one they have not read.
	read string
	gate askGate
	card *ui.Handle
	btns []*ui.Handle
	// n counts the row's buttons in this pass; goAt is the suggested one.
	n, goAt int
	// bound: the card is drawn in this pass; got: the keyboard has been on it.
	bound, got bool
	// byKey: the last press on it was a key.
	byKey bool
	// row is the question whose row is being drawn ("" none).
	row string
	// last is the stop ⌘J went to last.
	last string
	held map[string]heldAnswer
}

type heldAnswer struct {
	option string
	until  time.Time
}

// undoLeft is how long an answer may wait on this Mac: never into the moment its question answers itself, whose
// answer may be the other one. 0: it goes at once, a promise of Undo too short to use is none. The web's undoLeft.
func undoLeft(defaultAt string, now time.Time) time.Duration {
	due := store.ParseTime(defaultAt)
	if due.IsZero() {
		return undoAnswer
	}
	left := due.Sub(now) - 1500*time.Millisecond
	if left < 2*time.Second {
		return 0
	}
	return min(undoAnswer, left)
}

// askFrame starts a pass, and lets answers go whose time to take back is over; a window out of sight
// waits for nothing.
func (a *App) askFrame(c *ui.Context) {
	r := &a.answering
	r.bound, r.row = false, ""
	hidden := len(r.held) > 0 && c.WindowHidden()
	for id, h := range r.held {
		if d := a.S.Decisions[id]; d != nil && d.Resolved != nil {
			delete(r.held, id) // settled from elsewhere meanwhile: there is nothing left to take back
			c.CloseToast("ask:" + id)
			a.dsk.says = slices.DeleteFunc(a.dsk.says, func(t ui.Toast) bool { return t.ID == "ask:"+id })
		} else if left := h.until.Sub(a.Now()); left > 0 && !hidden {
			c.After(left)
		} else {
			a.letAnswerGo(id)
		}
	}
}

// askCard gives a question's card the keyboard while the run is on it. Reports whether it is.
func (a *App) askCard(c *ui.Context, el ui.Element, d *store.DecisionState, radius float32) bool {
	a.askStandsAt(el, d, radius)
	r := &a.answering
	if r.bound || !openAsk(d) {
		return false
	}
	now := a.Now()
	read := fmt.Sprintf("%s\n%s\n%v", a.questionOf(d), d.GoLabel, d.Reversible)
	switch was := a.S.Decisions[r.id]; {
	case r.id == "" || !r.got || a.typingIn(r.id):
	case r.id == d.DecisionID && r.read != read, r.id != d.DecisionID && a.Route == RouteTask && was != nil && was.TaskID == a.TaskID && a.S.PendingDecision(a.TaskID) == d:
		// Another question of the same task, or new words, under the keyboard: it rests on the card again.
		r.want = d.DecisionID
	}
	if r.want == d.DecisionID {
		r.want, r.id, r.card, r.btns, r.got, r.byKey = "", d.DecisionID, &ui.Handle{}, nil, false, false
		r.gate.arrive(a.questionOf(d), a.answersInRow(d), now)
		r.read = read
		defer func() { r.card.FocusWith(ui.FocusOptions{PreventScroll: true}, c) }()
	}
	if r.id != d.DecisionID {
		return false
	}
	r.bound, r.n, r.goAt = true, 0, -1
	el.Focusable().Bind(r.card)
	a.askRest(c, el, r.card, radius)
	born := false
	ui.Local(el, "askrun", func() bool { born = true; return true })
	if born {
		// Also when the page laid itself out anew (a group's columns) and the card is another element.
		r.card.FocusWith(ui.FocusOptions{PreventScroll: true}, c)
	}
	el.ObserveInput(func(ev ui.InputEvent) {
		switch ev.Kind {
		case ui.InputKeyDown:
			r.byKey = true
		case ui.InputPointerDown:
			r.byKey = false
		}
	})
	el.HandleInput(func(ev ui.InputEvent) bool {
		if ev.Kind != ui.InputKeyDown || ev.Mods != 0 {
			return false
		}
		switch ev.Key {
		case ui.KeyEnter, ui.KeySpace:
			r.gate.press(ev.Repeat, a.Now())
			return true
		case ui.KeyRight, ui.KeyDown, ui.KeyLeft, ui.KeyUp:
			if len(r.btns) > 0 {
				r.gate.chosen = true
				r.btns[0].Focus(c)
			}
			return true
		}
		return false
	})
	return true
}

// askRest marks the card the keyboard rests on. Enter answers nothing there (its moment isn't over, or it can't be
// taken back), so it isn't the focus ring, which always means that Enter presses this: a thin line on the
// card's own edge, in its own ink. radius is the card's; 0 is a row with no card, whose line stands clear of it. The web's .decision.has-keys:focus.
func (a *App) askRest(c *ui.Context, el ui.Element, h *ui.Handle, radius float32) {
	el.FocusRing(false)
	if !h.Focused(c) {
		return
	}
	t := a.T
	el.DrawOver(func(p *ui.Painter, r ui.Rect) {
		if radius == 0 {
			r, radius = ui.Rect{X: r.X - t.S2, Y: r.Y - t.S2, W: r.W + 2*t.S2, H: r.H + 2*t.S2}, t.RadiusMD
		}
		p.Stroke(r, t.NeedsYou.Ink.Alpha(0.7), radius, 1.5)
	})
}

// askRing shows where the keyboard was brought. MyGo rings only what Tab or an arrow reached, and ⌘J after a
// press of the pointer would leave Enter landing on something nobody can see.
func (a *App) askRing(c *ui.Context, el ui.Element, h *ui.Handle, radius float32) {
	if !h.Focused(c) || el.FocusVisible() {
		return
	}
	el.DrawOver(func(p *ui.Painter, r ui.Rect) {
		p.FocusRing(r, [4]float32{radius, radius, radius, radius})
	})
}

// askSettle is said once the card's row is drawn: the keyboard moves on when its moment is over.
func (a *App) askSettle(c *ui.Context, el ui.Element) {
	r := &a.answering
	if !c.WindowActive() {
		r.gate.unseen(a.Now())
		return
	}
	if !r.card.FocusWithin(c) {
		if r.got {
			r.id = "" // the person went elsewhere
		}
		return
	}
	r.got = true
	switch {
	case !r.card.Focused(c):
		r.gate.chosen = true
	case !el.InView():
		r.gate.unseen(a.Now())
	case r.goAt >= 0 && r.goAt < len(r.btns) && r.gate.due(c.KeyDown(ui.KeyEnter) || c.KeyDown(ui.KeySpace), a.Now()):
		r.btns[r.goAt].FocusWith(ui.FocusOptions{PreventScroll: true}, c)
	case r.gate.suggests:
		if left := r.gate.readyAt.Sub(a.Now()); left > 0 {
			c.After(left)
		}
	}
}

// askButton is one button of a question's row: a held key answers nothing on any card, and on the one
// the keyboard was brought to the arrows go between the answers.
func (a *App) askButton(c *ui.Context, b ui.Element, kind btnKind, radius float32) {
	r := &a.answering
	if r.row == "" {
		return
	}
	mine := r.bound && r.id == r.row
	at := r.n
	if mine {
		r.n++
		if at >= len(r.btns) {
			r.btns = append(r.btns, &ui.Handle{})
		}
		if kind == btnPrimary && r.goAt < 0 {
			r.goAt = at
		}
		b.Bind(r.btns[at])
		a.askRing(c, b, r.btns[at], radius)
	}
	b.HandleInput(func(ev ui.InputEvent) bool {
		if ev.Kind != ui.InputKeyDown || ev.Mods != 0 {
			return false
		}
		switch ev.Key {
		case ui.KeyEnter, ui.KeySpace:
			return ev.Repeat
		case ui.KeyRight, ui.KeyDown, ui.KeyLeft, ui.KeyUp:
			if !mine {
				return false
			}
			to := at + 1
			if ev.Key == ui.KeyLeft || ev.Key == ui.KeyUp {
				to = at - 1
			}
			if to >= 0 && to < min(r.n, len(r.btns)) {
				r.btns[to].Focus(c)
			}
			return true
		}
		return false
	})
}

// giveAnswer is an answer from a card's row. Given by key after ⌘J, the keyboard goes on to the next question.
func (a *App) giveAnswer(id, option, text string) {
	r := &a.answering
	d := a.S.Decisions[id]
	if !a.answers(id) {
		return
	}
	if d == nil || r.id != id || !r.byKey {
		a.Decide(id, option, text)
		return
	}
	r.id = ""
	if d.Reversible && option != "reply" && a.S.Welcomed && a.Status == client.Connected {
		a.decideHeld(d, option)
	} else {
		a.Decide(id, option, text)
	}
	a.nextNeeds(a.S.Board())
}

// decideHeld shows the answer at once and sends it when the time to take it back is over.
func (a *App) decideHeld(d *store.DecisionState, option string) {
	r := &a.answering
	id := d.DecisionID
	wait := undoLeft(d.DefaultAt, a.Now())
	if wait == 0 {
		a.Decide(id, option, "")
		return
	}
	d.Pending, d.AnsweredAt = option, a.Now()
	a.replyOpen[id] = false
	a.markRead()
	if r.held == nil {
		r.held = map[string]heldAnswer{}
	}
	r.held[id] = heldAnswer{option: option, until: a.Now().Add(wait)}
	name := ""
	if task := a.S.Task(d.TaskID); task != nil {
		name = shortTitle(task.Name())
	}
	a.dsk.says = append(a.dsk.says, ui.Toast{ID: "ask:" + id, Title: a.answeredWords(d), Description: name, Timeout: wait,
		Action: a.L.T("undo.action"), OnAction: func() { a.takeBackAnswer(id) }})
}

func (a *App) letAnswerGo(id string) {
	h, ok := a.answering.held[id]
	if !ok {
		return
	}
	delete(a.answering.held, id)
	if d := a.S.Decisions[id]; d != nil && d.Resolved == nil {
		a.DecideNow(id, h.option, "")
	}
}

// SendHeldAnswers: the app is going, nothing waits any longer.
func (a *App) SendHeldAnswers() {
	for id := range a.answering.held {
		a.letAnswerGo(id)
	}
}

func (a *App) takeBackAnswer(id string) {
	d := a.S.Decisions[id]
	if _, ok := a.answering.held[id]; !ok || d == nil {
		return
	}
	delete(a.answering.held, id)
	d.Pending, d.AnsweredAt = "", time.Time{}
	a.answering.want = id
	if d.TaskID != "" {
		a.OpenTask(d.TaskID)
	} else {
		a.openAsk(d)
	}
}

// typingIn: an answer to it is being written; the keyboard stays in the field.
func (a *App) typingIn(id string) bool { return a.replyOpen[id] }

// taskEsc closes what is open in the task itself before Esc leaves it (D1276): the window hears Esc before a
// field does. What was written of an answer is kept.
func (a *App) taskEsc() bool {
	if a.Route != RouteTask {
		return false
	}
	if a.heldEditing != nil && a.heldEditing.taskID == a.TaskID {
		a.heldEditing = nil
		return true
	}
	if a.pieces.edit != nil && a.pieces.edit.task == a.TaskID {
		a.pieces.edit = nil
		return true
	}
	if a.memPage.taskFix != "" {
		a.memPage.taskFix = ""
		return true
	}
	if a.ending == a.TaskID && a.TaskID != "" {
		a.ending = ""
		return true
	}
	if d := a.S.PendingDecision(a.TaskID); d != nil {
		if a.laterOpen[d.DecisionID] {
			delete(a.laterOpen, d.DecisionID)
			return true
		}
		if a.replyOpen[d.DecisionID] {
			delete(a.replyOpen, d.DecisionID)
			return true
		}
	}
	return false
}

// nameLeft keeps a name typed under a task's head when the person goes on to another page, as leaving the field
// does (D1023): it is never lost, and never takes the next Esc unseen.
func (a *App) nameLeft() {
	if a.naming == "" || a.Route == RouteTask && a.TaskID == a.naming {
		return
	}
	id, name := a.naming, strings.TrimSpace(a.nameDraft)
	a.naming, a.nameDraft, a.oh.sb.focusFor = "", "", ""
	if x := a.S.Task(id); x != nil && name != "" && name != x.Name() {
		a.renameTask(id, name)
	}
}

// ---------- ⌘J ----------

// needStop is one stop of ⌘J: a task that asks (each one, also inside a stopped group, which the count
// says once), or a question of no task.
type needStop struct {
	key  string
	task *store.Task
	dec  *store.DecisionState
	keep string
}

func (a *App) needStops(b store.Board) []needStop {
	var out []needStop
	for _, it := range a.needsYouAll(b, true) {
		switch {
		case it.task != nil:
			out = append(out, needStop{key: "t:" + it.task.ID, task: it.task, dec: a.S.PendingDecision(it.task.ID)})
		case it.group != "" && a.S.OnHand != nil:
			for _, g := range a.S.OnHand.Groups {
				if g.ID != it.group {
					continue
				}
				for _, m := range g.Members {
					if x := a.S.Task(m.TaskID); x != nil && a.waitsForYou(x) {
						out = append(out, needStop{key: "t:" + x.ID, task: x, dec: a.S.PendingDecision(x.ID)})
					}
				}
			}
		case it.dec != nil:
			out = append(out, needStop{key: "d:" + it.dec.DecisionID, dec: it.dec, keep: it.keep})
		case it.ask != nil:
			out = append(out, needStop{key: "a:" + it.ask.DecisionID})
		default:
			out = append(out, needStop{key: "k:" + it.keep, keep: it.keep})
		}
	}
	return out
}

// answered: the person has said what this one asks, though the home has yet to say so.
func answered(d *store.DecisionState) bool { return d != nil && (d.Pending != "" || d.Resolved != nil) }

// nextNeeds opens the next thing that needs the person after the one open (⌘J), the keyboard on its
// question. One just answered is passed over; with nothing left it stays where it is.
func (a *App) nextNeeds(b store.Board) {
	r := &a.answering
	all := a.needStops(b)
	cur := r.last
	if a.Route == RouteTask {
		cur = "t:" + a.TaskID
	}
	at := -1
	for i, s := range all {
		if s.key == cur {
			at = i
		}
	}
	for n := 1; n <= len(all); n++ {
		s := all[(at+n)%len(all)]
		if answered(s.dec) {
			continue
		}
		r.last, r.want = s.key, ""
		if s.dec != nil {
			r.want = s.dec.DecisionID
		}
		switch {
		case s.task != nil:
			if a.Route != RouteTask || a.TaskID != s.task.ID {
				a.OpenTask(s.task.ID)
			}
		case s.dec != nil:
			a.Route = RouteOnHand
			a.openAsk(s.dec)
		case s.keep != "":
			a.Route = RouteOnHand
			a.openKeep(s.keep)
		default:
			a.Route = RouteOnHand // another partner's: its row stands on All tasks
		}
		return
	}
}

// askAnswers draws a question's row of answers; where no card around it took the keyboard, the row does.
func (a *App) askAnswers(c *ui.Context, d *store.DecisionState, body func()) {
	r := &a.answering
	el := ui.Column(c.Key("dk:" + d.DecisionID)).Gap(a.T.S3)
	mine := a.askCard(c, el, d, 0)
	el.Children(func() {
		was := r.row
		r.row = d.DecisionID
		body()
		r.row = was
		if r.bound && r.id == d.DecisionID && !r.gate.suggests {
			// One that can't be taken back says how to choose; Enter alone gives nothing there.
			hint := ui.Row(c.Key("choose"))
			if r.gate.chosen {
				hint.Opacity(0).AccessHidden(true)
			}
			hint.Children(func() { a.keyHint(c, "choose", "\x1d", a.L.T("ask.keys.choose")) })
		}
		if mine {
			a.askSettle(c, el)
		}
	})
}
