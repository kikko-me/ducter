package views

// D363: one AI agent on a device as a row: its coin and name, where it
// stands, and the one thing to do (安装, 登录, 再试一次), with its sign-in
// opening in place under it (Codex's link and code, Claude's link and the
// code to paste back, pi's line for that computer's terminal). The device
// card and the lend sheet use the same row; the web's is
// apps/web/src/agent-setup.tsx, with the same order of looks.

import (
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// agentSetupState is the rows' own state, kept across frames.
type agentSetupState struct {
	looked  string            // the device whose card last asked to look again
	picked  map[string]bool   // "device|harness" → checked on the lend sheet
	skipped map[string]bool   // the lend sheets whose 以后再说 or 装上 was pressed
	code    map[string]string // "device|harness" → the code being pasted
	answer  *protocol.ServerFrame
}

// agentRowLook is where an agent stands, in the web's order (agent-setup-view.ts).
func agentRowLook(h protocol.DeviceHarness) string {
	switch {
	case h.Trouble != nil && h.Trouble.Kind == "coming":
		// D625: an older home's Ducter can't run it yet (this build runs Dim; OAR 0.138.0).
		return "coming"
	case h.Setup != nil && h.Setup.Phase == "installing":
		return "installing"
	case h.Installed && h.Login != nil && (h.Login.State == "signing_out" || h.Login.Reason == "signout_failed"):
		// D416: its own sign-out, running or refused, on a row that still reads signed in.
		return "login"
	case h.Setup != nil && h.Setup.Phase == "queued":
		return "queued"
	case h.Installed && h.Trouble != nil && h.Trouble.Kind == "root":
		// D549: it won't run as root, and Ducter runs as root there: why, no button.
		return "cant"
	case h.Trouble != nil && h.Trouble.Kind == "node_old":
		// D630: Cursor's SDK child needs Node 22.13+; a build that can't offer it says so.
		return "cant"
	case h.Installed && h.LoggedIn:
		// D518: done is the agent's own check saying signed in: ready at once (登录好了 its word).
		return "ready"
	case h.Installed && h.Login != nil:
		return "login"
	case h.Installed:
		return "signin"
	case h.Setup != nil && h.Setup.Phase == "failed":
		return "failed"
	case h.Installable:
		return "install"
	}
	return "missing"
}

// installOrder is the order the lend sheet offers them in.
var installOrder = []string{"codex", "claude-code", "deepseek-harness", "pi", "antigravity", "opencode", "grok", "devin", "kimi", "cursor", "dim", "bub"}

// agentTrouble is what the row says of an agent partly there (D416), and
// what its one button does then: install, update (its own updater) or
// reinstall. Empty word: nothing in the way.
func (a *App) agentTrouble(h protocol.DeviceHarness) (word, button string) {
	if h.Trouble == nil {
		return "", "install"
	}
	switch h.Trouble.Kind {
	case "too_old":
		if h.Trouble.From == "cursor" { // D1299
			return a.L.T("ag.trouble.from_cursor"), "update"
		}
		v := h.Version
		if v == "" {
			v = "?"
		}
		return a.L.T("ag.trouble.too_old", v, h.Trouble.Need), "update"
	case "broken":
		return a.L.T("ag.trouble.broken"), "reinstall"
	case "app_only":
		return a.L.T("ag.trouble.app_only", h.Trouble.App), "install"
	}
	return "", "install"
}

// offerable is what the lend sheet offers to install, and whether it starts
// checked (Codex and Claude Code; pi signs in from that computer's terminal,
// and DeepSeek Harness, D371, is offered unchecked: it needs a key or its app).
func offerable(hs []protocol.DeviceHarness) (ids []string, checked map[string]bool) {
	checked = map[string]bool{}
	for _, id := range installOrder {
		for _, h := range hs {
			if h.Harness == id && !h.Installed && h.Installable {
				ids = append(ids, id)
				checked[id] = id == "codex" || id == "claude-code"
			}
		}
	}
	return ids, checked
}

func anyReady(hs []protocol.DeviceHarness) bool {
	for _, h := range hs {
		if h.Installed && h.LoggedIn {
			return true
		}
	}
	return false
}

func anySetup(hs []protocol.DeviceHarness, phases ...string) bool {
	for _, h := range hs {
		if h.Setup == nil {
			continue
		}
		for _, p := range phases {
			if h.Setup.Phase == p {
				return true
			}
		}
	}
	return false
}

func (a *App) agentSetupReq(dv *protocol.DeviceView, action string, r protocol.AgentSetupReq) {
	r.T, r.Device, r.Action = "agent_setup", dv.ID, action
	if action != "look" {
		a.ag.answer = nil
	}
	a.send(r)
}

// lookAgainOnce asks that computer to look at its agents again, once per
// opening of its card (one installed by hand shows now).
func (a *App) lookAgainOnce(dv *protocol.DeviceView) {
	if dv.State != protocol.DeviceAwake || a.ag.looked == dv.ID {
		return
	}
	a.ag.looked = dv.ID
	a.agentSetupReq(dv, "look", protocol.AgentSetupReq{})
}

func (a *App) agentWord(dv *protocol.DeviceView, h protocol.DeviceHarness, look string) string {
	switch look {
	case "ready":
		if h.Login != nil && h.Login.State == "done" {
			return a.L.T("ag.login.done")
		}
		return a.L.T("ag.ready")
	case "signin", "login":
		if look == "login" && signingIn(h) {
			return a.L.T("ag.signing_in")
		}
		return a.L.T("ag.signed_out")
	case "installing":
		if h.Setup != nil && h.Setup.Pct > 0 {
			return a.L.T("ag.installing") + " " + strconv.Itoa(h.Setup.Pct) + "%"
		}
		return a.L.T("ag.installing")
	case "queued":
		return a.L.T("ag.queued")
	case "failed":
		reason := "failed"
		if h.Setup != nil && h.Setup.Reason != "" {
			reason = h.Setup.Reason
		}
		if reason == "space" { // the one that names the computer
			return a.L.T("ag.failed.space", a.deviceNameIn(dv))
		}
		return a.L.T("ag.failed." + reason)
	case "cant":
		if h.Trouble != nil && h.Trouble.Kind == "node_old" {
			return a.L.T("ag.trouble.node_old")
		}
		return a.L.T("ag.trouble.root")
	case "coming":
		return a.L.T("ag.coming")
	}
	if w, _ := a.agentTrouble(h); w != "" {
		return w
	}
	return a.L.T("ag.missing")
}

// failedDetail is the line under a failed install: the installer's own last
// line; for one that installed but doesn't start (no_answer, issue #368), the
// Node it runs under against the one it needs, else its own first line, else
// that it said nothing.
func (a *App) failedDetail(dv *protocol.DeviceView, h protocol.DeviceHarness) string {
	s := h.Setup
	if s == nil {
		return ""
	}
	if s.Reason != "no_answer" {
		return s.Detail
	}
	if s.Node != nil {
		return a.L.T("ag.no_answer.node", s.Node.Need, a.deviceNameIn(dv), s.Node.Have)
	}
	if s.Detail != "" {
		return s.Detail
	}
	return a.L.T("ag.no_answer.silent")
}

// agentRow is one agent's row. pick: the lend sheet's switch instead of 安装.
// slotOf (D820, where.md §21) names an agent's other account in every ask; nil for its own.
func slotOf(h protocol.DeviceHarness) any {
	if h.Slot > 0 {
		return h.Slot
	}
	return nil
}

// accountName is an account's own name on its row: who it is when the agent says, else
// 另一个 {agent} 账号; the agent's own sign-in is the agent's name.
func (a *App) accountName(h protocol.DeviceHarness) string {
	if h.Slot == 0 {
		return harnessName(h.Harness)
	}
	if h.Who != "" {
		return h.Who
	}
	return a.L.T("ag.account.other", harnessName(h.Harness))
}

// accountKey is the account's key: the agent, or agent@n for its n-th other account.
func accountKey(h protocol.DeviceHarness) string {
	if h.Slot > 1 {
		return h.Harness + "@" + strconv.Itoa(h.Slot)
	}
	return h.Harness
}

func (a *App) agentRow(c *ui.Context, dv *protocol.DeviceView, h protocol.DeviceHarness, pick *bool) {
	t := a.T
	look := agentRowLook(h)
	name := a.accountName(h)
	awake := dv.State == protocol.DeviceAwake
	if look == "installing" || look == "queued" || (h.Login != nil && (h.Login.State == "starting" || h.Login.State == "checking")) {
		c.After(500e6)
	}
	ui.Column(c.Key("ag-row:"+dv.ID+":"+accountKey(h))).Gap(t.S2).Padding(t.S2, 0).Children(func() {
		ui.Row(c).Gap(t.S3).AlignItems(ui.Center).MinHeight(t.ControlMD).Children(func() {
			motion := coinStill
			if look == "installing" {
				motion = coinWorking
			}
			a.coinBox(c, "ag:"+dv.ID, h.Harness, agentCoin, look != "ready" && look != "installing", motion)
			ui.Column(c).Gap(1).Grow(1).MinWidth(0).Children(func() {
				uiText(c, harnessName(h.Harness)).FontSize(t.MD).FontWeight(800)
				if h.Slot > 0 {
					// D820: whose account this row is, on a line of its own (an email never breaks mid-word in the title).
					uiText(c, name).FontSize(t.XS).TextColor(t.InkSoft)
				}
				ink := t.InkMuted
				switch {
				case look == "failed":
					ink = t.Failed.Ink
				case look == "ready":
					ink = t.Done.Ink
				case look == "login" && signingIn(h):
					ink = t.InkSoft
				}
				uiText(c, a.agentWord(dv, h, look)).FontSize(t.XS).TextColor(ink)
			})
			switch {
			case pick != nil && look == "install":
				// The lend sheet: a switch per agent, one 装上 under them all.
				a.switchControl(c, "ag-pick:"+dv.ID+":"+h.Harness, name, pick)
			case look == "install":
				label := a.L.T("ag.install")
				switch _, b := a.agentTrouble(h); b {
				case "update":
					label = a.L.T("ag.update")
				case "reinstall":
					label = a.L.T("ag.reinstall")
				}
				if awake && a.buttonFor(c, label, name, btnSecondary, t.ControlSM, t.Surface) {
					a.agentSetupReq(dv, "install", protocol.AgentSetupReq{Harnesses: []string{h.Harness}})
				}
			case look == "failed":
				if awake && a.buttonFor(c, a.L.T("ag.retry"), name, btnSecondary, t.ControlSM, t.Surface) {
					a.agentSetupReq(dv, "install", protocol.AgentSetupReq{Harnesses: []string{h.Harness}})
				}
			case look == "cant" && h.Trouble != nil && h.Trouble.Kind == "node_old":
				label := a.L.T("ag.node.update")
				if h.Trouble.Via == "system" {
					label = a.L.T("ag.node.install")
				}
				if awake && a.buttonFor(c, label, name, btnSecondary, t.ControlSM, t.Surface) {
					a.agentSetupReq(dv, "install", protocol.AgentSetupReq{Harnesses: []string{h.Harness}})
				}
			case look == "signin":
				if awake && a.buttonFor(c, a.L.T("ag.signin"), name, btnPrimary, t.ControlSM, t.Surface) {
					a.agentSetupReq(dv, "login", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h)})
				}
			case look == "ready" && h.Slot > 0:
				// D820: another account goes as it came: its folder, with its sign-in, is forgotten.
				if awake && a.buttonFor(c, a.L.T("ag.account.remove"), name, btnText, t.ControlSM, t.Surface) {
					a.agentSetupReq(dv, "logout", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h)})
				}
			case look == "ready" && agentCanSignOut(h.Harness):
				// D416/D600: its own sign-out (HarnessInfo.signOut: Antigravity, Cursor, Kimi).
				if awake && a.buttonFor(c, a.L.T("ag.signout"), name, btnText, t.ControlSM, t.Surface) {
					a.agentSetupReq(dv, "logout", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h)})
				}
			}
		})
		if look == "failed" {
			if d := a.failedDetail(dv, h); d != "" {
				uiText(c, d).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
			}
		}
		// D549: why it won't run there, and what fixes it. D630: Cursor's Node floor too.
		if look == "cant" {
			if h.Trouble != nil && h.Trouble.Kind == "node_old" {
				if h.Trouble.Via == "system" {
					uiText(c, a.L.T("ag.node_old.why.system", h.Trouble.Need, h.Trouble.Have)).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
				} else {
					uiText(c, a.L.T("ag.node_old.why.ducter", h.Trouble.Have, h.Trouble.Need)).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
				}
			} else {
				uiText(c, a.L.T("ag.trouble.root.why", name)).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
			}
		}
		// D625: an older home can't run it yet; the row's word says so, with no button.
		// D371: its command line is big; say so before the tap.
		if (look == "install" || look == "queued") && h.Harness == "deepseek-harness" {
			uiText(c, a.L.T("ag.dsh.size")).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
		}
		// D416: where agy goes, before the tap; Google's own terms before the sign-in.
		if (look == "install" || look == "queued") && h.Harness == "antigravity" && (h.Trouble == nil || h.Trouble.Kind != "too_old") {
			uiText(c, a.L.T("ag.agy.size")).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
		}
		// D600: OpenCode's own installer line vs Ducter's folder, and where an agent Ducter doesn't
		// install comes from (its own installer), with the terms before its sign-in.
		if (look == "install" || look == "queued") && h.Harness == "opencode" {
			uiText(c, a.L.T("ag.opencode.where")).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
		}
		// D630: Cursor's SDK goes in Ducter's own folder; no command line is involved.
		if (look == "install" || look == "queued") && h.Harness == "cursor" {
			uiText(c, a.L.T("ag.cursor.where")).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
		}
		if look == "missing" || (h.Harness != "grok" && (look == "signin" || (look == "login" && h.Login != nil && h.Login.State != "done"))) {
			if k := manualWhereKey(h.Harness); k != "" {
				uiText(c, a.L.T(k)).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
			}
		}
		// D1299: the line for this kind of computer, whole, with its own Copy.
		if look == "missing" && h.Harness == "grok" {
			a.commandBoxSized(c, grokInstallLine(dv.Platform), t.SM)
		}
		if (look == "signin" || (look == "login" && h.Login != nil && h.Login.State != "done")) && termsKey(h.Harness) != "" {
			uiText(c, a.L.T(termsKey(h.Harness))).FontSize(t.XS).TextColor(t.InkSoft).LineHeight(1.4)
		}
		if look == "login" {
			a.agentLoginPanel(c, dv, h)
		}
	})
}

