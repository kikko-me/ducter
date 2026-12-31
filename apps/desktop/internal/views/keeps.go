package views

import (
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// D511: Auto (design/standing-work.md §6), as the web's
// keep.tsx. A Keep on On hand is one sheet under Auto: its mark, its
// title, its facts each its own element (D291), its last change, when it
// wakes next at the right, and the tasks at work on it set in under it. What
// waits for the person stands in 等你 once; the sheet says how many. A tap
// opens the Keep's own page in the board's place (never Settings): its life,
// 你说的, 等你, 手上的, 每一轮 (silent rounds folded), a talk box, and 怎么做
// with 暂停 and 停下.

// keepTwoColMin is the board width under which a Keep's rules go under its
// body (the board beside the rail in a window just under 1000 wide).
// D1026: the reading column keeps 520 beside the rules (now that the sidebar stays beside the page).
const keepTwoColMin = 820

// keepState is the Keep whose page is open ("" the list) and the page's own
// state.
type keepState struct {
	open string
	// fromAutos (D1153): opened from the Auto page, so going up returns there.
	fromAutos bool
	stop      bool
	said      string
	askedAt   time.Time
	sig       string
	// The page's ask in flight, and whether the home has answered this page since it opened: one
	// ask at a time, because a far home answers a second or more later (an ask every 1.5 s piled
	// up page after page on a slow link).
	pending  bool
	answered bool
	// D519: the talk box's words in flight (their clientId and when), the
	// Keep last told, and the round whose 看细节 is open.
	sending string
	sentAt  time.Time
	told    string
	round   string
	release string          // D602: the held item whose 不用跟了 asks in place (its PR, else its task)
	quiet   map[string]bool // D550: the quiet runs opened by a click
	// D620: the doorbell's URL once the home has revealed it (never in the sheet), and the
	// action in flight while the row waits.
	bellURL     string
	bellSending string
	// D893: the chat-groups row's picker.
	groups keepGroupsUI
	// D533: a rule or the person's words being changed in place.
	edit  keepEdit
	sideW float32 // D533: the rules column's width this frame
	focus bool    // the talk box takes the focus once
}

// openKeep opens a Keep's page in On hand's place and asks the home for it.
func (a *App) openKeep(id string) {
	from := a.Route == RouteOnHand && (a.oh.keep.open == autosID || a.oh.keep.fromAutos)
	a.oh.keep = keepState{open: id, askedAt: time.Now(), fromAutos: from}
	// D620: a URL the home showed once is not shown again when the page is opened anew; the
	// fresh keep_result carries one only if the home still had a reveal for it.
	if p := a.S.KeepPages[id]; p != nil && p.Bell != nil {
		p.Bell.URL = ""
	}
	// D533: answers to edits made before this page opened are not this page's.
	a.oh.keep.edit.seen, a.oh.keep.edit.seenProp = a.S.KeepChanged[id], a.S.KeepProposals[id]
	a.askKeep(a.keepSig(id))
	a.Route = RouteOnHand
}

// keepAskWait is how long an unanswered ask for the open page waits before it is asked again
// (an ask before the home's welcome is dropped; a reconnect asks at once).
const keepAskWait = 8 * time.Second

// keepSig is what the open page follows of its sheet: the page is asked again when it changes.
func (a *App) keepSig(id string) string {
	sheet := a.keepSheetByID(id)
	if sheet == nil {
		return id
	}
	line := ""
	if sheet.Line != nil {
		line = sheet.Line.At + sheet.Line.Text
	}
	return fmt.Sprintf("%s|%d|%d|%s|%s|%d|%s|%s", id, len(sheet.Items), sheet.Asks, sheet.Life, line, sheet.Lines, sheet.NextAt, sheet.LookedAt)
}

// askKeep asks the home for the open page, as of the sheet's sig.
func (a *App) askKeep(sig string) {
	ks := &a.oh.keep
	ks.sig, ks.askedAt, ks.pending = sig, time.Now(), true
	a.send(protocol.KeepReq{T: "keep", ID: ks.open})
}

// keepAnswered notes the home's answer to a page ask (the open page's, or one asked ahead).
func (a *App) keepAnswered(id string) {
	if id == a.oh.keep.open {
		a.oh.keep.pending, a.oh.keep.answered = false, true
	}
}

// prefetchKeep asks for an Auto's page while the pointer rests on its row, so a click finds it
// there (the first open of a page waits a round trip to the home). Once a minute at most per Auto.
func (a *App) prefetchKeep(id string) {
	if !a.S.Welcomed || a.S.KeepPages[id] != nil || id == a.oh.keep.open {
		return
	}
	if at, ok := a.keepAhead[id]; ok && time.Since(at) < time.Minute {
		return
	}
	if a.keepAhead == nil {
		a.keepAhead = map[string]time.Time{}
	}
	a.keepAhead[id] = time.Now()
	a.send(protocol.KeepReq{T: "keep", ID: id})
}

// openKeepEdit opens a Keep's page with one rule's editor already open (D650:
// the stall ask's 改结束条件 / Change the end goes straight to Until).
func (a *App) openKeepEdit(id, field string) {
	a.openKeep(id)
	a.oh.keep.edit.open = field
}

func (a *App) closeKeep() { a.oh.keep = keepState{} }

// keepOfTask is the Keep whose own work a task is (a Keep in rounds: its
// rounds' task), so a row of it opens the Keep's page (D542); a Keep's item
// (one PR it babysits) is a task of its own.
func (a *App) keepOfTask(id string) string {
	if a.S.OnHand == nil {
		return ""
	}
	for _, k := range a.S.OnHand.Keeps {
		if k.Run == "perItem" {
			continue
		}
		for _, x := range k.TaskIDs {
			if x == id {
				return k.ID
			}
		}
	}
	return ""
}

// lampBox is where the flame stands in the lantern's square art: its middle and its foot (the web's
// transform-origin).
const lampX, lampFoot = 0.529, 0.793

// keepMark is an Auto's mark (§8, D1185): a clay lantern, a light left on while someone looks after
// something for you. Lit on duty, dim when paused, out with a tick when done, out when stopped. Three
// layers of one picture, so every state is the same lantern; a change of life fades from one to the
// other. The one place it is drawn; the web's KeepMark.
func (a *App) keepMark(c *ui.Context, key, life string, size float32) {
	a.keepMarkIn(c, key, life, size, false)
}

// keepMarkIn is keepMark with a round under way (busy): its flame is alive.
func (a *App) keepMarkIn(c *ui.Context, key, life string, size float32, busy bool) {
	t := a.T
	glow, flame := float32(0), float32(0)
	switch life {
	case "on":
		glow, flame = 1, 1
	case "paused":
		glow, flame = 0.22, 0.45
	}
	phase := phaseOf("lamp:" + key)
	b := ui.Box(c.Key("kmark:"+key)).Size(size, size).Shrink(0).AccessHidden(true)
	glow = b.Animate("glow", glow, 400*time.Millisecond)
	flame = b.Animate("flame", flame, 400*time.Millisecond)
	b.Draw(func(p *ui.Painter, r ui.Rect) {
		layer := func(name string, by float32) {
			if by > 0.01 {
				if bmp := theme.Clay(name); bmp != nil {
					p.ImageRegion(bmp, ui.Rect{}, r, ui.ImageOptions{Tint: ui.RGBA(255, 255, 255, 255).Alpha(by)})
				}
			}
		}
		layer("auto_off", 1)
		layer("auto_glow", glow)
		if busy && life == "on" && !p.Preferences().ReduceMotion {
			w := float32(math.Sin(2 * math.Pi * cycle(p.Now(), 1200*time.Millisecond, phase)))
			sway := float32(math.Sin(2 * math.Pi * cycle(p.Now(), 2400*time.Millisecond, phase)))
			// The flame stands behind the window: however it leaps, it never crosses the cap.
			var win ui.Path
			win.MoveTo(r.X, r.Y+r.H*0.414).LineTo(r.X+r.W, r.Y+r.H*0.414).LineTo(r.X+r.W, r.Y+r.H).LineTo(r.X, r.Y+r.H).Close()
			p.ClipPath(&win, func() {
				p.Transform(ui.Scaling(1-0.045*w, 1+0.06*w).Then(ui.Rotation(2.5*sway)), r.X+r.W*lampX, r.Y+r.H*lampFoot, func() { layer("auto_flame", flame) })
			})
			idleFrame(p)
		} else {
			layer("auto_flame", flame)
		}
		if life == "done" {
			d := max(size*0.44, 11)
			q := d / 16
			ox, oy := r.X+r.W*1.04-d, r.Y+r.H*1.02-d
			p.FillPath(oval(ox+8*q, oy+8*q, 8*q, 8*q), t.Surface)
			p.FillPath(oval(ox+8*q, oy+8*q, 6*q, 6*q), t.Done.Dot)
			var tk ui.Path
			tk.MoveTo(ox+4.8*q, oy+8.2*q).LineTo(ox+7*q, oy+10.3*q).LineTo(ox+11*q, oy+6*q)
			p.StrokePath(&tk, 2*q, t.Done.Ink)
		}
	})
}

type keepFact struct {
	text  string
	needs bool
}

// keepFactParts keeps two facts apart whether the source joined them with a dot
// or a comma (D291): the clock and its zone are two elements, never one line.
func keepFactParts(s string) []string {
	var out []string
	for _, p := range strings.Split(strings.ReplaceAll(s, ", ", " \u00b7 "), " \u00b7 ") {
		if t := strings.TrimSpace(p); t != "" {
			out = append(out, t)
		}
	}
	return out
}

// keepFacts are a Keep's facts, each its own element: what it holds, what
// waits, its rhythm, a short goal.
func (a *App) keepFacts(k *protocol.KeepSheet) []keepFact {
	var out []keepFact
	work := 0
	allPR := len(k.Items) > 0
	for _, x := range k.Items {
		if x.At != "you" && x.At != "ready" {
			work++
		}
		if x.PR == "" {
			allPR = false
		}
	}
	switch {
	case k.Run == "perItem" && len(k.Items) > 0 && allPR:
		out = append(out, keepFact{text: a.L.T("keep.holds.pr", len(k.Items))})
	case k.Run == "perItem" && len(k.Items) > 0:
		out = append(out, keepFact{text: a.L.T("keep.holds", len(k.Items))})
	case k.Run == "fresh" && work > 1:
		out = append(out, keepFact{text: a.L.T("keep.holds", work)})
	}
	if k.Asks > 0 {
		out = append(out, keepFact{text: a.L.T("keep.asks", k.Asks), needs: true})
	}
	if k.EveryMs > 0 {
		out = append(out, keepFact{text: a.L.T("keep.every", a.rhythm(time.Duration(k.EveryMs)*time.Millisecond))})
	} else if k.Cadence != "" {
		// D650 (D291): the clock and the zone are two facts, never one dot-joined line.
		for _, part := range keepFactParts(k.Cadence) {
			out = append(out, keepFact{text: part})
		}
	}
	if k.Reviews != nil && k.Reviews.Waiting > 0 {
		out = append(out, keepFact{text: a.L.T("keep.reviews", k.Reviews.Waiting)})
	}
	return out
}

// keepEndWords is a Keep's end as its head says it (D650): a testable sentence
// or that their words gave none. Never a rule, never an older round's words.
func (a *App) keepEndWords(k *protocol.KeepSheet) string {
	if k.End != nil && k.End.Sentence != "" {
		return k.End.Sentence
	}
	if k.NoEnd {
		return a.L.T("keep.end.none")
	}
	return ""
}

// keepBeat is a Keep at its right edge: when it wakes next, or why it doesn't.
func (a *App) keepBeat(k *protocol.KeepSheet) string {
	switch {
	case k.Life == "done" || k.Life == "stopped":
		return a.L.T("keep.life." + k.Life)
	case k.Life == "paused" && k.PausedUntil != "":
		return a.L.T("keep.beat.pausedUntil", a.soon(store.ParseTime(k.PausedUntil)))
	case k.Life == "paused":
		return a.L.T("keep.beat.paused")
	case k.Running:
		return a.L.T("keep.beat.running")
	case keepAwayRun(k) != nil: // D988: the head follows a held round whose computer doesn't answer
		if r := keepAwayRun(k); r.Computer != "" {
			return a.L.T("keep.beat.away", r.Computer)
		}
		return a.L.T("keep.beat.awayShort")
	case k.LookedAt != "": // D1069: it wakes on a change: it looked, and nothing new was there
		return a.L.T("keep.beat.looked", a.soon(store.ParseTime(k.LookedAt)))
	case k.NextAt != "":
		return a.L.T("keep.beat.next", a.soon(store.ParseTime(k.NextAt)))
	}
	for _, w := range k.Wakes {
		if w.Kind == "arrives" {
			return a.L.T("keep.beat.arrives")
		}
	}
	return ""
}

// keepHidden are the tasks On hand stands under their Keep (never in 在做 or
// 在等); one that waits for the person stays in 等你, its row naming the Keep, and a piece of work
// handed to it is in 进行中 while it is on its way (D1122).
func (a *App) keepHidden() map[string]bool {
	out := map[string]bool{}
	if a.S.OnHand == nil {
		return out
	}
	for _, k := range a.S.OnHand.Keeps {
		for _, id := range k.TaskIDs {
			task := a.S.Task(id)
			if task != nil && (a.waitsForYou(task) || handedTo(&k, id) && a.onTheWay(task)) {
				continue
			}
			out[id] = true
		}
	}
	return out
}

// waitsForYou is a task that stands in 等你: it asks, it failed, its wait
// stopped, or its PR can merge (the merge is the person's, D508).
func (a *App) waitsForYou(task *store.Task) bool {
	// D915: under core's truth, its needs-you list (the count) says it.
	if needs, ok := a.needsUnderTruth(task); ok {
		return needs
	}
	att := task.Attention()
	if att == protocol.NeedsYou {
		return true
	}
	// D517: a stop, a failure or a PR to merge, until the person has looked at it.
	if _, _, mending := mendingOf(task); mending || a.looked(task) {
		return false
	}
	if att == protocol.Failed || a.stoppedWait(task) {
		return true
	}
	if pr, _, stands := prRow(task); pr != nil && stands == "needs" {
		return true
	}
	return false
}

func keepPRNum(pr string) string {
	if i := strings.LastIndex(pr, "#"); i >= 0 {
		return pr[i:]
	}
	return ""
}

func (a *App) keepDot(c *ui.Context, at string, size float32) {
	t := a.T
	col := t.Line2
	switch at {
	case "work":
		col = t.Working.Dot
	case "you":
		col = t.NeedsYou.Dot
	case "ready":
		col = t.Done.Dot
	}
	ui.Box(c.Key("dot")).Size(size, size).Radius(size / 2).Background(col).Shrink(0).AccessHidden(true)
}

// keepRunWords is a round at work in words, and its ink: moving, resting on its
// own wait, or its computer away (D988).
func (a *App) keepRunWords(r *protocol.KeepItemRun) (string, ui.Color) {
	t := a.T
	switch r.State {
	case "resting":
		return a.L.T("keep.item.waits"), t.Waiting.Ink
	case "away":
		if r.Computer != "" {
			return a.L.T("keep.item.away", r.Computer), t.Waiting.Ink
		}
		return a.L.T("keep.item.awayHere"), t.Waiting.Ink
	}
	return a.L.T("keep.item.work"), t.Working.Ink
}

// keepItemWords is where an item stands, in words, and its ink.
func (a *App) keepItemWords(x protocol.KeepItem) (string, ui.Color) {
	t := a.T
	switch {
	case x.At == "ready":
		return a.L.T("keep.item.ready"), t.Done.Ink
	case x.At == "you" && x.Yours != "":
		return x.Yours, t.NeedsYou.Ink
	case x.At == "you":
		return a.L.T("keep.item.you"), t.NeedsYou.Ink
	case x.Said != nil:
		return a.prStandsWords(*x.Said, "", x.PR), t.Working.Ink
	case x.Run != nil:
		return a.keepRunWords(x.Run)
	case x.At == "work":
		return a.L.T("keep.item.work"), t.Working.Ink
	}
	return a.L.T("keep.item.rest"), t.InkMuted
}

// keepRunOf is the round at work an Auto's row speaks for: its first held item
// with a live round (D988), else nil.
func keepRunOf(k *protocol.KeepSheet) *protocol.KeepItemRun {
	for i := range k.Items {
		if k.Items[i].Run != nil {
			return k.Items[i].Run
		}
	}
	return nil
}

// keepRunTask is that round's task.
func keepRunTask(k *protocol.KeepSheet) string {
	for i := range k.Items {
		if k.Items[i].Run != nil {
			return k.Items[i].TaskID
		}
	}
	return ""
}

func (a *App) keepSheetByID(id string) *protocol.KeepSheet {
	if a.S.OnHand == nil {
		return nil
	}
	for i := range a.S.OnHand.Keeps {
		if a.S.OnHand.Keeps[i].ID == id {
			return &a.S.OnHand.Keeps[i]
		}
	}
	for i := range a.S.Follows { // D1153: a task's rounds have the same page
		if a.S.Follows[i].ID == id {
			return &a.S.Follows[i]
		}
	}
	return nil
}

// keepPage is a Keep's own page, in the board's place: a reading column and,
// from 1120, a side column of 320.
func (a *App) keepPage(c *ui.Context, w float32) {
	t := a.T
	ks := &a.oh.keep
	if ks.open == autosID { // D1153
		a.autosPage(c, w)
		return
	}
	sheet := a.keepSheetByID(ks.open)
	k := a.S.KeepPages[ks.open]
	// The page follows On hand: asked again when its sheet changed, one ask at a time; an ask
	// not answered (sent before the home's welcome, or lost) is asked again after keepAskWait.
	sig := a.keepSig(ks.open)
	if (sig != ks.sig || (k == nil && !ks.answered)) && a.S.Welcomed && (!ks.pending || time.Since(ks.askedAt) > keepAskWait) {
		a.askKeep(sig)
	}
	a.keepEditSync(ks.open)
	if k == nil {
		msg := a.L.T("keep.loading")
		if sheet == nil {
			msg = a.L.T("keep.gone")
		}
		uiText(c.Key("keep-loading"), msg).FontSize(t.MD).TextColor(t.InkMuted).Margin(t.S6, 0)
		return
	}
	// D620: a URL the home revealed to this page (a partner turned it on, or the page was
	// asked for again); it is shown once, in the doorbell row.
	if k.Bell != nil && k.Bell.URL != "" {
		ks.bellURL = a.bellURL(k.Bell.URL)
	}
	// D533, D1026: two columns while the reading column keeps 520 beside the rules card (256 to
	// 320); narrower, the rules go under the body. 1150, the common laptop window, has two.
	wide := w >= keepTwoColMin
	mainW, sideW := w, w
	if wide {
		sideW = max(256, min(320, w*0.34))
		mainW = w - sideW - t.S6
	}
	a.oh.keep.sideW = sideW
	body := func() {
		ui.Column(c.Key("keep-main")).Width(mainW).Shrink(1).MinWidth(0).Gap(4).Children(func() { a.keepMain(c, k, mainW) })
		ui.Column(c.Key("keep-side")).Width(sideW).Shrink(0).Gap(4).Children(func() {
			a.keepH2(c, "how", a.L.T("keep.how"))
			a.keepRules(c, k)
		})
	}
	if !wide {
		// D535: narrow, the way back is the header's breadcrumb too.
		ui.Column(c.Key("keep-page")).Width(w).Gap(4).Children(body)
		return
	}
	ui.Row(c.Key("keep-page")).Width(w).Gap(t.S6).AlignItems(ui.Start).Children(body)
}

func (a *App) keepH2(c *ui.Context, key, s string) { a.secHead(c, key, s) }

func (a *App) keepCard(c *ui.Context, key string, w float32, body func()) {
	t := a.T
	ui.Column(c.Key("kcard:"+key)).Width(w).Radius(16).Background(t.Surface).Clip().
		Shadow(0, 2, 0, 0, t.Line).Shadow(0, 6, 14, -10, t.Ink.Alpha(0.16)).Children(body)
}

func (a *App) keepMain(c *ui.Context, k *protocol.KeepPage, w float32) {
	t := a.T
	ui.Row(c.Key("ph")).Gap(18).AlignItems(ui.Start).Margin(0, 0, 12, 0).Children(func() {
		a.keepMarkIn(c, "page", k.Life, 64, k.Running)
		ui.Column(c.Key("tx")).Gap(2).Grow(1).Shrink(1).MinWidth(0).Children(func() {
			kick := a.L.T("keep.kicker", a.ownerName(k.Persona))
			if !k.IsAuto() {
				kick = a.L.T("auto.follow.kicker")
			}
			uiText(c.Key("kick"), kick).FontSize(t.SM).FontWeight(600).TextColor(t.InkMuted)
			uiText(c.Key("title"), noOrphan(k.Title)).FontSize(t.XXL).FontWeight(800).TextColor(t.Ink).LineHeight(1.2).Margin(2, 0, 8, 0)
			ui.Row(c.Key("life")).Gap(8).Wrap().Children(func() {
				life := tagPlain
				if k.Life == "on" {
					life = tagOn
				}
				a.tag(c, "life", a.L.T("keep.life."+k.Life), life)
				if k.Asks > 0 {
					a.tag(c, "asks", a.L.T("keep.asks", k.Asks), tagNeeds)
				}
				// D650: the head says its end and its rounds beside since.
				if e := a.keepEndWords(&k.KeepSheet); e != "" {
					a.tag(c, "end", e, tagPlain)
				}
				if k.RoundsRun > 0 {
					a.tag(c, "rounds", a.L.T("keep.rounds.n", k.RoundsRun), tagPlain)
				}
				a.tag(c, "since", a.L.T("keep.since", a.when(store.ParseTime(k.Since))), tagPlain)
				if k.Run == "perItem" && k.Week > 0 {
					a.tag(c, "week", a.L.T("keep.week", k.Week), tagPlain)
				}
			})
		})
	})
	// 在等你: its tasks' questions, answered in place (the same card as in 等你).
	// Its tasks' questions: its items', and its own loop's (D519), each once.
	var asking []*store.Task
	seen := map[string]bool{}
	ids := append([]string{}, k.TaskIDs...)
	for _, x := range k.Items {
		ids = append(ids, x.TaskID)
	}
	for _, id := range ids {
		if task := a.S.Task(id); task != nil && !seen[id] && a.S.PendingDecision(task.ID) != nil {
			seen[id] = true
			asking = append(asking, task)
		}
	}
	// D1221: a change to what it is told, or to how it runs, has no task: it is asked here too.
	var own []*store.DecisionState
	for _, d := range a.S.OpenDecisions() {
		if d.Keep != nil && d.Keep.ID == k.ID && (d.Keep.Ask == "words" || d.Keep.Ask == "set") {
			own = append(own, d)
		}
	}
	waiting := func() {
		a.keepH2(c, "waiting", a.L.T("keep.waiting"))
		prev := a.oh.listW
		a.oh.listW = w
		// The asks share the board's card gap: S5, the air a card's ledge needs.
		ui.Column(c.Key("keep-asking")).Gap(t.S5).Children(func() {
			for _, d := range own {
				a.decisionCard(c.Key("own:"+d.DecisionID), d, "")
			}
			for _, task := range asking {
				a.needsCard(c.Key("ask:"+task.ID), task)
			}
		})
		a.oh.listW = prev
	}
	// D1221: a change to the Auto itself is asked before what it is told now.
	if len(own) > 0 {
		waiting()
		ui.Box(c.Key("own-gap")).Height(t.S3)
	}
	a.keepSaid(c, k, w)
	// D890: 准备好了吗 / Ready check.
	a.keepReady(c, k, w)
	if len(own) == 0 && len(asking) > 0 {
		waiting()
	}
	// A Keep in rounds is its one task, never an item: it holds something
	// only when that task keeps a PR open (D519). A helper's page groups its
	// hand-offs by state (D609).
	if k.Run != "same" || len(k.Items) > 0 || k.Handoffs != nil {
		a.keepH2(c, "holding", a.L.T("keep.holding"))
		a.keepHandoffGroups(c, k, w)
	}
	a.keepH2(c, "rounds", a.L.T("keep.rounds"))
	if len(k.Rounds) == 0 {
		uiText(c.Key("rounds-none"), a.L.T("keep.rounds.none")).FontSize(t.SM).TextColor(t.InkMuted).Padding(14, 16).Radius(16).Background(t.SurfaceSunken).Width(w)
	} else {
		a.keepCard(c, "rounds", w, func() { a.keepRounds(c, k, w) })
	}
	if k.Life == "on" || k.Life == "paused" {
		a.keepTalk(c, k, w)
	}
}

// keepActLine is the one-line why under a held row of 手上的事: on the row's body text edge
// (52 from the card's left, its own padding), so a failure or a timeout reads as the row's line,
// never as text outside the card.
func (a *App) keepActLine(c *ui.Context, key string, w float32) {
	if a.actBusy(key) || a.actErr(key) == "" {
		return
	}
	ui.Box(c.Key("actwhybox:"+key)).Width(w).Padding(0, 16, 10, 52).Children(func() { a.actLine(c, key) })
}

func (a *App) keepItemRow(c *ui.Context, x protocol.KeepItem, w float32, first bool) {
	t := a.T
	key := x.TaskID
	if x.PR != "" {
		key = x.PR
	}
	r := ui.Row(c.Key("it:"+key)).Width(w).Gap(12).Padding(14, 16).AlignItems(ui.Start)
	if !first {
		r.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft)
	}
	r.Children(func() {
		ui.Box(c.Key("dw")).Size(24, 20).Shrink(0).Padding(5, 0, 0, 6).Children(func() { a.keepDot(c, x.At, 12) })
		ui.Column(c.Key("b")).Gap(3).Grow(1).Shrink(1).MinWidth(0).Children(func() {
			ui.Row(c.Key("t")).Gap(6).Wrap().Children(func() {
				if n := keepPRNum(x.PR); n != "" && !strings.Contains(x.Title, n) {
					uiText(c.Key("pr"), n).FontSize(t.MD).FontWeight(700).TextColor(t.Ink)
				}
				uiText(c.Key("title"), noOrphan(x.Title)).FontSize(t.MD).FontWeight(600).TextColor(t.Ink).LineHeight(a.leading(1.4)).Shrink(1)
			})
			text, ink := a.keepItemWords(x)
			uiText(c.Key("st"), keepWords(autospace(text))).FontSize(t.SM).TextColor(ink).LineHeight(a.leading(1.5))
			// D624: the facts a board used to show (CI, draft, a conflict or changes, the head)
			// stand on the row through the same words On hand uses, each its own element.
			fs := []string{}
			if x.Said != nil {
				fs = append(fs, a.prFacts(*x.Said)...)
			}
			// D661: another holder of the same PR (作者… / 复审… / 交给…) is a fact on the
			// row too, never a row of its own.
			if task := a.S.Task(x.TaskID); task != nil && task.Card != nil {
				for _, h := range task.Card.Holders {
					if f := a.holderFact(h); f != "" {
						fs = append(fs, f)
					}
				}
			}
			if len(fs) > 0 {
				ui.Row(c.Key("facts")).Gap(t.S3).Wrap().MinWidth(0).Children(func() {
					for i, f := range fs {
						uiText(c.Key(fmt.Sprint("fact", i)), f).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5)).Shrink(1).MinWidth(0)
					}
				})
			}
		})
		// D715 (tapnow): while the row's tap is in flight its siblings cannot be tapped;
		// the pressed control stands for it, and the outcome (or the timeout) shows under the row.
		if !a.actBusy("release:"+key) && a.oh.keep.release != key {
			ui.Column(c.Key("acts")).Gap(2).Shrink(0).AlignItems(ui.End).Children(func() {
				if a.buttonFor(c, a.L.T("keep.item.task"), x.Title, btnText, t.ControlSM, t.Surface) {
					a.OpenTask(x.TaskID)
				}
				// D602: 不用跟了 / Stop following, asked in place under the row.
				if a.buttonFor(c, a.L.T("keep.item.release"), x.Title, btnText, t.ControlSM, t.Surface) {
					a.oh.keep.release = key
				}
			})
		}
	})
	if a.oh.keep.release == key || a.actBusy("release:"+key) {
		a.keepRelease(c, x, key, w)
	}
	a.keepActLine(c, "release:"+key, w)
}

