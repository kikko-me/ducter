package protocol

import "encoding/json"

// The list of a task with many things in it, mirroring packages/protocol/src/pieces.ts
// (design/one-work.md, "Big work"). The home sorts it out, orders it and decides who may close a
// thing; a client only draws it.

// TaskListLine is what a task's row and the line on top of its talk need.
type TaskListLine struct {
	Done int `json:"done"` // checked by somebody; Left is all the rest
	Left int `json:"left"`
	// Made is what is finished as a person says it, looked at or not; nil from a home that doesn't say.
	Made *int `json:"made,omitempty"`
	// Begun: of what is left, how many are begun; the lead while nothing is done yet.
	Begun int      `json:"begun,omitempty"`
	Now   []string `json:"now"`  // at most three names
	Rest  string   `json:"rest"` // as TaskListView.Rest
	Given bool     `json:"given,omitempty"`
}

// TaskListView is the list whole. A fresh one comes whenever it changes.
type TaskListView struct {
	TaskID string `json:"taskId"`
	// Rest: working, waiting, asked, away, stopped (the check is about to act), held or over.
	Rest string `json:"rest"`
	// Given: reported done with nothing left to make; it is the person's to look at.
	Given bool `json:"given,omitempty"`
	// Alone: no other task helps, so nobody but the person looks at what is made.
	Alone bool `json:"alone,omitempty"`
	Done  int  `json:"done"`
	Left  int  `json:"left"`
	Made  *int `json:"made,omitempty"` // as TaskListLine.Made
	Begun int  `json:"begun,omitempty"`
	// Since: what moved since the person last had it open.
	Since   *TaskListSince    `json:"since,omitempty"`
	Items   []TaskListItem    `json:"items"` // in the order they are shown
	Added   *TaskListAdded    `json:"added,omitempty"`
	Decided []TaskListDecided `json:"decided,omitempty"` // newest first; from a home that knows no page
	// Agreed is the page every AI on the work reads (packages/protocol/src/agreed.ts).
	Agreed *AgreedPage `json:"agreed,omitempty"`
}

// TaskListSince counts what was finished and what was begun since then.
type TaskListSince struct {
	At    string `json:"at"`
	Done  int    `json:"done"`
	Begun int    `json:"begun"`
}

// TaskListAdded is the last time things came to a list.
type TaskListAdded struct {
	At    string   `json:"at"`
	Names []string `json:"names"`
}

// TaskListDecided is one thing the person said that the work is held to.
type TaskListDecided struct {
	At   string `json:"at"`
	Text string `json:"text"`
}

// TaskListItem is one thing on the list.
type TaskListItem struct {
	ID       string         `json:"id"`
	Name     string         `json:"name"`
	Done     string         `json:"done,omitempty"` // what counts as done
	At       string         `json:"at"`             // now (worked on or looked at this moment), begun (started, and it rests), next, done
	State    string         `json:"state"`          // open, doing, made, failed, closed
	Note     string         `json:"note,omitempty"`
	Unsure   bool           `json:"unsure,omitempty"`
	After    []string       `json:"after,omitempty"`
	Proof    *TaskListProof `json:"proof,omitempty"`
	ClosedAt string         `json:"closedAt,omitempty"`
	Checking bool           `json:"checking,omitempty"` // another task looks at it now
	Changed  bool           `json:"changed,omitempty"`  // changed since it was last checked
	Makers   []string       `json:"makers,omitempty"`   // the tasks making it, when that isn't the one with the list
}

// Finished is what a screen counts as done: made or checked.
func (l *TaskListLine) Finished() int {
	if l.Made != nil {
		return *l.Made
	}
	return l.Done
}

// ToMake is what nobody has finished yet.
func (l *TaskListLine) ToMake() int { return l.Done + l.Left - l.Finished() }

// Finished: whoever made it says so and nothing says otherwise; whether somebody looked is a fact beside it.
func (it *TaskListItem) Finished() bool {
	return it.State == "closed" || it.At == "done" || it.State == "made" && !it.Unsure
}

// AgreedPage is what was agreed about the work, in the person's own words.
type AgreedPage struct {
	Lines []AgreedLine `json:"lines"`
	Asks  []AgreedAsk  `json:"asks,omitempty"` // Ducter's suggestions, none of them agreed yet
	// Readers: AIs at work now, and how many of them have read the page as it stands.
	Readers *struct {
		At   int `json:"at"`
		Read int `json:"read"`
	} `json:"readers,omitempty"`
	Unread  int  `json:"unread,omitempty"`  // words of theirs still being read
	Changed bool `json:"changed,omitempty"` // changed since those at work began
}

// AgreedLine is one line, with where it was said and what stood there before.
type AgreedLine struct {
	ID   string      `json:"id"`
	Text string      `json:"text"`
	Seq  int64       `json:"seq"`
	At   string      `json:"at"`
	Was  []AgreedWas `json:"was,omitempty"`
	// Both: it stands beside another that may be the one meant: lines with the same Both are one question.
	// Unsure: not two devices at once, but a later line that may take this one's place, or this may be it.
	Both   string `json:"both,omitempty"`
	Unsure bool   `json:"unsure,omitempty"`
	About  string `json:"about,omitempty"` // the thing it was said about
}

