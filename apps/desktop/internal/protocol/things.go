package protocol

// D1259 (packages/protocol/src/things.ts): the things the person asked for,
// over the tasks that do them. Core works them out from its records; a window
// only draws them and never works out a link itself.

// ThingAsk is an open question of a thing: a part's, or one of no task.
type ThingAsk struct {
	TaskID     string `json:"taskId,omitempty"`
	DecisionID string `json:"decisionId,omitempty"`
}

// ThingFailing is a pull request of the thing with failed checks. On is a
// task at work on it; empty: nobody is on it yet.
type ThingFailing struct {
	PR     string   `json:"pr"`
	Failed []string `json:"failed"`
	On     string   `json:"on,omitempty"`
}

// ThingView is one thing and how it stands.
type ThingView struct {
	// ID is its first task's, or "auto:" and the Keep's.
	ID      string `json:"id"`
	Auto    string `json:"auto,omitempty"`
	Persona string `json:"persona"`
	// Main is the task that does it; not always on hand itself.
	Main  string   `json:"main,omitempty"`
	Name  string   `json:"name"`
	Tasks []string `json:"tasks"`
	// State is needs_you, working, waiting, stopped, failed or done.
	State string `json:"state"`
	// WorkDone: the work is done and other tasks of it are open; Checking:
	// one of those reviews or tests it.
	WorkDone  bool           `json:"workDone,omitempty"`
	Checking  bool           `json:"checking,omitempty"`
	Left      bool           `json:"left,omitempty"`
	Asks      []ThingAsk     `json:"asks,omitempty"`
	Now       []string       `json:"now,omitempty"`
	Failing   []ThingFailing `json:"failing,omitempty"`
	AskedAt   string         `json:"askedAt"`
	DoneToday bool           `json:"doneToday,omitempty"`
}

// ThingCounts are cards, never tasks.
type ThingCounts struct {
	NeedsYou  int `json:"needs_you"`
	Working   int `json:"working"`
	Waiting   int `json:"waiting"`
	Failed    int `json:"failed"`
	DoneToday int `json:"done_today"`
}

// Things is always sent by a home that knows them, empty with nothing on hand.
type Things struct {
	List   []ThingView `json:"list"`
	Counts ThingCounts `json:"counts"`
}
