package i18n

// D297, 额度 / limit: a task whose agent's usage limit ran out rests until
// the reset and carries on by itself; the card's two actions; the choice to
// hand it to another AI agent right away; On hand's group of tasks on one
// account; the transcript's lines. The same keys and words as the web client
// (apps/web/src/i18n-limits.ts). No " · " joins (D291).

var zhLimits = Table{
	"wait.cause.pr":          "都在等 #%s：%s",
	"wait.cause.pr.bare":     "都在等 #%s",
	"wait.cause.device":      "都在等 %s 连上",
	"wait.cause.check":       "都在等：%s",
	"wait.cause.on":          "有任务正在做它",
	"wait.cause.checks":      "检查正在跑",
	"wait.cause.none":        "检查没全过，还没人在改",
	"wait.cause.n":           "%d 个任务",
	"wait.yours":             "等你：%s",
	"row.waited.min":         "等了 %d 分钟",
	"row.waited.hour":        "等了 %d 小时",
	"row.waited.day":         "等了 %d 天",
	"row.silent":             "在做，%d 分钟没有新消息",
	"row.silent.h":           "在做，%d 小时没有新消息",
	"limit.state":            "额度 %s 恢复",
	"limit.state.unknown":    "等额度恢复",
	"limit.line":             "等 %s 的额度恢复",
	"limit.back.unknown":     "额度恢复后接着做，%s 先去试一次",
	"limit.handoff":          "现在换 %s 接着做",
	"limit.cancel":           "先停下",
	"limit.auto":             "以后额度用完，直接换别的 AI agent 接着做",
	"limit.met":              "额度恢复了，接着做",
	"limit.group":            "%s 的额度 %s 恢复",
	"limit.group.unknown":    "%s 的额度用完了",
	"limit.group.on":         "%[2]s 上 %[1]s 的额度 %[3]s 恢复",
	"limit.group.unknown.on": "%[2]s 上 %[1]s 的额度用完了",
	"limit.group.n":          "这 %d 个到时一起接着做",
	"note.limit":             "%s 的额度用完了",
	"wake.limit":             "%s 的额度恢复了，接着做",
}

var enLimits = Table{
	"wait.cause.pr":          "All waiting for #%s: %s",
	"wait.cause.pr.bare":     "All waiting for #%s",
	"wait.cause.device":      "All waiting for %s to connect",
	"wait.cause.check":       "All waiting for: %s",
	"wait.cause.on":          "A task is working on it",
	"wait.cause.checks":      "Checks running",
	"wait.cause.none":        "Some checks failed; nobody is on it yet",
	"wait.cause.n":           "%d tasks",
	"wait.yours":             "Waiting for you: %s",
	"row.waited.min":         "waiting %d min",
	"row.waited.hour":        "waiting %d h",
	"row.waited.day":         "waiting %d days",
	"row.silent":             "Working, nothing new for %d min",
	"row.silent.h":           "Working, nothing new for %d h",
	"limit.state":            "Limit resets %s",
	"limit.state.unknown":    "Waiting for the limit",
	"limit.line":             "Waiting until %s's limit resets",
	"limit.back.unknown":     "It carries on once the limit is back, and tries again at %s",
	"limit.handoff":          "Hand it to %s now",
	"limit.cancel":           "Stop here",
	"limit.auto":             "Next time a limit runs out, hand it to another AI agent right away",
	"limit.met":              "The limit is back, carrying on",
	"limit.group":            "%s's limit resets %s",
	"limit.group.unknown":    "%s's limit ran out",
	"limit.group.on":         "%s's limit on %s resets %s",
	"limit.group.unknown.on": "%s's limit on %s ran out",
	"limit.group.n":          "These %d carry on together then",
	"note.limit":             "%s's limit ran out",
	"wake.limit":             "%s's limit came back, carrying on",
}

func init() {
	for k, v := range zhLimits {
		zh[k] = v
	}
	for k, v := range enLimits {
		en[k] = v
	}
}
