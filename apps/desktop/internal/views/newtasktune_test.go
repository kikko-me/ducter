package views

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D202: the author's setup. The home is the server hel (Codex only); this
// Mac is its worker ("Macbook Pro M3") with Claude Code. A folder on hel
// still offers Claude Code, on the Mac; picking it switches to the repo's
// copy there, or opens the folder list on the Mac's places. Under the
// chosen agent, its Model and Effort rows; the frame carries them only
// when they differ from the defaults, and they are remembered per agent.

var (
	tuneHelRepo = protocol.PlaceChoice{Place: protocol.Place{Kind: "repo", Device: "local", RepoPath: "/root/ducter"}, Name: "ducter", DefaultBranch: "main", Branches: []string{"main", "next"}, Remote: "github.com/wey-gu/ducter", Computer: "hel"}
	// The same repo with no address to clone it from (D1142): another computer needs a folder of its own.
	tuneHelBare  = protocol.PlaceChoice{Place: protocol.Place{Kind: "repo", Device: "local", RepoPath: "/root/ducter"}, Name: "ducter", DefaultBranch: "main", Branches: []string{"main", "next"}, Computer: "hel"}
	tuneMacRepo  = protocol.PlaceChoice{Place: protocol.Place{Kind: "repo", Device: "dev_mac", RepoPath: "/Users/weyl/dev/ducter"}, Name: "ducter", DefaultBranch: "main", Branches: []string{"main", "next"}, Remote: "github.com/wey-gu/ducter", Added: true, Computer: "Macbook Pro M3"}
	tuneMacNotes = protocol.PlaceChoice{Place: protocol.Place{Kind: "folder", Device: "dev_mac", Path: "/Users/weyl/notes"}, Name: "notes", Added: true, Computer: "Macbook Pro M3"}
	tuneNone     = protocol.PlaceChoice{Place: protocol.Place{Kind: "none"}}
	allEfforts   = []string{"low", "medium", "high", "xhigh", "max"}
)

func tuneCandsAtHel() []protocol.Candidate {
	return []protocol.Candidate{
		{Harness: "codex", Reason: protocol.CandidateReason{Kind: "fit"}, Device: "local", DeviceName: "hel"},
		{Harness: "claude-code", Model: "opus", Reason: protocol.CandidateReason{Kind: "fit"}, Blocked: "elsewhere", Device: "dev_mac", DeviceName: "Macbook Pro M3"},
		{Harness: "codex", Reason: protocol.CandidateReason{Kind: "fit"}, Blocked: "elsewhere", Device: "dev_mac", DeviceName: "Macbook Pro M3"},
		{Harness: "claude-code", Model: "opus", Reason: protocol.CandidateReason{Kind: "fit"}, Blocked: "not_installed", Device: "local", DeviceName: "hel"},
	}
}

func tuneCandsAtMac() []protocol.Candidate {
	return []protocol.Candidate{
		{Harness: "claude-code", Model: "opus", Reason: protocol.CandidateReason{Kind: "fit"}, Device: "dev_mac", DeviceName: "Macbook Pro M3"},
		{Harness: "claude-code", Model: "sonnet", Reason: protocol.CandidateReason{Kind: "fast"}, Device: "dev_mac", DeviceName: "Macbook Pro M3"},
		{Harness: "codex", Reason: protocol.CandidateReason{Kind: "fit"}, Device: "dev_mac", DeviceName: "Macbook Pro M3"},
	}
}

