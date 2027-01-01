package views

import (
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// What the partner thinks with, and who does the tasks (D89,
// design/ai-loadout.md). On the Partner page (D322): one story on the
// settings grid, what it thinks with, who does the tasks, and adding
// another AI; the tray of the home's AI agents lives on Devices. On a
// task: who is doing it and why, and 换谁来做 / Switch who does it.

type loadoutState struct {
	// choosing: 换一个 was pressed; the agents it could think with are listed.
	choosing bool
	// Batch B: the thinks and does cards' own state (collapsed to their
	// state line; the row is the act).
	open, tasksOpen bool
	// pending is a brain sent and not yet confirmed; pendingFrom the
	// settings frame it was sent against (a newer one is the server's word).
	pending     *protocol.Brain
	pendingFrom *protocol.Settings
	// switchFor is the task whose card is open (composertune.go), whose
	// candidates follow the computers; switching who or where was sent and
	// switchingFor its task; switchErr why errFor's last move didn't happen.
	switchFor, switching, switchingFor string
	switchErr, errFor                  string
	// D1159: that no's ways on, and those of a switch whose card was put away.
	switchWhy *protocol.Refusal
	toasts    []switchToast
}

// brain is what the partner thinks with: a switch just made, else the
// server's setting, else Ducter's default (Claude Code · Opus).
func (a *App) brain() protocol.Brain {
	lo := &a.lo
	if lo.pending != nil {
		if a.S.Settings != lo.pendingFrom {
			lo.pending = nil // the server has spoken
		} else {
			return *lo.pending
		}
	}
	// D150: what it actually thinks with, as the home says (core's
	// Codex-only fallback included), before the setting.
	if bn := a.S.BrainNow; bn != nil && bn.Harness != "" {
		return bn.Brain
	}
	if st := a.S.Settings; st != nil && st.Brain != nil && st.Brain.Harness != "" {
		return *st.Brain
	}
	return protocol.Brain{Harness: "claude-code", Model: "opus"}
}

// brainHeld is D435's hold on its own agent as the home says it; nil when
// there is none.
func (a *App) brainHeld() *protocol.BrainHeld {
	if bn := a.S.BrainNow; bn != nil {
		return bn.Held
	}
	return nil
}

// heldSoon is the header's key with no time known: soon, or once the person has
// mended what only they can (#980: a key, a balance, a model).
func heldSoon(h *protocol.BrainHeld) string {
	if h.Yours {
		return "header.held.yours"
	}
	return "header.held.soon"
}

// heldAt is when it answers on its own agent again: "20:53" today, else
// with its day ("明天 9:00"); "" with no time known.
func (a *App) heldAt(h *protocol.BrainHeld) string {
	at := store.ParseTime(h.Until)
	if !h.ResetKnown || at.IsZero() {
		return ""
	}
	if at.Local().YearDay() == a.Now().Local().YearDay() && at.Local().Year() == a.Now().Local().Year() {
		return i18n.Clock(at)
	}
	return a.when(at)
}

// brainHeldLine is the one line under what it thinks with while its own agent
// is held (D435): who answers meanwhile and until when, or that messages
// wait and are answered then.
func (a *App) brainHeldLine(h *protocol.BrainHeld) string {
	// #980: what went wrong and the one thing to do, in the home's own words.
	say := h.Say[string(a.L.Lang)]
	if say == "" {
		say = h.Say["en"]
	}
	if say != "" {
		return say
	}
	at := a.heldAt(h)
	// D449: a free key's cap: the provider by name, its own reset and
	// the paid way, never a guessed hour.
	if h.Free != "" && at != "" && h.Why != "error" {
		name := protocol.FreeTierName(h.Free)
		switch {
		case h.Why == "rate_limited":
			return a.L.T("loadout.brain.wait.free.minute", name, at)
		case h.Waits:
			return a.L.T("loadout.brain.wait.free", name, at, a.L.T("loadout.free.more."+h.Free))
		}
		return a.L.T("loadout.brain.held.free", name, at)
	}
	if h.Waits {
		switch {
		case h.Why == "quota" && at != "":
			return a.L.T("loadout.brain.wait.quota", at)
		case h.Why == "quota":
			return a.L.T("loadout.brain.wait.quota.soon")
		case h.Why == "rate_limited":
			return a.L.T("loadout.brain.wait.throttle")
		}
		return a.L.T("loadout.brain.wait.error")
	}
	from := harnessName(h.From)
	switch {
	case h.Why == "quota" && at != "":
		return a.L.T("loadout.brain.held.quota", from, at)
	case h.Why == "quota":
		return a.L.T("loadout.brain.held.quota.soon", from)
	case h.Why == "rate_limited":
		return a.L.T("loadout.brain.held.throttle", from)
	}
	return a.L.T("loadout.brain.held.error", from)
}

// budgetLine is Settings › Partner's line on a free key (D449): about
// how many are left today, or when the provider's day is back.
func (a *App) budgetLine(b *protocol.FreeBudget) string {
	name := protocol.FreeTierName(b.Provider)
	if b.Out {
		return a.L.T("loadout.budget.out", name, a.heldAt(&protocol.BrainHeld{Until: b.ResetsAt, ResetKnown: true}))
	}
	if b.Left != nil {
		return a.L.T("loadout.budget.left", name, strconv.Itoa(*b.Left))
	}
	return a.L.T("loadout.budget.page", name)
}

// BrainMark is the one mark on Devices (D89): on the Mac Ducter runs on,
// the AI agent it thinks with says so ("Ducter 想事情用"); "" otherwise.
// The Devices stage calls it for each token.
func (a *App) BrainMark(dv *protocol.DeviceView, harness string) string {
	// D568: the shown partner's mark, on the agent it thinks with (its own, else the default's).
	sp := a.speakerFor(speakShown)
	h := a.brain().Harness
	if p := a.partnerByID(sp.ID); a.ownBrain(sp) {
		h = p.Brain.Harness
	}
	if dv == nil || !dv.Home || h != harness {
		return ""
	}
	return a.L.T("loadout.mark", sp.Name)
}

// BrainBadge draws the mark as an icon only, so it fits any token: the
// clay partner's face in a small round badge at the bottom-right of the
// parent (a coin), with the words as its tooltip and accessible name. Put
// it inside the coin's box; it draws nothing for other tokens.
func (a *App) BrainBadge(c *ui.Context, dv *protocol.DeviceView, harness string) {
	t := a.T
	m := a.BrainMark(dv, harness)
	if m == "" {
		return
	}
	ui.Box(c.Key("brain-badge")).Absolute().Right(-6).Bottom(-6).Size(26, 26).Radius(13).Background(t.Surface).
		Shadow(0, 2, 0, 0, t.Line2).Role(ui.RoleImage).Label(m).Tooltip(m).Children(func() {
		sp := a.speakerFor(speakShown)
		a.noteFig("brain-badge", sp.Wear, sp.Name, false)
		if bmp := theme.FaceAs(sp.Wear, theme.Idle, 48); bmp != nil {
			ui.Image(c, bmp).Size(20, 20).Absolute().Left(3).Top(3).AccessHidden(true)
		}
	})
}

// homeName names the computer Ducter runs on inside a sentence: "this
// Mac", or the home's own name ("hel") when it lives elsewhere.
func (a *App) homeName() string {
	if home := a.homeDevice(); home != nil {
		return a.deviceNameIn(home)
	}
	if a.onThisMac() {
		return a.L.T("device.local.inline")
	}
	return hostOf(a.URL)
}

// trayHarnesses are the home's AI agents, as Devices reports them.
func (a *App) trayHarnesses() []protocol.DeviceHarness {
	if home := a.homeDevice(); home != nil {
		return home.Harnesses
	}
	return nil
}

func (a *App) trayHarness(id string) *protocol.DeviceHarness {
	hs := a.trayHarnesses()
	for i := range hs {
		if hs[i].Harness == id {
			return &hs[i]
		}
	}
	return nil
}

// moreAccounts (D820, where.md §21): the agent keeps one account per config folder Ducter can
// name (Claude Code, Codex), and is on a plan, so another account is another allowance.
func moreAccounts(h protocol.DeviceHarness) bool {
	return (h.Harness == "claude-code" || h.Harness == "codex") && h.Billing != "usage"
}

// tasksDevice is the id Use it for tasks knows a computer by ("local" the home).
func tasksDevice(d *protocol.DeviceView) string {
	if d.Home {
		return "local"
	}
	return d.ID
}

// tasksPerComputer (D1218) is whether the home keeps Use it for tasks per computer; an older one
// has one switch for all of them, and this app then shows and sends just that.
func (a *App) tasksPerComputer() bool {
	return !a.homeSaid || slices.Contains(a.homeCan, "tasks_per_computer")
}

func (a *App) taskAccounts() map[string]protocol.TaskAccount {
	if a.S.Settings == nil {
		return nil
	}
	return a.S.Settings.TaskAccounts
}

// setTaskAccount shows an account's change at once; the home's settings frame has the last word.
func (a *App) setTaskAccount(key string, ta protocol.TaskAccount, patch protocol.TaskAccountPatch) {
	if st := a.S.Settings; st != nil {
		next := maps.Clone(st.TaskAccounts)
		if next == nil {
			next = map[string]protocol.TaskAccount{}
		}
		next[key] = ta
		st.TaskAccounts = next
	}
	a.SetSettings(protocol.SettingsPatch{TaskAccounts: map[string]protocol.TaskAccountPatch{key: patch}})
}

// tasksHere is a computer's own switch for an agent there (D1218, #972): on this computer only,
// which it names when there is another one. With one computer it is the whole switch, as before.
func (a *App) tasksHere(c *ui.Context, dv *protocol.DeviceView, h protocol.DeviceHarness) {
	at, accounts := tasksDevice(dv), a.taskAccounts()
	on := protocol.TasksOn(accounts, h.Harness, 0, at)
	label, help := a.L.T("loadout.acct.tasks"), ""
	per := a.tasksPerComputer()
	if per && a.manyComputers() {
		label = a.L.T("loadout.acct.tasks.here", a.deviceNameIn(dv))
		if !on {
			key := "loadout.acct.tasks.here.none"
			for _, x := range dv.Harnesses {
				if x.Harness != h.Harness && x.Installed && x.LoggedIn && protocol.TasksOn(accounts, x.Harness, 0, at) {
					key = "loadout.acct.tasks.here.off"
				}
			}
			help = a.L.T(key)
		}
	}
	v, ch := a.switchRow(c, "tasks:"+dv.ID+":"+h.Harness, label, help, on)
	if !ch {
		return
	}
	prev, ok := accounts[h.Harness]
	if !per {
		a.setTaskAccount(h.Harness, protocol.TaskAccount{Enabled: v, Web: prev.Web}, protocol.TaskAccountPatch{Enabled: &v})
		return
	}
	here := maps.Clone(prev.On)
	if here == nil {
		here = map[string]bool{}
	}
	here[at] = v
	a.setTaskAccount(h.Harness, protocol.TaskAccount{Enabled: !ok || prev.Enabled, Web: prev.Web, On: here}, protocol.TaskAccountPatch{On: map[string]bool{at: v}})
}

// tasksRow (D1218) is where an agent may do tasks, for its row in the partner's list: on, on at
// least one computer it is ready on; line, when that is only some of them, which (the shorter way
// to say it); many, that it is ready on more than one.
func (a *App) tasksRow(h protocol.DeviceHarness) (on bool, line string, many bool) {
	accounts := a.taskAccounts()
	if h.Slot > 1 {
		// An extra account is on the home only, with its own switch.
		ta, ok := accounts[accountKey(h)]
		return !ok || ta.Can("local"), "", false
	}
	var yes, no []string
	for i := range a.S.Devices {
		d := &a.S.Devices[i]
		if d.Kind == "phone" || !slices.ContainsFunc(d.Harnesses, func(x protocol.DeviceHarness) bool {
			return x.Harness == h.Harness && x.Installed && x.LoggedIn
		}) {
			continue
		}
		if protocol.TasksOn(accounts, h.Harness, 0, tasksDevice(d)) {
			yes = append(yes, a.deviceNameIn(d))
		} else {
			no = append(no, a.deviceNameIn(d))
		}
	}
	if len(yes)+len(no) == 0 {
		return protocol.TasksOn(accounts, h.Harness, 0, "local"), "", false
	}
	names := func(xs []string) string {
		if len(xs) < 2 {
			return strings.Join(xs, "")
		}
		return strings.Join(xs[:len(xs)-1], a.L.T("said.tasks.web.sep")) + a.L.T("card.via.and") + xs[len(xs)-1]
	}
	switch {
	case len(yes) == 0 || len(no) == 0:
	case len(no) < len(yes):
		line = a.L.T("loadout.acct.tasks.not", names(no))
	default:
		line = a.L.T("loadout.acct.tasks.only", names(yes))
	}
	return len(yes) > 0, line, len(yes)+len(no) > 1
}

// homeAccounts (D820, where.md §21) is the agents' other accounts on the home, each a row of
// its own.
func (a *App) homeAccounts() []protocol.DeviceHarness {
	if hd := a.homeDevice(); hd != nil {
		return hd.Accounts
	}
	return nil
}

// withAccounts is the ready agents with each one's signed-in other accounts right after it.
func withAccounts(agents, extra []protocol.DeviceHarness) []protocol.DeviceHarness {
	if len(extra) == 0 {
		return agents
	}
	var out []protocol.DeviceHarness
	for _, h := range agents {
		out = append(out, h)
		for _, x := range extra {
			if x.Harness == h.Harness && x.Installed && x.LoggedIn {
				out = append(out, x)
			}
		}
	}
	return out
}

// twoOf: another row of the same agent is in rows (its rows then say whose account each is).
func twoOf(h protocol.DeviceHarness, rows []protocol.DeviceHarness) bool {
	for _, x := range rows {
		if x.Harness == h.Harness && x.Slot != h.Slot {
			return true
		}
	}
	return false
}

// rowName is a row's name in a line that names it: the agent, or with two of one agent, whose
// account.
func (a *App) rowName(h protocol.DeviceHarness, rows []protocol.DeviceHarness) string {
	if !twoOf(h, rows) {
		return harnessName(h.Harness)
	}
	if h.Slot > 0 {
		return a.accountName(h)
	}
	if h.Who != "" {
		return h.Who
	}
	return a.L.T("loadout.acct.yours.of", harnessName(h.Harness))
}

type modelChoice struct {
	id    string
	label string
	fast  bool
	// known: the tier table names it (smart or fast); def: the agent's own
	// default (D390).
	known bool
	def   bool
}

// brainModels are the models offered for what the partner thinks with: the
// home's word (settings.brainNow, D150) for the agent in use; else what the
// agent lists.
func (a *App) brainModels(b protocol.Brain, h *protocol.DeviceHarness) []modelChoice {
	if bn := a.S.BrainNow; bn != nil && bn.Harness == b.Harness {
		out := make([]modelChoice, 0, len(bn.Models))
		for _, m := range bn.Models {
			out = append(out, modelChoice{id: m.ID, label: m.Label, fast: m.Kind == "fast", known: m.Kind != "", def: m.Default})
		}
		return out
	}
	return modelChoices(h)
}

// modelChoices are the models offered for the partner on an AI agent:
// what it lists, else the two Ducter knows for Claude Code. Each is said
// in two plain words: smartest, or faster replies.
func modelChoices(h *protocol.DeviceHarness) []modelChoice {
	if h == nil {
		return nil
	}
	fast := func(id string) bool {
		s := strings.ToLower(id)
		return strings.Contains(s, "sonnet") || strings.Contains(s, "haiku") || strings.Contains(s, "mini") || strings.Contains(s, "luna") || strings.Contains(s, "flash")
	}
	if len(h.Models) > 0 {
		out := make([]modelChoice, 0, len(h.Models))
		for i, m := range h.Models {
			label := m.Label
			if label == "" {
				label = m.ID
			}
			out = append(out, modelChoice{id: m.ID, label: label, fast: i > 0 && fast(m.ID) || fast(m.ID), known: true})
		}
		return out
	}
	if h.Harness == "claude-code" {
		return []modelChoice{{id: "opus", label: "Opus", known: true}, {id: "sonnet", label: "Sonnet", fast: true, known: true}}
	}
	return nil
}

func modelLabel(h *protocol.DeviceHarness, id string) string {
	for _, m := range modelChoices(h) {
		if m.id == id {
			return m.label
		}
	}
	return prettyModel(id)
}

// prettyModel is a model's name in words when no list says it: Claude
// Code's aliases capitalised ("Opus"), an OpenAI id in its own casing
// ("gpt-6.2-sol" is "GPT-6.2-Sol", as Codex lists it); anything else as is.
func prettyModel(id string) string {
	switch id {
	case "opus", "sonnet", "haiku":
		return strings.ToUpper(id[:1]) + id[1:]
	}
	if !strings.HasPrefix(id, "gpt-") {
		return id
	}
	parts := strings.Split(id, "-")
	parts[0] = "GPT"
	for i := 1; i < len(parts); i++ {
		if p := parts[i]; p != "" && p[0] >= 'a' && p[0] <= 'z' {
			parts[i] = strings.ToUpper(p[:1]) + p[1:]
		}
	}
	return strings.Join(parts, "-")
}

// modelWord is a task's model in the words its agent lists it with: the
// agent's own list on the computer the task runs on (the New task lists,
// then that computer's account), then the home's, then prettyModel.
func (a *App) modelWord(harness, device, id string) string {
	if id == "" {
		return ""
	}
	if o := a.S.NewTaskOptions; o != nil {
		label := ""
		for _, row := range o.Models {
			if row.Harness != harness {
				continue
			}
			for _, m := range row.Models {
				if m.ID == id && m.Label != "" && (label == "" || row.Device == device) {
					label = m.Label
				}
			}
		}
		if label != "" {
			return label
		}
	}
	if d := a.computerOf(device); d != nil {
		for i := range d.Harnesses {
			if h := &d.Harnesses[i]; h.Harness == harness {
				for _, m := range h.Models {
					if m.ID == id && m.Label != "" {
						return m.Label
					}
				}
			}
		}
	}
	return modelLabel(a.trayHarness(harness), id)
}

func pct(f float64) int { return int(f*100 + 0.5) }

// brainLine: "Claude Code 的 Opus" / "Claude Code with Opus" (D296: a
// phrase, never "Claude Code · Opus").
func (a *App) brainLine(b protocol.Brain) string {
	if m := modelLabel(a.trayHarness(b.Harness), b.Model); m != "" {
		return a.L.T("loadout.brain.with", harnessName(b.Harness), m)
	}
	return harnessName(b.Harness)
}

// tokenStatus is a tray token's one line under its name.
func (a *App) tokenStatus(h protocol.DeviceHarness) string {
	switch {
	case !h.Installed:
		return a.L.T("loadout.missing")
	case h.Harness == "pi" && !h.LoggedIn:
		return a.L.T("loadout.pi")
	case !h.LoggedIn:
		return a.L.T("loadout.signed_out")
	case h.Allowance != nil:
		if h.Harness == a.brain().Harness && h.Allowance.Left <= protocol.PartnerReserve {
			return a.L.T("loadout.left.reserve", pct(h.Allowance.Left))
		}
		return a.L.T("loadout.left", pct(h.Allowance.Left))
	}
	return a.L.T("loadout.signed_in")
}

// arc strokes a ring from fraction f0 to f1 of a turn, clockwise from the
// top, with round ends.
func arc(p *ui.Painter, cx, cy, r, f0, f1, w float32, col ui.Color) {
	if f1-f0 <= 0.002 {
		return
	}
	var m ui.Path
	n := max(2, int((f1-f0)*96))
	for i := 0; i <= n; i++ {
		f := f0 + (f1-f0)*float32(i)/float32(n)
		ang := float64(f)*2*math.Pi - math.Pi/2
		x, y := cx+r*float32(math.Cos(ang)), cy+r*float32(math.Sin(ang))
		if i == 0 {
			m.MoveTo(x, y)
		} else {
			m.LineTo(x, y)
		}
	}
	p.StrokePath(&m, w, col)
}

// ---------- Settings › Partner, one story (D322) ----------
//
// The partner (the header), then what it thinks with (one row), who does
// the tasks (one row per signed-in AI agent, how Ducter chooses, the
// override in a task), one place to add another AI (sign in an agent or
// paste a key, with what it gains), then when a limit runs out. Coins at the
// tile size, on D289's grid; the tray stays on Devices.

// readyAgents are the home's AI agents that can do tasks now: installed and
// signed in.
func (a *App) readyAgents() []protocol.DeviceHarness {
	var out []protocol.DeviceHarness
	for _, h := range a.trayHarnesses() {
		if h.Installed && h.LoggedIn {
			out = append(out, h)
		}
	}
	return out
}

// noBrain: the home said what it has, and nothing on it can think.
func (a *App) noBrain() bool {
	hs := a.trayHarnesses()
	if len(hs) == 0 {
		return false
	}
	for _, h := range hs {
		if h.Installed && h.LoggedIn && h.CanBePartner {
			return false
		}
	}
	return true
}

// brainOthers are the signed-in agents it could think with instead.
func (a *App) brainOthers(b protocol.Brain) []protocol.DeviceHarness {
	var out []protocol.DeviceHarness
	for _, h := range a.readyAgents() {
		if h.CanBePartner && h.Harness != b.Harness {
			out = append(out, h)
		}
	}
	return out
}

// tasksTile is 做事的's head mark (settings sweep 2): with one agent, every task goes to it and
// its coin says so; with more, the partner picks for each task, so the mark is the partner's own
// figure (the one the pane's head shows), never one agent's coin, which read as that agent chosen.
// The web's TasksSection.
func (a *App) tasksTile(c *ui.Context, ready []protocol.DeviceHarness) func() {
	if len(ready) == 1 {
		return a.agentTile(c, ready[0].Harness, false)
	}
	return func() { a.stoneOf(c, "tasks-pick", a.speakerFor(speakShown), 40) }
}

// rulesFold is 做事的规则's closed line (settings sweep 2, D291): one rule per line, never joined
// with 、; two at most, the second saying how many more when there are three or more. The web's rulesFold.
func (a *App) rulesFold(lines []string) string {
	if len(lines) <= 2 {
		return strings.Join(lines, "\n")
	}
	return lines[0] + "\n" + a.L.T("loadout.rules.more", len(lines)-1)
}

// agentTile is an AI agent's coin at the tile size; off: not there yet.
func (a *App) agentTile(c *ui.Context, harness string, off bool) func() {
	return a.clayTile(c, coinArt(harness, off), off && !coinKnown(harness))
}

// limitWords is an agent's limit as one phrase, or "" when it says none.
func (a *App) limitWords(h *protocol.DeviceHarness, brain bool) string {
	if h == nil || h.Allowance == nil {
		return ""
	}
	al := h.Allowance
	if brain && al.Left <= protocol.PartnerReserve {
		return a.L.T("loadout.left.reserve", pct(al.Left))
	}
	if at := store.ParseTime(al.ResetsAt); !at.IsZero() {
		return a.L.T("loadout.left.back", pct(al.Left), a.when(at))
	}
	return a.L.T("loadout.left", pct(al.Left))
}

// thinksGroup is 想事情用 / What it thinks with: one row, the agent and how
// it thinks; 换一个 / Switch when another signed-in agent could, the model
// when it has more than one, and the reassurance only where a switch is
// possible.
func (a *App) thinksGroup(c *ui.Context) {
	t := a.T
	lo := &a.lo
	title := a.L.T("loadout.brain.title")
	// D536: with more than one partner this is the default every partner without its own follows.
	note := ""
	if a.manyPartners() {
		title, note = a.L.T("loadout.brain.title.default"), a.L.T("loadout.brain.default.note")
	}
	if a.noBrain() {
		a.group(c, "brain", title, "", func() {
			a.headRow(c, "brain", nil, a.L.T("loadout.brain.none"), a.L.T("loadout.brain.none.line"), sideMuted, nil)
		})
		return
	}
	b := a.brain()
	h := a.trayHarness(b.Harness)
	others := a.brainOthers(b)
	models := a.brainModels(b, h)
	// Batch B: the thinks card says only the model — no allowance (the quota is
	// said once, on 做事的's row). The held state and a free key's day stay.
	var lines []string
	// D435: its own agent held comes first, said plainly.
	held := a.brainHeld()
	if held != nil {
		lines = append(lines, a.brainHeldLine(held))
	}
	if len(models) == 0 {
		lines = append(lines, a.L.T("loadout.model.default.line"))
	}
	if st, bn := a.S.Settings, a.S.BrainNow; held == nil && st != nil && st.Brain != nil && st.Brain.Harness != "" && st.Brain.Harness != b.Harness && lo.pending == nil && bn != nil && !bn.Auto {
		// D150/D177: the person chose another, and it can't think now
		// (Auto: they never chose; the setting is only Ducter's default).
		lines = append(lines, a.L.T("loadout.brain.fallback", harnessName(st.Brain.Harness)))
	}
	if bn := a.S.BrainNow; bn != nil && bn.Budget != nil {
		// D449: on a free key, the day's readout and that results aren't
		// looked over again, instead of "paid per use".
		if held == nil || held.Free == "" {
			lines = append(lines, a.budgetLine(bn.Budget))
		}
		lines = append(lines, a.L.T("loadout.budget.look"))
	} else if h != nil && h.Billing == "usage" {
		lines = append(lines, a.L.T("loadout.brain.key"))
	}
	// The state line: the model, never an allowance (Batch B).
	sel := brainModelIndex(models, b.Model)
	state := a.L.T("partners.thinks.with", harnessName(b.Harness))
	if len(models) > 0 {
		state = a.L.T("loadout.brain.line", harnessName(b.Harness), models[sel].label)
	}
	a.group(c, "brain", title, note, func() {
		if a.openRowEnd(c, "brain", a.agentTile(c, b.Harness, false), false, state, strings.Join(lines, "\n"), lo.open, false) {
			lo.open = !lo.open
		}
		if held != nil && held.Trouble != nil {
			ui.Column(c.Key("brain-why")).Padding(0, t.S4, t.S3, 66).Children(func() { a.troubleWhy(c, "brain", held.Trouble, true) })
		}
		if !lo.open {
			return
		}
		a.headRow(c, "brain", a.agentTile(c, b.Harness, false), state, strings.Join(lines, "\n"), sideMuted, func() {
			switch {
			case lo.choosing:
				if a.button(c, a.L.T("loadout.cancel"), btnSecondary, t.ControlSM, t.Surface) {
					lo.choosing = false
				}
			case len(others) > 0:
				if a.buttonFor(c, a.L.T("loadout.switch"), title, btnSecondary, t.ControlSM, t.Surface) {
					lo.choosing = true
				}
			}
		})
		if lo.choosing {
			for _, o := range others {
				o := o
				name := harnessName(o.Harness)
				line := ""
				if o.Billing == "usage" {
					line = a.L.T("loadout.acct.paid.short")
				}
				a.tileRow(c, "brain-to:"+o.Harness, a.agentTile(c, o.Harness, false), name, line, func() {
					if a.buttonFor(c, a.L.T("loadout.use"), name, btnSecondary, t.ControlSM, t.Surface) {
						nb := protocol.Brain{Harness: o.Harness}
						if ms := modelChoices(&o); len(ms) > 0 {
							nb.Model = ms[0].id
						}
						lo.choosing = false
						a.setBrain(nb)
						a.say("brain", a.L.T("said.brain", name))
					}
				})
			}
		}
		if len(models) > 1 && !lo.choosing {
			labels := make([]string, len(models))
			for i, m := range models {
				labels[i] = m.label
			}
			pick := func() {
				if i := a.choices(c, "brain-model", a.L.T("loadout.brain.model"), labels, sel); i >= 0 && i != sel {
					a.setBrain(protocol.Brain{Harness: b.Harness, Model: models[i].id})
					a.say("brain", a.L.T("said.brain", a.L.T("loadout.brain.with", harnessName(b.Harness), models[i].label)))
				}
			}
			if len(models) <= 3 {
				a.tileRow(c, "brain-model", nil, a.L.T("loadout.brain.model"), a.brainModelLine(models[sel], b.Harness), pick)
			} else {
				// D445: more models than fit beside the title (Codex lists six): one pill at
				// the row's right edge opening them, as the reply language does, never a tray
				// wrapping onto a second line with one model alone on it.
				a.tileRow(c, "brain-model", nil, a.L.T("loadout.brain.model"), a.brainModelLine(models[sel], b.Harness), func() {
					if i := a.modelPill(c, labels, sel); i >= 0 {
						a.setBrain(protocol.Brain{Harness: b.Harness, Model: models[i].id})
						a.say("brain", a.L.T("said.brain", a.L.T("loadout.brain.with", harnessName(b.Harness), models[i].label)))
					}
				})
			}
		}
		// D536: how hard it thinks, where the model names its levels (its own default first).
		if !lo.choosing && len(models) > 0 {
			cur := models[sel]
			var levels []string
			for _, m := range a.brainModelsFor(b.Harness) {
				if m.ID == cur.id {
					levels = m.Efforts
				}
			}
			if len(levels) > 0 {
				labels := []string{a.L.T("newtask.effort.default")}
				at := 0
				for i, e := range levels {
					labels = append(labels, a.effortWord(e))
					if e == b.Effort {
						at = i + 1
					}
				}
				a.tileRow(c, "brain-effort", nil, a.L.T("newtask.effort"), "", func() {
					if i := a.pickPill(c, "brain-effort", a.L.T("newtask.effort"), labels, at, false); i >= 0 && i != at {
						nb := protocol.Brain{Harness: b.Harness, Model: cur.id}
						if i > 0 {
							nb.Effort = levels[i-1]
						}
						a.setBrain(nb)
						a.say("brain", a.L.T("said.effort", strings.ToLower(labels[i])))
					}
				})
			}
		}
		if len(others) > 0 || len(models) > 1 {
			a.footRow(c, "brain", a.L.T("loadout.brain.keep"), nil)
		}
	})
	a.saidLine(c, "brain")
}

// brainModelIndex is the model in use among the choices: the one named;
// none named, the agent's own default (D390: Codex's live list says which);
// else the first.
func brainModelIndex(models []modelChoice, model string) int {
	def := -1
	for i, m := range models {
		if m.id == model && model != "" {
			return i
		}
		if m.def && def < 0 {
			def = i
		}
	}
	if def >= 0 {
		return def
	}
	return 0
}

// brainModelLine says a model in a few words: smartest or faster where
// the tier table knows it; the agent's own default said as that; else
// nothing (D390: never guessed from a live list's order).
func (a *App) brainModelLine(m modelChoice, harness string) string {
	switch {
	case m.known && m.fast:
		return a.L.T("loadout.model.line.fast", m.label)
	case m.known:
		return a.L.T("loadout.model.line.smart", m.label)
	case m.def:
		return a.L.T("loadout.model.line.default", m.label, harnessName(harness))
	}
	return ""
}

func (a *App) setBrain(b protocol.Brain) {
	lo := &a.lo
	lo.pending, lo.pendingFrom = &b, a.S.Settings
	a.SetSettings(protocol.SettingsPatch{Brain: &b})
}

// tasksGroup is 做事的 / Who does the tasks. Batch B: one card collapsed to its state line (who does
// the tasks, and the quota said once here — the thinks card says only the model); the routing rules
// live in 更多's 做事的规则 row.
func (a *App) tasksGroup(c *ui.Context) {
	agents := a.readyAgents()
	title := a.L.T("loadout.tasks.title")
	if len(agents) == 0 {
		return // 想事情用 already says nothing can; adding one is the next group
	}
	// D820 (where.md §21): each other account of an agent is a row of its own, right after the
	// agent's own, with its own limit and its own Use it for tasks; one being signed in shows in place.
	extra := a.homeAccounts()
	ready := withAccounts(agents, extra)
	home := a.homeDevice()
	lo := &a.lo
	b := a.brain()
	note := a.L.T("loadout.tasks.how")
	if len(ready) == 1 {
		note = a.L.T("loadout.tasks.only", harnessName(ready[0].Harness))
	}
	// Batch B: the quota, said once, on the collapsed row (each agent's own words, its name on the line; the settings sweep: one agent per line).
	var quotas []string
	for i := range ready {
		h := &ready[i]
		if l := a.limitWords(h, h.Harness == b.Harness); l != "" {
			quotas = append(quotas, a.L.T("loadout.quota", a.rowName(*h, ready), l))
		}
	}
	a.group(c, "tasks", title, "", func() {
		if a.openRowEnd(c, "tasks", a.tasksTile(c, ready), false, note, strings.Join(quotas, "\n"), lo.tasksOpen, true) {
			lo.tasksOpen = !lo.tasksOpen
		}
		if !lo.tasksOpen {
			return
		}
		for i := range ready {
			h := &ready[i]
			agent := harnessName(h.Harness)
			key := accountKey(*h)
			var lines []string
			// D820: with two accounts of one agent, each row says whose it is.
			two := twoOf(*h, ready)
			if two {
				switch {
				case h.Slot > 0:
					lines = append(lines, a.accountName(*h))
				case h.Who != "":
					lines = append(lines, h.Who)
				default:
					lines = append(lines, a.L.T("loadout.acct.yours"))
				}
			}
			named := agent
			if two {
				named = a.rowName(*h, ready)
			}
			// The billing stands on the row; the allowance was said once above.
			if bn := a.S.BrainNow; h.Harness == "pi" && bn != nil && bn.Budget != nil {
				// D449: pi on the free key: its day is shared with the partner.
				lines = append(lines, a.L.T("loadout.acct.free.short"))
			} else if h.Billing == "usage" {
				lines = append(lines, a.L.T("loadout.acct.paid.short"))
			}
			if h.Harness == b.Harness && h.CanBePartner && h.Slot == 0 {
				lines = append(lines, a.L.T("loadout.acct.thinks"))
			}
			if l := a.partnersOnAgent(h.Harness); l != "" && h.Slot == 0 {
				lines = append(lines, l) // D536
			}
			if l := a.partnersTaskingAgent(h.Harness); l != "" && h.Slot == 0 {
				lines = append(lines, l) // D770 (#361)
			}
			if h.NoWebTasks && (a.S.Settings == nil || !a.S.Settings.TaskAccounts[h.Harness].WebAllowed()) {
				// D777 (#365): an agent that never takes web-page work says so beside its switch (D43),
				// until the person turns on its Work on web pages too (D868).
				lines = append(lines, a.L.T("switch.cant.webpages"))
			}
			// D1218: on for some of its computers only: which, quietly. The switch here is every computer's.
			on, where, many := a.tasksRow(*h)
			if where != "" {
				lines = append(lines, where)
			}
			var control func()
			if len(ready) > 1 {
				control = func() {
					v := on
					if a.switchControl(c, "tasks:"+key, a.L.T("loadout.acct.tasks")+", "+named, &v) {
						before := a.taskAccounts()
						a.setTaskAccount(key, protocol.TaskAccount{Enabled: v, Web: before[key].Web}, protocol.TaskAccountPatch{Enabled: &v, Everywhere: true})
						switch {
						case v && many:
							a.say("tasks", a.L.T("said.tasks.on.all", named))
						case v:
							a.say("tasks", a.L.T("said.tasks.on", named))
						case h.Slot > 0:
							a.say("tasks", a.L.T("said.tasks.off", named))
						default:
							a.say("tasks", a.saidTasksOff(h.Harness, before))
						}
					}
				}
			}
			a.tileRow(c, "agent:"+key, a.agentTile(c, h.Harness, false), agent, strings.Join(lines, "\n"), control)
		}
		if home != nil {
			// D820: another account being signed in, in place, on the agent's own sign-in card.
			for _, x := range extra {
				if !x.LoggedIn {
					a.agentRow(c, home, x, nil)
				}
			}
			// D820: where an account already shows, one more: 另一个 {agent} 账号.
			if home.State == protocol.DeviceAwake {
				// The why is said once, on the first offer; a second would only repeat it.
				said := false
				for _, h := range agents {
					if !moreAccounts(h) {
						continue
					}
					why := ""
					if !said {
						why, said = a.L.T("loadout.acct.another.line"), true
					}
					if a.addRow(c, "more-acct:"+h.Harness, a.L.T("loadout.acct.another", harnessName(h.Harness)), why) {
						a.agentSetupReq(home, "login", protocol.AgentSetupReq{Harness: h.Harness, Slot: "new"})
					}
				}
			}
		}
		a.footRow(c, "tasks", a.L.T("loadout.tasks.override"), nil)
	})
	a.saidLine(c, "tasks")
}

// webAgents (D777, issue #365) is the signed-in AI agents that can work on web pages, on a
// computer that browses and can be reached; with onlyOn, only those whose Use it for tasks is on in
// accounts. The same two gates the home's ranking holds a web-page task to (D416, D296).
func webAgents(devices []protocol.DeviceView, accounts map[string]protocol.TaskAccount, onlyOn bool) []string {
	var out []string
	for _, d := range devices {
		if d.Kind == "phone" || d.State == protocol.DeviceUnreachable {
			continue
		}
		browses := false
		for _, ab := range d.Abilities {
			if ab.ID == "web" && ab.State == "on" {
				browses = true
			}
		}
		if !browses {
			continue
		}
		for _, h := range d.Harnesses {
			if !h.Installed || !h.LoggedIn || (h.NoWebTasks && !accounts[h.Harness].WebAllowed()) || (h.Trouble != nil && h.Trouble.Kind == "root") {
				continue
			}
			if onlyOn && !protocol.TasksOn(accounts, h.Harness, 0, tasksDevice(&d)) {
				continue
			}
			if !slices.Contains(out, h.Harness) {
				out = append(out, h.Harness)
			}
		}
	}
	return out
}

// saidTasksOff (D777, #365) is the partner's word when Use it for tasks goes off for harness:
// the plain one, or, when that leaves no AI agent that can work on web pages, that, and which to
// turn back on. accounts is the switches as they were before the change.
func (a *App) saidTasksOff(harness string, accounts map[string]protocol.TaskAccount) string {
	agent := harnessName(harness)
	next := maps.Clone(accounts)
	if next == nil {
		next = map[string]protocol.TaskAccount{}
	}
	prev := next[harness]
	next[harness] = protocol.TaskAccount{Enabled: false, Web: prev.Web}
	if len(webAgents(a.S.Devices, accounts, true)) == 0 || len(webAgents(a.S.Devices, next, true)) > 0 {
		return a.L.T("said.tasks.off", agent)
	}
	var names []string
	for _, h := range webAgents(a.S.Devices, next, false) {
		names = append(names, harnessName(h))
	}
	list := agent
	if n := len(names); n == 1 {
		list = names[0]
	} else if n > 1 {
		list = strings.Join(names[:n-1], a.L.T("said.tasks.web.sep")) + a.L.T("said.tasks.web.or") + names[n-1]
	}
	return a.L.T("said.tasks.off.noweb", agent, list)
}

// rulesRows is 做事的's routing rules (Batch B, in 更多's 做事的规则): the person's own rules and the
// built-in default per kind of work, in literal words, and one way to add another.
func (a *App) rulesRows(c *ui.Context) {
	st := a.S.Settings
	for _, r := range a.S.Rules {
		r := r
		words := a.ruleWords(r.Text)
		// D289/D296: removing a rule asks in place; its word waits for the home's rules frame.
		if a.settings.ruleRemove == r.ID {
			keep, rm := a.confirmRow(c, "rule-remove:"+r.ID, a.L.T("loadout.rule.remove.ask", words), a.L.T("loadout.rule.remove.keep"), a.L.T("loadout.rule.remove"), words)
			if keep {
				a.settings.ruleRemove = ""
			}
			if rm {
				a.settings.ruleRemove = ""
				a.settings.ruleAsked = &ruleAsked{id: r.ID, words: words}
				a.send(protocol.RuleRemove{T: "rule_remove", ID: r.ID})
			}
			continue
		}
		line := a.L.T("loadout.rule.line")
		if r.Never {
			line = a.L.T("loadout.rule.line.never") // D372
		}
		if c := a.ruleCovers(r); c != "" {
			line = c // D1071 (#781): what it really covers, not that it is a rule
		}
		// D1086 (#782): what Ducter noticed, quietly on its own row; removing it is the person's tap.
		switch r.Tidy {
		case "gone":
			line = a.L.T("rule.tidy.gone", r.Device)
		case "same":
			line = a.L.T("rule.tidy.same")
		}
		// D372: the rule's agent on the coin column (dimmed for a never-rule), one compact row.
		var tile func()
		if r.Harness != "" {
			tile = a.agentTile(c, r.Harness, r.Never)
		}
		control := func() {
			if a.quietDanger(c, "rule:"+r.ID, a.L.T("loadout.rule.remove"), words) {
				a.settings.ruleRemove = r.ID
			}
		}
		// Batch B: a rule with no art has no empty coin gutter; the words keep the text edge.
		if tile == nil {
			a.tileRowBare(c, "rule:"+r.ID, nil, words, line, control)
		} else {
			a.tileRow(c, "rule:"+r.ID, tile, words, line, control)
		}
	}
	a.saidLineIn(c, "tasks-rule") // D296: the rule's word, under the rules it left
	// D372: the built-in default per kind of work, in literal words.
	rest := ""
	for _, d := range a.S.RuleDefaults {
		if d.Work == "rest" {
			rest = a.whoName(d.Harness, d.Model)
		}
	}
	// A rule about errands (to an agent, or never one) speaks for them.
	errandRule := false
	for _, r := range a.S.Rules {
		for _, k := range r.Kinds {
			errandRule = errandRule || k == "errand"
		}
	}
	for _, d := range a.S.RuleDefaults {
		if d.Work == "errand" && errandRule {
			continue
		}
		// D510: New tasks start naming an agent speaks for the built-in default.
		if st != nil && st.NewTasks != nil && st.NewTasks.Agent != "" {
			continue
		}
		if d.Work == "errand" {
			a.tileRow(c, "default:errand", a.agentTile(c, d.Harness, false), a.L.T("loadout.default.errand", a.whoName(d.Harness, d.Model)), a.L.T("loadout.default.errand.line", a.padEnd(rest)), nil)
		} else {
			a.tileRow(c, "default:rest", a.agentTile(c, d.Harness, false), a.L.T("loadout.default.rest", a.whoName(d.Harness, d.Model)), a.L.T("loadout.default.rest.line"), nil)
		}
	}
	// D1087 (#782): near the cap, where a new rule is added, said quietly in place of the example.
	addLine := a.L.T("loadout.rule.add.line")
	if n, m := len(a.S.Rules), a.S.RulesMax; m > 0 && n >= m-5 {
		addLine = a.L.T("loadout.rules.near", n, m)
	}
	if a.addRow(c, "rule", a.L.T("loadout.rule.add"), addLine) {
		a.Route = RouteConversation
		a.draft = a.L.T("loadout.rule.prefill")
		a.focusComposer = true
	}
}

// taskComputers are the computers that run tasks (D510): the home and the
// computers doing tasks for it, from the devices frame.
func (a *App) taskComputers() []protocol.DeviceView {
	var out []protocol.DeviceView
	for _, d := range a.S.Devices {
		if d.Kind != "phone" && (d.Home || len(d.Harnesses) > 0) {
			out = append(out, d)
		}
	}
	return out
}

// agentsOn are the AI agents that can do tasks on one computer (D690, #276):
// installed and signed in there, from the devices frame the way its card shows
// them (never detected again). Nil: every computer.
func (a *App) agentsOn(dv *protocol.DeviceView) []string {
	if dv == nil {
		return a.taskAgents()
	}
	seen := map[string]bool{}
	var out []string
	for _, h := range dv.Harnesses {
		if h.Installed && h.LoggedIn && !seen[h.Harness] {
			seen[h.Harness] = true
			out = append(out, h.Harness)
		}
	}
	return out
}

// taskAgents are the AI agents signed in where tasks run, each once (the
// home's alone with one computer).
func (a *App) taskAgents() []string {
	comps := a.taskComputers()
	hs := a.readyAgents()
	if len(comps) > 1 {
		hs = nil
		for _, d := range comps {
			hs = append(hs, d.Harnesses...)
		}
	}
	seen := map[string]bool{}
	var out []string
	for _, h := range hs {
		if h.Installed && h.LoggedIn && !seen[h.Harness] {
			seen[h.Harness] = true
			out = append(out, h.Harness)
		}
	}
	return out
}

// newTasksGroup is 新任务默认 / New tasks start (D510): where every new task
// starts and who does it, set once, shown only where there is a choice (two
// computers, two agents). 自动 / Automatic is Ducter's own pick. The partner's
// new_tasks tool writes the same setting from the person's words. Batch B: its
// rows live in 更多's own OpenRow (newtasksState is the row's collapsed line).
// newTaskEfforts is D1063's levels for new tasks (the web's NEW_TASK_EFFORTS): each
// agent's model takes the nearest it has.
var newTaskEfforts = []string{"low", "medium", "high"}

func (a *App) newTasksGroup(c *ui.Context) {
	st := a.S.Settings
	if st == nil {
		return
	}
	comps := a.taskComputers()
	var nt protocol.NewTasks
	if st.NewTasks != nil {
		nt = *st.NewTasks
	}
	idOf := func(d protocol.DeviceView) string {
		if d.Home {
			return "local"
		}
		return d.ID
	}
	whereSel, whoSel := 0, 0
	whereLabels := []string{a.L.T("newtasks.auto")}
	for i, d := range comps {
		whereLabels = append(whereLabels, d.Name)
		if nt.Where != "" && idOf(d) == nt.Where {
			whereSel = i + 1
		}
	}
	// D690 (#276): with a computer named, Who offers only the AIs signed in there (the device
	// card's own list); an AI not on it isn't a choice for it, and Add another AI agent below
	// says how to put one there. With 自动, every AI signed in where tasks run stays a choice.
	agents := a.taskAgents()
	if whereSel > 0 {
		agents = a.agentsOn(&comps[whereSel-1])
	}
	whoLabels := []string{a.L.T("newtasks.auto")}
	for i, h := range agents {
		whoLabels = append(whoLabels, harnessName(h))
		if nt.Agent == h {
			whoSel = i + 1
		}
	}
	// Batch B: with no pick the row says only 自动 (the instructing note is out).
	showWhere := len(comps) > 1 || whereSel > 0
	showWho := len(agents) > 1 || whoSel > 0
	name := a.S.PersonaName
	set := func(n protocol.NewTasks) {
		v := n
		a.S.Settings.NewTasks = &v
		a.SetSettings(protocol.SettingsPatch{NewTasks: &v})
	}
	// D556: a column only once an agent is picked (its coin); both 自动, the words on the text edge.
	col := showWho && whoSel > 0
	if showWhere {
		line := a.L.T("newtasks.where.auto")
		if whereSel > 0 {
			line = a.L.T("newtasks.where.on", comps[whereSel-1].Name)
		}
		a.choiceRow(c, "newtasks:where", col, nil, a.L.T("newtasks.where"), line, func() {
			if i := a.fewOrPill(c, "newtasks-where", a.L.T("newtasks.where"), whereLabels, whereSel); i >= 0 && i != whereSel {
				n := nt
				n.Where = ""
				said := a.L.T("said.newtasks.where.auto", name)
				if i > 0 {
					n.Where = idOf(comps[i-1])
					said = a.L.T("said.newtasks.where", comps[i-1].Name)
					// D690 (#276): a pinned AI that isn't on the computer now chosen can't
					// stay a default there — it would only fall back at the task.
					if n.Agent != "" && !slices.Contains(a.agentsOn(&comps[i-1]), n.Agent) {
						dropped := n.Agent
						n.Agent = ""
						said += " " + a.L.T("said.newtasks.who.dropped", harnessName(dropped), comps[i-1].Name)
					}
				}
				set(n)
				a.say("newtasks", said)
			}
		})
	}
	if showWho {
		line := ""
		if whereSel > 0 && whoSel == 0 {
			line = a.L.T("newtasks.who.auto.here", comps[whereSel-1].Name)
		}
		var tile func()
		if whoSel > 0 {
			line = a.L.T("newtasks.who.on", harnessName(agents[whoSel-1]))
			tile = a.agentTile(c, agents[whoSel-1], false)
		}
		a.choiceRow(c, "newtasks:who", col, tile, a.L.T("newtasks.who"), line, func() {
			if i := a.fewOrPill(c, "newtasks-who", a.L.T("newtasks.who"), whoLabels, whoSel); i >= 0 && i != whoSel {
				n := nt
				n.Agent = ""
				said := a.L.T("said.newtasks.who.auto", name)
				if i > 0 {
					n.Agent = agents[i-1]
					said = a.L.T("said.newtasks.who", harnessName(agents[i-1]))
				}
				set(n)
				a.say("newtasks", said)
			}
		})
	}
	// D1063 (#771): how hard new tasks think, always a choice (one computer and one AI still think at some depth).
	effortLabels := []string{a.L.T("newtasks.effort.default")}
	effortSel := 0
	for i, e := range newTaskEfforts {
		effortLabels = append(effortLabels, a.L.T("effort."+e))
		if nt.Effort == e {
			effortSel = i + 1
		}
	}
	effortLine := a.L.T("newtasks.effort.line.default")
	if effortSel > 0 {
		effortLine = a.L.T("newtasks.effort.line.on", effortLabels[effortSel])
	}
	a.choiceRow(c, "newtasks:effort", col, nil, a.L.T("newtasks.effort"), effortLine, func() {
		if i := a.fewOrPill(c, "newtasks-effort", a.L.T("newtasks.effort"), effortLabels, effortSel); i >= 0 && i != effortSel {
			n := nt
			n.Effort = ""
			said := a.L.T("said.newtasks.effort.default")
			if i > 0 {
				n.Effort = newTaskEfforts[i-1]
				said = a.L.T("said.newtasks.effort", effortLabels[i])
			}
			set(n)
			a.say("newtasks", said)
		}
	})
	a.pickFoot(c, "newtasks", a.L.T("newtasks.foot"), col)
	a.saidLine(c, "newtasks")
}

// newTasksShown is whether 新任务默认 has a choice at all (two computers or two
// agents; Batch B: the More row is drawn only then — a row that opens to
// nothing is not a row).
func (a *App) newTasksShown() bool {
	return a.newTasksChoice().shown
}

// newTasksChoice is 新任务默认's choices as newTasksGroup reads them.
func (a *App) newTasksChoice() struct {
	shown     bool
	whereSel  int
	whoSel    int
	showWhere bool
	showWho   bool
} {
	var out struct {
		shown     bool
		whereSel  int
		whoSel    int
		showWhere bool
		showWho   bool
	}
	comps := a.taskComputers()
	var nt protocol.NewTasks
	if st := a.S.Settings; st != nil && st.NewTasks != nil {
		nt = *st.NewTasks
	}
	idOf := func(d protocol.DeviceView) string {
		if d.Home {
			return "local"
		}
		return d.ID
	}
	for i, d := range comps {
		if nt.Where != "" && idOf(d) == nt.Where {
			out.whereSel = i + 1
		}
	}
	agents := a.taskAgents()
	if out.whereSel > 0 {
		agents = a.agentsOn(&comps[out.whereSel-1])
	}
	for i, h := range agents {
		if nt.Agent == h {
			out.whoSel = i + 1
		}
	}
	out.showWhere = len(comps) > 1 || out.whereSel > 0
	out.showWho = len(agents) > 1 || out.whoSel > 0
	// D1063 (#771): the effort row is always a choice, so the More row is always drawn.
	out.shown = true
	return out
}

// newTasksState is 新任务默认's one line on the More row: what was set, or (the settings sweep)
// that nothing was, so the row never reads blank.
func (a *App) newTasksState() string {
	st := a.S.Settings
	if st == nil {
		return ""
	}
	if st.NewTasks == nil {
		return a.L.T("newtasks.state.auto")
	}
	var parts []string
	if st.NewTasks.Where != "" {
		for _, d := range a.taskComputers() {
			if (d.Home && st.NewTasks.Where == "local") || (!d.Home && d.ID == st.NewTasks.Where) {
				parts = append(parts, d.Name)
			}
		}
	}
	if st.NewTasks.Agent != "" {
		parts = append(parts, harnessName(st.NewTasks.Agent))
	}
	if st.NewTasks.Effort != "" {
		parts = append(parts, a.L.T("newtasks.effort.state", a.L.T("effort."+st.NewTasks.Effort)))
	}
	if len(parts) == 0 {
		return a.L.T("newtasks.state.auto")
	}
	// Settings sweep 2 (D291): where and who are two facts, one per line, never joined with 、.
	return strings.Join(parts, "\n")
}

// addGroup is 再添一个 AI agent / Add another AI agent, said once: the
// subscription agents not signed in yet (each with its way to Devices) and a
// pasted key, under one line of what another one would give. D690 (#276):
// with 新任务默认 naming a computer, the list is that computer's own agents
// (the device card's, never detected again): one already installed and signed
// in there is not offered to be put there, and 去装上 becomes 去登录 once it
// is installed there.
func (a *App) addGroup(c *ui.Context) {
	t := a.T
	k := &a.kp
	comps := a.taskComputers()
	var on *protocol.DeviceView
	if st := a.S.Settings; st != nil && st.NewTasks != nil && st.NewTasks.Where != "" {
		for i := range comps {
			if idOf := st.NewTasks.Where; (comps[i].Home && idOf == "local") || (!comps[i].Home && comps[i].ID == idOf) {
				on = &comps[i]
			}
		}
	}
	if on == nil {
		for i := range comps {
			if comps[i].Home {
				on = &comps[i]
			}
		}
	}
	hs := a.trayHarnesses()
	if on != nil && len(on.Harnesses) > 0 {
		hs = on.Harnesses
	}
	if len(hs) == 0 && a.S.Settings == nil {
		return
	}
	note, title := a.L.T("loadout.add.more"), a.L.T("loadout.add.title")
	ready := len(a.readyAgents())
	if on != nil {
		ready = len(a.agentsOn(on))
	}
	switch ready {
	case 0:
		// Nothing to add "another" to yet: the first one is just "an AI agent".
		note, title = a.L.T("loadout.add.none"), a.L.T("loadout.add.title.first")
	case 1:
		note = a.L.T("loadout.add.one")
	}
	// Pass 5: with no AI agent yet, the thinks group above already says what adding one does; said once.
	if a.noBrain() {
		note = ""
	}
	onName := a.homeName()
	if on != nil {
		onName = on.Name
	}
	onID := ""
	if on != nil && !on.Home {
		onID = on.ID
	}
	a.group(c, "add", title, note, func() {
		for _, h := range hs {
			h := h
			if h.LoggedIn || (h.Harness != "claude-code" && h.Harness != "codex") {
				continue
			}
			agent := harnessName(h.Harness)
			line, label := a.L.T("loadout.add.install"), a.L.T("loadout.add.install.go")
			if h.Installed {
				line, label = a.L.T("loadout.add.signin", onName), a.L.T("loadout.add.signin.go")
			} else if onID != "" {
				// D690 (#276): New tasks start named a worker: say it isn't there yet.
				line = a.L.T("loadout.add.install.here", onName)
			}
			a.tileRow(c, "add:"+h.Harness, a.agentTile(c, h.Harness, true), agent, line, func() {
				if a.buttonFor(c, label, agent, btnSecondary, t.ControlSM, t.Surface) {
					a.OpenDevices()
					d := a.devState()
					d.sel, d.selClient = onID, ""
					if accountCheck(h.Harness) != "" {
						d.account = h.Harness
					}
				}
			})
		}
		key := a.markTile(c, "key", drawKeyMark(t.InkSoft))
		if !k.setOpen["settings"] {
			a.tileRow(c, "apikey", key, a.L.T("key.settings.row"), a.L.T("key.paste.instead.note"), func() {
				if a.button(c, a.L.T("key.paste.check.open"), btnSecondary, t.ControlSM, t.Surface) {
					a.openKeyRow("settings")
				}
			})
			return
		}
		a.tileRow(c, "apikey", key, a.L.T("key.settings.row"), "", func() {
			if a.button(c, a.L.T("key.paste.back"), btnSecondary, t.ControlSM, t.Surface) {
				k.setOpen["settings"] = false
			}
		})
		a.textBlock(c, "apikey-card", func() {
			a.keyCardIn(c, func(key string) {
				a.sendKey(key)
				k.from = "settings"
			}, "settings")
		})
	})
}

// drawKeyMark is a key drawn to fill a 40 tile: a ring and a bit.
func drawKeyMark(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var m ui.Path
		m.Circle(cx-5, cy, 5)
		m.MoveTo(cx, cy)
		m.LineTo(cx+11, cy)
		m.MoveTo(cx+7, cy)
		m.LineTo(cx+7, cy+4.5)
		m.MoveTo(cx+10.5, cy)
		m.LineTo(cx+10.5, cy+3.5)
		p.StrokePath(&m, 2.2, col)
	}
}

