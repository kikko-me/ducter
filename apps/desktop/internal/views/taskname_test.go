package views

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// bareApp is a connected app with no task on hand.
func bareApp(t *testing.T, lang i18n.Lang) (*App, *[]any) {
	app, sent := iaApp(t, lang)
	app.Local, app.Status, app.LocaleFixed = hints.Open(t.TempDir()), client.Connected, true
	return app, sent
}

// D1226: a list shows a task's name and what it is to the work it is about; the whole title is
// in the tooltip; the person's rename wins.
func namedApp(t *testing.T, lang i18n.Lang) (*App, *[]any) {
	app, sent := bareApp(t, lang)
	now := time.Now().UTC()
	card := func(id, title, name string, ago time.Duration, role *protocol.TaskRole) protocol.TaskCard {
		at := now.Add(-ago).Format(time.RFC3339)
		return protocol.TaskCard{TaskID: id, Title: title, Name: name, Role: role, Persona: "default", Place: protocol.Place{Kind: "none"}, Harness: "codex", Attention: protocol.Working, OpenedAt: at, UpdatedAt: at}
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: []protocol.TaskCard{
		card("w1", "修复 Orchard #2078 草稿被另一台设备的旧内容覆盖", "草稿覆盖", 5*time.Hour, nil),
		card("w2", "把 Orchard 的两套向量索引合并成一套", "向量索引合并", 3*time.Hour, nil),
		card("r2", "再审 Orchard #2078", "草稿覆盖", time.Hour, &protocol.TaskRole{As: "review", Of: "w1", N: 2}),
		card("r1", "独立复审 Orchard #2078", "草稿覆盖", 2*time.Hour, &protocol.TaskRole{As: "review", Of: "w1"}),
		card("r3", "实测一个不在这里的任务", "登录页", 4*time.Hour, &protocol.TaskRole{As: "test", Of: "gone"}),
		card("old", "没有名字的旧任务", "", 6*time.Hour, nil),
	}, Sidebar: &protocol.SidebarView{}}})
	app.Route = RouteOnHand
	return app, sent
}

func TestTaskNames(t *testing.T) {
	app, sent := namedApp(t, i18n.ZH)
	tt := focusTester(app, 1400)
	var rows []string
	for _, p := range app.sidebarParts(app.S.Board()) {
		for _, r := range p.rows {
			title, role, right, _, _ := app.sbRowWords(r)
			if role != "" && right != "" {
				t.Errorf("%s: a word and a time beside one name", r.task.ID)
			}
			rows = append(rows, fmt.Sprintf("%v %s %s", r.under, strings.ReplaceAll(title, "\u2060", ""), role))
		}
	}
	want := []string{"false 向量索引合并 ", "false 登录页 实测", "false 草稿覆盖 ", "true 草稿覆盖 复审", "true 草稿覆盖 复审 2", "false 没有名字的旧任务 "}
	if !slices.Equal(rows, want) {
		t.Errorf("rows %q\nwant %q", rows, want)
	}
	if tip := app.rowSays(app.S.Task("w1"), rowCtx{room: roomSidebar}).tip(); !strings.HasPrefix(tip, "修复 Orchard #2078") {
		t.Errorf("the tooltip starts %q, not with the whole title", tip)
	}
	if !app.findMatches(app.S.Task("w1"), "草稿覆盖") || !app.findMatches(app.S.Task("w1"), "旧内容") {
		t.Error("a task is found by its name and by its title")
	}
	// Rename starts from the name the row shows; unchanged, nothing is sent, and what is typed is the person's own.
	app.oh.sb.rename, app.oh.sb.nameDraft = "w1", app.S.Task("w1").Name()
	sbSettle(tt)
	sentBefore := len(*sent)
	tt.Key(0, ui.KeyEnter)
	sbSettle(tt)
	for _, f := range (*sent)[sentBefore:] {
		if m, ok := f.(protocol.PastMarkReq); ok {
			t.Errorf("an unchanged name was kept as the person's: %+v", m)
		}
	}
	c := *app.S.Task("w1").Card
	c.Mark, c.Original, c.Title = &protocol.PastMark{Name: "我的草稿"}, c.Title, "我的草稿"
	app.S.Task("w1").Card = &c
	if n := app.S.Task("w1").Name(); n != "我的草稿" {
		t.Errorf("the person's name gave way to %q", n)
	}
}

