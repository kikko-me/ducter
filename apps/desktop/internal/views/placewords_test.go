package views

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D1266: with no folder picked, the person's words decide it: read after a
// pause in typing, shown before they start, changed with one tap; Start never
// waits for it.

func placeWordsApp(t *testing.T) (*App, *[]any, func(time.Duration)) {
	t.Helper()
	app, sent, tt := newTaskApp(t, i18n.EN)
	at := app.Now()
	app.Now = func() time.Time { return at }
	app.OpenNewTask(nil)
	app.Receive(newTaskOptions(i18n.EN))
	tt.Frame()
	return app, sent, func(d time.Duration) { at = at.Add(d); tt.Frame() }
}

func TestNewTaskPlaceFromWords(t *testing.T) {
	app, sent, pass := placeWordsApp(t)
	place := app.S.NewTaskOptions.Places[0]
	app.nt.words = "Fix the crash in ducter's sign-in"
	*sent = nil
	pass(0)
	if _, ok := lastFrame[protocol.TaskNewPlace](sent); ok {
		t.Fatal("asked before they paused")
	}
	pass(readPause)
	ask, ok := lastFrame[protocol.TaskNewPlace](sent)
	if !ok || ask.Words != app.nt.words || ask.Device != "" {
		t.Fatalf("the read asked: %+v", ask)
	}
	// Another ask's answer changes nothing.
	app.Receive(protocol.ServerFrame{T: "task_new_place", ClientID: "p0", Place: &place})
	pass(0)
	if app.chosenPlace(app.newTaskPlaces()).Place.Kind != "none" {
		t.Fatal("took an answer to another question")
	}
	app.Receive(protocol.ServerFrame{T: "task_new_place", ClientID: ask.ClientID, Place: &place})
	pass(0)
	if got := app.chosenPlace(app.newTaskPlaces()).Place; got.RepoPath != place.Place.RepoPath {
		t.Fatalf("the folder shown: %+v", got)
	}
	if o, ok := lastFrame[protocol.TaskNewOptions](sent); !ok || o.Place == nil || o.Place.RepoPath != place.Place.RepoPath {
		t.Errorf("asked who could there: %+v", o)
	}
	if !app.StartNewTask() {
		t.Fatal("didn't start")
	}
	if f, _ := lastFrame[protocol.TaskNew](sent); f.Find != true || f.Place == nil || f.Place.RepoPath != place.Place.RepoPath {
		t.Errorf("task_new: %+v", f)
	}
}

func TestNewTaskStartNeverWaitsForThePlace(t *testing.T) {
	app, sent, pass := placeWordsApp(t)
	place := app.S.NewTaskOptions.Places[0]
	app.nt.words = "Fix the crash in ducter's sign-in"
	pass(0)
	pass(readPause)
	ask, _ := lastFrame[protocol.TaskNewPlace](sent)
	app.Receive(protocol.ServerFrame{T: "task_new_place", ClientID: ask.ClientID, Place: &place})
	pass(0)
	// Other words now: the folder on the card is the old ones', so it isn't sent.
	app.nt.words = "Plan a weekend in Kyoto"
	if !app.StartNewTask() {
		t.Fatal("didn't start")
	}
	if f, _ := lastFrame[protocol.TaskNew](sent); f.Find != true || f.Place != nil {
		t.Errorf("sent a folder read from other words: %+v", f)
	}
}

func TestNewTaskPickedPlaceStands(t *testing.T) {
	app, sent, pass := placeWordsApp(t)
	places := app.S.NewTaskOptions.Places
	app.nt.words = "Fix the crash in ducter's sign-in"
	pass(0)
	pass(readPause)
	ask, _ := lastFrame[protocol.TaskNewPlace](sent)
	app.pickPlace(places[1])
	app.Receive(protocol.ServerFrame{T: "task_new_place", ClientID: ask.ClientID, Place: &places[0]})
	pass(0)
	if got := placeKey(app.chosenPlace(app.newTaskPlaces()).Place); got != placeKey(places[1].Place) {
		t.Fatalf("the read overruled their pick: %q", got)
	}
	app.nt.words = "Fix the crash in ducter's sign-in, today"
	*sent = nil
	pass(0)
	pass(readPause)
	if _, ok := lastFrame[protocol.TaskNewPlace](sent); ok {
		t.Error("read again after a pick")
	}
	app.StartNewTask()
	if f, _ := lastFrame[protocol.TaskNew](sent); f.Find != nil || f.Place == nil {
		t.Errorf("task_new: %+v", f)
	}
}

