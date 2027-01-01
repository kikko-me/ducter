package views

import (
	"context"
	"encoding/base64"
	"fmt"
	"math"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/transfer"
	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/media"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// Pictures in the conversation and in a task (D206, design/media.md). A
// picture is added to a composer (the picker, ⌘V, a drop), scaled and
// uploaded at once, and sent with the words by its id; the words are never
// lost: a picture that didn't go keeps the message, with Retry. In a
// message, one picture keeps its own shape; 2–4 sit in a tidy grid; more
// show "+n" on the last tile. A tap opens the viewer: ←/→ through every
// picture of this conversation (or task), Space or Esc closes, ⌘C copies,
// Save, 来自 {task}, and the picture drags out to Finder.

// MediaHands is the app's hands for pictures on macOS (main.go); nil in
// tests that don't need them (no picker, no pasteboard).
type MediaHands interface {
	// Home is where pictures go and come from (the home's http base and
	// this device's token).
	Home() media.Home
	// PickFiles asks macOS for pictures or any other files (an open panel,
	// several at once; D259).
	PickFiles(title string) ([]string, error)
	// PastedImage is a picture on the pasteboard, its bytes as copied; ok false
	// when there is none.
	PastedImage() (data []byte, name string, ok bool)
	// PastedFiles are files copied in Finder, of any kind (D259).
	PastedFiles() []string
	// CopyImage puts a picture on the pasteboard (PNG).
	CopyImage(png []byte) error
	// Save keeps a picture in the user's Downloads; returns where.
	Save(name string, data []byte) (string, error)
	// OpenLocal keeps a copy of a file a task showed in this Mac's own
	// temporary folder and opens it in its app (D239: a kind Ducter can't
	// show; never the home's address).
	OpenLocal(name string, data []byte) error
	// Reveal shows a file on this Mac selected in a Finder window (D578:
	// Show in Finder).
	Reveal(path string)
}

// attach is one picture in a composer's tray, or of a message on its way;
// D259: or any other file, which goes up as it is (file holds its bytes).
type attach struct {
	key      string
	name     string
	file     []byte
	prep     *media.Prepared
	bmp      *ui.Bitmap
	progress float64
	ref      *protocol.MediaRef
	err      error
	// path is where the file was read on this Mac (a file sent as it is), or "".
	path string
}

func (x *attach) ready() bool  { return x.ref != nil }
func (x *attach) failed() bool { return x.err != nil }

// pic is a picture fetched from the home, by its path.
type pic struct {
	bmp     *ui.Bitmap
	data    []byte
	loading bool
	failed  bool
	at      time.Time // when it arrived (the fade)
}

// mediaState is the pictures' own state on App.
type mediaState struct {
	pics     map[string]*pic
	previews map[string]*ui.Bitmap
	// trays are the composers' pictures: "conv", "task:<id>", "nt".
	trays map[string][]*attach
	// note is the tray's one line (Up to 10, too big…), per tray.
	note map[string]string
	// taskWait are messages to a task whose pictures are still going up.
	taskWait []*taskWait
	viewer   *viewerState
	n        int
	// asked is when fresh keys were last asked for, per id (D242).
	asked map[string]time.Time
	// tileAt is where each picture's tile sat last frame (D286).
	tileAt map[string]ui.Rect
	// glimpses are the file cards' glimpses, per id (D286).
	glimpses map[string]*glimpse
	// linked is the file each link opened last (D1093), by task and path: a second open shows it at once
	// while the home is asked again.
	linked map[string]protocol.MediaRef
	// filled stands in for this Mac's local prefs (D567: the kinds read
	// filling the window) when there are none (tests).
	filled map[string]bool
	// pixelRatio is the window's backing scale, read while painting (D842: actual size is one
	// picture pixel to one device pixel).
	pixelRatio float32
	// D578 (fileonmac.go): where files are on this Mac when there are no
	// local prefs (tests), the last look at each, and the copies fetched
	// for a drag out.
	onMac     map[string]string
	onMacSeen map[string]onMacSeen
	copies    map[string]*fileCopy
	// kept are the pages (HTML files) read lately, newest first
	// (D920, fileview.go rememberPage).
	kept []keptPage
	// here are the files opened from this Mac by id (D1094), and afterOpen what waits for the home
	// to have one of them.
	here      map[string]hereFile
	afterOpen map[string]func(protocol.ServerFrame)
}

type keptPage struct {
	id string
	b  []byte
}

type taskWait struct {
	taskID, text, clientID string
	mode                   string // D268: steer | queue | ""
	atts                   []*attach
	points                 []protocol.AppPoint  // D706
	quotes                 []protocol.LineQuote // D1160
	piece                  string               // the thing of its list it is about
	at                     time.Time
}

func (a *App) med() *mediaState {
	m := &a.media
	if m.pics == nil {
		m.pics, m.previews, m.trays, m.note = map[string]*pic{}, map[string]*ui.Bitmap{}, map[string][]*attach{}, map[string]string{}
	}
	return m
}

// onUI runs fn on the UI thread (inline in tests).
func (a *App) onUI(fn func()) {
	if a.Win == nil {
		fn()
		return
	}
	a.Win.Update(fn)
}

// later runs work off the UI thread, then done on it (both inline in tests).
func (a *App) later(work func(), done func()) {
	if a.laterBy != nil {
		a.laterBy(work, done)
		return
	}
	if a.Win == nil {
		work()
		done()
		return
	}
	go func() {
		work()
		a.Win.Update(done)
	}()
}

// ---------- adding pictures ----------

// pictureExt says whether a file's name is a picture the Mac makes ready
// (scales and re-encodes); anything else goes as the file it is (D259).
func pictureExt(name string) bool {
	switch strings.TrimPrefix(strings.ToLower(filepath.Ext(name)), ".") {
	case "png", "jpg", "jpeg", "gif", "webp":
		return true
	}
	return false
}

// AddPictureFiles adds files to a composer's tray (a pick, a drop, files
// copied in Finder): a picture made ready, any other file as it is (D259).
// A file over the home's cap is said in the tray's line, never added.
func (a *App) AddPictureFiles(tray string, paths []string) {
	for _, p := range paths {
		st, err := os.Stat(p)
		if err != nil || st.IsDir() {
			continue
		}
		if st.Size() > protocol.MediaFileMax {
			a.med().note[tray] = a.tooBigLine()
			continue
		}
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		if pictureExt(p) {
			a.AddPicture(tray, data, filepath.Base(p))
		} else {
			a.addFileFrom(tray, data, filepath.Base(p), p)
		}
	}
}

// tooBigLine says the cap (D259).
func (a *App) tooBigLine() string {
	return a.L.T("media.tooBig", protocol.MediaFileMax/(1024*1024))
}

// AddFile adds a file that isn't a picture to a tray; it starts going up at
// once, as it is (D259).
func (a *App) AddFile(tray string, data []byte, name string) { a.addFileFrom(tray, data, name, "") }

// addFileFrom is AddFile for a file read from path on this Mac (D578: once
// it lands, its card offers Show in Finder for that file).
func (a *App) addFileFrom(tray string, data []byte, name, path string) {
	m := a.med()
	if len(m.trays[tray]) >= protocol.MediaPerMessage {
		m.note[tray] = a.L.T("media.tooMany")
		return
	}
	if len(data) > protocol.MediaFileMax {
		m.note[tray] = a.tooBigLine()
		return
	}
	if name == "" {
		name = a.L.T("media.file")
	}
	m.n++
	x := &attach{key: fmt.Sprintf("a%d", m.n), name: name, file: data, path: path}
	m.trays[tray] = append(m.trays[tray], x)
	delete(m.note, tray)
	a.upload(x)
}

// AddPicture adds one picture's bytes to a tray: it is made small and
// starts going up at once.
func (a *App) AddPicture(tray string, data []byte, name string) {
	m := a.med()
	if len(m.trays[tray]) >= protocol.MediaPerMessage {
		m.note[tray] = a.L.T("media.tooMany")
		return
	}
	m.n++
	x := &attach{key: fmt.Sprintf("a%d", m.n), name: name}
	m.trays[tray] = append(m.trays[tray], x)
	delete(m.note, tray)
	var prep *media.Prepared
	var err error
	a.later(func() { prep, err = media.Prepare(data) }, func() {
		if err != nil {
			// D259: what the Mac can't read as a picture (HEIC, a broken one)
			// goes as the file it is, in the same place in the tray.
			if len(data) > protocol.MediaFileMax {
				a.dropAttach(tray, x)
				m.note[tray] = a.tooBigLine()
				return
			}
			x.file = data
			if x.name == "" {
				x.name = a.L.T("media.file")
			}
			a.upload(x)
			return
		}
		x.prep = prep
		x.bmp = ui.NewBitmap(prep.Image)
		a.upload(x)
	})
}

func (a *App) dropAttach(tray string, x *attach) {
	m := a.med()
	list := m.trays[tray]
	for i, y := range list {
		if y == x {
			m.trays[tray] = append(list[:i:i], list[i+1:]...)
			return
		}
	}
}

// upload sends one picture up; what waits for it goes when it lands.
func (a *App) upload(x *attach) {
	if a.Media == nil || (x.prep == nil && x.file == nil) {
		x.err = fmt.Errorf("pictures can't be sent here")
		return
	}
	x.err, x.progress = nil, 0
	home := a.Media.Home()
	var ref protocol.MediaRef
	var err error
	a.later(func() {
		progress := func(f float64) {
			if a.Win != nil {
				a.Win.Update(func() { x.progress = f })
			}
		}
		if x.file != nil {
			ref, err = home.UploadFile(context.Background(), x.file, x.name, progress)
		} else {
			ref, err = home.Upload(context.Background(), x.prep, x.name, progress)
		}
	}, func() {
		if err != nil {
			x.err = err
			return
		}
		x.ref, x.progress = &ref, 1
		if x.file != nil && x.path != "" {
			a.noteOnMac(ref.ID, x.path) // D578: the same bytes, so the same file
		}
		a.flushMediaSends()
	})
}

// retryPictures sends again what didn't go up.
func (a *App) retryPictures(atts []*attach) {
	for _, x := range atts {
		if x.failed() {
			a.upload(x)
		}
	}
}

func allReady(atts []*attach) bool {
	for _, x := range atts {
		if !x.ready() {
			return false
		}
	}
	return true
}

func anyFailed(atts []*attach) bool {
	for _, x := range atts {
		if x.failed() {
			return true
		}
	}
	return false
}

func idsOf(atts []*attach) []string {
	var ids []string
	for _, x := range atts {
		if x.ref != nil {
			ids = append(ids, x.ref.ID)
		}
	}
	return ids
}

func refsOf(atts []*attach) []protocol.MediaRef {
	var out []protocol.MediaRef
	for _, x := range atts {
		if x.ref != nil {
			out = append(out, *x.ref)
		}
	}
	return out
}

// takeTray empties a tray, handing its pictures to a message.
func (a *App) takeTray(tray string) []*attach {
	m := a.med()
	atts := m.trays[tray]
	delete(m.trays, tray)
	delete(m.note, tray)
	return atts
}

// flushMediaSends sends every message whose pictures are all up now.
func (a *App) flushMediaSends() {
	for i := range a.pending {
		p := &a.pending[i]
		if len(p.atts) > 0 && !p.sent && allReady(p.atts) {
			p.sent = true
			a.send(protocol.Send{T: "send", Text: p.text, ClientID: p.clientID, Media: idsOf(p.atts), Reply: p.reply.want(), Refs: p.refs, Quotes: quoteWants(p.quotes), Spoken: p.spoken})
		}
	}
	m := a.med()
	keep := m.taskWait[:0]
	for _, w := range m.taskWait {
		if allReady(w.atts) {
			a.sendToTaskWith(w.taskID, w.text, w.clientID, w.mode, w.atts, w.points, w.quotes, w.piece)
			continue
		}
		keep = append(keep, w)
	}
	m.taskWait = keep
}

// pasteInto takes a picture from the pasteboard into a tray; false when
// there is none (the text field pastes its text as always).
func (a *App) pasteInto(tray string) bool {
	if a.Media == nil {
		return false
	}
	// D259: files copied in Finder go as themselves (a picture among them made ready).
	if files := a.Media.PastedFiles(); len(files) > 0 {
		a.AddPictureFiles(tray, files)
		return true
	}
	data, name, ok := a.Media.PastedImage()
	if !ok {
		return false
	}
	a.AddPicture(tray, data, name)
	return true
}

// pickInto asks macOS for pictures or files and adds them to a tray.
func (a *App) pickInto(tray string) {
	if a.Media == nil {
		return
	}
	var paths []string
	a.later(func() { paths, _ = a.Media.PickFiles(a.L.T("media.add")) }, func() { a.AddPictureFiles(tray, paths) })
}

// pasteFiles is a composer's paste (issue #68: ⌘V arrives as the Edit
// menu's paste: command, never as a key): files copied in Finder go to the
// tray as themselves, and a picture goes there when the pasteboard holds no
// words of its own (a screenshot, Copy in Preview); words paste as words. It
// says whether it took the paste.
func (a *App) pasteFiles(tray, text string) bool {
	if tray == "" || a.Media == nil {
		return false
	}
	if files := a.Media.PastedFiles(); len(files) > 0 {
		a.AddPictureFiles(tray, files)
		return true
	}
	if !pictureLabel(text) {
		return false
	}
	return a.pasteInto(tray)
}

// pictureFile is a picture's file name, alone.
var pictureFile = regexp.MustCompile(`(?i)^[^\n/\\]{1,200}\.(png|jpe?g|gif|webp|heic|heif|tiff?|bmp|avif|svg)$`)

// pictureLabel (D1124) says whether the words beside a picture on the pasteboard
// are only its label: nothing, its address (Safari's Copy Image) or its file
// name. Any other words are what was copied, and the picture their rendering
// (a table from Excel).
func pictureLabel(text string) bool {
	s := strings.TrimSpace(text)
	if s == "" || pictureFile.MatchString(s) {
		return true
	}
	if strings.ContainsAny(s, " \t\r\n") {
		return false
	}
	u, err := url.Parse(s)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https" || u.Scheme == "file" || u.Scheme == "data" || u.Scheme == "blob")
}

// pictureKeys is ⌘V in a composer: a picture on the pasteboard goes to the
// tray instead of its name into the words.
func (a *App) pictureKeys(tray string, k ui.TextKey) bool {
	return k.Key == ui.KeyV && k.Mods == ui.Cmd && a.pasteInto(tray)
}

// takeDrops adds the picture files dropped on e to a tray, and says
// whether files are over it now.
func (a *App) takeDrops(e ui.Element, tray string) bool {
	if paths := e.DroppedFiles(); len(paths) > 0 {
		a.AddPictureFiles(tray, paths)
	}
	return e.FileDragOver()
}

// ---------- fetching ----------

// picture is a picture from the home by its path, fetched once (kept by
// its id: a fresh key is the same picture, D242).
func (a *App) picture(path string) *pic {
	m := a.med()
	id := protocol.MediaID(path)
	p := m.pics[id]
	if p != nil {
		return p
	}
	p = &pic{loading: true}
	m.pics[id] = p
	if k := path[strings.IndexByte(path, '=')+1:]; protocol.KeyStale(k, a.Now()) {
		a.askKeys(id)
	}
	if a.Media == nil {
		p.loading, p.failed = false, true
		return p
	}
	home := a.Media.Home()
	var data []byte
	var bmp *ui.Bitmap
	var err error
	held := a.rememberedPage(id) // D1093: a linked picture that came whole with its answer
	a.later(func() {
		if held != nil {
			data = held
		} else {
			data, err = home.Fetch(context.Background(), path)
		}
		if err == nil {
			img, derr := media.Decode(data)
			if derr != nil {
				err = derr
				return
			}
			bmp = ui.NewBitmap(img)
		}
	}, func() {
		p.loading = false
		if err != nil {
			p.failed = true
			a.keyMaybeOld(err, id)
			return
		}
		p.bmp, p.data, p.at = bmp, data, a.Now()
	})
	return p
}

// askKeys asks the home for fresh keys for ids (D242), at most once a
// minute per id; the answer (media_keys) fetches what failed again.
func (a *App) askKeys(ids ...string) {
	m := a.med()
	if m.asked == nil {
		m.asked = map[string]time.Time{}
	}
	now := a.Now()
	var want []string
	for _, id := range ids {
		if id != "" && now.Sub(m.asked[id]) > time.Minute {
			m.asked[id] = now
			want = append(want, id)
		}
	}
	if len(want) > 0 {
		a.send(protocol.MediaKeysReq{T: "media_keys", IDs: want})
	}
}

// keyMaybeOld: a fetch the home said no to may have had a key past its
// time; ask for a fresh one.
func (a *App) keyMaybeOld(err error, ids ...string) {
	if err != nil && strings.Contains(err.Error(), "404") {
		a.askKeys(ids...)
	}
}

// keysCame keeps fresh keys and tries again what failed with old ones: a
// picture, and the open file.
func (a *App) keysCame(keys map[string]string) {
	protocol.SetFreshKeys(keys)
	m := a.med()
	for id := range keys {
		if p := m.pics[id]; p != nil && p.failed {
			delete(m.pics, id)
		}
	}
	if fv := a.fileView; fv != nil && fv.failed {
		if _, ok := keys[fv.ref.ID]; ok {
			a.loadFile(fv)
		}
	}
}

// preview is a ref's ~16 px preview as a bitmap (drawn blurred, big).
func (a *App) preview(ref *protocol.MediaRef) *ui.Bitmap {
	if ref == nil || ref.Preview == "" {
		return nil
	}
	m := a.med()
	if b, ok := m.previews[ref.ID]; ok {
		return b
	}
	var b *ui.Bitmap
	if i := strings.IndexByte(ref.Preview, ','); i > 0 {
		if raw, err := base64.StdEncoding.DecodeString(ref.Preview[i+1:]); err == nil {
			if img, err := media.Decode(raw); err == nil {
				b = ui.NewBitmap(img)
			}
		}
	}
	m.previews[ref.ID] = b
	return b
}

// ---------- the grid ----------

// mediaItem is one picture of a message: from the Log (ref) or still on
// its way from this Mac (att).
type mediaItem struct {
	ref *protocol.MediaRef
	att *attach
}

func (it mediaItem) size() protocol.Size {
	if it.ref != nil && it.ref.W > 0 {
		return protocol.Size{W: it.ref.W, H: it.ref.H}
	}
	if it.att != nil && it.att.prep != nil {
		return protocol.Size{W: it.att.prep.W, H: it.att.prep.H}
	}
	return protocol.Size{}
}

// mediaMaxH is how tall a single picture may stand in a message.
const mediaMaxH = 360

// gridSize is the grid's size in points for a column colW wide: at most
// 70% of it (and 440); a single picture also fits under mediaMaxH.
func gridSize(g protocol.GridLayout, colW float32) (float32, float32) {
	w := min(colW*0.7, 440)
	if len(g.Tiles) >= 5 {
		w = min(colW*0.78, 500) // D286: every picture of a trip shows
	}
	h := w * float32(g.Aspect)
	if g.Single && h > mediaMaxH {
		h = mediaMaxH
		w = h / float32(g.Aspect)
	}
	return w, h
}

// split sorts a message's media into pictures and files.
func split(refs []protocol.MediaRef) (pics, files []protocol.MediaRef) {
	for _, r := range refs {
		if r.IsImage() {
			pics = append(pics, r)
		} else {
			files = append(files, r)
		}
	}
	return
}

// colWidth is the conversation column's width now.
func (a *App) colWidth() float32 {
	w := float32(convWidth)
	if a.winW > 0 {
		w = min(w, a.winW-2*a.T.S5)
	}
	if a.landOver() { // D1297: the panel over the map, not the window
		w = min(w, panelRect(a.landWide(), a.winH).W-2*a.T.S5)
	}
	if a.land.card { // the map's card is narrower still: what fits in it, and what its Go has room to say, go by it
		w = min(w, a.land.cardW+2*a.T.S5)
	}
	return max(w, 240)
}

// messageMedia is a message's pictures (the grid) and files (one line each),
// on the user's side (end) or the partner's. scope is the viewer's list:
// "conv" or "task:<id>".
func (a *App) messageMedia(c *ui.Context, key string, refs []protocol.MediaRef, atts []*attach, end bool, scope string) {
	t := a.T
	pics, files := split(refs)
	var items []mediaItem
	for i := range pics {
		items = append(items, mediaItem{ref: &pics[i]})
	}
	var sending []*attach
	for _, x := range atts {
		if x.file != nil {
			sending = append(sending, x)
			continue
		}
		items = append(items, mediaItem{att: x})
	}
	if len(items) == 0 && len(files) == 0 && len(sending) == 0 {
		return
	}
	ui.Column(c.Key("media:" + key)).Gap(t.S1).AlignItems(alignOf(end)).Children(func() {
		if len(items) > 0 {
			a.mediaGrid(c, key, items, end, scope)
		}
		for _, set := range fileGroups(files) {
			if end {
				a.fileSet(c, set)
				continue
			}
			// D566: what Ducter made can be kept in Nowledge Mem: one quiet line under its card.
			ui.Column(c.Key("fc-keep:" + set[0].ID)).Gap(2).Children(func() {
				a.fileSet(c, set)
				a.memKeepCard(c, set[0])
				// The set's others are kept from the viewer; one that waits or failed says so here too.
				for _, f := range set[1:] {
					if look := a.memKeepLook(f); look != "" && look != "save" && look != "saved" {
						a.memKeepLine(c, f, look)
					}
				}
			})
		}
		for _, x := range sending {
			a.sendingFileCard(c, x)
		}
	})
}

// askFiles draws what a task showed with its question, on the card itself
// (D640, #254): the same pictures and file rows a message uses (D206),
// so the person sees them before they answer, wherever the card is shown.
func (a *App) askFiles(c *ui.Context, d *store.DecisionState, scope string) {
	if d == nil || len(d.Media) == 0 {
		return
	}
	a.messageMedia(c, "ask-media:"+d.DecisionID, d.Media, nil, false, scope)
}

// attRef is the ref a file on its way stands for: its kind from its name
// (the home reads the bytes once it lands).
func attRef(x *attach) protocol.MediaRef {
	if x.ref != nil {
		return *x.ref
	}
	return protocol.MediaRef{ID: x.key, Type: "application/octet-stream", Bytes: int64(len(x.file)), Name: x.name}
}

func alignOf(end bool) ui.Align {
	if end {
		return ui.End
	}
	return ui.Start
}

func (a *App) mediaGrid(c *ui.Context, key string, items []mediaItem, end bool, scope string) {
	t := a.T
	sizes := make([]protocol.Size, len(items))
	for i, it := range items {
		sizes[i] = it.size()
	}
	g := protocol.Grid(sizes)
	w, h := gridSize(g, a.colWidth())
	// D210: in an opened task a picture stays small (the transcript is for
	// reading); a click opens it big.
	if strings.HasPrefix(scope, "task:") {
		if f := min(240/w, 224/h, 1); f < 1 {
			w, h = w*f, h*f
		}
	}
	if a.land.card {
		if f := min(300/w, 168/h, 1); f < 1 { // D1288: the map's card is narrow, and the answers stay in sight
			w, h = w*f, h*f
		}
	}
	gap := t.MediaGap
	r := t.BubbleRadius
	box := ui.Box(c.Key("grid:"+key)).Size(w, h).Shrink(0).Clip()
	if end {
		box.Radius(r[0], r[1], r[2]*0.6, r[3])
	} else {
		box.Radius(r[0], r[1], r[2], r[3]*0.6)
	}
	box.Children(func() {
		for _, tl := range g.Tiles {
			it := items[tl.I]
			x0, y0 := float32(tl.X)*w, float32(tl.Y)*w
			tw, th := float32(tl.W)*w, float32(tl.H)*w
			// The hairline between tiles: each tile gives up half of it on its inner sides.
			if tl.X > 0 {
				x0 += gap / 2
				tw -= gap / 2
			}
			if tl.X+tl.W < 0.999 {
				tw -= gap / 2
			}
			if tl.Y > 0 {
				y0 += gap / 2
				th -= gap / 2
			}
			if g.Single {
				tw, th = w, h
			} else if tl.Y+tl.H < float64(g.Aspect)-0.001 {
				th -= gap / 2
			}
			a.mediaTile(c, fmt.Sprintf("%s:%d", key, tl.I), it, x0, y0, tw, th, tl.More, func(from ui.Rect) {
				if it.ref != nil {
					a.OpenViewerFrom(scope, it.ref.ID, from, picturesOf(items))
				}
			})
		}
	})
}

// mediaTile is one tile: the preview (or the sunken paper) under the
// picture, which fades in; "+n" over the last; the ring while it goes up.
func (a *App) mediaTile(c *ui.Context, key string, it mediaItem, x, y, w, h float32, more int, open func(from ui.Rect)) {
	t := a.T
	label := a.L.T("media.image")
	tile := ui.Box(c.Key("tile:"+key)).Absolute().Left(x).Top(y).Size(w, h).Background(t.SurfaceSunken).Clip().Label(label)
	if it.ref != nil {
		tile.Role(ui.RoleButton).Cursor(ui.CursorPointer).Focusable()
		// D286: where it sits, for the viewer to grow out of and shrink back into.
		m := a.med()
		if m.tileAt == nil {
			m.tileAt = map[string]ui.Rect{}
		}
		if b := tile.Bounds(); b.W > 0 {
			m.tileAt[it.ref.ID] = b
		}
		// A gentle press: the picture sinks into its clay a little.
		if tile.Pressed() {
			tile.AnimatePose(ui.Pose{Scale: 0.965}, t.Snappy)
		} else {
			tile.AnimatePose(ui.Pose{}, t.Snappy)
		}
	}
	tile.Children(func() {
		var bmp *ui.Bitmap
		arrived := time.Time{}
		switch {
		case it.att != nil:
			bmp = it.att.bmp
		case it.ref != nil:
			if pv := a.preview(it.ref); pv != nil {
				ui.Image(c, pv).Size(w, h).Fit(ui.Cover).Absolute().Left(0).Top(0).AccessHidden(true)
			}
			p := a.picture(it.ref.ThumbPath())
			bmp, arrived = p.bmp, p.at
		}
		if bmp != nil {
			img := ui.Image(c.Key("img"), bmp).Size(w, h).Fit(ui.Cover).Absolute().Left(0).Top(0).AccessHidden(true)
			if !arrived.IsZero() && !c.Preferences().ReduceMotion {
				img.Opacity(img.Animate("fade", 1, t.EnterDur))
			}
		}
		if more > 0 {
			ui.Box(c).Absolute().Left(0).Top(0).Size(w, h).Background(t.Lightbox.Alpha(0.5)).Children(func() {
				ui.Row(c).Fill().Justify(ui.Center).AlignItems(ui.Center).Children(func() {
					uiText(c, fmt.Sprintf("+%d", more)).FontSize(t.XL).FontWeight(700).TextColor(t.LightboxInk)
				})
			})
		}
		if x := it.att; x != nil && (!x.ready() || x.failed()) {
			ui.Box(c).Absolute().Left(w/2-16).Top(h/2-16).Size(32, 32).Draw(drawUploadRing(x.progress, x.failed(), t.LightboxInk, t.Lightbox, t.Failed.Ink))
			if !x.failed() && a.Win != nil {
				c.After(120 * time.Millisecond)
			}
		}
	})
	if tile.Clicked() && open != nil {
		open(tile.Bounds())
	}
}

// drawUploadRing is the thin ring on a picture going up: a track, the part sent,
// and a cross when it didn't go.
func drawUploadRing(frac float64, failed bool, ink, ground, bad ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy, rad := r.X+r.W/2, r.Y+r.H/2, r.W/2-2
		var bg ui.Path
		bg.Circle(cx, cy, rad+2)
		p.FillPath(&bg, ground.Alpha(0.62))
		var track ui.Path
		track.Circle(cx, cy, rad-2)
		p.StrokePath(&track, 2.5, ink.Alpha(0.28))
		if failed {
			var x ui.Path
			x.MoveTo(cx-4, cy-4).LineTo(cx+4, cy+4).MoveTo(cx+4, cy-4).LineTo(cx-4, cy+4)
			p.StrokePath(&x, 2, ink)
			return
		}
		if frac > 0 {
			arc := ringFromTop(cx, cy, rad-2)
			arc.Trim(0, float32(min(1, frac)))
			p.StrokePath(&arc, 2.5, ink)
		}
	}
}

