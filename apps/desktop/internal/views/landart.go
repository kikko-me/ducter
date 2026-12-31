package views

import (
	"context"
	"fmt"
	"image"
	"image/draw"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/land"
	"github.com/wey-gu/ducter/apps/desktop/internal/media"
)

// The map's pictures (D1288, D1294). They are the home's own, the ones the web
// shows: its index, then only the sheets of what stands on this land. The app
// brings the set it was built with (landSeed), so a first look waits for no
// link; a picture it doesn't know is fetched. What is unpacked is kept on disk
// as it lies in memory and only mapped from there (landpix.go), so nothing is
// unpacked twice and the system takes the memory back whenever it wants it.
// Until a sheet is here its things stand out of focus, from one small picture
// of them all: the map is never empty and never waits.

// landPic is one unpacked sheet: as it is, and for what waits, quieter.
type landPic struct {
	bm *ui.Bitmap
	at time.Time // when it came, if the page stood here: it comes into focus. Zero: it was here before
}

type landArt struct {
	pack   *land.Pack
	env    string
	pics   map[string]*landPic // by name, "|rest" behind it for the quiet one
	busy   map[string]bool
	soft   [2]*ui.Bitmap // all of this sky out of focus, and the same in a cloud's shade
	softOf string
	fail   time.Time
	gen    int // what comes for a sky left behind is dropped
	bytes  int64
	came   time.Time // when the last one came that is still coming into focus
}

// landFocus is how long a sheet takes to come over its own shape.
const landFocus = 420 * time.Millisecond

// landFiles reads a file of the map: the app's own, this Mac's copy, or the home's.
type landFiles struct {
	home      media.Home
	dir, seed string
}

// landSeed is the set of pictures inside the app (scripts/make-app.sh), "" in
// a build without one: then every picture comes from the home.
var landSeed = func() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	if at, err := filepath.EvalSymlinks(exe); err == nil {
		exe = at
	}
	dir := filepath.Join(filepath.Dir(exe), "..", "Resources", "land")
	if _, err := os.Stat(filepath.Join(dir, "index.json")); err != nil {
		return ""
	}
	return dir
}

// seeds are the names, each with its version, the app's own set has.
var seeds = map[string]map[string]bool{}

func seedNames(dir string) map[string]bool {
	if dir == "" {
		return nil
	}
	landPixMu.Lock()
	defer landPixMu.Unlock()
	if seeds[dir] == nil {
		seeds[dir] = map[string]bool{}
		if b, err := os.ReadFile(filepath.Join(dir, "index.json")); err == nil {
			if p, err := land.ReadPack(b); err == nil {
				seeds[dir] = p.Files()
			}
		}
	}
	return seeds[dir]
}

// near reads it without the home.
func (f landFiles) near(name string) ([]byte, bool) {
	if seedNames(f.seed)[name] {
		file, _, _ := strings.Cut(name, "?")
		if b, err := os.ReadFile(filepath.Join(f.seed, file)); err == nil {
			return b, true
		}
	}
	if f.dir != "" {
		if b, err := os.ReadFile(f.copyOf(name)); err == nil {
			return b, true
		}
	}
	return nil, false
}

func (f landFiles) copyOf(name string) string {
	return filepath.Join(f.dir, strings.NewReplacer("?v=", "@", "/", "_", "|", "~").Replace(name))
}

func (f landFiles) fetch(name string) ([]byte, error) {
	ctx, stop := context.WithTimeout(context.Background(), 30*time.Second)
	defer stop()
	b, err := f.home.Fetch(ctx, "app/land/"+name)
	if err == nil && f.dir != "" {
		landKeep(f.copyOf(name), b)
	}
	return b, err
}

func (f landFiles) read(name string) ([]byte, error) {
	if b, ok := f.near(name); ok {
		return b, nil
	}
	return f.fetch(name)
}

// landQuiet is the shade of a cloud: the web's saturate and brightness, over
// premultiplied pixels, which a linear mix leaves right.
func landQuiet(m *image.RGBA, env string) {
	sat, light := 0.70, 0.92
	if env == "night" {
		sat, light = 0.72, 0.88
	}
	for i := 0; i+3 < len(m.Pix); i += 4 {
		if m.Pix[i+3] == 0 {
			continue
		}
		r, g, u := float64(m.Pix[i]), float64(m.Pix[i+1]), float64(m.Pix[i+2])
		grey := 0.213*r + 0.715*g + 0.072*u
		mix := func(v float64) byte { return byte(min(255, max(0, (grey+(v-grey)*sat)*light+0.5))) }
		m.Pix[i], m.Pix[i+1], m.Pix[i+2] = mix(r), mix(g), mix(u)
	}
}

