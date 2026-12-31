package views

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

func one(i int) *int { return &i }

// changesFixture is a change with one of everything the page has to say.
func changesFixture() (protocol.WbAnswer, map[string]string) {
	patch := map[string]string{}
	hdr := func(p string) string { return "diff --git a/" + p + " b/" + p + "\n--- a/" + p + "\n+++ b/" + p + "\n" }
	patch["src/api/trash.ts"] = hdr("src/api/trash.ts") + `@@ -12,8 +12,14 @@ export class Trash {
   /** Moves a note to the trash. */
   async put(id: string) {
     const note = await this.notes.get(id);
-    await this.notes.remove(id);
+    if (!note) return undefined;
+    await this.notes.update(id, { trashedAt: this.clock.now() });
     return note;
   }
 
+  /** Puts a note back where it was. */
+  async restore(id: string) {
+    return this.notes.update(id, { trashedAt: undefined });
+  }
+
   list() {
@@ -48,6 +54,6 @@ export class Trash {
   // Empties what is older than the limit.
   async sweep(now: number) {
-    const old = this.list().filter((n) => now - n.trashedAt > 7 * DAY);
+    const old = this.list().filter((n) => now - n.trashedAt > 30 * DAY);
     for (const n of old) await this.notes.remove(n.id);
     return old.length;
   }
`
	var b strings.Builder
	b.WriteString(hdr("src/ui/list.tsx") + "@@ -1,240 +1,260 @@\n")
	for i := 1; i <= 240; i++ {
		fmt.Fprintf(&b, "-  oldRow(%d);\n", i)
	}
	for i := 1; i <= 260; i++ {
		fmt.Fprintf(&b, "+  <Row key={%d} note={notes[%d]} />\n", i, i)
	}
	patch["src/ui/list.tsx"] = b.String()
	patch["src/ui/menu-items.ts"] = "diff --git a/src/ui/items.ts b/src/ui/menu-items.ts\nsimilarity index 96%\nrename from src/ui/items.ts\nrename to src/ui/menu-items.ts\n--- a/src/ui/items.ts\n+++ b/src/ui/menu-items.ts\n@@ -3,4 +3,4 @@ export const items = [\n   { id: \"open\" },\n-  { id: \"delete\" },\n+  { id: \"trash\" },\n   { id: \"share\" },\n ];\n"
	patch["src/old/confirm.ts"] = hdr("src/old/confirm.ts") + "@@ -1,3 +0,0 @@\n-export function confirmDelete() {\n-  return window.confirm(\"Delete?\");\n-}\n"
	patch["test/trash.test.ts"] = hdr("test/trash.test.ts") + "@@ -8,3 +8,7 @@ test(\"put\", async () => {\n   expect(await trash.list()).toHaveLength(1);\n });\n \n+test(\"restore puts it back\", async () => {\n+  await trash.restore(\"n1\");\n+  expect(await trash.list()).toHaveLength(0);\n+});\n"
	files := []protocol.WbChange{
		{Path: "src/api/trash.ts", Status: "modified", Adds: 8, Dels: 2},
		{Path: "src/ui/list.tsx", Status: "modified", Adds: 260, Dels: 240},
		{Path: "src/ui/menu-items.ts", From: "src/ui/items.ts", Status: "renamed", Adds: 1, Dels: 1},
		{Path: "src/shared/time.ts", From: "src/ui/time.ts", Status: "renamed"},
		{Path: "src/old/confirm.ts", Status: "deleted", Dels: 3},
		{Path: "assets/empty-trash.png", Status: "added", Binary: true},
		{Path: "test/trash.test.ts", Status: "modified", Adds: 4, Test: true},
	}
	for i := range 4 {
		p := fmt.Sprintf("test/pages/page-%d.test.ts", i+1)
		files = append(files, protocol.WbChange{Path: p, Status: "modified", Adds: 1, Dels: 1, Test: true, Alike: one(0)})
		patch[p] = hdr(p) + "@@ -3,3 +3,3 @@\n import { page } from \"./page\";\n-import { remove } from \"../api\";\n+import { trash } from \"../api\";\n \n"
	}
	files = append(files, protocol.WbChange{Path: "bun.lock", Status: "modified", Adds: 41, Dels: 12, Made: "lock"})
	al := protocol.WbAlike{Files: 4, Besides: 1}
	al.Lines = append(al.Lines, struct {
		K    string `json:"k"`
		Text string `json:"text"`
	}{"del", `import { remove } from "../api";`}, struct {
		K    string `json:"k"`
		Text string `json:"text"`
	}{"add", `import { trash } from "../api";`})
	return protocol.WbAnswer{Op: "changes", Kind: "repo", Base: "main", Files: files, Alike: []protocol.WbAlike{al}}, patch
}