// ringFromTop is a circle drawn clockwise from 12 o'clock (a progress arc's start).
func ringFromTop(cx, cy, r float32) ui.Path {
	const k = 0.5522847498
	var p ui.Path
	p.MoveTo(cx, cy-r)
	p.CubeTo(cx+r*k, cy-r, cx+r, cy-r*k, cx+r, cy)
	p.CubeTo(cx+r, cy+r*k, cx+r*k, cy+r, cx, cy+r)
	p.CubeTo(cx-r*k, cy+r, cx-r, cy+r*k, cx-r, cy)
	p.CubeTo(cx-r, cy-r*k, cx-r*k, cy-r, cx, cy-r)
	return p
}

// ---------- the composer's tray ----------

// tray is the pictures waiting in a composer, above its words: each with
// Remove, the ring while it goes up, Retry when it didn't; then one line
// when something couldn't be added.
func (a *App) picTray(c *ui.Context, tray string) {
	t := a.T
	m := a.med()
	list := m.trays[tray]
	note := m.note[tray]
	if len(list) == 0 && note == "" {
		return
	}
	ui.Column(c.Key("tray:"+tray)).Gap(t.S1).Padding(t.S2, 0, 0, 0).Children(func() {
		if len(list) > 0 {
			ui.Row(c).Gap(t.S2).Wrap().Children(func() {
				for _, x := range list {
					a.trayTile(c, tray, x)
				}
			})
		}
		if anyFailed(list) {
			ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
				uiText(c, a.L.T("media.failed")).FontSize(t.XS).FontWeight(700).TextColor(t.Failed.Ink)
				if a.button(c, a.L.T("media.retry"), btnText, t.ControlSM, t.Surface) {
					a.retryPictures(list)
				}
			})
		}
		if note != "" {
			uiText(c, note).FontSize(t.XS).TextColor(t.InkMuted).Role(ui.RoleStatus)
		}
	})
}

