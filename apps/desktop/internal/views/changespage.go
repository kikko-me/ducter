package views

import (
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// D1285: 改动 / Changes as one scroll: every file's change under its name, in
// the order worth reading (the home's rule, protocol read-order.ts), with what
// says nothing new closed at the end and saying why. A file's lines are read
// as it comes near and drawn while it is, so 60 files cost what a screenful
// does. The web's twin is changes-page.tsx.

const (
	changesBarH  = 44 // the sum, held at the top
	changesHeadH = 44 // a file's name, held under it
	diffStrip    = 32 // the viewer's room over a hunk
	changesLead  = 6
	changesNear  = 1200 // how far outside the page a file is still drawn
)

// fileDiff is one file's change as it was read.
type fileDiff struct {
	seq    int // the reading of the changes it was asked at
	asking bool
	err    string
	patch  string
	binary bool
	cut    bool // the home sent the first part only
	odd    bool // the viewer can't read it whole
	file   editor.FilePatch
	rows   []protocol.PatchLine
	pieces []*diffPiece
	tail   *rowCut
	rest   int
	more   map[int]int // lines of a long block asked for, by where it starts
	upto   int
	// D1285: what the file was when this was read, and whether it is against their last look.
	version string
	since   bool
}

type filePicture struct {
	seq  int
	bmp  *ui.Bitmap
	w, h int
	none bool
}

type changesPage struct {
	scroll ui.ScrollState
	said   bool // the end says why a merge didn't go
	toEnd  int  // frames left to follow the end as those words come under its buttons
	view   ui.Rect
	seq    int // how many times the changes were read
	files  map[string]*fileDiff
	pics   map[string]*filePicture
	folds  map[string]bool // folded or unfolded by hand
	groups map[string]bool
	tall   map[string]float32
	list   bool
	asked  bool
	// aim is the file to go to, line the place in it; put is where the page
	// was last set for it: anywhere else, their own hand moved it.
	aim     string
	line    *protocol.QuoteLines
	put     float32
	still   int
	picking *editor.DiffState // its numbers are being pressed
	keys    changesKeyboard
	seen    changesSeen
}

func newChangesPage() changesPage {
	return changesPage{files: map[string]*fileDiff{}, pics: map[string]*filePicture{}, folds: map[string]bool{}, groups: map[string]bool{}, tall: map[string]float32{}}
}

// reveal opens a file's place in the scroll, its group and its fold with it,
// and goes there.
func (p *changesPage) reveal(ch *protocol.WbAnswer, file string, line *protocol.QuoteLines) {
	if ch != nil {
		// What isn't among what changed since is in the whole change, and so is a line of the base.
		if p.seen.since {
			in := false
			if ch.Look != nil && (line == nil || line.Side != "old") {
				read, _ := toRead(ch.Files, ch.Look)
				in = slices.ContainsFunc(read, func(f protocol.WbChange) bool { return f.Path == file })
			}
			if !in {
				p.showSince(false)
			}
		}
		for _, f := range ch.Files {
			if f.Path == file {
				if f.Alike != nil {
					p.groups["alike:"+strconv.Itoa(*f.Alike)] = true
				}
				if f.Made != "" {
					p.groups["made:"+f.Made] = true
				}
			}
		}
	}
	p.folds[file] = false
	p.aim, p.line, p.put, p.still = file, line, -1, 0
}

// startsShut: a deleted file, and one inside a closed group (its change is
// shown over it).
func startsShut(f protocol.WbChange) bool {
	return f.Status == "deleted" || f.Alike != nil || f.Made != ""
}

func (p *changesPage) shut(f protocol.WbChange) bool {
	if v, ok := p.folds[f.Path]; ok {
		return v
	}
	return startsShut(f)
}

// guessTall is about how tall a file's change is before it is read, so the
// scroll bar tells the truth.
func guessTall(f protocol.WbChange) float32 {
	n := float32(f.Adds + f.Dels)
	switch {
	case f.Binary:
		return 60
	case n > longFile:
		return (longStart + 2) * 20
	}
	return (n*1.3 + 8) * 20
}

// readChange asks for a file's change; one being typed in stands still.
func (a *App) readChange(id, file string) {
	if !a.edits.openIn(id, file) {
		a.readChangeThen(id, file, nil)
	}
}

// readChangeThen is readChange; then is told once its lines are here.
func (a *App) readChangeThen(id, file string, then func()) {
	done := func() {
		if then != nil {
			then()
		}
	}
	b := a.benchOf(id)
	req := protocol.WbRequest{Op: "diff", Path: file}
	if b.page.seen.since && b.changes.Look != nil && slices.Contains(b.changes.Look.Changed, file) {
		req.Since = b.page.seen.visit
	}
	p := &a.benchOf(id).page
	f := p.files[file]
	if f == nil {
		f = &fileDiff{more: map[int]int{}, upto: longStart, seq: -1}
		p.files[file] = f
	}
	if f.asking || f.seq == p.seq && then == nil {
		done()
		return
	}
	f.asking = true
	seq := p.seq
	a.wbAsk(id, req, func(ans *protocol.WbAnswer, _, refusal string) {
		defer done()
		f.asking, f.seq = false, seq
		if ans == nil {
			f.err = refusal
			return
		}
		f.version = ans.Version
		same := f.err == "" && f.pieces != nil && f.patch == ans.Patch && f.since == ans.Since
		f.since = ans.Since
		f.err, f.patch, f.binary, f.cut = "", ans.Patch, ans.Binary, ans.Truncated
		if same {
			return // what is written or picked in it stays
		}
		defer p.keys.stay(file, f, p.keys.at(file, f))
		f.rows, f.pieces, f.tail, f.rest = nil, nil, nil, 0
		if ans.Binary || ans.Patch == "" {
			return
		}
		f.rows, f.odd = protocol.PatchLines(ans.Patch), false
		if fps, err := editor.ParsePatch(ans.Patch); err == nil && len(fps) > 0 {
			f.file = fps[0]
		} else { // cut short, or not as git writes it: by the lines there are
			f.file, f.odd = editor.FilePatch{OldName: file, NewName: file}, true
		}
		f.lay()
	})
}

// lay puts what is shown of it in its viewers.
func (f *fileDiff) lay() {
	if len(f.rows) == 0 {
		f.pieces = nil
		return
	}
	if len(f.rows) <= longFile && !f.odd {
		f.pieces, f.tail, f.rest = []*diffPiece{{patch: f.file, rows: f.rows}}, nil, 0
	} else {
		f.pieces, f.tail, f.rest = startOf(f.file, f.rows, f.more, f.upto)
	}
	for _, x := range f.pieces {
		x.mute = f.since
		x.d = &editor.DiffState{Layout: editor.DiffUnified, FitContent: true, NoScrollbars: true, Wrap: true, Indicators: editor.DiffClassic}
		x.d.SetPatch(x.patch)
	}
}

// askedWords are what the person asked for, their own first words and their
// latest: the change is read against them.
func (a *App) askedWords(task *store.Task) (first, last string) {
	for _, b := range a.blocks(task) {
		own := b.K == "you" && b.About == "" && b.Agreed == nil || b.K == "brief" && b.By == "you" || b.K == "partner" && b.Yours
		words := strings.TrimSpace(b.Text)
		if !own || words == "" {
			continue
		}
		if first == "" {
			first = words
		} else {
			last = words
		}
	}
	return first, last
}

func (a *App) changesAsked(c *ui.Context, task *store.Task, p *changesPage) {
	first, last := a.askedWords(task)
	if first == "" {
		return
	}
	t := a.T
	if a.wordsFold(c, "asked", a.L.T("changes.asked")+first, p.asked, func() {
		say := func(key, label, words string) {
			if words == "" {
				return
			}
			ui.Row(c.Key(key)).Gap(t.S1).AlignItems(ui.Start).MinWidth(0).Children(func() {
				uiText(c, strings.TrimSpace(label)).FontSize(t.SM).FontWeight(600).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Shrink(0).SingleLine()
				w := uiText(c, words).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft).Grow(1).Shrink(1).MinWidth(0)
				if !p.asked {
					w.MaxLines(2)
				}
			})
		}
		say("first", a.L.T("changes.asked"), first)
		say("last", a.L.T("changes.asked.later"), last)
	}) {
		p.asked = !p.asked
	}
}

