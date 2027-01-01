package views

import (
	"image"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/land"
)

const landStatic = "../../../web/static/land"

func seeded(t *testing.T, dir string) {
	t.Helper()
	was := landSeed
	landSeed = func() string { return dir }
	t.Cleanup(func() { landSeed = was })
}

func landIndex(t *testing.T) *land.Pack {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(landStatic, "index.json"))
	if err != nil {
		t.Fatal(err)
	}
	p, err := land.ReadPack(b)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// What is unpacked lies on disk as it does in memory, and what is held stays right when the folder is emptied under it.
func TestLandPixelsKept(t *testing.T) {
	seeded(t, landStatic)
	f := landFiles{dir: filepath.Join(t.TempDir(), "land"), seed: landStatic}
	name := landIndex(t).Sheets[0].F
	first, err := f.pixels(name, "day")
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := f.near(name)
	want, _ := landUnpack(raw)
	same := func(m *image.RGBA) bool { return m.Rect == want.Rect && string(m.Pix) == string(want.Pix) }
	if _, err := os.Stat(f.copyOf(name) + ".px"); err != nil || !same(first) {
		t.Fatalf("not kept as it was unpacked: %v", err)
	}
	if err := os.RemoveAll(f.dir); err != nil {
		t.Fatal(err)
	}
	if !same(first) {
		t.Error("what was held changed when the folder was emptied")
	}
	if again, err := f.pixels(name, "day"); err != nil || !same(again) {
		t.Errorf("after the folder was emptied: %v", err)
	}
	// Half a file is no picture.
	other := landIndex(t).Sheets[1].F
	_ = os.MkdirAll(f.dir, 0o700)
	_ = os.WriteFile(f.copyOf(other)+".px", []byte(landPixMark+"half of it........."), 0o600)
	if m, err := f.pixels(other, "day"); err != nil || m.Rect.Dx() < 2 {
		t.Errorf("a broken file was believed: %v", err)
	}
}

func TestLandTidy(t *testing.T) {
	seeded(t, "")
	p := landIndex(t)
	f := landFiles{dir: t.TempDir()}
	put := func(at string, size int64, age time.Duration) string {
		if err := os.WriteFile(at, nil, 0o600); err != nil {
			t.Fatal(err)
		}
		_ = os.Truncate(at, size) // takes no room
		then := time.Now().Add(-age)
		_ = os.Chtimes(at, then, then)
		return at
	}
	seen := put(filepath.Join(f.dir, "seen.json"), 2, 90*24*time.Hour)
	old := put(f.copyOf("body-hut@oldversion"), 10, time.Minute)
	writing := put(filepath.Join(f.dir, "part-1"), 10, time.Minute)
	long := put(f.copyOf(p.Sheets[0].F)+".px", landPixMost/2, 48*time.Hour)
	late := put(f.copyOf(p.Sheets[1].F)+".px", landPixMost/2, time.Hour)
	now := put(f.copyOf(p.Sheets[2].F)+".px", landPixMost/4, time.Minute)
	landTidy(f, p)
	for at, want := range map[string]bool{seen: true, old: false, writing: true, long: false, late: true, now: true} {
		if _, err := os.Stat(at); (err == nil) != want {
			t.Errorf("%s kept: %v", filepath.Base(at), err == nil)
		}
	}
}

// A home far away: the land stands in the frame of the press, out of focus, with every name to press, and each picture then
// comes into its own place.
func TestLandComesAtOnce(t *testing.T) {
	app, tt, _ := landApp(t, true, true)
	seeded(t, landStatic)
	waits := []func(){}
	app.laterBy = func(work, done func()) { waits = append(waits, func() { work(); done() }) }
	tt.Frame()
	app.Now = tt.Now
	if err := tt.Click(app.L.T("land.show")); err != nil {
		t.Fatal(err)
	}
	tt.Advance(150 * time.Millisecond) // the list goes first
	tt.Frame()
	if app.land.paints == 0 || app.land.art.soft[0] == nil || len(app.land.art.pics) != 0 {
		t.Fatalf("drawn %d times, %d pictures", app.land.paints, len(app.land.art.pics))
	}
	where := func() ui.Rect {
		x, ok := tt.AccessByRole(ui.RoleButton, "Pour the wax, "+app.L.T("land.st.working"))
		if !ok {
			t.Fatal("nothing to press yet")
		}
		return x.Bounds
	}
	tt.Advance(time.Second)
	at := where()
	for len(waits) > 0 {
		l := waits
		waits = nil
		for _, f := range l {
			f()
		}
		tt.Frame()
	}
	if len(app.land.art.pics) == 0 || !app.land.art.fail.IsZero() {
		t.Fatal("the pictures didn't come")
	}
	tt.Advance(time.Second)
	tt.Frame()
	if where() != at {
		t.Error("a house moved when its picture came")
	}
	if tt.FramePending() {
		t.Error("everything is here and it still asks for frames")
	}
}

// Who has the map on finds it ready: its pictures come while another page is quietly there.
func TestLandWarmsBehind(t *testing.T) {
	app, tt, _ := landApp(t, true, true)
	seeded(t, landStatic)
	app.Local.SetBoardLand(true)
	app.Now = tt.Now
	app.Route = RouteConversation
	tt.Frame()
	if len(app.land.art.pics) != 0 {
		t.Fatal("fetched while the page was still opening")
	}
	for range 4 {
		tt.Advance(time.Second)
		tt.Frame()
	}
	if len(app.land.art.pics) == 0 {
		t.Fatal("nothing was made ready")
	}
	app.Route = RouteOnHand
	tt.Frame()
	if app.land.scene == nil || !app.land.whole {
		t.Fatal("ready, and it doesn't stand in the first frame")
	}
	n := app.land.paints
	if tt.Advance(33 * time.Millisecond); app.land.paints <= n {
		t.Error("ready, and not drawn")
	}
}

// A set the app doesn't bring: the press is heard, and the list stays whole until the map can stand.
func TestLandWaitsWithTheList(t *testing.T) {
	app, tt, _ := landApp(t, true, true)
	seeded(t, "")
	waits := []func(){}
	app.laterBy = func(work, done func()) { waits = append(waits, func() { work(); done() }) }
	app.land = landState{} // as the app starts
	app.Now = tt.Now
	tt.Frame()
	if err := tt.Click(app.L.T("land.show")); err != nil {
		t.Fatal(err)
	}
	tt.Advance(2 * time.Second)
	if app.landShown() || app.land.paints != 0 || app.landList(tt.Now()) != 1 || !hasText(tt, app.L.T("land.show")) {
		t.Fatal("the list went before the map was there")
	}
	for range 4 { // the index, then its small picture
		l := waits
		waits = nil
		for _, f := range l {
			f()
		}
		tt.Frame()
	}
	if !app.landShown() || app.land.awaits != (time.Time{}) {
		t.Fatal("it came, and the list is still there")
	}

	// None to be had: the list, and a word why.
	app, tt, _ = landApp(t, true, false)
	app.Now = tt.Now
	tt.Frame()
	if err := tt.Click(app.L.T("land.show")); err != nil {
		t.Fatal(err)
	}
	tt.Advance(100 * time.Millisecond)
	if app.landShown() || app.fileToast != app.L.T("land.lost") && !hasText(tt, app.L.T("land.lost")) {
		t.Error("the map can't be had, and nothing says so")
	}
}
