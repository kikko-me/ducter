package views

import (
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/local"
	"github.com/wey-gu/ducter/apps/desktop/internal/move"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// fakeDoor is /move without a port: the state a test puts, and every verb said to it.
type fakeDoor struct {
	st    move.State
	said  []move.Verb
	reply func(move.Verb)
}

func (d *fakeDoor) State() move.State { return d.st }
func (d *fakeDoor) Do(v move.Verb) {
	d.said = append(d.said, v)
	d.st.Sending = true
	if d.reply != nil {
		d.reply(v)
	}
}
func (d *fakeDoor) Watch(bool) {}
func (d *fakeDoor) Nudge()     {}
func (d *fakeDoor) arrive(r move.Arriving, b *move.Broke) {
	d.st = move.State{Known: true, View: move.View{Arriving: &r, Broke: b}}
}
func (d *fakeDoor) leave(l move.Leaving, b *move.Broke) {
	d.st = move.State{Known: true, View: move.View{Leaving: &l, Broke: b}}
}
func (d *fakeDoor) verbs() string {
	var out []string
	for _, v := range d.said {
		out = append(out, v.Do)
	}
	return strings.Join(out, " ")
}

// moveApp is the app on this Mac's own Ducter, connected, with a door and a clock of the test's.
func moveApp(t *testing.T, lang i18n.Lang) (*harness, *fakeDoor, *time.Time) {
	h := newSetup(t, lang, &fakeBackend{reports: []local.Report{readyReport()}})
	now := time.Date(2026, 12, 28, 15, 0, 0, 0, time.Local)
	h.app.Now = func() time.Time { return now }
	d := &fakeDoor{}
	h.app.Move = MoveHands{Here: d, Address: "http://127.0.0.1:7777"}
	h.app.S.Welcomed = true
	h.app.Status = client.Connected
	d.leave(move.Leaving{At: "idle"}, nil)
	return h, d, &now
}

// says is has, whatever joins a line's words so they break well.
func (h *harness) says(words ...string) {
	h.t.Helper()
	h.tt.Frame()
	all := strings.ReplaceAll(unjoin(strings.Join(h.tt.Texts(), "\n")), "\u00a0", " ")
	for _, w := range words {
		if !strings.Contains(all, w) {
			h.t.Errorf("lacks %q in %q", w, h.tt.Texts())
		}
	}
}

func (h *harness) lacks(words ...string) {
	h.t.Helper()
	h.tt.Frame()
	all := strings.Join(h.tt.Texts(), "\n")
	for _, w := range words {
		if strings.Contains(all, w) {
			h.t.Errorf("shows %q", w)
		}
	}
}

func TestMoveFromSettingsToGone(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	a := h.app
	a.Move.Plan = func() (move.Plan, error) {
		return move.Plan{OK: true, Bytes: 1 << 30, Goes: []move.Item{{ID: "log", What: "Everything said"}, {ID: "autofill", What: "Saved sign-ins"}},
			Redo: []move.Item{{ID: "agent:codex", What: "Codex", Vars: map[string]any{"agent": "Codex"}}}}, nil
	}
	a.OpenSettings()
	a.openTab(TabRun)
	h.says("Move to another computer")
	h.click("Move to another computer")
	h.says("1.0 GB in all.", "sign in again to Codex.", "passwords and cards", "Nothing changes yet.")
	h.click("Continue")
	h.says("Where is the new computer?")
	a.mv.address, a.mv.code = "192.168.1.31:7777/", "abcd-efgh-jkmn"
	h.tt.Frame()
	h.click("Start the move")
	if len(d.said) != 1 || d.said[0].Address != "http://192.168.1.31:7777" || d.said[0].Code != "ABCD-EFGH-JKMN" {
		t.Fatalf("said %+v", d.said)
	}
	h.says("Reaching the new computer…")
	d.leave(move.Leaving{At: "idle"}, &move.Broke{Why: "wrong_code"})
	h.says("That code didn't match.", "Nothing changed here.", "Start the move")

	d.leave(move.Leaving{At: "finishing", Running: []string{"Fix the login page"}}, nil)
	h.says("Moving to the new computer", "1 task is wrapping up.", "Stop, and stay on this Mac")
	h.lacks("Where is the new computer?")
	// What is still going is named, and nobody has to wait for it.
	h.says("Fix the login page", "They stop where they are and carry on there.")
	h.click("Don't wait, move now")
	if got := d.verbs(); got != "go go_now" {
		t.Errorf("said %q", got)
	}
	d.leave(move.Leaving{At: "sending", Sent: 300 << 20, Size: 1 << 30}, nil)
	a.Status = client.Disconnected
	h.says("300 MB of 1.0 GB sent")
	if a.link() != linkUp {
		t.Error("a home that is moving is not lost")
	}
	d.leave(move.Leaving{At: "gone", Code: "ABCD-EFGH-JKMN-PQRS", Since: now.Format(time.RFC3339)}, nil)
	h.says("This window follows.")
	h.lacks("Stop, and stay on this Mac")
	*now = now.Add(moveLetGo)
	h.says("I've let go here.", "ABCD-EFGH-JKMN-PQRS")

	// The new one runs: the window goes along by itself, and nothing flashes between the two.
	home := &fakeDoor{}
	a.Move.Home = home
	followed := false
	a.Move.Follow = func() (string, bool) { followed = true; return "ws://192.168.1.31:7777/ws", true }
	d.leave(move.Leaving{At: "gone", Taken: true, Since: now.Format(time.RFC3339)}, nil)
	h.says("Moving to the new computer")
	if !followed || a.Backend != nil {
		t.Fatal("it stayed behind")
	}
	home.st.QuietSince = *now
	h.says("Moving to the new computer")
	home.arrive(move.Arriving{At: "arrived", Entries: 48210, Whole: true, Redo: []move.Redo{{ID: "codex", Name: "Codex"}, {ID: "github", Name: "GitHub"}}}, nil)
	h.says("I've moved", "48,210 entries", "Sign in to Codex first", "Keep this Mac on for a few days")
	h.click("Back to the conversation")
	if home.verbs() != "close" {
		t.Errorf("said %q", home.verbs())
	}
}

func TestMoveHeldAndStay(t *testing.T) {
	h, d, _ := moveApp(t, i18n.ZH)
	h.app.Status = client.Disconnected
	d.leave(move.Leaving{At: "held"}, &move.Broke{Why: "broke_off", Address: "http://192.168.1.31:7777"})
	h.says("搬到一半断了", "再送一次", "留在这台 Mac 上")
	h.click("留在这台 Mac 上")
	if d.verbs() != "stay" {
		t.Fatalf("said %q", d.verbs())
	}
	d.leave(move.Leaving{At: "idle"}, nil)
	h.says("回到这台 Mac 了")
	h.app.Status = client.Connected
	h.lacks("回到这台 Mac 了", "搬到一半断了")
}

func TestMoveTheOtherIsGone(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	a := h.app
	back := a.Backend
	a.Backend, a.URL = nil, "ws://192.168.1.31:7777/ws"
	home := &fakeDoor{}
	a.Move.Home = home
	a.Move.Return = func() Backend { return back }
	d.leave(move.Leaving{At: "gone", Taken: true, Since: now.Add(-24 * time.Hour).Format(time.RFC3339)}, nil)
	a.Status = client.Disconnected
	a.downAt = now.Add(-time.Minute)
	h.tt.Frame()
	h.click("The new computer is gone. Start here again")
	h.says("Is the new computer gone for good?")
	h.click("Never again. Start here")
	d.leave(move.Leaving{At: "gone", Taken: true}, &move.Broke{Why: "other_runs", Address: "http://192.168.1.31:7777"})
	h.says("The new computer is still running")
	h.click("Leave it there")
	h.lacks("The new computer is still running")
	a.mv.dead, a.mv.leaveRuns = true, false
	d.leave(move.Leaving{At: "idle"}, nil)
	h.says("Back on this Mac")
	if a.Backend == nil || a.mv.dead {
		t.Error("the window is not on this Mac again")
	}
}

func TestMoveBackHere(t *testing.T) {
	h, d, _ := moveApp(t, i18n.EN)
	a := h.app
	back := a.Backend
	a.Backend, a.URL = nil, "ws://192.168.1.31:7777/ws"
	home := &fakeDoor{}
	home.leave(move.Leaving{At: "idle"}, nil)
	a.Move.Home, a.Move.Return = home, func() Backend { return back }
	d.leave(move.Leaving{At: "gone", Taken: true}, nil)
	a.OpenSettings()
	a.openTab(TabRun)
	h.tt.Frame()
	h.click("Move back to this Mac")
	h.says("Your sign-ins on this Mac are still here.")
	h.click("Move back")
	if d.verbs() != "wait" {
		t.Fatalf("said %q here", d.verbs())
	}
	d.arrive(move.Arriving{At: "waiting", Address: "http://192.168.1.31:7777", Code: "ABCD-EFGH-JKMN"}, nil)
	h.tt.Frame()
	if len(home.said) != 1 || home.said[0].Do != "go" || home.said[0].Code != "ABCD-EFGH-JKMN" {
		t.Fatalf("said %+v there", home.said)
	}
	home.leave(move.Leaving{At: "sending", Sent: 1, Size: 2}, nil)
	h.says("Moving back to this Mac")
	d.arrive(move.Arriving{At: "arrived", Entries: 5}, nil)
	h.tt.Frame()
	h.says("I'm here")
	if a.Backend == nil {
		t.Error("the window is not on this Mac")
	}
}

// A new Mac: one page, then the rest of the first hour; or straight to the waiting page.
func TestNewMacChooses(t *testing.T) {
	for _, bring := range []bool{false, true} {
		h, d, _ := moveApp(t, i18n.EN)
		a := h.app
		d.st = move.State{}
		a.S.Welcomed, a.Status = false, client.Disconnected
		a.Pair = func(string, string) error { return nil }
		a.Move.NewHere = func() bool { return true }
		a.StartLocal()
		h.says("Hi, I'm Ducter", "Start fresh", "Bring my Ducter here", "just open a window here")
		if bring {
			h.click("Bring my Ducter here")
			h.says("Enter these on your old computer", "Getting the address and the code ready…")
			d.arrive(move.Arriving{At: "choose", Fresh: true}, nil)
			h.tt.Frame()
			d.arrive(move.Arriving{At: "waiting", Address: "http://192.168.1.31:7777", Code: "ABCD-EFGH-JKMN"}, nil)
			h.says("http://192.168.1.31:7777", "ABCD-EFGH-JKMN")
			if d.verbs() != "wait" {
				t.Errorf("said %q", d.verbs())
			}
			continue
		}
		h.click("Start fresh")
		h.says("What should I be called?")
		h.lacks("Hi, I'm Ducter")
	}
}

func TestMoveArrivingPages(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	a := h.app
	d.arrive(move.Arriving{At: "received", From: "studio-mini"}, nil)
	h.says("It checks out")
	*now = now.Add(moveLetGo + time.Second)
	h.says("The old computer hasn't let go")
	h.click("The old computer is gone")
	h.says("Will Ducter on studio-mini ever run again?")
	h.click("Never again. Start here")
	d.arrive(move.Arriving{At: "received", From: "studio-mini"}, &move.Broke{Why: "other_runs"})
	h.says("Ducter on studio-mini is still running")
	h.click("I've turned it off. Look again")
	h.says("ever run again?")
	if d.verbs() != "other_gone" {
		t.Errorf("said %q", d.verbs())
	}
	d.arrive(move.Arriving{At: "starting"}, nil)
	h.says("Starting here")
	d.arrive(move.Arriving{At: "choose", Copies: []move.Copy{{Name: "studio-mini-1227.ducter", Bytes: 812 << 20}}}, nil)
	a.mv.file = true
	h.says("Start from a backup file", "studio-mini-1227.ducter", "812 MB")
}

// Every state of the door, in both languages, at a narrow and a wide window: it draws, its text fits,
// and no key is shown for its words.
func TestMovePagesFit(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for name, put := range moveScenes {
			h, d, now := moveApp(t, lang)
			put(h.app, d, now)
			for _, w := range []int{1000, 1400} {
				h.tt.SetSize(w, 700)
				h.tt.Frame()
				h.tt.Frame()
				for _, s := range h.tt.Texts() {
					if strings.HasPrefix(s, "mv.") || strings.Contains(s, "%!") {
						t.Errorf("%s %s: %q", lang, name, s)
					}
				}
			}
			if h.app.movePage() == "" && !strings.HasPrefix(name, "set-") {
				t.Errorf("%s: no page", name)
			}
		}
	}
}

