package views

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/egoist/mygo/ui"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D967: an answer the stand-in gave, on the partner's side under its question (never the person's
// side: they didn't say it this time), at the partner side's 14pt step in: the answer with the
// partner's name, their words in one muted line, the first answer's one line, the why, then
// 为什么 / 撤回 on the same left edge. The web's StandInAnswered.
func (a *App) standInAnswered(c *ui.Context, d *store.DecisionState) {
	t := a.T
	st := d.Resolved.Standin
	ui.Column(c.Key("standin:"+d.DecisionID)).Gap(t.S1).Padding(0, 0, 0, 14).MaxWidth(t.BubbleMeasure).MaxWidthPercent(84).Children(func() {
		words := a.answeredWords(d)
		uiText(c, autospace(words)).FontSize(t.SM).FontWeight(500).TextColor(t.InkSoft).LineHeight(leadingFor(words, 1.45))
		// D1168: their words are the reason, so they show, once: not again when they are the message
		// just above (then they are the first line of 为什么).
		above := a.standInAbove(d)
		said := func() {
			q := a.L.T("standin.said", st.Quote)
			uiText(c, autospace(q)).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(leadingFor(q, 1.45))
		}
		if st.Quote != "" && !above {
			said()
		}
		open := a.standInWhyOpen[d.DecisionID]
		if open {
			if st.Quote != "" && above {
				said()
			}
			a.standInWhy(c, st)
		}
		ui.Row(c.Key("standin-acts:" + d.DecisionID)).Gap(t.S4).AlignItems(ui.Center).Children(func() {
			chev := 1
			if open {
				chev = 2
			}
			if a.quietButton(c, "standin-why", a.L.T("standin.why"), plainWords(d.Question), false, chev) {
				if a.standInWhyOpen == nil {
					a.standInWhyOpen = map[string]bool{}
				}
				a.standInWhyOpen[d.DecisionID] = !open
			}
			if a.quietButton(c, "standin-undo", a.L.T("standin.undo"), plainWords(d.Question), false, 0) {
				a.send(struct {
					T          string `json:"t"`
					DecisionID string `json:"decisionId"`
				}{T: "standin_undo", DecisionID: d.DecisionID})
				a.toast(a.L.T("standin.undo.sent"))
			}
		})
		// D967 (the first meeting): the partner says once, in its own voice, how this works.
		if st.First {
			uiText(c, autospace(a.L.T("standin.first"))).FontSize(t.MD).TextColor(t.Ink).LineHeight(1.55).Margin(t.S2, 0, 0, 0)
		}
	})
}

// standInAbove says whether the words the stand-in went by are the person's last message before the
// question: on screen right above it.
func (a *App) standInAbove(d *store.DecisionState) bool {
	said := ""
	for _, e := range a.S.Channel {
		if e == nil || e.FirstSeq >= d.Seq {
			break
		}
		if e.User != nil {
			said = e.User.Text
		}
	}
	return said != "" && strings.TrimSpace(said) == strings.TrimSpace(d.Resolved.Standin.Quote)
}

var standInGround = regexp.MustCompile(`^(log|thread-line|rule|mem|thread):`)

// standInWhy is 为什么 opened: when and where they said it, what it read (counted by kind), the kind.
func (a *App) standInWhy(c *ui.Context, st *protocol.StandInAnswer) {
	t := a.T
	line := func(s string) { uiText(c, s).FontSize(t.XS).TextColor(t.InkMuted).LineHeight(1.45) }
	if st.At != "" {
		key := "standin.why.when.ducter"
		if st.Where == "thread" {
			key = "standin.why.when.thread"
		}
		line(a.L.T(key, a.whenOf(st.At)))
	}
	if st.Why != nil {
		n := map[string]int{}
		for _, g := range st.Why.Grounds {
			if m := standInGround.FindStringSubmatch(g); m != nil {
				k := m[1]
				if k == "thread-line" {
					k = "log"
				}
				n[k]++
			}
		}
		var parts []string
		for _, k := range [][2]string{{"log", "standin.why.n.said"}, {"rule", "standin.why.n.rule"}, {"mem", "standin.why.n.mem"}, {"thread", "standin.why.n.conv"}} {
			if n[k[0]] > 0 {
				parts = append(parts, a.L.T(k[1], strconv.Itoa(n[k[0]])))
			}
		}
		if len(parts) > 0 {
			ui.Row(c).Gap(t.S2).Wrap().Children(func() {
				for i, p := range parts {
					if i == 0 {
						p = a.L.T("standin.why.read", p)
					}
					line(p)
				}
			})
		}
	}
	if st.Kind != "" {
		line(a.L.T("standin.why.kind", st.Kind))
	}
}

