package views

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/redact"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// D1160: 引用 / Quote on lines of a change (design/remarks.md), at parity
// with the web's line-quotes.tsx. In the workbench's changes a line's + or
// its number quotes it, a drag over the numbers (or Shift and a click) a
// range; with the keyboard in the diff, Return quotes the caret's line and
// ⇧Return grows the open one to it. The note is written right under the
// lines, on the conversation's rules; each is a numbered chip in the task's
// composer and goes with its next words as task_send.quotes. While the task
// works the lines are looked at again: moved ones follow, changed ones stand
// above the code and say so.

// lineDraft is one place quoted into a task's composer, not sent yet.
type lineDraft struct {
	protocol.LineQuote
	gone bool // it reads differently in the file now
}

// linesState is the quoted lines of every task's composer.
type linesState struct {
	by    map[string][]*lineDraft
	open  string // the one whose note is open
	focus bool   // the open note takes the keyboard
	next  int
	told  map[string]int64 // a task's newest event when lines last went to it (linesQuiet)
	// seen and due: the task's last event when its lines were looked at, and when to look again.
	seen map[string]int
	due  map[string]time.Time
}

// linePlaceAfter is how long after the task moves on its quoted lines are looked at again.
const linePlaceAfter = 1300 * time.Millisecond

func (a *App) lineQuotesOf(id string) []*lineDraft { return a.lines.by[id] }

func (a *App) setLineQuotes(id string, list []*lineDraft) {
	if a.lines.by == nil {
		a.lines.by = map[string][]*lineDraft{}
	}
	if len(list) == 0 {
		delete(a.lines.by, id)
	} else {
		a.lines.by[id] = list
	}
	for _, q := range list {
		if q.ID == a.lines.open {
			return
		}
	}
	a.lines.open = ""
}

func (a *App) openLineQuote(id string) *lineDraft {
	for _, q := range a.lines.by[id] {
		if q.ID == a.lines.open {
			return q
		}
	}
	return nil
}

// quoteLines quotes the lines picked, their note open under them. The same
// lines again open their own note; grow, with an open quote that has no note
// yet, makes that one these lines.
func (a *App) quoteLines(c *ui.Context, id string, l protocol.QuoteLines, code []string, near *protocol.LineNear, grow bool) {
	list := a.lines.by[id]
	for _, q := range list {
		if q.Lines == l {
			a.lines.open, a.lines.focus = q.ID, true
			return
		}
	}
	if q := a.openLineQuote(id); grow && q != nil && strings.TrimSpace(q.Note) == "" && q.Lines.Path == l.Path {
		q.Lines, q.Part, q.Near, q.gone = l, protocol.LinePart(code), near, false
		a.lines.focus = true
		return
	}
	if len(list) >= protocol.QuotesMax {
		if c != nil {
			c.Toast(a.L.T("quote.max"))
		}
		return
	}
	a.lines.next++
	q := &lineDraft{LineQuote: protocol.LineQuote{ID: fmt.Sprintf("l%d-%d", a.Now().UnixMilli(), a.lines.next), Lines: l, Part: protocol.LinePart(code), Near: near}}
	a.lines.open, a.lines.focus = q.ID, true
	a.setLineQuotes(id, append(list, q))
}

// removeLineQuote drops quote i (its ×), or all of them (i < 0: Clear).
func (a *App) removeLineQuote(id string, i int) {
	list := a.lines.by[id]
	if i < 0 || i >= len(list) {
		a.setLineQuotes(id, nil)
		return
	}
	a.setLineQuotes(id, append(list[:i:i], list[i+1:]...))
}

func (a *App) dropLineQuote(id string, q *lineDraft) {
	for i, x := range a.lines.by[id] {
		if x == q {
			a.removeLineQuote(id, i)
			return
		}
	}
}

// takeLineQuotes empties a task's quoted lines into the message being sent.
func (a *App) takeLineQuotes(id string) []protocol.LineQuote {
	var out []protocol.LineQuote
	for _, q := range a.lines.by[id] {
		w := q.LineQuote
		w.Note = strings.TrimSpace(w.Note)
		out = append(out, w)
	}
	a.setLineQuotes(id, nil)
	if task := a.S.Task(id); task != nil && len(out) > 0 {
		if a.lines.told == nil {
			a.lines.told = map[string]int64{}
		}
		a.lines.told[id] = newestSeq(task)
		a.benchOf(id).page.newVisit() // what it does about them is new to them
	}
	return out
}

