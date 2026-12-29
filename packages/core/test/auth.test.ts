import { ensureLocalKey, localHeaders, useLocalKey } from "@ducter/protocol/src/local-key.ts";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
// Pairing codes, device tokens, and the gate in front of core's routes. No model calls.
import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CODE_ALPHABET, createGate, isLocalRequest, normalizeCode, openDeviceAuth, rateKey, unjoinedName, type DeviceAuth } from "../src/auth.ts";
import { startCore, type Core } from "../src/core.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const s of stops.reverse()) await s();
  stops = [];
});

function auth(now?: () => number): { a: DeviceAuth; dir: string } {
  const t = tempDir();
  const a = openDeviceAuth(t.dir, { now });
  stops.push(t.cleanup, () => a.close());
  return { a, dir: t.dir };
}

describe("a handheld's shape (D263)", () => {
  test("kept across a reopen, changed only to a known shape", () => {
    const { a, dir } = auth();
    const r = a.redeem(a.createCode().code, { name: "iPad · Ducter", platform: "ios-app" });
    if ("error" in r) throw new Error(r.error);
    expect(a.list()[0]!.shape).toBeUndefined();
    expect(a.setShape!(r.device.id, "tablet")).toBe(true);
    expect(a.setShape!(r.device.id, "tablet")).toBe(false); // nothing changed
    expect(a.setShape!(r.device.id, "round" as any)).toBe(false);
    a.close();
    const b = openDeviceAuth(dir);
    stops.push(() => b.close());
    expect(b.list()[0]).toMatchObject({ name: "iPad", shape: "tablet" }); // renamed once on reopen (D291)
  });
});

describe("device names without joins (D291)", () => {
  test("old joined names are renamed once, keep resolving, and a person's own name stays", () => {
    expect(unjoinedName("iPad · Ducter")).toBe("iPad");
    expect(unjoinedName("iPhone · Safari")).toBe("iPhone");
    expect(unjoinedName("iPhone · Safari · 2")).toBe("iPhone 2");
    expect(unjoinedName("Lima box · 2")).toBe("Lima box 2");
    expect(unjoinedName("Work · Home")).toBe("Work · Home");
    expect(unjoinedName("iPhone")).toBe("iPhone");
    const { a, dir } = auth();
    const pair = (name: string, platform: string) => {
      const r = a.redeem(a.createCode().code, { name, platform });
      if ("error" in r) throw new Error(r.error);
      return r.device.id;
    };
    const ipad = pair("iPad · Ducter", "ios-app");
    pair("iPhone", "ios-safari");
    const phone = pair("iPhone · Safari", "ios");
    const old = pair("Android phone · Ducter", "android"); // before D178 said "-app"
    pair("Work · Home", "web");
    a.close();
    const b = openDeviceAuth(dir);
    stops.push(() => b.close());
    const byId = new Map(b.list().map((d) => [d.id, d]));
    expect(byId.get(ipad)!.name).toBe("iPad");
    expect(byId.get(phone)!.name).toBe("iPhone 2"); // "iPhone" was taken
    expect(byId.get(old)).toMatchObject({ name: "Android phone", platform: "android-app" });
    expect(b.list().some((d) => d.name === "Work · Home")).toBe(true);
    expect(b.formerly("iPad · Ducter")?.id).toBe(ipad);
    // A new pair of the same model gets a number, never " · 2".
    const r = b.redeem(b.createCode().code, { name: "iPad", platform: "ios-app" });
    if ("error" in r) throw new Error(r.error);
    expect(r.device.name).toBe("iPad 2");
  });
});

