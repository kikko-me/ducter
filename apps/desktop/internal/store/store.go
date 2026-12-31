// Package store is the client's model of the Log: the conversation as
// entries (with living messages revised in place and jobs folded into
// their acks), decisions, tasks with their streams, and the On hand
// snapshot. It is pure data, applied on the UI thread, and tested without
// a window.
package store

import (
	"encoding/json"
	"log"
	"regexp"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/computer"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/update"
)

// Entry is one item of the conversation.
// PingGroup is an own agent's contact tests folded into one line (D418):
// how many, the earliest's send time, and which were answered.
type PingGroup struct {
	N        int
	Earliest time.Time
	Sent     map[string]bool
	Failed   map[string]bool
	Told     bool // the partner said it in a line of its own
}

type Entry struct {
	Event protocol.LogEvent
	// One of these is set, by Event.Kind.
	User     *protocol.UserMsg
	AI       *protocol.AIMsg
	Job      *Job // for ack and orphan job_status entries
	Living   *protocol.LivingMsg
	Decision *protocol.Decision
	Noted    *protocol.MemoryNoted // something the partner remembered
	// Finds is a note the partner said by itself (D165); a fold-in or an
	// answer revises it in place.
	Finds *protocol.Finds
	Peer  *protocol.BridgeMsg // D170: one quiet line about the user's other agents
	// Words (D832, research/271 §4.1): a send the person's own words
	// allowed: one quiet line, its latest state in WordsSends.
	Words *protocol.ConnectionCall
	// Set (D385) is a set of to-dos found in the conversation; a later
	// todo_set with the same SetID (handed over) revises it in place.
	Set *protocol.TodoSet
	// Asks (D426), on a user's message: the several things it asked for,
	// line by line (the latest asks event for it).
	Asks *protocol.Asks
	// Cards (D653, research/244 rules 1 and 8): the living cards of the
	// work this message started, one per subject, revised in place.
	Cards []protocol.SubjectCard
	// Revision counts how often a living message was superseded in place,
	// for the re-settle motion.
	Revision int
	// FirstSeq is the seq the entry was first shown at: a revised living
	// message keeps its place and its key.
	FirstSeq int64
}

// Job is an ack and the latest status line of its job.
type Job struct {
	ID     string
	Ack    *protocol.Ack
	Status *protocol.JobStatus
}

// DecisionState is a decision and how it was resolved, if it was.
type DecisionState struct {
	protocol.Decision
	Seq      int64
	Resolved *protocol.DecisionResolved
	// Pending is set when the user acted and the server has not resolved
	// it yet.
	Pending string
	// PendingText is what they typed with it, shown until the home has it (D1167).
	PendingText string
	// AnsweredAt is when the user acted on it here.
	AnsweredAt time.Time
	// AskedAt is when the decision was asked, when known (the event's
	// time, or the card's pendingDecision.askedAt).
	AskedAt string
	// Said is a task's question in the partner's own words (D129), once
	// the partner has said it; the task's wording stays in Question.
	Said string
	// Elsewhere (D481): On hand says it is no longer open at the home and
	// this window missed how: closed here at once (Resolved holds a
	// stand-in) until the home's own resolution (asks_get) replaces it.
	Elsewhere bool
	// Aside (D1292): On hand says it is set aside with its task (put down,
	// or off Tasks): it asks nothing until that is back.
	Aside bool
}

// Send is text the user sent straight into a task, and how it was
// delivered once the server acked it.
type Send struct {
	Text string
	// ClientID is the id it was sent with; a resend uses the same one.
	ClientID  string
	Delivered protocol.Delivery // "" until the "sent" ack
	// Seq is the logged task_event that echoes it, once it arrived.
	Seq int64
	// Failed holds the server's error, if it refused the send.
	Failed string
	// Why (D1159) is that no with its ways on, from a home that says them.
	Why *protocol.Refusal
	// At is when the user sent it (set by the app).
	At time.Time
	// Media are the pictures sent with it (D206), shown until its echo.
	Media []protocol.MediaRef
	// Refs (D534): what its words refer to with @, sent again with a resend.
	Refs []protocol.Ref
	// Points (D706): the pins pointed at in the task's pages, sent again with a resend.
	Points []protocol.AppPoint
	// Quotes (D1160): the lines quoted with it, sent again with a resend.
	Quotes []protocol.LineQuote
	// Piece is the thing of the task's list it is about.
	Piece string
}

// CheckpointAt is a checkpoint with its time.
type CheckpointAt struct {
	protocol.Checkpoint
	Seq int64
	TS  string
}

// Task is what the client knows of one task.
type Task struct {
	outside   []OutsideAct // Outside(), kept until the events change
	outsideAt outsideKey
	outsideOK bool

	ID          string
	Open        *protocol.TaskOpen
	State       *protocol.TaskState
	LastReport  *protocol.Report
	Card        *protocol.TaskCard
	Checkpoints []CheckpointAt
	Evidence    []protocol.EvidenceRef
	// Events is the task's stream, in seq order.
	Events []protocol.LogEvent
	seqs   map[int64]bool
	// HistoryLoaded is set once its newest window arrived (D284: the
	// first ~200 events; older pages follow).
	HistoryLoaded bool
	// D284: HistFrom is the oldest seq from which every event of the task
	// up to its newest is held; HistMore, that the home has older ones.
	// HistStale: the socket was replaced since, so a gap may have opened
	// (live events go only to a socket that is up); the next open asks again.
	HistFrom  int64
	HistMore  bool
	HistStale bool
	// HistPending: a task_history request is on its way (histAsk events).
	HistPending bool
	histAsk     int
	// histAt: when the pending task_history went out (D1068: a slow one is logged).
	histAt time.Time
	// D320: the task's session index (one small row per turn, from the
	// home, kept live by the views with indexAdd); IndexStale: the socket
	// was replaced since, so it is asked again from its last turn;
	// IndexPending: a task_index request is on its way. Spans are the
	// stretches of its stream held whole (To SpanEnd: through the newest,
	// kept live); Events holds them (and live events of a task never opened).
	Index        *protocol.SessionIndex
	IndexStale   bool
	IndexPending bool
	// List is the things in a big piece of work (a task_list frame, asked while it is open); nil when
	// it has none, or it hasn't come yet: the card's own line says which.
	List          *protocol.TaskListView
	Spans         []protocol.Span
	lastReportSeq int64
	// Body is who does it now and why (the latest body_selected, D89).
	Body    *protocol.TaskBody
	bodySeq int64
	// OpenedAt is the time of task_open, when known.
	OpenedAt string
	// D157: when the task was placed on its computer (its first task_open,
	// or the one that moved it), and the computer it came from on a move.
	PlacedAt  string
	MovedFrom string
	openSeq   int64 // seq of the task_open in Open (a retitle is a later one)
	stateSeq  int64 // D456: seq of the task_state in State (or the cursor when a card set it)
	// Version bumps when Events change, for views that recompute (diff).
	Version int
	// Sends are the user's direct messages to the task, oldest first.
	Sends []*Send
	// Reads (D325) are the seqs of the person's steers the agent's next
	// step took in (the runner's raw.read); ReadLast, the newest of them.
	Reads    map[int64]bool
	ReadLast int64
	// Usage sums the token use of the turns seen.
	Usage protocol.Usage
	// Compactions is how many times the harness compacted the task's context (D135).
	Compactions int
	// Browser is what a browser task last looked at (task_event
	// {role: system, raw.browser: {host, url}}), nil until one.
	Browser *BrowserStatus
	// Recalled is what Ducter's own recall put in front of the first turn
	// (task_event raw {memory: "recall", recalled: [...]}), nil until one:
	// Mem's ids, one-line titles, Spaces and how each was found (D617).
	Recalled []protocol.RecalledMemory
	// Phone is the person's own phone the task asked to borrow (D339: from
	// the ask's report in its stream), nil when it never did.
	Phone *protocol.HandsetAsk
	// Acting is the task_action awaiting its action_result ("" when none).
	Acting string
	// Unsure is a merge or open_pr whose result was lost with the socket
	// and that the Log doesn't show done: it may or may not have happened
	// ("Not sure it went through — check"). Never shown as a failure.
	Unsure string
	// Acted is the last action_result for this task, and the seq it was
	// logged at (the head seq for a live result). New work reported after
	// it (a follow-up done on the same branch) clears it: that work isn't
	// merged.
	Acted    *protocol.ServerFrame
	ActedSeq int64
	// Folder is the list behind a non-git folder task's Changes (D142),
	// from the last folder_changes frame; nil until asked.
	Folder *protocol.FolderChanges
}

// BrowserStatus is where a browser task's browser is.
type BrowserStatus struct {
	Host string `json:"host"`
	URL  string `json:"url"`
	// Own: the task works in the user's own Chrome, with the harness's own tools (D126).
	Own bool  `json:"own,omitempty"`
	Seq int64 `json:"-"`
}

// BrowsingKey is the i18n key for the line that says where it is looking.
func (t *Task) BrowsingKey() string {
	t = t.known()
	if t.Browser != nil && t.Browser.Own {
		return "browser.looking.own"
	}
	return "browser.looking"
}

// Browsing is the host a running task's browser is on, or "".
func (t *Task) Browsing() string {
	t = t.known()
	if t.Browser == nil {
		return ""
	}
	switch t.Attention() {
	case protocol.Working, protocol.Queued, protocol.NeedsYou, protocol.Blocked:
		return t.Browser.Host
	}
	return ""
}

// PhoneDevice is the person's own phone this task works on (D339): the one
// lent or asked for now (its card), else the one its stream asked for; "".
func (t *Task) PhoneDevice() string {
	t = t.known()
	if t.Card != nil && t.Card.Handset != nil && t.Card.Handset.Device != "" {
		return t.Card.Handset.Device
	}
	if t.Phone != nil {
		return t.Phone.Device
	}
	return ""
}

// known is the task, or an empty one for a task this Mac doesn't hold (one let go of long ago, another
// partner's): whoever asks a task for its title or state gets nothing, never a crash. A picture's 来自 crashed
// the app this way on 2026-12-27.
func (t *Task) known() *Task {
	if t == nil {
		return &Task{}
	}
	return t
}

// SendFor returns the user's send that a logged task_event echoes, or nil.
func (t *Task) SendFor(seq int64) *Send {
	t = t.known()
	for _, s := range t.Sends {
		if s.Seq == seq {
			return s
		}
	}
	return nil
}

// Title is the task's title.
func (t *Task) Title() string {
	t = t.known()
	switch {
	case t.Card != nil && t.Card.Mark != nil && t.Card.Mark.Name != "":
		return t.Card.Mark.Name // D285: the person's own name for it, everywhere
	case t.Open != nil && t.Open.Title != "":
		return t.Open.Title
	case t.Card != nil:
		return t.Card.Title
	}
	return ""
}

// Name is what lists call it (D1226): the person's own name, else the one it was given, else its title.
func (t *Task) Name() string {
	if t = t.known(); t.Card != nil && (t.Card.Mark == nil || t.Card.Mark.Name == "") && t.Card.Name != "" {
		return t.Card.Name
	}
	return t.Title()
}

// WholeTitle is the whole line that says the work: under a name of the person's, the title it had.
func (t *Task) WholeTitle() string {
	if t = t.known(); t.Card != nil && t.Card.Original != "" {
		return t.Card.Original
	}
	return t.Title()
}

// Attention is the task's live attention state. D661 (private research, 2026-11-27 §3.3): when the card
// carries core's one derived state, that is the answer, unless a newer live task_state has
// already moved past the card; the old lookup is the fallback for a home without it.
func (t *Task) Attention() protocol.Attention {
	t = t.known()
	if t.TruthNow() != nil {
		// Issue #293: an ending is off the board, not a stop. Keep the card's own ending word for
		// anything that opens it (dropped or superseded); both lanes are hidden.
		if t.Card.Truth.State == protocol.TruthEnded {
			if t.Card.Attention == protocol.Superseded {
				return protocol.Superseded
			}
			return protocol.Dropped
		}
		// D661 turn 2: a stopped task that now needs the person stands where its row can offer
		// Continue / Put down, never as a bare question card.
		if t.Card.Truth.State == protocol.TruthNeedsYou && t.Card.Truth.Needs == "stopped" {
			return protocol.Blocked
		}
		if a, ok := attentionOfTruth(t.Card.Truth.State); ok {
			return a
		}
	}
	switch {
	case t.State != nil:
		return t.State.Attention
	case t.Card != nil:
		return t.Card.Attention
	}
	return protocol.Queued
}

// attentionOfTruth maps core's one state to the attention a lane draws; ended is not a board word.
func attentionOfTruth(s protocol.TruthState) (protocol.Attention, bool) {
	switch s {
	case protocol.TruthNeedsYou:
		return protocol.NeedsYou, true
	case protocol.TruthWaiting, protocol.TruthStopped:
		return protocol.Blocked, true
	case protocol.TruthWorking:
		return protocol.Working, true
	case protocol.TruthDone:
		return protocol.Done, true
	case protocol.TruthFailed:
		return protocol.Failed, true
	case protocol.TruthEnded:
		return protocol.Dropped, true
	}
	return "", false
}

// LeftStopped (D1164): the person left it stopped: its one state on every surface, from core's truth.
func (t *Task) LeftStopped() bool {
	t = t.known()
	tr := t.TruthNow()
	return tr != nil && tr.Left
}

// HeldBy (D1229): the person's Stop stands on it while it rests, and what that holds, as core says it.
func (t *Task) HeldBy() *protocol.TruthHeld {
	if tr := t.TruthNow(); tr != nil {
		return tr.Held
	}
	return nil
}

// Truth is core's one derived state for the task: the only state every surface reads.
// TruthNow is core's derived state on the card while it is still the answer (D661): a live
// task_state that moved past the card is newer, and then the card's truth is old news.
func (t *Task) TruthNow() *protocol.TaskTruth {
	t = t.known()
	if t.Card != nil && t.Card.Truth != nil && (t.State == nil || t.State.Attention == t.Card.Attention) {
		return t.Card.Truth
	}
	return nil
}

// OwnRun (D1214): it rests while a program it waits for is still running on its computer: at work, and what is running; else "".
func (t *Task) OwnRun() string {
	if x := t.TruthNow(); x != nil && x.State == protocol.TruthWorking && x.Wait != nil {
		return x.Wait.Name
	}
	return ""
}

func (t *Task) Truth() *protocol.TaskTruth {
	t = t.known()
	if t.Card != nil {
		return t.Card.Truth
	}
	return nil
}

