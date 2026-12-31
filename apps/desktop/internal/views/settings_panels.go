package views

import (
	"errors"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/local"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// The app's own tabs of Settings (D150): Look and sound, Where it runs,
// Updates and about. The partner's three are in partner.go.

// ---------- 外观和声音 / Look and sound ----------

// cheerFor is how long the partner on the preview smiles after a choice.
const cheerFor = 1600 * time.Millisecond

func (a *App) cheer() { a.settings.cheer = a.Now().UnixNano() }

func (a *App) lookPanel(c *ui.Context) {
	ss := &a.settings
	a.panelHead(c, TabLook, a.L.T("settings.lede.look"))
	a.lookPreview(c)
	a.group(c, "look", a.L.T("settings.look.group"), "", func() {
		// D673: the installed themes, Pebble first, 换回 Pebble always one tap away.
		a.themeList(c)
		// D302: light, dark, or as macOS is (the default), live.
		modes := []string{"system", "light", "dark"}
		msel := 0
		for i, m := range modes {
			if m == a.Local.Appearance() {
				msel = i
			}
		}
		a.row(c, "appearance", a.L.T("settings.look.mode"), "", func() {
			labels := []string{a.L.T("settings.look.mode.system"), a.L.T("settings.look.mode.light"), a.L.T("settings.look.mode.dark")}
			if i := a.choices(c, "appearance", a.L.T("settings.look.mode"), labels, msel); i >= 0 {
				a.SetAppearance(modes[i])
				a.cheer()
			}
		})
		// D457: an opened task, comfortable (the default) or compact; ⌘⇧D too.
		dsel := 0
		if a.compact() {
			dsel = 1
		}
		a.row(c, "density", a.L.T("density.title"), a.L.T("density.help"), func() {
			labels := []string{a.L.T("density.comfortable"), a.L.T("density.compact")}
			if i := a.choices(c, "density", a.L.T("density.title"), labels, dsel); i >= 0 {
				a.Local.SetDensity([]string{"comfortable", "compact"}[i])
				a.cheer()
			}
		})
		// D306: the menu bar extra, on by default; the way back after Don't
		// show in the menu bar.
		a.row(c, "menubar", a.L.T("settings.menubar"), a.L.T("settings.menubar.help"), func() {
			on := a.MenuBarOn()
			if a.switchControl(c, "menubar", a.L.T("settings.menubar"), &on) {
				a.SetMenuBar(on)
				a.cheer()
			}
		})
	})
	a.group(c, "lang", a.L.T("settings.lang.group"), "", func() {
		opts := interfaceLangs
		cur := "auto"
		if a.Local != nil {
			cur = a.Local.Lang()
		}
		sel := 0
		for i, o := range opts {
			if o == cur {
				sel = i
			}
		}
		a.row(c, "lang", a.L.T("settings.lang.title"), a.L.T("settings.lang.help"), func() {
			labels := []string{a.L.T("settings.lang.auto"), a.L.T("settings.lang.zh"), a.L.T("settings.lang.en")}
			if i := a.choices(c, "lang", a.L.T("settings.lang.title"), labels, sel); i >= 0 {
				a.SetInterfaceLanguage(opts[i])
				a.cheer()
			}
		})
		dsel := 0
		if a.Local.DetailsShown() {
			dsel = 1
		}
		a.row(c, "details", a.L.T("settings.details.title"), a.L.T("settings.details.note"), func() {
			labels := []string{a.L.T("settings.details.folded"), a.L.T("settings.details.shown")}
			if i := a.choices(c, "details", a.L.T("settings.details.title"), labels, dsel); i >= 0 {
				a.Local.SetDetailsShown(i == 1)
				// The preference applies anew: no message keeps a flip.
				for k := range a.open {
					if strings.HasPrefix(k, "det:") {
						delete(a.open, k)
					}
				}
				a.cheer()
			}
		})
	})
	a.group(c, "sound", a.L.T("settings.sound"), "", func() {
		playing := ss.sound != nil
		if playing && a.Now().UnixNano()-ss.soundFrom > int64(5*time.Second) {
			ss.sound.Stop(600 * time.Millisecond)
			ss.sound, playing = nil, false
		}
		if v, ch := a.soundRow(c, playing); ch {
			a.Local.SetSound(v)
		}
	})
	if a.hears() {
		a.voiceSettings(c) // D305
	}
}

// soundRow is the intro's sound: a quiet Play beside its switch, so you
// hear what you turn on.
func (a *App) soundRow(c *ui.Context, playing bool) (bool, bool) {
	t := a.T
	ss := &a.settings
	on, changed := a.Local.Sound(), false
	a.row(c, "sound", a.L.T("settings.sound.row"), a.L.T("settings.sound.note"), func() {
		if a.PlayTitle != nil {
			label := a.L.T("settings.sound.play")
			if playing {
				label = a.L.T("settings.sound.stop")
				c.After(250 * time.Millisecond)
			}
			if a.button(c, label, btnSecondary, t.ControlSM, t.Surface) {
				if playing {
					a.stopPreview()
				} else {
					ss.sound, ss.soundFrom = a.PlayTitle(), a.Now().UnixNano()
					a.cheer()
				}
			}
		}
		changed = a.switchControl(c, "sound", a.L.T("settings.sound.row"), &on)
	})
	return on, changed
}

func (a *App) stopPreview() {
	if s := a.settings.sound; s != nil {
		s.Stop(300 * time.Millisecond)
		a.settings.sound = nil
	}
}

// lookPreview is a small stage of the window as it looks now: the clay
// partner, one message of yours and its answer in this window's language,
// and Details as you set it. The partner smiles for a moment when you pick
// something here.
func (a *App) lookPreview(c *ui.Context) {
	t := a.T
	face := theme.Idle
	if since := a.Now().UnixNano() - a.settings.cheer; a.settings.cheer != 0 && since < int64(cheerFor) {
		face = theme.Done
		c.After(time.Duration(int64(cheerFor) - since))
	}
	if a.settings.sound != nil {
		face = theme.Done
	}
	ui.Row(c.Key("look-preview")).Gap(t.S5).AlignItems(ui.End).Padding(t.S5, t.S6).Radius(t.RadiusXL).Background(t.Bg).
		Border(1, t.Line).Role(ui.RoleGroup).Label(a.L.T("settings.preview")).Children(func() {
		a.avatar(c, face, 104)
		ui.Column(c).Grow(1).MinWidth(0).Gap(t.S2).Children(func() {
			r := t.BubbleRadius
			ui.Row(c).Children(func() {
				ui.Spacer(c)
				uiText(c, a.L.T("settings.preview.user")).FontSize(t.Bubble).LineHeight(a.leading(1.5)).TextColor(t.OnUserBubble).
					Padding(t.S2+2, t.S4-2).Radius(r[0], r[1], r[2], r[3]).Background(t.UserBubble).MaxWidthPercent(84)
			})
			ui.Row(c).Children(func() {
				uiText(c, a.L.T("settings.preview.reply")).FontSize(t.PartnerSize).LineHeight(a.leading(1.5)).TextColor(t.OnPartnerBubble).
					Padding(t.S2+2, t.S4-2).Radius(r[1], r[0], r[3], r[2]).Background(t.PartnerBubble).Shadow(0, 2, 0, 0, t.Line).MaxWidthPercent(84)
				ui.Spacer(c)
			})
			if a.Local.DetailsShown() {
				ui.Row(c).Padding(0, 0, 0, t.S4-2).Children(func() {
					a.markIn(c, drawCheck, t.Done.Ink, a.L.T("settings.preview.noted"), t.InkMuted)
				})
			}
		})
	})
}

// ---------- 在哪儿运行 / Where it runs ----------

func (a *App) runPanel(c *ui.Context) {
	t := a.T
	name := a.personaName()
	a.panelHead(c, TabRun, a.L.T("settings.lede.run"))
	// D475: a window on a home elsewhere has the head and the home's card below; the group shows
	// only when there is something to do here (let this Mac work, use one here, connect elsewhere).
	showWhere := true
	if a.Backend == nil && !a.askStopHere && a.LocalHome == nil && a.hereBackend == nil {
		host := hostOf(a.URL)
		remote := host != "" && !isLoopback(host)
		if home := a.homeDevice(); home != nil && (home.Kind == "server" || !a.onThisMachine()) {
			remote = true
		}
		showWhere = a.moveCan() || a.movedFromHere() || !(remote && !a.canWork() && a.UseLocal == nil && a.Pair == nil)
		// D589: on a home on this Mac that this window didn't start, the group would be the place's
		// name alone, over the places map naming it again: it shows only with something to do here.
		if !remote && !a.askStopHere && a.Pair == nil {
			showWhere = false
		}
	}
	// D365: no group title: the page's title already says it, and the computer is the first row.
	if showWhere {
		a.group(c, "where", "", "", func() {
			if a.Backend == nil {
				// The window talks to a Ducter it didn't start: say where it lives and that
				// closing the window doesn't stop it (never a bare or empty address).
				host := hostOf(a.URL)
				remoteHome := host != "" && !isLoopback(host)
				// D469: the head says where it lives and that closing the window doesn't stop it.
				place, line, art := a.L.T("settings.where.here"), "", "mini_awake"
				if remoteHome {
					place, art = host, "server_awake"
				}
				// D469 round 2: the home's own word wins over the address. A home that is a server, or
				// another computer, is named and drawn as itself, never "this Mac" (a home reached over
				// a tunnel answers on 127.0.0.1 too).
				if home := a.homeDevice(); home != nil && (home.Kind == "server" || !a.onThisMachine()) {
					remoteHome, place, art = true, a.deviceNameIn(home), deviceArt(home)
				}
				a.placeRow(c, art, place, line)
				if home := a.homeDevice(); home != nil {
					a.homeRules(c, home)
				}
				a.moveRows(c)
				if remoteHome && a.canWork() && !a.movedFromHere() { // D1211: a Mac it moved from already works for it
					a.workBlock(c, "settings") // D155: Let this Mac do tasks for it
				}
				if a.askStopHere && a.hereBackend != nil {
					a.rowBlock(c, "ask-stop", func() { a.askStopHereCard(c, host) })
				}
				if remoteHome && a.UseLocal != nil && !a.movedFromHere() && a.linkRow(c, "use-here", a.L.T("settings.home.useHere"), a.L.T("settings.where.useHere.help"), false) {
					a.UseLocal()
				}
				if a.Pair != nil && a.linkRow(c, "elsewhere", a.L.T("settings.home.elsewhere"), a.L.T("settings.where.elsewhere.help"), false) {
					a.connectElsewhere()
				}
				if a.movedFromHere() {
					// D1211: what runs here only points the way; nothing to stop.
				} else if a.LocalHome != nil && a.LocalHome.Running() {
					b := a.LocalHome
					a.row(c, "local-home", a.L.T("settings.home.still"), a.L.T("settings.home.still.help", host), func() {
						if a.button(c, a.L.T("settings.home.stop"), btnSecondary, t.ControlSM, t.Surface) {
							a.async(func() { _ = b.Stop() }, func() {})
						}
					})
				} else if a.hereBackend != nil && !a.askStopHere {
					// Switched in this window and kept it running: the ask card is gone, the way to
					// stop it stays here.
					b := a.hereBackend
					a.row(c, "local-home", a.L.T("settings.home.still"), a.L.T("settings.home.still.help", host), func() {
						if a.button(c, a.L.T("settings.home.stop"), btnSecondary, t.ControlSM, t.Surface) {
							a.hereBackend = nil
							a.async(func() { _ = b.Rest() }, func() {})
						}
					})
				}
				return
			}
			var line string
			switch {
			case a.Resting():
				line = a.L.T("settings.run.resting", name)
			case a.Backend.BackgroundBlocked():
				line = a.L.T("settings.run.blocked", name)
			case a.Backend.Background():
				line = "" // D469: the head says it; the row speaks only when it differs
			default:
				line = a.L.T("settings.run.child", name)
			}
			art := "mini_awake"
			if a.Resting() {
				art = "mini_asleep"
			}
			a.placeRow(c, art, a.L.T("settings.where.here"), line)
			if home := a.homeDevice(); home != nil {
				a.homeRules(c, home)
			}
			if a.Backend.BackgroundBlocked() {
				a.row(c, "allow", a.L.T("settings.run.allow"), "", func() {
					if a.button(c, a.L.T("settings.run.allow"), btnSecondary, t.ControlSM, t.Surface) {
						_ = a.Backend.OpenSettings(local.SettingsLoginItems)
					}
				})
			}
			a.moveRows(c)
			if a.Resting() {
				a.row(c, "wake", a.L.T("rest.wake", name), "", func() {
					if a.button(c, a.L.T("rest.wake", name), btnPrimary, t.ControlSM, t.Surface) {
						a.Wake()
					}
				})
			} else {
				a.row(c, "rest", a.L.T("menu.rest"), a.L.T("menu.rest.sub"), func() {
					if a.button(c, a.L.T("settings.rest.go"), btnSecondary, t.ControlSM, t.Surface) {
						a.Rest()
					}
				})
			}
			if a.Pair != nil && a.linkRow(c, "elsewhere", a.L.T("settings.home.elsewhere"), a.L.T("settings.where.elsewhere.help"), false) {
				a.connectElsewhere()
			}
		})
	}
	a.backupRow(c) // D1212
	a.placesMap(c) // D469: where things live, each computer in its clay
	a.dataGroup(c)
	a.group(c, "devices", "", "", func() {
		if a.tileLinkRow(c, "devices", a.clayTile(c, "laptop_awake", false), a.L.T("settings.devices.link"), a.L.T("settings.devices.link.help"), false) {
			a.OpenDevices()
		}
		// D347: the same way in as on Your devices.
		// D365: on the text edge of the row above it, with its own clay (a server, as its line says).
		if a.tileLinkRow(c, "lend", a.clayTile(c, "server_awake", false), a.L.T("lend.entry"), a.L.T("lend.entry.why"), false) {
			a.openLend()
		}
	})
	a.removeEntry(c)
}

// placeRow is the computer Ducter runs on: its clay, its name, and in
// words what happens when the window closes.
// homeRules is where the home keeps its folder (D611) and its GitHub sign-in (D1145). A rule row
// brings no side padding of its own: here it takes the card's text edge and the card's one hairline.
func (a *App) homeRules(c *ui.Context, home *protocol.DeviceView) {
	a.sep(c)
	ui.Column(c.Key("home-rules")).Padding(a.T.S1, a.T.S5).Children(func() {
		a.folderRuleRow(c, home, false)
		a.githubRow(c, home, true)
	})
}

func (a *App) placeRow(c *ui.Context, art, place, line string) {
	// D296: the group's first row like every other one (D289): its clay
	// small in the tile column, the name 18/800, one line.
	a.headRow(c, "place", a.clayTile(c, art, false), place, line, sideMuted, nil)
}

// askStopHereCard: the app now uses a Ducter on another computer; asked
// once whether this Mac's own keeps running. Keep is the default: nothing
// is lost either way, and its data stays in ~/.ducter.
func (a *App) askStopHereCard(c *ui.Context, host string) {
	t := a.T
	unused := a.askStopUnused
	ui.Column(c.Key("ask-stop-here")).Gap(t.S2).Padding(t.S3, t.S4).Radius(t.RadiusMD).Background(t.SurfaceSunken).Children(func() {
		uiText(c, a.L.T("settings.home.ask")).FontSize(t.MD).FontWeight(700).LineHeight(1.4)
		uiText(c, a.L.T("settings.home.ask.body", host)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft)
		if unused {
			uiText(c, a.L.T("settings.home.ask.unused")).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft)
		}
		stop := func() {
			a.askStopHere = false
			b := a.hereBackend
			a.hereBackend = nil
			a.async(func() { _ = b.Rest() }, func() {})
		}
		ui.Row(c).Gap(t.S2).Children(func() {
			// A Ducter only the first run made, never used: stopping is the suggested default.
			if unused {
				if a.button(c, a.L.T("settings.home.stop"), btnPrimary, t.ControlMD, t.SurfaceSunken) {
					stop()
				}
				if a.button(c, a.L.T("settings.home.keep"), btnSecondary, t.ControlMD, t.SurfaceSunken) {
					a.askStopHere = false
				}
				return
			}
			if a.button(c, a.L.T("settings.home.keep"), btnPrimary, t.ControlMD, t.SurfaceSunken) {
				a.askStopHere = false
			}
			if a.button(c, a.L.T("settings.home.stop"), btnSecondary, t.ControlMD, t.SurfaceSunken) {
				stop()
			}
		})
	})
}