describe("computer names without a DNS domain (D310)", () => {
  test("a host name paired before D310 is renamed once, keeps resolving, and a later choice stays", () => {
    const { a, dir } = auth();
    const pair = (name: string, info: { role?: "worker"; form?: "cli"; computer?: string } = {}) => {
      const r = a.redeem(a.createCode().code, { name, platform: "darwin-arm64", ...info });
      if ("error" in r) throw new Error(r.error);
      return r.device.id;
    };
    const worker = pair("box", { role: "worker", computer: "box" });
    const cli = pair("CLI on box", { form: "cli", computer: "box" });
    const taken = pair("Mac", { role: "worker", computer: "Mac" });
    const other = pair("hel2", { role: "worker", computer: "hel2" });
    const phone = pair("iPhone");
    a.close();
    // What a home from before D310 stored: the host name with the network's domain.
    const db = new Database(join(dir, "devices.db"));
    db.run("UPDATE devices SET name = 'Mac.lan', computer = 'Mac.lan' WHERE id = ?", [worker]);
    db.run("UPDATE devices SET name = 'CLI on Mac.lan', computer = 'Mac.lan' WHERE id = ?", [cli]);
    db.run("UPDATE devices SET name = 'hel.example.com', computer = 'hel.example.com' WHERE id = ?", [other]);
    db.exec("PRAGMA user_version = 0");
    db.close();
    const b = openDeviceAuth(dir);
    stops.push(() => b.close());
    const byId = new Map(b.list().map((d) => [d.id, d]));
    expect(byId.get(worker)).toMatchObject({ name: "Mac 2", computer: "Mac" }); // "Mac" was taken
    expect(byId.get(taken)!.name).toBe("Mac");
    expect(byId.get(cli)).toMatchObject({ name: "CLI on Mac", computer: "Mac" });
    expect(byId.get(other)).toMatchObject({ name: "hel", computer: "hel" });
    expect(byId.get(phone)!.name).toBe("iPhone");
    expect(b.formerly("Mac.lan")?.id).toBe(worker); // a task placed by the old name still finds it
    expect(b.formerly("hel.example.com")?.id).toBe(other);
    // Once: a name the person chooses later, dotted or not, is theirs.
    const r = b.rename(other, "hel.example.com");
    if ("error" in r) throw new Error(r.error);
    b.close();
    const c = openDeviceAuth(dir);
    stops.push(() => c.close());
    expect(c.list().find((d) => d.id === other)!.name).toBe("hel.example.com");
    // A computer from an older Ducter pairing now: its name loses the domain as it pairs.
    const n = c.redeem(c.createCode().code, { name: "studio.lan", platform: "darwin", role: "worker", computer: "studio.lan" });
    if ("error" in n) throw new Error(n.error);
    expect(n.device).toMatchObject({ name: "studio", computer: "studio" });
  });
});

