// D733: the person's own words across a fresh session (the re-cut seed). Every user line
// before the verbatim window rides in a code-built <your_words> block, verbatim and oldest first;
// anchors and kept rules never yield, and past 16K the oldest other lines go first.
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openLog } from "../../core/src/log.ts";
import { createPartner, redactSecrets } from "../src/partner.ts";
import { renderHistoryLine, renderProjection, renderYourWords, YOUR_WORDS_CAP } from "../src/render.ts";
import { estTokens } from "../src/spine/digest.ts";
import { earlierUserWords, fillTrimmed, trimLine, wordLine, YOUR_WORDS_LINE_CHARS, YOUR_WORDS_TAIL_CHARS } from "../src/your-words.ts";
import { FakeClock, fakeCore, fakeRunner } from "./fakes.ts";
import { memorySpineStore } from "../src/spine/spine.ts";

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "ducter-yourwords-"));
  dirs.push(d);
  return d;
};

function setup(seed: (fc: ReturnType<typeof fakeCore>, clock: FakeClock) => void, opts: Record<string, unknown> = {}, script = (_i: string, s: import("./fakes.ts").FakeSession) => {
  s.say("好。");
  s.end();
}) {
  const clock = new FakeClock();
  const fc = fakeCore(clock, tmp());
  seed(fc, clock);
  const fr = fakeRunner(script);
  const partner = createPartner(fc.core, fr.runner, {
    now: clock.now,
    prewarm: false,
    onError: (e: unknown) => { if (process.env.YW_DEBUG) console.error(e); },
    spine: false,
    persistState: false,
    historyLimit: 4,
    ...opts,
  });
  const say = async (text: string) => {
    clock.advance(60_000);
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } }));
    await partner.idle();
  };
  return { clock, fc, fr, partner, say };
}

test("a cold seed carries the person's earlier words verbatim, oldest first, before the window", async () => {
  const rule = "以后 PR 别直接合，先问我。";
  const w = setup((fc) => {
    fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: rule } });
    fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "好，合并前都先问你。" } });
    for (let i = 0; i < 5; i++) {
      fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `第 ${i + 1} 条闲聊` } });
      fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "嗯。" } });
    }
  });
  await w.say("在吗");
  const seed = w.fr.sessions[0]!.inputs[0]!;
  expect(seed).toContain("<your_words>");
  expect(seed).toContain(`#1 ${rule}`);
  expect(seed.indexOf("<your_words>")).toBeLessThan(seed.indexOf("<conversation_so_far>"));
  // The window starts at the last 4 events, so the rule is not in it: one copy, not two.
  expect(seed.match(new RegExp(rule, "g"))!.length).toBe(1);
  // Oldest first: the rule comes before the first filler line.
  expect(seed.indexOf(`#1 ${rule}`)).toBeLessThan(seed.indexOf("#3 第 1 条闲聊"));
  await w.partner.close();
});

test("the very first message is not duplicated in the block (no history yet)", async () => {
  const w = setup(() => {});
  await w.say("你好，第一次说话");
  const seed = w.fr.sessions[0]!.inputs[0]!;
  expect(seed).not.toContain("<your_words>");
  expect(seed.match(/你好，第一次说话/g)!.length).toBe(1);
  await w.partner.close();
});

test("a line that is in the verbatim window is not repeated in the block", async () => {
  const w = setup((fc) => {
    fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "只有这一句" } });
  });
  await w.say("接着说");
  const seed = w.fr.sessions[0]!.inputs[0]!;
  expect(seed).not.toContain("<your_words>");
  expect(seed.match(/只有这一句/g)!.length).toBe(1);
  await w.partner.close();
});