// trayTileSize is a tray tile's edge.
const trayTileSize = 64

// trayFileWidth is a file's tile in the tray (D259).
const trayFileWidth = 128

func (a *App) trayTile(c *ui.Context, tray string, x *attach) {
	t := a.T
	s := float32(trayTileSize)
	w := s
	if x.file != nil {
		w = trayFileWidth // D259: a file is its drawn kind over its name, a little wider
	}
	ui.Box(c.Key("tt:"+x.key)).Size(w, s).Shrink(0).Children(func() {
		bg := t.SurfaceSunken
		if x.file != nil {
			bg = t.Surface
		}
		ui.Box(c).Size(w, s).Radius(t.RadiusSM).Background(bg).Clip().Children(func() {
			if x.bmp != nil {
				ui.Image(c, x.bmp).Size(s, s).Fit(ui.Cover).AccessHidden(true)
			}
			if x.file != nil {
				ui.Column(c).Size(w, s).Padding(t.S2, t.S2, t.S2, t.S2).Gap(3).Justify(ui.Center).Label(x.name).Children(func() {
					a.fileBadge(c, attRef(x), 17)
					uiText(c, x.name).FontSize(t.XS).FontWeight(700).TextColor(t.Ink).MaxLines(2).MinWidth(0).Tooltip(x.name)
				})
			}
			if !x.ready() || x.failed() {
				if x.file != nil {
					// D286: a file goes up under a calm bar along its foot.
					if x.failed() {
						ui.Box(c).Absolute().Left(w-24).Top(4).Size(20, 20).Draw(drawUploadRing(x.progress, true, t.Ink, t.SurfaceSunken, t.Failed.Ink))
					} else {
						ui.Box(c).Absolute().Left(t.S2).Top(s - 9).Children(func() { a.calmBar(c, w-2*t.S2, x.progress, t.Family[attRef(x).Family()]) })
					}
				} else {
					ui.Box(c).Absolute().Left(s/2-13).Top(s/2-13).Size(26, 26).Draw(drawUploadRing(x.progress, x.failed(), t.LightboxInk, t.Lightbox, t.Failed.Ink))
				}
				if !x.failed() && a.Win != nil {
					c.After(120 * time.Millisecond)
				}
			}
		})
		// D286: Remove is a small clay pebble on the corner, not a black hole.
		rm := ui.Box(c.Key("rm")).Absolute().Left(w-15).Top(-5).Size(20, 20).Radius(10).Background(t.Surface).
			Shadow(0, 2, 0, 0, t.Line).Role(ui.RoleButton).Label(a.L.T("media.remove")).Cursor(ui.CursorPointer).Focusable()
		col := t.InkSoft
		if rm.Hovered() {
			col = t.Ink
		}
		rm.Draw(drawCrossSmall(col))
		if rm.Pressed() {
			rm.AnimatePose(ui.Pose{Scale: 0.88}, t.Snappy)
		} else {
			rm.AnimatePose(ui.Pose{}, t.Snappy)
		}
		if rm.Clicked() {
			a.dropAttach(tray, x)
		}
	})
}

