package views

// D309: 伙伴们 / Your partners (design/personas.md), the same as the web's
// (apps/web/src/partners.tsx). With one partner nothing here shows. D497:
// with more, each partner is the clay figure in its own clay (theme.LookClay),
// D513: the others are in the list of partners at the conversation's left
// (partners_list.go), and a click on one (or ⌥⌘1–⌥⌘8) shows its conversation. Settings
// › 伙伴 lists them, changes a look and adds one (a name, what it looks
// after and a colour). D486: what each looks after shows under its name, a
// partner's name and that line change in place, and another partner is
// removed in two clicks (its conversation stays).

import (
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// partnersUI is the add form's own state.
type partnersUI struct {
	adding  bool
	name    string
	about   string
	talks   string // D967: 谁在跟它说话 in the add form ("other", or "" for 我自己)
	look    string
	focused bool
	cid     string
	// D565: the figure being met, whether the person chose a colour
	// themselves (then a figure no longer brings its own), and when the
	// chosen one last hopped; and the one made here a moment ago, walking
	// into its conversation.
	figure  string
	ownLook bool
	hopAt   time.Time
	meetID  string
	meetAt  time.Time
	// D808: a drawn partner's Add it tapped here, waiting for the home to list it.
	drawnName string
	drawnAt   time.Time
	// D486: the row being changed (its name and line), or asked about removing.
	editing   string
	editName  string
	editAbout string
	removing  string
	// D956 (#588): the open row's figures and colours, shown behind 换个样子 / Change look.
	looking bool
}

// manyPartners: more than one partner, so the bar shows whose this is.
func (a *App) manyPartners() bool { return len(a.S.Partners) > 1 }

// shownPartnerID is the partner this window shows.
func (a *App) shownPartnerID() string {
	if a.S.Persona != "" {
		return a.S.Persona
	}
	if p := a.Local.Partner(); p != "" {
		return p
	}
	return protocol.DefaultPartner
}

// shownLook is the shown partner's wear (D568: speakerFor's; with one
// partner too, since it may have been given its own figure).
func (a *App) shownLook() string { return a.speakerFor(speakShown).Wear }

// wearOf is how a partner's figure is drawn (D565): its figure in its
// clay, the token theme's art functions take (theme.Wear).
func (a *App) wearOf(p *protocol.PartnerInfo) string {
	if p == nil {
		return ""
	}
	return theme.Wear(p.Look, p.Figure)
}

// shownPartner is the shown partner as the partners frame says it (nil with one).
func (a *App) shownPartner() *protocol.PartnerInfo {
	if !a.manyPartners() {
		return nil
	}
	id := a.shownPartnerID()
	for i := range a.S.Partners {
		if a.S.Partners[i].ID == id {
			return &a.S.Partners[i]
		}
	}
	return nil
}

// ChatLabel (D516) is the name the shown partner leads with in a chat app
// the Mac carries (iMessage): "" for the default, or with one partner.
func (a *App) ChatLabel() string {
	if p := a.shownPartner(); p != nil && p.ID != protocol.DefaultPartner {
		return p.Name
	}
	return ""
}

// defaultName is the default partner's name (the one Settings › 伙伴
// renames), whoever is shown.
func (a *App) defaultName() string {
	for _, p := range a.S.Partners {
		if p.ID == protocol.DefaultPartner {
			return p.Name
		}
	}
	if st := a.S.Settings; st != nil && st.Name != "" {
		return st.Name
	}
	return a.S.PersonaName
}

// needsAcross is the one needs-you count across partners (D309): On hand
// is everyone's already, the shown conversation's questions are counted
// here, and every other partner's own questions join them.
// D517: it is the count of needsYou's items, the same On hand draws under 等你.
func (a *App) needsAcross(b store.Board) int {
	return len(a.needsYouIn(b, true))
}

// D546: whose an object is (a task, a Keep, a group, a routine, a wait) is
// its owner's, never the shown partner's: its clay and its name come from
// the persona it carries ("" or one gone: the default's). With one partner
// the clay is the art as drawn and the name the default's own.

// ownerLook is the clay an owned object's figure is in: "" with one partner.
func (a *App) ownerLook(persona string) string {
	if len(a.S.Partners) == 1 {
		return a.wearOf(&a.S.Partners[0]) // D568: the one partner's own figure
	}
	if !a.manyPartners() {
		return ""
	}
	if p := a.partnerByID(persona); p != nil {
		return a.wearOf(p)
	}
	if p := a.partnerByID(protocol.DefaultPartner); p != nil {
		return a.wearOf(p)
	}
	return ""
}

// ownerName is the name an owned object says for its partner.
func (a *App) ownerName(persona string) string {
	if a.manyPartners() {
		if p := a.partnerByID(persona); p != nil {
			return p.Name
		}
	}
	return firstNonEmpty(a.defaultName(), "Ducter")
}

// taskLook and taskName are a task's owner's clay and name.
func (a *App) taskLook(t *store.Task) string { return a.ownerLook(a.taskPartner(t)) }
func (a *App) taskName(t *store.Task) string { return a.ownerName(a.taskPartner(t)) }

// waitPartner is whose a wait is: its task's, else the partner that set it.
func (a *App) waitPartner(w *protocol.Waiter) string {
	if w == nil {
		return protocol.DefaultPartner
	}
	if w.TaskID != "" {
		if t := a.S.Task(w.TaskID); t != nil {
			return a.taskPartner(t)
		}
	}
	if w.Persona != "" {
		return w.Persona
	}
	return protocol.DefaultPartner
}

// taskPartner is whose a task is: its card's partner, else the default's.
func (a *App) taskPartner(t *store.Task) string {
	if t != nil && t.Card != nil && a.partnerByID(t.Card.Persona) != nil {
		return t.Card.Persona
	}
	return protocol.DefaultPartner
}

// barBoard is the board the bar's counts line speaks for (D497): with more
// than one partner, the shown partner's own tasks, since the line sits
// under its name and every other partner's own number is on its face
// beside it; with one, all of it. The person's one count (D309) stays on
// the Dock badge, the menu bar and On hand.
func (a *App) barBoard() store.Board {
	b := a.S.Board()
	if !a.manyPartners() {
		return b
	}
	shown := a.shownPartnerID()
	out := store.Board{Counts: b.Counts}
	for i, lane := range b.Lanes {
		for _, t := range lane {
			if a.taskPartner(t) == shown {
				out.Lanes[i] = append(out.Lanes[i], t)
			}
		}
	}
	return out
}

// barNeeds is the needs-you count the bar's line says: with more than one
// partner the shown one's own (its tasks and its conversation's
// questions), else the person's one count.
func (a *App) barNeeds(b store.Board) int {
	if !a.manyPartners() {
		return a.needsAcross(b)
	}
	return needsOf(a.needsYou(), a.shownPartnerID())
}

// partnerNeeds is what waits on the person from one partner (D497, D517):
// its items of the person's one count (needsyou.go), so the rows add up to
// the Dock badge and On hand's head.
func (a *App) partnerNeeds(p protocol.PartnerInfo) int {
	return needsOf(a.needsYou(), p.ID)
}

// SwitchPartner shows another partner's conversation (D541): the one held
// (or peeked) is drawn in the next frame, and a hello with its cursor asks
// only for what is newer; the next launch and reconnects keep it.
func (a *App) SwitchPartner(id string) {
	if id == a.shownPartnerID() {
		return
	}
	name := ""
	for _, p := range a.S.Partners {
		if p.ID == id {
			name = p.Name
		}
	}
	if name == "" {
		return
	}
	a.SendHeldAnswers() // D1276: an answer that waits belongs to the partner being left
	a.holdRail()        // D517: no figure hops while the switch settles
	from := a.shownPartnerID()
	a.Local.SetPartner(id)
	a.keepShown(from, id)
	a.S.PersonaName = name
	a.Route = RouteConversation
	persona := id
	if id == protocol.DefaultPartner {
		persona = ""
	}
	hello := protocol.Hello{T: "hello", Persona: persona, Locale: string(a.L.Lang), TZ: localZone(), Client: "desktop", Gzip: true}
	if cur := a.S.Cursor; cur > 0 {
		hello.Cursor = &cur
	}
	a.sw.to, a.sw.sameSock = id, a.S.Welcomed && a.Status == client.Connected
	if a.Send != nil && a.Send(hello) == nil { // never the outbox: a hello is the link's own
		a.saidHello() // #382: its welcome is the switch's answer; any earlier one is not
	}
}

// PartnerFor is the persona a hello asks for (main.go's client reads it at
// each connect): "" for the default.
func (a *App) PartnerFor() string { return a.Local.Partner() }

// stone is a partner's face: the clay figure in its own clay (D497; it
// was the face on a coloured disc, D309), still, standing on the box's
// bottom edge. The name "stone" stays for the code; nothing on screen says it.
// stoneOf is stone for whom speakerFor resolved, noted for the identity test (D568).
func (a *App) stoneOf(c *ui.Context, key string, sp speaker, size float32) ui.Element {
	a.noteFig("stone:"+key, sp.Wear, sp.Name, sp.Brand)
	return a.stone(c, key, sp.Wear, size)
}

func (a *App) stone(c *ui.Context, key, look string, size float32) ui.Element {
	box := ui.Box(c.Key("stone:"+key)).Size(size, size).AlignItems(ui.Center).Justify(ui.End).Shrink(0).AccessHidden(true)
	box.Draw(func(pt *ui.Painter, r ui.Rect) {
		bmp := theme.FaceAs(look, theme.Idle, size*2)
		if bmp == nil {
			return
		}
		at := fitIn(bmp, r)
		at.Y = r.Y + r.H - at.H
		pt.Image(bmp, figureIn(bmp, r, look, at), ui.Contain)
	})
	return box
}

// otherAsks (D312) is every other partner's own open questions, which On
// hand lists (the shown partner's are in its conversation).
func (a *App) otherAsks() []protocol.PartnerAsk {
	if !a.manyPartners() || a.S.OnHand == nil {
		return nil
	}
	shown := a.shownPartnerID()
	var out []protocol.PartnerAsk
	for _, x := range a.S.OnHand.Asks {
		if x.Persona == shown || a.partnerByID(x.Persona) == nil {
			continue
		}
		out = append(out, x)
	}
	return out
}

func (a *App) partnerByID(id string) *protocol.PartnerInfo {
	for i := range a.S.Partners {
		if a.S.Partners[i].ID == id {
			return &a.S.Partners[i]
		}
	}
	return nil
}

// partnerMark (D312) is whose a task is, on its On hand row or card, once
// there is more than one partner: its partner's small stone.
func (a *App) partnerMark(c *ui.Context, key, persona string) {
	if !a.manyPartners() {
		return
	}
	p := a.partnerByID(persona)
	if p == nil {
		p = a.partnerByID(protocol.DefaultPartner)
	}
	if p == nil {
		return
	}
	ui.Box(c.Key("mark:" + key)).Shrink(0).Role(ui.RoleImage).Label(p.Name).Tooltip(p.Name).Children(func() {
		a.stone(c, "mark-"+key, a.wearOf(p), 18)
	})
}

// passedLine is the small line over the person's words that another
// partner passed on (D486): who passed them; a click shows that partner. In
// a chat-app turn it names the chat app, with a link that opens the
// person's message there.
func (a *App) passedLine(c *ui.Context, key string, passed *protocol.PassedFrom) {
	t := a.T
	from := passed.From
	var p *protocol.PartnerInfo
	for i := range a.S.Partners {
		if a.S.Partners[i].ID == from {
			p = &a.S.Partners[i]
		}
	}
	app := ""
	if passed.Via != "" {
		app = a.L.T("chats." + passed.Via)
	}
	words := a.L.T("partners.passed.gone")
	switch {
	case p != nil && app != "":
		words = a.L.T("partners.passed.via", p.Name, app)
	case p != nil:
		words = a.L.T("partners.passed", p.Name)
	case app != "":
		words = a.L.T("partners.passed.gone.via", app)
	}
	link := ""
	if app != "" && strings.HasPrefix(passed.Link, "https://") {
		link = passed.Link
	}
	ui.Row(c.Key("passed:" + key)).Gap(t.S2).AlignItems(ui.Center).Children(func() {
		ui.Spacer(c)
		look := ""
		if p != nil {
			look = a.wearOf(p)
		}
		if a.partnerChip(c, "b", look, words) && p != nil {
			a.SwitchPartner(p.ID)
		}
		if link != "" {
			open := a.L.T("partners.passed.open", app)
			if a.quietLink(c, "passed-open:"+key, keepWords(autospace(open)), open) {
				a.openLink(link)
			}
		}
	})
}

// passedToLine is under the person's words that went to another partner
// (switch or pass): who has them now; a click shows that partner.
func (a *App) passedToLine(c *ui.Context, seq int64) {
	po := a.S.PassedOn[seq]
	if po == nil {
		return
	}
	var p *protocol.PartnerInfo
	for i := range a.S.Partners {
		if a.S.Partners[i].ID == po.To {
			p = &a.S.Partners[i]
		}
	}
	if p == nil {
		return
	}
	t := a.T
	words := a.L.T("partners.passed.to", p.Name)
	ui.Row(c.Key(fmt.Sprint("passedto:", seq))).Padding(t.S1, t.S1, 0, 0).Children(func() {
		ui.Spacer(c)
		if a.partnerChip(c, "b", a.wearOf(p), words) {
			a.SwitchPartner(p.ID)
		}
	})
}

// partnerKeys: ⌥⌘1–⌥⌘8 show the first to eighth partner (D497, D787), in the
// order Settings lists them, the default first.
func (a *App) partnerKeys(c *ui.Context) {
	if !a.manyPartners() {
		return
	}
	for i, k := range []ui.Key{ui.Key1, ui.Key2, ui.Key3, ui.Key4, ui.Key5, ui.Key6, ui.Key7, ui.Key8} {
		if i < len(a.S.Partners) && c.Shortcut(partnerMods(), k) {
			a.SwitchPartner(a.S.Partners[i].ID)
			return
		}
	}
}

// lookPick is the five clays (D497: the figure in each, not a swatch), the
// chosen one ringed; it returns the one clicked or "".
func (a *App) lookPick(c *ui.Context, key, value, figure string) string {
	t := a.T
	hit := ""
	ui.Row(c.Key("looks:" + key)).Gap(t.S2).Wrap().Role(ui.RoleRadioGroup).Label(a.L.T("partners.look")).Children(func() {
		for _, l := range protocol.PartnerLooks {
			on := l == value
			name := a.L.T("partners.look." + l)
			chip := ui.Box(c.Key("look:"+key+":"+l)).Size(34, 34).Radius(17).Padding(3).AlignItems(ui.Center).Justify(ui.Center).
				Cursor(ui.CursorPointer).Role(ui.RoleRadio).Label(name).Tooltip(name).AccessSelected(on).Focusable()
			if on {
				chip.Border(2, t.InkSoft).Background(t.Surface)
			} else if chip.Hovered() {
				chip.Background(t.SurfaceSunken)
			}
			chip.Children(func() { a.stone(c, "lk-"+key+"-"+l, theme.Wear(l, figure), 24) })
			if chip.Clicked() {
				hit = l
			}
		}
	})
	return hit
}

// partnersGroup is Settings › 伙伴's 伙伴们 / Your partners, on a home that
// offers more than one (the partners frame came). D500: with several it
// leads the pane (who is who); with one it is the pane's last group, after
// everything about the one there is (the fresh user meets it last).
func (a *App) partnersGroup(c *ui.Context, top bool) {
	if a.S.Partners == nil || top != a.manyPartners() {
		return
	}
	t := a.T
	ps := &a.partners
	shown := a.shownPartnerID()
	many := a.manyPartners()
	if ans := a.S.PartnerAnswer; ans != nil && ans.ClientID == ps.cid && ps.cid != "" && ans.WbError == "" && ps.adding {
		// D565: the one just met walks into its own conversation and greets
		// the person there by the name they gave it; no toast over it.
		made := ""
		for _, p := range a.S.Partners {
			if p.ID != protocol.DefaultPartner && p.Name == strings.TrimSpace(ps.name) {
				made = p.ID
			}
		}
		if made != "" {
			ps.meetID, ps.meetAt = made, a.Now()
			a.SwitchPartner(made)
		} else {
			a.partner.toast, a.partner.toastAt, a.partner.toastTone = a.L.T("partners.added", strings.TrimSpace(ps.name)), a.Now(), noticeDone
		}
		ps.adding, ps.name, ps.about, ps.cid = false, "", "", ""
	}
	note := a.L.T("partners.say")
	if many {
		note = a.L.T("partners.help")
	}
	a.group(c, "partners", a.L.T("partners.title"), note, func() {
		// D568: one partner has its row too, so it can be given its own figure.
		{
			for _, p := range a.S.Partners {
				a.sep(c)
				id, p := p.ID, p
				if ps.removing == id {
					ui.Row(c.Key("partner-removing:"+id)).Gap(t.S4).AlignItems(ui.Center).Padding(t.S3, t.S5).Role(ui.RoleGroup).Label(a.L.T("partners.remove.ask", p.Name)).Children(func() {
						a.stoneOf(c, "row-"+id, a.speakerFor(id), 40)
						ui.Column(c).Grow(1).MinWidth(0).Gap(t.S1).Children(func() {
							uiText(c, a.L.T("partners.remove.ask", p.Name)).FontSize(t.MD).FontWeight(700).TextColor(t.Ink)
							uiText(c, a.L.T("partners.remove.what", a.defaultName())).FontSize(t.SM).TextColor(t.InkMuted)
						})
						if a.button(c, a.L.T("partners.remove.keep"), btnText, t.ControlSM, t.Surface) {
							ps.removing = ""
						}
						// D583: the confirmation is the shared dangerText, as every ask in place (D289).
						if a.dangerText(c, "partner-remove-go:"+id, a.L.T("partners.remove.go"), p.Name) {
							ps.removing = ""
							a.send(protocol.PartnerRemove{T: "partner_remove", ID: id, ClientID: fmt.Sprintf("pr-%d", time.Now().UnixNano())})
						}
					})
					continue
				}
				save := func() {
					patch := protocol.PartnerSet{T: "partner_set", ID: id}
					changed := false
					if n := strings.TrimSpace(ps.editName); n != "" && n != p.Name {
						if id == protocol.DefaultPartner {
							a.SetSettings(protocol.SettingsPatch{Name: &n})
						} else {
							patch.Name, changed = n, true
						}
					}
					if ab := strings.TrimSpace(ps.editAbout); ab != p.About {
						patch.About, changed = &ab, true
					}
					if changed {
						a.send(patch)
					}
					ps.editing = ""
				}
				// Batch B: a resting row is one normal row — its stone, its name, one quiet
				// second line — with 正在聊 and its chevron at the trailing edge. The whole row
				// opens its edit; there is no 修改 button on a line of its own. Editing keeps the
				// old opened shape (the name field and what it looks after, then its colours
				// and actions under the name).
				ui.Column(c.Key("partner-row:" + id)).Children(func() {
					if ps.editing == id {
						ui.Column(c).Gap(t.S2).Padding(t.S3, t.S5).Children(func() {
							ui.Row(c).Gap(t.S3).AlignItems(ui.Start).MinWidth(0).Children(func() {
								// Settings pass 9: the stone stands beside the name field, under its label.
								// D956 (#588): it opens large, its six states on a light and a
								// dark ground (D867's viewer, which changes nothing).
								ui.Column(c).Width(40).Padding(t.SM*1.5+t.S1+2-12, 0, 0, 0).Children(func() {
									a.rowFace(c, id)
								})
								ui.Column(c).Grow(1).MinWidth(0).Gap(t.S1).Children(func() {
									// D536: the shared field, both at the control height (the line used
									// to be a small font in a 260-wide box that cut its words off).
									// Settings pass 9: each field says what it is, as in the add form
									// (the about field was only a placeholder).
									uiText(c, a.L.T("partners.add.name")).FontSize(t.SM).TextColor(t.InkMuted)
									a.lineField(c, "partner-name:"+id, a.L.T("partners.add.name"), &ps.editName, "", true, save)
									uiText(c, a.L.T("partners.about")).FontSize(t.SM).TextColor(t.InkMuted)
									a.lineField(c, "partner-about:"+id, a.L.T("partners.about"), &ps.editAbout, a.L.T("partners.about.placeholder"), false, save)
									if id == protocol.DefaultPartner && a.manyPartners() {
										uiText(c, a.L.T("partners.thinks.default.line")).FontSize(t.SM).TextColor(t.InkMuted)
									}
								})
							})
							// D565: its figure above its colours, free to change any
							// time; it says one line in its new shape. D582: they rest
							// behind 改一下 with the name (the row shows the figure it
							// has); open on every row they made the pane four screens long.
							edit := ui.Column(c.Key("partner-edit:"+id)).Gap(t.S2).Padding(0, 0, 0, 52)
							a.enter(c, edit)
							edit.Children(func() {
								uiText(c, a.L.T("partners.figure")).FontSize(t.SM).TextColor(t.InkMuted)
								was := firstNonEmpty(p.Figure, "pebble")
								// D956 (#588): the look it has in words, and 换个样子 / Change
								// look, which opens the figures and the colours in place.
								ui.Row(c.Key("look-line")).Gap(t.S2).AlignItems(ui.Center).Children(func() {
									uiText(c, a.figureName(was)).FontSize(t.MD).FontWeight(700).TextColor(t.Ink)
									chev := 1
									if ps.looking {
										chev = 2
									}
									if a.quietButton(c, "look:"+id, a.L.T("partners.figure.change"), p.Name, false, chev) {
										ps.looking = !ps.looking
									}
								})
								if !ps.looking {
									return
								}
								looks := ui.Column(c.Key("looks:" + id)).Gap(t.S2)
								a.enter(c, looks)
								looks.Children(func() {
									if f := a.figurePick(c, id, was, p.Look, false); f != "" && f != was {
										a.send(protocol.PartnerSet{T: "partner_set", ID: id, Figure: f})
										a.sayAs("fig:"+id, a.L.T("said.figure", a.figureName(f)), theme.Wear(p.Look, f))
									}
									// #374, D791 (e): a figure of the person's own that keeps its own
									// colours has no colour to pick: no row, never one that changes nothing.
									if !theme.KeepsOwnColours(p.Figure) {
										uiText(c, a.L.T("partners.look")).FontSize(t.SM).TextColor(t.InkMuted)
										if l := a.lookPick(c, id, p.Look, p.Figure); l != "" && l != p.Look {
											a.send(protocol.PartnerSet{T: "partner_set", ID: id, Look: l})
										}
									}
								})
							})
							a.thinksPick(c, p)
							a.tasksPick(c, p)
							a.looksOut(c, p)
							a.talksPick(c, p)
							// A quiet 改一下 / Change that starts the line starts its words, not its tap
							// padding, on the text edge under the name (the web's --end-pad pull).
							ui.Row(c).Gap(t.S2).Wrap().AlignItems(ui.Center).Padding(0, 0, 0, 52).Children(func() {
								if a.button(c, a.L.T("partners.rename.save"), btnPrimary, t.ControlSM, t.Surface) {
									save()
								}
								// Settings pass 9: a way out that keeps nothing typed (Esc was the only one).
								if a.button(c, a.L.T("partners.add.cancel"), btnText, t.ControlSM, t.Surface) {
									ps.editing = ""
								}
								// D583: 移除 rests with the rest of 改一下, the shared quiet destructive
								// action (D289) at the far end, asking in place.
								if id != protocol.DefaultPartner {
									ui.Box(c).Grow(1)
									if a.quietDanger(c, "partner-remove:"+id, a.L.T("partners.remove"), p.Name) {
										ps.removing, ps.editing = id, ""
									}
								}
							})
							ui.Column(c).Padding(0, 0, 0, 52).Children(func() {
								a.saidLineAt(c, "fig:"+id, 0)
								a.saidLineAt(c, "tasks:"+id, 0)
								a.saidLineAt(c, "looks:"+id, 0)
							})
						})
						return
					}
					ui.Row(c.Key("partner-rest:"+id)).Padding(t.S1+2, t.S5-t.S2).MinHeight(64).AlignItems(ui.Center).Children(func() {
						// The whole row opens its edit (the shared actRow): its label says 修改.
						opened := a.actRow(c, "partner-act:"+id, spoken(a.L, a.L.T("partners.change"), p.Name), func() {
							a.stoneOf(c, "row-"+id, a.speakerFor(id), 40)
						}, func() {
							uiText(c, p.Name).FontSize(t.MD).FontWeight(700).TextColor(t.Ink).SingleLine()
							// One quiet second line: what it thinks with. Settings P2: no bare 默认 /
							// Default on the default partner's (it read as the model's name); the
							// others' 跟 Ducter 一样 / Same as Ducter says whose is the default, and its
							// edit says it in words. The about line rests in the opened state.
							a.thinksLine(c, p)
						}, func() {
							if many && id == shown {
								a.tag(c, "talking:"+id, a.L.T("partners.talking"), tagOn)
							}
							a.glyph(c, 12, drawChevron(t.InkMuted, false))
						}, false)
						if opened {
							ps.editing, ps.editName, ps.editAbout, ps.removing, ps.looking = id, p.Name, p.About, "", false
						}
					})
					ui.Column(c).Padding(0, 0, 0, 52).Children(func() { a.saidLineAt(c, "fig:"+id, 0) })
				})
			}
		}
		if len(a.S.Partners) >= 4 {
			return
		}
		if !ps.adding {
			// D500: the shared add row (a ＋, the title, one line of what for), as on the web.
			if a.addRow(c, "partner-add", a.L.T("partners.add"), a.L.T("partners.add.help")) {
				ps.adding, ps.name, ps.focused, ps.cid, ps.talks = true, "", false, "", ""
				// D565: the first figure nobody has, in its own clay unless taken.
				figs := map[string]bool{}
				for _, p := range a.S.Partners {
					figs[firstNonEmpty(p.Figure, "pebble")] = true
				}
				ps.figure, ps.ownLook, ps.hopAt = "bun", false, time.Time{}
				for _, f := range protocol.PartnerFigures[1:] {
					if !figs[f] {
						ps.figure = f
						break
					}
				}
				ps.look = a.lookForFigure(ps.figure)
			}
			return
		}
		add := func() {
			if strings.TrimSpace(ps.name) == "" {
				return
			}
			ps.cid = fmt.Sprintf("pa-%d", time.Now().UnixNano())
			a.send(protocol.PartnerAdd{T: "partner_add", Name: ps.name, Look: ps.look, Figure: ps.figure, About: strings.TrimSpace(ps.about), Talks: ps.talks, ClientID: ps.cid})
		}
		a.sep(c)
		ui.Column(c.Key("partner-add")).Gap(t.S3).Padding(t.S4, t.S5).Children(func() {
			a.meetStage(c)
			ui.Row(c).Gap(t.S4).AlignItems(ui.Center).Children(func() {
				ui.Column(c).Grow(1).Gap(t.S1).Children(func() {
					uiText(c, a.L.T("partners.add.name")).FontSize(t.SM).TextColor(t.InkMuted)
					in := a.lineField(c, "partner-add", a.L.T("partners.add.name"), &ps.name, a.L.T("partners.add.placeholder"), false, add)
					if !ps.focused {
						in.Focus()
						ps.focused = true
					}
				})
			})
			uiText(c, a.L.T("partners.about")).FontSize(t.SM).TextColor(t.InkMuted)
			a.lineField(c, "partner-add-about", a.L.T("partners.about"), &ps.about, a.L.T("partners.about.placeholder"), false, add)
			uiText(c, a.L.T("partners.look")).FontSize(t.SM).TextColor(t.InkMuted)
			if l := a.lookPick(c, "add", ps.look, ps.figure); l != "" {
				ps.look, ps.ownLook = l, true
			}
			// D967: 谁在跟它说话 / Who talks to it, 我自己 / Me by default.
			talksTitle := a.L.T("partners.talks.title")
			uiText(c, talksTitle).FontSize(t.SM).TextColor(t.InkMuted)
			was := 0
			if ps.talks == "other" {
				was = 1
			}
			if i := a.pickPill(c, "add-talks", talksTitle, []string{a.L.T("partners.talks.me"), a.L.T("partners.talks.other")}, was, true); i >= 0 {
				ps.talks = map[int]string{0: "", 1: "other"}[i]
			}
			if ans := a.S.PartnerAnswer; ans != nil && ans.ClientID == ps.cid && ans.WbError != "" {
				uiText(c, a.L.T("partners.error."+ans.WbError)).FontSize(t.SM).TextColor(t.Failed.Ink).Role(ui.RoleAlert)
			}
			ui.Row(c).Gap(t.S2).Children(func() {
				if a.button(c, a.L.T("partners.add.go"), btnPrimary, t.ControlMD, t.Surface) {
					add()
				}
				if a.button(c, a.L.T("partners.add.cancel"), btnText, t.ControlMD, t.Surface) {
					ps.adding = false
				}
			})
		})
	})
}