test("a low recutTokens forces a re-cut, and the rule said 30+ turns earlier is in the new seed", async () => {
  const rule = "以后 PR 别直接合，先问我。";
  const w = setup(
    (fc, clock) => {
      fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: rule } });
      fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "好。" } });
      for (let i = 0; i < 40; i++) {
        clock.advance(60_000);
        fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `第 ${i + 1} 条闲聊` } });
        fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "嗯。" } });
      }
    },
    { historyLimit: 40, recutTokens: 1_000 },
    (_i, s) => {
      s.say("好。");
      s.emit({ role: "system", turnEnd: true, usage: { inputTokens: 10, contextTokens: 50_000 } });
    },
  );
  await w.say("今天几号？");
  await w.say("acme/web#12 直接合了吧");
  expect(w.partner.stats.recuts).toBeGreaterThan(0);
  expect(w.fr.sessions.length).toBeGreaterThan(1);
  const seed = w.fr.sessions.at(-1)!.inputs[0]!;
  expect(seed).toContain("<your_words>");
  expect(seed).toContain(`#1 ${rule}`);
  expect(seed.slice(seed.indexOf("<conversation_so_far>"))).not.toContain(rule);
  await w.partner.close();
});

test("a frozen digest's anchor and a kept rule never yield, even when they are the oldest", async () => {
  const big = "字".repeat(9_000);
  const w = setup(
    (fc) => {
      const anchor = fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `最早的一句 ${big}` } });
      const rule = fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "规则：这类不用它" } });
      for (let i = 0; i < 10; i++) fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `后来 ${i} ${big}` } });
      const store = memorySpineStore();
      store.freeze({
        id: "S0001",
        kind: "segment",
        fromSeq: anchor.seq,
        toSeq: anchor.seq,
        body: { v: 1, id: "S0001", from: anchor.seq, to: anchor.seq, t0: new Date().toISOString(), t1: new Date().toISOString(), srcTokens: 1, writer: "mechanical", toc: [], decisions: [], superseded: [], anchors: [{ at: anchor.seq, quote: "最早的一句" }], opened: [], closed: [], windows: [], narrative: "" },
      });
      (fc.core as { spine?: unknown }).spine = store;
      (fc.core as { said?: unknown }).said = { keptFrom: (seq: number) => (seq === rule.seq ? [{ text: "这类不用它", harness: "codex" }] : []) };
    },
    { historyLimit: 4 },
  );
  await w.say("在吗");
  const seed = w.fr.sessions[0]!.inputs[0]!;
  expect(seed).toContain("#1 最早的一句");
  expect(seed).toContain("#2 规则：这类不用它");
  expect(seed).toContain("</your_words>");
  await w.partner.close();
});

test("the block can be turned off (the eval's without arm)", async () => {
  const w = setup(
    (fc) => {
      fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "早先说过的一句话" } });
      for (let i = 0; i < 5; i++) {
        fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `填 ${i}` } });
        fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "嗯。" } });
      }
    },
    { yourWords: false },
  );
  await w.say("在吗");
  expect(w.fr.sessions[0]!.inputs[0]!).not.toContain("<your_words>");
  await w.partner.close();
});

test("DUCTER_YOUR_WORDS=off turns it off too (the eval's toggle)", async () => {
  process.env.DUCTER_YOUR_WORDS = "off";
  try {
    const w = setup((fc) => {
      fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "早先说过的" } });
      for (let i = 0; i < 5; i++) {
        fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `填 ${i}` } });
        fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "嗯。" } });
      }
    });
    await w.say("在吗");
    expect(w.fr.sessions[0]!.inputs[0]!).not.toContain("<your_words>");
    await w.partner.close();
  } finally {
    delete process.env.DUCTER_YOUR_WORDS;
  }
});

test("no line of theirs goes for room, however many and however old (D1262)", () => {
  const lines = Array.from({ length: 400 }, (_, i) => ({ seq: i + 1, text: `第 ${i + 1} 句 ${"词".repeat(90)}` }));
  const out = renderYourWords(lines, new Set());
  for (const l of lines) expect(out).toContain(`#${l.seq} 第 ${l.seq} 句`);
  expect(YOUR_WORDS_CAP).toBe(16_000);
});

