// D1247 (#980): an agent that ran out of time as it started, told apart from everything else, and started
// again at once. OAR says most of these only as a sentence, so each is held to the OAR that is installed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { heardError, saidError, UnansweredError } from "../src/internal.ts";
import { pressureNow } from "../src/pressure.ts";
import { anOpening, isMarkedSlow, isSlowStart, isStartLeft, markSlowStart, namedWaitMs, SLOW_START_HEADS, slowStartLine, slowStartWords, startAgain, type SlowTry } from "../src/start-again.ts";

const OAR = join(import.meta.dir, "../../../node_modules/@botiverse/oar/dist");

for (const [i, h] of SLOW_START_HEADS.entries())
  test(`OAR's words ${i + 1}: ${h.text.slice(0, 60)}`, () => {
    expect(readFileSync(join(OAR, h.from), "utf8")).toContain(h.text);
    // The sentence as it comes out, with its holes filled, is what the head matches.
    const holes: Record<string, string> = { method: "initialize", "waiting.method": "get_settings", "waiter.command": "get_state", "formatDuration(limits.requestMs)": "30 seconds", sdkModule: "@cursor/sdk", timeoutMs: "60000" };
    let said = h.text.replace(/^[`"]|[`"]$/g, "").replace(/\$\{(?:String\()?((?:[^{}()]|\([^()]*\))*?)\)?\}/g, (_, k: string) => holes[k] ?? holes[`${k})`] ?? "60");
    if (h.from.endsWith("diagnostics.js")) said = `Cannot read the Pi RPC executable version: exit code unavailable; signal SIGTERM; ${said}`;
    expect({ said, slow: slowStartWords(said) }).toEqual({ said, slow: true });
  });

test("what else goes wrong as an agent starts is never this", () => {
  for (const m of [
    "harness deepseek-harness is not installed",
    "DSH exited before the OAR bridge was ready: did not load within 60 ms",
    "Pi RPC exited with code 1",
    "Not logged in. Please run /login",
    "ACP process exited with code 1",
    "claude SessionStart hooks exceeded the 600000 ms opening pause budget while waiting for initialize; still running: mine",
    "codex reported no thread/settings/updated within 15000 ms, so effort high cannot be confirmed",
    "Failed to run dsh --version: exit code 1; signal none\nstderr (tail):\nfetch: exit code 1; signal none; timeout after 5 ms",
    "their server said: DSH did not answer start within 5 ms",
  ])
    expect({ m, slow: isSlowStart(new Error(m)) }).toEqual({ m, slow: false });
  // The computer didn't answer: the start may be running there, so it is never begun a second time, whatever else its words are.
  for (const m of ["hel didn't answer start in 300 s", "DSH did not answer start within 60000 ms"]) expect(isSlowStart(new UnansweredError(m))).toBe(false);
  // OAR's own word on what kind it was wins over any other.
  expect(isSlowStart(Object.assign(new Error("ACP process exited"), { name: "AcpError", kind: "process_exited", cause: { timeoutMs: 5 } }))).toBe(false);
});

test("structure first: an ACP timeout, a command's own timeout as its cause; marked, it crosses a link as itself", () => {
  const acp = Object.assign(new Error("anything"), { name: "AcpError", kind: "timeout" });
  const probe = new Error("Failed to run", { cause: { exitCode: null, timeoutMs: 15_000 } });
  for (const e of [acp, probe]) {
    expect(isSlowStart(e)).toBe(true);
    const far = heardError(saidError(markSlowStart(e)) as never);
    expect([far.message, isSlowStart(far)]).toEqual([e.message, true]);
  }
  const other = new Error("no");
  expect(markSlowStart(other)).toBe(other);
  // A turn's own words can be the same as a start's: only the mark is asked there.
  const turn = new Error("Pi RPC prompt did not reply within 30 seconds: ");
  expect([isSlowStart(turn), isMarkedSlow(turn), isMarkedSlow(markSlowStart(turn))]).toEqual([true, false, true]);
});

test("how long its own words say it waited", () => {
  expect(["within 60000 ms: x", "within 30 seconds", "after 60000ms", "within 90 s", "none"].map(namedWaitMs)).toEqual([60_000, 30_000, 60_000, 90_000, 0]);
});

/** Starts that take `took[i]` ms of a clock of the test's own and run out of time, then one that opens. */
function starts(took: number[]) {
  let at = 0;
  let n = 0;
  const seen: SlowTry[] = [];
  const start = async () => {
    const ms = took[n++];
    if (ms === undefined) return "open";
    at += ms;
    throw Object.assign(new Error("slow"), { code: "slow_start" });
  };
  return { start, seen, count: () => n, o: { now: () => at, wanted: () => true, slow: (t: SlowTry) => void seen.push(t) } };
}

test("started again at once, three times in all, and no more", async () => {
  const two = starts([60_000]);
  expect(await startAgain(two.start, two.o)).toBe("open");
  expect(two.seen).toEqual([{ try: 1, of: 3, ms: 60_000, again: true }]);
  const all = starts([60_000, 60_000, 60_000, 60_000]);
  await expect(startAgain(all.start, all.o)).rejects.toThrow("slow");
  expect([all.count(), all.seen.map((t) => t.again)]).toEqual([3, [true, true, false]]);
});

test("one that waits minutes by itself isn't waited for twice; any other failure ends it at once", async () => {
  const long = starts([180_000, 180_000]);
  await expect(startAgain(long.start, long.o)).rejects.toThrow("slow");
  expect(long.count()).toBe(1);
  let n = 0;
  await expect(startAgain(async () => (n++, Promise.reject(new Error("not installed"))), { wanted: () => true })).rejects.toThrow("not installed");
  expect(n).toBe(1);
});

test("one opening's starts are shared by every way it takes: three in all, one kept for what follows", async () => {
  const opening = anOpening();
  const resume = starts([60_000, 60_000, 60_000]);
  await expect(startAgain(resume.start, { ...resume.o, opening, keep: 1 })).rejects.toThrow("slow");
  const fresh = starts([60_000, 60_000]);
  await expect(startAgain(fresh.start, { ...fresh.o, opening })).rejects.toThrow("slow");
  expect([resume.count(), fresh.count(), fresh.seen]).toEqual([2, 1, [{ try: 3, of: 3, ms: 60_000, again: false }]]);
  // A resume that waited minutes by itself: what follows it is begun, once.
  const long = anOpening();
  const read = starts([180_000, 180_000]);
  await expect(startAgain(read.start, { ...read.o, opening: long, keep: 1 })).rejects.toThrow("slow");
  const next = starts([60_000, 60_000]);
  await expect(startAgain(next.start, { ...next.o, opening: long })).rejects.toThrow("slow");
  expect([read.count(), next.count()]).toEqual([1, 1]);
});

test("no longer wanted: no other start is begun, and the one under way ends as a start does", async () => {
  for (const opens of [true, false]) {
    let wanted = true;
    let n = 0;
    let go!: () => void;
    const slow = () => Object.assign(new Error("slow"), { code: "slow_start" });
    const going = startAgain(() => (++n === 1 ? Promise.reject(slow()) : new Promise<string>((ok, no) => (go = () => (opens ? ok("it") : no(slow()))))), { wanted: () => wanted }).catch((e) => e);
    while (!go) await Bun.sleep(0);
    wanted = false;
    go();
    const end = await going;
    expect([n, opens ? end : [isMarkedSlow(end), isStartLeft(end)]]).toEqual([2, opens ? "it" : [true, false]]);
  }
});

test("with somewhere for a late session to go: let go at once in the middle of a second start, and what opens after all goes there", async () => {
  let wanted = true;
  let n = 0;
  let open!: (s: string) => void;
  const late: string[] = [];
  const going = startAgain(() => (++n === 1 ? Promise.reject(Object.assign(new Error("slow"), { code: "slow_start" })) : new Promise<string>((r) => (open = r))), {
    wanted: () => wanted,
    pollMs: 1,
    leave: (s) => void late.push(s),
  }).catch((e) => e);
  while (!open) await Bun.sleep(0);
  wanted = false;
  expect(isStartLeft(await going)).toBe(true);
  open("late one");
  await Bun.sleep(0);
  expect([n, late]).toEqual([2, ["late one"]]);
});

test("the log's line: how long, which try, what the computer was short of; nothing where the kernel doesn't say", () => {
  const files: Record<string, string> = {
    "/proc/pressure/io": "some avg10=91.02 avg60=84.21 avg300=40.00 total=1\nfull avg10=1.00 avg60=2.00 avg300=3.00 total=1\n",
    "/proc/pressure/memory": "some avg10=0.00 avg60=3.10 avg300=0.00 total=1\n",
    "/proc/pressure/cpu": "some avg10=0.00 avg60=12.00 avg300=0.00 total=1\n",
  };
  const p = pressureNow((f) => files[f]!);
  expect(slowStartLine("DeepSeek Harness", { try: 1, of: 3, ms: 60_012, again: true }, p)).toBe("DeepSeek Harness didn't start in time: 60 s, try 1 of 3, starting it again (waiting in the last minute: io 84.2%, memory 3.1%, cpu 12.0%)");
  expect(pressureNow(() => { throw new Error("ENOENT"); })).toBeUndefined();
});
