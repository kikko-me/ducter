package views

import (
	"context"
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/update"
)

// D148: a device card's header (its name, renamed in place), what it is in
// plain words, its Ducter version with one quiet dot when it's behind, the
// update's steps in words, and 断开 / Disconnect with a confirm. The same
// pieces serve a phone or a window elsewhere. Settings shows the versions
// with updateSection.

type cardState struct {
	anywhereOff bool                  // D228: 关掉 从外面连 is being confirmed
	anywhereNo  string                // D228: why 让 Ducter 帮我设好 didn't start
	cutting     string                // the device whose 断开 is being confirmed
	cutFailed   string                // why the server said no
	more        map[string]bool       // devices whose not-signed-in AI accounts are shown
	answer      *protocol.ServerFrame // the last update_result that said no
	asked       string                // the device an update was asked for
	agent       *protocol.ServerFrame // the last agent_update_result that said no (D156)
	mem         *protocol.ServerFrame // the last mem_plugin_result that said no (D169)
	checking    bool                  // 现在检查 / Check now asked, no answer yet
	restarted   string                // this Mac's worker whose 重启它 was tapped (D172)
	restartedAt time.Time
	sheet       sheetState // D161: the character sheet's coins, chips and connections
}

// drainDeviceResults reads the server's answer to the last disconnect or
// update.
func (a *App) drainDeviceResults() {
	d := a.devState()
	res := a.S.DeviceResult
	if res == nil {
		return
	}
	a.S.DeviceResult = nil
	switch res.T {
	case "disconnect_result":
		if res.OK {
			d.card.cutting, d.card.cutFailed = "", ""
			if d.sel == res.Device {
				d.sel = ""
			}
			if d.selClient == res.Device {
				d.selClient = ""
			}
		} else {
			d.card.cutFailed = res.Reason
		}
	case "agent_setup_result":
		// D363: the device couldn't take it (away, or a Ducter there from before).
		if !res.OK {
			fc := *res
			a.ag.answer = &fc
		}
	case "mem_setup_result":
		// D366: the computer couldn't take it (away, or a Ducter there from before).
		if !res.OK {
			fc := *res
			a.wm.answer = &fc
		}
	case "records_allow_result":
		// D377: the computer couldn't take it (away, or a Ducter there from before).
		if !res.OK {
			fc := *res
			a.wr.answer = &fc
		}
	case "agent_update_result":
		// "Nothing newer" answers a stale view, not a failure: the devices
		// frame that follows has the version there now.
		if res.OK || res.Reason == "no_update" {
			d.card.agent = nil
		} else {
			fc := *res
			d.card.agent = &fc
		}
	case "anywhere_setup_result":
		d.card.anywhereNo = ""
		if !res.OK && res.Reason != "running" {
			d.card.anywhereNo = res.Reason
			if d.card.anywhereNo == "" {
				d.card.anywhereNo = "failed"
			}
		}
	case "mem_plugin_result":
		// D552: a no ends this window's busy at once; a yes keeps it until the devices frame carries the task.
		if !res.OK {
			delete(a.memSent, res.Device+":"+res.Harness)
		}
		if res.OK {
			d.card.mem = nil
		} else {
			fc := *res
			d.card.mem = &fc
		}
	case "update_result":
		d.card.checking = false
		if res.Update != nil {
			return // a check's answer: the devices frame says the rest
		}
		if res.OK || res.Reason == "no_release" {
			d.card.answer = nil
		} else {
			fc := *res
			d.card.answer = &fc
		}
	}
}

// editingDevice reports whether a device name is being edited; Esc then
// cancels the edit instead of leaving the page.
func (a *App) escDevice() bool {
	if a.Route != RouteDevices {
		return false
	}
	d := a.devState()
	if d.rename.device != "" {
		d.rename.device = ""
		return true
	}
	if d.card.cutting != "" {
		d.card.cutting = ""
		return true
	}
	return false
}