func (a *App) keepItems(c *ui.Context, k *protocol.KeepPage, w float32) {
	for i, x := range k.Items {
		a.keepItemRow(c, x, w, i == 0)
	}
}

// D609: a hand-off's row in 手上的事: the task's own row once one has it; before that the item and
// who gave it; a returned or declined one carries why it came back. D602's actions stay on every
// row that has a task.
func (a *App) keepHandoffRow(c *ui.Context, k *protocol.KeepPage, h protocol.HandoffLine, w float32, first bool) {
	t := a.T
	title := strings.TrimSpace(h.Item.Title)
	if title == "" {
		title = h.Item.Ref
	}
	waiting := h.State == "given" || h.State == "unclaimed"
	key := h.TaskID
	if key == "" {
		key = h.Item.Ref
	}
	r := ui.Row(c.Key("ho:"+h.ID)).Width(w).Gap(12).Padding(14, 16).AlignItems(ui.Start)
	if !first {
		r.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft)
	}
	inTake := a.actBusy("take:" + h.ID)
	inRel := a.actBusy("release:"+key) || a.actBusy("withdraw:"+h.ID)
	r.Children(func() {
		at := "work"
		if waiting {
			at = "rest"
		}
		ui.Box(c.Key("dw")).Size(24, 20).Shrink(0).Padding(5, 0, 0, 6).Children(func() { a.keepDot(c, at, 12) })
		ui.Column(c.Key("b")).Gap(3).Grow(1).Shrink(1).MinWidth(0).Children(func() {
			ui.Row(c.Key("t")).Gap(6).Wrap().Children(func() {
				if n := keepPRNum(h.Item.Ref); n != "" && !strings.Contains(title, n) {
					uiText(c.Key("pr"), n).FontSize(t.MD).FontWeight(700).TextColor(t.Ink)
				}
				uiText(c.Key("title"), noOrphan(title)).FontSize(t.MD).FontWeight(600).TextColor(t.Ink).LineHeight(a.leading(1.4)).Shrink(1)
			})
			if waiting {
				a.facts(c, t.SM, t.InkMuted, h.Sender, a.when(store.ParseTime(h.GivenAt)))
				if h.OverCap > 0 {
					uiText(c.Key("cap"), keepWords(a.L.T("keep.handoff.overCap", h.OverCap))).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(a.leading(1.5))
				}
			} else {
				why := strings.TrimSpace(h.Why)
				if why == "" {
					why = strings.TrimSpace(h.Outcome)
				}
				if why != "" {
					words, _ := clipText(autospace(why), 240)
					uiText(c.Key("st"), keepWords(words)).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(a.leading(1.5))
				}
				if h.Answer != "" { // D1265: its end hasn't reached the one that gave it
					uiText(c.Key("answer"), keepWords(autospace(a.L.T("keep.handoff.answer."+h.Answer, h.Sender)))).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(a.leading(1.5))
				}
			}
		})
		// D715 (tapnow): while the row's tap is in flight its siblings cannot be tapped
		// and the pressed control stands busy at the row's end; the ask, when open, is the one
		// place to answer.
		if inTake {
			ui.Column(c.Key("acts")).Gap(2).Shrink(0).AlignItems(ui.End).Children(func() {
				a.actBusyControl(c, "take:"+h.ID, a.L.T("keep.handoff.taking"), title, t.ControlSM, t.Surface)
			})
		} else if !inRel && a.oh.keep.release != key {
			ui.Column(c.Key("acts")).Gap(2).Shrink(0).AlignItems(ui.End).Children(func() {
				if waiting {
					a.actHandoffButton(c, "take:"+h.ID, a.L.T("keep.handoff.take"), a.L.T("keep.handoff.taking"), title, t.ControlSM, t.Surface, "handoff_take", h.ID)
					if a.buttonFor(c, a.L.T("keep.item.release"), title, btnText, t.ControlSM, t.Surface) {
						a.oh.keep.release = key
					}
					return
				}
				if h.TaskID != "" && a.buttonFor(c, a.L.T("keep.item.task"), title, btnText, t.ControlSM, t.Surface) {
					a.OpenTask(h.TaskID)
				}
				if h.TaskID != "" && a.buttonFor(c, a.L.T("keep.item.release"), title, btnText, t.ControlSM, t.Surface) {
					a.oh.keep.release = key
				}
			})
		}
	})
	if waiting && (a.oh.keep.release == key || inRel) {
		a.keepHandoffRelease(c, h, key, title, w)
	} else if h.TaskID != "" && (a.oh.keep.release == key || inRel) {
		x := protocol.KeepItem{TaskID: h.TaskID, Title: title, At: "work"}
		if h.Item.Kind == "pr" {
			x.PR = h.Item.Ref
		}
		a.keepRelease(c, x, key, w)
	}
	a.keepActLine(c, "take:"+h.ID, w)
	which := "release:" + key
	if waiting {
		which = "withdraw:" + h.ID
	}
	a.keepActLine(c, which, w)
}