// agentLoginPanel is the sign-in in place: what to open, the code, the paste box.
func (a *App) agentLoginPanel(c *ui.Context, dv *protocol.DeviceView, h protocol.DeviceHarness) {
	t := a.T
	l := h.Login
	name := harnessName(h.Harness)
	key := coinKey(dv.ID, h.Harness)
	ui.Column(c.Key("ag-login:"+key)).Gap(t.S2).Padding(t.S3, t.S3).Radius(t.RadiusSM).Background(t.Bg).Children(func() {
		line := func(s string, ink ui.Color) { uiText(c, s).FontSize(t.SM).TextColor(ink).LineHeight(1.5) }
		again := func() {
			ui.Row(c).Children(func() {
				if a.buttonFor(c, a.L.T("ag.retry"), name, btnSecondary, t.ControlSM, t.Bg) {
					a.agentSetupReq(dv, "login", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h)})
				}
			})
		}
		stop := func() {
			ui.Row(c).Gap(t.S2).Wrap().Children(func() {
				if a.buttonFor(c, a.L.T("ag.login.cancel"), name, btnText, t.ControlSM, t.Bg) {
					a.agentSetupReq(dv, "cancel", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h)})
				}
			})
		}
		switch l.State {
		case "terminal":
			line(a.L.T(terminalKey(h.Harness), a.deviceNameIn(dv)), t.Ink)
			return
		case "starting":
			a.loginLive(c, key, h.Harness, a.L.T("ag.login.starting"), 0)
			stop()
			return
		case "done":
			line(a.L.T("ag.login.done"), t.Done.Ink)
			return
		case "signing_out":
			line(a.L.T("ag.signout.running"), t.InkMuted)
			return
		}
		if l.Reason == "signout_failed" {
			line(a.L.T("ag.signout.failed"), t.Failed.Ink)
			ui.Row(c).Children(func() {
				if a.buttonFor(c, a.L.T("ag.signout.ok"), name, btnText, t.ControlSM, t.Bg) {
					a.agentSetupReq(dv, "cancel", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h)})
				}
			})
			return
		}
		switch l.State {
		case "failed", "expired":
			if k := loginTrouble(l); k == "ag.login.not_seen" || k == "ag.login.slow" || k == "ag.login.unreachable" {
				line(a.L.T(k, name), t.Failed.Ink)
			} else if k == "ag.login.no_link" {
				line(a.L.T(k, name, l.Command), t.Failed.Ink)
			} else {
				line(a.L.T(k), t.Failed.Ink)
			}
			again()
			return
		}
		if l.Key {
			a.keyLogin(c, dv, h, key, line)
			return
		}
		// D518: two steps the person can see (open the link; the code, pasted back
		// or entered there), then one live line that moves while it waits.
		open, code := loginSteps(h.Harness)
		checking := l.State == "checking"
		a.loginStep(c, key+":1", 1, func() {
			line(a.L.T(open), t.Ink)
			if l.URL != "" {
				uiText(c, shortURL(l.URL)).FontSize(t.XS).TextColor(t.InkMuted).SingleLine()
				ui.Row(c).Children(func() {
					if a.buttonFor(c, a.L.T("ag.login.open"), name, btnSecondary, t.ControlSM, t.Bg) {
						c.OpenURL(l.URL)
					}
				})
			}
		})
		if l.Code != "" || l.Paste {
			a.loginStep(c, key+":2", 2, func() {
				line(a.L.T(code), t.Ink)
				if l.Code != "" {
					ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
						uiText(c, l.Code).Font(t.Mono).FontSize(22).FontWeight(800).TextColor(t.Ink).Selectable()
						if a.buttonFor(c, a.L.T("ag.login.copy"), name, btnSecondary, t.ControlSM, t.Bg) {
							c.WriteClipboard(l.Code)
						}
					})
				}
				if l.Paste && !checking { // checking: the live line under the steps says so
					if a.ag.code == nil {
						a.ag.code = map[string]string{}
					}
					v := a.ag.code[key]
					ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
						ui.TextInput(c.Key("ag-code:"+key), &v).Placeholder(a.L.T("ag.login.paste")).Label(a.L.T("ag.login.paste")).
							FontSize(t.MD).Padding(t.S2, t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).Border(1, t.LineSoft).Grow(1).MinWidth(0)
						if a.buttonFor(c, a.L.T("ag.login.send"), name, btnPrimary, t.ControlSM, t.Bg) && strings.TrimSpace(v) != "" && !checking {
							a.agentSetupReq(dv, "code", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h), Code: v})
						}
					})
					a.ag.code[key] = v
				}
				if l.Reason == "wrong_code" && !checking {
					line(a.L.T("ag.login.wrong_code"), t.Failed.Ink)
				}
			})
		}
		if checking {
			a.loginLive(c, key, h.Harness, a.L.T("ag.login.confirming", name), 0)
		} else {
			k := "ag.login.wait.self"
			if l.Paste {
				k = "ag.login.wait.paste"
			} else if h.Harness == "cursor" {
				k = "ag.login.wait.cursor"
			} else if h.Harness == "grok" {
				k = "ag.login.wait.grok"
			}
			a.loginLive(c, key, h.Harness, a.L.T(k), l.Until)
		}
		stop()
	})
}

