package views

import (
	"fmt"

	"github.com/egoist/mygo/ui/editor"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
)

// D1285: a very long file among others shows its start. Where a long block
// was taken out and another put in its place, both starts show, so the new
// text is never behind a button after hundreds of old lines. The web's twin
// is long-runs.ts.

const (
	longFile  = 300 // a file longer than this shows its start only
	longStart = 121 // its first head and that many lines, then the rest when asked for
	longDel   = 40  // of one block in it: so many removed lines,
	longAdd   = 80  // so many added ones
	longMore  = 600 // shown at each asking
)

// rowCut is the lines left out of one block, from From up to To; Run is
// where the block starts.
type rowCut struct {
	Run, From, To int
	K             string
}

// longRuns is what is left out of a file's long blocks; more: lines asked
// for since, by where their block starts.
func longRuns(rows []protocol.PatchLine, more map[int]int) []rowCut {
	adds, dels := false, false
	for _, r := range rows {
		adds, dels = adds || r.K == "add", dels || r.K == "del"
	}
	// One side only: its lines go on from the start, there is nothing they would hide.
	if len(rows) <= longFile || !adds || !dels {
		return nil
	}
	var out []rowCut
	for i := 0; i < len(rows); {
		k, e := rows[i].K, i+1
		for e < len(rows) && rows[e].K == k {
			e++
		}
		if n := map[string]int{"add": longAdd, "del": longDel}[k]; n > 0 {
			if from := i + n + more[i]; e-from > 5 {
				out = append(out, rowCut{i, from, e, k})
			}
		}
		i = e
	}
	return out
}

// cutEnd: the first n lines still shown end before this one; a cut right
// after them is counted in, with its words.
func cutEnd(rows int, cuts []rowCut, n int) int {
	at := 0
	for _, c := range cuts {
		if at+n < c.From {
			return at + n
		}
		n -= c.From - at
		at = c.To
	}
	return min(rows, at+n)
}

// patchHeader is a hunk's header as the viewer writes it: what its
// separator is known by.
func patchHeader(h editor.PatchHunk) string {
	s := fmt.Sprintf("@@ -%d,%d +%d,%d @@", h.OldStart, h.OldLines, h.NewStart, h.NewLines)
	if h.Section != "" {
		s += " " + h.Section
	}
	return s
}

// diffPiece is a stretch of a file's change in a viewer of its own: all of
// it, or, in a long file, what stands between two cuts. cut is what is left
// out before it.
type diffPiece struct {
	patch editor.FilePatch
	rows  []protocol.PatchLine
	cut   *rowCut
	d     *editor.DiffState
	mute  bool // against their last look: a removed line is in neither the file nor the base, nothing is said on it
}

// startOf is a long file's change as far as it is shown: its pieces, a cut
// nothing follows, and how many lines come after the end.
func startOf(p editor.FilePatch, rows []protocol.PatchLine, more map[int]int, upto int) (pieces []*diffPiece, tail *rowCut, rest int) {
	cuts := longRuns(rows, more)
	end := cutEnd(len(rows), cuts, upto)
	at, fresh := &diffPiece{}, false
	pieces = append(pieces, at)
	for i := 0; i < end; {
		if len(cuts) > 0 && i == cuts[0].From {
			cut := cuts[0]
			at, fresh = &diffPiece{cut: &cut, rows: []protocol.PatchLine{{K: "hunk"}}}, true
			pieces = append(pieces, at)
			i, cuts = cut.To, cuts[1:]
			continue
		}
		if r := rows[i]; fresh && r.K == "hunk" {
			at.rows[0] = r // the cut took the hunk's last lines: one line says both
		} else {
			at.rows = append(at.rows, r)
		}
		fresh = false
		i++
	}
	if n := len(pieces) - 1; n > 0 && len(pieces[n].rows) == 1 {
		tail, pieces = pieces[n].cut, pieces[:n]
	}
	oldNext, newNext := 1, 1
	for _, x := range pieces {
		x.patch = p
		x.patch.Hunks = nil
		for _, r := range x.rows {
			if r.K == "hunk" {
				x.patch.Hunks = append(x.patch.Hunks, editor.PatchHunk{Section: r.Text, OldStart: oldNext, NewStart: newNext})
				continue
			}
			h := &x.patch.Hunks[len(x.patch.Hunks)-1]
			mark := map[string]string{"add": "+", "del": "-", "ctx": " "}[r.K]
			h.Lines = append(h.Lines, mark+r.Text)
			if r.A > 0 {
				if h.OldLines == 0 {
					h.OldStart = r.A
				}
				h.OldLines, oldNext = h.OldLines+1, r.A+1
			}
			if r.B > 0 {
				if h.NewLines == 0 {
					h.NewStart = r.B
				}
				h.NewLines, newNext = h.NewLines+1, r.B+1
			}
		}
	}
	return pieces, tail, len(rows) - end
}
