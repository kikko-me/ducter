package views

import (
	"fmt"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// D653 (research/244 rules 1 and 8): before and after, on the Mac. Before:
// every report of one fix is its own partner bubble (the measured 13–17 lines).
// After: the start, the one needs-you, the final result, and one living card
// under the message that started the work. Run:
//
//	DUCTER_SHOTS_DIR=$PWD/.shots/living-card go test ./internal/views -run TestSubjectCardShots
func TestSubjectCardShots(t *testing.T) {
	dir := os.Getenv("DUCTER_SHOTS_DIR")
	if dir == "" {
		t.Skip("DUCTER_SHOTS_DIR not set")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, before := range []bool{true, false} {
			app := subjectShotApp(t, lang, before)
			for _, w := range []int{1000, 1400} {
				for _, dark := range []bool{false, true} {
					// The before stage is the wall of lines: a taller window holds all of it.
					h := 900
					if before {
						h = 1200
					}
					tt := ui.NewTesterWith(app.View, w, h, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
					tt.SetScale(2)
					tt.SetDark(dark)
					tt.Frame()
					tt.Frame()
					paper := "light"
					if dark {
						paper = "dark"
					}
					side := "after"
					if before {
						side = "before"
					}
					name := fmt.Sprintf("%s-%s-%s-%d.png", side, langName(lang), paper, w)
					writeSubjectShot(t, filepath.Join(dir, name), tt.Image())
					// A 2x crop of the card itself, for the edges and the rhythm.
					title := "官网下载页的下载按钮"
					if lang == i18n.EN {
						title = "The download button on our site"
					}
					if !before {
						if b, ok := tt.Find(title + ": " + app.L.T("subject.done")); ok {
							cropSubjectCard(t, filepath.Join(dir, fmt.Sprintf("%s-%s-%s-%d-card@2x.png", side, langName(lang), paper, w)), tt.Image(), b, 2)
						}
					}
				}
			}
		}
	}
}

// #329: the reply pebble beside a hovered card, and the card's imprint in
// the composer after a click on it, at 1180, zh and en, light and dark.
//
//	DUCTER_SHOTS_DIR=$PWD/.shots/issue329 go test ./internal/views -run TestSubjectCardReplyShots
func TestSubjectCardReplyShots(t *testing.T) {
	dir := os.Getenv("DUCTER_SHOTS_DIR")
	if dir == "" {
		t.Skip("DUCTER_SHOTS_DIR not set")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, dark := range []bool{false, true} {
			app := subjectShotApp(t, lang, false)
			zh := lang == i18n.ZH
			title, line := "TTL 测试改成假时钟", "CI 的 e2e 没过，在看日志"
			if !zh {
				title, line = "Move the TTL test to a fake clock", "CI's e2e check failed; reading the log"
			}
			now := time.Now().UTC().Format(time.RFC3339)
			app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
				protocol.NewEvent(6, now, "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: protocol.SubjectCard{
					Key: "task:ttl", MsgSeq: 1, Title: title, State: protocol.SubjectFailed, Line: line, TaskID: "ttl", At: now,
				}}),
			}})
			tt := ui.NewTesterWith(app.View, 1180, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
			tt.SetScale(2)
			tt.SetDark(dark)
			tt.Frame()
			tt.Frame()
			paper := map[bool]string{false: "light", true: "dark"}[dark]
			b, ok := tt.Find(title)
			if !ok {
				t.Fatalf("no card %q", title)
			}
			tt.Move(b.X+b.W/2, b.Y+b.H/2)
			tt.Frame()
			tt.Frame()
			writeSubjectShot(t, filepath.Join(dir, fmt.Sprintf("mac-card-pebble-%s-%s-1180.png", langName(lang), paper)), tt.Image())
			if card, ok := tt.Find(title + ": " + app.L.T("subject.failed")); ok {
				wide := ui.Rect{X: card.X - 60, Y: card.Y, W: card.W + 60, H: card.H}
				cropSubjectCard(t, filepath.Join(dir, fmt.Sprintf("mac-card-pebble-%s-%s-crop@2x.png", langName(lang), paper)), tt.Image(), wide, 2)
			}
			p, ok := tt.Find(app.L.T("reply.action"))
			if !ok {
				t.Fatalf("no pebble")
			}
			tt.Move(p.X+p.W/2, p.Y+p.H/2)
			tt.Frame()
			if err := tt.Click(app.L.T("reply.action")); err != nil {
				t.Fatal(err)
			}
			tt.Move(5, 5)
			tt.Frame()
			tt.Frame()
			writeSubjectShot(t, filepath.Join(dir, fmt.Sprintf("mac-card-imprint-%s-%s-1180.png", langName(lang), paper)), tt.Image())
		}
	}
}

