package views

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// agreedOn puts the page into a screen's list, in one of its states.
func agreedOn(l i18n.Lang, state string) func(*App, *ui.Tester, *pieceScreen) {
	return func(app *App, _ *ui.Tester, s *pieceScreen) {
		w := func(z, e string) string {
			if l == i18n.EN {
				return e
			}
			return z
		}
		line := func(i int, text string) protocol.AgreedLine {
			return protocol.AgreedLine{ID: fmt.Sprintf("w%d:0", i), Text: text, Seq: int64(100 + i), At: "2026-12-25T01:12:00.000Z"}
		}
		p := &protocol.AgreedPage{Lines: []protocol.AgreedLine{
			line(0, w("整个换成原生界面，不留网页壳子。", "Rebuild all of it natively. No web shell left.")),
			line(1, w("一眼看上去还得是苔藓笔记。", "At a glance it still has to be Moss Notes.")),
			line(2, w("打开比旧版快，慢了就不合进来。", "It opens faster than the old one, or it doesn’t go in.")),
			line(3, w("标签颜色先不搬。", "Leave the tag colours for later.")),
		}}
		readers := func(at, read int) {
			p.Changed, p.Readers = true, &struct {
				At   int `json:"at"`
				Read int `json:"read"`
			}{at, read}
		}
		switch state {
		case "empty":
			p.Lines = nil
		case "one":
			p.Lines = p.Lines[:1]
		case "forty":
			for i := 4; i < 40; i++ {
				p.Lines = append(p.Lines, line(i, w(fmt.Sprintf("第 %d 条：离线也要能写，连上再合到一起，两边都改过的不能丢。", i+1), fmt.Sprintf("No. %d: writing works offline and comes together later; nothing changed on both sides is lost.", i+1))))
			}
		case "both":
			was := []protocol.AgreedWas{{Text: p.Lines[2].Text, Seq: 102, At: p.Lines[2].At}}
			a, b := line(8, w("打开跟旧版一样快就行。", "As fast as the old one is enough.")), line(9, w("打开要比旧版快一倍。", "It opens twice as fast as the old one."))
			a.Was, a.Both, b.Was, b.Both = was, "w2:0", was, "w2:0"
			p.Lines = []protocol.AgreedLine{p.Lines[0], p.Lines[1], a, b, p.Lines[3]}
			readers(2, 1)
		case "maybe":
			p.Lines = append(p.Lines, line(8, w("旧标签的颜色我挺喜欢的，能留就留。", "I rather like the old tag colours. Keep them if you can.")))
			for i := len(p.Lines) - 2; i < len(p.Lines); i++ {
				p.Lines[i].Both, p.Lines[i].Unsure = "w3:0", true
			}
		case "said": // what they changed on the page, and said about one thing, in the talk
			say := func(seq int64, text, raw string) {
				app.S.ApplyEvent(protocol.NewEvent(seq, piecesNow.Add(-time.Minute).UTC().Format(time.RFC3339), "default", protocol.TaskStream(mossID), protocol.OriginUser, protocol.KindTaskEvent,
					protocol.TaskEvent{TaskID: mossID, Role: "user", From: "user", Text: text, Raw: json.RawMessage(raw)}))
			}
			was, now, thing := p.Lines[2].Text, w("打开要比旧版快一倍。", "It opens twice as fast as the old one."), w("搜索", "Search")
			say(900, "> "+was+"\n\n"+now, fmt.Sprintf(`{"agreed":{"was":%q}}`, was))
			say(901, "> "+p.Lines[3].Text+"\n\n"+w("这条去掉。", "Take this one off."), fmt.Sprintf(`{"agreed":{"was":%q,"off":true}}`, p.Lines[3].Text))
			say(902, "> "+thing+"\n\n"+w("结果的字再大一点。", "Make the results a bit larger."), fmt.Sprintf(`{"thing":%q}`, thing))
			a := line(9, w("结果的字再大一点。", "Make the results a bit larger."))
			a.About = thing
			p.Lines[2].Text = now
			p.Lines[3] = a
		case "read":
			readers(3, 3)
		case "unread":
			p.Unread = 1
		case "ask":
			p.Asks = []protocol.AgreedAsk{{ID: "s1", Text: w("旧版的文件格式不变，两个版本都能打开同一本。", "The file format stays, so both versions open the same notebook."), Over: []string{"w0:0"}}}
		}
		s.List.Agreed, s.List.Decided = p, nil
	}
}

func agreedActs(sent []any) (out []protocol.TaskAgreedReq) {
	for _, x := range sent {
		if f, ok := x.(protocol.TaskAgreedReq); ok {
			out = append(out, f)
		}
	}
	return out
}

