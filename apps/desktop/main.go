// Ducter's desktop client: MyGo native UI (no webview) over the main
// process's WebSocket: $DUCTER_URL (with $DUCTER_TOKEN), else the
// connection saved by "Connect to your Ducter" (internal/remote), else
// ws://127.0.0.1:${DUCTER_PORT:-7777}/ws.
//
//	go run ./cmd/mockserver   # a scripted backend, for development
//	go run .
package main

import (
	"context"
	"errors"
	"log"
	"os"
	"path/filepath"
	"runtime/debug"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/client"
	"github.com/wey-gu/ducter/apps/desktop/internal/computer"
	"github.com/wey-gu/ducter/apps/desktop/internal/hints"
	"github.com/wey-gu/ducter/apps/desktop/internal/i18n"
	"github.com/wey-gu/ducter/apps/desktop/internal/imessage"
	"github.com/wey-gu/ducter/apps/desktop/internal/lastscreen"
	"github.com/wey-gu/ducter/apps/desktop/internal/local"
	"github.com/wey-gu/ducter/apps/desktop/internal/macax"
	"github.com/wey-gu/ducter/apps/desktop/internal/move"
	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/remote"
	"github.com/wey-gu/ducter/apps/desktop/internal/sound"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
	"github.com/wey-gu/ducter/apps/desktop/internal/update"
	"github.com/wey-gu/ducter/apps/desktop/internal/views"
	"github.com/wey-gu/ducter/apps/desktop/internal/voice"
)

// version and commit are set by scripts/make-app.sh (-ldflags -X).
var version, commit string

