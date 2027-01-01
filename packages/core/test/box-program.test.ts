// D1300: a Ducter in its container puts a newer one into the person's folder. The release is a fake one on disk, the
// choice is docker/keep.py's own (`--pick`), and no container is needed: scripts/ci/image-check.sh has the real one.
import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { boxHeard, boxOf, boxSays, programOf, settlePrograms, tidyPrograms, triedIn, type Box } from "../src/box-program.ts";
import { assetName, imageNeeds, readResult, realSys, runUpdate, sumFor, updateHow, writeResult, type RunInput, type UpdateSys } from "../src/update.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** A container whose image is 0.5.0, and the releases there are. `says`: what each one's program answers to --version. */
function container(o: { gives?: number; kept?: boolean } = {}) {
  const d = mkdtempSync(join(tmpdir(), "ducter-box-"));
  dirs.push(d);
  const own = join(d, "own");
  writeFileSync(own, "#!/bin/sh\n", { mode: 0o755 });
  writeFileSync(join(d, "mark"), "0.5.0\n1\n");
  const box: Box = {
    dataDir: join(d, "data"),
    image: "0.5.0",
    gives: o.gives ?? 1,
    kept: o.kept ?? true,
    pick: ["python3", "-IS", join(import.meta.dir, "../../../docker/keep.py"), `--data=${join(d, "data")}`, `--mark=${join(d, "mark")}`, "--pick", own],
  };
  mkdirSync(box.dataDir);
  const got: string[] = [];
  const needs = { n: 1 as number | undefined };
  const body = { of: (v: string) => `#!/bin/sh\necho 'ducter ${v} {"checks":[]}'\n` };
  const archive = (v: string) => {
    const name = assetName(v, "x64");
    const at = join(d, "rel", v);
    if (!existsSync(join(at, name))) {
      const inner = name.replace(".tar.gz", "");
      mkdirSync(join(at, inner), { recursive: true });
      writeFileSync(join(at, inner, "ducter"), body.of(v), { mode: 0o755 });
      Bun.spawnSync(["tar", "-czf", name, inner], { cwd: at });
    }
    return join(at, name);
  };
  const sys: UpdateSys = {
    ...realSys,
    freeBytes: () => 10e9,
    fetch: async (url) => {
      const v = /\/v([^/]+)\/SHA256SUMS\.txt$/.exec(url)![1]!;
      const sum = createHash("sha256").update(readFileSync(archive(v))).digest("hex");
      return new Response(`${sum}  ${assetName(v, "x64")}\n${needs.n === undefined ? "" : `# ducter-image ${needs.n}\n`}`);
    },
    download: async (url, file) => {
      const v = /\/v([^/]+)\//.exec(url)![1]!;
      got.push(v);
      copyFileSync(archive(v), file);
      return { ok: true, size: readFileSync(file).length };
    },
  };
  const update = (to: string, x: Partial<RunInput> = {}) => runUpdate(sys, { dataDir: box.dataDir, current: "0.5.0", to, arch: "x64", platform: "linux", execPath: own, role: "home", port: 1, env: {}, box, ...x });
  const next = () => Bun.spawnSync(box.pick).stdout.toString().trim();
  return { box, own, update, next, got, needs, body, sys, is: (v: string) => programOf(box, v), marks: (v: string) => readdirSync(dirname(programOf(box, v))).filter((n) => n !== "ducter") };
}

describe("an update of a Ducter in its container", () => {
  test("checked, put in the folder beside the image's, and the next start is it; nothing of the download stays", async () => {
    const c = container();
    const phases: string[] = [];
    expect(await c.update("0.6.0", { settle: async () => undefined, onPhase: (p) => phases.push(p) })).toEqual({ ok: true, restarting: true });
    expect(c.next()).toBe(c.is("0.6.0"));
    expect(readFileSync(c.is("0.6.0"), "utf8")).toBe(c.body.of("0.6.0"));
    expect([...new Set(phases)]).toEqual(["downloading", "verifying", "waiting", "restarting"]);
    expect(readResult(c.box.dataDir)).toMatchObject({ from: "0.5.0", to: "0.6.0", ok: true });
    expect(existsSync(join(c.box.dataDir, "updates/0.6.0"))).toBe(false);
    expect(readFileSync(c.own, "utf8")).toBe("#!/bin/sh\n"); // the image's own is never touched
  });

  test("a version that needs more than the image has is never downloaded", async () => {
    const c = container();
    c.needs.n = 2;
    expect(await c.update("0.6.0")).toMatchObject({ ok: false, reason: "image" });
    expect(c.got).toEqual([]);
    expect(c.next()).toBe(c.own);
    // A release from before the number, and any other computer, are as they were.
    c.needs.n = undefined;
    expect(await c.update("0.6.0")).toMatchObject({ ok: true });
  });

  test("no room, a program that isn't what it says, or one that can't run there: the old one stays, and why", async () => {
    const c = container();
    c.sys.freeBytes = () => 1e6;
    expect(await c.update("0.6.0")).toMatchObject({ ok: false, reason: "disk" });
    c.sys.freeBytes = () => 10e9;
    c.body.of = () => "#!/bin/sh\necho ducter 0.1.0\n";
    expect(await c.update("0.7.0")).toMatchObject({ ok: false, reason: "selfcheck" });
    const run = c.sys.run;
    c.sys.run = async (argv, o) => (argv[1] === "--version" ? { code: -1, out: "EACCES: permission denied, posix_spawn" } : run(argv, o));
    expect(await c.update("0.8.0")).toMatchObject({ ok: false, reason: "noexec" });
    expect(c.next()).toBe(c.own);
    expect(readResult(c.box.dataDir)).toBeUndefined();
  });

  test("a folder no program can run from is known before anything is downloaded", async () => {
    const c = container();
    const run = c.sys.run;
    c.sys.run = async (argv, o) => (argv.includes("--can") ? { code: 0, out: "no\n" } : run(argv, o));
    expect(await c.update("0.6.0")).toMatchObject({ ok: false, reason: "noexec" });
    expect([c.got, c.box.cant, boxSays(c.box)]).toEqual([[], true, { gives: 1, tried: [], cant: true }]);
    c.sys.run = run;
    expect(await c.update("0.6.0")).toMatchObject({ ok: true });
    expect(c.box.cant).toBe(false);
  });

  test("work that doesn't end: nothing is put in", async () => {
    const c = container();
    expect(await c.update("0.6.0", { settle: async () => ({ ok: false, reason: "busy" }) })).toMatchObject({ reason: "busy" });
    expect(c.next()).toBe(c.own);
    expect(existsSync(c.is("0.6.0"))).toBe(false);
  });

  test("going back is a person's own word: to the one before without a download, to the image's own, never under it", async () => {
    const c = container();
    await c.update("0.6.0");
    await c.update("0.7.0", { current: "0.6.0" });
    c.got.length = 0;
    expect(await c.update("0.6.0", { current: "0.7.0" })).toMatchObject({ reason: "downgrade" });
    expect(await c.update("0.6.0", { current: "0.7.0", explicit: true })).toMatchObject({ ok: true });
    expect(c.next()).toBe(c.is("0.6.0"));
    expect(await c.update("0.5.0", { current: "0.6.0", explicit: true })).toMatchObject({ ok: true });
    expect(c.next()).toBe(c.own);
    expect(c.got).toEqual([]);
    expect(await c.update("0.4.0", { explicit: true })).toMatchObject({ ok: false, reason: "under_image" });
    // And forward again, by a tap: taken anew, its mark gone.
    expect(await c.update("0.7.0")).toMatchObject({ ok: true });
    expect(c.got).toEqual(["0.7.0"]);
    expect(c.next()).toBe(c.is("0.7.0"));
    expect(c.marks("0.7.0")).toEqual([]);
  });

  test("a folder that leads elsewhere is not followed: what it led to stays as it was", async () => {
    const c = container();
    const theirs = join(c.box.dataDir, "..", "theirs");
    mkdirSync(join(theirs, "0.1.0"), { recursive: true });
    symlinkSync(theirs, join(c.box.dataDir, "program"));
    tidyPrograms(c.box, "0.5.0");
    expect(readdirSync(theirs)).toEqual(["0.1.0"]);
    expect(await c.update("0.6.0")).toMatchObject({ ok: true });
    expect(readdirSync(theirs)).toEqual(["0.1.0"]);
    expect(c.next()).toBe(c.is("0.6.0"));
  });

  test("one that is here and can't run is fetched again, and replaced with its marks", async () => {
    const c = container();
    await c.update("0.6.0");
    writeFileSync(c.is("0.6.0"), "\x7fELF another processor's", { mode: 0o755 });
    writeFileSync(join(dirname(c.is("0.6.0")), "ok"), "");
    expect(c.next()).toBe(c.own); // it can't be started
    expect(await c.update("0.6.0")).toEqual({ ok: true, restarting: true });
    expect([c.got, c.marks("0.6.0"), readFileSync(c.is("0.6.0"), "utf8")]).toEqual([["0.6.0", "0.6.0"], [], c.body.of("0.6.0")]);
    // Nor does what is fetched run: that is said, and nothing ends for it.
    writeFileSync(c.is("0.6.0"), "\x7fELF", { mode: 0o755 });
    expect(await c.update("0.6.0", { base: "http://gone.test" })).toMatchObject({ ok: false });
  });

  test("a line run in the container puts it in for the next start, and ends nothing", async () => {
    expect(await container({ kept: false }).update("0.6.0")).toMatchObject({ ok: true, restarting: false });
  });
});

describe("after a start", () => {
  test("one that didn't run here is an update that failed, once; by itself it isn't tried again", async () => {
    const c = container();
    await c.update("0.6.0");
    writeFileSync(join(dirname(c.is("0.6.0")), "bad"), "it stopped 3 times (exit 4)\u001b[2J");
    settlePrograms(c.box, "0.5.0");
    expect(readResult(c.box.dataDir)).toMatchObject({ from: "0.5.0", to: "0.6.0", ok: false, rolledBack: true, reason: "health", detail: "it stopped 3 times (exit 4)[2J" });
    expect(c.marks("0.6.0")).toEqual(["no"]);
    expect(triedIn(c.box)).toEqual(["0.6.0"]);
    writeResult(c.box.dataDir, { ...readResult(c.box.dataDir)!, reported: true });
    settlePrograms(c.box, "0.5.0");
    expect(readResult(c.box.dataDir)).toMatchObject({ reported: true }); // not said twice
  });

  test("put in, and then the image was changed: it is over, and nothing failed", async () => {
    const c = container();
    await c.update("0.6.0");
    settlePrograms({ ...c.box, image: "0.5.1" }, "0.5.0");
    expect(readResult(c.box.dataDir)).toMatchObject({ ok: true, reported: true });
  });

  test("going back to one that can't open the conversation: this one went on, and the card says so", async () => {
    const c = container();
    await c.update("0.6.0");
    await c.update("0.5.0", { current: "0.6.0", explicit: true });
    settlePrograms(c.box, "0.6.0");
    expect(readResult(c.box.dataDir)).toMatchObject({ from: "0.6.0", to: "0.5.0", ok: false, rolledBack: true, detail: "0.5.0 is too old for what is in the folder" });
  });

  test("a newer image that is older than what is here: it is kept, and the next one goes in over the new image", async () => {
    const c = container();
    await c.update("0.7.0");
    writeFileSync(join(c.box.dataDir, "..", "mark"), "0.6.0\n1\n");
    const box = { ...c.box, image: "0.6.0" };
    expect(c.next()).toBe(programOf(box, "0.7.0"));
    tidyPrograms(box, "0.7.0");
    expect(c.next()).toEndWith("0.5.0/0.7.0/ducter");
    writeFileSync(join(dirname(programOf(box, "0.7.0")), "no"), "");
    expect(triedIn(box)).toEqual(["0.7.0"]);
    expect(await c.update("0.7.0", { box, current: "0.6.0" })).toMatchObject({ ok: true });
    expect([c.next().endsWith("0.6.0/0.7.0/ducter"), triedIn(box), existsSync(join(c.box.dataDir, "program/0.5.0/0.7.0"))]).toEqual([true, [], false]);
  });

  test("a good one a person went back from stays until the older one has run well: it is the way back", async () => {
    const c = container();
    await c.update("0.7.0");
    const at = (v: string) => dirname(c.is(v));
    writeFileSync(join(at("0.7.0"), "ok"), "");
    await c.update("0.6.0", { current: "0.7.0", explicit: true });
    expect([c.next(), c.marks("0.7.0").sort()]).toEqual([c.is("0.6.0"), ["no", "ok"]]);
    tidyPrograms(c.box, "0.6.0");
    expect(existsSync(join(at("0.7.0"), "ducter"))).toBe(true);
    writeFileSync(join(at("0.6.0"), "ok"), "");
    tidyPrograms(c.box, "0.6.0");
    expect(existsSync(join(at("0.7.0"), "ducter"))).toBe(false);
  });

  test("which of two copies goes doesn't hang on the order the disk lists the images in", () => {
    for (const older of ["0.4.0", "0.4.1", "0.4.2", "0.3.0", "0.2.0", "0.1.0"]) {
      const c = container();
      for (const v of ["0.16.0", "0.17.0", "0.18.0"]) {
        mkdirSync(join(c.box.dataDir, "program/0.5.0", v), { recursive: true });
        writeFileSync(join(c.box.dataDir, "program/0.5.0", v, "ducter"), "x");
      }
      mkdirSync(join(c.box.dataDir, "program", older, "0.16.0"), { recursive: true });
      tidyPrograms(c.box, "0.18.0");
      expect(readdirSync(join(c.box.dataDir, "program"))).toEqual(["0.5.0"]);
      expect(readdirSync(join(c.box.dataDir, "program/0.5.0")).sort()).toEqual(["0.17.0", "0.18.0"]);
    }
  });

  test("the one that runs and the one before stay; of a marked one the mark; what was for another image goes", async () => {
    const c = container();
    for (const v of ["0.6.0", "0.7.0", "0.8.0", "0.9.0"]) await c.update(v);
    writeFileSync(join(dirname(c.is("0.9.0")), "no"), "");
    for (const n of ["0.4.0/0.6.0", "0.6.0/0.9.9", "0.5.0/0.9.1.new"]) mkdirSync(join(c.box.dataDir, "program", n), { recursive: true });
    tidyPrograms(c.box, "0.8.0");
    expect(readdirSync(join(c.box.dataDir, "program"))).toEqual(["0.5.0"]);
    expect(readdirSync(join(c.box.dataDir, "program/0.5.0")).sort()).toEqual(["0.7.0", "0.8.0", "0.9.0"]);
    expect(c.marks("0.9.0")).toEqual(["no"]);
    expect(existsSync(c.is("0.9.0"))).toBe(false);
  });
});

test("it updates itself only when what started it starts it again; the number is read from a comment every other reader passes over", () => {
  const box = container().box;
  const at = { compiled: true, platform: "linux", execPath: "/usr/local/lib/ducter/ducter", image: true };
  expect(updateHow(at)).toBe("image"); // an image from before this
  expect(updateHow({ ...at, box })).toBe("self");
  expect(updateHow({ ...at, box: { ...box, kept: false } })).toBe("image");
  expect(boxOf(box.dataDir)).toBeUndefined(); // no container here
  const list = `${"a".repeat(64)}  ducter-0.6.0-linux-x64.tar.gz\n# ducter-image 12\n`;
  expect([imageNeeds(list), imageNeeds("# ducter-image x\n"), sumFor(list, "ducter-0.6.0-linux-x64.tar.gz")]).toEqual([12, 0, "a".repeat(64)]);
  expect(boxHeard({ gives: 1, tried: ["0.6.0", 7] })).toEqual({ gives: 1, tried: ["0.6.0"] });
  expect(boxHeard({ gives: 1, tried: [], cant: true })).toEqual({ gives: 1, tried: [], cant: true });
  expect(boxHeard({ gives: "1" })).toBeUndefined();
});
