package views

import (
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D469: Settings opens on 概览 / Overview, the partner's brief on its world: a lead true to what
// needs the person, each need with the way to its fix, the labelled lines, and the computers in
// their clay. Every pane's head is the partner saying that pane's state.

func homeApp(t *testing.T, lang i18n.Lang, trouble bool) (*App, *ui.Tester) {
	t.Helper()
	app, _ := memApp(t, lang, "on")
	app.Status = client.Connected
	harn := []protocol.DeviceHarness{{Harness: "codex", Installed: true, LoggedIn: true, CanBePartner: true,
		Mem: &protocol.MemPluginView{State: "installed", Version: "0.1.53"}}}
	if trouble {
		harn[0].Mem = &protocol.MemPluginView{State: "update", Version: "0.1.50", Available: "0.1.53"}
		app.S.Mem.Check = &protocol.MemCheck{Asks: []protocol.MemCheckItem{{ID: "c1", Kind: "rule", Title: "Reply in Chinese", Answers: []string{"keep"}}}}
	}
	app.Receive(protocol.ServerFrame{T: "devices", Devices: []protocol.DeviceView{
		{ID: "local", Name: "hel", Kind: "server", Home: true, AlwaysOn: true, State: protocol.DeviceAwake, Harnesses: harn},
		{ID: "mbp", Name: "MacBook Pro", Kind: "laptop", State: protocol.DeviceAwake, Harnesses: []protocol.DeviceHarness{{Harness: "claude-code", Installed: true}}},
	}})
	state := "ok"
	if trouble {
		state = "unreachable"
	}
	app.Receive(protocol.ServerFrame{T: "connections", Connections: []protocol.ConnectionView{{ID: "oo", Name: "OOMOL", Via: "oo", Source: "oo", State: state,
		Apps: []protocol.OoApp{{Service: "gmail", Title: "Gmail", Accounts: []string{"a@our-labs.example", "ada.l@example.com"}}, {Service: "slack", Title: "Slack", Accounts: []string{"Nowledge Labs"}}}}}})
	app.openTab("")
	tt := ui.NewTesterWith(app.View, 1280, 1400, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	for i := 0; i < 6; i++ {
		tt.Advance(150 * time.Millisecond)
		tt.Frame()
	}
	return app, tt
}

func TestSettingsOpensOnOverviewD469(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, tt := homeApp(t, lang, false)
		L := app.L
		if app.settingsTab() != TabHome {
			t.Fatalf("%s: opened on %q", lang, app.settingsTab())
		}
		// D754 (Batch A): the Overview is the brief only — the lead, the needs and the fact
		// lines as links. The devices and accounts maps and the usage tray moved out.
		for _, s := range []string{L.T("home.lead.ok"), L.T("home.l.lives"), L.T("home.l.thinks"), L.T("home.l.reads")} {
			if _, ok := tt.Find(s); !ok && lang == i18n.ZH {
				t.Fatalf("%s: no %q in %q", lang, s, tt.Texts())
			}
		}
		for _, s := range []string{L.T("home.map"), L.T("home.accts"), L.T("usage.head"), L.T("home.role.home")} {
			if _, ok := tt.Find(s); ok {
				t.Fatalf("%s: Overview still draws %q in %q", lang, s, tt.Texts())
			}
		}
		if n := app.setNeeds(); len(n) != 0 {
			t.Fatalf("%s: needs with nothing wrong: %v", lang, n)
		}
	}
}

// D754 (Batch A): Overview is needs + the facts, the facts each a link to their pane (so the
// rail is not a second copy); nothing of the old dashboard remains, at 1000 and 1400.
func TestOverviewIsNeedsAndFactsOnlyDPending(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, tt := homeApp(t, lang, false)
		L := app.L
		home := app.homeLives()
		if _, ok := tt.Find(home); !ok {
			t.Fatalf("%s: no 运行在 line %q in %q", lang, home, tt.Texts())
		}
		// The facts are the links: the 运行在 line opens Where it runs.
		if err := tt.Click(home); err != nil {
			t.Fatalf("%s: %v in %q", lang, err, tt.Texts())
		}
		for i := 0; i < 4; i++ {
			tt.Advance(150 * time.Millisecond)
			tt.Frame()
		}
		if app.settings.tab != TabRun {
			t.Fatalf("%s: the 运行在 line opened %q, want %q", lang, app.settings.tab, TabRun)
		}
		// Nothing of the map or the usage tray anywhere on 概览, at the window's usual widths.
		app.openTab(TabHome)
		tt.Frame()
		for _, w := range []int{1000, 1400} {
			tt.SetSize(w, 1400)
			tt.Frame()
			tt.Frame()
			for _, s := range []string{L.T("home.map"), L.T("home.accts"), L.T("usage.head"), L.T("home.role.worker"), L.T("home.role.phone")} {
				if _, ok := tt.Find(s); ok {
					t.Fatalf("%s at %d: Overview still draws %q", lang, w, s)
				}
			}
			if bad := paneGeometry(tt, float32(w)); len(bad) > 0 {
				t.Fatalf("%s at %d: %v", lang, w, bad)
			}
		}
	}
}

