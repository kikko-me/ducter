package protocol

import "strconv"

// What the partner thinks with, and who does the tasks (D89): mirrors
// packages/protocol/src/loadout.ts and the harnesses branch's Settings.brain
// and DeviceHarness fields. Field names and JSON tags are identical.

// PartnerReserve is the share of the partner's own account kept for its
// answers; tasks can't use it (fixed in v1).
const PartnerReserve = 0.1

// MoveRefused (D812, D807) is a task's move to another computer that
// didn't happen: Why is a stable code (no_repo, other_origin, no_origin,
// diverged, unreachable, older, not_here, other) said as move.no.<why>; To is
// the computer it was going to and From the one it stays on (display names).
type MoveRefused struct {
	Why  string `json:"why"`
	To   string `json:"to"`
	From string `json:"from"`
}

// KindBodySelected: who does a task and why, on open and on every switch.
const KindBodySelected = "body_selected"

// Brain is what the partner thinks with: a harness and, optionally, its model.
type Brain struct {
	Harness string `json:"harness"`
	Model   string `json:"model,omitempty"`
	// Effort is how hard it thinks (D536): one of the model's own levels; "" its default.
	Effort string `json:"effort,omitempty"`
}

// TaskAccount is one account's 用它做事 / Use it for tasks switch, plus an optional
// explicit opt-in (`Web`) letting a `noWebTasks` harness run browser/web tasks.
// Enabled is every computer's value where On (D1218: by device id, "local" the
// home) doesn't name one, a computer added later included.
type TaskAccount struct {
	Enabled bool            `json:"enabled"`
	Web     *bool           `json:"web,omitempty"`
	On      map[string]bool `json:"on,omitempty"`
}

// TaskAccountPatch changes only what it carries (D1218): On these computers
// (a computer's card), Enabled every computer, and Everywhere that it is meant
// for every one even where Enabled already reads so. The home merges it.
type TaskAccountPatch struct {
	Enabled    *bool           `json:"enabled,omitempty"`
	Web        *bool           `json:"web,omitempty"`
	On         map[string]bool `json:"on,omitempty"`
	Everywhere bool            `json:"everywhere,omitempty"`
}

// Can is this agent's Use it for tasks on a computer ("local" the home).
func (t TaskAccount) Can(device string) bool {
	if v, ok := t.On[device]; ok {
		return v
	}
	return t.Enabled
}

// TasksOn is whether an agent may do tasks on a computer (task-accounts.ts
// tasksOn): a missing entry is on, and slot (D820, 2 and up) is an extra
// account, which has its own switch beside its agent's.
func TasksOn(accounts map[string]TaskAccount, harness string, slot int, device string) bool {
	if t, ok := accounts[harness]; ok && !t.Can(device) {
		return false
	}
	if slot < 2 {
		return true
	}
	t, ok := accounts[harness+"@"+strconv.Itoa(slot)]
	return !ok || t.Can(device)
}

// WebAllowed reports whether the user explicitly opted this account into web/browser tasks.
func (t TaskAccount) WebAllowed() bool {
	return t.Web != nil && *t.Web
}

// HarnessModel is one model an account offers.
type HarnessModel struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// RuleView is one of 你的规则 / Your rules: work of a kind goes to one AI agent.
type RuleView struct {
	ID        string   `json:"id"`
	Text      string   `json:"text"`
	Harness   string   `json:"harness"`
	Model     string   `json:"model,omitempty"`
	Match     []string `json:"match"`
	CreatedAt string   `json:"createdAt"`
	// Device: the computer this kind of work runs on, when the rule names one (D157).
	Device string `json:"device,omitempty"`
	// Kinds: the kinds of work it covers (code, errand, writing, research,
	// other); Never: never this agent (model) for that work (D372).
	Kinds []string `json:"kinds,omitempty"`
	Never bool     `json:"never,omitempty"`
	// Where: a computer rule (D538, Harness ""): more (or, Avoid, less) of
	// heavy work, web work or all work on Device.
	Where *PlaceRule `json:"where,omitempty"`
	// Tidy is D1086's (#782) note: "gone" (its computer is no longer one of
	// the person's) or "same" (a newer rule says exactly this); "" none.
	Tidy string `json:"tidy,omitempty"`
}

// PlaceRule is what a computer rule says (D538): Avoid (少放) or not (多放),
// for Heavy work, Web work, or neither (all work); Mem: the Nowledge Mem
// memory it is mirrored to while Mem is on.
type PlaceRule struct {
	Avoid bool   `json:"avoid,omitempty"`
	Heavy bool   `json:"heavy,omitempty"`
	Web   bool   `json:"web,omitempty"`
	Mem   string `json:"mem,omitempty"`
}

