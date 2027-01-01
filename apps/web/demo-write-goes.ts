// D774 (#353): 不用问我的 / Without asking for connection writes. The person's own to-do server (a
// fake MCP server that declares its tools' reach) is connected as "Tasks". They said adding to-dos may
// go without asking; ticking one off was kept by a tap (the service names its Undo: reopen); sharing a
// list is set to Never. In the conversation: one sentence, two to-dos added with no card, and the one
// line that tells them; then a new action's card offers Always do this. Done for you shows Undo where
// one exists and says plainly where none does. A stub runner and no model: the partner's words are
// scripted as the eval's pass looks.
//   DUCTER_PORT=7995 DEMO_LANG=zh bun apps/web/demo-write-goes.ts
//   DEMO_SHOW=unsaid (D1301, #1054): the same for a service that says nothing of its writes: a Notion behind
//   OOMOL, its card with Always do this for one page and what isn't known, and a run's one pause.
//   DEMO_SHOW=pauses: that pause's other two openings: a large first call, and the next write after their Stop here.
// then open http://127.0.0.1:7995/app (the conversation) and /app#settings=partner.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { moreAsk, toldLine } from "@ducter/protocol/src/write-told.ts";
import { shapeOf } from "../../packages/core/src/write-reach.ts";
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";
import { fakeOwnMcp } from "../../packages/core/test/fake-mcp.ts";
import { fakeNotion, HOLIDAY, READING } from "../../packages/core/test/fake-notion.ts";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const scratch = mkdtempSync(join(tmpdir(), "ducter-demo-writegoes-"));
const dataDir = process.env.DUCTER_DATA_DIR ?? join(scratch, "data");
const srv = fakeOwnMcp({ zh });
const core = startCore({ ooSource: noOo, dataDir, persona: { id: "default", name: zh ? "小鸭" : "Duckie", identity: "" }, hostname: process.env.DUCTER_HOST || "127.0.0.1", deviceProbes: { harnesses: async () => [{ harness: "claude-code", installed: true, loggedIn: true }] as never } });
core.setRunner(stubRunner(core) as never);
core.setPartner({ onTrigger() {} });
core.settings.set({ language: zh ? "zh" : "en" });
if (process.env.DEMO_SHOW === "unsaid" || process.env.DEMO_SHOW === "pauses") await unsaid();
else await own();
console.log(`[demo] up at http://127.0.0.1:${core.port}/app (data: ${core.dataDir}; scratch: ${scratch})`);

async function own() {
  const added = await core.connections.add({ url: `${srv.url}/mcp`, name: "Tasks" });
  if (!added.ok) throw new Error("the demo's to-do server didn't connect");
  const id = added.id;
  const at = () => new Date().toISOString();
  const said = zh ? "往清单里加待办不用问我" : "adding to-dos to my list, don't ask me";
  const fa = (await core.connections.facts!(id, "add_task"))!;
  const fc = (await core.connections.facts!(id, "complete_task"))!;
  const add = core.standing.hear("demo:add", { kind: "grant", action: "connection_write", quote: said, conn: { connectionId: id, connection: "Tasks", action: "add_task", title: fa.title, kind: fa.kind } }, at())!.kept!;
  const done = core.standing.tapWrite({ connectionId: id, connection: "Tasks", action: "complete_task", inverse: { action: "reopen_task", by: "service" }, title: fc.title, kind: fc.kind }, at(), zh ? "以后这类直接做" : "Always do this")!;
  // Never, said by the service's own name (share_task) and, where it names none, by what it does (send_message).
  await core.connections.facts!(id, "share_task");
  core.connections.setNever!(id, "share_task", true);
  core.connections.setNever!(id, "send_message", true);

  const log = core.log;
  const say = (origin: "user" | "partner", text: string, more: Record<string, unknown> = {}) => log.append({ stream: "channel", origin, kind: origin === "user" ? "user_msg" : "ai_msg", body: { text, ...more } } as never);
  const u = say("user", zh ? "清单里加上买牛奶和交电费，再把「取快递」勾掉" : "Add milk and the electricity bill to my list, and tick off “pick up the parcel”");
  const items = zh ? ["加上「买牛奶」", "加上「交电费」"] : ["Add “milk”", "Add “electricity bill”"];
  for (const [i, what] of items.entries()) await core.connections.runCovered!(id, "add_task", { title: what }, undefined, { standing: add.id, said: add.text, what });
  const tick = zh ? "勾掉「取快递」" : "Tick off “pick up the parcel”";
  await core.connections.runCovered!(id, "complete_task", { id: "t1" }, undefined, { standing: done.id, said: done.text, tapped: true, what: tick });
  core.standing.firstUse(add.id);
  say("partner", toldLine(zh ? "zh" : "en", { done: [...items, tick], first: true })!, { replyTo: u.seq });

  // A new action on the same connection: its card offers Always do this (code set it: own data, not destructive).
  say("user", zh ? "把「买牛奶」那条标成重要" : "Mark the milk one as important");
  const d: Bodies["decision"] = {
    decisionId: "d_tag",
    question: zh ? "在 Tasks 里把「买牛奶」标成重要？" : "Mark “milk” as important in Tasks?",
    goLabel: zh ? "标成重要" : "Mark important",
    defaultOption: "hold",
    reversible: false,
    write: { connection: id, action: "reopen_task" },
    always: { action: "connection_write", where: [`${id} reopen_task`], conn: { connectionId: id, connection: "Tasks", action: "reopen_task" } },
  };
  core.connections.stage(id, "reopen_task", { id: "t9" }, d.decisionId);
  log.append({ stream: "channel", origin: "partner", kind: "decision", body: d } as never);
}

