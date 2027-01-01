package views

import (
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

type longAskWords struct {
	title, brief, step, q                     string
	channel, chPick, targets, t1, pin, review string
	revPick, note, submit                     string
}

func longAskWordsOf(lang i18n.Lang) longAskWords {
	if lang == i18n.ZH {
		return longAskWords{
			title:   "准备 v2.4 更新说明并核对发布选项",
			brief:   "整理本次版本的变更清单，生成预览文档，发布前让我确认范围与通知渠道。",
			step:    "已生成更新说明预览和迁移指南，等待确认发布选项。",
			q:       "发布文档和预览已经整理好，请确认本次发布范围、通知渠道和复核方式。",
			channel: "发布范围",
			chPick:  "公开发布",
			targets: "同步渠道",
			t1:      "变更日志",
			pin:     "设为最新版本并归档旧的预发布标签",
			review:  "发布前复核",
			revPick: "核对链接后再发",
			note:    "补充说明",
			submit:  "确认并发布",
		}
	}
	return longAskWords{
		title:   "Prepare v2.4 release notes and confirm options",
		brief:   "Compile this release's changelog, generate preview files, and confirm scope and channels before publishing.",
		step:    "Generated the release notes preview and migration guide; waiting on publish options.",
		q:       "The release draft and previews are ready. Confirm the scope, channels, and check before publishing.",
		channel: "Release channel",
		chPick:  "Public release",
		targets: "Also notify",
		t1:      "Changelog",
		pin:     "Pin as latest release and archive prior prereleases",
		review:  "Pre-publish check",
		revPick: "Verify links first",
		note:    "Extra note",
		submit:  "Confirm and publish",
	}
}

func longTaskAskApp(t *testing.T, lang i18n.Lang) (*App, *[]any, longAskWords) {
	t.Helper()
	w := longAskWordsOf(lang)
	app, sent, h := mediaApp(t, lang)
	app.Local = hints.Open(t.TempDir())

	img := h.ref(t, generated(), "t_long_ask")
	mkFile := func(name, typ, body string) protocol.MediaRef {
		r := h.put([]byte(body), "", name)
		r.Type = typ
		return r
	}
	refs := []protocol.MediaRef{
		img,
		mkFile("release-notes.md", "text/markdown", "# v2.4 Release Notes\n\n- Faster startup\n- Updated docs\n"),
		mkFile("migration-guide.pdf", "application/pdf", "%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n"),
	}

	opts := map[i18n.Lang][3][]string{
		i18n.ZH: {
			{"仅内部预览", "公开发布", "仅保存草稿"},
			{"变更日志", "文档站点", "邮件摘要", "社区公告"},
			{"跳过复核", "核对链接后再发", "等待团队确认"},
		},
		i18n.EN: {
			{"Internal preview", "Public release", "Save draft only"},
			{"Changelog", "Docs site", "Email digest", "Community post"},
			{"Skip check", "Verify links first", "Wait for team sign-off"},
		},
	}[lang]
	form := &protocol.TaskForm{
		Submit: w.submit,
		Fields: []protocol.FormField{
			{ID: "channel", Kind: "one", Label: w.channel, Options: opts[0]},
			{ID: "targets", Kind: "many", Label: w.targets, Options: opts[1]},
			{ID: "pin", Kind: "switch", Label: w.pin, Value: false},
			{ID: "review", Kind: "one", Label: w.review, Options: opts[2]},
			{ID: "note", Kind: "text", Label: w.note},
		},
	}

	ts := protocol.TaskStream("t_long_ask")
	evs := []protocol.LogEvent{
		mev(1, 10*time.Minute, ts, protocol.OriginPartner, protocol.KindTaskOpen, protocol.TaskOpen{
			TaskID: "t_long_ask", Title: w.title, Harness: "codex", Place: protocol.Place{Kind: "none"}, Brief: w.brief,
		}),
		mev(2, 9*time.Minute, ts, protocol.OriginTask, protocol.KindReport, protocol.Report{
			TaskID: "t_long_ask", State: "progress", Summary: w.step,
		}),
		mev(3, 8*time.Minute, ts, protocol.OriginTask, protocol.KindReport, protocol.Report{
			TaskID: "t_long_ask", State: "needs_input", Summary: w.q, Media: refs,
			Questions: []protocol.Question{{ID: "q", Text: w.q, Blocking: true}},
		}),
		mev(4, 8*time.Minute, "channel", protocol.OriginSystem, protocol.KindDecision, protocol.Decision{
			DecisionID: "d_long_ask", TaskID: "t_long_ask", Question: w.q, GoLabel: w.submit,
			DefaultOption: "hold", Reversible: false, Media: refs, Form: form,
		}),
		mev(5, 8*time.Minute, "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{
			Text: w.q, DecisionID: "d_long_ask",
		}),
		mev(6, 8*time.Minute, ts, protocol.OriginSystem, protocol.KindTaskState, protocol.TaskState{
			TaskID: "t_long_ask", Attention: protocol.NeedsYou, Residency: protocol.Hot,
		}),
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: evs})
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{
		Tasks: []protocol.TaskCard{
			{
				TaskID: "t_long_ask", Persona: "default", Title: w.title, Harness: "codex",
				Attention: protocol.NeedsYou, Residency: protocol.Hot,
				PendingDecisionID: "d_long_ask", UpdatedAt: time.Now().UTC().Format(time.RFC3339),
			},
			{
				TaskID: "t_other", Persona: "default", Title: "Other background check", Harness: "codex",
				Attention: protocol.Working, Residency: protocol.Hot,
				UpdatedAt: time.Now().UTC().Format(time.RFC3339),
			},
		},
		Counts: protocol.Counts{NeedsYou: 1, Working: 1},
	}})
	app.Receive(protocol.ServerFrame{T: "task_history", TaskID: "t_long_ask", Events: evs})
	return app, sent, w
}