func changesReply(ch protocol.WbAnswer, patch map[string]string, asked map[string]int) func(r protocol.WbRequest) (protocol.WbAnswer, string) {
	return func(r protocol.WbRequest) (protocol.WbAnswer, string) {
		switch r.Op {
		case "ports":
			return protocol.WbAnswer{Op: "ports"}, ""
		case "changes":
			return ch, ""
		case "diff":
			asked[r.Path]++
			if since := patch["since:"+r.Path]; r.Since != "" && since != "" {
				return protocol.WbAnswer{Op: "diff", Path: r.Path, Patch: since, Since: true, Version: "v" + r.Path}, ""
			}
			return protocol.WbAnswer{Op: "diff", Path: r.Path, Patch: patch[r.Path], Version: "v" + r.Path}, ""
		case "seen":
			kept := []string{}
			for _, f := range r.Files {
				kept = append(kept, f.Path)
			}
			return protocol.WbAnswer{Op: "seen", Kept: kept}, ""
		case "read":
			img := image.NewRGBA(image.Rect(0, 0, 320, 180))
			for x := range 320 {
				for y := range 180 {
					img.Set(x, y, color.RGBA{uint8(200 - x/4), uint8(150 + y/4), 130, 255})
				}
			}
			var buf bytes.Buffer
			_ = png.Encode(&buf, img)
			return protocol.WbAnswer{Op: "read", Path: r.Path, Binary: true, Image: "data:image/png;base64," + base64.StdEncoding.EncodeToString(buf.Bytes())}, ""
		}
		return protocol.WbAnswer{}, "unsupported"
	}
}

func changesBench(t *testing.T, lang i18n.Lang, dark bool, ch protocol.WbAnswer, patch map[string]string) (*App, *ui.Tester, func(), map[string]int) {
	t.Helper()
	asked := map[string]int{}
	app, tt, step := changesBenchBy(t, lang, dark, changesReply(ch, patch, asked), new(bool))
	return app, tt, step, asked
}

// changesBenchBy is the page over a home that answers by reply; mute, it says nothing.
func changesBenchBy(t *testing.T, lang i18n.Lang, dark bool, reply func(protocol.WbRequest) (protocol.WbAnswer, string), mute *bool) (*App, *ui.Tester, func()) {
	t.Helper()
	app, _, sent := benchFixture(t, lang)
	f := &ascFixture{app: app, n: 100}
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		f.at(6*time.Minute, protocol.TaskStream("t_tea"), protocol.OriginUser, protocol.KindTaskEvent, protocol.TaskEvent{TaskID: "t_tea", Role: "user", From: "user", Text: pick(lang, "删掉的笔记先放进废纸篓，三十天后再真的删。", "Put deleted notes in a trash first, and really delete them after thirty days.")}),
	}})
	if dark {
		app.T = theme.PebbleDark()
	}
	tt := ui.NewTesterWith(app.View, 1400, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
	tt.SetDark(dark)
	step := func() {
		for range 6 {
			tt.Frame()
			if !*mute {
				answerBench(app, sent, reply)
			}
		}
		tt.Frame()
		tt.Advance(300 * time.Millisecond)
	}
	app.benchShow(app.S.Task("t_tea"), "changes")
	step()
	return app, tt, step
}

