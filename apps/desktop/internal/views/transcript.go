package views

// An opened task as turns (D210, after D152): each opens with what someone
// said to the agent (the brief, your words, the partner's) and holds the
// agent's answer in order: its words, and between them its steps, a run of
// them as one summary line (D268), a failure, a subagent and thinking each
// its own. The Go port of
// packages/protocol/src/transcript.ts; both pass fixtures/transcript.json.
// Every text has its keys hidden (internal/redact): the home already hides
// them in what it sends; this is the second wall.

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/redact"
)

// StepRow is one line of a stretch: a step (n times in a row) or thinking.
type StepRow struct {
	Seq     int64  `json:"seq"`
	Step    *Step  `json:"step,omitempty"`
	Thought string `json:"thought,omitempty"`
	N       int    `json:"n"`
	Outcome string `json:"outcome"` // ok | error | missing (a probe that found nothing)
	Command string `json:"command,omitempty"`
	// Path (D530) is the whole path a file tool read or edited: what its file chip opens.
	Path   string `json:"path,omitempty"`
	Output string `json:"output,omitempty"`
	// OutputFull (D320): what it printed was cut at outputMax; its whole length.
	OutputFull int `json:"outputFull,omitempty"`
	// Hint is a real failure in words (D268): the service's message
	// unwrapped from its JSON, else the telling line; Code the HTTP status.
	Hint string `json:"hint,omitempty"`
	Code int    `json:"code,omitempty"`
	// Ms is how long it took (thinking, a subagent), from the event before.
	Ms *int64 `json:"ms,omitempty"`
	// Diff is an edit's lines (editdiff.go); DiffMore past them.
	Diff     []string `json:"diff,omitempty"`
	DiffMore int      `json:"diffMore,omitempty"`
	Added    int      `json:"added,omitempty"`
	Removed  int      `json:"removed,omitempty"`
}

// Line is a line of a stretch (D268): one step (K "row"), or a run of two
// or more steps as one summary line (K "group"), its tally in priority
// order (edits, commands, then the rest by count).
type Line struct {
	K     string    `json:"k"`
	Row   *StepRow  `json:"row,omitempty"`
	Seq   int64     `json:"seq,omitempty"`
	Rows  []StepRow `json:"rows,omitempty"`
	N     int       `json:"n,omitempty"`
	Tally []Tally   `json:"tally,omitempty"`
}

// Tally is one kind of step in a group: how many, and a service's name.
type Tally struct {
	Kind string `json:"kind"` // edited ran used read searched web browsed computer waited other
	N    int    `json:"n"`
	Name string `json:"name,omitempty"`
}

// PlanItem is an item of the agent's plan, as its harness last wrote it.
type PlanItem struct {
	Text  string `json:"text"`
	State string `json:"state"` // todo | doing | done
}

// Turn is what someone said to the agent, then everything up to the next
// thing said to it (D210).
type Turn struct {
	Seq    int64   `json:"seq"`
	Prompt *Block  `json:"prompt,omitempty"`
	Body   []Block `json:"body"`
}

// Block is one thing in the transcript. K is brief, voice, saved, steps,
// you, partner, report or note. D349: saved is a checkpoint that isn't what
// the agent just said, one quiet line without its words.
type Block struct {
	K    string `json:"k"`
	Seq  int64  `json:"seq"`
	Text string `json:"text,omitempty"`
	// Full (D320): the whole text's length when it was cut at textMax.
	Full  int       `json:"full,omitempty"`
	By    string    `json:"by,omitempty"`    // brief: you | partner
	Saved bool      `json:"saved,omitempty"` // voice: progress it saved
	Rows  []StepRow `json:"-"`
	Lines []Line    `json:"lines,omitempty"`
	// Note (D1198): brief, partner: what the partner added beside the
	// person's words, in its own.
	Note string `json:"note,omitempty"`
	// Yours (D1198): partner: Text is the person's own words, passed on whole.
	Yours bool `json:"yours,omitempty"`
	// Quoted (D1160): you: the lines of its files quoted with the words.
	Quoted []protocol.SentLine `json:"quoted,omitempty"`
	// About and Agreed: you: the thing of the list the words are about, by name; and what they did on
	// the page of what was agreed (Text is the new line, "" when it came off).
	About  string               `json:"about,omitempty"`
	Agreed *protocol.AgreedMark `json:"agreed,omitempty"`
	Live   bool                 `json:"live,omitempty"`
	Label  *string              `json:"label,omitempty"` // go (D284): the label of the Go relayed ("" its plain Go)
	State  string               `json:"state,omitempty"` // report
	Bad    bool                 `json:"bad,omitempty"`   // note: something failed
	// Cant (D472): an attempt that couldn't start, its why (said as the page says it).
	Cant *protocol.CantStart `json:"cant,omitempty"`
	// Tries (D471 round 2): how many starts failed the same way, said as one line.
	Tries int `json:"tries,omitempty"`
	// Refusal is why a compaction didn't run (D1165).
	Refusal *protocol.Refusal `json:"refusal,omitempty"`
	// Say is what a note says, worded from note.<say> (D207); Name fills it in.
	Say  string `json:"say,omitempty"`
	Name string `json:"name,omitempty"`
	// Effort is a retuned note's (D282): the effort it now runs at.
	Effort string `json:"effort,omitempty"`
	// Reported is a model_refused note's (D698 #289): the model the
	// harness kept instead of the one asked for (name). Never a silent
	// substitute: the task says both.
	Reported string `json:"reported,omitempty"`
	// From and To are a compaction's sizes, before and after (D288).
	From int `json:"from,omitempty"`
	To   int `json:"to,omitempty"`
	// Media (D206): you: the pictures sent with it; report: what it showed.
	Media []protocol.MediaRef `json:"media,omitempty"`
	// Items is a plan's (D268).
	Items []PlanItem `json:"items,omitempty"`
	// Timer is a wake's (D271): its wait was for a time. A wake's Text is
	// the wait's reason.
	Timer bool `json:"timer,omitempty"`
	// Limit is a wake's (D297): the agent's usage limit came back; Text is the agent.
	Limit bool `json:"limit,omitempty"`
	// At is an earlier note's (D299): when the outside session began; a
	// limit note's (D297): when the limit resets, when the agent said.
	At string `json:"at,omitempty"`
	// News is a partner block's (D677): what Ducter's PR watch told it, as
	// facts (the owned_news logged after it).
	News *RelayNews `json:"news,omitempty"`
	// Said is a report's (D680): the agent's last words when the report
	// follows directly, one tap away on the card (saidOnce).
	Said *Block `json:"said,omitempty"`
	// List is a list line's: what a big piece of work's list says in the talk.
	List *protocol.ListSaid `json:"list,omitempty"`
}