// Gist is the person-language line of the task's latest report, when the home made one.
func (t *Task) Gist() *protocol.TaskGist {
	t = t.known()
	if t.Card != nil {
		return t.Card.Gist
	}
	return nil
}

// HeldUnder says another row already shows this task's outside thing; the board leaves it out.
func (t *Task) HeldUnder() *protocol.HeldUnder {
	t = t.known()
	if t.Card != nil {
		return t.Card.HeldUnder
	}
	return nil
}

// Residency is where the task's session is now (provisioning while its place
// is being made).
func (t *Task) Residency() protocol.Residency {
	t = t.known()
	switch {
	case t.State != nil:
		return t.State.Residency
	case t.Card != nil:
		return t.Card.Residency
	}
	return ""
}

// Cant (D395) is why it couldn't start where it was to work, and what fixes
// it: the latest state's, else the card's.
func (t *Task) Cant() *protocol.CantStart {
	t = t.known()
	if t.State != nil {
		return t.State.Cant
	}
	if t.Card != nil {
		return t.Card.Cant
	}
	return nil
}

// Reason is why the task is in its state.
func (t *Task) Reason() string {
	t = t.known()
	switch {
	case t.State != nil && t.State.Reason != "":
		return t.State.Reason
	case t.Card != nil:
		return t.Card.Reason
	}
	return ""
}

// Place is where the task works.
func (t *Task) Place() protocol.Place {
	t = t.known()
	switch {
	case t.Open != nil:
		return t.Open.Place
	case t.Card != nil:
		return t.Card.Place
	}
	return protocol.Place{Kind: "none"}
}

// Report is the last report known.
func (t *Task) Report() *protocol.Report {
	t = t.known()
	if t.LastReport != nil {
		return t.LastReport
	}
	if t.Card != nil {
		return t.Card.LastReport
	}
	return nil
}

// Lent is whether the person has it in their own terminal (D1161), or it is on
// its way there or back.
func (t *Task) Lent() bool { return t != nil && t.Card != nil && t.Card.Terminal != nil }

// CanIntegrate is whether Merge into main / Open draft PR make sense: a
// repo task with a branch that holds something its base doesn't (core
// checks at report time; unknown counts as yes). Never on a failed task, nor
// while the person may be typing into its working copy (D1161).
func (t *Task) CanIntegrate() bool {
	t = t.known()
	p := t.Place()
	return !t.Lent() && t.Attention() != protocol.Failed && p.Kind == "repo" && p.Branch != "" && protocol.HasBranchChanges(t.Report())
}

// Who returns who does the task now and why: the latest body_selected,
// else the card's, else nil (a task from before D89).
func (t *Task) Who() *protocol.TaskBody {
	t = t.known()
	if t.Body != nil {
		return t.Body
	}
	if t.Card != nil {
		return t.Card.Body
	}
	return nil
}

// Harness, Model, Project, BodyReason come from who does it now, task_open
// or the card.
func (t *Task) Harness() string {
	t = t.known()
	if w := t.Who(); w != nil {
		return w.Harness
	}
	if t.Open != nil {
		return t.Open.Harness
	}
	if t.Card != nil {
		return t.Card.Harness
	}
	return ""
}

// Effort is the reasoning effort the task runs at, when the user picked one (D202).
func (t *Task) Effort() string {
	t = t.known()
	if w := t.Who(); w != nil {
		return w.Effort
	}
	if t.Open != nil && t.Open.Effort != "" {
		return t.Open.Effort
	}
	if t.Card != nil {
		return t.Card.Effort
	}
	return ""
}

func (t *Task) Model() string {
	t = t.known()
	if w := t.Who(); w != nil {
		return w.Model
	}
	if t.Open != nil && t.Open.Model != "" {
		return t.Open.Model
	}
	if t.Card != nil {
		return t.Card.Model
	}
	return ""
}

func (t *Task) Project() string {
	t = t.known()
	if t.Open != nil {
		return t.Open.Project
	}
	if t.Card != nil {
		return t.Card.Project
	}
	return ""
}

// ProjectKey (D654, private research, 2026-11-27 §3.2): the project identity core derived. Never a folder
// name: the Mac reads what the home sent.
func (t *Task) ProjectKey() string {
	t = t.known()
	if t.Open != nil && t.Open.ProjectKey != "" {
		return t.Open.ProjectKey
	}
	if t.Card != nil {
		return t.Card.ProjectKey
	}
	return ""
}

// ProjectName is the name the project row shows, from core (its rename, else the repo's name).
func (t *Task) ProjectName() string {
	t = t.known()
	if t.Open != nil && t.Open.ProjectName != "" {
		return t.Open.ProjectName
	}
	if t.Card != nil && t.Card.ProjectName != "" {
		return t.Card.ProjectName
	}
	// An older home sends only the project's old name; it is still core's, never re-derived here.
	return t.Project()
}

// ProjectGroup: "computer" for 电脑上的事 / On your computers (an errand or machine set-up), "none"
// for 不在项目里 / Not in a project; "" when the task has a project key.
func (t *Task) ProjectGroup() string {
	t = t.known()
	if t.Card != nil {
		return t.Card.ProjectGroup
	}
	return ""
}

func (t *Task) BodyReason() string {
	t = t.known()
	if t.Open != nil && t.Open.BodyReason != "" {
		return t.Open.BodyReason
	}
	if t.Card != nil {
		return t.Card.BodyReason
	}
	return ""
}

// deviceOfPlace is the computer a place names ("local" for the home).
func deviceOfPlace(p protocol.Place) string {
	if p.Device == "" {
		return "local"
	}
	return p.Device
}

// Store is the client's state.
type Store struct {
	// Partners are every partner on the home (D309); nil with one, or a
	// home without them. PartnerAnswer is the last partners frame that
	// answered this window's own add or set (its ClientID, WbError).
	Partners      []protocol.PartnerInfo
	PartnerAnswer *protocol.ServerFrame
	// Figures are the home's figure folders (#374), from the partners frame.
	Figures []protocol.CustomFigureInfo
	// Past is 做过的事 / Past tasks (D285, past.go).
	Past PastState
	// Mentions is the composers' @ and / lists (D534, mentions.go).
	Mentions MentionsState
	// Did is 替你做过的 / Done for you (D300, did.go).
	Did DidState
	// Shadow is the review of what the shadow noticed (D674, shadow.go).
	Shadow ShadowState
	// D591: the week's count (usage.go).
	Usage UsageState
	// KeepPages (D511) are the Keeps' pages this window read (keep_result),
	// by id; KeepsVersion counts their changes.
	KeepPages    map[string]*protocol.KeepPage
	KeepsVersion int
	// KeepChanged and KeepProposals (D533) are, by Keep, the last edit's
	// result (keep_changed) and the rules read from edited words (keep_proposal).
	KeepChanged map[string]*protocol.KeepEditFrame
	// D893: the last chat_groups answer (the Auto page's picker).
	ChatGroups *protocol.ChatGroupsFrame
	// D967: the last standin frame (nil until asked for).
	StandIn *protocol.StandInFrame
	// D967 phase 2: the stand-in's undoable defaults waiting, by decision id (how each is undone).
	StandInDefaults map[string]string
	// Views (D662) are the person's saved views as the home last said them.
	Views         []protocol.BoardView
	KeepProposals map[string]*protocol.KeepEditFrame

	// SetAside counts, per sender and day ("from|2026-11-10"), the messages
	// over its daily quota (D163); one quiet line says how many.
	SetAside map[string]int
	// Pings folds an own agent's contact tests answered by code (D418) into
	// one line, by the first one's seq.
	Pings    map[int64]*PingGroup
	pingAt   map[string]int64
	lastPing struct {
		key string
		seq int64
		at  time.Time
	}
	// ActionResults are action_result frames not yet shown to the user.
	ActionResults []protocol.ServerFrame
	// First is the empty conversation's words from the home (D149); nil
	// from an older Ducter, which gets the client's own everyday ones.
	First *protocol.FirstScreen
	// KeyResults are key_add_result answers by clientId (D298).
	KeyResults  map[string]*protocol.KeyResult
	Persona     string
	PersonaName string
	// Machine is the welcome's hash of the machine the main runs on ("" from
	// an older Ducter): it says whether place paths are on this computer.
	Machine string
	HeadSeq int64
	// Cursor is the highest seq applied from the live stream.
	Cursor int64
	// ReadUpTo is the last read receipt.
	ReadUpTo int64
	// ChannelSeq is the newest channel event the user can see (read
	// receipts don't count, or reading would never settle).
	ChannelSeq int64

	Channel []*Entry
	bySeq   map[int64]*Entry
	// Older is the conversation's paging back, a page at a time (D509, older.go).
	Older     OlderState
	Jobs      map[string]*Job
	Decisions map[string]*DecisionState
	// D1288: the home keeps a map of the tasks; LandTold, it was told on this socket that this window shows it.
	KnowsLand, LandTold bool
	// RetriedBy (#388): a write card whose write failed on Go → the card
	// that asks again, corrected (it says so). The earlier one folds away.
	RetriedBy map[string]string
	// AskedAgain (D965): a card answered for the person and
	// taken back -> the card that asks it again.
	AskedAgain map[string]string
	// KeyCopies (D539): what a copy card's Go did, by decision: the
	// computers that got the key and those that didn't (why).
	KeyCopies map[string]*protocol.KeyCopy
	// MoveIns (D869 phase 2): how a sent ChatGPT export went, the latest
	// per card (its bringing and done lines) and per message (its reading
	// and nothing-found lines, under it).
	MoveIns      map[string]*protocol.MoveIn
	MoveInsByMsg map[int64]*protocol.MoveIn
	// PassedOn is the partner the person's words at a seq went to (switch or
	// pass), by that message's seq: one line under them.
	PassedOn map[int64]*protocol.PassedOn
	// KeptKeys (D539): the keys Ducter keeps on each computer, by device,
	// as it last answered (names only).
	KeptKeys map[string]*protocol.ServerFrame
	// sentReplies (D470 round 2): replies shown as sent, by the message answered and the words.
	sentReplies map[string]bool
	Tasks       map[string]*Task
	// FindStates are each find's latest change (D165), by find id.
	FindStates map[string]*protocol.FindState
	// FindSends are each drafted reply's sending (D403), apart from the reactions;
	// FindAsks the find's Go asked again (after 撤回 or a failed send).
	FindSends map[string]*protocol.FindState
	FindAsks  map[string]string
	// FindSeq is the seq of the note each find is in (D403: 看草稿 finds it).
	FindSeq map[string]int64
	// DecisionCalls are the latest connection_call of each decision's Go,
	// by decision id (D222: a calendar change settles from it).
	DecisionCalls map[string]*protocol.ConnectionCall
	// WordsSends are each send in the person's own words, its latest record
	// by call id (D832); WordsAt is when its sending began.
	WordsSends map[string]*protocol.ConnectionCall
	WordsAt    map[string]string
	// LastUserSeq is the user's latest message.
	LastUserSeq int64
	notes       map[string]*Entry
	sets        map[string]*Entry
	// asksWaiting (D426) holds lines that came before their message was
	// loaded (a history page), until it is.
	asksWaiting map[int64]*protocol.Asks
	// cardsWaiting holds cards that came before their message was loaded
	// (history paging), kept until it is.
	cardsWaiting map[int64][]protocol.SubjectCard
	// cardsGone holds cards that left a message not loaded yet (D1266: a row
	// stands in one place): its older page must not bring them back.
	cardsGone map[int64][]protocol.SubjectCard
	// CardsWithdrawn holds the keys of cards taken back for good (their work
	// never started), not of ones that moved to other words (D1266).
	CardsWithdrawn map[string]bool
	// WentOn holds the tasks whose card left a message for newer words, by the
	// message: its own menu still opens them (D1266).
	WentOn map[int64][]string
	// asksAsked, asksWanted (D481): the questions asked for (asks_get) on
	// this socket, and those to ask for now.
	asksAsked  map[string]bool
	asksWanted []string
	OnHand     *protocol.OnHand
	// Follows (D1153) are the sheets of tasks that each follow one thing to its end: tasks, never Autos.
	Follows []protocol.KeepSheet
	// AwayNow (D454) are the tasks and groups removed from Tasks in this
	// window, before the home's next On hand says so.
	AwayNow map[string]bool
	// Waiters are the waiters known, by id (from waiter events and the
	// snapshot's armed list).
	Waiters map[string]*protocol.Waiter
	// Missed are the task-less waits that ended unmet (D145), by id.
	Missed map[string]*protocol.Waiter
	// Arrived is when a task's wait came true (D115): its card pops and glides into Working.
	Arrived map[string]time.Time
	// Errors are the server's error frames, newest last.
	Errors []string
	// Welcomed is set once the server said welcome on this store.
	Welcomed bool

	// Devices is Your devices and abilities, as the server last sent it;
	// DevicesAt is when (zero until the first devices frame).
	Devices   []protocol.DeviceView
	Reach     *protocol.Reach
	DevicesAt time.Time
	// UpdateAll is 全部更新 / Update all as the home last said it (D224):
	// the offer, what can't take part, and the plan under way; nil from a
	// home before it.
	UpdateAll *protocol.UpdateAllView
	// Cua is 装 cua-driver / installing cua-driver on the home as the last
	// devices frame said it (D692, issue #278); nil when none runs.
	Cua *protocol.CuaSetupView
	// AbilityResults are ability_result frames not yet handled by the view.
	AbilityResults []protocol.ServerFrame
	// Live is the live view of Ducter's browser while the user signs in
	// (D151); nil when none is open. LiveClosed is the last close the view
	// has not said yet. BrowserSites is Devices › 上网's signed-in sites.
	Live         *LiveView
	LiveClosed   *protocol.ServerFrame
	BrowserSites *protocol.ServerFrame
	// BrowserExit (D840) is the last browser_exit answer: 出口 / Exit as it
	// stands on the device it names (Device "", the home), or why a save
	// was refused (Problem). The Exit block reads it only when its Device
	// is the card's own.
	BrowserExit *protocol.ServerFrame
	// Phone is Ducter's phone (D217): its live view, install sheet and results.
	Phone PhoneState
	// Saved is 设置 › 密码和银行卡 / Passwords & cards (D191): names, last four, where used; never a secret.
	Saved *protocol.ServerFrame
	// Channels is 设置 › 聊天软件 / Chat apps (D276); ChannelResults, the answers to
	// connect and code (the views read and drop them). Never a token.
	Channels       *protocol.ServerFrame
	ChannelResults []protocol.ServerFrame
	// Sources is 设置 › 待办来源 / To-do sources (D341), nil until asked;
	// SourceItems the latest pick list by its clientId; SourceResults the
	// answers to add, set and remove (the views read and drop them).
	Sources       *protocol.SourcesView
	SourceItems   map[string]*protocol.SourcesFrame
	SourceResults []protocol.SourcesFrame
	// Imports is 设置 › 导入 / Import (D655): the one source's row and Past tasks' offer;
	// ImportAnswers are the answers to a consent, a run or a removal (the views read and drop them).
	Imports       *protocol.ImportsFrame
	ImportAnswers []protocol.ImportsFrame
	// Library is 设置 › 账号 / Accounts' three source tiles (D847), nil until asked.
	Library *protocol.LibraryFrame
	// Themes (D673): Settings › 外观和声音 / Look and sound's installed themes.
	Themes       *protocol.ThemesFrame
	ThemeAnswers []protocol.ThemesFrame
	// SourcePlugins (D830): Settings › Plugins › Sites; SourcePluginAnswers: install and
	// removal answers (the view reads and drops them).
	SourcePlugins       *protocol.SourcePluginsFrame
	SourcePluginAnswers []protocol.SourcePluginsFrame
	// AcpAgents and AcpFound (issue #343, D772): each computer's own ACP agents and what was
	// found on it, by device id ("local" = the home); AgentAdded: the last add's answer.
	AcpAgents  map[string]*protocol.AcpAgentsFrame
	AcpFound   map[string]*protocol.AcpAgentsFoundFrame
	AgentAdded *protocol.AcpAgentAddedFrame
	// PairCode is the newest pairing code the server minted for this app.
	PairCode *protocol.ServerFrame
	// Lend is 加一台做事的电脑 / Add a computer for tasks's code as last said (D347):
	// the waiting frame with its line, then joined and here for that code.
	Lend *protocol.ServerFrame
	// Renamed is the server's answer to the last 改名字 / Rename.
	Renamed *protocol.ServerFrame
	// DeviceResult is the server's answer to the last 断开 / Disconnect or
	// 更新 / Update on a device's card (D148).
	DeviceResult *protocol.ServerFrame
	// Settings and Mem are the partner's settings and memory, as last sent
	// (nil until the first settings frame); Forgot the last forget's
	// outcome, until the view shows it.
	Settings *protocol.Settings
	Mem      *protocol.MemView
	// Bridge is the persona's own connection row (D205), as last sent.
	Bridge *protocol.BridgeView
	// SettingsN counts the settings frames applied (D664: the home's answer to a look again at
	// Nowledge Mem's setup ends its spinner, even when nothing changed).
	SettingsN int
	// OwnAgents (D332): the AI agents the person runs themselves on the home.
	OwnAgents []string
	// Helpers (D494): the home's helpers, from the settings frame.
	Helpers []protocol.HelperView
	// BrainNow is what the partner thinks with right now (D150).
	BrainNow *protocol.BrainNow
	// BrainOptions is D536: what each partner's own 想事情用 may offer.
	BrainOptions []protocol.BrainOption
	// Connections (D96), once asked for; nil means not yet. Oo is what the
	// oo CLI is set up with. ConnResult is the last add/remove answer, for
	// the page to turn into one line.
	Connections []protocol.ConnectionView
	ConnAsked   bool
	// ConnReads is 看了哪些 / What it read today, by connection (D166).
	ConnReads map[string][]protocol.ReadLine
	// Day is 今天看了什么 / What it looked at today (D226), as last asked.
	Day        *protocol.ProactiveDay
	Oo         *protocol.OoDetect
	ConnResult *protocol.ServerFrame
	// SignIn is the device sign-in in progress or just ended (D193); nil
	// when none. VoiceResult is the last phone_voice answer, until the
	// phone card takes it.
	SignIn      *protocol.SignInView
	VoiceResult *protocol.ServerFrame
	// D218: the own-number card, and its last refusal (number, key, busy).
	OwnPhone  *protocol.OwnPhoneView
	OwnAnswer string
	// D278: a call sheet's dial on the person's phone, by call id: asking,
	// done (How: rang | dialer | note) or failed (Reason).
	Dials  map[string]*Dial
	Forgot *protocol.Forgot
	// Corrected is how the last memory_correct went (D304), until shown.
	Corrected *protocol.Forgot
	// D329: UndoFailed is the Noted line whose 撤销 Mem didn't take (0: none).
	UndoFailed int64
	// MemQuery is what Settings › 记忆's search asks now; MemFound is Mem's
	// answer to it (D321), nil until one comes.
	MemQuery string
	MemFound *protocol.MemFound
	// MemSettleFailed is the ask Nowledge Mem didn't take (D465): it's back, with a line.
	MemSettleFailed string
	// Recalled is the one 想起了 / Remembered line under a message, by the
	// seq of the message it stands under (D304).
	Recalled map[int64]*Recalled
	// Listed is the one whole-list line under an answer about what it remembers
	// (D689), by the seq of the message it stands under.
	Listed map[int64]*Listed
	// SetLines (D815, 说一声就改) are the setting lines under the
	// partner's replies, oldest first.
	SetLines []SetLine
	// OutOps (D433) is each outgoing Bridge message's latest word, by its op:
	// sending, sent, failed, unknown or unconfirmed, so 最近 / Recently can
	// say one that hasn't gone, not only the ones that did.
	OutOps map[string]*Entry
	// TaskPeers (D448) is a task's own exchanges with another agent that
	// never show in the conversation (its follow-ups with no card, the
	// answers that went into it), for 最近 / Recently.
	TaskPeers []*Entry
	// BridgeReceipts (D619) is the latest read receipt Mem gave for a
	// sent message, by "op:<opId>" and "msg:<messageId>": 已送达 / 已读 /
	// 「{n}/{m} 已读」 beside the time, and nothing when none is available.
	BridgeReceipts map[string]*protocol.BridgeReceipt
	// Rules are 你的规则 / Your rules, as last sent (nil until a rules
	// frame; RulesAt says one came). Candidates are who could do a task,
	// by task id, as last asked; SwitchResults the switch answers not yet
	// shown (D89).
	Rules []protocol.RuleView
	// RuleDefaults: the built-in default per kind of work (D372).
	RuleDefaults []protocol.KindDefault
	// RulesMax (D1087): how many rules the home keeps at most; 0 unknown.
	RulesMax int
	// Standing (D413): 不用问我的 / Without asking.
	Standing []protocol.StandingView
	// Nevers (D774, #353): connection writes set to Never.
	Nevers  []protocol.ConnNever
	RulesAt time.Time
	// Pins are 置顶 / Pinned, newest first, as the home last sent (D381);
	// PinRefused is why the last pin didn't happen, until shown.
	Pins       []protocol.PinView
	PinRefused string
	// Apps (D405) are the person's apps (the default conversation's), newest change first.
	Apps []protocol.AppMeta
	// AppIdeas (D410): while there are no apps, first ones to say, from what the home knows.
	AppIdeas   []protocol.AppIdea
	Candidates map[string][]protocol.Candidate
	// AccountUsage is each agent's account limits as the home last
	// answered (D288), by UsageKey.
	AccountUsage  map[string]AccountAnswer
	SwitchResults []protocol.ServerFrame

	// Activity is what the partner is doing while the user waits on its
	// reply (D104), nil between turns; ActivityAt is when this app first
	// saw that step (its own clock, so a skewed server can't make it look
	// slow); ActivityEndedAt is the channel seq at which a turn last ended:
	// a user message at or before it has had its turn.
	Activity        *protocol.PartnerActivity
	ActivityAt      time.Time
	ActivityEndedAt int64

	// New task (D128): what the card offers, as last sent (nil until asked);
	// NewTaskResults the task_new answers and OpenRequests the open_task
	// frames (`ducter open`) the view has not taken yet.
	NewTaskOptions *protocol.ServerFrame
	NewTaskResults []protocol.ServerFrame
	// FolderBrowse is the last folder_browse answer (D203, Find a folder…).
	FolderBrowse *protocol.ServerFrame
	// FolderChange is the last folder_change answer (D611), until a row takes it.
	FolderChange *protocol.ServerFrame
	OpenRequests []string
}

