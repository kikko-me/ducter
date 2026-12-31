package protocol

import (
	"encoding/json"
	"testing"
)

// D1259: an older home says nothing of things; a newer one with nothing on
// hand says there are none.
func TestThingsMissingIsNotEmpty(t *testing.T) {
	read := func(s string) OnHand {
		var o OnHand
		if err := json.Unmarshal([]byte(s), &o); err != nil {
			t.Fatal(err)
		}
		return o
	}
	if o := read(`{"tasks":[]}`); o.Things != nil {
		t.Fatal("an older home has no things")
	}
	if o := read(`{"tasks":[],"things":{"list":[],"counts":{}}}`); o.Things == nil || len(o.Things.List) != 0 {
		t.Fatal("nothing on hand is known, and empty")
	}
	o := read(`{"tasks":[{"taskId":"r","thing":"site"}],"things":{"list":[{"id":"site","main":"site","name":"First page","tasks":["r"],"state":"working","workDone":true,"checking":true,"now":["r"],"failing":[{"pr":"lin/shop#12","failed":["e2e"]}],"askedAt":"x"}],"counts":{"working":1}}}`)
	v := o.Things.List[0]
	if o.Tasks[0].Thing != "site" || v.State != "working" || !v.WorkDone || !v.Checking || v.Failing[0].On != "" || v.Failing[0].Failed[0] != "e2e" || o.Things.Counts.Working != 1 {
		t.Fatalf("%+v", o)
	}
}