func newestSeq(task *store.Task) int64 {
	if n := len(task.Events); n > 0 {
		return task.Events[n-1].Seq
	}
	return 0
}

// linesQuiet: lines went to it, from its changes or the message box, and
// nothing has come back since: still on their way, refused, or not begun on.
func (a *App) linesQuiet(task *store.Task) bool {
	told, ok := a.lines.told[task.ID]
	if !ok {
		return false
	}
	for i := len(task.Events) - 1; i >= 0 && task.Events[i].Seq > told; i-- {
		ev := task.Events[i]
		if ev.Kind == protocol.KindReport {
			return false
		}
		if ev.Kind != protocol.KindTaskEvent {
			continue
		}
		var b struct {
			Role string `json:"role"`
		}
		if json.Unmarshal(ev.Body, &b) == nil && (b.Role == "assistant" || b.Role == "tool") {
			return false
		}
	}
	return true
}

// placeLineQuotes looks at a task's quoted lines again, each text once.
func (a *App) placeLineQuotes(id string) {
	type text struct{ op, path string }
	by := map[text][]*lineDraft{}
	for _, q := range a.lines.by[id] {
		k := text{"read", q.Lines.Path}
		if q.Lines.Side == "old" {
			k.op = "diff"
		}
		by[k] = append(by[k], q)
	}
	for k, qs := range by {
		k, qs := k, qs
		a.wbAsk(id, protocol.WbRequest{Op: k.op, Path: k.path}, func(ans *protocol.WbAnswer, code, _ string) {
			have := map[int]string{}
			switch {
			case ans == nil && code == "missing":
			case ans == nil || ans.Binary:
				return // couldn't be looked at: nothing is said
			case k.op == "read":
				if ans.Text == nil {
					return
				}
				for i, l := range strings.Split(*ans.Text, "\n") {
					have[i+1] = l
				}
			default:
				if ans.Truncated {
					return
				}
				for _, r := range protocol.PatchLines(ans.Patch) {
					if r.A > 0 {
						have[r.A] = r.Text
					}
				}
			}
			for _, q := range qs {
				state, from, to := protocol.PlaceLines(q.LineQuote, have)
				q.gone = state == "changed"
				if state == "moved" {
					q.Lines.From, q.Lines.To = from, to
				}
			}
		})
	}
}

// watchLineQuotes looks again shortly after the task does something.
func (a *App) watchLineQuotes(c *ui.Context, task *store.Task) {
	if len(a.lines.by[task.ID]) == 0 {
		return
	}
	if a.lines.seen == nil {
		a.lines.seen, a.lines.due = map[string]int{}, map[string]time.Time{}
	}
	n := len(task.Events)
	was, known := a.lines.seen[task.ID]
	a.lines.seen[task.ID] = n
	if known && was != n {
		a.lines.due[task.ID] = a.Now().Add(linePlaceAfter)
	}
	due, waits := a.lines.due[task.ID]
	if !waits {
		return
	}
	if left := due.Sub(a.Now()); left > 0 {
		c.After(left)
		return
	}
	delete(a.lines.due, task.ID)
	a.placeLineQuotes(task.ID)
	if a.benchShown(task) && a.bench.tab == "changes" {
		a.benchLoad(task) // what is on screen moved on with it
	}
}

// taskLineChips is a task's quoted lines in its composer, above the words.
func (a *App) taskLineChips(c *ui.Context, task *store.Task) {
	a.watchLineQuotes(c, task)
	list := a.lines.by[task.ID]
	if len(list) == 0 {
		return
	}
	items := make([]chipItem, len(list))
	open := -1
	for i, q := range list {
		items[i] = chipItem{label: protocol.LineLabel(q.Lines), note: strings.TrimSpace(q.Note), tip: q.Lines.Path + "\n" + q.Part, mono: true}
		if q.gone {
			items[i].mark = a.L.T("lines.changed.mark")
		}
		if q.ID == a.lines.open {
			open = i
		}
	}
	var clear func()
	if len(list) > 1 {
		clear = func() { a.removeLineQuote(task.ID, -1) }
	}
	ui.Column(c.Key("task-lines")).Padding(a.T.S2, 0, 0, 0).MinWidth(0).Children(func() {
		a.pointChips(c, chipStrip{key: "lines", items: items, words: quoteChipWords, open: open, ground: a.T.Surface, first: len(a.taskPoints[task.ID]),
			remove: func(i int) { a.removeLineQuote(task.ID, i) },
			clear:  clear,
			opened: func(i int) {
				a.lines.open, a.lines.focus = list[i].ID, true
				a.showLines(task, list[i].Lines)
			},
		})
	})
}

