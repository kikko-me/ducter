// D1211 (design/move.md §3): work stays with its folder. What the Log said on "local" before Ducter moved is read
// as the computer it left, for every move in a row, and is "local" again on the way back.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDeviceAuth } from "../src/auth.ts";
import { movedReader, type HomeMove } from "../src/home-moves.ts";
import { DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { openLog, OPENS_SCHEMA } from "../src/log.ts";
import { readBundle, writeBundle } from "../src/move-bundle.ts";
import { arrive, hold, letGo, mintAfter, saveOut, settleMove, takeBack, wayTo } from "../src/move-state.ts";

let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), "ducter-home-moves-"))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

const PASS = "ABCD-EFGH-JKMN-PQRS";
const env = { DUCTER_SAVED_KEY: "file" };
const REPO = { kind: "repo", repoPath: "/code/app", worktree: "/wt/app-1", branch: "ducter/x" };
const open = (dir: string, taskId: string, place: object, more: object = {}) => {
  mkdirSync(dir, { recursive: true });
  const log = openLog({ path: join(dir, "ducter.db"), persona: "default" });
  log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title: taskId, brief: 'in "local"', place, ...more } as never });
  log.close?.();
};
const places = (dir: string): Record<string, unknown> => {
  const log = openLog({ path: join(dir, "ducter.db"), persona: "default" });
  try {
    return Object.fromEntries(log.read({ fromSeq: 0, limit: 1000, kinds: ["task_open"] }).map((e) => [(e.body as { taskId: string }).taskId, (e.body as { place: unknown }).place]));
  } finally {
    log.close?.();
  }
};
const bundle = async (from: string, to: string, o: { device?: string; machine?: string; there?: string }) => {
  const file = join(root, "b.ducter");
  rmSync(file, { force: true });
  const w = await writeBundle({ dataDir: from, out: file, passphrase: PASS, from: { computer: from.split("/").at(-1)!, os: "darwin", partner: "Ducter" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false, stopped: true, machine: o.machine ?? "a", ...(o.device ? { device: o.device } : {}), platform: "linux", env });
  if (!w.ok) throw new Error(JSON.stringify(w));
  const r = await readBundle({ file, dataDir: to, passphrase: PASS, platform: "linux", env, machine: o.there ?? "b" });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return w;
};
test("a bundle whose conversation is a newer Ducter's is refused before anything lets go (D1300)", async () => {
  const [from, to, file] = [join(root, "newer"), join(root, "fresh"), join(root, "n.ducter")];
  open(from, "t1", {});
  const db = new Database(join(from, "ducter.db"));
  db.exec(`PRAGMA user_version = ${OPENS_SCHEMA + 1}`);
  db.close();
  expect((await writeBundle({ dataDir: from, out: file, passphrase: PASS, from: { computer: "a", os: "linux", partner: "P" }, goes: [], redo: [], stays: [], notes: [], includeBrowser: false, stopped: true, machine: "a", platform: "linux", env })).ok).toBe(true);
  expect(await readBundle({ file, dataDir: to, passphrase: PASS, platform: "linux", env, machine: "b" })).toEqual({ ok: false, error: "older", detail: DUCTER_VERSION });
  expect(existsSync(to)).toBe(false);
});

/** A whole move, without the two programs: what the new one calls the old one. */
async function move(from: string, to: string): Promise<string> {
  hold(from, 1);
  const device = mintAfter(from, { computer: from.split("/").at(-1)!, platform: "darwin", app: false }).worker.id;
  const w = await bundle(from, to, { device });
  saveOut(from, { v: 1, id: "m", code: PASS, address: "http://127.0.0.1:1", ways: [wayTo("http://127.0.0.1:1")], events: w.events, at: new Date().toISOString(), carried: [...new Set(w.manifest.files.map((f) => f.path.split("/")[0]!))] });
  expect(letGo(from)).toBe(true);
  expect(arrive(to)).toBe(true);
  settleMove(to);
  return device;
}

test("Mac to NAS to server and back to the Mac: each task is where its folder is, after every one", async () => {
  const [mac, nas, server] = ["mac", "nas", "server"].map((d) => join(root, d)) as [string, string, string];
  open(mac, "repo", REPO);
  open(mac, "none", { kind: "none" });
  open(mac, "far", { kind: "folder", path: "/x", device: "dev-far" });
  writeFileSync(join(mac, "projects.json"), JSON.stringify({ projects: [{ id: "p", place: { kind: "repo", repoPath: "/code/app" } }], "folder:local:/code/app": 1 }));
  writeFileSync(join(mac, "settings.json"), JSON.stringify({ where: "local", folderPaths: { local: "/Users/me/Ducter" } }));

  const macId = await move(mac, nas);
  expect(places(nas)).toEqual({ repo: { ...REPO, device: macId }, none: { kind: "none", device: macId, dir: `${mac}/scratch/none` }, far: { kind: "folder", path: "/x", device: "dev-far" } });
  expect(JSON.parse(readFileSync(join(nas, "projects.json"), "utf8"))).toEqual({ projects: [{ id: "p", place: { kind: "repo", repoPath: "/code/app", device: macId } }], [`folder:${macId}:/code/app`]: 1 });
  // New tasks start where Ducter is; the folder it uses is per computer.
  expect(JSON.parse(readFileSync(join(nas, "settings.json"), "utf8"))).toEqual({ where: "local", folderPaths: { [macId]: "/Users/me/Ducter" } });
  open(nas, "nas-folder", { kind: "folder", path: "/srv" });
  open(nas, "sent-to-mac", { ...REPO, device: macId });

  const nasId = await move(nas, server);
  expect(places(server)).toMatchObject({ repo: { device: macId }, none: { device: macId, dir: `${mac}/scratch/none` }, "nas-folder": { device: nasId }, "sent-to-mac": { device: macId } });
  open(server, "server-none", { kind: "none", device: "local" });

  const serverId = await move(server, mac);
  expect(places(mac)).toEqual({
    repo: REPO,
    none: { kind: "none" },
    far: { kind: "folder", path: "/x", device: "dev-far" },
    "nas-folder": { kind: "folder", path: "/srv", device: nasId },
    "sent-to-mac": REPO,
    "server-none": { kind: "none", device: serverId, dir: `${server}/scratch/server-none` },
  });
  expect(JSON.parse(readFileSync(join(mac, "projects.json"), "utf8")).projects[0].place).toEqual({ kind: "repo", repoPath: "/code/app" });

  // And away again, under another name: all that is local goes on being this Mac's.
  const again = await move(mac, nas);
  expect(again).not.toBe(macId);
  expect(places(nas)).toMatchObject({ repo: { device: again }, none: { device: again }, "sent-to-mac": { device: again }, "nas-folder": { kind: "folder", path: "/srv" }, "server-none": { device: serverId } });
});

test("a move that was taken back says nothing", async () => {
  const mac = join(root, "mac");
  open(mac, "repo", REPO);
  hold(mac, 1);
  mintAfter(mac, { computer: "mac", platform: "darwin", app: false });
  expect(takeBack(mac)).toBe(true);
  expect(places(mac)).toEqual({ repo: REPO });
});

test("a backup file on another computer: the folders are on one that is away, a task without one goes on; on the same computer all is here", async () => {
  const mac = join(root, "mac");
  open(mac, "repo", REPO);
  open(mac, "none", { kind: "none" });
  const there = join(root, "there");
  await bundle(mac, there, {});
  arrive(there);
  settleMove(there);
  const auth = openDeviceAuth(there);
  const [d] = auth.list();
  auth.close?.();
  expect(d).toMatchObject({ name: "mac", kind: "worker" });
  expect(places(there)).toEqual({ repo: { ...REPO, device: d!.id }, none: { kind: "none" } });

  const same = join(root, "same");
  await bundle(mac, same, { there: "a" });
  arrive(same);
  settleMove(same);
  expect(places(same)).toEqual({ repo: REPO, none: { kind: "none" } });
});

test("only what says where: no word of a person or an agent is changed, and nothing written after the move", () => {
  const moves: HomeMove[] = [{ seq: 10, from: "dev-old", dir: "/d" }];
  const read = movedReader(moves)!;
  const as = (seq: number, kind: string, body: object) => read(seq, kind, JSON.stringify(body));
  const words = { text: 'device "local" folder:local:/x', items: ["local"] };
  expect(as(1, "user_msg", words)).toEqual(words);
  const step = { taskId: "t", from: "agent", raw: { input: { device: "local", kind: "folder", path: "/x" } } };
  expect(as(1, "task_event", step)).toEqual(step);
  expect(as(1, "task_event", { ...step, from: "runner" })).toMatchObject({ raw: { input: { device: "dev-old" } } });
  expect(as(11, "task_open", { taskId: "t", place: { kind: "none" } })).toEqual({ taskId: "t", place: { kind: "none" } });
  // An Auto without a place runs where Ducter is.
  expect(as(1, "routine", { routineId: "r", place: { kind: "none" } })).toEqual({ routineId: "r", place: { kind: "none" } });
  expect(as(1, "routine", { routineId: "r", place: REPO })).toEqual({ routineId: "r", place: { ...REPO, device: "dev-old" } });
  expect(movedReader([])).toBeUndefined();
});
