package protocol

// D609: a hand-off as the clients read it: one record per item, its state and the words a view
// shows. Core sends it on a task's card (the line under its last report) and on a helper Keep's
// page (手上的事 grouped by state). See packages/protocol/src/handoff.ts.

type HandoffItem struct {
	Kind  string `json:"kind"` // pr | issue | task | text
	Ref   string `json:"ref"`
	Title string `json:"title,omitempty"`
}

type HandoffLine struct {
	ID      string      `json:"id"`
	State   string      `json:"state"` // given | taken | done | returned | declined | withdrawn | settled | unclaimed
	Item    HandoffItem `json:"item"`
	Sender  string      `json:"sender"`
	To      string      `json:"to"`
	GivenAt string      `json:"givenAt"`
	At      string      `json:"at"`
	TaskID  string      `json:"taskId,omitempty"`
	Why     string      `json:"why,omitempty"`
	Outcome string      `json:"outcome,omitempty"`
	// D628: the true world state that ended it (merged | closed); never a reminder to anyone.
	SettledBy string `json:"settledBy,omitempty"`
	// D1265: its end hasn't reached the one that gave it: waiting | unconfirmed | failed.
	Answer string `json:"answer,omitempty"`
	// D1252: it waits for room under the Auto's cap, this number a day.
	OverCap int `json:"overCap,omitempty"`
}

// HandoffReq is D616's two actions on a hand-off nobody took: take it now, or stop following it;
// and D1265's letter_take_back on a letter that waits (ID: its opId).
type HandoffReq struct {
	T  string `json:"t"`
	ID string `json:"id"`
	// ClientID (D715, tapnow): the tap's own id; action_result echoes it.
	ClientID string `json:"clientId,omitempty"`
}
