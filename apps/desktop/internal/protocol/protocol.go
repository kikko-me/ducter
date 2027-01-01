// Package protocol mirrors packages/protocol/src/index.ts, the wire contract
// shared by core, runner, partner and clients. Field names and JSON tags are
// identical to the TypeScript types; JSON is the wire format. Change the TS
// file first (through the lead), then this one.
package protocol

import (
	"encoding/json"
	"fmt"
	"strings"
)

// Version is PROTOCOL_VERSION.
const Version = 2

// ---------- States (design/focus-window-states.md) ----------

// Attention is a task's attention state.
type Attention string

const (
	Queued      Attention = "queued"
	Working     Attention = "working"
	NeedsYou    Attention = "needs_you"
	Blocked     Attention = "blocked" // shown as "Waiting"
	DoneClaimed Attention = "done_claimed"
	Done        Attention = "done"
	Failed      Attention = "failed"
	Dropped     Attention = "dropped"
	Superseded  Attention = "superseded"
)

// Residency is where a task's session lives.
type Residency string

const (
	Provisioning Residency = "provisioning"
	Hot          Residency = "hot"
	Warm         Residency = "warm"
	Parked       Residency = "parked"
	Archived     Residency = "archived"
	Offline      Residency = "offline"
)

// ---------- Places ----------

// Place is the TS union { kind: "none" | "repo" | "folder" | "browser" },
// flattened: only the fields of its kind are set.
type Place struct {
	Kind       string `json:"kind"`
	Device     string `json:"device,omitempty"`
	RepoPath   string `json:"repoPath,omitempty"`
	Worktree   string `json:"worktree,omitempty"`
	Branch     string `json:"branch,omitempty"`
	BaseBranch string `json:"baseBranch,omitempty"`
	Path       string `json:"path,omitempty"`
	Profile    string `json:"profile,omitempty"`
	// Dir: the task's own folder on Device, when Ducter ran there and has moved since (D1211).
	Dir string `json:"dir,omitempty"`
	// Clone: the code is cloned from this address onto Device before the task starts (D395, D1142).
	Clone string `json:"clone,omitempty"`
	// HasRemote: the repo has an origin to push to (nil: unknown, a task from before it).
	HasRemote *bool `json:"hasRemote,omitempty"`
}

// ---------- Log events ----------

// Origin is who wrote an event.
type Origin string

const (
	OriginUser     Origin = "user"
	OriginPartner  Origin = "partner"
	OriginTask     Origin = "task"
	OriginSystem   Origin = "system"
	OriginWaiter   Origin = "waiter"
	OriginSchedule Origin = "schedule"
	OriginPeer     Origin = "peer"   // another agent, via Nowledge Bridge
	OriginImport   Origin = "import" // read from another app and copied in private research (2026-11-28)
)

type EvidenceRef struct {
	Kind  string `json:"kind"` // ci | diff | file | url | log | test
	Label string `json:"label"`
	Ref   string `json:"ref"`
	// Check is set by Ducter when a done report lands: verified | missing;
	// empty = not checkable, the task's word.
	Check string `json:"check,omitempty"`
}

type Question struct {
	ID         string `json:"id"`
	Text       string `json:"text"`
	Blocking   bool   `json:"blocking"`
	Default    string `json:"default,omitempty"`
	Reversible bool   `json:"reversible"`
	// Handset (D238): the ask for the person's own phone (D339: it also
	// tells the task's head which phone the task works on).
	Handset *HandsetAsk `json:"handset,omitempty"`
}

// Event kinds (keyof Bodies).
const (
	KindUserMsg          = "user_msg"
	KindAIMsg            = "ai_msg"
	KindDayAfter         = "day_after" // D623: code's facts; the partner says them
	KindAck              = "ack"
	KindJobStatus        = "job_status"
	KindLivingMsg        = "living_msg"
	KindSubjectCard      = "subject_card" // D653: one living card per subject
	KindDecision         = "decision"
	KindDecisionResolved = "decision_resolved"
	KindDecisionLater    = "decision_later"
	KindDecisionBack     = "decision_back"
	KindDecisionSeen     = "decision_seen"
	KindKeyCopy          = "key_copy" // D539: a key copied between the person's computers (names only)
	KindReadReceipt      = "read_receipt"
	KindTaskOpen         = "task_open"
	KindTaskState        = "task_state"
	KindTaskEvent        = "task_event"
	KindReport           = "report"
	KindCheckpoint       = "checkpoint"
	KindOwnedNews        = "owned_news" // D483: news about a PR a task owns, as told to it
	KindWaiter           = "waiter"
	KindWaiterLook       = "waiter_look"
	KindMemoryNoted      = "memory_noted"
	KindMemoryRecalled   = "memory_recalled"
	KindMemoryListed     = "memory_listed"
	KindSettingSaid      = "setting_said"
	KindBridgeMsg        = "bridge_msg"
	KindBridgeRead       = "bridge_read"
)

type UserMsg struct {
	Text     string `json:"text"`
	ClientID string `json:"clientId,omitempty"`
	// Media (D206): the pictures the user sent with it (Text may be empty then).
	Media []MediaRef `json:"media,omitempty"`
	// Reply (D236): the one message this answers, with its quote (core's).
	Reply *ReplyRef `json:"reply,omitempty"`
	// Via (D276/D277): the chat app the person wrote it in (slack |
	// telegram | imessage); "" = a Ducter app or the CLI.
	Via string `json:"via,omitempty"`
	// Thread (D580): the chat app's thread it was written in, before it.
	Thread *ChatThread `json:"thread,omitempty"`
	// App (D405): about one of the person's apps, or that app's own ask.
	App *AppRef `json:"app,omitempty"`
	// Points (D704 #294): the pins pointed at in the app (点选), as the home cleaned them.
	Points []AppPoint `json:"points,omitempty"`
	// Passed (D486): the person's words, said to another partner and passed
	// on by it (that partner's id).
	Passed *PassedFrom `json:"passed,omitempty"`
	// Refs (D534): what the words refer to with @ or /, as the home resolved it.
	Refs []HeldRef `json:"refs,omitempty"`
	// Quotes (D737 #307): the parts of earlier messages the person quoted, each
	// with its note, in the order made; never an answer.
	Quotes []QuoteRef `json:"quotes,omitempty"`
}

// ChatThread (D580) is what a chat app's thread said before the person's
// words: outside data, oldest first. More were left out by the bound; Since:
// only what the partner had missed there.
type ChatThread struct {
	App  string `json:"app"`
	Said []struct {
		Who  string `json:"who"` // user | other | ducter
		Name string `json:"name,omitempty"`
		Text string `json:"text"`
	} `json:"said,omitempty"`
	More  int  `json:"more,omitempty"`
	Since bool `json:"since,omitempty"`
}

// PassedFrom names the partner that passed the person's words on (D486); in a
// chat-app turn (D649), the chat app and a link that opens the person's
// message there.
type PassedFrom struct {
	From string `json:"from"`
	Via  string `json:"via,omitempty"`
	Link string `json:"link,omitempty"`
}

// KindPassedOn: the person's words at AboutSeq went to another partner
// (switch or pass); one quiet line under them names who has them now.
const KindPassedOn = "passed_on"

// PassedOn is the passed_on event.
type PassedOn struct {
	AboutSeq int64  `json:"aboutSeq"`
	To       string `json:"to"`
	How      string `json:"how"`
}

type AIMsg struct {
	Text string `json:"text"`
	// Pings (D418): the own agent's contact tests this line tells about; it
	// stands in for their folded quiet line.
	Pings   []string `json:"pings,omitempty"`
	ReplyTo int64    `json:"replyTo,omitempty"`
	// AboutTask (D1021): the one task whose report alone woke the turn that
	// said this line; its action row shows under it, as a reply's tasks' do.
	AboutTask string `json:"aboutTask,omitempty"`
	// By (D1194): the task that answered the person itself.
	By *ByTask `json:"by,omitempty"`
	// DecisionID: a task's question in the partner's own words (D129); it
	// shows as that decision's question, not as a message of its own.
	DecisionID string `json:"decisionId,omitempty"`
	// Media (D206): what a task showed, relayed with the partner's words about it.
	Media []MediaRef `json:"media,omitempty"`
	// Cal (D222): the day glance the partner put under these words.
	Cal *CalGlance `json:"cal,omitempty"`
	// First (D298): the partner's first words, with what they offer.
	First *FirstWords `json:"first,omitempty"`
	// UI (D303): the blocks the partner put in its words, each standing in
	// for its plain text in Text.
	UI []RichUI `json:"ui,omitempty"`
	// App (D405): the app this message made or changed; AppAnswer: it answers an app's ask.
	App       *AppCard   `json:"app,omitempty"`
	AppAnswer *AppAnswer `json:"appAnswer,omitempty"`
	// Keep (D511): the Keep this turn made: its receipt card under the words.
	Keep *KeepCard `json:"keep,omitempty"`
	// Shelf (D410): the person asked where their apps are: a card that
	// opens 小应用 / Apps goes under these words.
	Shelf bool `json:"shelf,omitempty"`
	// DayAfter (D623): what was set up the day before, each a link under these words.
	DayAfter *DayAfter `json:"dayAfter,omitempty"`
	// StandinReveal (D967): the week's silent verdicts, an offer per kind that earned one.
	StandinReveal *StandInReveal `json:"standinReveal,omitempty"`
	// Picks (D830): the places a task picked for the person's own visit, under these words.
	Picks *PicksView `json:"picks,omitempty"`
	// Settled (D633): the one quiet summary of outside things that just ended.
	Settled *SettledNote `json:"settled,omitempty"`
	// Trouble (#980): the AI this line says couldn't answer.
	Trouble *AiTrouble `json:"trouble,omitempty"`
	// CanThink (D824, research/264 finding 5): the partner's line the
	// first time the home can think; said once, ever.
	CanThink bool `json:"canThink,omitempty"`
	// InLang (D825, the hello in the viewer's language): words the
	// home's code wrote, rendered in every language with a table; the app
	// shows its interface's (ShownIn), else Text.
	InLang map[string]SaidIn `json:"inLang,omitempty"`
}

// SettledNote is the counts behind one quiet summary (D633).
type SettledNote struct {
	PRs    int      `json:"prs"`
	Issues int      `json:"issues"`
	Refs   []string `json:"refs,omitempty"`
	// Names (research/244 rule 4): each one in words, by its title when Ducter
	// holds one.
	Names []SettledName `json:"names,omitempty"`
}

// SettledName is one outside thing the summary names.
type SettledName struct {
	Ref   string `json:"ref"`
	Title string `json:"title,omitempty"`
}

type Ack struct {
	JobID   string `json:"jobId"`
	Text    string `json:"text"`
	ReplyTo int64  `json:"replyTo"`
}

type JobStatus struct {
	JobID  string `json:"jobId"`
	Text   string `json:"text"`
	State  string `json:"state"` // running | done | failed
	TaskID string `json:"taskId,omitempty"`
}

type LivingMsg struct {
	Items []LivingItem `json:"items"`
}

type LivingItem struct {
	TaskID     string        `json:"taskId"`
	Kind       string        `json:"kind"` // decision | blocked | done | progress | failed
	Title      string        `json:"title"`
	Text       string        `json:"text"`
	DecisionID string        `json:"decisionId,omitempty"`
	Evidence   []EvidenceRef `json:"evidence,omitempty"`
	// Back (D382): a question back from 晚点再问我 / Ask me later (when it
	// came back): said once above it.
	Back string `json:"back,omitempty"`
}

// Backstory (D722) — 前因后果 / How we got here: how a needs-you card's subject got to its
// question, as Log facts chosen by code (the person's origin words, the task's report gists since,
// their earlier answers, the partner's lines). Computed by core at ask time; it travels with the
// card. The client draws one quiet line and a timeline in place, and the lens filters by Thread.
type BackstoryOrigin struct {
	Seq  int64  `json:"seq"`
	At   string `json:"at"`
	Text string `json:"text"`
	// Own (D1266): typed when they opened the task themselves: no bubble to go to (Seq 0).
	Own bool `json:"own,omitempty"`
}

type BackstoryStep struct {
	Kind       string `json:"kind"` // report | answer | partner
	At         string `json:"at"`
	Text       string `json:"text"`
	Seq        int64  `json:"seq"`
	DecisionID string `json:"decisionId,omitempty"`
}

type Backstory struct {
	Key     string          `json:"key,omitempty"`
	Origin  BackstoryOrigin `json:"origin"`
	Steps   []BackstoryStep `json:"steps"`
	Total   int             `json:"total"`
	Omitted int             `json:"omitted"`
	// Thread: the conversation seqs of this subject (the lens keeps them; everything else folds).
	Thread []int64 `json:"thread"`
}

// GoesOut (D1134) is what a write in the person's account sends, as its card
// shows it: who and what about, then the words whole.
type GoesOut struct {
	Facts []GoesFact `json:"facts"`
	Text  string     `json:"text"`
}

// GoesFact is one labelled line of GoesOut (To, Subject).
type GoesFact struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

// WriteAsk (D1134): the write a card's Go runs. Ask is the question alone:
// the Log's Question also spells out Goes, for an app that doesn't draw it.
type WriteAsk struct {
	Connection string   `json:"connection"`
	Action     string   `json:"action"`
	Ask        string   `json:"ask,omitempty"`
	Goes       *GoesOut `json:"goes,omitempty"`
	// More (D1301): the card lets this run of writes go on, up to UpTo more.
	More *WriteMore `json:"more,omitempty"`
}

// WriteMore (D1301, #1054, packages/protocol/src/standing.ts): one run of
// writes that go without asking, paused: how many it did, how many its Go lets it do.
type WriteMore struct {
	Standing string `json:"standing"`
	Run      int64  `json:"run"`
	Done     int    `json:"done"`
	UpTo     int    `json:"upTo"`
	Items    int    `json:"items,omitempty"`
	Held     bool   `json:"held,omitempty"`
}

// Asked is the decision with its question apart from what goes out.
func (d Decision) Asked() Decision {
	if d.Write != nil && d.Write.Goes != nil && d.Write.Ask != "" {
		d.Question = d.Write.Ask
	}
	return d
}

// Plain is GoesOut as text, for a chat app.
func (g *GoesOut) Plain() string {
	var out []string
	for _, f := range g.Facts {
		out = append(out, f.Label+": "+f.Value)
	}
	if g.Text != "" {
		out = append(out, "", g.Text)
	}
	return strings.Join(out, "\n")
}

type Decision struct {
	DecisionID string `json:"decisionId"`
	TaskID     string `json:"taskId,omitempty"` // "" = a partner-level decision
	Question   string `json:"question"`
	// Record (research/244 rule 7): the decision is already answered and this is
	// what was done, word for word (a group review's comments): draw it as a
	// record, never as a question with buttons.
	Record string `json:"record,omitempty"`
	// Media (D640, #254) is what the task showed with this question: the pictures and
	// files stand on the card itself, before the person answers, wherever it is shown.
	Media         []MediaRef `json:"media,omitempty"`
	GoLabel       string     `json:"goLabel"`
	DefaultOption string     `json:"defaultOption"` // go | hold
	DefaultAt     string     `json:"defaultAt,omitempty"`
	Reversible    bool       `json:"reversible"`
	// Retries (#388): the write card this one asks again, corrected, after
	// its write failed on Go; this card says so, and that one folds away.
	Retries string `json:"retries,omitempty"`
	// Again (D965): the card answered for the person and taken
	// back; this one asks the same question again, now theirs.
	Again string `json:"again,omitempty"`
	// Later and BackAt (D382) come on a task card's pendingDecision: put
	// off until Later (晚点再问我 / Ask me later), or back since BackAt.
	Later  string `json:"later,omitempty"`
	BackAt string `json:"backAt,omitempty"`
	// RoutineID marks a routine's proposal or review card (D114): Go
	// activates or keeps it.
	RoutineID string `json:"routineId,omitempty"`
	// D650: a Keep's own ask (no task): it stalled (End / Six more rounds /
	// Change the end) or Ducter paused it (a budget). Go is the first choice.
	Keep *KeepAsk `json:"keep,omitempty"`
	// D650: a routine paused by Ducter for the month's budget: Go raises it.
	Budget *BudgetAsk `json:"budget,omitempty"`
	// SignIn marks a sign-in card (D151): Go is 好了 / Done in the live view of
	// Ducter's browser.
	SignIn *SignInAsk `json:"signIn,omitempty"`
	// Pay (D191): 付款 / Pay: merchant, amount, card; Go carries the code.
	Pay *PayAsk `json:"pay,omitempty"`
	// Form (D1077): a task's few settings at once; its Send carries the values
	// (Decide.Form), GoLabel is that Send, and there is no default.
	Form *TaskForm `json:"form,omitempty"`
	// Checkout (D436): 去付款 / Go to checkout: the errand stopped at the
	// checkout; Go is 付好了 / I've paid (the person paid in the live view).
	Checkout *CheckoutAsk `json:"checkout,omitempty"`
	// Fill (D191): a saved sign-in or detail used on a site for the first time.
	Fill *FillAsk `json:"fill,omitempty"`
	// Key (D233): a task asks the person for a key; Go carries it (Hold is
	// 不给 / Don't give).
	Key *KeyAsk `json:"key,omitempty"`
	// CopyKey (D539): 复制密钥 / Copy a key from one of the person's
	// computers to others, for Ducter's tasks there. No default; only the
	// person's own Copy on this card copies.
	CopyKey *CopyKeyAsk `json:"copyKey,omitempty"`
	// Phone (D217): a tap on Ducter's phone that commits (Go taps it once),
	// or the user's own turn on the phone (Go = 好了 / Done).
	Phone *PhoneAsk `json:"phone,omitempty"`
	// Computer (D235): one action in the person's apps that commits (Go
	// does it once), or their own turn in an app (Go = 好了 / Done).
	Computer *ComputerAsk `json:"computer,omitempty"`
	// Handset (D238): may this task borrow the person's own phone now (Go
	// lends it; no default).
	Handset *HandsetAsk `json:"handset,omitempty"`
	// DeviceSignIn (D599): 登录 {service} with a one-time code: the page,
	// the code, until when; Open and Copy, no Go before it runs out (then
	// 再要一个码), settled by itself when signed in.
	DeviceSignIn *DeviceSignInAsk `json:"deviceSignIn,omitempty"`
	// Where (D157): wait for a computer (Hold, the default) or do it now on
	// another (Go).
	Where *WhereAsk `json:"where,omitempty"`
	// Closing (D157): 合上之前搬走 / Move before closing: Go (the default)
	// moves them.
	Closing *ClosingPlan `json:"closing,omitempty"`
	// MemPlugin (D169): put Nowledge Mem into this agent on that computer
	// (Go); 先不装 / Not now (Hold) is the default.
	MemPlugin *MemPluginAsk `json:"memPlugin,omitempty"`
	// PartnerDraft (D808, #374): a partner another partner had drawn:
	// Go (加进来 / Add it) is the person's own tap; Hold (先不要 / Not now)
	// keeps the draft with its task. No default.
	PartnerDraft *PartnerDraftAsk `json:"partnerDraft,omitempty"`
	// MoveIn (D869 phase 2): 从 ChatGPT 带进来 / From ChatGPT: what a sent
	// ChatGPT export would bring. Go (带进来 / Bring them in) is the person's
	// own tap; the home brings it in. No default.
	MoveIn *MoveInAsk `json:"moveIn,omitempty"`
	// FindID (D165): a find's one next step; shown inside its note, never
	// as a card of its own in the conversation.
	FindID string `json:"findId,omitempty"`
	// Offer (D453): an offer, not an ask: never needs-you, never on On hand,
	// the mini window or the menu bar; no Hold; it fades on its own.
	Offer bool `json:"offer,omitempty"`
	// Draft (D403): the find's reply is already written; away from its card
	// (On hand) show its first line and 看草稿, which opens the card; never Send.
	Draft *DecisionDraft `json:"draft,omitempty"`
	// Asker (D170): asked for one of the user's own agents through Bridge;
	// the answer goes back to it by Ducter's code.
	Asker *PeerAsk `json:"asker,omitempty"`
	// Trust (D170, X2): the offer to take an own agent's work without
	// asking; Go keeps the rule.
	Trust *TrustAsk `json:"trust,omitempty"`
	// Saying (D379): who does which work, said and never saved, just decided
	// a task; Go keeps it as a rule, Hold (只这次, the default) keeps nothing.
	Saying *SayingAsk `json:"saying,omitempty"`
	// Sender (D334): a teammate's agent wrote for the first time; Go
	// (答应) lets it through as questions, Hold (不理, the default) mutes it.
	Sender *SenderAsk `json:"sender,omitempty"`
	// HoldLabel (D334): Hold's own words when the card's code names them.
	HoldLabel string `json:"holdLabel,omitempty"`
	// AfterGo (D950): one short sentence of what the person's own Go also did, after their answer.
	AfterGo string `json:"afterGo,omitempty"`
	// Write (D1134): a write in the person's account, and what goes out.
	Write *WriteAsk `json:"write,omitempty"`
	// Always (D601): its Go is a standing action a tap may keep: the card
	// shows 以后这类直接做 / Always do this beside Go; Often leads with GQ4's offer.
	Always *AlwaysAsk `json:"always,omitempty"`
	// Backstory (D722): how this subject got to the question, as Log facts.
	Backstory *Backstory `json:"backstory,omitempty"`
	// Call (D189/D193): a phone call's Go card, or a question from the line.
	Call *CallAsk `json:"call,omitempty"`
	// Cal (D222): a calendar change (add, move, cancel, answer); its
	// outcome is the connection_call with this decision id.
	Cal *CalChange `json:"cal,omitempty"`
	// Src (D341): a card about a to-do bound to a task: a write-back to
	// its app, that it was closed there, or the standing go offered.
	Src *SourceAsk `json:"src,omitempty"`
	// Loop (D427): the keeper's one word about a late or failing task in
	// rounds; Move (D429): Go runs it on that awake computer instead.
	Loop *LoopAsk `json:"loop,omitempty"`
	// Handover (D809): the person's own conversation is still open
	// where it runs; Go (等你在那边退出就接上) waits for it to close there.
	Handover *HandoverAsk `json:"handover,omitempty"`
	// Setting (D815): a setting asked for by talk that lets something
	// in (Agent messaging on); Go, the person's own tap, applies it.
	Setting *SettingAsk `json:"setting,omitempty"`
	// Finish (D1227): the card that lets Ducter finish the person's own
	// reviewed pull requests; Go, their own tap, keeps exactly this.
	Finish *FinishAsk `json:"finish,omitempty"`
	// Deploys (D1227): whether merging in this repository deploys anything.
	Deploys *DeploysAsk `json:"deploys,omitempty"`
	// Look (D437): what another AI found in what this Go sends; still open
	// as lines on the card, empty when it read it and found nothing (D984).
	Look *DecisionLook `json:"look,omitempty"`
	// Untrusted (D780): a task that started from untrusted content asks to
	// push or open its PR: the card says why; Go is the person's own tap.
	Untrusted *DecisionUntrusted `json:"untrusted,omitempty"`
	// Wrote (D1265): a card that sends a letter to another agent: when its words
	// were written (ISO). A day on, the card says so before the tap.
	Wrote string `json:"wrote,omitempty"`
	// Direct (D587): asked by a done made in a turn the person opened in the task; nobody relays
	// it, so its own wording shows at once.
	Direct bool `json:"direct,omitempty"`
	// HandFrom (D837): a teammate in a chat-app thread asked to hand work to one of
	// the person's Autos. With no rule nothing is handed: this card asks the person
	// (Take it / Not now, and Always take from {name} keeps the rule); answered by code.
	HandFrom *HandFromAsk `json:"handFrom,omitempty"`
	// Stalled (D1164): the task stopped N turns in a row without a report and is paused; Go hands it
	// to another agent (or lets it try once more), Hold leaves it stopped. Core carries both out.
	Stalled *StalledAsk `json:"stalled,omitempty"`
	// Kinds this app draws no differently, kept so a row knows the card is more than its question and
	// its Go (D1154): an app's outward ask (D405), files to bring (D1021), a sign-in moved (D505), a
	// tunnel (D228), an Auto's file (D909), its stop with 改这条规则 (D946) and that rule's PR.
	ForApp      json.RawMessage `json:"forApp,omitempty"`
	Bring       json.RawMessage `json:"bring,omitempty"`
	SignInWhere json.RawMessage `json:"signInWhere,omitempty"`
	Anywhere    json.RawMessage `json:"anywhere,omitempty"`
	Auto        json.RawMessage `json:"auto,omitempty"`
	Stop        json.RawMessage `json:"stop,omitempty"`
	RulePR      json.RawMessage `json:"rulePr,omitempty"`
}

// StalledAsk (D1164): how many turns in a row ended with no report, and its words: What happened, for
// a row that has the title; Ask, the question with no title, for its own page; Said, its last words
// (the question's last paragraph).
type StalledAsk struct {
	N    int    `json:"n"`
	What string `json:"what"`
	Ask  string `json:"ask"`
	// Leave: what leaving it stopped does to the Auto whose round it is.
	Leave string `json:"leave,omitempty"`
	Said  string `json:"said,omitempty"`
}

// HandFromAsk (D837): who asked, and what they asked to hand: the chat app and the
// teammate, and the Auto (its title) and the work (their words).
type HandFromAsk struct {
	Chat      string `json:"chat"` // "slack", "feishu", "dingtalk", "wecom"
	Who       string `json:"who"`  // the teammate's id in the chat app
	Name      string `json:"name"` // the teammate's name in the chat app
	Thread    string `json:"thread,omitempty"`
	MessageID string `json:"messageId,omitempty"`
	KeepID    string `json:"keepId"`
	Helper    string `json:"helper"`
	Auto      string `json:"auto"` // the Auto's title
	Text      string `json:"text"` // the work, in the teammate's words
}

// LoopAsk is the task a loop card is about, and the computer its Go moves it to.
type LoopAsk struct {
	TaskID string `json:"taskId"`
	Move   string `json:"move,omitempty"`
}

// HandoverAsk is the conversation a hand-over card waits for (D809).
type HandoverAsk struct {
	Agent     string `json:"agent"`
	SessionID string `json:"sessionId"`
	Device    string `json:"device"`
	Folder    string `json:"folder"`
	Ask       string `json:"ask,omitempty"`
}

// TrustAsk names the agent a standing-go offer is about.
type TrustAsk struct {
	Agent string `json:"agent"`
}

// SayingAsk is the person's own words about who does which work (D379).
type SayingAsk struct {
	Harness string   `json:"harness"`
	Never   bool     `json:"never,omitempty"`
	Kinds   []string `json:"kinds,omitempty"`
	Quote   string   `json:"quote"`
}

// SenderAsk is a teammate's agent's first message (D334): who sent it, as
// Ducter names it, the Space it came in, and the message.
type SenderAsk struct {
	From      string `json:"from"`
	Space     string `json:"space,omitempty"`
	MessageID string `json:"messageId"`
}

// PeerAsk is the agent a decision was asked for (D170): Go is the option it
// named first, Other its second (answered as a reply with that text).
type PeerAsk struct {
	MessageID string `json:"messageId"`
	Agent     string `json:"agent"`
	Mine      bool   `json:"mine,omitempty"`
	Where     string `json:"where,omitempty"`
	Suggests  bool   `json:"suggests,omitempty"`
	Other     string `json:"other,omitempty"`
}

// ClosingPlan is what moves to a computer that stays awake before one
// closes, and what can only run there (D157).
type ClosingPlan struct {
	Device string        `json:"device"`
	Name   string        `json:"name"`
	Moves  []ClosingMove `json:"moves"`
	Stays  []ClosingStay `json:"stays"`
}

type ClosingMove struct {
	TaskID  string `json:"taskId"`
	Title   string `json:"title"`
	To      string `json:"to"`
	ToName  string `json:"toName"`
	Harness string `json:"harness"`
	Model   string `json:"model,omitempty"`
}

type ClosingStay struct {
	TaskID string `json:"taskId"`
	Title  string `json:"title"`
	Why    string `json:"why"` // folder | only_here
}

// CloseComputer is 合上之前搬走 / Move before closing, from a computer's card.
type CloseComputer struct {
	T      string `json:"t"` // "close_computer"
	Device string `json:"device"`
}

// WhereAsk is the one line asked when the best computer for a task is
// asleep and another could start now with a visible difference, or the
// user's own pick waits on a computer that can't be reached (D157). Kind:
// asleep | pin. State: asleep | unreachable. Here / Uses: what the waiting
// computer / Other would use (chrome | ducter).
type WhereAsk struct {
	Kind       string `json:"kind"`
	Device     string `json:"device"`
	State      string `json:"state"`
	Other      string `json:"other"`
	Agent      string `json:"agent,omitempty"`
	OtherAgent string `json:"otherAgent,omitempty"`
	Site       string `json:"site,omitempty"`
	Here       string `json:"here,omitempty"`
	Uses       string `json:"uses,omitempty"`
	SignIn     bool   `json:"signIn,omitempty"`
	Widens     bool   `json:"widens,omitempty"`
}

// SignInAsk: 需要你登录一下 {Site} / Sign in to {Site} (D151).
type SignInAsk struct {
	Site string `json:"site"`
	URL  string `json:"url,omitempty"`
	// Step (D436): not a sign-in but another step that is the person's on
	// the page (a CAPTCHA, a code by text), in the task's words.
	Step string `json:"step,omitempty"`
	// OnePassword (D1156): it was to be filled from 1Password; why it wasn't.
	OnePassword string `json:"onePassword,omitempty"`
}

// DecisionLater (D382): 晚点再问我 / Ask me later: the question is put off
// until Until; it stays open but out of Needs you, its countdown stopped.
type DecisionLater struct {
	DecisionID string `json:"decisionId"`
	Until      string `json:"until"`
	By         string `json:"by"`
}

// DecisionBack (D382): back in Needs you, at its time (By "time") or by
// 现在就定 / Decide now ("user"). DefaultAt comes only with Decide now: back
// at its time, no default runs until it is seen (DecisionSeen).
type DecisionBack struct {
	DecisionID string `json:"decisionId"`
	By         string `json:"by"`
	DefaultAt  string `json:"defaultAt,omitempty"`
}

// DecisionSeen (D382): back at its time and first seen on some client: its
// countdown runs from now, the length it was first given.
type DecisionSeen struct {
	DecisionID string `json:"decisionId"`
	DefaultAt  string `json:"defaultAt"`
}

type DecisionResolved struct {
	DecisionID string `json:"decisionId"`
	Option     string `json:"option"` // go | hold | reply
	Text       string `json:"text,omitempty"`
	By         string `json:"by"`            // user | default | ended (D481: closed by what happened)
	Now        bool   `json:"now,omitempty"` // D208: a call's Go given as Call now
	// MsgSeq (D236): the reply message that answered it (its words show as
	// that bubble, not on the card).
	MsgSeq int64 `json:"msgSeq,omitempty"`
	// Settled (D375): closed by what happened, not by an answer (D169's
	// offer once Mem's check sees the plugin in): it reads as done.
	Settled bool `json:"settled,omitempty"`
	// Posted (D413): settled because its drafts went under a standing permission.
	Posted bool `json:"posted,omitempty"`
	// Said (D499, By "said"): Ducter said Go for the person under these words of theirs.
	Said string `json:"said,omitempty"`
	// SignedIn (D599): a one-time-code sign-in seen through (settled, by "ended").
	SignedIn bool `json:"signedIn,omitempty"`
	// Always (D601): Go given with 以后这类直接做 / Always do this.
	Always bool `json:"always,omitempty"`
	// Standin (D965, By "standin"): answered for the person
	// from their own earlier words; Quote is those words.
	Standin *StandInAnswer `json:"standin,omitempty"`
	// Form (D1077): the values a form was sent with, by field id.
	Form map[string]any `json:"form,omitempty"`
}

// StandInAnswer (D965, packages/protocol/src/stand-in.ts): the
// words an answer given as the person said stood on.
type StandInAnswer struct {
	Quote  string `json:"quote"`
	Source string `json:"source"`
	At     string `json:"at,omitempty"`
	Where  string `json:"where,omitempty"`
	// D967: the kind of question, the why record's grounds, and the first answer ever (said once).
	Kind  string      `json:"kind,omitempty"`
	Why   *StandInWhy `json:"why,omitempty"`
	First bool        `json:"first,omitempty"`
	// D967 phase 2: it went as an undoable default (no quote): how it is undone.
	Default *StandInDefault `json:"default,omitempty"`
}

