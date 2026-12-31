package views

// D1234: what is at work right now is always in sight in 进行中 / In progress, and the numbers are of what
// is drawn. The made-up board is the one the web's at-work-d1234.test.ts reads
// (packages/protocol/fixtures/at-work.json).

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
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
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

type atWorkFixture struct {
	OnHand protocol.OnHand `json:"onHand"`
	Want   struct {
		Working []string `json:"working"`
		Auto    string   `json:"auto"`
		Never   []string `json:"never"`
		Count   int      `json:"count"`
		Beside  int      `json:"beside"`
		Head    string   `json:"head"`
	} `json:"want"`
}

func readAtWork(t *testing.T, lang i18n.Lang) (f atWorkFixture) {
	t.Helper()
	readStamped(t, "at-work.json", lang, &f)
	return f
}

// readStamped reads a made-up board both clients share, its times and texts made real for one language.
func readStamped(t *testing.T, name string, lang i18n.Lang, into any) {
	t.Helper()
	raw, err := os.ReadFile("../../../../packages/protocol/fixtures/" + name)
	if err != nil {
		t.Fatal(err)
	}
	now, minutes := time.Now(), regexp.MustCompile(`^[+-]\d+$`)
	var made func(v any) any
	made = func(v any) any {
		switch v := v.(type) {
		case string:
			if minutes.MatchString(v) {
				n, _ := strconv.Atoi(v)
				return now.Add(time.Duration(n) * time.Minute).UTC().Format(time.RFC3339Nano)
			}
		case []any:
			for i := range v {
				v[i] = made(v[i])
			}
		case map[string]any:
			if len(v) == 2 && v["en"] != nil && v["zh"] != nil {
				return v[map[bool]string{true: "zh", false: "en"}[lang == i18n.ZH]]
			}
			for k := range v {
				v[k] = made(v[k])
			}
		}
		return v
	}
	var tree any
	if err := json.Unmarshal(raw, &tree); err != nil {
		t.Fatal(err)
	}
	raw, _ = json.Marshal(made(tree))
	if err := json.Unmarshal(raw, into); err != nil {
		t.Fatal(err)
	}
}

func atWorkApp(t *testing.T, lang i18n.Lang, w, h int) (*App, *ui.Tester, atWorkFixture) {
	t.Helper()
	app, _ := iaApp(t, lang)
	app.Status, app.LocaleFixed, app.S.Welcomed = client.Connected, true, true
	f := readAtWork(t, lang)
	oh := f.OnHand
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
	app.Route = RouteOnHand
	tt := ui.NewTesterWith(app.View, w, h, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
	sbSettle(tt)
	return app, tt, f
}

// drawnRows are the names of the rows drawn on the page (right of the sidebar) and in the sidebar.
func drawnRows(app *App, tt *ui.Tester) (page, side []string) {
	edge := app.sideW(app.barW())
	for _, n := range tt.AccessAll() {
		if n.Bounds.H == 0 || n.Role != ui.RoleLink && (n.Role != ui.RoleButton || n.Bounds.W < 400) { // Compact's rows are wide buttons
			continue
		}
		if name := strings.ReplaceAll(n.Name, "\u2060", ""); n.Bounds.X < edge {
			side = append(side, name)
		} else {
			page = append(page, name)
		}
	}
	return
}

func nNamed(rows []string, title string) (n int) {
	for _, r := range rows {
		if strings.Contains(r, title) {
			n++
		}
	}
	return
}

func atWorkTitles(app *App, f atWorkFixture) (out []string) {
	for _, id := range f.Want.Working[:2] {
		out = append(out, app.S.Task(id).Title())
	}
	return append(out, app.keepSheetByID(f.Want.Auto).Title)
}

func TestAtWorkIsAlwaysInSight(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, w := range []int{1000, 1400} {
			for _, how := range []string{"state", "compact", "project"} {
				app, tt, f := atWorkApp(t, lang, w, 3000)
				app.Local.SetBoardCompact(how == "compact")
				app.Local.SetBoardByProject(how == "project")
				sbSettle(tt)
				page, side := drawnRows(app, tt)
				at := fmt.Sprintf("%s %d %s", lang, w, how)
				for _, title := range atWorkTitles(app, f) {
					if nNamed(page, title) != 1 || nNamed(side, title) != 1 {
						t.Errorf("%s: %q is drawn %d times on the page and %d in the sidebar:\n%q\n%q", at, title, nNamed(page, title), nNamed(side, title), page, side)
					}
				}
				for _, id := range f.Want.Never {
					if title := app.S.Task(id).Name(); how != "project" && nNamed(append(page, side...), title) != 0 {
						t.Errorf("%s: %q, an Auto at rest, is a row", at, title)
					}
				}
			}
		}
	}
}

