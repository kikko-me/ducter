package views

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// Big work against a real core: DUCTER_PIECES_LIVE=1 go test ./internal/views -run TestPiecesLive -v
// (bun on the PATH, the workspace installed). The app's own client, store and views, no window; every
// frame it draws is held against what the core holds.

type liveThing struct {
	ID, Name, State, Heard, Proof string
	After                         []string
}

type liveTruth struct {
	Shown     bool
	Rest      string
	Attention string
	Things    []liveThing
	On, Asks  []string
}

// at is where a thing stands, from its state and from what the script knows is being done.
func (v liveTruth) at(x liveThing) string {
	switch {
	case x.State == "closed", x.State == "made":
		return "done"
	case slices.Contains(v.On, x.Name):
		return "now"
	case x.State == "open":
		return "next"
	}
	return "begun"
}

func (v liveTruth) names(at string) (out []string) {
	for _, x := range v.Things {
		if v.at(x) == at {
			out = append(out, x.Name)
		}
	}
	return
}

// says is the line on top, without the names of what is under way when the list says them beside it.
func (v liveTruth) lead() string {
	if !v.Shown {
		return ""
	}
	d := len(v.names("done"))
	if d == len(v.Things) {
		return fmt.Sprintf("%d 样都做好了", d)
	}
	begun := 0
	for _, x := range v.Things {
		if x.State != "closed" && x.State != "open" {
			begun++
		}
	}
	if d == 0 && begun > 0 {
		return fmt.Sprintf("开工了 %d 样，一共 %d 样", begun, len(v.Things))
	}
	return fmt.Sprintf("做好 %d 样，还剩 %d 样", d, len(v.Things)-d)
}

type liveReply struct {
	Port  int
	Token string
	Now   int64
	Truth liveTruth
	Seen  []liveTruth
	Sent  int
}

type live struct {
	t    *testing.T
	in   io.Writer
	out  *bufio.Scanner
	mu   sync.Mutex // the app's one thread
	app  *App
	tt   *ui.Tester
	todo chan func()
	last liveReply
	hist []liveTruth // everything the core held, in order
	from int         // the oldest of it a frame may still show
	n    int         // frames held against it
	shot int
	bad  int // steps that never settled
}

func (l *live) do(op string, a map[string]any) liveReply {
	l.t.Helper()
	m := map[string]any{"op": op}
	for k, v := range a {
		m[k] = v
	}
	b, _ := json.Marshal(m)
	_, _ = l.in.Write(append(b, '\n'))
	return l.hear(op)
}

func (l *live) hear(op string) liveReply {
	l.t.Helper()
	for l.out.Scan() {
		s, ok := strings.CutPrefix(l.out.Text(), "@")
		if !ok {
			continue
		}
		var r liveReply
		if err := json.Unmarshal([]byte(s), &r); err != nil {
			l.t.Fatal(err)
		}
		l.last = r
		l.hist = append(l.hist, r.Seen...)
		return r
	}
	l.t.Fatalf("the core went away at %s", op)
	return liveReply{}
}

var (
	liveLead = regexp.MustCompile(`^(做好 \d+ 样，还剩 \d+ 样|开工了 \d+ 样，一共 \d+ 样|\d+ 样都做好了)$`)
	liveLeft = regexp.MustCompile(`^剩 (\d+)$`)
)

type liveDrawn struct {
	lead, sub, left string
	all             []string
}

func (l *live) drawn() (d liveDrawn) {
	d.all = slices.Compact(l.tt.Texts()) // a row says its name and then draws it
	for i, s := range d.all {
		if d.lead == "" && liveLead.MatchString(s) {
			d.lead = s
			if i+1 < len(d.all) {
				d.sub = d.all[i+1]
			}
		}
		if m := liveLeft.FindStringSubmatch(s); m != nil && d.left == "" {
			d.left = m[1]
		}
	}
	return
}

// frame draws once and holds it against everything the core held since the last settled frame: what is
// drawn must have been so, and never older than what was drawn before.
func (l *live) frame(why string) {
	l.t.Helper()
	l.app.Now = func() time.Time { return time.UnixMilli(l.last.Now) }
	l.tt.Frame()
	l.n++
	d := l.drawn()
	for i := l.from; i < len(l.hist); i++ {
		if l.hist[i].lead() == d.lead {
			l.from = i
			d.lead = "ok"
			break
		}
	}
	if d.lead != "ok" {
		l.t.Errorf("%s: a frame drew %q %q, which the core never held (from %d of %d)", why, d.lead, d.sub, l.from, len(l.hist))
	}
	if n, _ := strconv.Atoi(d.left); d.left != "" {
		if lead := l.drawn().lead; !strings.HasSuffix(lead, "还剩 "+strconv.Itoa(n)+" 样") && !strings.HasSuffix(lead, "一共 "+strconv.Itoa(n)+" 样") {
			l.t.Errorf("%s: the row says %s left, the line %q", why, d.left, lead)
		}
	}
}

