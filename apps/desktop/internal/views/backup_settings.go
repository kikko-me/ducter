package views

// D1212 (design/backup.md): 备份 / Backup in Settings › 在哪儿运行 / Where it runs: one row, then one page that
// says where backups stand. The card with the place keeps its spot from the first look at it to every night
// after; only what changed comes in. The web's backup-settings.tsx.

import (
	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/backup"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// backupRow is the row, where the home has backups to speak of.
func (a *App) backupRow(c *ui.Context) {
	st := a.backupNow()
	if !st.Known {
		return
	}
	a.group(c, "backup", "", "", func() {
		facts, bad := a.backupFacts(st.View)
		if a.onwardRow(c, "backup", a.clayTile(c, "set_folders", false), a.L.T("bk.row"), facts, bad) {
			a.openMove("backup")
			a.Backup.Nudge()
		}
	})
}

func (a *App) backupScreen() backupScreen {
	return backupScreenOf(a.backupNow().View, a.bk.open, a.bk.shut, a.bk.anew, a.backupPicks())
}

// backupHead is the page's title and what the way back is called.
func (a *App) backupHead() (title, up string) {
	v, s := a.backupNow().View, a.backupScreen()
	up = a.L.T("settings.tab.run")
	if s.change {
		up = a.L.T("bk.row")
	}
	switch s.id {
	case "places":
		return a.L.T("bk.where"), up
	case "folder":
		return a.L.T("bk.folder.title"), a.L.T("bk.where")
	case "bucket":
		return a.L.T("bk.bucket.title"), a.L.T("bk.where")
	case "look":
		if l := v.Look; l != nil && l.At == "opened" {
			return a.bkT("bk.look.done", a.backupWhenIn(l.Of)), a.L.T("bk.row")
		}
		return a.L.T("bk.look"), a.L.T("bk.row")
	case "pass":
		title, _, _, _ = a.passSaid(v.Backup, nil)
		return title, up
	}
	return a.L.T("bk.row"), up
}

// backupUp is a step back inside the page; false: the page itself closes.
func (a *App) backupUp() bool {
	s, b := a.backupScreen(), &a.bk
	switch {
	case b.sure != "" && s.id == "status":
		b.sure = ""
	case s.id == "folder" || s.id == "bucket":
		a.backupOpen("places", -1)
	case s.id == "look":
		a.backupLookEnd(false)
	case s.change:
		a.backupOpen("", -1)
	default:
		return false
	}
	return true
}

// backupOpen goes to a page inside this one, and puts away what the last try said.
func (a *App) backupOpen(open string, turn float32) {
	b := &a.bk
	b.open, b.shut, b.sure, b.turn = open, brokeKey(a.backupNow().View.Broke), "", turn
}

// backupPage is the page under its title.
func (a *App) backupPage(c *ui.Context) {
	t := a.T
	st, s := a.backupNow(), a.backupScreen()
	key := s.id
	if key == "checking" {
		key = "status" // the same card
	}
	body := ui.Column(c.Key("bk-body:" + key)).Gap(t.S4).AlignItems(ui.Stretch)
	a.enter(c, body)
	body.Children(func() {
		switch s.id {
		case "places":
			a.backupWhere(c, st, s)
		case "folder", "bucket":
			a.backupForm(c, st, s)
		case "checking":
			a.backupChecking(c, st)
			a.backupLeftHere(c, st)
		case "look":
			a.backupLook(c, st, s.broke)
		case "pass":
			a.backupPass(c, st, s.broke)
			a.backupLeftHere(c, st)
		default:
			a.backupStatus(c, st, s.broke)
		}
	})
	if !st.QuietSince.IsZero() {
		if left := backup.QuietAfter - a.Now().Sub(st.QuietSince); left > 0 {
			c.After(left)
		} else {
			home, _ := a.backupHome()
			a.backupHeard(c, a.bkT("bk.quiet", home))
			return
		}
	}
	if st.Missed != "" {
		a.backupHeard(c, a.L.T("mv.unsent"))
	}
}

func (a *App) backupHeard(c *ui.Context, text string) {
	t := a.T
	uiText(c.Key("bk-heard"), keepClauses(text)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft).Role(ui.RoleStatus)
}

// ---------- the page's pieces ----------

func (a *App) backupLead(c *ui.Context, key, text string) {
	t := a.T
	uiText(c.Key("bk-lead:"+key), keepClauses(text)).FontSize(t.MD).LineHeight(a.leading(1.55)).TextColor(t.InkSoft)
}

// backupBtn is a button that says one verb: while it is on its way it is the same button at work.
func (a *App) backupBtn(c *ui.Context, st backup.State, verb, label string, kind btnKind, h float32, on ui.Color, off bool) bool {
	if st.Doing == verb || verb == "now" && st.Making {
		a.busyButton(c, label, "", h, on)
		return false
	}
	return a.buttonForState(c, label, "", kind, h, on, off)
}

// backupWhat is what a backup holds and what it doesn't, said wherever one is turned on; at, where it is kept.
func (a *App) backupWhat(c *ui.Context, at string) {
	t := a.T
	part := func(key, title, body string, sel bool) {
		ui.Column(c.Key("what:" + key)).Children(func() {
			uiText(c, title).FontSize(t.SM).FontWeight(700).LineHeight(a.leading(1.5)).TextColor(t.InkSoft)
			tx := uiText(c, body).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
			if sel {
				tx.Selectable()
			}
		})
	}
	ui.Column(c.Key("bk-what")).Gap(t.S3).Padding(t.S1, t.S5).Children(func() {
		part("in", a.L.T("bk.in"), keepClauses(a.L.T("bk.in.what")), false)
		part("out", a.L.T("bk.out"), keepClauses(a.L.T("bk.out.what")), false)
		if at != "" {
			part("at", a.L.T("bk.at"), at, true)
		}
	})
}

// backupHereNote: a folder on that computer's own disk goes with it; or nobody can tell whether it is.
func (a *App) backupHereNote(c *ui.Context, p *protocol.BackupPlace) {
	if p != nil && p.Here {
		home, _ := a.backupHome()
		a.backupNotice(c, "bk-here", noticeInfo, whySaid{how: a.bkT("bk.here", home)}, "", nil)
	} else if p != nil && p.Unsure {
		a.backupNotice(c, "bk-here", noticeInfo, whySaid{how: a.L.T("bk.here.unsure")}, "", nil)
	}
}

// ---------- choosing a place ----------

func (a *App) backupWhere(c *ui.Context, st backup.State, s backupScreen) {
	t := a.T
	off := st.View.Backup
	// What is where backups go now opens with the passphrase of now, also after there is a newer one.
	if s.change && off.Place != nil {
		a.backupLead(c, "where", a.bkT("bk.change.keep", off.Place.Name))
	} else {
		a.backupLead(c, "where", a.L.T("bk.where.how"))
	}
	w := s.broke
	if w == nil && off.At == "shut" {
		w = &protocol.BackupBroke{Why: "settings_shut"}
	}
	if w != nil {
		tone, sub := noticeAlert, ""
		var act func()
		if label := ownLabel[w.Why]; label != "" {
			act = func() { a.ownBtn(c, st, label, t.Bg) }
		}
		if w.Why == "another" {
			tone = noticeInfo
		}
		if w.Last != "" {
			sub = a.bkT("bk.another.last", a.backupWhenIn(w.Last))
		}
		a.backupNotice(c, "bk-why", tone, a.backupWhy(w.Why, w.Place, true), sub, act)
	} else if l := off.Left; off.At == "off" && l != nil {
		if l.Last != "" {
			a.backupLead(c, "left", a.bkT("bk.left", l.Place.Name, a.backupWhenIn(l.Last)))
		} else {
			a.backupLead(c, "left", a.bkT("bk.left.none", l.Place.Name))
		}
	}
	if !s.change {
		a.backupLeftHere(c, st)
	}
	a.backupPlaces(c, off.Offers, func(o protocol.PlaceOffer) { a.backupUse(protocol.PlacePick{Offer: o.ID}) }, func() {
		if !a.backupPicks() {
			a.backupOpen("folder", 1)
			return
		}
		a.pickBackupFolder(a.L.T("bk.folder.title"), a.L.T("bk.use"), func(p string) {
			if a.mv.sub == "backup" && a.backupScreen().id == "places" { // still asked for
				a.backupUse(protocol.PlacePick{Folder: p})
			}
		}, func() { a.backupOpen("folder", 1) })
	}, func() { a.backupOpen("bucket", 1) }, nil)
	// By choice, and never what it starts as: there is one that opens what is there already.
	if s.change || off.At == "off" && off.Left != nil {
		a.group(c, "bk-fresh", "", "", func() {
			v := a.bk.fresh
			var on bool
			a.row(c, "bk-fresh", a.L.T("bk.with.new"), a.L.T("bk.with.new.line"), func() {
				on = a.switchControl(c, "bk-fresh", a.L.T("bk.with.new"), &v)
			})
			if on {
				a.bk.fresh = v
			}
		})
	}
	a.backupWhat(c, "")
}

// ownLabel: what is in the way when only backups of its own go on: another computer goes on there, or the key is gone.
var ownLabel = map[string]string{"another": "bk.another.fresh", "key_gone": "bk.key_gone.fresh"}

func (a *App) ownBtn(c *ui.Context, st backup.State, label string, on ui.Color) {
	if a.backupBtn(c, st, "use", a.L.T(label), btnSecondary, a.T.ControlSM, on, false) {
		a.backupOwn()
	}
}

// backupNotAnew is a new passphrase that didn't come to be, said where it was asked for; or one that nobody was
// ever shown, which can't have been written down.
func (a *App) backupNotAnew(c *ui.Context, w *protocol.BackupBroke) {
	if w != nil && w.Why == "failed" && !a.bk.anew {
		a.backupNotice(c, "bk-unseen", noticeAlert, whySaid{a.L.T("bk.pass.unseen"), a.L.T("bk.pass.unseen.how")}, "", nil)
	} else if w != nil {
		why := a.backupWhy(w.Why, w.Place, false)
		a.backupNotice(c, "bk-not-anew", noticeAlert, whySaid{a.L.T("bk.new.no"), a.bkT("bk.err", why.title, why.how)}, "", nil)
	}
}

func (a *App) backupForm(c *ui.Context, st backup.State, s backupScreen) {
	t := a.T
	b, kind := &a.bk, s.id
	why := ""
	var place *protocol.BackupPlace
	if w := s.broke; w != nil && w.Place != nil && w.Place.Kind == kind {
		why, place = w.Why, w.Place
		if k := brokeKey(w); b.seed != k { // a try that ended before this page opened
			b.seed = k
			b.form.fill(place)
		}
	}
	pick := b.form.pick(kind)
	send := func() {
		if p := b.form.pick(kind); p != nil {
			a.backupUse(*p)
		}
	}
	if kind == "bucket" {
		ui.Column(c.Key("bk-how")).Gap(t.S1).AlignItems(ui.Start).Children(func() {
			a.backupLead(c, "bucket", a.L.T("bk.bucket.how"))
			a.bucketHelp(c)
		})
	}
	a.moveCard(c, "bk-form", true, func() { a.placeFields(c, kind, &b.form, why, place, false, send) })
	hint := ""
	if b.fresh {
		hint = a.L.T("bk.with.new.on")
	}
	a.moveGo(c, hint, func() {
		if a.backupBtn(c, st, "use", a.L.T("bk.use"), btnPrimary, t.ControlMD, t.Bg, pick == nil) {
			send()
		}
	})
}

// ---------- the place, looked at ----------

func (a *App) backupChecking(c *ui.Context, st backup.State) {
	t := a.T
	b := st.View.Backup
	a.backupLead(c, "status", a.L.T("bk.checking.how"))
	a.group(c, "bk-card", "", "", func() {
		if p := b.Place; p != nil {
			a.placeHead(c, p.Kind, p.App, p.Name, p.Account)
		}
		a.tileRowNow(c, nil, func() { a.backupWaits(c, a.L.T("bk.checking")) }, nil)
	})
	if b.Asks {
		home, _ := a.backupHome()
		a.backupNotice(c, "bk-asks", noticeInfo, whySaid{how: a.bkT("bk.asks", home)}, "", nil)
	}
	if b.Was != nil {
		a.backupLead(c, "was", a.bkT("bk.checking.was", b.Was.Name))
	}
	a.moveGo(c, "", func() {
		if a.backupBtn(c, st, "cancel", a.L.T("bk.cancel"), btnSecondary, t.ControlMD, t.Bg, false) {
			a.bk.open = ""
			a.backupDo(protocol.BackupVerb{Do: "cancel"})
		}
	})
}

// tileRowNow is the row under the place: on the text column, one height whatever it says.
func (a *App) tileRowNow(c *ui.Context, tile func(), words func(), control func()) {
	t := a.T
	a.sep(c)
	ui.Row(c.Key("bk-now")).Gap(t.S3).Padding(t.S4, t.S5).MinHeight(76).AlignItems(ui.Center).Children(func() {
		a.tileCol(c, tile)
		a.wordsThenControl(c, words, control)
	})
}

// ---------- the passphrase, once ----------

func (a *App) backupPass(c *ui.Context, st backup.State, broke *protocol.BackupBroke) {
	t := a.T
	b := st.View.Backup
	home, _ := a.backupHome()
	written := func() { a.backupDo(protocol.BackupVerb{Do: "written"}) }
	_, lead, keep, old := a.passSaid(b, st.View.Former)
	// Nothing has changed yet: the way back to how it was.
	no := func() {
		if b.Fresh && a.backupBtn(c, st, "cancel", a.L.T("bk.cancel"), btnText, t.ControlMD, t.Bg, false) {
			a.backupDo(protocol.BackupVerb{Do: "cancel"})
		}
	}
	if b.Passphrase == "" {
		a.backupLead(c, "pass", lead)
		a.backupNotAnew(c, broke)
		a.moveGo(c, "", func() {
			if a.backupBtn(c, st, "new_passphrase", a.L.T("bk.pass.new"), btnPrimary, t.ControlMD, t.Bg, false) {
				a.backupAnew()
			}
			if a.backupBtn(c, st, "written", a.L.T("bk.pass.done"), btnText, t.ControlMD, t.Bg, false) {
				written()
			}
			no()
		})
		return
	}
	a.backupLead(c, "pass", lead)
	a.backupNotAnew(c, broke)
	a.moveCard(c, "bk-pass", true, func() {
		ui.Column(c.Key("pass")).Gap(t.S1).Children(func() {
			uiText(c, a.L.T("bk.pass.label")).FontSize(t.SM).FontWeight(700).TextColor(t.InkMuted).AccessHidden(true)
			a.codeToCopyAs(c, "bk-pass", a.L.T("bk.pass.label"), b.Passphrase, false, t.Surface)
		})
	})
	ui.Column(c.Key("bk-keep")).Gap(t.S2).Padding(t.S1, t.S5).Children(func() {
		uiText(c, keepClauses(a.L.T("bk.pass.lost"))).FontSize(t.SM).FontWeight(700).LineHeight(a.leading(1.5)).TextColor(t.Ink)
		uiText(c, keepClauses(a.bkT("bk.pass.keep", home))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
		if b.Place != nil && b.Place.Kind == "bucket" {
			uiText(c, keepClauses(a.L.T("bk.pass.bucket"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
		}
		if keep != "" {
			uiText(c, keepClauses(keep)).FontSize(t.SM).FontWeight(700).LineHeight(a.leading(1.5)).TextColor(t.Ink)
		}
		for _, x := range old {
			if x != "" {
				uiText(c, keepClauses(x)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
			}
		}
	})
	a.backupHereNote(c, b.Place)
	hint := a.L.T("bk.pass.hint")
	if b.Fresh { // two buttons leave it no room beside them
		hint = ""
	}
	a.moveGo(c, hint, func() {
		if a.backupBtn(c, st, "written", a.L.T("bk.pass.done"), btnPrimary, t.ControlMD, t.Bg, false) {
			written()
		}
		no()
	})
	if b.Fresh {
		uiText(c.Key("bk-hint"), keepClauses(a.L.T("bk.pass.hint"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
	}
}

// ---------- on ----------

// backupLeftHere is what this Ducter came back without: it is this home's, so it is said wherever its backups stand.
func (a *App) backupLeftHere(c *ui.Context, st backup.State) {
	said := a.flawsSaid(nil, st.View.Left, nil, nil)
	if len(said) == 0 {
		return
	}
	a.group(c, "bk-left", "", "", func() {
		for _, x := range said {
			x.alone = true
			a.backupFlaw(c, x)
		}
	})
}

func (a *App) backupStatus(c *ui.Context, st backup.State, broke *protocol.BackupBroke) {
	t := a.T
	b, v := &a.bk, st.View.Backup
	place := v.Place
	if place == nil {
		place = &protocol.BackupPlace{Kind: "folder", Name: a.L.T("bk.there")}
	}
	first, going, bad := v.At == "first", v.Going, v.Trouble
	failing := bad != nil && going == nil
	how := "bk.on.how"
	if first && !failing && v.Up == nil {
		how = "bk.first.how"
	}
	now := func(label string, kind btnKind) {
		if a.backupBtn(c, st, "now", label, kind, t.ControlSM, t.Surface, false) {
			a.backupDo(protocol.BackupVerb{Do: "now"})
		}
	}
	a.backupLead(c, "status", a.L.T(how))
	a.group(c, "bk-card", "", "", func() {
		a.placeHead(c, place.Kind, place.App, place.Name, place.Account)
		title, line := a.L.T("bk.last"), ""
		switch {
		case first && failing:
			title = a.L.T("bk.first.wait")
		case first:
			title, line = a.L.T("bk.first.now"), a.L.T("bk.first.soon")
		case going != nil:
			title = a.L.T("bk.going.title")
		case v.Last != nil:
			line = a.backupWhen(v.Last.At)
		}
		sent := ""
		if !failing && going == nil {
			sent = a.upSaid(v.Up, place.Name, first)
		}
		if first && sent != "" {
			line = ""
		}
		var control func()
		if !first && going == nil && !failing {
			control = func() { now(a.L.T("bk.do"), btnSecondary) }
		}
		a.tileRowNow(c, nil, func() {
			if going == nil {
				uiText(c, title).FontSize(t.MD).FontWeight(700).LineHeight(a.leading(1.4))
				if line != "" {
					uiText(c, line).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
				}
				if sent != "" {
					uiText(c.Key("up"), keepClauses(sent)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
				}
				return
			}
			a.backupGoing(c, title, "bk.going", going.Done, going.Size)
		}, control)
		if failing {
			a.backupBad(c, st, bad, place, now)
		}
		for _, x := range a.flawsSaid(v.Flaws, st.View.Left, place, st.View.Again) {
			a.backupFlaw(c, x)
		}
	})
	if place.Kind == "drive" && !failing {
		ui.Column(c.Key("bk-drive")).Padding(t.S1, t.S5).Children(func() {
			uiText(c, keepClauses(a.driveSaid(first, place.Name, v.Up))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
		})
	}
	a.backupNotAnew(c, broke)
	a.backupHereNote(c, place)
	a.group(c, "bk-acts", "", "", func() {
		if !first && a.onwardRow(c, "bk-look", nil, a.L.T("bk.look"), []string{a.L.T("bk.look.line")}, false) {
			a.backupOpen("look", 1)
			if st.View.Look == nil {
				a.backupDo(protocol.BackupVerb{Do: "days"})
			}
		}
		if b.sure == "new" {
			keep, yes := a.confirmRowTitled(c, "bk-new", a.L.T("bk.new"), a.newAsk(place, st.View.Former), a.formerKeep(place, st.View.Former), a.L.T("bk.new.leak"), a.L.T("bk.new.keep"), a.L.T("bk.new.go"))
			if keep || yes {
				b.sure = ""
			}
			if yes {
				a.backupAnew()
			}
		} else if a.onwardRow(c, "bk-new", nil, a.L.T("bk.new"), []string{a.L.T("bk.new.line")}, false) {
			b.sure = "new"
		}
		if a.onwardRow(c, "bk-change", nil, a.L.T("bk.change"), []string{a.L.T("bk.change.line")}, false) {
			b.fresh = false
			a.backupOpen("places", 1)
		}
		if b.sure == "stop" {
			keep, yes := a.confirmRowTitled(c, "bk-stop", a.L.T("bk.stop"), a.bkT("bk.stop.ask", place.Name), "", "", a.L.T("bk.stop.keep"), a.L.T("bk.stop.go"))
			if keep || yes {
				b.sure = ""
			}
			if yes {
				b.open = ""
				a.backupDo(protocol.BackupVerb{Do: "stop"})
			}
		} else if a.onwardRow(c, "bk-stop", nil, a.L.T("bk.stop"), []string{a.bkT("bk.stop.line", place.Name)}, false) {
			b.sure = "stop"
		}
	})
	if former := st.View.Former; len(former) > 0 || st.View.Aside > 0 {
		ui.Column(c.Key("bk-former")).Children(func() {
			ui.Row(c).Padding(0, t.S5).Children(func() { a.lendFold(c, "bk-former", a.L.T("bk.former"), &b.former) })
			if b.former {
				box := ui.Column(c.Key("in")).Gap(t.S3).Padding(t.S1, t.S5)
				a.enter(c, box)
				box.Children(func() {
					if n := st.View.Aside; n > 0 {
						uiText(c, keepClauses(a.bkT("bk.aside", place.Name, tidySize(n)))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
					}
					for _, x := range former {
						ui.Column(c.Key(x.At)).Children(func() {
							uiText(c, keepClauses(a.bkT("bk.former.how", a.formerName(x, place)))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
							uiText(c, x.At).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Selectable()
						})
					}
				})
			}
		})
	}
	ui.Column(c.Key("bk-more")).Children(func() {
		ui.Row(c).Padding(0, t.S5).Children(func() { a.lendFold(c, "bk-what", a.L.T("bk.what"), &b.what) })
		if b.what {
			box := ui.Column(c.Key("in"))
			a.enter(c, box)
			box.Children(func() { a.backupWhat(c, place.At) })
		}
	})
}

// backupGoing is what is on its way: how far, and its bar. size 0: not counted yet.
func (a *App) backupGoing(c *ui.Context, title, key string, done, size float64) {
	t := a.T
	ui.Row(c.Key("bk-going")).Gap(t.S3).AlignItems(ui.Baseline).Children(func() {
		uiText(c, title).FontSize(t.MD).FontWeight(700).LineHeight(a.leading(1.4)).Grow(1).Basis(0).MinWidth(0)
		if size > 0 {
			uiText(c, a.bkT(key, tidySize(done), tidySize(size))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Shrink(0)
		}
	})
	ui.Column(c.Key("bk-bar")).Height(t.SM * a.leading(1.5)).Justify(ui.Center).Children(func() {
		f := 0.0
		if size > 0 {
			f = done / size
		}
		a.progressWide(c, "backup", a.L.T("bk.progress"), f)
	})
	if size > 0 && a.stands(c, &a.bk.stood, key, int64(done)) {
		uiText(c.Key("bk-still"), keepClauses(a.L.T("bk.still"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
	}
}

// ---------- looking into one ----------

// backupLookEnd goes back to how backups stand. One that is being opened goes on, unless stop.
func (a *App) backupLookEnd(stop bool) {
	l := a.backupNow().View.Look
	a.backupOpen("", -1)
	a.bk.names.left = false
	if stop || l == nil || l.At != "opening" {
		a.backupDo(protocol.BackupVerb{Do: "close"})
	}
}

// backupLook is one of the backups as a folder: which one, on its way, where it is.
func (a *App) backupLook(c *ui.Context, st backup.State, broke *protocol.BackupBroke) {
	t := a.T
	home, _ := a.backupHome()
	l := st.View.Look
	if l == nil {
		l = &protocol.BackupLook{At: "listing"}
	}
	list := func() { a.bk.names.left = false; a.backupDo(protocol.BackupVerb{Do: "days"}) }
	switch {
	case l.At == "opened":
		a.backupLead(c, "opened", a.L.T("bk.look.done.how"))
		a.group(c, "bk-card", "", "", func() {
			a.tileRowNow(c, a.placeTile(c, "folder", ""), func() {
				uiText(c, keepClauses(a.bkT("bk.look.at", home))).FontSize(t.MD).FontWeight(700).LineHeight(a.leading(1.4))
				uiText(c, l.Folder).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Selectable()
			}, func() {
				if a.backupHere() && a.Media != nil && a.button(c, a.L.T("file.reveal"), btnSecondary, t.ControlSM, t.Surface) {
					a.Media.Reveal(l.Folder)
				}
			})
			if s := l.Without; s != nil {
				a.backupFlaw(c, flawSaid{id: "left", title: a.bkT(few("bk.look.without", s.N), itoa(int64(s.N))), names: a.namesSaid(s)})
			}
			if s := l.Older; s != nil {
				a.backupFlaw(c, flawSaid{id: "older", title: a.bkT(few("bk.look.older", s.N), itoa(int64(s.N))), names: a.namesSaid(s)})
			}
			if n := l.Missing; n > 0 {
				a.backupFlaw(c, flawSaid{id: "missing", title: a.bkT(few("bk.look.missing", n), moveCount(int64(n)))})
			}
			if s := l.Shut; s != nil {
				a.backupFlaw(c, flawSaid{id: "shut", title: a.bkT(few("bk.look.shut", s.N), itoa(int64(s.N))), how: a.L.T("bk.look.shut.how")})
			}
		})
		a.moveGo(c, "", func() {
			if a.button(c, a.L.T("bk.look.ok"), btnPrimary, t.ControlMD, t.Bg) {
				a.backupLookEnd(true)
			}
			if a.backupBtn(c, st, "days", a.L.T("bk.look.another"), btnText, t.ControlMD, t.Bg, false) {
				list()
			}
		})
	case l.At == "opening":
		a.backupLead(c, "look", a.bkT("bk.look.how", home))
		a.group(c, "bk-card", "", "", func() {
			a.tileRowNow(c, a.placeTile(c, "folder", ""), func() {
				a.backupGoing(c, a.bkT("bk.look.opening", a.backupWhenIn(l.Of)), "bk.look.going", l.Done, l.Size)
			}, nil)
		})
		a.moveGo(c, "", func() {
			if a.button(c, a.L.T("bk.look.stop"), btnSecondary, t.ControlMD, t.Bg) {
				a.backupLookEnd(true)
			}
		})
	case l.At == "days" && len(l.Backups) == 0:
		a.backupLead(c, "look", a.L.T("bk.look.none"))
	case l.At == "days":
		a.backupLead(c, "look", a.bkT("bk.look.how", home))
		if broke != nil {
			a.backupNotice(c, "bk-why", noticeAlert, a.backupWhy(broke.Why, broke.Place, false), "", nil)
		}
		a.group(c, "bk-days", "", "", func() {
			// The last row in sight is cut under its day: it is seen that there are more.
			row := 2*t.S4 + t.MD*a.leading(1.4) + t.SM*a.leading(1.5) + 4
			a.dayList(c, len(l.Backups), 5.6*row/(dayLineH+1), func(i int) {
				x := l.Backups[i]
				if a.onwardRow(c, "bk-day:"+x.ID, nil, a.backupWhen(x.At), append(a.lacksSaid(x), tidySize(x.Bytes)), false) {
					a.backupDo(protocol.BackupVerb{Do: "open", ID: x.ID, Lang: string(a.L.Lang)})
				}
			})
		})
	case broke != nil:
		a.backupLead(c, "look", a.bkT("bk.look.how", home))
		a.backupNotice(c, "bk-why", noticeAlert, a.backupWhy(broke.Why, broke.Place, false), "", func() {
			if a.backupBtn(c, st, "days", a.L.T("bk.again"), btnSecondary, t.ControlSM, t.Bg, false) {
				list()
			}
		})
	default:
		a.backupLead(c, "look", a.bkT("bk.look.how", home))
		a.group(c, "bk-card", "", "", func() {
			a.tileRowNow(c, a.placeTile(c, "folder", ""), func() { a.backupWaits(c, a.L.T("bk.look.listing")) }, nil)
		})
	}
}

// backupWaits is what is being looked at, with the shared spinner.
func (a *App) backupWaits(c *ui.Context, said string) {
	t := a.T
	ui.Row(c.Key("bk-look")).Gap(t.S2).AlignItems(ui.Center).Role(ui.RoleStatus).Children(func() {
		ui.Box(c).Size(14, 14).Shrink(0).Center().AccessHidden(true).Children(func() { ui.Spinner(c).Size(12, 12) })
		uiText(c, said).FontSize(t.MD).FontWeight(700).LineHeight(a.leading(1.4))
	})
}

// backupFlaw is one thing that isn't as it should be, under the last backup: a loss in the title's own weight, a
// file that can't be read as a quiet line.
func (a *App) backupFlaw(c *ui.Context, x flawSaid) {
	t := a.T
	ink, weight := t.Ink, 700
	if !x.loud {
		ink, weight = t.InkSoft, 500
	}
	n := &a.bk.names
	open := map[string]*bool{"gone": &n.gone, "lost": &n.lost, "again": &n.again, "skipped": &n.skipped, "left": &n.left, "missing": &n.missing, "older": &n.older, "came": &n.came, "here": &n.here}[x.id]
	var act func()
	if x.do != "" {
		act = func() {
			st := a.backupNow()
			if st.View.Again != nil && st.View.Again.At == "asking" && x.do == "again" {
				st.Doing = "again" // it goes on after the door has answered
			}
			if a.backupBtn(c, st, x.do, x.act, btnSecondary, t.ControlSM, t.Surface, false) {
				a.backupDo(protocol.BackupVerb{Do: x.do})
			}
		}
	}
	a.sep(c)
	foot := t.S4
	if x.names != nil && !*open {
		foot = t.S1 // the way to the names is tall enough to press; its own air is under it
	}
	ui.Row(c.Key("bk-flaw:"+x.id)).Gap(t.S3).Padding(t.S4, t.S5, foot, t.S5).AlignItems(ui.Center).Children(func() {
		if !x.alone {
			a.tileCol(c, nil)
		}
		a.wordsThenControl(c, func() {
			uiText(c, keepClauses(x.title)).FontSize(t.MD).FontWeight(weight).LineHeight(a.leading(1.4)).TextColor(ink)
			if x.how != "" {
				uiText(c, keepClauses(x.how)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
			}
			if x.names != nil {
				a.whichOnes(c, x.id, x.names, open)
			}
		}, act)
	})
}

// whichOnes is the names behind one press.
func (a *App) whichOnes(c *ui.Context, key string, names []string, open *bool) {
	t := a.T
	a.lendFold(c, "bk-which:"+key, a.L.T("bk.flaw.which"), open)
	if !*open {
		return
	}
	box := ui.Column(c.Key("bk-names:" + key)).Gap(2)
	a.enter(c, box)
	box.Children(func() {
		for i, s := range names {
			uiText(c.Key(i), s).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Selectable()
		}
	})
}

// backupBad is what is in the way, under the last one that worked: quiet at first, in the failed ink after
// seven days.
func (a *App) backupBad(c *ui.Context, st backup.State, bad *protocol.BackupTrouble, place *protocol.BackupPlace, now func(string, btnKind)) {
	t := a.T
	why, ink, clock := a.backupWhy(bad.Why, place, false), t.Ink, bad.Why == "clock_here"
	if bad.Long {
		ink = t.Failed.Ink
	}
	a.sep(c)
	ui.Row(c.Key("bk-bad")).Gap(t.S3).Padding(t.S4, t.S5).AlignItems(ui.Center).Children(func() {
		a.tileCol(c, nil)
		a.wordsThenControl(c, func() {
			uiText(c, keepClauses(why.title)).FontSize(t.MD).FontWeight(700).LineHeight(a.leading(1.4)).TextColor(ink)
			said := []string{why.how}
			if bad.Why == "not_up" {
				said = append(said, a.waitsSaid(st.View.Backup.Up, st.View.Backup.At == "first")...)
			}
			since := "bk.since"
			if bad.Why == "not_up" {
				since = "bk.since.not_up"
			}
			if !clock { // nothing has a date from it, and only the person's own word helps
				said = append(said, a.bkT(since, a.backupWhenIn(bad.Since)))
			}
			for i, s := range said {
				uiText(c.Key(i), keepClauses(s)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
			}
		}, func() {
			if label := ownLabel[bad.Why]; label != "" {
				a.ownBtn(c, st, label, t.Surface)
				return
			}
			// What only the form can put right: another key, or the region.
			if label := map[string]string{"key_refused": "bk.rekey", "no_access": "bk.rekey", "read_only": "bk.rekey", "region": "bk.reregion"}[bad.Why]; label != "" && place.Kind == "bucket" {
				if a.button(c, a.L.T(label), btnSecondary, t.ControlSM, t.Surface) {
					a.backupOpen("bucket", 1)
					a.bk.fresh, a.bk.form = false, placeForm{address: addressOf(place.At), bucket: place.Name, asks: bad.Why == "region"}
				}
				return
			}
			if clock {
				now(a.L.T("bk.do"), btnSecondary)
				return
			}
			now(a.L.T("bk.again"), btnSecondary)
		})
	})
}
