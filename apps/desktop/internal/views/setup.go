package views

import (
	"os"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/local"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// Ducter.app's own first run: no terminal. The app checks the Mac
// (`ducter doctor --json`), shows only what blocks with one action each,
// asks the name once, then runs `ducter up --no-desktop` as its child for
// as long as the app is open.

// LocalHome is a Ducter this app itself no longer runs, but which may still be running on this
// Mac (a LaunchAgent from an earlier first run). It reports whether it runs and can stop it
// without starting it (issue #303).
type LocalHome interface {
	Running() bool
	Stop() error
}

// Backend is the Ducter this app runs on this Mac. Nil when the window
// only connects (opened by `ducter up`, or to a Ducter elsewhere).
type Backend interface {
	// Healthy reports whether a Ducter already answers on the port.
	Healthy() bool
	Doctor() (local.Report, error)
	// Start runs Ducter as the app's child; Exited closes when it stops.
	Start() error
	Exited() <-chan struct{}
	// Stopping is true once the app asked it to stop (quitting).
	Stopping() bool
	ExitReason() string
	LogPath() string
	// Background: Ducter outlives the window and the app (a LaunchAgent).
	Background() bool
	// Rest stops Ducter until it is started again.
	Rest() error
	DataDir() string
	// RunInTerminal opens Terminal on one fix command.
	RunInTerminal(id, cmd string) error
	OpenURL(u string) error
	// The one-time offer of `ducter` in Terminal.
	CLIState() local.CLIState
	LinkCLI() error
	// CLIOnPath reports whether ~/.local/bin is on a new Terminal's PATH.
	CLIOnPath() bool

	// Run starts a fix in the background (an official installer, a
	// sign-in); one per id, asking again returns the running one.
	Run(id, cmd string) (*local.Job, error)
	// Job is the latest background fix under id (nil if none).
	Job(id string) *local.Job
	// Cua looks at cua-driver and its two macOS switches.
	Cua(withTools bool) local.CuaState
	// OpenSettings opens a System Settings pane (an x-apple link).
	OpenSettings(link string) error
	// BundleID is the app's bundle id.
	BundleID() string
	// BackgroundFirst: the next Start loads the agent for the first time
	// (macOS then posts its own notice about a background item).
	BackgroundFirst() bool
	// BackgroundBlocked: macOS refused the agent (Login Items › Allow in
	// the Background is off); Ducter runs as the app's child for now.
	BackgroundBlocked() bool
	// BackgroundAllowed asks macOS again whether the agent may run.
	BackgroundAllowed() bool
	// StopChild stops a Ducter running as the app's child.
	StopChild()
}

type setupPhase int

const (
	setupIdle     setupPhase = iota // nothing to do: connected, or not ours
	setupChecking                   // doctor runs
	setupBlocked                    // something required is missing
	setupName                       // the one optional question
	setupStarting                   // ducter up runs; waiting for it to answer
	setupFailed                     // it didn't start, or stopped
	setupResting                    // the person stopped it (Stop Ducter)
	setupReady                      // "All set", after the person fixed something
	setupChoose                     // a new Mac: start fresh, or bring a Ducter here (D1211, mv.go)
)

// Rest stops Ducter on purpose (the app menu's Stop Ducter): every task
// stops, and it stays off, at login too, until Wake.
func (a *App) Rest() {
	if a.Backend == nil || a.setup.phase == setupResting {
		return
	}
	a.setup.phase, a.setup.err = setupResting, ""
	if a.OnResting != nil {
		a.OnResting(true)
	}
	var err error
	a.async(func() { err = a.Backend.Rest() }, func() {
		if err != nil {
			a.setup.phase, a.setup.err = setupFailed, err.Error()
		}
	})
}

// Resting reports whether the person stopped Ducter.
func (a *App) Resting() bool { return a.setup.phase == setupResting }

// Wake starts Ducter again after Rest.
func (a *App) Wake() {
	if a.Backend == nil {
		return
	}
	a.setup.everUp = false
	if a.OnResting != nil {
		a.OnResting(false)
	}
	a.launch()
}

func (a *App) setupResting(c *ui.Context) {
	t := a.T
	name := a.personaName()
	a.avatar(c, theme.Napping, 100)
	a.heading(c, a.L.T("rest.title", name), t.XXL)
	uiText(c, a.L.T("rest.body")).FontSize(t.LG).LineHeight(1.55).TextColor(t.InkSoft)
	if a.button(c, a.L.T("rest.wake", name), btnPrimary, t.ControlLG, t.Surface) {
		a.Wake()
	}
}

// RecheckEvery is how often a blocked Mac is checked again by itself.
const RecheckEvery = 10 * time.Second

type setupState struct {
	phase     setupPhase
	report    local.Report
	err       string
	name      string
	busy      bool // a check is running
	checkedAt time.Time
	wasActive bool
	ran       map[string]time.Time // fixes opened in Terminal
	// relaunched: when a child that stood down for a move was started again (D1211).
	relaunched time.Time
	// bringing: a move comes here (D1211), so nothing waits for what the check finds.
	bringing  bool
	everUp    bool // the child answered once (a later exit is "stopped")
	autoTried bool
	// elsewhere: the person chose a Ducter on another computer while the
	// check ran, so this Mac must not start one (issue #303).
	elsewhere bool
	// nameFocused: the name field took the keyboard once.
	nameFocused bool
	cli         cliOffer
	// Background fixes: which ended jobs were looked at, retried, or
	// failed to start; the sign-in code field.
	settled  map[*local.Job]bool
	retried  map[*local.Job]bool
	jobErr   map[string]string
	codeOpen bool
	code     string
	readyAt  time.Time
	// bgFirst: this start loads the background agent for the first time.
	bgFirst bool
	bg      bgState
}

// async runs work off the UI thread and done on it; inline in tests.
func (a *App) async(work func(), done func()) {
	if a.Win == nil {
		work()
		done()
		return
	}
	go func() {
		work()
		a.Win.Update(done)
	}()
}

// StartLocal begins the app's first run: attach to a Ducter already
// running, else check the Mac and start one.
func (a *App) StartLocal() {
	if a.Backend == nil {
		return
	}
	a.setup.elsewhere = false // an explicit local start: the person is not on the window-only path
	a.setup.phase = setupChecking
	if a.Move.NewHere != nil && a.mv.chose == "" && a.Move.NewHere() {
		a.setup.phase = setupChoose // D1211: from the first frame; the check runs under the page
	}
	var up, standIn, away bool
	a.async(func() {
		h := a.Move
		up = a.Backend.Healthy()
		standIn = !up && h.StandIn != nil && h.StandIn()
		away = !up && !standIn && h.Away != nil && h.Away()
	}, func() {
		if up || standIn {
			a.setup.phase = setupIdle // someone's Ducter is already here; just connect
			if a.Move.Here != nil {
				a.Move.Here.Nudge() // D1211: or it is moving, and says so itself
			}
			if a.RetryNow != nil {
				a.RetryNow()
			}
			return
		}
		if away {
			a.launch() // D1211: what starts there says where Ducter went; it needs no AI agent and no name
			return
		}
		if !a.setup.bringing {
			a.check()
		}
	})
}

// check runs doctor and moves on: blocked, the name, or start.
func (a *App) check() {
	if a.setup.busy {
		return
	}
	a.setup.busy = true
	var r local.Report
	var err error
	a.async(func() { r, err = a.Backend.Doctor() }, func() {
		a.setup.busy = false
		a.setup.checkedAt = a.Now()
		if a.setup.phase == setupChoose || a.setup.bringing {
			a.setup.report = r // D1211: read once the person has chosen
			return
		}
		if err != nil {
			a.setup.phase, a.setup.err = setupFailed, err.Error()
			return
		}
		wasBlocked := a.setup.phase == setupBlocked
		a.setup.report = r
		a.checked(wasBlocked)
	})
}

// checked moves on from what the check said.
func (a *App) checked(wasBlocked bool) {
	r := a.setup.report
	// The person may have said "my Ducter is on another computer" while doctor ran: settle the
	// card for a return, but start nothing on this Mac (issue #303).
	if a.setup.elsewhere || a.conn.firstRun {
		switch {
		case !r.OK:
			a.setup.phase = setupBlocked
		case a.needsName(r):
			a.setup.phase = setupName
		default:
			a.setup.phase = setupIdle
		}
		return
	}
	switch {
	case !r.OK:
		a.setup.phase = setupBlocked
	case wasBlocked:
		// The person just fixed something: a short "All set" first.
		a.setup.phase, a.setup.readyAt = setupReady, a.Now()
		if a.Win == nil {
			a.afterReady() // tests: no frames to wait through
		}
	case a.needsName(r):
		a.setup.phase = setupName
	default:
		a.launch()
	}
}

// needsName: the name is asked once, and not when Nowledge Mem holds the
// identity (it has a name already), as `ducter up` does in a terminal.
func (a *App) needsName(r local.Report) bool {
	if os.Getenv("DUCTER_PERSONA_NAME") != "" || r.Has("nmem") {
		return false
	}
	_, asked := hints.ReadPersona(a.Backend.DataDir())
	return !asked
}

// personaName is the shown partner's name (D568: speakerFor's, so a
// pane's words and its figure are one partner's).
func (a *App) personaName() string { return a.speakerFor(speakShown).Name }

// welcomeName is the name the welcome said, else the name before the
// server says it.
func (a *App) welcomeName() string {
	if a.S.Welcomed && a.S.PersonaName != "" {
		return a.S.PersonaName
	}
	if n := os.Getenv("DUCTER_PERSONA_NAME"); n != "" {
		return n
	}
	if a.Backend != nil {
		if p, _ := hints.ReadPersona(a.Backend.DataDir()); p.Name != "" {
			return p.Name
		}
	}
	return "Ducter"
}

// SaveName answers the name question ("" keeps Ducter) and starts.
func (a *App) SaveName(raw string) {
	name := hints.CleanName(raw)
	if strings.EqualFold(name, "ducter") {
		name = ""
	}
	_ = hints.WritePersona(a.Backend.DataDir(), hints.Persona{Name: name, AskedAt: a.Now().UTC().Format(time.RFC3339)})
	a.launch()
}

// launch starts Ducter and watches it: connect as soon as it answers;
// say so if it stops without being asked to.
func (a *App) launch() {
	a.setup.phase, a.setup.err = setupStarting, ""
	a.setup.bgFirst = a.setup.bgFirst || a.Backend.BackgroundFirst()
	var err error
	a.async(func() { err = a.Backend.Start() }, func() {
		if err != nil {
			a.setup.phase, a.setup.err = setupFailed, err.Error()
			return
		}
		if a.Win == nil {
			return // tests drive the rest
		}
		b := a.Backend // D1211: the window may be on another home before this ends
		exited := b.Exited()
		go func() {
			for i := 0; i < 600; i++ { // up to a minute
				select {
				case <-exited:
					return
				default:
				}
				standIn := a.Move.StandIn != nil && a.Move.StandIn()
				if standIn || b.Healthy() {
					a.Win.Update(func() {
						a.setup.everUp = true
						if standIn {
							a.setup.phase = setupIdle // D1211: it says itself where the move stands
						}
						if a.Move.Here != nil {
							a.Move.Here.Nudge()
						}
						if a.RetryNow != nil {
							a.RetryNow()
						}
					})
					return
				}
				time.Sleep(100 * time.Millisecond)
			}
			// A minute without an answer: say so, with the log.
			a.Win.Update(func() {
				if a.setup.phase == setupStarting && !a.S.Welcomed {
					a.setup.phase, a.setup.err = setupFailed, b.ExitReason()
				}
			})
		}()
		go func() {
			<-exited
			a.Win.Update(func() { a.childExited() })
		}()
	})
}

// childExited: Ducter stopped. Quitting is quiet; anything else shows.
func (a *App) childExited() {
	if a.Backend == nil {
		return // D1211: the window went along with a move; it is on another home now
	}
	if a.Backend.Stopping() {
		return
	}
	if a.moveAway() && a.Now().Sub(a.setup.relaunched) > 5*time.Second {
		// D1211: a home that stood down for its move; what starts next stands in for it.
		a.setup.relaunched = a.Now()
		a.launch()
		return
	}
	a.setup.phase = setupFailed
	a.setup.err = a.Backend.ExitReason()
}

// setupActive reports whether the setup card is what the window shows.
func (a *App) setupActive() bool {
	if a.Backend == nil {
		return false
	}
	if a.setup.phase == setupFailed || a.setup.phase == setupResting {
		return true
	}
	if a.S.Welcomed {
		return false
	}
	if a.setup.phase == setupIdle && a.Failed && !a.setup.autoTried {
		// The Ducter that was here at launch went away before saying
		// welcome: run our own.
		a.setup.autoTried = true
		a.StartLocal()
	}
	return a.setup.phase != setupIdle
}

// setupView is the card of the app's first run.
func (a *App) setupView(c *ui.Context) {
	t := a.T
	a.watchActive(c)
	a.bareChrome(c)
	ui.Column(c).Grow(1).MinHeight(0).Justify(ui.Center).AlignItems(ui.Center).Padding(8, 32, 8+ChromeH, 32).Children(func() {
		card := ui.Column(c.Key("setup")).Width(600).MaxWidthPercent(100).Padding(t.S6, t.S7, t.S6, t.S7).Gap(t.S4).
			Radius(t.RadiusXL).Background(t.Surface).Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color)
		a.enter(c, card)
		card.Children(func() {
			switch a.setup.phase {
			case setupChecking:
				// Ducter just woke up in the title: it's awake now.
				face := theme.Napping
				if a.title.played {
					face = theme.Working
				}
				a.setupWaiting(c, face, a.L.T("setup.checking"), a.L.T("setup.checking.body"))
			case setupStarting:
				name := a.personaName()
				body := "setup.starting.body"
				if a.Backend.Background() {
					body = "setup.starting.bg"
				}
				a.setupWaiting(c, theme.Working, a.L.T("setup.starting", name), a.L.T(body, name))
				a.backgroundNote(c)
			case setupReady:
				a.setupReady(c)
			case setupResting:
				a.setupResting(c)
			case setupBlocked:
				a.setupBlocked(c)
			case setupName:
				a.setupName(c)
			case setupFailed:
				a.setupFailed(c)
			}
			if a.firstRunElsewhereOffered() {
				a.firstRunElsewhere(c)
			}
		})
	})
}

