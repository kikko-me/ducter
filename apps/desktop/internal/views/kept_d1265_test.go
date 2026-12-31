package views

import (
	"testing"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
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
		items := []protocol.DidItem{{ID: "e1", Kind: "sent", Sub: "agent", At: didAt(0, 9, 0), To: "Codex", Line: "x", Unsure: "unconfirmed", Waiting: true, Who: protocol.DidWho{By: "partner"}}}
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
	}
}