// localUnused: this Mac's Ducter was made by the first run and has never had a word or a task.
func (a *App) localUnused() bool {
	return a.S.LastUserSeq == 0 && (a.S.OnHand == nil || len(a.S.OnHand.Tasks) == 0)
}

// dataGroup: the data folder, the log, and the same checks the first run
// makes, as rows.
func (a *App) dataGroup(c *ui.Context) {
	t := a.T
	if a.Backend == nil {
		return
	}
	ss := &a.settings
	a.group(c, "data", a.L.T("settings.data.title"), "", func() {
		a.row(c, "folder", a.L.T("settings.data.folder.row"), tildeHome(a.Backend.DataDir()), func() {
			if a.buttonFor(c, a.L.T("settings.data.open"), a.L.T("settings.data.folder.row"), btnSecondary, t.ControlSM, t.Surface) {
				_ = a.Backend.OpenURL(a.Backend.DataDir())
			}
		})
		a.row(c, "logs", a.L.T("settings.data.logs.row"), a.L.T("settings.data.logs.help"), func() {
			if a.buttonFor(c, a.L.T("settings.data.open"), a.L.T("settings.data.logs.row"), btnSecondary, t.ControlSM, t.Surface) {
				_ = a.Backend.OpenURL(a.Backend.LogPath())
			}
		})
		a.row(c, "check", a.L.T("settings.data.check.row"), a.L.T("settings.data.check.help"), func() {
			if ss.checking {
				uiText(c, a.L.T("settings.data.checking")).FontSize(t.SM).FontWeight(700).TextColor(t.InkMuted)
				return
			}
			if a.button(c, a.L.T("settings.data.run"), btnSecondary, t.ControlSM, t.Surface) {
				ss.checking, ss.err = true, ""
				var r local.Report
				var err error
				a.async(func() { r, err = a.Backend.Doctor() }, func() {
					ss.checking = false
					if err != nil {
						ss.err = err.Error()
						return
					}
					ss.report = &r
				})
			}
		})
		if ss.err != "" || ss.report != nil {
			a.rowBlock(c, "checks", func() {
				if ss.err != "" {
					a.reasonLine(c, ss.err)
				}
				if r := ss.report; r != nil {
					a.checkRows(c, *r)
				}
			})
		}
	})
}