// The head, the count and the rows are one reading, and it is the home's truth.
func TestAtWorkOneReading(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		app, tt, f := atWorkApp(t, lang, 1400, 3000)
		b := app.S.Board()
		if got := app.headLine(b, "", app.stateCounts(b, "")); got != f.Want.Head {
			t.Errorf("%s: head %q, want %q", lang, got, f.Want.Head)
		}
		p := wayPart(app)
		if n := app.wayCount(b, ""); n != f.Want.Count || p.n != f.Want.Beside || len(p.rows) != p.n {
			t.Errorf("%s: %d on the way, the sidebar says %d over %d rows, want %d", lang, n, p.n, len(p.rows), f.Want.Count)
		}
		if last := p.rows[len(p.rows)-1]; last.ref.Kind != "keep" || last.ref.ID != f.Want.Auto {
			t.Errorf("%s: the last row is %+v", lang, last.ref)
		}
		var truth []string
		for _, x := range app.S.OnHand.Truth.Working {
			truth = append(truth, x.TaskID)
		}
		var work []string
		for _, x := range b.Lanes[store.LaneWorking] {
			if app.atWork(x) {
				work = append(work, x.ID)
			}
		}
		slices.Sort(truth)
		slices.Sort(work)
		if !slices.Equal(truth, work) {
			t.Errorf("%s: at work %v, the home says %v", lang, work, truth)
		}
		// Eight and what is at work past them; the rest is said, on the page and beside it: the groups hold four.
		more := 0
		for _, x := range tt.Texts() {
			if x == app.L.T("sidebar.way.more", 4) {
				more++
			}
		}
		if more != 4 { // each is read twice: its button's name and its words
			t.Errorf("%s: %d folds of four, want 2", lang, more/2)
		}
	}
}

// rest is that task's turn ending in a wait, as the home would send it.
func (f *atWorkFixture) rest(app *App, id string) {
	oh := f.OnHand
	oh.Tasks = slices.Clone(oh.Tasks)
	for i := range oh.Tasks {
		if oh.Tasks[i].TaskID == id {
			oh.Tasks[i].Attention = protocol.Blocked
			tr := *oh.Tasks[i].Truth
			tr.State = "waiting"
			oh.Tasks[i].Truth = &tr
		}
	}
	f.OnHand = oh
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
}

// A row that stops working stays in its place until the page is left; an Auto's row goes with its round.
func TestAtWorkRowStaysUntilThePageIsLeft(t *testing.T) {
	app, tt, f := atWorkApp(t, i18n.EN, 1400, 3000)
	old := app.S.Task("old").Title()
	before := slices.Clone(app.oh.order)
	f.rest(app, "old")
	sbSettle(tt)
	if page, side := drawnRows(app, tt); nNamed(page, old) != 1 || nNamed(side, old) != 1 || !slices.Equal(app.oh.order, before) {
		t.Fatalf("it went, or moved, as it stopped: %v, was %v; %q", app.oh.order, before, side)
	}
	// A task opened from here and back is the same visit; the conversation is not.
	app.OpenTask("w02")
	sbSettle(tt)
	app.Route = RouteOnHand
	sbSettle(tt)
	if page, _ := drawnRows(app, tt); nNamed(page, old) != 1 {
		t.Error("back from a task, the row is gone")
	}
	app.Route = RouteConversation
	sbSettle(tt)
	app.Route = RouteOnHand
	sbSettle(tt)
	if page, _ := drawnRows(app, tt); nNamed(page, old) != 0 {
		t.Error("opened anew, a waiting row is still kept out of the fold")
	}
	tt.SetWindowHidden(true)
	sbSettle(tt)
	tt.SetWindowHidden(false)
	sbSettle(tt)
	if _, side := drawnRows(app, tt); nNamed(side, old) != 0 {
		t.Error("the sidebar keeps it after the window was hidden")
	}
	f.rest(app, "round")
	sbSettle(tt)
	page, side := drawnRows(app, tt)
	if auto := app.keepSheetByID(f.Want.Auto).Title; nNamed(append(page, side...), auto) != 0 {
		t.Error("an Auto at rest is still in In progress")
	}
}