// showLines opens a quoted place in the workbench: its change when the file
// is one, else the file.
func (a *App) showLines(task *store.Task, l protocol.QuoteLines) {
	b := a.benchOf(task.ID)
	change := l.Side == "old" || b.changes == nil
	if b.changes != nil {
		for _, f := range b.changes.Files {
			change = change || f.Path == l.Path
		}
	}
	if change {
		a.benchShow(task, "changes")
		b.page.reveal(b.changes, l.Path, &l)
		return
	}
	a.benchShow(task, "files")
	a.benchOpenFile(task.ID, l.Path)
}

// sentLines is a sent message's quoted lines, in its bubble.
func (a *App) sentLines(c *ui.Context, key string, lines []protocol.SentLine) {
	if len(lines) == 0 {
		return
	}
	items := make([]chipItem, len(lines))
	for i, l := range lines {
		items[i] = chipItem{label: protocol.LineLabel(l.Lines), note: redact.Text(l.Note), tip: l.Lines.Path, mono: true}
		if l.Changed {
			items[i].mark = a.L.T("lines.changed.mark")
		}
	}
	id := a.TaskID
	a.pointChips(c, chipStrip{key: key, items: items, words: quoteChipWords, open: -1, sent: true,
		opened: func(i int) {
			if task := a.S.Task(id); task != nil {
				a.showLines(task, lines[i].Lines)
			}
		},
	})
}

const (
	lineNoteH     = 44 // a note at rest
	lineNoteOpenH = 60 // with its field
)

