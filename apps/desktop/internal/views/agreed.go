package views

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// 说好的 / What we agreed (design/work-engine.md §5a): one page in the person's own words, on top of
// the list, that every AI on the work reads before it starts. They change it where it stands. The
// web's Agreed (work-list.tsx) is its twin.

// agreedLinesShown: past this many the page folds; it stands on top of the list, and the list is to be seen.
const agreedLinesShown = 8

// agreedEdit is a line being changed. It outlives the row it began in: another device may change that line meanwhile.
type agreedEdit struct {
	task, id, text string // id "": a new line
	focus          bool
}

type aboutThing struct{ id, name string }

func (a *App) agreedSend(task *store.Task, op, id, text string) {
	a.nextClient++
	a.send(protocol.TaskAgreedReq{T: "task_agreed", TaskID: task.ID, Op: op, ID: id, Text: text, ClientID: fmt.Sprintf("a%d-%d", a.Now().UnixMilli(), a.nextClient)})
}

// agreedTwins are the versions of one line two devices made at once.
func agreedTwins(p *protocol.AgreedPage, l protocol.AgreedLine) (out []protocol.AgreedLine) {
	for _, x := range p.Lines {
		if x.Both && len(x.Was) > 0 && len(l.Was) > 0 && x.Was[0].Seq == l.Was[0].Seq && x.Was[0].Text == l.Was[0].Text {
			out = append(out, x)
		}
	}
	return out
}

// agreedFoot is the page's one quiet line: what is still to come of their words, else who has read it.
func (a *App) agreedFoot(p *protocol.AgreedPage) string {
	switch r := p.Readers; {
	case !a.listReachable():
		return a.L.T("pieces.offline")
	case p.Unread > 0:
		return a.L.T("agreed.unread")
	case r == nil || !p.Changed:
		return a.L.T("agreed.foot")
	case r.Read < r.At:
		return a.L.T("agreed.read.not", r.At-r.Read)
	case r.At == 1:
		return a.L.T("agreed.read.one")
	default:
		return a.L.T("agreed.read.all", r.At)
	}
}

// agreedPage draws the page; it says whether it drew. A home that knows no page sends none.
func (a *App) agreedPage(c *ui.Context, task *store.Task, v *protocol.TaskListView, first bool) bool {
	p := v.Agreed
	if p == nil {
		return false
	}
	t := a.T
	edit := a.pieces.edit
	if edit != nil && edit.task != task.ID {
		edit = nil
	}
	a.listHead(c, a.L.T("agreed.sec"), first)
	a.listCard(c, "agreed", func() {
		ui.Column(c.Key("agreed")).Padding(t.S2, 0, t.S1, 0).MinWidth(0).Children(func() {
			if len(p.Lines) == 0 && edit == nil {
				uiText(c, a.L.T("agreed.none")).FontSize(t.MD).TextColor(t.InkSoft).LineHeight(a.leading(1.55)).Padding(6, t.S4).MinWidth(0)
			}
			line := func(l protocol.AgreedLine) {
				if edit != nil && edit.id == l.ID {
					a.agreedEditor(c, task, edit, &l, false)
					return
				}
				a.agreedLine(c, task, p, l)
			}
			// Two versions of one line are never in a fold: they wait for the person.
			var rest []protocol.AgreedLine
			found := edit == nil || edit.id == ""
			for i, l := range p.Lines {
				if edit != nil && edit.id == l.ID {
					found = true
				}
				if len(p.Lines) > agreedLinesShown+1 && i >= agreedLinesShown && !l.Both {
					rest = append(rest, l)
					continue
				}
				line(l)
			}
			if len(rest) > 0 {
				key := "pieces:" + task.ID + ":agreed"
				if a.markRow(c, markedRow{key: "agreed:more", name: a.L.T("agreed.more", len(rest)), first: true, opens: true, open: a.open[key]}) {
					a.open[key] = !a.open[key]
				}
				if a.open[key] {
					for _, l := range rest {
						line(l)
					}
				}
			}
			if edit != nil && (edit.id == "" || !found) {
				a.agreedEditor(c, task, edit, nil, !found)
			}
			ui.Row(c.Key("foot")).Gap(t.S3).Padding(t.S1+2, t.S4).AlignItems(ui.Center).MinWidth(0).Children(func() {
				uiText(c, a.agreedFoot(p)).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5)).Grow(1).Shrink(1).Basis(0).MinWidth(0).Role(ui.RoleStatus)
				if edit == nil && a.listReachable() && a.quietButton(c, "agreed:add", a.L.T("agreed.add"), "", true, 0) {
					a.pieces.edit = &agreedEdit{task: task.ID, focus: true}
				}
			})
			for _, x := range p.Asks {
				a.agreedAsk(c, task, p, x)
			}
		})
	})
	return true
}

