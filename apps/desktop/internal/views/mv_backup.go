package views

// D1212: a new Ducter that starts from a backup, on the page a move arrives on (mv_pages.go): where the backup
// is, its passphrase, what was found there, and which one to bring. The web's FromBody and FoundBody.

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/move"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// fromState is what was chosen and typed on the way back from a backup: in memory only, gone with the pages.
type fromState struct {
	on     bool   // the page is open
	picked string // "folder", "bucket", or an offer's id
	form   placeForm
	pass   string
	// looked: a try was made since the passphrase's field had the focus. One that was refused takes it, once.
	looked bool
	sent   bool // a look, or a bring, is on its way
	seed   *protocol.BackupPlace
	// what was found
	want    string // the one asked for, until the door has heard it
	tried   string
	damaged map[string]bool
	all     bool
	less    bool // what couldn't be brought back, by name
	lost    bool // the stretches that couldn't, by their time
	older   bool // what is here as it was at another time
	rest    map[string]bool
	day     string
	whose   int // which of the folders the passphrase opens, one more than its place; 0: not chosen
}

// backupOnly are the reasons only a place can have: a file in Ducter's own folder has no key and no address.
var backupOnly = map[string]bool{"not_there": true, "key_refused": true, "no_access": true, "read_only": true, "no_bucket": true, "region": true, "full": true, "clock": true, "not_allowed": true, "newer": true, "nothing": true, "bad_place": true}

var fileWhys = map[string]bool{"passphrase": true, "damaged": true, "no_space": true, "older": true, "failed": true, "broke_off": true, "unreachable": true}

// fromBroke: the last try was about a place, not about a file here.
func (a *App) fromBroke(r *move.Arriving, b *move.Broke) bool {
	return b != nil && (b.Place != nil || backupOnly[b.Why] || (a.mv.from.picked != "" || len(r.Copies) == 0) && fileWhys[b.Why])
}

// fromPicked is the place chosen, or the one a try that ended before this page was about.
func (a *App) fromPicked(r *move.Arriving, b *move.Broke) string {
	f := &a.mv.from
	if f.picked != "" || b == nil || b.Place == nil {
		return f.picked
	}
	if k := b.Place.Kind; k == "folder" || k == "bucket" {
		return k
	}
	if o := offerOf(b.Place, r.Places); o != nil {
		return o.ID
	}
	return ""
}

// chooseBackup is 原来的电脑不在了，我有备份 / The old computer is gone, I have a backup. On a new Mac the Ducter
// that looks for it starts first; like a move that comes here, it needs no AI agent and no name.
func (a *App) chooseBackup() {
	a.mv.from = fromState{on: true}
	if a.setup.phase == setupChoose {
		a.mv.chose, a.mv.told, a.setup.bringing = "backup", false, true
		a.launch()
	}
}

// fromTo goes to a place's page, or back to the places (""). What the last try said is let go of.
func (a *App) fromTo(picked string) {
	f := &a.mv.from
	f.on, f.picked, f.pass = true, picked, ""
	if moveAt(a.moveHome()).View.Broke != nil {
		a.moveDo(move.Verb{Do: "choose"})
	}
}

// fromUp is one step back: a place to the places, the places to the two choices.
func (a *App) fromUp() {
	st := moveAt(a.moveHome())
	r := st.View.Arriving
	switch {
	case r != nil && r.At == "found":
		a.fromElse()
	case r != nil && a.fromPicked(r, st.View.Broke) != "":
		a.fromTo("")
	default:
		a.chooseAgain()
	}
}

// fromElse is back to the places, from what was found in one of them.
func (a *App) fromElse() {
	a.mv.from.on, a.mv.from.picked, a.mv.from.pass = true, "", ""
	a.moveDo(move.Verb{Do: "choose"})
}

// fromTick takes what became of a look: heard, the secret leaves its field. The passphrase stays as it was typed until it
// opened something: one that was refused is put right in place.
func (a *App) fromTick(st move.State) {
	f := &a.mv.from
	if r := st.View.Arriving; r != nil && r.At == "found" {
		f.pass = ""
	}
	if !f.sent || st.Sending {
		return
	}
	f.sent = false
	if st.Unsent {
		return
	}
	if f.want != "" {
		f.tried, f.want = f.want, ""
	} else {
		f.looked = true
		f.form.heard(st.View.Broke != nil && st.View.Broke.Why == "key_refused")
	}
}