// keepHandoffRelease is 不用跟了's confirm on a hand-off nobody took: the same line as D602, with
// the record withdrawn and said back to its sender once (D616).
func (a *App) keepHandoffRelease(c *ui.Context, h protocol.HandoffLine, key, title string, w float32) {
	t := a.T
	ask := a.L.T("keep.handoff.release", h.To, shortTitle(title))
	ui.Box(c.Key("hrel:"+key)).Width(w).Padding(0, 16, 14, 52).Children(func() {
		if a.actBusy("withdraw:" + h.ID) {
			// D715 (tapnow): the tap landed; the busy control answers the frame.
			ui.Row(c.Key("releasing")).Gap(t.S3).MinHeight(t.ControlSM).AlignItems(ui.Center).Children(func() {
				uiText(c, ask).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.Ink).Grow(1).Basis(0).MinWidth(0)
				a.busyButton(c, a.L.T("keep.item.releasing"), title, t.ControlSM, t.Surface)
			})
			return
		}
		keep, goOn := a.confirmLine(c, "hrelease:"+key, ask, a.L.T("task.end.keep"), a.L.T("keep.item.release"), title)
		if keep {
			a.oh.keep.release = ""
			a.actDone("withdraw:" + h.ID)
		}
		if goOn {
			a.oh.keep.release = ""
			a.actHandoff("withdraw:"+h.ID, "handoff_withdraw", h.ID)
		}
	})
}

