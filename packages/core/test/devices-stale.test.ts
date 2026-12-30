// D1051: a reading past its minute answers at once (换谁来做 never waits on every agent's CLI);
// Ducter looks again behind it, and a refresh still waits for a fresh one.
import { expect, test } from "bun:test";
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

test("D1247 (#980): the partner waits for the first reading of who can think here, not when the default answered in time before", async () => {
  for (const [before, waits] of [[undefined, true], ["deepseek-harness", true], ["claude-code", false]] as const) {
    const t = tempDir();
    if (before) await Bun.write(`${t.dir}/agents-answered.json`, JSON.stringify({ [before]: { harness: before, installed: true, loggedIn: true } }));
    let read!: () => void;
    const view = createDevicesView({
      dataDir: t.dir,
      platform: "linux",
      auth: { list: () => [] } as any,
      workers: { online: () => [], away: () => new Map(), onChange: () => () => {}, renamed: () => {} } as any,
      probes: {
        cua: async () => ({ version: "0.44.0" }),
        native: async () => undefined,
        kind: async () => "server",
        harnesses: async () => (await new Promise<void>((r) => (read = r)), [{ harness: "deepseek-harness", installed: true, loggedIn: true }]),
      },
    } as any);
    view.harnessesNow();
    let known = false;
    const k = view.agentsKnown().then(() => (known = true));
    await Bun.sleep(1);
    expect([before, known]).toEqual([before, !waits]);
    read();
    await k;
    if (waits) expect(view.harnessesNow()?.[0]?.harness).toBe("deepseek-harness");
    view.stop();
  }
});
