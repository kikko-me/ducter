package backup

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// door is a home's /backup: its view, what it was told, and how it answers now.
type door struct {
	mu   sync.Mutex
	view protocol.BackupView
	said []protocol.BackupVerb
	auth string
	// status answers without a view when set; lose takes a verb and drops the connection.
	status int
	lose   bool
	on     func(*door, protocol.BackupVerb)
}

func (d *door) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.auth = r.Header.Get("Authorization")
	if d.status != 0 || r.URL.Path != protocol.BackupPath {
		http.Error(w, "no", max(d.status, 404))
		return
	}
	if r.Method == http.MethodPost {
		var v protocol.BackupVerb
		_ = json.NewDecoder(r.Body).Decode(&v)
		d.said = append(d.said, v)
		if d.on != nil {
			d.on(d, v)
		}
		if d.lose {
			panic(http.ErrAbortHandler)
		}
	}
	_ = json.NewEncoder(w).Encode(d.view)
}

func start(t *testing.T, d *door) (*Client, *time.Time) {
	srv := httptest.NewServer(d)
	t.Cleanup(srv.Close)
	now := time.Date(2026, 12, 28, 9, 0, 0, 0, time.UTC)
	c := New(func() (string, string) { return srv.URL, "made-up" }, nil)
	c.Now = func() time.Time { return now }
	return c, &now
}

func on(last string) protocol.BackupView {
	return protocol.BackupView{Backup: protocol.Backing{At: "on", Last: &protocol.Backed{At: last}}}
}

func TestLookAndVerb(t *testing.T) {
	d := &door{view: protocol.BackupView{Backup: protocol.Backing{At: "off"}}}
	d.on = func(d *door, v protocol.BackupVerb) { d.view.Backup.At = "checking" }
	c, _ := start(t, d)
	if st := c.Ask(context.Background()); !st.Known || st.View.Backup.At != "off" || d.auth != "Bearer made-up" {
		t.Fatalf("known %v, at %q, auth %q", st.Known, st.View.Backup.At, d.auth)
	}
	c.Do(protocol.BackupVerb{Do: "use", Place: &protocol.PlacePick{Offer: "disk"}})
	c.Do(protocol.BackupVerb{Do: "stop"}) // one at a time
	if c.State().Doing != "use" {
		t.Fatalf("doing %q", c.State().Doing)
	}
	st := c.Ask(context.Background())
	if st.Doing != "" || st.Missed != "" || st.View.Backup.At != "checking" || len(d.said) != 1 || d.said[0].Place.Offer != "disk" {
		t.Fatalf("%+v said %+v", st, d.said)
	}
}

func TestOlderHomeHasNoDoor(t *testing.T) {
	d := &door{status: 404}
	c, _ := start(t, d)
	c.Watch(true)
	if st := c.Ask(context.Background()); st.Known || !c.none {
		t.Fatal("a door that isn't there")
	}
	d.status = 0 // updated since: the next time somebody opens the page
	d.view = on("2026-12-28T03:12:00Z")
	c.Nudge()
	if c.none || !c.Ask(context.Background()).Known {
		t.Error("never asked again")
	}
}

// Nobody answers: what was known stays, with since when. A verb whose answer was lost is read off the view.
func TestQuietAndMissed(t *testing.T) {
	d := &door{view: on("2026-12-28T03:12:00Z")}
	c, now := start(t, d)
	c.Ask(context.Background())
	since := *now
	d.status = 502
	for range 3 {
		st := c.Ask(context.Background())
		if !st.Known || st.View.Backup.At != "on" || !st.QuietSince.Equal(since) {
			t.Fatalf("%+v since %v", st, st.QuietSince)
		}
		*now = now.Add(3 * time.Second)
	}
	c.Do(protocol.BackupVerb{Do: "stop"})
	if st := c.Ask(context.Background()); st.Missed != "stop" || st.Doing != "" {
		t.Fatalf("missed %q doing %q", st.Missed, st.Doing)
	}
	d.status, d.lose = 0, true
	d.on = func(d *door, v protocol.BackupVerb) { d.view.Backup = protocol.Backing{At: "off"} }
	c.Do(protocol.BackupVerb{Do: "stop"})
	if st := c.Ask(context.Background()); st.Missed != "" || st.View.Backup.At != "off" || !st.QuietSince.IsZero() {
		t.Fatalf("missed %q at %q", st.Missed, st.View.Backup.At)
	}
	d.on = nil
	c.Do(protocol.BackupVerb{Do: "use"})
	if st := c.Ask(context.Background()); st.Missed != "use" {
		t.Error("a verb that changed nothing passed for heard")
	}
}