describe("pairing codes and device tokens", () => {
  test("a code is 8 unambiguous characters, works once, and yields a token that verifies", () => {
    const { a } = auth();
    const { code } = a.createCode();
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    for (const ch of normalizeCode(code)) expect(CODE_ALPHABET).toContain(ch);
    const r = a.redeem(code.toLowerCase().replace("-", " "), { name: "MacBook Pro", platform: "darwin" });
    if ("error" in r) throw new Error(r.error);
    expect(r.token).toMatch(/^dvc\.[0-9a-f]{10}\.[A-Za-z0-9_-]{43}$/);
    expect(a.verify(r.token)).toMatchObject({ name: "MacBook Pro", kind: "client", platform: "darwin" });
    expect(a.redeem(code, { name: "again" })).toEqual({ error: "invalid" });
    expect(a.verify(r.token.slice(0, -1) + (r.token.endsWith("A") ? "B" : "A"))).toBeUndefined();
    expect(a.verify("dtk.partner.sig")).toBeUndefined();
  });

  test("codes expire after 10 minutes", () => {
    let t = 1_000_000;
    const { a } = auth(() => t);
    const { code, expiresAt } = a.createCode();
    expect(expiresAt - t).toBe(10 * 60_000);
    t += 10 * 60_000 + 1;
    expect(a.redeem(code, { name: "late" })).toEqual({ error: "expired" });
    expect(a.list()).toEqual([]);
  });

  test("only hashes are stored: neither the code nor the token is on disk, and the file is 0600", () => {
    const { a, dir } = auth();
    const { code } = a.createCode();
    const r = a.redeem(code, { name: "phone" }) as { token: string };
    const { code: pending } = a.createCode();
    a.close();
    const bytes = ["devices.db", "devices.db-wal"].map((f) => {
      try {
        return readFileSync(join(dir, f)).toString("latin1");
      } catch {
        return "";
      }
    }).join("");
    expect(bytes).not.toContain(r.token.split(".")[2]!);
    expect(bytes).not.toContain(normalizeCode(pending));
    expect(statSync(join(dir, "devices.db")).mode & 0o777).toBe(0o600);
  });

  test("wrong codes are rate limited per caller; a flood voids every pending code", () => {
    const { a } = auth();
    const { code } = a.createCode();
    for (let i = 0; i < 10; i++) expect(a.redeem("AAAA-AAAA", { name: "x" }, "1.2.3.4")).toEqual({ error: "invalid" });
    expect(a.redeem(code, { name: "x" }, "1.2.3.4")).toEqual({ error: "locked" });
    // Another caller can still pair with the right code.
    expect("token" in a.redeem(code, { name: "mine" }, "5.6.7.8")).toBe(true);

    const { code: c2 } = a.createCode();
    for (let i = 0; i < 30; i++) a.redeem("BBBB-BBBB", { name: "x" }, `10.0.0.${i}`);
    expect(a.pendingCodes()).toBe(0);
    expect(a.redeem(c2, { name: "x" }, "9.9.9.9")).toEqual({ error: "invalid" });
  });

  test("devices are listed and revoked by id or unique name; a revoked token stops working", () => {
    const { a } = auth();
    const pair = (name: string) => a.redeem(a.createCode().code, { name }) as { token: string; device: { id: string } };
    const mac = pair("mac");
    const p1 = pair("phone");
    const p2 = pair("phone");
    // D155: a second default name of the same kind gets " 2" (D291); a worker may share a client's.
    expect(a.list().map((d) => d.name)).toEqual(["mac", "phone", "phone 2"]);
    const w = a.redeem(a.createCode().code, { name: "mac", role: "worker" }) as { device: { id: string } };
    expect(a.revoke("mac")).toEqual([]); // ambiguous name: nothing revoked
    expect(a.revoke(w.device.id)).toHaveLength(1);
    expect(a.revoke(p1.device.id).map((d) => d.id)).toEqual([p1.device.id]);
    expect(a.verify(p1.token)).toBeUndefined();
    expect(a.verify(p2.token)).toBeDefined();
    expect(a.revoke("mac")).toHaveLength(1);
    expect(a.verify(mac.token)).toBeUndefined();
    expect(a.list().map((d) => d.id)).toEqual([p2.device.id]);
    expect(a.list({ all: true })).toHaveLength(4);
  });

  test("a second handle on the same file (the CLI) sees codes and revocations at once", () => {
    const { a, dir } = auth();
    const cli = openDeviceAuth(dir);
    stops.push(() => cli.close());
    const { code } = cli.createCode();
    const r = a.redeem(code, { name: "mac" }) as { token: string; device: { id: string } };
    expect(cli.list().map((d) => d.name)).toEqual(["mac"]);
    cli.revoke(r.device.id);
    expect(a.verify(r.token)).toBeUndefined();
  });
});

