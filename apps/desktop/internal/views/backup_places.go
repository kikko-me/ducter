package views

// D1212: where a backup goes, or is looked for: the places a computer already has, by name, then a folder and
// the person's own bucket. One list and two short forms, for Settings and for a new Ducter's first page.

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

const r2Keys = "https://developers.cloudflare.com/r2/api/tokens/"

// placeMarks are one family in the line's ink on a 24 grid (the web's MARKS, backup-places.tsx).
var placeMarks = map[string]*ui.Path{
	"drive":  placeMark("M7 18.5a4.2 4.2 0 0 1-.6-8.36 5.6 5.6 0 0 1 10.9 1.1A3.7 3.7 0 0 1 16.8 18.5z"),
	"disk":   placeMark("M6.2 6.5h11.6a2 2 0 0 1 2 1.7l1 6.3v2.5a2 2 0 0 1-2 2H5.2a2 2 0 0 1-2-2v-2.5l1-6.3a2 2 0 0 1 2-1.7zM3.5 14.2h17M16.8 16.7h.5"),
	"share":  placeMark("M7 3.5h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM9.7 7.5v6M14.3 7.5v6M9.7 17.2h.1M14.3 17.2h.1"),
	"folder": placeMark("M3.5 8a2 2 0 0 1 2-2h3.6l2.2 2.3h7.2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"),
	"bucket": placeMark("M4.7 7c0-1.5 3.3-2.7 7.3-2.7s7.3 1.2 7.3 2.7-3.3 2.7-7.3 2.7S4.7 8.5 4.7 7zM4.7 7l1.5 10.4c.2 1.5 2.7 2.6 5.8 2.6s5.6-1.1 5.8-2.6L19.3 7"),
	"file":   placeMark("M7 3.5h6.5L18.5 8.5V18.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM13.3 3.7v5h5M8.7 13h6.5M8.7 16.5h4"),
}

func placeMark(d string) *ui.Path { return ui.MustParsePath(d) }

var placeBrands = map[string]string{"google_drive": "googledrive", "dropbox": "dropbox", "icloud": "icloud", "box": "box"}

// placeTile is a place's picture on the white clay tile: the product's own mark, or what kind of thing it is.
func (a *App) placeTile(c *ui.Context, kind, app string) func() {
	if b := placeBrands[app]; b != "" && theme.Brand(b) != nil {
		return a.brandTile(c, b, false)
	}
	m := placeMarks[kind]
	if m == nil {
		m = placeMarks["folder"]
	}
	ink := a.T.Ink
	return a.markTile(c, "place:"+kind, func(p *ui.Painter, r ui.Rect) {
		p.Transform(ui.Translation(r.X+(r.W-24)/2, r.Y+(r.H-24)/2), 0, 0, func() { p.StrokePath(m, 1.8, ink) })
	})
}

// placeKind is what stands under a place's name: whose account when there are two, else what kind it is.
func (a *App) placeKind(kind, account string) string {
	if account != "" {
		return account
	}
	return a.L.T("bk.kind." + kind)
}

// placeHead is a chosen place at the top of its card.
func (a *App) placeHead(c *ui.Context, kind, app, name, account string) {
	a.tileRowOneLine(c, "place", a.placeTile(c, kind, app), name, a.placeKind(kind, account), nil)
}

// backupPlaces is the list. It calls one of on's when a row is pressed; more adds rows at its end.
func (a *App) backupPlaces(c *ui.Context, offers []protocol.PlaceOffer, offer func(protocol.PlaceOffer), folder, bucket, more func()) {
	a.group(c, "bk-places", "", "", func() {
		for _, o := range offers {
			facts := []string{a.placeKind(o.Kind, o.Account)}
			if o.Account == "" && o.Free > 0 {
				facts = append(facts, a.bkT("bk.free", tidySize(o.Free)))
			}
			if a.onwardRow(c, "offer:"+o.ID, a.placeTile(c, o.Kind, o.App), o.Name, facts, false) {
				offer(o)
			}
		}
		title, line := a.L.T("bk.folder"), a.L.T("bk.folder.line")
		if len(offers) > 0 {
			home, _ := a.backupHome()
			title, line = a.L.T("bk.folder.more"), upperFirst(a.bkT("bk.folder.more.line", home))
		}
		if a.onwardRow(c, "folder", a.placeTile(c, "folder", ""), title, []string{line}, false) {
			folder()
		}
		if a.onwardRow(c, "bucket", a.placeTile(c, "bucket", ""), a.L.T("bk.bucket"), []string{a.L.T("bk.bucket.line")}, false) {
			bucket()
		}
		if more != nil {
			more()
		}
	})
}

