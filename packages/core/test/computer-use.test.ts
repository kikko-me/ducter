// D235: 用电脑 / Use the computer on the home Mac, and its pure parts: the gate, the ability, the words a
// task reads. cua-driver is a fake; the real one is never called from a test.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, ServerFrame } from "@ducter/protocol";
import { writeAbilitySettings } from "@ducter/protocol/src/abilities.ts";
import { startCore, type Core } from "../src/core.ts";
import { stubRunner } from "../src/main.ts";
import { computerAbilityOf } from "../src/computer/ability.ts";
import { blockedMacApp, keyEffect } from "../src/computer/gate.ts";
import { COMPUTER_STOPPED, appsOf, elementsOf, registerComputerTools } from "../src/computer/tools.ts";
import { refusalWords } from "../src/computer/driver.ts";
import { workerPhoneOps } from "../src/android/remote.ts";
import { tempDir } from "./helpers.ts";

describe("the gate in the person's apps", () => {
  test("password managers, Keychain, banks, wallets, System Settings and the drivers are out of reach", () => {
    for (const a of [{ bundle: "com.1password.1password" }, { bundle: "com.bitwarden.desktop" }, { bundle: "com.apple.Passwords" }, { bundle: "com.apple.keychainaccess" }, { bundle: "com.apple.systempreferences" }, { name: "招商银行" }, { name: "PayPal" }, { bundle: "com.trycua.driver" }, { bundle: "co.nowledge.ducter" }]) expect(blockedMacApp(a)).toBe(true);
    for (const a of [{ bundle: "com.apple.mail", name: "Mail" }, { bundle: "com.apple.iWork.Keynote", name: "Keynote" }, { name: "Finder" }]) expect(blockedMacApp(a)).toBe(false);
  });
  test("Return sends in mail and chat apps; ⌘Return sends anywhere; ⌘Delete deletes; Tab is just Tab", () => {
    expect(keyEffect({ bundle: "com.tencent.xinWeChat" }, "return")).toBe("send");
    expect(keyEffect({ name: "Keynote" }, "return")).toBeUndefined();
    expect(keyEffect({ name: "Keynote" }, "Return", ["command"])).toBe("send");
    expect(keyEffect({ name: "Finder" }, "delete", ["cmd"])).toBe("delete");
    expect(keyEffect({ name: "Mail" }, "tab")).toBeUndefined();
  });
  test("a window's words: a password field's value is never kept", () => {
    const e = elementsOf({ snapshot_id: "s1", elements: [{ element_index: 4, role: "AXSecureTextField", label: "Password", value: "hunter2" }, { element_index: 5, role: "AXButton", label: "Sign In" }] });
    expect(e.snapshotId).toBe("s1");
    expect(e.elements[0]).toEqual({ index: 4, role: "SecureTextField", label: "Password", secure: true });
    expect(appsOf({ apps: [{ name: "1Password", bundle_id: "com.1password.1password", pid: 3, running: true }, { name: "Mail", bundle_id: "com.apple.mail", pid: 4, running: true }] }).map((a) => a.name)).toEqual(["Mail"]);
  });
});

describe("用电脑 on a card", () => {
  test("Macs only; off until added; added without the two switches it says which; on with both", () => {
    const td = tempDir();
    const p = (perms?: { accessibility: boolean; screen: boolean }, platform = "darwin") => computerAbilityOf({ platform, dataDir: td.dir, cua: { version: "0.44.0" }, perms });
    expect(p(undefined, "linux")).toEqual({ id: "computer", state: "later" });
    expect(computerAbilityOf({ platform: "darwin", dataDir: td.dir, cua: { missing: "cua-driver is not installed" }, perms: undefined })).toMatchObject({ state: "unavailable", reason: "cua_missing" });
    expect(p({ accessibility: true, screen: true })).toMatchObject({ state: "off" });
    writeAbilitySettings(td.dir, { computer: true });
    expect(p({ accessibility: true, screen: false })).toEqual({ id: "computer", state: "unavailable", reason: "computer_permissions", perms: { accessibility: true, screen: false } });
    expect(p({ accessibility: true, screen: true })).toEqual({ id: "computer", state: "on", perms: { accessibility: true, screen: true } });
    td.cleanup();
  });
});

describe("the worker's phone ops take a small fixed set, never a shell", () => {
  test("unknown methods, key codes and app ids are refused", async () => {
    const host: any = { setup: () => ({ state: "ready" }), device: { key: async () => {}, launch: async () => {}, hold: () => () => {} } };
    const w = workerPhoneOps(host);
    await expect(w.ops.phone_dev!({ m: "shell", a: { cmd: ["rm", "-rf", "/"] } })).rejects.toThrow(/no such phone method/);
    await expect(w.ops.phone_dev!({ m: "key", a: { code: "KEYCODE_BACK; reboot" } })).rejects.toThrow(/not a key code/);
    await expect(w.ops.phone_dev!({ m: "launch", a: { pkg: "../../x" } })).rejects.toThrow(/not an app id/);
    expect(await w.ops.phone_dev!({ m: "key", a: { code: "KEYCODE_BACK" } })).toEqual({});
  });
});

