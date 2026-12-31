// Package zhbreak finds where a Chinese line may break (D827, "Chinese lines break between
// words"): between words that a phrase model and the platform's own word segmenter both see, never
// inside a word. It is the Mac's copy of the web's phrases.ts, rule for rule.
//
// The platform's segmenter alone (Core Foundation's word tokenizer here, ICU's Intl.Segmenter on
// the web) splits common words into single characters (时/段, 密/钥, 改/动); BudouX's Simplified
// Chinese model alone (google/budoux, Apache-2.0; phrase_zh.json is its zh-hans.json byte for byte,
// as the web's phrase-zh.json is) splits others (免/打/扰, 合/并). Where both start a word their
// mistakes mostly cancel. A piece of one character left between two such starts then leans on its
// neighbour: a particle (的, 了, 吗…) on the word before it, anything else on the word after it.
package zhbreak

import (
	_ "embed"
	"encoding/json"
	"strings"
	"sync"
	"unicode"
)

//go:embed phrase_zh.json
var modelJSON []byte

var (
	modelOnce sync.Once
	model     map[string]map[string]int
	total     int
)

func load() {
	modelOnce.Do(func() {
		if err := json.Unmarshal(modelJSON, &model); err != nil {
			panic("zhbreak: phrase_zh.json: " + err.Error())
		}
		for _, t := range model {
			for _, v := range t {
				total += v
			}
		}
	})
}

// invisible are the characters the scoring looks through: the joiners and breaks line breaking puts in.
func invisible(r rune) bool {
	switch r {
	case '\u200b', '\u200c', '\u200d', '\u2060', '\ufeff', '\u00ad':
		return true
	}
	return false
}

// PhraseStarts is BudouX's phrase starts in rs, as rune indexes (never 0); invisible joiners are
// looked through.
func PhraseStarts(rs []rune) []int {
	load()
	chars := make([]string, 0, len(rs))
	at := make([]int, 0, len(rs))
	for k, r := range rs {
		if invisible(r) {
			continue
		}
		if r == '\u2005' || r == '\u00a0' {
			r = ' '
		}
		chars = append(chars, string(r))
		at = append(at, k)
	}
	g := func(table, key string) int { return model[table][key] }
	var out []int
	n := len(chars)
	for i := 1; i < n; i++ {
		score := -total
		c, d := chars[i-1], chars[i]
		if i > 2 {
			score += 2 * (g("UW1", chars[i-3]) + g("TW1", chars[i-3]+chars[i-2]+c))
		}
		if i > 1 {
			score += 2 * (g("UW2", chars[i-2]) + g("BW1", chars[i-2]+c) + g("TW2", chars[i-2]+c+d))
		}
		score += 2 * (g("UW3", c) + g("UW4", d) + g("BW2", c+d))
		if i+1 < n {
			score += 2 * (g("UW5", chars[i+1]) + g("BW3", d+chars[i+1]) + g("TW3", c+d+chars[i+1]))
		}
		if i+2 < n {
			score += 2 * (g("UW6", chars[i+2]) + g("TW4", d+chars[i+1]+chars[i+2]))
		}
		if score > 0 {
			out = append(out, at[i])
		}
	}
	return out
}

// wordStarts is the platform's word starts in rs (rune indexes, never 0), or nil where it has
// none (zhbreak_darwin.go: Core Foundation's tokenizer).
var wordStarts func(rs []rune) []int

// ClauseEnd is the punctuation that ends a clause: a run before it keeps its last Tail together.
const ClauseEnd = "，。；：？！、"

// WholeRun is the longest run of Chinese kept whole: the clause first, its words only when longer.
const WholeRun = 6

// LongName: a run after a Latin name this long (「Ada's MacBook Air 上的任何一个」) opens its phrases once it is
// longer than Tail: the name keeps the run beside it, and the two whole are wider than a narrow line.
const LongName = 12

// Tail is how many characters a run before a clause's end (or the text's) keeps together at least.
const Tail = 4

// LeansBack is one character that leans on the word before it (的 of 我的, 了 of 好了); any other
// leans on the next.
const LeansBack = "的地得了着过吗呢吧啊呀么们里上下性者化度时前后"

// NeverStarts is a suffix no word starts with, where both models still split (文件/夹, 浏览/器).
const NeverStarts = "夹器员们性者化率钟"