func settleTester(tt *ui.Tester) {
	for i := 0; i < 10; i++ {
		tt.Frame()
		tt.Advance(20 * time.Millisecond)
		time.Sleep(15 * time.Millisecond)
	}
}

func findAccess(tt *ui.Tester, role ui.Role, prefix string) (ui.AccessInfo, bool) {
	for _, a := range tt.AccessAll() {
		if a.Role == role && strings.HasPrefix(a.Name, prefix) {
			return a, true
		}
	}
	return ui.AccessInfo{}, false
}

// scrollUntilVisible scrolls over (sx, sy) in dy steps until target sits inside [minY, maxY].
func scrollUntilVisible(tt *ui.Tester, sx, sy, dy, minY, maxY float32, find func() (ui.Rect, bool)) (ui.Rect, bool) {
	for i := 0; i < 40; i++ {
		if r, ok := find(); ok && r.Y >= minY && r.Y+r.H <= maxY {
			return r, true
		}
		tt.Scroll(sx, sy, 0, dy)
		tt.Advance(16 * time.Millisecond)
		tt.Frame()
	}
	r, ok := find()
	return r, ok && r.Y >= minY && r.Y+r.H <= maxY
}

// TestTaskDetailLongAskCardScrolls verifies that a tall pending confirmation card
// (embedded document/image previews + multi-group form fields) docked above the
// task composer stays bounded in the viewport, scrolls vertically in both
// directions to reveal its fields and primary submit button, and submits cleanly.
func TestTaskDetailLongAskCardScrolls(t *testing.T) {
	cases := []struct {
		name      string
		lang      i18n.Lang
		winW      int
		winH      int
		columnsOn bool
	}{
		{"zh-laptop", i18n.ZH, 1150, 760, false},
		{"en-laptop", i18n.EN, 1150, 760, false},
		{"zh-short", i18n.ZH, 1000, 560, false},
		{"en-split", i18n.EN, 1400, 760, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			app, sent, w := longTaskAskApp(t, tc.lang)
			app.OpenTask("t_long_ask")
			if tc.columnsOn {
				standBeside(app, "t_long_ask", "t_long_ask", "t_other")
			}
			tt := ui.NewTesterWith(app.View, tc.winW, tc.winH, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
			tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
			settleTester(tt)

			// 1. Composer must stay visible inside the window (never pushed off-screen).
			comp, ok := findAccess(tt, ui.RoleTextField, app.L.T("composer.task"))
			if !ok {
				t.Fatalf("composer not found in access tree")
			}
			if comp.Bounds.Y+comp.Bounds.H > float32(tc.winH)+1 {
				t.Fatalf("composer pushed off bottom of window: bounds=%+v (winH=%d)", comp.Bounds, tc.winH)
			}

			// 2. Anchor wheel input directly inside the visible confirmation card above the composer.
			cardX := comp.Bounds.X + 120
			cardY := comp.Bounds.Y - 120
			dockTop := max(float32(ChromeH)+24, comp.Bounds.Y-app.dockedAskMaxH(0)+16)
			dockBottom := comp.Bounds.Y - 40

			// 3. Scroll down to the first option group and select an option.
			chRect, ok := scrollUntilVisible(tt, cardX, cardY, 45, dockTop, dockBottom, func() (ui.Rect, bool) {
				return tt.Find(w.chPick)
			})
			if !ok {
				t.Fatalf("option %q could not be scrolled into view: rect=%+v dock=[%.1f..%.1f]", w.chPick, chRect, dockTop, dockBottom)
			}
			if err := tt.Click(w.chPick); err != nil {
				t.Fatalf("click top option %q: %v", w.chPick, err)
			}
			tt.Frame()

			// 4. Scroll further down to the switch and bottom option group, toggle & pick them.
			swRect, ok := scrollUntilVisible(tt, cardX, cardY, 45, dockTop, dockBottom, func() (ui.Rect, bool) {
				n, found := findAccess(tt, ui.RoleSwitch, w.pin)
				return n.Bounds, found
			})
			if !ok {
				t.Fatalf("switch %q could not be scrolled into view: rect=%+v", w.pin, swRect)
			}
			tt.ClickAt(swRect.X+swRect.W/2, swRect.Y+swRect.H/2)
			tt.Frame()

			if revRect, ok := scrollUntilVisible(tt, cardX, cardY, 45, dockTop, dockBottom, func() (ui.Rect, bool) {
				return tt.Find(w.revPick)
			}); !ok {
				t.Fatalf("bottom option %q could not be scrolled into view: rect=%+v", w.revPick, revRect)
			}
			if err := tt.Click(w.revPick); err != nil {
				t.Fatalf("click bottom option %q: %v", w.revPick, err)
			}
			tt.Frame()

			// 5. Scroll to the bottom so the primary Submit button is cleanly inside the dock.
			if btnRect, ok := scrollUntilVisible(tt, cardX, cardY, 45, dockTop, dockBottom, func() (ui.Rect, bool) {
				n, found := findAccess(tt, ui.RoleButton, w.submit)
				return n.Bounds, found
			}); !ok {
				t.Fatalf("submit button %q could not be scrolled into view: rect=%+v dock=[%.1f..%.1f]", w.submit, btnRect, dockTop, dockBottom)
			}

			// 6. Verify scrolling back up works too, then return to Submit.
			if backRect, ok := scrollUntilVisible(tt, cardX, cardY, -60, dockTop, dockBottom, func() (ui.Rect, bool) {
				return tt.Find(w.chPick)
			}); !ok {
				t.Fatalf("could not scroll back up to %q: rect=%+v", w.chPick, backRect)
			}
			if _, ok := scrollUntilVisible(tt, cardX, cardY, 60, dockTop, dockBottom, func() (ui.Rect, bool) {
				n, found := findAccess(tt, ui.RoleButton, w.submit)
				return n.Bounds, found
			}); !ok {
				t.Fatalf("could not scroll back down to submit %q", w.submit)
			}

			sendNode, ok := findAccess(tt, ui.RoleButton, w.submit)
			if !ok || sendNode.Disabled {
				t.Fatalf("submit button %q not enabled: found=%v disabled=%v", w.submit, ok, sendNode.Disabled)
			}

			n := len(*sent)
			if err := tt.Click(w.submit); err != nil {
				t.Fatalf("click submit %q: %v", w.submit, err)
			}
			tt.Frame()
			var got *protocol.Decide
			for _, f := range (*sent)[n:] {
				if d, ok := f.(protocol.Decide); ok {
					got = &d
				}
			}
			if got == nil || got.Form == nil || (*got.Form)["channel"] != w.chPick || (*got.Form)["review"] != w.revPick || (*got.Form)["pin"] != true {
				t.Fatalf("submit did not send expected form values: %#v", got)
			}
		})
	}
}

