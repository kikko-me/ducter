package views

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
	"github.com/wey-gu/ducter/apps/desktop/internal/theme"
)

// 设置 › 密码和银行卡 / Settings › Passwords & cards (Autofill in code) (D191, design/autofill.md §6): the
// owner's saved sign-ins, cards and details, and where each was used. A
// secret goes to the home once (saved_put) and never comes back: a sign-in
// shows its site and user name, a card its last four, a private detail
// only that it is kept. Editing replaces; nothing reveals. Also the
// 付款 / Pay card with its security-code field, and the first-use OK.

type autofillState struct {
	askedAt time.Time
	// editing: "" none, "signin:new", "signin:<id>", "card:new", "card:<id>", "details".
	editing string
	sure    bool // 删掉 asked once
	// The form's fields (secrets live here only until Save, then are cleared).
	site, user, password string
	name, number, exp    string
	details              map[string]string
	cvc                  map[string]string // decisionId -> the code typed on its pay card
	// D233: a key form's variable; a key card's pasted key and its choice
	// (只这一次), by decisionId, until its Go.
	keyEnv  string
	keyVal  map[string]string
	keyOnce map[string]bool
	sentAt  time.Time
	// D840: a proxy password form's address and password (the password
	// goes once; editing shows only that one is kept).
	proxyAddress  string
	proxyPassword string
	// missing is the fields Save was tapped without (their labels' keys,
	// space-separated; the Mac walk of 0.0.98: a Save that did nothing,
	// silently), each said under its field.
	missing string
	// D859: a sign-in's or card's own name ("" goes by its site,
	// or its network and last four); and the partner's word once the
	// home's frame shows the save (D296), at its group (saidKey).
	label            string
	saidKey, saidWas string
	// D1156: 从 1Password 用: the token typed (it goes once), a new one being
	// pasted, the frame a look was sent from, whether it came back, and the
	// list unfolded.
	opToken   string
	opRenew   bool
	opLook    *protocol.ServerFrame
	opChecked bool
	opMore    bool
	opReport  bool // the last check's text, unfolded
	// lost: the link dropped before the home answered a save.
	lost bool
}

// missingFields is the label keys of every field that is missing, given
// as pairs of (missing, key), space-separated, or "" (Settings pass 10:
// each is named under its own field, as on the web, not only the first).
func missingFields(pairs ...any) string {
	var out []string
	for i := 0; i+1 < len(pairs); i += 2 {
		if pairs[i].(bool) {
			out = append(out, pairs[i+1].(string))
		}
	}
	return strings.Join(out, " ")
}

// afMissing keeps the fields Save was tapped without (need, their labels'
// keys) until each is filled; afErrAt says each under its field (Settings
// pass 9: under the field, as on the web, never a line under the form).
func (a *App) afMissing(need string) {
	s := &a.af
	if need == "" || s.missing == "" {
		s.missing = ""
		return
	}
	s.missing = need
}

// afMissingCode is the words a field still empty after a Save goes by.
var afMissingCode = map[string]string{
	"af.signin.site":     "site_missing",
	"af.signin.user":     "user_missing",
	"af.signin.password": "password_missing",
	"af.card.number":     "card_number_missing",
	"af.card.exp":        "card_exp_missing",
	"af.card.name":       "card_name",
	"af.proxy.address":   "proxy_address_missing",
	"af.proxy.password":  "password_missing",
	"af.key.env":         "key_env",
	"af.key.value":       "key_missing",
	"af.op.token":        "op_token_missing",
}

// afCodeField is the fields (their labels' keys) a home's refusal is about.
var afCodeField = map[string][]string{
	"site_missing":              {"af.signin.site"},
	"user_missing":              {"af.signin.user"},
	"password_missing":          {"af.signin.password", "af.proxy.password"},
	"password_line":             {"af.signin.password", "af.proxy.password"},
	"password_long":             {"af.signin.password", "af.proxy.password"},
	"card_number":               {"af.card.number"},
	"card_exp":                  {"af.card.exp"},
	"card_expired":              {"af.card.exp"},
	"card_name":                 {"af.card.name"},
	"key_env":                   {"af.key.env"},
	"key_env_denied":            {"af.key.env"},
	"key_taken":                 {"af.key.env"},
	"key_long":                  {"af.key.value"},
	"key_line":                  {"af.key.value"},
	"key_missing":               {"af.key.value"},
	"proxy_address":             {"af.proxy.address"},
	"proxy_user":                {"af.proxy.address"},
	"proxy_socks5":              {"af.proxy.address"},
	"proxy_password_in_address": {"af.proxy.address"},
	"op_token_missing":          {"af.op.token"},
	"op_token_shape":            {"af.op.token"},
	"op_token":                  {"af.op.token"},
	"op_not_installed":          {"af.op.token"},
	"op_unsafe_op":              {"af.op.token"},
	"op_old":                    {"af.op.token"},
	"op_moved_op":               {"af.op.token"},
	"op_unreachable":            {"af.op.token"},
	"op_slow":                   {"af.op.token"},
	"op_limit":                  {"af.op.token"},
	"op_failed":                 {"af.op.token"},
}

// afErrWords is a refusal's words (key_env_denied names the variable and a name that works).
func (a *App) afErrWords(code, arg string) string {
	switch code {
	case "key_env_denied":
		return a.L.T("af.err.key_env_denied", arg, strings.TrimLeft(arg, "_"))
	case "key_taken":
		return a.L.T("af.err.key_taken", arg)
	}
	// D1156: what is wrong with 1Password reads the same on the token's field and on its row.
	if p, ok := strings.CutPrefix(code, "op_"); ok && !strings.HasPrefix(p, "token") {
		return a.opProblem(p)
	}
	return a.L.T("af.err." + code)
}

