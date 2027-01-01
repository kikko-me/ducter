// The container image (docker/, design/box.md): its start step with the system's commands faked, and
// what its files say to each other. The image itself is built and run by scripts/ci/image-check.sh.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHROME_PACKAGES } from "@ducter/core/src/browser/chrome.ts";
import { IMAGE_DATA, IMAGE_LEVEL, IMAGE_MARK, IMAGE_UPDATE } from "@ducter/protocol/src/image.ts";

setDefaultTimeout(20_000); // a dozen small programs a start, and a Mac looks at each new one

const root = join(import.meta.dir, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

/** Runs docker/ducter.sh with /data in a scratch folder; `as` is who the container starts as, `owner` who /data is. */
function start(o: { as?: string; owner?: string; files?: string[]; shut?: boolean; chownFails?: boolean; mounted?: boolean; locale?: string; args?: string[]; held?: boolean }) {
  const d = mkdtempSync(join(tmpdir(), "ducter-image-"));
  try {
    const [data, bin, calls, passwd] = [join(d, "data"), join(d, "bin"), join(d, "calls"), join(d, "passwd")];
    mkdirSync(data);
    mkdirSync(bin);
    writeFileSync(calls, "");
    writeFileSync(passwd, "");
    for (const f of o.files ?? []) writeFileSync(join(data, f), "");
    const [u, g] = (o.as ?? "0:0").split(":");
    const [ou, og] = (o.owner ?? "0:0").split(":");
    const fake = (name: string, body: string) => writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    const log = `echo "$(basename "$0") $*" >>"${calls}"`;
    fake("id", `[ "$1" = -u ] && echo ${u} || echo ${g}`);
    fake("stat", `[ "$2" = %u ] && echo ${ou} || echo ${og}`);
    fake("chown", `${log}\nexit ${o.chownFails ? 1 : 0}`);
    fake("getent", `[ "$2" -lt 65534 ]`);
    fake("mountpoint", `exit ${o.mounted === false ? 1 : 0}`);
    fake("setpriv", `shift 5\nexec "$@"`);
    fake("test", `exit ${o.shut ? 1 : 0}`);
    fake("awk", `cat >/dev/null\nexit ${o.held ? 0 : 1}`);
    fake("ducter-real", `${log}\necho "$PATH" >"${d}/path"`);
    fake("keep", `${log}\n[ "$1" != --once ] || shift\nexec "$@"`);
    const script = join(d, "ducter.sh");
    const text = read("docker/ducter.sh").replace("data=/data", `data=${data}`).replace("ducter=/usr/local/lib/ducter/ducter", `ducter=${join(bin, "ducter-real")}`).replace("keep=/usr/local/lib/ducter/keep.py", `keep=${join(bin, "keep")}`).replace("\nPATH=/usr/sbin", `\nPATH=${bin}:/usr/sbin`).replaceAll("/etc/passwd", passwd);
    // `test` is a shell builtin: only the start step's own check, as that user, goes through the fake.
    writeFileSync(script, text.replace("$as test -w", `$as ${join(bin, "test")} -w`).replaceAll("setpriv --reuid", "trace setpriv --reuid"));
    fake("trace", `echo "$*" >>"${calls}"\nexec "$@"`);
    chmodSync(script, 0o755);
    const r = spawnSync("sh", [script, ...(o.args ?? ["up", "--headless"])], { env: { PATH: `${bin}:/usr/bin:/bin`, ...(o.locale ? { DUCTER_LOCALE: o.locale } : {}) }, encoding: "utf8" });
    const did = readFileSync(calls, "utf8").replaceAll(d, "").trim().split("\n");
    return { code: r.status, said: r.stderr.replaceAll(d, "").trim(), out: r.stdout, did, last: did.at(-1), path: existsSync(join(d, "path")) ? readFileSync(join(d, "path"), "utf8").replaceAll(d, "").trim() : "", passwd: readFileSync(passwd, "utf8").replaceAll(d, "") };
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}
const drop = (r: { did: string[] }) => r.did.filter((l) => l.startsWith("setpriv")).at(-1);

describe("who Ducter runs as", () => {
  test("an empty folder of root's goes to user 1000, the folder alone", () => {
    const r = start({});
    expect(r.did.filter((l) => l.startsWith("chown"))).toEqual(["chown 1000:1000 /data"]);
    expect(drop(r)).toBe(`setpriv --reuid 1000 --regid 1000 --clear-groups env PATH=/data/.local/bin:${r.path.slice("/data/.local/bin:".length)} /bin/keep --once /bin/ducter-real up --headless`);
    expect(r).toMatchObject({ code: 0, said: "", last: "ducter-real up --headless" });
  });

  test("someone's folder: that user, and no owner is changed", () => {
    const r = start({ owner: "1234:100", files: ["notes"] });
    expect(r.did.some((l) => l.startsWith("chown"))).toBe(false);
    expect(drop(r)).toContain("--reuid 1234 --regid 100 ");
    expect(r.passwd).toBe("");
  });

  test("with user: set it starts as that user and changes nothing", () => {
    const r = start({ as: "4321:4321", owner: "4321:4321" });
    expect(r.did).toEqual(["keep --once /bin/ducter-real up --headless", "ducter-real up --headless"]);
  });

  test("a folder of root's with something in it keeps its owner", () => {
    const r = start({ files: ["photos"], shut: true });
    expect(r.did.some((l) => l.startsWith("chown"))).toBe(false);
    expect(r.code).toBe(1);
  });

  test("an id past the ones the image names gets a name, for ssh", () => {
    expect(start({ owner: "1970800123:1970800123" }).passwd).toContain("ducter:x:1970800123:1970800123:Ducter:/data:/bin/bash");
  });
});

describe("what it says", () => {
  test("a folder it can't write is one line, with the line that fixes it", () => {
    const r = start({ owner: "1234:1234", shut: true });
    expect(r.said).toBe("Ducter can't write to its folder (/data) as user 1234. Run this once, then start it again: docker compose run --rm --user 0 --entrypoint chown ducter -R 1234:1234 /data");
    expect(r.did.some((l) => l.startsWith("ducter-real"))).toBe(false);
    expect(start({ as: "1026:100", owner: "0:0", shut: true, locale: "zh" }).said).toMatch(/^Ducter 写不了它的文件夹（\/data，用户 1026）。.*-R 1026:100 \/data$/);
  });

  test("nothing mounted: said at a start only, and it still starts", () => {
    const r = start({ mounted: false });
    expect(r.said).toContain("Nothing is mounted at /data");
    expect(r).toMatchObject({ code: 0, last: "ducter-real up --headless" });
    expect(start({ mounted: false, args: ["pair"] }).said).toBe("");
  });
});

describe("when Ducter keeps dying", () => {
  test("the container's own start is watched, as the folder's owner; a line run in it isn't", () => {
    for (const what of ["up", "worker"]) expect(drop(start({ owner: "1234:100", args: ["--container", what, "--headless"] }))).toMatch(new RegExp(`^setpriv --reuid 1234 --regid 100 --clear-groups env PATH=\\S+ /bin/keep /bin/ducter-real ${what} --headless$`));
    expect(start({ as: "1026:100", owner: "1026:100", args: ["--container", "up"] })).toMatchObject({ code: 0, last: "ducter-real up" });
    expect(drop(start({ owner: "1234:100", args: ["--container", "pair"] }))).toEndWith(" /bin/keep --once /bin/ducter-real pair");
  });

  test("held up without it, the updater is told to go; every other line is Ducter's own", () => {
    for (const ask of ["look", "ready"]) expect(start({ held: true, args: ["updater", ask] })).toMatchObject({ code: 0, did: [""] });
    expect(start({ held: true, args: ["pair"] }).last).toBe("ducter-real pair");
    expect(start({ owner: "7:7", args: ["updater", "ready"] }).last).toBe("ducter-real updater ready");
  });

  const free = () => {
    const s = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response() });
    const p = s.port!;
    s.stop(true);
    return p;
  };
  /** keep.py with a stand-in for Ducter: a line of sh, which finds how many starts there were in $n. A minute is 60 ms here, or as asked. */
  async function keep(body: string, o: { pace?: number; env?: Record<string, string> } = {}) {
    const d = mkdtempSync(join(tmpdir(), "ducter-keep-"));
    const [n, port] = [join(d, "n"), free()];
    writeFileSync(n, "");
    writeFileSync(join(d, "ducter"), `#!/bin/sh\necho x >>"${n}"\nn=$(($(wc -l <"${n}")))\n${body}\n`, { mode: 0o755 });
    const p = Bun.spawn(["python3", "-IS", join(root, "docker/keep.py"), `--pace=${o.pace ?? 0.001}`, join(d, "ducter"), "up"], { env: { PATH: process.env.PATH!, DUCTER_HOST: "127.0.0.1", DUCTER_PORT: String(port), ...o.env }, stderr: "pipe", stdout: "pipe" });
    const get = (path: string, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { headers }).catch(() => undefined);
    const until = async <T>(what: string, f: () => T | Promise<T>) => {
      for (let i = 0; i < 400; i++, await Bun.sleep(20)) {
        const v = await f();
        if (v) return v;
      }
      throw new Error(`never: ${what}`);
    };
    return { p, get, until, starts: () => readFileSync(n, "utf8").length / 2, end: async (sig: NodeJS.Signals = "SIGTERM") => (p.kill(sig), { code: await p.exited, said: await new Response(p.stderr).text() }), clean: () => (p.kill("SIGKILL"), rmSync(d, { recursive: true, force: true })) };
  }

  test("three deaths and it holds: unhealthy, one plain page with the line, the updater's answer; and it stops at once", async () => {
    const k = await keep("exit 3", { pace: 0.02 }); // held for 6 s
    try {
      await k.until("held", async () => (await k.get("/health"))?.status === 503);
      expect(k.starts()).toBe(3);
      if (process.platform === "linux") expect(readFileSync(`/proc/${k.p.pid}/comm`, "utf8")).toBe("ducter-held\n"); // what ducter.sh looks for
      const en = await (await k.get("/"))!.text();
      expect(en.replace(/<\/?span>/g, "")).toContain(IMAGE_UPDATE.replaceAll("&", "&amp;"));
      expect(en).toContain("Everything of yours is still in your folder");
      expect(await (await k.get("/any/where", { "accept-language": "zh-CN,zh;q=0.9" }))!.text()).toContain("你的东西都还在文件夹里");
      const from = Date.now();
      const { code, said } = await k.end();
      expect(code).toBe(0);
      expect(Date.now() - from).toBeLessThan(2000);
      expect(said).toContain(IMAGE_UPDATE);
      expect(said).toContain("exit 3");
    } finally {
      k.clean();
    }
  });

  test("it is tried again by itself, and once it runs the page is gone", async () => {
    const k = await keep("[ $n -gt 4 ] || exit 1\nexec sleep 30", { env: { DUCTER_LOCALE: "zh" } });
    try {
      await k.until("it runs", () => k.starts() === 5);
      await k.until("no page", async () => !(await k.get("/health")));
      const { code, said } = await k.end();
      expect(code).toBe(143);
      expect(said).toContain("Ducter 又停了");
    } finally {
      k.clean();
    }
  });

  test("its own stop is no death: the code is passed on, and a stop that comes from inside too", async () => {
    const k = await keep("trap 'exit 7' TERM\nwhile :; do sleep 0.02; done");
    const out = await keep("sleep 0.5; exit 0"); // a minute is 60 ms
    try {
      await k.until("started", () => k.starts() === 1);
      await Bun.sleep(100);
      expect(await k.end()).toEqual({ code: 7, said: "" });
      expect(await out.p.exited).toBe(0);
      expect(out.starts()).toBe(1);
    } finally {
      k.clean(), out.clean();
    }
  });
});