// tuneCodexModels is Codex 0.169's own list as the card receives it: six plus models, their
// real-length names, a long one, and the person's own default (gpt-6.1-terra) marked. Both the
// drawn tests and the shots use it, so the Mac and the web show the same count and names.
func tuneCodexModels() []protocol.ModelChoice {
	ultra := append(append([]string{}, allEfforts...), "ultra")
	return []protocol.ModelChoice{
		{ID: "gpt-6.2-sol", Label: "GPT-6.2-Sol", Efforts: ultra, DefaultEffort: "low"},
		{ID: "gpt-6.2-astra", Label: "GPT-6.2-Astra", Efforts: ultra, DefaultEffort: "low"},
		{ID: "gpt-6.1-terra", Label: "GPT-6.1 Terra", Suggested: true, Default: true, Efforts: ultra, DefaultEffort: "low"},
		{ID: "gpt-6.1-sol", Label: "GPT-6.1-Sol", Efforts: ultra, DefaultEffort: "low"},
		{ID: "gpt-6-astra", Label: "GPT-6-Astra", Efforts: ultra, DefaultEffort: "medium"},
		{ID: "gpt-6-sol", Label: "GPT-6-Sol", Efforts: ultra, DefaultEffort: "medium"},
		{ID: "gpt-6-luna", Label: "GPT-6-Luna", Efforts: allEfforts, DefaultEffort: "medium"},
		{ID: "gpt-5.6-sol", Label: "GPT-5.6-Sol", Efforts: ultra, DefaultEffort: "low"},
		{ID: "gpt-6.2-sol-preview-long", Label: "GPT-6.2-Sol-Preview-Long", Efforts: ultra, DefaultEffort: "low"},
	}
}

func tuneModels() []protocol.AgentModels {
	return []protocol.AgentModels{
		{Harness: "claude-code", Device: "dev_mac", From: "live", Models: []protocol.ModelChoice{
			{ID: "opus", Label: "Opus 5.5", Suggested: true, Efforts: allEfforts},
			{ID: "sonnet", Label: "Sonnet 5.5", Efforts: allEfforts},
			{ID: "haiku", Label: "Haiku 5.5", Efforts: allEfforts},
		}},
		{Harness: "codex", Device: "local", From: "live", Models: tuneCodexModels()},
	}
}

func tuneApp(t *testing.T, lang i18n.Lang, places []protocol.PlaceChoice, cands []protocol.Candidate) (*App, *[]any) {
	t.Helper()
	app, sent, _ := tuneAppUI(t, lang, places, cands)
	return app, sent
}

func tuneAppUI(t *testing.T, lang i18n.Lang, places []protocol.PlaceChoice, cands []protocol.Candidate) (*App, *[]any, *ui.Tester) {
	t.Helper()
	app, sent, tt := newTaskApp(t, lang)
	app.Local = hints.Open(t.TempDir())
	app.Receive(protocol.ServerFrame{T: "devices", Devices: []protocol.DeviceView{
		{ID: "local", Name: "hel", Kind: "server", Home: true, State: protocol.DeviceAwake},
		{ID: "dev_mac", Name: "Macbook Pro M3", Kind: "laptop", State: protocol.DeviceAwake, Platform: "darwin-arm64"},
	}})
	app.OpenNewTask(nil)
	app.Receive(protocol.ServerFrame{T: "task_new_options", Places: places, Candidates: cands, Models: tuneModels()})
	pickedPlace(app)
	tt.Frame()
	return app, sent, tt
}