func (a *App) agreedLine(c *ui.Context, task *store.Task, p *protocol.AgreedPage, l protocol.AgreedLine) {
	t := a.T
	twins := agreedTwins(p, l)
	ui.Row(c.Key("al:" + l.ID)).AlignItems(ui.Center).MinWidth(0).Children(func() {
		if a.pageLine(c, l.ID, l.Text, a.L.T("agreed.edit")) {
			a.pieces.edit = &agreedEdit{task: task.ID, id: l.ID, text: l.Text, focus: true}
		}
		if l.Both && a.listReachable() {
			ui.Box(c.Key("keep")).Shrink(0).Margin(t.S1, t.S4, t.S1, 0).Children(func() {
				if a.buttonFor(c, a.L.T("agreed.keep"), l.Text, btnSecondary, t.ControlSM, t.Surface) {
					for _, x := range twins {
						if x.ID != l.ID {
							a.agreedSend(task, "edit", x.ID, "")
						}
					}
				}
			})
		}
	})
	if l.Both && len(twins) > 0 && twins[len(twins)-1].ID == l.ID {
		uiText(c.Key("both:"+l.ID), a.L.T("agreed.both")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5)).Padding(0, t.S4, t.S2, t.S4).MinWidth(0)
	} else if l.About != "" {
		uiText(c.Key("about:"+l.ID), a.L.T("piece.to", l.About)).FontSize(t.SM).TextColor(t.InkMuted).Padding(0, t.S4, t.S2, t.S4).MinWidth(0)
	}
}

func (a *App) agreedEditor(c *ui.Context, task *store.Task, e *agreedEdit, l *protocol.AgreedLine, moved bool) {
	t := a.T
	save := func() {
		text := strings.TrimSpace(e.text)
		if text == "" || !a.listReachable() {
			return
		}
		if l == nil || text != l.Text {
			a.agreedSend(task, "edit", e.id, text)
		}
		a.pieces.edit = nil
	}
	ui.Column(c.Key("ae:"+e.id)).Gap(t.S2).Padding(t.S2, t.S4, t.S3, t.S4).MinWidth(0).Children(func() {
		name := "agreed.add"
		if e.id != "" {
			name = "agreed.edit"
		}
		in := a.wordsWell(c, "agreed:"+e.id, a.L.T(name), &e.text, "", 2, 8)
		in.OnTextKey(func(k ui.TextKey) bool {
			switch {
			case k.Key == ui.KeyEnter && k.Mods == 0:
				e.text = k.Text()
				save()
			case k.Key == ui.KeyEscape && k.Mods == 0:
				a.pieces.edit = nil
			default:
				return false
			}
			return true
		})
		if e.focus {
			if in.Focused() {
				e.focus = false
			} else {
				in.Focus()
			}
		}
		note := func(key, s string) {
			uiText(c.Key(key), s).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5)).MinWidth(0)
		}
		if moved {
			note("moved", a.L.T("agreed.moved"))
		}
		if l != nil {
			for i, w := range l.Was {
				note(fmt.Sprint("was", i), a.L.T("agreed.was", w.Text))
			}
		}
		ui.Row(c.Key("acts")).Gap(t.S3).Wrap().AlignItems(ui.Center).MinWidth(0).Children(func() {
			if a.buttonForState(c, a.L.T("agreed.save"), "", btnPrimary, t.ControlSM, t.Surface, strings.TrimSpace(e.text) == "" || !a.listReachable()) {
				save()
			}
			if a.quietButton(c, "agreed:cancel", a.L.T("agreed.cancel"), "", true, 0) {
				a.pieces.edit = nil
			}
			if l == nil {
				return
			}
			if a.quietButton(c, "agreed:seen", a.L.T("agreed.seen"), "", true, 0) {
				a.pieces.edit = nil
				a.tpage.jump = &jumpTo{task: task.ID, seq: l.Seq, near: true}
			}
			ui.Box(c.Key("sp")).Grow(1)
			if a.listReachable() && a.quietButton(c, "agreed:off", a.L.T("agreed.off"), "", true, 0) {
				a.agreedSend(task, "edit", l.ID, "")
				a.pieces.edit = nil
			}
		})
	})
}