/** A folder with an image's mark and programs in it: keep.py's choice among them. */
function box(image = "0.5.0") {
  const d = mkdtempSync(join(tmpdir(), "ducter-pick-"));
  const [data, mark, own] = [join(d, "data"), join(d, "mark"), join(d, "own")];
  mkdirSync(data);
  writeFileSync(mark, `${image}\n1\n`);
  const sh = (body: string) => `#!/bin/sh\n${body}\n`;
  writeFileSync(own, sh("echo own"), { mode: 0o755 });
  const put = (v: string, o: { over?: string; body?: string; mode?: number; marks?: string[] } = {}) => {
    const at = join(data, "program", o.over ?? image, v);
    mkdirSync(at, { recursive: true });
    writeFileSync(join(at, "ducter"), o.body ?? sh(`echo ${v} "$@"`), { mode: o.mode ?? 0o755 });
    for (const m of o.marks ?? []) writeFileSync(join(at, m), "");
    return join(at, "ducter");
  };
  const keep = (...args: string[]) => spawnSync("python3", ["-IS", join(root, "docker/keep.py"), `--data=${data}`, `--mark=${mark}`, ...args], { encoding: "utf8" });
  const pick = () => keep("--pick", own).stdout.trim().replace(own, "own").replace(join(data, "program") + "/", "");
  return { d, data, mark, own, put, keep, pick, sh, clean: () => rmSync(d, { recursive: true, force: true }) };
}