// The card drawn: the model step stands right under Who, one obvious step (D698 #289).
// Closed, each is its pill; open, its list in place: the agent's own models (Ducter's suggestion
// tagged 推荐, the agent's own default 默认) and the picked one 你选的; the levels of the model
// that takes effort; and one quiet line when the list couldn't be read (the tier table stands in,
// no effort) or when the pick is remembered for next time.
func TestNewTaskTuneDrawn(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, _, tt := tuneAppUI(t, lang, []protocol.PlaceChoice{tuneHelRepo, tuneMacRepo, tuneNone}, tuneCandsAtHel())
		L := app.L
		app.nt.words = map[i18n.Lang]string{i18n.ZH: "把登录页的闪退修掉", i18n.EN: "Fix the login page crash"}[lang]
		cd, _ := app.chosenCandidate(app.S.NewTaskOptions.Candidates)
		// Closed: the step's two pills under the pill row, the agent's own model and its default effort.
		for _, s := range []string{L.T("newtask.model"), "GPT-6.1 Terra", L.T("newtask.effort"), L.T("effort.low"), L.T("newtask.suggested")} {
			if !hasText(tt, s) {
				t.Errorf("%s: no %q in the step: %q", lang, s, tt.Texts())
			}
		}
		// D698 (#289): the step's first pill starts on the same left edge as the place pill.
		place, okP := tt.Find(spoken(L, L.T("newtask.where"), "ducter"))
		model, okM := tt.Find(spoken(L, L.T("newtask.model"), "GPT-6.1 Terra"))
		if !okP || !okM || place.X != model.X {
			t.Errorf("%s: the step is not on the pills' left edge: place %+v, model %+v", lang, place, model)
		}
		newTaskShot(t, tt, "tune-step-closed-"+string(lang))
		// Open: the model list in place, the suggestion and the agent's own default tagged.
		click(t, tt, spoken(L, L.T("newtask.model"), "GPT-6.1 Terra"))
		for _, s := range []string{"GPT-6.1 Terra", "GPT-6-Luna", L.T("newtask.suggested")} {
			if !hasText(tt, s) {
				t.Errorf("%s: no %q in the model list: %q", lang, s, tt.Texts())
			}
		}
		newTaskShot(t, tt, "tune-step-open-"+string(lang))
		// Picked: the pill says whose pick it is, and the pick is remembered for next time.
		click(t, tt, "GPT-6-Luna")
		if tu := app.ntTune(cd); tu.model == nil || tu.model.ID != "gpt-6-luna" || tu.effort != "medium" {
			t.Fatalf("%s: Luna and its own default effort: %+v", lang, tu)
		}
		for _, s := range []string{"GPT-6-Luna", L.T("newtask.model.picked"), L.T("newtask.tune.kept")} {
			if !hasText(tt, s) {
				t.Errorf("%s: no %q after picking: %q", lang, s, tt.Texts())
			}
		}
		newTaskShot(t, tt, "tune-step-picked-"+string(lang))
		// The effort row: the model's own levels, the default tagged.
		click(t, tt, spoken(L, L.T("newtask.effort"), L.T("effort.medium")))
		for _, s := range []string{L.T("effort.low"), L.T("effort.high"), L.T("effort.max")} {
			if !hasText(tt, s) {
				t.Errorf("%s: no %q in the effort list: %q", lang, s, tt.Texts())
			}
		}
		click(t, tt, L.T("effort.high"))
		if got := app.whoLabel(*cd); got != spoken(L, "Codex", "GPT-6-Luna", L.T("effort.high")) {
			t.Errorf("%s: picked by clicking: %q", lang, got)
		}
		newTaskShot(t, tt, "tune-effort-picked-"+string(lang))
	}
}

// The list couldn't be read: Ducter's tier table stands in, and one quiet line says so (#289).
func TestNewTaskTuneUnread(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, _, tt := tuneAppUI(t, lang, []protocol.PlaceChoice{tuneHelRepo, tuneNone}, tuneCandsAtHel()[:1])
		L := app.L
		app.Receive(protocol.ServerFrame{T: "task_new_options", Places: []protocol.PlaceChoice{tuneHelRepo, tuneNone}, Candidates: tuneCandsAtHel()[:1], Models: []protocol.AgentModels{
			{Harness: "codex", Device: "local", From: "tiers", Models: []protocol.ModelChoice{
				{ID: "gpt-6.2-sol", Label: "GPT-6.2-Sol", Suggested: true},
				{ID: "gpt-6.2-astra", Label: "GPT-6.2-Astra"},
			}},
		}})
		tt.Frame()
		cd, _ := app.chosenCandidate(app.S.NewTaskOptions.Candidates)
		if tu := app.ntTune(cd); tu.live {
			t.Fatalf("%s: the tier table isn't a live list", lang)
		}
		if !hasText(tt, L.T("newtask.model.unread")) {
			t.Errorf("%s: no line for a list that couldn't be read: %q", lang, tt.Texts())
		}
		if hasText(tt, L.T("newtask.effort")) {
			t.Errorf("%s: no effort row without a live list: %q", lang, tt.Texts())
		}
		newTaskShot(t, tt, "tune-step-unread-"+string(lang))
	}
}

