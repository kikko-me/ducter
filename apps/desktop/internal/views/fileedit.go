package views

import (
	"fmt"
	"slices"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1293: a whole file being typed in (Files), as the web's file-edit.ts. A
// save goes under one word of its own however often it is sent, against the
// file as it was opened; what the task wrote since stays, and where both wrote
// on the same lines the person chooses, as in Changes.

// unsaved: what is in the editor isn't what was opened, or last sent. Looked at again only when the text moved.
func (f *benchFile) unsaved() bool {
	if f.st == nil {
		return false
	}
	if v := f.st.Buffer.Version(); !f.looked || f.lookedAt != v {
		f.looked, f.lookedAt, f.differs = true, v, f.st.Buffer.String() != bareLines(f.was)
	}
	return f.differs || f.lost
}

// from is the file they type on from here.
func (f *benchFile) from(was, version string) {
	f.was, f.base, f.looked = was, version, false
}

// leaveFile: back to the files. What was typed and isn't saved is there when they come back to it.
func (b *benchTask) leaveFile() {
	if f := b.file; f != nil && (f.unsaved() || f.wrong != "" || f.saving) {
		if b.typed == nil {
			b.typed = map[string]*benchFile{}
		}
		b.typed[f.path] = f
	}
	b.file = nil
}

func (a *App) benchSave(id string, f *benchFile) {
	if f.st == nil || f.answer == nil || f.saving || f.clash != nil {
		return
	}
	f.wrong = ""
	if a.Status != client.Connected {
		f.wrong = a.L.T("edit.err.home")
		return
	}
	if f.id == "" {
		f.id = a.edits.newID(a.Now())
	}
	f.saving, f.sentAt = true, a.Now()
	f.turn++
	turn, sent, was, back := f.turn, f.st.Buffer.String(), f.was, f.gone
	write := func(base string) {
		a.wbAskHome(id, protocol.WbRequest{Op: "write", Path: f.path, Text: sent, Base: base, Was: &was, ID: f.id, Back: back}, func(ans *protocol.WbAnswer, code, _ string) {
			if f.turn == turn { // else it was given up on, and sent again
				f.saving = false
				a.fileSaved(id, f, sent, ans, code)
			}
		})
	}
	if back || !strings.HasPrefix(f.base, wbHereVersion) {
		write(f.base)
		return
	}
	// Read on this Mac (D1083): its version is only for a computer from before, which refuses without it.
	a.wbAskHome(id, protocol.WbRequest{Op: "read", Path: f.path}, func(ans *protocol.WbAnswer, code, _ string) {
		switch {
		case f.turn != turn:
		case ans == nil:
			f.saving = false
			a.fileRefused(f, code)
		case ans.Text != nil && wbHereOf([]byte(*ans.Text)) == f.base:
			write(ans.Version)
		default:
			write("")
		}
	})
}

func (a *App) fileSaved(id string, f *benchFile, sent string, ans *protocol.WbAnswer, code string) {
	if ans == nil {
		// Of these alone it isn't known whether it was written.
		f.lost = f.lost || code == "failed" || code == "offline" || code == ""
		a.fileRefused(f, code)
		return
	}
	f.lost, f.gone = false, false
	now := f.st.Buffer.String()
	if len(ans.Clashes) > 0 {
		// Typed on meanwhile: that is what they would choose for, so they are asked with the next save.
		if now != sent {
			f.wrong = a.L.T("edit.here")
			return
		}
		f.id = a.edits.newID(a.Now())
		f.clash, f.picks = ans, make([]string, len(ans.Clashes))
		return
	}
	text := sent
	if ans.Text != nil {
		text = *ans.Text
	}
	both := bareLines(text) != sent
	f.id = a.edits.newID(a.Now())
	f.answer.Text, f.answer.Version = &text, ans.Version
	if now != sent {
		// Typed on while it was on its way: that stays in the editor, and isn't saved.
		base := ans.Version
		if both {
			base = ""
		}
		f.from(sent, base)
	} else {
		if both {
			f.st.Buffer.Reset(text)
		}
		f.from(text, ans.Version)
		delete(a.benchOf(id).typed, f.path)
		key := "wb.saved"
		if both {
			key = "wb.saved.both"
		}
		a.benchToast(a.L.T(key))
	}
	a.benchLoad(a.S.Task(id))
}

func (a *App) fileRefused(f *benchFile, code string) {
	f.wrong = a.editWrong(code)
	if code == "missing" {
		f.gone, f.wrong = true, a.L.T("wb.gone")
	}
}

// pickClash is one place decided; after the last one what they chose is saved.
func (a *App) pickClash(id string, f *benchFile, i int, who string) {
	f.picks[i] = who
	if slices.Contains(f.picks, "") {
		return
	}
	k, l := f.clash, f.chosen()
	f.clash, f.picks = nil, nil
	// Not a step of undo: the file from before it lacks what the task wrote.
	f.st.Buffer.Reset(strings.Join(l, "\n"))
	was := ""
	if k.Text != nil {
		was = *k.Text
	}
	f.from(was, k.Version)
	if f.unsaved() {
		a.benchSave(id, f)
		return
	}
	f.answer.Text, f.answer.Version = &was, k.Version
	delete(a.benchOf(id).typed, f.path)
}

// chosen is the file as their choices so far make it; a place not chosen yet has the task's lines.
func (f *benchFile) chosen() []string {
	l := strings.Split(f.clash.Merged, "\n")
	for i := len(f.clash.Clashes) - 1; i >= 0; i-- {
		if c := f.clash.Clashes[i]; f.picks[i] == "mine" {
			l = slices.Replace(l, c.From-1, c.To, clashText(c.Yours)...)
		}
	}
	return l
}

func clashText(s *string) []string {
	if s == nil {
		return nil
	}
	return strings.Split(*s, "\n")
}

// codeLine is a line with its number; near: it only stands beside the ones meant.
type codeLine struct {
	n    int
	text string
	near bool
}

// editSpot is where a box that stands alone is in its file: its first line's
// number, and the nearest line above and below with something on it.
type editSpot struct {
	from         int
	above, below *codeLine
}

// spot is where clash i stands, in the file as their choices so far make it.
func (f *benchFile) spot(i int) *editSpot {
	l, x := f.chosen(), f.clash.Clashes[i]
	from := x.From
	for j, c := range f.clash.Clashes[:i] {
		if f.picks[j] == "mine" {
			from += len(clashText(c.Yours)) - (c.To - c.From + 1)
		}
	}
	near := func(n, by int) *codeLine {
		for ; n >= 1 && n <= len(l); n += by {
			if strings.TrimSpace(l[n-1]) != "" {
				return &codeLine{n, l[n-1], true}
			}
		}
		return nil
	}
	return &editSpot{from, near(from-1, -1), near(from+x.To-x.From+1, 1)}
}

// numbered are s's lines from there on, between the lines beside them.
func (s *editSpot) numbered(text *string, beside bool) []codeLine {
	var out []codeLine
	if beside && s.above != nil {
		out = append(out, *s.above)
	}
	for i, l := range clashText(text) {
		out = append(out, codeLine{n: s.from + i, text: l})
	}
	if beside && s.below != nil {
		out = append(out, *s.below)
	}
	return out
}

// numberedLines is codeLines with their numbers.
func (a *App) numberedLines(c *ui.Context, key string, lines []codeLine) {
	t := a.T
	ui.Column(c.Key("code:"+key)).Padding(t.S1+2, t.S3, t.S1+2, 0).Radius(t.RadiusSM).Background(t.SurfaceSunken).FillWidth().MinWidth(0).Children(func() {
		for _, l := range lines {
			ink := t.Ink
			if l.near {
				ink = t.InkMuted
			}
			ui.Row(c.Key(fmt.Sprintf("%v%d", l.near, l.n))).Gap(t.S2 + 2).MinWidth(0).Children(func() {
				uiText(c, fmt.Sprint(l.n)).Font(t.Mono).FontSize(t.MonoSM).LineHeight(a.leading(1.55)).TextColor(t.InkMuted).Width(36).Shrink(0).TextAlign(ui.End)
				uiText(c, l.text).Font(t.Mono).FontSize(t.MonoSM).LineHeight(a.leading(1.55)).TextColor(ink).FontFeatures("liga=0", "calt=0").Grow(1).Basis(0).MinWidth(0).Selectable()
			})
		}
	})
}

// typedHead is the file's name, whether it is saved, and what saves it.
func (a *App) typedHead(c *ui.Context, task *store.Task, f *benchFile) {
	t := a.T
	if f.saving {
		if left := editWait - a.Now().Sub(f.sentAt); left > 0 {
			c.After(left)
		} else {
			f.turn++
			f.saving, f.lost, f.wrong = false, true, a.L.T("edit.err.quiet")
		}
	}
	ui.Row(c.Key("fhead")).Gap(t.S2).AlignItems(ui.Center).Children(func() {
		uiText(c, f.path).Font(t.Mono).FontSize(t.MD).FontWeight(800).TextColor(t.Ink).Grow(1).MinWidth(0).SingleLine()
		if f.st == nil {
			return
		}
		open := f.unsaved()
		if open {
			uiText(c, a.L.T("wb.unsaved")).FontSize(t.XS).FontWeight(700).TextColor(t.Waiting.Ink)
		}
		if f.clash != nil {
			if a.button(c, a.L.T("edit.go.on"), btnText, t.ControlSM, t.BgDeep) {
				f.clash, f.picks = nil, nil
			}
			return
		}
		label := "wb.save"
		if f.saving {
			label = "wb.saving"
		} else if f.gone {
			label = "wb.gone.back"
		} else if f.wrong != "" {
			label = "edit.again"
		}
		if (a.button(c, a.L.T(label), btnPrimary, t.ControlSM, t.BgDeep) || c.Shortcut(ui.Cmd, ui.KeyS)) && open {
			a.benchSave(task.ID, f)
		}
	})
	if f.wrong != "" {
		a.benchNote(c, keepWords(autospace(f.wrong)))
	} else if f.clash == nil && f.st != nil && f.unsaved() && task.Attention() == protocol.Working {
		a.benchNote(c, a.L.T("wb.working"))
	}
}

// fileClashes are the places both wrote, one under the other, as in Changes.
func (a *App) fileClashes(c *ui.Context, task *store.Task, f *benchFile) {
	k := f.clash
	for i, x := range k.Clashes {
		if f.picks[i] != "" {
			continue
		}
		ui.Column(c.Key(fmt.Sprintf("clash:%s:%d", f.id, i))).MinWidth(0).Children(func() {
			a.editBothAt(c, a.clashSaid(x.Now), x.Now, x.Yours, true, false, "", 0, f.spot(i), func() { a.pickClash(task.ID, f, i, "its") }, func() { a.pickClash(task.ID, f, i, "mine") })
		})
		if f.clash != k {
			return
		}
	}
}

func (a *App) clashSaid(now *string) string {
	switch {
	case now == nil:
		return a.L.T("edit.clash.gone")
	case strings.Contains(*now, "\n"):
		return a.L.T("edit.clash.n")
	}
	return a.L.T("edit.clash")
}
