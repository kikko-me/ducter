// D1210, D1211 (design/move.md §5a, design/box.md): what `ducter up` runs on the home's port while this folder may
// not be a home: it is being sent, or has let go. No Log, no partner, no pollers. It never proves the home's
// key (CHALLENGE_PATH) nor says a word on a device's standing, so no device takes it for the home or drops its
// pairing over it; a device it knows is told the new address and dials there. The move's own door is the same
// as a running Ducter's (move-door.ts). Once the new one runs, this computer does tasks for it.
import { ensureLocalKey } from "@ducter/protocol/src/local-key.ts";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CHALLENGE_PATH, kindOfUrl, normalizeBase, type ReachWay } from "@ducter/protocol/src/reach.ts";
import { stopSavedTunnel } from "./anywhere.ts";
import { createGate, isLocalRequest, openDeviceAuth, sameOriginWs, type DeviceAuth } from "./auth.ts";
import { homeIdentity } from "./home-key.ts";
import { createMoveDoor, proves } from "./move-door.ts";
import { giveRelease, incomingStand, MOVE_APP, moveStand, readAfter, readOut, writeDurable, type MoveStand } from "./move-state.ts";
import { readWays } from "./reach-book.ts";
import { writeAlive } from "./update.ts";
import { webStatic } from "./web.ts";

export interface AwayInput {
  dataDir: string;
  host: string;
  port: number;
  version: string;
  /** Each state as it is entered, for the person at the terminal. */
  entered?(stand: Exclude<MoveStand, "home">): void;
  /** How this program is started (`[execPath, …]`): a send, and this computer's tasks for the new one. */
  self?: string[];
  /** The new one's partner, as this computer knew them. */
  partner?: string;
  /** Ends what a killed worker left running (hold.ts). */
  stopSessions?(): Promise<void>;
  /** How often it looks at the folder (another command changes the state). */
  lookMs?: number;
  /** How often the release is offered until the new one has it. */
  offerMs?: number;
}

const same = (a: string, b: string) => normalizeBase(a).toLowerCase() === normalizeBase(b).toLowerCase();

/** The address a request came by, as the device knows it. */
function cameBy(req: Request): string | undefined {
  const host = req.headers.get("host");
  if (!host) return undefined;
  const https = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol).startsWith("https");
  return `${https ? "https" : "http"}://${host}`;
}

/**
 * The new home's address first, then what may still lead to it (a domain or a tunnel once it points
 * there). The apps follow only among two ways or more (follow.go, Store.swift, MainActivity.kt), so the
 * one the device came by is always named too; it proves nothing, so none stays on it.
 */
export function waysOn(dataDir: string, to: ReachWay[], by?: string): ReachWay[] {
  const out = to.map((w) => ({ kind: w.kind, url: w.url, ...(w.primary ? { primary: true } : {}) }));
  const add = (w: ReachWay) => void (out.some((x) => same(x.url, w.url)) || out.push({ kind: w.kind, url: w.url }));
  for (const w of readWays(dataDir)) if (w.kind === "domain" || w.kind === "tunnel") add(w);
  if (by) add({ kind: kindOfUrl(by), url: normalizeBase(by) });
  return out;
}