// Device returns a device of Your devices and abilities by id, or nil.
func (s *Store) Device(id string) *protocol.DeviceView {
	for i := range s.Devices {
		if s.Devices[i].ID == id {
			return &s.Devices[i]
		}
	}
	return nil
}

// New makes an empty store.
func New() *Store {
	return &Store{
		PersonaName:   "Ducter",
		bySeq:         map[int64]*Entry{},
		Jobs:          map[string]*Job{},
		Decisions:     map[string]*DecisionState{},
		RetriedBy:     map[string]string{},
		Tasks:         map[string]*Task{},
		FindStates:    map[string]*protocol.FindState{},
		FindSends:     map[string]*protocol.FindState{},
		FindAsks:      map[string]string{},
		FindSeq:       map[string]int64{},
		DecisionCalls: map[string]*protocol.ConnectionCall{},
		notes:         map[string]*Entry{},
		Waiters:       map[string]*protocol.Waiter{},
		Missed:        map[string]*protocol.Waiter{},
		Mentions: MentionsState{
			Slash:   map[string]*protocol.SlashList{},
			SlashAt: map[string]int64{},
		},
	}
}

// Stale reports whether a welcome comes from a Log that no longer holds
// what this store has seen (the backend's data was reset): its head is
// behind the cursor. The store must then start over.
func (s *Store) Stale(f protocol.ServerFrame) bool {
	return f.T == "welcome" && s.Cursor > 0 && f.HeadSeq < s.Cursor
}

// Reset forgets everything, for a Log that started over.
func (s *Store) Reset() {
	*s = *New()
}

