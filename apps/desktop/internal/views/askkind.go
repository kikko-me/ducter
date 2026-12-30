package views

// D642 (design/calendar.md §6.2): the one drawn mark each Go card carries at its leading edge.
// One family with Done for you's pictures (D314): SVG path data on a 20-point grid, stroked 1.6
// with round ends, held equal to the web's table by fixtures/ask-kind-glyphs.json and
// askkind_test.go. The calendar's own mark is its date leaf; this table is every other kind.

import (
	"strings"
	"sync"

	"github.com/egoist/mygo/ui"

	"github.com/wey-gu/ducter/apps/desktop/internal/protocol"
	"github.com/wey-gu/ducter/apps/desktop/internal/store"
)

const askKindStroke = 1.6

var askKindGlyphs = map[string]string{
	"ask":      "M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM8.2 8.2a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.3v.4M10 14.1h.01",
	"mail":     "M3.5 5.5h13v9h-13zM3.8 6.1 10 10.8l6.2-4.7",
	"message":  "M4.2 4.8h11.6a1.7 1.7 0 0 1 1.7 1.7v6a1.7 1.7 0 0 1-1.7 1.7H9.3l-3.6 2.7v-2.7H4.2a1.7 1.7 0 0 1-1.7-1.7v-6a1.7 1.7 0 0 1 1.7-1.7z",
	"call":     "M6.2 3.8h2.1l1.1 3.3-1.7 1.2a8 8 0 0 0 4 4l1.2-1.7 3.3 1.1v2.1a1.7 1.7 0 0 1-1.9 1.7A12.3 12.3 0 0 1 4.5 5.7a1.7 1.7 0 0 1 1.7-1.9z",
	"pay":      "M3.5 6h13v8.6h-13zM3.5 8.9h13M6 12.1h3.2",
	"cart":     "M4.8 7h10.4l-.9 9.4H5.7zM7.5 7V5.9a2.5 2.5 0 0 1 5 0V7",
	"pr":       "M6 6.6v6.8M6 3.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM6 13.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM14 13.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM14 13.4V8.1a2.6 2.6 0 0 0-2.6-2.6H8.8M10.7 3.6 8.8 5.5l1.9 1.9",
	"issue":    "M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM10 8.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z",
	"comment":  "M4.2 4.8h11.6a1.7 1.7 0 0 1 1.7 1.7v6a1.7 1.7 0 0 1-1.7 1.7H9.3l-3.6 2.7v-2.7H4.2a1.7 1.7 0 0 1-1.7-1.7v-6a1.7 1.7 0 0 1 1.7-1.7zM6.6 8.4h6.8M6.6 11.2h4.6",
	"close":    "M10 3.2a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6zM6.7 10.1l2.2 2.2 4.4-4.4",
	"file":     "M5 3.5h6.4L15 7.1v9.4H5zM11.4 3.5v3.6H15M7.6 10.6h4.8M7.6 13.4h3.2",
	"todo":     "M4 5.2h3.2v3.2H4zM9.5 6.8h6.5M4 11.6h3.2v3.2H4zM9.5 13.2h6.5",
	"reminder": "M10 4.4a5.6 5.6 0 1 0 0 11.2 5.6 5.6 0 0 0 0-11.2zM10 7.4V10l1.9 1.2M5.7 3.4 3.8 5.1M14.3 3.4l1.9 1.7M7.4 17.6h5.2",
	"signin":   "M4.5 3.5h8v13h-8zM12.5 10h5M15 7.5 17.5 10 15 12.5",
	"key":      "M12.6 11.2a3.6 3.6 0 1 0-3.4-2.4L4 14v2.2h2.4v-1.6H8v-1.6h1.6l1.3-1.3a3.6 3.6 0 0 0 1.7-.5zM13 6.6h.01",
	"phone":    "M6.5 3h7v14h-7zM9 14.8h2",
	"computer": "M4 5.5h12v7H4zM2.8 14.5h14.4M8 14.5h4",
	"plugin":   "M7 3.5v3M13 3.5v3M5.5 6.5h9v3.2a4.5 4.5 0 0 1-9 0zM10 14.2v3",
	"trust":    "M10 3.2 15.5 5v5.1c0 3.2-2.2 5.5-5.5 6.7-3.3-1.2-5.5-3.5-5.5-6.7V5z",
	"repeat":   "M4.2 8.4a5.8 5.8 0 0 1 10.3-2.6M15.8 11.6A5.8 5.8 0 0 1 5.5 14.2M14.5 3.5v3.2h-3.2M5.5 16.5v-3.2h3.2",
	"tunnel":   "M3.5 12.5h13M5 12.5V9a5 5 0 0 1 10 0v3.5",
	"draft":    "M4.5 15.5l1-3.5 7.6-7.6a1.6 1.6 0 0 1 2.3 2.3L7.8 14.3zM11.8 5.7l2.4 2.4",
	"send":     "M3.6 9.6 16.2 4l-4.6 12.4-2.9-5.1zM8.7 11.3 16.2 4",
	"offer":    "M10 3.2l1.7 4.4 4.4 1.7-4.4 1.7L10 15.4l-1.7-4.4L3.9 9.3l4.4-1.7z",
}

var (
	askKindPathMu sync.Mutex
	askKindPaths  = map[string]*ui.Path{}
)

