// Guardrail (research/48 G2): the tool list each role gets, as the harness sees it (tools/list over
// Ducter's MCP endpoint), is a snapshot with a size ceiling. Tool definitions sit in the cached
// prefix of every session (research/08), so a new tool or a longer description costs every turn of
// every session. Adding one is fine; doing it without noticing is what this stops: the names are
// listed here, and the ceiling moves only with a reason written next to it.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCore, type Core } from "../../core/src/core.ts";
import { registerTaskTools } from "../../runner/src/tools.ts";
import { createPartner, type PartnerHandle } from "../src/partner.ts";
import { fakeRunner } from "./fakes.ts";
import { fakeOoCalendar } from "../../core/test/fake-oo-calendar.ts";
import { fakeGh } from "../../core/test/fake-gh-issues.ts";
import { fakeOpenConnectorV2 } from "../../core/test/fake-mcp.ts";
import { partnerFingerprint } from "./fingerprint.ts";

const PARTNER_TOOLS = [
  "app", "ask", "brain_switch", "connection_call", "connection_guide", "connection_search", "connection_share", "connections_list", "did_list",
  "keep_change", "keep_going", "keep_list", "keep_make", "log_read", "log_search", "made_find", "memory_add", "memory_search", "move_before_closing", "new_tasks",
  "notice_rule", "noticed", "own_session_continue", "own_session_find", "partner", "phone_call", "project_change",
  "routine_propose", "rule_list", "rule_remove", "rule_save", "saved_list", "say", "setting_change", "task_find", "task_fork", "task_group",
  "task_open", "task_read", "task_retitle", "task_send", "task_switch", "usage", "wait_cancel", "wait_for", "wait_until", "web_look", "without_asking",
]; // saved_list (D191, 0.4K): listed only once something is saved in Autofill (seeded below)
const TASK_TOOLS = ["ask_for_key", "bring_files", "checkpoint", "log_read", "log_search", "memory_search", "pass_on", "report_to_main", "sign_in_with_code", "wait_cancel", "wait_for"]; // memory_search: only where Mem is connected and the plugin is absent (D168); ask_for_key (D233, 0.8K) and sign_in_with_code (D599, 0.9K): every task not in a browser place
/** JSON characters of the whole tools/list result (≈ chars / 3.6 tokens). */
const CEILING = {
  taskRelayed: 17_800, // D1253: + wait_cancel, as task; 17_500 before: D1175: + pass_on (≈0.8K), as task; 16_700 before: D1077: + a question's form (≈0.34K), as task; 16_400 before: D1010: + report_to_main sections with its fields named (≈0.15K; Gemini needs an object item to name its properties), as task; 16_200 before: D1065: + step pr_ready (Ducter marks a marked task's PR ready on the Go, ≈0.07K); 16_100 before: D1021: + bring_files (0.83K), files a task needs from another of the person's computers on one Go, never ssh or a path asked of them; 15_300 before: D984: report_to_main questions.reversible says Ducter drops a Go default that sends anything out until a look has read it (≈0.12K, 15.13K measured); 15_100 before: D974: report_to_main milestone, see task; 15_000 before: D946: report_to_main rule, check and rule_change (an Auto's run names the rule or check that stopped it, and relays its owner's "from now on"), see task; 14_200 before: D830: report_to_main picks and picks_asked, 0.67K (see task); 13_500 before: D609: report_to_main handoff (returned/declined from a helper's task), 0.45K; D602 + D601 merged; D602: report_to_main dropped and let_go, 0.25K (see task); D601: report_to_main questions.step, 0.3K (see task); D599: + sign_in_with_code (0.85K), as for every task (see task); D483: checkpoint owns (a PR the task opened, watched for it) and untilISO saying every wait ends, 0.2K; D479: wait_for inside Gemini's limits (oneOf's items, equals typed, failWhen's fields, event config as JSON text), 0.4K; D448: + agent_message (≈0.9K), listed only for a task on an agent with no Bridge of its own while Bridge is on, so "问问我终端里的 Codex" works from a pi or Antigravity task
  task: 16_900, // D1253: + wait_cancel (≈0.2K, 16.8K measured): a task ends a check of its own that can no longer come true, when a round names it; 16_600 before: D1175: + pass_on (≈0.8K, 16.52K measured): a task hands a build or a finding straight to the task that needs it, never through a report and a retelling; 15_700 before: D1077: + a question's form (≈0.34K, 15.68K measured): a task's few settings asked as one card the person fills once, never several questions or turns (#675); 15_400 before: D1010: + report_to_main sections with its fields named (≈0.15K, 15.34K measured; Gemini needs an object item to name its properties; the limits are in the brief), so a result with options goes out as a verdict over folds the person opens, never an 800-word summary (#675); 15_200 before: D1065: + step pr_ready (≈0.07K), as taskRelayed; 15_100 before: D1021: + bring_files (0.83K), as for every task not in a browser place (see taskRelayed); 14_300 before: D984: report_to_main questions.reversible says Ducter drops a Go default that sends anything out until a look has read it (≈0.12K, 14.2K measured); 14_100 before: D974: report_to_main milestone (≈0.08K), so an Auto's run marks the progress its thread waits on and code posts it there; 14_000 before: D946: report_to_main rule, check and rule_change, ≈0.55K, so an Auto's run names the rule that stopped it (Ducter builds the link) and relays its owner's "from now on" for Ducter to open as a pull request; 13_400 before: D830: report_to_main picks and picks_asked (places worth the user's own visit, each a link with what, why, fit, heat, time and an optional draft they copy; ranked, deduped across a routine's days and cut by Ducter), 0.67K, so a routine that finds threads to answer shows them as a list under the partner's words, not crammed in a 600-character summary; 12_700 before: D609: report_to_main handoff (a helper's task hands work back with why), 0.45K; D602 + D601 merged; D602: report_to_main dropped (the user asked in the task's box to stop it) and let_go (open PRs its work no longer goes on in, a duplicate or not needed), 0.25K, so 「能关闭么」 typed in the task ends it; 11.45K: D601: report_to_main questions.step (the step its Go is: rerun checks, comment on the PR or issue, push the branch), 0.3K, so its card offers 以后这类直接做 / Always do this and the person never says the sentence first; 11.2K before: D599: + sign_in_with_code (0.85K), a sign-in's page and one-time code on a card with Open and Copy, settled by its CLI's own check, so no task writes them into a question or asks the person to reply; 10.2K before: D483: checkpoint owns (a PR the task opened: its reviews, CI and pushes wake it) and untilISO saying every wait ends, 0.2K; D479: wait_for inside Gemini's limits (an array's items, a typed equals, failWhen's fields, config as JSON text), 0.4K, so an Antigravity task's first call goes through; D426: report_to_main asks, 0.3K, each thing asked ticked off under the message by its own state; 7 tools (ask_for_key, D233, 0.7K); wait_for alone is 3.6K; memory_search (1.2K) is the D168 fallback where the Mem plugin is absent
  // D1227: the partner's lists by 150 more: + pr_finish on without_asking (0.19K, 68.69K measured): what it covers, and that keep only puts up the card.
    partner: 69_900, // D1266: `for` on task_open, task_send and web_look (≈+0.49K, 69.78K measured): in a turn of several messages, which of them a call is for, so a task never gets another's words; 69_400 before: D1250: task_open after, task_send start and say (≈+0.6K, 69.29K measured): a task that waits for another, and the one way to say what a message asks besides the work; 68_800 before: D1226: name and checks on task_open, name on task_retitle (≈+0.9K, 68.51K measured); 67_700 before: D1222: without_asking ask_first (≈+0.25K, 67.58K measured); 67_350 before: D1198: earlier on task_open and task_send, and what goes by itself (≈+0.5K): the person's words are passed on whole by code, so the calls themselves get shorter; D1192: once on task_send and keep_change (their words last unless said to be for one time; +0.14K, 66.73K measured); 66_700 before: D1120: without_asking pr_ready with its Auto (+0.15K, 66.59K measured); 66_500 before: D1027: keep_make and keep_change writes (what an Auto may touch, widened only behind the person's Go; +0.40K, 66.22K measured); 66_000 before: D1013: app updates (a new app that keeps itself current makes its own Keep in the same call, +0.53K, 65.83K measured); 65_300 before: D996: task_open harness names Bub ("bub = Bub", +0.01K, 65.21K measured); 65_200 before: D946: keep_change rule (a rule of a file-bound Auto opened as a pull request by Ducter, quoting the person's words; +0.45K, 65.05K measured); 64_600 before: D893: keep_change channel ("把 #报销 交给报销核对" connects a Slack channel to the Auto; +0.15K, 64.34K measured after main's D887); 64_200 before: D860: partner do=design to (a partner they already have wears a new look, its name, words, memory and conversations kept) (+0.30K, 63.90K measured); 63_600 before: D844: the ask tool says a connection write is never ask — its card is connection_call's and its Go runs the write, this tool's Go only answers a choice (+0.22K, 63.52K measured); D837: keep_change hand's from (a teammate in a chat-app thread: the chat app, who, thread, messageId) and takes_from (以后 {name} 交来的都接), +1.57K (63.27K measured); 61_700 before: D832: connection_call theirWords (+0.27K over D831's 61_300); D831 (design/auto.md): keep_list, keep_change and keep_make say Auto (the word the person sees, never "Keep") and that a bound Auto changes at once on their word with Ducter opening the pull request (+0.32K, 60.96K measured); 60_800 before: D815: + setting_change (0.6K, 60.64K measured), one verb for every setting said in the conversation ("别半夜吵我", "换成深色", "把 agent 通信关了"), its list read on a call with no id; 60_200 before: D808 (#374): partner do=design and looks, a partner with a look of its own drawn by one task and offered on one card (+0.47K, 60.04K measured); 59_700 before: D785 (#371): task_send mode end (the user puts a task down unwoken) and task_switch from_pushed (a move from origin's commit when its computer can't push), +0.37K, 59.57K measured; 59_300 before: D774 (#353): without_asking connection_write (connection, write, account, undo) and do=never, one write on one connection kept or set to never in the person's words (+0.49K, 59.19K measured); 58_700 before: D750 (issue #340): partner do=set language, a language said in the chat sets Replies in (+0.34K, 58.64K measured); 58_300 before: D659 (#257): staged-write words on connection_call (+0.03K); 0.1.101 merged (D650–D656 together, 57.95K measured); D654: + project_change (0.9K), one way to rename, merge, unmerge, hide, pin a project in words; D652: memory_add's optional `replaces` (+0.02K); D650: keep_change says stop is an END, and an end must be testable (+0.04K); D649: partner do=switch (+0.28K); 56_200 before (D636: the whole-short-title wording on task_open and task_retitle, +0.16K)
  //  D620: keep_change doorbell (on/off, the URL is on its page, never in an answer), 0.23K; D612: needs.reviews on task_open and the app tool's keep / snapshot / no-second-app rules, 0.96K;  D602: task_send says a close or end ask goes to the task itself, 0.1K; D600: + cursor, devin, kimi and opencode in the harness enums, 0.2K, so "让 Kimi 来做" and "用 OpenCode" name them;  D598: keep_change hand, 0.2K (see partner); 53.8K today (D596: without_asking action pr_open, "开发做完验证好直接开 PR 交给 babysitter" kept as a go, and owners take owner/repo, 0.1K); 53.7K before (D591: + usage, 0.55K, "这周谁用掉了我的额度" answered from the Log's count, each agent's share, the task that used most of it and its limit as last read); 53.2K before (D569: memory_add kind, 0.15K, so a said preference is kept as Mem's own preference and Settings › 记忆 shows it under 你喜欢的做法; Mem typed every untyped save "context"); 53.0K before (D566: made_find keep, 0.15K, "把这份报告存到 Mem 里" keeps the file in their Nowledge Mem); 52.8K before (D533: keep_change cap, computer, agent, address, and rule_save and keep_change opening with their objects, 0.45K, so "review 那个以后让 Codex 来做" changes that loop; D540: keep_change next_round, one round's ask in the person's words that its wake carries first, never written into until, 0.15K, after hel's "这轮先审 #551" went into the goal no round reads); 52.1K before (D536: brain_switch partner, effort and same, 0.2K, so 「小玛用 Opus」 said to any partner sets 小玛's own and 「想仔细点」 its effort); 51.9K before (D538: rule_save place/device/for, "验证的活多放 haswell" and "hel 别跑浏览器" kept as computer rules, and task_open needs.heavy, so heavy work goes where [devices] shows room, 0.45K); 51.4K before (D511: keep_list and keep_change take the place of routine_list and routine_change, and + keep_make, 2.1K with the eval's wording (a first look the model's call, an address with no clock, stop never by task_send), so "盯着这班机票，降到 2000 告诉我" and a babysitter their agents hand PRs to are one Keep made at once with its receipt card; the helper tool, Bridge-only, is gone); 49.3K before (D510: + new_tasks, 0.5K, "以后默认在 hel 上跑，用 Codex" sets New tasks start from the conversation, the setting Settings › Partner shows; D499: without_asking answers a task's ask of a step the person already allowed and keeps a go for one task, with three task steps (ci_rerun, pr_comment, branch_push), 0.35K; rule_save no_second_look, 0.13K, so 这类不用复查 is the partner's to keep, not a code reader's; D495: + without_asking, 0.85K: the partner records a standing go for an outward action, "review 直接发，别问我" or a loop told to keep posting, with the words checked as theirs, in place of a code reader; D490: memory_add said, the words of theirs a memory rests on, checked word for word, and its content a statement, never that a tool or computer cannot do something; memory_search reads their past conversations with every search and says two a turn, 0.4K, in place of ONE_TIME, ASKS_RECALL and POINTS_AT_THREAD; D486: + partner, 1.3K, make, pass to and rename the person's partners from the conversation ("再给我做一个管家里事的伙伴", "跟小家说一声…"); D478: + task_open effort (the partner reads 仔细 / carefully, no code reads the words), 0.2K; D479: every schema inside every model family's limits, 1.9K: routine_propose's trigger and place name their fields (Gemini refuses an object with none), failWhen names its fields, a free-form input is JSON text, task_open replaces says it is how a task that couldn't start opens elsewhere; keep_going's check shed its examples, 1.3K, wait_for's are enough; D462: needs.site as a domain, the app tool says a task app is made with its html and removes at once, 0.1K, after the Codex eval; D436: task_open needs.buy and one sentence on buying or booking, 0.25K, so "帮我订下周五去杭州的高铁" is one errand that stops at the checkout for the person's own tap; D427: routine_pause becomes routine_change, which also resumes, runs one now, changes a task in rounds' rhythm and ends one, and routine_list covers tasks in rounds with health and where, 0.35K, so "我的循环任务都怎么样了", "把 review 改成每小时" and "别跑了" work from the conversation; D426: + task_open asks and task_send asks, 0.3K, "查下周预约，再把这三个记进日历" opens one task whose four things each tick off under the message; D422: app + 0.4K, answer first with adding folded last, what they just said goes in, no native date or time input, each fact its own element, no delete on every row, and 28 marks by meaning in icon, so "做个小应用记宝宝喝奶。今天 6:10 喝了 120ml" opens with today's 210ml on top and both feeds in; D416: + antigravity in the harness enums of task_open, task_switch, task_fork and rule_save, 0.2K, "让 Antigravity 来做" and "Gemini 的事交给 Antigravity"; D410: app grows 1.3K, the kit's class names, prefill from what the partner knows, its shelf line, icon, remove and shelf, so "给我做个小应用，记一下出差花销" opens finished, already filled with the trip, and "删掉它" / "我的小应用在哪" work from the conversation; D405: + app, 0.9K, "做个记北京出差花销的小应用" made and changed by talking, with the authoring rules in its description so a home with no app pays only this; D391: + task_find and task_fork, 2.2K, "接着上周那个 compaction 的 PR" found in every task with where it stopped, and "从第 3 步换 Codex 再试" redone from a step in one turn; D390: + brain_switch, 0.55K, "用 astra 跟我聊" switches what the partner itself thinks with; D383: + made_find, 0.65K, "找一下上周做的那个行程表" and "the PDF you made for the visa" found and shown again from the conversation; D380: + web_look, 0.6K, one live fact from the web back in seconds without a task; D376: + own_session_find and own_session_continue, 1.1K, "接着我终端里那个 Claude 在做的" from the conversation, and task_switch device/confirmed, 0.3K, a follow-up that needs another computer's sign-ins; D373: task_open and task_send say continuity first, errands as well as code, 0.1K; D372: + task_open kind, rule_save kind/never and harness "别用 X", 0.45K, errands routed to a faster model and "别用 Claude Code 订酒店"; D360: + task_group, 0.6K, "把这几件放一起" from the conversation, and task_open group, 0.3K, a split opened as its parts held in line; D352: + task_switch, 0.7K, "这个任务换成 6.2 sol" without a trip to the app; D300: + did_list, 0.6K, the partner's answer to "what did you send for me today?" from the Done for you record; D245: routine_propose watch, routine_list run state; D247: needs.phone covers the person's own phone; D243: + noticed, 0.5K, the partner's answer to "anything for me?" from the same detectors as the note); (D215's call sheet fields on phone_call, D217's needs.phone on task_open): 26 tools (phone_call, D193, 2.2K after trimming; D206 media on task_open and task_send); wait_for (3.9K) and task_open (4.8K) are the largest
  partnerWithCalendar: 73_250, // D1266 (see partner, 73.14K measured); 72_750 before: D1250 (see partner, 72.62K measured); 72_150 before: D1226 (see partner) (≈+0.9K, 71.87K measured); 71_050 before: D1222: without_asking ask_first (≈+0.25K, 70.94K measured); 70_700 before: D1198 (see partner); D1192: once (see partner, 70.09K measured); 70_000 before: D1120: without_asking pr_ready with its Auto (+0.15K, 69.95K measured); 69_800 before: D1027: writes (see partner, 69.58K measured); 69_300 before: D1013: app updates (see partner, 69.19K measured); 68_600 before: D946: keep_change rule (see partner, 68.41K measured); 68_000 before: D893: keep_change channel (see partner, 67.70K measured); 67_600 before: D860: partner do=design to (+0.30K, 67.26K measured); 66_950 before: D844: the ask tool's connection-write fact (see partner, +0.22K, 66.88K measured); D837: keep_change from / takes_from (+1.53K, 66.63K measured); 65_100 before: D834: the calendar tool says a time or place for something already on it moves that event, plus same and again (+0.33K, 64.93K measured); D832: theirWords (+0.33K); 64_100 before: D831: the Auto words (+0.32K, see partner); 63_700 before: D815: + setting_change (+0.6K, see partner); 63_100 before: D808 (#374): partner do=design (+0.47K, see partner); 62_600 before: D785 (#371): task_send mode end and task_switch from_pushed (+0.37K, see partner); 62_200 before: D774 (#353): without_asking connection_write and never (+0.49K, see partner); 61_600 before: D750: partner do=set language (+0.34K); 61_200 before: D658: the calendar tool's all-day, clean title, place and note words (+0.9K); 0.1.101 merged (59.43K measured); D654: + project_change, 0.9K (see partner); D649: partner do=switch (+0.28K); 58_000 before (D636: the whole-short-title wording, +0.16K)
  //  D620: keep_change doorbell, 0.25K (see partner); D612: see partner;  D602: task_send says a close or end ask goes to the task itself, 0.1K; D600: four harness ids, 0.2K (see partner);  D598: keep_change hand, 0.2K (see partner); D596: without_asking pr_open, 0.1K (see partner); D591: + usage, 0.55K (see partner); D569: memory_add kind, 0.15K (see partner); D566: made_find keep, 0.15K (see partner); D533: keep_change's fields, the two descriptions by their objects, 0.45K (see partner); D540: keep_change next_round, 0.15K (see partner); D536: brain_switch partner, effort, same, 0.2K (see partner); D538: rule_save place, needs.heavy, 0.45K (see partner); D511: keep_make, keep_list, keep_change, 2.1K (see partner); D510: + new_tasks, 0.5K (see partner); D499: without_asking answer, task and three task steps, rule_save no_second_look, 0.5K (see partner); D495: + without_asking, 0.85K (see partner); D490: memory_add said, memory_search conversations and two a turn, 0.4K (see partner); D486: + partner, 1.3K (see partner); D478: + task_open effort (the partner reads 仔细 / carefully, no code reads the words), 0.2K; D479: every schema inside every model family's limits, 1.9K (see partner); D477: + task_open where and replaces (the person's word on where, recorded by the partner; the work a reopen carries on), 0.3K, with 0.25K trimmed from place and needs, so "只在 hel 上做，不要用 Mac" is held by code from what the partner recorded; D462: needs.site, app; D436: task_open needs.buy; D427: routine_change, routine_list with tasks in rounds; D426: + task_open/task_send asks; D422: app + 0.4K; D416: + antigravity in four harness enums; D410: app + 1.3K; D405: + app; D391: + task_find, task_fork; D390: + brain_switch; D383: + made_find; D380: + web_look; D376: + own_session_find/continue, task_switch device; D373: continuity first in task_open/task_send; D372: + task_open kind, rule_save kind/never; D360: + task_group and task_open group; D352: + task_switch
  partnerWithContacts: 70_700, // D1266 (see partner, 70.58K measured); 70_200 before: D1250 (see partner, 70.06K measured); 69_600 before: D1226 (see partner) (≈+0.9K, 69.31K measured); 68_500 before: D1222: without_asking ask_first (≈+0.25K, 68.38K measured); 68_150 before: D1198 (see partner); D1192: once (see partner, 67.53K measured); 67_500 before: D1027: writes (see partner, 67.02K measured); 67_000 before: D835: + contacts (find a name or address, the card's fields, read-only; 63.73K measured without saved_list, ≈63.98K with it), so "给 Lina 发个消息" and "What's Mia's address?" look the person up before asking; listed only while a contacts source is on
  partnerWithFiles: 70_850, // D1266 (see partner, 70.76K measured); 70_350 before: D1250 (see partner, 70.24K measured); 69_750 before: D1226 (see partner) (≈+0.9K, 69.48K measured); 68_650 before: D1222: without_asking ask_first (≈+0.25K, 68.55K measured); 68_300 before: D1198 (see partner); D847: + files (find by name or words, one capped read; ≈64.6K measured without saved_list), so "把签好的续租合同发给房东" finds the signed file and attaches it on a card; listed only while a folder is allowed
  partnerWithNotes: 70_850, // D1266 (see partner, 70.76K measured); 70_350 before: D1250 (see partner, 70.24K measured); 69_750 before: D1226 (see partner) (≈+0.9K, 69.49K measured); 68_650 before: D1222: without_asking ask_first (≈+0.25K, 68.56K measured); 68_300 before: D1198 (see partner); D1192: once (see partner, 67.71K measured); 67_700 before: D1120: without_asking pr_ready with its Auto (+0.15K, 67.57K measured); 67_500 before: D1027: writes (see partner, 67.20K measured); 67_000 before: D835: + notes (search by words, one capped read; ≈64.8K measured without saved_list), so "订去巴厘岛的机票" checks the person's own note first; listed only while a notes source is on
  partnerWithTodos: 72_150, // D1266 (see partner, 72.03K measured); 71_650 before: D1250 (see partner, 71.51K measured); 71_050 before: D1226 (see partner) (≈+0.9K, 70.75K measured); 69_950 before: D1222: without_asking ask_first (≈+0.25K, 69.82K measured); 69_600 before: D1198 (see partner); D1192: once (see partner, 68.98K measured); 68_900 before: D1120: without_asking pr_ready with its Auto (+0.15K, 68.83K measured); 68_700 before: D1027: writes (see partner, 68.47K measured); 68_200 before: D1013: app updates (see partner, 68.08K measured); 67_500 before: D946: keep_change rule (see partner, 67.29K measured); 66_900 before: D893: keep_change channel (see partner, 66.58K measured); 66_500 before: D860: partner do=design to (+0.30K, 66.15K measured); 65_850 before: D844: the ask tool's connection-write fact (see partner, +0.22K, 65.76K measured); D837: keep_change from / takes_from (+1.52K, 65.52K measured); 64_000 before: D832: theirWords (+0.32K); 63_500 before: D831: the Auto words (+0.32K, see partner); 63_100 before: D815: + setting_change (+0.6K, see partner); 62_500 before: D808 (#374): partner do=design (+0.47K, see partner); 62_000 before: D785 (#371): task_send mode end and task_switch from_pushed (+0.37K, see partner); 61_600 before: D774 (#353): without_asking connection_write and never (+0.49K, see partner); 61_000 before: D750: partner do=set language (+0.34K); 60_600 before: D659: +0.03K; 0.1.101 merged (60.2K measured); D654: + project_change, 0.9K (see partner); D649: partner do=switch (+0.28K); 58_900 before (D636: the whole-short-title wording, +0.16K)
  //  D620: keep_change doorbell, 0.28K (see partner); D612: see partner;  D602: task_send says a close or end ask goes to the task itself, 0.1K; D600: four harness ids, 0.2K (see partner);  D598: keep_change hand, 0.2K (see partner); 56.1K: D596: without_asking pr_open, 0.1K (see partner); D591: + usage, 0.55K (see partner); D569: memory_add kind, 0.15K (see partner); D566: made_find keep, 0.15K (see partner); D533: keep_change's fields, the two descriptions by their objects, 0.45K (see partner); D540: keep_change next_round, 0.15K (see partner); D536: brain_switch partner, effort, same, 0.2K (see partner); D538: rule_save place, needs.heavy, 0.45K (see partner); D511: keep_make, keep_list, keep_change, 2.1K (see partner); D510: + new_tasks, 0.5K (see partner); D499: without_asking answer, task and three task steps, rule_save no_second_look, 0.5K (see partner); D495: + without_asking, 0.85K (see partner); D490: memory_add said, memory_search conversations and two a turn, 0.4K (see partner); D486: + partner, 1.3K (see partner); D478: + task_open effort (the partner reads 仔细 / carefully, no code reads the words), 0.2K; D479: every schema inside every model family's limits, 1.9K (see partner); D477: + task_open where and replaces, 0.3K, 0.25K trimmed from place and needs; D436: task_open needs.buy, 0.25K; D431: app + 0.2K, the empty first screen (k-none, a ghost list, the first add open); D429: routine_list say; D427: routine_change, routine_list with tasks in rounds; D426: + task_open/task_send asks; D422: app + 0.4K (answer first, filled from what they said, marks by meaning); D416: + antigravity in four harness enums; D410: app + 1.3K; D405: + app; D391: + task_find, task_fork; D390: + brain_switch; D385: + todos do=find, and do=hand set/note/shape/group (≈0.6K incl. their params), a subject pulled out as a set card and handed over with the person's note from the conversation; D383: + made_find; D380: + web_look; D376: + own_session_find/continue, task_switch device; D373: continuity first in task_open/task_send; D372: + task_open kind, rule_save kind/never; D360: + task_group and task_open group; D359: + todos do=sort and do=hand (≈0.3K), the pile sorted and handed over from the conversation; D352: + task_switch; D341: + todos (≈1.4K), listed only while a to-do source is on or the home's gh is signed in // D300: + did_list; D245, D247; D243: + noticed; D222: + calendar (≈1.9K), listed only while a calendar account is connected
};

