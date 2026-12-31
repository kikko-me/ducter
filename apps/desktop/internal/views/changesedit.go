package views

import (
	"fmt"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1285: 直接改 / a small edit in place, as the web's line-edit.tsx. E on a line
// of a task's change, or 直接改 in its note, opens the line to type in; ⌘Return
// saves it into the task's own working copy, Esc closes. The task isn't woken.
// The file's lines stand still while the box is open. What the task wrote
// elsewhere stays; on the same lines the person chooses. Nothing is called
// saved until the computer that holds the file has said so.

// editWait is how long an answer may take before the box says there is none.
const editWait = 45 * time.Second

// lineEdit is one being typed, or typed and not saved.
type lineEdit struct {
	id, path   string  // id: the save's own word, written once under it however often it is sent
	box        string  // the box it is typed in, when a save of it went and they typed on
	from, to   int     // its lines in was
	was        *string // the whole file as it was opened; nil: from before a restart, to be found
	before     string
	text       string
	atA, atB   int // where those lines are in what is shown now
	shut       bool
	focus      bool // takes the keyboard when it is built next
	saving     bool
	sentAt     time.Time
	err        string
	moved      string // the task wrote in this file since: elsewhere, or here
	lost       bool   // its lines aren't in the file any more
	clash      *protocol.WbAnswer
	looked     int
	lookedOnce bool
}

// savedEdit is one saved on this stay at the page: what undoes it.
type savedEdit struct {
	id, path string
	from, to int
	file     string // as the save left it
	before   *string
	undoing  bool
	err      string
}

type editsState struct {
	by    map[string][]*lineEdit
	saved map[string][]*savedEdit
	tall  map[string]float32 // how tall each is, by its key
	next  int
	held  map[string]func() // what was asked of a task and waits for their word about what isn't saved
}

// unsaved are the files of a task where something was typed and isn't saved.
func (s *editsState) unsaved(id string) []any {
	var out []any
	for _, e := range s.by[id] {
		if e.typed() && !slices.Contains(out, any(e.path)) {
			out = append(out, e.path)
		}
	}
	return out
}

func (s *editsState) openIn(id, file string) bool {
	return slices.ContainsFunc(s.by[id], func(e *lineEdit) bool { return e.path == file && !e.shut })
}

func (s *editsState) set(id string, list []*lineEdit) {
	if s.by == nil {
		s.by = map[string][]*lineEdit{}
	}
	if len(list) == 0 {
		delete(s.by, id)
		return
	}
	s.by[id] = list
}

// dropEdit: it is saved, or thrown away. What stopped a merge for it is over with it.
func (a *App) dropEdit(id string, e *lineEdit) {
	a.edits.drop(id, e)
	if t := a.S.Task(id); t != nil && t.Acted != nil && t.Acted.Refusal != nil && strings.HasPrefix(t.Acted.Refusal.Code, "edit_unsaved") && len(a.edits.unsaved(id)) == 0 {
		t.Acted = nil
	}
}

func (s *editsState) drop(id string, e *lineEdit) {
	s.set(id, slices.DeleteFunc(slices.Clone(s.by[id]), func(x *lineEdit) bool { return x == e }))
}

func (s *editsState) unsave(id, edit string) {
	s.saved[id] = slices.DeleteFunc(slices.Clone(s.saved[id]), func(x *savedEdit) bool { return x.id == edit })
}

func (s *editsState) newID(now time.Time) string {
	s.next++
	return fmt.Sprintf("e%d-%d", now.UnixMilli(), s.next)
}

// typedOn: saved as sent and typed on since, what is in the box now stands on
// what was saved. False: there is nothing more.
func (a *App) typedOn(id string, e *lineEdit, sent string, ans *protocol.WbAnswer) bool {
	if e.text == sent || !slices.Contains(a.edits.by[id], e) {
		return false
	}
	e.box = e.boxID()
	e.id, e.saving, e.moved, e.before = a.edits.newID(a.Now()), false, "", sent
	e.was, e.from, e.to, e.atA, e.atB = ans.Text, ans.From, ans.To, ans.From, ans.To
	return true
}

func (e *lineEdit) boxID() string { return firstNonEmpty(e.box, e.id) }

func (e *lineEdit) typed() bool { return e.text != e.before }

// newText is what goes to the file: nothing left in the box takes the lines out.
func (e *lineEdit) newText() *string {
	if e.text == "" {
		return nil
	}
	return &e.text
}

func bareLines(s string) string {
	return strings.ReplaceAll(strings.TrimSuffix(s, "\r"), "\r\n", "\n")
}

// linesIn are lines of a file, from 1; nil when there are none.
func linesIn(file string, from, to int) *string {
	l := strings.Split(file, "\n")
	if to < from || from < 1 || to > len(l) {
		return nil
	}
	s := bareLines(strings.Join(l[from-1:to], "\n"))
	return &s
}

func sameLines(a, b *string) bool { return a == nil && b == nil || a != nil && b != nil && *a == *b }

// onlyThis: a file differs from what it was by these lines only.
func onlyThis(was string, from, to int, text *string, now string) bool {
	l := strings.Split(bareLines(was), "\n")
	if from < 1 || from > len(l)+1 || to > len(l) {
		return false
	}
	out := slices.Clone(l[:from-1])
	if text != nil {
		out = append(out, strings.Split(*text, "\n")...)
	}
	return strings.Join(append(out, l[max(to, from-1):]...), "\n") == bareLines(now)
}

var clashMark = regexp.MustCompile(`(?m)^(?:<{7}|={7}|>{7})(?: |$)`)

// editableRows are rows a to b as lines of the file as it is; what was removed isn't in it.
func editableRows(rows []protocol.PatchLine, a, b int) (from, to int, text string, ok bool) {
	var got []string
	for i := max(0, min(a, b)); i <= max(a, b) && i < len(rows); i++ {
		r := rows[i]
		if r.K == "del" || r.K == "hunk" || r.B == 0 {
			continue
		}
		if len(got) > 0 && r.B != to+1 {
			return 0, 0, "", false
		}
		if len(got) == 0 {
			from = r.B
		}
		to = r.B
		got = append(got, strings.TrimSuffix(r.Text, "\r"))
	}
	text = strings.Join(got, "\n")
	return from, to, text, len(got) > 0 && !clashMark.MatchString(text)
}

// lineRow is the row of a line of the file as it is, or -1.
func lineRow(rows []protocol.PatchLine, n int) int {
	return slices.IndexFunc(rows, func(r protocol.PatchLine) bool { return r.K != "del" && r.K != "hunk" && r.B == n && n > 0 })
}

// findLines are lines kept from before a restart, found again: at their place, or where they are the only ones.
func findLines(file string, from, to int, before string) (int, int, bool) {
	if s := linesIn(file, from, to); s != nil && *s == before {
		return from, to, true
	}
	all, want, at := strings.Split(bareLines(file), "\n"), strings.Split(before, "\n"), 0
	for i := 0; i+len(want) <= len(all); i++ {
		if slices.Equal(all[i:i+len(want)], want) {
			if at > 0 {
				return 0, 0, false
			}
			at = i + 1
		}
	}
	return at, at + len(want) - 1, at > 0 && strings.TrimSpace(before) != ""
}

// canEdit: a line of this task's change can be typed in. Its computer can, and the work isn't in already.
func (a *App) canEdit(task *store.Task) bool {
	b := a.benchOf(task.ID)
	if b.changes == nil || !b.changes.Editable || task.Acting != "" {
		return false
	}
	if task.Card != nil && task.Card.Integrated != nil && task.Card.Integrated.Act == "merge" {
		return false
	}
	return task.Attention() != protocol.Dropped && task.Attention() != protocol.Superseded
}

func (a *App) editWrong(code string) string {
	switch code {
	case "offline", "missing", "too_big", "binary", "busy", "merging":
		return a.L.T("edit.err." + code)
	case "unsupported", "conflict": // a computer from before the editor's own care
		return a.L.T("wb.err.unsupported")
	}
	return a.L.T("edit.err.failed")
}

// openEdit opens the picked rows of a file to type in.
func (a *App) openEdit(task *store.Task, file string, rows []protocol.PatchLine, r1, r2 int) {
	from, to, text, ok := editableRows(rows, r1, r2)
	if !ok || !a.canEdit(task) {
		return
	}
	id := task.ID
	for _, e := range a.edits.by[id] {
		if e.path == file && !e.lost && e.atA == from && e.atB == to {
			a.reopenEdit(id, e)
			return
		}
	}
	if a.Status != client.Connected {
		a.benchToast(a.L.T("wb.err.offline"))
		return
	}
	a.wbAskHome(id, protocol.WbRequest{Op: "read", Path: file}, func(ans *protocol.WbAnswer, code, refusal string) {
		switch {
		case ans == nil:
			a.benchToast(refusal)
			return
		case ans.Text == nil:
			key := "wb.err.binary"
			if ans.TooBig {
				key = "wb.err.too_big"
			}
			a.benchToast(a.L.T(key))
			return
		}
		// The task wrote there a moment ago: what they pointed at isn't what is in the file.
		if have := linesIn(*ans.Text, from, to); have == nil || *have != text {
			a.benchToast(a.L.T("edit.moved"))
			a.benchLoad(task)
			return
		}
		a.shutEdits(id, nil)
		e := &lineEdit{id: a.edits.newID(a.Now()), path: file, from: from, to: to, was: ans.Text, before: text, text: text, atA: from, atB: to, focus: true}
		a.edits.set(id, append(a.edits.by[id], e))
		a.dropEmptyNote(id, e)
	})
}

func (a *App) reopenEdit(id string, e *lineEdit) {
	a.shutEdits(id, e)
	e.shut, e.focus = false, true
	a.dropEmptyNote(id, e)
}

// dropEmptyNote: a note on those lines that says nothing goes as they are
// opened to type in; one with words stays.
func (a *App) dropEmptyNote(id string, e *lineEdit) {
	a.lines.open = ""
	for _, q := range slices.Clone(a.lines.by[id]) {
		if strings.TrimSpace(q.Note) == "" && q.Lines.Path == e.path && q.Lines.Side == "new" && q.Lines.From <= e.atB && q.Lines.To >= e.atA {
			a.dropLineQuote(id, q)
		}
	}
}

// goUnsaved opens what was typed and isn't saved, where it stands.
func (a *App) goUnsaved(task *store.Task) {
	for _, e := range a.edits.by[task.ID] {
		if !e.typed() {
			continue
		}
		if a.Route != RouteTask || a.TaskID != task.ID {
			a.OpenTask(task.ID)
		}
		b := a.benchOf(task.ID)
		if !a.benchShown(task) || a.bench.tab != "changes" {
			a.benchShow(task, "changes")
		}
		a.reopenEdit(task.ID, e)
		if b.changes != nil {
			b.page.reveal(b.changes, e.path, &protocol.QuoteLines{Path: e.path, Side: "new", From: e.atA, To: e.atB})
		}
		return
	}
}

func (a *App) shutEdits(id string, but *lineEdit) {
	for _, e := range slices.Clone(a.edits.by[id]) {
		if e != but && !e.shut {
			a.closeEdit(id, e)
		}
	}
}

// closeEdit: what was typed is still here, and says it isn't saved; nothing typed leaves nothing.
func (a *App) closeEdit(id string, e *lineEdit) {
	e.clash, e.err = nil, ""
	if e.typed() {
		e.shut, e.lookedOnce = true, false
	} else {
		a.dropEdit(id, e)
	}
	p := &a.benchOf(id).page
	if f := p.files[e.path]; f != nil {
		f.seq = -1 // it moved on meanwhile, perhaps
	}
	a.editKeysBack(id, e.path, e.atA)
}

// closeOpenEdit is Esc: the open box closes.
func (a *App) closeOpenEdit(id string) bool {
	for _, e := range a.edits.by[id] {
		if !e.shut {
			a.closeEdit(id, e)
			return true
		}
	}
	return false
}

// editKeysBack gives the keyboard back to the line it came from, where that is now.
func (a *App) editKeysBack(id, file string, line int) {
	p := &a.benchOf(id).page
	if f := p.files[file]; f != nil {
		for i, x := range f.pieces {
			if row := lineRow(x.rows, line); row >= 0 {
				p.keys.here, p.keys.grab, p.keys.into = changesHere{file, i, row, row}, true, 0
				return
			}
		}
	}
}

// sawFile: they had seen this file as it is. Changed by their own hand only, it still is seen.
func (p *changesPage) sawFile(ch *protocol.WbAnswer, file string) bool {
	for _, f := range ch.Files {
		if f.Path == file && f.Version != "" {
			l := ch.Look
			return p.seen.saw[file] == f.Version || l != nil && !slices.Contains(l.Changed, file) && !slices.Contains(l.Fresh, file) && !slices.Contains(l.Unseen, file)
		}
	}
	return false
}

func (a *App) stillSeen(id, file, version string) {
	s := &a.benchOf(id).page.seen
	if s.none || s.saw == nil {
		return
	}
	saw, asked := s.saw, s.asked
	a.wbAskHome(id, protocol.WbRequest{Op: "seen", Visit: s.visit, Files: []protocol.WbSeen{{Path: file, Version: version}}}, func(ans *protocol.WbAnswer, _, _ string) {
		if ans != nil && slices.Contains(ans.Kept, file) {
			saw[file], asked[file] = version, version
		}
	})
}

// saveEdit writes it; over: the person chose theirs where both had written.
func (a *App) saveEdit(task *store.Task, e *lineEdit, over *protocol.WbAnswer) {
	id := task.ID
	if e.saving {
		return
	}
	if over == nil && !e.typed() {
		a.closeEdit(id, e)
		return
	}
	req := &protocol.WbEditReq{From: e.from, To: e.to, ID: e.id}
	sent, was := e.text, e.before
	if sent != "" {
		req.Text = &sent
	}
	before := &was
	if e.to < e.from {
		before = nil
	}
	if over != nil {
		req.Was, req.From, req.To, req.Text, before = *over.Text, over.From, over.To, over.Yours.Text, over.Now.Text
	} else if e.was != nil {
		req.Was = *e.was
	} else {
		return
	}
	e.err = ""
	if a.Status != client.Connected {
		e.err = a.L.T("edit.err.home")
		return
	}
	e.saving, e.sentAt = true, a.Now()
	b := a.benchOf(id)
	had := over == nil && b.page.sawFile(b.changes, e.path)
	a.wbAskHome(id, protocol.WbRequest{Op: "edit", Path: e.path, Edit: req}, func(ans *protocol.WbAnswer, code, _ string) {
		if !slices.Contains(a.edits.by[id], e) {
			return
		}
		if ans == nil || ans.Text == nil {
			e.saving, e.err = false, a.editWrong(code)
			return
		}
		if !ans.Saved {
			// Choosing theirs over what stands there now is a new edit, not the
			// same save again: it goes under a word of its own.
			e.box, e.id = e.boxID(), a.edits.newID(a.Now())
			e.saving, e.clash, e.focus = false, ans, true
			return
		}
		if had && onlyThis(req.Was, req.From, req.To, req.Text, *ans.Text) {
			a.stillSeen(id, e.path, ans.Version)
		}
		a.readChangeThen(id, e.path, func() {
			sid := req.ID
			// Typed on while it was on its way: that stays in the box, and isn't saved.
			if over != nil || !a.typedOn(id, e, sent, ans) {
				a.dropEdit(id, e)
			}
			if a.edits.saved == nil {
				a.edits.saved = map[string][]*savedEdit{}
			}
			a.edits.unsave(id, sid)
			a.edits.saved[id] = append(a.edits.saved[id], &savedEdit{id: sid, path: e.path, from: ans.From, to: ans.To, file: *ans.Text, before: before})
			a.editKeysBack(id, e.path, ans.From)
			a.benchLoad(a.S.Task(id))
		})
	})
}

func (a *App) undoEdit(task *store.Task, s *savedEdit) {
	id := task.ID
	if s.undoing {
		return
	}
	s.err = ""
	if a.Status != client.Connected {
		s.err = a.L.T("edit.undo.home")
		return
	}
	s.undoing = true
	b := a.benchOf(id)
	had := b.page.sawFile(b.changes, s.path)
	a.wbAskHome(id, protocol.WbRequest{Op: "edit", Path: s.path, Edit: &protocol.WbEditReq{Was: s.file, From: s.from, To: s.to, Text: s.before, ID: s.id, Undo: true}}, func(ans *protocol.WbAnswer, code, _ string) {
		s.undoing = false
		if ans == nil || ans.Text == nil {
			key := "edit.undo.failed"
			if code == "offline" {
				key = "edit.undo.offline"
			}
			s.err = a.L.T(key)
			return
		}
		if ans.Saved && had && onlyThis(s.file, s.from, s.to, s.before, *ans.Text) {
			a.stillSeen(id, s.path, ans.Version)
		}
		if !ans.Saved { // the page says that with both versions
			a.benchToast(a.L.T("edit.undo.over"))
		}
		a.readChangeThen(id, s.path, func() {
			a.edits.unsave(id, s.id)
			a.editKeysBack(id, s.path, ans.From)
			a.benchLoad(a.S.Task(id))
		})
	})
}

// settleEdit: the task wrote over a line of theirs. Its version stays, or theirs is put back.
func (a *App) settleEdit(task *store.Task, e protocol.WbEdit, mine bool) {
	id := task.ID
	over := func(code string) {
		if code != "" {
			a.benchToast(a.editWrong(code))
			return
		}
		a.edits.unsave(id, e.ID)
		a.editKeysBack(id, e.Path, e.From)
		a.benchLoad(a.S.Task(id))
	}
	if a.edits.saved == nil {
		a.edits.saved = map[string][]*savedEdit{}
	}
	if a.Status != client.Connected {
		a.benchToast(a.L.T("wb.err.offline"))
		return
	}
	if !mine {
		a.wbAskHome(id, protocol.WbRequest{Op: "edit_done", Edit: &protocol.WbEditReq{ID: e.ID}}, func(ans *protocol.WbAnswer, code, _ string) {
			if ans != nil {
				code = ""
			}
			over(code)
		})
		return
	}
	moved := func() {
		a.benchToast(a.L.T("edit.moved"))
		a.benchLoad(a.S.Task(id))
	}
	a.wbAskHome(id, protocol.WbRequest{Op: "read", Path: e.Path}, func(ans *protocol.WbAnswer, code, _ string) {
		if ans == nil || ans.Text == nil {
			over(firstNonEmpty(code, "failed"))
			return
		}
		// It moved on between the page and the press: read again, nothing written.
		if !sameLines(linesIn(*ans.Text, e.From, e.To), e.Now.Text) {
			moved()
			return
		}
		a.wbAskHome(id, protocol.WbRequest{Op: "edit", Path: e.Path, Edit: &protocol.WbEditReq{Was: *ans.Text, From: e.From, To: e.To, Text: e.Text, ID: a.edits.newID(a.Now())}}, func(ans *protocol.WbAnswer, code, _ string) {
			switch {
			case ans == nil:
				over(code)
			case !ans.Saved:
				moved()
			default:
				over("")
			}
		})
	})
}

// placeEdit looks where a draft stands once the changes were read again.
func (a *App) placeEdit(id string, e *lineEdit) {
	if seq := a.benchOf(id).page.seq; e.lookedOnce && e.looked == seq || a.Status != client.Connected || e.saving {
		return
	} else {
		e.looked, e.lookedOnce = seq, true
	}
	if e.was == nil {
		a.wbAskHome(id, protocol.WbRequest{Op: "read", Path: e.path}, func(ans *protocol.WbAnswer, code, _ string) {
			if ans == nil || ans.Text == nil {
				e.lost = code == "missing"
				return
			}
			from, to, ok := findLines(*ans.Text, e.from, e.to, e.before)
			if e.lost = !ok; ok {
				e.was, e.from, e.to, e.atA, e.atB = ans.Text, from, to, from, to
			}
		})
		return
	}
	a.wbAskHome(id, protocol.WbRequest{Op: "edit_look", Path: e.path, Edit: &protocol.WbEditReq{Was: *e.was, From: e.from, To: e.to, Text: e.newText()}}, func(ans *protocol.WbAnswer, _, _ string) {
		if ans == nil || ans.Text == nil {
			return // away, or the file is gone: said when they save
		}
		switch {
		case ans.Now.Set:
			e.moved = "here"
		case *ans.Text != *e.was:
			e.moved = "elsewhere"
		default:
			e.moved = ""
		}
		if e.shut { // the open box's lines stay where they are drawn
			e.atA, e.atB = ans.From, ans.To
		}
	})
}

// ---------- what is drawn, and where ----------

// editPlace is one thing about lines of a file: over stands in for them, else it is said under them.
type editPlace struct {
	key      string
	from, to int // where they are; to < from: between two lines
	over     bool
	away     bool // it has no lines to stand at
	draw     func(c *ui.Context, ground ui.Color)
}

// editsIn is what the person wrote, or is writing, in this file.
func (a *App) editsIn(task *store.Task, file string) []editPlace {
	var out []editPlace
	b := a.benchOf(task.ID)
	for _, e := range a.edits.by[task.ID] {
		if e.path != file {
			continue
		}
		a.placeEdit(task.ID, e)
		at := editPlace{key: "draft:" + e.boxID(), from: e.atA, to: e.atB, over: !e.shut, away: e.lost || e.atA == 0}
		if e.shut {
			at.draw = func(c *ui.Context, g ui.Color) { a.editUnsaved(c, task, e, g) }
		} else {
			at.draw = func(c *ui.Context, _ ui.Color) { a.editBox(c, task, e) }
		}
		out = append(out, at)
	}
	// The open box's file is shown as it was: what is known of it now is said once it is read again.
	if a.edits.openIn(task.ID, file) || b.changes == nil {
		return out
	}
	known := map[string]protocol.WbEdit{}
	for _, e := range b.changes.Edits {
		known[e.ID] = e
		if e.Path == file && e.Now.Set {
			out = append(out, editPlace{key: "over:" + e.ID, from: e.From, to: e.To, over: true, draw: func(c *ui.Context, _ ui.Color) { a.editOver(c, task, e) }})
		}
	}
	for _, s := range a.edits.saved[task.ID] {
		e, ok := known[s.id]
		if s.path != file || e.Now.Set {
			continue
		}
		from, to := s.from, s.to
		if ok {
			from, to = e.From, e.To
		}
		out = append(out, editPlace{key: "saved:" + s.id, from: from, to: to, draw: func(c *ui.Context, g ui.Color) { a.editSaved(c, task, s, e.Out, g) }})
	}
	return out
}

// editAt is the line of the file it stands under, and whether that is in these rows.
func (x editPlace) editAt(rows []protocol.PatchLine) (line int, ok bool) {
	n := x.to
	if x.to < x.from {
		n = x.from - 1
	}
	if x.away {
		return -1, false
	}
	line = protocol.SideIndex(rows, "new", n)
	return line, line >= 0
}

type editOn struct {
	note editor.DiffAnnotation
	over bool
	draw func(c *ui.Context)
}

const editEdge = 46 // where the code begins, past the numbers

// editTall is a thing as tall as it is: known once it was built, and built again when that changes.
func (a *App) editTall(c *ui.Context, key string, draw func()) {
	in := ui.Column(c.Key("in")).FillWidth().Shrink(0).MinWidth(0)
	in.Children(draw)
	if h := in.Bounds().H; h > 0 && abs32(h-a.edits.tall[key]) > .5 {
		if a.edits.tall == nil {
			a.edits.tall = map[string]float32{}
		}
		a.edits.tall[key] = h
		c.Invalidate()
	}
}

// editsOn lays them at their lines in one stretch of a file.
func (a *App) editsOn(c *ui.Context, task *store.Task, file string, x *diffPiece) []editOn {
	var out []editOn
	t := a.T
	for _, m := range a.editsIn(task, file) {
		line, ok := m.editAt(x.rows)
		if !ok {
			continue
		}
		h := a.edits.tall[m.key]
		if h == 0 {
			h = 44
		}
		o := editOn{note: editor.DiffAnnotation{Side: editor.DiffNew, Line: line, Height: h, Key: "edit:" + m.key}}
		if first := protocol.SideIndex(x.rows, "new", m.from); m.over && m.to >= m.from && first >= 0 {
			// Over its own lines, and only as much more room as it needs.
			top := float32(x.d.LineTop(editor.DiffNew, first))
			lines := float32(0)
			for _, s := range lineSpans(x.d, x.rows) {
				if s.side == editor.DiffNew && s.n >= first && s.n <= line && s.h > 0 {
					lines += s.h
				}
			}
			o.over, o.note.Height = true, max(1, h-lines)
			o.draw = func(c *ui.Context) {
				ui.Box(c.Key("edit-over:" + m.key)).Absolute().Left(0).Right(0).Top(top).Height(max(h, lines+1)).Background(t.Surface).Children(func() {
					a.editTall(c, m.key, func() { m.draw(c, t.Surface) })
				})
			}
		} else {
			o.draw = func(c *ui.Context) {
				ui.Box(c.Key("edit-under:" + m.key)).FillWidth().Height(h).Background(t.Surface).Children(func() {
					a.editTall(c, m.key, func() { m.draw(c, t.Surface) })
				})
			}
		}
		out = append(out, o)
	}
	return out
}

// editsAway are those whose lines aren't in what is shown: over the file.
func (a *App) editsAway(c *ui.Context, task *store.Task, file string, rows []protocol.PatchLine) {
	for _, m := range a.editsIn(task, file) {
		if _, ok := m.editAt(rows); ok {
			continue
		}
		ui.Column(c.Key("edit-away:"+m.key)).FillWidth().MinWidth(0).Margin(a.T.S2, 0, 0, 0).Children(func() { m.draw(c, a.T.Surface) })
	}
}

// looseEdits are those in files that aren't among the changes any more: said at the end, by name.
func (a *App) looseEdits(c *ui.Context, task *store.Task, ch *protocol.WbAnswer) {
	t := a.T
	var files []string
	add := func(p string) {
		if !slices.Contains(files, p) && !slices.ContainsFunc(ch.Files, func(f protocol.WbChange) bool { return f.Path == p }) {
			files = append(files, p)
		}
	}
	for _, e := range a.edits.by[task.ID] {
		add(e.path)
	}
	for _, e := range ch.Edits {
		add(e.Path)
	}
	for _, s := range a.edits.saved[task.ID] {
		add(s.path)
	}
	for _, p := range files {
		if len(a.editsIn(task, p)) == 0 {
			continue
		}
		ui.Column(c.Key("loose:"+p)).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, 2, 0, 0, t.Line).MinWidth(0).Padding(0, 0, t.S2, 0).Children(func() {
			ui.Row(c.Key("name")).Height(changesHeadH).Padding(0, t.S4).AlignItems(ui.Center).MinWidth(0).Children(func() {
				a.changeName(c, protocol.WbChange{Path: p}, true)
			})
			a.editsAway(c, task, p, nil)
		})
	}
}

