package i18n

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/wey-gu/ducter/apps/desktop/internal/lang"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D1159: what a refusal says, its ways' labels and what it asks a task. The
// table is packages/protocol/src/refusals.ts's own, written here by its test
// (UPDATE_REFUSALS=1 bun test packages/protocol/test/refusals.test.ts), so the
// two clients never say it differently.
//
//go:embed refusals.json
var refusalsJSON []byte

type refusalList struct{ Sep, More string }

var refusalWords = func() (w struct {
	Say, Way, Ask, Stands map[string]map[string]string
	List                  map[string]refusalList
	WayOf                 map[string]string `json:"way_of"` // what a way is called for one refusal
}) {
	if err := json.Unmarshal(refusalsJSON, &w); err != nil {
		panic(err) // embedded: a test's failure, never a person's
	}
	return w
}()

// refusalNames is how many names of a list a sentence says.
const refusalNames = 3

func (s *Strings) refusalFill(table string, facts map[string]any) string {
	list := lang.Words(refusalWords.List, string(s.Lang))
	var kv []string
	for k, v := range facts {
		said := ""
		switch x := v.(type) {
		case []any:
			names := make([]string, 0, refusalNames)
			for _, n := range x[:min(len(x), refusalNames)] {
				names = append(names, fmt.Sprint(n))
			}
			said = strings.Join(names, list.Sep)
			if len(x) > refusalNames {
				said = strings.NewReplacer("{files}", said, "{total}", strconv.Itoa(len(x)), "{rest}", strconv.Itoa(len(x)-refusalNames)).Replace(list.More)
			}
		case float64:
			said = strconv.FormatFloat(x, 'f', -1, 64)
		default:
			said = fmt.Sprint(x)
		}
		kv = append(kv, "{"+k+"}", said)
	}
	return strings.NewReplacer(kv...).Replace(table)
}

// Refusal is the no in this language, or "" for a code this app doesn't know
// (the home's own sentence is said then).
func (s *Strings) Refusal(r *protocol.Refusal) string {
	if r == nil {
		return ""
	}
	return s.refusalFill(lang.Words(refusalWords.Say, string(s.Lang))[r.Code], r.Facts)
}

// Stuck is what keeps a branch from being merged, nobody having tried (D1285);
// "" for a code this app doesn't know.
func (s *Strings) Stuck(r *protocol.Refusal) string {
	if r == nil {
		return ""
	}
	return s.refusalFill(lang.Words(refusalWords.Stands, string(s.Lang))[r.Code], r.Facts)
}

// RefusalAsk is what "Ask the task to fix it" sends the task.
func (s *Strings) RefusalAsk(r *protocol.Refusal) string {
	if r == nil {
		return ""
	}
	return s.refusalFill(lang.Words(refusalWords.Ask, string(s.Lang))[r.Code], r.Facts)
}

// LabelledWay is a way on with its button's words.
type LabelledWay struct {
	protocol.RefusalWay
	Label string
}

// RefusalWays are the ways this app knows how to offer, in their order.
func (s *Strings) RefusalWays(r *protocol.Refusal) []LabelledWay {
	if r == nil {
		return nil
	}
	words := lang.Words(refusalWords.Way, string(s.Lang))
	var out []LabelledWay
	for _, w := range r.Ways {
		key := w.Do
		switch {
		case w.Do == "ask" && s.RefusalAsk(r) == "", w.Do == "open" && !strings.HasPrefix(w.URL, "https://"):
			continue
		case w.Do == "act" && w.Action == "undrop":
			key = "undrop"
		case w.Do == "act" && w.How != "":
			key = w.How
		case w.Do == "act" && w.Head != "":
			key = "merge_this"
		case w.Do == "act":
			key = "again"
		}
		if own := refusalWords.WayOf[r.Code+" "+w.Do]; own != "" {
			key = own
		}
		if l := words[key]; l != "" {
			out = append(out, LabelledWay{w, l})
		}
	}
	return out
}
