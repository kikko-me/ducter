package i18n

// D1288 (design/land.md): Tasks as a map, in the web's words (apps/web/src/i18n-land.ts).

var zhLand = Table{
	"land.up":           "上面：%s在问你",
	"land.down":         "下面：%s在问你",
	"land.show":         "看地图",
	"land.list":         "看列表",
	"land.name":         "任务地图",
	"land.back":         "整张地图",
	"land.say.needs":    "%s 个待你处理",
	"land.say.none":     "没有事要你处理",
	"land.say.empty":    "现在没有任务",
	"land.sub.working":  "%s 个在做",
	"land.sub.waiting":  "%s 个在等",
	"land.sub.failed":   "%s 个没做成",
	"land.sign.asks":    "%s 在问你",
	"land.sign.working": "%s 在做",
	"land.sign.waiting": "%s 在等",
	"land.near":         "走近%s",
	"land.more":         "还有 %s 个",
	"land.open":         "打开看看",
	"land.start":        "新任务",
	"land.rest":         "到点自己做",
	"land.next":         "下次：%s",
	"land.held":         "%s 个在等它",
	"land.lost":         "地图还没拿到，先看列表。",
	"land.st.needs":     "问你一句",
	"land.st.act":       "要你%s",
	"land.st.working":   "正在做",
	"land.st.checking":  "做好了，还在检查",
	"land.st.checks":    "在检查",
	"land.st.stopped":   "刚停下",
	"land.st.left":      "你让它先停",
	"land.st.failed":    "没做成",
	"land.st.done":      "今天做完",
	"land.wait.aside":   "你说过先放着",
	"land.wait.for":     "等%s",
	"land.wait.at":      "%s 接着做",
	"land.wait.some":    "在等",
}

var enLand = Table{
	"land.up":           "Above: %s asks you",
	"land.down":         "Below: %s asks you",
	"land.show":         "Show the map",
	"land.list":         "Show the list",
	"land.name":         "Map of your tasks",
	"land.back":         "Whole map",
	"land.say.needs":    "%s need you",
	"land.say.none":     "Nothing needs you",
	"land.say.empty":    "Nothing on hand",
	"land.sub.working":  "%s under way",
	"land.sub.waiting":  "%s waiting",
	"land.sub.failed":   "%s didn’t work out",
	"land.sign.asks":    "%s asking",
	"land.sign.working": "%s at work",
	"land.sign.waiting": "%s waiting",
	"land.near":         "Go to %s",
	"land.more":         "%s more",
	"land.open":         "Take a look",
	"land.start":        "New task",
	"land.rest":         "Starts by itself when it’s time",
	"land.next":         "Next: %s",
	"land.held":         "%s waiting for it",
	"land.lost":         "The map isn’t here yet. This is the list.",
	"land.st.needs":     "Asks you",
	"land.st.act":       "Needs you to %s",
	"land.st.working":   "Under way",
	"land.st.checking":  "Done; being checked",
	"land.st.checks":    "Being checked",
	"land.st.stopped":   "Just stopped",
	"land.st.left":      "You stopped it",
	"land.st.failed":    "Didn’t work out",
	"land.st.done":      "Done today",
	"land.wait.aside":   "You said to leave it for now",
	"land.wait.for":     "Waiting for %s",
	"land.wait.at":      "Goes on %s",
	"land.wait.some":    "Waiting",
}

func init() {
	for k, v := range zhLand {
		zh[k] = v
	}
	for k, v := range enLand {
		en[k] = v
	}
}