func TestOverviewNeedsCarryTheirFixD469(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, tt := homeApp(t, lang, true)
		L := app.L
		var got []string
		for _, n := range app.setNeeds() {
			got = append(got, n.key+">"+n.tab)
		}
		// D569: Mem's asks are its own bookkeeping, never a need.
		want := "[src:oo>accounts memp:local:codex>memory]"
		if s := "[" + strings.Join(got, " ") + "]"; s != want {
			t.Fatalf("%s: needs %s, want %s", lang, s, want)
		}
		for _, s := range []string{L.T("home.lead.many", 2), L.T("need.source", "OOMOL"), L.T("need.memplug.to", "Codex", "0.1.53")} {
			if _, ok := tt.Find(s); !ok {
				t.Fatalf("%s: no %q in %q", lang, s, tt.Texts())
			}
		}
		// D773 (over D697): Overview's plugin need is the update itself, in place: 更新, the
		// pane's own ask under the sentence, the busy button, then the partner's word when the check
		// says it took. Overview never jumps to Memory for it.
		var sent []any
		app.Send = func(f any) error { sent = append(sent, f); return nil }
		frames := func() {
			for i := 0; i < 4; i++ {
				tt.Advance(150 * time.Millisecond)
				tt.Frame()
			}
		}
		if err := tt.Click(spoken(L, L.T("memp.btn.update"), L.T("need.memplug.to", "Codex", "0.1.53"))); err != nil {
			t.Fatalf("%s: %v in %q", lang, err, tt.Texts())
		}
		frames()
		if app.settings.tab != TabHome {
			t.Fatalf("%s: 更新 left Overview for %q", lang, app.settings.tab)
		}
		// D1089: one tap starts it; no second 更新 under the sentence.
		if hasText(tt, L.T("memp.ask.update", "Codex", "hel", "0.1.53")) {
			t.Fatalf("%s: a second ask: %q", lang, tt.Texts())
		}
		n := 0
		for _, f := range sent {
			if m, ok := f.(protocol.MemPluginInstall); ok && m.Device == "local" && m.Harness == "codex" {
				n++
			}
		}
		if n != 1 || app.settings.tab != TabHome {
			t.Fatalf("%s: %d installs sent, on %q", lang, n, app.settings.tab)
		}
		if !hasText(tt, L.T("memp.btn.updating")) {
			t.Fatalf("%s: no busy button on Overview: %q", lang, tt.Texts())
		}
		// The check says it took: the need goes and the partner says so where it was asked.
		app.Receive(protocol.ServerFrame{T: "devices", Devices: []protocol.DeviceView{
			{ID: "local", Name: "hel", Kind: "server", Home: true, AlwaysOn: true, State: protocol.DeviceAwake, Harnesses: []protocol.DeviceHarness{{Harness: "codex", Installed: true, LoggedIn: true, CanBePartner: true,
				Mem: &protocol.MemPluginView{State: "installed", Version: "0.1.53", Updated: true}}}},
		}})
		frames()
		if !hasText(tt, L.T("memp.updated", "0.1.53", "Codex")) {
			t.Fatalf("%s: no word after the update: %q", lang, tt.Texts())
		}
		if hasText(tt, L.T("need.memplug.to", "Codex", "0.1.53")) {
			t.Fatalf("%s: the need stayed after it took", lang)
		}
	}
}

