// D1259: whether words that went on to a task were a request of their own is recorded once the turn is over: the same
// words to several are an instruction, and what answers its open question is an answer.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPartner } from "../src/index.ts";
import { FakeClock, fakeCore, fakeRunner, type Script } from "./fakes.ts";

const PLACE = { kind: "repo", repoPath: "/tmp/garden" };

function setup(script: (call: (tool: string, args: object) => Promise<any>, n: number, fc: ReturnType<typeof fakeCore>) => Promise<void>) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-partner-note-")));
  const run: Script = async (_i, s, n) => {
    await script((t, a) => fc.callTool(t, a), n, fc);
    s.end();
  };
  const fr = fakeRunner(run);
  fr.bindCards(fc.cards);
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: () => {} });
  const user = async (text: string, more: object = {}) => {
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...more } } as never));
    await partner.idle();
  };
  return { fc, fr, partner, user };
}

const owners = (w: ReturnType<typeof setup>, id: string) => w.fc.events.filter((e) => e.kind === "task_owner" && (e.body as any).taskId === id).map((e) => (e.body as any).request);

test("words to one task are a request; the same words to two are an instruction; each its own part, a request each", async () => {
  const ids: string[] = [];
  const w = setup(async (call, n) => {
    if (n === 0) for (const title of ["Review the shop's sign-in", "Review the shop's cart"]) ids.push((await call("task_open", { title, place: PLACE })).taskId);
    else if (n === 1) for (const taskId of ids) await call("task_send", { taskId });
    else if (n === 2) await call("task_send", { taskId: ids[0] });
    else for (const [i, taskId] of ids.entries()) await call("task_send", { taskId, asks: [["fix the logo", "check the prices"][i]] });
  });
  await w.user("Review these two");
  await w.user("Be careful with both");
  expect(ids.map((id) => owners(w, id).at(-1))).toEqual([false, false]);
  await w.user("And make the blog's cards show a picture");
  expect(ids.map((id) => owners(w, id).at(-1))).toEqual([true, false]);
  await w.user("fix the logo, and check the prices");
  expect(ids.map((id) => owners(w, id).at(-1))).toEqual([true, true]);
  expect(owners(w, ids[0]!).filter((x) => x)).toHaveLength(1);
});
