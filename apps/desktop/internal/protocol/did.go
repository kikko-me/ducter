package protocol

import "encoding/json"

// D300: 替你做过的 / Done for you, the mirror of packages/protocol/src/did.ts.
// Every outward action Ducter took on the person's behalf, read on the home
// from the Log and the Autofill uses; never a secret, never a read's content.

// DidKinds are the kinds, in the order the filters show them.
var DidKinds = []string{"sent", "paid", "called", "filled", "changed", "deleted", "read"}

// DidOutward are the kinds that reach outside: what "nothing sent or paid" means.
var DidOutward = []string{"sent", "paid", "called"}

// DidLine is the most an item's own words say (DID_LINE).
const DidLine = 140

// DidWho is who asked: you (the person), a task, a routine.
type DidWho struct {
	By      string `json:"by"` // you | task | routine
	TaskID  string `json:"taskId,omitempty"`
	Title   string `json:"title,omitempty"`
	Routine string `json:"routine,omitempty"`
	// Auto (D850): by "auto", the Auto's own name.
	Auto string `json:"auto,omitempty"`
}

// DidGo is the Go that allowed it: you (at At), default, before.
type DidGo struct {
	By string `json:"by"`
	At string `json:"at,omitempty"`
	// Words (D413): by "said", the person's words that allowed it.
	Words string `json:"words,omitempty"`
	// Tapped (D774, #353): by "said", but the go was a tap; Words is the label.
	Tapped bool `json:"tapped,omitempty"`
	// Answered (D1222): Words is what they answered when asked this before.
	Answered bool `json:"answered,omitempty"`
}

// DidWhere is where it happened: computer, phone, ducter_phone, line,
// own_number, home, browser; Name the device's own name or the line's.
type DidWhere struct {
	Kind string `json:"kind"`
	Name string `json:"name,omitempty"`
}

// DidFiles is what a folder task changed.
type DidFiles struct {
	Added   int `json:"added"`
	Changed int `json:"changed"`
	Removed int `json:"removed"`
}

// DidUndoWrite (D774, #353) is Undo on a connection write done
// without asking: its inverse, once (write_undo with CallID).
type DidUndoWrite struct {
	CallID string `json:"callId"`
}

// DidTakeBack (D965) names the decision an answer given for the person was on.
type DidTakeBack struct {
	DecisionID string `json:"decisionId"`
}

// DidUndoMem (D961) is Undo on two memories the partner
// settled itself: mem_undo with the mem_settled event's Seq (both kept).
type DidUndoMem struct {
	Seq int64 `json:"seq"`
}

// MemUndo asks the home to keep both memories the partner settled.
type MemUndo struct {
	T   string `json:"t"` // "mem_undo"
	Seq int64  `json:"seq"`
}

// DidUndo is Undo where one truly exists: a folder task's copy until Until.
type DidUndo struct {
	Kind   string `json:"kind"` // folder
	TaskID string `json:"taskId"`
	Until  string `json:"until"`
}

// DidCorrect (D834, research/271 §4.3) is a send that can be corrected from the newer fact,
// behind Go: a correction, or an edit where the service declares one for its own messages.
type DidCorrect struct {
	Kind string `json:"kind"` // send | edit
}

// DidFinish (D1227) is how a pull request Ducter finished ended:
// merged | posted | approved | closed | other | going | taken_back | not_taken | newer; Review the
// title of the task whose review it rests on.
type DidFinish struct {
	State  string `json:"state"`
	Review string `json:"review,omitempty"`
}

// DidItem is one outward action.
// DidPeer is the agent a message went to.
type DidPeer struct {
	Agent     string `json:"agent,omitempty"`
	Host      string `json:"host,omitempty"`
	Mine      bool   `json:"mine,omitempty"`
	SelfNamed bool   `json:"selfNamed,omitempty"`
	Role      string `json:"role,omitempty"`
}

