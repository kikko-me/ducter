// Package move is the app's half of D1211's one door (`/move`, packages/protocol/src/arrive.ts):
// where a data folder stands in a move, asked of whoever answers its port (the running Ducter, or
// the stand-in while it may not run), and one verb at a time. It decides nothing: a state is what the
// door said last, and it is kept through a silence, because the port goes quiet for a moment each time
// one of them takes over from the other.
package move

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// Path is the door.
const Path = "/move"

// Redo is something to sign in to again: an agent's id, "github" or "mem".
type Redo struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Copy is a backup file in this Ducter's folder.
type Copy struct {
	Name  string `json:"name"`
	Bytes int64  `json:"bytes"`
	At    string `json:"at"`
}

// Arriving is the new computer: choose, looking, found, waiting, connected,
// receiving, checking, received, starting, arrived.
type Arriving struct {
	At      string `json:"at"`
	Fresh   bool   `json:"fresh"`
	Copies  []Copy `json:"copies"`
	Address string `json:"address"`
	Code    string `json:"code"`
	Until   string `json:"until"`
	Got     int64  `json:"got"`
	Size    int64  `json:"size"`
	From    string `json:"from"`
	AsOf    string `json:"asOf"`
	Entries int64  `json:"entries"`
	Copy    bool   `json:"copy"`
	Redo    []Redo `json:"redo"`
	// From a backup (D1212): the places one may be in, the one being looked through (Asks: this Mac may be
	// showing its own question about it), and what was found there, the newest first.
	Places  []protocol.PlaceOffer `json:"places,omitempty"`
	Place   *protocol.BackupPlace `json:"place,omitempty"`
	Asks    bool                  `json:"asks,omitempty"`
	Backups []protocol.BackupDay  `json:"backups,omitempty"`
	// More: other folders in that place which the same passphrase opens.
	More []protocol.FoundBackups `json:"more,omitempty"`
	// Unread: a newer one is there and can't be read, about when. Without: what couldn't be brought back.
	Unread  string          `json:"unread,omitempty"`
	Without *protocol.Some  `json:"without,omitempty"`
	Older   *protocol.Older `json:"older,omitempty"`
	// Missing: the stretches of entries that couldn't be.
	Missing []protocol.Missing `json:"missing,omitempty"`
	// Came lies in "From the backup". Aside: what this computer had before, kept. Damaged: nobody knows what is missing.
	Came    *protocol.Came `json:"came,omitempty"`
	Aside   *Aside         `json:"aside,omitempty"`
	Damaged bool           `json:"damaged,omitempty"`
	// Whole: the home's own record says that nothing is. No page says so without it.
	Whole bool `json:"whole,omitempty"`
}

// Leaving is the old computer: idle, finishing, packing, sending, checking,
// held, gone.
type Leaving struct {
	At      string   `json:"at"`
	Running []string `json:"running"`
	Sent    int64    `json:"sent"`
	Size    int64    `json:"size"`
	Quiet   bool     `json:"quiet"`
	Address string   `json:"address"`
	Taken   bool     `json:"taken"`
	Code    string   `json:"code"`
	Since   string   `json:"since"`
}

// Broke is what ended the last try.
type Broke struct {
	// Here: the room is missing on the computer asked, not on the other (no_space).
	Here    bool     `json:"here"`
	Why     string   `json:"why"`
	Need    int64    `json:"need"`
	Free    int64    `json:"free"`
	Version string   `json:"version"`
	Address string   `json:"address"`
	Tasks   []string `json:"tasks"`
	// Place: from a backup, the place it is about.
	Place *protocol.BackupPlace `json:"place,omitempty"`
}

// View is the door's answer; exactly one of Arriving and Leaving.
type View struct {
	Arriving *Arriving `json:"arriving"`
	Leaving  *Leaving  `json:"leaving"`
	Broke    *Broke    `json:"broke"`
}

// Verb is one thing asked of it.
type Verb struct {
	Do         string `json:"do"`
	Address    string `json:"address,omitempty"`
	Code       string `json:"code,omitempty"`
	Name       string `json:"name,omitempty"`
	Passphrase string `json:"passphrase,omitempty"`
	// From a backup: look in Place, then bring one of what was found.
	Place *protocol.PlacePick `json:"place,omitempty"`
	ID    string              `json:"id,omitempty"`
}

// Arrive and Leave are the state's name on each side, "" for the other side.
func (v View) Arrive() string {
	if v.Arriving != nil {
		return v.Arriving.At
	}
	return ""
}

func (v View) Leave() string {
	if v.Leaving != nil {
		return v.Leaving.At
	}
	return ""
}