// moveScenes are the states the shots and the checks share. Made-up names, private addresses.
var moveScenes = map[string]func(*App, *fakeDoor, *time.Time){
	"finishing": func(a *App, d *fakeDoor, _ *time.Time) {
		d.leave(move.Leaving{At: "finishing", Running: []string{"Fix the login page", "Sort the photos"}}, nil)
	},
	"packing": func(a *App, d *fakeDoor, _ *time.Time) { d.leave(move.Leaving{At: "packing"}, nil) },
	"sending": func(a *App, d *fakeDoor, _ *time.Time) {
		d.leave(move.Leaving{At: "sending", Sent: 412 << 20, Size: 1180 << 20}, nil)
	},
	"old-checking": func(a *App, d *fakeDoor, _ *time.Time) { d.leave(move.Leaving{At: "checking"}, nil) },
	"held": func(a *App, d *fakeDoor, _ *time.Time) {
		a.mv.address = "http://192.168.1.31:7777"
		d.leave(move.Leaving{At: "held"}, &move.Broke{Why: "broke_off"})
	},
	"held-space": func(a *App, d *fakeDoor, _ *time.Time) {
		d.leave(move.Leaving{At: "held"}, &move.Broke{Why: "no_space", Need: 1180 << 20, Free: 640 << 20})
	},
	"held-wrong": func(a *App, d *fakeDoor, _ *time.Time) {
		d.leave(move.Leaving{At: "held"}, &move.Broke{Why: "wrong_code", Address: "http://192.168.1.31:7777"})
	},
	"letting-go": func(a *App, d *fakeDoor, _ *time.Time) { d.leave(move.Leaving{At: "gone"}, nil) },
	"untaken": func(a *App, d *fakeDoor, now *time.Time) {
		d.leave(move.Leaving{At: "gone", Code: "ABCD-EFGH-JKMN-PQRS", Since: now.Add(-time.Minute).Format(time.RFC3339)}, nil)
	},
	"link": func(a *App, d *fakeDoor, now *time.Time) {
		a.Pair = func(string, string) error { return nil }
		d.leave(move.Leaving{At: "gone", Taken: true, Since: now.Add(-time.Minute).Format(time.RFC3339)}, nil)
	},
	"dead": func(a *App, d *fakeDoor, now *time.Time) {
		a.mv.dead = true
		d.leave(move.Leaving{At: "gone", Since: now.Add(-26 * time.Hour).Format(time.RFC3339)}, nil)
	},
	"runs": func(a *App, d *fakeDoor, now *time.Time) {
		a.mv.dead = true
		d.leave(move.Leaving{At: "gone", Taken: true}, &move.Broke{Why: "other_runs", Address: "http://192.168.1.31:7777"})
	},
	"gone": func(a *App, d *fakeDoor, now *time.Time) {
		moveScene(a, d, now)
	},
	"choose": func(a *App, d *fakeDoor, _ *time.Time) {
		a.Pair = func(string, string) error { return nil }
		a.setup.phase = setupChoose
	},
	"waiting": func(a *App, d *fakeDoor, _ *time.Time) {
		d.arrive(move.Arriving{At: "waiting", Address: "http://192.168.1.31:7777", Code: "ABCD-EFGH-JKMN"}, nil)
	},
	"waiting-wrong": func(a *App, d *fakeDoor, _ *time.Time) {
		d.arrive(move.Arriving{At: "waiting", Address: "http://192.168.1.31:7777", Code: "ABCD-EFGH-JKMN"}, &move.Broke{Why: "wrong_code"})
	},
	"connected": func(a *App, d *fakeDoor, _ *time.Time) { d.arrive(move.Arriving{At: "connected"}, nil) },
	"receiving": func(a *App, d *fakeDoor, _ *time.Time) {
		d.arrive(move.Arriving{At: "receiving", Got: 412 << 20, Size: 1180 << 20}, nil)
	},
	"receiving-still": func(a *App, d *fakeDoor, now *time.Time) {
		d.arrive(move.Arriving{At: "receiving", Copy: true, Got: 412 << 20, Size: 1180 << 20}, nil)
		a.mv.stood = stillness{"in", 412 << 20, now.Add(-time.Minute)}
	},
	"checking": func(a *App, d *fakeDoor, _ *time.Time) { d.arrive(move.Arriving{At: "checking"}, nil) },
	"received": func(a *App, d *fakeDoor, _ *time.Time) {
		d.arrive(move.Arriving{At: "received", From: "studio-mini", Whole: true}, nil)
	},
	"stuck": func(a *App, d *fakeDoor, now *time.Time) {
		d.arrive(move.Arriving{At: "received", From: "studio-mini", Whole: true}, &move.Broke{Why: "wrong_code"})
	},
	"yes-copy": func(a *App, d *fakeDoor, now *time.Time) {
		d.arrive(move.Arriving{At: "received", From: "studio-mini", Copy: true, AsOf: now.Add(-26 * time.Hour).Format(time.RFC3339)}, nil)
	},
	"choose-copy": func(a *App, d *fakeDoor, _ *time.Time) {
		a.setup.phase = setupChoose
	},
	"finishing-many": func(a *App, d *fakeDoor, _ *time.Time) {
		d.leave(move.Leaving{At: "finishing", Running: []string{"Fix the login page", "Sort the photos from the Kyoto trip into days, and leave the blurry ones out", "Book the dentist", "Tidy the notes", "Water plan", "Read the lease"}}, nil)
	},
	"gone-withapp": func(a *App, d *fakeDoor, now *time.Time) {
		moveScene(a, d, now)
		a.Move.WithApp = true
	},
	"set-bring": func(a *App, d *fakeDoor, _ *time.Time) {
		d.arrive(move.Arriving{At: "choose", Fresh: true}, nil)
		a.OpenSettings()
		a.openTab(TabRun)
	},
	"starting": func(a *App, d *fakeDoor, _ *time.Time) { d.arrive(move.Arriving{At: "starting"}, nil) },
	"arrived": func(a *App, d *fakeDoor, _ *time.Time) {
		d.arrive(move.Arriving{At: "arrived", Entries: 48210, Whole: true, Redo: []move.Redo{{ID: "codex", Name: "Codex"}, {ID: "claude-code", Name: "Claude Code"}, {ID: "github", Name: "GitHub"}, {ID: "mem", Name: "Nowledge Mem"}}}, nil)
	},
	"file": func(a *App, d *fakeDoor, _ *time.Time) {
		a.mv.file = true
		d.arrive(move.Arriving{At: "choose", Copies: []move.Copy{{Name: "studio-mini-1227.ducter", Bytes: 812 << 20}}}, nil)
	},
	"cut": func(a *App, d *fakeDoor, _ *time.Time) {
		d.arrive(move.Arriving{At: "waiting", Address: "http://192.168.1.31:7777", Code: "WXYZ-EFGH-JKMN"}, &move.Broke{Why: "broke_off"})
	},
	"set-run":     func(a *App, d *fakeDoor, _ *time.Time) { a.OpenSettings(); a.openTab(TabRun) },
	"set-letter":  func(a *App, d *fakeDoor, _ *time.Time) { a.OpenSettings(); a.openTab(TabRun); moveTestPlan(a, false) },
	"set-stops":   func(a *App, d *fakeDoor, _ *time.Time) { a.OpenSettings(); a.openTab(TabRun); moveTestPlan(a, true) },
	"set-address": func(a *App, d *fakeDoor, _ *time.Time) { a.OpenSettings(); a.openTab(TabRun); a.mv.sub = "address" },
	"set-wrong": func(a *App, d *fakeDoor, _ *time.Time) {
		a.OpenSettings()
		a.openTab(TabRun)
		a.mv.sub, a.mv.address, a.mv.code = "address", "http://192.168.1.31:7777", "ABCD-EFGH-JKMN"
		d.leave(move.Leaving{At: "idle"}, &move.Broke{Why: "wrong_code"})
	},
	"set-back": func(a *App, d *fakeDoor, _ *time.Time) {
		a.Backend, a.Move.Home = nil, d
		a.OpenSettings()
		a.openTab(TabRun)
		a.mv.sub = "back"
	},
}

