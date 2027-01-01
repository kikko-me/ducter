package views

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/land"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// The land's moments (D1291), as the web's moments.ts has them: the page stands
// as it should before anything moves, one thing plays at a time, one line says
// the rest, and a press or a scroll ends what plays.

type landNew struct{ kind, id, name string } // ask, done, come

// landPlay is what plays: worked out once, drawn by the clock.
type landPlay struct {
	kind  string // ask, done
	id    string
	at    time.Time
	long  time.Duration
	was   land.Sprite
	rest  *land.Sprite // where the partner rested
	way   landWayAlong
	stop  float64 // how far along it goes before it is out of sight
	seen  bool    // the garden is in sight
	hops  int
	bend  land.Point
	scale float64
}

type landMoments struct {
	knew   map[string]string // how each thing stood when last looked at
	left   time.Time         // since when nobody looked
	asked  bool
	play   *landPlay
	rest   []landNew // what came while one played
	last   time.Time // when the last one ended
	hand   time.Time // when the page was last touched
	rollY  float32
	said   string
	saidAt time.Time
	saidTo time.Time
	dusk   time.Time // the light goes
	dawn   time.Time // and comes back
}

const (
	landAway   = 5 * time.Minute
	landBreath = 8 * time.Second
	landBusy   = 1500 * time.Millisecond
	landTake   = 620.0 // ms: the hop before it is carried off
	landCardAt = 1380 * time.Millisecond
)

func landLooks(list []protocol.ThingView) map[string]string {
	out := map[string]string{}
	for i := range list {
		out[list[i].ID] = list[i].State
	}
	return out
}

// landHappened is what changed between two looks. An Auto is there for its
// questions alone.
func landHappened(was map[string]string, list []protocol.ThingView) (out []landNew) {
	for i := range list {
		x := &list[i]
		before, known := was[x.ID]
		switch {
		case known && before == x.State:
		case x.State == "needs_you":
			out = append(out, landNew{"ask", x.ID, x.Name})
		case x.Auto != "":
		case x.State == "done":
			out = append(out, landNew{"done", x.ID, x.Name})
		case !known:
			out = append(out, landNew{"come", x.ID, x.Name})
		}
	}
	return
}

// landTold is one line for all of it; questions by themselves are said by their card.
func (a *App) landTold(l []landNew, away bool) string {
	by, at := map[string][]landNew{}, map[string]int{}
	all := []landNew{}
	for _, x := range l {
		if i, ok := at[x.id]; ok {
			all[i] = x
			continue
		}
		at[x.id] = len(all)
		all = append(all, x)
	}
	for _, x := range all {
		by[x.kind] = append(by[x.kind], x)
	}
	if !away && len(by["ask"]) == len(all) {
		return ""
	}
	parts := []string{}
	for _, k := range []string{"done", "come", "ask"} {
		switch n := len(by[k]); {
		case n == 1:
			parts = append(parts, a.L.T("land.told."+k, by[k][0].name))
		case n > 1:
			parts = append(parts, strings.ReplaceAll(a.L.T("land.told."+k+"s", strconv.Itoa(n)), " ", "\u00a0"))
		}
	}
	said := strings.Join(parts, a.L.T("land.told.and"))
	if said != "" && away {
		return a.L.T("land.told.away", said)
	}
	return said
}

// What this Mac last saw: ids and states, never a name.
type landSeen struct {
	At   time.Time         `json:"at"`
	Seen map[string]string `json:"seen"`
}

func (a *App) landSeenFile() string {
	if d := a.landDir(); d != "" {
		return filepath.Join(d, "seen.json")
	}
	return ""
}

func (a *App) landKeepSeen(at time.Time) {
	f, knew := a.landSeenFile(), a.land.m.knew
	if f == "" || knew == nil {
		return
	}
	if b, err := json.Marshal(landSeen{At: at, Seen: knew}); err == nil && os.MkdirAll(filepath.Dir(f), 0o700) == nil {
		_ = os.WriteFile(f, b, 0o600)
	}
}