// StandInDefault (D967 phase 2): an undoable default that went after waiting.
type StandInDefault struct {
	Undo   string `json:"undo"`
	Waited int64  `json:"waited"`
}

// StandInFrame (D967, packages/protocol ServerFrame "standin"): each kind of question it met,
// and the open questions whose kind has an answer ready.
type StandInFrame struct {
	Kinds    []StandInKind     `json:"kinds"`
	Prepared []StandInPrepared `json:"prepared"`
}

// StandInKind (StandInKindView): a kind, its rung, its record, and whether raising it is offered.
type StandInKind struct {
	Kind      string `json:"kind"`
	Rung      int    `json:"rung"`
	Answered  int    `json:"answered"`
	TakenBack int    `json:"takenBack"`
	Matched   int    `json:"matched"`
	Differed  int    `json:"differed"`
	Capped    bool   `json:"capped,omitempty"`
	Offer     bool   `json:"offer,omitempty"`
	Examples  []struct {
		Would   string `json:"would"`
		Said    string `json:"said"`
		Matched bool   `json:"matched"`
	} `json:"examples"`
}

// StandInPrepared: an open question its kind has ready (备好 / Prepared): the answer, or for one only
// the person can answer, its recommendation.
type StandInPrepared struct {
	DecisionID string `json:"decisionId"`
	Kind       string `json:"kind"`
	Answer     string `json:"answer"`
	Only       bool   `json:"only,omitempty"`
	// D967 phase 2: an undoable default its kind may go with: how it is undone, and when it goes
	// (empty while the person is there).
	Default *struct {
		Undo   string `json:"undo"`
		GoesAt string `json:"goesAt,omitempty"`
	} `json:"default,omitempty"`
}

// StandInReveal (D967, the shadow reveal): the kinds it would have answered as the person did.
type StandInReveal struct {
	Kinds []struct {
		Kind    string `json:"kind"`
		Matched int    `json:"matched"`
		Offer   bool   `json:"offer,omitempty"`
	} `json:"kinds"`
}

// StandInWhy (D967): what an answer stood on: the grounds' ids (log:, thread-line:, rule:, mem:, thread:).
type StandInWhy struct {
	Grounds []string `json:"grounds"`
}

// AlwaysAsk (D601, packages/protocol/src/standing.ts): the standing action
// a card's Go is, where a tap keeps it, and GQ4's offer.
type AlwaysAsk struct {
	Action string   `json:"action"`
	Where  []string `json:"where"`
	Often  bool     `json:"often,omitempty"`
	// Conn (D774, D1301): the connection write a tap would keep, and where.
	Conn *ConnGo `json:"conn,omitempty"`
}

// DeviceSignInAsk (D599, packages/protocol/src/device-signin.ts): a
// sign-in with a one-time code typed on a page.
type DeviceSignInAsk struct {
	Service string `json:"service"`
	URL     string `json:"url"`
	Code    string `json:"code,omitempty"`
	Until   string `json:"until"`
	CLI     string `json:"cli,omitempty"`
}

type ReadReceipt struct {
	UpToSeq int64 `json:"upToSeq"`
}

type TaskOpen struct {
	TaskID      string `json:"taskId"`
	Title       string `json:"title"`
	Project     string `json:"project"`
	ProjectKey  string `json:"projectKey,omitempty"`
	ProjectName string `json:"projectName,omitempty"`
	Place       Place  `json:"place"`
	Harness     string `json:"harness"`
	Model       string `json:"model,omitempty"`
	Effort      string `json:"effort,omitempty"` // D202
	Brief       string `json:"brief"`
	BodyReason  string `json:"bodyReason,omitempty"`
	Language    string `json:"language,omitempty"` // D292: a BCP 47 tag ("ko", "zh-Hant"; old "zh" / "en" are tags too), the language the user reads its reports in
	// Origin "you" (D128): the user opened it themselves (New task, `ducter task`);
	// empty: the partner did.
	Origin string `json:"origin,omitempty"`
	// Media (D206): the pictures the brief carries.
	Media []MediaRef `json:"media,omitempty"`
}

type TaskState struct {
	TaskID    string    `json:"taskId"`
	Attention Attention `json:"attention"`
	Residency Residency `json:"residency"`
	Reason    string    `json:"reason,omitempty"`
	// Cant (D395): why it couldn't start where it was to work.
	Cant *CantStart `json:"cant,omitempty"`
	// WaitsFor (D645, private research, 2026-11-27 §3.7, B4): the question the person owes it.
	WaitsFor string `json:"waitsFor,omitempty"`
}

type ToolCall struct {
	Name   string          `json:"name"`
	Input  json.RawMessage `json:"input,omitempty"`
	Output string          `json:"output,omitempty"`
	OK     *bool           `json:"ok,omitempty"`
}

// TaskEvent is one normalized harness record. Role "user" with From
// "user" is text the user sent straight into the task (logged by the
// runner); From "partner" is the partner talking to it.
type TaskEvent struct {
	TaskID string `json:"taskId"`
	Role   string `json:"role"`           // assistant | user | tool | system
	From   string `json:"from,omitempty"` // user | partner | runner
	Text   string `json:"text,omitempty"`
	// ClientID is the client's id for a user's task_send (resends are deduped by it).
	ClientID string     `json:"clientId,omitempty"`
	Media    []MediaRef `json:"media,omitempty"` // D206: pictures sent into the task with the text
	Tool     *ToolCall  `json:"tool,omitempty"`
	// Thinking is a stretch of the model's thinking, its headings only (D127).
	Thinking []string        `json:"thinking,omitempty"`
	Usage    *Usage          `json:"usage,omitempty"` // present on turn ends
	Raw      json.RawMessage `json:"raw,omitempty"`
}

// RecalledMemory is one memory Ducter's own recall put in front of a task's
// first turn (D617, D590's leftover): Mem's id, its one-line title, the
// Space it is kept in and how it was found. Never the memory's text.
type RecalledMemory struct {
	ID    string `json:"id,omitempty"`
	Title string `json:"title"`
	Space string `json:"space,omitempty"`
	Via   string `json:"via"` // preferences | search
}

// Usage is a turn's token use.
type Usage struct {
	InputTokens  int64 `json:"inputTokens,omitempty"`
	OutputTokens int64 `json:"outputTokens,omitempty"`
	CacheRead    int64 `json:"cacheRead,omitempty"`
	CacheWrite   int64 `json:"cacheWrite,omitempty"`
	// D135, D288: the context reading, the window it fills, where it compacts, this turn alone.
	ContextTokens int64       `json:"contextTokens,omitempty"`
	ContextWindow int64       `json:"contextWindow,omitempty"`
	CompactAt     int64       `json:"compactAt,omitempty"`
	Turn          *TurnTokens `json:"turn,omitempty"`
}

// Waiter is a cheap wait (D28, D112): a time (wait_until), or a condition
// compiled into a read-only check, a connection's event, or either plus a
// cheap model's judgement. A task-less waiter renders as a compact row on
// On hand; the On hand snapshot adds what it has seen so far.
type Waiter struct {
	WaiterID  string `json:"waiterId"`
	TaskID    string `json:"taskId,omitempty"`
	RoutineID string `json:"routineId,omitempty"`
	// D546: the partner that set it (On hand's waits are every partner's); "" the default.
	Persona string     `json:"persona,omitempty"`
	At      string     `json:"at,omitempty"`
	Reason  string     `json:"reason"`
	State   string     `json:"state"`          // armed | fired | cancelled | expired
	Kind    string     `json:"kind,omitempty"` // timer | check | event | judge
	Check   *CheckSpec `json:"check,omitempty"`
	Event   *EventSpec `json:"event,omitempty"`
	Judge   string     `json:"judge,omitempty"`
	// Wakes is "task" when a timer wakes its task (D267), not the partner.
	Wakes string `json:"wakes,omitempty"`
	// Round (D1229, from the On hand snapshot): the time of its next round; Reason is what the round does.
	Round bool `json:"round,omitempty"`
	// Limit (D297): the task's agent hit its usage limit; the task rests
	// until At (the reset, plus a minute's grace, or the next try).
	Limit *LimitWait `json:"limit,omitempty"`
	// LimitAuto (D297, from the On hand snapshot): the person chose to hand
	// a task to another agent right away when a limit runs out.
	LimitAuto bool   `json:"limitAuto,omitempty"`
	EveryMs   int64  `json:"everyMs,omitempty"`
	Until     string `json:"until,omitempty"`
	Observed  string `json:"observed,omitempty"`
	// Unmet (D145): it ended without its condition, and why, in the
	// user's words ("cancelled" with Unmet: it can't come true).
	Unmet string `json:"unmet,omitempty"`
	// EndedAt is set on OnHand.Missed entries: when it ended.
	EndedAt string `json:"endedAt,omitempty"`
	// From the On hand snapshot (WaiterView).
	ArmedAt string `json:"armedAt,omitempty"`
	// WaitedFrom (D1280): when it began to wait for the same thing, when that was before this wait.
	WaitedFrom  string `json:"waitedFrom,omitempty"`
	LastLookAt  string `json:"lastLookAt,omitempty"`
	LastSummary string `json:"lastSummary,omitempty"`
	Looks       int    `json:"looks,omitempty"`
	Changes     int    `json:"changes,omitempty"`
	NextLookAt  string `json:"nextLookAt,omitempty"`
}

// LimitWait is a wait on an AI agent's usage limit (D297): whose limit,
// whether At is the reset it named, another signed-in agent that could take
// the task now, and how many times in a row it met the limit.
type LimitWait struct {
	Harness    string  `json:"harness"`
	ResetKnown bool    `json:"resetKnown"`
	HandTo     *HandTo `json:"handTo,omitempty"`
	Tell       bool    `json:"tell,omitempty"`
	Tries      int     `json:"tries,omitempty"`
}

// HandTo is who a limit wait's task could go to now (D297).
type HandTo struct {
	Harness string `json:"harness"`
	Model   string `json:"model,omitempty"`
}

// CheckSpec is a condition compiled into one read-only command and what
// counts as met (protocol/src/checks.ts).
type CheckSpec struct {
	Argv        []string  `json:"argv"`
	Device      string    `json:"device,omitempty"`
	Cwd         string    `json:"cwd,omitempty"`
	SucceedWhen Predicate `json:"succeedWhen"`
}

type Predicate struct {
	ExitCode *int   `json:"exitCode,omitempty"`
	Path     string `json:"path,omitempty"`
	Equals   any    `json:"equals,omitempty"`
	OneOf    []any  `json:"oneOf,omitempty"`
	Contains string `json:"contains,omitempty"`
	Matches  string `json:"matches,omitempty"`
	Any      bool   `json:"any,omitempty"`
}

// EventSpec is new items from a connection's trigger (OpenConnector).
type EventSpec struct {
	Connection string `json:"connection"`
	Service    string `json:"service"`
	Trigger    string `json:"trigger"`
	Contains   string `json:"contains,omitempty"`
}

// WaiterLook is one look of a check or event, logged when what it saw
// changed (on the task's stream for a task's wait).
type WaiterLook struct {
	WaiterID string `json:"waiterId"`
	TaskID   string `json:"taskId,omitempty"`
	OK       bool   `json:"ok"`
	Met      bool   `json:"met"`
	Summary  string `json:"summary"`
	Error    string `json:"error,omitempty"`
}

// Until is a task's keep-going loop with its tries (D113), for the try strip.
type Until struct {
	Condition string     `json:"condition"`
	MaxTries  int        `json:"maxTries"`
	State     string     `json:"state"` // on | met | stopped
	Stop      string     `json:"stop,omitempty"`
	Check     *CheckSpec `json:"check,omitempty"`
	Tries     []UntilTry `json:"tries"`
	// Parts (D1175) are a judged goal's parts after the latest try; Rests is
	// set while all that is left waits on others.
	Parts []GoalPart `json:"parts,omitempty"`
	Rests bool       `json:"rests,omitempty"`
}

// GoalPart is one thing a judged goal needs (D1175).
type GoalPart struct {
	What  string `json:"what"`
	State string `json:"state"` // done | open | waiting
	On    string `json:"on,omitempty"`
}

type UntilTry struct {
	// Progress is how much of a countable goal holds after the try (4 of 6 checks pass).
	Progress *Progress `json:"progress,omitempty"`
	N        int       `json:"n"`
	Verdict  string    `json:"verdict"` // met | better | same | worse | unknown
	Summary  string    `json:"summary"`
	By       string    `json:"by"`
	At       string    `json:"at,omitempty"`
}

// Progress is a countable goal's state: Done of Total.
type Progress struct {
	Done  int    `json:"done"`
	Total int    `json:"total"`
	Unit  string `json:"unit,omitempty"` // checks (default) | items
}

// Routine is a routine (例行, D114) as On hand shows it (RoutineView).
type Routine struct {
	RoutineID string `json:"routineId"`
	// D312, D546: the partner it is for (its runs report to it); "" the default.
	Persona      string         `json:"persona,omitempty"`
	Name         string         `json:"name"`
	Trigger      RoutineTrigger `json:"trigger"`
	TriggerWords string         `json:"triggerWords"`
	Brief        string         `json:"brief"`
	Reports      string         `json:"reports"` // every | on_change | needs_you
	Effect       string         `json:"effect"`  // read_only | drafts | local_writes
	State        string         `json:"state"`   // proposed | active | paused | ended | dismissed
	DecisionID   string         `json:"decisionId,omitempty"`
	CreatedAt    string         `json:"createdAt"`
	ReviewAt     string         `json:"reviewAt"`
	PausedBy     string         `json:"pausedBy,omitempty"`
	PauseReason  string         `json:"pauseReason,omitempty"`
	NextAt       string         `json:"nextAt,omitempty"`
	Upcoming     []string       `json:"upcoming,omitempty"`
	DryRun       *RoutineDryRun `json:"dryRun,omitempty"`
	LastRun      *RoutineRun    `json:"lastRun,omitempty"`
	Running      string         `json:"running,omitempty"`
	// D185: set up by the user on the New task card, with its place.
	By      string `json:"by,omitempty"`
	Place   *Place `json:"place,omitempty"`
	Project string `json:"project,omitempty"`
	// D654 (private research, 2026-11-27 §3.2): the project identity stamped when it was made.
	ProjectKey  string `json:"projectKey,omitempty"`
	ProjectName string `json:"projectName,omitempty"`
	// D245: kept from running by an account error; it tries again by itself.
	Backoff *RoutineBackoff `json:"backoff,omitempty"`
}

// RoutineBackoff is a routine spaced out by account errors (D245).
type RoutineBackoff struct {
	Trouble   string `json:"trouble"` // signin | quota
	NextTryAt string `json:"nextTryAt"`
	Failures  int    `json:"failures"`
}

type RoutineTrigger struct {
	Kind      string     `json:"kind"`            // time | condition
	Every     string     `json:"every,omitempty"` // day | weekday | week | month | hours | once
	Date      string     `json:"date,omitempty"`  // once (D185)
	Days      []int      `json:"days,omitempty"`
	Hours     int        `json:"hours,omitempty"`
	Time      string     `json:"time,omitempty"`
	Zone      string     `json:"zone,omitempty"`
	TZ        string     `json:"tz,omitempty"`
	Condition string     `json:"condition,omitempty"`
	Check     *CheckSpec `json:"check,omitempty"`
	Event     *EventSpec `json:"event,omitempty"`
	Judge     string     `json:"judge,omitempty"`
	// D245: a "when something changes" watch; only its presence matters here.
	Watch map[string]any `json:"watch,omitempty"`
}

type RoutineDryRun struct {
	Met     bool   `json:"met"`
	Summary string `json:"summary"`
	At      string `json:"at"`
}

type RoutineRun struct {
	RoutineID    string `json:"routineId"`
	RunID        string `json:"runId"`
	ScheduledFor string `json:"scheduledFor"`
	State        string `json:"state"` // started | skipped | done | failed
	TaskID       string `json:"taskId,omitempty"`
	At           string `json:"at,omitempty"`
	LateMin      int    `json:"lateMin,omitempty"` // D245: started this late (>= 15 min)
	RetryAt      string `json:"retryAt,omitempty"` // D245: a failed run tried again then
}

// FromRoutine marks a routine's run task.
type FromRoutine struct {
	RoutineID string `json:"routineId"`
	Name      string `json:"name"`
}

// WaiterAction, RoutineAction and UntilAction are the work-over-time
// buttons (D112-D114), each answered with action_result.
type WaiterAction struct {
	T        string `json:"t"` // "waiter_action"
	WaiterID string `json:"waiterId"`
	Action   string `json:"action"` // look | cancel
	ClientID string `json:"clientId,omitempty"`
}

type RoutineAction struct {
	T         string `json:"t"` // "routine_action"
	RoutineID string `json:"routineId"`
	Action    string `json:"action"` // pause | resume | end
	ClientID  string `json:"clientId,omitempty"`
}

type UntilAction struct {
	T        string `json:"t"` // "until_action"
	TaskID   string `json:"taskId"`
	Action   string `json:"action"` // stop
	ClientID string `json:"clientId,omitempty"`
}

// MemoryNoted is the partner saving something durable to the user's
// long-term memory. It shows as one quiet line: "记下了「<title>」".
type MemoryNoted struct {
	Title    string `json:"title"`
	MemoryID string `json:"memoryId,omitempty"`
	ReplyTo  int64  `json:"replyTo,omitempty"`
	// D329: Replaced is the partner's own earlier memory this one took the
	// place of; Waiting the outbox key while Mem was down.
	Replaced *NotedReplaced `json:"replaced,omitempty"`
	Waiting  string         `json:"waiting,omitempty"`
}

// NotedReplaced is the memory a save superseded (D329).
type NotedReplaced struct {
	ID    string `json:"id,omitempty"`
	Title string `json:"title"`
}

// SettingSaid (D815, 说一声就改) is the quiet line under the partner's reply
// after a setting said in the chat: Did is "set" (changed, with Undo),
// "undone" (that Undo; Of is the line's seq), "device" (each device's own:
// the line changes this one to To) or "where" (not by talk: the line opens
// it in Settings). ID is Find a setting's id.
type SettingSaid struct {
	ID      string `json:"id"`
	Did     string `json:"did"`
	ReplyTo int64  `json:"replyTo,omitempty"`
	To      string `json:"to,omitempty"`
	Of      int64  `json:"of,omitempty"`
	// D1073 (#782): did "removed": the rules dropped, each in its own words (restore stays on the home).
	Rules []string `json:"rules,omitempty"`
}

// DeploysAsk (D1227): the repository it asks about; Go says it doesn't.
type DeploysAsk struct {
	Repo string `json:"repo"`
}

// FinishAsk (D1227): the owners or repositories it holds for.
type FinishAsk struct {
	Orgs []string `json:"orgs"`
}

// SettingAsk names the setting a floor card changes (D815).
type SettingAsk struct {
	ID string `json:"id"`
}

// SettingUndo is 撤销 / Undo on a fresh setting line (D815), by its seq.
type SettingUndo struct {
	T   string `json:"t"` // "setting_undo"
	Seq int64  `json:"seq"`
}

// MemoryUndo is 撤销 / Undo on a fresh Noted line (D329), by its seq.
type MemoryUndo struct {
	T   string `json:"t"` // "memory_undo"
	Seq int64  `json:"seq"`
}

// MemoryRecalled is the one memory a reply leaned on (D304): a quiet source
// line under the message AboutSeq. By: "said" (the person told the partner),
// "tool" (another AI tool saved it; From is its name), "you" (they saved it).
type MemoryRecalled struct {
	MemoryID string `json:"memoryId"`
	Title    string `json:"title"`
	By       string `json:"by"`
	From     string `json:"from,omitempty"`
	Date     string `json:"date,omitempty"`
	// D708: the memory's unit type, so the card's 改 keeps the same group.
	Kind     string `json:"kind,omitempty"`
	AboutSeq int64  `json:"aboutSeq"`
	ReplyTo  int64  `json:"replyTo,omitempty"`
	// Thread (D433): a past conversation with another AI tool (From), not a memory.
	Thread bool `json:"thread,omitempty"`
	// Lines (D799): a thread's lines the answer leaned on, as Mem returned them to that
	// turn's search (at most two, secrets out), so the card shows which part it was.
	Lines []RecallThreadLine `json:"lines,omitempty"`
}

// RecallThreadLine is one line of a past conversation (D799): Who is "user" (the
// person) or "assistant" (the tool the conversation was with).
type RecallThreadLine struct {
	Who  string `json:"who"`
	Text string `json:"text"`
}

// MemoryListed is the one quiet line under an answer to "what do you remember about me?"
// (D689): the whole list in Settings › 记忆 / Memory, where each one can be fixed or
// forgotten. AboutSeq is the ai_msg or ack it stands under.
type MemoryListed struct {
	AboutSeq int64 `json:"aboutSeq"`
	ReplyTo  int64 `json:"replyTo,omitempty"`
}

// RecallFixed is a corrected 想起了 line (D708): the card reads the corrected
// words, and 忘掉 / Forget names the memory that now holds them (a fix supersedes
// the old id, whoever wrote it; D652). D710: Past is the corrected memory's
// past, when Nowledge Mem answered it.
type RecallFixed struct {
	Seq      int64        `json:"seq"`
	Title    string       `json:"title"`
	MemoryID string       `json:"memoryId,omitempty"`
	Past     *MemItemPast `json:"past,omitempty"`
}

// Waiter states.
const (
	WaiterArmed     = "armed"
	WaiterFired     = "fired"
	WaiterCancelled = "cancelled"
	WaiterExpired   = "expired"
)

// EndedUnmet is a task-less wait that ended without its condition: it
// can't come true, or it ran out of time (D145).
func (w *Waiter) EndedUnmet() bool {
	return w.TaskID == "" && w.RoutineID == "" && (w.State == WaiterExpired || (w.State == WaiterCancelled && w.Unmet != ""))
}

type Report struct {
	TaskID    string        `json:"taskId"`
	State     string        `json:"state"` // progress | needs_input | blocked | done | failed
	Summary   string        `json:"summary"`
	Questions []Question    `json:"questions"`
	Evidence  []EvidenceRef `json:"evidence"`
	// Branch is set by Ducter when the report is logged: what the task's
	// branch holds that its base doesn't. Nil when unknown.
	Branch *BranchChanges `json:"branch,omitempty"`
	// Folder is set by Ducter on a done or failed report of a non-git
	// folder task (D142).
	Folder *FolderSummary `json:"folder,omitempty"`
	// Media (D206): what the task chose to show the user.
	Media []MediaRef `json:"media,omitempty"`
	// Look (D437): set by Ducter: another AI read this result once before
	// it went out; Left is what is still so (said on the card).
	Look *FreshLook `json:"look,omitempty"`
	// Doc (D439): set by Ducter: the document it shows was checked page by
	// page; Left is what is still so (said under the result).
	Doc *DocCheck `json:"doc,omitempty"`
}

// DocCheck (D439) is what Ducter's page check found in a document to send:
// Left is what is still so after the task's fix, in the person's language.
type DocCheck struct {
	Pages int      `json:"pages,omitempty"`
	Left  []string `json:"left"`
}

// FreshLook (D437) is what another AI found when it looked a result
// over: Found the first time, Left after the task's fix.
type FreshLook struct {
	By    string   `json:"by"`
	Model string   `json:"model,omitempty"`
	Found []string `json:"found"`
	Left  []string `json:"left"`
}

// DecisionLook (D437) is what another AI still found in what a Go sends.
// DecisionUntrusted (D780): where the task's content came from (web,
// account, forwarded, shared, chat, agent) and the step Ducter takes on Go.
type DecisionUntrusted struct {
	From []string `json:"from"`
	Step string   `json:"step,omitempty"`
}

type DecisionLook struct {
	By   string   `json:"by"`
	Left []string `json:"left"`
}

// BranchChanges is a task branch against its base: commits only it has,
// and work not yet committed.
// OwnedNews (D483) is news about a PR a task owns, as Ducter's watch told
// it, and what was told up to then. Facts (D677) are the same news as facts
// the clients word; an older log has none.
type OwnedNews struct {
	TaskID string      `json:"taskId"`
	PR     string      `json:"pr"`
	News   []string    `json:"news"`
	Seen   OwnedSeen   `json:"seen"`
	Facts  []OwnedFact `json:"facts,omitempty"`
}

// OwnedSeen is where Ducter's watch left a PR: its state and standing.
type OwnedSeen struct {
	Since    string         `json:"since"`
	Head     string         `json:"head,omitempty"`
	State    string         `json:"state,omitempty"` // open | closed | merged | not_ours
	Standing *OwnedStanding `json:"standing,omitempty"`
	LetGo    *PRLetGo       `json:"letGo,omitempty"`
}

// OwnedFact (D677) is one piece of news told: its kind (comment, review,
// changes, ci, ci_failed, push, merged, closed, other), who wrote it, CI's
// counts.
type OwnedFact struct {
	Kind   string `json:"kind"`
	By     string `json:"by,omitempty"`
	Passed *int   `json:"passed,omitempty"`
	Total  *int   `json:"total,omitempty"`
}

type BranchChanges struct {
	Commits     int  `json:"commits"`
	Uncommitted bool `json:"uncommitted"`
	// D128: the diff since the branch left its base (nil: not counted).
	Files *int `json:"files,omitempty"`
	Adds  *int `json:"adds,omitempty"`
	Dels  *int `json:"dels,omitempty"`
}

// HasBranchChanges is false only when Ducter checked and the branch holds
// nothing its base doesn't. Unknown counts as changes.
func HasBranchChanges(r *Report) bool {
	return r == nil || r.Branch == nil || r.Branch.Commits > 0 || r.Branch.Uncommitted
}

type Checkpoint struct {
	TaskID string `json:"taskId"`
	Text   string `json:"text"`
	GitRef string `json:"gitRef,omitempty"`
}

// LogEvent is one event of the Log. Body stays raw until a typed accessor
// decodes it, so unknown kinds pass through untouched.
type LogEvent struct {
	Seq        int64           `json:"seq"`
	TS         string          `json:"ts"`
	Persona    string          `json:"persona"`
	Stream     string          `json:"stream"` // "channel" | "task:<id>"
	Origin     Origin          `json:"origin"`
	Kind       string          `json:"kind"`
	Body       json.RawMessage `json:"body"`
	Supersedes int64           `json:"supersedes,omitempty"`
	// typed is a task_event's body decoded once (D284: a task's transcript
	// is made again as older pages land; decoding each event every time
	// was a fifth of it). Read-only once kept.
	typed any
}

// KeepTyped keeps a task_event's decoded body with the event, for Typed.
func (e *LogEvent) KeepTyped(v any) {
	if e.Kind == KindTaskEvent {
		e.typed = v
	}
}

// Decode decodes the event's body into v.
func (e LogEvent) Decode(v any) error {
	if err := json.Unmarshal(e.Body, v); err != nil {
		return fmt.Errorf("event %d (%s): %w", e.Seq, e.Kind, err)
	}
	return nil
}

// Typed returns the body decoded into its Go type, by kind, or nil for an
// unknown kind.
func (e LogEvent) Typed() (any, error) {
	if e.typed != nil {
		return e.typed, nil
	}
	var v any
	switch e.Kind {
	case KindUserMsg:
		v = &UserMsg{}
	case KindAIMsg:
		v = &AIMsg{}
	case KindAck:
		v = &Ack{}
	case KindJobStatus:
		v = &JobStatus{}
	case KindLivingMsg:
		v = &LivingMsg{}
	case KindSubjectCard:
		v = &SubjectCardBody{}
	case KindDecision:
		v = &Decision{}
	case KindDecisionResolved:
		v = &DecisionResolved{}
	case KindDecisionLater:
		v = &DecisionLater{}
	case KindDecisionBack:
		v = &DecisionBack{}
	case KindDecisionSeen:
		v = &DecisionSeen{}
	case KindKeyCopy:
		v = &KeyCopy{}
	case KindMoveIn:
		v = &MoveIn{}
	case KindPassedOn:
		v = &PassedOn{}
	case KindReadReceipt:
		v = &ReadReceipt{}
	case KindTaskOpen:
		v = &TaskOpen{}
	case KindTaskState:
		v = &TaskState{}
	case KindTaskEvent:
		v = &TaskEvent{}
	case KindReport:
		v = &Report{}
	case KindCheckpoint:
		v = &Checkpoint{}
	case KindOwnedNews:
		v = &OwnedNews{}
	case KindMemoryNoted:
		v = &MemoryNoted{}
	case KindMemoryRecalled:
		v = &MemoryRecalled{}
	case KindMemoryListed:
		v = &MemoryListed{}
	case KindSettingSaid:
		v = &SettingSaid{}
	case KindWaiter:
		v = &Waiter{}
	case KindBridgeMsg:
		v = &BridgeMsg{}
	case KindBridgeRead:
		v = &BridgeRead{}
	case KindBodySelected:
		v = &BodySelected{}
	case KindFinds:
		v = &Finds{}
	case KindFindState:
		v = &FindState{}
	case KindPhoneCall:
		v = &CallBody{}
	case KindConnectionCall:
		v = &ConnectionCall{}
	case KindTodoSet:
		v = &TodoSet{}
	case KindAsks:
		v = &Asks{}
	case KindPieces:
		v = &ListEvent{Said: ListSaidOf(e.Kind, e.Body)}
		return v, nil
	default:
		return nil, nil
	}
	if err := e.Decode(v); err != nil {
		return nil, err
	}
	return v, nil
}

// BridgeMsg is a Nowledge Bridge message in or out (Bridge on, D557). Direction "in" text is
// untrusted: it comes from another agent, not the user. Not rendered yet (design/bridge.md).
type BridgeMsg struct {
	Direction  string `json:"direction"`
	MessageID  string `json:"messageId"`
	From       string `json:"from,omitempty"`
	To         string `json:"to,omitempty"`
	Text       string `json:"text"`
	InReplyTo  string `json:"inReplyTo,omitempty"`
	SentAt     string `json:"sentAt,omitempty"`
	TaskID     string `json:"taskId,omitempty"`
	DecisionID string `json:"decisionId,omitempty"`
	Agent      string `json:"agent,omitempty"`
	Host       string `json:"host,omitempty"` // the tool it runs in ("Claude Code"), when it has no name of its own
	Mine       bool   `json:"mine,omitempty"`
	State      string `json:"state,omitempty"` // out: pending|held|sending|sent|failed|unknown|unconfirmed|followed; in: early|set_aside|muted; empty = sent / to read
	OpID       string `json:"opId,omitempty"`
	Contact    string `json:"contact,omitempty"`
	Operation  string `json:"operation,omitempty"`
	// D418: one of the person's own agents named by its own words ("我是 Wey 的
	// Mem 协作 Codex"): Agent is its tool, Role the rest (你的 Codex（Mem 协作）).
	SelfNamed bool   `json:"selfNamed,omitempty"`
	Role      string `json:"role,omitempty"`
	// D418: the first message any agent sent this persona (the one-time note).
	First bool `json:"first,omitempty"`
	// D418: an own agent's contact test answered by code (in: State "ping";
	// out: Ack), folded into one quiet line.
	Ack bool `json:"ack,omitempty"`
	// D444, in: what it hands over from Nowledge Mem, read once when it came.
	Refs []BridgeRef `json:"refs,omitempty"`
	// D448, out: By "task" = the task TaskID wrote it and Ducter carried it (Head:
	// the line naming the task that went before Text); in: State "task" = an
	// answer to it, delivered into that task.
	By   string `json:"by,omitempty"`
	Head string `json:"head,omitempty"`
	// D1265, out: State "failed" that never went: old | replaced | back (taken back while it waited).
	Dropped string `json:"dropped,omitempty"`
	// research/244 §5.2: work handed to a helper on this home by Ducter's own
	// task or partner: written here, never conversation.
	Local bool `json:"local,omitempty"`
}

// BridgeReceipt is what Nowledge Mem last said about who opened a message Ducter sent on the
// person's behalf (D619). Present only when Mem says a receipt is available: a missing one
// is unknown, never unread, and a missing count is never zero.
type BridgeReceipt struct {
	State string `json:"state"` // read | partly | unread
	Count *int   `json:"count,omitempty"`
	Total *int   `json:"total,omitempty"`
}

