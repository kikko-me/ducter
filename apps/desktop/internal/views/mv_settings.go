package views

// D1211: 搬到另一台电脑 / Move to another computer inside Settings › 在哪儿运行 / Where it runs: its row, the
// letter that says what comes along, where the new computer is, and the way back to this Mac.

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/move"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// partnerClay is the partner itself on a clay stage, in the figure it wears.
const partnerClay = "partner"

// partnerFill is how much larger it is drawn to fill its place, and partnerFoot the air under its feet.
const (
	partnerFill = 1.5
	partnerFoot = 0.2
)

// moveRows are the ways to move, in the computer's own card.
func (a *App) moveRows(c *ui.Context) {
	if a.movedFromHere() {
		if a.moveCan() && a.tileLinkRow(c, "move-back", a.clayTile(c, "laptop_awake", false), a.L.T("mv.back.row"), a.L.T("mv.back.row.sub"), false) {
			a.openMove("back")
		}
		if a.link() == linkLost && a.tileLinkRow(c, "move-dead", a.clayTile(c, "laptop_asleep", false), a.L.T("mv.dead.row"), a.L.T("mv.dead.row.sub"), false) {
			a.mv.dead = true
		}
	}
	// Started fresh, and nothing said yet: one's own Ducter can still come here instead.
	if r := moveAt(a.moveHome()).View.Arriving; r != nil && r.At == "choose" && a.tileLinkRow(c, "move-bring", a.clayTile(c, "laptop_awake", false), a.L.T("mv.new.bring"), a.L.T("mv.new.bring.row.sub"), false) {
		a.mv.chose = ""
		a.moveDo(move.Verb{Do: "choose"}) // back to the first page's choices, where a backup is one too
	}
	if a.moveCan() && a.tileLinkRow(c, "move", a.clayTile(c, "server_awake", false), a.L.T("mv.row"), a.L.T("mv.row.sub"), false) {
		a.openMove("letter")
	}
}

// moveSub is a page inside Where it runs.
func (a *App) moveSub(c *ui.Context) {
	t := a.T
	sub := a.mv.sub
	panel := ui.Column(c.Key("panel:run:" + sub)).Grow(1).MaxWidth(820).Gap(t.S4)
	if !c.Preferences().ReduceMotion { // D290: a level deeper comes in from the trailing side, the way back from the other
		shown := ui.Local(panel, "entered", func() bool { return false })
		p := ui.Pose{}
		if !*shown {
			p, *shown = ui.Pose{X: a.mv.subDir * t.Nav.Depth, Fade: 1}, true
			c.Invalidate()
		}
		panel.AnimatePose(p, t.Nav.Push)
	}
	panel.Children(func() {
		title, up := a.L.T("mv.row"), a.L.T("settings.tab.run")
		switch sub {
		case "backup":
			title, up = a.backupHead()
		case "address":
			title, up = a.L.T("mv.addr.title"), a.L.T("mv.row")
		case "back":
			title = a.L.T("mv.back.row")
		}
		ui.Column(c.Key("move-head")).Gap(t.S2).AlignItems(ui.Start).Children(func() {
			if a.quietButton(c, "move-up", up, "", true, -1) {
				a.moveUp()
			}
			a.heading(c, title, t.XXL)
		})
		switch sub {
		case "letter":
			a.moveLetter(c)
		case "address":
			a.moveWhere(c)
		case "back":
			a.moveBackPage(c)
		case "backup":
			a.backupPage(c)
		}
	})
}