// landNews looks at what changed since the last look, once the page stands whole.
func (a *App) landNews(c *ui.Context, asks []landAsk) {
	l := &a.land
	m, now := &l.m, c.Now()
	if m.play != nil && now.Sub(m.play.at) >= m.play.long {
		a.landStop(c, now)
	}
	if m.play != nil {
		c.After(m.play.long - now.Sub(m.play.at))
	}
	if !l.whole || !m.dusk.IsZero() || a.linkWords() != "" || c.WindowHidden() {
		return
	}
	if len(asks) > 0 && l.near == "" && l.cardOf != asks[0].key && l.task.id == "" {
		return // its card is measured first: where all stands depends on it
	}
	was := l.before
	l.before = l.scene
	list := a.S.OnHand.Things.List
	before, first := m.knew, m.knew == nil
	left := m.left
	if first {
		if f := a.landSeenFile(); f != "" {
			var x landSeen
			if b, err := os.ReadFile(f); err == nil && json.Unmarshal(b, &x) == nil && x.Seen != nil {
				before, left = x.Seen, x.At
			}
		}
	}
	had := m.asked
	m.asked, m.knew, m.left = len(asks) > 0, landLooks(list), time.Time{}
	if before == nil {
		a.landKeepSeen(now)
		return
	}
	news := landHappened(before, list)
	if first || len(news) > 0 {
		a.landKeepSeen(now)
	}
	if len(news) == 0 {
		return
	}
	if !left.IsZero() {
		a.landSay(c, news, 6*time.Second, now.Sub(left) > landAway)
		return
	}
	still, s := c.Preferences().ReduceMotion, l.scene
	calm := !still && l.task.id == "" && was != nil && l.near == "" && l.since.Add(landWay).Before(now)
	if q := landFirst(news, asks); calm && !had && q != "" && !s.Card.Pinned {
		a.landEnd()
		m.play = &landPlay{kind: "ask", id: q, at: now, long: landCardAt + 380*time.Millisecond, rest: landFind(was, "rest/body")}
		if x := landFind(was, q+"/t/body"); x != nil {
			m.play.was = *x
		}
	} else if m.play != nil {
		m.rest = append(m.rest, news...)
		return
	} else if calm && now.Sub(m.hand) > landBusy && now.Sub(m.last) > landBreath {
		for _, x := range news {
			if x.kind == "done" {
				if m.play = l.walk(was, x.id, now); m.play != nil {
					break
				}
			}
		}
	}
	if m.play != nil {
		c.After(m.play.long)
	}
	ms := 2600 * time.Millisecond
	if len(news) > 1 {
		ms = 3600 * time.Millisecond
	}
	a.landSay(c, news, ms, false)
}

func landFirst(news []landNew, asks []landAsk) string {
	if len(asks) > 0 && asks[0].id != "" && slices.ContainsFunc(news, func(x landNew) bool { return x.kind == "ask" && x.id == asks[0].id }) {
		return asks[0].id
	}
	return ""
}

func landFind(s *land.Scene, key string) *land.Sprite {
	if s != nil {
		for i := range s.Sprites {
			if s.Sprites[i].Key == key {
				return &s.Sprites[i]
			}
		}
	}
	return nil
}

func (a *App) landSay(c *ui.Context, l []landNew, long time.Duration, away bool) {
	if said := a.landTold(l, away); said != "" {
		m := &a.land.m
		m.said, m.saidAt, m.saidTo = said, c.Now(), c.Now().Add(long)
		c.Announce(said)
	}
}

// landEnd: what plays is at its end, and nothing is said of it.
func (a *App) landEnd() { a.land.m.play = nil }

// landStop ends what plays, and says what came meanwhile.
func (a *App) landStop(c *ui.Context, now time.Time) {
	m := &a.land.m
	if m.play == nil {
		return
	}
	a.landEnd()
	m.last = now
	if len(m.rest) > 0 {
		a.landSay(c, m.rest, 3600*time.Millisecond, false)
		m.rest = nil
	}
}

// landHand: a press or a scroll comes before anything that plays.
func (a *App) landHand(c *ui.Context, pressed bool) {
	l := &a.land
	if pressed || absf(l.roll.Y-l.m.rollY) > 0.5 {
		l.m.hand, l.m.rollY = c.Now(), l.roll.Y
		a.landStop(c, c.Now())
	}
}