func main() {
	// D1080: answering an update asked from elsewhere, without a window.
	if len(os.Args) > 1 && os.Args[1] == updateAsksArg {
		os.Exit(runUpdateAsks())
	}
	if onPC && !pcStart() {
		return // D1162: the one already open came to the front
	}
	// Ducter.app: the developer override first (a scratch data folder and
	// port), so everything below sees it.
	exe, _ := os.Executable()
	bundle, inApp := local.FindBundle(exe)
	bid := ""
	if inApp {
		if bid = local.BundleID(bundle.App); bid == "" {
			bid = local.DefaultBundleID
		}
		openAppLog(bid)
		if v, c := buildVersion(); v != "" {
			log.Printf("ducter: app %s (%s) starting", v, c)
		}
		// Per bundle id: a scratch build never reads the real app's file.
		if keys := local.LoadDevEnv(local.DevEnvPathFor(bid)); len(keys) > 0 {
			log.Printf("ducter: dev.env sets %v", keys)
		}
	}
	theme.LoadFonts()
	s := store.New()
	system := i18n.Detect(mygo.App.PreferredLanguages())
	local0 := hints.Open(hints.DataDir())
	// Settings › Language pins the window's language (DUCTER_LOCALE still
	// wins); D262: else the language it followed from the person's words
	// last time, so the first frame is already in it (it still follows).
	l0, chosen := local0.StartLang(string(system), i18n.Fixed())
	lang := i18n.Lang(l0)
	// D262: the partner's name as last shown, before the home says it.
	s.PersonaName = local0.PersonaName()
	// MyGo's own menu items (Hide, Quit, Edit, Window…) and the text engine
	// follow the window's language: without this they stayed English beside
	// Ducter's Chinese menus.
	mygo.App.SetLanguages("en", "zh-Hans")
	mygo.App.SetLocale(mygoLocale(lang))
	// D302: light or dark as Settings › Look and sound says (macOS's by
	// default), from the first frame; the menus and title bar follow it too.
	mygo.Theme.SetSource(mygo.ThemeSource(local0.Appearance()))
	app := views.New(s, theme.Pebble(), i18n.New(lang))
	app.ApplyAppearance = func(v string) { mygo.Theme.SetSource(mygo.ThemeSource(v)) }
	app.LocaleFixed = i18n.Fixed() || chosen
	app.Local = local0
	// #378: the unsent composers come back as they were left. They are the
	// person's own writing on this Mac: the app's own folder (a scratch
	// build's own), never Ducter's data folder; a bare `go run` keeps none.
	if inApp {
		app.DraftsDir = local.SupportDir(bid)
		app.FiguresDir = filepath.Join(local.SupportDir(bid), "figures")
	}
	if onPC { // D1162: the Windows app, a window onto a Ducter elsewhere
		app.ClientOnly = true
		app.DraftsDir = hints.DataDir()
		app.FiguresDir = filepath.Join(hints.DataDir(), "figures")
	}
	app.RestoreDrafts()
	// D1172: the first frame is the last screen, never an empty one; the home then brings what is newer.
	if app.DraftsDir != "" {
		app.URL, _ = target()
		app.LastScreen = lastscreen.Open(app.DraftsDir, homeKey)
		app.RestoreScreen()
	}
	app.SystemLang = system
	app.Version, app.Commit = buildVersion()
	app.OpenExternal = openURL
	// The title moment (D87): the first launch only, and never when macOS
	// opened the app at login (in the background, with nobody looking).
	app.PlayTitle = func() views.TitleSound {
		if p := sound.Title(); p != nil {
			return p
		}
		return nil
	}
	if !local0.TitleSeen() && os.Getenv("DUCTER_NO_TITLE") == "" {
		go sound.Preload() // decode it now, off the main thread
	}

	// A quit stops the run loop right after closing the windows; whatever
	// runs after that (stopping a child Ducter, a ready update's check)
	// would keep them on screen, blank and beach-balling. Gone at once
	// instead: registered first, so it runs before every other handler.
	mygo.App.OnWillQuit(func(*mygo.QuitEvent) { flushWindows() })
	// #378: what typing changed in the last moment is written before the app goes.
	mygo.App.OnWillQuit(func(*mygo.QuitEvent) {
		app.FlushDrafts()
		if app.LastScreen != nil {
			app.LastScreen.Flush()
		}
	})

	// The app runs the Ducter of this Mac itself, unless the window is
	// pointed somewhere else (DUCTER_URL, or a saved remote connection).
	var host *local.Host
	moveSaid := func() {} // D1211: set once there is a window
	// hereDoor is this Mac's own port in a move (D1211): asked whether the window is on it or went along.
	var hereDoor *move.Client
	if !onPC && inApp && os.Getenv("DUCTER_URL") == "" {
		hereDoor = move.New(func() (string, string) { return move.Local(local.Port()), "" }, func() { moveSaid() })
	}
	hostHere := func() *local.Host {
		login := local.FixPath() // Finder gives apps only the system folders
		local.ClearQuarantine(bundle.CLI)
		sup := &local.Supervisor{CLI: bundle.CLI, DataDir: hints.DataDir(), Port: local.Port(), Locale: string(lang)}
		// The keep-running decision: Ducter keeps working when the window closes or the app
		// quits, as a LaunchAgent. Not from the disk image or a
		// translocated copy, whose path goes away: then it is the app's
		// child and stops with it. Nor from an old copy (issue #324): it
		// never touches the LaunchAgent the installed app keeps.
		if !local.Settled(bundle.CLI) {
			if home := local.InstalledHome(bundle.App, update.AppDirs()); home != "" {
				log.Printf("ducter: this is an old copy of Ducter (%s); the installed one is %s: it changes nothing here", bundle.App, home)
			}
		} else {
			sup.Agent = &local.Agent{Label: local.AgentLabel(bid), BundleID: bid, CLI: bundle.CLI, DataDir: sup.DataDir, Dir: local.LaunchAgentsDir()}
			// Dragged in over an older Ducter.app: launchd still runs the old helper.
			// Restart it on this one before the window connects (it resumes from the Log).
			// Not right after an update: its swap already restarted it on this helper.
			v, c := buildVersion()
			justUpdated := update.JustInstalled(filepath.Join(local.SupportDir(bid), "updates"), v)
			// Issue #324: an old copy (the build an update kept) once pointed the
			// LaunchAgent at its own helper. The installed app points it back.
			was, _ := sup.Agent.Program()
			healed, err := sup.Agent.Heal(local.AgentEnv(sup.Port, sup.DataDir, sup.Locale))
			switch {
			case healed && err != nil:
				log.Printf("ducter: the background Ducter ran %s; pointing it at this app's helper: %v", was, err)
			case healed:
				log.Printf("ducter: the background Ducter ran %s; it runs this app's helper now", was)
			}
			if !healed && !justUpdated && sup.Agent.Stale(sup.Port, c) {
				log.Printf("ducter: the background Ducter runs another build; restarting it on %s", c)
				if err := sup.Agent.Restart(); err != nil {
					log.Printf("ducter: %v", err)
				} else {
					// The old one may still answer while it stops; wait for this build (≤ 8 s).
					for i := 0; i < 40; i++ {
						if b, ok := local.HealthBuild(sup.Port, 250*time.Millisecond); ok && b == c {
							break
						}
						time.Sleep(200 * time.Millisecond)
					}
				}
			}
		}
		return &local.Host{
			Supervisor: sup,
			LoginPath:  login,
			Scratch:    filepath.Join(os.TempDir(), "ducter-fix"),
			After:      i18n.New(lang).T("setup.after"),
			App:        local.BundleID(bundle.App),
			AppPath:    bundle.App,
			Trash:      mygo.Shell.TrashItem,
		}
	}
	if url, _ := target(); inApp && url == client.DefaultURL() && os.Getenv("DUCTER_URL") == "" {
		host = hostHere()
		app.Backend = host
	}
	// A child Ducter (no LaunchAgent) stops with the app; a background
	// one keeps working after Cmd-Q, and one found running is left alone.
	mygo.App.OnWillQuit(func(*mygo.QuitEvent) {
		if host != nil {
			host.Stop(8 * time.Second)
		}
	})
	mygo.App.OnQuit(func() {
		if host != nil {
			host.Jobs.StopAll() // an installer or a sign-in still waiting
			host.Stop(8 * time.Second)
		}
	})
	if hereDoor != nil {
		h := app.Move
		h.Here = hereDoor
		h.Plan = func() (move.Plan, error) {
			if host == nil {
				return move.Plan{}, errors.New("no Ducter of this app's runs here")
			}
			return host.MovePlan()
		}
		h.Address = move.Local(local.Port())
		h.NewHere = func() bool { return move.NewHere(hints.DataDir()) }
		h.Away = func() bool { return move.Away(hints.DataDir()) }
		h.StandIn = func() bool { return local.StandIn(local.Port(), 800*time.Millisecond) }
		h.Copies = func() []move.Copy { return move.Copies(hints.DataDir()) }
		app.Move = h
	}
	// Issue #303: the window may now talk to a home elsewhere while a Ducter an earlier first run
	// left on this Mac still runs. Keep a way to stop it in Settings, without starting one.
	if host == nil && local.Settled(bundle.CLI) {
		ag := &local.Agent{Label: local.AgentLabel(bid), BundleID: bid, CLI: bundle.CLI, DataDir: hints.DataDir(), Dir: local.LaunchAgentsDir()}
		if ag.Installed() {
			app.LocalHome = hereAgent{ag}
		}
	}

	// Updates and Help (D72): the app updates itself whether its Ducter
	// is on this Mac or elsewhere.
	lc := &lifecycle{l: i18n.New(lang), host: host}
	if inApp {
		if in, err := update.ReadInfo(bundle.App); err == nil {
			lc.version = in.Version
		}
		lc.upd = newUpdater(bundle, bid, host, i18n.New(lang).T("update.owner.prompt"), lc.changed)
	}
	mygo.App.OnQuit(lc.quit) // after the handlers above: Ducter's child has stopped
	lc.moving = func() bool { return hereDoor != nil && hereDoor.State().View.Busy() }
	// Settings shows the same updates, and Remove Ducter quits after (D71, D72).
	if lc.upd != nil {
		app.Updates = lc.upd
		app.RestartToUpdate = lc.restartToUpdate
		updDir := filepath.Join(hints.DataDir(), "updates")
		app.AgentUpdating = func() []string { return update.AgentUpdating(updDir) }
	}
	if lc.version != "" {
		app.Version = lc.version
	}
	app.Quit = func() { mygo.App.Quit() }
	// D155: Let this Mac do tasks for the Ducter the window talks to, as a
	// LaunchAgent running the bundled helper (only from a settled app: the
	// disk image's path goes away).
	app.ThisComputer, app.ThisHost = remote.DeviceName(), computer.Host()
	if inApp && local.Settled(bundle.CLI) {
		mw := local.NewMacWorker(bid, bundle.CLI, hints.DataDir(), string(lang))
		app.MacWorker = appWorker{mw}
		// D167: a worker still on an older helper than this app's (it kept the
		// old one in memory across an update) is restarted once. A minute
		// in: a worker the update's swap just restarted has said its new
		// version by then.
		go func(v string) {
			time.Sleep(time.Minute)
			if did, err := mw.Refresh(v); did != "" || err != nil {
				log.Printf("ducter: this Mac's worker %s %v", did, err)
			}
		}(lc.version)
	}
	// D187: an update asked from the phone (or another Mac) reaches the
	// Ducter on this Mac, which asks this app through the data folder. Not an
	// old copy (#324): it answers nothing for the installed one.
	if lc.upd != nil && lc.upd.Where() != update.Copy {
		var worker *local.Agent
		if mw, ok := app.MacWorker.(appWorker); ok {
			worker = mw.w.Agent
		}
		lc.asks = &update.Asks{
			Dir: filepath.Join(hints.DataDir(), "updates"), U: lc.upd, Logf: log.Printf,
			Restart: lc.restartToUpdate,
			RestartHelper: func() error {
				if lc.moving() {
					return errors.New("a move is under way; the restart waits for it")
				}
				if worker != nil && worker.Installed() {
					return worker.Restart()
				}
				if host != nil && host.Agent != nil && host.Agent.Installed() {
					return host.Agent.Restart()
				}
				return errors.New("no Ducter of this app's runs on this Mac")
			},
		}
	}
	if host != nil {
		app.ReportProblem = func() { go lc.reportProblem() }
	}

	installApps(app) // D405: the apps' scheme, before any window
	if onPC {
		app.Dock = nil // D562 is the Mac's Dock
	}
	installPages() // #395: an HTML file's page, its own scheme
	mygo.App.WhenReady(func() {
		// Asked once the app has launched, when macOS knows how it was.
		if !local0.TitleSeen() && !mygo.App.WasOpenedAtLogin() && os.Getenv("DUCTER_NO_TITLE") == "" {
			app.ShowTitle()
		}
		width, height := fitScreen(1280, 860)
		minWidth, minHeight := 760, 580
		if onPC { // the window's own buttons take the header's right end
			minWidth, minHeight = min(860, width), min(580, height)
		}
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:     "Ducter",
			Width:     width,
			Height:    height,
			MinWidth:  minWidth,
			MinHeight: minHeight,
			// No title bar strip: the content runs to the top and each zoom
			// level's own bar (views.ChromeH) is the title region, with the
			// traffic lights centered on it. The title stays for Mission
			// Control, the Dock and assistive technology.
			TitleBarStyle:        mygo.TitleBarHidden,
			TrafficLightPosition: &mygo.Point{X: int(views.TrafficLights.X), Y: int(views.TrafficLights.Y)},
			TitleBarHeight:       views.ChromeH,
			// The paper until the first frame paints, light or dark (D302), in
			// the look last worn here (#302), else Pebble's.
			BackgroundColor: local0.WindowBackground("#FFF6EA", "#17120E"),
			// D573: where and how large the window was, at the next launch.
			StateKey: "main",
			Content:  ui.View(app.View),
		})
		app.Win = win
		app.Desktop = desktop{win}
		app.PageView = pageViewIn(win, openURL) // #395
		// D305: hold to talk and Read aloud with the Mac's own engines; Fn
		// is watched while a window of this app is in front.
		if !onPC {
			app.Voice, app.Speaker = voice.NewSystem(), voice.NewSpeaker()
		}
		app.PreferredLocales = mygo.App.PreferredLanguages()
		voice.WatchFn(func(down bool) { win.Update(func() { app.FnKey(down) }) })
		// D198, D201: 打开 / Open on an opened task: Finder, and the editors and terminals found here.
		app.OpenFolder = local.OpenFolder
		app.OpenCommand = local.OpenCommand // D1161
		if onPC {
			app.OpenFolder = func(_, path string) error { return mygo.Shell.OpenPath(path) }
		}
		go func() {
			conv := func(in []local.Editor) []views.Editor {
				var out []views.Editor
				for _, e := range in {
					out = append(out, views.Editor{Name: e.Name, App: e.App, Bundle: e.Bundle})
				}
				return out
			}
			eds, terms := conv(local.InstalledEditors()), conv(local.InstalledTerminals())
			win.Update(func() { app.Editors, app.Terminals = eds, terms })
		}()
		// D186: 加一个文件夹 asks macOS for a folder (a sheet on the window).
		app.PickFolder = func(title, button string) (string, error) {
			paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{Parent: win, Title: title, Message: title, ButtonLabel: button, Directory: true, CreateDirectories: true})
			if err != nil || len(paths) == 0 {
				return "", err
			}
			return paths[0], nil
		}

		// The keep-running decision: closing the window hides it (Ducter keeps working); the Dock
		// icon, or opening the app again, brings it back as it was. Only a
		// quit really closes it.
		quitting := false
		mygo.App.OnBeforeQuit(func(*mygo.QuitEvent) {
			quitting = true
			app.SendHeldAnswers() // D1276: an answer waiting out its Undo goes now
		})
		win.OnClose(func(e *mygo.CloseEvent) {
			if quitting {
				return
			}
			if onPC && !app.MenuBarOn() {
				mygo.App.Quit() // D1162: with no icon to come back from, closing is quitting
				return
			}
			e.PreventDefault()
			win.Hide()
			app.PausePlaying() // a video in the viewer doesn't talk on from a window put away
			if onPC {
				if title, body := app.CloseNote(); title != "" {
					go func() {
						if err := (desktop{win}).Notify(title, body); err != nil {
							log.Printf("ducter: the closing note: %v", err)
						}
					}()
				}
			}
		})
		// D407: an app window's 看草稿 opens the draft sheet here, in front.
		app.ShowMain = func() {
			win.Show()
			win.Focus()
		}
		// D497: a notification about another partner opens its conversation.
		mygo.App.OnNotificationClick(func(id string) {
			if !strings.HasPrefix(id, notePartner) {
				return
			}
			win.Update(func() { app.SwitchPartner(strings.TrimPrefix(id, notePartner)) })
			win.Show()
			win.Focus()
		})
		if onPC { // D1162: opened again while open: the window comes back
			mygo.App.OnSecondInstance(func([]string, string) { app.ShowMain() })
		}
		mygo.App.OnActivate(func(visible bool) {
			if !visible || !win.IsVisible() {
				win.Show()
				win.Focus()
			}
		})
		// The Dock badge: what waits for the person, nothing else.
		var tray *trayMenu
		badge := -1
		updateBadge := func() {
			if n := app.WaitingCount(); n != badge {
				// Something new waits and the person isn't looking: a
				// notification, if they said yes to them (views/asks.go).
				if n > badge && badge >= 0 && !(win.IsVisible() && win.IsFocused()) {
					if title, body := app.NeedsYouNotice(n); title != "" {
						// D497: about another partner: a click shows its conversation.
						id := ""
						if p := app.NeedsYouPartner(); p != "" {
							id = notePartner + p
						}
						go func() { _ = (desktop{win}).NotifyID(id, title, body) }()
					}
				}
				badge = n
				mygo.App.SetBadgeCount(n)
			}
			tray.refresh(false)
		}
		// The menu bar, in the window's language; rebuilt when it changes.
		lc.win = win
		lc.screen = windowScreen{app, win}
		lc.openUpdate = func() {
			win.Update(func() {
				app.OpenUpdate()
				win.Show()
				win.Focus()
			})
		}
		lc.menu = appMenu(app, app.L, win, lc)
		mygo.App.SetMenu(lc.menu)
		// D573: Enter Full Screen and Exit Full Screen, as the window is.
		full := func() {
			if it := lc.menu.ItemByID("fullscreen"); it != nil {
				key := "menu.fullscreen"
				if win.IsFullScreen() {
					key = "menu.fullscreen.x"
				}
				it.SetLabel(lc.l.T(key))
			}
		}
		win.OnEnterFullScreen(full)
		win.OnLeaveFullScreen(full)
		tray = newTray(app, win)
		// D438: the mini window; the menus' check follows it.
		floatWin := installFloat(app, func() {
			if it := lc.menu.ItemByID("float"); it != nil {
				it.SetChecked(app.FloatShown())
			}
			tray.refresh(true)
		})
		if app.FloatKeyTaken {
			// D446: the menus were built with the key; say it's taken instead.
			lc.menu = appMenu(app, app.L, win, lc)
			mygo.App.SetMenu(lc.menu)
			tray.refresh(true)
		}
		app.OnLanguage = func(l *i18n.Strings) {
			mygo.App.SetLocale(mygoLocale(l.Lang))
			lc.l = l
			lc.menu = appMenu(app, l, win, lc)
			mygo.App.SetMenu(lc.menu)
			if lc.upd != nil {
				lc.showStatus(lc.upd.Status())
			}
			if app.Resting() && app.OnResting != nil {
				app.OnResting(true)
			}
			tray.refresh(true)
		}
		lc.start()

		// The store lives on the UI thread; the client's goroutine hands
		// each frame over with Update. Cursor is read there too.
		cursor := func() int64 {
			var cur int64
			mygo.RunOnMain(func() { cur = s.Cursor })
			return cur
		}
		url, token := target()
		var c *client.Client
		var im *imessage.Bridge // D277: set before the client runs
		c = client.New(client.Options{
			URL:     url,
			Token:   token,
			Locale:  string(lang),
			Version: app.Version,
			Cursor:  cursor,
			// D309: the partner this Mac shows, read at each hello.
			PersonaOf: func() string {
				var p string
				mygo.RunOnMain(func() { p = app.PartnerFor() })
				return p
			},
			OnRaw: func(raw []byte, f protocol.ServerFrame) {
				if app.LastScreen != nil {
					app.LastScreen.Take(raw, f)
				}
			},
			OnFrame: func(f protocol.ServerFrame) {
				if im != nil {
					im.Observe(f)
				}
				// D293: the home's ways and key, kept with the connection so the app
				// can follow the home to its best way without pairing again.
				if f.T == "ways" && os.Getenv("DUCTER_URL") == "" {
					if p, err := remote.Path(); err == nil {
						if _, err := remote.Learn(p, f.Ways, f.FP, f.Was); err != nil {
							log.Printf("ducter: could not keep the home's addresses: %v", err)
						}
					}
				}
				win.Update(func() {
					app.Receive(f)
					updateBadge()
					floatWin.Invalidate() // D438: the mini window says what changed too
					// D410: the apps' own windows draw what changed (a new version, a rename).
					if f.T == "apps" || f.T == "events" {
						for _, w := range app.AppWins() {
							if w.Invalidate != nil {
								w.Invalidate()
							}
						}
					}
				})
			},
			OnStatus: func(st client.Status, err error) {
				if err != nil && st == client.Disconnected && !errors.Is(err, context.Canceled) {
					log.Printf("ducter: lost the home: %v", err) // D520: what the app saw, for the next look
				}
				win.Update(func() { app.Linked(st, err) })
			},
			// D520: the connect card only on the home's own signed word,
			// checked against the key pinned at pairing.
			Gone: func(ctx context.Context, url, token string) (string, bool) {
				var pinned string
				if p, err := remote.Path(); err == nil {
					if s, _ := remote.Load(p); s != nil {
						pinned = s.FP
					}
				}
				st := remote.AskStanding(ctx, nil, url, token, pinned)
				log.Printf("ducter: the home refused the socket; it says this Mac is %q", st)
				return string(st), st.Gone()
			},
		})
		app.Send = c.Send
		shelf := mediaShelf()
		app.Media = mediaHands{win: win, c: c, shelf: shelf} // D206: pictures
		im = startIMessage(app, win, c)                      // D277: iMessage, through this Mac
		app.URL = c.URL()
		app.RetryNow = c.RetryNow
		app.NextAttempt = c.NextAttempt
		// D1162: with no Ducter paired yet, a window-only app has nowhere to dial.
		dial := sync.OnceFunc(func() { go c.Run(context.Background()) })
		app.Pair = func(base, code string) error {
			saved, err := remote.Pair(context.Background(), base, code, remote.DeviceName())
			if err != nil {
				return err
			}
			if p, perr := remote.Path(); perr == nil {
				if err := remote.Save(p, saved); err != nil {
					log.Printf("ducter: could not save the connection: %v", err)
				}
			}
			c.Retarget(saved.URL, saved.Token)
			dial()
			if !onPC { // D1162: the command line there, if any, is a worker's
				go followCLI(saved, false) // D147: `ducter` in Terminal follows the app
			}
			return nil
		}
		// D1211: a move, seen from this window (moving.go, internal/views/mv.go).
		var hosting sync.Mutex
		moves := &moveLink{app: app, c: c, here: hereDoor, dataDir: hints.DataDir(), win: win,
			host: func() *local.Host {
				hosting.Lock()
				defer hosting.Unlock()
				if host == nil {
					host = hostHere() // it may wait for launchd: never on the main thread
				}
				return host
			},
			forget: shelf.Clear,
			cli:    func(s remote.Saved) { go followCLI(s, false) }, // D147: `ducter` in Terminal follows the app
		}
		moveSaid = moves.said
		moves.start(context.Background())
		if hereDoor != nil && host == nil {
			go moves.keepPointing()
		}
		app.ReadClipboard = readClipboard
		// Back to this Mac's own Ducter: forget the other one and start again, so
		// the app runs (or wakes) the Ducter here as at any launch.
		app.UseLocal = func() {
			if p, err := remote.Path(); err == nil {
				if err := remote.Clear(p); err != nil {
					log.Printf("ducter: could not forget the connection: %v", err)
				}
			}
			shelf.Clear() // D1094: that home's files leave with it
			// The command line follows back to this Mac (D147).
			if err := remote.ClearHome(hints.DataDir()); err != nil {
				log.Printf("ducter: could not point the command line back here: %v", err)
			}
			mygo.App.Relaunch()
		}
		if onPC {
			app.UseLocal = nil // there is none here
		}
		app.StartLocal() // no-op without a Backend
		// A saved connection elsewhere (from before D147, or a CLI device the
		// home since disconnected): the command line gets its own device too.
		if !onPC && os.Getenv("DUCTER_URL") == "" && token != "" {
			go followCLI(remote.Saved{URL: url, Token: token}, true)
		}
		if onPC && !paired() {
			app.FirstConnect()
		} else {
			dial()
		}
		// D293: the best way to the home that proves it is the home, at launch and
		// every 30 s (leaving a way after two misses, moving up after two answers).
		if os.Getenv("DUCTER_URL") == "" && token != "" {
			moves.follow(context.Background())
		}
		// D293: say so before the Mac sleeps (its tasks read 睡着了 at once), and dial
		// again at once when it wakes.
		mygo.Power.OnSuspend(c.Sleep)
		mygo.Power.OnResume(func() {
			c.Wake()
			moves.nudge()
		})
		// D520: back online, a socket from before is dead whatever it says:
		// dial again at once. The window coming to the front tries at once too
		// while there is no connection.
		wasOnline := true
		mygo.Network.OnChanged(func(s mygo.NetworkStatus) {
			if s.Online && !wasOnline {
				c.Redial()
			}
			wasOnline = s.Online
		})
		win.OnFocus(func() {
			c.Nudge()
			moves.nudge()
		})
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}

