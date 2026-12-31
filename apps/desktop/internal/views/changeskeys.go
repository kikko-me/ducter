package views

import (
	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1285: the keyboard through the whole change, as the web's pageKeys. ↑ and ↓
// go line by line, a removed line too, and on from file to file; N and P go
// by file; Return writes a note on the line, ⇧↑ ⇧↓ take more lines first;
// ⌘Return sends what is written. A closed file is stopped at by its name,
// where Return opens it. Esc stays the way back, and nothing else.

// changesHere is where the keyboard is: on a line of a file, or on a file's
// or a group's name (row < 0). from is where a range began.
type changesHere struct {
	id         string
	piece, row int
	from       int
}

// changesStop is a name in the page, in order.
type changesStop struct {
	id    string
	group bool
	shut  bool
}

// changesKeyboard is the page's part of it.
type changesKeyboard struct {
	here        changesHere
	grab        bool // here takes the keyboard when it is built next
	follow      bool // and is brought into view
	into        int  // once its lines are here: 1 its first, -1 its last
	has         bool // the keyboard is in the page, this frame
	keyed       bool // a key brought it here: its name shows a ring
	back        bool // the note was opened from here: the keyboard comes back
	start       bool // opened by a press: its first name takes the keyboard
	order, next []changesStop
}

// lineSpan is where a row of a change stands in its viewer.
type lineSpan struct {
	top, h float32
	side   editor.DiffSide
	n      int // its line in that side, from 0
}

// lineSpans are the rows' places, a hunk's empty.
func lineSpans(d *editor.DiffState, rows []protocol.PatchLine) []lineSpan {
	notes := map[editor.DiffLineRange]float32{}
	for _, n := range d.Annotations {
		notes[editor.DiffLineRange{Side: n.Side, Start: n.Line, End: n.Line}] += n.Height
	}
	out := make([]lineSpan, len(rows))
	a, b := -1, -1
	for i, row := range rows {
		if row.K == "hunk" {
			continue
		}
		if row.A > 0 {
			a++
		}
		if row.B > 0 {
			b++
		}
		out[i].side, out[i].n = editor.DiffNew, b
		if row.B == 0 {
			out[i].side, out[i].n = editor.DiffOld, a
		}
		out[i].top = float32(d.LineTop(out[i].side, out[i].n))
	}
	end := float32(d.LineTop(editor.DiffNew, d.New.LineCount()))
	for i := len(out) - 1; i >= 0; i-- {
		if rows[i].K == "hunk" {
			end -= diffStrip // its own room is over the lines after it
			continue
		}
		s := &out[i]
		s.h = max(0, end-notes[editor.DiffLineRange{Side: s.side, Start: s.n, End: s.n}]-s.top)
		end = s.top
	}
	return out
}

// nextRow is the row before or after i that is a line, or -1.
func nextRow(x *diffPiece, i, by int) int {
	rows := x.rows
	for i += by; i >= 0 && i < len(rows); i += by {
		if rows[i].K != "hunk" && !(x.mute && rows[i].K == "del") {
			return i
		}
	}
	return -1
}

// changesName is a file's or a group's name, one of the keyboard's stops.
func (a *App) changesName(c *ui.Context, p *changesPage, s changesStop, fold ui.Element) {
	k := &p.keys
	if k.start && len(k.next) == 0 {
		k.start, k.here, k.grab = false, changesHere{id: s.id, row: -1}, true
	}
	k.next = append(k.next, s)
	on := fold.Focused()
	fold.FocusRing(false).Draw(func(p *ui.Painter, r ui.Rect) {
		if on && (k.keyed || fold.FocusVisible()) {
			rad := a.T.RadiusLG - 3
			p.FocusRing(ui.Rect{X: r.X + 3, Y: r.Y + 3, W: r.W - 6, H: r.H - 6}, [4]float32{rad, rad, rad, rad})
		}
	})
	if k.grab && k.here.id == s.id && k.here.row < 0 {
		if on {
			k.grab = false
		} else {
			fold.Focus(ui.FocusOptions{PreventScroll: true}) // the page scrolls to it itself
			c.Invalidate()
		}
	}
	if on && !k.grab {
		if k.here.id != s.id || k.here.row >= 0 {
			k.here, k.into, k.keyed = changesHere{id: s.id, row: -1}, 0, false
		}
		k.has = true
	}
}

// at is the line of a file the keyboard is on, nil when it isn't on one.
func (k *changesKeyboard) at(file string, f *fileDiff) *protocol.PatchLine {
	h := k.here
	if h.id != file || h.row < 0 || h.piece >= len(f.pieces) || h.row >= len(f.pieces[h.piece].rows) {
		return nil
	}
	return &f.pieces[h.piece].rows[h.row]
}

// stay keeps the keyboard on its line when the file was read again and lines
// came or went over it: the same words nearest to where it was, else its number.
func (k *changesKeyboard) stay(file string, f *fileDiff, was *protocol.PatchLine) {
	if was == nil {
		return
	}
	num := func(r protocol.PatchLine) int {
		if r.B > 0 {
			return r.B
		}
		return r.A
	}
	best, far := changesHere{id: file, row: -1}, 1<<30
	for i, x := range f.pieces {
		for j, r := range x.rows {
			if r.K == "hunk" {
				continue
			}
			d := num(r) - num(*was)
			if d < 0 {
				d = -d
			}
			if r.Text != was.Text || (r.K == "del") != (was.K == "del") {
				d += 1 << 20
			}
			if d < far {
				best, far = changesHere{file, i, j, j}, d
			}
		}
	}
	k.here = best
}

// linesHere is the keyboard on the lines of one stretch of a file.
func (a *App) linesHere(c *ui.Context, p *changesPage, path string, piece int, x *diffPiece, box ui.Element) {
	k, rows := &p.keys, x.rows
	mine := k.here.id == path && k.here.piece == piece && k.here.row >= 0 && k.here.row < len(rows)
	on := box.Focused()
	if k.grab && mine {
		if on {
			k.grab = false
		} else {
			box.Focus(ui.FocusOptions{PreventScroll: true})
			c.Invalidate()
		}
	}
	if k.grab || a.lineNoteFocused || a.lines.focus || !box.FocusWithin() {
		return
	}
	k.has = true
	if on && !mine { // tabbed to
		k.here, k.into = changesHere{path, piece, nextRow(x, -1, 1), nextRow(x, -1, 1)}, 0
	}
	if !on { // the caret, set by the mouse, is where the arrows go on from
		line := x.d.CursorPos().Line
		for i, s := range lineSpans(x.d, rows) {
			if rows[i].K != "hunk" && s.side == editor.DiffNew && s.n == line {
				k.here, k.into = changesHere{path, piece, i, i}, 0
			}
		}
	}
}

// lineHere marks the line the keyboard is on, over the viewer, and keeps it in view.
func (a *App) lineHere(c *ui.Context, p *changesPage, path string, piece int, x *diffPiece, box ui.Element) {
	k, t := &p.keys, a.T
	h := k.here
	if h.id != path || h.piece != piece || h.row < 0 || h.row >= len(x.rows) || h.from >= len(x.rows) || !box.Focused() {
		return
	}
	spans := lineSpans(x.d, x.rows)
	first, last := spans[min(h.row, h.from)], spans[max(h.row, h.from)]
	top, tall := first.top, last.top+last.h-first.top
	ui.Box(c.Key("line-here")).Absolute().Left(0).Right(0).Top(top).Height(tall).Radius(t.RadiusXS).BorderWidth(2).BorderColor(t.Accent).
		Label("line-here").HitTest(func(float32, float32, ui.Rect) bool { return false })
	at := box.Bounds()
	if !k.follow || p.aim != "" || at.H == 0 || p.view.H == 0 {
		return
	}
	k.follow = false
	s := spans[h.row]
	y := at.Y + s.top
	over, under := p.view.Y+changesBarH+changesHeadH+changesLead, p.view.Y+p.view.H-t.S4
	by := float32(0)
	if y < over {
		by = y - over
	} else if y+s.h > under {
		by = y + s.h - under
	}
	if by != 0 {
		p.scroll.Y = min(max(p.scroll.Y+by, 0), max(p.scroll.MaxY, 0))
		c.Invalidate()
	}
}

// changesInto goes on to a file's lines from its name, once they are here.
func changesInto(p *changesPage, file string) {
	k, d := &p.keys, p.files[file]
	if k.into == 0 || k.here.id != file || d == nil || d.asking || d.seq != p.seq {
		return
	}
	by := k.into
	k.into = 0
	if len(d.pieces) == 0 {
		return
	}
	i, from := 0, -1
	if by < 0 {
		i = len(d.pieces) - 1
		from = len(d.pieces[i].rows)
	}
	if row := nextRow(d.pieces[i], from, by); row >= 0 {
		k.here, k.grab, k.follow = changesHere{file, i, row, row}, true, by < 0
	}
}

// changesKeys is what the keys do, once the page is built.
func (a *App) changesKeys(c *ui.Context, task *store.Task, p *changesPage) {
	k := &p.keys
	k.order, k.next = k.next, nil
	has := k.has
	k.has = false
	if !has || a.lineNoteFocused || a.lines.focus {
		return
	}
	if len(a.lines.by[task.ID]) > 0 && c.Shortcut(ui.Cmd, ui.KeyEnter) {
		a.sendLines(task)
		return
	}
	for _, m := range []struct {
		key  ui.Key
		mods ui.Modifiers
		by   int
		step bool
	}{{ui.KeyDown, 0, 1, false}, {ui.KeyUp, 0, -1, false}, {ui.KeyDown, ui.Shift, 1, false}, {ui.KeyUp, ui.Shift, -1, false}, {ui.KeyN, 0, 1, true}, {ui.KeyP, 0, -1, true}} {
		if c.Shortcut(m.mods, m.key) {
			k.keyed = true
			k.move(p, m.by, m.step, m.mods == ui.Shift)
			c.Invalidate()
			return
		}
	}
}

func (k *changesKeyboard) move(p *changesPage, by int, step, more bool) {
	at := -1
	for i, s := range k.order {
		if s.id == k.here.id {
			at = i
		}
	}
	if at < 0 {
		return
	}
	d := p.files[k.here.id]
	if !step && k.here.row >= 0 && d != nil && k.here.piece < len(d.pieces) {
		h := k.here
		row := nextRow(d.pieces[h.piece], h.row, by)
		if row < 0 && !more {
			if next := h.piece + by; next >= 0 && next < len(d.pieces) {
				h.piece = next
				from := -1
				if by < 0 {
					from = len(d.pieces[next].rows)
				}
				row = nextRow(d.pieces[next], from, by)
			}
		}
		if row >= 0 {
			h.row = row
			if !more {
				h.from = row
			}
			k.here, k.grab, k.follow = h, true, true
			return
		}
		if more {
			return
		}
	}
	if !step && k.here.row < 0 && by > 0 && !k.order[at].shut && d != nil && len(d.pieces) > 0 {
		k.into = 1 // from its name to its first line
		return
	}
	to := at + by
	if to < 0 || to >= len(k.order) {
		return
	}
	s := k.order[to]
	k.here, k.grab, k.into = changesHere{id: s.id, row: -1}, true, 0
	if !s.group && !s.shut {
		k.into = 1
		if by < 0 && !step {
			k.into = -1
			return // its last line comes into view by itself
		}
	}
	p.aim, p.line, p.put, p.still = s.id, nil, -1, 0
}

// changesEnd is the end of the scroll: what is written goes from here, else the result's own buttons.
func (a *App) changesEnd(c *ui.Context, task *store.Task) {
	t := a.T
	n := len(a.lines.by[task.ID])
	b := a.benchOf(task.ID)
	// Just told what isn't right, it isn't offered to merge as it was, least of all under the same press.
	acts := n == 0 && !a.linesQuiet(task) && offersResult(task)
	// The buttons keep one row: where the words beside them don't fit, those stand on a line above.
	need := float32(0)
	if acts {
		labels := []string{a.L.T("result.pr"), a.L.T("result.merge", firstNonEmpty(task.Place().BaseBranch, "main"))}
		if hasPR(task) {
			labels = []string{a.L.T("info.pr.open"), a.L.T("pr.merge.later")}
		}
		for _, l := range labels {
			w, _ := c.MeasureText(0, ui.Span{Text: l, Size: t.MD, Weight: 700})
			need += w + 2*t.S5
		}
		if v := b.page.view.W; v > 0 {
			need = min(need, v-2*t.S5)
		}
	}
	// Pressed here, what it says comes into view with its ways on.
	p := &b.page
	if said := acts && stopped(task) != nil && a.why.tells(task.ID, "end"); said != p.said {
		if p.said = said; said && p.scroll.Y >= p.scroll.MaxY-t.S6 {
			p.toEnd = 3
		}
	}
	if p.toEnd > 0 {
		p.toEnd--
		p.scroll.Y = p.scroll.MaxY
		c.Invalidate()
	}
	a.editedSince(c, task, b.changes)
	ui.Row(c.Key("changes-end")).Wrap().Gap(t.S3).Padding(t.S2, 0, t.S3, t.S1).AlignItems(ui.Center).MinWidth(0).Children(func() {
		a.changesReached(c, b)
		ui.Column(c.Key("next")).Grow(1).Shrink(1).MinWidth(need).Gap(t.S3).AlignItems(ui.End).Children(func() {
			if acts {
				a.inPlace("end", func() { a.resultActions(c, task, false) })
				return
			}
			key := "lines.send.n"
			if n == 1 {
				key = "lines.send.one"
			}
			if n > 0 && a.button(c, a.L.T(key, n), btnPrimary, t.ControlMD, t.BgDeep) {
				a.sendLines(task)
			}
		})
	})
}

// closeLineNote closes the open note; one opened from the keyboard's line gives the keyboard back to it.
func (a *App) closeLineNote(id string) {
	a.lines.open = ""
	if k := &a.benchOf(id).page.keys; k.back {
		k.back, k.grab = false, true
	}
}

// sendLines sends the quoted lines as the composer would, with what is written there.
func (a *App) sendLines(task *store.Task) {
	a.closeLineNote(task.ID)
	if a.SendToTaskMode(task.ID, a.taskDrafts[task.ID], a.steerMode(task)) {
		a.taskDrafts[task.ID] = ""
	}
}