test("the older lines as what lasts of them, the newer exact; a pinned one exact wherever it is (D1262)", () => {
  const lines = [{ seq: 1, text: "钉住的原话" }, { seq: 2, text: "嗯，表格就算了吧，以后都别用。" }, { seq: 3, text: "看下这个" }, { seq: 9, text: "新的一句" }];
  const out = renderYourWords(lines, new Set([1]), { held: [{ at: 1, text: "钉" }, { at: 2, text: "回复里不用表格" }, { at: 7, text: "它的原话已经不在了" }], once: 1, to: 3 });
  expect(out).toContain("#2 回复里不用表格");
  expect(out).toContain("#1 钉住的原话");
  expect(out).not.toContain("#1 钉\n");
  expect(out).toContain("#9 新的一句");
  expect(out).not.toContain("看下这个");
  expect(out).toContain("1 other lines asked for one piece of work only");
  expect(out).not.toContain("已经不在了");
});

// ---------- D762: one line cut at 600 characters; the module the eval shares ----------

test("one long line keeps its first 600 and last 200 characters, with a pointer to the cut middle", () => {
  const long = "a".repeat(450) + "，以后 PR 别直接合，先问我。" + "b".repeat(2000) + "另外，回复我别用加粗。";
  const out = renderYourWords([{ seq: 7, text: long }, { seq: 9, text: "短的一句" }], new Set());
  const line = out.split("\n").find((l) => l.startsWith("#7 "))!;
  expect(line).toContain("以后 PR 别直接合"); // inside the first 600 characters
  expect(line).toContain("另外，回复我别用加粗。"); // D768: inside the last 200
  expect(line).not.toContain("b".repeat(400)); // the middle is cut
  const cut = [...long].length - YOUR_WORDS_LINE_CHARS - YOUR_WORDS_TAIL_CHARS;
  expect(line).toContain(` …[${cut} characters cut here: log_read #7]… `);
  expect([...line.replace(/^#7 /, "").replace(/ …\[.*$/, "")].length).toBe(YOUR_WORDS_LINE_CHARS);
  expect([...line.replace(/^.*\]… /, "")].length).toBe(YOUR_WORDS_TAIL_CHARS);
  expect(out).toContain("#9 短的一句"); // a short line is whole
  expect(wordLine({ seq: 3, text: "x".repeat(800) })).toBe(`#3 ${"x".repeat(800)}`); // up to 600 + 200: whole
  expect(wordLine({ seq: 3, text: "x".repeat(801) })).toContain("…[1 characters cut here: log_read #3]…");
});

test("earlierUserWords: only the person's own words, redacted, before the window; pins and kept rules protected", () => {
  const dir = tmp();
  const log = openLog({ path: join(dir, "d.db"), persona: "t", clock: { now: () => 0 } });
  const u = (text: string, extra: Record<string, unknown> = {}) => log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text, ...extra } as never }).seq;
  const own = u("never post in #general for me");
  const fwd = u("someone else's thread text", { forwarded: true });
  const media = u("", { media: [{ id: "m1", name: "a.png", mime: "image/png", bytes: 10 }] });
  log.append({ stream: "channel", origin: "peer", kind: "bridge_msg", body: { direction: "in", messageId: "x", from: "agent", text: "an agent's words", state: "held" } as never });
  const secret = u(`my token is ghp_${"a".repeat(36)} keep it`);
  const pinned = u("钉住的一句");
  const window = u("in the window already");
  const got = earlierUserWords(log, window, { redact: (t) => redactSecrets(t), protect: (s) => s === pinned });
  expect(got.lines.map((l) => l.seq)).toEqual([own, secret, pinned]);
  expect(got.lines.map((l) => l.text).join("\n")).not.toContain("a".repeat(36));
  expect(got.lines.map((l) => l.seq)).not.toContain(fwd);
  expect(got.lines.map((l) => l.seq)).not.toContain(media);
  expect([...got.protect]).toEqual([pinned]);
  log.close?.();
});

