package views

// A picture on a task's page opens whatever part of its history this Mac holds: its report may be known only
// from the task's card (the events before the window are not here), and the tap did nothing then.
import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

func TestTapOnAPictureOfTheOutcome(t *testing.T) {
	for _, held := range []string{"none", "the report", "a later picture"} {
		app, _, h := mediaApp(t, i18n.ZH)
		cat, shot := h.ref(t, generated(), "t_cat"), h.ref(t, phoneShot(), "t_cat")
		rep := protocol.Report{TaskID: "t_cat", State: "done", Summary: "画好了。", Media: []protocol.MediaRef{cat}}
		ts := protocol.TaskStream("t_cat")
		evs := []protocol.LogEvent{
			mev(1, 9*time.Minute, ts, protocol.OriginPartner, protocol.KindTaskOpen, protocol.TaskOpen{TaskID: "t_cat", Title: "画橘猫", Harness: "codex", Place: protocol.Place{Kind: "none"}, Brief: "画一张橘猫"}),
			mev(4, time.Minute, ts, protocol.OriginSystem, protocol.KindTaskState, protocol.TaskState{TaskID: "t_cat", Attention: protocol.Done}),
		}
		switch held {
		case "the report":
			evs = append(evs, mev(5, time.Minute, ts, protocol.OriginTask, protocol.KindReport, rep))
		case "a later picture":
			evs = append(evs, mev(5, time.Minute, ts, protocol.OriginTask, protocol.KindTaskEvent, protocol.TaskEvent{TaskID: "t_cat", Role: "user", From: "user", Text: "照这个", Media: []protocol.MediaRef{shot}}))
		}
		app.Receive(protocol.ServerFrame{T: "events", Events: evs})
		app.S.Task("t_cat").LastReport = &rep
		app.OpenTask("t_cat")
		tt := mediaTester(app, 1100, 1000)
		b := app.med().tileAt[cat.ID]
		if b.W <= 0 {
			t.Fatalf("%s: the picture has no tile", held)
		}
		tt.ClickAt(b.X+b.W/2, b.Y+b.H/2)
		tt.Frame()
		v := app.med().viewer
		if v == nil {
			t.Errorf("%s: a tap on the picture did nothing", held)
			continue
		}
		if v.items[v.i].ID != cat.ID {
			t.Errorf("%s: the tap opened another picture", held)
		}
	}
}

// clickViewer is a viewer on the middle one of three pictures, with what a hand does in it.
func clickViewer(t *testing.T) (*App, *ui.Tester, *viewerState) {
	t.Helper()
	app, _, h := mediaApp(t, i18n.EN)
	a, b, c := h.ref(t, photo(1600, 1200, 0.2), ""), h.ref(t, photo(700, 1800, 0.6), ""), h.ref(t, generated(), "")
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		mev(1, time.Minute, "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: "Three.", Media: []protocol.MediaRef{a, b, c}}),
	}})
	tt := mediaTester(app, 1100, 900)
	app.Now = tt.Now
	app.OpenViewer("conv", b.ID)
	settleViewer(tt)
	return app, tt, app.med().viewer
}

func later(tt *ui.Tester) { tt.Advance(700 * time.Millisecond); settleViewer(tt) }

// A click on the picture zooms in where it is; a click on the larger picture, or beside it, comes back
// to the fit; at the fit a click beside it puts it away. A drag is no click.
func TestAClickZoomsAndAClickBesidePutsAway(t *testing.T) {
	app, tt, v := clickViewer(t)
	tt.ClickAt(550, 300)
	settleViewer(tt)
	if v.scale < 1.5 {
		t.Fatalf("a click on the picture did not zoom in: %v", v.scale)
	}
	if v.panY <= 0 {
		t.Errorf("it did not zoom where the click was (above the middle): panY %v", v.panY)
	}
	later(tt)
	tt.Press(550, 400)
	tt.Move(530, 380)
	tt.Release(530, 380)
	settleViewer(tt)
	if v.scale < 1.5 {
		t.Fatalf("a drag put the zoom back")
	}
	later(tt)
	tt.ClickAt(550, 400)
	settleViewer(tt)
	if v.scale != 1 {
		t.Fatalf("a click on the zoomed picture did not come back to the fit: %v", v.scale)
	}
	later(tt)
	v.scale = 1.3 // still narrower than the view: there is paper beside it
	tt.Frame()
	tt.ClickAt(150, 450)
	settleViewer(tt)
	if app.med().viewer == nil || v.scale != 1 {
		t.Fatalf("a click beside a zoomed picture: viewer %v, scale %v", app.med().viewer != nil, v.scale)
	}
	later(tt)
	// Between the tools' buttons is no click beside the picture, and one Next too many isn't either.
	for i := 0; i < 3; i++ {
		tt.ClickAt(1100-20-22, 430)
		later(tt)
	}
	if app.med().viewer == nil || v.i != 2 {
		t.Fatalf("Next past the end: open %v at %d", app.med().viewer != nil, v.i)
	}
	tt.ClickAt(90, 450)
	later(tt)
	if app.med().viewer != nil {
		t.Fatalf("a click beside the picture at the fit did not put it away")
	}
	// The bar's own empty part, too.
	app, tt, _ = clickViewer(t)
	tt.ClickAt(600, 15)
	later(tt)
	if app.med().viewer != nil {
		t.Fatalf("a click on the empty top did not put it away")
	}
}

