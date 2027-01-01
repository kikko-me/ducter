// D690 (#280, #276): the updates card's rows say why a computer can't be updated from here, with
// the one line to run; the auto-update switch says which computers it covers; and New tasks start
// offers, per computer, only the AIs on it — from the devices frame, never re-detected.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { strings } from "../src/i18n.ts";

const macLoadout = readFileSync(new URL("../../desktop/internal/i18n/loadout.go", import.meta.url), "utf8");
const macDevup = readFileSync(new URL("../../desktop/internal/i18n/devupdate.go", import.meta.url), "utf8");

const device = (o: Record<string, unknown>) => ({
  id: "local",
  name: "hel",
  kind: "server",
  home: true,
  state: "awake",
  version: "0.1.108",
  harnesses: [],
  abilities: [],
  ...o,
}) as any;

const devicesFrame = (devices: any[]) => ({ t: "devices", devices, reach: { clients: [] } }) as any;
const settingsFrame = (autoUpdate: boolean, quiet?: { start: string; end: string }) =>
  ({ t: "settings", settings: { autoUpdate, ...(quiet ? { quiet } : {}) } }) as any;

function state(lang: "zh" | "en", devices: any[], autoUpdate = false, quiet?: { start: string; end: string }) {
  return import("../src/app.ts").then(({ A }) => {
    A.L = strings(lang);
    A.devices = undefined as any;
    A.receive(devicesFrame(devices));
    A.receive(settingsFrame(autoUpdate, quiet));
    return A;
  });
}