// ---------- on a task: who is doing it, why, and switching ----------

// whoLine is who does a task, in words ("Codex · gpt-5"), and why when it
// isn't Ducter's plain pick.
func (a *App) whoLine(task *store.Task) (who, why string) {
	who = a.bodyLine(task)
	w := task.Who()
	if w == nil {
		return who, ""
	}
	// D510: New tasks start named the agent (or one that couldn't take it here).
	if w.Why.RuleID == "new_tasks" {
		if w.Why.Kind == "rule" {
			return who, a.L.T("who.why.newtasks")
		}
		if w.Why.Blocked == "direct_only" { // D770: it works only when asked (D594)
			return who, a.L.T("who.why.newtasks.direct", harnessName(w.Why.From))
		}
		return who, a.L.T("who.why.newtasks.away", harnessName(w.Why.From))
	}
	// D770 (#361): this partner's own task default (Text: its name).
	if w.Why.RuleID == "partner_tasks" {
		p := firstNonEmpty(w.Why.Text, a.ownerName(task.Card.Persona))
		switch {
		case w.Why.Kind == "rule":
			return who, a.L.T("who.why.partnertasks", p)
		case w.Why.Blocked == "direct_only":
			return who, a.L.T("who.why.partnertasks.direct", p, harnessName(w.Why.From))
		}
		return who, a.L.T("who.why.partnertasks.away", p, harnessName(w.Why.From))
	}
	switch w.Why.Kind {
	case "rule":
		if w.Why.Text != "" {
			why = a.L.T("who.why.rule", w.Why.Text)
		}
	case "said": // D379
		if w.Why.Text != "" {
			why = a.L.T("who.why.said", w.Why.Text)
		}
	case "limit", "unavailable":
		if w.Why.RuleID != "" {
			why = a.L.T("who.why.limit.rule", harnessName(w.Why.From))
		} else if w.Why.From != "" {
			why = a.L.T("who.why."+w.Why.Kind, harnessName(w.Why.From))
		}
	case "you":
		why = a.L.T("who.why.you")
	case "kind": // D372
		why = a.L.T("who.why.kind")
	case "retry":
		if w.Why.From != "" {
			k := "who.why.retry"
			if w.Why.Stalled {
				k = "who.why.retry.stalled"
			}
			why = a.L.T(k, a.padEnd(a.whoName(w.Why.From, w.Why.FromModel)))
		}
	}
	return who, why
}

