package views

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

const trashWas = `import { DAY } from "./time";

export class Trash {
  constructor(private notes: Notes, private clock: Clock) {}

  /** Moves a note to the trash. */
  async put(id: string) {
    const note = await this.notes.get(id);
    await this.notes.remove(id);
    return note;
  }

  list() {
    return this.notes.all().filter((n) => n.trashedAt);
  }

  // Empties what is older than the limit.
  async sweep(now: number) {
    const old = this.list().filter((n) => now - n.trashedAt > 7 * DAY);
    for (const n of old) await this.notes.remove(n.id);
    return old.length;
  }
}
`

// editHome is a home with one real file under the page: what the page asks is
// done to it, and its change is git's own.
type editHome struct {
	t      *testing.T
	file   string
	ch     protocol.WbAnswer
	edits  []protocol.WbEdit
	sent   []*protocol.WbEditReq
	refuse string
	mute   bool
}

const editFile = "src/api/trash.ts"

func (h *editHome) patch() string {
	d := h.t.TempDir()
	a, b := filepath.Join(d, "a"), filepath.Join(d, "b")
	_ = os.WriteFile(a, []byte(trashWas), 0o644)
	_ = os.WriteFile(b, []byte(h.file), 0o644)
	out, _ := exec.Command("git", "diff", "--no-index", "--no-color", a, b).Output()
	i := strings.Index(string(out), "@@")
	if i < 0 {
		return ""
	}
	return "diff --git a/" + editFile + " b/" + editFile + "\n--- a/" + editFile + "\n+++ b/" + editFile + "\n" + string(out)[i:]
}

func (h *editHome) reply(r protocol.WbRequest) (protocol.WbAnswer, string) {
	at := func(line string) int { return 1 + strings.Count(h.file[:strings.Index(h.file, line)], "\n") }
	switch r.Op {
	case "changes":
		ch := h.ch
		ch.Edits = h.edits
		return ch, ""
	case "diff":
		return protocol.WbAnswer{Op: "diff", Path: r.Path, Patch: h.patch(), Version: fmt.Sprint(len(h.file))}, ""
	case "read":
		s := h.file
		return protocol.WbAnswer{Op: "read", Path: r.Path, Text: &s, Version: "v"}, ""
	case "edit_done":
		h.edits = nil
		return protocol.WbAnswer{Op: "edit_done"}, ""
	case "edit", "edit_look":
		e := r.Edit
		if r.Op == "edit" {
			h.sent = append(h.sent, e)
			if h.refuse != "" {
				return protocol.WbAnswer{}, h.refuse
			}
		}
		old := linesIn(e.Was, e.From, e.To)
		ans := protocol.WbAnswer{Op: r.Op, Path: r.Path, Version: "v2"}
		if old == nil || strings.Count(h.file, *old+"\n") != 1 { // the task wrote on it: here always the limit's line
			i := at("n.trashedAt > ")
			ans.From, ans.To, ans.Now, ans.Yours = i, i, protocol.Lines{Set: true, Text: linesIn(h.file, i, i)}, protocol.Lines{Set: true, Text: e.Text}
		} else {
			ans.From = at(*old + "\n")
			ans.To = ans.From + strings.Count(*old, "\n")
			if r.Op == "edit" {
				put := ""
				if e.Text != nil {
					put = *e.Text + "\n"
					ans.To = ans.From + strings.Count(*e.Text, "\n")
				} else {
					ans.To = ans.From - 1
				}
				h.file = strings.Replace(h.file, *old+"\n", put, 1)
				h.edits = []protocol.WbEdit{{ID: e.ID, Path: r.Path, From: ans.From, To: ans.To, Text: e.Text, Before: old}}
				if e.Undo {
					h.edits = nil
				}
			}
			ans.Saved = r.Op == "edit"
		}
		s := h.file
		ans.Text = &s
		return ans, ""
	}
	return protocol.WbAnswer{Op: r.Op}, ""
}

func editBench(t *testing.T, lang i18n.Lang, dark bool) (*App, *ui.Tester, func(), *editHome) {
	t.Helper()
	h := &editHome{t: t, file: strings.NewReplacer("    await this.notes.remove(id);\n", "    if (!note) return undefined;\n    await this.notes.update(id, { trashedAt: this.clock.now() });\n", "> 7 * DAY", "> 31 * DAY").Replace(trashWas)}
	h.ch = protocol.WbAnswer{Op: "changes", Kind: "repo", Base: "main", Editable: true, Files: []protocol.WbChange{{Path: editFile, Status: "modified", Adds: 3, Dels: 2, Version: "v1"}}}
	app, tt, step := changesBenchBy(t, lang, dark, func(r protocol.WbRequest) (protocol.WbAnswer, string) { return h.reply(r) }, &h.mute)
	tt.SetScale(2)
	return app, tt, step, h
}