func TestNewTaskAgentOnAnotherComputer(t *testing.T) {
	app, sent := tuneApp(t, i18n.ZH, []protocol.PlaceChoice{tuneHelRepo, tuneMacRepo, tuneNone}, tuneCandsAtHel())
	rows, elsewhere := app.ntCands(app.S.NewTaskOptions.Candidates)
	if len(rows) != 2 || rows[0].Harness != "codex" || rows[1].Harness != "claude-code" || rows[1].Device != "dev_mac" || !elsewhere["dev_mac|claude-code"] {
		t.Fatalf("hel's folder: Codex on hel, then Claude Code on the Mac: %+v %v", rows, elsewhere)
	}
	if got := app.L.T("newtask.agent.elsewhere", rows[1].DeviceName); got != "在 Macbook Pro M3 上" {
		t.Errorf("the tag: %q", got)
	}
	if cd, picked := app.chosenCandidate(app.S.NewTaskOptions.Candidates); cd == nil || cd.Harness != "codex" || picked {
		t.Fatalf("Codex stays the suggestion: %+v %v", cd, picked)
	}
	if line := app.awayLine(rows[1], tuneHelRepo); line != "会换到 Macbook Pro M3 上的 ducter" {
		t.Errorf("its helper line: %q", line)
	}
	// Picking it: the Mac's copy of the same repo (same origin), the same branch.
	app.nt.branch = "next"
	top := topCandidate(rows)
	app.pickAgent(rows[1], top, true)
	if got := app.chosenPlace(app.newTaskPlaces()).Place; got.Device != "dev_mac" || got.RepoPath != "/Users/weyl/dev/ducter" {
		t.Fatalf("switched to the Mac's copy: %+v", got)
	}
	if app.nt.branch != "next" || app.nt.pick != "dev_mac|claude-code" {
		t.Errorf("branch %q, pick %q", app.nt.branch, app.nt.pick)
	}
	if o, ok := lastFrame[protocol.TaskNewOptions](sent); !ok || o.Place == nil || o.Place.Device != "dev_mac" {
		t.Errorf("asked who could at the Mac's copy: %+v", o)
	}
	app.Receive(protocol.ServerFrame{T: "task_new_options", Places: []protocol.PlaceChoice{tuneHelRepo, tuneMacRepo, tuneNone}, Candidates: tuneCandsAtMac(), Models: tuneModels()})
	cd, _ := app.chosenCandidate(app.S.NewTaskOptions.Candidates)
	if cd == nil || cd.Harness != "claude-code" || cd.Device != "dev_mac" {
		t.Fatalf("Claude Code on the Mac is who: %+v", cd)
	}
	app.nt.words = "修一下登录页"
	if !app.StartNewTask() {
		t.Fatal("didn't start")
	}
	f, _ := lastFrame[protocol.TaskNew](sent)
	if f.Place == nil || f.Place.Device != "dev_mac" || f.Place.BaseBranch != "next" || f.Model != "" || f.Effort != "" {
		t.Errorf("task_new: %+v", f)
	}
}

func TestNewTaskAgentNeedsAFolderThere(t *testing.T) {
	app, sent := tuneApp(t, i18n.EN, []protocol.PlaceChoice{tuneHelBare, tuneMacNotes, tuneNone}, tuneCandsAtHel())
	rows, _ := app.ntCands(app.S.NewTaskOptions.Candidates)
	if line := app.awayLine(rows[1], tuneHelBare); line != "The folder must be on Macbook Pro M3" {
		t.Errorf("no copy there: %q", line)
	}
	app.pickAgent(rows[1], topCandidate(rows), true)
	if !app.nt.placeOpen || app.nt.placeOnly != "dev_mac" || app.nt.pending != "dev_mac|claude-code" {
		t.Fatalf("the folder list on the Mac's places: %+v", app.nt)
	}
	app.pickPlace(tuneMacNotes)
	if app.nt.pick != "dev_mac|claude-code" || app.nt.placeOnly != "" {
		t.Errorf("a folder there picks it: %+v", app.nt)
	}
	if o, ok := lastFrame[protocol.TaskNewOptions](sent); !ok || o.Place == nil || o.Place.Path != "/Users/weyl/notes" {
		t.Errorf("asked at the Mac's folder: %+v", o)
	}
}