// padEnd is a name before Chinese words: a space only after a Latin end
// ("Codex 留给", "（Opus）留给"; D372).
func (a *App) padEnd(s string) string {
	if !a.L.Han() || s == "" || s[len(s)-1] >= 0x80 {
		return s
	}
	return s + " "
}

// whoName is an agent and its model inside a sentence ("Claude Code（Sonnet）"),
// never joined by a dot (D291).
// ruleWords is a rule as the partner wrote it ("后端的事 → Codex") with its
// arrow said in words (D500: no text arrows on screen): 后端的事：Codex.
func (a *App) ruleWords(text string) string {
	sep := a.L.T("loadout.rule.arrow")
	parts := strings.Split(text, "→")
	for i := range parts {
		parts[i] = strings.TrimSpace(parts[i])
	}
	return strings.Join(parts, sep)
}

func (a *App) whoName(h, m string) string {
	if m == "" {
		return harnessName(h)
	}
	return a.L.T("who.name", harnessName(h), a.modelWord(h, "", m))
}

// canSwitch: the task can still move to another AI agent.
func canSwitch(task *store.Task) bool {
	switch task.Attention() {
	case protocol.Dropped, protocol.Superseded:
		return false
	}
	return task.Harness() != ""
}

// openSwitch opens the one card at the task's composer on who does it
// (D1144), asking who could do it; again, it closes.
func (a *App) openSwitch(id string) {
	lo, ct := &a.lo, &a.ctune
	if lo.switchFor == id {
		a.closeSwitch()
		return
	}
	lo.switchFor, lo.switchErr = id, ""
	ct.open, ct.openFor, ct.page, ct.draft = true, id, "agents", nil
	a.send(protocol.CandidatesReq{T: "candidates", TaskID: id})
	// D282: and the agents' own model lists, for the model and effort.
	a.send(protocol.TaskNewOptions{T: "task_new_options"})
}

