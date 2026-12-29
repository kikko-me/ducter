// D-PENDING-UPDATER: Ducter said yes to its updater: no turn of the partner's starts for two minutes, then what waited is answered.
import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPartner } from "../src/index.ts";
import { FakeClock, fakeCore, fakeRunner } from "./fakes.ts";

test("what the person says while an update may stop Ducter is answered once that is over", async () => {
  const clock = new FakeClock();
  const fc = fakeCore(clock, mkdtempSync(join(tmpdir(), "ducter-rest-")));
  let turns = 0;
  const fr = fakeRunner(async (_i, s) => {
    turns++;
    s.say("Done.");
    s.end();
  });
  fr.bindCards(fc.cards);
  let go!: () => void;
  let rest: Promise<void> | undefined = new Promise<void>((r) => (go = r));
  fc.core.resting = () => rest;
  const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, onError: () => {}, memory: undefined });
  partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "hi" } }));
  await Bun.sleep(50);
  expect(turns).toBe(0);
  expect(partner.atWork!()).toBe(false);
  rest = undefined;
  go();
  await Bun.sleep(20);
  await partner.idle();
  expect(turns).toBe(1);
});