describe("the one line to run on a computer that can't be updated from here", () => {
  test("each way it updates, and its platform, gets the right line", async () => {
    const { updateLine } = await import("../src/devcard.tsx");
    const at = { current: "0.1.108", latest: "0.1.109", available: true };
    // A compiled Windows worker is self: nothing to run by hand.
    expect(updateLine(device({ platform: "win32-x64", update: { ...at, how: "self" } }))).toBe("");
    // A Windows worker from before this release reports source: the PowerShell installer fixes it.
    expect(updateLine(device({ platform: "win32-x64", update: { ...at, how: "source" } }))).toBe('powershell -NoProfile -Command "irm https://ducter.ai/install.ps1 | iex"');
    // A real checkout: its own update.
    expect(updateLine(device({ platform: "linux-x64", update: { ...at, how: "source" } }))).toBe("git pull");
    // Another Mac's app: open it there, its own updater does the rest.
    expect(updateLine(device({ platform: "darwin-arm64", update: { ...at, how: "app" } }))).toBe("curl -fsSL https://ducter.ai/install.sh | sh");
    // Too old to ask: the installer.
    expect(updateLine(device({ platform: "linux-x64", update: { ...at, how: "manual" } }))).toBe("curl -fsSL https://ducter.ai/install.sh | sh");
    expect(updateLine(device({ platform: "win32-x64", update: { ...at, how: "manual" } }))).toBe('powershell -NoProfile -Command "irm https://ducter.ai/install.ps1 | iex"');
    // The container image: a new image, never an installer inside it.
    expect(updateLine(device({ platform: "linux-x64", update: { ...at, how: "image" } }))).toBe("docker compose pull && docker compose up -d --force-recreate");
    // Nothing newer: no line at all.
    expect(updateLine(device({ update: { current: "0.1.109", how: "self" } }))).toBe("");
  });

  test("a container that updates itself has the Update button; a version for a newer image has the line, with why (D1300)", async () => {
    const { installerLines, updatableFromHere } = await import("../src/update-lines.ts");
    const at = { current: "0.1.400", latest: "0.1.410", available: true };
    expect(updatableFromHere(device({ name: "NAS", update: { ...at, how: "self" } }))).toBe(true);
    const old = (name: string) => device({ id: name, name, update: { ...at, how: "image", newImage: true } });
    const line = "docker compose pull && docker compose up -d --force-recreate";
    expect(installerLines([old("NAS")])).toEqual([{ line, names: ["NAS"], why: "devup.how.newimage.one" }]);
    expect(installerLines([old("NAS"), old("Box")])[0]!.why).toBe("devup.how.newimage.many");
    // Two that need the same line for two reasons: the line once, and no reason that is wrong for one of them.
    expect(installerLines([old("NAS"), device({ id: "b", name: "Box", update: { ...at, how: "image" } })])).toEqual([{ line, names: ["NAS", "Box"], why: "" }]);
    for (const lang of ["zh", "en"] as const) for (const k of ["devup.how.newimage", "devup.how.newimage.one", "devup.how.newimage.many", "devup.why.noexec", "devup.why.under_image", "devup.tried"]) {
      const said = (strings(lang).t as (k: string, ...a: string[]) => string)(k, "NAS");
      expect(said).not.toBe(k);
      expect(macDevup).toContain(said.replaceAll("NAS", "%s"));
    }
  });

  test("the switch says which computers it covers, and which are not in it", async () => {
    const { nightHelp } = await import("../src/devcard.tsx");
    const list = [
      device({ id: "local", name: "hel", update: { current: "0.1.108", how: "self" } }),
      device({ id: "w1", name: "Win Worker", home: false, platform: "win32-x64", update: { current: "0.1.108", how: "self" } }),
      device({ id: "m1", name: "MacBook", home: false, platform: "darwin-arm64", update: { current: "0.1.108", how: "app" } }),
      device({ id: "s1", name: "Source box", home: false, platform: "linux-x64", update: { current: "0.1.108", how: "source" } }),
    ];
    const A = await state("zh", list, true, { start: "23:00", end: "08:00" });
    expect(nightHelp(list, A.settings!)).toBe("免打扰的 23:00 到 08:00 之间，一台一台地更新：hel、Win Worker。MacBook、Source box 不自动更新。");
    A.L = strings("en");
    expect(nightHelp(list, A.settings!)).toBe("In your quiet hours (23:00 to 08:00), one computer at a time: hel, Win Worker. MacBook, Source box don't update themselves.");
    // Settings P1: the switch off describes no night plan, only that each row says how.
    expect(nightHelp(list, { ...A.settings!, autoUpdate: false })).toBe("Off: a new version waits until you press Update.");
    A.L = strings("zh");
    expect(nightHelp(list, { ...A.settings!, autoUpdate: false })).toBe("关着：有新版本时，等你点「更新」再更新。");
    // On with nothing self: what the switch covers is said, not faked.
    const one = [device({ name: "MacBook", update: { current: "0.1.108", how: "app" } })];
    const A2 = await state("zh", one, true);
    expect(nightHelp(one, A2.settings!)).toBe("现在没有电脑会自己更新；每一台怎么更新，看它那一行。");
  });
});