func (a *App) agreedAsk(c *ui.Context, task *store.Task, p *protocol.AgreedPage, x protocol.AgreedAsk) {
	t := a.T
	ui.Column(c.Key("ask:"+x.ID)).Gap(t.S1).Margin(t.S1, 0, 0, 0).Padding(t.S3, t.S4).BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft).MinWidth(0).Children(func() {
		uiText(c.Key("who"), a.L.T("agreed.ask", a.taskName(task))).FontSize(t.SM).TextColor(t.InkMuted)
		uiText(c.Key("text"), x.Text).FontSize(t.MD).TextColor(t.Ink).LineHeight(a.leading(1.55)).MinWidth(0)
		for _, id := range x.Over {
			for _, l := range p.Lines {
				if l.ID == id {
					uiText(c.Key("over:"+id), a.L.T("agreed.ask.over", l.Text)).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5)).MinWidth(0)
				}
			}
		}
		if !a.listReachable() {
			return
		}
		ui.Row(c.Key("acts")).Gap(t.S3).AlignItems(ui.Center).Margin(t.S1, 0, 0, 0).Children(func() {
			if a.buttonFor(c, a.L.T("agreed.yes"), x.Text, btnSecondary, t.ControlSM, t.Surface) {
				a.agreedSend(task, "yes", x.ID, "")
			}
			if a.quietButton(c, "agreed:no:"+x.ID, a.L.T("agreed.no"), x.Text, true, 0) {
				a.agreedSend(task, "no", x.ID, "")
			}
		})
	})
}

// talkTo: what they say next is for the one making this: its own task when it has one, else the box here, with its name on it.
func (a *App) talkTo(task *store.Task, it *protocol.TaskListItem) {
	for _, m := range it.Makers {
		if m != task.ID && a.S.Task(m) != nil {
			a.OpenTask(m)
			return
		}
	}
	if a.pieces.about == nil {
		a.pieces.about = map[string]aboutThing{}
	}
	a.pieces.about[task.ID] = aboutThing{it.ID, it.Name}
	a.focusComposer = true
}

func (a *App) takeAbout(taskID string) string {
	id := a.pieces.about[taskID].id
	delete(a.pieces.about, taskID)
	return id
}

// aboutChip names the thing over the composer; a press lets it go.
func (a *App) aboutChip(c *ui.Context, task *store.Task) {
	x := a.pieces.about[task.ID]
	if x.id == "" {
		return
	}
	ui.Row(c.Key("about")).Padding(a.T.S2, 0, 0, 0).MinWidth(0).Children(func() {
		label := a.L.T("piece.to", x.name)
		a.chipButtonClose(c, "about", label, label, false, true, func() { delete(a.pieces.about, task.ID) })
	})
}