describe("which Ducter runs (D1300)", () => {
  const cases: [string, (b: ReturnType<typeof box>) => void, string][] = [
    ["an empty folder: the image's", () => {}, "own"],
    ["a newer one over this image", (b) => b.put("0.6.0"), "0.5.0/0.6.0/ducter"],
    ["the newest, by number and not by letter", (b) => ["0.6.0", "0.10.0", "0.9.9", "0.10.0-rc.1"].forEach((v) => b.put(v)), "0.5.0/0.10.0/ducter"],
    ["the image changed, newer or older: what was put over another one is nothing", (b) => (b.put("0.9.0", { over: "0.4.0" }), b.put("0.9.0", { over: "0.6.0" })), "own"],
    ["the image's own version, or an older one, is the image's", (b) => (b.put("0.5.0"), b.put("0.4.9"), b.put("0.5.0-rc.9")), "own"],
    ["one that didn't run here: the one before it", (b) => (b.put("0.6.0"), b.put("0.7.0", { marks: ["bad"] }), b.put("0.8.0", { marks: ["ok", "no"] })), "0.5.0/0.6.0/ducter"],
    ["half put in", (b) => (b.put("0.6.0.new"), b.put("0.6.0.old"), mkdirSync(join(b.data, "program/0.5.0/0.7.0"))), "own"],
    ["empty, or not to be run", (b) => (b.put("0.6.0", { body: "" }), b.put("0.7.0", { mode: 0o644 })), "own"],
    ["a folder where the program should be", (b) => mkdirSync(join(b.data, "program/0.5.0/0.6.0/ducter"), { recursive: true }), "own"],
    ["a link for the program", (b) => (mkdirSync(join(b.data, "program/0.5.0/0.6.0"), { recursive: true }), symlinkSync("/bin/sh", join(b.data, "program/0.5.0/0.6.0/ducter"))), "own"],
    ["a link for its folder", (b) => (b.put("0.6.0", { over: "0.1.0" }), mkdirSync(join(b.data, "program/0.5.0")), symlinkSync(join(b.data, "program/0.1.0/0.6.0"), join(b.data, "program/0.5.0/0.6.0"))), "own"],
    ["a link for all of it", (b) => (b.put("0.6.0", { over: "0.1.0" }), symlinkSync("0.1.0", join(b.data, "program/0.5.0"))), "own"],
    ["names that are no version", (b) => ["9", "9.9", "9.9.9 ", "9.9.9\n", " 9.9.9", "09.9.9", "9.9.9-", "9.9.9+x", "9.9.9-a b", "٩.٩.٩", "9999999999.0.0", "..."].forEach((v) => b.put(v)), "own"],
    ["a file where the folder should be", (b) => writeFileSync(join(b.data, "program"), "0.9.0"), "own"],
    ["an image that says no version, or something else", (b) => (b.put("0.6.0"), writeFileSync(b.mark, "../../x\n1\n")), "own"],
  ];
  test.each(cases)("%s", (_, set, want) => {
    const b = box();
    try {
      set(b);
      expect(b.pick()).toBe(want);
    } finally {
      b.clean();
    }
  });

  test("a line run in it is the same program, with what was asked; one that can't start leaves it to the image's", () => {
    const b = box();
    try {
      b.put("0.6.0");
      expect(b.keep("--once", b.own, "pair", "a b").stdout).toBe("0.6.0 pair a b\n");
      b.put("0.7.0", { body: "#!/no/such/thing\n" });
      expect(b.keep("--once", b.own, "pair").stdout).toBe("own\n");
    } finally {
      b.clean();
    }
  });
});

