package views

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// cardMoveApp is a long conversation whose second message started work; move
// sends that work's card to a new message at the end.
func cardMoveApp(t *testing.T, w int) (app *App, tt *ui.Tester, move func(taskIDs ...string)) {
	t.Helper()
	app, _ = iaApp(t, i18n.EN)
	app.Status, app.LocaleFixed = client.Connected, true
	now := time.Now()
	card := func(id string, msg int64) protocol.SubjectCard {
		return protocol.SubjectCard{Key: "task:" + id, MsgSeq: msg, Title: map[string]string{"table": "Book the table", "dark": "Dark mode for Lumen"}[id], State: protocol.SubjectWorking, Line: "Asking for the window", TaskID: id}
	}
	for _, id := range []string{"table", "dark"} {
		app.S.Tasks[id] = &store.Task{ID: id, Card: &protocol.TaskCard{TaskID: id, Attention: protocol.Working, Residency: "hot"}}
	}
	var evs []protocol.LogEvent
	add := func(origin protocol.Origin, kind string, body any) int64 {
		n := int64(len(evs) + 1)
		evs = append(evs, protocol.NewEvent(n, now.Add(time.Duration(n-60)*time.Second).UTC().Format(time.RFC3339Nano), "default", "channel", origin, kind, body))
		return n
	}
	say := func(mine bool, i int) {
		if mine {
			add(protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: fmt.Sprintf("Question %d", i)})
		} else {
			add(protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: fmt.Sprintf("Answer %d. ", i) + strings.Repeat("It is about as long as answers are. ", 5)})
		}
	}
	say(true, 1)
	say(false, 1)
	a := add(protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: "Book a table for four"})
	add(protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: card("table", a)})
	for i := 2; i < 16; i++ {
		say(true, i)
		say(false, i)
	}
	app.Receive(protocol.ServerFrame{T: "events", Events: evs})
	tt = ui.NewTesterWith(app.View, w, 900, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	tt.Frame()
	tt.Frame()
	at := a
	return app, tt, func(ids ...string) {
		from := len(evs)
		m := add(protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: "Make it six, and no dark mode yet"})
		for _, id := range ids {
			if id == "table" {
				add(protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: card(id, at), Removed: true, To: m})
			}
			add(protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: card(id, m)})
		}
		app.Receive(protocol.ServerFrame{T: "events", Events: evs[from:]})
		for range 3 {
			tt.Frame()
		}
	}
}

const tableCard = "Book the table: Working"

// D1266: scrolled up, nothing under the reader's eyes moves when a card goes
// to newer words: one above the view leaves there, one in view stays until it
// is out of sight.
func TestCardMovesOutOfSight(t *testing.T) {
	for _, inView := range []bool{true, false} {
		app, tt, move := cardMoveApp(t, 1000)
		for range 40 {
			tt.Wheel(500, 400, 0, -400)
			tt.Frame()
		}
		if !inView { // on past the card, and still far from the end
			for i := 0; i < 40 && hasLabel(tt, tableCard); i++ {
				tt.Wheel(500, 400, 0, 60)
				tt.Frame()
			}
			for range 6 { // its row is no longer even at the edge
				tt.Wheel(500, 400, 0, 60)
				tt.Frame()
			}
		}
		if app.list.AtEnd() {
			t.Fatal("at the end")
		}
		tops := func() map[string]float32 {
			out := map[string]float32{}
			for i := 1; i < 16; i++ {
				q := fmt.Sprintf("Question %d", i)
				if b, ok := tt.Find(q); ok && b.Y > 80 && b.Y < 760 {
					out[q] = b.Y
				}
			}
			return out
		}
		before := tops()
		if len(before) < 2 {
			t.Fatalf("in view %v: nothing to read by: %v", inView, before)
		}
		move("table")
		after := tops()
		for q, y := range before {
			if after[q] != y {
				t.Errorf("in view %v: %s moved from %v to %v", inView, q, y, after[q])
			}
		}
		if got := len(app.cardsStay) > 0; got != inView {
			t.Errorf("in view %v: a card is kept: %v", inView, got)
		}
		// At the end it stands under the new words, and nowhere else.
		app.list.ScrollToEnd()
		for range 4 {
			tt.Frame()
		}
		if len(app.cardsStay) != 0 || !hasLabel(tt, tableCard) {
			t.Errorf("in view %v: at the end, kept %d, card shown %v", inView, len(app.cardsStay), hasLabel(tt, tableCard))
		}
		// Back at the first words: no second card, and their own menu opens the task.
		for range 40 {
			tt.Wheel(500, 400, 0, -400)
			tt.Frame()
		}
		if hasLabel(tt, tableCard) {
			t.Errorf("in view %v: a second card", inView)
		}
		if err := tt.RightClick("Book a table for four"); err != nil {
			t.Fatal(err)
		}
		if got := strings.Join(tt.Menu(), "|"); !strings.Contains(got, "Open this task") {
			t.Errorf("in view %v: the menu has no way to the task: %s", inView, got)
		}
	}
}