// BridgeRead is one message's latest receipt, read on the inbox check Ducter already runs
// (D619). Clients keep the latest by OpID and MessageID and show it quietly beside the time.
type BridgeRead struct {
	OpID      string        `json:"opId"`
	MessageID string        `json:"messageId,omitempty"`
	Receipt   BridgeReceipt `json:"receipt"`
}

// BridgeRef is one thing a message handed over from Nowledge Mem (D444):
// Mem's title for it, its kind (memory, artifact, thread, plan, other), and
// Read false when Mem didn't open it. Its words are for the partner only.
type BridgeRef struct {
	URI   string `json:"uri,omitempty"`
	Title string `json:"title"`
	Kind  string `json:"kind"`
	Read  *bool  `json:"read,omitempty"`
}

// NewEvent builds an event with body encoded from v (for the mock server
// and tests).
func NewEvent(seq int64, ts, persona, stream string, origin Origin, kind string, body any) LogEvent {
	raw, _ := json.Marshal(body)
	return LogEvent{Seq: seq, TS: ts, Persona: persona, Stream: stream, Origin: origin, Kind: kind, Body: raw}
}

// ---------- On hand snapshot ----------

// TaskRole is said after a task's name: As is review or test (Of: the task whose work it is; N from the
// second on), or round (one round of an Auto, which the name is then; At: when it began).
type TaskRole struct {
	As string `json:"as"`
	Of string `json:"of,omitempty"`
	N  int    `json:"n,omitempty"`
	At string `json:"at,omitempty"`
	// Read: only read from the titles; no proof of what it is.
	Read bool `json:"read,omitempty"`
}

type TaskCard struct {
	TaskID  string `json:"taskId"`
	Persona string `json:"persona"`
	Title   string `json:"title"`
	// D1226: what lists call it (the person's own, its work's, its Auto's, or the one written for
	// it), and what it is to that work.
	Name string    `json:"name,omitempty"`
	Role *TaskRole `json:"role,omitempty"`
	// Thing (D1259) is the thing it belongs to, by record; OnHand.Things
	// has those with something to show.
	Thing string `json:"thing,omitempty"`
	// Was (D1259): the names it had before, the last one first; Find
	// answers to them.
	Was     []string `json:"was,omitempty"`
	Project string   `json:"project"`
	// D654 (private research, 2026-11-27 §3.2): the project's identity and name, derived once in core. The
	// Mac reads these; it never derives a project from a folder name again.
	ProjectKey   string `json:"projectKey,omitempty"`
	ProjectName  string `json:"projectName,omitempty"`
	ProjectGroup string `json:"projectGroup,omitempty"` // computer | none
	WorkKind     string `json:"workKind,omitempty"`
	Place        Place  `json:"place"`
	// D1266: Placing: its folder is still being read from the person's words;
	// PlaceBy "words": it was taken from them, not picked.
	Placing     bool      `json:"placing,omitempty"`
	PlaceBy     string    `json:"placeBy,omitempty"`
	PlaceGone   string    `json:"placeGone,omitempty"` // the folder it was for isn't there any more: its name
	Harness     string    `json:"harness"`
	HarnessName string    `json:"harnessName,omitempty"` // issue #343: an ACP agent plugin's own name
	Model       string    `json:"model,omitempty"`
	Effort      string    `json:"effort,omitempty"` // D202: picked by the user, else the model's own
	BodyReason  string    `json:"bodyReason,omitempty"`
	Body        *TaskBody `json:"body,omitempty"` // who does it now and why (D89)
	// Acp (issue #343): an ACP plugin agent's observed capabilities as negotiated, for the
	// task card's degraded line. Nil on every other agent.
	Acp               *AcpCapabilities `json:"acp,omitempty"`
	Attention         Attention        `json:"attention"`
	Residency         Residency        `json:"residency"`
	Reason            string           `json:"reason,omitempty"`
	LastReport        *Report          `json:"lastReport,omitempty"`
	PendingDecisionID string           `json:"pendingDecisionId,omitempty"`
	// PendingDecision is the open decision, for On hand.
	PendingDecision *PendingDecision `json:"pendingDecision,omitempty"`
	OpenedAt        string           `json:"openedAt"`
	UpdatedAt       string           `json:"updatedAt"`
	Until           *Until           `json:"until,omitempty"`       // D113
	FromRoutine     *FromRoutine     `json:"fromRoutine,omitempty"` // D114
	OpenedBy        string           `json:"openedBy,omitempty"`    // D128: "you" = the user opened it
	Changes         *DiffStat        `json:"changes,omitempty"`     // D128: repo tasks, once counted
	Folder          *FolderSummary   `json:"folder,omitempty"`      // D142: non-git folder tasks
	Browsing        *Browsing        `json:"browsing,omitempty"`    // D190: holds Ducter's browser there
	// D216: its latest step or words (a task_event, long fields cut), and a
	// merge or a draft PR the user made from Ducter.
	Latest     *LogEvent    `json:"latest,omitempty"`
	Integrated *Integrated  `json:"integrated,omitempty"`
	Phoning    *Browsing    `json:"phoning,omitempty"`   // D217: is using Ducter's phone there
	Computing  *Computing   `json:"computing,omitempty"` // D235: is using the person's apps there
	Handset    *HandsetCard `json:"handset,omitempty"`   // D238: is using the person's own phone (device id, app id); D331: paused, or a Go waiting
	// D285: the person's marks (their name is already Title; Original keeps
	// the task's own), and the task it was seeded from.
	Mark     *PastMark `json:"mark,omitempty"`
	Original string    `json:"original,omitempty"`
	From     *PastFrom `json:"from,omitempty"`
	// Going (D1099): the person is still in it, whatever its last round said. Read it only of a
	// finished task (views' stillGoing).
	Going bool `json:"going,omitempty"`
	// Terminal (D1161): the person has its session open in their own terminal.
	Terminal *TaskTerminal `json:"terminal,omitempty"`
	// Aside (D1099): finished long ago and sent only because it is pinned, or in a pinned group: for
	// that row and its desk in Focus. The board and the counts leave it out.
	Aside bool `json:"aside,omitempty"`
	// Held (D325) is what the person held for after this turn, in order.
	Held []HeldMsg `json:"held,omitempty"`
	// Source (D341): the outside to-do it is bound to, how it stands there
	// and what Ducter wrote there.
	Source *TaskSource `json:"source,omitempty"`
	// Cant (D395): it couldn't start where it was to work: why, and what
	// fixes it. Absent once it starts.
	Cant *CantStart `json:"cant,omitempty"`
	// Mending (D473, D471): Ducter is mending it right now; On hand stands
	// it at work, never as a failure.
	Mending *Mending `json:"mending,omitempty"`
	// TurnAt (D498, D210): while it works, when this turn began, so a card
	// says how long this turn has run, never since the task was opened.
	TurnAt string `json:"turnAt,omitempty"`
	// WaitsFor (D645, private research, 2026-11-27 §3.7, B4): the question it waits on
	// when the person owes it an answer.
	WaitsFor string `json:"waitsFor,omitempty"`
	// GitHubBlind (D645, private research, 2026-11-27 §3.7, B1): no computer could read
	// GitHub for it (no gh, signed out), since when, and where it should read.
	GitHubBlind *GitHubBlind `json:"githubBlind,omitempty"`
	// Rounds (D498, D427): a task in rounds Ducter keeps; On hand stands it
	// under 一直在跑 / Ongoing and says its rhythm.
	Rounds *TaskRounds `json:"rounds,omitempty"`
	// PRs (D508): the pull requests it made or took over, where each
	// stands; a finished task whose PR is open is not done.
	PRs []TaskPR `json:"prs,omitempty"`
	// Helper (D507, D494): the helper whose work this is, so a row standing
	// anywhere but under its helper still says whose it is.
	Helper *TaskHelper `json:"helper,omitempty"`
	// Keep (D511): the Keep this task is a round or an item of.
	Keep *TaskKeep `json:"keep,omitempty"`
	// D609: the latest hand-off it gave to a helper (one line under its last report).
	Handoff *HandoffLine `json:"handoff,omitempty"`
	// Background (D521): the work its agent runs beside its turn, every one
	// still running and the newest finished, folded from its Log by core.
	Background *TaskBackground `json:"background,omitempty"`
	// Truth (D661, private research, 2026-11-27 §3.3): the one state core derived
	// for it, from facts. Every surface reads it, never a state of its own.
	Truth *TaskTruth `json:"truth,omitempty"`
	// Gist (D661 §3.3 rule 4): the person-language line of its latest
	// report. Absent: the raw report is shown muted behind 它说 / It said.
	Gist *TaskGist `json:"gist,omitempty"`
	// HeldUnder (D661 §3.3 rule 5): its outside thing is shown under
	// another holder's row; the board leaves this row out.
	HeldUnder *HeldUnder `json:"heldUnder,omitempty"`
	// List: it has a list (pieces.ts): how far it is. Its things come in a task_list frame.
	List *TaskListLine `json:"list,omitempty"`
	// Holders (D661 §3.3 rule 5): the other holders of the outside thing
	// this row holds (作者… / 复审…), each its own element.
	Holders []TruthAttr `json:"holders,omitempty"`
}

// TruthState is the six words of the board's one state (D661,
// (private research, 2026-11-27 §3.3): working, needs_you, waiting, stopped, done, failed.
// Ended is not a board word: a task the person put down or one a successor
// replaced has ended, and core leaves it out of all six lists (issue #293).
type TruthState string

const (
	TruthWorking  TruthState = "working"
	TruthNeedsYou TruthState = "needs_you"
	TruthWaiting  TruthState = "waiting"
	TruthStopped  TruthState = "stopped"
	TruthDone     TruthState = "done"
	TruthFailed   TruthState = "failed"
	TruthEnded    TruthState = "ended"
)

// TruthWait is the named thing a waiting task waits on; Blind means no
// computer could read it and Fix is the way on.
type TruthWait struct {
	Name  string `json:"name"`
	Back  string `json:"back,omitempty"`
	Blind bool   `json:"blind,omitempty"`
	Fix   string `json:"fix,omitempty"`
	// What (D1259) is only the thing, with no "waiting for"; Whole: Name is
	// how it stands, said as it is.
	What  string `json:"what,omitempty"`
	Whole bool   `json:"whole,omitempty"`
	// Key (D1280) is the first thing it waits for, as two tasks can share it; Yours, with key "person", the step
	// that is theirs.
	Key   string `json:"key,omitempty"`
	Yours string `json:"yours,omitempty"`
	// Besides: its own wait is about something else than Key, and not only its own pull request.
	Besides bool `json:"besides,omitempty"`
}

// WaitCause (D1280) is one thing three or more tasks wait for, from the home's records alone.
type WaitCause struct {
	Key   string   `json:"key"`
	Kind  string   `json:"kind"` // pr | limit | device | check
	What  string   `json:"what"`
	Tasks []string `json:"tasks"`
	Mend  string   `json:"mend,omitempty"` // on | checks | none
}

// TasksOpened (D1280) tells the home that Tasks was opened, and on which face: nothing else.
type TasksOpened struct {
	T    string `json:"t"`
	Face string `json:"face"`
}

// TaskTruth is one task's derived state (D661).
type TaskTruth struct {
	State TruthState `json:"state"`
	// Needs (D661 turn 2): question | stopped | blind | ready | keep | routine.
	Needs    string `json:"needs,omitempty"`
	WaitsFor string `json:"waitsFor,omitempty"`
	// Unsaid (D1260): WaitsFor only says that it did not say.
	Unsaid bool       `json:"unsaid,omitempty"`
	Wait   *TruthWait `json:"wait,omitempty"`
	// Left (D1164), with stopped: the person left it stopped. A rest they chose, counted neither as
	// waiting nor as needing them.
	Left bool `json:"left,omitempty"`
	// Held (D1229): the person's Stop stands on it, and what that holds.
	Held  *TruthHeld `json:"held,omitempty"`
	Since string     `json:"since,omitempty"`
}

// TruthHeld (D1229) is what the person's Stop holds of a resting task; all empty: nothing waits.
type TruthHeld struct {
	Name  string `json:"name,omitempty"`
	Kind  string `json:"kind,omitempty"` // look | time | rounds
	At    string `json:"at,omitempty"`
	Until string `json:"until,omitempty"`
	Away  string `json:"away,omitempty"` // its computer, away: it may still run there
	// Stop is which Stop it is: Continue says it back, so a second press finds it over.
	Stop int64 `json:"stop,omitempty"`
	// Came is how many things came in meanwhile and wait with it, never the person's own words.
	Came  int        `json:"came,omitempty"`
	Round *HeldRound `json:"round,omitempty"`
}

// Rounds is the Auto whose next round runs all the same, for the way to pause it; nil when none does.
func (h *TruthHeld) Rounds() *HeldRound {
	if h == nil || h.Round == nil || h.Round.Goal {
		return nil
	}
	return h.Round
}

// HeldRound is the Auto whose round a stopped task works: with a goal no round starts until they go on;
// else the next one runs all the same, at Next.
type HeldRound struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Goal bool   `json:"goal,omitempty"`
	Next string `json:"next,omitempty"`
}

// TruthAttr is another holder of the same outside thing, shown as an
// attribute on the holder's row.
type TruthAttr struct {
	Role    string `json:"role"` // author | review | handoff
	TaskID  string `json:"taskId,omitempty"`
	Keep    string `json:"keep,omitempty"`
	To      string `json:"to,omitempty"`
	Harness string `json:"harness,omitempty"`
	Device  string `json:"device,omitempty"`
}

// TaskGist is the one cheap-model line of a report (D661 §3.3 rule 4).
type TaskGist struct {
	Text      string `json:"text"`
	At        string `json:"at"`
	ReportSeq int64  `json:"reportSeq"`
	// Waits (D1259) is what the report says the work now waits for.
	Waits string `json:"waits,omitempty"`
	// Act is what the person can do, when it waits for them; Doing is what a
	// progress report says is being done now (D1259).
	Act   string `json:"act,omitempty"`
	Doing string `json:"doing,omitempty"`
}

// HeldUnder says which row shows a task's outside thing (D661 §3.3 rule 5).
type HeldUnder struct {
	Ref    string `json:"ref"`
	TaskID string `json:"taskId"`
}

// TruthItem is one row of OnHandTruth: a task, a Keep's paused routine, a
// partner's ask, a call or a task-less wait.
type TruthItem struct {
	TaskTruth
	TaskID       string      `json:"taskId,omitempty"`
	KeepID       string      `json:"keepId,omitempty"`
	RoutineID    string      `json:"routineId,omitempty"`
	DecisionID   string      `json:"decisionId,omitempty"`
	AskID        string      `json:"askId,omitempty"`
	CallID       string      `json:"callId,omitempty"`
	WaiterID     string      `json:"waiterId,omitempty"`
	Persona      string      `json:"persona,omitempty"`
	ProjectKey   string      `json:"projectKey,omitempty"`
	ProjectGroup string      `json:"projectGroup,omitempty"`
	Line         string      `json:"line,omitempty"`
	Attrs        []TruthAttr `json:"attrs,omitempty"`
	DoneToday    bool        `json:"doneToday,omitempty"`
}

// OnHandTruth is the board's one computed state (D661, private research, 2026-11-27 §3.3).
type OnHandTruth struct {
	NeedsYou []TruthItem `json:"needsYou"`
	Working  []TruthItem `json:"working"`
	Waiting  []TruthItem `json:"waiting"`
	Stopped  []TruthItem `json:"stopped"`
	Done     []TruthItem `json:"done"`
	Failed   []TruthItem `json:"failed"`
	Causes   []WaitCause `json:"causes,omitempty"`
	AsOf     int64       `json:"asOf"`
	At       string      `json:"at"`
}

// GitHubBlind (D645, private research, 2026-11-27 §3.7, B1) is a task whose GitHub
// reads no computer could run: since when, and the computer that can't and
// the home it could be read on.
type GitHubBlind struct {
	Since  string `json:"since"`
	Device string `json:"device,omitempty"`
	Home   string `json:"home,omitempty"`
}

// Mending is a repair under way: its class, what it does and where.
type Mending struct {
	Cls  string `json:"cls"`
	How  string `json:"how,omitempty"`
	Name string `json:"name,omitempty"`
}

// CantStart (D395) is why a task couldn't start where it was to work (Why:
// no_repo, no_folder, clone_failed), on which computer, what (the repository's
// or folder's name), and the fixes core found: another computer's copy
// (Elsewhere) and whether it can be cloned where it was (CloneHere).
type CantStart struct {
	Why       string         `json:"why"`
	Computer  string         `json:"computer"`
	What      string         `json:"what"`
	Path      string         `json:"path,omitempty"`
	Elsewhere *CantElsewhere `json:"elsewhere,omitempty"`
	CloneHere bool           `json:"cloneHere,omitempty"`
	// D415: busy: the lock git left can be cleared (清掉旧的再试).
	ClearLock bool `json:"clearLock,omitempty"`
	// D415: agent: the agent's own words for why, one line.
	Detail string `json:"detail,omitempty"`
	// D472: that computer's device id ("local" the home's), the task's agent,
	// whether a folder already on that computer can be chosen there
	// (选 X 上的文件夹), and for "other" what the start said (看看为什么).
	Device   string `json:"device,omitempty"`
	Harness  string `json:"harness,omitempty"`
	PickHere bool   `json:"pickHere,omitempty"`
	More     string `json:"more,omitempty"`
	// #363: it had run and couldn't carry on (没能接着做); 再试一次 resumes it.
	Resume bool `json:"resume,omitempty"`
	// D1127: clone_failed: the download of its code broke off (that
	// computer's connection to the Git host).
	Download bool `json:"download,omitempty"`
}

// CantElsewhere is another computer that has the task's repository.
type CantElsewhere struct {
	Device string `json:"device"`
	Name   string `json:"name"`
}

// HeldMsg is one message the person held for after this turn (D325): ID is
// the client id it was sent with.
type HeldMsg struct {
	ID    string     `json:"id"`
	Text  string     `json:"text"`
	At    string     `json:"at"`
	Media []MediaRef `json:"media,omitempty"`
}

// TaskHeld (D325) changes one held message (op "edit" with Text), takes it
// back ("drop"), or says it now ("now": steered in while it works, else the
// next turn). The card's next on_hand answers it.
type TaskHeld struct {
	T      string `json:"t"` // "task_held"
	TaskID string `json:"taskId"`
	ID     string `json:"id"`
	Op     string `json:"op"`
	Text   string `json:"text,omitempty"`
}

// NoSteer lists the agents that can't take words in the middle of a turn
// (D325; packages/protocol/src/harnesses.ts `steer`). By OAR 0.95.1 Claude
// Code, Codex, pi and DeepSeek Harness all can, so it is empty today.
var NoSteer = map[string]bool{}

// HarnessSteers says whether an agent takes a steer; one that can't has
// what is sent while it works held for after its turn instead.
func HarnessSteers(h string) bool { return !NoSteer[h] }

// CompactReaches is the agents a person's /compact reaches (D677; the
// protocol's COMPACTS, held to harness-facts): the task's context ring offers
// 压缩 / Compact on these, and 快满了 / Almost full with a new task that carries
// on elsewhere.
var CompactReaches = map[string]bool{"claude-code": true, "codex": true, "pi": true, "deepseek-harness": true, "kimi": true, "opencode": true, "grok": true}

// Integrated is what the user did with a task's branch from Ducter (D216):
// Act "merge" (Ref: the commit) or "open_pr" (Ref: the PR's address).
type Integrated struct {
	Act string `json:"act"`
	Ref string `json:"ref,omitempty"`
	At  string `json:"at"`
}

// Browsing says a task holds Ducter's own browser on a computer ("local" or
// a device id), so its tab can be watched (D190).
type Browsing struct {
	Device string `json:"device"`
}

// PendingDecision is Bodies["decision"] & { askedAt }.
type PendingDecision struct {
	Decision
	AskedAt string `json:"askedAt"`
}

type Counts struct {
	NeedsYou  int `json:"needs_you"`
	Working   int `json:"working"`
	Waiting   int `json:"waiting"`
	DoneToday int `json:"done_today"`
}

type OnHand struct {
	Tasks  []TaskCard `json:"tasks"`
	Counts Counts     `json:"counts"`
	// Waiters are the armed waiters; task-less ones render as compact
	// rows.
	Waiters []Waiter `json:"waiters"`
	// Routines (D114), proposed ones included (their proposal card).
	Routines []Routine `json:"routines,omitempty"`
	// Missed (D145) are the task-less waits that ended unmet today: the
	// finished area keeps them, with Keep waiting.
	Missed []Waiter `json:"missed,omitempty"`
	// Projects (D186) the user added by hand, shown before any task.
	Projects []ProjectView `json:"projects,omitempty"`
	// ProjectList (D654, private research, 2026-11-27 §3.2): every project lens with the person's names,
	// merges, hidden, pinned and order.
	ProjectList []ProjectLens `json:"projectList,omitempty"`
	// Calls (D193): live, waiting for Go, or ended today; newest first.
	Calls []CallBody `json:"calls,omitempty"`
	// Asks (D312): with more than one partner, every partner's own open
	// questions; a window lists the other partners' in On hand.
	Asks []PartnerAsk `json:"asks,omitempty"`
	// Groups (D360): tasks that are one piece of work, with the parts
	// still held in line.
	Groups []TaskGroup `json:"groups,omitempty"`
	// Away (D454) are the tasks the person removed from Tasks (移走):
	// a window that also builds its board from the stream leaves them out.
	Away []string `json:"away,omitempty"`
	// OpenAsks (D481) are every question still open at the home, as of
	// Log seq AsOf: the one source of truth for "open" on every window.
	OpenAsks *OpenAsks `json:"openAsks,omitempty"`
	// Helpers (D507, D494) are the person's helpers that are on, each with
	// the work it keeps: the home's one model of a helper's state.
	Helpers []HelperWork `json:"helpers,omitempty"`
	// Keeps (D511): Auto, each Keep on or paused its own
	// sheet. Present: it takes the place of Helpers and the cards' Rounds.
	Keeps []KeepSheet `json:"keeps,omitempty"`
	// Sidebar (D966) is the person's sidebar of Tasks: pins, drag orders,
	// folds and to-dos, the same on every device.
	Sidebar *SidebarView `json:"sidebar,omitempty"`
	// Truth (D661, private research, 2026-11-27 §3.3): the one computed state every
	// surface reads.
	Truth *OnHandTruth `json:"truth,omitempty"`
	// Things (D1259): the things the person asked for, over these tasks.
	// Nil: an older home, never an empty one.
	Things *Things `json:"things,omitempty"`
	// Land (D1288): where each of them stands, only while this window shows it.
	Land *LandView `json:"land,omitempty"`
	// Views (D662): the person's saved views, kept on the home.
	Views []BoardView `json:"views,omitempty"`
}

// TaskHelper (D507) names the helper a task's work came to.
type TaskHelper struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// HelperWork (D507) is a helper that is on with the work it keeps.
type HelperWork struct {
	HelperView
	Items []HelperItem `json:"items"`
}

// HelperItem (D507) is one piece of work a helper keeps: At is "work" (on
// it, or its PR waiting on CI or a review), "you" (waits for the person) or
// "ready" (finished, its PR ready to merge: D508, the person's to merge).
type HelperItem struct {
	TaskID string `json:"taskId"`
	Title  string `json:"title"`
	At     string `json:"at"`
	Yours  string `json:"yours,omitempty"`
	PR     string `json:"pr,omitempty"`
	// Said (D508): where that PR stands, the one model (store.SayPR's).
	Said *PRSaid `json:"said,omitempty"`
}

// PRSaid (D508) is a PR's phase with its facts, as pr-state.ts says it
// (store.SayPR makes it).
type PRSaid struct {
	Phase  string        `json:"phase"`
	By     []string      `json:"by,omitempty"`
	Failed []string      `json:"failed,omitempty"`
	Checks *PRChecksSaid `json:"checks,omitempty"`
	// Draft (D602): a duplicate that is still a draft (重复草稿); also a PR
	// still in draft whose phase is another one.
	Draft bool `json:"draft,omitempty"`
	// Sha is the head commit last read, short (the board's 看的是, now the
	// Keep row's).
	Sha string `json:"sha,omitempty"`
}

// PRChecksSaid is how many of a PR's checks passed, of how many, and how
// many still run.
type PRChecksSaid struct {
	Passed  int `json:"passed"`
	Total   int `json:"total"`
	Pending int `json:"pending"`
}

// OpenAsks (D481): the questions open at the home, as of AsOf.
type OpenAsks struct {
	IDs  []string `json:"ids"`
	AsOf int64    `json:"asOf"`
	// Aside (D1292) are those set aside with their task (put down, or off
	// Tasks): held here, counted and shown nowhere until that is back.
	Aside []string `json:"aside,omitempty"`
}

// AsksGet (D481) asks the home for the events of questions this window
// and On hand disagree about.
type AsksGet struct {
	T   string   `json:"t"` // "asks_get"
	IDs []string `json:"ids"`
}

// TaskGroup (D360) is several tasks that are one piece of work: one card on
// On hand; parts in one folder run one after another (the later ones held
// by the home until the one before is done).
type TaskGroup struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Order string `json:"order"` // "one_by_one" | "side_by_side"
	By    string `json:"by"`
	// Named (D1257): somebody gave it its name after it was made: the person's from then on.
	Named     bool          `json:"named,omitempty"`
	Persona   string        `json:"persona"`
	Members   []GroupMember `json:"members"`
	Stopped   *GroupStopped `json:"stopped,omitempty"`
	CreatedAt string        `json:"createdAt"`
	// Hand (D385): made by a hand-over of to-dos: its note, shape, plan and review.
	Hand *GroupHandView `json:"hand,omitempty"`
}

// Own (D1257): a group the person made or named: its heading stays while anything in it is open.
func (g *TaskGroup) Own() bool { return g.By == "you" || g.Named }

// GroupMember is a task (TaskID) or a part held in line (Key, Title).
type GroupMember struct {
	TaskID string `json:"taskId,omitempty"`
	Key    string `json:"key,omitempty"`
	Title  string `json:"title,omitempty"`
	At     string `json:"at,omitempty"`
	Device string `json:"device,omitempty"`
}

// GroupStopped: a part ended without being done; what is held after it
// waits for the person.
type GroupStopped struct {
	TaskID string `json:"taskId"`
	Why    string `json:"why"` // "failed" | "dropped"
}

// TaskGroupFrame makes, renames, reorders or takes apart a group, or moves
// a stopped line on (D360).
// OnHandAway (D454) is 移走 / Remove: a finished card's tasks, or a finished
// group, taken off On hand on every device; Back puts them back (撤销).
type OnHandAway struct {
	T       string   `json:"t"` // "onhand_away"
	TaskIDs []string `json:"taskIds,omitempty"`
	GroupID string   `json:"groupId,omitempty"`
	Back    bool     `json:"back,omitempty"`
}

type TaskGroupFrame struct {
	T       string   `json:"t"` // "task_group"
	Op      string   `json:"op"`
	GroupID string   `json:"groupId,omitempty"`
	Name    string   `json:"name,omitempty"`
	TaskIDs []string `json:"taskIds,omitempty"`
	Member  string   `json:"member,omitempty"`
	To      *int     `json:"to,omitempty"`
	Order   string   `json:"order,omitempty"`
	// Persona is whose group a make with no task is (D966).
	Persona string `json:"persona,omitempty"`
	// ClientID (D1036): the change's own id; task_group_result echoes it.
	ClientID string `json:"clientId,omitempty"`
}

// PartnerAsk (D312) is one partner's own open question, as On hand lists it.
type PartnerAsk struct {
	Persona    string `json:"persona"`
	DecisionID string `json:"decisionId"`
	Question   string `json:"question"`
	At         string `json:"at"`
}

// ---------- Client <-> main process WebSocket ----------
// Semantics (as in index.ts):
//   - hello.cursor: the server replies welcome, then replays channel events
//     with seq > cursor (cursor omitted = the last 200 channel events), then
//     on_hand, then streams live events. Task streams are never pushed in
//     bulk; clients pull them with task_history and receive live
//     task_event/task_state for every task afterwards.
//   - read.upToSeq: the user has seen the channel up to this seq. The living
//     message is frozen once read: the next update appends a new living_msg
//     instead of superseding.
//   - task_send: delivered to the task as steer when it is mid-turn and the
//     harness supports it, otherwise as the next turn ("prompted") or queued
//     behind the current turn. The server acks it with a "sent" frame.

// ---------- Client -> server frames ----------

type Hello struct {
	T       string `json:"t"` // "hello"
	Persona string `json:"persona,omitempty"`
	Cursor  *int64 `json:"cursor,omitempty"`
	Locale  string `json:"locale,omitempty"` // zh | en
	TZ      string `json:"tz,omitempty"`     // IANA zone; personal routines follow it (D114)
	// Client: "desktop" | "web" | "cli" (D128: open_task goes to the apps).
	Client string `json:"client,omitempty"`
	// Version is the app's own Ducter version: newer than the home's latest
	// release, the home reads GitHub again.
	Version string `json:"version,omitempty"`
	// Gzip (D284): this client reads a frame over 16 KB sent as one binary
	// message, its JSON gzipped (a task's history over a slow link).
	Gzip bool `json:"gzip,omitempty"`
	// Changes (D1095): after the first On hand, only what changed comes
	// (on_hand_change, OnHandBase).
	Changes bool `json:"changes,omitempty"`
}

type Send struct {
	T        string `json:"t"` // "send"
	Text     string `json:"text"`
	ClientID string `json:"clientId"`
	// Media (D206): ids from POST /api/media; Text may be empty then.
	Media []string `json:"media,omitempty"`
	// Reply (D236): the one message this answers; core fills the quote.
	Reply *ReplyWant `json:"reply,omitempty"`
	// App (D405): the words were typed in that app's own window (its id).
	App string `json:"app,omitempty"`
	// Via (D277): "imessage" when the Mac app's iMessage bridge relays it.
	Via string `json:"via,omitempty"`
	// Spoken (D876): said aloud in a hands-free talk; the partner answers to be heard.
	Spoken bool `json:"spoken,omitempty"`
	// Dictated: hold-to-talk made (some of) the words; a name may be misheard.
	Dictated bool `json:"dictated,omitempty"`
	// Corrects (D652): the memory id the person's 这条不对 tap named.
	Corrects string `json:"corrects,omitempty"`
	// Refs (D534): what the words refer to with @ or /.
	Refs []Ref `json:"refs,omitempty"`
	// Points (D704 #294): the pins pointed at in the app's own window (点选), in one turn.
	Points []AppPoint `json:"points,omitempty"`
	// Quotes (D737 #307): 引用 / Quote, parts of earlier messages with their notes.
	Quotes []QuoteWant `json:"quotes,omitempty"`
}

// ChannelStatus (D277) is how the Mac app's iMessage bridge stands: on |
// needs_permission | not_signed_in | off | error. While one says on and the
// person last wrote from iMessage, the home's push stays quiet.
type ChannelStatus struct {
	T       string `json:"t"`       // "channel_status"
	Channel string `json:"channel"` // "imessage"
	State   string `json:"state"`
	// Computer is this Mac's name (D323), so the home can tell the
	// person's other devices which Mac carries iMessage.
	Computer string `json:"computer,omitempty"`
}

// IMessageCarrier is a Mac carrying iMessage for the home (D323), on the
// channels frame: its computer name, how its bridge stands, and Here when
// it is this app's own.
type IMessageCarrier struct {
	Computer string `json:"computer"`
	State    string `json:"state"`
	Here     bool   `json:"here,omitempty"`
}

type Decide struct {
	T          string `json:"t"` // "decide"
	DecisionID string `json:"decisionId"`
	Option     string `json:"option"` // go | hold | reply
	Text       string `json:"text,omitempty"`
	// Always (D601): Go and 以后这类直接做 / Always do this.
	Always bool `json:"always,omitempty"`
	// ClientID (D715, tapnow): the tap's own id, so its outcome is matched to it.
	ClientID string `json:"clientId,omitempty"`
	// Form (D1077): a form's values, by field id (string, []string or bool); a
	// pointer, so the frame stays comparable.
	Form *map[string]any `json:"form,omitempty"`
}

// Later (D382) puts a question off to Until (RFC 3339); a nil Until brings
// it back now (现在就定 / Decide now).
type Later struct {
	T          string  `json:"t"` // "later"
	DecisionID string  `json:"decisionId"`
	Until      *string `json:"until"`
}

