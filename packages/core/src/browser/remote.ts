// Ducter's own browser on a worker (D157, after D151). The Chrome runs on the worker, with the
// worker's profile and sign-ins (they never copy between computers); the main drives it over the
// worker's own socket: CDP commands go down as `cdpSend` requests, CDP events come up as `cdp`
// frames. Everything above the connection (the task's browser tools, the live view a sign-in
// card opens, the blind rule, Signed-in sites) is the same code as on the home: a worker's
// profiles are named "@<device id>:<profile>" and a routed host sends each to its computer.
//
// The live view's frames ride the same path: Page.screencastFrame is a CDP event from the
// worker's Chrome, so it reaches the user's window through the worker socket and the main.
import { containerYes } from "./container-yes.ts";
import { movedDownloads } from "./downloads.ts";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import type { WorkerLink, WorkerSessionFrame } from "@ducter/protocol/src/internal.ts";
import { profileRoot } from "@ducter/protocol/src/browser-profile.ts";
import type { CdpConn, CdpEvent } from "./cdp.ts";
import { connectCdp } from "./cdp.ts";
import { findChrome, launchChrome, type Launched } from "./chrome.ts";
import { createBrowserHost, type BrowserHost, type HostOptions } from "./host.ts";
import { troubleOf, type BrowserTrouble } from "./trouble.ts";
import { attachProxyAuth, type ProxyAuth } from "./proxy-auth.ts";
import { exitProxyKey, type ExitProxy, type ExitSettings, type ExitView } from "@ducter/protocol/src/browser-exit.ts";
import { readExitSettings } from "@ducter/protocol/src/browser-exit-file.ts";

/** A worker's profile as the main names it. Profile names are [A-Za-z0-9_-], so "@" and ":" never collide. */
export const workerProfile = (deviceId: string, profile: string) => `@${deviceId}:${profile}`;

/** The device and the worker's own profile name, for a worker profile; undefined for the home's. */
export function splitProfile(p: string): { device: string; profile: string } | undefined {
  const m = /^@([^:]+):(.+)$/.exec(p);
  return m ? { device: m[1]!, profile: m[2]! } : undefined;
}

// ---------- the worker's side ----------

/**
 * D505: the person's sign-ins never leave the computer they are on. The home drives a worker's
 * browser over the socket and gets back what pages show, never what keeps anyone signed in: a
 * cookie read comes up with its name, site and path and an empty value (Signed-in sites counts
 * them, signing out deletes them by name), and the reads that would carry a session out (request
 * traffic with its Cookie and Authorization headers, posted form data, a page's storage) are
 * refused here, by the worker, whatever the home asks.
 */
const COOKIE_READS = new Set(["Storage.getCookies", "Network.getCookies", "Network.getAllCookies"]);
const STAY_PREFIXES = ["Fetch.", "DOMStorage.", "IndexedDB.", "CacheStorage."];
const STAY = new Set(["Network.enable", "Network.getRequestPostData", "Network.getResponseBody", "Network.takeResponseBodyForInterceptionAsStream", "Storage.getStorageKeyForFrame", "Storage.getSharedStorageEntries", "Storage.getTrustTokens"]);
export const staysHere = (method: string) => STAY.has(method) || STAY_PREFIXES.some((p) => method.startsWith(p));
function withoutValues(out: unknown): unknown {
  const r = out as { cookies?: unknown } | undefined;
  if (!r || !Array.isArray(r.cookies)) return out;
  return { ...r, cookies: r.cookies.map((c) => ({ ...(c as object), value: "" })) };
}

export interface WorkerBrowserOptions {
  dataDir: string;
  send(frame: object): void;
  env?: Record<string, string | undefined>;
  platform?: string;
  /** What a start showed: it worked, or why this computer can't (before the home hears the error). */
  heard?: (trouble: BrowserTrouble | undefined) => Promise<void> | void;
  /** Test seams. */
  find?: () => { path: string; version?: string } | undefined;
  launch?: (o: Parameters<typeof launchChrome>[0]) => Promise<Launched>;
  connect?: (url: string) => Promise<CdpConn | undefined>;
  /** D840: this computer's own Exit (default: its browser-exit.json). */
  exit?: () => ExitSettings;
  /** D840: its proxy's password, handed up by the home at launch (never stored here). */
  proxyAuth?: (proxy: ExitProxy) => ProxyAuth | undefined;
}