test("placement: after <earlier_conversation>, before <open_items> and the window", () => {
  const ev = (seq: number, kind: string, body: unknown) => ({ seq, ts: "2026-11-30T10:00:00.000Z", stream: "channel", origin: kind === "user_msg" ? "user" : "partner", kind, body }) as never;
  const out = renderProjection([ev(40, "user_msg", { text: "now" })], [], { taskTitle: () => undefined, decision: () => undefined }, { earlier: "S0001 …", ledger: "- (open) answer", yourWords: renderYourWords([{ seq: 2, text: "a rule" }], new Set()) });
  const at = (s: string) => out.indexOf(s);
  expect(at("<earlier_conversation>")).toBeGreaterThanOrEqual(0);
  expect(at("<earlier_conversation>")).toBeLessThan(at("<your_words>"));
  expect(at("</your_words>")).toBeLessThan(at("<open_items>"));
  expect(at("<open_items>")).toBeLessThan(at("<conversation_so_far>"));
});

test("a pinned line never yields in a real seed (D381 pins)", async () => {
  const big = "字".repeat(590);
  let pinSeq = 0;
  const w = setup(
    (fc) => {
      pinSeq = fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `钉住：回复我不要用表格 ${big}` } }).seq;
      for (let i = 0; i < 12; i++) fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `后来 ${i} ${big}` } });
      (fc.core as { pins?: unknown }).pins = { list: () => [{ id: "p1", seq: pinSeq, index: 0, title: "钉住", ui: { type: "table", title: "钉住", columns: ["a"], rows: [["b"]], plain: "钉住" } }] };
    },
    { historyLimit: 2, yourWords: 1_000 },
  );
  await w.say("在吗");
  const seed = w.fr.sessions[0]!.inputs[0]!;
  expect(seed).toContain(`#${pinSeq} 钉住：回复我不要用表格`);
  expect(seed).toContain("#2 后来 0"); // and no other line goes either (D1262)
  await w.partner.close();
});

// ---------- D762: the trimmed window (an experiment, off by default) ----------

test("trimLine: a long reply keeps its first line and a pointer; the person's lines and short replies stay whole", () => {
  const reply = { seq: 12, kind: "ai_msg" } as never;
  const user = { seq: 11, kind: "user_msg" } as never;
  const long = `[10:00 you] First line of the answer.\n${"more detail ".repeat(60)}`;
  expect(trimLine(reply, long)).toBe("[10:00 you] First line of the answer. …[cut; log_read #12 for the rest]");
  expect(trimLine(user, long)).toBe(long);
  expect(trimLine(reply, "[10:00 you] short")).toBe("[10:00 you] short");
});

test("fillTrimmed: the same budget holds more of the person's lines, and starts on one", () => {
  const dir = tmp();
  const log = openLog({ path: join(dir, "d.db"), persona: "t", clock: { now: () => 0 } });
  for (let i = 0; i < 20; i++) {
    log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `question ${i}` } });
    log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: `Answer ${i}.\n${"long detail ".repeat(80)}` } as never });
  }
  const all = log.read({ stream: "channel", fromSeq: 1, limit: 100 });
  const window = all.slice(-6); // three exchanges
  const ctx = { taskTitle: () => undefined, decision: () => undefined };
  const line = (e: never) => renderHistoryLine(e, ctx);
  const filled = fillTrimmed(log, window, line as never);
  const users = (es: { kind: string }[]) => es.filter((e) => e.kind === "user_msg").length;
  expect(users(filled)).toBeGreaterThan(users(window));
  expect(filled[0]!.kind).toBe("user_msg");
  const size = (es: typeof all, trim: boolean) => es.reduce((n, e) => n + estTokens(`#${e.seq} ${trim ? trimLine(e, line(e as never)!) : line(e as never)!}`), 0);
  expect(size(filled, true)).toBeLessThanOrEqual(size(window, false));
  log.close?.();
});