func sumChanges(fs []protocol.WbChange) (adds, dels int) {
	for _, f := range fs {
		adds, dels = adds+f.Adds, dels+f.Dels
	}
	return adds, dels
}

func (a *App) benchChanges(c *ui.Context, task *store.Task, b *benchTask) {
	t, p, ch := a.T, &b.page, b.changes
	a.lineNoteFocused = false
	if ch == nil {
		if b.changesErr != "" { // D1159: why, with its ways on
			a.benchNote(c, b.changesErr)
			ui.Column(c.Key("changes-why")).Padding(t.S2, t.S4).Children(func() { a.ways(c, "changes", task.ID, b.changesWhy) })
			return
		}
		a.benchNote(c, a.L.T("task.loading"))
		return
	}
	if len(ch.Files) == 0 {
		a.benchNote(c, a.L.T("wb.changes.none"))
		return
	}
	if p.aim != "" && p.put >= 0 && abs32(p.scroll.Y-p.put) > 2 {
		p.aim = "" // their own hand ends the way to a file
	}
	a.changesBack(c, task, p)
	a.changesAsked(c, task, p)
	a.changesBar(c, task, b)
	read, same := ch.Files, []protocol.WbChange(nil)
	if p.seen.since && movedOn(ch.Look) {
		read, same = toRead(ch.Files, ch.Look)
	}

	var first, tests []protocol.WbChange
	byMade, byAlike := map[string][]protocol.WbChange{}, map[int][]protocol.WbChange{}
	for _, f := range read {
		switch {
		case f.Made != "":
			byMade[f.Made] = append(byMade[f.Made], f)
		case f.Alike != nil:
			byAlike[*f.Alike] = append(byAlike[*f.Alike], f)
		case f.Test:
			tests = append(tests, f)
		default:
			first = append(first, f)
		}
	}
	kinds := 0
	for _, on := range []bool{len(first) > 0, len(tests) > 0, len(byMade)+len(byAlike) > 0} {
		if on {
			kinds++
		}
	}
	heads := len(read) > 6 && kinds > 1 // a few files need no headings
	head := func(key, title string) {
		if heads {
			ui.Box(c.Key("head:"+key)).Padding(t.S3, 0, 0, 0).Children(func() {
				uiText(c, title).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft).Role(ui.RoleHeading).Padding(0, t.S1)
			})
		}
	}
	files := func(fs []protocol.WbChange) {
		for _, f := range fs {
			a.changeFile(c, task, b, f)
		}
	}
	if len(first) > 0 {
		head("first", a.L.T("changes.first", len(first)))
		files(first)
	}
	if len(tests) > 0 {
		head("tests", a.L.T("changes.tests", len(tests)))
		files(tests)
	}
	switch {
	case len(byAlike) > 0 && len(byMade) > 0:
		head("rest", a.L.T("changes.rest"))
	case len(byAlike) > 0:
		head("rest", a.L.T("changes.rest.alike"))
	case len(byMade) > 0:
		head("rest", a.L.T("changes.rest.made"))
	}
	for i, g := range ch.Alike {
		fs := byAlike[i]
		if len(fs) == 0 {
			continue
		}
		title := "changes.alike.tests"
		for _, f := range fs {
			if !f.Test {
				title = "changes.alike.files"
			}
		}
		why := ""
		if g.Besides == 1 {
			why = a.L.T("changes.alike.besides.one")
		} else if g.Besides > 1 {
			why = a.L.T("changes.alike.besides", g.Besides)
		}
		a.changesGroup(c, p, "alike:"+strconv.Itoa(i), a.L.T(title, len(fs)), why, fs, func() { a.alikeOnce(c, g) }, files)
	}
	for _, k := range []string{"generated", "packed", "lock", "snapshot"} {
		fs := byMade[k]
		if len(fs) == 0 {
			continue
		}
		title := path.Base(fs[0].Path)
		if len(fs) > 1 {
			title = a.L.T("changes.made.n."+k, len(fs))
		}
		a.changesGroup(c, p, "made:"+k, title, a.L.T("changes.made."+k), fs, nil, files)
	}
	if p.seen.since && movedOn(ch.Look) {
		for _, f := range ch.Look.Gone {
			a.backAsItWas(c, f)
		}
		if len(same) > 0 {
			title := a.L.T("changes.same", len(same))
			if len(same) == 1 {
				title = a.L.T("changes.same.one")
			}
			a.changesGroup(c, p, "same", title, "", same, nil, files)
		}
	}
	if ch.More > 0 {
		a.benchNote(c, a.L.T("wb.changes.more", ch.More))
	}
	a.looseEdits(c, task, ch)
	a.changesEnd(c, task)
	a.changesKeys(c, task, p)
	a.changesSaw(c, task, b)
}