// ⌥↓ on a work takes the reviews under it along, one press a place; a step on a review moves its block.
func TestTaskNameBlocksMove(t *testing.T) {
	app, sent := bareApp(t, i18n.ZH)
	now := time.Now().UTC()
	card := func(id string, ago time.Duration, of string) protocol.TaskCard {
		at := now.Add(-ago).Format(time.RFC3339)
		c := protocol.TaskCard{TaskID: id, Title: id, Persona: "default", Place: protocol.Place{Kind: "none"}, Harness: "codex", Attention: protocol.NeedsYou, OpenedAt: at, UpdatedAt: at}
		if of != "" {
			c.Role = &protocol.TaskRole{As: "review", Of: of}
		}
		return c
	}
	order := []string{"w", "r", "y"}
	show := func(cards ...protocol.TaskCard) ([]sbPart, []string) {
		app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: cards, Sidebar: &protocol.SidebarView{Order: map[string][]string{"recent": order}}}})
		parts := app.sidebarParts(app.S.Board())
		var ids []string
		for _, p := range parts {
			for _, r := range p.rows {
				ids = append(ids, r.task.ID)
			}
		}
		return parts, ids
	}
	cards := []protocol.TaskCard{card("w", time.Hour, ""), card("r", 2*time.Hour, "w"), card("y", 3*time.Hour, "")}
	for _, step := range []struct {
		on   string
		by   int
		want string
	}{{"w", 1, "y w r"}, {"y", 1, "w r y"}, {"r", 1, "y w r"}, {"w", -1, "w r y"}} {
		parts, _ := show(cards...)
		for _, p := range parts {
			for _, r := range p.rows {
				if r.task.ID == step.on {
					app.sbStep(parts, r, step.by)
				}
			}
		}
		if f, ok := (*sent)[len(*sent)-1].(protocol.SidebarFrame); ok {
			order = f.IDs
		}
		if _, ids := show(cards...); strings.Join(ids, " ") != step.want {
			t.Errorf("%s by %d: %q, want %q", step.on, step.by, ids, step.want)
		}
	}
	// Dropped on another group, the work takes its review along; the review alone goes alone, and a work dropped on
	// its own review springs back.
	parts, _ := show(cards...)
	rows := map[string]sbItem{}
	app.oh.sb.last = nil
	for _, p := range parts {
		for _, r := range p.rows {
			rows[r.task.ID] = r
			app.oh.sb.last = append(app.oh.sb.last, sbSlot{item: r, part: p.key, r: ui.Rect{H: 40}})
		}
	}
	for _, c := range []struct {
		drag string
		want []string
	}{{"w", []string{"w", "r"}}, {"r", []string{"r"}}, {"y", []string{"y"}}} {
		app.oh.sb.drag = sbDrag{item: rows[c.drag], on: true}
		app.sbDropAt(nil, sbSlot{head: true, part: "group:g1"})
		if f, ok := (*sent)[len(*sent)-1].(protocol.TaskGroupFrame); !ok || f.Op != "add" || f.GroupID != "g1" || !slices.Equal(f.TaskIDs, c.want) {
			t.Errorf("dropped %s on a group: %+v, want %v", c.drag, (*sent)[len(*sent)-1], c.want)
		}
	}
	before := len(*sent)
	app.oh.sb.drag = sbDrag{item: rows["w"], on: true, from: ui.Rect{H: 40}}
	app.sbDropAt(nil, sbSlot{item: rows["r"], part: "recent", r: ui.Rect{H: 40}})
	if len(*sent) != before {
		t.Errorf("a work dropped on its own review: %+v", (*sent)[before:])
	}
	app.oh.sb.drag = sbDrag{}
	if _, ids := show(card("a", time.Hour, ""), card("b", 2*time.Hour, "a"), card("c", 3*time.Hour, "b")); !slices.Contains(ids, "a") || !slices.Contains(ids, "b") || !slices.Contains(ids, "c") {
		t.Errorf("a chain lost a row: %q", ids)
	}
}

// 「登录页」 alone doesn't say what is being done: with no news, the wide list says the whole title under it.
func TestTaskNameTitleLine(t *testing.T) {
	app, _ := namedApp(t, i18n.ZH)
	say := func(id string, in rowCtx) rowSays { return app.rowSays(app.S.Task(id), in) }
	if s := say("w1", rowCtx{wide: true}); !s.titled || s.sentence != shortTitle(app.S.Task("w1").Title()) || s.tone != "muted" {
		t.Errorf("wide: %+v", s)
	}
	for _, in := range []rowCtx{{}, {room: roomList}, {room: roomSidebar}} {
		want := "还没有消息" // D1260: never a name over nothing, but in the sidebar
		if in.room == roomSidebar {
			want = ""
		}
		if s := say("w1", in); s.titled || s.sentence != want {
			t.Errorf("room %v says %q", in.room, s.sentence)
		}
	}
	if s := say("old", rowCtx{wide: true}); s.titled || s.sentence == "" {
		t.Errorf("a title under itself: %q", s.sentence)
	}
	wide := func(s string) float32 { return float32(cols(s)) }
	if got := cutToFit("Fix the draft overwrite on two devices", 20, wide); got != "Fix the draft…" {
		t.Errorf("cut inside a word: %q", got)
	}
	if got := cutToFit("Fix the draft", 20, wide); got != "Fix the draft" {
		t.Errorf("cut for nothing: %q", got)
	}
}

// DUCTER_NAMES_SHOTS=<dir with before-zh.json …> DUCTER_NAMES_OUT=<dir> writes the Mac's pictures.
func TestTaskNameShots(t *testing.T) {
	in, out := os.Getenv("DUCTER_NAMES_SHOTS"), os.Getenv("DUCTER_NAMES_OUT")
	if in == "" {
		t.Skip("DUCTER_NAMES_SHOTS not set")
	}
	for _, set := range []string{"before", "after"} {
		for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
			for _, dark := range []bool{false, true} {
				for _, w := range []int{1000, 1400} {
					b, err := os.ReadFile(filepath.Join(in, fmt.Sprintf("%s-%s.json", set, lang)))
					if err != nil {
						t.Fatal(err)
					}
					var f protocol.ServerFrame
					if err := json.Unmarshal(b, &f); err != nil {
						t.Fatal(err)
					}
					app, _ := bareApp(t, lang)
					mode := map[bool]string{true: "dark", false: "light"}[dark]
					app.Receive(f)
					app.Route = RouteOnHand
					tt := ui.NewTesterWith(app.View, w, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
					tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
					tt.SetScale(2)
					tt.SetDark(dark)
					sbSettle(tt)
					goingShot(t, tt, filepath.Join(out, set, fmt.Sprintf("mac-%d-%s-%s.png", w, lang, mode)), nil)
					if set == "after" && w == 1000 {
						app.oh.sw, app.oh.swQuery = true, map[i18n.Lang]string{i18n.ZH: "草稿", i18n.EN: "draft"}[lang]
						sbSettle(tt)
						goingShot(t, tt, filepath.Join(out, set, fmt.Sprintf("mac-%d-%s-%s-find.png", w, lang, mode)), nil)
					}
				}
			}
		}
	}
}
