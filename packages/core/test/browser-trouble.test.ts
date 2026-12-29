// A Chrome that can't start says why (D1230). A server, 2026-12: it died by a signal in a quarter of a second,
// was waited for for 20 s, and every browser task for five weeks heard a made-up timeout. The Chrome here is
// a script that ends as the real one did (the lines are from Chrome 158 on Ubuntu 24.04).
import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import type { TaskCard } from "@ducter/protocol";
import { createCanStart, type CanStartOptions } from "../src/browser/can-start.ts";
import { checkChrome, launchChrome, readInstalled, sandboxCommand } from "../src/browser/chrome.ts";
import { checkLine } from "../src/browser/check.ts";
import { BROWSER_HOLD, createBrowserMend } from "../src/browser/mend.ts";
import { workerBrowserOps } from "../src/browser/remote.ts";
import { BrowserTroubleError, tellingLine, troubleFrom, troubleLine, troubleOf, type BrowserTrouble } from "../src/browser/trouble.ts";
import { createWorkerBrowse } from "../src/worker-browse.ts";
import { heardError, saidError } from "@ducter/protocol/src/internal.ts";
import { startCore } from "../src/core.ts";
import { fakeChrome } from "./fake-chrome.ts";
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

const MB = 1024 ** 2;
const IN_USE = "[1:1:1229/1:ERROR:chrome/browser/process_singleton_posix.cc:367] The profile appears to be in use by another Chromium process (4242) on another computer (old).";

