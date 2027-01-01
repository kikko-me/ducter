package views

import (
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/markdown"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/remote"
	"github.com/wey-gu/ducter/apps/desktop/internal/say"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

const convWidth = 760

// row is one row of the conversation's list: an entry, or a message sent
// and not yet echoed.
type row struct {
	entry   *store.Entry
	pending *pendingMsg
	// presence is the partner at work while the user waits (D104).
	presence bool
	// wait, on the presence row, is what it is waiting on when no reply is (D587): the partner
	// putting a finished result ("result") or a task's question ("relay") into its own words,
	// for every living message at once; waitFor is the soonest one's time left.
	wait    string
	waitFor time.Duration
}

func (a *App) rows() []row {
	echoed := map[string]bool{}
	var rows []row
	for _, e := range a.S.Channel {
		if e.User != nil && e.User.ClientID != "" {
			echoed[e.User.ClientID] = true
		}
		if e.Decision != nil && (a.S.DecisionShownInLiving(e.Decision.DecisionID) || a.pinnedCallQuestion(e.Decision.DecisionID) || a.S.Retried(e.Decision.DecisionID)) {
			continue
		}
		// A Noted line lives in the Details of the reply it belongs to (D104).
		if e.Noted != nil {
			continue
		}
		rows = append(rows, row{entry: e})
	}
	// D470: a request the partner's own next words already say gives way to one quiet origin line over them.
	{
		es := make([]*store.Entry, 0, len(rows))
		for _, r := range rows {
			es = append(es, r.entry)
		}
		a.peerSpoken, a.peerOrigin = spokenPeers(es, a.peerAsked)
	}
	// A task's chip shows once: under the newest message about it.
	a.chipOwner = map[string]int64{}
	// One voice: once the partner's result message is in, the living
	// message no longer repeats that task's done line.
	a.resultShown = map[string]bool{}
	for _, r := range rows {
		if e := r.entry; e.AI != nil && e.AI.ReplyTo != 0 {
			for _, id := range a.tasksOfReply(e.AI.ReplyTo) {
				if t := a.S.Task(id); t != nil && finished(t) {
					a.resultShown[id] = true
				}
			}
		}
	}
	a.livingNewest = map[string]int64{}
	for _, r := range rows {
		if e := r.entry; e.Living != nil {
			for _, it := range e.Living.Items {
				a.livingNewest[livingKey(it)] = max(a.livingNewest[livingKey(it)], e.FirstSeq)
			}
		}
	}
	kept := rows[:0]
	var wait string
	var waitFor time.Duration
	hidden := map[int64]bool{}
	for _, r := range rows {
		if e := r.entry; e.Living != nil && len(a.livingItems(e)) == 0 {
			continue
		}
		// D587: what the partner is still putting into words, in every living message, waits as
		// one line at the conversation's end; a message holding nothing else is not drawn yet.
		k, w, all := a.entryWait(r.entry)
		if k != "" && (wait == "" || (k == "result" && wait == "relay")) {
			wait = k
		}
		if w > 0 && (waitFor == 0 || w < waitFor) {
			waitFor = w
		}
		if all {
			hidden[r.entry.FirstSeq] = true
		}
		kept = append(kept, r)
	}
	rows = kept
	for _, r := range rows {
		e := r.entry
		switch {
		case e.Job != nil && e.Job.Status != nil && e.Job.Status.TaskID != "":
			a.chipOwner[e.Job.Status.TaskID] = e.FirstSeq
		case e.AI != nil && (e.AI.ReplyTo != 0 || e.AI.AboutTask != "" || e.AI.By != nil):
			for _, id := range a.aiTasks(e) {
				a.chipOwner[id] = e.FirstSeq
			}
		case e.Living != nil:
			// The living message's done line is newer than the ack: the
			// action row moves there, then to the partner's own result.
			for _, it := range a.livingItems(e) {
				if it.Kind == "done" || it.Kind == "failed" {
					a.chipOwner[it.TaskID] = e.FirstSeq
				}
			}
		}
	}
	// D1209: what has nothing to say is no row (its gaps piled up as an
	// empty stretch between two messages).
	kept = rows[:0]
	for _, r := range rows {
		if !a.drawsNothing(r.entry) {
			kept = append(kept, r)
		}
	}
	rows = kept
	// D587: a message not drawn yet still holds its task's action row (none shows while the words
	// are coming; it lands under them).
	if len(hidden) > 0 {
		kept = rows[:0]
		for _, r := range rows {
			if !hidden[r.entry.FirstSeq] {
				kept = append(kept, r)
			}
		}
		rows = kept
	}
	keep := a.pending[:0]
	for i := range a.pending {
		if !echoed[a.pending[i].clientID] {
			keep = append(keep, a.pending[i])
		}
	}
	a.pending = keep
	for i := range a.pending {
		rows = append(rows, row{pending: &a.pending[i]})
	}
	// One figure at the end (D104, D587): the reply being thought of, else what is being put into words.
	if a.thinking() {
		rows = append(rows, row{presence: true})
	} else if wait != "" {
		rows = append(rows, row{presence: true, wait: wait, waitFor: waitFor})
	}
	return rows
}

// drawsNothing says whether the conversation has nothing to say for e:
// Ducter's own traffic with its tasks and helpers, a request the partner's
// words already say, a send that failed, a job's status its task's newer
// message took. Such an entry is no row at all: it takes no room, no time
// line, and never counts as something new (D1209). The web's twin is
// drawsNothing in apps/web/src/app.ts.
func (a *App) drawsNothing(e *store.Entry) bool {
	switch {
	case e.Peer != nil:
		p := e.Peer
		if !peerInConversation(p) {
			return true
		}
		if p.Direction == "in" && p.First {
			return false
		}
		g := a.S.Pings[e.Event.Seq]
		return a.peerSpoken[e.Event.Seq] || (p.State == "ping" && g != nil && g.Told) || (p.Direction == "in" && a.peerAsked(p.MessageID))
	case e.Words != nil:
		now := a.S.WordsSends[e.Words.CallID]
		if now == nil {
			now = e.Words
		}
		return now.State == "failed"
	case e.Decision != nil:
		return a.S.Decisions[e.Decision.DecisionID] == nil
	case e.Job != nil && e.Job.Ack == nil:
		if e.Job.Status == nil {
			return true
		}
		task := a.S.Task(e.Job.Status.TaskID)
		return task != nil && task.Title() != "" && a.chipOwner[task.ID] != e.FirstSeq && len(a.notedFor(e)) == 0
	}
	return false
}

// conversation is the default zoom level: one partner, no machinery.
func (a *App) conversation(c *ui.Context) {
	t := a.T
	rows := a.rows()
	if a.lens != nil && a.lens.persona != a.shownPartnerID() {
		a.lens = nil // a lens is one partner's subject: a switch leaves it
	}
	// D722 — the subject lens: keep this subject's rows, fold every other (or unknown-
	// subject) row to a count in place, never removed and never reordered.
	skip := make([]bool, len(rows))
	folds := map[int]int{}
	if a.lens != nil {
		for i := range rows {
			e := rows[i].entry
			skip[i] = e == nil || !a.lens.thread[e.FirstSeq]
		}
		n := 0
		for i := range rows {
			if !skip[i] {
				continue
			}
			n++
			if i == len(rows)-1 || !skip[i+1] {
				folds[i] = n
				n = 0
			}
		}
	}
	a.noteRows(rows)     // D236: for the jump and the answer tab
	a.landOpen(c, rows)  // D838: a hit or an imprint pages back to its message
	a.takePlanJump(c)    // D385: 看方案 from Tasks
	a.followBefore(rows) // D254: the divider, what is new since the reader left the end
	a.header(c)
	a.pinStrip(c)     // D381: what is pinned, under the bar
	a.appPins(c)      // D410: the pinned apps, one line of chips
	a.lensHead(c)     // D722: the chip that says which subject the conversation is showing
	a.keepCards(rows) // D1266: a card in view never leaves from under the eyes
	a.list.Key = func(i int) any {
		if i >= len(rows) {
			return i
		}
		if p := rows[i].pending; p != nil {
			return "p:" + p.clientID
		}
		if rows[i].presence {
			return "presence"
		}
		return rows[i].entry.FirstSeq
	}
	a.list.FollowEnd = true
	if !c.Preferences().ReduceMotion {
		a.list.FollowAnimation = &ui.Smooth
	} else {
		a.list.FollowAnimation = nil
	}
	// Rhythm (D129): a run of one voice stacks 4 apart, other things the
	// same voice says sit 12 apart, and 16 where the turn passes.
	userTurn := func(i int) bool { return rows[i].pending != nil || (rows[i].entry != nil && rows[i].entry.User != nil) }
	// D254: the list and the pebble over its foot share one pane.
	a.readBack() // D305: the reply to a message sent by voice, read aloud
	// D541: each partner's list its own element, so the place a held
	// conversation comes back to is its own (the bar and the composer, outside it, stay).
	pane := ui.Column(c.Key("convpane:" + a.shownPartnerID())).Grow(1).MinHeight(0).ObserveInput(a.voiceObserve)
	a.toastsOver(pane) // D527: toasts centre over the conversation, beside the list of partners
	pane.Children(func() {
		ui.List(c, &a.list, len(rows), func(i int) {
			if skip[i] {
				if n := folds[i]; n > 0 {
					a.lensFold(c, n)
				}
				return
			}
			e := rows[i].entry
			var prev *store.Entry
			if i > 0 {
				prev = rows[i-1].entry
			}
			// A time line before the first message and wherever 15 minutes
			// passed, as a messaging app has (D104); the away divider is one.
			// D509: the row on top while older messages may still come keeps that look (its
			// time line, its gap) once they land above it, so the reader's line never moves.
			head := e != nil && a.olderHead(i, e)
			when := e != nil && (head || a.timeLineBefore(prev, e))
			top, join := float32(0), false
			switch {
			case head:
				top = t.S3
			case i == 0:
			case userTurn(i) != userTurn(i-1), !userTurn(i) && a.endsYours(rows[i-1]), prev != nil && prev.User != nil && len(a.cardsUnder(prev)) > 0: // D1167: an answer passes the turn too
				top = t.S4
			case !when && a.stacks(rows[i-1], rows[i]):
				top, join = t.S1, true
			default:
				top = t.S3
			}
			// D1209: written in a chat app: which one, over the first of a run.
			saidIn := e != nil && saidApp(e.User) != "" && (when || prev == nil || skip[i-1] || !samePlace(prev.User, e.User))
			if saidIn && join {
				top, join = t.S3, false
			}
			a.join = join
			ui.Row(c).Justify(ui.Center).Padding(top, 0, 0, 0).Children(func() {
				ui.Column(c).Grow(1).MaxWidth(convWidth).Children(func() {
					if p := rows[i].pending; p != nil {
						a.pendingRow(c, p)
						return
					}
					if r := rows[i]; r.presence && r.wait != "" {
						c.After(r.waitFor + 50*time.Millisecond)
						a.waitingRow(c, "wait", a.L.T("activity."+r.wait), "")
						return
					} else if r.presence {
						a.presenceRow(c)
						return
					}
					if e.FirstSeq == a.fl.divider && (e.AI == nil || e.AI.First == nil) { // D298: no "new" line over the first words
						a.newDivider(c)
					}
					if when {
						a.timeLine(c, a.whenOf(e.Event.TS))
					}
					// D722: the row above the card.
					a.bkPrevSeq = 0
					if i > 0 && rows[i-1].entry != nil {
						a.bkPrevSeq = rows[i-1].entry.FirstSeq
					}
					if saidIn {
						a.saidIn(c, e)
					}
					a.entry(c, e)
				})
			})
		}).Grow(1).Padding(t.S5, t.S5, t.S4, t.S5).Children(func() {
			if len(rows) == 0 && a.S.Welcomed && a.sw.to == "" { // D541: not before a switch is answered
				a.emptyConversation(c)
			}
		})
		a.landOpening(rows)
		a.wayBack(c, rows)
		a.olderWait(c) // D509: a page of older messages on its way
	})
	a.moreOlder(len(rows)) // D509: near the top, the page before
	// D527: the foot, the composer and all that sits over it, is one
	// column: toasts keep above its top.
	foot := ui.Column(c.Key("conv-foot")).Shrink(0)
	a.toastsAbove(foot)
	foot.Children(func() {
		a.firstResultLine(c)
		// One card at a time under the conversation: Ducter can't run in the
		// background, else a gentle ask, else the Terminal offer.
		if !a.linkLostNotice(c) && !a.backgroundLine(c) && !a.keyNoticeAboveComposer(c) && !a.askLine(c) {
			a.cliOfferLine(c)
		}
		a.callQuestionsAboveComposer(c) // D189 (5): someone is waiting on the line
		a.doorLine(c, rows)             // D535: 有 n 个待你处理 ›, while what waits is out of view
		a.composer(c)
	})
	a.readWhenSeen(c)
}

// emptyConversation is the first screen (D149): the partner says hello in
// its own name by the time of day, says what it can do for this person (or
// the one timely thing, for someone returning), and offers 3–4 things to
// say. A starter fills the composer; it never sends. Where Ducter lives is
// the header's 设备 / Devices: not repeated here.
func (a *App) emptyConversation(c *ui.Context) {
	t := a.T
	col := ui.Column(c.Key("empty")).Margin(ui.Auto).MaxWidth(640).Width(640).MaxWidthPercent(100).AlignItems(ui.Center)
	a.enter(c, col)
	col.Children(func() {
		a.helloAvatar(c, 168)
		ui.Column(c).Gap(t.S2).Margin(t.S3, 0, 0, 0).AlignItems(ui.Center).MaxWidth(520).Children(func() {
			hi := autospace(a.greeting())
			a.heading(c, hi, t.XXL).TextAlign(ui.Center).Label(hi)
			if f := a.S.First; f != nil && f.News != nil {
				a.helloNews(c, f.News)
				return
			}
			// What it can do, then its promise: a line each, never broken mid-thought.
			ui.Column(c).AlignItems(ui.Center).Children(func() {
				for _, s := range sentences(autospace(a.canLine())) {
					uiText(c, s).FontSize(t.LG).TextAlign(ui.Center).TextColor(t.InkSoft).LineHeight(leadingFor(s, 1.55)).Balance()
				}
			})
		})
		// D222: what is still on today, from the last look (never a new read).
		if f := a.S.First; f != nil && f.Today != nil {
			ui.Column(c).Margin(t.S3, 0, 0, 0).AlignItems(ui.Center).Children(func() { a.calTodayLine(c, f.Today) })
		}
		ui.Column(c).Gap(t.S3).Margin(t.S6, 0, 0, 0).AlignItems(ui.Stretch).Width(640).MaxWidthPercent(100).Children(func() {
			uiText(c, a.L.T("empty.try")).FontSize(t.XS).FontWeight(800).TextColor(t.InkMuted).LetterSpacing(0.5).Margin(0, 0, 0, 2)
			ui.Row(c).Wrap().Gap(t.S3).AlignItems(ui.Stretch).Children(func() {
				for n, text := range a.suggestions() {
					text := autospace(text)
					// A starter is a secondary button holding a sentence, two to a row.
					chip := ui.Row(c.Key(n+1)).Basis(260).Grow(1).MinHeight(64).Padding(t.S3, t.S4).Radius(t.RadiusMD).AlignItems(ui.Center).
						Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(text).Focusable()
					a.buttonLook(c, chip, btnSecondary, t.ControlLG, t.Surface)
					chip.Children(func() {
						uiText(c, text).FontSize(t.MD).LineHeight(leadingFor(text, 1.45)).Grow(1).MinWidth(0)
					})
					if chip.Clicked() {
						a.draft = unautospace(text)
						a.focusComposer = true
					}
				}
			})
		})
	})
}

// helloNews is the one timely thing for someone returning, in the
// partner's own bubble under its greeting, and the way to it.
func (a *App) helloNews(c *ui.Context, n *protocol.FirstNews) {
	t := a.T
	text := autospace(a.words(n.Words))
	r := t.BubbleRadius
	ui.Column(c).AlignItems(ui.Center).Gap(t.S2).Margin(t.S2, 0, 0, 0).Children(func() {
		ui.Column(c).Background(t.PartnerBubble).Padding(t.S2+2, t.S4).Radius(r[1], r[0], r[3], r[2]).MaxWidth(t.BubbleMeasure).Children(func() {
			uiText(c, text).FontSize(t.PartnerSize).LineHeight(leadingFor(text, 1.5)).TextColor(t.OnPartnerBubble)
		})
		if a.button(c, a.L.T("hello.news.open"), btnText, t.ControlSM, t.Bg) {
			if n.TaskID != "" {
				a.OpenTask(n.TaskID)
			} else {
				a.Route = RouteOnHand
			}
		}
	})
}

func (a *App) header(c *ui.Context) {
	t := a.T
	b := a.barBoard() // D497: the line under a partner's name speaks for that partner
	if a.Status == client.Connecting && a.S.Persona == "" {
		c.After(connectQuiet) // the quiet first second ends on its own
	}
	a.linkTick(c)
	a.placeBar(c, "conversation", RouteConversation, func() {
		// D270: two things, each its own way in. The face and the name open
		// the partner's own page (Settings › 伙伴; the visible way is the
		// gear at the bar's end, D262); the counts under the name open On
		// hand, narrowed to what they name when they name one thing. Each
		// tints on its own under the pointer, as the crumbs do; the face
		// never changes for the pointer (a face says what the partner is
		// doing, D77, D112).
		tint := t.SurfaceSunken.Mix(t.Chrome, 0.45)
		about := a.L.T("nav.partner.about", a.S.PersonaName)
		a.railToggle(c)  // D545: the list beside: narrower, hidden, back
		a.othersStack(c) // D545: hidden, the others' faces are the way back
		ui.Row(c.Key("who")).Gap(t.S3 - 2).AlignItems(ui.Center).MinWidth(0).Children(func() {
			// The clay partner, 44 points: it breathes and blinks (D77).
			face := ui.Box(c.Key("who-face")).Shrink(0).Cursor(ui.CursorPointer).AccessHidden(true).Tooltip(about)
			a.lookAround(c, face) // D290: it glances round as you come back
			// D497: with more than one partner, the figure is in its own clay (theme.UseLook).
			face.Children(func() { a.partnerFace(c, "bar", a.presence(c), 44) })
			ui.Column(c).Gap(0).MinWidth(0).Children(func() {
				name := uiText(c.Key("who-name"), a.S.PersonaName).FontSize(barText).FontWeight(600).TextColor(t.Ink).LineHeight(1.25).SingleLine().
					Padding(1, t.S1+2).Radius(t.RadiusXS).Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(spoken(a.L, a.L.T("nav.partner"), a.S.PersonaName)).
					Focusable().Tooltip(about).AlignSelf(ui.Start)
				if name.Hovered() || name.Pressed() || face.Hovered() || face.Pressed() {
					name.Background(tint)
				}
				if name.Clicked() || face.Clicked() {
					a.OpenPartner()
				}
				// The line keeps its height while it has nothing to say, so
				// the name never moves when it fills in (D262).
				ui.Box(c).MinHeight(t.XS*1.5 + 2).Children(func() {
					words := a.summary(b)
					if f, ok := a.summaryFilter(b); ok && words != "" {
						// D291: each count its own element, spaced by a gap;
						// read aloud as a list.
						parts := a.countParts(b)
						if len(parts) == 0 {
							parts = []string{words}
						}
						// D535: 「n 个待你处理」 is a door of its own: it opens the next
						// item that waits (the question here, or On hand's row
						// focused); the rest of the line opens On hand.
						needs := ""
						if n := a.barNeeds(b); n > 0 {
							needs = a.L.T(oneKey("header.needs", n), n)
						}
						rest := parts[:0:0]
						for _, p := range parts {
							if p != needs {
								rest = append(rest, p)
							}
						}
						ui.Row(c.Key("who-line")).Gap(t.S1).AlignItems(ui.Center).Children(func() {
							if needs != "" {
								if a.countDoor(c, needs, tint) {
									a.openDoor(a.barDoorPartner())
								}
							}
							if len(rest) == 0 {
								return
							}
							l := ui.Row(c.Key("who-counts")).AlignItems(ui.Center).Padding(1, t.S1+2).Radius(t.RadiusXS).
								Cursor(ui.CursorPointer).Role(ui.RoleLink).Label(spoken(a.L, rest...)).Focusable().Tooltip(a.L.T("nav.onhand"))
							ink := t.InkMuted
							if l.Hovered() || l.Pressed() {
								l.Background(tint)
								ink = t.Ink
							}
							l.Children(func() {
								ui.Row(c).Gap(t.S3).AlignItems(ui.Center).AccessHidden(true).Children(func() {
									for _, p := range rest {
										uiText(c, p).FontSize(t.XS).TextColor(ink).SingleLine()
									}
								})
							})
							if l.Clicked() {
								if needs != "" {
									f = 0 // the line without its door names more than one thing
								}
								a.oh.filter, a.oh.focus = f, ""
								a.Route = RouteOnHand
								a.markRead()
							}
						})
						return
					}
					uiText(c, words).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Padding(1, t.S1+2)
				})
			})
		})
	}, nil)
}

// WaitingCount is how many things wait for the person (the header's
// "待你处理"), for the Dock badge while the window is closed.
func (a *App) WaitingCount() int {
	if !a.shown() {
		return 0
	}
	return a.needsAcross(a.S.Board())
}

// barFailed is how many of this board's tasks didn't work out, from the one
// truth (0 without it: the old split counts them in needs).
func (a *App) barFailed(b store.Board) int {
	if a.S.OnHand == nil || a.S.OnHand.Truth == nil {
		return 0
	}
	onBoard := map[string]bool{}
	for _, l := range b.Lanes {
		for _, x := range l {
			onBoard[x.ID] = true
		}
	}
	n := 0
	for _, it := range a.S.OnHand.Truth.Failed {
		if it.TaskID != "" && onBoard[it.TaskID] {
			n++
		}
	}
	return n
}

// summaryFilter is where the counts line leads (D270): ok when it says
// counts (not connecting, not offline), and the strip's filter (1–4) when it
// names one thing only, else 0 (the whole of On hand).
func (a *App) summaryFilter(b store.Board) (filter int, ok bool) {
	if a.Status == client.Connecting && a.S.Persona == "" || a.Status == client.Disconnected || a.link() != linkUp {
		return 0, false
	}
	n := [4]int{
		a.barNeeds(b),
		len(b.Lanes[store.LaneWorking]),
		len(b.Lanes[store.LaneWaiting]) + len(a.looseWaiters()),
		a.doneToday(b),
	}
	for i, v := range n {
		if v == 0 {
			continue
		}
		if filter != 0 {
			return 0, true
		}
		filter = i + 1
	}
	return filter, true
}

// connectQuiet is how long a launch says nothing about connecting.
const connectQuiet = time.Second

func (a *App) summary(b store.Board) string {
	// D520: a lost link is said quietly first (正在重新连上 hel…), plainly
	// after LongOutage; never by flicking to the counts between tries.
	if words := a.linkWords(); words != "" {
		return words
	}
	switch a.Status {
	case client.Connecting:
		if a.S.Persona == "" {
			// D262: the first second of a launch is quiet: the home on this
			// Mac answers well within it, so the line never flashes
			// 连接中… and then the counts.
			if a.firstFrame.IsZero() {
				a.firstFrame = a.Now()
			}
			if a.Now().Sub(a.firstFrame) < connectQuiet {
				return ""
			}
			return a.L.T("conn.connecting")
		}
	case client.Disconnected:
		return a.L.T("conn.offline", a.linkHome())
	}
	if parts := a.countParts(b); len(parts) > 0 {
		return spoken(a.L, parts...)
	}
	if a.thinking() {
		return a.L.T("header.summary.turn") // D1274: never "nothing on hand" while it works on what they just said
	}
	return a.L.T("header.summary.none")
}

// countParts is the counts line's facts, each said on its own (D291):
// what needs the user, what is being worked on, what came back.
func (a *App) countParts(b store.Board) []string {
	var parts []string
	// D435: nobody can answer until its own agent is back: said first, so a
	// message sent meanwhile is never met by silence alone.
	if h := a.brainHeld(); h != nil && h.Waits {
		if at := a.heldAt(h); at != "" {
			parts = append(parts, a.L.T("header.held", at))
		} else {
			parts = append(parts, a.L.T(heldSoon(h)))
		}
	}
	if n := a.barNeeds(b); n > 0 {
		parts = append(parts, a.L.T(oneKey("header.needs", n), n))
	}
	// #363: what didn't work out is said as Tasks' own head says it, never
	// "nothing on hand": the one truth keeps failures out of needs-you
	// (D661), so they are named apart (the old split counts them in needs).
	if n := a.barFailed(b); n > 0 {
		parts = append(parts, a.L.T("header.failed", n))
	}
	// Thinking is said where the reply will appear (the presence row,
	// D104), not here.
	if n := len(b.Lanes[store.LaneWorking]); n > 0 {
		parts = append(parts, a.L.T("header.working", n))
	}
	// What it waits for is felt here, not in the conversation (D104, D115).
	if n := len(b.Lanes[store.LaneWaiting]) + len(a.looseWaiters()); n > 0 {
		parts = append(parts, a.L.T("header.waiting", n))
	}
	if n := a.doneToday(b); n > 0 {
		parts = append(parts, a.L.T("header.done", n))
	}
	return parts
}

// thinking reports whether the partner is really working on the person's words: the home's own
// activity fact (D104), set when a partner turn starts and cleared when it ends. D712: never
// "the person just said something" — an answer to a task's own question wakes no turn, so nothing
// is being thought of; the card alone says 在做.
func (a *App) thinking() bool {
	for _, p := range a.pending {
		// D206: one whose picture didn't go up isn't with the partner yet.
		if !anyFailed(p.atts) {
			return true
		}
	}
	// D435: nobody can answer until its own agent is back: the messages
	// wait, it isn't thinking (the header says when).
	if h := a.brainHeld(); h != nil && h.Waits {
		return false
	}
	return a.S.Activity != nil
}

// doneToday is 今天做完 / Done today, the same count On hand's sentence,
// its strip and the menu bar say (D310).
func (a *App) doneToday(b store.Board) int {
	return store.DoneToday(b.Lanes[store.LaneDone], a.Now().Local())
}

// pendingRow is a message not echoed yet: its pictures (with the ring while
// they go up) and words; when a picture didn't go, one line with Retry, and
// nothing is lost.
func (a *App) pendingRow(c *ui.Context, p *pendingMsg) {
	t := a.T
	if len(p.atts) == 0 {
		a.userReplyBubble(c, p.text, true, nil, p.reply, "", quoteRefs(p.quotes), p.refs...)
		return
	}
	join := a.takeJoin()
	ui.Column(c).Gap(t.S1).AlignItems(ui.End).Children(func() {
		a.messageMedia(c, "p"+p.clientID, nil, p.atts, true, "conv")
		if p.text != "" || p.reply != nil || len(p.quotes) > 0 {
			a.join = join
			a.userReplyBubble(c, p.text, true, nil, p.reply, "", quoteRefs(p.quotes), p.refs...)
		}
		if anyFailed(p.atts) {
			ui.Row(c.Key("pfail:" + p.clientID)).Gap(t.S2).AlignItems(ui.Center).Children(func() {
				uiText(c, a.L.T("media.failed")).FontSize(t.XS).FontWeight(700).TextColor(t.Failed.Ink)
				if a.button(c, a.L.T("media.retry"), btnText, t.ControlSM, t.Bg) {
					a.retryPictures(p.atts)
				}
			})
		}
	})
}

// userBubble is the user's words in their bubble. D236: one that replies
// shows the imprint of what it replies to pressed into its top, the words
// under it: from core's ReplyRef once echoed (ref), from the composer's
// target while pending (still).
func (a *App) userBubble(c *ui.Context, text string, pending bool) {
	a.userReplyBubble(c, text, pending, nil, nil, "", nil)
}

func (a *App) userReplyBubble(c *ui.Context, text string, pending bool, ref *protocol.ReplyRef, still *replyTo, clientID string, quotes []protocol.QuoteRef, refs ...protocol.Ref) {
	t := a.T
	join := a.takeJoin()
	rt := a.takeReply()
	// D256: the pebble rests on the bubble's bottom line, left of it.
	row := ui.Row(c).Gap(a.pebbleGap()).AlignItems(ui.End)
	hov := rt != nil && row.Hovered()
	row.Children(func() {
		ui.Spacer(c)
		a.hoverCopy(c, rt, hov, -1) // D492
		a.hoverReply(c, rt, hov, -1)
		r := t.BubbleRadius
		tr := r[1]
		if join {
			tr = t.BubbleJoin
		}
		// D737: words with quotes: the words, then the quoted parts as chips under them.
		if ref == nil && still == nil && len(quotes) > 0 {
			b := ui.Column(c.Key("quoted")).Gap(t.S2).Padding(t.S2+2, t.S4-2).Radius(r[0], tr, r[2], r[3]).MaxWidth(t.BubbleMeasure).MaxWidthPercent(76).TransformOrigin(1, 0.5)
			b.Background(a.found(c, b, rt, t.UserBubble, t.Reply.FoundUser, 0.025))
			if pending {
				b.Opacity(0.7)
			}
			b.Children(func() {
				a.userWords(c, b, rt, text, refs)
				a.sentQuotes(c, "sent-quotes", quotes)
			})
			return
		}
		// D534: words with references: the chips stand where their names were typed.
		if ref == nil && still == nil && len(refs) > 0 {
			b := ui.Column(c.Key("refs")).Padding(t.S2+2, t.S4-2).Radius(r[0], tr, r[2], r[3]).MaxWidth(t.BubbleMeasure).MaxWidthPercent(76).TransformOrigin(1, 0.5)
			b.Background(a.found(c, b, rt, t.UserBubble, t.Reply.FoundUser, 0.025))
			if pending {
				b.Opacity(0.7)
			}
			b.Children(func() { a.wordsWithRefs(c, "w", text, refs, t.OnUserBubble, t.Bubble) })
			a.replyMenu(c, b, rt, text)
			return
		}
		if ref == nil && still == nil {
			b := uiText(c, autospace(text)).Selectable().CopyData(autospaceCopy).SelectionColor(t.Highlight).FontSize(t.Bubble).LineHeight(leadingFor(text, 1.5)).
				TextColor(t.OnUserBubble).Padding(t.S2+2, t.S4-2).Radius(r[0], tr, r[2], r[3]).
				MaxWidth(t.BubbleMeasure).MaxWidthPercent(76).TransformOrigin(1, 0.5)
			b.Background(a.found(c, b, rt, t.UserBubble, t.Reply.FoundUser, 0.025))
			a.replyMenu(c, b, rt, text)
			if pending {
				b.Opacity(0.7)
			}
			return
		}
		// The imprint is pressed into the bubble's top, 6 points in from its
		// sides and top; the words under it keep the bubble's own inset.
		b := ui.Column(c).Gap(imprintInset).Padding(imprintInset, imprintInset, t.S2+2, imprintInset).Radius(r[0], tr, r[2], r[3]).
			MaxWidth(t.BubbleMeasure).MaxWidthPercent(76).MinWidth(224).TransformOrigin(1, 0.5)
		b.Background(a.found(c, b, rt, t.UserBubble, t.Reply.FoundUser, 0.025))
		if pending {
			b.Opacity(0.7)
		}
		b.Children(func() {
			if ref != nil {
				a.sentImprint(c, "sent", ref, onUser, clientID)
			} else {
				a.imprint(c, "pending", still, still.quote, false, onUser, true, "")
			}
			if strings.TrimSpace(text) != "" {
				w := uiText(c, autospace(text)).Selectable().CopyData(autospaceCopy).SelectionColor(t.Highlight).FontSize(t.Bubble).LineHeight(leadingFor(text, 1.5)).
					TextColor(t.OnUserBubble).Padding(0, t.S4-2-imprintInset)
				a.replyMenu(c, w, rt, text)
			}
			if len(quotes) > 0 {
				ui.Column(c.Key("sent-quotes-in")).Padding(0, t.S4-2-imprintInset).MinWidth(0).Children(func() { a.sentQuotes(c, "sent-quotes", quotes) })
			}
		})
	})
}

func (a *App) entry(c *ui.Context, e *store.Entry) {
	t := a.T
	// D236: the bubble this row draws first can be replied to; what no
	// bubble took is let go at the end.
	a.rp.next = a.replyOf(e)
	defer func() { a.rp.next, a.rp.tab = nil, nil }()
	// D653: the work this message started stands under it as one living card per subject.
	defer a.subjectCards(c, e)
	switch {
	case e.User != nil:
		// D426: the several things it asked for stand under its words, line by line.
		defer a.askLines(c, e)
		// D869 phase 2: a ChatGPT export it carried: reading now, or nothing to bring.
		defer a.moveInLine(c, e)
		// Its words went to another partner: who has them now.
		defer a.passedToLine(c, e.FirstSeq)
		if len(e.User.Media) > 0 {
			// D206: the pictures first, then the words, on the user's side.
			// D256: one pebble beside the whole message, on its last line;
			// the words under the pictures keep their right-click Reply.
			join := a.takeJoin()
			rt := a.rp.next
			row := ui.Row(c).Gap(a.pebbleGap()).AlignItems(ui.End)
			hov := rt != nil && row.Hovered()
			row.Children(func() {
				ui.Spacer(c)
				a.hoverCopy(c, rt, hov, -1) // D492: none for pictures alone
				a.hoverReply(c, rt, hov, -1)
				ui.Column(c).Gap(t.S1).AlignItems(ui.End).MinWidth(0).Children(func() {
					a.messageMedia(c, fmt.Sprint("u", e.FirstSeq), e.User.Media, nil, true, "conv")
					if strings.TrimSpace(e.User.Text) != "" || e.User.Reply != nil {
						a.join = join
						a.rp.noPebble = true
						a.userReplyBubble(c, e.User.Text, false, e.User.Reply, nil, e.User.ClientID, e.User.Quotes, heldRefs(e.User.Refs)...)
						a.rp.noPebble = false
					}
				})
			})
			return
		}
		// D405: an app's own ask is not the person's words: a neutral bubble on
		// the left under the app's name. Words typed about an app stay theirs,
		// with a small line naming it.
		if e.User.App != nil && e.User.App.Ask != "" {
			a.appAskBubble(c, itoa(e.FirstSeq), e.User.App, e.User.Text)
			return
		}
		if e.User.App != nil {
			a.userAppLine(c, itoa(e.FirstSeq), e.User.App)
		}
		if e.User.Passed != nil {
			a.passedLine(c, itoa(e.FirstSeq), e.User.Passed)
		}
		a.userReplyBubble(c, e.User.Text, false, e.User.Reply, nil, e.User.ClientID, e.User.Quotes, heldRefs(e.User.Refs)...)
	case e.AI != nil:
		// The partner's words get the CJK-Latin gap at display time; a
		// copy leaves it out (D78).
		ui.Column(c).Gap(t.S1).CopyData(autospaceCopy).Children(func() {
			// D236: an answer after other messages shows the reply it answers.
			if ans := a.answerOf(e); ans != nil {
				a.rp.tab = ans // pressed into the top of the bubble below
			}
			// D470: where these words came from, one quiet line (its coin, the agent).
			if b := a.peerOrigin[e.Event.Seq]; b != nil {
				a.peerOriginLine(c, b, e.Event.Seq)
			}
			// D298: the clay partner over its first words, while nothing else was said.
			if e.AI.First != nil && !e.AI.First.Look && a.firstWordsOpening() {
				a.firstWordsHead(c)
			}
			if len(e.AI.UI) > 0 {
				a.richWords(c, e, a.rp.next) // D303: its words with the blocks it drew
			} else if ai := a.shownAI(e.AI); strings.TrimSpace(ai.Text) != "" || (e.AI.Cal == nil && e.AI.App == nil && len(e.AI.Media) == 0 && e.AI.Picks == nil) {
				// D825: ai is the home's own words in this interface's language (and,
				// D830, without the plain form of picks drawn below).
				rt := a.rp.next // D254: Reply and Copy on a right click, as the user's bubbles have
				words := ai.Text
				if ai.First != nil {
					words = a.helloText(words, ai.First) // research/264 finding 5
				}
				a.partnerBubble(c, a.takeJoin(), func() {
					// The view shares its selection with this box (ShareSelection), whose
					// menu is Ducter's: Reply, then Copy (the selection, or the message).
					box := ui.Column(c).Selectable().CopyData(autospaceCopy).SelectionColor(t.Highlight).MinWidth(0)
					a.replyMenu(c, box, rt, words)
					box.Children(func() { markdown.View(c, mdBreaks(mdSpace(words)), a.mdTalk(words)) })
				})
			}
			a.readingLine(c, e.FirstSeq) // D305: Stop while it is read aloud
			// D222: the day glance the partner put under its words.
			if e.AI.Cal != nil {
				a.dayCard(c, itoa(e.FirstSeq), e.AI.Cal)
			}
			// D206: what a task showed, under the partner's words about it.
			a.messageMedia(c, fmt.Sprint("a", e.FirstSeq), e.AI.Media, nil, false, "conv")
			// D405: the app this message made or changed, under its words.
			if e.AI.App != nil {
				a.appCard(c, itoa(e.FirstSeq), e.AI.App)
			}
			// D511: the Keep this message made: its receipt under the words.
			if e.AI.Keep != nil {
				a.keepReceipt(c, itoa(e.FirstSeq), e.AI.Keep)
			}
			// D410: 你的小应用, one click from the words that say where they are.
			if e.AI.Shelf {
				a.shelfCard(c, itoa(e.FirstSeq))
			}
			if e.AI.Trouble != nil { // #980: the provider's own reason
				ui.Column(c.Key("why:"+itoa(e.FirstSeq))).Padding(0, 0, 0, 4).MaxWidth(a.T.BubbleMeasure).Children(func() { a.troubleWhy(c, itoa(e.FirstSeq), e.AI.Trouble, false) })
			}
			// D830: the places a task picked for the person's own visit.
			a.picksRows(c, e.FirstSeq, e.AI.Picks)
			// D623: the day after the first run: what was set up yesterday, each a link.
			a.dayAfterRows(c, e.FirstSeq, e.AI.DayAfter)
			a.standInRevealRows(c, e.FirstSeq, e.AI.StandinReveal) // D967: the week's offers
			if e.AI.First != nil {
				a.firstWordsAfter(c, e) // D298: what they offer, where they were read, a key
			}
			a.recalledUnder(c, e.Event.Seq)     // D304: where a recall that changed this answer came from
			a.memoryListedUnder(c, e.Event.Seq) // D689: the whole list, one quiet line
			a.setSaidUnder(c, e)                // D815: a setting said in the chat
			a.quiet(c, "m"+itoa(e.FirstSeq), a.replyTasks(e), "", a.notedFor(e))
		})
	case e.Job != nil:
		a.job(c, e)
	case e.Living != nil:
		a.living(c, e)
	case e.Finds != nil:
		a.findsEntry(c, e)
	case e.Set != nil:
		a.setCard(c, e) // D385: a set found in the conversation
	case e.Decision != nil:
		if d := a.S.Decisions[e.Decision.DecisionID]; d != nil {
			a.ask(c, d, "")
		}
	case e.Words != nil:
		a.wordsLine(c, e.Words)
	case e.Peer != nil:
		// research/244 §5.2: Ducter's own partner/task/helper traffic is not conversation.
		if !peerInConversation(e.Peer) {
			break
		}
		// D321: the very first message from another agent explains itself once.
		// D418: the partner marks the first one; a window of the Log can't tell.
		first := e.Peer.Direction == "in" && e.Peer.First
		told := e.Peer.State == "ping" && a.S.Pings[e.Event.Seq] != nil && a.S.Pings[e.Event.Seq].Told
		if !(e.Peer.Direction == "in" && a.peerAsked(e.Peer.MessageID)) && !told && !a.peerSpoken[e.Event.Seq] {
			// A question it asked shows once, as its card (which says who asks).
			a.peerLine(c, e.Peer, a.S.SetAside[e.Peer.From+"|"+dayOf(e.Event.TS)], a.S.Pings[e.Event.Seq], e.Event.TS)
		}
		if first {
			a.firstPeerNote(c, e.Peer)
		}
	}
}

// replyTasks are the tasks an AI message's reply started whose lines show
// under it (each under the newest message about it).
func (a *App) replyTasks(e *store.Entry) []*store.Task {
	if e.AI == nil || (e.AI.ReplyTo == 0 && e.AI.AboutTask == "") {
		return nil
	}
	var tasks []*store.Task
	for _, id := range a.aiTasks(e) {
		if t := a.S.Task(id); t != nil && a.chipOwner[id] == e.FirstSeq {
			tasks = append(tasks, t)
		}
	}
	return tasks
}

// aiTasks are the tasks a partner line leads to: those its reply started, or
// the one whose report it said (D1021).
func (a *App) aiTasks(e *store.Entry) []string {
	var ids []string
	if e.AI.ReplyTo != 0 {
		ids = a.tasksOfReply(e.AI.ReplyTo)
	}
	id := e.AI.AboutTask
	if id == "" && e.AI.By != nil {
		id = e.AI.By.TaskID
	}
	if id != "" && !slices.Contains(ids, id) {
		ids = append(ids, id)
	}
	return ids
}

// tasksOfReply are the tasks the jobs answering a user message started.
func (a *App) tasksOfReply(replyTo int64) []string {
	var ids []string
	for _, j := range a.S.Jobs {
		if j.Ack != nil && j.Ack.ReplyTo == replyTo && j.Status != nil && j.Status.TaskID != "" {
			ids = append(ids, j.Status.TaskID)
		}
	}
	sort.Strings(ids)
	return ids
}

// job is an ack in the partner's voice, then the quiet row: the task's
// line lives in Details (D104).
func (a *App) job(c *ui.Context, e *store.Entry) {
	t := a.T
	j := e.Job
	ui.Column(c).Gap(t.S1).Children(func() {
		if j.Ack != nil {
			if ans := a.answerOf(e); ans != nil {
				a.rp.tab = ans // pressed into the top of the bubble below
			}
			a.partnerSays(c, j.Ack.Text)
			a.recalledUnder(c, e.FirstSeq)     // D304: "像上次那样": what it remembered
			a.memoryListedUnder(c, e.FirstSeq) // D689: the whole list, one quiet line
		}
		st := j.Status
		var task *store.Task
		if st != nil && st.TaskID != "" {
			task = a.S.Task(st.TaskID)
		}
		if st != nil && (task == nil || task.Title() == "") {
			// A status line of no task: its words, in the state's ink when
			// it failed (the exception), muted otherwise. No dot.
			col := t.InkMuted
			if st.State == "failed" {
				col = t.Failed.Ink
			}
			a.underBubble(c, func() { uiText(c, st.Text).FontSize(t.SM).TextColor(col) })
		}
		var tasks []*store.Task
		detail := ""
		if task != nil && task.Title() != "" && a.chipOwner[task.ID] == e.FirstSeq {
			tasks, detail = append(tasks, task), st.Text
		}
		if e.Job.Ack != nil {
			a.setSaidUnder(c, e) // D815: a setting said in the chat
		}
		a.quiet(c, "m"+itoa(e.FirstSeq), tasks, detail, a.notedFor(e))
	})
}

// living is the living message: the partner's one running summary,
// revised in place while unread, with decisions inline.
// livingItems are the living message's items still worth a line: a done
// or failed task whose result the partner already gave is left out.
func (a *App) livingItems(e *store.Entry) []protocol.LivingItem {
	var out []protocol.LivingItem
	for _, it := range e.Living.Items {
		if (it.Kind == "done" || it.Kind == "failed") && a.resultShown[it.TaskID] {
			continue
		}
		// D385: plan first's done is its plan card, which says it.
		if it.Kind == "done" && a.isPlanTask(it.TaskID) {
			continue
		}
		// A read living message is frozen and the next one repeats what
		// still stands: say each line once, in the newest message.
		if it.Kind != "decision" && a.livingNewest[livingKey(it)] > e.FirstSeq {
			continue
		}
		out = append(out, it)
	}
	return out
}

func livingKey(it protocol.LivingItem) string { return it.TaskID + "|" + it.Kind + "|" + it.Text }

func (a *App) living(c *ui.Context, e *store.Entry) {
	// "While you were away" only for what came while the user was away:
	// it arrived before this window opened and they hadn't read it yet,
	// or it arrived while the window was in the background.
	away, ok := a.livingAway[e.FirstSeq]
	if !ok {
		away = (e.FirstSeq <= a.S.HeadSeq && a.S.Unread(e)) || !c.WindowActive() || c.WindowHidden()
		if a.fromKept && !a.S.Welcomed {
			away = false // D1172: on the screen before the app closed
		}
		a.livingAway[e.FirstSeq] = away
	}
	a.livingQuiet(c, e, away)
}

// timeLineBefore says whether a time line goes before e: before the first
// row, wherever 15 minutes passed and at the first message of each half
// hour (D1183: talk that never pauses still says when it is), but not where the away divider is.
func (a *App) timeLineBefore(prev, e *store.Entry) bool {
	if e.Living != nil && a.livingAway[e.FirstSeq] {
		return false
	}
	if prev == nil {
		return true
	}
	p, n := store.ParseTime(prev.Event.TS), store.ParseTime(e.Event.TS)
	if p.IsZero() || n.IsZero() {
		return false
	}
	return n.Sub(p) >= timeGap || n.Truncate(timeHalf).After(p.Truncate(timeHalf))
}

// decisionCard is one ask in the conversation: the asking task's title
// as plain small words (nothing for the partner's own asks, nor inside its
// own task, where the title already heads the page: D493), the question,
// its default, and Go / Hold / Reply… / Details.
func (a *App) decisionCard(c *ui.Context, d *store.DecisionState, taskID string) {
	a.decisionCardBox(c, d, taskID, 0)
}

// dockedAskMaxH caps a decision card pinned above a composer (outside the page's
// scroller), matching the web's .ask-dock (max-height: 55vh) while keeping the
// header, some transcript, and the composer in view on short or split windows.
func (a *App) dockedAskMaxH(extraReserve float32) float32 {
	h := a.winH
	if h <= 0 {
		h = 760
	}
	reserve := float32(ChromeH) + 190 + extraReserve
	if a.columnsOn {
		reserve += 80
	}
	avail := h - reserve
	if avail < 120 {
		avail = max(80, h*0.4)
	}
	return min(h*0.55, avail)
}

func (a *App) decisionCardBox(c *ui.Context, d *store.DecisionState, taskID string, maxH float32) {
	t := a.T
	id := firstNonEmpty(taskID, d.TaskID)
	// research/244 rule 7: a decision answered before it was drawn reads as what was done, never
	// as a question with buttons (the group review's comments).
	if d.Record != "" && (d.Resolved != nil || d.Pending != "") {
		ui.Column(c).Padding(t.S4, 0).Gap(t.S2).Children(func() {
			a.askWords(c, d, d.Record, 0)
		})
		return
	}
	content := func() {
		// D650: a Keep's own ask names the Keep and links to its page (a question stands alone).
		if d.Keep == nil || a.Route != RouteOnHand || a.oh.keep.open != d.Keep.ID { // D1221: its own page's head says it
			a.keepAsker(c, d, true)
		}
		if d.Asker != nil {
			a.peerAskerRow(c, d.Asker)
		} else if task := a.S.Task(id); task != nil && task.Title() != "" && !(a.Route == RouteTask && a.TaskID == id) {
			uiText(c, task.Title()).FontSize(t.SM).FontWeight(700).TextColor(t.NeedsYou.Ink)
		}
		a.backstory(c, d, taskTitle(a.S.Task(id)), 0, a.Route == RouteConversation)
		a.decisionBody(c, d, taskID)
	}
	card := ui.Column(c).Radius(t.RadiusLG).Background(t.NeedsYou.Surface).
		Shadow(0, t.Raised.Y, 0, 0, t.NeedsYou.Ledge)
	if a.askCard(c, card, d, t.RadiusLG) {
		body := content
		content = func() { body(); a.askSettle(c, card) } // D1276
	}
	if maxH > 0 {
		// The card keeps an inset of its own above and below the scroller, so words scrolled past are
		// cut at a line inside the card, never at its rounded edge (#820 follow-up); at rest the
		// insets add up to the card's usual S5.
		card.Padding(t.S3, 0, t.S3, 0).Children(func() {
			ui.Scroll(c.Key("ask-scroll:" + id + ":" + d.DecisionID)).MaxHeight(maxH - 2*t.S3).Children(func() {
				ui.Column(c).Padding(t.S5-t.S3, t.S5, t.S5-t.S3, t.S5).Gap(t.S2 + 2).MinWidth(0).Children(content)
			})
		})
		return
	}
	card.Padding(t.S5).Gap(t.S2 + 2).Children(content)
}

// resettle plays the living message's re-settle as a revision replaces it:
// it dips and fades in, then springs back into place.
func (a *App) resettle(c *ui.Context, e ui.Element, revision int) {
	if c.Preferences().ReduceMotion {
		return
	}
	seen := ui.Local(e, "rev", func() int { return revision })
	p := ui.Pose{}
	if *seen != revision {
		*seen = revision
		p = ui.Pose{Y: 8, Scale: 0.985, Fade: 0.35}
		c.Invalidate()
	}
	e.AnimatePose(p, a.T.Bouncy)
}

func (a *App) decisionBody(c *ui.Context, d *store.DecisionState, taskID string) {
	t := a.T
	if d.Call != nil {
		a.callBody(c, d) // D189: a call's Go card, or a question from the line
		return
	}
	if d.Src != nil && d.Src.Kind == "plan" {
		a.handPlanCard(c, d, true) // D385
		return
	}
	if d.PartnerDraft != nil {
		a.partnerDraftBody(c, d) // D808: a partner drawn by another
		return
	}
	if d.MoveIn != nil {
		a.moveInBody(c, d) // D869 phase 2: 从 ChatGPT 带进来
		return
	}
	question, under := a.questionOf(d), []string(nil)
	if d.Stalled != nil {
		// D1164: only the question is strong.
		question, under = stalledWords(d, a.Route == RouteTask && a.TaskID == firstNonEmpty(taskID, d.TaskID))
	}
	scope := "conv"
	if id := firstNonEmpty(taskID, d.TaskID); id != "" && a.Route == RouteTask && a.TaskID == id {
		scope = "task:" + id
	}
	var f askFold // D1292 (2)
	if genericAsk(d) && d.Cal == nil && d.Stalled == nil {
		f = a.askFoldOf(d, question, t.AskSize, a.colWidth()-2*t.S5)
	}
	switch {
	case f.words != "":
		a.askWords(c, d, f.words, 0)
	case f.asked != "":
		a.askWords(c, d, f.asked, 0)
	case f.head > 0:
		a.askEnds(c, t.AskSize*1.45, f.head, func(lines int) { a.askWords(c, d, question, lines) })
	default:
		a.askWords(c, d, question, 0)
	}
	if a.autoAskLead(d) != "" {
		ui.Column(c.Key("chg")).Padding(t.S3, t.S4).Radius(t.RadiusMD).Background(t.Surface).MinWidth(0).Children(func() { a.autoAskBox(c, d) }) // D1221
	}
	a.stalledUnder(c, under)
	// D640 (#254): what came with the question, on the card. In an opened task the
	// viewer is that task's (D210's smaller pictures); elsewhere the conversation's.
	if !f.short() {
		a.askFiles(c, d, scope)
	}
	if d.Look != nil && d.Resolved == nil && !f.short() {
		a.lookLine(c, "card:"+d.DecisionID, d.Look.Left) // D437
	}
	if d.Untrusted != nil && d.Resolved == nil && !f.short() {
		// D780: why a task's push or PR asks: information, in the soft ink (never the needs-you ink).
		uiText(c, a.untrustedLine(d.Untrusted.From)).FontSize(t.SM).TextColor(t.InkSoft).LineHeight(1.45)
	}
	a.wroteUnder(c, d)
	if d.Resolved == nil && a.keepRoundLineText(d) != "" {
		a.keepRoundLine(c, d) // #379: what the round the Keep asks about did, before End
	}
	a.goesOutBox(c, d, f.short())
	a.todoAskBody(c, d) // D341: the comment as it goes out, or the to-do's chip
	a.askRestRow(c, d, f, scope, t.NeedsYou.Ink)
	if d.RoutineID != "" && d.Resolved == nil {
		a.routineFacts(c, d.RoutineID, t.NeedsYou.Ink)
	}
	st := decisionStyle{height: t.ControlMD, quietBg: t.NeedsYou.Surface}
	if a.land.card {
		st.height, st.quietBg = t.ControlSM, t.Surface
	}
	if d.Resolved == nil && d.SignIn == nil && d.DeviceSignIn == nil {
		if genericAsk(d) {
			st.under = a.defaultBelow(c, d) // D482: the default once, under the row
			a.whereLines(c, d)
		} else if line := a.defaultLine(c, d); line != "" {
			uiText(c, line).FontSize(t.SM).TextColor(t.NeedsYou.Ink)
		}
	}
	if id := firstNonEmpty(taskID, d.TaskID); id != "" && !(a.Route == RouteTask && a.TaskID == id) {
		// Details sits after Reply…, a text button like it.
		st.after = func() {
			if a.buttonFor(c, a.L.T("living.details"), a.decisionAbout(d), btnText, st.height, st.quietBg) {
				a.OpenTask(id)
			}
		}
	}
	// D493: the question 16 above the row (the card's gap of 10 and 6 more).
	ui.Column(c).Padding(t.S4-(t.S2+2), 0, 0, 0).Children(func() { a.decisionButtons(c, d, st) })
}

func (a *App) livingLine(c *ui.Context, it protocol.LivingItem) {
	t := a.T
	icon := drawCheck
	switch it.Kind {
	case "blocked":
		icon = drawClock
	case "progress":
		icon = drawArrow
	case "failed":
		icon = drawCross
	}
	line := ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Cursor(ui.CursorPointer)
	line.Children(func() {
		// A plain mark in muted ink: no tile.
		a.glyph(c, 18, icon(t.InkMuted))
		// D154: the task's words only in the reader's language; else its title.
		text := it.Text
		if said := say.Sayable(it.Text, a.tongueOf(it.TaskID)); said == "" && it.Title != "" {
			text = it.Title
		} else if said == "" {
			text = a.L.T("living.it")
		} else if it.Title != "" {
			// D291: the task's name is its own element, then what it said.
			text = said
			uiText(c, it.Title).FontSize(t.MD).FontWeight(600).TextColor(t.Ink).SingleLine().Shrink(2).MinWidth(0).MaxWidth(240)
		}
		tx := uiText(c, text).FontSize(t.MD).TextColor(t.InkSoft).Grow(1).MinWidth(0).LineHeight(1.45).MaxLines(3).Tooltip(text)
		if line.Hovered() {
			tx.TextColor(t.Ink)
		}
		if len(it.Evidence) > 0 {
			ev := it.Evidence[0]
			// A text button like every other one: flat, no underline.
			if a.buttonFor(c.Key("ev"), a.L.T("living.evidence"), a.proofLabel(a.S.Task(it.TaskID), ev), btnText, t.ControlSM, t.Surface) {
				a.openEvidence(c, ev)
			}
		}
	})
	if line.Clicked() && it.TaskID != "" {
		a.OpenTask(it.TaskID)
	}
}

// thisMachine is this computer's machine hash (a seam for tests).
var thisMachine = remote.ThisMachine

// onThisMachine says whether the Ducter we talk to runs here (or is a test):
// only then do its paths name files on this Mac. Through Connect to your
// Ducter, or an SSH tunnel (a loopback address to another machine), they are
// the server's paths, chosen by its models. The welcome's machine hash
// decides; an older Ducter without one falls back to the address.
func (a *App) onThisMachine() bool {
	if a.URL == "" {
		return true
	}
	return remote.SameMachine(a.S.Machine, thisMachine(), a.URL)
}

func (a *App) openEvidence(c *ui.Context, ev protocol.EvidenceRef) {
	ref := ev.Ref
	web := strings.HasPrefix(ref, "https://") || strings.HasPrefix(ref, "http://")
	file := strings.HasPrefix(ref, "file:") || strings.HasPrefix(ref, "/")
	switch {
	case web:
		c.OpenURL(ref)
	case file && a.onThisMachine() && strings.HasPrefix(ref, "file:"):
		c.OpenURL(ref)
	case file && a.onThisMachine():
		c.OpenURL("file://" + ref)
	default:
		c.WriteClipboard(ev.Ref)
		c.Toast(a.L.T("evidence.copied", ev.Ref)) // D291: one sentence
	}
}

func (a *App) composer(c *ui.Context) {
	t := a.T
	if a.held != nil && a.held.taskID == "" {
		a.aboveComposer(c, func() { a.heldLine(c) })
	}
	// D305: listening, its first card, or why not. Its own keyed place,
	// so the mic held under it stays the same element as the strip comes.
	ui.Column(c.Key("voice-above")).Children(func() { a.voiceAbove(c) })
	ui.Row(c.Key("composer-row")).ObserveInput(a.voiceObserve).Justify(ui.Center).Padding(t.S2, t.S5, t.S5, t.S5).Children(func() {
		ph, label := a.L.T("composer.placeholder", a.S.PersonaName), a.L.T("composer.label", a.S.PersonaName)
		if r := a.rp.replying; r != nil {
			label = a.replyLabel(r.from)
			ph = label + "…"
		}
		var over bool
		ui.Row(c).Grow(1).MaxWidth(convWidth).Children(func() {
			a.composerBox(c, composerOpts{
				key: "composer", draft: &a.draft, placeholder: ph, label: label, autoFocus: true, focus: a.focusComposer,
				mentions: &mentionPlace{},                                          // D534
				tray:     "conv",                                                   // #68: ⌘V pastes a picture
				box:      func(box ui.Element) { over = a.takeDrops(box, "conv") }, // D206: pictures dropped on the composer
				before: func() {
					if over {
						a.dropHint(c)
					}
					a.composerReply(c)  // D236: what this replies to, pressed into the card
					a.composerQuotes(c) // D737: the parts quoted, under the reply's imprint
					a.picTray(c, "conv")
				},
				lead:  a.attachLead(c, "conv"),
				tools: func() { a.micButton(c) }, // D305: hold to talk
				keys: func(k ui.TextKey) bool {
					if a.pictureKeys("conv", k) {
						return true
					}
					if k.Key == ui.KeyEscape && k.Mods == 0 && a.vox.phase == "listen" {
						a.voiceDrop() // D305: Esc drops what is being heard
						return true
					}
					if k.Key == ui.KeyEscape && k.Mods == 0 && a.CancelReply() {
						return true // D236: Esc puts the reply away
					}
					a.speakStop() // D305: typing stops a reply being read
					return false
				},
				// Pictures alone may go.
				canSend: ptrBool(strings.TrimSpace(a.draft) != "" || len(a.med().trays["conv"]) > 0 || len(a.qs.list) > 0),
				onSend: func(text string) bool {
					if !a.SendMessage(text) {
						return false
					}
					a.voiceSent(text)
					return true
				},
			})
			a.focusComposer = false
		})
	})
}

func firstNonEmpty(s ...string) string {
	for _, v := range s {
		if v != "" {
			return v
		}
	}
	return ""
}

// heldLine says why a message was held, with Send anyway / Don't send:
// an alert notice above the composer.
func (a *App) heldLine(c *ui.Context) {
	t := a.T
	a.notice(c, "held", noticeAlert, func() {
		a.glyph(c, 18, drawBang(t.Failed.Ink))
	}, func() {
		uiText(c, a.L.T("secret.held")).FontSize(t.SM).FontWeight(700).LineHeight(1.45).TextColor(t.Failed.Ink)
	}, func() {
		if a.button(c, a.L.T("secret.send"), btnText, t.ControlSM, t.Surface) {
			a.SendHeld()
		}
		if a.button(c, a.L.T("secret.cancel"), btnSecondary, t.ControlSM, t.Surface) {
			a.held = nil
		}
	})
}

// D623: the day after the first run. The partner's words say the recap; the true facts code
// found sit under them, each a quiet link to the task, Keep, Settings page or app it names.
func (a *App) dayAfterRows(c *ui.Context, seq int64, d *protocol.DayAfter) {
	if d == nil || len(d.Items) == 0 {
		return
	}
	t := a.T
	ui.Column(c.Key(fmt.Sprintf("day-after:%d", seq))).Gap(t.S1).Children(func() {
		for i, it := range d.Items {
			label := fmt.Sprintf(a.L.T("day.after."+it.Kind), it.Title)
			key := fmt.Sprintf("day-after:%d:%d", seq, i)
			if a.quietLink(c, key, label, label) {
				switch it.Kind {
				case "task":
					a.OpenTask(it.ID)
				case "keep":
					a.openKeep(it.ID)
				case "account":
					a.openTab(TabAccounts)
				case "chat":
					a.openTab(TabChats)
				case "app":
					a.openApp(it.ID)
				}
			}
		}
	})
}

// wroteLine (D1265): a letter's card that stood for over a day says when its words were written:
// the person's tap is their yes to them now.
func (a *App) wroteLine(iso string, now time.Time) string {
	at, err := time.Parse(time.RFC3339, iso)
	if err != nil || now.Sub(at) < 24*time.Hour {
		return ""
	}
	return a.L.T("letter.wrote", i18n.DateOf(a.L.Lang, at, now))
}

// wroteUnder draws wroteLine under an open card's question, wherever the card stands.
func (a *App) wroteUnder(c *ui.Context, d *store.DecisionState) {
	if s := a.wroteLine(d.Wrote, a.Now()); s != "" && d.Resolved == nil {
		uiText(c.Key("wrote"), s).FontSize(a.T.SM).TextColor(a.T.InkSoft).LineHeight(1.45)
	}
}

// untrustedLine (D780): where a task's content came from, said as one
// sentence (never facts joined by a dot, D291).
func (a *App) untrustedLine(from []string) string {
	xs := make([]string, 0, len(from))
	for _, k := range from {
		xs = append(xs, a.L.T("untrusted.from."+k))
	}
	list := ""
	switch len(xs) {
	case 0:
	case 1:
		list = xs[0]
	default:
		list = strings.Join(xs[:len(xs)-1], a.L.T("untrusted.sep")) + a.L.T("untrusted.last") + xs[len(xs)-1]
	}
	return a.L.T("untrusted.line", list)
}
