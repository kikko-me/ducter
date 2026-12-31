package views

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1265: a letter Nowledge Mem hasn't taken is said as written, never as sent, and isn't counted as sent.
func TestDidKeptLetterIsNotSaidSent(t *testing.T) {
	for _, c := range []struct {
		lang            i18n.Lang
		title, word, no string
	}{
		{i18n.ZH, "写给 Codex", "写好了，还没送出去", "发了 1"},
		{i18n.EN, "Written to Codex", "Written, not delivered yet", "1 sent"},
	} {
		app, sent := pastApp(t, c.lang)
		app.OpenDid()
		q, _ := lastPast[protocol.DidReq](*sent)
		items := []protocol.DidItem{{ID: "e1", Kind: "sent", Sub: "agent", At: didAt(0, 9, 0), To: "Codex", Line: "x", Unsure: "unconfirmed", Waiting: true, Letter: "bo_1", Who: protocol.DidWho{By: "partner"}}}
		app.Receive(didResult(items, items, q.ID))
		tt := didTester(app)
		for _, want := range []string{c.title, c.word} {
			if !hasText(tt, want) {
				t.Errorf("no %q in %q", want, tt.Texts())
			}
		}
		if hasText(tt, c.no) {
			t.Errorf("%q said of a letter that waits", c.no)
		}
		if err := tt.Click(spoken(app.L, app.L.T("standin.undo"), app.didLine(&items[0]))); err != nil {
			t.Fatal(err)
		}
		if f, ok := lastPast[protocol.HandoffReq](*sent); !ok || f.T != "letter_take_back" || f.ID != "bo_1" {
			t.Errorf("Take back sent %+v", f)
		}
	}
}

// Its row in Settings, however old it is, says it is written and carries Take back; the tap opens nothing.
func TestPeersKeptLetterIsTakenBackFromItsRow(t *testing.T) {
	out := func(seq int64, op, state, dropped string) *store.Entry {
		return &store.Entry{Event: protocol.LogEvent{Seq: seq, TS: "2026-12-30T08:00:00Z"}, Peer: &protocol.BridgeMsg{Direction: "out", Text: "letter " + op, To: "Codex", Agent: "Codex", OpID: op, State: state, Dropped: dropped}}
	}
	th := exchangeThreads([]*store.Entry{out(1, "k0", "waiting", ""), out(2, "k1", "failed", "back"), out(3, "k2", "sent", ""), out(4, "k3", "sent", "")}, nil, nil, 2)
	if len(th) != 1 || len(th[0].Items) != 3 || !th[0].Items[2].kept() {
		t.Fatalf("threads %+v", th)
	}
	app, sent := pastApp(t, i18n.EN)
	route := app.Route
	tt := ui.NewTester(func(c *ui.Context) { app.exRow(c, th[0].Items[2]) }, 800, 200)
	tt.Frame()
	if !hasText(tt, app.L.T("peers.ex.kept")) {
		t.Errorf("texts %q", tt.Texts())
	}
	if err := tt.Click(spoken(app.L, app.L.T("standin.undo"), th[0].Items[2].Words)); err != nil {
		t.Fatal(err)
	}
	if f, ok := lastPast[protocol.HandoffReq](*sent); !ok || f.T != "letter_take_back" || f.ID != "k0" {
		t.Errorf("Take back sent %+v", f)
	}
	if app.Route != route {
		t.Error("the tap opened something")
	}
	back := exchangeThreads([]*store.Entry{out(2, "k1", "failed", "back")}, nil, nil, 2)[0].Items[0]
	if s, _ := app.exLine(back); back.kept() || s != app.L.T("peers.ex.back") {
		t.Errorf("taken back says %q", s)
	}
}
