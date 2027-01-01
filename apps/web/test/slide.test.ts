// D1295: where what a finger lets go of comes to rest, and how far it gives past its ends.
import { expect, test } from "bun:test";
import { give, lands } from "../src/slide.ts";

test("a flick goes the way it points from wherever it is, a slow hand to the nearer place", () => {
  const l = [0, 200];
  expect([lands(l, 90, 0), lands(l, 110, 0), lands(l, 30, 0.6), lands(l, 170, -0.6)]).toEqual([0, 1, 1, 0]);
  expect([lands(l, -20, -1), lands(l, 230, 1)]).toEqual([0, 1]); // past an end it comes back
  expect([lands([0, 200, 500], 220, 0.5), lands([0, 200, 500], 480, -0.5)]).toEqual([2, 1]);
});

test("past an end it gives less with every px, and never comes loose", () => {
  expect(give(0)).toBe(0);
  let was = 0, step = Infinity;
  for (let d = 20; d < 900; d += 20) {
    const y = give(d, 90);
    expect(y).toBeGreaterThan(was);
    expect(y - was).toBeLessThan(step);
    [step, was] = [y - was, y];
  }
  expect(was).toBeLessThan(51);
  expect(give(-40)).toBe(-give(40));
});
