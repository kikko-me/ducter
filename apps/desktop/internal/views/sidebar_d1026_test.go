package views

import (
	"fmt"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
)

// sbGrip finds the sidebar's resizable edge.
func sbGrip(t *testing.T, tt *ui.Tester) ui.Rect {
	t.Helper()
	for _, a := range tt.AccessAll() {
		if a.Role == ui.RoleSeparator && a.Name == "拖动改变任务栏宽度，双击恢复" {
			return a.Bounds
		}
	}
	t.Fatal("no grip on the sidebar's edge")
	return ui.Rect{}
}

// D1026: the sidebar's right edge drags its width, kept on this Mac within its room; a double
// click puts the window's own width back.
func TestSidebarResize(t *testing.T) {
	app, tt := authorSidebar(t, 1400, false)
	app.OpenTask("m1")
	sbSettle(tt)
	before := app.sideW(1400)
	g := sbGrip(t, tt)
	x, y := g.X+g.W/2, g.Y+g.H/2
	tt.Press(x, y)
	tt.Frame()
	for i := 1; i <= 6; i++ {
		tt.Move(x+float32(i*10), y)
		tt.Frame()
	}
	tt.Release(x+60, y)
	sbSettle(tt)
	if got := app.sideW(1400); got < before+50 || got > before+70 {
		t.Fatalf("dragged 60 right: %v, was %v", got, before)
	}
	if app.Local.SidebarWidth() == 0 {
		t.Fatal("the width isn't kept on this Mac")
	}
	// Never past its room, and never squeezing the task under sbTaskMin.
	app.Local.SetSidebarWidth(900)
	if got := app.sideW(1400); got != sbMaxW {
		t.Errorf("wide: %v, want %v", got, sbMaxW)
	}
	if got := app.sideW(900); got > 900-sbTaskMin {
		t.Errorf("at 900 it leaves the task %v", 900-got)
	}
	app.Local.SetSidebarWidth(40)
	if got := app.sideW(1400); got != sbMinW {
		t.Errorf("narrow: %v, want %v", got, sbMinW)
	}
	sbSettle(tt)
	g = sbGrip(t, tt)
	tt.ClickAt(g.X+g.W/2, g.Y+g.H/2)
	tt.ClickAt(g.X+g.W/2, g.Y+g.H/2)
	sbSettle(tt)
	if app.Local.SidebarWidth() != 0 || app.sideW(1400) != sidebarWidth(1400) {
		t.Errorf("a double click didn't put it back: %v", app.Local.SidebarWidth())
	}
}

// D1026: a window too narrow for the sidebar beside the board still has it: ⌃⌘S brings it as a
// sheet from the left; Escape puts it away, and ⌃⌘S again does too.
func TestSidebarNarrowSheet(t *testing.T) {
	app, tt := authorSidebar(t, 820, false)
	app.OpenTask("m1")
	sbSettle(tt)
	sheet := func() bool {
		for _, a := range tt.AccessAll() {
			if a.Name == "任务栏" && a.Bounds.X <= 1 && a.Bounds.W > 200 {
				return true
			}
		}
		return false
	}
	if sheet() {
		t.Fatal("the sheet is up before it was asked for")
	}
	app.ToggleSidebar()
	sbSettle(tt)
	if !sheet() {
		t.Fatal("⌃⌘S at 820 brought no sidebar")
	}
	tt.Key(0, ui.KeyEscape)
	sbSettle(tt)
	if sheet() || app.oh.sb.shown {
		t.Fatal("Escape left the sheet up")
	}
	app.ToggleSidebar()
	sbSettle(tt)
	app.ToggleSidebar()
	sbSettle(tt)
	if sheet() {
		t.Fatal("⌃⌘S a second time left the sheet up")
	}
}

