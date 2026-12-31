package protocol

// TaskPR (D508) is one pull request a task made or took over, where it
// stands at Ducter's last look (core's owned looks, D483, D496). The
// TypeScript twin is packages/protocol/src/pr-state.ts.
type TaskPR struct {
	PR       string         `json:"pr"`
	URL      string         `json:"url"`
	State    string         `json:"state"`
	At       string         `json:"at"`
	Standing *OwnedStanding `json:"standing,omitempty"`
	// Next (D1260): its checks failed, and what goes on with it by itself:
	// again (one runs once more) or look (its task comes back to it).
	Next string `json:"next,omitempty"`
	// LetGo (D602): the task let it go (a duplicate, not needed, or the
	// task was ended): it no longer holds the task open.
	LetGo *PRLetGo `json:"letGo,omitempty"`
	// Merge (D1159): the person asked for its merge.
	Merge *PRMerge `json:"merge,omitempty"`
}

// PRLetGo (D602) is why a task let one of its PRs go, and when.
type PRLetGo struct {
	Why string `json:"why"`
	At  string `json:"at"`
}

// OwnedStanding (D496) is where a PR stands, as facts read from GitHub at
// one look.
type OwnedStanding struct {
	At         string        `json:"at"`
	Head       string        `json:"head,omitempty"`
	Base       string        `json:"base,omitempty"` // the branch it goes into
	Draft      bool          `json:"draft,omitempty"`
	Changes    []OwnedChange `json:"changes,omitempty"`
	ApprovedBy []string      `json:"approvedBy,omitempty"`
	Awaiting   []string      `json:"awaiting,omitempty"`
	Checks     *OwnedChecks  `json:"checks,omitempty"`
	Merge      string        `json:"merge,omitempty"`
}

// OwnedChange is a reviewer's standing request for changes.
type OwnedChange struct {
	ID   string `json:"id"`
	By   string `json:"by"`
	At   string `json:"at"`
	On   string `json:"on,omitempty"`
	Text string `json:"text"`
}

// OwnedChecks are the checks on a PR's head.
type OwnedChecks struct {
	Total   int      `json:"total"`
	Passed  int      `json:"passed"`
	Failed  []string `json:"failed"`
	Pending []string `json:"pending"`
	Again   []string `json:"again,omitempty"` // D1260: failed before, running once more
}
