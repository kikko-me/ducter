package views

import (
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

type pieceScreen struct {
	Card   protocol.TaskCard      `json:"card"`
	List   *protocol.TaskListView `json:"list"`
	Events []protocol.LogEvent    `json:"events"`
}

// piecesEN is the fixture's own content in English: long where English is.
var piecesEN = map[string]string{
	"苔藓笔记换成原生界面": "Moss Notes, native", "核对 11 月的云账单": "Check November’s cloud bill",
	"中文输入": "Typing in Chinese", "代码块": "Code blocks", "侧边栏": "Sidebar", "分享": "Sharing", "加锁的笔记": "Locked notes", "历史版本": "Version history",
	"同步状态": "Sync status", "回收站": "Trash", "图片显示": "Pictures in notes", "多窗口": "More windows", "导入别的笔记": "Importing other notes", "快捷键": "Shortcuts",
	"打印": "Printing", "拖文件进来": "Dropping files in", "提醒": "Reminders", "搜索": "Search", "朗读": "Read aloud", "标签页": "Tabs", "深色": "Dark mode",
	"笔记列表": "Note list", "编辑器": "Editor", "编辑器工具栏": "Editor toolbar", "自动更新": "Automatic updates", "菜单栏小窗": "Menu bar window", "表格": "Tables",
	"设置": "Settings", "迁移旧数据": "Moving old data", "附件预览": "Attachment preview",
	"PDF 不用离开就能看": "PDFs open without leaving the note", "三十天内能找回来": "Anything can come back within thirty days", "三种格式都能带图片进来": "All three formats come in with their pictures",
	"不开主窗口也能记一条": "A note can be taken without the main window", "两千多条一条不少": "All two thousand notes are there", "两篇笔记能并排开": "Two notes can stand side by side",
	"侧边栏别分栏了，都放在一个列表里。": "No columns in the sidebar. One list.", "做好了，另一个 AI 正在检查": "Built, another AI is checking it", "先停着": "Leave it for now",
	"先导文字，图片单独补": "Two ways failed; now the text first, pictures after", "分页不切断图片": "Page breaks never cut a picture", "到点会响": "It rings on time",
	"十万字的一篇打字不卡": "Typing stays smooth in a note of 100,000 words", "十万条笔记半秒内出结果": "Results within half a second over 100,000 notes",
	"在做拖动排序": "On sorting by dragging", "在新编辑器里用拼音打一整篇试": "Typing a whole page in the new editor", "在让十万条笔记也不卡": "Making it smooth with 100,000 notes",
	"就照这个做": "Yes, like this", "把苔藓笔记的桌面版整个用原生界面重写一遍，不要网页壳子了。": "Rewrite the Moss Notes desktop app with a native interface, no more web shell.",
	"接着做": "Go on", "改成一个列表，要重做": "Becomes one list, so it’s done again", "放手就进到笔记里": "Let go and it’s in the note", "文件夹在上，标签在下，都在一个列表里": "Folders above, tags below, all in one list",
	"断网和恢复都看得见": "It shows when the network drops and comes back", "旧版工具栏上的都有": "Everything the old toolbar had", "旧版本能自己升上来": "Old versions update themselves",
	"旧版的快捷键都能用": "Every old shortcut works", "旧版的每一项都能改": "Every old setting can be changed", "旧版的笔记都在": "Every old note is there", "有颜色，能复制": "Coloured, and can be copied",
	"每个窗口都跟着系统变": "Every window follows the system", "没有密码打不开": "It won’t open without the password", "用拼音打一整篇不丢字": "A whole page in pinyin with nothing lost",
	"能加行加列": "Rows and columns can be added", "能导出成 PDF 和网页": "Exports as PDF and as a web page", "能拖动排序": "They can be sorted by dragging", "能看能恢复": "Old versions can be read and restored",
	"能读选中的一段": "It reads the part selected", "贴进来的图片能看能放大": "Pasted pictures show and zoom",
	"「苔藓笔记换成原生界面」停住了，叫了它几次都没有动。让它重新开始接着做吗？\n\n卡在「搜索」。做完的 10 样都还在。": "Moss Notes, native has stopped and didn’t move when called. Start it again from here?\n\nIt is stuck on Search. The 10 things done are all kept.",
}

// piecesScreens is the shared fixture, in l's words.
func piecesScreens(t *testing.T, l i18n.Lang) map[string]pieceScreen {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "..", "..", "..", "packages", "protocol", "fixtures", "pieces.json"))
	if err != nil {
		t.Fatal(err)
	}
	var raw struct {
		Screens any `json:"screens"`
	}
	if err := json.Unmarshal(b, &raw); err != nil {
		t.Fatal(err)
	}
	var walk func(v any) any
	walk = func(v any) any {
		switch x := v.(type) {
		case map[string]any:
			for k := range x {
				x[k] = walk(x[k])
			}
		case []any:
			for i := range x {
				x[i] = walk(x[i])
			}
		case string:
			if s, ok := piecesEN[x]; ok && l == i18n.EN {
				return s
			}
		}
		return v
	}
	b, _ = json.Marshal(walk(raw.Screens))
	out := map[string]pieceScreen{}
	if err := json.Unmarshal(b, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

const mossID = "t_moss"

// piecesNow is the evening of the fixture's fourth day, here.
var piecesNow = time.Date(2026, 12, 28, 20, 10, 0, 0, time.Local)

// piecesEnd is the evening it is all done.
var piecesEnd = time.Date(2026, 12, 31, 20, 10, 0, 0, time.Local)

// pieceTalk is a made-up talk for a screen: what the person said and what came back.
func pieceTalk(l i18n.Lang, screen string) [][2]string {
	w := func(z, e string) string {
		if l == i18n.EN {
			return e
		}
		return z
	}
	ask := [2]string{"user", w("把苔藓笔记的桌面版整个用原生界面重写一遍，不要网页壳子了。元旦几天我不太在，你先做着。", "Rewrite the Moss Notes desktop app with a native interface, no more web shell. I’m mostly away over New Year; get going.")}
	switch screen {
	case "small":
		return [][2]string{{"user", w("帮我核对一下 11 月的云账单，看有没有多收的。", "Check November’s cloud bill for me and see if anything was overcharged.")}, {"assistant", w("好，正在对最后两家的用量。", "On it. Matching the last two providers’ usage.")}}
	case "first":
		return [][2]string{ask, {"assistant", w("好。最难的 3 样我先试了，都行得通。", "Will do. I tried the 3 hardest things first and all of them work.")}, {"user", w("就照这个做", "Yes, like this")}}
	case "change":
		return [][2]string{ask, {"user", w("侧边栏别分栏了，都放在一个列表里。", "No columns in the sidebar. One list.")}, {"assistant", w("好。「侧边栏」已经做完了，照你说的重做；标签页和设置里用到它的地方一起改。", "Right. Sidebar was done, so it gets done again your way; Tabs and Settings change where they use it.")}}
	case "fail":
		return [][2]string{ask, {"assistant", w("「导入别的笔记」试了两种做法都没成：图片一多就卡死。我换成先导文字、图片单独补，大约一小时知道行不行。别的照常在做，不用你管。", "Importing notes failed two ways: it hangs with many pictures. I’m now bringing the text in first and the pictures after, and will know in about an hour. The rest goes on; nothing for you to do.")}}
	case "stopped":
		return [][2]string{ask, {"user", w("我先睡了，明早看。", "Off to bed, I’ll look in the morning.")}, {"assistant", w("好，今晚接着做「搜索」。", "Good night. Search goes on tonight.")}}
	case "ask":
		return [][2]string{ask, {"assistant", w("昨晚做完了「快捷键」和「深色」。", "Shortcuts and Dark mode got done last night.")}}
	case "end":
		return [][2]string{ask, {"assistant", w("都做完了，合在一起跑过一整天。打开用 0.4 秒，旧版是 1.9 秒，旧笔记全都能打开。", "It’s all done and has run together for a day. It opens in 0.4 s, the old one took 1.9 s, and every old note opens.")}}
	}
	return [][2]string{ask, {"user", w("现在能用了吗？", "Can I use it yet?")}, {"assistant", w("能天天用的那些都有了：打开旧笔记、写、贴图片。还不能搜索，也没有设置。", "What you need every day is there: open old notes, write, paste pictures. Search and settings aren’t.")}}
}

// pieceApp is the app with one screen of the fixture on it and two small tasks beside; open: its page
// is up and the home has answered.
func pieceApp(t *testing.T, l i18n.Lang, screen string, open bool) (*App, *[]any, pieceScreen) {
	t.Helper()
	piecesNow := piecesNow
	if screen == "end" {
		piecesNow = piecesEnd
	}
	app, sent := iaApp(t, l)
	app.Status = client.Connected
	app.LocaleFixed = true
	app.Now = func() time.Time { return piecesNow }
	app.Local.SeenSince(piecesNow.Add(-90 * time.Hour))
	s := piecesScreens(t, l)[screen]
	at := func(d time.Duration) string { return piecesNow.Add(d).UTC().Format(time.RFC3339) }
	name := func(z, e string) string {
		if l == i18n.EN {
			return e
		}
		return z
	}
	// Two of what is done came since they last looked; the rest before.
	if s.List != nil {
		n := 0
		for i := range s.List.Items {
			if it := &s.List.Items[i]; it.At == "done" {
				if n++; n > 2 {
					it.ClosedAt = "2026-12-26T05:00:00.000Z"
				}
			}
		}
	}
	others := []protocol.TaskCard{
		{TaskID: "t_bill", Title: name("核对 11 月的云账单", "Check November’s cloud bill"), Place: protocol.Place{Kind: "none"}, Harness: "claude-code", Attention: protocol.Working, OpenedAt: at(-time.Hour), UpdatedAt: at(-3 * time.Minute)},
		{TaskID: "t_train", Title: name("订元旦去杭州的高铁", "Train to Hangzhou for New Year"), Place: protocol.Place{Kind: "none"}, Harness: "claude-code", Attention: protocol.Blocked, Reason: name("等 12306 放票", "Tickets go on sale"), OpenedAt: at(-2 * time.Hour), UpdatedAt: at(-40 * time.Minute)},
	}
	if screen == "small" {
		others = others[1:]
	}
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: append([]protocol.TaskCard{s.Card}, others...),
		Waiters: []protocol.Waiter{{WaiterID: "w1", TaskID: "t_train", Reason: others[len(others)-1].Reason, State: "armed", Kind: "timer", At: at(14 * time.Hour)}}}})
	id := s.Card.TaskID
	app.Local.MarkSeen(id, "2026-12-26T12:00:00.000Z", nil)
	if open {
		app.OpenTask(id)
		app.Receive(protocol.ServerFrame{T: "task_history", TaskID: id, Events: pieceHistory(l, screen, s, piecesNow)})
	}
	return app, sent, s
}