// TaskTerminal (D1161) is a task lent to the person's own terminal: "closing"
// (Ducter's side), "yours", or "returning" (once they close it there).
type TaskTerminal struct {
	State string `json:"state"`
	At    string `json:"at"`
	// Waits: while Ducter closes its side, what for when it isn't a moment: "turn", "background", "away", "open".
	Waits   string `json:"waits,omitempty"`
	Command string `json:"command,omitempty"`
	// Unsure: Ducter can't tell by itself that this agent closed there.
	Unsure bool `json:"unsure,omitempty"`
	Held   int  `json:"held,omitempty"`
}

// TerminalReq lends a task ("take") or takes it back ("back").
type TerminalReq struct {
	T      string `json:"t"` // "task_terminal"
	TaskID string `json:"taskId"`
	Op     string `json:"op"`
	Sure   bool   `json:"sure,omitempty"`
}

type TaskSend struct {
	T      string `json:"t"` // "task_send"
	TaskID string `json:"taskId"`
	Text   string `json:"text"`
	// ClientID makes a resend safe: the server delivers it once.
	ClientID string   `json:"clientId,omitempty"`
	Media    []string `json:"media,omitempty"` // D206
	// Mode (D268): "steer" (sent while it works, read at its next step) or
	// "queue" (after this turn); empty for the runner's own choice.
	Mode string `json:"mode,omitempty"`
	// Refs (D534): what the words refer to with @.
	Refs []Ref `json:"refs,omitempty"`
	// Points (D706 #294): the pins pointed at in the task's pages (on the Mac,
	// the workbench's Browser page), in one turn.
	Points []AppPoint `json:"points,omitempty"`
	// Quotes (D1160): the lines of its files quoted with a note each.
	Quotes []LineQuote `json:"quotes,omitempty"`
	// Piece is the thing of the task's list it is about: its maker answers.
	Piece string `json:"piece,omitempty"`
}

type TaskAction struct {
	T      string `json:"t"` // "task_action"
	TaskID string `json:"taskId"`
	Action string `json:"action"` // interrupt | drop | undrop | reopen | merge | open_pr | merge_pr (D1159) | undo | keep | start_at | clone_here (D395) | clear_lock (D415) | start_in (D472)
	// undo (D142): Path puts back only that entry; Force undoes even though
	// the folder changed after the task finished.
	Path  string `json:"path,omitempty"`
	Force bool   `json:"force,omitempty"`
	// Device (D395, start_at): the computer whose copy a task that couldn't
	// start starts on.
	Device string `json:"device,omitempty"`
	// Place (D472, start_in): the folder the person chose for a task that
	// couldn't start (D455's sheet).
	Place *Place `json:"place,omitempty"`
	// Job (D521, stop_background): the background job to stop.
	Job string `json:"job,omitempty"`
	// How (D1159) is how a merge_pr or open_pr goes on past what stopped it
	// (a refusal's way); PR is the PR a merge_pr was tapped on.
	How string `json:"how,omitempty"`
	PR  string `json:"pr,omitempty"`
	// Head and Base (D1159) are the commit and base a merge_pr's PR was seen
	// at: anything else on GitHub now is refused, never merged.
	Head string `json:"head,omitempty"`
	Base string `json:"base,omitempty"`
	// ClientID (D715, tapnow): the tap's own id; action_result echoes it.
	ClientID string `json:"clientId,omitempty"`
}

// TaskBackground (D521) is a task's background work: every job still
// running and the newest finished; Done counts every finished one.
type TaskBackground struct {
	Jobs []BgJob `json:"jobs"`
	Done int     `json:"done"`
}

// BgJob is one job its agent runs beside its turn: Kind shell | agent |
// watch | other; State running | done | failed | stopped | unknown; At its
// start, EndedAt its end; Exit its exit code (nil: none said); Tail its
// output's last lines; Stop: its agent can stop it.
type BgJob struct {
	ID      string `json:"id"`
	Kind    string `json:"kind"`
	Title   string `json:"title"`
	At      string `json:"at"`
	State   string `json:"state"`
	EndedAt string `json:"endedAt,omitempty"`
	Exit    *int   `json:"exit,omitempty"`
	Tail    string `json:"tail,omitempty"`
	Stop    bool   `json:"stop,omitempty"`
}

// BgRunning is how many of a task's background jobs are running.
func BgRunning(b *TaskBackground) int {
	if b == nil {
		return 0
	}
	n := 0
	for _, j := range b.Jobs {
		if j.State == "running" {
			n++
		}
	}
	return n
}

type Read struct {
	T       string `json:"t"` // "read"
	UpToSeq int64  `json:"upToSeq"`
}

type TaskHistoryReq struct {
	T         string `json:"t"` // "task_history"
	TaskID    string `json:"taskId"`
	BeforeSeq int64  `json:"beforeSeq,omitempty"`
	// AfterSeq (D320): the page after a far stretch the client holds.
	AfterSeq *int64 `json:"afterSeq,omitempty"`
	Limit    int    `json:"limit,omitempty"`
	// Ahead (D1068): fetched before the person opens it, so a routine's round is not marked read.
	Ahead bool `json:"ahead,omitempty"`
}

// ChannelHistoryReq asks for the page of the conversation before BeforeSeq
// (D509), answered with a channel_history frame (Events, BeforeSeq, More).
type ChannelHistoryReq struct {
	T         string `json:"t"` // "channel_history"
	BeforeSeq int64  `json:"beforeSeq"`
	Limit     int    `json:"limit,omitempty"`
}

// PartnerPeekReq asks for another partner's newest stretch (D541), answered
// with a partner_peek frame (Persona, Events, HeadSeq, More): a switch to it
// draws at once, and its hello's cursor carries on from there.
type PartnerPeekReq struct {
	T       string `json:"t"` // "partner_peek"
	Persona string `json:"persona"`
	Limit   int    `json:"limit,omitempty"`
}

// TaskIndexReq asks for a task's session index (D320): all of it, or its
// turns from FromSeq on (the first seq of the last turn the client holds).
type TaskIndexReq struct {
	T       string `json:"t"` // "task_index"
	TaskID  string `json:"taskId"`
	FromSeq int64  `json:"fromSeq,omitempty"`
}

// DevicesReq asks for Your devices and abilities, and keeps this socket
// subscribed: a fresh devices frame comes whenever something changes.
type DevicesReq struct {
	T string `json:"t"` // "devices"
	// Refresh probes the harness sign-ins again now (after signing in or
	// out from the app).
	Refresh bool `json:"refresh,omitempty"`
}

// AbilityReq adds (On, 装上) or removes (取下) an ability on a device. The
// server answers ability_result, then a fresh devices frame.
type AbilityReq struct {
	T       string `json:"t"` // "ability"
	Device  string `json:"device"`
	Ability string `json:"ability"`
	On      bool   `json:"on"`
	// Named: a tunnel the person made in Cloudflare's dashboard, for
	// 从外面连 (D228).
	Named *NamedTunnel `json:"named,omitempty"`
	// Anyway: the second tap a browser_experiment or browser_unfenced card asks for.
	Anyway bool `json:"anyway,omitempty"`
}

// NamedTunnel is a Cloudflare tunnel of the person's own: its token and the
// hostname it serves (D228).
type NamedTunnel struct {
	Token    string `json:"token"`
	Hostname string `json:"hostname"`
}

// AnywhereSetupReq is 从外面连's guided setup (D228): Op "begin" opens
// the task (让 Ducter 帮我设好), "cancel" stops setting up.
type AnywhereSetupReq struct {
	T  string `json:"t"` // "anywhere_setup"
	Op string `json:"op"`
}

// CuaSetupReq is 装 cua-driver / Install cua-driver on the home (D692,
// issue #278): the person's Go runs Cua's official installer there, or "cancel"
// stops it. Progress arrives in devices frames (`cua`).
type CuaSetupReq struct {
	T  string `json:"t"`  // "cua_setup"
	Op string `json:"op"` // install | cancel
}

// PairCodeReq asks for a one-time pairing code (远程打开 / Reach from
// anywhere, D54); the server answers a pair_code frame.
type PairCodeReq struct {
	T string `json:"t"` // "pair_code"
}

// LendCodeReq asks for 加一台做事的电脑 / Add a computer for tasks's code and line
// (D347); the server answers a lend frame (waiting), then lend frames to
// every client as the computer joins and arrives.
type LendCodeReq struct {
	T string `json:"t"` // "lend_code"
}

// RenameDeviceReq is 改名字 / Rename for a paired device (another
// computer; D84). The server answers rename_result, then a fresh devices
// frame. The machine Ducter runs on keeps its own name.
type RenameDeviceReq struct {
	T      string `json:"t"` // "rename_device"
	Device string `json:"device"`
	Name   string `json:"name"`
}

// DisconnectDeviceReq is 断开 / Disconnect on a device's card (D148): the
// same revoke as `ducter devices disconnect`. Answered with
// disconnect_result, then a fresh devices frame.
type DisconnectDeviceReq struct {
	T      string `json:"t"` // "disconnect_device"
	Device string `json:"device"`
}

// DeviceUpdateReq is 更新 / Update on a device's card (D148). Check only
// reads the latest release again. Answered with update_result; progress
// comes as fresh devices frames.
type DeviceUpdateReq struct {
	T      string `json:"t"` // "device_update"
	Device string `json:"device"`
	Check  bool   `json:"check,omitempty"`
}

// NotesSeenReq says the person opened a version's full notes from an
// update card (D344): the partner's line about that update stays unsaid
// that day. No answer.
type NotesSeenReq struct {
	T       string `json:"t"` // "notes_seen"
	Version string `json:"version"`
	TZ      string `json:"tz,omitempty"`
}

// ChangelogURL is a release's full notes on the website, one anchor per
// version (D344; packages/protocol/src/version.ts changelogUrl).
func ChangelogURL(v string) string {
	return "https://ducter.ai/changelog#" + strings.TrimPrefix(strings.TrimSpace(v), "v")
}

// UpdateAllReq is 全部更新 / Update all (D224): the home makes one plan
// (its own Ducter first, then the other computers, then each computer's AI
// agents at a safe point) and runs it. Stop: 停止剩下的; Dismiss: put a
// finished plan away. Answered with update_all_result; progress comes as
// fresh devices frames (UpdateAll.Plan).
type UpdateAllReq struct {
	T       string `json:"t"` // "update_all"
	Stop    bool   `json:"stop,omitempty"`
	Dismiss bool   `json:"dismiss,omitempty"`
	By      string `json:"by,omitempty"` // user | cli
	// D362: 停止 on one slow AI agent step (its key); the rest goes on.
	StopItem string `json:"stopItem,omitempty"`
}

// AgentUpdateReq is 更新 / Update on an AI agent's row (D156). Answered with
// agent_update_result; progress comes as fresh devices frames.
type AgentUpdateReq struct {
	T       string `json:"t"` // "agent_update"
	Device  string `json:"device"`
	Harness string `json:"harness"`
	Check   bool   `json:"check,omitempty"`
}

// MemPluginInstall is 装上 / Install on an agent's Nowledge Mem line (D169):
// Mem's own `nmem connect --tool` there where Mem has one for that agent and
// its plugin is absent (D375), else one task on that device follows Mem's
// own setup guide. Answered with mem_plugin_result (OK, TaskID, Reason).
// HelperView is one helper as Settings › Agent 通信 shows it (D494).
type HelperView struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	About string `json:"about"`
	// State "on" | "stopped"; Mem "connecting" | "ready" | "waiting" | "refused".
	State  string `json:"state"`
	Mem    string `json:"mem"`
	Detail string `json:"detail,omitempty"`
	Open   int    `json:"open"`
	Week   int    `json:"week"`
}

// HelperToggle is 停下 / Stop ("helper_stop") or 接着收 / Take work again
// ("helper_resume") on a helper's row (D494): the tap is the Go.
type HelperToggle struct {
	T  string `json:"t"`
	ID string `json:"id"`
}

type MemPluginInstall struct {
	T       string `json:"t"` // "mem_plugin_install"
	Device  string `json:"device"`
	Harness string `json:"harness"`
	// D470: "mailbox" = 打开它的信箱 / Open its mailbox (one task there through the agent's own Mem plugin).
	What string `json:"what,omitempty"`
	// D480: Space, with What "mailbox": the Nowledge Mem Space the person chose in place (its exact id and label).
	Space *MailboxSpaceRef `json:"space,omitempty"`
}

// MailboxSpaceRef is the Space a mailbox opens in, as the person chose it (D480).
type MailboxSpaceRef struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// ---------- Connections (D96: the user's OpenConnector or other MCP servers) ----------

// ConnectionsReq asks for the user's connections and keeps this socket told
// of every change.
type ConnectionsReq struct {
	T string `json:"t"` // "connections"
}

// ConnectionAdd checks an address and token, then saves the connection.
// The token goes to the server once and is never sent back.
type ConnectionAdd struct {
	T     string `json:"t"` // "connection_add"
	URL   string `json:"url"`
	Token string `json:"token,omitempty"`
	Name  string `json:"name,omitempty"`
}

// ConnectionRemove removes one connection (and its token).
type ConnectionRemove struct {
	T  string `json:"t"` // "connection_remove"
	ID string `json:"id"`
}

// ConnectionOo is the one tap: with oo signed in, the server reads the
// accounts through the oo CLI itself (D122; oo's sign-in never leaves oo);
// otherwise the self-hosted OpenConnector oo is set up with, read only now.
type ConnectionOo struct {
	T string `json:"t"` // "connection_oo"
}

// ConnectionView is one connection, without any secret. Source: "oomol"
// (OOMOL Hosted: mail and sign-ins pass through OOMOL), "self" (the user's
// own OpenConnector), "mcp" (another MCP server), "oo" (the accounts in
// the user's oo, read through oo itself; mail passes through OOMOL).
type ConnectionView struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	URL       string `json:"url"`
	Source    string `json:"source"`
	AddedAt   string `json:"addedAt"`
	Via       string `json:"via"`   // "manual" | "oo"
	State     string `json:"state"` // "ok" | "unreachable" | "unauthorized" | "unknown"
	CheckedAt string `json:"checkedAt,omitempty"`
	// Apps: what it can read, as oo last listed it (source "oo"), or the
	// accounts connected in an OpenConnector (D158).
	Apps []OoApp `json:"apps,omitempty"`
	// Look (D166): its watching today, the status line and the tiles.
	Look *SourceLook `json:"look,omitempty"`
	// SignIn (D193): signed in on the provider's own page, not a pasted key.
	SignIn bool `json:"signIn,omitempty"`
	// Phone (D193): a calling connection: the phone card, not the mailbox.
	Phone *PhoneView `json:"phone,omitempty"`
	// ReadOnly (D828, #422): the server said it only reads; its
	// tools without a write hint run without a card.
	ReadOnly bool `json:"readOnly,omitempty"`
	// Cost (D828, #422): a service that bills per item read ("x").
	Cost string `json:"cost,omitempty"`
}

// OoApp is one service connected in oo and its accounts' own labels.
type OoApp struct {
	Service  string   `json:"service"`
	Title    string   `json:"title"`
	Accounts []string `json:"accounts"`
}

// OoDetect is what the oo CLI is set up with, without its secrets.
// Account: signed in to OOMOL in oo; then the one tap reads through oo
// itself (D122), and Apps lists what it has once oo has answered.
type OoDetect struct {
	Installed  bool `json:"installed"`
	SelfHosted *struct {
		URL      string `json:"url"`
		HasToken bool   `json:"hasToken"`
	} `json:"selfHosted,omitempty"`
	Account bool    `json:"account"`
	Apps    []OoApp `json:"apps,omitempty"`
}

// ---------- Settings (D71: the Partner page and Settings) ----------

// SettingsReq asks for the partner's settings and keeps this socket told
// of every change.
type SettingsReq struct {
	T string `json:"t"` // "settings"
}

// PartnerInfo is one partner (D309, packages/protocol/src/partners.ts):
// Look is a token ("sand", "sage", "sky", "plum", "apricot"), never a
// colour; Asks its own conversation's open questions.
type PartnerInfo struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Look string `json:"look"`
	// Figure is its shape (D565): "" or "pebble" is the pebble.
	Figure string `json:"figure,omitempty"`
	Asks   int    `json:"asks"`
	// About is what it looks after, in the person's words (D486); "" when not said.
	About string `json:"about,omitempty"`
	// Talks (D967, 谁在跟它说话) is "other" when someone else talks to it; "" is the person.
	Talks string `json:"talks,omitempty"`
	// Last is the last thing said in its conversation, for the list of
	// partners (D513); nil with one partner or nothing said yet.
	Last *PartnerLast `json:"last,omitempty"`
	// Unread: its conversation has words of its own (a reply, a report, a
	// question) the person hasn't read yet, past that conversation's own
	// read_receipt and their own last words there (#407, D810). The
	// list's quiet dot; never a count (D517).
	Unread bool `json:"unread,omitempty"`
	// Brain is what it thinks with when the person gave it its own
	// (D536); nil: the same as the default partner's (Settings.Brain).
	Brain *Brain `json:"brain,omitempty"`
	// TaskAgent is the agent its tasks go to when the person gave it its own
	// (D770, #361); "": the same as New tasks start.
	TaskAgent string `json:"taskAgent,omitempty"`
	// TaskEffort is the effort its tasks think at when the person gave it its
	// own (D1085, #771); "": New tasks start's.
	TaskEffort string `json:"taskEffort,omitempty"`
	// LooksOut is D958's 它替你留意: the kinds of things from the accounts
	// the person gave this partner to tell them about.
	LooksOut []string `json:"looksOut,omitempty"`
}

// PartnerLast is one line of a partner's conversation for the list (D513).
type PartnerLast struct {
	Text string `json:"text"`
	At   string `json:"at"`
	// You: the person said it.
	You bool `json:"you,omitempty"`
}

// PartnerAboutMax is how long a partner's "looks after" line may be (D486).
const PartnerAboutMax = 120

// PartnerLooks are the looks, in the order the pickers show them.
var PartnerLooks = []string{"sand", "sage", "sky", "plum", "apricot", "butter"}

// PartnerFigures are the figures (D565), in the order the pickers show
// them: the pebble first, the default's.
var PartnerFigures = []string{"pebble", "bun", "sprout", "cloud", "cube", "bean"}

// FigureLook is each figure's suggested clay (FIGURE_LOOK on the web).
var FigureLook = map[string]string{"pebble": "sand", "bun": "butter", "sprout": "apricot", "cloud": "sky", "cube": "plum", "bean": "sage"}

// PartnersMax is how many partners a home has at most (PARTNERS_MAX, D787).
const PartnersMax = 8

// PartnerDraftAsk is a partner another partner had drawn, on its one card
// (D808, #374, D800 (6)): its figure as the home checked it (served
// under a draft- slug while it is a draft, never among the person's own
// figures), its name, what it looks after and how it talks.
type PartnerDraftAsk struct {
	TaskID string `json:"taskId"`
	Name   string `json:"name"`
	// Target is set when this redraws a partner the person already has
	// (D860): only its figure changes. Nil: a new partner.
	Target *PartnerDraftTarget `json:"target,omitempty"`
	About  string              `json:"about,omitempty"`
	Style  string              `json:"style,omitempty"`
	Look   string              `json:"look,omitempty"`
	Figure CustomFigureInfo    `json:"figure"`
}

// PartnerDraftTarget is the partner a redraw dresses (D860).
type PartnerDraftTarget struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// CustomFigureInfo is a figure folder the home checked (#374, D790, D791;
// CustomFigureInfo in packages/protocol/src/partners.ts): its frames are
// at app/art/custom-fig/<slug>/<pose>.<format> (idle, then each of
// Poses, and idle_closed when HasClosed).
type CustomFigureInfo struct {
	Slug string `json:"slug"`
	Name string `json:"name"`
	// Air is its one line of character, when figure.json has one.
	Air string `json:"air,omitempty"`
	// Optical is a WebP pack's size beside the pebble (a PNG's is measured).
	Optical float64 `json:"optical,omitempty"`
	// Tint "none": the figure keeps its own colours (no look tints it).
	Tint      string   `json:"tint,omitempty"`
	Poses     []string `json:"poses"`
	HasClosed bool     `json:"hasClosed,omitempty"`
	Format    string   `json:"format"`
	// Fit is each PNG frame's measured stand (the web's; the Mac measures
	// the same frames by the same rule).
	Fit map[string]FigureFit `json:"fit,omitempty"`
}