// signingIn is a sign-in Ducter is carrying right now (not one that ended).
func signingIn(h protocol.DeviceHarness) bool {
	return h.Login != nil && (h.Login.State == "starting" || h.Login.State == "waiting" || h.Login.State == "checking")
}

// loginTrouble is which words a failed or stopped sign-in says (D518), as
// the web's loginTrouble.
func loginTrouble(l *protocol.AgentLoginState) string {
	if l.State == "expired" {
		return "ag.login.expired"
	}
	switch l.Reason {
	case "device_off", "wrong_code", "not_seen", "slow", "no_answer":
		return "ag.login." + l.Reason
	case "offline":
		// D523: its sign-in ended well but its own check got no answer from its service.
		return "ag.login.unreachable"
	case "no_link":
		if l.Command != "" {
			return "ag.login.no_link" // D1313
		}
	}
	return "ag.login.failed"
}

// loginSteps is each agent's two steps, in its own words (D518).
func loginSteps(harness string) (open, code string) {
	k := "claude"
	switch harness {
	case "codex":
		k = "codex"
	case "antigravity":
		k = "agy"
	case "kimi":
		k = "kimi"
	case "cursor":
		k = "cursor"
	case "grok":
		k = "grok"
	}
	return "ag.login." + k + ".1", "ag.login." + k + ".2"
}