// closeSwitch puts the card away with what was set and not moved.
func (a *App) closeSwitch() {
	ct := &a.ctune
	ct.open, ct.openFor, ct.page, ct.draft, ct.drawn = false, "", "", nil, ""
	a.lo.switchFor, a.lo.switchErr = "", ""
}

// liveTune is the doing agent's own live model list on that computer (D282,
// D352), the model it is on (always in the list, even past the row's first
// few) and the effort it runs at (its own, else the model's default). ok is
// false where the agent lists no models of its own: nothing to switch in place.
func (a *App) liveTune(task *store.Task, device string) (models []protocol.ModelChoice, model *protocol.ModelChoice, effort string, ok bool) {
	if a.S.NewTaskOptions == nil {
		return nil, nil, "", false
	}
	h := task.Harness()
	var row *protocol.AgentModels
	for i := range a.S.NewTaskOptions.Models {
		m := &a.S.NewTaskOptions.Models[i]
		if m.Harness == h && (row == nil || m.Device == device) {
			row = m
		}
	}
	if row == nil || len(row.Models) == 0 || row.From != "live" {
		return nil, nil, "", false
	}
	// D352: the model it's on is always a chip, even one past the row's first few.
	models = row.Models
	if now := task.Model(); now != "" && !slices.ContainsFunc(models, func(m protocol.ModelChoice) bool { return m.ID == now }) {
		models = append(slices.Clone(models), protocol.ModelChoice{ID: now, Label: a.modelWord(h, task.Place().Device, now)})
	}
	for i := range models {
		if m := &models[i]; (task.Model() != "" && m.ID == task.Model()) || (task.Model() == "" && m.Default) {
			model = m
		}
	}
	effort = task.Effort()
	if effort == "" && model != nil {
		effort = model.DefaultEffort
	}
	return models, model, effort, true
}