// firstRunElsewhereOffered: the first run may still point this Mac at a home elsewhere.
func (a *App) firstRunElsewhereOffered() bool {
	if a.Pair == nil || a.setup.elsewhere {
		return false
	}
	switch a.setup.phase {
	case setupChecking, setupBlocked, setupName, setupFailed:
		return true
	}
	return false
}

// firstRunElsewhere is the quiet way out of the first run: a window onto a home elsewhere, with
// no AI sign-in and no local Ducter (issue #303).
func (a *App) firstRunElsewhere(c *ui.Context) {
	t := a.T
	ui.Box(c).Height(1).Background(t.LineSoft).Margin(4, 0)
	row := a.textRow(c, t.ControlMD)
	row.Children(func() {
		if a.button(c, a.L.T("firstrun.elsewhere"), btnText, t.ControlMD, t.Surface) {
			a.connectFirstRun()
		}
	})
}

func (a *App) setupWaiting(c *ui.Context, p theme.Presence, title, body string) {
	t := a.T
	a.avatar(c, p, 120)
	ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
		a.heading(c, title, t.XXL).Grow(1).MinWidth(0)
	})
	uiText(c, body).FontSize(t.LG).LineHeight(1.55).TextColor(t.InkSoft)
}

// watchActive checks a blocked Mac again when the person comes back to
// the window (from Terminal, most likely), and every RecheckEvery.
func (a *App) watchActive(c *ui.Context) {
	active := c.WindowActive()
	back := active && !a.setup.wasActive
	a.setup.wasActive = active
	if a.setup.phase != setupBlocked || a.setup.busy {
		return
	}
	if back && a.Now().Sub(a.setup.checkedAt) > 2*time.Second {
		a.check()
		return
	}
	every := RecheckEvery
	if a.signingIn() {
		every = SigninRecheck // the browser may finish any second
	}
	if left := a.setup.checkedAt.Add(every).Sub(a.Now()); left > 0 {
		c.After(left)
	} else {
		a.check()
	}
}