func pieceHistory(l i18n.Lang, screen string, s pieceScreen, now time.Time) []protocol.LogEvent {
	id := s.Card.TaskID
	var evs []protocol.LogEvent
	at := now.Add(-14 * time.Minute)
	for i, x := range pieceTalk(l, screen) {
		from := ""
		if x[0] == "user" {
			from = "user"
		}
		at = at.Add(4 * time.Minute)
		evs = append(evs, protocol.NewEvent(int64(100+i), at.UTC().Format(time.RFC3339), "default", protocol.TaskStream(id), protocol.OriginTask, protocol.KindTaskEvent,
			protocol.TaskEvent{TaskID: id, Role: x[0], From: from, Text: x[1]}))
	}
	return append(evs, s.Events...)
}

// pieceUp draws a screen's page at w: the list asked for and answered.
func pieceUp(t *testing.T, l i18n.Lang, screen string, w, h int, still bool, set ...func(*App, *ui.Tester, *pieceScreen)) (*App, *ui.Tester, *[]any, pieceScreen) {
	t.Helper()
	app, sent, s := pieceApp(t, l, screen, true)
	app.winW = float32(w)
	tt := ui.NewTesterWith(app.View, w, h, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: still}})
	tt.SetScale(2)
	for _, f := range set {
		f(app, tt, &s)
	}
	tt.Frame()
	if s.Card.List != nil {
		app.Receive(protocol.ServerFrame{T: "task_list", TaskID: s.Card.TaskID, List: s.List})
	}
	tt.Frame()
	tt.Advance(time.Second)
	tt.Frame()
	return app, tt, sent, s
}

