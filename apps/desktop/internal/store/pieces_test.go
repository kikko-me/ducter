package store

import (
	"encoding/json"
	"os"
	"testing"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// A task_list is held whole on its task, replaced by the next, and gone when the home says none;
// the list's own Log lines are held in the task's stream, read once.
func TestTaskList(t *testing.T) {
	b, err := os.ReadFile("../../../../packages/protocol/fixtures/pieces.json")
	if err != nil {
		t.Fatal(err)
	}
	var fx struct {
		Screens map[string]struct {
			Card   protocol.TaskCard      `json:"card"`
			List   *protocol.TaskListView `json:"list"`
			Events []protocol.LogEvent    `json:"events"`
		} `json:"screens"`
	}
	if err := json.Unmarshal(b, &fx); err != nil {
		t.Fatal(err)
	}
	s := New()
	for name, x := range fx.Screens {
		if x.List == nil {
			continue
		}
		raw, _ := json.Marshal(map[string]any{"t": "task_list", "taskId": x.Card.TaskID, "list": x.List})
		f, err := protocol.DecodeServerFrame(raw)
		if err != nil {
			t.Fatal(err)
		}
		s.Apply(f)
		task := s.Task(x.Card.TaskID)
		if task.List == nil || task.List.Done != x.List.Done || len(task.List.Items) != x.List.Done+x.List.Left {
			t.Errorf("%s: %+v", name, task.List)
		}
		if x.Card.List == nil || x.Card.List.Left != x.List.Left {
			t.Errorf("%s: the card says %+v", name, x.Card.List)
		}
	}
	day := fx.Screens["day4"]
	s.ApplyEvent(day.Events[0])
	task := s.Task(day.Card.TaskID)
	if len(task.Events) != 1 {
		t.Fatal("the list's Log line isn't held")
	}
	if body, _ := task.Events[0].Typed(); body.(*protocol.ListEvent).Said.Say != "grew" {
		t.Errorf("read as %+v", body)
	}
	s.Apply(protocol.ServerFrame{T: "task_list", TaskID: day.Card.TaskID})
	if task.List != nil {
		t.Error("none in the answer leaves the old list")
	}
}