// Apply applies one server frame.
func (s *Store) Apply(f protocol.ServerFrame) {
	switch f.T {
	case "welcome":
		s.Persona, s.HeadSeq, s.Machine = f.Persona, f.HeadSeq, f.Machine
		s.Welcomed = true
		s.KnowsLand, s.LandTold = slices.Contains(f.Can, "land"), false // D1288
		s.Older.Asked = 0                                               // D509: a page asked on the old socket never comes
		s.asksAsked, s.asksWanted = nil, nil                            // D481: a new socket asks again for what it still lacks
		// D284: a new socket: what a task's history missed meanwhile is asked
		// again when it opens, and a request the old socket carried is gone.
		for _, t := range s.Tasks {
			t.HistStale = t.HistStale || t.HistoryLoaded
			t.HistPending, t.histAsk = false, 0
			// D320: live events may be missed until the next window: the
			// stretch through the newest ends at what is held, and the
			// index is asked again from its last turn.
			t.endLive()
			t.IndexStale = t.IndexStale || t.Index != nil
			t.IndexPending = false
		}
		if f.PersonaName != "" {
			s.PersonaName = f.PersonaName
		}
	case "partners":
		s.Partners = f.Partners
		s.Figures = f.Figures
		if f.ClientID != "" {
			fc := f
			s.PartnerAnswer = &fc
		}
		for _, p := range f.Partners {
			if p.ID == f.Shown && p.Name != "" {
				s.PersonaName = p.Name
			}
		}
	case "first_screen":
		s.First = f.First
	case "key_add_result":
		if s.KeyResults == nil {
			s.KeyResults = map[string]*protocol.KeyResult{}
		}
		if f.KeyResult != nil {
			s.KeyResults[f.ClientID] = f.KeyResult
		}
	case "devices":
		for i := range f.Devices {
			dropStaleFailure(f.Devices[i].Update)
			for j := range f.Devices[i].Harnesses {
				dropStaleAgentUpdate(&f.Devices[i].Harnesses[j])
			}
		}
		// D291: a name from before shows as the model alone
		// ("iPad · Ducter" → "iPad"); the core renames them once too.
		for i := range f.Devices {
			f.Devices[i].Name = ShownDeviceName(f.Devices[i].Name)
		}
		if f.Reach != nil {
			for i := range f.Reach.Clients {
				f.Reach.Clients[i].Name = ShownDeviceName(f.Reach.Clients[i].Name)
			}
		}
		s.Devices, s.Reach, s.DevicesAt = f.Devices, f.Reach, time.Now()
		s.UpdateAll = f.UpdateAll
		s.Cua = f.Cua
	case "ability_result":
		s.AbilityResults = append(s.AbilityResults, f)
	case "live", "live_frame", "live_turn", "live_doing":
		s.applyLive(f)
	case "phone_view", "phone_frame", "phone_doing", "phone_did", "phone_terms", "phone_install_result", "phone_erase_result":
		s.applyPhone(f)
	case "channels":
		fc := f
		s.Channels = &fc
	case "channel_result":
		s.ChannelResults = append(s.ChannelResults, f)
	case "sources":
		if f.Sources != nil && f.Sources.View != nil {
			s.Sources = f.Sources.View
		}
	case "imports":
		if f.Imports != nil {
			s.Imports = f.Imports
		}
	case "library":
		if f.Library != nil {
			s.Library = f.Library
		}
	case "import_answer":
		if f.Imports != nil {
			s.ImportAnswers = append(s.ImportAnswers, *f.Imports)
		}
	case "themes":
		if f.Themes != nil {
			s.Themes = f.Themes
		}
	case "source_plugins":
		if f.SourcePlugins != nil {
			s.SourcePlugins = f.SourcePlugins
		}
	case "source_plugin_answer":
		if f.SourcePlugins != nil {
			s.SourcePluginAnswers = append(s.SourcePluginAnswers, *f.SourcePlugins)
		}
	case "theme_answer":
		if f.Themes != nil {
			s.ThemeAnswers = append(s.ThemeAnswers, *f.Themes)
		}
	case "agents":
		if f.Agents != nil {
			if s.AcpAgents == nil {
				s.AcpAgents = map[string]*protocol.AcpAgentsFrame{}
			}
			s.AcpAgents[acpDevice(f.Agents.Device)] = f.Agents
		}
	case "agents_found":
		if f.AgentsFound != nil {
			if s.AcpFound == nil {
				s.AcpFound = map[string]*protocol.AcpAgentsFoundFrame{}
			}
			s.AcpFound[acpDevice(f.AgentsFound.Device)] = f.AgentsFound
		}
	case "agent_added":
		if f.AgentAdded != nil {
			s.AgentAdded = f.AgentAdded
		}
	case "source_items_result", "pile_items_result", "pile_result", "pile_find_result", "pile_how_result", "group_review_result": // D359, D385: the pile's answers by clientId too
		if f.Sources != nil {
			if s.SourceItems == nil {
				s.SourceItems = map[string]*protocol.SourcesFrame{}
			}
			s.SourceItems[f.Sources.ClientID] = f.Sources
		}
	case "source_result":
		if f.Sources != nil {
			s.SourceResults = append(s.SourceResults, *f.Sources)
		}
	case "saved":
		fc := f
		s.Saved = &fc
	case "kept_keys": // D539
		fc := f
		if s.KeptKeys == nil {
			s.KeptKeys = map[string]*protocol.ServerFrame{}
		}
		s.KeptKeys[f.Device] = &fc
	case "browser_sites":
		fc := f
		s.BrowserSites = &fc
	case "browser_exit": // D840
		fc := f
		s.BrowserExit = &fc
	case "pair_code":
		fc := f
		s.PairCode = &fc
	case "lend":
		// D347: the asking window's frame carries the line; the later ones
		// for the same code keep it (they don't repeat it). Another
		// window's lend, never asked here, is left alone.
		fc := f
		if s.Lend != nil && s.Lend.Code == f.Code {
			if fc.LendLine == "" {
				fc.LendLine = s.Lend.LendLine
			}
			if fc.Address == "" {
				fc.Address, fc.SameNetwork = s.Lend.Address, s.Lend.SameNetwork
			}
			if fc.Check == "" {
				fc.Check = s.Lend.Check
			}
			s.Lend = &fc
		} else if f.State == "waiting" {
			s.Lend = &fc
		}
	case "rename_result":
		fc := f
		s.Renamed = &fc
	case "disconnect_result", "update_result", "agent_update_result", "agent_setup_result", "mem_setup_result", "records_allow_result", "mem_plugin_result", "anywhere_setup_result":
		fc := f
		s.DeviceResult = &fc
	case "settings":
		if f.Settings != nil {
			s.Settings = f.Settings
			// D309: the settings' name is the default partner's.
			if f.Settings.Name != "" && (s.Persona == "" || s.Persona == protocol.DefaultPartner) {
				s.PersonaName = f.Settings.Name
			}
		}
		if f.Mem != nil {
			s.Mem = f.Mem
		}
		s.BrainNow = f.BrainNow
		s.BrainOptions = f.BrainOptions
		s.Bridge = f.Bridge
		s.SettingsN++
		s.OwnAgents = f.OwnAgents
		s.Helpers = f.Helpers
		if f.Forgot != nil {
			s.Forgot = f.Forgot
		}
		if f.Corrected != nil {
			s.Corrected = f.Corrected
		}
		if f.Undid != nil && !f.Undid.OK {
			s.UndoFailed = f.Undid.Seq
		}
	case "proactive_day":
		s.Day = f.Day
	case "connection_reads":
		if s.ConnReads == nil {
			s.ConnReads = map[string][]protocol.ReadLine{}
		}
		s.ConnReads[f.ID] = append([]protocol.ReadLine{}, f.Reads...)
	case "connections":
		s.Connections, s.Oo, s.ConnAsked, s.OwnPhone = f.Connections, f.Oo, true, f.OwnPhone
		if s.Connections == nil {
			s.Connections = []protocol.ConnectionView{}
		}
	case "connection_result":
		fc := f
		s.ConnResult = &fc
	case "connection_signin":
		s.SignIn = f.SignIn
	case "handset_dial_result":
		if s.Dials == nil {
			s.Dials = map[string]*Dial{}
		}
		d := s.Dials[f.CallID]
		if d == nil {
			d = &Dial{}
			s.Dials[f.CallID] = d
		}
		if f.DialPhone != "" {
			d.Phone = f.DialPhone
		}
		if f.OK {
			d.Phase, d.How, d.Reason = "done", firstOr(f.How, "rang"), ""
		} else {
			d.Phase, d.Reason = "failed", firstOr(f.Reason, "failed")
		}
	case "own_phone_result":
		s.OwnAnswer = f.Reason
		if s.OwnAnswer == "" {
			s.OwnAnswer = "phone"
		}
	case "phone_voice_result":
		fc := f
		s.VoiceResult = &fc
	case "sent":
		if t := s.Tasks[f.TaskID]; t != nil {
			for i, sd := range t.Sends {
				if f.ClientID != "" && sd.ClientID != f.ClientID || f.ClientID == "" && (sd.Delivered != "" || sd.Failed != "") {
					continue
				}
				sd.Delivered = f.Delivered
				// D325: held at the home: a chip over the composer now
				// (the card's Held), not a bubble.
				if f.Delivered == protocol.DeliveryQueued && f.ClientID != "" && sd.Seq == 0 {
					t.Sends = append(t.Sends[:i:i], t.Sends[i+1:]...)
				}
				break
			}
		}
	case "folder_changes":
		if t := s.Tasks[f.TaskID]; t != nil {
			t.Folder = f.FolderChanges
		}
	case "rules":
		s.Rules, s.RuleDefaults, s.RulesMax, s.RulesAt = f.Rules, f.Defaults, f.RulesMax, time.Now()
		s.Standing = f.StandingList
		s.Nevers = f.Nevers
	case "pins":
		s.Pins, s.PinRefused = f.Pins, f.Refused
	case "apps":
		if f.AppsF != nil {
			s.Apps, s.AppIdeas = f.AppsF.Apps, f.AppsF.Ideas
		}
	case "candidates":
		if s.Candidates == nil {
			s.Candidates = map[string][]protocol.Candidate{}
		}
		s.Candidates[f.TaskID] = f.Candidates
	case "account_usage":
		if s.AccountUsage == nil {
			s.AccountUsage = map[string]AccountAnswer{}
		}
		s.AccountUsage[UsageKey(f.Harness, f.Device)] = AccountAnswer{Usage: f.AccountUsage, Why: f.Why, At: time.Now()}
	case "task_new_options":
		fc := f
		s.NewTaskOptions = &fc
	case "task_new_place", "task_new_result", "project_add_result", "project_clone_result", "project_new_result", "git_login_state":
		s.NewTaskResults = append(s.NewTaskResults, f)
	case "folder_browse_result":
		fc := f
		s.FolderBrowse = &fc
	case "folder_change_result":
		fc := f
		s.FolderChange = &fc
	case "open_task":
		if f.TaskID != "" {
			s.OpenRequests = append(s.OpenRequests, f.TaskID)
		}
	case "action_result":
		// A switch is not a task action the result line shows (Merge stays as it was).
		if f.Action == "switch" {
			s.SwitchResults = append(s.SwitchResults, f)
			return
		}
		if t := s.Tasks[f.TaskID]; t != nil {
			fc := f
			t.Acting, t.Unsure, t.Acted, t.ActedSeq = "", "", &fc, s.HeadSeq
		}
		s.ActionResults = append(s.ActionResults, f)
	case "events":
		for _, ev := range f.Events {
			s.ApplyEvent(ev)
			s.Cursor = max(s.Cursor, ev.Seq)
		}
	case "on_hand":
		if f.OnHand != nil {
			s.applyOnHand(f.OnHand)
			s.Views = f.OnHand.Views
		}
	case "view_saved":
		s.Views = f.Views
	case "channel_history":
		s.applyOlder(f) // D509 (older.go)
	case "task_history":
		t := s.task(f.TaskID)
		for _, ev := range f.Events {
			s.ApplyEvent(ev)
		}
		// A home before D284 says nothing of more: a full page may have more
		// (at worst one more page comes back empty).
		page := f
		if f.AfterSeq == nil {
			page.More = f.More || (t.histAsk > 0 && len(f.Events) >= t.histAsk)
		}
		// D1068: what an open costs, for the next look: a newest window over a second is logged.
		if !t.histAt.IsZero() && f.AfterSeq == nil && f.BeforeSeq == 0 {
			if d := time.Since(t.histAt); d > time.Second {
				log.Printf("ducter: task %s: its newest window took %v (%d events)", f.TaskID, d.Round(10*time.Millisecond), len(f.Events))
			}
		}
		t.HistPending, t.histAsk, t.histAt = false, 0, time.Time{}
		if f.AfterSeq == nil && f.BeforeSeq == 0 {
			t.HistoryLoaded, t.HistStale = true, false
		}
		// D320: what the page holds whole joins the spans; a window that
		// meets what was held keeps the cache whole (D284).
		if sp, ok := protocol.SpanOfPage(page); ok {
			t.Spans = protocol.AddSpan(t.Spans, sp)
		}
		t.histFromTail()
	case "task_index":
		// D320: the task's session index; with FromSeq, its turns from
		// there replace the ones held.
		if f.Index == nil {
			return
		}
		t := s.task(f.TaskID)
		t.Index = protocol.JoinIndex(t.Index, f.Index, f.FromSeq)
		t.IndexStale, t.IndexPending = false, false
		t.Version++
	case "task_list":
		// The list of the open task, whole each time; without one, the task has none.
		if f.TaskID != "" {
			s.task(f.TaskID).List = f.List
		}
	case "activity":
		switch {
		case f.Activity == nil:
			s.Activity = nil
			s.ActivityEndedAt = s.ChannelSeq
		case s.Activity == nil || s.Activity.Step != f.Activity.Step || s.Activity.About != f.Activity.About || s.Activity.Source != f.Activity.Source:
			s.Activity, s.ActivityAt = f.Activity, time.Now()
		default:
			s.Activity = f.Activity // D1274: the held line comes without starting the step's time again
		}
	case "past_result", "past_marked", "ongoing_result", "outside_adopted", "outside_hidden":
		s.applyPast(f) // D285 (past.go)
	case "keep_result":
		if s.KeepPages == nil {
			s.KeepPages = map[string]*protocol.KeepPage{}
		}
		if f.Keep != nil {
			s.KeepPages[f.ID] = f.Keep
		} else {
			delete(s.KeepPages, f.ID)
		}
		s.KeepsVersion++
	case "standin":
		s.StandIn = f.StandIn
		s.StandInDefaults = f.StandInDefaults
	case "chat_groups":
		s.ChatGroups = f.ChatGroups
		s.KeepsVersion++
	case "keep_changed":
		if s.KeepChanged == nil {
			s.KeepChanged = map[string]*protocol.KeepEditFrame{}
		}
		if f.KeepEdit != nil {
			s.KeepChanged[f.ID] = f.KeepEdit
		}
		s.KeepsVersion++
	case "keep_proposal":
		if s.KeepProposals == nil {
			s.KeepProposals = map[string]*protocol.KeepEditFrame{}
		}
		if f.KeepEdit != nil {
			s.KeepProposals[f.ID] = f.KeepEdit
		}
		s.KeepsVersion++
	case "made_result":
		s.applyMade(f) // D383 (past.go)
	case "mention_list", "slash_list":
		s.applyMentions(f) // D534 (mentions.go)
	case "past_steps_result", "past_forked":
		s.applyPastSteps(f) // D391 (past.go)
	case "did_result":
		s.applyDid(f) // D300 (did.go)
	case "shadow_review_result":
		s.applyShadow(f) // D674 (shadow.go)
	case "usage_days_result":
		s.applyUsage(f) // D591 (usage.go)
	case "mem_answered":
		// D465: Mem refused: the ask comes back with the settings frame, and a line says so.
		if f.MemAnswered != nil {
			if f.MemAnswered.OK {
				s.MemSettleFailed = ""
			} else {
				s.MemSettleFailed = f.MemAnswered.ID
			}
		}
	case "mem_found":
		// D321: only the answer to what is asked now (a later word replaced an earlier one).
		if f.MemFound != nil && f.MemFound.Q == s.MemQuery {
			s.MemFound = f.MemFound
		}
	case "error":
		s.Errors = append(s.Errors, f.Message)
		// A refused task_send fails the oldest unacked send.
		if strings.HasPrefix(f.Message, "task_send:") {
			for _, t := range s.Tasks {
				if f.TaskID != "" && t.ID != f.TaskID { // D1159: the home says whose it was
					continue
				}
				for _, sd := range t.Sends {
					if sd.Delivered == "" && sd.Failed == "" && (f.ClientID == "" || sd.ClientID == f.ClientID) {
						sd.Why = f.Refusal
						sd.Failed = strings.TrimSpace(strings.TrimPrefix(f.Message, "task_send:"))
						return
					}
				}
			}
		}
	}
}

// UsageKey names one account's limits: the agent, and its computer when that
// isn't the home (D1165).
func UsageKey(harness, device string) string {
	if device == "" || device == "local" {
		return harness
	}
	return harness + " " + device
}

// AddSend records text the user is sending straight into a task.
func (s *Store) AddSend(taskID, text, clientID string) *Send {
	t := s.task(taskID)
	sd := &Send{Text: text, ClientID: clientID}
	t.Sends = append(t.Sends, sd)
	return sd
}

func (s *Store) task(id string) *Task {
	t := s.Tasks[id]
	if t == nil {
		t = &Task{ID: id, seqs: map[int64]bool{}}
		s.Tasks[id] = t
	}
	return t
}

// histFromTail says the stretch through the newest as D284's HistFrom and
// HistMore, for the rest of the app: from where every event to the newest
// is held, and whether the home has older ones.
func (t *Task) histFromTail() {
	for _, sp := range t.Spans {
		if sp.To != protocol.SpanEnd {
			continue
		}
		switch {
		case sp.From > 0:
			t.HistFrom, t.HistMore = sp.From, true
		case len(t.Events) > 0:
			t.HistFrom, t.HistMore = t.Events[0].Seq, false
		default:
			t.HistFrom, t.HistMore = 0, false
		}
	}
}

// endLive ends the stretch through the newest at the newest held (D320):
// a new socket may miss live events until the next window.
func (t *Task) endLive() {
	var last int64
	if n := len(t.Events); n > 0 {
		last = t.Events[n-1].Seq
	}
	var out []protocol.Span
	for _, sp := range t.Spans {
		if sp.To == protocol.SpanEnd {
			if last < sp.From {
				continue
			}
			sp.To = last
		}
		out = append(out, sp)
	}
	t.Spans = out
}

// IndexAsked notes a task_index request on its way (D320).
func (s *Store) IndexAsked(id string) { s.task(id).IndexPending = true }

// Evict lets go of every held event of the task outside keep and cuts its
// spans to it (D320: a window around what is on screen, and the newest).
// What an event added to the task (its report, its checkpoints) stays; one
// let go and loaded again is held again without being added twice.
func (s *Store) Evict(id string, keep []protocol.Span) {
	t := s.Tasks[id]
	if t == nil || len(keep) == 0 {
		return
	}
	out := t.Events[:0]
	for _, ev := range t.Events {
		if protocol.Covers(keep, ev.Seq, ev.Seq) {
			out = append(out, ev)
		}
	}
	if len(out) == len(t.Events) {
		return
	}
	clear(t.Events[len(out):])
	// A fresh array, so the far events' bodies are let go with the old one.
	t.Events = append([]protocol.LogEvent(nil), out...)
	t.Spans = protocol.CutSpans(t.Spans, keep)
	t.Version++
	t.histFromTail()
}