// checkRows lists the checks: a drawn mark and the words, nothing more.
// All good says so in one line, and the rows still show what was checked.
func (a *App) checkRows(c *ui.Context, r local.Report) {
	t := a.T
	all := true
	for _, k := range r.Checks {
		all = all && k.Status == "ok"
	}
	if all {
		uiText(c, a.L.T("settings.data.allgood")).FontSize(t.MD).FontWeight(800).TextColor(t.Done.Ink)
	}
	ui.Column(c.Key("checks")).Gap(t.S2).Children(func() {
		for _, k := range r.Checks {
			if k.Quiet && k.Status == "ok" {
				continue
			}
			// A drawn mark in its state's ink, no tile (D73).
			glyph := drawCheck(t.Done.Ink)
			if k.Status != "ok" {
				// A check that isn't met: × in its ink, never an alarm "!".
				glyph = drawCross(t.Waiting.Ink)
				if k.Required {
					glyph = drawCross(t.NeedsYou.Ink)
				}
			}
			ui.Row(c.Key("check:" + k.ID)).Gap(t.S3).AlignItems(ui.Start).Children(func() {
				ui.Box(c).Size(20, 20).Draw(glyph).Shrink(0)
				ui.Column(c).Gap(1).Grow(1).MinWidth(0).Children(func() {
					uiText(c, k.Label).FontSize(t.MD).FontWeight(700)
					if k.Detail != "" {
						uiText(c, k.Detail).FontSize(t.SM).TextColor(t.InkMuted).MaxLines(2)
					}
				})
			})
		}
	})
}