// piecePic puts a made-up picture of the work in its newest report.
func piecePic(app *App, _ *ui.Tester, s *pieceScreen) {
	ref := protocol.MediaRef{ID: "pic1", K: "k", Type: "image/png", Name: "window.png", W: 1200, H: 760}
	img := image.NewRGBA(image.Rect(0, 0, 1200, 760))
	fill := func(x0, y0, x1, y1 int, c color.RGBA) {
		draw.Draw(img, image.Rect(x0, y0, x1, y1), &image.Uniform{C: c}, image.Point{}, draw.Src)
	}
	fill(0, 0, 1200, 760, color.RGBA{255, 253, 248, 255})
	fill(0, 0, 240, 760, color.RGBA{243, 233, 214, 255})
	fill(560, 0, 562, 760, color.RGBA{232, 220, 200, 255})
	for i := 0; i < 7; i++ {
		fill(32, 60+i*56, 150+(i*37)%50, 76+i*56, color.RGBA{120, 100, 80, 255})
		fill(272, 60+i*84, 430+(i*53)%90, 78+i*84, color.RGBA{70, 56, 44, 255})
		fill(272, 92+i*84, 520, 102+i*84, color.RGBA{205, 192, 172, 255})
		fill(600, 130+i*46, 1040+(i*71)%120, 144+i*46, color.RGBA{190, 176, 156, 255})
	}
	fill(600, 60, 860, 90, color.RGBA{50, 38, 28, 255})
	app.med().pics[protocol.MediaID(ref.ThumbPath())] = &pic{bmp: ui.NewBitmap(img)}
	id := s.Card.TaskID
	app.S.ApplyEvent(protocol.NewEvent(50, piecesNow.Add(-26*time.Hour).UTC().Format(time.RFC3339), "default", protocol.TaskStream(id), protocol.OriginTask, protocol.KindReport,
		protocol.Report{TaskID: id, State: "progress", Summary: "ok", Media: []protocol.MediaRef{ref}}))
}