// Holds reports whether the task holds the event with seq.
func (t *Task) Holds(seq int64) bool {
	t = t.known()
	i := sort.Search(len(t.Events), func(i int) bool { return t.Events[i].Seq >= seq })
	return i < len(t.Events) && t.Events[i].Seq == seq
}

// HistoryAsked notes a task_history request on its way for limit events (D284).
func (s *Store) HistoryAsked(id string, limit int) {
	t := s.task(id)
	t.HistPending, t.histAsk, t.histAt = true, limit, time.Now()
}

// Task returns a task, or nil.
func (s *Store) Task(id string) *Task { return s.Tasks[id] }

func (s *Store) applyOnHand(o *protocol.OnHand) {
	s.OnHand = o
	// D1153: a task that follows one thing is that task, never an Auto: every list, count and @ reads
	// Keeps, so its sheet stands apart, for its own opened page.
	s.Follows = nil
	if o.Keeps != nil {
		autos := make([]protocol.KeepSheet, 0, len(o.Keeps))
		for _, k := range o.Keeps {
			if k.IsAuto() {
				autos = append(autos, k)
			} else {
				s.Follows = append(s.Follows, k)
			}
		}
		o.Keeps = autos
	}
	if o.Waiters != nil {
		// The snapshot lists the armed waiters: any other armed one we hold
		// has fired or been cancelled meanwhile.
		armed := map[string]bool{}
		for i := range o.Waiters {
			w := o.Waiters[i]
			armed[w.WaiterID] = true
			s.Waiters[w.WaiterID] = &w
		}
		for id, w := range s.Waiters {
			if w.State == protocol.WaiterArmed && !armed[id] {
				delete(s.Waiters, id)
			}
		}
	}
	if o.Missed != nil {
		s.Missed = map[string]*protocol.Waiter{}
		for i := range o.Missed {
			w := o.Missed[i]
			s.Missed[w.WaiterID] = &w
		}
	}
	for i := range o.Tasks {
		card := o.Tasks[i]
		t := s.task(card.TaskID)
		t.Card = &card
		if t.Unsure == "merge_pr" && t.MergeSaid() {
			t.Unsure = "" // D1159: a lost tap's outcome, come since
		}
		if t.OpenedAt == "" {
			t.OpenedAt = card.OpenedAt
		}
		if pd := card.PendingDecision; pd != nil {
			d := s.Decisions[pd.DecisionID]
			if d == nil {
				d = &DecisionState{Decision: pd.Decision.Asked()}
				s.Decisions[pd.DecisionID] = d
			}
			if d.AskedAt == "" {
				d.AskedAt = pd.AskedAt
			}
			if d.Question == "" {
				d.Decision = pd.Decision.Asked()
			}
			// D382: whether it is put off is the card's.
			d.Later = pd.Later
			if pd.BackAt != "" {
				d.BackAt = pd.BackAt
				d.DefaultAt = pd.DefaultAt // back, not seen yet: no countdown
			}
		}
		// A snapshot is newer than every task_state that arrived before it;
		// later task_state events override it again.
		// D472: with why it couldn't start, or the snapshot hides it (hel:
		// the page said 没成 with 再试一次 only, the reason nowhere).
		t.State = &protocol.TaskState{TaskID: card.TaskID, Attention: card.Attention, Residency: card.Residency, Reason: card.Reason, Cant: card.Cant}
		t.stateSeq = max(t.stateSeq, s.Cursor)
		if card.LastReport != nil {
			t.LastReport = card.LastReport
		}
	}
	if o.OpenAsks != nil {
		s.reconcileAsks(o.OpenAsks)
	}
}

