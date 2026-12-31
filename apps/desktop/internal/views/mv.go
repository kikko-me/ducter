package views

// D1211 (design/box.md "Arriving, and leaving"): moving Ducter to another computer, seen from this
// window. Two doors are asked where they stand (internal/move): this Mac's own port, and the home the
// window talks to. Which page shows is read off their answers here, in one place; nothing is decided in
// a view, and nothing here restarts a core: whoever holds the port, home or stand-in, says what is so.

import (
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/move"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/remote"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// MoveDoor is one door (move.Client; a fake in tests).
type MoveDoor interface {
	State() move.State
	Do(move.Verb)
	Watch(on bool)
	Nudge()
}

// MoveHands is what main does for a move.
type MoveHands struct {
	// Here is this Mac's own port, Home the home the window talks to when it is elsewhere. Either may be nil.
	Here, Home MoveDoor
	// Plan is what a move of this Mac's Ducter would take (`ducter move --plan`).
	Plan func() (move.Plan, error)
	// Follow goes along to the moved Ducter, with the place the old home left this Mac there: its
	// address, or false while there is none. The client dials it by itself.
	Follow func() (url string, ok bool)
	// Return points the window at this Mac's own Ducter again, in place. It may take seconds, so it runs
	// off the main thread.
	Return func() Backend
	// Address is where this Mac's own Ducter listens. Only this Mac can open it: the door finds the one
	// the old computer can, and listens there for the move alone.
	Address string
	// NewHere: no Ducter was ever on this Mac. Away: its folder is one that may not run now. StandIn:
	// what answers on its port is no home, only the one that says where it stands.
	NewHere, Away, StandIn func() bool
	// WithApp: what stands in for the moved Ducter here runs only while this app does (macOS keeps it from
	// running in the background, or the app is still on its disk image).
	WithApp bool
}

const (
	// moveLetGo is how long a release usually takes at most; past it the page says so.
	moveLetGo = 15 * time.Second
	// moveStill is how long nothing new may come before the page says so.
	moveStill = 20 * time.Second
	// moveFollow is how long the window tries to go along before it says what is missing.
	moveFollow = 25 * time.Second
	// moveQuiet is how long a silent port is only waited for.
	moveQuiet = 20 * time.Second
	// moveBack is how long the way back to the conversation is held after staying.
	moveBack = 30 * time.Second
)

// stillness is how far something had come when it last moved, and when that was.
type stillness struct {
	of string
	n  int64
	at time.Time
}

// stands is whether nothing has moved for a while, which is said then: the place is off, or the network is.
func (a *App) stands(c *ui.Context, s *stillness, of string, n int64) bool {
	if s.at.IsZero() || s.of != of || s.n != n {
		*s = stillness{of, n, a.Now()}
	}
	left := moveStill - a.Now().Sub(s.at)
	if left > 0 {
		c.After(left)
	}
	return left <= 0
}

// moveState is this window's side: what was typed, which page inside a page is open, and when a state
// was first seen. Never a state of the move itself.
type moveState struct {
	stood  stillness
	reread string  // the task whose coming back had the plan read again
	subDir float32 // which way the page inside came: 1 deeper, -1 back
	backAt time.Time
	sub    string // Settings › Where it runs: "", "letter", "address", "back"
	// letter
	plan    *move.Plan
	planBad bool
	reading bool
	allOpen bool
	// what is typed
	address, code string
	going         bool // Start pressed, until the door has answered
	stopping      bool
	// moments, on this window's clock
	last      string // the last page's own state, to see it change
	since     time.Time
	wantBack  bool      // Move back was pressed before the window was over there
	nowAsked  bool      // Don't wait, pressed
	settling  time.Time // stayed: until the home answers again
	followed  bool      // the window went along; the new one hasn't said it runs yet
	followAt  time.Time
	returning bool
	backAsked bool // Move back: this Mac was asked to wait for it
	backSent  bool
	toBack    bool // the move under way is the one back to this Mac
	cameBack  bool // it arrived back here, where every sign-in still is
	dead      bool // "The new one is gone" is being asked
	leaveRuns bool
	forgot    bool // the empty Ducter's own screen was let go of
	// the new computer
	chose   string // "fresh", "bring": picked before there was a door to tell
	told    bool
	file    bool
	noapp   bool
	yes     bool
	refused bool // the refusal was read
	copying string
	from    fromState // back from a backup in a place (mv_backup.go)
	pick    string
	pass    string
	release string
}

// moveHome is the door of the home the window is on.
func (a *App) moveHome() MoveDoor {
	if a.Backend != nil {
		return a.Move.Here
	}
	return a.Move.Home
}

func moveAt(d MoveDoor) move.State {
	if d == nil {
		return move.State{}
	}
	return d.State()
}

// movedFromHere: this Mac's own Ducter moved away, and what is on its port only points the way.
func (a *App) movedFromHere() bool {
	if a.Backend != nil {
		return false
	}
	st := moveAt(a.Move.Here)
	if !st.Known {
		return false
	}
	switch st.View.Arrive() {
	case "waiting", "connected", "receiving", "checking", "received", "starting":
		return true // it is on its way back
	}
	return st.View.Leave() == "gone"
}

// Moving: a move is writing files on this Mac: no update may swap them meanwhile.
func (a *App) Moving() bool {
	st := moveAt(a.Move.Here)
	return st.Known && st.View.Busy()
}

// moveAway: this window's home is not to be missed, relaunched or called lost: it is moving, or its
// stand-in answers.
func (a *App) moveAway() bool {
	st := moveAt(a.moveHome())
	if !st.Known {
		return false
	}
	switch st.View.Arrive() {
	case "received", "starting":
		return true
	}
	return st.View.Leave() != "" && st.View.Leave() != "idle" || !a.mv.settling.IsZero()
}

// movePage is the page a move has for the whole window, "" for none.
func (a *App) movePage() string {
	if a.setup.phase == setupChoose {
		return "new.choose"
	}
	m := &a.mv
	if m.dead && a.movedFromHere() {
		if b := moveAt(a.Move.Here).View.Broke; b != nil && b.Why == "other_runs" && !m.leaveRuns {
			return "runs"
		}
		return "dead"
	}
	st := moveAt(a.moveHome())
	if m.followed && (!st.Known || st.View.Arriving != nil && st.View.Arriving.At != "arrived") {
		return "moving" // the new one is starting, and this window is on its way there
	}
	if !st.Known {
		if m.chose == "bring" && a.setup.phase != setupFailed {
			return "new.wait" // its Ducter is starting
		}
		if m.chose == "backup" && a.setup.phase != setupFailed {
			return "new.from"
		}
		if m.copying != "" && a.setup.phase != setupFailed {
			return "new.opening"
		}
		return ""
	}
	if l := st.View.Leaving; l != nil {
		return a.leavePage(l, st.View.Broke)
	}
	return a.arrivePage(st.View.Arriving, st.View.Broke)
}

func (a *App) leavePage(l *move.Leaving, broke *move.Broke) string {
	m := &a.mv
	switch l.At {
	case "finishing":
		return "moving"
	case "packing", "sending", "checking":
		return "moving"
	case "held":
		return "held"
	case "gone":
		switch {
		case broke != nil && broke.Why == "other_runs" && !m.leaveRuns:
			return "runs"
		case m.dead:
			return "dead"
		case l.Taken && a.Now().Sub(a.letGoAt(l)) > moveFollow && !m.toBack:
			return "link"
		case l.Taken || a.Now().Sub(a.letGoAt(l)) < moveLetGo:
			return "moving"
		}
		return "untaken"
	}
	if !m.settling.IsZero() {
		return "stay"
	}
	return ""
}

// letGoAt is when it let go: the door's word, so a window opened later doesn't start the count again.
func (a *App) letGoAt(l *move.Leaving) time.Time {
	if at := store.ParseTime(l.Since); !at.IsZero() && at.Before(a.Now()) {
		return at
	}
	return a.mv.since
}

func (a *App) arrivePage(r *move.Arriving, broke *move.Broke) string {
	m := &a.mv
	why := ""
	if broke != nil {
		why = broke.Why
	}
	switch r.At {
	case "choose":
		switch {
		case m.chose == "bring":
			return "new.wait"
		case m.file && len(r.Copies) > 0 && !(broke != nil && broke.Place != nil):
			return "new.copy"
		case a.fromBroke(r, broke), m.from.on && m.chose != "fresh":
			return "new.from"
		case r.Fresh || m.chose == "fresh":
			return ""
		}
		return "new.choose"
	case "looking":
		return "new.looking"
	case "found":
		return "new.found"
	case "waiting":
		switch why {
		case "broke_off", "no_space", "damaged", "older", "failed":
			return "new.broke"
		}
		return "new.wait"
	case "connected":
		return "new.connected"
	case "receiving":
		return "new.receiving"
	case "checking":
		if m.copying != "" {
			return "new.opening"
		}
		return "new.checking"
	case "received":
		switch {
		case why == "other_runs" && !m.refused:
			return "new.runs"
		case r.Copy || m.yes:
			return "new.yes"
		case a.Now().Sub(m.since) > moveLetGo || why == "wrong_code":
			return "new.stuck"
		}
		return "new.received"
	case "starting":
		return "new.starting"
	case "arrived":
		return "arrived"
	}
	return ""
}

// MoveTick takes what the doors said (main calls it after each answer, View before each frame): the few
// things a change of state asks of the window itself.
func (a *App) MoveTick() {
	m := &a.mv
	home := a.moveHome()
	st := moveAt(home)
	at := st.View.Arrive() + st.View.Leave()
	if at != m.last {
		was := m.last
		m.last, m.since = at, a.Now()
		switch at {
		case "finishing":
			m.nowAsked = false
		case "idle":
			m.cameBack = false
			switch was {
			case "finishing", "packing", "sending", "checking", "held", "gone":
				if a.Status != client.Connected {
					m.settling = a.Now()
				}
				m.dead, m.toBack, m.leaveRuns = false, false, false
				if st.View.Broke == nil {
					m.sub = "" // stayed: back on Where it runs, not on the form
				}
			}
			m.code = ""
		case "starting", "arrived":
			// The empty Ducter that stood here is another one from now on: nothing of its screen or its
			// place in the Log carries over.
			if !m.forgot && was != "" {
				m.forgot = true
				a.forgetShown()
			}
			m.chose, m.file, m.yes, m.pass, m.release, m.from = "", false, false, "", "", fromState{}
		case "waiting", "choose":
			m.yes, m.refused, m.forgot = false, false, false
			if at == "waiting" {
				m.from = fromState{}
			}
		}
	}
	if l := st.View.Leaving; l != nil && l.At == "held" && m.address == "" {
		m.address = l.Address // where it was going, also for a window opened since
	}
	if !st.Sending {
		m.going, m.stopping = false, false // it has answered
	}
	if !m.settling.IsZero() && (a.Status == client.Connected || a.Now().Sub(m.settling) > moveBack) {
		m.settling = time.Time{}
	}
	a.fromTick(st)
	if r := st.View.Arriving; r != nil && r.At == "choose" && home != nil {
		// Picked on the first page, before there was a Ducter to tell.
		switch {
		case m.chose == "fresh" && r.Fresh:
			m.chose = ""
		case m.chose == "fresh" && !m.told:
			m.told = true
			home.Do(move.Verb{Do: "fresh"})
		case m.chose == "bring" && !m.told:
			m.told = true
			home.Do(move.Verb{Do: "wait", Address: a.moveAddress()})
		case m.chose == "backup": // nothing to tell yet: it has its places now
			m.chose = ""
		}
	}
	if at == "waiting" && m.chose == "bring" {
		m.chose = ""
	}
	a.moveGoAlong(st)
	a.moveComeBack(st)
	watch := a.Status == client.Disconnected || a.Route == RouteSettings && a.settings.tab == TabRun
	if a.Move.Here != nil {
		a.Move.Here.Watch(watch)
	}
	if a.Move.Home != nil {
		a.Move.Home.Watch(a.Backend == nil && watch)
	}
}

// moveGoAlong: the new one runs. The window that was on this Mac's Ducter opens the new address with
// the place it was given there. The conversation stays as it is: it is the same one.
func (a *App) moveGoAlong(st move.State) {
	l := st.View.Leaving
	if a.mv.followed && st.Known && (l != nil && l.At == "idle" || st.View.Arrive() == "arrived") {
		a.mv.followed = false // there
	}
	if a.mv.followed && a.Now().Sub(a.mv.followAt) > time.Minute {
		a.mv.followed = false // the link's own words say the rest
	}
	if a.Backend == nil || l == nil || l.At != "gone" || !l.Taken || a.Move.Follow == nil || a.mv.dead {
		return
	}
	if u, ok := a.Move.Follow(); ok {
		a.Move.WithApp = !a.Backend.Background()
		a.Backend, a.setup.phase = nil, setupIdle
		a.hereBackend, a.askStopHere = nil, false
		a.mv.followed, a.mv.followAt = true, a.Now()
		a.URL = u
		a.homeChanged()
		if a.mv.wantBack {
			a.mv.wantBack = false
			a.moveToBack()
		}
		if a.Move.Home != nil {
			a.Move.Home.Nudge()
		}
	}
}

// homeChanged: another address, the same Ducter: no banner about the old one, no card about its token.
func (a *App) homeChanged() {
	a.downAt, a.Failed, a.Unauthorized, a.goneWhy = time.Time{}, false, false, ""
}

// moveComeBack walks a move back to this Mac, and the return of one whose new computer is gone.
func (a *App) moveComeBack(st move.State) {
	m := &a.mv
	if a.Backend != nil || a.Move.Here == nil {
		return
	}
	here := a.Move.Here.State()
	if r := here.View.Arriving; m.backAsked && !m.backSent && r != nil && r.At == "waiting" && r.Code != "" && a.Move.Home != nil {
		m.backSent, m.toBack = true, true
		a.Move.Home.Do(move.Verb{Do: "go", Address: r.Address, Code: r.Code})
	}
	if m.backAsked && !m.backSent && (here.Unsent || a.Now().Sub(m.backAt) > moveFollow) {
		m.backAsked = false
	}
	if here.Known && here.View.Broke != nil && m.backAsked && !m.backSent {
		m.backAsked = false // it can't wait for it: the page says why
	}
	runs := here.Known && (here.View.Leave() == "idle" && m.dead || here.View.Arrive() == "arrived" && m.backSent)
	if runs && a.Move.Return != nil && !m.returning {
		m.returning = true
		var b Backend
		a.async(func() { b = a.Move.Return() }, func() {
			m.returning = false
			if b == nil {
				return
			}
			a.Backend, a.URL = b, ""
			m.dead, m.backAsked, m.backSent, m.toBack, m.sub = false, false, false, false, ""
			m.cameBack = here.View.Arrive() == "arrived"
			m.settling = a.Now() // "Back on this Mac" until it is connected
			at := moveAt(a.Move.Here)
			m.last, m.since = at.View.Arrive()+at.View.Leave(), a.Now()
			if a.settings.tab == TabRun {
				a.Route = RouteConversation
			}
			a.homeChanged()
			a.forgetShown() // what the other one said since is not in this one's Log
		})
	}
}

// moveAddress is what the window opens this Ducter by, as `wait` asks for it.
func (a *App) moveAddress() string {
	if a.Backend == nil && a.URL != "" {
		return remote.BaseOf(a.URL)
	}
	return a.Move.Address
}

func (a *App) moveDo(v move.Verb) {
	if d := a.moveHome(); d != nil {
		d.Do(v)
	}
}

// ---------- the ways in ----------

// moveToBack is Move back to this Mac pressed on a page: its own page in Settings. Moving back is asked of the
// new computer, so the window goes along there first.
func (a *App) moveToBack() {
	m := &a.mv
	m.leaveRuns, m.dead = true, false
	if a.Backend != nil {
		m.wantBack = true
		return
	}
	a.Route, a.settings.tab = RouteSettings, TabRun
	a.openMove("back")
}

// openMove opens 搬到另一台电脑 on its letter; back, on 搬回这台 Mac.
func (a *App) openMove(sub string) {
	a.mv.sub, a.mv.subDir, a.mv.reread = sub, 1, ""
	if sub == "letter" {
		a.readPlan()
	}
	if d := a.moveHome(); d != nil {
		d.Nudge()
	}
}

func (a *App) readPlan() {
	m := &a.mv
	if a.Move.Plan == nil || a.Backend == nil || m.reading {
		m.planBad = a.Move.Plan == nil || a.Backend == nil
		return
	}
	m.reading = true
	var p move.Plan
	var err error
	a.async(func() { p, err = a.Move.Plan() }, func() {
		m.reading = false
		m.planBad = err != nil || !p.OK
		if !m.planBad {
			m.plan = &p
		}
	})
}

// moveEsc is Esc inside Where it runs: one step back.
func (a *App) moveEsc() bool {
	if a.Route != RouteSettings || a.settings.tab != TabRun || a.mv.sub == "" {
		return false
	}
	a.moveUp()
	return true
}

func (a *App) moveUp() {
	if a.mv.sub == "backup" && a.backupUp() {
		return
	}
	a.mv.subDir = -1
	if a.mv.sub == "address" {
		a.mv.sub = "letter"
		return
	}
	a.mv.sub = ""
}

// moveCan: the home can move (it has a door, and is at rest).
func (a *App) moveCan() bool {
	st := moveAt(a.moveHome())
	return st.Known && st.View.Leave() == "idle"
}

// startMove is 开始搬 / Start the move.
func (a *App) startMove() {
	m := &a.mv
	if m.going || strings.TrimSpace(m.address) == "" || strings.TrimSpace(m.code) == "" {
		return
	}
	m.address, m.code = tidyAddress(m.address), tidyCode(m.code)
	m.going = true
	a.moveDo(move.Verb{Do: "go", Address: m.address, Code: m.code})
}

// tidyAddress is an address as a person types it, whole.
func tidyAddress(s string) string {
	s = strings.TrimRight(strings.TrimSpace(s), "/")
	if s != "" && !strings.Contains(s, "://") {
		s = "http://" + s
	}
	return strings.TrimSuffix(s, "/app")
}

func tidyCode(s string) string { return strings.ToUpper(strings.Join(strings.Fields(s), "")) }

// chooseFresh and chooseBring are the first page's two answers. Before there is a Ducter to tell
// (a new Mac), the answer is kept and told as soon as one runs.
func (a *App) chooseFresh() {
	if a.setup.phase == setupChoose {
		a.mv.chose, a.mv.told = "fresh", false
		a.setup.phase = setupChecking
		switch {
		case a.setup.busy: // the check under this page goes on, and leads where it leads
		case a.setup.report.Checks != nil:
			a.checked(false)
		default:
			a.check()
		}
		return
	}
	a.moveDo(move.Verb{Do: "fresh"})
}

func (a *App) chooseBring() {
	a.mv.file, a.mv.yes, a.mv.copying, a.mv.from = false, false, "", fromState{}
	if a.setup.phase == setupChoose {
		// The Ducter that waits for the move needs no AI agent and no name: both come along.
		a.mv.chose, a.mv.told, a.setup.bringing = "bring", false, true
		a.launch()
		return
	}
	a.moveDo(move.Verb{Do: "wait", Address: a.moveAddress()})
}

// chooseCopy opens a backup file.
func (a *App) chooseCopy(name, pass string) {
	a.mv.copying, a.mv.refused = name, false
	a.moveDo(move.Verb{Do: "copy", Name: name, Passphrase: pass})
}

func (a *App) chooseAgain() {
	a.mv.file, a.mv.yes, a.setup.bringing, a.mv.from = false, false, false, fromState{}
	if a.mv.chose == "bring" || a.mv.chose == "backup" {
		a.mv.chose = ""
		if a.Backend != nil && !moveAt(a.moveHome()).Known {
			a.setup.phase = setupChoose
		}
		return
	}
	if v := moveAt(a.moveHome()).View; v.Arrive() != "choose" || v.Broke != nil { // a try that failed is let go of there too
		a.moveDo(move.Verb{Do: "choose"})
	}
}

// moveTask is the task a title names, for its agent's coin ("" harness when none does).
func (a *App) moveTask(title string) *store.Task {
	for _, t := range a.S.Tasks {
		if t.Card != nil && t.Card.Title == title {
			return t
		}
	}
	return nil
}

// moveSignIn opens one sign-in the move left to do, and closes the page: its progress is on the card
// of the computer it runs on.
func (a *App) moveSignIn(id string) {
	a.moveDo(move.Verb{Do: "close"})
	home := a.homeDevice()
	switch {
	case id == "mem":
		a.landOn(TabMemory, "Nowledge Mem")
	case id == "github" && home != nil:
		a.landOn(TabRun, a.L.T("devgh.row"))
		a.startGitLogin(home.ID)
	case home != nil:
		a.agentSetupReq(home, "login", protocol.AgentSetupReq{Harness: id})
		a.OpenDevices()
	default:
		a.OpenDevices()
	}
}

// moveKeys: while a move has the window, no key leads to a place behind it.
func (a *App) moveKeys(c *ui.Context) bool {
	if a.movePage() == "" {
		return false
	}
	if c.Shortcut(0, ui.KeyEscape) {
		switch {
		case a.mv.dead:
			a.mv.dead = false
		case a.mv.file, a.mv.yes:
			a.mv.yes = false
			if a.mv.file {
				a.fileUp()
			}
		case a.movePage() == "new.from", a.movePage() == "new.found":
			a.fromUp()
		}
	}
	return true
}