// D609: 手上的事 grouped by state: 等接手 first (who gave it and when), then 在做, then 退回了
// and 没接. Nothing is drawn for an empty group.
func (a *App) keepHandoffGroups(c *ui.Context, k *protocol.KeepPage, w float32) {
	t := a.T
	hs := k.Handoffs
	if hs == nil {
		if len(k.Items) == 0 {
			uiText(c.Key("holding-none"), a.L.T("keep.holding.none")).FontSize(t.SM).TextColor(t.InkMuted).Padding(14, 16).Radius(16).Background(t.SurfaceSunken).Width(w)
			return
		}
		a.keepCard(c, "items", w, func() { a.keepItems(c, k, w) })
		return
	}
	seen := map[string]bool{}
	for _, h := range hs {
		// A done record's task may still carry an open PR (D508/D602): it stays in 在做 as that item.
		if h.TaskID != "" && h.State != "done" {
			seen[h.TaskID] = true
		}
	}
	var legacy []protocol.KeepItem
	for _, x := range k.Items {
		if !seen[x.TaskID] {
			legacy = append(legacy, x)
		}
	}
	groups := []struct {
		key  string
		rows []protocol.HandoffLine
	}{
		{"waiting", nil}, {"working", nil}, {"returned", nil}, {"declined", nil},
	}
	for _, h := range hs {
		switch h.State {
		case "given", "unclaimed":
			groups[0].rows = append(groups[0].rows, h)
		case "taken":
			groups[1].rows = append(groups[1].rows, h)
		case "returned":
			groups[2].rows = append(groups[2].rows, h)
		case "declined":
			groups[3].rows = append(groups[3].rows, h)
		}
	}
	any := len(legacy) > 0
	for _, g := range groups {
		if len(g.rows) > 0 {
			any = true
		}
	}
	if !any {
		uiText(c.Key("holding-none"), a.L.T("keep.holding.none")).FontSize(t.SM).TextColor(t.InkMuted).Padding(14, 16).Radius(16).Background(t.SurfaceSunken).Width(w)
		return
	}
	// D616: one card for 手上的事, its group heads inside it and the rows on the card's hairline.
	a.keepCard(c, "handoffs", w, func() {
		firstGroup := true
		for _, g := range groups {
			rows := g.rows
			if len(rows) == 0 && !(g.key == "working" && len(legacy) > 0) {
				continue
			}
			a.secHeadIn(c, g.key, a.L.T("keep.holding."+g.key), firstGroup)
			firstGroup = false
			for i, h := range rows {
				a.keepHandoffRow(c, k, h, w, i == 0)
			}
			if g.key == "working" {
				for i, x := range legacy {
					a.keepItemRow(c, x, w, len(rows) == 0 && i == 0)
				}
			}
		}
	})
}