func moveTestPlan(a *App, stops bool) {
	p := move.Plan{OK: true, Bytes: 1180 << 20,
		Goes:   []move.Item{{ID: "log", What: "Everything said, and every task's record", Bytes: 900 << 20}, {ID: "settings", What: "Settings"}, {ID: "routines", What: "3 routines"}, {ID: "autofill", What: "Saved sign-ins and cards", Bytes: 4 << 20}},
		Redo:   []move.Item{{ID: "agent:codex", What: "Codex signs in again", Vars: map[string]any{"agent": "Codex"}}, {ID: "agent:claude-code", What: "Claude Code signs in again", Vars: map[string]any{"agent": "Claude Code"}}, {ID: "github", What: "GitHub signs in again"}},
		Follow: []move.Item{{ID: "devices", What: "2 phones"}},
		Work:   []move.Work{{ID: "t1", Title: "Fix the login page", Line: "Carries on there"}},
		Stays:  []move.Item{{ID: "local-work", What: "Your code and working copies"}, {ID: "mac", What: "Chrome and Mac apps"}}}
	if stops {
		a.Receive(protocol.ServerFrame{T: "on_hand", OnHand: &protocol.OnHand{Tasks: []protocol.TaskCard{{TaskID: "t1", Persona: "default", Title: "Fix the login page", Harness: "claude-code",
			Attention: protocol.Working, Residency: protocol.Parked, Terminal: &protocol.TaskTerminal{State: "open"}}}}})
		p.Stops = []move.Item{{ID: "terminal:t1", What: "Fix the login page"}}
	}
	a.Move.Plan = func() (move.Plan, error) { return p, nil }
	a.openMove("letter")
}