// ---------- the walk to the garden

type landWayAlong struct {
	q    []land.Point
	l    []float64
	long float64
}

func landAlong(way []land.Point) landWayAlong {
	q := way
	for range 2 { // rounded at its corners
		r := []land.Point{q[0]}
		for n := 1; n < len(q); n++ {
			a, b := q[n-1], q[n]
			r = append(r, land.Point{X: a.X*0.78 + b.X*0.22, Y: a.Y*0.78 + b.Y*0.22}, land.Point{X: a.X*0.22 + b.X*0.78, Y: a.Y*0.22 + b.Y*0.78})
		}
		q = append(r, q[len(q)-1])
	}
	l := []float64{0}
	for n := 1; n < len(q); n++ {
		l = append(l, l[n-1]+math.Hypot(q[n].X-q[n-1].X, q[n].Y-q[n-1].Y))
	}
	return landWayAlong{q, l, l[len(l)-1]}
}

// at is where a share of the way is, from its end.
func (w landWayAlong) at(e float64) land.Point {
	n := 1
	for n < len(w.l)-1 && w.l[n] < e*w.long {
		n++
	}
	a, b, end := w.q[n-1], w.q[n], w.q[len(w.q)-1]
	t := (e*w.long - w.l[n-1]) / max(1e-6, w.l[n]-w.l[n-1])
	return land.Point{X: a.X + (b.X-a.X)*t - end.X, Y: a.Y + (b.Y-a.Y)*t - end.Y}
}

func landInOut(t float64) float64 {
	if t < 0.5 {
		return 2 * t * t
	}
	return 1 - (2-2*t)*(2-2*t)/2
}

func (l *landState) walk(before *land.Scene, id string, now time.Time) *landPlay {
	key := id + "/t/body"
	was, to := landFind(before, key), landFind(l.scene, key)
	if was == nil || to == nil {
		return nil
	}
	S, top := l.scene.S, float64(l.roll.Y)
	foot, from := land.Point{X: to.X + to.W/2, Y: to.Y + to.H}, land.Point{X: was.X + was.W/2, Y: was.Y + was.H}
	seen := func(y float64) bool { return y > top-2*S && y < top+float64(l.h)+2*S }
	if !seen(from.Y) {
		return nil // nobody sees it start
	}
	p := &landPlay{kind: "done", id: id, at: now, was: *was, way: landAlong(l.scene.Way(from, foot)), stop: 1, seen: seen(foot.Y), scale: was.W / to.W}
	if !p.seen { // it walks off towards the garden
		for e := 0.02; e < 1; e += 0.02 {
			if !seen(foot.Y + p.way.at(e).Y) {
				p.stop = e
				break
			}
		}
	}
	a := p.way.at(0)
	p.bend = land.Point{X: was.X - to.X - a.X, Y: was.Y - to.Y - a.Y}
	p.hops = int(max(5, min(18, math.Round(p.way.long*p.stop/(S*1.75)))))
	p.long = time.Duration(landTake+float64(p.hops)*168) * time.Millisecond
	if p.seen {
		p.long += 1900 * time.Millisecond
	}
	return p
}

// ---------- drawn by the clock

type landPose struct {
	at, x, y, rot, sx, sy, a float64 // at: a share of its time; a: how much of it is seen
}

func landKeys(f float64, k ...landPose) landPose {
	if f <= k[0].at {
		return k[0]
	}
	for i := 1; i < len(k); i++ {
		if f <= k[i].at {
			p, q := k[i-1], k[i]
			t := (f - p.at) / max(1e-6, q.at-p.at)
			mix := func(a, b float64) float64 { return a + (b-a)*t }
			return landPose{f, mix(p.x, q.x), mix(p.y, q.y), mix(p.rot, q.rot), mix(p.sx, q.sx), mix(p.sy, q.sy), mix(p.a, q.a)}
		}
	}
	return k[len(k)-1]
}

var landStands = landPose{sx: 1, sy: 1, a: 1}