// fromSaid is why a try from a backup ended.
func (a *App) fromSaid(b *move.Broke, place *protocol.BackupPlace) whySaid {
	switch b.Why {
	case "passphrase":
		return whySaid{how: a.L.T("arr.from.passphrase")}
	case "no_space":
		if b.Need > 0 {
			return whySaid{how: a.bkT("arr.from.space", moveSize(b.Need), moveSize(b.Free))}
		}
		return whySaid{how: a.L.T("mv.new.copy.space")}
	case "older":
		return whySaid{how: a.L.T("mv.new.copy.older")}
	case "damaged", "broke_off":
		return whySaid{how: a.L.T("arr.from.damaged")}
	}
	return a.backupWhyAt(b.Why, place, "read")
}

// fromNotice says it; that nothing was put in place, once.
func (a *App) fromNotice(c *ui.Context, said whySaid) {
	sub := a.L.T("arr.from.safe")
	if strings.Contains(said.how, strings.TrimRight(sub, "。.")) {
		sub = ""
	}
	a.backupNotice(c, "from-why", noticeAlert, said, sub, nil)
}

// moveFrom is where the backup is, then its passphrase and what a folder or a bucket needs.
func (a *App) moveFrom(c *ui.Context, st move.State, r *move.Arriving, b *move.Broke) movePageIs {
	t := a.T
	f := &a.mv.from
	p := movePageIs{key: "from", face: theme.Idle, title: a.L.T("arr.from"), leads: []string{a.L.T("arr.from.how")}, back: a.fromUp}
	if r.At != "choose" { // its Ducter is starting
		p.body = func() {
			a.moveCard(c, "from-wait", true, func() {
				ui.Column(c).MinHeight(160).Justify(ui.Center).Children(func() { a.moveWait(c, a.L.T("mv.from.ready")) })
			})
		}
		return p
	}
	why := ""
	if a.fromBroke(r, st.View.Broke) {
		why, p.face = b.Why, theme.NeedsYou
	}
	picked := a.fromPicked(r, st.View.Broke)
	if why != "" && b.Place != nil && f.seed != b.Place {
		f.seed = b.Place
		f.form.fill(b.Place)
	}
	var place *protocol.BackupPlace
	switch picked {
	case "":
		place = b.Place
	case "folder":
		if n := folderName(f.form.folder); n != "" {
			place = &protocol.BackupPlace{Kind: picked, Name: n}
		}
	case "bucket":
		if n := strings.TrimSpace(f.form.bucket); n != "" {
			place = &protocol.BackupPlace{Kind: picked, Name: n}
		}
	default:
		for _, o := range r.Places {
			if o.ID == picked {
				place = &protocol.BackupPlace{Kind: o.Kind, Name: o.Name, App: o.App, Account: o.Account}
			}
		}
		if place == nil { // unplugged since
			picked, place = "", b.Place
		}
	}
	if picked == "" {
		p.body = func() {
			if why != "" {
				a.fromNotice(c, a.fromSaid(b, place))
			}
			a.backupPlaces(c, r.Places, func(o protocol.PlaceOffer) { a.fromTo(o.ID) }, func() {
				if !a.backupPicks() {
					a.fromTo("folder")
					return
				}
				a.pickBackupFolder(a.L.T("arr.from.how"), a.L.T("mv.from.pick"), func(dir string) {
					if at := moveAt(a.moveHome()).View.Arriving; f.on && at != nil && at.At == "choose" { // still asked for
						f.form.folder = dir
						a.fromTo("folder")
					}
				}, func() { a.fromTo("folder") })
			}, func() { a.fromTo("bucket") }, func() {
				if len(r.Copies) > 0 && a.onwardRow(c, "files", a.placeTile(c, "file", ""), a.L.T("arr.from.files"), []string{a.L.T("arr.from.files.line")}, false) {
					a.mv.file, a.mv.pass = true, ""
					a.fromTo("")
				}
			})
		}
		return p
	}
	typed := picked == "folder" || picked == "bucket"
	pick := &protocol.PlacePick{Offer: picked}
	if typed {
		pick = f.form.pick(picked)
	}
	go_ := func() {
		if pick != nil && strings.TrimSpace(f.pass) != "" && !st.Sending {
			f.picked, f.sent = picked, true
			f.want, f.tried, f.day, f.whose, f.all, f.damaged = "", "", "", 0, false, nil
			a.mv.copying = ""
			a.moveDo(move.Verb{Do: "look", Place: pick, Passphrase: strings.TrimSpace(f.pass)})
		}
	}
	// A folder from the system's panel is a place like the others, not a line to type.
	row := !typed || picked == "folder" && a.backupPicks() && f.form.folder != ""
	field := ""
	if why == "passphrase" {
		field = "pass"
	} else if !row {
		field = placeFieldOf(why, picked)
	}
	p.key, p.leads = "from:"+picked, nil
	if picked == "bucket" {
		p.leads = []string{a.L.T("arr.from.bucket")}
	}
	p.body = func() {
		if picked == "bucket" {
			ui.Row(c.Key("from-help")).Justify(ui.Center).Children(func() { a.bucketHelp(c) })
		}
		if why != "" && field == "" {
			a.fromNotice(c, a.fromSaid(b, place))
		}
		if row {
			a.group(c, "from-place", "", "", func() {
				if typed {
					a.tileRowTip(c, "place", a.placeTile(c, "folder", ""), folderName(f.form.folder), f.form.folder, f.form.folder, sideMuted, nil)
				} else {
					a.placeHead(c, place.Kind, place.App, place.Name, place.Account)
				}
			})
		}
		a.moveCard(c, "from-pass", true, func() {
			if !row {
				a.placeFields(c, picked, &f.form, why, place, true, go_)
			}
			wrong := ""
			if field == "pass" {
				wrong = a.L.T("arr.from.passphrase")
			}
			in := a.moveFieldNote(c, "from-pass", a.L.T("bk.pass.label"), &f.pass, "ABCD-EFGH-JKMN-PQRS", wrong, a.L.T("arr.from.pass.how"), false, go_)
			if wrong != "" && f.looked {
				f.looked = false
				in.Focus()
			}
		})
		a.moveUnsent(c, st)
		a.moveActs(c, func() {
			if f.sent && f.want == "" {
				a.busyButton(c, a.L.T("mv.new.copy.go"), "", t.ControlMD, t.Bg)
			} else if a.buttonForState(c, a.L.T("mv.new.copy.go"), "", btnPrimary, t.ControlMD, t.Bg, pick == nil || strings.TrimSpace(f.pass) == "") {
				go_()
			}
			if a.button(c, a.L.T("arr.found.else"), btnText, t.ControlMD, t.Bg) {
				a.fromTo("")
			}
		})
	}
	return p
}

