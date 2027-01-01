// D1292 (2): a question on a phone, at the lengths real ones have: DEMO_CASE short, long, full (with what another AI found,
// where it came from and two pictures), goes (exact words that go out), huge, shut (a Go that fills the view), unnamed (a Go nothing names), ends (no sentence that asks), fit (a short question with a long Go); pay, key, signin, form: the cards of their own. Made-up words; a stub runner: no git, no model.
// DEMO_GIST=1: the home has read its asking sentences.
//   DUCTER_PORT=7996 DEMO_LANG=zh DEMO_CASE=full bun apps/web/demo-ask-long.ts
import { join } from "node:path";
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";
import type { MediaRef } from "@ducter/protocol";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
/** The partner's own question, not a task's: the count over the composer goes to it in the conversation. */
const own = process.env.DEMO_OWN === "1";
const kase = process.env.DEMO_CASE ?? "full";
const core = startCore({ ooSource: noOo, persona: { id: "default", name: "Ducter", identity: "" }, hostname: "127.0.0.1" });
core.setRunner(stubRunner(core) as never);
core.setPartner({ onTrigger() {} });
core.settings.set({ language: zh ? "zh" : "en", brain: { harness: "codex" } });
const { log } = core;
const store = (core as unknown as { media: { put(b: Uint8Array, o?: { name?: string; files?: boolean }): MediaRef } }).media;
const w = (a: string, b: string) => (zh ? a : b);

const LONG = w(
  "报名页的改动都做完了：表单少了两步，手机上不再横着滚，旧链接会自动跳到新页。上线以后，正在填旧表单的人要重新填一次，今天到现在有 38 个人开着它。要现在上线，还是等今晚 11 点人少的时候？另外旧表单里有 214 条没寄出的确认信，上线后不会再寄，我可以先把它们寄完，大约要二十分钟，再切过去。",
  "The sign-up page is done: two fewer steps, no sideways scrolling on phones, and old links lead to the new page. Once it is live, anyone filling in the old form has to start again, and 38 people have it open today. Publish now, or tonight at 11 when it is quiet? There are also 214 confirmation letters the old form never sent. They won't go out after the switch, so I can send them first, which takes about twenty minutes, and then switch over.",
);
const HUGE = Array.from({ length: 5 }, () => LONG).join("\n\n");
const SHORT = w("报名页做好了，现在上线吗？", "The sign-up page is ready. Publish it now?");
const GO = kase === "short" ? w("上线", "Publish") : w("先把 214 封确认信寄完，再在今晚 11 点把新报名页切上线，并把旧链接都转到新页，切完看十分钟有没有人报名失败", "Send the 214 confirmation letters first, then publish the new page tonight at 11 and lead every old link to it");
// More than a view holds: every one of 34 places named.
const STEPS = `${GO}${w("，然后依次改这些地方的链接：", ", then change the link in each of these: ")}${Array.from({ length: 34 }, (_, n) => w(`第 ${n + 1} 中学门口的海报和公众号菜单`, `the poster and the menu of school ${n + 1}`)).join(w("、", ", "))}`;
const goes = {
  facts: [{ label: w("收件人", "To"), value: "lin@example.com" }, { label: w("抄送", "Cc"), value: "ming@example.com, desk@example.com" }, { label: w("主题", "Subject"), value: w("报名页今晚切换", "The sign-up page moves tonight") }],
  text: w("林老师好，\n\n新的报名页今晚 11 点上线，切换大约需要十分钟。这段时间里打开旧链接的人会看到一句说明，刷新以后就到新页。\n\n已经报过名的 214 位不用重填，确认信会在切换前寄出。如果明早还有人说没收到，请把他们的邮箱发给我，我逐个补寄。\n\n谢谢！", "Hello Lin,\n\nThe new sign-up page goes live tonight at 11. The switch takes about ten minutes. Anyone who opens the old link meanwhile sees one line about it, and the new page after a refresh.\n\nThe 214 people who already signed up don't have to do it again; their letters go out before the switch. If anyone hasn't received one tomorrow morning, send me their address and I will send it again.\n\nThank you!"),
};

const said = (text: string) => log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } } as never);
const answer = (to: number, text: string) => log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text, replyTo: to } } as never);
let u = said(w("报名页太难填了，好多人填到一半就走了，周末前改好它", "People give up halfway through the sign-up form. Fix it before the weekend"));
answer(u.seq, w("好，我来改。先看大家停在哪一步，再把它改短。", "On it. I'll look at where people stop first, then make it shorter."));
u = said(w("旧链接别断了，海报上印的都是旧的", "Keep the old links working, they are printed on the posters"));
answer(u.seq, w("记下了，旧链接会一直能用。", "Noted. The old links will keep working."));