describe("a newer one that doesn't run here (D1300)", () => {
  /** keep.py over such a folder, until it ends; a minute is 0.6 s, or as asked (a Mac takes its time over each new program). */
  function runs(b: ReturnType<typeof box>, what = "up", pace = 0.01) {
    const r = spawnSync("python3", ["-IS", join(root, "docker/keep.py"), `--pace=${pace}`, `--data=${b.data}`, `--mark=${b.mark}`, b.own, what], { encoding: "utf8", env: { PATH: process.env.PATH!, DUCTER_HOST: "127.0.0.1", DUCTER_PORT: "0" } });
    return { code: r.status, said: r.stderr, ran: r.stdout.trim().split("\n") };
  }
  const marks = (b: ReturnType<typeof box>, v: string) => readdirSync(join(b.data, "program/0.5.0", v)).filter((n) => n !== "ducter").sort();
  const stays = (b: ReturnType<typeof box>, name: string) => b.sh(`echo ${name}\nsleep 0.8`); // longer than SOON
  const up = (b: ReturnType<typeof box>) => `mkdir -p "${b.data}/updates"; echo x >"${b.data}/updates/alive.json"`;

  test("three deaths: marked with why, and the one before it runs; then that one too, and the image's", () => {
    const b = box();
    try {
      writeFileSync(b.own, stays(b, "own"), { mode: 0o755 });
      b.put("0.6.0", { body: b.sh("echo 6\nexit 4") });
      b.put("0.7.0", { body: b.sh("echo 7\nkill -9 $$") });
      const r = runs(b);
      expect(r).toMatchObject({ code: 0, ran: ["7", "7", "7", "6", "6", "6", "own"] });
      expect(readFileSync(join(b.data, "program/0.5.0/0.7.0/bad"), "utf8")).toBe("it stopped 3 times (exit 137)");
      expect(r.said).toContain("Going back to 0.6.0.");
      expect(r.said).toContain("Going back to 0.5.0.");
    } finally {
      b.clean();
    }
  });

  test("it runs and never says it is up: ended, marked; one that says so is kept as good", () => {
    const b = box();
    try {
      writeFileSync(b.own, stays(b, "own"), { mode: 0o755 });
      b.put("0.6.0", { body: b.sh("trap '' TERM\necho 6\nwhile :; do sleep 0.02; done") });
      expect(runs(b, "up", 0.005).ran).toEqual(["6", "own"]);
      expect(marks(b, "0.6.0")).toEqual(["bad"]);
      b.put("0.7.0", { body: b.sh(`echo 7\nsleep 0.05\n${up(b)}\nsleep 0.8`) });
      expect(runs(b).ran).toEqual(["7"]);
      expect(marks(b, "0.7.0")).toEqual(["ok"]);
    } finally {
      b.clean();
    }
  });

  test("75 with a newer one in place starts that one at once; 75 with nothing new is a death like any other", () => {
    const b = box();
    try {
      const next = b.put("0.6.0", { body: stays(b, "6"), marks: ["ok"] });
      writeFileSync(b.own, b.sh(`echo own\nmv "${next}.later" "${next}" && exit 75`), { mode: 0o755 });
      spawnSync("mv", [next, `${next}.later`]);
      const r = runs(b);
      expect(r).toMatchObject({ code: 0, ran: ["own", "6"] });
      expect(r.said).toBe("Ducter 0.6.0 is in place. Starting it.\n");
      b.put("0.7.0", { body: b.sh("echo 7\nexit 75") });
      expect(runs(b).ran).toEqual(["7", "7", "7", "6"]);
    } finally {
      b.clean();
    }
  });

  test("a computer that does tasks: the same way back; its own end, refused by its home, ends the container with that code", () => {
    const b = box();
    try {
      writeFileSync(b.own, b.sh("echo own\nexit 3"), { mode: 0o755 });
      b.put("0.6.0", { body: b.sh("echo 6\nexit 9") });
      expect(runs(b, "worker")).toMatchObject({ code: 3, ran: ["6", "6", "6", "own"] });
      b.put("0.7.0", { body: b.sh("echo 7\nexit 3") });
      expect(runs(b, "worker")).toMatchObject({ code: 3, ran: ["7"] });
    } finally {
      b.clean();
    }
  });

  // Only Linux says whose child a process is, in /proc.
  test.if(process.platform === "linux")("what keeps its sessions goes on under the newer one; anything else left running ends", async () => {
    const b = box();
    try {
      writeFileSync(join(b.d, "hold"), `sleep 20\n`);
      b.put("0.6.0", { body: b.sh(`echo 6\npgrep -f "^sh hold" | wc -l\npgrep -f "^sleep 4321" | wc -l\npkill -f "^sh hold"\nsleep 0.8`), marks: ["ok", "no"] });
      writeFileSync(b.own, b.sh(`cd "${b.d}"\nsetsid sh hold >/dev/null 2>&1 &\nsetsid sleep 4321 >/dev/null 2>&1 &\nsleep 0.1\nrm "${b.data}/program/0.5.0/0.6.0/no"\nexit 75`), { mode: 0o755 });
      expect(runs(b).ran.map((l) => l.trim())).toEqual(["6", "1", "0"]);
    } finally {
      b.clean();
    }
  });

  test("a mark that can't be written is kept in mind", () => {
    const b = box();
    try {
      writeFileSync(b.own, stays(b, "own"), { mode: 0o755 });
      b.put("0.6.0", { body: b.sh("echo 6\nexit 4") });
      chmodSync(join(b.data, "program/0.5.0/0.6.0"), 0o555);
      expect(runs(b).ran).toEqual(["6", "6", "6", "own"]);
    } finally {
      chmodSync(join(b.data, "program/0.5.0/0.6.0"), 0o755);
      b.clean();
    }
  });
});