// RuleWhere adds a computer rule from a computer's 关于这台 / About this
// computer, or changes the one ID names (D538). Work: heavy | web | all.
type RuleWhere struct {
	T      string `json:"t"` // "rule_where"
	ID     string `json:"id,omitempty"`
	Device string `json:"device"`
	Avoid  bool   `json:"avoid,omitempty"`
	Work   string `json:"work"`
	Lang   string `json:"lang,omitempty"`
}

// KindDefault is the built-in default for a kind of work when no rule
// covers it (D372): Work is errand, or rest (every other kind).
type KindDefault struct {
	Work    string `json:"work"`
	Harness string `json:"harness"`
	Model   string `json:"model,omitempty"`
}

// BodyWhy is why a task is on the AI agent it is on: default | rule | limit
// | unavailable | you | partner (From: who it would have been, or was;
// Blocked: why From couldn't take it, for unavailable).
type BodyWhy struct {
	Kind    string `json:"kind"`
	RuleID  string `json:"ruleId,omitempty"`
	Text    string `json:"text,omitempty"`
	From    string `json:"from,omitempty"`
	Blocked string `json:"blocked,omitempty"`
	// Where: the computer it runs on and why, when two or more computers
	// run tasks (D157).
	Where *WhereWhy `json:"where,omitempty"`
	// D372: kind (the default for this kind of work put it on a fast
	// tier; Keeps the smartest kept for harder work) and retry (the fast
	// tier, From/FromModel, failed or Stalled; it carries on here).
	Work      string       `json:"work,omitempty"`
	Keeps     *KindDefault `json:"keeps,omitempty"`
	First     bool         `json:"first,omitempty"`
	FromModel string       `json:"fromModel,omitempty"`
	Stalled   bool         `json:"stalled,omitempty"`
}

// WhereWhy is why a task runs on the computer it runs on (D157,
// design/where.md §8). Kind: always_on | signed_in | only_here | awake |
// changes_here | agent_here | no_signin | moved | you | home. Thing (for
// only_here): chrome | browser | app | agent. Uses: chrome | ducter | app.
type WhereWhy struct {
	Device string `json:"device"`
	Kind   string `json:"kind"`
	Other  string `json:"other,omitempty"`
	Site   string `json:"site,omitempty"`
	Thing  string `json:"thing,omitempty"`
	App    string `json:"app,omitempty"`
	Agent  string `json:"agent,omitempty"`
	RuleID string `json:"ruleId,omitempty"`
	Text   string `json:"text,omitempty"`
	Uses   string `json:"uses,omitempty"`
	// Always (D505 rev.): with signed_in, the site goes straight to their Chrome.
	Always bool `json:"always,omitempty"`
}

// TaskBody is who does a task now, and why.
type TaskBody struct {
	Harness string  `json:"harness"`
	Model   string  `json:"model,omitempty"`
	Effort  string  `json:"effort,omitempty"` // D202
	Why     BodyWhy `json:"why"`
}

// BodySelected is the body_selected event.
type BodySelected struct {
	TaskID  string  `json:"taskId"`
	Harness string  `json:"harness"`
	Name    string  `json:"name,omitempty"` // issue #343: an ACP agent plugin's own name
	Model   string  `json:"model,omitempty"`
	Effort  string  `json:"effort,omitempty"` // D202
	Why     BodyWhy `json:"why"`
}

// CandidateReason: rule | fit | fast | left | current.
type CandidateReason struct {
	Kind   string `json:"kind"`
	RuleID string `json:"ruleId,omitempty"`
	Text   string `json:"text,omitempty"`
}

// Candidate is one AI agent (and model) that could do a task, best first.
// Blocked: not_installed | signed_out | off | reserve | no_model | offline.
type Candidate struct {
	Harness string `json:"harness"`
	// Name (issue #343): an ACP agent plugin's own name, never its id.
	Name     string          `json:"name,omitempty"`
	Model    string          `json:"model,omitempty"`
	Current  bool            `json:"current,omitempty"`
	Reason   CandidateReason `json:"reason"`
	Left     *float64        `json:"left,omitempty"`
	ResetsAt string          `json:"resetsAt,omitempty"`
	Billing  string          `json:"billing,omitempty"`
	Blocked  string          `json:"blocked,omitempty"`
	// D157, with two or more computers: which one, whether it would wait
	// (asleep | unreachable), what it would use (chrome | ducter), whether
	// the user would sign in there first, and whether it widens access.
	Device     string `json:"device,omitempty"`
	DeviceName string `json:"deviceName,omitempty"`
	Waits      string `json:"waits,omitempty"`
	// NoImages (D206): it can't see pictures (看不了图片 / Can't see images).
	NoImages    bool   `json:"noImages,omitempty"`
	Uses        string `json:"uses,omitempty"`
	NeedsSignIn bool   `json:"needsSignIn,omitempty"`
	Widens      bool   `json:"widens,omitempty"`
}