// moveLess is what couldn't be brought back, or come along in a move: how much of it, and where it may still be;
// which ones, on demand.
func (a *App) moveLess(c *ui.Context, s *protocol.Some, moved bool, how string) {
	if s == nil {
		return
	}
	key := "arr.sure.less"
	if moved {
		key = "arr.moved.less"
	}
	a.moveNames(c, "less", a.bkT(few(key, s.N), itoa(int64(s.N))), a.L.T(how), a.namesSaid(s), &a.mv.from.less)
}

// moveOlder is what is here as it was at another time, and whether the right one is still looked for.
func (a *App) moveOlder(c *ui.Context, o *protocol.Older) {
	if o != nil {
		a.moveNames(c, "older", a.bkT(few("bk.flaw.older", o.N), itoa(int64(o.N))), a.L.T("bk.flaw.older.how"), a.olderSaid(o), &a.mv.from.older)
	}
}

func (a *App) moveNames(c *ui.Context, key, title, how string, names []string, open *bool) {
	t := a.T
	foot := t.S3
	if len(names) > 0 && !*open { // the way to the names is tall enough to press; its own air is under it
		foot = t.S1
	}
	a.notice(c, "move-"+key, noticeInfo, nil, func() {
		uiText(c, keepClauses(title)).FontSize(t.SM).FontWeight(700).LineHeight(a.leading(1.5)).TextColor(t.Ink)
		uiText(c, keepClauses(how)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft)
		if len(names) > 0 {
			a.whichOnes(c, key, names, open)
		}
	}, nil).Padding(t.S3, t.S5, foot, t.S5)
}

// stretchWhen is when a stretch was: within a day the date is said once. Empty when its moments aren't known.
func (a *App) stretchWhen(m protocol.Missing) string {
	x, y := store.ParseTime(m.From), store.ParseTime(m.To)
	switch {
	case x.IsZero() && y.IsZero():
		return ""
	case y.IsZero():
		return a.bkT("arr.lost.near", a.when(x))
	case x.IsZero() && m.From == "":
		return a.bkT("arr.lost.before", a.when(y))
	case x.IsZero() || a.when(x) == a.when(y):
		return a.bkT("arr.lost.near", a.when(y))
	}
	to := a.when(y)
	if a.day(x) == a.day(y) {
		to = i18n.Clock(y)
	}
	return a.bkT(few("arr.lost.span", m.Entries), a.when(x), to)
}