// RelayNews (D677) is what Ducter's PR watch told a task, as facts: the PR,
// each kind of news once with the one that matters most first, who wrote
// the first comment or review, CI's counts when it ended. The TypeScript
// twin is packages/protocol/src/transcript.ts relayNewsOf.
type RelayNews struct {
	PR     string   `json:"pr"`
	Kinds  []string `json:"kinds"`
	By     string   `json:"by,omitempty"`
	Passed *int     `json:"passed,omitempty"`
	Total  *int     `json:"total,omitempty"`
}

var newsRank = []string{"merged", "closed", "changes", "ci_failed", "review", "ci", "comment", "push", "other"}

func rankOf(k string) int {
	for i, x := range newsRank {
		if x == k {
			return i
		}
	}
	return len(newsRank)
}

// relayNewsOf is an owned_news body as RelayNews (nil for a quiet look).
func relayNewsOf(b *protocol.OwnedNews) *RelayNews {
	if len(b.News) == 0 {
		return nil
	}
	n := &RelayNews{PR: b.PR, Kinds: []string{}}
	for _, f := range b.Facts {
		if posOf(n.Kinds, f.Kind) < 0 {
			n.Kinds = append(n.Kinds, f.Kind)
		}
		if n.By == "" && f.By != "" && (f.Kind == "comment" || f.Kind == "review" || f.Kind == "changes") {
			n.By = f.By
		}
		if f.Total != nil && n.Total == nil {
			p := 0
			if f.Passed != nil {
				p = *f.Passed
			}
			tot := *f.Total
			n.Passed, n.Total = &p, &tot
		}
	}
	if len(b.Facts) == 0 && (b.Seen.State == "merged" || b.Seen.State == "closed") {
		n.Kinds = append(n.Kinds, b.Seen.State)
	}
	sort.SliceStable(n.Kinds, func(i, j int) bool { return rankOf(n.Kinds[i]) < rankOf(n.Kinds[j]) })
	return n
}

// The words core's work.ts sends a task when its own wait ends (D271),
// timers first.
var wakes = []struct {
	re    *regexp.Regexp
	timer bool
	limit bool
}{
	// D297 (core work.ts limitWake): the agent's limit came back; the reason is the agent.
	{regexp.MustCompile(`^(.+?) 的额度恢复了，接着做刚才没做完的。$`), true, true},
	{regexp.MustCompile(`^(.+?)'s usage limit has reset\. Carry on where you left off\.$`), true, true},
	// D429: a task in rounds hears one more line after its wake (a round
	// ends with progress): kept off the hairline. D593: a Keep's round hears
	// the Keep itself next (「…」现在的要求 / What “…” asks now).
	{regexp.MustCompile(`^到时间了：「([\s\S]+?)」。接着做。(?:\n\n(?:这是循环里的一轮|「[^」\n]+」现在的要求)[\s\S]*)?$`), true, false},
	{regexp.MustCompile(`^It's time: "([\s\S]+?)"\. Carry on\.(?:\n\n(?:This is one round|What “[^”\n]+” asks now)[\s\S]*)?$`), true, false},
	{regexp.MustCompile(`^等到了：「([\s\S]+?)」(?:（[^（）]*）)?。接着做。(?:\n\n(?:这是循环里的一轮|「[^」\n]+」现在的要求)[\s\S]*)?$`), false, false},
	{regexp.MustCompile(`^The wait is over: "([\s\S]+?)"(?: \([^()]*\))?\. Carry on\.(?:\n\n(?:This is one round|What “[^”\n]+” asks now)[\s\S]*)?$`), false, false},
}

// wakeOf is a wake as Ducter sends it (D271): the wait's reason and
// whether it was a timer; ok=false for anything else.
func wakeOf(text string) (reason string, timer, ok bool) {
	reason, timer, _, ok = wakeOfLimit(text)
	return
}

// wakeOfLimit is wakeOf that also says whether the wake was the agent's
// limit coming back (D297).
func wakeOfLimit(text string) (reason string, timer, limit, ok bool) {
	text = strings.TrimSpace(text)
	for _, w := range wakes {
		if m := w.re.FindStringSubmatch(text); m != nil {
			return strings.TrimSpace(m[1]), w.timer, w.limit, true
		}
	}
	return "", false, false, false
}

// Ducter's own words to a task (D271), logged before they carried from
// "ducter" (as from the user).
var tolds = []struct {
	re  *regexp.Regexp
	say string
}{
	{regexp.MustCompile(`^You may use (.+?) now: the user's own phone`), "lent"},
	{regexp.MustCompile(`^(?:Ducter's (?:browser|phone) is yours again|The user handed Ducter's browser back)`), "returned"},
	{regexp.MustCompile(`^(.+?) (?:is back\. If the work still needs it|answers again and is still lent to you)`), "returned"},
	{regexp.MustCompile(`^The user (?:said no to lending you their phone|said not now to using their own phone)`), "declined"},
	{regexp.MustCompile(`^The user pressed 停下 / Stop`), "stopped"},
	{regexp.MustCompile(`^The user reopened this task\.`), "reopened"},
	// D437: another AI looked the result over first and found something; name = that AI.
	{regexp.MustCompile(`^Before your result goes to the user, another AI \((.+?)\) read it`), "looked"},
	// D299: a session from outside Ducter, carried on here.
	{regexp.MustCompile(`^The user picked this session up again in Ducter`), "adopted"},
	// D280: a loan of the person's own phone ended: taken back, given back
	// (or the task finished), or lost.
	{regexp.MustCompile(`^Your loan of (.+?) ended: (?:the user |Android's switch for Ducter went off)`), "taken_back"},
	{regexp.MustCompile(`^Your loan of (.+?) ended: (?:you gave it back|the task finished)`), "given_back"},
	{regexp.MustCompile(`^Your loan of (.+?) ended: `), "loan_lost"},
	// D284: Ducter's words about the person's phone logged as from the user
	// before D271/D280, and any other line that names the person as "the
	// user": a person never calls themself that to their own agent.
	{regexp.MustCompile(`^The user stopped you using their phone`), "stopped"},
	{regexp.MustCompile(`^(?:Recording .+?'s screen now|The recording (?:of .+?'s screen didn't start|is saved|stopped early)|.+?'s screen (?:is on again and it is still lent to you|went off by itself \(a screen timeout))`), "other"},
	{regexp.MustCompile(`^The user\b`), "other"},
}

