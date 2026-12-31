package views

import (
	"errors"
	"fmt"
	"path"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/backup"
	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/move"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// fakeBackup is /backup without a port: the view a test puts, and every verb said to it.
type fakeBackup struct {
	st   backup.State
	said []protocol.BackupVerb
}

func (d *fakeBackup) State() backup.State { return d.st }
func (d *fakeBackup) Do(v protocol.BackupVerb) {
	d.said = append(d.said, v)
	d.st.Doing, d.st.Missed = v.Do, ""
}
func (d *fakeBackup) Watch(bool) {}
func (d *fakeBackup) Nudge()     {}
func (d *fakeBackup) put(b protocol.Backing, w *protocol.BackupBroke) {
	d.st = backup.State{Known: true, View: protocol.BackupView{Backup: b, Broke: w}}
}
func (d *fakeBackup) last() protocol.BackupVerb {
	if len(d.said) == 0 {
		return protocol.BackupVerb{}
	}
	return d.said[len(d.said)-1]
}

// Made-up places and names, the web demo's own (apps/web/demo-backup.ts).
const testPass = "K7PM-3XQD-R9TW-B4HN"

func bkOffers(a *App) []protocol.PlaceOffer {
	cloud := "iCloud Drive"
	if a.L.Han() {
		cloud = "iCloud 云盘"
	}
	const gb = 1 << 30
	return []protocol.PlaceOffer{
		{ID: "icloud", Kind: "drive", App: "icloud", Name: cloud},
		{ID: "gd-1", Kind: "drive", App: "google_drive", Name: "Google Drive", Account: "ada@example.com"},
		{ID: "gd-2", Kind: "drive", App: "google_drive", Name: "Google Drive", Account: "studio@example.com"},
		{ID: "dropbox", Kind: "drive", App: "dropbox", Name: "Dropbox"},
		{ID: "disk", Kind: "disk", Name: "Backup Disk", Free: 812 * gb},
		{ID: "nas", Kind: "share", Name: "home-nas", Free: 3400 * gb},
	}
}

func bkPlace(kind string) *protocol.BackupPlace {
	switch kind {
	case "bucket":
		return &protocol.BackupPlace{Kind: "bucket", Name: "ducter-backup", At: "https://example.r2.cloudflarestorage.com"}
	case "folder":
		return &protocol.BackupPlace{Kind: "folder", Name: "Backups", At: "/Users/ada/Documents/Backups", Here: true}
	case "disk":
		return &protocol.BackupPlace{Kind: "disk", Name: "Backup Disk", At: "/Volumes/Backup Disk/Ducter Backup grand-panda-ribbon"}
	}
	return &protocol.BackupPlace{Kind: "drive", App: "google_drive", Name: "Google Drive", Account: "ada@example.com", At: "/Users/ada/Google Drive/Ducter Backup grand-panda-ribbon"}
}

// bkAt is a moment some days before the test's day.
func bkAt(now time.Time, h, m, days int) string {
	return time.Date(now.Year(), now.Month(), now.Day()-days, h, m, 0, 0, time.Local).Format(time.RFC3339)
}

var bkWhys = []string{"unreachable", "not_there", "key_refused", "no_access", "read_only", "no_bucket", "full", "clock", "not_allowed", "another", "newer", "damaged", "bad_place", "in_drive", "clock_here", "too_many_keys", "region", "no_space", "not_up", "key_gone", "key_shut", "settings_shut", "failed"}

func bkAbout(why string) *protocol.BackupPlace {
	switch why {
	case "unreachable", "key_refused", "no_access", "read_only", "no_bucket", "clock", "bad_place", "clock_here", "too_many_keys", "region":
		return bkPlace("bucket")
	case "not_there", "another":
		return bkPlace("disk")
	}
	return bkPlace("drive")
}

func bkDays(now time.Time) (out []protocol.BackupDay) {
	for i := range 12 {
		x := protocol.BackupDay{ID: itoa(int64(i)), At: bkAt(now, 3, 12, i), Bytes: 1.31*(1<<30) - float64(i)*9*(1<<20)}
		if i == 3 {
			x.Without = 2
		}
		out = append(out, x)
	}
	return out
}

// bkFolder is one of two lots of backups in the same bucket.
func bkFolder(name string) *protocol.BackupPlace {
	p := *bkPlace("bucket")
	p.At += "/ducter-backup/" + name
	return &p
}

// backupScenes are the states the shots and the checks share, by the web demo's names.
var backupScenes = func() map[string]func(*App, *fakeBackup, time.Time) {
	type scene = func(*App, *fakeBackup, time.Time)
	size := 1.31 * (1 << 30)
	on := func(place *protocol.BackupPlace, more func(*protocol.Backing, time.Time)) scene {
		return func(a *App, d *fakeBackup, now time.Time) {
			b := protocol.Backing{At: "on", Place: place, Last: &protocol.Backed{At: bkAt(now, 3, 12, 0)}, Offers: bkOffers(a)}
			if more != nil {
				more(&b, now)
			}
			d.put(b, nil)
		}
	}
	flaws := func(which ...string) func(*protocol.Backing, time.Time) {
		return func(b *protocol.Backing, now time.Time) {
			x := protocol.BackupFlaws{}
			for _, w := range which {
				switch w {
				case "skipped":
					x.Skipped = &protocol.Some{N: 1, Some: []string{"Private/check-up.pdf"}}
					if len(which) > 1 {
						x.Skipped = &protocol.Some{N: 12, Some: []string{"Private/check-up.pdf", "apps/trip/", "media/2026-12/scan.png"}}
					}
				case "lost":
					x.Lost = &protocol.Some{N: 3, Some: []string{"media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"}}
				case "gone":
					x.Gone = []string{bkAt(now, 3, 12, 24)}
					if len(which) > 1 {
						x.Gone = append(x.Gone, bkAt(now, 3, 12, 31))
					}
				case "again":
					x.Again = &protocol.BackupAgain{Files: &protocol.Some{N: 5, Some: []string{"media/2026-12/scan.png", "media/2026-12/trip.mov", "saved/logins.json"}}, Backups: []string{bkAt(now, 3, 12, 0)}}
				case "met": // pictures and a video from what was said
					x.Lost = &protocol.Some{N: 4, Some: []string{"media/1.jpg", "media/2.png", "media/3.mp4", "media/4.jpg"}, Known: map[string]protocol.Known{
						"media/1.jpg": {Kind: "picture", At: bkAt(now, 9, 10, 9), Name: "kitchen shelf.jpg"}, "media/2.png": {Kind: "picture", At: bkAt(now, 9, 10, 11)},
						"media/3.mp4": {Kind: "video", At: bkAt(now, 9, 10, 1), Task: true}, "media/4.jpg": {Kind: "picture"}}}
				case "grows":
					x.Grows = bkAt(now, 3, 12, 5)
				case "note":
					x.Note = bkAt(now, 3, 12, 2)
				case "kept":
					x.Kept = bkAt(now, 3, 12, 4)
				case "unread":
					x.Unread = bkAt(now, 3, 12, 4)
				case "here":
					x.Here = &protocol.BackupHere{N: 3, Days: []string{bkAt(now, 12, 0, 9)[:10], bkAt(now, 12, 0, 7)[:10], bkAt(now, 12, 0, 5)[:10]}}
				case "opens":
					x.Opens = bkAt(now, 3, 12, 9)
				case "newer":
					x.Newer = &protocol.BackupNewer{At: bkAt(now, 3, 12, 2), Of: bkAt(now, 3, 12, 6)}
				}
			}
			b.Flaws = &x
		}
	}
	// What this Ducter came back without: it is the home's, wherever its backups stand.
	left := func(what string, over scene) scene {
		return func(a *App, d *fakeBackup, now time.Time) {
			over(a, d, now)
			d.st.View.Left = map[string]*protocol.Left{
				"left":  {Without: &protocol.Some{N: 5, Some: []string{"media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"}}, Again: true, Missing: []protocol.Missing{{Entries: 96, To: bkAt(now, 9, 10, 60)}, {Entries: 1204, From: bkAt(now, 21, 40, 9), To: bkAt(now, 8, 5, 7)}}},
				"older": {Without: &protocol.Some{N: 1, Some: []string{"media/2026-10/beach.jpg"}}, Older: &protocol.Older{N: 7, Some: []protocol.OldFile{{Path: "media/2026-12/thesis.md", At: bkAt(now, 3, 12, 6)}, {Path: "apps/trip/trip.db", Torn: true}, {Path: "persona.json"}}}, In: []string{"Dropbox"}},
				"ended": {Came: &protocol.Came{N: 3, Some: []protocol.CameFile{{Path: "From the backup/apps/trip/thesis.md", At: bkAt(now, 3, 12, 6)}, {Path: "From the backup/keys.env", At: bkAt(now, 3, 12, 6), What: "keys"}, {Path: "From the backup/saved/p.enc", At: bkAt(now, 3, 12, 6), What: "saved"}}}},
				"ready": {Without: &protocol.Some{N: 5, Some: []string{"media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"}}, Again: true, Ready: &protocol.Ready{Files: 4}},
				"late":  {Damaged: true, Came: &protocol.Came{N: 1, Some: []protocol.CameFile{{Path: "From the backup/projects.json", At: bkAt(now, 3, 12, 6), What: "own"}}}},
				"stuck": {Without: &protocol.Some{N: 1, Some: []string{"media/2026-10/beach.jpg"}}, Again: true, Stuck: true},
				"old":   {Without: &protocol.Some{N: 5, Some: []string{"media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"}}, Old: []protocol.OldPlace{{Name: "Dropbox", At: "/Users/ada/Dropbox/Ducter Backup calm-otter-lamp"}}},
				"in":    {Without: &protocol.Some{N: 5, Some: []string{"media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"}}, In: []string{"Google Drive"}},
			}[what]
		}
	}
	// former: backups went to another place before; same: to another folder in the place of now.
	former := func(over scene, same bool) scene {
		return func(a *App, d *fakeBackup, now time.Time) {
			over(a, d, now)
			x := protocol.OldPlace{Name: bkPlace("disk").Name, At: bkPlace("disk").At}
			if p := bkPlace(""); same {
				x = protocol.OldPlace{Name: p.Name, At: path.Dir(p.At) + "/Ducter Backup quiet-heron-meadow"}
			}
			d.st.View.Former = []protocol.OldPlace{x}
		}
	}
	aside := func(over scene) scene {
		return func(a *App, d *fakeBackup, now time.Time) { over(a, d, now); d.st.View.Aside = 1.4 * (1 << 30) }
	}
	at := func(b protocol.Backing) scene {
		return func(a *App, d *fakeBackup, now time.Time) { d.put(b, nil) }
	}
	look := func(l func(time.Time) *protocol.BackupLook) scene {
		return func(a *App, d *fakeBackup, now time.Time) {
			on(bkPlace(""), nil)(a, d, now)
			a.bk.open = "look"
			d.st.View.Look = l(now)
		}
	}
	m := map[string]scene{
		"off":           func(a *App, d *fakeBackup, _ time.Time) { d.put(protocol.Backing{At: "off", Offers: bkOffers(a)}, nil) },
		"off_no_places": at(protocol.Backing{At: "off"}),
		"off_no_picker": func(a *App, d *fakeBackup, _ time.Time) {
			a.PickFolder = nil
			d.put(protocol.Backing{At: "off"}, nil)
			a.bk.open = "folder"
		},
		"form_bucket": func(a *App, d *fakeBackup, _ time.Time) {
			d.put(protocol.Backing{At: "off", Offers: bkOffers(a)}, nil)
			a.bk.open = "bucket"
		},
		"off_stopped": func(a *App, d *fakeBackup, now time.Time) {
			d.put(protocol.Backing{At: "off", Offers: bkOffers(a), Left: &protocol.BackupLeft{Place: *bkPlace(""), Last: bkAt(now, 3, 12, 9)}}, nil)
		},
		"checking":                   at(protocol.Backing{At: "checking", Place: bkPlace("")}),
		"checking_asks":              at(protocol.Backing{At: "checking", Place: bkPlace(""), Asks: true}),
		"checking_change":            at(protocol.Backing{At: "checking", Place: bkPlace("bucket"), Was: bkPlace("")}),
		"passphrase":                 at(protocol.Backing{At: "passphrase", Place: bkPlace(""), Passphrase: testPass}),
		"passphrase_here":            at(protocol.Backing{At: "passphrase", Place: bkPlace("folder"), Passphrase: testPass}),
		"passphrase_anew":            at(protocol.Backing{At: "passphrase", Place: bkPlace(""), Passphrase: "W8CE-6JYA-Q2VX-T5GK", Anew: true}),
		"passphrase_elsewhere":       at(protocol.Backing{At: "passphrase", Place: bkPlace("")}),
		"passphrase_fresh":           at(protocol.Backing{At: "passphrase", Place: bkPlace("bucket"), Passphrase: "W8CE-6JYA-Q2VX-T5GK", Fresh: true, Was: bkPlace("")}),
		"passphrase_fresh_same":      at(protocol.Backing{At: "passphrase", Place: bkFolder("ducter-backup-quiet-otter-lamp"), Passphrase: "W8CE-6JYA-Q2VX-T5GK", Fresh: true, Was: bkFolder("ducter-backup-quick-pika-comet")}),
		"passphrase_fresh_off":       at(protocol.Backing{At: "passphrase", Place: bkPlace("bucket"), Passphrase: "W8CE-6JYA-Q2VX-T5GK", Fresh: true}),
		"passphrase_fresh_elsewhere": at(protocol.Backing{At: "passphrase", Place: bkPlace("bucket"), Fresh: true, Was: bkPlace("")}),
		"on_former":                  former(on(bkPlace(""), nil), false),
		"on_aside":                   aside(on(bkPlace(""), nil)),
		"on_former_aside":            aside(former(on(bkPlace(""), nil), false)),
		"on_former_same":             former(on(bkPlace(""), nil), true),
		"places_former":              former(func(a *App, d *fakeBackup, now time.Time) { on(bkPlace(""), nil)(a, d, now); a.bk.open = "places" }, false),
		"passphrase_anew_former":     former(at(protocol.Backing{At: "passphrase", Place: bkPlace(""), Passphrase: "W8CE-6JYA-Q2VX-T5GK", Anew: true}), false),
		"passphrase_after_shut":      former(at(protocol.Backing{At: "passphrase", Place: bkPlace(""), Passphrase: "W8CE-6JYA-Q2VX-T5GK"}), true),
		"passphrase_fresh_former":    former(at(protocol.Backing{At: "passphrase", Place: bkPlace("bucket"), Passphrase: "W8CE-6JYA-Q2VX-T5GK", Fresh: true, Was: bkPlace("")}), false),
		"passphrase_unseen": func(a *App, d *fakeBackup, _ time.Time) {
			d.put(protocol.Backing{At: "passphrase", Place: bkPlace("")}, &protocol.BackupBroke{Why: "failed", Place: bkPlace("")})
		},
		"places_change": func(a *App, d *fakeBackup, now time.Time) {
			on(bkPlace(""), nil)(a, d, now)
			a.bk.open = "places"
		},
		"first_starting": at(protocol.Backing{At: "first", Place: bkPlace("")}),
		"first":          at(protocol.Backing{At: "first", Place: bkPlace(""), Going: &protocol.BackupGoing{Done: size * 0.42, Size: size}}),
		"first_waiting": func(a *App, d *fakeBackup, now time.Time) {
			d.put(protocol.Backing{At: "first", Place: bkPlace("disk"), Trouble: &protocol.BackupTrouble{Why: "not_there", Since: bkAt(now, 2, 0, 0)}}, nil)
		},
		"on":                 on(bkPlace(""), nil),
		"on_bucket":          on(bkPlace("bucket"), nil),
		"on_here":            on(bkPlace("folder"), nil),
		"on_now":             on(bkPlace(""), func(b *protocol.Backing, _ time.Time) { b.Going = &protocol.BackupGoing{Done: size * 0.8, Size: size} }),
		"flaws_skipped":      on(bkPlace(""), flaws("skipped")),
		"flaws_lost":         on(bkPlace(""), flaws("lost")),
		"flaws_gone":         on(bkPlace(""), flaws("gone")),
		"flaws_note":         on(bkPlace("disk"), flaws("note")),
		"flaws_kept":         on(bkPlace("disk"), flaws("kept")),
		"flaws_kept_bucket":  on(bkPlace("bucket"), flaws("kept")),
		"flaws_kept_drive":   on(bkPlace(""), flaws("kept")),
		"flaws_all":          on(bkPlace(""), flaws("gone", "lost", "kept", "again", "skipped")),
		"flaws_again":        on(bkPlace(""), flaws("again")),
		"flaws_again_bucket": on(bkPlace("bucket"), flaws("again")),
		"flaws_unread":       on(bkPlace(""), flaws("unread")),
		"flaws_left":         left("left", on(bkPlace(""), nil)),
		"flaws_older":        left("older", on(bkPlace("disk"), nil)),
		"flaws_ended":        left("ended", on(bkPlace(""), nil)),
		"flaws_late":         left("late", on(bkPlace(""), nil)),
		"flaws_ready":        left("ready", on(bkPlace(""), nil)),
		"flaws_here":         on(bkPlace(""), flaws("here")),
		"again_asking": func(a *App, d *fakeBackup, now time.Time) {
			left("left", on(bkPlace(""), nil))(a, d, now)
			d.st.View.Again = &protocol.BackupTried{At: "asking"}
		},
		"again_none": func(a *App, d *fakeBackup, now time.Time) {
			left("left", on(bkPlace(""), nil))(a, d, now)
			d.st.View.Again = &protocol.BackupTried{At: "asked"}
		},
		"passphrase_bucket": at(protocol.Backing{At: "passphrase", Place: bkPlace("bucket"), Passphrase: testPass}),
		"flaws_met":         on(bkPlace("bucket"), flaws("met")),
		"flaws_grows":       on(bkPlace("bucket"), flaws("grows")),
		"on_now_still": func(a *App, d *fakeBackup, now time.Time) {
			on(bkPlace("bucket"), func(b *protocol.Backing, _ time.Time) { b.Going = &protocol.BackupGoing{Done: size * 0.8, Size: size} })(a, d, now)
			a.bk.stood = stillness{"bk.going", int64(size * 0.8), now.Add(-time.Minute)}
		},
		"form_no_access": func(a *App, d *fakeBackup, _ time.Time) {
			d.put(protocol.Backing{At: "off", Offers: bkOffers(a)}, &protocol.BackupBroke{Why: "no_access", Place: bkPlace("bucket")})
			a.bk.open = "bucket"
			a.bk.form = placeForm{address: "example.r2.cloudflarestorage.com", bucket: "ducter-backup", id: "made-up-id", held: "x"}
		},
		"form_read_only": func(a *App, d *fakeBackup, _ time.Time) {
			d.put(protocol.Backing{At: "off", Offers: bkOffers(a)}, &protocol.BackupBroke{Why: "read_only", Place: bkPlace("bucket")})
			a.bk.open = "bucket"
			a.bk.form = placeForm{address: "example.r2.cloudflarestorage.com", bucket: "ducter-backup", id: "made-up-id", held: "x"}
		},
		"flaws_opens": on(bkPlace("bucket"), flaws("opens")),
		"on_unsure": func(a *App, d *fakeBackup, now time.Time) {
			p := *bkPlace("folder")
			p.Here, p.Unsure = false, true
			on(&p, nil)(a, d, now)
		},
		"flaws_stuck":     left("stuck", on(bkPlace(""), nil)),
		"flaws_old":       left("old", on(bkPlace(""), nil)),
		"first_left":      left("old", at(protocol.Backing{At: "first", Place: bkPlace("")})),
		"passphrase_left": left("in", at(protocol.Backing{At: "passphrase", Place: bkPlace("bucket"), Passphrase: testPass})),
		"off_left": left("in", func(a *App, d *fakeBackup, now time.Time) {
			d.put(protocol.Backing{At: "off", Offers: bkOffers(a), Left: &protocol.BackupLeft{Place: *bkPlace(""), Last: bkAt(now, 3, 12, 9)}}, nil)
		}),
		"shut_left": left("old", func(a *App, d *fakeBackup, _ time.Time) {
			d.put(protocol.Backing{At: "shut", Offers: bkOffers(a)}, nil)
		}),
		"flaws_newer": on(bkPlace("disk"), flaws("newer")),
		"shut": func(a *App, d *fakeBackup, _ time.Time) {
			d.put(protocol.Backing{At: "shut", Offers: bkOffers(a)}, nil)
		},
		"look_listing": look(func(time.Time) *protocol.BackupLook { return &protocol.BackupLook{At: "listing"} }),
		"look_days": look(func(now time.Time) *protocol.BackupLook {
			return &protocol.BackupLook{At: "days", Backups: bkDays(now)}
		}),
		"look_none": look(func(time.Time) *protocol.BackupLook { return &protocol.BackupLook{At: "days"} }),
		"look_opening": look(func(now time.Time) *protocol.BackupLook {
			return &protocol.BackupLook{At: "opening", Of: bkAt(now, 3, 12, 2), Done: size * 0.42, Size: size}
		}),
		"look_opened": look(func(now time.Time) *protocol.BackupLook {
			return &protocol.BackupLook{At: "opened", Of: bkAt(now, 3, 12, 2), Folder: "/Users/ada/Ducter backup 2026-12-26 03.12", Missing: 1204,
				Older:   &protocol.Some{N: 1, Some: []string{"media/2026-12/thesis.md"}},
				Shut:    &protocol.Some{N: 41, Some: []string{"channels.json", "devices.db", "home-key.pem", "keys.env", "partners.json"}},
				Without: &protocol.Some{N: 2, Some: []string{"media/2026-10/beach.jpg", "media/2026-10/dinner.mov"}}}
		}),
		"look_failed": func(a *App, d *fakeBackup, now time.Time) {
			on(bkPlace("disk"), nil)(a, d, now)
			a.bk.open = "look"
			d.st.View.Broke = &protocol.BackupBroke{Why: "not_there", Place: bkPlace("disk")}
		},
		"broke_anew": func(a *App, d *fakeBackup, now time.Time) {
			on(bkPlace("bucket"), nil)(a, d, now)
			a.bk.anew = true
			d.st.View.Broke = &protocol.BackupBroke{Why: "unreachable", Place: bkPlace("bucket")}
		},
		"broke_change": func(a *App, d *fakeBackup, now time.Time) {
			on(bkPlace(""), nil)(a, d, now)
			d.st.View.Broke = &protocol.BackupBroke{Why: "key_refused", Place: bkPlace("bucket")}
		},
	}
	for name, up := range map[string]protocol.BackupUp{"up": {At: "up"}, "unseen": {At: "unseen"}, "going_up": {At: "here", Files: 14}} {
		m["on_"+name] = on(bkPlace("drive"), func(b *protocol.Backing, now time.Time) {
			if up.At == "here" {
				up.Of, b.Last.At = bkAt(now, 3, 12, 0), bkAt(now, 3, 12, 1)
			}
			b.Up = &up
		})
	}
	m["on_not_up"] = on(bkPlace("drive"), func(b *protocol.Backing, now time.Time) {
		b.Last.At, b.Up = bkAt(now, 3, 12, 2), &protocol.BackupUp{At: "here", Of: bkAt(now, 3, 12, 0), Files: 214}
		b.Trouble = &protocol.BackupTrouble{Why: "not_up", Since: bkAt(now, 3, 12, 1)}
	})
	for _, w := range bkWhys {
		for _, long := range []bool{false, true} {
			name, days := "failing_"+w, 1
			if long {
				name, days = "failing_long_"+w, 8
			}
			m[name] = on(bkAbout(w), func(b *protocol.Backing, now time.Time) {
				b.Last.At = bkAt(now, 3, 12, days+1)
				b.Trouble = &protocol.BackupTrouble{Why: w, Since: bkAt(now, 3, 10, days), Long: long}
			})
		}
		m["broke_"+w] = func(a *App, d *fakeBackup, now time.Time) {
			x := &protocol.BackupBroke{Why: w, Place: bkAbout(w)}
			if w == "another" {
				x.Last = bkAt(now, 4, 2, 1)
			}
			d.put(protocol.Backing{At: "off", Offers: bkOffers(a)}, x)
		}
	}
	return m
}()

func sceneNames[V any](m map[string]V) []string {
	out := []string{}
	for k := range m {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

// backupApp is the app on the backup page, on this Mac's own Ducter.
func backupApp(t *testing.T, lang i18n.Lang) (*harness, *fakeBackup, *time.Time) {
	h, _, now := moveApp(t, lang)
	d := &fakeBackup{}
	h.app.Backup = d
	h.app.PickFolder = func(string, string) (string, error) { return "", nil }
	d.put(protocol.Backing{At: "off", Offers: bkOffers(h.app)}, nil)
	h.app.OpenSettings()
	h.app.openTab(TabRun)
	h.app.openMove("backup")
	return h, d, now
}

func scene(h *harness, d *fakeBackup, now *time.Time, name string) {
	h.tt.Frame()
	backupScenes[name](h.app, d, *now)
	for range 4 {
		h.tt.Advance(400 * time.Millisecond)
		h.tt.Frame()
	}
}

// Each state's own words, in both languages, are the web's sentences with their names set in.
func TestBackupWords(t *testing.T) {
	for _, x := range []struct {
		lang  i18n.Lang
		scene string
		says  []string
	}{
		{i18n.ZH, "on", []string{"备份", "昨晚 3:12", "现在备份", "已经在 Google Drive 的会留着。"}},
		{i18n.EN, "on", []string{"Last night, 3:12", "Back up now", "What's in Google Drive stays there."}},
		{i18n.ZH, "on_up", []string{"昨晚 3:12", "已经传到 Google Drive 了。"}},
		{i18n.EN, "on_unseen", []string{"Whether it has gone up to Google Drive, I can't see from here, so I always keep an early one too."}},
		{i18n.ZH, "on_going_up", []string{"昨天 3:12", "昨晚 3:12 那份还在传，剩 14 个文件"}},
		{i18n.EN, "on_not_up", []string{"Not all of the backup has gone up to Google Drive", "Open Google Drive and see whether it's signed in or paused. If it's full, it needs more room.", "I won't clear older ones until newer ones are up, so this takes more and more room.", "Files still to go up: 214", "Try again"}},
		{i18n.ZH, "broke_another", []string{"另一台电脑上的 Ducter 在接着做这里的备份", "那边最近一份是昨天 4:02 的。", "另外放一份"}},
		{i18n.ZH, "checking_asks", []string{"去这台 Mac 上看一眼：它可能在问"}},
		{i18n.ZH, "passphrase_here", []string{"别只留在这台 Mac 上。", "这个文件夹就在这台 Mac 上。", testPass}},
		{i18n.EN, "passphrase", []string{"not only on this Mac.", testPass, "I've written it down"}},
		{i18n.ZH, "failing_not_allowed", []string{"系统没让我打开 Google Drive", "在这台 Mac 上打开「系统设置 › 隐私与安全性 › 文件与文件夹」，允许 Ducter。", "从昨天 3:10 起没有成过"}},
		{i18n.EN, "failing_long_not_there", []string{"Can't find Backup Disk", "Plug it in, and I carry on.", "Try again"}},
		{i18n.ZH, "failing_key_gone", []string{"备份的钥匙不在这台电脑上了", "里的都还在，用你抄下的口令能打开。这里可以重新开始，用新的口令。", "重新开始"}},
		{i18n.EN, "failing_key_shut", []string{"Can't read the backups' key on this computer", "Nothing was changed.", "Try again"}},
		{i18n.EN, "flaws_older", []string{"7 files aren't as they last were", "There was nothing better in the backup I came back from.", "Some of it is in Dropbox, where backups went before. Choose that place again and I can look there."}},
		{i18n.EN, "off_left", []string{"5 files are still missing here", "Some of it is in Google Drive, where backups went before."}},
		{i18n.ZH, "shut_left", []string{"这里还少 5 个文件", "有些在 Dropbox 以前的备份里，要用当时的口令才能打开。"}},
		{i18n.EN, "first_left", []string{"5 files are still missing here", "Type ducter backup in a terminal"}},
		{i18n.ZH, "passphrase_left", []string{"这里还少 5 个文件", testPass}},
		{i18n.EN, "flaws_stuck", []string{"couldn't put it in here", "Try again"}},
		{i18n.ZH, "flaws_ended", []string{"后来又回来了 3 个文件"}},
		{i18n.EN, "flaws_ready", []string{"Found 4 of them. They go back in when I start again", "tasks at work pause for it", "Start again now"}},
		{i18n.ZH, "flaws_here", []string{"你让我忘掉的 AI 记录内容，这里又有了 3 条", "备份里没有。", "再忘一次"}},
		{i18n.ZH, "failing_clock_here", []string{"的时间不对", "时间没错的话，点「现在备份」。", "现在备份"}},
		{i18n.ZH, "broke_too_many_keys", []string{"里的钥匙文件太多了", "这个口令一个都没打开"}},
		{i18n.EN, "passphrase_bucket", []string{"you'll need this bucket's address and key as well"}},
		{i18n.EN, "flaws_opens", []string{"The old passphrase's key file is still there, so it still opens the backups"}},
		{i18n.ZH, "on_unsure", []string{"我看不出这个文件夹和 Ducter 自己的数据是不是在同一块硬盘上。"}},
		{i18n.EN, "broke_full", []string{"Google Drive is full", "Make room, or choose another place."}},
		{i18n.EN, "first", []string{"First backup", "563 MB of 1.3 GB"}},
		{i18n.EN, "off", []string{"External disk", "812 GB free", "Any folder on this Mac.", "ada@example.com", "What isn't"}},
	} {
		h, d, now := backupApp(t, x.lang)
		scene(h, d, now, x.scene)
		h.says(x.says...)
	}
}

func TestBackupRow(t *testing.T) {
	for name, want := range map[string]string{
		"off": "Off. Turn it on, and I keep a copy every night in a place you choose.", "checking": "Checking that Google Drive works",
		"checking_change": "Backs up every night", "passphrase": "One step left: write down the passphrase", "first": "Sending the first one",
		"first_waiting": "The first one hasn't gone through yet", "on": "Last night, 3:12", "failing_full": "Dec 26, 3:12", "failing_long_full": "No backup for 9 days",
	} {
		h, d, now := backupApp(t, i18n.EN)
		h.app.mv.sub = ""
		backupScenes[name](h.app, d, *now)
		h.says("Backup", want)
		if _, bad := h.app.backupFacts(d.st.View); bad != strings.Contains(name, "long") {
			t.Errorf("%s: red %v", name, bad)
		}
	}
	// An older Ducter has no such door: no row, nothing to find.
	h, d, _ := backupApp(t, i18n.EN)
	d.st = backup.State{}
	h.tt.Frame()
	h.lacks("I keep a copy every night", "Where should backups go?")
	if h.app.mv.sub != "" || h.app.backupKnown() {
		t.Error("a page for a door that isn't there")
	}
}

// From nothing to on, and every way on from there.
// Looking into one of them: which one, on its way, where it is; a failure is said there, and leaving closes it.
func TestBackupLook(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "on")
	h.clickFound("Look into a backup")
	if v := d.last(); v.Do != "days" {
		t.Fatalf("said %+v", v)
	}
	h.says("Looking for the backups")
	scene(h, d, now, "look_days")
	h.says("Last night, 3:12", "2 files missing", "Nothing here changes.")
	h.clickFound("Last night, 3:12")
	if v := d.last(); v.Do != "open" || v.ID != "0" || v.Lang != "en" {
		t.Fatalf("said %+v", v)
	}
	scene(h, d, now, "look_opening")
	h.click("Don't open it")
	if v := d.last(); v.Do != "close" || h.app.bk.open != "" {
		t.Fatalf("said %+v", v)
	}
	scene(h, d, now, "look_opened")
	h.says("/Users/ada/Ducter backup 2026-12-26 03.12", "2 files aren't in it", "1,204 entries are missing", "you can delete it")
	h.click("Done")
	if v := d.last(); v.Do != "close" || h.app.bk.open != "" {
		t.Fatalf("said %+v", v)
	}
	scene(h, d, now, "look_failed")
	h.says("Can't find Backup Disk")
	h.click("Try again")
	if v := d.last(); v.Do != "days" {
		t.Fatalf("said %+v", v)
	}
	// Settings nobody can read are never "off".
	scene(h, d, now, "shut")
	h.says("Can't read where backups go", "backup.json in Ducter's folder is damaged", "Where should backups go?")
	if f, bad := h.app.backupFacts(d.st.View); !bad || f[0] != "Can't read where backups go" || h.app.backupValue() != "Can't be read" {
		t.Errorf("the row says %q", f)
	}
}

func TestBackupWalk(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	a := h.app
	h.app.mv.sub = ""
	h.tt.Frame()
	h.clickFound("Backup")
	h.says("Where should backups go?")
	h.clickFound("ada@example.com")
	if v := d.last(); v.Do != "use" || v.Place.Offer != "gd-1" || v.Fresh {
		t.Fatalf("said %+v", v)
	}
	h.clickFound("Dropbox") // one at a time
	if len(d.said) != 1 {
		t.Fatalf("said %+v", d.said)
	}
	scene(h, d, now, "checking")
	h.click("Not this place")
	if d.last().Do != "cancel" {
		t.Fatalf("said %+v", d.last())
	}
	scene(h, d, now, "passphrase")
	h.click("I've written it down")
	if d.last().Do != "written" {
		t.Fatalf("said %+v", d.last())
	}
	scene(h, d, now, "on")
	h.lacks(testPass)
	h.click("Back up now")
	if d.last().Do != "now" {
		t.Fatalf("said %+v", d.last())
	}
	scene(h, d, now, "on")
	n := len(d.said)
	h.clickFound("New passphrase")
	h.says("The new one will open every backup. After you've written it down, the old one works until I've seen the new one go up, and about a week more.", "If someone else knows the old one, this isn't enough")
	h.clickFound("Keep the old one")
	h.lacks("The new one will open every backup.")
	h.clickFound("Stop backing up")
	h.says("No more backups. What's in Google Drive stays there.")
	if len(d.said) != n {
		t.Fatalf("said %+v before the answer", d.last())
	}
	h.clickFound("Stop")
	if d.last().Do != "stop" {
		t.Fatalf("said %+v", d.last())
	}
	scene(h, d, now, "on")
	h.clickFound("Change place")
	h.says("Where should backups go?")
	h.clickFound("Your own cloud storage")
	h.says("Access Key ID")
	for _, want := range []string{"Where should backups go?", "Last one", "Move to another computer"} { // Esc: one step each
		h.tt.Key(0, ui.KeyEscape)
		h.tt.Frame()
		h.says(want)
	}
	if a.Route != RouteSettings || a.mv.sub != "" {
		t.Errorf("Esc left %v %q", a.Route, a.mv.sub)
	}
}

// This Ducter goes on there from another computer: this one starts its own, in the place the door named.
func TestBackupOwn(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "broke_another")
	h.click("Start its own")
	if v := d.last(); v.Do != "use" || !v.Fresh || v.Place != nil {
		t.Fatalf("said %+v", v)
	}
	// Found in the night: the same way on, from the page itself.
	h, d, now = backupApp(t, i18n.EN)
	scene(h, d, now, "failing_another")
	h.lacks("Try again")
	h.click("Start its own")
	if v := d.last(); v.Do != "use" || !v.Fresh || v.Place != nil {
		t.Fatalf("said %+v", v)
	}
}

// The secret leaves its field once heard, is kept for another try, and is let go of when refused or closed.
func TestBackupSecret(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	a := h.app
	scene(h, d, now, "form_bucket")
	a.bk.form = placeForm{address: "example.r2.cloudflarestorage.com/", bucket: "ducter-backup", id: "made-up-id", secret: "made-up-secret"}
	h.tt.Frame()
	if hasText(h.tt, "made-up-secret") {
		t.Error("the secret can be read off the screen")
	}
	h.click("Use this place")
	v := d.last()
	if v.Place == nil || v.Place.Bucket == nil || v.Place.Bucket.Address != "example.r2.cloudflarestorage.com" || v.Place.Bucket.Secret != "made-up-secret" {
		t.Fatal("the bucket was not said whole")
	}
	d.put(protocol.Backing{At: "off"}, &protocol.BackupBroke{Why: "no_bucket", Place: bkPlace("bucket")})
	h.says("There's no bucket called ducter-backup. Check the name, and that it wasn't deleted.", "The one you pasted is still here.")
	if a.bk.form.secret != "" || a.bk.form.held == "" {
		t.Error("the secret stayed in its field, or is asked for again")
	}
	h.click("Use this place")
	if d.last().Place.Bucket.Secret != "made-up-secret" {
		t.Error("the next try went without it")
	}
	d.put(protocol.Backing{At: "off"}, &protocol.BackupBroke{Why: "key_refused", Place: bkPlace("bucket")})
	h.says("ducter-backup doesn't take this key.")
	if a.bk.form.held != "" {
		t.Error("a refused key is kept")
	}
	a.bk.form.secret = "made-up-secret"
	a.openTab(TabLook)
	h.tt.Frame()
	if a.bk != (backupState{}) {
		t.Error("what was typed outlives the page")
	}
}

// Another folder: this Mac's own panel when Ducter runs on it, a typed path for any other computer.
func TestBackupFolder(t *testing.T) {
	asked := 0
	pick := func(p string, err error) func(string, string) (string, error) {
		return func(title, button string) (string, error) {
			asked++
			if title != "Which folder?" || button != "Use this place" {
				t.Errorf("the panel says %q, %q", title, button)
			}
			return p, err
		}
	}
	h, d, _ := backupApp(t, i18n.EN)
	a := h.app
	a.PickFolder = pick("", nil)
	h.tt.Frame()
	h.clickFound("Another folder")
	if asked != 1 || len(d.said) != 0 {
		t.Fatalf("a panel put away said %+v", d.said)
	}
	a.PickFolder = pick("/Users/ada/Documents/Backups", nil)
	h.clickFound("Another folder")
	if v := d.last(); v.Do != "use" || v.Place.Folder != "/Users/ada/Documents/Backups" {
		t.Fatalf("said %+v", v)
	}
	d.put(protocol.Backing{At: "off", Offers: bkOffers(a)}, &protocol.BackupBroke{Why: "not_there", Place: bkPlace("folder")})
	h.says("Can't find Backups", "Another folder")
	a.PickFolder = pick("", errors.New("no panel"))
	h.clickFound("Another folder")
	h.says("Its full path on this Mac.")

	// The home is another computer: its folders are never this Mac's.
	h, d, _ = backupApp(t, i18n.EN)
	a, asked = h.app, 0
	a.PickFolder = pick("/Users/ada", nil)
	a.Backend, a.Move.Home, a.URL = nil, a.Move.Here, "ws://192.168.1.31:7777/ws"
	a.S.Devices = []protocol.DeviceView{{ID: "local", Name: "studio-server", Home: true, Kind: "server", Platform: "linux-x64"}}
	h.tt.Frame()
	h.says("Any folder on studio-server.")
	h.clickFound("Another folder")
	h.says("Which folder?", "Its full path on studio-server.")
	a.bk.form.folder = "/mnt/backup"
	h.tt.Frame()
	h.click("Use this place")
	if asked != 0 || d.last().Place.Folder != "/mnt/backup" {
		t.Errorf("asked this Mac %d times, said %+v", asked, d.last())
	}
}

func TestBackupQuietAndMissed(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "on")
	d.st.QuietSince = now.Add(-2 * time.Second)
	h.lacks("I can't reach")
	d.st.QuietSince = now.Add(-7 * time.Second)
	h.says("I can't reach this Mac right now. I keep trying.", "Last night, 3:12")
	d.st.QuietSince, d.st.Missed = time.Time{}, "now"
	h.says("That didn't go through. Press it again.")
}