describe("one code for every kind of device (D83)", () => {
  test("a code carries no kind: the same kind of code joins an app or a computer, as the device asks", () => {
    const { a } = auth();
    const app = a.redeem(a.createCode().code, { name: "iPhone" }) as { token: string };
    const asked = a.redeem(a.createCode().code, { name: "MacBook", role: "client" }) as { token: string };
    const box = a.redeem(a.createCode().code, { name: "vps-2", platform: "linux-arm64", role: "worker" }) as { token: string };
    expect(a.verify(app.token)?.kind).toBe("client"); // no role: web, iOS and the desktop are unchanged
    expect(a.verify(asked.token)?.kind).toBe("client");
    expect(a.verify(box.token)).toMatchObject({ kind: "worker", name: "vps-2", platform: "linux-arm64" });
  });

  test("a code fixed to a kind (ducter pair --worker, or one made before D83) keeps it, whatever the device asks", () => {
    const { a } = auth();
    const w = a.redeem(a.createCode({ kind: "worker" }).code, { name: "old-worker" }) as { token: string };
    const c = a.redeem(a.createCode({ kind: "client" }).code, { name: "sly", role: "worker" }) as { token: string };
    expect(a.verify(w.token)?.kind).toBe("worker");
    expect(a.verify(c.token)?.kind).toBe("client");
  });

  test("works once across roles: a code an app used can't then join a computer, nor the other way round", () => {
    const { a } = auth();
    const c1 = a.createCode().code;
    expect("token" in a.redeem(c1, { name: "phone" })).toBe(true);
    expect(a.redeem(c1, { name: "vps-2", role: "worker" })).toEqual({ error: "invalid" });
    const c2 = a.createCode().code;
    expect("token" in a.redeem(c2, { name: "vps-2", role: "worker" })).toBe(true);
    expect(a.redeem(c2, { name: "phone" })).toEqual({ error: "invalid" });
    expect(a.list().map((d) => [d.name, d.kind])).toEqual([["phone", "client"], ["vps-2", "worker"]]);
  });

  test("expires after 10 minutes for a computer too", () => {
    let t = 5_000_000;
    const { a } = auth(() => t);
    const { code } = a.createCode();
    t += 10 * 60_000 + 1;
    expect(a.redeem(code, { name: "vps-2", role: "worker" })).toEqual({ error: "expired" });
    expect(a.list()).toEqual([]);
  });

  test("wrong codes lock a caller out whatever role it asks for", () => {
    const { a } = auth();
    const { code } = a.createCode();
    for (let i = 0; i < 10; i++) expect(a.redeem("CCCC-CCCC", { name: "x", role: i % 2 ? "worker" : "client" }, "198.51.100.4")).toEqual({ error: "invalid" });
    expect(a.redeem(code, { name: "x", role: "worker" }, "198.51.100.4")).toEqual({ error: "locked" });
    expect(a.redeem(code, { name: "x" }, "198.51.100.4")).toEqual({ error: "locked" });
    expect("token" in a.redeem(code, { name: "mine", role: "worker" }, "198.51.100.5")).toBe(true);
  });

  test("the gate reads role from /pair and nothing else: an unknown role is an app", async () => {
    const { a } = auth();
    const gate = createGate({ auth: a });
    const pair = async (body: object) => {
      const r = await gate.check(new Request("http://d.example.com/pair", { method: "POST", body: JSON.stringify({ code: a.createCode().code, name: "n", ...body }) }), "203.0.113.7");
      if (r.pass) throw new Error("pair passed the gate");
      return a.verify(((await r.response.json()) as { token: string }).token)!.kind;
    };
    expect(await pair({})).toBe("client");
    expect(await pair({ role: "worker" })).toBe("worker");
    expect(await pair({ role: "admin" })).toBe("client");
    expect(await pair({ role: "client" })).toBe("client");
  });
});

describe("renaming a device (D84)", () => {
  test("renames by id or unique name; the old name still finds it; names stay unique among live devices", () => {
    const { a } = auth();
    const w = a.redeem(a.createCode().code, { name: "ip-172-31-4-9", role: "worker" }) as { token: string; device: { id: string } };
    a.redeem(a.createCode().code, { name: "iPhone" });
    const r = a.rename(w.device.id, "  Build\nbox  ");
    expect(r).toMatchObject({ device: { id: w.device.id, name: "Build box", kind: "worker" } });
    expect(a.verify(w.token)?.name).toBe("Build box");
    expect(a.formerly("ip-172-31-4-9")?.id).toBe(w.device.id);
    expect(a.rename("Build box", "iPhone")).toEqual({ error: "name_taken" });
    expect(a.rename("Build box", "  ")).toEqual({ error: "empty" });
    expect(a.rename("nobody", "x")).toEqual({ error: "unknown_device" });
    expect(a.rename("Build box", "Build box")).toMatchObject({ device: { name: "Build box" } });
    // Back to an old name: it is its own name again, not a former one.
    a.rename("Build box", "ip-172-31-4-9");
    expect(a.formerly("ip-172-31-4-9")).toBeUndefined();
    expect(a.formerly("Build box")?.id).toBe(w.device.id);
  });
});