// Reopened at any point: a stand-in on the port is waited on by its door; a folder that may not run
// starts its stand-in without the check or the name; a Ducter that stood down for the move is not a
// Ducter that stopped.
func TestMoveReopened(t *testing.T) {
	for name, set := range map[string]func(*App){
		"a stand-in answers":    func(a *App) { a.Move.StandIn = func() bool { return true } },
		"nothing answers there": func(a *App) { a.Move.Away = func() bool { return true } },
	} {
		h, d, _ := moveApp(t, i18n.EN)
		a := h.app
		a.S.Welcomed, a.Status = false, client.Disconnected
		a.Move.NewHere = func() bool { return false }
		set(a)
		d.leave(move.Leaving{At: "held"}, &move.Broke{Why: "broke_off"})
		a.StartLocal()
		h.says("The move broke off", "Stay on this Mac")
		if a.setup.phase == setupName || a.setup.phase == setupBlocked {
			t.Errorf("%s: phase %v", name, a.setup.phase)
		}
	}
	h, d, _ := moveApp(t, i18n.EN)
	d.leave(move.Leaving{At: "packing"}, nil)
	h.app.setup.phase = setupIdle
	h.app.childExited()
	h.says("Moving to the new computer")
	if h.app.setup.phase == setupFailed {
		t.Error("a Ducter that stood down for its move reads as failed")
	}
	h.app.Backend = nil
	h.app.childExited() // it went along: nothing to say, and nothing to fall over
}