// changesBar is the sum, held at the top: how many files (its list is the way
// to any of them), what they add and take, and against what.
func (a *App) changesBar(c *ui.Context, task *store.Task, b *benchTask) {
	t, p, ch := a.T, &b.page, b.changes
	n := len(ch.Files) + ch.More
	adds, dels := sumChanges(ch.Files)
	ui.Row(c.Key("sum")).Sticky().Top(0).Height(changesBarH).Gap(t.S2).AlignItems(ui.Center).Background(t.BgDeep).Children(func() {
		since := p.seen.since && movedOn(ch.Look)
		if movedOn(ch.Look) {
			sel := 1
			if since {
				sel = 0
			}
			bar, keep := a.ctlBar, a.ctlKeep
			a.ctlBar, a.ctlKeep = true, true // as tall as the bar takes, its words in one line
			hit := a.choices(c, "since", a.L.T("wb.tab.changes"), []string{a.L.T("changes.since"), a.L.T("changes.all")}, sel)
			a.ctlBar, a.ctlKeep = bar, keep
			if hit >= 0 {
				p.showSince(hit == 0)
				c.Invalidate()
			}
		}
		if since {
			ui.Spacer(c)
			uiText(c, a.lookedAt(ch.Look.At)).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(1).MinWidth(0)
			return
		}
		label := a.L.T("wb.changes.files", n)
		if n == 1 {
			label = a.L.T("wb.changes.files.one")
		}
		all := a.listOpener(c, "all", label, p.list)
		if all.Clicked() {
			p.list = !p.list
		}
		a.listPanel(c, all, &p.list, label, min(440, max(260, a.bench.colW-2*t.S4)), func() {
			for _, f := range ch.Files {
				if a.listGo(c, "go:"+f.Path, f.Path, func() {
					a.changeName(c, f, false)
					a.benchCounts(c, f.Adds, f.Dels, f.Binary)
				}) {
					p.list = false
					p.reveal(ch, f.Path, nil)
					c.Invalidate()
				}
			}
		})
		a.benchCounts(c, adds, dels, false)
		if movedOn(ch.Look) {
			return // the choice stands where what it is against did
		}
		ui.Spacer(c)
		base := a.L.T("wb.changes.folder")
		if ch.Kind == "repo" && ch.Base != "" {
			base = a.L.T("wb.changes.base", ch.Base)
		}
		uiText(c, base).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(1).MinWidth(0)
	})
}