// appMenu is the menu bar (D71). The app menu: About, Settings… (⌘,),
// Stop Ducter (the rare full stop: every task stops, and it stays off, at
// login too, until woken; it turns into Wake Ducter while resting), Quit.
// View: the four places (⌘1–⌘4). Help: the docs and Report a problem.
// lc adds the update line (after About) and Help's Report a problem (D72);
// Stop Ducter only when this app runs the Ducter of this Mac.
// mygoLocale is the language tag MyGo knows a window language by
// (i18n.MyGoLocale, which also links MyGo's Chinese and Ducter's words for it).
func mygoLocale(l i18n.Lang) string { return i18n.MyGoLocale(l) }

// readClipboard is the clipboard's text; a test build on a lent computer reads none.
var readClipboard = mygo.Clipboard.ReadText

func appMenu(app *views.App, l *i18n.Strings, win *mygo.Window, lc *lifecycle) *mygo.Menu {
	// Stop Ducter only when this app really runs one now; a window onto a home elsewhere stops
	// the local one in Settings instead (issue #303).
	ours := lc.host != nil && app.Backend != nil
	floatAccel, floatSub := app.FloatMenu()
	show := func(fn func()) func(*mygo.MenuItem, *mygo.Window) {
		return func(*mygo.MenuItem, *mygo.Window) {
			win.Update(func() {
				fn()
				win.Show()
				win.Focus()
			})
		}
	}
	appItems := []*mygo.MenuItem{
		{Label: l.T("menu.about"), Click: show(app.OpenAbout)},
	}
	appItems = append(appItems, lc.appMenuItems()...)
	appItems = append(appItems, []*mygo.MenuItem{
		mygo.Separator(),
		{ID: "settings", Label: l.T("menu.settings"), Accelerator: "CmdOrCtrl+,", Click: show(app.OpenSettings)},
		mygo.Separator(),
	}...)
	if ours {
		appItems = append(appItems,
			&mygo.MenuItem{ID: "rest", Label: l.T("menu.rest"), Subtitle: l.T("menu.rest.sub"), Click: show(func() {
				if app.Resting() {
					app.Wake()
				} else {
					app.Rest()
				}
			})},
			mygo.Separator())
	}
	appItems = append(appItems, appMenuEnd(l)...)
	// D573: ⌘W in any window of this app. The main window: the sheet or
	// viewer on top, or Settings, closes first; with none, the window
	// closes (hides: Ducter keeps working, the Dock icon brings it back).
	// An app's own window closes; the mini window hides.
	closeWin := func(_ *mygo.MenuItem, w *mygo.Window) {
		switch {
		case w == nil:
		case w == win:
			win.Update(func() {
				if app.CloseWindowAsked() {
					win.Hide()
				}
			})
		case w.IsPanel():
			if app.FloatShown() {
				win.Update(app.ToggleFloat)
			}
		default:
			w.Close()
		}
	}
	// View › Enter Full Screen says Exit while the window is full screen
	// (main.go follows it as it changes).
	fullLabel := func() string {
		if win != nil && win.IsFullScreen() {
			return l.T("menu.fullscreen.x")
		}
		return l.T("menu.fullscreen")
	}
	// What a key does in the main window only (find, back, zoom): it
	// brings the window forward too.
	inMain := func(fn func()) func(*mygo.MenuItem, *mygo.Window) {
		return func(_ *mygo.MenuItem, w *mygo.Window) {
			if w != nil && w != win {
				return
			}
			show(fn)(nil, w)
		}
	}
	menu := mygo.NewMenu([]*mygo.MenuItem{
		appMenuItem(appItems),
		{ID: "file", Label: l.T("menu.file"), Submenu: []*mygo.MenuItem{
			{ID: "new", Label: l.T("newtask.menu"), Accelerator: "CmdOrCtrl+N", Click: show(app.NewTaskShortcut)},
			{ID: "open", Label: l.T("switch.menu"), Accelerator: "CmdOrCtrl+O", Click: show(app.OpenSwitcher)},
			{ID: "findany", Label: l.T("pal.menu"), Accelerator: "CmdOrCtrl+K", Click: show(app.OpenSwitcher)}, // D391
			// D603: in an app's own window, the composer to change it comes up (its page has the keys
			// most of the time, so the key lives here). D677: in the main window, the keyboard goes to
			// the message box shown (the task's, or the conversation's).
			{ID: "appedit", Label: l.T("menu.compose"), Accelerator: "CmdOrCtrl+L", Click: func(_ *mygo.MenuItem, w *mygo.Window) {
				if id := appWindowID(w); id != "" && app.Win != nil {
					app.Win.Update(func() { app.ComposeApp(id) })
					return
				}
				if w == nil || w == win {
					show(app.FocusComposer)(nil, w)
				}
			}},
			mygo.Separator(),
			{ID: "close", Label: l.T("menu.close"), Accelerator: "CmdOrCtrl+W", Click: closeWin},
		}},
		{ID: "edit", Label: l.T("menu.edit"), Submenu: []*mygo.MenuItem{
			{Role: mygo.RoleUndo},
			{Role: mygo.RoleRedo, Accelerator: redoKey},
			mygo.Separator(),
			{Role: mygo.RoleCut},
			{Role: mygo.RoleCopy},
			{Role: mygo.RolePaste},
			{Role: mygo.RolePasteAndMatchStyle},
			{Role: mygo.RoleDelete},
			{Role: mygo.RoleSelectAll},
			mygo.Separator(),
			{ID: "find", Label: l.T("menu.find"), Submenu: []*mygo.MenuItem{
				{ID: "find.find", Label: l.T("menu.find.find"), Accelerator: "CmdOrCtrl+F", Click: inMain(app.FindAsked)},
				{ID: "find.next", Label: l.T("menu.find.next"), Accelerator: "CmdOrCtrl+G", Click: inMain(func() { app.FindStepAsked(1) })},
				{ID: "find.prev", Label: l.T("menu.find.prev"), Accelerator: "CmdOrCtrl+Shift+G", Click: inMain(func() { app.FindStepAsked(-1) })},
			}},
			{Type: mygo.MenuItemSeparator, Hidden: onPC},
			{Label: l.T("menu.speech"), Hidden: onPC, Submenu: []*mygo.MenuItem{{Role: mygo.RoleStartSpeaking}, {Role: mygo.RoleStopSpeaking}}},
		}},
		{ID: "view", Label: l.T("menu.view"), Submenu: []*mygo.MenuItem{
			{ID: "back", Label: l.T("menu.view.back"), Accelerator: "CmdOrCtrl+[", Click: inMain(func() { app.Back() })},
			{ID: "forward", Label: l.T("menu.view.forward"), Accelerator: "CmdOrCtrl+]", Click: inMain(func() { app.Forward() })},
			mygo.Separator(),
			{Label: l.T("past.menu"), Accelerator: "CmdOrCtrl+Y", Click: show(func() { app.OpenPast("") })},
			{Label: l.T("did.menu"), Accelerator: "CmdOrCtrl+Shift+Y", Click: show(app.OpenDid)},  // D300
			{Label: l.T("menu.view.apps"), Accelerator: "CmdOrCtrl+5", Click: show(app.OpenApps)}, // D410
			// D438: the mini window, beside whatever the person works in; never brings this window forward.
			// D446: with its shortcut held by another app, the item says so and has no key.
			{ID: "float", Label: l.T("menu.float"), Type: mygo.MenuItemCheckbox, Checked: app.FloatShown(), Accelerator: floatAccel, Subtitle: floatSub,
				Click: func(*mygo.MenuItem, *mygo.Window) { win.Update(app.ToggleFloat) }},
			// D244: the next and the previous task, in On hand's order.
			{Label: l.T("onhand.walk.next"), Accelerator: "CmdOrCtrl+Shift+]", Click: show(func() { app.WalkTask(1) })},
			{Label: l.T("onhand.walk.prev"), Accelerator: "CmdOrCtrl+Shift+[", Click: show(func() { app.WalkTask(-1) })},
			mygo.Separator(),
			{Label: l.T("menu.view.conversation"), Accelerator: "CmdOrCtrl+1", Click: show(func() { app.Route = views.RouteConversation })},
			{Label: l.T("menu.view.onhand"), Accelerator: "CmdOrCtrl+2", Click: show(app.GoTasks)},
			{Label: l.T("menu.beside"), Accelerator: "CmdOrCtrl+\\", Click: inMain(app.PickBeside)}, // D1154
			{Label: l.T("menu.view.devices"), Accelerator: "CmdOrCtrl+3", Click: show(app.OpenDevices)},
			{Label: l.T("menu.view.partner"), Accelerator: "CmdOrCtrl+4", Click: show(app.OpenPartner)},
			mygo.Separator(),
			// D573: the window's content larger or smaller, kept on this Mac.
			{ID: "zoom.reset", Label: l.T("menu.zoom.reset"), Accelerator: "CmdOrCtrl+0", Click: inMain(func() { app.ZoomBy(0) })},
			{ID: "zoom.in", Label: l.T("menu.zoom.in"), Accelerator: "CmdOrCtrl+=", Click: inMain(func() { app.ZoomBy(1) })},
			{ID: "zoom.out", Label: l.T("menu.zoom.out"), Accelerator: "CmdOrCtrl+-", Click: inMain(func() { app.ZoomBy(-1) })},
			mygo.Separator(),
			{ID: "fullscreen", Role: mygo.RoleToggleFullScreen, Label: fullLabel()},
		}},
		{ID: "window", Role: mygo.RoleWindowMenu},
		lc.helpMenu(app, show),
	})
	// The item says what it will do: stop, or wake while resting.
	app.OnResting = func(resting bool) {
		if item := menu.ItemByID("rest"); item != nil {
			if resting {
				item.SetLabel(l.T("menu.wake"))
				item.SetSubtitle("")
			} else {
				item.SetLabel(l.T("menu.rest"))
				item.SetSubtitle(l.T("menu.rest.sub"))
			}
		}
	}
	return menu
}