// UnderWay: something moves by itself, or is about to: the door is asked often.
func (v View) UnderWay() bool {
	switch v.Arrive() {
	case "looking", "waiting", "connected", "receiving", "checking", "received", "starting":
		return true
	}
	switch v.Leave() {
	case "finishing", "packing", "sending", "checking":
		return true
	case "gone":
		return !v.Leaving.Taken
	}
	return false
}

// Busy: files are being written; nothing here may be swapped or restarted meanwhile.
func (v View) Busy() bool {
	switch v.Arrive() {
	case "connected", "receiving", "checking", "received", "starting":
		return true
	}
	switch v.Leave() {
	case "finishing", "packing", "sending", "checking":
		return true
	}
	return false
}

// State is what is known now.
type State struct {
	View View
	// Known: a door answered once. Without it there is nothing to show (an older Ducter has no door).
	Known bool
	// Sending: a verb is on its way.
	Sending bool
	// Unsent: the last verb never got an answer.
	Unsent bool
	// QuietSince: when the door last stopped answering; zero while it answers.
	QuietSince time.Time
}

// Client asks one door: one request at a time, so an answer to an older
// question never replaces a newer one's.
type Client struct {
	// Target is the door's base and token now ("" token on this Mac's own port).
	Target func() (base, token string)
	// Changed is called after an answer that says something new, off the UI thread.
	Changed func()
	HTTP    *http.Client

	mu      sync.Mutex
	st      State
	asked   []Verb
	watch   bool
	fails   int
	base    string
	wake    chan struct{}
	nowFunc func() time.Time
}

// New is a client of the door Target names; Run asks it.
func New(target func() (string, string), changed func()) *Client {
	return &Client{Target: target, Changed: changed, HTTP: &http.Client{}, wake: make(chan struct{}, 1), nowFunc: time.Now}
}

// State is what is known now.
func (c *Client) State() State {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.st
}

// Do asks for one verb. A second while one is on its way is dropped: a
// double click is one click.
func (c *Client) Do(v Verb) {
	c.mu.Lock()
	if c.st.Sending {
		c.mu.Unlock()
		return
	}
	c.st.Sending, c.st.Unsent = true, false
	c.asked = append(c.asked, v)
	c.mu.Unlock()
	c.Nudge()
}

// Watch says somebody is looking (a page of the move is open, or the link
// to the home is down): then it is asked now and then even at rest.
func (c *Client) Watch(on bool) {
	c.mu.Lock()
	was := c.watch
	c.watch = on
	c.mu.Unlock()
	if on && !was {
		c.Nudge()
	}
}

// Nudge asks at once.
func (c *Client) Nudge() {
	select {
	case c.wake <- struct{}{}:
	default:
	}
}

// Every is how long until the next question: often while something moves,
// now and then while somebody looks, never otherwise (0).
func Every(st State, watch bool, fails int) time.Duration {
	if fails > 0 {
		if !watch && !st.View.UnderWay() && !st.View.Busy() {
			return 0
		}
		// The port changes hands in a second or two; a computer that is off takes longer.
		d := 300 * time.Millisecond << min(fails-1, 4)
		return min(d, 4*time.Second)
	}
	switch {
	case st.View.Arrive() == "waiting":
		return time.Second
	case st.View.UnderWay():
		return 600 * time.Millisecond
	case watch, st.View.Leave() == "held", st.View.Leave() == "gone", st.View.Arrive() == "choose", st.View.Arrive() == "found", st.View.Arrive() == "arrived":
		return 4 * time.Second
	}
	return 0
}

// Run asks until ctx ends.
func (c *Client) Run(ctx context.Context) {
	for {
		c.Ask(ctx)
		c.mu.Lock()
		wait, more := Every(c.st, c.watch, c.fails), len(c.asked) > 0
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
		if ctx.Err() != nil {
			return
		}
	}
}

// errNoDoor: something answers there, and it has no door (an older Ducter, another program).
var errNoDoor = errors.New("no /move there")

// Ask asks once: the verb that waits, else where it stands.
func (c *Client) Ask(ctx context.Context) State {
	c.mu.Lock()
	var verb *Verb
	if len(c.asked) > 0 {
		v := c.asked[0]
		verb, c.asked = &v, c.asked[1:]
	}
	c.mu.Unlock()
	base, token := c.Target()
	v, err := ask(ctx, c.HTTP, base, token, verb)
	c.mu.Lock()
	before := c.st
	if base != c.base { // another Ducter's: what the last one said is not about this one
		if c.base != "" {
			c.st = State{Sending: before.Sending}
		}
		c.base = base
	}
	if verb != nil {
		c.st.Sending, c.st.Unsent = false, err != nil
	}
	switch {
	case err == nil:
		c.st.View, c.st.Known, c.st.QuietSince, c.fails = v, true, time.Time{}, 0
	case errors.Is(err, errNoDoor):
		if c.fails++; c.fails > 3 {
			c.st.View, c.st.Known = View{}, false
		}
	default:
		c.fails++
		if c.st.QuietSince.IsZero() {
			c.st.QuietSince = c.nowFunc()
		}
	}
	st := c.st
	c.mu.Unlock()
	if c.Changed != nil && !sameState(before, st) {
		c.Changed()
	}
	return st
}

