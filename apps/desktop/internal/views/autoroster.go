package views

import (
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// D1153: the Auto page: who is on duty (design/standing-work.md section 0), as
// the web's auto-roster.tsx. One sentence at the top with 新 Auto / New Auto
// beside it, then one sheet of rows: what needs the person first, the rest in
// the person's order, the paused ones folded under. A row is two lines, a
// third only for what waits or what is wrong; which computer, which agent, how
// often and past rounds are on the Auto's own page. What each row says is
// decided in protocol/autoroster.go; the words are found here. Beside it, a
// task that follows one thing: its rhythm, pause and rounds on its own page.

// autosID is the Auto page itself, standing where a Keep's page does.
const autosID = "autos"

// openAutos opens the Auto page.
func (a *App) openAutos() {
	a.oh.keep = keepState{open: autosID}
	a.Route = RouteOnHand
}

// beforeAutos: a home so old it has routines but no Autos; its list is still
// Past tasks' third tab.
func (a *App) beforeAutos() bool {
	o := a.S.OnHand
	if o == nil || o.Keeps != nil {
		return false
	}
	for _, r := range o.Routines {
		if r.State == "active" || r.State == "paused" {
			return true
		}
	}
	return false
}

// followOf is the sheet of a task that follows one thing in rounds, or nil.
func (a *App) followOf(taskID string) *protocol.KeepSheet {
	for i := range a.S.Follows {
		for _, id := range a.S.Follows[i].TaskIDs {
			if id == taskID {
				return &a.S.Follows[i]
			}
		}
	}
	return nil
}

// keepVia is where going up from the open page leads, when that is not the
// board: a task's rounds go up to the task, an Auto opened from the Auto page
// to that page.
func (a *App) keepVia() (label string, do func()) {
	for i := range a.S.Follows {
		if k := &a.S.Follows[i]; k.ID == a.oh.keep.open && len(k.TaskIDs) > 0 {
			id := k.TaskIDs[0]
			return a.L.T("auto.follow.task"), func() { a.closeKeep(); a.OpenTask(id) }
		}
	}
	if a.oh.keep.fromAutos {
		return a.L.T("keep.section"), a.openAutos
	}
	return "", nil
}

// keepUp closes the open page one level up.
func (a *App) keepUp() {
	if _, do := a.keepVia(); do != nil {
		do()
		return
	}
	if a.oh.keep.open == autosID {
		a.Route = RouteConversation // D1154: it stands beside All tasks, not under it
	}
	a.closeKeep()
}

// autoRoster is the page as this home and the person's order (the sidebar's) have it.
func (a *App) autoRoster() protocol.AutoRoster {
	if a.S.OnHand == nil {
		return protocol.AutoRoster{}
	}
	return protocol.AutoRosterOf(a.S.OnHand.Keeps, a.sidebarView().Order["auto"])
}

// ---------- the words ----------

// capital is words that stand on their own: a capital first where the script has one.
func capital(s string) string {
	for i, r := range s {
		if i == 0 {
			return strings.ToUpper(string(r)) + s[len(string(r)):]
		}
	}
	return s
}

// rosterWords is the one sentence at the top: how many are on duty, and all well or what isn't.
func (a *App) rosterWords(r protocol.AutoRoster) string {
	parts := []string{a.L.T("auto.duty.none")}
	if r.OnDuty > 0 {
		parts[0] = a.L.T("auto.duty", r.OnDuty)
	}
	if r.Needs > 0 {
		parts = append(parts, a.L.T(oneKey("auto.needs", r.Needs), r.Needs))
	}
	if r.Bad > 0 {
		parts = append(parts, a.L.T("auto.bad", r.Bad))
	}
	switch {
	case r.OnDuty == 0 && r.Needs == 0:
		parts = append(parts, a.L.T("auto.resting", len(r.Paused)))
	case r.Needs == 0 && r.Bad == 0:
		parts = append(parts, a.L.T("auto.well"))
	}
	// A count and its word never part at a line's end.
	for i := range parts {
		parts[i] = strings.ReplaceAll(parts[i], " ", "\u00a0")
	}
	return strings.Join(parts, a.L.T("auto.and")) + a.L.T("auto.stop")
}

// autoBackWords is when it is back, as people say it.
func (a *App) autoBackWords(b protocol.AutoBack) string {
	switch b.Kind {
	case "":
		return ""
	case "next":
		return capital(a.backSaid("onhand.wait.next", store.ParseTime(b.At))) // as a waiting row says it
	case "until":
		return a.L.T("keep.beat.pausedUntil", a.soon(store.ParseTime(b.At)))
	}
	return a.L.T("auto.back." + b.Kind)
}

// autoFactWords is the row's one fact: what waits for the person, or what is wrong.
func (a *App) autoFactWords(f *protocol.AutoFact, h *protocol.OngoingHealth) string {
	switch f.Kind {
	case "asks", "stopped":
		return f.Text
	case "asksN":
		return a.L.T("auto.asks", f.N)
	case "failing":
		return a.L.T("og.h.failing", f.N)
	case "late":
		lines := a.ongoingHealthLine(h)
		if len(lines) > 1 {
			return lines[1]
		}
		return strings.Join(lines, "")
	}
	now, at := a.Now(), store.ParseTime(f.At)
	switch d := i18n.Day(a.L.Lang, at, now); d {
	case i18n.Day(a.L.Lang, now, now):
		return a.L.T("auto.failed.today", i18n.Clock(at))
	case i18n.Day(a.L.Lang, now.AddDate(0, 0, -1), now):
		return a.L.T("auto.failed.yesterday")
	default:
		return a.L.T("auto.failed.day", d)
	}
}

// ---------- a row ----------

// autoSigns are the row's marks in D1152's one set, for what is news. At rest an Auto wears its own
// lantern, as in the sidebar; paused, the same one dimmed.
var autoSigns = map[string]rowSign{"needs": signNeeds, "bad": signFailed, "work": signWorking}

func (a *App) autoMark(c *ui.Context, e protocol.AutoEntry) {
	sign, ok := autoSigns[e.Row.Mark]
	if !ok {
		life := e.K.Life
		if e.Row.Mark == "paused" {
			life = "paused"
		}
		a.keepMark(c, e.K.ID, life, markCol)
		return
	}
	a.rowMark(c, sign, a.S.Task(keepRunTask(e.K)))
}

// autoCanRun: a round can be started by hand (work handed over starts its own).
func autoCanRun(k *protocol.KeepSheet) bool {
	if k.Life != "on" || k.Running {
		return false
	}
	for _, w := range k.Wakes {
		if w.Kind != "arrives" && (w.Kind != "changes" || w.Words != "") {
			return true
		}
	}
	return false
}

// autoMove is what moves its rounds to an awake computer, by its own work's record; nil when nothing would.
func (a *App) autoMove(k *protocol.KeepSheet) func() {
	h := k.Health
	if k.Life != "on" || h == nil || h.Fix != "move" || h.MoveTo == nil {
		return nil
	}
	kind, id := "routine", k.RoutineID
	if id == "" {
		if len(k.TaskIDs) == 0 {
			return nil
		}
		kind, id = "task", k.TaskIDs[0]
	}
	return func() {
		a.actOngoing("ongoing:"+kind+":"+id+":move", kind, id, "move", func(f *protocol.OngoingAct) { f.Device = h.MoveTo.Device })
	}
}

// autoItems is a row's menu.
func (a *App) autoItems(m *ui.Menu, k *protocol.KeepSheet) {
	if move := a.autoMove(k); move != nil && m.Item(a.L.T("og.move")).Chosen() {
		move()
	}
	if autoCanRun(k) && m.Item(a.L.T("keep.look")).Chosen() {
		a.actKeep("keep:"+k.ID+":look", k.ID, "look_now", "")
	}
	if k.Life == "paused" {
		if m.Item(a.L.T("keep.resume")).Chosen() {
			a.actKeep("keep:"+k.ID+":resume", k.ID, "resume", "")
		}
	} else if m.Item(a.L.T("keep.pause")).Chosen() {
		a.actKeep("keep:"+k.ID+":pause", k.ID, "pause", "")
	}
	if m.Item(a.L.T("auto.open")).Chosen() {
		a.openKeep(k.ID)
	}
}

func (a *App) autoRow(c *ui.Context, e protocol.AutoEntry, first bool) {
	t := a.T
	k, row := e.K, e.Row
	back, fact, said, came := a.autoBackWords(row.Back), "", row.Said.Text, ""
	if row.Said.At != "" {
		came = a.agoLong(row.Said.At)
	}
	// What waits or what is wrong comes first; then what it last brought. What it is for fills the
	// line only while there is neither, so a row is two lines and at most three.
	if row.Fact != nil {
		if fact = a.autoFactWords(row.Fact, k.Health); came == "" {
			said = ""
		}
	}
	lineH := float32(24)
	r := ui.Row(c.Key("auto:"+k.ID)).Gap(rowGap).Padding(13, rowPad).AlignItems(ui.Start).
		Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(spoken(a.L, k.Title, back, fact, said, came)).Focusable()
	shown := a.rowHover(c, r, groundNeutral().in(13, rowPad), false)
	if r.Hovered() {
		a.prefetchKeep(k.ID)
	}
	if !first {
		r.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft) // the sheets' one divider, edge to edge
	}
	r.Children(func() {
		ui.Box(c.Key("markline")).Size(markCol, lineH).AlignItems(ui.Center).Justify(ui.Center).Shrink(0).Children(func() { a.autoMark(c, e) })
		ui.Column(c.Key("tx")).Gap(3).Grow(1).Shrink(1).MinWidth(0).Children(func() {
			ui.Row(c.Key("l1")).Gap(rowGap).AlignItems(ui.Center).MinHeight(lineH).MinWidth(0).Children(func() {
				ink := t.Ink
				if row.Mark == "paused" {
					ink = t.InkSoft
				}
				uiText(c.Key("t"), autospace(k.Title)).FontSize(t.MD).FontWeight(600).TextColor(ink).LineHeight(1.4).SingleLine().Grow(1).Shrink(1).MinWidth(0)
				if back != "" {
					// ⋯ takes the time's place while the pointer is on the row.
					ink := t.InkMuted
					if shown {
						ink = ink.Alpha(0)
					}
					uiText(c.Key("back"), autospace(back)).FontSize(t.SM).TextColor(ink).FontFeatures("tnum").SingleLine().Shrink(0)
				}
			})
			if fact != "" {
				ink := t.Failed.Ink
				if row.Mark == "needs" {
					ink = t.NeedsYou.Ink
				}
				uiText(c.Key("fact"), autospace(fact)).FontSize(t.SM).FontWeight(600).TextColor(ink).LineHeight(1.5).MaxLines(2)
			}
			if said != "" {
				ui.Row(c.Key("l2")).Gap(t.S2).AlignItems(ui.Baseline).MinWidth(0).Children(func() {
					lines := 2
					if fact != "" {
						lines = 1
					}
					uiText(c.Key("say"), autospace(said)).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(1.5).MaxLines(lines).Grow(1).Shrink(1).MinWidth(0)
					if came != "" {
						uiText(c.Key("came"), autospace(came)).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5).FontFeatures("tnum").SingleLine().Shrink(0)
					}
				})
			}
		})
		ui.Box(c.Key("more-at")).Absolute().Top(13 + (lineH-t.ControlSM)/2).Right(rowPad - 6).Children(func() {
			a.revealSlot(c, "more", shown, func() {
				a.rowMore(c, a.L.T("away.more", k.Title), func(m *ui.Menu) { a.autoItems(m, k) })
			})
		})
	})
	a.contextMenu(c, r, func(m *ui.Menu) { a.autoItems(m, k) })
	if r.Clicked() {
		a.openKeep(k.ID)
	}
}

