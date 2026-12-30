// D1051: a reading past its minute answers at once (换谁来做 never waits on every agent's CLI);
// Ducter looks again behind it, and a refresh still waits for a fresh one.
import { expect, spyOn, test } from "bun:test";
import { PARTNER_FALLBACK } from "@ducter/protocol";
import { createDevicesView } from "../src/devices.ts";
import { tempDir } from "./helpers.ts";

test("a stale probe answers at once and is read again behind it; a refresh waits", async () => {
  const t = tempDir();
  let clock = 0;
  let probes = 0;
  let gate: (() => void) | undefined;
  let signedIn = false;
  const view = createDevicesView({
    dataDir: t.dir,
    now: () => clock,
    cacheMs: 60_000,
    platform: "linux",
    auth: { list: () => [] } as any,
    workers: { online: () => [], away: () => new Map(), onChange: () => () => {}, renamed: () => {} } as any,
    probes: {
      cua: async () => ({ version: "0.44.0" }),
      native: async () => undefined,
      kind: async () => "server",
      harnesses: async () => {
        probes++;
        if (probes > 1) await new Promise<void>((r) => (gate = r));
        return [{ harness: "codex", installed: true, loggedIn: signedIn }];
      },
    },
  } as any);
  let told = 0;
  view.onChange(() => told++);
  const first = await view.frame();
  expect(first.devices[0]!.harnesses[0]!.loggedIn).toBe(false);

  clock = 61_000;
  signedIn = true;
  // The probe behind it is held: the frame must not wait for it.
  const stale = await Promise.race([view.frame(), Bun.sleep(500).then(() => "waited" as const)]);
  expect(stale).not.toBe("waited");
  expect((stale as Awaited<ReturnType<typeof view.frame>>).devices[0]!.harnesses[0]!.loggedIn).toBe(false);
  expect(probes).toBe(2);

  gate!();
  await Bun.sleep(120);
  expect(told).toBeGreaterThan(0);
  expect((await view.frame()).devices[0]!.harnesses[0]!.loggedIn).toBe(true);

  // A refresh (a sign-in, an install) never answers from the old reading.
  signedIn = false;
  view.refresh();
  const fresh = view.frame();
  await Bun.sleep(20);
  gate!();
  expect((await fresh).devices[0]!.harnesses[0]!.loggedIn).toBe(false);
  view.stop();
  t.cleanup();
});

// ---------- D1247 (#980): the first reading, as far as the partner waits for it ----------
const reading = (dir: string, probes: object) =>
  createDevicesView({
    dataDir: dir,
    platform: "linux",
    auth: { list: () => [] } as any,
    workers: { online: () => [], away: () => new Map(), onChange: () => () => {}, renamed: () => {} } as any,
    probes: { cua: async () => ({ version: "0.44.0" }), native: async () => undefined, kind: async () => "server", ...probes },
  } as any);
const row = (harness: string, loggedIn = true) => ({ harness, installed: true, loggedIn });
const never = () => new Promise<never>(() => {});
const settled = async (p: Promise<void> | undefined) => {
  let done = !p;
  void p?.then(() => (done = true));
  await Bun.sleep(1);
  return done;
};

test("D1247 (#980): the partner waits for the first reading of who can think here, not when the default answered in time before", async () => {
  for (const [before, waits] of [[undefined, true], ["deepseek-harness", true], ["claude-code", false]] as const) {
    const t = tempDir();
    if (before) await Bun.write(`${t.dir}/agents-answered.json`, JSON.stringify({ [before]: row(before) }));
    let read!: () => void;
    const view = reading(t.dir, { harnesses: async () => (await new Promise<void>((r) => (read = r)), [row("deepseek-harness")]) });
    view.harnessesNow();
    const k = view.agentsKnown();
    expect([before, await settled(k)]).toEqual([before, !waits]);
    read();
    await k;
    if (waits) expect([view.thinkersNow()?.[0]?.harness, view.agentsKnown()]).toEqual(["deepseek-harness", undefined]);
    view.stop();
  }
});

test("D1247: known as soon as the answer is settled: Claude Code signed in, or each that may be the partner read; not by anything else", async () => {
  const t = tempDir();
  for (const [rows, known] of [
    [[row("claude-code")], true],
    [[row("claude-code", false), row("codex")], false],
    [[row("devin"), row("opencode")], false],
    [[...PARTNER_FALLBACK.map((h) => row(h, h === "deepseek-harness"))], true],
  ] as const) {
    const view = reading(t.dir, { harnesses: (found: (r: unknown) => void) => (rows.forEach(found), never()) });
    const k = view.agentsKnown();
    expect([rows.map((r) => r.harness), await settled(k), view.thinkersNow()?.length]).toEqual([rows.map((r) => r.harness), known, known ? rows.length : undefined]);
    expect(view.harnessesNow()).toBeUndefined(); // the whole reading is not in yet, and isn't said to be
    view.stop();
  }
});

test("D1247: the browser, the kind or cua too slow to say doesn't hold it; a reading that fails doesn't either", async () => {
  const t = tempDir();
  for (const slow of ["cua", "native", "kind"]) {
    const view = reading(t.dir, { harnesses: async () => [row("codex")], [slow]: never });
    await view.agentsKnown();
    expect([slow, view.thinkersNow()?.[0]?.harness]).toEqual([slow, "codex"]);
    view.stop();
  }
  const view = reading(t.dir, { harnesses: () => Promise.reject(new Error("x")) });
  await view.agentsKnown();
  expect(view.agentsKnown()).toBeUndefined();
  view.stop();
});

test("D1247: a reading that never ends is waited for once, longer than one patient check, and no more", async () => {
  const t = tempDir();
  const later: { f: () => void; ms: number }[] = [];
  const timer = spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void, ms: number) => (later.push({ f, ms }), 0)) as never);
  const view = reading(t.dir, { harnesses: never });
  try {
    const [a, b] = [view.agentsKnown(), view.agentsKnown()];
    const limit = later.filter((x) => x.ms > 45_000); // 15 s, then 30 s
    expect([limit.length, a === b]).toEqual([1, true]);
    limit[0]!.f();
    await a;
    expect(view.agentsKnown()).toBeUndefined();
  } finally {
    timer.mockRestore();
    view.stop();
  }
});