// trayMenu is the menu bar extra (D71, D306): the clay partner whose mark
// says how the whole stands (quiet, at work, needs you: a soft clay dot,
// never a number); its menu is On hand's one sentence, what needs you, each
// with Go and Hold and Open the task, then Open Ducter. It is the
// "handheld" moment: answering without the window.
type trayMenu struct {
	app   *views.App
	win   *mygo.Window
	tray  *mygo.Tray
	sig   string
	state theme.TrayState
	dark  bool
	drawn bool
}

func newTray(app *views.App, win *mygo.Window) *trayMenu {
	tm := &trayMenu{app: app, win: win}
	app.ApplyMenuBar = func(on bool) { tm.show(on) }
	tm.show(app.MenuBarOn())
	return tm
}

// show puts the extra in the menu bar or takes it away (Settings, or Don't
// show in the menu bar). UI thread.
func (tm *trayMenu) show(on bool) {
	if !on {
		if tm.tray != nil {
			tm.tray.Destroy()
			tm.tray = nil
		}
		return
	}
	if tm.tray != nil {
		return
	}
	t, err := mygo.NewTray(mygo.TrayOptions{ID: "ducter", Icon: theme.TrayIcon(), IconIsTemplate: true, ToolTip: "Ducter"})
	if err != nil {
		log.Printf("ducter: no menu bar extra: %v", err)
		return
	}
	tm.tray, tm.drawn = t, false
	// A coloured mark (needs you) is drawn for the bar it sits on.
	t.OnAppearanceChange(func() { tm.win.Update(func() { tm.drawn = false; tm.refresh(true) }) })
	tm.refresh(true)
}