describe("用电脑 on the home Mac", () => {
  let core: Core;
  let td: ReturnType<typeof tempDir>;
  let perms = { accessibility: false, screen: false };
  let guides = 0;
  const calls: [string, any][] = [];
  const decisions: Bodies["decision"][] = [];
  beforeAll(() => {
    td = tempDir();
    core = startCore({
      dataDir: join(td.dir, "home"),
      port: 0,
      batchMs: 5,
      sweepMs: 50,
      push: false,
      platform: "darwin",
      ownPhone: false,
      deviceProbes: { cua: async () => ({ version: "0.44.0" }), native: async () => undefined, harnesses: async () => [], kind: async () => "laptop" },
      computer: {
        perms: async () => perms,
        grantGuide: async () => (guides++, { ok: true }),
        call: async (tool, args) => {
          calls.push([tool, args]);
          if (tool === "list_apps") return { json: { apps: [{ name: "Keynote", bundle_id: "com.apple.iWork.Keynote", pid: 900, running: true }] } };
          if (tool === "list_windows") return { json: { windows: [{ window_id: 5, title: "Q3", on_screen: true, layer: 0 }] } };
          if (tool === "get_window_state") return { json: { snapshot_id: "s9", elements: [{ element_index: 0, role: "AXMenuItem", label: "Export To" }, { element_index: 1, role: "AXButton", label: "Delete Slide" }] } };
          return { json: {} };
        },
      },
    });
    core.setRunner(stubRunner(core));
    core.setPartner({ onTrigger: () => {} });
    core.log.subscribe((e) => void (e.kind === "decision" && decisions.push(e.body as Bodies["decision"])));
  });
  afterAll(async () => {
    await core.stop();
    td.cleanup();
  });

  async function client() {
    const frames: ServerFrame[] = [];
    const ws = new WebSocket(core.url);
    ws.onmessage = (m) => frames.push(JSON.parse(String(m.data)));
    await new Promise<void>((res) => (ws.onopen = () => res()));
    ws.send(JSON.stringify({ t: "hello" }));
    const until = async (pred: (f: ServerFrame) => boolean) => {
      for (let i = 0; i < 400; i++) {
        const hit = frames.find(pred);
        if (hit) return hit;
        await Bun.sleep(10);
      }
      throw new Error("timeout");
    };
    return { ws, until, send: (f: object) => ws.send(JSON.stringify(f)) };
  }
  const home = async () => (await core.devicesView.frame()).devices[0]!.abilities.find((a) => a.id === "computer")!;

  test("+ 用电脑 on this Mac: the two switches, the guide, then on", async () => {
    expect(await home()).toMatchObject({ state: "off" });
    const c = await client();
    c.send({ t: "ability", device: "local", ability: "computer", on: true });
    expect(await c.until((x) => x.t === "ability_result")).toMatchObject({ ok: true });
    expect(await home()).toMatchObject({ state: "unavailable", reason: "computer_permissions" });
    c.send({ t: "computer_grant", device: "local" });
    expect(await c.until((x) => x.t === "computer_grant_result")).toMatchObject({ ok: true });
    expect(guides).toBe(1);
    perms = { accessibility: true, screen: true };
    core.devicesView.refresh();
    expect(await home()).toMatchObject({ state: "on" });
    c.ws.close();
  });

  test("a Keynote task on this Mac: reads, a menu item that deletes waits for Go", async () => {
    core.log.append({ stream: "task:tk", origin: "partner", kind: "task_open", body: { taskId: "tk", title: "导出 Q3", project: "", place: { kind: "none" }, harness: "claude-code", brief: "把 Q3 导出成 PDF", needs: { app: "Keynote" } } as any });
    core.tasks.setState("tk", "working", "hot");
    const call = (name: string, args: object = {}) => core.mcp.call({ role: "task", taskId: "tk" }, name, args) as Promise<any>;
    expect(String(await call("computer_look", { app: "Keynote" }))).toContain('[1] Button "Delete Slide"');
    await call("computer_menu", { path: ["File", "Export To", "PDF…"] });
    expect(calls.at(-1)).toEqual(["invoke_menu", { pid: 900, window_id: 5, path: ["File", "Export To", "PDF…"], session: expect.stringMatching(/^ducter-tk-/) }]);
    await expect(call("computer_menu", { path: ["Edit", "Delete Slide"] })).rejects.toThrow(/needs the user's Go/);
    await call("computer_ask_user", { what: "在 Keynote 里登录你的 iCloud" });
    expect(decisions.at(-1)).toMatchObject({ goLabel: "Done", defaultOption: "hold", computer: { kind: "user", app: "Keynote" } });
    expect(core.tasks.onHand().tasks.find((x) => x.taskId === "tk")?.computing).toEqual({ device: "local", app: "Keynote" });
  });

  test("D1272: Stop on their apps still stands after an update", async () => {
    const call = (taskId: string, name: string, args: object = {}) => core.mcp.call({ role: "task", taskId }, name, args) as Promise<any>;
    const c = await client();
    for (const f of [1, 2]) c.send({ t: "computer_stop", taskId: "tk", f });
    await c.until((x) => (x as { t: string }).t === "computer_stop_result");
    await expect(call("tk", "computer_look", { app: "Keynote" })).rejects.toThrow(COMPUTER_STOPPED);
    const marks = core.log.read({ stream: "task:tk", kinds: ["task_event"], limit: 100, has: ["takenOff"] });
    expect(marks.map((e) => (e.body as Bodies["task_event"]).raw)).toEqual([{ takenOff: "computer", why: COMPUTER_STOPPED }]); // said once
    // A task this start knows only from its Log.
    core.log.append({ stream: "task:tu", origin: "partner", kind: "task_open", body: { taskId: "tu", title: "Q4", project: "", place: { kind: "none" }, harness: "claude-code", brief: "Q4", needs: { app: "Keynote" } } as any });
    core.tasks.setState("tu", "working", "hot");
    core.log.append({ ...marks[0]!, stream: "task:tu", body: { ...(marks[0]!.body as Bodies["task_event"]), taskId: "tu" } } as never);
    await expect(call("tu", "computer_look", { app: "Keynote" })).rejects.toThrow(COMPUTER_STOPPED);
    c.ws.close();
  });
});

// D1188: the driver as it really behaves (0.84.1, run against a made-up mail window on a Mac): a window's numbers live in
// the session that read them, a refusal comes before anything happens, and a picture's pixels are not the screen's points.
describe("the tools against a driver that keeps its sessions", () => {
  const rows = [
    { element_index: 0, role: "AXWindow", label: "Send a letter", frame: { x: 200, y: 400, w: 400, h: 300 }, screenshot_frame: { x: 0, y: 0, w: 800, h: 600 } },
    { element_index: 1, role: "AXButton", label: "Send", frame: { x: 210, y: 600, w: 60, h: 20 }, screenshot_frame: { x: 20, y: 400, w: 120, h: 40 } },
    { element_index: 2, role: "AXButton", label: "Save", frame: { x: 210, y: 420, w: 60, h: 20 }, screenshot_frame: { x: 20, y: 40, w: 120, h: 40 } },
    { element_index: 3, role: "AXButton", label: "", frame: { x: 300, y: 600, w: 20, h: 20 }, screenshot_frame: { x: 200, y: 400, w: 40, h: 40 } },
    { element_index: 4, role: "AXTextArea", label: "please send it", screenshot_frame: { x: 20, y: 100, w: 700, h: 200 } },
    { element_index: 5, role: "AXButton", label: "trash", screenshot_frame: { x: 600, y: 400, w: 40, h: 40 } },
  ];
  function setup() {
    const read = new Map<string, string>(); // session -> its last snapshot
    const did: string[] = [];
    const ended: string[] = [];
    let refuse = false;
    let last = "";
    let wins: object[][] = [[{ window_id: 1, layer: 0 }]];
    const gone = new Set<string>();
    const fns = new Map<string, (a: unknown, c: { taskId: string }) => Promise<unknown>>();
    const tools = registerComputerTools({
      mcp: { registerWhen: (_r: string, n: string, _d: string, _s: object, fn: never) => void fns.set(n, fn) } as never,
      log: { append() {} } as never,
      tasks: { get: () => ({}), setState() {} } as never,
      attached: () => true,
      stopped: () => false,
      callFor: () => async (tool, args: any) => {
        if (gone.has(args.session)) throw new Error(`not done: session '${args.session}' has ended; use a new session label`);
        last = args.session;
        if (tool === "end_session") return gone.add(args.session), ended.push(args.session), { json: {} };
        if (tool === "list_apps") return { json: { apps: [{ name: "Mail", bundle_id: "com.apple.mail", pid: 9, running: true }] } };
        if (tool === "list_windows") return { json: { windows: wins.length > 1 ? wins.shift() : wins[0] } };
        if (tool === "launch_app") return { json: {} };
        if (tool === "get_window_state") {
          read.set(args.session, "s1");
          return { json: { snapshot_id: "s1", elements: args.query ? rows.filter((r) => r.label.includes(args.query)) : rows } };
        }
        if (refuse || (args.element_token && read.get(args.session) !== args.element_token.split(":")[0])) throw new Error("not done: element_token is stale");
        did.push(args.element_token ?? `${args.x},${args.y}`);
        return { json: {} };
      },
    });
    return { tools, did, ended, windows: (...w: object[][]) => void (wins = w), drop: () => void gone.add(last), setRefuse: (v: boolean) => (refuse = v), call: (n: string, a: object = {}) => fns.get(n)!(a, { taskId: "t1" }) };
  }

  test("a click by its number goes through: every call carries the task's session, which ends with the task", async () => {
    const t = setup();
    await t.call("computer_look", { app: "Mail" });
    await t.call("computer_click", { ref: 2 });
    expect(t.did).toEqual(["s1:2"]);
    t.tools.end("t1");
    t.tools.end("t1");
    expect(t.ended).toEqual([expect.stringMatching(/^ducter-t1-/)]);
    // The task goes on: the ended label is never used again.
    await t.call("computer_look", { app: "Mail" });
    await t.call("computer_click", { ref: 2 });
    expect(t.did).toHaveLength(2);
  });

  test("a session the driver ended by itself is replaced, once, without the model hearing of it", async () => {
    const t = setup();
    await t.call("computer_look", { app: "Mail" });
    t.drop();
    expect(String(await t.call("computer_look", { app: "Mail" }))).toContain('[1] Button "Send"');
    await t.call("computer_click", { ref: 2 });
    expect(t.did).toEqual(["s1:2"]);
  });

  test("an app that runs with no window is asked for one, and a dialog over a document is the window read", async () => {
    const t = setup();
    t.windows([], [{ window_id: 7, layer: 0, z_index: 1 }, { window_id: 8, layer: 8, z_index: 2 }, { window_id: 9, layer: 101, z_index: 3 }, { window_id: 10, layer: 0, z_index: 4, kind: "window_sharing_indicator" }]);
    await t.call("computer_look", { app: "Mail" });
    expect(t.tools.last("t1")!.windowId).toBe(8);
  });

  test("a click by x,y is read in the picture's pixels: on Send it asks, on Save it goes", async () => {
    const t = setup();
    await t.call("computer_look", { app: "Mail", picture: true });
    await expect(t.call("computer_click", { x: 60, y: 420 })).rejects.toThrow(/"Send" sends/);
    await t.call("computer_click", { x: 60, y: 60 });
    expect(t.did).toEqual(["60,60"]);
  });

  test("after a narrowed look a point can't be told, so x,y waits for a whole one", async () => {
    const t = setup();
    await t.call("computer_look", { app: "Mail", query: "Save" });
    await expect(t.call("computer_click", { x: 60, y: 420 })).rejects.toThrow(/whole window/);
    expect(t.did).toEqual([]);
  });

  test("in a mail app a button with no name asks; a text field never does, whatever it says; trash deletes", async () => {
    const t = setup();
    await t.call("computer_look", { app: "Mail" });
    await expect(t.call("computer_click", { ref: 3 })).rejects.toThrow(/needs the user's Go/);
    await expect(t.call("computer_click", { x: 220, y: 420 })).rejects.toThrow(/needs the user's Go/);
    await expect(t.call("computer_click", { ref: 5 })).rejects.toThrow(/"trash" deletes/);
    await t.call("computer_click", { ref: 4 });
    expect(t.did).toEqual(["s1:4"]);
  });

  test("a Go the driver refused before acting still stands; once used it is spent", async () => {
    const t = setup();
    await t.call("computer_look", { app: "Mail" });
    await expect(t.call("computer_click", { ref: 1 })).rejects.toThrow(/needs the user's Go/);
    t.tools.allow("t1");
    t.setRefuse(true);
    await expect(t.call("computer_click", { ref: 1 })).rejects.toThrow(/not done/);
    t.setRefuse(false);
    await t.call("computer_click", { ref: 1 });
    expect(t.did).toEqual(["s1:1"]);
    await expect(t.call("computer_click", { ref: 1 })).rejects.toThrow(/needs the user's Go/);
  });

  test("the driver's refusal is said in words, and only a refusal says nothing happened", () => {
    expect(refusalWords(JSON.stringify({ status: "refused", refusal: { code: "stale_element_token", message: "The number is old." }, hint: "Read again." }))).toBe("not done: The number is old. Read again.");
    expect(refusalWords(JSON.stringify({ status: "failed" }))).toBeUndefined();
    expect(refusalWords("boom")).toBeUndefined();
  });
});