// wrong is how the settled frame disagrees with what the core holds; "": not at all.
func (l *live) wrong() string {
	v, d := l.last.Truth, l.drawn()
	up := l.app.listReachable()
	has := func(s string) bool { return slices.Contains(d.all, s) }
	if d.lead != v.lead() {
		return fmt.Sprintf("the line says %q, the core %q", d.lead, v.lead())
	}
	if !up { // nobody can say now that a thing is worked on
		v.On = nil
	}
	if !v.Shown {
		if d.left != "" || has("开了头的") || has("做好的") || has("这里会出现什么") {
			return "something of a list is drawn"
		}
		return ""
	}
	sub := map[string]string{"asked": "有一处要你定", "stopped": "停住了，马上让它接着做", "held": "先停着，你说继续就接着做", "waiting": "在等，等到了就接着做"}[v.Rest]
	now, begun, next, done := v.names("now"), v.names("begun"), v.names("next"), v.names("done")
	if !up {
		sub = "连不上家里，这是刚才的样子"
	} else if v.Rest == "waiting" && len(now) > 0 {
		sub = ""
	}
	if sub != "" && d.sub != sub {
		return fmt.Sprintf("the line goes on %q, want %q", d.sub, sub)
	}
	if sub == "" && strings.HasPrefix(d.sub, "在做：") && l.app.listShown(l.app.S.Task("w")) {
		return "the line repeats the list beside it"
	}
	if want := len(now) + len(begun) + len(next); want > 0 && d.left != strconv.Itoa(want) {
		return fmt.Sprintf("the row says %q left, the core %d", d.left, want)
	}
	if !l.app.listShown(l.app.S.Task("w")) {
		if sub == "" && len(now) > 0 && !strings.HasPrefix(d.sub, "在做：") {
			return fmt.Sprintf("the list is shut and the line goes on %q", d.sub)
		}
		return ""
	}
	// The list's own three parts, in the order they are drawn.
	heads := []string{"正在做", "开了头的", "接下来", "做好的"}
	if up && (v.Rest == "working" || v.Rest == "waiting") {
		heads[2] = "接下来，会自动开始"
	}
	for i, names := range [][]string{now, begun, next, done} {
		if has(heads[i]) != (len(names) > 0) {
			return fmt.Sprintf("%q drawn %v, the core has %q there", heads[i], has(heads[i]), names)
		}
	}
	part := ""
	drew := map[string]int{}
	for i, s := range d.all {
		if slices.Contains(heads, s) && s != part {
			part = s
			continue
		}
		if part == "" {
			continue
		}
		for _, x := range v.Things {
			if s != x.Name || i+1 >= len(d.all) {
				continue
			}
			want := heads[map[string]int{"now": 0, "begun": 1, "next": 2, "done": 3}[v.at(x)]]
			if part != want {
				return fmt.Sprintf("%s stands under %q, want %q", s, part, want)
			}
			drew[part]++
			line, after := d.all[i+1], ""
			switch {
			case x.State == "closed" && x.Proof == "person":
			case x.State == "closed":
				after = "Codex 检查过"
			case x.State == "failed":
				after = "没做成"
			case x.State == "open" && len(x.After) == 1:
				after = "「" + x.After[0] + "」做完就自动开始"
			case x.State == "made" && slices.Contains(v.On, x.Name):
				after = "另一个 AI 正在检查"
			case x.State == "made":
				after = "等另一个 AI 检查"
			case slices.Contains([]string{"正在做", "做到一半", "前面的做完就自动开始"}, line):
				return fmt.Sprintf("%s says its heading again: %q", s, line)
			}
			if after != "" && line != after {
				return fmt.Sprintf("%s (%s) says %q, want %q", s, x.State, line, after)
			}
		}
	}
	for i, names := range [][]string{now, begun, next, done} {
		most := len(names)
		if i > 1 && most > 3 {
			most = 2 // the rest is one fold; of what is finished three show, or eight once all is handed over
			if up && i == 3 {
				most = 3
				if v.Rest == "over" || v.Rest == "given" {
					most = 8
				}
				if len(names) <= most+1 {
					most = len(names)
				}
			}
		}
		if drew[heads[i]] != most {
			return fmt.Sprintf("%d things under %q, want %d of %q", drew[heads[i]], heads[i], most, names)
		}
	}
	if ask := has("再试一次") || has("好，再试一次"); ask != (len(v.Asks) > 0) {
		return fmt.Sprintf("the question drawn %v, the core has %d open", ask, len(v.Asks))
	}
	return ""
}