func (a *App) setupBlocked(c *ui.Context) {
	t := a.T
	blocking := a.setup.report.Blocking()
	if a.Backend != nil && allInApp(blocking) {
		a.setupOptions(c, blocking)
		return
	}
	face := theme.NeedsYou
	if a.anyFixRunning() {
		face = theme.Working // installing, or waiting on the browser
	}
	a.avatar(c, face, 100)
	title := a.L.T("setup.blocked")
	if len(blocking) > 1 {
		title = a.L.T("setup.blocked.many", len(blocking))
	}
	a.heading(c, title, t.XXL)
	uiText(c, a.L.T("setup.blocked.body")).FontSize(t.LG).LineHeight(1.55).TextColor(t.InkSoft)
	var fixable []local.Check
	for _, k := range blocking {
		if k.Action != "" && a.Backend != nil {
			fixable = append(fixable, k)
		}
	}
	if len(fixable) > 0 {
		a.optionRows(c, fixable)
	}
	if !a.setup.report.HarnessReady {
		a.setupKeyRow(c) // D298: no subscription needed
	}
	for _, k := range blocking {
		k := k
		if k.Action != "" && a.Backend != nil {
			continue
		}
		ui.Column(c.Key("fix:"+k.ID)).Gap(t.S3).Padding(t.S4, t.S4).Radius(t.RadiusLG).Background(t.SurfaceSunken).Children(func() {
			ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
				uiText(c, k.Label).FontSize(t.MD).FontWeight(800)
				uiText(c, k.Detail).FontSize(t.MD).TextColor(t.InkSoft).Grow(1).MinWidth(0)
			})
			if k.Fix == "" {
				return
			}
			if strings.HasPrefix(k.Fix, "http") {
				if a.button(c, a.L.T("setup.open"), btnSecondary, t.ControlMD, t.SurfaceSunken) {
					_ = a.Backend.OpenURL(k.Fix)
				}
				return
			}
			a.commandBoxSized(c, k.Fix, 14)
			ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
				label := a.L.T("setup.run")
				if at, ok := a.setup.ran[k.ID]; ok && a.Now().Sub(at) < 4*time.Second {
					label = a.L.T("setup.ran")
					c.After(4*time.Second - a.Now().Sub(at))
				}
				if a.button(c, label, btnPrimary, t.ControlMD, t.SurfaceSunken) {
					if a.setup.ran == nil {
						a.setup.ran = map[string]time.Time{}
					}
					a.setup.ran[k.ID] = a.Now()
					_ = a.Backend.RunInTerminal(k.ID, k.Fix)
				}
			})
		})
	}
	if later := a.setup.report.Later(); len(later) > 0 {
		var names []string
		for _, k := range later {
			if k.ID == "codex" && !a.setup.report.HarnessReady && k.Action != "" {
				continue // offered above
			}
			names = append(names, k.Label)
		}
		sep := a.L.T("words.sep")
		if len(names) > 0 {
			uiText(c, a.L.T("setup.later", strings.Join(names, sep))).FontSize(t.SM).TextColor(t.InkMuted)
		}
	}
	ui.Box(c).Height(1).Background(t.LineSoft).Margin(4, 0)
	ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
		uiText(c, a.L.T("setup.auto")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5).Grow(1).MinWidth(0)
		label := a.L.T("setup.recheck")
		if a.setup.busy {
			label = a.L.T("setup.rechecking")
		}
		if a.button(c, label, btnSecondary, t.ControlMD, t.Surface) && !a.setup.busy {
			a.check()
		}
	})
}

