package views

// D456 (design/sessions.md "Keys"): every key in one place, and the opened
// task's place among what is on hand. 键盘 / Keyboard (⌘/) lists the keys by
// where they work, the same rows as the web's apps/web/src/keymap.tsx; the
// task's bar carries ‹ 3 / 9 › with the steps to the task before and after
// (⌘⇧[ ⌘⇧]); ⌃1–⌃9 open the first nine things pinned (D1154).

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	keycaps "github.com/wey-gu/ducter/apps/desktop/internal/keys"
)

// keymapRow is one key: its words' key and the keys ("\r" is Return, drawn).
type keymapRow struct{ words, keys string }

// keymap is the list by where the keys work (the web's KEYMAP, row for row).
var keymap = []struct {
	group string
	rows  []keymapRow
}{
	{"keys.g.any", []keymapRow{
		{"keys.find", "⌘K"}, {"keys.compose", "⌘L"}, {"keys.new", "⌘N"}, {"keys.conv", "⌘1"}, {"keys.onhand", "⌘2"}, {"keys.devices", "⌘3"},
		{"keys.past", "⌘Y"}, {"keys.settings", "⌘,"}, {"keys.nth", "⌃1–⌃9"}, {"keys.partner", "⌥⌘1–⌥⌘8"}, {"keys.up", "esc"}, {"keys.this", "⌘/"}, {"keys.density", "⌘⇧D"},
	}},
	{"keys.g.task", []keymapRow{{"keys.walk", "⌘⇧[ ⌘⇧]"}, {"keys.cols", "⌃Tab"}, {"keys.beside", "⌘\\"}, {"keys.bench", "⌥⌘B"}, {"keys.pause", "⌘."}}},
	// D1285: the changes page.
	{"keys.g.changes", []keymapRow{{"keys.ch.line", "\x1e \x1f"}, {"keys.ch.file", "n p"}, {"keys.ch.note", "\r"}, {"keys.ch.edit", "e"}, {"keys.ch.send", "⌘\r"}}},
	{"keys.g.list", []keymapRow{
		{"keys.list.walk", "j k \x1e \x1f"}, {"keys.list.open", "\r"}, {"keys.list.pick", "x"}, {"keys.list.extend", "⇧\x1e ⇧\x1f"}, {"keys.list.all", "⌘A"},
		{"keys.list.find", "/"}, {"keys.list.project", "g p"}, {"keys.list.state", "g s"}, {"keys.list.end", "e"}, {"keys.list.pause", "p"},
		{"keys.list.move", "m"}, {"keys.list.agent", "a"}, {"keys.list.drop", "⌘delete"}, {"keys.list.help", "?"},
	}},
	// D966: 在任务栏里 / In the sidebar.
	{"sidebar.keys", []keymapRow{
		{"keys.sb.next", "⌘J"}, {"keys.sb.answer", "\x1d \r"}, {"keys.sb.pin", "⇧P"}, {"keys.sb.group", "⇧G"}, {"keys.sb.todo", "⇧T"}, {"keys.sb.move", "⌥\x1e ⌥\x1f"}, {"keys.sb.toggle", "⌃⌘S"},
	}},
	{"keys.g.find", []keymapRow{
		{"keys.rows", "⌃N ⌃P"}, {"keys.open", "\r"}, {"keys.continue", "⌘\r"}, {"keys.redo", "⌥\r"}, {"keys.seed", "⇧⌘\r"},
	}},
}

// taskKeys: ⌘. pauses the opened task; ⌃1–⌃9 open the nth thing pinned (a group is its layout); ⌘/ shows or hides the keys.
func (a *App) taskKeys(c *ui.Context) {
	if c.Shortcut(ui.Cmd, ui.KeySlash) {
		a.keysOpen = !a.keysOpen
		return
	}
	// D677: ⌘L puts the keyboard in the message box of what is open (the
	// menu's 去输入框 item carries the key; this is the same for the view).
	if c.Shortcut(ui.Cmd, ui.KeyL) {
		a.FocusComposer()
		return
	}
	// D1276: pause is ⌘. and the button; Esc only ever goes back.
	if task := a.S.Task(a.TaskID); a.Route == RouteTask && a.pausable(task) && c.Shortcut(ui.Cmd, ui.KeyPeriod) {
		a.TaskAction(task.ID, "interrupt")
		return
	}
	nums := []ui.Key{ui.Key1, ui.Key2, ui.Key3, ui.Key4, ui.Key5, ui.Key6, ui.Key7, ui.Key8, ui.Key9}
	for i, k := range nums {
		if c.Shortcut(nthMods(), k) {
			a.openPinned(c, i+1)
			return
		}
	}
}

// openPinned opens the nth thing pinned, as its row does.
func (a *App) openPinned(c *ui.Context, n int) {
	for _, p := range a.sidebarParts(a.S.Board()) {
		for _, it := range p.rows {
			if it.nth == n {
				a.sbOpen(c, it)
				return
			}
		}
	}
}