func (l *landState) walks(p *landPlay, ms float64, S float64) landPose {
	k, walked := p.scale, landTake+float64(p.hops)*168
	dx, dy := p.was.X-l.toOf(p).X, p.was.Y-l.toOf(p).Y
	if ms < landTake*0.8 {
		return landKeys(ms/landTake, landPose{0, dx, dy, 0, k, k, 1}, landPose{0.1, dx, dy, 0, k * 1.07, k * 0.9, 1}, landPose{0.2, dx, dy - S*0.75, -5, k * 0.97, k * 1.06, 1},
			landPose{0.33, dx, dy, 0, k * 1.05, k * 0.94, 1}, landPose{0.42, dx, dy, 0, k, k, 1}, landPose{0.8, dx, dy, 0, k, k, 1})
	}
	if ms >= walked {
		if !p.seen {
			return landPose{} // it is out of sight
		}
		up := l.hop(p, 1, S*0.36)
		return landKeys(ms-walked, up, landPose{150, 0, 0, 0, 1.08, 0.9, 1}, landPose{260, 0, 0, 0, 1, 1, 1})
	}
	up := S * 0.36 * min(1, (ms-landTake*0.8)/(landTake*0.2))
	return l.hop(p, max(0, ms-landTake)/(walked-landTake), up)
}

func (l *landState) toOf(p *landPlay) land.Sprite {
	if x := landFind(l.scene, p.id+"/t/body"); x != nil {
		return *x
	}
	return p.was
}

func (l *landState) hop(p *landPlay, t, lift float64) landPose {
	e := landInOut(t)
	f := math.Mod(t*float64(p.hops), 1)
	hop, soft := math.Sin(f*math.Pi), 0.0
	if f < 0.12 || f > 0.9 {
		soft = 0.035
	}
	at, left := p.way.at(e*p.stop), 1-min(1, t*6)
	s, r := p.scale+(1-p.scale)*e, 4.0
	if int(t*float64(p.hops))%2 == 1 {
		r = -4
	}
	return landPose{0, at.X + p.bend.X*left, at.Y + p.bend.Y*left - hop*9 - lift, r * hop, s * (1 + soft), s * (1 - soft*1.6), 1}
}

// pose is how a picture stands now; origin: the point it turns and grows about, as a share of it; over: above the rest.
func (l *landState) pose(x *land.Sprite, now time.Time) (q landPose, ox, oy float64, over, ok bool) {
	p := l.m.play
	if p == nil {
		return
	}
	ms, S := float64(now.Sub(p.at))/1e6, l.scene.S
	if p.kind == "done" {
		switch x.Key {
		case p.id + "/t/body":
			return l.walks(p, ms, S), 0.5, 0.5, true, true
		case p.id + "/t/shade", p.id + "/shut/body":
			q = landStands
			q.a = max(0, min(1, (ms-landTake-float64(p.hops)*168)/260))
			return q, 0, 0, false, true
		}
		return
	}
	switch {
	case x.Key == "me/body":
		dx, dy, k := 0.0, 0.0, 1.0
		if r := p.rest; r != nil {
			dx, dy, k = r.X+r.W/2-x.X-x.W/2, r.Y+r.H-x.Y-x.H, min(1, r.H/x.H+0.1)
		}
		f := landInOut(min(1, ms/900))
		return landKeys(f, landPose{0, dx, dy, 0, k, k, 1}, landPose{0.3, dx, dy, 0, k * 1.06, k * 0.9, 1}, landPose{0.55, dx * 0.5, dy*0.5 - S*0.6 - math.Abs(dx)*0.12, -2, (1 + k) / 2, (1 + k) / 2, 1},
			landPose{0.76, 0, 0, 0, 1.06, 0.92, 1}, landPose{0.88, 0, -S * 0.1, 0, 0.985, 1.02, 1}, landPose{1, 0, 0, 0, 1, 1, 1}), 0.5, 1, false, true
	case x.Key == "me/shade":
		q = landStands
		q.a = max(0, min(1, (ms-540)/360))
		return q, 0, 0, false, true
	case strings.HasPrefix(x.Key, "held/"):
		const from, long = 500.0, 900.0
		if ms < from {
			return landPose{}, 0, 0, true, true // until it leaves, it is only at its place
		}
		t := (ms - from) / long
		if t >= 1 || p.was.W == 0 {
			return landStands, 0, 0, true, true
		}
		if t < 0.84 {
			u := t / 0.84
			e, dx, dy := landInOut(u), p.was.X-x.X, p.was.Y-x.Y
			k := p.was.W / x.W
			k += (1 - k) * e
			return landPose{0, dx * (1 - e), dy*(1-e) - math.Sin(u*math.Pi)*max(S*3.2, math.Abs(dy)*0.18), math.Sin(u*math.Pi) * 12, k, k, 1}, 0, 0, true, true
		}
		return landKeys(t, landPose{0.84, 0, 0, 0, 1, 1, 1}, landPose{0.91, 0, S * 0.14, 0, 1.05, 0.95, 1}, landStandsAt(1)), 0, 0, true, true
	}
	return
}

