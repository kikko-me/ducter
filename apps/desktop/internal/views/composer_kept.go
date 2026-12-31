package views

import (
	"slices"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// #378: a person mid-reply never loses what they wrote. What the composers
// hold and nobody sent (each partner's words, its quotes with their notes
// and the message it replies to, each task's words) is kept in the app's
// own folder on this Mac (hints.WriteDrafts) and comes back at the next
// launch, as the web's do in the browser (D543). Nothing to learn and
// nothing shown: the composer is simply as it was left.
//
// It is watched, not hooked: every frame compares what the composers hold
// with what was last seen (cheap: the strings are the same ones until
// something is typed), so every way words get in (typing, voice, a prefill,
// a quote, a reply) is kept without each one remembering to. A change is
// written draftsWait after the last one (typing doesn't write per key);
// something taken away (sent, cleared, a quote removed) is written at once,
// so it never comes back; a quit writes what waits.
//
// A message past the Log's head can't be in it (the Log started over, or
// this Mac now talks to another Ducter): a quote or reply naming one goes
// quietly at the welcome (dropGoneDrafts). The home also drops a quote that
// names nothing in this conversation and logs a reply to a message it can't
// find as a plain one, so nothing stale ever reaches the partner. Words that
// look like a key (LooksSecret) are held in memory only, never written down.

// draftsWait is how long typing rests before what it changed is written.
const draftsWait = 400 * time.Millisecond

// composeDraft is one partner's composer.
type composeDraft struct {
	text   string
	quotes []quoteDraft
	reply  *replyTo
}

func (c composeDraft) empty() bool { return c.text == "" && len(c.quotes) == 0 && c.reply == nil }

func (c composeDraft) same(o composeDraft) bool {
	if c.text != o.text || len(c.quotes) != len(o.quotes) || (c.reply == nil) != (o.reply == nil) {
		return false
	}
	if c.reply != nil && *c.reply != *o.reply {
		return false
	}
	for i := range c.quotes {
		if c.quotes[i] != o.quotes[i] {
			return false
		}
	}
	return true
}

// draftsSnap is every composer at one moment.
type draftsSnap struct {
	partners map[string]composeDraft
	tasks    map[string]string
	lines    map[string][]protocol.LineQuote
	edits    map[string][]hints.KeptEdit // D1285
}

// draftKeep is what was last seen and kept.
type draftKeep struct {
	last      draftsSnap
	seen      bool
	dirty     bool
	changedAt time.Time
	// away are the partners whose composer was kept but whose conversation
	// this window hasn't held yet; keepShown brings one in on a switch.
	away map[string]composeDraft
	// at is when each composer last changed ("p:" partner, "t:" task), so
	// past the cap the oldest go.
	at map[string]time.Time
}

// held is a composer as it stands, copied: a quote's note is typed into in
// place, so the snap never shares its list or its reply.
func held(text string, qs []quoteDraft, r *replyTo) composeDraft {
	c := composeDraft{text: text}
	if len(qs) > 0 {
		c.quotes = append([]quoteDraft(nil), qs...)
	}
	if r != nil {
		v := *r
		c.reply = &v
	}
	return c
}

// snapDrafts reads every composer: the shown partner's, the partners held
// aside, the ones kept and not shown yet, and every task's.
func (a *App) snapDrafts() draftsSnap {
	s := draftsSnap{partners: map[string]composeDraft{}, tasks: map[string]string{}, lines: map[string][]protocol.LineQuote{}, edits: a.keptEdits()}
	for id, c := range a.dk.away {
		s.partners[id] = c
	}
	for id, k := range a.sw.kept {
		if c := held(k.draft, k.qs.list, k.rp.replying); !c.empty() {
			s.partners[id] = c
		}
	}
	if c := held(a.draft, a.qs.list, a.rp.replying); !c.empty() {
		s.partners[a.shownPartnerID()] = c
	}
	for id, t := range a.taskDrafts {
		if t != "" {
			s.tasks[id] = t
		}
	}
	for id, qs := range a.lines.by {
		for _, q := range qs {
			s.lines[id] = append(s.lines[id], q.LineQuote)
		}
	}
	return s
}

// diffDrafts says whether two snaps differ, and whether anything was taken
// away (a composer emptied, a quote or a reply gone, words shortened to
// nothing), which is written at once.
func diffDrafts(was, now draftsSnap) (changed, lost bool) {
	for id, c := range was.partners {
		n, ok := now.partners[id]
		switch {
		case !ok:
			return true, true
		case !c.same(n):
			changed = true
			if len(n.quotes) < len(c.quotes) || (c.reply != nil && n.reply == nil) {
				return true, true
			}
		}
	}
	for id, t := range was.tasks {
		n, ok := now.tasks[id]
		if !ok {
			return true, true
		}
		changed = changed || n != t
	}
	for id, qs := range was.lines {
		if len(now.lines[id]) < len(qs) {
			return true, true
		}
		changed = changed || !slices.Equal(now.lines[id], qs)
	}
	for id, es := range was.edits {
		if len(now.edits[id]) < len(es) {
			return true, true
		}
		changed = changed || !slices.Equal(now.edits[id], es)
	}
	return changed || len(now.edits) != len(was.edits) || len(now.partners) != len(was.partners) || len(now.tasks) != len(was.tasks) || len(now.lines) != len(was.lines), false
}

// keepDraftsFrame watches the composers each frame and writes what changed.
func (a *App) keepDraftsFrame(c *ui.Context) {
	if a.DraftsDir == "" {
		return
	}
	now := a.Now()
	s := a.snapDrafts()
	if !a.dk.seen {
		a.dk.last, a.dk.seen = s, true
		return
	}
	if changed, lost := diffDrafts(a.dk.last, s); changed {
		a.noteDraftTimes(a.dk.last, s, now)
		a.dk.last = s
		if lost {
			a.writeDrafts()
			return
		}
		a.dk.dirty, a.dk.changedAt = true, now
	}
	if !a.dk.dirty {
		return
	}
	if left := draftsWait - now.Sub(a.dk.changedAt); left > 0 {
		if c != nil {
			c.After(left)
		}
		return
	}
	a.writeDrafts()
}

func (a *App) noteDraftTimes(was, now draftsSnap, at time.Time) {
	if a.dk.at == nil {
		a.dk.at = map[string]time.Time{}
	}
	for id, c := range now.partners {
		if o, ok := was.partners[id]; !ok || !o.same(c) {
			a.dk.at["p:"+id] = at
		}
	}
	for id, t := range now.tasks {
		if was.tasks[id] != t {
			a.dk.at["t:"+id] = at
		}
	}
	for id, qs := range now.lines {
		if !slices.Equal(was.lines[id], qs) {
			a.dk.at["l:"+id] = at
		}
	}
}

// FlushDrafts writes what waits (the app quitting).
func (a *App) FlushDrafts() {
	if a.DraftsDir == "" {
		return
	}
	a.dk.last, a.dk.seen = a.snapDrafts(), true
	a.writeDrafts()
}

func stamp(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.UTC().Format(time.RFC3339Nano)
}

func (a *App) writeDrafts() {
	a.dk.dirty = false
	d := hints.Drafts{Partners: map[string]hints.KeptCompose{}, Tasks: map[string]hints.KeptText{}, Lines: map[string]hints.KeptLines{}}
	for id, c := range a.dk.last.partners {
		k := hints.KeptCompose{At: stamp(a.dk.at["p:"+id])}
		if !LooksSecret(c.text) {
			k.Text = c.text
		}
		for _, q := range c.quotes {
			note := q.note
			if LooksSecret(note) {
				note = ""
			}
			k.Quotes = append(k.Quotes, hints.KeptQuote{ID: q.id, Seq: q.seq, FindID: q.findID, Part: q.part, Note: note, From: q.from, Code: q.code})
		}
		if r := c.reply; r != nil {
			k.Reply = &hints.KeptReply{Seq: r.seq, FindID: r.findID, From: r.from, Quote: r.quote, Pics: r.pics, Line: r.line, Ask: r.ask, Subject: r.subject, State: r.state, CardLine: r.cardLine}
		}
		d.Partners[id] = k
	}
	for id, t := range a.dk.last.tasks {
		if !LooksSecret(t) {
			d.Tasks[id] = hints.KeptText{Text: t, At: stamp(a.dk.at["t:"+id])}
		}
	}
	for id, qs := range a.dk.last.lines {
		k := hints.KeptLines{At: stamp(a.dk.at["l:"+id])}
		for _, q := range qs {
			if !LooksSecret(q.Part) && !LooksSecret(q.Note) {
				k.Quotes = append(k.Quotes, q)
			}
		}
		d.Lines[id] = k
	}
	d.Edits = map[string][]hints.KeptEdit{}
	for id, es := range a.dk.last.edits {
		for _, e := range es {
			if !LooksSecret(e.Before) && !LooksSecret(e.Text) {
				d.Edits[id] = append(d.Edits[id], e)
			}
		}
	}
	_ = hints.WriteDrafts(a.DraftsDir, d)
}

// RestoreDrafts brings back what the composers held when the app last
// quit: the shown partner's into its composer, the others' ready for a
// switch, every task's. Called once, at launch, after DraftsDir is set.
func (a *App) RestoreDrafts() {
	if a.DraftsDir == "" {
		return
	}
	d := hints.ReadDrafts(a.DraftsDir)
	a.dk = draftKeep{at: map[string]time.Time{}}
	shown := a.shownPartnerID()
	for id, k := range d.Partners {
		c := composeDraft{text: k.Text}
		for _, q := range k.Quotes {
			c.quotes = append(c.quotes, quoteDraft{id: q.ID, seq: q.Seq, findID: q.FindID, part: q.Part, note: q.Note, from: q.From, code: q.Code})
		}
		if r := k.Reply; r != nil {
			c.reply = &replyTo{seq: r.Seq, findID: r.FindID, from: r.From, quote: r.Quote, pics: r.Pics, line: r.Line, ask: r.Ask, subject: r.Subject, state: r.State, cardLine: r.CardLine}
		}
		if t, err := time.Parse(time.RFC3339Nano, k.At); err == nil {
			a.dk.at["p:"+id] = t
		}
		if id == shown {
			a.draft, a.qs.list, a.rp.replying = c.text, c.quotes, c.reply
			continue
		}
		if a.dk.away == nil {
			a.dk.away = map[string]composeDraft{}
		}
		a.dk.away[id] = c
	}
	if a.taskDrafts == nil {
		a.taskDrafts = map[string]string{}
	}
	for id, t := range d.Tasks {
		a.taskDrafts[id] = t.Text
		if at, err := time.Parse(time.RFC3339Nano, t.At); err == nil {
			a.dk.at["t:"+id] = at
		}
	}
	for id, k := range d.Lines { // where they stand now is looked at when the task is opened
		var qs []*lineDraft
		for _, q := range k.Quotes {
			qs = append(qs, &lineDraft{LineQuote: q})
		}
		a.setLineQuotes(id, qs)
		if at, err := time.Parse(time.RFC3339Nano, k.At); err == nil {
			a.dk.at["l:"+id] = at
		}
	}
	a.bringEdits(d.Edits)
	a.dk.last, a.dk.seen = a.snapDrafts(), true
}

// bringAway puts a kept composer of a partner not held yet into the shown
// composer (keepShown, on a switch to it).
func (a *App) bringAway(id string) {
	c, ok := a.dk.away[id]
	if !ok {
		return
	}
	delete(a.dk.away, id)
	if a.draft == "" {
		a.draft = c.text
	}
	if len(a.qs.list) == 0 {
		a.qs.list = c.quotes
	}
	if a.rp.replying == nil {
		a.rp.replying = c.reply
	}
}

// dropGoneDrafts drops, everywhere, a quote or reply naming a message past
// the Log's head; all of them when the Log started over (head < 0). The
// words typed stay: they are the person's, whatever the Log.
func (a *App) dropGoneDrafts(head int64) {
	gone := func(seq int64) bool { return head < 0 || seq > head }
	drop := func(qs []quoteDraft, r *replyTo) ([]quoteDraft, *replyTo) {
		var out []quoteDraft
		for _, q := range qs {
			if !gone(q.seq) {
				out = append(out, q)
			}
		}
		if len(out) == len(qs) {
			out = qs
		}
		if r != nil && gone(r.seq) {
			r = nil
		}
		return out, r
	}
	a.qs.list, a.rp.replying = drop(a.qs.list, a.rp.replying)
	if a.qs.open != "" && !a.hasQuote(a.qs.open) {
		a.qs.open = ""
	}
	for _, k := range a.sw.kept {
		k.qs.list, k.rp.replying = drop(k.qs.list, k.rp.replying)
	}
	for id, c := range a.dk.away {
		c.quotes, c.reply = drop(c.quotes, c.reply)
		if c.empty() {
			delete(a.dk.away, id)
		} else {
			a.dk.away[id] = c
		}
	}
}

func (a *App) hasQuote(id string) bool {
	for _, q := range a.qs.list {
		if q.id == id {
			return true
		}
	}
	return false
}