// terminalKey is D600: the line a terminal-only sign-in says on that computer.
func terminalKey(harness string) string {
	switch harness {
	case "devin":
		return "ag.login.devin"
	case "opencode":
		return "ag.login.opencode"
	case "dim":
		return "ag.login.dim"
	case "bub":
		return "ag.login.bub"
	}
	return "ag.login.pi"
}

// grokInstallLine is Grok Build's own install line, for the kind of computer it is for.
func grokInstallLine(platform string) string {
	if winPlatform(platform) {
		return "irm https://x.ai/cli/unified/install.ps1 | iex"
	}
	return "curl -fsSL https://x.ai/cli/unified/install.sh | bash"
}

// manualWhereKey is D600: where an agent Ducter doesn't install comes from.
func manualWhereKey(harness string) string {
	switch harness {
	case "cursor":
		return "ag.cursor.where"
	case "devin":
		return "ag.devin.where"
	case "kimi":
		return "ag.kimi.where"
	case "dim":
		return "ag.dim.where"
	case "bub":
		return "ag.bub.where"
	case "grok":
		return "ag.grok.where"
	}
	return ""
}

// termsKey is D600: the terms line said before the person signs in with their own account or key.
func termsKey(harness string) string {
	switch harness {
	case "antigravity":
		return "ag.agy.terms"
	case "cursor":
		return "ag.cursor.terms"
	case "devin":
		return "ag.devin.terms"
	case "kimi":
		return "ag.kimi.terms"
	case "opencode":
		return "ag.opencode.terms"
	}
	return ""
}