// fileName is a file's name, its folder after it, quieter.
func (a *App) changeName(c *ui.Context, f protocol.WbChange, strong bool) {
	t := a.T
	dir, name := path.Split(f.Path)
	ui.Row(c.Key("name")).Gap(t.S2).AlignItems(ui.Baseline).Grow(1).Shrink(1).MinWidth(0).Children(func() {
		w := uiText(c, name).Font(t.Mono).FontSize(t.MonoSM).TextColor(t.Ink).SingleLine().Shrink(1).MinWidth(0)
		if strong {
			w.FontWeight(700)
		}
		if f.Status == "deleted" {
			w.Strikethrough()
		}
		if dir != "" {
			uiText(c, strings.TrimSuffix(dir, "/")).Font(t.Mono).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().TruncateStart().Grow(1).Shrink(1000).MinWidth(0)
		}
	})
}

// fileSays is what happened to a file, when its lines don't say it.
func (a *App) fileSays(f protocol.WbChange) string {
	switch {
	case f.Clash:
		return a.L.T("changes.clash")
	case f.Status == "added":
		return a.L.T("wb.status.added")
	case f.Status == "deleted":
		return a.L.T("wb.status.deleted")
	case movedOnly(f):
		return a.L.T("changes.moved", firstNonEmpty(strings.TrimSuffix(dirOf(f.From), "/"), "/"))
	case f.Status == "renamed" && f.From != "":
		return a.L.T("wb.status.renamed", path.Base(f.From))
	}
	return ""
}

func dirOf(p string) string { d, _ := path.Split(p); return d }

// movedOnly: renamed only by its folder; its own name says nothing of it.
func movedOnly(f protocol.WbChange) bool {
	return f.Status == "renamed" && f.From != "" && path.Base(f.From) == path.Base(f.Path)
}

