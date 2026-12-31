package views

// D1257: a group the person made or named keeps its heading while anything in it is open. The made-up cases
// are the web's too (packages/protocol/fixtures/group-stays.json, group-stays-d1257.test.ts).

import (
	"os"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

type groupStaysWant struct {
	Lane   int      `json:"lane"`
	Rows   []string `json:"rows"`
	Review int      `json:"review"`
	Test   int      `json:"test"`
}

type groupStays struct {
	Tasks []protocol.TaskCard `json:"tasks"`
	Cases []struct {
		What    string          `json:"what"`
		By      string          `json:"by"`
		Named   bool            `json:"named"`
		Members []string        `json:"members"`
		Want    *groupStaysWant `json:"want"`
	} `json:"cases"`
}

func groupStaysApp(t *testing.T, lang i18n.Lang, at int) (*App, *groupStaysWant, string) {
	t.Helper()
	var f groupStays
	readStamped(t, "group-stays.json", lang, &f)
	x := f.Cases[at]
	g := protocol.TaskGroup{ID: "g1", Name: "Reading app", Order: "one_by_one", By: x.By, Named: x.Named, Persona: "default"}
	for _, id := range x.Members {
		g.Members = append(g.Members, protocol.GroupMember{TaskID: id})
	}
	app, _ := iaApp(t, lang)
	app.Status, app.LocaleFixed, app.S.Welcomed = client.Connected, true, true
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: f.Tasks, Groups: []protocol.TaskGroup{g}}})
	app.Route = RouteOnHand
	app.oh.sb.hidden = true // the board alone
	return app, x.Want, x.What
}

func TestGroupHeadingStays(t *testing.T) {
	var f groupStays
	readStamped(t, "group-stays.json", i18n.EN, &f)
	for i := range f.Cases {
		app, want, what := groupStaysApp(t, i18n.EN, i)
		bgs := app.boardGroups(app.S.Board())
		if want == nil {
			if len(bgs) != 0 {
				t.Errorf("%s: %d cards, want none", what, len(bgs))
			}
			continue
		}
		if len(bgs) != 1 {
			t.Errorf("%s: %d cards, want one", what, len(bgs))
			continue
		}
		got := groupStaysWant{Lane: bgs[0].lane}
		for _, r := range bgs[0].rows {
			got.Rows = append(got.Rows, r.taskID)
		}
		for _, r := range bgs[0].aside {
			if r.as == "review" {
				got.Review++
			} else if r.as == "test" {
				got.Test++
			}
		}
		if !reflect.DeepEqual(got, *want) {
			t.Errorf("%s: %+v, want %+v", what, got, *want)
		}
		if len(bgs[0].aside) > 0 && finishedGroup(bgs[0]) != nil {
			t.Errorf("%s: a group with an open check can't leave the page", what)
		}
	}
}

// The heading, its one row without a number, and the checks one press away.
func TestGroupHeadingStaysDrawn(t *testing.T) {
	app, _, _ := groupStaysApp(t, i18n.EN, 0)
	tt := ui.NewTesterWith(app.View, 1000, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	drawn := func(name string) (n int) {
		for _, x := range tt.AccessAll() {
			if x.Name == name && x.Role == ui.RoleLink {
				n++
			}
		}
		return
	}
	all := strings.Join(tt.Texts(), " | ")
	if !strings.Contains(all, "Reading app") || !strings.Contains(all, "2 reviews, 1 test") {
		t.Fatalf("the heading and the count of its checks: %s", all)
	}
	if n := drawn("iPhone reading page"); n != 1 {
		t.Fatalf("the work is drawn %d times: %s", n, all)
	}
	if err := tt.Click("2 reviews, 1 test"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	all = strings.Join(tt.Texts(), " | ")
	for _, s := range []string{"iPhone reading page (Review)", "iPhone reading page (Review 2)", "iPhone reading page (Test)"} {
		if !strings.Contains(all, s) {
			t.Fatalf("opened, %q in %s", s, all)
		}
	}
}

// D1257: a task a full group didn't take is said, and the row goes back to where it was.
func TestGroupFullIsSaid(t *testing.T) {
	app, _, _ := groupStaysApp(t, i18n.EN, 0)
	app.ahead = []aheadOp{{id: "c1"}}
	app.Receive(protocol.ServerFrame{T: "task_group_result", ClientID: "c1", WbError: "group_full: a group holds at most 12 tasks"})
	if len(app.ahead) != 0 {
		t.Fatal("the change is still shown as made")
	}
	if app.fileToast != app.L.T("group.full") {
		t.Fatalf("said %q", app.fileToast)
	}
}

// The heading's card in the board, the sidebar beside it, and Compact.
//
//	DUCTER_SHOTS=1 DUCTER_SHOTS_DIR=$PWD/../../.shots/group-stays go test ./internal/views -run GroupStaysShots
func TestGroupStaysShots(t *testing.T) {
	if os.Getenv("DUCTER_SHOTS") == "" {
		t.Skip("DUCTER_SHOTS not set")
	}
	for _, how := range []string{"board", "open", "compact"} {
		for _, dark := range []bool{false, true} {
			app, _, _ := groupStaysApp(t, i18n.ZH, 0)
			app.oh.sb.hidden = false
			app.Local.SetBoardCompact(how == "compact")
			mode := "light"
			if dark {
				app.T, mode = theme.PebbleDark(), "dark"
			}
			tt := ui.NewTesterWith(app.View, 1280, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
			tt.SetScale(2)
			tt.SetDark(dark)
			tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
			settle := func() {
				for i := 0; i < 4; i++ {
					tt.Frame()
					tt.Advance(120 * time.Millisecond)
				}
			}
			settle()
			if how == "open" {
				if err := tt.Click("2 个复审，1 个实测"); err != nil {
					t.Fatal(err)
				}
				settle()
			}
			shotTester(t, tt, "mac-"+how+"-zh-"+mode)
		}
	}
}