// RulesReq asks for Your rules and keeps this socket told of every change.
type RulesReq struct {
	T string `json:"t"` // "rules"
}

// RuleRemove is 不要这条 / Remove.
type RuleRemove struct {
	T  string `json:"t"` // "rule_remove"
	ID string `json:"id"`
}

// StandingView (D413) is one 不用问我的 / Without asking: what the person
// said may go without asking (Action "pr_review"), where (Orgs), in their
// words (Text).
type StandingView struct {
	ID        string   `json:"id"`
	Action    string   `json:"action"`
	Orgs      []string `json:"orgs,omitempty"`
	TaskID    string   `json:"taskId,omitempty"`    // D499: only inside this task
	TaskTitle string   `json:"taskTitle,omitempty"` // D499: that task's name
	KeepID    string   `json:"keepId,omitempty"`    // D1120: pr_ready only: the one Auto it covers
	KeepTitle string   `json:"keepTitle,omitempty"` // D1120: that Auto's name
	Text      string   `json:"text"`
	CreatedAt string   `json:"createdAt"`
	UsedAt    string   `json:"usedAt,omitempty"`
	// By (D601): "tap" when kept by 以后这类直接做 / Always do this (Text is then that label).
	By string `json:"by,omitempty"`
	// Conn (D774, #353): a connection_write go: which connection,
	// action and account, and its Undo when one exists.
	Conn *ConnGo `json:"conn,omitempty"`
}

// ConnGo (D774, #353) is where a connection write's go holds: one
// connection and one action, optionally one account; Inverse is the
// action that takes it back (named by the service or by the person).
type ConnGo struct {
	ConnectionID string       `json:"connectionId"`
	Connection   string       `json:"connection"`
	Action       string       `json:"action"`
	Account      string       `json:"account,omitempty"`
	Inverse      *ConnInverse `json:"inverse,omitempty"`
	// Title: the action as its service names it; Kind: Done for you's word
	// for it (write, mail, message, post, item) when there is no title.
	Title string `json:"title,omitempty"`
	Kind  string `json:"kind,omitempty"`
	// Unsaid (D1301, #1054): its service doesn't say who can see it or whether
	// it can be undone; At is the one place it goes to. Shapes, Form and Who are
	// the home's own to match by.
	Unsaid bool     `json:"unsaid,omitempty"`
	At     *ConnAt  `json:"at,omitempty"`
	Who    string   `json:"who,omitempty"`
	Shapes []string `json:"shapes,omitempty"`
	Form   string   `json:"form,omitempty"`
}

// ConnAt (D1301) is the one place a write goes: its ids, and its name when known.
type ConnAt struct {
	IDs  []string `json:"ids"`
	Name string   `json:"name,omitempty"`
}

// ConnInverse is a connection write's Undo: the action, and who named it
// ("service" or "you").
type ConnInverse struct {
	Action string `json:"action"`
	By     string `json:"by"`
}

// ConnNever (D774, #353) is one connection write set to Never (an
// exact policy.deny entry on that connection).
type ConnNever struct {
	ConnectionID string `json:"connectionId"`
	Connection   string `json:"connection"`
	Action       string `json:"action"`
	Title        string `json:"title,omitempty"`
	Kind         string `json:"kind,omitempty"`
}

// ConnectionNever takes back a Never (On false): it asks again.
type ConnectionNever struct {
	T            string `json:"t"` // "connection_never"
	ConnectionID string `json:"connectionId"`
	Action       string `json:"action"`
	On           bool   `json:"on"`
}

// WriteUndo (D774, #353) is Undo on a connection write done without
// asking: its inverse runs once.
type WriteUndo struct {
	T      string `json:"t"` // "write_undo"
	CallID string `json:"callId"`
}

// StandingRevoke is 收回 / Take back (D413).
type StandingRevoke struct {
	T  string `json:"t"` // "standing_revoke"
	ID string `json:"id"`
}

// CandidatesReq asks who could do a task (换谁来做 / Switch who does it).
type CandidatesReq struct {
	T      string `json:"t"` // "candidates"
	TaskID string `json:"taskId"`
}

// TaskSwitch is 换到 X 接着做 / Continue on X; answered with action_result
// (action "switch"). Device (D157): continue on another computer.
type TaskSwitch struct {
	T       string `json:"t"` // "task_switch"
	TaskID  string `json:"taskId"`
	Harness string `json:"harness"`
	Model   string `json:"model,omitempty"`
	// Effort (D282): with the same agent, its session carries on with it.
	Effort string `json:"effort,omitempty"`
	Device string `json:"device,omitempty"`
}
