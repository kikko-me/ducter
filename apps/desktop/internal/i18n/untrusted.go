package i18n

// D780: a task that started from untrusted content asks before its
// branch or PR goes out, and its card says why. The same keys and words as
// the web client (apps/web/src/i18n.ts).

var zhUntrusted = Table{
	"letter.wrote":             "这些话是 %s写的，可能已经过时了。", // D1265
	"untrusted.line":           "这事是从%s来的，内容不是你写的，所以推送之前先问你一声。",
	"untrusted.from.web":       "一个网页",
	"untrusted.from.account":   "一封邮件或文档",
	"untrusted.from.forwarded": "一条转发来的消息",
	"untrusted.from.shared":    "从别的应用分享来的东西",
	"untrusted.from.chat":      "别人发来的消息",
	"untrusted.from.agent":     "另一个 agent 的消息",
	"untrusted.sep":            "、",
	"untrusted.last":           "和",
}

var enUntrusted = Table{
	"letter.wrote":             "These words were written on %s and may be out of date.",
	"untrusted.line":           "This one came from %s, so it asks before anything goes out.",
	"untrusted.from.web":       "a web page you didn't write",
	"untrusted.from.account":   "an email or document you didn't write",
	"untrusted.from.forwarded": "a forwarded message you didn't write",
	"untrusted.from.shared":    "something shared from another app that you didn't write",
	"untrusted.from.chat":      "someone else's message in a chat",
	"untrusted.from.agent":     "another agent's message",
	"untrusted.sep":            ", ",
	"untrusted.last":           " and ",
}

func init() {
	for k, v := range zhUntrusted {
		zh[k] = v
	}
	for k, v := range enUntrusted {
		en[k] = v
	}
}
