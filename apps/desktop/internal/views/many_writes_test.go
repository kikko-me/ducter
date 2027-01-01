package views

import (
	"fmt"
	"image"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D1301 (#1054): a write whose service says nothing of itself. Its card says, before the press, what
// Always do this would cover and what isn't known; a run's pause is one card with its own two words; the
// kept row says its one place and what the service doesn't say.
//
//	DUCTER_MANYWRITES_SHOTS=$PWD/../../.shots/many-writes go test ./internal/views -run TestManyWrites
func TestManyWritesCards(t *testing.T) {
	dir := os.Getenv("DUCTER_MANYWRITES_SHOTS")
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		noRelayWait(t)
		L := i18n.New(lang)
		w := func(zh, en string) string { return pastWord(lang, zh, en) }
		place := w("假期计划", "Holiday plans")
		first := protocol.Decision{DecisionID: "d1", Question: w("在 Notion 的「假期计划」下面加一页「行李清单」？", "Add a “Packing” page under “Holiday plans” in Notion?"), GoLabel: w("加上这一页", "Add the page"), DefaultOption: "hold",
			Write: &protocol.WriteAsk{Connection: "OOMOL", Action: "notion.create_page"}, Always: &protocol.AlwaysAsk{Action: "connection_write", Where: []string{"c1 notion.create_page"}, Conn: &protocol.ConnGo{ConnectionID: "c1", Connection: "OOMOL", Action: "notion.create_page", Unsaid: true, At: &protocol.ConnAt{IDs: []string{"p1"}, Name: place}}}}
		pause := protocol.Decision{DecisionID: "d1", Question: w("这次已经写了 7 个（加上《三体》、加上《围城》、加上《呐喊》、还有 4 个）。接下来：把《小王子》加到读书清单。\n\n还接着往「读书清单」里写吗，最多再写 20 个，不逐个问你？", "7 written so far (Add “Gilead”, Add “Dune”, Add “Emma”, and 4 more). Next: Add “Austerlitz” to your reading list.\n\nKeep writing to “Reading list”, up to 20 more without asking for each?"),
			GoLabel: w("接着写", "Keep going"), HoldLabel: w("先停下", "Stop here"), DefaultOption: "hold", Write: &protocol.WriteAsk{Connection: "OOMOL", Action: "notion.create_page", More: &protocol.WriteMore{Standing: "st", Run: 1, Done: 7, UpTo: 20}}}
		// The pause's other two openings (write-told.ts moreAsk): a large first call, and the next write after their Stop here.
		these := w("把这 7 个写进「读书清单」，之后也接着写吗，连这次最多 20 个，不逐个问你？", "Write these 7 to “Reading list” and keep going, up to 20 counting these, without asking for each?")
		again := w("上次你让我先停下，还接着往「读书清单」里写吗，最多再写 20 个，不逐个问你？", "Keep writing to “Reading list” after you told me to stop last time, up to 20 more without asking for each?")
		many, held := pause, pause
		many.Question = w("接下来：把《百年孤独》《活着》等 7 本书加到读书清单。", "Next: Add “Piranesi”, “Stoner” and 5 more books to your reading list.") + "\n\n" + these
		many.Write = &protocol.WriteAsk{Connection: "OOMOL", Action: "notion.create_page", More: &protocol.WriteMore{Standing: "st", Run: 1, UpTo: 20, Items: 7}}
		held.Question = w("接下来：把《小王子》加到读书清单。", "Next: Add “Austerlitz” to your reading list.") + "\n\n" + again
		held.Write = &protocol.WriteAsk{Connection: "OOMOL", Action: "notion.create_page", More: &protocol.WriteMore{Standing: "st", Run: 1, UpTo: 20, Held: true}}
		for _, k := range []struct {
			name string
			d    protocol.Decision
			want []string
			not  string
		}{
			{"first", first, []string{autospace(L.T("always.scope.at", place)), autospace(L.T("standing.write.unsaid", "OOMOL")), L.T("always.do"), first.GoLabel}, pause.HoldLabel},
			{"pause", pause, []string{pause.GoLabel, pause.HoldLabel}, L.T("always.do")},
			{"many", many, []string{autospace(these), pause.GoLabel, pause.HoldLabel}, L.T("always.do")},
			{"held", held, []string{autospace(again), pause.GoLabel, pause.HoldLabel}, L.T("always.do")},
		} {
			app, sent := iaApp(t, lang)
			app.Status = client.Connected
			now := time.Now().UTC().Format(time.RFC3339Nano)
			app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
				protocol.NewEvent(1, now, "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: w("把这十五本书都加到我的读书清单里", "Add these fifteen books to my reading list")}),
				protocol.NewEvent(2, now, "default", "channel", protocol.OriginPartner, protocol.KindDecision, k.d),
			}})
			for _, width := range []int{1150, 820} {
				tt := ui.NewTesterWith(app.View, width, 820, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
				tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
				frames := func() {
					for i := 0; i < 4; i++ {
						tt.Frame()
						tt.Advance(200 * time.Millisecond)
					}
				}
				frames()
				all := strings.Join(tt.Texts(), " ")
				for _, want := range k.want {
					if !strings.Contains(all, want) {
						t.Fatalf("%s %s: no %q in %q", lang, k.name, want, all)
					}
				}
				if strings.Contains(all, k.not) {
					t.Fatalf("%s %s: %q has no place on this card: %q", lang, k.name, k.not, all)
				}
				if dir != "" {
					_ = os.MkdirAll(dir, 0o755)
					for _, mode := range []string{"light", "dark"} {
						app.Local.SetAppearance(mode)
						tt.SetScale(2)
						frames()
						d596Write(t, dir, fmt.Sprintf("mac-%s-%d-%s-%s", k.name, width, lang, mode), tt.Image())
						tt.SetScale(1)
					}
					app.Local.SetAppearance("system")
				}
				if k.name == "pause" && width == 820 {
					if err := tt.Click(pause.HoldLabel); err != nil {
						t.Fatalf("%s: %v", lang, err)
					}
					tt.Frame()
					if d, ok := lastPast[protocol.Decide](*sent); !ok || d.Option != "hold" {
						t.Fatalf("%s: Stop here sent %#v", lang, d)
					}
				}
			}
		}
	}
}