// changeFile is one file: its name, held while its lines go by, and its change.
func (a *App) changeFile(c *ui.Context, task *store.Task, b *benchTask, f protocol.WbChange) {
	t, p := a.T, &b.page
	shut := p.shut(f)
	card := ui.Column(c.Key("fc:"+f.Path)).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, 2, 0, 0, t.Line).MinWidth(0)
	at := card.Bounds()
	view := p.view
	near := at.H > 0 && view.H > 0 && at.Y < view.Y+view.H+changesNear && at.Y+at.H > view.Y-changesNear
	if at.H == 0 {
		c.Invalidate() // where it stands is known once it is laid out
	}
	if p.aim == f.Path || p.keys.here.id == f.Path {
		near = true
	}
	card.Children(func() {
		a.changeHead(c, task, b, f, shut, at.H > 0 && at.Y < view.Y+changesBarH-1)
		if b.revert == f.Path {
			a.fileRevert(c, task, b, f)
		}
		if shut {
			return
		}
		if !near {
			h := p.tall[f.Path]
			if h == 0 {
				h = guessTall(f)
			}
			ui.Box(c.Key("away")).Height(h)
			return
		}
		if !f.Binary {
			a.readChange(task.ID, f.Path)
		}
		changesInto(p, f.Path)
		body := ui.Column(c.Key("body")).MinWidth(0).Radius(0, 0, t.RadiusLG, t.RadiusLG).Clip()
		body.Children(func() { a.changeBody(c, task, p, f) })
		// The page stays where it is as a file above turns out taller or shorter.
		if h := body.Bounds().H; h > 0 {
			was := p.tall[f.Path]
			if was == 0 {
				was = guessTall(f)
			}
			if by := h - was; abs32(by) > .5 {
				p.tall[f.Path] = h
				if p.aim == "" && at.Y+at.H < view.Y && p.scroll.Y > 0 {
					p.scroll.Y += by
				}
				c.Invalidate()
			}
		}
	})
	if p.seen.folded == nil {
		p.seen.folded = map[string]bool{}
	}
	if end := at.Y + at.H; !shut && near && at.H > 0 && end > view.Y+changesBarH+44 && end <= view.Y+view.H+1 {
		// Folded: lines are left out at its end. Gone past, but not seen.
		if d := p.files[f.Path]; f.Binary || d != nil && !d.asking && d.err == "" && d.seq >= 0 {
			p.seen.ends = append(p.seen.ends, f.Path)
			if !f.Binary && (d.cut || d.rest > 0 || d.tail != nil) {
				p.seen.folded[f.Path] = true
			} else {
				delete(p.seen.folded, f.Path)
			}
		}
	}
	if p.aim == f.Path && at.H > 0 {
		a.aimAt(c, p, f, at.Y, shut)
	}
}

// aimAt brings a file under the sum, or a quoted line of it in view, and
// lets go once what is around it stands.
func (a *App) aimAt(c *ui.Context, p *changesPage, f protocol.WbChange, top float32, shut bool) {
	want := p.scroll.Y + top - p.view.Y - changesBarH - 6
	d := p.files[f.Path]
	loaded := shut || f.Binary || d != nil && !d.asking && d.seq == p.seq
	if l := p.line; l != nil && loaded && d != nil {
		y := float32(changesHeadH + changesLead - diffStrip)
		for _, x := range d.pieces {
			side := editor.DiffNew
			if l.Side == "old" {
				side = editor.DiffOld
			}
			if i := protocol.SideIndex(x.rows, l.Side, l.From); i >= 0 {
				want += max(0, y+float32(x.d.LineTop(side, i))-120)
				break
			}
			y += float32(x.d.LineTop(editor.DiffNew, x.d.New.LineCount()))
		}
	}
	want = min(max(want, 0), max(p.scroll.MaxY, 0))
	if abs32(want-p.scroll.Y) < 1 && loaded {
		p.still++
	} else {
		p.still = 0
	}
	p.scroll.Y, p.put = want, want
	if p.still > 2 {
		p.aim, p.line = "", nil
		return
	}
	c.Invalidate()
}

