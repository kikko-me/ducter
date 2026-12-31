package views

import (
	"slices"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

const sincePatch = `diff --git a/src/api/trash.ts b/src/api/trash.ts
--- a/src/api/trash.ts
+++ b/src/api/trash.ts
@@ -13,5 +13,5 @@ export class Trash {
   async put(id: string) {
     const note = await this.notes.get(id);
-    if (!note) return undefined;
+    if (!note) throw new Missing(id);
     await this.notes.update(id, { trashedAt: this.clock.now() });
     return note;
`

var lookedOn = time.Now().Add(-40 * time.Minute).UTC().Format(time.RFC3339)

// D1285: coming back to a change that moved on, what moved is shown, against
// what they saw; the rest is one closed line, and all of it a press away.
func TestChangesSinceYouLooked(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		ch, patch := changesFixture()
		for i := range ch.Files {
			ch.Files[i].Version = "v" + ch.Files[i].Path
		}
		var fresh string
		for _, f := range ch.Files {
			if f.Path != "src/api/trash.ts" && !startsShut(f) && !f.Test {
				fresh = f.Path
				break
			}
		}
		ch.Look = &protocol.WbLook{At: lookedOn, Changed: []string{"src/api/trash.ts"}, Unseen: []string{fresh}, Gone: []string{"src/api/old-trash.ts"}}
		whole := patch["src/api/trash.ts"]
		patch["since:src/api/trash.ts"] = sincePatch
		app, tt, step, _ := changesBench(t, lang, lang == i18n.EN, ch, patch)
		L, p := app.L, &app.benchOf("t_tea").page
		if !p.seen.since || !hasText(tt, L.T("changes.since")) || !hasText(tt, L.T("changes.unseen")) || !hasText(tt, L.T("changes.back")) || !hasText(tt, L.T("changes.same", len(ch.Files)-2)) {
			t.Fatalf("%s: not what changed since: %q", lang, texts(tt))
		}
		if d := p.files["src/api/trash.ts"]; d == nil || d.patch != sincePatch || !d.pieces[0].mute {
			t.Errorf("%s: not against what they saw: %+v", lang, d)
		}
		tt.SetScale(2)
		saidShot(t, tt, "since-"+string(lang)+"-1")
		// The keyboard passes over a removed line here: it is in neither the file nor the base.
		x := p.files["src/api/trash.ts"].pieces[0]
		for i := nextRow(x, -1, 1); i >= 0; i = nextRow(x, i, 1) {
			if x.rows[i].K == "del" {
				t.Errorf("%s: stops at a line that is nowhere", lang)
			}
		}
		tt.SetSize(1000, 800)
		step()
		saidShot(t, tt, "since-"+string(lang)+"-2-1000")
		tt.SetSize(1400, 900)
		p.showSince(false)
		step()
		if d := p.files["src/api/trash.ts"]; d == nil || d.patch != whole || !hasText(tt, L.T("wb.changes.files", len(ch.Files))) {
			t.Errorf("%s: all of it isn't there", lang)
		}
		saidShot(t, tt, "since-"+string(lang)+"-3-all")
		// To a line of the base from a chip: the whole change has it.
		p.showSince(true)
		p.reveal(app.benchOf("t_tea").changes, "src/api/trash.ts", &protocol.QuoteLines{Path: "src/api/trash.ts", Side: "old", From: 15, To: 15})
		if p.seen.since {
			t.Errorf("%s: a line of the base has no place here", lang)
		}
	}
}

// A file is seen once its end stood still in view while the window is in
// front; what the home doesn't keep isn't; and only then is it all seen.
func TestChangesSeen(t *testing.T) {
	ch, patch := changesFixture()
	var files []protocol.WbChange
	for _, f := range ch.Files {
		if f.Path == "src/api/trash.ts" || f.Made == "lock" {
			f.Version = "v" + f.Path
			files = append(files, f)
		}
	}
	ch.Files, ch.Alike, ch.More = files, nil, 0
	app, tt, frames, _ := changesBench(t, i18n.EN, false, ch, patch)
	now := time.Now()
	app.Now = func() time.Time { return now }
	step := func() { now = now.Add(300 * time.Millisecond); frames() }
	var asked []protocol.WbSeen
	var last string
	send := app.Send
	app.Send = func(m any) error {
		if r, ok := m.(protocol.WbReq); ok && r.Req.Op == "seen" {
			asked, last = append(asked, r.Req.Files...), r.ID
			return nil
		}
		return send(m)
	}
	p := &app.benchOf("t_tea").page
	tt.SetSize(1400, 1200)
	app.benchLoad(app.S.Task("t_tea"))
	for range 12 {
		step()
	}
	if len(asked) != 1 || asked[0].Path != "src/api/trash.ts" {
		t.Fatalf("seen: %+v (ends %v)", asked, p.seen.inView)
	}
	app.Receive(protocol.ServerFrame{T: "wb", ID: last, TaskID: "t_tea", OK: true, Answer: &protocol.WbAnswer{Op: "seen"}})
	step()
	if len(p.seen.saw) > 0 {
		t.Errorf("not kept, and counted")
	}
	if len(asked) != 1 {
		t.Errorf("told of the same again and again: %+v", asked)
	}
	clear(p.seen.asked)
	for range 6 {
		step()
	}
	app.Receive(protocol.ServerFrame{T: "wb", ID: last, TaskID: "t_tea", OK: true, Answer: &protocol.WbAnswer{Op: "seen", Kept: []string{"src/api/trash.ts"}}})
	step()
	reached := app.L.T("changes.reached.open") // the lock file is closed
	if hasText(tt, reached) {
		t.Errorf("a change on one screen has nothing to miss, and something is said")
	}
	tt.SetScale(2)
	tt.SetSize(1400, 560)
	p.scroll.Y = 1e6
	step()
	step()
	if !hasText(tt, reached) {
		t.Errorf("every end was on the screen, and nothing says so: %q", texts(tt))
	}
	saidShot(t, tt, "since-4-done")
	// Notes sent, or a minute elsewhere: what comes back is told against this look.
	visit := p.seen.visit
	app.setLineQuotes("t_tea", []*lineDraft{{LineQuote: protocol.LineQuote{ID: "a", Lines: protocol.QuoteLines{Path: "src/api/trash.ts", Side: "new", From: 15, To: 15}, Part: "x"}}})
	app.takeLineQuotes("t_tea")
	if p.seen.visit == visit {
		t.Errorf("notes went out, and it is still the same stay")
	}
}

