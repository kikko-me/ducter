// D915: the author's 0.1.196 board. The conversation said 「1 个待你处理」, its door opened
// 任务, whose head said 「有一个待你处理。」, and nothing on the page said which thing or what to do: the
// count was core's needs-you list, but 等你 was drawn from this device's own split, so a stop the
// person had opened once stood under 一天多没有动静 and an Auto Ducter paused stood only under Auto.
// Now 等你 draws the count's items and only them: every item has its card, and the numbers agree.
import { afterAll, beforeAll, describe, expect, setSystemTime, test } from "bun:test";
import { strings } from "../src/i18n.ts";

// Noon: what the board calls today is the fixture's day, whenever this runs.
const now = new Date(2026, 11, 8, 12).getTime();
beforeAll(() => void setSystemTime(new Date(now)));
afterAll(() => void setSystemTime());
const iso = (ms: number) => new Date(now + ms).toISOString();
const why = "PR Babysitter 连续三轮没能读到 wey-gu/ducter 的检查结果：haswell 上的 gh 登录过期了。我先暂停了它，免得它一直空转。";

const card = (id: string, attention: string, title: string, o: Record<string, unknown> = {}) => ({
  taskId: id,
  persona: "default",
  title,
  project: "",
  place: { kind: "none" as const },
  harness: "claude-code",
  attention,
  residency: "hot",
  openedAt: iso(-80 * 3600_000),
  updatedAt: iso(-5 * 60_000),
  ...o,
});
const tr = (state: string, o: Record<string, unknown> = {}) => ({ state, since: iso(-5 * 60_000), ...o });

async function board(lang: "zh" | "en") {
  const { A } = await import("../src/app.ts");
  const o = await import("../src/onhand.tsx");
  const seen = await import("../src/seen.ts");
  const { Store } = await import("../src/store.ts");
  A.S = new Store();
  A.L = strings(lang);
  A.send = () => {};
  A.S.welcomed = true;
  const stopAt = iso(-72 * 3600_000);
  const tasks = [
    card("stop3d", "blocked", "把 Wrapped 的分享卡片导出成图片", { updatedAt: stopAt, truth: tr("needs_you", { needs: "stopped", waitsFor: "它停下了，没说在等什么。" }) }),
    card("asks", "needs_you", "整理 Mem 导入的边界情况", { waitsFor: "PR #512 要合并到 main 吗？", truth: tr("needs_you", { needs: "question", waitsFor: "PR #512 要合并到 main 吗？" }) }),
    card("vault", "working", "用真实 Vault 做完整 Wrapped 2026", { truth: tr("working") }),
    card("remind", "blocked", "周五提醒我交季度报销", { truth: tr("waiting", { wait: { name: "在等周五早上 9 点。" } }) }),
    card("failed", "failed", "Android 构建在 CI 上挂了", { truth: tr("failed") }),
  ];
  const keeps = [{ id: "k_babysit", title: "PR Babysitter", life: "paused", run: "perItem", wakes: [], roundsRun: 9, pausedWhy: why, pausedBy: "system", items: [], taskIds: [], asks: 0, week: 0, since: iso(-96 * 3600_000) }];
  const truth = {
    needsYou: [
      { ...tr("needs_you", { needs: "stopped", waitsFor: "它停下了，没说在等什么。" }), taskId: "stop3d" },
      { ...tr("needs_you", { needs: "question", waitsFor: "PR #512 要合并到 main 吗？" }), taskId: "asks" },
      { ...tr("needs_you", { needs: "routine", waitsFor: why }), keepId: "k_babysit", line: why },
    ],
    working: [{ ...tr("working"), taskId: "vault" }],
    waiting: [{ ...tr("waiting"), taskId: "remind" }],
    stopped: [],
    done: [],
    failed: [{ ...tr("failed"), taskId: "failed" }],
    asOf: 1,
    at: iso(0),
  };
  A.receive({ t: "on_hand", onHand: { tasks, keeps, counts: { needs_you: 3, working: 1, waiting: 1, done_today: 0 }, waiters: [], groups: [], truth } } as never);
  // The person opened the stop once, three days ago: a look never answers it.
  seen.markSeen("stop3d", stopAt);
  return { A, o };
}

