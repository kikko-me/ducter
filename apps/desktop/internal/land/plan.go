package land

import (
	"fmt"
	"slices"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// Named: up to so many things each has its name on the land.
const Named = 20

const (
	least, lined, most = 38.0, 50.0, 62.0
	askH, restH        = 250.0, 116.0
)

// Slot is a block of the plan: a place, or "~0", "~1"… for the meadow's rows.
type Slot struct {
	K string
	C int
}

// Plan is how large the land is shown and in how many columns, chosen when it
// opens and when the window changes (plan.ts).
type Plan struct {
	S                   float64
	Cols                int
	Pitch, Words, First float64
	Line                bool
	Slots               map[string][]string
	Order               []Slot
	Rows                map[string]int
}

type block struct {
	k      string
	c      int
	y, end float64
	rows   int
}

// PlanIn is what a plan is made for.
type PlanIn struct {
	Land        *protocol.LandView
	W, H        float64
	Asks, Cause bool
}

func low(S float64) float64 { return min(S, 42) }

func (p *Plan) blocks() ([]block, [2]float64) {
	top := p.First - 2.1*p.S
	end, list := [2]float64{top, top}, []block{}
	for _, o := range p.Order {
		up, down := 2.1*p.S, max(1.4*p.S, p.Words+0.2*p.S+6)
		if o.K[0] == '~' {
			up, down = 1.9*p.S, p.Words+0.15*p.S+6
		}
		rows := p.Rows[o.K]
		if rows == 0 {
			rows = 1
		}
		y := end[o.C] + up
		end[o.C] = y + float64(rows-1)*p.Pitch + down
		list = append(list, block{o.K, o.C, y, end[o.C], rows})
	}
	return list, end
}

func (i PlanIn) lower(S float64) (l, r float64) {
	if len(i.Land.Garden) > 0 {
		l += 3.7 * low(S)
	}
	if i.Cause {
		l += 4 * low(S)
	}
	if r = restH; i.Asks {
		r = askH
	}
	return l, r
}

func (i PlanIn) tall(p *Plan) float64 {
	_, e := p.blocks()
	l, r := i.lower(p.S)
	if p.Cols == 2 {
		return max(e[0]+l, e[1]+r)
	}
	return e[0] + max(l, r)
}

func standing(l *protocol.LandView) []protocol.LandPlace {
	out := []protocol.LandPlace{}
	for _, p := range l.Places {
		if slices.ContainsFunc(l.Seats, func(s protocol.LandSeat) bool { return onGround(p, s) }) {
			out = append(out, p)
		}
	}
	return out
}

// NewPlan chooses one, or lays what is there now out as was is; nil: there is
// too much for each to have its name, and the land is the home's own columns.
func NewPlan(i PlanIn, was *Plan) *Plan {
	places := standing(i.Land)
	turn := func(s protocol.LandSeat) int {
		n := s.I
		if n == 0 {
			n = 50
		}
		return s.At[1]*100 + n
	}
	of := func(l []protocol.LandSeat, less func(a, b protocol.LandSeat) int) []string {
		slices.SortStableFunc(l, less)
		ids := []string{}
		for _, s := range l {
			ids = append(ids, s.ID)
		}
		return ids
	}
	byTurn := func(a, b protocol.LandSeat) int { return turn(a) - turn(b) }
	keys := []string{"~"}
	stand := map[string][]string{}
	loose := []protocol.LandSeat{}
	for _, s := range i.Land.Seats {
		if !slices.ContainsFunc(places, func(p protocol.LandPlace) bool { return onGround(p, s) }) {
			loose = append(loose, s)
		}
	}
	slices.SortStableFunc(loose, func(a, b protocol.LandSeat) int { return a.At[0] - b.At[0] })
	stand["~"] = of(loose, byTurn)
	for _, p := range places {
		l := []protocol.LandSeat{}
		for _, s := range i.Land.Seats {
			if onGround(p, s) {
				l = append(l, s)
			}
		}
		k := Key(p)
		stand[k], keys = of(l, byTurn), append(keys, k)
	}
	n := len(i.Land.Seats)

	lay := func(S float64, cols int, from *Plan, line bool) *Plan {
		words := 40.0
		if line {
			words = 56
		}
		p := &Plan{S: S, Cols: cols, Line: line, Words: words, Pitch: 2*S + words + 4, First: 88 + 2.3*S, Slots: map[string][]string{}, Rows: map[string]int{}}
		if from != nil {
			p.First, p.Order = from.First, slices.Clone(from.Order)
		}
		for _, k := range keys {
			kept, here := []string{}, slices.Clone(stand[k])
			if from != nil {
				for _, id := range from.Slots[k] {
					if at := slices.Index(here, id); at >= 0 {
						here, kept = slices.Delete(here, at, at+1), append(kept, id)
					} else {
						kept = append(kept, "")
					}
				}
			}
			for _, id := range here {
				if at := slices.Index(kept, ""); at >= 0 {
					kept[at] = id
				} else {
					kept = append(kept, id)
				}
			}
			p.Slots[k] = kept
			if k != "~" {
				p.Rows[k] = max(1, (len(kept)+4)/4)
				if from != nil {
					p.Rows[k] = max(p.Rows[k], from.Rows[k])
				}
			}
		}
		for _, o := range p.Order {
			if _, ok := p.Rows[o.K]; !ok && o.K[0] != '~' {
				p.Rows[o.K] = max(1, from.Rows[o.K]) // emptied while somebody looks: its ground stays bare
			}
		}
		more := slices.Clone(keys[1:])
		for r := 0; r*3 < len(p.Slots["~"]); r++ {
			more = append(more, fmt.Sprintf("~%d", r))
		}
		l, r := i.lower(S)
		for _, k := range more {
			if slices.ContainsFunc(p.Order, func(o Slot) bool { return o.K == k }) {
				continue
			}
			_, e := p.blocks()
			c := 0
			if cols == 2 && e[1]+r < e[0]+l {
				c = 1
			}
			p.Order = append(p.Order, Slot{k, c})
		}
		return p
	}
	if was != nil {
		return lay(was.S, was.Cols, was, was.Line)
	}
	top := most
	if n <= 1 {
		top = 84
	} else if n <= 3 {
		top = 72
	}
	wide := [3]float64{0, min(top, (i.W-24)/12.6), min(top, i.W/27.4)}
	var best *Plan
	for cols := 1; cols <= 2; cols++ {
		for S := wide[cols]; S >= least && (best == nil || S > best.S); S-- {
			if p := lay(S, cols, nil, S >= lined); i.tall(p) <= i.H {
				best = p
				break
			}
		}
	}
	if best == nil {
		if n > Named {
			return nil
		}
		if wide[2] >= least {
			S := least + min(4, wide[2]-least)
			return lay(S, 2, nil, S >= lined)
		}
		S := min(least+6, wide[1])
		return lay(S, 1, nil, S >= lined)
	}
	if !best.Line {
		if p := lay(best.S, best.Cols, nil, true); i.tall(p) <= i.H {
			best = p
		}
	}
	share := 0.3
	if n <= 3 {
		share = 0.5
	}
	best.First += min((i.H-i.tall(best))*share, max(0, 7*best.S-best.First))
	return best
}

// Holds: whether what is there now still fits what was chosen before.
func (p *Plan) Holds(i PlanIn) bool {
	_, e := p.blocks()
	end := e[0]
	if p.Cols == 2 {
		end = max(e[0], e[1])
	}
	_, r := i.lower(p.S)
	return end+r <= i.H
}

// Again is the plan for a window opened again: as it was while that still fits
// and is not much smaller than it could be.
func Again(i PlanIn, was *Plan) *Plan {
	best := NewPlan(i, nil)
	if was == nil || best == nil {
		return best
	}
	if again := NewPlan(i, was); again.Holds(i) && best.S < again.S*1.35 {
		return again
	}
	return best
}