func langName(l i18n.Lang) string {
	if l == i18n.ZH {
		return "zh"
	}
	return "en"
}

func subjectShotApp(t *testing.T, lang i18n.Lang, before bool) *App {
	t.Helper()
	app, _ := iaApp(t, lang)
	app.LocaleFixed = true
	now := time.Now().UTC()
	at := func(min int) string { return now.Add(time.Duration(min-30) * time.Minute).Format(time.RFC3339) }
	zh := lang == i18n.ZH
	said := func(z, e string) string {
		if zh {
			return z
		}
		return e
	}
	evs := []protocol.LogEvent{
		protocol.NewEvent(1, at(0), "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: said("官网下载页的下载按钮点不了，帮我修一下。", "The download button on our site doesn't work. Fix it please.")}),
		protocol.NewEvent(2, at(0), "default", "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: said("我去看看下载按钮，修好了告诉你。", "I'll look at the download button and tell you when it's fixed."), ReplyTo: 1}),
	}
	if before {
		// The old shape: each report is a new immutable partner message.
		lines := []struct{ z, e string }{
			{"找到了，是下载链接写到了一个已删除的文件。", "Found it: the link points at a deleted file."},
			{"改好了，开了 PR #578。", "Fixed it; opened PR #578."},
			{"本地跑了一遍，下载正常。", "Ran it here; the download works."},
			{"复查看过了，改动没问题。", "Reviewer looked; the change is fine."},
			{"CI 第一项过了。", "The first CI check passed."},
			{"CI 挂了，是缓存的旧依赖。", "CI failed on a stale cached dependency."},
			{"清了缓存，在重跑。", "Cleared the cache; running it again."},
			{"CI 绿了，还差一位评审。", "CI is green; one more review needed."},
			{"第二位评审看过了。", "A second reviewer looked."},
			{"在等合并。", "Waiting for the merge."},
			{"合并了。", "Merged."},
			{"线上下载按钮好了。", "The download button works now."},
			{"又看了一遍，线上正常。", "Checked again; the live site is fine."},
			{"把记录收个尾。", "Tidying up the notes."},
		}
		for i, l := range lines {
			evs = append(evs, protocol.NewEvent(int64(3+i), at(1+i), "default", "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: said(l.z, l.e), ReplyTo: 1}))
		}
	} else {
		evs = append(evs,
			protocol.NewEvent(3, at(2), "default", "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: said("CI 的缓存要不要清掉重跑？", "Should I clear CI's cache and run it again?"), ReplyTo: 1}),
			protocol.NewEvent(4, at(6), "default", "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: said("合并了，线上下载按钮好了。", "Merged. The download button works now."), ReplyTo: 1}),
			protocol.NewEvent(5, at(6), "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: protocol.SubjectCard{
				Key: "pr:acme/site#578", MsgSeq: 1, Title: said("官网下载页的下载按钮", "The download button on our site"), State: protocol.SubjectDone,
				Line: said("PR #578 合并了", "PR #578 merged"), Took: 17 * 60 * 1000, TaskID: "fix", At: at(6),
			}}),
		)
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: evs})
	return app
}

func writeSubjectShot(t *testing.T, file string, img *image.RGBA) {
	t.Helper()
	f, err := os.Create(file)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatal(err)
	}
}

// cropCard writes a 2x crop around a drawn text (the card's own rectangle plus
// a small margin), so corners and the title/state line can be looked at close.
func cropSubjectCard(t *testing.T, file string, img *image.RGBA, b ui.Rect, scale int) {
	t.Helper()
	m := 24 * scale
	x, y := int(b.X)*scale-m, int(b.Y)*scale-m
	w, h := int(b.W)*scale+2*m, int(b.H)*scale+2*m
	if x < 0 {
		x = 0
	}
	if y < 0 {
		y = 0
	}
	if x+w > img.Bounds().Dx() {
		w = img.Bounds().Dx() - x
	}
	if y+h > img.Bounds().Dy() {
		h = img.Bounds().Dy() - y
	}
	if w <= 0 || h <= 0 {
		return
	}
	sub := img.SubImage(image.Rect(x, y, x+w, y+h)).(*image.RGBA)
	writeSubjectShot(t, file, sub)
}

// D1266: words passed on to work that is there already carry its card from then on; before, nothing stood under them.
//
//	DUCTER_SHOTS_DIR=$PWD/.shots/own-context/sent-on go test ./internal/views -run TestSentOnShots
func TestSentOnShots(t *testing.T) {
	dir := os.Getenv("DUCTER_SHOTS_DIR")
	if dir == "" {
		t.Skip("DUCTER_SHOTS_DIR not set")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, side := range []string{"before", "after", "two"} {
			app := sentOnShotApp(t, lang, side)
			for _, w := range []int{1000, 1400} {
				for _, paper := range []string{"light", "dark"} {
					app.T = map[string]*theme.Tokens{"light": theme.Pebble(), "dark": theme.PebbleDark()}[paper]
					tt := ui.NewTesterWith(app.View, w, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
					tt.SetScale(2)
					tt.SetDark(paper == "dark")
					tt.Frame()
					tt.Frame()
					writeSubjectShot(t, filepath.Join(dir, fmt.Sprintf("mac-%s-%s-%s-%d.png", side, langName(lang), paper, w)), tt.Image())
				}
			}
		}
	}
}

func sentOnShotApp(t *testing.T, lang i18n.Lang, side string) *App {
	t.Helper()
	app, _ := iaApp(t, lang)
	app.LocaleFixed = true
	at := time.Now().UTC().Add(-5 * time.Minute).Format(time.RFC3339)
	said := func(z, e string) string {
		if lang == i18n.ZH {
			return z
		}
		return e
	}
	user := func(seq int64, text string) protocol.LogEvent {
		return protocol.NewEvent(seq, at, "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: text})
	}
	line := func(seq, to int64, text string) protocol.LogEvent {
		return protocol.NewEvent(seq, at, "default", "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: text, ReplyTo: to})
	}
	card := func(seq, under int64, id, title, gist string, gone bool) protocol.LogEvent {
		return protocol.NewEvent(seq, at, "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Removed: gone, Card: protocol.SubjectCard{Key: "task:" + id, MsgSeq: under, Title: title, State: protocol.SubjectWorking, Line: gist, TaskID: id, At: at}})
	}
	table, gist := said("订下周六的火锅位子", "Book the table for next Saturday"), said("海边路那家六点半有位，在问靠窗的", "Harbour Road has 6:30 free; asking for the window")
	evs := []protocol.LogEvent{
		user(1, said("帮我订下周六四个人的火锅位子，要靠窗。", "Book a table for four next Saturday, by the window.")),
		line(2, 1, said("我来订，订好了告诉你。", "I'll book it and tell you when it's done.")),
		card(3, 1, "table", table, gist, false),
		user(4, said("~/dev/lumen 加个暗色模式", "Add dark mode to ~/dev/lumen")),
		line(5, 4, said("我来加暗色模式。", "I'll add dark mode.")),
		card(6, 4, "dark", said("Lumen 加暗色模式", "Dark mode for Lumen"), "", false),
		user(7, said("位子改成六个人。还有，那家得能停车。", "Make the table for six. And they need parking.")),
	}
	if side != "before" {
		evs = append(evs, card(8, 1, "table", table, gist, true), card(9, 7, "table", table, gist, false))
	}
	if side == "two" { // one message handed to two tasks
		both := protocol.NewEvent(20, at, "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: said("周六那天晚点到，七点半；暗色模式先别上线。", "We'll be later on Saturday, 7:30. And don't ship dark mode yet.")})
		dark := said("Lumen 加暗色模式", "Dark mode for Lumen")
		evs = append(evs, both, card(21, 7, "table", table, gist, true), card(22, 20, "table", table, gist, false), card(23, 4, "dark", dark, "", true), card(24, 20, "dark", dark, "", false))
	}
	evs = append(evs, user(30, said("一英里是多少公里？", "How many km in a mile?")), line(31, 30, said("一英里约等于 1.609 公里。", "About 1.609 km.")))
	app.Receive(protocol.ServerFrame{T: "events", Events: evs})
	return app
}
