// Updating in place (D148): versions, the release feed, the staged update (checksum, self-check,
// swap) and the restart helper's rollback, all with fakes: no network, no systemctl, no model.
// A real Linux box with systemd is the one thing these can't stand in for.
import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compareVersions } from "@ducter/protocol/src/version.ts";
import { createReleaseWatch, fetchLatest, isSecurity, whatsNew } from "../src/release.ts";
import { assetName, AWAY_MS, decideLater, finish, judgeResult, officialUrl, planFile, readPlan, readResult, realSys, rollBack, rollBackWhy, stage, sumFor, swapIn, updateHow, windowsSupervisor, writeAlive, writePlan, ARCHIVE_STALL_MS, ARCHIVE_TRIES, type DownloadOpts, type FinishPlan, type SwapFs, type UpdateSys } from "../src/update.ts";
import { downloadFile } from "../src/download.ts";

const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "ducter-upd-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

test("versions compare as semver, pre-releases before their release", () => {
  expect(compareVersions("0.0.4", "0.0.3")).toBe(1);
  expect(compareVersions("0.0.3", "0.0.10")).toBe(-1);
  expect(compareVersions("v0.1.0", "0.1.0")).toBe(0);
  expect(compareVersions("0.1.0-rc.1", "0.1.0")).toBe(-1);
  expect(compareVersions("0.1.0-rc.2", "0.1.0-rc.10")).toBe(-1);
  expect(compareVersions("garbage", "0.0.1")).toBe(-1);
});

test("what's new: each language's own short lines from the whats-new block, whole; none without it", () => {
  // The author's zh card showed "Your tasks know which computer to run on / With more than one computer (say a server and a MacBook that does tasks f…".
  const body = "**Your tasks know which computer to run on**\n- With more than one computer (say a server and a MacBook that does tasks for it), your partner picks\n";
  expect(whatsNew(body)).toEqual({}); // the English body is never the notes
  const block = body + "\n<!-- whats-new\nzh: 每个任务都说清楚在哪台电脑上做\nzh：合电脑时，一张卡片就搬好\nzh: 第三行不显示\nen: Each task says which computer it runs on\nen: " + "x".repeat(81) + "\n-->\n";
  expect(whatsNew(block)).toEqual({ zh: ["每个任务都说清楚在哪台电脑上做", "合电脑时，一张卡片就搬好"], en: ["Each task says which computer it runs on"] });
  expect(whatsNew("<!-- whats-new\nen: Only English\n-->")).toEqual({ en: ["Only English"] }); // a zh card then shows none
  expect(isSecurity("## Security\n- fix")).toBe(true);
  expect(isSecurity("- faster", "0.0.4")).toBe(false);
});

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });

describe("the release feed", () => {
  test("the API answer, drafts and pre-releases never offered, 404 is no releases", async () => {
    const rel = await fetchLatest(async () => json({ tag_name: "v0.0.4", body: "- Update in place\n<!-- whats-new\nen: Update in place\n-->", html_url: "https://github.com/wey-gu/ducter/releases/tag/v0.0.4", assets: [{ name: "SHA256SUMS.txt" }] }));
    expect(rel).toMatchObject({ version: "0.0.4", notes: { en: ["Update in place"] }, security: false, assets: ["SHA256SUMS.txt"] });
    expect(await fetchLatest(async () => json({ tag_name: "v0.0.5", prerelease: true }))).toBeUndefined();
    expect(await fetchLatest(async () => json({ message: "Not Found" }, 404))).toBeUndefined();
  });

  test("rate-limited: the releases/latest redirect names the version", async () => {
    const rel = await fetchLatest(async (url) =>
      url.includes("api.github.com") ? json({ message: "rate limit" }, 403) : new Response(null, { status: 302, headers: { location: "https://github.com/wey-gu/ducter/releases/tag/v0.0.4" } }),
    );
    expect(rel).toMatchObject({ version: "0.0.4", notes: {} });
  });

  test("offline: silent, the last answer stays; read again only after an hour", async () => {
    const dataDir = tmp();
    let now = Date.parse("2026-11-10T10:00:00Z");
    let calls = 0;
    let offline = false;
    const watch = createReleaseWatch({
      dataDir,
      timer: false,
      now: () => now,
      env: {},
      fetch: async () => {
        calls++;
        if (offline) throw new Error("ENOTFOUND");
        return json({ tag_name: "v0.0.4", body: "" });
      },
    });
    expect((await watch.check())?.version).toBe("0.0.4");
    expect(await watch.check()).toMatchObject({ version: "0.0.4" });
    expect(calls).toBe(1); // cached
    now += 30 * 60_000;
    await watch.check();
    expect(calls).toBe(1); // within the hour
    now += 31 * 60_000;
    offline = true;
    expect((await watch.check())?.version).toBe("0.0.4");
    expect(calls).toBe(3); // the API, then the redirect
    expect(watch.newer("0.0.3")).toBe(true);
    // A new process reads the cache without asking.
    const again = createReleaseWatch({ dataDir, timer: false, env: {}, fetch: async () => (calls++, json({})) });
    expect(again.latest()?.version).toBe("0.0.4");
    // DUCTER_UPDATE_CHECK=off never asks.
    const off = createReleaseWatch({ dataDir: tmp(), timer: false, env: { DUCTER_UPDATE_CHECK: "off" }, fetch: async () => (calls++, json({})) });
    expect(await off.check(true)).toBeUndefined();
    expect(calls).toBe(3);
  });
});