// refresh rebuilds the menu when what it shows changed (or force), and
// sets the mark when the state did. UI thread.
func (tm *trayMenu) refresh(force bool) {
	if tm == nil || tm.tray == nil {
		return
	}
	app, l := tm.app, tm.app.L
	sig := app.TraySignature()
	if !force && sig == tm.sig {
		return
	}
	tm.sig = sig
	v := app.Tray(6)
	if dark := tm.tray.Dark(); !tm.drawn || v.State != tm.state || (v.State == theme.TrayNeedsYou && dark != tm.dark) {
		png, template := theme.TrayIconFor(v.State, dark)
		if err := tm.tray.SetIcon(png, template); err == nil {
			tm.state, tm.dark, tm.drawn = v.State, dark, true
		}
	}
	open := func(fn func()) func(*mygo.MenuItem, *mygo.Window) {
		return func(*mygo.MenuItem, *mygo.Window) {
			tm.win.Update(func() {
				if fn != nil {
					fn()
				}
				tm.win.Show()
				tm.win.Focus()
				mygo.App.Focus()
			})
		}
	}
	floatAccel, floatSub := app.FloatMenu()
	// The one sentence, always first (D287: counts and times only).
	items := []*mygo.MenuItem{{Label: v.Say, Disabled: true}}
	if len(v.Decisions) > 0 {
		items = append(items, mygo.Separator())
	}
	for _, d := range v.Decisions {
		id, task := d.ID, d.TaskID
		decide := func(opt string) func(*mygo.MenuItem, *mygo.Window) {
			return func(*mygo.MenuItem, *mygo.Window) {
				tm.win.Update(func() { app.Decide(id, opt, ""); tm.refresh(true) })
			}
		}
		where := func() {
			if task != "" {
				app.OpenTask(task)
				return
			}
			app.Route = views.RouteConversation
		}
		if d.InWindow {
			// D233: a key or a security code is typed in the window, never from the menu.
			items = append(items, &mygo.MenuItem{Label: d.Question, Subtitle: d.Task, Click: open(func() { app.Route = views.RouteConversation })})
			continue
		}
		goLabel := l.T("decision.go")
		if d.GoLabel != "" {
			goLabel = l.T("tray.go", d.GoLabel)
		}
		var sub []*mygo.MenuItem
		if d.Look != "" {
			// D450: what another AI still found, read before Go (never a button).
			sub = append(sub, &mygo.MenuItem{Label: d.Look, Disabled: true}, mygo.Separator())
		}
		sub = append(sub, []*mygo.MenuItem{
			{Label: goLabel, Click: decide("go")},
			{Label: l.T("tray.hold"), Click: decide("hold")},
			mygo.Separator(),
			{Label: l.T("tray.reply"), Click: open(func() { app.Route = views.RouteConversation })},
		}...)
		if task != "" {
			sub = append(sub, &mygo.MenuItem{Label: l.T("tray.task"), Click: open(where)})
		}
		items = append(items, &mygo.MenuItem{Label: d.Question, Subtitle: d.Task, Submenu: sub})
	}
	// D309: another partner with its own questions waiting: a click shows it.
	for _, p := range v.Partners {
		id := p.ID
		items = append(items, &mygo.MenuItem{Label: p.Label, Click: open(func() { app.SwitchPartner(id) })})
	}
	items = append(items,
		mygo.Separator(),
		// D438: the mini window, from the menu bar too (the key shown, never needed).
		&mygo.MenuItem{Label: l.T("float.name"), Type: mygo.MenuItemCheckbox, Checked: app.FloatShown(), Accelerator: floatAccel, Subtitle: floatSub,
			Click: func(*mygo.MenuItem, *mygo.Window) { tm.win.Update(app.ToggleFloat) }},
		&mygo.MenuItem{Label: l.T("tray.open"), Click: open(nil)},
		&mygo.MenuItem{Label: l.T("menu.settings"), Click: open(app.OpenSettings)},
		&mygo.MenuItem{Label: l.T("tray.hide"), Click: func(*mygo.MenuItem, *mygo.Window) {
			tm.win.Update(func() { app.SetMenuBar(false) })
		}},
		mygo.Separator(),
		&mygo.MenuItem{Role: mygo.RoleQuit},
	)
	tm.tray.SetMenu(mygo.NewMenu(items))
	tm.tray.SetToolTip(v.Say)
	// D310: a name for VoiceOver ("Ducter, Working"), read before the
	// tooltip's sentence; mygo has no call for it, so AppKit's own.
	label := v.Label
	mygo.RunOnMain(func() { macax.LabelStatusItems(label) })
}

