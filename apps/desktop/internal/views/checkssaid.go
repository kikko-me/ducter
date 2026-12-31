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

// fixing: a task that made that pull request or took it over is at work now. One opened to review or
// test it is looking, not mending; a role only read from the titles proves neither.
func (a *App) fixing(pr string) bool {
	if a.S.OnHand == nil || pr == "" {
		return false
	}
	for i := range a.S.OnHand.Tasks {
		c := &a.S.OnHand.Tasks[i]
		if r := c.Role; !cardAtWork(c) || (r != nil && !r.Read && (r.As == "review" || r.As == "test")) {
			continue
		}
		for j := range c.PRs {
			if p := &c.PRs[j]; strings.EqualFold(p.PR, pr) && p.State == "open" && p.LetGo == nil {
				return true
			}
		}
	}
	return false
}

// cardAtWork: by the home's own word; one from before the truth says so by its state.
func cardAtWork(c *protocol.TaskCard) bool {
	if c.Truth != nil {
		return c.Truth.State == "working"
	}
	return c.Attention == protocol.Queued || (c.Attention == protocol.Working && c.Residency == "hot")
}