// DUCTER_SIDEBAR_SHOTS=<dir> go test ./internal/views -run SidebarD1026Shots
func TestSidebarD1026Shots(t *testing.T) {
	dir := os.Getenv("DUCTER_SIDEBAR_SHOTS")
	if dir == "" {
		t.Skip("DUCTER_SIDEBAR_SHOTS=<dir> to write the shots")
	}
	_ = os.MkdirAll(dir, 0o755)
	write := func(tt *ui.Tester, name string) {
		f, err := os.Create(filepath.Join(dir, name+".png"))
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		_ = png.Encode(f, tt.Image())
	}
	for _, dark := range []bool{false, true} {
		sfx := map[bool]string{false: "light", true: "dark"}[dark]
		app, tt := authorSidebar(t, 1400, dark)
		app.OpenTask("m1")
		sbSettle(tt)
		g := sbGrip(t, tt)
		tt.Move(g.X+g.W/2, g.Y+g.H/2)
		sbSettle(tt)
		write(tt, "1400-grip-hover-"+sfx)
		app.Local.SetSidebarWidth(400)
		tt.Move(900, 500)
		sbSettle(tt)
		write(tt, "1400-wide-"+sfx)
		app2, tt2 := authorSidebar(t, 820, dark)
		app2.OpenTask("m1")
		sbSettle(tt2)
		write(tt2, "820-before-"+sfx)
		app2.ToggleSidebar()
		for i := 0; i < 3; i++ {
			tt2.Frame()
			tt2.Advance(60 * time.Millisecond)
		}
		write(tt2, "820-sheet-mid-"+sfx)
		sbSettle(tt2)
		write(tt2, "820-sheet-"+sfx)
		_ = image.Rectangle{}
	}
}

// D1244: while the edge is dragged, the sidebar's rows, its edge and the page beside it are one: at every
// step the grip is under the pointer and the page starts where the sidebar ends. (The column's width used to
// glide after its content: the rows moved first and the edge a quarter of a second later.)
func TestTheSidebarAndItsEdgeMoveTogether(t *testing.T) {
	app, tt := authorSidebar(t, 1400, false)
	tt.SetPreferences(ui.Preferences{})
	app.Local.Dir = t.TempDir()
	app.OpenTask("m1")
	sbSettle(tt)
	tt.Advance(time.Second)
	sbSettle(tt)
	g := sbGrip(t, tt)
	x, y := g.X+g.W/2, g.Y+g.H/2
	from := app.sideW(1400)
	tt.Press(x, y)
	tt.Frame()
	step := func(to float32) {
		t.Helper()
		tt.Move(to, y)
		tt.Advance(8 * time.Millisecond)
		tt.Frame()
		w := app.sideW(1400)
		if off := w - max(sbMinW, min(sbMaxW, from+to-x)); off > 1 || off < -1 {
			t.Errorf("the hand %v along: the sidebar is %v wide (was %v)", to-x, w, from)
		}
		if g := sbGrip(t, tt); g.X+g.W < w-2 || g.X+g.W > w+1 {
			t.Errorf("the hand %v along: the edge is at %v, its rows are %v wide", to-x, g.X+g.W, w)
		}
		if s := app.dsk.row; s.X < w-1 || s.X > w+1 {
			t.Errorf("the hand %v along: the task starts at %v, the sidebar ends at %v", to-x, s.X, w)
		}
	}
	for i := 1; i <= 6; i++ {
		step(x + float32(i*15))
	}
	step(x + 400) // past its room, and back: the edge waits for the hand
	step(x + 300)
	step(x + 40)
	step(x - 30)
	tt.Release(x-30, y)
	tt.Frame()
	tt.Frame()
	if b, err := os.ReadFile(filepath.Join(app.Local.Dir, hints.StateFile)); err != nil || !strings.Contains(string(b), fmt.Sprintf(`"sidebarWidth": %v`, app.Local.SidebarWidth())) {
		t.Errorf("letting go didn't keep the width on this Mac: %v", err)
	}
}