// D1285: one scroll, in the home's order, what says nothing new closed and
// saying why; a file far down is read only as it comes near.
func TestChangesAreOneScroll(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		ch, patch := changesFixture()
		app, tt, step, asked := changesBench(t, lang, lang == i18n.EN, ch, patch)
		L := app.L
		for _, w := range []string{"trash.ts", "list.tsx", L.T("wb.changes.files", 12), L.T("lines.rest.del", 200)} {
			if !hasText(tt, w) {
				t.Errorf("%s: no %q: %q", lang, w, texts(tt))
			}
		}
		if f := app.benchOf("t_tea").page.files["src/api/trash.ts"]; f == nil || f.odd || len(f.pieces) != 1 || len(f.pieces[0].d.Hunks()) == 0 {
			t.Errorf("%s: the first file's change isn't there: %+v", lang, f)
		}
		if asked["bun.lock"]+asked["test/pages/page-1.test.ts"]+asked["src/old/confirm.ts"] != 0 {
			t.Errorf("%s: read what is closed: %v", lang, asked)
		}
		tt.SetScale(2)
		if !strings.Contains(texts(tt), strings.TrimSpace(L.T("changes.asked"))) {
			t.Errorf("%s: what was asked isn't over the change", lang)
		}
		saidShot(t, tt, fmt.Sprintf("changes-%s-1-top", lang))
		tt.SetSize(1000, 800)
		step()
		saidShot(t, tt, fmt.Sprintf("changes-%s-1b-1000", lang))
		tt.SetSize(1400, 900)
		step()
		p := &app.benchOf("t_tea").page
		go2 := func(file, name string) {
			p.reveal(app.benchOf("t_tea").changes, file, nil)
			step()
			step()
			if p.aim != "" {
				t.Errorf("%s: still on its way to %s", lang, file)
			}
			saidShot(t, tt, fmt.Sprintf("changes-%s-%s", lang, name))
		}
		// Both sides of a file written anew show their start.
		go2("src/ui/list.tsx", "2-whole")
		p.scroll.Y += 520
		step()
		saidShot(t, tt, fmt.Sprintf("changes-%s-2b-cut", lang))
		if !hasText(tt, L.T("lines.rest.add", 180)) {
			t.Errorf("%s: the new text isn't there: %q", lang, texts(tt))
		}
		go2("src/ui/menu-items.ts", "3-renamed")
		p.list = true
		step()
		saidShot(t, tt, fmt.Sprintf("changes-%s-3b-list", lang))
		p.list = false
		step()
		go2("src/old/confirm.ts", "4-gone")
		p.folds["src/shared/time.ts"] = false
		go2("test/trash.test.ts", "5-tests")
		if !hasText(tt, L.T("changes.alike.tests", 4)) || !hasText(tt, L.T("changes.made.lock")) || !hasText(tt, L.T("changes.alike.besides.one")) {
			t.Errorf("%s: the closed ones don't say why: %q", lang, texts(tt))
		}
	}
}

// The page stays under the reader's eyes, and their own hand ends a jump.
func TestChangesStayInPlace(t *testing.T) {
	ch, patch := changesFixture()
	app, tt, step, _ := changesBench(t, i18n.EN, false, ch, patch)
	b := app.benchOf("t_tea")
	b.page.reveal(b.changes, "test/trash.test.ts", nil)
	step()
	step()
	y := b.page.scroll.Y
	b.page.seq++ // the change is read again, and is the same
	step()
	if b.page.scroll.Y != y {
		t.Errorf("read again, the page moved from %v to %v", y, b.page.scroll.Y)
	}
	b.page.reveal(b.changes, "src/api/trash.ts", nil)
	tt.Frame()
	b.page.scroll.Y = 300
	step()
	if b.page.aim != "" || b.page.scroll.Y < 250 {
		t.Errorf("their hand didn't win: aim %q at %v", b.page.aim, b.page.scroll.Y)
	}
}