// D1142: a repo goes to any computer. One without a copy (a Mac just added) gets the code first;
// the agent that is on both can be picked there too.
//
//	DUCTER_SHOTS=1 go test ./internal/views -run NewTaskComputerWithoutACopy
func TestNewTaskComputerWithoutACopy(t *testing.T) {
	app, sent, tt := tuneAppUI(t, i18n.ZH, []protocol.PlaceChoice{tuneHelRepo, tuneNone}, tuneCandsAtHel())
	if !hasText(tt, "hel") {
		t.Fatalf("a repo's card says its computer: %q", tt.Texts())
	}
	app.nt.computerOpen = true
	tt.Frame()
	if !hasText(tt, "先把代码拉过去") {
		t.Fatalf("the Mac says its code goes there first: %q", tt.Texts())
	}
	(&harness{t: t, tt: tt, app: app}).shotAs("newtask-computer-zh")
	app.nt.branch = "next"
	app.pickComputer("dev_mac")
	if o, ok := lastFrame[protocol.TaskNewOptions](sent); !ok || o.Place == nil || o.Place.Device != "dev_mac" || o.Place.Clone != "https://github.com/wey-gu/ducter" {
		t.Fatalf("asked who could there: %+v", o)
	}
	app.Receive(protocol.ServerFrame{T: "task_new_options", Places: []protocol.PlaceChoice{tuneHelRepo, tuneNone}, Candidates: tuneCandsAtMac(), Models: tuneModels()})
	tt.Frame()
	(&harness{t: t, tt: tt, app: app}).shotAs("newtask-computer-picked-zh")
	rows, _ := app.ntCands(app.S.NewTaskOptions.Candidates)
	app.pickAgent(rows[1], topCandidate(rows), false) // Codex, which hel has too
	app.nt.words = "修一下登录页"
	if !app.StartNewTask() {
		t.Fatal("didn't start")
	}
	f, _ := lastFrame[protocol.TaskNew](sent)
	if f.Place == nil || f.Place.Device != "dev_mac" || f.Place.Clone == "" || f.Place.BaseBranch != "next" || f.Harness != "codex" {
		t.Fatalf("task_new: %+v %+v", f, f.Place)
	}
	// Back to hel: its own copy, no clone.
	app2, sent2, _ := tuneAppUI(t, i18n.EN, []protocol.PlaceChoice{tuneHelRepo, tuneNone}, tuneCandsAtHel())
	app2.pickComputer("dev_mac")
	app2.pickComputer("local")
	if o, _ := lastFrame[protocol.TaskNewOptions](sent2); o.Place == nil || o.Place.Device != "local" || o.Place.Clone != "" || o.Place.RepoPath != "/root/ducter" {
		t.Errorf("back on hel: %+v", o.Place)
	}
	if no := app2.computerNo(&app2.S.Devices[1], tuneHelBare); no != "The code is only on hel, with no address to clone from" {
		t.Errorf("no address: %q", no)
	}
}

func TestSameRepo(t *testing.T) {
	a := protocol.PlaceChoice{Place: protocol.Place{Kind: "repo", RepoPath: "/root/ducter"}}
	b := protocol.PlaceChoice{Place: protocol.Place{Kind: "repo", RepoPath: "/Users/w/ducter/"}}
	if !sameRepo(a, b) {
		t.Error("no remotes known: the exact folder name matches")
	}
	a.Remote = "github.com/x/ducter"
	if sameRepo(a, b) {
		t.Error("one remote known, the other not: no match")
	}
	b.Remote = "github.com/y/ducter"
	if sameRepo(a, b) {
		t.Error("two remotes that differ: no match")
	}
}