func landUnpack(b []byte) (*image.RGBA, error) {
	src, err := media.Decode(b)
	if err != nil {
		return nil, err
	}
	m := image.NewRGBA(image.Rect(0, 0, src.Bounds().Dx(), src.Bounds().Dy()))
	draw.Draw(m, m.Bounds(), src, src.Bounds().Min, draw.Src)
	return m, nil
}

// pixels is one sheet, unpacked: from this Mac's own store, or made and put there.
func (f landFiles) pixels(name, env string) (*image.RGBA, error) {
	at := ""
	if f.dir != "" {
		at = f.copyOf(name) + ".px"
		if m := landMapped(at); m != nil {
			return m, nil
		}
	}
	file, rest := strings.CutSuffix(name, "|rest")
	b, err := f.read(file)
	if err != nil {
		return nil, err
	}
	m, err := landUnpack(b)
	if err != nil {
		return nil, err
	}
	if rest {
		landQuiet(m, env)
	}
	if at != "" && landPut(at, m) {
		if kept := landMapped(at); kept != nil {
			return kept, nil
		}
	}
	return m, nil
}

// groundName is a ground's picture, only the rows of it that this page shows:
// whole, one is 40 MB on the graphics card. Whole rows, so they lie together
// in the unpacked picture and nothing is copied. In sixteenths, so a window
// drawn taller rarely asks anew.
func groundName(x land.Tile, h float64) string {
	const n = 16
	from := int(min(n-1, max(0, math.Floor(-x.Y/x.H*n))))
	to := int(min(n, max(1, math.Ceil((h-x.Y)/x.H*n))))
	return fmt.Sprintf("%s#%d,%d", x.F, from, to)
}

// groundAt is where those rows lie, as shares of the whole.
func groundAt(name string) (t, b float64) {
	_, part, _ := strings.Cut(name, "#")
	_, _ = fmt.Sscanf(part, "%f,%f", &t, &b)
	return t / 16, b / 16
}

func landRows(m *image.RGBA, name string) *image.RGBA {
	t, b := groundAt(name)
	h := float64(m.Rect.Dy())
	y0, y1 := int(math.Round(t*h)), int(math.Round(b*h))
	return &image.RGBA{Pix: m.Pix[y0*m.Stride : y1*m.Stride : y1*m.Stride], Stride: m.Stride, Rect: image.Rect(0, 0, m.Rect.Dx(), y1-y0)}
}

// ground is the part held of a picture: the one asked for, or, until that is
// here, the one before.
func (art *landArt) ground(name string) (string, *landPic) {
	if p := art.pics[name]; p != nil {
		return name, p
	}
	file, _, _ := strings.Cut(name, "#")
	for n, p := range art.pics {
		if f, _, _ := strings.Cut(n, "#"); f == file {
			return n, p
		}
	}
	return "", nil
}

// settle lets go of what no longer stands here.
func (art *landArt) settle(names map[string]float64) {
	for n, p := range art.pics {
		if _, ok := names[n]; !ok {
			w, h := p.bm.Size()
			art.bytes -= int64(w * h * 4)
			delete(art.pics, n)
		}
	}
}

// landRoom is how many sheets are unpacked at once: enough to be done in the
// time the largest takes, and never the whole computer.
var landRoom = make(chan bool, max(2, min(8, runtime.NumCPU()/2)))

// landFetch asks for what isn't here yet, side by side, the nearest to what
// asks first first, and says whether all is here.
func (a *App) landFetch(art *landArt, names map[string]float64) bool {
	missing := []string{}
	for n := range names {
		if art.pics[n] == nil {
			missing = append(missing, n)
		}
	}
	if len(missing) == 0 {
		return true
	}
	files, ok := a.landFiles()
	if !ok || time.Since(art.fail) < 20*time.Second {
		return false
	}
	slices.SortFunc(missing, func(x, y string) int {
		if d := names[x] - names[y]; d != 0 {
			return int(math.Copysign(1, d))
		}
		return strings.Compare(x, y)
	})
	gen, env := art.gen, art.env
	for _, n := range missing {
		if art.busy[n] {
			continue
		}
		art.busy[n] = true
		var got *ui.Bitmap
		a.later(func() {
			landRoom <- true
			defer func() { <-landRoom }()
			file, _, cut := strings.Cut(n, "#")
			m, err := files.pixels(file, env)
			if err != nil {
				return
			}
			if cut {
				m = landRows(m, n)
			}
			got = ui.NewBitmap(m)
		}, func() {
			// The sky that comes becomes the one that is, by a copy (skyChange): the map of pictures is the same one.
			if at := &a.land.art; at != art && at.env == env && at.gen == gen+1 {
				art = at
			} else if gen != art.gen {
				return
			}
			delete(art.busy, n)
			if got == nil {
				art.fail = time.Now()
				return
			}
			w, h := got.Size()
			p := &landPic{bm: got}
			if a.land.paints > 0 && art == &a.land.art && a.landShown() {
				p.at = a.Now()
				art.came = p.at
			}
			art.pics[n], art.bytes = p, art.bytes+int64(w*h*4)
		})
	}
	for n := range names { // in a test it all came just now
		if art.pics[n] == nil {
			return false
		}
	}
	return true
}