func TestLongChangeShowsBothStarts(t *testing.T) {
	_, patch := changesFixture()
	rows := protocol.PatchLines(patch["src/ui/list.tsx"])
	f := &fileDiff{rows: rows, more: map[int]int{}, upto: longStart}
	f.lay()
	if len(f.pieces) != 2 || f.pieces[1].cut == nil || f.pieces[1].cut.To-f.pieces[1].cut.From != 200 || f.tail == nil || f.tail.To-f.tail.From != 180 || f.rest != 0 {
		t.Fatalf("%d pieces, tail %+v, rest %d", len(f.pieces), f.tail, f.rest)
	}
	if r := f.pieces[1].rows[1]; r.K != "add" || r.B != 1 {
		t.Errorf("the new text starts at %+v", r)
	}
	if h := f.pieces[1].patch.Hunks[0]; h.NewStart != 1 || h.NewLines != 80 {
		t.Errorf("its numbers: %+v", h)
	}
	f.more[1] = 600
	f.lay()
	if f.pieces[0].rows[len(f.pieces[0].rows)-1].A != 240 && len(f.pieces) != 1 {
		t.Errorf("asked for, the removed lines aren't all there: %d pieces", len(f.pieces))
	}
}

// Merge is offered only where it can go through, and what is in the way is said once.
func TestStuckMergeOffersTheWayOn(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		ch, patch := changesFixture()
		ch.Files[0].Clash = true
		app, tt, step, _ := changesBench(t, lang, false, ch, patch)
		task := app.S.Task("t_tea")
		r := &protocol.Refusal{Code: "conflict", Facts: map[string]any{"branch": "ducter/oolong", "base": "main", "files": []any{"src/api/trash.ts"}}, Ways: []protocol.RefusalWay{{Do: "ask"}}}
		if task.Card == nil {
			task.Card = &protocol.TaskCard{TaskID: task.ID}
		}
		task.Card.Changes = &protocol.DiffStat{Files: 12, Adds: 314, Dels: 260, Stuck: r}
		step()
		if hasText(tt, app.L.T("result.merge", "main")) {
			t.Errorf("%s: Merge is offered and can't go through", lang)
		}
		if n := strings.Count(texts(tt), app.L.Stuck(r)); app.L.Stuck(r) == "" || n != 2 { // by each of its two buttons: the result's, and the end of the page's
			t.Errorf("%s: what is in the way is said %d times: %q", lang, n, texts(tt))
		}
		if way := app.L.RefusalWays(r); len(way) != 1 || !hasText(tt, way[0].Label) {
			t.Errorf("%s: no way on", lang)
		}
		saidShot(t, tt, fmt.Sprintf("changes-%s-6-stuck", lang))
	}
}