describe("isLocalRequest", () => {
  const req = (host: string, headers: Record<string, string> = {}) => new Request(`http://${host}/ws`, { headers: { host, ...headers } });
  test.each([
    ["127.0.0.1", "127.0.0.1:7777", {}, true],
    ["::1", "localhost:7420", {}, true],
    ["::ffff:127.0.0.1", "[::1]:7777", {}, true],
    ["192.168.1.5", "127.0.0.1:7777", {}, false], // a LAN peer
    ["127.0.0.1", "ducter.example.com", {}, false], // a reverse proxy passing the Host through
    ["127.0.0.1", "127.0.0.1:7777", { "x-forwarded-for": "8.8.8.8" }, false], // Caddy's default
    ["127.0.0.1", "127.0.0.1:7777", { "cf-connecting-ip": "8.8.8.8" }, false], // cloudflared
    ["127.0.0.1", "127.0.0.1:7777", { forwarded: "for=8.8.8.8" }, false],
    ["127.0.0.1", "127.0.0.1:7777", { "X-Forwarded-Proto": "https" }, false], // a proxy that only says the scheme
    ["127.0.0.1", "127.0.0.1:7777", { "true-client-ip": "8.8.8.8" }, false],
    // tailscale serve (D265): the tailnet name as Host, X-Forwarded-*, and the user's login
    ["127.0.0.1", "hel.tail1234.ts.net", { "x-forwarded-for": "100.64.0.7", "x-forwarded-host": "hel.tail1234.ts.net", "x-forwarded-proto": "https", "tailscale-user-login": "alice@example.com" }, false],
    ["127.0.0.1", "127.0.0.1:7777", { "Tailscale-User-Login": "alice@example.com" }, false], // the identity header alone
  ] as const)("%s Host %s %j → %p", (ip, host, headers, want) => {
    expect(isLocalRequest(req(host, headers as Record<string, string>), ip)).toBe(want);
  });
});

describe("pairing rate-limit key", () => {
  const req = (xff?: string) => new Request("http://d.example.com/pair", { method: "POST", headers: xff ? { "x-forwarded-for": xff } : {} });
  test("a direct caller (public bind) can't pick its key with X-Forwarded-For", () => {
    expect(rateKey(req("10.9.9.9"), "203.0.113.7")).toBe("203.0.113.7");
  });
  test("behind a proxy on this box, the hop the proxy saw counts, not what the client wrote", () => {
    expect(rateKey(req("1.1.1.1, 203.0.113.7"), "127.0.0.1")).toBe("203.0.113.7"); // nginx appends
    expect(rateKey(req("203.0.113.7"), "::1")).toBe("203.0.113.7"); // Caddy replaces
    expect(rateKey(req(), "127.0.0.1")).toBe("127.0.0.1");
  });
  test("made-up addresses on a public bind all count against one caller and lock it", async () => {
    const { a } = auth();
    const gate = createGate({ auth: a });
    const { code } = a.createCode();
    let last = 0;
    for (let i = 0; i < 11; i++) {
      const r = await gate.check(
        new Request("http://d.example.com/pair", { method: "POST", headers: { host: "d.example.com", "x-forwarded-for": `10.0.0.${i}` }, body: JSON.stringify({ code: "AAAA-AAAA", name: "x" }) }),
        "203.0.113.7",
      );
      last = (r as { response: Response }).response.status;
    }
    expect(last).toBe(429);
    expect(a.pendingCodes()).toBe(1); // the user's own code is still good
    void code;
  });
});

test("device names lose control characters (they are printed in terminals and shown to the partner)", () => {
  const { a } = auth();
  const r = a.redeem(a.createCode().code, { name: "evil\u001b[2J\u001b]0;pwn\u0007\nname‮", platform: "linux\r\n" }) as { device: { name: string; platform: string } };
  expect(r.device.name).toBe("evil [2J ]0;pwn name");
  expect(r.device.platform).toBe("linux");
});

