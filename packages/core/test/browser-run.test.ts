// How Ducter starts a Chrome (D1228): its own sandbox stays on an ordinary computer; in the container
// image, where Docker allows none, a fence of files stands in. The real thing runs in scripts/ci/image-check.sh.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { quitStale, sandboxBlocked } from "../src/browser/chrome.ts";
import { downloadName, movedDownloads } from "../src/browser/downloads.ts";
import { chromeRun, chromeWall, downloadsOf, FENCE, keepFromChrome, askHere, type RunSys } from "../src/browser/run.ts";
import type { CdpConn, CdpEvent } from "../src/browser/cdp.ts";
import { computerSeen, containerYes, keepContainerYes } from "../src/browser/container-yes.ts";
import { NOT_CARRIED, CONTAINER_YES } from "../src/move-state.ts";
import { tempDir } from "./helpers.ts";

let td: ReturnType<typeof tempDir>;
beforeEach(() => void (td = tempDir()));
afterEach(() => td.cleanup());

const sys = (o: Partial<RunSys> = {}): RunSys => ({ image: true, works: () => false, exists: () => true, real: (p) => p, tmp: td.dir, env: { PATH: "/usr/bin", TZ: "Asia/Shanghai", SOME_API_KEY: "not-a-key" }, ...o });
const args = ["--mute-audio", "about:blank"];
const isFence = (argv: string[]) => argv[0] === FENCE;

describe("an ordinary computer", () => {
  test("keeps Chrome's sandbox, whatever would work; root goes without, as before", () => {
    const here = sys({ image: false, works: () => { throw new Error("nothing is tried here"); } });
    expect(chromeRun("/c/chrome", args, { write: ["/p"], sys: here })).toEqual({ argv: ["/c/chrome", ...args] });
    expect(chromeRun("/c/chrome", args, { root: true, write: ["/p"], sys: here })).toEqual({ argv: ["/c/chrome", "--no-sandbox", ...args] });
  });
});

describe("the container image", () => {
  test("a container that allows namespaces keeps Chrome's sandbox", () => {
    const r = chromeRun("/c/chrome", args, { write: ["/p"], sys: sys({ works: (a) => a[0] === "unshare" }) });
    expect(r).toEqual({ argv: ["/c/chrome", "--disable-dev-shm-usage", ...args] });
  });

  test("Docker's default: no sandbox, inside the fence, with none of Ducter's own keys", () => {
    keepFromChrome(7777);
    const profile = "/data/.ducter/browser-profiles/default";
    const r = chromeRun("/data/.ducter/browser/1/chrome-linux64/chrome", args, { write: [profile, downloadsOf(profile)], sys: sys({ works: isFence }) });
    const tmp = join(td.dir, "ducter-browser");
    const cut = r.argv.indexOf("--");
    expect(r.argv[0]).toBe(FENCE);
    expect(r.argv.slice(cut + 1)).toEqual(["/data/.ducter/browser/1/chrome-linux64/chrome", "--no-sandbox", "--disable-dev-shm-usage", ...args]);
    const words = (w: string) => r.argv.slice(1, cut).filter((_, i, all) => all[i - 1] === w);
    expect(words("--read").filter((p) => p.startsWith("/data"))).toEqual(["/data/.ducter/browser/1/chrome-linux64"]);
    expect(words("--write")).toEqual([profile, "/data/.ducter/browser/downloads/default", tmp]);
    expect(words("--read")).not.toContain("/proc"); // other programs' command lines
    expect(words("--not-port")).toEqual(["7777"]);
    expect(r.env).toEqual({ PATH: "/usr/bin", TZ: "Asia/Shanghai", HOME: tmp, TMPDIR: tmp });
    expect(existsSync(tmp)).toBe(true);
  });

  test("where no fence can stand, no Chrome starts until the person has said so", () => {
    const none = sys();
    expect(chromeWall({ sys: none })).toBe("none");
    expect(() => chromeRun("/c/chrome", args, { write: ["/p"], sys: none })).toThrow("nobody has said");
    const r = chromeRun("/c/chrome", args, { write: ["/p"], bare: true, sys: none });
    expect(r.argv).toEqual(["/c/chrome", "--no-sandbox", "--disable-dev-shm-usage", ...args]);
    expect(r.env).not.toHaveProperty("SOME_API_KEY");
  });

  test("上网 asks once per computer in the image, fence or not, and one question at most", () => {
    const none = sys();
    const fence = sys({ works: (argv) => argv[0] === FENCE });
    const spaces = sys({ works: () => true });
    expect([fence, spaces, none].map((s) => askHere(td.dir, s))).toEqual(["experiment", "experiment", "unfenced"]);
    keepContainerYes(td.dir, "fence");
    expect([fence, spaces].map((s) => askHere(td.dir, s))).toEqual([undefined, undefined]);
    expect(askHere(td.dir, none)).toBe("unfenced"); // a yes to a fenced Chrome is none to a bare one
    keepContainerYes(td.dir, "none");
    expect([fence, spaces, none].map((s) => askHere(td.dir, s))).toEqual([undefined, undefined, undefined]);
    keepContainerYes(td.dir, undefined);
    expect(askHere(td.dir, fence)).toBe("experiment");
    expect(askHere(td.dir, sys({ image: false }))).toBeUndefined(); // an ordinary computer is asked nothing
  });

  test("the yes is this computer's: another one, a copied folder or a file put back asks again; a rename here doesn't", () => {
    keepContainerYes(td.dir, "none", "nas-a");
    expect(containerYes(td.dir, "nas-a")).toBe("none");
    expect(containerYes(td.dir, "nas-b")).toBeUndefined();
    const copy = join(td.dir, "copy");
    cpSync(join(td.dir, CONTAINER_YES), join(copy, CONTAINER_YES)); // the same model of NAS, the folder copied over
    expect(containerYes(copy, "nas-a")).toBeUndefined();
    const moved = join(td.dir, "moved");
    mkdirSync(moved);
    renameSync(join(td.dir, CONTAINER_YES), join(moved, CONTAINER_YES));
    expect(containerYes(moved, "nas-a")).toBe("none");
    writeFileSync(join(copy, CONTAINER_YES), "true");
    expect(containerYes(copy, "nas-a")).toBeUndefined();
    expect(NOT_CARRIED.has(CONTAINER_YES)).toBe(true); // moves and backups leave it
    const board = (name: string) => computerSeen((p) => (p.endsWith("product_name") ? name : ""));
    expect(board("DS920+")).toBe(board("DS920+"));
    expect(board("DS920+")).not.toBe(board("DS923+"));
  });

  test("never the line for Ubuntu's AppArmor: there is no sudo", () => {
    expect(sandboxBlocked({ image: true, read: () => "1", exists: () => false })).toBe(false);
  });

  test("the lock of the container this one replaced goes; one of this container's stays Chrome's to judge", async () => {
    const lock = join(td.dir, "SingletonLock");
    const locked = (target: string) => (mkdirSync(td.dir, { recursive: true }), symlinkSync(target, lock));
    const here = { image: true, host: "new-box" };
    const nobody = async () => ({ code: 1, out: "" });
    locked("old-box-41");
    await quitStale(td.dir, nobody, here);
    expect(() => lstatSync(lock)).toThrow();
    locked("new-box-41");
    await quitStale(td.dir, nobody, here);
    expect(lstatSync(lock).isSymbolicLink()).toBe(true);
  });

  test("on a computer, another name in the lock is left alone", async () => {
    symlinkSync("other-mac-41", join(td.dir, "SingletonLock"));
    await quitStale(td.dir, async () => ({ code: 1, out: "" }), { image: false, host: "this-mac" });
    expect(lstatSync(join(td.dir, "SingletonLock")).isSymbolicLink()).toBe(true);
  });
});

