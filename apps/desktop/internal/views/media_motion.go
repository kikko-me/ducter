package views

import (
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D286: the picture viewer's motion on the Mac (the web's Viewer, the same
// rules): the picture grows out of the tile it was opened from and shrinks
// back into it on closing; the pictures stand on a strip (D1243), the next one just
// out of view; a pinch, ⌘ and the wheel, or a mouse's wheel
// zoom it where the pointer is, and a two-finger scroll pans it when it is
// zoomed or steps through the pictures when it isn't. Under reduced motion
// it simply shows, and only fades.

// stageGuess is the picture's box before it is laid out once: the window
// less the bars and the arrows around it.
func (a *App) stageGuess(w, h float32) ui.Rect {
	t := a.T
	top := t.S4 + t.S2 + t.ControlMD
	bottom := t.S3 + t.S5 + t.ControlSM + t.ControlMD + t.S2
	side := t.S5 + t.ControlLG + t.S3
	return ui.Rect{X: side, Y: top + t.S2, W: max(1, w-2*side), H: max(1, h-top-bottom-2*t.S2)}
}

// viewerFit is the picture's box after a quarter turn (D842): the element's own width and
// height before the rotation, and the rotated picture's bounding box in the view.
func viewerFit(ref protocol.MediaRef, box ui.Rect, rot float32) (elW, elH, bboxW, bboxH float32) {
	w, h := float32(ref.W), float32(ref.H)
	if w <= 0 || h <= 0 {
		w, h = box.W, box.H
	}
	if rot == 90 || rot == 270 {
		w, h = h, w
	}
	s := min(box.W/w, box.H/h)
	bboxW, bboxH = w*s, h*s
	if rot == 90 || rot == 270 {
		return bboxH, bboxW, bboxW, bboxH
	}
	return bboxW, bboxH, bboxW, bboxH
}

// fitPic is the rect a picture of w × h takes when it fits box (Contain).
func fitPic(w, h int, box ui.Rect) ui.Rect {
	if w <= 0 || h <= 0 {
		return box
	}
	s := min(box.W/float32(w), box.H/float32(h))
	fw, fh := float32(w)*s, float32(h)*s
	return ui.Rect{X: box.X + (box.W-fw)/2, Y: box.Y + (box.H-fh)/2, W: fw, H: fh}
}

// tilePoseFor is the pose that lays the fitted picture over its tile: moved
// to the tile's centre and scaled to cover it.
func tilePoseFor(tile, box ui.Rect, ref protocol.MediaRef) ui.Pose {
	f := fitPic(ref.W, ref.H, box)
	s := max(tile.W/max(1, f.W), tile.H/max(1, f.H))
	return ui.Pose{X: tile.X + tile.W/2 - (box.X + box.W/2), Y: tile.Y + tile.H/2 - (box.Y + box.H/2), Scale: max(0.05, s)}
}

// viewerHand takes the pinches, drags and scrolls over the picture's stage (the box the picture
// sits in, never the posed picture): its points are the view's, so a pan follows the pointer one
// to one at any zoom, and a drag anywhere on the stage moves a picture larger than the view. At the
// fit a press is left to the picture, which carries the file out to Finder and zooms on a double
// click; the navigator, inside the stage, keeps its own drags.
func (a *App) viewerHand(c *ui.Context, v *viewerState, box ui.Element) {
	box.HandleInput(func(ev ui.InputEvent) bool {
		now := a.Now()
		switch ev.Kind {
		case ui.InputZoom:
			v.touch(now)
			v.zoomTo(v.scale*ev.Scale, ev.X, ev.Y)
			return true
		case ui.InputScroll:
			v.touch(now)
			if ev.Mods&ui.Cmd != 0 || !ev.Precise {
				// ⌘ and the wheel, or a mouse's wheel: zoom.
				f := float32(1.25)
				if ev.DY > 0 {
					f = 0.8
				}
				v.zoomTo(v.scale*f, ev.X, ev.Y)
				return true
			}
			if v.pans() {
				v.panBy(-ev.DX, -ev.DY)
				return true
			}
			// At the fit a sideways two-finger swipe pulls the strip under the fingers (D1243); its
			// momentum is them letting go.
			if ev.Momentum {
				if v.swiping {
					v.letGo()
				}
				return true
			}
			if v.count() < 2 || !v.swiping && abs32(ev.DY) >= abs32(ev.DX) {
				return true
			}
			if ms := float32(now.Sub(v.scrollAt).Milliseconds()); v.swiping && ms > 0 {
				v.speed = v.speed*0.6 + ev.DX/ms*0.4
			} else if !v.swiping {
				v.speed = 0
			}
			v.swiping, v.scrollAt, v.settleAt = true, now, time.Time{}
			dx := ev.DX
			if v.i == 0 && v.slide-dx > 0 || v.i == v.count()-1 && v.slide-dx < 0 {
				dx *= 0.3 // an end gives a little
			}
			v.slide -= dx
			return true
		case ui.InputPointerDown:
			v.touch(now)
			v.lastX, v.lastY = ev.X, ev.Y
			v.downX, v.downY, v.moved, v.clicks = ev.X, ev.Y, 0, ev.Clicks
			if ev.Button != 0 || !v.pans() && v.onPicture(ev.X, ev.Y) {
				return false
			}
			v.pressed, v.dragging = true, v.pans()
			return true
		case ui.InputPointerMove:
			v.touch(now)
			if v.pressed {
				v.moved = max(v.moved, abs32(ev.X-v.downX)+abs32(ev.Y-v.downY))
			}
			if v.dragging {
				v.panBy(ev.X-v.lastX, ev.Y-v.lastY)
				v.lastX, v.lastY = ev.X, ev.Y
				return true
			}
			v.lastX, v.lastY = ev.X, ev.Y
		case ui.InputPointerUp:
			taken := v.pressed
			v.pressed, v.dragging = false, false
			// A click, not a drag, with the picture larger than the view or beside it: smaller.
			if taken && !ev.Canceled && v.moved < 4 && v.clicks < 2 {
				v.bareClick = true
			}
			return taken
		}
		return false
	})
	switch {
	case v.dragging:
		box.Cursor(ui.CursorGrabbing)
	case v.pans():
		box.Cursor(ui.CursorGrab)
	}
}

// viewerPose poses the picture: its zoom, pan and turn, growing out of its tile and back.
func (a *App) viewerPose(c *ui.Context, v *viewerState, ref protocol.MediaRef, img ui.Element, box ui.Rect, bboxW, bboxH float32) {
	t := a.T
	still := c.Preferences().ReduceMotion
	if v.pans() {
		if v.dragging {
			img.Cursor(ui.CursorGrabbing)
		} else {
			img.Cursor(ui.CursorGrab)
		}
	} else {
		img.Cursor(ui.CursorZoomIn)
	}
	p := ui.Pose{Scale: v.scale, X: v.panX + v.slide, Y: v.panY, Rotate: v.rot}
	if !v.closing.IsZero() {
		if r, ok := a.med().tileAt[ref.ID]; ok && r.W > 0 && !still {
			p = tilePoseFor(r, box, ref)
			p.Rotate = 0
		} else {
			p = ui.Pose{Scale: 0.94, Fade: 1}
		}
	}
	if still {
		img.AnimatePose(p, ui.Animation{})
		v.from = ui.Rect{}
		return
	}
	entered := ui.Local(img, "entered", func() bool { return false })
	if !*entered {
		*entered = true
		switch {
		case v.from.W > 0:
			img.AnimatePose(tilePoseFor(v.from, box, ref), t.Snappy)
		default:
			img.AnimatePose(ui.Pose{Scale: 0.96, Fade: 1}, t.Snappy)
		}
		v.from = ui.Rect{}
		c.Invalidate()
		return
	}
	if v.dragging || v.swiping {
		// Under the hand the picture follows the pointer at once; it glides only for the tools.
		img.AnimatePose(p, underHand)
		return
	}
	img.AnimatePose(p, t.Snappy)
}

// underHand moves at once. (The zero ui.Animation is a spring: a picture dragged with it trailed the
// pointer.)
var underHand = ui.Animation{Duration: 1}

// viewerBeside poses a picture next to the one shown: a pitch away on the strip, under the fingers
// while they pull it.
func (a *App) viewerBeside(v *viewerState, img ui.Element, d int) {
	p := ui.Pose{X: float32(d)*v.pitch + v.slide}
	entered := ui.Local(img, "entered", func() bool { return false })
	if !*entered || v.swiping {
		*entered = true
		img.AnimatePose(p, underHand)
		return
	}
	img.AnimatePose(p, a.T.Snappy)
}