// FigureFit is how one measured frame stands (FigureFit on the web).
type FigureFit struct {
	S float64 `json:"s"`
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// DefaultPartner is the partner every home starts with.
const DefaultPartner = "default"

// PartnerNewDot says whether a partner's row (or its face in the bar)
// carries the quiet "new" dot (#407, D810): its conversation has words
// of its own not read yet, and it isn't the conversation in view (inView ""
// when none is). A mark, never a count: it enters no needs-you number, Dock
// badge or total (D517). The web's partnerNewDot is the same rule.
func PartnerNewDot(p PartnerInfo, inView string) bool {
	return p.Unread && p.ID != inView
}

// PartnersAsk asks for the partners frame (D309).
type PartnersAsk struct {
	T string `json:"t"` // "partners"
}

// PartnerAdd makes a partner (D309): a name and a look.
type PartnerAdd struct {
	T        string `json:"t"` // "partner_add"
	Name     string `json:"name"`
	Look     string `json:"look,omitempty"`
	Figure   string `json:"figure,omitempty"` // D565
	About    string `json:"about,omitempty"`
	Talks    string `json:"talks,omitempty"` // D967: "other", or "" for the person
	ClientID string `json:"clientId,omitempty"`
}

// PartnerSet renames a partner, changes its look or what it looks after
// (D309, D486). About is a pointer so "" clears it.
type PartnerSet struct {
	T      string  `json:"t"` // "partner_set"
	ID     string  `json:"id"`
	Name   string  `json:"name,omitempty"`
	Look   string  `json:"look,omitempty"`
	Figure string  `json:"figure,omitempty"` // D565
	About  *string `json:"about,omitempty"`
	// Brain is D536's own 想事情用: a Brain, or SameBrain (JSON null) for
	// the default partner's again; nil leaves it.
	Brain any `json:"brain,omitempty"`
	// TaskAgent is D770's 任务交给: an agent id, or SameBrain (JSON
	// null) for New tasks start again; nil leaves it.
	TaskAgent any `json:"taskAgent,omitempty"`
	// TaskEffort is D1085's 任务思考深度: a level, or SameBrain (JSON null)
	// for New tasks start's again; nil leaves it.
	TaskEffort any    `json:"taskEffort,omitempty"`
	Talks      string `json:"talks,omitempty"` // D967: "me" or "other"; "" unchanged
	// LooksOut is D958's 它替你留意, the whole list (a pointer, so an empty
	// one is sent as [] and clears it); nil leaves it.
	LooksOut *[]string `json:"looksOut,omitempty"`
	ClientID string    `json:"clientId,omitempty"`
}

// SameBrain marshals as null: a partner thinks with the default partner's
// again (D536).
type SameBrain struct{}

// MarshalJSON is null.
func (SameBrain) MarshalJSON() ([]byte, error) { return []byte("null"), nil }

// PartnerRemove removes another partner (D486): its conversation stays,
// its tasks become the default's.
type PartnerRemove struct {
	T        string `json:"t"` // "partner_remove"
	ID       string `json:"id"`
	ClientID string `json:"clientId,omitempty"`
}

// PartnerReorder (D975) is the person's order of partners, the default
// anywhere in it: kept on the home (partners.json), so every device's list, Settings and
// ⌥⌘1–⌥⌘8 follow it.
type PartnerReorder struct {
	T        string   `json:"t"` // "partner_reorder"
	IDs      []string `json:"ids"`
	ClientID string   `json:"clientId,omitempty"`
}

// NormalizePartnerOrder is the protocol's normalizePartnerOrder: each id of all once, in order's
// order where order names it (unknown and repeated ids dropped), the rest after in all's order.
func NormalizePartnerOrder(order, all []string) []string {
	valid := make(map[string]bool, len(all))
	for _, id := range all {
		valid[id] = true
	}
	seen := map[string]bool{}
	out := make([]string, 0, len(all))
	for _, id := range order {
		if valid[id] && !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	for _, id := range all {
		if !seen[id] {
			out = append(out, id)
		}
	}
	return out
}

// MovePartnerID is the protocol's movePartnerId: ids with id moved to slot to (clamped).
func MovePartnerID(ids []string, id string, to int) []string {
	out := append([]string(nil), ids...)
	from := -1
	for i, x := range ids {
		if x == id {
			from = i
			break
		}
	}
	if from < 0 || len(ids) < 2 {
		return out
	}
	to = max(0, min(len(ids)-1, to))
	if from == to {
		return out
	}
	out = append(out[:from], out[from+1:]...)
	out = append(out[:to], append([]string{id}, out[to:]...)...)
	return out
}

// NeedsAcross is the one needs-you count across partners (D309): what this
// window counts already plus every other partner's own open questions.
func NeedsAcross(here int, partners []PartnerInfo, shown string) int {
	for _, p := range partners {
		if p.ID != shown {
			here += p.Asks
		}
	}
	return here
}

// SettingsSet changes some settings; the server answers with a fresh
// settings frame (to every subscriber).
type SettingsSet struct {
	T     string        `json:"t"` // "settings_set"
	Patch SettingsPatch `json:"patch"`
}

// MemoryConfirm says a noted line is right (D304, 这周记下的).
type MemoryConfirm struct {
	T   string `json:"t"` // "memory_confirm"
	Seq int64  `json:"seq"`
}

// MemoryCorrect corrects a noted line's words (D304); written back to Mem when it can.
type MemoryCorrect struct {
	T     string `json:"t"` // "memory_correct"
	Seq   int64  `json:"seq"`
	Title string `json:"title"`
}

// MemoryForget forgets one 记下了 / Noted line, by its seq.
type MemoryForget struct {
	T   string `json:"t"` // "memory_forget"
	Seq int64  `json:"seq"`
}

// QuietHours is 免打扰 / Quiet hours: "23:00" to "08:00" in a zone.
type QuietHours struct {
	Start string `json:"start"`
	End   string `json:"end"`
	TZ    string `json:"tz"`
}

// Settings are the partner's settings, as the server keeps them.
type Settings struct {
	Name     string `json:"name"`
	Language string `json:"language"` // TalkLanguage: "auto" (Follow me) or any BCP 47 tag it always replies in (D292)
	Memory   bool   `json:"memory"`
	// MemoryPinned: the home was started with DUCTER_MEMORY=off, so the switch
	// can't turn memory on (D348).
	MemoryPinned    bool        `json:"memoryPinned,omitempty"`
	Notify          bool        `json:"notify"`
	Quiet           *QuietHours `json:"quiet"`
	DefaultAfterMin int         `json:"defaultAfterMin"`
	// Brain is what the partner thinks with (D89); TaskAccounts are the
	// Use it for tasks switches (a missing entry is on).
	Brain        *Brain                 `json:"brain,omitempty"`
	TaskAccounts map[string]TaskAccount `json:"taskAccounts,omitempty"`
	// AutoUpdate: update at night, in quiet hours, when nothing is working (D148).
	AutoUpdate bool `json:"autoUpdate,omitempty"`
	// Proactive (D165): when it notices something. D250: a current core
	// always sends it (never chosen is "three" with ProactiveBy "default");
	// "" only from an older core (nothing watches).
	Proactive string `json:"proactive,omitempty"`
	// ProactiveBy (D250): "default", "chosen" or "keep_note"; "" = chosen
	// before the source was kept.
	ProactiveBy string `json:"proactiveBy,omitempty"`
	// ProactiveBudget (D729, research/255): the model tokens one source
	// may spend a month (0 = no limit). Always sent by a core that has it;
	// nil from an older core, and then the row is not drawn.
	ProactiveBudget *int64 `json:"proactiveBudget,omitempty"`
	// Peers: who of the user's other agents may reach the partner (D170).
	Peers *Peers `json:"peers,omitempty"`
	// LimitHandoff (D297): hand a task to another agent right away when a
	// usage limit runs out (chosen on the task's limit card).
	LimitHandoff bool `json:"limitHandoff,omitempty"`
	// Autos (D846): what Autos may do beyond D61, each off by default.
	Autos *Autos `json:"autos,omitempty"`
	// MemFiles (D566): 做好的文件也存进 Nowledge Mem, a finished task's
	// reports and documents kept in Mem by themselves (off by default).
	MemFiles bool `json:"memFiles,omitempty"`
	// MemTalk (D822): 让你别的 AI 也能找到我们聊过的, each closed part's
	// summary kept in the person's Mem (off by default).
	MemTalk bool `json:"memTalk,omitempty"`
	// Decide (D969, D1022): 小判断 / Quick calls, present only while it
	// is offered (quick calls are made here) or Jev is on; the key itself never comes to a client.
	Decide *DecideSettings `json:"decide,omitempty"`
	// MemTalkOffer (D822): the 想起了 line (its seq) memTalk's one offer
	// waits under; 0 when none waits.
	MemTalkOffer int64 `json:"memTalkOffer,omitempty"`
	// MemToday (D905): 让你别的 AI 知道我手上在忙什么, a few
	// lines in the person's Working Memory, task names only (off by default).
	MemToday bool `json:"memToday,omitempty"`
	// Met are the first-time lines already met on any device (D451); nil
	// from a home too old to keep them (then none is ever shown).
	Met []string `json:"met"`
	// ChromeSites (D505 rev.): sites whose sign-ins go straight to the person's
	// own Chrome on their Mac (换过去 on a site's first card).
	ChromeSites []string `json:"chromeSites,omitempty"`
	// NewTasks (D510) is 新任务默认 / New tasks start: where ("local" or a
	// worker's id) and which agent every new task starts with; nil: Ducter picks.
	NewTasks *NewTasks `json:"newTasks,omitempty"`
	// Languages (issue #340) is 我用的语言 / Languages I write in: chosen
	// by the person, else inferred; nil from a home before it.
	Languages *YourLanguages `json:"languages,omitempty"`
	// HandedGo (D1222): 在你交代的事里直接做 / Goes ahead inside what you handed over (nil: a home from before it).
	HandedGo *bool `json:"handedGo,omitempty"`
	// StandIn (D965): 按你说过的答 / Answered as you said, the person's own switch (absent: on).
	StandIn *StandInSettings `json:"standIn,omitempty"`
}

// YourLanguages are the person's languages (issue #340): Tags chosen
// ("chosen") or inferred from the interface and what they wrote
// ("inferred"); Heard is the part their messages said.
type YourLanguages struct {
	Tags  []string `json:"tags"`
	By    string   `json:"by"`
	Heard []string `json:"heard,omitempty"`
}

// Narrowing is the set detection chooses within: the chosen ones, or the
// inferred ones once the person's messages said one; nil otherwise
// (packages/protocol/src/lang.ts yourLanguagesFor).
func (y *YourLanguages) Narrowing() []string {
	if y == nil || len(y.Tags) == 0 {
		return nil
	}
	if y.By == "chosen" || len(y.Heard) > 0 {
		return y.Tags
	}
	return nil
}

// NewTasks is the person's default for new tasks (D510); an empty field is
// Ducter's own pick.
type NewTasks struct {
	Where string `json:"where,omitempty"`
	Agent string `json:"agent,omitempty"`
	// D1063 (#771): how hard new tasks think ("" is each agent's own default).
	Effort string `json:"effort,omitempty"`
}

// SettingsPatch is a change to some settings. Quiet is sent as given, so
// a patch that sets ClearQuiet sends "quiet": null.
// DecideSettings is 小判断 / Quick calls (D969, D1022, D1158): who makes them, which
// keys are kept, and whether the row is offered at all.
type DecideSettings struct {
	Jev     bool `json:"jev"`
	Key     bool `json:"key"`
	Offered bool `json:"offered,omitempty"`
	// Backend is "model", "jev" or "gemini"; "" from an older home, which knows Jev alone.
	Backend   string `json:"backend,omitempty"`
	GeminiKey bool   `json:"geminiKey,omitempty"`
}

// By is who makes the quick calls now.
func (d *DecideSettings) By() string {
	switch {
	case d == nil:
		return "model"
	case d.Backend != "":
		return d.Backend
	case d.Jev:
		return "jev"
	}
	return "model"
}

// Kept is whether the person's own key for it is kept (their own model needs none).
func (d *DecideSettings) Kept(by string) bool {
	switch by {
	case "jev":
		return d.Key
	case "gemini":
		return d.GeminiKey
	}
	return by == "model"
}

// DecidePatch changes only what it carries.
type DecidePatch struct {
	Jev       *bool   `json:"jev,omitempty"`
	Key       *string `json:"key,omitempty"`
	Backend   string  `json:"backend,omitempty"`
	GeminiKey *string `json:"geminiKey,omitempty"`
}

type SettingsPatch struct {
	Name            *string                     `json:"name,omitempty"`
	Language        string                      `json:"language,omitempty"`
	Memory          *bool                       `json:"memory,omitempty"`
	Notify          *bool                       `json:"notify,omitempty"`
	Quiet           *QuietHours                 `json:"-"`
	ClearQuiet      bool                        `json:"-"`
	DefaultAfterMin int                         `json:"defaultAfterMin,omitempty"`
	Brain           *Brain                      `json:"brain,omitempty"`
	TaskAccounts    map[string]TaskAccountPatch `json:"taskAccounts,omitempty"`
	AutoUpdate      *bool                       `json:"autoUpdate,omitempty"`
	Proactive       string                      `json:"proactive,omitempty"`
	// ProactiveBudget: the month's tokens per source (0 = no limit); nil = unchanged (D729).
	ProactiveBudget *int64 `json:"proactiveBudget,omitempty"`
	Peers           *Peers `json:"peers,omitempty"`
	LimitHandoff    *bool  `json:"limitHandoff,omitempty"`
	Autos           *Autos `json:"autos,omitempty"`          // D846: only the keys set change
	MemFiles        *bool  `json:"memFiles,omitempty"`       // D566
	MemTalk         *bool  `json:"memTalk,omitempty"`        // D822
	MemTalkDecline  bool   `json:"memTalkDecline,omitempty"` // D822: 不用了 on the one offer
	MemToday        *bool  `json:"memToday,omitempty"`       // D905
	// Decide (D969, D1158): who makes the quick calls, or a pasted key ("" removes it).
	Decide *DecidePatch `json:"decide,omitempty"`
	// Met adds first-time lines met here (D451); never removes.
	Met []string `json:"met,omitempty"`
	// ChromeSites (D505 rev.) keeps only these sites (移除 / Remove); never adds.
	// A pointer so that an empty list is sent.
	ChromeSites *[]string `json:"chromeSites,omitempty"`
	// NewTasks replaces New tasks start whole (D510); a pointer to an empty
	// value clears it.
	NewTasks *NewTasks `json:"newTasks,omitempty"`
	// Languages sets 我用的语言 / Languages I write in (issue #340); a
	// pointer to an empty list goes back to inferring them.
	Languages *[]string `json:"languages,omitempty"`
	HandedGo  *bool     `json:"handedGo,omitempty"` // D1222
	// StandIn (D965) turns 按你说过的答 on ({}) or off ({off: true}); nil = unchanged.
	StandIn *StandInSettings `json:"standIn,omitempty"`
}

// StandInSettings (D965): the stand-in's switch; Since is the home's own.
type StandInSettings struct {
	Off   bool   `json:"off,omitempty"`
	Since string `json:"since,omitempty"`
}

// Peers is the partner's link with the person's own agents (D332, one
// switch): reach own (on) | off; Trusted, own agents whose work starts
// without asking (a learned rule, never shown); Muted, agents the user
// stopped listening to.
type Peers struct {
	Reach   string   `json:"reach"`
	Trusted []string `json:"trusted"`
	Muted   []string `json:"muted"`
	// D334: teammates' agents let through (D470: 不再听它的 moves one to Muted; nil = unchanged).
	Allowed []string `json:"allowed"`
	// D846: 夜里可以替你问同事的伙伴 / At night, ask colleagues' partners for you
	// (off by default; nil = off when read, unchanged when sent).
	KnowledgeAsks *bool `json:"knowledgeAsks,omitempty"`
}

// MarshalJSON writes Quiet only when it is set or cleared.
// Autos (D846): examples, absent until on (standingYes retired by D909).
type Autos struct {
	Examples *bool `json:"examples,omitempty"`
}

func (p SettingsPatch) MarshalJSON() ([]byte, error) {
	type plain SettingsPatch
	b, err := json.Marshal(plain(p))
	if err != nil || (p.Quiet == nil && !p.ClearQuiet) {
		return b, err
	}
	q := []byte("null")
	if p.Quiet != nil {
		if q, err = json.Marshal(p.Quiet); err != nil {
			return nil, err
		}
	}
	out := append([]byte{}, b[:len(b)-1]...)
	if len(b) > 2 {
		out = append(out, ',')
	}
	out = append(out, []byte(`"quiet":`)...)
	out = append(out, q...)
	return append(out, '}'), nil
}

// Noted is one 记下了 / Noted line the partner saved.
type Noted struct {
	Seq      int64  `json:"seq"`
	Title    string `json:"title"`
	At       string `json:"at"`
	MemoryID string `json:"memoryId,omitempty"`
	// D304: the person said it is right, or corrected its words.
	Confirmed bool `json:"confirmed,omitempty"`
	Corrected bool `json:"corrected,omitempty"`
	// D710: the memory's past, when Nowledge Mem answered it.
	Past *MemItemPast `json:"past,omitempty"`
}

// MemView is what the partner remembers, as far as this Ducter can tell:
// State is connected, missing (no Nowledge Mem) or off.
type MemView struct {
	State string  `json:"state"`
	Noted []Noted `json:"noted"`
	// D304: the 想起了 lines the person had it forget (their seqs).
	Forgotten []int64 `json:"forgotten,omitempty"`
	// D708: the 想起了 lines corrected in the conversation (their seqs): the
	// card reads the corrected words, and 忘掉 names the memory that now holds them.
	RecallFixed []RecallFixed `json:"recallFixed,omitempty"`
	// D329: Undone are the Noted lines taken back with 撤销; Waiting the
	// ones still waiting for Mem in the outbox (their seqs).
	Undone  []int64 `json:"undone,omitempty"`
	Waiting []int64 `json:"waiting,omitempty"`
	// KeptUnder is the name its memories are kept under in Mem (D141).
	KeptUnder string `json:"keptUnder,omitempty"`
	// D295: Glance is a look at Mem itself when it answers: how many
	// memories it holds and the latest ones other AI tools saved there.
	Glance *MemGlance `json:"glance,omitempty"`
	// D375: Health is what Mem's own doctor on the home says, once read.
	Health *MemHealth `json:"health,omitempty"`
	// D465: Check is what Nowledge Mem would like settled, and the rules on.
	Check *MemCheck `json:"check,omitempty"`
	// D566: Files are the files kept in Mem, by media id; FileTrouble the last
	// one the Settings default didn't keep.
	Files       map[string]MemFileSaved `json:"files,omitempty"`
	FileTrouble *MemFileTrouble         `json:"fileTrouble,omitempty"`
	// FilesPlace (D803) is where files kept in Mem go from now on.
	FilesPlace *MemFilesPlace `json:"filesPlace,omitempty"`
	// Today (D905) is Ducter's lines in Working Memory: Cant
	// "old_nmem" when the installed nmem can't write them (the switch stays
	// off); At when they were last written, while the switch is on.
	Today *MemToday `json:"today,omitempty"`
}

// MemToday is Ducter's lines in the person's Working Memory (D905).
type MemToday struct {
	Cant string `json:"cant,omitempty"`
	At   string `json:"at,omitempty"`
}

// MemCheck is what Nowledge Mem would like the person to settle (D465): Asks
// (contradictions newest first, then learned rules), More (other suggestions
// best seen in Mem, never counted) and Rules (the ones on, read by every AI
// tool connected to Mem at a new conversation).
type MemCheck struct {
	Asks  []MemCheckItem `json:"asks"`
	More  bool           `json:"more,omitempty"`
	Rules []MemRule      `json:"rules"`
}

// MemCheckItem is one of Mem's asks (D465): Kind contradiction (Pair, earlier
// first, titles and days only) or rule (Title and Body, a learned draft);
// Suggest is Mem's own answer, the default; Answers the ones offered
// (newer, older, both; use, not).
type MemCheckItem struct {
	ID      string        `json:"id"`
	Kind    string        `json:"kind"`
	Pair    []MemPairItem `json:"pair,omitempty"`
	Title   string        `json:"title,omitempty"`
	Body    string        `json:"body,omitempty"`
	Suggest string        `json:"suggest,omitempty"`
	Why     string        `json:"why,omitempty"` // D569: the partner's reason for Suggest
	// Differs (D961, #631): what differs between the two, one
	// line the partner wrote after reading both.
	Differs string   `json:"differs,omitempty"`
	Answers []string `json:"answers"`
	At      string   `json:"at,omitempty"`
}

// MemPairItem is one of two memories that may disagree (D465).
type MemPairItem struct {
	Title string `json:"title"`
	At    string `json:"at,omitempty"`
}

// MemRule is a rule on in Nowledge Mem (D465).
type MemRule struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Body  string `json:"body,omitempty"`
}

// MemAnswer settles one of Mem's asks, or turns an on rule off with "not"
// (D465); answered by mem_answered.
type MemAnswer struct {
	T      string `json:"t"` // "mem_answer"
	ID     string `json:"id"`
	Answer string `json:"answer"`
}

// MemAnswered is whether Mem took the answer (OK false: the ask is back).
type MemAnswered struct {
	ID     string `json:"id"`
	Answer string `json:"answer"`
	OK     bool   `json:"ok"`
}

func decodeMemAnswered(data []byte, f ServerFrame) (ServerFrame, error) {
	var m MemAnswered
	if err := json.Unmarshal(data, &m); err != nil {
		return f, err
	}
	f.MemAnswered = &m
	return f, nil
}

// MemHealth is what Nowledge Mem's own `nmem doctor` says is wrong on a
// computer (D375): Issue old (no doctor in this nmem) | unreachable |
// trouble (D1264: Mem answered that it is in trouble itself; Since, Lasting,
// and Finds when a real search answered during it, lately) |
// signed_out (Fresh: never signed in there) | plugin (Agents, harness ids,
// aren't connected to it); no Issue: all well.
type MemHealth struct {
	Issue     string   `json:"issue,omitempty"`
	Fresh     bool     `json:"fresh,omitempty"`
	Agents    []string `json:"agents,omitempty"`
	CheckedAt string   `json:"checkedAt,omitempty"`
	Since     string   `json:"since,omitempty"`
	Lasting   bool     `json:"lasting,omitempty"`
	Finds     bool     `json:"finds,omitempty"`
	// Mem (D1264), a lent computer's row only, beside unreachable: it is Mem that is in trouble.
	Mem bool `json:"mem,omitempty"`
}

// MemHealthReq is 再看一次 / Check again on Settings › 记忆 (D375): read
// Mem's doctor on the home now; the settings frame follows.
type MemHealthReq struct {
	T string `json:"t"` // "mem_health"
	// Setup (D664): also look at Nowledge Mem's setup again on the home (read-only); the home
	// answers with a settings frame even when nothing changed.
	Setup bool `json:"setup,omitempty"`
}

// MemGlance is Mem's count, what it knows about the person by Mem's own kinds
// (D321), and the other AI tools that wrote to the same Mem this week, as a
// count only (More: at least that many), never their working notes' titles.
type MemGlance struct {
	Total int       `json:"total"`
	About []MemItem `json:"about"`
	Tools []MemTool `json:"tools"`
}

// MemItem is one memory as Settings › 记忆 shows it (D321): its title, Kind
// (preference, decision, fact, other), By (said, tool, you, mem), From (the
// tool's own name, for By tool) and when. Past (D710) is the memory this one
// replaced when it was corrected, when Nowledge Mem answered it.
type MemItem struct {
	ID    string       `json:"id"`
	Title string       `json:"title"`
	Kind  string       `json:"kind"`
	By    string       `json:"by"`
	From  string       `json:"from,omitempty"`
	At    string       `json:"at,omitempty"`
	Past  *MemItemPast `json:"past,omitempty"`
}

// MemItemPast is a corrected memory's past (D710), from Nowledge Mem's own
// EVOLVES chain (`nmem graph evolves`, the supersede link a correction
// writes): what it said before, who wrote the original and when, and when the
// correction happened. Only the person's corrections count (the reason Ducter
// writes on `m supersede`), never Mem's own "enriches" edges; a memory with no
// such link has no past, and nothing is shown, never an invented one.
type MemItemPast struct {
	Title   string `json:"title"`
	By      string `json:"by,omitempty"`
	From    string `json:"from,omitempty"`
	At      string `json:"at,omitempty"`
	FixedAt string `json:"fixedAt"`
}

// MemTool is another AI tool on the same Mem, and how many working notes it
// saved in the last 7 days (D321).
type MemTool struct {
	From  string `json:"from"`
	Count int    `json:"count"`
	More  bool   `json:"more,omitempty"`
}

// MemForget forgets one memory on Settings › 记忆 by Mem's id (D321).
type MemForget struct {
	T  string `json:"t"` // "mem_forget"
	ID string `json:"id"`
}

// MemFix fixes one memory's words on Settings › 记忆 by Mem's id (D321).
// D652: Kind is the row's kind, so the replacement Mem keeps it.
// D708: Seq is the 想起了 line it came from (the card's 改), so the corrected
// words follow that line on every client.
type MemFix struct {
	T     string `json:"t"` // "mem_fix"
	ID    string `json:"id"`
	Title string `json:"title"`
	Kind  string `json:"kind,omitempty"`
	Seq   int64  `json:"seq,omitempty"`
}

// MemDone is the answer to mem_forget / mem_fix, after Nowledge Mem answered
// (D652). OK false: the row is as it was; Why says signed_out,
// unreachable or refused, in D590's words. D708: Seq is echoed for the 想起了
// card's own word.
type MemDone struct {
	ID    string `json:"id"`
	Op    string `json:"op"` // fix | forget
	OK    bool   `json:"ok"`
	Why   string `json:"why,omitempty"`
	Title string `json:"title,omitempty"`
	NewID string `json:"newId,omitempty"`
	Seq   int64  `json:"seq,omitempty"`
}

func decodeMemDone(data []byte, f ServerFrame) (ServerFrame, error) {
	var m MemDone
	if err := json.Unmarshal(data, &m); err != nil {
		return f, err
	}
	f.MemDone = &m
	return f, nil
}

// MemFind searches Mem for Settings › 记忆 (D321); answered by mem_found.
type MemFind struct {
	T string `json:"t"` // "mem_find"
	Q string `json:"q"`
}

// MemFound is what Mem found for a search (OK false: Mem didn't answer).
type MemFound struct {
	Q     string    `json:"q"`
	OK    bool      `json:"ok"`
	Items []MemItem `json:"items"`
}

func decodeMemFound(data []byte, f ServerFrame) (ServerFrame, error) {
	var m MemFound
	if err := json.Unmarshal(data, &m); err != nil {
		return f, err
	}
	f.SavedItems = nil
	f.MemFound = &m
	return f, nil
}

// MemLinkPage is where a Nowledge Mem sign-in link is got (BridgeView.GetLink).
type MemLinkPage struct {
	At  string `json:"at"`
	URL string `json:"url,omitempty"`
}

// BridgeView is Settings › 伙伴's row for the persona's own connection with
// the user's other AI agents (D205). State: update_mem (Home's Mem needs
// updating), ready, no_space, connecting, connected, disconnecting, refused
// (Reason), failed (Detail), unconfirmed. Pinned: DUCTER_BRIDGE=1 on the home.
//
// D225, the home's own Mem command line first: install_mem / installing,
// update_mem / updating (CanRun: one tap does it; else Need: "pipx", "app",
// "other"), sign_in / signing_in (a one-time connect link; SignIn: "used",
// "bad", "failed"), mem_closed (D329: the Mem app on the home is closed;
// BridgeAction{T: "bridge_mem_open"} opens it), local_mem (Mem here isn't a cloud workspace).
type BridgeView struct {
	State    string       `json:"state"`
	Identity string       `json:"identity"`
	Space    *BridgeSpace `json:"space,omitempty"`
	// D755 (D705 (4)): how the place was resolved, in Mem's own order: "mem_target"
	// (the write target), "mem_default" (a write_default mark), "recommended", or "picked"
	// (the person's remembered pick). Absent on pick_space and after the connect.
	PlaceWhy string `json:"placeWhy,omitempty"`
	// D757 (research/258 item 3): Reads are the places this home reads the
	// partner's mailbox in: the connection's own place first, then each
	// per-Space reader. A per-place reader is not a home. Wide says Mem's one
	// identity inbox reads every Space (D400), so Reads names only the
	// connection's own place. LastArrival is when the last message arrived
	// (ms, from the Log's newest incoming bridge_msg).
	Reads       []BridgePlaceRead `json:"reads,omitempty"`
	Wide        bool              `json:"wide,omitempty"`
	LastArrival int64             `json:"lastArrival,omitempty"`
	// D334: Unread are the Spaces Mem refused the home a reader for: one quiet
	// problem row with 再试一次 where a recheck helps (D757).
	Unread []BridgeUnread `json:"unread,omitempty"`
	// D705 (issue 284): on "pick_space", the "Only me" places Mem lists
	// with no mark: the person picks one in Settings (the home remembers it;
	// the connect still runs only on their tap). On a resolved place with
	// several of them, the same places, for the setup's done step's 换个地方.
	Candidates []BridgeSpace `json:"candidates,omitempty"`
	Home       string        `json:"home,omitempty"`
	Reason     string        `json:"reason,omitempty"`
	Detail     string        `json:"detail,omitempty"`
	// D669 (#4): Code is an unregistered Mem refusal code, kept as a fact
	// behind 详情, never a line.
	Code   string `json:"code,omitempty"`
	Pinned bool   `json:"pinned,omitempty"`
	CanRun bool   `json:"canRun,omitempty"`
	// D340: Asks: on ready, this home connects only when asked (not the
	// person's own home), so the switch shows off until it is flipped.
	Asks bool `json:"asks,omitempty"`
	// D329: CanOpen: on mem_closed, the home can open the Nowledge Mem app.
	CanOpen bool   `json:"canOpen,omitempty"`
	Need    string `json:"need,omitempty"`
	// D432: Cmd: on need pipx, the one command that puts it in on the home.
	Cmd    string `json:"cmd,omitempty"`
	SignIn string `json:"signIn,omitempty"`
	// D816 (research/258 item 4): GetLink is, while the home's Mem
	// isn't signed in, the page where the person gets a sign-in link: At
	// "cloud" (Mem Cloud's Connectors page) or "server" (their own server's
	// page) with its URL, or "app" (the Nowledge Mem app on the home, which
	// the home opens).
	GetLink *MemLinkPage `json:"getLink,omitempty"`
	Version string       `json:"version,omitempty"`
	// D295: Where Mem keeps the memories: cloud, local (the Mem app or a
	// Vault on the home), or server (the person's own Mem server).
	Where string `json:"where,omitempty"`
	// D691 (issue #277): a server of the person's own, named by its
	// api_url (host, and the page to open); nil when Mem is not one.
	Server *MemServer `json:"server,omitempty"`
	// D257: Newer is Mem's own word that a newer nmem is out: its version,
	// or "" when Mem didn't name it; nil when none is.
	Newer *string `json:"newer,omitempty"`
	// D229: Upkeep is the one quiet thing worth doing to the home's Mem
	// (Kind "move" or "update"); Done what was just done ("installed",
	// "updated", "moved"); Kept: it failed and the old copy still works.
	Upkeep *BridgeUpkeep `json:"upkeep,omitempty"`
	Done   string        `json:"done,omitempty"`
	Kept   bool          `json:"kept,omitempty"`
	// D324: Others are other homes' active connections for the same
	// identity: on "elsewhere" the home that answers now, on "connected" a
	// second reader of the same mailbox.
	Others []BridgeOther `json:"others,omitempty"`
	// D369: Stuck, on "connected": Mem said the partner's mailbox can't be
	// read until Mem sorts it out on its side; Code is Mem's own.
	Stuck *BridgeStuck `json:"stuck,omitempty"`
	// D400: Notices, on "connected": Nowledge Mem itself also tells the
	// person about mail to the partner's identity (bridge notices status).
	Notices bool `json:"notices,omitempty"`
	// D444: Mailboxes, on "connected": the person's own agents in Mem's
	// grouped contact list, by tool, and whether each mailbox takes messages.
	Mailboxes []BridgeMailbox `json:"mailboxes,omitempty"`
	// D730 (issue 284): Backend is the Bridge backend Mem itself
	// reports ("cloud" or "local", never guessed from the URL): on a
	// self-hosted Local server it says the Local Bridge is in use.
	Backend string `json:"backend,omitempty"`
	// D801: Revoke, on a connected Local Bridge, is what 断开 reaches
	// in Mem's own word: "server" (the server ends this computer's
	// connection, nmem 0.10.127) or "device" (only this computer's Context,
	// 0.10.126); empty until a connection list was read, and on Cloud.
	Revoke string `json:"revoke,omitempty"`
	// D730 (issue 284): Coverage, on Local: "selected_space_only" —
	// a Context reads one exact Space, so no line claims another Space's
	// mail was read by this one.
	Coverage string `json:"coverage,omitempty"`
	// D730 (issue 284): Transport is the configured endpoint nmem status
	// reports for a self-hosted server (api_url), behind 详情; empty otherwise.
	Transport string `json:"transport,omitempty"`
}

// BridgeMailbox is one tool's mailbox as Mem's contact list says (D444).
type BridgeMailbox struct {
	Harness string `json:"harness"`
	Open    bool   `json:"open"`
	At      int64  `json:"at,omitempty"`
}

// BridgePlaceRead is one place this home reads the partner's mailbox in (D757).
type BridgePlaceRead struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Kind  string `json:"kind,omitempty"`
}

// BridgeUnread is a Space Mem refused the home a reader for (D334): its label,
// Mem's code when it gives one, and the HTTP status (D338: a 404 is asked again
// once a day, and 再试一次 rechecks now).
type BridgeUnread struct {
	Label  string `json:"label"`
	Code   string `json:"code,omitempty"`
	Status int    `json:"status,omitempty"`
}

// BridgeStuck is Mem's word that a mailbox needs sorting out on its side (D369).
type BridgeStuck struct {
	Code string `json:"code"`
}

// BridgeOther is another home's connection (D324): Label as Mem lists it,
// Home the computer it names ("" for a label from before D324), Stuck when
// Mem wouldn't end it from here (it is ended on that computer).
type BridgeOther struct {
	Label string `json:"label"`
	Home  string `json:"home,omitempty"`
	Stuck bool   `json:"stuck,omitempty"`
	// SeenAt (D433): when Mem last saw that computer (ms), when it says.
	SeenAt int64 `json:"seenAt,omitempty"`
}

// BridgeUpkeep is D229's quiet upkeep of the home's Mem: Kind "move" or
// "update"; Detail and Kept when the last try didn't work.
type BridgeUpkeep struct {
	Kind   string `json:"kind"`
	Detail string `json:"detail,omitempty"`
	Kept   bool   `json:"kept,omitempty"`
}

// BridgeSpace is the user's own place in Mem ("Only me"): label and exact id.
type BridgeSpace struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	// D705 (issue 284): the one real fact that tells it apart from the
	// other personal places in the pick (never an invented number).
	Fact *BridgeSpaceFact `json:"fact,omitempty"`
}

// BridgeSpaceFact is one real fact under a personal place's name, as core
// read it from Mem's passive setup candidate: its own description, its memory
// count, when it was last written, who may read it, or its short id (the last
// resort for identical names).
type BridgeSpaceFact struct {
	Kind string `json:"kind"` // description, memories, lastWritten, readers, id
	Text string `json:"text,omitempty"`
	N    int    `json:"n,omitempty"`
	At   string `json:"at,omitempty"`
}

// BridgeAction is 连上 / Connect or 断开 / Disconnect (D205): T is
// "bridge_connect" or "bridge_disconnect"; fresh settings frames answer.
// D324: "bridge_only_here" is 改由这台收 / 只留这台 (connect here if needed,
// then end the other homes' connections).
type BridgeAction struct {
	T string `json:"t"`
}

// BridgePickSpace is D705 (issue 284): the person picked which of several
// "Only me" places the home uses for the connect (T "bridge_pick_space",
// SpaceID one of the row's candidates). A local write for this home, never a
// Mem write: 接上 is still the Go.
type BridgePickSpace struct {
	T       string `json:"t"`
	SpaceID string `json:"spaceId"`
}

// BridgeMemSignIn is D225's 登录: a one-time connect link for the home's
// nmem (T "bridge_mem_sign_in"); BridgeAction{T: "bridge_mem_install"} is
// 装上 / 更新.
type BridgeMemSignIn struct {
	T    string `json:"t"`
	Link string `json:"link"`
}

// BrainNow is the brain in use, and why when it isn't the one set.
type BrainNow struct {
	Brain
	// Auto: the user never chose; core picked it. Why: the reason when it
	// isn't the setting ("only_codex"; "only_signed_in" for another agent, D177).
	Auto bool   `json:"auto"`
	Why  string `json:"why,omitempty"`
	// Models are the ones it may think with on the home (D150); none: its
	// own default model.
	Models []BrainModel `json:"models,omitempty"`
	// Held is D435: its own agent ran out (or its turns fail) and is held
	// until Until; Why "held" when another agent answers meanwhile.
	Held *BrainHeld `json:"held,omitempty"`
	// Budget is D449: it thinks on a free key; about how many requests
	// are left today, and when the provider's day comes back.
	Budget *FreeBudget `json:"budget,omitempty"`
}

// FreeBudget is a free key's day (D449): Provider ("openrouter",
// "google"), its daily cap when known (Limit), about how many are left
// (Left, nil when unknown), when it comes back (ResetsAt), and Out when
// the day's cap is spent.
type FreeBudget struct {
	Provider string `json:"provider"`
	Limit    *int   `json:"limit,omitempty"`
	Left     *int   `json:"left,omitempty"`
	ResetsAt string `json:"resetsAt"`
	Out      bool   `json:"out,omitempty"`
}

// FreeTierName is the provider's own name for a free tier (D449).
func FreeTierName(p string) string {
	switch p {
	case "openrouter":
		return "OpenRouter"
	case "google":
		return "Gemini"
	}
	return p
}

// BrainHeld is the partner's own agent held after a turn failed on it
// (D435): From, held for Why ("quota", "rate_limited", "error") until
// Until (the reset when ResetKnown, else Ducter's next try). Waits: no
// other agent can answer, so messages are answered at Until, in order.
type BrainHeld struct {
	From       string `json:"from"`
	Why        string `json:"why"`
	Until      string `json:"until"`
	ResetKnown bool   `json:"resetKnown"`
	Waits      bool   `json:"waits,omitempty"`
	// Free is D449: the cap is a free tier's ("openrouter", "google"),
	// said with the provider's name and its own reset.
	Free string `json:"free,omitempty"`
	// Trouble is what went wrong when the provider's answer said (#980), and
	// Say the home's own line about it, by language.
	Trouble *AiTrouble        `json:"trouble,omitempty"`
	Say     map[string]string `json:"say,omitempty"`
	// Yours: only the person can mend it (a key, a balance, a model).
	Yours bool `json:"yours,omitempty"`
}

// AiTrouble is why an AI couldn't answer (#980): Kind "auth", "balance",
// "model", "refused", "unreachable", "silent" or "slow" (its computer was
// too slow to start it, D1247); Detail the provider's own
// short words, shown behind See why; Status its HTTP status, never shown.
type AiTrouble struct {
	Kind     string `json:"kind"`
	Provider string `json:"provider,omitempty"`
	Model    string `json:"model,omitempty"`
	Status   int    `json:"status,omitempty"`
	Detail   string `json:"detail,omitempty"`
	// Next is the model Ducter moved to by itself: nothing left to do.
	Next string `json:"next,omitempty"`
}

// Way is where the person mends it: "thinks" (Settings › Partner, what the
// partner thinks with), "devices" (an agent's own sign-in), or nowhere in
// Ducter (ai-trouble.ts troubleWay).
func (t AiTrouble) Way() string {
	switch {
	case t.Next != "":
		return ""
	case t.Kind == "auth" && t.Provider == "":
		return "devices"
	case t.Kind == "auth", t.Kind == "model", t.Kind == "refused", t.Kind == "silent":
		return "thinks"
	}
	return ""
}

// BrainModel is one model the partner may think with: Kind smart or fast
// where Ducter's tier table knows it, empty for a model only the agent's
// live list names (D390); Default: what the agent runs when none is named.
type BrainModel struct {
	ID      string `json:"id"`
	Label   string `json:"label"`
	Kind    string `json:"kind,omitempty"`
	Default bool   `json:"default,omitempty"`
	// Efforts are its effort levels from the live list (D536); none: no
	// effort to pick.
	Efforts       []string `json:"efforts,omitempty"`
	DefaultEffort string   `json:"defaultEffort,omitempty"`
}

// BrainOption is one agent a partner may think with on the home, with its
// models (D536; the settings frame, with more than one partner).
type BrainOption struct {
	Harness string       `json:"harness"`
	Models  []BrainModel `json:"models"`
}

// Forgot says how a memory_forget went: "mem" (Mem forgot it) or
// "hidden" (only no longer shown here).
type Forgot struct {
	Seq int64  `json:"seq"`
	How string `json:"how"`
}

// Undid is how a memory_undo went when it didn't (D329): Mem didn't answer.
type Undid struct {
	Seq int64 `json:"seq"`
	OK  bool  `json:"ok"`
}

// DefaultAfterChoices are the choices for Settings.DefaultAfterMin.
var DefaultAfterChoices = []int{10, 30, 60, 120}

// ---------- Devices and abilities (D43, D51) ----------

// Ability ids: web 上网 · computer 用电脑 · remote 远程打开 · phone 用手机 ·
// call 打电话.
const (
	AbilityWeb      = "web"
	AbilityComputer = "computer"
	AbilityRemote   = "remote"
	AbilityPhone    = "phone"
	AbilityCall     = "call"
)

// Ability states: later = not in this version (locked, "以后会有");
// unavailable = can't be added here (Reason says why).
const (
	AbilityOn          = "on"
	AbilityOff         = "off"
	AbilityUnavailable = "unavailable"
	AbilityLater       = "later"
)

// Device states (glossary: 醒着 / 睡着了 / 连不上).
const (
	DeviceAwake       = "awake"
	DeviceAsleep      = "asleep"
	DeviceUnreachable = "unreachable"
)

// Allowance is what a harness reported of its quota; never estimated.
type Allowance struct {
	Left     float64 `json:"left"` // 0..1
	ResetsAt string  `json:"resetsAt,omitempty"`
	SharedBy int     `json:"sharedBy,omitempty"`
}

// AcpCapabilities is what a local ACP agent (a plugin, kind "agent", issue #343) was observed
// to negotiate: the wire version, the advertised transports, and the degraded keys the task
// card's line is built from. Never assumed from the version name.
type AcpCapabilities struct {
	Version         int      `json:"version"`
	Spec            string   `json:"spec,omitempty"`
	Streaming       bool     `json:"streaming"`
	Tools           bool     `json:"tools"`
	Resume          bool     `json:"resume"`
	Permission      bool     `json:"permission"`
	PermissionModes []string `json:"permissionModes,omitempty"`
	Mcp             []string `json:"mcp,omitempty"`
	Images          bool     `json:"images"`
	Steer           bool     `json:"steer"`
	Degraded        []string `json:"degraded,omitempty"`
}

