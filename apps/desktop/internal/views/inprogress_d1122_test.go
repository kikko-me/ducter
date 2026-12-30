package views

// D1122 (D1028): 进行中 / In progress is first, everywhere, and says where each task stands. The
// rows, their order, words and marks are one shared fixture both clients read (the web's
// in-progress-d1122.test.tsx).

import (
	"encoding/json"
	"fmt"
	"image"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

type wayFixture struct {
	OnHand protocol.OnHand `json:"onHand"`
	Want   struct {
		Parts []string `json:"parts"`
		Rows  []struct {
			ID, Carrier, Project, Mark, Tone, En, Zh string
		} `json:"rows"`
		Elsewhere map[string]string `json:"elsewhere"`
		Never     []string          `json:"never"`
		Count     int               `json:"count"`
		Beside    int               `json:"beside"`
		Auto      string            `json:"auto"`
	} `json:"want"`
}

// readWay is the shared fixture with its times stamped: "-N" is N minutes ago.
func readWay(t *testing.T) wayFixture {
	t.Helper()
	raw, err := os.ReadFile("../../../../packages/protocol/fixtures/in-progress.json")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	raw = regexp.MustCompile(`"-\d+"`).ReplaceAllFunc(raw, func(m []byte) []byte {
		n, _ := strconv.Atoi(strings.Trim(string(m), `"`))
		return []byte(`"` + now.Add(time.Duration(n)*time.Minute).UTC().Format(time.RFC3339Nano) + `"`)
	})
	var f wayFixture
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	return f
}

func wayApp(t *testing.T, lang i18n.Lang, w, h int) (*App, *ui.Tester, wayFixture) {
	t.Helper()
	app, _ := iaApp(t, lang)
	app.Status, app.LocaleFixed, app.S.Welcomed = client.Connected, true, true
	f := readWay(t)
	oh := f.OnHand
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	app.Route = RouteOnHand
	tt := ui.NewTesterWith(app.View, w, h, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
	sbSettle(tt)
	return app, tt, f
}

func wayPart(app *App) sbPart {
	for _, p := range app.sidebarParts(app.S.Board()) {
		if p.key == "inprogress" {
			return p
		}
	}
	return sbPart{}
}

func TestInProgressRows(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		app, tt, f := wayApp(t, lang, 1400, 900)
		rows := wayPart(app).rows
		// D1234: after the tasks, the Auto at work on a round now.
		if last := rows[len(rows)-1]; last.keep == nil || last.keep.ID != f.Want.Auto {
			t.Fatalf("the last row is %+v, want the Auto %s", last.ref, f.Want.Auto)
		}
		rows = rows[:len(rows)-1]
		if len(rows) != len(f.Want.Rows) {
			t.Fatalf("%d rows, want %d", len(rows), len(f.Want.Rows))
		}
		for i, w := range f.Want.Rows {
			r := rows[i]
			_, carrier := app.carrierOf(r.task.ID)
			says := app.rowSays(r.task, rowCtx{room: roomSidebar, partner: "default"})
			project, _ := app.rowWhere(r.task)
			words, tone := says.sentence, says.tone
			want := w.En
			if lang == i18n.ZH {
				want = w.Zh
			}
			if w.Tone != "failed" || says.mark == signWorking {
				want = "" // D1152: a calm row, or one at work on it, is its title alone here
			}
			if r.task.ID != w.ID || carrier != w.Carrier || project != w.Project || words != want || (want != "" && tone != w.Tone) {
				t.Errorf("%s row %d: %s by %q in %q says %q (%s), want %+v", lang, i, r.task.ID, carrier, project, words, tone, w)
			}
		}
		b := app.S.Board()
		// D1152, D1154: the head says them apart, still going too, and the three add up to the count.
		head := map[i18n.Lang]string{i18n.EN: "6 at work, 6 waiting, 1 still going. One thing needs you.", i18n.ZH: "6 个在做，6 个等结果，1 个还在进行。有一个待你处理。"}[lang]
		if got := app.headLine(b, "", app.stateCounts(b, "")); got != head {
			t.Errorf("%s head %q, want %q", lang, got, head)
		}
		// D1154: the sidebar's part says how many rows it holds; the pinned one and the groups' (D1245) stand above it.
		if n, head := app.wayCount(b, ""), wayPart(app).n; n != f.Want.Count || head != len(rows)+1 || head != f.Want.Beside {
			t.Errorf("%s: %d on the way, %d on the sidebar's head, want %d", lang, n, head, f.Want.Count)
		}
		if want := app.L.T("sidebar.way"); !hasText(tt, want) || !hasText(tt, strconv.Itoa(len(rows)+1)) {
			t.Errorf("%s: the head does not say %s %d", lang, want, len(rows)+1)
		}
	}
}

// It stands after 置顶 (D1154); a task in it stands nowhere else but in 置顶 or its group; an Auto at rest is no row.
func TestInProgressStandsOnce(t *testing.T) {
	app, _, f := wayApp(t, i18n.EN, 1400, 900)
	where := map[string]string{}
	var keys []string
	for _, p := range app.sidebarParts(app.S.Board()) {
		keys = append(keys, p.key)
		for _, r := range p.rows {
			if r.task == nil {
				continue
			}
			if at := where[r.task.ID]; at != "" {
				t.Errorf("%s stands in %s and %s", r.task.ID, at, p.key)
			}
			where[r.task.ID] = p.key
		}
	}
	if !slices.Equal(keys, f.Want.Parts) {
		t.Errorf("parts %v, want %v", keys, f.Want.Parts)
	}
	for id, want := range f.Want.Elsewhere {
		if where[id] != want {
			t.Errorf("%s stands in %q, want %q", id, where[id], want)
		}
	}
	for _, id := range f.Want.Never {
		if where[id] != "" {
			t.Errorf("an Auto's round %s is a row", id)
		}
	}
}

// D1245: a group is whole and says how many are on their way; Compact stands its work under the same name.
func TestAGroupIsWhole(t *testing.T) {
	app, _, _ := wayApp(t, i18n.EN, 1400, 900)
	b := app.S.Board()
	var ids []string
	for _, p := range app.sidebarParts(b) {
		if p.key == "group:g1" {
			for _, r := range p.rows {
				ids = append(ids, r.ref.ID)
			}
			if p.n != 2 {
				t.Errorf("%d on their way in the group, want 2", p.n)
			}
		}
	}
	if !slices.Equal(ids, []string{"limits", "csv"}) {
		t.Errorf("the group holds %v", ids)
	}
	var items []tableItem
	for _, x := range app.onTheWayIn(b) {
		items = append(items, tableItem{task: x})
	}
	secs := app.tableSections(items, b)
	if len(secs) != 2 || secs[0].name != "Orders" || len(secs[0].items) != 2 || secs[1].key != "inprogress" {
		t.Errorf("Compact's parts: %+v", secs)
	}
	// Done, it goes back under 进行中.
	oh := *app.S.OnHand
	oh.Tasks = slices.Clone(oh.Tasks)
	for i := range oh.Tasks {
		if id := oh.Tasks[i].TaskID; id == "limits" || id == "csv" {
			oh.Tasks[i].Attention, oh.Tasks[i].PRs = protocol.Done, nil
		}
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	var keys []string
	for _, p := range app.sidebarParts(app.S.Board()) {
		keys = append(keys, p.key)
	}
	if slices.Index(keys, "group:g1") < slices.Index(keys, "inprogress") {
		t.Errorf("a group at rest stands over what is on its way: %v", keys)
	}
}

// A step landing never moves a row; a task that finishes goes back to its project.
func TestInProgressHoldsStill(t *testing.T) {
	app, tt, f := wayApp(t, i18n.EN, 1400, 900)
	ids := func() (out []string) {
		for _, r := range wayPart(app).rows {
			out = append(out, r.ref.ID)
		}
		return
	}
	before := ids()
	oh := f.OnHand
	oh.Tasks = append([]protocol.TaskCard(nil), oh.Tasks...)
	for i := range oh.Tasks {
		if id := oh.Tasks[i].TaskID; id == "checkout" || id == "search" {
			oh.Tasks[i].UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
		}
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	sbSettle(tt)
	if got := ids(); !slices.Equal(got, before) {
		t.Errorf("a step moved a row: %v, was %v", got, before)
	}
	oh.Tasks = append([]protocol.TaskCard(nil), oh.Tasks...)
	oh.Tasks[0].Attention = protocol.Done
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	for _, p := range app.sidebarParts(app.S.Board()) {
		for _, r := range p.rows {
			if r.task != nil && r.task.ID == "checkout" && p.key != "project:github.com/acme/webshop" {
				t.Errorf("a finished task stands in %s", p.key)
			}
		}
	}
}

// Past eight, what waits is n more, and what is at work stays (D1234); one task alone has no head; no key or drag reorders the part.
func TestInProgressFoldsAndKeepsItsOrder(t *testing.T) {
	app, tt, f := wayApp(t, i18n.EN, 1400, 2400)
	if slices.Contains(tt.Texts(), "1 more") || !hasText(tt, "Update Node to 24") {
		t.Errorf("one wait past eight is a fold of one: %q", tt.Texts())
	}
	oh := f.OnHand
	i := slices.IndexFunc(oh.Tasks, func(x protocol.TaskCard) bool { return x.TaskID == "search" })
	j := slices.IndexFunc(oh.Waiters, func(x protocol.Waiter) bool { return x.TaskID == "search" })
	for n := range 3 { // three more that wait
		x, w := oh.Tasks[i], oh.Waiters[j]
		x.TaskID = fmt.Sprintf("more%d", n)
		w.TaskID, w.WaiterID = x.TaskID, "w-"+x.TaskID
		oh.Tasks, oh.Waiters = append(oh.Tasks, x), append(oh.Waiters, w)
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	sbSettle(tt)
	if !hasText(tt, "2 more") || hasText(tt, "Update Node to 24") || !hasText(tt, "Update openssl to 3.5.2") {
		t.Errorf("what waits past eight does not fold, or what is at work does: %q", tt.Texts())
	}
	if err := tt.Click("2 more"); err != nil {
		t.Fatal(err)
	}
	sbSettle(tt)
	if !hasText(tt, "Dependency updates") || !hasText(tt, "Update Node to 24") {
		t.Error("n more does not open the rest")
	}
	one := []sbPart{{key: "inprogress", rows: make([]sbItem, 1)}}
	if sbHeads(one) || !sbHeads([]sbPart{{key: "inprogress", rows: make([]sbItem, 2)}}) {
		t.Error("heads")
	}
	var sent []any
	app.Send = func(f any) error { sent = append(sent, f); return nil }
	parts := app.sidebarParts(app.S.Board())
	way := parts[slices.IndexFunc(parts, func(p sbPart) bool { return p.key == "inprogress" })]
	app.sbStep(parts, way.rows[0], 1)
	app.oh.sb.drag = sbDrag{item: way.rows[0], on: true}
	app.sbDropAt(nil, sbSlot{item: way.rows[3], part: "inprogress"})
	if len(sent) != 0 {
		t.Errorf("In progress was reordered: %+v", sent)
	}
}

// ⌘-click on a sidebar row stands it beside the opened task (it replaced the task), its menu says the
// same, ⌘\ takes the next that doesn't stand yet, and no task menu offers an unnamed next one.
func TestSidebarOpensBeside(t *testing.T) {
	app, tt, _ := wayApp(t, i18n.EN, 1400, 900)
	app.OpenTask("checkout")
	sbSettle(tt)
	name := app.S.Task("limits").Title()
	find := func() string {
		t.Helper()
		for _, n := range tt.AccessAll() {
			if n.Role == ui.RoleLink && strings.HasPrefix(n.Name, name) {
				return n.Name
			}
		}
		t.Fatalf("no row %q", name)
		return ""
	}
	if err := tt.ClickWith(ui.Cmd, find()); err != nil {
		t.Fatal(err)
	}
	sbSettle(tt)
	if d := app.deskNow(); d == nil || !slices.Equal(d.all(), []string{"checkout", "limits"}) || app.TaskID != "limits" {
		t.Fatalf("⌘-click: %+v in front %s", d, app.TaskID)
	}
	src, _ := os.ReadFile("task.go")
	if strings.Contains(string(src), "a.OpenBeside(next)") {
		t.Error("a task's own menu opens an unnamed next task beside")
	}
}

// D1122: a row uses its whole width. At rest its time stands on the row's right text edge, the project
// under it on the same edge; under the pointer the ⋯ ends there too, in the time's place, and nothing
// moved. In every part: 进行中, 置顶, a group, a project and 最近 draw the one row.
func TestSidebarRowRightEdge(t *testing.T) {
	near := func(a, b float32) bool { return a-b < 1 && b-a < 1 }
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, w := range []int{1000, 1150, 1400} {
			app, tt, _ := wayApp(t, lang, w, 1600)
			side := app.sideW(app.barW())
			edge := side - 1 - app.T.S2 - app.T.S3 // the sidebar's hairline, the part's inset, the row's padding
			tt.Move(-50, -50)
			sbSettle(tt)
			img := tt.Image()
			seen := map[string]int{}
			for _, p := range app.sidebarParts(app.S.Board()) {
				for i, r := range p.rows {
					if r.task == nil || (p.key == "inprogress" && i >= sbWayMax) {
						continue
					}
					title, _, right, _, _ := app.sbRowWords(r)
					row := sbRowAt(tt, title)
					if row.W == 0 {
						continue // folded away
					}
					// The last ink of each line, read off the picture: the time's always at the edge, the
					// project's too, and nothing past it.
					l1 := inkEnd(img, row, 5, 28)
					if l1 > edge+1 || (right != "" && l1 < edge-2) { // D1152: a waiting row says no time
						t.Errorf("%s %d %s: %q's time %q ends at %v, not on the right edge %v", lang, w, p.key, title, right, l1, edge)
					}
					if row.H > 40 {
						if l2 := inkEnd(img, row, 29, 47); l2 > edge+1 {
							t.Errorf("%s %d: %q's second line ends at %v, not %v", lang, w, title, l2, edge)
						}
					}
					seen[strings.SplitN(p.key, ":", 2)[0]]++
				}
			}
			for _, k := range []string{"inprogress", "pinned", "project"} {
				if seen[k] == 0 {
					t.Errorf("%s %d: no row of %s was measured: %v", lang, w, k, seen)
				}
			}
			// Under the pointer: the ⋯ ends on that edge, the time gives way to it, and no box moved.
			rest := frameOf(tt)
			title := shortTitle(app.S.Task("limits").Title())
			row := sbRowAt(tt, title)
			for _, x := range []float32{row.X + 40, row.X + row.W - 24} {
				tt.Move(x, row.Y+10)
				sbSettle(tt)
				more, ok := tt.Access(strings.ReplaceAll(app.tp("sidebar.more.of", title), "\u2060", ""))
				if !ok || !near(more.Bounds.X+more.Bounds.W, edge) || more.Bounds.Y < row.Y || more.Bounds.Y > row.Y+10 {
					t.Errorf("%s %d: the ⋯ stands at %v, not ending on %v", lang, w, more.Bounds, edge)
				}
				// The time is gone from sight: nothing is drawn between the title and the ⋯.
				if x := inkEnd(tt.Image(), ui.Rect{X: row.X, Y: row.Y, W: edge - 20 - row.X, H: row.H}, 5, 28); x > edge-34 {
					t.Errorf("%s %d: something is drawn at %v beside the ⋯", lang, w, x)
				}
				for _, d := range moved(rest, frameOf(tt)) {
					// The board's own ⋯ of the same name is counted after the sidebar's once that shows, and
					// frameOf leaves out words a tooltip repeats (the title's, the ⋯'s).
					if !(strings.HasPrefix(d, "went text:") && strings.Contains(d, title)) && !strings.HasPrefix(d, "moved "+strconv.Itoa(int(ui.RoleMenuButton))+":") {
						t.Errorf("%s %d: hovering a row %s", lang, w, d)
					}
				}
			}
		}
	}
}

// sbRowAt is where the sidebar's row of a task stands.
func sbRowAt(tt *ui.Tester, title string) ui.Rect {
	for _, n := range tt.AccessAll() {
		if n.Role == ui.RoleLink && strings.HasPrefix(n.Name, title) {
			return n.Bounds
		}
	}
	return ui.Rect{}
}

// inkEnd is the x where the last thing drawn in a row's band ends, the ground being its left margin's.
func inkEnd(img image.Image, row ui.Rect, from, to int) float32 {
	b := img.Bounds()
	for x := min(int(row.X+row.W)-3, b.Max.X-1); x > int(row.X); x-- {
		for y := int(row.Y) + from; y < int(row.Y)+to; y++ {
			r0, g0, b0, _ := img.At(int(row.X)+34, y).RGBA()
			r, g, bl, _ := img.At(x, y).RGBA()
			if d := max(r, r0) - min(r, r0) + max(g, g0) - min(g, g0) + max(bl, b0) - min(bl, b0); d > 0x3000 {
				return float32(x + 1)
			}
		}
	}
	return 0
}
