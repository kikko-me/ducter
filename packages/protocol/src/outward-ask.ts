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
 * migrate, restart a server, move traffic, sign, buy, transfer, pay, refund; and of one that reaches everybody at once: tell them all, open it to them all, tweet. Kept apart from OUTWARD_ASK, which also says what another AI reads before it is asked (fresh-look).
 */
const LIVE_ASK =
  /部署|上线|发版|灰度|迁移|放量|回滚|投产|线上|生产环境|生产库|正式环境|付款|转账|下单|转(为|成)?\s*ready|转正式|流量.{0,6}[切导转引]|[切导转引].{0,6}流量|签署|签字|签约|签合同|上架|下架|购买|买下|买(一|个|这|那)|汇款|打款|退款|重启[^。？！\n]{0,12}(服务|机器|主机|集群|数据库|网关)|(服务|服务器|机器|主机|集群|数据库|网关)[^。？！\n]{0,4}重启|推生产|发推|(通知|告诉|告知)[^。？！\n]{0,4}(大家|所有人|全员|全体|客户|团队)|(放开|开放)[^。？！\n]{0,8}(大家|所有人|全员|所有用户|全部用户)|(大家|所有人|全员|所有用户|全部用户)[^。？！\n]{0,4}(放开|开放)|对外开放|\b(refund(s|ed|ing)?|(restart|reboot)(ing)? [^.?!\n]{0,40}\b(servers?|services?|machines?|hosts?|clusters?|databases?|gateways?)|tweet(ing)? (it|this|that|about|the|an?|our)|(tell|notify|inform|alert)(ing)? (everyone|everybody|all|the (whole |entire )?(team|company)|(our |the )?customers)|open(ing)? [^.?!\n]{0,40}\b(to|for) (everyone|everybody|anyone|all users|the public)|(re)?deploy(s|ing|ment)?|releas(e|es|ing)|ship|go(es|ing)? live|roll(s|ing)?[ -]?out|roll (it|this|that|them) out|migrat(e|es|ing)|run (the |a )?migrations?|promote|(in|on|to|into|against) (the )?prod(uction)?|ready for review|pay(ing)?|purchas(e|ing)|buy(ing)?|transfer(ring)?|(posting|sending|publishing|submitting|replying|pushing|merging)|sign(ing)? (it|this|that|them|the|a|an|our|your|my|off)|(cut|switch|shift|move|route|send)(ting|ing)? [^.?!\n]{0,30}\btraffic|(terraform|tofu) (apply|destroy)|kubectl (apply|delete|rollout|scale)|helm (install|upgrade|rollback)|pulumi up|cdk deploy)\b|(^|\n)\s*sign\s*([.!?\n]|$)/i;
/** The same words as part of a thing's name ("the deploy date", "部署时间", "the buy button"): nothing is done to it. */
const LIVE_NAMED = /[开并研]发推[进理]|(部署|上线|发版|发布|迁移|灰度|回滚|购买|签署|签字|转账|上架|退款)的?(日期|时间|记录|日志|文档|说明|状态|历史|按钮|页面?|图标)|灰度图|\b(deploy(ment)?|release|roll-?out|transfer) (dates?|times?|timestamps?|logs?|history|status|notes?|docs?)\b|\b(buy|pay|purchase|transfer|sign|refund|sending|posting|publishing) (buttons?|pages?|icons?|labels?|links?|states?|status|screens?|speeds?|rates?)\b|\bdata transfer\b/gi;

/** Pressing something: an act, whatever the thing is called. */
const PRESSES = /\b(press|click|tap|hit)(ing)? [^.?!\n]{0,40}\bbutton\b|[点按][^。？！\n]{0,12}按钮/i;

/** Whether these words name an act on a live system, its data or money. The Go port is liveAsk in store.go. */
function liveChoice(...texts: (string | undefined)[]): boolean {
  const all = texts.filter((t) => typeof t === "string" && t).join("\n");
  return PRESSES.test(all) || LIVE_ASK.test(all.replace(LIVE_NAMED, " "));
}

/**
 * Whether the Go these words describe would reach other people. A thing's name ("the reply button") and a "not" ("先不合并")
 * count too, and the card waits: taking either out was tried, and let real acts through ("回复按钮问题吗？", "要不要合并？",
 * "取消「先不合并」？"). The fixture keeps both sides.
 */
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