var (
	standInTold = regexp.MustCompile(`^Ducter answered this for the user from what they already said \("((?s:.*?))"\): ([^\n]+)`)
	// D1254: a default nobody answered (protocol by-default.ts).
	defaultTold = regexp.MustCompile(`^No answer came from the user in time, so Ducter took [^:\n]+: ([^\n]+)`)
	standInBack = regexp.MustCompile(`^The user took back the answer Ducter gave for them on your question \("([^\n]*?)"\)`)
)

// toldOf is what Ducter told the agent (D271), from a user-role line:
// from "ducter" always is; an older line from the user is when its words
// are one of Ducter's own. ok=false for the person's words.
func toldOf(text, from string) (say, name string, ok bool) {
	text = strings.TrimSpace(text)
	// D967: the stand-in's answer as the task heard it, and its take-back (protocol transcript.ts).
	if m := defaultTold.FindStringSubmatch(text); m != nil {
		return "standin_default", strings.TrimSpace(m[1]), true
	}
	if m := standInTold.FindStringSubmatch(text); m != nil {
		if m[1] == "" {
			return "standin_default", strings.TrimSpace(m[2]), true
		}
		return "standin", strings.TrimSpace(m[2]), true
	}
	if m := standInBack.FindStringSubmatch(text); m != nil {
		return "standin_back", strings.TrimSpace(m[1]), true
	}
	for _, x := range tolds {
		if m := x.re.FindStringSubmatch(text); m != nil {
			if len(m) > 1 {
				name = strings.TrimSpace(m[1])
			}
			return x.say, name, true
		}
	}
	if from == "ducter" {
		return "other", "", true
	}
	return "", "", false
}

// inTurn reports whether the agent is in a turn now (D271): it did or
// heard something since its last turn ended, or no turn has ended yet. A
// task resting on a wait after its turn ended is not. The port of inTurn
// in packages/protocol/src/transcript.ts.
func inTurn(events []protocol.LogEvent) bool {
	for i := len(events) - 1; i >= 0; i-- {
		if events[i].Kind != protocol.KindTaskEvent {
			continue
		}
		body, _ := events[i].Typed()
		te, ok := body.(*protocol.TaskEvent)
		if !ok {
			continue
		}
		if te.Role == "system" {
			var r map[string]any
			_ = json.Unmarshal(te.Raw, &r)
			if r["turnEnd"] == true || r["kind"] == "turn_ended" {
				return false
			}
			continue
		}
		return true
	}
	for i := range events {
		if events[i].Kind == protocol.KindTaskOpen {
			return true
		}
	}
	return false
}

var (
	spaceRe       = regexp.MustCompile(`\s+`)
	disconnectRe  = regexp.MustCompile(`^(.+?) disconnected`)
	isBackRe      = regexp.MustCompile(`^(.+?) is back`)
	waitingForRe  = regexp.MustCompile(`^waiting for (.+?):`)
	retryRe       = regexp.MustCompile(`^retry (\d+)`)
	deliveryRe    = regexp.MustCompile(`(?i)^delivery failed`)
	startFailRe   = regexp.MustCompile(`(?i)^failed to start`)
	resumeFailRe  = regexp.MustCompile(`(?i)^(failed to resume|could not switch|Claude in Chrome isn't connected, and)`)
	sessionFailRe = regexp.MustCompile(`(?i)^(turn failed|event stream error|nudge failed|failed to)`)
)

