// Package backup is the app's one way to a home's `/backup` door (D1212, packages/protocol/src/backup.ts), as
// the web's backup-client.ts is: it asks and tells, the door decides. One request at a time: a verb takes the
// place of a look that is still out. It looks while somebody is looking, faster while something is under way.
// Nothing it hears or says is logged or kept in a file: a view may hold the passphrase, a verb the bucket's key.
package backup

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"reflect"
	"strings"
	"sync"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

const (
	everyGoing = 700 * time.Millisecond
	everyStill = 8 * time.Second
	lookWait   = 8 * time.Second
	verbWait   = 30 * time.Second
	// QuietAfter is how long nobody has answered before the page says so.
	QuietAfter = 6 * time.Second
	// makingFor is how long a backup asked for now is waited for before its button is free again.
	makingFor = 10 * time.Second
)

// State is what is known now.
type State struct {
	View protocol.BackupView
	// Known: this home has the door and answered. Without it there is nothing to show.
	Known bool
	// Doing is the verb on its way, Missed the last one that didn't arrive.
	Doing, Missed string
	// Making: Back up now was heard, and the backup it makes isn't there yet.
	Making bool
	// QuietSince: when it last stopped answering; zero while it answers.
	QuietSince time.Time
}

func (s State) last() string {
	if u := s.View.Backup.Up; u != nil && u.At == "here" {
		return u.Of // made, and still on its way up
	}
	if l := s.View.Backup.Last; s.View.Backup.At == "on" && l != nil {
		return l.At
	}
	return ""
}

// Client asks one door.
type Client struct {
	// Target is the home's base and token now ("" token on this Mac's own port).
	Target  func() (base, token string)
	Changed func()
	HTTP    *http.Client
	Now     func() time.Time

	mu      sync.Mutex
	st      State
	verb    *protocol.BackupVerb
	stop    context.CancelFunc // the look that is out
	watch   bool
	none    bool // no such door there: an older Ducter
	tries   int
	base    string
	madeWas string
	madeBy  time.Time
	wake    chan struct{}
}

// New is a client of the home Target names; Run asks it.
func New(target func() (string, string), changed func()) *Client {
	return &Client{Target: target, Changed: changed, HTTP: &http.Client{}, Now: time.Now, wake: make(chan struct{}, 1)}
}

func (c *Client) State() State {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.st
}

// Do says one verb. A second while one is on its way is dropped: a double click is one click.
func (c *Client) Do(v protocol.BackupVerb) {
	c.mu.Lock()
	if c.st.Doing != "" {
		c.mu.Unlock()
		return
	}
	c.st.Doing, c.st.Missed, c.verb = v.Do, "", &v
	if c.stop != nil {
		c.stop()
	}
	c.mu.Unlock()
	c.nudge()
}

// Watch says somebody is looking: the row or the page is open.
func (c *Client) Watch(on bool) {
	c.mu.Lock()
	was := c.watch
	c.watch = on
	c.mu.Unlock()
	if on && !was {
		c.Nudge()
	}
}

// Nudge looks at once, also where there was no such door the last time.
func (c *Client) Nudge() {
	c.mu.Lock()
	c.none = false
	c.mu.Unlock()
	c.nudge()
}

func (c *Client) nudge() {
	select {
	case c.wake <- struct{}{}:
	default:
	}
}

// Every is how long until the next look, 0 for none.
func Every(st State, watch, none bool, tries int) time.Duration {
	if !watch || none {
		return 0
	}
	if tries > 0 {
		return min(everyStill, time.Second<<min(tries-1, 4))
	}
	b := st.View.Backup
	switch {
	case !st.Known, st.Making, st.View.Again != nil && st.View.Again.At == "asking", b.At == "checking", b.At == "first" && b.Trouble == nil && b.Up == nil, b.Going != nil:
		return everyGoing
	}
	return everyStill
}

