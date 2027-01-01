// `ducter update` (D148) against a running Ducter (a real core with a fake feed and a fake
// install): --check --json for agents, and --yes required off a terminal.
import { afterEach, expect, test } from "bun:test";
import { parseArgs } from "../src/args.ts";
import { cmdUpdate, createWorkerUpdater, homeHolds, itemState, lastOutcome, outcomeOnWelcome, selfReportAfterRestart } from "../src/update.ts";
import { planFile, readPlan, readResult, writePlan, writeResult } from "@ducter/core/src/update.ts";
import { translator } from "../src/i18n.ts";
import { ansiStyle } from "../src/doctor.ts";
import { startCore, type Core } from "@ducter/core/src/core.ts";
import { tempDir } from "../../core/test/helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function boot(): Core {
  const t = tempDir();
  const core = startCore({
    dataDir: t.dir,
    port: 0,
    batchMs: 5,
    deviceProbes: { cua: async () => ({ missing: "no" }), native: async () => undefined, harnesses: async () => [], kind: async () => "server" },
    update: {
      fetch: async () => new Response(JSON.stringify({ tag_name: "v0.0.4", body: "- Update in place\n<!-- whats-new\nzh: 在任何设备上原地更新\nen: Update in place, from any device\n-->\n" })),
      how: "self",
      version: "0.0.3",
      autoEveryMs: 0,
      run: async (i) => (i.onPhase?.("downloading"), { ok: true, restarting: false, target: "/x" }),
    },
  });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  return core;
}

const t = translator("en");
const style = ansiStyle(false);
const args = (argv: string[]) => {
  const p = parseArgs(["update", ...argv]);
  if (!p.ok) throw new Error("bad args");
  return p.args;
};

test("parses --check, --to, --finish, --all, --yes, --json", () => {
  expect(args(["--check", "--json"])).toMatchObject({ command: "update", check: true, json: true });
  expect(args(["--all", "--yes", "--to", "0.0.3"])).toMatchObject({ all: true, yes: true, to: "0.0.3" });
  expect(args(["--finish", "/d/updates/plan.json"])).toMatchObject({ finish: "/d/updates/plan.json" });
});

test("--check --json: where each device stands, for an agent to read", async () => {
  const core = boot();
  const out: string[] = [];
  expect(await cmdUpdate({ t, style, args: args(["--check", "--json", "--all"]), port: core.port, dataDir: core.dataDir, log: (s) => out.push(s) })).toBe(0);
  const j = JSON.parse(out.join("\n"));
  expect(j.latest).toBe("0.0.4");
  expect(j.devices[0]).toMatchObject({ id: "local", home: true, current: "0.0.3", latest: "0.0.4", available: true, how: "self", notesBy: { zh: ["在任何设备上原地更新"], en: ["Update in place, from any device"] } });
});

// D224: --all is the home's one plan: listed in its order, asked once, followed to its end.
test("--all: the plan in its order, asked once with --yes, followed until it is over", async () => {
  const core = boot();
  await core.release.check(true);
  const out: string[] = [];
  expect(await cmdUpdate({ t, style, args: args(["--all", "--check"]), port: core.port, dataDir: core.dataDir, log: (s) => out.push(s) })).toBe(0);
  expect(out.join("\n")).toContain("1. Ducter on");
  expect(out.join("\n")).toContain("0.0.3 → 0.0.4");
  out.length = 0;
  expect(await cmdUpdate({ t, style, args: args(["--all", "--yes"]), port: core.port, dataDir: core.dataDir, log: (s) => out.push(s) })).toBe(0);
  const text = out.join("\n");
  expect(text).toContain("updated to 0.0.4");
  expect(text).toContain(t("update.all.summary"));
  expect(core.log.read({ stream: "devices", kinds: ["update_all"] }).map((e) => (e.body as any).by)).toEqual(["cli", "cli"]);
  // Nothing behind any more (the plan's step is done; the card shows 回来了): a second --all says so.
  out.length = 0;
  expect(await cmdUpdate({ t, style, args: args(["--all", "--yes", "--json"]), port: core.port, dataDir: core.dataDir, log: (s) => out.push(s) })).toBe(0);
  expect(JSON.parse(out.join("\n"))).toMatchObject({ ok: true, updated: [] });
});