// editBox is the line as something to type in, or, where both wrote, the two versions.
func (a *App) editBox(c *ui.Context, task *store.Task, e *lineEdit) {
	t, id := a.T, task.ID
	if e.saving {
		if left := editWait - a.Now().Sub(e.sentAt); left > 0 {
			c.After(left)
		} else {
			e.saving, e.err = false, a.L.T("edit.err.quiet")
		}
	}
	if k := e.clash; k != nil {
		a.editBoth(c, a.clashSaid(k.Now.Text), k.Now.Text, k.Yours.Text, true, e.saving, e.err, func() {
			a.dropEdit(id, e)
			a.editKeysBack(id, e.path, k.From)
			a.benchLoad(task)
		}, func() { a.saveEdit(task, e, k) })
		if e.focus { // the box it was typed in is gone: Esc and the keys are the page's
			e.focus = false
		}
		return
	}
	label, empty := "edit.label", "edit.empty"
	if e.to > e.from {
		label, empty = "edit.label.n", "edit.empty.n"
	}
	ui.Column(c.Key("edit-box")).Margin(t.S1, t.S3, t.S1, editEdge).Padding(t.S2, t.S2, t.S2, t.S3).Gap(t.S1).Radius(t.RadiusMD).Background(t.Surface).Border(2, t.Accent).MinWidth(0).Children(func() {
		in := a.codeWell(c, "edit:"+e.boxID(), a.L.T(label, e.from), &e.text, a.L.T(empty))
		in.OnTextKey(func(k ui.TextKey) bool {
			switch {
			case k.Mods == ui.Cmd && (k.Key == ui.KeyEnter || k.Key == ui.KeyS):
				e.text = k.Text()
				a.saveEdit(task, e, nil)
				return true
			case k.Key == ui.KeyEscape && k.Mods == 0:
				e.text = k.Text()
				a.closeEdit(id, e)
				return true
			case k.Key == ui.KeyTab && k.Mods == 0:
				tab := "  "
				if strings.Contains("\n"+e.before, "\n\t") {
					tab = "\t"
				}
				r := []rune(k.Text())
				from, to := in.TextSelection()
				k.SetText(string(r[:from]) + tab + string(r[to:]))
				in.SetTextSelection(from+len(tab), from+len(tab))
				return true
			}
			return false
		})
		if in.Focused() {
			a.lineNoteFocused = true
			e.focus = false
		} else if e.focus {
			in.Focus()
			n := len([]rune(e.text))
			in.SetTextSelection(n, n)
			c.Invalidate()
		}
		say := e.err
		if say == "" && e.moved != "" {
			say = a.L.T("edit." + e.moved)
		}
		a.editFoot(c, say, e.err != "", func() {
			if a.button(c, a.L.T("wb.cancel"), btnText, t.ControlSM, t.Surface) {
				a.closeEdit(id, e)
			}
			save := a.L.T("wb.save")
			if e.err != "" {
				save = a.L.T("edit.again")
			}
			if e.saving {
				a.busyButton(c, save, "", t.ControlSM, t.Surface)
			} else if a.button(c, save, btnPrimary, t.ControlSM, t.Surface) {
				a.saveEdit(task, e, nil)
			}
		})
	})
}