func (a *App) changeHead(c *ui.Context, task *store.Task, b *benchTask, f protocol.WbChange, shut, held bool) {
	t, p := a.T, &b.page
	_, name := path.Split(f.Path)
	head := ui.Row(c.Key("head")).Sticky().Top(changesBarH).Height(changesHeadH).Padding(0, t.S2, 0, 0).AlignItems(ui.Center).Background(t.Surface).MinWidth(0)
	if shut {
		head.Radius(t.RadiusLG)
	} else {
		top := t.RadiusLG
		if held { // its lines go by under it: nothing of them past its corners
			top = 0
		}
		head.Radius(top, top, 0, 0).BorderWidth(0, 0, 1, 0).BorderColor(t.LineSoft)
	}
	head.Children(func() {
		fold := a.cardFold(c, f.Path, !shut, func() {
			a.changeName(c, f, true)
			say := a.fileSays(f)
			if l := b.changes.Look; p.seen.since && l != nil && f.Status == "added" && slices.Contains(l.Changed, f.Path) {
				say = "" // new to the base, not to them
			} else if p.seen.since && l != nil && say == "" && slices.Contains(l.Fresh, f.Path) {
				say = a.L.T("changes.fresh")
			}
			if say != "" {
				w := uiText(c, say).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(1).MinWidth(0)
				if f.Clash {
					w.FontWeight(700).TextColor(t.Failed.Ink)
				}
			}
			switch l := b.changes.Look; {
			case p.seen.since && l != nil && slices.Contains(l.Unseen, f.Path):
				uiText(c, a.L.T("changes.unseen")).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().Shrink(0)
			case p.seen.since && l != nil && slices.Contains(l.Changed, f.Path): // its counts are the whole change's
			default:
				a.benchCounts(c, f.Adds, f.Dels, f.Binary)
			}
		}).Padding(0, t.S1, 0, t.S3)
		a.changesName(c, p, changesStop{id: f.Path, shut: shut}, fold)
		if fold.Clicked() {
			p.folds[f.Path] = !shut
		}
		a.menuMark(c, "file", a.L.T("changes.more", name), 28, func(m *ui.Menu) {
			if f.Status != "deleted" {
				if m.Item(a.L.T("wb.open.file")).Chosen() {
					a.bench.tab = "files"
					a.benchOpenFile(task.ID, f.Path)
				}
			}
			if m.Item(a.L.T("changes.copy")).Chosen() {
				c.WriteClipboard(f.Path)
				a.benchToast(a.L.T("changes.copied"))
			}
			if task.Attention() != protocol.Working {
				if m.Item(a.L.T("wb.revert")).Chosen() {
					b.revert = f.Path
				}
			}
		})
	})
}

func (a *App) fileRevert(c *ui.Context, task *store.Task, b *benchTask, f protocol.WbChange) {
	t := a.T
	ui.Column(c.Key("confirm")).Gap(t.S2).Margin(t.S2, t.S3, t.S3, t.S3).Padding(t.S3, t.S4).Radius(t.RadiusMD).Background(t.SurfaceSunken).Children(func() {
		uiText(c, a.L.T("wb.revert.ask", path.Base(f.Path))).FontSize(t.SM).TextColor(t.Ink)
		ui.Row(c).Gap(t.S2).Children(func() {
			ui.Spacer(c)
			if a.button(c, a.L.T("wb.cancel"), btnText, t.ControlSM, t.SurfaceSunken) {
				b.revert = ""
			}
			if a.button(c, a.L.T("wb.revert.go"), btnPrimary, t.ControlSM, t.SurfaceSunken) {
				b.revert = ""
				id := task.ID
				a.wbAsk(id, protocol.WbRequest{Op: "revert", Path: f.Path}, func(ans *protocol.WbAnswer, _, refusal string) {
					if ans == nil {
						a.benchToast(refusal)
						return
					}
					a.benchToast(a.L.T("wb.revert.done", f.Path))
					a.benchLoad(a.S.Task(id))
				})
			}
		})
	})
}

// picturePath is what the workbench can show as a picture.
var picturePath = regexp.MustCompile(`(?i)\.(?:png|jpe?g|gif)$`)