func openLimit(t *testing.T, app *App, step func()) *lineEdit {
	t.Helper()
	task := app.S.Task("t_tea")
	for _, p := range app.benchOf("t_tea").page.files[editFile].pieces {
		for i, r := range p.rows {
			if r.K != "del" && strings.Contains(r.Text, "n.trashedAt > ") {
				app.openEdit(task, editFile, p.rows, i, i)
				step()
				step()
				for _, e := range app.edits.by["t_tea"] {
					if !e.shut {
						return e
					}
				}
			}
		}
	}
	t.Fatalf("the line didn't open: %+v", app.edits.by)
	return nil
}

func TestEditInPlace(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		t.Run(string(lang), func(t *testing.T) {
			app, tt, step, h := editBench(t, lang, lang == i18n.EN)
			L, id := app.L, "t_tea"
			first := h.file
			press := func(m ui.Modifiers, k ui.Key) { t.Helper(); tt.Key(m, k); step(); step() }
			has := func(what, w string) {
				t.Helper()
				if !hasText(tt, w) {
					t.Errorf("%s: no %q: %q", what, w, texts(tt))
				}
			}
			shot := func(n string) { saidShot(t, tt, fmt.Sprintf("edit-%s-%s", lang, n)) }

			// From a line's note, by the keyboard.
			k := &app.benchOf(id).page.keys
			k.start = true
			step()
			for range 40 {
				press(0, ui.KeyDown)
				if d := app.benchOf(id).page.files[editFile]; k.here.row >= 0 {
					if r := d.pieces[k.here.piece].rows[k.here.row]; r.K == "add" && strings.Contains(r.Text, "31 * DAY") {
						break
					}
				}
			}
			press(0, ui.KeyEnter)
			has("the note", L.T("edit.open"))
			shot("1-note")
			press(0, ui.KeyEscape)
			press(0, ui.KeyE)
			if n := len(app.lines.by[id]); n != 0 {
				t.Errorf("a note that says nothing stays on the line that is typed in: %d", n)
			}
			if !app.edits.openIn(id, editFile) || !app.lineNoteFocused {
				t.Fatalf("E doesn't open the line: %+v focused %v", app.edits.by[id], app.lineNoteFocused)
			}
			e := app.edits.by[id][0]
			shot("2-box")

			// Typed; the task writes elsewhere in the file meanwhile, and the lines stay still.
			e.text = strings.Replace(e.text, "31", "30", 1)
			step()
			h.file = strings.Replace(h.file, "    return old.length;\n", "    this.log(old.length);\n    return old.length;\n", 1)
			app.benchLoad(app.S.Task(id))
			step()
			step()
			has("written elsewhere", L.T("edit.elsewhere"))
			if hasText(tt, "this.log(old.length);") {
				t.Error("the lines moved under the box")
			}
			shot("3-elsewhere")

			// Esc loses nothing; it goes on where it was.
			press(0, ui.KeyEscape)
			has("closed", L.T("edit.unsaved"))
			if app.Route != RouteTask {
				t.Fatal("Esc left the page")
			}
			shot("4-unsaved")
			press(0, ui.KeyE)
			if !app.edits.openIn(id, editFile) || !strings.Contains(app.edits.by[id][0].text, "30 * DAY") {
				t.Fatalf("what was typed is gone: %+v", app.edits.by[id][0])
			}
			press(ui.Cmd, ui.KeyEnter)
			if !strings.Contains(h.file, "> 30 * DAY") || !strings.Contains(h.file, "this.log(old.length)") {
				t.Fatalf("not both kept:\n%s", h.file)
			}
			has("saved", L.T("edit.saved"))
			shot("5-saved")

			// The end says what was said before their edit.
			h.ch.Unchecked = true
			h.ch.Out, h.edits[0].Out = []string{editFile}, true
			app.benchLoad(app.S.Task(id))
			step()
			step()
			has("not tested since", L.T("edit.unchecked"))
			has("not in the pull request", L.T("edit.out"))
			has("saved, beside a pull request", L.T("edit.saved.pr"))
			p := &app.benchOf(id).page
			p.scroll.Y = 1e6
			step()
			step()
			shot("6-end")
			p.scroll.Y = 0
			step()

			// Undone, the file is what the task had left.
			s := app.edits.saved[id][0]
			app.undoEdit(app.S.Task(id), s)
			step()
			step()
			if h.file != strings.Replace(first, "    return old.length;\n", "    this.log(old.length);\n    return old.length;\n", 1) {
				t.Errorf("undone:\n%s", h.file)
			}
			if len(app.edits.saved[id]) != 0 {
				t.Error("still says saved")
			}

			// Both wrote the same line: nothing is written until they choose.
			h.ch.Unchecked, h.ch.Out = false, nil
			e = openLimit(t, app, step)
			e.text = strings.Replace(e.text, "31", "30", 1)
			step()
			h.file = strings.Replace(h.file, "> 31 * DAY", "> 14 * DAY", 1)
			theirs := h.file
			press(ui.Cmd, ui.KeyEnter)
			if h.file != theirs || e.clash == nil {
				t.Fatalf("written over the task's line, or no word of it")
			}
			if last := h.sent[len(h.sent)-1]; e.id == last.ID || e.boxID() != last.ID {
				t.Errorf("theirs over its line goes under the word of the save that was refused: %q", e.id)
			}
			has("both wrote", L.T("edit.clash"))
			has("both wrote", L.T("edit.use.its"))
			shot("7-both")
			// Its answer lost and pressed again: the same choice, under the same word.
			h.refuse = "offline"
			app.saveEdit(app.S.Task(id), e, e.clash)
			step()
			h.refuse = ""
			app.saveEdit(app.S.Task(id), e, e.clash)
			step()
			step()
			if n := len(h.sent); h.sent[n-1].ID != h.sent[n-2].ID || h.sent[n-1].ID == h.sent[n-3].ID {
				t.Errorf("sent under %q, %q, %q", h.sent[n-3].ID, h.sent[n-2].ID, h.sent[n-1].ID)
			}
			if !strings.Contains(h.file, "> 30 * DAY") {
				t.Fatalf("theirs isn't in:\n%s", h.file)
			}

			// The task writes over it later: said, with both.
			h.file = strings.Replace(h.file, "> 30 * DAY", "> 60 * DAY", 1)
			now := strings.Split(h.file, "\n")[h.edits[0].From-1]
			h.edits[0].Now = protocol.Lines{Set: true, Text: &now}
			app.benchOf(id).page.files[editFile].seq = -1
			app.benchLoad(app.S.Task(id))
			step()
			step()
			has("written over", L.T("edit.over"))
			if r := app.benchOf(id).page.files[editFile].pieces[0].rows[k.here.row]; !strings.Contains(r.Text, "DAY") {
				t.Errorf("the keyboard went to %q", r.Text)
			}
			shot("8-over")
			tt.SetSize(1000, 800)
			step()
			step()
			shot("9-over-1000")
			app.settleEdit(app.S.Task(id), h.edits[0], false)
			step()
			step()
			if hasText(tt, L.T("edit.over")) || !strings.Contains(h.file, "> 60 * DAY") {
				t.Error("its version kept, and it still asks")
			}
		})
	}
}

