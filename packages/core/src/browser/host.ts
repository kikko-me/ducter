// Ducter's own browser, held by the main process (D151). One headless Chrome per persona profile
// (<dataDir>/browser-profiles/<name>), started when a task or the user needs it and quit cleanly
// (Browser.close, so cookies are saved) when nobody does. Tasks get tabs of their own; the live
// view (live.ts) and the Sites list (sites.ts) reach the same browser.
//
// The blind rule lives here: while a live view is open on a profile, `blind(profile)` is true and
// every task tool on it refuses before touching the page (tools.ts).
import { containerYes } from "./container-yes.ts";
import { movedDownloads } from "./downloads.ts";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { thisComputer } from "../this-computer.ts";
import type { BrowserAbout } from "@ducter/protocol";
import { profileRoot } from "@ducter/protocol/src/browser-profile.ts";
import { connectCdp, type CdpConn } from "./cdp.ts";
import { findChrome, launchChrome, type LaunchOptions, type Launched } from "./chrome.ts";
import { attachProxyAuth, type ProxyAuth } from "./proxy-auth.ts";
import { exitProxyKey, type ExitProxy, type ExitSettings } from "@ducter/protocol/src/browser-exit.ts";

export interface TaskBrowser {
  taskId: string;
  profile: string;
  evidenceDir: string;
  downloads: string;
  tabs: string[]; // target ids this task opened (or its pages opened), oldest first
  current?: string;
  /** D748: the [numbers] of each tab, held here (the page never sees them). */
  refs?: Map<string, RefState>;
  /** The one counter behind them: a number is never given twice in a task. */
  refCounter?: { n: number };
  /** D748: what happened since the task's last action (a dialog, a new tab, a download). */
  events?: BrowserEvent[];
  /** Downloads under way, by Chrome's guid. */
  downloading?: Map<string, { name: string }>;
}

/**
 * D748: a tab's [numbers]: the browser's own node ids (backendNodeId), never an attribute the
 * page could plant or move. A number stays with its node while the document lives; a new document
 * (its loaderId) gets new numbers, and every older one is stale. Numbers are never reused in a task.
 */
export interface RefState {
  loader?: string;
  /** The isolated world Ducter's own scripts run in (the page's scripts can't reach it), and the mark that proves it is ours. */
  world?: number;
  mark?: string;
  /** D1186: another site's frame has numbers of its own: the document it is in (its key) and its element there. */
  via?: { key: string; node: number; frameId: string };
  /** A field for a card's number or code was read in it. */
  card?: boolean;
  /** The task's one counter, shared by its tabs: a number names one element, ever. */
  counter: { n: number };
  byNode: Map<number, number>;
  nodes: Map<number, { node: number; sig: string }>;
  /** Fields filled from saved (D191), by node: hidden even if the page drops its mark. */
  filled: Set<number>;
}

/** D748: what happened in a task's browser that its next action's answer says. */
export type BrowserEvent =
  | { kind: "dialog"; type: string; message: string; url?: string }
  | { kind: "tab"; targetId: string; url?: string }
  | { kind: "download"; name: string; bytes?: number; path?: string; state: "completed" | "canceled" };

export interface RunningBrowser {
  name: string;
  dir: string;
  cdp: CdpConn;
  launched?: Launched;
  /** Flat session per target (attached on first use). */
  sessions: Map<string, string>;
  /**
   * D1186: the frames Chrome runs apart from their page (another site's), by frame id: the
   * session that reaches inside one and the tab it is in. Chrome attaches them by itself
   * (Target.setAutoAttach on each tab a task works in, and on each such frame).
   */
  frames: Map<string, { sessionId: string; tab: string }>;
  /** Each launch gets a new generation: tab ids from an older one are gone. */
  gen: number;
  /** What CDP said it is (Browser.getVersion): "HeadlessChrome/157.0.8103.38". */
  product?: string;
  /** Where Chrome saves downloads now (the last task tab's folder). */
  downloadPath?: string;
}