// attachLead is the composer's leading control, or nil where nothing can be
// attached (D584): then the words keep the inset clear of the round edge
// instead of starting where a missing button would have stood.
func (a *App) attachLead(c *ui.Context, tray string) func() {
	if a.Media == nil {
		return nil
	}
	return func() { a.addPicturesButton(c, tray) }
}

// addPicturesButton is the composer's 添加文件或图片 / Add files or pictures:
// the attach mark (D273), since D259 it takes any file.
func (a *App) addPicturesButton(c *ui.Context, tray string) {
	t := a.T
	if a.Media == nil {
		return
	}
	_ = t
	// D547: one of the composer's row, the same size and round as Send.
	if a.roundButton(c, a.L.T("media.add"), btnText, drawAttach) {
		a.pickInto(tray)
	}
}

// drawAttach is the attach mark (D273): a paperclip of three legs, tilted
// 40°, the same shape as the web's AttachMark. The picture mark stays for
// where it means a picture.
func drawAttach(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		const s = 0.92
		sin, cos := float32(math.Sin(40*math.Pi/180)), float32(math.Cos(40*math.Pi/180))
		pt := func(x, y float32) (float32, float32) {
			x, y = x*s, y*s
			return cx + x*cos - y*sin, cy + x*sin + y*cos
		}
		const k = 0.5523
		var f ui.Path
		f.MoveTo(pt(-3.6, 5.6))
		f.LineTo(pt(-3.6, -4.6))
		// over the top: centre (0,-4.6), r 3.6
		x1, y1 := pt(-3.6, -4.6-k*3.6)
		x2, y2 := pt(-k*3.6, -8.2)
		x3, y3 := pt(0, -8.2)
		f.CubeTo(x1, y1, x2, y2, x3, y3)
		x1, y1 = pt(k*3.6, -8.2)
		x2, y2 = pt(3.6, -4.6-k*3.6)
		x3, y3 = pt(3.6, -4.6)
		f.CubeTo(x1, y1, x2, y2, x3, y3)
		f.LineTo(pt(3.6, 5.8))
		// round the bottom: centre (1.8,5.8), r 1.8
		x1, y1 = pt(3.6, 5.8+k*1.8)
		x2, y2 = pt(1.8+k*1.8, 7.6)
		x3, y3 = pt(1.8, 7.6)
		f.CubeTo(x1, y1, x2, y2, x3, y3)
		x1, y1 = pt(1.8-k*1.8, 7.6)
		x2, y2 = pt(0, 5.8+k*1.8)
		x3, y3 = pt(0, 5.8)
		f.CubeTo(x1, y1, x2, y2, x3, y3)
		f.LineTo(pt(0, -2.6))
		p.StrokePath(&f, 1.8, col)
	}
}

