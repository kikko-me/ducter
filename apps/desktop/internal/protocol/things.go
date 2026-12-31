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

// ThingWait is what a waiting thing waits for. Drawn as the first there is of
// Aside, Line, What, At; none: nobody noted it (things.ts has the words).
type ThingWait struct {
	What  string `json:"what,omitempty"`
	At    string `json:"at,omitempty"`
	Line  string `json:"line,omitempty"`
	Aside bool   `json:"aside,omitempty"`
}

// ThingView is one thing and how it stands.
type ThingView struct {
	// ID is its first task's, or "auto:" and the Keep's.
	ID      string `json:"id"`
	Auto    string `json:"auto,omitempty"`
	Persona string `json:"persona"`
	// Main is the task that does it; not always on hand itself.
	Main string `json:"main,omitempty"`
	Name string `json:"name"`
	// Was: the names it had before, the last one first.
	Was   []string `json:"was,omitempty"`
	Tasks []string `json:"tasks"`
	// State is needs_you, working, waiting, stopped, failed or done.
	State string `json:"state"`
	// WorkDone: the work is done and other tasks of it are open; Checking:
	// one of those reviews or tests it.
	WorkDone bool       `json:"workDone,omitempty"`
	Checking bool       `json:"checking,omitempty"`
	Left     bool       `json:"left,omitempty"`
	Asks     []ThingAsk `json:"asks,omitempty"`
	Now      []string   `json:"now,omitempty"`
	// Wait is there whenever State is waiting, and for stopped when something is known.
	Wait *ThingWait `json:"wait,omitempty"`
	// Apart: the person put it on its own.
	Apart     bool           `json:"apart,omitempty"`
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

// ThingNamed is a thing with the name it had.
type ThingNamed struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// ThingTold is one line worth telling.
type ThingTold struct {
	ID   string `json:"id"`
	Line string `json:"line"`
	At   string `json:"at"`
}

// ThingsBack is what happened since the person last had the page in front of
// them, on any device.
type ThingsBack struct {
	Since   string       `json:"since"`
	Done    []ThingNamed `json:"done"`
	Failed  []ThingNamed `json:"failed,omitempty"`
	Changed []string     `json:"changed,omitempty"`
	Told    *ThingTold   `json:"told,omitempty"`
}

// Things is always sent by a home that knows them, empty with nothing on hand.
type Things struct {
	List   []ThingView `json:"list"`
	Counts ThingCounts `json:"counts"`
	Back   *ThingsBack `json:"back,omitempty"`
}