describe("the files agree", () => {
  const dockerfile = read("docker/Dockerfile");
  const compose = read("docker/compose.yaml");

  test("the mark, the folder and the port are the ones the program knows", () => {
    expect(dockerfile).toContain(`printf '%s\\n' "$VERSION" ${IMAGE_LEVEL} >${IMAGE_MARK}`);
    expect(dockerfile).toContain(`HOME=${IMAGE_DATA} `);
    expect(read("docker/ducter.sh")).toContain(`data=${IMAGE_DATA}\n`);
    expect(compose).toContain(`:${IMAGE_DATA}"]`);
    expect(compose).toContain('ports: ["7777:7777"]');
  });

  test("the compose file people copy is this one, in the docs and the design", () => {
    for (const f of ["docs/install.md", "design/box.md"]) expect(read(f)).toContain("```yaml\n" + compose + "```");
  });

  test("the image has exactly what the program says Ducter's own browser needs", () => {
    const from = dockerfile.indexOf("(CHROME_PACKAGES in");
    const run = dockerfile.slice(dockerfile.indexOf("--no-install-recommends", from) + "--no-install-recommends".length, dockerfile.indexOf("&& rm", from));
    // Debian 13 gave some of them another name, for 64-bit time.
    const has = run.split(/[\s\\]+/).filter(Boolean).map((p) => p.replace(/t64(?=-|$)/, ""));
    expect(from).toBeGreaterThan(0);
    expect(has.sort()).toEqual([...CHROME_PACKAGES].sort());
  });

  test("nothing root runs in it comes from the folder first (D1300)", () => {
    expect(/\n {4}PATH=(\S+) /.exec(dockerfile)![1]!.split(":").at(-1)).toBe("/data/.local/bin");
    expect(dockerfile).toContain('ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/ducter"');
    expect(dockerfile).toContain("CMD /usr/bin/curl -q ");
    const sh = read("docker/ducter.sh");
    expect(sh.indexOf("\nPATH=/usr/sbin:/usr/bin:/sbin:/bin\n")).toBeLessThan(sh.indexOf("$("));
  });

  test("what the image provides is a number somebody decided on (IMAGE_LEVEL in packages/protocol/src/image.ts)", () => {
    // These files changed: does a Ducter of this version need the change to run? Then raise IMAGE_LEVEL (and the
    // Dockerfile's number), and containers ask for the new image. If an older image does as well, only put the new sum here.
    const sum = createHash("sha256");
    for (const f of ["Dockerfile", "ducter.sh", "keep.py", "fence.py"]) sum.update(read(`docker/${f}`));
    expect({ level: IMAGE_LEVEL, files: sum.digest("hex").slice(0, 16) }).toEqual({ level: 1, files: "124a5b4c844cce42" });
  });

  test("a release says what it needs of the image, in its own list of sums", () => {
    expect(read(".github/workflows/release.yml")).toContain("# ducter-image $(");
  });

  test("the line that gets a newer image is the docs' and both apps'", () => {
    for (const f of ["docker/keep.py", "docs/install.md", "apps/web/src/update-lines.ts", "apps/desktop/internal/views/devupdate.go", "packages/cli/src/i18n.ts"]) expect(read(f)).toContain(IMAGE_UPDATE);
  });

  test("a release's image takes the released tarballs, after the release, and can't fail it", () => {
    const release = read(".github/workflows/release.yml");
    const at = release.indexOf("\n  image:\n");
    const arm = release.slice(release.indexOf("\n  image-arm64:\n"), at);
    const job = release.slice(at);
    // Both CPUs open a page for real before either is pushed.
    expect(job).toContain("needs: [meta, release, image-arm64]");
    expect(job).toContain("if: needs.image-arm64.outputs.ok == 'true'");
    expect(arm).toContain("runs-on: ubuntu-24.04-arm");
    expect(arm.indexOf("image-check.sh")).toBeLessThan(arm.indexOf("ok=true"));
    for (const j of [arm, job]) {
      expect(j).toContain("continue-on-error: true");
      expect(j).toContain("sh scripts/ci/released-linux.sh ");
      expect(j.replace(/bash scripts\/ci\/image-check\.sh/g, "")).not.toContain("image-check.sh"); // it is bash's (dash has no pipefail)
    }
    expect(read("scripts/ci/released-linux.sh")).toContain("sha256sum -c -");
    expect(release.match(/packages: write/g)).toHaveLength(1);
    expect(release.indexOf("packages: write")).toBeGreaterThan(release.indexOf("\n  image:\n"));
    for (const f of ["scripts/ci/image.sh", "scripts/ci/image-check.sh", "scripts/ci/image-update-check.sh"]) expect(existsSync(join(root, f))).toBe(true);
  });
});

describe("the updater beside it (D1232)", () => {
  const file = read("docker/Dockerfile");
  const label = (k: string) => new RegExp(`com\\.centurylinklabs\\.watchtower\\.${k.replaceAll(".", "\\.")}="([^"]*)"`).exec(file)?.[1];
  test("the image says who may replace it, and what to ask first", () => {
    expect(["scope", "enable", "lifecycle.pre-check", "lifecycle.pre-update", "lifecycle.pre-update-timeout"].map(label)).toEqual(["ducter", "true", "/usr/local/bin/ducter updater look", "/usr/local/bin/ducter updater ready", "1"]);
  });
  test("nobody is asked for Docker's socket any more, in the file people copy or in the docs (D1300)", () => {
    for (const f of ["docker/compose.yaml", "docs/install.md"]) expect(read(f)).not.toContain("docker.sock");
  });
});
