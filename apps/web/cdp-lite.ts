// A small headless-Chrome driver for walk scripts (shot-first-hour.ts): one fresh profile per
// page, the DevTools protocol over its socket, 2x screenshots. Never the person's own Chrome
// profile, never a window in front.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hasEnded } from "@ducter/protocol/src/which.ts";

const CHROME = [process.env.CHROME_PATH, process.env.DUCTER_CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"].find(
  (p): p is string => !!p && existsSync(p),
);
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Page {
  send(method: string, params?: Record<string, unknown>): Promise<any>;
  eval<T = unknown>(expression: string): Promise<T>;
  shot(path: string, clip?: { x: number; y: number; width: number; height: number }): Promise<void>;
  /** Wait until the page's text holds `text` (or the predicate is true); false on timeout. */
  waitText(text: string | RegExp, ms?: number): Promise<boolean>;
  close(): Promise<void>;
}

export interface PageOpts {
  width: number;
  height: number;
  dark: boolean;
  phone?: boolean;
}

// One port per launch in this process: a just-closed Chrome may still hold its port, and the next
// launch would then talk to a debugger with no page and wait forever.
let nextPort = 9300 + Math.floor(Math.random() * 400);
export async function openPage(o: PageOpts): Promise<Page> {
  if (!CHROME) throw new Error("no Chrome (set DUCTER_CHROME)");
  const profile = mkdtempSync(join(tmpdir(), "cdp-lite-"));
  const port = nextPort++;
  if (nextPort > 9900) nextPort = 9300;
  const chrome: ChildProcess = spawn(
    CHROME,
    ["--headless=new", "--use-mock-keychain", "--disable-gpu", "--no-sandbox", "--disable-crash-reporter", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--force-color-profile=srgb", `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "about:blank"],
    { stdio: "ignore" },
  );
  let list: { type: string; webSocketDebuggerUrl: string }[] = [];
  for (let i = 0; i < 100; i++) {
    try {
      list = ((await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as typeof list).filter((t) => t.type === "page");
      if (list.length) break;
    } catch {}
    await sleep(100);
  }
  if (!list.length) throw new Error("Chrome did not open its debugger");
  const ws = new WebSocket(list[0]!.webSocketDebuggerUrl);
  await new Promise<void>((ok, bad) => {
    const timer = setTimeout(() => bad(new Error("debugger socket did not open")), 5000);
    ws.addEventListener("open", () => (clearTimeout(timer), ok()));
    ws.addEventListener("error", () => (clearTimeout(timer), bad(new Error("debugger socket failed"))));
  });
  let id = 0;
  const waiters = new Map<number, (v: any) => void>();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(String(e.data)) as { id?: number; result?: unknown; error?: unknown };
    if (m.id && waiters.has(m.id)) {
      waiters.get(m.id)!(m.error ? { __error: m.error } : m.result);
      waiters.delete(m.id);
    }
  });
  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<any>((ok, bad) => {
      const n = ++id;
      waiters.set(n, (v) => (v && typeof v === "object" && "__error" in v ? bad(new Error(`${method}: ${JSON.stringify(v.__error)}`)) : ok(v)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: o.width, height: o.height, deviceScaleFactor: 2, mobile: !!o.phone, screenWidth: o.width, screenHeight: o.height });
  if (o.phone) {
    await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
    await send("Emulation.setUserAgentOverride", {
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.3 Mobile/15E148 Safari/604.1",
      platform: "iPhone",
    });
  }
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: o.dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: "reduce" }] });
  const evalJS = async <T>(expression: string): Promise<T> => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`eval: ${JSON.stringify(r.exceptionDetails).slice(0, 400)}`);
    return r.result?.value as T;
  };
  return {
    send,
    eval: evalJS,
    async shot(path, clip) {
      const r = await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}), captureBeyondViewport: false });
      writeFileSync(path, Buffer.from(r.data, "base64"));
    },
    async waitText(text, ms = 8000) {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        const t = (await evalJS<string>("document.body ? document.body.innerText : ''")) ?? "";
        if (typeof text === "string" ? t.includes(text) : text.test(t)) return true;
        await sleep(150);
      }
      return false;
    },
    async close() {
      try {
        ws.close();
      } catch {}
      chrome.kill();
      for (let i = 0; i < 100 && !hasEnded(chrome); i++) await sleep(20);
      if (!hasEnded(chrome)) chrome.kill("SIGKILL");
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {}
    },
  };
}