// Nothing is counted yet: no numbers, and the bar is there.
func TestBackupNotCountedYet(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "first")
	d.put(protocol.Backing{At: "first", Place: bkPlace(""), Going: &protocol.BackupGoing{}}, nil)
	h.says("First backup")
	h.lacks(" of ", "0 B")
}

// What isn't as it should be: a file that can't be read is a quiet line, a loss is not, and which ones is one
// press away.
func TestBackupFlaws(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "flaws_skipped")
	h.says("1 thing couldn't be backed up", "I can't read it on this Mac", "Last night, 3:12")
	h.lacks("Private/check-up.pdf", "Try again")
	h.clickFound("See which")
	h.says("Private/check-up.pdf")
	if f, bad := h.app.backupFacts(d.st.View); bad || f[1] != "Google Drive" {
		t.Errorf("the row says %q, %v", f, bad)
	}
	h, d, now = backupApp(t, i18n.ZH)
	scene(h, d, now, "flaws_all")
	h.says("有 2 份旧的备份回不来，或者回不全", "旧的备份里少了 3 个文件", "再有坏的，就换个地方放。", "让我忘掉的 AI 记录内容，还留在旧的备份里", "有 12 样没能备份")
	said := h.app.flawsSaid(d.st.View.Backup.Flaws, nil, bkPlace(""), nil)
	if len(said) != 5 || !said[0].loud || !said[1].loud || !said[2].loud || said[3].loud || said[4].loud || strings.Contains(said[0].how, "换个地方") {
		t.Errorf("said %+v", said)
	}
	if got := strings.Join(said[1].names, "|"); got != "media/2026-10/beach.jpg|media/2026-10/dinner.mov|存好的登录和卡" {
		t.Errorf("lost: %s", got)
	}
	if got := said[4].names; got[len(got)-1] != "还有 9 样" {
		t.Errorf("skipped: %q", got)
	}
	if f, bad := h.app.backupFacts(d.st.View); bad || f[1] != "有旧备份坏了" {
		t.Errorf("the row says %q, %v", f, bad)
	}
}

