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
import builtins, io, os, re, sys, threading, time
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
mono, skip = time.monotonic, [0.0] # <d>/skip: so many seconds have gone by besides
def now():
    try: skip[0] = float(real(d + "/skip").read())
    except (OSError, ValueError): pass
    return mono() + skip[0]
time.monotonic = now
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
    const p = Bun.spawn(["python3", "-c", WRAP, d, KEEP, `--pace=${pace}`, `--data=${data}`, `--mark=${mark}`, own, what], { stdout: "pipe", stderr: Bun.file(join(d, "said")), timeout: ms, env: { PATH: process.env.PATH!, DUCTER_HOST: "127.0.0.1", DUCTER_PORT: "1", ...env } });
    const ran = await new Response(p.stdout).text();
    await p.exited;
    const said = readFileSync(join(d, "said"), "utf8");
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
    expect(r.said).toMatch(/^(Ducter 0\.6\.0 is still starting, and at work: \d+ minutes so far\.\n)+$/); // once more on a slow computer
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
// For the ones below a minute is 6 s, and the program itself lets the time go by, until what it waits for is there:
// nothing hangs on how fast this computer is. pass: seven minutes at a time.
const pass = (b: ReturnType<typeof box>, until: string) => `until ${until}; do n=$((${"$"}{n:-0}+42)); echo $(($(cat "${b.d}/skip" 2>/dev/null || echo 0)+42)) >"${b.d}/next"; mv "${b.d}/next" "${b.d}/skip"; sleep 0.3; done`;
const says = (b: ReturnType<typeof box>, what: string) => `grep -q "${what}" "${b.d}/said"`;
const UP = (b: ReturnType<typeof box>) => `echo x >"${b.data}/updates/alive.json"`;
test.concurrent("up well past ten minutes, and `ok` can't be written (a full disk): three deaths after that don't give it up, and it is marked once it can be", async () => {
  const b = box();
  const at = join(b.data, "program/0.5.0/0.6.0");
  b.put("0.6.0", `echo 6 | tee -a "${b.d}/starts"\n${UP(b)}\ncase $(grep -c 6 "${b.d}/starts") in\n1) ${pass(b, says(b, "Couldn't write ok"))}; exit 1;;\n2|3) exit 1;;\nesac\nchmod 755 "${at}"\n${pass(b, `[ -e "${at}/ok" ]`)}\nexit 0`);
  // The third death holds it for five minutes.
  const held = setInterval(() => { if (existsSync(join(b.d, "said")) && readFileSync(join(b.d, "said"), "utf8").includes("It is tried again in")) { clearInterval(held); writeFileSync(join(b.d, "skip"), "100000"); } }, 50);
  try {
    chmodSync(at, 0o555);
    const r = await b.run(0.1, 50_000);
    expect(r.ran).toEqual(["6", "6", "6", "6"]);
    expect(r.said.match(/Couldn't write ok/g)).toHaveLength(1);
    expect(readdirSync(at).sort()).toEqual(["ducter", "ok"]);
  } finally { clearInterval(held); chmodSync(at, 0o755); b.clean(); }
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

// One that does tasks is up when its home has taken it in.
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
          const at = b.put("0.6.0", `echo 6\n${pass(b, says(b, "Waiting for it"))}\nfor i in 1 2 3; do ${pass(b, "[ $n -gt $((i*210)) ]")}; done\nexit 3`);
          const r = await b.run(0.1, 50_000, {}, "worker");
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
        const at = b.put("0.6.0", `echo 6\n${pass(b, "false")}`);
        expect((await b.run(0.1, 50_000, {}, "worker")).ran).toEqual(["6", "own"]);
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
  const there = async (f: string) => { while (!existsSync(join(b.d, f))) await Bun.sleep(20); };
  try {
    homeAt(b, `http://127.0.0.1:${port}`);
    const at = join(b.data, "program/0.5.0/0.6.0");
    b.put("0.6.0", `echo 6\n${pass(b, says(b, "Waiting for it"))}\n${pass(b, "[ $n -gt 90 ]")}\n: >"${b.d}/away"\nuntil [ -e "${b.d}/welcome" ]; do sleep 0.05; done\n${UP(b)}\n${pass(b, `[ -e "${at}/ok" ]`)}\nexit 3`);
    const run = b.run(0.1, 50_000, {}, "worker");
    await there("away");
    home = serve(port, () => (writeFileSync(join(b.d, "asked"), ""), health()));
    await there("asked");
    writeFileSync(join(b.d, "skip"), String(Number(readFileSync(join(b.d, "skip"), "utf8")) + 12));
    writeFileSync(join(b.d, "welcome"), "");
    expect((await run).ran).toEqual(["6"]);
    expect(readdirSync(at).sort()).toEqual(["ducter", "ok"]);
  } finally { home?.stop(true); b.clean(); }
});
test.concurrent("read once more before it goes back: taken in while its home was being asked, it stays; another put in meanwhile, that one starts and this one isn't marked", async () => {
  for (const what of ["welcome", "newer"] as const) {
    const b = box();
    let asked = 0;
    const at = join(b.data, "program/0.5.0/0.6.0");
    // The second answer is the one that makes it late: by then more than five minutes went by.
    const home = serve(0, () => {
      if (++asked === 2) {
        if (what === "newer") b.put("0.7.0", "echo 7\nexit 3", ["ok"]);
        else writeFileSync(join(b.data, "updates/alive.json"), "x");
      }
      return health();
    });
    try {
      homeAt(b, home.url.origin);
      const more = what === "newer" ? "false" : `[ -e "${at}/ok" ]`;
      b.put("0.6.0", `echo 6\n${pass(b, more)}\nexit 3`);
      expect((await b.run(0.1, 50_000, {}, "worker")).ran).toEqual(what === "newer" ? ["6", "7"] : ["6"]);
      expect(readdirSync(at).sort()).toEqual(what === "newer" ? ["ducter"] : ["ducter", "ok"]);
    } finally { home.stop(true); b.clean(); }
  }
});
test("a proxy that turns Python's own name away: its home is there all the same, and is told no token", async () => {
  const b = box();
  const seen: string[] = [];
  const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (r) => (seen.push(r.url + JSON.stringify([...r.headers])), /Python-urllib/i.test(r.headers.get("user-agent") ?? "") ? new Response("error code: 1010", { status: 403 }) : health()) });
  try {
    homeAt(b, s.url.origin, { token: "SECRET" });
    const p = Bun.spawn(["python3", "-IS", "-c", `import runpy, sys\nsys.argv = ["keep.py", "--data=${b.data}", "--mark=${b.d}/mark"]\nprint(runpy.run_path(${JSON.stringify(KEEP)})["theirs"]())`], { stdout: "pipe" });
    expect((await new Response(p.stdout).text()).trim()).toBe("True");
    expect(seen.join()).toContain("ducter/0.5.0");
    expect(seen.join()).not.toContain("SECRET");
  } finally { await s.stop(true); b.clean(); }
});
