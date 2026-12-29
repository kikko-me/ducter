package views

import (
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// Devices › 上网 on a server (D151): what's in the way of Ducter's own
// browser (the one command, or why the install failed, with Try again),
// and once it is on, 已登录的网站 / Signed-in sites with 退出 / Sign out
// per site and 全部清掉 / Clear all.

type sitesState struct {
	askedAt  time.Time
	clearing bool // 全部清掉 asked; the confirm line shows
}

// exitState (D840, issue #433) is the 出口 / Exit block's own state: when
// each device's card last asked the home, and the form being edited per
// device (toggling a segment edits the form only; nothing is written until
// Save).
type exitState struct {
	askedAt map[string]time.Time
	forms   map[string]*exitForm
}

// exitForm is one device's Exit form. Seed says the stored view it was
// seeded from; a changed view (a save's answer, another client's change)
// reseeds the form.
type exitForm struct {
	mode    string // "direct" | "proxy"
	address string
	scope   string // "listed" | "all"
	sites   string // one per line
	seed    string
}

// browserHold is a held task's reason: the computer whose browser it waits for follows (core's mend.ts).
const browserHold = "browser:mend:"

// browserHeldOn is the name of the computer whose browser a task waits for, or "" (D1230).
func browserHeldOn(task *store.Task) string {
	if task == nil || task.Attention() != protocol.Blocked {
		return ""
	}
	comp, _ := strings.CutPrefix(task.Reason(), browserHold)
	if comp == task.Reason() {
		return ""
	}
	return comp
}

// mendBrowser opens that computer's card in Your devices at the line that mends its browser.
func (a *App) mendBrowser(computer string) {
	a.OpenDevices()
	d := a.devState()
	d.selClient, d.ability = "", protocol.AbilityWeb
	if dv := a.computerOf(computer); dv != nil {
		d.sel = dv.ID
	}
	d.mendLand = true
}

// ducterBrowserTrouble says why Ducter's browser isn't ready here, and the
// way on: a command to run (libraries; line, beside Chrome's own words), or another try.
func (a *App) ducterBrowserTrouble(c *ui.Context, dv *protocol.DeviceView, ab *protocol.DeviceAbility, line string) {
	t := a.T
	switch ab.Reason {
	case "browser_deps", "browser_sandbox", "browser_image":
		key := "ability.reason." + ab.Reason
		if ab.Tap {
			key += ".tap"
		}
		a.reasonLine(c, a.L.T(key))
		a.commandBoxSized(c, ab.Detail, 12)
	case "browser_disk", "browser_memory":
		a.reasonLine(c, a.L.T("ability.reason."+ab.Reason))
	case "browser_start":
		a.reasonLine(c, a.L.T("ability.reason.browser_start", ab.Detail))
		if line != "" {
			a.reasonLine(c, a.L.T("ability.reason.browser_line"))
			a.commandBoxSized(c, line, 12)
		}
	case "browser_experiment", "browser_unfenced":
		a.reasonLine(c, a.L.T("ability.reason."+ab.Reason))
		if dv.State != protocol.DeviceAwake {
			return
		}
		req := protocol.AbilityReq{T: "ability", Device: dv.ID, Ability: protocol.AbilityWeb}
		ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			yes := "ability.turnOn"
			if ab.Reason == "browser_unfenced" {
				yes = "ability.anyway"
			}
			if a.buttonFor(c, a.L.T(yes), a.L.T("ability.web"), btnSecondary, t.ControlMD, t.Surface) {
				on := req
				on.On, on.Anyway = true, true
				a.send(on)
			}
			if a.buttonFor(c, a.L.T("ability.leaveOff"), a.L.T("ability.web"), btnText, t.ControlMD, t.Surface) {
				a.send(req)
			}
		})
		return
	default:
		a.reasonLine(c, a.L.T("ability.reason.browser_failed", ab.Detail))
	}
	if dv.State == protocol.DeviceAwake && a.buttonFor(c, a.L.T("ability.retry"), a.L.T("ability.web"), btnSecondary, t.ControlMD, t.Surface) {
		a.send(protocol.AbilityReq{T: "ability", Device: dv.ID, Ability: protocol.AbilityWeb, On: true})
	}
}

