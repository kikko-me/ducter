package client

import (
	"context"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"golang.org/x/net/websocket"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// probeHome welcomes with ping; it answers pings until silent() says the link died
// (a proxy that dropped it without a word); welcome false: it never welcomes.
func probeHome(t *testing.T, welcome bool, silent func(dial int, m string) bool) (url string, dials func() int) {
	var mu sync.Mutex
	n := 0
	srv := httptest.NewServer(websocket.Handler(func(ws *websocket.Conn) {
		mu.Lock()
		n++
		dial := n
		mu.Unlock()
		var hello map[string]any
		_ = websocket.JSON.Receive(ws, &hello)
		if welcome {
			_ = websocket.JSON.Send(ws, map[string]any{"t": "welcome", "persona": "p", "personaName": "Ducter", "headSeq": 0, "ping": true})
		}
		dead := false
		for {
			var m string
			if err := websocket.Message.Receive(ws, &m); err != nil {
				return
			}
			dead = dead || silent(dial, m)
			if !dead && strings.Contains(m, `"ping"`) {
				_ = websocket.JSON.Send(ws, map[string]any{"t": "pong"})
			}
		}
	}))
	t.Cleanup(srv.Close)
	return "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws", func() int { mu.Lock(); defer mu.Unlock(); return n }
}

func waitFor(t *testing.T, within time.Duration, ok func() bool) bool {
	t.Helper()
	for end := time.Now().Add(within); time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
		if ok() {
			return true
		}
	}
	return false
}

func slowSteady(t *testing.T) {
	PingEvery, DeadAfter, ProbeWait, WelcomeWait = 10*time.Second, 20*time.Second, 150*time.Millisecond, 200*time.Millisecond
	t.Cleanup(func() {
		PingEvery, DeadAfter, ProbeWait, WelcomeWait = 15*time.Second, 45*time.Second, 4*time.Second, 8*time.Second
	})
}

// run runs c until the test ends, and waits for it to stop before the waits are put back.
func run(t *testing.T, c *Client) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { c.Run(ctx); close(done) }()
	t.Cleanup(func() { cancel(); <-done; time.Sleep(20 * time.Millisecond) })
}

// D1068: opening a task on a socket a proxy silently dropped is not waited on for the
// steady 45 s: the ask makes the socket prove itself, and silent, it is dialled again.
func TestAskOnADeadSocketDialsAgainAtOnce(t *testing.T) {
	slowSteady(t)
	url, dials := probeHome(t, true, func(dial int, m string) bool { return dial == 1 && strings.Contains(m, "task_history") })
	welcomed := make(chan struct{}, 4)
	c := New(Options{URL: url, OnFrame: func(f protocol.ServerFrame) {
		if f.T == "welcome" {
			welcomed <- struct{}{}
		}
	}})
	run(t, c)
	<-welcomed
	if err := c.Send(map[string]any{"t": "task_history", "taskId": "x"}); err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	if !waitFor(t, 3*time.Second, func() bool { return dials() >= 2 }) {
		t.Fatalf("a silent socket after an ask was not dialled again (dials %d)", dials())
	}
	if d := time.Since(start); d > 2*time.Second {
		t.Fatalf("redial took %v: the steady limit, not the probe", d)
	}
}

// A live socket answers the probe: nothing is dialled again.
func TestAskOnALiveSocketKeepsIt(t *testing.T) {
	slowSteady(t)
	url, dials := probeHome(t, true, func(int, string) bool { return false })
	welcomed := make(chan struct{}, 4)
	c := New(Options{URL: url, OnFrame: func(f protocol.ServerFrame) {
		if f.T == "welcome" {
			welcomed <- struct{}{}
		}
	}})
	run(t, c)
	<-welcomed
	for i := 0; i < 3; i++ {
		_ = c.Send(map[string]any{"t": "task_history", "taskId": "x"})
		time.Sleep(250 * time.Millisecond)
	}
	if dials() != 1 {
		t.Fatalf("a live socket was dropped (dials %d)", dials())
	}
}

// A dial whose welcome never comes is let go within WelcomeWait and dialled again.
func TestNoWelcomeIsDialledAgain(t *testing.T) {
	slowSteady(t)
	url, dials := probeHome(t, false, func(int, string) bool { return false })
	c := New(Options{URL: url})
	run(t, c)
	if !waitFor(t, 3*time.Second, func() bool { return dials() >= 2 }) {
		t.Fatalf("a dial with no welcome was waited on (dials %d)", dials())
	}
}

// D1068: a probe ends once anything is heard. An ask answered at once on a live socket must not
// swallow the probe of the next ask, made just after while the link died: that one redials too.
func TestAskJustAfterAnAnsweredOneStillProbes(t *testing.T) {
	slowSteady(t)
	ProbeWait = 400 * time.Millisecond
	url, dials := probeHome(t, true, func(dial int, m string) bool { return dial == 1 && strings.Contains(m, "task_index") })
	welcomed := make(chan struct{}, 4)
	c := New(Options{URL: url, OnFrame: func(f protocol.ServerFrame) {
		if f.T == "welcome" {
			welcomed <- struct{}{}
		}
	}})
	run(t, c)
	<-welcomed
	_ = c.Send(map[string]any{"t": "task_history", "taskId": "x"})
	time.Sleep(60 * time.Millisecond) // its pong is in; its probe's timer is still out
	_ = c.Send(map[string]any{"t": "task_index", "taskId": "x"})
	if !waitFor(t, 3*time.Second, func() bool { return dials() >= 2 }) {
		t.Fatalf("the second ask's probe was swallowed by the first (dials %d)", dials())
	}
}

