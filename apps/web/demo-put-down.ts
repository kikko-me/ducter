// D1292: a task put down with its question open, and one still asking, in one conversation. A stub runner: no git, no model.
//   DUCTER_PORT=7996 DEMO_LANG=zh bun apps/web/demo-put-down.ts
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const core = startCore({ ooSource: noOo, persona: { id: "default", name: "Ducter", identity: "" }, hostname: "127.0.0.1" });
core.setRunner(stubRunner(core) as never);
core.setPartner({ onTrigger() {} });
core.settings.set({ language: zh ? "zh" : "en" });
const ask = (id: string, title: string, question: string, goLabel: string) => {
  core.log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title, project: "", place: { kind: "none" }, harness: "codex", brief: title } } as never);
  core.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: `d_${id}`, taskId: id, question, goLabel, defaultOption: "hold", reversible: false, direct: true } } as never);
  core.tasks.setState(id, "needs_you", "parked");
};
core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: zh ? "周末前把报名页和旧数据都弄好" : "Get the sign-up page and the old data done before the weekend" } } as never);
ask("t_old", zh ? "清理旧的报名数据" : "Clear the old sign-up data", zh ? "去年的 214 条报名记录可以删掉吗？" : "Can last year's 214 sign-ups be deleted?", zh ? "删掉" : "Delete them");
ask("t_page", zh ? "上线报名页" : "Publish the sign-up page", zh ? "报名页做好了，现在上线吗？" : "The sign-up page is ready. Publish it now?", zh ? "上线" : "Publish");
core.tasks.setState("t_old", "dropped", "parked");
console.log(`[demo] up at http://127.0.0.1:${core.port}/app`);