// moveGo is the line under a page: its one button, and what it does or doesn't do yet.
func (a *App) moveGo(c *ui.Context, hint string, button func()) {
	t := a.T
	// Wraps: three buttons in the narrowest window, and a hint with no room for a line or two beside them.
	row := ui.Row(c.Key("move-go")).Wrap().Gap(t.S4).AlignItems(ui.Center).Padding(t.S2, 0, 0, 0)
	row.Children(func() {
		button()
		if hint == "" {
			return
		}
		uiText(c, keepClauses(hint)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Grow(1).Shrink(1).Basis(300).MinWidth(0)
	})
}

// moveNote is the partner's letter: its figure, then what it says, a paragraph to a thing.
func (a *App) moveNote(c *ui.Context, paras [][2]string) {
	t := a.T
	ui.Row(c.Key("letter")).Gap(t.S4).Padding(t.S5).AlignItems(ui.Start).Radius(t.RadiusLG).Background(t.Surface).
		Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color).Children(func() {
		a.avatar(c, theme.Idle, 76)
		ui.Column(c.Key("words")).Grow(1).Basis(0).MinWidth(0).Gap(t.S3).Padding(t.S1+2, 0, 0, 0).Children(func() {
			for i, p := range paras {
				space := " "
				if a.L.Han() || p[0] == "" || strings.HasPrefix(p[1], ",") {
					space = ""
				}
				lead := ui.Span{Text: p[0], Weight: 800, Color: t.Ink}
				ui.RichText(c.Key(i), lead, ui.Span{Text: keepClauses(space + p[1])}).
					FontSize(t.MD).LineHeight(a.leading(1.55)).TextColor(t.InkSoft)
			}
		})
	})
}

func (a *App) moveLetter(c *ui.Context) {
	t := a.T
	m := &a.mv
	if m.reading && m.plan == nil {
		a.paneWait(c, "move", a.L.T("mv.letter.reading"))
		return
	}
	p := m.plan
	if p != nil && len(p.Stops) > 0 {
		a.moveStops(c, p)
		return
	}
	a.moveNote(c, a.letterWords(p))
	if p != nil {
		ui.Column(c.Key("every")).Children(func() {
			label := a.L.T("mv.letter.all")
			ui.Row(c).Padding(0, t.S5).Children(func() { a.lendFold(c, "mv-all", label, &m.allOpen) })
			if m.allOpen {
				box := ui.Column(c.Key("plan")).Gap(t.S4).Padding(t.S2, t.S5, t.S2, t.S5)
				a.enter(c, box)
				box.Children(func() { a.movePlan(c, p) })
			}
		})
	}
	a.moveGo(c, a.L.T("mv.letter.still"), func() {
		if a.button(c, a.L.T("mv.letter.go"), btnPrimary, t.ControlMD, t.Bg) {
			m.sub, m.subDir = "address", 1
		}
	})
}

// letterWords is what comes along and what doesn't, from the plan (nil: a home on another computer,
// which this window can't read one of).
func (a *App) letterWords(p *move.Plan) [][2]string {
	L := a.L
	take := []string{L.T("mv.letter.take.talk")}
	tasks := int64(0)
	if p != nil {
		for _, i := range p.Goes {
			if n, ok := i.Vars["tasks"].(float64); ok && i.ID == "log" {
				tasks = int64(n)
			}
		}
	}
	if tasks > 1 {
		take = append(take, L.T("mv.letter.take.tasks", tasks))
	} else {
		take = append(take, L.T("mv.letter.take.tasks.any"))
	}
	take = append(take, L.T("mv.letter.take.settings"))
	if p == nil || move.Has(p.Goes, "routines") || move.Has(p.Goes, "helpers") {
		take = append(take, L.T("mv.letter.take.autos"))
	}
	saved := ""
	if p == nil || move.Has(p.Goes, "autofill") {
		saved = L.T("mv.letter.take.saved")
	}
	end := "."
	if L.Han() {
		end = "。"
	}
	body := strings.Join(take, L.T("acct.sep")) + saved + end
	if saved == "" {
		body = a.listWords(take) + end
	}
	if p != nil && p.Bytes > 0 {
		if !L.Han() {
			body += " "
		}
		body += L.T("mv.letter.take.size", moveSize(p.Bytes))
	}
	out := [][2]string{{L.T("mv.letter.take"), autospace(body)}}
	var again []string
	if p != nil {
		for _, r := range p.Redo {
			switch agent, _ := r.Vars["agent"].(string); {
			case agent != "":
				again = append(again, agent)
			case r.ID == "github":
				again = append(again, "GitHub")
			case r.ID == "mem-signin":
				again = append(again, "Nowledge Mem")
			}
		}
	}
	if len(again) > 0 {
		out = append(out, [2]string{L.T("mv.letter.cant"), a.mvT("mv.letter.cant.body", a.listWords(again))})
	} else if p == nil {
		out = append(out, [2]string{L.T("mv.letter.cant"), L.T("mv.letter.cant.any")})
	}
	stays := "mv.letter.stays.any"
	if a.Backend != nil {
		stays = "mv.letter.stays.mac"
	}
	out = append(out, [2]string{L.T("mv.letter.stays"), L.T(stays)})
	if p == nil || move.Has(p.Follow, "devices") {
		out = append(out, [2]string{L.T("mv.letter.phone"), L.T("mv.letter.phone.body")})
	}
	return out
}

