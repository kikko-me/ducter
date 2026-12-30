package views

// D1094: a file that is on this Mac opens from this Mac. The home may be far
// away while a task works here (its worker): its file's bytes went up to the
// home and came back down to the disk they were read from (10 MB: 67 s on
// 2026-12-22, 0.1 s read here). Which paths are this Mac's: anything when
// the home itself is here; else what a task that runs here may show, the
// home's own rule (shown.ts): its working folder, and its evidence and
// scratch in Ducter's folder here. A path of another computer never opens
// here: it may name something else on this Mac.

import (
	"context"
	"github.com/egoist/mygo/ui"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/media"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

func inFolder(root, p string) bool {
	return p == root || strings.HasPrefix(p, strings.TrimSuffix(root, "/")+"/")
}

// ownDataTask is the task whose evidence or scratch folder in this Mac's
// Ducter folder holds real; in says real is in the Ducter folder at all.
func ownDataTask(real string) (task string, in bool) {
	root, err := filepath.EvalSymlinks(hints.DataDir())
	if err != nil || !inFolder(root, real) {
		return "", false
	}
	parts := strings.Split(strings.TrimPrefix(real, root+"/"), "/")
	if len(parts) > 1 && (parts[0] == "evidence" || parts[0] == "scratch") {
		return parts[1], true
	}
	return "", true
}

// fileHere is the file (or folder) a link names when it is on this Mac and
// Ducter may open it from here, its links resolved; "" asks the home.
func (a *App) fileHere(path, taskID string) string {
	if strings.HasPrefix(path, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return ""
		}
		path = filepath.Join(home, path[2:])
	}
	if !filepath.IsAbs(path) {
		return ""
	}
	real, err := filepath.EvalSymlinks(path)
	if err != nil {
		return ""
	}
	if a.onThisMachine() {
		return real
	}
	if task, in := ownDataTask(real); in {
		if task != "" { // a task's id is its own: its folder here is that task's
			return real
		}
		return "" // Ducter's own data: the home says no
	}
	under := func(id string) bool {
		root := a.wbLocalRoot(id)
		return root != "" && inFolder(root, real)
	}
	if taskID != "" && under(taskID) {
		return real
	}
	// A link in the conversation names no task: any that works here and holds it.
	for id, t := range a.S.Tasks {
		if id != taskID && holds(t, path) && under(id) {
			return real
		}
	}
	return ""
}

// holds is a look at the words alone, so a click never asks the disk about every task.
func holds(t *store.Task, path string) bool {
	root := workFolder(t.Place())
	return root != "" && inFolder(root, path)
}

// openHere opens a file on this Mac in Ducter's viewer, read from the disk.
// A folder shows in Finder; a sound, a video, an Office file or anything too
// big for the viewer opens in its own app, as a file on a Mac does.
func (a *App) openHere(real, path, taskID string) bool {
	st, err := os.Stat(real)
	if err != nil {
		return false
	}
	if st.IsDir() {
		if a.Media == nil {
			return false
		}
		a.Media.Reveal(real)
		return true
	}
	if !st.Mode().IsRegular() {
		return false
	}
	ref := protocol.MediaRef{Name: filepath.Base(real), Bytes: st.Size()}
	if taskID != "" {
		ref.From = &protocol.MediaFrom{TaskID: taskID}
	}
	ref.Type = protocol.SniffFile(headOf(real), ref.Name)
	app := strings.HasPrefix(ref.Type, "video/") || strings.HasPrefix(ref.Type, "audio/") || strings.Contains(ref.Type, "openxmlformats")
	switch {
	case app:
		a.openLink("file://" + escapedPath(real))
		return true
	case ref.Bytes > protocol.MediaBytesMax:
		if a.Media == nil {
			return false
		}
		a.Media.Reveal(real) // never run or loaded whole: Finder says what it is
		return true
	}
	if a.fileView != nil {
		a.fileView.closeFile()
	}
	fv := &fileViewState{open: true, link: path, linkTask: taskID, loading: true}
	a.fileView = fv
	var data []byte
	a.later(func() {
		if data, err = os.ReadFile(real); err == nil {
			ref.ID, ref.Bytes = media.SumID(data), int64(len(data))
		}
	}, func() {
		if a.fileView != fv || !fv.open {
			return
		}
		if err != nil {
			fv.loading, fv.linkErr, fv.linkMsg = false, "failed", err.Error()
			return
		}
		a.rememberPage(ref.ID, data)
		a.noteOnMac(ref.ID, real) // Show in Finder and a drag give the file itself
		m := a.med()
		if m.here == nil {
			m.here = map[string]hereFile{}
		}
		m.here[ref.ID] = hereFile{path, taskID}
		a.showLinked(fv, ref)
	})
	return true
}