// cardName is the card's title: the name, which a click turns into a field
// (Enter keeps it, Esc puts it back), when it can be renamed. real is the name
// the field edits: the device's own name, which for this Mac differs from the
// "this Mac" the title says (D155: the home renames too).
func (a *App) cardName(c *ui.Context, id, name, real string, renamable bool) {
	t := a.T
	r := &a.devState().rename
	if res := a.S.Renamed; res != nil {
		a.S.Renamed = nil
		if res.OK {
			r.saved, r.savedAt = r.device, a.Now()
			r.device, r.failed = "", ""
		} else if res.Device == r.device {
			r.failed = res.Reason
		}
	}
	size := t.XXL
	if a.L.Han() {
		size = 26 // the zh heading face reads larger (D78)
	}
	if r.device != id {
		if !renamable {
			a.heading(c, name, size).SingleLine().TextAlign(ui.Center)
			return
		}
		b := ui.Row(c.Key("name:"+id)).Gap(t.S1).AlignItems(ui.Center).Padding(2, t.S2).Radius(10).Cursor(ui.CursorText).Role(ui.RoleButton).
			Label(spoken(a.L, a.L.T("device.rename"), name)).Tooltip(a.L.T("card.rename.hint")).Focusable()
		hover := b.Hovered()
		if hover {
			b.Background(t.Sunken)
		}
		// The name settles from 0.98 once it is saved (140 ms).
		if el := a.Now().Sub(r.savedAt); el < 140*time.Millisecond && r.saved == id && !c.Preferences().ReduceMotion {
			k := 0.98 + 0.02*float32(el)/float32(140*time.Millisecond)
			b.Scale(k, k)
			c.After(16 * time.Millisecond)
		}
		b.Children(func() {
			ui.Box(c).Size(14, 14) // the pencil's twin, so the name stays centered
			a.heading(c, name, size).SingleLine().Shrink(1)
			// A quiet pencil, always there so the name reads as editable; full ink on hover.
			pen := ui.Box(c.Key("pencil")).Size(14, 14).AccessHidden(true)
			if !hover {
				pen.Opacity(0.45)
			}
			pen.Draw(func(p *ui.Painter, rr ui.Rect) {
				var m ui.Path
				m.MoveTo(rr.X+3, rr.Y+rr.H-3).LineTo(rr.X+rr.W-3.5, rr.Y+3.5)
				m.Cap(ui.RoundCap)
				p.StrokePath(&m, 2.2, t.InkMuted)
				var tip ui.Path
				tip.MoveTo(rr.X+1.5, rr.Y+rr.H-1.5).LineTo(rr.X+2.4, rr.Y+rr.H-4.6).LineTo(rr.X+4.6, rr.Y+rr.H-2.4).Close()
				p.FillPath(&tip, t.InkMuted)
			})
		})
		if b.Clicked() {
			*r = renameState{device: id, draft: real}
		}
		return
	}
	save := func() {
		next := strings.TrimSpace(r.draft)
		if next == "" || next == real {
			r.device = ""
			return
		}
		r.failed = ""
		a.send(protocol.RenameDeviceReq{T: "rename_device", Device: id, Name: next})
	}
	ui.Column(c).Gap(t.S2).Children(func() {
		in := ui.TextInput(c.Key("input:device-name:"+id), &r.draft).Placeholder(real).Label(a.L.T("device.rename")).
			Font(t.Display).FontSize(t.LG).FontWeight(800).Padding(t.S1, t.S2).Radius(t.RadiusSM).Background(t.Bg).Border(1, t.Line).
			MinWidth(120).OnSubmit(save)
		if !r.focused {
			in.Focus()
			r.focused = true
		}
		a.textRow(c, t.ControlSM).Gap(t.S1).AlignItems(ui.Center).Children(func() {
			if a.button(c, a.L.T("device.rename.ok"), btnText, t.ControlSM, t.Surface) {
				save()
			}
			if a.button(c, a.L.T("device.rename.cancel"), btnText, t.ControlSM, t.Surface) {
				r.device = ""
			}
			uiText(c, a.L.T("device.rename.keys")).FontSize(t.XS).TextColor(t.InkMuted).SingleLine()
		})
		switch r.failed {
		case "":
		case "name_taken":
			a.reasonLine(c, a.L.T("device.rename.name_taken", strings.TrimSpace(r.draft)))
		default:
			a.reasonLine(c, a.L.T("device.rename."+r.failed))
		}
	})
}

// kindLine says what a device is for, in one plain phrase: 小鸭在这台上运行 /
// Ducter runs here, 帮小鸭做事 / Helps Ducter with tasks. What kind of
// computer it is, the clay and its name already say (D291: no kind joined on).
func (a *App) kindLine(dv *protocol.DeviceView) string {
	who := a.S.PersonaName
	if dv.Home {
		return a.L.T("card.status.home", who)
	}
	return a.L.T("card.status.does")
}

// behind: an update is available and not under way: said in words by the
// device's name (有更新, D213), and nothing louder.
func behind(dv *protocol.DeviceView) bool {
	u := dv.Update
	return u != nil && u.Available && !u.Running() && u.Phase != "failed"
}

// phaseLine is an update's step in words.
func (a *App) phaseLine(u *protocol.DeviceUpdate) string {
	switch u.Phase {
	case "downloading":
		if u.Progress > 0.01 {
			return a.L.T("devup.phase.downloading.pct", u.To, int(u.Progress*100+0.5))
		}
		return a.L.T("devup.phase.downloading", u.To)
	case "verifying":
		return a.L.T("devup.phase.verifying", u.To)
	case "waiting":
		return a.L.T("devup.phase.waiting")
	case "restarting":
		return a.L.T("devup.phase.restarting")
	case "done":
		return a.L.T("devup.phase.done", firstNonEmpty(u.To, u.Current))
	case "failed":
		if u.RolledBack {
			return a.L.T("devup.phase.rolledback", u.From)
		}
		return a.L.T("devup.phase.failed")
	}
	return ""
}