describe("per-computer agents in New tasks", () => {
  const cc = { harness: "claude-code", installed: true, loggedIn: true, canBePartner: true };
  const cx = { harness: "codex", installed: true, loggedIn: true, canBePartner: true };
  const pi = { harness: "pi", installed: true, loggedIn: true };
  const devices = [
    device({ id: "local", name: "MacBook", kind: "laptop", harnesses: [cc, cx] }),
    device({
      id: "dev_win",
      name: "Win Worker",
      kind: "laptop",
      home: false,
      platform: "win32-x64",
      harnesses: [{ harness: "claude-code", installed: false, loggedIn: false }, cx, pi],
    }),
  ];

  test("agentsOn reads one computer's signed-in task agents from the devices frame", async () => {
    const { agentsOn, newTasksComputer, taskComputers } = await import("../src/partner-story.tsx");
    const A = await state("zh", devices);
    const win = taskComputers().find((d) => d.id === "dev_win")!;
    expect(agentsOn(win).sort()).toEqual(["codex", "pi"]);
    expect(agentsOn(newTasksComputer("local")).sort()).toEqual(["claude-code", "codex"]);
    // 自动 (no computer named): every AI signed in where tasks run, each once.
    expect(agentsOn(newTasksComputer("")).sort()).toEqual(["claude-code", "codex", "pi"]);
    expect(newTasksComputer("dev_win")?.name).toBe("Win Worker");
    expect(newTasksComputer(undefined)).toBeUndefined();
    // The old pin is kept only where that AI is (the picker's options are this list).
    expect(agentsOn(win).includes("claude-code")).toBe(false);
  });

  test("the new words are in both languages, and the same as the Mac's", () => {
    const zh = strings("zh");
    const en = strings("en");
    expect(zh.t("newtasks.who.auto.here", "Win Worker")).toBe("在 Win Worker 上能做的 AI 里挑。");
    expect(en.t("newtasks.who.auto.here", "Win Worker")).toBe("Picked among the AIs on Win Worker.");
    expect(zh.t("said.newtasks.who.dropped", "Claude Code", "Win Worker")).toBe("Claude Code 不在 Win Worker 上，谁来做换成了自动。");
    expect(en.t("said.newtasks.who.dropped", "Claude Code", "Win Worker")).toBe("Claude Code isn't on Win Worker, so Who goes back to automatic.");
    expect(zh.t("loadout.add.install.here", "Win Worker")).toBe("Win Worker 上还没装。");
    expect(en.t("loadout.add.install.here", "Win Worker")).toBe("Not installed on Win Worker.");
    for (const k of ["newtasks.who.auto.here", "said.newtasks.who.dropped", "loadout.add.install.here"]) {
      for (const L of [zh, en]) expect(L.t(k, "X", "Y")).not.toBe(k);
      expect(macLoadout).toContain(`"${k}":`);
    }
    // The updates rows' words: the why lines and the switch's coverage, in the Mac's table too.
    for (const k of ["devup.how.app", "devup.how.manual", "devup.how.source", "settings.versions.night.note", "settings.versions.night.quiet", "settings.versions.night.others", "settings.versions.night.none", "settings.versions.night.off"]) {
      for (const L of [zh, en]) expect(L.t(k, "X", "Y", "Z")).not.toBe(k);
      expect(macDevup).toContain(`"${k}":`);
    }
  });
});
describe("a Ducter in a container that updates itself at night (D1232)", () => {
  const nas = (nightly: object, more = {}) => device({ name: "NAS", update: { current: "0.1.340", latest: "0.1.341", available: true, how: "image", nightly: { lookedAt: "2026-12-29T04:17:00Z", ...nightly }, ...more } });
  const missed = { missed: { nights: 3, why: "busy" } };
  test("nothing is owed until nights went by without, and never the shared block's line too", async () => {
    const { installerLines, updatesAtNight } = await import("../src/update-lines.ts");
    expect([updatesAtNight(nas({})), updatesAtNight(nas(missed)), updatesAtNight(device({ update: { how: "image" } }))]).toEqual([true, false, false]);
    expect(installerLines([nas({})])).toEqual([]);
    expect(installerLines([nas(missed)])).toEqual([]);
  });
  test("the switch says it isn't its own", async () => {
    const { nightHelp } = await import("../src/devcard.tsx");
    const A = await state("en", [nas({})], true);
    expect(nightHelp([nas({})], A.settings!)).toBe("NAS updates itself at night; this switch doesn't change that.");
    expect(nightHelp([nas({})], { ...A.settings!, autoUpdate: false })).toBe("Off: a new version waits until you press Update. NAS updates itself at night; this switch doesn't change that.");
  });
  test("zh and en have every word, the Mac the same ones", () => {
    for (const k of ["devup.night", "devup.night.now", "devup.night.line", "devup.night.busy", "devup.night.other"])
      for (const l of ["zh", "en"] as const) expect(macDevup).toContain(JSON.stringify(strings(l).t(k).replace(/undefined/g, "")).slice(1, 12));
  });
});

test("D1235: a signed-in site offers Sign out only while there is a sign-in to end; else Remove", async () => {
  const { siteAct } = await import("../src/devcard.tsx");
  expect([{ state: "seen", cookies: 6 }, { cookies: 9 }, { cookies: 0 }, { state: "seen", cookies: 0 }, { state: "refused", cookies: 4 }].map((s) => strings("en").t(siteAct(s) as never))).toEqual(["Sign out", "Sign out", "Remove", "Remove", "Remove"]);
});