// reconcileAsks (D481): On hand's openAsks is the one source of truth for
// "open". A question held open here that the home no longer has open,
// asked at or before the snapshot, closes now (its resolution was missed);
// one open at the home that isn't held here is asked for. Either way the
// home's own events follow (asks_get).
func (s *Store) reconcileAsks(a *protocol.OpenAsks) {
	open := map[string]bool{}
	for _, id := range a.IDs {
		open[id] = true
	}
	want := func(id string) {
		if s.asksAsked[id] {
			return
		}
		if s.asksAsked == nil {
			s.asksAsked = map[string]bool{}
		}
		s.asksAsked[id] = true
		s.asksWanted = append(s.asksWanted, id)
	}
	ids := make([]string, 0, len(s.Decisions))
	for id := range s.Decisions {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	aside := map[string]bool{}
	for _, id := range a.Aside {
		aside[id] = true
	}
	for _, id := range ids {
		d := s.Decisions[id]
		d.Aside = aside[id]
		if d.Elsewhere && open[id] {
			// Closed here only because the home once left it out.
			d.Resolved, d.Elsewhere = nil, false
		}
		if d.Resolved != nil || open[id] || d.Seq > a.AsOf {
			continue
		}
		opt := d.Pending
		if opt == "" {
			opt = "hold"
		}
		d.Resolved = &protocol.DecisionResolved{DecisionID: id, Option: opt, By: "ended", Settled: true}
		d.Pending, d.Elsewhere = "", true
		want(id)
	}
	for _, id := range a.IDs {
		if d := s.Decisions[id]; d == nil || d.Question == "" {
			want(id)
		}
	}
}

// TakeAsksWanted (D481) are the questions to ask the home for now
// (asks_get), each once a socket.
func (s *Store) TakeAsksWanted() []string {
	out := s.asksWanted
	s.asksWanted = nil
	return out
}

// ApplyEvent applies one Log event, from the live stream or a history.
// Events seen before are ignored.
func (s *Store) ApplyEvent(ev protocol.LogEvent) {
	body, err := ev.Typed()
	if err != nil || body == nil {
		return
	}
	if br, ok := body.(*protocol.BridgeRead); ok {
		// D619: one quiet receipt for a message already shown; no line of its own.
		if s.BridgeReceipts == nil {
			s.BridgeReceipts = map[string]*protocol.BridgeReceipt{}
		}
		if br.OpID != "" {
			s.BridgeReceipts["op:"+br.OpID] = &br.Receipt
		}
		if br.MessageID != "" {
			s.BridgeReceipts["msg:"+br.MessageID] = &br.Receipt
		}
		s.bySeq[ev.Seq] = nil
		return
	}
	if taskID := taskOf(ev, body); taskID != "" {
		t := s.task(taskID)
		if !t.seqs[ev.Seq] {
			t.seqs[ev.Seq] = true
			s.applyTask(t, ev, body)
		} else if !t.Holds(ev.Seq) {
			// D320: let go and loaded again: held again, added once.
			t.insert(ev, body)
		}
	}
	if w, ok := body.(*protocol.Waiter); ok {
		if w.State == protocol.WaiterFired && w.TaskID != "" && (w.Check != nil || w.Event != nil || w.Wakes == "task") {
			if s.Arrived == nil {
				s.Arrived = map[string]time.Time{}
			}
			s.Arrived[w.TaskID] = time.Now()
		}
		// A routine's watch lives on its routine card (D114), not as a wait.
		if w.State == protocol.WaiterArmed && w.RoutineID == "" {
			if prev := s.Waiters[w.WaiterID]; prev != nil {
				w.LastLookAt, w.LastSummary, w.Looks, w.Changes = prev.LastLookAt, prev.LastSummary, prev.Looks, prev.Changes
			}
			s.Waiters[w.WaiterID] = w
		} else {
			delete(s.Waiters, w.WaiterID)
		}
		if w.State == protocol.WaiterArmed {
			delete(s.Missed, w.WaiterID)
		} else if w.EndedUnmet() {
			m := *w
			m.EndedAt = ev.TS
			s.Missed[w.WaiterID] = &m
		}
	}
	if mi, ok := body.(*protocol.MoveIn); ok {
		if s.MoveInsByMsg == nil {
			s.MoveInsByMsg = map[int64]*protocol.MoveIn{}
		}
		s.MoveInsByMsg[mi.MsgSeq] = mi
		if mi.DecisionID != "" {
			if s.MoveIns == nil {
				s.MoveIns = map[string]*protocol.MoveIn{}
			}
			s.MoveIns[mi.DecisionID] = mi
		}
		s.bySeq[ev.Seq] = nil
		return
	}
	if kc, ok := body.(*protocol.KeyCopy); ok {
		if kc.DecisionID != "" {
			if s.KeyCopies == nil {
				s.KeyCopies = map[string]*protocol.KeyCopy{}
			}
			s.KeyCopies[kc.DecisionID] = kc
		}
		return
	}
	if cc, ok := body.(*protocol.ConnectionCall); ok {
		// D222: a decision's write, staged then run on Go; the latest wins.
		if cc.DecisionID != "" && cc.Op == "write" {
			if s.DecisionCalls == nil {
				s.DecisionCalls = map[string]*protocol.ConnectionCall{}
			}
			s.DecisionCalls[cc.DecisionID] = cc
		}
		// D832 (research/271 §4.1): a send in the person's own words is one quiet line.
		if cc.Words != nil && ev.Stream == "channel" {
			if s.WordsSends == nil {
				s.WordsSends = map[string]*protocol.ConnectionCall{}
				s.WordsAt = map[string]string{}
			}
			_, seen := s.WordsSends[cc.CallID]
			s.WordsSends[cc.CallID] = cc
			if _, ok := s.WordsAt[cc.CallID]; !ok {
				s.WordsAt[cc.CallID] = ev.TS
			}
			if _, had := s.bySeq[ev.Seq]; had {
				return
			}
			if cc.State == "sending" && !seen {
				s.add(&Entry{Event: ev, Words: cc})
				return
			}
			s.bySeq[ev.Seq] = nil
			return
		}
		if ev.Stream == "channel" {
			s.bySeq[ev.Seq] = nil
		}
		return
	}
	if ev.Stream != "channel" {
		// Decisions may be logged on a task's stream too.
		if d, ok := body.(*protocol.Decision); ok {
			s.addDecision(ev, d)
		}
		if r, ok := body.(*protocol.DecisionResolved); ok {
			s.resolve(r)
		}
		return
	}
	if _, dup := s.bySeq[ev.Seq]; dup {
		return
	}
	s.heldChannel(ev.Seq) // D509: where paging back starts
	if ev.Kind != protocol.KindReadReceipt {
		s.ChannelSeq = max(s.ChannelSeq, ev.Seq)
	}
	switch b := body.(type) {
	case *protocol.UserMsg:
		s.LastUserSeq = max(s.LastUserSeq, ev.Seq)
		e := &Entry{Event: ev, User: b}
		if w := s.asksWaiting[ev.Seq]; w != nil {
			e.Asks = w
			delete(s.asksWaiting, ev.Seq)
		}
		if cs := s.cardsWaiting[ev.Seq]; len(cs) > 0 {
			e.Cards = cs
			delete(s.cardsWaiting, ev.Seq)
		}
		s.add(e)
	case *protocol.Asks:
		// D426: the latest lines win, drawn under their message; the event
		// itself is no row.
		s.bySeq[ev.Seq] = nil
		if at := s.bySeq[b.MsgSeq]; at != nil && at.User != nil {
			at.Asks = b
			at.Revision++
			return
		}
		if s.asksWaiting == nil {
			s.asksWaiting = map[int64]*protocol.Asks{}
		}
		s.asksWaiting[b.MsgSeq] = b
	case *protocol.SubjectCardBody:
		// D653: the latest card per subject, on its message; no row of its own.
		s.bySeq[ev.Seq] = nil
		if b.Removed {
			if b.To == 0 {
				if s.CardsWithdrawn == nil {
					s.CardsWithdrawn = map[string]bool{}
				}
				s.CardsWithdrawn[b.Card.Key] = true
			} else if b.Card.TaskID != "" {
				if s.WentOn == nil {
					s.WentOn = map[int64][]string{}
				}
				s.WentOn[b.Card.MsgSeq] = append(without(s.WentOn[b.Card.MsgSeq], b.Card.TaskID), b.Card.TaskID)
			}
			if at := s.bySeq[b.Card.MsgSeq]; at != nil && at.Cards != nil {
				at.Cards = subjectCardsDrop(at.Cards, b.Card)
				at.Revision++
			}
			if s.cardsWaiting != nil {
				s.cardsWaiting[b.Card.MsgSeq] = subjectCardsDrop(s.cardsWaiting[b.Card.MsgSeq], b.Card)
			}
			if s.bySeq[b.Card.MsgSeq] == nil {
				if s.cardsGone == nil {
					s.cardsGone = map[int64][]protocol.SubjectCard{}
				}
				s.cardsGone[b.Card.MsgSeq] = subjectCardsPut(s.cardsGone[b.Card.MsgSeq], b.Card)
			}
			return
		}
		delete(s.CardsWithdrawn, b.Card.Key)
		if ids := s.WentOn[b.Card.MsgSeq]; ids != nil {
			s.WentOn[b.Card.MsgSeq] = without(ids, b.Card.TaskID)
		}
		if at := s.bySeq[b.Card.MsgSeq]; at != nil && (at.User != nil || at.AI != nil || at.Job != nil) {
			at.Cards = subjectCardsPut(at.Cards, b.Card)
			at.Revision++
			return
		}
		if s.cardsWaiting == nil {
			s.cardsWaiting = map[int64][]protocol.SubjectCard{}
		}
		s.cardsWaiting[b.Card.MsgSeq] = subjectCardsPut(s.cardsWaiting[b.Card.MsgSeq], b.Card)
	case *protocol.Finds:
		s.addFinds(ev, b)
	case *protocol.TodoSet:
		// D385: the latest per set wins, in the place it was first shown.
		if s.sets == nil {
			s.sets = map[string]*Entry{}
		}
		if old := s.sets[b.SetID]; old != nil {
			old.Set = b
			old.Revision++
			s.bySeq[ev.Seq] = old
			return
		}
		e := &Entry{Event: ev, Set: b}
		s.sets[b.SetID] = e
		s.add(e)
	case *protocol.FindState:
		if protocol.IsSendState(b.State) {
			s.FindSends[b.FindID] = b
		} else {
			s.FindStates[b.FindID] = b
		}
		if b.DecisionID != "" {
			s.FindAsks[b.FindID] = b.DecisionID
		}
		s.bySeq[ev.Seq] = nil
	case *protocol.AIMsg:
		// D418: the partner's line about an own agent's contact tests stands in
		// for their quiet line.
		for _, id := range b.Pings {
			if g := s.Pings[s.pingAt[id]]; g != nil {
				g.Told = true
			}
		}
		// A task's question in the partner's words (D129) is that question's
		// words, not a message of its own.
		if b.DecisionID != "" {
			d := s.Decisions[b.DecisionID]
			if d == nil {
				d = &DecisionState{Decision: protocol.Decision{DecisionID: b.DecisionID}}
				s.Decisions[b.DecisionID] = d
			}
			// research/244 rule 5: the card keeps its own question when the words drop a point or
			// a #ref; the words are not drawn as a second line restating it. The task's or to-do's
			// own title is never required here (the card already names it), so a key ask and any
			// code-built card keep their partner's preface as before.
			if protocol.KeepsPoints(d.Question, b.Text) {
				d.Said = b.Text
			}
			s.bySeq[ev.Seq] = nil
			return
		}
		s.add(&Entry{Event: ev, AI: b})
	case *protocol.Ack:
		j := s.job(b.JobID)
		j.Ack = b
		s.add(&Entry{Event: ev, Job: j})
	case *protocol.JobStatus:
		// A "body_<task>_…" note tells the partner the user switched who does a task; the
		// task's own line already says it (D89).
		if ev.Origin == protocol.OriginUser && strings.HasPrefix(b.JobID, "body_") {
			s.bySeq[ev.Seq] = nil
			return
		}
		// A user-origin "act_<task>_<action>" status records what the user did by button
		// (merge, open_pr): the durable form of an action_result, so it survives restarts.
		if ev.Origin == protocol.OriginUser && b.TaskID != "" && strings.HasPrefix(b.JobID, "act_"+b.TaskID+"_") {
			// On (re)connect the channel replays before on_hand lists the task: keep the
			// action on a task that only on_hand will fill in, or Merge comes back.
			t := s.task(b.TaskID)
			action := strings.TrimPrefix(b.JobID, "act_"+b.TaskID+"_")
			t.Acted = &protocol.ServerFrame{T: "action_result", TaskID: b.TaskID, Action: action, OK: true}
			// The Log says it happened: an action whose result was lost resolves here.
			// A PR's merge is written down as the task's (D1159).
			if t.Acting == action || action == "merge" && t.Acting == "merge_pr" {
				t.Acting = ""
			}
			if t.Unsure == action || action == "merge" && t.Unsure == "merge_pr" {
				t.Unsure = ""
			}
			t.ActedSeq = ev.Seq
			s.bySeq[ev.Seq] = nil
			return
		}
		j := s.Jobs[b.JobID]
		if j == nil {
			j = s.job(b.JobID)
			j.Status = b
			s.add(&Entry{Event: ev, Job: j})
			return
		}
		j.Status = b
		s.bySeq[ev.Seq] = nil // seen, not an entry of its own
	case *protocol.LivingMsg:
		var before *protocol.LivingMsg
		if old := s.bySeq[ev.Supersedes]; ev.Supersedes != 0 && old != nil {
			before = old.Living
		}
		s.newWorkAfterAction(ev.Seq, before, b)
		if old := s.bySeq[ev.Supersedes]; ev.Supersedes != 0 && old != nil && old.Living != nil {
			old.Event, old.Living = ev, b
			old.Revision++
			s.bySeq[ev.Seq] = old
			return
		}
		s.add(&Entry{Event: ev, Living: b})
	case *protocol.Decision:
		s.addDecision(ev, b)
		if b.FindID != "" {
			// A find's next step lives inside its note (D165).
			s.bySeq[ev.Seq] = nil
			return
		}
		s.add(&Entry{Event: ev, Decision: b})
	case *protocol.DecisionResolved:
		s.resolve(b)
		s.bySeq[ev.Seq] = nil
	case *protocol.DecisionLater:
		s.ApplyLater(ev.TS, b)
		s.bySeq[ev.Seq] = nil
	case *protocol.DecisionBack:
		s.ApplyLater(ev.TS, b)
		s.bySeq[ev.Seq] = nil
	case *protocol.DecisionSeen:
		s.ApplyLater(ev.TS, b)
		s.bySeq[ev.Seq] = nil
	case *protocol.ReadReceipt:
		s.ReadUpTo = max(s.ReadUpTo, b.UpToSeq)
		s.bySeq[ev.Seq] = nil
	case *protocol.MemoryRecalled:
		// D304: not an entry: a quiet line under the message it names.
		if s.Recalled == nil {
			s.Recalled = map[int64]*Recalled{}
		}
		if _, had := s.Recalled[b.AboutSeq]; !had && b.MemoryID != "" && strings.TrimSpace(b.Title) != "" {
			s.Recalled[b.AboutSeq] = &Recalled{Seq: ev.Seq, MemoryRecalled: *b}
		}
		s.bySeq[ev.Seq] = nil
	case *protocol.PassedOn:
		// Not an entry: one quiet line under the words it names.
		if s.PassedOn == nil {
			s.PassedOn = map[int64]*protocol.PassedOn{}
		}
		if _, had := s.PassedOn[b.AboutSeq]; !had {
			s.PassedOn[b.AboutSeq] = b
		}
		s.bySeq[ev.Seq] = nil
	case *protocol.MemoryListed:
		// D689: not an entry: one quiet line under the message it names.
		if s.Listed == nil {
			s.Listed = map[int64]*Listed{}
		}
		if _, had := s.Listed[b.AboutSeq]; !had {
			s.Listed[b.AboutSeq] = &Listed{Seq: ev.Seq, MemoryListed: *b}
		}
		s.bySeq[ev.Seq] = nil
	case *protocol.SettingSaid:
		s.SetLines = append(s.SetLines, SetLine{Seq: ev.Seq, SettingSaid: *b})
		s.bySeq[ev.Seq] = nil
	case *protocol.MemoryNoted:
		if strings.TrimSpace(b.Title) == "" {
			s.bySeq[ev.Seq] = nil
			return
		}
		s.add(&Entry{Event: ev, Noted: b})
	case *protocol.BridgeMsg:
		// D170 (J-Q5's lines): a request in, a reply or a message out, and one
		// line a day for a sender set aside. Steps, answers to ours and what
		// predates Bridge show nothing.
		if b.Direction == "in" && b.State == "set_aside" {
			key := b.From + "|" + firstN(ev.TS, 10)
			if s.SetAside == nil {
				s.SetAside = map[string]int{}
			}
			s.SetAside[key]++
			if s.SetAside[key] > 1 {
				s.bySeq[ev.Seq] = nil
				return
			}
			s.add(&Entry{Event: ev, Peer: b})
			return
		}
		// D418: contact tests arriving together from one own agent are one line;
		// the answers Ducter sent are only its last word.
		if b.Direction == "in" && b.State == "ping" {
			if s.Pings == nil {
				s.Pings, s.pingAt = map[int64]*PingGroup{}, map[string]int64{}
			}
			key := b.Agent + "|" + b.From + "|" + b.Role + "|" + b.Host
			at := ParseTime(ev.TS)
			sent := ParseTime(b.SentAt)
			if g := s.Pings[s.lastPing.seq]; g != nil && s.lastPing.key == key && at.Sub(s.lastPing.at) <= 10*time.Minute {
				g.N++
				if !sent.IsZero() && (g.Earliest.IsZero() || sent.Before(g.Earliest)) {
					g.Earliest = sent
				}
				s.pingAt[b.MessageID] = s.lastPing.seq
				s.lastPing.at = at
				s.bySeq[ev.Seq] = nil
				return
			}
			s.Pings[ev.Seq] = &PingGroup{N: 1, Earliest: sent, Sent: map[string]bool{}, Failed: map[string]bool{}}
			s.pingAt[b.MessageID] = ev.Seq
			s.lastPing.key, s.lastPing.seq, s.lastPing.at = key, ev.Seq, at
			s.add(&Entry{Event: ev, Peer: b})
			return
		}
		// D470 round 2: one delivered message is one line. A second "sent" for the same op, or the same words
		// sent again in answer to the same message, is the Log saying it twice, never a second message.
		if b.Direction == "out" && b.State == "sent" {
			key := b.InReplyTo + "|" + b.Text
			if prev := s.OutOps[b.OpID]; (b.OpID != "" && prev != nil && prev.Peer.State == "sent") || (b.InReplyTo != "" && s.sentReplies[key]) {
				s.bySeq[ev.Seq] = nil
				return
			}
			if b.InReplyTo != "" {
				if s.sentReplies == nil {
					s.sentReplies = map[string]bool{}
				}
				s.sentReplies[key] = true
			}
		}
		if b.Direction == "out" && !b.Ack && b.OpID != "" && b.Text != "" {
			switch b.State {
			case "waiting", "sending", "sent", "failed", "unknown", "unconfirmed":
				if s.OutOps == nil {
					s.OutOps = map[string]*Entry{}
				}
				s.OutOps[b.OpID] = &Entry{Event: ev, Peer: b}
			}
		}
		if b.Direction == "out" && b.Ack {
			if seq, ok := s.pingAt[b.InReplyTo]; ok && b.InReplyTo != "" {
				if g := s.Pings[seq]; g != nil {
					switch b.State {
					case "sent":
						g.Sent[b.InReplyTo] = true
						delete(g.Failed, b.InReplyTo)
					case "failed", "unconfirmed":
						g.Failed[b.InReplyTo] = true
					}
				}
			}
			s.bySeq[ev.Seq] = nil
			return
		}
		// D448: a task's own follow-up to an agent (no card) is the task's, never a conversation line.
		if (b.Direction == "in" && b.State == "task") || (b.By == "task" && b.State == "sent" && b.DecisionID == "") {
			s.TaskPeers = append(s.TaskPeers, &Entry{Event: ev, Peer: b})
		}
		show := (b.Direction == "in" && b.State == "" && b.InReplyTo == "") || (b.Direction == "out" && b.State == "sent" && b.Text != "" && !(b.By == "task" && b.DecisionID == ""))
		if !show {
			s.bySeq[ev.Seq] = nil
			return
		}
		s.add(&Entry{Event: ev, Peer: b})
	default:
		s.bySeq[ev.Seq] = nil
	}
}

// ReceiptOf is what Mem last said about who opened one sent message (D619): the receipt by
// its op, else by its message id; nil when Mem has none (unknown, never unread).
func (s *Store) ReceiptOf(opID, messageID string) *protocol.BridgeReceipt {
	if opID != "" {
		if r := s.BridgeReceipts["op:"+opID]; r != nil {
			return r
		}
	}
	if messageID != "" {
		if r := s.BridgeReceipts["msg:"+messageID]; r != nil {
			return r
		}
	}
	return nil
}

// TaskReceipt is the receipt of the newest message a task sent through Bridge (D619), for a
// helper's round whose task answered a sender: nil when none of its messages has one.
func (s *Store) TaskReceipt(taskID string) *protocol.BridgeReceipt {
	if taskID == "" {
		return nil
	}
	var best *protocol.BridgeReceipt
	var bestSeq int64
	scan := func(es []*Entry) {
		for _, e := range es {
			if e.Peer == nil || e.Peer.Direction != "out" || e.Peer.TaskID != taskID || e.Event.Seq <= bestSeq {
				continue
			}
			if r := s.ReceiptOf(e.Peer.OpID, e.Peer.MessageID); r != nil {
				best, bestSeq = r, e.Event.Seq
			}
		}
	}
	scan(s.Channel)
	scan(s.TaskPeers)
	return best
}

// firstN is s's first n bytes (a timestamp's date).
func firstN(s string, n int) string {
	if len(s) < n {
		return s
	}
	return s[:n]
}

func (s *Store) add(e *Entry) {
	if e.FirstSeq == 0 { // an older page's row keeps the place it was first shown at (D509)
		e.FirstSeq = e.Event.Seq
	}
	s.bySeq[e.Event.Seq] = e
	// Keep seq order even when a history or a reconnect delivers late.
	i := sort.Search(len(s.Channel), func(i int) bool { return s.Channel[i].FirstSeq > e.FirstSeq })
	s.Channel = append(s.Channel, nil)
	copy(s.Channel[i+1:], s.Channel[i:])
	s.Channel[i] = e
}

func (s *Store) job(id string) *Job {
	j := s.Jobs[id]
	if j == nil {
		j = &Job{ID: id}
		s.Jobs[id] = j
	}
	return j
}

// addFinds adds a note, or revises the one it revises in place (a fold-in,
// an answered ask). A quiet morning (D173) is nothing at all: no message,
// no header line.
func (s *Store) addFinds(ev protocol.LogEvent, b *protocol.Finds) {
	for _, f := range b.Finds {
		if _, ok := s.FindSeq[f.FindID]; !ok {
			s.FindSeq[f.FindID] = ev.Seq
		}
	}
	if b.Quiet {
		s.bySeq[ev.Seq] = nil
		return
	}
	if b.Revises != "" {
		if old := s.notes[b.Revises]; old != nil {
			old.Finds = b
			for _, f := range b.Finds {
				s.FindSeq[f.FindID] = old.Event.Seq
			}
			old.Revision++
			s.notes[b.NoteID] = old
			s.bySeq[ev.Seq] = old
			return
		}
	}
	e := &Entry{Event: ev, Finds: b}
	s.notes[b.NoteID] = e
	if b.Revises != "" {
		// What it revises is on an older page: the next one lands here too, and
		// that page doesn't draw it again.
		s.notes[b.Revises] = e
		// #980: a settled offer has nothing left to say. Older homes wrote one
		// of these for every message.
		if b.Ask == "day_after" && b.Answered != "" {
			s.bySeq[ev.Seq] = nil
			return
		}
	}
	s.add(e)
}

func (s *Store) addDecision(ev protocol.LogEvent, d *protocol.Decision) {
	s.noteRetry(d)
	if old := s.Decisions[d.DecisionID]; old != nil {
		old.Decision = d.Asked()
		if old.Seq == 0 {
			old.Seq, old.AskedAt = ev.Seq, ev.TS
		}
		return
	}
	s.Decisions[d.DecisionID] = &DecisionState{Decision: d.Asked(), Seq: ev.Seq, AskedAt: ev.TS}
}

// outwardAsk (D984): the words of a question, or of its Go button, whose Go would reach other
// people (a push, a PR, a post, a comment, a reply, a merge, an e-mail). The same list as
// OUTWARD_ASK in packages/protocol/src/outward-ask.ts; the shared fixture proves both agree.
var outwardAsk = regexp.MustCompile(`(?i)发出去|发到|发布|发送|发给|提交|贴到|贴上|回复|回帖|留言|评论|推送|推上去|推到|开(一个|个)?\s*(draft\s*)?PR|提(一个|个)?\s*PR|合并|合进|发邮件|\b(post|send|publish|submit|reply|comment|push|merge|e-?mail|open (a |the )?(draft )?(PR|pull request))\b`)

// liveAsk and liveNamed (D1254): LIVE_ASK and LIVE_NAMED in packages/protocol/src/outward-ask.ts: the
// words of an act on a live system, its data or money, and the same words as part of a thing's name.
var liveAsk = regexp.MustCompile(`(?i)部署|上线|发版|灰度|迁移|放量|回滚|投产|线上|生产环境|生产库|正式环境|付款|转账|下单|转(为|成)?\s*ready|转正式|流量.{0,6}[切导转引]|[切导转引].{0,6}流量|签署|签字|签约|签合同|上架|下架|购买|买下|买(一|个|这|那)|汇款|打款|退款|重启[^。？！\n]{0,12}(服务|机器|主机|集群|数据库|网关)|(服务|服务器|机器|主机|集群|数据库|网关)[^。？！\n]{0,4}重启|推生产|发推|(通知|告诉|告知)[^。？！\n]{0,4}(大家|所有人|全员|全体|客户|团队)|(放开|开放)[^。？！\n]{0,8}(大家|所有人|全员|所有用户|全部用户)|(大家|所有人|全员|所有用户|全部用户)[^。？！\n]{0,4}(放开|开放)|对外开放|\b(refund(s|ed|ing)?|(restart|reboot)(ing)? [^.?!\n]{0,40}\b(servers?|services?|machines?|hosts?|clusters?|databases?|gateways?)|tweet(ing)? (it|this|that|about|the|an?|our)|(tell|notify|inform|alert)(ing)? (everyone|everybody|all|the (whole |entire )?(team|company)|(our |the )?customers)|open(ing)? [^.?!\n]{0,40}\b(to|for) (everyone|everybody|anyone|all users|the public)|(re)?deploy(s|ing|ment)?|releas(e|es|ing)|ship|go(es|ing)? live|roll(s|ing)?[ -]?out|roll (it|this|that|them) out|migrat(e|es|ing)|run (the |a )?migrations?|promote|(in|on|to|into|against) (the )?prod(uction)?|ready for review|pay(ing)?|purchas(e|ing)|buy(ing)?|transfer(ring)?|(posting|sending|publishing|submitting|replying|pushing|merging)|sign(ing)? (it|this|that|them|the|a|an|our|your|my|off)|(cut|switch|shift|move|route|send)(ting|ing)? [^.?!\n]{0,30}\btraffic|(terraform|tofu) (apply|destroy)|kubectl (apply|delete|rollout|scale)|helm (install|upgrade|rollback)|pulumi up|cdk deploy)\b|(^|\n)\s*sign\s*([.!?\n]|$)`)
var liveNamed = regexp.MustCompile(`(?i)[开并研]发推[进理]|(部署|上线|发版|发布|迁移|灰度|回滚|购买|签署|签字|转账|上架|退款)的?(日期|时间|记录|日志|文档|说明|状态|历史|按钮|页面?|图标)|灰度图|\b(deploy(ment)?|release|roll-?out|transfer) (dates?|times?|timestamps?|logs?|history|status|notes?|docs?)\b|\b(buy|pay|purchase|transfer|sign|refund|sending|posting|publishing) (buttons?|pages?|icons?|labels?|links?|states?|status|screens?|speeds?|rates?)\b|\bdata transfer\b`)

// presses (D1254): PRESSES there: pressing something is an act, whatever the thing is called.
var presses = regexp.MustCompile(`(?i)\b(press|click|tap|hit)(ing)? [^.?!\n]{0,40}\bbutton\b|[点按][^。？！\n]{0,12}按钮`)

// outwardSteps (D601, D984): the steps a task may name for its Go, each reaching other people. The
// same list as TASK_STEP_ACTIONS in packages/protocol/src/standing.ts.
var outwardSteps = map[string]bool{"ci_rerun": true, "pr_comment": true, "branch_push": true, "issue_comment": true, "pr_open": true, "pr_ready": true}

// outwardCard (D984): a card's Go reaches other people by its words, or by the step the task named
// (carried as Always.Action), so a card whose words say nothing outward is still known by its step.
// The TypeScript side is outwardCard in packages/protocol/src/outward-ask.ts.
func outwardCard(d *protocol.Decision) bool {
	if d.Always != nil && outwardSteps[d.Always.Action] {
		return true
	}
	return outwardWords(d.Question + "\n" + d.GoLabel)
}

// outwardWords is outwardChoice in packages/protocol/src/outward-ask.ts.
func outwardWords(words string) bool {
	return outwardAsk.MatchString(words) || presses.MatchString(words) || liveAsk.MatchString(liveNamed.ReplaceAllString(words, " "))
}

// SettlesByDefault (D608, D984): whether the home applies this card's default at its time. A Hold
// default always may (the morning's picks); a Go default only on a reversible card with no findings
// still open on it, and not when it reaches other people unless a look read it (a card with no look
// record was read by no one, one with an empty list was read and found clean). The TypeScript side
// is settlesByDefault in packages/protocol/src/open-asks.ts.
func SettlesByDefault(d *DecisionState) bool {
	if d.DefaultAt == "" {
		return false
	}
	if d.DefaultOption == "hold" {
		return true
	}
	if !d.Reversible {
		return false
	}
	if d.Look != nil && len(d.Look.Left) > 0 {
		return false
	}
	return d.Closing != nil || !outwardCard(&d.Decision)
}

// OpenAsk is the one predicate behind the needs-you count and every list
// (D608): an offer (D453) never needs the person, a question put off with
// 晚点再问我 (D382) is not open now, and neither is one whose default has come
// due. A Go default applies only on a reversible card; a Hold default applies
// even when it is not reversible (the morning's picks). D984: a Go default
// with findings still open, or one that reaches other people, never
// applies itself, so such a card stays counted however long it has waited. The
// TypeScript side is packages/protocol/src/open-asks.ts; both read
// fixtures/open-asks.json.
func OpenAsk(d *DecisionState, now time.Time) bool {
	if d == nil || d.Resolved != nil || d.Pending != "" || d.Later != "" || d.Aside || d.Question == "" || d.Offer {
		return false
	}
	if SettlesByDefault(d) {
		if at, err := time.Parse(time.RFC3339, d.DefaultAt); err == nil && !at.After(now) {
			return false
		}
	}
	return true
}

// OpenDecisions are the unresolved decisions the user has not acted on,
// oldest first.
func (s *Store) OpenDecisions() []*DecisionState {
	var out []*DecisionState
	now := time.Now()
	for _, d := range s.Decisions {
		if OpenAsk(d, now) {
			if t := s.Tasks[d.TaskID]; t != nil && LaneOf(t.Attention()) == LaneHidden {
				continue // its task was dropped or handed off
			}
			out = append(out, d)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].AskedAt != out[j].AskedAt {
			return out[i].AskedAt < out[j].AskedAt
		}
		return out[i].DecisionID < out[j].DecisionID
	})
	return out
}