func (a *App) landFiles() (landFiles, bool) {
	home, ok := a.figHome()
	return landFiles{home: home, dir: a.landDir(), seed: landSeed()}, ok
}

func (a *App) landDir() string {
	if a.Media == nil {
		return "" // a test, or no hands yet: nothing is kept
	}
	if s := a.Media.Home().Shelf; s != nil && s.Dir != "" {
		return filepath.Join(filepath.Dir(s.Dir), "land")
	}
	return ""
}

// landPack is the index: at once the last the home gave, or the app's own, and
// the home's is asked for behind it, once each time the app runs. Another one
// than the one that is shown is for the next look: nothing that stands moves.
func (a *App) landPack() *land.Pack {
	art := &a.land.art
	files, ok := a.landFiles()
	if art.pack == nil && ok {
		for _, dir := range []string{files.dir, files.seed} {
			if dir == "" || art.pack != nil && art.pack.SoftFile("day") != "" { // an older home's set has nothing to stand there first
				continue
			}
			if b, err := os.ReadFile(filepath.Join(dir, "index.json")); err == nil {
				if p, err := land.ReadPack(b); err == nil {
					art.pack = p
				}
			}
		}
	}
	if a.land.packed || a.land.packing || !ok || time.Since(a.land.packFail) < 20*time.Second {
		return art.pack
	}
	a.land.packing = true
	var got *land.Pack
	a.later(func() {
		if b, err := files.fetch("index.json"); err == nil {
			got, _ = land.ReadPack(b)
		}
		if got != nil && files.dir != "" {
			landTidy(files, got)
		}
	}, func() {
		a.land.packing = false
		if got == nil {
			a.land.packFail = time.Now()
			return
		}
		a.land.packed = true
		if a.land.art.pack == nil {
			a.land.art.pack = got
		}
	})
	return art.pack
}

// landSoft is the sky out of focus. It is small: where the app or this Mac has
// it, it is there in the very frame that asks.
func (a *App) landSoft(art *landArt) bool {
	if art.pack == nil {
		return false
	}
	name := art.pack.SoftFile(art.env)
	if name == "" || art.softOf == name && art.soft[0] != nil {
		return art.soft[0] != nil
	}
	if art.busy[name] {
		return false
	}
	files, ok := a.landFiles()
	if !ok || time.Since(art.fail) < 20*time.Second {
		return false
	}
	var got [2]*ui.Bitmap
	env := art.env
	unpack := func(b []byte) {
		m, err := landUnpack(b)
		if err != nil {
			return
		}
		q := &image.RGBA{Pix: slices.Clone(m.Pix), Stride: m.Stride, Rect: m.Rect}
		landQuiet(q, env)
		got = [2]*ui.Bitmap{ui.NewBitmap(m), ui.NewBitmap(q)}
	}
	if b, ok := files.near(name); ok {
		if unpack(b); got[0] != nil {
			art.soft, art.softOf = got, name
			return true
		}
	}
	art.busy[name] = true
	a.later(func() {
		if b, err := files.fetch(name); err == nil {
			unpack(b)
		}
	}, func() {
		if art.env != env {
			return
		}
		delete(art.busy, name)
		if art.soft, art.softOf = got, name; got[0] == nil {
			art.fail = time.Now()
		}
	})
	return art.soft[0] != nil
}

// sky changes the light: the other sky's pictures go first.
func (art *landArt) sky(env string) {
	if art.pics == nil || art.env != env {
		*art = landArt{pack: art.pack, env: env, pics: map[string]*landPic{}, busy: map[string]bool{}, gen: art.gen + 1, fail: art.fail}
	}
}

// focus is how far a sheet has come over its shape.
func (p *landPic) focus(now time.Time, still bool) float32 {
	if p == nil {
		return 0
	}
	if p.at.IsZero() || still {
		return 1
	}
	return min(1, max(0, float32(now.Sub(p.at))/float32(landFocus)))
}
