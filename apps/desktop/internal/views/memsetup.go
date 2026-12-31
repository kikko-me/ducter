package views

// D664: one Nowledge Mem setup, the same group on Settings › 记忆 / Memory and › Agent 通信 / Agent
// messaging (never two copies). The steps to get Mem working on this home as a checklist, each with
// its live state from the facts core reads; the next step carries its one action and nothing after
// it pretends to be done. Done, it is one calm line with a way to reopen the steps. Live: looked at
// again when the pane opens, when the window comes back to the front, and after a 再看一次, with the
// shared spinner while it looks; no polling loop. The web's twin is apps/web/src/mem-setup-view.ts
// (the rules) and mem-setup.tsx (the group).

import (
	"strconv"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// memLookEvery is how often the setup is looked at again by itself (a pane opened, the window back);
// memLookWait is how long its spinner waits for the home's answer (the web's MEM_LOOK_MS, MEM_LOOK_WAIT_MS).
const (
	memLookEvery = 20 * time.Second
	memLookWait  = 15 * time.Second
)

// setupStepView is one step as the setup reads it: its id, how it stands (done, now, failed, busy,
// later), its title and line, its one action (install, copy, update, open_mem, sign_in, check_again,
// connect, pick, none) with its label, the line to copy, the installer's words, why a sign-in failed,
// whether the sign-up link goes with it, and a refusal's fact behind 详情.
type setupStepView struct {
	ID, Look    string
	Title       memWord
	Line        *memWord
	Act, Label  string
	Cmd, Detail string
	Why, Fact   *memWord
	Also        *memWord // one more quiet line (a newer Mem out, D646)
	Account     bool
	// D705 (issue 284): pick: the "Only me" places the person chooses between (no single action).
	Choices []protocol.BridgeSpace
	// D755 (D705 (4)): a done place step with several places: 换个地方 reveals the rows.
	Change bool
	// Current is the place in use now: its row is checked in the 换个地方 list.
	Current string
	// Checking: the next step while a look again is under way: its mark is the spinner; its words
	// and action stay.
	Checking bool
}

// memSetupView is the whole setup: its steps, whether all are done, the head's line and its tone.
type memSetupView struct {
	Steps []setupStepView
	Done  bool
	Head  memWord
	Tone  string // done, bad, muted
}

type memSetupOpts struct {
	Home, Partner, Why string
	Mailbox, Checking  bool
}

func mw(key string, args ...any) memWord { return memWord{Key: key, Args: args} }
func mwp(key string, args ...any) *memWord {
	w := mw(key, args...)
	return &w
}

var setupWhere = map[string]string{"cloud": "mem.app.kept.cloud", "local": "mem.app.kept.local", "server": "mem.app.kept.server"}

// setupWhereOf is where Mem lives, D697: a local app with no Where is local; anything unknown is
// never read as the home.
func setupWhereOf(b *protocol.BridgeView) string {
	if b == nil {
		return ""
	}
	if b.Where != "" {
		return b.Where
	}
	if b.State == "local_mem" {
		return "local"
	}
	return ""
}

func memStepNmem(m *protocol.MemView, b *protocol.BridgeView, home, why string) setupStepView {
	s := setupStepView{ID: "nmem", Act: "none"}
	if b == nil {
		if m != nil && m.State == "connected" {
			s.Look, s.Title, s.Line = "done", mw("mem.step.done"), mwp("memsetup.nmem.on", home)
			return s
		}
		s.Look, s.Title, s.Line, s.Act, s.Label = "now", mw("mem.step.install"), mwp("memsetup.nmem.unseen", home), "check_again", "mem.health.again"
		return s
	}
	switch b.State {
	case "install_mem":
		s.Title = mw("mem.step.install")
		if b.Detail != "" {
			s.Look, s.Line, s.Detail = "failed", mwp("bridge.mem.install.failed"), b.Detail
			switch {
			case b.CanRun:
				s.Act, s.Label = "install", "bridge.retry"
			case b.Cmd != "":
				s.Act, s.Cmd = "copy", b.Cmd
			default:
				s.Act, s.Label = "check_again", "mem.health.again"
			}
			return s
		}
		s.Look = "now"
		switch {
		case b.CanRun:
			s.Line, s.Act, s.Label = mwp("bridge.mem.install", home), "install", "bridge.mem.install.go"
		case b.Cmd != "":
			// Settings P2: the line names what the line installs (pipx, the small tool Mem goes in with).
			key := "memsetup.nmem.run"
			if b.Need == "pipx" {
				key = "memsetup.nmem.pipx"
			}
			s.Line, s.Act, s.Cmd = mwp(key, home), "copy", b.Cmd
		default:
			s.Line, s.Act, s.Label = mwp("memsetup.nmem.how", home), "check_again", "mem.health.again"
		}
		return s
	case "installing":
		s.Look, s.Title, s.Line = "busy", mw("mem.step.install"), mwp("bridge.mem.installing", home)
		return s
	case "update_mem":
		s.Look, s.Title, s.Detail = "failed", mw("mem.update.needed"), b.Detail
		switch {
		case b.CanRun:
			s.Line = mwp("bridge.mem.update", home, b.Version, memMin)
		case b.Need == "app" || b.Version == "":
			s.Line = mwp("bridge.update", home)
		default:
			s.Line = mwp("bridge.mem.update.other", home, b.Version, memMin)
		}
		if b.CanRun {
			s.Act, s.Label = "update", "mem.health.old.go"
			if b.Detail != "" {
				s.Label = "bridge.retry"
			}
		} else {
			s.Act, s.Label = "check_again", "mem.health.again"
		}
		return s
	case "updating":
		s.Look, s.Title, s.Line = "busy", mw("mem.step.done"), mwp("bridge.mem.updating", home)
		if b.Upkeep != nil && b.Upkeep.Kind == "move" {
			s.Line = mwp("bridge.mem.moving", home)
		}
		return s
	case "mem_closed":
		s.Look, s.Title = "failed", mw("bridge.mem.closed")
		if b.CanOpen {
			s.Line, s.Act, s.Label = mwp("bridge.mem.closed.open", home), "open_mem", "bridge.mem.open"
		} else {
			s.Line, s.Act, s.Label = mwp("bridge.mem.closed.there", home), "check_again", "mem.health.again"
		}
		return s
	case "local_needs_update":
		// D730 (issue 284): the home's nmem predates the Local Bridge CLI (0.10.126);
		// memory keeps working. The one action is the update when Ducter can run it.
		// D730 review: a pending step, not a failure (memory works; Bridge is optional), titled by
		// its true cause: this computer's nmem, never the server.
		s.Look, s.Title = "now", mw("bridge.local_old.title")
		if !b.CanRun {
			s.Title = mw("bridge.local_old.title.other", home)
		}
		if b.CanRun {
			s.Line, s.Act, s.Label = mwp("bridge.local_old.line", b.Version, bridgeLocalMin), "update", "mem.health.old.go"
		} else {
			s.Line, s.Act, s.Label = mwp("bridge.local_old.other", home, b.Version, bridgeLocalMin), "check_again", "mem.health.again"
		}
		if b.Detail != "" {
			s.Detail = b.Detail
		}
		return s
	}
	if v := memStateOf(m, b, home, why); v != nil && (v.State == "old" || v.State == "old_elsewhere") {
		s.Look, s.Title, s.Line = "failed", v.Title, &v.Line
		if v.Action == "update" {
			s.Act, s.Label = "update", v.Act
		} else {
			s.Act, s.Label = "check_again", "mem.health.again"
		}
		return s
	}
	s.Look, s.Title = "done", mw("mem.step.done")
	// D691/D697: the nmem step says where this Mem lives, never 「on {home}」 for a remote one.
	switch setupWhereOf(b) {
	case "server":
		if b.Version != "" {
			s.Line = mwp("memsetup.nmem.server", b.Version)
		} else {
			s.Line = mwp("memsetup.nmem.server.none")
		}
	case "cloud":
		if b.Version != "" {
			s.Line = mwp("memsetup.nmem.cloud", b.Version)
		} else {
			s.Line = mwp("memsetup.nmem.cloud.none")
		}
	default:
		if b.Version != "" {
			s.Line = mwp("memsetup.nmem.version", home, b.Version)
		} else {
			s.Line = mwp("memsetup.nmem.on", home)
		}
	}
	return s
}

func memStepSignin(m *protocol.MemView, b *protocol.BridgeView, home, why string) setupStepView {
	s := setupStepView{ID: "signin", Act: "none"}
	if b == nil {
		if m != nil && m.State == "connected" {
			s.Look, s.Title = "done", mw("memsetup.signin.done")
		} else {
			s.Look, s.Title = "later", mw("mem.step.signin")
		}
		return s
	}
	switch b.State {
	case "sign_in":
		s.Title, s.Line, s.Act, s.Label = mw("mem.step.signin"), mwp("bridge.mem.signin"), "sign_in", "bridge.mem.signin.go"
		switch b.SignIn {
		case "used":
			s.Why = mwp("bridge.mem.signin.used")
		case "bad":
			s.Why = mwp("bridge.mem.signin.bad")
		case "failed":
			s.Why = mwp("bridge.mem.signin.failed", b.Detail)
		}
		if s.Why != nil {
			s.Look = "failed"
		} else {
			// D730 review: on the person's own server there is no Nowledge Mem account to sign up for.
			s.Look, s.Account = "now", setupWhereOf(b) != "server"
		}
		return s
	case "signing_in":
		s.Look, s.Title, s.Line = "busy", mw("mem.step.signin"), mwp("bridge.mem.signin.busy")
		return s
	}
	if v := memStateOf(m, b, home, why); v != nil {
		switch v.State {
		case "signed_out":
			// D375: a lapsed sign-in says where the new link comes from. mem-polish-1207: once, with
			// the first sign-in's own line; what is lost meanwhile is the page's head and Overview's
			// need, not said again here, and no second how-to under it.
			s.Look, s.Title, s.Line, s.Act, s.Label = "failed", v.Title, mwp("bridge.mem.signin"), "sign_in", v.Act
			return s
		case "unreachable":
			s.Look, s.Title, s.Line, s.Act, s.Label = "failed", mw(v.Title.Key, home), &v.Line, "check_again", v.Act
			return s
		}
	}
	s.Look, s.Title = "done", mw("memsetup.signin.done")
	where := setupWhere[b.Where]
	if where == "" && b.State == "local_mem" {
		where = setupWhere["local"]
	}
	switch where {
	case "":
	case setupWhere["local"]:
		s.Line = mwp(where, home)
	default:
		s.Line = mwp(where)
	}
	return s
}

// memStepSpace is a place in Mem only the person can see. It is a step Bridge needs (D269): on
// Agent messaging it can fail, with the table's one action; on Memory it shows only as a fact once
// Mem names the place (memory itself writes without it). ok false: no step.
func memStepSpace(m *protocol.MemView, b *protocol.BridgeView, mailbox bool) (setupStepView, bool) {
	s := setupStepView{ID: "space", Act: "none"}
	switch {
	case b == nil && !mailbox:
		return s, false
	case b == nil && m != nil && m.State == "connected":
		s.Look, s.Title = "done", mw("memsetup.space.done")
	case b == nil:
		s.Look, s.Title = "later", mw("memsetup.space")
	case b.Space != nil && b.Space.Label != "":
		// D755 (D705 (4)): on Agent messaging Mem's own answer is the place, said in one
		// line; the other places wait behind 换个地方. On Memory the step stays the fact where
		// files are kept (D664), with no agent words.
		if mailbox {
			s.Look, s.Title = "done", mw("memsetup.space.found", b.Space.Label)
			if len(b.Candidates) > 1 {
				s.Change, s.Choices, s.Current = true, b.Candidates, b.Space.ID
			}
		} else {
			s.Look, s.Title, s.Line = "done", mw("memsetup.space.done"), mwp("memsetup.space.line", b.Space.Label)
		}
	case !mailbox:
		return s, false
	case b.State == "local_mem":
		s.Look, s.Title, s.Line, s.Act, s.Label = "failed", mw("bridge.mem.local.title"), mwp("bridge.mem.local", b.Home), "connect", "bridge.retry"
	case b.State == "no_space":
		s.Look, s.Title, s.Line, s.Act, s.Label = "failed", mw("bridge.no_space.title"), mwp("bridge.no_space"), "check_again", "mem.health.again"
	case b.State == "pick_space": // D705 (issue 284): the places as a short choice; the home remembers the pick. The step is the next one, not a failure: Mem is healthy, the choice is the person's.
		s.Look, s.Title, s.Line, s.Act, s.Choices = "now", mw("bridge.pick_space.title"), mwp("bridge.pick_space"), "pick", b.Candidates
	case b.State == "remote_no_bridge": // D691 (issue #277): the remote Mem's own failed step, not a wait.
		s.Look, s.Title, s.Line, s.Act, s.Label = "failed", mw("bridge.remote.title"), mwp("bridge.remote.line"), "check_again", "mem.health.again"
	case b.State == "local_unsupported": // D730 (issue 284): the server hasn't opened its Local mailbox yet.
		s.Look, s.Title, s.Line, s.Act, s.Label = "failed", mw("bridge.local_unsupported.title"), mwp("bridge.local_unsupported.line"), "check_again", "mem.health.again"
	case pastSpace[b.State]:
		// Core only reaches these states once Mem named the place (bridge-link.ts: no place is no_space).
		s.Look, s.Title = "done", mw("memsetup.space.done")
	default:
		s.Look, s.Title, s.Line, s.Act, s.Label = "now", mw("memsetup.space"), mwp("memsetup.space.wait"), "check_again", "mem.health.again"
	}
	return s, true
}

func memStepName(m *protocol.MemView, partner string) setupStepView {
	if m != nil && m.KeptUnder != "" {
		return setupStepView{ID: "name", Look: "done", Title: mw("memsetup.name.done", m.KeptUnder), Line: mwp("memsetup.name.line"), Act: "none"}
	}
	return setupStepView{ID: "name", Look: "now", Title: mw("memsetup.name"), Line: mwp("memsetup.name.wait", partner), Act: "check_again", Label: "mem.health.again"}
}

func memStepMailbox(m *protocol.MemView, b *protocol.BridgeView, home, why, partner string) setupStepView {
	s := setupStepView{ID: "mailbox", Act: "none", Title: mw("memsetup.mailbox")}
	state := ""
	if b != nil {
		state = b.State
	}
	switch state {
	case "connected", "disconnecting", "elsewhere":
		s.Look, s.Title = "done", mw("memsetup.mailbox.done")
	case "connecting":
		s.Look, s.Line = "busy", mwp("peers.joining")
	case "ready":
		if b.Asks {
			s.Look, s.Line, s.Act, s.Label = "now", mwp("memsetup.mailbox.asks"), "connect", "memsetup.mailbox.go"
		} else {
			s.Look, s.Line = "busy", mwp("peers.joining")
		}
	case "remote_no_bridge": // D691: same line as the space step's; memory still works.
		s.Look, s.Title, s.Line, s.Act, s.Label = "failed", mw("bridge.remote.title"), mwp("bridge.remote.line"), "check_again", "mem.health.again"
	case "local_unsupported": // D730 (issue 284): the server's own step, as the space step says.
		s.Look, s.Title, s.Line, s.Act, s.Label = "failed", mw("bridge.local_unsupported.title"), mwp("bridge.local_unsupported.line"), "check_again", "mem.health.again"
	case "refused", "failed", "unconfirmed":
		v := memStateOf(m, b, home, why)
		s.Look, s.Title, s.Line, s.Fact = "failed", v.Title, &v.Line, v.Fact
		if b.Newer != nil {
			s.Also = mwp("peers.mem.newer") // D646: one quiet line, never a second button
		}
		if v.Action != "none" {
			s.Act, s.Label = "connect", v.Act
		}
	default:
		s.Look, s.Line = "now", mwp("memsetup.mailbox.wait")
	}
	return s
}

var pastSpace = map[string]bool{"ready": true, "connecting": true, "connected": true, "disconnecting": true, "elsewhere": true, "refused": true, "failed": true, "unconfirmed": true}

var setupLater = map[string]string{"nmem": "mem.step.install", "signin": "mem.step.signin", "space": "memsetup.space", "name": "memsetup.name", "mailbox": "memsetup.mailbox"}

// memSetupOf is the setup from the settings frame alone (the web's memSetup). The first step not
// done is the next one: it carries its one action; every step after it is later and claims nothing.
// A look again under way turns the next step's mark into the spinner. All done: one calm line.
func memSetupOf(m *protocol.MemView, b *protocol.BridgeView, o memSetupOpts) memSetupView {
	// The name comes last: Ducter takes it by itself and nothing waits on it (D141).
	raw := []setupStepView{memStepNmem(m, b, o.Home, o.Why), memStepSignin(m, b, o.Home, o.Why)}
	if s, ok := memStepSpace(m, b, o.Mailbox); ok {
		raw = append(raw, s)
	}
	if o.Mailbox {
		raw = append(raw, memStepMailbox(m, b, o.Home, o.Why, o.Partner))
	}
	raw = append(raw, memStepName(m, o.Partner))
	v := memSetupView{}
	next := -1
	for _, s := range raw {
		if next >= 0 {
			later := setupStepView{ID: s.ID, Look: "later", Title: mw(setupLater[s.ID]), Act: "none"}
			// settings-mem-r1: only while Nowledge Mem isn't on the home yet; a person whose Mem is
			// closed, out of reach or too old already has an account, and is never sent to sign up.
			if s.ID == "signin" && raw[next].ID == "nmem" && raw[next].Look != "failed" {
				// D554: the sign-in says, even before its turn, that it needs a Nowledge Mem account.
				// D730 review: on the person's own server, where it signs in instead; no sign-up link.
				if setupWhereOf(b) == "server" {
					later.Line = mwp("mem.step.account.server")
				} else {
					later.Line, later.Account = mwp("mem.step.account", o.Home), true
				}
			}
			v.Steps = append(v.Steps, later)
			continue
		}
		if s.Look == "done" {
			v.Steps = append(v.Steps, s)
			continue
		}
		next = len(v.Steps)
		if o.Checking && s.Look != "busy" {
			s.Checking = true
		}
		v.Steps = append(v.Steps, s)
	}
	v.Done = next < 0
	switch {
	case v.Done:
		// D691/D697: the connected line names where Mem lives. Cloud and the person's own server
		// are never placed on the home; a local app is; with no where at all it says only that it
		// is connected.
		switch setupWhereOf(b) {
		case "server":
			if b.Server != nil && b.Server.Host != "" {
				v.Head = mw("memsetup.done.server", b.Server.Host)
			} else {
				v.Head = mw("memsetup.done.yours")
			}
		case "cloud":
			v.Head = mw("memsetup.done.cloud")
		case "local":
			v.Head = mw("memsetup.done", o.Home)
		default:
			v.Head = mw("mem.app.on")
		}
		v.Tone = "done"
	case raw[next].Look == "failed":
		v.Head, v.Tone = mw("memsetup.head.failed"), "bad"
	case o.Mailbox && memSetupExtra(v.Steps[next:]) > 0:
		// Settings P2: Agent messaging says Memory's own steps once, with Memory's own count, and its
		// two extra steps (the place, the mailbox) as their own: 还差 3 步，互发消息还要再两步,
		// never a second count (还差 5 步) for the same setup. The web's memSetup.
		extra := memSetupExtra(v.Steps[next:])
		shared := len(v.Steps) - next - extra
		then := "two"
		if extra == 1 {
			then = "one"
		}
		switch shared {
		case 0:
			v.Head = mw("memsetup.head.then." + then)
		case 1:
			v.Head = mw("memsetup.head.one.then." + then)
		default:
			v.Head = mw("memsetup.head.left.then."+then, strconv.Itoa(shared))
		}
		v.Tone = "muted"
	case len(v.Steps)-next == 1:
		v.Head, v.Tone = mw("memsetup.head.one"), "muted"
	default:
		v.Head, v.Tone = mw("memsetup.head.left", strconv.Itoa(len(v.Steps)-next)), "muted"
	}
	return v
}

// memSetupExtra counts Agent messaging's own steps (the place, the mailbox) among those left.
func memSetupExtra(rest []setupStepView) int {
	n := 0
	for _, s := range rest {
		if s.ID == "space" || s.ID == "mailbox" {
			n++
		}
	}
	return n
}

// memSetupNow is the setup as the panes read it now.
func (a *App) memSetupNow(mailbox bool) memSetupView {
	why := ""
	if b := a.S.Bridge; b != nil {
		why = a.failedWhy(b.Detail)
	}
	name := ""
	if a.S.Settings != nil {
		name = a.S.Settings.Name
	}
	return memSetupOf(a.S.Mem, a.S.Bridge, memSetupOpts{Home: a.memHome(), Partner: name, Why: why, Mailbox: mailbox, Checking: a.memChecking})
}

// lookAtMemSetup asks the home to look at Nowledge Mem's setup again (read-only): when Memory or
// Agent messaging opens, when the window comes back to the front, and on 再看一次 (tap). At most
// once in memLookEvery unless tapped; the settings frame that answers ends the spinner.
func (a *App) lookAtMemSetup(tap bool) {
	now := a.Now()
	if !tap && !a.memLookedAt.IsZero() && now.Sub(a.memLookedAt) < memLookEvery {
		return
	}
	a.memLookedAt, a.memChecking, a.memLookFrom = now, true, a.S.SettingsN
	a.send(protocol.MemHealthReq{T: "mem_health", Setup: true})
}

// memSetup is the Nowledge Mem group with its setup (the web's MemSetup). Its head is Nowledge Mem's
// own (its mark, faded until done), its line the setup's; the steps under it until all are done,
// then folded behind 每一步 / Steps. intro: rows before the steps; after: rows after them, told
// whether the steps show; foot: the group's last line.
func (a *App) memSetup(c *ui.Context, key string, mailbox bool, intro func(), after func(stepsShown bool), foot func()) {
	// Live: the window coming back to the front looks again; the home's answer ends the spinner.
	active := c.WindowActive()
	if active && !a.memSetupActive {
		a.lookAtMemSetup(false)
	}
	a.memSetupActive = active
	if a.memChecking {
		if a.S.SettingsN != a.memLookFrom || a.Now().Sub(a.memLookedAt) >= memLookWait {
			a.memChecking = false
			a.memPicked = ""
		} else {
			c.After(memLookWait - a.Now().Sub(a.memLookedAt))
		}
	}
	v := a.memSetupNow(mailbox)
	shown := !v.Done || a.memSetupOpen
	tone := sideMuted
	switch v.Tone {
	case "done":
		// D1264: not in green right above "Nowledge Mem is having trouble".
		if m := memStateOf(a.S.Mem, a.S.Bridge, a.memHome(), ""); m == nil || m.State != "trouble" {
			tone = sideDone
		}
	case "bad":
		tone = sideFailed
	}
	a.group(c, key, "", "", func() {
		var ctl func()
		if v.Done {
			ctl = func() {
				chev := 1
				if a.memSetupOpen {
					chev = 2
				}
				if a.quietButton(c, key+"-steps", a.L.T("memsetup.steps"), "Nowledge Mem", false, chev) {
					a.memSetupOpen = !a.memSetupOpen
				}
			}
		}
		a.headRow(c, key, a.memTile(c, !v.Done), a.L.T("mem.group"), a.memWord(v.Head), tone, ctl)
		a.memTroubleRow(c, key)
		if intro != nil {
			intro()
		}
		if shown {
			a.memSetupSteps(c, key, v)
		}
		a.memClipSettle()
		if after != nil {
			after(shown)
		}
		if foot != nil {
			foot()
		}
	})
}

// memTroubleRow is Mem in trouble itself (D1264): one quiet row, what still works after it, nothing
// to tap; gone on the next good answer. The web's MemTroubleRow.
func (a *App) memTroubleRow(c *ui.Context, key string) {
	v := memStateOf(a.S.Mem, a.S.Bridge, a.memHome(), "")
	if v == nil || v.State != "trouble" {
		return
	}
	line := a.memWord(v.Line)
	if v.Facts != nil {
		line = a.L.T("mem.health.trouble.two", line, a.memWord(*v.Facts))
	}
	a.tileRow(c, key+"-trouble", nil, a.memWord(v.Title), line, nil)
}

// memSetupSteps is the checklist: one setupStep per step, the next one's action under its words.
func (a *App) memSetupSteps(c *ui.Context, key string, v memSetupView) {
	a.chatBody(c, key+"-steps", func() {
		for i, s := range v.Steps {
			s := s
			line := ""
			if s.Line != nil {
				line = a.memWord(*s.Line)
			}
			look, state := s.Look, a.L.T("memsetup.look."+s.Look)
			if s.Checking {
				look, state = "busy", a.L.T("memsetup.checking")
			}
			var tail func()
			if s.Look == "later" && s.Account {
				// D870: 去注册 › ends the line that says an account is needed, as on the web
				// (D865 did it for the sign-in step's own 还没有账号？); it stood on a line of its own.
				tail = func() {
					if a.quietLink(c, "mem-account", a.L.T("mem.step.account.go"), spoken(a.L, a.L.T("mem.step.account.go"), "Nowledge Mem")) {
						a.openLink(memSite)
					}
				}
			}
			a.setupStepTail(c, i+1, look, a.memWord(s.Title), line, tail, state, func() {
				tried := a.memTriedStep == s.ID+":"+s.Look+":"+lineKey(s) && s.ID == "nmem" && s.Look != "busy"
				if tried {
					a.note(c, a.L.T("mem.retry.same")) // D404: the same missing tool says so
				}
				if s.Also != nil {
					a.note(c, a.memWord(*s.Also))
				}
				if s.Look != "later" && s.Look != "busy" && s.Look != "done" {
					a.memSetupAct(c, s)
				} else if s.Look == "done" && s.Change {
					// D755 (D705 (4)): one line, then 换个地方; only then are the other places drawn.
					if a.quietButton(c, key+"-space", a.L.T("memsetup.space.change"), "Nowledge Mem", false, map[bool]int{false: 1, true: 2}[a.memSpaceOpen]) {
						a.memSpaceOpen = !a.memSpaceOpen
					}
					if a.memSpaceOpen {
						pick := s
						pick.Act = "pick"
						a.memSetupAct(c, pick)
					}
				}
				if s.Detail != "" {
					a.note(c, a.L.T("bridge.mem.detail", s.Detail)) // the Mac has no 细节 fold: the installer's words, quiet
				}
				if s.Fact != nil {
					if a.quietButton(c, key+"-fact", a.L.T("mem.details"), "Nowledge Mem", false, map[bool]int{false: 1, true: 2}[a.peersFact]) {
						a.peersFact = !a.peersFact
					}
					if a.peersFact {
						a.note(c, a.memWord(*s.Fact))
					}
				}
			})
		}
	})
}

func lineKey(s setupStepView) string {
	if s.Line == nil {
		return ""
	}
	return s.Line.Key
}

// memSpaceFact is the one real fact under a personal place's name (D705, issue 284), in the
// person's words: Mem's own description, its memory count, when it was last written, who may read
// it, or its short id (the last resort for identical names).
func (a *App) memSpaceFact(f *protocol.BridgeSpaceFact) string {
	if f == nil {
		return ""
	}
	switch f.Kind {
	case "description":
		return f.Text
	case "memories":
		return a.L.T("bridge.pick_space.fact.memories", groupThousands(f.N))
	case "lastWritten":
		return a.L.T("bridge.pick_space.fact.written", a.agoLong(f.At))
	case "readers":
		if f.N == 1 {
			return a.L.T("bridge.pick_space.fact.only_you")
		}
		return a.L.T("bridge.pick_space.fact.readers", groupThousands(f.N))
	case "id":
		return a.L.T("bridge.pick_space.fact.id", f.Text)
	}
	return ""
}

// memSetupAct is the next step's one action.
func (a *App) memSetupAct(c *ui.Context, s setupStepView) {
	t := a.T
	b := a.S.Bridge
	home := a.memHome()
	label := ""
	if s.Label != "" {
		label = a.L.T(s.Label)
	}
	row := func(f func()) { ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(f) }
	switch s.Act {
	case "install", "update":
		row(func() {
			if a.buttonFor(c, label, home, btnPrimary, t.ControlSM, t.Surface) && b != nil {
				if b.State == "install_mem" {
					b.State = "installing"
				} else {
					b.State = "updating"
				}
				a.send(protocol.BridgeAction{T: "bridge_mem_install"})
			}
		})
	case "copy":
		a.lendCopy(c, "mem-cmd", s.Cmd, "line")
	case "open_mem":
		row(func() {
			if a.buttonFor(c, label, home, btnPrimary, t.ControlSM, t.Surface) {
				a.send(protocol.BridgeAction{T: "bridge_mem_open"})
			}
		})
	case "connect":
		row(func() {
			if a.buttonFor(c, label, a.personaName(), btnPrimary, t.ControlSM, t.Surface) && b != nil {
				b.State = "connecting"
				a.send(protocol.BridgeAction{T: "bridge_connect"})
			}
		})
	case "pick":
		// D705 (issue 284): the places as the shared choice rows (selectRow), each with the
		// one real fact that tells it apart; the tap remembers the pick for this home, the connect
		// still runs only on the person's go. The tap is answered at once: the row is checked and
		// the step's mark is the shared spinner until the home's frame arrives.
		ui.Column(c).Gap(t.S1).Children(func() {
			for _, ch := range s.Choices {
				ch := ch
				fact := a.memSpaceFact(ch.Fact)
				on := a.memPicked == ch.ID || (a.memPicked == "" && s.Current == ch.ID)
				if a.selectRow(c, "pick:"+ch.ID, spoken(a.L, ch.Label, fact), on, false, true, func() {
					uiText(c, ch.Label).FontSize(t.SM).FontWeight(700).LineHeight(a.leading(1.4))
					if fact != "" {
						uiText(c, fact).FontSize(t.XS).TextColor(t.InkMuted).LineHeight(a.leading(1.45))
					}
				}) {
					a.memPicked = ch.ID
					a.memSpaceOpen = false
					a.memLookedAt, a.memChecking, a.memLookFrom = a.Now(), true, a.S.SettingsN
					a.send(protocol.BridgePickSpace{T: "bridge_pick_space", SpaceID: ch.ID})
				}
			}
		})
	case "check_again":
		row(func() {
			if a.buttonFor(c, label, "Nowledge Mem", btnSecondary, t.ControlSM, t.Surface) {
				a.memTriedStep = s.ID + ":" + s.Look + ":" + lineKey(s)
				a.lookAtMemSetup(true)
			}
		})
	case "sign_in":
		if s.Why != nil {
			uiText(c, keepClauses(a.memWord(*s.Why))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.Failed.Ink)
		}
		// D816: the way to Mem's page, the offer of a link just copied (memclip.go), the field.
		a.memSignInRow(c, b, label, home)
		if s.Account {
			// D554: a fresh user learns here that this needs a Nowledge Mem account. D865: the
			// way to one ends that line (还没有账号？去注册 ›), as on the web, not a line of its own.
			ui.Row(c.Key("mem-account-line")).Gap(t.S1).AlignItems(ui.Center).Wrap().Children(func() {
				a.note(c, a.L.T("mem.step.account.none"))
				if a.quietLink(c, "mem-account", a.L.T("mem.step.account.go"), spoken(a.L, a.L.T("mem.step.account.go"), "Nowledge Mem")) {
					a.openLink(memSite)
				}
			})
		}
	}
}
