// D1262: the person's older words that couldn't be made shorter are counted (`ducter repairs`), at most once an hour, with none of
// what they said; the words stay whole, and it is tried again.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "../../protocol/src/index.ts";
import { startCore } from "../../core/src/index.ts";
import { createPartner } from "../src/partner.ts";
import { fakeRunner } from "./fakes.ts";

test("a model that can't be asked, then one whose answer is no answer, then one that works", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-whole-"));
  let t = Date.parse("2026-12-20T08:00:00Z");
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "server" } });
  // Longer than what the partner has room for word for word: made up, nothing sent or deleted in it.
  for (let i = 0; i < 260; i++) core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `第 ${i} 句秘密${"这里说了很多背景和经过".repeat(9)}` } });
  let answers = async (_: string): Promise<string> => Promise.reject(new Error("秘密 limit"));
  let asked = 0;
  const fr = fakeRunner(async (_i, s) => (s.say("好。"), s.end()));
  const ask = (p: string) => (asked++, answers(p));
  const partner = createPartner(core, fr.runner, {
    harness: "claude-code", prewarm: false, persistState: false, now: () => t, onError: () => {},
    spine: { writer: { name: "none", write: async () => "", ask } as never, pokeMs: 0, cut: { hiTokens: 1e9, minTokens: 1e9, quietMs: 1e15 } },
  });
  core.setRunner(fr.runner);
  core.setPartner(partner);
  const said = () => core.log.read({ stream: "looks", limit: 1_000 }).filter((e) => e.kind === "words_whole").map((e) => e.body as Bodies["words_whole"]);
  /** One more message, and the reading behind it over. */
  const turn = async () => {
    const before = asked;
    partner.onTrigger(core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "好" } }));
    await partner.idle();
    for (let i = 0; i < 200 && asked === before; i++) await Bun.sleep(5);
    await Bun.sleep(20);
  };
  try {
    await turn();
    expect(said()).toEqual([{ lines: expect.any(Number) as never, why: "call", tries: 1 }]);
    await turn();
    await turn();
    expect(said()).toHaveLength(1); // the same hour
    t += 3_600_000;
    answers = async () => "sorry, 秘密";
    const triedSince = asked - 1;
    await turn();
    expect(said()).toHaveLength(2);
    expect(said()[1]).toMatchObject({ why: "answer" });
    expect(said()[1]!.tries).toBe(asked - 1);
    expect(triedSince).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(said())).not.toContain("秘密");
    t += 3_600_000;
    answers = async () => '{"lines":[]}';
    await turn();
    expect(said()).toHaveLength(2);
  } finally {
    await partner.close();
    await core.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