// afErrAt is the words under one field (its label's key): the home's
// refusal about it, the form's own check (own), or, after a Save, that it
// is still empty (val, its value now: filled this frame, it says nothing).
func (a *App) afErrAt(field, own string, val ...string) string {
	s := &a.af
	if f := a.savedFrame(); f != nil && !s.sentAt.IsZero() && f.Reason != "" && f.Code != "" {
		for _, k := range afCodeField[f.Code] {
			if k == field {
				return a.afErrWords(f.Code, f.Arg)
			}
		}
	}
	if own != "" {
		return own
	}
	if slices.Contains(strings.Fields(s.missing), field) && (len(val) == 0 || strings.TrimSpace(val[0]) == "") {
		return a.L.T("af.err." + afMissingCode[field])
	}
	return ""
}

// afHomeErr is a refusal no field owns (the item is gone, the save
// failed), in the person's words only: the home's English never shows.
func (a *App) afHomeErr(c *ui.Context) {
	if a.af.lost {
		uiText(c, keepClauses(a.L.T("af.err.lost"))).FontSize(a.T.SM).FontWeight(600).LineHeight(a.leading(1.5)).TextColor(a.T.Failed.Ink).Role(ui.RoleStatus)
		return
	}
	if f := a.savedFrame(); f != nil && !a.af.sentAt.IsZero() && f.Reason != "" && f.Code == "" {
		uiText(c, a.L.T("af.err."+f.Reason)).FontSize(a.T.SM).FontWeight(600).TextColor(a.T.Failed.Ink).Role(ui.RoleStatus)
	}
}

// luhnOK is a card number's check digit, as the home checks it.
func luhnOK(raw string) bool {
	var d []int
	for _, r := range raw {
		if r >= '0' && r <= '9' {
			d = append(d, int(r-'0'))
		}
	}
	if len(d) < 12 || len(d) > 19 {
		return false
	}
	sum := 0
	for i := range d {
		n := d[len(d)-1-i]
		if i%2 == 1 {
			n *= 2
			if n > 9 {
				n -= 9
			}
		}
		sum += n
	}
	return sum%10 == 0
}

// digitCount is how many digits s has.
func digitCount(s string) int { return digitsBefore(s, len([]rune(s))) }

// expProblem reads an expiry as the home does: "" when fine, else its
// words' code (card_exp: not a month and year; card_expired: gone by).
func expProblem(s string, now time.Time) string {
	mm, yy, ok := parseExp(s)
	if !ok {
		return "card_exp"
	}
	if yy < 100 {
		yy += 2000
	}
	if yy*12+mm < now.Year()*12+int(now.Month()) {
		return "card_expired"
	}
	return ""
}

// expRe reads a card's expiry as people type it (D404): 08/29, 08-29, 08 29,
// or 0829 with no separator at all; the core checks the month and the year.
var expRe = regexp.MustCompile(`^\s*(\d{1,2})\s*[/\-.\s]\s*(\d{2}|\d{4})\s*$|^\s*(\d{1,2})(\d{2})\s*$`)

// parseExp is expRe's month and year, or false (D404).
func parseExp(s string) (int, int, bool) {
	m := expRe.FindStringSubmatch(s)
	if m == nil {
		return 0, 0, false
	}
	a, b := m[1], m[2]
	if a == "" {
		a, b = m[3], m[4]
	}
	mm, _ := strconv.Atoi(a)
	yy, _ := strconv.Atoi(b)
	return mm, yy, mm >= 1 && mm <= 12
}

func (a *App) savedFrame() *protocol.ServerFrame { return a.S.Saved }