// taskNav is ‹ › in the task's bar while On hand's rail is not beside it:
// the steps to the task before and after, each tooltip naming that task
// (D679: the count said nothing about what comes next). Its place
// among them is its spoken name. Nothing when it is alone.
func (a *App) taskNav(c *ui.Context, id string) {
	t := a.T
	prev, next, at, of := a.neighbours(id)
	if at == 0 || of < 2 {
		return
	}
	ui.Row(c.Key("tv-nav")).Height(t.ControlSM).Padding(0, 2).Gap(2).Radius(t.ControlSM / 2).Background(t.SurfaceSunken).AlignItems(ui.Center).Shrink(0).
		Role(ui.RoleGroup).Label(a.L.T("tv.pos", at, of)).Children(func() {
		step := func(key string, by int, to, label, keys string) {
			can := to != ""
			tip := label
			if can {
				tip = a.L.T(map[int]string{-1: "tv.prev.to", 1: "tv.next.to"}[by], a.neighbourTitle(to))
			}
			b := ui.Box(c.Key(key)).Size(28, 28).Radius(14).Shrink(0).Role(ui.RoleButton).Label(tip).Tooltip(tip + " (" + keycaps.Hint(keys) + ")")
			ink := t.InkSoft
			if !can {
				ink = t.InkMuted.Alpha(0.4)
			} else {
				b.Cursor(ui.CursorPointer).Focusable()
				if b.Hovered() {
					b.Background(t.Surface)
					ink = t.Ink
				}
			}
			b.Draw(func(p *ui.Painter, r ui.Rect) {
				cx, cy := r.X+r.W/2, r.Y+r.H/2
				var m ui.Path
				d := float32(by)
				m.MoveTo(cx-1.5*d, cy-3.5)
				m.LineTo(cx+2*d, cy)
				m.LineTo(cx-1.5*d, cy+3.5)
				p.StrokePath(&m, 1.8, ink)
			})
			if can && b.Clicked() {
				a.WalkTask(by)
			}
		}
		step("prev", -1, prev, a.L.T("tv.prev"), "⌘⇧[")
		step("next", 1, next, a.L.T("tv.next"), "⌘⇧]")
	})
}

// keysSheet is 键盘 / Keyboard while it shows: every key, by where it works.
func (a *App) keysSheet(c *ui.Context) {
	if !a.keysOpen {
		return
	}
	t := a.T
	w, h := c.Size()
	groups := keymap
	if a.Route == RouteOnHand && a.oneLine() {
		// D702: opened from the compact rows, their own keys come first: that is what ? is asking.
		groups = append([]struct {
			group string
			rows  []keymapRow
		}{}, groups...)
		for i, g := range groups {
			if g.group == "keys.g.list" && i > 0 {
				copy(groups[1:i+1], groups[0:i])
				groups[0] = g
				break
			}
		}
	}
	a.dialogBase(c, &a.keysOpen, func(back, panel ui.Element) {
		back.Background(t.Scrim)
		if c.Shortcut(0, ui.KeyEscape) || c.Shortcut(ui.Cmd, ui.KeySlash) {
			a.keysOpen = false
			return
		}
		panel.Width(min(w-2*t.S6, 520)).MaxHeight(sheetBack(c, back, h)).Radius(t.RadiusXL).Background(t.Surface).
			Shadow(0, t.Floating.Y, t.Floating.Blur, 0, t.Floating.Color).Label(a.L.T("keys.title"))
		ui.Scroll(c.Key("keys-scroll")).MaxHeight(max(200, h-160)).Children(func() {
			ui.Column(c.Key("keys")).Padding(t.S5, t.S6).Gap(t.S1).Children(func() {
				uiText(c.Key("title"), a.L.T("keys.title")).Font(t.Display).FontSize(t.XL).FontWeight(700).TextColor(t.Ink)
				for _, g := range groups {
					uiText(c.Key("g:"+g.group), a.L.T(g.group)).FontSize(t.XS).FontWeight(700).TextColor(t.InkMuted).Padding(t.S4, 0, t.S1, 0)
					for _, r := range g.rows {
						ui.Row(c.Key("r:" + g.group + ":" + r.words)).Height(36).Gap(t.S4).AlignItems(ui.Center).Children(func() {
							uiText(c.Key("w"), a.L.T(r.words)).FontSize(t.SM).TextColor(t.Ink).Grow(1).Shrink(1).MinWidth(0).SingleLine()
							ui.Row(c.Key("k")).Gap(4).Shrink(0).Children(func() {
								for i, k := range strings.Split(keycaps.Hint(r.keys), " ") {
									a.keycap(c, fmt.Sprint(i), k)
								}
							})
						})
					}
				}
				uiText(c.Key("loose"), a.L.T("keys.loose")).FontSize(t.SM).TextColor(t.InkMuted).Padding(t.S4, 0, 0, 0)
			})
		})
	})
}

// FocusComposer (D677, ⌘L) puts the keyboard in the message box shown: the
// task's composer on a task, the conversation's on the conversation.
func (a *App) FocusComposer() {
	if a.Route == RouteTask || a.Route == RouteConversation {
		a.focusComposer = true
	}
}
