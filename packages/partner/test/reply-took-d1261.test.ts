// D1261: a reply says where its time went: one line in the home's log, on the record, and in `ducter usage`.
import { expect, spyOn, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "../../protocol/src/index.ts";
import { tookLine, usageReport } from "../../protocol/src/usage.ts";
import { usageLines } from "../../cli/src/usage-cmd.ts";
import { translator } from "../../cli/src/i18n.ts";
import { createPartner } from "../src/partner.ts";
import { FakeClock, fakeCore, fakeRunner } from "./fakes.ts";

test("the parts of one reply add up to the wait, in order, with no word of theirs in the log", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-took-"));
  const clock = new FakeClock();
  const fc = fakeCore(clock, dir);
  const fr = fakeRunner(async (_i, s) => {
    clock.advance(9_000); // the model thinks
    s.emit({ role: "tool", tool: { name: "log_read", input: {} } });
    await new Promise((r) => setImmediate(r));
    clock.advance(4_000); // a tool of its works
    s.emit({ role: "tool", tool: { name: "log_read", output: "x", ok: true } });
    await new Promise((r) => setImmediate(r));
    s.say("好。");
    await new Promise((r) => setImmediate(r)); // it is heard before the rest comes
    clock.advance(1_000); // and says the rest
    s.emit({ role: "system", turnEnd: true, usage: { inputTokens: 10, turn: { input: 10, output: 2 } } });
  });
  const lines: string[] = [];
  const spy = spyOn(console, "log").mockImplementation((l: string) => void lines.push(String(l)));
  try {
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, prewarm: false, onError: () => {}, spine: false, persistState: false });
    const said = fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "a private word" } });
    clock.advance(2_000); // read first: was it for a task at work
    fc.core.log.append({ stream: "channel", origin: "system", kind: "straight", body: { msgSeq: said.seq, by: "read" } });
    clock.advance(3_000); // the turn before it goes on
    partner.onTrigger(said);
    await partner.idle();
    const used = fc.events.map((e) => e.body as Bodies["partner_session"]).find((b) => b.event === "turn_used")!;
    expect(used.took).toEqual({ read: 2_000, behind: 3_000, ready: 0, first: 9_000, rest: 5_000, tools: 4_000 });
    const line = lines.filter((l) => l.includes("a reply took"));
    expect(line).toEqual(["[partner] a reply took 19.0 s: Claude Code 14.0 s (first sign after 9.0 s, 4.0 s looking things up), Ducter 5.0 s (2.0 s seeing whether it was for a task, 3.0 s behind the turn before it)"]);
    // A turn no message of theirs waits for says nothing.
    lines.length = 0;
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "system", kind: "report", body: { taskId: "t", state: "done", summary: "x", evidence: [], questions: [] } as never }));
    await partner.idle();
    expect(lines.filter((l) => l.includes("a reply took"))).toEqual([]);
    const r = usageReport(fc.events, { now: clock.now(), days: 1, tzOffsetMin: 0 });
    expect(r.replies).toMatchObject({ n: 1, half: 19_000, most: 19_000 });
    for (const lang of ["en", "zh"] as const) {
      const out = usageLines(translator(lang), r).join("\n");
      expect(out).toContain("19.0");
      expect(out).not.toContain("a private word");
      expect(out).not.toContain("{");
    }
    await partner.close();
  } finally {
    spy.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("nothing of Ducter's to say is not said", () => {
  expect(tookLine({ read: 0, behind: 0, ready: 20, first: 1_000, rest: 200 }, "Pi")).toBe("a reply took 1.2 s: Pi 1.2 s (first sign after 1.0 s), Ducter 0.0 s");
});

test("D1281: a turn a new session began with keeps each step from its beginning to the agent's first tool or word; the next turn keeps none", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-began-"));
  const clock = new FakeClock();
  const fc = fakeCore(clock, dir);
  const beat = () => new Promise((r) => setImmediate(r));
  const fr = fakeRunner(async (input, s) => {
    clock.advance(2_000);
    s.emit({ role: "system", raw: { kind: "user_echo", input } } as never);
    await beat();
    clock.advance(1_000);
    s.emit({ role: "system", raw: { kind: "alive" } } as never);
    await beat();
    clock.advance(4_000);
    s.say("好。");
    await beat();
    s.emit({ role: "system", turnEnd: true, usage: { inputTokens: 10, turn: { input: 10, output: 2 } } });
  });
  const start = fr.runner.harness.start.bind(fr.runner.harness);
  fr.runner.harness.start = async (spec) => {
    clock.advance(3_000);
    return Object.assign(await start(spec), { openSteps: [{ step: "runtime", ms: 1 }, { step: "open", ms: 2_900 }] });
  };
  try {
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, prewarm: false, onError: () => {}, spine: false, persistState: false });
    const say = async () => (partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "a private word" } })), partner.idle());
    await say();
    await say();
    const used = fc.events.map((e) => e.body as Bodies["partner_session"]).filter((b) => b.event === "turn_used");
    expect(used.map((b) => b.began)).toEqual([
      [
        { step: "started", ms: 3_000 },
        { step: "of that: open", ms: 2_900 },
        { step: "read by the agent", ms: 2_000 },
        { step: "its first sign", ms: 1_000 },
        { step: "its first word or tool", ms: 4_000 },
      ],
      undefined,
    ]);
    await partner.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