// autofillPanel is the Autofill section.
func (a *App) autofillPanel(c *ui.Context) {
	t := a.T
	s := &a.af
	if s.askedAt.IsZero() || a.Now().Sub(s.askedAt) > time.Minute {
		s.askedAt = a.Now()
		a.send(protocol.SavedReq{T: "saved"})
	}
	a.panelHead(c, TabAutofill, a.L.T("af.lede"))
	f := a.savedFrame()
	if f != nil {
		// D399: where it is all kept is true of the whole pane: under the lede, not under the last card.
		where := "af.kept.file"
		if f.KeptIn == "keychain" {
			where = "af.kept.keychain"
		}
		a.ledeNote(c, "af-kept", a.L.T("af.kept.short", a.homeName()))
		a.ledeHow(c, "af-kept", a.L.T("af.kept.short", a.homeName()), a.L.T(where))
	}
	if f == nil {
		a.paneWait(c, "autofill", a.L.T("conn.connecting"))
		return
	}
	// A save answered: close the form, drop what was typed, and the
	// partner's word under its group (D296: only once the home shows it).
	if !s.sentAt.IsZero() && f.OK && f.Reason == "" {
		if s.saidKey != "" {
			a.say(s.saidKey, s.saidWas)
		}
		s.sentAt, s.editing = time.Time{}, ""
		a.clearForm()
	}
	var signins, cards []protocol.SavedView
	for _, x := range f.SavedItems {
		if x.Kind == "signin" {
			signins = append(signins, x)
		} else {
			cards = append(cards, x)
		}
	}
	shown, folded := opFold(signins, s.opMore) // D1156
	a.group(c, "af-signins", a.L.T("af.signins"), "", func() {
		for _, x := range shown {
			if s.editing == "signin:"+x.ID {
				if x.In != "" {
					a.opItem(c, &x)
					continue
				}
				a.afForm(c, "signin", &x)
				continue
			}
			// Batch E: a sign-in is a sign-in; the secret is never shown, so no mask ends its row.
			tile, open := a.afMonogram(c, "signin:"+x.ID, firstNonEmpty(x.Label, x.Site)), func() { a.afEdit("signin", &x) }
			if x.In != "" { // D1156: 在 1Password 里 / In 1Password, its own fact beside the user name
				facts := []string{firstNonEmpty(x.Username, a.L.T("af.op.nouser")), a.L.T("af.op.in")}
				a.afRowFacts(c, "signin:"+x.ID, tile, x.Label, facts, "", a.afUsed(x.UsedAt), "", open)
				continue
			}
			a.afRow(c, "signin:"+x.ID, tile, x.Label, x.Username, a.afUsed(x.UsedAt), "", open)
		}
		if folded > 0 {
			a.sep(c)
			ui.Row(c.Key("af-op-more")).Padding(t.S3, t.S5, t.S3, t.S5+40+t.S3).Children(func() {
				if a.quietButton(c, "af-op-more", a.L.T("af.op.more", folded), "", false, 0) {
					s.opMore = true
				}
			})
		}
		if s.editing == "signin:new" {
			a.afForm(c, "signin", nil)
		} else {
			// Settings pass 3, as the web: an add row says what the thing is for only while its list
			// is empty; with sign-ins above it, the row is its title (the lede says the trust once).
			if a.addRow(c, "signin", a.L.T("af.signin.add"), afWhy(len(signins), a.L.T("af.signin.why"))) { // D289: D273's add row
				a.afEdit("signin", nil)
			}
		}
	})
	a.saidLine(c, "af-signins") // D859: the partner's word after a save or a removal (D296)
	a.opGroup(c, f)             // D1156: 从 1Password 用 / Use from 1Password
	a.group(c, "af-cards", a.L.T("af.cards"), "", func() {
		for _, x := range cards {
			if s.editing == "card:"+x.ID {
				a.afForm(c, "card", &x)
				continue
			}
			a.afRow(c, "card:"+x.ID, a.afCardTile(c, "card:"+x.ID, x), x.Label, a.afCardLine(x), a.afUsed(x.UsedAt), "", func() { a.afEdit("card", &x) }) // D291
		}
		if s.editing == "card:new" {
			a.afForm(c, "card", nil)
		} else {
			if a.addRow(c, "card", a.L.T("af.card.add"), afWhy(len(cards), a.L.T("af.card.why"))) {
				a.afEdit("card", nil)
			}
		}
	})
	a.saidLine(c, "af-cards")
	a.groupHow(c, "af-details", a.L.T("af.details"), a.L.T("af.d.note"), a.L.T("af.d.how"), func() {
		if s.editing == "details" {
			a.afDetails(c, f.SavedDetails)
			return
		}
		// D291, as the web (D644): the name is the row's title; the email and the phone stand apart
		// under it, each its own fact; what else is kept is the line after.
		var title string
		var facts []string
		kept := ""
		n := 0
		for _, d := range f.SavedDetails {
			if !d.Kept {
				continue
			}
			n++
			if d.Value != "" && d.Key != "address" {
				v := d.Value
				if d.Key == "phone" {
					// D589: a phone number is one word: it never breaks at its spaces (+86 / 138…).
					v = strings.ReplaceAll(v, " ", "\u00a0")
				}
				if d.Key == "name" && title == "" {
					title = v
				} else if len(facts) < 2 {
					facts = append(facts, v)
				}
				continue
			}
			if kept != "" {
				kept += a.L.T("acct.sep")
			}
			kept += a.L.T("af.d." + d.Key)
		}
		if title == "" && len(facts) > 0 {
			title, facts = facts[0], facts[1:]
		}
		help := a.L.T("af.d.why")
		switch {
		case n == 0:
			title = a.L.T("af.d.add")
		case kept != "":
			help = a.L.T("af.d.also", kept)
		default:
			help = ""
		}
		if title == "" {
			title = a.L.T("af.d.kept", n)
		}
		a.afRowFacts(c, "details", a.afPebble(c, "details", drawPersonMark), title, facts, help, "", "", func() {
			s.editing, s.sure = "details", false
			s.details = map[string]string{}
			for _, d := range f.SavedDetails {
				s.details[d.Key] = d.Value
			}
		})
	})
	a.keysGroup(c, f)
	a.proxiesGroup(c, f) // D840: 出口的密码 / Exit passwords
	// Batch E: an empty use history is the group's note under its title (D289), no card with an
	// empty tile column.
	if len(f.Uses) == 0 {
		a.sectionHead(c, a.L.T("af.uses"), a.L.T("af.uses.none"))
	} else {
		a.group(c, "af-uses", a.L.T("af.uses"), "", func() {
			a.sep(c)
			ui.Column(c.Key("af-uses")).Gap(t.S2).Padding(t.S4, t.S5).Children(func() {
				for i, u := range f.Uses {
					if i >= 30 {
						break
					}
					a.afUse(c, i, u)
				}
			})
		})
	}
}

// afCardLine: whose card and until when; which one is its tile's last four (D475, as the web's).
func (a *App) afCardLine(x protocol.SavedView) string {
	return a.L.T("af.card.line", x.Name, x.Exp)
}

func (a *App) afUsed(at string) string {
	if at == "" {
		return "" // D399: a row speaks only when it differs; never used is every new row's state
	}
	return a.L.T("af.used", a.agoLong(at))
}

// afRow is one saved thing (D296): its mark in the tile column, so its
// words start on the text edge with the add row's under it; when it was
// last used at the right edge; the whole row opens it.
func (a *App) afRow(c *ui.Context, key string, tile func(), title, help, mark, state string, open func()) {
	a.afRowFacts(c, key, tile, title, nil, help, mark, state, open)
}

// afRowFacts is afRow with a line of facts under the title, each its own element (D291: your
// details' email and phone, as the web's, never one run joined to the name).
func (a *App) afRowFacts(c *ui.Context, key string, tile func(), title string, facts []string, help, mark, state string, open func()) {
	a.afRowTone(c, key, tile, title, facts, help, sideMuted, mark, state, open)
}

// afRowTone is afRowFacts whose line may be in the failed ink (D1156: 1Password can't be read).
func (a *App) afRowTone(c *ui.Context, key string, tile func(), title string, facts []string, help string, tone sideTone, mark, state string, open func()) {
	t := a.T
	a.sep(c)
	r := ui.Row(c.Key("af-row:"+key)).Gap(t.S3).Padding(t.S4, t.S5).MinHeight(64).AlignItems(ui.Center).Cursor(ui.CursorPointer).Role(ui.RoleButton).Label(title).Focusable()
	a.rowHover(c, r, groundNeutral().in(t.S4, t.S5), false)
	r.Children(func() {
		a.tileCol(c, tile)
		ui.Column(c).Grow(1).Basis(0).MinWidth(0).Gap(2).Children(func() {
			// One line, cut with an ellipsis; the whole name in its tooltip and the form (D875).
			uiText(c, title).FontSize(t.MD).FontWeight(700).SingleLine().Tooltip(title)
			if len(facts) > 0 {
				ui.Row(c.Key("af-facts:" + key)).Gap(t.S3).Wrap().Children(func() {
					for i, f := range facts {
						uiText(c.Key("fact:"+strconv.Itoa(i)), f).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5))
					}
				})
			}
			if help != "" {
				tx := uiText(c, help).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5))
				if tone == sideFailed {
					tx.FontWeight(600).TextColor(t.Failed.Ink)
				}
			}
		})
		if mark != "" || state != "" {
			ui.Row(c.Key("af-marks:" + key)).Gap(t.S2).AlignItems(ui.Center).Children(func() {
				if mark != "" {
					uiText(c, mark).FontSize(t.SM).TextColor(t.InkMuted).AccessHidden(true)
				}
				if state != "" {
					uiText(c, state).FontSize(t.SM).TextColor(t.InkMuted).AccessHidden(true)
				}
			})
		}
	})
	if r.Clicked() {
		open()
	}
}