// ---------- the page ----------

// startAuto puts words in the composer, never sent; a draft already there is kept above them.
func (a *App) startAuto(words string) {
	if had := strings.TrimSpace(a.draft); had != "" {
		words = had + "\n" + words
	}
	a.draft = words
	a.focusComposer = true
	a.closeKeep()
	a.Route = RouteConversation
}

// autosPage is the Auto page: one column, the sentence, then the sheets.
func (a *App) autosPage(c *ui.Context, w float32) {
	t := a.T
	w = min(w, onHandMeasure)
	r := a.autoRoster()
	none := len(r.Rows) == 0 && len(r.Paused) == 0
	sheet := func(es []protocol.AutoEntry, key string) {
		a.keepCard(c, key, w, func() {
			for i, e := range es {
				a.autoRow(c, e, i == 0)
			}
		})
	}
	ui.Column(c.Key("autos")).Width(w).Children(func() {
		ui.Row(c.Key("top")).Gap(t.S3).AlignItems(ui.Center).MinHeight(56).Margin(0, 0, t.S4, 0).Children(func() {
			words, face, size, kind := a.rosterWords(r), theme.Idle, float32(40), btnSecondary
			switch {
			case none:
				words, size, kind = a.L.T("auto.none"), 56, btnPrimary
			case r.Needs > 0:
				face = theme.NeedsYou
			default:
				for _, e := range r.Rows {
					if e.Row.Mark == "work" {
						face = theme.Working
					}
				}
			}
			a.avatar(c, face, size)
			uiText(c.Key("say"), autospace(words)).FontSize(t.XL).FontWeight(800).TextColor(t.Ink).LineHeight(1.35).Grow(1).Shrink(1).MinWidth(0)
			if a.button(c, a.L.T("auto.new"), kind, t.ControlSM, t.Bg) {
				a.startAuto(a.L.T("auto.new.fill"))
			}
		})
		if none {
			uiText(c.Key("egs"), a.L.T("auto.egs")).FontSize(t.SM).FontWeight(700).TextColor(t.InkMuted).Margin(t.S2, rowPad)
			a.keepCard(c, "egs", w, func() {
				for i, key := range []string{"auto.eg.clock", "auto.eg.watch", "auto.eg.hand"} {
					a.autoExample(c, key, i == 0)
				}
			})
			return
		}
		if len(r.Rows) > 0 {
			sheet(r.Rows, "autos")
		}
		if len(r.Paused) > 0 {
			ui.Row(c.Key("paused-fold")).Margin(t.S4, 0, t.S1, 0).Padding(0, 0, 0, rowPad-t.S2).Children(func() {
				if a.foldLine(c, "autos-paused", a.L.T("auto.paused", len(r.Paused)), a.oh.autosPaused) {
					a.oh.autosPaused = !a.oh.autosPaused
				}
			})
			if a.oh.autosPaused {
				sheet(r.Paused, "autos-paused")
			}
		}
	})
}