// Two fingers pull the strip as they move; past a fifth of the view they go on to the next picture,
// less comes back, and an end only gives.
func TestTwoFingersPullTheStrip(t *testing.T) {
	_, tt, v := clickViewer(t)
	pull := func(dx float32, n int) {
		for i := 0; i < n; i++ {
			tt.Scroll(550, 450, dx, 0)
			tt.Advance(16 * time.Millisecond)
		}
	}
	pull(4, 5)
	if v.slide > -15 || v.i != 1 {
		t.Fatalf("the strip does not follow the fingers: slide %v at %d", v.slide, v.i)
	}
	tt.Advance(400 * time.Millisecond)
	if v.i != 1 || v.slide != 0 {
		t.Fatalf("a small slow pull did not come back: %d %v", v.i, v.slide)
	}
	pull(20, 12)
	tt.Advance(400 * time.Millisecond)
	if v.i != 2 || v.slide != 0 {
		t.Fatalf("a pull did not go to the next: %d %v", v.i, v.slide)
	}
	pull(20, 12)
	tt.Advance(400 * time.Millisecond)
	if v.i != 2 {
		t.Fatalf("past the end: %d", v.i)
	}
	pull(-20, 12)
	tt.Advance(400 * time.Millisecond)
	if v.i != 1 {
		t.Fatalf("back: %d", v.i)
	}
}

// With motion on, the pictures beside the one shown are drawn too: stepping by swipe, arrow and key, to both
// ends and back, draws each picture once (two of one key end the app).
func TestSteppingWithMotion(t *testing.T) {
	_, tt, v := clickViewer(t)
	tt.SetPreferences(ui.Preferences{})
	later(tt)
	for _, dx := range []float32{25, 25, -25, -25, -25} {
		for i := 0; i < 12; i++ {
			tt.Scroll(550, 450, dx, 0)
			tt.Advance(16 * time.Millisecond)
		}
		later(tt)
	}
	if v.i != 0 {
		t.Fatalf("swiped back to the first: at %d", v.i)
	}
	for i := 0; i < 3; i++ {
		tt.ClickAt(1100-20-22, 430)
		later(tt)
	}
	if v.i != 2 {
		t.Fatalf("Next, Next, Next: at %d", v.i)
	}
	for i := 0; i < 2; i++ {
		tt.Key(0, ui.KeyLeft)
		later(tt)
	}
	if v.i != 0 {
		t.Fatalf("the arrow key, twice: at %d", v.i)
	}
}

// The picture is where the fingers have pulled it, not on its way there.
func TestThePictureKeepsUpWithTheFingers(t *testing.T) {
	_, tt, _ := clickViewer(t)
	tt.SetPreferences(ui.Preferences{})
	later(tt)
	left := func() int { // of the picture's sky, on the light paper
		im := tt.Image()
		for x := 0; x < im.Bounds().Dx(); x++ {
			if r, _, _, _ := im.At(x, im.Bounds().Dy()/2).RGBA(); r>>8 < 215 && x > 80 {
				return x
			}
		}
		return -1
	}
	at := left()
	for i := 0; i < 8; i++ {
		tt.Scroll(550, 450, 25, 0)
		tt.Advance(16 * time.Millisecond)
	}
	if d := at - left(); d < 170 || d > 205 { // the last pull may be one frame behind
		t.Fatalf("pulled 200, the picture moved %d", d)
	}
}