// D1098: a ping the old socket never answered says nothing about the new one. Its age was
// taken for the home's slowest answer, so just after a reconnect a silent socket was waited
// on for up to 45 s instead of ProbeWait.
func TestAPingLostWithTheOldSocketDoesNotSlowTheNewOne(t *testing.T) {
	slowSteady(t)
	url, dials := probeHome(t, true, func(dial int, m string) bool { return dial == 1 && strings.Contains(m, "task_history") })
	c := New(Options{URL: url, OnFrame: func(protocol.ServerFrame) {}})
	run(t, c)
	up := func(n int) bool {
		c.mu.Lock()
		defer c.mu.Unlock()
		return dials() == n && c.conn != nil && c.pings
	}
	if !waitFor(t, 3*time.Second, func() bool { return up(1) }) {
		t.Fatal("never connected")
	}
	ask := map[string]any{"t": "task_history", "taskId": "x"}
	if err := c.Send(ask); err != nil {
		t.Fatal(err)
	}
	if !waitFor(t, 3*time.Second, func() bool { return up(2) }) {
		t.Fatal("the silent socket was not dialled again")
	}
	if err := c.Send(ask); err != nil {
		t.Fatal(err)
	}
	if !waitFor(t, time.Second, func() bool { c.mu.Lock(); defer c.mu.Unlock(); return c.slowest > 0 && c.pingAt.IsZero() }) {
		t.Fatal("no pong on the new socket")
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.slowest > 100*time.Millisecond {
		t.Fatalf("the home answers at once, yet its slowest answer is %v: the old socket's ping was counted", c.slowest)
	}
}

// D1098: a slow window's line tells a silent link from frames that went first.
func TestASlowWindowSaysWhy(t *testing.T) {
	at := time.Now()
	c := &Client{up: at.Add(-2 * time.Second), waits: map[string]*windowWait{"a": {at: at, last: at}, "b": {at: at, last: at}}}
	c.tookLocked(100<<10, at.Add(time.Second))
	c.tookLocked(20<<10, at.Add(9*time.Second))
	if got, want := c.windowCame("a", 20<<10, at.Add(9*time.Second)), "task a: 9s on the socket (up 2s when asked): 100 KB came before its own 20 KB; longest silence 8s; slowest answer lately 0s"; got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}
	if got := c.windowCame("a", 1, at.Add(10*time.Second)); got != "" {
		t.Fatalf("said twice: %s", got)
	}
	if got := c.windowCame("b", 1, at.Add(time.Second)); got != "" {
		t.Fatalf("a quick window is not logged: %s", got)
	}
}

// lateHome says each of frames, every apart, after the first ping on its first socket, and answers
// no ping of that socket itself; later sockets are fine.
func lateHome(t *testing.T, every time.Duration, frames ...string) (url string, dials func() int) {
	var n atomic.Int32
	srv := httptest.NewServer(websocket.Handler(func(ws *websocket.Conn) {
		first := n.Add(1) == 1
		var hello map[string]any
		_ = websocket.JSON.Receive(ws, &hello)
		_ = websocket.JSON.Send(ws, map[string]any{"t": "welcome", "persona": "p", "personaName": "Ducter", "headSeq": 0, "ping": true})
		said := false
		for {
			var m string
			if err := websocket.Message.Receive(ws, &m); err != nil {
				return
			}
			switch {
			case !strings.Contains(m, `"ping"`):
			case !first:
				_ = websocket.JSON.Send(ws, map[string]any{"t": "pong"})
			case !said:
				said = true
				go func() {
					for _, f := range frames {
						time.Sleep(every)
						_ = websocket.Message.Send(ws, f)
					}
				}()
			}
		}
	}))
	t.Cleanup(srv.Close)
	return "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws", func() int { return int(n.Load()) }
}

func welcomedClient(t *testing.T, url string) *Client {
	t.Helper()
	welcomed := make(chan struct{}, 4)
	c := New(Options{URL: url, OnFrame: func(f protocol.ServerFrame) {
		if f.T == "welcome" {
			welcomed <- struct{}{}
		}
	}})
	run(t, c)
	<-welcomed
	time.Sleep(20 * time.Millisecond) // the welcome's ping is noted just after
	return c
}

// D1129: what was on its way when the link died (the rest of the hello's answer, an earlier ask's
// pong) lands after the ask and proves nothing: only the pong of the ask's own ping does.
func TestLateFramesDontEndTheProbe(t *testing.T) {
	slowSteady(t)
	for _, late := range []string{`{"t":"events","events":[]}`, `{"t":"pong"}`} {
		url, dials := lateHome(t, 40*time.Millisecond, late)
		c := welcomedClient(t, url)
		c.Probe()
		c.Probe() // the ask that matters: its own ping is never answered
		if !waitFor(t, 3*time.Second, func() bool { return dials() >= 2 }) {
			t.Fatalf("%s ended the probe of a dead socket (dials %d)", late, dials())
		}
	}
}

// D1129: a socket busy with a long answer is kept: each frame gives the pong behind it more time.
func TestABusySocketIsKept(t *testing.T) {
	slowSteady(t)
	ProbeWait = 700 * time.Millisecond // a frame may come most of this late on a busy machine; together they outlast it
	frames := make([]string, 11)
	for i := range frames {
		frames[i] = `{"t":"events","events":[]}`
	}
	frames[10] = `{"t":"pong"}`
	url, dials := lateHome(t, 100*time.Millisecond, frames...)
	c := welcomedClient(t, url)
	c.Probe()
	time.Sleep(2 * time.Second) // past the last frame and a whole wait after it
	if dials() != 1 {
		t.Fatalf("a socket that was saying things was dialled again (dials %d)", dials())
	}
}