// tryRow is 试一下 / Try it (D154): one tap opens the live view on a
// harmless page, so the user sees Ducter's own browser working.
func (a *App) tryRow(c *ui.Context, dv *protocol.DeviceView) {
	t := a.T
	if dv.State != protocol.DeviceAwake {
		return
	}
	// D190: the tasks using this computer's browser now, each with 看看 / Watch.
	if a.S.OnHand != nil {
		for _, card := range a.S.OnHand.Tasks {
			if card.Browsing == nil || card.Browsing.Device != dv.ID {
				continue
			}
			switch card.Attention {
			case protocol.Working, protocol.Queued, protocol.NeedsYou, protocol.Blocked:
			default:
				continue
			}
			id, title := card.TaskID, card.Title
			ui.Row(c.Key("browsing:" + id)).Gap(t.S3).AlignItems(ui.Center).Children(func() {
				uiText(c, a.L.T("live.using", title)).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(1.5).Grow(1).MinWidth(0)
				if a.buttonFor(c, a.L.T("live.watch"), title, btnSecondary, t.ControlSM, t.Surface) {
					a.OpenWatch(id)
				}
			})
		}
	}
	ui.Row(c.Key("try:" + dv.ID)).Gap(t.S3).AlignItems(ui.Center).Children(func() {
		uiText(c, a.L.T("web.try.about")).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(1.5).Grow(1).MinWidth(0)
		if a.buttonFor(c, a.L.T("web.try"), a.L.T("ability.web"), btnSecondary, t.ControlSM, t.Surface) {
			a.OpenTryOn(dv.ID)
		}
	})
}