// D475: a saved thing is drawn as itself, as on the web: a sign-in is its name's first letter (D500: the
// name beside it, so 铁路 12306 is 铁, never 1 from 12306.cn) on a
// clay pebble, a card a small card in its network's tone with its last four, details and keys their
// mark on the same pebble. Every tile keeps the 40 column, so the words keep one text edge.
func (a *App) afPebble(c *ui.Context, key string, glyph func(ui.Color) func(p *ui.Painter, r ui.Rect)) func() {
	t := a.T
	return func() {
		ui.Row(c.Key("af-pebble:"+key)).Size(40, 40).Radius(20).Background(t.SurfaceSunken).Shadow(0, 2, 0, 0, t.Line).
			Justify(ui.Center).AlignItems(ui.Center).AccessHidden(true).Children(func() {
			a.glyph(c, 20, glyph(t.InkSoft))
		})
	}
}

func (a *App) afMonogram(c *ui.Context, key, site string) func() {
	t := a.T
	letter := "?"
	for _, r := range strings.TrimPrefix(strings.TrimPrefix(site, "https://"), "www.") {
		letter = strings.ToUpper(string(r))
		break
	}
	return func() {
		ui.Row(c.Key("af-pebble:"+key)).Size(40, 40).Radius(20).Background(t.SurfaceSunken).Shadow(0, 2, 0, 0, t.Line).
			Justify(ui.Center).AlignItems(ui.Center).AccessHidden(true).Children(func() {
			uiText(c, letter).Font(t.Display).FontSize(t.LG).FontWeight(800).TextColor(t.InkSoft)
		})
	}
}

// afCardTone is a card's tone by its network, the web's .af-card colours.
func (a *App) afCardTone(brand string) theme.StateColors {
	t := a.T
	switch brand {
	case "mastercard", "jcb":
		return t.NeedsYou
	case "amex", "discover":
		return t.Done
	case "unionpay":
		return t.Failed
	}
	return t.Working
}

func (a *App) afCardTile(c *ui.Context, key string, x protocol.SavedView) func() {
	t := a.T
	tone := a.afCardTone(x.Brand)
	return func() {
		ui.Column(c.Key("af-card:"+key)).Size(40, 28).Radius(6).Background(tone.Surface).Shadow(0, 2, 0, 0, tone.Ledge).
			Padding(2, 4).Justify(ui.End).AlignItems(ui.End).AccessHidden(true).Children(func() {
			if x.Last4 != "" {
				uiText(c, x.Last4).Font(t.Mono).FontSize(t.XS - 1).FontWeight(700).TextColor(tone.Ink).SingleLine()
			}
		})
	}
}

func (a *App) clearForm() {
	s := &a.af
	s.site, s.user, s.password, s.name, s.number, s.exp = "", "", "", "", "", ""
	s.keyEnv, s.missing, s.label, s.saidKey, s.saidWas = "", "", "", "", ""
	s.proxyAddress, s.proxyPassword = "", ""
	s.opToken, s.opRenew, s.opLook, s.opChecked, s.opReport, s.lost = "", false, nil, false, false, false
	s.details = nil
}

// savedDropped is the link going down with a save or a check unanswered:
// no answer to it can come now, so the form ends its wait and says so.
func (a *App) savedDropped() {
	s := &a.af
	f := a.savedFrame()
	if waits := !s.sentAt.IsZero() && (f == nil || f.Reason == ""); waits || s.opLook != nil {
		s.sentAt, s.opLook, s.lost = time.Time{}, nil, true
	}
}

func (a *App) afEdit(kind string, x *protocol.SavedView) {
	s := &a.af
	a.clearForm()
	s.sure, s.sentAt = false, time.Time{}
	if x == nil {
		s.editing = kind + ":new"
		return
	}
	s.editing = kind + ":" + x.ID
	s.site, s.user, s.name, s.exp = x.Site, x.Username, x.Name, x.Exp
	// Its own name only when it has one (the list's label is its site, or
	// its network and last four, when it hasn't).
	if x.Label != afDefaultLabel(x) {
		s.label = x.Label
	}
}

// afDefaultLabel is what a sign-in or card goes by with no name of its own.
func afDefaultLabel(x *protocol.SavedView) string {
	if x.Kind == "card" {
		return protocol.CardLabel(firstNonEmpty(x.Brand, "card"), x.Last4)
	}
	return x.Site
}

// siteShown is a typed site as the home keeps it (saved.ts's siteOf): the
// host, lower case, without a scheme, www. or a path.
func siteShown(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	if i := strings.Index(s, "://"); i >= 0 {
		s = s[i+3:]
	}
	if i := strings.IndexAny(s, "/?#"); i >= 0 {
		s = s[:i]
	}
	if i := strings.LastIndex(s, "@"); i >= 0 {
		s = s[i+1:]
	}
	return strings.TrimPrefix(s, "www.")
}

// savedLabelMax is the longest name a sign-in or a card goes by (the home's LABEL_MAX and the web's
// AF_LABEL_MAX, D875).
const savedLabelMax = 40

