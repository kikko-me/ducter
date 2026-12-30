// D984: what a card's Go would send to other people, read from the question's own words (and the
// Go button's): a push, a PR, a post, a comment, a reply, a merge, an e-mail. One definition for
// the whole product: the second look reads what this matches before the card is shown (fresh-look),
// and a Go default that would do such a thing never applies itself without that look
// (open-asks, decisions, the partner's ask). The Go port (apps/desktop/internal/store/store.go)
// carries the same words, and the shared fixture proves both agree. Pure and language-neutral.
// The D496 command grammar (outward.ts) says what a command already sent; this says what a card
// is about to send.

import { TASK_STEP_ACTIONS } from "./standing.ts";

/** The words that name an act reaching other people. */
export const OUTWARD_ASK =
  /发出去|发到|发布|发送|发给|提交|贴到|贴上|回复|回帖|留言|评论|推送|推上去|推到|开(一个|个)?\s*(draft\s*)?PR|提(一个|个)?\s*PR|合并|合进|发邮件|\b(post|send|publish|submit|reply|comment|push|merge|e-?mail|open (a |the )?(draft )?(PR|pull request))\b/i;

/**
 * D1254: the words of an act that reaches a live system, its data or money: deploy, release, go live, roll out,
 * migrate, pay. Kept apart from OUTWARD_ASK, which also says what another AI reads before it is asked (fresh-look).
 */
const LIVE_ASK =
  /部署|上线|发版|灰度|迁移|放量|回滚|投产|线上|生产环境|生产库|正式环境|付款|转账|下单|转(为|成)?\s*ready|转正式|\b((re)?deploy(s|ing|ment)?|releas(e|es|ing)|ship|go(es|ing)? live|roll(s|ing)?[ -]?out|roll (it|this|that|them) out|migrat(e|es|ing)|run (the |a )?migrations?|promote|(in|on|to|into|against) (the )?prod(uction)?|ready for review|pay|purchase)\b/i;
/** The same words as part of a thing's name ("the deploy date", "部署时间"): nothing is done to it. */
const LIVE_NAMED = /(部署|上线|发版|发布|迁移|灰度|回滚)的?(日期|时间|记录|日志|文档|说明|状态|历史)|灰度图|\b(deploy(ment)?|release|roll-?out) (dates?|times?|timestamps?|logs?|history|status|notes?|docs?)\b/gi;

/** Whether these words name an act on a live system, its data or money. The Go port is liveAsk in store.go. */
export function liveChoice(...texts: (string | undefined)[]): boolean {
  return LIVE_ASK.test(texts.filter((t) => typeof t === "string" && t).join("\n").replace(LIVE_NAMED, " "));
}

/** Whether the Go these words describe would reach other people. */
export function outwardChoice(...texts: (string | undefined)[]): boolean {
  return OUTWARD_ASK.test(texts.filter((t) => typeof t === "string" && t).join("\n")) || liveChoice(...texts);
}

/**
 * Whether a card's Go would reach other people: its words, or the step the task named for it. A
 * card made from a step (D601) carries it as `always.action`, so a card whose words say nothing
 * outward ("继续？") is still known by its step at the door: after a restart, a catch-up, or when
 * an older home wrote it with a Go default.
 */
export function outwardCard(d: { question?: string; goLabel?: string; always?: { action?: string } }): boolean {
  const step = d.always?.action;
  return (!!step && (TASK_STEP_ACTIONS as readonly string[]).includes(step)) || outwardChoice(d.question, d.goLabel);
}
