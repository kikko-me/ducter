import { expect, test } from "bun:test";
import { readOnce } from "../eval/home-probe.ts";

const row = { harness: "claude-code", installed: true, loggedIn: true };

test("every core of a run shares one reading, and each hears its rows", async () => {
  let reads = 0;
  const probe = readOnce(async () => (reads++, [{ ...row }]));
  const heard: string[] = [];
  const all = await Promise.all([probe((r) => heard.push(r.harness)), probe((r) => heard.push(r.harness)), probe()]);
  expect(reads).toBe(1);
  expect(heard).toEqual(["claude-code", "claude-code"]);
  all[0]![0]!.loggedIn = false; // one core's rows are its own
  expect((await probe())[0]!.loggedIn).toBe(true);
});

test("a reading that failed is read again", async () => {
  let reads = 0;
  const probe = readOnce(async () => (reads++ ? [{ ...row }] : Promise.reject(new Error("slow"))));
  await expect(probe()).rejects.toThrow("slow");
  expect(await probe()).toHaveLength(1);
});
