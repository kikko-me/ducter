// D1300: docker/keep.py over long starts and late deaths. What a process has done is made up (/proc), so this runs
// anywhere; the rest of it is in image.test.ts.
import { expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
setDefaultTimeout(60_000);
const KEEP = join(import.meta.dir, "../docker/keep.py");
// stat's processor time comes from <d>/cpu (ticks), io's from <d>/io (bytes; no file: no such file in /proc)
const WRAP = `
import builtins, io, os, re, sys
real, d = builtins.open, sys.argv[1]
def fake(p, *a, **k):
    m = re.fullmatch(r"/proc/\\d+/(stat|io)", str(p))
    if not m: return real(p, *a, **k)
    if m[1] == "stat":
        try: t = real(d + "/cpu").read().strip() or "0"
        except OSError: t = "0"
        return io.StringIO("1 (x) S " + " ".join(["0"] * 10) + f" {t} 0 0 0")
    b = real(d + "/io").read().strip() or "0"
    return io.StringIO(f"read_bytes: {b}\\nwrite_bytes: 0\\n")
builtins.open = fake
src = real(sys.argv[2]).read()
sys.argv = sys.argv[2:]
exec(compile(src, sys.argv[0], "exec"), {"__name__": "__main__"})
`;
function box(io = true) {
  const d = mkdtempSync(join(tmpdir(), "ducter-keep-"));
  const [data, mark, own] = [join(d, "data"), join(d, "mark"), join(d, "own")];
  mkdirSync(join(data, "updates"), { recursive: true });
  writeFileSync(mark, "0.5.0\n1\n"); writeFileSync(join(d, "cpu"), "0"); if (io) writeFileSync(join(d, "io"), "0");
  const put = (v: string, body: string, marks: string[] = []) => {
    const at = join(data, "program/0.5.0", v); mkdirSync(at, { recursive: true });
    writeFileSync(join(at, "ducter"), body.startsWith("#!") ? body : `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    for (const m of marks) writeFileSync(join(at, m), ""); return at;
  };
  writeFileSync(own, "#!/bin/sh\necho own\nsleep 2\n", { mode: 0o755 });
  const run = async (pace: number, ms: number, env: Record<string, string> = {}, what = "up") => {
    const p = Bun.spawn(["python3", "-c", WRAP, d, KEEP, `--pace=${pace}`, `--data=${data}`, `--mark=${mark}`, own, what], { stdout: "pipe", stderr: "pipe", timeout: ms, env: { PATH: process.env.PATH!, DUCTER_HOST: "127.0.0.1", DUCTER_PORT: "1", ...env } });
    const [ran, said] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
    return { ran: ran.trim().split("\n"), said };
  };
  return { d, data, own, put, run, clean: () => rmSync(d, { recursive: true, force: true }) };
}
// a "minute" is 60*pace s. work(n): busy for n tenths of a second, disk moving
const work = (d: string, n: number, f = "io") => `i=0; while [ $i -lt ${n} ]; do i=$((i+1)); echo $((i*9999)) >"${d}/${f}"; sleep 0.1; done`;

test.concurrent("with real work: a slow first start gets to its end", async () => {
  const b = box();
  try { // 8 minutes at 0.6 s
    b.put("0.6.0", `echo 6\n${work(b.d, 48)}\necho x >"${b.data}/updates/alive.json"\nsleep 2`);
    const r = await b.run(0.01, 30_000);
    expect(r.ran).toEqual(["6"]);
    expect(r.said).toBe("Ducter 0.6.0 is still starting, and at work: 5 minutes so far.\n");
  } finally { b.clean(); }
});
test.concurrent("with a real answer on /health: left running though alive.json never comes", async () => {
  const b = box();
  const port = 20000 + Math.floor(Math.random() * 20000);
  try {
    b.put("0.6.0", `#!/usr/bin/env python3\nimport http.server,threading,time\nprint("6",flush=True)\nclass H(http.server.BaseHTTPRequestHandler):\n  def do_GET(s): s.send_response(200); s.end_headers()\n  def log_message(*a): pass\ns=http.server.HTTPServer(("127.0.0.1",${port}),H)\nthreading.Thread(target=s.serve_forever,daemon=True).start()\ntime.sleep(7)\n`);
    expect((await b.run(0.01, 30_000, { DUCTER_PORT: String(port) })).ran).toEqual(["6"]);
  } finally { b.clean(); }
});
test.concurrent("works for six minutes and then dies, each time (out of memory in a long migration): it goes back", async () => {
  const b = box();
  try {
    b.put("0.6.0", `echo 6\n${work(b.d, 36)}\nexit 1`);
    const r = await b.run(0.01, 30_000); // 50 'minutes'
    expect(r.ran.at(-1)).toBe("own");
  } finally { b.clean(); }
});
test.concurrent("a start of eleven minutes, up, and dead a moment later: that isn't ten minutes of running well", async () => {
  const b = box();
  try {
    const at = b.put("0.6.0", `echo 6\n${work(b.d, 36)}\n${work(b.d, 30)}\necho x >"${b.data}/updates/alive.json"\nsleep 0.3\nexit 1`);
    await b.run(0.01, 9_000);
    expect(readdirSync(at)).not.toContain("ok");
  } finally { b.clean(); }
});
test.concurrent("a proven one that can't even be started (folder mounted noexec since, or brought to another kind of processor): the image's own runs", async () => {
  const b = box();
  try {
    b.put("0.6.0", "#!/no/such/thing\n", ["ok"]);
    const r = await b.run(0.005, 10_000);
    expect(r.said).toContain("Going on with 0.5.0.");
    expect(readdirSync(join(b.data, "program/0.5.0/0.6.0")).sort()).toEqual(["ducter", "ok"]);
    expect(r.ran.at(-1)).toBe("own");
  } finally { b.clean(); }
});
test.concurrent("no /proc/<pid>/io: the processor time alone still counts", async () => {
  const b = box(false);
  try {
    b.put("0.6.0", `echo 6\n${work(b.d, 48, "cpu")}\necho x >"${b.data}/updates/alive.json"\nsleep 2`);
    expect((await b.run(0.01, 30_000)).ran).toEqual(["6"]);
  } finally { b.clean(); }
});
test.concurrent("comes up and dies after six minutes, every time: it goes back", async () => {
  const b = box();
  try {
    b.put("0.6.0", `echo 6\necho x >"${b.data}/updates/alive.json"\nsleep 3.7\nexit 1`);
    expect((await b.run(0.01, 30_000)).ran.at(-1)).toBe("own");
  } finally { b.clean(); }
});
test.concurrent("going back to one that doesn't run lands on the one left, not further back", async () => {
  const b = box();
  try {
    b.put("0.7.0", "echo 7\nsleep 2", ["ok", "no"]);
    b.put("0.6.0", "echo 6\nexit 1");
    expect((await b.run(0.01, 20_000)).ran.at(-1)).toBe("7");
  } finally { b.clean(); }
});
test.concurrent("--can ended in the middle leaves nothing behind", async () => {
  const b = box();
  try {
    for (let i = 0; i < 8; i++) {
      const p = Bun.spawn(["python3", "-IS", KEEP, `--data=${b.data}`, `--mark=${b.d}/mark`, "--can", b.own]);
      for (let k = 0; k < 4000 && !readdirSync(b.data).some((n) => n.startsWith(".try")); k++) await Bun.sleep(0);
      p.kill(); await p.exited;
    }
    expect(readdirSync(b.data).filter((n) => n.startsWith(".try"))).toEqual([]);
  } finally { b.clean(); }
});
test.concurrent("one that hangs, with a little going on all the while, is given up", async () => {
  const b = box();
  try { // 1 KB and 0.6 s of the processor a 'minute': no start is that slow
    b.put("0.6.0", `echo 6\ni=0; while [ $i -lt 100 ]; do i=$((i+1)); echo $((i*17)) >"${b.d}/io"; echo $((i/10)) >"${b.d}/cpu"; sleep 0.1; done`);
    expect((await b.run(0.01, 30_000)).ran).toEqual(["6", "own"]);
  } finally { b.clean(); }
});
test.concurrent("one put aside long ago isn't the way back from an update: the one that ran well since is", async () => {
  const b = box();
  try {
    const at = b.put("0.7.0", "echo 7\nsleep 2", ["ok", "no"]);
    utimesSync(join(at, "no"), 1, 1);
    b.put("0.6.0", "echo 6\nsleep 2", ["ok"]);
    b.put("0.6.5", "echo 65\nexit 1");
    expect((await b.run(0.01, 20_000)).ran).toEqual(["65", "65", "65", "6"]);
  } finally { b.clean(); }
});
test.concurrent("what a killed --can left is tidied at a start", async () => {
  const b = box();
  try {
    mkdirSync(join(b.data, ".try-12")); writeFileSync(join(b.data, ".try-12/ducter"), "x");
    await b.run(0.01, 20_000);
    expect(readdirSync(b.data).filter((n) => n.startsWith(".try"))).toEqual([]);
  } finally { b.clean(); }
});
test.concurrent("up well past ten minutes each time, and `ok` can't be written (a full disk): it isn't given up, and is marked once it can be", async () => {
  const b = box();
  const at = join(b.data, "program/0.5.0/0.6.0");
  // Dies after well over ten minutes (4.8 s), then soon, and the third time there is room again.
  b.put("0.6.0", `echo 6\necho x >"${b.data}/updates/alive.json"\n[ -e "${b.d}/twice" ] && chmod 755 "${at}" && sleep 3 && exit 0\n[ -e "${b.d}/once" ] && : >"${b.d}/twice" && sleep 1 && exit 1\n: >"${b.d}/once"\nsleep 7\nexit 1`);
  try {
    chmodSync(at, 0o555);
    const r = await b.run(0.008, 40_000);
    expect(r.ran).toEqual(["6", "6", "6"]);
    expect(r.said.match(/Couldn't write ok/g)).toHaveLength(1);
    expect(readdirSync(at)).toContain("ok");
  } finally { chmodSync(at, 0o755); b.clean(); }
});
test.concurrent("what would start is said past one that can't: the one that runs isn't restarted for it", async () => {
  const b = box();
  try {
    b.put("0.6.0", "echo 6", ["ok"]);
    b.put("0.7.0", "#!/no/such/thing\n", ["ok"]);
    const pick = () => Bun.spawnSync(["python3", "-IS", KEEP, `--data=${b.data}`, `--mark=${b.d}/mark`, "--pick", b.own]).stdout.toString();
    expect(pick()).toBe(join(b.data, "program/0.5.0/0.6.0/ducter") + "\n");
  } finally { b.clean(); }
});

// One that does tasks is up when its home has taken it in. Ten minutes are 3 s (4.8 in the last one).
const homeAt = (b: ReturnType<typeof box>, url: string, more = {}) => writeFileSync(join(b.data, "worker.json"), JSON.stringify({ url, token: "x", ...more }));
const serve = (port: number, answer: (path: string) => Response) => Bun.serve({ hostname: "127.0.0.1", port, fetch: (r) => answer(new URL(r.url).pathname) });
const health = () => Response.json({ ok: true, version: "1.0.0" });
test.concurrent("its home is away for the whole of it, or only a proxy answers, or another Ducter at its address: it stays, unmarked", async () => {
  const proxy = serve(0, () => new Response("bad gateway", { status: 502 }));
  const other = serve(0, (p) => (p === "/health" ? health() : Response.json({ fp: "another" })));
  const standIn = serve(0, () => Response.json({ ok: true, away: "gone" }));
  try {
    await Promise.all(
      ([["http://127.0.0.1:1"], [proxy.url.origin], [other.url.origin, { fp: "its own" }], [standIn.url.origin]] as [string, object?][]).map(async ([url, more]) => {
        const b = box();
        try {
          homeAt(b, url, more);
          const at = b.put("0.6.0", "echo 6\nsleep 5\nexit 3");
          const r = await b.run(0.005, 20_000, {}, "worker");
          expect(r.ran).toEqual(["6"]);
          expect(r.said).toContain("its home doesn't answer. Waiting for it.");
          expect(readdirSync(at)).toEqual(["ducter"]);
        } finally { b.clean(); }
      }),
    );
  } finally { for (const s of [proxy, other, standIn]) s.stop(true); }
});
test.concurrent("its home is there and never takes it in: it goes back; on file no home at all: the same", async () => {
  const home = serve(0, health);
  try {
    for (const url of [home.url.origin, undefined]) {
      const b = box();
      try {
        if (url) homeAt(b, "http://127.0.0.1:1", { ways: [{ kind: "lan", url }] }); // its address moved
        const at = b.put("0.6.0", "echo 6\nexec sleep 30");
        expect((await b.run(0.005, 20_000, {}, "worker")).ran).toEqual(["6", "own"]);
        expect(readdirSync(at).sort()).toEqual(["bad", "ducter"]);
      } finally { b.clean(); }
    }
  } finally { home.stop(true); }
});
test.concurrent("its home comes back after ten minutes, and takes two more to take it in: good", async () => {
  const b = box();
  const gone = serve(0, health);
  const port = gone.port!;
  await gone.stop(true);
  let home: ReturnType<typeof serve> | undefined;
  try {
    homeAt(b, `http://127.0.0.1:${port}`);
    const at = b.put("0.6.0", `echo 6\n: >"${b.d}/runs"\nwhile [ ! -e "${b.d}/welcome" ]; do sleep 0.05; done\necho x >"${b.data}/updates/alive.json"\nsleep 7\nexit 3`);
    const run = b.run(0.008, 40_000, {}, "worker");
    while (!existsSync(join(b.d, "runs"))) await Bun.sleep(20);
    await Bun.sleep(5000);
    home = serve(port, health);
    await Bun.sleep(900);
    writeFileSync(join(b.d, "welcome"), "");
    expect((await run).ran).toEqual(["6"]);
    expect(readdirSync(at).sort()).toEqual(["ducter", "ok"]);
  } finally { home?.stop(true); b.clean(); }
});
