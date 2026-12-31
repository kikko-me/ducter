package views

// D1077 (#675, D1010 part 2): a task's few settings on its question card, as on the web
// (apps/web/src/task-form.tsx). Fields from the shared set: one choice (choices), several
// (chipButton), a switch (switchRow), one short line (lineField). Send waits until every
// pick-one field is picked; sent, the card shows the values given, on every device.

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

const formTextMax = 140

// formStart is where a form starts: a switch at its own value (off unless said), many with
// none, text empty, one unpicked (as the web's formStart).
func formStart(f *protocol.TaskForm) map[string]any {
	v := map[string]any{}
	for _, x := range f.Fields {
		switch x.Kind {
		case "switch":
			on, _ := x.Value.(bool)
			v[x.ID] = on
		case "many":
			v[x.ID] = []string{}
		case "text":
			s, _ := x.Value.(string)
			v[x.ID] = s
		case "one":
			if s, ok := x.Value.(string); ok && s != "" {
				v[x.ID] = s
			}
		}
	}
	return v
}

// formReady: every pick-one field picked.
func formReady(f *protocol.TaskForm, v map[string]any) bool {
	for _, x := range f.Fields {
		if x.Kind == "one" {
			if s, _ := v[x.ID].(string); s == "" {
				return false
			}
		}
	}
	return true
}

func (a *App) formValues(d *store.DecisionState) map[string]any {
	if a.formDraft == nil {
		a.formDraft = map[string]map[string]any{}
	}
	v := a.formDraft[d.DecisionID]
	if v == nil {
		v = formStart(d.Form)
		a.formDraft[d.DecisionID] = v
	}
	return v
}

// DecideForm sends a form's values with its Send; the home writes the answer's words.
func (a *App) DecideForm(id string, values map[string]any) {
	d := a.S.Decisions[id]
	if d == nil || d.Form == nil || !formReady(d.Form, values) || !a.asksAt.takes(id) {
		return
	}
	if a.formSent == nil {
		a.formSent = map[string]map[string]any{}
	}
	a.formSent[id] = values
	d.Pending, d.AnsweredAt = "reply", a.Now()
	a.decideSent = append(a.decideSent, id)
	a.replyOpen[id] = false
	delete(a.formDraft, id)
	a.markRead()
	a.send(protocol.Decide{T: "decide", DecisionID: id, Option: "reply", Form: &values})
}

func manyOf(x any) []string {
	switch v := x.(type) {
	case []string:
		return v
	case []any:
		out := make([]string, 0, len(v))
		for _, s := range v {
			if t, ok := s.(string); ok {
				out = append(out, t)
			}
		}
		return out
	}
	return nil
}

// formValueWords is a sent value as the card says it.
func (a *App) formValueWords(f protocol.FormField, x any) string {
	switch f.Kind {
	case "switch":
		if on, _ := x.(bool); on {
			return a.L.T("form.on")
		}
		return a.L.T("form.off")
	case "many":
		m := manyOf(x)
		if len(m) == 0 {
			return a.L.T("form.none")
		}
		return strings.Join(m, a.L.T("form.sep"))
	}
	s, _ := x.(string)
	if s == "" {
		return a.L.T("form.blank")
	}
	return s
}

// formButtons is a form card's fields and its Send (open), or the values it was sent with.
func (a *App) formButtons(c *ui.Context, d *store.DecisionState, st decisionStyle) {
	// The reading measure of the card's words (a field never runs past its question).
	ui.Column(c.Key("formcol:" + d.DecisionID)).MaxWidth(formMeasure).WidthPercent(100).Gap(a.T.S4).Children(func() { a.formIn(c, d, st) })
}

// formMeasure is how wide a form stands: about the question's own bubble.
const formMeasure = 560

func (a *App) formIn(c *ui.Context, d *store.DecisionState, st decisionStyle) {
	t := a.T
	f := d.Form
	if d.Resolved != nil || d.Pending != "" {
		sent := map[string]any(nil)
		if d.Resolved != nil {
			sent = d.Resolved.Form
		} else {
			sent = a.formSent[d.DecisionID]
		}
		if sent != nil {
			// Each field its name over the value given, one quiet pair each (the web's sent grid).
			ui.Column(c.Key("form-sent:" + d.DecisionID)).Gap(t.S2).Children(func() {
				for _, x := range f.Fields {
					ui.Column(c.Key("fs:" + x.ID)).Gap(2).Children(func() {
						uiText(c, x.Label).FontSize(t.SM).FontWeight(600).TextColor(t.InkMuted).LineHeight(1.4)
						uiText(c, a.formValueWords(x, sent[x.ID])).FontSize(t.SM).FontWeight(700).TextColor(t.Ink).LineHeight(1.4)
					})
				}
			})
		}
		ui.Row(c).Gap(t.S2).AlignItems(ui.Center).Children(func() {
			a.glyph(c, 16, drawCheck(t.InkMuted))
			uiText(c, a.answeredWords(d)).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
		})
		return
	}
	v := a.formValues(d)
	ui.Column(c.Key("form:" + d.DecisionID)).Gap(t.S4).Children(func() {
		for _, x := range f.Fields {
			x := x
			key := d.DecisionID + ":" + x.ID
			if x.Kind == "switch" {
				// The field's name at the other names' size, the one switch at the row's end.
				on, _ := v[x.ID].(bool)
				ui.Row(c.Key("fsw:" + key)).Gap(t.S4).MinHeight(36).AlignItems(ui.Center).Children(func() {
					ui.Column(c).Grow(1).MinWidth(0).Children(func() {
						uiText(c, x.Label).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft).LineHeight(1.4)
					})
					if a.switchControl(c, "form:"+key, x.Label, &on) {
						v[x.ID] = on
					}
				})
				continue
			}
			ui.Column(c.Key("ff:" + key)).Gap(t.S2).Children(func() {
				uiText(c, x.Label).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft).LineHeight(1.4)
				switch x.Kind {
				case "one":
					sel := -1
					cur, _ := v[x.ID].(string)
					for i, o := range x.Options {
						if o == cur {
							sel = i
						}
					}
					// The card is narrower than a settings row: options that can't stand side by side stack.
					prev := a.ctlAvail
					a.ctlAvail = 360
					if hit := a.choices(c, "form:"+key, x.Label, x.Options, sel); hit >= 0 {
						v[x.ID] = x.Options[hit]
					}
					a.ctlAvail = prev
				case "many":
					picked := manyOf(v[x.ID])
					ui.Row(c.Key("fm:" + key)).Gap(t.S2).Wrap().Children(func() {
						for _, o := range x.Options {
							o := o
							on := false
							for _, p := range picked {
								if p == o {
									on = true
								}
							}
							a.chipButton(c, "fm:"+key+":"+o, o, x.Label, on, func() {
								next := []string{}
								for _, p := range picked {
									if p != o {
										next = append(next, p)
									}
								}
								if !on {
									next = append(next, o)
								}
								v[x.ID] = next
							})
						}
					})
				case "text":
					s, _ := v[x.ID].(string)
					a.lineFieldW(c, "ft:"+key, x.Label, &s, "", false, 0, nil)
					if len([]rune(s)) > formTextMax {
						s = string([]rune(s)[:formTextMax])
					}
					v[x.ID] = s
				}
			})
		}
	})
	ready := formReady(f, v)
	a.decideRowLead(c, d, a.decisionAbout(d), st.height, st.quietBg, func() {
		if a.buttonForState(c, d.GoLabel, a.decisionAbout(d), btnPrimary, st.height, st.quietBg, !ready) && ready {
			a.DecideForm(d.DecisionID, v)
		}
	}, nil)
}