const id = "t_page";
log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: w("把报名页改短", "Make the sign-up page shorter"), project: "", place: { kind: "none" }, harness: "codex", brief: "x" } } as never);
log.append({ stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, type: "text", role: "agent", text: w("表单从五步改成三步，手机宽度都看过了。", "The form went from five steps to three. Checked at phone widths.") } } as never);
let media: MediaRef[] = [];
if (kase === "full") {
  const dir = process.env.DEMO_ASSETS ?? "";
  media = await Promise.all(["a.png", "b.png"].map(async (n) => store.put(new Uint8Array(await Bun.file(join(dir, n)).arrayBuffer()), { name: n })));
}
if (kase === "goes")
  media = [w("报名名单.pdf", "Sign-ups.pdf"), w("切换步骤.pdf", "Switch steps.pdf")].map((name) => store.put(new TextEncoder().encode(`%PDF-1.4\n% ${name}\n%%EOF\n`), { name, files: true }));
// What the home read out of the task's own question (DEMO_GIST=1): its asking sentences.
const report = own ? undefined : log.append({ stream: `task:${id}`, origin: "task", kind: "report", body: { taskId: id, state: "needs_input", summary: w("表单改好了，等你定时间。", "The form is done; the time is yours to pick.") } } as never);
if (report && process.env.DEMO_GIST === "1")
  log.append({ stream: `task:${id}`, origin: "system", kind: "task_gist", body: { taskId: id, reportSeq: report.seq, text: w("等你定上线时间", "Waiting for a time"), asks: [[w("要现在上线，还是等今晚 11 点人少的时候？", "Publish now, or tonight at 11 when it is quiet?")]] } } as never);
log.append({
  stream: "channel", origin: "system", kind: "decision",
  body: {
    decisionId: "d_page", ...(own ? {} : { taskId: id }), direct: true, defaultOption: "hold", reversible: false, goLabel: kase === "goes" ? w("发出去", "Send it") : kase === "shut" ? STEPS : kase === "unnamed" ? w("好", "Go") : GO,
    question: kase === "short" || kase === "fit" ? SHORT : kase === "ends" ? LONG.replace(/[？?]/g, w("，你定。", ", your call.")) : kase === "huge" ? HUGE : kase === "goes" ? w("现在把这封信发给林老师吗？", "Send this letter to Lin now?") : LONG,
    ...(kase === "goes" ? { media } : {}),
    ...(kase === "full" ? { media, look: { by: "claude-code", left: [w("旧链接带参数的 3 种写法没有跳转，海报上的一种就在里面", "3 forms of the old link with parameters don't redirect, one of them is on the posters"), w("切换后 214 封确认信的发件人会变成新域名，可能进垃圾箱", "After the switch the 214 letters come from the new domain and may land in spam")] }, untrusted: { from: ["account"] } } : {}),
    ...(kase === "pay" ? { pay: { site: "hotel.example", amount: "128.00", currency: "USD", what: w("一晚，11 月 20 日", "1 night, Nov 20"), handle: "card:visa-4242", card: "Visa ••4242", last4: "4242", needsCvc: true, firstHere: true } } : {}),
    ...(kase === "key" ? { key: { env: "MAIL_API_KEY", name: w("寄信服务的密钥", "The mail service's key"), why: w("寄那 214 封确认信要用", "To send the 214 letters"), file: ".env" } } : {}),
    ...(kase === "signin" ? { signIn: { site: "mail.example" } } : {}),
    ...(kase === "form" ? { form: { fields: [{ id: "when", kind: "one", label: w("什么时候上线", "When to publish"), options: [w("现在", "Now"), w("今晚 11 点", "Tonight at 11")] }, { id: "letters", kind: "switch", label: w("先寄完确认信", "Send the letters first"), value: true }], submit: w("就这样办", "Do it") } } : {}),
    ...(kase === "goes" ? { write: { connection: "gmail", action: "send", ask: w("现在把这封信发给林老师吗？", "Send this letter to Lin now?"), goes } } : {}),
  },
} as never);
if (!own) core.tasks.setState(id, "needs_you", "parked");
console.log(`[demo] up at http://127.0.0.1:${core.port}/app`);