describe("a fenced Chrome's downloads", () => {
  const conn = () => {
    const sent: { method: string; params: any }[] = [];
    const fns = new Set<(e: CdpEvent) => void>();
    const cdp: CdpConn = { send: async (method, params = {}) => (sent.push({ method, params }), {}), on: (fn) => (fns.add(fn), () => fns.delete(fn)), onClose: () => () => {}, closed: () => false, close() {} };
    return { cdp, sent, say: (method: string, params: object) => fns.forEach((f) => f({ method, params })) };
  };

  test("land in the task's folder by Ducter's hand; a link, or a path for a name, gets nowhere", async () => {
    const mine = join(td.dir, "mine");
    const task = join(td.dir, "scratch", "t1");
    writeFileSync(join(td.dir, "secret"), "not a key");
    const c = conn();
    const cdp = movedDownloads(c.cdp, mine);
    const got: any[] = [];
    cdp.on((e) => got.push(e.params));
    await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: task, eventsEnabled: true });
    expect(c.sent[0]!.params).toEqual({ behavior: "allowAndName", downloadPath: mine, eventsEnabled: true });
    const land = (guid: string, name: string, make: () => void) => {
      c.say("Browser.downloadWillBegin", { guid, suggestedFilename: name });
      make();
      c.say("Browser.downloadProgress", { guid, state: "completed", filePath: join(mine, guid) });
      return got.at(-1);
    };
    expect(land("a-1", "report.pdf", () => writeFileSync(join(mine, "a-1"), "one"))).toMatchObject({ state: "completed", filePath: join(task, "report.pdf") });
    expect(land("a-2", "../../.bashrc", () => writeFileSync(join(mine, "a-2"), "two"))).toMatchObject({ filePath: join(task, "bashrc") });
    expect(land("a-3", "report.pdf", () => writeFileSync(join(mine, "a-3"), "three"))).toMatchObject({ filePath: join(task, "report (1).pdf") });
    expect(land("a-4", "x.txt", () => symlinkSync(join(td.dir, "secret"), join(mine, "a-4"))).state).toBe("canceled");
    expect(land("../secret", "y.txt", () => {}).state).toBe("canceled");
    expect(readFileSync(join(td.dir, "secret"), "utf8")).toBe("not a key");
    expect(readdirSync(task).sort()).toEqual(["bashrc", "report (1).pdf", "report.pdf"]);
    expect(downloadName("..")).toBe("download");
  });
});