func (a *App) afInput(c *ui.Context, key, label string, v *string, placeholder string, secret bool, errs ...string) {
	err := ""
	if len(errs) > 0 {
		err = errs[0]
	}
	t := a.T
	// An expiry takes its slash as it is typed (D404, D408): 0829 and 829
	// read 08/29 at once, as on the web, not only once saved.
	was, shaped := *v, false
	if key == "exp" {
		if s := shapeExp(*v); s != *v {
			*v, shaped = s, true
		}
	}
	ui.Column(c.Key("af-field:" + key)).Gap(t.S1).Children(func() {
		uiText(c, label).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
		// D161's one-line field (lineField, the web's .acct-field input): the control height, the
		// surface with a hairline that becomes the one accent ring while typing; the failed ink
		// when what is typed is wrong (D875: it was a sunken well here, outlined on the web).
		in := ui.TextInput(c.Key("af-input:"+key), v).Placeholder(placeholder).Label(label).
			FontSize(t.MD).Height(t.ControlMD).Padding(0, t.S3).Radius(t.RadiusSM).Background(t.Surface)
		switch {
		case err != "":
			in.Border(1, t.Failed.Ink)
		case in.Focused():
			in.Border(2, t.Accent)
		default:
			in.Border(1, t.Line2)
		}
		if key == "label" {
			in.MaxLength(savedLabelMax)
		}
		if secret {
			in.Password()
		}
		if shaped {
			// The caret stays after the digit it was after: the end, as typed.
			// (829's month gains its leading 0, a digit before them all.)
			_, at := in.TextAnchorCaret()
			n := digitsBefore(was, at)
			if n > 0 {
				n += digitsBefore(*v, len([]rune(*v))) - digitsBefore(was, len([]rune(was)))
			}
			n = caretAfterDigits(*v, n)
			in.SetTextSelection(n, n)
		}
		// Settings pass 9: what is wrong, under the field, in the person's words.
		if err != "" {
			uiText(c.Key("af-err:"+key), err).FontSize(t.SM).FontWeight(600).TextColor(t.Failed.Ink).Role(ui.RoleStatus)
		}
	})
}

var expDigits = regexp.MustCompile(`^\d{3,4}$`)

// shapeExp puts an expiry's slash in once its digits can only mean one
// month and year (D404, the web's shapeExp): four digits (0829 → 08/29),
// or three starting 2 to 9, a one-digit month (829 → 08/29). Anything
// else stays as typed; parseExp still reads it on Save.
func shapeExp(s string) string {
	if !expDigits.MatchString(s) {
		return s
	}
	if len(s) == 4 {
		return s[:2] + "/" + s[2:]
	}
	if s[0] >= '2' {
		return "0" + s[:1] + "/" + s[1:]
	}
	return s
}

// digitsBefore counts the digits before rune at of s.
func digitsBefore(s string, at int) int {
	n := 0
	for i, r := range []rune(s) {
		if i >= at {
			break
		}
		if r >= '0' && r <= '9' {
			n++
		}
	}
	return n
}

// caretAfterDigits is the rune offset in s just after its nth digit (0:
// the start), the end when s has fewer.
func caretAfterDigits(s string, n int) int {
	rs := []rune(s)
	if n == 0 {
		return 0
	}
	seen := 0
	for i, r := range rs {
		if r >= '0' && r <= '9' {
			seen++
			if seen == n {
				return i + 1
			}
		}
	}
	return len(rs)
}