// movePlan is the plan whole, for the one who wants to see it.
func (a *App) movePlan(c *ui.Context, p *move.Plan) {
	t := a.T
	line := func(key, what, side string) {
		ui.Row(c.Key(key)).Gap(t.S4).AlignItems(ui.Start).Children(func() {
			uiText(c, keepClauses(what)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft).Grow(1).Basis(0).MinWidth(0)
			if side != "" {
				uiText(c, side).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Shrink(1).MaxWidthPercent(50).TextAlign(ui.End)
			}
		})
	}
	section := func(key string, n int, rows func()) {
		if n == 0 {
			return
		}
		ui.Column(c.Key("plan:" + key)).Gap(t.S1).Children(func() {
			uiText(c, a.L.T("mv.plan."+key)).FontSize(t.SM).FontWeight(700).TextColor(t.Ink)
			rows()
		})
	}
	section("goes", len(p.Goes), func() {
		for i, x := range p.Goes {
			size := ""
			if x.Bytes > 0 {
				size = moveSize(x.Bytes)
			}
			line(fmt.Sprint(i), x.What, size)
		}
	})
	section("redo", len(p.Redo), func() {
		for i, x := range p.Redo {
			line(fmt.Sprint(i), x.What, "")
		}
	})
	section("work", len(p.Work), func() {
		for i, x := range p.Work {
			line(fmt.Sprint(i), x.Title, x.Line)
		}
	})
	section("stays", len(p.Stays), func() {
		for i, x := range p.Stays {
			line(fmt.Sprint(i), x.What, "")
		}
	})
}

// moveStops: a task in the person's terminal has one writer, and it isn't Ducter: first it comes back.
func (a *App) moveStops(c *ui.Context, p *move.Plan) {
	t := a.T
	say := a.L.T("mv.stops.one")
	if n := len(p.Stops); n > 1 {
		say = a.L.T("mv.stops", n)
	}
	ui.Row(c.Key("stops-say")).Gap(t.S3).AlignItems(ui.Start).Children(func() {
		a.avatar(c, theme.NeedsYou, 40)
		uiText(c, keepClauses(autospace(say))).FontSize(t.MD).LineHeight(a.leading(1.55)).TextColor(t.InkSoft).Grow(1).Basis(0).MinWidth(0).Padding(t.S1, 0, 0, 0)
	})
	a.group(c, "stops", a.L.T("mv.stops.group"), "", func() {
		for _, s := range p.Stops {
			task := a.S.Task(strings.TrimPrefix(s.ID, "terminal:"))
			agent := ""
			var tile func()
			if task != nil {
				agent, tile = harnessName(task.Harness()), a.agentTile(c, task.Harness(), false)
			}
			if task == nil || task.Card == nil {
				a.tileRowBare(c, s.ID, nil, s.What, "", nil) // not here to take back
				continue
			}
			a.tileRow(c, s.ID, tile, s.What, agent, func() {
				if x := task.Card.Terminal; x != nil && x.State == "closing" {
					a.busyButton(c, a.L.T("mv.stops.take"), s.What, t.ControlSM, t.Surface)
				} else if a.buttonFor(c, a.L.T("mv.stops.take"), s.What, btnPrimary, t.ControlSM, t.Surface) {
					a.takeTerminal(task)
				}
			})
			// Taken back: the plan is read again, and the letter is here.
			if task != nil && task.Card != nil && task.Card.Terminal == nil && !a.mv.reading && a.mv.reread != s.ID {
				a.mv.reread = s.ID
				a.readPlan()
			}
		}
	})
}

