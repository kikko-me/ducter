package views

import (
	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// D157 (design/where.md §6.3): New task's computer appears only when there
// is a real choice: No folder with two or more computers, or a repo that is
// on two. It is a part of the Where chip ("不用文件夹 · hel ▾"), opening 在哪台
// 电脑上做 / On which computer. Who lists the agents on that computer, then
// the ones that can only on another, tagged 在 {device} 上; picking one
// moves the computer (or, for a folder, the folder: D202) with it.

// ntSuggested is the computer the ranking puts first for this place: where
// the best agent that can start now is; else the home.
func (a *App) ntSuggested(cands []protocol.Candidate) string {
	for _, cd := range cands {
		if cd.Blocked == "" && cd.Waits == "" && cd.Device != "" {
			return cd.Device
		}
	}
	for _, d := range a.computers() {
		if d.Home {
			return d.ID
		}
	}
	return ""
}

// ntComputer is the computer the card starts the task on (a device id): a
// folder's own (D202); else the user's pick, else the suggested one.
func (a *App) ntComputer(cands []protocol.Candidate) string {
	if p := a.chosenPlace(a.newTaskPlaces()).Place; p.Kind == "repo" || p.Kind == "folder" {
		if id := a.placeComputer(p); id != "" {
			return id
		}
	}
	if a.nt.computer != "" && a.computerOf(a.nt.computer) != nil {
		return a.nt.computer
	}
	// D1266: the computer their words name, which has no copy of what they are about.
	if r := a.nt.read; r != nil && a.nt.placeKey == "" && r.Place.Kind == "none" && r.Place.Device != "" {
		if d := a.computerOf(r.Place.Device); d != nil {
			return d.ID
		}
	}
	return a.ntSuggested(cands)
}

// ntWho is who the card offers, one row per agent: those that can on the
// chosen computer, then each agent that can't there but can on another
// (elsewhere: its best row there, with the computer it is on; for a folder
// that row comes "elsewhere"-blocked from core, D202), then the ones that
// can't anywhere, greyed with why.
func ntWho(cands []protocol.Candidate, comp string) (rows []protocol.Candidate, elsewhere map[string]bool) {
	elsewhere = map[string]bool{}
	firsts := firstPerAgent(cands)
	can := map[string]bool{}
	var here, blocked, away []protocol.Candidate
	for _, cd := range firsts {
		if cd.Device != comp {
			continue
		}
		if cd.Blocked == "" {
			here = append(here, cd)
			can[cd.Harness] = true
		} else {
			blocked = append(blocked, cd)
		}
	}
	moved := map[string]bool{}
	for _, cd := range firsts {
		if cd.Device == comp || can[cd.Harness] || moved[cd.Harness] || (cd.Blocked != "" && cd.Blocked != "elsewhere") {
			continue
		}
		moved[cd.Harness] = true
		away = append(away, cd)
		elsewhere[ntKey(cd)] = true
	}
	rows = append(here, away...)
	for _, cd := range blocked {
		if !moved[cd.Harness] {
			rows = append(rows, cd)
		}
	}
	return rows, elsewhere
}

// computerSetsApart is what sets a computer apart, in a few words.
func (a *App) computerSetsApart(d *protocol.DeviceView) string {
	switch d.State {
	case protocol.DeviceAsleep:
		return a.L.T("newtask.computer.asleep")
	case protocol.DeviceUnreachable:
		return a.L.T("newtask.computer.away")
	}
	if d.AlwaysOn {
		return a.L.T("newtask.computer.always_on")
	}
	for _, ab := range d.Abilities {
		if ab.ID == protocol.AbilityWeb && ab.Where == protocol.WhereChrome {
			return a.L.T("newtask.computer.mac")
		}
	}
	return ""
}

// computerList is 在哪台电脑上做 / On which computer: one row per computer
// with its picture, its name, what sets it apart, the suggested one marked;
// one that can't be reached greyed.
func (a *App) computerList(c *ui.Context, anchor ui.Element, cands []protocol.Candidate, only map[string]bool) {
	t := a.T
	nt := &a.nt
	cur := a.ntComputer(cands)
	sug := a.ntSuggested(cands)
	chosen := a.chosenPlace(a.newTaskPlaces())
	repo := chosen.Place.Kind == "repo"
	if repo {
		sug = ""
	}
	a.listPanel(c, anchor, &nt.computerOpen, a.L.T("newtask.computer"), 340, func() {
		for _, d := range a.computers() {
			d := d
			if only != nil && !only[d.ID] {
				continue
			}
			away := d.State == protocol.DeviceUnreachable
			line := a.computerSetsApart(&d)
			if no := a.computerNo(&d, chosen); no != "" {
				line, away = no, true
			} else if repo && !away && a.placeComputer(chosen.Place) != d.ID && a.ntCopyOn(d.ID, chosen) == nil {
				line = a.L.T("newtask.computer.clone")
			}
			if a.menuRow(c, "nt-comp:"+d.ID, d.Name, d.ID == cur, away, func() {
				if bmp := theme.Clay(deviceArt(&d)); bmp != nil {
					ui.Image(c, bmp).Size(40, 32).Shrink(0)
				}
				ui.Column(c).Grow(1).MinWidth(0).Gap(1).Children(func() {
					uiText(c, d.Name).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).SingleLine()
					if line != "" {
						uiText(c, line).FontSize(t.XS).TextColor(t.InkMuted).SingleLine()
					}
				})
				if d.ID == sug {
					a.suggestedTag(c)
				}
			}) {
				a.pickComputer(d.ID)
				if !repo && d.ID == sug {
					nt.computer = ""
				}
			}
		}
	})
}

// ntDevice is the place's device for the chosen computer ("local" for the home).
func (a *App) ntDevice(id string) string {
	if d := a.computerOf(id); d != nil && !d.Home {
		return d.Name
	}
	return "local"
}
