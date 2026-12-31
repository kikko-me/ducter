package main

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/wey-gu/ducter/apps/desktop/internal/backup"
	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/local"
	"github.com/wey-gu/ducter/apps/desktop/internal/move"
	"github.com/wey-gu/ducter/apps/desktop/internal/remote"
	"github.com/wey-gu/ducter/apps/desktop/internal/views"
)

// standInWait is how long launchd's own start is waited for before the app starts it.
const standInWait = 5 * time.Second

// moveLink ties the window to a move (D1211): the two doors it is seen through, going along with the
// Ducter that moved, and coming back to this Mac. What to show is the views' (internal/views/mv.go).
type moveLink struct {
	app     *views.App
	c       *client.Client
	win     views.Updater
	here    *move.Client // this Mac's own port; nil where the app runs none
	dataDir string
	// host is this Mac's own Ducter, made when there is none yet.
	host func() *local.Host
	// forget lets go of the files kept of the Ducter the window leaves; cli has the command line follow.
	forget func()
	cli    func(remote.Saved)

	home *move.Client
	kick chan struct{}
	once sync.Once
}

func (m *moveLink) said() { m.win.Update(m.app.MoveTick) }

func (m *moveLink) nudge() {
	m.home.Nudge()
	if m.here != nil {
		m.here.Nudge()
	}
}

// start asks both doors from now on.
func (m *moveLink) start(ctx context.Context) {
	m.kick = make(chan struct{}, 1)
	m.home = move.New(func() (string, string) {
		u, tok := m.c.Target()
		if m.here != nil && u == client.DefaultURL() {
			return "", "" // this Mac's own: here asks
		}
		return remote.BaseOf(u), tok
	}, func() {
		if l := m.home.State().View.Leaving; l != nil && l.At == "gone" && l.Taken {
			select {
			case m.kick <- struct{}{}: // the old address says it has gone: look at the others now
			default:
			}
		}
		m.said()
	})
	m.app.Move.Home = m.home
	if m.here != nil {
		m.app.Move.Follow = func() (string, bool) { return m.goAlong(ctx) }
		m.app.Move.Return = m.comeBack
		go m.here.Run(ctx)
	}
	go m.home.Run(ctx)
	// D1212: the window's home, here or elsewhere, by the same address and token.
	b := backup.New(func() (string, string) {
		u, tok := m.c.Target()
		return remote.BaseOf(u), tok
	}, func() { m.win.Update(m.app.BackupTick) })
	m.app.Backup = b
	go b.Run(ctx)
}

// follow keeps the window on the best way to its home (D293), from the first time it is on one elsewhere.
func (m *moveLink) follow(ctx context.Context) {
	m.once.Do(func() {
		p, err := remote.Path()
		if err != nil {
			return
		}
		go remote.Follow(ctx, p, m.c.URL, m.kick, func(u string) {
			log.Printf("ducter: reaching the home at %s now", remote.BaseOf(u))
			_, tok := m.c.Target()
			m.c.Retarget(u, tok)
		})
	})
}

// goAlong opens the moved Ducter with the place its old home left this app there.
func (m *moveLink) goAlong(ctx context.Context) (string, bool) {
	var s remote.Saved
	if !move.ReadPass(m.dataDir, &s) || s.URL == "" || s.Token == "" {
		return "", false
	}
	p, err := remote.Path()
	if err == nil {
		err = remote.Save(p, s)
	}
	if err != nil {
		log.Printf("ducter: could not keep the moved Ducter's address: %v", err)
		return "", false
	}
	log.Printf("ducter: it moved; following it to %s", remote.BaseOf(s.URL))
	m.c.Retarget(s.URL, s.Token)
	m.follow(ctx)
	m.cli(s)
	return s.URL, true
}

// comeBack points the window at this Mac's own Ducter again. Not on the main thread.
func (m *moveLink) comeBack() views.Backend {
	if p, err := remote.Path(); err == nil {
		if err := remote.Clear(p); err != nil {
			log.Printf("ducter: could not forget the connection: %v", err)
			return nil
		}
	}
	m.forget()
	if err := remote.ClearHome(m.dataDir); err != nil {
		log.Printf("ducter: could not point the command line back here: %v", err)
	}
	h := m.host()
	m.c.Retarget(client.DefaultURL(), "")
	return h
}

// keepPointing: this Mac's Ducter moved away, and the app opens on the new one. What stands in for it here
// points the way and does tasks for the new one. The LaunchAgent that ran Ducter runs it, so it goes on with
// the app closed and after a restart of the Mac, as Ducter did; where there is none (macOS keeps Ducter from
// the background, or the app is on its disk image) it is this app's child, started again here. Not on the
// main thread.
func (m *moveLink) keepPointing() {
	if !move.Gone(m.dataDir) {
		return
	}
	h := m.host()
	if !h.WaitStandIn(standInWait) {
		if err := h.Start(); err != nil {
			log.Printf("ducter: what points to the moved Ducter didn't start: %v", err)
		}
	}
	with := !h.Background()
	m.win.Update(func() { m.app.Move.WithApp = with })
}
