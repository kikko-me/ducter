// Downloads of a Chrome inside the image's fence (run.ts). It may write one folder of its own, never the
// tasks' folders: a page that broke out could leave files there that an agent then runs. Ducter moves each
// finished download into the task's folder itself, and what drives Chrome sees the path it asked for.
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, chmodSync } from "node:fs";
import { extname, join } from "node:path";
import type { CdpConn, CdpEvent } from "./cdp.ts";

/** A name for a file in the task's folder, from what a page said: one plain name, never a path or a hidden file. */
export function downloadName(said: unknown): string {
  const name = String(said ?? "").split(/[/\\]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, "").replace(/^\.+/, "").trim().slice(-160);
  return name || "download";
}

function freeName(dir: string, name: string): string {
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let to = join(dir, name);
  for (let i = 1; existsSync(to); i++) to = join(dir, `${stem} (${i})${ext}`);
  return to;
}

/** Moves one finished download; its new place, or undefined when it isn't a plain file. */
export function takeDownload(from: string, dir: string, name: string): string | undefined {
  mkdirSync(dir, { recursive: true });
  const to = freeName(dir, name);
  try {
    renameSync(from, to); // the name itself moves: a link is moved, never followed, and seen below
    if (lstatSync(to).isFile()) return chmodSync(to, 0o644), to;
    rmSync(to, { recursive: true, force: true });
  } catch {
    /* gone, or not there */
  }
  return undefined;
}

/** The connection to a fenced Chrome that saves into `mine`: its download words, as if it saved where it was told. */
export function movedDownloads(cdp: CdpConn, mine: string): CdpConn {
  mkdirSync(mine, { recursive: true, mode: 0o700 });
  for (const n of readdirSync(mine)) rmSync(join(mine, n), { recursive: true, force: true }); // an earlier Chrome's leftovers
  let dir: string | undefined;
  const names = new Map<string, { name: string; dir: string }>();
  const done = new Map<string, CdpEvent>();
  const seen = (e: CdpEvent): CdpEvent => {
    const guid = String(e.params?.guid ?? "");
    if (/^(Page|Browser)\.downloadWillBegin$/.test(e.method) && dir && !names.has(guid)) names.set(guid, { name: downloadName(e.params.suggestedFilename), dir });
    if (e.method !== "Browser.downloadProgress" || (e.params?.state !== "completed" && e.params?.state !== "canceled")) return e;
    const had = done.get(guid);
    if (had) return had;
    const to = names.get(guid);
    names.delete(guid);
    const at = to && e.params.state === "completed" && /^[A-Za-z0-9-]{1,64}$/.test(guid) ? takeDownload(join(mine, guid), to.dir, to.name) : undefined;
    const { filePath: _, ...rest } = e.params;
    const out = { ...e, params: at ? { ...rest, filePath: at } : { ...rest, state: "canceled" } };
    done.set(guid, out);
    return out;
  };
  const listeners = new Set<(e: CdpEvent) => void>();
  cdp.on((e) => {
    const x = seen(e);
    for (const fn of listeners) fn(x);
  });
  return {
    ...cdp,
    send(method, params = {}, sessionId, ms) {
      const p = params as { downloadPath?: unknown };
      if (!/^(Browser|Page)\.setDownloadBehavior$/.test(method) || typeof p.downloadPath !== "string") return cdp.send(method, params, sessionId, ms);
      dir = p.downloadPath;
      return cdp.send("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: mine, eventsEnabled: true }, undefined, ms);
    },
    on: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
  };
}
