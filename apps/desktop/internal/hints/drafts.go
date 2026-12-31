package hints

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// #378: what the composers held and the person didn't send yet survives the
// app quitting, updating or crashing: each partner's words, its quotes
// (D737) with their notes and the message it replies to (D236), and each
// task's words. It is the person's own unsent writing on this Mac, so it
// lives in the app's own folder (~/Library/Application Support/Ducter,
// local.SupportDir), never in Ducter's data folder (the home's, which a
// move or a server reads), readable by this user only (0600). The web keeps
// the same in the browser's storage (D543, follow.ts).

// DraftsFile is the file in the app's own folder.
const DraftsFile = "drafts.json"

// The caps: the protocol's for quotes (8, 600 a part, 280 a note), the
// web's for words (20 000) and for how many tasks (50); partners as tasks.
const (
	draftTextMax   = 20_000
	draftQuotesMax = 8
	draftPartMax   = 600
	draftNoteMax   = 280
	draftTasksMax  = 50
)

// KeptQuote is one quote waiting in the composer.
type KeptQuote struct {
	ID     string `json:"id"`
	Seq    int64  `json:"seq"`
	FindID string `json:"findId,omitempty"`
	Part   string `json:"part"`
	Note   string `json:"note,omitempty"`
	From   string `json:"from"`
	Code   bool   `json:"code,omitempty"`
}

// KeptReply is the one message the composer replies to, as its imprint showed it.
type KeptReply struct {
	Seq      int64  `json:"seq"`
	FindID   string `json:"findId,omitempty"`
	From     string `json:"from"`
	Quote    string `json:"quote"`
	Pics     int    `json:"pics,omitempty"`
	Line     bool   `json:"line,omitempty"`
	Ask      int    `json:"ask,omitempty"`
	Subject  string `json:"subject,omitempty"`
	State    string `json:"state,omitempty"`
	CardLine string `json:"cardLine,omitempty"`
}

// KeptCompose is one partner's composer.
type KeptCompose struct {
	Text   string      `json:"text,omitempty"`
	Quotes []KeptQuote `json:"quotes,omitempty"`
	Reply  *KeptReply  `json:"reply,omitempty"`
	// At is when it last changed (RFC 3339): past the cap the oldest go.
	At string `json:"at,omitempty"`
}

// KeptText is one task's composer.
type KeptText struct {
	Text string `json:"text"`
	At   string `json:"at,omitempty"`
}

// KeptLines is one task's quoted lines.
type KeptLines struct {
	Quotes []protocol.LineQuote `json:"quotes"`
	At     string               `json:"at,omitempty"`
}

// KeptEdit is a line of a task's change typed in and not saved (D1285): the
// words and the lines they are for, never the file.
type KeptEdit struct {
	ID     string `json:"id"`
	Path   string `json:"path"`
	From   int    `json:"from"`
	To     int    `json:"to"`
	Before string `json:"before"`
	Text   string `json:"text"`
}

// Drafts is the file.
type Drafts struct {
	Partners map[string]KeptCompose `json:"partners,omitempty"`
	Tasks    map[string]KeptText    `json:"tasks,omitempty"`
	// Lines are the lines of code quoted into each task's composer, with their notes (D1285).
	Lines map[string]KeptLines `json:"lines,omitempty"`
	// Edits are what was typed in place of a task's lines and not saved (D1285).
	Edits map[string][]KeptEdit `json:"edits,omitempty"`
}

// Empty reports whether there is nothing to keep.
func (c KeptCompose) Empty() bool { return c.Text == "" && len(c.Quotes) == 0 && c.Reply == nil }

func clipRunes(s string, n int) string {
	if len(s) <= n {
		return s
	}
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

// newest keeps the n newest keys by their At.
func newest(at map[string]string, n int) map[string]bool {
	keys := make([]string, 0, len(at))
	for k := range at {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		if at[keys[i]] != at[keys[j]] {
			return at[keys[i]] > at[keys[j]]
		}
		return keys[i] < keys[j]
	})
	keep := map[string]bool{}
	for i, k := range keys {
		if i < n {
			keep[k] = true
		}
	}
	return keep
}