// editFoot is what there is to say, and the buttons at its end.
func (a *App) editFoot(c *ui.Context, say string, wrong bool, buttons func()) {
	t := a.T
	ui.Row(c.Key("foot")).Gap(t.S2).AlignItems(ui.Center).MinWidth(0).Children(func() {
		ink := t.InkMuted
		if wrong {
			ink = t.Ink
		}
		w := uiText(c, keepWords(autospace(say))).FontSize(t.SM).LineHeight(a.leading(1.45)).TextColor(ink).Grow(1).Shrink(1).MinWidth(0)
		if say != "" {
			w.Role(ui.RoleStatus)
		}
		ui.Row(c.Key("go")).Gap(t.S2).AlignItems(ui.Center).Shrink(0).Children(buttons)
	})
}

// editBoth is one place both wrote: its version, theirs, and whose it is to be.
func (a *App) editBoth(c *ui.Context, said string, now, yours *string, ring, busy bool, err string, its, mine func()) {
	a.editBothAt(c, said, now, yours, ring, busy, err, editEdge, nil, its, mine)
}

// editBothAt is that, edge in from the left; 0: a card of its own, not among
// lines, so it says where it is (at).
func (a *App) editBothAt(c *ui.Context, said string, now, yours *string, ring, busy bool, err string, edge float32, at *editSpot, its, mine func()) {
	t := a.T
	right := t.S3
	if edge == 0 {
		right = 0
	}
	box := ui.Column(c.Key("edit-both")).Margin(t.S1, right, t.S1, edge).Padding(t.S2+2, t.S3, t.S2, t.S3).Gap(t.S1+2).Radius(t.RadiusMD).Background(t.Surface).Border(1, t.Line).MinWidth(0).Role(ui.RoleGroup).Label(said)
	if ring {
		box.Border(2, t.Accent)
	}
	words := func(s string) {
		uiText(c, keepWords(autospace(s))).FontSize(t.SM).TextColor(t.InkSoft).MinWidth(0)
	}
	code := func(key string, s *string) {
		if at != nil {
			if l := at.numbered(s, key == "now"); len(l) > 0 {
				a.numberedLines(c, key, l)
			}
		} else if s != nil {
			a.codeLines(c, key, *s)
		}
	}
	box.Children(func() {
		words(said)
		code("now", now)
		if yours == nil {
			words(a.L.T("edit.yours.none"))
		} else {
			words(a.L.T("edit.yours"))
		}
		code("yours", yours)
		a.editFoot(c, err, true, func() {
			if a.button(c, a.L.T("edit.use.its"), btnSecondary, t.ControlSM, t.Surface) && !busy {
				its()
			}
			if busy {
				a.busyButton(c, a.L.T("edit.use.mine"), "", t.ControlSM, t.Surface)
			} else if a.button(c, a.L.T("edit.use.mine"), btnPrimary, t.ControlSM, t.Surface) {
				mine()
			}
		})
	})
}