// hereFile is a file opened from this Mac: the path its home knows it by.
type hereFile struct{ path, taskID string }

func headOf(path string) []byte {
	f, err := os.Open(path)
	if err != nil {
		return nil
	}
	defer f.Close()
	b := make([]byte, 8192)
	n, _ := f.Read(b)
	return b[:n]
}

// showLinked is the file a link names, its bytes known: a picture in the
// picture viewer, anything else in the file viewer.
func (a *App) showLinked(fv *fileViewState, ref protocol.MediaRef) {
	fv.ref, fv.link, fv.loading = ref, "", false
	if ref.IsImage() {
		a.fileView = nil
		a.openPicture(ref)
		return
	}
	fv.fill = a.filled(fileKind(ref))
	a.loadFile(fv)
}

// openPicture opens the viewer on this one picture (a link's, never one of
// the conversation's own: OpenViewer opened the first of those instead).
func (a *App) openPicture(ref protocol.MediaRef) {
	a.openPictures([]protocol.MediaRef{ref}, ref.ID, ui.Rect{})
}

// fetchRef is how a file's bytes are read, made on the UI thread and called
// off it: read lately, on this Mac (a copy known here, or the very file the
// task made here, checked against its id), else from the home.
func (a *App) fetchRef(ref protocol.MediaRef, got func(int64)) func(context.Context) ([]byte, error) {
	if b := a.rememberedPage(ref.ID); b != nil {
		return func(context.Context) ([]byte, error) { return b, nil }
	}
	known := a.fileOnMac(ref)
	home := a.Media.Home()
	return func(ctx context.Context) ([]byte, error) {
		if b := readAs(known, ref); b != nil {
			return b, nil
		}
		if ref.From != nil {
			if b := findMade(ref); b != nil {
				return b, nil
			}
		}
		return home.FetchSaying(ctx, ref.Path(), got)
	}
}

// readAs is path's bytes when they are ref's.
func readAs(path string, ref protocol.MediaRef) []byte {
	if path == "" {
		return nil
	}
	if st, err := os.Stat(path); err != nil || !st.Mode().IsRegular() || st.Size() != ref.Bytes {
		return nil
	}
	if b, err := os.ReadFile(path); err == nil && media.SumID(b) == ref.ID {
		return b
	}
	return nil
}

// findMadeLook is how many entries the search for a task's file looks at.
const findMadeLook = 4000

// findMade is a file a task showed, found in its own folders on this Mac by
// name and size, and only when its bytes are the file's.
func findMade(ref protocol.MediaRef) (out []byte) {
	id := ref.From.TaskID
	if ref.Name == "" || id == "" || ref.Bytes <= 0 || ref.Bytes > protocol.MediaBytesMax || id != filepath.Base(id) || strings.HasPrefix(id, ".") {
		return nil
	}
	end := time.Now().Add(300 * time.Millisecond)
	for _, in := range []string{"evidence", "scratch"} {
		n := 0
		_ = filepath.WalkDir(filepath.Join(hints.DataDir(), in, id), func(p string, d fs.DirEntry, err error) error {
			if n++; n > findMadeLook || time.Now().After(end) {
				return filepath.SkipAll
			}
			if err != nil {
				return nil
			}
			if d.IsDir() && (d.Name() == ".git" || d.Name() == "node_modules") {
				return filepath.SkipDir
			}
			if d.Type().IsRegular() && d.Name() == ref.Name {
				if out = readAs(p, ref); out != nil {
					return filepath.SkipAll
				}
			}
			return nil
		})
		if out != nil {
			return out
		}
	}
	return nil
}