// benchDiffLines is a stretch of a file's change with its lines quotable, the
// notes on it under their lines.
func (a *App) benchDiffLines(c *ui.Context, task *store.Task, path string, piece int, x *diffPiece) {
	t := a.T
	d, rows, pg := x.d, x.rows, &a.benchOf(task.ID).page
	quote := func(r editor.DiffLineRange, grow bool) {
		side := "new"
		if r.Side == editor.DiffOld {
			side = "old"
		}
		if x.mute && side == "old" {
			return
		}
		if l, code, near, ok := protocol.PickLines(rows, side, r.Start, r.End); ok {
			l.Path = path
			a.quoteLines(c, task.ID, l, code, near, grow)
		}
	}
	d.LineSelection = true
	d.Bindings = arrowsOut
	// The viewer would mix its grounds from the ink, which greys them: it leaves them out, clear, and
	// lineGrounds lays the app's own behind it, the web's green and red.
	d.NoBackground = true
	d.Theme = &editor.Theme{Background: t.Surface.Alpha(0), Added: t.AddedInk, Deleted: t.DeletedInk, Modified: t.Accent,
		Occurrence: t.AddedWord} // what it marks the words put into a line with
	d.Theme.Tokens[editor.TokenComment].Color = t.Comment()
	var on []editor.DiffAnnotation
	var openAt editor.DiffLineRange
	hasOpen := false
	n := len(a.taskPoints[task.ID])
	byID := map[string]*lineDraft{}
	nums := map[string]int{}
	for i, q := range a.lines.by[task.ID] {
		if q.Lines.Path != path {
			continue
		}
		byID[q.ID], nums[q.ID] = q, n+i+1
		side := editor.DiffNew
		if q.Lines.Side == "old" {
			side = editor.DiffOld
		}
		first, last := protocol.SideIndex(rows, q.Lines.Side, q.Lines.From), protocol.SideIndex(rows, q.Lines.Side, q.Lines.To)
		if q.gone || last < 0 || x.mute && q.Lines.Side == "old" {
			continue // said over the file (lineNotesAway), or in another stretch of it
		}
		h := float32(lineNoteH)
		if q.ID == a.lines.open {
			h = lineNoteOpenH
			openAt, hasOpen = editor.DiffLineRange{Side: side, Start: max(first, 0), End: last}, true
		}
		on = append(on, editor.DiffAnnotation{Side: side, Line: last, Height: h, Key: q.ID})
	}
	mine := a.editsOn(c, task, path, x)
	for _, m := range mine {
		if m.over {
			on = append([]editor.DiffAnnotation{m.note}, on...) // right under its lines, a note after it
		} else {
			on = append(on, m.note)
		}
	}
	d.Annotations = on
	d.RenderAnnotation = func(c *ui.Context, an editor.DiffAnnotation) {
		id, _ := an.Key.(string)
		for _, m := range mine {
			if m.note.Key == an.Key && !m.over {
				m.draw(c)
				return
			}
		}
		if q := byID[id]; q != nil {
			ui.Column(c.Key("line-note:"+id)).FillWidth().Height(an.Height).Justify(ui.Center).Padding(0, t.S3, 0, t.S2).Background(t.Surface).Children(func() {
				a.lineNote(c, task, q, nums[id], t.Surface, rows)
			})
		}
	}
	box := ui.Column(c.Key("diffbox")).Label("diff-lines").Focusable().FocusRing(false).Background(t.Surface).
		Draw(func(p *ui.Painter, r ui.Rect) { lineGrounds(p, r, t, d, rows) })
	px, py, over := box.PointerPosition()
	box.Children(func() {
		editor.DiffView(c, d).FillWidth()
		if top, h, ok := lineUnder(d, rows, py); over && ok && px < lineGutter && !(x.mute && oldUnder(d, rows, top)) {
			a.linePlus(c, top, h)
		}
		a.lineHere(c, pg, path, piece, x, box)
		for _, m := range mine {
			if m.over {
				m.draw(c) // it stands in for its lines
			}
		}
	})
	a.linesHere(c, pg, path, piece, x, box)
	// The numbers were pressed or dragged over: quoted once let go. The open
	// one's lines stay marked, so Shift and a click grow them.
	if d.DraggingLines() {
		pg.picking = d
		return
	}
	if r, ok := d.SelectedLines(); pg.picking == d && ok {
		grow := hasOpen && r.Side == openAt.Side && r.Start <= openAt.Start && r.End >= openAt.End && r != openAt
		quote(r, grow)
		c.Invalidate()
	}
	if pg.picking == d {
		pg.picking = nil
	}
	d.SetSelectedLines(openAt, hasOpen)
	// The keyboard on a line (changeskeys.go), or the viewer's own caret.
	if k := &pg.keys; box.Focused() && k.here.id == path && k.here.piece == piece && k.here.row >= 0 {
		if c.Shortcut(0, ui.KeyE) {
			a.openEdit(task, path, rows, k.here.from, k.here.row)
		} else if c.Shortcut(0, ui.KeyEnter) || c.Shortcut(ui.Shift, ui.KeyEnter) {
			spans := lineSpans(d, rows)
			r := editor.DiffLineRange{Side: spans[k.here.row].side, Start: spans[k.here.row].n, End: spans[k.here.row].n}
			for i := min(k.here.from, k.here.row); i <= max(k.here.from, k.here.row); i++ {
				if n := protocol.SideIndex(rows, sideOf(r.Side), lineOf(rows[i], r.Side)); lineOf(rows[i], r.Side) > 0 && n >= 0 {
					r.Start, r.End = min(r.Start, n), max(r.End, n)
				}
			}
			k.here.from, k.back = k.here.row, true
			quote(r, false)
		}
	} else if box.FocusWithin() && !a.lines.focus && a.openNoteIdle() {
		if c.Shortcut(0, ui.KeyEnter) {
			line := d.CursorPos().Line
			quote(editor.DiffLineRange{Side: editor.DiffNew, Start: line, End: line}, false)
		} else if c.Shortcut(ui.Shift, ui.KeyEnter) && hasOpen && openAt.Side == editor.DiffNew {
			line := d.CursorPos().Line
			quote(editor.DiffLineRange{Side: editor.DiffNew, Start: min(line, openAt.Start), End: max(line, openAt.End)}, true)
		}
	}
}