// Nothing behind a move's page is reached by a key, and ⌘W only hides the window.
func TestMoveKeys(t *testing.T) {
	h, d, _ := moveApp(t, i18n.EN)
	d.leave(move.Leaving{At: "packing"}, nil)
	h.tt.Frame()
	h.tt.Key(ui.Cmd, ui.KeyK)
	h.says("Moving to the new computer")
	if h.app.Route != RouteConversation || !h.app.CloseWindowAsked() {
		t.Error("a key went behind the page")
	}
	d.leave(move.Leaving{At: "idle"}, nil)
	h.app.OpenSettings()
	h.app.openTab(TabRun)
	h.tt.Frame()
	h.app.openMove("letter")
	h.app.mv.sub = "address"
	for _, want := range []string{"letter", ""} {
		h.tt.Frame()
		h.tt.Key(0, ui.KeyEscape)
		h.tt.Frame()
		if h.app.mv.sub != want {
			t.Errorf("Esc went to %q, not %q", h.app.mv.sub, want)
		}
	}
	if h.app.Route != RouteSettings {
		t.Error("Esc left Settings while a step back was left inside it")
	}
}

// The figure, the title and the card keep their place through a move.
func TestMovePageStandsStill(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	at := func(s string) ui.Rect {
		h.t.Helper()
		h.tt.Advance(time.Second)
		h.tt.Frame()
		r, ok := h.tt.Find(s)
		if !ok {
			t.Fatalf("lacks %q in %q", s, h.tt.Texts())
		}
		return r
	}
	d.leave(move.Leaving{At: "finishing"}, nil)
	title, step := at("Moving to the new computer"), at("Bring work to a stopping point")
	for _, l := range []move.Leaving{{At: "packing"}, {At: "sending", Sent: 1, Size: 2}, {At: "checking"}, {At: "gone", Since: now.Format(time.RFC3339)}} {
		d.leave(l, nil)
		if a, b := at("Moving to the new computer"), at("Bring work to a stopping point"); a != title || b != step {
			t.Errorf("%s: %v %v, was %v %v", l.At, a, b, title, step)
		}
	}
	d.leave(move.Leaving{At: "held"}, &move.Broke{Why: "broke_off"})
	if y := at("The move broke off").Y; y != title.Y {
		t.Errorf("held stands at %v, not %v", y, title.Y)
	}
}