// Shots: DUCTER_PIECES_SHOTS=<dir> [DUCTER_PIECES_ONLY=<part of a name>] go test ./internal/views -run PiecesShots
func TestPiecesShots(t *testing.T) {
	dir := os.Getenv("DUCTER_PIECES_SHOTS")
	if dir == "" {
		t.Skip("DUCTER_PIECES_SHOTS=<dir> to write the shots")
	}
	_ = os.MkdirAll(dir, 0o755)
	only := os.Getenv("DUCTER_PIECES_ONLY")
	for _, l := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, dark := range []bool{false, true} {
			for _, w := range []int{1000, 1400} {
				for _, screen := range []string{"small", "first", "day4", "change", "fail", "stopped", "ask", "end"} {
					look := "light"
					if dark {
						look = "dark"
					}
					name := fmt.Sprintf("%s-%s-%d-%s", l, look, w, screen)
					if !strings.Contains(name, only) {
						continue
					}
					_, tt, _, _ := pieceUp(t, l, screen, w, 900, true, func(_ *App, tt *ui.Tester, _ *pieceScreen) { tt.SetDark(dark) })
					goingShot(t, tt, filepath.Join(dir, name+".png"), nil)
				}
			}
		}
	}
}

// pieceMany is a list of n things with long names in either language.
func pieceMany(l i18n.Lang, n int) func(*App, *ui.Tester, *pieceScreen) {
	return func(app *App, _ *ui.Tester, s *pieceScreen) {
		base := append([]protocol.TaskListItem{}, s.List.Items...)
		long := []string{"把旧版里所有带附件的笔记连同它们的历史版本一起搬过来，一条都不能少", "同步出错时说清楚是哪一条、为什么、现在能做什么"}
		if l == i18n.EN {
			long = []string{"Bring over every old note that has attachments, together with all of its earlier versions, with nothing missing", "When syncing fails, say which note it was, why, and what can be done about it"}
		}
		s.List.Items = nil
		for i := 0; i < n; i++ {
			it := base[i%len(base)]
			it.ID = fmt.Sprintf("m%d", i)
			switch {
			case i < 3:
				it.At, it.State, it.Proof, it.ClosedAt = "now", "doing", nil, ""
				if i < 2 {
					it.Name, it.Note = long[i], long[1-i]
				}
			case i < 38:
				it.At, it.State, it.Proof, it.ClosedAt, it.Note, it.Checking = "next", "open", nil, "", "", false
				it.After = []string{long[0]}
			default:
				it.At, it.State, it.ClosedAt = "done", "closed", "2026-12-26T05:00:00.000Z"
				it.Proof = &protocol.TaskListProof{Kind: "merged", PR: "https://github.com/example/moss/pull/12"}
			}
			s.List.Items = append(s.List.Items, it)
		}
		s.List.Done, s.List.Left = n-38, 38
		s.Card.List = &protocol.TaskListLine{Done: n - 38, Left: 38, Now: []string{long[0], long[1]}, Rest: "working"}
		app.S.Task(s.Card.TaskID).Card = &s.Card
	}
}

func dayPiece(it, want string) string { return "piece:" + mossID + ":" + it + want }