async function unsaid() {
  const notion = fakeNotion();
  const added = await core.connections.add({ url: notion.url, token: "oct_test", name: "OOMOL" });
  if (!added.ok) throw new Error("the demo's catalog didn't connect");
  const connectionId = added.id;
  const action = "notion.create_page";
  const f = (await core.connections.facts!(connectionId, action))!;
  const conn = (page: string, name: string) => ({ connectionId, connection: "OOMOL", action, title: f.title, kind: f.kind, unsaid: true as const, at: { ids: [page.replaceAll("-", "")], name }, who: "demo", form: f.form!, shapes: [shapeOf({ parentId: page, title: "x" }, f.schema)!] });
  const reading = zh ? "读书清单" : "Reading list";
  const holiday = zh ? "假期计划" : "Holiday plans";
  const go = core.standing.tapWrite(conn(READING, reading), new Date().toISOString(), zh ? "以后这类直接做" : "Always do this")!;
  const books = zh ? ["百年孤独", "活着", "边城", "看不见的城市", "三体", "围城", "呐喊", "小王子"] : ["Piranesi", "Stoner", "Middlemarch", "Invisible Cities", "Gilead", "Dune", "Emma", "Austerlitz"];
  const add = (b: string) => (zh ? `加上《${b}》` : `Add “${b}”`);
  const log = core.log;
  const card = (body: Bodies["decision"]) => {
    core.connections.stage(connectionId, action, { title: body.decisionId }, body.decisionId);
    log.append({ stream: "channel", origin: "partner", kind: "decision", body } as never);
  };
  if (process.env.DEMO_SHOW === "pauses") {
    const pause = (decisionId: string, said: string, next: string, items?: number) => {
      const run = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: said } } as never).seq;
      const more = { standing: go.id, run, done: 0, upTo: 20, ...(items ? { items } : { held: true as const }) };
      card({ decisionId, ...moreAsk(zh ? "zh" : "en", { more, where: reading, wrote: [], next }), defaultOption: "hold", reversible: false, write: { connection: "OOMOL", action, more } });
    };
    pause("d_many", zh ? "把这七本书一起加到读书清单里" : "Add these seven books to my reading list together", zh ? "把《百年孤独》《活着》等 7 本书加到读书清单？" : "Add “Piranesi”, “Stoner” and 5 more books to your reading list?", 7);
    pause("d_held", zh ? "再加一本《小王子》" : "Add “Austerlitz” too", zh ? "把《小王子》加到读书清单？" : "Add “Austerlitz” to your reading list?");
    return;
  }
  const u = log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: zh ? "把这十五本书都加到我 Notion 的读书清单里" : "Add these fifteen books to my reading list in Notion" } } as never);
  for (const b of books.slice(0, 7)) await core.connections.runCovered!(connectionId, action, { parentId: READING, title: b }, undefined, { standing: go.id, said: go.text, tapped: true, what: add(b), run: u.seq } as never);
  const more = { standing: go.id, run: u.seq, done: 7, upTo: 20 };
  const ask = moreAsk(zh ? "zh" : "en", { more, where: reading, wrote: books.slice(0, 7).map(add), next: zh ? `把《${books[7]}》加到读书清单？` : `Add “${books[7]}” to your reading list?` });
  card({ decisionId: "d_more", ...ask, defaultOption: "hold", reversible: false, write: { connection: "OOMOL", action, more } });
  log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: zh ? "假期计划里也加一页行李清单" : "And add a packing page to my holiday plans" } } as never);
  card({ decisionId: "d_first", question: zh ? "在 Notion 的「假期计划」下面加一页「行李清单」？" : "Add a “Packing” page under “Holiday plans” in Notion?", goLabel: zh ? "加上这一页" : "Add the page", defaultOption: "hold", reversible: false, write: { connection: "OOMOL", action }, always: { action: "connection_write", where: [`${connectionId} ${action}`], conn: conn(HOLIDAY, holiday) } });
}