// What didn't read back right may only be on its way: a quiet line, and the row says nothing of it.
func TestBackupFlawAgain(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "flaws_again")
	h.says("6 things didn't read back right last time", "They may still be on their way to Google Drive. I look again every night.")
	h.lacks("If more goes bad")
	h.clickFound("See which")
	h.says("The backup from last night, 3:12", "media/2026-12/scan.png", "Saved sign-ins and cards", "and 2 more")
	if f, bad := h.app.backupFacts(d.st.View); bad || f[1] != "Google Drive" {
		t.Errorf("the row says %q, %v", f, bad)
	}
	// A bucket has what it was given at once: nothing is on its way there.
	scene(h, d, now, "flaws_again_bucket")
	h.says("Damaged or gone in ducter-backup, and I can't make it whole from here. I look again every night.")
	// What was in the conversation, by what the person knows of it.
	scene(h, d, now, "flaws_met")
	h.click("See which")
	h.says("kitchen shelf.jpg, in the conversation, ", "A picture, in the conversation, ", "A video, in a task, ", "A picture, from a day nobody knows")
	if hasText(h.tt, "media/") {
		t.Error("a path stands where a picture is meant")
	}
	scene(h, d, now, "flaws_grows")
	h.says("Old backups can't be cleared", "This key may not delete in ducter-backup, so it keeps growing there")
	scene(h, d, now, "on_now_still")
	h.says("I'm still trying")
	// A key that is known, and can't get in or can't write, is no key to make again.
	scene(h, d, now, "form_no_access")
	h.says("This key can't get into ducter-backup. Check the bucket's name, and that the key may read and write in it.")
	scene(h, d, now, "form_read_only")
	h.says("This key can read ducter-backup, but not write.")
	// Two lots in one bucket are told apart by their folder.
	scene(h, d, now, "passphrase_fresh_same")
	h.says("Until then, backups stay in “ducter-backup-quick-pika-comet” in ducter-backup.")
}