// D187: on a Mac that does tasks for a home elsewhere, `ducter update --check` asked nobody and
// listed only itself. --check goes to the home the CLI follows and lists every computer there.
test("--check lists every computer of the home it follows, not only this one", async () => {
  const devices = [
    { id: "local", name: "Hetzner Server", kind: "server", home: true, state: "awake", harnesses: [], abilities: [], update: { current: "0.0.13", latest: "0.0.13", available: false, how: "self" } },
    { id: "dev_mac", name: "Macbook Pro M3", kind: "laptop", home: false, state: "awake", harnesses: [], abilities: [], update: { current: "0.0.12", latest: "0.0.13", available: true, how: "app" } },
  ];
  const asked: unknown[] = [];
  const fake = (async (target: unknown) => {
    asked.push(target);
    const frames: any[] = [{ t: "update_result", ok: true, update: devices[0]!.update }, { t: "devices", devices }];
    return {
      personaName: "Ducter",
      headSeq: 0,
      replayed: [],
      onHand: { tasks: [] } as any,
      send() {},
      on: () => () => {},
      next: async (match: (f: any) => boolean) => frames.find(match),
      closed: new Promise<void>(() => {}),
      close() {},
    };
  }) as any;
  const out: string[] = [];
  const target = { kind: "remote" as const, address: "https://hel.example", name: "hel.example", token: "dvc.x" };
  expect(await cmdUpdate({ t, style, args: args(["--check"]), port: 7777, dataDir: "/nonexistent", target, connect: fake, log: (s) => out.push(s) })).toBe(0);
  expect(asked).toEqual([target]);
  const text = out.join("\n");
  expect(text).toContain("Hetzner Server");
  expect(text).toContain("Macbook Pro M3");
  expect(text).toContain("0.0.13");
});

test("--check with the home it follows unreachable says so before this computer's own row", async () => {
  const out: string[] = [];
  const target = { kind: "remote" as const, address: "https://hel.example", name: "hel.example", token: "dvc.x" };
  const sys = { fetch: async () => new Response(JSON.stringify({ tag_name: "v0.0.13" })), run: async () => ({ code: 0, out: "" }), freeBytes: () => undefined, sleep: async () => {}, now: () => Date.now() } as any;
  expect(await cmdUpdate({ t, style, args: args(["--check"]), port: 7777, dataDir: "/nonexistent", target, sys, connect: async () => undefined, log: (s) => out.push(s) })).toBe(0);
  expect(out[0]).toBe(t("update.unreached", { name: "hel.example" }));
});

test("D1309: a home too busy to greet is asked again, and its program is never changed behind its back; a port that isn't its own is no home", async () => {
  const run = async (o: { listen?: (r: Request) => Response | Promise<Response>; greetsAt?: number }) => {
    const srv = o.listen && Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: o.listen });
    const port = srv ? srv.port! : 1;
    const out: string[] = [];
    let time = 0;
    let asked = 0;
    const fetched: string[] = [];
    // `direct` is the way that changes the program by itself: it begins by looking for the latest release.
    const sys = { fetch: async (u: string) => (fetched.push(u), new Response("{}", { status: 500 })), run: async () => ({ code: 0, out: "" }), freeBytes: () => undefined, sleep: async (ms: number) => void (time += ms), now: () => (time += 20_000) } as any;
    const conn = { send() {}, next: async () => undefined, on: () => () => {}, close() {} } as any;
    const code = await cmdUpdate({ t, style, args: args(["--yes"]), port, dataDir: "/nonexistent", sys, connect: async () => (++asked === o.greetsAt ? conn : undefined), log: (s) => out.push(s) });
    await srv?.stop(true);
    return { code, out: out.join("\n"), asked, direct: fetched.length > 0, port };
  };
  const ducter = () => Response.json({ ok: true, headSeq: 7 });
  const busy = await run({ listen: ducter });
  expect([busy.code, busy.direct, busy.out]).toEqual([1, false, t("status.noAnswer", { port: busy.port })]);
  const late = await run({ listen: ducter, greetsAt: 3 });
  expect([late.asked, late.direct]).toEqual([3, false]);
  expect((await run({ listen: () => new Response("another program") })).direct).toBe(true);
  expect((await run({})).direct).toBe(true);
  // Its event loop is held: the system takes the call, and no answer comes.
  const mute = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Promise<Response>(() => {}) });
  expect(await homeHolds(mute.port!, 50)).toBe(true);
  await mute.stop(true);
});