// The Auto's row opens what its row on the Auto page opens, from the page (a click, a key) and the sidebar.
func TestAtWorkAutoRowOpensTheAuto(t *testing.T) {
	for _, from := range []string{"page", "key", "sidebar"} {
		app, tt, f := atWorkApp(t, i18n.EN, 1400, 3000)
		title, edge := app.keepSheetByID(f.Want.Auto).Title, app.sideW(app.barW())
		if from == "key" {
			app.oh.focus = "round"
			app.openWork(app.oh.focus)
		} else {
			for _, n := range tt.AccessAll() {
				if n.Role == ui.RoleLink && strings.HasPrefix(strings.ReplaceAll(n.Name, "\u2060", ""), title) && (n.Bounds.X < edge) == (from == "sidebar") {
					tt.ClickAt(n.Bounds.X+60, n.Bounds.Y+12)
				}
			}
		}
		sbSettle(tt)
		if app.Route != RouteOnHand || app.oh.keep.open != f.Want.Auto {
			t.Errorf("from the %s it opened %v %q", from, app.Route, app.oh.keep.open)
		}
	}
}

// A round that asks, or that is done, is never left out as an Auto at rest.
func TestAtWorkLeavesOutOnlyWhatRests(t *testing.T) {
	app, tt, f := atWorkApp(t, i18n.EN, 1400, 3000)
	f.rest(app, "round")
	sbSettle(tt)
	ids := func() (out []string) {
		for _, x := range app.withoutResting(tableTasks(app.S.Board())) {
			out = append(out, x.ID)
		}
		return
	}
	if got := ids(); slices.Contains(got, "round") || slices.Contains(got, f.Want.Never[0]) || !slices.Contains(got, "old") {
		t.Errorf("at rest: %v", got)
	}
	for _, att := range []protocol.Attention{protocol.NeedsYou, protocol.Done} {
		oh := f.OnHand
		oh.Tasks = slices.Clone(oh.Tasks)
		for i := range oh.Tasks {
			if oh.Tasks[i].TaskID == "round" {
				oh.Tasks[i].Attention, oh.Tasks[i].Truth = att, nil
			}
		}
		if tr := *oh.Truth; att == protocol.NeedsYou {
			tr.NeedsYou = append(slices.Clone(tr.NeedsYou), protocol.TruthItem{TaskID: "round", Needs: "asks"})
			oh.Truth = &tr
		}
		app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &oh})
		if !slices.Contains(ids(), "round") {
			t.Errorf("a round that is %v is left out", att)
		}
	}
}

func TestWayFold(t *testing.T) {
	rows := []int{0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13}
	if got := wayFold(rows, func(n int) bool { return n == 9 || n == 12 }); !slices.Equal(got, []int{0, 1, 2, 3, 4, 5, 6, 7, 9, 12}) {
		t.Errorf("%v", got)
	}
	if got := wayFold(rows, func(n int) bool { return n != 10 }); len(got) != len(rows) {
		t.Errorf("a fold of one: %v", got)
	}
}

// DUCTER_AT_WORK_SHOTS=<dir> [DUCTER_AT_WORK_TAG=before] go test ./internal/views -run AtWorkShots
func TestAtWorkShots(t *testing.T) {
	dir, tag := os.Getenv("DUCTER_AT_WORK_SHOTS"), firstNonEmpty(os.Getenv("DUCTER_AT_WORK_TAG"), "after")
	if dir == "" {
		t.Skip("DUCTER_AT_WORK_SHOTS=<dir> to write the shots")
	}
	for _, lang := range []i18n.Lang{i18n.EN, i18n.ZH} {
		for _, dark := range []bool{false, true} {
			for _, w := range []int{1000, 1400} {
				_, tt, _ := atWorkApp(t, lang, w, 1700)
				tt.SetScale(2)
				tt.SetDark(dark)
				sbSettle(tt)
				tt.Advance(time.Second)
				sbSettle(tt)
				name := fmt.Sprintf("%s-mac%d-%s-%s", tag, w, map[bool]string{true: "zh", false: "en"}[lang == i18n.ZH], map[bool]string{true: "dark", false: "light"}[dark])
				goingShot(t, tt, filepath.Join(dir, name+".png"), nil)
			}
		}
	}
}