test("only GitHub's own hosts over HTTPS; SHA256SUMS lines; asset names; how each build updates", () => {
  expect(officialUrl("https://github.com/wey-gu/ducter/releases/download/v0.0.4/x.tar.gz")).toBe(true);
  expect(officialUrl("https://objects.githubusercontent.com/abc")).toBe(true);
  expect(officialUrl("http://github.com/x")).toBe(false);
  expect(officialUrl("https://github.com.evil.example/x")).toBe(false);
  expect(sumFor(`${"a".repeat(64)}  ducter-0.0.4-linux-x64.tar.gz\n${"b".repeat(64)}  other`, "ducter-0.0.4-linux-x64.tar.gz")).toBe("a".repeat(64));
  expect(assetName("0.0.4", "arm64")).toBe("ducter-0.0.4-linux-arm64.tar.gz");
  expect(assetName("0.0.4", "x64")).toBe("ducter-0.0.4-linux-x64.tar.gz");
  expect(assetName("0.0.4", "arm64", "win32")).toBe("ducter-0.0.4-windows-x64.zip"); // D690: the zip, x64 only
  expect(updateHow({ compiled: true, platform: "linux", execPath: "/home/u/.local/bin/ducter" })).toBe("self");
  expect(updateHow({ compiled: true, platform: "darwin", execPath: "/Applications/Ducter.app/Contents/Helpers/ducter" })).toBe("app");
  expect(updateHow({ compiled: false, platform: "linux", execPath: "/usr/bin/bun" })).toBe("source");
  // D690 (#280): a compiled Windows binary updates itself like a Linux one, never "source".
  expect(updateHow({ compiled: true, platform: "win32", execPath: "C:\\Users\\u\\AppData\\Local\\Programs\\Ducter\\ducter.exe" })).toBe("self");
  expect(updateHow({ compiled: true, platform: "win32", execPath: "C:\\u\\ducter.exe" })).toBe("self");
  expect(updateHow({ compiled: false, platform: "win32", execPath: "C:\\u\\bun.exe" })).toBe("source");
  // The container image is updated by a new image, never by a program that replaces itself.
  expect(updateHow({ compiled: true, platform: "linux", execPath: "/usr/local/lib/ducter/ducter", image: true })).toBe("image");
});

// ---------- a release served by a fake fetch ----------

/** A tarball like release.yml's: one folder holding a `ducter` that answers --version and doctor --json. */
async function makeRelease(version: string, o: { versionSays?: string; doctor?: string } = {}) {
  const root = tmp();
  const folder = join(root, `ducter-${version}-linux-x64`);
  mkdirSync(folder, { recursive: true });
  const script = `#!/bin/sh\ncase "$1" in\n  --version) echo "ducter ${o.versionSays ?? version} (test, single binary)";;\n  doctor) echo '${o.doctor ?? '{"ok":true,"checks":[]}'}';;\nesac\n`;
  writeFileSync(join(folder, "ducter"), script);
  chmodSync(join(folder, "ducter"), 0o755);
  const name = assetName(version, "x64");
  const tar = Bun.spawnSync(["tar", "-C", root, "-czf", join(root, name), `ducter-${version}-linux-x64`]);
  expect(tar.exitCode).toBe(0);
  const bytes = readFileSync(join(root, name));
  const sum = createHash("sha256").update(bytes).digest("hex");
  return { name, bytes, sum };
}

function sysWith(files: Record<string, Uint8Array | string>, over: Partial<UpdateSys> = {}): UpdateSys & { asked: string[] } {
  const asked: string[] = [];
  const fetch = async (url: string) => {
    asked.push(url);
    const name = url.split("/").pop()!;
    const body = files[name];
    return body === undefined ? new Response("no", { status: 404 }) : new Response(body, { headers: { "content-length": String(typeof body === "string" ? body.length : body.byteLength) } });
  };
  return {
    ...realSys,
    asked,
    fetch,
    download: (url, file, o) => downloadFile(url, file, o, fetch),
    freeBytes: () => 10e9,
    ...over,
  };
}