let dir: string;
let core: Core;
let partner: PartnerHandle;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "ducter-tools-"));
  core = startCore({ dataDir: dir, port: 0, push: false, platform: "darwin" });
  core.autofill.store.put({ kind: "card", name: "Budget", number: "4242424242424242", expMonth: 12, expYear: 2099 });
  registerTaskTools(core as never, {});
  partner = createPartner(core as never, fakeRunner(() => {}).runner, { prewarm: false, spine: false, persistState: false, onError: () => {} });
});
afterAll(async () => {
  await partner.close();
  await core.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function list(role: "partner" | { taskId: string }): Promise<{ name: string }[]> {
  const cfg = core.mcp.configFor(role);
  const req = new Request("http://127.0.0.1/mcp", {
    method: "POST",
    headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  const j = (await (await core.mcp.handle(req)).json()) as { result: { tools: { name: string }[] } };
  return j.result.tools;
}

test("the partner's tools: the listed set, under the ceiling", async () => {
  const tools = await list("partner");
  expect(tools.map((t) => t.name).sort()).toEqual(PARTNER_TOOLS);
  expect(JSON.stringify(tools).length).toBeLessThan(CEILING.partner);
});

test("a task's tools: the listed set, under the ceiling (no partner tool leaks into a task)", async () => {
  core.log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "x", project: "", place: { kind: "none" }, harness: "codex", brief: "x" } });
  const tools = await list({ taskId: "t1" });
  expect(tools.map((t) => t.name).sort()).toEqual(TASK_TOOLS);
  expect(JSON.stringify(tools).length).toBeLessThan(CEILING.task);
});

// D222: the calendar tool is listed only while a calendar account is connected (no cost otherwise);
// with one, the whole list stays under its own ceiling.
test("with a calendar connected: calendar is listed, still under a ceiling", async () => {
  const d = mkdtempSync(join(tmpdir(), "ducter-tools-cal-"));
  const oo = fakeOoCalendar({ day: "2026-11-18" });
  const c = startCore({ dataDir: d, port: 0, push: false, platform: "darwin", ooSource: oo.source });
  c.autofill.store.put({ kind: "card", name: "Budget", number: "4242424242424242", expMonth: 12, expYear: 2099 });
  expect((await c.connections.addFromOo()).ok).toBe(true);
  const p = createPartner(c as never, fakeRunner(() => {}).runner, { prewarm: false, spine: false, persistState: false, onError: () => {} });
  try {
    const cfg = c.mcp.configFor("partner");
    const req = new Request("http://127.0.0.1/mcp", { method: "POST", headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
    const tools = ((await (await c.mcp.handle(req)).json()) as { result: { tools: { name: string }[] } }).result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual([...PARTNER_TOOLS, "calendar"].sort());
    expect(JSON.stringify(tools).length).toBeLessThan(CEILING.partnerWithCalendar);
    // No oo write ran to list it.
    expect(oo.runs.filter((r) => !/^(list|get)_/.test(r.action))).toEqual([]);
  } finally {
    await p.close();
    await c.stop();
    rmSync(d, { recursive: true, force: true });
  }
});

// D341: the todos tool is listed only while a to-do source is on (or GitHub could be read through the home's gh).
test("with a to-do source: todos is listed, still under a ceiling", async () => {
  const d = mkdtempSync(join(tmpdir(), "ducter-tools-todos-"));
  const gh = fakeGh([{ repo: "acme/web", number: 12, title: "Fix the login redirect" }]);
  const c = startCore({ dataDir: d, port: 0, push: false, platform: "darwin", taskSources: { ghRun: gh.run, ghEnv: {}, pollMs: 3_600_000 } });
  c.autofill.store.put({ kind: "card", name: "Budget", number: "4242424242424242", expMonth: 12, expYear: 2099 });
  expect((await c.taskSources.add("github")).ok).toBe(true);
  const p = createPartner(c as never, fakeRunner(() => {}).runner, { prewarm: false, spine: false, persistState: false, onError: () => {} });
  try {
    const cfg = c.mcp.configFor("partner");
    const req = new Request("http://127.0.0.1/mcp", { method: "POST", headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
    const tools = ((await (await c.mcp.handle(req)).json()) as { result: { tools: { name: string }[] } }).result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual([...PARTNER_TOOLS, "todos"].sort());
    expect(JSON.stringify(tools).length).toBeLessThan(CEILING.partnerWithTodos);
    // Listing it wrote nothing to GitHub.
    expect(gh.comments).toEqual([]);
  } finally {
    await p.close();
    await c.stop();
    rmSync(d, { recursive: true, force: true });
  }
});

// D175 (4), research/48 F6: a persona or partner-tool change ships with a fresh eval result. The
// last full run (packages/partner/eval/results/LATEST.json) hashed what it judged; when the persona
// or the tool list differs from that, run `bun run eval:partner --model haiku --against latest` (about $1; D574: what
// disagrees with the last run is run twice more before it counts) and commit its results file and
// LATEST.json with the change.
test("the persona and the partner's tools are what the last eval judged", async () => {
  const latest = join(import.meta.dir, "..", "eval", "results", "LATEST.json");
  expect(existsSync(latest)).toBe(true);
  const ran = JSON.parse(readFileSync(latest, "utf8")) as { file: string; persona: string; tools: string };
  const now = await partnerFingerprint();
  const stale = [now.persona !== ran.persona ? "the persona" : "", now.tools !== ran.tools ? "the partner's tools" : ""].filter(Boolean);
  expect(stale.length ? `${stale.join(" and ")} changed since the eval in ${ran.file}: run bun run eval:partner --model haiku --against latest and commit its results` : "fresh").toBe("fresh");
  expect(existsSync(join(import.meta.dir, "..", "eval", "results", ran.file))).toBe(true);
});

// D835: the notes tool is listed only while a notes source is on (a folder picked, the Mac feed).
test("with notes: notes is listed, still under a ceiling", async () => {
  const d = mkdtempSync(join(tmpdir(), "ducter-tools-notes-"));
  mkdirSync(join(d, "vault"), { recursive: true });
  writeFileSync(join(d, "vault", "Bali.md"), "Mia 的护照 2027-05-10 到期。\n");
  const c = startCore({ dataDir: d, port: 0, push: false, platform: "darwin", notes: { roots: [join(d, "vault")] } });
  c.autofill.store.put({ kind: "card", name: "Budget", number: "4242424242424242", expMonth: 12, expYear: 2099 });
  const p = createPartner(c as never, fakeRunner(() => {}).runner, { prewarm: false, spine: false, persistState: false, onError: () => {} });
  try {
    const cfg = c.mcp.configFor("partner");
    const req = new Request("http://127.0.0.1/mcp", { method: "POST", headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
    const tools = ((await (await c.mcp.handle(req)).json()) as { result: { tools: { name: string }[] } }).result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual([...PARTNER_TOOLS, "notes"].sort());
    expect(JSON.stringify(tools).length).toBeLessThan(CEILING.partnerWithNotes);
  } finally {
    await p.close();
    await c.stop();
    rmSync(d, { recursive: true, force: true });
  }
});

// D847: the files tool is listed only while the person allowed a folder.
test("with allowed folders: files is listed, still under a ceiling", async () => {
  const d = mkdtempSync(join(tmpdir(), "ducter-tools-files-"));
  mkdirSync(join(d, "papers"), { recursive: true });
  writeFileSync(join(d, "papers", "续租合同.pdf"), "%PDF-1.4\n");
  const c = startCore({ dataDir: d, port: 0, push: false, platform: "darwin", folders: { roots: [join(d, "papers")] } });
  c.autofill.store.put({ kind: "card", name: "Budget", number: "4242424242424242", expMonth: 12, expYear: 2099 });
  const p = createPartner(c as never, fakeRunner(() => {}).runner, { prewarm: false, spine: false, persistState: false, onError: () => {} });
  try {
    const cfg = c.mcp.configFor("partner");
    const req = new Request("http://127.0.0.1/mcp", { method: "POST", headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
    const tools = ((await (await c.mcp.handle(req)).json()) as { result: { tools: { name: string }[] } }).result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual([...PARTNER_TOOLS, "files"].sort());
    expect(JSON.stringify(tools).length).toBeLessThan(CEILING.partnerWithFiles);
  } finally {
    await p.close();
    await c.stop();
    rmSync(d, { recursive: true, force: true });
  }
});

// D835: the contacts tool is listed only while a contacts source is on (a Google Contacts
// connection, the Mac app's feed); with one, the whole list stays under its own ceiling.
test("with contacts: contacts is listed, still under a ceiling", async () => {
  const d = mkdtempSync(join(tmpdir(), "ducter-tools-contacts-"));
  const srv = fakeOpenConnectorV2([{ id: "googlecontacts.list_contacts", operationType: "read", run: () => ({ contacts: [] }) }], undefined, {
    apps: [{ id: "app-contacts", service: "googlecontacts", status: "active", accountLabel: "wei@work.example" }],
  });
  const c = startCore({ dataDir: d, port: 0, push: false, platform: "darwin" });
  c.autofill.store.put({ kind: "card", name: "Budget", number: "4242424242424242", expMonth: 12, expYear: 2099 });
  const p = createPartner(c as never, fakeRunner(() => {}).runner, { prewarm: false, spine: false, persistState: false, onError: () => {} });
  try {
    expect((await c.connections.add({ url: `${srv.url}/mcp`, name: "OC" })).ok).toBe(true);
    const cfg = c.mcp.configFor("partner");
    const req = new Request("http://127.0.0.1/mcp", { method: "POST", headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
    const tools = ((await (await c.mcp.handle(req)).json()) as { result: { tools: { name: string }[] } }).result.tools;
    expect(tools.map((t) => t.name).sort()).toEqual([...PARTNER_TOOLS, "contacts"].sort());
    expect(JSON.stringify(tools).length).toBeLessThan(CEILING.partnerWithContacts);
    // Listing it read nothing and wrote nothing: the card is only read when the partner looks.
    expect(srv.executed).toEqual([]);
  } finally {
    await p.close();
    await c.stop();
    srv.stop();
    rmSync(d, { recursive: true, force: true });
  }
});

// D448: agent_message is listed only for a task Ducter carries messages for (Bridge on, an agent whose
// Mem plugin has no Bridge of its own): such a task's list grows by it, under its own ceiling; a
// Claude Code task's list stays the same.
test("a task Ducter carries messages for: agent_message is listed for it, still under a ceiling", async () => {
  const d = mkdtempSync(join(tmpdir(), "ducter-tools-relay-"));
  const c = startCore({ dataDir: d, port: 0, push: false, platform: "darwin" });
  registerTaskTools(c as never, {});
  const no = { ok: false as const, reason: "refused" as const, message: "" };
  const bridge = { check: async () => ({ ok: true as const, messages: [] }), reply: async () => no, send: async () => no, contacts: async () => ({ ok: true as const, contacts: [], more: false }) };
  const p = createPartner(c as never, fakeRunner(() => {}).runner, { prewarm: false, spine: false, persistState: false, onError: () => {}, bridge, bridgeIntervalMs: 0, bridgeStartMark: false });
  try {
    const listFor = async (taskId: string) => {
      const cfg = c.mcp.configFor({ taskId });
      const req = new Request("http://127.0.0.1/mcp", { method: "POST", headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
      return ((await (await c.mcp.handle(req)).json()) as { result: { tools: { name: string }[] } }).result.tools;
    };
    c.log.append({ stream: "task:tp", origin: "partner", kind: "task_open", body: { taskId: "tp", title: "x", project: "", place: { kind: "none" }, harness: "pi", brief: "x" } });
    c.log.append({ stream: "task:tc", origin: "partner", kind: "task_open", body: { taskId: "tc", title: "x", project: "", place: { kind: "none" }, harness: "claude-code", brief: "x" } });
    c.log.append({ stream: "task:tb", origin: "partner", kind: "task_open", body: { taskId: "tb", title: "x", project: "", place: { kind: "browser" } as never, harness: "claude-code", brief: "x" } });
    const pi = await listFor("tp");
    expect(pi.map((t) => t.name).sort()).toEqual([...TASK_TOOLS, "agent_message"].sort());
    expect(JSON.stringify(pi).length).toBeLessThan(CEILING.taskRelayed);
    // D494: a Claude Code task too (the home receives for every task); never a browser task (D62).
    expect((await listFor("tc")).map((t) => t.name).sort()).toEqual([...TASK_TOOLS, "agent_message"].sort());
    expect((await listFor("tb")).map((t) => t.name)).not.toContain("agent_message");
  } finally {
    await p.close();
    await c.stop();
    rmSync(d, { recursive: true, force: true });
  }
});