// ---------- Remove Ducter (D72): last, quiet, exact ----------

// removeEntry is a quiet text button at the end of Where it runs; it
// opens the plan: two choices, then exactly what goes and what stays.
func (a *App) removeEntry(c *ui.Context) {
	t := a.T
	rm, ok := a.Backend.(Remover)
	if a.Backend == nil || !ok {
		return
	}
	r := &a.settings.remove
	if !r.open {
		a.textRow(c, t.ControlSM).Padding(0, t.S1).Children(func() {
			if a.button(c, a.L.T("remove.title"), btnText, t.ControlSM, t.Bg) {
				r.open = true
				a.loadPlan(rm, false)
			}
		})
		return
	}
	a.group(c, "remove", a.L.T("remove.title"), a.L.T("remove.body"), func() {
		if r.done {
			a.rowBlock(c, "done", func() {
				uiText(c, a.L.T("remove.done")).FontSize(t.MD).FontWeight(800)
			})
			return
		}
		a.rowBlock(c, "plan", func() {
			opts := []struct {
				all       bool
				name, sub string
			}{{false, a.L.T("remove.background"), a.L.T("remove.background.sub")}, {true, a.L.T("remove.all"), a.L.T("remove.all.sub")}}
			ui.Column(c).Gap(t.S2).Role(ui.RoleRadioGroup).Label(a.L.T("remove.title")).Children(func() {
				for _, o := range opts {
					on := o.all == r.all
					if a.selectRow(c, "rm:"+o.name, o.name, on, true, false, func() {
						uiText(c, o.name).FontSize(t.MD).FontWeight(700)
						a.note(c, o.sub)
					}) && !on {
						r.all, r.word = o.all, ""
						a.loadPlan(rm, o.all)
					}
				}
			})
			if r.loading {
				a.note(c, a.L.T("settings.data.checking"))
				c.After(300e6)
			}
			if p := r.plan; p != nil && !r.loading {
				for _, w := range p.Warnings {
					a.reasonLine(c, w.Detail)
				}
				if len(p.Remove) > 0 {
					uiText(c, a.L.T("remove.removes")).FontSize(t.SM).FontWeight(800).TextColor(t.InkMuted)
					for _, it := range p.Remove {
						a.planLine(c, "rmi:"+it.Path, it.What, tildeHome(it.Path), true)
					}
				}
				if len(p.Keep) > 0 {
					uiText(c, a.L.T("remove.keeps")).FontSize(t.SM).FontWeight(800).TextColor(t.InkMuted)
					for _, k := range p.Keep {
						a.planLine(c, "rmk:"+k.What, k.What, tildeHome(k.Detail), false)
					}
				}
			}
			if r.err != "" {
				a.reasonLine(c, r.err)
			}
			if r.all {
				word := a.L.T("remove.confirm.word")
				ui.TextInput(c.Key("input:remove"), &r.word).Placeholder(word).Label(a.L.T("remove.confirm", word)).
					FontSize(t.MD).Padding(t.S2, t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).Border(1, t.LineSoft).Width(240)
				a.note(c, a.L.T("remove.confirm", word))
			}
		})
		word := a.L.T("remove.confirm.word")
		a.actions(c, "remove", func() {
			if a.button(c, a.L.T("remove.cancel"), btnText, t.ControlMD, t.Surface) {
				*r = removeState{}
			}
		}, func() {
			ready := r.plan != nil && !r.loading && !r.busy && (!r.all || r.word == word)
			if ready && a.button(c, a.L.T("remove.go"), btnPrimary, t.ControlMD, t.Surface) {
				a.uninstall(rm)
			}
		})
	})
}

