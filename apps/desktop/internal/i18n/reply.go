package i18n

// D236: 回复 / Reply to one message. The same keys and words as the web
// client (apps/web/src/i18n.ts, reply.*).

var zhReply = Table{
	"reply.action": "回复",
	"reply.part":   "回复这段",
	"reply.cancel": "取消回复",
	"reply.you":    "你",
	"reply.copy":   "拷贝",
	"reply.copied": "已拷贝",
	"reply.pics":   "%d 张图片",
	"reply.to":     "回复 %s",
	"reply.own":    "接着说",
	"reply.jump":   "回到 %s 的这条",
	"reply.gone":   "那条在更早的对话里，这里翻不到了。",
	// D737 (#307): 引用 / Quote, the web's i18n-quotes.ts.
	"quote.action":      "引用",
	"quote.note.place":  "说说这段（可以不写）",
	"quote.chips":       "引用的几段",
	"quote.remove":      "去掉这段引用",
	"quote.clear":       "清空",
	"quote.clear.about": "清空全部引用",
	"quote.max":         "一次最多引用 8 段",
	// D1160: lines of a change.
	"lines.send.one":     "把 %d 条发给它",
	"lines.send.n":       "把 %d 条发给它",
	"lines.quote":        "引用这一行",
	"lines.changed":      "%s 这里的代码已经变了，原来是：",
	"lines.changed.mark": "已变",
	"lines.away":         "%s 不在下面的内容里，原来是：",
}

var enReply = Table{
	"reply.action": "Reply",
	"reply.part":   "Reply to this part",
	"reply.cancel": "Cancel reply",
	"reply.you":    "You",
	"reply.copy":   "Copy",
	"reply.copied": "Copied",
	"reply.pics":   "%d picture(s)",
	"reply.to":     "Reply to %s",
	"reply.own":    "Add to this",
	"reply.jump":   "Back to this message from %s",
	"reply.gone":   "That message is further back than this screen goes.",
	// D737 (#307): 引用 / Quote, the web's i18n-quotes.ts.
	"quote.action":      "Quote",
	"quote.note.place":  "About this part (optional)",
	"quote.chips":       "Quoted parts",
	"quote.remove":      "Remove this quote",
	"quote.clear":       "Clear",
	"quote.clear.about": "Clear all quotes",
	"quote.max":         "Up to 8 quotes at a time",
	// D1160: lines of a change.
	"lines.send.one":     "Send %d note",
	"lines.send.n":       "Send %d notes",
	"lines.quote":        "Quote this line",
	"lines.changed":      "%s reads differently now. It was:",
	"lines.changed.mark": "changed",
	"lines.away":         "%s isn't in what's below. It was:",
}

func init() {
	for k, v := range zhReply {
		zh[k] = v
	}
	for k, v := range enReply {
		en[k] = v
	}
}
