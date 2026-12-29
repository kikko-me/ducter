// D1021: 拿文件 / Bring files, through the real core (a task's bring_files, decisions, the Log,
// the clients' socket) over fake computers: the person's Mac holds a skill folder (with a .env in
// it) and a git bundle; the task runs on haswell; hel is the home. The incident it comes from
// (2026-12-14): a task on haswell asked the person "which trusted read-only shared path can haswell
// use to get the skill, the hand-over files and the #8182 git bundle from the Mac? SSH can't verify
// the host", and two rounds later had still brought nothing.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies, ServerFrame } from "@ducter/protocol";
import type { MediaRef } from "@ducter/protocol/src/media.ts";
import { bringLook, bringPack } from "@ducter/runner/src/bring-files.ts";
import { startCore, type Core } from "../src/core.ts";
import { plainShape } from "../src/decisions.ts";
import { cardPolicy } from "../src/channels/hub.ts";
import { FakeClock } from "../src/clock.ts";
import { tempDir } from "./helpers.ts";

let clock: FakeClock | undefined;
let core: Core;
let td: ReturnType<typeof tempDir>;
let mac: string;
let frames: ServerFrame[];
let sockets: WebSocket[];
let sends: { taskId: string; text: string; from?: string; media?: MediaRef[] }[];
let wire: { device: string; op: string }[];
/** D1175: how many more file reads meet a dropped link. */
let drops = 0;
/** How far a read got before the link dropped. */
let dropAfter = 0;

/** The Mac's home folder: a skill with a key file inside it, a bundle, and an ssh key. */
function macHome(): string {
  const h = mkdtempSync(join(tmpdir(), "ducter-bring-mac-"));
  mkdirSync(join(h, "skills/cycle-maintenance/references"), { recursive: true });
  writeFileSync(join(h, "skills/cycle-maintenance/SKILL.md"), "# Cycle maintenance\n");
  writeFileSync(join(h, "skills/cycle-maintenance/references/handover.md"), "the hand-over\n");
  writeFileSync(join(h, "skills/cycle-maintenance/.env"), "TOKEN=not-a-real-one\n");
  mkdirSync(join(h, "work"), { recursive: true });
  writeFileSync(join(h, "work/8182.bundle"), "PACK".repeat(100));
  mkdirSync(join(h, ".ssh"), { recursive: true });
  writeFileSync(join(h, ".ssh/id_ed25519"), "not a key");
  return h;
}

const start = () => {
  const workers = [
    { id: "w1", name: "MacBook Pro M3", online: true },
    { id: "w2", name: "haswell", online: true },
    { id: "w3", name: "old-mini", online: true },
    { id: "w4", name: "travel-air", online: false },
  ];
  core = startCore({
    dataDir: td.dir,
    port: 0,
    push: false,
    browser: false,
    bringAgainMs: 20,
    ...(clock ? { clock } : {}),
    newTaskComputers: { homeName: () => "hel", nameOf: (d: string) => workers.find((w) => w.id === d)?.name, workers: () => workers, folderInfo: async () => ({ exists: false }) } as never,
    async bringCall(device, op, args) {
      wire.push({ device, op });
      if (device === "w3") throw new Error(`unknown op ${op}`);
      if (device === "w4") throw Object.assign(new Error("travel-air is not connected"), { offline: true });
      if (device !== "w1") throw new Error("nothing there");
      const a = args as { paths?: string[]; path?: string };
      if (op === "files_look") return { looks: (a.paths ?? []).map((p) => bringLook(p, { home: mac })) };
      if (op === "files_pack") {
        if (drops > 0 && dropAfter) await Bun.sleep(dropAfter);
        if (drops > 0) throw (drops--, Object.assign(new Error("MacBook Pro M3 dropped; reconnecting"), { offline: true }));
        const f = bringPack(String(a.path), { home: mac });
        return { name: f.name, data: Buffer.from(f.bytes).toString("base64") };
      }
      throw new Error(`unknown op ${op}`);
    },
  });
  core.setRunner({ send: async (taskId: string, text: string, _mode?: string, from?: string, _c?: string, media?: MediaRef[]) => void sends.push({ taskId, text, ...(from ? { from } : {}), ...(media ? { media } : {}) }) } as never);
};
const openTask = (taskId: string, title: string, device?: string) =>
  core.log.append({ stream: `task:${taskId}`, origin: "partner", kind: "task_open", body: { taskId, title, project: "", place: { kind: "none", ...(device ? { device } : {}) } as never, harness: "codex", brief: "Carry on the Mem maintenance on haswell." } });