func landStandsAt(f float64) landPose { q := landStands; q.at = f; return q }

func (l *landState) posed(p *ui.Painter, x *land.Sprite, r ui.Rect, q landPose, ox, oy float64, alpha float32) {
	if q.a <= 0.001 {
		return
	}
	turn := ui.Scaling(float32(q.sx), float32(q.sy)).Then(ui.Rotation(float32(q.rot))).Then(ui.Translation(float32(q.x), float32(q.y)))
	p.Transform(turn, r.X+float32(x.X+ox*x.W), r.Y+float32(x.Y+oy*x.H), func() { l.sprite(p, x, r, false, alpha*float32(q.a)) })
}

// helpers are who carries it, who cheers, and the flowers: they stand only as long as they move.
func (l *landState) helpers(p *ui.Painter, r ui.Rect, now time.Time) {
	m := l.m.play
	if m == nil || m.kind != "done" {
		return
	}
	S, ms := l.scene.S, float64(now.Sub(m.at))/1e6
	walked := landTake + float64(m.hops)*168
	to := l.toOf(m)
	foot := land.Point{X: to.X + to.W/2, Y: to.Y + to.H}
	pic := func(name string, x, y, sc float64, q landPose, oy float64) {
		e := l.art.pack.Pieces[name][l.art.env].Body
		if e == nil {
			return
		}
		u := S * sc
		s := land.Sprite{E: e, Box: land.Box{X: x + e.X*u, Y: y + e.Y*u, W: e.W * u, H: e.H * u}}
		l.posed(p, &s, r, q, -e.X/e.W, oy*-e.Y/e.H, 1)
	}
	if ms >= landTake && ms < walked {
		t := (ms - landTake) / (walked - landTake)
		q := l.hop(m, t, 0)
		e := landInOut(t)
		q.x += (m.was.W/2 - to.W/2) * (1 - e)
		q.y += (m.was.H - to.H + m.was.H - to.H*m.scale) * (1 - e)
		pic("fx/lift"+strconv.Itoa(int(t*float64(m.hops))%2), foot.X-S*0.05, foot.Y+S*0.1, 0.92, q, 1)
	}
	if !m.seen || ms < walked {
		return
	}
	for i := range 9 {
		g := float64(i)/9*6.283 + 0.3
		R, f := S*(1+float64(i%3)*0.22), (ms-walked-90-float64(i)*45)/1900
		if f <= 0 || f >= 1 {
			continue
		}
		f = 1 - (1-f)*(1-f)
		q := landKeys(f, landPose{0, 0, 4, 0, 0, 0, 0}, landPose{0.14, 0, -S * 0.22, 0, 1.2, 1.2, 1}, landPose{0.24, 0, 0, 0, 1, 1, 1}, landPose{0.78, 0, 0, 0, 1, 1, 1}, landPose{1, 0, 0, 0, 0.9, 0.9, 0})
		pic("fx/flower"+strconv.Itoa(i%3), foot.X+math.Cos(g)*R, foot.Y-S*0.1+math.Sin(g)*R*0.55, 2.5+float64(i%2)*0.5, q, 1)
	}
	if f := (ms - walked) / 1500; f < 1 {
		q := landKeys(f, landPose{0, -S * 0.9, 0, 0, 0.8, 0.8, 0}, landPose{0.14, -S * 0.3, -S * 0.3, 4, 1, 1, 1}, landPose{0.28, 0, 0, 0, 1.06, 0.92, 1}, landPose{0.45, 0, -S * 0.34, -5, 1, 1, 1},
			landPose{0.62, 0, 0, 0, 1.06, 0.92, 1}, landPose{0.82, 0, 0, 0, 1, 1, 1}, landPose{1, S * 0.2, 0, 0, 1, 1, 0})
		pic("fx/cheer0", foot.X+S*1.05, foot.Y+S*0.1, 0.8, q, 1)
	}
}