func (a *App) editOver(c *ui.Context, task *store.Task, e protocol.WbEdit) {
	said := "edit.over"
	if e.Now.Text == nil {
		said = "edit.over.gone"
	}
	a.editBoth(c, a.L.T(said), e.Now.Text, e.Text, false, false, "", func() { a.settleEdit(task, e, false) }, func() { a.settleEdit(task, e, true) })
}

// editSays is one line under a line of code: what is so, and what can be done about it.
func (a *App) editSays(c *ui.Context, key string, children func()) {
	t := a.T
	ui.Row(c.Key(key)).MinHeight(40).Gap(t.S2).Padding(t.S2, t.S3, t.S2, editEdge).AlignItems(ui.Center).MinWidth(0).FillWidth().Children(children)
}

// editUnsaved is typed and not saved: said under its line until it is.
func (a *App) editUnsaved(c *ui.Context, task *store.Task, e *lineEdit, ground ui.Color) {
	t := a.T
	a.editSays(c, "edit-unsaved", func() {
		key := "edit.unsaved"
		if e.lost {
			key = "edit.lost"
		}
		uiText(c, a.L.T(key)).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).SingleLine().Shrink(0)
		what := uiText(c, firstNonEmpty(strings.TrimSpace(firstWritten(e.text)), a.L.T("edit.yours.none"))).FontSize(t.XS).TextColor(t.InkSoft).SingleLine().Shrink(1).MinWidth(0)
		if e.text != "" {
			what.Font(t.Mono)
		}
		if !e.lost && a.canEdit(task) && a.button(c, a.L.T("edit.go.on"), btnText, t.ControlSM, ground) {
			a.reopenEdit(task.ID, e)
		}
		if a.iconButtonTip(c, "edit-drop", a.L.T("edit.drop"), a.L.T("edit.drop"), 24, btnText, drawCrossSmall) {
			a.dropEdit(task.ID, e)
		}
	})
}

