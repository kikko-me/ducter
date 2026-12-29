package views

// D677 (research/249, the author's user-3): a task's result said once. Each
// report is a result with its objects (the PRs with where each stood when it
// reported, what the branch changed); a report whose facts are the result's
// before it says nothing new, and a turn Ducter opened (a wake, its PR watch,
// a note) that only said the result again, changing nothing, is a
// restatement: the opened task folds those under one quiet line that opens.
// "The same" is decided from structure only, never the words (principle 21).
// The Go port of packages/protocol/src/results.ts; both pass
// fixtures/results.json.

import (
	"encoding/json"
	"reflect"
	"regexp"
	"slices"
	"sort"
	"strings"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// ResultPR is one PR a result names, where it stood when the task reported.
// Phase is empty when Ducter never looked at it.
type ResultPR struct {
	PR     string `json:"pr"`
	Phase  string `json:"phase,omitempty"`
	Passed *int   `json:"passed,omitempty"`
	Total  *int   `json:"total,omitempty"`
}

// ResultFacts is what a report says as objects.
type ResultFacts struct {
	State string     `json:"state"`
	PRs   []ResultPR `json:"prs"`
	Files *int       `json:"files,omitempty"`
	Adds  *int       `json:"adds,omitempty"`
	Dels  *int       `json:"dels,omitempty"`
}

// againRun is a run of turns in a row that only restated the result.
type againRun struct {
	Keys  []int64  `json:"keys"`
	Times []string `json:"times"`
}

type taskResults struct {
	facts map[int64]ResultFacts
	order []int64
	again map[int64]bool
	runs  []againRun
}

var (
	prURLRe   = regexp.MustCompile(`(?i)github\.com/([\w.-]+)/([\w.-]+)/pull/(\d+)`)
	prShortRe = regexp.MustCompile(`^([\w.-]+)/([\w.-]+)(?:#|/pull/)(\d+)$`)
)

// prIdentity is a PR's "owner/repo#123" from a ref (a URL or the short form).
func prIdentity(ref string) string {
	s := strings.TrimSpace(ref)
	if m := prURLRe.FindStringSubmatch(s); m != nil {
		return strings.ToLower(m[1] + "/" + m[2] + "#" + m[3])
	}
	if m := prShortRe.FindStringSubmatch(s); m != nil {
		return strings.ToLower(m[1] + "/" + m[2] + "#" + m[3])
	}
	return ""
}

func resultsOf(events []protocol.LogEvent) taskResults {
	r := taskResults{facts: map[int64]ResultFacts{}, again: map[int64]bool{}}
	seen := map[string]protocol.OwnedSeen{}
	harness := ""
	briefed := false
	var last *ResultFacts
	var lastNamed []string
	now := func(named []string) []ResultPR {
		ids := map[string]bool{}
		for _, n := range named {
			ids[n] = true
		}
		for pr, s := range seen {
			if s.State != "not_ours" && s.LetGo == nil {
				ids[pr] = true
			}
		}
		keys := make([]string, 0, len(ids))
		for k := range ids {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		out := []ResultPR{}
		for _, pr := range keys {
			s, ok := seen[pr]
			if !ok || s.State == "not_ours" {
				out = append(out, ResultPR{PR: pr})
				continue
			}
			state := "open"
			if s.State == "merged" || s.State == "closed" {
				state = s.State
			}
			said := store.SayPR(protocol.TaskPR{State: state, Standing: s.Standing})
			p := ResultPR{PR: pr, Phase: said.Phase}
			if said.Checks != nil {
				passed, total := said.Checks.Passed, said.Checks.Total
				p.Passed, p.Total = &passed, &total
			}
			out = append(out, p)
		}
		return out
	}
	type turnAt struct {
		seq                    int64
		ts                     string
		ducter, loud, reported bool
	}
	var turn *turnAt
	var run *againRun
	// The latest turn, and the turn of the latest report when it is the
	// outcome said above the transcript: only then does the latest turn fold
	// (D544: else it is what the person reads now).
	lastTurn, outcomeTurn := int64(-1), int64(-2)
	closeRun := func() {
		if run != nil && len(run.Keys) > 0 {
			r.runs = append(r.runs, *run)
		}
		run = nil
	}
	end := func() {
		if turn == nil {
			return
		}
		t := turn
		turn = nil
		lastTurn = t.seq
		quiet := t.ducter && !t.loud && last != nil && (t.reported || reflect.DeepEqual(now(lastNamed), last.PRs))
		if !quiet {
			closeRun()
			return
		}
		if run == nil {
			run = &againRun{Keys: []int64{}, Times: []string{}}
		}
		run.Keys = append(run.Keys, t.seq)
		run.Times = append(run.Times, t.ts)
	}
	// The task has a list: what Ducter opens a turn for is the next thing on it, never the same result once more.
	// Also before the list came: the reports it was sorted from name different things.
	listed := slices.ContainsFunc(events, func(e protocol.LogEvent) bool {
		s := protocol.ListSaidOf(string(e.Kind), e.Body)
		return s != nil && s.Say == "list"
	})
	for i := range events {
		ev := &events[i]
		if said := protocol.ListSaidOf(string(ev.Kind), ev.Body); ev.Kind == "pieces" {
			if said != nil && (said.Say == "list" || said.Say == "off") {
				listed = said.Say == "list"
			}
			if listed && turn != nil {
				turn.loud = true
			}
			continue
		}
		body, _ := ev.Typed()
		switch b := body.(type) {
		case *protocol.TaskOpen:
			if harness == "" {
				harness = b.Harness
			}
			if strings.TrimSpace(b.Brief) != "" {
				if !briefed {
					end()
					closeRun()
				}
				briefed = true
			}
			continue
		case *protocol.OwnedNews:
			id := prIdentity(b.PR)
			if id == "" {
				id = b.PR
			}
			seen[id] = b.Seen
			continue
		case *protocol.Report:
			var named []string
			for _, x := range b.Evidence {
				if id := prIdentity(x.Ref); id != "" {
					named = append(named, id)
				}
			}
			f := ResultFacts{State: b.State, PRs: now(named)}
			if br := b.Branch; br != nil {
				f.Files, f.Adds, f.Dels = br.Files, br.Adds, br.Dels
			}
			r.facts[ev.Seq] = f
			r.order = append(r.order, ev.Seq)
			same := last != nil && reflect.DeepEqual(*last, f)
			// The same facts after work in its turn (an edit, a review that
			// found a change) are not a restatement.
			if same && !listed && (turn == nil || !turn.loud) {
				r.again[ev.Seq] = true
			}
			if turn != nil {
				turn.reported = true
				if !same || b.State == "needs_input" || b.State == "blocked" || b.State == "failed" || len(b.Questions) > 0 {
					turn.loud = true
				}
			}
			outcomeTurn = -2
			if b.State != "progress" && turn != nil {
				outcomeTurn = turn.seq
			}
			ff := f
			last, lastNamed = &ff, named
			continue
		case *protocol.TaskEvent:
			if p, ok := promptOf(ev, briefed); ok {
				end()
				turn = &turnAt{seq: ev.Seq, ts: ev.TS, ducter: p.K == "wake" || p.K == "told" || p.K == "partner", loud: listed}
				continue
			}
			// A change made in the turn is work, never a restatement; nor is a
			// review that found a PR changed (D544).
			if turn != nil && b.Tool != nil && stepOf(harness, b.Tool).Kind == "edited" {
				turn.loud = true
			}
			if turn != nil && b.Tool != nil && (b.Tool.Name == "review_report" || strings.HasSuffix(b.Tool.Name, "__review_report")) {
				var in struct {
					PRs []struct {
						Changed bool `json:"changed"`
					} `json:"prs"`
				}
				if json.Unmarshal(b.Tool.Input, &in) == nil {
					for _, x := range in.PRs {
						if x.Changed {
							turn.loud = true
						}
					}
				}
			}
		}
	}
	end()
	if run != nil && len(run.Keys) > 0 && run.Keys[len(run.Keys)-1] == lastTurn && outcomeTurn != lastTurn {
		run.Keys, run.Times = run.Keys[:len(run.Keys)-1], run.Times[:len(run.Times)-1]
	}
	closeRun()
	return r
}

// againMember is one restating turn: its run's id (the first key), whether
// it is the run's first, the run's count and its last time.
type againMember struct {
	id    int64
	first bool
	n     int
	at    string
	waits bool // several in a row that wait under their Stop, one row with the count (D1229)
}

var resultsCache = map[*store.Task]struct {
	n    int
	stop int64
	r    taskResults
	m    map[int64]againMember
}{}

// relayWaits (D1229): it came in under their Stop, so the task hasn't heard it: no line says it was told, or looked again.
func relayWaits(task *store.Task, seq int64) bool {
	h := task.HeldBy()
	return h != nil && h.Stop > 0 && seq > h.Stop
}

// waitRuns are what waits under their Stop, by neighbours: two or more with nothing of the task's between them.
func waitRuns(task *store.Task) (runs [][]*protocol.LogEvent) {
	var g []*protocol.LogEvent
	end := func() {
		if len(g) > 1 {
			runs = append(runs, g)
		}
		g = nil
	}
	for i := range task.Events {
		ev := &task.Events[i]
		if ev.Kind != "task_event" || !relayWaits(task, ev.Seq) {
			continue
		}
		if p, ok := promptOf(ev, true); ok {
			if p.Yours || p.K != "partner" && p.K != "told" && p.K != "wake" {
				end()
				continue
			}
			g = append(g, ev)
			continue
		}
		if b, _ := ev.Typed(); b != nil {
			if te, ok := b.(*protocol.TaskEvent); ok && te.Role == "assistant" {
				end()
			}
		}
	}
	end()
	return runs
}

// againOpen are the runs and reports opened by a click, by task and key.
var againOpen = map[string]bool{}

func resultsFor(task *store.Task) (taskResults, map[int64]againMember) {
	stop := int64(0)
	if h := task.HeldBy(); h != nil {
		stop = h.Stop
	}
	if c, ok := resultsCache[task]; ok && c.n == len(task.Events) && c.stop == stop {
		return c.r, c.m
	}
	r := resultsOf(task.Events)
	m := map[int64]againMember{}
	for _, run := range r.runs {
		// What waits under their Stop opened no turn: nothing was looked at again.
		n := len(run.Keys)
		for n > 0 && relayWaits(task, run.Keys[n-1]) {
			n--
		}
		for i, k := range run.Keys[:n] {
			m[k] = againMember{id: run.Keys[0], first: i == 0, n: n, at: run.Times[n-1]}
		}
	}
	for _, g := range waitRuns(task) {
		for i, ev := range g {
			m[ev.Seq] = againMember{id: g[0].Seq, first: i == 0, n: len(g), at: g[len(g)-1].TS, waits: true}
		}
	}
	resultsCache[task] = struct {
		n    int
		stop int64
		r    taskResults
		m    map[int64]againMember
	}{len(task.Events), stop, r, m}
	return r, m
}