export interface HostOptions {
  dataDir: string;
  env?: Record<string, string | undefined>;
  platform?: string;
  /** Running as root: Chrome needs --no-sandbox. */
  root?: boolean;
  /** Test seams. */
  find?: () => { path: string; version?: string; source?: "env" | "ducter" | "system" } | undefined;
  /** The machine this runs on, as Devices names it (D154: the tools say "on hel"). */
  device?: () => string;
  launch?: (o: LaunchOptions) => Promise<Launched>;
  connect?: (url: string) => Promise<CdpConn | undefined>;
  /** Each start of a profile's browser, whoever needed it: it worked, or its error. */
  onStart?: (profile: string, error?: unknown) => void;
  /** Quit a browser nobody uses after this long (default 5 min). */
  idleMs?: number;
  /** D157: the Chrome runs on a worker (remote.ts): its downloads folder is the worker's, not made here. */
  remote?: boolean;
  /** The page language Chrome asks for (zh-CN or en-US). */
  lang?: () => string;
  /**
   * D840: this computer's Exit (its own browser-exit.json), read at each start. Absent: direct,
   * as before. A change applies at the next start; an idle browser is quit, so it reaches it soon.
   */
  exit?: () => ExitSettings;
  /** The same for a Chrome on a worker, whose Exit is its own: as it last said it. */
  exitMark?: () => string;
  /** D840: a proxy's password as kept in 密码和银行卡 / Passwords & cards, for the browser's launch only. */
  proxyAuth?: (proxy: ExitProxy) => ProxyAuth | undefined;
}

export interface BrowserHost {
  dataDir: string;
  find(): { path: string; version?: string; source?: "env" | "ducter" | "system" } | undefined;
  /** D154: which browser this profile runs on, in the words every surface uses. */
  about(profile: string): BrowserAbout;
  /** D-PENDING-CHROME: this browser as a site meets it (its major version and its Exit): a refusal is about one of these. */
  mark?(profile: string): string;
  /** A task or a live view holds this profile now. */
  inUse(profile: string): boolean;
  /** The running browser for a profile, started if it isn't. */
  ensure(profile: string): Promise<RunningBrowser>;
  running(profile: string): RunningBrowser | undefined;
  attach(taskId: string, a: { profile: string; evidenceDir: string; downloads: string }): void;
  task(taskId: string): TaskBrowser | undefined;
  /** The task's current tab, opened (about:blank) if it has none; with its CDP session. */
  tab(taskId: string, opts?: { create?: boolean }): Promise<{ b: RunningBrowser; targetId: string; sessionId: string }>;
  /** A new tab for the task, made current. */
  newTab(taskId: string, url?: string): Promise<{ b: RunningBrowser; targetId: string; sessionId: string }>;
  session(b: RunningBrowser, targetId: string): Promise<string>;
  release(taskId: string): Promise<boolean>;
  /** D748: what happened in the task's browser since it last asked (asked once). */
  events(taskId: string): BrowserEvent[];
  /** D748: how many of the task's downloads are still under way. */
  downloading(taskId: string): number;
  setLive(profile: string, id: string | undefined): void;
  blind(profile: string): boolean;
  /** Something used this profile now (resets its idle timer). */
  touch(profile: string): void;
  close(profile: string): Promise<boolean>;
  stop(): Promise<void>;
}

/** Frames only: a page's workers are none of ours. */
const autoAttach = (b: RunningBrowser, sessionId: string) =>
  b.cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: "iframe" }, { exclude: true }] }, sessionId).then(() => {}, () => {});
/** The tab a session is on, or whose frame it is in. */
const tabOfSession = (b: RunningBrowser, sessionId: string): string | undefined => [...b.sessions].find(([, s]) => s === sessionId)?.[0] ?? [...b.frames.values()].find((f) => f.sessionId === sessionId)?.tab;