describe("D915: a routine's own question is its card", () => {
  test("a paused routine whose question this device holds is drawn as that question, once", async () => {
    const { A, o } = await board("zh");
    const q = "「自动评审」这个月的用量到了上限（2M）。要放宽到 11M 吗？";
    // The same Auto is the routine Ducter paused, and its question is in the conversation.
    A.S.onHand!.keeps![0]!.routineId = "r_review";
    A.receive({ t: "events", events: [{ seq: 30, ts: iso(-60_000), persona: "default", stream: "channel", origin: "system", kind: "decision", body: { decisionId: "q_budget", routineId: "r_review", question: q, goLabel: "好，放宽到 11M", defaultOption: "hold", reversible: true } }] } as never);
    const items = o.needsYouItems("");
    expect(items.map((i) => i.key).sort()).toEqual(["d:q_budget", "t:asks", "t:stop3d"]);
    const { partnerDs, looseNeeds } = o.needsLoose();
    expect(partnerDs.map((d) => d.decisionId)).toEqual(["q_budget"]);
    expect(looseNeeds).toEqual([]);
    expect(o.stateCounts("")[0]).toBe(3);
  });
});

describe("D915: 等你 draws the count's items", () => {
  for (const lang of ["zh", "en"] as const) {
    test(`${lang}: the count, the head and the drawn cards agree`, async () => {
      const { A, o } = await board(lang);
      const items = o.needsYouItems("");
      expect(items.map((i) => i.key).sort()).toEqual(["k:k_babysit", "t:asks", "t:stop3d"]);
      expect(o.stateCounts("")[0]).toBe(3);
      expect(A.needsCount()).toBe(3);
      // What 等你 draws: the asking task, the stop (a look three days ago does not move it), and the
      // paused Auto as its own card; a failure is a fact, not counted, and stands with today's.
      const lanes = o.lensLanes("");
      const parts = o.boardParts(lanes);
      const { partnerDs, otherAs, looseNeeds } = o.needsLoose();
      const drawn = [
        ...lanes[0]!.map((x) => `t:${x.id}`),
        ...parts.stopped.map((x) => `t:${x.id}`),
        ...parts.ready.map((x) => `t:${x.id}`),
        ...parts.failed.map((x) => `t:${x.id}`),
        ...partnerDs.map((d) => `d:${d.decisionId}`),
        ...otherAs.map((a) => `a:${a.decisionId}`),
        ...looseNeeds.map((i) => i.key),
      ].sort();
      expect(drawn).toEqual(items.map((i) => i.key).sort());
      expect(parts.waiting.map((x) => x.id)).toEqual(["remind"]);
      expect(parts.today.map((x) => x.id)).toContain("failed");
      // The paused Auto's card says what is asked; its why is the line under it.
      expect(looseNeeds[0]!.need).toBe("routine");
      expect(looseNeeds[0]!.line).toBe(why);
      // One item left: the door names it.
      expect(o.doorLineWords([looseNeeds[0]!])).toBe(lang === "zh" ? "「PR Babysitter」在等你" : "“PR Babysitter” is waiting on you");
      // D1213: a task that stopped says so; "waiting on you" is a question they owe.
      const words = (id: string) => o.doorLineWords([items.find((i) => i.key === `t:${id}`)!]);
      expect(words("stop3d")).toContain(lang === "zh" ? "」停下了" : "” has stopped");
      expect(words("asks")).toContain(lang === "zh" ? "」在等你" : "” is waiting on you");
      expect(o.doorLineWords(items)).toBe(A.L.t("door.line", 3));
    });
  }
});