func (a *App) setupName(c *ui.Context) {
	t := a.T
	a.avatar(c, theme.Idle, 120)
	title, body := a.L.T("setup.name.title", "Ducter"), a.L.T("setup.name.body")
	if a.mv.chose == "fresh" { // D1211: it said hello on the page before
		title, body = a.L.T("mv.new.name"), a.L.T("mv.new.name.body")
	}
	a.heading(c, title, t.XXL)
	uiText(c, body).FontSize(t.LG).LineHeight(1.55).TextColor(t.InkSoft)
	submit := func() { a.SaveName(a.setup.name) }
	in := ui.TextInput(c.Key("input:name"), &a.setup.name).Placeholder("Ducter").Label(a.L.T("setup.name.body")).
		FontSize(t.LG).Padding(t.S3, t.S4).Radius(t.RadiusSM).Background(t.SurfaceSunken).Border(1, t.LineSoft).
		OnSubmit(submit)
	if !a.setup.nameFocused {
		in.Focus()
		a.setup.nameFocused = true
	}
	ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Margin(4, 0, 0, 0).Children(func() {
		if a.button(c, a.L.T("setup.name.ok"), btnPrimary, t.ControlLG, t.Surface) {
			submit()
		}
		if a.button(c, a.L.T("setup.name.keep", "Ducter"), btnText, t.ControlLG, t.Surface) {
			a.SaveName("")
		}
	})
}