// D1285: the whole change by keyboard: a removed line too, from file to file, a
// closed one stopped at by its name, a note and back to its line, and sent.
func TestChangesByKeyboard(t *testing.T) {
	ch, patch := changesFixture()
	app, tt, step, _ := changesBench(t, i18n.ZH, false, ch, patch)
	b := app.benchOf("t_tea")
	k := &b.page.keys
	k.start = true
	step()
	if k.here != (changesHere{id: "src/api/trash.ts", row: -1}) || !tt.Focused("src/api/trash.ts") {
		t.Fatalf("opened by a press, the keyboard is at %+v", k.here)
	}
	press := func(mods ui.Modifiers, key ui.Key) {
		t.Helper()
		tt.Key(mods, key)
		step()
		step()
	}
	line := func() string {
		d := b.page.files[k.here.id]
		if k.here.row < 0 || d == nil {
			return "name:" + k.here.id
		}
		r := d.pieces[k.here.piece].rows[k.here.row]
		return r.K + ":" + strings.TrimSpace(r.Text)
	}
	want := func(what, is string) {
		t.Helper()
		if line() != is {
			t.Fatalf("%s: at %q, want %q", what, line(), is)
		}
	}
	press(0, ui.KeyDown)
	want("into the file", "ctx:/** Moves a note to the trash. */")
	for range 3 {
		press(0, ui.KeyDown)
	}
	want("a removed line", "del:await this.notes.remove(id);")
	tt.SetScale(2)
	saidShot(t, tt, "keys-1-line")
	press(0, ui.KeyEnter)
	tt.Type("为什么不真的删？")
	step()
	saidShot(t, tt, "keys-2-writing")
	press(0, ui.KeyEnter)
	qs := app.lineQuotesOf("t_tea")
	if len(qs) != 1 || qs[0].Lines.Side != "old" || qs[0].Lines.From != 15 || qs[0].Note != "为什么不真的删？" {
		t.Fatalf("the note: %+v", qs[0])
	}
	press(0, ui.KeyDown)
	want("on from the note's line", "add:if (!note) return undefined;")
	press(ui.Shift, ui.KeyDown)
	press(0, ui.KeyEnter)
	press(0, ui.KeyEscape)
	if qs = app.lineQuotesOf("t_tea"); len(qs) != 2 || qs[1].Lines.From != 15 || qs[1].Lines.To != 16 || app.Route != RouteTask {
		t.Fatalf("two lines, and Esc closes the note only: %+v route %v", qs[len(qs)-1], app.Route)
	}
	at := line()
	press(0, ui.KeyP)
	want("P with nothing before it", at)
	press(0, ui.KeyN)
	want("N", "del:oldRow(1);")
	press(0, ui.KeyUp)
	want("over its first line", "ctx:}")
	if k.here.id != "src/api/trash.ts" {
		t.Fatalf("the file before: %+v", k.here)
	}
	// To the end, by files: closed ones and groups by their names.
	var names []string
	for range 20 {
		was := k.here.id
		press(0, ui.KeyN)
		if k.here.id == was {
			break
		}
		names = append(names, k.here.id)
	}
	if len(names) < 6 || !slices.Contains(names, "src/old/confirm.ts") || !strings.HasPrefix(names[len(names)-1], "made:") {
		t.Errorf("N went by %v", names)
	}
	want("a group", "name:"+names[len(names)-1])
	saidShot(t, tt, "keys-3b-name")
	if !tt.Focused("bun.lock") {
		t.Error("the group's name has no keyboard")
	}
	b.page.scroll.Y = b.page.scroll.MaxY
	step()
	saidShot(t, tt, "keys-3-end")
	if !hasText(tt, app.L.T("lines.send.n", 2)) {
		t.Errorf("no way to send at the end: %q", texts(tt))
	}
	press(ui.Cmd, ui.KeyEnter)
	if len(app.lineQuotesOf("t_tea")) != 0 {
		t.Error("not sent")
	}
	step()
	saidShot(t, tt, "keys-4-sent")
}