// autoExample is one example of an Auto, in the words a person would say.
func (a *App) autoExample(c *ui.Context, key string, first bool) {
	t := a.T
	words := a.L.T(key)
	r := ui.Row(c.Key(key)).Gap(rowGap).Padding(t.S3, rowPad).MinHeight(52).AlignItems(ui.Center).
		Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(words).Focusable()
	a.rowHover(c, r, groundNeutral().in(t.S3, rowPad), false)
	if !first {
		r.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft)
	}
	r.Children(func() {
		uiText(c.Key("w"), autospace(words)).FontSize(t.MD).TextColor(t.Ink).LineHeight(1.5).Grow(1).Shrink(1).MinWidth(0)
		a.glyph(c, 12, drawChevron(t.InkMuted, false))
	})
	if r.Clicked() {
		a.startAuto(words)
	}
}

// ---------- a task that follows one thing ----------

// followStrip is its rhythm, its rounds and its pause, under its own head (it is a task, never an Auto).
func (a *App) followStrip(c *ui.Context, task *store.Task) {
	k := a.followOf(task.ID)
	if k == nil || finished(task) || (k.Life != "on" && k.Life != "paused") {
		return
	}
	t := a.T
	if a.heldStands(task) {
		// D1229: the block under the head says it is stopped and has Continue; here only its rounds so far.
		if k.RoundsRun > 0 {
			ui.Row(c.Key("follow")).MinHeight(t.ControlSM).Children(func() { a.followRounds(c, k) })
		}
		return
	}
	paused := k.Life == "paused"
	says := a.L.T("auto.follow.back")
	switch {
	case paused && k.PausedUntil != "":
		says = a.L.T("keep.beat.pausedUntil", a.soon(store.ParseTime(k.PausedUntil)))
	case paused:
		says = a.L.T("keep.beat.paused")
	case k.EveryMs > 0:
		says = capital(a.L.T("keep.edit.every", a.rhythm(time.Duration(k.EveryMs)*time.Millisecond)))
	}
	key := "keep:" + k.ID + ":"
	ui.Row(c.Key("follow")).Gap(t.S4).Wrap().AlignItems(ui.Center).MinHeight(t.ControlSM).MinWidth(0).Margin(0, 0, t.S2, 0).Children(func() {
		uiText(c.Key("says"), autospace(says)).FontSize(t.SM).TextColor(t.InkSoft).SingleLine().Shrink(0)
		if f := protocol.AutoRowOf(k).Fact; f != nil && (f.Kind == "failing" || f.Kind == "failed" || f.Kind == "late") {
			uiText(c.Key("bad"), autospace(a.autoFactWords(f, k.Health))).FontSize(t.SM).FontWeight(600).TextColor(t.Failed.Ink)
		}
		if move := a.autoMove(k); move != nil && a.button(c, a.L.T("og.move"), btnText, t.ControlSM, t.Bg) {
			move()
		}
		if k.RoundsRun > 0 {
			a.followRounds(c, k)
		}
		if paused {
			a.actKeepButton(c, key+"resume", a.L.T("keep.resume"), a.L.T("keep.act.resuming"), k.Title, btnSecondary, t.ControlSM, t.Bg, k.ID, "resume", "")
			return
		}
		ui.Row(c.Key("acts")).Gap(t.S1).AlignItems(ui.Center).Children(func() {
			if !k.Running {
				a.actKeepButton(c, key+"look", a.L.T("keep.look"), a.L.T("keep.act.looking"), k.Title, btnText, t.ControlSM, t.Bg, k.ID, "look_now", "")
			}
			if a.actBusy(key + "pause") {
				a.busyButton(c, a.L.T("keep.act.pausing"), k.Title, t.ControlSM, t.Bg)
				return
			}
			a.menuOpener(c, "follow-pause", a.L.T("keep.pause"), k.Title, btnText, t.ControlSM, t.Bg, func(m *ui.Menu) { a.keepPauseItems(m, k.ID) })
		})
	})
}

