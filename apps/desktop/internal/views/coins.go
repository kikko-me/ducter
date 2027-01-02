package views

import (
	"math"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// An AI agent's clay coin (tools/art/coins.py, D183): the agent's own mark
// sculpted as a small clay object (Claude Code's starburst, Codex's knot,
// DeepSeek's whale, pi's blocks, Antigravity's arch, Cursor's hexagon,
// Devin's links, Kimi's K and bubble, OpenCode's frame, Dim's loop, Grok's
// slashed ring, ACP's
// three-humped ribbon); an
// unknown agent gets the generic clay token. The agent's name and model
// are always text beside the coin.

// coinIDs maps a harness to its coin's art.
var coinIDs = map[string]string{
	"claude-code":      "claude_code",
	"codex":            "codex",
	"pi":               "pi",
	"deepseek-harness": "deepseek_harness",
	"antigravity":      "antigravity",
	"cursor":           "cursor",
	"devin":            "devin",
	"kimi":             "kimi",
	"opencode":         "opencode",
	"dim":              "dim",
	"grok":             "grok",
	// The Agent Client Protocol's own mark (D760): the coin for any ACP
	// plugin agent that has no icon of its own.
	"acp": "acp",
}

// coinArt names an agent's coin; off: signed out or not installed (the same
// object in grey clay). A sculpted mark reads at every size the apps draw,
// so there is one image per look, whatever the size.
func coinArt(harness string, off bool) string {
	id, ok := coinIDs[harness]
	if !ok && acpAgentIDs[harness] {
		// D760: an ACP plugin agent with no coin of its own wears ACP's coin.
		id, ok = "acp", true
	}
	switch {
	case !ok:
		return "token_ink"
	case off:
		return "coin_" + id + "_off"
	}
	return "coin_" + id
}

// coinKnown: the agent has its own coin (an unknown one is dimmed the old way).
func coinKnown(harness string) bool {
	_, ok := coinIDs[harness]
	return ok || acpAgentIDs[harness]
}

// coinMotion is how a coin moves (D77: clay may move, status and words
// never). Reduced motion: still.
type coinMotion int

const (
	coinStill   coinMotion = iota
	coinWorking            // a gentle rock on its base, 5 degrees each way, 4.2 s
	coinWaiting            // waiting on you: a 2-point bob, 2.6 s
)

// coinMotionOf is a task's coin motion from its attention.
func coinMotionOf(att protocol.Attention) coinMotion {
	switch att {
	case protocol.Working:
		return coinWorking
	case protocol.NeedsYou:
		return coinWaiting
	}
	return coinStill
}

// drawCoin paints an agent's coin into r, moving by m.
func drawCoin(p *ui.Painter, r ui.Rect, harness string, off bool, m coinMotion, phase float64) {
	bmp := theme.Clay(coinArt(harness, off))
	if off && !coinKnown(harness) {
		// The plain token has no grey clay of its own: faded, never see-through (D374).
		bmp = theme.FadedClayNow(coinArt(harness, off))
	}
	if bmp == nil {
		return
	}
	if off || p.Preferences().ReduceMotion {
		m = coinStill
	}
	now := p.Now()
	switch m {
	case coinWorking:
		// It rocks on its base like a toy someone is busy with.
		deg := float32(5 * math.Sin(2*math.Pi*cycle(now, 4200*time.Millisecond, phase)))
		at := fitIn(bmp, r)
		p.Transform(ui.Rotation(deg), at.X+at.W/2, at.Y+at.H*0.92, func() { p.Image(bmp, r, ui.Contain) })
		idleFrame(p)
	case coinWaiting:
		w := easeWave(cycle(now, 2600*time.Millisecond, phase))
		p.Transform(ui.Translation(0, -2*w), r.X+r.W/2, r.Y+r.H/2, func() { p.Image(bmp, r, ui.Contain) })
		idleFrame(p)
	default:
		p.Image(bmp, r, ui.Contain)
	}
}

// coinBox is an agent's coin as an element, size points square.
func (a *App) coinBox(c *ui.Context, key, harness string, size float32, off bool, m coinMotion) ui.Element {
	phase := phaseOf(key + harness)
	return ui.Box(c.Key("coin-art:"+key)).Size(size, size).Shrink(0).AccessHidden(true).Draw(func(p *ui.Painter, r ui.Rect) {
		drawCoin(p, r, harness, off, m, phase)
	})
}

// acpAgentIDs are the installed ACP plugin agents (the agents frame, store.go), so their tasks and
// rows wear ACP's coin (D760) instead of the plain clay token. Set on the UI goroutine.
var acpAgentIDs = map[string]bool{}

// noteAcpAgents learns ACP plugin agents from an agents frame (D772: each computer's own).
// Learned, never forgotten: an id once an ACP agent's stays one.
func noteAcpAgents(f *protocol.AcpAgentsFrame) {
	if f == nil {
		return
	}
	for _, a := range f.Agents {
		noteAcpAgent(a.ID, a.Name.En)
	}
}

// noteAcpAgent learns one ACP plugin agent: its coin is ACP's, its name its plugin's (D769: never
// its id). The devices frame says every computer's; the agents frame says one computer's.
func noteAcpAgent(id, name string) {
	acpAgentIDs[id] = true
	if name != "" {
		acpAgentNames[id] = name
	}
}

// acpAgentNames are the installed ACP plugin agents' own names, for harnessName.
var acpAgentNames = map[string]string{}