// agentCanSignOut is D416/D600: the agent has its own sign-out Ducter can run.
func agentCanSignOut(harness string) bool {
	switch harness {
	case "antigravity", "cursor", "kimi", "grok":
		return true
	}
	return false
}

// minutesLeft is the minutes until until (ms since the epoch), rounded up,
// never below 1.
func minutesLeft(until int64, now time.Time) int {
	ms := until - now.UnixMilli()
	m := int((ms + 59_999) / 60_000)
	if m < 1 {
		m = 1
	}
	return m
}

// loginStep is one numbered step of a sign-in: its number in a small disc,
// what to do beside it.
func (a *App) loginStep(c *ui.Context, key string, n int, body func()) {
	t := a.T
	ui.Row(c.Key("ag-step:" + key)).Gap(t.S2).AlignItems(ui.Start).Children(func() {
		a.stepNumber(c, n)
		ui.Column(c).Gap(t.S1).Grow(1).MinWidth(0).Margin(3, 0, 0, 0).Children(body)
	})
}

// loginLive is the sign-in's live line (D518), the shared alive line every
// wait uses: the agent's coin at work as its figure, what it waits for in
// words, and how long it still waits under them.
func (a *App) loginLive(c *ui.Context, key, harness, text string, until int64) {
	sub := ""
	if until > 0 {
		sub = a.L.T("ag.login.left", strconv.Itoa(minutesLeft(until, a.Now())))
		if left := time.UnixMilli(until).Sub(a.Now()); left > 0 {
			c.After(min(left, time.Minute))
		}
	}
	a.aliveLine(c, "ag-live:"+key, text, sub, func() {
		a.coinBox(c, "ag-live:"+key, harness, 24, false, coinWorking)
	})
}

