package views

// D1260: a pull request with failed checks, and whether a task is at work on it. The Go twin of
// packages/protocol/src/failing-checks.ts, over the same cases (fixtures/checks-said.json).

import (
	"strings"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// failedChecks are the checks that failed on an open pull request the task still carries, by name.
func failedChecks(p *protocol.TaskPR) (out []string) {
	if p == nil || p.State != "open" || p.LetGo != nil || p.Standing == nil || p.Standing.Checks == nil {
		return nil
	}
	for _, name := range p.Standing.Checks.Failed {
		if name != "" {
			out = append(out, name)
		}
	}
	return out
}

// headChecks is what a row leaves to the opened task: every failed check of the PR its head speaks of.
func headChecks(task *store.Task) []string {
	pr, _ := headPRs(task)
	return failedChecks(pr)
}

// checksNext is what happens next about a pull request's failed checks: "on", a task that made it or took
// it over is at work now (one opened to review or test it is looking, not mending; a role only read from
// the titles proves neither); "again" or "look", what the home says goes on by itself; "after", its task waits for another pull request
// (D1277), whose number comes with it; else "none".
func (a *App) checksNext(pr string) (next, after string) {
	next = "none"
	if a.S.OnHand == nil {
		return next, ""
	}
	for i := range a.S.OnHand.Tasks {
		c := &a.S.OnHand.Tasks[i]
		if r := c.Role; r != nil && !r.Read && (r.As == "review" || r.As == "test") {
			continue
		}
		for j := range c.PRs {
			p := &c.PRs[j]
			switch {
			case !strings.EqualFold(p.PR, pr) || p.State != "open" || p.LetGo != nil:
			case cardAtWork(c):
				return "on", ""
			case p.Next == "again", p.Next == "look" && next == "none":
				next = p.Next
			case next == "none" && after == "":
				after = comesAfter(c, pr)
			}
		}
	}
	if next == "none" && after != "" {
		return "after", after
	}
	return next, ""
}

// comesAfter is the other pull request that task waits for by the home's word, as its number.
func comesAfter(c *protocol.TaskCard, pr string) string {
	if c.Truth == nil || c.Truth.State != protocol.TruthWaiting || c.Truth.Wait == nil {
		return ""
	}
	k, ok := strings.CutPrefix(c.Truth.Wait.Key, "pr:")
	if !ok || strings.EqualFold(k, pr) {
		return ""
	}
	return k[strings.LastIndex(k, "#")+1:]
}

// unsaidStop: it stopped and didn't say what for. What is known of its pull request answers that, in the
// row's own sentence.
func (a *App) unsaidStop(task *store.Task) string {
	if s := a.prTrouble(task); s != "" {
		return s
	}
	return a.L.T("onhand.wait.unsaid")
}

// stopSaid is the home's line of why a task stopped (D661), with what is known in the place of "didn't
// say"; "" when it has none.
func (a *App) stopSaid(task *store.Task) string {
	tr := task.Truth()
	if tr == nil || tr.Needs != "stopped" {
		return ""
	}
	if s := a.prTrouble(task); tr.Unsaid && s != "" {
		return s
	}
	return strings.TrimSpace(tr.WaitsFor)
}

// cardAtWork: by the home's own word; one from before the truth says so by its state.
func cardAtWork(c *protocol.TaskCard) bool {
	if c.Truth != nil {
		return c.Truth.State == "working"
	}
	return c.Attention == protocol.Queued || (c.Attention == protocol.Working && c.Residency == "hot")
}