// The check that runs under the first page ends after the person chose to bring theirs: it changes nothing.
func TestBringOutrunsTheCheck(t *testing.T) {
	h, d, _ := moveApp(t, i18n.EN)
	a := h.app
	d.st = move.State{}
	a.S.Welcomed, a.Status = false, client.Disconnected
	a.Move.NewHere = func() bool { return true }
	held := make(liveUpdates, 8)
	a.setup.phase = setupChoose
	a.Win = held
	a.check()
	done := <-held
	a.Win = nil
	a.chooseBring()
	done()
	h.says("Enter these on your old computer")
	if a.setup.phase != setupStarting {
		t.Errorf("phase %v: the check took the page", a.setup.phase)
	}
}

type liveUpdates chan func()

func (u liveUpdates) Update(fn func()) { u <- fn }

// What is on its way here can be stopped until it is all here, and a backup says from when it is.
func TestMoveArrivingStopsAndBackups(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	for _, at := range []string{"connected", "receiving", "checking"} {
		d.arrive(move.Arriving{At: at, Got: 1, Size: 2}, nil)
		h.says("Stop, and choose again")
	}
	// Nothing new for a while is said, until something comes.
	stands := func(got int64, still bool) {
		t.Helper()
		d.arrive(move.Arriving{At: "receiving", Got: got << 20, Size: 20 << 20}, nil)
		h.tt.Frame()
		if hasText(h.tt, "Nothing new for a while") != still {
			t.Errorf("%d MB: says that nothing comes: %v", got, !still)
		}
	}
	stands(3, false)
	*now = now.Add(21 * time.Second)
	stands(3, true)
	stands(4, false)
	d.arrive(move.Arriving{At: "received", From: "studio-mini", Copy: true, AsOf: now.Add(-26 * time.Hour).Format(time.RFC3339)}, nil)
	h.tt.Frame()
	if hasText(h.tt, "Stop, and choose again") {
		t.Error("offers to stop what is all here")
	}
	d.arrive(move.Arriving{At: "arrived", From: "studio-mini", Entries: 4, Copy: true, AsOf: now.Add(-26 * time.Hour).Format(time.RFC3339), Whole: true}, nil)
	h.says("I'm back", "with every file checked")
	d.arrive(move.Arriving{At: "choose"}, nil)
	h.tt.Frame()
	d.arrive(move.Arriving{At: "received", From: "studio-mini"}, nil)
	h.tt.Frame()
	d.arrive(move.Arriving{At: "arrived", From: "studio-mini", Entries: 4}, nil)
	h.says("I'm here")
}