// lineNotesAway are the notes on a file whose lines aren't in its change as
// it stands, each with the words it was written on.
func (a *App) lineNotesAway(c *ui.Context, task *store.Task, path string, rows []protocol.PatchLine, mute bool) {
	t := a.T
	n := len(a.taskPoints[task.ID])
	for i, q := range a.lines.by[task.ID] {
		if q.Lines.Path != path || !q.gone && !(mute && q.Lines.Side == "old") && protocol.SideIndex(rows, q.Lines.Side, q.Lines.To) >= 0 {
			continue
		}
		ui.Column(c.Key("line-away:"+q.ID)).Gap(t.S1).Margin(0, t.S3, t.S2, t.S3).Padding(t.S2, t.S3).Radius(t.RadiusMD).Background(t.SurfaceSunken).MinWidth(0).Children(func() {
			a.lineNote(c, task, q, n+i+1, t.SurfaceSunken, nil)
			key := "lines.away"
			if q.gone {
				key = "lines.changed"
			}
			uiText(c, a.L.T(key, protocol.LineLabel(q.Lines))).FontSize(t.XS).TextColor(t.InkMuted).Padding(0, 0, 0, 26)
			uiText(c, strings.TrimSpace(firstWritten(q.Part))).Font(t.Mono).FontSize(t.XS).TextColor(t.InkSoft).SingleLine().MinWidth(0).Padding(0, 0, 0, 26)
		})
	}
}

// lineGutter is how far in from the diff's edge the pointer still points at a line rather than its code.
const lineGutter = 72

// arrowsOut leaves the arrows to the page: from the caret's line they go on line by line, and from file to file.
var arrowsOut = []editor.Binding{{Key: ui.KeyDown, Command: editor.NoCommand}, {Key: ui.KeyUp, Command: editor.NoCommand}}

func sideOf(s editor.DiffSide) string {
	if s == editor.DiffOld {
		return "old"
	}
	return "new"
}

// lineOf is a row's number on a side, 0 when it isn't on it.
func lineOf(r protocol.PatchLine, s editor.DiffSide) int {
	if s == editor.DiffOld {
		return r.A
	}
	return r.B
}

// lineUnder is the top and height of the line at y in a unified diff.
func lineUnder(d *editor.DiffState, rows []protocol.PatchLine, y float32) (top, h float32, ok bool) {
	a, b := -1, -1
	for _, r := range rows {
		if r.K == "hunk" {
			continue
		}
		side, n := editor.DiffNew, 0
		if r.A > 0 {
			a++
		}
		if r.B > 0 {
			b++
		}
		n = b
		if r.B == 0 {
			side, n = editor.DiffOld, a
		}
		at := float32(d.LineTop(side, n))
		if at > y {
			break
		}
		top, ok = at, true
	}
	h = 20
	return top, h, ok && y < top+h
}

// oldUnder: the line that stands at top is a removed one.
func oldUnder(d *editor.DiffState, rows []protocol.PatchLine, top float32) bool {
	for i, s := range lineSpans(d, rows) {
		if rows[i].K == "del" && s.top == top {
			return true
		}
	}
	return false
}

// lineGrounds paints the grounds of the changed lines behind the viewer, and
// of the lines picked by their numbers.
func lineGrounds(p *ui.Painter, r ui.Rect, t *theme.Tokens, d *editor.DiffState, rows []protocol.PatchLine) {
	picked, some := d.SelectedLines()
	for i, s := range lineSpans(d, rows) {
		var ground ui.Color
		switch rows[i].K {
		case "hunk":
			continue
		case "del":
			ground = t.Deleted
		case "add":
			ground = t.Added
		}
		if some && picked.Side == s.side && s.n >= picked.Start && s.n <= picked.End {
			if ground.A == 0 {
				ground = t.Surface
			}
			ground = ground.Mix(t.Accent, 0.18)
		}
		if ground.A > 0 && s.h > 0 {
			p.Fill(ui.Rect{X: r.X, Y: r.Y + s.top, W: r.W, H: s.h}, ground, 0)
		}
	}
}

