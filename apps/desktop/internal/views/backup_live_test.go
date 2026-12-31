package views

import (
	"context"
	"os"
	"os/exec"
	"testing"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/backup"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/move"
)

// TestBackupLive walks the backup page and the way back against two REAL homes on scratch folders, never the
// person's own: what a made-up door can't show is that both sides mean the same thing by every field. Start
// each as apps/web/shot-first-hour.ts does (`ducter up --headless`, a scratch HOME, DUCTER_DATA_DIR,
// DUCTER_MEMORY=off, DUCTER_SCRIPTED_MODEL=1, DUCTER_BACKUP_DISKS=off), then:
//
//	DUCTER_BACKUP_OLD=http://127.0.0.1:7961 DUCTER_BACKUP_NEW=http://127.0.0.1:7962 DUCTER_BACKUP_TO=<an empty folder> \
//	  go test ./internal/views -run BackupLive -v
//
// DUCTER_BACKUP_BREAK: a command that spoils one file's piece in the place, run before the way back.
// DUCTER_BACKUP_FLAWED, _FLAWED_NEW, _FLAWED_AT and _FLAWED_PASS: a home whose place lost a file, a new Ducter, a folder
// whose newest backup can't be read and its passphrase, for TestBackupLiveFlaws.
func TestBackupLive(t *testing.T) {
	from, to, dir := os.Getenv("DUCTER_BACKUP_OLD"), os.Getenv("DUCTER_BACKUP_NEW"), os.Getenv("DUCTER_BACKUP_TO")
	if from == "" || to == "" || dir == "" {
		t.Skip("DUCTER_BACKUP_OLD, DUCTER_BACKUP_NEW and DUCTER_BACKUP_TO are not set")
	}
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	at := func(base string) func() (string, string) { return func() (string, string) { return base, "" } }
	until := liveUntil(t)
	shows := func(h *harness, s string) func() bool { return func() bool { return hasText(h.tt, s) } }

	h, _, _ := moveApp(t, i18n.EN)
	a := h.app
	h.tt.SetSize(1150, 1300)
	a.Now = time.Now
	b := backup.New(at(from), nil)
	a.Backup = b
	go b.Run(ctx)
	picked := dir + "/not-there"
	a.PickFolder = func(string, string) (string, error) { return picked, nil }
	a.OpenSettings()
	a.openTab(TabRun)
	until(h, "the row", shows(h, "Backup"))
	a.openMove("backup")
	h.tt.Frame()
	folder := func() {
		t.Helper()
		if h.clicks("Another folder, Any folder on this Mac.") != nil && h.clicks("A folder, An external disk, a NAS, or a folder that syncs to the cloud.") != nil {
			t.Fatalf("no folder to press: %q", h.tt.Texts())
		}
	}
	folder()
	until(h, "a folder that isn't there", func() bool { v := b.State(); return v.View.Broke != nil })
	h.says("Can't find not-there")
	picked = dir
	folder()
	until(h, "the passphrase", shows(h, "I've written it down"))
	pass := b.State().View.Backup.Passphrase
	h.says(pass)
	h.click("I've written it down")
	until(h, "the first one", shows(h, "Back up now"))
	h.lacks(pass)
	h.says("Just now")
	first := b.State().View.Backup.Last.At
	h.click("Back up now")
	until(h, "another", func() bool { l := b.State().View.Backup.Last; return l != nil && l.At != first && !b.State().Making })
	h.clickFound("What's in it, and where it is")
	h.says(b.State().View.Backup.Place.At)

	// Another passphrase: this one opens nothing any more.
	h.clickFound("New passphrase")
	h.says("The new one opens every backup. The old one is no longer in use.")
	h.click("Make a new one")
	until(h, "the new passphrase", shows(h, "I've written it down"))
	old := pass
	if pass = b.State().View.Backup.Passphrase; pass == old || pass == "" {
		t.Fatal("the passphrase is the old one")
	}
	h.click("I've written it down")
	until(h, "backups again", shows(h, "Back up now"))
	brokeOne := os.Getenv("DUCTER_BACKUP_BREAK") != ""
	if brokeOne {
		if out, err := exec.Command("/bin/sh", "-c", os.Getenv("DUCTER_BACKUP_BREAK")).CombinedOutput(); err != nil {
			t.Fatalf("%v: %s", err, out)
		}
	}

	h, _, _ = moveApp(t, i18n.EN)
	a = h.app
	h.tt.SetSize(1150, 1300)
	a.Now = time.Now
	d := move.New(at(to), nil)
	a.Move.Here, a.S.Welcomed = d, false
	a.PickFolder = func(string, string) (string, error) { return dir, nil }
	go d.Run(ctx)
	until(h, "a new Ducter's two choices", shows(h, "The old computer is gone, I have a backup"))
	h.click("The old computer is gone, I have a backup")
	h.tt.Frame()
	folder()
	look := func(p string) {
		h.tt.Frame()
		a.mv.from.pass = p
		h.tt.Frame()
		h.click("Open the backup")
	}
	look(old)
	until(h, "a wrong passphrase", shows(h, "That passphrase doesn't open the backups there. Check it for a slip."))
	look(pass)
	until(h, "what was found", shows(h, "Use this one"))
	h.says("The latest one") // the only one: a day keeps one
	h.click("Use this one")
	until(h, "the one question", func() bool { r := d.State().View.Arriving; return r != nil && r.At == "received" })
	h.says("ever run again?")
	if brokeOne {
		h.says("1 file couldn't be brought back", "Everything else is here, and checked.")
		h.clickFound("See which")
		h.says("media/")
	}
	h.click("Never again. Start here")
	until(h, "its new life", func() bool {
		v := d.State().View.Arriving
		return v == nil || v.At == "starting" || v.At == "arrived"
	})
}