// Nothing is called saved until the computer that holds the file said so.
func TestEditNotSavedIsSaid(t *testing.T) {
	app, tt, step, h := editBench(t, i18n.ZH, false)
	L, task, was := app.L, app.S.Task("t_tea"), h.file
	e := openLimit(t, app, step)
	e.text = strings.Replace(e.text, "31", "30", 1)
	try := func(want string) {
		t.Helper()
		app.saveEdit(task, e, nil)
		step()
		if !hasText(tt, want) || hasText(tt, L.T("edit.saved")) || h.file != was || !strings.Contains(e.text, "30") {
			t.Errorf("want %q: %q", want, texts(tt))
		}
	}
	h.refuse = "offline"
	try(L.T("edit.err.offline"))
	saidShot(t, tt, "edit-zh-10-offline")
	h.refuse = ""
	app.Status = client.Connecting
	try(L.T("edit.err.home"))
	app.Status = client.Connected
	h.mute = true
	app.saveEdit(task, e, nil)
	step()
	now := app.Now()
	app.Now = func() time.Time { return now.Add(editWait + time.Second) }
	tt.Frame()
	step()
	if !hasText(tt, L.T("edit.err.quiet")) || e.saving {
		t.Errorf("no answer, and nothing said: %q", texts(tt))
	}
}