test("trimReplies on: the seed's window shows long replies cut, the person's own lines whole", async () => {
  const w = setup(
    (fc) => {
      for (let i = 0; i < 3; i++) {
        fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: `问题 ${i}` } });
        fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: `回答 ${i}。\n${"细节".repeat(200)}` } });
      }
    },
    { historyLimit: 6, trimReplies: true },
  );
  await w.say("在吗");
  const seed = w.fr.sessions[0]!.inputs[0]!;
  expect(seed).toContain("…[cut; log_read #");
  expect(seed).not.toContain("细节".repeat(200));
  expect(seed).toContain("问题 0");
  await w.partner.close();
});

test("while condensing is owed the oldest long lines keep less of themselves; none goes, and short ones stay whole (D1262)", () => {
  const long = (i: number) => `第 ${i} 句的开头 ${"长".repeat(900)} 第 ${i} 句的结尾`;
  const lines = Array.from({ length: 60 }, (_, i) => ({ seq: i + 1, text: i % 2 ? `第 ${i} 条短话，一字不少` : long(i) }));
  const out = renderYourWords(lines, new Set([3]), undefined, 16_000);
  for (const l of lines) expect(out).toContain(`\n#${l.seq} 第 ${l.seq - 1} `);
  for (const l of lines.filter((_, i) => i % 2)) expect(out).toContain(l.text);
  const of = (seq: number) => out.split("\n").find((x) => x.startsWith(`#${seq} `))!.length;
  expect(of(1)).toBeLessThan(260);
  expect(of(3)).toBeGreaterThan(800); // a pinned one is exact
  expect(of(59)).toBeGreaterThan(800); // the newest are the last to be shortened
  expect(out).toContain("第 0 句的结尾");
  expect(estTokens(out)).toBeLessThan(16_500);
});

// D1262, the second check: a key of no known format reached a fresh start, and was kept in the condensed words.
test("a key of no known format is in no part of a fresh start: their words, a card's answer, what was stored before", async () => {
  const hex = "0123456789abcdef";
  const key = `${Array.from({ length: 32 }, (_, i) => hex[(i * 7 + 3) % 16]).join("")}.${["Qz7", "mK2", "vX9", "tR4", "bL"].join("")}`;
  const dir = tmp();
  const { mkdirSync, writeFileSync } = await import("node:fs");
  mkdirSync(join(dir, "partner"), { recursive: true });
  writeFileSync(join(dir, "partner", "state.json"), JSON.stringify({ lastingWords: [{ from: 1, to: 1, held: [{ at: 1, text: `用这个 ${key} 连` }], once: [], replaced: [] }] }));
  const clock = new FakeClock();
  const fc = fakeCore(clock, dir);
  const user = (text: string) => fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text } });
  user(`用这个 ${key} 连`);
  fc.core.log.append({ stream: "channel", origin: "partner", kind: "decision", body: { decisionId: "d1", question: "把新账号的密码填在这里", goLabel: "好", holdLabel: "先不", defaultOption: "hold", reversible: true } as never });
  fc.core.log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d1", option: "reply", by: "user", text: "blue-otter-9" } as never });
  fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: `好，用 ${key}` } });
  for (let i = 0; i < 6; i++) user(`闲聊 ${i}`), fc.core.log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: "嗯" } });
  const fr = fakeRunner((_i, s) => (s.say("好。"), s.end()));
  for (const historyLimit of [4, 40]) {
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, prewarm: false, spine: false, persistState: true, historyLimit, freshPerTurn: true } as never);
    clock.advance(60_000);
    partner.onTrigger(user("在吗"));
    await partner.idle();
    await partner.close();
  }
  const seeds = fr.sessions.map((s) => s.inputs[0]!);
  expect(seeds.join("")).toContain("[secret removed");
  for (const s of seeds) {
    expect(s).not.toContain(key.slice(0, 32));
    expect(s).not.toContain("blue-otter-9");
  }
});
