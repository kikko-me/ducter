// D1274: a turn's first line is shown in the waiting row while Ducter holds it, and is nowhere else.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PartnerActivity } from "../../protocol/src/index.ts";
import { createPartner } from "../src/partner.ts";
import { FakeClock, fakeCore, fakeRunner, type FakeSession } from "./fakes.ts";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function run(script: (s: FakeSession) => Promise<void>, ask = "#402 怎么样了") {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-held-")));
  const seen: (PartnerActivity | null)[] = [];
  fc.core.activity = { set: (a) => void seen.push(a) };
  const partner = createPartner(fc.core, fakeRunner((_i, s) => script(s)).runner, { now: clock.now, prewarm: false, spine: false, persistState: false } as never);
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: ask } }));
  await partner.idle();
  const said = fc.core.log.read({ stream: "channel", kinds: ["ai_msg", "ack"] }).map((e) => (e.body as { text: string }).text);
  await partner.close();
  return { seen, saying: [...new Set(seen.map((a) => a?.saying).filter(Boolean))], said };
}

test("the line before the work shows while it is held, through its steps, and goes when the message comes", async () => {
  const r = await run(async (s) => {
    s.say("我去看看 #402。");
    await pause(350);
    s.emit({ role: "assistant", tool: { name: "mcp__ducter__log_search", input: { query: "402" } } });
    s.say("两条留言都改好了。");
    await pause(350);
    s.end();
  });
  expect(r.saying).toEqual(["我去看看 #402。"]); // the first only
  expect(r.seen.at(-1)).toBeNull();
  expect(r.said.at(-1)).toBe("两条留言都改好了。");
});

test("a line replaced after a call was shown, and is never in the conversation", async () => {
  const r = await run(async (s) => {
    s.say("我来把它归好。");
    await pause(350);
    s.emit({ role: "assistant", tool: { name: "mcp__ducter__task_group", input: {}, output: "ok", ok: true } });
    s.say("好，已归好。");
    s.end();
  });
  expect(r.saying).toEqual(["我来把它归好。"]);
  expect(r.said).toEqual(["好，已归好。"]);
});

test("an answer said at once, a long one, or one with a link or a list is its message only", async () => {
  expect((await run(async (s) => (s.say("还在跑。"), s.end()))).saying).toEqual([]);
  for (const t of ["一".repeat(121), "先看两件：\n- 一\n- 二", "看 https://example.com/a", "**先看**\n\n再改"]) expect((await run(async (s) => (s.say(t), await pause(350), s.end()))).saying).toEqual([]);
});
