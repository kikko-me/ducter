// A demo core for D1230: a server ("studio") whose own browser the system won't start. The partner's one
// message with the line, the task held for it on Tasks, and the card in Your devices. No Chrome is started:
// the judging start is a pretend one. DEMO_LANG=zh|en, DEMO_WHY=sandbox|disk|memory|unknown.
// DEMO_ONLY=1: a bare Chrome starts there, and only the profile the task needs doesn't (a lock another computer left).
// POST /mend on DEMO_CTL_PORT: the line was run.
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";
import { sandboxCommand } from "../../packages/core/src/browser/chrome.ts";
import { BrowserTroubleError, type BrowserTrouble } from "../../packages/core/src/browser/trouble.ts";

// Never this computer's own GitHub sign-in in a shot.
process.env.GH_CONFIG_DIR = process.env.DUCTER_DATA_DIR;

const zh = process.env.DEMO_LANG !== "en";
const why = (process.env.DEMO_WHY ?? "sandbox") as BrowserTrouble["why"];
const only = process.env.DEMO_ONLY === "1";
const trouble: BrowserTrouble = only ? { why: "unknown", detail: "The profile appears to be in use by another Chromium process (4242) on another computer (studio-old).", command: "rm '/home/ada/.ducter/browser-profiles/default/SingletonLock'" } : why === "sandbox" ? { why, command: sandboxCommand("/home/ada/.ducter")! } : why === "unknown" ? { why, detail: "Check failed: . shared memory region couldn't be mapped" } : { why };
let mended = false;
const core = startCore({
  ooSource: noOo,
  persona: { id: "default", name: "Ducter", identity: "" },
  hostname: "127.0.0.1",
  platform: "linux",
  update: { homeName: "studio", autoEveryMs: 0 },
  deviceProbes: { cua: async () => ({ missing: "no" }), native: async () => undefined, harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true, version: "2.1.331" }], kind: async () => "server" },
  browser: { env: {}, ask: () => undefined, find: () => ({ path: "/home/ada/.ducter/browser/158.0.8127.36/chrome-linux64/chrome", version: "158.0.8127.36", source: "ducter" }), proof: { on: () => "demo", facts: () => String(mended), everyMs: 300, prove: async () => mended || only || trouble }, launch: async () => Promise.reject(new BrowserTroubleError(trouble)) },
});
core.settings.set({ language: zh ? "zh" : "en" });
core.setPartner({ onTrigger() {} });
const say = (kind: "user_msg" | "ai_msg", text: string) => core.log.append({ stream: "channel", origin: kind === "user_msg" ? "user" : "partner", kind, body: { text } as any });
say("user_msg", zh ? "帮我看看这三家民宿下周末还有没有空房" : "Check whether these three guesthouses have a room next weekend");
say("ai_msg", zh ? "好，我去三家的网站上看，看完列给你。" : "On it. I'll check all three sites and list what's free.");
const id = "t_rooms";
core.log.append({ stream: `task:${id}`, origin: "partner", kind: "task_open", body: { taskId: id, title: zh ? "查下周末三家民宿的空房" : "Check three guesthouses for next weekend", place: { kind: "browser", profile: "default" }, harness: "claude-code", brief: "…" } as any });
const runner = stubRunner(core);
core.tasks.setState(id, "blocked", "warm", "browser:mend:studio");
core.setRunner(runner);
if (process.env.DEMO_CTL_PORT) Bun.serve({ port: Number(process.env.DEMO_CTL_PORT), fetch: () => ((mended = true), new Response("ok")) });
console.log("ready");