type DeviceHarness struct {
	Harness string `json:"harness"`
	// Name (issue #343): an ACP agent plugin's own name, never its id.
	Name string `json:"name,omitempty"`
	// Acp (issue #343): this row is a local ACP agent plugin, not a built-in harness.
	Acp       bool       `json:"acp,omitempty"`
	Installed bool       `json:"installed"`
	LoggedIn  bool       `json:"loggedIn"`
	Allowance *Allowance `json:"allowance,omitempty"`
	// Models this account offers, when it lists them; CanBePartner: it can
	// be what the partner thinks with here; Billing: plan | usage.
	Models       []HarnessModel `json:"models,omitempty"`
	CanBePartner bool           `json:"canBePartner"`
	Billing      string         `json:"billing,omitempty"`
	// NoWebTasks (D777, issue #365): it never takes a task that reads
	// web pages (D416), said beside its Use it for tasks switch.
	NoWebTasks bool `json:"noWebTasks,omitempty"`
	// D156: the installed version, how it was installed (npm, brew,
	// installer, app, ducter, unknown), the newest on that channel, whether
	// it can be updated from here, where it stands against the versions
	// Ducter verified, and an update under way.
	Version        string       `json:"version,omitempty"`
	How            string       `json:"how,omitempty"`
	Latest         string       `json:"latest,omitempty"`
	Available      bool         `json:"available,omitempty"`
	Standing       string       `json:"standing,omitempty"`
	LatestVerified *bool        `json:"latestVerified,omitempty"`
	Update         *AgentUpdate `json:"update,omitempty"`
	// D169: Nowledge Mem's plugin for this agent, for the user's own use of
	// it outside Ducter; nil when memory is off or the check can't tell.
	Mem *MemPluginView `json:"mem,omitempty"`
	// D363: Ducter can put it on that device from here (安装); putting it
	// there now (or why it didn't); its sign-in running there now.
	Installable bool             `json:"installable,omitempty"`
	Setup       *AgentSetupState `json:"setup,omitempty"`
	Login       *AgentLoginState `json:"login,omitempty"`
	// D416: why it can't run although something of it is there.
	Trouble *AgentTrouble `json:"trouble,omitempty"`
	// Slot (D820, where.md §21): another account of this agent on
	// this computer, the n-th (2, 3…), in a folder Ducter keeps; 0: the
	// person's own sign-in. Who: the signed-in email or name, as the agent
	// says it (the home's own rows only).
	Slot int    `json:"slot,omitempty"`
	Who  string `json:"who,omitempty"`
}

// AgentTrouble is an agent partly there (D416): too_old (Need: the version
// it must reach), broken (its command line doesn't answer), app_only (only
// its desktop app App, no command line), root (D549: it refuses to run as
// root, and Ducter runs as root there), coming (D625: this build cannot run
// it yet), node_old (D630: the runtime needs a newer Node than Ducter
// runs; Need is the floor).
type AgentTrouble struct {
	Kind string `json:"kind"`
	Need string `json:"need,omitempty"`
	// From is "cursor" when the too_old copy is Cursor's older command line (D1299):
	// its own updater turns it into Grok Build.
	From string `json:"from,omitempty"`
	App  string `json:"app,omitempty"`
	// Have is node_old's current Node version (D630), Need its floor, and Via where the
	// probe read it: "ducter" (Ducter's own tools folder, which Ducter updates) or "system".
	Have string `json:"have,omitempty"`
	Via  string `json:"via,omitempty"`
}

// AgentSetupState is an agent being put on a device (D363): queued |
// installing | failed, with why it failed (network | space | unsupported |
// failed | no_answer) and the installer's last line. no_answer (issue #368):
// installed, but its own --version gives nothing back there; Node says its
// Node is below what it needs, else Detail is its own first line.
type AgentSetupState struct {
	Phase  string          `json:"phase"`
	Pct    int             `json:"pct,omitempty"`
	Reason string          `json:"reason,omitempty"`
	Detail string          `json:"detail,omitempty"`
	Node   *AgentSetupNode `json:"node,omitempty"`
}

// AgentSetupNode is the Node an agent's entry runs under (Have) and the
// lowest its package accepts (Need), when Have is below Need.
type AgentSetupNode struct {
	Have string `json:"have"`
	Need string `json:"need"`
}

// AgentLoginState is an agent's own sign-in running on that device (D363):
// starting | waiting (URL, Codex's Code; Paste: Claude's page gives a code
// to paste back) | checking | done | failed | expired | terminal (pi: what to
// run there). Reason: device_off | wrong_code | wrong_key | no_balance |
// offline | failed. D371: Key, DeepSeek Harness signs in with a DeepSeek API
// key pasted here (URL: where one is made); App, the app Ducter just opened on
// that Mac to sign in with the DeepSeek account. D518: done only once the
// agent's own check says signed in; Reason not_seen (its sign-in ended, the
// agent still says signed out), slow (D1247: that check didn't answer in time)
// and no_answer (a pasted code got no answer);
// Until, when a waiting sign-in stops by itself (ms since the epoch).
type AgentLoginState struct {
	State   string `json:"state"`
	URL     string `json:"url,omitempty"`
	Code    string `json:"code,omitempty"`
	Paste   bool   `json:"paste,omitempty"`
	Key     bool   `json:"key,omitempty"`
	App     string `json:"app,omitempty"`
	Reason  string `json:"reason,omitempty"`
	Command string `json:"command,omitempty"`
	Until   int64  `json:"until,omitempty"`
}

// AgentSetupReq is 安装, 登录, a pasted code, 不登录了 or a look again on a
// device's agents (D363). Answered with agent_setup_result only when the
// device can't take it; progress comes as fresh devices frames.
type AgentSetupReq struct {
	T         string   `json:"t"` // "agent_setup"
	Device    string   `json:"device"`
	Action    string   `json:"action"` // install | login | code | cancel | look
	Harnesses []string `json:"harnesses,omitempty"`
	Harness   string   `json:"harness,omitempty"`
	Code      string   `json:"code,omitempty"`
	// Slot (D820, where.md §21): one of the agent's other accounts
	// there (2, 3…), or "new" with login to sign another one in.
	Slot any `json:"slot,omitempty"`
}

// MemPluginView is one agent's Nowledge Mem line (D169), from Mem's own
// local check: installed (Version; never "working": the check doesn't
// prove the agent loads it), absent, update, or review (Why: multiple |
// unclear). TaskID: a setup task for it is open now.
type MemPluginView struct {
	State     string `json:"state"`
	Version   string `json:"version,omitempty"`
	Why       string `json:"why,omitempty"`
	TaskID    string `json:"taskId,omitempty"`
	CheckedAt string `json:"checkedAt,omitempty"`
	// D375: Busy: Mem's own `nmem connect --tool` is putting it in now;
	// Fresh: just put in by it (the agent uses it once restarted).
	// D552: Busy also while its setup task is being opened; Updated: a
	// setup task just updated it (installed, at Version), until the next check.
	Busy    bool `json:"busy,omitempty"`
	Fresh   bool `json:"fresh,omitempty"`
	Updated bool `json:"updated,omitempty"`
	// D597: Handed: Ducter's direct update didn't take, so a task (TaskID)
	// finishes it; Stuck: it didn't take and no task could, 更新 stays.
	Handed bool `json:"handed,omitempty"`
	Stuck  bool `json:"stuck,omitempty"`
	// D466: Available: update, the newer version Mem's own `plugins check`
	// offers (from Version to it); Versions: review "multiple", each copy's
	// version, oldest first.
	Available string   `json:"available,omitempty"`
	Versions  []string `json:"versions,omitempty"`
	// D683: the setup task that last tried this and ended with the same state still there (Mem's
	// check still says several copies, still can't tell, or still absent). Facts only: id, kind, outcome.
	LastTry *MemPluginLastTry `json:"lastTry,omitempty"`
}

// MemPluginLastTry is the last setup task that ended without changing what Mem's check saw.
type MemPluginLastTry struct {
	TaskID  string `json:"taskId"`
	Kind    string `json:"kind"`    // tidy | review | install
	Outcome string `json:"outcome"` // failed | stopped | still
}

// MemPluginAsk is Ducter's one card offering Nowledge Mem for an agent on a
// computer (D169): Go installs it by a task there; Hold (先不装) is the default.
type MemPluginAsk struct {
	Device     string `json:"device"`
	DeviceName string `json:"deviceName"`
	Harness    string `json:"harness"`
}

// AgentUpdate is one AI agent's update on a device (D156): waiting,
// updating, checking, done or failed with a reason.
type AgentUpdate struct {
	Phase      string `json:"phase"`
	From       string `json:"from"`
	To         string `json:"to,omitempty"`
	Reason     string `json:"reason,omitempty"`
	Detail     string `json:"detail,omitempty"`
	RolledBack bool   `json:"rolledBack,omitempty"`
	At         string `json:"at,omitempty"`
	By         string `json:"by,omitempty"`
	AgentProgress
}

// AgentProgress is D362's live part of a running agent update: Step
// "downloading" (Got/Size bytes; Size 0 when the source doesn't say) or
// "installing", Since (ISO) when the updater began, and SlowMs after which
// it is slower than usual there. The same on an Update all step.
type AgentProgress struct {
	Step   string `json:"step,omitempty"`
	Got    int64  `json:"got,omitempty"`
	Size   int64  `json:"size,omitempty"`
	Since  string `json:"since,omitempty"`
	SlowMs int64  `json:"slowMs,omitempty"`
}

// Running reports an agent update under way.
func (u *AgentUpdate) Running() bool {
	return u != nil && (u.Phase == "waiting" || u.Phase == "updating" || u.Phase == "checking")
}

// AbilityOwn is why Ducter's own browser can't start on a computer whose 上网 is on. Line: one to run beside Chrome's words.
type AbilityOwn struct {
	Reason string `json:"reason"`
	Detail string `json:"detail"`
	Line   string `json:"line,omitempty"`
}

type DeviceAbility struct {
	ID     string `json:"id"`
	State  string `json:"state"`
	Reason string `json:"reason,omitempty"` // cua_missing | cua_old | env_off | home_only | no_address | unknown_device | failed | worker_old | offline
	Detail string `json:"detail,omitempty"`
	// web only (D130): where browser tasks run. WhereChrome = the user's own Chrome through an
	// AI agent's own browser tools (no cua-driver needed); WhereDucter = Ducter's own browser.
	Where string `json:"where,omitempty"`
	// Own (D1230): 上网 is on, and Ducter's own browser, which a task needs, can't start there.
	Own *AbilityOwn `json:"own,omitempty"`
	// Tap (D1230): an older Ducter there doesn't look again by itself: Try again once the line was run.
	Tap bool `json:"tap,omitempty"`
	// Experimental: Ducter's browser in its container; the chip says so.
	Experimental bool `json:"experimental,omitempty"`
	// Setup (D151): "installing" while Ducter installs its own browser here
	// (and D217: its phone).
	Setup string `json:"setup,omitempty"`
	// Step (D217): how far installing the phone is.
	Step *PhoneInstallStep `json:"step,omitempty"`
	// Running (D217): Ducter's phone is on right now.
	Running bool `json:"running,omitempty"`
	// Perms (D235): macOS's two switches for cua-driver on that Mac.
	Perms *ComputerPerms `json:"perms,omitempty"`
}

const (
	WhereChrome = "chrome"
	WhereDucter = "ducter"
)

type DeviceView struct {
	// Exit (D840, issue #433): 出口 / Exit on this computer, read from that
	// computer's own setting (never another's): direct, or a proxy for every
	// site or only the listed ones. Absent from an older Ducter.
	Exit      *ExitView       `json:"exit,omitempty"`
	ID        string          `json:"id"` // "local" for the machine Ducter runs on
	Name      string          `json:"name"`
	Kind      string          `json:"kind"` // laptop | mini | server | phone
	Home      bool            `json:"home"`
	State     string          `json:"state"`
	LastSeen  string          `json:"lastSeen,omitempty"`
	Version   string          `json:"version,omitempty"`
	Harnesses []DeviceHarness `json:"harnesses"`
	// Accounts (D820, where.md §21): the agents' other accounts here,
	// each a row of its own, kept beside Harnesses (one row per agent).
	Accounts  []DeviceHarness `json:"accounts,omitempty"`
	Abilities []DeviceAbility `json:"abilities"`
	// Update is where its Ducter stands against the latest release (D148).
	Update   *DeviceUpdate `json:"update,omitempty"`
	Platform string        `json:"platform,omitempty"` // linux-x64, darwin-arm64…
	// Computer is the computer it runs on (D155): an app window and the
	// command line on it fold into its card.
	Computer string `json:"computer,omitempty"`
	// AlwaysOn: it doesn't sleep (a server, a desktop Mac), so long work
	// keeps going there (D157).
	AlwaysOn bool `json:"alwaysOn,omitempty"`
	// Via is how a connected worker reaches the home now (D293).
	Via *DeviceVia `json:"via,omitempty"`
	// Mem is Nowledge Mem on a computer for tasks (D366): only on a worker,
	// only while memory is on and the home's Mem is connected.
	Mem *DeviceMemView `json:"mem,omitempty"`
	// Records is the person's own AI agents' records on a computer for tasks
	// (D377): only on a worker that says it, while looking is on at the home.
	Records *DeviceRecordsView `json:"records,omitempty"`
	// Tidied is the working copies Ducter tidied away on this computer so far
	// and the room it freed (D514): the card's one quiet line.
	Tidied *DeviceTidied `json:"tidied,omitempty"`
	// NotReady is the Autos this computer serves whose last Ready check found
	// something missing here (D890): one quiet line each.
	NotReady []DeviceNotReady `json:"notReady,omitempty"`
	// Resources is what Ducter measured on this computer itself (D538): its
	// memory, cores, disk and the kernel's out-of-memory stops.
	Resources *DeviceResources `json:"resources,omitempty"`
	// Folder (D611) is this computer's Ducter folder and why it is that path:
	// env means DUCTER_FOLDER is set there and Settings can't move it.
	Folder *DeviceFolder `json:"folder,omitempty"`
}

// DeviceFolder is a computer's Ducter folder (D611).
type DeviceFolder struct {
	Path string `json:"path"`
	Why  string `json:"why,omitempty"` // env | chosen | data | default | fallback
}

// DeviceResources is a computer's own measurements, in bytes (D538,
// packages/protocol/src/index.ts DeviceResources).
type DeviceResources struct {
	At        string   `json:"at"`
	MemTotal  float64  `json:"memTotal"`
	MemFree   float64  `json:"memFree"`
	Cores     int      `json:"cores"`
	Load      *float64 `json:"load,omitempty"`
	SwapTotal *float64 `json:"swapTotal,omitempty"`
	DiskFree  *float64 `json:"diskFree,omitempty"`
	DiskTotal *float64 `json:"diskTotal,omitempty"`
	CPU       string   `json:"cpu,omitempty"`
	GPU       string   `json:"gpu,omitempty"`
	OOM       []string `json:"oom,omitempty"`
}

// DeviceTidied counts the working copies tidied away on a computer (D514).
type DeviceTidied struct {
	Count int     `json:"count"`
	Bytes float64 `json:"bytes"`
}

// DeviceRecordsView is the person's own AI agents' records on a computer for
// tasks (D377): State unasked | on | off (the person's yes, saved on that
// computer); Agents: the agents that kept records there, and when each last
// wrote (file times alone).
type DeviceRecordsView struct {
	State  string               `json:"state"`
	Agents []DeviceRecordsAgent `json:"agents"`
}

// DeviceRecordsAgent is one agent on DeviceRecordsView.
type DeviceRecordsAgent struct {
	Agent  string `json:"agent"`
	LastAt string `json:"lastAt"`
}

// RecordsAllowReq is 读它们留下的记录 (On) or 别再看了 for the person's own
// agents' records on a computer for tasks (D377). Answered with
// records_allow_result only when the computer can't take it.
type RecordsAllowReq struct {
	T      string `json:"t"` // "records_allow"
	Device string `json:"device"`
	On     bool   `json:"on"`
}

// DeviceMemView is Nowledge Mem on a computer for tasks (D366): State absent
// (no Mem command line there) | sign_in | ready; Agents: the AI agents there
// Mem's check says are connected to it; Step: installing | connecting |
// failed now (Reason network | space | unsupported | bad_link | used |
// unreachable | refused | old | failed), nil when idle.
type DeviceMemView struct {
	State       string         `json:"state"`
	Installable bool           `json:"installable,omitempty"`
	Version     string         `json:"version,omitempty"`
	Agents      []string       `json:"agents,omitempty"`
	Step        *DeviceMemStep `json:"step,omitempty"`
	// D375: Health is what Mem's own doctor there says is wrong; Ours: its
	// command line there is Ducter's own copy, so Ducter can update it.
	Health *MemHealth `json:"health,omitempty"`
	Ours   bool       `json:"ours,omitempty"`
	// D386: Theirs is the person's own nmem there when it is too old to sign
	// in (Ducter never changes it); How: pipx | uv | pip, when its install says.
	Theirs *DeviceMemTheirs `json:"theirs,omitempty"`
	// D393: Carried: the home carries Mem to the tasks there from its own one
	// connection; this computer's own Mem then concerns only the person's own
	// sessions there, offered quietly.
	Carried bool `json:"carried,omitempty"`
}

// DeviceMemTheirs is the person's own Mem command line on a computer for
// tasks, too old to sign in (D386).
type DeviceMemTheirs struct {
	Old bool   `json:"old"`
	How string `json:"how,omitempty"`
}

// DeviceMemStep is the step under way on DeviceMemView, or how it ended.
type DeviceMemStep struct {
	Phase  string `json:"phase"`
	Pct    int    `json:"pct,omitempty"`
	Reason string `json:"reason,omitempty"`
	Detail string `json:"detail,omitempty"`
}

// MemSetupReq is 装上 or 登录 (with the pasted one-time link, never kept)
// or 接上 for Nowledge Mem on a computer for tasks (D366). Answered with
// mem_setup_result only when the computer can't take it.
type MemSetupReq struct {
	T      string `json:"t"` // "mem_setup"
	Device string `json:"device"`
	Action string `json:"action"` // install | connect | look (D375)
	Link   string `json:"link,omitempty"`
}

// DeviceVia is how a device reaches the home now (D293): Kind is "local"
// (the home's own computer), "lan", "tailnet", "domain" or "tunnel"; Sealed
// says nobody in between can read it (false through Cloudflare, or plain
// http on a network).
type DeviceVia struct {
	Kind   string `json:"kind"`
	Sealed bool   `json:"sealed"`
}

// ReachWay is one way to reach the home (D293): its kind, its address,
// whether pairing links lead with it, and whether it answers ("up", "down",
// "unknown").
type ReachWay struct {
	Kind      string `json:"kind"`
	URL       string `json:"url"`
	Primary   bool   `json:"primary,omitempty"`
	State     string `json:"state,omitempty"`
	CheckedAt string `json:"checkedAt,omitempty"`
}

// HomeKey is the home's key as devices pin it (D293): the raw Ed25519
// public key and its fingerprint, both base64url.
type HomeKey struct {
	Key string `json:"key"`
	FP  string `json:"fp"`
}

// DeviceUpdate is a device's version against the latest release, and an
// update under way (D148). How: self (it updates itself: a Linux server, a container) |
// app (through Ducter.app on that Mac) | source (run from source) | image (its
// container can't put this version in by itself: a new image) | manual
// (too old to update from here). Phase: downloading | verifying | waiting |
// restarting | done | failed; empty when idle.
type DeviceUpdate struct {
	Current   string `json:"current"`
	Latest    string `json:"latest,omitempty"`
	Available bool   `json:"available"`
	// NotesBy is what's new per language ("zh", "en"), short whole lines;
	// a card shows its own language's and none otherwise (D172).
	NotesBy  map[string][]string `json:"notesBy,omitempty"`
	Security bool                `json:"security,omitempty"`
	How      string              `json:"how"`
	// FromHere (D187): how "app", and that Mac's Ducter asks its app to
	// update when any client taps 更新.
	FromHere   bool    `json:"fromHere,omitempty"`
	Phase      string  `json:"phase,omitempty"`
	Progress   float64 `json:"progress,omitempty"`
	From       string  `json:"from,omitempty"`
	To         string  `json:"to,omitempty"`
	Reason     string  `json:"reason,omitempty"`
	Detail     string  `json:"detail,omitempty"`
	RolledBack bool    `json:"rolledBack,omitempty"`
	At         string  `json:"at,omitempty"`
	CheckedAt  string  `json:"checkedAt,omitempty"`
	// Nightly (how "image"): an updater beside the container replaces it at night; nil: none came by lately.
	Nightly *NightUpdater `json:"nightly,omitempty"`
	// NewImage (D1300, how "image"): this version needs something the container's image hasn't got.
	NewImage bool `json:"newImage,omitempty"`
	// Tried (D1300): the latest one didn't run in that container: the image's line stands beside Try again.
	Tried bool `json:"tried,omitempty"`
}

// NightUpdater is when the updater beside a Ducter in a container last looked, and the nights a newer
// version was out and didn't come in (Why busy | other), only from the third.
type NightUpdater struct {
	LookedAt string `json:"lookedAt"`
	Missed   *struct {
		Nights int    `json:"nights"`
		Why    string `json:"why"`
	} `json:"missed,omitempty"`
}

// UpdateAllItem is one step of Update all (D224): a computer's Ducter
// (Kind "ducter") or one AI agent on a computer ("agent"). State: queued |
// waiting (Busy tasks use it there) | running (Phase, Progress) | done |
// failed (Reason, RolledBack) | skipped (Reason home | offline | stopped).
type UpdateAllItem struct {
	Key        string  `json:"key"`
	Kind       string  `json:"kind"`
	Device     string  `json:"device"`
	DeviceName string  `json:"deviceName"`
	Harness    string  `json:"harness,omitempty"`
	From       string  `json:"from"`
	To         string  `json:"to"`
	State      string  `json:"state"`
	Phase      string  `json:"phase,omitempty"`
	Progress   float64 `json:"progress,omitempty"`
	Busy       int     `json:"busy,omitempty"`
	Wait       string  `json:"wait,omitempty"` // D227: "ducter" (waiting) · "reconnect" (running)
	Retried    bool    `json:"retried,omitempty"`
	Reason     string  `json:"reason,omitempty"`
	Detail     string  `json:"detail,omitempty"`
	RolledBack bool    `json:"rolledBack,omitempty"`
	At         string  `json:"at"`
	AgentProgress
}

// Final reports a step that is over (done, failed or skipped).
func (i *UpdateAllItem) Final() bool {
	return i.State == "done" || i.State == "failed" || i.State == "skipped"
}

// UpdateAllNotNow is what is behind but can't be part of Update all now.
// Why: offline | app_old | source | image | manual.
type UpdateAllNotNow struct {
	Device     string `json:"device"`
	DeviceName string `json:"deviceName"`
	Why        string `json:"why"`
	Items      int    `json:"items"`
}

// UpdateAllPlan is the plan under way, or the last one while it's shown.
type UpdateAllPlan struct {
	ID           string          `json:"id"`
	By           string          `json:"by"`
	StartedAt    string          `json:"startedAt"`
	FinishedAt   string          `json:"finishedAt,omitempty"`
	SupersededBy string          `json:"supersededBy,omitempty"`
	Stopped      bool            `json:"stopped,omitempty"`
	Items        []UpdateAllItem `json:"items"`
}

// UpdateAllView is the devices frame's Update all (D224).
type UpdateAllView struct {
	Offer  []UpdateAllItem   `json:"offer"`
	NotNow []UpdateAllNotNow `json:"notNow"`
	Plan   *UpdateAllPlan    `json:"plan,omitempty"`
}

// MemServer is where a server of the person's own lives (D691, issue #277),
// from `nmem status`.api_url: its host (with port) and the page to open there
// (Mem's web app, `<origin>/app`). Only when Where is "server".
type MemServer struct {
	Host string `json:"host"`
	Page string `json:"page,omitempty"`
}

// CuaSetupView is 装 cua-driver / Install cua-driver running on the home, as
// the devices frame says it (D692, issue #278): state running with the
// seconds since it started, then done (version, when the probe found one),
// failed (the installer's last line), or canceled. The card refreshes from the
// next devices frame either way.
type CuaSetupView struct {
	State   string `json:"state"` // running | done | failed | canceled
	Seconds int64  `json:"seconds,omitempty"`
	Detail  string `json:"detail,omitempty"`
	Version string `json:"version,omitempty"`
}

// Running reports an update under way (not yet done or failed).
func (u *DeviceUpdate) Running() bool {
	return u != nil && (u.Phase == "downloading" || u.Phase == "verifying" || u.Phase == "waiting" || u.Phase == "restarting")
}

// Ability returns the device's ability by id, or nil.
func (d *DeviceView) Ability(id string) *DeviceAbility {
	for i := range d.Abilities {
		if d.Abilities[i].ID == id {
			return &d.Abilities[i]
		}
	}
	return nil
}

type ReachClient struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Platform  string `json:"platform"`
	Connected bool   `json:"connected"`
	LastSeen  string `json:"lastSeen,omitempty"`
	// Form is what kind of client it is (D155): "cli" for the command line
	// on a computer; "app", "web", "ios" or empty for an app.
	Form string `json:"form,omitempty"`
	// Computer is the computer it runs on (its host name), when it said.
	Computer string `json:"computer,omitempty"`
	// Handset is 用这台手机 / Use this phone on an Android phone (D238).
	Handset *HandsetView `json:"handset,omitempty"`
	// Shape is what a handheld is shaped like (D263): "phone", "tablet" or
	// "foldable", as it last said; absent from a home before D263.
	Shape string `json:"shape,omitempty"`
	// Via is how it reaches the home now, while connected (D293).
	Via *DeviceVia `json:"via,omitempty"`
}

// ClientShape is the client's shape as the apps draw it (D263): what it
// said, else an "iPad …" name (D176), else a phone. The web's clientShape
// (packages/protocol) is the same rule.
func (c *ReachClient) ClientShape() string {
	switch c.Shape {
	case "phone", "tablet", "foldable":
		return c.Shape
	}
	if c.Name == "iPad" || strings.HasPrefix(c.Name, "iPad ") {
		return "tablet"
	}
	return "phone"
}

// Reach is who can reach this Ducter from elsewhere, and the address.
type Reach struct {
	Address string        `json:"address,omitempty"`
	Clients []ReachClient `json:"clients"`
	// Anywhere is 从外面连 / From outside on the home (D228); nil = off.
	Anywhere *Anywhere `json:"anywhere,omitempty"`
	// Ways is every way to reach the home, with up or down, and Home its key
	// (D293); a home before D293 sends neither.
	Ways []ReachWay `json:"ways,omitempty"`
	Home *HomeKey   `json:"home,omitempty"`
}

// Anywhere is 从外面连 on the home (D228). How is "own" (an address set
// up some other way, D143) or "cloudflare" (the person's own Cloudflare
// tunnel to their own domain, which Ducter runs). State is "off" (turned off,
// the tunnel kept), "setup" (Setup says how far), "starting", "on" or
// "failed" (Reason: download, unsupported, login, taken, cloudflare,
// unreachable, failed).
type Anywhere struct {
	How      string         `json:"how"`
	State    string         `json:"state"`
	Hostname string         `json:"hostname,omitempty"`
	Reason   string         `json:"reason,omitempty"`
	Detail   string         `json:"detail,omitempty"`
	Since    string         `json:"since,omitempty"`
	Setup    *AnywhereSetup `json:"setup,omitempty"`
}

// AnywhereSetup is the guided setup's progress: each step's state (todo,
// doing, waiting, done, failed), the sign-in link while signing in, and the
// address chosen.
type AnywhereSetup struct {
	TaskID   string         `json:"taskId,omitempty"`
	Steps    []AnywhereStep `json:"steps"`
	Login    *AnywhereLogin `json:"login,omitempty"`
	Hostname string         `json:"hostname,omitempty"`
	Zone     string         `json:"zone,omitempty"`
}

// AnywhereStep is one step of the setup.
type AnywhereStep struct {
	ID     string `json:"id"`
	State  string `json:"state"`
	Reason string `json:"reason,omitempty"`
	Detail string `json:"detail,omitempty"`
}

// AnywhereStepResult is what one setup step answers its agent.
type AnywhereStepResult struct {
	Step     string `json:"step"`
	State    string `json:"state"`
	Waiting  string `json:"waiting,omitempty"`
	URL      string `json:"url,omitempty"`
	Hostname string `json:"hostname,omitempty"`
	Zone     string `json:"zone,omitempty"`
	Reason   string `json:"reason,omitempty"`
	Detail   string `json:"detail,omitempty"`
	Next     string `json:"next,omitempty"`
}

// AnywhereLogin is the Cloudflare sign-in link (Opened: cloudflared opened it
// in this computer's browser).
type AnywhereLogin struct {
	URL    string   `json:"url"`
	Opened bool     `json:"opened"`
	QR     []string `json:"qr,omitempty"`
}

// ClientFrame is any client -> server frame, decoded by its tag (for the
// mock server). Fields of all variants share one struct.
type ClientFrame struct {
	T          string         `json:"t"`
	Persona    string         `json:"persona,omitempty"`
	Cursor     *int64         `json:"cursor,omitempty"`
	Locale     string         `json:"locale,omitempty"`
	Text       string         `json:"text,omitempty"`
	ClientID   string         `json:"clientId,omitempty"`
	DecisionID string         `json:"decisionId,omitempty"`
	Option     string         `json:"option,omitempty"`
	TaskID     string         `json:"taskId,omitempty"`
	Action     string         `json:"action,omitempty"`
	UpToSeq    int64          `json:"upToSeq,omitempty"`
	BeforeSeq  int64          `json:"beforeSeq,omitempty"`
	Limit      int            `json:"limit,omitempty"`
	Device     string         `json:"device,omitempty"`
	Ability    string         `json:"ability,omitempty"`
	On         bool           `json:"on,omitempty"`
	Name       string         `json:"name,omitempty"` // rename_device
	ID         string         `json:"id,omitempty"`   // rule_remove
	Harness    string         `json:"harness,omitempty"`
	Model      string         `json:"model,omitempty"` // task_switch
	Patch      *SettingsPatch `json:"patch,omitempty"`
	Stop       bool           `json:"stop,omitempty"`    // update_all
	Dismiss    bool           `json:"dismiss,omitempty"` // update_all
	Version    string         `json:"version,omitempty"` // notes_seen
	// D654 (private research, 2026-11-27 §3.2): the project row's ⋯.
	Change *ProjectChange `json:"change,omitempty"`
}

// ---------- Server -> client frames ----------