// drawPicture is a framed picture: a sun over a hill.
func drawPicture(col ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		var f ui.Path
		f.MoveTo(cx-8, cy-6).LineTo(cx+8, cy-6).LineTo(cx+8, cy+6).LineTo(cx-8, cy+6).Close()
		p.StrokePath(&f, 1.8, col)
		var hill ui.Path
		hill.MoveTo(cx-8, cy+4).LineTo(cx-3, cy-1).LineTo(cx+1, cy+3).LineTo(cx+4, cy).LineTo(cx+8, cy+4)
		p.StrokePath(&hill, 1.6, col)
		var sun ui.Path
		sun.Circle(cx+3.5, cy-2.5, 1.6)
		p.FillPath(&sun, col)
	}
}

// dropHint is the one line over a composer while files are dragged over.
func (a *App) dropHint(c *ui.Context) {
	t := a.T
	uiText(c, a.L.T("media.drop")).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft).Padding(t.S2, 0, 0, 0)
}

// ---------- sending to a task ----------

// sendToTaskWith sends words and pictures straight into a task.
func (a *App) sendToTaskWith(id, text, cid, mode string, atts []*attach, points []protocol.AppPoint, quotes []protocol.LineQuote, piece string) {
	if cid == "" {
		a.nextClient++
		cid = fmt.Sprintf("t%d-%d", a.Now().UnixMilli(), a.nextClient)
	}
	sd := a.S.AddSend(id, text, cid)
	sd.At, sd.Media = a.Now(), refsOf(atts)
	sd.Refs = a.takeRefs(id, text) // D534
	sd.Points = points             // D706: a resend carries them too
	sd.Quotes = quotes             // D1160
	sd.Piece = piece
	a.send(protocol.TaskSend{T: "task_send", TaskID: id, Text: text, ClientID: cid, Media: idsOf(atts), Mode: mode, Refs: sd.Refs, Points: points, Quotes: quotes, Piece: piece})
}

// waitingTaskSends are a task's messages whose pictures are still going up.
func (a *App) waitingTaskSends(taskID string) []*taskWait {
	var out []*taskWait
	for _, w := range a.med().taskWait {
		if w.taskID == taskID {
			out = append(out, w)
		}
	}
	return out
}

// ---------- the viewer ----------

// viewerState is the picture viewer while open.
type viewerState struct {
	open  bool
	items []protocol.MediaRef
	i     int
	// D286: the tile it grew out of (once), the way it last stepped (the
	// strip follows, D1243), when it started closing (it
	// shrinks back into its tile), and the zoom and pan of the picture.
	from    ui.Rect
	dir     int
	closing time.Time
	scale   float32
	panX    float32
	panY    float32
	// D842: the quarter turn, the box and the picture's own size last frame (the tools zoom
	// around the view's centre and the navigator maps a tap), the actual size and its limits, and
	// the toolbar's calm.
	rot         float32
	box         ui.Rect
	bboxW       float32
	bboxH       float32
	actualScale float32
	minZoom     float32
	maxZoom     float32
	tools       bool
	activeAt    time.Time
	hold        bool
	dragging    bool
	navDrag     bool
	lastX       float32
	lastY       float32
	// D1243: the pictures stand on a strip, one pitch apart; slide is how far it is pulled (two
	// fingers), swiping while they pull, with their speed and when they last moved; give is a
	// step past an end, which only nudges. A press: where it went down, how far it went, whether
	// beside the picture; bareClick is a click beside it, answered in the next frame.
	pitch     float32
	slide     float32
	speed     float32
	swiping   bool
	scrollAt  time.Time
	give      bool
	settleAt  time.Time
	pressed   bool
	downX     float32
	downY     float32
	moved     float32
	clicks    int
	bareClick bool
	// D867: the viewer holds a figure card's poses instead of
	// pictures (items is empty; poseview.go).
	poses *poseSet
}

// count is how many the viewer steps through: its pictures, or its poses.
func (v *viewerState) count() int {
	if v.poses != nil {
		return len(v.poses.list)
	}
	return len(v.items)
}

// mediaOf is every picture of a scope, in order: "conv" or "task:<id>".
func (a *App) mediaOf(scope string) []protocol.MediaRef {
	var out []protocol.MediaRef
	add := func(refs []protocol.MediaRef) {
		for _, r := range refs {
			if r.IsImage() {
				out = append(out, r)
			}
		}
	}
	if id, ok := strings.CutPrefix(scope, "task:"); ok {
		task := a.S.Task(id)
		if task == nil {
			return nil
		}
		for _, ev := range task.Events {
			body, _ := ev.Typed()
			switch b := body.(type) {
			case *protocol.TaskEvent:
				add(b.Media)
			case *protocol.Report:
				add(b.Media)
			}
		}
		for _, e := range a.S.Channel {
			if e.Decision != nil && e.Decision.TaskID == id {
				add(e.Decision.Media) // D640 (#254): a question's own files
			}
		}
		return out
	}
	if scope != "conv" {
		return nil // a card's own picture (co:<id>): only what it shows
	}
	for _, e := range a.S.Channel {
		switch {
		case e.User != nil:
			add(e.User.Media)
		case e.AI != nil:
			add(e.AI.Media)
		case e.Decision != nil:
			add(e.Decision.Media) // D640 (#254): a question's own files
		}
	}
	return out
}

// picturesOf is the pictures of a message that came from the Log, in order.
func picturesOf(items []mediaItem) []protocol.MediaRef {
	var out []protocol.MediaRef
	for _, it := range items {
		if it.ref != nil {
			out = append(out, *it.ref)
		}
	}
	return out
}

// OpenViewerFrom opens the viewer on one picture of a scope, growing out of its tile at from
// (D286). own is the pictures it was shown with.
func (a *App) OpenViewerFrom(scope, id string, from ui.Rect, own []protocol.MediaRef) {
	items := a.mediaOf(scope)
	if !hasRef(items, id) {
		// D1243: this Mac may hold only the latest part of a history, and a report known from the
		// task's card comes from before it: the pictures it was shown with then stand first.
		items = append(append([]protocol.MediaRef{}, own...), items...)
	}
	a.openPictures(items, id, from)
}

// OpenViewer opens the viewer on one picture of a scope.
func (a *App) OpenViewer(scope, id string) { a.OpenViewerFrom(scope, id, ui.Rect{}, nil) }

func hasRef(items []protocol.MediaRef, id string) bool {
	return slices.ContainsFunc(items, func(r protocol.MediaRef) bool { return r.ID == id })
}

// openPictures opens the viewer on the picture id among items, each picture once. One that isn't
// among them opens nothing: never another picture in its place.
func (a *App) openPictures(items []protocol.MediaRef, id string, from ui.Rect) {
	var once []protocol.MediaRef
	at := -1
	for _, r := range items {
		if hasRef(once, r.ID) {
			continue
		}
		if r.ID == id {
			at = len(once)
		}
		once = append(once, r)
	}
	if at < 0 {
		return
	}
	a.med().viewer = &viewerState{open: true, items: once, i: at, from: from, tools: true, activeAt: a.Now(), minZoom: 1, maxZoom: 5}
}

// step moves through the pictures (no wrap); past an end the strip only gives a little.
func (v *viewerState) step(d int) {
	n := max(0, min(v.count()-1, v.i+d))
	v.slide, v.swiping = 0, false
	if n == v.i {
		if v.count() > 1 {
			v.slide, v.give = -28*float32(d), true
		}
		return
	}
	v.i, v.dir = n, d
	v.scale, v.panX, v.panY = 1, 0, 0
	v.rot = 0
}

