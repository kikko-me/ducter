// D161: the device card as a character sheet on the phone: one status line in words, the
// list's one word, how it is connected, the version line in a coin's detail with the channel
// in words, the chips a device gets, and the same keys as the desktop.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { strings, TABLES } from "../src/i18n.ts";
import { agentBehind, chipsFor, listWord, statusLine, versionFacts, viaText } from "../src/sheet.ts";

const zh = strings("zh");
const en = strings("en");
const dev = (o: Record<string, unknown>) => ({ id: "dev_mac", name: "MacBook", kind: "laptop", home: false, state: "awake", harnesses: [], abilities: [], ...o }) as any;

describe("the character sheet (D161)", () => {
  test("one status line: the role or the state, never the kind", () => {
    const home = dev({ id: "local", name: "hel", kind: "server", home: true });
    expect(statusLine(zh, home, { persona: "小鸭", home: "hel", running: 0 })).toEqual({ text: "小鸭在这台上运行", tone: "" });
    expect(statusLine(zh, home, { persona: "小鸭", home: "hel", running: 3 }).text).toBe("在这儿做着 3 个任务") // D556: tasks there may be any partner's;
    expect(statusLine(zh, dev({}), { persona: "小鸭", home: "hel", running: 2 })).toEqual({ text: "在帮你做 2 个任务", tone: "working" });
    expect(statusLine(en, dev({}), { persona: "Ducter", home: "hel", running: 2 }).text).toBe("Doing 2 tasks for you");
    expect(statusLine(zh, dev({}), { persona: "小鸭", home: "hel", running: 0 }).text).toBe("帮你做事");
    // D291: the state is its own word (drawn with its dot), the line under it its own element.
    expect(statusLine(zh, dev({ state: "asleep" }), { persona: "小鸭", home: "hel", running: 2 })).toEqual({ state: "睡着了", text: "醒来就接着做", tone: "asleep" });
    expect(statusLine(en, dev({ state: "unreachable" }), { persona: "Ducter", home: "hel", running: 0, ago: "2 hours ago" })).toEqual({ state: "Can't reach", text: "Last seen 2 hours ago", tone: "away" });
    expect(statusLine(zh, dev({ state: "unreachable" }), { persona: "小鸭", home: "hel", running: 0 })).toEqual({ state: "连不上", text: "", tone: "away" });
  });

  test("the list says one word of state", () => {
    expect(listWord(zh, dev({}), { persona: "Ducter", running: 2 })).toEqual({ text: "在做 2 个任务", tone: "working" });
    expect(listWord(en, dev({}), { persona: "Ducter", running: 1 }).text).toBe("Doing 1 task");
    expect(listWord(zh, dev({ home: true }), { persona: "Ducter", running: 0 }).text).toBe("我在这台上运行");
    expect(listWord(en, dev({ state: "asleep" }), { persona: "Ducter", running: 0 }).text).toBe("Asleep");
    expect(listWord(en, dev({ update: { current: "0.0.6", how: "app", available: true, phase: "downloading" } }), { persona: "Ducter", running: 0 }).text).toBe("Updating");
  });

  test("how it is connected, in one line", () => {
    const app = { id: "a", name: "MacBook", platform: "darwin", connected: true, form: "app" };
    const cli = { id: "c", name: "CLI on MacBook", platform: "darwin", connected: false };
    expect(viaText(zh, [app, cli] as any)).toBe("通过 app 和命令行连着");
    expect(viaText(en, [app, cli] as any)).toBe("Connected via the app and command line");
    expect(viaText(zh, [{ id: "p", name: "iPhone", platform: "ios-safari", connected: true }] as any)).toBe("通过 Safari 连着");
    expect(viaText(zh, [])).toBe("");
  });

  test("a coin's version and its channel in words, two facts (D291); the dot only when it can update", () => {
    expect(versionFacts(zh, { harness: "pi", installed: true, loggedIn: true, version: "1.4.0", how: "installer" } as any)).toEqual(["版本 1.4.0", "它自己装的"]);
    expect(versionFacts(en, { harness: "codex", installed: true, loggedIn: true, version: "0.167.0", how: "npm" } as any)).toEqual(["Version 0.167.0", "Installed with npm"]);
    expect(versionFacts(zh, { harness: "codex", installed: true, loggedIn: true, version: "0.166.0", how: "app" } as any)).toEqual(["版本 0.166.0", "随 Codex app 更新"]);
    expect(versionFacts(zh, { harness: "x", installed: true, loggedIn: true, version: "1.0", how: "unknown" } as any)).toEqual(["版本 1.0"]);
    expect(versionFacts(zh, { harness: "x", installed: true, loggedIn: true, how: "npm" } as any)).toEqual([]);
    const pi = { harness: "pi", installed: true, loggedIn: true, latest: "1.4.2", available: true } as any;
    expect(agentBehind(pi)).toBe(true);
    expect(agentBehind({ ...pi, update: { phase: "updating", from: "1.4.0" } })).toBe(false);
  });

  test("the chips: on, can be added (dashed), can't now (flat), Ducter's browser failed", () => {
    expect(
      chipsFor(
        dev({
          abilities: [
            { id: "web", state: "off", where: "chrome" },
            { id: "computer", state: "on" },
            { id: "phone", state: "later" },
          ],
        }),
      ),
    ).toEqual([
      { id: "web", look: "add" },
      { id: "computer", look: "on" },
    ]);
    expect(chipsFor(dev({ state: "asleep", abilities: [{ id: "web", state: "off" }] }))).toEqual([{ id: "web", look: "off" }]);
    expect(chipsFor(dev({ abilities: [{ id: "web", state: "unavailable", where: "ducter", reason: "browser_deps" }] }))).toEqual([{ id: "web", look: "fail" }]);
    // In a container, waiting for the person's yes or a newer image: off, never the pink of a failure.
    for (const reason of ["browser_experiment", "browser_unfenced", "browser_image"] as const) {
      const abilities = [{ id: "web", state: "unavailable", where: "ducter", reason }] as any;
      expect(chipsFor(dev({ abilities }))).toEqual([{ id: "web", look: "add" }]);
      expect(chipsFor(dev({ state: "asleep", abilities }))).toEqual([{ id: "web", look: "off" }]);
    }
  });

  test("D234, D235: a worker Mac (not the home) has + 用手机 and + 用电脑; added without macOS's switches, 用电脑 fails", () => {
    const mac = (computer: Record<string, unknown>) => dev({ home: false, abilities: [{ id: "web", state: "on", where: "chrome" }, { id: "computer", ...computer }, { id: "phone", state: "off" }] as any });
    expect(chipsFor(mac({ state: "off" }))).toEqual([
      { id: "web", look: "on" },
      { id: "computer", look: "add" },
      { id: "phone", look: "add" },
    ]);
    expect(chipsFor(mac({ state: "unavailable", reason: "computer_permissions", perms: { accessibility: true, screen: false } }))[1]).toEqual({ id: "computer", look: "fail" });
    expect(chipsFor(mac({ state: "unavailable", reason: "cua_missing" }))[1]).toEqual({ id: "computer", look: "off" });
  });

  test("D237: the home points at the computer that has 用手机 or 用电脑; a home with no screen shows no 用电脑 ghost", () => {
    const hel = dev({
      id: "local",
      name: "hel",
      kind: "server",
      platform: "linux-x64",
      home: true,
      abilities: [
        { id: "web", state: "on", where: "ducter" },
        { id: "computer", state: "later" },
        { id: "remote", state: "on" },
        { id: "phone", state: "later" },
        { id: "call", state: "off" },
      ],
    });
    const mbp = (phone: Record<string, unknown>, computer: Record<string, unknown> = { state: "off" }, o: Record<string, unknown> = {}) =>
      dev({ id: "dev_mbp", name: "MacBook Pro M3", abilities: [{ id: "web", state: "on", where: "chrome" }, { id: "computer", ...computer }, { id: "phone", ...phone }], ...o });
    const tail = (all: any[]) => chipsFor(hel, all).filter((c) => c.id === "computer" || c.id === "phone");
    // A worker with 用手机 on: the home's chip points there; no 用电脑 ghost on a server.
    expect(tail([hel, mbp({ state: "on" })])).toEqual([{ id: "phone", look: "elsewhere", at: { id: "dev_mbp", name: "MacBook Pro M3", more: 0 } }]);
    // Both on the MacBook (用电脑 still waiting for macOS's switches counts: it was added there).
    expect(tail([hel, mbp({ state: "on" }, { state: "unavailable", reason: "computer_permissions" })]).map((c) => [c.id, c.look, c.at?.name])).toEqual([
      ["computer", "elsewhere", "MacBook Pro M3"],
      ["phone", "elsewhere", "MacBook Pro M3"],
    ]);
    // Being installed there already points there.
    expect(tail([hel, mbp({ state: "off", setup: "installing", step: "sdk" })])[0]).toMatchObject({ id: "phone", look: "elsewhere" });
    // No computer has either: 用手机 keeps its ghost, 用电脑 shows nothing on a headless server.
    expect(tail([hel, mbp({ state: "off" })])).toEqual([{ id: "phone", look: "later" }]);
    expect(tail([])).toEqual([{ id: "phone", look: "later" }]);
    expect(tail([hel, mbp({ state: "off" }, { state: "unavailable", reason: "cua_missing" })])).toEqual([{ id: "phone", look: "later" }]);
    // Several: an awake one first, the rest as +N.
    const mini = dev({ id: "dev_mini", name: "Mac mini", kind: "mini", state: "asleep", abilities: [{ id: "phone", state: "on" }] });
    expect(tail([hel, mini, mbp({ state: "on" })])[0]!.at).toEqual({ id: "dev_mbp", name: "MacBook Pro M3", more: 1 });
    // A Linux home that says it's a laptop is still screenless for 用电脑; a Mac home keeps its words.
    expect(chipsFor({ ...hel, kind: "laptop" }, []).some((c) => c.id === "computer")).toBe(false);
    expect(chipsFor({ ...hel, kind: "laptop", platform: "win32-x64" }, []).find((c) => c.id === "computer")).toEqual({ id: "computer", look: "later" });
    // Another computer's card never points anywhere.
    expect(chipsFor(mbp({ state: "later" }), [hel, mini]).some((c) => c.look === "elsewhere" || c.look === "later")).toBe(false);
    // Its words, in both languages.
    expect(zh.t("chip.elsewhere", "MacBook Pro M3")).toBe("在 MacBook Pro M3 上");
    expect(en.t("chip.elsewhere.more", "MacBook Pro M3", 1)).toBe("on MacBook Pro M3 +1");
    for (const L of [zh, en]) for (const k of ["ability.phone.elsewhere", "ability.computer.elsewhere"]) expect(L.t(k, "MacBook Pro M3")).toContain("MacBook Pro M3");
  });

  test("D199: the home has 打电话 (on, + to add, sign in again) and its later abilities as ghosts; another computer has neither", () => {
    const home = (call: Record<string, unknown>) =>
      dev({
        id: "local",
        home: true,
        abilities: [
          { id: "web", state: "on", where: "chrome" },
          { id: "computer", state: "later" },
          { id: "remote", state: "off" },
          { id: "phone", state: "later" },
          { id: "call", ...call },
        ],
      });
    expect(chipsFor(home({ state: "off" }))).toEqual([
      { id: "web", look: "on" },
      { id: "remote", look: "add" },
      { id: "call", look: "add" },
      { id: "computer", look: "later" },
      { id: "phone", look: "later" },
    ]);
    expect(chipsFor(home({ state: "on" })).find((c) => c.id === "call")).toEqual({ id: "call", look: "on" });
    expect(chipsFor(home({ state: "on", reason: "signed_out" })).find((c) => c.id === "call")).toEqual({ id: "call", look: "fail" });
    // A computer that works for the home: no calls, no ghosts.
    const worker = dev({ abilities: [{ id: "web", state: "on", where: "chrome" }, { id: "computer", state: "later" }, { id: "phone", state: "later" }] });
    expect(chipsFor(worker)).toEqual([{ id: "web", look: "on" }]);
    // Every chip has its words and its clay, in both languages.
    for (const L of [zh, en]) for (const k of ["chip.call", "chip.phone", "chip.computer", "chip.state.later", "chip.call.signed_out", "ability.call.about", "ability.call.where", "ability.call.signed_out", "ability.phone.about", "ability.computer.about"]) expect(L.t(k)).not.toBe(k);
    for (const f of ["ab_call", "ab_computer_later", "ab_phone_later"]) expect(existsSync(new URL(`../static/art/${f}.webp`, import.meta.url))).toBe(true);
    expect(zh.t("ability.call.about")).not.toMatch(/免费|拨/);
    expect(en.t("ability.call.about")).not.toMatch(/free|dial/i);
  });

  test("the sheet's words are the desktop's, in zh and en", () => {
    const go = readFileSync(new URL("../../desktop/internal/i18n/devicecard.go", import.meta.url), "utf8");
    for (const [lang, table] of [
      ["zh", "zhDeviceCard"],
      ["en", "enDeviceCard"],
    ] as const) {
      const body = go.slice(go.indexOf(`var ${table} = Table{`));
      const pairs = [...body.slice(0, body.indexOf("\n}\n")).matchAll(/\t"([^"]+)":\s+"((?:[^"\\]|\\.)*)",/g)];
      expect(pairs.length).toBeGreaterThan(50);
      for (const [, k, v] of pairs) expect(TABLES[lang][k!]).toBe(JSON.parse(`"${v}"`));
    }
  });
});
