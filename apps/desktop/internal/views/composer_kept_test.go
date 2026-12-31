package views

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// #378: what the composers hold and nobody sent survives the app quitting:
// each partner's words, quotes (with their notes) and reply, each task's
// words; a sent or cleared composer never comes back; each partner's quotes
// are its own; a quote or reply past the Log's head goes quietly; a key is
// never written down.

// draftsApp is a window keeping its drafts in dir, on a clock the test moves.
func draftsApp(t *testing.T, dir string) (*App, *time.Time) {
	t.Helper()
	app, _ := iaApp(t, i18n.ZH)
	now := time.Date(2026, 12, 2, 9, 0, 0, 0, time.UTC)
	app.Now = func() time.Time { return now }
	app.DraftsDir = dir
	app.RestoreDrafts()
	return app, &now
}

// settle is frames enough for typing that rested to be written.
func settle(app *App, now *time.Time) {
	app.keepDraftsFrame(nil)
	*now = now.Add(draftsWait + time.Millisecond)
	app.keepDraftsFrame(nil)
}

func TestDrafts378RestartRoundTrip(t *testing.T) {
	dir := t.TempDir()
	app, now := draftsApp(t, dir)
	app.draft = "关于这两段，我的想法是"
	app.AddQuote(nil, quoteDraft{seq: 1001, part: "先别 rebase，等 CI 绿了再说", from: "partner"})
	app.qs.list[0].note = "为什么要等？"
	app.AddQuote(nil, quoteDraft{seq: 1003, part: "func main() {}", from: "partner", code: true})
	app.rp.replying = &replyTo{seq: 1005, from: "partner", quote: "PR #369 合了"}
	app.taskDrafts["t_ci"] = "把 flaky 的那条单独跑一下"

	// Typing doesn't write per key: nothing until it rests.
	app.keepDraftsFrame(nil)
	if _, err := os.Stat(filepath.Join(dir, hints.DraftsFile)); err == nil {
		t.Fatalf("written before typing rested")
	}
	*now = now.Add(draftsWait + time.Millisecond)
	app.keepDraftsFrame(nil)
	st, err := os.Stat(filepath.Join(dir, hints.DraftsFile))
	if err != nil {
		t.Fatalf("not written once typing rested: %v", err)
	}
	if st.Mode().Perm() != 0o600 {
		t.Errorf("drafts are readable by others: %v", st.Mode().Perm())
	}

	// The app quits and comes back.
	back, now2 := draftsApp(t, dir)
	if back.draft != "关于这两段，我的想法是" {
		t.Errorf("the words: %q", back.draft)
	}
	if len(back.qs.list) != 2 || back.qs.list[0].part != "先别 rebase，等 CI 绿了再说" || back.qs.list[0].note != "为什么要等？" || !back.qs.list[1].code || back.qs.list[1].seq != 1003 {
		t.Errorf("the quotes: %+v", back.qs.list)
	}
	if back.rp.replying == nil || back.rp.replying.seq != 1005 || back.rp.replying.quote != "PR #369 合了" {
		t.Errorf("the reply: %+v", back.rp.replying)
	}
	if back.taskDrafts["t_ci"] != "把 flaky 的那条单独跑一下" {
		t.Errorf("the task's words: %q", back.taskDrafts["t_ci"])
	}
	// Restoring is not a change: nothing written for it.
	back.keepDraftsFrame(nil)
	if back.dk.dirty {
		t.Errorf("a restore counts as typing")
	}

	// Sent: gone at once (no wait), so it never comes back.
	back.takeQuotes()
	back.draft, back.rp.replying = "", nil
	back.keepDraftsFrame(nil)
	if d := hints.ReadDrafts(dir); len(d.Partners) != 0 || d.Tasks["t_ci"].Text == "" {
		t.Errorf("after the send: %+v", d)
	}
	back.taskDrafts["t_ci"] = ""
	back.keepDraftsFrame(nil)
	if _, err := os.Stat(filepath.Join(dir, hints.DraftsFile)); !os.IsNotExist(err) {
		t.Errorf("nothing left to keep, yet the file stays: %v", err)
	}
	_ = now2

	// A quit writes what typing changed in its last moment.
	back.draft = "最后一句"
	back.keepDraftsFrame(nil)
	back.FlushDrafts()
	if d := hints.ReadDrafts(dir); d.Partners[protocol.DefaultPartner].Text != "最后一句" {
		t.Errorf("the quit's flush: %+v", d)
	}
}