test("--to: a container that can't put in the latest one still goes to the version asked for; its Ducter has the word", async () => {
  const device = { id: "local", name: "NAS", kind: "server", home: true, state: "awake", harnesses: [], abilities: [], update: { current: "0.0.13", latest: "0.0.14", available: true, how: "image", newImage: true } };
  const sent: any[] = [];
  const fake = (async () => ({
    send: (f: any) => sent.push(f),
    next: async (match: (f: any) => boolean) => [{ t: "update_result", ok: false, reason: "busy" }, { t: "devices", devices: [device] }].find(match),
    close() {},
  })) as any;
  const go = async (...argv: string[]) => {
    sent.length = 0;
    const out: string[] = [];
    await cmdUpdate({ t, style, args: args([...argv, "--yes"]), port: 1, dataDir: "/nonexistent", connect: fake, log: (s) => out.push(s) });
    return [sent.filter((f) => f.t === "device_update" && !f.check), out.join("\n")] as const;
  };
  expect((await go("--to", "0.0.12"))[0]).toEqual([{ t: "device_update", device: "local", to: "0.0.12" }]);
  const [none, said] = await go();
  expect(none).toEqual([]);
  expect(said).toContain(t("update.how.newImage"));
});

test("without --yes, off a terminal, it changes nothing and asks for --yes", async () => {
  const core = boot();
  const out: string[] = [];
  const err = console.error;
  console.error = (s: string) => out.push(s);
  try {
    expect(await cmdUpdate({ t, style, args: args(["--json"]), port: core.port, dataDir: core.dataDir, log: (s) => out.push(s) })).toBe(2);
  } finally {
    console.error = err;
  }
  expect(out.join("\n")).toContain("--yes");
});

// D156: `ducter update --agents` through a running Ducter: a fake registry, a fake npm.
function bootAgents() {
  const t = tempDir();
  const m = { version: "0.167.0" };
  const runs: string[][] = [];
  const fetch = async (u: string) => (u === "https://registry.npmjs.org/@openai/codex/latest" ? new Response('{"version":"0.168.0"}') : new Response("", { status: 404 }));
  const core = startCore({
    dataDir: t.dir,
    port: 0,
    batchMs: 5,
    deviceProbes: {
      cua: async () => ({ missing: "no" }),
      native: async () => undefined,
      harnesses: async () => [{ harness: "codex", installed: true, loggedIn: true, version: m.version, how: "npm" }],
      kind: async () => "server",
    },
    update: { autoEveryMs: 0 },
    agents: {
      fetch: fetch as any,
      sys: { fetch: fetch as any, run: async (argv) => (runs.push(argv), (m.version = argv.at(-1)!.split("@").at(-1)!), { code: 0, out: "" }), freeBytes: () => undefined, sleep: async () => {}, now: () => Date.now() },
      detect: async () => ({ how: "npm", version: m.version }),
      loggedIn: async () => true,
      exists: () => false,
      autoEveryMs: 0,
    },
  });
  stops.push(t.cleanup, () => core.stop());
  core.setPartner({ onTrigger: () => {} });
  return { core, runs, m };
}