// buildVersion is this build's version and commit: from the app's link
// flags, else what Go recorded of the checkout.
func buildVersion() (string, string) {
	v, c := version, commit
	if bi, ok := debug.ReadBuildInfo(); ok && c == "" {
		for _, s := range bi.Settings {
			if s.Key == "vcs.revision" && len(s.Value) >= 7 {
				c = s.Value[:7]
			}
		}
	}
	return v, c
}

// followCLI points `ducter` on this Mac at the Ducter the app connected to
// (D147): its own device and <dataDir>/home.json, or no home.json for this
// Mac's own. A developer's DUCTER_URL leaves the command line alone.
func followCLI(s remote.Saved, relaunch bool) {
	if os.Getenv("DUCTER_URL") != "" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 40*time.Second)
	defer cancel()
	if err := remote.AppConnected(ctx, hints.DataDir(), s, client.DefaultURL(), remote.DeviceName(), time.Now(), relaunch); err != nil {
		log.Printf("ducter: the command line couldn't connect there too (ducter connect does it by hand): %v", err)
	}
}

// appWorker is "Let this Mac do tasks" for the Ducter this window talks to
// (D155): the address and token are the saved connection's, read each time
// (a new pairing changes them).
type appWorker struct{ w *local.MacWorker }

func (a appWorker) On() (bool, string) {
	url, _ := target()
	return a.w.On(url)
}

