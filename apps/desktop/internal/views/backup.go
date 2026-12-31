package views

// D1212 (design/backup.md): backups as this window sees them. The home's `/backup` door decides
// (internal/backup); here is which page its answer is and how it is said, pure and in one place, as the web's
// backup-words.ts, and what the person typed or opened, which lives only while the page is open.

import (
	"encoding/json"
	"math"
	"path"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/wey-gu/ducter/apps/desktop/internal/backup"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

// BackupDoor is the home's backup door (backup.Client; a fake in tests).
type BackupDoor interface {
	State() backup.State
	Do(protocol.BackupVerb)
	Watch(on bool)
	Nudge()
}

// backupState is what was opened and typed on the page: gone when it closes.
type backupState struct {
	stood stillness
	open  string // "", "places", "folder", "bucket", "look"
	shut  string // the ended try that was put away
	form  placeForm
	// anew: a new passphrase was asked for last, so what ended it is said where it was asked.
	anew bool
	// which ones: a flaw's names, opened.
	names struct{ gone, lost, again, skipped, left, missing, older, came, here bool }
	// fresh: the new place gets a passphrase of its own.
	fresh  bool
	sure   string // "", "new", "stop": asked in place
	what   bool
	former bool
	seed   string // the try the form was filled from
	sent   string // the verb on its way
	turn   float32
}

// placeForm is what is typed for a folder or a bucket. The secret leaves its field as soon as it was heard;
// held keeps it in memory for another try, until the page closes or the key is refused.
//
// region has its field only when the store wants one and didn't say which; asks: it did, now or in an earlier try.
type placeForm struct {
	folder, address, bucket, id, secret, held, region string
	asks                                              bool
}

func (f *placeForm) wantsRegion(why string) bool {
	f.asks = f.asks || why == "region"
	return f.asks
}

func (a *App) backupNow() backup.State {
	if a.Backup == nil {
		return backup.State{}
	}
	return a.Backup.State()
}

// backupKnown: this home keeps backups, and has said where they stand.
func (a *App) backupKnown() bool { return a.backupNow().Known }

// BackupTick takes what the door said, before each frame: a verb that was heard, and a page that closed.
func (a *App) BackupTick() {
	if a.Backup == nil {
		return
	}
	inPane := a.Route == RouteSettings && a.settings.tab == TabRun
	a.Backup.Watch(a.Route == RouteSettings || a.oh.sw)
	st, b := a.Backup.State(), &a.bk
	if a.mv.sub == "backup" && !st.Known {
		a.mv.sub = "" // another home now, or one without the door
	}
	if !inPane || a.mv.sub != "backup" {
		*b = backupState{}
		return
	}
	if b.sent == "" || st.Doing != "" {
		return
	}
	heard := st.Missed == ""
	if b.sent != "new_passphrase" {
		b.anew = false
	}
	if b.sent == "use" && heard {
		b.form.heard(st.View.Broke != nil && st.View.Broke.Why == "key_refused")
		b.open, b.shut = "", ""
	}
	b.sent = ""
}

// heard: the secret arrived, or was refused and is never offered again.
func (f *placeForm) heard(refused bool) {
	if s := strings.TrimSpace(f.secret); s != "" {
		f.held = s
	}
	f.secret = ""
	if refused {
		f.held = ""
	}
}

func (a *App) backupDo(v protocol.BackupVerb) {
	if a.Backup == nil || a.backupNow().Doing != "" {
		return
	}
	a.bk.sent = v.Do
	a.Backup.Do(v)
}

func (a *App) backupUse(p protocol.PlacePick) {
	a.backupDo(protocol.BackupVerb{Do: "use", Place: &p, Fresh: a.bk.fresh})
}

// backupOwn: this very Ducter goes on there from another computer, so this one starts its own, with a passphrase of
// their own. The door knows the place.
func (a *App) backupOwn() { a.backupDo(protocol.BackupVerb{Do: "use", Fresh: true}) }

func (a *App) backupAnew() {
	a.bk.open, a.bk.shut, a.bk.sure, a.bk.anew = "", "", "", true
	a.backupDo(protocol.BackupVerb{Do: "new_passphrase"})
}

// ---------- words ----------

// bkT is a.L.T with each name, place or time set into the sentence: a space where Chinese meets Latin letters
// or digits, none between Chinese and Chinese.
func (a *App) bkT(key string, args ...string) string {
	parts := strings.Split(a.L.T(key), "%s")
	out := parts[0]
	for i, p := range parts[1:] {
		arg := ""
		if i < len(args) {
			arg = args[i]
		}
		out = a.seam(a.seam(out, arg), p)
	}
	return out
}

func (a *App) seam(l, r string) string {
	if !a.L.Han() || l == "" || r == "" {
		return l + r
	}
	tl, tr := strings.TrimRight(l, " "), strings.TrimLeft(r, " ")
	x, _ := utf8.DecodeLastRuneInString(tl)
	y, _ := utf8.DecodeRuneInString(tr)
	if punct(x) || punct(y) || unicode.Is(unicode.Han, x) && unicode.Is(unicode.Han, y) {
		return tl + tr
	}
	return tl + " " + tr
}

func punct(r rune) bool { return strings.ContainsRune("，。；：？！、「」", r) }

// backupWhen is a moment on its own: 昨晚 3:12 / Last night, 3:12 for the small hours of today.
func (a *App) backupWhen(iso string) string {
	at, now := store.ParseTime(iso).Local(), a.Now()
	if d := now.Sub(at); d < time.Minute && d > -time.Minute { // one of a time still to come is a wrong clock's, and says its date
		return a.L.T("bk.now")
	}
	if smallHours(at, now) {
		return a.bkT("bk.night", i18n.Clock(at))
	}
	return upperFirst(a.when(at))
}

// backupWhenIn is the same moment inside a sentence.
func (a *App) backupWhenIn(iso string) string {
	at := store.ParseTime(iso).Local()
	if smallHours(at, a.Now()) {
		return a.bkT("bk.night.in", i18n.Clock(at))
	}
	return a.when(at)
}

func smallHours(at, now time.Time) bool {
	y, m, d := at.Date()
	Y, M, D := now.Local().Date()
	return y == Y && m == M && d == D && at.Hour() < 6
}

func upperFirst(s string) string {
	r, n := utf8.DecodeRuneInString(s)
	return string(unicode.ToUpper(r)) + s[n:]
}

// daysWithout is whole days without a backup, never under seven: said only once it is long.
func (a *App) daysWithout(iso string) string {
	return itoa(int64(math.Max(7, math.Floor(a.Now().Sub(store.ParseTime(iso)).Hours()/24))))
}

// backupFacts is the row's line: one or two short facts, and whether it is in trouble.
func (a *App) backupFacts(v protocol.BackupView) (facts []string, bad bool) {
	b := v.Backup
	place := ""
	if b.Place != nil {
		place = b.Place.Name
	}
	long := b.Trouble != nil && b.Trouble.Long
	if b.Trouble != nil && b.Trouble.Why == "clock_here" {
		return []string{a.L.T("bk.row.clock")}, true
	}
	switch b.At {
	case "shut":
		return []string{a.L.T("bk.why.settings_shut")}, true
	case "checking":
		if b.Was != nil {
			return []string{a.L.T("bk.every"), b.Was.Name}, false
		}
		return []string{a.bkT("bk.row.checking", place)}, false
	case "passphrase":
		return []string{a.L.T("bk.row.pass")}, false
	case "first":
		if long {
			return []string{a.bkT("bk.long", a.daysWithout(b.Trouble.Since))}, true
		}
		if b.Trouble != nil {
			return []string{a.L.T("bk.first.wait"), place}, false
		}
		return []string{a.L.T("bk.first"), place}, false
	case "on":
		last := ""
		if b.Last != nil {
			last = b.Last.At
		}
		if long {
			return []string{a.bkT("bk.long", a.daysWithout(last))}, true
		}
		// A real loss is said here too; a file that can't be read is only on the page.
		if x := b.Flaws; x != nil && (x.Lost != nil || len(x.Gone) > 0) {
			place = a.L.T("bk.row.lost")
		}
		return []string{a.backupWhen(last), place}, false
	}
	return []string{a.L.T("bk.row.off")}, false
}

// backupValue is how it stands in Find a setting: never "off" when nobody can read where backups go.
func (a *App) backupValue() string {
	at := a.backupNow().View.Backup.At
	if at == "shut" {
		return a.L.T("bk.value.shut")
	}
	return sfOnOff(a, at != "off")
}

// backupHome is the computer Ducter runs on, as it stands inside a sentence, and whether it is a Mac.
func (a *App) backupHome() (name string, mac bool) {
	if a.backupHere() {
		return a.L.T("device.local.inline"), true
	}
	home := a.homeDevice()
	return a.homeName(), home != nil && isMacComputer(home)
}

// backupHere: the folders of the computer Ducter runs on are this Mac's own.
func (a *App) backupHere() bool {
	return !a.ClientOnly && (a.Backend != nil || a.onThisMachine() && a.homeElsewhere() == "")
}

// backupPicks: another folder is chosen in the system's own panel. Never for another computer's folders.
func (a *App) backupPicks() bool { return a.PickFolder != nil && a.backupHere() }

type whySaid struct{ title, how string }

// backupWhy is what is in the way and the one thing to do. picking: said while a place is being chosen, not
// after a night's try.
func (a *App) backupWhy(why string, place *protocol.BackupPlace, picking bool) whySaid {
	when := "night"
	if picking {
		when = "pick"
	}
	return a.backupWhyAt(why, place, when)
}

// backupWhyAt is the same by when it is said: "night", "pick", or "read", as coming back asks less of a key than backing up.
func (a *App) backupWhyAt(why string, place *protocol.BackupPlace, when string) whySaid {
	has := func(k string) bool { return a.L.T(k) != k }
	name, kind := a.L.T("bk.there"), "folder"
	if place != nil {
		name, kind = place.Name, place.Kind
	}
	if !has("bk.why." + why) {
		why = "failed"
	}
	sys := "other"
	computer, mac := a.backupHome()
	if mac {
		sys = "mac"
	}
	do := "bk.do." + why
	app := "-"
	if place != nil && place.App != "" {
		app = place.App
	}
	for _, k := range []string{app, when, kind, sys} {
		if has(do + "." + k) {
			do += "." + k
			break
		}
	}
	about := name
	if why == "not_allowed" || why == "clock" {
		about = computer
	}
	of := name
	if why == "no_space" || why == "clock_here" {
		of = computer
	}
	title := a.bkT("bk.why."+why, of)
	if place == nil {
		title = upperFirst(title) // a name is said as it is written
	}
	return whySaid{title, a.bkT(do, about)}
}

// ---------- what isn't as it should be ----------

// few is the key said of one thing, or of several: English says them apart.
func few(key string, n int) string {
	if n == 1 {
		return key + ".one"
	}
	return key
}

// metSaid is what came up in a conversation: by its own name, or by what it is, and when.
func (a *App) metSaid(x protocol.Known) string {
	what := x.Name
	switch {
	case what == "":
		what = a.L.T("bk.met." + x.Kind)
	case x.Kind == "about":
		what = a.bkT("bk.met.about.of", what)
	}
	key := "bk.met.in"
	switch {
	case x.At == "":
		return a.bkT("bk.met.bare", what)
	case x.Task:
		key = "bk.met.task"
	}
	return a.bkT(key, what, a.day(store.ParseTime(x.At)))
}

// namesSaid is names on demand: the first few, the sign-ins and cards as one, and how many more there are.
func (a *App) namesSaid(s *protocol.Some) (out []string) {
	for _, p := range s.Some {
		n := a.fileSaid(p)
		if x, ok := s.Known[p]; ok {
			n = a.metSaid(x)
		}
		if !slices.Contains(out, n) {
			out = append(out, n)
		}
	}
	if more := s.N - len(s.Some); more > 0 {
		out = append(out, a.bkT("bk.flaw.more", itoa(int64(more))))
	}
	return out
}

// moreSaid is these names, and how many more there are of n.
func (a *App) moreSaid(names []string, n int) []string {
	if more := n - len(names); more > 0 {
		names = append(names, a.bkT("bk.flaw.more", itoa(int64(more))))
	}
	return names
}

// olderSaid is files that are here as they were at another time: each with when that was.
func (a *App) olderSaid(o *protocol.Older) (out []string) {
	for _, x := range o.Some {
		switch at := store.ParseTime(x.At); {
		case x.Torn:
			out = append(out, a.bkT("bk.flaw.older.torn", a.fileSaid(x.Path)))
		case at.IsZero():
			out = append(out, a.bkT("bk.flaw.older.some", a.fileSaid(x.Path)))
		default:
			out = append(out, a.bkT("bk.flaw.older.of", a.fileSaid(x.Path), a.when(at)))
		}
	}
	return a.moreSaid(out, o.N)
}

// cameSaid is what came later: where each lies, whose moment it is, what it is and what to do with it.
func (a *App) cameSaid(l *protocol.Came) (out []string) {
	for _, x := range l.Some {
		said := a.bkT("bk.flaw.came.bare", x.Path)
		if at := store.ParseTime(x.At); !at.IsZero() {
			said = a.bkT("bk.flaw.came.row", x.Path, a.when(at))
		}
		if x.Torn {
			said += a.L.T("bk.flaw.came.torn")
		}
		switch x.What {
		case "keys", "own", "saved":
			said += a.L.T("bk.flaw.came." + x.What)
		}
		out = append(out, said)
	}
	return a.moreSaid(out, l.N)
}

// fileSaid is a file as it is called there; what has no name of its own to a person, by what it is.
func (a *App) fileSaid(p string) string {
	switch {
	case strings.HasPrefix(p, "saved/"):
		return a.L.T("bk.flaw.saved")
	case p == "ducter.db":
		return a.L.T("bk.flaw.small")
	}
	return p
}

// flawSaid is one of them: what, how much, what helps, and which ones behind one press. loud: something is lost,
// or still there that shouldn't be.
type flawSaid struct {
	id, title, how string
	names          []string
	loud           bool
	// alone: in a card of its own, with no tile above it to stand under.
	alone bool
	// do puts it right, one press away ("again", "forget"), and what that is called.
	do, act string
}

// flawsSaid: the losses first, then what may only be on its way still, what isn't here since it came back, a file that can't be read last.
func (a *App) flawsSaid(x *protocol.BackupFlaws, l *protocol.Left, place *protocol.BackupPlace, tried *protocol.BackupTried) (out []flawSaid) {
	if x == nil {
		x = &protocol.BackupFlaws{}
	}
	if place == nil {
		place = &protocol.BackupPlace{}
	}
	home, _ := a.backupHome()
	num := func(n int) string { return itoa(int64(n)) }
	if n := len(x.Gone); n > 0 {
		var on []string
		for _, at := range x.Gone {
			on = append(on, upperFirst(a.when(store.ParseTime(at))))
		}
		out = append(out, flawSaid{id: "gone", title: a.bkT(few("bk.flaw.gone", n), num(n)), how: a.bkT(few("bk.flaw.gone.how", n), place.Name), names: on, loud: true})
	}
	if s := x.Lost; s != nil {
		out = append(out, flawSaid{id: "lost", title: a.bkT(few("bk.flaw.lost", s.N), num(s.N)), how: a.bkT(few("bk.flaw.lost.how", s.N), place.Name), names: a.namesSaid(s), loud: true})
	}
	if n := len(out); n > 0 { // what helps is said once, under the last of them
		if !a.L.Han() {
			out[n-1].how += " "
		}
		out[n-1].how += a.L.T("bk.flaw.again")
	}
	undeletable := "bk.flaw.kept.how"
	if place.Kind == "bucket" {
		undeletable += ".bucket"
	}
	if h := x.Here; h != nil && len(h.Days) > 0 {
		var days []string
		for _, d := range h.Days {
			at, _ := time.ParseInLocation("2006-01-02", d, time.Local)
			days = append(days, a.day(at))
		}
		said, names := days[0], []string(nil)
		if n := len(days); n > 1 {
			said = a.bkT("bk.flaw.here.span", days[0], days[n-1])
			if n > 2 {
				for _, d := range days {
					names = append(names, upperFirst(d))
				}
			}
		}
		out = append(out, flawSaid{id: "here", title: a.bkT(few("bk.flaw.here", h.N), num(h.N)), how: a.bkT("bk.flaw.here.how", said), names: names, loud: true, do: "forget", act: a.L.T("bk.flaw.here.do")})
	}
	if x.Note != "" {
		out = append(out, flawSaid{id: "note", title: a.L.T("bk.flaw.note"), how: a.bkT("bk.flaw.note.how", place.Name), loud: true})
	}
	if x.Kept != "" {
		kept := undeletable
		if place.Kind == "drive" { // the old ones wait for the changed ones there
			kept = "bk.flaw.kept.how.drive"
		}
		out = append(out, flawSaid{id: "kept", title: a.L.T("bk.flaw.kept"), how: a.bkT(kept, place.Name), loud: true})
	}
	if x.Opens != "" {
		opens := undeletable
		if place.Kind == "drive" { // nobody has seen the new one leave
			opens = "bk.flaw.opens.drive"
		}
		out = append(out, flawSaid{id: "opens", title: a.L.T("bk.flaw.opens"), how: a.bkT(opens, place.Name), loud: true})
	}
	if x.Grows != "" && x.Kept == "" && x.Opens == "" { // the two before say the same of the key, for more than room
		out = append(out, flawSaid{id: "grows", title: a.L.T("bk.flaw.grows"), how: a.bkT("bk.flaw.grows.how", place.Name)})
	}
	if x.Unread != "" {
		out = append(out, flawSaid{id: "unread", title: a.bkT("bk.flaw.unread", place.Name), how: a.bkT("bk.flaw.unread.how", a.backupWhenIn(x.Unread)), loud: true})
	}
	if g := x.Again; g != nil {
		n, names := len(g.Backups), []string{}
		for _, at := range g.Backups {
			names = append(names, upperFirst(a.bkT("bk.flaw.wait.day", a.backupWhenIn(at))))
		}
		if g.Files != nil && g.Files.N > 0 {
			n, names = n+g.Files.N, append(names, a.namesSaid(g.Files)...)
		}
		if n > 0 {
			// A bucket has what it was given at once: nothing is on its way there.
			how := few("bk.flaw.wait.how", n)
			if place.Kind == "bucket" {
				how = "bk.flaw.wait.how.bucket"
			}
			out = append(out, flawSaid{id: "again", title: a.bkT(few("bk.flaw.wait", n), num(n)), how: a.bkT(how, place.Name), names: names})
		}
	}
	if l != nil {
		if s := l.Without; s != nil {
			out = append(out, flawSaid{id: "left", title: a.bkT(few("bk.flaw.left", s.N), num(s.N)), how: a.L.T(few("bk.flaw.left.how", s.N)), names: a.namesSaid(s)})
		}
		if len(l.Missing) > 0 {
			title, stretches := a.lostSaid(l.Missing)
			how := ""
			if l.Without == nil {
				how = a.L.T("bk.flaw.left.how")
			}
			out = append(out, flawSaid{id: "missing", title: title, how: how, names: stretches})
		}
		if l.Without != nil || len(l.Missing) > 0 { // what helps, once, under the last of them: here, or where backups went before
			last := &out[len(out)-1]
			if l.Again && l.Ready == nil {
				key := "bk.flaw.left.again"
				if tried != nil && tried.At == "asked" && tried.Files+tried.Entries == 0 {
					key = "bk.flaw.left.none"
				} else if l.Stuck {
					key = "bk.flaw.left.stuck"
				}
				last.how = a.sentences(last.how, a.bkT(key, place.Name))
				last.do, last.act = "again", a.L.T("bk.again")
			}
			sep := ", "
			if a.L.Han() {
				sep = "、"
			}
			if len(l.In) > 0 {
				last.how = a.sentences(last.how, a.bkT("bk.flaw.in", strings.Join(l.In, sep)))
			}
			var old []string
			for _, p := range l.Old {
				if !slices.Contains(old, p.Name) {
					old = append(old, p.Name)
				}
			}
			if len(old) > 0 {
				last.how = a.sentences(last.how, a.bkT("bk.flaw.old", strings.Join(old, sep)))
			}
		}
		if r := l.Ready; r != nil {
			n := r.Files + r.Entries
			out = append(out, flawSaid{id: "ready", title: a.bkT(few("bk.flaw.ready", n), moveCount(int64(n))), how: a.L.T("bk.flaw.ready.how"), do: "again", act: a.L.T("bk.flaw.ready.do")})
		}
		if o := l.Older; o != nil {
			out = append(out, flawSaid{id: "older", title: a.bkT(few("bk.flaw.older", o.N), num(o.N)), how: a.L.T("bk.flaw.older.how"), names: a.olderSaid(o)})
		}
		if l.Damaged {
			out = append(out, flawSaid{id: "unknown", title: a.L.T("bk.flaw.unknown"), how: a.L.T("bk.flaw.unknown.how")})
		}
		if b := l.Came; b != nil {
			out = append(out, flawSaid{id: "came", title: a.bkT(few("bk.flaw.came", b.N), num(b.N)), how: a.L.T("bk.flaw.came.how"), names: a.cameSaid(b)})
		}
	}
	if x.Newer != nil {
		out = append(out, flawSaid{id: "newer", title: a.L.T("bk.flaw.newer"), how: a.bkT("bk.flaw.newer.how", place.Name, a.when(store.ParseTime(x.Newer.At)), a.when(store.ParseTime(x.Newer.Of)))})
	}
	if s := x.Skipped; s != nil {
		out = append(out, flawSaid{id: "skipped", title: a.bkT(few("bk.flaw.skipped", s.N), num(s.N)), how: a.bkT(few("bk.flaw.skipped.how", s.N), home), names: a.namesSaid(s)})
	}
	return out
}

// asideSaid is what a computer had before a Ducter came to it, in one list.
func (a *App) asideSaid(what []string) string {
	names := []string{}
	for _, x := range what {
		names = append(names, a.L.T("arr.aside."+x))
	}
	return a.listed(names)
}

// listed is several names as one says them.
func (a *App) listed(names []string) (out string) {
	for i, x := range names {
		switch {
		case i > 0 && i == len(names)-1:
			out += a.L.T("arr.aside.and")
		case i > 0 && a.L.Han():
			out += "、"
		case i > 0:
			out += ", "
		}
		out += x
	}
	return out
}

// backupForgot is what a forgetting adds where backups work: when it leaves them, and who keeps it longer; ""
// where it isn't so.
func (a *App) backupForgot() string {
	b := a.backupNow().View.Backup
	if b.At != "on" || b.Trouble != nil || b.Place == nil {
		return ""
	}
	if b.Place.Kind == "drive" {
		return a.sentences(a.L.T("bk.forgot.week"), a.L.T("bk.forgot.drive"))
	}
	return a.L.T("bk.forgot")
}

// newAsk is what the new passphrase does to the old one, there: in a folder that syncs, its key file is kept until
// the new one has surely gone up.
func (a *App) newAsk(p *protocol.BackupPlace, former []protocol.OldPlace) string {
	if p == nil {
		return a.sentences(a.L.T("bk.new.ask"), a.L.T("bk.new.until"))
	}
	ask, until := a.L.T("bk.new.ask"), a.L.T("bk.new.until")
	if len(former) > 0 {
		ask = a.bkT("bk.new.ask.here", p.Name)
	}
	if p.Kind == "drive" {
		until = a.L.T("bk.new.drive")
	}
	return a.sentences(ask, until)
}

// formerName is a place backups went to before; one that has the name of the place there is now is called by its folder.
func (a *App) formerName(x protocol.OldPlace, now *protocol.BackupPlace) string {
	if now == nil || x.Name != now.Name {
		return x.Name
	}
	parts := strings.FieldsFunc(x.At, func(r rune) bool { return r == '/' || r == '\\' })
	if len(parts) == 0 {
		return x.Name
	}
	if folder := parts[len(parts)-1]; a.L.Han() {
		return a.bkT("bk.former.folder", x.Name, folder)
	} else {
		return a.bkT("bk.former.folder", folder, x.Name)
	}
}

// formerKeep is what the passphrase from then is still good for; "" where backups never went anywhere else.
func (a *App) formerKeep(now *protocol.BackupPlace, former []protocol.OldPlace) string {
	names := []string{}
	for _, x := range former {
		if n := a.formerName(x, now); !slices.Contains(names, n) {
			names = append(names, n)
		}
	}
	if len(names) == 0 {
		return ""
	}
	if a.L.Han() {
		return a.bkT("bk.former.keep", strings.Join(names, "、"))
	}
	return a.bkT("bk.former.keep", a.listed(names))
}

// sentences is several on one line, as each language sets them.
func (a *App) sentences(s ...string) string {
	out := ""
	for _, x := range s {
		if out != "" && x != "" && !a.L.Han() {
			out += " "
		}
		out += x
	}
	return out
}

// passSaid is the passphrase's page: keep, the older one that is still needed, as strong as what losing this one costs; old, what those before still open and what to do if somebody else has one, a paragraph each.
func (a *App) passSaid(b protocol.Backing, former []protocol.OldPlace) (title, lead, keep string, old []string) {
	place, until, was := a.L.T("bk.there"), "", a.L.T("bk.fresh.old")
	if b.Place != nil {
		place = b.Place.Name
	}
	if b.Fresh && b.Was != nil {
		until = a.bkT("bk.fresh.until", a.formerName(protocol.OldPlace{Name: b.Was.Name, At: b.Was.At}, b.Place))
		was = a.bkT("bk.fresh.old.named", a.formerName(protocol.OldPlace{Name: b.Was.Name, At: b.Was.At}, b.Place))
	}
	switch {
	case b.Passphrase == "":
		return a.L.T("bk.pass.else"), a.sentences(a.L.T("bk.pass.else.how"), until), "", nil
	case b.Fresh:
		return a.L.T("bk.pass.anew"), a.sentences(a.bkT("bk.fresh", place), until), "", []string{was, a.formerKeep(b.Place, former)}
	case b.Anew:
		return a.L.T("bk.pass.anew"), a.newAsk(b.Place, former), a.formerKeep(b.Place, former), nil
	}
	return a.L.T("bk.pass"), a.L.T("bk.pass.how"), a.formerKeep(b.Place, former), nil
}

// driveSaid: a drive's folder is on that computer, and its own app sends it up from there; whether it has, where that
// can be seen (D1256).
func (a *App) driveSaid(first bool, place string, up *protocol.BackupUp) string {
	key := "bk.drive"
	switch {
	case up != nil && up.At == "up":
		return a.bkT("bk.drive.up", place)
	case up != nil && up.At == "unseen":
		key = "bk.drive.unseen"
	case first && up == nil:
		key = "bk.drive.first"
	}
	home, _ := a.backupHome()
	if a.L.Han() {
		return a.bkT(key, home, place, place)
	}
	return a.bkT(key, place, home, place)
}

// upSaid is the one that is still here, under the last one that left (first: none has); "" when there is none.
func (a *App) upSaid(up *protocol.BackupUp, place string, first bool) string {
	switch {
	case up == nil || up.At != "here":
		return ""
	case first && up.Files > 0:
		return a.leftSaid(up.Files)
	case first:
		return a.bkT("bk.up.first", place)
	case up.Files > 0:
		return a.bkT("bk.up.here.left", a.backupWhenIn(up.Of), moveCount(int64(up.Files)))
	}
	return a.bkT("bk.up.here", a.backupWhenIn(up.Of))
}

// leftSaid is how much is still here, while something is in its way.
func (a *App) leftSaid(files int) string { return a.bkT("bk.up.left", moveCount(int64(files))) }

// waitsSaid is what is still here under what is in the way of a drive, and what stays there meanwhile. Nothing goes
// while files are known to wait; where they can't be counted any more, the last one that went up stays.
func (a *App) waitsSaid(up *protocol.BackupUp, first bool) (out []string) {
	if up == nil || up.At != "here" {
		return nil
	}
	if up.Files > 0 {
		out = append(out, a.leftSaid(up.Files))
	}
	switch {
	case first:
	case up.Files > 0:
		out = append(out, a.L.T("bk.up.keeps"))
	default:
		out = append(out, a.L.T("bk.up.last"))
	}
	return out
}

// placeField is which field of the form a reason is about; "" when it is about the place as a whole.
func placeFieldOf(why, kind string) string {
	switch kind {
	case "bucket":
		switch why {
		case "unreachable", "bad_place":
			return "address"
		case "no_bucket", "no_access":
			return "bucket"
		case "region":
			return "region"
		case "key_refused", "read_only":
			return "key"
		}
	case "folder":
		switch why {
		case "bad_place", "in_drive", "not_there", "not_allowed":
			return "folder"
		}
	}
	return ""
}

// ---------- a place being typed ----------

// addressOf is the address alone, of a bucket's place with our folder in it.
func addressOf(at string) string {
	if scheme, rest, ok := strings.Cut(at, "://"); ok {
		host, _, _ := strings.Cut(rest, "/")
		return scheme + "://" + host
	}
	return at
}

// storeAddress is an address as it was typed: without http or https, Ducter finds out which.
func storeAddress(s string) string { return strings.TrimRight(strings.TrimSpace(s), "/") }

// pick is the form as a place, nil while something is missing.
func (f *placeForm) pick(kind string) *protocol.PlacePick {
	if kind == "folder" {
		if s := strings.TrimSpace(f.folder); s != "" {
			return &protocol.PlacePick{Folder: s}
		}
		return nil
	}
	b := protocol.BucketPick{Address: storeAddress(f.address), Bucket: strings.TrimSpace(f.bucket), ID: strings.TrimSpace(f.id), Secret: strings.TrimSpace(f.secret)}
	if b.Secret == "" {
		b.Secret = f.held
	}
	b.Region = strings.TrimSpace(f.region)
	if b.Address == "" || b.Bucket == "" || b.ID == "" || b.Secret == "" {
		return nil
	}
	return &protocol.PlacePick{Bucket: &b}
}

// fill puts in what the door still knows of a try: never the key.
func (f *placeForm) fill(p *protocol.BackupPlace) {
	switch {
	case p == nil:
	case p.Kind == "folder" && f.folder == "":
		f.folder = p.At
	case p.Kind == "bucket" && f.address == "":
		f.address, f.bucket = addressOf(p.At), p.Name
	}
}

// offerOf is the offer a place was, nil when it isn't there now.
func offerOf(p *protocol.BackupPlace, offers []protocol.PlaceOffer) *protocol.PlaceOffer {
	if p == nil {
		return nil
	}
	for i, o := range offers {
		if o.Kind == p.Kind && o.Name == p.Name && o.Account == p.Account {
			return &offers[i]
		}
	}
	return nil
}

// folderName is a folder's own name, on whichever computer it is.
func folderName(p string) string {
	n := path.Base(strings.ReplaceAll(strings.TrimSpace(p), "\\", "/"))
	if n == "." || n == "/" {
		return ""
	}
	return n
}

// ---------- which page it is ----------

// backupScreen is a page: places, folder, bucket, checking, pass, look or status. change: backups go on meanwhile,
// so there is a way back to them.
type backupScreen struct {
	id     string
	broke  *protocol.BackupBroke
	change bool
}

func brokeKey(b *protocol.BackupBroke) string {
	if b == nil {
		return ""
	}
	s, _ := json.Marshal(b)
	return string(s)
}

// backupScreenOf: a try that ended opens where it can be put right: its form, or the places. With the system's
// folder panel there is no folder form to go back to. anew: it was a new passphrase, asked for on the page itself.
func backupScreenOf(v protocol.BackupView, open, shut string, anew, picks bool) backupScreen {
	at := v.Backup.At
	if at == "checking" {
		return backupScreen{id: "checking"}
	}
	broke := v.Broke
	if broke != nil && shut == brokeKey(broke) {
		broke = nil
	}
	if open == "look" {
		if at == "on" {
			return backupScreen{id: "look", broke: broke}
		}
		open = ""
	}
	if at == "passphrase" {
		return backupScreen{id: "pass", broke: broke}
	}
	goes := at != "off" && at != "shut"
	if goes && open == "" && (broke == nil || anew) {
		return backupScreen{id: "status", broke: broke}
	}
	id := open
	if id == "" {
		id = "places"
		if broke != nil && broke.Place != nil && placeFieldOf(broke.Why, broke.Place.Kind) != "" && !(picks && broke.Place.Kind == "folder") {
			id = broke.Place.Kind
		}
	}
	return backupScreen{id: id, broke: broke, change: goes}
}