// candName is "Claude Code 的 Opus" / "Claude Code with Opus" (D296: a phrase).
func (a *App) candName(cd protocol.Candidate) string {
	if cd.Model != "" {
		return a.L.T("loadout.brain.with", harnessName(cd.Harness), a.modelWord(cd.Harness, cd.Device, cd.Model))
	}
	return harnessName(cd.Harness)
}

// candReason is a row's why, then its limit.
func (a *App) candReason(cd protocol.Candidate) string {
	parts := []string{}
	switch cd.Blocked {
	case "":
	case "reserve":
		parts = append(parts, a.L.T("cand.reserve", a.S.PersonaName))
		if at := store.ParseTime(cd.ResetsAt); !at.IsZero() {
			parts = append(parts, a.L.T("cand.resets", a.when(at)))
		}
		return strings.Join(parts, a.L.T("phrase.sep"))
	case "not_installed":
		// D1299: one that is there but too old says so, never "not installed".
		for _, dv := range a.S.Devices {
			for _, h := range dv.Harnesses {
				if (dv.ID == cd.Device || (cd.Device == "" && dv.Home)) && h.Harness == cd.Harness && h.Trouble != nil {
					if w, _ := a.agentTrouble(h); w != "" {
						return w
					}
				}
			}
		}
		return a.L.T("cand.not_installed")
	default:
		return a.L.T("cand." + cd.Blocked)
	}
	switch cd.Reason.Kind {
	case "rule":
		parts = append(parts, a.L.T("cand.rule"))
	case "fit":
		parts = append(parts, a.L.T("cand.fit"))
	case "fast":
		parts = append(parts, a.L.T("cand.fast"))
	}
	if cd.Left != nil {
		parts = append(parts, a.L.T("cand.left", pct(*cd.Left)))
	}
	if cd.Billing == "usage" {
		parts = append(parts, a.L.T("cand.paid"))
	}
	// D296: one phrase, its facts in a sentence, never joined with a dot.
	return strings.Join(parts, a.L.T("phrase.sep"))
}