func (a *App) changeBody(c *ui.Context, task *store.Task, p *changesPage, f protocol.WbChange) {
	t := a.T
	say := func(words string) {
		uiText(c, words).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).Padding(t.S3, t.S4, t.S4, t.S4)
	}
	d := p.files[f.Path]
	if f.Binary || d != nil && d.binary {
		if picturePath.MatchString(f.Path) && f.Status != "deleted" {
			a.filePicture(c, task.ID, p, f.Path, say)
			return
		}
		say(a.L.T("wb.diff.binary"))
		return
	}
	switch {
	case d == nil || d.seq < 0:
		say(a.L.T("task.loading"))
		return
	case d.err != "":
		say(d.err)
		return
	case len(d.rows) == 0:
		a.editsAway(c, task, f.Path, nil)
		key := "wb.diff.same"
		switch {
		case d.since:
			key = "changes.since.same"
		case movedOnly(f):
			key = "changes.moved.same"
		case f.Status == "renamed":
			key = "changes.renamed.same"
		case f.Status == "added":
			key = "changes.empty"
		}
		say(a.L.T(key))
		return
	}
	// A note, or the line they came for, in what a long file leaves out: all of it is shown.
	left := func(l protocol.QuoteLines) bool {
		if l.Path != f.Path || protocol.SideIndex(d.rows, l.Side, l.To) < 0 {
			return false
		}
		for _, x := range d.pieces {
			if protocol.SideIndex(x.rows, l.Side, l.To) >= 0 {
				return false
			}
		}
		return true
	}
	whole := p.line != nil && p.aim == f.Path && left(*p.line)
	for _, q := range a.lines.by[task.ID] {
		whole = whole || !q.gone && left(q.Lines)
	}
	whole = whole || slices.ContainsFunc(a.editsIn(task, f.Path), func(x editPlace) bool {
		return left(protocol.QuoteLines{Path: f.Path, Side: "new", From: x.from, To: max(x.to, x.from)})
	})
	if whole {
		d.upto = len(d.rows)
		for _, cut := range longRuns(d.rows, nil) {
			d.more[cut.Run] = len(d.rows)
		}
		d.lay()
	}
	a.lineNotesAway(c, task, f.Path, d.rows, d.since)
	a.editsAway(c, task, f.Path, d.rows)
	for i, x := range d.pieces {
		box := ui.Box(c.Key(i)).MinWidth(0)
		if i == 0 {
			box.Margin(changesLead-diffStrip, 0, 0, 0) // over its first lines there is nothing to part
		}
		box.Children(func() {
			x.d.RenderSeparator = a.diffSeparator(d, x)
			a.benchDiffLines(c, task, f.Path, i, x)
		})
	}
	if d.tail == nil && d.rest <= 0 {
		ui.Box(c.Key("foot")).Height(t.S3)
	}
	if d.tail != nil {
		a.cutLine(c, d, *d.tail)
	}
	if d.rest > 0 && a.restLine(c, "rest", a.L.T("lines.rest", d.rest)) {
		d.upto += longMore
		d.lay()
	}
	if d.cut {
		say(a.L.T("wb.diff.cut"))
	}
}

// diffSeparator stands between the stretches of a change: the function it is
// in, or, where a long block was cut, how much more there is.
func (a *App) diffSeparator(d *fileDiff, x *diffPiece) func(c *ui.Context, sep ui.Element, s *editor.DiffSeparator) {
	t := a.T
	return func(c *ui.Context, sep ui.Element, s *editor.DiffSeparator) {
		if x.cut != nil && len(x.patch.Hunks) > 0 && s.Header == patchHeader(x.patch.Hunks[0]) {
			sep.Children(func() { a.cutLine(c, d, *x.cut) })
			return
		}
		if x.cut == nil && len(x.patch.Hunks) > 0 && s.Header == patchHeader(x.patch.Hunks[0]) {
			return // the first lines of the file: nothing over them
		}
		section := ""
		for _, h := range x.patch.Hunks {
			if s.Header == patchHeader(h) {
				section = strings.TrimSpace(h.Section)
			}
		}
		sep.Padding(3, 0).Children(func() {
			ui.Row(c).FillWidth().Grow(1).AlignSelf(ui.Stretch).AlignItems(ui.Center).Padding(0, t.S4).Background(t.SurfaceSunken).MinWidth(0).Children(func() {
				uiText(c, section).Font(t.Mono).FontSize(t.XS).TextColor(t.InkMuted).SingleLine().MinWidth(0)
			})
		})
	}
}

func (a *App) cutLine(c *ui.Context, d *fileDiff, cut rowCut) {
	if a.restLine(c, "cut", a.L.T("lines.rest."+cut.K, cut.To-cut.From)) {
		d.more[cut.Run] += longMore
		d.lay()
	}
}