// Shots: DUCTER_PIECES_SHOTS=<dir> go test ./internal/views -run AgreedShots
func TestAgreedShots(t *testing.T) {
	dir := os.Getenv("DUCTER_PIECES_SHOTS")
	if dir == "" {
		t.Skip("DUCTER_PIECES_SHOTS=<dir> to write the shots")
	}
	_ = os.MkdirAll(dir, 0o755)
	for _, x := range []struct {
		l     i18n.Lang
		dark  bool
		w     int
		state string
	}{{i18n.ZH, false, 1400, "plain"}, {i18n.EN, true, 1400, "plain"}, {i18n.ZH, false, 1000, "plain"}, {i18n.EN, false, 1000, "both"}, {i18n.ZH, true, 1400, "both"}, {i18n.ZH, false, 1400, "edit"}, {i18n.EN, false, 1000, "edit"}, {i18n.ZH, false, 1400, "forty"}, {i18n.EN, false, 1400, "ask"}, {i18n.ZH, false, 1400, "empty"}, {i18n.EN, false, 1400, "one"}, {i18n.ZH, false, 1400, "read"}, {i18n.ZH, false, 1400, "unread"}, {i18n.EN, false, 1400, "talk"}, {i18n.ZH, false, 1400, "maybe"}, {i18n.EN, true, 1000, "maybe"}, {i18n.EN, false, 1400, "empty"}, {i18n.ZH, false, 1400, "said"}, {i18n.EN, true, 1000, "said"}} {
		app, tt, _, s := pieceUp(t, x.l, "day4", x.w, 900, true, agreedOn(x.l, x.state), func(_ *App, tt *ui.Tester, _ *pieceScreen) { tt.SetDark(x.dark) })
		if x.w < listStandsFrom {
			app.benchShow(app.S.Task(mossID), "list")
			tt.Frame()
			tt.Frame()
		}
		switch x.state {
		case "edit":
			l := s.List.Agreed.Lines[2]
			app.pieces.edit = &agreedEdit{task: mossID, id: l.ID, text: l.Text, focus: true}
		case "talk":
			app.talkTo(app.S.Task(mossID), &s.List.Items[0])
		}
		tt.Frame()
		tt.Frame()
		look := "light"
		if x.dark {
			look = "dark"
		}
		goingShot(t, tt, filepath.Join(dir, fmt.Sprintf("%s-%s-%d-%s.png", x.l, look, x.w, x.state)), nil)
	}
}

// The page stands over the list; a change where it stands goes home as its own words and by the line's id.
func TestAgreedPage(t *testing.T) {
	app, tt, sent, s := pieceUp(t, i18n.ZH, "day4", 1400, 900, true, agreedOn(i18n.ZH, "plain"))
	for _, want := range []string{"说好的", "标签颜色先不搬。", "每个 AI 开工前都先看这一页。你可以直接改。"} {
		if !hasText(tt, want) {
			t.Errorf("no %q", want)
		}
	}
	if hasText(tt, "你定过的") {
		t.Error("the old section is still there")
	}
	// The one doing the work answers, unless the home says that Ducter does.
	if hasPlaceholder(tt, app.L.T("front.place", "Ducter")) {
		t.Error("the box says that Ducter answers, and it doesn't")
	}
	s.List.Front = true
	tt.Frame()
	if !hasPlaceholder(tt, app.L.T("front.place", "Ducter")) {
		t.Error("the box doesn't say that Ducter answers")
	}
	l := s.List.Agreed.Lines[3]
	if err := tt.Click(spoken(app.L, l.Text, app.L.T("agreed.edit"))); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if app.pieces.edit == nil || app.pieces.edit.id != l.ID {
		t.Fatal("a tap on the line opens nothing")
	}
	app.pieces.edit.text = "标签颜色也搬过来。"
	tt.Frame()
	// Another device changes that line meanwhile: what is being typed stays, and says what saving does.
	other := *s.List
	page := *s.List.Agreed
	page.Lines = append(append([]protocol.AgreedLine{}, page.Lines[:3]...), protocol.AgreedLine{ID: "w9:0", Text: "标签颜色明年再说。", Seq: 109, At: l.At, Was: []protocol.AgreedWas{{Text: l.Text, Seq: l.Seq, At: l.At}}})
	other.Agreed = &page
	app.Receive(protocol.ServerFrame{T: "task_list", TaskID: mossID, List: &other})
	tt.Frame()
	if !hasText(tt, app.L.T("agreed.moved")) || app.pieces.edit == nil || app.pieces.edit.text != "标签颜色也搬过来。" {
		t.Fatal("the words being typed went with the line")
	}
	if err := tt.Click(app.L.T("agreed.save")); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if got := agreedActs(*sent); len(got) != 1 || got[0].Op != "edit" || got[0].ID != l.ID || got[0].Text != "标签颜色也搬过来。" || got[0].ClientID == "" {
		t.Fatalf("sent %+v", got)
	}
}

