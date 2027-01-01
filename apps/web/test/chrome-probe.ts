// One headless Chrome for the rendered geometry tests: a fresh profile, the DevTools protocol over
// its socket, and a page measured only once it is really there. Shared so every test waits the
// same way:
//  - Chrome picks its own debugger port and writes it to DevToolsActivePort (a random 9xxx port
//    can be taken, D663), and a loaded CI runner gets 30 s to start it;
//  - a probe is read only after its page has loaded, its fonts are ready, two frames have drawn
//    and its finite animations have run to their end, never after a fixed sleep (a 250 ms wait
//    raced the load on a slow runner, and the probe read undefined: CI run 47703363725; a short
//    one caught a pushed page mid-slide);
//  - a probe that throws fails with the page's own error;
//  - Chrome is started again when it gave nothing: it ended or never answered. What it did measure stands:
//    an expectation that fails is never tried a second time;
//  - `rendered` gives the test the time that takes. The suite's 20 s ended tests whose Chrome was slow.
// scripts/rendered.test.ts keeps every rendered test on this file.
import { test } from "bun:test";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export const CHROME = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  `${homedir()}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((p): p is string => !!p && existsSync(p)) ?? (Bun.which("google-chrome") || Bun.which("chromium") || undefined);

const STARTS = 3;
const START_MS = 20_000;
const ANSWER_MS = 30_000;
const LOAD_MS = 30_000;
const RENDERED_MS = 150_000;

/** A test that measures in Chrome: skipped on a machine without one. */
export const rendered = (name: string, fn: () => unknown) => test.skipIf(!CHROME)(name, async () => void (await fn()), RENDERED_MS);

/** Chrome ended, or stopped answering, before it gave what was asked. */
class ChromeGone extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Tab {
  /** A scratch folder for the probe pages, removed with the browser. */
  dir: string;
  /** A DevTools command on this tab. */
  send(method: string, params?: Record<string, unknown>): Promise<any>;
  /** Write `html` to a fresh file and open it; resolves once `ready` holds and layout has settled. */
  show(html: string, ready: string): Promise<void>;
  /** Open `url`; resolves once `ready` holds on the new page and its layout has settled. `ready` is
   *  a JS expression, or a bare name for "window.<name> is a function" (the page's probe). */
  open(url: string, ready: string): Promise<void>;
  /** Evaluate `expression` on the page and return its value; the page's own error if it throws. */
  probe<T = any>(expression: string, opts?: { awaitPromise?: boolean }): Promise<T>;
  /** Open `html` in a window of this size; its own script leaves its measures as JSON in <pre id="result">. */
  drawn<T = any>(html: string, size: Size): Promise<T>;
  /** A picture of the window as it is, for a review. */
  shot(png: string): Promise<void>;
}
export interface Size {
  width: number;
  height?: number;
  /** Device pixels per CSS pixel; 1 when not given. */
  scale?: number;
  /** The page's address ends in #hash. */
  hash?: string;
}

/** One page of `Tab.drawn`, in a browser of its own. */
export const drawn = <T = any>(html: string, size: Size): Promise<T> => withChrome((tab) => tab.drawn<T>(html, size));

/** Start Chrome, open one tab, run `fn` on it, and always take the browser and its profile down. */
export async function withChrome<T>(fn: (tab: Tab) => Promise<T>, o: { args?: string[]; /** Scrollbars that take their width, as a Mac with a mouse and Windows show them; else none are drawn. */ bars?: boolean } = {}): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await once(fn, o);
    } catch (e) {
      if (!(e instanceof ChromeGone) || n === STARTS) throw e;
      console.warn(`[chrome] ${e.message}; started again`);
    }
  }
}

async function once<T>(fn: (tab: Tab) => Promise<T>, o: { args?: string[]; bars?: boolean }): Promise<T> {
  if (!CHROME) throw new Error("no Chrome or Chromium here");
  const dir = mkdtempSync(join(tmpdir(), "ducter-chrome-probe-"));
  const profile = join(dir, "profile");
  const proc = spawn(CHROME, [
    "--headless=new", "--use-mock-keychain", "--disable-gpu", "--no-sandbox", "--disable-crash-reporter", "--no-first-run",
    "--no-default-browser-check", ...(o.bars ? [] : ["--hide-scrollbars"]), ...(o.args ?? []),
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  let exited: string | undefined;
  const gone = new Promise<void>((ok) => proc.once("exit", (code, sig) => ((exited = `code ${code} signal ${sig}`), ok())));
  let ws: WebSocket | undefined;
  try {
    let url = "";
    for (const until = Date.now() + START_MS; !url && Date.now() < until; ) {
      if (exited) throw new ChromeGone(`headless Chrome exited before its debugger opened (${exited})`);
      try {
        const [p, path] = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n");
        if (p?.trim() && path?.trim()) url = `ws://127.0.0.1:${p.trim()}${path.trim()}`;
      } catch {
        /* still starting */
      }
      if (!url) await sleep(100);
    }
    if (!url) throw new ChromeGone(`headless Chrome did not open its debugger in ${START_MS / 1000} s`);

    const sock = new WebSocket(url);
    ws = sock;
    await new Promise<void>((ok, bad) => ((sock.onopen = () => ok()), (sock.onerror = () => bad(new ChromeGone("Chrome's debugger socket would not open")))));
    let id = 0;
    const pend = new Map<number, { ok: (v: any) => void; bad: (e: Error) => void }>();
    sock.onmessage = (m) => {
      const msg = JSON.parse(String(m.data));
      const p = msg.id ? pend.get(msg.id) : undefined;
      if (!p) return;
      pend.delete(msg.id);
      msg.error ? p.bad(new Error(`${msg.error.message ?? JSON.stringify(msg.error)}`)) : p.ok(msg.result);
    };
    sock.onclose = () => {
      for (const p of pend.values()) p.bad(new ChromeGone("Chrome's debugger socket closed"));
      pend.clear();
    };
    const raw = (method: string, params: Record<string, unknown> = {}, sessionId?: string) =>
      new Promise<any>((ok, bad) => {
        const n = ++id;
        if (sock.readyState !== WebSocket.OPEN) return bad(new ChromeGone("Chrome's debugger socket closed"));
        const late = setTimeout(() => (pend.delete(n), bad(new ChromeGone(`Chrome didn't answer ${method} in ${ANSWER_MS / 1000} s`))), ANSWER_MS);
        const heard = <A>(f: (a: A) => void) => (a: A) => (clearTimeout(late), f(a));
        pend.set(n, { ok: heard(ok), bad: heard(bad) });
        sock.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
      });
    const { targetId } = await raw("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await raw("Target.attachToTarget", { targetId, flatten: true });
    const send = (method: string, params: Record<string, unknown> = {}) => raw(method, params, sessionId);
    await send("Page.enable");
    await send("Runtime.enable");

    // Load, fonts, two frames, then every finite entry animation and transition run to its end (a
    // pushed Settings page slides in over 300 ms): the resting layout a person would see.
    // An endless one (a spinner) is left running.
    const settled = `new Promise((ok) => {
      const rest = () => { for (const a of document.getAnimations()) if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish(); };
      const go = () => document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(() => { rest(); requestAnimationFrame(() => ok(true)); })));
      document.readyState === "complete" ? go() : addEventListener("load", go, { once: true });
    })`;
    let pages = 0;
    let watched: Promise<unknown> | undefined;
    const open = async (url: string, ready: string) => {
      const cond = /^[A-Za-z_$][\w$]*$/.test(ready) ? `typeof window.${ready} === "function"` : `(${ready})`;
      // Mark the page being left, so a check that lands before the new document commits can't pass
      // on the old one (the same probe, the last width).
      await send("Runtime.evaluate", { expression: "window.__chromeProbeLeft = true" }).catch(() => {});
      const nav = await send("Page.navigate", { url });
      if (nav?.errorText) throw new Error(`could not open ${url}: ${nav.errorText}`);
      let last = "";
      for (const until = Date.now() + LOAD_MS; Date.now() < until; ) {
        try {
          const r = await send("Runtime.evaluate", { expression: `!window.__chromeProbeLeft && ${cond} && ${settled}`, awaitPromise: true, returnByValue: true });
          if (r.exceptionDetails) last = r.exceptionDetails.exception?.description ?? r.exceptionDetails.text;
          else if (r.result?.value === true) return;
        } catch (e) {
          if (e instanceof ChromeGone) throw e;
          last = String(e); // the context went away under the check: the new document is coming
        }
        await sleep(50);
      }
      throw new Error(`the page never became ready in ${LOAD_MS / 1000} s (${cond})${last ? `: ${last}` : ""}`);
    };
    const written = (html: string) => {
      const file = join(dir, `probe-${++pages}.html`);
      writeFileSync(file, html);
      return `file://${file}`;
    };
    const tab: Tab = {
      dir,
      send,
      open,
      show: (html, ready) => open(written(html), ready),
      probe: async (expression, opts = {}) => {
        const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: !!opts.awaitPromise });
        if (r.exceptionDetails) throw new Error(`the probe threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
        return r.result?.value;
      },
      drawn: async (html, { width, height = 900, scale = 1, hash }) => {
        await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
        await (watched ??= send("Page.addScriptToEvaluateOnNewDocument", { source: `addEventListener("error", (e) => (window.__threw ??= e.message)); addEventListener("unhandledrejection", (e) => (window.__threw ??= String(e.reason)));` }));
        await open(written(html) + (hash ? `#${hash}` : ""), `!!(document.getElementById("result")?.textContent || window.__threw)`);
        const { threw, text } = await tab.probe<{ threw?: string; text: string }>(`({ threw: window.__threw, text: document.getElementById("result")?.textContent ?? "" })`);
        if (!text) throw new Error(`the page's own script threw: ${threw}`);
        return JSON.parse(text);
      },
      shot: async (png) => writeFileSync(png, Buffer.from((await send("Page.captureScreenshot")).data, "base64")),
    };
    return await fn(tab);
  } finally {
    try {
      ws?.close();
    } catch {
      /* already closed */
    }
    proc.kill("SIGKILL");
    await Promise.race([gone, sleep(5000)]);
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* Chrome may still be letting go of a file; the OS clears tmp */
    }
  }
}