// moveScene is the window on the moved Ducter, just arrived there.
func moveScene(a *App, d *fakeDoor, now *time.Time) {
	home := &fakeDoor{}
	home.arrive(move.Arriving{At: "arrived", Entries: 48210, Whole: true, Redo: []move.Redo{{ID: "codex", Name: "Codex"}, {ID: "claude-code", Name: "Claude Code"}, {ID: "github", Name: "GitHub"}}}, nil)
	a.Backend, a.Move.Home, a.URL = nil, home, "ws://192.168.1.31:7777/ws"
	d.leave(move.Leaving{At: "gone", Taken: true}, nil)
}

// Nothing a page needs is under the fold of a small window.
func TestMoveAboveTheFold(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for scene, key := range map[string]string{"waiting": "mv.new.noapp", "file": "mv.new.copy.move", "arrived": "mv.new.arrived.later", "gone": "mv.gone.talk", "gone-withapp": "mv.gone.talk",
			"yes-copy": "mv.new.yes.move", "choose-copy": "arr.have", "receiving": "mv.new.stop", "finishing-many": "mv.stop", "cut": "mv.new.waiting"} {
			h, d, now := moveApp(t, lang)
			moveScenes[scene](h.app, d, now)
			h.tt.SetSize(1150, 760)
			for range 4 {
				h.tt.Advance(400 * time.Millisecond)
				h.tt.Frame()
			}
			words := h.app.L.T(key)
			if key == "mv.stop" {
				words = h.app.mvT(key, h.app.moveHereName())
			}
			if r, ok := h.tt.Find(words); !ok || r.Y+r.H > 760-12 {
				t.Errorf("%s %s: %q at %v (%v)", lang, scene, key, r, ok)
			}
		}
	}
}

