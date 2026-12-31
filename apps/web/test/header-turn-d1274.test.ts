// D1274: with nothing on hand, the header never says so while the partner answers what was just said.
import { expect, test } from "bun:test";
import { strings } from "../src/i18n.ts";

test("nothing on hand, a turn, then nothing on hand again", async () => {
  const A = (await import("../src/app.ts")).A as any;
  A.L = strings("en");
  A.pending = [];
  A.S.welcomed = true;
  A.link = () => "up";
  const at = new Date().toISOString();
  expect(A.summaryParts().words).toBe(A.L.t("header.summary.none"));
  A.S.apply({ t: "activity", activity: { step: "thinking", since: at, stepSince: at } });
  expect(A.summaryParts().words).toBe(A.L.t("header.summary.turn"));
  A.S.apply({ t: "activity", activity: null });
  expect(A.summaryParts().words).toBe(A.L.t("header.summary.none"));
});
