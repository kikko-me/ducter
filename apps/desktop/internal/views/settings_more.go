package views

import (
	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D307: the Settings rows the last lanes left on their own surfaces, the
// same as the web's (apps/web/src/settings-more.tsx): a pasted key (D298)
// in Settings › Partner and on the home's card in Devices; 额度用完的时候 /
// When a limit runs out (D297), also on a task's limit card; and what the
// person's own AI agents keep: the first words' looking (D298) and the
// agents Past tasks doesn't show (D299), each with its way back.

// deviceKeyRow is the same row on the home's card in Devices, under its AI
// agents: closed, one quiet line and its button; open, the card.
func (a *App) deviceKeyRow(c *ui.Context) {
	t := a.T
	k := &a.kp
	// A flat row under the tray, never a card in the card (D273).
	ui.Column(c.Key("dev-apikey")).Gap(t.S3).Margin(t.S3, 0, 0, 0).Padding(t.S2, t.S2).Children(func() {
		if !k.setOpen["devices"] {
			// D398: with an AI already signed in, the why can wait: the row is its title alone.
			signed := false
			if home := a.homeDevice(); home != nil {
				for _, h := range home.Harnesses {
					signed = signed || (h.Installed && h.LoggedIn)
				}
			}
			ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
				ui.Column(c).Grow(1).MinWidth(0).Gap(2).Children(func() {
					if signed {
						uiText(c, a.L.T("key.paste.instead")).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
						return
					}
					uiText(c, a.L.T("key.paste.instead")).FontSize(t.MD).FontWeight(700)
					uiText(c, a.L.T("key.paste.instead.note")).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
				})
				if a.button(c, a.L.T("key.paste.check.open"), btnSecondary, t.ControlSM, t.Surface) {
					a.openKeyRow("devices")
				}
			})
			return
		}
		a.keyRowOpen(c, "devices", t.Surface)
	})
}

func (a *App) openKeyRow(where string) {
	k := &a.kp
	if k.setOpen == nil {
		k.setOpen = map[string]bool{}
	}
	k.setOpen[where] = true
}

// keyRowOpen is an open key row: its title, the card without its own
// title (keyCardIn), and 收起 / Hide.
func (a *App) keyRowOpen(c *ui.Context, where string, on ui.Color) {
	t := a.T
	k := &a.kp
	title := a.L.T("key.settings.row")
	if where == "devices" {
		title = a.L.T("key.paste.instead")
	}
	uiText(c, title).FontSize(t.MD).FontWeight(700)
	a.keyCardIn(c, func(key string) {
		a.sendKey(key)
		k.from = where
	}, where)
	ui.Row(c).Justify(ui.End).Children(func() {
		if a.button(c, a.L.T("key.paste.back"), btnText, t.ControlSM, on) {
			k.setOpen[where] = false
		}
	})
}

// handoffRows is 额度用完的时候 / When a limit runs out (Batch B, inside 更多's
// own OpenRow): D297's choice, the same setting as the switch under a task's
// limit card. With one agent that does tasks, its line says what happens then (D322).
func (a *App) handoffRows(c *ui.Context, st *protocol.Settings) {
	if v, ch := a.toggleRow(c, "handoff", a.L.T("handoff.row"), a.L.T("handoff.help"), st.LimitHandoff); ch {
		st.LimitHandoff = v
		a.SetSettings(protocol.SettingsPatch{LimitHandoff: &v})
		if v {
			a.say("handoff", a.L.T("said.handoff.on"))
		} else {
			a.say("handoff", a.L.T("said.handoff.off"))
		}
	}
	a.saidLine(c, "handoff")
}

// colleaguesShown is whether the two colleague switches (D846, D850) are
// drawn (Settings pass 9, D857's leftover): they are about an Auto that
// colleagues hand work to, so they show once one has an inbox here (a Keep
// with an address, or an older home's helper), or while either is on (so it
// can be turned off). The web's colleaguesShown.
func (a *App) colleaguesShown() bool {
	if st := a.S.Settings; st != nil {
		if p := st.Peers; p != nil && p.KnowledgeAsks != nil && *p.KnowledgeAsks {
			return true
		}
	}
	oh := a.S.OnHand
	if oh == nil {
		return false
	}
	for _, k := range oh.Keeps {
		if k.Address != nil {
			return true
		}
	}
	return len(oh.Helpers) > 0
}

// nightAsksRow is 夜里可以替你问同事的伙伴 / At night, ask colleagues' partners for
// you (D846, peers.knowledgeAsks): the person's tasks may ask teammates'
// partners questions at night without a tap; asking them to act still waits.
func (a *App) nightAsksRow(c *ui.Context, st *protocol.Settings) {
	on := st.Peers != nil && st.Peers.KnowledgeAsks != nil && *st.Peers.KnowledgeAsks
	if v, ch := a.toggleRow(c, "more-nightasks", a.L.T("nightasks.row"), a.L.T("nightasks.help"), on); ch {
		next := protocol.Peers{Reach: "own"}
		if st.Peers != nil {
			next = *st.Peers
		}
		next.KnowledgeAsks = &v
		st.Peers = &next
		a.SetSettings(protocol.SettingsPatch{Peers: &next})
		if v {
			a.say("nightasks", a.L.T("said.nightasks.on"))
		} else {
			a.say("nightasks", a.L.T("said.nightasks.off"))
		}
	}
	a.saidLine(c, "nightasks")
}

// recordsRows is 你的 AI agent 留下的记录 / What your AI agents keep (Batch B,
// inside 更多's own OpenRow): the first words' looking (别再看了's switch, D298)
// and, for each agent Past tasks doesn't show (D299), 再显示 / Show again.
func (a *App) recordsRows(c *ui.Context) {
	t := a.T
	f := a.S.First
	if f == nil {
		return
	}
	looks := f.Looking()
	// D424: the row is its title and switch; what it reads and forgets stays one tap away.
	v, ch := looks, false
	a.explainedRow(c, "records", a.L.T("records.look"), "", a.L.T("records.look.help", a.homeComputer()), func() {
		ch = a.switchControl(c, "records", a.L.T("records.look"), &v)
	})
	if ch {
		f.SetLooking(v)
		a.send(protocol.LocalAgents{T: "local_agents", On: v})
		if v {
			a.say("records", a.L.T("said.records.on"))
		} else {
			a.say("records", a.sentences(a.L.T("said.records.off"), a.backupForgot())) // D1212
		}
	}
	if !looks {
		a.saidLine(c, "records")
		return // off is off everywhere: nothing below it applies
	}
	for _, agent := range f.OutsideHidden {
		name := agentName(agent)
		a.row(c, "hidden:"+agent, a.L.T("records.hidden", name), "", func() {
			if a.buttonFor(c, a.L.T("records.show"), name, btnSecondary, t.ControlSM, t.Surface) {
				a.send(protocol.OutsideHide{T: "outside_hide", Agent: agent, Hidden: false})
				a.say("records", a.L.T("said.records.shown", name))
				f.OutsideHidden = without(f.OutsideHidden, agent)
			}
		})
	}
	// D327: each folder left out, with its way back.
	for _, p := range f.OutsideFolders {
		p := p
		a.row(c, "folder:"+p, a.L.T("records.folder"), p, func() {
			if a.buttonFor(c, a.L.T("records.show"), p, btnSecondary, t.ControlSM, t.Surface) {
				a.send(protocol.OutsideFolder{T: "outside_folder", Path: p, Hidden: false})
				a.say("records", a.L.T("said.records.folder", p))
				f.OutsideFolders = without(f.OutsideFolders, p)
			}
		})
	}
	a.saidLine(c, "records")
}