describe("a start that fails says why", () => {
  const at = (d: string) => ({ profileDir: join(d, "browser-profiles", "default"), restricted: true });

  test("ended by a signal: told at once, never waited for as a slow start", async () => {
    const d = dir();
    const chrome = chromeAt(join(d, "browser", "158.0.1.2", "chrome-linux64", "chrome"), NO_SANDBOX, "kill -ABRT $$");
    const t0 = Date.now();
    const e = await failure(launchChrome({ chrome, ...at(d) }));
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(troubleOf(e)).toEqual({ why: "sandbox", command: sandboxCommand(d, chrome)! });
    expect(e?.message).not.toContain("sudo"); // an agent reads it; the line is the person's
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
    expect(of({ code: 21, held: true, free: 50 * MB, log: IN_USE })).toBe("profile"); // a nearly full disk isn't why
    expect(of({ code: 21, held: false, log: IN_USE })).toBe("unknown"); // nobody here has it open: Chrome's own words
    expect(of({ code: 21, held: false, log: "[1:2:1229/1.2:ERROR:x.cc:340] Failed to create /x/SingletonLock: Permission denied (13)\n[1:2:1229/1.2:ERROR:x.cc:1] Failed to create a ProcessSingleton for your profile directory." })).toBe("unknown");
    // inotify's table and /dev/shm say "No space left" too.
    const inotify = "[1:2:1229/1.2:ERROR:x.cc:1] inotify_add_watch() failed: No space left on device (28)\n[1:2:1229/1.2:FATAL:x.cc:9] Check failed: platform.";
    expect(of({ signal: "SIGTRAP", free: 50_000 * MB, log: inotify })).toBe("unknown");
    expect(of({ signal: "SIGTRAP", log: inotify })).toBe("unknown");
    expect(of({ signal: "SIGTRAP", free: 20 * MB, log: "[1:2:1229/1.2:FATAL:x.cc:9] write: No space left on device" })).toBe("disk");
    expect(of({ signal: "SIGBUS", free: 4096 })).toBe("disk");
    expect(of({ signal: "SIGKILL", oom: true })).toBe("memory");
    expect(of({ signal: "SIGKILL" })).toBe("unknown"); // someone killed it: not called memory
    expect(tellingLine(NO_SANDBOX)).toStartWith("No usable sandbox!");
  });

  test("the cause crosses a worker's socket; a worker from before says only words", () => {
    const e = heardError(JSON.parse(JSON.stringify(saidError(new BrowserTroubleError({ why: "sandbox", command: "sudo x", detail: "y" })))));
    expect(troubleOf(e)).toEqual({ why: "sandbox", command: "sudo x", detail: "y" }); // the home shows the person the line
    expect(e.message).not.toContain("sudo");
    expect(troubleOf(heardError(saidError(new Error("Chrome didn't open its DevTools port in time"))))).toBeUndefined();
  });

  test("an earlier start's words are never read as this one's", async () => {
    const d = dir();
    const chrome = chromeAt(join(d, "chrome"), "", "exit 7");
    mkdirSync(join(d, "browser-profiles"), { recursive: true });
    // A log nothing can be written to at the start of the next one would keep these.
    writeFileSync(join(d, "browser-profiles", "default.log"), `${NO_SANDBOX}\n`.repeat(3));
    expect(troubleOf(await failure(launchChrome({ chrome, ...at(d) })))).toEqual({ why: "unknown", detail: "it exited with 7" });
  });

  test("a profile a living program has open is said so; a lock another computer left gets the line beside Chrome's words", async () => {
    const d = dir();
    const chrome = chromeAt(join(d, "chrome"), IN_USE, "exit 21");
    const p = join(d, "browser-profiles", "default");
    mkdirSync(p, { recursive: true });
    symlinkSync(`${hostname()}-${process.pid}`, join(p, "SingletonLock"));
    expect(troubleOf(await failure(launchChrome({ chrome, ...at(d) })))?.why).toBe("profile");
    rmSync(join(p, "SingletonLock"));
    symlinkSync("old-4242", join(p, "SingletonLock"));
    const e = await failure(launchChrome({ chrome, ...at(d) }));
    expect(troubleOf(e)).toMatchObject({ why: "unknown", detail: expect.stringContaining("on another computer (old)"), command: `rm '${join(p, "SingletonLock")}'` });
    expect(e?.message).not.toContain("rm '");
  });

  test.each(["it's", "a b", "a$HOME", "a%d", "a`id`", "数据"])("the line for a folder named %s writes that very path", (name) => {
    const d = join(dir(), name);
    mkdirSync(join(d, "browser"), { recursive: true });
    const bin = dir();
    const out = join(bin, "profile");
    chromeAt(join(bin, "sudo"), "", 'exec "$@"');
    chromeAt(join(bin, "apparmor_parser"), "", "exit 0");
    const r = Bun.spawnSync(["/bin/sh", "-c", sandboxCommand(d)!.replaceAll("/etc/apparmor.d/ducter-chrome", out)], { env: { PATH: `${bin}:/usr/bin:/bin`, HOME: "/HOMEDIR" }, stdin: "ignore" });
    expect(r.exitCode).toBe(0);
    expect(readFileSync(out, "utf8")).toBe(`abi <abi/4.0>,\ninclude <tunables/global>\nprofile ducter-chrome "${d}/browser/*/chrome-linux*/chrome" flags=(unconfined) {\n  userns,\n}\n`);
  });

  test("a folder AppArmor would read as a pattern gets words, never a line that isn't right", async () => {
    for (const name of ["a[1]", "a{b,c}", 'a"b', "a*", "a@b", "a\\b"]) {
      const d = join(dir(), name);
      mkdirSync(join(d, "browser"), { recursive: true });
      expect(sandboxCommand(d)).toBeUndefined();
    }
    const d = join(dir(), "a[1]");
    const chrome = chromeAt(join(d, "browser", "1", "chrome-linux64", "chrome"), NO_SANDBOX, "kill -ABRT $$");
    const t = troubleOf(await failure(launchChrome({ chrome, ...at(d) })))!;
    expect(t.command).toBeUndefined();
    expect(t.detail).toContain("can't be written safely");
  });

  const alive = (pid: number) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  test("the check's Chrome ends with Ducter, and one a killed Ducter left is ended by the next check", async () => {
    const d = dir();
    // Stays, says nothing, and keeps the flags it was given in its command line, as Chrome does.
    const chrome = chromeAt(join(d, "chrome"), "", `echo $$ >> "${d}/pids"; while :; do sleep 0.1; done`);
    const pids = () => (existsSync(join(d, "pids")) ? readFileSync(join(d, "pids"), "utf8").trim().split("\n").map(Number) : []);
    const until = async (n: number) => {
      for (let i = 0; i < 300 && pids().length < n; i++) await Bun.sleep(10);
      return pids()[n - 1]!;
    };
    const s = createCanStart({ dataDir: d, find: () => ({ path: chrome, version: "1" }) });
    s.start();
    const first = await until(1);
    expect(alive(first)).toBe(true);
    s.stop();
    for (let i = 0; i < 100 && alive(first); i++) await Bun.sleep(10);
    expect(alive(first)).toBe(false);
    // Another Ducter's, killed under it.
    const profile = join(d, "browser", "check-profile");
    const left = Bun.spawn([chrome, `--user-data-dir=${profile}`], { stdout: "ignore", stderr: "ignore" });
    cleanups.push(() => left.kill("SIGKILL"));
    await until(2);
    writeFileSync(`${profile}.pid`, `${left.pid} 999999`);
    const ending = new AbortController();
    const check = checkChrome(chrome, d, process.platform, ending.signal);
    await until(3);
    expect(alive(left.pid) && left.exitCode === null && left.signalCode === null).toBe(false);
    ending.abort();
    expect(await check).toBeUndefined();
    expect(existsSync(`${profile}.pid`)).toBe(false);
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

  test("a start a task needed failed: it is the computer's only when a bare one fails too, however often", async () => {
    const { c, make } = computer(dir());
    const s = make();
    await s.look();
    for (let i = 0; i < 48; i++) {
      await s.heard(false); // that profile's, or its flags'
      expect(s.trouble()).toBeUndefined();
      c.now += 30 * 60_000;
      await s.look();
    }
    expect(c.changes).toBe(1);
    c.starts = false;
    await s.heard(false);
    expect(s.trouble()).toEqual(SANDBOX);
    await s.heard(true);
    expect(s.trouble()).toBeUndefined();
  });

  test("where nothing is judged ahead (a Mac), a trouble that was met is still looked at until it is over", async () => {
    const { c, make } = computer(dir());
    const s = make({ ahead: () => false });
    await s.look();
    expect(c.tried).toBe(0);
    c.starts = false;
    await s.heard(false);
    expect(s.trouble()).toEqual(SANDBOX);
    c.starts = true;
    c.now += 11 * 60_000;
    await s.look();
    expect(s.trouble()).toBeUndefined();
  });

  test("one that never answers, or never starts, is tried less and less for nobody", async () => {
    for (const r of [undefined, SANDBOX]) {
      const { c, make } = computer(dir());
      const s = make({ prove: async () => (c.tried++, r) });
      for (let i = 0; i < 24 * 240; i++) await s.look(), (c.now += 15_000);
      expect(c.tried).toBeLessThan(r ? 15 : 10); // a line just run is worth a minute of tries, a silent Chrome one
    }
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
  ok = false;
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
  const ON = { id: "web", state: "on", where: "ducter" };
  function home() {
    const d = dir();
    const cards = new Map<string, any>();
    const web: Record<string, any> = { local: ON, w1: ON };
    const h = {
      d,
      cards,
      web,
      now: 1_000_000_000,
      gone: false,
      /** Profiles whose browser doesn't start, and every try of one. */
      down: new Map<string, BrowserTrouble>(),
      tried: [] as string[],
      said: [] as string[],
      to: [] as string[],
      told: [] as string[],
      reopened: [] as string[],
      bound: {} as Record<string, any>,
      stopped: new Set<string>(),
      broken: { id: "web", state: "unavailable", reason: "browser_sandbox", detail: "sudo sh -c 'x'", where: "ducter" },
      task: (id: string, device = "local", more: object = {}) => cards.set(id, { taskId: id, title: `Task ${id}`, attention: "working", residency: "hot", place: { kind: "browser", device }, ...more }),
      make(me = "m1", more: object = {}) {
        const m: ReturnType<typeof createBrowserMend> = createBrowserMend({
          tasks: { get: (id) => cards.get(id), list: () => [...cards.values()] as TaskCard[], setState: (id, attention, residency, reason) => void Object.assign(cards.get(id), { attention, residency, reason }) },
          devices: async () => [{ id: "home", home: true, name: "studio", state: "awake", abilities: [web.local] }, ...(h.gone ? [] : [{ id: "w1", home: false, name: "mini", state: "awake", abilities: [web.w1] }])] as any,
          deviceKey: (x) => x,
          open: (id) => ({ bound: h.bound[id] }),
          ownerOf: (id) => (id.startsWith("x") ? "p2" : undefined),
          say: (t, owner) => void (h.said.push(t), h.to.push(owner ?? "first")),
          tell: async (id) => (h.told.push(id), Object.assign(cards.get(id), { attention: "working", reason: undefined })),
          reopen: async (id) => void (h.reopened.push(id), Object.assign(cards.get(id), { attention: "working", cant: undefined })),
          stopped: (id) => h.stopped.has(id),
          start: async (p) => {
            h.tried.push(p);
            const t = h.down.get(p);
            m.started(p, t && new BrowserTroubleError(t));
            if (t) throw new BrowserTroubleError(t);
          },
          profileOf: (c) => ((x) => (x === "local" ? "default" : `@${x}:default`))((c.place as { device: string }).device),
          lang: () => "en",
          path: join(d, "browser", "told.json"),
          me,
          now: () => h.now,
          ...more,
        });
        cleanups.push(() => m.stop());
        return m;
      },
      /** A task's own start that failed, as the host and the tools say it. */
      meet(m: ReturnType<typeof createBrowserMend>, id: string, t = SANDBOX, profile = "default") {
        h.down.set(profile, t);
        m.started(profile, new BrowserTroubleError(t));
        return m.hold(id, profile, t);
      },
    };
    return h;
  }
  const settle = async (m: ReturnType<typeof createBrowserMend>) => {
    for (let i = 0; i < 5; i++) await m.look(), await Bun.sleep(2);
  };

  test.each(["local", "w1"])("found with no task waiting (%s): its card is enough, nothing is said", async (id) => {
    const h = home();
    h.web[id] = h.broken;
    const m = h.make();
    await settle(m);
    expect(h.said).toEqual([]);
    expect(h.tried).toEqual([]);
  });

  test("tasks that met it are held and told apart from the line; one message; all go on when it is back", async () => {
    const h = home();
    h.task("a");
    h.task("b");
    const m = h.make();
    h.web.local = h.broken;
    const heard = h.meet(m, "a");
    expect(heard).toContain("Trying again won't help");
    expect(heard).toContain("set no timer");
    expect(heard).not.toContain("sudo"); // the person's to run, never the task's
    m.hold("b", "default", SANDBOX);
    await settle(m);
    expect(h.said).toHaveLength(1);
    expect(h.said[0]).toContain("```sh\nsudo sh -c 'x'\n```");
    expect(h.said[0]).toContain("No restart");
    expect(h.said[0]).toContain("Task a");
    expect(h.said[0]).toContain("mini can browse too");
    expect(h.cards.get("a")).toMatchObject({ attention: "blocked", reason: `${BROWSER_HOLD}studio` });
    expect(m.held("a")).toBe(`${BROWSER_HOLD}studio`);
    expect(h.tried).toEqual([]);
    h.down.clear();
    h.web.local = ON;
    await settle(m);
    expect(h.told.sort()).toEqual(["a", "b"]);
    expect(h.tried).toEqual(["default"]); // one real start of what they need, then both
    expect(m.held("a")).toBeUndefined();
  });

  test("the computer is fine and its own browser isn't: it stays held, tried less and less, until that very one starts", async () => {
    const h = home();
    h.task("a");
    const m = h.make();
    h.meet(m, "a", { why: "unknown", detail: "bad flag" });
    await settle(m);
    expect(m.onCard("local")).toEqual({ reason: "browser_start", detail: "bad flag", only: true });
    expect(h.said).toHaveLength(1);
    m.started("other"); // another profile's works: not what it waits for
    await settle(m);
    for (let i = 0; i < 24 * 12; i++) (h.now += 5 * 60_000), await m.look(), await Bun.sleep(0);
    await settle(m);
    expect(h.told).toEqual([]);
    expect(h.tried.length).toBeGreaterThan(3);
    expect(h.tried.length).toBeLessThan(10);
    expect(h.said).toHaveLength(1);
    h.down.clear();
    h.now += 7 * 3600_000;
    await settle(m);
    expect(h.told).toEqual(["a"]);
    expect(m.onCard("local")).toBeUndefined();
  });

  test("woken, and it met the same again at once: held until the next real start, and that comes later each time", async () => {
    const h = home();
    h.task("a");
    const m = h.make();
    h.meet(m, "a");
    for (let i = 0; i < 24 * 12; i++) {
      h.down.clear(); // it starts, and the task's own use of it fails
      h.now += 5 * 60_000;
      const n = h.told.length;
      await m.look(), await Bun.sleep(0), await m.look();
      if (h.told.length > n) h.meet(m, "a");
    }
    expect(h.told.length).toBeGreaterThan(2);
    expect(h.told.length).toBeLessThan(10);
    expect(h.said).toHaveLength(1);
  });

  test("told it is back, its card not moved yet: not told a second time", async () => {
    const h = home();
    h.task("a");
    let n = 0;
    const m = h.make("m1", { tell: async () => void n++ });
    h.meet(m, "a");
    h.down.clear();
    m.started("default");
    await settle(m);
    expect(n).toBe(1);
    // Its words only wait in line (the person has it in their terminal): a day of looks and starts adds no copy.
    for (let i = 0; i < 24; i++) {
      h.now += 3600_000;
      if (i % 6 === 5) m.started("default");
      await settle(m);
    }
    expect(n).toBe(1);
  });

  test("words for it wait already, also after a restart: none are put behind them, and it is told once they are gone", async () => {
    const h = home();
    h.task("a");
    let waits = true;
    let m = h.make("m1", { queued: () => waits });
    h.meet(m, "a");
    h.down.clear();
    m.started("default");
    await settle(m);
    m.stop();
    m = h.make("m1", { queued: () => waits });
    h.now += 3600_000;
    await settle(m);
    expect(h.told).toEqual([]);
    waits = false;
    h.now += 3600_000;
    await settle(m);
    expect(h.told).toEqual(["a"]);
  });

  test("a browser that runs all along is one start, not one at every try", async () => {
    const h = home();
    h.task("a");
    let running = false;
    let tries = 0;
    const m: ReturnType<typeof createBrowserMend> = h.make("m1", {
      start: async () => {
        tries++;
        if (!running) (running = true), m.started("default");
      },
    });
    h.meet(m, "a");
    h.now += 3600_000;
    await settle(m);
    expect(h.told).toEqual(["a"]);
    // Another task meets an old trouble as that browser already runs: told, once.
    h.task("b");
    m.hold("b", "default", SANDBOX);
    for (let i = 0; i < 12; i++) (h.now += 3600_000), await settle(m);
    expect(h.told).toEqual(["a", "b"]);
    expect(tries).toBeLessThan(5);
  });

  test.each(["fails", "names no home"])("a reading of the computers that %s sets the next one itself", async (how) => {
    const h = home();
    h.task("a");
    let bad = false;
    const m = h.make("m1", {
      devices: async () => {
        if (bad) {
          bad = false;
          if (how === "fails") throw new Error("not now");
          return [];
        }
        return [{ id: "home", home: true, name: "studio", state: "awake", abilities: [h.web.local] }];
      },
    });
    h.meet(m, "a");
    await settle(m);
    h.down.clear();
    h.now += 3600_000;
    bad = true;
    await m.look();
    expect(h.told).toEqual([]);
    for (let i = 0; i < 60 && !h.told.length; i++) await Bun.sleep(50); // nobody asks for a look
    expect(h.told).toEqual(["a"]);
  });

  test("the person's Try again tries what the task waits for, now", async () => {
    const h = home();
    h.task("a");
    const m = h.make();
    h.meet(m, "a");
    h.down.clear();
    await settle(m);
    expect(h.told).toEqual([]);
    m.retry("local");
    await settle(m);
    expect(h.told).toEqual(["a"]);
  });

  test("held before a restart, it still goes on after it; a start that met it starts again, an errand's too", async () => {
    const h = home();
    const cant = (detail: string) => ({ attention: "failed", cant: { why: "other", device: "local", detail } });
    h.task("a", "local", { attention: "blocked", reason: `${BROWSER_HOLD}studio` });
    h.task("f", "local", cant(`browser tasks are unavailable: ${troubleLine(SANDBOX)}`));
    h.task("e", "local", cant(`this errand needs Ducter's own browser here, to stop at the checkout for you: ${troubleLine(SANDBOX)}`));
    h.task("o", "local", cant("browser tasks are turned off on this device"));
    h.task("x", "w1", { attention: "blocked", reason: `${BROWSER_HOLD}mini` });
    h.web.w1 = h.broken;
    h.down.set("@w1:default", SANDBOX);
    const m = h.make();
    await settle(m);
    expect(h.told).toEqual(["a"]);
    expect(h.reopened.sort()).toEqual(["e", "f"]);
  });

  test("a computer that was removed lets its tasks go, with what is true", async () => {
    const h = home();
    h.task("a", "w1");
    const m = h.make();
    h.web.w1 = h.broken;
    h.meet(m, "a", SANDBOX, "@w1:default");
    await settle(m);
    h.gone = true;
    await settle(m);
    expect(h.cards.get("a")).toMatchObject({ attention: "blocked", reason: "device:unreachable:mini" });
    expect(m.held("a")).toBeUndefined();
  });

  test("a Ducter there that doesn't look again by itself: the message says to tap Try again", async () => {
    const h = home();
    h.task("a", "w1");
    const m = h.make();
    h.web.w1 = { ...h.broken, tap: true };
    h.meet(m, "a", SANDBOX, "@w1:default");
    await settle(m);
    expect(h.said[0]).toContain("then tap Try again");
    expect(h.said[0]).not.toContain("No restart");
  });

  test("a computer the person named is never talked around", async () => {
    const h = home();
    h.task("a");
    h.bound.a = { named: "studio" };
    h.web.local = h.broken;
    const m = h.make();
    h.meet(m, "a");
    await settle(m);
    expect(h.said[0]).not.toContain("mini");
  });

  test("each conversation with a task waiting hears it once, whatever Chrome's last words are each time, and across restarts", async () => {
    const h = home();
    const m = h.make();
    h.task("xa");
    h.web.local = { ...h.broken, reason: "browser_start", detail: "shm.1 failed" };
    h.meet(m, "xa", { why: "unknown", detail: "shm.1 failed" });
    await settle(m);
    expect(h.to).toEqual(["p2"]); // its person looks there, not in the first partner's
    h.web.local = { ...h.web.local, detail: "shm.2 failed" };
    h.task("a");
    h.task("xb");
    h.meet(m, "a", { why: "unknown", detail: "shm.3 failed" });
    m.hold("xb", "default", { why: "unknown" });
    await settle(m);
    expect(h.to).toEqual(["p2", "first"]);
    expect(h.said[1]).toContain('"Task a" is waiting'); // and names only its own
    await settle(h.make());
    expect(h.to).toHaveLength(2);
    await settle(h.make("another computer")); // a copy of the folder on another one has said nothing there
    expect(h.to).toHaveLength(4);
  });

  test.each(["done", "dropped"])("over without the browser (%s): not held, and not woken", async (over) => {
    const h = home();
    h.task("a");
    const m = h.make();
    h.web.local = h.broken;
    h.meet(m, "a");
    h.cards.get("a").attention = over;
    expect(m.held("a")).toBeUndefined();
    h.down.clear();
    h.web.local = ON;
    m.started("default");
    await settle(m);
    expect(h.told).toEqual([]);
  });

  test("it asked the person something meanwhile: told once that is answered, never over the question", async () => {
    const h = home();
    h.task("a");
    const m = h.make();
    h.meet(m, "a");
    h.cards.get("a").attention = "needs_you";
    h.down.clear();
    m.started("default");
    await settle(m);
    expect(h.told).toEqual([]);
    Object.assign(h.cards.get("a"), { attention: "blocked", reason: m.held("a") });
    h.cards.get("a").attention = "working";
    Object.assign(h.cards.get("a"), { attention: "blocked", reason: m.held("a") }); // its turn on the answer ended
    await settle(m);
    expect(h.told).toEqual(["a"]);
  });

  test("stopped by the person, or its browser answered it: nothing wakes it; one they stopped goes on with it once they do (D1229)", async () => {
    const h = home();
    h.task("a");
    h.task("b");
    const m = h.make();
    h.meet(m, "a");
    m.hold("b", "default", SANDBOX);
    h.task("f", "local", { attention: "failed", cant: { why: "other", device: "local", detail: "browser tasks are unavailable: Ducter's browser can't start here: this system …" } });
    h.stopped.add("a").add("f");
    await settle(m);
    h.cards.get("b").attention = "working";
    m.release("b");
    expect(m.held("b")).toBeUndefined();
    h.down.clear();
    m.started("default");
    await settle(m);
    expect([h.told, h.reopened]).toEqual([[], []]);
    h.stopped.clear();
    await settle(m);
    expect([h.told, h.reopened]).toEqual([["a"], ["f"]]);
  });
});

test("the partner's own check names no line to run", () => {
  for (const reason of ["deps", "sandbox", "image"] as const) {
    const said = checkLine({ ok: false, reason, message: "sudo sh -c 'x'", url: "https://example.com/", ms: 0 });
    expect(said).not.toContain("sudo");
    expect(said).toContain("Your devices");
  }
});

describe("a whole home on a computer that isn't a server", () => {
  const mac = (o: { bare: () => boolean; task: () => boolean }) => {
    const d = dir();
    const chrome = fakeChrome();
    const t: BrowserTrouble = { why: "unknown", detail: "boom" };
    let launches = 0;
    const core = startCore({
      dataDir: d,
      port: 0,
      push: false,
      platform: "darwin",
      deviceProbes: { cua: async () => ({ version: "9.9.9", bin: "/x" }) as any, native: async () => undefined, harnesses: async () => [], kind: async () => "laptop" },
      browser: { env: {}, ask: () => undefined, find: () => ({ path: "/bin/sh", version: "1.2.3.4", source: "ducter" as const }), connect: chrome.connect, launch: async () => (launches++, o.task() ? chrome.launch() : Promise.reject(new BrowserTroubleError(t))), proof: { everyMs: 20, on: () => "here", facts: () => String(o.bare()), prove: async () => (o.bare() ? true : t) } },
    });
    cleanups.unshift(() => void core.stop());
    return { d, core, launches: () => launches };
  };

  test("one crash is never for good: it is tried again and comes back", async () => {
    let ok = false;
    const { core } = mac({ bare: () => ok, task: () => ok });
    await failure(core.ducterBrowser!.host.ensure("default"));
    expect(core.ducterBrowser!.setup()).toMatchObject({ state: "trouble" });
    ok = true;
    for (let i = 0; i < 200 && core.ducterBrowser!.setup().state !== "ready"; i++) await Bun.sleep(10);
    expect(await core.ducterBrowser!.port.status()).toMatchObject({ ok: true });
  });

  test.each([false, true])("a task whose browser can't start is never told it is back when it isn't (a bare one starts: %p)", async (bare) => {
    const { d, core, launches } = mac({ bare: () => bare, task: () => false });
    const sent: string[] = [];
    core.setPartner({ onTrigger: () => {} });
    core.setRunner({ send: async (id: string, text: string) => (sent.push(text), core.tasks.setState(id, "working", "hot"), { delivered: "prompted" }) } as any);
    core.log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Buy the tea", project: "", place: { kind: "browser", device: "local", profile: "default" }, harness: "codex", brief: "Buy it." } } as any);
    core.tasks.setState("t1", "working", "hot");
    core.ducterBrowser!.port.attach("t1", { profile: core.persona.id, evidenceDir: join(d, "e"), downloads: join(d, "dl") });
    const e = await failure(core.mcp.call({ role: "task", taskId: "t1" } as any, "browser_open", { url: "https://example.com" }));
    expect(e?.message).toContain("Ducter holds this task");
    await Bun.sleep(1200);
    expect(sent).toEqual([]);
    expect(launches()).toBe(1);
    expect(core.tasks.get("t1")?.reason).toStartWith(BROWSER_HOLD);
    const said = core.log.read({ stream: "channel", kinds: ["ai_msg"], limit: 100 });
    expect(said.filter((x) => (x.body as { text: string }).text.includes("Buy the tea"))).toHaveLength(1);
  });
});

test("a whole home already broken when it starts: off on its card, said once a task waits, a held task goes on by itself when mended", async () => {
  const d = dir();
  const path = chromeAt(join(d, "browser", "1.2.3.4", "chrome-linux64", "chrome"), NO_SANDBOX, "kill -ABRT $$");
  writeFileSync(join(d, "browser", "installed.json"), JSON.stringify({ version: "1.2.3.4", path, at: "2026-11-20T00:00:00Z" })); // and no proof of anything
  let mended = false;
  const chrome = fakeChrome();
  const core = startCore({
    dataDir: d,
    port: 0,
    push: false,
    platform: "linux",
    deviceProbes: { cua: async () => ({ missing: "no" }), native: async () => undefined, harnesses: async () => [], kind: async () => "server" },
    browser: {
      env: {},
      ask: () => undefined,
      launch: async (x) => (mended ? chrome.launch() : launchChrome({ ...x, restricted: true })),
      connect: chrome.connect,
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
  await until(() => core.ducterBrowser!.setup().state === "trouble", "found by itself");
  expect(core.ducterBrowser!.setup()).toMatchObject({ state: "trouble", trouble: { why: "sandbox" } });
  expect(await core.ducterBrowser!.port.status()).toMatchObject({ ok: false, why: expect.stringContaining("Trying again won't help") });
  openTask(core.log, "t1", "Read the page");
  core.tasks.setState("t1", "blocked", "parked", `${BROWSER_HOLD}studio`);
  core.ducterBrowser!.port.attach("t2", { profile: core.persona.id, evidenceDir: join(d, "e"), downloads: join(d, "dl") });
  openTask(core.log, "t2", "Read another");
  core.tasks.setState("t2", "working", "hot");
  await failure(core.mcp.call({ role: "task", taskId: "t2" } as any, "browser_open", { url: "https://example.com" }));
  await until(() => said().length === 1, "said once");
  expect(said()[0]).toContain(sandboxCommand(d, path)!);
  // D1229: beside them one the person stopped: its browser coming back is not their word to go on.
  openTask(core.log, "t3", "Read a third");
  core.tasks.setState("t3", "blocked", "parked", `${BROWSER_HOLD}studio`);
  const stands = (on: boolean) => core.log.append({ stream: "task:t3", origin: "system", kind: "task_event", body: { taskId: "t3", role: "system", from: "runner", raw: { stands: on } } } as never);
  stands(true);
  mended = true; // the person ran the line; nobody tapped anything
  await until(() => sent.length > 1, "both tasks go on");
  expect(core.ducterBrowser!.setup()).toEqual({ state: "ready", version: "1.2.3.4" });
  await Bun.sleep(100);
  expect(sent).toHaveLength(2);
  expect(said()).toHaveLength(1);
  expect(core.tasks.get("t3")!.attention).toBe("blocked");
  stands(false); // they go on: heard at once, with no computer changing
  await until(() => sent.length === 3, "the stopped one goes on once they do");
});

test("a home with two partners: the one whose task waits says it, in its own conversation", async () => {
  const d = dir();
  const path = chromeAt(join(d, "browser", "1.2.3.4", "chrome-linux64", "chrome"), NO_SANDBOX, "kill -ABRT $$");
  writeFileSync(join(d, "browser", "installed.json"), JSON.stringify({ version: "1.2.3.4", path, at: "2026-11-20T00:00:00Z" }));
  let judge = () => {};
  const judged = new Promise<void>((r) => (judge = r));
  const core = startCore({
    dataDir: d,
    port: 0,
    push: false,
    partners: true,
    platform: "linux",
    deviceProbes: { cua: async () => ({ missing: "no" }), native: async () => undefined, harnesses: async () => [], kind: async () => "server" },
    browser: { env: {}, ask: () => undefined, proof: { on: () => "here", facts: () => "", everyMs: 20, prove: async () => (await judged, SANDBOX) } },
  });
  cleanups.unshift(() => void core.stop());
  core.setPartner({ onTrigger: () => {} });
  core.setPartnerFactory(() => ({ onTrigger: () => {} }));
  core.partners.add({ name: "Second" });
  core.partnerView("p2").log.append({ stream: "channel", origin: "partner", kind: "task_open", body: { taskId: "t_two", title: "Read the page", project: "", place: { kind: "browser", device: "local", profile: "default" }, harness: "claude-code", brief: "Do it." } } as any);
  core.tasks.setState("t_two", "blocked", "parked", `${BROWSER_HOLD}studio`);
  judge();
  const said = (stream: string) => core.log.read({ stream, kinds: ["ai_msg"], limit: 100 }).filter((e) => (e.body as { text: string }).text.includes("Read the page"));
  for (let i = 0; i < 400 && !said("channel:p2").length; i++) await Bun.sleep(10);
  expect(said("channel:p2")).toHaveLength(1);
  expect(said("channel:p2")[0]!.persona).toBe("p2");
  expect(core.log.read({ stream: "channel", kinds: ["ai_msg"], limit: 100 }).filter((e) => (e.body as { text: string }).text.includes("sandbox"))).toHaveLength(0);
});