// lostSaid is what of the conversation and the tasks couldn't come back: one stretch with its time, several as
// their sum and each of them on demand (the web's lostSaid).
func (a *App) lostSaid(missing []protocol.Missing) (title string, stretches []string) {
	n := 0
	for _, m := range missing {
		n += m.Entries
		if len(missing) > 1 {
			when := a.stretchWhen(m)
			if when == "" {
				when = a.L.T("arr.lost.some")
			}
			stretches = append(stretches, a.bkT(few("arr.lost.row", m.Entries), upperFirst(when), moveCount(int64(m.Entries))))
		}
	}
	args := []string{moveCount(int64(n))}
	key := "arr.lost"
	if len(missing) == 1 {
		if when := a.stretchWhen(missing[0]); when != "" {
			key, args = "arr.lost.when", append(args, when)
			if a.L.Han() {
				args[0], args[1] = args[1], args[0]
			}
		}
	}
	return a.bkT(few(key, n), args...), stretches
}

// moveLost says it on the pages after, with one line more under it.
func (a *App) moveLost(c *ui.Context, missing []protocol.Missing, more string) {
	if len(missing) == 0 {
		return
	}
	t := a.T
	title, stretches := a.lostSaid(missing)
	foot := t.S3
	if len(stretches) > 0 && !a.mv.from.lost {
		foot = t.S1
	}
	a.notice(c, "move-lost", noticeInfo, nil, func() {
		uiText(c, keepClauses(title)).FontSize(t.SM).FontWeight(700).LineHeight(a.leading(1.5)).TextColor(t.Ink)
		if more != "" {
			uiText(c, keepClauses(more)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft)
		}
		if len(stretches) > 0 {
			a.whichOnes(c, "lost", stretches, &a.mv.from.lost)
		}
	}, nil).Padding(t.S3, t.S5, foot, t.S5)
}

// foundIn is every folder there that the passphrase opens, the one that was last first; folder, its own name where
// one computer has two (the web's foundIn).
func foundIn(r *move.Arriving) (all []protocol.FoundBackups, folder []string) {
	all = append([]protocol.FoundBackups{{Place: r.Place, From: r.From, Backups: r.Backups, Unread: r.Unread}}, r.More...)
	of := map[string]int{}
	for _, x := range all {
		of[x.From]++
	}
	for _, x := range all {
		s := ""
		if of[x.From] > 1 && x.Place != nil {
			s = folderName(x.Place.At)
		}
		folder = append(folder, s)
	}
	return all, folder
}