// Typed on while the save is on its way: that stays in its box, unsaved, on
// what was saved, and the next save puts it in.
func TestEditTypedOnWhileSaving(t *testing.T) {
	app, tt, step, h := editBench(t, i18n.EN, false)
	task := app.S.Task("t_tea")
	e := openLimit(t, app, step)
	e.text = strings.Replace(e.text, "31", "30", 1)
	h.mute = true
	app.saveEdit(task, e, nil)
	e.text += " // days"
	h.mute = false
	step()
	step()
	if len(app.edits.by[task.ID]) != 1 || !e.typed() || !strings.HasSuffix(e.text, " // days") || strings.Contains(h.file, "// days") || !strings.Contains(h.file, "> 30 * DAY") {
		t.Fatalf("what was typed since is gone: %+v\n%s", app.edits.by[task.ID], h.file)
	}
	saidShot(t, tt, "edit-en-11-typed-on")
	app.saveEdit(task, e, nil)
	step()
	step()
	if len(app.edits.by[task.ID]) != 0 || !strings.Contains(h.file, "> 30 * DAY); // days") || len(h.sent) != 2 || h.sent[0].ID == h.sent[1].ID {
		t.Errorf("the rest isn't saved under a word of its own: %+v\n%s", h.sent, h.file)
	}
}

// Conflict marks, removed lines, and a computer that can't: no editing there.
func TestEditWhereItCan(t *testing.T) {
	rows := protocol.PatchLines("@@ -1,3 +1,4 @@\n a\n-b\n+c\n+<<<<<<< HEAD\n d\n")
	idx := func(s string) int {
		for i, r := range rows {
			if r.Text == s {
				return i
			}
		}
		return -1
	}
	if _, _, _, ok := editableRows(rows, idx("b"), idx("b")); ok {
		t.Error("a removed line isn't in the file")
	}
	if _, _, _, ok := editableRows(rows, idx("<<<<<<< HEAD"), idx("<<<<<<< HEAD")); ok {
		t.Error("a conflict is not for this box")
	}
	if from, to, text, ok := editableRows(rows, idx("a"), idx("c")); !ok || from != 1 || to != 2 || text != "a\nc" {
		t.Errorf("a to c: %d %d %q %v", from, to, text, ok)
	}
	app, _, step, h := editBench(t, i18n.ZH, false)
	h.ch.Editable = false
	app.benchLoad(app.S.Task("t_tea"))
	step()
	if app.canEdit(app.S.Task("t_tea")) {
		t.Error("an older computer can't")
	}
}

func TestEditWords(t *testing.T) {
	empty := ""
	for _, c := range []struct {
		r    protocol.WbEditReq
		want string
	}{{protocol.WbEditReq{Was: "a\n", From: 1, To: 1}, `"text":null`}, {protocol.WbEditReq{Was: "a\n", From: 1, To: 1, Text: &empty}, `"text":""`}} {
		b, err := json.Marshal(protocol.WbReq{Req: protocol.WbRequest{Op: "edit", Path: "x", Edit: &c.r}})
		if err != nil || !strings.Contains(string(b), c.want) || !strings.Contains(string(b), `"op":"edit"`) {
			t.Errorf("%s: %v", b, err)
		}
	}
	var a protocol.WbAnswer
	if err := json.Unmarshal([]byte(`{"op":"edit","now":null,"yours":"x"}`), &a); err != nil || !a.Now.Set || a.Now.Text != nil || a.Yours.Text == nil {
		t.Errorf("%+v %v", a, err)
	}
	if err := json.Unmarshal([]byte(`{"op":"edit"}`), &a); err != nil {
		t.Error(err)
	}
	var b protocol.WbAnswer
	if _ = json.Unmarshal([]byte(`{"op":"edit"}`), &b); b.Now.Set {
		t.Error("nothing said is not no lines")
	}
	if f, to, ok := findLines("x\ny\na\nb\n", 1, 2, "a\nb"); !ok || f != 3 || to != 4 {
		t.Errorf("found at %d %d %v", f, to, ok)
	}
	if _, _, ok := findLines("a\na\n", 5, 5, "a"); ok {
		t.Error("two such lines: not found")
	}
	if !onlyThis("a\nb\n", 2, 2, nil, "a\n") || onlyThis("a\nb\n", 2, 2, nil, "z\n") {
		t.Error("onlyThis")
	}
}