// moveWhere is where the new computer is.
func (a *App) moveWhere(c *ui.Context) {
	t := a.T
	m := &a.mv
	st := moveAt(a.moveHome())
	b := st.View.Broke
	codeWrong, addrWrong, other := "", "", ""
	if b != nil && !m.going {
		switch why := a.moveWhy(b) + a.sentenceGap() + a.L.T("mv.unchanged"); b.Why {
		case "wrong_code", "expired":
			codeWrong = why
		case "unreachable", "not_home_network", "older", "other_runs", "no_space":
			addrWrong = why
		case "tasks_lent":
			// The letter says which, with the way to take each back.
			m.sub, m.subDir = "letter", -1
			a.readPlan()
		default:
			other = why
		}
	}
	a.group(c, "where-new", "", "", func() {
		step := func(n int, words string, body func()) {
			a.rowBlock(c, fmt.Sprint("step", n), func() {
				ui.Row(c).Gap(t.S3).AlignItems(ui.Start).Children(func() {
					a.stepNumber(c, n)
					ui.Column(c).Grow(1).Basis(0).MinWidth(0).Gap(t.S3).Padding(2, 0, 0, 0).Children(func() {
						uiText(c, keepClauses(autospace(words))).FontSize(t.MD).LineHeight(a.leading(1.5)).TextColor(t.Ink)
						body()
					})
				})
			})
		}
		step(1, a.L.T("mv.addr.one"), func() {
			ui.Row(c).Children(func() {
				if a.quietLink(c, "mv-how", a.L.T("mv.addr.how"), a.L.T("mv.addr.how")) {
					c.OpenURL(InstallURL)
				}
			})
		})
		step(2, a.L.T("mv.addr.two"), func() {
			ui.Row(c.Key("two")).Gap(t.S3).AlignItems(ui.Start).Children(func() {
				ui.Column(c.Key("a")).Grow(5).Basis(0).MinWidth(0).Children(func() {
					a.moveField(c, "address", a.L.T("mv.address"), &m.address, "http://192.168.1.20:7777", mark(addrWrong), a.startMove)
				})
				ui.Column(c.Key("c")).Grow(4).Basis(0).MinWidth(0).Children(func() {
					a.moveField(c, "code", a.L.T("mv.code"), &m.code, "ABCD-EFGH-JKMN", mark(codeWrong), a.startMove)
				})
			})
			a.moveWrong(c, codeWrong+addrWrong+other)
			a.moveUnsent(c, st)
		})
	})
	a.moveGo(c, a.L.T("mv.addr.quiet"), func() {
		if m.going {
			a.busyButton(c, a.L.T("mv.addr.asking"), "", t.ControlMD, t.Bg)
		} else if a.buttonForState(c, a.L.T("mv.addr.go"), "", btnPrimary, t.ControlMD, t.Bg, strings.TrimSpace(m.address) == "" || strings.TrimSpace(m.code) == "") {
			a.startMove()
		}
	})
}

// mark says a field is the wrong one without saying the words twice: they stand under both, at full width.
func mark(why string) string {
	if why == "" {
		return ""
	}
	return " " // moveWrong draws nothing for it
}

func (a *App) sentenceGap() string {
	if a.L.Han() {
		return ""
	}
	return " "
}

// moveBackPage is 搬回这台 Mac / Move back to this Mac.
func (a *App) moveBackPage(c *ui.Context) {
	t := a.T
	m := &a.mv
	st, here := moveAt(a.moveHome()), moveAt(a.Move.Here)
	a.moveNote(c, [][2]string{{"", a.L.T("mv.back.lead")}, {"", a.L.T("mv.back.signins")}})
	if b := st.View.Broke; b != nil && !m.backAsked {
		a.moveWrong(c, a.moveWhy(b))
	} else if b := here.View.Broke; b != nil && !m.backAsked {
		a.moveWrong(c, a.moveWhy(b))
	}
	a.moveUnsent(c, here)
	a.moveGo(c, a.L.T("mv.addr.quiet"), func() {
		if m.backAsked {
			a.busyButton(c, a.L.T("mv.back.asking"), "", t.ControlMD, t.Bg)
			return
		}
		if a.button(c, a.L.T("mv.back.go"), btnPrimary, t.ControlMD, t.Bg) {
			m.backAsked, m.backSent, m.backAt = true, false, a.Now()
			a.Move.Here.Do(move.Verb{Do: "wait", Address: a.Move.Address})
		}
	})
}