func sameState(a, b State) bool {
	if a.Known != b.Known || a.Sending != b.Sending || a.Unsent != b.Unsent || a.QuietSince != b.QuietSince {
		return false
	}
	x, _ := json.Marshal(a.View)
	y, _ := json.Marshal(b.View)
	return bytes.Equal(x, y)
}

func ask(ctx context.Context, hc *http.Client, base, token string, verb *Verb) (View, error) {
	var out View
	if base == "" {
		return out, errNoDoor
	}
	// A verb is answered once it has done its first step: a send, once the new computer has.
	wait := 8 * time.Second
	if verb != nil {
		wait = 70 * time.Second
	}
	ctx, cancel := context.WithTimeout(ctx, wait)
	defer cancel()
	method, body := "GET", io.Reader(nil)
	if verb != nil {
		b, _ := json.Marshal(verb)
		method, body = "POST", bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimSuffix(base, "/")+Path, body)
	if err != nil {
		return out, err
	}
	if verb != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := hc.Do(req)
	if err != nil {
		return out, err
	}
	defer res.Body.Close()
	switch {
	case res.StatusCode == http.StatusNotFound, res.StatusCode == http.StatusMethodNotAllowed,
		res.StatusCode == http.StatusUnauthorized, res.StatusCode == http.StatusForbidden:
		return out, errNoDoor
	case res.StatusCode != http.StatusOK:
		return out, fmt.Errorf("move: %s", res.Status)
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&out); err != nil {
		return View{}, errNoDoor
	}
	if (out.Arriving == nil) == (out.Leaving == nil) {
		return View{}, errNoDoor
	}
	return out, nil
}

// Local is this Mac's own door.
func Local(port int) string { return fmt.Sprintf("http://127.0.0.1:%d", port) }

// NewHere: nothing of a Ducter is in this folder yet, so the first page is the two choices.
func NewHere(dataDir string) bool {
	for _, f := range []string{"ducter.db", "persona.json", "settings.json", "worker.json", "move-gone.json", "move-held.json", "move-receiving.json", "move-arrived.json"} {
		if _, err := os.Stat(filepath.Join(dataDir, f)); err == nil {
			return false
		}
	}
	return true
}

// Away: this folder is being sent, or let go of, or waits to be let in: what starts on its port is the
// stand-in, which needs no AI agent and no name.
func Away(dataDir string) bool {
	for _, f := range []string{"move-gone.json", "move-held.json", "move-receiving.json"} {
		if _, err := os.Stat(filepath.Join(dataDir, f)); err == nil {
			return true
		}
	}
	return false
}

// Gone: this folder's Ducter moved to another computer and was let go of here.
func Gone(dataDir string) bool {
	_, err := os.Stat(filepath.Join(dataDir, "move-gone.json"))
	return err == nil
}

// PassFile is what the old home leaves for its own app: this computer's place in the moved Ducter's
// device list, in the saved connection's shape.
const PassFile = "move-app.json"

// ReadPass reads it into out; false when there is none.
func ReadPass(dataDir string, out any) bool {
	b, err := os.ReadFile(filepath.Join(dataDir, PassFile))
	return err == nil && json.Unmarshal(b, out) == nil
}

// ---------- the plan ----------

// Item is one thing of the plan, in the person's language.
type Item struct {
	ID     string         `json:"id"`
	What   string         `json:"what"`
	Detail string         `json:"detail"`
	Bytes  int64          `json:"bytes"`
	Vars   map[string]any `json:"vars"`
}

// Work is one task under way: what becomes of it.
type Work struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Line  string `json:"line"`
}

// Plan is `ducter move --plan --json`.
type Plan struct {
	OK     bool   `json:"ok"`
	Goes   []Item `json:"goes"`
	Redo   []Item `json:"redo"`
	Follow []Item `json:"follow"`
	Work   []Work `json:"work"`
	Stays  []Item `json:"stays"`
	Risks  []Item `json:"risks"`
	Stops  []Item `json:"stops"`
	Bytes  int64  `json:"bytes"`
}

// Has reports whether an item of that id is in the list.
func Has(list []Item, id string) bool {
	for _, i := range list {
		if i.ID == id {
			return true
		}
	}
	return false
}

// Aside is what the new computer had already, kept as it was in the folder At. What: "talk", "saved", "files", "settings".
type Aside struct {
	At   string   `json:"at"`
	What []string `json:"what"`
}
