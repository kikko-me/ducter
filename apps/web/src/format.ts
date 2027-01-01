// Time and place wording, the same rules as the desktop (views/app.go formatting).
import type { AgentModels, BridgeReceipt, DeviceHarness, DeviceUpdate, MemPluginView, ModelChoice } from "@ducter/protocol";
import { MEM_CONNECT_TOOLS, undomainedName } from "@ducter/protocol";
import { compareVersions, isVersion } from "@ducter/protocol/src/version.ts";
import type { Strings } from "./i18n.ts";
import { runBreaks } from "./phrases.ts";
import { words } from "@ducter/protocol/src/lang.ts";

/** D619: how a sent message reads beside its time: 已送达 / Delivered while nobody has opened it,
 *  已读 / Read once one has, 「{n}/{m} 已读」 in a Space with several readers. Absent: no words at all
 *  (Mem gave no receipt, so nothing is known and "unread" is never invented). */
export function receiptWords(r: BridgeReceipt | undefined, L: Strings): string {
  if (!r) return "";
  const n = r.count;
  if (n !== undefined && n <= 0) return L.t("bridge.receipt.delivered");
  if (n !== undefined && r.total !== undefined && r.total > 1 && n < r.total) return L.t("bridge.receipt.partly", n, r.total);
  if (n === undefined && r.state === "unread") return L.t("bridge.receipt.delivered");
  return L.t("bridge.receipt.read");
}

export function duration(L: Strings, ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000));
  if (min < 60) return L.t("time.min", min);
  return L.t("time.hour", Math.round(min / 60));
}

export function ago(L: Strings, iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return L.t("time.now");
  if (s < 3600) return L.t("time.ago.min", Math.round(s / 60));
  // From a day and a half on, days ("9 天前", never "220 小时前"; the Mac's rule too).
  if (s >= 36 * 3600) return L.t("time.ago.day", Math.round(s / 86400));
  return L.t("time.ago.hour", Math.round(s / 3600));
}

// Human times (packages/protocol/fixtures/when.json, the same rule as the desktop's
// i18n/when.go): a time of day without a leading zero; today / tomorrow / yesterday by name; the
// next six days by weekday; else the date in words ("12 月 1 日" / "Dec 1"), with the year only
// when it isn't this one. Never "12-01 09:00".
const EN_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
interface DayWords {
  rel: Record<"0" | "1" | "-1", string>;
  wd: string[];
  date(d: Date, year: boolean): string;
  /** Between a far day and its time: " " / ", ". */
  farSep: string;
}
const DAY: { en: DayWords; zh: DayWords } = {
  zh: {
    rel: { "0": "今天", "1": "明天", "-1": "昨天" },
    wd: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
    date: (d, year) => `${year ? `${d.getFullYear()} 年 ` : ""}${d.getMonth() + 1} 月 ${d.getDate()} 日`,
    farSep: " ",
  },
  en: {
    rel: { "0": "today", "1": "tomorrow", "-1": "yesterday" },
    wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    date: (d, year) => `${EN_MON[d.getMonth()]} ${d.getDate()}${year ? ` ${d.getFullYear()}` : ""}`,
    farSep: ", ",
  },
};
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const dayDiff = (d: Date, now: Date) => Math.round((midnight(d) - midnight(now)) / 86_400_000);

