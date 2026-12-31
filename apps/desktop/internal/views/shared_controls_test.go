package views

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"sort"
	"strings"
	"testing"
)

// The author's rule (D161): cards and settings use only the shared
// controls. A control (a button, a switch, a choice, a ⋯) is drawn by one
// of the functions below and nowhere else; design/ui.md "Shared controls"
// lists them. A new control is added there and here, never inline.
var sharedControls = map[string]bool{
	// the button family (components.go, quiet.go)
	"buttonFor": true, "buttonForState": true, "busyButton": true, "iconButton": true, "iconButtonTip": true, "navButton": true, "barFact": true, "quietButton": true, "quietLink": true,
	// switches, choices and rows (shared.go, partner.go, settings.go)
	"switchControl": true, "switchControlDisabled": true, "choices": true, "selectRow": true, "disclosureRow": true, "linkRow": true, "stackFold": true, "goRow": true,
	"markRow": true, "listLineRow": true, "pageLine": true, // big work: a thing on its list, the line on top of its talk (shared.go), a line of the page (components.go)
	"dangerText": true, "moreButton": true, "railTab": true, "sideLink": true,
	"factPill":    true, // D544: a task in rounds' line under the bar (shared.go)
	"partnerChip": true, // D486, D972: who passed the person's words on, who has them now (shared.go)
	// the D161 pieces: the renamable name, coins, chips, the list's rows
	"cardName": true, "coinTile": true, "socketTile": true, "abilityChip": true, "listRow": true, "trayToken": true,
	// D166: an app a source can read, on the accounts card
	"appTile": true,
	// D545: the other partners' faces with what waits in them, the way back to a hidden list
	"othersStack": true,
	// D565: a partner's figure: the 3 × 2 picker and the six met when one is made (figures.go)
	"figurePick": true, "meetStage": true,
	// D802: the looks as tiles, each its own window in miniature, the one in use ringed
	"lookTiles": true,
	// D185: a card's property that opens a list, and the list's rows (New task)
	"pill": true, "menuRow": true, "menuRowEl": true, "choice": true, "foldHead": true,
	// issue #340: the same row in a list where several may be chosen (Languages I write in)
	"menuRowAs": true, "menuTick": true,
	// D289: a group's add row, and a destructive action before it is confirmed
	"addRow": true, "addRowIn": true, "addRowEdge": true, "quietDanger": true, "openRow": true, "openRowOn": true, "openRowAt": true, // addRowEdge (D847): an add row whose words sit on the group's text edge
	// D296: a row that goes elsewhere with its tile
	"tileLinkRow": true,
	// D1212: a row that goes on to its own page, with facts; one day in a list to choose from
	"onwardRowOpt": true, "selectRowOpt": true,
	// Batch B: a row whose whole body is the act (伙伴们's rows switch to that partner)
	"actRow": true,
	// D398: a card's foot that folds what can wait, and an optional step as a row
	"sheetFold": true, "extraStep": true,
	// D518: a step's number in a short numbered sequence
	"stepNumber": true,
	// D966: the sidebar's part head (its fold and its name) and its one-line row (sidebar.go)
	"sidebarHead": true, "sidebarRow": true,
	// D1154: a place's row over the parts (全部任务, Auto)
	"sidebarPlace": true,
	// D1109: a pinned mini app's row above them, the same shape with the app's clay for its mark
	"sidebarAppRow": true,
	// D966: a find field's look that opens a find elsewhere (components.go)
	"findOpener": true,
	// D530: the opened task's steps: the work's head, a step's row, its object chip and its file chip
	"workHead": true, "stepLine": true, "stepLineEnd": true, "stepChip": true, "fileChip": true,
	// D677: the work's head with its counts; what Ducter told a task as one line; a restatement folded (taskresult.go)
	"workHeadFacts": true, "relayLine": true, "againLine": true,
	// D1160: the note under quoted lines: its words at rest open the field (linequotes.go)
	"lineNote": true,
	// D1285: a change's page: a card folded by its own head, a count that opens its list and that list's rows, words shown whole, lines left out
	"cardFold": true, "listOpener": true, "listGo": true, "wordsFold": true, "restLine": true,
	// D519: the one composer and its send, the section head, the tag, the time column, a menu's opener
	"composerBox": true, "sendButton": true, "secHead": true, "tag": true, "timeCol": true, "menuOpener": true,
	// D533: a rule row edited in place, a line of words, a number with its unit
	"editRow": true, "numberField": true,
	// D521: a quiet tray's dense row (the opened task's background work)
	"trayRow": true,
	// D642: the Go cards' kind marks and the calendar's date leaf
	"kindMark": true, "dateLeaf": true,
	// D662: the dense table's row, the selection's bar, a list's keys at its foot
	"tableRow": true, "selectionBar": true, "keyCaps": true,
	// D663: the find field, and a setting it found
	"findBox": true, "findHitRow": true,
	// D685: a quiet chip (紧凑 / Compact in All tasks' bar, D1154)
	"chipButton": true,
	// D1194: the chip with a mark and a note that opens the clay menu (who has a message)
	"chipMenu": true,
	// D722: the backstory line above a needs-you card's question and its timeline's steps;
	// the chip with the small × after its words (the subject lens)
	"backstoryLine": true, "backstoryStep": true, "chipButtonClose": true,
	// D1134: what goes out on a Go, exactly
	"goesOutBox": true,
	// D1221: what a Go changes, line by line
	"changeBox": true,
	// D704, D706, D737: the numbered chips in a composer (a pin, a quote) and their number bead
	"pointChips": true,
	// D1092: a task as a tab over a column of its group
	"workTab": true,
	// D867: a figure card's pose as a button that opens it large
	"poseTile": true,
}

