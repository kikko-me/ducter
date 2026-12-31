package views

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
)

// TestBackupShots draws the backup page and the way back from a backup (DUCTER_SHOTS_DIR; BACKUP_SHOT is a
// list of scene:lang:tone:width, a place's page "set/<scene>", its row "row/<scene>", an arrival's "arr/<scene>").
func TestBackupShots(t *testing.T) {
	list := os.Getenv("BACKUP_SHOT")
	if os.Getenv("DUCTER_SHOTS_DIR") == "" || list == "" {
		t.Skip("DUCTER_SHOTS_DIR or BACKUP_SHOT is not set")
	}
	dir := shotsDir(t)
	for _, x := range strings.Fields(list) {
		p := strings.Split(x, ":")
		where, name, _ := strings.Cut(p[0], "/")
		var h *harness
		var put func()
		if where == "arr" {
			hh, d, now := moveApp(t, i18n.Lang(p[1]))
			h, put = hh, func() {
				scene, less := strings.CutSuffix(name, "-names")
				scene, lost := strings.CutSuffix(scene, "-open")
				moveScenes[scene](hh.app, d, now)
				hh.app.mv.from.less, hh.app.mv.from.older, hh.app.mv.from.lost = less, less, lost
			}
		} else {
			hh, d, now := backupApp(t, i18n.Lang(p[1]))
			h, put = hh, func() {
				backupScenes[name](hh.app, d, *now)
				switch {
				case where == "row":
					hh.app.mv.sub = ""
				case strings.HasSuffix(where, "stop"):
					hh.app.bk.sure = "stop"
				case strings.HasSuffix(where, "new"):
					hh.app.bk.sure = "new"
				case strings.HasSuffix(where, "names"):
					n := &hh.app.bk.names
					n.gone, n.lost, n.again, n.skipped, n.left, n.missing, n.older, n.came, n.here = true, true, true, true, true, true, true, true, true
				case strings.HasSuffix(where, "fresh"):
					hh.app.bk.fresh = true
				case strings.HasSuffix(where, "former"):
					hh.app.bk.former = true
				case strings.HasSuffix(where, "what"):
					hh.app.bk.what = true
				}
			}
			h.tt.Frame()
		}
		w, tall := 1000, 760
		if p[0] == "set/flaws_all" || strings.HasPrefix(p[0], "setnames/") || strings.HasPrefix(p[0], "setformer/") {
			tall = 1240
		} else if name == "places_change" || strings.HasPrefix(name, "found-more") {
			tall = 1000
		}
		switch p[3] {
		case "1150":
			w = 1150
		case "1400":
			w, tall = 1400, max(tall, 860)
		case "760":
			w = 760
		}
		if where == "setshort" { // the list of settings in a short window
			tall = 520
		}
		h.tt.SetScale(2)
		h.tt.SetSize(w, tall)
		h.tt.SetDark(p[2] == "dark")
		h.tt.SetTitleBar(ui.TitleBar{Height: ChromeH, Left: 78})
		put()
		for range 4 {
			h.tt.Advance(400 * time.Millisecond)
			h.tt.Frame()
		}
		d596Write(t, dir, strings.Join([]string{where, name, p[1], p[2], p[3]}, "-"), h.tt.Image())
	}
}