// switchToast is a refused switch said in a toast, with its first way on.
type switchToast struct {
	taskID string
	why    *protocol.Refusal
	words  string
}

// drainSwitch takes the server's answer to a switch: done, the card goes and
// the chip's quiet line says it; refused, the card says why with what was set
// still there (a toast when it was put away meanwhile).
func (a *App) drainSwitch() {
	lo, ct := &a.lo, &a.ctune
	res := a.S.SwitchResults
	a.S.SwitchResults = nil
	for _, r := range res {
		to := ""
		if lo.switchingFor == r.TaskID {
			to = lo.switching
			lo.switching, lo.switchingFor = "", ""
		}
		if r.OK {
			// D354: a model or effort in place, nothing named as switching: its
			// own quiet line says it, never "Continued on" with no one.
			if to != "" {
				ct.said, ct.saidFor, ct.saidAt = a.L.T("who.done", to), r.TaskID, a.Now()
				if ct.openFor == r.TaskID {
					a.closeSwitch()
				}
			}
			continue
		}
		why := r.Message
		if r.MoveRefused != nil {
			why = a.moveRefusedWords(*r.MoveRefused)
		}
		if r.MoveRefused == nil {
			why = a.refusalLine(r.Refusal, why) // D1159
		}
		why = a.L.T("who.failed", why)
		if ct.saidFor == r.TaskID {
			ct.said = "" // what was said of the model or effort didn't happen
		}
		if ct.open && ct.openFor == r.TaskID {
			lo.switchErr, lo.errFor, lo.switchWhy = why, r.TaskID, r.Refusal
		} else if len(a.L.RefusalWays(r.Refusal)) > 0 {
			lo.toasts = append(lo.toasts, switchToast{r.TaskID, r.Refusal, why})
		} else {
			a.toast(why)
		}
	}
}