// noteOf is a system line as a note, or ok=false when it says nothing to a
// person (D207): the runner's own lines are worded by the clients from
// note.<say>, never shown in the English they were logged in. The port of
// noteOf in packages/protocol/src/transcript.ts.
func noteOf(text string, raw json.RawMessage) (Block, bool) {
	var r map[string]any
	_ = json.Unmarshal(raw, &r)
	obj := func(k string) map[string]any { m, _ := r[k].(map[string]any); return m }
	str := func(v any) string { s, _ := v.(string); return strings.TrimSpace(s) }
	from := func(re *regexp.Regexp) string {
		if m := re.FindStringSubmatch(text); m != nil {
			return strings.TrimSpace(m[1])
		}
		return ""
	}
	truthy := func(v any) bool { return v != nil && v != false && v != "" && v != 0.0 }
	or := func(a, b string) string {
		if a != "" {
			return a
		}
		return b
	}
	_, hasDevice := r["device"]
	// D297: the agent's usage limit ran out: one calm line (when it resets, if
	// it said), never an error; the turn that failed on it says nothing.
	if lim := obj("limit"); lim != nil && str(lim["harness"]) != "" {
		return Block{Say: "limit", Name: harnessName(str(lim["harness"])), At: str(lim["resetsAt"])}, true
	}
	if r["kind"] == "turn_ended" && r["outcome"] == "failed" && (r["failure"] == "quota" || r["failure"] == "rate_limited") {
		return Block{}, false
	}
	// D1161: what was said while the person had it in their own terminal follows.
	if x := obj("terminal"); x != nil {
		left, _ := x["left"].(float64)
		unread, _ := x["unread"].(bool)
		return Block{Say: "terminal", From: int(left), Bad: unread}, true
	}
	// D299: a session the person ran outside Ducter: its earlier turns follow.
	if out := obj("outside"); out != nil {
		name := ""
		if ag := str(out["agent"]); ag != "" {
			name = harnessName(ag)
		}
		return Block{Say: "earlier", Name: name, At: str(out["at"])}, true
	}
	switch {
	// D268: a divider for a compaction or an interruption; a retry only while it is the latest thing.
	case r["kind"] == "compaction_ended" && r["outcome"] != "failed":
		// D288: with the size before and after when known.
		size := func(v any) int {
			if f, ok := v.(float64); ok && f > 0 {
				return int(math.Round(f))
			}
			return 0
		}
		from := size(r["before"])
		if from == 0 {
			from = size(r["contextTokens"])
		}
		return Block{Say: "compacted", From: from, To: size(r["after"])}, true
	case r["slash"] == "compact" && truthy(r["failed"]):
		var why struct {
			Refusal *protocol.Refusal `json:"refusal"`
		}
		_ = json.Unmarshal(raw, &why)
		return Block{Say: "compact_failed", Bad: why.Refusal == nil, Refusal: why.Refusal}, true
	case obj("closing") != nil: // D1165: its last session is still open on its computer (no name: the home's)
		return Block{Say: "closing", Name: str(obj("closing")["name"])}, true
	case r["kind"] == "turn_ended" && r["outcome"] == "aborted":
		return Block{Say: "interrupted"}, true
	case r["kind"] == "retry":
		return Block{Say: "retry", Name: from(retryRe)}, true
	// D473: Ducter's own repair, one quiet line (never an error).
	case obj("mend") != nil && mendHows[str(obj("mend")["how"])]:
		return Block{Say: "mend_" + str(obj("mend")["how"]), Name: str(obj("mend")["name"])}, true
	// D1247: slow to start, and started again at once.
	case truthy(r["startAgain"]):
		return Block{Say: "mend_reopen"}, true
	case truthy(r["stall"]):
		return Block{Say: "stalled"}, true
	// D908: more words after the work was merged: from the
	// latest base, or the working copy kept as it was.
	case obj("freshBase") != nil:
		fb := obj("freshBase")
		switch str(fb["kept"]) {
		case "":
			return Block{Say: "fresh_base", Name: str(fb["base"])}, true
		case "uncommitted":
			return Block{Say: "fresh_base_kept", Name: str(fb["base"])}, true
		case "unpushed":
			return Block{Say: "fresh_base_kept_unpushed", Name: str(fb["base"])}, true
		default:
			return Block{Say: "fresh_base_kept_other", Name: str(fb["base"])}, true
		}
	// D804: picking up the last session took too long, so a new one carries on.
	case r["fresh"] == "slow_open":
		return Block{Say: "fresh_slow"}, true
	// D809: a handed-over conversation too large to resume: a new session from its own summary.
	case r["fresh"] == "large":
		return Block{Say: "fresh_large"}, true
	// D528: a round's designed fresh session is silent; only a refused resume is said.
	case truthy(r["fresh"]) && r["fresh"] != "round":
		return Block{Say: "fresh"}, true
	case truthy(r["effortDropped"]):
		return Block{Say: "effort_dropped", Name: str(r["effortDropped"])}, true
	case obj("modelRefused") != nil:
		// D698 (#289): OAR refused a model the harness would have replaced
		// silently (codex's readback). Name = asked, Reported = what it has.
		mr := obj("modelRefused")
		return Block{Say: "model_refused", Bad: true, Name: str(mr["asked"]), Reported: str(mr["reported"])}, true
	case obj("browser") != nil && truthy(obj("browser")["guard"]):
		return Block{Say: "guard"}, true
	case obj("browser") != nil && obj("browser")["driver"] == "cua":
		return Block{Say: "to_own_browser"}, true
	// D282: the same agent with another model or effort.
	case obj("retuned") != nil:
		rt := obj("retuned")
		return Block{Say: "retuned", Name: str(rt["model"]), Effort: str(rt["effort"])}, true
	// D820 (where.md §21): the same agent on another of its accounts here.
	case obj("accountMoved") != nil:
		am := obj("accountMoved")
		if w := str(am["who"]); w != "" {
			return Block{Say: "account", Name: w}, true
		}
		agent := ""
		if h := str(am["harness"]); h != "" {
			agent = harnessName(h)
		}
		return Block{Say: "account_other", Name: agent}, true
	// D157: another computer; D282: another agent.
	case obj("moved") != nil:
		return Block{Say: "moved", Name: str(obj("moved")["to"])}, true
	case obj("switched") != nil:
		to := ""
		if sw := obj("switched"); str(sw["to"]) != "" {
			to = harnessName(str(sw["to"]))
		}
		return Block{Say: "switched", Name: to}, true
	// D293: its worker dropped and holds the session for its grace.
	case hasDevice && r["reconnecting"] == true:
		return Block{Say: "reconnecting", Name: str(r["name"])}, true
	case hasDevice && r["offline"] == true:
		return Block{Say: "offline", Name: or(str(r["name"]), from(disconnectRe))}, true
	case hasDevice && r["offline"] == false:
		return Block{Say: "back", Name: or(str(r["name"]), from(isBackRe))}, true
	case r["waits"] == "asleep" || r["waits"] == "unreachable":
		return Block{Say: "waiting_device", Name: or(str(r["name"]), from(waitingForRe))}, true
	case deliveryRe.MatchString(text):
		// #363: with why it didn't get through, said inline.
		return Block{Say: "error_delivery", Bad: true, Cant: cantOfRaw(r["cant"])}, true
	case startFailRe.MatchString(text):
		// D472: each attempt says why it couldn't start, as the page does.
		return Block{Say: "error_start", Bad: true, Cant: cantOfRaw(r["cant"])}, true
	case resumeFailRe.MatchString(text):
		return Block{Say: "error_resume", Bad: true}, true
	case sessionFailRe.MatchString(text):
		return Block{Say: "error", Bad: true}, true
	}
	return Block{}, false
}

func normSpace(s string) string { return strings.TrimSpace(spaceRe.ReplaceAllString(s, " ")) }

func shellCommand(raw json.RawMessage) string {
	var v any
	if json.Unmarshal(raw, &v) != nil {
		return ""
	}
	if s, ok := v.(string); ok {
		return s
	}
	o, _ := v.(map[string]any)
	for _, k := range []string{"command", "cmd", "script", "code", "CommandLine"} {
		switch x := o[k].(type) {
		case string:
			if strings.TrimSpace(x) != "" {
				return strings.TrimSpace(x)
			}
		case []any:
			parts := make([]string, 0, len(x))
			for _, p := range x {
				s, ok := p.(string)
				if !ok {
					parts = nil
					break
				}
				parts = append(parts, s)
			}
			if parts != nil {
				return strings.Join(parts, " ")
			}
		}
	}
	return ""
}

func clipLines(s string, n int) string {
	ls := strings.Split(s, "\n")
	if len(ls) > n {
		ls = ls[:n]
	}
	return strings.Join(ls, "\n")
}

var (
	failWordRe = regexp.MustCompile(`(?i)error|fail|✗|exception|fatal|denied|not found|cannot|panic`)
	noFailRe   = regexp.MustCompile(`(?i)\b0 (fail|error)`)
)

// failLine is a failure's telling line: the first that names an error,
// else the last that says anything.
func failLine(output string) string {
	var ls []string
	for _, l := range strings.Split(output, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			ls = append(ls, l)
		}
	}
	l := ""
	for _, x := range ls {
		if failWordRe.MatchString(x) && !noFailRe.MatchString(x) {
			l = x
			break
		}
	}
	// The last line that says something; a stack frame ("at f (x.js:8)")
	// says nothing to a person (D268).
	for i := len(ls) - 1; l == "" && i >= 0; i-- {
		if !strings.HasPrefix(ls[i], "at ") && !strings.HasPrefix(ls[i], "at\t") {
			l = ls[i]
		}
	}
	if l == "" && len(ls) > 0 {
		l = ls[len(ls)-1]
	}
	if r := []rune(l); len(r) > 160 {
		l = string(r[:159]) + "…"
	}
	return l
}