// updateReason is why an update didn't happen, in plain words.
func (a *App) updateReason(reason string) string {
	key := "devup.why." + reason
	if s := a.L.T(key); s != key {
		return s
	}
	return a.L.T("devup.why.failed")
}

// aboutSaysCurrent: the About head says 每台电脑上的我都是最新的 (nothing needs the
// person there, nothing waiting or running), so the home's row needn't say it again (D500).
func (a *App) aboutSaysCurrent() bool {
	if len(a.needsOf(TabAbout)) > 0 || a.S.UpdateAll == nil {
		return false
	}
	// One that updates another way (a container, a checkout) isn't in the plan, and still is behind.
	for i := range a.S.Devices {
		if u := a.S.Devices[i].Update; u != nil && u.Available {
			return false
		}
	}
	n, running := a.updatesWaiting()
	return n == 0 && !running
}

// upToDate never says "latest" without when it was read: 已经是最新的, and
// beside it 3 小时前检查过 / Checked 3 hours ago, two facts (D291).
func (a *App) upToDate(u *protocol.DeviceUpdate) (string, string) {
	line := a.L.T("devup.current")
	// D296: one phrase, never "已经是最新的 · 刚检查过".
	if at := store.ParseTime(u.CheckedAt); !at.IsZero() {
		if a.Now().Sub(at) < 2*time.Minute {
			return a.L.T("settings.versions.current.now"), ""
		}
		return a.L.T("settings.versions.current", a.agoLong(u.CheckedAt)), ""
	}
	return line, ""
}

// checkNow is the quiet 现在检查 / Check now after it: the home reads the
// latest release again (device_update check); the devices frame brings the
// answer.
func (a *App) checkNow(c *ui.Context, device string) {
	t := a.T
	d := a.devState()
	if d.card.checking {
		uiText(c, a.L.T("devup.checking")).FontSize(t.SM).TextColor(t.InkMuted)
		return
	}
	if a.quietButton(c, "checknow:"+device, a.L.T("devup.checknow"), "", false, 0) {
		d.card.checking = true
		a.send(protocol.DeviceUpdateReq{T: "device_update", Device: device, Check: true})
	}
}

// progressBar is a thin clay bar, how much is downloaded.
func (a *App) progressBar(c *ui.Context, f float64) {
	t := a.T
	ui.Row(c).Height(4).Radius(2).Background(t.Line).MaxWidth(220).Children(func() {
		ui.Box(c).Height(4).Radius(2).Background(t.Accent).Grow(float32(f)).Basis(0)
		ui.Box(c).Height(4).Grow(float32(1 - f)).Basis(0)
	})
}

// progressWide is progressBar across its column, 6 high, for a wait the person watches (D1211: a move's
// bytes): between two answers it glides, so it never ticks. about names it for assistive technology.
func (a *App) progressWide(c *ui.Context, key, about string, f float64) {
	t := a.T
	f = min(1, max(0, f))
	bar := ui.Row(c.Key("progress:" + key)).Height(6).Radius(3).Background(t.Line).AlignSelf(ui.Stretch).Clip().
		Role(ui.RoleProgress).Label(about)
	at := float32(f)
	if !c.Preferences().ReduceMotion {
		at = bar.AnimateTo("at", at, ui.Animation{Duration: 700 * time.Millisecond, Ease: ui.Linear})
	}
	bar.Children(func() {
		ui.Box(c).Height(6).Radius(3).Background(t.Accent).Grow(at).Basis(0)
		ui.Box(c).Height(6).Grow(1 - at).Basis(0)
	})
}