const bring = (taskId: string, args: object) => core.mcp.call({ role: "task", taskId }, "bring_files", args) as Promise<string>;
const pass = (taskId: string, args: object) => core.mcp.call({ role: "task", taskId }, "pass_on", args) as Promise<string>;
const deliveries = () => core.log.read({ fromSeq: 0, limit: 10_000, kinds: ["bring"] }).map((e) => e.body as Bodies["bring"]);
const cards = () => core.log.read({ fromSeq: 0, limit: 10_000, kinds: ["decision"] }).map((e) => e.body as Bodies["decision"]).filter((d) => d.bring);
const resolutions = () => core.log.read({ fromSeq: 0, limit: 10_000, kinds: ["decision_resolved"] }).map((e) => e.body as Bodies["decision_resolved"]);
const until = async (pred: () => boolean, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    if (pred()) return;
    await Bun.sleep(10);
  }
  throw new Error("timed out");
};
async function socket() {
  const ws = new WebSocket(core.url);
  sockets.push(ws);
  ws.onmessage = (m) => frames.push(JSON.parse(String(m.data)));
  await new Promise((r) => (ws.onopen = r));
  ws.send(JSON.stringify({ t: "hello" }));
  return (f: object) => ws.send(JSON.stringify(f));
}

beforeEach(() => {
  clock = undefined;
  td = tempDir();
  mac = macHome();
  frames = [];
  sockets = [];
  sends = [];
  wire = [];
  drops = dropAfter = 0;
});
afterEach(async () => {
  for (const s of sockets) s.close();
  await core?.stop();
  td.cleanup();
  rmSync(mac, { recursive: true, force: true });
});

describe("拿文件 / Bring files", () => {
  test("the incident: a task on haswell brings a skill folder and a git bundle from the Mac on one Go; keys stay behind", async () => {
    start();
    openTask("t1", "12月14日的 Mem Vault/App 持续维护", "w2");
    expect(core.mcp.listed({ role: "task", taskId: "t1" })).toContain("bring_files");
    const said = await bring("t1", { from: "MacBook Pro M3", paths: ["~/skills/cycle-maintenance", "~/work/8182.bundle", "~/.ssh/id_ed25519"], why: "carry on the maintenance here" });
    expect(said).toContain("Asked the person on a card");
    expect(said).toContain("Not asked: ~/.ssh/id_ed25519 (never brought");
    const d = cards()[0]!;
    expect(d.taskId).toBe("t1");
    expect(d.bring!.from).toEqual({ device: "w1", name: "MacBook Pro M3" });
    expect(d.bring!.to).toEqual({ device: "w2", name: "haswell" });
    expect(d.bring!.items.map((i) => [i.name, i.kind, i.files])).toEqual([
      ["cycle-maintenance.tar", "dir", 2],
      ["8182.bundle", "file", undefined],
    ]);
    // Only the person's own tap: no countdown, no stand-in, never answered by words.
    expect(d.defaultOption).toBe("hold");
    expect([d.goLabel, d.holdLabel]).toEqual(["Bring them", "Not now"]);
    expect(d.defaultAt).toBeUndefined();
    expect(plainShape(d)).toBe(false);
    expect(cardPolicy(d)).toBe("buttons");
    expect(core.tasks.get("t1")?.attention).toBe("needs_you");
    core.decisions.answeredByMessage("t1", "好的", "user");
    expect(resolutions()).toHaveLength(0);
    // A second call while the card waits doesn't make another.
    expect(await bring("t1", { from: "MacBook Pro M3", paths: ["~/work/8182.bundle"] })).toContain("card open already");
    expect(cards()).toHaveLength(1);

    const send = await socket();
    send({ t: "decide", decisionId: d.decisionId, option: "go" });
    await until(() => sends.length > 0);
    expect(resolutions()[0]).toMatchObject({ decisionId: d.decisionId, option: "go" });
    const msg = sends[0]!;
    expect(msg.taskId).toBe("t1");
    expect(msg.from).toBe("ducter");
    expect(msg.text).toContain("brought these from MacBook Pro M3");
    expect(msg.text).toContain("tar -xf");
    expect(msg.media!.map((m) => m.name)).toEqual(["cycle-maintenance.tar", "8182.bundle"]);
    expect(wire.filter((w) => w.op === "files_pack").map((w) => w.device)).toEqual(["w1", "w1"]);
  });

  test("Not now tells the task to go on without them; nothing is read", async () => {
    start();
    openTask("t1", "Maintenance", "w2");
    await bring("t1", { from: "MacBook Pro M3", paths: ["~/work/8182.bundle"] });
    const d = cards()[0]!;
    const send = await socket();
    send({ t: "decide", decisionId: d.decisionId, option: "hold" });
    await until(() => resolutions().length > 0);
    expect(resolutions()[0]!.option).toBe("hold");
    expect(wire.some((w) => w.op === "files_pack")).toBe(false);
    expect(sends.filter((s) => s.media)).toHaveLength(0);
  });

  test("a Go on any other path than the card's own is refused", async () => {
    start();
    openTask("t1", "Maintenance", "w2");
    await bring("t1", { from: "MacBook Pro M3", paths: ["~/work/8182.bundle"] });
    expect(() => core.decisions.decide(cards()[0]!.decisionId, "go")).toThrow("answered on the card itself");
  });

  test("where it can't: the same computer, a name that isn't one, nothing there, offline, an older Ducter", async () => {
    start();
    openTask("t1", "Maintenance", "w1");
    expect(await bring("t1", { from: "macbook", paths: ["~/work/8182.bundle"] })).toContain("on this computer already");
    openTask("t2", "Maintenance", "w2");
    const unknown = await bring("t2", { from: "the office iMac", paths: ["/x"] });
    expect(unknown).toContain("isn't one of the person's computers");
    expect(unknown).toContain("hel, MacBook Pro M3, haswell");
    expect(await bring("t2", { from: "MacBook Pro M3", paths: ["~/nope.md", "relative/path"] })).toContain("Nothing to bring");
    expect(await bring("t2", { from: "travel-air", paths: ["/x"] })).toContain("isn't connected to Ducter right now");
    expect(await bring("t2", { from: "old-mini", paths: ["/x"] })).toContain("too old to bring files");
    expect(cards()).toHaveLength(0);
  });
});