// followRounds opens the rounds it has run.
func (a *App) followRounds(c *ui.Context, k *protocol.KeepSheet) {
	w := "auto.follow.rounds"
	if k.RoundsRun == 1 {
		w = "auto.follow.round"
	}
	if a.quietButton(c, "follow-rounds", a.L.T(w, k.RoundsRun), "", false, 1) {
		a.openKeep(k.ID)
	}
}

// keepPauseItems are Pause's choices, for an Auto and for a task in rounds.
func (a *App) keepPauseItems(m *ui.Menu, id string) {
	now := a.Now()
	morning := time.Date(now.Year(), now.Month(), now.Day()+1, 8, 0, 0, 0, now.Location())
	for _, p := range []struct {
		key   string
		until time.Time
	}{{"keep.pause.hour", now.Add(time.Hour)}, {"keep.pause.morning", morning}, {"keep.pause.week", now.Add(7 * 24 * time.Hour)}, {"keep.pause.resume", time.Time{}}} {
		if m.Item(a.L.T(p.key)).ID(p.key).Chosen() {
			until := ""
			if !p.until.IsZero() {
				until = p.until.UTC().Format(time.RFC3339)
			}
			// D715 (tapnow): the tap's own id, answered by its action_result.
			a.actKeep("keep:"+id+":pause", id, "pause", until)
		}
	}
}