// letGo ends a two-finger swipe: past a fifth of the view, or quick, it goes to the next picture;
// else the strip comes back.
func (v *viewerState) letGo() {
	d := 0
	switch far := min(v.box.W*0.2, 140); {
	case v.slide <= -far || v.slide < -20 && v.speed > 0.5:
		d = 1
	case v.slide >= far || v.slide > 20 && v.speed < -0.5:
		d = -1
	}
	v.slide, v.speed, v.swiping = 0, 0, false
	if d != 0 && v.i+d >= 0 && v.i+d < v.count() {
		v.step(d)
	}
}

// viewer is the picture over the dimmed page, fitted; its bar: where it
// came from, Copy, Save, the count, Close.
func (a *App) viewer(c *ui.Context) {
	m := a.med()
	v := m.viewer
	if v == nil {
		return
	}
	if !v.open {
		m.viewer = nil
		return
	}
	if v.poses != nil {
		a.poseViewer(c, v)
		return
	}
	t := a.T
	w, h := c.Size()
	if w <= 0 {
		w, h = 1100, 800
	}
	ref := v.items[v.i]
	still := c.Preferences().ReduceMotion
	closing := !v.closing.IsZero()
	if closing && (still || a.Now().Sub(v.closing) >= closeDur) {
		m.viewer = nil
		return
	}
	a.dialogBase(c, &v.open, func(back, panel ui.Element) {
		// The picture stands on the theme's own paper, as the web's (--viewer-scrim) and the pose
		// viewer (D875).
		back.Background(t.ViewerScrim)
		panel.Width(w).Height(h).Label(a.L.T("media.image"))
		// D286: the dimmed page comes and goes with the picture.
		bp := ui.Pose{}
		if closing {
			bp = ui.Pose{Fade: 1}
		}
		back.AnimatePose(bp, t.Snappy)
		now := a.Now()
		if v.activeAt.IsZero() {
			v.activeAt = now
		}
		if v.tools && !v.hold && now.Sub(v.activeAt) > 2*time.Second {
			v.tools = false
		}
		switch {
		case c.Shortcut(0, ui.KeyLeft):
			if v.scale > 1.001 {
				v.panX += 72
				v.clampPan()
				v.touch(now)
			} else {
				v.step(-1)
			}
		case c.Shortcut(0, ui.KeyRight):
			if v.scale > 1.001 {
				v.panX -= 72
				v.clampPan()
				v.touch(now)
			} else {
				v.step(1)
			}
		case c.Shortcut(0, ui.KeyUp) && v.scale > 1.001:
			v.panY += 72
			v.clampPan()
			v.touch(now)
		case c.Shortcut(0, ui.KeyDown) && v.scale > 1.001:
			v.panY -= 72
			v.clampPan()
			v.touch(now)
		case c.Shortcut(0, ui.KeySpace):
			a.closeViewer(c, v)
		case c.Shortcut(ui.Cmd, ui.KeyC):
			a.copyPicture(c, ref)
		// D842: + / =, -, 0, 1 and R.
		case c.Shortcut(0, ui.KeyEqual), c.Shortcut(ui.Shift, ui.KeyEqual):
			a.viewerZoomBy(v, 1.5, now)
		case c.Shortcut(0, ui.KeyMinus):
			a.viewerZoomBy(v, 1/1.5, now)
		case c.Shortcut(0, ui.Key0):
			v.scale, v.panX, v.panY = 1, 0, 0
			v.touch(now)
		case c.Shortcut(0, ui.Key1):
			v.scale, v.panX, v.panY = v.actualScale, 0, 0
			v.touch(now)
		case c.Shortcut(0, ui.KeyR):
			v.rot = float32((int(v.rot) + 90) % 360)
			v.scale, v.panX, v.panY = 1, 0, 0
			v.touch(now)
		}
		if v.tools {
			c.After(500 * time.Millisecond)
		}
		v.pitch = w + viewerGap
		if v.swiping {
			// The system says no end of a swipe but its momentum: fingers at rest let go too.
			if now.Sub(v.scrollAt) > 160*time.Millisecond {
				v.letGo()
			} else {
				c.After(60 * time.Millisecond)
			}
		}
		if v.give {
			v.give, v.settleAt = false, now.Add(110*time.Millisecond)
		}
		if !v.settleAt.IsZero() {
			if now.Before(v.settleAt) {
				c.After(v.settleAt.Sub(now))
			} else {
				v.slide, v.settleAt = 0, time.Time{}
			}
		}
		if v.bareClick {
			// D1243: a click beside the picture makes it smaller: zoomed, back to the fit; at the
			// fit, back into its tile.
			v.bareClick = false
			if v.pans() {
				v.scale, v.panX, v.panY = 1, 0, 0
				v.touch(now)
			} else {
				a.closeViewer(c, v)
			}
		}
		page := ui.Column(c.Key("viewer")).Fill()
		page.Children(func() {
			// D842: actual size is one picture pixel to one device pixel. The backing scale is
			// read while painting, so the next frame shows it at its own pixels.
			ui.Box(c).Size(1, 1).AccessHidden(true).IgnoreInput(true).Draw(func(p *ui.Painter, _ ui.Rect) {
				if m.pixelRatio != p.Scale() {
					m.pixelRatio = p.Scale()
					c.Invalidate()
				}
			})
			a.viewerTop(c, v)
			// The picture, fitted (a double-click shows it at its own size).
			ui.Row(c.Key("v-stage")).Grow(1).MinHeight(0).Padding(t.S2, t.S5).AlignItems(ui.Center).Gap(t.S3).Children(func() {
				a.viewerArrow(c, v, -1)
				a.viewerStage(c, v)
				a.viewerArrow(c, v, 1)
			})
			// D842: the tools, one small clay pill of the shared controls above the foot bar: the
			// surface with its ledge and drop, ink on it, in every state and both themes (the web's
			// .v-tools).
			toolsRow := ui.Row(c.Key("v-tools-row")).Justify(ui.Center).AlignItems(ui.Center).Height(t.ControlMD + t.S2 + 2)
			toolsRow.Children(func() {
				tools := ui.Row(c.Key("v-tools")).Gap(2).AlignItems(ui.Center).Padding(t.S1).
					Radius(t.Pill).Background(t.Surface).Shadow(0, 3, 0, 0, t.Line).
					Shadow(0, t.DropPressed.Y, t.DropPressed.Blur, 0, t.DropPressed.Color).
					Role(ui.RoleToolbar).Label(a.L.T("media.tools"))
				tools.IgnoreInput(!v.tools).AccessHidden(!v.tools)
				fade := float32(0)
				if !v.tools {
					fade = 1
				}
				tools.AnimatePose(ui.Pose{Fade: fade}, t.Snappy)
				tools.Children(func() { a.viewerTools(c, v, now) })
				tools.Clicked() // between its buttons is still the pill, not beside the picture
				v.hold = tools.Hovered() || toolsRow.Hovered()
			})
			// Bottom: where it came from, Copy, Save.
			ui.Row(c).Padding(t.S3, t.S5, t.S5, t.S5).Gap(t.S3).AlignItems(ui.Center).Justify(ui.Center).Children(func() {
				if ref.From != nil {
					title := a.S.Task(ref.From.TaskID).Title()
					if title != "" {
						l := uiText(c.Key("v-from"), a.L.T("media.from", title)).FontSize(t.SM).FontWeight(700).TextColor(a.viewerInk(v)).
							Cursor(ui.CursorPointer).Role(ui.RoleLink).Focusable().Label(a.L.T("media.from", title))
						if l.Clicked() {
							v.open = false
							a.OpenTask(ref.From.TaskID)
						}
						ui.Box(c).Width(t.S3)
					}
				}
				if a.viewerButton(c, a.L.T("media.copy")) {
					a.copyPicture(c, ref)
				}
				if a.viewerButton(c, a.L.T("media.save")) {
					a.savePicture(c, ref)
				}
			})
		})
		if page.Clicked() {
			v.bareClick = true
			c.Invalidate()
		}
	})
	if !v.open {
		// Esc or a click outside: shrink back into the tile first.
		v.open = true
		a.closeViewer(c, v)
	}
	if !v.closing.IsZero() && a.Win != nil {
		c.After(closeDur)
	}
}

// viewerTop is the viewer's own bar: the count clear of the traffic lights
// (a full-window sheet keeps their room), then Close (the pose viewer's too).
func (a *App) viewerTop(c *ui.Context, v *viewerState) {
	t := a.T
	ink := a.viewerInk(v)
	bl, br := chromeInset(c)
	ui.Row(c).Height(ChromeH).Padding(0, br, 0, bl).AlignItems(ui.Center).Gap(t.S3).Children(func() {
		if v.count() > 1 {
			uiText(c, a.L.T("media.count", v.i+1, v.count())).FontSize(t.SM).TextColor(ink.Alpha(0.7))
		}
		ui.Spacer(c)
		cl := ui.Box(c.Key("v-close")).Size(t.ControlMD, t.ControlMD).Radius(t.ControlMD / 2).Role(ui.RoleButton).
			Label(a.L.T("media.close")).Cursor(ui.CursorPointer).Focusable().Draw(drawCross(ink))
		if cl.Clicked() {
			a.closeViewer(c, v)
		}
	})
}