// lampAt: after the light came back, the windows come on one after another.
func (l *landState) lampAt(x *land.Sprite, now time.Time) float32 {
	if l.m.dawn.IsZero() || l.art.env != "night" {
		return 1
	}
	if !strings.Contains(x.Key, "/lit") && !strings.HasSuffix(x.Key, "/glow") && !strings.Contains(x.Key, "/lamp/") {
		return 1
	}
	in := float32(now.Sub(l.m.dawn))/1e6 - 120 - 1600*float32((x.X+x.W/2)/float64(l.w))
	return max(0, min(1, in/260))
}

// fading: both skies are here and one gives way to the other.
func (l *landState) fading() bool { return l.coming != nil && l.next != nil && !l.m.dusk.IsZero() }

// dusk is how far the sky that comes is in, 0 to 1: it comes up over the one that goes, house on house.
func (l *landState) dusk(now time.Time) float32 {
	f := max(0, min(1, float32(now.Sub(l.m.dusk))/float32(l.duskLong())))
	return f * f * (3 - 2*f)
}

// lights: the windows are still coming on.
func (l *landState) lights(now time.Time) bool {
	if !l.m.dawn.IsZero() && now.Sub(l.m.dawn) > 2100*time.Millisecond {
		l.m.dawn = time.Time{}
	}
	return !l.m.dawn.IsZero()
}

// duskLong: longer to go dark than to grow light. art.env is still the sky that goes.
func (l *landState) duskLong() time.Duration {
	if l.art.env == "day" {
		return 1500 * time.Millisecond
	}
	return 900 * time.Millisecond
}

type landHello struct{ up, w, h float32 }

// hello: near a place, on arriving, who is at work there gives one small hop, one after another; then it is still. more: one
// is still to come or on its way.
func (l *landState) hello(now time.Time, still bool) (out map[int]landHello, more bool) {
	since := now.Sub(l.since) - landWay
	if still || l.near == "" || l.since.IsZero() || since < 0 || since > 1300*time.Millisecond {
		return nil, false
	}
	keys := []landHello{{0, 1, 1}, {0, 1.06, 0.92}, {1, 0.98, 1.04}, {0, 1.05, 0.94}, {0, 1, 1}}
	at := []float32{0, 0.2, 0.5, 0.8, 1}
	n := 0
	for i := range l.scene.Sprites {
		x := &l.scene.Sprites[i]
		what := x.Key[strings.Index(x.Key, "/")+1:]
		if n == 6 {
			break
		}
		if x.Place != l.near || !slices.Contains([]string{"hammer/body", "read/body", "paint/body", "carry/body", "ask/body"}, what) {
			continue
		}
		t := float32(since-180*time.Millisecond-time.Duration(n)*130*time.Millisecond) / float32(460*time.Millisecond)
		if n++; t >= 1 {
			continue
		}
		if more = true; t <= 0 {
			continue
		}
		k := 1
		for t > at[k] {
			k++
		}
		f := (t - at[k-1]) / (at[k] - at[k-1])
		f = f * f * (3 - 2*f)
		a, b := keys[k-1], keys[k]
		if out == nil {
			out = map[int]landHello{}
		}
		out[i] = landHello{a.up + (b.up-a.up)*f, a.w + (b.w-a.w)*f, a.h + (b.h-a.h)*f}
	}
	return out, more
}

// skyWait is how long the pictures of the sky that comes may take before the page goes on without them.
const skyWait = 8 * time.Second