// One message handed to two tasks has both cards under it, and what comes next
// stands as far below as a turn does, whoever says it.
func TestTwoCardsUnderOneMessage(t *testing.T) {
	for _, mine := range []bool{true, false} {
		app, tt, move := cardMoveApp(t, 1000)
		move("table", "dark")
		app.list.ScrollToEnd()
		next := protocol.NewEvent(500, time.Now().UTC().Format(time.RFC3339Nano), "default", "channel", protocol.OriginPartner, protocol.KindAIMsg, protocol.AIMsg{Text: "Next words"})
		if mine {
			next = protocol.NewEvent(500, time.Now().UTC().Format(time.RFC3339Nano), "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: "Next words"})
		}
		app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{next}})
		for range 4 {
			tt.Frame()
		}
		one, ok1 := tt.Find(tableCard)
		two, ok2 := tt.Find("Dark mode for Lumen: Working")
		words, ok3 := tt.Find("Next words")
		if !ok1 || !ok2 || !ok3 || two.Y <= one.Y {
			t.Fatalf("mine %v: %v %v %v: %q", mine, ok1, ok2, ok3, tt.Texts())
		}
		t.Logf("mine %v: card row bottom %v, words top %v", mine, two.Y+two.H, words.Y)
	}
}

// A card says what its row in Tasks says: a task that stopped to wait is only
// the person's once the task's one state says so (D661).
func TestCardSaysTheTasksState(t *testing.T) {
	app, _, _ := cardMoveApp(t, 1000)
	card := protocol.SubjectCard{TaskID: "table", State: protocol.SubjectWaiting}
	task := app.S.Tasks["table"]
	for _, x := range []struct {
		att  protocol.Attention
		want string
	}{{protocol.Blocked, "Waiting"}, {protocol.NeedsYou, "Needs you"}} {
		task.Card.Attention, task.Card.UpdatedAt = x.att, time.Now().UTC().Format(time.RFC3339)
		if got := app.subjectStateWord(app.cardState(card)); got != x.want {
			t.Errorf("%s: %q, want %q", x.att, got, x.want)
		}
	}
}

// The small copy of a card in a reply, being written or sent, says the word the
// card says: the state it was sent with is only for a card no longer here.
func TestCardCopySaysTheSameWord(t *testing.T) {
	app, tt, move := cardMoveApp(t, 1000)
	app.S.Tasks["table"].Card.Attention = protocol.Blocked
	app.S.Tasks["table"].Card.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	move()
	at := time.Now().UTC().Format(time.RFC3339Nano)
	card := protocol.SubjectCard{Key: "task:table", MsgSeq: 3, Title: "Book the table", State: protocol.SubjectWaiting, Line: "The restaurant answers tomorrow", TaskID: "table"}
	reply := &protocol.ReplyRef{Seq: 3, From: "partner", Kind: "task", Quote: card.Title, Subject: card.Key, State: card.State, Line: card.Line, TaskIDs: []string{"table"}}
	app.Receive(protocol.ServerFrame{T: "events", Events: []protocol.LogEvent{
		protocol.NewEvent(600, at, "default", "channel", protocol.OriginSystem, protocol.KindSubjectCard, protocol.SubjectCardBody{Card: card}),
		protocol.NewEvent(601, at, "default", "channel", protocol.OriginUser, protocol.KindUserMsg, protocol.UserMsg{Text: "Try the one by the river too", Reply: reply}),
	}})
	app.StartReply(&replyTo{seq: 3, from: "partner", quote: card.Title, subject: card.Key, state: card.State, cardLine: card.Line, cardTask: "table"})
	app.list.ScrollToEnd()
	for range 4 {
		tt.Frame()
	}
	n := 0
	for _, s := range tt.Texts() {
		if s == "Needs you" {
			t.Errorf("a copy says Needs you")
		}
		if s == "Waiting" {
			n++
		}
	}
	if n != 2 {
		t.Errorf("the sent copy and the composer's say Waiting: %d of 2: %q", n, tt.Texts())
	}
}