// Move back on the page that says the new one still runs: the window goes along first when it hasn't yet.
func TestMoveBackFromRuns(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	moveScenes["runs"](h.app, d, now)
	h.app.Move.Home = &fakeDoor{}
	h.app.Move.Follow = func() (string, bool) { return "ws://192.168.1.31:7777/ws", true }
	h.tt.Frame()
	h.click("Move back to this Mac")
	h.tt.Frame()
	h.tt.Frame()
	if h.app.Backend != nil || h.app.Route != RouteSettings || h.app.mv.sub != "back" {
		t.Errorf("backend %v, route %v, sub %q", h.app.Backend, h.app.Route, h.app.mv.sub)
	}
}

// From the first word of the old computer to the start here, the figure, the words, the bar and the
// spinner stay where they are.
func TestMoveInKeepsItsPlace(t *testing.T) {
	h, d, now := moveApp(t, i18n.ZH)
	h.tt.SetSize(1150, 760)
	var top, line ui.Rect
	for i, s := range []struct{ scene, title string }{{"connected", "mv.new.connected"}, {"receiving", "mv.new.receiving"}, {"checking", "mv.new.checking"}, {"received", "mv.new.received"}, {"starting", "mv.new.starting"}} {
		moveScenes[s.scene](h.app, d, now)
		for range 4 {
			h.tt.Advance(400 * time.Millisecond)
			h.tt.Frame()
		}
		title, ok := h.tt.Find(h.app.L.T(s.title))
		close, ok2 := h.tt.Find(h.app.L.T("mv.close"))
		if !ok || !ok2 {
			t.Fatalf("%s: title %v, line %v in %q", s.scene, ok, ok2, h.tt.Texts())
		}
		if i == 0 {
			top, line = title, close
		} else if title.Y != top.Y || close != line {
			t.Errorf("%s: title at %v (was %v), line at %v (was %v)", s.scene, title.Y, top.Y, close, line)
		}
	}
}