// pickBackupFolder opens the system's folder panel; got has the folder, on the main thread. A panel that
// can't open leaves the path to be typed.
func (a *App) pickBackupFolder(title, button string, got func(string), typed func()) {
	pick := a.PickFolder
	var p string
	var err error
	a.async(func() { p, err = pick(title, button) }, func() {
		switch {
		case err != nil:
			typed()
		case strings.TrimSpace(p) != "":
			got(p)
		}
	})
}

// placeFields are the folder's one field, or the bucket's four; what was wrong with the last try stands under
// its own field.
func (a *App) placeFields(c *ui.Context, kind string, f *placeForm, why string, place *protocol.BackupPlace, reads bool, submit func()) {
	home, mac := a.backupHome()
	at, said := placeFieldOf(why, kind), ""
	if at != "" {
		when := "pick"
		if reads {
			when = "read"
		}
		w := a.backupWhyAt(why, place, when)
		said = a.bkT("bk.err", w.title, w.how)
	}
	wrong := func(field string) string {
		if field == at {
			return said
		}
		return ""
	}
	if kind == "folder" {
		eg := "/mnt/backup"
		if mac {
			eg = "/Volumes/Backup"
		}
		a.moveFieldNote(c, "bk-folder", a.L.T("bk.folder.field"), &f.folder, eg, wrong("folder"), upperFirst(a.bkT("bk.folder.note", home)), false, submit)
		return
	}
	a.moveFieldNote(c, "bk-address", a.L.T("bk.address"), &f.address, "https://…", wrong("address"), "", false, submit)
	a.moveFieldNote(c, "bk-bucket", a.L.T("bk.bucket.field"), &f.bucket, "ducter-backup", wrong("bucket"), "", false, submit)
	if f.wantsRegion(why) {
		a.moveFieldNote(c, "bk-region", a.L.T("bk.region"), &f.region, "us-east-1", wrong("region"), a.L.T("bk.region.note"), false, submit)
	}
	idWrong := ""
	if why == "no_access" { // of the two, nobody knows which is the wrong one
		idWrong = said
	}
	a.moveFieldNote(c, "bk-id", "Access Key ID", &f.id, "", mark(wrong("key")+idWrong), "", false, submit)
	note := a.bkT("bk.secret.note", home)
	if f.held != "" {
		note = a.L.T("bk.secret.held")
	}
	a.moveFieldNote(c, "bk-secret", "Secret Access Key", &f.secret, "", wrong("key"), note, true, submit)
}

// bucketHelp is the way to R2's own page about making a key.
func (a *App) bucketHelp(c *ui.Context) {
	if a.quietLink(c, "bk-r2", a.L.T("bk.bucket.link"), a.L.T("bk.bucket.link")) {
		c.OpenURL(r2Keys)
	}
}

// backupNotice is what is in the way, over the places.
func (a *App) backupNotice(c *ui.Context, key string, tone noticeTone, said whySaid, sub string, act func()) {
	t := a.T
	a.notice(c, key, tone, nil, func() {
		if said.title != "" {
			uiText(c, keepClauses(said.title)).FontSize(t.SM).FontWeight(700).LineHeight(a.leading(1.5)).TextColor(t.Ink)
		}
		uiText(c, keepClauses(said.how)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkSoft)
		if sub != "" {
			uiText(c, keepClauses(sub)).FontSize(t.SM).LineHeight(a.leading(1.5)).TextColor(t.InkMuted)
		}
	}, act).Padding(t.S3, t.S3, t.S3, t.S5)
}