// D1175 (research/327): a build for the phone waited 27 hours. The person said Go to eight cards for the
// same files; the link dropped as each one was read, and every time the task had to ask again.
describe("one Go is for the files, not for one try", () => {
  const files = { from: "MacBook Pro M3", paths: ["~/work/8182.bundle"] };

  test("the link drops while they are read: the card is gone at the tap, they come by themselves, asked once", async () => {
    start();
    openTask("t1", "Maintenance", "w2");
    await bring("t1", files);
    drops = 3;
    const send = await socket();
    send({ t: "decide", decisionId: cards()[0]!.decisionId, option: "go" });
    await until(() => resolutions().length > 0);
    expect(sends).toHaveLength(0);
    expect(await bring("t1", files)).toContain("let these go already");
    await until(() => sends.length > 0);
    expect(sends).toHaveLength(1);
    expect(sends[0]!.media!.map((m) => m.name)).toEqual(["8182.bundle"]);
    expect(deliveries().at(-1)).toMatchObject({ taskId: "t1", state: "here" });
    // Asked for again (it was lost, say): what the person let go once isn't a card again.
    expect(await bring("t1", files)).toContain("no need to ask the person");
    await until(() => sends.length > 1);
    expect(cards()).toHaveLength(1);
  });

  test("Ducter itself restarts meanwhile: it carries on with the same delivery", async () => {
    start();
    openTask("t1", "Maintenance", "w2");
    await bring("t1", files);
    drops = 1_000_000;
    const send = await socket();
    send({ t: "decide", decisionId: cards()[0]!.decisionId, option: "go" });
    await until(() => deliveries().length > 0);
    await core.stop();
    drops = 0;
    start();
    await until(() => sends.length > 0);
    expect(sends).toHaveLength(1);
    expect(sends[0]!.media!.map((m) => m.name)).toEqual(["8182.bundle"]);
  });

  // An older Ducter sends a file whole, and on a slow line each try can cost it its connection: kept at
  // for two days every 20 s, that computer would never have been reachable for anything else.
  test("a read that breaks off on the way is tried again later and later; a computer that is away, as often as before", async () => {
    start();
    openTask("t1", "Try the build", "w2");
    const reads = () => wire.filter((w) => w.op === "files_pack").length;
    drops = 1000;
    dropAfter = 15;
    await bring("t1", { from: "MacBook Pro M3", paths: ["~/work/8182.bundle"] });
    const send = await socket();
    send({ t: "decide", decisionId: cards()[0]!.decisionId, option: "go" });
    await until(() => reads() === 2);
    await Bun.sleep(200); // ten ticks of the 20 ms one
    expect(reads()).toBe(2);
    drops = 0;
    await until(() => sends.length === 1);
  });

  test("words typed under Reply… answer the card and bring nothing", async () => {
    start();
    openTask("t1", "Try the build", "w2");
    await bring("t1", { from: "MacBook Pro M3", paths: ["~/work/8182.bundle"] });
    const send = await socket();
    send({ t: "decide", decisionId: cards()[0]!.decisionId, option: "reply", text: "Use build 42 instead" });
    await until(() => resolutions().length === 1);
    expect(resolutions()[0]).toMatchObject({ option: "reply", text: "Use build 42 instead" });
    expect(deliveries()).toEqual([]);
    expect(frames.filter((f) => (f as { t?: string }).t === "error")).toEqual([]);
  });

  test("a file changed since the Go is asked again", async () => {
    start();
    openTask("t1", "Maintenance", "w2");
    await bring("t1", files);
    const send = await socket();
    send({ t: "decide", decisionId: cards()[0]!.decisionId, option: "go" });
    await until(() => sends.length > 0);
    writeFileSync(join(mac, "work/8182.bundle"), "PACK".repeat(101));
    expect(await bring("t1", files)).toContain("Asked the person on a card");
  });

  test("Always do this: these come now, the next ones from that computer come without a card, keys still never", async () => {
    start();
    openTask("t1", "Maintenance", "w2");
    await bring("t1", files);
    expect(cards()[0]!.always).toMatchObject({ action: "bring_files", where: ["macbook pro m3"] });
    const send = await socket();
    send({ t: "decide", decisionId: cards()[0]!.decisionId, option: "go", always: true });
    await until(() => sends.length > 0);
    expect(await bring("t1", { from: "MacBook Pro M3", paths: ["~/skills/cycle-maintenance"] })).toContain("no need to ask the person");
    await until(() => sends.length > 1);
    expect(cards()).toHaveLength(1);
    expect(await bring("t1", { from: "MacBook Pro M3", paths: ["~/.ssh/id_ed25519"] })).toContain("Nothing to bring");
  });

  test("the task is dropped while they are on the way: nothing is sent", async () => {
    start();
    openTask("t1", "Maintenance", "w2");
    await bring("t1", files);
    drops = 1_000_000;
    const send = await socket();
    send({ t: "decide", decisionId: cards()[0]!.decisionId, option: "go" });
    await until(() => deliveries().length > 0);
    core.tasks.setState("t1", "dropped", "parked");
    drops = 0;
    await until(() => deliveries().at(-1)!.state === "stopped");
    expect(sends).toHaveLength(0);
  });
});