type DidItem struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Sub  string `json:"sub"`
	At   string `json:"at"`
	To   string `json:"to,omitempty"`
	// Peer (D1265): an agent it was sent to, as Agent messaging names it.
	Peer *DidPeer `json:"peer,omitempty"`
	Via  string   `json:"via,omitempty"`
	Line string   `json:"line,omitempty"`
	// Text (D832, research/271 §4.1): a send in the person's own words: the whole text that went.
	Text string `json:"text,omitempty"`
	// Correct (D834, research/271 §4.3): a send that is no longer true offers a correction.
	Correct *DidCorrect `json:"correct,omitempty"`
	Detail  string      `json:"detail,omitempty"` // D443: filled detail's key (name, phone, …), named by the client
	Cal     string      `json:"cal,omitempty"`    // create | move | respond | cancel
	Amount  string      `json:"amount,omitempty"`
	Count   int         `json:"count,omitempty"`
	Files   *DidFiles   `json:"files,omitempty"`
	Unsure  string      `json:"unsure,omitempty"`  // no_answer | unconfirmed | uncertain
	Waiting bool        `json:"waiting,omitempty"` // D1265: written, not delivered yet
	Letter  string      `json:"letter,omitempty"`  // D1265: that letter's opId: letter_take_back stops it
	Who     DidWho      `json:"who"`
	Go      *DidGo      `json:"go,omitempty"`
	Where   *DidWhere   `json:"where,omitempty"`
	TaskID  string      `json:"taskId,omitempty"`
	Link    string      `json:"link,omitempty"`
	Undo    *DidUndo    `json:"undo,omitempty"`
	// UndoWrite (D774, #353): a connection write done without asking
	// whose inverse exists: Undo sends write_undo with its CallID. NoUndo:
	// done without asking and nothing takes it back here. Undone: its Undo ran.
	UndoWrite *DidUndoWrite `json:"undoWrite,omitempty"`
	UndoMem   *DidUndoMem   `json:"undoMem,omitempty"`
	// TakeBack (D965): an answer given as the person said: 撤回 makes the question theirs again.
	TakeBack *DidTakeBack `json:"takeBack,omitempty"`
	NoUndo   bool         `json:"noUndo,omitempty"`
	Undone   bool         `json:"undone,omitempty"`
	// UndoHow (D1222): settled without asking: how it is undone, in words; empty: by saying so.
	UndoHow *string `json:"undoHow,omitempty"`
	// Decided (D1222): something was settled and nothing changed by it; never
	// counted as a change.
	Decided bool `json:"decided,omitempty"`
	// LetGo (D1222, with Decided): a step that leaves the task was let go and
	// nobody saw whether it was taken: never said as sent.
	LetGo bool `json:"letGo,omitempty"`
	// Asked (D1222, sub auto): the question Line was decided on.
	Asked string `json:"asked,omitempty"`
	// Step (D1222): a step Ducter took itself, and it went, on To when known:
	// open_pr | mark_ready | push_own_branch.
	Step string `json:"step,omitempty"`
	// Finish (D1227, sub merge and approve): a pull request (To) Ducter
	// finished on the permission the person kept.
	Finish *DidFinish `json:"finish,omitempty"`
	// Says (D1222): Line is a step, "allowed" or "refused"; empty: the answer itself.
	Says string `json:"says,omitempty"`
}

// DidQuery narrows the list; every field optional.
type DidQuery struct {
	Since  string   `json:"since,omitempty"`
	Before string   `json:"before,omitempty"`
	Kinds  []string `json:"kinds,omitempty"`
	Q      string   `json:"q,omitempty"`
	Limit  int      `json:"limit,omitempty"`
}

// DidReq asks for the list (T "did"), answered with did_result.
type DidReq struct {
	T     string   `json:"t"`
	ID    string   `json:"id,omitempty"`
	Query DidQuery `json:"query"`
}

// DidFrame is did_result: the items newest first, the counts per kind in
// the range (before kinds and words narrow it), the range, and More.
type DidFrame struct {
	T      string         `json:"t"`
	ID     string         `json:"id,omitempty"`
	Items  []DidItem      `json:"items"`
	Counts map[string]int `json:"counts"`
	Since  string         `json:"since"`
	Before string         `json:"before"`
	More   bool           `json:"more,omitempty"`
}

// decodeDid reads did_result on its own: its items are not Autofill's.
func decodeDid(data []byte, f ServerFrame) (ServerFrame, error) {
	var d DidFrame
	if err := json.Unmarshal(data, &d); err != nil {
		return f, err
	}
	f.SavedItems = nil
	f.DidFor = &d
	return f, nil
}
