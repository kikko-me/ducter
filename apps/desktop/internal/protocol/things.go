package protocol

// D1259 (packages/protocol/src/things.ts): the things the person asked for,
// over the tasks that do them. Core works them out from its records; a window
// only draws them and never works out a link itself.

// ThingAsk is an open question of a thing: a part's, or one of no task. With
// a task and no decision it stands on the person and nothing has put it to
// them yet: open the task. Short is the question itself in its own sentences,
// for a card; Yes is what a yes is called, when that is short. Act, with no
// decision, is what they can do: a rewrite, so it only opens the task.
type ThingAsk struct {
	TaskID     string `json:"taskId,omitempty"`
	DecisionID string `json:"decisionId,omitempty"`
	Short      string `json:"short,omitempty"`
	Yes        string `json:"yes,omitempty"`
	Act        string `json:"act,omitempty"`
}

// ThingFailing is a pull request of the thing with failed checks. On is a
// task at work on it; empty: nobody is on it yet. Next (again, look) is what
// comes by itself then (TaskPR.Next).
type ThingFailing struct {
	PR     string   `json:"pr"`
	Failed []string `json:"failed"`
	On     string   `json:"on,omitempty"`
	Next   string   `json:"next,omitempty"`
}

// ThingWait is what a waiting thing waits for. Drawn as the first there is of
// Aside, Line, What, At, Long; none: nobody noted it (things.ts has the
// words). PR and Check are for the opened thing.
type ThingWait struct {
	What  string `json:"what,omitempty"`
	PR    string `json:"pr,omitempty"`
	Check string `json:"check,omitempty"`
	Long  bool   `json:"long,omitempty"`
	At    string `json:"at,omitempty"`
	Line  string `json:"line,omitempty"`
	Aside bool   `json:"aside,omitempty"`
}

// ThingVia is the Auto that took what the person asked for.
type ThingVia struct {
	Auto string `json:"auto"`
	Name string `json:"name"`
}

// ThingPlace is where a thing stands, on the list and the land alike. Kind is
// group (the person's own), project (its repository) or auto (the Auto that
// took it); ID is the group's, the project's key or the Keep's.
type ThingPlace struct {
	Kind string `json:"kind"`
	ID   string `json:"id"`
	Name string `json:"name"`
}

// ThingView is one thing and how it stands.
type ThingView struct {
	// ID is its first task's, or "auto:" and the Keep's.
	ID      string `json:"id"`
	Auto    string `json:"auto,omitempty"`
	Persona string `json:"persona"`
	// Via: the person asked for it and this Auto took it.
	Via *ThingVia `json:"via,omitempty"`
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
	// Doing is what it does now, a short phrase; empty: draw the state alone.
	Doing string `json:"doing,omitempty"`
	// Wait is there whenever State is waiting, and for stopped when something is known.
	Wait *ThingWait `json:"wait,omitempty"`
	// Place: nil when nothing says where it stands.
	Place *ThingPlace `json:"place,omitempty"`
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

// LandPlace (D1288, packages/protocol/src/land.ts) is a piece of ground with a
// landmark. At is its first row, column and depth; Mark is empty for an Auto,
// which is a mill.
type LandPlace struct {
	Kind   string `json:"kind"`
	ID     string `json:"id"`
	Name   string `json:"name"`
	At     [2]int `json:"at"`
	Rows   int    `json:"rows"`
	Ground string `json:"ground"`
	Mark   string `json:"mark,omitempty"`
}

// LandSeat is where a thing stands: a row, and which seat of it.
type LandSeat struct {
	ID   string `json:"id"`
	At   [2]int `json:"at"`
	I    int    `json:"i"`
	Look string `json:"look"`
}

// LandMill is an Auto that holds nothing now.
type LandMill struct {
	Keep string `json:"keep"`
	I    int    `json:"i"`
}

// LandBed is a thing done today.
type LandBed struct {
	ID   string `json:"id"`
	I    int    `json:"i"`
	Look string `json:"look"`
}

// LandView is who stands where: the home keeps it, one for all of the person's
// devices, and only to a window that said it shows it (land_show).
type LandView struct {
	Places []LandPlace `json:"places"`
	Seats  []LandSeat  `json:"seats"`
	Slope  []LandMill  `json:"slope"`
	Garden []LandBed   `json:"garden"`
}
