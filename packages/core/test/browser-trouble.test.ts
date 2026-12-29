// A Chrome that can't start says why (D-PENDING-BROWSER). A server, 2026-12: it died by a signal in a quarter of a second,
// was waited for for 20 s, and every browser task for five weeks heard a made-up timeout. The Chrome here is
// a script that ends as the real one did (the lines are from Chrome 158 on Ubuntu 24.04).
import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { TaskCard } from "@ducter/protocol";
import { createCanStart, type CanStartOptions } from "../src/browser/can-start.ts";
import { launchChrome, readInstalled, sandboxCommand } from "../src/browser/chrome.ts";
import { BROWSER_HOLD, createBrowserMend } from "../src/browser/mend.ts";
import { workerBrowserOps } from "../src/browser/remote.ts";
import { BrowserTroubleError, tellingLine, troubleFrom, troubleOf, type BrowserTrouble } from "../src/browser/trouble.ts";
import { createWorkerBrowse } from "../src/worker-browse.ts";
import { heardError, saidError } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../src/core.ts";
import { openTask, tempDir } from "./helpers.ts";

const NO_SANDBOX = `[41:41:1229/101500.123456:FATAL:content/browser/zygote_host/zygote_host_impl_linux.cc:144] No usable sandbox! If you are running on Ubuntu 23.10+ or another Linux distro that has disabled unprivileged user namespaces with AppArmor, see docs.
Received signal 6
#0 0x5c5f0d0e8a13 base::debug::CollectStackTrace()
  r8: 0000000000000000  r9: 0000000000000000 r10: 0000000000000008
[end of stack trace]`;

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((f) => f()));
const dir = () => {
  const td = tempDir();
  cleanups.push(td.cleanup);
  return realpathSync(td.dir);
};
/** A Chrome that says `log` and ends with `end` (sh). */
function chromeAt(path: string, log: string, end: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\necho start >> "${path}.starts"\ncat >&2 <<'EOL'\n${log}\nEOL\n${end}\n`);
  chmodSync(path, 0o755);
  return path;
}
const starts = (path: string) => (existsSync(`${path}.starts`) ? readFileSync(`${path}.starts`, "utf8").trim().split("\n").length : 0);
const failure = async (p: Promise<unknown>) => p.then(() => undefined, (e: Error) => e);

describe("a start that fails says why", () => {
  const at = (d: string) => ({ profileDir: join(d, "browser-profiles", "default"), restricted: true });

  test("ended by a signal: told at once, never waited for as a slow start", async () => {
    const d = dir();
    const chrome = chromeAt(join(d, "browser", "158.0.1.2", "chrome-linux64", "chrome"), NO_SANDBOX, "kill -ABRT $$");
    const t0 = Date.now();
    const e = await failure(launchChrome({ chrome, ...at(d) }));
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(troubleOf(e)).toEqual({ why: "sandbox", command: sandboxCommand(d, chrome) });
    expect(starts(chrome)).toBe(1); // nothing about it changes by itself
  });

  test("the line covers the Chrome that failed: this folder's, by its real path, or the one it was", () => {
    const d = dir();
    chromeAt(join(d, "home", "browser", "1", "chrome-linux64", "chrome"), "", "exit 0");
    symlinkSync(join(d, "home"), join(d, "link"));
    expect(sandboxCommand(join(d, "link"), join(d, "link", "browser", "1", "chrome-linux64", "chrome"))).toContain(` ${join(d, "home", "browser", "*", "chrome-linux*", "chrome")} flags`);
    expect(sandboxCommand(d, "/opt/google/chrome/chrome")).toContain(" /opt/google/chrome/chrome flags");
  });

  test("a sandbox stopped by something else than AppArmor gets no line that wouldn't help", async () => {
    const d = dir();
    const chrome = chromeAt(join(d, "chrome"), NO_SANDBOX, "kill -ABRT $$");
    expect(troubleOf(await failure(launchChrome({ chrome, ...at(d), restricted: false })))).toEqual({ why: "sandbox", detail: "No usable sandbox!" });
  });

  test("an unknown end is tried once more, then said in Chrome's own last telling words", async () => {
    const d = dir();
    const chrome = chromeAt(join(d, "chrome"), `[1:2:1229/1.2:ERROR:gpu/x.cc:9] The thing broke\n[1:2:1229/1.2:ERROR:dbus/bus.cc:4] Failed to connect to the bus`, "exit 7");
    expect(troubleOf(await failure(launchChrome({ chrome, ...at(d) })))).toEqual({ why: "unknown", detail: "The thing broke" });
    expect(starts(chrome)).toBe(2);
  });

  test("a Chrome still running with no port is a real timeout, with no cause made up", async () => {
    const d = dir();
    const chrome = chromeAt(join(d, "chrome"), "", "exec sleep 30");
    const e = await failure(launchChrome({ chrome, ...at(d) }, 500));
    expect(e?.message).toContain("in time");
    expect(troubleOf(e)).toBeUndefined();
  });

  test("the causes, by how it ended and what it said", () => {
    const of = (x: Partial<Parameters<typeof troubleFrom>[0]>) => troubleFrom({ code: null, signal: null, log: "", ...x }).why;
    expect(of({ code: 127, log: "chrome: error while loading shared libraries: libnss3.so: cannot open shared object file: No such file or directory" })).toBe("libraries");
    expect(of({ code: 21, log: "[1:1:1229/1:ERROR:chrome/browser/process_singleton_posix.cc:367] The profile appears to be in use by another Chromium process (4242) on another computer (old)." })).toBe("profile");
    expect(of({ signal: "SIGBUS", free: 4096 })).toBe("disk");
    expect(of({ signal: "SIGKILL", oom: true })).toBe("memory");
    expect(of({ signal: "SIGKILL" })).toBe("unknown"); // someone killed it: not called memory
    expect(tellingLine(NO_SANDBOX)).toStartWith("No usable sandbox!");
  });

  test("the cause crosses a worker's socket; a worker from before says only words", () => {
    const e = heardError(JSON.parse(JSON.stringify(saidError(new BrowserTroubleError({ why: "disk" })))));
    expect(troubleOf(e)?.why).toBe("disk");
    expect(troubleOf(heardError(saidError(new Error("Chrome didn't open its DevTools port in time"))))).toBeUndefined();
  });

  test("a data folder that moved with its browser starts the Chrome in the new place", () => {
    const d = dir();
    const old = join(d, "old");
    const chrome = chromeAt(join(old, "browser", "158.0.1.2", "chrome-linux64", "chrome"), "", "exit 0");
    writeFileSync(join(old, "browser", "installed.json"), JSON.stringify({ version: "158.0.1.2", path: chrome, at: "" }));
    renameSync(old, join(d, "new"));
    expect(readInstalled(join(d, "new"))?.path).toBe(join(d, "new", "browser", "158.0.1.2", "chrome-linux64", "chrome"));
  });
});

const SANDBOX: BrowserTrouble = { why: "sandbox", command: "sudo sh -c '…'" };

describe("whether it can start is judged by starting it", () => {
  /** One computer: what a proof stands on, whether Chrome starts there now, and a mend's facts. */
  function computer(d: string, sys = { user: "1000", id: "m1", os: "24.04", path: join(d, "browser", "1", "chrome") }) {
    const c = { ...sys, starts: true, facts: "a", now: 1_000_000_000, tried: 0, changes: 0 };
    const make = (more: Partial<CanStartOptions> = {}) =>
      createCanStart({
        dataDir: d,
        find: () => ({ path: c.path, version: "1" }),
        prove: async () => (c.tried++, c.starts ? true : SANDBOX),
        on: (x) => [c.user, c.id, c.os, x.path].join("|"),
        facts: () => c.facts,
        now: () => c.now,
        changed: () => c.changes++,
        ...more,
      });
    return { c, make };
  }

  test("a home already broken when it takes the update finds it by itself", async () => {
    const { c, make } = computer(dir());
    c.starts = false; // installed.json says installed; nothing was ever proven
    const s = make();
    expect(s.trouble()).toBeUndefined();
    await s.look();
    expect(s.trouble()).toEqual(SANDBOX);
    expect(c.changes).toBe(1); // the card and the conversation hear of it
    const again = make(); // a restart knows at once, before trying
    expect(again.trouble()).toEqual(SANDBOX);
  });

  test.each([
    ["root to a normal user", { user: "0" }],
    ["another computer (a move, a restored copy)", { id: "m0" }],
    ["the system upgraded", { os: "22.04" }],
    ["the data folder moved", { path: "/old/.ducter/browser/1/chrome" }],
  ])("proven before, then %s: started again, not taken for granted", async (_, before) => {
    const { c, make } = computer(dir());
    const now = { user: c.user, id: c.id, os: c.os, path: c.path };
    Object.assign(c, before);
    await make().look();
    expect(c.tried).toBe(1);
    await make().look();
    expect(c.tried).toBe(1); // unchanged: proven once is enough
    Object.assign(c, now, { starts: false });
    const s = make();
    await s.look();
    expect(c.tried).toBe(2);
    expect(s.trouble()).toEqual(SANDBOX);
  });

  test("mended: back at the next look, with no restart and no tap; unchanged, it isn't tried every time", async () => {
    const { c, make } = computer(dir());
    c.starts = false;
    const s = make();
    await s.look();
    expect(c.tried).toBe(1);
    for (let i = 0; i < 20; i++) (c.now += 15_000), await s.look();
    expect(c.tried).toBe(1);
    // The profile's file is written, and loaded only a moment after the look that saw it.
    c.facts = "b";
    c.now += 15_000;
    await s.look();
    expect(s.trouble()).toEqual(SANDBOX);
    c.starts = true;
    c.now += 15_000;
    await s.look();
    expect(s.trouble()).toBeUndefined();
  });

  test("a change no fact shows is found by the slow try", async () => {
    const { c, make } = computer(dir());
    c.starts = false;
    const s = make();
    await s.look();
    c.starts = true;
    c.now += 31 * 60_000;
    await s.look();
    expect(s.trouble()).toBeUndefined();
  });

  test("a start a task needed counts: a failure turns it off, a held profile doesn't", async () => {
    const { make } = computer(dir());
    const s = make();
    s.heard({ why: "profile" });
    expect(s.trouble()).toBeUndefined();
    s.heard(SANDBOX);
    expect(s.trouble()).toEqual(SANDBOX);
    s.heard(undefined);
    expect(s.trouble()).toBeUndefined();
  });

  test("a slow start proves neither", async () => {
    const { c, make } = computer(dir());
    const s = make({ prove: async () => (c.tried++, undefined) });
    await s.look();
    await s.look();
    expect(s.trouble()).toBeUndefined();
    expect(c.tried).toBe(1); // and isn't tried again at once
  });
});

test("a computer that only does tasks: its card says it can't before the task's error lands, and comes back by itself", async () => {
  const d = dir();
  const chrome = chromeAt(join(d, "browser", "1", "chrome-linux64", "chrome"), NO_SANDBOX, "kill -ABRT $$");
  const sent: any[] = [];
  let ok = true;
  let facts = "a";
  const w = createWorkerBrowse({ dataDir: d, platform: "linux", env: {}, send: (f) => sent.push(f), cua: async () => ({ missing: "no" }), native: async () => undefined, find: () => ({ path: chrome, version: "1" }), ask: () => undefined, proof: { prove: async () => ok || SANDBOX, on: () => "here", facts: () => facts } });
  cleanups.push(() => void w.stopAll());
  const web = async () => (await w.abilities()).find((a) => a.id === "web")!;
  expect(await web()).toMatchObject({ state: "on" });
  const e = await failure(w.ops.chromeLaunch!({ profile: "default" }));
  expect(troubleOf(e)?.why).toBe("sandbox");
  const told = sent.filter((f) => f.t === "abilities").at(-1)?.abilities.find((a: any) => a.id === "web");
  expect(told).toMatchObject({ state: "unavailable", where: "ducter" });
  expect(await w.ducter.status()).toMatchObject({ ok: false, why: expect.stringContaining("Trying again won't help") });
});

test("a worker's own start error reaches the home with its cause", async () => {
  const d = dir();
  const heard: unknown[] = [];
  const ops = workerBrowserOps({ dataDir: d, send() {}, find: () => ({ path: "/x" }), heard: (t) => void heard.push(t), launch: async () => Promise.reject(new BrowserTroubleError(SANDBOX)) }).ops;
  expect(troubleOf(await failure(ops.chromeLaunch!({ profile: "default" })))).toEqual(SANDBOX);
  expect(heard).toEqual([SANDBOX]);
});

describe("the person hears it once, and the work goes on by itself", () => {
  function home() {
    const d = dir();
    const cards = new Map<string, any>();
    const web: Record<string, any> = { local: { id: "web", state: "on", where: "ducter" }, w1: { id: "web", state: "on", where: "ducter" } };
    const said: string[] = [];
    const told: string[] = [];
    const reopened: string[] = [];
    const bound: Record<string, any> = {};
    const task = (id: string, device = "local", more: object = {}) => cards.set(id, { taskId: id, title: `Task ${id}`, attention: "working", residency: "hot", place: { kind: "browser", device }, ...more });
    const make = (me = "m1") =>
      createBrowserMend({
        tasks: { get: (id) => cards.get(id), list: () => [...cards.values()] as TaskCard[], setState: (id, attention, residency, reason) => void Object.assign(cards.get(id), { attention, residency, reason }) },
        devices: async () => [
          { id: "home", home: true, name: "studio", state: "awake", abilities: [web.local] },
          { id: "w1", home: false, name: "mini", state: "awake", abilities: [web.w1] },
        ] as any,
        deviceKey: (x) => x,
        open: (id) => ({ bound: bound[id] }),
        say: (t) => said.push(t),
        tell: async (id) => (told.push(id), Object.assign(cards.get(id), { attention: "working", reason: undefined })),
        reopen: async (id) => void reopened.push(id),
        lang: () => "en",
        path: join(d, "browser", "told.json"),
        me,
      });
    const broken = { id: "web", state: "unavailable", reason: "browser_sandbox", detail: "sudo sh -c 'x'", where: "ducter" };
    return { d, cards, web, said, told, reopened, bound, task, make, broken };
  }

  test.each(["local", "w1"])("found with no task waiting (%s): said once, with the line, across restarts", async (id) => {
    const h = home();
    h.web[id] = h.broken;
    const m = h.make();
    await m.look();
    await m.look();
    await h.make().look();
    expect(h.said).toHaveLength(1);
    expect(h.said[0]).toContain("```sh\nsudo sh -c 'x'\n```");
    expect(h.said[0]).toContain(id === "local" ? "studio" : "mini");
    await h.make("another computer").look(); // a copy of the folder on another one has said nothing there
    expect(h.said).toHaveLength(2);
  });

  test("tasks that met it are held and told apart from the line; one message; all go on when it is back", async () => {
    const h = home();
    h.task("a");
    h.task("b");
    const m = h.make();
    h.web.local = h.broken;
    const heard = m.hold("a", "local", SANDBOX);
    expect(heard).toContain("Trying again won't help");
    expect(heard).toContain("set no timer");
    expect(heard).not.toContain("sudo"); // the person's to run, never the task's
    m.hold("b", "local", SANDBOX);
    await m.look();
    await m.look();
    expect(h.said).toHaveLength(1);
    expect(h.said[0]).toContain("Task a");
    expect(h.said[0]).toContain("mini can browse too");
    expect(h.cards.get("a")).toMatchObject({ attention: "blocked", reason: `${BROWSER_HOLD}studio` });
    expect(m.held("a")).toBe(`${BROWSER_HOLD}studio`);
    h.web.local = { id: "web", state: "on", where: "ducter" };
    await m.look();
    await m.look();
    expect(h.told.sort()).toEqual(["a", "b"]);
    expect(m.held("a")).toBeUndefined();
  });

  test("held before a restart, it still goes on after it; a start that met it starts again", async () => {
    const h = home();
    h.task("a", "local", { attention: "blocked", reason: `${BROWSER_HOLD}studio` });
    h.task("f", "local", { attention: "failed", cant: { why: "other", device: "local", detail: "browser tasks are unavailable: Ducter's browser can't start here: this system …" } });
    h.task("x", "w1", { attention: "blocked", reason: `${BROWSER_HOLD}mini` });
    h.web.w1 = h.broken;
    await h.make().look();
    expect(h.told).toEqual(["a"]);
    expect(h.reopened).toEqual(["f"]);
  });

  test("a computer the person named is never talked around", async () => {
    const h = home();
    h.task("a");
    h.bound.a = { named: "studio" };
    h.web.local = h.broken;
    const m = h.make();
    m.hold("a", "local", SANDBOX);
    await m.look();
    expect(h.said[0]).not.toContain("mini");
  });

  test("finished without the browser: not held, and not woken", async () => {
    const h = home();
    h.task("a");
    const m = h.make();
    h.web.local = h.broken;
    m.hold("a", "local", SANDBOX);
    h.cards.get("a").attention = "done";
    expect(m.held("a")).toBeUndefined();
    h.web.local = { id: "web", state: "on" };
    await m.look();
    expect(h.told).toEqual([]);
  });

  test("just added, its card is in front of them: not said, until a task waits for it", async () => {
    const h = home();
    const m = h.make();
    h.web.local = { id: "web", state: "on", setup: "installing" };
    await m.look();
    h.web.local = h.broken;
    await m.look();
    expect(h.said).toHaveLength(0);
    h.task("a");
    m.hold("a", "local", SANDBOX);
    await m.look();
    expect(h.said).toHaveLength(1);
  });
});

test("a whole home already broken when it starts: said once, off on its card, a held task goes on by itself when mended", async () => {
  const d = dir();
  const path = chromeAt(join(d, "browser", "1.2.3.4", "chrome-linux64", "chrome"), NO_SANDBOX, "kill -ABRT $$");
  writeFileSync(join(d, "browser", "installed.json"), JSON.stringify({ version: "1.2.3.4", path, at: "2026-11-20T00:00:00Z" })); // and no proof of anything
  let mended = false;
  const core = startCore({
    dataDir: d,
    port: 0,
    push: false,
    platform: "linux",
    deviceProbes: { cua: async () => ({ missing: "no" }), native: async () => undefined, harnesses: async () => [], kind: async () => "server" },
    browser: {
      env: {},
      ask: () => undefined,
      proof: { on: () => "here", facts: () => String(mended), everyMs: 20, prove: async (c) => (mended ? true : (troubleOf(await failure(launchChrome({ chrome: c.path, profileDir: join(d, "browser", "check-profile"), restricted: true }))) ?? true)) },
    },
  });
  cleanups.unshift(() => void core.stop());
  const sent: string[] = [];
  core.setPartner({ onTrigger: () => {} });
  core.setRunner({ send: async (id: string, text: string) => (sent.push(text), core.tasks.setState(id, "working", "hot"), { delivered: "prompted" }) } as any);
  const said = () => core.log.read({ stream: "channel", kinds: ["ai_msg"], limit: 100 }).map((e) => (e.body as { text: string }).text).filter((t) => t.includes("apparmor_parser"));
  const until = async (f: () => boolean | Promise<boolean>, what: string) => {
    for (let i = 0; i < 400; i++) {
      if (await f()) return;
      await Bun.sleep(10);
    }
    throw new Error(`never: ${what}`);
  };
  await until(() => said().length === 1, "said once");
  expect(said()[0]).toContain(sandboxCommand(d, path));
  expect(core.ducterBrowser!.setup()).toMatchObject({ state: "trouble", trouble: { why: "sandbox" } });
  expect(await core.ducterBrowser!.port.status()).toMatchObject({ ok: false, why: expect.stringContaining("Trying again won't help") });
  openTask(core.log, "t1", "Read the page");
  core.tasks.setState("t1", "blocked", "parked", `${BROWSER_HOLD}studio`);
  mended = true; // the person ran the line; nobody tapped anything
  await until(() => sent.length > 0, "the task goes on");
  expect(core.ducterBrowser!.setup()).toEqual({ state: "ready", version: "1.2.3.4" });
  await Bun.sleep(100);
  expect(sent).toHaveLength(1);
  expect(said()).toHaveLength(1);
});