// viewerInk is the ink of the viewer's own marks: the theme's Ink on its
// paper (ViewerScrim), for pictures and poses alike (D870, D875).
func (a *App) viewerInk(_ *viewerState) ui.Color {
	return a.T.Ink
}

// closeDur is how long the picture takes to shrink back into its tile.
const closeDur = 260 * time.Millisecond

// closeViewer starts closing: the picture goes back into its tile (or
// fades), and the viewer is gone when it lands.
func (a *App) closeViewer(c *ui.Context, v *viewerState) {
	if !v.closing.IsZero() {
		return
	}
	if c.Preferences().ReduceMotion {
		a.med().viewer = nil
		return
	}
	v.closing = a.Now()
	c.Invalidate()
}

// touch wakes the toolbar and starts its idle count again (D842).
func (v *viewerState) touch(now time.Time) {
	v.activeAt = now
	v.tools = true
}

// clampPan keeps a zoomed picture's edges outside the view's.
func (v *viewerState) clampPan() {
	if v.box.W <= 0 {
		return
	}
	bx := max(0, (v.bboxW*v.scale-v.box.W)/2)
	by := max(0, (v.bboxH*v.scale-v.box.H)/2)
	v.panX = max(-bx, min(bx, v.panX))
	v.panY = max(-by, min(by, v.panY))
}

// pans reports whether the picture is larger than the view, so a drag moves it (the hand).
func (v *viewerState) pans() bool { return v.scale > 1.001 }

// panBy moves a picture larger than the view by (dx, dy) points of the view, one to one,
// held inside its edges; at the fit it stays put.
func (v *viewerState) panBy(dx, dy float32) {
	if !v.pans() {
		return
	}
	v.panX += dx
	v.panY += dy
	v.clampPan()
}

// zoomTo sets the scale keeping the point (x, y) of the picture's own box in place (D842).
func (v *viewerState) zoomTo(s, x, y float32) {
	s = max(v.minZoom, min(v.maxZoom, s))
	switch {
	case s <= v.minZoom+0.001:
		v.scale, v.panX, v.panY = v.minZoom, 0, 0
	case s <= 1.001:
		v.scale, v.panX, v.panY = s, 0, 0
	default:
		cx, cy := x-v.box.W/2, y-v.box.H/2
		k := s / v.scale
		v.panX, v.panY = cx-(cx-v.panX)*k, cy-(cy-v.panY)*k
		v.scale = s
		v.clampPan()
	}
}

// clickZoom is how far a click zooms in: the picture's own pixels where that is clearly larger, up
// to four times the fit, else two and a half times (the web's).
func clickZoom(actual float32) float32 {
	if actual >= 1.5 {
		return min(actual, 4)
	}
	return 2.5
}

// onPicture reports whether (x, y) of the stage is on the picture as it stands.
func (v *viewerState) onPicture(x, y float32) bool {
	return abs32(x-v.box.W/2-v.panX) <= v.bboxW*v.scale/2 && abs32(y-v.box.H/2-v.panY) <= v.bboxH*v.scale/2
}

// viewerZoomBy zooms from the buttons or the keys, around the view's centre (D842).
func (a *App) viewerZoomBy(v *viewerState, factor float32, now time.Time) {
	v.zoomTo(v.scale*factor, v.box.W/2, v.box.H/2)
	v.touch(now)
}

// viewerTools is the toolbar: Zoom out, the level (Fit ↔ Actual size), Zoom in, Rotate.
func (a *App) viewerTools(c *ui.Context, v *viewerState, now time.Time) {
	t := a.T
	atFit := v.scale < 1.001
	if a.iconButtonTip(c, "v-out", a.L.T("media.zoomOut"), a.L.T("media.zoomOut.key"), t.ControlSM, btnText, drawZoomMinus) {
		if v.scale > v.minZoom+0.001 {
			a.viewerZoomBy(v, 1/1.5, now)
		}
	}
	level, about := a.L.T("media.fit"), a.L.T("media.actual.key")
	if !atFit {
		level = fmt.Sprintf("%d%%", int(math.Round(float64(v.scale/max(0.0001, v.actualScale))*100)))
		about = a.L.T("media.fit.key")
	}
	// The level keeps one width, so the pill never jumps between 适合窗口 / Fit and 471%.
	ui.Row(c.Key("v-level-box")).Width(t.S7 + t.S5).Justify(ui.Center).AlignItems(ui.Center).Shrink(0).Children(func() {
		if a.quietButton(c, "v-level", level, about, true, 0) {
			if atFit {
				v.scale, v.panX, v.panY = v.actualScale, 0, 0
			} else {
				v.scale, v.panX, v.panY = 1, 0, 0
			}
			v.touch(now)
		}
	})
	if a.iconButtonTip(c, "v-in", a.L.T("media.zoomIn"), a.L.T("media.zoomIn.key"), t.ControlSM, btnText, drawZoomPlus) {
		a.viewerZoomBy(v, 1.5, now)
	}
	ui.Box(c).Size(1, t.S4).Margin(0, 3).Background(t.Line).AccessHidden(true)
	if a.iconButtonTip(c, "v-rot", a.L.T("media.rotate"), a.L.T("media.rotate.key"), t.ControlSM, btnText, drawRotate) {
		v.rot = float32((int(v.rot) + 90) % 360)
		v.scale, v.panX, v.panY = 1, 0, 0
		v.touch(now)
	}
}

// drawZoomMinus and drawZoomPlus are the tools' drawn marks.
func drawZoomMinus(fg ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		var m ui.Path
		m.MoveTo(r.X+r.W/2-5, r.Y+r.H/2).LineTo(r.X+r.W/2+5, r.Y+r.H/2)
		p.StrokePath(&m, 2, fg)
	}
}

func drawZoomPlus(fg ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		var m ui.Path
		m.MoveTo(r.X+r.W/2-5, r.Y+r.H/2).LineTo(r.X+r.W/2+5, r.Y+r.H/2)
		m.MoveTo(r.X+r.W/2, r.Y+r.H/2-5).LineTo(r.X+r.W/2, r.Y+r.H/2+5)
		p.StrokePath(&m, 2, fg)
	}
}

// drawRotate is a quarter turn clockwise: a circle open at three o'clock, the arrow at its upper
// end turning right. The web's RotateMark, point for point (its 20-unit box drawn at 18).
func drawRotate(fg ui.Color) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		u := float32(0.9)
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		ox, oy, rad := cx, cy+0.5*u, 6*u
		// From just below three o'clock round the bottom, left and top to just above it.
		const from, to = 14.0, 338.0
		var arc ui.Path
		for i := 0; i <= 40; i++ {
			d := (from + (to-from)*float64(i)/40) * math.Pi / 180
			x, y := ox+rad*float32(math.Cos(d)), oy+rad*float32(math.Sin(d))
			if i == 0 {
				arc.MoveTo(x, y)
			} else {
				arc.LineTo(x, y)
			}
		}
		p.StrokePath(&arc, 1.8, fg)
		var head ui.Path
		head.MoveTo(cx+6.2*u, cy-5.6*u).LineTo(cx+6.2*u, cy-1.4*u).LineTo(cx+2*u, cy-1.4*u)
		p.StrokePath(&head, 1.8, fg)
	}
}

func (a *App) viewerButton(c *ui.Context, label string) bool {
	t := a.T
	b := uiText(c.Key("vb:"+label), label).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).Padding(t.S2, t.S3).
		Radius(t.RadiusSM).Role(ui.RoleButton).Cursor(ui.CursorPointer).Focusable().Label(label)
	if b.Hovered() {
		b.Background(t.Ink.Alpha(0.12))
	}
	return b.Clicked()
}

func (a *App) viewerArrow(c *ui.Context, v *viewerState, d int) {
	t := a.T
	k, label := "v-prev", a.L.T("media.prev")
	if d > 0 {
		k, label = "v-next", a.L.T("media.next")
	}
	box := ui.Box(c.Key(k)).Size(t.ControlLG, t.ControlLG).Shrink(0)
	if v.count() < 2 {
		return
	}
	if (d < 0 && v.i == 0) || (d > 0 && v.i == v.count()-1) {
		// One click too many at the end gives a nudge; it is no click beside the picture.
		if box.AccessHidden(true).Clicked() {
			v.step(d)
		}
		return
	}
	box.Radius(t.ControlLG / 2).Role(ui.RoleButton).Cursor(ui.CursorPointer).Focusable().Label(label).
		Draw(drawPicChevron(a.viewerInk(v), d))
	if box.Hovered() {
		box.Background(a.viewerInk(v).Alpha(0.12))
	}
	if box.Clicked() {
		v.step(d)
	}
}