// standInAsk asks for the standin frame once, when a view that reads it is drawn; the core pushes it
// again as verdicts are kept or scored.
func (a *App) standInAsk() {
	if a.S.StandIn != nil || a.standInAsked {
		return
	}
	a.standInAsked = true
	a.send(struct {
		T string `json:"t"`
	}{T: "standin_view"})
}

// standInMove is the person's tap on a kind: one rung up (only where offered) or down.
func (a *App) standInMove(kind, dir string) {
	a.send(struct {
		T    string `json:"t"`
		Kind string `json:"kind"`
		Dir  string `json:"dir"`
	}{T: "standin_rung", Kind: kind, Dir: dir})
}

func (a *App) standInKind(kind string) *protocol.StandInKind {
	if a.S.StandIn == nil {
		return nil
	}
	for i := range a.S.StandIn.Kinds {
		if a.S.StandIn.Kinds[i].Kind == kind {
			return &a.S.StandIn.Kinds[i]
		}
	}
	return nil
}

// standInOfferLabel is the offer's words for a kind's next rung (Watching to Prepared, else to Answers).
func (a *App) standInOfferLabel(k *protocol.StandInKind) string {
	if k.Rung == 0 {
		return a.L.T("standin.kinds.offer.0")
	}
	return a.L.T("standin.kinds.offer")
}

// standInRevealRows: under the reveal's words, each kind that earned an offer, its offer while it
// stands, else the rung it is at now (the web's StandInRevealBlock).
func (a *App) standInRevealRows(c *ui.Context, seq int64, r *protocol.StandInReveal) {
	if r == nil {
		return
	}
	a.standInAsk()
	t := a.T
	ui.Column(c.Key(fmt.Sprintf("standin-reveal:%d", seq))).Gap(t.S2).Padding(t.S2, 0, 0, 14).MaxWidth(t.BubbleMeasure).Children(func() {
		for _, k := range r.Kinds {
			if !k.Offer {
				continue
			}
			now := a.standInKind(k.Kind)
			ui.Row(c.Key(fmt.Sprintf("standin-reveal:%d:%s", seq, k.Kind))).Gap(t.S3).AlignItems(ui.Center).Wrap().Children(func() {
				uiText(c, k.Kind).FontSize(t.SM).FontWeight(600).TextColor(t.InkSoft)
				if now != nil && now.Offer {
					if a.buttonFor(c, a.standInOfferLabel(now), k.Kind, btnSecondary, 36, t.Bg) {
						a.standInMove(k.Kind, "up")
					}
				} else if now != nil {
					uiText(c, a.L.T(fmt.Sprintf("standin.rung.%d", now.Rung))).FontSize(t.SM).TextColor(t.InkMuted)
				}
			})
		}
	})
}

