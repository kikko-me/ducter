package i18n

// D190: 看它上网 / Watch it browse, and taking turns in Ducter's own browser.
// The same keys and words as the phone (apps/web/src/i18n.ts). Glossary:
// design/product-model.md (换我来 / My turn, 还给它 / Hand it back).
var zhBrowser = Table{
	"live.watch":         "查看",
	"live.watch.title":   "看它上网",
	"live.using":         "%s 正在用它",
	"live.myturn":        "接手",
	"live.handback":      "还给它",
	"live.close":         "关闭",
	"live.forward":       "前进",
	"live.yourturn":      "现在你在用。它看不见这个页面，也不会动它。",
	"live.elsewhere":     "你正在另一台设备上用它",
	"live.nopage":        "它还没打开网页。一打开，这里就能看到。",
	"live.address":       "网址",
	"live.address.hint":  "输入网址",
	"live.badurl":        "这里只能打开 http 或 https 的网页",
	"live.doing.open":    "正在打开 %s",
	"live.doing.read":    "正在看这一页",
	"live.doing.click":   "正在点「%s」",
	"live.doing.click.0": "正在点",
	"live.doing.type":    "正在填写「%s」",
	"live.doing.type.0":  "正在输入",
	"live.doing.press":   "正在按 %s",
	"live.doing.scroll":  "正在翻页",
	"live.doing.back":    "正在后退",
	"live.doing.tab":     "切换到了另一个标签页",
	"live.doing.shot":    "正在截图",

	// D1230: it can't start on a computer: that computer's card.
	"ability.reason.browser_line":        "如果确定没有别的程序在用它，运行下面这行就能打开。",
	"ability.reason.browser_deps.tap":    "这台还缺 Chrome 要用的几个系统库。在这台上运行一次下面这行，再点「再试一次」。",
	"ability.reason.browser_sandbox.tap": "这台的系统不让 Chrome 开它的安全沙盒。在这台上运行一次下面这行（只给 Ducter 的 Chrome 放行），再点「再试一次」。",
	"ability.reason.browser_image.tap":   "这个容器的镜像旧了，缺 Chrome 要用的系统库，新镜像里有。在放 compose.yaml 的文件夹里运行下面这行，再试一次。",
}

var enBrowser = Table{
	"live.watch":         "Watch",
	"live.watch.title":   "Watch it browse",
	"live.using":         "%s is using it",
	"live.myturn":        "My turn",
	"live.handback":      "Hand it back",
	"live.close":         "Close",
	"live.forward":       "Forward",
	"live.yourturn":      "It's your turn. It can't see this page or touch it.",
	"live.elsewhere":     "You're using it on another device",
	"live.nopage":        "It hasn't opened a page yet. You'll see it here as soon as it does.",
	"live.address":       "Web address",
	"live.address.hint":  "Type a web address",
	"live.badurl":        "Only http and https pages open here",
	"live.doing.open":    "Opening %s",
	"live.doing.read":    "Reading the page",
	"live.doing.click":   "Clicking “%s”",
	"live.doing.click.0": "Clicking",
	"live.doing.type":    "Typing in “%s”",
	"live.doing.type.0":  "Typing",
	"live.doing.press":   "Pressing %s",
	"live.doing.scroll":  "Scrolling",
	"live.doing.back":    "Going back",
	"live.doing.tab":     "Switched tabs",
	"live.doing.shot":    "Taking a screenshot",

	// D1230: it can't start on a computer: that computer's card.
	"ability.reason.browser_line":        "If you're sure no other program is using it, this line lets it open.",
	"ability.reason.browser_deps.tap":    "Chrome needs a few system libraries this device doesn't have yet. Run this line on it once, then tap Try again.",
	"ability.reason.browser_sandbox.tap": "This system doesn't let Chrome start its security sandbox. Run this line on it once (it allows only Ducter's Chrome), then tap Try again.",
	"ability.reason.browser_image.tap":   "This container's image is older than Chrome needs; a newer one has the system libraries. Run this line in the folder with compose.yaml, then try again.",
}

func init() {
	for k, v := range zhBrowser {
		zh[k] = v
	}
	for k, v := range enBrowser {
		en[k] = v
	}
}
