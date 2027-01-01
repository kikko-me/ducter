// Package land works out the land's page (D1288): what stands where in a
// window, from the home's table of rows and seats. It is apps/web/src/land's
// plan.ts and scene.ts for a wide page, in Go; testdata/scenes.json holds what
// those two answer, and the test here answers the same. Pure: it draws nothing.
package land

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf16"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// Full is an entry's larger picture, for the place that is open.
type Full struct {
	S  int     `json:"s"`
	U  float64 `json:"u"`
	V  float64 `json:"v"`
	PW float64 `json:"pw"`
}

// Entry is one picture: its box in units from its foot, its sheet, and where it is in it.
type Entry struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	W    float64 `json:"w"`
	H    float64 `json:"h"`
	S    int     `json:"s"`
	U    float64 `json:"u"`
	V    float64 `json:"v"`
	PW   float64 `json:"pw"`
	Full *Full   `json:"full,omitempty"`
}

// Drawn is a piece under one sky.
type Drawn struct {
	Body  *Entry `json:"body"`
	Shade *Entry `json:"shade"`
}

// Geo is the land's own measures (pack.ts).
type Geo struct {
	S, K, C, Top, Crop, W, Z0, Dz, Floor float64
	ColX, Cell, Lone, Me, Isle, Garden   []float64
	Bed, Slope                           [][]float64
}

// Ground is a picture of the ground itself.
type Ground struct {
	W, H       float64
	Day, Night string
	S          float64
	CX         *float64
	Top        *float64
	Q          []float64 // where it is out of focus
}

// Pack is the pictures as data: static/land/index.json, which comes from the home.
type Pack struct {
	V                                    int
	Geo                                  Geo
	Things, Plain, Grounds, Marks, Woods []string
	Sheets                               []struct {
		F    string
		W, H int
		Q    []float64 // where it is out of focus (Soft)
	}
	// Soft is the whole land out of focus, one small picture a sky, K times smaller.
	Soft struct {
		K          float64
		Day, Night struct{ F string }
	}
	Pieces map[string]map[string]Drawn
	Ground map[string]Ground
}

// ReadPack reads the index a home sent.
func ReadPack(b []byte) (*Pack, error) {
	p := &Pack{}
	if err := json.Unmarshal(b, p); err != nil {
		return nil, fmt.Errorf("the land's index: %w", err)
	}
	if p.V != 1 || len(p.Things) == 0 || len(p.Grounds) == 0 || len(p.Marks) == 0 || len(p.Geo.ColX) < 3 || len(p.Geo.Slope) == 0 || len(p.Geo.Bed) == 0 || p.Ground["wide"].W == 0 || p.Ground["more"].W == 0 {
		return nil, fmt.Errorf("the land's index: version %d is not one this app can draw", p.V)
	}
	return p, nil
}

// File is the picture's name for a sky.
func (g Ground) File(env string) string {
	if env == "night" {
		return g.Night
	}
	return g.Day
}

// SoftFile is the picture of the land out of focus for a sky, "" in a set without one.
func (p *Pack) SoftFile(env string) string {
	if p.Soft.K <= 0 {
		return ""
	}
	if env == "night" {
		return p.Soft.Night.F
	}
	return p.Soft.Day.F
}

// SoftGround is where a ground's picture is out of focus.
func (p *Pack) SoftGround(file string) []float64 {
	for _, g := range p.Ground {
		if g.Day == file || g.Night == file {
			return g.Q
		}
	}
	return nil
}

// Files are the names of every picture in the set, each with its version.
func (p *Pack) Files() map[string]bool {
	out := map[string]bool{}
	for _, s := range p.Sheets {
		out[s.F] = true
	}
	for _, g := range p.Ground {
		out[g.Day], out[g.Night] = true, true
	}
	if p.Soft.K > 0 {
		out[p.Soft.Day.F], out[p.Soft.Night.F] = true, true
	}
	return out
}

func (p *Pack) body(name, env string) *Entry { return p.Pieces[name][env].Body }

func (p *Pack) has(name string) bool { _, ok := p.Pieces[name]; return ok }

// ThingPiece is a picture by its name, or a plain house in its stead: a home
// may know more names than it has pictures for.
func (p *Pack) ThingPiece(look string) string {
	if p.has("t/" + look) {
		return "t/" + look
	}
	plain := "hut"
	if len(p.Plain) > 0 {
		plain = p.Plain[0]
	}
	for _, x := range p.Things {
		if strings.HasPrefix(x, plain+"-") {
			return "t/" + x
		}
	}
	return "t/" + p.Things[0]
}

// hash is scene.ts's, over UTF-16 units.
func hash(s string) int {
	n := uint32(7)
	for _, u := range utf16.Encode([]rune(s)) {
		n = n*31 + uint32(u)
	}
	return int(n)
}

// Key names a place.
func Key(p protocol.LandPlace) string { return p.Kind + ":" + p.ID }

func onGround(p protocol.LandPlace, s protocol.LandSeat) bool {
	return s.At[0] == p.At[0] && s.At[1] >= p.At[1] && s.At[1] < p.At[1]+p.Rows
}

func itoa(n int) string { return strconv.Itoa(n) }