// keepRelease is 不用跟了's one line under a held item (D602): a finished
// task lets its PR go (it stays open on GitHub); one still at work is put
// down with it. Core's end does either.
func (a *App) keepRelease(c *ui.Context, x protocol.KeepItem, key string, w float32) {
	t := a.T
	ask := a.L.T("keep.item.release.open", shortTitle(x.Title))
	if task := a.S.Task(x.TaskID); task != nil && finished(task) {
		n := keepPRNum(x.PR)
		if n == "" {
			n = x.Title
		}
		ask = a.L.T("keep.item.release.done", n)
	}
	ui.Box(c.Key("rel:"+key)).Width(w).Padding(0, 16, 14, 52).Children(func() {
		if a.actBusy("release:" + key) {
			// D715 (tapnow): the tap landed; the ask left at once (a dismiss), the busy
			// control answers the frame, until the outcome that carries its id arrives.
			ui.Row(c.Key("releasing")).Gap(t.S3).MinHeight(t.ControlSM).AlignItems(ui.Center).Children(func() {
				uiText(c, ask).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.Ink).Grow(1).Basis(0).MinWidth(0)
				a.busyButton(c, a.L.T("keep.item.releasing"), x.Title, t.ControlSM, t.Surface)
			})
			return
		}
		keep, goOn := a.confirmLine(c, "release:"+key, ask, a.L.T("task.end.keep"), a.L.T("keep.item.release"), x.Title)
		if keep {
			a.oh.keep.release = ""
			a.actDone("release:" + key)
		}
		if goOn {
			a.oh.keep.release = ""
			a.actTask("release:"+key, x.TaskID, "end", nil)
		}
	})

}

