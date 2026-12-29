// The container image (docker/, design/box.md): its start step with the system's commands faked, and
// what its files say to each other. The image itself is built and run by scripts/ci/image-check.sh.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHROME_PACKAGES } from "@ducter/core/src/browser/chrome.ts";
import { IMAGE_DATA, IMAGE_MARK, IMAGE_UPDATE } from "@ducter/protocol/src/image.ts";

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
    fake("grep", `[ "$*" != "\${*#*ducter-held}" ] && exit ${o.held ? 0 : 1}\nexec /usr/bin/grep "$@"`);
    fake("ducter-real", `${log}`);
    const script = join(d, "ducter.sh");
    const text = read("docker/ducter.sh").replace("data=/data", `data=${data}`).replace("ducter=/usr/local/lib/ducter/ducter", `ducter=${join(bin, "ducter-real")}`).replace("keep=/usr/local/lib/ducter/keep.py", "keep=env").replaceAll("/etc/passwd", passwd);
    // `test` is a shell builtin: only the start step's own check, as that user, goes through the fake.
    writeFileSync(script, text.replace("$as test -w", `$as ${join(bin, "test")} -w`).replaceAll("setpriv --reuid", "trace setpriv --reuid"));
    fake("trace", `echo "$*" >>"${calls}"\nexec "$@"`);
    chmodSync(script, 0o755);
    const r = spawnSync("sh", [script, ...(o.args ?? ["up", "--headless"])], { env: { PATH: `${bin}:/usr/bin:/bin`, ...(o.locale ? { DUCTER_LOCALE: o.locale } : {}) }, encoding: "utf8" });
    const did = readFileSync(calls, "utf8").replaceAll(d, "").trim().split("\n");
    return { code: r.status, said: r.stderr.replaceAll(d, "").trim(), out: r.stdout, did, last: did.at(-1), passwd: readFileSync(passwd, "utf8").replaceAll(d, "") };
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}
const drop = (r: { did: string[] }) => r.did.filter((l) => l.startsWith("setpriv")).at(-1);

describe("who Ducter runs as", () => {
  test("an empty folder of root's goes to user 1000, the folder alone", () => {
    const r = start({});
    expect(r.did.filter((l) => l.startsWith("chown"))).toEqual(["chown 1000:1000 /data"]);
    expect(drop(r)).toBe("setpriv --reuid 1000 --regid 1000 --clear-groups /bin/ducter-real up --headless");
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
    expect(r.did).toEqual(["ducter-real up --headless"]);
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
    expect(drop(start({ owner: "1234:100", args: ["--container", "up", "--headless"] }))).toBe("setpriv --reuid 1234 --regid 100 --clear-groups env /bin/ducter-real up --headless");
    expect(start({ as: "1026:100", owner: "1026:100", args: ["--container", "up"] })).toMatchObject({ code: 0, last: "ducter-real up" });
    expect(drop(start({ owner: "1234:100", args: ["--container", "pair"] }))).toEndWith("--clear-groups /bin/ducter-real pair");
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

describe("the files agree", () => {
  const dockerfile = read("docker/Dockerfile");
  const compose = read("docker/compose.yaml");

  test("the mark, the folder and the port are the ones the program knows", () => {
    expect(dockerfile).toContain(`>${IMAGE_MARK}`);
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
    for (const f of ["scripts/ci/image.sh", "scripts/ci/image-check.sh"]) expect(existsSync(join(root, f))).toBe(true);
  });
});

describe("the updater beside it (D-PENDING-UPDATER)", () => {
  const file = read("docker/Dockerfile");
  const label = (k: string) => new RegExp(`com\\.centurylinklabs\\.watchtower\\.${k.replaceAll(".", "\\.")}="([^"]*)"`).exec(file)?.[1];
  test("the image says who may replace it, and what to ask first", () => {
    expect(["scope", "enable", "lifecycle.pre-check", "lifecycle.pre-update", "lifecycle.pre-update-timeout"].map(label)).toEqual(["ducter", "true", "ducter updater look", "ducter updater ready", "1"]);
  });
  test("the docs' lines are that updater's: its scope, labels only, asking first, a pinned version, never Ducter with the socket", () => {
    const part = /```yaml\n( {2}updates:[\s\S]*?)```/.exec(read("docs/install.md"))![1]!;
    for (const want of [/watchtower:\d+\.\d+\.\d+\n/, /watchtower\.scope: ducter/, /LABEL_ENABLE: "true"/, /LIFECYCLE_HOOKS: "true"/]) expect(part).toMatch(want);
    expect(part.split("docker.sock").length).toBe(3);
    expect(read("docker/compose.yaml")).not.toContain("docker.sock");
  });
});
