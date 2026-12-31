package views

import (
	"slices"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// D469: Settings in On hand's language (D467). The partner reports on its own world in its own
// voice: 概览 / Overview opens Settings with its brief (the figure in its pose, one lead line,
// labelled lines that each open their pane, and what needs you with the way to the fix).
// D754 (Batch A): that brief is the Overview — the needs first, then the facts, each a link to
// its pane (so the rail is not a second copy of them). The computers, the accounts and the week's
// usage moved out: they live on 在哪儿运行 / Where it runs, 账号 / Accounts and 伙伴 / Partner.
// Every pane's head is the partner saying that pane's state, never a description of the pane.

// TabHome is 概览 / Overview, Settings' first view.
const TabHome = "home"

// setNeed is one thing on Settings that needs the person: the partner's sentence, and the button
// that goes to where the fix is (go is its label, tab the pane).
type setNeed struct {
	key, text, goLabel, tab string
	// D469 round 2: a fix that can happen right here, as the pane's own button does it: a Mem
	// plugin's update (its in-place ask first), or Update all.
	dv *protocol.DeviceView
	h  protocol.DeviceHarness
	// D697: on its own page the fix is the row (a Mem plugin's 更新 on Memory), so the pane's head
	// says the sentence alone. D773: on Overview the same update happens in place.
	row bool
	// land (D773) is the title of the row on tab that holds the fix: the way there lands on it
	// (landOn), never at the pane's top with the row out of view.
	land string
}

// setNeeds is everything on Settings that needs the person, most blocking first.
func (a *App) setNeeds() []setNeed {
	var out []setNeed
	if a.S.Settings != nil && a.noBrain() {
		out = append(out, setNeed{key: "brain", text: a.L.T("need.brain"), goLabel: a.L.T("need.go.signin"), tab: TabPartner})
	}
	for _, cv := range a.S.Connections {
		if cv.Phone == nil && sourceDown(cv) {
			out = append(out, setNeed{key: "src:" + cv.ID, text: a.L.T("need.source", cv.Name), goLabel: a.L.T("need.go.look"), tab: TabAccounts, land: connName(a, cv)})
		}
	}
	// D646: Mem's own states (signed out, closed, out of reach, too old) and any Agent messaging
	// problem that stops the partner hearing from the person's agents are needs here, with the same
	// line the pane says and the pane that holds the one fix (D552: never only in the pane's head).
	if a.S.Settings != nil && a.S.Settings.Memory {
		peersOn := a.S.Settings.Peers != nil && peersSwitchOn(a.S.Settings.Peers.Reach, a.S.Bridge)
		why := ""
		if b := a.S.Bridge; b != nil {
			why = a.failedWhy(b.Detail)
		}
		if v := memStateOf(a.S.Mem, a.S.Bridge, a.memHome(), why); v != nil && !v.Quiet && (v.NeedPage != "peers" || peersOn) {
			goLabel, tab := a.L.T("need.go.look"), TabMemory
			if v.Need.Key == "need.mem.signed_out" {
				goLabel = a.L.T("need.go.signin")
			}
			if v.NeedPage == "peers" {
				tab = TabPeers
			}
			// D773: the fix is the one Nowledge Mem setup group's step; the way there lands on it.
			out = append(out, setNeed{key: v.Need.Key, text: a.memWord(v.Need), goLabel: goLabel, tab: tab, land: "Nowledge Mem"})
		}
	}
	// D569: what Nowledge Mem couldn't settle by itself is its own bookkeeping,
	// never a need: it waits, one quiet row on Memory, the partner's suggestions in it.
	//
	// D552: one per agent per computer, each saying which computer when there
	// is more than one, so two never read the same; one being updated stays,
	// its fix the busy button, until the check after the task clears it.
	// D569: only one that can run from here (the computer awake, any AI signed
	// in there): its fix is the pane's own 更新, right here, never a 去更新 to a
	// row with no button. One that can't is no need; its row says why.
	// D646 (D590's leftover 6): while Mem itself has a way through, an agent plugin's
	// update is not a second need on the same head; its row on Memory stays an offer.
	// D689: while the one Nowledge Mem setup is not done (a sign-in waits), the plugin's
	// update is not a need either: it waits under the sign-in in the setup group.
	memDown := false
	for _, n := range out {
		if strings.HasPrefix(n.key, "need.mem.") {
			memDown = true
		}
	}
	setupDone := a.S.Bridge == nil || a.memSetupNow(false).Done
	var memp []memPluginRow
	comps := map[string]bool{}
	for _, r := range memPluginRowsFor(a.S.Devices) {
		if r.h.Mem == nil || r.h.Mem.State != "update" || memCant(r.dv) != "" {
			continue
		}
		if _, action, busy := a.memPluginWords(a.memLine(r.dv, r.h), r.h.Harness); action == "" && busy == "" {
			continue
		}
		memp = append(memp, r)
		comps[r.dv.ID] = true
	}
	for _, r := range memp {
		if memDown || !setupDone {
			continue
		}
		text := memNeedText(a.L, r.h, harnessName(r.h.Harness), a.deviceNameIn(r.dv), len(comps) > 1 || !r.dv.Home) // D569: a computer not the home is always named
		// D773 (over D697): on Overview the update happens in place, the pane's own ask and
		// busy button; on Memory the row carries it and the head says the sentence alone (row).
		out = append(out, setNeed{key: "memp:" + r.dv.ID + ":" + r.h.Harness, text: text, goLabel: a.L.T("memp.btn.update"), tab: TabMemory, dv: r.dv, h: r.h, row: true, land: a.L.T("memp.row", harnessName(r.h.Harness), a.deviceNameIn(r.dv))})
	}
	// Batch C: an update is said once, in About's own hero (one line, the one shared primary 更新);
	// Overview no longer carries a second update need with its second button. The titlebar's 更新
	// pill stays the way there.
	return out
}

// needsOf is what needs the person on one pane.
func (a *App) needsOf(tab string) []setNeed {
	var out []setNeed
	for _, n := range a.setNeeds() {
		if n.tab == tab {
			out = append(out, n)
		}
	}
	return out
}

// watchedAccounts is the accounts the partner reads, and how many of them it keeps an eye on by
// itself; titles is the first few apps' names, each once.
func (a *App) watchedAccounts() (total, watched int, titles []string) {
	seen := map[string]bool{}
	for _, cv := range a.S.Connections {
		if cv.Phone != nil {
			continue
		}
		for _, w := range tilesOf(cv) {
			if w.Excluded {
				continue // left out: never read
			}
			total++
			if w.Watch {
				watched++
			}
			title, _ := a.tileWords(w, nil)
			if !seen[title] {
				seen[title] = true
				titles = append(titles, title)
			}
		}
	}
	return total, watched, titles
}

// paneSay is the partner's sentence at the head of a pane: what is true there now, in its voice.
// lede is the pane's old line, said when nothing better is known.
func (a *App) paneSay(tab, lede string) string {
	switch tab {
	case TabAccounts:
		total, watched, _ := a.watchedAccounts()
		switch {
		case len(a.needsOf(TabAccounts)) > 0:
			return "" // D475: a source down is said by its need alone, never a count it can't keep
		case total == 0:
			return a.L.T("say.accounts.none")
		case watched == 0:
			return a.L.T("say.accounts.ask", total)
		}
		return a.L.T("say.accounts", watched)
	case TabRun:
		if home := a.homeElsewhere(); home != "" {
			// D851: "always on" only when it is; a laptop home elsewhere sleeps.
			if a.homeAlwaysOn() {
				return a.L.T("say.run.remote", home)
			}
			return a.L.T("say.run.remote.plain", home)
		}
		return a.L.T("say.run.mac")
	case TabMemory:
		if a.S.Settings == nil {
			return lede
		}
		// D552: Mem down or signed out is said by its need alone (a plugin's update is not Mem itself).
		for _, n := range a.needsOf(TabMemory) {
			if strings.HasPrefix(n.key, "need.mem.") {
				return ""
			}
		}
		switch memPhase(a.S.Settings.Memory, a.S.Mem, a.S.Bridge) {
		case "on":
			// D697: until the glance is here, the page says only that Mem is connected; then what is
			// true of the list (kept, or nothing yet).
			// settings-mem-r1: once the page lists what was noted, the head says what it keeps, not
			// only that Mem is connected (the Nowledge Mem group already says that).
			m := a.S.Mem
			if m != nil && (len(m.Noted) > 0 || (m.Glance != nil && len(m.Glance.About) > 0)) {
				return a.L.T("say.memory.on")
			}
			if m == nil || m.Glance == nil {
				return a.L.T("say.memory.connected")
			}
			return a.L.T("say.memory.empty")
		case "off":
			return a.L.T("say.memory.off")
		case "closed":
			return a.L.T("say.memory.closed")
		}
		return a.L.T("say.memory.first")
	case TabNotify:
		return a.notifySay()
	case TabLook:
		return a.lookSay()
	case TabPlugins:
		// Its purpose is the pane's note (ledeNote); while the looks are read the head is the title alone.
		return a.pluginsSay()
	case TabTodos:
		return a.todosSay()
	case TabImport:
		// D666: the state of what was brought in, not what the pane is for.
		if a.S.Imports == nil {
			return lede
		}
		return a.importsSay()
	case TabChats:
		return a.chatsSay()
	case TabAutofill:
		return a.autofillSay()
	case TabPeers:
		return a.peersSay()
	}
	return lede
}

// D475: each pane's head is what is true there now, never what the pane is for.

// interfaceLangs are Look and sound's window languages, in the order its choice shows them.
var interfaceLangs = []string{"auto", "zh", "en"}

// lookSay (D501): the theme in use, the light and the window's language, read back.
func (a *App) lookSay() string {
	paper, lang := "system", "auto"
	if a.Local != nil {
		paper, lang = a.Local.Appearance(), a.Local.Lang()
	}
	// Each choice reads back by its own key; anything else is the system's.
	if !slices.Contains([]string{"system", "light", "dark"}, paper) {
		paper = "system"
	}
	if !slices.Contains(interfaceLangs, lang) {
		lang = "auto"
	}
	theme := a.activeThemeName()
	if paper == "system" && lang == "auto" {
		return a.L.T("say.look.auto", theme)
	}
	return a.L.T("say.look", theme, a.L.T("say.look.paper."+paper), a.L.T("say.look.lang."+lang))
}

// activeThemeName is the theme in use, by its own name (Pebble, or an installed look's).
func (a *App) activeThemeName() string {
	if a.S == nil || a.S.Themes == nil || a.S.Themes.Active == "" || a.S.Themes.Active == "pebble" {
		return a.L.T("settings.look.pebble")
	}
	for _, r := range a.S.Themes.Themes {
		if r.ID == a.S.Themes.Active && r.Name.En != "" {
			byLang := map[string]string{"en": r.Name.En}
			if r.Name.Zh != "" {
				byLang["zh"] = r.Name.Zh
			}
			return i18n.Pick(a.L, byLang)
		}
	}
	return a.L.T("settings.look.pebble")
}

// notifySay: whether it sends notifications, and when it stays quiet.
func (a *App) notifySay() string {
	st := a.S.Settings
	switch {
	case st == nil:
		return a.L.T("say.notify")
	case !st.Notify:
		return a.L.T("say.notify.off")
	case st.Quiet != nil:
		return a.L.T("say.notify.quiet")
	}
	return a.L.T("say.notify.on")
}

// todosSay: what is asked in each source it has read (a PR waiting for review), never the open
// count the card already says once (Batch E).
func (a *App) todosSay() string {
	v := a.S.Sources
	if v == nil {
		return a.L.T("say.todos")
	}
	var items []string
	waiting := 0
	for _, s := range v.Sources {
		if s.State != "ok" || s.CheckedAt == "" || s.Review <= 0 {
			continue
		}
		items = append(items, a.L.T("say.todos.asked.item", protocol.SourceKindName(s.Kind)))
		waiting += s.Review
	}
	if len(items) == 0 {
		return a.L.T("say.todos")
	}
	// Settings P2: exactly one waiting asks whether to take it, never "which one first".
	if waiting == 1 {
		return a.L.T("say.todos.asked.one", items[0])
	}
	return a.L.T("say.todos.asked.n", strings.Join(items, a.L.T("say.todos.sep")))
}

// chatsSay: the chat apps it waits in, by name.
func (a *App) chatsSay() string {
	f := a.S.Channels
	if f == nil {
		return a.L.T("say.chats")
	}
	var names []string
	for _, ch := range f.Channels {
		if ch.State != "linked" {
			continue
		}
		// One kind → name table (chatName, shared with the pane): a new app is named here too.
		if name := a.chatName(ch.Kind); name != "" {
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return a.L.T("say.chats")
	}
	// Settings pass 4: said as a sentence says a few names (Telegram 和微信), never a list.
	return a.L.T("say.chats.n", andList(a.L, names))
}

// autofillSay: what it keeps for the person, counted by kind.
func (a *App) autofillSay() string {
	f := a.savedFrame()
	if f == nil {
		return a.L.T("say.autofill")
	}
	signins, cards := 0, 0
	for _, x := range f.SavedItems {
		if x.In != "" {
			continue // D1156: it stays in 1Password, so it isn't locked here
		}
		if x.Kind == "signin" {
			signins++
		} else {
			cards++
		}
	}
	var items []string
	count := func(n int, key string) {
		switch {
		case n == 1:
			items = append(items, a.L.T(key+".one"))
		case n > 1:
			items = append(items, a.L.T(key, n))
		}
	}
	count(signins, "say.af.signins")
	count(cards, "say.af.cards")
	count(len(f.SavedKeys), "say.af.keys")
	if len(items) == 0 {
		return a.L.T("say.autofill")
	}
	return a.L.T("say.autofill.n", a.listWords(items))
}

// paneSpeaks is a pane's head (D469): the pane's name, then the partner (its face in the pose for
// the pane: the flag when something here needs you) saying what is true here, and under it each
// thing that needs you on this pane in the needs-you ink. The fix is the pane itself, below.
func (a *App) paneSpeaks(c *ui.Context, tab, say string) {
	t := a.T
	needs := a.needsOf(tab)
	if tab == TabPeers || tab == TabAccounts {
		// D489: the agent's own row carries its offer; the head says it once, as the partner.
		// D801: a source down is said once, on its own first row with 再试一次 (Overview's
		// need lands there); the head never says the fault a second time.
		needs = nil
	}
	pose := theme.Idle
	if len(needs) > 0 {
		pose = theme.NeedsYou
	}
	ui.Column(c.Key("panel-head")).Gap(t.S3).Children(func() {
		a.heading(c, a.tabName(tab), t.XXL)
		if say == "" && len(needs) == 0 {
			return
		}
		ui.Row(c.Key("pane-says")).Gap(t.S3).AlignItems(ui.Start).Children(func() {
			a.avatar(c, pose, 40)
			ui.Column(c.Key("says")).Gap(t.S1).Grow(1).Shrink(1).MinWidth(0).Padding(t.S1, 0, 0, 0).Children(func() {
				if say != "" {
					uiText(c.Key("say"), keepClauses(autospace(say))).FontSize(t.MD).LineHeight(a.leading(1.55)).TextColor(t.InkSoft)
				}
				for _, n := range needs {
					n := n
					if n.dv == nil {
						uiText(c.Key("need:"+n.key), keepClauses(autospace(n.text))).FontSize(t.MD).FontWeight(600).LineHeight(a.leading(1.55)).TextColor(t.NeedsYou.Ink)
						continue
					}
					// D697: a need on its own page is the sentence alone; the fix is the row below it
					// (Memory's plugin update), never two buttons for one act.
					if tab == TabMemory && n.row {
						// D697: the sentence stays; the row below carries the one 更新.
						uiText(c.Key("need:"+n.key), keepClauses(autospace(n.text))).FontSize(t.MD).FontWeight(600).LineHeight(a.leading(1.55)).TextColor(t.NeedsYou.Ink)
						continue
					}
					ui.Row(c.Key("need:" + n.key)).Gap(t.S3).AlignItems(ui.Center).Wrap().Children(func() {
						uiText(c.Key("t"), keepClauses(autospace(n.text))).FontSize(t.MD).FontWeight(600).LineHeight(a.leading(1.55)).TextColor(t.NeedsYou.Ink).Shrink(1).MinWidth(0)
						a.needFix(c, n)
					})
				}
			})
		})
	})
}

// needFix is a need's button on Overview (D469 round 2): where the fix can happen right here the
// same way the pane does it, it does. D773 (over D697): a Mem plugin's update is the pane's
// own act here (one tap, D1089; its busy button, the partner's word when it took), never a jump
// to a row at Memory's foot. Else the way to the pane lands on the row that holds the fix (landOn).
func (a *App) needFix(c *ui.Context, n setNeed) {
	t := a.T
	if n.dv != nil {
		_, action, busy := a.memPluginWords(a.memLine(n.dv, n.h), n.h.Harness)
		if busy != "" && memCant(n.dv) == "" {
			a.busyButton(c, busy, n.text, t.ControlSM, t.Bg)
			return
		}
		if action != "" && memCant(n.dv) == "" {
			// D1089: one tap starts it (the sentence says who, where and to which version).
			if a.buttonFor(c, action, n.text, btnSecondary, t.ControlSM, t.Bg) {
				a.devState().card.mem = nil
				a.installMem(n.dv.ID, n.h.Harness)
			}
			return
		}
	}
	if a.buttonFor(c, n.goLabel, n.text, btnSecondary, t.ControlSM, t.Bg) {
		a.landOn(n.tab, n.land)
	}
}

// homeMempUnder is what follows a Mem plugin need on Overview, as on its row on Memory: the ask in
// (none since D1089: 更新 starts at once), the one line when it didn't take, and why it didn't start. It also
// remembers an update seen under way, so the partner's word follows here when the check says it
// took (homeMempSaid).
func (a *App) homeMempUnder(c *ui.Context, n setNeed) {
	if n.dv == nil {
		return
	}
	key := n.dv.ID + ":" + n.h.Harness
	d := a.devState()
	m := a.memLine(n.dv, n.h)
	if m != nil && (m.Busy || m.TaskID != "") {
		if a.settings.homeMemp == nil {
			a.settings.homeMemp = map[string]bool{}
		}
		a.settings.homeMemp[key] = true
	}
	if m != nil && m.Stuck && m.State == "update" && !m.Busy && m.TaskID == "" {
		a.reasonLine(c, a.L.T("memp.stuck"))
	}
	if ans := d.card.mem; ans != nil && ans.Device == n.dv.ID && ans.Harness == n.h.Harness {
		a.reasonLine(c, a.memWhy(ans.Reason))
	}
}

// homeMempSaid says the partner's word on Overview (D296) for each update it saw under way once the
// home's check says it took: the version reached and that the agent uses it from its next start.
func (a *App) homeMempSaid() {
	for key := range a.settings.homeMemp {
		dev, harness, _ := strings.Cut(key, ":")
		for i := range a.S.Devices {
			dv := &a.S.Devices[i]
			if dv.ID != dev {
				continue
			}
			for _, h := range dv.Harnesses {
				if h.Harness != harness || h.Mem == nil {
					continue
				}
				if h.Mem.Updated && h.Mem.Version != "" {
					a.say("home-memp", a.L.T("memp.updated", h.Mem.Version, harnessName(harness)))
					delete(a.settings.homeMemp, key)
				}
			}
		}
	}
}

// ---------- 概览 / Overview ----------

func (a *App) homePanel(c *ui.Context) {
	t := a.T
	a.homeMempSaid()
	needs := a.setNeeds()
	pose := theme.Done
	// Never "all's well" over a line that says otherwise: this app can't reach the home, or Mem has
	// been in trouble a while (D1264).
	lead := a.L.T("home.lead.ok")
	switch {
	case len(needs) > 0:
		pose = theme.NeedsYou
	case a.Resting():
		pose = theme.Napping
	case a.Status == client.Disconnected:
		pose, lead = theme.Napping, a.L.T("conn.offline", a.linkHome())
	case a.memLasting():
		pose, lead = theme.Idle, a.L.T("home.lead.here")
	}
	switch {
	case a.S.Settings != nil && a.noBrain():
		lead = a.L.T("home.lead.first")
	case len(needs) == 1:
		lead = a.L.T("home.lead.one")
	case len(needs) > 1:
		lead = a.L.T("home.lead.many", len(needs))
	}
	type line struct {
		key, label, text, tab string
		// D470: a second part of the line opening its own pane (the agents after the chat apps).
		more, moreTab string
	}
	lines := []line{{key: "lives", label: a.L.T("home.l.lives"), text: a.homeLives(), tab: TabRun}}
	if a.S.Settings != nil && !a.noBrain() {
		lines = append(lines, line{key: "thinks", label: a.L.T("home.l.thinks"), text: a.speakerThinks(a.speakerFor(speakShown)), tab: TabPartner}) // D568
	}
	lines = append(lines, line{key: "reads", label: a.L.T("home.l.reads"), text: a.homeReads(), tab: TabAccounts})
	if s := a.homeMem(); s != "" {
		lines = append(lines, line{key: "mem", label: a.L.T("home.l.mem"), text: s, tab: TabMemory})
	}
	reach := a.homeReach()
	agents := ""
	if names := a.peersReaching(); len(names) > 0 {
		key := "home.reach.agents"
		if reach != "" {
			key = "home.reach.and"
		}
		agents = a.L.T(key, a.listWords(names))
	}
	switch {
	case reach != "":
		lines = append(lines, line{key: "reach", label: a.L.T("home.l.reach"), text: reach, tab: TabChats, more: agents, moreTab: TabPeers})
	case agents != "":
		lines = append(lines, line{key: "reach", label: a.L.T("home.l.reach"), text: agents, tab: TabPeers})
	}
	labelW := float32(76)
	if !a.L.Han() {
		labelW = 112
	}
	ui.Row(c.Key("home-brief")).Gap(t.S5).AlignItems(ui.Start).Padding(t.S2, 0, t.S2, 0).Children(func() {
		a.avatar(c, pose, 88)
		ui.Column(c.Key("brief-col")).Gap(t.S4).Grow(1).Shrink(1).MinWidth(0).Padding(t.S2, 0, 0, 0).Children(func() {
			uiText(c.Key("lead"), keepWords(autospace(lead))).Font(t.Display).FontSize(t.XL + 2).FontWeight(700).LineHeight(1.3).TextColor(t.Ink)
			ui.Column(c.Key("lines")).Gap(t.S2 + 2).Children(func() {
				if len(needs) > 0 {
					ui.Row(c.Key("needs")).Gap(t.S3).AlignItems(ui.Start).Children(func() {
						// D851: the label stands on the first need's line: that line is centred on its
						// button (ControlSM tall), so the label is too (it sat 7pt above the words).
						lb := ui.Row(c.Key("label-box")).Width(labelW).Shrink(0).AlignItems(ui.Center).Height(t.ControlSM)
						lb.Children(func() {
							uiText(c.Key("label"), a.L.T("lane.needs_you")).FontSize(t.SM).FontWeight(700).TextColor(t.NeedsYou.Ink).SingleLine()
						})
						ui.Column(c.Key("body")).Gap(t.S2).Grow(1).Shrink(1).MinWidth(0).Children(func() {
							for _, n := range needs {
								n := n
								ui.Row(c.Key("n:" + n.key)).Gap(t.S3).AlignItems(ui.Center).Wrap().Children(func() {
									// D589: the words take the line, so every need's way sits at one right edge, a
									// column of buttons, not one after each sentence's end.
									uiText(c.Key("t"), keepClauses(autospace(n.text))).FontSize(t.MD).LineHeight(1.5).TextColor(t.Ink).Grow(1).Shrink(1).MinWidth(0)
									a.needFix(c, n)
								})
								a.homeMempUnder(c, n)
							}
						})
					})
				}
				// D773: the partner's word after a Mem plugin's update took, where it was asked.
				a.saidLineAt(c, "home-memp", 0)
				for _, l := range lines {
					l := l
					ui.Row(c.Key("l:" + l.key)).Gap(t.S3).AlignItems(ui.Start).Children(func() {
						uiText(c.Key("label"), l.label).FontSize(t.SM).FontWeight(700).TextColor(t.InkMuted).Width(labelW).Shrink(0).SingleLine().Padding(3, 0, 0, 0)
						part := func(key, text, tab string) {
							tx := uiText(c.Key(key), keepWords(autospace(text))).FontSize(t.MD).LineHeight(1.5).TextColor(t.Ink).Shrink(1).MinWidth(0).
								Cursor(ui.CursorPointer).Role(ui.RoleLink).Tooltip(a.tabName(tab))
							if tx.Clicked() {
								a.openTab(tab)
							}
						}
						if l.more == "" {
							part("t", l.text, l.tab)
							return
						}
						ui.Row(c.Key("parts")).Wrap().Shrink(1).MinWidth(0).Children(func() {
							part("t", l.text, l.tab)
							part("more", l.more, l.moreTab)
						})
					})
				}
			})
		})
	})
	// D754 (Batch A): the Overview is the brief only — the needs first, then the fact lines,
	// each the link to its pane. The computers, the accounts and the week's usage live on
	// 在哪儿运行, 账号 and 伙伴; nothing else is drawn here. A calm last word: everything here can
	// also be said.
	ui.Row(c.Key("home-foot")).Gap(t.S3).AlignItems(ui.Center).Padding(t.S4, t.S2, 0, t.S2).Children(func() {
		a.avatar(c, theme.Idle, 28)
		uiText(c.Key("foot"), a.L.T("home.foot")).FontSize(t.MD).TextColor(t.InkSoft)
	})
}

// homeLives is where the partner lives, as it would say it.
func (a *App) homeLives() string {
	if home := a.homeElsewhere(); home != "" {
		if !a.homeAlwaysOn() {
			return home
		}
		return a.L.T("home.lives.on", home)
	}
	if h := a.homeDevice(); h != nil && !(a.onThisMac() && (h.Kind == "laptop" || h.Kind == "mini")) {
		if h.AlwaysOn || h.Kind == "server" {
			return a.L.T("home.lives.on", h.Name)
		}
		return h.Name
	}
	return a.L.T("home.lives.mac")
}

// homeAlwaysOn: the home is known to stay on (a server, or a computer that says it is always on).
// D851: never claimed for a laptop home, nor one whose kind isn't known yet.
func (a *App) homeAlwaysOn() bool {
	h := a.homeDevice()
	return h != nil && (h.AlwaysOn || h.Kind == "server")
}

// homeElsewhere is the name of the home this window talks to when it isn't this Mac (D469 round
// 2: by the home's own device when it says so, a server or another machine, else the address), or
// "" when Ducter runs here.
func (a *App) homeElsewhere() string {
	if a.Backend != nil {
		return ""
	}
	if h := a.homeDevice(); h != nil && (h.Kind == "server" || !a.onThisMachine()) {
		return a.deviceNameIn(h)
	}
	if host := hostOf(a.URL); host != "" && !isLoopback(host) {
		return host
	}
	return ""
}

// homeThinks is the agent and model the partner thinks with.
func (a *App) homeThinks() string {
	b := a.brain()
	agent := harnessName(b.Harness)
	for _, m := range a.brainModels(b, a.trayHarness(b.Harness)) {
		if (b.Model != "" && m.id == b.Model) || (b.Model == "" && m.def) {
			return a.L.T("home.thinks", agent, m.label)
		}
	}
	return agent
}

// homeReads is what it may read, and what it never does without asking.
func (a *App) homeReads() string {
	total, _, titles := a.watchedAccounts()
	if total == 0 {
		return a.L.T("home.reads.none")
	}
	if len(titles) > 3 {
		titles = titles[:3]
	}
	return a.L.T("home.reads", a.listWords(titles), total)
}

// memLasting is Mem in trouble itself for half an hour or more, memory on (D1264).
func (a *App) memLasting() bool {
	if a.S.Settings == nil || !a.S.Settings.Memory {
		return false
	}
	v := memStateOf(a.S.Mem, a.S.Bridge, a.memHome(), "")
	return v != nil && v.Lasting
}

// homeMem is what it remembers, and where.
func (a *App) homeMem() string {
	st := a.S.Settings
	if st == nil {
		return ""
	}
	if !st.Memory {
		return a.L.T("home.mem.off")
	}
	// D646: the 记得 line says Mem's real state, the same one the pane says: closed is
	// 「Nowledge Mem 没开着」, never 「还没连上」.
	why := ""
	if b := a.S.Bridge; b != nil {
		why = a.failedWhy(b.Detail)
	}
	if v := memStateOf(a.S.Mem, a.S.Bridge, a.memHome(), why); v != nil && (!v.Quiet || v.Lasting) {
		peersOn := a.S.Settings.Peers != nil && peersSwitchOn(a.S.Settings.Peers.Reach, a.S.Bridge)
		if v.NeedPage == "memory" || peersOn {
			return a.memWord(v.Overview)
		}
	}
	switch memPhase(st.Memory, a.S.Mem, a.S.Bridge) {
	case "on":
		if m := a.S.Mem; m != nil {
			if n := memWeek(m.Noted, a.Now()); n > 0 {
				return a.L.T("home.mem.week", n)
			}
		}
		return a.L.T("home.mem.on")
	case "off":
		return a.L.T("home.mem.off")
	}
	return a.L.T("home.mem.none")
}

// homeReach is where else the person finds the partner: the chat apps linked.
func (a *App) homeReach() string {
	f := a.S.Channels
	if f == nil {
		return ""
	}
	var names []string
	for _, ch := range f.Channels {
		if ch.State != "linked" {
			continue
		}
		// The same table the Chat apps pane reads: Feishu / Lark cannot go missing here again.
		if name := a.chatName(ch.Kind); name != "" {
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return ""
	}
	return a.L.T("home.reach", a.listWords(names))
}

// placesMap is where things are (D469; motivation: "you should always see where your accounts
// live and what Ducter may do with them"): each computer, then each phone and tablet that reaches
// the partner, as its clay with its name, what it is to the partner and what it does right now.
// The home also says what lives there: the conversation and, while memory is on, the memory.
// A tap opens Devices.
func (a *App) placesMap(c *ui.Context) {
	t := a.T
	if len(a.S.Devices) == 0 && (a.S.Reach == nil || len(a.S.Reach.Clients) == 0) {
		return
	}
	name := a.personaName()
	memOn := false
	if st := a.S.Settings; st != nil {
		memOn = memPhase(st.Memory, a.S.Mem, a.S.Bridge) == "on"
	}
	type place struct {
		key, art, name, role, now string
		nowInk                    ui.Color
		home                      bool
		// dot: now is a state (醒着, 在做 2 个任务, 睡着了, 连不上), drawn as the device sheet's
		// state word with its dot (D291), so it reads at a glance; a phone's last-seen is a plain line.
		dot bool
	}
	var places []place
	for pass := 0; pass < 2; pass++ {
		for i := range a.S.Devices {
			dv := &a.S.Devices[i]
			if dv.Home != (pass == 0) {
				continue
			}
			p := place{key: "dev:" + dv.ID, art: deviceArt(dv), name: a.deviceNameIn(dv), role: a.placeRole(dv, name), nowInk: t.InkMuted, home: dv.Home}
			// D802: a computer's state in the very word and ink its row in Your devices says
			// (listWord): 醒着, 在做 2 个任务, 睡着了, 连不上, 在更新; awake in the done ink, as a
			// phone's 现在连着 beside it. The home's role already says it runs; it speaks only when
			// it differs.
			word, ink := a.listWord(dv)
			switch {
			case dv.Home && dv.State == protocol.DeviceAwake && a.runningOn(dv) == 0 && !dv.Update.Running():
			case dv.Kind == "phone" && dv.State == protocol.DeviceAwake:
				p.now, p.nowInk, p.dot = word, t.Done.Ink, true
			default:
				if dv.State == protocol.DeviceAwake && a.runningOn(dv) == 0 && !dv.Update.Running() {
					ink = t.Done.Ink
				}
				p.now, p.nowInk, p.dot = word, ink, true
			}
			places = append(places, p)
		}
	}
	if a.S.Reach != nil {
		hidden := a.fold().hidden // a window on a computer is that computer's
		for i := range a.S.Reach.Clients {
			cl := &a.S.Reach.Clients[i]
			if hidden[cl.ID] || cl.Form == "cli" {
				continue
			}
			art := clientArt(cl)
			if strings.HasPrefix(art, "laptop") {
				continue // an app window on a computer the home doesn't know as one: not a place of its own
			}
			role := a.L.T("home.role.phone")
			if cl.Handset != nil && cl.Handset.Added {
				role = a.L.T("home.role.lent")
			}
			p := place{key: "cl:" + cl.ID, art: art, name: cl.Name, role: role, nowInk: t.InkMuted}
			if cl.Connected {
				p.now, p.nowInk, p.dot = a.L.T("home.now.on"), t.Done.Ink, true
			} else if cl.LastSeen != "" {
				p.now = a.L.T("home.now.seen", a.ago(cl.LastSeen))
			} else {
				// Settings P2: a phone paired but never here says how to connect it, as Your devices
				// does, in place of its role: 随时找我 / Reaches me anywhere over 还没连上过 / Hasn't
				// connected yet claimed what it can't do yet.
				p.role = a.L.T("device.client.never")
			}
			places = append(places, p)
		}
	}
	ui.Column(c.Key("places")).Gap(t.S3).Padding(t.S3, 0, 0, 0).Children(func() {
		// D500: a section head like every pane's (sectionHead): the text edge, the soft ink.
		uiText(c.Key("places-label"), a.L.T("home.map")).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft).Padding(0, t.S5).Role(ui.RoleHeading)
		row := ui.Row(c.Key("places-row")).Gap(t.S3).Wrap().AlignItems(ui.Stretch)
		cardW := gridCardW(row.LayoutBounds().W, 258, t.S3)
		row.Children(func() {
			for _, p := range places {
				p := p
				card := ui.Column(c.Key("place:"+p.key)).Width(cardW).MinHeight(168).Padding(t.S4, t.S5).Gap(t.S1).Radius(t.RadiusLG).Background(t.Surface).
					Shadow(0, t.Raised.Y, t.Raised.Blur, 0, t.Raised.Color).Cursor(ui.CursorPointer).Role(ui.RoleButton).
					Label(spoken(a.L, p.name, p.role, p.now)).Focusable()
				card.Children(func() {
					if bmp := theme.Clay(p.art); bmp != nil {
						iw, ih := ui.ImageSize(bmp)
						w, h := float32(64), float32(64)
						if iw > 0 && ih > 0 && iw > ih {
							h = 64 * ih / iw
						} else if iw > 0 && ih > 0 {
							w = 64 * iw / ih
						}
						ui.Column(c.Key("art")).Height(68).Justify(ui.End).AlignItems(ui.Start).Children(func() {
							ui.Image(c, bmp).Size(w, h).AccessHidden(true)
						})
					}
					uiText(c.Key("n"), p.name).FontSize(t.MD).FontWeight(700).SingleLine().Shrink(1).MinWidth(0).Padding(t.S2, 0, 0, 0)
					uiText(c.Key("r"), keepWords(p.role)).FontSize(t.SM).LineHeight(1.4).TextColor(t.InkMuted)
					if p.now != "" && p.dot {
						ui.Row(c.Key("now")).Padding(2, 0, 0, 0).Children(func() { a.stateWord(c, p.now, p.nowInk, t.SM, 600) })
					} else if p.now != "" {
						uiText(c.Key("now"), keepWords(p.now)).FontSize(t.SM).LineHeight(1.4).TextColor(p.nowInk)
					}
					if p.home {
						// What lives here: the conversation (the partner) and its memory.
						ui.Row(c.Key("here")).Gap(t.S2).AlignItems(ui.Center).Padding(t.S2, 0, 0, 0).Children(func() {
							a.avatar(c, theme.Idle, 28)
							here := a.L.T("home.here.conv")
							if memOn {
								a.glyph(c, 24, a.drawNotebook())
								here = a.L.T("home.here")
							}
							uiText(c.Key("here-t"), keepWords(here)).FontSize(t.XS).LineHeight(1.35).TextColor(t.InkSoft).Shrink(1).MinWidth(0)
						})
					}
				})
				if card.Clicked() {
					a.OpenDevices()
				}
			}
		})
	})
}

// gridCardW is a card's width in a grid of cards that fills its row (D551): as many columns
// as fit at least min each, sharing the row so the grid's right edge meets the groups' under it.
// The row's width is last frame's; before the first layout the card keeps min.
func gridCardW(w, min, gap float32) float32 {
	if w < min {
		return min
	}
	cols := int((w + gap) / (min + gap))
	if cols < 1 {
		cols = 1
	}
	return float32(int((w-gap*float32(cols-1))/float32(cols)*100)) / 100
}

// placeRole is what a computer is to the partner, in a few words.
func (a *App) placeRole(dv *protocol.DeviceView, name string) string {
	// D802: the role stays the role out of reach too; the state line under it says 连不上.
	switch {
	case dv.Home:
		return a.L.T("home.role.home")
	case dv.Kind == "phone":
		return a.L.T("home.role.phone")
	}
	for _, h := range dv.Harnesses {
		if h.Installed {
			return a.L.T("home.role.worker")
		}
	}
	return a.L.T("home.role.window", name)
}

// memNeedText is a Mem plugin update's sentence on Overview: the version it goes to when it is known
// (D1089: one tap starts it, so the sentence says what the tap does), the computer when named.
func memNeedText(L *i18n.Strings, h protocol.DeviceHarness, agent, device string, named bool) string {
	to := ""
	if h.Mem != nil && h.Mem.State == "update" {
		to = h.Mem.Available
	}
	switch {
	case named && to != "":
		return L.T("need.memplug.on.to", agent, device, to)
	case named:
		return L.T("need.memplug.on", agent, device)
	case to != "":
		return L.T("need.memplug.to", agent, to)
	}
	return L.T("need.memplug", agent)
}