// What helps is one press away: Try again, the start that puts in what it found, and forgetting once more.
func TestBackupFlawActs(t *testing.T) {
	for _, x := range [][3]string{{"flaws_left", "Try again", "again"}, {"again_none", "Try again", "again"}, {"flaws_ready", "Start again now", "again"}, {"flaws_here", "Forget again", "forget"}} {
		h, d, now := backupApp(t, i18n.EN)
		scene(h, d, now, x[0])
		h.click(x[1])
		if d.last().Do != x[2] {
			t.Errorf("%s: %s said %q", x[0], x[1], d.last().Do)
		}
	}
	// On its way it can't be asked for twice; by a clock that is wrong, the person's word is Back up now.
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "again_asking")
	h.clickFound("Try again")
	if len(d.said) != 0 {
		t.Errorf("asked twice: %v", d.said)
	}
	scene(h, d, now, "again_none")
	h.says("they still can't be read")
	scene(h, d, now, "failing_clock_here")
	h.lacks("Not once since")
	if f, bad := h.app.backupFacts(d.st.View); !bad || f[0] != "Stopped: the computer's clock is wrong" {
		t.Errorf("the row says %q, %v", f, bad)
	}
}

// Reading back that isn't finished for days is a loss of knowledge, so it is said aloud.
func TestBackupFlawUnread(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "flaws_unread")
	h.says("I haven't been able to check what is in Google Drive for days", "New backups still go there.")
	h.lacks("If more goes bad")
	// What isn't here since it came back, and a newer backup that turned up: quietly, and which ones on demand.
	scene(h, d, now, "flaws_left")
	h.says("5 files are still missing here", "1,300 entries of your conversation and tasks couldn't come back", "If Google Drive can give them by now, Try again brings them back.")
	scene(h, d, now, "flaws_newer")
	h.says("A newer backup has turned up", "In Backup Disk there's one from", "It stays there: I won't clear it.")
	// What is left there from earlier backups, and where they went before: under one fold.
	scene(h, d, now, "on_former_aside")
	h.says("Older backups")
	h.lacks("is left from earlier backups")
	h.app.bk.former = true
	h.tt.Frame()
	h.says("In Google Drive, 1.4 GB is left from earlier backups.", "Backups went to Backup Disk before.")
	h.app.bk.former = false
	scene(h, d, now, "flaws_newer")
	if f, bad := h.app.backupFacts(d.st.View); bad || f[1] != "Backup Disk" {
		t.Errorf("the row says %q, %v", f, bad)
	}
}