func (a *App) setupFailed(c *ui.Context) {
	t := a.T
	a.avatar(c, theme.Napping, 100)
	key := "setup.failed"
	if a.setup.everUp {
		key = "setup.stopped"
	}
	a.heading(c, a.L.T(key, a.personaName()), t.XXL)
	if a.setup.err != "" {
		uiText(c, a.L.T("setup.failed.body")).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
		uiText(c, a.setup.err).Font(t.Mono).FontSize(t.MonoSM).LineHeight(1.5).TextColor(t.InkSoft).
			Padding(t.S3, t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).Selectable()
	}
	uiText(c, a.L.T("setup.failed.log", tildeHome(a.Backend.LogPath()))).FontSize(t.SM).TextColor(t.InkMuted).Selectable()
	if a.button(c, a.L.T("setup.retry"), btnPrimary, t.ControlLG, t.Surface) {
		a.setup.everUp = false
		a.StartLocal()
	}
}

// tildeHome shows a path under the home folder as ~/…
func tildeHome(p string) string {
	if home, err := os.UserHomeDir(); err == nil && home != "" && strings.HasPrefix(p, home+"/") {
		return "~" + p[len(home):]
	}
	return p
}

// ---------- the one-time offer of `ducter` in Terminal ----------

type cliOffer struct {
	shown  bool   // decided to show it this session
	closed bool   // answered and put away, this session
	result string // "", "done", "path", "other", or an error
}