// moveRefusedWords (D812, D807) is a refused move's reason in the
// screens' language, from its code: why, then where it stays, as it was. The
// runner's English stays in the task's steps; the web's twin is move-refused.ts.
func (a *App) moveRefusedWords(r protocol.MoveRefused) string {
	why := a.L.T("move.no."+r.Why, wholeName(r.To))
	if strings.HasPrefix(why, "move.no.") { // a code from a newer home
		why = a.L.T("move.no.other", wholeName(r.To))
	}
	return a.L.T("move.refused", why, wholeName(r.From)) // each name kept whole: it never wraps inside itself
}

// whoSentence is who does a task and why, as one sentence for Details:
// "Codex is doing it, because Claude Code's limit is low."
func (a *App) whoSentence(task *store.Task) string {
	who := a.bodyLine(task)
	if who == "" {
		return ""
	}
	w := task.Who()
	if w == nil {
		return a.L.T("who.sentence", who)
	}
	if w.Why.RuleID == "new_tasks" { // D510
		if w.Why.Kind == "rule" {
			return a.L.T("who.sentence.newtasks", who)
		}
		if w.Why.Blocked == "direct_only" { // D770
			return a.L.T("who.sentence.newtasks.direct", who, harnessName(w.Why.From))
		}
		return a.L.T("who.sentence.newtasks.away", who, harnessName(w.Why.From))
	}
	if w.Why.RuleID == "partner_tasks" { // D770 (#361)
		p := firstNonEmpty(w.Why.Text, a.ownerName(task.Card.Persona))
		switch {
		case w.Why.Kind == "rule":
			return a.L.T("who.sentence.partnertasks", who, p)
		case w.Why.Blocked == "direct_only":
			return a.L.T("who.sentence.partnertasks.direct", who, p, harnessName(w.Why.From))
		}
		return a.L.T("who.sentence.partnertasks.away", who, p, harnessName(w.Why.From))
	}
	switch w.Why.Kind {
	case "rule":
		if w.Why.Text != "" {
			return a.L.T("who.sentence.rule", who, w.Why.Text)
		}
	case "said": // D379
		if w.Why.Text != "" {
			return a.L.T("who.sentence.said", who, w.Why.Text)
		}
	case "limit", "unavailable":
		if w.Why.RuleID != "" {
			return a.L.T("who.sentence.limit.rule", who, harnessName(w.Why.From))
		}
		if w.Why.From != "" {
			return a.L.T("who.sentence."+w.Why.Kind, who, harnessName(w.Why.From))
		}
	case "you":
		return a.L.T("who.sentence.you", who)
	case "default":
		return a.L.T("who.sentence.default", who, a.S.PersonaName)
	case "kind": // D372
		if w.Why.Keeps != nil {
			return a.L.T("who.sentence.kind", who, a.padEnd(a.whoName(w.Why.Keeps.Harness, w.Why.Keeps.Model)))
		}
	case "retry":
		if w.Why.From != "" {
			k := "who.sentence.retry"
			if w.Why.Stalled {
				k = "who.sentence.retry.stalled"
			}
			return a.L.T(k, who, a.padEnd(a.whoName(w.Why.From, w.Why.FromModel)))
		}
	}
	return a.L.T("who.sentence", who)
}