// Before anything has started, the wrong day can be let go of.
func TestReceivedLetGo(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	moveScenes["received-gap"](h.app, d, now)
	h.tt.Frame()
	h.click("Not this one. Choose again")
	if d.verbs() != "choose" {
		t.Fatalf("said %q", d.verbs())
	}
}

// A new place with a passphrase of its own: by choice, off until then; nothing changes before it is written down.
func TestBackupFresh(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "off")
	h.lacks("With a new passphrase")
	scene(h, d, now, "on")
	h.clickFound("Change place")
	h.says("With a new passphrase", "Worth it if someone else knows the old one.")
	h.clickFound("Dropbox")
	if v := d.last(); v.Do != "use" || v.Fresh {
		t.Fatalf("said %+v", v)
	}
	d.st.Doing = ""
	scene(h, d, now, "places_change")
	h.app.bk.fresh = true
	h.clickFound("Your own cloud storage")
	h.says("It gets a new passphrase, shown once this place works.")
	h.app.bk.form = placeForm{address: "https://s3.example.com", bucket: "ducter-backup", id: "made-up-id", secret: "made-up-secret"}
	h.tt.Frame()
	h.click("Use this place")
	if v := d.last(); v.Do != "use" || !v.Fresh {
		t.Fatalf("said %+v", v)
	}
	scene(h, d, now, "passphrase_fresh")
	h.says("Write down the new passphrase", "ducter-backup works, and has a new passphrase of its own.", "Until then, backups stay in Google Drive.", "What's in Google Drive still opens only with the old passphrase, so keep it.")
	h.click("Not this place")
	if d.last().Do != "cancel" {
		t.Fatalf("said %+v", d.last())
	}
	scene(h, d, now, "passphrase_fresh_elsewhere")
	h.says("Did you write down the passphrase?", "Until then, backups stay in Google Drive.", "Not this place")
	h.clickFound("I've written it down")
	if d.last().Do != "written" {
		t.Fatalf("said %+v", d.last())
	}
	scene(h, d, now, "passphrase_unseen")
	h.says("You haven't been shown this one yet", "Make a new one.")
	h.lacks("The passphrase didn't change")
}

// What is forgotten on Partner's page leaves the backups too, where they work.
func TestBackupForgot(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	for name, want := range map[string]string{
		"on": "In about a week it is out of the backups too. The cloud drive itself keeps deleted files a while longer.", "on_bucket": "Tonight it leaves the backups too.",
		"off": "", "first": "", "failing_full": "",
	} {
		scene(h, d, now, name)
		if got := h.app.backupForgot(); got != want {
			t.Errorf("%s: %q", name, got)
		}
	}
}

// This computer's own disk is full: never said of the place.
func TestBackupNoSpace(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "failing_no_space")
	h.says("The disk on this Mac is full", "Make some room, and backups go on.")
	h.lacks("Google Drive is full")
	scene(h, d, now, "broke_no_space")
	h.says("The disk on this Mac is full", "Make some room, then try again.")
}