// D773: every way from one pane to another's row lands on that row (landOn): a source that
// can't be reached opens Accounts on its card, tinted and in view, never at the pane's top.
func TestOverviewNeedLandsOnItsRow(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, tt := homeApp(t, lang, true)
		L := app.L
		var src setNeed
		for _, n := range app.setNeeds() {
			if n.key == "src:oo" {
				src = n
			}
		}
		if src.land == "" || src.land != connName(app, app.S.Connections[0]) {
			t.Fatalf("%s: the source need lands on %q", lang, src.land)
		}
		if err := tt.Click(spoken(L, L.T("need.go.look"), L.T("need.source", "OOMOL"))); err != nil {
			t.Fatalf("%s: %v in %q", lang, err, tt.Texts())
		}
		tt.Advance(100 * time.Millisecond)
		tt.Frame()
		tt.Advance(100 * time.Millisecond)
		tt.Frame()
		if app.settings.tab != TabAccounts {
			t.Fatalf("%s: on %q", lang, app.settings.tab)
		}
		if l := app.sf.land; l == nil || l.hit != sfNorm(src.land) {
			t.Fatalf("%s: the landing did not reach the source's row: %+v", lang, l)
		}
	}
}

// D773: Memory names a plugin update as a need in its head; its row leads the Nowledge Mem
// group and the group leads the page, so the one 更新 is in view under the sentence.
func TestMemoryPluginRowLeadsWhilePending(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, _ := homeApp(t, lang, true)
		L := app.L
		app.openTab(TabMemory)
		tt := ui.NewTesterWith(app.View, 1150, 760, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
		for i := 0; i < 4; i++ {
			tt.Advance(150 * time.Millisecond)
			tt.Frame()
		}
		head, ok := tt.Find(L.T("need.memplug.to", "Codex", "0.1.53"))
		if !ok {
			t.Fatalf("%s: no need in the head: %q", lang, tt.Texts())
		}
		row, ok := tt.Find(spoken(L, L.T("memp.btn.update"), spoken(L, "Codex", "hel", "Nowledge Mem")))
		if !ok {
			t.Fatalf("%s: the row's 更新 is not in the first screen: %q", lang, tt.Texts())
		}
		if row.Y < head.Y || row.Y > 700 {
			t.Fatalf("%s: head at %v, the row's 更新 at %v (out of the first screen)", lang, head.Y, row.Y)
		}
		if _, ok := tt.Find(spoken(L, L.T("memp.btn.update"), L.T("need.memplug.to", "Codex", "0.1.53"))); ok {
			t.Fatalf("%s: two 更新 on Memory", lang)
		}
	}
}

func TestPaneSaysItsStateD469(t *testing.T) {
	app, _ := homeApp(t, i18n.ZH, false)
	L := app.L
	if got := app.paneSay(TabAccounts, ""); got != L.T("say.accounts", 3) {
		t.Fatalf("accounts: %q", got)
	}
	app.S.Connections = nil
	if got := app.paneSay(TabAccounts, ""); got != L.T("say.accounts.none") {
		t.Fatalf("no accounts: %q", got)
	}
	app.S.Settings.Memory = false
	if got := app.paneSay(TabMemory, ""); got != L.T("say.memory.off") {
		t.Fatalf("memory off: %q", got)
	}
	// Never the retired words, never a counter of things.
	for _, k := range []string{"home.lead.many", "need.update", "mem.check.unsure", "say.accounts"} {
		for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
			s := i18n.New(lang).T(k, 2)
			for _, bad := range []string{"件", " · ", "奏章", "朱批"} {
				if strings.Contains(s, bad) {
					t.Fatalf("%s %s: %q has %q", lang, k, s, bad)
				}
			}
		}
	}
}