// TestTaskDetailShortAskCardStaysCompact verifies that a normal short pending
// confirmation card does not stretch to the max height and remains immediately clickable.
func TestTaskDetailShortAskCardStaysCompact(t *testing.T) {
	app, sent := iaApp(t, i18n.ZH)
	app.Status = client.Connected
	app.LocaleFixed = true
	app.Local = hints.Open(t.TempDir())
	now := time.Now().UTC().Format(time.RFC3339)
	ts := protocol.TaskStream("t_short")
	evs := []protocol.LogEvent{
		protocol.NewEvent(1, now, "default", ts, protocol.OriginPartner, protocol.KindTaskOpen, protocol.TaskOpen{
			TaskID: "t_short", Title: "整理文档链接", Harness: "codex", Place: protocol.Place{Kind: "none"}, Brief: "检查断链",
		}),
		protocol.NewEvent(2, now, "default", "channel", protocol.OriginSystem, protocol.KindDecision, protocol.Decision{
			DecisionID: "d_short", TaskID: "t_short", Question: "可以合并这处文档修改吗？", GoLabel: "好，合并", DefaultOption: "go", Reversible: true,
		}),
		protocol.NewEvent(3, now, "default", ts, protocol.OriginSystem, protocol.KindTaskState, protocol.TaskState{
			TaskID: "t_short", Attention: protocol.NeedsYou, Residency: protocol.Hot,
		}),
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: evs})
	app.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{
		Tasks:  []protocol.TaskCard{{TaskID: "t_short", Persona: "default", Title: "整理文档链接", Harness: "codex", Attention: protocol.NeedsYou, Residency: protocol.Hot, PendingDecisionID: "d_short", UpdatedAt: now}},
		Counts: protocol.Counts{NeedsYou: 1},
	}})
	app.Receive(protocol.ServerFrame{T: "task_history", TaskID: "t_short", Events: evs})
	app.OpenTask("t_short")

	tt := ui.NewTesterWith(app.View, 1150, 760, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
	tt.Frame()
	tt.Frame()

	comp, ok := findAccess(tt, ui.RoleTextField, app.L.T("composer.task"))
	if !ok {
		t.Fatalf("composer not found")
	}
	goRect, ok := tt.Find("好，合并")
	if !ok {
		t.Fatalf("Go button not found in %q", tt.Texts())
	}
	// A short card must hug its content right above the composer rather than inflating to dockedAskMaxH().
	if gap := comp.Bounds.Y - goRect.Y; gap > 180 {
		t.Fatalf("short ask card stretched unnecessarily above composer: goY=%.1f composerY=%.1f (gap=%.1f, want <= 180)", goRect.Y, comp.Bounds.Y, gap)
	}
	n := len(*sent)
	if err := tt.Click("好，合并"); err != nil {
		t.Fatalf("click Go: %v", err)
	}
	tt.Frame()
	if len(*sent) <= n {
		t.Fatalf("clicking Go on short ask card did not send decision")
	}
}

