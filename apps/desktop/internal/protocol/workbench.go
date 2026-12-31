package protocol

import "encoding/json"

// ---------- The opened task's workbench (D214) ----------
// One request/answer frame pair, `wb` (packages/protocol/src/workbench.ts):
// the task's changes, files, a file, and the pages it serves, read and
// written on the computer that holds its working copy.

// WbRequest is one op: files | read | write | changes | diff | revert | ports | preview.
type WbRequest struct {
	Op   string `json:"op"`
	Path string `json:"path,omitempty"`
	Text string `json:"text,omitempty"`
	Base string `json:"base,omitempty"`
	// D1293: write, against the file as it was opened, once under its own word.
	Was *string `json:"was,omitempty"`
	ID  string  `json:"id,omitempty"`
	// Back: the file is gone, and goes back in its place with this text.
	Back bool `json:"back,omitempty"`
	Port int  `json:"port,omitempty"`
	// D1285: one stay at the changes (changes, seen); Since: a file's change against the look before that stay.
	Visit string   `json:"visit,omitempty"`
	Since string   `json:"since,omitempty"`
	Files []WbSeen `json:"files,omitempty"`
	// D1285: an edit in place; it goes in fields of its own (MarshalJSON).
	Edit *WbEditReq `json:"-"`
	// D220: a simulator's op (sims, sim_frame, sim_act).
	Udid  string `json:"udid,omitempty"`
	Edge  int    `json:"edge,omitempty"`
	Act   string `json:"act,omitempty"`
	Value string `json:"value,omitempty"`
	// D813: agent, a subagent's own conversation: its job id, the
	// record's size already held (an unchanged one answers with nothing)
	// and whether it still runs (a call under way waits for its result).
	Job     string `json:"job,omitempty"`
	Size    *int64 `json:"size,omitempty"`
	Running *bool  `json:"running,omitempty"`
}

// WbEditReq is an edit in place (D1285), op edit, edit_look or edit_done: the
// lines From..To of Was, the whole file as the person had it, become Text; nil
// takes them out. As the "edit" ops of packages/protocol/src/workbench.ts.
type WbEditReq struct {
	Was      string
	From, To int
	Text     *string
	ID       string
	Undo     bool
}

// MarshalJSON writes an edit's own fields, an empty text and a null one apart.
func (r WbRequest) MarshalJSON() ([]byte, error) {
	type plain WbRequest
	if r.Edit == nil {
		if r.Op == "write" { // an emptied file is a text, too
			return json.Marshal(struct {
				plain
				Text string `json:"text"`
			}{plain(r), r.Text})
		}
		return json.Marshal(plain(r))
	}
	if r.Op == "edit_done" {
		return json.Marshal(map[string]any{"op": r.Op, "id": r.Edit.ID})
	}
	m := map[string]any{"op": r.Op, "path": r.Path, "was": r.Edit.Was, "from": r.Edit.From, "to": r.Edit.To, "text": r.Edit.Text}
	if r.Edit.ID != "" {
		m["id"] = r.Edit.ID
	}
	if r.Edit.Undo {
		m["undo"] = true
	}
	return json.Marshal(m)
}

// Lines are lines of a file, nil when there are none, and Set when they were
// said at all.
type Lines struct {
	Set  bool
	Text *string
}

func (l *Lines) UnmarshalJSON(b []byte) error {
	l.Set = true
	return json.Unmarshal(b, &l.Text)
}

// WbEdit is a line the person wrote in the task's change themselves (D1285).
// Now: the task wrote over it since; Out: a pull request is open without it.
type WbEdit struct {
	ID     string  `json:"id"`
	Path   string  `json:"path"`
	From   int     `json:"from"`
	To     int     `json:"to"`
	Text   *string `json:"text"`
	Before *string `json:"before"`
	Now    Lines   `json:"now"`
	Out    bool    `json:"out,omitempty"`
}

// WbClash are lines both changed: From..To in Merged, as the task has them and as the person does; nil: none.
type WbClash struct {
	From  int     `json:"from"`
	To    int     `json:"to"`
	Now   *string `json:"now"`
	Yours *string `json:"yours"`
}

// WbSim is a booted iOS Simulator on the task's computer (D220).
type WbSim struct {
	Udid       string `json:"udid"`
	Name       string `json:"name"`
	OS         string `json:"os"`
	Appearance string `json:"appearance,omitempty"`
	Text       string `json:"text,omitempty"`
}

// WbReq asks the home for one op; the answer is a `wb` frame with the same ID.
type WbReq struct {
	T      string    `json:"t"` // "wb"
	ID     string    `json:"id"`
	TaskID string    `json:"taskId"`
	Req    WbRequest `json:"req"`
}

// WbEntry is a file or folder (kind d | f | l).
type WbEntry struct {
	Name string `json:"name"`
	Kind string `json:"kind"`
	Size int64  `json:"size,omitempty"`
}