// planLine is one thing a removal takes or leaves (D296): what it is, and
// where, each its own element, never joined with " · ".
func (a *App) planLine(c *ui.Context, key, what, where string, path bool) {
	t := a.T
	ui.Column(c.Key(key)).Gap(1).Children(func() {
		uiText(c, what).FontSize(t.SM).FontWeight(600).MaxLines(2)
		if where != "" {
			w := uiText(c, where).FontSize(t.XS).TextColor(t.InkMuted).MaxLines(2).Selectable()
			if path {
				w.Font(t.Mono)
			}
		}
	})
}

func (a *App) uninstall(rm Remover) {
	r := &a.settings.remove
	r.busy, r.err = true, ""
	plan := *r.plan
	var res local.UninstallResult
	var err error
	a.async(func() { res, err = rm.Uninstall(plan) }, func() {
		r.busy = false
		switch {
		case errors.Is(err, local.ErrStillRunning):
			r.err = a.L.T("remove.running")
		case err != nil:
			r.err = err.Error()
		case len(res.Failed) > 0:
			var paths []string
			for _, f := range res.Failed {
				paths = append(paths, tildeHome(f.Path))
			}
			r.err = a.L.T("remove.failed", strings.Join(paths, ", "))
		default:
			r.done = true
			if a.Quit != nil {
				go func() { time.Sleep(2 * time.Second); a.Quit() }()
			}
		}
	})
}