// keyLogin is DeepSeek Harness's sign-in in place (D371): its app opened on
// that Mac when it has one, and a DeepSeek API key to paste, kept only on
// that computer. The row turns ready by itself either way.
func (a *App) keyLogin(c *ui.Context, dv *protocol.DeviceView, h protocol.DeviceHarness, key string, line func(string, ui.Color)) {
	t := a.T
	l := h.Login
	name := harnessName(h.Harness)
	where := a.deviceNameIn(dv)
	checking := l.State == "checking"
	if l.App != "" {
		line(a.L.T("ag.dsh.app", where), t.Ink)
	}
	if l.App != "" {
		line(a.L.T("ag.dsh.key.or", where), t.Ink)
	} else {
		line(a.L.T("ag.dsh.key", where), t.Ink)
	}
	if a.ag.code == nil {
		a.ag.code = map[string]string{}
	}
	v := a.ag.code[key]
	ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
		in := ui.TextInput(c.Key("ag-key:"+key), &v).Placeholder("sk-…").Label(a.L.T("ag.dsh.field")).
			FontSize(t.MD).Padding(t.S2, t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).Border(1, t.LineSoft).Grow(1)
		in.Password()
		label := a.L.T("ag.dsh.check")
		if checking {
			label = a.L.T("ag.login.checking")
		}
		if a.buttonFor(c, label, name, btnPrimary, t.ControlSM, t.Bg) && v != "" && !checking {
			a.agentSetupReq(dv, "code", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h), Code: v})
			v = ""
		}
	})
	a.ag.code[key] = v
	if !checking {
		switch l.Reason {
		case "wrong_key", "no_balance":
			line(a.L.T("ag.login."+l.Reason), t.Failed.Ink)
		case "offline":
			line(a.L.T("ag.login.offline", where), t.Failed.Ink)
		case "failed":
			line(a.L.T("ag.login.failed"), t.Failed.Ink)
		}
	}
	ui.Row(c).Gap(t.S2).Wrap().Children(func() {
		if l.URL != "" && a.buttonFor(c, a.L.T("ag.dsh.get"), name, btnSecondary, t.ControlSM, t.Bg) {
			c.OpenURL(l.URL)
		}
		if a.buttonFor(c, a.L.T("ag.login.cancel"), name, btnText, t.ControlSM, t.Bg) {
			a.agentSetupReq(dv, "cancel", protocol.AgentSetupReq{Harness: h.Harness, Slot: slotOf(h)})
		}
	})
}