// updateAction is the one button, or the one line saying where the update
// happens instead.
func (a *App) updateAction(c *ui.Context, dv *protocol.DeviceView) {
	t := a.T
	u := dv.Update
	d := a.devState()
	switch u.How {
	case "self":
		if dv.State != protocol.DeviceAwake {
			a.note(c, a.L.T("devup.how.away", a.deviceNameIn(dv)))
			return
		}
		label := a.L.T("devup.button")
		if u.Phase == "failed" {
			label = a.L.T("devup.retry")
		}
		a.actionRow(c).Children(func() {
			if a.buttonFor(c, label, dv.Name, btnSecondary, t.ControlSM, t.Surface) {
				d.card.answer, d.card.asked = nil, dv.ID
				a.send(protocol.DeviceUpdateReq{T: "device_update", Device: dv.ID})
			}
		})
	case "app":
		if !a.appOnThisMac(dv) {
			if u.FromHere && dv.State == protocol.DeviceAwake {
				// D187: that Mac's app updates when asked from here.
				a.note(c, a.L.T("devup.how.app.here", a.deviceNameIn(dv)))
				a.actionRow(c).Children(func() {
					if a.buttonFor(c, a.L.T("devup.button"), dv.Name, btnSecondary, t.ControlSM, t.Surface) {
						d.card.answer, d.card.asked = nil, dv.ID
						a.send(protocol.DeviceUpdateReq{T: "device_update", Device: dv.ID})
					}
				})
				return
			}
			a.note(c, a.L.T("devup.how.app", a.deviceNameIn(dv))) // another Mac: its own app does it
			return
		}
		if v := a.helperBehind(dv); v != "" {
			// This Mac's app is already current; the worker it runs still has
			// the old helper in memory (D167): one restart, not "open Ducter".
			if a.workRestarting(dv.ID) {
				a.note(c, a.L.T("devup.phase.restarting"))
				return
			}
			a.note(c, a.L.T("devup.how.helper", v, a.personaName()))
			if r, ok := a.MacWorker.(workerRestarter); ok {
				a.actionRow(c).Children(func() {
					if a.buttonFor(c, a.L.T("devup.restart"), dv.Name, btnSecondary, t.ControlSM, t.Surface) {
						a.devState().card.restarted, a.devState().card.restartedAt = dv.ID, a.Now()
						go func() { _ = r.Restart() }()
					}
				})
			}
			return
		}
		// The Mac's own app updater (D72): restart into a ready copy, or open its card.
		a.actionRow(c).Children(func() {
			if a.buttonFor(c, a.L.T("devup.button"), dv.Name, btnSecondary, t.ControlSM, t.Surface) {
				a.updateThisMac()
			}
		})
	case "manual":
		a.note(c, a.L.T("devup.how.manual", a.deviceNameIn(dv)))
	case "image":
		if u.Nightly != nil {
			a.nightLine(c, dv)
			return
		}
		a.note(c, a.L.T(imageWhy(u), a.deviceNameIn(dv)))
		a.lendCopy(c, "run:"+dv.ID, a.updateLine(dv), "line")
	default:
		a.note(c, a.L.T("devup.how.source"))
	}
}

// triedLine (D1300): the latest version didn't run in that container: the image's line too, never only Try again.
func (a *App) triedLine(c *ui.Context, dv *protocol.DeviceView) {
	if !dv.Update.Tried {
		return
	}
	a.note(c, a.L.T("devup.tried"))
	a.lendCopy(c, "run:"+dv.ID, updateLineImage, "line")
}

// updatesAtNight: a Ducter in a container with an updater beside it. It updates itself at night, so nothing is
// owed (its own row says when it last looked) until some nights went by without.
func updatesAtNight(dv *protocol.DeviceView) bool {
	return dv.Update != nil && dv.Update.Nightly != nil && dv.Update.Nightly.Missed == nil
}

// nightLooked says that it updates itself, and when it last looked; a number and its unit stay on one line.
func (a *App) nightLooked(n *protocol.NightUpdater) string {
	return a.L.T("devup.night", strings.Replace(a.agoLong(n.LookedAt), " ", "\u00a0", 1))
}

// nightLine says it: when it last looked, and the line to run by hand behind a tap; open, with why, once
// some nights went by without.
func (a *App) nightLine(c *ui.Context, dv *protocol.DeviceView) {
	n := dv.Update.Nightly
	if m := n.Missed; m != nil {
		a.note(c, a.L.T("devup.night."+m.Why, m.Nights))
		a.lendCopy(c, "run:"+dv.ID, a.updateLine(dv), "line")
		return
	}
	a.note(c, a.nightLooked(n))
	if !behind(dv) {
		return
	}
	key := "night:" + dv.ID
	chev := 1
	if a.open[key] {
		chev = 2
	}
	ui.Row(c).Children(func() {
		if a.quietButton(c, key, a.L.T("devup.night.now"), a.deviceName(dv), false, chev) {
			a.open[key] = !a.open[key]
		}
	})
	if a.open[key] {
		a.note(c, a.L.T("devup.night.line"))
		a.lendCopy(c, "run:"+dv.ID, a.updateLine(dv), "line")
	}
}

// appOnThisMac: this device's Ducter is the one inside this very app: the
// home this window runs, or this Mac doing tasks for a home elsewhere (its
// worker is the app's own helper, D155). Its update is this app's.
func (a *App) appOnThisMac(dv *protocol.DeviceView) bool {
	if dv.Home {
		return a.onThisMac()
	}
	return a.isThisMacDevice(dv)
}

// isThisMacDevice: a device on a home elsewhere is this Mac: its worker's
// own device id (worker.json), which no rename of the device or of the Mac
// changes, else the computer it said it runs on (D187).
func (a *App) isThisMacDevice(dv *protocol.DeviceView) bool {
	// The home on this Mac is this Mac, whether or not a worker runs here.
	if dv.Home && a.onThisMachine() {
		return true
	}
	if a.MacWorker != nil {
		if on, id := a.workOn(); on && id != "" && id == dv.ID {
			return true
		}
	}
	return a.isThisMac(deviceComputer(dv))
}

// hintThisMac hands what the home knows to this app's own updater (D187):
// when the home says a newer version is out for this Mac, the updater
// checks for it now, and fetches that version even while GitHub's API
// won't say. One answer to "is there a newer version" on every page.
func (a *App) hintThisMac() {
	if a.Updates == nil {
		return
	}
	for i := range a.S.Devices {
		dv := &a.S.Devices[i]
		if u := dv.Update; u != nil && u.Latest != "" && u.How == "app" && a.appOnThisMac(dv) {
			a.Updates.Hint(context.Background(), u.Latest)
		}
	}
}