// askKindPath parses a kind's path once.
func askKindPath(kind string) *ui.Path {
	d, ok := askKindGlyphs[kind]
	if !ok {
		d = askKindGlyphs["ask"]
	}
	askKindPathMu.Lock()
	defer askKindPathMu.Unlock()
	if p, ok := askKindPaths[kind]; ok {
		return p
	}
	p, _ := ui.ParsePath(d)
	askKindPaths[kind] = p
	return p
}

// drawAskKind is a card's mark on the 20-point grid, in one ink.
func drawAskKind(kind string, col ui.Color) func(p *ui.Painter, r ui.Rect) {
	path := askKindPath(kind)
	return func(p *ui.Painter, r ui.Rect) {
		s := min(r.W, r.H) / 20
		x0, y0 := r.X+(r.W-20*s)/2, r.Y+(r.H-20*s)/2
		p.Transform(ui.Scaling(s, s).Then(ui.Translation(x0, y0)), 0, 0, func() {
			p.StrokePath(path, askKindStroke, col)
		})
	}
}

// askKind is the card's kind, inferred from the fields the home already sends: the view never
// invents a kind. The calendar answers "" (its date leaf is its mark, and richer than a glyph).
func askKind(d *store.DecisionState) string {
	switch {
	case d.Cal != nil:
		return ""
	case d.Call != nil:
		return "call"
	case d.Pay != nil:
		return "pay"
	case d.Checkout != nil:
		return "cart"
	case d.Draft != nil:
		return "draft"
	case d.Src != nil:
		return srcKind(d.Src)
	case d.SignIn != nil || d.DeviceSignIn != nil:
		return "signin"
	case d.Key != nil || d.CopyKey != nil || d.Fill != nil:
		return "key"
	case d.Phone != nil || d.Handset != nil:
		return "phone"
	case d.Computer != nil || d.Where != nil || d.Closing != nil:
		return "computer"
	case d.MemPlugin != nil:
		return "plugin"
	case d.Trust != nil:
		return "trust"
	case d.Sender != nil || d.Asker != nil || d.Saying != nil:
		return "message"
	case d.RoutineID != "" || d.Loop != nil:
		return "reminder"
	case d.Offer:
		return "offer"
	case d.Keep != nil && (d.Keep.Ask == "words" || d.Keep.Ask == "set" || d.Keep.Ask == "cap"):
		return "ask" // D1221: the lines of a change are not what the card is for
	case d.FindID != "":
		return askedKind(d)
	}
	return askedKind(d)
}

// askedKind reads a generic card's own action words: a card that sends a file ("Send this file to
// Sam?") is the file page, not a question in a ring. A plain question keeps the honest ask mark.
func askedKind(d *store.DecisionState) string {
	text := " " + strings.ToLower(d.GoLabel+" "+d.Question) + " "
	g := strings.ToLower(d.GoLabel)
	send := hasAny(text, "send", "share", "attach", "upload", "forward", "email", "mail", "message", "post", "发", "发送", "寄", "传给", "上传", "转发")
	file := hasAny(text, "file", "document", "attachment", "pdf", "doc", "sheet", "slide", "image", "photo", "picture", "screenshot", "文件", "文档", "附件", "图片", "照片", "表格", "幻灯片", "压缩包", "截图")
	if (send || hasAny(text, "上传", "attach", "upload")) && file {
		return "file"
	}
	if send && hasAny(text, "mail", "email", "邮件", "邮箱") {
		return "mail"
	}
	if send && hasAny(text, "message", "chat", "text", "消息", "聊天", "发言") {
		return "message"
	}
	if hasAny(g, "draft", "write", "compose", "拟", "写", "起草") && hasAny(text, "reply", "replies", "回复", "回信") {
		return "draft"
	}
	if hasAny(g, "comment", "评论", "留言") {
		return "comment"
	}
	if hasAny(g, "close", "关闭", "关掉", "收起") {
		return "close"
	}
	if hasAny(g, "merge", "open", "post", "review", "合并", "开", "评审", "提交") && hasAny(text, "pull request", " pr ", "#", "分支") {
		return "pr"
	}
	if hasAny(g, "call", "phone", "dial", "电话", "打电话") {
		return "call"
	}
	if hasAny(g, "checkout", "结账", "下单") {
		return "cart"
	}
	if hasAny(g, "pay", "payment", "付款", "支付") {
		return "pay"
	}
	if hasAny(g, "remind", "reminder", "wake", "alarm", "提醒", "叫醒", "闹钟") {
		return "reminder"
	}
	if hasAny(g, "sign in", "log in", "signin", "登录", "登陆") {
		return "signin"
	}
	return "ask"
}

func hasAny(s string, words ...string) bool {
	for _, w := range words {
		if strings.Contains(s, w) {
			return true
		}
	}
	return false
}

// srcKind is a to-do source card's mark by what it writes and where.
func srcKind(src *protocol.SourceAsk) string {
	github := src.Item.Kind == "github"
	switch src.Kind {
	case "review", "reviews", "group_review", "group_review_failed":
		if github {
			return "pr"
		}
		return "comment"
	case "write":
		if github && src.Close {
			return "close"
		}
		if github {
			return "comment"
		}
		return "todo"
	case "hand_comment":
		if github {
			return "comment"
		}
		return "todo"
	case "closed":
		return "close"
	case "trust":
		return "trust"
	case "where_rule":
		return "computer"
	case "plan":
		return "todo"
	case "batch", "offer", "picks":
		return "todo"
	}
	return "todo"
}