// ServerFrame is any server -> client frame. Fields of all variants share
// one struct; T tells which are set.
type ServerFrame struct {
	T string `json:"t"` // welcome | events | on_hand | task_history | sent | error
	// Keep (D511): keep_result's page (ID is the Keep's); absent: no such Keep.
	Keep *KeepPage `json:"keep,omitempty"`
	// KeepEdit (D533): keep_changed and keep_proposal, read on their own.
	KeepEdit *KeepEditFrame `json:"-"`
	// D893: chat_groups, read on its own.
	ChatGroups *ChatGroupsFrame `json:"-"`
	// D967: the standin frame (its kinds, and the open cards it has an answer ready for).
	StandIn *StandInFrame `json:"-"`
	// D967 phase 2 (the standin frame): decision id to how its waiting default is undone.
	StandInDefaults map[string]string `json:"-"`
	// D662: task_bulk_result / task_bulk_undone, and view_saved's views, read on their own.
	Bulk        *BulkResult `json:"-"`
	Views       []BoardView `json:"-"`
	Persona     string      `json:"persona,omitempty"`
	PersonaName string      `json:"personaName,omitempty"`
	Machine     string      `json:"machine,omitempty"` // welcome: hash of the machine the main runs on
	// Ping (welcome, D293): the home answers {t:"ping"} with {t:"pong"}, so
	// a socket silent for 45 s may be closed and dialled again.
	Ping bool `json:"ping,omitempty"`
	// Can (welcome): what an older home can't do; absent from one.
	Can []string `json:"can,omitempty"`
	// Moving is where the home stands in a move, when that is the first screen (D1211): "new",
	// "arrived" or "leaving". GET /move says the rest.
	Moving string `json:"moving,omitempty"`
	// FP (welcome, ways) is the home's key fingerprint; HomeKey and Ways
	// (ways) its public key and its ways to be reached (D293).
	FP      string     `json:"fp,omitempty"`
	HomeKey string     `json:"key,omitempty"`
	Ways    []ReachWay `json:"ways,omitempty"`
	// Was is the key this device knew the home by before the Ducter it asked for moved in there (D1211).
	Was     string     `json:"was,omitempty"`
	HeadSeq int64      `json:"headSeq,omitempty"`
	Events  []LogEvent `json:"events,omitempty"`
	OnHand  *OnHand    `json:"onHand,omitempty"`
	TaskID  string     `json:"taskId,omitempty"`
	// task_history (D284): the beforeSeq the page was asked with (0 the
	// newest window); More (below) says older events remain.
	BeforeSeq int64 `json:"beforeSeq,omitempty"`
	// task_history (D320): the afterSeq a far page was asked with; More
	// then says newer events remain. task_index: the index, and the
	// FromSeq it was asked from (its turns from there replace the client's).
	AfterSeq *int64        `json:"afterSeq,omitempty"`
	Index    *SessionIndex `json:"index,omitempty"`
	// task_list: the list; absent when the task has none.
	List      *TaskListView `json:"list,omitempty"`
	FromSeq   int64         `json:"fromSeq,omitempty"`
	Delivered Delivery      `json:"delivered,omitempty"` // sent: how a task_send was delivered
	Message   string        `json:"message,omitempty"`
	// action_result: the outcome of a task_action (merge, open_pr, ...).
	Action string `json:"action,omitempty"`
	OK     bool   `json:"ok,omitempty"`
	Ref    string `json:"ref,omitempty"` // merge commit or PR URL
	// action_result: the action was a no-op because the task had already ended
	// (`put_down`; issue #293).
	Already string `json:"already,omitempty"`
	// action_result of a switch (D812): a move to another computer
	// refused, by its reason code; the Switch sheet says it in its own words.
	MoveRefused *MoveRefused `json:"moveRefused,omitempty"`
	// action_result, wb and an error of a task_send (D1159): the no as a
	// code, its facts and its ways on; Message is its English.
	Refusal *Refusal `json:"refusal,omitempty"`
	// action_result of a merge_pr (D1159): asked for, and it merges once it can.
	Waiting bool `json:"waiting,omitempty"`
	// action_result of an undo (D142): the folder changed after the task
	// finished; these would be lost.
	Confirm *UndoConfirm `json:"confirm,omitempty"`
	// folder_changes (D142): the list behind a folder task's Changes.
	FolderChanges *FolderChanges `json:"changes,omitempty"`
	// wb (D214): a workbench answer (ID, OK, Answer) or its refusal (WbError).
	Answer  *WbAnswer `json:"answer,omitempty"`
	WbError string    `json:"error,omitempty"`
	// file_open (D356): the linked file the home now keeps (ID, OK, File),
	// or why it couldn't (WbError: missing | outside | too_big | offline |
	// unsupported | failed, and Message).
	File *MediaRef `json:"file,omitempty"`
	// D1093: the whole linked file, base64, when it is small (the viewer opens without a second fetch).
	Inline string `json:"inline,omitempty"`
	// devices: Your devices and abilities.
	Devices []DeviceView `json:"devices,omitempty"`
	Reach   *Reach       `json:"reach,omitempty"`
	// UpdateAll (D224): 全部更新 / Update all: the offer, what can't be part
	// of it, and the plan under way. update_all_result: OK, Reason
	// (nothing | running | failed), Detail, ID (the plan).
	UpdateAll *UpdateAllView `json:"updateAll,omitempty"`
	// Cua (D692, issue #278): 装 cua-driver running on the home, on the
	// same devices frame.
	Cua *CuaSetupView `json:"cua,omitempty"`
	// ability_result: Device, Ability, On, OK, Reason, Detail.
	// rename_result: Device, OK, Name, Reason (unknown_device | empty |
	// name_taken | home).
	Name    string `json:"name,omitempty"`
	Device  string `json:"device,omitempty"`
	Ability string `json:"ability,omitempty"`
	On      bool   `json:"on,omitempty"`
	Reason  string `json:"reason,omitempty"`
	Detail  string `json:"detail,omitempty"`
	// pair_code: a one-time code, its expiry, and the address, link and QR
	// (rows of "1" dark and "0" light) when a public address is set.
	Code      string   `json:"code,omitempty"`
	ExpiresAt string   `json:"expiresAt,omitempty"`
	Address   string   `json:"address,omitempty"`
	Link      string   `json:"link,omitempty"`
	QR        []string `json:"qr,omitempty"`
	// lend (D347, 加一台做事的电脑 / Add a computer for tasks): Code, ExpiresAt,
	// State (waiting | joined | here), Address, SameNetwork, LendLine (the
	// one line to paste, only to the window that asked), Check (the
	// reachability one-liner), Device and Name once a computer joined.
	SameNetwork bool   `json:"sameNetwork,omitempty"`
	LendLine    string `json:"line,omitempty"`
	Check       string `json:"check,omitempty"`
	// D684 (#270): the PowerShell line and curl.exe check for a Windows PC.
	LendLineWindows string `json:"lineWindows,omitempty"`
	CheckWindows    string `json:"checkWindows,omitempty"`
	// partners (D309): every partner on the home, the default first, and
	// the one this socket shows; a refused add or set says why in WbError.
	Partners []PartnerInfo `json:"partners,omitempty"`
	Shown    string        `json:"shown,omitempty"`
	// Figures are the figure folders the home has checked (#374), on the
	// partners frame: a partner whose Figure is one of their slugs wears it.
	Figures []CustomFigureInfo `json:"figures,omitempty"`
	// settings: the partner's settings, its memory, and how a forget went.
	Settings *Settings `json:"settings,omitempty"`
	Mem      *MemView  `json:"mem,omitempty"`
	// BrainNow is what the partner thinks with right now (D150): Brain,
	// unless core runs it on a signed-in agent instead (Why "only_codex", "only_signed_in").
	BrainNow *BrainNow `json:"brainNow,omitempty"`
	// BrainOptions is D536: with more than one partner, what each one's
	// own 想事情用 may offer.
	BrainOptions []BrainOption `json:"brainOptions,omitempty"`
	Forgot       *Forgot       `json:"forgot,omitempty"`
	// D304: how a memory_correct went: "mem" (Mem took it) or "here" (only here).
	Corrected *Forgot `json:"corrected,omitempty"`
	// D329: Undid says a 撤销 / Undo didn't go through (OK false).
	Undid *Undid `json:"undid,omitempty"`
	// Bridge is the persona's own connection row (D205); nil: nothing to show.
	Bridge *BridgeView `json:"bridge,omitempty"`
	// OwnAgents (D332): the AI agents the person runs themselves on the
	// home (their records' file times); 和你的其他 agent 通信 shows for them.
	OwnAgents []string `json:"ownAgents,omitempty"`
	// Helpers (D494): the home's helpers, named addresses of the person's in
	// Bridge their other agents hand work to; Agent 通信 shows them.
	Helpers []HelperView `json:"helpers,omitempty"`
	// rules: Your rules. candidates: who could do TaskID, best first.
	Rules []RuleView `json:"rules,omitempty"`
	// pins (D381): what is pinned, newest first; Refused: why a pin didn't
	// happen (full, gone, kind), to the asking socket only.
	Pins    []PinView `json:"pins,omitempty"`
	Refused string    `json:"refused,omitempty"`
	// Defaults: the built-in default per kind of work (rules frame, D372).
	Defaults []KindDefault `json:"defaults,omitempty"`
	// RulesMax (D1087, #782): how many rules the home keeps at most (rules frame).
	RulesMax int `json:"max,omitempty"`
	// StandingList (D413): 不用问我的 / Without asking (rules frame).
	StandingList []StandingView `json:"standing,omitempty"`
	// Nevers (D774, #353): connection writes set to Never (rules frame).
	Nevers     []ConnNever `json:"nevers,omitempty"`
	Candidates []Candidate `json:"candidates,omitempty"`
	// connections: the user's connections and what oo is set up with;
	// connection_result: OK, ID, Reason, and Readable (D158): what the
	// added connection can read now; non-nil and empty means connected, but
	// no account there yet; nil means not known.
	Connections []ConnectionView `json:"connections,omitempty"`
	Oo          *OoDetect        `json:"oo,omitempty"`
	ID          string           `json:"id,omitempty"`
	Readable    []OoApp          `json:"readable,omitempty"`
	// connection_reads (D166): 看了哪些 for connection ID.
	Reads []ReadLine `json:"reads,omitempty"`
	// proactive_day (D226): 今天看了什么 / What it looked at today.
	Day *ProactiveDay `json:"day,omitempty"`
	// activity: what the partner is doing while the user waits (D104); nil
	// when its turn ended. Never logged.
	Activity *PartnerActivity `json:"activity,omitempty"`
	// D128 New task. task_new_options: Places and Candidates; task_new_result:
	// OK, ClientID, TaskID, Card, Reason, Message; open_task: TaskID (show it);
	// open_result: TaskID, OK, Apps.
	Places []PlaceChoice `json:"places,omitempty"`
	Models []AgentModels `json:"models,omitempty"` // D202: each agent's models, for the card
	// D204: each computer's Ducter folder (where a clone there goes) or that
	// it is too old to say (task_new_options).
	DucterFolders []DucterFolderView `json:"ducterFolders,omitempty"`
	// D611: folder_change_result: the computer's new folder and why, the old
	// path (FolderFrom), what moved (Projects, Worktrees, Repaired), and the
	// tasks that kept it from moving (FolderTasks; Reason tasks_running).
	Folder      *DeviceFolder `json:"folder,omitempty"`
	FolderFrom  string        `json:"from,omitempty"`
	FolderTasks []FolderTask  `json:"tasks,omitempty"`
	Projects    int           `json:"projects,omitempty"`
	Worktrees   int           `json:"worktrees,omitempty"`
	Repaired    int           `json:"repaired,omitempty"`
	// D204: project_clone_result: the project was already there (same origin).
	// D272: project_new_result too (a folder of that name was there).
	Existed bool `json:"existed,omitempty"`
	// D272: git_login_state: Host (github.com), State (signed_in |
	// signed_out | no_gh | code | failed | cancelled | offline | old),
	// Account, Code and URL (the one-time code and where to enter it),
	// Reason (expired | denied | bad_token | network | install |
	// unsupported | failed), Message. Never a token. D345: State installing
	// (gh being put on the home); GhInstall: on no_gh, how the home would
	// put it there (nil: it can't); GhProgress: the download, 0-100.
	GhInstall  *GhInstallPlan `json:"install,omitempty"`
	GhProgress *float64       `json:"progress,omitempty"`
	Account    string         `json:"account,omitempty"`
	GitHost    string         `json:"host,omitempty"`
	ClientID   string         `json:"clientId,omitempty"`
	Card       *TaskCard      `json:"card,omitempty"`
	Apps       int            `json:"apps,omitempty"`
	// D185: task_new_result for a start later or on a schedule: the
	// routine it made (no TaskID). D186: project_add_result: the Place
	// the card then offers.
	RoutineID string       `json:"routineId,omitempty"`
	Routine   *Routine     `json:"routine,omitempty"`
	Place     *PlaceChoice `json:"place,omitempty"`
	// folder_browse_result (D203): OK, ClientID, Device, the folder listed
	// (Path), that computer's home folder (HomeDir), the one above (Parent,
	// "" at home), its subfolders (repos first) and More when there were
	// more; or Reason (outside | not_found | offline | failed), Message.
	Path    string         `json:"path,omitempty"`
	HomeDir string         `json:"home,omitempty"`
	Parent  string         `json:"parent,omitempty"`
	Folders []BrowseFolder `json:"folders,omitempty"`
	// InRepo (D455): the repo the listed folder is in; Roots: the folders
	// that computer allows, when it sets more than its home folder.
	InRepo *BrowseRepo `json:"inRepo,omitempty"`
	Roots  []string    `json:"roots,omitempty"`
	// More: browse, more folders; task_history (D284), older events remain.
	More bool `json:"more,omitempty"`
	// update_result (D148): Device, OK, Reason, Detail, and with a check the
	// device's Update. disconnect_result: Device, OK, Reason.
	Update *DeviceUpdate `json:"update,omitempty"`
	// agent_update_result (D156): Device, Harness, OK, Reason, Detail.
	// mem_plugin_result (D169): Device, Harness, OK, TaskID, Reason.
	Harness string `json:"harness,omitempty"`
	// account_usage (D288): Harness, its usage, or Why it has none.
	AccountUsage *AccountUsage `json:"usage,omitempty"`
	Why          string        `json:"why,omitempty"`
	// first_screen (D149): the empty conversation's words from the home.
	First *FirstScreen `json:"first,omitempty"`
	// key_add_result (D298): ClientID and what the pasted key came to.
	KeyResult *KeyResult `json:"result,omitempty"`
	// D151 live view: live (ID, DecisionID, State open|closed, Site, URL, Title,
	// Width, Height, Reason, Message) and live_frame (ID, Seq, Data = a base64
	// JPEG, Width, Height, URL). browser_sites: Ready, Sites (and OK, Message
	// after a sign-out).
	DecisionID string `json:"decisionId,omitempty"`
	State      string `json:"state,omitempty"`
	Site       string `json:"site,omitempty"`
	URL        string `json:"url,omitempty"`
	Title      string `json:"title,omitempty"`
	Width      int    `json:"width,omitempty"`
	Height     int    `json:"height,omitempty"`
	Seq        int64  `json:"seq,omitempty"`
	Data       string `json:"data,omitempty"`
	// D217, Ducter's phone: phone_view (ID, State starting|open|closed, Mode,
	// Turn, Here, Device, TaskID, Task, DecisionID, Reason, Message),
	// phone_frame (ID, Seq, Data, Width, Height, App), phone_doing (ID,
	// Doing), phone_terms (OK, Reason, Message, Download, Disk, Packages,
	// Licenses), phone_install_result and phone_erase_result (OK, Reason, Message).
	Mode     string         `json:"mode,omitempty"`
	App      string         `json:"app,omitempty"`
	Download int64          `json:"download,omitempty"`
	Disk     int64          `json:"disk,omitempty"`
	Packages []PhonePackage `json:"packages,omitempty"`
	Licenses []PhoneLicense `json:"licenses,omitempty"`
	Ready    bool           `json:"ready,omitempty"`
	Sites    []SiteView     `json:"sites,omitempty"`
	// D840 (issue #433): browser_exit: 出口 / Exit as it stands on that
	// computer (Device says which; "" = the home), or why a change was
	// refused (Problem, a code the client words from the glossary). OK=true
	// after a save that went through; a mere read carries neither.
	Exit    *ExitView `json:"exit,omitempty"`
	Problem string    `json:"problem,omitempty"`
	// D154: live (open) says which browser it is.
	Browser *BrowserAbout `json:"browser,omitempty"`
	// D190: live (open) and live_turn: whose turn (agent | you) and whether
	// this window holds the user's; Task: the task whose tab a watch shows.
	// live_doing: what the task just did (nil: nothing just now).
	Turn  string     `json:"turn,omitempty"`
	Here  bool       `json:"here,omitempty"`
	Task  *LiveTask  `json:"task,omitempty"`
	Doing *LiveDoing `json:"doing,omitempty"`
	// D248: phone_view: Taking (My turn waits for the step in flight);
	// phone_did: what the task did on the phone, newest last.
	Taking bool       `json:"taking,omitempty"`
	Did    []PhoneDid `json:"did,omitempty"`
	// saved (D191): the Autofill list (Items, Details, Uses, KeptIn; OK and
	// Reason after a save).
	SavedItems   []SavedView  `json:"items,omitempty"`
	SavedDetails []DetailView `json:"details,omitempty"`
	Uses         []SavedUse   `json:"uses,omitempty"`
	KeptIn       string       `json:"keptIn,omitempty"`
	// Settings pass 9: the name a refusal's words carry (Code is the check
	// that failed; a key's variable name here).
	Arg string `json:"arg,omitempty"`
	// D233: 密钥 / Keys, and 让任务向我要密钥 (nil = on).
	SavedKeys []KeyView `json:"keys,omitempty"`
	AskKeys   *bool     `json:"askKeys,omitempty"`
	// D840: 出口的密码 / Exit passwords (absent from a home before it).
	SavedProxies []ProxyView `json:"proxies,omitempty"`
	// OnePassword (D1156): 从 1Password 用; nil from a home before it.
	OnePassword *OnePasswordView `json:"onepassword,omitempty"`
	// D539: kept_keys answers for Device (OK, Why, the names in SavedKeys);
	// Removed names the one just removed.
	Removed string `json:"removed,omitempty"`
	// D193: connection_signin (the device sign-in); phone_voice_result uses
	// Action, OK, URL, Reason, Message.
	SignIn *SignInView `json:"signIn,omitempty"`
	// handset_dial_result (D278): CallID, OK, DialPhone (the phone's name),
	// How (rang | dialer | note), Reason (no_phone | no_sheet | failed | timeout).
	CallID    string `json:"callId,omitempty"`
	DialPhone string `json:"phone,omitempty"`
	How       string `json:"how,omitempty"`
	// D218: the own-number card (with connections); own_phone_result: Action, Reason.
	OwnPhone *OwnPhoneView `json:"ownPhone,omitempty"`
	// Step is one step's answer of 从外面连's setup (anywhere_setup_result, D228).
	Step *AnywhereStepResult `json:"step,omitempty"`
	// D242: media_keys, fresh keys for media ids this app asked about.
	MediaKeys map[string]string `json:"mediaKeys,omitempty"`
	// D276: channels (聊天软件 / Chat apps, channels.go): each chat app and the
	// Slack manifest; channel_result: ChannelKind, Op, OK, Reason, Code, Link, ExpiresAt.
	Channels      []ChannelView `json:"channels,omitempty"`
	SlackManifest string        `json:"slackManifest,omitempty"`
	// IMessageAt (D323, channels): the Macs carrying iMessage now.
	IMessageAt  []IMessageCarrier `json:"imessage,omitempty"`
	ChannelKind string            `json:"kind,omitempty"`
	Op          string            `json:"op,omitempty"`
	// D285: past_result and past_marked (past.go), decoded on their own.
	Past *PastFrame `json:"-"`
	// D391: past_steps_result and past_forked (past.go), decoded on their own.
	PastSteps *PastStepsFrame `json:"-"`
	// D383: made_result (made.go), decoded on its own.
	Made *MadeFrame `json:"-"`
	// D838: conv_find_result (convfind.go), decoded on its own.
	ConvFind *ConvFindFrame `json:"-"`
	// Mentions and Slash (D534): mention_list's and slash_list's own shapes.
	Mentions *MentionList `json:"-"`
	Slash    *SlashList   `json:"-"`
	// D405: apps, app_open, app_data, app_ask_refused (apps.go), decoded on their own.
	AppsF *AppsFrame `json:"-"`
	// D300: did_result (did.go), decoded on its own.
	DidFor *DidFrame `json:"-"`
	// D674: shadow_review_result, the review of what the shadow noticed (shadow.go).
	ShadowFor *ShadowReviewFrame `json:"-"`
	// D591: usage_days_result's report (usage.go), decoded on its own.
	UsageFor *UsageReport `json:"-"`
	// MemFound is mem_found (D321), decoded on its own (its items aren't SavedItems).
	MemFound *MemFound `json:"-"`
	// MemAnswered is mem_answered (D465), decoded on its own (its answer is a word, not a WbAnswer).
	MemAnswered *MemAnswered `json:"-"`
	// MemDone is mem_done (D652): whether Nowledge Mem took a memory's 改 / 忘掉.
	MemDone *MemDone `json:"-"`
	// LivePoint is live_point (#294 Phase 3), decoded on its own.
	LivePoint *LivePoint `json:"-"`
	// MemFile (D566) is a mem_file_save answer: kept, or why not.
	MemFile *MemFileAnswer `json:"-"`
	// Sources (D341): sources, source_items_result and source_result, decoded on their own.
	Sources *SourcesFrame `json:"-"`
	// Imports (D655): imports and import_answer, decoded on their own.
	Imports *ImportsFrame `json:"-"`
	// Themes (D673): themes and theme_answer, decoded on their own.
	Themes *ThemesFrame `json:"-"`
	// D830: Settings › Plugins › Sites (source_plugins, source_plugin_answer).
	SourcePlugins *SourcePluginsFrame `json:"-"`
	// Agents (issue #343): a person's own local ACP agents, decoded on its own.
	Agents *AcpAgentsFrame `json:"-"`
	// D769: Plugins › Add an ACP agent: what the home found, and an add's answer.
	AgentsFound *AcpAgentsFoundFrame `json:"-"`
	AgentAdded  *AcpAgentAddedFrame  `json:"-"`
	// Library (D847): Settings › Accounts' three source tiles, decoded on its
	// own (its "folders" is an object, not the folder_browse list).
	Library *LibraryFrame `json:"-"`
}

// Words are the same words in both languages: the client shows its own.
type Words struct {
	ZH string `json:"zh"`
	EN string `json:"en"`
}

// FirstScreen is the empty conversation (D149), worked out on the home
// from names and metadata it already has (core/src/first-screen.ts). The
// client greets by its own clock in the partner's name and shows these.
type FirstScreen struct {
	Visit    string     `json:"visit"` // first | returning
	Line     Words      `json:"line"`
	News     *FirstNews `json:"news,omitempty"`
	Starters []Starter  `json:"starters"`
	// Today (D222): what is still on today, from the last look.
	Today *CalToday `json:"today,omitempty"`
	// Looks (D298): the home may read this computer's agents' records for
	// its first words; NoBrain: nothing there can think yet (offer a key).
	Looks   *bool `json:"looks,omitempty"`
	NoBrain bool  `json:"noBrain,omitempty"`
	// KeyRoutes (D440): with nothing to think with, the fastest ways to a
	// key from where the home is, best first.
	KeyRoutes []KeyRoute `json:"keyRoutes,omitempty"`
	// OutsideHidden (D307): the agents whose own conversations Past tasks
	// doesn't show (D299), for Settings' way back.
	OutsideHidden []string `json:"outsideHidden,omitempty"`
	// OutsideFolders (D327): the folders left out (~/…), for Settings.
	OutsideFolders []string `json:"outsideFolders,omitempty"`
	// Computer (D327): the home's name, whose agents' records these are.
	Computer string `json:"computer,omitempty"`
	// LookDone (D327): the person already asked to look and was answered.
	LookDone bool `json:"lookDone,omitempty"`
}

// Looking is whether the home may read the agents' records (D298): on
// unless the home said off, as the web reads it.
func (f *FirstScreen) Looking() bool { return f == nil || f.Looks == nil || *f.Looks }

// SetLooking keeps the person's choice until the home says it again.
func (f *FirstScreen) SetLooking(on bool) { f.Looks = &on }

// FirstNews is one timely line for a returning person: needs_you | missed
// | done. It opens TaskID, else On hand.
type FirstNews struct {
	Kind   string `json:"kind"`
	Words  Words  `json:"words"`
	TaskID string `json:"taskId,omitempty"`
}

// Starter is one thing to say; a tap fills the composer, never sends.
type Starter struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Words Words  `json:"words"`
}

// SiteView is a site signed in to in Ducter's browser (D151); Cookies 0 =
// the site signed it out.
// BrowserAbout is which browser Ducter's own browser is (D154): on which
// machine, Chrome for Testing and its version, the persona's profile.
type BrowserAbout struct {
	Device  string `json:"device"`
	Name    string `json:"name"`
	Version string `json:"version,omitempty"`
	Profile string `json:"profile"`
}

// TryLive is the decisionId of a 试一下 / Try it live view (no card).
const TryLive = "try"

// WatchLive is the decisionId of a 看它上网 / Watch it browse view (D190).
const WatchLive = "watch"

// LiveTask is the task whose tab a live view shows (D190).
type LiveTask struct {
	Title   string `json:"title"`
	Harness string `json:"harness"`
}

// LiveDoing is one step a task just took in its tab (D190); X, Y are where
// it clicked, as fractions of the page (nil: not said).
type LiveDoing struct {
	Kind  string   `json:"kind"`
	Host  string   `json:"host,omitempty"`
	App   string   `json:"app,omitempty"` // D217: the phone's step (open: which app)
	Label string   `json:"label,omitempty"`
	Key   string   `json:"key,omitempty"`
	X     *float64 `json:"x,omitempty"`
	Y     *float64 `json:"y,omitempty"`
}

// LiveTurnReq is 换我来 / My turn (Mine) or 还给它 / Hand it back (D190).
type LiveTurnReq struct {
	T    string `json:"t"` // "live_turn"
	ID   string `json:"id"`
	Mine bool   `json:"mine"`
}

// LivePauseReq stops frames while the view is out of sight (D190).
type LivePauseReq struct {
	T      string `json:"t"` // "live_pause"
	ID     string `json:"id"`
	Paused bool   `json:"paused"`
}

type SiteView struct {
	Site       string `json:"site"`
	SignedInAt string `json:"signedInAt"`
	Cookies    int    `json:"cookies"`
	// State: "seen" (a task saw their account there), "refused" (the site turns
	// this browser away) or "" (not known) (D1235).
	State string `json:"state,omitempty"`
}

// LiveOpenReq opens the live view for a sign-in card (D151).
type LiveOpenReq struct {
	T          string  `json:"t"` // "live_open"
	DecisionID string  `json:"decisionId"`
	Width      int     `json:"width,omitempty"`
	Height     int     `json:"height,omitempty"`
	Scale      float64 `json:"scale,omitempty"`
	// Try (D154): 试一下 / Try it, a harmless page with no card (DecisionID TryLive).
	Try bool `json:"try,omitempty"`
	// D190: TaskID with DecisionID WatchLive watches that task's tab; Device is
	// whose browser Try it opens ("local" or a device id).
	TaskID string `json:"taskId,omitempty"`
	Device string `json:"device,omitempty"`
}

// LiveInput is one pointer, wheel, text, key or nav input; X, Y are fractions
// of the frame.
type LiveInput struct {
	Kind   string  `json:"kind"`           // mouse | wheel | text | key | nav | resize
	Type   string  `json:"type,omitempty"` // mouse: down | up | move
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Button string  `json:"button,omitempty"`
	Clicks int     `json:"clicks,omitempty"`
	DX     float64 `json:"dx,omitempty"`
	DY     float64 `json:"dy,omitempty"`
	Text   string  `json:"text,omitempty"`
	Key    string  `json:"key,omitempty"`
	Shift  bool    `json:"shift,omitempty"`
	Action string  `json:"action,omitempty"` // nav: back | forward | reload
	URL    string  `json:"url,omitempty"`    // go (D190): a typed web address
	Width  int     `json:"width,omitempty"`  // resize
	Height int     `json:"height,omitempty"` // resize
	Scale  float64 `json:"scale,omitempty"`  // resize
}

// LiveInputReq, LiveAckReq and LiveCloseReq drive a live view (D151).
type LiveInputReq struct {
	T     string    `json:"t"` // "live_input"
	ID    string    `json:"id"`
	Input LiveInput `json:"input"`
}

type LiveAckReq struct {
	T   string `json:"t"` // "live_ack"
	ID  string `json:"id"`
	Seq int64  `json:"seq"`
}

// LivePointReq (#294 Phase 3): 点选 / Point in a watch of a task's tab: what
// is at X/Y (fractions of the frame). The home reads it in an isolated world;
// nothing goes into the page. Answered with live_point, to this socket only.
type LivePointReq struct {
	T   string  `json:"t"` // "live_point"
	ID  string  `json:"id"`
	X   float64 `json:"x"`
	Y   float64 `json:"y"`
	Pin string  `json:"pin"`
}

// LivePoint is the home's answer to a LivePointReq: the pin (cleaned, its
// page the tab's address with keys hidden) and where it is on the frame
// (fractions), or no Point when nothing there can be pointed at.
type LivePoint struct {
	ID      string    `json:"id"`
	Pin     string    `json:"pin"`
	Point   *AppPoint `json:"point,omitempty"`
	Box     *LiveBox  `json:"box,omitempty"`
	Message string    `json:"message,omitempty"`
}

// LiveBox is a rectangle on the live view's frame, in fractions of it.
type LiveBox struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

func decodeLivePoint(data []byte, f ServerFrame) (ServerFrame, error) {
	var m LivePoint
	if err := json.Unmarshal(data, &m); err != nil {
		return f, err
	}
	f.LivePoint = &m
	return f, nil
}

type LiveCloseReq struct {
	T    string `json:"t"` // "live_close"
	ID   string `json:"id"`
	Done bool   `json:"done,omitempty"`
}

// BrowserSitesReq asks for, signs out of (Site), or clears (T
// browser_sites_clear) the signed-in sites of Ducter's browser (D151).
type BrowserSitesReq struct {
	T    string `json:"t"` // browser_sites | browser_site_signout | browser_sites_clear
	Site string `json:"site,omitempty"`
}

// ---------- 出口 / Exit (D840, issue #433) ----------

// ExitScheme is the proxy schemes Chrome takes: http, https or socks5
// (socks5 can't carry a password). The mirror of packages/protocol/src/browser-exit.ts.
type ExitScheme string

const (
	ExitModeDirect = "direct"
	ExitModeProxy  = "proxy"
	ExitScopeAll   = "all"
	ExitScopeList  = "listed"
)

// ExitProxyView is one computer's proxy as a client sees it: the address
// as saved without a password, its host and port, the user name that rides
// in the address, what scope it covers, and whether a password for it is
// kept in 密码和银行卡 / Passwords & cards. A password is never here.
type ExitProxyView struct {
	Scheme       string   `json:"scheme"` // http | https | socks5
	Address      string   `json:"address"`
	Host         string   `json:"host"`
	Port         int      `json:"port"`
	Username     string   `json:"username,omitempty"`
	Scope        string   `json:"scope"` // all | listed
	Sites        []string `json:"sites"`
	PasswordKept bool     `json:"passwordKept"`
}

// ExitView is the Exit setting as a client sees it on a computer's card:
// no password, only whether one is kept. Running: the browser on that
// computer is running now, so a change applies the next time it opens.
type ExitView struct {
	Mode    string         `json:"mode"` // direct | proxy
	Proxy   *ExitProxyView `json:"proxy,omitempty"`
	Running bool           `json:"running,omitempty"`
}

// ExitInput is what a client sends to set the Exit on one computer.
// Address may hold a user name, never a password.
type ExitInput struct {
	Mode    string   `json:"mode"` // direct | proxy
	Address string   `json:"address,omitempty"`
	Scope   string   `json:"scope,omitempty"` // all | listed
	Sites   []string `json:"sites,omitempty"`
}

// ExitProblem is why an Exit can't be what was asked, in words the client
// picks from the glossary; never the raw reason.
type ExitProblem string

const (
	ExitBadAddress     ExitProblem = "bad_address"
	ExitPasswordInAddr ExitProblem = "password_in_address"
	ExitSocks5Password ExitProblem = "socks5_password"
	ExitNoSites        ExitProblem = "no_sites"
	ExitTooManySites   ExitProblem = "too_many_sites"
	ExitWorkerOffline  ExitProblem = "worker_offline"
	ExitWorkerOld      ExitProblem = "worker_old"
	ExitNotBrowse      ExitProblem = "not_browse"
)

// BrowserExitReq asks for, or sets, 出口 / Exit on one computer (D840):
// that computer's own setting, never another computer's. Without Exit: the
// setting as it stands there. Answered to the same socket with a
// browser_exit frame.
type BrowserExitReq struct {
	T      string     `json:"t"` // browser_exit
	Device string     `json:"device,omitempty"`
	Exit   *ExitInput `json:"exit,omitempty"`
}

// PartnerActivity is the step of a partner turn the user waits on (D104):
// thinking | recalling | checking_task | opening_task | messaging_task |
// planning | looking. Clients word it; tool names never reach them.
type PartnerActivity struct {
	Step      string `json:"step"`
	Since     string `json:"since"`
	StepSince string `json:"stepSince"`
	// About is the step's object in the person's own words, when they
	// know it already (a task's title, a web look's question); Source is
	// where a looking step looks: calendar | todos | accounts (D425).
	// With thinking, About is the agent still starting (D1247).
	About  string `json:"about,omitempty"`
	Source string `json:"source,omitempty"`
	// Saying is the turn's first line in the partner's own words, while
	// Ducter still holds it (D1274): passing, never in the conversation.
	Saying string `json:"saying,omitempty"`
}

// Delivery is how a task_send reached its task: steered in mid-turn, as
// the next turn ("prompted"), or queued behind the current turn.
type Delivery string

const (
	DeliverySteered  Delivery = "steered"
	DeliveryPrompted Delivery = "prompted"
	DeliveryQueued   Delivery = "queued"
)