func (a *App) keepRoundWoke(r protocol.KeepRound, k *protocol.KeepPage) string {
	switch r.Woke {
	case "arrival":
		if r.WokeWhat != "" {
			return a.L.T("keep.woke.arrival", r.WokeWhat)
		}
		return a.L.T("keep.woke.arrival.bare")
	case "change":
		// D560: what changed, as a sentence: a pull request's own change (from its wait's command), a
		// condition that came true in its own words, or new activity on what it watches.
		if r.WokePr != nil && r.WokePr.PR != "" {
			return a.L.T("keep.woke.pr."+r.WokePr.What, r.WokePr.PR)
		}
		if r.WokeWhat != "" && r.WokeMet {
			return a.L.T("keep.woke.met", r.WokeWhat)
		}
		if r.WokeWhat != "" {
			return a.L.T("keep.woke.change", r.WokeWhat)
		}
		return a.L.T("keep.woke.change.bare")
	case "now":
		return a.L.T("keep.woke.now")
	case "ring":
		// D620: the caller's label, as their words, never as an instruction.
		if r.WokeWhat != "" {
			return a.L.T("keep.woke.ring.about", r.WokeWhat)
		}
		return a.L.T("keep.woke.ring")
	case "first":
		return a.L.T("keep.woke.first")
	}
	if k.EveryMs > 0 {
		return a.L.T("keep.woke.every", a.rhythm(time.Duration(k.EveryMs)*time.Millisecond))
	}
	return a.L.T("keep.woke.time")
}