var (
	trivialRe    = regexp.MustCompile(`(?i)^(action completed|completed|ok|done|success|succeeded|true|null|\{\}|\[\])?[.!]?$`)
	statusCodeRe = regexp.MustCompile(`(?i)\b(?:HTTP|status|error|code)\b[^\d\n]{0,12}([1-5]\d\d)\b`)
	threeDigits  = regexp.MustCompile(`^\d{3}$`)
	trailColonRe = regexp.MustCompile(`[:：]\s*$`)
)

// trivialOutput is output that says nothing ("Action completed."): its step
// has nothing to open (D268).
func trivialOutput(s string) bool { return trivialRe.MatchString(strings.TrimSpace(s)) }

// failOf is a failure in words (D268): the message inside a service's JSON
// and the HTTP status it names.
func failOf(output string) (string, int) {
	raw := strings.TrimSpace(output)
	hint, code := "", 0
	status := func(v any) int {
		n := 0
		switch x := v.(type) {
		case float64:
			n = int(x)
		case string:
			if threeDigits.MatchString(x) {
				fmt.Sscan(x, &n)
			}
		}
		if n >= 100 && n < 600 {
			return n
		}
		return 0
	}
	s := func(v any) string { x, _ := v.(string); return strings.TrimSpace(x) }
	j, k := strings.Index(raw, "{"), strings.LastIndex(raw, "}")
	if j >= 0 && k > j {
		var o map[string]any
		if json.Unmarshal([]byte(raw[j:k+1]), &o) == nil && o != nil {
			e, _ := o["error"].(map[string]any)
			for _, h := range []string{s(o["message"]), s(e["message"]), s(o["error"]), s(o["detail"])} {
				if h != "" {
					hint = h
					break
				}
			}
			for _, c := range []int{status(o["status"]), status(e["code"]), status(o["code"]), status(e["status"])} {
				if c != 0 {
					code = c
					break
				}
			}
			if hint == "" {
				hint = trailColonRe.ReplaceAllString(failLine(raw[:j]), "")
			}
		}
	}
	if hint == "" {
		hint = failLine(raw)
	}
	if code == 0 {
		if m := statusCodeRe.FindStringSubmatch(raw); m != nil {
			fmt.Sscan(m[1], &code)
		}
	}
	if r := []rune(hint); len(r) > 160 {
		hint = string(r[:159]) + "…"
	}
	return hint, code
}

var knownServices = map[string]string{
	"github": "GitHub", "gitlab": "GitLab", "linear": "Linear", "slack": "Slack", "notion": "Notion", "figma": "Figma", "sentry": "Sentry",
	"jira": "Jira", "stripe": "Stripe", "vercel": "Vercel", "supabase": "Supabase", "nowledge-mem": "Nowledge Mem", "gmail": "Gmail",
}

var (
	claudeAIRe = regexp.MustCompile(`(?i)^claude_ai_`)
	pluginRe   = regexp.MustCompile(`(?i)^plugin_[^_]+_`)
	wordSepRe  = regexp.MustCompile(`[-_.\s]+`)
)

// serviceName is a connected service's name as a person says it: github →
// GitHub, claude_ai_Gmail → Gmail.
func serviceName(server string) string {
	s := pluginRe.ReplaceAllString(claudeAIRe.ReplaceAllString(server, ""), "")
	if k, ok := knownServices[strings.ToLower(s)]; ok {
		return k
	}
	var words []string
	for _, w := range wordSepRe.Split(s, -1) {
		if w != "" {
			words = append(words, strings.ToUpper(w[:1])+w[1:])
		}
	}
	return strings.Join(words, " ")
}

var tallyOrder = []string{"edited", "ran", "used", "read", "searched", "web", "browsed", "computer", "waited", "other"}

func posOf(list []string, s string) int {
	for i, x := range list {
		if x == s {
			return i
		}
	}
	return -1
}

// tallyOf is what a run of steps did, by kind: edits first, then commands,
// then the rest, most first.
func tallyOf(rows []StepRow) []Tally {
	var out []Tally
	at := map[string]int{}
	for _, r := range rows {
		st := r.Step
		kind, name := "other", ""
		switch st.Kind {
		case "edited", "ran", "read", "browsed", "computer", "waited":
			kind = st.Kind
		case "searched":
			kind = "searched"
			if st.Act == "web" {
				kind = "web"
			}
		case "other":
			if st.Via != "" {
				kind, name = "used", serviceName(st.Via)
			}
		}
		key := kind + ":" + name
		if i, ok := at[key]; ok {
			out[i].N += r.N
			continue
		}
		at[key] = len(out)
		out = append(out, Tally{Kind: kind, N: r.N, Name: name})
	}
	rank := func(t Tally) int {
		switch t.Kind {
		case "edited":
			return 0
		case "ran":
			return 1
		}
		return 2
	}
	sort.SliceStable(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if rank(a) != rank(b) {
			return rank(a) < rank(b)
		}
		if rank(a) == 2 && a.N != b.N {
			return a.N > b.N
		}
		return posOf(tallyOrder, a.Kind) < posOf(tallyOrder, b.Kind)
	})
	return out
}

// alone is a row that stands on its own line: thinking, a failure, a
// subagent (D268).
func alone(r *StepRow) bool {
	return r.Step == nil || r.Outcome == "error" || r.Step.Kind == "delegated" || r.Step.Kind == "background"
}

// linesOf is a stretch's rows as lines (D268): a run of two or more steps
// is one summary line.
func linesOf(rows []StepRow) []Line {
	var out []Line
	var run []StepRow
	flush := func() {
		n := 0
		for _, r := range run {
			n += r.N
		}
		if n >= 2 {
			out = append(out, Line{K: "group", Seq: run[0].Seq, Rows: run, N: n, Tally: tallyOf(run)})
		} else {
			for i := range run {
				r := run[i]
				out = append(out, Line{K: "row", Row: &r})
			}
		}
		run = nil
	}
	for i := range rows {
		r := rows[i]
		if alone(&r) {
			flush()
			out = append(out, Line{K: "row", Row: &r})
			continue
		}
		run = append(run, r)
	}
	flush()
	return out
}

var (
	planDoneRe  = regexp.MustCompile(`complete|done`)
	planDoingRe = regexp.MustCompile(`progress|doing|active|running`)
)

