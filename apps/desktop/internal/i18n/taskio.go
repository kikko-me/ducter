package i18n

// D677 (1): the opened task shows the work. What Ducter told the task as one
// line, a result as a card, a restatement folded, a turn's work as counts.
// The web mirrors this table whole (apps/web/src/i18n-taskio.ts;
// apps/web/test/words.test.ts keeps them equal).

var zhTaskio = Table{
	"relay.merged":          "%s 告诉它 %s 合进去了",
	"relay.closed":          "%s 告诉它 %s 被关掉了",
	"relay.changes":         "%s 转来 %s 的修改请求",
	"relay.review":          "%s 转来 %s 的评审",
	"relay.comment":         "%s 转来 %s 的留言",
	"relay.ci_failed":       "%s 告诉它 %s 有检查没过",
	"relay.ci":              "%s 告诉它 %s 的检查跑完了",
	"relay.push":            "%s 告诉它 %s 有新的提交",
	"relay.other":           "%s 转来另一个任务关于 %s 的消息",
	"relay.news":            "%s 告诉它 %s 有新消息",
	"relay.said":            "%s 跟它说了几句",
	"relay.waits":           "%s 有话给它，等它接着做时再说",
	"relay.waits.many":      "%s 有 %d 条消息给它，等它接着做时再说",
	"relay.yours":           "%s 把你的话转给了它",
	"relay.more":            "还有 %d 条",
	"relay.counts":          "%d/%d 通过",
	"relay.open":            "看它收到的原文",
	"again.one":             "又确认了一次，没有变化",
	"again.many":            "又确认了 %d 次，没有变化",
	"result.done":           "做完了",
	"result.progress":       "进展",
	"result.needs_input":    "要你定",
	"result.blocked":        "在等",
	"result.failed":         "没成",
	"result.dropped":        "不做了",
	"result.said":           "它的原话",
	"result.card.files":     "%d 个文件",
	"result.card.files.one": "1 个文件",
	"work.edits":            "改了 %d 个文件",
	"work.edits.one":        "改了 1 个文件",
	"work.cmds":             "跑了 %d 条命令",
	"work.cmds.one":         "跑了 1 条命令",
}

var enTaskio = Table{
	"relay.merged":          "%s told it %s merged",
	"relay.closed":          "%s told it %s was closed",
	"relay.changes":         "%s passed on changes %s asked for",
	"relay.review":          "%s passed on %s's review",
	"relay.comment":         "%s passed on a comment from %s",
	"relay.ci_failed":       "%s told it a check failed on %s",
	"relay.ci":              "%s told it %s's checks finished",
	"relay.push":            "%s told it %s has a new push",
	"relay.other":           "%s passed on another task's word on %s",
	"relay.news":            "%s told it there's news on %s",
	"relay.said":            "%s had a word with it",
	"relay.waits":           "%s has something for it, for when it goes on",
	"relay.waits.many":      "%s has %d things for it, for when it goes on",
	"relay.yours":           "%s passed on your words",
	"relay.more":            "%d more",
	"relay.counts":          "%d/%d passed",
	"relay.open":            "See what it was told",
	"again.one":             "Checked again, nothing changed",
	"again.many":            "Checked again %d times, nothing changed",
	"result.done":           "Done",
	"result.progress":       "Progress",
	"result.needs_input":    "Needs you",
	"result.blocked":        "Waiting",
	"result.failed":         "Didn't work",
	"result.dropped":        "Dropped",
	"result.said":           "Its own words",
	"result.card.files":     "%d files",
	"result.card.files.one": "1 file",
	"work.edits":            "edited %d files",
	"work.edits.one":        "edited 1 file",
	"work.cmds":             "ran %d commands",
	"work.cmds.one":         "ran 1 command",
}

func init() {
	for k, v := range zhTaskio {
		zh[k] = v
	}
	for k, v := range enTaskio {
		en[k] = v
	}
}