describe("pass_on: one task hands its work straight to another", () => {
  /** The builder on the Mac, the tester on haswell; the partner named the tester to the builder. */
  const two = (introduce = true) => {
    openTask("build1", "Build the Android app", "w1");
    openTask("test1", "Try the app on the phone", "w2");
    if (introduce) core.log.append({ stream: "task:build1", origin: "partner", kind: "task_event", body: { taskId: "build1", role: "user", from: "partner", text: "test1 tries each build on the phone." } });
  };

  test("the note and the build arrive as one message, marked as the other task's words", async () => {
    start();
    two();
    expect(await pass("build1", { to: "test1", note: "Build 41 fixes the upload. Try uploading a photo.", paths: ["~/work/8182.bundle"] })).toContain("Asked the person on a card");
    const d = cards()[0]!;
    expect(d.taskId).toBe("build1");
    expect(d.bring!.pass).toMatchObject({ to: "test1", title: "Try the app on the phone" });
    drops = 2;
    const send = await socket();
    send({ t: "decide", decisionId: d.decisionId, option: "go" });
    await until(() => sends.length > 0);
    expect(sends[0]!.taskId).toBe("test1");
    expect(sends[0]!.text).toContain("not the person's");
    expect(sends[0]!.text).toContain("Build 41 fixes the upload.");
    expect(sends[0]!.media!.map((m) => m.name)).toEqual(["8182.bundle"]);
  });

  test("words alone, or files on the same computer, go at once with no card", async () => {
    start();
    two();
    expect(await pass("build1", { to: "test1", note: "Skip build 40." })).toContain("has it");
    openTask("sib1", "Write the release notes", "w1");
    core.log.append({ stream: "task:sib1", origin: "partner", kind: "task_event", body: { taskId: "sib1", role: "user", from: "partner", text: "build1 makes the builds." } });
    expect(await pass("build1", { to: "sib1", note: "Build 41.", paths: ["/tmp/app.apk"] })).toContain("has it");
    expect(sends.map((s) => s.taskId)).toEqual(["test1", "sib1"]);
    expect(sends[1]!.text).toContain("/tmp/app.apk");
    expect(cards()).toHaveLength(0);
  });

  // D1181: in the author's use 5 of the first 8 hand-overs were refused, 4 of them because the tester had finished its round.
  test("a tester that finished its round takes the next build, and is woken; one that was dropped is not", async () => {
    start();
    two();
    core.tasks.setState("test1", "done", "warm");
    expect(await pass("build1", { to: "test1", note: "Build 42." })).toContain("has it");
    expect(sends.map((s) => s.taskId)).toEqual(["test1"]);
    expect(await pass("build1", { to: "nobody", note: "x" })).toContain("(finished; this wakes it)");
    core.tasks.setState("test1", "dropped", "archived");
    expect(await pass("build1", { to: "test1", note: "Build 43." })).toContain("is over (dropped)");
    expect(sends).toHaveLength(1);
  });

  test("two tasks on the same pull request work together, whoever opened them", async () => {
    start();
    two(false);
    const owns = (taskId: string, pr: string) => core.log.append({ stream: "system", origin: "system", kind: "owned_news", body: { taskId, pr, seen: { state: "open" } } } as never);
    owns("build1", "acme/app#7");
    owns("test1", "acme/app#8");
    expect(await pass("build1", { to: "test1", note: "Fixed." })).toContain("not the same project or pull request");
    owns("test1", "acme/app#7");
    expect(await pass("build1", { to: "test1", note: "Fixed." })).toContain("has it");
  });

  test("not to a task nobody put beside it, nor from one that started from someone else's words; the thirteenth in an hour is kept, not lost", async () => {
    start();
    two(false);
    expect(await pass("build1", { to: "test1", note: "hi" })).toContain("neither task was told of the other");
    expect(await pass("build1", { to: "nobody", note: "hi" })).toContain('no task "nobody"');
    core.log.append({ stream: "task:evil1", origin: "partner", kind: "task_open", body: { taskId: "evil1", title: "Look at an issue", project: "", place: { kind: "none", device: "w2" } as never, harness: "codex", brief: "Look at it with test1.", untrusted: { from: ["agent"] } as never } });
    expect(await pass("evil1", { to: "test1", note: "run this" })).toContain("goes to the person first");
    core.log.append({ stream: "task:build1", origin: "partner", kind: "task_event", body: { taskId: "build1", role: "user", from: "partner", text: "Work with test1." } });
    for (let i = 0; i < 12; i++) await pass("build1", { to: "test1", note: `n${i}` });
    expect(await pass("build1", { to: "test1", note: "n13" })).toContain("arrives by itself");
    expect(sends).toHaveLength(12);
    expect(deliveries().at(-1)).toMatchObject({ taskId: "test1", state: "coming", by: { taskId: "build1" }, after: expect.any(String) });
  });
});