// KeepWhole is a name the glossary gives as one word, which both models read as two (聊天/软件):
// never a break inside it (D875). The web's KEEP_WHOLE (phrases.ts) is the same list.
var KeepWhole = []string{"聊天软件"}

// insideWhole is the rune indexes strictly inside each KeepWhole name in rs.
func insideWhole(rs []rune) map[int]bool {
	out := map[int]bool{}
	for _, w := range KeepWhole {
		ws := []rune(w)
		for i := 0; i+len(ws) <= len(rs); i++ {
			if string(rs[i:i+len(ws)]) == w {
				for k := i + 1; k < i+len(ws); k++ {
					out[k] = true
				}
			}
		}
	}
	return out
}

var (
	cacheMu sync.Mutex
	cache   = map[string]map[int]bool{}
)

func isHan(r rune) bool { return unicode.Is(unicode.Han, r) }

// Breaks is where a line may break inside the runs of Chinese characters in rs, as rune indexes:
// where BudouX and the platform's segmenter both start a word (BudouX alone without one), not
// before a NeverStarts suffix, only in a run longer than WholeRun; a piece of one character leans
// on its neighbour (LeansBack), so neither end of a run is ever one character alone; and before a
// clause's end or the text's, never within its last Tail characters (no 「你。」 alone on a line).
func Breaks(rs []rune) map[int]bool {
	key := string(rs)
	cacheMu.Lock()
	hit, ok := cache[key]
	cacheMu.Unlock()
	if ok {
		return hit
	}
	out := map[int]bool{}
	han := false
	for _, r := range rs {
		if isHan(r) {
			han = true
			break
		}
	}
	if han {
		bx := PhraseStarts(rs)
		var both map[int]bool
		if wordStarts != nil {
			if ws := wordStarts(rs); ws != nil {
				both = map[int]bool{}
				for _, k := range ws {
					both[k] = true
				}
			}
		}
		starts := map[int]bool{}
		inside := insideWhole(rs)
		for _, k := range bx {
			if (both == nil || both[k]) && !strings.ContainsRune(NeverStarts, rs[k]) && !inside[k] {
				starts[k] = true
			}
		}
		for i := 0; i < len(rs); {
			if !isHan(rs[i]) {
				i++
				continue
			}
			j := i
			for j < len(rs) && isHan(rs[j]) {
				j++
			}
			if j-i > WholeRun || AfterLongName(rs, i, j) {
				for _, k := range inRun(rs, i, j, starts) {
					out[k] = true
				}
			}
			i = j
		}
	}
	cacheMu.Lock()
	if len(cache) > 4000 {
		cache = map[string]map[int]bool{}
	}
	cache[key] = out
	cacheMu.Unlock()
	return out
}

// AfterLongName says the run rs[i:j] follows a LongName and is longer than Tail: it opens between its words.
func AfterLongName(rs []rune, i, j int) bool { return j-i > Tail && nameBefore(rs, i) >= LongName }

// nameBefore is how long the Latin right before the run at i is, back to the last Chinese character or punctuation.
func nameBefore(rs []rune, i int) int {
	k := i
	for k > 0 && !isHan(rs[k-1]) && !strings.ContainsRune(ClauseEnd+"）」』】》〉", rs[k-1]) {
		k--
	}
	n := 0
	for _, r := range strings.TrimSpace(string(rs[k:i])) {
		if !invisible(r) {
			n++
		}
	}
	return n
}

// inRun is the breaks of one run rs[i:j] from its word starts: single pieces leaning, the tail kept.
func inRun(rs []rune, i, j int, starts map[int]bool) []int {
	at := []int{i}
	for k := i + 1; k < j; k++ {
		if starts[k] {
			at = append(at, k)
		}
	}
	at = append(at, j)
	for changed := true; changed; {
		changed = false
		for p := 0; p+1 < len(at); p++ {
			if at[p+1]-at[p] != 1 {
				continue
			}
			first, last := p == 0, p+2 == len(at)
			if first && last {
				break
			}
			back := !first && (last || strings.ContainsRune(LeansBack, rs[at[p]]))
			drop := p + 1
			if back {
				drop = p
			}
			at = append(at[:drop], at[drop+1:]...)
			changed = true
			break
		}
	}
	end := j == len(rs) || strings.ContainsRune(ClauseEnd, rs[j])
	var out []int
	for _, k := range at[1 : len(at)-1] {
		if !end || k <= j-Tail {
			out = append(out, k)
		}
	}
	return out
}