// helperBehind is this app's version when the app is current but this
// Mac's worker still says an older one (it runs the old helper from memory
// until it restarts); "" otherwise.
func (a *App) helperBehind(dv *protocol.DeviceView) string {
	if dv.Home || a.Updates == nil || dv.Update == nil {
		return ""
	}
	st := a.Updates.Status()
	appV := st.Current
	if appV == "" || update.Compare(dv.Update.Current, appV) >= 0 {
		return ""
	}
	if st.State == update.Ready || st.State == update.Available || st.State == update.Downloading {
		return "" // the app itself is behind: its update comes first
	}
	return appV
}

// workerRestarter restarts this Mac's worker (its LaunchAgent), when the
// app can (main.go's appWorker).
type workerRestarter interface{ Restart() error }

// workRestarting: 重启它 was tapped for this device in the last minute.
func (a *App) workRestarting(id string) bool {
	d := a.devState()
	return d.card.restarted == id && a.Now().Sub(d.card.restartedAt) < time.Minute
}

// updateThisMac is the seam into the app's own updater (D72, internal/update):
// a copy that's ready restarts into it; otherwise Settings' update card
// opens and checks.
func (a *App) updateThisMac() {
	if a.Updates != nil && a.Updates.Status().State == update.Ready && a.RestartToUpdate != nil {
		a.restartClicked = a.Now()
		a.RestartToUpdate()
		return
	}
	a.OpenUpdate()
}

// disconnectConfirm asks in place: what disconnecting means, 断开 or 算了.
// also are the computer's other connections, cut off with it.
func (a *App) disconnectConfirm(c *ui.Context, id, name, means string, also ...string) {
	t := a.T
	d := a.devState()
	ui.Column(c.Key("cut:"+id)).Gap(t.S2).Margin(t.S2, 0, 0, 0).Padding(t.S3).Radius(t.RadiusMD).Background(t.Bg).Children(func() {
		uiText(c, a.L.T("device.disconnect.ask", name)).FontSize(t.SM).FontWeight(800).LineHeight(1.4)
		a.note(c, a.L.T(means))
		ui.Row(c).Gap(t.S2).Children(func() {
			if a.buttonFor(c, a.L.T("device.disconnect.ok"), name, btnSecondary, t.ControlSM, t.Bg) {
				for _, x := range append(also, id) {
					a.send(protocol.DisconnectDeviceReq{T: "disconnect_device", Device: x})
				}
			}
			if a.button(c, a.L.T("device.disconnect.cancel"), btnText, t.ControlSM, t.Bg) {
				d.card.cutting = ""
			}
		})
		if d.card.cutFailed != "" {
			a.reasonLine(c, a.L.T("device.rename."+d.card.cutFailed))
		}
	})
}

// The one line to run when a computer can't be updated from here (D690, #280): its platform's
// Ducter installer, or the checkout's own update. Copyable, under the row's why.
const (
	updateLineSh  = "curl -fsSL https://ducter.ai/install.sh | sh"
	updateLinePs1 = `powershell -NoProfile -Command "irm https://ducter.ai/install.ps1 | iex"`
	updateLineGit = "git pull"
	// updateLineImage is for a Ducter in its container image (design/box.md).
	updateLineImage = "docker compose pull && docker compose up -d --force-recreate"
)

// winPlatform: a computer whose platform the home calls win32-… (D684).
func winPlatform(p string) bool { return strings.HasPrefix(strings.ToLower(p), "win") }

// imageWhy is why a container needs a new image: it always does, or (D1300) only this version asks for one.
func imageWhy(u *protocol.DeviceUpdate) string {
	if u.NewImage {
		return "devup.how.newimage"
	}
	return "devup.how.image"
}

// updateCannot is why a computer that is behind can't be updated from here, in one sentence.
func (a *App) updateCannot(dv *protocol.DeviceView) string {
	u := dv.Update
	switch u.How {
	case "app":
		return a.L.T("devup.how.app", a.deviceNameIn(dv))
	case "image":
		return a.L.T(imageWhy(u), a.deviceNameIn(dv))
	case "manual":
		return a.L.T("devup.how.manual", a.deviceNameIn(dv))
	case "source":
		// D690 (#280): a Windows worker from before this release reports source although it is a
		// compiled zip install; the installer line updates it and self-update works from then on.
		if winPlatform(dv.Platform) {
			return a.L.T("devup.how.manual", a.deviceNameIn(dv))
		}
		return a.L.T("devup.how.source")
	}
	return a.L.T("devup.how.away", a.deviceNameIn(dv))
}

