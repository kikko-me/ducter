package i18n

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Every key has both languages, and the same verbs in each.
func TestTablesMatch(t *testing.T) {
	verbs := regexp.MustCompile(`%(\[\d\])?[a-z]`)
	count := func(s string) int { return len(verbs.FindAllString(s, -1)) }
	for k, v := range zh {
		e, ok := en[k]
		if !ok {
			t.Errorf("%q: no English", k)
			continue
		}
		if count(v) != count(e) {
			t.Errorf("%q: %d verbs in zh, %d in en", k, count(v), count(e))
		}
	}
	for k := range en {
		if _, ok := zh[k]; !ok {
			t.Errorf("%q: no Chinese", k)
		}
	}
}

// Every key the views use is in the tables.
func TestViewsKeysCovered(t *testing.T) {
	dir := filepath.Join("..", "views")
	files, _ := filepath.Glob(filepath.Join(dir, "*.go"))
	fs := token.NewFileSet()
	var missing []string
	seen := 0
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		src, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		file, err := parser.ParseFile(fs, f, src, 0)
		if err != nil {
			t.Fatal(err)
		}
		ast.Inspect(file, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok || len(call.Args) == 0 {
				return true
			}
			sel, ok := call.Fun.(*ast.SelectorExpr)
			if !ok || sel.Sel.Name != "T" {
				return true
			}
			lit, ok := call.Args[0].(*ast.BasicLit)
			if !ok || lit.Kind != token.STRING {
				return true
			}
			key, _ := strconv.Unquote(lit.Value)
			seen++
			if _, ok := zh[key]; !ok {
				missing = append(missing, key)
			}
			return true
		})
	}
	if seen < 40 {
		t.Errorf("found only %d keys in the views", seen)
	}
	sort.Strings(missing)
	if len(missing) > 0 {
		t.Errorf("keys missing from the tables: %v", missing)
	}
	// Keys built from states.
	for _, s := range []string{"queued", "working", "needs_you", "blocked", "done_claimed", "done", "failed", "dropped", "superseded"} {
		if _, ok := zh["state."+s]; !ok {
			t.Errorf("state.%s missing", s)
		}
	}
	for _, s := range []string{"go", "hold", "reply", "default"} {
		if _, ok := zh["decision.resolved."+s]; !ok {
			t.Errorf("decision.resolved.%s missing", s)
		}
	}
}

func TestNoCourtVocabulary(t *testing.T) {
	banned := []string{"准", "驳", "奏", "批", "陛下", "approve", "reject", "seal", "throne"}
	for _, table := range []Table{zh, en} {
		for k, v := range table {
			// 批量 (in bulk) is Feishu's own console label, 批量导入/导出权限 (D885), not 朱批.
			v = strings.ReplaceAll(v, "批量", "")
			// 准备 (getting ready) is 准备好了吗 / Ready check (D890), not 准奏.
			v = strings.ReplaceAll(v, "准备", "")
			// 时间不准 / 调准 (a computer's clock that is off, D1212) is a clock's own word.
			v = strings.NewReplacer("时间不准", "", "时间调准", "").Replace(v)
			for _, b := range banned {
				if strings.Contains(strings.ToLower(v), b) {
					t.Errorf("%q = %q uses %q", k, v, b)
				}
			}
		}
	}
}

// D831 (design/auto.md §10): the Keep is called Auto. The Mac's
// shown values for the Keep's own words, the mention group and slash entry,
// Past tasks' tab and link, the day line and Kimi's terms never keep the old
// words, except keep.file.gone* (brief d owns their rows).
func TestKeepsCalledAuto(t *testing.T) {
	old := []string{"看守", "Looking after", "looking after"}
	keys := map[string]bool{}
	for k := range zhKeep {
		if !strings.HasPrefix(k, "keep.file.gone") {
			keys[k] = true
		}
	}
	for k := range zhMentions {
		if strings.HasPrefix(k, "mention.group.keeps") || strings.HasPrefix(k, "slash.keep") {
			keys[k] = true
		}
	}
	keys["og.tab"] = true
	keys["og.link"] = true
	keys["og.empty"] = true
	keys["day.after.keep"] = true
	keys["ag.kimi.terms"] = true
	for _, table := range []Table{zh, en} {
		for k := range keys {
			v, ok := table[k]
			if !ok {
				t.Errorf("%q missing from the tables", k)
				continue
			}
			for _, o := range old {
				if strings.Contains(v, o) {
					t.Errorf("%q = %q keeps %q", k, v, o)
				}
			}
		}
		// The words the person reads, exactly.
		if table["keep.section"] != "Auto" || table["keep.peers.link"] != "Auto" {
			t.Errorf("keep.section / keep.peers.link = %q / %q, want Auto", table["keep.section"], table["keep.peers.link"])
		}
	}
	if zh["keep.kicker"] != "%s 的 Auto" || zh["keep.life.on"] != "运行中" || zh["keep.stop"] != "结束" || zh["keep.stop.keep"] != "留着" ||
		zh["og.link"] != "Auto %d 个" || zh["day.after.keep"] != "「%s」开始跑了" {
		t.Errorf("zh Auto words drifted: kicker=%q life.on=%q stop=%q keep=%q og.link=%q day=%q",
			zh["keep.kicker"], zh["keep.life.on"], zh["keep.stop"], zh["keep.stop.keep"], zh["og.link"], zh["day.after.keep"])
	}
	if en["keep.kicker"] != "%s's Auto" || en["og.link"] != "Auto %d" || en["day.after.keep"] != "Started “%s”" {
		t.Errorf("en Auto words drifted: kicker=%q og.link=%q day=%q", en["keep.kicker"], en["og.link"], en["day.after.keep"])
	}
}

