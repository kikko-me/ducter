package views

import (
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

const linesPatch = `diff --git a/src/checkout/total.ts b/src/checkout/total.ts
--- a/src/checkout/total.ts
+++ b/src/checkout/total.ts
@@ -4,10 +4,10 @@
 /** What the cart comes to. */
-export function total(items: Item[]): number {
+export async function total(items: Item[], to: Currency): Promise<number> {
   const raw = sum(items.map((i) => i.price * i.count));
-  return raw;
+  const rate = await rateOf("CNY", to);
+  return Math.round(raw * rate);
 }
 
 export function shipping(items: Item[]): number {
-  if (items.length === 0) return 0;
   return items.some((i) => i.heavy) ? 1200 : 600;
 }
`

// linesBench is a done task with that change open in its workbench. file is
// what the file reads now (nil: as the change left it).
func linesBench(t *testing.T, lang i18n.Lang, w, h int, dark bool) (*App, *ui.Tester, *[]any, func(), *string) {
	t.Helper()
	app, _, sent := benchFixture(t, lang)
	if dark {
		app.T = theme.PebbleDark()
	}
	file := strings.Repeat("x\n", 3)
	for _, r := range protocol.PatchLines(linesPatch) {
		if r.B > 0 {
			file += r.Text + "\n"
		}
	}
	patch := linesPatch
	reply := func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		switch r.Op {
		case "ports":
			return protocol.WbAnswer{Op: "ports"}, ""
		case "changes":
			return protocol.WbAnswer{Op: "changes", Kind: "repo", Base: "main", Files: []protocol.WbChange{{Path: "src/checkout/total.ts", Status: "modified", Adds: 3, Dels: 3}}}, ""
		case "diff":
			return protocol.WbAnswer{Op: "diff", Path: r.Path, Patch: patch}, ""
		case "read":
			tx := file
			return protocol.WbAnswer{Op: "read", Path: r.Path, Text: &tx}, ""
		}
		return protocol.WbAnswer{}, "unsupported"
	}
	tt := ui.NewTesterWith(app.View, w, h, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
	tt.SetDark(dark)
	step := func() {
		for i := 0; i < 3; i++ {
			tt.Frame()
			answerBench(app, sent, reply)
		}
		tt.Frame()
	}
	task := app.S.Task("t_tea")
	app.benchShow(task, "changes")
	step()
	step()
	return app, tt, sent, step, &file
}

// numberAt is the place of a line's number in the diff.
func numberAt(t *testing.T, app *App, tt *ui.Tester, side editor.DiffSide, line int) (float32, float32) {
	t.Helper()
	d := app.benchOf("t_tea").page.files["src/checkout/total.ts"].pieces[0].d
	box, ok := tt.Access("diff-lines")
	if !ok {
		t.Fatal("no diff on screen")
	}
	// Its top is under the file's name (the room over the first lines): counted from its end.
	top := box.Bounds.Y + box.Bounds.H - float32(d.LineTop(editor.DiffNew, d.New.LineCount()))
	return box.Bounds.X + 14, top + float32(d.LineTop(side, line)) + 8
}

// D1160: a drag over the numbers quotes a range, a press a line, the note is
// written under it, and one message carries them with the words.
func TestLineQuotesInTheDiff(t *testing.T) {
	app, tt, sent, step, file := linesBench(t, i18n.EN, 1400, 900, false)
	// "const rate" and "return Math.round": the 4th and 5th new lines shown.
	x, y := numberAt(t, app, tt, editor.DiffNew, 3)
	tt.Press(x, y)
	tt.Frame()
	_, y2 := numberAt(t, app, tt, editor.DiffNew, 4)
	tt.Move(x, y2)
	tt.Frame()
	if n := len(app.lineQuotesOf("t_tea")); n != 0 {
		t.Fatalf("quoted %d before the drag was let go", n)
	}
	tt.Release(x, y2)
	step()
	qs := app.lineQuotesOf("t_tea")
	if len(qs) != 1 || qs[0].Lines != (protocol.QuoteLines{Path: "src/checkout/total.ts", Side: "new", From: 7, To: 8}) || !strings.HasPrefix(qs[0].Part, "  const rate") {
		t.Fatalf("after the drag: %+v", qs)
	}
	tt.Type("What if the rate can't be read?")
	tt.Key(0, ui.KeyEnter)
	step()
	if app.lines.open != "" || qs[0].Note != "What if the rate can't be read?" {
		t.Fatalf("the note: %q open %q", qs[0].Note, app.lines.open)
	}
	// A removed line counts in the old text.
	x, y = numberAt(t, app, tt, editor.DiffOld, 7)
	tt.ClickAt(x, y)
	step()
	if qs = app.lineQuotesOf("t_tea"); len(qs) != 2 || qs[1].Lines.Side != "old" || qs[1].Lines.From != 11 {
		t.Fatalf("a removed line: %+v", qs[len(qs)-1])
	}
	tt.Type("An empty cart should ship free")
	tt.Key(0, ui.KeyEscape)
	step()

	// The task goes on: two lines above, and the rounding rewritten.
	*file = "// a\n// b\n" + strings.Replace(*file, "Math.round(raw * rate)", "roundCents(raw * rate)", 1)
	app.placeLineQuotes("t_tea")
	step()
	if qs[0].gone != true || qs[1].gone {
		t.Fatalf("changed: %v %v", qs[0].gone, qs[1].gone)
	}
	if !hasText(tt, app.L.T("lines.changed", "total.ts:7–8")) {
		t.Errorf("a changed place says nothing: %q", texts(tt))
	}
	*sent = nil
	app.taskDrafts["t_tea"] = "Two things"
	if !app.SendToTaskMode("t_tea", "Two things", "") {
		t.Fatal("not sent")
	}
	s, ok := lastSent[protocol.TaskSend](*sent)
	if !ok || s.Text != "Two things" || len(s.Quotes) != 2 || s.Quotes[1].Note != "An empty cart should ship free" {
		t.Fatalf("send %+v", s)
	}
	step()
	if len(app.lineQuotesOf("t_tea")) != 0 || !hasText(tt, "total.ts:11") {
		t.Error("the sent bubble shows its lines, and the composer lets them go")
	}
}

// The + under the pointer: a press quotes its line, and a drag from it a range.
func TestLineQuotesByThePlus(t *testing.T) {
	app, tt, _, step, _ := linesBench(t, i18n.EN, 1400, 900, false)
	x, y := numberAt(t, app, tt, editor.DiffNew, 3)
	tt.Move(x, y)
	step()
	if _, ok := tt.Access(app.L.T("lines.quote")); !ok {
		t.Fatal("no + on the line under the pointer")
	}
	_, y2 := numberAt(t, app, tt, editor.DiffNew, 5)
	tt.Press(x, y)
	tt.Frame()
	tt.Move(x, y2)
	tt.Frame()
	tt.Release(x, y2)
	step()
	qs := app.lineQuotesOf("t_tea")
	if len(qs) != 1 || qs[0].Lines.From != 7 || qs[0].Lines.To != 9 {
		t.Fatalf("dragged from the +: %+v", qs[0])
	}
	tt.Key(0, ui.KeyEscape)
	step()
	x, y = numberAt(t, app, tt, editor.DiffNew, 0)
	tt.Move(x, y)
	step()
	tt.ClickAt(x, y)
	step()
	if qs = app.lineQuotesOf("t_tea"); len(qs) != 2 || qs[1].Lines.From != 4 || qs[1].Lines.To != 4 {
		t.Fatalf("pressed the +: %+v", qs[len(qs)-1])
	}
}

// The keyboard: Return quotes the caret's line, ⇧Return grows it; chips alone may go.
func TestLineQuotesByKeyboard(t *testing.T) {
	app, tt, sent, step, _ := linesBench(t, i18n.ZH, 1400, 900, false)
	d := app.benchOf("t_tea").page.files["src/checkout/total.ts"].pieces[0].d
	d.Focus()
	step()
	for range 3 { // from the caret on line 4: over the removed 5, the added 5, to 6
		tt.Key(0, ui.KeyDown)
		tt.Frame()
		tt.Frame()
	}
	step()
	tt.Key(0, ui.KeyEnter)
	step()
	qs := app.lineQuotesOf("t_tea")
	if len(qs) != 1 || qs[0].Lines.From != 6 || qs[0].Lines.To != 6 {
		t.Fatalf("Return: %d %+v", len(qs), qs[0].Lines)
	}
	*sent = nil
	if !app.SendToTaskMode("t_tea", "", "") {
		t.Fatal("chips alone are a message")
	}
	if s, _ := lastSent[protocol.TaskSend](*sent); len(s.Quotes) != 1 || s.Text != "" {
		t.Fatalf("send %+v", s)
	}
}

// Held words are shown and changed without what stands after them.
func TestHeldWordsKeepWhatFollows(t *testing.T) {
	text := "fix it\n\n<ducter-refs>\n1. x\n</ducter-refs>"
	if heldWords(text) != "fix it" || heldEdited(text, " now ") != "now\n\n<ducter-refs>\n1. x\n</ducter-refs>" || heldEdited("plain", "x") != "x" || heldWords("<ducter-refs>\nx") != "" {
		t.Error(heldEdited(text, " now "))
	}
}

// DUCTER_LINE_SHOTS=<dir> writes the shots.
func TestLineQuotesShots(t *testing.T) {
	dir := os.Getenv("DUCTER_LINE_SHOTS")
	if dir == "" {
		t.Skip("DUCTER_LINE_SHOTS=<dir> to write the shots")
	}
	for _, c := range []struct {
		lang i18n.Lang
		w    int
		dark bool
	}{{i18n.ZH, 1400, false}, {i18n.EN, 1400, true}, {i18n.ZH, 1000, true}, {i18n.EN, 1000, false}} {
		app, tt, _, step, file := linesBench(t, c.lang, c.w, 860, c.dark)
		tt.SetScale(2)
		mode := map[bool]string{true: "dark", false: "light"}[c.dark]
		shot := func(name string) {
			tt.Advance(time.Second)
			f, err := os.Create(filepath.Join(dir, fmt.Sprintf("mac-a-%s-%d-%s-%s.png", name, c.w, c.lang, mode)))
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			if err := png.Encode(f, tt.Image()); err != nil {
				t.Fatal(err)
			}
		}
		x, y := numberAt(t, app, tt, editor.DiffNew, 3)
		tt.Move(x, y)
		step()
		shot("hover")
		_, y2 := numberAt(t, app, tt, editor.DiffNew, 4)
		tt.Press(x, y)
		tt.Frame()
		tt.Move(x, y2)
		tt.Frame()
		tt.Release(x, y2)
		step()
		tt.Type(pick(c.lang, "汇率取不到时怎么办？", "What if the rate can't be read?"))
		step()
		shot("note")
		tt.Key(0, ui.KeyEnter)
		step()
		x, y = numberAt(t, app, tt, editor.DiffOld, 7)
		tt.ClickAt(x, y)
		step()
		tt.Type(pick(c.lang, "空购物车还是要免运费", "An empty cart should still ship free"))
		tt.Key(0, ui.KeyEnter)
		step()
		shot("two")
		*file = strings.Replace(*file, "Math.round(raw * rate)", "roundCents(raw * rate)", 1)
		app.placeLineQuotes("t_tea")
		step()
		shot("changed")
		app.SendToTaskMode("t_tea", "", "")
		step()
		shot("sent")
	}
}
