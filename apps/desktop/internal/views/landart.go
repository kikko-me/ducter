package views

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/land"
	"github.com/wey-gu/ducter/apps/desktop/internal/media"
)

// The map's pictures (D1288). They are the home's own, the ones the web shows:
// its index, then only the sheets of what stands on this land, one small sheet
// a thing, so a new picture needs no new app and a land holds what it shows and
// no more. Fetched once (the names carry their version) and unpacked off the
// main thread, with the list shown until the whole land is there. One sky at a
// time, two only while one gives way to the other; nothing is kept once the page
// is left but the files on disk.

// landPic is one unpacked sheet: as it is, and for what waits, quieter.
type landPic struct {
	bm   *ui.Bitmap
	gone bool // its pixels went, the graphics card draws its own
	drew bool // the graphics card has it: its pixels here can go
}

type landArt struct {
	pack  *land.Pack
	env   string
	pics  map[string]*landPic // by name, "|rest" behind it for the quiet one
	busy  map[string]bool
	fail  time.Time
	gen   int // what comes for a page left behind is dropped
	bytes int64
}

// landFiles reads a file of the map: this Mac's copy, or the home's.
type landFiles struct {
	home media.Home
	dir  string
}

func (f landFiles) read(name string) ([]byte, error) {
	at := ""
	if f.dir != "" && strings.Contains(name, "?v=") {
		at = filepath.Join(f.dir, strings.NewReplacer("?v=", "@", "/", "_").Replace(name))
		if b, err := os.ReadFile(at); err == nil {
			return b, nil
		}
	}
	ctx, stop := context.WithTimeout(context.Background(), 30*time.Second)
	defer stop()
	b, err := f.home.Fetch(ctx, "app/land/"+name)
	if err == nil && at != "" && os.MkdirAll(f.dir, 0o700) == nil {
		if tmp := at + ".part"; os.WriteFile(tmp, b, 0o600) == nil {
			_ = os.Rename(tmp, at)
		}
	}
	return b, err
}

// landQuiet is the shade of a cloud: the web's saturate and brightness, over
// premultiplied pixels, which a linear mix leaves right.
func landQuiet(b []byte, env string) ([]byte, error) {
	src, err := media.Decode(b)
	if err != nil {
		return nil, err
	}
	m := image.NewRGBA(src.Bounds())
	draw.Draw(m, m.Bounds(), src, src.Bounds().Min, draw.Src)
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
	var out bytes.Buffer
	err = (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&out, m)
	return out.Bytes(), err
}

// groundName is a ground's picture, only the part of it that this page shows:
// whole, one is 40 MB. In sixteenths, so a window drawn wider rarely cuts anew.
func groundName(x land.Tile, w, h float64) string {
	const n = 16
	from := func(at, size float64) int { return int(min(n-1, max(0, math.Floor(-at/size*n)))) }
	to := func(at, size, end float64) int { return int(min(n, max(1, math.Ceil((end-at)/size*n)))) }
	return fmt.Sprintf("%s#%d,%d,%d,%d", x.F, from(x.X, x.W), from(x.Y, x.H), to(x.X, x.W, w), to(x.Y, x.H, h))
}

// groundAt is where that part lies, as shares of the whole.
func groundAt(name string) (l, t, r, b float64) {
	_, part, _ := strings.Cut(name, "#")
	_, _ = fmt.Sscanf(part, "%f,%f,%f,%f", &l, &t, &r, &b)
	return l / 16, t / 16, r / 16, b / 16
}

func landPart(b []byte, part string) ([]byte, error) {
	src, err := media.Decode(b)
	if err != nil {
		return nil, err
	}
	l, t, r, u := groundAt("#" + part)
	at, w, h := src.Bounds(), float64(src.Bounds().Dx()), float64(src.Bounds().Dy())
	cut := image.Rect(int(math.Round(l*w)), int(math.Round(t*h)), int(math.Round(r*w)), int(math.Round(u*h))).Add(at.Min)
	m := image.NewRGBA(image.Rect(0, 0, cut.Dx(), cut.Dy()))
	draw.Draw(m, m.Bounds(), src, cut.Min, draw.Src)
	var out bytes.Buffer
	err = (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&out, m)
	return out.Bytes(), err
}