// keepRounds are its rounds, newest first. D519: each round is its time in
// the column, what woke it, what happened in one line to the person (the
// model's, once it read the report), how it ended, and 看细节 with the
// report as the task wrote it to Ducter and the way to its task. D550: every
// run of quiet rounds is one row, the work head (D530) the opened task folds
// them with; a click opens it in place, its rounds under it.
func (a *App) keepRounds(c *ui.Context, k *protocol.KeepPage, w float32) {
	t := a.T
	first := true
	line := func(key string) ui.Element {
		r := ui.Row(c.Key(key)).Width(w).Gap(12).Padding(11, 10, 11, 16).AlignItems(ui.Start)
		if !first {
			r.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft)
		}
		first = false
		return r
	}
	ks := &a.oh.keep
	draw := func(i int, r protocol.KeepRound) {
		if r.Woke == "edit" && r.Edit != nil {
			line(fmt.Sprint("rd", i)).Children(func() { a.keepEditRound(c, r) })
			return
		}
		at := store.ParseTime(r.At)
		id := r.At + "|" + r.TaskID
		open := ks.round == id
		// D711: an ask the page already shows in 待你处理 is said there; this row only says
		// 问了你, and its 详情 (or a tap) finds that card above (the door's own scroll and deepen).
		askShown := false
		if r.Waiting != nil && r.Waiting.DecisionID != "" {
			for _, d := range k.Decisions {
				if d == r.Waiting.DecisionID {
					askShown = true
				}
			}
		}
		row := line(fmt.Sprint("rd", i))
		if askShown {
			row.Cursor(ui.CursorPointer)
		}
		row.Children(func() {
			a.timeCol(c, "t", at)
			ui.Column(c.Key("b")).Gap(2).Grow(1).Shrink(1).MinWidth(0).Children(func() {
				uiText(c.Key("why"), a.keepRoundWoke(r, k)).FontSize(t.XS).TextColor(t.InkMuted)
				// D711: a run waiting for the person says 等你 and what it asks, once — unless
				// that ask stands in 待你处理 on this page already.
				if r.Waiting != nil && !askShown {
					waiting := a.L.T("keep.round.waiting.bare")
					if r.Waiting.Question != "" {
						waiting = a.L.T("keep.round.waiting", r.Waiting.Question)
					}
					e := uiText(c.Key("waiting"), keepWords(autospace(waiting))).FontSize(t.SM).TextColor(t.NeedsYou.Ink).LineHeight(a.leading(1.5))
					e.FontWeight(600)
				}
				if r.Did != "" {
					uiText(c.Key("did"), keepWords(autospace(r.Did))).FontSize(t.SM).TextColor(t.Ink).LineHeight(a.leading(1.5))
				}
				if open {
					ui.Column(c.Key("detail")).Gap(4).Margin(6, 0, 0, 0).AlignItems(ui.Start).Children(func() {
						if r.Report != "" {
							uiText(c.Key("rep"), keepWords(autospace(r.Report))).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(a.leading(1.55)).
								Padding(10, 12).Radius(t.RadiusSM).Background(t.SurfaceSunken)
						}
						if r.TaskID != "" {
							a.textRow(c, t.ControlSM).Children(func() {
								if a.buttonFor(c, a.L.T("keep.item.task"), k.Title, btnText, t.ControlSM, t.Surface) {
									a.OpenTask(r.TaskID)
								}
							})
						}
					})
				}
			})
			ui.Column(c.Key("end")).Gap(2).AlignItems(ui.End).Shrink(0).Children(func() {
				out, ink, bold := a.L.T("keep.round."+r.Spoke), t.InkMuted, false
				switch {
				case r.State == "running":
					out = a.L.T("keep.round.running")
				case r.State == "failed":
					out, ink = a.L.T("keep.round.failed"), t.Failed.Ink
				case r.State == "skipped":
					out = a.L.T("keep.round.skipped")
				case r.Spoke == "asked":
					ink, bold = t.NeedsYou.Ink, true
				case r.Spoke == "told":
					ink, bold = t.InkSoft, true
				}
				e := uiText(c.Key("out"), out).FontSize(t.XS).TextColor(ink).SingleLine()
				if bold {
					e.FontWeight(700)
				}
				// D619: a round whose task answered a sender over Bridge says who has read it.
				if rc := a.receiptText(a.S.TaskReceipt(r.TaskID)); rc != "" {
					uiText(c.Key("rc"), rc).FontSize(t.XS).TextColor(t.InkMuted).SingleLine()
				}
				if askShown {
					if a.quietButton(c, "detask", a.L.T("keep.round.details"), "", false, 1) {
						a.askDoor(r.TaskID)
					}
				} else if r.Report != "" {
					chev := 1
					if open {
						chev = 2
					}
					if a.quietButton(c, "det", a.L.T("keep.round.details"), "", false, chev) {
						if open {
							ks.round = ""
						} else {
							ks.round = id
						}
					}
				}
			})
		})
		if askShown && row.Clicked() {
			a.askDoor(r.TaskID)
		}
	}
	for _, f := range foldKeepRounds(k.Rounds) {
		if f.round != nil {
			draw(f.idx, *f.round)
			continue
		}
		id := "q" + f.to
		if f.kind == "skipped" {
			id = "k" + f.to
		}
		open := ks.quiet[id]
		from, to := keepSpan(a.L.Lang, f.from, f.to, a.Now())
		// D711: a run of skipped rounds is one row with its reason (上一轮还
		// 在跑，这次没跑), never one row an hour; D550: a quiet run keeps its words.
		var words string
		if f.kind == "skipped" {
			reason := ""
			if len(f.fold) > 0 {
				reason = f.fold[0].Did
			}
			words = a.L.T("keep.fold.skipped", len(f.fold), reason, from, to)
		} else {
			words = a.L.T("loop.quiet", len(f.fold), from, to)
		}
		row := ui.Row(c.Key(id)).Width(w).MinHeight(44).Padding(0, 10, 0, 16).AlignItems(ui.Center)
		if !first {
			row.BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft)
		}
		first = false
		row.Children(func() {
			ui.Column(c.Key("h")).Grow(1).MinWidth(0).Children(func() {
				if a.workHead(c, id, words, 0, false, open) {
					if ks.quiet == nil {
						ks.quiet = map[string]bool{}
					}
					ks.quiet[id] = !open
				}
			})
		})
		if open {
			for j, q := range f.fold {
				draw(f.idxs[j], q)
			}
		}
	}
}