// shortURL is a sign-in link as one short line (Claude's runs to 400
// characters; 打开链接 opens the whole), as the web's shortUrl.
func shortURL(u string) string {
	s := []rune(strings.TrimPrefix(u, "https://"))
	if len(s) > 44 {
		return string(s[:43]) + "…"
	}
	return string(s)
}

// setupAnswer is the one line when the device couldn't take the ask.
func (a *App) setupAnswer(c *ui.Context, dv *protocol.DeviceView) {
	r := a.ag.answer
	if r == nil || r.Device != dv.ID {
		return
	}
	k := "ag.old"
	if r.Reason == "away" {
		k = "ag.away"
	}
	uiText(c, a.L.T(k, a.deviceNameIn(dv))).FontSize(a.T.SM).TextColor(a.T.Failed.Ink).LineHeight(1.5)
}

// lendAgents is the AI agents on the computer that just came (the lend
// sheet's last step): 装上哪些 AI？ with Codex and Claude Code checked and one
// 装上; then each arriving as its row, its 登录 right there; {name} 可以干活了
// once one is signed in. 以后再说 leaves them for the card.
func (a *App) lendAgents(c *ui.Context, dv *protocol.DeviceView) (asking bool) {
	t := a.T
	a.drainDeviceResults()
	if a.ag.picked == nil {
		a.ag.picked, a.ag.skipped = map[string]bool{}, map[string]bool{}
	}
	ids, checked := offerable(dv.Harnesses)
	ready := anyReady(dv.Harnesses)
	ask := !ready && !a.ag.skipped[dv.ID] && len(ids) > 0 && !anySetup(dv.Harnesses, "installing", "queued", "failed")
	asking = ask
	name := a.deviceNameIn(dv)
	ui.Column(c.Key("lend-agents:" + dv.ID)).Gap(t.S1).Children(func() {
		if ready {
			uiText(c, a.L.T("lend.ready", name)).FontSize(t.MD).FontWeight(800).TextColor(t.Done.Ink)
		}
		byOrder := func(keep func(h protocol.DeviceHarness) bool, each func(h protocol.DeviceHarness)) int {
			n := 0
			for _, id := range installOrder {
				for _, h := range dv.Harnesses {
					if h.Harness == id && keep(h) {
						each(h)
						n++
					}
				}
			}
			return n
		}
		if ask {
			uiText(c, a.L.T("lend.setup.q")).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
			byOrder(func(h protocol.DeviceHarness) bool { return h.Installed }, func(h protocol.DeviceHarness) { a.agentRow(c, dv, h, nil) })
			var chosen []string
			for _, id := range ids {
				k := coinKey(dv.ID, id)
				v, ok := a.ag.picked[k]
				if !ok {
					v = checked[id]
				}
				for _, h := range dv.Harnesses {
					if h.Harness == id {
						a.agentRow(c, dv, h, &v)
					}
				}
				a.ag.picked[k] = v
				if v {
					chosen = append(chosen, id)
				}
			}
			a.infoText(c, a.L.T("ag.where"))
			a.setupAnswer(c, dv)
			ui.Row(c).Gap(t.S2).Margin(t.S2, 0, 0, 0).Children(func() {
				if len(chosen) > 0 && a.button(c, a.L.T("lend.setup.go"), btnPrimary, t.ControlMD, t.Surface) {
					a.agentSetupReq(dv, "install", protocol.AgentSetupReq{Harnesses: chosen})
					a.ag.skipped[dv.ID] = true // asked once: from here on, the rows
				}
				if a.button(c, a.L.T("lend.setup.skip"), btnText, t.ControlMD, t.Surface) {
					a.ag.skipped[dv.ID] = true
				}
			})
			return
		}
		n := byOrder(func(h protocol.DeviceHarness) bool { return h.Installed || h.Setup != nil || h.Login != nil }, func(h protocol.DeviceHarness) { a.agentRow(c, dv, h, nil) })
		if n == 0 {
			// D684 (#270): Ducter can't install agents on Windows yet; the person runs their own line.
			if strings.HasPrefix(strings.ToLower(dv.Platform), "win32") {
				a.infoText(c, a.L.T("lend.windows.agents"))
				a.lendCopy(c, "win-claude", "irm https://claude.ai/install.ps1 | iex", "line")
				a.lendCopy(c, "win-codex", "npm install -g @openai/codex", "line")
			} else {
				a.infoText(c, a.L.T("lend.agents.none"))
			}
			if a.ag.skipped[dv.ID] && !anySetup(dv.Harnesses, "installing", "queued") {
				a.infoText(c, a.L.T("lend.setup.later", name))
			}
		}
		a.setupAnswer(c, dv)
	})
	return asking
}