// Clean drops what is empty or unreadable and holds everything to its cap.
func (d Drafts) Clean() Drafts {
	out := Drafts{}
	at := map[string]string{}
	for id, c := range d.Partners {
		c.Text = clipRunes(c.Text, draftTextMax)
		var qs []KeptQuote
		for _, q := range c.Quotes {
			if q.ID == "" || q.Seq <= 0 || q.Part == "" || (q.From != "you" && q.From != "partner") || len(qs) >= draftQuotesMax {
				continue
			}
			q.Part, q.Note = clipRunes(q.Part, draftPartMax), clipRunes(q.Note, draftNoteMax)
			qs = append(qs, q)
		}
		c.Quotes = qs
		if c.Reply != nil && (c.Reply.Seq <= 0 || (c.Reply.From != "you" && c.Reply.From != "partner")) {
			c.Reply = nil
		}
		if id == "" || c.Empty() {
			continue
		}
		if out.Partners == nil {
			out.Partners = map[string]KeptCompose{}
		}
		out.Partners[id], at[id] = c, c.At
	}
	keep := newest(at, draftTasksMax)
	for id := range out.Partners {
		if !keep[id] {
			delete(out.Partners, id)
		}
	}
	at = map[string]string{}
	for id, t := range d.Tasks {
		if id == "" || t.Text == "" {
			continue
		}
		t.Text = clipRunes(t.Text, draftTextMax)
		if out.Tasks == nil {
			out.Tasks = map[string]KeptText{}
		}
		out.Tasks[id], at[id] = t, t.At
	}
	keep = newest(at, draftTasksMax)
	for id := range out.Tasks {
		if !keep[id] {
			delete(out.Tasks, id)
		}
	}
	at = map[string]string{}
	for id, l := range d.Lines {
		var qs []protocol.LineQuote
		for _, q := range l.Quotes {
			if q.ID == "" || q.Lines.Path == "" || q.Part == "" || (q.Lines.Side != "old" && q.Lines.Side != "new") || q.Lines.From < 1 || q.Lines.To < q.Lines.From || len(qs) >= protocol.QuotesMax {
				continue
			}
			q.Note = clipRunes(q.Note, protocol.QuoteNoteMax)
			qs = append(qs, q)
		}
		if id == "" || len(qs) == 0 {
			continue
		}
		if out.Lines == nil {
			out.Lines = map[string]KeptLines{}
		}
		out.Lines[id], at[id] = KeptLines{Quotes: qs, At: l.At}, l.At
	}
	keep = newest(at, draftTasksMax)
	for id := range out.Lines {
		if !keep[id] {
			delete(out.Lines, id)
		}
	}
	for id, es := range d.Edits {
		var ok []KeptEdit
		for _, e := range es {
			if e.ID != "" && e.Path != "" && e.From >= 1 && e.To >= e.From && len(e.Text)+len(e.Before) <= 64*1024 && len(ok) < 10 {
				ok = append(ok, e)
			}
		}
		if id != "" && len(ok) > 0 && len(out.Edits) < draftTasksMax {
			if out.Edits == nil {
				out.Edits = map[string][]KeptEdit{}
			}
			out.Edits[id] = ok
		}
	}
	return out
}

// ReadDrafts reads what dir keeps; nothing when there is no file or it
// can't be read (a draft is never worth a failed launch).
func ReadDrafts(dir string) Drafts {
	if dir == "" {
		return Drafts{}
	}
	b, err := os.ReadFile(filepath.Join(dir, DraftsFile))
	if err != nil {
		return Drafts{}
	}
	var d Drafts
	if json.Unmarshal(b, &d) != nil {
		return Drafts{}
	}
	return d.Clean()
}

// WriteDrafts keeps d in dir, for this user only; nothing to keep removes
// the file, so a sent or cleared draft never comes back.
func WriteDrafts(dir string, d Drafts) error {
	if dir == "" {
		return nil
	}
	d = d.Clean()
	path := filepath.Join(dir, DraftsFile)
	if len(d.Partners) == 0 && len(d.Tasks) == 0 && len(d.Lines) == 0 && len(d.Edits) == 0 {
		if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
			return err
		}
		return nil
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	b, err := json.Marshal(d)
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, append(b, '\n'), 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