// planOf is a harness's plan (Claude Code's TodoWrite, Codex's update_plan)
// as items, or nil.
func planOf(name string, input json.RawMessage) []PlanItem {
	_, tool := splitTool(name)
	key := ""
	switch tool {
	case "TodoWrite", "todo_write", "todowrite":
		key = "todos"
	case "update_plan":
		key = "plan"
	default:
		return nil
	}
	var o map[string]any
	if len(input) == 0 || json.Unmarshal(input, &o) != nil {
		return nil
	}
	list, ok := o[key].([]any)
	if !ok {
		return nil
	}
	s := func(v any) string { x, _ := v.(string); return strings.TrimSpace(x) }
	var items []PlanItem
	for _, x := range list {
		e, _ := x.(map[string]any)
		text := ""
		for _, k := range []string{"content", "step", "text", "title"} {
			if text = s(e[k]); text != "" {
				break
			}
		}
		if text == "" {
			continue
		}
		st, state := strings.ToLower(s(e["status"])), "todo"
		switch {
		case planDoneRe.MatchString(st):
			state = "done"
		case planDoingRe.MatchString(st):
			state = "doing"
		}
		items = append(items, PlanItem{Text: redact.Text(text), State: state})
	}
	return items
}

// lastSeq is the seq of the last event a block holds (a stretch's last
// step): how long a turn took (D268).
func lastSeq(b *Block) int64 {
	s := b.Seq
	for _, l := range b.Lines {
		if l.Row != nil && l.Row.Seq > s {
			s = l.Row.Seq
		}
		for _, r := range l.Rows {
			if r.Seq > s {
				s = r.Seq
			}
		}
	}
	return s
}

func isRetry(b *Block) bool { return b != nil && b.K == "note" && b.Say == "retry" }

// turnsOf is blocks as turns: a brief, your words or the partner's open one.
func turnsOf(blocks []Block) []Turn {
	var out []Turn
	for i := range blocks {
		b := blocks[i]
		switch b.K {
		case "brief", "you", "partner", "wake", "told", "go":
			out = append(out, Turn{Seq: b.Seq, Prompt: &b, Body: []Block{}})
			continue
		}
		if len(out) == 0 {
			out = append(out, Turn{Seq: b.Seq, Body: []Block{}})
		}
		out[len(out)-1].Body = append(out[len(out)-1].Body, b)
	}
	return out
}

// D320: the most of one text a block carries (the agent's words, the
// person's, a brief, a report), and of a step's output: a megabyte pasted
// or printed is never laid out whole. Full (OutputFull on a row) is the
// whole length, in UTF-16 units as the TS reference counts; Show all opens
// the whole text, read from its event, in the viewer.
const (
	textMax   = 20000
	outputMax = 8000
)

// clipText cuts s to at most max UTF-16 units (at a whole character) and
// marks the cut with "…"; full is s's length when it was cut, else 0.
func clipText(s string, max int) (string, int) {
	n := 0
	cut := -1
	for i, r := range s {
		w := 1
		if r >= 0x10000 {
			w = 2
		}
		if cut < 0 && n+w > max {
			cut = i
		}
		n += w
	}
	if n <= max {
		return s, 0
	}
	return s[:cut] + "…", n
}

// clipWords is a text cut at textMax with its keys hidden, and its whole
// length when it was cut.
func clipWords(s string) (string, int) {
	c, full := clipText(s, textMax)
	return redact.Text(c), full
}

// promptOf is what opens a turn (D210), from one event: the brief (the
// first task_open with one, unless briefed), the person's words, the
// partner's, a wake, Ducter's own note or a Go relayed (D271, D284);
// ok=false for everything else. Shared by blocksOf and the session index
// (D320), so both cut turns in the same places.
func promptOf(ev *protocol.LogEvent, briefed bool) (Block, bool) {
	body, _ := ev.Typed()
	switch b := body.(type) {
	case *protocol.TaskOpen:
		if briefed || strings.TrimSpace(b.Brief) == "" {
			return Block{}, false
		}
		by := "partner"
		if b.Origin == "you" {
			by = "you"
		}
		if m, ok := readMarks(b.Brief); ok && by != "you" { // D1198: the person's words, and the note beside them
			text, full, note := m.voices()
			if m.theirs() {
				by = "you"
			}
			return Block{K: "brief", Seq: ev.Seq, Text: text, Full: full, By: by, Note: note, Media: b.Media}, true
		}
		text, full := clipWords(briefShown(strings.TrimSpace(b.Brief)))
		return Block{K: "brief", Seq: ev.Seq, Text: text, Full: full, By: by, Media: b.Media}, true
	case *protocol.TaskEvent:
		if b.Role != "user" || len(b.Thinking) > 0 || b.Tool != nil {
			return Block{}, false
		}
		text := strings.TrimSpace(b.Text)
		if text == "" && len(b.Media) == 0 {
			return Block{}, false
		}
		// D813: in a subagent's own conversation, what the task's agent asked it opens each turn.
		if b.From == "agent" {
			t, full := clipWords(text)
			return Block{K: "brief", Seq: ev.Seq, Text: t, Full: full, By: "agent"}, true
		}
		if b.From == "runner" || b.From == "" && (strings.HasPrefix(text, `Start the task "`) || strings.HasPrefix(text, "<brief>")) {
			return Block{}, false // the runner's kickoff, not something anyone said
		}
		if b.From == "partner" || ev.Origin == protocol.OriginPartner {
			// D271: a wake of its own wait reads as a hairline, never the partner's card.
			if reason, timer, limit, ok := wakeOfLimit(text); ok {
				return Block{K: "wake", Seq: ev.Seq, Text: redact.Text(reason), Timer: timer, Limit: limit}, true
			}
			if m, ok := readMarks(text); ok && b.From == "partner" { // D1198
				t, full, note := m.voices()
				return Block{K: "partner", Seq: ev.Seq, Text: t, Full: full, Yours: m.theirs(), Note: note, Media: b.Media}, true
			}
			t, full := clipWords(text)
			return Block{K: "partner", Seq: ev.Seq, Text: t, Full: full, Media: b.Media}, true
		}
		// D284: the person's Go on a card, as Ducter relays it, is a quiet chip.
		if label, ok := goRelay(text); ok {
			label = redact.Text(label)
			return Block{K: "go", Seq: ev.Seq, Label: &label, Text: redact.Text(text)}, true
		}
		// D271: what Ducter itself told it is never the person's bubble.
		if say, name, ok := toldOf(text, b.From); ok {
			return Block{K: "told", Seq: ev.Seq, Say: say, Name: redact.Text(name), Text: redact.Text(text)}, true
		}
		// What stands above the words for the agent (the thing they are about, the line they replace) is a fact
		// beside them here: nobody typed that mark.
		var raw struct {
			Thing  string               `json:"thing"`
			Agreed *protocol.AgreedMark `json:"agreed"`
		}
		_ = json.Unmarshal(b.Raw, &raw)
		under := func(above string) string {
			return strings.TrimPrefix(text, "> "+strings.ReplaceAll(above, "\n", "\n> ")+"\n\n")
		}
		if m := raw.Agreed; m != nil {
			new := text
			if m.Off {
				new = ""
			} else if m.Was != "" && m.Yes == "" {
				new = under(m.Was)
			}
			t, full := clipWords(new)
			return Block{K: "you", Seq: ev.Seq, Text: t, Full: full, Agreed: &protocol.AgreedMark{Was: redact.Text(m.Was), Off: m.Off, Yes: m.Yes}}, true
		}
		if raw.Thing != "" {
			t, full := clipWords(under(raw.Thing))
			return Block{K: "you", Seq: ev.Seq, Text: t, Full: full, Media: b.Media, About: redact.Text(raw.Thing)}, true
		}
		t, full := clipWords(text)
		quoted := protocol.SplitLineQuotes(text) // D1160: read before the text is cut
		for i := range quoted {
			quoted[i].Note = redact.Text(quoted[i].Note)
		}
		return Block{K: "you", Seq: ev.Seq, Text: t, Full: full, Media: b.Media, Quoted: quoted}, true
	}
	return Block{}, false
}