// linePlus is the + beside the line under the pointer. It is drawn only: the
// press goes through it to the line's number, which takes one line or a drag.
func (a *App) linePlus(c *ui.Context, top, h float32) {
	t := a.T
	ui.Box(c.Key("line-plus")).Absolute().Left(2).Top(top+2).Size(16, h-4).Radius(5).Background(t.Accent).
		Label(a.L.T("lines.quote")).HitTest(func(float32, float32, ui.Rect) bool { return false }).
		Draw(func(p *ui.Painter, r ui.Rect) {
			cx, cy := r.X+r.W/2, r.Y+r.H/2
			p.Line(cx-3.5, cy, cx+3.5, cy, 1.8, t.OnAccent)
			p.Line(cx, cy-3.5, cx, cy+3.5, 1.8, t.OnAccent)
		})
}

// openNoteIdle: no note has the keyboard.
func (a *App) openNoteIdle() bool { return !a.lineNoteFocused }

func firstWritten(s string) string {
	for _, l := range strings.Split(s, "\n") {
		if strings.TrimSpace(l) != "" {
			return l
		}
	}
	return ""
}

// lineNote is one quote's note, where its lines are: written here, read here, taken off here.
func (a *App) lineNote(c *ui.Context, task *store.Task, q *lineDraft, n int, ground ui.Color, rows []protocol.PatchLine) {
	t := a.T
	ui.Row(c.Key("line-note-row")).Gap(t.S2).AlignItems(ui.Center).MinWidth(0).FillWidth().Children(func() {
		a.pointBead(c, "n", n)
		if a.lines.open == q.ID {
			done := func() { a.closeLineNote(task.ID) }
			f := a.lineFieldW(c, "line-note", a.L.T("quote.note.place"), &q.Note, a.L.T("quote.note.place"), false, 0, done).MaxLength(protocol.QuoteNoteMax).Grow(1)
			f.OnTextKey(func(k ui.TextKey) bool {
				switch {
				case k.Key == ui.KeyEnter && k.Mods == ui.Cmd:
					q.Note = k.Text()
					a.sendLines(task)
					return true
				case k.Key == ui.KeyEscape && k.Mods == 0:
					done() // the chip stays
					return true
				}
				return false
			})
			a.lineNoteFocused = f.Focused()
			if a.lines.focus {
				if f.Focused() {
					a.lines.focus = false
				} else {
					f.Focus()
					c.Invalidate()
				}
			}
		} else {
			words, ink := strings.TrimSpace(q.Note), t.Ink
			if words == "" {
				words, ink = a.L.T("quote.note.place"), t.InkMuted
			}
			w := uiText(c, keepWords(autospace(words))).FontSize(t.SM).TextColor(ink).SingleLine().Grow(1).Shrink(1).MinWidth(0).
				Role(ui.RoleButton).Focusable().Cursor(ui.CursorPointer).Label(words).Tooltip(words)
			if w.Clicked() {
				a.lines.open, a.lines.focus = q.ID, true
			}
		}
		// D1285: 直接改, where these lines are in the file to type in.
		if a.lines.open == q.ID && q.Lines.Side == "new" && a.canEdit(task) {
			if from, to := lineRow(rows, q.Lines.From), lineRow(rows, q.Lines.To); from >= 0 && to >= from {
				if _, _, _, ok := editableRows(rows, from, to); ok && a.button(c, a.L.T("edit.open"), btnText, t.ControlSM, ground) {
					if strings.TrimSpace(q.Note) == "" {
						a.dropLineQuote(task.ID, q)
					}
					a.openEdit(task, q.Lines.Path, rows, from, to)
				}
			}
		}
		if a.iconButtonTip(c, "line-x", a.L.T("quote.remove"), a.L.T("quote.remove"), 24, btnText, drawCrossSmall) {
			a.dropLineQuote(task.ID, q)
		}
	})
}

// sentLinesOf is a message's quoted lines before the home logs them.
func sentLinesOf(qs []protocol.LineQuote) []protocol.SentLine {
	var out []protocol.SentLine
	for _, q := range qs {
		out = append(out, protocol.SentLine{Lines: q.Lines, Note: q.Note})
	}
	return out
}

// steerMode is how words go to a task now: into its running turn, or as the next one.
func (a *App) steerMode(task *store.Task) string {
	if task.Attention() == protocol.Working {
		return "steer"
	}
	return ""
}
