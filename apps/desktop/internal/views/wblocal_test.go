package views

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D1083: a working copy on this Mac is listed and read here, never through the home; a save from it
// checks with the home that the file is still what was opened.
func TestWorkbenchReadsAWorkingCopyHere(t *testing.T) {
	dir := t.TempDir()
	_ = os.MkdirAll(filepath.Join(dir, "src"), 0o755)
	_ = os.WriteFile(filepath.Join(dir, "main.ts"), []byte("const teas = [];\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "file10.txt"), []byte("x"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "file2.txt"), []byte("x"), 0o644)
	_ = os.MkdirAll(filepath.Join(dir, ".git"), 0o755)
	app, sent := iaApp(t, i18n.EN)
	app.Status = client.Connected
	f := &ascFixture{app: app}
	id, ts := "t_here", protocol.TaskStream("t_here")
	place := protocol.Place{Kind: "folder", Device: "local", Path: dir}
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		f.at(time.Minute, ts, protocol.OriginPartner, protocol.KindTaskOpen, protocol.TaskOpen{TaskID: id, Title: "Tea", Harness: "claude-code", Place: place, Brief: "tea"}),
	}})
	*sent = nil
	var got *protocol.WbAnswer
	app.wbAsk(id, protocol.WbRequest{Op: "files"}, func(ans *protocol.WbAnswer, _, _ string) { got = ans })
	if got == nil || len(*sent) != 0 {
		t.Fatalf("the list went to the home: %#v %#v", got, *sent)
	}
	var names []string
	for _, e := range got.Entries {
		names = append(names, e.Name)
	}
	if want := "src file2.txt file10.txt main.ts"; joinSp(names) != want {
		t.Fatalf("entries %q, want %q", joinSp(names), want)
	}
	app.benchOpenFile(id, "main.ts")
	b := app.benchOf(id)
	if b.file.answer == nil || b.file.answer.Text == nil || *b.file.answer.Text != "const teas = [];\n" || len(*sent) != 0 {
		t.Fatalf("read %#v sent %#v", b.file.answer, *sent)
	}
	if _, code, _ := app.wbLocal(id, protocol.WbRequest{Op: "read", Path: "../x"}); code != "outside" {
		t.Fatalf("outside: %q", code)
	}
	// Save: against the text that was opened. It changed at the home since, so no version is claimed for it: a home from
	// before this refuses, and one that knows it merges.
	app.Status = client.Connected
	b.file.st.Buffer.Set("mine\n")
	app.benchSave(id, b.file)
	answerBench(app, sent, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		tx := "const teas = [\"oolong\"];\n"
		return protocol.WbAnswer{Op: "read", Path: r.Path, Version: "v9", Text: &tx}, ""
	})
	answerBench(app, sent, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		if r.Op != "write" || r.Base != "" || r.Was == nil || *r.Was != "const teas = [];\n" {
			t.Fatalf("%+v", r)
		}
		return protocol.WbAnswer{}, "conflict"
	})
	if b.file.wrong == "" || !b.file.unsaved() {
		t.Fatal("refused, and that isn't said")
	}
	// Unchanged at the home: written over the home's version.
	var wroteBase string
	app.benchSave(id, b.file)
	answerBench(app, sent, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		tx := "const teas = [];\n"
		return protocol.WbAnswer{Op: "read", Path: r.Path, Version: "v9", Text: &tx}, ""
	})
	answerBench(app, sent, func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		wroteBase = r.Base
		return protocol.WbAnswer{Op: "write", Path: r.Path, Version: "v10"}, ""
	})
	if wroteBase != "v9" {
		t.Fatalf("written over %q, want the home's v9", wroteBase)
	}
}

func joinSp(xs []string) string {
	out := ""
	for i, x := range xs {
		if i > 0 {
			out += " "
		}
		out += x
	}
	return out
}
