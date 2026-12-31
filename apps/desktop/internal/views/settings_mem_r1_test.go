package views

import (
	"testing"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// settings-mem-r1: the sign-up line waits only while Nowledge Mem isn't on the home yet; a person
// whose Mem is closed or too old already has an account and is never sent to sign up.
func TestMemR1SignUpOnlyBeforeMem(t *testing.T) {
	o := memSetupOpts{Home: "hel", Partner: "Ducter"}
	fresh := memSetupOf(nil, &protocol.BridgeView{State: "install_mem", Home: "hel", CanRun: true}, o)
	if s := fresh.Steps[1]; s.ID != "signin" || s.Line == nil || s.Line.Key != "mem.step.account" || !s.Account {
		t.Fatalf("fresh: the sign-in step should carry the account line: %+v", s)
	}
	on := &protocol.MemView{State: "connected"}
	for _, st := range []string{"mem_closed", "update_mem"} {
		v := memSetupOf(on, &protocol.BridgeView{State: st, Home: "hel", CanRun: true, CanOpen: true, Version: "0.10.100"}, o)
		if s := v.Steps[1]; s.ID != "signin" || s.Look != "later" || s.Line != nil || s.Account {
			t.Errorf("%s: a later sign-in claims nothing and offers no sign-up: %+v", st, s)
		}
	}
}

// settings-mem-r1: a question Mem hasn't confirmed is a wait (as the web), and one that didn't go says
// so in its line only.
func TestMemR1QuestionStates(t *testing.T) {
	app, _ := iaApp(t, i18n.ZH)
	wait, _ := app.exLine(exItem{Way: "asked", Outcome: exOutcome{Kind: "notsent", State: "unknown"}})
	if wait != app.L.T("peers.ex.asked.waiting") {
		t.Errorf("unknown send reads %q", wait)
	}
	gone, _ := app.exLine(exItem{Way: "asked", Outcome: exOutcome{Kind: "notsent", State: "failed"}})
	if gone != app.L.T("peers.ex.asked.notsent") {
		t.Errorf("failed send reads %q", gone)
	}
	open, _ := app.exLine(exItem{Way: "asked", Outcome: exOutcome{Kind: "notsent", State: "unconfirmed"}})
	if open != app.L.T("peers.out.unconfirmed") { // D1265: never "didn't go"
		t.Errorf("unconfirmed send reads %q", open)
	}
}

// settings-mem-r1: the memory switch keeps its name when off.
func TestMemR1SwitchKeepsItsName(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		L := i18n.New(lang)
		if got := L.T("mem.hero.off"); got != "mem.hero.off" {
			t.Errorf("%s: mem.hero.off is still a word: %q", lang, got)
		}
		if got := L.T("mem.off.line"); got == "mem.off.line" {
			t.Errorf("%s: no off line", lang)
		}
	}
}