// standInKinds is 你交给它的 / What you've handed it (the web's StandInKinds): each kind it met, its
// rung in plain words, its record, the capped line, the example behind an offer, and the person's taps.
func (a *App) standInKinds(c *ui.Context) {
	a.standInAsk()
	t := a.T
	if a.S.StandIn == nil || len(a.S.StandIn.Kinds) == 0 {
		return
	}
	ui.Column(c.Key("standin-kinds")).Gap(t.S4).Padding(t.S5).Children(func() {
		uiText(c, a.L.T("standin.kinds.title")).FontSize(t.SM).FontWeight(800).TextColor(t.InkMuted)
		for i := range a.S.StandIn.Kinds {
			k := &a.S.StandIn.Kinds[i]
			ui.Column(c.Key("standin-kind:" + k.Kind)).Gap(t.S1).Children(func() {
				uiText(c, k.Kind).FontSize(t.MD).FontWeight(600).TextColor(t.Ink)
				line := func(s string) { uiText(c, s).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(1.45) }
				line(a.L.T(fmt.Sprintf("standin.rung.%d", k.Rung)))
				if k.Answered > 0 {
					line(a.L.T("standin.kinds.answered", itoa(int64(k.Answered)), itoa(int64(k.TakenBack))))
				}
				if n := k.Matched + k.Differed; n > 0 {
					line(a.L.T("standin.kinds.matched", itoa(int64(n)), itoa(int64(k.Matched))))
				}
				if k.Capped {
					line(a.L.T("standin.kinds.capped"))
				}
				if k.Offer && len(k.Examples) > 0 {
					line(a.L.T("standin.kinds.example", k.Examples[0].Would, k.Examples[0].Said))
				}
				if k.Offer || k.Rung > 0 {
					// A lone 降一级 (a text button) starts at the text's edge, past its own side padding.
					lead := float32(0)
					if !k.Offer {
						lead = -8
					}
					ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Margin(t.S1, 0, 0, lead).Children(func() {
						if k.Offer && a.buttonFor(c, a.standInOfferLabel(k), k.Kind, btnSecondary, 36, t.Surface) {
							a.standInMove(k.Kind, "up")
						}
						if k.Rung > 0 && a.buttonFor(c, a.L.T("standin.kinds.down"), k.Kind, btnText, 36, t.Surface) {
							a.standInMove(k.Kind, "down")
						}
					})
				}
			})
		}
	})
}

// standInReady is the answer the stand-in has ready for an open card (its kind at Prepared), unless
// only the person can answer it (then it is a recommendation, and the card keeps its own choices).
func (a *App) standInReady(id string) *protocol.StandInPrepared {
	a.standInAsk()
	if a.S.StandIn == nil {
		return nil
	}
	for i := range a.S.StandIn.Prepared {
		if p := &a.S.StandIn.Prepared[i]; p.DecisionID == id && !p.Only {
			return p
		}
	}
	return nil
}

// standInDefaultOf is the open card's waiting default, when the stand-in has one.
func (a *App) standInDefaultOf(id string) *protocol.StandInPrepared {
	if a.S.StandIn == nil {
		return nil
	}
	for i := range a.S.StandIn.Prepared {
		if p := &a.S.StandIn.Prepared[i]; p.DecisionID == id && p.Default != nil {
			return p
		}
	}
	return nil
}

// standInReadyBlock is the ready answer above the card's actions: what it has ready, quiet.
func (a *App) standInReadyBlock(c *ui.Context, p *protocol.StandInPrepared) {
	t := a.T
	ui.Column(c.Key("standin-ready:"+p.DecisionID)).Gap(t.S1).Padding(t.S2, t.S3).Radius(t.RadiusMD).Background(t.Sunken).Children(func() {
		uiText(c, a.L.T("standin.ready")).FontSize(t.SM).TextColor(t.InkMuted)
		uiText(c, autospace(p.Answer)).FontSize(t.MD).TextColor(t.Ink).LineHeight(1.45)
	})
}

// standInSwitch is 按你说过的答 / Answered as you said: the person's own switch (on unless they
// turned it off), with what it does and never does under it; the partner says the change once.
func (a *App) standInSwitch(c *ui.Context) {
	st := a.S.Settings
	if st == nil {
		return
	}
	on := st.StandIn == nil || !st.StandIn.Off
	ui.Column(c.Key("standin-switch")).Padding(0, a.T.S5, a.T.S4, a.T.S5).Children(func() {
		if v, ch := a.switchRow(c, "standin", a.L.T("standin.row"), a.L.T("standin.row.line"), on); ch {
			a.send(protocol.SettingsSet{T: "settings_set", Patch: protocol.SettingsPatch{StandIn: &protocol.StandInSettings{Off: !v}}})
			key := "said.standin.off"
			if v {
				key = "said.standin.on"
			}
			a.sayAfter("trust", a.L.T(key), func(s *protocol.Settings) bool { return (s.StandIn == nil || !s.StandIn.Off) == v })
		}
	})
}