describe("gate on a real server", () => {
  function boot(): Core {
    const t = tempDir();
    const core = startCore({ dataDir: t.dir, port: 0, batchMs: 5 });
    stops.push(t.cleanup, () => core.stop());
    return core;
  }
  // A reverse proxy on the same box: loopback peer, but X-Forwarded-For says it's relayed.
  const REMOTE = { "x-forwarded-for": "203.0.113.9" };

  async function wsOpen(url: string, headers: Record<string, string>): Promise<{ ok: boolean; welcome?: any; ws?: WebSocket }> {
    return new Promise((resolve) => {
      const ws = new WebSocket(url, { headers } as any);
      const timer = setTimeout(() => resolve({ ok: false }), 2000);
      ws.onopen = () => ws.send(JSON.stringify({ t: "hello" }));
      ws.onmessage = (m) => {
        const f = JSON.parse(String(m.data));
        if (f.t === "welcome") {
          clearTimeout(timer);
          resolve({ ok: true, welcome: f, ws });
        }
      };
      ws.onerror = () => {
        clearTimeout(timer);
        resolve({ ok: false });
      };
    });
  }

  test("remote: no token → 401; pair → token → welcome; revoked → 401; local stays token-free", async () => {
    const core = boot();
    const base = `http://127.0.0.1:${core.port}`;
    expect((await fetch(`${base}/ws`, { headers: { ...REMOTE, upgrade: "websocket" } })).status).toBe(401);
    expect(await (await fetch(`${base}/health`, { headers: REMOTE })).json()).toEqual({ ok: true });
    // Locally it also says which build runs (Ducter.app restarts a background Ducter left on an old helper).
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true, headSeq: core.log.head(), build: "dev", version: DUCTER_VERSION, moving: "new" });

    const bad = await fetch(`${base}/pair`, { method: "POST", headers: REMOTE, body: JSON.stringify({ code: "AAAA-AAAA", name: "x" }) });
    expect(bad.status).toBe(401);

    const { code } = core.devices.createCode();
    const res = await fetch(`${base}/pair`, { method: "POST", headers: REMOTE, body: JSON.stringify({ code, name: "MacBook", platform: "darwin" }) });
    expect(res.status).toBe(200);
    const paired: any = await res.json();
    expect(paired).toMatchObject({ name: "MacBook", personaName: "Ducter" });

    // With the token, a foreign Origin is fine (tokens don't ride along ambiently like cookies).
    const ok = await wsOpen(core.url, { ...REMOTE, authorization: `Bearer ${paired.token}`, origin: "https://ducter.example.com" });
    expect(ok.ok).toBe(true);
    expect(ok.welcome.personaName).toBe("Ducter");
    ok.ws!.close();

    core.devices.revoke(paired.deviceId);
    expect((await wsOpen(core.url, { ...REMOTE, authorization: `Bearer ${paired.token}` })).ok).toBe(false);

    const local = await wsOpen(core.url, {});
    expect(local.ok).toBe(true);
    local.ws!.close();
    // The local path keeps its browser-origin check.
    expect((await fetch(`${base}/ws`, { headers: { origin: "https://evil.example", upgrade: "websocket" } })).status).toBe(403);
  });

  test("remote /mcp needs a device token beside its role token", async () => {
    const core = boot();
    const url = `http://127.0.0.1:${core.port}/mcp`;
    const role = core.mcp.configFor("partner").headers!;
    const rpc = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };
    const post = (headers: Record<string, string>) =>
      fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify(rpc) });
    expect((await post({ ...REMOTE, ...role })).status).toBe(401);
    const r = core.devices.redeem(core.devices.createCode({ kind: "worker" }).code, { name: "vps-2" }) as { token: string };
    expect((await post({ ...REMOTE, ...role, "x-ducter-device": r.token })).status).not.toBe(401);
    expect((await post({ ...REMOTE, authorization: `Bearer ${r.token}` })).status).toBe(401); // a device token is not a role token
    expect((await post(role)).status).not.toBe(401); // local harness, as today
  });

  test("in the container image /mcp answers a caller on this machine only by its own key: none, a wrong one, or the port's own is refused", async () => {
    const core = boot();
    useLocalKey(core.dataDir, true);
    try {
      ensureLocalKey(core.dataDir);
      const role = core.mcp.configFor("partner").headers!.Authorization!;
      const post = async (headers: Record<string, string>) => {
        const r = await fetch(`http://127.0.0.1:${core.port}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
        return { status: r.status, tools: (await r.text()).includes('"tools"') };
      };
      const no = { status: 401, tools: false };
      expect(await post({})).toEqual(no);
      expect(await post({ authorization: "Bearer not-a-real-key" })).toEqual(no);
      expect(await post({ authorization: role.slice(0, -1) + (role.endsWith("A") ? "B" : "A") })).toEqual(no);
      expect(await post(localHeaders())).toEqual(no); // the command line's key opens the port, not the tools
      expect(await post({ authorization: role })).toEqual({ status: 200, tools: true });
      expect((await fetch(`http://127.0.0.1:${core.port}/devices/online`, { headers: { authorization: role } })).status).toBe(401); // nor the tools' key the port
    } finally {
      useLocalKey(undefined);
    }
  });

  test("createGate honours trustLoopback: false (every caller needs a token)", async () => {
    const { a } = auth();
    const gate = createGate({ auth: a, trustLoopback: false });
    const r = await gate.check(new Request("http://127.0.0.1:7777/ws", { headers: { host: "127.0.0.1:7777" } }), "127.0.0.1");
    expect(r.pass).toBe(false);
  });
});