/** The ops a worker adds to its host so the main can drive Ducter's browser there. */
export function workerBrowserOps(o: WorkerBrowserOptions): { ops: Record<string, (a: any) => Promise<unknown>>; stopAll(): Promise<void> } {
  const running = new Map<string, { conn: CdpConn; launched: Launched; profile: string }>();
  const find = o.find ?? (() => findChrome(o.dataDir, { env: o.env, platform: o.platform }));
  const launch = o.launch ?? ((x: Parameters<typeof launchChrome>[0]) => launchChrome(x));
  const connect = o.connect ?? ((u: string) => connectCdp(u));
  const quit = async (key: string) => {
    const r = running.get(key);
    if (!r) return;
    running.delete(key);
    // Browser.close lets Chrome write its cookies (the sign-ins) before it exits.
    await r.conn.send("Browser.close", {}, undefined, 5_000).catch(() => {});
    r.conn.close();
    const exited = await Promise.race([r.launched.proc.exited.then(() => true), Bun.sleep(5_000).then(() => false)]);
    if (!exited) r.launched.proc.kill();
  };
  return {
    ops: {
      async chromeLaunch(a: { profile?: unknown; lang?: unknown; password?: unknown }) {
        const profile = String(a.profile ?? "");
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(profile)) throw new Error("not a browser profile name");
        const chrome = find();
        if (!chrome) throw new Error("Ducter's browser isn't installed on this computer: add Browse the web (上网) on its card in Devices");
        // D840: this computer's own Exit, read from its own file here; the home's flags and its
        // Exit never come down. The password (when the home has one for this proxy) arrives only
        // in this launch call and stays in memory, to answer the proxy's CDP auth challenge.
        const exit = (o.exit ?? (() => readExitSettings(o.dataDir)))();
        const proxy = exit.mode === "proxy" ? exit.proxy : undefined;
        let auth: ProxyAuth | undefined;
        if (proxy) {
          if (proxy.scheme === "socks5" && proxy.username) throw new Error("Chrome can't send a socks5 proxy's password: use the proxy without a user name, or an http or https proxy");
          if (proxy.username) {
            const given = typeof a.password === "string" && a.password ? { username: proxy.username, password: a.password } : o.proxyAuth?.(proxy);
            if (!given) throw new Error(`the Exit's proxy asks for a password and none is kept for ${exitProxyKey(proxy)}: save it in Passwords & cards (密码和银行卡)`);
            auth = given;
          }
        }
        const launched = await launch({
          chrome: chrome.path,
          profileDir: join(profileRoot(o.dataDir), profile),
          yes: containerYes(o.dataDir),
          ...(chrome.version ? { version: chrome.version } : {}),
          lang: typeof a.lang === "string" ? a.lang : "en-US",
          root: process.getuid?.() === 0,
          ...(o.platform ? { platform: o.platform } : {}),
          ...(proxy ? { exit: proxy } : {}),
          // This computer's own test hook, never the home's.
          extra: (o.env?.DUCTER_CHROME_FLAGS ?? "").trim().split(/\s+(?=--)/).filter(Boolean),
        }).catch(async (e) => {
          const t = troubleOf(e);
          if (t) await o.heard?.(t);
          throw e;
        });
        void o.heard?.(undefined);
        const direct = await connect(launched.wsUrl);
        if (!direct) {
          launched.proc.kill();
          throw new Error("Ducter's browser started but its DevTools port didn't answer");
        }
        const conn = launched.downloads ? movedDownloads(direct, launched.downloads) : direct;
        if (auth) await attachProxyAuth(conn, auth);
        const key = "cdp_" + randomBytes(6).toString("hex");
        running.set(key, { conn, launched, profile });
        conn.on((e: CdpEvent) => o.send({ t: "cdp", key, msg: e }));
        const gone = () => {
          if (!running.has(key)) return o.send({ t: "cdp", key, closed: true });
          running.delete(key);
          o.send({ t: "cdp", key, closed: true });
        };
        conn.onClose(gone);
        void launched.proc.exited?.then(gone);
        return { key, ...(chrome.version ? { version: chrome.version } : {}) };
      },
      async cdpSend(a: { key?: unknown; method?: unknown; params?: unknown; sessionId?: unknown; timeoutMs?: unknown }) {
        const r = running.get(String(a.key ?? ""));
        if (!r) throw new Error("closed");
        const method = String(a.method ?? "");
        if (staysHere(method)) throw new Error(`${method} stays on this computer: sign-ins never leave it`);
        const out = await r.conn.send(method, (a.params as object) ?? {}, typeof a.sessionId === "string" ? a.sessionId : undefined, typeof a.timeoutMs === "number" ? a.timeoutMs : 15_000);
        return COOKIE_READS.has(method) ? withoutValues(out) : out;
      },
      async chromeQuit(a: { key?: unknown }) {
        await quit(String(a.key ?? ""));
        return {};
      },
    },
    async stopAll() {
      await Promise.all([...running.keys()].map(quit));
    },
  };
}

