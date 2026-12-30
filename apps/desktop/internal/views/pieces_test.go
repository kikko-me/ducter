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
	"侧边栏别分栏了，都放在一个列表里。": "No columns in the sidebar. One list.", "另一个 AI 正在检查": "Another AI is checking it", "先停着": "Leave it for now",
	"先导文字，图片单独补": "Two ways failed; now the text first, pictures after", "分页不切断图片": "Page breaks never cut a picture", "到点会响": "It rings on time",
	"十万字的一篇打字不卡": "Typing stays smooth in a note of 100,000 words", "十万条笔记半秒内出结果": "Results within half a second over 100,000 notes",
	"在做拖动排序": "On sorting by dragging", "在新编辑器里用拼音打一整篇试": "Typing a whole page in the new editor", "在让十万条笔记也不卡": "Making it smooth with 100,000 notes", "十万条笔记时还有点卡": "Still a little slow with 100,000 notes", "拖动排序还没有": "No sorting by dragging yet",
	"就照这个做": "Yes, like this", "把苔藓笔记的桌面版整个用原生界面重写一遍，不要网页壳子了。": "Rewrite the Moss Notes desktop app with a native interface, no more web shell.",
	"接着做": "Go on", "改成一个列表，要重做": "Becomes one list, so it’s done again", "放手就进到笔记里": "Let go and it’s in the note", "文件夹在上，标签在下，都在一个列表里": "Folders above, tags below, all in one list",
	"断网和恢复都看得见": "It shows when the network drops and comes back", "旧版工具栏上的都有": "Everything the old toolbar had", "旧版本能自己升上来": "Old versions update themselves",
	"旧版的快捷键都能用": "Every old shortcut works", "旧版的每一项都能改": "Every old setting can be changed", "旧版的笔记都在": "Every old note is there", "有颜色，能复制": "Coloured, and can be copied",
	"每个窗口都跟着系统变": "Every window follows the system", "没有密码打不开": "It won’t open without the password", "用拼音打一整篇不丢字": "A whole page in pinyin with nothing lost",
	"能加行加列": "Rows and columns can be added", "能导出成 PDF 和网页": "Exports as PDF and as a web page", "能拖动排序": "They can be sorted by dragging", "能看能恢复": "Old versions can be read and restored",
	"能读选中的一段": "It reads the part selected", "贴进来的图片能看能放大": "Pasted pictures show and zoom",
	"「苔藓笔记换成原生界面」停住了：叫了它几次，也换过新的会话，都没有动。\n\n要不要换 Codex 接着做？也可以回一句先不做「搜索」，它就做别的。\n\n卡在「搜索」。做完的 10 样都还在。": "“Moss Notes, native” has stopped: calling it a few times changed nothing, and neither did a new session.\n\nLet Codex carry on with it? Or answer that “Search” can wait, and it does the rest.\n\nIt is held up at “Search”. What is done so far (10) is safe.",
	"换 Codex 接着做": "Go on with Codex",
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
	// The fixture's "stopped" is the moment after: going again. Standing still comes before it.
	stop := out["stopped"]
	on := stop
	stop.Events, stop.Card.Attention = nil, protocol.Blocked
	line, list := *stop.Card.List, *stop.List
	line.Rest, list.Rest = "stopped", "stopped"
	stop.Card.List, stop.List = &line, &list
	out["stopped"], out["goeson"] = stop, on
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
	case "stopped", "goeson":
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
	app.pieces.look.known = false // the tester drew once before the scene was set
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
				for _, screen := range []string{"small", "first", "begun", "day4", "change", "fail", "stopped", "goeson", "ask", "end"} {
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

// pieceGiven is work reported done, all of it made and nobody but the person to look at it.
func pieceGiven(app *App, _ *ui.Tester, s *pieceScreen) {
	for i := range s.List.Items {
		it := &s.List.Items[i]
		it.Note, it.Checking, it.Unsure, it.Changed, it.After = "", false, false, false, nil
		if it.At != "done" {
			it.At, it.State = "begun", "made"
		}
	}
	all := len(s.List.Items)
	s.List.Rest, s.List.Given, s.List.Alone, s.List.Begun, s.List.Made, s.List.Since = "over", true, true, s.List.Left, &all, nil
	s.Card.Attention, s.Card.Residency = "done", "warm" // its turn ended with that report: nobody is at work
	s.Card.List = &protocol.TaskListLine{Done: s.List.Done, Left: s.List.Left, Made: &all, Begun: s.List.Left, Rest: "over", Given: true}
	pieceEnds(app, s)
}

// piecePart is work reported done with two things on its list that nobody made.
func piecePart(app *App, tt *ui.Tester, s *pieceScreen) {
	pieceGiven(app, tt, s)
	for i := range s.List.Items[:2] {
		s.List.Items[i].At, s.List.Items[i].State = "next", "open"
	}
	made := len(s.List.Items) - 2
	s.List.Made, s.List.Begun = &made, s.List.Begun-2
	s.Card.List.Made, s.Card.List.Begun = &made, s.List.Begun
	s.List.Items[1].Note = "要等新的索引格式定下来"
	said := "除了编辑器工具栏和搜索，二十六样都好了，合在一起跑过一整天。搜索要等新的索引格式定下来。"
	if app.L.Lang == i18n.EN {
		s.List.Items[1].Note = "Needs the new index format first"
		said = "Twenty-six are there and have run together for a day. I left out the editor toolbar and search; search needs the new index format first."
	}
	pieceEndsWith(app, s, said)
}

// pieceTaken is the moment after their one word for all of it.
func pieceTaken(app *App, tt *ui.Tester, s *pieceScreen) {
	pieceGiven(app, tt, s)
	for i := range s.List.Items {
		if it := &s.List.Items[i]; it.At != "done" {
			it.At, it.State, it.ClosedAt = "done", "closed", piecesNow.UTC().Format(time.RFC3339)
			it.Proof = &protocol.TaskListProof{Kind: "person"}
		}
	}
	all := len(s.List.Items)
	s.List.Given, s.List.Done, s.List.Left, s.List.Begun = false, all, 0, 0
	s.Card.List = &protocol.TaskListLine{Done: all, Made: &all, Rest: "over"}
	app.S.Task(s.Card.TaskID).Card = &s.Card
}

// All of it handed over: one place asks, once, and no row does; one tap says it for all of them.
func TestPiecesGiven(t *testing.T) {
	_, tt, sent, _ := pieceUp(t, i18n.ZH, "day4", 1400, 900, true, pieceGiven)
	for _, want := range []string{"都做好了，等你看", "都没问题", "做好的"} {
		if !hasText(tt, want) {
			t.Errorf("delivered work doesn't say %q", want)
		}
	}
	for _, not := range []string{"开了头的", "等另一个 AI 检查", "剩 18"} {
		if hasText(tt, not) {
			t.Errorf("delivered work says %q", not)
		}
	}
	for range 2 { // tapped again while it is noted: one word
		_ = tt.Click("都没问题")
		tt.Frame()
	}
	if got := listActs(*sent); len(got) != 1 || got[0].Op != "good" || got[0].ID != "" {
		t.Errorf("sent %+v", got)
	}
}

// Some of it nobody made: no tick and no "all good", one button for exactly those, and they stand under their own heading.
func TestPiecesPart(t *testing.T) {
	_, tt, sent, _ := pieceUp(t, i18n.ZH, "day4", 1400, 900, true, piecePart)
	for _, want := range []string{"做好 26 样，有 2 样没做", "把剩下的做了", "没做的", "做好的", "要等新的索引格式定下来"} {
		if !hasText(tt, want) {
			t.Errorf("work with two things not done doesn't say %q", want)
		}
	}
	for _, not := range []string{"都没问题", "接下来", "还剩 2 样", "都做好了，等你看"} {
		if hasText(tt, not) {
			t.Errorf("work with two things not done says %q", not)
		}
	}
	_ = tt.Click("把剩下的做了")
	tt.Frame()
	if got := listActs(*sent); len(got) != 1 || got[0].Op != "rest" || got[0].ID != "" {
		t.Errorf("sent %+v", got)
	}
}

// pieceEnds ends the turn on the talk of a scene: the last thing said is that all of it is there.
func pieceEnds(app *App, s *pieceScreen) {
	said := "二十八样都好了，合在一起跑过一整天。打开用 0.4 秒，旧笔记全都能打开。"
	if app.L.Lang == i18n.EN {
		said = "All twenty-eight are there and have run together for a day. It opens in 0.4 s, and every old note opens."
	}
	pieceEndsWith(app, s, said)
}

func pieceEndsWith(app *App, s *pieceScreen, said string) {
	now, id := piecesNow.UTC().Format(time.RFC3339), s.Card.TaskID
	task := app.S.Task(id)
	task.Events = nil
	for i, x := range [][2]string{{"user", pieceTalk(app.L.Lang, "end")[0][1]}, {"assistant", said}} {
		from := ""
		if x[0] == "user" {
			from = "user"
		}
		app.S.ApplyEvent(protocol.NewEvent(int64(200+i), now, "default", protocol.TaskStream(id), protocol.OriginTask, protocol.KindTaskEvent, protocol.TaskEvent{TaskID: id, Role: x[0], From: from, Text: x[1]}))
	}
	app.S.ApplyEvent(protocol.NewEvent(210, now, "default", protocol.TaskStream(id), protocol.OriginTask, protocol.KindTaskState, protocol.TaskState{TaskID: id, Attention: "done", Residency: "warm"}))
	task.Card = &s.Card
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
			{name: "given", screen: "day4", w: 1400, set: pieceGiven},
			{name: "given_1150", screen: "day4", w: 1150, set: pieceGiven},
			{name: "given_1000", screen: "day4", w: 1000, set: pieceGiven},
			{name: "part", screen: "day4", w: 1400, set: piecePart},
			{name: "part_1150", screen: "day4", w: 1150, set: piecePart},
			{name: "part_1000", screen: "day4", w: 1000, set: piecePart},
			{name: "taken", screen: "day4", w: 1400, set: pieceTaken},
			{name: "taken_1000", screen: "day4", w: 1000, set: pieceTaken},
			{name: "way", screen: "day4", w: 1400},
			{name: "way_1150", screen: "day4", w: 1150},
			{name: "way_1000", screen: "day4", w: 1000},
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

func listAsks(sent []any) (n int) {
	for _, f := range sent {
		if r, ok := f.(protocol.TaskListReq); ok && r.TaskID == mossID {
			n++
		}
	}
	return
}

func listActs(sent []any) (out []protocol.TaskListActReq) {
	for _, f := range sent {
		if r, ok := f.(protocol.TaskListActReq); ok {
			out = append(out, r)
		}
	}
	return
}

func textRect(t *testing.T, tt *ui.Tester, s string) ui.Rect {
	t.Helper()
	r, ok := tt.Find(s)
	if !ok {
		t.Fatalf("no %q in %q", s, tt.Texts())
	}
	return r
}

// The list is asked for once a socket, only where the card says there is one, and again after a reconnect.
func TestPiecesAsked(t *testing.T) {
	app, tt, sent, s := pieceUp(t, i18n.ZH, "day4", 1400, 900, true)
	tt.Frame()
	if n := listAsks(*sent); n != 1 {
		t.Fatalf("asked %d times", n)
	}
	app.Receive(protocol.ServerFrame{T: "welcome", Persona: "default", PersonaName: "Ducter"})
	app.Welcomed()
	tt.Frame()
	if n := listAsks(*sent); n != 2 {
		t.Errorf("asked %d times after a reconnect, want 2", n)
	}
	if !hasText(tt, "正在做") {
		t.Error("the list went while it is asked again")
	}
	// None in the answer: the task has none, whatever its card said a moment ago.
	app.Receive(protocol.ServerFrame{T: "task_list", TaskID: s.Card.TaskID})
	tt.Frame()
	tt.Frame()
	if hasText(tt, "做好 11 样，还剩 17 样") || app.hasList(app.S.Task(mossID)) {
		t.Error("a task with no list still shows one")
	}

	_, tt, sent, _ = pieceUp(t, i18n.ZH, "small", 1400, 900, true)
	tt.Frame()
	for _, f := range *sent {
		if _, ok := f.(protocol.TaskListReq); ok {
			t.Fatal("a task without a list asks for one (an older home doesn't know the frame)")
		}
	}
}

// Beside the talk from 1280, never moving it; a line that opens it where there is no room.
func TestPiecesGeometry(t *testing.T) {
	for _, l := range []i18n.Lang{i18n.ZH, i18n.EN} {
		see := i18n.New(l).T("pieces.show")
		for _, w := range []int{1000, 1279, 1280, 1400, 1700} {
			for _, set := range []func(*App, *ui.Tester, *pieceScreen){nil, pieceMany(l, 60)} {
				sets := []func(*App, *ui.Tester, *pieceScreen){}
				if set != nil {
					sets = append(sets, set)
				}
				app, tt, _, _ := pieceUp(t, l, "day4", w, 900, true, sets...)
				task := app.S.Task(mossID)
				rail, bench, bw := app.taskPanes(float32(w), task)
				if !rail || bench != (w >= 1280) {
					t.Fatalf("at %d: sidebar %v, list %v", w, rail, bench)
				}
				if hasText(tt, see) == bench {
					t.Errorf("at %d: the way to the list shows %v while the list stands %v", w, hasText(tt, see), bench)
				}
				talk := float32(w) - app.sideW(float32(w))
				if bench {
					talk -= bw
					if bw < benchMin || talk < sbTaskMin {
						t.Errorf("at %d: the list %v, the talk %v", w, bw, talk)
					}
					// Every word of the list stays inside its column.
					for _, name := range task.List.Items[:4] {
						if r, ok := tt.Find(name.Name); ok && r.X+r.W > float32(w)-24+0.5 {
							t.Errorf("at %d: %q runs to %v", w, name.Name, r.X+r.W)
						}
					}
				} else if r := textRect(t, tt, see); r.X+r.W > float32(w)-24 {
					t.Errorf("at %d: %q runs to %v", w, see, r.X+r.W)
				}
			}
		}
	}
}

// One place: the list and the changes are pages of it, and going between them moves nothing else.
func TestPiecesShareTheirPlace(t *testing.T) {
	repo := func(app *App, _ *ui.Tester, s *pieceScreen) {
		s.Card.Place = protocol.Place{Kind: "repo", Device: "local", RepoPath: "/Users/me/moss-notes", Branch: "ducter/native", BaseBranch: "main"}
		app.S.Task(s.Card.TaskID).Card = &s.Card
	}
	app, tt, _, _ := pieceUp(t, i18n.ZH, "day4", 1400, 900, true, repo)
	task := app.S.Task(mossID)
	_, _, before := app.taskPanes(1400, task)
	if err := tt.Click("改动"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if app.bench.tab != "changes" || !hasText(tt, "看清单") {
		t.Fatalf("at %q, and no way back on the line", app.bench.tab)
	}
	if rail, on, bw := app.taskPanes(1400, task); !rail || !on || bw != before {
		t.Errorf("going to the changes moved the panes: %v %v %v, was %v", rail, on, bw, before)
	}
	if err := tt.Click("看清单"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if !app.listShown(task) {
		t.Fatal("the line doesn't open the list")
	}
	// Put away, it stays away on this Mac: the next opening too, until they open it again.
	if err := tt.Click("收起"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if app.benchShown(task) {
		t.Fatal("收起 leaves it")
	}
	app.Route = RouteConversation
	tt.Frame()
	app.OpenTask(mossID)
	tt.Frame()
	if app.benchShown(task) {
		t.Fatal("it came back by itself after they put it away")
	}
	if err := tt.Click("看清单"); err != nil {
		t.Fatal(err)
	}
	app.Route = RouteConversation
	tt.Frame()
	app.OpenTask(mossID)
	tt.Frame()
	if !app.listShown(task) {
		t.Error("opened again, it isn't beside the talk the next time")
	}
}

// Where there is no room: the line opens it from the keyboard, Escape puts it away before it can
// mean "stop" to the task, and the focus goes back to the line.
func TestPiecesKeyboard(t *testing.T) {
	app, tt, _, _ := pieceUp(t, i18n.ZH, "day4", 1000, 900, true)
	line := i18n.New(i18n.ZH).T("pieces.show")
	at := func(want string) bool {
		for _, n := range tt.AccessAll() {
			if n.Focused && strings.Contains(n.Name, want) {
				return true
			}
		}
		return false
	}
	reach := func(want string) bool {
		for i := 0; i < 80; i++ {
			tt.Key(0, ui.KeyTab)
			tt.Frame()
			if at(want) {
				return true
			}
		}
		return false
	}
	if !reach(line) {
		t.Fatalf("Tab never reaches the line")
	}
	tt.Key(0, ui.KeyEnter)
	tt.Frame()
	tt.Frame()
	if !app.listShown(app.S.Task(mossID)) {
		t.Fatal("Enter on the line doesn't open the list")
	}
	if !reach("搜索") {
		t.Fatal("Tab never reaches a thing on the list")
	}
	tt.Key(0, ui.KeyEnter)
	tt.Frame()
	if !hasText(tt, "十万条笔记半秒内出结果") {
		t.Error("Enter on a thing doesn't open it")
	}
	tt.Key(0, ui.KeyEscape)
	tt.Frame()
	tt.Frame()
	if app.benchShown(app.S.Task(mossID)) || app.escTask != "" {
		t.Errorf("Escape: the list shown %v, the task's stop armed for %q", app.benchShown(app.S.Task(mossID)), app.escTask)
	}
	if !at(line) {
		t.Error("the focus didn’t go back to the line")
	}
}

// The row's fixed budget: one line, what is left at its end, no second line for it.
func TestPiecesRow(t *testing.T) {
	app, _, _ := pieceApp(t, i18n.ZH, "day4", false)
	task := app.S.Task(mossID)
	title, _, right, second, _ := app.sbRowWords(sbItem{task: task})
	if title == "" || right != "剩 17" || second != "" {
		t.Errorf("the row says %q %q %q", title, right, second)
	}
	if n := len(app.rowSays(task, rowCtx{room: roomBoard}).facts); n > rowFacts {
		t.Errorf("%d facts on All tasks", n)
	}
	app, _, _ = pieceApp(t, i18n.ZH, "end", false)
	if _, _, right, _, _ = app.sbRowWords(sbItem{task: app.S.Task(mossID)}); strings.Contains(right, "剩") {
		t.Errorf("nothing is left, and the row says %q", right)
	}
}

// What a person can say about a thing, and about the list.
func TestPiecesActs(t *testing.T) {
	app, tt, sent, s := pieceUp(t, i18n.ZH, "fail", 1400, 900, true)
	var unsure protocol.TaskListItem
	for _, it := range s.List.Items {
		if it.Unsure {
			unsure = it
		}
	}
	app.open["piece:"+mossID+":"+unsure.ID] = true
	tt.Frame()
	for range 2 { // a second tap while it is noted sends nothing
		_ = tt.Click("没问题")
		tt.Frame()
	}
	if got := listActs(*sent); len(got) != 1 || got[0].Op != "good" || got[0].ID != unsure.ID {
		t.Fatalf("sent %+v", got)
	}
	if !hasText(tt, "正在记下…") {
		t.Error("the tap shows nothing")
	}
	app.Receive(protocol.ServerFrame{T: "task_list", TaskID: mossID, List: s.List})
	tt.Frame()
	if hasText(tt, "正在记下…") {
		t.Error("the list came and the tap still waits")
	}

	app, tt, sent, s = pieceUp(t, i18n.ZH, "first", 1400, 900, true)
	if err := tt.Click("不要清单"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	tt.Frame()
	if got := listActs(*sent); len(got) != 1 || got[0].Op != "off" {
		t.Fatalf("sent %+v", got)
	}
	if hasText(tt, "做好 3 样，还剩 25 样") || app.benchShown(app.S.Task(mossID)) {
		t.Error("the list stays after they put it away")
	}
	if err := tt.Click(app.L.T("undo.action")); err != nil {
		t.Fatal(err)
	}
	app.Receive(protocol.ServerFrame{T: "task_list", TaskID: mossID, List: s.List})
	tt.Frame()
	tt.Frame()
	if got := listActs(*sent); len(got) != 2 || got[1].Op != "on" || !hasText(tt, "做好 3 样，还剩 25 样") {
		t.Errorf("undo sent %+v and brought nothing back", got)
	}
}

// The list comes while the page is open: the talk's newest words stay where they are, nothing opens.
func TestPiecesArrive(t *testing.T) {
	for _, still := range []bool{true, false} {
		app, tt, _, s := pieceUp(t, i18n.ZH, "day4", 1400, 900, still, func(app *App, _ *ui.Tester, s *pieceScreen) {
			c := s.Card
			c.List = nil
			app.S.Task(mossID).Card = &c
			s.Card.List = nil
			for i := 0; i < 40; i++ { // a talk longer than the page
				app.S.ApplyEvent(protocol.NewEvent(int64(200+i), piecesNow.Add(-time.Minute).UTC().Format(time.RFC3339), "default", protocol.TaskStream(mossID), protocol.OriginTask, protocol.KindTaskEvent,
					protocol.TaskEvent{TaskID: mossID, Role: "assistant", Text: fmt.Sprintf("第 %d 句", i)}))
			}
		})
		last := textRect(t, tt, "第 39 句")
		card := piecesScreens(t, i18n.ZH)["day4"].Card
		app.S.Task(mossID).Card = &card
		tt.Frame()
		app.Receive(protocol.ServerFrame{T: "task_list", TaskID: mossID, List: s.List})
		for i := 0; i < 30; i++ {
			tt.Frame()
			if r := textRect(t, tt, "第 39 句"); max(r.X-last.X, last.X-r.X, r.Y-last.Y, last.Y-r.Y, r.W-last.W, last.W-r.W) > 0.1 {
				t.Fatalf("still %v: the newest words moved from %v to %v", still, last, r)
			}
			tt.Advance(16 * time.Millisecond)
		}
		if app.benchShown(app.S.Task(mossID)) || !hasText(tt, "看清单") {
			t.Error("the list opened by itself over what they were reading")
		}
	}
}

// A task without a list has no line, no page and nothing about it anywhere.
func TestPiecesNone(t *testing.T) {
	app, tt, _, s := pieceUp(t, i18n.ZH, "small", 1400, 900, true)
	task := app.S.Task(s.Card.TaskID)
	if app.hasList(task) || contains(app.benchTabs(task), "list") || app.benchShown(task) {
		t.Error("a small task has a list")
	}
	for _, x := range tt.Texts() {
		if strings.Contains(x, "清单") {
			t.Errorf("a small task says %q", x)
		}
	}
	for _, w := range []float32{1000, 1280, 1400, 1700} {
		r, b, bw := app.taskPanes(w, task)
		r2, b2 := app.sidePanes(w, false)
		if r != r2 || b != b2 || bw != app.benchW(w) {
			t.Errorf("at %v a small task's panes changed", w)
		}
	}
}

// pieceDone closes the first thing under way.
func pieceDone(s pieceScreen) *protocol.TaskListView {
	v := *s.List
	it := v.Items[1]
	it.At, it.State, it.Note, it.Checking, it.ClosedAt = "done", "closed", "", false, piecesNow.UTC().Format(time.RFC3339)
	it.Proof = &protocol.TaskListProof{Kind: "check", Who: "Codex"}
	var out []protocol.TaskListItem
	put := false
	for i, x := range v.Items {
		if i == 1 {
			continue
		}
		if x.At == "done" && !put {
			out, put = append(out, it), true
		}
		out = append(out, x)
	}
	v.Items = out
	made := *v.Made + 1
	v.Done, v.Left, v.Made, v.Begun = v.Done+1, v.Left-1, &made, v.Begun-1
	return &v
}

// A thing done fills its place in the bar from the left, once; with less motion it is just done.
func TestPiecesDoneMoves(t *testing.T) {
	for _, still := range []bool{true, false} {
		app, tt, _, s := pieceUp(t, i18n.ZH, "day4", 1400, 900, still)
		app.Receive(protocol.ServerFrame{T: "task_list", TaskID: mossID, List: pieceDone(s)})
		tt.Frame()
		first := tt.Image()
		at := textRect(t, tt, "做好 12 样，还剩 16 样")
		moved := 0
		for i := 0; i < 60; i++ {
			tt.Advance(16 * time.Millisecond)
			tt.Frame()
			if r := textRect(t, tt, "做好 12 样，还剩 16 样"); r != at {
				t.Fatal("the line moves")
			}
			next := tt.Image()
			// the bar only: under the words, the talk's width
			for x := int(at.X*2) - 80; x < int(at.X*2)+1160; x++ {
				if first.At(x, 216) != next.At(x, 216) {
					moved++
					break
				}
			}
			first = next
		}
		if still && moved > 0 || !still && moved == 0 {
			t.Errorf("still %v: the bar changed in %d frames", still, moved)
		}
	}
}

// The motions as frames: DUCTER_PIECES_SHOTS=<dir> go test ./internal/views -run PiecesMotionShots
func TestPiecesMotionShots(t *testing.T) {
	dir := os.Getenv("DUCTER_PIECES_SHOTS")
	if dir == "" {
		t.Skip("DUCTER_PIECES_SHOTS=<dir> to write the shots")
	}
	_ = os.MkdirAll(dir, 0o755)
	frames := func(tt *ui.Tester, name string, r ui.Rect) {
		for i, ms := range []int{0, 60, 60, 80, 100, 160, 300} {
			tt.Advance(time.Duration(ms) * time.Millisecond)
			tt.Frame()
			goingShot(t, tt, filepath.Join(dir, fmt.Sprintf("motion-%s-%d.png", name, i)), &r)
		}
	}
	app, tt, _, s := pieceUp(t, i18n.ZH, "day4", 1400, 900, false)
	app.Receive(protocol.ServerFrame{T: "task_list", TaskID: mossID, List: pieceDone(s)})
	frames(tt, "done", ui.Rect{X: 288, Y: 60, W: 1112, H: 840})
	app, tt, _, s = pieceUp(t, i18n.ZH, "day4", 1400, 900, false, func(app *App, _ *ui.Tester, s *pieceScreen) {
		c := s.Card
		c.List = nil
		app.S.Task(mossID).Card = &c
		s.Card.List = nil
	})
	card := piecesScreens(t, i18n.ZH)["day4"].Card
	app.S.Task(mossID).Card = &card
	tt.Frame()
	app.Receive(protocol.ServerFrame{T: "task_list", TaskID: mossID, List: s.List})
	frames(tt, "arrive", ui.Rect{X: 288, Y: 0, W: 1112, H: 460})
	_ = tt.Click("看清单")
	frames(tt, "open", ui.Rect{X: 0, Y: 0, W: 1400, H: 460})
}

// A tick taken back is said in the talk, with what grew when one line did both; a begun thing that
// rests stands under its own heading, which it doesn't repeat.
func TestPiecesBack(t *testing.T) {
	app, tt, _, s := pieceUp(t, i18n.ZH, "day4", 1400, 900, true, func(app *App, _ *ui.Tester, s *pieceScreen) {
		for i, body := range []map[string]any{{"taskId": mossID, "back": []string{"侧栏"}}, {"taskId": mossID, "grew": []string{"字数统计"}, "back": []string{"设置"}}} {
			app.S.ApplyEvent(protocol.NewEvent(int64(300+i), piecesNow.UTC().Format(time.RFC3339), "default", protocol.TaskStream(mossID), protocol.OriginTask, protocol.KindPieces, body))
		}
		for i := range s.List.Items {
			if s.List.Items[i].At == "next" {
				s.List.Items[i].At, s.List.Items[i].State, s.List.Items[i].Note = "begun", "doing", ""
				break
			}
		}
	})
	_, _ = app, s
	for _, want := range []string{"还有问题，放回去接着做：侧栏", "清单加了 1 样：字数统计", "还有问题，放回去接着做：设置", "开了头的"} {
		if !hasText(tt, want) {
			t.Errorf("nothing says %q", want)
		}
	}
	if dir := os.Getenv("DUCTER_PIECES_SHOTS"); dir != "" {
		goingShot(t, tt, filepath.Join(dir, "edge-zh-light-back.png"), nil)
	}
}

// What is finished leads, checked or not. What moved since they last looked is one quiet line, only
// when something did. Their own change is said in the talk. A tap is waited on until it is answered.
func TestPiecesSays(t *testing.T) {
	_, tt, _, _ := pieceUp(t, i18n.ZH, "begun", 1400, 900, true)
	for _, want := range []string{"做好 1 样，还剩 11 样", "你上次看过以后，做好了 1 样，又开工了 2 样", "剩 11"} {
		if !hasText(tt, want) {
			t.Errorf("begun: nothing says %q in %q", want, tt.Texts())
		}
	}
	_, tt, _, _ = pieceUp(t, i18n.EN, "day4", 1400, 900, true)
	if !hasText(tt, "3 finished and 2 begun since you last looked") {
		t.Errorf("day4: %q", tt.Texts())
	}
	app, tt, sent, s := pieceUp(t, i18n.ZH, "fail", 1400, 900, true, func(app *App, _ *ui.Tester, _ *pieceScreen) {
		app.S.ApplyEvent(protocol.NewEvent(300, piecesNow.UTC().Format(time.RFC3339), "default", protocol.TaskStream(mossID), protocol.OriginTask, protocol.KindPieces, map[string]any{"taskId": mossID, "theirs": []string{"侧边栏"}}))
	})
	for _, x := range tt.Texts() {
		if strings.HasPrefix(x, "你上次看过") {
			t.Errorf("nothing moved, and it says %q", x)
		}
	}
	if !hasText(tt, "你说的改动记到了：侧边栏") {
		t.Error("their change isn't said")
	}
	task := app.S.Task(mossID)
	id := s.List.Items[0].ID
	app.listAct(task, "good", id)
	if n := len(listActs(*sent)); n != 1 || !app.listBusy(task, "good", id) {
		t.Fatalf("sent %d, busy %v", n, app.listBusy(task, "good", id))
	}
	f, err := protocol.DecodeServerFrame([]byte(`{"t":"task_list_done","taskId":"` + mossID + `","op":"good","id":"` + id + `","ok":false}`))
	if err != nil {
		t.Fatal(err)
	}
	app.Receive(f)
	if tt.Frame(); app.listBusy(task, "good", id) {
		t.Error("answered, and still waited on")
	}
}