// updateLine is the one line to run on that computer to update it by hand ("" when none helps).
func (a *App) updateLine(dv *protocol.DeviceView) string {
	u := dv.Update
	if u == nil {
		return ""
	}
	switch u.How {
	case "manual":
		if winPlatform(dv.Platform) {
			return updateLinePs1
		}
		return updateLineSh
	case "source":
		if winPlatform(dv.Platform) {
			return updateLinePs1
		}
		return updateLineGit
	case "image":
		return updateLineImage
	case "app":
		return updateLineSh
	}
	return ""
}

// updateFromHere: the one 更新 on About updates this computer (how self awake, or an app that asks
// its app from here). Batch C: such a row says its version only, never a second button.
func (a *App) updateFromHere(dv *protocol.DeviceView) bool {
	u := dv.Update
	if u == nil || !behind(dv) || dv.State != protocol.DeviceAwake {
		return false
	}
	return u.How == "self" || (u.How == "app" && u.FromHere)
}

// installerLine is one line to run on the computers that can't be updated from here, and their
// names (Batch C: one block under the group, never one per row).
type installerLine struct {
	line  string
	names []string
	// why is the key that says, once for all of them, why they can't be updated from here (all
	// behind for the same reason; "" otherwise, and each row says its own).
	why string
}

// installerLines groups the computers that need a hand by their exact line, in the list's order.
func (a *App) installerLines(shown []*protocol.DeviceView) []installerLine {
	var out []installerLine
	for _, dv := range shown {
		if !behind(dv) || a.updateFromHere(dv) || dv.Update.Nightly != nil { // nightly: its own row says it
			continue
		}
		line := a.updateLine(dv)
		if line == "" {
			continue
		}
		at := -1
		for i := range out {
			if out[i].line == line {
				at = i
				break
			}
		}
		if at < 0 {
			out = append(out, installerLine{line: line, names: []string{dv.Name}})
			continue
		}
		out[at].names = append(out[at].names, dv.Name)
	}
	for i := range out {
		out[i].why = a.sharedWhy(shown, out[i].names)
	}
	return out
}

// sharedWhy is the key that says why every one of names can't be updated from here, when the
// reason is the same for all (devup.how.{app,image,newimage,manual}.{one,many}): said once, with the line to run.
func (a *App) sharedWhy(shown []*protocol.DeviceView, names []string) string {
	if len(names) == 0 {
		return ""
	}
	in := map[string]bool{}
	for _, n := range names {
		in[n] = true
	}
	how := ""
	for _, dv := range shown {
		if !in[dv.Name] || dv.Update == nil {
			continue
		}
		h := dv.Update.How
		if h == "source" && winPlatform(dv.Platform) {
			h = "manual"
		}
		if h == "image" && dv.Update.NewImage {
			h = "newimage"
		}
		if h != "app" && h != "image" && h != "newimage" && h != "manual" {
			return ""
		}
		if how != "" && how != h {
			return ""
		}
		how = h
	}
	if how == "" {
		return ""
	}
	if len(names) == 1 {
		return "devup.how." + how + ".one"
	}
	return "devup.how." + how + ".many"
}

// versionDevices are the computers About's versions group lists: those the home says a version of.
func (a *App) versionDevices() []*protocol.DeviceView {
	var shown []*protocol.DeviceView
	for i := range a.S.Devices {
		if a.S.Devices[i].Update != nil || a.S.Devices[i].Version != "" {
			shown = append(shown, &a.S.Devices[i])
		}
	}
	return shown
}

// installerNames are the computers the versions group's one line to run names (the settings
// sweep: the hero doesn't say them a second time, as the web's notNowNotes filter).
func (a *App) installerNames() map[string]bool {
	out := map[string]bool{}
	for _, dv := range a.versionDevices() {
		if dv.Update != nil && dv.Update.Nightly != nil {
			out[dv.Name] = true // its own row says it
		}
	}
	for _, g := range a.installerLines(a.versionDevices()) {
		for _, n := range g.names {
			out[n] = true
		}
	}
	return out
}