// ArmedWaiters are the armed waiters, soonest first; task-less ones are
// what On hand shows as compact rows.
func (s *Store) ArmedWaiters() []*protocol.Waiter {
	var out []*protocol.Waiter
	for _, w := range s.Waiters {
		if w.State == protocol.WaiterArmed {
			out = append(out, w)
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].At != out[j].At {
			return out[i].At < out[j].At
		}
		return out[i].WaiterID < out[j].WaiterID
	})
	return out
}

// MissedToday are the waits that ended unmet on now's day, newest first
// (D145).
func (s *Store) MissedToday(now time.Time) []*protocol.Waiter {
	var out []*protocol.Waiter
	y, m, d := now.Date()
	for _, w := range s.Missed {
		at := ParseTime(w.EndedAt).In(now.Location())
		if ay, am, ad := at.Date(); ay == y && am == m && ad == d {
			out = append(out, w)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].EndedAt > out[j].EndedAt })
	return out
}

// WaiterFor is the armed waiter of a task, or nil.
// BridgeWaitFor is the latest message a task sent through Bridge that hasn't been answered
// (D656): a task resting on it waits for an answer that will come to it, so it has not
// stopped. nil when it asked nothing, or every question was answered.
func (s *Store) BridgeWaitFor(taskID string) *protocol.BridgeMsg {
	answered := map[string]bool{}
	scan := func(es []*Entry) {
		for _, e := range es {
			if e.Peer == nil || e.Peer.Direction != "in" || e.Peer.State != "task" || e.Peer.InReplyTo == "" {
				continue
			}
			answered[e.Peer.InReplyTo] = true
		}
	}
	scan(s.Channel)
	scan(s.TaskPeers)
	var best *Entry
	for _, e := range s.OutOps {
		b := e.Peer
		if b == nil || b.By != "task" || b.TaskID != taskID || b.State != "sent" || b.MessageID == "" || answered[b.MessageID] {
			continue
		}
		if best == nil || e.Event.Seq > best.Event.Seq {
			best = e
		}
	}
	if best == nil {
		return nil
	}
	return best.Peer
}

// WaiterFor is the wait a task rests on: its own first. A reminder about it (a time that wakes the person)
// never stands in for one on a task they stopped (D1229).
func (s *Store) WaiterFor(taskID string) *protocol.Waiter {
	var about *protocol.Waiter
	for _, w := range s.ArmedWaiters() {
		if w.TaskID != taskID {
			continue
		}
		if (w.Kind != "" && w.Kind != "timer") || w.At == "" || w.Check != nil || w.Event != nil || w.Wakes == "task" {
			return w
		}
		if about == nil {
			about = w
		}
	}
	if t := s.Task(taskID); t != nil && (t.LeftStopped() || t.HeldBy() != nil) {
		return nil
	}
	return about
}

func (s *Store) resolve(r *protocol.DecisionResolved) {
	d := s.Decisions[r.DecisionID]
	if d == nil {
		d = &DecisionState{Decision: protocol.Decision{DecisionID: r.DecisionID}}
		s.Decisions[r.DecisionID] = d
	}
	d.Resolved = r
	d.Pending = ""
	d.Elsewhere = false
}

// newWorkAfterAction clears a task's merge (or draft PR) once a done item
// for it appears in the living message after that action: the task did
// more work on its branch, and that work isn't merged. A revision that
// only carries an earlier done item along changes nothing.
func (s *Store) newWorkAfterAction(seq int64, before, after *protocol.LivingMsg) {
	had := map[string]bool{}
	if before != nil {
		for _, it := range before.Items {
			if it.Kind == "done" {
				had[it.TaskID] = true
			}
		}
	}
	for _, it := range after.Items {
		if it.Kind != "done" || had[it.TaskID] {
			continue
		}
		if t := s.Tasks[it.TaskID]; t != nil && t.Acted != nil && seq > t.ActedSeq {
			t.Acted = nil
		}
	}
}

func taskOf(ev protocol.LogEvent, body any) string {
	switch b := body.(type) {
	case *protocol.TaskOpen:
		return b.TaskID
	case *protocol.TaskState:
		return b.TaskID
	case *protocol.TaskEvent:
		return b.TaskID
	case *protocol.Report:
		return b.TaskID
	case *protocol.Checkpoint:
		return b.TaskID
	case *protocol.BodySelected:
		return b.TaskID
	}
	if len(ev.Stream) > 5 && ev.Stream[:5] == "task:" {
		return ev.Stream[5:]
	}
	return ""
}

// insert holds ev in the task's events, in seq order.
func (t *Task) insert(ev protocol.LogEvent, body any) {
	i := sort.Search(len(t.Events), func(i int) bool { return t.Events[i].Seq > ev.Seq })
	if i == len(t.Events) {
		ev.KeepTyped(body)
		t.Events = append(t.Events, ev)
	} else {
		t.Events = append(t.Events, protocol.LogEvent{})
		copy(t.Events[i+1:], t.Events[i:])
		ev.KeepTyped(body)
		t.Events[i] = ev
	}
	t.Version++
}

func (s *Store) applyTask(t *Task, ev protocol.LogEvent, body any) {
	t.insert(ev, body)
	switch b := body.(type) {
	case *protocol.TaskOpen:
		// The partner retitles a task by appending another task_open: the latest one names
		// the task, the first one dates it.
		if t.Open == nil || ev.Seq >= t.openSeq {
			// D157: a later task_open on another computer is a move (E3): the parcel goes home and out again.
			if t.Open == nil {
				t.PlacedAt = ev.TS
			} else if from, to := deviceOfPlace(t.Open.Place), deviceOfPlace(b.Place); from != to {
				t.PlacedAt, t.MovedFrom = ev.TS, from
			}
			t.Open, t.openSeq = b, ev.Seq
		}
		if t.OpenedAt == "" || ev.TS < t.OpenedAt {
			t.OpenedAt = ev.TS
		}
	case *protocol.TaskState:
		// D456: an older page landing after the newest never turns a done task back to working.
		if ev.Seq >= t.stateSeq {
			t.State, t.stateSeq = b, ev.Seq
		}
	case *protocol.TaskEvent:
		if b.Role == "system" && len(b.Raw) > 0 {
			var raw struct {
				Browser     *BrowserStatus            `json:"browser"`
				Kind        string                    `json:"kind"`
				Outcome     string                    `json:"outcome"`
				Compactions int                       `json:"compactions"`
				Read        []int64                   `json:"read"`
				Memory      string                    `json:"memory"`
				Recalled    []protocol.RecalledMemory `json:"recalled"`
			}
			if json.Unmarshal(b.Raw, &raw) == nil && raw.Browser != nil && raw.Browser.Host != "" &&
				(t.Browser == nil || t.Browser.Seq < ev.Seq) {
				raw.Browser.Seq = ev.Seq
				t.Browser = raw.Browser
			}
			// D617: what memory brought into the first turn, once.
			if raw.Memory == "recall" && len(raw.Recalled) > 0 {
				t.Recalled = raw.Recalled
			}
			// D325: the agent took these steers in.
			for _, n := range raw.Read {
				if t.Reads == nil {
					t.Reads = map[int64]bool{}
				}
				t.Reads[n] = true
				t.ReadLast = max(t.ReadLast, n)
			}
			// D135: the runner numbers each compaction of the task's context.
			if raw.Kind == "compaction_ended" && (raw.Outcome == "" || raw.Outcome == "completed") {
				t.Compactions = max(t.Compactions+1, raw.Compactions)
			}
		}
		if u := b.Usage; u != nil {
			t.Usage.InputTokens += u.InputTokens
			t.Usage.OutputTokens += u.OutputTokens
			t.Usage.CacheRead += u.CacheRead
			t.Usage.CacheWrite += u.CacheWrite
		}
		// The runner logs what the user sent straight in: it echoes the
		// oldest matching send.
		if b.Role == "user" && b.From != "partner" {
			for _, sd := range t.Sends {
				if sd.Seq == 0 && ((b.ClientID != "" && sd.ClientID == b.ClientID) || (b.ClientID == "" && sd.Text == b.Text)) {
					sd.Seq = ev.Seq
					break
				}
			}
		}
	case *protocol.Report:
		// D320: a page of older history never takes the latest report's place.
		if ev.Seq >= t.lastReportSeq {
			t.LastReport, t.lastReportSeq = b, ev.Seq
		}
		t.Evidence = mergeEvidence(t.Evidence, b.Evidence)
		// D339: the ask for the person's own phone says the task works on it.
		for _, q := range b.Questions {
			if q.Handset != nil && q.Handset.Kind != "record" && q.Handset.Device != "" {
				t.Phone = q.Handset
			}
		}
		if t.Acted != nil && ev.Seq > t.ActedSeq {
			t.Acted = nil
		}
	case *protocol.BodySelected:
		if t.Body == nil || ev.Seq >= t.bodySeq {
			t.Body, t.bodySeq = &protocol.TaskBody{Harness: b.Harness, Model: b.Model, Effort: b.Effort, Why: b.Why}, ev.Seq
		}
	case *protocol.Checkpoint:
		t.Checkpoints = append(t.Checkpoints, CheckpointAt{Checkpoint: *b, Seq: ev.Seq, TS: ev.TS})
		sort.Slice(t.Checkpoints, func(i, j int) bool { return t.Checkpoints[i].Seq < t.Checkpoints[j].Seq })
	}
}