// Of two versions made at once, keeping one takes only the other off; a suggestion is answered by its id.
func TestAgreedKeepAndAsk(t *testing.T) {
	app, tt, sent, s := pieceUp(t, i18n.EN, "day4", 1400, 900, true, agreedOn(i18n.EN, "both"))
	if err := tt.Click(spoken(app.L, app.L.T("agreed.keep"), s.List.Agreed.Lines[3].Text)); err != nil {
		t.Fatal(err)
	}
	if got := agreedActs(*sent); len(got) != 1 || got[0].ID != "w8:0" || got[0].Text != "" {
		t.Fatalf("sent %+v", got)
	}
	app, tt, sent, s = pieceUp(t, i18n.EN, "day4", 1400, 900, true, agreedOn(i18n.EN, "ask"))
	if err := tt.Click(spoken(app.L, app.L.T("agreed.yes"), s.List.Agreed.Asks[0].Text)); err != nil {
		t.Fatal(err)
	}
	if got := agreedActs(*sent); len(got) != 1 || got[0].Op != "yes" || got[0].ID != "s1" {
		t.Fatalf("sent %+v", got)
	}
}

// Talking to a thing's maker: the next words carry the thing, and only they do.
func TestAgreedTalkToMaker(t *testing.T) {
	app, tt, sent, s := pieceUp(t, i18n.EN, "day4", 1400, 900, true, agreedOn(i18n.EN, "plain"))
	it := &s.List.Items[0]
	app.talkTo(app.S.Task(mossID), it)
	tt.Frame()
	if !hasLabel(tt, app.L.T("piece.to", it.Name)) {
		t.Error("nothing over the box says who it is for")
	}
	app.SendToTask(mossID, "Bigger, please")
	app.SendToTask(mossID, "How far is it?")
	var got []string
	for _, x := range *sent {
		if f, ok := x.(protocol.TaskSend); ok {
			got = append(got, f.Piece)
		}
	}
	if len(got) != 2 || got[0] != it.ID || got[1] != "" {
		t.Fatalf("pieces sent: %q", got)
	}
}

// A home that knows no page: the list as it was, and nothing of this.
func TestAgreedOlderHome(t *testing.T) {
	app, tt, _, _ := pieceUp(t, i18n.ZH, "day4", 1400, 900, true)
	if hasText(tt, "说好的") || hasPlaceholder(tt, app.L.T("front.place", "Ducter")) || !hasText(tt, "正在做") {
		t.Error("an older home's list isn't drawn as it was")
	}
}

// What they did on the page stands in the talk as what changed, never as a quote somebody typed; a thing's name is a label.
func TestAgreedSaidInTheTalk(t *testing.T) {
	app, tt, _, s := pieceUp(t, i18n.EN, "day4", 1400, 900, true, agreedOn(i18n.EN, "said"))
	for _, want := range []string{app.L.T("agreed.did.edit"), app.L.T("agreed.did.off"), app.L.T("piece.to", "Search"), app.L.T("agreed.only", "Search"), s.List.Agreed.Lines[2].Text} {
		if !hasText(tt, want) {
			t.Errorf("no %q", want)
		}
	}
	if hasText(tt, "Take this one off.") || hasText(tt, "> Search") {
		t.Error("the marks the makers get are on the screen")
	}
}

// A long page folds what was said first: the newest lines show, and any that wait for the person. Keeping both is one tap.
func TestAgreedLongPageAndKeepBoth(t *testing.T) {
	app, tt, sent, s := pieceUp(t, i18n.EN, "day4", 1400, 900, true, agreedOn(i18n.EN, "forty"), func(_ *App, _ *ui.Tester, s *pieceScreen) {
		ls := s.List.Agreed.Lines
		for _, i := range []int{4, 5} {
			ls[i].Both, ls[i].Unsure = ls[4].ID, true
		}
	})
	ls := s.List.Agreed.Lines
	for i, l := range ls {
		if want := i == 4 || i == 5 || i >= len(ls)-agreedLinesShown; hasText(tt, l.Text) != want {
			t.Errorf("line %d: shown %v", i+1, !want)
		}
	}
	if err := tt.Click(app.L.T("agreed.keep.both")); err != nil {
		t.Fatal(err)
	}
	if got := agreedActs(*sent); len(got) != 1 || got[0].Op != "both" || got[0].ID != ls[4].ID {
		t.Fatalf("sent %+v", got)
	}
}