// A drive's folder is on this computer; its own app does the rest.
func TestBackupDrive(t *testing.T) {
	for lang, want := range map[i18n.Lang][2]string{
		i18n.EN: {"It goes into the Google Drive folder on this Mac.", "It's in the Google Drive folder on this Mac. Google Drive's own app sends it up from there."},
		i18n.ZH: {"会放进这台 Mac 上的 Google Drive 文件夹，由 Google Drive 自己传上去。", "已放进这台 Mac 上的 Google Drive 文件夹，由 Google Drive 自己传上去。"},
	} {
		h, d, now := backupApp(t, lang)
		scene(h, d, now, "first")
		h.says(want[0])
		scene(h, d, now, "on")
		h.says(want[1])
		scene(h, d, now, "on_bucket")
		h.lacks(want[1])
	}
}

// A new passphrase that didn't come to be is said here, not over a list of places.
func TestBackupNotAnew(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "broke_anew")
	h.says("The passphrase didn't change", "Last one")
	h.lacks("Where should backups go?")
}

// A region is asked for only when the store wants one and didn't say which.
func TestBackupRegion(t *testing.T) {
	h, d, now := backupApp(t, i18n.EN)
	scene(h, d, now, "form_bucket")
	h.lacks("Region")
	h.app.bk.form = placeForm{address: "https://s3.example.com", bucket: "ducter-backup", id: "made-up-id", secret: "made-up-secret"}
	h.tt.Frame()
	h.click("Use this place")
	d.put(protocol.Backing{At: "off"}, &protocol.BackupBroke{Why: "no_bucket", Place: bkPlace("bucket")})
	h.lacks("Region")
	h.click("Use this place")
	d.put(protocol.Backing{At: "off"}, &protocol.BackupBroke{Why: "region", Place: bkPlace("bucket")})
	h.says("Region", "The bucket ducter-backup is in another region. It doesn't say which.")
	h.app.bk.form.region = " eu-west-1 "
	h.tt.Frame()
	h.click("Use this place")
	if v := d.last(); v.Place.Bucket.Region != "eu-west-1" {
		t.Errorf("said %+v", v.Place)
	}
	// Another reason next: what was typed there stays in sight.
	d.put(protocol.Backing{At: "off"}, &protocol.BackupBroke{Why: "unreachable", Place: bkPlace("bucket")})
	h.says("Region", "Your provider's page shows it.")
	// In the night: the form is where it can be said.
	h, d, now = backupApp(t, i18n.EN)
	scene(h, d, now, "failing_region")
	h.lacks("Try again")
	h.click("Add region")
	h.says("Region", "Access Key ID")
}

// In a short window the list keeps the tab that is shown in sight, clear of its fades: however it was opened, and
// when the window gets shorter afterwards. It never pulls back what the person scrolled.
func TestSettingsRailShowsTheTab(t *testing.T) {
	h, _, _ := backupApp(t, i18n.EN)
	seen := func(at, tab string) {
		t.Helper()
		for range 6 {
			h.tt.Advance(300 * time.Millisecond)
			h.tt.Frame()
		}
		st, box := &h.app.railScroll, h.app.railBox
		i := 0
		for j, x := range h.app.visibleTabs() {
			if x == tab {
				i = j
			}
		}
		top, end := float32(i)*(railTabH+h.app.T.S2)-st.Y, float32(0)
		end = top + railTabH
		fade := railFadeH(box)
		if st.Y > 1 && top < fade-1 || st.Y < st.MaxY-1 && end > box-fade+1 || top < -1 || end > box+1 {
			t.Errorf("%s: %s stands at %v to %v of %v, scrolled %v of %v", at, tab, top, end, box, st.Y, st.MaxY)
		}
	}
	for _, tall := range []int{520, 600, 760, 1200} {
		for _, tab := range h.app.visibleTabs() {
			h.tt.SetSize(1000, tall)
			h.app.openTab(tab)
			seen(fmt.Sprint("opened at ", tall), tab)
		}
	}
	for _, tab := range h.app.visibleTabs() {
		h.tt.SetSize(1000, 1200)
		h.app.openTab(tab)
		seen("tall", tab)
		h.tt.SetSize(1000, 520)
		seen("made short", tab)
	}
	h.app.railScroll.Y = 0
	h.tt.Frame()
	h.tt.Frame()
	if h.app.railScroll.Y != 0 {
		t.Error("the list was pulled back from where it was scrolled")
	}
}

// Every state in both languages, at the narrowest window and at 1000 and 1400: no text is cut or runs out of
// its page, none shows its key, and the passphrase stands whole beside its Copy.
func TestBackupPagesFit(t *testing.T) {
	for _, lang := range []i18n.Lang{i18n.ZH, i18n.EN} {
		for _, name := range sceneNames(backupScenes) {
			h, d, now := backupApp(t, lang)
			scene(h, d, now, name)
			for _, w := range []int{760, 1000, 1400} {
				h.tt.SetSize(w, 760)
				h.tt.Frame()
				h.tt.Frame()
				at := fmt.Sprint(lang, " ", name, " ", w)
				right := min(float32(w)-h.app.T.S6, railW+(float32(w)-railW)/2+410)
				for _, s := range h.tt.Texts() {
					if strings.HasPrefix(s, "bk.") || strings.HasPrefix(s, "arr.") || strings.Contains(s, "%!") || strings.Contains(s, "%s") {
						t.Errorf("%s: %q", at, s)
					}
					if r, ok := h.tt.Find(s); ok && r.X >= railW && r.Y > ChromeH && r.X+r.W > right+1 {
						t.Errorf("%s: %q ends at %v, past %v", at, s, r.X+r.W, right)
					}
				}
				if p := d.st.View.Backup.Passphrase; p != "" {
					code, ok := h.tt.Find(p)
					copied, ok2 := h.tt.Find(h.app.L.T("dsi.copy"))
					if !ok || !ok2 || code.H > 50 || // one line, in the narrowest window too
						code.X+code.W > copied.X {
						t.Errorf("%s: the passphrase at %v, Copy at %v", at, code, copied)
					}
				}
			}
		}
	}
}

// The card with the place stands where it stood from the first look to every night after.
func TestBackupCardStandsStill(t *testing.T) {
	h, d, now := backupApp(t, i18n.ZH)
	var was ui.Rect
	for i, s := range []string{"checking", "first_starting", "first", "on", "on_now", "failing_full"} {
		scene(h, d, now, s)
		r, ok := h.tt.Find("Google Drive")
		if !ok {
			t.Fatalf("%s: no place in %q", s, h.tt.Texts())
		}
		if i == 0 {
			was = r
		} else if r != was {
			t.Errorf("%s: at %v, was %v", s, r, was)
		}
	}
}

// ---------- back from a backup ----------

func days(now time.Time, n int, damaged ...int) []protocol.BackupDay {
	var out []protocol.BackupDay
	for i := range n {
		out = append(out, protocol.BackupDay{ID: fmt.Sprint("b", i), At: bkAt(now, 3, 12, i), Entries: 48213, Bytes: 1.31 * (1 << 30)})
	}
	for _, i := range damaged {
		out[i].Damaged = true
	}
	return out
}

