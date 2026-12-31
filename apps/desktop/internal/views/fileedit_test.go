package views

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

const roast = "export const roast = {\n  light: 9,\n  medium: 11,\n  dark: 13,\n};\n"

// openRoast opens a file in the editor; writes are answered by say, which sees each.
func openRoast(t *testing.T, lang i18n.Lang, say func(r protocol.WbRequest) (protocol.WbAnswer, string)) (*App, *ui.Tester, *benchFile, func()) {
	app, tt, sent := benchFixture(t, lang)
	app.Status = client.Connected
	app.benchShow(app.S.Task("t_tea"), "files")
	step := func() {
		for range 4 {
			tt.Frame()
			answerBench(app, sent, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
				switch r.Op {
				case "read":
					s := roast
					return protocol.WbAnswer{Op: "read", Path: r.Path, Version: "v1", Text: &s}, ""
				case "files":
					return protocol.WbAnswer{Op: "files", Entries: []protocol.WbEntry{{Name: "roast.ts", Kind: "f"}}}, ""
				case "changes":
					return protocol.WbAnswer{Op: "changes", Kind: "repo", Base: "main"}, ""
				case "write":
					return say(r)
				}
				return protocol.WbAnswer{}, "unsupported"
			})
		}
		tt.Frame()
	}
	app.benchOpenFile("t_tea", "src/roast.ts")
	step()
	f := app.benchOf("t_tea").file
	if f == nil || f.st == nil {
		t.Fatal("the file didn't open")
	}
	return app, tt, f, step
}

func put(f *benchFile, old, new string) {
	f.st.Buffer.Set(strings.Replace(f.st.Buffer.String(), old, new, 1))
}

// What is typed while a save is on its way stays, and isn't called saved.
func TestFileTypedOnWhileSaving(t *testing.T) {
	var f *benchFile
	var got []protocol.WbRequest
	app, tt, f, step := openRoast(t, i18n.EN, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		got = append(got, r)
		if len(got) == 1 {
			put(f, "9", "9.5")
		}
		s := "// the task's\n" + r.Text
		return protocol.WbAnswer{Op: "write", Path: r.Path, Saved: true, Text: &s, Version: "v2"}, ""
	})
	put(f, "9", "8")
	put(f, "8", "9 ")
	app.benchSave("t_tea", f)
	step()
	if len(got) != 1 || !f.unsaved() || !strings.Contains(f.st.Buffer.String(), "9.5") || !strings.Contains(texts(tt), app.L.T("wb.unsaved")) {
		t.Fatalf("%d %v %q", len(got), f.unsaved(), f.st.Buffer.String())
	}
	app.benchSave("t_tea", f)
	step()
	if len(got) != 2 || got[1].ID == got[0].ID || *got[1].Was != got[0].Text || got[1].Base != "" {
		t.Fatalf("%+v", got)
	}
	// Both kept: the editor has the file as it is.
	if f.unsaved() || !strings.HasPrefix(f.st.Buffer.String(), "// the task's\n") {
		t.Fatalf("%v %q", f.unsaved(), f.st.Buffer.String())
	}
}

// An answer that never comes: said so, and the same is sent under the same word.
func TestFileAnswerLost(t *testing.T) {
	app, tt, sent := benchFixture(t, i18n.EN)
	app.Status = client.Connected
	now := time.Now()
	app.Now = func() time.Time { return now }
	app.benchShow(app.S.Task("t_tea"), "files")
	app.benchOpenFile("t_tea", "src/roast.ts")
	f := app.benchOf("t_tea").file
	answerBench(app, sent, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		s := roast
		return protocol.WbAnswer{Op: r.Op, Path: r.Path, Version: "v1", Text: &s}, ""
	})
	put(f, "9", "8")
	app.benchSave("t_tea", f)
	first := (*sent)[len(*sent)-1].(protocol.WbReq)
	now = now.Add(editWait + time.Second)
	tt.Frame()
	if f.saving || !strings.Contains(strings.ReplaceAll(texts(tt), "\u00a0", " "), "never writes it twice") {
		t.Fatalf("%v %q", f.saving, texts(tt))
	}
	*sent = nil
	app.benchSave("t_tea", f)
	again := (*sent)[len(*sent)-1].(protocol.WbReq)
	if again.Req.ID == "" || again.Req.ID != first.Req.ID || again.Req.Text != first.Req.Text || *again.Req.Was != roast {
		t.Fatalf("%+v\n%+v", first.Req, again.Req)
	}
	// Left and come back to: as they left it.
	b := app.benchOf("t_tea")
	b.leaveFile()
	app.benchOpenFile("t_tea", "src/roast.ts")
	if b.file != f || !f.unsaved() {
		t.Fatal("what was typed is gone")
	}
}