func (a appWorker) Start(ctx context.Context) error {
	url, token := target()
	ctx, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	_, err := a.w.Start(ctx, url, token)
	return err
}

func (a appWorker) Stop() (string, error) { return a.w.Stop() }

// Restart restarts this Mac's worker so it runs the app's own helper again
// (its card's 重启它, D172).
func (a appWorker) Restart() error { return a.w.Agent.Restart() }
func (a appWorker) Log() string    { return a.w.Agent.LogPath() }

// hereAgent is this Mac's Ducter the app no longer runs, but which may still run as a LaunchAgent:
// Settings can stop it (issue #303). It never starts one.
type hereAgent struct{ a *local.Agent }

func (h hereAgent) Running() bool { return h.a.Loaded() }
func (h hereAgent) Stop() error   { return h.a.Remove() }

// target is the server to dial and its device token: DUCTER_URL (and
// DUCTER_TOKEN) win; then the saved connection; then the local default.
func target() (string, string) {
	if u := os.Getenv("DUCTER_URL"); u != "" {
		token := os.Getenv("DUCTER_TOKEN")
		if p, err := remote.Path(); err == nil && token == "" {
			if s, _ := remote.Load(p); s != nil && s.URL == u {
				token = s.Token
			}
		}
		return u, token
	}
	if p, err := remote.Path(); err == nil {
		if s, err := remote.Load(p); err == nil && s != nil && s.URL != "" {
			return s.URL, s.Token
		}
	}
	return client.DefaultURL(), ""
}