// moveFound is what is there: the latest one by its time, the others behind one tap. A damaged one is marked
// and can't be chosen. Several folders the passphrase opens: whose, first.
func (a *App) moveFound(c *ui.Context, st move.State, r *move.Arriving, b *move.Broke) movePageIs {
	t := a.T
	f := &a.mv.from
	why := b.Why
	bringing := f.sent && f.want != ""
	if why == "damaged" && !st.Sending { // the door may not say which: it is the one tried here, or the only one there
		id := f.tried
		if len(r.Backups) == 1 && len(r.More) == 0 {
			id = r.Backups[0].ID
		}
		if f.damaged == nil {
			f.damaged = map[string]bool{}
		}
		if id != "" {
			f.damaged[id] = true
		}
	}
	bad := func(x protocol.BackupDay) bool { return x.Damaged || f.damaged[x.ID] }
	folders, names := foundIn(r)
	triedIn, usable := 0, false
	for i, x := range folders {
		for _, d := range x.Backups {
			if d.ID == f.tried {
				triedIn = i
			}
			usable = usable || !bad(d)
		}
	}
	at := triedIn
	if n := f.whose - 1; n >= 0 && n < len(folders) {
		at = n
	}
	// From here on, the chosen one's own.
	one := *r
	one.Place, one.From, one.Backups, one.Unread = folders[at].Place, folders[at].From, folders[at].Backups, folders[at].Unread
	r = &one
	if why == "damaged" && at != triedIn {
		why = "" // that was the other's
	}
	// The next earlier good one after a damaged one; after any other trouble the same one stays chosen.
	tried, chosen, anyBad := -1, -1, false
	for i, x := range r.Backups {
		if x.ID == f.tried {
			tried = i
		}
		anyBad = anyBad || bad(x)
	}
	after := tried - 1
	if why == "damaged" {
		after = max(tried, 0)
	}
	for i, x := range r.Backups {
		if bad(x) {
			continue
		}
		if x.ID == f.day {
			chosen = i
			break
		}
		if chosen < 0 || chosen <= after && i > after {
			chosen = i
		}
	}
	all := f.all || why != "" && len(r.Backups) > 1 || anyBad
	lead := a.bkT("arr.found.how", r.From)
	if len(folders) > 1 {
		lead = a.bkT("arr.found.several", itoa(int64(len(folders))))
	}
	p := movePageIs{key: "found", face: theme.Done, title: a.L.T("arr.found"), leads: []string{lead}, back: a.fromUp}
	if b.Why != "" {
		p.face, p.title = theme.NeedsYou, a.L.T("arr.found.which")
		if !usable {
			p.title = a.L.T("arr.found.no")
		}
	}
	when := func(x protocol.BackupDay) string { return upperFirst(a.when(store.ParseTime(x.At))) }
	// A newer one that can't be read: the first here is the latest that can.
	latest := "arr.found.latest"
	if r.Unread != "" {
		latest += ".read"
	}
	// What one lacks is said of it before it is chosen: files, those it has only older, then entries.
	lacks := a.lacksSaid
	// A gap in the latest one: the latest without, and no more files gone, is one press away.
	whole := -1
	if len(r.Backups) > 0 && r.Backups[0].Missing > 0 {
		for i, x := range r.Backups {
			if i > 0 && !bad(x) && x.Missing == 0 && x.Without <= r.Backups[0].Without {
				whole = i
				break
			}
		}
	}
	p.body = func() {
		if len(folders) > 1 {
			a.group(c, "whose", "", "", func() {
				for i, x := range folders {
					facts := []string{}
					if len(x.Backups) > 0 {
						facts = append(facts, a.bkT("arr.found.last", a.when(store.ParseTime(x.Backups[0].At))))
					}
					if names[i] != "" {
						facts = append(facts, names[i])
					}
					a.sep(c)
					if a.choiceLine(c, "whose:"+itoa(int64(i)), spoken(a.L, x.From, names[i]), i == at, false, func() {
						uiText(c, x.From).FontSize(t.MD).FontWeight(700).TextColor(t.Ink).SingleLine()
						ui.Row(c.Key("facts")).Gap(t.S3).Children(func() {
							for _, s := range facts {
								uiText(c.Key(s), s).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).SingleLine()
							}
						})
					}) {
						f.whose, f.day = i+1, ""
					}
				}
			})
		}
		if why != "" {
			said := a.fromSaid(b, b.Place)
			if why == "damaged" {
				said = whySaid{how: a.L.T("arr.found.damaged")}
				if chosen < 0 {
					said.how = a.L.T("arr.found.none")
				}
			}
			a.fromNotice(c, said)
		} else if r.Unread != "" {
			sub := ""
			if r.Place != nil && r.Place.Kind == "drive" {
				sub = a.L.T("arr.found.unread.drive")
			}
			a.backupNotice(c, "found-unread", noticeInfo, whySaid{a.L.T("arr.found.unread"), a.bkT("arr.found.unread.how", a.when(store.ParseTime(r.Unread)))}, sub, nil)
		}
		a.group(c, "found", "", "", func() {
			if !all && len(r.Backups) > 0 {
				x, over := r.Backups[max(chosen, 0)], latest
				if chosen > 0 {
					over = "arr.found.whole"
				}
				a.tileRowOver(c, "latest", a.clayTile(c, "set_folders", false), a.L.T(over), when(x), []string{tidySize(x.Bytes)}, lacks(x))
				return
			}
			show := float32(5.5) // the half one says there are more
			if why != "" {
				show = 3.5 // under what is said over them, with the button still in sight
			}
			a.dayList(c, len(r.Backups), show, func(i int) {
				x := r.Backups[i]
				label := when(x)
				if bad(x) {
					label = spoken(a.L, label, a.L.T("arr.found.bad"))
				} else {
					label = spoken(a.L, append([]string{label}, lacks(x)...)...)
				}
				if a.choiceLine(c, "day:"+x.ID, label, i == chosen, bad(x), func() {
					ink := t.Ink
					if bad(x) {
						ink = t.InkMuted
					}
					uiText(c, when(x)).FontSize(t.MD).FontWeight(700).TextColor(ink).SingleLine()
					ui.Row(c.Key("facts")).Gap(t.S3).Children(func() {
						fact := func(s string, ink ui.Color, weight int) {
							uiText(c.Key(s), s).FontSize(t.SM).FontWeight(weight).LineHeight(a.leading(1.5)).TextColor(ink).SingleLine()
						}
						if !bad(x) {
							fact(tidySize(x.Bytes), t.InkMuted, 400)
							for _, s := range lacks(x) {
								fact(s, t.Ink, 600)
							}
						}
						if i == 0 {
							fact(a.L.T(latest), t.InkMuted, 400)
						}
						if bad(x) {
							fact(a.L.T("arr.found.bad"), t.Failed.Ink, 400)
						}
					})
				}) {
					f.day = x.ID
				}
			})
		})
		if chosen >= 0 && (r.Backups[chosen].Missing > 0 || chosen == whole) {
			ui.Column(c.Key("found-gap")).Gap(t.S1).AlignItems(ui.Center).Children(func() {
				note := func(s string) {
					uiText(c.Key(s), keepClauses(s)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).TextAlign(ui.Center)
				}
				say, to := "arr.found.latest.go", 0
				if chosen == whole {
					note(a.L.T("arr.found.gap.on"))
				} else {
					say, to = "arr.found.whole.go", whole
					note(a.L.T("arr.found.gap.how"))
				}
				if whole < 0 || all {
					return
				}
				if chosen != whole {
					note(a.bkT("arr.found.gap.whole", a.when(store.ParseTime(r.Backups[whole].At))))
				}
				ui.Row(c.Key("swap")).Padding(t.S2, 0, t.S2, 0).Children(func() {
					if a.button(c, a.L.T(say), btnSecondary, t.ControlSM, t.Bg) {
						f.day = r.Backups[to].ID
					}
				})
			})
		}
		if chosen >= 0 && r.Backups[chosen].Without > 0 && r.Backups[chosen].Missing == 0 {
			// With entries missing too, what is damaged is said once, for both (above).
			said, less := a.L.T("arr.found.less.how"), r.Backups[chosen].Without
			for _, x := range r.Backups[chosen+1:] {
				if !bad(x) && x.Without < less {
					if !a.L.Han() {
						said += " "
					}
					said += a.L.T("arr.found.less.earlier")
					break
				}
			}
			uiText(c.Key("found-less"), keepClauses(said)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).TextAlign(ui.Center)
		}
		if chosen >= 0 && r.Backups[chosen].Older > 0 && r.Backups[chosen].Without == 0 && r.Backups[chosen].Missing == 0 {
			uiText(c.Key("found-older"), keepClauses(a.L.T("arr.found.older.how"))).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted).TextAlign(ui.Center)
		}
		a.moveUnsent(c, st)
		a.moveActs(c, func() {
			if chosen >= 0 {
				id := r.Backups[chosen].ID
				if bringing {
					a.busyButton(c, a.L.T("arr.found.go"), "", t.ControlMD, t.Bg)
				} else if a.button(c, a.L.T("arr.found.go"), btnPrimary, t.ControlMD, t.Bg) {
					f.sent, f.want = true, id
					a.moveDo(move.Verb{Do: "bring", ID: id})
				}
			}
			if !all && len(r.Backups) > 1 && a.button(c, a.L.T("arr.found.earlier"), btnText, t.ControlMD, t.Bg) {
				f.all = true
			}
			if a.button(c, a.L.T("arr.found.else"), btnText, t.ControlMD, t.Bg) {
				a.fromElse()
			}
		})
	}
	return p
}

// lacksSaid is what one backup there lacks: files, those it has only older, then entries.
func (a *App) lacksSaid(x protocol.BackupDay) (out []string) {
	if x.Without > 0 {
		out = append(out, a.bkT(few("arr.found.less", x.Without), moveCount(int64(x.Without))))
	}
	if x.Older > 0 {
		out = append(out, a.bkT(few("arr.found.older", x.Older), moveCount(int64(x.Older))))
	}
	if x.Missing > 0 {
		out = append(out, a.bkT(few("arr.found.gap", x.Missing), moveCount(int64(x.Missing))))
	}
	return out
}
