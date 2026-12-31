package land

import (
	"encoding/json"
	"math"
	"os"
	"slices"
	"testing"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

func testPack(t *testing.T) *Pack {
	t.Helper()
	b, err := os.ReadFile("../../../web/static/land/index.json")
	if err != nil {
		t.Fatal(err)
	}
	p, err := ReadPack(b)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// What the web answers (scripts/land-scenes.ts writes it) is what the Mac answers.
func TestTheSameLandAsTheWeb(t *testing.T) {
	pack := testPack(t)
	b, err := os.ReadFile("testdata/scenes.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name, Env   string
		W, H, CardH float64
		Land        protocol.LandView
		States      map[string]string
		Asks        []string
		Autos       map[string]string
		Cause       bool
		Want        struct {
			S, Height, Empty                           float64
			Card, Autos, Cause                         []float64
			Sprites, Peek, Spots, Signs, Bubbles, Ways [][]any
			Tiles                                      [][]float64
		}
	}
	if err := json.Unmarshal(b, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		things := map[string]*protocol.ThingView{}
		for id, st := range c.States {
			things[id] = &protocol.ThingView{ID: id, State: st}
		}
		for _, g := range c.Land.Garden {
			things[g.ID] = &protocol.ThingView{ID: g.ID, State: "done"}
		}
		p := NewPlan(PlanIn{Land: &c.Land, W: c.W, H: c.H, Asks: len(c.Asks) > 0, Cause: c.Cause}, nil)
		s := New(In{Land: &c.Land, Things: things, Pack: pack, Env: c.Env, W: c.W, H: c.H, Autos: c.Autos, Asks: c.Asks, Cause: c.Cause, Plan: p, CardH: c.CardH})
		num := func(what string, got float64, want any) {
			if v, ok := want.(float64); !ok || math.Abs(v-got) > 0.02 {
				t.Errorf("%s: %s is %.2f, the web says %v", c.Name, what, got, want)
			}
		}
		flag := func(b bool) float64 {
			if b {
				return 1
			}
			return 0
		}
		rows := func(what string, n int, want [][]any, of func(int) (string, []float64)) {
			if n != len(want) {
				t.Errorf("%s: %d %s, the web has %d", c.Name, n, what, len(want))
				return
			}
			for i, w := range want {
				key, v := of(i)
				if w[0] != any(key) {
					t.Errorf("%s: %s %d is %s, the web says %v", c.Name, what, i, key, w[0])
					return
				}
				for k, x := range v {
					num(what+" "+key, x, w[k+1])
				}
			}
		}
		num("a unit", s.S, c.Want.S)
		num("the height", s.Height, c.Want.Height)
		num("the empty line", s.Empty, c.Want.Empty)
		for k, v := range []float64{s.Card.X, s.Card.Y, s.Card.W, flag(s.Card.Pinned)} {
			num("the card", v, c.Want.Card[k])
		}
		num("Auto", s.Autos.X, c.Want.Autos[0])
		num("Auto", s.Autos.Y, c.Want.Autos[1])
		num("the cause", s.Cause.X, c.Want.Cause[0])
		num("the cause", s.Cause.Y, c.Want.Cause[1])
		rows("sprites", len(s.Sprites), c.Want.Sprites, func(i int) (string, []float64) {
			x := s.Sprites[i]
			return x.Key, []float64{x.X, x.Y, x.W, x.H, float64(x.Z), flag(x.Rest)}
		})
		rows("peek", len(s.Peek), c.Want.Peek, func(i int) (string, []float64) {
			x := s.Peek[i]
			return x.Key, []float64{x.X, x.Y, x.W, x.H}
		})
		rows("spots", len(s.Spots), c.Want.Spots, func(i int) (string, []float64) {
			x := s.Spots[i]
			return x.Kind + "/" + x.ID, []float64{x.X, x.Y, x.W, x.H, x.Foot, x.Mid, x.Room, flag(x.Two)}
		})
		rows("signs", len(s.Signs), c.Want.Signs, func(i int) (string, []float64) {
			x := s.Signs[i]
			return x.Place, []float64{x.Left, x.Right, x.Mid, x.Y, flag(x.Two)}
		})
		rows("bubbles", len(s.Bubbles), c.Want.Bubbles, func(i int) (string, []float64) {
			x := s.Bubbles[i]
			return x.ID, []float64{x.X, x.Y, x.Size}
		})
		if at := slices.IndexFunc(s.Spots, func(x Spot) bool { return x.Done }); at >= 0 {
			to, of := s.Spots[at], []Spot{}
			for _, x := range s.Spots {
				if x.Kind == "thing" && !x.Done {
					of = append(of, x)
				}
			}
			rows("ways", len(of), c.Want.Ways, func(i int) (string, []float64) {
				v := []float64{}
				for _, p := range s.Way(Point{of[i].Mid, of[i].Foot}, Point{to.Mid, to.Foot}) {
					v = append(v, p.X, p.Y)
				}
				return of[i].ID, v
			})
		}
		if len(s.Tiles) != len(c.Want.Tiles) {
			t.Errorf("%s: %d tiles, the web has %d", c.Name, len(s.Tiles), len(c.Want.Tiles))
			continue
		}
		for i, w := range c.Want.Tiles {
			x := s.Tiles[i]
			for k, v := range []float64{x.X, x.Y, x.W, x.H} {
				num("tile", v, w[k])
			}
		}
	}
}

// A thing that comes takes the open spot, one that goes leaves its own, and nothing else moves.
func TestNothingMovesWhileSomebodyLooks(t *testing.T) {
	seat := func(id string, i int) protocol.LandSeat {
		return protocol.LandSeat{ID: id, At: [2]int{0, 0}, I: i, Look: "x"}
	}
	l := &protocol.LandView{Places: []protocol.LandPlace{{Kind: "group", ID: "g", Rows: 1}}, Seats: []protocol.LandSeat{seat("a", 1), seat("b", 2), seat("c", 3)}}
	in := PlanIn{Land: l, W: 1100, H: 800}
	was := NewPlan(in, nil)
	l.Seats = []protocol.LandSeat{seat("a", 1), seat("c", 3), seat("d", 2), seat("e", 3)}
	now := NewPlan(in, was)
	if got := now.Slots["group:g"]; len(got) != 4 || got[0] != "a" || got[1] != "d" || got[2] != "c" || got[3] != "e" {
		t.Fatalf("the spots are %v", got)
	}
	if now.S != was.S || now.First != was.First {
		t.Fatal("the scale changed while somebody looks")
	}
}