export function createBrowserHost(o: HostOptions): BrowserHost {
  const root = profileRoot(o.dataDir);
  const idleMs = o.idleMs ?? 5 * 60_000;
  const find = o.find ?? (() => findChrome(o.dataDir, { env: o.env, platform: o.platform }));
  const launch = o.launch ?? ((x: LaunchOptions) => launchChrome(x));
  const connect = o.connect ?? ((u: string) => connectCdp(u));
  const browsers = new Map<string, RunningBrowser>();
  const starting = new Map<string, Promise<RunningBrowser>>();
  const tasks = new Map<string, TaskBrowser>();
  const live = new Map<string, string>(); // profile -> live view id
  const idle = new Map<string, ReturnType<typeof setTimeout>>();
  let gen = 0;

  const inUse = (profile: string) => live.has(profile) || [...tasks.values()].some((t) => t.profile === profile);

  const armIdle = (profile: string) => {
    const t = idle.get(profile);
    if (t) clearTimeout(t);
    if (!browsers.has(profile)) return;
    const timer = setTimeout(() => {
      idle.delete(profile);
      if (!inUse(profile)) void api.close(profile);
      else armIdle(profile);
    }, idleMs);
    (timer as { unref?: () => void }).unref?.();
    idle.set(profile, timer);
  };

  const forget = (profile: string, b: RunningBrowser) => {
    if (browsers.get(profile) !== b) return;
    browsers.delete(profile);
    for (const t of tasks.values()) if (t.profile === profile) (t.tabs = []), (t.current = undefined);
  };

  const ownerOf = (profile: string, targetId: string) => [...tasks.values()].find((t) => t.profile === profile && t.tabs.includes(targetId));
  const tell = (t: TaskBrowser, e: BrowserEvent) => {
    const ev = (t.events ??= []);
    ev.push(e);
    if (ev.length > 20) ev.splice(0, ev.length - 20);
  };
  // Dialogs that opened while the person held the browser: answered when they hand it back.
  const held: { b: RunningBrowser; owner: TaskBrowser; sessionId: string; event: Extract<BrowserEvent, { kind: "dialog" }> }[] = [];
  /** Dismiss (Cancel; stay on the page): never OK, Leave or an answer on the person's behalf. */
  const dismiss = async (d: (typeof held)[number]) => {
    await d.b.cdp.send("Page.handleJavaScriptDialog", { accept: false }, d.sessionId).catch(() => {});
    tell(d.owner, d.event);
  };

  async function start(profile: string): Promise<RunningBrowser> {
    const chrome = find();
    if (!chrome) throw new Error("Ducter's browser isn't installed on this device: add Browse the web (上网) in Devices");
    // D840: the Exit as this computer stores it. The password never goes near the flags: it rides
    // this closure into the CDP auth handler.
    const exit = o.exit?.() ?? { mode: "direct" as const };
    const proxy = exit.mode === "proxy" ? exit.proxy : undefined;
    let auth: ProxyAuth | undefined;
    if (proxy) {
      if (proxy.scheme === "socks5" && proxy.username) throw new Error("Chrome can't send a socks5 proxy's password: use the proxy without a user name, or an http or https proxy");
      if (proxy.username) {
        auth = o.proxyAuth?.(proxy);
        if (!auth) throw new Error(`the Exit's proxy asks for a password and none is kept for ${exitProxyKey(proxy)}: save it in Passwords & cards (密码和银行卡)`);
      }
    }
    const dir = join(root, profile);
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const launched = await launch({
      chrome: chrome.path,
      profileDir: dir,
      yes: containerYes(o.dataDir),
      ...(chrome.version ? { version: chrome.version } : {}),
      lang: o.lang?.() ?? "en-US",
      root: o.root ?? process.getuid?.() === 0,
      ...(o.platform ? { platform: o.platform } : {}),
      ...(proxy ? { exit: proxy } : {}),
      // One flag per "--…", so a value may hold spaces (--host-resolver-rules=MAP a b).
      extra: ((o.env ?? process.env).DUCTER_CHROME_FLAGS ?? "").trim().split(/\s+(?=--)/).filter(Boolean),
    });
    const direct = await connect(launched.wsUrl);
    if (!direct) {
      launched.proc.kill();
      throw new Error("Ducter's browser started but its DevTools port didn't answer");
    }
    const cdp = launched.downloads ? movedDownloads(direct, launched.downloads) : direct;
    const v = await cdp.send("Browser.getVersion", {}, undefined, 5_000).catch(() => undefined);
    if (auth) await attachProxyAuth(cdp, auth);
    const b: RunningBrowser = { name: profile, dir, cdp, launched, sessions: new Map(), frames: new Map(), gen: ++gen };
    if (v?.product) b.product = String(v.product);
    cdp.onClose(() => forget(profile, b));
    void launched.proc.exited?.then(() => forget(profile, b));
    // Pages a task's tab opens (target=_blank, window.open) become that task's tabs.
    cdp.on((e) => {
      if (e.method === "Target.targetCreated" && e.params?.targetInfo?.type === "page") {
        const info = e.params.targetInfo;
        const opener = b.frames.get(info.openerId ?? "")?.tab ?? info.openerId;
        const owner = [...tasks.values()].find((t) => t.profile === profile && opener && t.tabs.includes(opener));
        if (owner && !owner.tabs.includes(info.targetId)) {
          owner.tabs.push(info.targetId), (owner.current = info.targetId);
          tell(owner, { kind: "tab", targetId: info.targetId, ...(info.url ? { url: String(info.url) } : {}) });
        }
      }
      if (e.method === "Target.attachedToTarget" && e.sessionId && e.params?.targetInfo?.type === "iframe") {
        const tab = tabOfSession(b, e.sessionId);
        if (tab) {
          b.frames.set(String(e.params.targetInfo.targetId), { sessionId: String(e.params.sessionId), tab });
          void autoAttach(b, String(e.params.sessionId));
        }
      }
      // D748: a JS dialog on a task's tab never hangs it, and is never accepted for the person.
      if (e.method === "Page.javascriptDialogOpening" && e.sessionId) {
        const targetId = [...b.sessions].find(([, s]) => s === e.sessionId)?.[0];
        const owner = targetId ? ownerOf(profile, targetId) : undefined;
        if (!owner) return; // not a task's tab (the person's Try it): theirs
        const d = { b, owner, sessionId: e.sessionId, event: { kind: "dialog" as const, type: String(e.params?.type ?? "alert"), message: String(e.params?.message ?? "").slice(0, 500), ...(e.params?.url ? { url: String(e.params.url) } : {}) } };
        if (live.has(profile)) held.push(d); // the person holds the browser: their dialog until they hand it back
        else void dismiss(d);
      }
      // D748: downloads, said to the task that started them once they land.
      if ((e.method === "Page.downloadWillBegin" || e.method === "Browser.downloadWillBegin") && e.params?.guid) {
        const guid = String(e.params.guid);
        if ([...tasks.values()].some((t) => t.downloading?.has(guid))) return;
        const targetId = e.sessionId ? tabOfSession(b, e.sessionId) : (b.frames.get(e.params.frameId)?.tab ?? e.params.frameId);
        const owner = targetId ? ownerOf(profile, targetId) : undefined;
        if (owner) (owner.downloading ??= new Map()).set(guid, { name: String(e.params.suggestedFilename ?? "download") });
      }
      if (e.method === "Browser.downloadProgress" && (e.params?.state === "completed" || e.params?.state === "canceled")) {
        const guid = String(e.params.guid ?? "");
        const owner = [...tasks.values()].find((t) => t.downloading?.has(guid));
        const d = owner?.downloading?.get(guid);
        if (!owner || !d) return;
        owner.downloading!.delete(guid);
        const path = e.params.filePath ? String(e.params.filePath) : b.downloadPath ? join(b.downloadPath, d.name) : undefined;
        tell(owner, { kind: "download", name: d.name, ...(typeof e.params.totalBytes === "number" ? { bytes: e.params.totalBytes } : {}), ...(path ? { path } : {}), state: e.params.state });
      }
      if (e.method === "Target.targetDestroyed") {
        b.sessions.delete(e.params?.targetId);
        b.frames.delete(e.params?.targetId);
        for (const t of tasks.values()) {
          if (t.profile !== profile) continue;
          t.tabs = t.tabs.filter((x) => x !== e.params?.targetId);
          for (const k of t.refs?.keys() ?? []) if (k === e.params?.targetId || k.startsWith(`${e.params?.targetId}/`)) t.refs!.delete(k);
          if (t.current === e.params?.targetId) t.current = t.tabs[t.tabs.length - 1];
        }
      }
      if (e.method === "Target.detachedFromTarget") {
        for (const [k, v] of b.sessions) if (v === e.params?.sessionId) b.sessions.delete(k);
        for (const [k, v] of b.frames) if (v.sessionId === e.params?.sessionId) b.frames.delete(k);
      }
    });
    await cdp.send("Target.setDiscoverTargets", { discover: true }).catch(() => {});
    return b;
  }

  const device = o.device ?? (() => thisComputer());
  const api: BrowserHost = {
    dataDir: o.dataDir,
    find,
    about(profile) {
      const c = find();
      const running = browsers.get(profile)?.product?.split("/")[1];
      const version = running ?? c?.version;
      const name = c?.source === "env" ? "Chrome" : c?.source === "system" ? "system Chrome" : "Chrome for Testing";
      return { device: device(), name, ...(version ? { version } : {}), profile };
    },
    mark: (profile) => `${api.about(profile).version?.split(".")[0] ?? ""}|${Bun.hash(o.exitMark?.() ?? JSON.stringify(o.exit?.() ?? {})).toString(36)}`,
    inUse,
    async ensure(profile) {
      const b = browsers.get(profile);
      if (b && !b.cdp.closed()) {
        armIdle(profile);
        return b;
      }
      let p = starting.get(profile);
      if (!p) {
        p = start(profile).then(
          (nb) => (browsers.set(profile, nb), o.onStart?.(profile), nb),
          (e) => {
            o.onStart?.(profile, e ?? new Error("it didn't start"));
            throw e;
          },
        ).finally(() => starting.delete(profile));
        starting.set(profile, p);
      }
      const nb = await p;
      browsers.set(profile, nb);
      armIdle(profile);
      return nb;
    },
    running: (profile) => browsers.get(profile),
    attach(taskId, a) {
      const had = tasks.get(taskId);
      tasks.set(taskId, { taskId, profile: a.profile, evidenceDir: a.evidenceDir, downloads: a.downloads, tabs: had?.profile === a.profile ? had.tabs : [], ...(had?.refCounter ? { refCounter: had.refCounter } : {}), ...(had?.refs && had.profile === a.profile ? { refs: had.refs } : {}), ...(had?.current && had.profile === a.profile ? { current: had.current } : {}) });
    },
    task: (taskId) => tasks.get(taskId),
    async session(b, targetId) {
      const have = b.sessions.get(targetId);
      if (have) return have;
      const { sessionId } = await b.cdp.send("Target.attachToTarget", { targetId, flatten: true });
      b.sessions.set(targetId, sessionId);
      await b.cdp.send("Page.enable", {}, sessionId).catch(() => {});
      await autoAttach(b, sessionId);
      return sessionId;
    },
    async newTab(taskId, url = "about:blank") {
      const t = tasks.get(taskId);
      if (!t) throw new Error("this task has no browser");
      const b = await api.ensure(t.profile);
      const { targetId } = await b.cdp.send("Target.createTarget", { url });
      t.tabs.push(targetId);
      t.current = targetId;
      const sessionId = await api.session(b, targetId);
      // Downloads land in the task's own folder (D151), on the computer the browser runs on.
      if (!o.remote) mkdirSync(t.downloads, { recursive: true });
      await b.cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: t.downloads, eventsEnabled: true }).then(() => (b.downloadPath = t.downloads)).catch(() => {});
      return { b, targetId, sessionId };
    },
    async tab(taskId, opts = {}) {
      const t = tasks.get(taskId);
      if (!t) throw new Error("this task has no browser");
      const b = await api.ensure(t.profile);
      if (t.current && t.tabs.includes(t.current)) {
        try {
          return { b, targetId: t.current, sessionId: await api.session(b, t.current) };
        } catch {
          t.tabs = t.tabs.filter((x) => x !== t.current);
          t.current = undefined;
        }
      }
      if (opts.create === false) throw new Error("no page is open yet: use browser_open first");
      return api.newTab(taskId);
    },
    async release(taskId) {
      const t = tasks.get(taskId);
      if (!t) return false;
      tasks.delete(taskId);
      const b = browsers.get(t.profile);
      if (b) for (const id of t.tabs) await b.cdp.send("Target.closeTarget", { targetId: id }).catch(() => {});
      if (!inUse(t.profile)) return api.close(t.profile);
      return false;
    },
    events(taskId) {
      const t = tasks.get(taskId);
      const ev = t?.events ?? [];
      if (t) t.events = [];
      return ev;
    },
    downloading: (taskId) => tasks.get(taskId)?.downloading?.size ?? 0,
    setLive(profile, id) {
      if (id) live.set(profile, id);
      else {
        live.delete(profile);
        for (const d of held.filter((x) => x.owner.profile === profile)) held.splice(held.indexOf(d), 1), void dismiss(d);
      }
      armIdle(profile);
    },
    blind: (profile) => live.has(profile),
    touch: (profile) => armIdle(profile),
    async close(profile) {
      const b = browsers.get(profile);
      const t = idle.get(profile);
      if (t) clearTimeout(t), idle.delete(profile);
      if (!b) return false;
      browsers.delete(profile);
      for (const tb of tasks.values()) if (tb.profile === profile) (tb.tabs = []), (tb.current = undefined);
      let ok = false;
      try {
        await b.cdp.send("Browser.close", {}, undefined, 5_000);
        ok = true;
      } catch (e) {
        ok = (e as Error).message === "closed";
      }
      b.cdp.close();
      if (b.launched) {
        const exited = await Promise.race([b.launched.proc.exited.then(() => true), Bun.sleep(5_000).then(() => false)]);
        if (!exited) b.launched.proc.kill();
      }
      return ok;
    },
    async stop() {
      await Promise.all([...browsers.keys()].map((p) => api.close(p)));
    },
  };
  return api;
}