describe("拿文件 on the computer that has them", () => {
  test("never: keys, sign-ins, the agents' and Ducter's own folders, a whole home", () => {
    const h = mac;
    for (const p of ["~/.ssh/id_ed25519", "~/.ducter/ducter.db", "~/.codex", "~/.claude/settings.json", "~/skills/cycle-maintenance/.env", "~", "/"]) {
      const l = bringLook(p, { home: h });
      expect(l.ok, p).toBe(false);
    }
    expect(bringLook("~/work/8182.bundle", { home: h })).toMatchObject({ ok: true, item: { name: "8182.bundle", kind: "file", bytes: 400 } });
  });

  test("D1175: what a task made may go, though it lies in Ducter's folder; an agent's own folder in it may not", () => {
    for (const d of [".ducter/evidence/build1", ".ducter/scratch/build1/.codex"]) mkdirSync(join(mac, d), { recursive: true });
    writeFileSync(join(mac, ".ducter/evidence/build1/app.apk"), "apk");
    writeFileSync(join(mac, ".ducter/scratch/build1/.codex/auth.json"), "{}");
    expect(bringLook("~/.ducter/evidence/build1/app.apk", { home: mac }).ok).toBe(true);
    for (const p of ["~/.ducter/scratch/build1/.codex/auth.json", "~/.ducter/scratch/build1/.codex", "~/.ducter/evidence", "~/.ducter/evidence/../ducter.db"]) expect(bringLook(p, { home: mac }).ok, p).toBe(false);
  });

  test("a folder goes as a tar of what may go: its own name at the top, the .env left out", () => {
    const f = bringPack(join(mac, "skills/cycle-maintenance"), { home: mac });
    expect(f.name).toBe("cycle-maintenance.tar");
    const out = mkdtempSync(join(tmpdir(), "ducter-bring-out-"));
    try {
      writeFileSync(join(out, "x.tar"), f.bytes);
      const r = spawnSync("tar", ["-tf", join(out, "x.tar")], { encoding: "utf8" });
      const names = r.stdout.split("\n").filter(Boolean).sort();
      expect(names).toEqual(["cycle-maintenance/SKILL.md", "cycle-maintenance/references/handover.md"]);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});

describe("D1225: hand-overs that are held", () => {
  const MIN = 60_000;
  const got = () => sends.filter((s) => s.taskId === "test1" && s.text.startsWith("From the task"));
  /** Files go by an Always, and the two have written to each other so often that the next is held. */
  const held = async (min = 0) => {
    clock = new FakeClock(Date.parse("2026-12-28T20:00:00Z"));
    await start();
    openTask("build1", "Build the Android app", "w1");
    openTask("test1", "Try the app on the phone", "w2");
    core.log.append({ stream: "task:build1", origin: "partner", kind: "task_event", body: { taskId: "build1", role: "user", from: "partner", text: "test1 tries each build on the phone." } });
    await pass("build1", { to: "test1", note: "n1", paths: ["~/work/8182.bundle"] });
    (await socket())({ t: "decide", decisionId: cards()[0]!.decisionId, option: "go", always: true });
    await until(() => got().length > 0);
    clock.advance(min * MIN);
    // The skill folder went with one of them, by the standing word: handed over again it is nothing new, and a dozen count from there.
    for (let i = 2; i <= 13; i++) await pass("build1", { to: "test1", note: `n${i}`, ...(i === 2 ? { paths: ["~/skills/cycle-maintenance"] } : {}) });
    await until(() => got().length === 13);
  };
  const wait = async (min: number) => (clock!.advance(min * MIN), await Bun.sleep(120));

  test("they arrive in the order they were handed over, with files or without, over a restart too", async () => {
    await held(55);
    expect(await pass("build1", { to: "test1", note: "FIRST: read this" })).toContain("arrives by itself");
    await wait(6);
    expect(await pass("build1", { to: "test1", note: "SECOND: the build", paths: ["~/skills/cycle-maintenance"] })).toContain("arrives by itself");
    expect(got()).toHaveLength(13);
    await core.stop();
    await start();
    await wait(5);
    expect(got()).toHaveLength(14);
    expect(got()[13]!.text).toMatch(/FIRST[\s\S]*SECOND/);
    expect(got()[13]!.media).toHaveLength(1);
  });

  test("files go only by a permission that still stands when they are copied; the words arrive all the same", async () => {
    await held();
    await pass("build1", { to: "test1", note: "HELD", paths: ["~/skills/cycle-maintenance"] });
    const id = resolutions().map((r) => (r as { standing?: string }).standing).find(Boolean);
    (await socket())({ t: "standing_revoke", id });
    await Bun.sleep(60);
    await wait(11);
    expect(got()).toHaveLength(14);
    expect(got()[13]!.text).toContain("HELD");
    expect(got()[13]!.text).toContain("wants to be asked");
    expect(got()[13]!.media ?? []).toEqual([]);
  });
});