// afForm adds or changes one sign-in or card.
func (a *App) afForm(c *ui.Context, kind string, x *protocol.SavedView) {
	t := a.T
	s := &a.af
	a.sep(c)
	keep := ""
	if x != nil {
		keep = a.L.T("af.keep")
	}
	ui.Column(c.Key("af-form:"+kind)).Gap(t.S3).Padding(t.S4, t.S5).Children(func() {
		var ok bool
		var need string
		var said func() string // the partner's word once saved, read on Save (an empty site says nothing yet)
		var put protocol.SavedInput
		if kind == "signin" {
			a.afInput(c, "site", a.L.T("af.signin.site"), &s.site, "github.com", false, a.afErrAt("af.signin.site", "", s.site))
			a.afInput(c, "user", a.L.T("af.signin.user"), &s.user, "", false, a.afErrAt("af.signin.user", "", s.user))
			a.afInput(c, "password", a.L.T("af.signin.password"), &s.password, keep, true, a.afErrAt("af.signin.password", "", s.password))
			goesBy := siteShown(s.site)
			a.afInput(c, "label", a.L.T("af.label"), &s.label, firstNonEmpty(goesBy, a.L.T("af.label.eg")), false)
			ok = s.site != "" && s.user != "" && (x != nil || s.password != "")
			need = missingFields(s.site == "", "af.signin.site", s.user == "", "af.signin.user", x == nil && s.password == "", "af.signin.password")
			put = protocol.SavedInput{Kind: "signin", Site: s.site, Username: s.user, Password: s.password}
			said = func() string {
				// D870: an edit says it changed, never the word after an add.
				if x != nil {
					return autospace(a.L.T("said.af.changed", firstNonEmpty(strings.TrimSpace(s.label), goesBy)))
				}
				return autospace(a.L.T("said.af.signin", goesBy))
			}
		} else {
			ph := "4242 4242 4242 4242"
			if x != nil {
				ph = a.L.T("af.keep.with", "•••• "+x.Last4) // D296: a phrase
			}
			// Settings pass 9: a number speaks once it is as long as most cards (16 digits) and
			// its check digit fails, an expiry once it has four digits; both on a Save (the web's CardForm).
			tried := s.missing != ""
			numOwn, expOwn := "", ""
			if n := digitCount(s.number); n > 0 && !luhnOK(s.number) && (n >= 16 || tried) {
				numOwn = a.L.T("af.err.card_number")
			}
			if strings.TrimSpace(s.exp) != "" && (digitCount(s.exp) >= 4 || tried) {
				if p := expProblem(s.exp, a.Now()); p != "" {
					expOwn = a.L.T("af.err." + p)
				}
			}
			a.afInput(c, "number", a.L.T("af.card.number"), &s.number, ph, false, a.afErrAt("af.card.number", numOwn, s.number))
			a.afInput(c, "exp", a.L.T("af.card.exp"), &s.exp, "08/29", false, a.afErrAt("af.card.exp", expOwn, s.exp))
			a.afInput(c, "name", a.L.T("af.card.name"), &s.name, "", false, a.afErrAt("af.card.name", "", s.name))
			goesBy := ""
			if x != nil {
				goesBy = afDefaultLabel(x)
			}
			if d := strings.Map(func(r rune) rune {
				if r >= '0' && r <= '9' {
					return r
				}
				return -1
			}, s.number); len(d) >= 4 {
				goesBy = protocol.CardLabel(protocol.CardBrand(d), d[len(d)-4:])
			}
			uiText(c, a.L.T("af.card.nocvc")).FontSize(t.SM).TextColor(t.InkMuted)
			a.afInput(c, "label", a.L.T("af.label"), &s.label, firstNonEmpty(goesBy, a.L.T("af.label.eg.card")), false)
			said = func() string {
				if x != nil {
					return autospace(a.L.T("said.af.changed", firstNonEmpty(strings.TrimSpace(s.label), goesBy)))
				}
				return autospace(a.L.T("said.af.card", firstNonEmpty(strings.TrimSpace(s.label), goesBy)))
			}
			mm, yy, good := parseExp(s.exp)
			good = good && expProblem(s.exp, a.Now()) == ""
			numOK := luhnOK(s.number) || (x != nil && digitCount(s.number) == 0)
			ok = good && s.name != "" && numOK
			need = missingFields(!numOK, "af.card.number", !good, "af.card.exp", s.name == "", "af.card.name")
			if good {
				put = protocol.SavedInput{Kind: "card", Name: s.name, Number: s.number, ExpMonth: mm, ExpYear: yy}
			}
		}
		if x != nil {
			put.ID = x.ID
		}
		// Its own name: sent on an edit (empty clears it) and on a new one only when typed.
		if l := strings.TrimSpace(s.label); x != nil || l != "" {
			put.Label = &l
		}
		a.afHomeErr(c)
		a.afMissing(need)
		ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
			if a.button(c, a.L.T("af.save"), btnPrimary, t.ControlSM, t.Surface) {
				if !ok {
					s.missing = need
				} else {
					a.send(protocol.SavedPut{T: "saved_put", Item: put})
					s.sentAt = a.Now()
					s.saidKey, s.saidWas = "af-"+kind+"s", said()
				}
			}
			if a.button(c, a.L.T("af.cancel"), btnSecondary, t.ControlSM, t.Surface) {
				s.editing = ""
				a.clearForm()
			}
			ui.Box(c).Grow(1)
			if x != nil {
				if s.sure {
					if a.buttonFor(c, a.L.T("af.remove.go"), x.Label, btnSecondary, t.ControlSM, t.Surface) {
						a.send(protocol.SavedRemove{T: "saved_remove", ID: x.ID})
						s.sentAt = a.Now()
						s.saidKey, s.saidWas = "af-"+kind+"s", autospace(a.L.T("said.af.removed", x.Label))
					}
				} else if a.buttonFor(c, a.L.T("af.remove"), x.Label, btnText, t.ControlSM, t.Surface) {
					s.sure = true
				}
			}
		})
	})
}

// afDetails is 你的资料 / Your details: a private field shows only that it is kept and stays unless typed over.
func (a *App) afDetails(c *ui.Context, details []protocol.DetailView) {
	t := a.T
	s := &a.af
	a.sep(c)
	of := map[string]protocol.DetailView{}
	for _, d := range details {
		of[d.Key] = d
	}
	ui.Column(c.Key("af-details-form")).Gap(t.S3).Padding(t.S4, t.S5).Children(func() {
		for _, k := range protocol.DetailOrder {
			v := s.details[k]
			ph := a.L.T("af.d." + k + ".eg")
			if protocol.DetailFill[k] && of[k].Kept {
				ph = of[k].Hint
				if ph == "" {
					ph = "••••"
				}
				ph = a.L.T("af.keep.with", ph)
			}
			a.afInput(c, "d:"+k, a.L.T("af.d."+k), &v, ph, false)
			s.details[k] = v
		}
		ui.Row(c).Gap(t.S3).Children(func() {
			if a.button(c, a.L.T("af.save"), btnPrimary, t.ControlSM, t.Surface) {
				values := map[string]string{}
				for _, k := range protocol.DetailOrder {
					v := s.details[k]
					if protocol.DetailFill[k] {
						if v != "" {
							values[k] = v
						}
					} else if v != of[k].Value {
						values[k] = v
					}
				}
				a.send(protocol.SavedPut{T: "saved_put", Item: protocol.SavedInput{Kind: "detail", Values: values}})
				s.sentAt = a.Now()
			}
			if a.button(c, a.L.T("af.cancel"), btnSecondary, t.ControlSM, t.Surface) {
				s.editing = ""
				a.clearForm()
			}
		})
	})
}

func (a *App) afUse(c *ui.Context, i int, u protocol.SavedUse) {
	t := a.T
	var what string
	switch u.What {
	case "approved":
		what = a.L.T("af.use.approved", u.Amount, u.Label)
	case "declined":
		what = a.L.T("af.use.declined", u.Label)
	case "ok":
		what = a.L.T("af.use.ok", u.Label)
	case "given": // D233: a key, given to the task named under it
		what = a.L.T("af.use.given", u.Label)
		if u.Once {
			what = a.L.T("af.use.given.once", u.Label)
		}
	case "refused":
		what = a.L.T("af.use.refused", u.Label)
	default:
		what = a.L.T("af.use.filled", u.Label)
	}
	ink := t.Ink
	if u.What == "declined" || u.What == "refused" {
		ink = t.InkMuted
	}
	// D289: a line of the group, not a card in it; D291: the site its own element.
	ui.Row(c.Key("af-use:"+strconv.Itoa(i))).Gap(t.S3).Padding(t.S1, 0).AlignItems(ui.Center).Children(func() {
		ui.Column(c).Grow(1).MinWidth(0).Gap(2).Children(func() {
			uiText(c, what).FontSize(t.SM).FontWeight(700).TextColor(ink)
			if u.Site != "" {
				uiText(c, u.Site).FontSize(t.XS).TextColor(t.InkMuted)
			}
			if u.Task != "" {
				uiText(c, a.L.T("af.use.task", u.Task)).FontSize(t.XS).TextColor(t.InkMuted)
			}
		})
		uiText(c, a.agoLong(u.At)).FontSize(t.XS).TextColor(t.InkMuted)
	})
}