func TestDrafts378KeyNeverWritten(t *testing.T) {
	dir := t.TempDir()
	app, now := draftsApp(t, dir)
	app.draft = "我的 token 是 ghp_FAKEnotAkey1"
	app.AddQuote(nil, quoteDraft{seq: 1001, part: "配置好了", from: "partner"})
	app.qs.list[0].note = "ghp_FAKEnotAkey2"
	app.taskDrafts["t1"] = "ghp_FAKEnotAkey3"
	settle(app, now)
	d := hints.ReadDrafts(dir)
	c := d.Partners[protocol.DefaultPartner]
	if c.Text != "" || len(c.Quotes) != 1 || c.Quotes[0].Note != "" || d.Tasks["t1"].Text != "" {
		t.Errorf("a key was written down: %+v", d)
	}
	if app.draft == "" || app.qs.list[0].note == "" {
		t.Errorf("the key left the composer itself")
	}
}

func TestDrafts378PartnerSwitchKeepsQuotesApart(t *testing.T) {
	dir := t.TempDir()
	app, tt, _ := d541App(t)
	now := time.Date(2026, 12, 2, 9, 0, 0, 0, time.UTC)
	app.Now = func() time.Time { return now }
	app.DraftsDir = dir
	app.RestoreDrafts()

	app.draft = "给工作的话"
	app.AddQuote(nil, quoteDraft{seq: 1001, part: "工作 答 0", from: "partner"})
	app.qs.list[0].note = "这条"
	d513Frames(tt)

	app.SwitchPartner("p2")
	if len(app.qs.list) != 0 || app.qs.open != "" || app.draft != "" {
		t.Fatalf("the default's composer followed to 小家: %q %+v", app.draft, app.qs.list)
	}
	app.Receive(protocol.ServerFrame{T: "welcome", Persona: "p2", PersonaName: "小家", HeadSeq: 3000})
	app.Receive(protocol.ServerFrame{T: "events", Events: d541Talk("家里", 2500, 30)})
	app.AddQuote(nil, quoteDraft{seq: 2501, part: "家里 答 0", from: "partner"})
	d513Frames(tt)

	app.SwitchPartner("default")
	if len(app.qs.list) != 1 || app.qs.list[0].part != "工作 答 0" || app.qs.list[0].note != "这条" || app.draft != "给工作的话" {
		t.Fatalf("the default's composer back: %q %+v", app.draft, app.qs.list)
	}
	app.FlushDrafts()

	// Restarted: each partner's composer is still its own.
	back, tt2, _ := d541App(t)
	back.Now = app.Now
	back.DraftsDir = dir
	back.RestoreDrafts()
	if len(back.qs.list) != 1 || back.qs.list[0].part != "工作 答 0" {
		t.Fatalf("the default's quotes after a restart: %+v", back.qs.list)
	}
	back.SwitchPartner("p2")
	if len(back.qs.list) != 1 || back.qs.list[0].part != "家里 答 0" || back.draft != "" {
		t.Fatalf("小家's quotes after a restart: %q %+v", back.draft, back.qs.list)
	}
	back.SwitchPartner("default")
	if len(back.qs.list) != 1 || back.qs.list[0].part != "工作 答 0" {
		t.Fatalf("the default's quotes after switching back: %+v", back.qs.list)
	}
	d513Frames(tt2)
}

