// D1266: words passed on to work that is there already put its row under them, as opened work does; one row when two
// parts of a message went to the same task, and an answer beside it stays a line. The row is core's own, from the Log.
//   DUCTER_PORT=7712 DUCTER_DATA_DIR=$(mktemp -d) DEMO_LANG=zh DEMO_STAGE=after bun apps/web/demo-sent-on.ts
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const stage = process.env.DEMO_STAGE ?? "after";
const after = stage !== "before";
const w = (z: string, e: string) => (zh ? z : e);
const core = startCore({ ooSource: noOo, persona: { id: "default", name: zh ? "小鸭" : "Duckie", identity: "" }, deviceProbes: { cua: async () => ({ missing: "demo" }), kind: async () => "laptop", harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }] as never } });
core.setRunner(stubRunner(core));
core.setPartner({ onTrigger() {} });
core.settings.set({ language: zh ? "zh" : "en" });
const log = (kind: string, body: object, origin = "partner", stream = "channel") => core.log.append({ stream, origin, kind, body } as never).seq;
const open = (taskId: string, title: string, said: number) => {
  log("task_open", { taskId, title, brief: title, project: "", place: { kind: "none" }, harness: "claude-code", cause: { said: [said] } }, "partner", `task:${taskId}`);
  log("job_status", { jobId: `j_${taskId}`, text: title, state: "running", taskId });
};

const a = log("user_msg", { text: w("帮我订下周六四个人的火锅位子，要靠窗。", "Book a table for four next Saturday, by the window.") }, "user");
log("ack", { jobId: "j_t_table", text: w("我来订，订好了告诉你。", "I'll book it and tell you when it's done."), replyTo: a });
open("t_table", w("订下周六的火锅位子", "Book the table for next Saturday"), a);
const b = log("user_msg", { text: w("~/dev/lumen 加个暗色模式", "Add dark mode to ~/dev/lumen") }, "user");
log("ack", { jobId: "j_t_dark", text: w("我来加暗色模式。", "I'll add dark mode."), replyTo: b });
open("t_dark", w("Lumen 加暗色模式", "Dark mode for Lumen"), b);
core.tasks.setState("t_table", "working", "hot", w("海边路那家六点半有位，在问靠窗的", "Harbour Road has 6:30 free; asking for the window"));
core.tasks.setState("t_dark", "working", "hot");
const c = log("user_msg", { text: w("位子改成六个人。还有，那家得能停车。", "Make the table for six. And they need parking.") }, "user");
if (after) log("sent_on", { msgSeq: c, taskId: "t_table" }), log("sent_on", { msgSeq: c, taskId: "t_table" });
// DEMO_STAGE=two: one message handed to two tasks.
if (stage === "two") {
  const e = log("user_msg", { text: w("周六那天晚点到，七点半；暗色模式先别上线。", "We'll be later on Saturday, 7:30. And don't ship dark mode yet.") }, "user");
  log("sent_on", { msgSeq: e, taskId: "t_table" }), log("sent_on", { msgSeq: e, taskId: "t_dark" });
}
// DEMO_STAGE=stopped: the table waits for an answer from outside, and a reply was sent to its card.
if (stage === "stopped") {
  core.tasks.setState("t_table", "blocked", "parked", w("店家明天回话", "The restaurant answers tomorrow"));
  log("user_msg", { text: w("河边那家也问一下", "Ask the one by the river too"), reply: { seq: c, from: "partner", kind: "task", quote: w("订下周六的火锅位子", "Book the table for next Saturday"), ts: new Date().toISOString(), subject: "task:t_table", state: "waiting", line: w("店家明天回话", "The restaurant answers tomorrow"), taskIds: ["t_table"] } }, "user");
}
// DEMO_STAGE=long: a long conversation after the first message; on SIGUSR2 the last words are passed on, for a reader who
// has scrolled up.
if (stage === "long") {
  for (let i = 1; i <= 24; i++) {
    const q = log("user_msg", { text: w(`第 ${i} 个问题：一英里是多少公里？`, `Question ${i}: how many km in a mile?`) }, "user");
    log("ai_msg", { text: w("一英里约等于 1.609 公里，十英里就是 16 公里多一点。", "About 1.609 km, so ten miles is a little over 16."), replyTo: q });
  }
  const m = log("user_msg", { text: w("位子改成八个人。", "Make the table for eight.") }, "user");
  process.on("SIGUSR2", () => log("sent_on", { msgSeq: m, taskId: "t_table" }));
}
const d = log("user_msg", { text: w("一英里是多少公里？", "How many km in a mile?") }, "user");
log("ai_msg", { text: w("一英里约等于 1.609 公里。", "About 1.609 km."), replyTo: d });
console.log(core.log.read({ kinds: ["subject_card"], limit: 20 }).map((e) => JSON.stringify(e.body)).join("\n"));