func TestNewTaskModelAndEffort(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, sent := tuneApp(t, lang, []protocol.PlaceChoice{tuneMacRepo, tuneNone}, tuneCandsAtMac())
		cd, _ := app.chosenCandidate(app.S.NewTaskOptions.Candidates)
		tu := app.ntTune(cd)
		if tu.model == nil || tu.model.ID != "opus" || tu.effort != "" {
			t.Fatalf("%s: defaults: %+v", lang, tu)
		}
		app.pickTune(*cd, "model", "sonnet")
		app.pickTune(*cd, "effort", "high")
		want := map[i18n.Lang]string{i18n.ZH: "Claude Code，Sonnet 5.5，高", i18n.EN: "Claude Code, Sonnet 5.5, High"}[lang]
		if got := app.whoLabel(*cd); got != want {
			t.Errorf("%s: the pill: %q", lang, got)
		}
		app.nt.words = "Think hard about the cache."
		app.StartNewTask()
		f, _ := lastFrame[protocol.TaskNew](sent)
		if f.Harness != "claude-code" || f.Model != "sonnet" || f.Effort != "high" {
			t.Errorf("%s: task_new: %+v", lang, f)
		}
		app.S.NewTaskResults = []protocol.ServerFrame{{T: "task_new_result", ClientID: f.ClientID, Reason: "offline"}}
		app.drainNewTask()
		// The next card remembers both for Claude Code.
		app.nt.open = false
		app.OpenNewTask(nil)
		app.Receive(protocol.ServerFrame{T: "task_new_options", Places: []protocol.PlaceChoice{tuneMacRepo, tuneNone}, Candidates: tuneCandsAtMac(), Models: tuneModels()})
		cd, _ = app.chosenCandidate(app.S.NewTaskOptions.Candidates)
		if tu := app.ntTune(cd); tu.model == nil || tu.model.ID != "sonnet" || tu.effort != "high" {
			t.Errorf("%s: remembered: %+v", lang, tu)
		}
		// Back to the model's own default effort.
		app.pickTune(*cd, "effort", "default")
		if tu := app.ntTune(cd); tu.effort != "" {
			t.Errorf("%s: default effort: %q", lang, tu.effort)
		}
	}
	// Codex lists its own default effort: that is the default, and isn't sent.
	app, sent := tuneApp(t, i18n.ZH, []protocol.PlaceChoice{tuneHelRepo, tuneNone}, tuneCandsAtHel()[:1])
	cd, _ := app.chosenCandidate(app.S.NewTaskOptions.Candidates)
	if tu := app.ntTune(cd); tu.model == nil || tu.model.ID != "gpt-6.1-terra" || tu.effort != "low" || app.whoLabel(*cd) != "Codex，GPT-6.1 Terra，低" {
		t.Fatalf("Codex's defaults: %+v %q", tu, app.whoLabel(*cd))
	}
	app.nt.words = "x"
	app.StartNewTask()
	if f, _ := lastFrame[protocol.TaskNew](sent); f.Harness != "" || f.Effort != "" || f.Model != "" {
		t.Errorf("nothing extra for the defaults: %+v", f)
	}
}

func TestEffortWords(t *testing.T) {
	app, _, _ := newTaskApp(t, i18n.ZH)
	zh := []string{}
	for _, e := range []string{"low", "medium", "high", "xhigh", "max", "ultra", "turbo"} {
		zh = append(zh, app.effortWord(e))
	}
	if got := zh; got[0] != "低" || got[1] != "中" || got[2] != "高" || got[3] != "很高" || got[4] != "最高" || got[5] != "极限" || got[6] != "turbo" {
		t.Errorf("zh effort words: %q", got)
	}
}