// TestTaskDetailLongAskCardShots captures before/after comparison shots when DUCTER_SHOTS=1.
//
//	DUCTER_SHOTS=1 DUCTER_SHOTS_DIR=<dir> DUCTER_SHOT_TAG=after go test ./internal/views -run TestTaskDetailLongAskCardShots
func TestTaskDetailLongAskCardShots(t *testing.T) {
	if os.Getenv("DUCTER_SHOTS") == "" {
		t.Skip("DUCTER_SHOTS not set")
	}
	tag := os.Getenv("DUCTER_SHOT_TAG")
	if tag == "" {
		tag = "after"
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, mode := range []string{"light", "dark"} {
			app, _, w := longTaskAskApp(t, lang)
			app.OpenTask("t_long_ask")
			app.Local.SetAppearance(mode)
			tt := ui.NewTesterWith(app.View, 1150, 760, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
			tt.SetScale(2)
			tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
			tt.SetDark(mode == "dark")
			settleTester(tt)
			shotTester(t, tt, fmt.Sprintf("task-ask-%s-top-%s-%s", tag, lang, mode))

			if comp, ok := findAccess(tt, ui.RoleTextField, app.L.T("composer.task")); ok {
				for i := 0; i < 24; i++ {
					tt.Scroll(comp.Bounds.X+120, comp.Bounds.Y-120, 0, 80)
					tt.Advance(16 * time.Millisecond)
					tt.Frame()
				}
				_ = w
				shotTester(t, tt, fmt.Sprintf("task-ask-%s-scrolled-%s-%s", tag, lang, mode))
			}
		}
	}
}