// payFact is one line of a Pay card's facts: its name, then what it is.
func (a *App) payFact(c *ui.Context, key, v string) {
	t := a.T
	ui.Row(c).Gap(t.S3).Children(func() {
		uiText(c, a.L.T(key)).FontSize(t.SM).TextColor(t.InkMuted).Width(72)
		uiText(c, v).FontSize(t.SM).FontWeight(700).Grow(1).MinWidth(0)
	})
}

// appFacts is an app as Android names it, with its id (any app may call
// itself anything).
func (a *App) appFacts(c *ui.Context, app *protocol.SavedApp) {
	t := a.T
	a.payFact(c, "pay.app", app.Name)
	if app.Name != app.ID {
		ui.Row(c).Gap(t.S3).Children(func() {
			ui.Box(c).Width(72).Shrink(0)
			uiText(c, app.ID).FontSize(t.SM).TextColor(t.InkSoft).Grow(1).MinWidth(0)
		})
	}
}

// payButtons is 付款 / Pay on a decision: merchant, amount, card, the
// security code, then 先不付 / Not now and 付 {amount}. No default.
func (a *App) payButtons(c *ui.Context, d *store.DecisionState, st decisionStyle) {
	t := a.T
	p := d.Pay
	amount := p.Currency + " " + p.Amount
	ui.Column(c.Key("pay:" + d.DecisionID)).Gap(t.S2).Padding(t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).Children(func() {
		fact := func(k, v string) { a.payFact(c, k, v) }
		uiText(c, amount).FontSize(t.XL).FontWeight(800)
		if p.What != "" {
			fact("pay.what", p.What)
		}
		if p.App != nil {
			a.appFacts(c, p.App)
		} else {
			fact("pay.where", p.Site)
		}
		if p.FirstHere {
			// D296: its own line under the merchant, never joined to it.
			ui.Row(c).Gap(t.S3).Children(func() {
				ui.Box(c).Width(72).Shrink(0)
				uiText(c, a.L.T("pay.first")).FontSize(t.SM).FontWeight(600).TextColor(t.InkSoft).Grow(1).MinWidth(0)
			})
		}
		if p.App != nil && p.App.Phone != "" {
			fact("pay.phone", p.App.Phone)
		}
		fact("pay.card", p.Card)
		if p.Frame != "" { // D1186: whose form takes the card, when it isn't the merchant's own
			fact("pay.frame", p.Frame)
		}
		if p.App != nil && p.App.Web {
			fact("pay.frame", a.L.T("pay.app.web"))
		}
	})
	if d.Resolved != nil || d.Pending != "" {
		msg := a.L.T("pay.resolved.hold")
		if (d.Resolved != nil && d.Resolved.Option == "go") || d.Pending == "go" {
			msg = a.L.T("pay.resolved", amount)
		}
		uiText(c, msg).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
		return
	}
	if a.af.cvc == nil {
		a.af.cvc = map[string]string{}
	}
	code := a.af.cvc[d.DecisionID]
	if p.NeedsCvc {
		a.afInput(c, "cvc:"+d.DecisionID, a.L.T("pay.cvc", p.Last4), &code, "", true)
		a.af.cvc[d.DecisionID] = code
	}
	uiText(c, a.L.T("pay.why")).FontSize(t.XS).TextColor(t.InkMuted)
	ready := !p.NeedsCvc || regexp.MustCompile(`^\d{3,4}$`).MatchString(code)
	ui.Row(c.Key("pay-go:" + d.DecisionID)).Gap(t.S3).AlignItems(ui.Center).Children(func() {
		if a.buttonFor(c, a.L.T("pay.go", amount), p.Site, btnPrimary, st.height, st.quietBg) && ready && a.asksAt.takes(d.DecisionID) {
			if d := a.S.Decisions[d.DecisionID]; d != nil {
				d.Pending, d.AnsweredAt = "go", a.Now()
				a.decideSent = append(a.decideSent, d.DecisionID)
			}
			a.markRead()
			a.send(protocol.DecidePay{T: "decide", DecisionID: d.DecisionID, Option: "go", Cvc: code})
			delete(a.af.cvc, d.DecisionID)
		}
		if a.buttonFor(c, a.L.T("pay.hold"), p.Site, btnSecondary, st.height, st.quietBg) {
			a.Decide(d.DecisionID, "hold", "")
		}
	})
}