func mergeEvidence(have, add []protocol.EvidenceRef) []protocol.EvidenceRef {
	for _, e := range add {
		dup := false
		for _, h := range have {
			if h.Ref == e.Ref && h.Label == e.Label {
				dup = true
				break
			}
		}
		if !dup {
			have = append(have, e)
		}
	}
	return have
}

// Unread reports whether an entry came after the last read receipt.
func (s *Store) Unread(e *Entry) bool { return e.Event.Seq > s.ReadUpTo }

// LatestLiving is the newest living message entry, or nil.
func (s *Store) LatestLiving() *Entry {
	for i := len(s.Channel) - 1; i >= 0; i-- {
		if s.Channel[i].Living != nil {
			return s.Channel[i]
		}
	}
	return nil
}

// DecisionShownInLiving reports whether a living message carries the
// decision, so the conversation does not show it twice.
func (s *Store) noteRetry(d *protocol.Decision) {
	if d.Again != "" {
		if s.AskedAgain == nil {
			s.AskedAgain = map[string]string{}
		}
		s.AskedAgain[d.Again] = d.DecisionID
	}
	if d.Retries == "" {
		return
	}
	if s.RetriedBy == nil {
		s.RetriedBy = map[string]string{}
	}
	s.RetriedBy[d.Retries] = d.DecisionID
}

// TakenBack (D965) is true for an answer given as the person
// said that they took back (the question was asked again).
func (s *Store) TakenBack(id string) bool { return s.AskedAgain[id] != "" }

// Retried (#388) is true for an answered write card whose write failed on Go
// and was asked again, corrected, by a later card that says so: the same
// question never stands twice in the conversation.
func (s *Store) Retried(id string) bool {
	if s.RetriedBy[id] == "" {
		return false
	}
	d := s.Decisions[id]
	return d != nil && (d.Resolved != nil || d.Pending != "")
}

func (s *Store) DecisionShownInLiving(id string) bool {
	for _, e := range s.Channel {
		if e.Living == nil {
			continue
		}
		for _, it := range e.Living.Items {
			if it.DecisionID == id {
				return true
			}
		}
	}
	return false
}

// ApplyLater is what 晚点再问我 / Ask me later's events do to a card (D382):
// put off; back (its countdown paused until seen, or at once by Decide
// now); seen. The phone does the same on the same fixture
// (packages/protocol/fixtures/later-events.json).
func (s *Store) ApplyLater(ts string, body any) {
	switch b := body.(type) {
	case *protocol.DecisionLater:
		if d := s.Decisions[b.DecisionID]; d != nil {
			d.Later, d.BackAt = b.Until, ""
		}
	case *protocol.DecisionBack:
		if d := s.Decisions[b.DecisionID]; d != nil {
			d.Later = ""
			if b.By == "time" {
				d.BackAt = ts
			}
			d.DefaultAt = b.DefaultAt // "" back at its time: no default on a card nobody saw
		}
	case *protocol.DecisionSeen:
		if d := s.Decisions[b.DecisionID]; d != nil {
			d.DefaultAt = b.DefaultAt
		}
	}
}

// PendingDecision is the unresolved decision of a task, or nil.
func (s *Store) PendingDecision(taskID string) *DecisionState {
	var best *DecisionState
	for _, d := range s.Decisions {
		if d.TaskID == taskID && d.Resolved == nil && (best == nil || d.Seq > best.Seq) {
			best = d
		}
	}
	if best == nil {
		if t := s.Tasks[taskID]; t != nil && t.Card != nil && t.Card.PendingDecisionID != "" {
			if d := s.Decisions[t.Card.PendingDecisionID]; d != nil && d.Resolved == nil {
				return d
			}
		}
	}
	return best
}

// Lane is where a task goes on the On hand board.
type Lane int

const (
	LaneNeedsYou Lane = iota
	LaneWorking
	LaneWaiting
	LaneDone
	LaneHidden
)

// LaneOf returns a task's lane by its attention state.
func LaneOf(a protocol.Attention) Lane {
	switch a {
	case protocol.NeedsYou:
		return LaneNeedsYou
	case protocol.Working, protocol.Queued:
		return LaneWorking
	case protocol.Blocked:
		return LaneWaiting
	case protocol.Done, protocol.DoneClaimed, protocol.Failed:
		return LaneDone
	}
	return LaneHidden
}

// Board is the On hand board: tasks by lane, newest first, and the counts.
type Board struct {
	Lanes  [4][]*Task
	Counts protocol.Counts
}

// Board builds the board from the snapshot's tasks, with their live
// states; tasks seen only in the stream join it too.
func (s *Store) Board() Board {
	var b Board
	seen := map[string]bool{}
	var tasks []*Task
	if s.OnHand != nil {
		for _, c := range s.OnHand.Tasks {
			if t := s.Tasks[c.TaskID]; t != nil && !seen[t.ID] {
				seen[t.ID] = true
				tasks = append(tasks, t)
			}
		}
	}
	// D454: what the person removed (移走) stays off On hand; a task the
	// snapshot doesn't hold still shows (just opened), but one that finished
	// over a day ago left On hand at the home and isn't kept here from the stream.
	away := map[string]bool{}
	for k := range s.AwayNow {
		away[k] = true
	}
	now := time.Now()
	if s.OnHand != nil {
		for _, id := range s.OnHand.Away {
			away[id] = true
		}
	}
	stale := func(t *Task) bool {
		if s.OnHand == nil || (!Finished(t.Attention()) && !Ended(t.Attention())) {
			return false
		}
		at := t.FinishedAt()
		return !at.IsZero() && now.Sub(at) > 24*time.Hour
	}
	var extra []*Task
	for id, t := range s.Tasks {
		if !seen[id] && (t.Open != nil || t.Card != nil) && !stale(t) {
			extra = append(extra, t)
		}
	}
	sort.Slice(extra, func(i, j int) bool { return extra[i].firstSeq() > extra[j].firstSeq() })
	tasks = append(extra, tasks...)
	for _, t := range tasks {
		if away[t.ID] {
			continue
		}
		// D661 (private research, 2026-11-27 §3.3 rule 5): its outside thing is shown once, under its
		// holder's row, so this row never stands on the board beside it.
		if t.HeldUnder() != nil {
			continue
		}
		// D1099: sent only for its pinned row and its desk in 专注.
		if t.Card != nil && t.Card.Aside {
			continue
		}
		l := LaneOf(t.Attention())
		if t.LeftStopped() {
			l = LaneDone // D1164: off the waits, as what finished is
		}
		if l != LaneHidden {
			b.Lanes[l] = append(b.Lanes[l], t)
		}
	}
	// D310: done today by the one rule, over the live lane (the snapshot's count
	// is the same rule at the home, but older than what the stream says).
	b.Counts = protocol.Counts{NeedsYou: len(b.Lanes[LaneNeedsYou]), Working: len(b.Lanes[LaneWorking]), Waiting: len(b.Lanes[LaneWaiting]), DoneToday: DoneToday(b.Lanes[LaneDone], time.Now())}
	return b
}

// Finished is a task that came back: done, done but not merged, or didn't work out (On hand's 今天做完).
// An ending is not finished; see Ended (issue #293): it is hidden, and ages out / can be removed.
func Finished(a protocol.Attention) bool {
	return a == protocol.Done || a == protocol.DoneClaimed || a == protocol.Failed
}

// Ended is issue #293: put down or superseded is an ending, not a rest. It is off the board
// (its lane is hidden) and is never offered Continue / Put down; it stays in Past tasks.
func Ended(a protocol.Attention) bool {
	return a == protocol.Dropped || a == protocol.Superseded
}

func (t *Task) firstSeq() int64 {
	if len(t.Events) > 0 {
		return t.Events[0].Seq
	}
	return 0
}

// ParseTime parses an ISO time, zero when empty or bad.
func ParseTime(s string) time.Time {
	t, err := time.Parse(time.RFC3339Nano, s)
	if err != nil {
		return time.Time{}
	}
	return t
}

// dropStaleFailure clears a "didn't update" the device has moved past (D167):
// a failure stands only while the device still runs what it started from
// (or, its start unknown, is still below the target). A home that predates
// this rule can send one; the card never says "didn't update" on the target.
func dropStaleFailure(u *protocol.DeviceUpdate) {
	if u == nil || u.Phase != "failed" || u.To == "" {
		return
	}
	// "Nothing newer is out" is never a failure.
	stands := update.Compare(u.Current, u.To) != 0 && u.Reason != "no_release"
	if stands && update.Compare(u.From, "0.0.0") >= 0 {
		stands = update.Compare(u.Current, u.From) == 0
	} else if stands {
		stands = update.Compare(u.Current, u.To) < 0
	}
	if !stands {
		u.Phase, u.From, u.To, u.Reason, u.Detail, u.RolledBack, u.At = "", "", "", "", "", false, ""
	}
}

// dropStaleAgentUpdate is the same rule for an AI agent's own update (D156):
// judged against the version installed now. On the target it is done
// whatever was said; still on where it started, a failure stands; anywhere
// else (updated since, by hand) it is gone. "Nothing newer" (no_update) is
// never a failure. A home older than the rule can still send one.
func dropStaleAgentUpdate(h *protocol.DeviceHarness) {
	u := h.Update
	if u == nil || (u.Phase != "failed" && u.Phase != "done") || h.Version == "" {
		return
	}
	switch {
	case u.To != "" && update.Compare(h.Version, u.To) == 0:
		if u.Phase == "failed" {
			h.Update = &protocol.AgentUpdate{Phase: "done", From: u.From, To: u.To, At: u.At, By: u.By}
		}
	case u.Phase == "failed" && u.Reason != "no_update" && u.From != "" && update.Compare(h.Version, u.From) == 0:
		// still where it started: it didn't update
	default:
		h.Update = nil
	}
}

// Calls are the phone calls On hand lists (D193): live, waiting for Go,
// or ended today, newest first, as the last snapshot said.
func (s *Store) Calls() []protocol.CallBody {
	if s.OnHand == nil {
		return nil
	}
	return s.OnHand.Calls
}

// Call returns one call of the last On hand, or nil.
func (s *Store) Call(id string) *protocol.CallBody {
	for i, c := range s.Calls() {
		if c.CallID == id {
			return &s.OnHand.Calls[i]
		}
	}
	return nil
}

// Dial is where one call sheet's dial on the person's phone stands (D278).
type Dial struct {
	Phase  string // asking | done | failed
	Phone  string
	How    string // rang | dialer | note
	Reason string // no_phone | no_sheet | failed | timeout
}

func firstOr(s, or string) string {
	if s != "" {
		return s
	}
	return or
}

// ShownDeviceName is a device's name as the person sees it (D291): a
// phone or iPad paired through the Ducter app before D291 was named
// "<model> · Ducter"; the art and the platform already say it is the
// app, so the suffix is dropped. A computer paired before D310 by its host
// name shows it without the network's domain ("Mac.lan" → "Mac").
func ShownDeviceName(name string) string {
	return computer.Undomained(strings.TrimSuffix(name, " · Ducter"))
}

// AccountAnswer is the home's answer about an agent's account limits
// (D288): its usage, or Why it has none (unsupported, signed_out,
// unavailable).
type AccountAnswer struct {
	Usage *protocol.AccountUsage
	Why   string
	At    time.Time
}

// subjectCardsPut puts a card in place: the same subject (its key) or the same
// task (its key moved when a task joined its hand-off's PR) replaces the one
// before, so a message shows one card per subject.
func subjectCardsDrop(list []protocol.SubjectCard, c protocol.SubjectCard) []protocol.SubjectCard {
	out := list[:0]
	for _, x := range list {
		if x.Key == c.Key || (c.TaskID != "" && x.TaskID == c.TaskID) {
			continue
		}
		out = append(out, x)
	}
	return out
}

// CardNow is the card keyed key, or that task's, as it is now, wherever it
// stands (its message may be on an older page); nil when it isn't here.
func (s *Store) CardNow(key, taskID string) *protocol.SubjectCard {
	find := func(cs []protocol.SubjectCard) *protocol.SubjectCard {
		for i := range cs {
			if (key != "" && cs[i].Key == key) || (taskID != "" && cs[i].TaskID == taskID) {
				return &cs[i]
			}
		}
		return nil
	}
	for i := len(s.Channel) - 1; i >= 0; i-- {
		if c := find(s.Channel[i].Cards); c != nil {
			return c
		}
	}
	for _, cs := range s.cardsWaiting {
		if c := find(cs); c != nil {
			return c
		}
	}
	return nil
}

func without(ids []string, id string) []string {
	return slices.DeleteFunc(slices.Clone(ids), func(x string) bool { return x == id })
}

func subjectCardsPut(list []protocol.SubjectCard, c protocol.SubjectCard) []protocol.SubjectCard {
	for i, x := range list {
		if x.Key == c.Key || (c.TaskID != "" && x.TaskID == c.TaskID) {
			list[i] = c
			return list
		}
	}
	return append(list, c)
}

// acpDevice is the computer an agents frame is about: its device id, the home's ("local") when none.
func acpDevice(d string) string {
	if d == "" {
		return "local"
	}
	return d
}