// What was typed and not saved is there after a restart; a key or a password never goes to the file.
func TestEditKept(t *testing.T) {
	app, _, step, h := editBench(t, i18n.ZH, false)
	app.DraftsDir = t.TempDir()
	e := openLimit(t, app, step)
	e.text = strings.Replace(e.text, "31", "30", 1)
	app.closeEdit("t_tea", e)
	app.dk.last = app.snapDrafts()
	app.writeDrafts()
	kept := hints.ReadDrafts(app.DraftsDir)
	if len(kept.Edits["t_tea"]) != 1 {
		t.Fatalf("not kept: %+v", kept)
	}
	h.file = "// one more line\n" + h.file
	next, tt, step2, h2 := editBench(t, i18n.ZH, false)
	h2.file = h.file
	next.bringEdits(kept.Edits)
	clear(next.benchOf("t_tea").page.files)
	next.benchLoad(next.S.Task("t_tea"))
	step2()
	step2()
	got := next.edits.by["t_tea"][0]
	if got.was == nil || got.lost || got.from != e.from+1 || !hasText(tt, next.L.T("edit.unsaved")) {
		t.Errorf("after a restart: %+v %q", got, texts(tt))
	}
}

// A merge or a PR never goes without what was typed and isn't saved: it is
// said first, with the way to it, and the way on without it.
func TestEditNotSavedHoldsAMerge(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, tt, step, _ := editBench(t, lang, lang == i18n.EN)
		id := "t_tea"
		task := app.S.Task(id)
		var sent []*protocol.TaskAction
		was := app.Send
		app.Send = func(f any) error {
			if x, ok := f.(protocol.TaskAction); ok {
				sent = append(sent, &x)
				return nil
			}
			return was(f)
		}
		app.setLineQuotes(id, []*lineDraft{{LineQuote: protocol.LineQuote{Lines: protocol.QuoteLines{Path: editFile, Side: "new", From: 20, To: 20}, Note: "why?"}}})
		e := openLimit(t, app, step)
		if n := len(app.lines.by[id]); n != 1 {
			t.Errorf("a note with words went as the line was opened: %d", n)
		}
		app.setLineQuotes(id, nil)
		e.text = strings.Replace(e.text, "31", "30", 1)
		for _, act := range []string{"merge", "open_pr", "merge_pr"} {
			app.integrate(id, act, "")
			if len(sent) != 0 || task.Acting != "" || task.Acted == nil || task.Acted.Refusal == nil {
				t.Fatalf("%s went without it: %v", act, sent)
			}
		}
		app.shutEdits(id, nil)
		task.Acted = nil
		p := &app.benchOf(id).page
		p.scroll.Y = 1e6
		step()
		step()
		says := func() int { return strings.Count(texts(tt), app.L.Refusal(task.Acted.Refusal)) }
		// Asked from the page, it is said there; from the end of the changes, there; never twice.
		app.integrate(id, "merge", "")
		step()
		step()
		if n := says(); n != 1 || p.toEnd != 0 || p.said {
			t.Errorf("asked on the page, said %d times, at the end %v", n, p.said)
		}
		saidShot(t, tt, fmt.Sprintf("edit-%s-12-merge-held-page", lang))
		app.inPlace("end", func() { app.integrate(id, "merge", "") })
		for range 4 {
			step()
		}
		if n := says(); n != 1 || !p.said {
			t.Errorf("asked at the end, said %d times, at the end %v", n, p.said)
		}
		if p.scroll.Y < p.scroll.MaxY-1 {
			t.Errorf("what it says is out of sight under the page's end: %v of %v", p.scroll.Y, p.scroll.MaxY)
		}
		if !hasText(tt, app.L.Refusal(task.Acted.Refusal)) {
			t.Errorf("not said: %q", texts(tt))
		}
		saidShot(t, tt, fmt.Sprintf("edit-%s-11-merge-held", lang))
		app.takeWay(id, task.Acted.Refusal, task.Acted.Refusal.Ways[0])
		step()
		step()
		if !app.edits.openIn(id, editFile) || !app.lineNoteFocused {
			t.Error("the way to it doesn't open it")
		}
		app.takeWay(id, task.Acted.Refusal, task.Acted.Refusal.Ways[1])
		if len(sent) != 1 || sent[0].Action != "merge" || sent[0].How != "" {
			t.Fatalf("their word to go on: %+v", sent)
		}
		task.Acting, task.Acted = "", nil
		app.integrate(id, "merge", "")
		app.saveEdit(task, e, nil)
		step()
		step()
		if task.Acted != nil || len(app.edits.unsaved(id)) != 0 {
			t.Error("saved, and it still says it isn't")
		}
		app.integrate(id, "open_pr", "")
		if len(sent) != 2 {
			t.Error("saved, it doesn't go")
		}
	}
}