// settle takes what comes until the frame agrees with the core, and then still does a moment later.
func (l *live) settle(why string) {
	l.t.Helper()
	bad, end, good := "", time.Now().Add(8*time.Second), time.Time{}
	for time.Now().Before(end) {
		select {
		case f := <-l.todo:
			l.mu.Lock()
			f()
			l.frame(why)
			l.mu.Unlock()
			continue
		case <-time.After(20 * time.Millisecond):
		}
		l.mu.Lock()
		l.frame(why)
		l.tt.Advance(500 * time.Millisecond) // the motions end
		l.tt.Frame()
		bad = l.wrong()
		l.mu.Unlock()
		if bad != "" {
			good = time.Time{}
		} else if good.IsZero() {
			good = time.Now()
		} else if time.Since(good) > 400*time.Millisecond {
			l.from = len(l.hist) - 1
			if dir := os.Getenv("DUCTER_PIECES_SHOTS"); dir != "" {
				l.shot++
				goingShot(l.t, l.tt, filepath.Join(dir, fmt.Sprintf("live-%02d-%s.png", l.shot, strings.ReplaceAll(why, " ", "-"))), nil)
			}
			l.t.Logf("%-34s %s %s", why, l.last.Truth.lead(), l.last.Truth.Rest)
			return
		}
	}
	l.t.Errorf("%s: %s\n  drawn: %q\n  the core: %+v", why, bad, l.drawn().all, l.last.Truth)
	if l.bad++; l.bad >= 4 {
		l.t.FailNow()
	}
}

func (l *live) tap(s string) {
	l.t.Helper()
	l.mu.Lock()
	defer l.mu.Unlock()
	if err := l.tt.Click(s); err != nil {
		l.t.Errorf("can't tap %s: %v", s, err)
	}
	l.tt.Frame()
}

