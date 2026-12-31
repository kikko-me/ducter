package protocol

// Refusal (D1159) is a no the home answers a tap with: a code, its facts
// (words, numbers, lists of names) and what can be done about it. The words
// are i18n's (refusals.go), one table with packages/protocol/src/refusals.ts.
type Refusal struct {
	Code  string         `json:"code"`
	Facts map[string]any `json:"facts,omitempty"`
	Ways  []RefusalWay   `json:"ways,omitempty"`
}

// RefusalWay is one way on: act (the same task_action again, How on when it
// goes on differently), ask (its words sent to the task), sign_in (GitHub, on
// Device or the home), open (URL), changes, update (Ducter on Device).
type RefusalWay struct {
	Do     string `json:"do"`
	Action string `json:"action,omitempty"`
	How    string `json:"how,omitempty"`
	// Head and Base are the commit and base a merge_pr's tap covers.
	Head   string `json:"head,omitempty"`
	Base   string `json:"base,omitempty"`
	Device string `json:"device,omitempty"`
	URL    string `json:"url,omitempty"`
	// Task is who an ask is said to, when that isn't the task it stands on.
	Task string `json:"task,omitempty"`
}

// PRMerge (D1159) is a merge the person asked for: waiting until the PR can,
// or stopped and why.
type PRMerge struct {
	State   string   `json:"state"`
	At      string   `json:"at"`
	Refusal *Refusal `json:"refusal,omitempty"`
}