// Both wrote on the same lines: both are shown, and what they chose goes under a word of its own.
func TestFileBothWrote(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		var got []protocol.WbRequest
		its := strings.NewReplacer("light: 9", "light: 8.5", "  dark: 13,\n", "", "medium", "medium").Replace("// minutes\n" + roast)
		app, tt, f, step := openRoast(t, lang, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
			got = append(got, r)
			if len(got) > 1 {
				return protocol.WbAnswer{Op: "write", Path: r.Path, Saved: true, Text: &r.Text, Version: "v3"}, ""
			}
			l := func(s string) *string { return &s }
			return protocol.WbAnswer{Op: "write", Path: r.Path, Version: "v2", Text: &its, Merged: strings.Replace(its, "11", "12", 1), Clashes: []protocol.WbClash{
				{From: 3, To: 3, Now: l("  light: 8.5,"), Yours: l("  light: 10,")},
				{From: 5, To: 4, Yours: l("  dark: 14,")},
			}}, ""
		})
		put(f, "9", "10")
		put(f, "11", "12")
		put(f, "13", "14")
		app.benchSave("t_tea", f)
		step()
		benchShot(t, tt, "mac-"+string(lang)+"-file-both")
		light := app.T
		app.T = theme.PebbleDark()
		tt.SetDark(true)
		tt.Frame()
		benchShot(t, tt, "mac-"+string(lang)+"-file-both-dark")
		app.T = light
		tt.SetDark(false)
		tt.Frame()
		for _, w := range []string{app.L.T("edit.clash"), app.L.T("edit.clash.gone"), "light: 8.5,", "light: 10,", "dark: 14,"} {
			if !strings.Contains(texts(tt), w) {
				t.Fatalf("%s: no %q: %q", lang, w, texts(tt))
			}
		}
		// Where each stands: its number, and the line above and below.
		if s := f.spot(0); s.from != 3 || s.above.n != 2 || !strings.Contains(s.below.text, "medium: 12") {
			t.Fatalf("%+v", s)
		}
		if s := f.spot(1); s.from != 5 || s.above.n != 4 || s.below.n != 5 || s.below.text != "};" {
			t.Fatalf("%+v", s)
		}
		if err := tt.Click(app.L.T("edit.use.its")); err != nil {
			t.Fatal(err)
		}
		step()
		if len(got) != 1 {
			t.Fatal("saved before the last one was chosen")
		}
		if err := tt.Click(app.L.T("edit.use.mine")); err != nil {
			t.Fatal(err)
		}
		step()
		want := "// minutes\nexport const roast = {\n  light: 8.5,\n  medium: 12,\n  dark: 14,\n};\n"
		if len(got) != 2 || got[1].Text != want || *got[1].Was != its || got[1].Base != "v2" || got[1].ID == got[0].ID {
			t.Fatalf("%s: %+v", lang, got)
		}
		if f.unsaved() || f.clash != nil {
			t.Fatal("not saved")
		}
		benchShot(t, tt, "mac-"+string(lang)+"-file-after")
	}
}

func TestAnEmptiedFileIsWritten(t *testing.T) {
	was := "x"
	b, _ := json.Marshal(protocol.WbRequest{Op: "write", Path: "a", Was: &was, ID: "e1"})
	for _, w := range []string{`"text":""`, `"was":"x"`, `"id":"e1"`} {
		if !strings.Contains(string(b), w) {
			t.Errorf("%s: no %s", b, w)
		}
	}
}

// Back at the file they opened after a save whose answer never came: what is
// in the file isn't known, so it can still be saved.
func TestFileBackAfterLostAnswer(t *testing.T) {
	n := 0
	app, _, f, step := openRoast(t, i18n.EN, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		if n++; n == 1 {
			return protocol.WbAnswer{}, "failed"
		}
		return protocol.WbAnswer{Op: "write", Path: r.Path, Saved: true, Text: &r.Text, Version: "v3"}, ""
	})
	put(f, "9", "8")
	app.benchSave("t_tea", f)
	step()
	put(f, "8", "9")
	if f.st.Buffer.String() != roast || !f.unsaved() {
		t.Fatal("nothing to save")
	}
	app.benchSave("t_tea", f)
	step()
	if n != 2 || f.unsaved() {
		t.Fatal(n, f.unsaved())
	}
}

// The task deleted or renamed the file: said, and it goes back with their words.
func TestFileGone(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		var got []protocol.WbRequest
		app, tt, f, step := openRoast(t, lang, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
			if got = append(got, r); !r.Back {
				return protocol.WbAnswer{}, "missing"
			}
			return protocol.WbAnswer{Op: "write", Path: r.Path, Saved: true, Text: &r.Text, Version: "v3"}, ""
		})
		put(f, "9", "8")
		app.benchSave("t_tea", f)
		step()
		benchShot(t, tt, "mac-"+string(lang)+"-file-gone")
		if !f.unsaved() || f.lost {
			t.Fatal("not kept")
		}
		if err := tt.Click(app.L.T("wb.gone.back")); err != nil {
			t.Fatal(err)
		}
		step()
		if len(got) != 2 || got[1].ID != got[0].ID || f.unsaved() || f.gone {
			t.Fatalf("%+v", got)
		}
	}
}