const page = (to: string | undefined) => {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const said = to ? `<p>Ducter 搬到了 <a href="${esc(to)}/app">${esc(to)}</a></p><p>Ducter has moved to <a href="${esc(to)}/app">${esc(to)}</a></p>` : "<p>Ducter 正在搬到另一台电脑，过一会儿再打开。</p><p>Ducter is moving to another computer. Open this again in a while.</p>";
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Ducter</title><body style="font:17px/1.6 system-ui;max-width:32em;margin:18vh auto;padding:0 24px">${said}`, { status: to ? 200 : 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
};

/**
 * This computer as one that does tasks for the new Ducter: an ordinary `ducter worker` in this folder, with the
 * place it was given before it was packed. Runs only while this folder is let go.
 */
function createHelper(o: AwayInput) {
  let child: ReturnType<typeof Bun.spawn> | undefined;
  let next = 0;
  let wait = 1000;
  const file = join(o.dataDir, "worker.json");
  return {
    /** Starts it, or starts it again. */
    keep(fp: string | undefined): void {
      const after = readAfter(o.dataDir);
      const out = readOut(o.dataDir);
      if (!after || !out?.taken || child || Date.now() < next || !o.self?.length) return;
      const url = out.ways[0]?.url ?? out.address;
      // The address the person typed led there from this very computer: one more way to try.
      const typed = out.ways.some((w) => same(w.url, out.address)) ? [] : [{ kind: kindOfUrl(out.address), url: out.address }];
      const ways = { ways: [...out.ways, ...typed] };
      if (after.app && !existsSync(join(o.dataDir, MOVE_APP)) && !after.appGiven) {
        writeDurable(join(o.dataDir, MOVE_APP), { url: `${url.replace(/^http/, "ws")}/ws`, token: after.app.token, deviceId: after.app.id, persona: o.partner ?? "Ducter", ...ways, ...(fp ? { fp } : {}) });
        writeDurable(join(o.dataDir, "move-after.json"), { ...after, appGiven: true });
      }
      writeDurable(file, { url, token: after.worker.token, deviceId: after.worker.id, persona: o.partner ?? "Ducter", name: after.name, ...ways, ...(fp ? { fp } : {}) });
      const env: Record<string, string | undefined> = { ...process.env, DUCTER_PARENT_PID: String(process.pid) };
      for (const k of ["DUCTER_PORT", "DUCTER_HOST", "DUCTER_DATA_DIR", "DUCTER_SUPERVISOR"]) delete env[k];
      const started = Date.now();
      child = Bun.spawn([...o.self, "worker", "--data-dir", o.dataDir], { env, stdin: "ignore", stdout: "ignore", stderr: "inherit" });
      void child.exited.then((code) => {
        child = undefined;
        // 3: the new one took this computer off its list. That is the person's word.
        if (code === 3) next = Infinity;
        else (wait = Date.now() - started > 60_000 ? 1000 : Math.min(wait * 2, 60_000)), (next = Date.now() + wait);
      });
    },
    async stop(): Promise<void> {
      next = Infinity;
      const c = child;
      if (!c) return;
      c.kill();
      const force = setTimeout(() => c.kill("SIGKILL"), 8000);
      await c.exited;
      clearTimeout(force);
      await o.stopSessions?.().catch(() => {});
    },
  };
}

/** Runs until this folder may be a home (true), or `stop` is called (false). Throws when the port is taken. */
export function standAway(o: AwayInput): { done: Promise<boolean>; stop(): void } {
  ensureLocalKey(o.dataDir);
  let stand: MoveStand | undefined;
  let server: ReturnType<typeof Bun.serve> | undefined;
  let auth: DeviceAuth | undefined;
  let key: { key: string; fp: string } | undefined;
  let ended = false;
  let wake = () => {};
  let finish!: (home: boolean) => void;
  const done = new Promise<boolean>((r) => (finish = r));
  const helper = createHelper(o);
  const door = createMoveDoor({
    dataDir: o.dataDir,
    version: o.version,
    host: o.host,
    port: () => server?.port ?? o.port,
    gate: () => (auth ? createGate({ auth }) : undefined),
    isNew: () => false,
    changed: () => wake(),
    self: o.self ?? [],
  });

  const newWays = (): ReachWay[] => {
    const m = stand === "gone" ? readOut(o.dataDir) : undefined;
    return m ? (m.ways.length ? m.ways : [{ kind: kindOfUrl(m.address), url: m.address }]) : [];
  };
  const later = (text = "moving\n") => new Response(text, { status: 503, headers: { "retry-after": "5", "cache-control": "no-store" } });

  async function serve(req: Request, srv: ReturnType<typeof Bun.serve>): Promise<Response | undefined> {
    const path = new URL(req.url).pathname;
    if (path === "/health") return Response.json({ ok: true, away: stand, pid: process.pid, version: o.version });
    const moving = door.handle(req, srv.requestIP(req)?.address);
    if (moving) return moving;
    if (path === CHALLENGE_PATH) return later();
    const to = newWays();
    if ((path === "/ws" || path === "/worker") && auth && key && to.length) {
      const local = path === "/ws" && isLocalRequest(req, srv.requestIP(req)?.address) && sameOriginWs(req);
      if (!local && !createGate({ auth }).deviceOf(req)) return later();
      // Not a socket: a worker asking whether its token still stands. Never a no.
      if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return later();
      const f = { t: "ways", ways: waysOn(o.dataDir, to, cameBy(req)), ...key };
      return srv.upgrade(req, { data: JSON.stringify(f) as never }) ? undefined : later();
    }
    // Ducter's own page, whose move screen asks the door: nothing else in it answers here.
    const own = path === "/app" || path.startsWith("/app/") ? await webStatic(req) : undefined;
    if (own) return own;
    if (req.method === "GET" && ["/", "/pair"].includes(path)) return page(to[0]?.url);
    return later();
  }

  const bind = () => {
    server ??= Bun.serve({
      hostname: o.host,
      port: o.port,
      idleTimeout: 120,
      fetch: (req, srv) => serve(req, srv as never),
      websocket: {
        open(w) {
          w.send(w.data as unknown as string);
          setTimeout(() => w.close(1012, "moved"), 1000); // read and kept first; then it dials again, there
        },
        message() {},
      },
    });
  };
  const close = () => {
    door.stop();
    void server?.stop(true);
    server = undefined;
    auth?.close();
    auth = undefined;
  };

  function look(): boolean {
    const now = moveStand(o.dataDir);
    if (now === "home" || incomingStand(o.dataDir) === "arrived") return false;
    if (now !== stand) {
      stand = now;
      auth ??= existsSync(join(o.dataDir, "devices.db")) ? openDeviceAuth(o.dataDir) : undefined;
      if (existsSync(join(o.dataDir, "home-key.pem"))) key = (({ key, fp }) => ({ key, fp }))(homeIdentity(o.dataDir));
      if (stand === "gone") void stopSavedTunnel(o.dataDir).catch(() => {}); // the new one runs it now
      o.entered?.(now);
    }
    bind();
    return true;
  }

  // Now, not on the first turn: a port taken by another program is the caller's to say.
  try {
    if (!look()) {
      close();
      finish(true);
      return { done, stop() {} };
    }
  } catch (e) {
    close();
    throw e;
  }
  try {
    writeAlive(o.dataDir, o.version); // an update that restarted it is healthy (update.ts)
  } catch {}
  void (async () => {
    let offered = 0;
    for (;;) {
      await new Promise<void>((r) => {
        const t = setTimeout(r, o.lookMs ?? 500);
        wake = () => (clearTimeout(t), r());
      });
      if (ended) return;
      try {
        if (!look()) break;
        if (stand !== "gone") continue;
        if (!readOut(o.dataDir)?.taken && Date.now() - offered >= (o.offerMs ?? 3000)) {
          offered = Date.now();
          await giveRelease(o.dataDir, proves(o.dataDir));
        }
        if (!ended && moveStand(o.dataDir) === "gone") helper.keep(key?.fp);
      } catch (e) {
        console.warn("[move]", (e as Error).message);
      }
    }
    // Its tasks for the other one end before this folder is a home again.
    await helper.stop();
    close();
    if (moveStand(o.dataDir) === "home") rmSync(join(o.dataDir, MOVE_APP), { force: true });
    finish(true);
  })();
  return {
    done,
    stop() {
      if (ended) return;
      ended = true;
      wake();
      close();
      void helper.stop().then(() => finish(false));
    },
  };
}