// cliOfferLine asks once, after the partner has answered for the first
// time (the person has seen it work): put `ducter` on PATH too?
func (a *App) cliOfferLine(c *ui.Context) {
	if a.Backend == nil || a.firstDone != nil && !a.firstDone.at.IsZero() {
		return
	}
	o := &a.setup.cli
	if o.closed {
		return
	}
	if !o.shown {
		if a.Local.CLIOffer() != "" || !a.partnerSpoke() || a.Backend.CLIState() != local.CLINone {
			return
		}
		o.shown = true
	}
	t := a.T
	glyph := func() { a.glyph(c, 24, drawPrompt(t.InkSoft)) }
	a.aboveComposer(c, func() {
		switch o.result {
		case "":
			a.notice(c, "clioffer", noticeInfo, glyph, func() {
				uiText(c, a.L.T("cli.offer")).FontSize(t.SM).FontWeight(700)
				uiText(c, a.L.T("cli.offer.body")).FontSize(t.XS).LineHeight(1.45).TextColor(t.InkMuted)
			}, func() {
				if a.button(c, a.L.T("cli.offer.yes"), btnPrimary, t.ControlSM, t.Surface) {
					a.linkCLI()
					// Done is said once, in passing; only what still
					// needs the person (a line to run, an error) stays.
					switch o.result {
					case "done":
						c.Toast(a.L.T("cli.done"))
						o.closed = true
					case "other":
						c.Toast(a.L.T("cli.other"))
						o.closed = true
					}
				}
				if a.button(c, a.L.T("cli.offer.no"), btnText, t.ControlSM, t.Surface) {
					a.Local.SetCLIOffer("declined")
					o.closed = true
				}
			})
		case "path":
			a.notice(c, "clioffer", noticeInfo, glyph, func() {
				uiText(c, a.L.T("cli.done.path")).FontSize(t.SM).LineHeight(1.45).TextColor(t.InkSoft)
			}, func() {
				if a.button(c, a.L.T("cli.ok"), btnText, t.ControlSM, t.Surface) {
					o.closed = true
				}
			})
			ui.Box(c).Height(t.S2)
			a.commandBoxSized(c, local.PathLine(local.LinkDir()), t.SM)
			ui.Box(c).Height(t.S2)
		default:
			a.notice(c, "clioffer", noticeAlert, glyph, func() {
				uiText(c, a.L.T("cli.failed", o.result)).FontSize(t.SM).LineHeight(1.45).TextColor(t.Failed.Ink)
			}, func() {
				if a.button(c, a.L.T("cli.ok"), btnText, t.ControlSM, t.Surface) {
					o.closed = true
				}
			})
		}
	})
}

// linkCLI answers yes: link ~/.local/bin/ducter to this app's CLI.
func (a *App) linkCLI() {
	o := &a.setup.cli
	err := a.Backend.LinkCLI()
	switch {
	case err == local.ErrNotLinked:
		o.result = "other"
	case err != nil:
		o.result = err.Error()
		return // not remembered: it can be offered again next time
	case a.Backend.CLIOnPath():
		o.result = "done"
	default:
		o.result = "path"
	}
	a.Local.SetCLIOffer("linked")
}

// partnerSpoke reports whether the conversation holds a partner message.
func (a *App) partnerSpoke() bool {
	for _, e := range a.S.Channel {
		if e.AI != nil || e.Job != nil && e.Job.Ack != nil {
			return true
		}
	}
	return false
}

// allInApp: every blocking fix runs from the window (nothing to do in
// Terminal).
func allInApp(blocking []local.Check) bool {
	for _, k := range blocking {
		if k.Action == "" {
			return false
		}
	}
	return len(blocking) > 0
}