// updateSection is Settings' list of every computer's Ducter version
// (D148 (9)): a self-contained group, so the Settings page can place it.
// It shows only when the server says versions. Built from shared pieces
// only (group, stateRow, toggleRow; the guard in update_guard_test.go):
// every state of a computer, Check now and its 在查… included, lives in
// that computer's row (D167); each row and the switch under a hairline, as
// every card's rows (D374).
func (a *App) updateSection(c *ui.Context) {
	shown := a.versionDevices()
	if len(shown) == 0 {
		return
	}
	// D500: no note: the title says what the card is (its note said it again).
	a.group(c, "versions", a.L.T("settings.versions.title"), "", func() {
		home := homeDevice(shown)
		lines := a.installerLines(shown)
		// D851: the computers behind for the same reason say it once, in their block, with
		// the line to run: each row keeps only 有新版本 (the why under every row was the same slab
		// twice, and the block's 在…上各运行一次 a third time).
		whyOnce := map[string]bool{}
		for _, g := range lines {
			if g.why != "" {
				for _, n := range g.names {
					whyOnce[n] = true
				}
			}
		}
		for _, dv := range shown {
			a.versionRow(c, dv, dv == home, whyOnce[dv.Name])
		}
		// Batch C: every computer the one 更新 can't reach shares one block under the rows, naming
		// them; two Macs behind the same way are the same line once, never the same slab twice.
		for i, g := range lines {
			key := "ver:run:" + strconv.Itoa(i)
			group := g
			a.rowBlock(c, key, func() {
				switch {
				case group.why != "":
					a.note(c, keepClauses(a.L.T(group.why, andList(a.L, group.names))))
				case len(group.names) == 1:
					a.note(c, a.L.T("upall.run.one", a.listWords(group.names)))
				default:
					a.note(c, a.L.T("upall.run.many", a.listWords(group.names)))
				}
				a.lendCopy(c, key, group.line, "line")
			})
		}
		if auto := a.S.Settings; auto != nil {
			v, ch := auto.AutoUpdate, false
			// D556: 检查更新 sits in this last row beside the switch, both about getting the new
			// version, so every version above ends on the card's one right edge.
			check := a.versionsCheck(c, home)
			a.explainedRow(c, "autoupdate", a.L.T("settings.versions.night"), keepClauses(a.nightNote(shown)), a.L.T("settings.versions.night.how"), func() {
				if check != nil {
					check()
				}
				ch = a.switchControl(c, "autoupdate", a.L.T("settings.versions.night"), &v)
			})
			if ch {
				a.send(protocol.SettingsSet{T: "settings_set", Patch: protocol.SettingsPatch{AutoUpdate: &v}})
			}
		}
	})
}

// versionRow is one computer in Settings' versions card: its name and what
// it is, with its one state under them: the update's step, 有新版本 x, or
// 已经是最新的 and when it was read; its version at the right end (D374:
// a row like every other, not a column of three at the right edge). 没更新成
// opens its why and the one next step under the row on a tap (D167). The
// home's 检查更新 is the card's last row's, beside the night switch (D556):
// every version ends on one right edge; with no switch it stays on the row.
func (a *App) versionRow(c *ui.Context, dv *protocol.DeviceView, home, whySaid bool) {
	u := dv.Update
	v := dv.Version
	if u != nil {
		v = firstNonEmpty(u.Current, v)
	}
	key := "ver:" + dv.ID
	open := a.open[key]
	failed := u != nil && u.Phase == "failed"
	// D337: this Mac's app says the one check and has the one button.
	current := u != nil && u.Latest != "" && u.Phase == "" && !behind(dv) && !(home && a.homeHere() == dv)
	// This Mac's row, home or worker, is itself the way to update it (D187); a remote Mac app
	// that can ask its app updates from here too (D690, #280: it was a dead end in Settings).
	act := a.updateFromHere(dv) || (behind(dv) && u.How == "app" && a.appOnThisMac(dv))
	// Batch C: the hero's one 更新 covers what it can reach from here; the row keeps only its version.
	covered := act && a.updateOfferWaiting()
	state := func() {
		if u == nil {
			return
		}
		switch {
		case u.Running():
			c.After(500e6)
			a.sideStatus(c, a.phaseLine(u), sideInk)
		case u.Phase == "done":
			a.sideStatus(c, a.phaseLine(u), sideDone)
		case failed:
			chev := 1
			if open {
				chev = 2
			}
			if a.sideLink(c, key, a.phaseLine(u), a.deviceName(dv), sideFailed, chev) {
				a.open[key] = !open
			}
		case behind(dv):
			// Batch C: a computer the hero's one 更新 reaches says its version only; one it can't
			// speaks (有新版本) because it differs.
			if !covered {
				a.sideStatus(c, a.L.T("devup.available", u.Latest), sideInk)
			}
		case current && home:
			// D399: said once, on the home's row; a computer that does tasks is current with it and
			// says nothing (three rows of the same words were a wall).
			words, _ := a.upToDate(u) // one phrase, 刚检查过，已是最新 (D296)
			if a.aboutSaysCurrent() {
				// D500: the pane's head already says every computer is current; the row says when it looked.
				words = a.L.T("settings.versions.looked.now")
				if at := store.ParseTime(u.CheckedAt); !at.IsZero() && a.Now().Sub(at) >= 2*time.Minute {
					words = a.L.T("settings.versions.looked", a.agoLong(u.CheckedAt))
				}
			}
			a.sideStatus(c, words, sideMuted)
		}
	}
	var action func()
	if home && a.S.Settings == nil {
		action = a.versionsCheck(c, dv)
	}
	retry := failed && open && u.Available && u.How == "self" && dv.State == protocol.DeviceAwake
	// A computer that is behind and can't be updated from here says why (D690, #280): never a dead
	// end that reads as if nothing were owed. Its one line to run is the group's single block.
	cant := behind(dv) && !act && !whySaid
	night := u != nil && u.Nightly != nil && !u.Running() && !failed
	var below func()
	if (act && !covered) || (failed && open) || cant || night {
		below = func() {
			if night {
				a.nightLine(c, dv)
				return
			}
			if cant {
				a.note(c, a.updateCannot(dv))
				return
			}
			if failed && open {
				a.reasonLine(c, a.updateReason(u.Reason))
				if u.Detail != "" {
					a.note(c, u.Detail)
				}
			}
			if (act && !covered) || retry {
				a.updateAction(c, dv)
			}
			if retry {
				a.triedLine(c, dv)
			}
		}
	}
	// Behind: the state says so in words (devup.available); no dot (D213).
	a.stateRow(c, key, a.deviceName(dv), a.versionSub(dv), state, v, action, below)
}