// homeKey names the home the window is on: its key fingerprint once known (its address may change), else its address.
func homeKey() string {
	url, _ := target()
	if p, err := remote.Path(); err == nil {
		if s, err := remote.Load(p); err == nil && s != nil && s.URL == url && s.FP != "" {
			return s.FP
		}
	}
	return url
}

// desktop is the window app's hands on macOS for the views.
type desktop struct{ win *mygo.Window }

// Focus brings Ducter's window back to the front.
func (d desktop) Focus() {
	d.win.Show()
	d.win.Focus()
	mygo.App.Focus()
}

// Notify shows a notification; the first one is when macOS asks.
func (d desktop) Notify(title, body string) error { return d.NotifyID("", title, body) }

// notePartner starts a notification's id that is about another partner
// (D497): its click shows that partner's conversation.
const notePartner = "partner:"

// NotifyID is Notify with an id its click comes back with ("" for none).
func (d desktop) NotifyID(id, title, body string) error {
	if !mygo.NotificationsSupported() {
		return errors.New("notifications need the app bundle")
	}
	err := mygo.NewNotification(mygo.NotificationOptions{ID: id, Title: title, Body: body, Group: "ducter"}).Show()
	if errors.Is(err, mygo.ErrNotificationsDenied) {
		return views.ErrNotificationsDenied
	}
	return err
}