describe("one command line per computer (D1139)", () => {
  const ana = "Ana’s MacBook Pro";
  test("the ones a slow home left behind go once; one still used, another computer's and the app stay", () => {
    let t = 1_000_000;
    const { a, dir } = auth(() => t);
    const pair = (name: string, info: { role?: "worker"; form?: "cli" | "app"; computer?: string }) => {
      t += 60_000;
      const r = a.redeem(a.createCode().code, { name, platform: "darwin", ...info });
      if ("error" in r) throw new Error(r.error);
      return { id: r.device.id, token: r.token };
    };
    const use = (token: string) => ((t += 3_600_000), a.verify(token));
    const app = pair(ana, { form: "app", computer: ana });
    const legacy = pair("CLI on Anas-MacBook-Pro", {});
    const first = pair(`CLI on ${ana}`, { form: "cli", computer: ana });
    use(first.token);
    const never = pair(`CLI on ${ana}`, { form: "cli", computer: ana });
    const twin = pair(`CLI on ${ana}`, { form: "cli", computer: ana });
    const ben = pair("CLI on Ben’s MacBook Pro", { form: "cli", computer: "Ben’s MacBook Pro" });
    const last = pair(`CLI on ${ana}`, { form: "cli", computer: ana });
    use(twin.token); // used after the last pairing: another computer with the same name
    use(last.token);
    a.close();
    const db = new Database(join(dir, "devices.db"));
    db.exec("PRAGMA user_version = 1");
    db.close();
    const b = openDeviceAuth(dir);
    stops.push(() => b.close());
    expect(b.list().map((d) => d.id).sort()).toEqual([app.id, twin.id, ben.id, last.id].sort());
    expect([legacy, first, never].map((x) => b.standing(x.token).standing)).toEqual(["revoked", "revoked", "revoked"]);
  });

  test("pairing again takes the place of the command line it names, never of an app or by a wrong secret", async () => {
    const { a } = auth();
    const gate = createGate({ auth: a });
    const pair = async (body: Record<string, unknown>) => {
      const r = await gate.check(new Request("http://d.example.com/pair", { method: "POST", body: JSON.stringify({ code: a.createCode().code, platform: "darwin", computer: ana, ...body }) }), "203.0.113.7");
      if (r.pass) throw new Error("passed");
      return (await r.response.json()) as { token: string; deviceId: string };
    };
    const app = await pair({ name: ana, form: "app" });
    const one = await pair({ name: `CLI on ${ana}`, form: "cli" });
    const two = await pair({ name: `CLI on ${ana}`, form: "cli", replaces: one.token });
    expect(a.standing(one.token).standing).toBe("revoked");
    await pair({ name: `CLI on ${ana}`, form: "cli", replaces: app.token });
    await pair({ name: `CLI on ${ana}`, form: "cli", replaces: `${two.token.slice(0, -4)}AAAA` });
    expect(a.standing(app.token).standing).toBe("live");
    expect(a.standing(two.token).standing).toBe("live");
  });
});