// Back up now stays at work until its backup is there, or ten seconds with nothing going.
func TestMaking(t *testing.T) {
	d := &door{view: on("2026-12-28T03:12:00Z")}
	c, now := start(t, d)
	c.Ask(context.Background())
	c.Do(protocol.BackupVerb{Do: "now"})
	if !c.Ask(context.Background()).Making {
		t.Fatal("the button is free at once")
	}
	d.view.Backup.Going = &protocol.BackupGoing{Done: 1, Size: 2}
	*now = now.Add(9 * time.Second)
	c.Ask(context.Background())
	*now = now.Add(9 * time.Second)
	if !c.Ask(context.Background()).Making {
		t.Fatal("free while it goes")
	}
	d.view = on("2026-12-28T09:00:18Z")
	if c.Ask(context.Background()).Making {
		t.Fatal("made, and still at work")
	}
	c.Do(protocol.BackupVerb{Do: "now"})
	c.Ask(context.Background())
	*now = now.Add(11 * time.Second)
	if c.Ask(context.Background()).Making {
		t.Error("at work for ever")
	}
}

// Another home: nothing of the first one's stays, and a verb meant for it isn't said to the other.
func TestAnotherHome(t *testing.T) {
	a := &door{view: protocol.BackupView{Backup: protocol.Backing{At: "passphrase", Passphrase: "AAAA-BBBB-CCCC-DDDD"}}}
	b := &door{status: 404}
	c, _ := start(t, a)
	c.Ask(context.Background())
	srv := httptest.NewServer(b)
	defer srv.Close()
	c.Do(protocol.BackupVerb{Do: "stop"})
	c.Target = func() (string, string) { return srv.URL, "" }
	if st := c.Ask(context.Background()); st.Known || st.View.Backup.Passphrase != "" || st.Missed != "stop" || len(b.said) != 0 {
		t.Errorf("known %v missed %q said %d", st.Known, st.Missed, len(b.said))
	}
}

func TestEvery(t *testing.T) {
	at := func(b protocol.Backing) State { return State{Known: true, View: protocol.BackupView{Backup: b}} }
	for i, x := range []struct {
		st    State
		watch bool
		none  bool
		tries int
		want  time.Duration
	}{
		{at(protocol.Backing{At: "on"}), false, false, 0, 0},
		{at(protocol.Backing{At: "on"}), true, true, 0, 0},
		{at(protocol.Backing{At: "on"}), true, false, 0, everyStill},
		{at(protocol.Backing{At: "on", Going: &protocol.BackupGoing{}}), true, false, 0, everyGoing},
		{at(protocol.Backing{At: "checking"}), true, false, 0, everyGoing},
		{at(protocol.Backing{At: "first"}), true, false, 0, everyGoing},
		{at(protocol.Backing{At: "first", Trouble: &protocol.BackupTrouble{}}), true, false, 0, everyStill},
		{at(protocol.Backing{At: "on"}), true, false, 1, time.Second},
		{at(protocol.Backing{At: "on"}), true, false, 9, everyStill},
	} {
		if got := Every(x.st, x.watch, x.none, x.tries); got != x.want {
			t.Errorf("%d: %v, want %v", i, got, x.want)
		}
	}
}

// Run hears a verb while a slow look is out, and stops with its context.
func TestRun(t *testing.T) {
	d := &door{view: on("2026-12-28T03:12:00Z")}
	c, _ := start(t, d)
	heard := make(chan struct{}, 8)
	c.Changed = func() { heard <- struct{}{} }
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { c.Run(ctx); close(done) }()
	<-heard
	d.mu.Lock()
	d.on = func(d *door, v protocol.BackupVerb) { d.view.Backup.At = "off" }
	d.mu.Unlock()
	c.Do(protocol.BackupVerb{Do: "stop"})
	for c.State().View.Backup.At != "off" {
		<-heard
	}
	stop()
	<-done
}

// A state printed by mistake says nothing of what it holds.
func TestNeverPrinted(t *testing.T) {
	st := State{View: protocol.BackupView{Backup: protocol.Backing{At: "passphrase", Passphrase: "AAAA-BBBB-CCCC-DDDD"}}}
	for _, f := range []string{"%v", "%+v", "%s"} {
		if strings.Contains(fmt.Sprintf(f, st), "AAAA") {
			t.Errorf("%s shows the passphrase", f)
		}
	}
}