func TestPiecesLive(t *testing.T) {
	if os.Getenv("DUCTER_PIECES_LIVE") == "" {
		t.Skip("DUCTER_PIECES_LIVE=1 runs it against a real core")
	}
	bun, err := exec.LookPath("bun")
	if err != nil {
		t.Skip("no bun")
	}
	sock, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := sock.Addr().(*net.TCPAddr).Port
	_ = sock.Close()
	home := t.TempDir()
	cmd := exec.Command(bun, "testdata/pieces-live.ts", strconv.Itoa(port))
	cmd.Env = []string{"HOME=" + home, "TMPDIR=" + home, "DUCTER_DATA_DIR=" + filepath.Join(home, "data"), "DUCTER_PIECES=on", "DUCTER_MEMORY=off", "DUCTER_SAVED_KEY=file",
		"PATH=" + filepath.Dir(bun) + ":/usr/bin:/bin:/usr/sbin:/sbin"}
	in, _ := cmd.StdinPipe()
	out, _ := cmd.StdoutPipe()
	errs, _ := os.Create(filepath.Join(home, "err"))
	cmd.Stderr = errs
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		_ = in.Close()
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
		if b, _ := os.ReadFile(errs.Name()); t.Failed() && len(b) > 0 {
			t.Logf("the core said:\n%s", b[max(0, len(b)-3000):])
		}
	}()
	sc := bufio.NewScanner(out)
	sc.Buffer(nil, 16<<20)
	theme.LoadFonts()
	l := &live{t: t, in: in, out: sc, todo: make(chan func(), 10_000)}
	first := l.hear("start")

	app := New(store.New(), theme.Pebble(), i18n.New(i18n.ZH))
	app.LocaleFixed = true
	app.winW = 1400
	l.app = app
	c := client.New(client.Options{
		URL: fmt.Sprintf("ws://127.0.0.1:%d/ws", port), Token: first.Token, Locale: "zh", Version: "live",
		Cursor:    func() int64 { l.mu.Lock(); defer l.mu.Unlock(); return app.S.Cursor },
		PersonaOf: func() string { l.mu.Lock(); defer l.mu.Unlock(); return app.PartnerFor() },
		OnFrame:   func(f protocol.ServerFrame) { l.todo <- func() { app.Receive(f) } },
		OnStatus:  func(st client.Status, err error) { l.todo <- func() { app.Linked(st, err) } },
	})
	app.Send = c.Send
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	go c.Run(ctx)

	l.tt = ui.NewTesterWith(app.View, 1400, 1500, ui.TesterOptions{})
	l.tt.SetScale(2)
	for end := time.Now().Add(15 * time.Second); app.S.Task("w") == nil || app.S.Task("w").Card == nil; {
		select {
		case f := <-l.todo:
			l.mu.Lock()
			f()
			l.mu.Unlock()
		case <-time.After(time.Until(end)):
			t.Fatal("the task never came")
		}
	}
	l.mu.Lock()
	app.OpenTask("w")
	l.mu.Unlock()
	l.settle("opened")

	step := func(why, op string, a map[string]any) {
		t.Helper()
		l.do(op, a)
		l.settle(why)
	}
	min := func(n int) map[string]any { return map[string]any{"min": n} }
	name := func(s string) map[string]any { return map[string]any{"name": s} }

	for _, s := range []string{"笔记列表", "编辑器", "笔记列表", "笔记列表", "编辑器"} {
		l.do("begin", name(s))
	}
	step("before a list", "begin", name("笔记列表"))
	if l.last.Truth.Shown {
		t.Fatal("it has a list already")
	}
	step("the list comes", "advance", min(31))
	if !l.last.Truth.Shown {
		t.Fatal("the core kept no list")
	}
	l.tap("看清单") // it came while the page was open: nothing opened by itself
	l.settle("the list beside it")
	l.do("made", name("笔记列表"))
	l.do("looks", name("笔记列表"))
	l.do("begin", name("编辑器"))
	step("made, being looked at", "advance", min(21))
	l.do("looks", nil)
	l.do("checked", name("笔记列表"))
	step("one is done", "advance", min(21))
	l.do("add", name("字数统计"))
	step("one is added", "advance", min(21))
	l.do("broken", name("笔记列表"))
	step("a tick taken back", "advance", min(21))

	step("it stops", "rests", nil)
	step("Ducter gets it going", "advance", min(3))
	if l.last.Sent == 0 {
		t.Error("the core never told it to go on")
	}

	// It stops, and the home is away for a while in the middle.
	l.do("rests", nil)
	step("the home goes away", "down", min(9))
	if app.listReachable() {
		t.Error("the app never saw the home go")
	}
	step("the home is back", "up", nil)
	step("it goes on after", "advance", min(21))
	again := func() (n int) {
		for _, x := range l.drawn().all {
			if strings.HasPrefix(x, "停了 ") {
				n++
			}
		}
		return
	}
	if again() != 1 {
		t.Errorf("the talk says %d times that it stopped and went on", again())
	}

	// A new socket with nothing else changed, and a change while there is none.
	c.Redial()
	l.settle("a new socket")
	c.Redial()
	l.do("failed", name("编辑器"))
	l.do("begin", name("搜索"))
	step("changed across a new socket", "advance", min(21))

	l.do("dead", map[string]any{"on": true})
	step("the session is dead", "rests", nil)
	for i := 0; i < 30 && len(l.last.Truth.Asks) == 0; i++ {
		l.do("advance", min(5))
		l.settle("nobody answers")
	}
	if len(l.last.Truth.Asks) == 0 {
		t.Fatal("the core never asked")
	}
	l.settle("it asks")
	if again() != 1 {
		t.Error("the talk says it went on while nothing could start it")
	}
	l.do("dead", map[string]any{"on": false})
	go_ := "好，再试一次"
	if _, ok := l.tt.Find(go_); !ok {
		go_ = "再试一次"
	}
	l.tap(go_)
	l.until("answered", func(v liveTruth) bool { return len(v.Asks) == 0 && v.Rest == "working" })

	l.do("made", name("搜索"))
	l.do("begin", name("标签页"))
	step("made", "advance", min(21))
	l.tap("搜索")
	l.tap("没问题")
	l.until("they say it is done", func(v liveTruth) bool { return slices.Contains(v.names("done"), "搜索") })
	l.tap("再做一遍")
	l.until("and once more", func(v liveTruth) bool { return !slices.Contains(v.names("done"), "搜索") })

	l.tap("更多") // the talk has gone on past the line that offers it: the task's menu has it too
	l.tap("不要清单")
	l.until("no list", func(v liveTruth) bool { return !v.Shown })
	l.tap("恢复清单")
	l.until("the list again", func(v liveTruth) bool { return v.Shown })

	// The talk says each thing of the list once, whatever sockets came and went.
	for _, s := range []string{"要做的有 8 样，我列了个清单，做完一样勾一样。", "清单加了 1 样：字数统计", "还有问题，放回去接着做：笔记列表", "按你说的，放回清单再做：搜索", "清单不列了，事情照常做。"} {
		n := 0
		for _, x := range l.drawn().all {
			if x == s {
				n++
			}
		}
		if n != 1 {
			t.Errorf("the talk says %q %d times", s, n)
		}
	}

	for _, x := range l.last.Truth.Things {
		l.do("made", name(x.Name)) // a check counts only of what somebody made
		l.do("checked", name(x.Name))
	}
	step("all done", "advance", min(21))
	step("over", "over", nil)
	t.Logf("%d frames held against %d states of the core", l.n, len(l.hist))
}

// until waits for the core to hear a tap, then settles.
func (l *live) until(why string, ok func(liveTruth) bool) {
	l.t.Helper()
	for i := 0; i < 100; i++ {
		if l.do("truth", nil); ok(l.last.Truth) {
			l.settle(why)
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	l.t.Errorf("%s: the core never heard it: %+v", why, l.last.Truth)
}