// skyNow is the sky to draw: the theme's. While the pictures of the one that comes are unpacked, and until it
// is all in, it is still the one before: the land is never empty.
func (l *landState) skyNow(want string, now time.Time) string {
	m := &l.m
	if l.art.env == "" || l.art.env == want || l.paints == 0 {
		l.next, l.coming, m.dusk = nil, nil, time.Time{} // the same, or it turned back meanwhile
		return want
	}
	if l.next == nil || l.next.env != want {
		l.coming = nil
		l.next, l.nextAt, m.dusk = &landArt{pack: l.art.pack, env: want, pics: map[string]*landPic{}, busy: map[string]bool{}, gen: l.art.gen}, now, time.Time{}
	}
	return l.art.env
}

// skyTurns gets the other sky ready behind this one, lets it come up over this one once it is, and says when to change over.
func (a *App) skyTurns(in land.In, now time.Time, still bool) bool {
	l, m := &a.land, &a.land.m
	if l.next == nil {
		return false
	}
	in.Env = l.next.env
	s := land.New(in)
	order, grounds, names := l.needs(s, in.Pack, in.Env, in.W)
	a.landSoft(l.next)
	if all := a.landFetch(l.next, names); !all && m.dusk.IsZero() {
		return now.Sub(l.nextAt) > skyWait
	}
	// Its lamps are out until it is all in.
	l.coming = &landState{art: *l.next, scene: s, order: order, grounds: grounds, w: l.w, h: l.h, near: l.near, was: l.was, from: l.from, to: l.to, since: l.since}
	l.coming.m.dawn = now.Add(time.Hour)
	if m.dusk.IsZero() {
		if still {
			return true
		}
		m.dusk, m.play, m.dawn = now, nil, time.Time{}
	}
	return now.Sub(m.dusk) >= l.duskLong()
}

// skyChange: the other sky's pictures take the place of these, which go at once.
func (l *landState) skyChange(now time.Time, still bool) {
	l.next.gen = l.art.gen + 1
	l.art, l.next, l.coming = *l.next, nil, nil
	if l.m.dusk = (time.Time{}); !still {
		l.m.dawn = now
	}
}

// landLine is what is said of what happened, on a plate in the sky.
func (a *App) landLine(c *ui.Context, w, h float32) {
	t, l, now := a.T, &a.land, c.Now()
	m := &l.m
	if m.said == "" || !now.Before(m.saidTo) {
		m.said = ""
		return
	}
	still := c.Preferences().ReduceMotion
	c.After(m.saidTo.Sub(now))
	row := ui.Row(c.Key("told")).Absolute().Left(0).Top(t.S4).Width(w).Justify(ui.Center).PassThrough()
	if a.landOver() { // beside the panel, never under it
		row.Left(t.S5).Top(h - 56).Width(panelRect(w, h).X - 2*t.S5).Justify(ui.Start)
	} else if l.near != "" {
		row.Top(72) // the place's name stands above it
	} else if w < 1060 {
		row.Justify(ui.End).PaddingRight(t.S4)
	}
	row.Children(func() {
		ui.Box(c.Key("line")).MaxWidth(min(460, w-280)).Padding(6, 14, 7, 14).Radius(t.RadiusSM).Background(t.Surface).Shadow(0, 2, 0, 0, t.Line).Shadow(0, 8, 18, -8, t.Scrim).
			Opacity(landFadeOf(now, m.saidAt, m.saidTo, still, c)).Children(func() {
			uiText(c, m.said).Font(t.Display).FontSize(t.MD).FontWeight(700).TextColor(t.Ink).TextAlign(ui.Center).LineHeight(1.4)
		})
	})
}

func landFadeOf(now, from, to time.Time, still bool, c *ui.Context) float32 {
	const long = 200 * time.Millisecond
	if still {
		return 1
	}
	in, out := now.Sub(from), to.Sub(now)
	if in < long || out < long {
		c.After(16 * time.Millisecond)
	} else {
		c.After(out - long)
	}
	return max(0.02, min(1, float32(min(in, out))/float32(long)))
}