// WbChange is one file the task changed (status added | modified | deleted | renamed).
type WbChange struct {
	Path   string `json:"path"`
	Status string `json:"status"`
	From   string `json:"from,omitempty"`
	Adds   int    `json:"adds,omitempty"`
	Dels   int    `json:"dels,omitempty"`
	Binary bool   `json:"binary,omitempty"`
	// D1285, the home's reading (read-order.ts): Made is how a tool wrote it
	// (generated | packed | lock | snapshot), Alike its place in the answer's
	// groups of one and the same change, Test a test, Clash a conflict still open.
	Made  string `json:"made,omitempty"`
	Alike *int   `json:"alike,omitempty"`
	Test  bool   `json:"test,omitempty"`
	Clash bool   `json:"clash,omitempty"`
	// Version is what the file is now: what a look at it is kept by.
	Version string `json:"version,omitempty"`
}

// WbLook is what the change is against the look before this visit (D1285):
// not the same as then, not in the change then, there then and never read to
// its end, and as the base has it again.
type WbLook struct {
	At      string   `json:"at"`
	Changed []string `json:"changed"`
	Fresh   []string `json:"fresh"`
	Unseen  []string `json:"unseen"`
	Gone    []string `json:"gone"`
}

// WbSeen is a file whose end stood still on the screen, at the version shown.
type WbSeen struct {
	Path    string `json:"path"`
	Version string `json:"version"`
}

// WbAlike is the change several files share, line for line (D1285). Besides:
// how many more files have it, with something else besides.
type WbAlike struct {
	Lines []struct {
		K    string `json:"k"`
		Text string `json:"text"`
	} `json:"lines"`
	Files   int `json:"files"`
	Besides int `json:"besides,omitempty"`
}

// WbPort is a page the task serves (via said | listening).
type WbPort struct {
	Port    int    `json:"port"`
	Via     string `json:"via"`
	Command string `json:"command,omitempty"`
	Title   string `json:"title,omitempty"`
}

// WbAnswer is the answer to any op; the fields its op fills are set.
type WbAnswer struct {
	Op string `json:"op"`
	// files
	Path    string    `json:"path,omitempty"`
	Entries []WbEntry `json:"entries,omitempty"`
	More    int       `json:"more,omitempty"`
	// read / write
	Size    int64   `json:"size,omitempty"`
	Version string  `json:"version,omitempty"`
	Text    *string `json:"text,omitempty"`
	Binary  bool    `json:"binary,omitempty"`
	Image   string  `json:"image,omitempty"`
	TooBig  bool    `json:"tooBig,omitempty"`
	// changes
	Kind  string     `json:"kind,omitempty"`
	Base  string     `json:"base,omitempty"`
	Files []WbChange `json:"files,omitempty"`
	Alike []WbAlike  `json:"alike,omitempty"`
	Look  *WbLook    `json:"look,omitempty"`
	// D1285: its computer takes an edit in place; what the person wrote in it
	// themselves; and code of it after the task last said how it stands.
	Editable  bool     `json:"editable,omitempty"`
	Edits     []WbEdit `json:"edits,omitempty"`
	Unchecked bool     `json:"unchecked,omitempty"`
	Out       []string `json:"out,omitempty"` // files they edited that differ from the open pull request
	// edit, edit_look: where the lines are now; Saved, else Now is what the
	// task wrote on them and Yours the person's for the same place.
	From  int   `json:"from,omitempty"`
	To    int   `json:"to,omitempty"`
	Saved bool  `json:"saved,omitempty"`
	Now   Lines `json:"now"`
	Yours Lines `json:"yours"`
	// write, both on the same lines: Merged is the file with the task's lines at each.
	Merged  string    `json:"merged,omitempty"`
	Clashes []WbClash `json:"clashes,omitempty"`
	// seen
	Kept []string `json:"kept,omitempty"`
	// diff; Since: against what they saw, not the base
	Since     bool   `json:"since,omitempty"`
	Patch     string `json:"patch,omitempty"`
	Truncated bool   `json:"truncated,omitempty"`
	// revert
	Message string `json:"message,omitempty"`
	// ports / preview
	Ports       []WbPort `json:"ports,omitempty"`
	Port        int      `json:"port,omitempty"`
	PreviewPort int      `json:"previewPort,omitempty"`
	Token       string   `json:"token,omitempty"`
	// sims / sim_frame / sim_act (D220): Image (above) is the frame or the screenshot.
	Sims []WbSim `json:"sims,omitempty"`
	Udid string  `json:"udid,omitempty"`
	W    int     `json:"w,omitempty"`
	H    int     `json:"h,omitempty"`
	Act  string  `json:"act,omitempty"`
	Sim  *WbSim  `json:"sim,omitempty"`
	// agent (D813): the job, its conversation as task_event-shaped
	// events (Size above is the record's), Same when it had not changed,
	// Cut the bytes left out of a very long one.
	Job    string     `json:"job,omitempty"`
	Same   bool       `json:"same,omitempty"`
	Events []LogEvent `json:"events,omitempty"`
	Cut    int64      `json:"cut,omitempty"`
}