func init() {
	choose := func(a *App) move.Arriving {
		return move.Arriving{At: "choose", Places: bkOffers(a), Copies: []move.Copy{{Name: "studio-mini-1227.ducter", Bytes: 812 << 20}}}
	}
	from := func(a *App) string {
		if a.L.Han() {
			return "小雨的 MacBook Air"
		}
		return "Ada's MacBook Air"
	}
	picks := func(a *App) { a.PickFolder = func(string, string) (string, error) { return "", nil } }
	add := func(name string, f func(*App, *fakeDoor, time.Time)) {
		moveScenes[name] = func(a *App, d *fakeDoor, now *time.Time) { picks(a); f(a, d, *now) }
	}
	add("from", func(a *App, d *fakeDoor, _ time.Time) { a.mv.from.on = true; d.arrive(choose(a), nil) })
	add("from-starting", func(a *App, d *fakeDoor, _ time.Time) {
		d.st, a.mv.chose, a.mv.from.on, a.setup.phase = move.State{}, "backup", true, setupStarting
	})
	add("from-offer", func(a *App, d *fakeDoor, _ time.Time) {
		a.mv.from = fromState{on: true, picked: "gd-1"}
		d.arrive(choose(a), nil)
	})
	add("from-folder", func(a *App, d *fakeDoor, _ time.Time) {
		a.mv.from = fromState{on: true, picked: "folder", form: placeForm{folder: "/Volumes/Backup/Ducter Backup grand-panda-ribbon"}}
		d.arrive(choose(a), nil)
	})
	add("from-folder-typed", func(a *App, d *fakeDoor, _ time.Time) {
		a.PickFolder = nil
		a.mv.from = fromState{on: true, picked: "folder"}
		d.arrive(choose(a), nil)
	})
	add("from-bucket", func(a *App, d *fakeDoor, _ time.Time) {
		a.mv.from = fromState{on: true, picked: "bucket"}
		d.arrive(choose(a), nil)
	})
	add("from-wrong", func(a *App, d *fakeDoor, _ time.Time) {
		d.arrive(choose(a), &move.Broke{Why: "passphrase", Place: bkPlace("")})
	})
	add("from-nothing", func(a *App, d *fakeDoor, _ time.Time) {
		d.arrive(choose(a), &move.Broke{Why: "nothing", Place: bkPlace("")})
	})
	add("from-key", func(a *App, d *fakeDoor, _ time.Time) {
		d.arrive(choose(a), &move.Broke{Why: "key_refused", Place: bkPlace("bucket")})
	})
	add("from-access", func(a *App, d *fakeDoor, _ time.Time) {
		d.arrive(choose(a), &move.Broke{Why: "no_access", Place: bkPlace("bucket")})
	})
	add("looking", func(a *App, d *fakeDoor, _ time.Time) {
		d.arrive(move.Arriving{At: "looking", Place: bkPlace("")}, nil)
	})
	add("looking-asks", func(a *App, d *fakeDoor, _ time.Time) {
		d.arrive(move.Arriving{At: "looking", Place: bkPlace(""), Asks: true}, nil)
	})
	found := func(n int, all bool, why string, bad ...int) func(*App, *fakeDoor, time.Time) {
		return func(a *App, d *fakeDoor, now time.Time) {
			a.mv.from.all = all
			var b *move.Broke
			if why != "" {
				b, a.mv.from.tried = &move.Broke{Why: why}, "b0"
			}
			d.arrive(move.Arriving{At: "found", Place: bkPlace(""), From: from(a), Backups: days(now, n, bad...)}, b)
		}
	}
	// The same drive has another computer's too, and an older folder of this one's.
	more := func(a *App, d *fakeDoor, now time.Time) {
		r := d.st.View.Arriving
		r.Place.At = "/Users/ada/Google Drive/Ducter Backup"
		for i, from := range []string{"studio-server", r.From} {
			p, on := *r.Place, days(now, 12)[3*i+2:]
			p.At = fmt.Sprint(p.At, " ", i+2)
			for j := range on {
				on[j].ID = fmt.Sprint(on[j].ID, "#", i+1)
			}
			r.More = append(r.More, protocol.FoundBackups{Place: &p, From: from, Backups: on})
		}
	}
	add("found", found(9, false, ""))
	add("found-one", found(1, false, ""))
	add("found-all", found(9, true, ""))
	add("found-damaged", found(9, false, "damaged", 0))
	add("found-less", func(a *App, d *fakeDoor, now time.Time) {
		found(9, false, "")(a, d, now)
		d.st.View.Arriving.Backups[0].Without = 3
	})
	older := &protocol.Older{N: 2, Some: []protocol.OldFile{{Path: "media/2026-12/thesis.md", At: "2026-12-14T03:12:00Z"}, {Path: "apps/trip/trip.db", Torn: true}}}
	add("found-older", func(a *App, d *fakeDoor, now time.Time) {
		found(9, false, "")(a, d, now)
		d.st.View.Arriving.Backups[0].Older = 2
	})
	add("received-older", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "received", From: from(a), Copy: true, AsOf: bkAt(now, 3, 12, 0), Older: older}, nil)
	})
	add("back-older", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "arrived", From: from(a), Entries: 48213, Copy: true, AsOf: bkAt(now, 3, 12, 1), Older: older}, nil)
	})
	add("found-less-all", func(a *App, d *fakeDoor, now time.Time) {
		found(9, true, "")(a, d, now)
		d.st.View.Arriving.Backups[0].Without = 3
	})
	// The newest three are without some entries; the one before has them all.
	gap := func(n int, all bool) func(*App, *fakeDoor, time.Time) {
		return func(a *App, d *fakeDoor, now time.Time) {
			found(9, all, "")(a, d, now)
			for i := range 3 {
				d.st.View.Arriving.Backups[i].Missing = n
			}
		}
	}
	add("found-gap", gap(412, false))
	add("found-gap-one", gap(1, false))
	add("found-gap-all", gap(412, true))
	add("found-gap-whole", func(a *App, d *fakeDoor, now time.Time) {
		gap(412, false)(a, d, now)
		a.mv.from.day = "b3"
	})
	add("found-gap-every", func(a *App, d *fakeDoor, now time.Time) {
		found(2, false, "")(a, d, now)
		for i := range 2 {
			d.st.View.Arriving.Backups[i].Missing = 412
		}
	})
	oneDay := func(now time.Time) protocol.Missing {
		return protocol.Missing{Entries: 412, From: bkAt(now, 9, 10, 4), To: bkAt(now, 14, 32, 4)}
	}
	lost := func(name string, missing func(now time.Time) []protocol.Missing) {
		add("received-gap"+name, func(a *App, d *fakeDoor, now time.Time) {
			d.arrive(move.Arriving{At: "received", From: from(a), Copy: true, AsOf: bkAt(now, 3, 12, 0), Missing: missing(now)}, nil)
		})
	}
	lost("", func(now time.Time) []protocol.Missing { return []protocol.Missing{oneDay(now)} })
	lost("-one", func(now time.Time) []protocol.Missing {
		return []protocol.Missing{{Entries: 1, From: bkAt(now, 9, 10, 4), To: bkAt(now, 9, 12, 4)}}
	})
	lost("-several", func(now time.Time) []protocol.Missing {
		return []protocol.Missing{{Entries: 96, To: bkAt(now, 9, 10, 60)}, {Entries: 1204, From: bkAt(now, 21, 40, 9), To: bkAt(now, 8, 5, 7)}, oneDay(now)}
	})
	lost("-undated", func(now time.Time) []protocol.Missing { return []protocol.Missing{{Entries: 412}} })
	add("found-unread", func(a *App, d *fakeDoor, now time.Time) {
		found(9, false, "")(a, d, now)
		d.st.View.Arriving.Unread = bkAt(now, 9, 40, 0)
	})
	add("found-more", func(a *App, d *fakeDoor, now time.Time) {
		found(9, false, "")(a, d, now)
		more(a, d, now)
	})
	add("found-more-damaged", func(a *App, d *fakeDoor, now time.Time) {
		found(9, false, "damaged", 0)(a, d, now)
		more(a, d, now)
	})
	less := &protocol.Some{N: 3, Some: []string{"media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"}}
	add("stuck-less", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "received", From: from(a), AsOf: bkAt(now, 3, 12, 0), Without: less}, &move.Broke{Why: "wrong_code"})
	})
	add("arrived-late", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "arrived", From: from(a), Entries: 48213, Copy: true, AsOf: bkAt(now, 3, 12, 1), Damaged: true, Came: &protocol.Came{N: 1, Some: []protocol.CameFile{{Path: "From the backup/keys.env", At: bkAt(now, 3, 12, 1), What: "keys"}}}}, nil)
	})
	add("arrived-aside", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "arrived", From: from(a), Entries: 48213, Copy: true, AsOf: bkAt(now, 3, 12, 1), Whole: true, Aside: &move.Aside{At: "/home/ada/.ducter-before-2026-12-29-0912", What: []string{"talk", "saved", "settings"}}}, nil)
	})
	add("arrived-less", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "arrived", From: from(a), Entries: 48213, Without: less}, nil)
	})
	add("back-gap", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "arrived", From: from(a), Entries: 48213, Copy: true, AsOf: bkAt(now, 3, 12, 1), Missing: []protocol.Missing{oneDay(now)}, Redo: []move.Redo{{ID: "codex", Name: "Codex"}}}, nil)
	})
	add("back-whole", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "arrived", From: from(a), Entries: 48213, Copy: true, AsOf: bkAt(now, 3, 12, 1), Whole: true}, nil)
	})
	add("found-space", func(a *App, d *fakeDoor, now time.Time) {
		found(9, false, "no_space")(a, d, now)
		d.st.View.Broke.Need, d.st.View.Broke.Free = 2700<<20, 400<<20
	})
	add("received-less", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "received", From: from(a), Copy: true, AsOf: bkAt(now, 3, 12, 1), Without: &protocol.Some{N: 5, Some: []string{"media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"}}}, nil)
	})
	add("found-none", found(2, false, "damaged", 0, 1))
	add("restoring", func(a *App, d *fakeDoor, now time.Time) {
		d.arrive(move.Arriving{At: "receiving", Got: 563 << 20, Size: 1341 << 20, Copy: true, AsOf: bkAt(now, 3, 12, 0)}, nil)
	})
}

