package views

import "github.com/egoist/mygo/ui"

// landSpot is what can be pressed over a house, a place or a mill of the map
// (D1288): the drawing under it is the control, so it has a name, the keyboard
// and the hand, and draws nothing of its own.
func (a *App) landSpot(c *ui.Context, key, name string, at ui.Rect) ui.Element {
	return ui.Box(c.Key(key)).Absolute().Left(at.X).Top(at.Y).Size(at.W, at.H).Radius(a.T.RadiusSM).
		Role(ui.RoleButton).Label(name).Cursor(ui.CursorPointer).Focusable()
}