// fewOrPill is a choice as a row's control (D432, D445): up to three side by side as a segmented
// track, more as one pill opening its list, as the web's Select past three (D510, D551). Five
// agents in a track had squeezed the row's words to a character a line at 1150.
func (a *App) fewOrPill(c *ui.Context, key, title string, labels []string, sel int) int {
	if len(labels) <= 3 {
		return a.choices(c, key, title, labels, sel)
	}
	return a.pickPill(c, key, title, labels, sel, false)
}

// ruleCovers is what a routing or placement rule really covers (D1071, #781): its kinds of work,
// the words a task must mention, and the computer it names, in one plain sentence ("管写代码这类，
// 和提到「后端」的任务，在 MacBook Pro M3 上"). A rule about what to tell the person has none ("").
func (a *App) ruleCovers(r protocol.RuleView) string {
	if r.Harness == "" && r.Where == nil {
		return ""
	}
	var parts []string
	if len(r.Kinds) > 0 {
		ks := make([]string, 0, len(r.Kinds))
		for _, k := range r.Kinds {
			ks = append(ks, a.L.T("rule.kind."+k))
		}
		parts = append(parts, a.L.T("rule.covers.kinds", strings.Join(ks, a.L.T("rule.covers.sep"))))
	}
	if len(r.Match) > 0 {
		ws := make([]string, 0, len(r.Match))
		for _, w := range r.Match {
			ws = append(ws, a.L.T("rule.covers.word", w))
		}
		parts = append(parts, a.L.T("rule.covers.words", strings.Join(ws, a.L.T("rule.covers.wsep"))))
	}
	what := strings.Join(parts, a.L.T("rule.covers.and"))
	if what == "" {
		what = a.L.T("rule.covers.all")
	}
	key := "rule.covers"
	if r.Never {
		key = "rule.covers.never"
	}
	line := a.L.T(key, what)
	if r.Device != "" {
		line += a.L.T("rule.covers.on", r.Device)
	}
	return line
}
