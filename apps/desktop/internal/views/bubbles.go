package views

import (
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/markdown"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// The conversation as a messaging app (D129). Two voices in bubbles: the
// partner's in a soft surface on the left, the user's in the accent on the
// right, one body size, at most about 38em wide. A run of messages from one
// voice stacks: 4 points apart, the tail side's top corner tucked in. A
// decision is the partner's question in its bubble and one compact tray
// under it (Reply… · Hold · Go, the Go button named by the action), with
// the default as a small grey line; an answered one is the person's turn (D1167).

// bubbleJoin is set for the row being drawn when its first bubble follows a
// bubble of the same voice; the first bubble takes it.
func (a *App) takeJoin() bool {
	j := a.join
	a.join = false
	return j
}

// partnerBubble is the partner's words in its bubble.
func (a *App) partnerBubble(c *ui.Context, join bool, body func()) {
	t := a.T
	r := t.BubbleRadius
	tl := r[1]
	if join {
		tl = t.BubbleJoin
	}
	// D236: what replying to this bubble names, if it can be replied to.
	rt := a.takeReply()
	tab := a.rp.tab
	a.rp.tab = nil
	// D256: the pebble rests on the bubble's bottom line, right of it.
	row := ui.Row(c).Gap(a.pebbleGap()).AlignItems(ui.End)
	hov := rt != nil && row.Hovered()
	row.Children(func() {
		// Mirrors the user's corners: the tail is the bottom-left one.
		b := ui.Column(c).TextColor(t.OnPartnerBubble).Padding(t.S2+2, t.S4-2).
			Radius(tl, r[0], r[3], r[2]).MaxWidth(t.BubbleMeasure).MaxWidthPercent(84).MinWidth(0).Gap(t.S2).TransformOrigin(0, 0.5)
		b.Background(a.found(c, b, rt, t.PartnerBubble, t.Reply.FoundPartner, 0.02))
		if tab == nil {
			b.Children(body)
		} else {
			// D236: the user's reply this answers, pressed into the bubble's
			// top as on the user's side; the words keep the bubble's inset.
			b.Padding(imprintInset, imprintInset, t.S2+2, imprintInset).Gap(imprintInset).MinWidth(224).Children(func() {
				a.imprint(c, "answer", tab, tab.quote, false, onPartner, false, "")
				ui.Column(c).Padding(0, t.S4-2-imprintInset).Gap(t.S2).MinWidth(0).Children(body)
			})
		}
		a.hoverReply(c, rt, hov, 1)
		a.hoverCopy(c, rt, hov, 1) // D492: 拷贝 / Copy, the whole message
		a.hoverRead(c, rt, hov)    // D305: 朗读 / Read aloud beside it
		ui.Spacer(c)
	})
}

// partnerWords is a plain sentence of the partner's in its bubble.
func (a *App) partnerWords(c *ui.Context, text string) {
	t := a.T
	rt := a.rp.next
	a.partnerBubble(c, a.takeJoin(), func() {
		w := uiText(c, autospace(text)).Selectable().CopyData(autospaceCopy).FontSize(t.PartnerSize).LineHeight(leadingFor(text, 1.5)).TextColor(t.OnPartnerBubble)
		a.replyMenu(c, w, rt, text)
	})
}

// partnerSays is what the partner says of itself as it writes it: Markdown, as its answers are.
func (a *App) partnerSays(c *ui.Context, text string) {
	rt := a.rp.next
	a.partnerBubble(c, a.takeJoin(), func() {
		box := ui.Column(c).Selectable().CopyData(autospaceCopy).SelectionColor(a.T.Highlight).MinWidth(0)
		a.replyMenu(c, box, rt, text)
		box.Children(func() { markdown.View(c, mdBreaks(mdSpace(text)), a.mdTalk(text)) })
	})
}

// underBubble holds what sits under a partner bubble (the quiet row, a
// status line), set in to the bubble's text.
func (a *App) underBubble(c *ui.Context, body func()) {
	t := a.T
	ui.Column(c).Gap(t.S1).Padding(0, 0, 0, t.S4-2).MaxWidth(t.BubbleMeasure).Children(body)
}

// bare says whether a row ends on a bubble with nothing under it, so the
// next one of the same voice may stack on it.
func (a *App) bare(r row) bool {
	if r.pending != nil {
		return true
	}
	e := r.entry
	switch {
	case e == nil:
		return false
	case e.User != nil:
		return len(a.cardsUnder(e)) == 0 // D1266: its card stands between
	case e.AI != nil:
		return e.AI.Cal == nil && len(e.AI.UI) == 0 && len(e.AI.Media) == 0 && len(a.replyTasks(e)) == 0 && len(a.notedFor(e)) == 0 && len(a.setLinesFor(e)) == 0 && a.S.RecalledFor(e.Event.Seq) == nil
	case e.Job != nil:
		st := e.Job.Status
		if len(a.notedFor(e)) > 0 || len(a.setLinesFor(e)) > 0 || e.Job.Ack == nil {
			return false
		}
		if st == nil {
			return true
		}
		task := a.S.Task(st.TaskID)
		if task == nil || task.Title() == "" {
			return false // its status line shows under it
		}
		return a.chipOwner[task.ID] != e.FirstSeq
	}
	return false
}

// stacks says whether cur's first bubble stacks on prev's last one.
func (a *App) stacks(prev, cur row) bool {
	isUser := func(r row) bool { return r.pending != nil || (r.entry != nil && r.entry.User != nil) }
	if isUser(prev) != isUser(cur) || !a.bare(prev) {
		return false
	}
	if isUser(cur) {
		// D1209: written somewhere else (a chat app, or back here): a run of its own.
		var from, to *protocol.UserMsg
		if prev.entry != nil {
			from = prev.entry.User
		}
		if cur.entry != nil {
			to = cur.entry.User
		}
		return samePlace(from, to)
	}
	e := cur.entry
	return e != nil && (e.AI != nil || (e.Job != nil && e.Job.Ack != nil))
}

// relayWait is how long a task's question waits for the partner's own
// words before its own wording stands in (D129; measured 3–10 s).
var relayWait = 60 * time.Second

// relayDueIn is how long until a task's question may show in the task's
// own words: while the partner is putting it into its own, its waiting
// presence holds the place. Zero once late or offline.
func (a *App) relayDueIn(d *store.DecisionState) time.Duration {
	// D587: a direct done's ask is never relayed: its own words show at once.
	// research/244 rule 5: a question of three or more points is the card's own, never relayed.
	if d.TaskID == "" || d.Said != "" || d.Direct || protocol.AskPoints(d.Question) >= 3 || a.Status != client.Connected {
		return 0
	}
	at := store.ParseTime(d.AskedAt)
	if at.IsZero() {
		return 0
	}
	return max(0, relayWait-a.Now().Sub(at))
}

// homeWords is what an ask closed by something other than the person's own answer says: a default
// that went, Ducter's word for them, what happened by itself. "" when they answered it.
func (a *App) homeWords(d *store.DecisionState) string {
	if d.Call != nil && d.Call.Kind == "question" {
		return a.callAnswered(d) // D189: a question from the line, answered
	}
	if d.Call != nil && d.Call.Kind == "sheet" && (d.Pending == "go" || (d.Resolved != nil && d.Resolved.Option == "go")) {
		return a.L.T("call.sheet.went") // D215: they called it themselves
	}
	if d.Call != nil && ((d.Resolved != nil && d.Resolved.Now) || (d.Resolved == nil && d.Pending == "go" && a.ph().now[d.DecisionID])) {
		return a.L.T("call.now.done") // D208: Call now
	}
	if d.Resolved != nil && d.Resolved.SignedIn && d.DeviceSignIn != nil {
		return a.L.T("dsi.done", d.DeviceSignIn.Service) // D599: seen through by itself
	}
	if d.Resolved != nil && d.Resolved.Settled && d.MemPlugin != nil {
		return a.L.T("memp.card.done") // D375: D169's offer closed by itself once the plugin was in
	}
	if d.Resolved != nil && d.Resolved.Posted {
		return a.L.T("standing.settled") // D413: the drafts went under what the person said
	}
	if d.Elsewhere {
		return a.L.T("decision.resolved.elsewhere") // D481: closed while this window missed how; the home's word follows
	}
	if d.Resolved != nil && d.Resolved.By == "ended" {
		return a.L.T("decision.resolved.ended") // D481: closed by what happened
	}
	if d.Form != nil && ((d.Resolved != nil && d.Resolved.Form != nil) || (d.Resolved == nil && d.Pending == "reply" && a.formSent[d.DecisionID] != nil)) {
		return a.L.T("form.sent") // D1077: its values stand above as fields
	}
	text, by := "", ""
	if d.Resolved != nil {
		text, by = d.Resolved.Text, d.Resolved.By
	}
	switch {
	case by == "default":
		return a.L.T("decision.resolved.default")
	case by == "said" && d.Handset != nil: // D1189: their own words lent the phone
		name := a.handsetName(d.Handset.Device)
		if name == "phone" && d.Handset.Name != "" {
			name = phoneShort(d.Handset.Name)
		}
		return a.L.T("handset.ask.said", name)
	case by == "said": // D499: Ducter said Go for them, under what they said
		return a.L.T("decision.resolved.said")
	case by == "standin": // D965: answered as they said (taken back: theirs again)
		if a.S.TakenBack(d.DecisionID) {
			return a.L.T("standin.back")
		}
		if d.Resolved != nil && d.Resolved.Standin != nil && d.Resolved.Standin.Default != nil {
			return a.L.T("standin.default.went", text) // D967 phase 2
		}
		return a.L.T("standin.resolved.by", firstNonEmpty(a.S.PersonaName, "Ducter"), text) // D967: who answered
	}
	return ""
}

// answeredWords says how an ask was answered, in the user's own words:
// "你说：好，rebase" / "You said: Rebase"; a default that applied says so. For a place that says it in
// one line (Tasks, an opened task, a sheet); the conversation shows the turn itself (saidTurn).
func (a *App) answeredWords(d *store.DecisionState) string {
	if w := a.homeWords(d); w != "" {
		return w
	}
	opt, text := d.Pending, ""
	if d.Resolved != nil {
		opt, text = d.Resolved.Option, d.Resolved.Text
	}
	answer := a.goLabel(d)
	if opt == "reply" {
		answer = text
	} else if opt == "hold" {
		answer = a.L.T("decision.hold")
		if (d.Stalled != nil || d.Keep != nil || d.Write != nil && d.Write.More != nil) && d.HoldLabel != "" {
			answer = d.HoldLabel // D1164: 先停着 / Leave it stopped, never 先不用
		}
	}
	switch {
	case opt == "go" && d.Resolved != nil && d.Resolved.Always: // D601: Go, and Always do this
		return a.L.T("always.resolved", a.goLabel(d))
	case opt == "reply":
		return a.L.T("decision.resolved.reply", text)
	case opt == "hold" && d.Where != nil:
		return a.L.T("where.ask.waited", d.Where.Device)
	case opt == "hold" && d.Stalled != nil:
		return a.L.T("decision.resolved.reply", answer)
	case opt == "hold":
		return a.L.T("decision.resolved.hold")
	}
	if d.AfterGo != "" { // D950: what the person's own Go also did (an Auto file's yes, recorded for the gate)
		return a.L.T("decision.resolved.also", a.L.T("decision.resolved.go", a.goLabel(d)), d.AfterGo)
	}
	return a.L.T("decision.resolved.go", a.goLabel(d))
}

// decisionTray is an open ask's one compact card under its words (D129;
// D482: one grammar): the action first, named by what it does; 先不用 · 回复… ·
// 晚点再问我 as quiet text after it; the default once, inside the card, with
// Details when a task asks; Reply… opens its field in place of the row.
func (a *App) decisionTray(c *ui.Context, d *store.DecisionState, task *store.Task, key string, details bool, f askFold) {
	t := a.T
	about := a.decisionAbout(d)
	ui.Column(c.Key("tray:" + d.DecisionID)).Gap(t.S2).MaxWidth(t.BubbleMeasure).MaxWidthPercent(84).Children(func() {
		// D382: put off: when it asks again, and Decide now, in place of the tray.
		if a.laterAway(c, d, t.Bg) {
			return
		}
		a.laterBack(c, d)
		card := ui.Column(c).Gap(t.S2).Padding(t.S2, t.S2, t.S2+2, t.S2).Radius(t.RadiusMD).Background(t.Surface).
			Border(1, t.Line).Shadow(0, t.Raised.Y-1, 0, 0, t.Raised.Color)
		if a.askCard(c, card, d, t.RadiusMD) {
			defer a.askSettle(c, card) // D1276
		}
		if a.autoAskLead(d) != "" {
			card.Padding(t.S2, t.S4, t.S2+2, a.askInset())
		}
		card.Children(func() {
			var foot func()
			if details {
				// #379: a Keep's own ask has no task: its Details are about the Keep.
				detAbout := about
				if task != nil {
					detAbout = task.Title()
				}
				foot = func() { a.detailsToggle(c, key, detAbout) }
			}
			if a.autoAskLead(d) != "" {
				ui.Column(c.Key("chg")).Padding(t.S1, 0, t.S2, 0).Children(func() { a.autoAskBox(c, d) }) // D1221
			}
			a.askRestRow(c, d, f, "conv", t.InkSoft)
			a.decideRow(c, d, about, t.ControlSM, t.Surface, nil, func() {
				if d.Cal == nil {
					a.defaultUnder(c, d, t.InkMuted, t.XS+1, foot)
				}
			})
		})
	})
}