// ---------- the main's side ----------

/** One CDP connection to a Chrome on a worker, over the worker's socket. */
export function tunnelCdp(link: WorkerLink, key: string): CdpConn {
  const listeners = new Set<(e: CdpEvent) => void>();
  const closers = new Set<() => void>();
  let isClosed = false;
  const off = link.onSession(key, (f: WorkerSessionFrame) => {
    if (f.t === "cdp" && f.msg && !f.closed) {
      const e: CdpEvent = { method: f.msg.method, params: f.msg.params ?? {}, ...(f.msg.sessionId ? { sessionId: f.msg.sessionId } : {}) };
      for (const fn of listeners) fn(e);
      return;
    }
    // The browser there closed, or the worker's socket went (an `end` with offline).
    if ((f.t === "cdp" && f.closed) || f.t === "end") close();
  });
  const close = () => {
    if (isClosed) return;
    isClosed = true;
    off();
    for (const fn of closers) fn();
  };
  return {
    async send(method, params = {}, sessionId, timeoutMs = 15_000) {
      if (isClosed) throw new Error("closed");
      try {
        return await link.call("cdpSend", { key, method, params, ...(sessionId ? { sessionId } : {}), timeoutMs }, timeoutMs + 5_000);
      } catch (e) {
        if ((e as { offline?: boolean }).offline) close();
        throw e;
      }
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    onClose(fn) {
      closers.add(fn);
      return () => closers.delete(fn);
    },
    closed: () => isClosed,
    close() {
      if (isClosed) return;
      void link.call("chromeQuit", { key }, 15_000).catch(() => {});
      close();
    },
  };
}

/**
 * The browser host for one worker: the home's own host code, with Chrome started there and its
 * DevTools reached through the worker's socket. Profiles here carry the worker prefix.
 */
export function remoteBrowserHost(
  link: WorkerLink,
  o: Pick<HostOptions, "dataDir" | "lang" | "idleMs" | "env" | "onStart"> & {
    version?: () => string | undefined;
    /** D840: the worker's own Exit as it last said it (its hello): its launch gets the password for that proxy. */
    exitOf?: () => ExitView | undefined;
    /** D840: the password kept on the home for that proxy, handed down at launch only. */
    proxyAuth?: (proxy: ExitProxy) => ProxyAuth | undefined;
  },
): BrowserHost {
  const conns = new Map<string, { key: string; exited: Promise<number>; done: (n: number) => void }>();
  return createBrowserHost({
    dataDir: o.dataDir,
    ...(o.lang ? { lang: o.lang } : {}),
    ...(o.idleMs ? { idleMs: o.idleMs } : {}),
    ...(o.onStart ? { onStart: o.onStart } : {}),
    remote: true,
    exitMark: () => JSON.stringify(((e) => (e?.mode === "proxy" ? [e.proxy?.address, e.proxy?.scope, e.proxy?.sites] : []))(o.exitOf?.())),
    device: () => link.name,
    // The worker says whether its Chrome is there (its 上网); starting it answers for sure.
    find: () => ({ path: "worker", ...(o.version?.() ? { version: o.version()! } : {}), source: "ducter" }),
    async launch(lo) {
      const p = splitProfile(basename(lo.profileDir));
      // D840: the worker reads its own Exit; the home only hands it the password that Exit needs,
      // for this launch. The home's own DUCTER_CHROME_FLAGS stay on the home (issue #433).
      const ex = o.exitOf?.();
      const px = ex?.mode === "proxy" ? ex.proxy : undefined;
      const password = px?.username ? o.proxyAuth?.(px)?.password : undefined;
      const r = await link.call<{ key: string }>("chromeLaunch", { profile: p?.profile ?? basename(lo.profileDir), lang: lo.lang, ...(password ? { password } : {}) }, 90_000);
      let done!: (n: number) => void;
      const exited = new Promise<number>((res) => (done = res));
      conns.set(r.key, { key: r.key, exited, done });
      const proc = { exited, kill: () => void link.call("chromeQuit", { key: r.key }, 15_000).catch(() => {}).finally(() => done(0)) };
      return { proc: proc as unknown as Launched["proc"], wsUrl: `worker:${r.key}` };
    },
    async connect(url) {
      const key = url.replace(/^worker:/, "");
      const c = tunnelCdp(link, key);
      c.onClose(() => conns.get(key)?.done(0));
      return c;
    },
  });
}

/**
 * One BrowserHost over the home's browser and every worker's: a profile "@<device>:<name>" goes
 * to that worker's host, anything else to the home's; a task goes to the host it was attached on.
 */
export function routedHost(local: BrowserHost, remote: (deviceId: string) => BrowserHost | undefined): BrowserHost {
  const owner = new Map<string, BrowserHost>(); // taskId -> host
  const byProfile = (p: string): BrowserHost => {
    const s = splitProfile(p);
    if (!s) return local;
    const h = remote(s.device);
    if (!h) throw new Error("that computer isn't paired with this Ducter any more");
    return h;
  };
  const byTask = (taskId: string): BrowserHost => owner.get(taskId) ?? local;
  const safe = (p: string): BrowserHost | undefined => {
    try {
      return byProfile(p);
    } catch {
      return undefined;
    }
  };
  return {
    dataDir: local.dataDir,
    find: () => local.find(),
    about: (p) => byProfile(p).about(p),
    mark: (p) => safe(p)?.mark?.(p) ?? "",
    inUse: (p) => safe(p)?.inUse(p) ?? false,
    ensure: (p) => byProfile(p).ensure(p),
    running: (p) => safe(p)?.running(p),
    attach(taskId, a) {
      const h = byProfile(a.profile);
      owner.set(taskId, h);
      h.attach(taskId, a);
    },
    task: (taskId) => byTask(taskId).task(taskId),
    tab: (taskId, opts) => byTask(taskId).tab(taskId, opts),
    newTab: (taskId, url) => byTask(taskId).newTab(taskId, url),
    session: (b, targetId) => local.session(b, targetId),
    async release(taskId) {
      const h = byTask(taskId);
      owner.delete(taskId);
      return h.release(taskId);
    },
    events: (taskId) => byTask(taskId).events(taskId),
    downloading: (taskId) => byTask(taskId).downloading(taskId),
    setLive: (p, id) => safe(p)?.setLive(p, id),
    blind: (p) => safe(p)?.blind(p) ?? false,
    touch: (p) => safe(p)?.touch(p),
    close: (p) => safe(p)?.close(p) ?? Promise.resolve(false),
    async stop() {
      await local.stop();
    },
  };
}