// controlFiles are the cards and settings pages the rule covers.
var controlFiles = []string{
	"devicecard.go", "devupdate.go", "computers.go", "sites.go", "abilities.go", "agentversion.go",
	"settings.go", "settings_panels.go", "settings_update.go", "partner.go", "loadout.go", "whereswitch.go", "shared.go", "memplugin.go",
	"accounts.go", "finds.go", "newtask.go", "newtaskwhere.go", "byproject.go", "phone.go", "chats.go", "imessage.go",
	"settings_rows.go", "ownphone.go", "devguard.go", "handset.go", "reach.go", "agentsetup.go", "components.go", "bgtray.go", "onhandtable.go", "setfind.go", "library.go", "backup.go", "backup_places.go", "backup_settings.go", "mv_backup.go", // D847: Accounts' source tiles
}

// adHoc reports a call that makes a control by hand.
func adHoc(call *ast.CallExpr) string {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return ""
	}
	if x, ok := sel.X.(*ast.Ident); ok && x.Name == "ui" {
		switch sel.Sel.Name {
		case "ButtonBase", "Button", "Switch", "Checkbox", "Slider":
			return "ui." + sel.Sel.Name
		}
	}
	switch sel.Sel.Name {
	case "PopoverMenuButton":
		return "PopoverMenuButton"
	case "Role":
		if len(call.Args) == 1 {
			if r, ok := call.Args[0].(*ast.SelectorExpr); ok {
				switch r.Sel.Name {
				case "RoleButton", "RoleRadio", "RoleSwitch", "RoleCheckbox", "RoleTab", "RoleMenuItem":
					return "Role(" + r.Sel.Name + ")"
				}
			}
		}
	}
	return ""
}

func TestSharedControlsOnly(t *testing.T) {
	fs := token.NewFileSet()
	var bad []string
	for _, name := range controlFiles {
		f, err := parser.ParseFile(fs, name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range f.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			ast.Inspect(fn.Body, func(n ast.Node) bool {
				call, ok := n.(*ast.CallExpr)
				if !ok {
					return true
				}
				if what := adHoc(call); what != "" && !sharedControls[fn.Name.Name] {
					bad = append(bad, fs.Position(call.Pos()).String()+": "+what+" in "+fn.Name.Name)
				}
				return true
			})
		}
	}
	// design/ui.md lists the same set.
	ui, err := os.ReadFile("../../../../design/ui.md")
	if err != nil {
		t.Fatal(err)
	}
	for name := range sharedControls {
		if !strings.Contains(string(ui), "`"+name+"`") {
			bad = append(bad, "design/ui.md: "+name+" is not in Shared controls")
		}
	}
	sort.Strings(bad)
	if len(bad) > 0 {
		t.Fatalf("a control drawn outside the shared set (design/ui.md \"Shared controls\"):\n%s", strings.Join(bad, "\n"))
	}
}