func TestManyWritesKept(t *testing.T) {
	dir := os.Getenv("DUCTER_MANYWRITES_SHOTS")
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		L := i18n.New(lang)
		var two d322Case
		for _, k := range d322Cases() {
			if k.name == "two-agents" {
				two = k
			}
		}
		app, _ := d322App(t, lang, two)
		tt := ui.NewTesterWith(app.View, 1150, 4200, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		frames := func() {
			for i := 0; i < 3; i++ {
				tt.Frame()
				tt.Advance(200 * time.Millisecond)
			}
		}
		frames()
		name := pastWord(lang, "读书清单", "Reading list")
		go1 := func(id string, at *protocol.ConnAt) protocol.StandingView {
			return protocol.StandingView{ID: id, Action: "connection_write", Text: L.T("always.do"), By: "tap", CreatedAt: "2026-12-30T05:08:00Z", Conn: &protocol.ConnGo{ConnectionID: "c1", Connection: "OOMOL", Action: "notion.create_page", Title: pastWord(lang, "新建页面", "Create a page"), Kind: "write", Unsaid: true, At: at}}
		}
		app.Receive(protocol.ServerFrame{T: "rules", StandingList: []protocol.StandingView{go1("a", &protocol.ConnAt{IDs: []string{"p"}, Name: name}), go1("b", nil)}})
		frames()
		if err := tt.Click(L.T("partner.trust.title")); err != nil {
			t.Fatalf("%s: %v", lang, err)
		}
		frames()
		for _, want := range []string{L.T("standing.write.onlyAt", name), L.T("standing.write.onlyHere"), L.T("standing.write.unsaid", "OOMOL")} {
			if !hasText(tt, want) {
				t.Fatalf("%s: no %q in %q", lang, want, tt.Texts())
			}
		}
		if dir != "" {
			for _, mode := range []string{"light", "dark"} {
				app.Local.SetAppearance(mode)
				tt.SetScale(2)
				frames()
				r, _ := tt.Find(L.T("standing.title"))
				d596Write(t, dir, fmt.Sprintf("mac-kept-1150-%s-%s", lang, mode), tt.Image().SubImage(image.Rect(0, int((r.Y-60)*2), 1150*2, int((r.Y+330)*2))))
				tt.SetScale(1)
			}
			app.Local.SetAppearance("system")
		}
	}
}
