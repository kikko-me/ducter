// D1180: a file's look (file-look.ts), made once on the home and kept in <dataDir>/media/looks/<id>.json.
//
// A page is drawn by the home's own Chrome (the one a made app is checked with, app-check.ts), once,
// for a couple of seconds: the same bytes, policy and sandbox the viewer's frame gets, served to that
// browser alone under a made-up name, every other address unreachable (so a page can neither load
// anything nor look at this computer's own ports). Its picture is kept as a small WebP like any other. One page at a time; not while a
// server is short of memory. With no browser, or a page that draws nothing, its words stand in, and the
// picture is tried again after the next start. A change and an archive are read, never run.
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromeRun } from "./browser/run.ts";
import { diffLook, LOOK_FILES, lookKind, pageDoc, pageHeaders, pageWords, type FileLook, type MediaRef } from "@ducter/protocol";

/** The page as a card shows it: a laptop's width, its top, at twice the card's own size. */
export const LOOK_VIEW = { width: 1000, height: 620, scale: 0.72 };
const TEXT_MAX = 8 * 1024 * 1024;
const ZIP_TAIL = 1024 * 1024;
/** A server with less than this free draws no page. */
const MEM_MIN = 700 * 1024 * 1024;
const HOST = "page.ducter";

export interface LookOptions {
  dir: string;
  chrome?: () => string | undefined;
  put(bytes: Uint8Array): MediaRef;
  get(id: string): MediaRef | undefined;
  /** Memory free now, in bytes; undefined where it isn't known. */
  memFree?: () => number | undefined;
  shoot?: typeof shootPage;
}