// Run asks until ctx ends.
func (c *Client) Run(ctx context.Context) {
	for ctx.Err() == nil {
		c.Ask(ctx)
		c.mu.Lock()
		wait, more := Every(c.st, c.watch, c.none, c.tries), c.verb != nil
		c.mu.Unlock()
		if more {
			continue
		}
		var after <-chan time.Time
		var t *time.Timer
		if wait > 0 {
			t = time.NewTimer(wait)
			after = t.C
		}
		select {
		case <-ctx.Done():
		case <-c.wake:
		case <-after:
		}
		if t != nil {
			t.Stop()
		}
	}
}

// Ask asks once: the verb that waits, else where backups stand.
func (c *Client) Ask(ctx context.Context) State {
	base, token := c.Target()
	c.mu.Lock()
	verb := c.verb
	c.verb = nil
	before := c.st
	if base != c.base { // another Ducter's: its backups, its passphrase and its verb are not this one's
		was := c.base
		c.st, c.base, c.none, c.tries, c.madeBy = State{}, base, false, 0, time.Time{}
		if verb != nil && was == "" {
			c.st.Doing = verb.Do
		} else if verb != nil {
			c.st.Missed, verb = verb.Do, nil
		}
	}
	lookCtx, stop := context.WithCancel(ctx)
	defer stop()
	if verb == nil {
		c.stop = stop
	}
	c.mu.Unlock()

	v, status := c.ask(lookCtx, base, token, verb)
	heard := v != nil
	if verb != nil && !heard {
		// It may have arrived with its answer lost: the view says. Only then is it said as missed.
		if v, status = c.ask(ctx, base, token, nil); v != nil {
			heard = !reflect.DeepEqual(*v, before.View)
		}
	}

	c.mu.Lock()
	c.stop = nil
	if verb == nil && c.verb != nil {
		c.mu.Unlock()
		return before // a verb took this look's place: what it heard is older
	}
	now := c.Now()
	switch {
	case v != nil:
		c.st.View, c.st.Known, c.st.QuietSince, c.tries, c.none = *v, true, time.Time{}, 0, false
	case !c.st.Known && status != 0:
		c.none = true
	default:
		c.tries++
		if c.st.QuietSince.IsZero() {
			c.st.QuietSince = now
		}
	}
	if verb != nil {
		c.st.Doing = ""
		if !heard {
			c.st.Missed = verb.Do
		} else if verb.Do == "now" && c.st.last() == before.last() {
			c.madeWas, c.madeBy = before.last(), now.Add(makingFor)
		}
	}
	if b := c.st.View.Backup; !c.madeBy.IsZero() {
		switch {
		case c.st.last() != c.madeWas, b.At != "on" && b.At != "first":
			c.madeBy = time.Time{}
		case b.Going != nil:
			c.madeBy = now.Add(makingFor)
		case !now.Before(c.madeBy):
			c.madeBy = time.Time{}
		}
	}
	c.st.Making = !c.madeBy.IsZero()
	st := c.st
	c.mu.Unlock()
	if c.Changed != nil && !reflect.DeepEqual(before, st) {
		c.Changed()
	}
	return st
}

// ask is one request; the status is 0 when nobody answered, and the view nil when what answered is no door.
func (c *Client) ask(ctx context.Context, base, token string, verb *protocol.BackupVerb) (*protocol.BackupView, int) {
	if base == "" {
		return nil, 0
	}
	wait, method, body := lookWait, "GET", io.Reader(nil)
	if verb != nil {
		b, err := json.Marshal(verb)
		if err != nil {
			return nil, 0
		}
		wait, method, body = verbWait, "POST", bytes.NewReader(b)
	}
	ctx, cancel := context.WithTimeout(ctx, wait)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimSuffix(base, "/")+protocol.BackupPath, body)
	if err != nil {
		return nil, 0
	}
	if verb != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, 0
	}
	defer res.Body.Close()
	var v protocol.BackupView
	if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&v) != nil || v.Backup.At == "" {
		return nil, res.StatusCode
	}
	return &v, res.StatusCode
}

// String never says what is in a view.
func (s State) String() string { return "backup:" + s.View.Backup.At }