func TestNewTaskPlaceNoAnswer(t *testing.T) {
	app, _, pass := placeWordsApp(t)
	app.nt.words = "Fix the crash in ducter's sign-in"
	pass(0)
	pass(readPause)
	if app.nt.readAsk == "" {
		t.Fatal("not asked")
	}
	pass(readWait)
	if app.nt.readAsk != "" || app.chosenPlace(app.newTaskPlaces()).Place.Kind != "none" {
		t.Error("goes on waiting for an answer that never comes")
	}
}

// The opened task says which folder its words gave, under them, with Change.
func TestPlacedLine(t *testing.T) {
	h := newHarness(t, i18n.EN)
	id := ""
	for k, task := range h.app.S.Tasks {
		if task.Card != nil && task.Card.Attention == protocol.Working {
			id = k
			break
		}
	}
	if id == "" {
		t.Skip("no working task in the fixture")
	}
	card := h.app.S.Tasks[id].Card
	card.PlaceBy, card.Project = "words", "tinycart"
	h.app.OpenTask(id)
	h.tt.Frame()
	h.tt.Frame()
	line := h.app.L.T("task.placed", "tinycart")
	if !strings.Contains(strings.Join(h.tt.Texts(), "\n"), line) {
		t.Fatalf("no %q: %q", line, h.tt.Texts())
	}
	card.PlaceBy = ""
	h.tt.Frame()
	if strings.Contains(strings.Join(h.tt.Texts(), "\n"), line) {
		t.Error("said for a folder they picked")
	}
}

// The pill while the words are read, with their folder and with none, and the task's line:
//
//	DUCTER_NEWTASK_SHOTS=<dir> go test ./internal/views -run PlaceWordsShots
func TestPlaceWordsShots(t *testing.T) {
	if os.Getenv("DUCTER_NEWTASK_SHOTS") == "" {
		t.Skip("set DUCTER_NEWTASK_SHOTS")
	}
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		app, sent, tt := newTaskApp(t, lang)
		at := app.Now()
		app.Now = func() time.Time { return at }
		app.OpenNewTask(nil)
		app.Receive(newTaskOptions(lang))
		app.nt.words = map[i18n.Lang]string{i18n.ZH: "tinycart 的运费在结算页算错了，查一下", i18n.EN: "Shipping is wrong on the tinycart checkout, find out why"}[lang]
		tt.Frame()
		at = at.Add(readPause)
		tt.Frame()
		tt.Frame()
		newTaskShot(t, tt, "place-reading-"+string(lang))
		ask, _ := lastFrame[protocol.TaskNewPlace](sent)
		app.Receive(protocol.ServerFrame{T: "task_new_place", ClientID: ask.ClientID, Place: &app.S.NewTaskOptions.Places[2]})
		tt.Frame()
		tt.Frame()
		newTaskShot(t, tt, "place-named-"+string(lang))

		h := newHarness(t, lang)
		for id, task := range h.app.S.Tasks {
			if c := task.Card; c != nil && c.Attention == protocol.Working {
				h.app.OpenTask(id)
				c.PlaceBy, c.Project = "words", "tinycart"
				h.tt.Frame()
				h.tt.Frame()
				newTaskShot(t, h.tt, "place-task-"+string(lang))
				h.app.openFolderFor(id, "")
				h.tt.Frame()
				h.tt.Frame()
				newTaskShot(t, h.tt, "place-change-"+string(lang))
				break
			}
		}
	}
}