func (a *App) editSaved(c *ui.Context, task *store.Task, s *savedEdit, out bool, ground ui.Color) {
	t := a.T
	a.editSays(c, "edit-saved", func() {
		say := a.L.T("edit.saved")
		if out {
			say = a.L.T("edit.saved.pr")
		}
		say = firstNonEmpty(s.err, say)
		uiText(c, keepWords(autospace(say))).FontSize(t.SM).LineHeight(a.leading(1.45)).TextColor(t.InkMuted).Shrink(1).MinWidth(0).Role(ui.RoleStatus)
		if a.button(c, a.L.T("edit.undo"), btnText, t.ControlSM, ground) {
			a.undoEdit(task, s)
		}
	})
}

// editedSince stands over the end's buttons: what is said to be fine, or is
// out for review, was so before their own edit. Each goes to the task as their
// own words, on their press only.
func (a *App) editedSince(c *ui.Context, task *store.Task, ch *protocol.WbAnswer) {
	t := a.T
	out := len(ch.Out) > 0
	if !ch.Unchecked && !out || a.linesQuiet(task) {
		return
	}
	line := func(key, say, act, words string) {
		ui.Row(c.Key(key)).Gap(t.S2).AlignItems(ui.Center).MinWidth(0).Children(func() {
			uiText(c, a.L.T(say)).FontSize(t.SM).TextColor(t.Ink).Shrink(1).MinWidth(0)
			if a.button(c, a.L.T(act), btnText, t.ControlSM, t.BgDeep) {
				a.sayToTask(task, a.L.T(words))
			}
		})
	}
	ui.Column(c.Key("edited-since")).Padding(t.S2, 0, 0, t.S1).MinWidth(0).Children(func() {
		if ch.Unchecked {
			line("unchecked", "edit.unchecked", "edit.check", "edit.check.say")
		}
		if out {
			line("out", "edit.out", "edit.pr", "edit.pr.say")
		}
	})
}

// ---------- kept on this Mac (composer_kept.go) ----------

func (a *App) keptEdits() map[string][]hints.KeptEdit {
	out := map[string][]hints.KeptEdit{}
	for id, es := range a.edits.by {
		for _, e := range es {
			if e.typed() {
				out[id] = append(out[id], hints.KeptEdit{ID: e.id, Path: e.path, From: e.from, To: e.to, Before: e.before, Text: e.text})
			}
		}
	}
	return out
}

func (a *App) bringEdits(kept map[string][]hints.KeptEdit) {
	for id, es := range kept {
		var list []*lineEdit
		for _, e := range es {
			list = append(list, &lineEdit{id: e.ID, path: path.Clean(e.Path), from: e.From, to: e.To, before: e.Before, text: e.Text, shut: true})
		}
		a.edits.set(id, list)
	}
}