// buildCtx is what a part of a task's events (one turn of its session
// index, D320) needs from the events before it, so building it alone gives
// what building them all would: whether the brief was said already, the
// latest report's seq (said above the transcript; HasReport: it is given,
// even as none), the time of the event before, that more follows (a retry
// at its end is no longer the latest), and the app a run of browser steps
// was in.
type buildCtx struct {
	Briefed    bool
	HasReport  bool
	LastReport int64
	PrevTS     string
	More       bool
	App        string
}

// blocksOf is a task's events as blocks; working: its last stretch is live.
func blocksOf(harness string, events []protocol.LogEvent, working bool) []Block {
	blocks, _ := build(harness, events, working, buildCtx{})
	return blocks
}

// build is blocksOf with what the events before them left (D320), and the
// app its last browser step was in, for the part after it.
func build(harness string, events []protocol.LogEvent, working bool, ctx buildCtx) ([]Block, string) {
	var out []Block
	last := int64(-1)
	if ctx.HasReport {
		if ctx.LastReport > 0 {
			last = ctx.LastReport
		}
	} else {
		for _, ev := range events {
			if ev.Kind == protocol.KindReport {
				last = ev.Seq
			}
		}
	}
	app, briefed := ctx.App, ctx.Briefed
	stretch := func() *Block {
		if n := len(out); n > 0 && out[n-1].K == "steps" {
			return &out[n-1]
		}
		return nil
	}
	addRow := func(seq int64, row StepRow) {
		s := stretch()
		if s == nil {
			out = append(out, Block{K: "steps", Seq: seq})
			s = &out[len(out)-1]
		}
		s.Rows = append(s.Rows, row)
	}
	plan := -1
	// How long since the event before (thinking ends when what follows
	// begins; a subagent's call is logged when it ends).
	var prevAt time.Time
	if ctx.PrevTS != "" {
		prevAt, _ = time.Parse(time.RFC3339Nano, ctx.PrevTS)
	}
	for i := range events {
		ev := &events[i]
		at, perr := time.Parse(time.RFC3339Nano, ev.TS)
		var took *int64
		if perr == nil && !prevAt.IsZero() && !at.Before(prevAt) {
			ms := at.Sub(prevAt).Milliseconds()
			took = &ms
		}
		if perr == nil {
			prevAt = at
		} else {
			prevAt = time.Time{}
		}
		body, _ := ev.Typed()
		// A retry is said only while it is the latest thing: whatever comes next takes its place.
		if n := len(out); n > 0 && isRetry(&out[n-1]) {
			quiet := false
			if te, ok := body.(*protocol.TaskEvent); ok && te.Role == "system" {
				_, said := noteOf(strings.TrimSpace(te.Text), te.Raw)
				quiet = !said
			}
			if !quiet {
				out = out[:n-1]
				if plan >= len(out) {
					plan = -1
				}
			}
		}
		switch b := body.(type) {
		case *protocol.TaskOpen:
			if p, ok := promptOf(ev, briefed); ok {
				briefed = true
				out = append(out, p)
			}
		case *protocol.Checkpoint:
			raw := strings.TrimSpace(b.Text)
			if raw == "" {
				continue
			}
			text, _ := clipWords(raw)
			// Saved what it just said: the same words once, marked saved.
			said := -1
			for i := len(out) - 1; i >= 0; i-- {
				if out[i].K != "steps" {
					said = i
					break
				}
			}
			if said >= 0 && out[said].K == "voice" && normSpace(out[said].Text) == normSpace(text) {
				out[said].Saved = true
			} else if n := len(out); n > 0 && out[n-1].K == "voice" {
				out[n-1].Saved = true // D349: its note, under the words it just said
			} else if n := len(out); n > 0 && out[n-1].K == "saved" {
				out[n-1].Seq = ev.Seq // D349: a run of saves in a row is one, the latest
			} else {
				out = append(out, Block{K: "saved", Seq: ev.Seq})
			}
		case *protocol.ListEvent:
			if b.Said != nil {
				out = append(out, Block{K: "list", Seq: ev.Seq, List: b.Said})
			}
		case *protocol.OwnedNews:
			// D677: what the PR watch just told it, as facts, on the words it was told in.
			if n := relayNewsOf(b); n != nil {
				for i := len(out) - 1; i >= 0; i-- {
					if out[i].K != "partner" {
						continue
					}
					if out[i].News == nil {
						out[i].News = n
					}
					break
				}
			}
		case *protocol.Report:
			// The latest is the outcome, said above the transcript; D349: a progress
			// report is no outcome (a watcher's "nothing new"), so it stays.
			if ev.Seq == last && b.State != "progress" {
				continue
			}
			text, full := clipWords(b.Summary)
			out = append(out, Block{K: "report", Seq: ev.Seq, State: b.State, Text: text, Full: full, Media: b.Media})
		case *protocol.TaskEvent:
			if len(b.Thinking) > 0 {
				th, _ := clipText(strings.Join(b.Thinking, "\n"), textMax)
				addRow(ev.Seq, StepRow{Seq: ev.Seq, Thought: redact.Text(th), N: 1, Outcome: "ok", Ms: took})
				continue
			}
			if b.Tool != nil {
				// D268: the agent's plan, one per task, its latest items where it first wrote it.
				if items := planOf(b.Tool.Name, b.Tool.Input); len(items) > 0 {
					if plan >= 0 {
						out[plan].Items = items
					} else {
						plan = len(out)
						out = append(out, Block{K: "plan", Seq: ev.Seq, Items: items})
					}
					continue
				}
				st := stepOf(harness, b.Tool)
				if st.Hidden {
					continue
				}
				if st.Kind == "browsed" || st.Kind == "computer" {
					if st.App == "" {
						st.App = app
					} else {
						app = st.App
					}
				}
				st.Target, st.Says = redact.Text(st.Target), redact.Text(st.Says)
				outcome := "ok"
				if b.Tool.OK != nil && !*b.Tool.OK {
					outcome = "error"
					if st.Probe {
						outcome = "missing"
					}
				}
				if s := stretch(); s != nil && outcome == "ok" {
					if p := &s.Rows[len(s.Rows)-1]; p.Step != nil && p.Outcome == "ok" && *p.Step == st {
						p.N++
						continue
					}
				}
				full, outFull := clipText(strings.TrimRight(terminalText(b.Tool.Output), " \t\r\n"), outputMax)
				row := StepRow{Seq: ev.Seq, Step: &st, N: 1, Outcome: outcome}
				if !trivialOutput(full) {
					row.Output = redact.Text(clipLines(full, 40))
					if row.Output != "" {
						row.OutputFull = outFull
					}
				}
				if outcome == "error" {
					h, code := failOf(full)
					row.Hint, row.Code = redact.Text(h), code
				}
				if st.Kind == "delegated" {
					row.Ms = took
				}
				if st.Kind == "edited" && st.Act != "mkdir" {
					if d := editDiff(b.Tool.Input); d != nil {
						for _, l := range d.Lines {
							row.Diff = append(row.Diff, redact.Text(l))
						}
						row.DiffMore, row.Added, row.Removed = d.More, d.Added, d.Removed
					}
				}
				switch st.Kind {
				case "ran", "searched", "read", "browsed":
					cmd, _ := clipText(shellCommand(b.Tool.Input), outputMax)
					row.Command = redact.Text(cmd)
				}
				if st.Kind == "read" || st.Kind == "edited" {
					row.Path = redact.Text(stepPath(b.Tool))
				}
				addRow(ev.Seq, row)
				continue
			}
			text := strings.TrimSpace(b.Text)
			switch {
			case b.Role == "system":
				// D266: the harness's own background work, started and ended, as a step of the stretch.
				if st, failed, quiet, ok := backgroundStep(b.Raw); ok {
					if quiet {
						continue // D521: the tray says it
					}
					st.Target = redact.Text(st.Target)
					outcome := "ok"
					if failed {
						outcome = "error"
					}
					addRow(ev.Seq, StepRow{Seq: ev.Seq, Step: &st, N: 1, Outcome: outcome})
					continue
				}
				// D288: the first reading after a compaction is its size after.
				var cx struct {
					Kind          string  `json:"kind"`
					After         bool    `json:"after"`
					ContextTokens float64 `json:"contextTokens"`
				}
				if json.Unmarshal(b.Raw, &cx) == nil && cx.Kind == "context" {
					if cx.After && cx.ContextTokens > 0 {
						for i := len(out) - 1; i >= 0; i-- {
							if out[i].K == "note" && out[i].Say == "compacted" {
								if out[i].To == 0 {
									out[i].To = int(math.Round(cx.ContextTokens))
								}
								break
							}
						}
					}
					continue
				}
				if n, ok := noteOf(text, b.Raw); ok {
					c, _ := clipText(text, outputMax)
					n.K, n.Seq, n.Text = "note", ev.Seq, redact.Text(c)
					out = append(out, n)
				}
			case text == "" && len(b.Media) == 0:
			case b.Role == "user":
				if p, ok := promptOf(ev, briefed); ok {
					out = append(out, p)
				}
			case b.Role == "assistant":
				t, full := clipWords(text)
				out = append(out, Block{K: "voice", Seq: ev.Seq, Text: t, Full: full})
			}
		}
	}
	for i := range out {
		if out[i].K == "steps" {
			out[i].Lines = linesOf(out[i].Rows)
		}
	}
	// D320: a part with more after it: its retry is no longer the latest thing.
	if n := len(out); ctx.More && n > 0 && isRetry(&out[n-1]) {
		out = out[:n-1]
	}
	// A retry says itself only as the latest thing; the stretch before it is still the live one.
	tail := len(out) - 1
	if tail >= 0 && isRetry(&out[tail]) {
		tail--
	}
	if working && tail >= 0 && out[tail].K == "steps" {
		out[tail].Live = true
	}
	return collapseStarts(out), app
}