/** Entries of a zip, from its central directory at the end of the file; undefined when it can't be read. */
export function zipLook(tail: Uint8Array): Extract<FileLook, { kind: "archive" }> | undefined {
  const v = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let end = -1;
  for (let i = tail.length - 22; i >= 0 && i > tail.length - 22 - 65_536; i--)
    if (v.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) return undefined;
  const size = v.getUint32(end + 12, true);
  let at = end - size;
  if (at < 0) return undefined;
  const files: { path: string; bytes: number }[] = [];
  let n = 0;
  while (at + 46 <= end && v.getUint32(at, true) === 0x02014b50) {
    const len = v.getUint16(at + 28, true);
    const path = new TextDecoder().decode(tail.subarray(at + 46, at + 46 + len));
    if (path && !path.endsWith("/") && !/(^|\/)(__MACOSX\/|\.DS_Store$)/.test(path)) {
      n++;
      if (files.length < LOOK_FILES) files.push({ path, bytes: v.getUint32(at + 24, true) });
    }
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return n ? { kind: "archive", files, n } : undefined;
}

/** A page's picture by a headless Chrome that can reach that page and nothing else. */
export async function shootPage(chrome: string, html: Uint8Array, ms = 20_000): Promise<Uint8Array | undefined> {
  const dir = mkdtempSync(join(tmpdir(), "ducter-page-look-"));
  const headers = pageHeaders();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (req) => (new URL(req.url).pathname === "/" ? new Response(new Uint8Array(pageDoc(html)), { headers }) : new Response(null, { status: 404 })),
  });
  try {
    const shot = join(dir, "page.webp");
    const { width, height, scale } = LOOK_VIEW;
    const args = [
      "--headless=new", "--use-mock-keychain", "--disable-gpu", "--disable-extensions", "--disable-crash-reporter", "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
      "--hide-scrollbars", "--mute-audio", "--no-proxy-server", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      `--host-resolver-rules=MAP ${HOST}:80 127.0.0.1:${server.port}, MAP * ~NOTFOUND`,
      `--user-data-dir=${join(dir, "profile")}`, `--window-size=${width},${height}`, `--force-device-scale-factor=${scale}`,
      "--virtual-time-budget=3000", `--screenshot=${shot}`, `http://${HOST}/`,
    ];
    const run = chromeRun(chrome, args, { root: process.platform === "linux" && process.getuid?.() === 0, write: [dir] });
    const p = Bun.spawn(run.argv, { ...(run.env ? { env: run.env } : {}), stdout: "ignore", stderr: "ignore", stdin: "ignore" });
    const timer = setTimeout(() => p.kill("SIGKILL"), ms);
    await p.exited;
    clearTimeout(timer);
    const out = new Uint8Array(readFileSync(shot));
    // A page that drew one flat colour is nothing to show (this size is a few hundred bytes as WebP).
    return out.length > 1200 ? out : undefined;
  } catch {
    return undefined;
  } finally {
    void server.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Linux says what a new program can have; elsewhere the system makes room itself. */
function linuxFree(): number | undefined {
  if (process.platform !== "linux") return undefined;
  try {
    const m = /^MemAvailable:\s+(\d+) kB/m.exec(readFileSync("/proc/meminfo", "utf8"));
    return m ? Number(m[1]) * 1024 : undefined;
  } catch {
    return undefined;
  }
}

type Kept = { kind: "page"; pic?: string; title?: string; lines?: string[] } | Exclude<FileLook, { kind: "page" }>;

export function createLooks(o: LookOptions) {
  const at = (id: string) => join(o.dir, "looks", `${id}.json`);
  const doing = new Map<string, Promise<Kept>>();
  /** Pages whose picture didn't come this run: their words, without another try. */
  const tried = new Map<string, Kept>();
  let line: Promise<unknown> = Promise.resolve();
  const free = o.memFree ?? linuxFree;

  const read = (id: string): Kept | undefined => {
    try {
      const k = JSON.parse(readFileSync(at(id), "utf8")) as Kept;
      return k.kind === "page" && (!k.pic || !o.get(k.pic)) ? undefined : k;
    } catch {
      return undefined;
    }
  };
  const keep = (id: string, k: Kept) => {
    try {
      mkdirSync(join(o.dir, "looks"), { recursive: true, mode: 0o700 });
      const tmp = `${at(id)}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(k), { mode: 0o600 });
      renameSync(tmp, at(id));
    } catch {}
    return k;
  };

  async function make(m: MediaRef, file: string): Promise<Kept> {
    const f = Bun.file(file);
    switch (lookKind(m)) {
      case "changes":
        return keep(m.id, (f.size <= TEXT_MAX && diffLook(await f.text())) || { kind: "none" });
      case "archive":
        return keep(m.id, zipLook(new Uint8Array(await f.slice(Math.max(0, f.size - ZIP_TAIL)).arrayBuffer())) ?? { kind: "none" });
      case "page": {
        const html = new Uint8Array(await f.arrayBuffer());
        const chrome = o.chrome?.();
        const room = free();
        if (chrome && (room === undefined || room >= MEM_MIN)) {
          const turn = line.then(() => (o.shoot ?? shootPage)(chrome, html));
          line = turn.catch(() => {});
          const pic = await turn.catch(() => undefined);
          if (pic) return keep(m.id, { kind: "page", pic: o.put(pic).id });
        }
        const w: Kept = { kind: "page", ...pageWords(new TextDecoder().decode(html.subarray(0, TEXT_MAX))) };
        // Short of memory passes; a page that can't be drawn doesn't, this run.
        if (room === undefined || room >= MEM_MIN) tried.set(m.id, w);
        return w;
      }
    }
    return { kind: "none" };
  }

  return {
    async look(m: MediaRef, file: string): Promise<FileLook> {
      if (!lookKind(m)) return { kind: "none" };
      let p = doing.get(m.id);
      if (!p) {
        const kept = read(m.id) ?? tried.get(m.id);
        p = kept ? Promise.resolve(kept) : make(m, file).finally(() => doing.delete(m.id));
        if (!kept) doing.set(m.id, p);
      }
      const k = await p;
      if (k.kind !== "page") return k;
      const { pic, ...rest } = k;
      const ref = pic ? o.get(pic) : undefined;
      return { ...rest, ...(ref ? { pic: { id: ref.id, type: ref.type, bytes: ref.bytes, ...(ref.w && ref.h ? { w: ref.w, h: ref.h } : {}), k: ref.k } } : {}) };
    },
  };
}