test("--agents --check --json: each AI agent's version, channel and latest; --agents --yes updates the ones behind", async () => {
  expect(args(["--agents", "--check"])).toMatchObject({ agents: true, check: true });
  const { core, runs, m } = bootAgents();
  const out: string[] = [];
  expect(await cmdUpdate({ t, style, args: args(["--agents", "--check", "--json"]), port: core.port, dataDir: core.dataDir, log: (s) => out.push(s) })).toBe(0);
  const j = JSON.parse(out.join("\n"));
  expect(j.agents).toEqual([{ device: "local", deviceName: expect.any(String), harness: "codex", version: "0.167.0", how: "npm", latest: "0.168.0", available: true, standing: "verified", latestVerified: true }]); // D352: 0.168.0 is inside the verified range (to 0.169.1)
  out.length = 0;
  core.devicesView.refresh();
  expect(await cmdUpdate({ t, style, args: args(["--agents", "--yes", "--json"]), port: core.port, dataDir: core.dataDir, log: (s) => out.push(s) })).toBe(0);
  expect(JSON.parse(out.join("\n"))).toEqual({ ok: true, updated: [{ device: expect.any(String), harness: "codex", ok: true, version: "0.168.0" }] });
  expect(runs).toEqual([["npm", "install", "-g", "@openai/codex@0.168.0"]]);
  expect(m.version).toBe("0.168.0");
});

// D227: a step says what it waits on, and why one its computer's Ducter cut off twice didn't update.
test("Update all's lines: waiting for a computer's Ducter or for it to reconnect, started again, cut off twice", () => {
  const base = { key: "agent:mac:codex", kind: "agent" as const, device: "mac", deviceName: "Macbook Pro M3", harness: "codex", from: "0.167.1", to: "0.167.2", at: "x" };
  expect(itemState(t, { ...base, state: "waiting", wait: "ducter" })).toBe("waiting for Ducter on Macbook Pro M3 to finish updating");
  expect(itemState(t, { ...base, state: "running", phase: "updating", wait: "reconnect" })).toBe("waiting for Macbook Pro M3 to reconnect");
  expect(itemState(t, { ...base, state: "running", phase: "updating", retried: true })).toBe("cut off; updating to 0.167.2 again");
  expect(itemState(t, { ...base, state: "failed", reason: "interrupted", retried: true })).toBe("didn't update (Ducter on Macbook Pro M3 restarted during the update and cut it off; tried once more, and it still didn't finish)");
  const zh = translator("zh");
  expect(itemState(zh, { ...base, state: "running", phase: "updating", wait: "reconnect" })).toBe("等 Macbook Pro M3 重新连上");
});

// D690 (#280): a Windows worker's swap ends the process (so its supervisor starts the new
// binary); the helper's outcome, or the restarted worker itself when the helper was cut off with
// the old task instance, says how it went.
test("a Windows worker exits for its restart after the swap", async () => {
  const dataDir = tempDir();
  stops.push(dataDir.cleanup);
  let exited = 0;
  const updater = createWorkerUpdater({
    dataDir: dataDir.dir,
    version: "0.0.3",
    how: "self",
    platform: "win32",
    onRestart: () => exited++,
    run: async (_sys, i) => {
      i.onPhase?.("restarting");
      return { ok: true, restarting: true };
    },
  });
  const sent: any[] = [];
  await updater.handle({ id: 1, args: { to: "0.0.4" } }, (f) => sent.push(f), { critical: () => 0, turning: () => 0 });
  expect(exited).toBe(1);
  expect(sent[0]).toMatchObject({ t: "res", ok: true, result: { ok: true } });
});