// The states the fixture doesn't have. DUCTER_PIECES_SHOTS=<dir> go test ./internal/views -run PiecesEdgeShots
func TestPiecesEdgeShots(t *testing.T) {
	dir := os.Getenv("DUCTER_PIECES_SHOTS")
	if dir == "" {
		t.Skip("DUCTER_PIECES_SHOTS=<dir> to write the shots")
	}
	_ = os.MkdirAll(dir, 0o755)
	only := os.Getenv("DUCTER_PIECES_ONLY")
	type scene struct {
		name, screen string
		w            int
		set          func(*App, *ui.Tester, *pieceScreen)
		then         func(*App, *ui.Tester, pieceScreen)
	}
	repo := func(app *App, _ *ui.Tester, s *pieceScreen) {
		s.Card.Place = protocol.Place{Kind: "repo", Device: "local", RepoPath: "/Users/me/moss-notes", Branch: "ducter/native", BaseBranch: "main"}
		app.S.Task(s.Card.TaskID).Card = &s.Card
	}
	open := func(ids ...string) func(*App, *ui.Tester, pieceScreen) {
		return func(app *App, _ *ui.Tester, _ pieceScreen) {
			for _, id := range ids {
				app.open[dayPiece(id, "")] = true
			}
		}
	}
	for _, l := range []i18n.Lang{i18n.ZH, i18n.EN} {
		scenes := []scene{
			{name: "picture", screen: "day4", w: 1400, set: piecePic},
			{name: "opened", screen: "day4", w: 1400, then: open("p11", "p12")},
			{name: "opened_done", screen: "end", w: 1400, then: open("p11", "p12")},
			{name: "unsure_open", screen: "fail", w: 1400, then: open("p17", "p18", "p19", "p16")},
			{name: "pages", screen: "day4", w: 1400, set: repo},
			{name: "pages_changes", screen: "day4", w: 1400, set: repo, then: func(app *App, _ *ui.Tester, s pieceScreen) { app.benchShow(app.S.Task(mossID), "changes") }},
			{name: "narrow_open", screen: "day4", w: 1000, then: func(app *App, _ *ui.Tester, s pieceScreen) { app.benchShow(app.S.Task(mossID), "list") }},
			{name: "narrow_1280", screen: "day4", w: 1280},
			{name: "wide_1700", screen: "day4", w: 1700},
			{name: "many", screen: "day4", w: 1400, set: pieceMany(l, 60)},
			{name: "many_narrow", screen: "day4", w: 1000, set: pieceMany(l, 60)},
			{name: "folds", screen: "day4", w: 1400, then: func(app *App, _ *ui.Tester, _ pieceScreen) { app.open["pieces:"+mossID+":next"] = true }},
			{name: "offline", screen: "day4", w: 1400, then: func(app *App, _ *ui.Tester, _ pieceScreen) { app.Status = client.Connecting }},
			{name: "offline_never", screen: "day4", w: 1400, then: func(app *App, _ *ui.Tester, _ pieceScreen) {
				app.S.Task(mossID).List = nil
				app.Status = client.Connecting
			}},
			{name: "held", screen: "day4", w: 1400, then: func(app *App, _ *ui.Tester, s pieceScreen) { app.S.Task(mossID).List.Rest = "held" }},
			{name: "shut", screen: "day4", w: 1400, then: func(app *App, _ *ui.Tester, s pieceScreen) { app.benchHide(app.S.Task(mossID)) }},
			{name: "alltasks", screen: "day4", w: 1400, then: func(app *App, _ *ui.Tester, s pieceScreen) { app.Route = RouteOnHand }},
			{name: "alltasks_ask", screen: "ask", w: 1400, then: func(app *App, _ *ui.Tester, s pieceScreen) { app.Route = RouteOnHand }},
		}
		for _, dark := range []bool{false, true} {
			for _, sc := range scenes {
				look := "light"
				if dark {
					look = "dark"
				}
				name := fmt.Sprintf("edge-%s-%s-%s", l, look, sc.name)
				if !strings.Contains(name, only) {
					continue
				}
				app, tt, _, s := pieceUp(t, l, sc.screen, sc.w, 900, true, func(app *App, tt *ui.Tester, s *pieceScreen) {
					tt.SetDark(dark)
					if sc.set != nil {
						sc.set(app, tt, s)
					}
				})
				if sc.then != nil {
					sc.then(app, tt, s)
				}
				tt.Frame()
				tt.Advance(time.Second)
				tt.Frame()
				goingShot(t, tt, filepath.Join(dir, name+".png"), nil)
			}
		}
	}
}