// askDoor (D711): a round's 详情 for an ask this page already shows in 待你处理 — the
// card above is scrolled to and deepens once (the door's own find), never said twice here.
func (a *App) askDoor(taskID string) {
	a.door = doorState{last: a.door.last, target: "t:" + taskID, at: a.Now(), scroll: true}
}

// keepSendWait is how long the talk box waits for the home to have the
// words before it gives them back.
const keepSendWait = 10 * time.Second

// keepTalk is the talk box under the rounds (D519): the conversation's
// composer, the same card and round send. What is typed goes to the partner
// with the Keep attached (keep_change changes it). Sending: the words wait
// greyed, the send pressed in, until the home has them; then the box
// empties and one line says the partner has it.
func (a *App) keepTalk(c *ui.Context, k *protocol.KeepPage, w float32) {
	t := a.T
	ks := &a.oh.keep
	example := a.L.T("keep.talk.at")
	switch {
	case k.Run == "perItem":
		example = a.L.T("keep.talk.helper")
	case k.EveryMs > 0:
		example = a.L.T("keep.talk.every")
	}
	if ks.sending != "" {
		got := false
		for _, e := range a.S.Channel {
			if e.User != nil && e.User.ClientID == ks.sending {
				got = true
				break
			}
		}
		if got || time.Since(ks.sentAt) > keepSendWait {
			ks.sending = ""
			if got {
				ks.said, ks.told = "", k.ID
			}
		}
	}
	ph := a.L.T("keep.talk", example)
	ui.Column(c.Key("talk")).Width(w).Gap(t.S2).Margin(22, 0, 0, 0).Children(func() {
		ui.Row(c).Width(w).Children(func() {
			a.composerBox(c, composerOpts{
				key: "keep-talk", draft: &ks.said, placeholder: ph, label: ph, lines: 4, sending: ks.sending != "", focus: ks.focus,
				onSend: func(text string) bool {
					text = strings.TrimSpace(text)
					if text == "" {
						return false
					}
					ks.sending, ks.sentAt, ks.told = fmt.Sprintf("m%dkeep", time.Now().UnixNano()), time.Now(), ""
					a.send(protocol.KeepSay{T: "send", Text: text, ClientID: ks.sending, Keep: k.ID})
					return false // the words stay, greyed, until the home has them
				},
			})
		})
		ks.focus = false
		if ks.told == k.ID && ks.said == "" {
			uiText(c.Key("told"), a.L.T("keep.talk.sent", a.ownerName(k.Persona))).FontSize(t.SM).TextColor(t.InkMuted).Padding(0, t.S5).Role(ui.RoleStatus)
		}
	})
}

// keepAwayRun is a held round whose computer doesn't answer, while the Auto is on and no round runs (D988).
func keepAwayRun(k *protocol.KeepSheet) *protocol.KeepItemRun {
	if k.Life != "on" || k.Running {
		return nil
	}
	for i := range k.Items {
		if r := k.Items[i].Run; r != nil && r.State == "away" {
			return r
		}
	}
	return nil
}
