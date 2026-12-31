package hints

import (
	"slices"
	"time"
)

// SeenSince is when this Mac started keeping track of new results (D244),
// set the first time it is asked: a finish before it is never new.
func (l *Local) SeenSince(now time.Time) string {
	if l == nil {
		return ""
	}
	if l.st.SeenSince == "" {
		l.st.SeenSince = now.UTC().Format(time.RFC3339Nano)
		l.save()
	}
	return l.st.SeenSince
}

// SeenAt is the task's card time when it was last open on this Mac.
func (l *Local) SeenAt(taskID string) string {
	if l == nil {
		return ""
	}
	return l.st.Seen[taskID]
}

// MarkSeen remembers the task's card time as seen; keep says which tasks
// are still around, so the rest are forgotten once there are many.
func (l *Local) MarkSeen(taskID, at string, keep func(string) bool) {
	if l == nil || at == "" || l.st.Seen[taskID] == at {
		return
	}
	if l.st.Seen == nil {
		l.st.Seen = map[string]string{}
	}
	l.st.Seen[taskID] = at
	if keep != nil && len(l.st.Seen) > 300 {
		for id := range l.st.Seen {
			if !keep(id) {
				delete(l.st.Seen, id)
			}
		}
	}
	l.save()
}

// Folded says whether the By project group is folded on this Mac.
func (l *Local) Folded(group string) bool {
	if l == nil {
		return false
	}
	for _, g := range l.st.Folded {
		if g == group {
			return true
		}
	}
	return false
}

// SetFolded folds or unfolds a By project group.
func (l *Local) SetFolded(group string, on bool) {
	if l == nil {
		return
	}
	var out []string
	for _, g := range l.st.Folded {
		if g != group {
			out = append(out, g)
		}
	}
	if on {
		out = append(out, group)
	}
	l.st.Folded = out
	l.save()
}

// BenchWidth is the workbench's dragged width, or 0.
func (l *Local) BenchWidth() float32 {
	if l == nil {
		return 0
	}
	return l.st.BenchWidth
}

// SidebarWidth is the sidebar's dragged width, or 0 (D1026).
func (l *Local) SidebarWidth() float32 {
	if l == nil {
		return 0
	}
	return l.st.SidebarWidth
}

// SetSidebarWidth keeps the sidebar's width; 0 goes back to the window's own.
func (l *Local) SetSidebarWidth(w float32) {
	if l == nil || l.st.SidebarWidth == w {
		return
	}
	l.st.SidebarWidth = w
}

// SaveWidths writes the panes' widths down: setting one doesn't, as an edge being dragged sets it many
// times a second (D1244).
func (l *Local) SaveWidths() {
	if l != nil {
		l.save()
	}
}

// SetBenchWidth keeps the workbench's width.
func (l *Local) SetBenchWidth(w float32) {
	if l == nil {
		return
	}
	l.st.BenchWidth = w
}

// BoardCompact says whether All tasks shows one line a task on this Mac (D1154). It is kept where
// 列表 / List was kept (D662), so a Mac that looked at Tasks as a list opens on the compact form.
func (l *Local) BoardCompact() bool { return l != nil && l.st.BoardMode == "list" }

// SetBoardCompact keeps it.
func (l *Local) SetBoardCompact(on bool) {
	m := ""
	if on {
		m = "list"
	}
	if l == nil || l.st.BoardMode == m {
		return
	}
	l.st.BoardMode = m
	l.save()
}

// BoardByProject says whether All tasks stands by project rather than by state (D1154).
func (l *Local) BoardByProject() bool { return l != nil && l.st.BoardBy == "project" }

// SetBoardByProject keeps it.
func (l *Local) SetBoardByProject(on bool) {
	by := ""
	if on {
		by = "project"
	}
	if l == nil || l.st.BoardBy == by {
		return
	}
	l.st.BoardBy = by
	l.save()
}

// TakeFocusMode says, once, that this Mac last looked at Tasks in 专注 / Focus, before it went (D1154).
func (l *Local) TakeFocusMode() bool {
	if l == nil || l.st.BoardMode != "focus" {
		return false
	}
	l.st.BoardMode = ""
	l.save()
	return true
}

// BgTrayShut says whether the opened task's background tray is folded (D521).
func (l *Local) BgTrayShut() bool { return l != nil && l.st.BgTray == "shut" }

// SetBgTrayShut keeps whether the background tray is folded.
func (l *Local) SetBgTrayShut(shut bool) {
	if l == nil {
		return
	}
	l.st.BgTray = ""
	if shut {
		l.st.BgTray = "shut"
	}
	l.save()
}

// ScreensBoth says whether the Phone page shows its screens side by side.
func (l *Local) ScreensBoth() bool { return l != nil && l.st.Screens == "both" }

// SetScreensBoth keeps the Phone page's choice.
func (l *Local) SetScreensBoth(on bool) {
	if l == nil {
		return
	}
	l.st.Screens = ""
	if on {
		l.st.Screens = "both"
	}
	l.save()
}

// FocusLast is what was last open in Tasks: a layout or a task alone ("group:<id>", "task:<id>").
func (l *Local) FocusLast() string {
	if l == nil {
		return ""
	}
	return l.st.FocusLast
}

// FocusRecent are the tasks opened on this Mac, newest last (each column's front tab).
func (l *Local) FocusRecent() []string {
	if l == nil {
		return nil
	}
	return l.st.FocusRecent
}

// focusRecentMax is how many tasks FocusRecent keeps.
const focusRecentMax = 60

// SetFocusFront keeps the layout and the tab in front.
func (l *Local) SetFocusFront(desk, task string) {
	if l == nil {
		return
	}
	n := len(l.st.FocusRecent)
	if l.st.FocusLast == desk && n > 0 && l.st.FocusRecent[n-1] == task {
		return
	}
	kept := make([]string, 0, n+1)
	for _, id := range l.st.FocusRecent {
		if id != task {
			kept = append(kept, id)
		}
	}
	kept = append(kept, task)
	if len(kept) > focusRecentMax {
		kept = kept[len(kept)-focusRecentMax:]
	}
	l.st.FocusLast, l.st.FocusRecent = desk, kept
	l.save()
}

// listShutMax bounds how many put-away lists this Mac remembers.
const listShutMax = 200

// ListShut says the person put this task's list away on this Mac.
func (l *Local) ListShut(task string) bool { return l != nil && slices.Contains(l.st.ListShut, task) }

// SetListShut keeps it.
func (l *Local) SetListShut(task string, on bool) {
	if l == nil || l.ListShut(task) == on {
		return
	}
	if on {
		l.st.ListShut = append(l.st.ListShut, task)
		if n := len(l.st.ListShut); n > listShutMax {
			l.st.ListShut = slices.Clone(l.st.ListShut[n-listShutMax:])
		}
	} else {
		l.st.ListShut = slices.DeleteFunc(l.st.ListShut, func(id string) bool { return id == task })
	}
	l.save()
}

// BoardLand says whether All tasks shows the map on this Mac (D1288): off until the person turns it on.
func (l *Local) BoardLand() bool { return l != nil && l.st.BoardLand }

// SetBoardLand keeps it.
func (l *Local) SetBoardLand(on bool) {
	if l == nil || l.st.BoardLand == on {
		return
	}
	l.st.BoardLand = on
	l.save()
}
