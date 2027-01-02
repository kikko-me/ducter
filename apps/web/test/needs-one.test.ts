// D1289: one rule for what needs the person (core's truth.ts). Over one real home's board, the list, 下一个 / Next,
// the counts, the things and the land name the same questions; what asks is never said as waiting anywhere.
import { afterEach, expect, test } from "bun:test";
import type { OnHand, ThingView } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import { FakeClock } from "../../../packages/core/src/clock.ts";
import { SETTLE_MS } from "../../../packages/core/src/next-step.ts";
import { startCore } from "../../../packages/core/src/core.ts";
import { createLand } from "../../../packages/core/src/land.ts";
import { tempDir } from "../../../packages/core/test/helpers.ts";
import { strings } from "../src/i18n.ts";

let stops: (() => unknown)[] = [];
afterEach(async () => {
  for (const f of stops.reverse()) await f();
  stops = [];
});

const flush = async () => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0));
};

test("the list, the next one, the counts, the things and the land give one answer", async () => {
  const { dir, cleanup } = tempDir();
  const clock = new FakeClock(Date.now());
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5, clock, nextAsk: async (f) => ({ steps: f.title === "The header" ? [{ who: "person", what: "pick one of the two headers" }] : [] }), deviceProbes: { cua: async () => ({ missing: "test" }), harnesses: async () => [], kind: async () => "laptop" } });
  stops.push(cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setRunner({ async send() { return { delivered: "prompted" as const }; }, async interrupt() {} } as unknown as Runner);
  const made = core.helpers.make({ name: "Order desk", about: "orders", brief: "Answer each order." });
  if (!made.ok) throw new Error(made.error);
  core.keeps.sync();

  const say = (id: string, kind: string, body: object, origin = "system") => core.log.append({ stream: `task:${id}`, origin, kind, body: { taskId: id, ...body } } as never);
  const open = (id: string, attention: string, more: object = {}) => {
    say(id, "task_open", { title: `The ${id}`, brief: "x", project: "", place: { kind: "none" }, harness: "codex", ...more }, "partner");
    say(id, "task_state", { attention, residency: attention === "working" ? "hot" : "parked" });
  };
  const ask = (decisionId: string, taskId?: string) =>
    core.log.append({ stream: "channel", origin: taskId ? "task" : "partner", kind: "decision", body: { decisionId, ...(taskId ? { taskId } : {}), question: `Shall ${decisionId} go out?`, goLabel: "Send", defaultOption: "hold", reversible: false } } as never);
  const waits = (id: string, what: string, person: boolean) => {
    say(id, "report", { state: "blocked", summary: "It is ready.", questions: [], evidence: [] }, "task");
    const seq = core.log.read({ stream: `task:${id}`, kinds: ["report"], limit: 1 })[0]!.seq;
    say(id, "task_gist", { reportSeq: seq, text: "It is ready.", waits: what, ...(person ? { person: true, act: "Pick one of the two headers" } : {}) });
    core.log.append({ stream: "channel", origin: "task", kind: "waiter", body: { waiterId: `w_${id}`, taskId: id, reason: what, state: "armed", at: new Date(clock.now() + 86_400_000).toISOString() } } as never);
  };

  open("cake", "working");
  open("letter", "needs_you"), ask("d_letter", "letter");
  open("reply", "needs_you", { replaces: "letter" }), ask("d_reply", "reply"); // a second question of the same thing
  open("header", "blocked"), waits("header", "their pick of a header", true); // theirs, though nothing asks yet
  open("parcel", "blocked"), waits("parcel", "the parcel", false);
  open("order", "needs_you", { forAuto: made.helper.id }), ask("d_order", "order"); // an Auto's own work
  ask("d_partner"); // the partner's own
  await flush();
  clock.advance(SETTLE_MS); // whose step it is has been read with the whole record (D1312)
  await flush();

  const o: OnHand = core.tasks.onHand();
  const key = (x: { taskId?: string; decisionId?: string; askId?: string }) => x.taskId ?? x.decisionId ?? x.askId!;
  const sorted = (xs: string[]) => [...xs].sort();
  const truth = sorted(o.truth!.needsYou.map(key));
  expect(truth).toEqual(sorted(["d_partner", "header", "letter", "order", "reply"]));
  expect(o.truth!.waiting.map(key)).toEqual(["parcel"]);
  expect(o.tasks.find((c) => c.taskId === "header")!.truth).toMatchObject({ state: "needs_you", waitsFor: "Pick one of the two headers" });

  // The counts.
  expect([o.counts.needs_you, o.things!.counts.needs_you]).toEqual([truth.length, truth.length]);
  expect([o.things!.counts.working, o.things!.counts.waiting]).toEqual([1, 1]);

  // The things: every question on one of them, but the partner's own.
  const asking = (list: readonly ThingView[]) => list.flatMap((t) => (t.state === "needs_you" ? t.asks!.map((a) => a.taskId ?? a.decisionId!) : []));
  expect(sorted([...asking(o.things!.list), "d_partner"])).toEqual(truth);
  expect(o.things!.list.filter((t) => t.state !== "needs_you" && t.asks)).toEqual([]);
  const auto = o.things!.list.find((t) => t.auto)!;
  expect(auto.state).toBe("needs_you");

  // The land: each of them has a seat there, the Auto's among the Autos.
  const land = createLand({ dataDir: dir }).of({ things: o.things!.list, autos: [auto.auto!], day: "2027-01-01" })!;
  const stands = new Set(land.seats.map((s) => s.id));
  expect(o.things!.list.filter((t) => t.state === "needs_you" && !t.auto).every((t) => stands.has(t.id))).toBe(true);
  expect(land.slope.map((s) => s.keep)).toContain(auto.auto!);

  // The list and 下一个 / Next, from the very same frame.
  const { A } = await import("../src/app.ts");
  const { needsYouItems } = await import("../src/onhand.tsx");
  const { needsStops } = await import("../src/sidebar.tsx");
  const { Store } = await import("../src/store.ts");
  A.S = new Store();
  A.L = strings("en");
  A.send = () => {};
  A.S.welcomed = true;
  A.receive({ t: "on_hand", onHand: JSON.parse(JSON.stringify(o)) } as never);
  expect(sorted(needsYouItems().map(key))).toEqual(truth);
  expect(sorted(needsStops().map(key))).toEqual(truth);
});