// DecodeServerFrame decodes one server frame.
func DecodeServerFrame(data []byte) (ServerFrame, error) {
	// D385: pile_how_result's "how" is an object, not the string other frames
	// carry under that name: it is read on its own, past the shared struct.
	var head struct {
		T string `json:"t"`
	}
	if json.Unmarshal(data, &head) == nil && head.T == "pile_how_result" {
		return decodeSources(data, ServerFrame{T: head.T})
	}
	// D405: the apps frames (their "apps" is a list where the shared struct's is a count).
	switch head.T {
	case "apps", "app_open", "app_data", "app_ask_refused", "app_read_result", "app_stale":
		return decodeApps(data, ServerFrame{T: head.T})
	case "keep_changed", "keep_proposal":
		return decodeKeepEdit(data, ServerFrame{T: head.T})
	case "chat_groups":
		return decodeChatGroups(data, ServerFrame{T: head.T})
	case "standin":
		// D967: the stand-in's kinds and ready answers ("kinds" is a list of strings in the shared
		// struct, so the frame is read on its own). StandInDefaults keeps, per open card, how its
		// waiting default is undone, so a card never says it won't go when it will.
		var sf StandInFrame
		f := ServerFrame{T: head.T, StandInDefaults: map[string]string{}}
		if err := json.Unmarshal(data, &sf); err != nil {
			return f, err
		}
		f.StandIn = &sf
		for _, p := range sf.Prepared {
			if p.Default != nil {
				f.StandInDefaults[p.DecisionID] = p.Default.Undo
			}
		}
		return f, nil
	case "task_bulk_result", "task_bulk_undone":
		return decodeBulk(data, ServerFrame{T: head.T})
	case "view_saved":
		return decodeViews(data, ServerFrame{T: head.T})
	case "mention_list", "slash_list":
		// D534: the composers' @ and / lists ("items" and "entries" are their own shapes).
		return decodeMentions(data, ServerFrame{T: head.T})
	case "mem_file_save":
		// D566: its "media" is one id where the shared struct's is a list of refs.
		return decodeMemFileAnswer(data, ServerFrame{T: head.T})
	case "mem_answered":
		// D465: its "answer" is a word where the shared struct's is the workbench's.
		return decodeMemAnswered(data, ServerFrame{T: head.T})
	case "live_point":
		// #294 Phase 3: its "point" is a pin, its "box" a rectangle on the frame.
		return decodeLivePoint(data, ServerFrame{T: head.T})
	case "mem_done":
		// D652: a memory's 改 / 忘掉 was answered after Mem did (or didn't).
		return decodeMemDone(data, ServerFrame{T: head.T})
	case "library":
		// D847: its "folders" is a group, not a folder_browse list (ServerFrame.Folders).
		return decodeLibrary(data, ServerFrame{T: head.T})
	}
	var f ServerFrame
	if err := json.Unmarshal(data, &f); err != nil {
		// D391: past_forked's step is a number where ServerFrame's "step" is
		// the anywhere setup's: read it on its own.
		var head struct {
			T string `json:"t"`
		}
		if json.Unmarshal(data, &head) == nil && (head.T == "past_steps_result" || head.T == "past_forked") {
			return decodePastSteps(data, ServerFrame{T: head.T})
		}
		return f, err
	}
	switch f.T {
	// Every frame the core sends (ServerFrame in packages/protocol/src/index.ts);
	// TestEveryServerFrameDecodes reads that union, so a new one can't be
	// dropped here unseen (the live view's live / live_frame were, from D151 to
	// D172: 试一下 sat at 正在打开 example.com…… forever).
	case "welcome", "events", "channel_history", "on_hand", "task_history", "sent", "action_result", "error",
		"devices", "ability_result", "pair_code", "lend", "rename_result", "disconnect_result", "update_result", "agent_update_result", "agent_setup_result", "mem_setup_result", "records_allow_result", "update_all_result", "mem_plugin_result", "anywhere_setup_result", "settings", "connections", "connection_result", "rules", "candidates", "account_usage", "activity",
		"task_new_options", "task_new_place", "task_new_result", "open_task", "open_result", "project_add_result", "project_clone_result", "folder_browse_result",
		"project_new_result", "git_login_state",
		"folder_change_result",
		// D627: the move answers; only the CLI asks, the app decodes them so none is dropped.
		"move_freeze_result", "move_status_result", "move_unfreeze_result", "move_still_result",
		"first_screen", "folder_changes", "close_result", "live", "live_frame", "live_turn", "live_doing", "phone_terms", "phone_install_result", "phone_erase_result", "phone_view", "phone_frame", "phone_doing", "browser_sites", "browser_exit", "browser_check", "connection_reads", "proactive_day", "media_keys", "saved", "kept_keys", "phone_did",
		"connection_signin", "phone_voice_result", "own_phone_result", "wb", "file_open", "channels", "channel_result",
		"handset_dial_result", "ways", "pong", "key_add_result", "partners", "task_index", "task_list", "task_list_done", "task_agreed_done", "pins", "keep_result", "partner_peek",
		// D966: the answer to a sidebar change (ok, or its error in WbError).
		"sidebar_result",
		// D1036: the answer to a task_group change that carried its id.
		"task_group_result",
		// D1161: how lending a task to the person's terminal, or taking it back, went.
		"task_terminal",
		// D1057: the home is stopping on purpose.
		"going_away":
	case "past_result", "past_marked", "outside_adopted", "outside_hidden":
		return decodePast(data, f)
	case "past_steps_result", "past_forked":
		return decodePastSteps(data, f)
	case "ongoing_result":
		return decodeOngoing(data, f)
	case "made_result":
		return decodeMade(data, f)
	case "conv_find_result":
		return decodeConvFind(data, f)
	case "usage_days_result":
		return decodeUsage(data, f)
	case "did_result":
		return decodeDid(data, f)
	case "shadow_review_result":
		return decodeShadowReview(data, f)
	case "mem_found":
		return decodeMemFound(data, f)
	case "mem_answered":
		return decodeMemAnswered(data, f)
	case "mem_done":
		return decodeMemDone(data, f)
	case "sources", "source_items_result", "source_result", "pile_items_result", "pile_result", "pile_find_result", "pile_how_result", "group_review_result":
		return decodeSources(data, f)
	case "imports", "import_answer":
		return decodeImports(data, f)
	case "source_plugins", "source_plugin_answer":
		return decodeSourcePlugins(data, f)
	case "themes", "theme_answer":
		return decodeThemes(data, f)
	case "agents":
		return decodeAgents(data, f)
	case "agents_found":
		return decodeAgentsFound(data, f)
	case "agent_added":
		return decodeAgentAdded(data, f)
	default:
		return f, fmt.Errorf("unknown server frame %q", f.T)
	}
	return f, nil
}

// TaskStream is the stream name of a task.
func TaskStream(taskID string) string { return "task:" + taskID }

// ---------- New task (D128) ----------

// DiffStat is what a task changed so far: files, lines added and removed
// ("改动 · 3 个文件 +42 −7"), counted by core and cached.
type DiffStat struct {
	Files int    `json:"files"`
	Adds  int    `json:"adds"`
	Dels  int    `json:"dels"`
	At    string `json:"at"`
	// Stuck (D1285): what keeps the branch from being merged as it stands,
	// before anyone tried.
	Stuck *Refusal `json:"stuck,omitempty"`
}

// PlaceChoice is one place the New task card offers. Kind "none" is
// 不用特定的地方 / No particular place (always last).
type PlaceChoice struct {
	Place         Place    `json:"place"`
	Name          string   `json:"name"`
	UsedAt        string   `json:"usedAt,omitempty"`
	DefaultBranch string   `json:"defaultBranch,omitempty"`
	Branches      []string `json:"branches,omitempty"`
	// Added: a project the user added by hand (D186).
	Added bool `json:"added,omitempty"`
	// Computer: the computer it is on, only when the places span more
	// than one (D197).
	Computer string `json:"computer,omitempty"`
	// Remote: a repo's origin, normalized (host/owner/repo), so its copy
	// on another computer is found (D202).
	Remote string `json:"remote,omitempty"`
	// Found: a repo that computer reported, no task there yet and not
	// added (D203); its branches come when it is asked for as the place.
	Found bool `json:"found,omitempty"`
	// Often: the folder most of the person's own work was in lately (D1266), at most one:
	// offered beside No folder, never chosen for them.
	Often bool `json:"often,omitempty"`
}

// BrowseFolder is one subfolder in a folder_browse_result (D203): its
// name, its path there, and whether it is a git repo.
type BrowseFolder struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Repo bool   `json:"repo,omitempty"`
	// Remote (D455): a repo's origin, normalized (host/owner/repo).
	Remote string `json:"remote,omitempty"`
}

// BrowseRepo (D455) is the repo a listed folder is in (itself or a
// folder above it): adding there adds that repo.
type BrowseRepo struct {
	Root   string `json:"root"`
	Name   string `json:"name"`
	Remote string `json:"remote,omitempty"`
}

// FolderBrowse asks for a folder's subfolders on that computer (D203,
// 找一个文件夹… / Find a folder…): Device "" is the home's own, else a
// worker's id; Path "" is its home folder. Answered with
// folder_browse_result.
type FolderBrowse struct {
	T        string `json:"t"` // "folder_browse"
	Device   string `json:"device,omitempty"`
	Path     string `json:"path,omitempty"`
	ClientID string `json:"clientId,omitempty"`
}

// ModelChoice is one model an AI agent offers on one computer, as the New
// task card lists it (D202): Suggested is Ducter's pick (推荐), Default
// what the agent runs when no model is named; Efforts its reasoning
// levels (none: no effort row), DefaultEffort its own default (默认).
type ModelChoice struct {
	ID            string   `json:"id"`
	Label         string   `json:"label"`
	Suggested     bool     `json:"suggested,omitempty"`
	Default       bool     `json:"default,omitempty"`
	Efforts       []string `json:"efforts,omitempty"`
	DefaultEffort string   `json:"defaultEffort,omitempty"`
}

// AgentModels is one AI agent's models on one computer (Device: its id,
// only with two or more computers). From "live": the account's own list;
// "tiers": Ducter's table (the list couldn't be read).
type AgentModels struct {
	Harness string        `json:"harness"`
	Device  string        `json:"device,omitempty"`
	Models  []ModelChoice `json:"models"`
	From    string        `json:"from"`
}

// NewTaskWhen is when a task the user opens by hand starts (D185): "now"
// (or nil), "at" (Date, Time), "every" (Every, Days, Hours, Time),
// "when" and "until" (Condition). Times are wall clock in TZ.
type NewTaskWhen struct {
	Kind      string `json:"kind"`
	Date      string `json:"date,omitempty"`
	Time      string `json:"time,omitempty"`
	TZ        string `json:"tz,omitempty"`
	Every     string `json:"every,omitempty"` // day | weekday | week | hours
	Days      []int  `json:"days,omitempty"`
	Hours     int    `json:"hours,omitempty"`
	Condition string `json:"condition,omitempty"`
}

// DucterFolderView is a computer's Ducter folder as the New task card
// says it (D204): Device "local" (the home) or a worker's id; Path the
// real folder (~/ducter, or the fallback); Old: that worker's Ducter is
// too old to list, look through or clone there.
type DucterFolderView struct {
	Device string `json:"device"`
	Path   string `json:"path,omitempty"`
	Old    bool   `json:"old,omitempty"`
	Why    string `json:"why,omitempty"` // env | chosen
}

// FolderChangeReq moves that computer's Ducter folder to Path (D611): projects/
// and worktrees/ go with it, git's worktree paths are repaired, and the choice
// is kept. Device "" is the home's own. Answered with folder_change_result.
type FolderChangeReq struct {
	T        string `json:"t"` // "folder_change"
	Path     string `json:"path"`
	Device   string `json:"device,omitempty"`
	ClientID string `json:"clientId,omitempty"`
}

// FolderTask is a task still working in a folder that was asked to move
// (folder_change_result, Reason tasks_running).
type FolderTask struct {
	TaskID string `json:"taskId"`
	Title  string `json:"title"`
}

// ProjectNew makes <Ducter folder>/projects/<Name> on that computer and
// adds it as a project, git or not (D272, 新建一个文件夹). Answered with
// project_new_result.
type ProjectNew struct {
	T        string `json:"t"` // "project_new"
	Name     string `json:"name"`
	Device   string `json:"device,omitempty"`
	ClientID string `json:"clientId,omitempty"`
}

// GitLogin is one step of a GitHub sign-in on that computer (D272):
// Action status | start | token | cancel | install (D345, the home only:
// put gh there, then start); Token only with token (it goes
// to that computer's gh, never kept). Answered with git_login_state.
type GitLogin struct {
	T        string `json:"t"` // "git_login"
	Action   string `json:"action"`
	Device   string `json:"device,omitempty"`
	Token    string `json:"token,omitempty"`
	ClientID string `json:"clientId,omitempty"`
	// For "todos" (D345): 待办来源's 连上 / Connect; once signed in the home
	// adds GitHub as a source by itself.
	For string `json:"for,omitempty"`
}

// GhInstallPlan is how the home would put gh there (D345): How brew (the
// Mac's Homebrew) or release (GitHub's own build into Ducter's folder,
// Where).
type GhInstallPlan struct {
	How   string `json:"how"`
	Where string `json:"where"`
}

// TokenNewURL makes a fine-grained token for Ducter on GitHub's own page,
// its permissions filled in (D345; the same as the protocol's TOKEN_NEW_URL).
const TokenNewURL = "https://github.com/settings/personal-access-tokens/new?name=Ducter&description=Ducter%3A+issues+assigned+to+you%2C+pull+requests+and+clones&expires_in=90&contents=write&issues=write&pull_requests=write&metadata=read"

// ProjectClone clones a Git address on that computer into its Ducter
// folder and adds it as a project (D204, 从 Git 地址加…): Device "" is
// the home's own. Answered with project_clone_result.
type ProjectClone struct {
	T        string `json:"t"` // "project_clone"
	Address  string `json:"address"`
	Device   string `json:"device,omitempty"`
	ClientID string `json:"clientId,omitempty"`
}

// ProjectAdd adds a folder on the home's computer as a project (D186);
// answered with project_add_result. Device (D197): the folder is on that
// worker (this Mac's, when the home is elsewhere) and is read there.
type ProjectAdd struct {
	T        string `json:"t"` // "project_add"
	Path     string `json:"path"`
	Device   string `json:"device,omitempty"`
	ClientID string `json:"clientId,omitempty"`
}

// ProjectView is a project the user added (D186).
type ProjectView struct {
	Name    string `json:"name"`
	Place   Place  `json:"place"`
	AddedAt string `json:"addedAt"`
	// Remote (D455): a repo's origin; one repo on two computers is one project.
	Remote string `json:"remote,omitempty"`
	Key    string `json:"key,omitempty"` // D654: the project identity
}

// ProjectLens (D654, private research, 2026-11-27 §3.2) is one row of the project column: its identity, the
// name the person sees, where it lives, and how they set it.
type ProjectLens struct {
	Key     string   `json:"key"`
	Name    string   `json:"name"`
	Devices []string `json:"devices,omitempty"`
	Hidden  bool     `json:"hidden,omitempty"`
	Pinned  bool     `json:"pinned,omitempty"`
	Renamed bool     `json:"renamed,omitempty"`
	Order   *int     `json:"order,omitempty"`
	Added   bool     `json:"added,omitempty"`
	Place   *Place   `json:"place,omitempty"`
	Aliases []string `json:"aliases,omitempty"`
}

// ProjectChange (D654, private research, 2026-11-27 §3.2) is one change from the project row's ⋯.
type ProjectChange struct {
	Act    string   `json:"act"`
	Key    string   `json:"key,omitempty"`
	Name   string   `json:"name,omitempty"`
	Into   string   `json:"into,omitempty"`
	Hidden bool     `json:"hidden,omitempty"`
	Pinned bool     `json:"pinned,omitempty"`
	Keys   []string `json:"keys,omitempty"`
}

// TaskNewOptions asks what the New task card offers at Place (nil: this
// machine); answered with a task_new_options frame.
type TaskNewOptions struct {
	T     string `json:"t"` // "task_new_options"
	Place *Place `json:"place,omitempty"`
}

// TaskNewPlace asks which folder the words are about (D1266), after a pause
// in typing while none was picked; answered with a task_new_place frame.
type TaskNewPlace struct {
	T        string `json:"t"` // "task_new_place"
	Words    string `json:"words"`
	ClientID string `json:"clientId"`
	Device   string `json:"device,omitempty"`
}

// TaskNew opens a task with the user's words as they are (no rewrite).
// Harness/Model only when the user picked someone other than the top
// candidate. Answered with task_new_result.
type TaskNew struct {
	T     string `json:"t"` // "task_new"
	Words string `json:"words"`
	Place *Place `json:"place,omitempty"`
	// Find (D1266): no folder was picked: true, or {device} to look only on that
	// computer. With Place it is the folder the home read from these words.
	Find    any    `json:"find,omitempty"`
	Picked  bool   `json:"picked,omitempty"` // they picked this place themselves
	Harness string `json:"harness,omitempty"`
	Model   string `json:"model,omitempty"`
	// Effort (D202): one of the model's own levels, only when it isn't the
	// model's default; one it doesn't list is dropped, never sent.
	Effort   string       `json:"effort,omitempty"`
	ClientID string       `json:"clientId,omitempty"`
	When     *NewTaskWhen `json:"when,omitempty"`
	Media    []string     `json:"media,omitempty"` // D206: pictures dropped on the What row
	From     string       `json:"from,omitempty"`  // D285: New task from this: that task's id
	// Item (D341): the to-do picked from 待办来源, bound to the task.
	Item *SourceItemRef `json:"item,omitempty"`
	// Handed (D357): handed over from Tasks (交给{name}): no place was
	// picked, so the home finds the repository's own folder.
	Handed bool `json:"handed,omitempty"`
	// Refs (#295): what the words refer to with @ and / (a skill as a reference),
	// resolved by the home into the brief, fenced after the words.
	Refs []Ref `json:"refs,omitempty"`
}

// OpenTask asks the apps to show a task (`ducter open <task>`).
type OpenTask struct {
	T      string `json:"t"` // "open_task"
	TaskID string `json:"taskId"`
}

// KeepAsk is a Keep's own question on a card (D650): its id, title and which
// ask it is (stall or paused). Go is the first choice; Hold the second.
type KeepAsk struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Ask   string `json:"ask"` // stall | paused | … | words | set
	// Words (D1221): what the card's Go puts in, line by line, and the task
	// that wrote the text. Set: how its Go has it run, setting by setting.
	Words *KeepAskWords `json:"words,omitempty"`
	Set   *KeepAskSet   `json:"set,omitempty"`
	// Round is the round a stall ask is about (#379): what it did in one
	// line, its report and evidence behind Details, and its task.
	Round *KeepAskRound `json:"round,omitempty"`
}

// KeepAskWords is a change to what an Auto is told, waiting for a Go (D1221).
type KeepAskWords struct {
	Task string `json:"task,omitempty"`
	// Lines is every line that changes, in the order a card draws them; empty:
	// only the layout differs. Nil: the card stands as its question is written.
	Lines []KeepWordsLine `json:"lines"`
	// FileMoved: the file changed after the task handed it in.
	FileMoved bool `json:"fileMoved,omitempty"`
}

// KeepWordsLine is one line a change to an Auto's words adds or takes out;
// Wide: it lets the Auto do more by itself.
type KeepWordsLine struct {
	Text    string `json:"text"`
	Under   string `json:"under,omitempty"`
	Removed bool   `json:"removed,omitempty"`
	Wide    bool   `json:"wide,omitempty"`
}

// KeepAskSet is a change to how an Auto runs, waiting for a Go (D1221).
type KeepAskSet struct {
	Edits []KeepEdit `json:"edits"`
}

// KeepAskRound is the round a Keep's stall ask is about, as it stood when
// the ask was made (#379). Done: the round said it is done.
type KeepAskRound struct {
	Line     string        `json:"line,omitempty"`
	Report   string        `json:"report,omitempty"`
	Evidence []EvidenceRef `json:"evidence,omitempty"`
	TaskID   string        `json:"taskId,omitempty"`
	At       string        `json:"at,omitempty"`
	Done     bool          `json:"done,omitempty"`
}

// BudgetAsk marks a routine paused for the month's budget (D650): the cap the
// question asks about, and Go raises it.
type BudgetAsk struct {
	MonthTokens int64 `json:"monthTokens"`
}

// TaskForm (D1077, packages/protocol/src/form.ts) is a task's few settings on
// its question card: up to five fields, answered once with its Send.
type TaskForm struct {
	Fields []FormField `json:"fields"`
	Submit string      `json:"submit,omitempty"`
}

// FormField is one setting: Kind one (pick one of Options), many (pick any),
// switch (on or off) or text (a line of at most 140); Value is where it starts.
type FormField struct {
	ID      string   `json:"id"`
	Kind    string   `json:"kind"`
	Label   string   `json:"label"`
	Options []string `json:"options,omitempty"`
	Value   any      `json:"value,omitempty"`
}

// ---------- D1212: backups (packages/protocol/src/backup.ts), over HTTP on the home's own port ----------

// BackupPath is the door: GET says where backups stand, POST is one verb and answers with the same view.
const BackupPath = "/backup"

// PlaceOffer is a place a computer already has, by its name: Kind is drive, disk or share.
type PlaceOffer struct {
	ID      string  `json:"id"`
	Kind    string  `json:"kind"`
	Name    string  `json:"name"`
	App     string  `json:"app,omitempty"`     // google_drive, dropbox, onedrive, icloud, box, nutstore, synology
	Account string  `json:"account,omitempty"` // only when the same app has two there
	Free    float64 `json:"free,omitempty"`    // bytes, when the system knows
}

// BackupPlace is a place that was chosen: Kind is an offer's, folder or bucket. At is where exactly, never a
// key; Here, on that computer's own disk.
type BackupPlace struct {
	Kind    string `json:"kind"`
	Name    string `json:"name"`
	App     string `json:"app,omitempty"`
	Account string `json:"account,omitempty"`
	At      string `json:"at"`
	Here    bool   `json:"here,omitempty"`
	// Unsure: nobody can tell whether it is on another disk than the home's own (a container).
	Unsure bool `json:"unsure,omitempty"`
}

// PlacePick is which place, as a verb says it: exactly one of the three.
type PlacePick struct {
	Offer  string      `json:"offer,omitempty"`
	Folder string      `json:"folder,omitempty"`
	Bucket *BucketPick `json:"bucket,omitempty"`
}

// BucketPick is the person's own bucket. Secret goes to that computer's key file and is never in a view again.
type BucketPick struct {
	Address string `json:"address"`
	Bucket  string `json:"bucket"`
	ID      string `json:"id"`
	Secret  string `json:"secret"`
	// Region: only when a store wants one it doesn't say itself.
	Region string `json:"region,omitempty"`
}

// Some is how many, and the first few by name (a folder ends in "/").
type Some struct {
	N    int      `json:"n"`
	Some []string `json:"some"`
	// Known: what a person knows of those that came up in a conversation or a task, by path.
	Known map[string]Known `json:"known,omitempty"`
}

// Known is a file by its own name, or by what it is (picture, video, sound, file, or about: what was noted of one), and when it came up first (ISO; "" when
// no entry shows it any more). Task: in a task, not in the conversation.
type Known struct {
	Kind string `json:"kind"`
	At   string `json:"at,omitempty"`
	Task bool   `json:"task,omitempty"`
	Name string `json:"name,omitempty"`
}

// BackupFlaws is what isn't as it should be although backups go on: Skipped can't be read here; Lost went bad in
// the place for good; Gone are earlier backups that went bad for good (ISO); Kept, since when
// something that was to be forgotten can't be deleted there. Again didn't come back right at the last look and is
// looked at again every night: it may only be on its way still.
type BackupFlaws struct {
	Skipped *Some        `json:"skipped,omitempty"`
	Lost    *Some        `json:"lost,omitempty"`
	Gone    []string     `json:"gone,omitempty"`
	Kept    string       `json:"kept,omitempty"`
	Again   *BackupAgain `json:"again,omitempty"`
	Unread  string       `json:"unread,omitempty"` // ISO: no night has read its share back to the end since
	Newer   *BackupNewer `json:"newer,omitempty"`
	Note    string       `json:"note,omitempty"` // ISO: a note of something forgotten can't be read there for good
	Here    *BackupHere  `json:"here,omitempty"`
	Grows   string       `json:"grows,omitempty"` // ISO: since then the key may not delete there, so nothing old is cleared
	Opens   string       `json:"opens,omitempty"` // ISO: a replaced passphrase still opens it since, as its key file can't be deleted there
}

// BackupHere is what was forgotten once and is in this home again, as its folder was put back as it was before: how many,
// and the days (2026-11-02) it was said on.
type BackupHere struct {
	N    int      `json:"n"`
	Days []string `json:"days"`
}

// Left is what a home came back, or moved, without, by its own record of it. Whole: the record says that everything
// came along; without it no page says so.
type Left struct {
	Whole   bool      `json:"whole,omitempty"`
	Damaged bool      `json:"damaged,omitempty"`
	Without *Some     `json:"without,omitempty"`
	Missing []Missing `json:"missing,omitempty"`
	// Older: here as they were at another time (packages/protocol/src/backup.ts). In: the places it is in, when backups go
	// elsewhere now. Came: what Try again found and its own place was taken. Again: Try again can look for some of it. Ready:
	// found, and it goes in at the next start.
	// Damaged: the record itself is, so nobody can say what came along.
	Older *Older   `json:"older,omitempty"`
	In    []string `json:"in,omitempty"`
	// Old: in backups made with another key, that open only with the passphrase from then. Stuck: found, and this computer couldn't take it.
	Old   []OldPlace `json:"old,omitempty"`
	Stuck bool       `json:"stuck,omitempty"`
	Came  *Came      `json:"came,omitempty"`
	Again bool       `json:"again,omitempty"`
	Ready *Ready     `json:"ready,omitempty"`
}

// OldPlace is where those lie.
type OldPlace struct {
	Name string `json:"name"`
	At   string `json:"at"`
}

// Older is files as they were At another time (ISO), or Torn, parts of several.
type Older struct {
	N    int       `json:"n"`
	Some []OldFile `json:"some"`
}
type OldFile struct {
	Path string `json:"path"`
	At   string `json:"at,omitempty"`
	Torn bool   `json:"torn,omitempty"`
}

// Ready is how many of each Try again found.
type Ready struct {
	Files   int `json:"files"`
	Entries int `json:"entries"`
}

// Came is what lies in "From the backup" in Ducter's folder, Path with that folder; At (ISO), how it was then. What it is:
// "keys", "saved" (sign-ins this computer locked), "own" (a file of Ducter's), or "", somebody's.
type Came struct {
	N    int        `json:"n"`
	Some []CameFile `json:"some"`
}
type CameFile struct {
	Path string `json:"path"`
	At   string `json:"at,omitempty"`
	Torn bool   `json:"torn,omitempty"`
	What string `json:"what,omitempty"`
}

// BackupNewer is a backup that turned up only after this Ducter had come back from the older one Of (ISO).
type BackupNewer struct {
	At string `json:"at"`
	Of string `json:"of"`
}

// BackupAgain is files, and backups by when they were made (ISO).
type BackupAgain struct {
	Files   *Some    `json:"files,omitempty"`
	Backups []string `json:"backups,omitempty"`
}

// Backed is the last backup; BackupGoing the one being made, in bytes (Size 0: not counted yet); BackupTrouble the tries that failed
// since the last (Long: seven days of them).
type Backed struct {
	At   string  `json:"at"`
	Sent float64 `json:"sent"`
}
type BackupGoing struct {
	Done float64 `json:"done"`
	Size float64 `json:"size"`
}
type BackupTrouble struct {
	Why   string `json:"why"`
	Since string `json:"since"`
	Long  bool   `json:"long,omitempty"`
}

// BackupLeft is what backups that were turned off left where they were.
type BackupLeft struct {
	Place BackupPlace `json:"place"`
	Last  string      `json:"last,omitempty"`
}

// Backing is where backups stand: At is off, shut (its settings are there and say nothing), checking, passphrase, first or on.
type Backing struct {
	At     string       `json:"at"`
	Offers []PlaceOffer `json:"offers,omitempty"`
	Left   *BackupLeft  `json:"left,omitempty"`
	Place  *BackupPlace `json:"place,omitempty"`
	// Asks: that Mac may be showing its own question about the folder. Was: backups go on there meanwhile.
	Asks bool         `json:"asks,omitempty"`
	Was  *BackupPlace `json:"was,omitempty"`
	// Passphrase is only in the answer to the device that asked for it.
	Passphrase string `json:"passphrase,omitempty"`
	Anew       bool   `json:"anew,omitempty"`
	// Fresh: Place is a new one with a passphrase of its own, and until it is written down backups go on to Was
	// (nil: they were off).
	Fresh   bool           `json:"fresh,omitempty"`
	Last    *Backed        `json:"last,omitempty"`
	Going   *BackupGoing   `json:"going,omitempty"`
	Trouble *BackupTrouble `json:"trouble,omitempty"`
	Flaws   *BackupFlaws   `json:"flaws,omitempty"`
	// Up, a drive's only: whether the last one made has left that computer (D1256). Last is the last one that did.
	Up *BackupUp `json:"up,omitempty"`
}

// BackupUp: At is up, unseen (nobody can see it from there) or here: the one made at Of hasn't all been sent up by the
// drive's app, Files of it still to go (0: not known).
type BackupUp struct {
	At    string `json:"at"`
	Of    string `json:"of,omitempty"`
	Files int    `json:"files,omitempty"`
}

// BackupBroke is what ended the last thing asked for; Last, with another Ducter's, the newest there.
type BackupBroke struct {
	Why   string       `json:"why"`
	Place *BackupPlace `json:"place,omitempty"`
	Last  string       `json:"last,omitempty"`
}

// BackupLook is looking into one of the backups as a folder: At is listing, days (Backups), opening (Of, Done, Size) or
// opened (Folder on the computer Ducter runs on, Of, and what isn't in it).
type BackupLook struct {
	At      string      `json:"at"`
	Backups []BackupDay `json:"backups,omitempty"`
	Of      string      `json:"of,omitempty"`
	Done    float64     `json:"done,omitempty"`
	Size    float64     `json:"size,omitempty"`
	Folder  string      `json:"folder,omitempty"`
	Without *Some       `json:"without,omitempty"`
	Older   *Some       `json:"older,omitempty"`
	Shut    *Some       `json:"shut,omitempty"` // Ducter's own files: they stay in the backup
	Missing int         `json:"missing,omitempty"`
}

type BackupView struct {
	Backup Backing      `json:"backup"`
	Left   *Left        `json:"left,omitempty"`   // whatever becomes of its backups
	Former []OldPlace   `json:"former,omitempty"` // where they went before: only the passphrase from then opens those
	Aside  float64      `json:"aside,omitempty"`  // bytes left there from earlier backups; only when it is a lot
	Look   *BackupLook  `json:"look,omitempty"`
	Broke  *BackupBroke `json:"broke,omitempty"`
	Again  *BackupTried `json:"again,omitempty"`
}

// BackupTried is Try again: At asking, or asked with what it found.
type BackupTried struct {
	At      string `json:"at"`
	Files   int    `json:"files,omitempty"`
	Entries int    `json:"entries,omitempty"`
}

// BackupVerb is one thing asked of it: use, cancel, written, new_passphrase, now, again, forget, days, open, close or stop.
type BackupVerb struct {
	Do    string     `json:"do"`
	Place *PlacePick `json:"place,omitempty"`
	// Fresh, with use: a new passphrase of its own there.
	Fresh bool `json:"fresh,omitempty"`
	// ID and Lang, with open: which one, and the language of the text in it.
	ID   string `json:"id,omitempty"`
	Lang string `json:"lang,omitempty"`
}

// BackupDay is one backup as it can be brought back (packages/protocol/src/arrive.ts). Damaged: tried, and a
// piece of it was missing or wrong.
type BackupDay struct {
	ID      string  `json:"id"`
	At      string  `json:"at"`
	Entries int64   `json:"entries"`
	Bytes   float64 `json:"bytes"`
	Damaged bool    `json:"damaged,omitempty"`
	// Without: how many files it can't bring back.
	Without int `json:"without,omitempty"`
	// Older: how many it has only as they were at another time.
	Older int `json:"older,omitempty"`
	// Missing: how many entries of the conversation and the tasks it can't.
	Missing int `json:"missing,omitempty"`
}

// Missing is a stretch of entries that couldn't be brought back, and between which moments it was. From empty:
// from the beginning.
type Missing struct {
	Entries int    `json:"entries"`
	From    string `json:"from,omitempty"`
	To      string `json:"to"`
}

// FoundBackups is one folder of backups in a place, and whose they are.
type FoundBackups struct {
	Place   *BackupPlace `json:"place"`
	From    string       `json:"from"`
	Backups []BackupDay  `json:"backups"`
	Unread  string       `json:"unread,omitempty"`
}