// fillButtons is the first-use OK on a decision.
func (a *App) fillButtons(c *ui.Context, d *store.DecisionState, st decisionStyle) {
	t := a.T
	f := d.Fill
	why := "fill.why.detail"
	if f.Kind == "signin" {
		why = "fill.why.signin"
	}
	if f.Page != "" { // D1186: the form is another site's, on this page; the OK is for the two
		why = "fill.why.page"
		ui.Column(c.Key("fill-page:" + d.DecisionID)).Gap(t.S2).Padding(t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).Children(func() {
			a.payFact(c, "pay.frame", f.Site)
			a.payFact(c, "fill.page", f.Page)
		})
	}
	if app := f.App; app != nil { // D1191: an app on a phone; the OK is for it
		why = "fill.why.app.detail"
		if f.Kind == "signin" {
			why = "fill.why.app.signin"
		}
		if app.Web {
			why = "fill.why.app.web"
		}
		ui.Column(c.Key("fill-app:" + d.DecisionID)).Gap(t.S2).Padding(t.S3).Radius(t.RadiusSM).Background(t.SurfaceSunken).Children(func() {
			a.appFacts(c, app)
			if app.Phone != "" {
				a.payFact(c, "pay.phone", app.Phone)
			}
			if app.Of != "" {
				a.payFact(c, "fill.of", app.Of)
			}
			if app.Web {
				a.payFact(c, "pay.frame", a.L.T("pay.app.web"))
			}
		})
		if app.Of != "" && !app.Web && d.Resolved == nil && d.Pending == "" {
			known := "fill.app.unknown"
			if app.Known != nil && *app.Known {
				known = "fill.app.known"
			} else if app.Known != nil {
				known = "fill.app.unnamed"
			}
			uiText(c, keepClauses(a.L.T(known, app.Of))).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5))
		}
	}
	uiText(c, a.L.T(why)).FontSize(t.SM).TextColor(t.InkMuted)
	if d.Resolved != nil || d.Pending != "" {
		msg := a.L.T("fill.resolved.hold")
		if (d.Resolved != nil && d.Resolved.Option == "go") || d.Pending == "go" {
			msg = a.L.T("fill.resolved")
		}
		uiText(c, msg).FontSize(t.SM).FontWeight(700).TextColor(t.InkSoft)
		return
	}
	if f.NoUser {
		uiText(c, keepClauses(a.L.T("fill.nouser"))).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(a.leading(1.5))
	}
	ui.Row(c.Key("fill-go:" + d.DecisionID)).Gap(t.S3).AlignItems(ui.Center).Children(func() {
		if a.buttonFor(c, a.L.T("fill.go"), f.Site, btnPrimary, st.height, st.quietBg) {
			a.Decide(d.DecisionID, "go", "")
		}
		if a.buttonFor(c, a.L.T("fill.hold"), f.Site, btnSecondary, st.height, st.quietBg) {
			a.Decide(d.DecisionID, "hold", "")
		}
	})
}

// afWhy is an add row's line: what the thing is for, said only while there is none yet (Settings
// pass 3, as the web's autofill.tsx).
func afWhy(n int, why string) string {
	if n > 0 {
		return ""
	}
	return why
}

// ---------- 出口的密码 / Exit passwords (D840) ----------

// proxiesGroup is 出口的密码 / Exit passwords in Settings › 密码和银行卡:
// the proxies the Ducter browser signs in to, each password kept only here.
// A row shows the proxy's host:port and user name, never a password.
func (a *App) proxiesGroup(c *ui.Context, f *protocol.ServerFrame) {
	s := &a.af
	a.group(c, "af-proxies", a.L.T("af.proxies"), a.L.T("af.proxies.note"), func() {
		for _, x := range f.SavedProxies {
			x := x
			if s.editing == "proxy:"+x.ID {
				a.proxyForm(c, &x)
				continue
			}
			a.afRow(c, "proxy:"+x.ID, a.afMonogram(c, "proxy:"+x.ID, x.Host), x.Host+":"+strconv.Itoa(x.Port), x.Username, a.afUsed(x.UsedAt), "", func() { a.proxyEdit(&x) })
		}
		if s.editing == "proxy:new" {
			a.proxyForm(c, nil)
		} else {
			help := ""
			if len(f.SavedProxies) == 0 {
				help = a.L.T("af.proxy.why")
			}
			if a.addRow(c, "proxy", a.L.T("af.proxy.add"), help) { // D289: D273's add row
				a.proxyEdit(nil)
			}
		}
	})
}

func (a *App) proxyEdit(x *protocol.ProxyView) {
	s := &a.af
	a.clearForm()
	s.sure, s.sentAt = false, time.Time{}
	if x == nil {
		s.editing = "proxy:new"
		return
	}
	s.editing = "proxy:" + x.ID
	s.proxyAddress = x.Address
}

// proxyForm adds or changes one Exit password. The address holds the user
// name, never the password; the password goes once and is never shown
// again (editing says only that one is kept).
func (a *App) proxyForm(c *ui.Context, x *protocol.ProxyView) {
	t := a.T
	s := &a.af
	a.sep(c)
	ui.Column(c.Key("af-proxy-form")).Gap(t.S3).Padding(t.S4, t.S5).Children(func() {
		a.afInput(c, "proxy-address", a.L.T("af.proxy.address"), &s.proxyAddress, "http://me@proxy.example.com:8080", false, a.afErrAt("af.proxy.address", "", s.proxyAddress))
		keep := ""
		if x != nil {
			keep = a.L.T("af.keep")
		}
		a.afInput(c, "proxy-password", a.L.T("af.proxy.password"), &s.proxyPassword, keep, true, a.afErrAt("af.proxy.password", "", s.proxyPassword))
		uiText(c, a.L.T("af.proxy.note")).FontSize(t.SM).TextColor(t.InkMuted).LineHeight(1.5)
		ok := strings.TrimSpace(s.proxyAddress) != "" && (x != nil || strings.TrimSpace(s.proxyPassword) != "")
		need := missingFields(strings.TrimSpace(s.proxyAddress) == "", "af.proxy.address", x == nil && strings.TrimSpace(s.proxyPassword) == "", "af.proxy.password")
		a.afHomeErr(c)
		a.afMissing(need)
		ui.Row(c).Gap(t.S3).AlignItems(ui.Center).Children(func() {
			if a.button(c, a.L.T("af.save"), btnPrimary, t.ControlSM, t.Surface) {
				if !ok {
					s.missing = need // the Mac walk of 0.0.98: never a Save that silently does nothing
				} else {
					in := protocol.SavedInput{Kind: "proxy", Address: strings.TrimSpace(s.proxyAddress), Password: s.proxyPassword}
					if x != nil {
						in.ID = x.ID
					}
					a.send(protocol.SavedPut{T: "saved_put", Item: in})
					s.sentAt = a.Now()
				}
			}
			if a.button(c, a.L.T("af.cancel"), btnSecondary, t.ControlSM, t.Surface) {
				s.editing = ""
				a.clearForm()
			}
			ui.Box(c).Grow(1)
			if x != nil {
				if s.sure {
					if a.buttonFor(c, a.L.T("af.remove.go"), x.Host, btnSecondary, t.ControlSM, t.Surface) {
						a.send(protocol.SavedRemove{T: "saved_remove", ID: x.ID})
						s.sentAt = a.Now()
					}
				} else if a.buttonFor(c, a.L.T("af.remove"), x.Host, btnText, t.ControlSM, t.Surface) {
					s.sure = true
				}
			}
		})
	})
}