export function clock(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** The date in words: 今天 / 明天 / 昨天, a weekday within six days ahead, else "12 月 1 日" / "Dec 1". */
export function day(L: Strings, iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  const w = words(DAY, L.lang);
  const d = new Date(iso), n = new Date(now);
  const k = dayDiff(d, n);
  if (k === 0 || k === 1 || k === -1) return w.rel[String(k) as "0" | "1" | "-1"];
  if (k > 1 && k < 7) return w.wd[d.getDay()]!;
  return w.date(d, d.getFullYear() !== n.getFullYear());
}

/** D519: a moment in a list's time column: today its clock ("14:28"), else its day alone (昨天, 周一,
 *  "11 月 22 日" / "Nov 22"): one short line that never wraps. The Mac's i18n.ColTime says the same. */
export function colTime(L: Strings, iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  return dayDiff(new Date(iso), new Date(now)) === 0 ? clock(iso) : day(L, iso, now);
}

/** A moment's day always as a date, never "yesterday", for the middle of a sentence. */
export const dateWords = (L: Strings, iso: string, now = Date.now()): string => ((d) => words(DAY, L.lang).date(d, d.getFullYear() !== new Date(now).getFullYear()))(new Date(iso));

/** D304: a calendar day always as a date, never "yesterday": "11 月 10 日" / "Nov 10" (the year only when not this one). YYYY-MM-DD is a local day. */
export function calDay(L: Strings, ymd: string | undefined, now = Date.now()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  if (!m) return "";
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return words(DAY, L.lang).date(d, d.getFullYear() !== new Date(now).getFullYear());
}

/** A moment: "今天 18:00", "明天 9:00", "周五 9:00", "12 月 1 日 9:00" / "today 18:00", "Dec 1, 9:00". */
export function when(L: Strings, iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  const dd = day(L, iso, now);
  const named = dayDiff(new Date(iso), new Date(now));
  const sep = named > 6 || named < -1 ? words(DAY, L.lang).farSep : " ";
  return `${dd}${sep}${clock(iso)}`;
}

/** D325: a moment in a list of today's things: today its time alone ("9:47"), else with its day ("昨天 9:47"). */
export function stamp(L: Strings, iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  return dayDiff(new Date(iso), new Date(now)) === 0 ? clock(iso) : when(L, iso, now);
}

/**
 * D325: from one moment to another, always in order (the earlier first, whichever came in first):
 * within a day "10:32–10:46" (its day before it when not today, "昨天 10:32–10:46"); across days,
 * each with its own ("昨天 22:10–今天 1:05" / "yesterday 22:10–today 1:05"). Never "10:46–10:32".
 */
export function span(L: Strings, a: string | undefined, b: string | undefined, now = Date.now()): string {
  if (!a || !b) return stamp(L, a || b, now);
  if (Date.parse(b) < Date.parse(a)) [a, b] = [b, a];
  const da = new Date(a), db = new Date(b);
  if (midnight(da) !== midnight(db)) return `${when(L, a, now)}–${when(L, b, now)}`;
  // Within the same minute it is one moment.
  if (clock(a) === clock(b)) return stamp(L, a, now);
  const range = `${clock(a)}–${clock(b)}`;
  if (dayDiff(da, new Date(now)) === 0) return range;
  const named = dayDiff(da, new Date(now));
  return `${day(L, a, now)}${named > 6 || named < -1 ? words(DAY, L.lang).farSep : " "}${range}`;
}

/** A date on a strip of beads: "11/16". */
export function md(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}


export function deviceLabel(L: Strings, d: string | undefined): string {
  if (!d || d === "local" || d === "this") return L.t("device.local");
  return d;
}


/**
 * D556, as the Mac's keepClauses: a sentence's Chinese words kept whole where a break reads worst.
 * D827: a run of Chinese breaks only between its phrases (phrases.ts: BudouX's model, never
 * the platform's word segmenter, which split 时段 and 密钥), and only when it is longer than six
 * characters: a short clause stays whole. Neither end of a run is ever one character alone, and
 * before a clause's punctuation (or the end) its last four stay together: never 「…后天到」 with
 * 「期，」 next. Inside a run, word joiners (U+2060) hold every other pair, which every browser
 * honours under any word-break; a zero-width space marks each phrase break. Latin keeps its last
 * two words together.
 */
export function keepClauses(s: string): string {
  const rs = [...keepTokens(keepCounts(keepNames(s)))];
  const han = (c: string | undefined) => !!c && /\p{Script=Han}/u.test(c);
  const gluePunct = "\uff0c\u3002\uff1b\uff1a\uff1f\uff01\u3001\uff09\u300d\u300f\u3011\u300b\u3009";
  const breaks = runBreaks(rs.join(""));
  let out = "";
  for (let i = 0; i < rs.length; ) {
    let j = i;
    while (j < rs.length && han(rs[j])) j++;
    if (j === i) {
      const ch = rs[i++]!;
      out += ch;
      // Glue CJK clause/closing punctuation to any preceding non-space character (Latin, digit, 」, ）),
      // not only Han, so word-break: keep-all can never start a line with punctuation.
      if (!/\s/.test(ch) && i < rs.length && gluePunct.includes(rs[i]!)) out += "\u2060";
      continue;
    }
    for (let k = i; k < j; k++) {
      if (k > i) out += breaks.has(k) ? "\u200b" : "\u2060";
      out += rs[k];
    }
    // D583: the clause's punctuation stays with its last character.
    if (j < rs.length && gluePunct.includes(rs[j]!)) out += "\u2060";
    i = j;
  }
  // Latin: the last two words together (a no-break space), never one word alone on the last line.
  if (rs.length > 1 && !han(rs[rs.length - 1]) && !han(rs[rs.length - 2])) out = out.replace(/ (\S+)$/, "\u00a0$1");
  // D855: a Latin word keeps the Chinese that follows it (「Obsidian 里」, 「ducter.ai 的」,
  // 「Server 上」): the space between them never breaks, so a line ends at its clause's punctuation, not
  // on a bare name with its particle on the next line (「GitHub、Obsidian / 里的待办」 at 390).
  out = out.replace(/(?<=[A-Za-z0-9.)\]’'"%+])[ ](?=\p{Script=Han})/gu, "\u00a0");
  // Settings 3: a clause that opens with a short word before a name or a number (「？在 Hetzner
  // Server 上」, 「。还有 1 套外观」) keeps that word with it: a line never ends on a lone 在 or 还有.
  out = out.replace(/(?<=(?:^|[，。；：？！、」）])(?:\p{Script=Han}[​⁠]?){1,3})[ ](?=[A-Za-z0-9])/gu, " ");
  // The same for the end: a short name with a particle after it (「兼容 S3 的。」) is no last line of its own.
  out = out.replace(/(?<=\p{Script=Han}) (?=[A-Za-z0-9.+]{1,4}(?:\u00a0\p{Script=Han}(?:\u2060?\p{Script=Han})?)?\u2060?[。？！]$)/u, "\u00a0");
  // A clause's short last word stays with the one before it: never 「nobody can open / it, me included」.
  out = out.replace(/(?<=[A-Za-z]) (?=[A-Za-z]{1,2}[,;:](?:\s|$))/g, "\u00a0");
  out = loosen(out);
  // D855: a short quoted phrase (「今天有什么安排」, at most ten characters) is said whole: its
  // word breaks are kept shut, so a line breaks before the quote, never inside it (Accounts at 390).
  // D857: a space inside it is a no-break one too, as the Mac's keepQuotes.
  out = out.replace(/「[^」]{1,24}」/g, (q) => ([...q.replace(/[\u200b\u2060]/g, "")].length <= 12 ? q.replace(/\u200b/g, "\u2060").replace(/ /g, "\u00a0") : q));
  return out;
}

/** What one unbreakable piece may measure, a Chinese character counted as two: more than this is wider than a phone's narrowest column (320). */
const PIECE = 28;
/**
 * D1224: a long name with its particle and its clause (「在 Mina's MacBook Pro 上运行，」) held in one
 * piece is wider than that column, and the browser then cuts it anywhere, even before the comma. Such
 * a piece may break after the name: 「在 Mina's MacBook Pro / 上运行，等你处理好再回你」.
 */
function loosen(s: string): string {
  return s.replace(/[^ \u200b，。；：？！、]+[，。；：？！、]?/gu, (piece) => {
    let w = 0;
    for (const c of piece) w += c === "\u2060" ? 0 : /[\p{Script=Han}，。；：？！、（）「」]/u.test(c) ? 2 : 1;
    return w > PIECE ? piece.replace(/\u00a0(?=\p{Script=Han}[^\u00a0]*$)/u, " ") : piece;
  });
}

/** D720 (setpolish-web): in a Chinese line, a name of two or three capitalised Latin words
 *  (Nowledge Mem, Claude Code, Hetzner Server, MacBook Pro M3) is one unit: its spaces don't break,
 *  so 「存进 Nowledge / Mem」 never splits the name across lines. English lines wrap as English. */
export function keepNames(s: string): string {
  if (!/\p{Script=Han}/u.test(s)) return s;
  // Settings sweep 2: a version (0.7.34) is a word of its own, never glued to the name before it:
  // glued, "Nowledge Mem 0.7.34," was one chunk wider than a phone column and iOS Safari cut it at a dot.
  return s.replace(/(?<![\w.'’-])[A-Z0-9][\w.+'’-]*(?: [A-Z0-9][\w.+'’-]*){1,2}(?![\w])/g, (name) => (name.length <= 24 ? name.replaceAll(" ", "\u00a0").replace(/\u00a0(?=\d+(?:\.\d+)+\b)/g, " ") : name));
}

/** D675 findings 10–14: a count and its measure word never break apart (「2 个密钥」, never 「2 / 个密钥」).
 *  A digit, its spaces, then a Han character take a no-break space, so the gap stays. */
function keepCounts(s: string): string {
  return s.replace(/(\d)[ \t\u00a0]+(?=\p{Script=Han})/gu, "$1\u00a0");
}

/** D561, as the Mac's keepTokens: a short Latin token with a hyphen (GPT-6.2-Sol, gpt-5-codex) never breaks
 *  at its hyphen; word joiners (U+2060) around it. A long one (over 24) may still wrap there. */
export function keepTokens(s: string): string {
  // Settings sweep 2: a version stays whole. Safari on iOS broke 「0.7.34」 after 「0.7.」 in a row's
  // line (Chrome never did); a word joiner on each side of a dot between digits holds it.
  s = s.replace(/(\d)\.(?=\d)/g, "$1\u2060.\u2060");
  return s.replace(/[A-Za-z0-9][A-Za-z0-9._]*(?:-[A-Za-z0-9._]+)+/g, (tok) => (tok.length <= 24 ? tok.replaceAll("-", "\u2060-\u2060") : tok));
}

/** A reason's first clause: up to its first comma or full stop outside quotes. */
export function firstClause(s: string): string {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if ("「“(（".includes(c)) depth++;
    else if ("」”)）".includes(c)) depth--;
    else if (c === '"') depth += depth > 0 ? -1 : 1;
    else if (depth <= 0 && ("，。；".includes(c) || (",;.".includes(c) && (i + 1 === s.length || s[i + 1] === " ")))) return s.slice(0, i).trim();
  }
  return s.trim();
}

export function harnessName(h: string): string {
  return { "claude-code": "Claude Code", codex: "Codex", pi: "pi", "deepseek-harness": "DeepSeek Harness", antigravity: "Antigravity", cursor: "Cursor", devin: "Devin CLI", kimi: "Kimi Code CLI", opencode: "OpenCode", dim: "Dim", bub: "Bub", grok: "Grok Build" }[h] ?? agentNames.get(h) ?? h;
}

/** D769: an ACP plugin agent is named by its plugin name, never its id (D763), wherever an
 *  agent is named by id (the / list's "{agent}'s commands"); learned from the agents frame. */
const agentNames = new Map<string, string>();
export function noteAgentNames(rows: [string, string][]): void {
  for (const [id, name] of rows) agentNames.set(id, name);
}

/** The words each agent lists its models with, learned from its lists (the computers' accounts, the
 *  New task lists), so a model is said as its agent says it ("GPT-6.2-Sol"), never its raw id. */
const modelLabels = new Map<string, string>();

/** Learns the labels in agents' model lists (a device's harnesses, the New task lists' rows). */
export function learnModelLabels(lists: readonly { models?: readonly { id: string; label?: string }[] }[] | undefined): void {
  for (const l of lists ?? []) for (const m of l.models ?? []) if (m.label && m.label !== m.id) modelLabels.set(m.id, m.label);
}

/** A model as people say it (D355): its agent's own word for it when a list said it; else Claude
 *  Code's aliases capitalized, an OpenAI id in its own casing ("gpt-6.2-sol" is "GPT-6.2-Sol", as
 *  Codex lists it), anything else as it is. */
export function modelName(m: string): string {
  const known = modelLabels.get(m);
  if (known) return known;
  if (["opus", "sonnet", "haiku"].includes(m)) return m[0]!.toUpperCase() + m.slice(1);
  if (!m.startsWith("gpt-")) return m;
  return m
    .split("-")
    .map((p, i) => (i === 0 ? "GPT" : /^[a-z]/.test(p) ? p[0]!.toUpperCase() + p.slice(1) : p))
    .join("-");
}

/**
 * D282/D352: the in-place Model and Effort rows of 换谁来做 / Switch who does it, for the agent
 * doing a task: its live row on that computer (the agent's own list, so a model it added since
 * this Ducter was built is there), the model it's on always a chip even past the row's first
 * few, and the effort it runs at (its own, else the model's default). Undefined: no live list.
 */
export function inPlaceTune(rows: readonly AgentModels[], harness: string, device: string | undefined, now: string | undefined, effortNow: string | undefined): { models: ModelChoice[]; model?: ModelChoice; effort: string } | undefined {
  const row = rows.find((m) => m.harness === harness && (m.device ?? "") === (device ?? "")) ?? rows.find((m) => m.harness === harness);
  if (!row?.models.length || row.from !== "live") return undefined;
  const models = now && !row.models.some((m) => m.id === now) ? [...row.models, { id: now, label: modelName(now) }] : row.models;
  const model = models.find((m) => m.id === now) ?? (now ? undefined : models.find((m) => m.default));
  return { models, ...(model ? { model } : {}), effort: effortNow || model?.defaultEffort || "" };
}

/** A Latin word in Chinese text gets a space on each side ("在 MacBook 上"). */
/** D372: a name before Chinese words: a space only after a Latin end ("Codex 留给", "（Opus）留给"). */
export function padEnd(L: Strings, s: string): string {
  return L.style.spaced || !s || s.charCodeAt(s.length - 1) >= 0x80 ? s : s + " ";
}

export function cjkPad(L: Strings, s: string): string {
  if (L.style.spaced || !s) return s;
  if (s.charCodeAt(0) < 0x80) s = " " + s;
  if (s.charCodeAt(s.length - 1) < 0x80) s += " ";
  return s;
}

/** A status line that only repeats the title says nothing (ignoring case, spaces, end punctuation). */
export const sameWords = (detail: string | undefined, title: string) => {
  const norm = (s: string) => s.split(/\s+/).filter(Boolean).join(" ").replace(/[.。…]+$/, "").toLowerCase();
  return !!detail && norm(detail) !== "" && norm(detail) === norm(title);
};

/** The outcome said once (D74): its first sentence as the headline, the rest in the partner's
 *  voice under it. A one-sentence report is all headline. */
export function splitOutcome(summary: string): [string, string] {
  const text = summary.trim();
  const m = /^(.+?(?:[。！？]|[.!?](?=\s|$)))\s*/su.exec(text);
  if (m && m[1]!.length < text.length && m[1]!.length <= 90) return [m[1]!, text.slice(m[0].length)];
  return text.length <= 90 ? [text, ""] : ["", text];
}

// D148: an update under way; a device that is behind (one quiet dot); the step in words.
export const updating = (u?: DeviceUpdate) => !!u && ["downloading", "verifying", "waiting", "restarting"].includes(u.phase ?? "");
export const behind = (u?: DeviceUpdate) => !!u && u.available && !updating(u) && u.phase !== "failed";
/**
 * D167: "didn't update" stands only while the device still runs what it started from (its start
 * unknown: while it is below the target). A home older than the rule can still send one.
 */
export function failureStands(u: DeviceUpdate): boolean {
  if (u.phase !== "failed" || !u.to) return true;
  if (compareVersions(u.current, u.to) === 0) return false;
  return isVersion(u.from) ? compareVersions(u.current, u.from) === 0 : compareVersions(u.current, u.to) < 0;
}
/** A device's update as shown: a failure it has moved past is dropped. */
export function withoutStaleFailure(u: DeviceUpdate | undefined): DeviceUpdate | undefined {
  if (!u || failureStands(u)) return u;
  const { phase: _p, from: _f, to: _t, reason: _r, detail: _d, rolledBack: _b, at: _a, ...rest } = u;
  return rest;
}
/**
 * The same rule for an AI agent's own update (D156), judged against the version installed now: on
 * the target it is done whatever was said; still where it started, a failure stands; anywhere
 * else it is gone. "Nothing newer" (no_update) is never a failure. A home older than the rule
 * can still send one.
 */
export function withoutStaleAgentUpdate(h: DeviceHarness): DeviceHarness {
  const u = h.update;
  if (!u || (u.phase !== "failed" && u.phase !== "done") || !h.version) return h;
  if (u.to && compareVersions(h.version, u.to) === 0) {
    if (u.phase === "done") return h;
    const { reason: _r, detail: _d, rolledBack: _b, ...rest } = u;
    return { ...h, update: { ...rest, phase: "done" } };
  }
  if (u.phase === "failed" && u.reason !== "no_update" && u.from && compareVersions(h.version, u.from) === 0) return h;
  const { update: _u, ...rest } = h;
  return rest;
}
export function phaseLine(L: Strings, u: DeviceUpdate): string {
  switch (u.phase) {
    case "downloading":
      return u.progress && u.progress > 0.01 ? L.t("devup.phase.downloading.pct", u.to, Math.round(u.progress * 100)) : L.t("devup.phase.downloading", u.to);
    case "verifying":
      return L.t("devup.phase.verifying", u.to);
    case "waiting":
      return L.t("devup.phase.waiting");
    case "restarting":
      return L.t("devup.phase.restarting");
    case "done":
      return L.t("devup.phase.done", u.to || u.current);
    case "failed":
      return u.rolledBack ? L.t("devup.phase.rolledback", u.from) : L.t("devup.phase.failed");
  }
  return "";
}

/** D169: an agent's Nowledge Mem line and its action's words, from Mem's own check (never "working"). */
export function memLastLine(L: Strings, m: MemPluginView): string {
  const t = m.lastTry!;
  return L.t(`memp.last.${t.kind}`, L.t(`memp.last.${t.outcome}`));
}

export function memWords(L: Strings, m: MemPluginView, agent = "", harness = ""): { line: string; action?: string; busy?: string; open?: string; task?: string } {
  // D466: an open task says what it is doing: updating (to which version), keeping one, else installing.
  // D552: from the tap on (busy), and its button stays where it was, saying so (更新中…), never gone.
  if (m.taskId || m.busy) {
    // D597: the direct update didn't take and a task finishes it: said in one plain line.
    if (m.handed && m.state === "update") return { line: L.t("memp.handed"), busy: L.t("memp.btn.updating") };
    if (m.state === "update") return { line: m.available ? L.t("memp.setting.update.to", m.available) : L.t("memp.setting.update"), busy: L.t("memp.btn.updating") };
    if (m.state === "review" && m.why === "multiple") return { line: L.t("memp.setting.tidy"), busy: L.t("memp.btn.tidying") };
    if (m.state === "review") return { line: L.t("memp.setting"), busy: L.t("memp.btn.reviewing") };
    // D375: Mem's own command putting it in now, where Mem has one for this agent.
    return { line: L.t(!m.taskId && MEM_CONNECT_TOOLS[harness] ? "memp.busy" : "memp.setting"), busy: L.t("memp.btn.installing") };
  }
  // D552: an update that took, until the next check.
  if (m.updated && m.version) return { line: L.t("memp.updated", m.version, agent) };
  // D597: it didn't take and nothing could pick it up: one line, and 更新 stays.
  if (m.stuck && m.state === "update") return { line: L.t("memp.stuck"), action: L.t("memp.btn.update") };
  // D683: the last setup task ended with the same trouble there: say so, open it (看看), try again.
  const lastFits = m.lastTry && ((m.lastTry.kind === "tidy" && m.state === "review" && m.why === "multiple") || (m.lastTry.kind === "review" && m.state === "review") || (m.lastTry.kind === "install" && m.state === "absent"));
  if (lastFits) return { line: memLastLine(L, m), action: L.t("memp.last.retry"), open: L.t("memp.last.open"), task: m.lastTry!.taskId };
  if (m.fresh && m.state !== "absent") return { line: L.t("memp.fresh", agent) };
  switch (m.state) {
    case "installed":
      return { line: m.version ? L.t("memp.installed", m.version) : L.t("memp.installed.bare") };
    case "absent":
      return { line: L.t("memp.absent"), action: L.t("memp.btn.install") };
    case "update":
      // D466: from the version there to the one out, when both are known.
      return { line: m.version && m.available ? L.t("memp.update.to", m.version, m.available) : L.t("memp.update"), action: L.t("memp.btn.update") };
    case "review":
      if (m.why === "multiple") return { line: m.versions?.length === 2 ? L.t("memp.review.two", m.versions[0], m.versions[1]) : L.t("memp.review.multiple"), action: L.t("memp.btn.tidy") };
      return { line: L.t("memp.review.unclear"), action: L.t("memp.btn.review") };
  }
}

/** An accessible name made of several facts, said the way a person reads a list aloud (D291):
 *  "，" in Chinese, ", " in English. Only for aria-label and title; on screen each fact is its own
 *  element (Facts in controls.tsx), never one string joined by a separator. */
export function spoken(L: Pick<Strings, "t">, ...parts: (string | false | null | undefined)[]): string {
  return parts.filter((p): p is string => !!p && !!p.trim()).join(L.t("spoken.sep"));
}

/** A device's name as the person sees it (D291): a phone or iPad paired through the Ducter app
 *  before D291 was named "<model> · Ducter"; the art and the platform already say it is the app.
 *  A computer paired before D310 by its host name shows it without the network's domain ("Mac.lan"
 *  → "Mac", D310). */
export const shownDeviceName = (name: string) => undomainedName(name.replace(/ · Ducter$/, ""));

/** D291: two facts kept apart, whether the source joined them with " · " or ", ". */
export const splitFacts = (s: string): string[] => s.split(/ \u00b7 |, /).map((x) => x.trim()).filter(Boolean);
