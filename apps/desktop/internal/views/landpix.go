package views

import (
	"encoding/binary"
	"image"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/land"
)

// The map's sheets unpacked, on disk as they lie in memory (D1294): a small
// head, then the pixels. They are mapped, not read: the first look after a
// start unpacks nothing, the memory is the system's to take back, and a map
// that isn't shown costs none. A file is only ever put in place whole and never
// written again, so what is mapped stays right when the folder is emptied
// under it: the system keeps a file somebody holds until they let it go.

const (
	landPixHead = 16
	landPixMark = "DLP1"
	// landPixMost is what the unpacked sheets take on disk at most: two skies of a full land and a place or two seen near.
	landPixMost = 400 << 20
)

var (
	landPixMu sync.Mutex
	// landPixHeld are the sheets mapped in this run. Never let go: a picture on its way to the graphics card may still read
	// them, and what isn't read takes no memory, only an address.
	landPixHeld = map[string]*image.RGBA{}
)

// landKeep writes a file in one move, so nobody ever sees half of one.
func landKeep(at string, parts ...[]byte) bool {
	if os.MkdirAll(filepath.Dir(at), 0o700) != nil {
		return false
	}
	f, err := os.CreateTemp(filepath.Dir(at), "part-*")
	if err != nil {
		return false
	}
	for _, b := range parts {
		if err == nil {
			_, err = f.Write(b)
		}
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(f.Name(), at)
	}
	if err != nil {
		_ = os.Remove(f.Name())
	}
	return err == nil
}

func landPut(at string, m *image.RGBA) bool {
	head := make([]byte, landPixHead)
	copy(head, landPixMark)
	binary.LittleEndian.PutUint32(head[4:], uint32(m.Rect.Dx()))
	binary.LittleEndian.PutUint32(head[8:], uint32(m.Rect.Dy()))
	return landKeep(at, head, m.Pix)
}

// landMapped is a sheet kept before, or nil.
func landMapped(at string) *image.RGBA {
	landPixMu.Lock()
	defer landPixMu.Unlock()
	if m := landPixHeld[at]; m != nil {
		return m
	}
	b := mapFile(at)
	if len(b) < landPixHead || string(b[:4]) != landPixMark {
		return nil
	}
	w, h := int(binary.LittleEndian.Uint32(b[4:])), int(binary.LittleEndian.Uint32(b[8:]))
	if w <= 0 || h <= 0 || w > 1<<14 || h > 1<<14 || len(b) != landPixHead+4*w*h {
		return nil
	}
	m := &image.RGBA{Pix: b[landPixHead:len(b):len(b)], Stride: 4 * w, Rect: image.Rect(0, 0, w, h)}
	landPixHeld[at] = m
	now := time.Now()
	_ = os.Chtimes(at, now, now) // used today: landTidy takes the ones longest unused
	return m
}

// landTidy keeps this Mac's folder small: what no picture of this set is
// called goes (an older version's), then the unpacked ones longest unused.
func landTidy(f landFiles, p *land.Pack) {
	known := map[string]bool{f.copyOf("index.json"): true, filepath.Join(f.dir, "seen.json"): true}
	names := p.Files()
	maps.Copy(names, seedNames(f.seed))
	for n := range names {
		at := f.copyOf(n)
		known[at], known[at+".px"], known[f.copyOf(n+"|rest")+".px"] = true, true, true
	}
	type kept struct {
		at   string
		size int64
		used time.Time
	}
	list, all := []kept{}, int64(0)
	es, _ := os.ReadDir(f.dir)
	for _, e := range es {
		at := filepath.Join(f.dir, e.Name())
		i, err := e.Info()
		if err != nil || !i.Mode().IsRegular() {
			continue
		}
		if !known[at] {
			if time.Since(i.ModTime()) > time.Hour || !strings.HasPrefix(e.Name(), "part-") { // one is being written
				_ = os.Remove(at)
			}
			continue
		}
		if strings.HasSuffix(at, ".px") {
			list, all = append(list, kept{at, i.Size(), i.ModTime()}), all+i.Size()
		}
	}
	slices.SortFunc(list, func(x, y kept) int { return x.used.Compare(y.used) })
	for _, k := range list {
		if all <= landPixMost {
			return
		}
		if os.Remove(k.at) == nil {
			all -= k.size
		}
	}
}