func TestDetect(t *testing.T) {
	t.Setenv("DUCTER_LOCALE", "")
	t.Setenv("LANG", "")
	if l := Detect([]string{"zh-Hans-CN", "en"}); l != ZH {
		t.Errorf("zh-Hans: %v", l)
	}
	if l := Detect([]string{"ja", "en-US"}); l != EN {
		t.Errorf("ja, en: %v", l)
	}
	t.Setenv("DUCTER_LOCALE", "en")
	if l := Detect([]string{"zh-CN"}); l != EN {
		t.Errorf("override: %v", l)
	}
	if got := New(EN).T("decision.default.go", "5 min", "rebase"); got != "If you don't answer, in 5 min I'll go with “rebase”. It can be undone." {
		t.Errorf("en order: %q", got)
	}
}

// D292: any tag reads the first table on its chain; Locale keeps the tag.
func TestLocaleChain(t *testing.T) {
	for tag, want := range map[Lang]Lang{"ko": EN, "zh-TW": ZH, "zh-Hant": ZH, "en-GB": EN, "": EN, "xx-bogus!": EN} {
		if s := New(tag); s.Lang != want {
			t.Errorf("New(%q).Lang = %q, want %q", tag, s.Lang, want)
		}
	}
	if s := New("ko_KR"); s.Locale != "ko-KR" {
		t.Errorf("Locale = %q", s.Locale)
	}
	t.Setenv("DUCTER_LOCALE", "")
	t.Setenv("LANG", "C")
	if l := Detect([]string{"ko-KR", "zh-CN"}); l != ZH {
		t.Errorf("ko, zh: %v", l)
	}
	if l := Detect([]string{"ko-KR"}); l != EN {
		t.Errorf("ko: %v", l)
	}
	t.Setenv("LANG", "zh_CN.UTF-8")
	if l := Detect(nil); l != ZH {
		t.Errorf("LANG: %v", l)
	}
	if got := FromText("안녕하세요, 도와줄 수 있나요?"); got != "ko" {
		t.Errorf("FromText ko: %q", got)
	}
}

func TestCalDates(t *testing.T) {
	at := time.Date(2026, 11, 18, 9, 0, 0, 0, time.Local)
	now := time.Date(2026, 11, 16, 9, 0, 0, 0, time.Local)
	next := now.AddDate(1, 0, 0)
	for _, c := range []struct{ got, want string }{
		{CalDate(ZH, at, now), "11 月 18 日" + calNBSP + "周三"},
		{CalDate(ZH, at, next), "2026 年 11 月 18 日" + calNBSP + "周三"},
		{CalDate(EN, at, now), "Wed, Nov 18"},
		{CalDate("ko", at, next), "Wed, Nov 18, 2026"},
		{CalMD(ZH, at), "11 月 18 日"},
		{CalMD(EN, at), "Nov 18"},
		{CalRange(ZH, now, at), "11 月 16 日–18 日"},
		{CalRange(EN, now, at), "Nov 16–18"},
		{CalRange(EN, now, at.AddDate(0, 1, 0)), "Nov 16–Dec 18"},
	} {
		if c.got != c.want {
			t.Errorf("got %q, want %q", c.got, c.want)
		}
	}
}

func TestPluralKeys(t *testing.T) {
	en := New(EN)
	if got := en.N("conv.new", 1); got != en.T("conv.new.one") {
		t.Errorf("N one: %q", got)
	}
	if got := en.N("no.such.key", 2); got != "no.such.key" {
		t.Errorf("N missing: %q", got)
	}
}

func TestFromText(t *testing.T) {
	for text, want := range map[string]Lang{"帮我修 CI": ZH, "fix the flaky test": EN, "ok": "", "123 !": ""} {
		if got := FromText(text); got != want {
			t.Errorf("%q: %q, want %q", text, got, want)
		}
	}
}

func TestChineseNameSitsFlush(t *testing.T) {
	zh := New(ZH)
	if got := zh.T("empty.conversation.title", "小鸭"); got != "你好，我是小鸭。" {
		t.Errorf("got %q", got)
	}
	if got := zh.T("face.done", "小鸭"); got != "小鸭刚做完一个任务" {
		t.Errorf("got %q", got)
	}
	if got := zh.T("face.done", "Ducter"); got != "Ducter 刚做完一个任务" {
		t.Errorf("got %q", got)
	}
}

// D831: every field of an Auto's file names itself in both languages, as the
// web's KEEP_SPEC_FIELD_WORDS does (packages/protocol/src/keep-spec.ts).
func TestAutoFieldWords(t *testing.T) {
	fields := []string{"ducter", "title", "run", "keeper", "every", "at", "watches", "address", "a-day", "until", "speaks", "limits", "agent", "where", "needs", "said", "owner", "policy"}
	for _, lang := range []Lang{ZH, EN} {
		for _, f := range fields {
			if KeepSpecFieldWords[lang][f] == "" {
				t.Errorf("%s: field %q has no words", lang, f)
			}
		}
		if got := New(lang).FieldWord("a-day"); got == "" || got == "a-day" {
			t.Errorf("%s: a-day reads %q", lang, got)
		}
	}
	if got := New(ZH).FieldWord("unheard-of"); got != "unheard-of" {
		t.Errorf("an unknown field says %q, not its own name", got)
	}
}