// collapseStarts (D471 round 2): a start that failed the same way again (the
// same reason on the same computer, only notes between: Ducter's own retries,
// D473) is one line with how many tries; the web's protocol does the same.
func collapseStarts(out []Block) []Block {
	key := func(b *Block) (string, bool) {
		if b.K != "note" || b.Say != "error_start" {
			return "", false
		}
		if b.Cant == nil {
			return "?", true
		}
		return b.Cant.Why + "|" + b.Cant.Computer + "|" + b.Cant.What, true
	}
	for i := len(out) - 1; i > 0; i-- {
		k, ok := key(&out[i])
		if !ok {
			continue
		}
		for j := i - 1; j >= 0; j-- {
			if out[j].K != "note" {
				break
			}
			if out[j].Say != "error_start" {
				continue
			}
			if kj, _ := key(&out[j]); kj != k {
				break
			}
			out[i].Tries = max(out[i].Tries, 1) + max(out[j].Tries, 1)
			out = append(out[:j], out[j+1:]...)
			i--
		}
	}
	return out
}

// latestVoice is the agent's latest words, first line, since its last report.
func latestVoice(blocks []Block) string {
	for i := len(blocks) - 1; i >= 0; i-- {
		switch blocks[i].K {
		case "report":
			return ""
		case "voice":
			return strings.SplitN(blocks[i].Text, "\n", 2)[0]
		}
	}
	return ""
}

// cantOfRaw reads a failed start's cant from its event's raw (D472).
func cantOfRaw(v any) *protocol.CantStart {
	m, ok := v.(map[string]any)
	if !ok {
		return nil
	}
	b, err := json.Marshal(m)
	if err != nil {
		return nil
	}
	var k protocol.CantStart
	if json.Unmarshal(b, &k) != nil || k.Why == "" {
		return nil
	}
	return &k
}

// mendHows are the repairs a D473 mend line names (note.mend_<how>).
var mendHows = map[string]bool{"reopen": true, "clone_here": true, "start_at": true, "clear_lock": true, "rethink": true, "stall": true}
