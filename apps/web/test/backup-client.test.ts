// D1212: the page's one way to /backup, on a fake clock: nothing asked while nobody looks, a verb goes before
// a look, and a verb whose answer was lost is only said as missed when the door shows nothing came of it.
import { expect, test } from "bun:test";
import type { BackupVerb, BackupView } from "@ducter/protocol/src/backup.ts";
import { BackupClient, EVERY_GOING, EVERY_STILL, pace } from "../src/backup-client.ts";

const place = { kind: "disk", name: "Backup Disk", at: "/Volumes/Backup Disk" } as const;
const off = { backup: { at: "off", offers: [] } } as BackupView;
const checking = { backup: { at: "checking", place } } as BackupView;
const on = { backup: { at: "on", place, last: { at: "2026-12-28T03:12:00Z", sent: 1 } } } as BackupView;

type Said = { status: number; data?: unknown };
function rig(answer: (v?: BackupVerb) => Said | Promise<Said>) {
  let now = 0;
  const timers = new Set<{ at: number; f: () => void }>();
  const asked: (BackupVerb["do"] | "look")[] = [];
  const o = { hidden: false };
  const c = new BackupClient(
    {
      ask: async (v) => (asked.push(v?.do ?? "look"), answer(v)),
      now: () => now,
      after: (ms, f) => {
        const x = { at: now + ms, f };
        timers.add(x);
        return () => timers.delete(x);
      },
      hidden: () => o.hidden,
    },
    () => {},
  );
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const pass = async (ms: number) => {
    const end = now + ms;
    for (await settle(); ; await settle()) {
      const x = [...timers].filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!x) break;
      timers.delete(x);
      now = x.at;
      x.f();
    }
    now = end;
  };
  return { c, o, asked, settle, pass };
}

test("fast while something is under way, slow while it stands, slower while nobody answers", () => {
  expect([pace(undefined), pace(checking), pace(off), pace(on)]).toEqual([EVERY_GOING, EVERY_GOING, EVERY_STILL, EVERY_STILL]);
  expect([pace(on, 1), pace(on, 2), pace(on, 9)]).toEqual([1000, 2000, EVERY_STILL]);
});

test("looks only while it is watched and in front", async () => {
  const r = rig(() => ({ status: 200, data: on }));
  await r.pass(60_000);
  expect(r.asked).toEqual([]);
  const stop = r.c.watch();
  await r.pass(EVERY_STILL);
  expect(r.asked).toEqual(["look", "look"]);
  stop();
  await r.pass(60_000);
  expect(r.asked).toHaveLength(2);
});

test("a Ducter from before it is asked once", async () => {
  const r = rig(() => ({ status: 404 }));
  r.c.watch();
  await r.pass(60_000);
  expect([r.asked.length, r.c.known, r.c.view]).toEqual([1, false, undefined]);
});

test("one verb at a time; heard, its view is the page's", async () => {
  const r = rig((v) => ({ status: 200, data: v ? checking : off }));
  await r.c.look();
  const first = r.c.do({ do: "use", place: { offer: "a" } });
  expect(await r.c.do({ do: "stop" })).toBe(false);
  expect(await first).toBe(true);
  expect([r.c.view, r.c.doing, r.c.missed]).toEqual([checking, undefined, undefined]);
});

test("an answer that was lost: heard if the door moved, missed if it didn't", async () => {
  let at: BackupView = off;
  const lost = rig((v) => (v ? ((at = checking), { status: 0 }) : { status: 200, data: at }));
  await lost.c.look();
  expect([await lost.c.do({ do: "use", place: { offer: "a" } }), lost.c.missed]).toEqual([true, undefined]);
  const never = rig((v) => (v ? { status: 0 } : { status: 200, data: on }));
  await never.c.look();
  expect([await never.c.do({ do: "stop" }), never.c.missed, never.c.view]).toEqual([false, "stop", on]);
});

test("Back up now with little new: the button waits for it, and it is seen at once", async () => {
  let at: BackupView = on;
  const r = rig(() => ({ status: 200, data: at }));
  const stop = r.c.watch();
  await r.settle();
  void r.c.do({ do: "now" });
  await r.settle();
  expect(r.c.making).toBe(true);
  at = { backup: { ...on.backup, last: { at: "2026-12-28T09:00:00Z", sent: 2645 } } } as BackupView;
  await r.pass(EVERY_GOING);
  expect([r.c.making, r.c.view]).toEqual([false, at]);
  // One that is never heard of again gives the button back.
  void r.c.do({ do: "now" });
  await r.settle();
  await r.pass(20_000);
  expect(r.c.making).toBe(false);
  stop();
});