describe("the staged update", () => {
  test("downloads from the official release, checks the sum, unpacks, self-checks", async () => {
    const r = await makeRelease("0.0.4");
    const sys = sysWith({ "SHA256SUMS.txt": `${r.sum}  ${r.name}\n`, [r.name]: r.bytes });
    const phases: string[] = [];
    const out = await stage(sys, { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64", onPhase: (p) => phases.push(p) });
    expect(out.ok).toBe(true);
    expect(sys.asked[0]).toBe("https://github.com/wey-gu/ducter/releases/download/v0.0.4/SHA256SUMS.txt");
    expect(phases[0]).toBe("downloading");
    expect(phases.at(-1)).toBe("verifying");
  });

  test("a checksum mismatch is refused and nothing is left behind", async () => {
    const r = await makeRelease("0.0.4");
    const dataDir = tmp();
    const sys = sysWith({ "SHA256SUMS.txt": `${"0".repeat(64)}  ${r.name}\n`, [r.name]: r.bytes });
    const out = await stage(sys, { dataDir, current: "0.0.3", to: "0.0.4", arch: "x64" });
    expect(out).toMatchObject({ ok: false, reason: "checksum" });
    expect(existsSync(join(dataDir, "updates", "0.0.4"))).toBe(false);
  });

  test("refuses a downgrade without --to, low disk, a missing asset, a binary that isn't the version", async () => {
    const r = await makeRelease("0.0.4");
    const files = { "SHA256SUMS.txt": `${r.sum}  ${r.name}\n`, [r.name]: r.bytes };
    expect(await stage(sysWith(files), { dataDir: tmp(), current: "0.0.5", to: "0.0.4", arch: "x64" })).toMatchObject({ ok: false, reason: "downgrade" });
    expect((await stage(sysWith(files), { dataDir: tmp(), current: "0.0.5", to: "0.0.4", arch: "x64", explicit: true })).ok).toBe(true);
    expect(await stage(sysWith(files, { freeBytes: () => 50e6 }), { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64" })).toMatchObject({ ok: false, reason: "disk" });
    expect(await stage(sysWith({ "SHA256SUMS.txt": `${r.sum}  other\n` }), { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64" })).toMatchObject({ ok: false, reason: "no_asset" });
    const liar = await makeRelease("0.0.4", { versionSays: "0.0.2" });
    expect(await stage(sysWith({ "SHA256SUMS.txt": `${liar.sum}  ${liar.name}\n`, [liar.name]: liar.bytes }), { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64" })).toMatchObject({ ok: false, reason: "selfcheck" });
    const broken = await makeRelease("0.0.4", { doctor: "segfault" });
    expect(await stage(sysWith({ "SHA256SUMS.txt": `${broken.sum}  ${broken.name}\n`, [broken.name]: broken.bytes }), { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64" })).toMatchObject({ ok: false, reason: "selfcheck" });
  });

  test("a redirect off GitHub is refused", async () => {
    const sys: UpdateSys = { ...realSys, freeBytes: () => 10e9, fetch: async () => Object.defineProperty(new Response("x"), "url", { value: "https://evil.example/x" }) };
    expect(await stage(sys, { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64" })).toMatchObject({ ok: false });
  });
});

// D699: the release archive is limited by stalls, not a whole clock; a stalled or dropped
// transfer resumes with Range, and the checksum is taken from the file on disk afterwards.
describe("the archive download: stalls end it, a slow link finishes, a drop resumes", () => {
  const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

  /** A response body from chunks, then end, drop, or wait forever (abort ends the wait). */
  function streamBody(chunks: Uint8Array[], o: { drop?: boolean; stall?: boolean; signal?: AbortSignal } = {}): ReadableStream<Uint8Array> {
    let i = 0;
    return new ReadableStream<Uint8Array>({
      async pull(c) {
        if (i < chunks.length) {
          c.enqueue(chunks[i++]!);
          return;
        }
        if (o.drop) {
          c.error(new Error("connection dropped"));
          return;
        }
        if (o.stall) {
          await new Promise<void>((res) => {
            const stop = () => {
              try {
                c.error(new DOMException("aborted", "AbortError"));
              } catch {}
              res();
            };
            if (o.signal?.aborted) return stop();
            o.signal?.addEventListener("abort", stop, { once: true });
          });
          return;
        }
        c.close();
      },
    });
  }

  const fetcher = (f: (range: string | null, signal?: AbortSignal) => Response): typeof fetch =>
    (async (_input, init) => f(new Headers(init?.headers).get("range"), init?.signal ?? undefined)) as typeof fetch;

  test("a slow steady body (many small chunks) finishes past 10 minutes; a whole clock would cut it", async () => {
    const dir = tmp();
    const data = new Uint8Array(60_000).fill(7);
    const chunks = Array.from({ length: 12 }, (_, i) => data.subarray(i * 5_000, (i + 1) * 5_000));
    let clock = 0;
    const slow = fetcher((_range, signal) => new Response(streamBody(chunks, { signal }), { headers: { "content-length": String(data.length) } }));
    const r = await downloadFile("https://example.test/slow", join(dir, "slow.bin"), { stallMs: 5000, timeoutMs: 0, now: () => clock, onBytes: () => (clock += 60_000) }, slow);
    expect(r).toEqual({ ok: true, size: data.length });
    expect(clock).toBeGreaterThan(10 * 60_000);
    expect(sha(readFileSync(join(dir, "slow.bin")))).toBe(sha(data));
    // The mechanism still has a whole clock when one is asked for; the archive never asks.
    clock = 0;
    const cut = await downloadFile("https://example.test/slow", join(dir, "cut.bin"), { stallMs: 5000, timeoutMs: 10 * 60_000, now: () => clock, onBytes: () => (clock += 60_000) }, slow);
    expect(cut).toEqual({ ok: false, why: "timeout" });
  });

  test("a stall cuts after the stall limit, with nothing half-written", async () => {
    const dir = tmp();
    const stalled = fetcher((_range, signal) => new Response(streamBody([], { stall: true, signal }), { headers: { "content-length": "5" } }));
    const t0 = Date.now();
    const r = await downloadFile("https://example.test/stall", join(dir, "stall.bin"), { stallMs: 50, resume: false }, stalled);
    expect(r).toEqual({ ok: false, why: "stalled" });
    // The archive resumes a stall; a link that keeps stalling still ends as stalled after its tries.
    const again = await downloadFile("https://example.test/stall", join(dir, "stall2.bin"), { stallMs: 50, resume: true, tries: 2, retryMs: 0 }, stalled);
    expect(again).toEqual({ ok: false, why: "stalled" });
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(existsSync(join(dir, "stall.bin")) || existsSync(join(dir, "stall.bin.part"))).toBe(false);
    expect(existsSync(join(dir, "stall2.bin")) || existsSync(join(dir, "stall2.bin.part"))).toBe(false);
  });

  test("a drop mid-way resumes with Range and the whole-file hash matches", async () => {
    const dir = tmp();
    const file = join(dir, "resumed.bin");
    const data = new Uint8Array(20_000);
    for (let i = 0; i < data.length; i++) data[i] = i % 251;
    const half = 8_000;
    const ranges: (string | null)[] = [];
    const dropThenResume = fetcher((range, signal) => {
      ranges.push(range);
      if (!range) return new Response(streamBody([data.subarray(0, half)], { drop: true, signal }), { status: 200, headers: { "content-length": String(data.length) } });
      const start = Number(/^bytes=(\d+)-$/.exec(range)![1]);
      return new Response(streamBody([data.subarray(start)]), { status: 206, headers: { "content-range": `bytes ${start}-${data.length - 1}/${data.length}`, "content-length": String(data.length - start) } });
    });
    const r = await downloadFile("https://example.test/resume", file, { stallMs: 1000, resume: true, tries: 3, retryMs: 0 }, dropThenResume);
    expect(r).toEqual({ ok: true, size: data.length });
    expect(ranges).toEqual([null, `bytes=${half}-`]);
    expect(sha(readFileSync(file))).toBe(sha(data));
  });

  test("a server that answers 200 to a Range starts the file over cleanly", async () => {
    const dir = tmp();
    const file = join(dir, "restart.bin");
    const data = new Uint8Array(20_000).fill(9);
    const half = 7_000;
    const ranges: (string | null)[] = [];
    const ignoresRange = fetcher((range, signal) => {
      ranges.push(range);
      if (!range) return new Response(streamBody([data.subarray(0, half)], { drop: true, signal }), { status: 200, headers: { "content-length": String(data.length) } });
      // 200, not 206: the Range was ignored, so the full body must replace the partial file.
      return new Response(streamBody([data]), { status: 200, headers: { "content-length": String(data.length) } });
    });
    const r = await downloadFile("https://example.test/restart", file, { stallMs: 1000, resume: true, tries: 3, retryMs: 0 }, ignoresRange);
    expect(r).toEqual({ ok: true, size: data.length });
    expect(ranges).toEqual([null, `bytes=${half}-`]);
    expect(sha(readFileSync(file))).toBe(sha(data));
  });

  test("stage asks for the archive with no whole clock, a 2-minute stall, and resumes; the checksum still decides", async () => {
    const r = await makeRelease("0.0.4");
    const seen: DownloadOpts[] = [];
    const sys = sysWith({ "SHA256SUMS.txt": `${r.sum}  ${r.name}\n`, [r.name]: r.bytes });
    sys.download = (url, file, o = {}) => {
      seen.push(o);
      return downloadFile(url, file, o, sys.fetch as unknown as typeof fetch);
    };
    const out = await stage(sys, { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64" });
    expect(out.ok).toBe(true);
    expect(seen[0]).toMatchObject({ stallMs: ARCHIVE_STALL_MS, timeoutMs: 0, resume: true, tries: ARCHIVE_TRIES });
    // A bad sum is still refused after the file is on disk.
    const bad = sysWith({ "SHA256SUMS.txt": `${"0".repeat(64)}  ${r.name}\n`, [r.name]: r.bytes });
    expect(await stage(bad, { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64" })).toMatchObject({ ok: false, reason: "checksum" });
  });
});

describe("swap, restart, rollback", () => {
  const binDir = () => {
    const d = tmp();
    writeFileSync(join(d, "ducter"), "old");
    writeFileSync(join(d, "new"), "new");
    return d;
  };

  test("the swap keeps the old binary as ducter.prev and renames the new one in", () => {
    const d = binDir();
    const r = swapIn(join(d, "new"), join(d, "ducter"));
    expect(r.ok).toBe(true);
    expect(readFileSync(join(d, "ducter"), "utf8")).toBe("new");
    expect(readFileSync(join(d, "ducter.prev"), "utf8")).toBe("old");
    expect(rollBack(join(d, "ducter"))).toBe(true);
    expect(readFileSync(join(d, "ducter"), "utf8")).toBe("old");
    expect(readFileSync(join(d, "ducter.failed"), "utf8")).toBe("new");
  });

  /**
   * A fake systemd box: systemctl restarts "the service", which then answers /health with what's
   * on disk. upAfterMs: the new one takes that long to answer; bare: /health doesn't tell the
   * helper its version (DUCTER_LOCAL_TRUST=off), the Ducter writes alive.json instead.
   */
  function box(o: { newComesUp: boolean; upAfterMs?: number; bare?: boolean }) {
    const d = binDir();
    const dataDir = tmp();
    swapIn(join(d, "new"), join(d, "ducter"));
    let running = "0.0.3";
    let clock = Date.parse("2026-11-10T00:00:00Z");
    let upAt = 0;
    const calls: string[][] = [];
    const sys: UpdateSys = {
      ...realSys,
      now: () => clock,
      sleep: async (ms) => void (clock += ms),
      run: async (argv) => {
        calls.push(argv);
        if (argv[0] === "systemctl") {
          const onDisk = readFileSync(join(d, "ducter"), "utf8");
          running = onDisk === "new" ? (o.newComesUp ? "0.0.4" : "down") : "0.0.3";
          upAt = onDisk === "new" ? clock + (o.upAfterMs ?? 0) : clock;
        }
        return { code: 0, out: "" };
      },
      fetch: async () => {
        if (running === "down" || clock < upAt) throw new Error("ECONNREFUSED");
        if (o.bare) {
          writeAlive(dataDir, running, new Date(clock).toISOString());
          return json({ ok: true });
        }
        return json({ ok: true, version: running });
      },
    };
    const plan: FinishPlan = { dataDir, target: join(d, "ducter"), from: "0.0.3", to: "0.0.4", role: "home", port: 7777, unit: "ducter.service", restart: "systemd", startedAt: "" };
    return { d, dataDir, sys, plan, calls };
  }

  test("healthy after the restart: done, recorded for the restarted Ducter", async () => {
    const b = box({ newComesUp: true });
    const r = await finish(b.sys, b.plan, 5000);
    expect(r).toMatchObject({ ok: true, from: "0.0.3", to: "0.0.4" });
    expect(b.calls).toEqual([["systemctl", "--user", "restart", "ducter.service"]]);
    expect(readResult(b.dataDir)).toMatchObject({ ok: true, to: "0.0.4" });
  });

  test("never healthy: ducter.prev goes back, restarted again, the failure recorded with its reason", async () => {
    const b = box({ newComesUp: false });
    const r = await finish(b.sys, b.plan, 5000);
    expect(r).toMatchObject({ ok: false, rolledBack: true, reason: "health" });
    expect(readFileSync(join(b.d, "ducter"), "utf8")).toBe("old");
    expect(b.calls.filter((c) => c[0] === "systemctl").length).toBe(2);
    expect(readResult(b.dataDir)).toMatchObject({ ok: false, rolledBack: true });
  });

  test("a slow first start (90 s) is waited for: done, nothing rolled back (D167)", async () => {
    const b = box({ newComesUp: true, upAfterMs: 90_000 });
    const said: string[] = [];
    const r = await finish(b.sys, b.plan, undefined, (s) => said.push(s));
    expect(r).toMatchObject({ ok: true, to: "0.0.4" });
    expect(readFileSync(join(b.d, "ducter"), "utf8")).toBe("new");
    expect(said.length).toBeGreaterThanOrEqual(5); // it says it's still waiting, every 15 s
  });

  test("a /health that doesn't say the version: alive.json says it instead (D167)", async () => {
    const b = box({ newComesUp: true, bare: true });
    expect(await finish(b.sys, b.plan, 5000)).toMatchObject({ ok: true });
  });

  test("the old one still answering is said as such; a missing ducter.prev is said, not hidden", async () => {
    const b = box({ newComesUp: true });
    b.sys.fetch = async () => json({ ok: true, version: "0.0.3" });
    expect((await finish(b.sys, b.plan, 5000)).detail).toContain("0.0.3 answered instead of 0.0.4");
    const c = box({ newComesUp: false });
    rmSync(join(c.d, "ducter.prev"));
    const r = await finish(c.sys, c.plan, 5000);
    expect(r).toMatchObject({ ok: false, rolledBack: false });
    expect(r.detail).toContain("ducter.prev to go back to");
  });
});

// D690 (#280): a Windows worker updates itself like a Linux one: the zip, the rename-aside swap,
// and the restart through the Scheduled Task or the Run key's --keep parent.
describe("Windows: the zip, the rename-aside swap, the task and Run-key restarts (#280)", () => {
  /**
   * The disk as Windows treats a running .exe: its name may be moved, but it can't be written,
   * deleted or replaced while it runs. `locked` holds the running image's path.
   */
  function winFs(o: { disk: Record<string, string>; locked: string[]; failCopy?: boolean }) {
    const disk = new Map(Object.entries(o.disk));
    const locked = new Set(o.locked);
    const calls: string[] = [];
    const fs: SwapFs & { disk: Map<string, string>; calls: string[] } = {
      disk,
      calls,
      realpathSync: (p) => p,
      accessSync: () => {},
      copyFileSync(src, dst) {
        calls.push(`copy ${src} -> ${dst}`);
        if (o.failCopy && dst.endsWith(".ducter.new.exe")) throw new Error("ENOSPC: no space left");
        if (locked.has(dst)) throw new Error(`EACCES: ${dst} is running`);
        disk.set(dst, disk.get(src) ?? "");
      },
      chmodSync: () => {},
      rmSync(p) {
        calls.push(`rm ${p}`);
        if (locked.has(p)) throw new Error(`EACCES: ${p} is running`);
        disk.delete(p);
      },
      linkSync(a, b) {
        disk.set(b, disk.get(a) ?? "");
      },
      renameSync(a, b) {
        calls.push(`rename ${a} -> ${b}`);
        if (!disk.has(a)) throw new Error(`ENOENT: ${a}`);
        if (disk.has(b) && locked.has(b)) throw new Error(`EACCES: ${b} is running`);
        const v = disk.get(a)!;
        disk.delete(a);
        disk.set(b, v);
        // The lock belongs to the running image, not its path: it goes with the rename-aside.
        if (locked.has(a)) (locked.delete(a), locked.add(b));
      },
      existsSync: (p) => disk.has(p),
    };
    return fs;
  }

  test("stage: the Windows zip is unpacked (PowerShell), and ducter.exe is the binary", async () => {
    const zip = "PK\u0003\u0004zip";
    const sum = createHash("sha256").update(zip).digest("hex");
    const name = assetName("0.0.4", "x64", "win32");
    const sys = sysWith({ "SHA256SUMS.txt": `${sum}  ${name}\n`, [name]: zip }, {
      run: async (argv) => {
        if (argv[0] === "powershell") {
          // Expand-Archive -LiteralPath '<zip>' -DestinationPath '<dir>' -Force
          const m = /-LiteralPath '([^']+)' -DestinationPath '([^']+)'/.exec(argv[argv.length - 1]!);
          mkdirSync(join(m![2]!, "windows-x64"), { recursive: true });
          writeFileSync(join(m![2]!, "windows-x64", "ducter.exe"), "exe");
          return { code: 0, out: "" };
        }
        const exe = argv[0]!;
        if (argv[1] === "--version") return { code: 0, out: "ducter 0.0.4 (test, single binary)" };
        return { code: 0, out: '{"ok":true,"checks":[]}' };
      },
    });
    const out = await stage(sys, { dataDir: tmp(), current: "0.0.3", to: "0.0.4", arch: "x64", platform: "win32" });
    expect(out.ok).toBe(true);
    expect(sys.asked).toContain(`https://github.com/wey-gu/ducter/releases/download/v0.0.4/${name}`);
  });

  test("swap: the running .exe is renamed aside (lock-friendly), the new one lands; rollback puts it back", () => {
    const fs = winFs({ disk: { "/d/ducter": "old", "/d/new": "new" }, locked: ["/d/ducter"] });
    const r = swapIn("/d/new", "/d/ducter", { platform: "win32", fs });
    expect(r).toMatchObject({ ok: true, target: "/d/ducter", prev: "/d/ducter.prev.exe" });
    expect(fs.disk.get("/d/ducter")).toBe("new");
    expect(fs.disk.get("/d/ducter.prev.exe")).toBe("old");
    // The order is the point: a rename aside first, never a write over the running image.
    const aside = fs.calls.findIndex((c) => c === "rename /d/ducter -> /d/ducter.prev.exe");
    const placed = fs.calls.findIndex((c) => c === "rename /d/.ducter.new.exe -> /d/ducter");
    expect(aside).toBeGreaterThan(-1);
    expect(placed).toBeGreaterThan(aside);
    // Ducter.prev.exe is not running any more: the rollback is a plain rename back.
    expect(rollBackWhy("/d/ducter", { platform: "win32", fs })).toBeUndefined();
    expect(fs.disk.get("/d/ducter")).toBe("old");
    expect(fs.disk.get("/d/ducter.failed.exe")).toBe("new");
  });

  test("swap: placing fails, so the old binary is put back and no half-written file is left", () => {
    const fs = winFs({ disk: { "/d/ducter": "old", "/d/new": "new" }, locked: ["/d/ducter"], failCopy: true });
    const r = swapIn("/d/new", "/d/ducter", { platform: "win32", fs });
    expect(r).toMatchObject({ ok: false, reason: "failed" });
    expect(fs.disk.get("/d/ducter")).toBe("old"); // the old one never moved
    expect(fs.disk.has("/d/.ducter.new.exe")).toBe(false);
  });

  test("finish (task): the task runs the new binary and the outcome is written for the restarted worker", async () => {
    const dataDir = tmp();
    const calls: string[][] = [];
    let clock = Date.parse("2026-11-10T00:00:00Z");
    const sys: UpdateSys = {
      ...realSys,
      now: () => clock,
      sleep: async (ms) => void (clock += ms),
      run: async (argv) => {
        calls.push(argv);
        if (argv[0] === "schtasks" && argv[1] === "/Query") return { code: 0, out: "Status: Ready" }; // the old instance ended
        if (argv[0] === "schtasks" && argv[1] === "/Run") writeAlive(dataDir, "0.0.4", new Date(clock).toISOString());
        return { code: 0, out: "" };
      },
      fetch: async () => json({ ok: true }),
    };
    const plan: FinishPlan = { dataDir, target: "/d/ducter", from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart: "windows-task", task: "Ducter\\Worker", startedAt: "" };
    const r = await finish(sys, plan, 5000);
    expect(r).toMatchObject({ ok: true, from: "0.0.3", to: "0.0.4" });
    expect(calls.map((c) => c.slice(0, 2).join(" "))).toEqual(["schtasks /Query", "schtasks /Run"]);
    expect(readResult(dataDir)).toMatchObject({ ok: true, to: "0.0.4" });
  });

  test("finish (task with its --keep parent): the parent's tree is stopped, then /End and /Run start the new binary once (#270)", async () => {
    // Task Scheduler never restarts a task whose program exited non-zero (it only looks at whether
    // the action launched), so the task's worker runs under the same --keep parent as the Run key.
    // That parent would restart the old path itself and keep the task instance "Running" (so
    // IgnoreNew swallows /Run): the helper stops its tree first, then ends and runs the task.
    const dataDir = tmp();
    writeFileSync(join(dataDir, "worker.pid"), "4242\n");
    const calls: string[][] = [];
    let clock = 0;
    const sys: UpdateSys = {
      ...realSys,
      now: () => clock,
      sleep: async (ms) => void (clock += ms),
      run: async (argv) => {
        calls.push(argv);
        if (argv[0] === "schtasks" && argv[1] === "/Query") return { code: 0, out: "Status: Running" }; // the parent keeps it running
        if (argv[1] === "/Run") writeAlive(dataDir, "0.0.4", new Date(clock).toISOString());
        return { code: 0, out: "" };
      },
      fetch: async () => json({ ok: true }),
    };
    const plan: FinishPlan = { dataDir, target: "/d/ducter", from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart: "windows-task", task: "Ducter\\Worker", startedAt: "" };
    expect(await finish(sys, plan, 5000)).toMatchObject({ ok: true });
    expect(calls[0]).toEqual(["taskkill", "/T", "/F", "/PID", "4242"]);
    expect(calls.slice(1).map((c) => c[1])).toEqual(["/End", "/Run"]);
    expect(clock).toBeLessThan(30_000); // no 30 s wait for an instance the parent keeps alive
  });

  test("finish (task, from a command line): /End stops the running worker before /Run", async () => {
    const dataDir = tmp();
    const calls: string[][] = [];
    let clock = 0;
    const sys: UpdateSys = {
      ...realSys,
      now: () => clock,
      sleep: async (ms) => void (clock += ms),
      run: async (argv) => {
        calls.push(argv);
        if (argv[1] === "/Run") writeAlive(dataDir, "0.0.4", new Date(clock).toISOString());
        return { code: 0, out: "" };
      },
      fetch: async () => json({ ok: true }),
    };
    const plan: FinishPlan = { dataDir, target: "/d/ducter", from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart: "windows-task", task: "Ducter\\Worker", stop: true, startedAt: "" };
    expect(await finish(sys, plan, 5000)).toMatchObject({ ok: true });
    expect(calls.map((c) => c[1])).toEqual(["/End", "/Run"]);
  });

  test("finish (run key): the --keep parent starts the new binary; nothing is stopped or started here", async () => {
    const dataDir = tmp();
    const calls: string[][] = [];
    let clock = 0;
    let started = false;
    const sys: UpdateSys = {
      ...realSys,
      now: () => clock,
      // The Run-key parent restarts the worker 10 s after its non-zero exit.
      sleep: async (ms) => {
        clock += ms;
        if (!started && clock >= 10_000) writeAlive(dataDir, "0.0.4", new Date(clock).toISOString()), (started = true);
      },
      run: async (argv) => {
        calls.push(argv);
        return { code: 0, out: "" };
      },
      fetch: async () => json({ ok: true }),
    };
    const plan: FinishPlan = { dataDir, target: "/d/ducter", from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart: "windows-run", command: '"C:\\conhost.exe" --headless "C:\\d\\ducter.exe" worker', startedAt: "" };
    expect(await finish(sys, plan, 60_000)).toMatchObject({ ok: true });
    expect(calls).toEqual([]); // the parent does it; the helper only watches it come up
  });

  test("finish (run key, from a command line): the supervisor tree is stopped and the command started again", async () => {
    const dataDir = tmp();
    const calls: string[][] = [];
    let clock = 0;
    const sys: UpdateSys = {
      ...realSys,
      now: () => clock,
      sleep: async (ms) => void (clock += ms),
      run: async (argv) => {
        calls.push(argv);
        if (argv[0] === "cmd") writeAlive(dataDir, "0.0.4", new Date(clock).toISOString());
        return { code: 0, out: "" };
      },
      fetch: async () => json({ ok: true }),
    };
    const plan: FinishPlan = { dataDir, target: "/d/ducter", from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart: "windows-run", command: '"C:\\conhost.exe" --headless "C:\\d\\ducter.exe" worker', pid: "4242", stop: true, startedAt: "" };
    expect(await finish(sys, plan, 5000)).toMatchObject({ ok: true });
    expect(calls[0]).toEqual(["taskkill", "/T", "/F", "/PID", "4242"]);
    expect(calls[1]?.[0]).toBe("cmd");
  });

  test("finish (task): a new binary that never answers is rolled back and the task runs the old one again", async () => {
    // A real folder, because the rollback writes the real disk (the swap's fake fs is elsewhere).
    const w = tmp();
    writeFileSync(join(w, "ducter.exe"), "old");
    writeFileSync(join(w, "new.exe"), "new");
    expect(swapIn(join(w, "new.exe"), join(w, "ducter.exe"), { platform: "win32" }).ok).toBe(true);
    expect(readFileSync(join(w, "ducter.exe"), "utf8")).toBe("new");
    expect(readFileSync(join(w, "ducter.prev.exe"), "utf8")).toBe("old");
    let clock = 0;
    const calls: string[][] = [];
    const sys: UpdateSys = {
      ...realSys,
      now: () => clock,
      sleep: async (ms) => void (clock += ms),
      run: async (argv) => {
        calls.push(argv);
        return { code: 0, out: "" }; // /Run starts nothing that answers
      },
      fetch: async () => json({ ok: true }),
    };
    const plan: FinishPlan = { dataDir: tmp(), target: join(w, "ducter.exe"), from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart: "windows-task", task: "Ducter\\Worker", startedAt: "" };
    const r = await finish(sys, plan, 3000);
    expect(r).toMatchObject({ ok: false, rolledBack: true, reason: "health" });
    expect(readFileSync(join(w, "ducter.exe"), "utf8")).toBe("old");
    expect(readFileSync(join(w, "ducter.failed.exe"), "utf8")).toBe("new");
    // /End (stop a half-alive new worker) then /Run (start the old one again).
    expect(calls.filter((c) => c[1] === "/End")).toHaveLength(1);
    expect(calls.filter((c) => c[1] === "/Run").length).toBeGreaterThanOrEqual(2);
  });

  test("a Windows supervisor is found: the task first, else the Run key's own command (D684)", async () => {
    const ran: string[][] = [];
    const finds = async (answer: (argv: string[]) => { code: number; out: string }) =>
      windowsSupervisor({ ...realSys, run: async (argv) => (ran.push(argv), answer(argv)) }, tmp());
    expect(await finds((argv) => (argv[1] === "/Query" ? { code: 0, out: "Status: Ready" } : { code: 1, out: "" }))).toEqual({ kind: "task" });
    // The task's --keep parent records its pid; the helper needs it to stop the tree (#270).
    const kept = tmp();
    writeFileSync(join(kept, "worker.pid"), "4242\n");
    expect(await windowsSupervisor({ ...realSys, run: async (argv) => (argv[1] === "/Query" ? { code: 0, out: "Status: Running" } : { code: 1, out: "" }) }, kept)).toEqual({ kind: "task", pid: "4242" });
    expect(
      await finds((argv) => (argv[0] === "reg" ? { code: 0, out: "HKEY_CURRENT_USER\\…\\Run\n    DucterWorker    REG_SZ    \"C:\\Windows\\System32\\conhost.exe\" --headless \"C:\\d\\ducter.exe\" worker --keep" } : { code: 1, out: "" })),
    ).toMatchObject({ kind: "run", command: '"C:\\Windows\\System32\\conhost.exe" --headless "C:\\d\\ducter.exe" worker --keep' });
    expect(await finds(() => ({ code: 1, out: "" }))).toBeUndefined(); // a foreground worker
  });
});

test("an outcome is judged against the version running now (D167)", () => {
  expect(judgeResult({ ok: false, from: "0.0.6", to: "0.0.7" }, "0.0.7")).toBe("done");
  // The update before this one, which the Ducter it restarted never read (written after its start).
  expect(judgeResult({ ok: true, from: "0.0.5", to: "0.0.6" }, "0.0.7")).toBe("superseded");
  expect(judgeResult({ ok: false, from: "0.0.5", to: "0.0.6" }, "0.0.7")).toBe("superseded");
  // Rolled back: still on what it started from.
  expect(judgeResult({ ok: false, from: "0.0.6", to: "0.0.7" }, "0.0.6")).toBe("failed");
  // Swapped with no service to restart it: neither failed nor done yet.
  expect(judgeResult({ ok: true, from: "0.0.6", to: "0.0.7" }, "0.0.6")).toBe("pending");
  // Going back (--to) that didn't take is a failure too.
  expect(judgeResult({ ok: false, from: "0.0.7", to: "0.0.5" }, "0.0.7")).toBe("failed");
  // A worker whose start version isn't known: below the target still failed.
  expect(judgeResult({ ok: false, from: "?", to: "0.0.7" }, "0.0.6")).toBe("failed");
});

// D1300: a worker that isn't welcomed after an update. Its home is asked, and only one that answers makes it the new one's fault.
describe.each(["systemd", "windows-task"] as const)("a worker whose home didn't take it in (%s)", (restart) => {
  const min = 60_000;
  const exe = restart === "systemd" ? "" : ".exe";
  /** home(at): what its home's address answers then. welcomed: when it takes the new one in. */
  function worker(home: (at: number) => Response | undefined, welcomed = Infinity, saved: object = {}) {
    const [d, dataDir] = [tmp(), tmp()];
    writeFileSync(join(d, `ducter${exe}`), "old");
    writeFileSync(join(d, "next"), "new");
    const platform = restart === "systemd" ? "linux" : "win32";
    swapIn(join(d, "next"), join(d, `ducter${exe}`), { platform });
    writeFileSync(join(dataDir, "worker.json"), JSON.stringify({ url: "http://home.test", token: "x", ...saved }));
    const t = { now: 1_800_000_000_000 };
    const began = t.now;
    const calls: string[] = [];
    const sys: UpdateSys = {
      ...realSys,
      now: () => t.now,
      sleep: async (ms) => {
        t.now += ms;
        if (t.now - began >= welcomed && t.now - began < welcomed + 2000) writeAlive(dataDir, "0.0.4", new Date(t.now).toISOString());
      },
      run: async (argv) => (calls.push(argv.join(" ")), { code: 0, out: "" }),
      fetch: async (u) => {
        const r = String(u).startsWith("http://home.test/") ? home(t.now - began) : undefined;
        if (!r) throw new Error("connection refused");
        return r;
      },
    };
    const plan: FinishPlan = { dataDir, target: join(d, `ducter${exe}`), from: "0.0.3", to: "0.0.4", role: "worker", port: 0, unit: "ducter.service", restart, startedAt: new Date(began).toISOString() };
    writePlan(plan);
    const runs = () => readFileSync(plan.target, "utf8");
    return { d, dataDir, sys, plan, calls, runs, platform, mins: () => (t.now - began) / min, later: (ms: number) => void (t.now += ms) };
  }
  const up = () => json({ ok: true, version: "0.0.4" });

  test("away for an hour (nothing, or a proxy's 502 and 530), then back: it is still there, and good", async () => {
    for (const away of [() => undefined, () => json({}, 502), () => new Response("error 1033", { status: 530 }), () => json({ ok: true, away: "gone" })]) {
      const w = worker((at) => (at < 60 * min ? away() : up()), 62.5 * min); // busy for two and a half minutes before it takes anyone in
      expect(await finish(w.sys, w.plan)).toMatchObject({ ok: true });
      expect([w.runs(), readResult(w.dataDir)?.ok]).toEqual(["new", true]);
    }
  });

  test("there all the while: it goes back after the three minutes", async () => {
    const w = worker(up);
    expect(await finish(w.sys, w.plan)).toMatchObject({ ok: false, rolledBack: true, reason: "health" });
    expect(w.runs()).toBe("old");
    expect(w.mins()).toBeLessThan(6.6); // and three for the old one to be welcomed
  });

  test("started again itself meanwhile, or back after an hour, and still no welcome: three minutes from its first answer", async () => {
    for (const [off, on] of [[0.1, 1.5], [0, 60]] as const) {
      const w = worker((at) => (at >= off * min && at < on * min ? undefined : up()));
      const said: string[] = [];
      expect(await finish(w.sys, w.plan, undefined, (l) => said.push(l))).toMatchObject({ ok: false, rolledBack: true });
      expect([w.runs(), w.mins() >= on + 6, w.mins() < on + 6.8]).toEqual(["old", true, true]);
      expect(said.length).toBeLessThan(40);
    }
  });

  test("its address is another Ducter's by now: that one's answer says nothing", async () => {
    const w = worker(up, 30 * min, { fp: "its own" });
    expect(await finish(w.sys, w.plan)).toMatchObject({ ok: true });
  });

  test("away for more than a day: the helper ends, nothing is decided or lost, and it is once the home is back", async () => {
    let back = false;
    const w = worker(() => (back ? up() : undefined));
    expect(await finish(w.sys, w.plan)).toMatchObject({ open: "home_away" });
    expect([w.mins(), w.runs(), existsSync(join(w.d, `ducter.prev${exe}`)), readResult(w.dataDir)]).toEqual([AWAY_MS / min, "new", true, undefined]);
    const before = w.calls.length;
    expect(await decideLater(w.sys, w.dataDir, "0.0.4")).toBe(false); // a helper was here a moment ago
    w.later(10 * min);
    expect(await decideLater(w.sys, w.dataDir, "0.0.4")).toBe(false); // still away
    back = true;
    expect(await decideLater(w.sys, w.dataDir, "0.0.5")).toBe(false); // another one runs
    expect(await decideLater(w.sys, w.dataDir, "0.0.4")).toBe(true);
    expect(w.calls.length).toBe(before + 1);
    expect(w.calls.at(-1)).toContain("--finish");
    const again = readPlan(planFile(w.dataDir))!;
    expect(again).toMatchObject({ restarted: true, from: "0.0.3", to: "0.0.4" });
    expect(await finish(w.sys, again)).toMatchObject({ ok: false, rolledBack: true });
    expect(w.runs()).toBe("old");
    expect(await decideLater(w.sys, w.dataDir, "0.0.4")).toBe(false); // decided
  });

  test("another update before it is decided: the helper before leaves it to that one, and the way back stays the good one", async () => {
    const w = worker(() => undefined);
    const wait = finish({ ...w.sys, sleep: async (ms) => (await w.sys.sleep(ms), w.mins() > 5 && writePlan({ ...w.plan, to: "0.0.5", startedAt: "later" })) as never }, w.plan);
    expect(await wait).toMatchObject({ open: "replaced" });
    expect(readResult(w.dataDir)).toBeUndefined();
    writeFileSync(join(w.d, "next"), "newer");
    expect(swapIn(join(w.d, "next"), w.plan.target, { platform: w.platform, keepPrev: true }).ok).toBe(true);
    expect([w.runs(), readFileSync(join(w.d, `ducter.prev${exe}`), "utf8")]).toEqual(["newer", "old"]);
  });
});