// sitesList is 已登录的网站 / Signed-in sites: asked for when it shows
// (and again after a minute), each row with 退出 / Sign out.
func (a *App) sitesList(c *ui.Context, dv *protocol.DeviceView) {
	t := a.T
	s := &a.sites
	if s.askedAt.IsZero() || a.Now().Sub(s.askedAt) > time.Minute {
		s.askedAt = a.Now()
		a.send(protocol.BrowserSitesReq{T: "browser_sites"})
	}
	f := a.S.BrowserSites
	ui.Column(c.Key("sites")).Gap(t.S2).Children(func() {
		uiText(c, a.L.T("sites.title")).FontSize(t.XS).FontWeight(800).LetterSpacing(1.2).TextColor(t.InkMuted)
		if f == nil || len(f.Sites) == 0 {
			// D505 (rev.): with a Mac whose Chrome can take a sign-in, say the ask that comes first.
			if mac := a.chromeMac(dv); mac != "" {
				uiText(c, a.L.T("sites.none.mac", mac)).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
			} else {
				uiText(c, a.L.T("sites.none")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
			}
			return
		}
		for _, site := range f.Sites {
			a.siteRow(c, site)
		}
		if s.clearing {
			uiText(c, a.L.T("sites.clear.ask")).FontSize(t.SM).TextColor(t.Ink).LineHeight(1.5)
			ui.Row(c).Gap(t.S3).Children(func() {
				if a.buttonFor(c, a.L.T("sites.clear.go"), a.L.T("sites.title"), btnPrimary, t.ControlSM, t.Surface) {
					s.clearing = false
					a.send(protocol.BrowserSitesReq{T: "browser_sites_clear"})
				}
				if a.button(c, a.L.T("sites.keep"), btnSecondary, t.ControlSM, t.Surface) {
					s.clearing = false
				}
			})
		} else if a.buttonFor(c, a.L.T("sites.clear"), a.L.T("sites.title"), btnText, t.ControlSM, t.Surface) {
			s.clearing = true
		}
	})
	a.chromeSites(c)
}

// chromeMac is another computer, a Mac whose 上网 is the person's own Chrome,
// that a sign-in on dv can go to (its name), or "" (D505 rev.).
func (a *App) chromeMac(dv *protocol.DeviceView) string {
	for _, d := range a.S.Devices {
		if d.ID == dv.ID || !strings.HasPrefix(d.Platform, "darwin") {
			continue
		}
		for _, ab := range d.Abilities {
			if ab.ID == protocol.AbilityWeb && ab.State == protocol.AbilityOn && ab.Where == protocol.WhereChrome {
				return d.Name
			}
		}
	}
	return ""
}

// chromeSites is 直接用你的 Chrome / Straight to your Chrome (D505 rev.): the
// sites whose sign-ins go straight to the person's own Chrome on their Mac
// (换过去 on a site's first card), each with 移除 / Remove. Only when there is one.
func (a *App) chromeSites(c *ui.Context) {
	t := a.T
	if a.S.Settings == nil || len(a.S.Settings.ChromeSites) == 0 {
		return
	}
	list := a.S.Settings.ChromeSites
	ui.Column(c.Key("chrome-sites")).Gap(t.S2).Children(func() {
		uiText(c, a.L.T("sites.chrome.title")).FontSize(t.XS).FontWeight(800).LetterSpacing(1.2).TextColor(t.InkMuted)
		uiText(c, a.L.T("sites.chrome.about")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
		// One line per site on the same left edge as the head, a quiet Remove at the right (as Your rules').
		ui.Column(c.Key("chrome-site-rows")).Children(func() {
			for i, site := range list {
				site := site
				if i > 0 {
					ui.Box(c.Key("chrome-site-rule:" + site)).Height(1).Background(t.LineSoft)
				}
				ui.Row(c.Key("chrome-site:" + site)).Gap(t.S3).AlignItems(ui.Center).Height(t.ControlSM + 4).Children(func() {
					uiText(c, site).FontSize(t.SM).FontWeight(700).SingleLine().Grow(1).MinWidth(0)
					if a.quietDanger(c, "chrome-site-remove:"+site, a.L.T("sites.chrome.remove"), site) {
						keep := make([]string, 0, len(list))
						for _, x := range list {
							if x != site {
								keep = append(keep, x)
							}
						}
						a.send(protocol.SettingsSet{T: "settings_set", Patch: protocol.SettingsPatch{ChromeSites: &keep}})
					}
				})
			}
		})
	})
}

func (a *App) siteRow(c *ui.Context, site protocol.SiteView) {
	t := a.T
	line, act := a.L.T("sites.gone"), "sites.chrome.remove"
	switch {
	case site.State == "refused":
		line = a.L.T("sites.refused")
	case site.Cookies > 0 && site.State == "seen":
		line, act = a.L.T("sites.when", a.agoLong(site.SignedInAt)), "sites.signout"
	case site.Cookies > 0:
		line, act = a.L.T("sites.unsure", a.agoLong(site.SignedInAt)), "sites.signout"
	}
	ui.Row(c.Key("site:"+site.Site)).Gap(t.S3).AlignItems(ui.Center).Padding(t.S2, t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).Children(func() {
		ui.Column(c).Grow(1).MinWidth(0).Gap(2).Children(func() {
			uiText(c, site.Site).FontSize(t.SM).FontWeight(700).SingleLine()
			uiText(c, line).FontSize(t.XS).TextColor(t.InkMuted).LineHeight(1.4)
		})
		if a.buttonFor(c, a.L.T(act), site.Site, btnText, t.ControlSM, t.SurfaceSunken) {
			a.send(protocol.BrowserSitesReq{T: "browser_site_signout", Site: site.Site})
		}
	})
}

// ---------- 出口 / Exit (D840, issue #433) ----------

// exitView is the Exit as this card sees it: the fresher answer to this
// card's own ask, else the device's own view on the devices frame (as the
// web's ExitBlock reads `mine?.exit ?? dv.exit`).
func (a *App) exitView(dv *protocol.DeviceView) *protocol.ExitView {
	if f := a.S.BrowserExit; f != nil && f.Exit != nil && (f.Device == dv.ID || (dv.ID == "local" && f.Device == "")) {
		return f.Exit
	}
	return dv.Exit
}

// exitAnswer is the last browser_exit frame this card may read: only one
// whose Device is this card's own ("local" on the home; an older home
// leaves it empty).
func (a *App) exitAnswer(dv *protocol.DeviceView) *protocol.ServerFrame {
	f := a.S.BrowserExit
	if f == nil {
		return nil
	}
	if f.Device == dv.ID || (dv.ID == "local" && f.Device == "") {
		return f
	}
	return nil
}

// exitSeed is the stored view a form is seeded from, as one string: when
// it changes (a save's answer, another client's change), the form is
// reseeded (the web's seed effect).
func exitSeed(v *protocol.ExitView) string {
	if v == nil {
		return ""
	}
	addr, scope, sites := "", "", ""
	if p := v.Proxy; p != nil {
		addr, scope, sites = p.Address, p.Scope, strings.Join(p.Sites, ",")
	}
	return v.Mode + "\x00" + addr + "\x00" + scope + "\x00" + sites
}

// exitBlock is 出口 / Exit under 上网's ⓘ once Ducter's browser is on:
// Direct (the default) or through a proxy, for every site or only the
// listed ones. The setting is this computer's own (its browser-exit.json),
// read at each start of its Chrome; a change says 下次打开时生效 while it
// is running. A proxy's password is never here: it lives in 密码和银行卡 /
// Passwords & cards.
func (a *App) exitBlock(c *ui.Context, dv *protocol.DeviceView) {
	t := a.T
	ab := dv.Ability(protocol.AbilityWeb)
	if ab == nil || ab.Where != protocol.WhereDucter || ab.State != protocol.AbilityOn || ab.Setup != "" {
		return
	}
	// The Mac's own browser is started by cua-driver, which takes no flags:
	// said plainly, never a dead end.
	if strings.HasPrefix(dv.Platform, "darwin") {
		uiText(c, a.L.T("exit.later")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
		return
	}
	e := &a.exit
	if e.askedAt == nil {
		e.askedAt = map[string]time.Time{}
	}
	if e.forms == nil {
		e.forms = map[string]*exitForm{}
	}
	// Ask the home each time the block shows, at most once a minute: the
	// answer also says whether its browser is running now.
	if at := e.askedAt[dv.ID]; at.IsZero() || a.Now().Sub(at) > time.Minute {
		e.askedAt[dv.ID] = a.Now()
		a.send(protocol.BrowserExitReq{T: "browser_exit", Device: dv.ID})
	}
	view := a.exitView(dv)
	form := e.forms[dv.ID]
	if seed := exitSeed(view); form == nil || form.seed != seed {
		form = &exitForm{mode: protocol.ExitModeDirect, scope: protocol.ExitScopeList}
		if view != nil {
			if view.Mode == protocol.ExitModeProxy {
				form.mode = protocol.ExitModeProxy
			}
			if p := view.Proxy; p != nil {
				form.address = p.Address
				if p.Scope == protocol.ExitScopeAll {
					form.scope = protocol.ExitScopeAll
				}
				form.sites = strings.Join(p.Sites, "\n")
			}
		}
		form.seed = seed
		e.forms[dv.ID] = form
	}
	ui.Column(c.Key("exit:" + dv.ID)).Gap(t.S2).Children(func() {
		// The same small-caps head as 已登录的网站 in this card, then one quiet line.
		uiText(c, a.L.T("exit.title")).FontSize(t.XS).FontWeight(800).LetterSpacing(1.2).TextColor(t.InkMuted)
		uiText(c, a.L.T("exit.about")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
		modeSel := 0
		if form.mode == protocol.ExitModeProxy {
			modeSel = 1
		}
		if i := a.choices(c, "exit-mode:"+dv.ID, a.L.T("exit.title"), []string{a.L.T("exit.direct"), a.L.T("exit.proxy")}, modeSel); i >= 0 {
			if i == 1 {
				form.mode = protocol.ExitModeProxy
			} else {
				form.mode = protocol.ExitModeDirect
			}
		}
		if form.mode == protocol.ExitModeProxy {
			ui.Column(c.Key("exit-fields:" + dv.ID)).Gap(t.S2).Children(func() {
				ui.Column(c.Key("exit-address")).Gap(t.S1).Children(func() {
					uiText(c, a.L.T("exit.address")).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
					a.lineField(c, "exit-address:"+dv.ID, a.L.T("exit.address"), &form.address, a.L.T("exit.address.ph"), false, nil)
				})
				scopeSel := 0
				if form.scope == protocol.ExitScopeAll {
					scopeSel = 1
				}
				if i := a.choices(c, "exit-scope:"+dv.ID, a.L.T("exit.scope"), []string{a.L.T("exit.scope.listed"), a.L.T("exit.scope.all")}, scopeSel); i >= 0 {
					if i == 1 {
						form.scope = protocol.ExitScopeAll
					} else {
						form.scope = protocol.ExitScopeList
					}
				}
				if form.scope == protocol.ExitScopeAll {
					uiText(c, a.L.T("exit.scope.all.note")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
				} else {
					ui.Column(c.Key("exit-sites")).Gap(t.S1).Children(func() {
						uiText(c, a.L.T("exit.sites")).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
						a.wordsWell(c, "exit-sites:"+dv.ID, a.L.T("exit.sites"), &form.sites, "", 3, 8)
						uiText(c, a.L.T("exit.sites.note")).FontSize(t.XS).TextColor(t.InkMuted).LineHeight(1.5)
					})
				}
				// A user name in the address: the password lives in 密码和银行卡.
				if strings.Contains(form.address, "@") {
					kept := false
					if p := exitProxy(view); p != nil && p.PasswordKept && p.Address == strings.TrimSpace(form.address) {
						kept = true
					}
					ui.Row(c.Key("exit-password:" + dv.ID)).Gap(t.S2).AlignItems(ui.Center).Wrap().Children(func() {
						line := a.L.T("exit.password.need")
						if kept {
							line = a.L.T("exit.password.kept")
						}
						uiText(c, line).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
						if a.buttonFor(c, a.L.T("exit.password.open"), a.L.T("exit.password.open"), btnText, t.ControlSM, t.Bg) {
							a.openTab(TabAutofill)
						}
					})
				}
			})
		}
		// Save is live only when the form differs from the stored setting
		// (and, for a proxy, the address is there): the web's same/canSave.
		same := form.mode == exitModeOf(view)
		if form.mode == protocol.ExitModeProxy {
			addr, scope, sites := "", protocol.ExitScopeList, ""
			if p := exitProxy(view); p != nil {
				addr, scope, sites = p.Address, p.Scope, strings.Join(p.Sites, "\n")
			}
			same = form.address == addr && form.scope == scope && form.sites == sites
		}
		canSave := form.mode == protocol.ExitModeProxy && strings.TrimSpace(form.address) != "" && !same
		if !canSave && form.mode == protocol.ExitModeDirect && exitModeOf(view) == protocol.ExitModeProxy {
			canSave = true // a proxy is on now: Direct is a change
		}
		ui.Row(c.Key("exit-save:" + dv.ID)).Children(func() {
			if a.buttonForState(c, a.L.T("exit.save"), a.L.T("exit.title"), btnPrimary, t.ControlSM, t.Bg, !canSave) {
				if form.mode == protocol.ExitModeProxy {
					a.send(protocol.BrowserExitReq{T: "browser_exit", Device: dv.ID, Exit: &protocol.ExitInput{
						Mode:    protocol.ExitModeProxy,
						Address: strings.TrimSpace(form.address),
						Scope:   form.scope,
						Sites:   strings.Fields(form.sites),
					}})
				} else {
					a.send(protocol.BrowserExitReq{T: "browser_exit", Device: dv.ID, Exit: &protocol.ExitInput{Mode: protocol.ExitModeDirect}})
				}
			}
		})
		if view != nil && view.Running {
			uiText(c, a.L.T("exit.next")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
		}
		if f := a.exitAnswer(dv); f != nil && f.OK && f.Exit != nil {
			uiText(c, a.L.T("exit.saved")).FontSize(t.SM).FontWeight(700).TextColor(t.Done.Ink).LineHeight(1.5)
		}
		if f := a.exitAnswer(dv); f != nil && f.Problem != "" {
			word := a.L.T("exit.why." + f.Problem)
			if word == "exit.why."+f.Problem {
				word = a.L.T("exit.why.failed")
			}
			uiText(c, word).FontSize(t.SM).FontWeight(700).TextColor(t.Failed.Ink).LineHeight(1.5)
		}
		uiText(c, a.L.T("exit.stays")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
	})
}

// exitProxy is the stored proxy of a view, nil when there is no view or none.
func exitProxy(v *protocol.ExitView) *protocol.ExitProxyView {
	if v == nil {
		return nil
	}
	return v.Proxy
}

// exitModeOf is the stored mode, "direct" when there is no view yet.
func exitModeOf(v *protocol.ExitView) string {
	if v == nil {
		return protocol.ExitModeDirect
	}
	return v.Mode
}
