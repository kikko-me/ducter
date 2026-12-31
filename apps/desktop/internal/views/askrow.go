package views

// D1154: 待你处理 has one shape, a row. A question stands on it as its sentence, with the answer beside
// it where the answer can be given blind to nothing: the recommended choice, when it can be undone and
// the ask is nothing but its question. Everything else is read first, so the row offers only 打开看看.

import (
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// plainAsk: the card is its question and Go, with nothing of its own to read or choose. Every field
// that makes a card something else (it sends, pays, fills, lets something in, has a third choice or
// a picture) is named here; askrow_test.go fails on a new one that is not.
func plainAsk(d *store.DecisionState) bool {
	return genericAsk(d) && !d.Offer && d.Record == "" && d.Retries == "" && d.RoutineID == "" && d.FindID == "" && len(d.Media) == 0 &&
		d.Keep == nil && d.Budget == nil && d.Handset == nil && d.Computer == nil && d.DeviceSignIn == nil && d.Where == nil &&
		d.Closing == nil && d.MemPlugin == nil && d.PartnerDraft == nil && d.MoveIn == nil && d.Draft == nil && d.Asker == nil &&
		d.Trust == nil && d.Saying == nil && d.Sender == nil && d.Write == nil && d.Always == nil && d.Call == nil && d.Cal == nil &&
		d.Src == nil && d.Loop == nil && d.Handover == nil && d.Setting == nil && d.Finish == nil && d.Deploys == nil && d.Look == nil && d.Untrusted == nil && d.Wrote == "" && d.HandFrom == nil && d.Stalled == nil &&
		len(d.ForApp)+len(d.Bring)+len(d.SignInWhere)+len(d.Anywhere)+len(d.Auto)+len(d.Stop)+len(d.RulePR) == 0
}

// answersInRow: the ask's recommended choice is the row's own button. It goes by the card's fields
// alone: the home recommends Go (DefaultOption) only where that Go deletes nothing and reaches nobody
// (core's silent-go.ts), so no words are read here.
func (a *App) answersInRow(d *store.DecisionState) bool {
	return store.OpenAsk(d, time.Now()) && d.DefaultOption == "go" && d.Reversible && plainAsk(d) &&
		a.askGo(d) != "" && a.standInReady(d.DecisionID) == nil
}

// askGo is the choice in its own words: the card's Go; where those are too long for the card's button,
// the words themselves cut at a word; "" for a sentence, which no button holds (D127).
func (a *App) askGo(d *store.DecisionState) string {
	label := strings.TrimSpace(d.GoLabel)
	words := a.goLabel(d)
	if label == "" || words != a.L.T("decision.go") {
		return words
	}
	if strings.ContainsAny(label, "。，；：！？,;:!?") || strings.HasSuffix(label, ".") {
		return ""
	}
	room := 28 // shortVerb's own measure: 28 letters, or half as many Chinese characters
	if strings.ContainsFunc(label, isHan) {
		room = 14
	}
	return clipQuote(label, room)
}

// askDo is what a row that asks offers, and its buttons' words (the quiet one first, the one to press
// on the times' edge). d nil: a question this Mac holds no card for. open goes where it is read.
func (a *App) askDo(c *ui.Context, d *store.DecisionState, about string, acted *bool, open func()) (do func(), labels []string) {
	t := a.T
	if d != nil && a.replyOpen[d.DecisionID] && a.answersInRow(d) {
		return nil, nil // the reply under the row has its own two
	}
	if d == nil || !a.answersInRow(d) {
		label := a.L.T("needs.keep.open")
		return func() {
			if a.buttonFor(c, label, about, btnSecondary, t.ControlSM, t.Surface) {
				*acted = true
				open()
			}
		}, []string{label}
	}
	reply, yes := a.L.T("decision.reply"), a.askGo(d)
	return func() {
		row := ui.Row(c.Key("ask:" + d.DecisionID)).Gap(t.S1).AlignItems(ui.Center).Shrink(0)
		a.askStandsAt(row, d, t.RadiusSM)
		row.Children(func() {
			if a.buttonFor(c, reply, about, btnText, t.ControlSM, t.Surface) {
				*acted = true
				if a.answers(d.DecisionID) {
					a.replyOpen[d.DecisionID] = true
				}
			}
			if a.buttonFor(c, yes, about, btnSecondary, t.ControlSM, t.Surface) {
				*acted = true
				a.Decide(d.DecisionID, "go", "")
			}
		})
	}, []string{reply, yes}
}

// askReply is the reply's field under the row, once 回复… is pressed. A click in it is the field's,
// never the row's.
func (a *App) askReply(c *ui.Context, d *store.DecisionState, about string, acted *bool) {
	if d == nil || !a.replyOpen[d.DecisionID] || !a.answersInRow(d) {
		return
	}
	box := ui.Column(c.Key("reply")).Padding(a.T.S2, 0, 0, 0).Cursor(ui.CursorDefault)
	if box.Hovered() || box.FocusWithin() {
		*acted = true
	}
	box.Children(func() { a.replyField(c, d, about, a.T.ControlSM, a.T.Surface) })
}

// looseAsk is a row of 待你处理 that belongs to no task: the partner's own question, another partner's,
// an Auto's.
type looseAsk struct {
	key, door             string // its key, and the door that finds it (D535)
	title, sentence, time string
	tip                   string
	dec                   *store.DecisionState                                // its question, when this Mac holds it
	do                    func(c *ui.Context, acted *bool) (func(), []string) // instead of the ask's own
	open                  func()
}

// openAsk goes to where a question of no task is read whole: its card in the conversation, else the
// card itself, unfolded where the row stands.
func (a *App) openAsk(d *store.DecisionState) {
	if d.Draft != nil && d.FindID != "" { // D403: the written reply is in its find's card
		a.draftJump = d.FindID
		a.Route = RouteConversation
		a.markRead()
		return
	}
	if a.inConversation(d.Seq) {
		a.seePlan(d)
		return
	}
	a.oh.askOpen = d.DecisionID
}

// looseAsks are those rows, in the count's order.
func (a *App) looseAsks(pds []*store.DecisionState, others []protocol.PartnerAsk, rest []needItem) []looseAsk {
	var out []looseAsk
	for _, d := range pds {
		if a.oh.askOpen == d.DecisionID {
			continue // its card stands whole
		}
		title := a.S.PersonaName
		switch {
		case d.Keep != nil && d.Keep.Title != "":
			title = d.Keep.Title
		case d.Asker != nil:
			title = capPeer(a.L.T("peer.asks", a.peerWho(d.Asker.Agent)))
		default:
			if k := a.keepSheetOf(d.RoutineID); k != nil {
				title = k.Title
			}
		}
		out = append(out, looseAsk{key: "pd:" + d.DecisionID, door: "d:" + d.DecisionID, title: title, sentence: a.questionOf(d),
			time: a.agoLong(d.AskedAt), dec: d, open: func() { a.openAsk(d) }})
	}
	for _, x := range others {
		p := a.partnerByID(x.Persona)
		if p == nil {
			continue
		}
		out = append(out, looseAsk{key: "oask:" + x.DecisionID, door: "a:" + x.DecisionID, title: a.L.T("partners.asks.from", p.Name),
			sentence: x.Question, time: a.agoLong(x.At), open: func() { a.SwitchPartner(x.Persona) }})
	}
	for _, it := range rest {
		out = append(out, a.looseItem(it))
	}
	return out
}

// looseItem is an item with no card of its own here: what an Auto asks, or one Ducter paused; else a
// question answered where it was asked.
func (a *App) looseItem(it needItem) looseAsk {
	x := looseAsk{key: "ni:" + it.key(), door: it.key(), sentence: firstNonEmpty(it.line, a.L.T("needs.ask.generic"))}
	if k := a.keepSheetOf(firstNonEmpty(it.keep, it.keepOf)); k != nil {
		x.title, x.open = k.Title, func() { a.openKeep(k.ID) }
		if k.Life == "paused" && it.need == "routine" {
			why := firstNonEmpty(it.line, k.PausedWhy)
			x.sentence, x.tip = a.L.T("needs.keep.paused"), why
			x.do = func(c *ui.Context, acted *bool) (func(), []string) {
				look, resume := a.L.T("needs.keep.look"), a.L.T("keep.resume")
				return func() {
					if a.buttonFor(c, look, k.Title, btnText, a.T.ControlSM, a.T.Surface) {
						*acted = true
						a.openKeep(k.ID)
					}
					if a.actKeepButton(c, "keep:"+k.ID+":resume", resume, a.L.T("keep.act.resuming"), k.Title, btnSecondary, a.T.ControlSM, a.T.Surface, k.ID, "resume", "") {
						*acted = true
					}
				}, []string{look, resume}
			}
		}
		return x
	}
	x.title = a.S.PersonaName
	if p := a.partnerByID(it.partner); p != nil {
		x.title = p.Name
	}
	x.open = func() {
		if it.partner != "" && it.partner != a.shownPartnerID() && a.partnerByID(it.partner) != nil {
			a.SwitchPartner(it.partner)
		}
		a.Route = RouteConversation
	}
	return x
}

// looseRow draws one on the overview's own grid (taskCard).
func (a *App) looseRow(c *ui.Context, x looseAsk, w float32) {
	t := a.T
	row := ui.Row(c).Width(w).Gap(rowGap).Padding(t.S3, rowPad, t.S3, rowPad).AlignItems(ui.Start).
		Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(spoken(a.L, x.title, x.sentence)).Focusable()
	if tip := firstNonEmpty(x.tip, x.sentence); tip != "" {
		row.Tooltip(tip)
	}
	if !a.oh.rowFirst {
		row.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft)
	}
	a.rowHover(c, row, groundLedge(&t.NeedsYou).in(t.S3, rowPad), false)
	a.doorRow(c, row, x.door)
	acted := false
	var do func()
	if x.do != nil {
		do, _ = x.do(c, &acted)
	} else {
		do, _ = a.askDo(c, x.dec, x.title, &acted, x.open)
	}
	row.Children(func() {
		ui.Box(c.Key("markline")).Size(markCol, t.MD*1.4).AlignItems(ui.Center).Justify(ui.Center).Shrink(0).Children(func() { a.rowMark(c, signNeeds, nil) })
		ui.Column(c.Key("tx")).Gap(3).Grow(1).Shrink(1).MinWidth(0).Children(func() {
			ui.Row(c.Key("l1")).Gap(t.S3).AlignItems(ui.Center).MinWidth(0).Children(func() {
				uiText(c.Key("title"), keepWords(autospace(x.title))).FontSize(t.MD).FontWeight(600).LineHeight(1.4).TextColor(t.Ink).SingleLine().Shrink(1).MinWidth(0)
				ui.Spacer(c)
				if x.time != "" {
					uiText(c.Key("when"), x.time).FontSize(t.XS).TextColor(t.NeedsYou.Ink).FontFeatures("tnum").SingleLine().Shrink(0)
				}
			})
			ui.Row(c.Key("l2")).Gap(t.S3).AlignItems(ui.Start).MinWidth(0).Children(func() {
				ui.Row(c.Key("say")).AlignItems(ui.Center).MinHeight(prChipH).Grow(1).Shrink(1).MinWidth(0).Children(func() {
					uiText(c.Key("q"), keepWords(autospace(x.sentence))).FontSize(t.SM).LineHeight(1.45).TextColor(t.NeedsYou.Ink).MaxLines(2)
				})
				if do != nil {
					ui.Row(c.Key("acts")).Gap(t.S1).AlignItems(ui.Center).Justify(ui.End).Shrink(0).Children(do)
				}
			})
			a.askReply(c, x.dec, x.title, &acted)
		})
	})
	if row.Clicked() && !acted {
		x.open()
	}
}

// needsRows is 待你处理 in one sheet: what belongs to no task, then the tasks. A question opened here
// because the conversation no longer holds it stands whole above them.
func (a *App) needsRows(c *ui.Context, pds []*store.DecisionState, others []protocol.PartnerAsk, rest []needItem, tasks []*store.Task) {
	for _, d := range pds {
		if a.oh.askOpen == d.DecisionID {
			a.partnerDecisionCard(c.Key("pd:"+d.DecisionID), d)
		}
	}
	a.rowSheet(c, a.looseAsks(pds, others, rest), tasks)
}
