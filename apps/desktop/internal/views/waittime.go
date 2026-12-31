package views

import (
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1280: the one time a wait may promise: a limit's own reset, or a time somebody set. A look Ducter will take
// is no time at which anything comes, so it is never said as one; how long it has waited is said instead. The
// web's packages/protocol/src/wait-time.ts, over the same cases (fixtures/wait-time.json).

func comesAt(w *protocol.Waiter, key string) time.Time {
	switch {
	case w == nil:
		return time.Time{}
	case w.Limit != nil:
		if !w.Limit.ResetKnown {
			return time.Time{}
		}
	case w.Check != nil || w.Event != nil || w.Kind == "change":
		return time.Time{}
	case w.Wakes == "task" && !w.Round && strings.HasPrefix(key, "pr:"):
		return time.Time{} // it wakes itself to look at that pull request again
	}
	return store.ParseTime(w.At)
}

// comesOf is comesAt with what the wait's task waits for.
func (a *App) comesOf(w *protocol.Waiter) time.Time {
	key := ""
	if w != nil && w.TaskID != "" {
		if x := a.S.Tasks[w.TaskID]; x != nil && x.Card != nil && x.Card.Truth != nil && x.Card.Truth.Wait != nil && !x.Card.Truth.Wait.Besides { // a wait besides that has its own time
			key = x.Card.Truth.Wait.Key
		}
	}
	return comesAt(w, key)
}

// waited is how long it has waited, by the records; 0 when they don't say.
func (a *App) waited(w *protocol.Waiter) time.Duration {
	if w == nil {
		return 0
	}
	from := store.ParseTime(firstNonEmpty(w.WaitedFrom, w.ArmedAt))
	if from.IsZero() {
		return 0
	}
	return max(0, a.Now().Sub(from))
}

// waitsLong: from two days on a wait stands out.
func (a *App) waitsLong(w *protocol.Waiter) bool {
	return w != nil && w.Limit == nil && a.waited(w) >= 48*time.Hour
}

// waitedWords: 「等了 20 分钟」, 「等了 2 天」; "" when the records don't say, or it only just began.
func (a *App) waitedWords(w *protocol.Waiter) string {
	switch m := int(a.waited(w).Minutes()); {
	case m < 1:
		return ""
	case m < 60:
		return a.L.T("row.waited.min", m)
	case m < 48*60:
		return a.L.T("row.waited.hour", m/60)
	default:
		return a.L.T("row.waited.day", m/1440)
	}
}

// besides is what a row under a shared line waits for as well: something wrong with its own pull request that
// nobody is on, its review, or a wait of its own for something else. "" when the line has said it all.
func (a *App) besides(task *store.Task, cause string) string {
	if task.Card == nil {
		return ""
	}
	if p := store.PROf(task.Card.PRs); p != nil && p.State == "open" && p.LetGo == nil && cause != "pr:"+strings.ToLower(p.PR) {
		s := store.SayPR(*p)
		switch s.Phase {
		case store.PRConflict, store.PRChanges:
			return a.prWords(task, s)
		case store.PRFailing:
			if next, _ := a.checksNext(p.PR); next == "none" {
				return a.prWords(task, s)
			}
		case store.PRReview:
			if len(s.By) > 0 {
				return a.L.T("onhand.prs.review.by", a.namesAnd(s.By))
			}
		}
	}
	if tr := task.Card.Truth; tr == nil || tr.Wait == nil || !tr.Wait.Besides {
		return ""
	}
	if w := a.S.WaiterFor(task.ID); w != nil && strings.TrimSpace(w.Reason) != "" {
		return a.waitSaid(w.Reason, w.Round)
	}
	return ""
}

var (
	clauseWord = regexp.MustCompile(`^(?:i|you|we|they|he|she|it|when|if|once|after|before|today|tonight|tomorrow|next|noon|midnight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|is|are|was|were|has|have|had|can|could|will|would|may|does|do|did|got|gets|goes|came|comes|went|says|said|passes|merges|finishes|arrives|succeeds|completes|reaches|becomes|responds|confirms|agrees|decides|approves|lands|ends|begins)$`)
	maybeVerb  = regexp.MustCompile(`[^s'’]s$|^(?:and|or)$`)
	plainWord  = regexp.MustCompile(`^[a-z]+$`)
	article    = regexp.MustCompile(`(?i)^(?:an?|the|your|their|its|our|my|his|her|another)$`)
	ownerWord  = regexp.MustCompile(`(?i)^(?:their|its|our|my|your|his|her)$|['’]s$`)
	shortIs    = regexp.MustCompile(`['’]s$`)
	stateWord  = regexp.MustCompile(`(?:ed|done|ready|green|live|open|up|out|in)$`)
	prWord     = regexp.MustCompile(`#\d+$`)
)

// waitForm is how an English line names what is awaited, by its form alone: a thing ("Waiting for a new commit"), a
// clause or a time (line: "Waiting until CI is green"), or, when the form doesn't show which, a name that reads right
// for both (named: "Waiting: legal review"). The web's waitForm, over the same cases.
func waitForm(reason string) string {
	r := strings.TrimSpace(reason)
	if strings.HasSuffix(r, ".") || strings.HasSuffix(r, "!") {
		r = r[:len(r)-1]
	}
	ws := strings.Fields(r)
	head, inf := ws, false
	if to := slices.Index(ws, "to"); to > 0 && to+1 < len(ws) && plainWord.MatchString(ws[to+1]) {
		head, inf = ws[:to], true
	}
	for _, w := range head {
		if clauseWord.MatchString(strings.ToLower(w)) {
			return "line"
		}
	}
	for i, w := range head {
		// Whose it is, then its last word: a thing ("their answers"). "The PR's merged" is a clause in short.
		owned := i > 0 && i == len(head)-1 && ownerWord.MatchString(head[i-1]) && w != "and" && w != "or"
		if i > 0 && ((maybeVerb.MatchString(w) && !owned) || (shortIs.MatchString(head[i-1]) && stateWord.MatchString(w))) {
			return "named"
		}
	}
	if inf || (len(ws) > 1 && article.MatchString(ws[0])) || (len(ws) == 1 && prWord.MatchString(ws[0])) {
		return "thing"
	}
	return "named"
}

// longWait: it has waited two days or more, and nobody knows until when.
func (a *App) longWait(task *store.Task) bool {
	w := a.S.WaiterFor(task.ID)
	return task.Attention() == protocol.Blocked && a.waitsLong(w) && !a.comesOf(w).After(a.Now())
}