// versionsCheck is the versions card's 检查更新 for the home while it is current (在查… in its
// place while it asks), or nil: behind, running or failed, the home's row says what to do.
func (a *App) versionsCheck(c *ui.Context, dv *protocol.DeviceView) func() {
	if dv == nil {
		return nil
	}
	u := dv.Update
	if u == nil || u.Latest == "" || u.Phase != "" || behind(dv) || a.homeHere() == dv {
		return nil
	}
	return func() {
		d := a.devState()
		if d.card.checking {
			a.sideStatus(c, a.L.T("devup.checking"), sideMuted)
			return
		}
		if a.buttonFor(c, a.L.T("devup.checknow"), a.deviceName(dv), btnSecondary, a.T.ControlSM, a.T.Surface) {
			d.card.checking = true
			a.send(protocol.DeviceUpdateReq{T: "device_update", Device: dv.ID, Check: true})
		}
	}
}

// versionSub is a computer's line in the versions card: what it is to the
// partner, as a phrase under its name (D296), never "这台 Mac · Ducter 在这台上运行"
// under 这台 Mac.
func (a *App) versionSub(dv *protocol.DeviceView) string {
	if dv.Home {
		return a.L.T("list.state.home")
	}
	return a.L.T("settings.versions.worker")
}

// homeDevice is the home among the devices shown, or nil.
func homeDevice(ds []*protocol.DeviceView) *protocol.DeviceView {
	for _, d := range ds {
		if d.Home {
			return d
		}
	}
	return nil
}

// notesLink is 看看都改了什么 / See what changed under an offered update
// (D344): that version's full notes on the website. Opening them counts as
// read, so the partner doesn't say the update again that day.
func (a *App) notesLink(c *ui.Context, key, version string) {
	if version == "" {
		return
	}
	label := a.L.T("devup.notes")
	if a.quietLink(c, "notes:"+key, label, label+" "+version) {
		a.openLink(protocol.ChangelogURL(version))
		a.send(protocol.NotesSeenReq{T: "notes_seen", Version: version, TZ: localZone()})
	}
}

// notesIf: what is new in this window's language, only while it is still
// news (not again after a failure). Never the other language's (D172).
func (a *App) notesIf(ok bool, u *protocol.DeviceUpdate) []string {
	if !ok || u == nil {
		return nil
	}
	return u.NotesBy[string(a.L.Lang)]
}

// nightNote: when the computers update by themselves, in the person's own quiet hours when they
// set some (D399: never "3 to 5 am if none are set" to someone who set 23:00 to 08:00). D690
// (#280): the night's plan covers only the computers that update themselves (how "self"); the
// switch says which ones it covers, so it never reads as "everything". Off, there is no night
// plan to describe: it says what off means, a new version waits for 更新 (Settings P3).
func (a *App) nightNote(shown []*protocol.DeviceView) string {
	if st := a.S.Settings; st == nil || !st.AutoUpdate {
		return a.L.T("settings.versions.night.off") + a.nightApart(shown)
	}
	var covered, others []string
	for _, dv := range shown {
		if dv.Update != nil && dv.Update.Nightly != nil {
			continue
		}
		if dv.Update != nil && dv.Update.How == "self" {
			covered = append(covered, dv.Name)
		} else {
			others = append(others, dv.Name)
		}
	}
	apart := a.nightApart(shown)
	if len(covered) == 0 && apart != "" {
		return strings.TrimSpace(apart)
	}
	if len(covered) == 0 {
		return a.L.T("settings.versions.night.none")
	}
	named := a.listWords(covered)
	var tail string
	if len(others) > 0 {
		key := "settings.versions.night.others"
		if len(others) == 1 {
			key = "settings.versions.night.other1"
		}
		tail = a.L.T(key, a.listWords(others))
	}
	if st := a.S.Settings; st != nil && st.Quiet != nil && st.Quiet.Start != "" {
		return a.L.T("settings.versions.night.quiet", st.Quiet.Start, st.Quiet.End, named) + tail + apart
	}
	return a.L.T("settings.versions.night.note", named) + tail + apart
}

// nightApart names the containers with an updater of their own: not this switch's.
func (a *App) nightApart(shown []*protocol.DeviceView) string {
	var own []string
	for _, dv := range shown {
		if dv.Update != nil && dv.Update.Nightly != nil {
			own = append(own, dv.Name)
		}
	}
	if len(own) == 0 {
		return ""
	}
	return a.L.T("settings.versions.night.apart", a.listWords(own))
}