func (a *App) filePicture(c *ui.Context, id string, p *changesPage, file string, say func(string)) {
	t := a.T
	x := p.pics[file]
	if x == nil || x.seq != p.seq {
		was := x
		x = &filePicture{seq: p.seq}
		if was != nil {
			x.bmp, x.w, x.h = was.bmp, was.w, was.h
		}
		p.pics[file] = x
		a.wbAsk(id, protocol.WbRequest{Op: "read", Path: file}, func(ans *protocol.WbAnswer, _, _ string) {
			if ans != nil && ans.Image != "" {
				if img, _, err := dataImage(ans.Image); err == nil {
					x.bmp, x.w, x.h = ui.NewBitmap(img), img.Bounds().Dx(), img.Bounds().Dy()
					return
				}
			}
			x.none = true
		})
	}
	switch {
	case x.bmp != nil:
		w, h := float32(x.w), float32(x.h)
		k := min(1, max(120, a.bench.colW-2*t.S4-2*t.S3)/w, 420/h)
		ui.Row(c.Key("pic")).Justify(ui.Center).Margin(t.S3).Children(func() {
			ui.Image(c, x.bmp).Size(w*k, h*k).Radius(t.RadiusSM).Label(path.Base(file))
		})
	case x.none:
		say(a.L.T("wb.file.binary"))
	default:
		say(a.L.T("task.loading"))
	}
}

// changesGroup is files that say nothing one by one: one closed card, saying
// what they are; opened, each file is there.
func (a *App) changesGroup(c *ui.Context, p *changesPage, id, title, why string, fs []protocol.WbChange, once func(), files func([]protocol.WbChange)) {
	t, open := a.T, p.groups[id]
	card := ui.Column(c.Key(id)).Radius(t.RadiusLG).Background(t.Surface).Shadow(0, 2, 0, 0, t.Line).MinWidth(0)
	if at := card.Bounds(); p.aim == id && at.H > 0 { // the keyboard came to it
		p.scroll.Y = min(max(p.scroll.Y+at.Y-p.view.Y-changesBarH-6, 0), max(p.scroll.MaxY, 0))
		p.aim = ""
		c.Invalidate()
	}
	card.Children(func() {
		fold := a.cardFold(c, title, open, func() {
			ui.Column(c.Key("words")).Gap(1).Grow(1).Shrink(1).MinWidth(0).Children(func() {
				uiText(c, title).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).MinWidth(0)
				if why != "" {
					uiText(c, why).FontSize(t.XS).LineHeight(a.leading(1.4)).TextColor(t.InkMuted).MinWidth(0)
				}
			})
			if id != "same" {
				adds, dels := sumChanges(fs)
				a.benchCounts(c, adds, dels, false)
			}
		}).Padding(t.S2, t.S4, t.S2, t.S3)
		a.changesName(c, p, changesStop{id: id, group: true}, fold)
		if fold.Clicked() {
			p.groups[id] = !open
		}
		if once != nil {
			once()
		}
	})
	if open {
		ui.Column(c.Key(id+":files")).Gap(t.S3).Padding(0, 0, 0, t.S4).MinWidth(0).Children(func() { files(fs) })
	}
}

// alikeOnce is the change several files share, once.
func (a *App) alikeOnce(c *ui.Context, g protocol.WbAlike) {
	t := a.T
	ui.Column(c.Key("once")).BorderWidth(1, 0, 0, 0).BorderColor(t.LineSoft).Padding(t.S2, 0, t.S3, 0).MinWidth(0).Children(func() {
		for i, l := range g.Lines {
			mark, ink, ground := "+", t.AddedInk, t.Added
			if l.K == "del" {
				mark, ink, ground = "−", t.DeletedInk, t.Deleted
			}
			ui.Row(c.Key(i)).Gap(t.S2).Padding(1, t.S4).AlignItems(ui.Start).Background(ground).MinWidth(0).Children(func() {
				uiText(c, mark).Font(t.Mono).FontSize(t.MonoSM).TextColor(ink).Width(12).Shrink(0)
				uiText(c, l.Text).Font(t.Mono).FontSize(t.MonoSM).TextColor(t.Ink).Grow(1).Shrink(1).MinWidth(0)
			})
		}
	})
}