func (h *harness) clicks(s string) error {
	h.tt.Frame()
	return h.tt.Click(s)
}

// liveUntil draws until something is so, against a real home.
func liveUntil(t *testing.T) func(*harness, string, func() bool) {
	return func(h *harness, what string, ok func() bool) {
		t.Helper()
		for end := time.Now().Add(60 * time.Second); ; time.Sleep(30 * time.Millisecond) {
			h.tt.Advance(30 * time.Millisecond)
			h.tt.Frame()
			if ok() {
				t.Log(what)
				return
			}
			if time.Now().After(end) {
				t.Fatalf("no %s: %q", what, h.tt.Texts())
			}
		}
	}
}

// TestBackupLiveFlaws: what the real engine says of a lost file and a newest backup that can't be read, on this Mac's pages.
func TestBackupLiveFlaws(t *testing.T) {
	from, to, dir, pass := os.Getenv("DUCTER_BACKUP_FLAWED"), os.Getenv("DUCTER_BACKUP_FLAWED_NEW"), os.Getenv("DUCTER_BACKUP_FLAWED_AT"), os.Getenv("DUCTER_BACKUP_FLAWED_PASS")
	if from == "" || to == "" || dir == "" || pass == "" {
		t.Skip("DUCTER_BACKUP_FLAWED, _FLAWED_NEW, _FLAWED_AT and _FLAWED_PASS are not set")
	}
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	at := func(base string) func() (string, string) { return func() (string, string) { return base, "" } }
	until := liveUntil(t)
	h, _, _ := moveApp(t, i18n.EN)
	a := h.app
	h.tt.SetSize(1150, 1300)
	a.Now = time.Now
	b := backup.New(at(from), nil)
	a.Backup = b
	go b.Run(ctx)
	a.OpenSettings()
	a.openTab(TabRun)
	until(h, "the row", func() bool { return hasText(h.tt, "Some older ones are damaged") })
	a.openMove("backup")
	h.says("Older backups are missing 1 file")
	h.clickFound("See which")
	h.says("media/")

	h, _, _ = moveApp(t, i18n.EN)
	a = h.app
	h.tt.SetSize(1150, 1300)
	a.Now = time.Now
	d := move.New(at(to), nil)
	a.Move.Here, a.S.Welcomed = d, false
	a.PickFolder = func(string, string) (string, error) { return dir, nil }
	go d.Run(ctx)
	until(h, "a new Ducter's two choices", func() bool { return hasText(h.tt, "The old computer is gone, I have a backup") })
	h.click("The old computer is gone, I have a backup")
	h.click("A folder, An external disk, a NAS, or a folder that syncs to the cloud.") // DUCTER_BACKUP_DISKS=off
	h.tt.Frame()
	a.mv.from.pass = pass
	h.tt.Frame()
	h.click("Open the backup")
	until(h, "what was found", func() bool { return hasText(h.tt, "Use this one") })
	h.says("There's a newer one, but it can't be read", "The latest that can be read")
	h.click("Use an earlier one")
	h.says("1 file missing")
}