func TestDrafts378GoneQuotesDropQuietly(t *testing.T) {
	dir := t.TempDir()
	app, now := draftsApp(t, dir)
	app.draft = "还在写"
	app.AddQuote(nil, quoteDraft{seq: 1001, part: "还在", from: "partner"})
	app.AddQuote(nil, quoteDraft{seq: 5001, part: "不在了", from: "partner"})
	app.rp.replying = &replyTo{seq: 5003, from: "you", quote: "不在了"}
	settle(app, now)

	back, now2 := draftsApp(t, dir)
	// The home's Log ends at 3000: what names a message past it is gone.
	back.Receive(protocol.ServerFrame{T: "welcome", Persona: "default", PersonaName: "Ducter", HeadSeq: 3000})
	if len(back.qs.list) != 1 || back.qs.list[0].seq != 1001 || back.rp.replying != nil || back.draft != "还在写" {
		t.Fatalf("after the welcome: %q %+v %+v", back.draft, back.qs.list, back.rp.replying)
	}
	back.keepDraftsFrame(nil)
	if c := hints.ReadDrafts(dir).Partners[protocol.DefaultPartner]; len(c.Quotes) != 1 || c.Reply != nil {
		t.Errorf("the gone ones still kept: %+v", c)
	}
	_ = now2

	// A Log that started over: every quote goes, the words stay.
	back.S.Cursor = 2000
	back.Receive(protocol.ServerFrame{T: "welcome", Persona: "default", PersonaName: "Ducter", HeadSeq: 10})
	if len(back.qs.list) != 0 || back.draft != "还在写" {
		t.Fatalf("after the Log started over: %q %+v", back.draft, back.qs.list)
	}
}

func TestDrafts378Caps(t *testing.T) {
	long := make([]rune, 30_000)
	for i := range long {
		long[i] = '字'
	}
	d := hints.Drafts{Partners: map[string]hints.KeptCompose{"default": {Text: string(long)}}, Tasks: map[string]hints.KeptText{}}
	for i := 0; i < 12; i++ {
		c := d.Partners["default"]
		c.Quotes = append(c.Quotes, hints.KeptQuote{ID: "q", Seq: int64(i + 1), Part: string(long[:900]), Note: string(long[:400]), From: "partner"})
		d.Partners["default"] = c
	}
	for i := 0; i < 70; i++ {
		d.Tasks[string(rune('a'+i%26))+string(rune('A'+i/26))] = hints.KeptText{Text: "x", At: time.Date(2026, 12, 1, 0, i, 0, 0, time.UTC).Format(time.RFC3339Nano)}
	}
	c := d.Clean()
	p := c.Partners["default"]
	if len([]rune(p.Text)) != 20_000 || len(p.Quotes) != 8 || len([]rune(p.Quotes[0].Part)) != 600 || len([]rune(p.Quotes[0].Note)) != 280 {
		t.Errorf("caps: text %d, quotes %d, part %d, note %d", len([]rune(p.Text)), len(p.Quotes), len([]rune(p.Quotes[0].Part)), len([]rune(p.Quotes[0].Note)))
	}
	if len(c.Tasks) != 50 {
		t.Errorf("tasks kept: %d", len(c.Tasks))
	}
	if _, ok := c.Tasks["aA"]; ok {
		t.Errorf("the oldest task's words were kept past the cap")
	}
}

// D1285: a note on a line of code survives a restart and a switch of task, and
// once sent never comes back; what looks like a key is not written down.
func TestDraftsKeepLineNotes(t *testing.T) {
	dir := t.TempDir()
	app, now := draftsApp(t, dir)
	app.keepDraftsFrame(nil)
	q := func(id, path, part, note string) *lineDraft {
		return &lineDraft{LineQuote: protocol.LineQuote{ID: id, Lines: protocol.QuoteLines{Path: path, Side: "new", From: 5, To: 6}, Part: part, Note: note}}
	}
	app.setLineQuotes("t1", []*lineDraft{q("a", "src/a.ts", "const KEEP = 30;", "30 小时？")})
	app.setLineQuotes("t2", []*lineDraft{q("b", "src/b.ts", "x()", ""), q("c", "src/b.ts", "token = \"ghp_"+strings.Repeat("a1B2", 9)+"\"", "")})
	app.keepDraftsFrame(nil)
	*now = now.Add(draftsWait)
	app.keepDraftsFrame(nil)

	back, _ := draftsApp(t, dir)
	back.RestoreDrafts()
	if got := back.lineQuotesOf("t1"); len(got) != 1 || got[0].Note != "30 小时？" || got[0].Lines.To != 6 {
		t.Fatalf("after a restart: %+v", got)
	}
	if got := back.lineQuotesOf("t2"); len(got) != 1 || got[0].ID != "b" {
		t.Fatalf("a key was written down: %+v", got)
	}
	back.takeLineQuotes("t1")
	back.keepDraftsFrame(nil) // at once
	third, _ := draftsApp(t, dir)
	third.RestoreDrafts()
	if got := third.lineQuotesOf("t1"); len(got) != 0 {
		t.Fatalf("sent, it came back: %+v", got)
	}
}