test("D1232: a turn that is still going holds a worker's restart at night, in a process of its own no less; a tap waits two minutes for it", async () => {
  for (const [night, turning, kept, asking] of [[true, 1, 0, 0], [true, 0, 1, 0], [true, 1, 1, 1], [true, 1, 1, 2], [false, 1, 1, 0]] as const) {
    let t = 0;
    let settled: unknown;
    const u = createWorkerUpdater({
      dataDir: "/none", version: "0.0.3", how: "self",
      sys: { now: () => t, sleep: async (ms: number) => void (t += ms) } as never,
      run: async (_sys, i) => ((settled = await i.settle!()), (settled as { ok: false; reason: "busy" }) ?? { ok: true, restarting: false, target: "/x" }),
    });
    await u.handle({ id: 1, args: { to: "0.0.4", ...(night ? { night, asking } : {}) } }, () => {}, { critical: () => 0, turning: () => turning, keptTurning: () => kept });
    if (night && turning + kept > asking) expect(settled).toMatchObject({ ok: false, reason: "busy" });
    else expect(settled).toBeUndefined();
  }
});

test("a restarted Windows worker reports the swap when the helper was cut off with the old task", () => {
  const dataDir = tempDir();
  stops.push(dataDir.cleanup);
  writePlan({ dataDir: dataDir.dir, target: "/d/ducter.exe", from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart: "windows-task", task: "Ducter\\Worker", startedAt: "" });
  expect(lastOutcome(dataDir.dir, { version: "0.0.4" })).toBeUndefined(); // nothing written yet
  selfReportAfterRestart(dataDir.dir, "0.0.4");
  expect(readResult(dataDir.dir)).toMatchObject({ ok: true, from: "0.0.3", to: "0.0.4" });
  expect(lastOutcome(dataDir.dir, { version: "0.0.4" })).toMatchObject({ phase: "done", to: "0.0.4" });
  expect(readPlan(planFile(dataDir.dir))).toBeUndefined(); // done with
});

test("the helper's own outcome is never overwritten by the worker's", () => {
  const dataDir = tempDir();
  stops.push(dataDir.cleanup);
  writePlan({ dataDir: dataDir.dir, target: "/d/ducter.exe", from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart: "windows-run", command: "x", startedAt: "" });
  writeResult(dataDir.dir, { from: "0.0.3", to: "0.0.4", ok: false, rolledBack: true, reason: "health", at: new Date().toISOString() });
  selfReportAfterRestart(dataDir.dir, "0.0.4");
  expect(readResult(dataDir.dir)).toMatchObject({ ok: false, rolledBack: true });
  expect(readPlan(planFile(dataDir.dir))).toBeDefined(); // the helper's outcome still to be said
});

test("a worker's outcome is said once: in its hello, or on the welcome when it was written after the hello", () => {
  const dataDir = tempDir();
  stops.push(dataDir.cleanup);
  const sent: unknown[] = [];
  const result = { from: "0.0.3", to: "0.0.4", ok: true, at: new Date().toISOString() };
  const build = () => ({ update: lastOutcome(dataDir.dir, { version: "0.0.4" }) });
  const welcome = (hello: ReturnType<typeof build>) => outcomeOnWelcome(dataDir.dir, hello, "0.0.4", (f) => sent.push(f));

  // Written between the hello and the welcome: sent up, then not again on a reconnect.
  const late = build();
  expect(late.update).toBeUndefined();
  writeResult(dataDir.dir, result);
  welcome(late);
  welcome(late);
  expect(sent).toEqual([{ t: "update", phase: "done", from: "0.0.3", to: "0.0.4" }]);
  expect(readResult(dataDir.dir)?.reported).toBe(true);

  // In the hello already: not sent twice, and the next hello no longer carries it.
  writeResult(dataDir.dir, result);
  const said = build();
  expect(said.update).toMatchObject({ phase: "done" });
  welcome(said);
  expect(sent).toHaveLength(1);
  expect(said.update).toBeUndefined();
});