// drawPicChevron points left (d < 0) or right.
func drawPicChevron(col ui.Color, d int) func(p *ui.Painter, r ui.Rect) {
	return func(p *ui.Painter, r ui.Rect) {
		cx, cy := r.X+r.W/2, r.Y+r.H/2
		s := float32(5)
		if d < 0 {
			s = -s
		}
		var ch ui.Path
		ch.MoveTo(cx-s/2, cy-2*abs32(s)).LineTo(cx+s, cy).LineTo(cx-s/2, cy+2*abs32(s))
		p.StrokePath(&ch, 2.2, col)
	}
}

// viewerStage is the box the picture and its navigator sit in.
func (a *App) viewerStage(c *ui.Context, v *viewerState) {
	ref := v.items[v.i] // read here: a key, an arrow or a swipe may have stepped since the frame began
	box := ui.Box(c.Key("v-pic")).Grow(1).MinWidth(0).Fill()
	// Zoomed, the picture stays inside its stage: never under the bar at the top, the tools or the
	// foot bar's words (while it flies back to its tile on close it goes free again).
	if v.scale > 1.001 && v.closing.IsZero() {
		box.Clip()
	}
	box.Children(func() {
		// D1243: the ones beside it are there already, just out of view, so a swipe or a step shows
		// the next one coming at once.
		if v.closing.IsZero() && !c.Preferences().ReduceMotion {
			for _, d := range []int{-1, 1} {
				if i := v.i + d; i >= 0 && i < len(v.items) {
					a.viewerPicture(c, v, v.items[i], box.Bounds(), d)
				}
			}
		}
		a.viewerPicture(c, v, ref, box.Bounds(), 0)
	})
	a.viewerHand(c, v, box)
}

// viewerGap is the space between one picture and the next on the strip (the web's SLIDE_GAP).
const viewerGap = 24

// viewerPicture is the picture itself: the full one when it is here, the
// tile (then the preview) while it comes; it drags out to Finder. D842:
// sized at its own shape for the quarter turn, at actual size or the fit. beside is where it stands on the
// strip: 0 the one shown, -1 and 1 the ones next to it, only looked at.
func (a *App) viewerPicture(c *ui.Context, v *viewerState, ref protocol.MediaRef, box ui.Rect, beside int) {
	full := a.picture(ref.Path())
	bmp := full.bmp
	if bmp == nil {
		if th := a.med().pics[protocol.MediaID(ref.ThumbPath())]; th != nil && th.bmp != nil {
			bmp = th.bmp
		} else {
			bmp = a.preview(&ref)
		}
	}
	if bmp == nil {
		return
	}
	if box.W <= 1 || box.H <= 1 {
		w, h := c.Size()
		box = a.stageGuess(w, h)
	}
	if beside != 0 {
		elW, elH, _, _ := viewerFit(ref, box, 0)
		img := ui.Image(c.Key("v-img:"+ref.ID), bmp).Size(elW, elH).Fit(ui.Contain).
			Absolute().Left((box.W - elW) / 2).Top((box.H - elH) / 2).AccessHidden(true).IgnoreInput(true)
		a.viewerBeside(v, img, beside)
		return
	}
	elW, elH, bboxW, bboxH := viewerFit(ref, box, v.rot)
	ratio := a.med().pixelRatio
	if ratio <= 0 {
		ratio = 1
	}
	aw, ah := float32(ref.W)/ratio, float32(ref.H)/ratio
	if v.rot == 90 || v.rot == 270 {
		aw, ah = ah, aw
	}
	v.box, v.bboxW, v.bboxH = box, bboxW, bboxH
	v.actualScale = aw / max(1, bboxW)
	v.minZoom = min(1, v.actualScale)
	v.maxZoom = max(5, v.actualScale*2)
	if v.scale <= 0 {
		v.scale = 1
	}
	v.scale = max(v.minZoom, min(v.maxZoom, v.scale))
	img := ui.Image(c.Key("v-img:"+ref.ID), bmp).Size(elW, elH).Fit(ui.Contain).
		Absolute().Left((box.W - elW) / 2).Top((box.H - elH) / 2).Label(a.L.T("media.image"))
	a.viewerPose(c, v, ref, img, box, bboxW, bboxH)
	// At the fit a drag carries the file out to Finder; larger than the view, a drag is the hand's
	// (viewerHand), so the picture is no drag source then.
	if full.data != nil && !v.pans() {
		data, name := full.data, fileName(ref)
		img.DragDataFrom(func() transfer.Data {
			dir := filepath.Join(os.TempDir(), "ducter-media")
			os.MkdirAll(dir, 0o700)
			p := filepath.Join(dir, name)
			if err := os.WriteFile(p, data, 0o600); err != nil {
				return transfer.Data{}
			}
			d, _ := transfer.FileData(p)
			return d
		})
	}
	// D1243: a click zooms in where it is, as the cursor says; the hand's click (viewerHand) comes
	// back to the fit. A double click is its first click.
	if img.Clicked() && v.clicks < 2 && !v.pans() {
		v.zoomTo(clickZoom(v.actualScale), v.downX, v.downY)
		v.touch(a.Now())
	}
	if v.scale > 1.001 {
		a.viewerNavigator(c, v, bmp, box, bboxW, bboxH)
	}
}

// viewerNavigator is the whole picture in a corner with the visible part outlined (D842).
func (a *App) viewerNavigator(c *ui.Context, v *viewerState, bmp *ui.Bitmap, box ui.Rect, bboxW, bboxH float32) {
	t := a.T
	navW, navH := float32(148), float32(104)
	// A small framed card on the viewer: the clay radius, its own hairline, ledge and drop.
	nav := ui.Box(c.Key("v-nav")).Absolute().Right(t.S4).Bottom(t.S4).Size(navW, navH).Radius(t.RadiusMD).
		Background(t.Surface).Border(1, t.Line).Clip().Shadow(0, 2, 0, 0, t.Line).
		Shadow(0, t.DropPressed.Y, t.DropPressed.Blur, 0, t.DropPressed.Color).
		Role(ui.RoleGroup).Label(a.L.T("media.navigator"))
	if v.navDrag {
		nav.Cursor(ui.CursorGrabbing)
	} else {
		nav.Cursor(ui.CursorGrab)
	}
	nav.Children(func() {
		ui.Image(c, bmp).Size(navW, navH).Fit(ui.Contain).Opacity(0.82).IgnoreInput(true)
		bw, bh := max(1, bboxW*v.scale), max(1, bboxH*v.scale)
		vw, vh := min(1, box.W/bw), min(1, box.H/bh)
		cx, cy := float32(0.5)-v.panX/bw, float32(0.5)-v.panY/bh
		left := max(0, min(1-vw, cx-vw/2))
		top := max(0, min(1-vh, cy-vh/2))
		ui.Box(c.Key("v-nav-eye")).Absolute().Left(left*navW).Top(top*navH).
			Width(max(7, vw*navW)).Height(max(7, vh*navH)).Radius(3).
			Background(t.Accent.Alpha(0.12)).Border(2, t.Accent).IgnoreInput(true).AccessHidden(true)
	})
	navTo := func(x, y float32) {
		fx, fy := max(0, min(1, x/navW)), max(0, min(1, y/navH))
		v.panX = -(fx - 0.5) * bboxW * v.scale
		v.panY = -(fy - 0.5) * bboxH * v.scale
		v.clampPan()
		v.touch(a.Now())
	}
	nav.HandleInput(func(ev ui.InputEvent) bool {
		switch ev.Kind {
		case ui.InputPointerDown:
			v.navDrag = true
			navTo(ev.X, ev.Y)
			return true
		case ui.InputPointerMove:
			if v.navDrag {
				navTo(ev.X, ev.Y)
				return true
			}
		case ui.InputPointerUp:
			v.navDrag = false
			return true
		}
		return false
	})
}

// fileName is what a picture is called when saved or dragged out.
func fileName(ref protocol.MediaRef) string {
	if ref.Name != "" {
		return filepath.Base(ref.Name)
	}
	ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp"}[ref.Type]
	return "Ducter-" + ref.ID[:min(12, len(ref.ID))] + ext
}

// copyPicture puts the picture on the pasteboard (⌘C, Copy).
func (a *App) copyPicture(c *ui.Context, ref protocol.MediaRef) {
	p := a.picture(ref.Path())
	if a.Media == nil || p.data == nil {
		return
	}
	img, err := media.Decode(p.data)
	if err != nil {
		return
	}
	png, err := media.PNG(img)
	if err != nil {
		return
	}
	if a.Media.CopyImage(png) == nil {
		c.Toast(a.L.T("media.copied"))
	}
}

// savePicture keeps the picture in Downloads, as it came.
func (a *App) savePicture(c *ui.Context, ref protocol.MediaRef) {
	p := a.picture(ref.Path())
	if a.Media == nil || p.data == nil {
		return
	}
	if _, err := a.Media.Save(fileName(ref), p.data); err == nil {
		c.Toast(a.L.T("media.saved"))
	}
}