func (a *App) loadPlan(rm Remover, all bool) {
	r := &a.settings.remove
	r.loading, r.plan, r.err = true, nil, ""
	var p local.UninstallPlan
	var err error
	a.async(func() { p, err = rm.UninstallPlan(all) }, func() {
		r.loading = false
		if err != nil {
			r.err = err.Error()
			return
		}
		p.All = all
		r.plan = &p
	})
}

// ---------- 更新和关于 / Updates and about ----------

func (a *App) aboutPanel(c *ui.Context) {
	t := a.T
	ss := &a.settings
	// The About card: the clay partner, the name, the version. D475: in its pose for how the versions
	// stand (the flag for an update waiting).
	pose := theme.Idle
	if len(a.needsOf(TabAbout)) > 0 {
		pose = theme.NeedsYou
	}
	ui.Row(c.Key("about-hero")).Gap(t.S5).AlignItems(ui.Center).Padding(t.S4, t.S6).Radius(t.RadiusXL).Background(t.Clay).
		Shadow(0, t.Raised.Y, 0, 0, t.Raised.Color).Children(func() {
		// D568: the product's own card: the brand pebble and the product's name, never a partner's.
		brand := a.speakerFor(speakBrand)
		a.speakerAvatar(c, brand, pose, 112)
		ui.Column(c).Gap(t.S1).Grow(1).MinWidth(0).Children(func() {
			a.heading(c, brand.Name, t.Title)
			uiText(c, a.L.T("settings.about.version", a.versionText())).FontSize(t.MD).FontWeight(700).TextColor(t.InkSoft).Selectable()
			uiText(c, a.L.T("settings.about.made")).FontSize(t.MD).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
			// D475: the partner says how its versions stand, as every pane's head does.
			if needs := a.needsOf(TabAbout); len(needs) > 0 {
				for _, n := range needs {
					uiText(c.Key("about-need:"+n.key), keepWords(autospace(n.text))).FontSize(t.MD).FontWeight(600).LineHeight(a.leading(1.5)).TextColor(t.NeedsYou.Ink)
				}
			} else if a.aboutSaysCurrent() {
				uiText(c.Key("about-ok"), a.L.T("say.about.ok")).FontSize(t.MD).FontWeight(600).LineHeight(a.leading(1.5)).TextColor(t.Done.Ink)
			}
		})
	})
	a.updateOfferDetails(c) // Batch C: the one hero line, the one 更新, and what it will do
	a.updateAllSection(c)   // D224: a running or finished 全部更新 / Update all
	a.appUpdateSection(c)
	a.updateSection(c)  // D148: every computer's Ducter version, the update work's own slot (devupdate.go)
	a.previewSection(c) // D1162
	a.group(c, "help", a.L.T("settings.help.group"), "", func() {
		if a.linkRow(c, "docs", a.L.T("settings.about.docs"), "", true) {
			a.openLink(DocsURL)
		}
		// D855: the welcome is the product's own first moment, so it is found with the docs,
		// not under 声音 (whose row only plays the sound, 试听).
		if a.linkRow(c, "replay", a.L.T("settings.about.title_replay"), "", false) {
			a.stopPreview()
			a.ShowTitle()
		}
		if a.linkRow(c, "report", a.L.T("settings.about.report"), "", a.ReportProblem == nil) {
			if a.ReportProblem != nil {
				a.ReportProblem()
			} else {
				a.openLink(ReportURL)
			}
		}
		if a.linkRow(c, "licenses", a.L.T("settings.about.licenses"), "", true) {
			a.openLink(LicensesURL)
		}
	})
	a.group(c, "credits", "", "", func() {
		a.sep(c)
		if a.disclosureRow(c, "credits", a.L.T("settings.credits"), a.L.T("settings.credits.help"), ss.credits) {
			ss.credits = !ss.credits
		}
		if ss.credits {
			uiText(c, a.L.T("settings.sound.credits")).FontSize(t.SM).LineHeight(a.leading(1.6)).TextColor(t.InkSoft).
				Padding(0, t.S5, t.S4, t.S5).Selectable()
		}
	})
}