// AgreedWas is an older version of a line, newest first.
type AgreedWas struct {
	Text string `json:"text"`
	Seq  int64  `json:"seq"`
	At   string `json:"at"`
}

// AgreedMark is on the person's message when it came from the page: the line it took the place of,
// that it only took one off, or the suggestion they said yes to.
type AgreedMark struct {
	Was string `json:"was,omitempty"`
	Off bool   `json:"off,omitempty"`
	Yes string `json:"yes,omitempty"`
}

// AgreedAsk is a line Ducter suggests; Over: the lines it would stand in place of.
type AgreedAsk struct {
	ID   string   `json:"id"`
	Text string   `json:"text"`
	At   string   `json:"at"`
	Over []string `json:"over,omitempty"`
}

// TaskAgreedReq changes the page: edit (ID and Text; no ID: a new line; no Text: take it off), yes or no to a suggestion, both (ID: the lines' Both): the two stay.
type TaskAgreedReq struct {
	T        string `json:"t"` // "task_agreed"
	TaskID   string `json:"taskId"`
	Op       string `json:"op"`
	ID       string `json:"id,omitempty"`
	Text     string `json:"text,omitempty"`
	ClientID string `json:"clientId,omitempty"`
}

// TaskListProof is who says it is done: check (another task looked), merged, person.
type TaskListProof struct {
	Kind string `json:"kind"`
	Seq  int64  `json:"seq,omitempty"`
	By   string `json:"by,omitempty"`
	PR   string `json:"pr,omitempty"`
	Who  string `json:"who,omitempty"` // the agent that looked, by name
}

// TaskListReq asks for a task's list and for a fresh one whenever it changes.
type TaskListReq struct {
	T      string `json:"t"` // "task_list"
	TaskID string `json:"taskId"`
}

// TaskListActReq: off, on (no list for this, or one after all); good, again (the person looked at the thing ID).
type TaskListActReq struct {
	T      string `json:"t"` // "task_list_act"
	TaskID string `json:"taskId"`
	Op     string `json:"op"`
	ID     string `json:"id,omitempty"`
}

// The Log lines of a task's list (stream task:<id>).
const (
	KindPieces     = "pieces"
	KindPieceCheck = "piece_check"
)

// ListEvent is a pieces or piece_check event as the talk reads it.
type ListEvent struct {
	Said *ListSaid // nil: nothing to say
}

// StillSaidMs: a stop shorter than this is nothing to tell.
const StillSaidMs = 5 * 60_000

// TaskListDone answers a TaskListActReq, after the fresh list. OK also when it was so already; not OK: that thing or list isn't there any more.
type TaskListDone struct {
	T      string `json:"t"` // "task_list_done"
	TaskID string `json:"taskId"`
	Op     string `json:"op"`
	ID     string `json:"id,omitempty"`
	OK     bool   `json:"ok"`
}

// ListSaid is what one of the list's Log lines says in the talk.
type ListSaid struct {
	Say   string   `json:"say"` // list, off, grew, back, changed, dropped, theirs, again, renewed
	N     int      `json:"n,omitempty"`
	Names []string `json:"names,omitempty"`
	// Back: what is among what is left again, said with what grew when one line did both.
	Back []string `json:"back,omitempty"`
	// Yours: back because the person asked for it, not because something was found.
	Yours bool   `json:"yours,omitempty"`
	Ms    int64  `json:"ms,omitempty"`
	Name  string `json:"name,omitempty"`
}

// ListSaidOf reads a pieces or piece_check event; nil: it says nothing (most don't).
func ListSaidOf(kind string, body json.RawMessage) *ListSaid {
	var b struct {
		List    string   `json:"list"`
		N       int      `json:"n"`
		Grew    []string `json:"grew"`
		Back    []string `json:"back"`
		Yours   bool     `json:"yours"`
		Theirs  []string `json:"theirs"`
		Changed []string `json:"changed"`
		Dropped []string `json:"dropped"`
		Act     string   `json:"act"`
		Still   int64    `json:"still"`
		Name    string   `json:"name"`
	}
	if (kind != "pieces" && kind != "piece_check") || json.Unmarshal(body, &b) != nil {
		return nil
	}
	switch {
	case kind == "piece_check":
		if b.Act == "again" && b.Still >= StillSaidMs {
			return &ListSaid{Say: "again", Ms: b.Still, Name: b.Name}
		}
		if b.Act == "renewed" {
			return &ListSaid{Say: "renewed", Name: b.Name}
		}
		return nil
	case b.List == "shown":
		return &ListSaid{Say: "list", N: b.N}
	case b.List == "off":
		return &ListSaid{Say: "off"}
	case len(b.Grew) > 0:
		return &ListSaid{Say: "grew", Names: b.Grew, Back: b.Back}
	case len(b.Back) > 0:
		return &ListSaid{Say: "back", Names: b.Back, Yours: b.Yours}
	case len(b.Changed) > 0:
		return &ListSaid{Say: "changed", Names: b.Changed}
	case len(b.Dropped) > 0:
		return &ListSaid{Say: "dropped", Names: b.Dropped}
	case len(b.Theirs) > 0:
		return &ListSaid{Say: "theirs", Names: b.Theirs}
	}
	return nil
}