// A brand-new Mac, from the first page to the question only the person can answer.
func TestBackFromABackup(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	h.tt.SetSize(1280, 1400) // every place in sight
	a := h.app
	a.PickFolder = func(title, button string) (string, error) {
		if title != "Where is the backup?" || button != "Choose this folder" {
			t.Errorf("the panel says %q, %q", title, button)
		}
		return "/Volumes/Backup/Ducter Backup", nil
	}
	d.st, a.S.Welcomed, a.Status = move.State{}, false, client.Disconnected
	a.Move.NewHere = func() bool { return true }
	a.StartLocal()
	h.tt.Frame()
	h.click("The old computer is gone, I have a backup")
	h.says("Start from a backup", "Looking which places this Mac has…")
	h.click("Choose again") // before its Ducter is up
	h.says("Hi, I'm Ducter")
	h.click("The old computer is gone, I have a backup")
	d.arrive(move.Arriving{At: "choose", Places: bkOffers(a), Copies: []move.Copy{{Name: "studio-mini-1227.ducter", Bytes: 812 << 20}}}, nil)
	h.says("Where is the backup?", "home-nas", "Backup file")
	if len(d.said) != 0 {
		t.Fatalf("said %+v", d.said)
	}
	// Ducter's own folder has a file too: there and back.
	h.click("Backup file, In Ducter's own folder")
	h.says("Start from a backup file", "studio-mini-1227.ducter")
	h.click("Choose again")
	h.says("Where is the backup?")

	h.click("Another folder, Any folder on this Mac.")
	h.says("Ducter Backup", "/Volumes/Backup/Ducter Backup", "Passphrase")
	a.mv.from.pass = " " + testPass
	h.tt.Frame()
	h.click("Open the backup")
	if v := d.said[len(d.said)-1]; v.Do != "look" || v.Place.Folder != "/Volumes/Backup/Ducter Backup" || v.Passphrase != testPass {
		t.Fatalf("said %+v", v)
	}
	at := protocol.BackupPlace{Kind: "folder", Name: "Ducter Backup", At: "/Volumes/Backup/Ducter Backup grand-panda-ribbon"}
	d.arrive(move.Arriving{At: "looking", Place: &at}, nil)
	h.says("Looking for backups", "Looking in Ducter Backup, and trying the passphrase.", "This is usually quick.")
	d.arrive(move.Arriving{At: "choose", Places: bkOffers(a)}, &move.Broke{Why: "passphrase", Place: &at})
	h.says("That passphrase doesn't open the backups there.", "Ducter Backup")
	if a.mv.from.pass != " "+testPass { // D1256: put right in place, not typed again
		t.Errorf("the refused passphrase is %q in its field", a.mv.from.pass)
	}
	a.mv.from.pass = testPass
	h.tt.Frame()
	h.click("Open the backup")
	d.arrive(move.Arriving{At: "found", Place: &at, From: "Ada's MacBook Air", Backups: days(*now, 4)}, nil)
	h.tt.Frame()
	if a.mv.from.pass != "" {
		t.Error("the passphrase stayed after it opened them")
	}
	h.says("Found your backups", "They're from Ada's MacBook Air", "The latest one", "Today 3:12")
	h.click("Use this one")
	if v := d.said[len(d.said)-1]; v.Do != "bring" || v.ID != "b0" {
		t.Fatalf("said %+v", v)
	}
	// It was damaged: marked, never offered again, the next earlier one chosen.
	d.arrive(move.Arriving{At: "receiving", Copy: true, Got: 1, Size: 2}, nil)
	h.says("Bringing it all back")
	d.arrive(move.Arriving{At: "found", Place: &at, From: "Ada's MacBook Air", Backups: days(*now, 4)}, &move.Broke{Why: "damaged", Place: &at})
	h.says("Which one?", "Damaged, can't be used", "Nothing has been put in place.")
	h.clickFound("Today 3:12")
	h.click("Use this one")
	if v := d.said[len(d.said)-1]; v.ID != "b1" {
		t.Fatalf("said %+v", v)
	}
	h.tt.Frame()
	if a.mv.from.damaged["b1"] {
		t.Error("the one just asked for is called damaged")
	}
	d.arrive(move.Arriving{At: "received", From: "Ada's MacBook Air", Copy: true, AsOf: bkAt(*now, 3, 12, 1)}, nil)
	h.says("Will Ducter on Ada's MacBook Air ever run again?")
	h.click("Never again. Start here")
	d.arrive(move.Arriving{At: "starting"}, nil)
	h.tt.Frame()
	if f := a.mv.from; f.on || f.form != (placeForm{}) || f.pass != "" {
		t.Error("what was typed outlives the pages")
	}
}

// What a backup is without, a newer one that can't be read, and how much room it needs.
func TestFoundWithout(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	put := func(name string) {
		h.app.mv.from = fromState{}
		moveScenes[name](h.app, d, now)
		h.tt.Frame()
	}
	put("found-less")
	h.says("The latest one", "3 files missing", "What's missing can't come back from this one. Everything else can.", "An earlier one may still have it.")
	put("found-less-all")
	h.says("3 files missing")
	put("found-unread")
	h.says("There's a newer one, but it can't be read", "It's from about today 9:40", "If the drive is still downloading", "The latest that can be read")
	h.lacks("The latest one")
	put("found-space")
	h.says("It needs 2.6 GB and only 400 MB is free here.")
	put("received-less")
	h.says("Will Ducter on Ada's MacBook Air ever run again?", "5 files couldn't be brought back", "Everything else is here, and checked.")
	h.lacks("beach.jpg")
	h.clickFound("See which")
	h.says("media/2026-10/beach.jpg", "Saved sign-ins and cards", "and 2 more")
}

// Entries that went bad: said of a day before it is chosen, with the latest whole one a press away; and on the pages after.
func TestFoundGap(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	put := func(name string) {
		h.app.mv.from = fromState{}
		moveScenes[name](h.app, d, now)
		h.tt.Frame()
	}
	put("found-gap")
	h.says("The latest one", "412 entries missing", "What's missing can't come back from this one.", "has every entry, but nothing after it.")
	h.click("Switch to that one")
	h.says("The latest with every entry", "It has every entry, but nothing after that.")
	h.lacks("412 entries missing")
	h.click("Use this one")
	if v := d.said[len(d.said)-1]; v.Do != "bring" || v.ID != "b3" {
		t.Fatalf("said %+v", v)
	}
	put("found-gap")
	h.click("Switch to that one")
	h.click("Back to the latest one")
	h.says("The latest one", "412 entries missing")
	put("found-gap-one")
	h.says("1 entry missing")
	put("found-gap-every")
	h.says("412 entries missing")
	h.lacks("every entry")
	put("received-gap")
	h.says("412 entries of your conversation and tasks, from ", " to 14:32, couldn't come back", "Everything else is here.")
	h.lacks("See which")
	put("received-gap-one")
	h.says("1 entry of your conversation and tasks, between ", " and 9:12, couldn't come back")
	put("received-gap-undated")
	h.says("412 entries of your conversation and tasks couldn't come back")
	put("looking")
	put("received-gap-several")
	h.says("1,712 entries of your conversation and tasks couldn't come back")
	h.lacks("1,204 entries")
	h.clickFound("See which")
	h.says(": 96 entries", ": 1,204 entries", "14:32: 412 entries")
	// The last page says it still.
	was := *d.st.View.Arriving
	d.arrive(move.Arriving{At: "arrived", From: "Ada's MacBook Air", Entries: 48213, Copy: true, AsOf: was.AsOf, Missing: was.Missing}, nil)
	h.says("except for what's below.", "You can have me look for them again later: in Settings, under Backup.", "1,712 entries of your conversation and tasks couldn't come back")
}

// Several folders the passphrase opens: whose comes first, and any of them can be brought.
func TestFoundSeveral(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	h.tt.SetSize(1280, 1200)
	put := func(name string) { moveScenes[name](h.app, d, now); h.tt.Frame(); h.tt.Frame() }
	put("found-more")
	h.says("This passphrase opens 3 sets of backups here. Which one?", "studio-server", "Ducter Backup 3")
	h.clickFound("studio-server")
	h.click("Use this one")
	if v := d.said[len(d.said)-1]; v.Do != "bring" || v.ID != "b2#1" {
		t.Fatalf("said %+v", v)
	}
	// It was damaged: the next one of the same folder.
	d.arrive(*d.st.View.Arriving, &move.Broke{Why: "damaged"})
	h.says("Which one?", "Damaged, can't be used")
	h.click("Use this one")
	if v := d.said[len(d.said)-1]; v.ID != "b3#1" {
		t.Fatalf("said %+v", v)
	}
}

// What a move couldn't bring is said where the person still is: its own page passes by itself.
func TestMoveWithout(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	moveScenes["stuck-less"](h.app, d, now)
	h.says("3 files couldn't come along", "Still on the old computer.", "The two can't talk right now.")
	h.lacks("Everything is here and checked")
	h.tt.Frame()
	d.arrive(move.Arriving{At: "arrived", From: "Ada's MacBook Air", Entries: 48213, Without: d.st.View.Arriving.Without}, nil)
	h.lacks("All 48,213")
	h.says("48,213 entries are here.", "3 files couldn't come along")
}

// What nobody can name has no way to its names; what came later has one.
func TestArrivedLate(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	d.arrive(move.Arriving{At: "arrived", From: "Ada's MacBook Air", Entries: 48213, Copy: true, AsOf: bkAt(*now, 3, 12, 1), Damaged: true}, nil)
	h.says("I can't tell what is missing here")
	h.lacks("See which", "Everything is here")
	h.tt.Frame()
	d.arrive(move.Arriving{At: "arrived", From: "Ada's MacBook Air", Entries: 48213, Copy: true, AsOf: bkAt(*now, 3, 12, 1), Came: &protocol.Came{N: 1, Some: []protocol.CameFile{{Path: "From the backup/keys.env", What: "keys"}}}}, nil)
	h.says("1 more file came back later", "See which")
}

// Every one there is damaged: nothing to press but another place.
func TestFoundNoneUsable(t *testing.T) {
	h, d, now := moveApp(t, i18n.EN)
	moveScenes["found-none"](h.app, d, now)
	h.says("None of them can be used", "Look somewhere else")
	h.lacks("Use this one")
	h.click("Look somewhere else")
	if d.verbs() != "choose" {
		t.Errorf("said %q", d.verbs())
	}
	d.arrive(move.Arriving{At: "choose"}, nil)
	h.says("Where is the backup?", "A folder")
	h.tt.Key(0, ui.KeyEscape)
	h.says("Start fresh")
}

// ⌘K finds it by its name and by what people call it, where the home keeps backups.
func TestFindBackup(t *testing.T) {
	for _, x := range []struct {
		lang i18n.Lang
		q    string
	}{{i18n.EN, "backup"}, {i18n.ZH, "备份"}} {
		h, d, now := backupApp(t, x.lang)
		backupScenes["on"](h.app, d, *now)
		found := func() bool {
			for _, r := range h.app.setFind(x.q) {
				if r.e.id == "backup" {
					return true
				}
			}
			return false
		}
		if !found() {
			t.Errorf("%q finds nothing", x.q)
		}
		d.st = backup.State{}
		if found() {
			t.Errorf("%q finds a row that isn't there", x.q)
		}
	}
}

// Started fresh in this same window, then thought better of it: Settings leads back to the two choices, where
// a backup is one too.
func TestFreshThenABackup(t *testing.T) {
	h, d, _ := moveApp(t, i18n.EN)
	d.arrive(move.Arriving{At: "choose"}, nil)
	h.says("Hi, I'm Ducter")
	h.click("Start fresh")
	d.arrive(move.Arriving{At: "choose", Fresh: true}, nil)
	h.app.OpenSettings()
	h.app.openTab(TabRun)
	h.says("Where it runs")
	h.clickFound("Bring my Ducter here")
	if v := d.said[len(d.said)-1]; v.Do != "choose" {
		t.Fatalf("said %+v", v)
	}
	d.arrive(move.Arriving{At: "choose"}, nil)
	h.says("Hi, I'm Ducter", "The old computer is gone, I have a backup")
}