// ground is the part held of a picture: the one asked for, or, while that is
// being cut, the one before.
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

// settle lets go of what no longer stands here. The pixels of the rest stay while the page is open, though the graphics card
// has its own copy: a window gives that back after two still seconds, and unpacking sixty pictures again in the next frame, for
// a pointer that moved, stops the page for most of a second.
func (art *landArt) settle(names map[string]bool) {
	for n, p := range art.pics {
		if !names[n] {
			w, h := p.bm.Size()
			art.bytes -= int64(w * h * 4)
			delete(art.pics, n)
		}
	}
}

// leaves: this sky is drawn for a moment more, from the graphics card's copy, while the next one comes up over it.
func (art *landArt) leaves() {
	for _, p := range art.pics {
		if p.drew && !p.gone {
			p.bm.ReleasePixels()
			p.gone = true
		}
	}
}

// want asks for what isn't here yet, in one go, and says whether all is.
func (a *App) landWant(names map[string]bool) bool { return a.landFetch(&a.land.art, names) }

func (a *App) landFetch(art *landArt, names map[string]bool) bool {
	missing, all := []string{}, true
	for n := range names {
		if p := art.pics[n]; p == nil {
			missing, all = append(missing, n), false
		} else if p.gone && a.land.next == nil { // the theme turned back: its pixels again, while it is drawn as it is
			missing = append(missing, n)
		}
	}
	if len(missing) == 0 {
		return true
	}
	asked := missing[:0]
	for _, n := range missing {
		if !art.busy[n] {
			asked = append(asked, n)
			art.busy[n] = true
		}
	}
	files, ok := a.landFiles()
	if len(asked) == 0 || !ok || time.Since(art.fail) < 20*time.Second {
		for _, n := range asked {
			delete(art.busy, n)
		}
		return all
	}
	gen, env, got := art.gen, art.env, map[string]*ui.Bitmap{}
	a.later(func() {
		for _, n := range asked {
			file, rest := strings.CutSuffix(n, "|rest")
			file, part, cut := strings.Cut(file, "#")
			b, err := files.read(file)
			if err == nil && cut {
				b, err = landPart(b, part)
			}
			if err == nil && rest {
				b, err = landQuiet(b, env)
			}
			if err != nil {
				continue
			}
			if bm, err := ui.DecodeBitmap(b); err == nil {
				got[n] = bm
			}
		}
	}, func() {
		if gen != art.gen {
			return
		}
		for _, n := range asked {
			delete(art.busy, n)
			if bm := got[n]; bm != nil {
				w, h := bm.Size()
				if art.pics[n] != nil {
					art.bytes -= int64(w * h * 4)
				}
				art.pics[n], art.bytes = &landPic{bm: bm}, art.bytes+int64(w*h*4)
			} else {
				art.fail = time.Now()
			}
		}
	})
	return all
}

func (a *App) landFiles() (landFiles, bool) {
	home, ok := a.figHome()
	return landFiles{home: home, dir: a.landDir()}, ok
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

// landPack is the index, asked for once each time the page is opened.
func (a *App) landPack() *land.Pack {
	art := &a.land.art
	if art.pack != nil || art.busy["index"] || time.Since(art.fail) < 20*time.Second {
		return art.pack
	}
	files, ok := a.landFiles()
	if !ok {
		return nil
	}
	art.busy["index"] = true
	gen := art.gen
	var got *land.Pack
	a.later(func() {
		if b, err := files.read("index.json"); err == nil {
			got, _ = land.ReadPack(b)
		}
	}, func() {
		if gen == art.gen {
			delete(art.busy, "index")
			if art.pack = got; got == nil {
				art.fail = time.Now()
			}
		}
	})
	return art.pack
}

// sky changes the light: the other sky's pictures go first.
func (art *landArt) sky(env string) {
	if art.pics == nil || art.env != env {
		art.pics, art.busy, art.env, art.bytes = map[string]*landPic{}, map[string]bool{}, env, 0
		art.gen++
	}
}

func (art *landArt) drop() { *art = landArt{gen: art.gen + 1} }