// D1285: at the end it says how many files were passed by, and leads to the first; slow scrolling is reading, too.
func TestChangesNotReached(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		ch, patch := changesFixture()
		hand := 0
		for i := range ch.Files {
			ch.Files[i].Version = "v" + ch.Files[i].Path
			if !startsShut(ch.Files[i]) {
				hand++
			}
		}
		app, tt, frames, _ := changesBench(t, lang, lang == i18n.EN, ch, patch)
		now := time.Now()
		app.Now = func() time.Time { return now }
		step := func(d time.Duration) { now = now.Add(d); frames() }
		p := &app.benchOf("t_tea").page
		tt.SetScale(2)
		for range 8 { // straight to the end, as with End or a flick
			p.scroll.Y = 1e6
			step(10 * time.Millisecond)
		}
		n := hand - len(p.seen.inView)
		if n < 2 || !hasText(tt, app.L.T("changes.left", n)) {
			t.Fatalf("%s: passed by %d, not said: %q", lang, n, texts(tt))
		}
		saidShot(t, tt, "since-"+string(lang)+"-5-left")
		at, ok := tt.Access(app.L.T("changes.left", n))
		if !ok {
			t.Fatalf("%s: no way to the first", lang)
		}
		tt.ClickAt(at.Bounds.X+at.Bounds.W/2, at.Bounds.Y+at.Bounds.H/2)
		for range 6 {
			step(10 * time.Millisecond)
		}
		if p.scroll.Y > 200 {
			t.Errorf("%s: not at the first one passed by: %v", lang, p.scroll.Y)
		}
		// Always moving, a little at a time: each end is on the screen long enough.
		for i := 0; i < 400 && p.scroll.Y < p.scroll.MaxY; i++ {
			p.scroll.Y += 40
			step(100 * time.Millisecond)
		}
		for range 12 {
			step(100 * time.Millisecond)
		}
		// list.tsx has 200 removed lines folded at its end: gone past, and still not seen.
		_, folded := p.seen.saw["src/ui/list.tsx"]
		if len(p.seen.saw) != hand-1 || folded || !hasText(tt, app.L.T("changes.reached.open")) {
			t.Errorf("%s: read slowly to the end, and %d of %d count", lang, len(p.seen.saw), hand)
		}
	}
}

func TestNotReached(t *testing.T) {
	f := func(path string) protocol.WbChange {
		return protocol.WbChange{Path: path, Status: "modified", Version: "v" + path}
	}
	lock := f("bun.lock")
	lock.Made = "lock"
	ch := &protocol.WbAnswer{Files: []protocol.WbChange{f("a"), f("b"), lock}}
	left := func(saw map[string]string) int {
		p := changesPage{}
		p.seen.saw = saw
		l, closed, ok := p.notReached(ch)
		if !closed || !ok {
			return -1
		}
		return len(l)
	}
	if left(map[string]string{"a": "va"}) != 1 || left(map[string]string{"a": "va", "b": "vb"}) != 0 || left(map[string]string{"a": "va", "b": "older"}) != 1 {
		t.Error("on this stay")
	}
	ch.Look = &protocol.WbLook{Changed: []string{"b"}}
	if left(nil) != 1 || left(map[string]string{"b": "vb"}) != 0 {
		t.Error("before it")
	}
	ch.Look.Unseen = []string{"bun.lock"}
	if read, same := toRead(ch.Files, ch.Look); len(read) != 1 || !slices.ContainsFunc(same, func(f protocol.WbChange) bool { return f.Path == "bun.lock" }) {
		t.Error("a closed file that didn't change is nothing to catch up on")
	}
	ch.More = 2
	if left(nil) != -1 {
		t.Error("some aren't even listed")
	}
	ch.More = 0
	ch.Files[0].Version = "" // an older computer can't say
	if read, _ := toRead(ch.Files, ch.Look); left(nil) != -1 || len(read) != 2 {
		t.Error("what can't be told is shown, and nothing is said of it")
	}
}