// handedSwitch is 在你交代的事里直接做 / Goes ahead inside what you handed over (D1222): the
// person's own switch; a home from before it shows nothing. The web's HandedRow.
func (a *App) handedSwitch(c *ui.Context) {
	st := a.S.Settings
	if st == nil || st.HandedGo == nil {
		return
	}
	fin := "" // D1227: their own reviewed pull requests are merged whatever this says
	if slices.ContainsFunc(a.S.Standing, func(x protocol.StandingView) bool { return x.Action == "pr_finish" }) {
		fin = ".finish"
	}
	ui.Column(c.Key("handed-switch")).Padding(0, a.T.S5, a.T.S4, a.T.S5).Children(func() {
		if v, ch := a.switchRow(c, "handed", a.L.T("handed.row"), a.L.T("handed.row.line"+fin), *st.HandedGo); ch {
			a.send(protocol.SettingsSet{T: "settings_set", Patch: protocol.SettingsPatch{HandedGo: &v}})
			key := "said.handed.off" + fin
			if v {
				key = "said.handed.on"
			}
			a.sayAfter("trust", a.L.T(key), func(s *protocol.Settings) bool { return s.HandedGo != nil && *s.HandedGo == v })
		}
	})
}

// standInStory is the morning story (D967): one sentence of what was answered for them; under it
// each task on its own line (one line, cut short) with its answer beneath in body ink, the mark by
// the name; then one line that opens what still waits.
func (a *App) standInStory(c *ui.Context, seq int64, items []protocol.LivingItem, waiting []protocol.LivingItem) {
	t := a.T
	n := a.L.T("living.standin.n", len(items))
	if len(items) == 1 {
		n = a.L.T("living.standin.n1")
	}
	head := a.L.T("living.standin", n)
	title := func(it protocol.LivingItem) string { return firstNonEmpty(it.Title, a.L.T("living.it")) }
	row := func(key, icon string, it protocol.LivingItem, body func(hover bool)) {
		draw := drawCheck
		if icon == "clock" {
			draw = drawClock
		}
		line := ui.Row(c.Key(key)).Gap(t.S3).AlignItems(ui.Start).Cursor(ui.CursorPointer)
		line.Children(func() {
			ui.Box(c).Height(t.MD * 1.45).AlignItems(ui.Center).Children(func() { a.glyph(c, 18, draw(t.InkMuted)) })
			ui.Column(c).Grow(1).MinWidth(0).Children(func() { body(line.Hovered()) })
		})
		if line.Clicked() && it.TaskID != "" {
			a.OpenTask(it.TaskID)
		}
	}
	ui.Column(c.Key("standin-story")).Gap(t.S2).Children(func() {
		a.rp.next = &replyTo{seq: seq, from: "partner", quote: head}
		a.partnerWords(c, head)
		a.rp.next = nil
		ui.Column(c).Gap(t.S2).Padding(t.S1, 0, t.S1, t.S4).Children(func() {
			for _, it := range items {
				row("a:"+it.DecisionID, "check", it, func(hover bool) {
					uiText(c, title(it)).FontSize(t.MD).FontWeight(700).TextColor(t.InkSoft).SingleLine().MinWidth(0).LineHeight(1.45)
					uiText(c, a.L.T("living.standin.answer", it.Text)).FontSize(t.MD).TextColor(t.Ink).MinWidth(0).LineHeight(1.45)
				})
			}
			if len(waiting) > 0 {
				next := waiting[0]
				words := a.L.T("living.standin.left1", title(next))
				if len(waiting) > 1 {
					words = a.L.T("living.standin.left", len(waiting), title(next))
				}
				row("waits", "clock", next, func(hover bool) {
					tx := uiText(c, words).FontSize(t.MD).TextColor(t.InkSoft).MinWidth(0).LineHeight(1.45)
					if hover {
						tx.TextColor(t.Ink)
					}
				})
			}
		})
	})
}