// D1285: Merge never comes up where Send was pressed: not while the notes are on
// their way, nor after they were refused, whichever way they went. It is back
// once the task has worked on them.
func TestSendTwiceNeverMerges(t *testing.T) {
	for _, way := range []string{"end", "keys", "box"} {
		ch, patch := changesFixture()
		app, tt, step, _ := changesBench(t, i18n.EN, false, ch, patch)
		var out []any
		send := app.Send
		app.Send = func(m any) error { out = append(out, m); return send(m) }
		merged := func() bool {
			for _, m := range out {
				if x, ok := m.(protocol.TaskAction); ok && (x.Action == "merge" || x.Action == "open_pr") {
					return true
				}
			}
			return false
		}
		task, b := app.S.Task("t_tea"), app.benchOf("t_tea")
		end := func() {
			b.page.scroll.Y = b.page.scroll.MaxY
			step()
			b.page.scroll.Y = b.page.scroll.MaxY
			step()
		}
		merges := func() int { return strings.Count(texts(tt), app.L.T("result.merge", "main")) }
		end()
		all := merges()
		app.setLineQuotes("t_tea", []*lineDraft{{LineQuote: protocol.LineQuote{ID: "a", Lines: protocol.QuoteLines{Path: "src/api/trash.ts", Side: "new", From: 15, To: 15}, Part: "x", Note: "why?"}}})
		end()
		at, ok := tt.Access(app.L.T("lines.send.one", 1))
		if !ok {
			t.Fatalf("%s: no Send at the end: %q", way, texts(tt))
		}
		x, y := at.Bounds.X+at.Bounds.W/2, at.Bounds.Y+at.Bounds.H/2
		switch way {
		case "end":
			tt.ClickAt(x, y)
		case "keys":
			b.page.keys.here, b.page.keys.grab = changesHere{id: "made:lock", row: -1}, true
			step()
			tt.Key(ui.Cmd, ui.KeyEnter)
		case "box":
			app.SendToTaskMode("t_tea", "and this", "")
		}
		tt.Frame()
		if len(app.lineQuotesOf("t_tea")) != 0 {
			t.Fatalf("%s: not sent", way)
		}
		for range 3 { // the same place again, at once and as the page settles
			tt.ClickAt(x, y)
			tt.Advance(100 * time.Millisecond)
			tt.Frame()
		}
		if merged() || merges() >= all {
			t.Errorf("%s: the second press merges, or could", way)
		}
		for i := range task.Sends {
			task.Sends[i].Failed = "no"
		}
		end()
		if merges() >= all {
			t.Errorf("%s: refused, and the old work is offered at the end", way)
		}
		app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{(&ascFixture{app: app, n: 9000}).at(time.Minute, protocol.TaskStream("t_tea"), protocol.OriginUser, protocol.KindTaskEvent, protocol.TaskEvent{TaskID: "t_tea", Role: "assistant", Text: "Fixed."})}})
		end()
		if merges() != all {
			t.Errorf("%s: it answered, and Merge isn't back: %d, had %d", way, merges(), all)
		}
	}
}

// The page lays the grounds behind the viewer's lines: in the very frame a new
// width wraps the lines otherwise, they are where the lines are.
func TestChangeGroundsFollowTheLines(t *testing.T) {
	ch, patch := changesFixture()
	app, tt, step, _ := changesBench(t, i18n.EN, false, ch, patch)
	d := app.benchOf("t_tea").page.files["src/api/trash.ts"].pieces[0].d
	grounds := func(img image.Image) (rows []int) {
		m, _ := tt.Access("diff-lines")
		box := m.Bounds
		x := int(box.X+box.W) - 6
		for y := int(box.Y); y < min(int(box.Y+box.H), img.Bounds().Dy()); y++ {
			c := color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA)
			switch (ui.Color{R: c.R, G: c.G, B: c.B, A: 255}) {
			case app.T.Added:
				rows = append(rows, y)
			case app.T.Deleted:
				rows = append(rows, -y)
			}
		}
		return rows
	}
	before := grounds(tt.Image())
	if len(before) < 100 {
		t.Fatalf("the grounds aren't the theme's own: %d rows", len(before))
	}
	tall := d.LineTop(editor.DiffNew, d.New.LineCount())
	tt.SetSize(1000, 900)
	tt.Frame()
	first := grounds(tt.Image())
	step()
	if d.LineTop(editor.DiffNew, d.New.LineCount()) == tall {
		t.Fatal("the lines wrap as before: this shows nothing")
	}
	if last := grounds(tt.Image()); !slices.Equal(first, last) {
		t.Errorf("the grounds came a frame late: %d rows, then %d", len(first), len(last))
	}
}
