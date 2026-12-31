package views

// D1211: a move's pages. Every one stands in the same frame (moveFrame): the figure, its one sentence and
// the card under it keep their place from the first step to the last, and only what is in them changes.

import (
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/move"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// moveCardW is the width of the one card and of the sentences above it.
const moveCardW = 520

// moveFace is the figure's box, and moveTall the height the fullest page takes: every page stands where
// that one would, so nothing moves from one to the next.
const (
	moveFace = 148
	moveTall = 664
	// moveNames is how many lines the tasks that wrap up take at most.
	moveNames = 3
)

// movePageIs is what the frame shows for one state.
type movePageIs struct {
	face  theme.Presence
	title string
	leads []string
	// body is under the sentences: the card, then the ways on.
	body func()
	// back is the way back to the first page.
	back func()
	// key: what fades in when it changes; the states of one page share it.
	key string
	// busy: something goes on by itself.
	busy bool
}

// mvT is a.L.T with each name, time or size padded from the Chinese around it.
func (a *App) mvT(key string, args ...string) string {
	in := make([]any, len(args))
	for i, s := range args {
		in[i] = a.pad(s)
	}
	s := strings.TrimSpace(a.L.T(key, in...))
	for strings.Contains(s, "  ") {
		s = strings.ReplaceAll(s, "  ", " ")
	}
	for _, p := range []string{"，", "。", "；", "："} {
		s = strings.ReplaceAll(s, " "+p, p)
		s = strings.ReplaceAll(s, p+" ", p)
	}
	return s
}

// moveSize is a size as a person reads it.
func moveSize(n int64) string {
	const mb = 1 << 20
	switch {
	case n >= 1<<30:
		return fmt.Sprintf("%.1f GB", float64(n)/(1<<30))
	case n >= mb:
		return fmt.Sprintf("%d MB", (n+mb/2)/mb)
	}
	return "1 MB"
}

func moveCount(n int64) string {
	s := fmt.Sprint(n)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return s
}

// moveHereName is the computer being left, inside a sentence.
func (a *App) moveHereName() string {
	if a.Backend != nil {
		return a.L.T("device.local.inline")
	}
	if h := a.homeElsewhere(); h != "" {
		return h
	}
	return a.L.T("mv.old")
}

// moveView is the window while a move has it.
func (a *App) moveView(c *ui.Context, pg string) {
	t := a.T
	st := moveAt(a.moveHome())
	if pg == "new.choose" {
		a.bareChrome(c)
		a.moveChoose(c)
		return
	}
	p := a.movePageOf(c, pg, st)
	switch {
	case p.back != nil:
		a.bareChromeBack(c, "move-again", a.L.T("mv.new.again"), p.back)
	case strings.HasPrefix(pg, "new.") || pg == "arrived" && a.Backend != nil:
		a.bareChrome(c)
	default:
		a.chrome(c, "move", func() { a.chromeTitle(c, "Ducter") }, nil)
	}
	_, h := c.Size()
	ui.Scroll(c.Key("move-scroll")).Grow(1).MinHeight(0).Children(func() {
		ui.Column(c.Key("move-frame")).AlignItems(ui.Center).Gap(t.S4).Padding(max(t.S4, (h-ChromeH-moveTall)/2), t.S6, t.S6, t.S6).Children(func() {
			// The figure has air drawn round it: its place is taken in, so it stands on its title.
			ui.Box(c.Key("move-face")).Margin(-moveFace*0.12, 0, -moveFace*0.2, 0).Children(func() { a.avatar(c, p.face, moveFace) })
			ui.Column(c.Key("move-words")).Width(moveCardW).MaxWidthPercent(100).AlignItems(ui.Center).Gap(t.S2).Children(func() {
				a.heading(c, keepClauses(p.title), t.XXL).TextAlign(ui.Center).Role(ui.RoleStatus)
				// Two lines are kept for the sentence, so the card under it stands still when it is one.
				lead := ui.Column(c.Key("move-lead:" + p.key))
				if len(p.leads) > 0 {
					lead.MinHeight(2 * t.MD * a.leading(1.55))
				}
				lead.Gap(t.S2).AlignItems(ui.Center).Children(func() {
					for i, s := range p.leads {
						uiText(c.Key(i), keepClauses(autospace(s))).FontSize(t.MD).LineHeight(a.leading(1.55)).TextColor(t.InkSoft).TextAlign(ui.Center)
					}
				})
			})
			body := ui.Column(c.Key("move-body:" + p.key)).Width(moveCardW).MaxWidthPercent(100).AlignItems(ui.Stretch).Gap(t.S4)
			a.routeEnter(c, body)
			body.Children(func() {
				if p.body != nil {
					p.body()
				}
				a.moveQuietLine(c, st, p.busy)
			})
		})
	})
}

// moveQuietLine says so once the port has been silent for longer than a change of hands takes.
func (a *App) moveQuietLine(c *ui.Context, st move.State, busy bool) {
	t := a.T
	if st.QuietSince.IsZero() {
		return
	}
	if left := moveQuiet - a.Now().Sub(st.QuietSince); left > 0 {
		c.After(left)
		return
	}
	a.notice(c, "move-quiet", noticeInfo, nil, func() {
		uiText(c, keepClauses(a.L.T("mv.quiet"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft)
	}, func() {
		if a.button(c, a.L.T("mv.quiet.again"), btnSecondary, t.ControlSM, t.Bg) {
			if a.Backend != nil {
				a.StartLocal()
			}
			if d := a.moveHome(); d != nil {
				d.Nudge()
			}
		}
	})
}

// moveActs is a line of ways on, centred under the card.
func (a *App) moveActs(c *ui.Context, buttons func()) {
	ui.Row(c).Justify(ui.Center).AlignItems(ui.Center).Gap(a.T.S3).Wrap().Children(buttons)
}

// moveCard is the one white card.
func (a *App) moveCard(c *ui.Context, key string, pad bool, body func()) {
	t := a.T
	a.settings.rows = 0
	card := ui.Column(c.Key("move-card:"+key)).Radius(t.RadiusLG).Background(t.Surface).Clip().
		Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color)
	if pad {
		card.Padding(t.S4, t.S5, t.S5, t.S5).Gap(t.S4)
	}
	card.Children(body)
}

// moveWait is the line beside a wait: the shared spinner and what goes on.
func (a *App) moveWait(c *ui.Context, text string) {
	t := a.T
	ui.Row(c.Key("move-wait")).Justify(ui.Center).AlignItems(ui.Center).Gap(t.S2).Role(ui.RoleStatus).Children(func() {
		ui.Box(c).Size(14, 14).Shrink(0).Center().AccessHidden(true).Children(func() { ui.Spinner(c).Size(12, 12) })
		uiText(c, autospace(text)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Shrink(1).MinWidth(0)
	})
}

// moveField is one labelled line to type a code or an address in, and what is wrong with it.
func (a *App) moveField(c *ui.Context, key, label string, v *string, hint, wrong string, submit func()) {
	a.moveFieldNote(c, key, label, v, hint, wrong, "", false, submit)
}

// moveFieldNote is moveField with a line under it while nothing is wrong; secret, what is typed never shows.
func (a *App) moveFieldNote(c *ui.Context, key, label string, v *string, hint, wrong, note string, secret bool, submit func()) (in ui.Element) {
	t := a.T
	ui.Column(c.Key("move-field:" + key)).Gap(t.S1).MinWidth(0).Children(func() {
		uiText(c, label).FontSize(t.SM).FontWeight(700).TextColor(t.InkMuted).AccessHidden(true)
		in = a.lineFieldW(c, "mv:"+key, label, v, hint, false, 0, submit).Font(t.Mono).Grow(0)
		if wrong != "" && !in.Focused() {
			in.Border(1.5, t.Failed.Dot)
		}
		if secret {
			in.Password()
		}
		a.moveWrong(c, wrong)
		if wrong == "" && note != "" {
			uiText(c.Key("note"), keepClauses(autospace(note))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
		}
	})
	return in
}

func (a *App) moveWrong(c *ui.Context, text string) {
	if strings.TrimSpace(text) == "" {
		return
	}
	t := a.T
	uiText(c.Key("wrong"), keepClauses(autospace(text))).FontSize(t.SM).FontWeight(600).LineHeight(a.leading(1.5)).TextColor(t.Failed.Ink).Role(ui.RoleAlert)
}

// moveWhys are the reasons with words of their own; a newer Ducter's reads as "it didn't work".
var moveWhys = map[string]bool{"wrong_code": true, "expired": true, "unreachable": true, "not_home_network": true, "older": true, "broke_off": true, "damaged": true, "other_runs": true}

// moveWhy is why the last try ended, from the side it was started on.
func (a *App) moveWhy(b *move.Broke) string {
	switch {
	case b == nil:
		return ""
	case b.Why == "no_space" && b.Here:
		return a.mvT("mv.why.no_space.here", moveSize(b.Need), moveSize(b.Free))
	case b.Why == "no_space":
		return a.mvT("mv.why.no_space", moveSize(b.Need), moveSize(b.Free))
	case moveWhys[b.Why]:
		return a.L.T("mv.why." + b.Why)
	}
	return a.L.T("mv.why.failed")
}

// movePageOf is every page but the first: a state of the door in, words and controls out.
func (a *App) movePageOf(c *ui.Context, pg string, st move.State) movePageIs {
	switch {
	case strings.HasPrefix(pg, "new."):
		return a.moveNewPage(c, pg, st)
	case pg == "arrived":
		return a.moveArrived(c, st)
	}
	return a.moveOldPage(c, pg, st)
}

// ---------- the computer being left ----------

func (a *App) moveOldPage(c *ui.Context, pg string, st move.State) movePageIs {
	t := a.T
	m := &a.mv
	l := st.View.Leaving
	if l == nil {
		l = &move.Leaving{At: "gone", Taken: true} // the window is on its way to the new one
	}
	here := a.moveHereName()
	switch pg {
	case "held":
		return a.moveHeld(c, st, here)
	case "stay":
		return movePageIs{key: pg, face: theme.Working, busy: true, title: a.mvT("mv.stay", here), leads: []string{a.L.T("mv.stay.lead")}}
	case "untaken":
		return movePageIs{key: pg, face: theme.Waiting, title: a.L.T("mv.untaken"), leads: []string{a.L.T("mv.untaken.lead")}, body: func() {
			if l.Code != "" {
				a.moveCard(c, "code", true, func() { a.codeToCopy(c, "mv-release", l.Code, false, t.Surface) })
			}
			a.moveActs(c, func() {
				if a.button(c, a.L.T("mv.untaken.dead"), btnText, t.ControlMD, t.Bg) {
					m.dead = true
				}
			})
		}}
	case "dead":
		door := a.moveHome()
		if a.movedFromHere() {
			door = a.Move.Here
			if x := door.State().View.Leaving; x != nil {
				l = x
			}
		}
		return movePageIs{key: pg, face: theme.Waiting, title: a.L.T("mv.dead"),
			leads: []string{a.mvT("mv.dead.lead", a.when(a.letGoAt(l))), a.L.T("mv.dead.why")}, body: func() {
				a.moveActs(c, func() {
					if a.button(c, a.L.T("mv.dead.go"), btnPrimary, t.ControlMD, t.Bg) {
						m.leaveRuns = false
						door.Do(move.Verb{Do: "other_gone"})
					}
					if a.button(c, a.L.T("mv.dead.wait"), btnText, t.ControlMD, t.Bg) {
						m.dead = false
					}
				})
			}}
	case "runs":
		at := ""
		b := st.View.Broke
		if a.movedFromHere() {
			b = a.Move.Here.State().View.Broke
		}
		if b != nil {
			at = b.Address
		}
		lead := a.L.T("mv.runs.lead.any")
		if at != "" {
			lead = a.mvT("mv.runs.lead", at)
		}
		return movePageIs{key: pg, face: theme.NeedsYou, title: a.L.T("mv.runs"), leads: []string{lead}, body: func() {
			a.moveActs(c, func() {
				if a.button(c, a.L.T("mv.back.row"), btnPrimary, t.ControlMD, t.Bg) {
					a.moveToBack()
				}
				if a.button(c, a.L.T("mv.runs.leave"), btnText, t.ControlMD, t.Bg) {
					m.leaveRuns, m.dead = true, false
				}
			})
		}}
	case "link":
		return movePageIs{key: pg, face: theme.Done, title: a.L.T("mv.gone"), leads: []string{a.L.T("mv.gone.link")}, body: func() {
			a.moveActs(c, func() {
				if a.Pair != nil && a.button(c, a.L.T("mv.gone.link.go"), btnPrimary, t.ControlMD, t.Bg) {
					a.connectElsewhere()
					if l.Address != "" {
						a.conn.address = l.Address
					}
				}
			})
		}}
	}
	return a.moveMoving(c, l, here)
}

// moveMoving is the move itself: four steps in one card that stays where it is.
func (a *App) moveMoving(c *ui.Context, l *move.Leaving, here string) movePageIs {
	t := a.T
	m := &a.mv
	at := map[string]int{"finishing": 0, "packing": 1, "sending": 2, "checking": 2, "gone": 3}[l.At]
	lines := [4]string{}
	switch {
	case at == 0 && len(l.Running) == 1:
		lines[0] = a.L.T("mv.step.finish.one")
	case at == 0 && len(l.Running) > 1:
		lines[0] = a.L.T("mv.step.finish.n", len(l.Running))
	case at == 1:
		lines[1] = a.L.T("mv.step.pack.line")
	case l.At == "checking":
		lines[2] = a.L.T("mv.step.send.check")
	case at == 2 && l.Quiet:
		lines[2] = a.L.T("mv.step.send.quiet")
	case at == 2:
		lines[2] = a.L.T("mv.step.send.line", moveSize(l.Sent), moveSize(l.Size))
	case at == 3:
		lines[3] = a.L.T("mv.step.go.line")
	}
	if at == 3 {
		c.After(moveLetGo / 5)
	}
	title := a.L.T("mv.moving")
	if m.toBack {
		title = a.L.T("mv.moving.back")
	}
	return movePageIs{key: "moving", face: theme.Working, busy: true, title: title, leads: []string{a.L.T("mv.moving.lead")}, body: func() {
		a.moveCard(c, "steps", true, func() {
			for i, k := range []string{"mv.step.finish", "mv.step.pack", "mv.step.send", "mv.step.go"} {
				look, state := "later", a.L.T("mv.state.later")
				switch {
				case i < at:
					look, state = "done", a.L.T("mv.state.done")
				case i == at:
					look, state = "busy", a.L.T("mv.state.now")
				}
				var aside func()
				if i == 0 && at == 0 && len(l.Running) > 0 {
					aside = func() { a.moveRunning(c, l.Running) }
				}
				if i == 2 && at == 2 {
					aside = func() {
						f := 1.0
						if l.At == "sending" {
							f = 0
							if l.Size > 0 {
								f = float64(l.Sent) / float64(l.Size)
							}
						}
						a.progressWide(c, "move", a.L.T("mv.step.send"), f)
					}
				}
				a.setupStep(c, i+1, look, a.L.T(k), lines[i], state, aside)
			}
		})
		// The place of the way out is kept once there is none, so nothing under the card jumps.
		ui.Column(c.Key("move-stop")).MinHeight(t.ControlMD).Children(func() {
			if at >= 3 {
				return
			}
			a.moveActs(c, func() {
				if m.stopping {
					a.busyButton(c, a.L.T("mv.stop.asked"), "", t.ControlMD, t.Bg)
					return
				}
				if a.button(c, a.mvT("mv.stop", here), btnText, t.ControlMD, t.Bg) {
					m.stopping = true
					a.moveDo(move.Verb{Do: "stay"})
				}
			})
		})
	}}
}

// moveRunning is the work that is still going, and the way not to wait for it: at ten minutes the move goes on
// without it by itself.
func (a *App) moveRunning(c *ui.Context, running []string) {
	t := a.T
	ui.Column(c.Key("running")).Gap(t.S2).AlignItems(ui.Start).Children(func() {
		ui.Column(c.Key("names")).Gap(t.S1).AlignSelf(ui.Stretch).Children(func() {
			shown := running
			if len(running) > moveNames {
				shown = running[:moveNames-1]
			}
			for i, name := range shown {
				uiText(c.Key(i), name).FontSize(t.SM).FontWeight(600).LineHeight(a.leading(1.5)).TextColor(t.InkSoft).SingleLine()
			}
			if n := len(running) - len(shown); n > 0 {
				uiText(c, a.mvT("mv.step.finish.more", fmt.Sprint(n))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
			}
		})
		ui.Row(c.Key("now")).Gap(t.S3).AlignItems(ui.Center).AlignSelf(ui.Stretch).Children(func() {
			if a.mv.nowAsked {
				a.busyButton(c, a.L.T("mv.step.finish.now"), "", t.ControlSM, t.Surface)
			} else if a.button(c, a.L.T("mv.step.finish.now"), btnSecondary, t.ControlSM, t.Surface) {
				a.mv.nowAsked = true
				a.moveDo(move.Verb{Do: "go_now"})
			}
			uiText(c, keepClauses(a.L.T("mv.step.finish.now.line"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Grow(1).Basis(0).MinWidth(0)
		})
	})
}

// moveHeld is a try that ended after it had stopped: nothing is lost, and both ways on are fine.
func (a *App) moveHeld(c *ui.Context, st move.State, here string) movePageIs {
	t := a.T
	m := &a.mv
	title, lead, wrong, addrWrong := a.L.T("mv.held"), a.mvT("mv.held.lead", here), "", ""
	if b := st.View.Broke; b != nil {
		switch b.Why {
		case "damaged":
			title, lead = a.L.T("mv.held.damaged"), a.mvT("mv.held.damaged.lead", here)
		case "no_space":
			title, lead = a.L.T("mv.held.no_space"), a.mvT("mv.held.no_space.lead", moveSize(b.Need), moveSize(b.Free), here)
			if b.Here {
				title, lead = a.L.T("mv.held.no_space.here"), a.mvT("mv.held.no_space.here.lead", moveSize(b.Need), moveSize(b.Free), here)
			}
		case "wrong_code", "expired":
			wrong = a.moveWhy(b)
		case "unreachable", "not_home_network", "older", "other_runs":
			addrWrong = a.moveWhy(b)
		}
		if m.address == "" {
			m.address = b.Address
		}
	}
	return movePageIs{key: "held", face: theme.NeedsYou, title: title, leads: []string{lead}, body: func() {
		a.moveCard(c, "again", true, func() {
			// Known from the last try; after a restart of the app it is asked for.
			a.moveField(c, "again-address", a.L.T("mv.address"), &m.address, "http://192.168.1.20:7777", addrWrong, a.startMove)
			a.moveField(c, "again-code", a.L.T("mv.held.code"), &m.code, "ABCD-EFGH-JKMN", wrong, a.startMove)
		})
		a.moveUnsent(c, st)
		a.moveActs(c, func() {
			if m.going {
				a.busyButton(c, a.L.T("mv.addr.asking"), "", t.ControlMD, t.Bg)
			} else if a.buttonForState(c, a.L.T("mv.held.again"), "", btnPrimary, t.ControlMD, t.Bg, strings.TrimSpace(m.code) == "" || strings.TrimSpace(m.address) == "") {
				a.startMove()
			}
			if m.stopping {
				a.busyButton(c, a.L.T("mv.stop.asked"), "", t.ControlMD, t.Bg)
			} else if a.button(c, a.mvT("mv.held.stay", here), btnSecondary, t.ControlMD, t.Bg) {
				m.stopping = true
				a.moveDo(move.Verb{Do: "stay"})
			}
		})
	}}
}

// moveUnsent says a press nobody heard.
func (a *App) moveUnsent(c *ui.Context, st move.State) {
	if st.Unsent {
		a.moveWrong(c, a.L.T("mv.unsent"))
	}
}

// ---------- arrived ----------

func (a *App) moveArrived(c *ui.Context, st move.State) movePageIs {
	t := a.T
	r := st.View.Arriving
	if r == nil {
		r = &move.Arriving{}
	}
	came := a.Backend == nil && a.movedFromHere() // this window came along
	redo := r.Redo
	if a.mv.cameBack {
		redo = nil // back on the computer that has them all
	}
	// What it thinks with comes first: nothing answers before that one is signed in.
	first := -1
	brain := a.brain().Harness
	for i, x := range redo {
		if x.ID != "github" && x.ID != "mem" && (first < 0 || x.ID == brain) {
			first = i
		}
	}
	if first > 0 {
		redo = append([]move.Redo{redo[first]}, append(append([]move.Redo{}, redo[:first]...), redo[first+1:]...)...)
	}
	thinks := first >= 0
	tile := func(x move.Redo) func() {
		switch x.ID {
		case "github":
			return a.brandTile(c, "github", false)
		case "mem":
			return a.brandTile(c, "nowledge-mem", false)
		}
		return a.agentTile(c, x.ID, false)
	}
	signIn := func(x move.Redo, kind btnKind) func() {
		return func() {
			if a.buttonFor(c, a.L.T("mv.signin"), x.Name, kind, t.ControlSM, t.Surface) {
				a.moveSignIn(x.ID)
			}
		}
	}
	if came {
		stay := a.L.T("mv.gone.stay.line")
		if a.Move.WithApp {
			stay = a.L.T("mv.gone.stay.app")
		}
		return movePageIs{key: "gone", face: theme.Done, title: a.L.T("mv.gone"), leads: []string{a.mvT("mv.gone.lead", moveCount(r.Entries))}, body: func() {
			a.moveCard(c, "gone", false, func() {
				if thinks {
					line := a.L.T("mv.gone.first.line.only")
					switch n := len(redo) - 1; {
					case n == 1:
						line = a.L.T("mv.gone.first.line.one")
					case n > 1:
						line = a.L.T("mv.gone.first.line", n)
					}
					a.tileRow(c, "first", tile(redo[0]), a.mvT("mv.gone.first", redo[0].Name), line, signIn(redo[0], btnPrimary))
				}
				a.tileRow(c, "stay", a.clayTile(c, "laptop_awake", false), a.L.T("mv.gone.stay"), stay, nil)
			})
			a.moveActs(c, func() {
				if a.button(c, a.L.T("mv.gone.talk"), btnText, t.ControlMD, t.Bg) {
					a.Route, a.mv.sub = RouteConversation, ""
					a.moveDo(move.Verb{Do: "close"})
				}
			})
		}}
	}
	title, key, of, still := a.L.T("mv.new.arrived"), "mv.new.arrived.lead", moveCount(r.Entries), "arr.moved.less.how"
	if r.Copy {
		title, key, of, still = a.L.T("mv.new.back"), "mv.new.back.lead", a.when(store.ParseTime(r.AsOf)), "arr.back.less.how"
	}
	if !r.Whole {
		key += ".less"
	}
	lead := a.mvT(key, of)
	if len(redo) > 0 {
		if !a.L.Han() {
			lead += " "
		}
		lead += a.L.T("mv.new.redo")
	}
	return movePageIs{key: "arrived", face: theme.Done, title: title, leads: []string{lead}, body: func() {
		a.moveLess(c, r.Without, !r.Copy, still)
		more := ""
		if r.Without == nil {
			more = a.L.T("arr.back.less.how")
		}
		a.moveLost(c, r.Missing, more)
		a.moveOlder(c, r.Older)
		for _, x := range a.flawsSaid(nil, &protocol.Left{Came: r.Came, Damaged: r.Damaged}, nil, nil) {
			open := a.mv.from.rest[x.id]
			a.moveNames(c, x.id, x.title, x.how, x.names, &open)
			if a.mv.from.rest == nil {
				a.mv.from.rest = map[string]bool{}
			}
			a.mv.from.rest[x.id] = open
		}
		if x := r.Aside; x != nil {
			t := a.T
			a.notice(c, "move-aside", noticeInfo, nil, func() {
				uiText(c, keepClauses(a.L.T("arr.aside"))).FontSize(t.SM).FontWeight(700).LineHeight(a.leading(1.5)).TextColor(t.Ink)
				uiText(c, keepClauses(a.bkT("arr.aside.how", a.asideSaid(x.What)))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft)
				uiText(c, x.At).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Selectable()
			}, nil).Padding(t.S3, t.S5)
		}
		if len(redo) > 0 {
			a.group(c, "redo", a.L.T("mv.plan.redo"), "", func() {
				for i, x := range redo {
					kind, line := btnSecondary, ""
					if i == 0 && thinks {
						kind, line = btnPrimary, a.L.T("mv.new.arrived.first")
					}
					a.tileRow(c, "redo:"+x.ID, tile(x), x.Name, line, signIn(x, kind))
				}
			})
		}
		if !r.Copy { // a backup lets no phone know where it is
			uiText(c, keepClauses(a.L.T("mv.new.arrived.phone"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).TextAlign(ui.Center)
		}
		a.moveActs(c, func() {
			label, kind := a.L.T("mv.new.arrived.later"), btnText
			if len(redo) == 0 {
				label, kind = a.L.T("mv.new.talk"), btnPrimary
			}
			if a.button(c, label, kind, t.ControlMD, t.Bg) {
				a.Route = RouteConversation
				a.moveDo(move.Verb{Do: "close"})
			}
		})
	}}
}

// ---------- the new computer ----------

// moveChoose is a new Ducter's one page: two ways to start.
func (a *App) moveChoose(c *ui.Context) {
	t := a.T
	_, h := c.Size()
	ui.Scroll(c.Key("move-choose")).Grow(1).MinHeight(0).Children(func() {
		col := ui.Column(c.Key("choose")).AlignItems(ui.Center).Gap(t.S3).Padding(max(t.S5, (h-ChromeH)*0.14), t.S6, t.S7, t.S6)
		a.routeEnter(c, col)
		col.Children(func() {
			a.heading(c, a.L.T("mv.new.hi"), t.Title).TextAlign(ui.Center)
			uiText(c, a.L.T("mv.new.how")).FontSize(t.LG).LineHeight(1.55).TextColor(t.InkSoft).TextAlign(ui.Center)
			ui.Row(c.Key("ways")).Width(640).MaxWidthPercent(100).Gap(t.S4).Margin(t.S4, 0, t.S3, 0).AlignItems(ui.Stretch).Children(func() {
				if a.clayCardOn(c, "mv-fresh", []string{partnerClay}, a.L.T("mv.new.fresh"), a.L.T("mv.new.fresh.sub"), t.Surface) {
					a.chooseFresh()
				}
				if a.clayCardOn(c, "mv-bring", []string{"laptop_awake"}, a.L.T("mv.new.bring"), a.L.T("mv.new.bring.sub"), t.Surface) {
					a.chooseBring()
				}
			})
			if a.button(c, a.L.T("arr.have"), btnText, t.ControlMD, t.Bg) {
				a.chooseBackup()
			}
			if a.setup.phase == setupChoose && a.Pair != nil && a.button(c, a.L.T("mv.new.window"), btnText, t.ControlMD, t.Bg) {
				a.connectFirstRun() // issue #303: only a window onto it
			}
			a.moveQuietLine(c, moveAt(a.moveHome()), false)
		})
	})
}

// moveCarry is what to type on the old computer: the address and the code.
func (a *App) moveCarry(c *ui.Context, r *move.Arriving) {
	t := a.T
	a.moveCard(c, "carry", true, func() {
		label := func(k string) {
			uiText(c, a.L.T(k)).FontSize(t.SM).FontWeight(700).TextColor(t.InkMuted)
		}
		ui.Column(c.Key("address")).Gap(t.S1).Children(func() {
			label("mv.address")
			a.lendCopy(c, "mv-address", r.Address, "address")
		})
		ui.Column(c.Key("code")).Gap(t.S1).Children(func() {
			label("mv.code")
			a.codeToCopy(c, "mv-code", r.Code, false, t.Surface)
		})
	})
	ui.Row(c.Key("carry-wait")).Justify(ui.Center).Gap(t.S3).AlignItems(ui.Center).Role(ui.RoleStatus).Children(func() {
		a.lendDots(c)
		uiText(c, autospace(a.L.T("mv.new.waiting"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Shrink(1).MinWidth(0)
	})
}

func (a *App) moveNewPage(c *ui.Context, pg string, st move.State) movePageIs {
	t := a.T
	m := &a.mv
	r, b := st.View.Arriving, st.View.Broke
	if r == nil {
		r = &move.Arriving{}
	}
	if b == nil {
		b = &move.Broke{}
	}
	again := func() { a.chooseAgain() }
	if pg != "new.receiving" {
		m.gotAt = time.Time{}
	}
	switch pg {
	case "new.wait":
		p := movePageIs{key: "wait", face: theme.Waiting, title: a.L.T("mv.new.wait"), leads: []string{a.L.T("mv.new.wait.lead")}, back: again}
		// What has to be known first stands where the way there did: the card under it never moves.
		switch {
		case r.At != "waiting":
		case isLocalURL(r.Address + "/"):
			p.leads = []string{a.L.T("mv.new.nonet")}
		case b.Why == "wrong_code":
			p.leads = []string{a.L.T("mv.new.wrong")}
		case b.Why == "expired":
			p.leads = []string{a.L.T("mv.new.expired")}
		case moveWhys[b.Why]:
			p.leads = []string{a.L.T("mv.why." + b.Why)}
		}
		p.body = func() {
			if r.At != "waiting" || r.Code == "" {
				// Its card's place, until the Ducter that waits has a code.
				a.moveCard(c, "carry", true, func() {
					ui.Column(c).MinHeight(160).Justify(ui.Center).Children(func() { a.moveWait(c, a.L.T("mv.new.wait.ready")) })
				})
				return
			}
			a.moveCarry(c, r)
			ui.Column(c.Key("others")).AlignItems(ui.Center).Children(func() {
				a.lendFold(c, "mv-noapp", a.L.T("mv.new.noapp"), &m.noapp)
				if m.noapp {
					ui.Column(c.Key("line")).AlignSelf(ui.Stretch).Gap(t.S1).Padding(0, 0, t.S2, 0).Children(func() {
						uiText(c, a.L.T("mv.new.noapp.run")).FontSize(t.SM).TextColor(t.InkMuted)
						a.lendCopy(c, "mv-line", "ducter move --to "+r.Address+" --code "+r.Code, "line")
					})
				}
			})
		}
		return p
	case "new.broke":
		title, lead := a.L.T("mv.new.cut"), a.L.T("mv.new.cut.lead")
		switch b.Why {
		case "no_space":
			title, lead = a.L.T("mv.new.space"), a.mvT("mv.new.space.lead", moveSize(b.Need), moveSize(b.Free))
		case "damaged":
			title, lead = a.L.T("mv.new.bad"), a.L.T("mv.new.bad.lead")
		case "older":
			title, lead = a.L.T("mv.new.older"), a.L.T("mv.new.older.lead")
		case "not_home_network":
			title, lead = a.L.T("mv.new.network"), a.L.T("mv.new.network.lead")
		case "failed":
			title, lead = a.L.T("mv.new.failed"), a.L.T("mv.new.failed.lead")
		}
		return movePageIs{key: "broke", face: theme.NeedsYou, title: title, leads: []string{lead}, back: again, body: func() { a.moveCarry(c, r) }}
	case "new.connected":
		return a.moveIn(c, st, a.L.T("mv.new.connected"), a.L.T("mv.new.connected.lead"), 0, true)
	case "new.receiving":
		f := 0.0
		if r.Size > 0 {
			f = float64(r.Got) / float64(r.Size)
		}
		title := a.L.T("mv.new.receiving")
		if r.Copy {
			title = a.L.T("arr.restoring")
		}
		// Nothing new for a while is said: the place is off, or the network is.
		line := "mv.new.receiving.line"
		if m.gotAt.IsZero() || m.got != r.Got {
			m.got, m.gotAt = r.Got, a.Now()
		}
		if left := moveStill - a.Now().Sub(m.gotAt); left > 0 {
			c.After(left)
		} else {
			line = "mv.new.receiving.still"
		}
		return a.moveIn(c, st, title, a.L.T(line, moveSize(r.Got), moveSize(r.Size)), f, true)
	case "new.checking":
		return a.moveIn(c, st, a.L.T("mv.new.checking"), a.L.T("mv.new.checking.line"), 1, true)
	case "new.opening":
		return a.moveIn(c, st, a.L.T("mv.new.opening"), a.L.T("mv.new.opening.line"), 1, true)
	case "new.received":
		c.After(moveLetGo / 5)
		return a.moveIn(c, st, a.L.T("mv.new.received"), a.L.T("mv.new.received.line"), 1, false)
	case "new.starting":
		return a.moveIn(c, st, a.L.T("mv.new.starting"), a.L.T("mv.new.starting.line"), 1, false)
	case "new.stuck":
		wrong := ""
		if b.Why == "wrong_code" {
			wrong = a.L.T("mv.new.stuck.wrong")
		}
		in := func() {
			if s := tidyCode(m.release); s != "" {
				a.moveDo(move.Verb{Do: "let_in", Code: s})
			}
		}
		how := a.L.T("arr.moved.stuck")
		if r.Whole {
			how = a.L.T("mv.new.stuck.lead")
		}
		return movePageIs{key: "stuck", face: theme.NeedsYou, title: a.L.T("mv.new.stuck"), leads: []string{how}, body: func() {
			a.moveLess(c, r.Without, true, "arr.moved.less.how")
			a.moveOlder(c, r.Older)
			a.moveCard(c, "release", true, func() {
				a.moveField(c, "release", a.L.T("mv.new.stuck.code"), &m.release, "ABCD-EFGH-JKMN-PQRS", wrong, in)
			})
			a.moveActs(c, func() {
				if a.buttonForState(c, a.L.T("mv.new.stuck.go"), "", btnPrimary, t.ControlMD, t.Bg, strings.TrimSpace(m.release) == "" || st.Sending) {
					in()
				}
				if a.button(c, a.L.T("mv.new.stuck.dead"), btnText, t.ControlMD, t.Bg) {
					m.yes = true
				}
				if a.button(c, a.L.T("mv.new.stuck.leave"), btnText, t.ControlMD, t.Bg) {
					a.moveDo(move.Verb{Do: "choose"})
				}
			})
		}}
	case "new.copy":
		return a.moveCopy(c, st, r.Copies, b)
	case "new.from":
		return a.moveFrom(c, st, r, b)
	case "new.found":
		return a.moveFound(c, st, r, b)
	case "new.looking":
		place, soon := a.L.T("bk.there"), a.L.T("arr.looking.soon")
		if r.Place != nil {
			place = r.Place.Name
		}
		if r.Asks {
			home, _ := a.backupHome()
			soon = a.bkT("bk.asks", home)
		}
		return a.moveInSaying(c, st, a.L.T("arr.looking"), a.bkT("arr.looking.line", place), soon, 0, true)
	}
	from := r.From
	if from == "" {
		from = a.L.T("mv.old")
	}
	if pg == "new.runs" {
		return movePageIs{key: "runs", face: theme.NeedsYou, back: again, title: a.mvT("mv.new.runs", from), leads: []string{a.L.T("mv.new.runs.lead")}, body: func() {
			a.moveActs(c, func() {
				if a.button(c, a.L.T("mv.new.copy.move"), btnPrimary, t.ControlMD, t.Bg) {
					a.chooseBring()
				}
				if a.button(c, a.L.T("mv.new.runs.again"), btnText, t.ControlMD, t.Bg) {
					m.refused = true
				}
			})
		}}
	}
	// new.yes: the one thing only the person can say.
	lead, still := a.bkT("arr.moved.sure", from), "arr.moved.less.how"
	if r.Whole {
		lead = a.mvT("mv.new.yes.net", from)
	}
	if r.Copy {
		still = "arr.sure.less.how"
		lead = a.mvT("mv.new.yes.copy", a.when(store.ParseTime(r.AsOf)))
	}
	return movePageIs{key: "yes", face: theme.Waiting, back: again, title: a.mvT("mv.new.yes", from), leads: []string{lead, a.L.T("mv.new.yes.why")}, body: func() {
		more := ""
		if r.Without == nil {
			more = a.L.T("arr.lost.rest")
		}
		a.moveLost(c, r.Missing, more)
		a.moveLess(c, r.Without, !r.Copy, still)
		a.moveOlder(c, r.Older)
		a.moveActs(c, func() {
			if a.buttonForState(c, a.L.T("mv.dead.go"), "", btnPrimary, t.ControlMD, t.Bg, st.Sending) {
				m.refused = false
				a.moveDo(move.Verb{Do: "other_gone"})
			}
			if r.Copy {
				if a.button(c, a.L.T("mv.new.yes.move"), btnText, t.ControlMD, t.Bg) {
					a.chooseBring()
				}
				if a.buttonForState(c, a.L.T("arr.sure.other"), "", btnText, t.ControlMD, t.Bg, st.Sending) {
					a.moveDo(move.Verb{Do: "choose"})
				}
			} else if a.button(c, a.L.T("mv.new.yes.wait"), btnText, t.ControlMD, t.Bg) {
				m.yes = false
			}
		})
	}}
}

// moveIn is a move coming in, from the first word of the old one to the start here: one card with the bar and
// the spinner, which stays where it is; only the words above it and how full the bar is change.
func (a *App) moveIn(c *ui.Context, st move.State, title, line string, f float64, stops bool) movePageIs {
	return a.moveInSaying(c, st, title, line, a.L.T("mv.close"), f, stops)
}

// moveInSaying is moveIn with its own words beside the spinner.
func (a *App) moveInSaying(c *ui.Context, st move.State, title, line, wait string, f float64, stops bool) movePageIs {
	t := a.T
	return movePageIs{key: "in", face: theme.Working, busy: true, title: title, leads: []string{line}, body: func() {
		a.moveCard(c, "in", true, func() {
			a.progressWide(c, "move-in", title, f)
			a.moveWait(c, wait)
		})
		// The place of the way out is kept once there is none.
		ui.Column(c.Key("move-stop")).MinHeight(t.ControlMD).Children(func() {
			if !stops {
				return
			}
			a.moveActs(c, func() {
				if a.buttonForState(c, a.L.T("mv.new.stop"), "", btnText, t.ControlMD, t.Bg, st.Sending || !st.Known) {
					a.mv.copying, a.mv.from.on, a.mv.from.picked = "", false, ""
					a.moveDo(move.Verb{Do: "choose"})
				}
			})
		})
	}}
}

// moveCopy starts from a backup file in Ducter's own folder.
func (a *App) moveCopy(c *ui.Context, st move.State, copies []move.Copy, b *move.Broke) movePageIs {
	t := a.T
	m := &a.mv
	wrong := ""
	switch b.Why {
	case "":
	case "passphrase":
		wrong = a.L.T("mv.new.copy.wrong")
	case "no_space":
		wrong = a.L.T("mv.new.copy.space")
	case "damaged":
		wrong = a.L.T("mv.new.copy.bad")
	case "older":
		wrong = a.L.T("mv.new.copy.older")
	default:
		wrong = a.L.T("mv.new.copy.failed")
	}
	pick := ""
	for _, f := range copies {
		if pick == "" || f.Name == m.pick {
			pick = f.Name
		}
	}
	open := func() {
		if s := strings.TrimSpace(m.pass); s != "" && pick != "" && !st.Sending {
			a.chooseCopy(pick, s)
		}
	}
	return movePageIs{key: "copy", face: theme.Idle, title: a.L.T("mv.new.copy"), leads: []string{a.L.T("mv.new.copy.lead")}, back: a.fileUp, body: func() {
		a.group(c, "copies", a.L.T("mv.new.copy.group"), "", func() {
			for _, f := range copies {
				if len(copies) == 1 {
					a.tileRowOneLine(c, "copy:"+f.Name, a.clayTile(c, "wait_file", false), f.Name, moveSize(f.Bytes), nil)
					continue
				}
				a.sep(c)
				if a.choiceLine(c, "copy:"+f.Name, spoken(a.L, f.Name, moveSize(f.Bytes)), f.Name == pick, false, func() {
					uiText(c, f.Name).FontSize(t.MD).FontWeight(700).SingleLine()
					uiText(c, moveSize(f.Bytes)).FontSize(t.SM).TextColor(t.InkMuted)
				}) {
					m.pick = f.Name
				}
			}
		})
		a.moveCard(c, "pass", true, func() {
			a.moveField(c, "pass", a.L.T("mv.new.copy.pass"), &m.pass, "ABCD-EFGH-JKMN-PQRS", wrong, open)
			if wrong == "" {
				uiText(c, keepClauses(a.L.T("mv.new.copy.pass.line"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
			}
		})
		a.moveActs(c, func() {
			if a.buttonForState(c, a.L.T("mv.new.copy.go"), "", btnPrimary, t.ControlMD, t.Bg, pick == "" || strings.TrimSpace(m.pass) == "" || st.Sending) {
				open()
			}
		})
		a.moveActs(c, func() {
			if a.button(c, a.L.T("mv.new.copy.move"), btnText, t.ControlSM, t.Bg) {
				a.chooseBring()
			}
		})
	}}
}

// fileUp is back from the backup files to the places, where they were chosen.
func (a *App) fileUp() {
	a.mv.file = false
	if a.mv.from.on {
		a.fromTo("")
		return
	}
	a.chooseAgain()
}
