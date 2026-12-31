package land

import (
	"math"
	"slices"
	"strings"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// Layers, in the order they are painted.
const (
	LayerGround = iota
	LayerShade
	LayerBody
)

// Box is a piece of the page, in points.
type Box struct{ X, Y, W, H float64 }

// Sprite is one picture on the page.
type Sprite struct {
	Key   string
	Layer int
	E     *Entry
	Box
	Z     int
	ID    string
	Place string
	// Rest: it waits for something outside: drawn quieter.
	Rest bool
	// Foot is where it stands, for how it is pressed in.
	Foot float64
}

// Tile is a picture of the ground.
type Tile struct {
	F string
	Box
}

// Spot is something to press and to read.
type Spot struct {
	Kind string // thing, place, auto
	ID   string // the thing's id, the place's key, the Auto's Keep
	Box
	Foot, Mid, Room float64
	Place           string
	Left, Right     float64 // on the meadow: from where to where its name may reach
	Lone, Done      bool
	Two             bool   // its name has two lines
	Named           string // "name", "line" (how it stands, too): under it at once
}

// Sign is a place's name.
type Sign struct {
	Place               string
	Left, Right, Mid, Y float64
	Two                 bool
}

// Bubble is a ? over what asks and has no name shown.
type Bubble struct {
	ID         string
	X, Y, Size float64
}

// Card is where the question stands; Pinned: at the window's corner.
type Card struct {
	X, Y, W float64
	Pinned  bool
}

// Point is a place on the page; the zero one is none.
type Point struct{ X, Y float64 }

// Scene is the page.
type Scene struct {
	S, Height float64
	Sprites   []Sprite
	Tiles     []Tile
	Spots     []Spot
	Signs     []Sign
	Bubbles   []Bubble
	Card      Card
	Peek      []Sprite // over a pinned card's edge, from its own corner
	Empty     float64  // nothing on hand: where the line stands
	Tiny      bool
	Autos     Point
	Cause     Point
	Boxes     map[string]Box
	// Way is how a thing is carried to its bed: the lanes, never over water.
	Way func(from, to Point) []Point
}

// In is what a scene is made from.
type In struct {
	Land   *protocol.LandView
	Things map[string]*protocol.ThingView
	Pack   *Pack
	Env    string // day, night
	W, H   float64
	Autos  map[string]string // needs_you or working, by their Keep
	Asks   []string          // what asks, the first first; "" is of no thing
	Cause  bool
	Rows   int // how many rows it was fitted to
	// Held: rows that places had when the page was opened (HeldRows): between the others there is room for a name of two lines, and it stays while somebody looks.
	Held  map[[2]int]bool
	Plan  *Plan
	CardH float64
	RoomH float64 // the tallest the card has been since the page was opened: turning to another question moves nothing
}

type opt struct {
	sc, up, dz float64
	id, place  string
	rest       bool
}

// fixedRow is ground that is something else in the home's three columns: the river's bend, the garden, the question.
func fixedRow(c, r int) bool {
	switch c {
	case 0:
		return r > 3 && r < 7
	case 1:
		return r == 6
	}
	return r > 4 && r < 8
}

func HeldRows(l *protocol.LandView) map[[2]int]bool {
	out := map[[2]int]bool{}
	for _, p := range l.Places {
		for n := range p.Rows {
			out[[2]int{p.At[0], p.At[1] + n}] = true
		}
	}
	return out
}

func round(v float64) int { return int(math.Floor(v + 0.5)) }

// New works a wide page out (scene.ts, without a phone's part).
func New(i In) *Scene {
	land, g, w, h, env, plan := i.Land, i.Pack.Geo, i.W, i.H, i.Env, i.Plan
	pack := i.Pack
	places := standing(land)
	placeOf := func(s protocol.LandSeat) *protocol.LandPlace {
		for n := range places {
			if onGround(places[n], s) {
				return &places[n]
			}
		}
		return nil
	}
	rows := 0
	for _, s := range land.Seats {
		rows = max(rows, s.At[1])
	}
	rows++
	foot := func(r int) float64 { return (g.Z0+float64(r)*g.Dz-g.Top)*g.K*g.S - g.Crop }
	tall := func(n int) float64 { return max(foot(n-1)+58, foot(6)+62) }
	fit := i.Rows
	if fit == 0 {
		fit = rows
	}
	need, fitted := tall(rows), tall(fit)
	s := min(1.35, max(min(w/1450, h/fitted), min(g.Floor/g.S, w/1450), w/2600))
	S := g.S * s
	if plan != nil {
		S = plan.S
	}
	crop := g.Crop - min(130, max(0, h-fitted*s)/s/2)
	top := g.Top + crop/(g.K*g.S)
	cx := 0.0
	if plan != nil {
		top = g.Z0 - plan.First/(g.K*S)
		if plan.Cols == 2 {
			cx = 6.9
		}
	}
	X := func(x float64) float64 { return w/2 + (x-cx)*S }
	Z := func(y float64) float64 { return top + y/(g.K*S) }
	Y := func(z float64) float64 { return (z - top) * g.K * S }
	pitch := g.Dz * g.K * S

	asking := len(i.Asks) > 0
	cardH := i.CardH
	if cardH == 0 {
		cardH = 210
	}
	roomH := max(cardH, i.RoomH)
	// More than have names at once: the things under the question make way for a
	// card taller than its open ground.
	from4, holds8 := Y(g.Z0+4*g.Dz)+1.4*S+6, Y(g.Z0+8*g.Dz)-1.9*S
	// Above twenty the home's own rows: one that no place holds is as much deeper as a second line under what stands alone takes.
	held, deep := i.Held, 0.0
	if held == nil {
		held = HeldRows(land)
	}
	if plan == nil {
		deep = 14 / (g.K * S)
	}
	twoLines := func(c, r int) bool { return plan == nil && !fixedRow(c, r) && !held[[2]int{c, r}] }
	above := func(c, r int) (d float64) {
		for q := range r {
			if twoLines(c, q) {
				d += deep
			}
		}
		return d
	}
	// The partner stands under one column and its card under the next: they go down together.
	both := max(above(1, 6), above(2, 5))
	under := func(c, r int) float64 {
		if c > 0 && r >= 7-c {
			return both + above(c, r) - above(c, 7-c)
		}
		return above(c, r)
	}
	push := 0.0
	if plan == nil && asking && math.Floor(w-24-(X(g.Me[0]+4.994*g.Me[2])+10)) >= 300 {
		push = max(0, from4-8+roomH+14-holds8)
	}
	rowZ := func(at [2]int) float64 {
		z := g.Z0 + float64(at[1])*g.Dz + under(at[0]%3, at[1])
		if at[0] == 2 && at[1] > 7 {
			z += push / (g.K * S)
		}
		return z
	}
	var laid []block
	var ends [2]float64
	blockOf := map[string]block{}
	if plan != nil {
		laid, ends = plan.blocks()
		for _, b := range laid {
			blockOf[b.k] = b
		}
	}
	none := len(land.Seats) == 0 && !asking
	const step4 = 2.8
	colX := func(b block) float64 {
		if plan.Cols == 1 {
			return -g.W / 2
		}
		return g.ColX[1+b.c]
	}
	cellAt := func(q int) float64 { return 1.6 + float64(q)*step4 }

	type seat struct{ x, z, sc, room float64 }
	planned := func(x protocol.LandSeat, p *protocol.LandPlace) (seat, bool) {
		if plan == nil {
			return seat{}, false
		}
		k := "~"
		if p != nil {
			k = Key(*p)
		}
		at := slices.Index(plan.Slots[k], x.ID)
		if at < 0 {
			return seat{}, false
		}
		if p != nil {
			b := blockOf[k]
			return seat{colX(b) + cellAt((at+1)%4), Z(b.y + float64((at+1)/4)*plan.Pitch), 1, step4*S - 6}, true
		}
		// Its spot in the row is its own, however many stand beside it: the first in the middle.
		b := blockOf["~"+itoa(at/3)]
		return seat{colX(b) + []float64{5.8, 1.95, 9.65}[at%3], Z(b.y), 1, 3.85*S - 8}, true
	}
	isAuto := func(p *protocol.LandPlace) bool { return p != nil && p.Kind == "auto" }
	seatAt := func(x protocol.LandSeat, p *protocol.LandPlace) seat {
		if own, ok := planned(x, p); ok {
			return own
		}
		ax, az := g.ColX[x.At[0]%3], rowZ(x.At)
		if isAuto(p) {
			z := az + 0.75
			if x.I < 4 {
				z = az - 1.5
			}
			return seat{x: ax + 4.75 + float64(x.I%4)*1.93, z: z, sc: 0.46}
		}
		if p == nil {
			sc := 1.0
			if S < g.Floor-0.5 {
				sc = 0.85
			}
			return seat{x: ax + g.Lone[x.I%3], z: az, sc: sc}
		}
		return seat{x: ax + g.Cell[x.I%4], z: az + float64((x.I*7+x.At[1]*3)%3-1)*0.05, sc: 1}
	}

	out := &Scene{S: S, Boxes: map[string]Box{}, Tiny: plan == nil && S < 24}
	out.Way = func(from, to Point) []Point {
		u := S * g.K
		low := to.Y - 2.1*u
		if plan == nil && from.X < X(-8.4) { // the river lies between: only its last steps
			return []Point{{to.X + 5.5*S, low}, {to.X + 1.5*S, low}, to}
		}
		if from.Y > low-u {
			return []Point{from, to}
		}
		lane := X(7)
		if plan != nil && plan.Cols == 1 {
			lane = X(-g.W/2 + 0.3)
		} else if from.X < X(6) {
			if lane = X(-5.5); plan != nil {
				lane = X(-4.6)
			}
		}
		way := []Point{from, {from.X, from.Y + 1.35*u}, {lane, from.Y + 1.6*u}, {lane, low}}
		if math.Abs(lane-to.X) > 3*S {
			way = append(way, Point{to.X + math.Copysign(1.5*S, lane-to.X), low})
		}
		return append(way, to)
	}
	draw := func(key string, e *Entry, layer int, x, zz float64, o opt) {
		if e == nil {
			return
		}
		sc := o.sc
		if sc == 0 {
			sc = 1
		}
		out.Sprites = append(out.Sprites, Sprite{Key: key, Layer: layer, E: e, Box: Box{X(x) + e.X*S*sc, Y(zz) - o.up*g.C*S + e.Y*S*sc, e.W * S * sc, e.H * S * sc}, Z: round((zz + 1000 + o.dz) * 100), ID: o.id, Place: o.place, Rest: o.rest, Foot: Y(zz)})
	}
	stand := func(key, name string, x, zz float64, o opt, layer int) {
		p, so, sl := pack.Pieces[name][env], o, LayerShade
		if layer == LayerGround {
			so.dz, sl = o.dz-900, LayerGround
		}
		draw(key+"/shade", p.Shade, sl, x, zz, so)
		draw(key+"/body", p.Body, layer, x, zz, o)
	}
	plate := func(p protocol.LandPlace, x, zz float64, n int, long float64) {
		key, ground := Key(p), p.Ground
		if !slices.Contains(pack.Grounds, ground) {
			ground = pack.Grounds[hash(key)%len(pack.Grounds)]
		}
		one := func(part, piece string, at float64, rank int) {
			e := pack.Pieces["g/"+ground+"/"+piece][env]
			draw("plot/"+key+"/"+part+"/shade", e.Shade, LayerGround, x, at, opt{dz: -900, place: key})
			draw("plot/"+key+"/"+part+"/body", e.Body, LayerGround, x, at, opt{dz: -zz - at - 60 - float64(rank)*0.05, place: key})
		}
		one("T", "T", zz, 0)
		for q := 0; q < n-1; q++ {
			one("M"+itoa(q), "M", zz+min(float64(q)*g.Dz, long-g.Dz), q+1)
		}
		one("E", "E", zz+long, n)
	}
	markName := func(p protocol.LandPlace) string {
		if p.Kind == "auto" {
			return "mill/1"
		}
		if p.Mark != "" && pack.has("mark/"+p.Mark) {
			return "mark/" + p.Mark
		}
		return "mark/" + pack.Marks[hash(Key(p))%len(pack.Marks)]
	}
	bubbles := []Bubble{}
	auto := func(key, keep, name string, x, zz, sc float64, place string) {
		st := i.Autos[keep]
		own, drawn := "mill/lit", name
		if st == "needs_you" {
			own = "mill/ask"
		}
		if st != "" && pack.has(own) {
			drawn = own
		}
		stand(key, drawn, x, zz, opt{sc: sc, place: place, rest: st == ""}, LayerBody)
		if st == "" {
			return
		}
		if drawn == name {
			hand := "c/lamp"
			if st == "needs_you" {
				hand = "c/ask"
			}
			stand(key+"/"+st, hand, x, zz, opt{sc: min(1, sc/0.5*0.72), dz: 0.5, place: place}, LayerBody)
		}
		if st == "needs_you" {
			y := -2.0
			if e := pack.body(drawn, env); e != nil {
				y = e.Y
			}
			bubbles = append(bubbles, Bubble{"auto:" + keep, X(x), Y(zz) + y*S*sc, 24})
		}
	}
	signY := func(zz float64) float64 { return Y(zz) + 0.2*S + 1 }
	var card *Card
	pinned, room := false, 384.0
	partner := func(mx, mz, msc float64) {
		from, who := len(out.Sprites), "rest"
		if asking {
			who = "me"
		}
		stand(who, who, mx, mz, opt{sc: msc}, LayerBody)
		if asking {
			if at := slices.IndexFunc(land.Seats, func(x protocol.LandSeat) bool { return x.ID == i.Asks[0] }); at >= 0 {
				held := land.Seats[at]
				draw("held/"+held.ID, pack.body(pack.ThingPiece(held.Look), env), LayerBody, mx+3.05*msc, mz+1.5*msc, opt{up: 3.1 * msc, sc: 1.62 * msc})
			}
		}
		if !pinned {
			return
		}
		r := 26.0
		if h < 620 {
			r *= 0.7
		}
		r /= S * msc
		for _, x := range out.Sprites[from:] {
			if x.Layer == LayerBody {
				x.Box = Box{(x.X-X(mx))*r + 78, (x.Y-Y(mz))*r + 14, x.W * r, x.H * r}
				out.Peek = append(out.Peek, x)
			}
		}
		out.Sprites = out.Sprites[:from]
	}
	woods := pack.Woods
	if len(woods) == 0 {
		woods = []string{"1", "2", "3"}
	}
	wood := func(key string, n int, x, zz float64) {
		name := woods[n%len(woods)]
		if !strings.Contains(name, "/") {
			name = "wood/" + name
		}
		stand(key, name, x, zz, opt{}, LayerGround)
	}
	gardenAt, causeAt := [3]float64{g.Garden[0], g.Garden[1] + above(0, 4), 1}, [3]float64{g.Isle[0], g.Isle[1] + 0.1, 1}
	bottom := 0.0
	beds := -1
	for _, x := range land.Garden {
		beds = max(beds, x.I)
	}

	for _, p := range places {
		key := Key(p)
		b, own := blockOf[key]
		if own {
			x, zz, long, cell := colX(b), Z(b.y), float64(b.rows-1)*plan.Pitch/(g.K*S), step4*S
			mid := X(x + cellAt(0))
			plate(p, x+g.W/2, zz, 1+int(math.Ceil(long/g.Dz-0.01)), long)
			if e := pack.body(markName(p), env); e != nil {
				at := zz + (0.2-(e.Y+e.H)*0.8)/g.K
				if p.Kind == "auto" {
					auto("mark/"+key, p.ID, markName(p), x+cellAt(0), at, 0.8, key)
				} else {
					stand("mark/"+key, markName(p), x+cellAt(0), at, opt{sc: 0.8, place: key}, LayerBody)
				}
			}
			out.Signs = append(out.Signs, Sign{key, max(4, mid-cell*0.62-4), mid + cell*0.8, mid, signY(zz), true})
			out.Boxes[key] = Box{X(x), b.y - 2.1*S, g.W * S, b.end - b.y + 2.1*S}
			continue
		}
		ax, az := g.ColX[p.At[0]%3], rowZ(p.At)
		plate(p, ax+g.W/2, az, p.Rows, float64(p.Rows-1)*g.Dz)
		mx, right := 1.75, 3.5
		if p.Kind == "auto" {
			mx, right = 1.9, 3.75
		}
		if e := pack.body(markName(p), env); e != nil {
			sc := min(0.84, (pitch-27-7)/(e.H*S))
			at := az + (0.2-(e.Y+e.H)*sc)/g.K
			if sc > 0 && p.Kind == "auto" {
				auto("mark/"+key, p.ID, markName(p), ax+mx, at, sc, key)
			} else if sc > 0 {
				stand("mark/"+key, markName(p), ax+mx, at, opt{sc: sc, place: key}, LayerBody)
			}
		}
		under := p.Rows > 1 && !slices.ContainsFunc(land.Seats, func(x protocol.LandSeat) bool { return onGround(p, x) && x.At[1] == p.At[1]+1 && x.I == 0 })
		out.Signs = append(out.Signs, Sign{key, max(4, X(ax-2.1)), X(ax + right), X(ax + 1.75), signY(az), under || p.Kind == "auto"})
		out.Boxes[key] = Box{X(ax), Y(az) - 2.1*S, g.W * S, float64(p.Rows-1)*pitch + 3.35*S}
	}
	if none {
		y, name, sc := h*0.5, "rest", min(62, h/11)
		if _, ok := pack.Pieces["scene/rest"][env]; ok {
			name, sc = "scene/rest", min(62, h/9)
		}
		stand("rest", name, cx, Z(y), opt{sc: sc / S}, LayerBody)
		below := 1.0
		if e := pack.body(name, env); e != nil {
			below = e.Y + e.H
		}
		out.Empty, bottom = y+below*sc+8, h // on open ground, under all of the picture
	}
	if plan != nil {
		u, one := low(S), plan.Cols == 1
		left, lane := 24.0, w-48
		if !one {
			left, lane = X(g.ColX[1]), g.W*S
		}
		y, under := ends[0], 0.0
		gw := 13.3
		if beds < 3 {
			gw = 8.8
		} else if beds < 5 {
			gw = 10.6
		}
		if i.Cause {
			causeAt = [3]float64{(left+2.3*u-w/2)/S + cx, Z(y + 3.4*u), u / S}
			y += 4 * u
		}
		if beds >= 0 {
			beside := !one || !asking || w-48-632 > gw*24
			wide, most := lane, 30.0
			if beside {
				most = 40
				if one && asking {
					wide = w - 48 - 632
				}
			}
			gu := min(u, wide/gw, most)
			gy := y
			if !beside { // no room beside the question: under it
				gy = max(y+4, h-roomH-28-3.9*gu) + roomH + 28
			}
			gy = max(gy+2*gu, h-1.9*gu-14)
			gardenAt = [3]float64{(left+gw/2*gu-w/2)/S + cx, Z(gy), gu / S}
			y = gy + 1.9*gu + 10
			if !beside {
				under = 3.9*gu + 10
			}
		}
		right := 0
		if plan.Cols == 2 {
			right = 1
		}
		cardTop := max(ends[right]+4, h-cardH-28-under)
		if asking && cardTop+cardH+14 > h && ends[right] < h {
			pinned = true
			partner(0, 0, 1)
			y = max(y, ends[right]+cardH+40)
		} else if asking {
			mu := min(28, u)
			mx := 0.0
			if one {
				mx = max(40, w-24-384-5.3*mu-2.4*mu) + 2.2*mu
			} else {
				mx = min(X(g.ColX[2])+1.9*mu, max(X(g.ColX[2])-1.6*mu, w-24-384-8-5.4*mu))
			}
			my, x := cardTop+min(cardH, 220)-26, mx+5.4*mu+8
			partner((mx-w/2)/S+cx, Z(my), mu/S)
			card = &Card{X: x, Y: cardTop, W: min(384, w-24-x)}
			y = max(y, cardTop+cardH+28+under)
		} else if !none {
			my := max(ends[right]+96, h-40)
			partner((w-120-w/2)/S+cx, Z(my), 27/S)
			y = max(y, my+36)
		}
		bottom = max(bottom, y)
		for c := 0; c < plan.Cols && !none; c++ { // trees where nothing stands
			from, to := ends[c]+1.6*S, h
			if c == right {
				to = h - 130 - S
				if asking {
					to = cardTop - S
				}
			} else if i.Cause {
				to = Y(causeAt[1]) - 4*u
			} else if beds >= 0 {
				to = Y(gardenAt[1]) - 4*u
			}
			for q, yy := 0, from; yy < to; q, yy = q+1, yy+2.7*S {
				if q%2 == 0 {
					x := -g.W / 2
					if !one {
						x = g.ColX[1+c]
					}
					wood("wood/"+itoa(c)+","+itoa(q), c+q*2, x+g.W/2+float64(hash(itoa(c)+itoa(q))%5-2)*0.9, Z(yy))
				}
			}
		}
	} else {
		mx, mz, msc := g.Me[0], g.Me[1]+both, g.Me[2]
		right := X(mx+3.05*msc+1.2*1.62*msc) + 10
		room = math.Floor(w - 24 - right)
		pinned = asking && room < 300
		if !none {
			partner(mx, mz, msc)
		}
		for c := range 3 {
			for r := range max(8, rows) {
				own := (c == 0 && r > 3 && r < 7) || (c == 1 && r == 6) || (c == 2 && r > 4 && r < 8 && asking)
				if own || slices.ContainsFunc(land.Seats, func(x protocol.LandSeat) bool { return placeOf(x) == nil && x.At == [2]int{c, r} }) ||
					slices.ContainsFunc(places, func(p protocol.LandPlace) bool { return p.At[0] == c && r >= p.At[1] && r < p.At[1]+p.Rows }) {
					continue
				}
				if hash(itoa(c)+itoa(r))%2 == 1 {
					wood("wood/"+itoa(c)+","+itoa(r), c+r*2, g.ColX[c]+g.W/2, rowZ([2]int{c, r}))
				}
			}
		}
	}
	if i.Cause {
		stand("cause", "cause", causeAt[0], causeAt[1], opt{sc: causeAt[2]}, LayerBody)
	}

	// On the meadow a name reaches to the middle between two of them.
	free := func(x protocol.LandSeat, at float64) (l, r float64) {
		c, me := g.ColX[x.At[0]%3], x.I%3
		l, r = c-1.2, c+g.W+1
		before, after := -1, 3
		for _, o := range land.Seats {
			if o.ID != x.ID && o.At == x.At {
				if k := o.I % 3; k < me {
					before = max(before, k)
				} else if k > me {
					after = min(after, k)
				}
			}
		}
		if before >= 0 {
			l = (at + c + g.Lone[before]) / 2
		}
		if after < 3 {
			r = (at + c + g.Lone[after]) / 2
		}
		return max(6, X(l)+3), min(w-6, X(r)-3)
	}
	thing := func(x protocol.LandSeat, p *protocol.LandPlace) {
		t := i.Things[x.ID]
		if t == nil {
			return
		}
		lit := t.State == "working" || t.State == "needs_you"
		rest := !lit && t.State != "failed"
		name, a, key := pack.ThingPiece(x.Look), seatAt(x, p), ""
		if p != nil {
			key = Key(*p)
		}
		o := opt{id: x.ID, place: key, sc: a.sc, rest: rest}
		e := pack.body(name, env)
		words, isPlanned := planned(x, p)
		small := isAuto(p) && !isPlanned
		if p == nil {
			po := o
			po.rest, po.dz = false, -50
			stand(x.ID+"/pad", "pad/~", a.x, a.z, po, LayerGround)
		}
		stand(x.ID+"/t", name, a.x, a.z, o, LayerBody)
		if rest {
			draw(x.ID+"/shut", pack.body(name+"-rest", env), LayerBody, a.x, a.z+0.01, o)
		}
		if lit {
			l := pack.Pieces[name+"-lit"][env]
			draw(x.ID+"/lit", l.Body, LayerBody, a.x, a.z+0.01, o)
			if env == "night" && !small {
				draw(x.ID+"/glow", l.Shade, LayerShade, a.x, a.z, o)
			}
		}
		by := func(n string, dz float64, flat bool) {
			up := 0.0
			if c := pack.body("c/"+n, env); c != nil && !flat {
				up = max(0, c.Y+c.H-0.27)
			}
			bo := o
			bo.dz = dz + up/g.K
			stand(x.ID+"/"+n, "c/"+n, a.x, a.z-up/g.K, bo, LayerBody)
		}
		if !small {
			switch t.State {
			case "working":
				by("stack", -0.4, false)
				by("smoke", -0.3, true)
				by("lamp", 0.2, false)
				by([]string{"hammer", "paint", "read", "carry"}[hash(x.ID)%4], 0.4, false)
			case "needs_you":
				by("ask", 0.7, false)
			case "stopped", "failed":
				by("stop", 0.4, false)
			}
		}
		u, mx, my := S*a.sc, X(a.x), Y(a.z)
		ey, eh := -1.7, 0.0
		if e != nil {
			ey, eh = e.Y, (e.Y+e.H)*u
		}
		footY := my + eh + 2
		if t.State == "needs_you" && !isPlanned && p != nil {
			bubbles = append(bubbles, Bubble{x.ID, mx, my + ey*u, 28})
		}
		sp := Spot{Kind: "thing", ID: x.ID, Mid: mx, Place: key, Lone: p == nil}
		if isPlanned {
			sp.Foot, sp.Room, sp.Named = max(footY, my+0.3*u), words.room, "name"
			if plan.Line {
				sp.Named = "line"
			}
			sp.Box = Box{mx - words.room/2, my - 1.75*u, words.room, sp.Foot - my + 1.75*u + plan.Words}
			out.Spots = append(out.Spots, sp)
			return
		}
		sp.Box, sp.Foot = Box{mx - 1.15*u, my - 1.75*u, 2.3 * u, 2.3 * u}, footY
		if !small {
			sp.Foot = max(footY, my+0.3*u)
		}
		switch {
		case small:
			sp.Room = 1.93*S - 6
		case p != nil:
			sp.Room = 2.6*S - 6
		default:
			sp.Left, sp.Right = free(x, a.x)
			sp.Two = twoLines(x.At[0]%3, x.At[1])
			sp.Room = sp.Right - sp.Left
		}
		out.Spots = append(out.Spots, sp)
	}
	for n := range places {
		p := &places[n]
		key := Key(*p)
		if b, ok := blockOf[key]; ok {
			sign := out.Signs[slices.IndexFunc(out.Signs, func(x Sign) bool { return x.Place == key })]
			left := max(4, sign.Mid-step4*S/2-4)
			out.Spots = append(out.Spots, Spot{Kind: "place", ID: key, Box: Box{left, b.y - 2.1*S, sign.Mid + step4*S/2 - 3 - left, 2.1*S + plan.Words}, Foot: sign.Y, Mid: sign.Mid, Place: key})
		} else {
			ax, az := g.ColX[p.At[0]%3], rowZ(p.At)
			out.Spots = append(out.Spots, Spot{Kind: "place", ID: key, Box: Box{X(ax), Y(az) - 2*S, 3.4 * S, pitch - 4}, Foot: signY(az), Mid: X(ax + 1.75), Place: key})
		}
		for _, x := range land.Seats {
			if onGround(*p, x) {
				thing(x, p)
			}
		}
	}
	for _, x := range land.Seats {
		if placeOf(x) == nil {
			thing(x, nil)
		}
	}

	across := max(4, int(math.Floor((w-380)/(1.75*S))))
	last := 0
	for _, x := range land.Slope {
		last = max(last, x.I)
	}
	millX := (w/2-44)/S - 1.75*float64(min(across-1, last))
	oneCol := plan != nil && plan.Cols == 1
	for _, x := range land.Slope {
		at, more := g.Slope[x.I%len(g.Slope)], float64(x.I/len(g.Slope))
		sx, sz, sc := at[0]+more*0.9, at[1]-more*2.3, 0.5
		if oneCol {
			sx, sz = millX+float64(x.I%across)*1.75, -12.7-float64(x.I/across)*1.2
		}
		if i.Autos[x.Keep] != "" {
			sc *= 1.15
		}
		auto("auto/"+x.Keep, x.Keep, "mill/"+itoa(x.I%4), sx, sz, sc, "")
		u := max(44, 1.4*S)
		out.Spots = append(out.Spots, Spot{Kind: "auto", ID: x.Keep, Box: Box{X(sx) - u/2, Y(sz) - 0.4*S - u/2, u, u}, Foot: Y(sz) + 6, Mid: X(sx), Room: 240})
	}
	if len(land.Slope) > 0 {
		x := g.Slope[0][0]
		if oneCol {
			x = millX
		}
		out.Autos = Point{X(x - 0.95), Y(g.Slope[0][1]) - 0.55*g.C*S}
	}
	if i.Cause {
		if plan != nil {
			out.Cause = Point{X(causeAt[0]) + 1.6*low(S) + 120, Y(causeAt[1]) - 34}
		} else {
			out.Cause = Point{X(causeAt[0] + 0.55), Y(causeAt[1] + 1.15)}
		}
	}
	if beds >= 0 {
		n := "9"
		if beds < 3 {
			n = "3"
		} else if beds < 5 {
			n = "5"
		}
		stand("garden", "garden/"+n, gardenAt[0], gardenAt[1], opt{sc: gardenAt[2]}, LayerGround)
	}
	for _, x := range land.Garden {
		b, f := g.Bed[x.I%len(g.Bed)], gardenAt[2]
		px, pz := gardenAt[0]+(b[0]-g.Garden[0])*f, gardenAt[1]+(b[1]-g.Garden[1])*f
		stand(x.ID+"/t", pack.ThingPiece(x.Look), px, pz, opt{id: x.ID, sc: 0.84 * f}, LayerBody)
		u := 0.84 * S * f
		out.Spots = append(out.Spots, Spot{Kind: "thing", ID: x.ID, Done: true, Box: Box{X(px) - u, Y(pz) - 1.75*u, 2 * u, 2.1 * u}, Foot: Y(pz) + 0.3*u, Mid: X(px), Room: 200})
	}

	for _, b := range bubbles { // as large as the open air over it
		air := 34.0
		for _, x := range out.Sprites {
			if x.Layer != LayerBody || strings.Contains(x.Key, "/smoke") || strings.Contains(x.Key, "/lit") || x.ID == b.ID || strings.Contains(x.Key, b.ID) {
				continue
			}
			if x.X < b.X+17 && x.X+x.W > b.X-17 && x.Y+x.H <= b.Y+26 && x.Y+x.H > b.Y-42 {
				air = min(air, b.Y-(x.Y+x.H)-5)
			}
		}
		if b.Size = min(b.Size, math.Floor(air/1.36)); b.Size >= 14 {
			out.Bubbles = append(out.Bubbles, b)
		}
	}

	if card != nil {
		out.Card = *card
	} else {
		cw := min(384, room)
		if pinned {
			cw = min(384, w-48)
		}
		out.Card = Card{X: w - cw - 24 - max(0, (w-40*S)/2-220), W: cw, Pinned: pinned}
		if asking && !pinned {
			out.Card.Y = from4 + both*g.K*S + max(-8, (holds8-from4-cardH)/2)
		}
	}
	clear := 0.0
	if asking && pinned {
		clear = cardH + 60
	}
	if plan != nil {
		out.Height = max(h, bottom)
	} else {
		deepest := 0.0
		for c := range 3 {
			deepest = max(deepest, under(c, max(rows, 7)))
		}
		out.Height = max(h, need*s+(g.Crop-crop)*s+clear+push+deepest*g.K*S)
	}

	gs, cut := S/g.S, crop*S/g.S
	if plan != nil {
		cut = (top - g.Top) * g.K * S
	}
	tile := func(t Ground, y float64) {
		out.Tiles = append(out.Tiles, Tile{t.File(env), Box{(w-t.W*gs)/2 - cx*S, y*gs - cut, t.W * gs, t.H * gs}})
	}
	t0, t1 := pack.Ground["wide"], pack.Ground["more"]
	tile(t0, 0)
	for y := t0.H - 160; y*gs-cut < out.Height; y += t1.H - 160 {
		tile(t1, y)
	}
	if n, ok := pack.Ground["near"]; ok && plan != nil && S > 45 && n.S > 0 {
		x, y, u := 0.0, g.Top, S/n.S
		if n.CX != nil {
			x = *n.CX
		}
		if n.Top != nil {
			y = *n.Top
		}
		out.Tiles = append(out.Tiles, Tile{n.File(env), Box{X(x) - n.W*u/2, Y(y), n.W * u, n.H * u}})
	}
	return out
}

// Cam is how the whole land is moved, going near a place.
type Cam struct{ X, Y, K float64 }

// CamFor frames a place, scroll being how far down the page is.
func CamFor(b Box, S, w, h, scroll float64, auto bool) Cam {
	lo, hi := 61/S, 90/S
	if auto {
		lo, hi = 82/S, 112/S
	}
	k := max(lo, min(hi, (w-60)/b.W, (h-116)/b.H))
	at := func(from, len, size, a, z float64) float64 {
		if len*k <= size-a-z {
			return a + (size-a-z-len*k)/2 - from*k
		}
		return a - from*k
	}
	return Cam{at(b.X, b.W, w, 14, 14), scroll + at(b.Y, b.H, h, 92, 20), k}
}
