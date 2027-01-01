// D363: an AI agent's row on a device card and the lend sheet: where it stands (安装, 正在装上…,
// 登录, the sign-in in place, 可以用了), what the lend sheet offers checked, and the words in both
// languages, with no dot joins (D291).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import type { DeviceHarness } from "@ducter/protocol";
import { grokInstallLine, agentRowLook, anyInstalling, anyReady, failedDetailWords, offerable, troubleWords } from "../src/agent-setup-view.ts";
import { loginSteps, loginTrouble, manualWhereKey, minutesLeft, shortUrl, terminalKey, termsKey } from "../src/agent-setup.tsx";
import { agentSetupWords } from "../src/i18n-agentsetup.ts";

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const h = (harness: string, o: Partial<DeviceHarness> = {}): DeviceHarness => ({ harness, installed: false, loggedIn: false, canBePartner: false, ...o });

describe("a row's look", () => {
  test("D549: an agent that won't run as root where Ducter runs as root: its own look, signed in or not, with its why in both languages", () => {
    expect(agentRowLook(h("claude-code", { installed: true, loggedIn: true, trouble: { kind: "root" } }))).toBe("cant");
    expect(agentRowLook(h("claude-code", { installed: true, trouble: { kind: "root" } }))).toBe("cant");
    for (const f of ["i18n-agentsetup.ts"]) for (const k of ["ag.trouble.root", "ag.trouble.root.why"]) expect(src(f).split(`"${k}":`).length).toBe(3);
    expect(src("agent-setup.tsx")).toContain('t("ag.trouble.root.why", name)');
  });

  test("installing, then not signed in, then its sign-in, then ready", () => {
    expect(agentRowLook(h("codex", { installable: true }))).toBe("install");
    expect(agentRowLook(h("codex", { installable: true, setup: { phase: "queued" } }))).toBe("queued");
    expect(agentRowLook(h("codex", { installable: true, setup: { phase: "installing" } }))).toBe("installing");
    expect(agentRowLook(h("codex", { installable: true, setup: { phase: "failed", reason: "network" } }))).toBe("failed");
    expect(agentRowLook(h("codex", { installed: true }))).toBe("signin");
    expect(agentRowLook(h("codex", { installed: true, login: { state: "waiting", url: "https://auth.openai.com/codex/device", code: "ABCD-EFGHI" } }))).toBe("login");
    expect(agentRowLook(h("codex", { installed: true, loggedIn: true, login: { state: "done" } }))).toBe("ready"); // D518: 登录好了 on a ready row
    expect(agentRowLook(h("codex", { installed: true, loggedIn: true }))).toBe("ready");
    // An older Ducter there can't install: nothing to press.
    expect(agentRowLook(h("deepseek-harness"))).toBe("missing");
    // D625/OAR 0.138.1: a current home says missing or ready; an older home's coming still reads.
    expect(agentRowLook(h("dim"))).toBe("missing");
    expect(agentRowLook(h("dim", { installed: true, loggedIn: true }))).toBe("ready");
    expect(agentRowLook(h("dim", { trouble: { kind: "coming" } }))).toBe("coming");
  });

  test("#368: installed but it doesn't start: a failed row with its own line, the Node it needs, or that it said nothing; in both languages", () => {
    const node = { phase: "failed" as const, reason: "no_answer" as const, node: { have: "20.11.1", need: "24.9.0" } };
    expect(agentRowLook(h("deepseek-harness", { installable: true, setup: node }))).toBe("failed");
    expect(failedDetailWords(node, "haswell")).toEqual({ key: "ag.no_answer.node", args: ["24.9.0", "haswell", "20.11.1"] });
    expect(failedDetailWords({ phase: "failed", reason: "no_answer", detail: "SyntaxError: Unexpected identifier 'assert'" }, "haswell")).toEqual({ text: "SyntaxError: Unexpected identifier 'assert'" });
    expect(failedDetailWords({ phase: "failed", reason: "no_answer" }, "haswell")).toEqual({ key: "ag.no_answer.silent", args: [] });
    // Any other failure keeps the installer's own line, or none.
    expect(failedDetailWords({ phase: "failed", reason: "network", detail: "npm error code ENOTFOUND" }, "haswell")).toEqual({ text: "npm error code ENOTFOUND" });
    expect(failedDetailWords({ phase: "failed", reason: "failed" }, "haswell")).toBeUndefined();
    for (const l of ["zh", "en"] as const) {
      const w = agentSetupWords[l] as Record<string, string>;
      for (const k of ["ag.failed.no_answer", "ag.no_answer.node", "ag.no_answer.silent"]) expect(w[k]).toBeTruthy();
      expect(w["ag.no_answer.node"]!.split("%s").length).toBe(4);
    }
  });

  test("the lend sheet offers what can be installed, Codex and Claude Code checked, pi not", () => {
    const hs = [h("claude-code", { installable: true }), h("codex", { installed: true }), h("pi", { installable: true }), h("deepseek-harness")];
    expect(offerable(hs)).toEqual([
      { harness: "claude-code", checked: true },
      { harness: "pi", checked: false },
    ]);
    // D371: DeepSeek Harness where Ducter can install it: offered, before pi, not checked.
    expect(offerable([...hs.slice(0, 3), h("deepseek-harness", { installable: true })])).toEqual([
      { harness: "claude-code", checked: true },
      { harness: "deepseek-harness", checked: false },
      { harness: "pi", checked: false },
    ]);
    // D600: OpenCode can be installed by Ducter; Devin, Kimi and Cursor only by their own installers.
    const four = [h("opencode", { installable: true }), h("devin", { installable: false }), h("kimi"), h("cursor")];
    expect(offerable(four)).toEqual([{ harness: "opencode", checked: false }]);
    expect(anyReady(hs)).toBe(false);
    expect(anyReady([h("codex", { installed: true, loggedIn: true })])).toBe(true);
    expect(anyInstalling([h("pi", { setup: { phase: "queued" } })])).toBe(true);
  });
});

test("a sign-in link reads as one short line", () => {
  expect(shortUrl("https://auth.openai.com/codex/device")).toBe("auth.openai.com/codex/device");
  expect(shortUrl("https://claude.com/cai/oauth/authorize?code=true&client_id=9d1c250a-e61b-44d9&scope=x")).toBe("claude.com/cai/oauth/authorize?code=true&cl…");
});

describe("where it shows", () => {
  test("the card's socket and a coin's detail use the row; the card looks again when it opens", () => {
    const card = src("devcard.tsx");
    expect(card).toContain("<AgentRow key={h.harness} dv={dv} h={h} />");
    expect(card).toContain("<AgentRow dv={dv} h={h} />");
    expect(card).toContain('A.agentSetup(dv.home ? "local" : dv.id, "look")');
    const lend = src("lend.tsx");
    expect(lend).toContain("<LendAgents dv={dv} done={done} setDone={setDone} />");
    expect(lend).toContain('t("lend.setup.q")');
    const row = src("agent-setup.tsx");
    for (const k of ["ag.login.${k}.1", "ag.login.${k}.2", "ag.login.paste", "ag.login.pi", "ag.retry", "ag.login.wait.paste", "ag.login.confirming"]) expect(row).toContain(k);
  });
});

// D518: a sign-in from a server: two steps in each agent's words, a live line, how it ended.
test("a sign-in's steps, its trouble and its time left, in both languages", () => {
  expect(loginSteps("claude-code")).toEqual({ open: "ag.login.claude.1", code: "ag.login.claude.2" });
  expect(loginSteps("codex")).toEqual({ open: "ag.login.codex.1", code: "ag.login.codex.2" });
  expect(loginSteps("antigravity")).toEqual({ open: "ag.login.agy.1", code: "ag.login.agy.2" });
  // D600: Kimi's device code is entered on the page, so it is two steps like Codex and AGY.
  expect(loginSteps("kimi")).toEqual({ open: "ag.login.kimi.1", code: "ag.login.kimi.2" });
  expect(loginTrouble({ state: "expired" })).toBe("ag.login.expired");
  expect(loginTrouble({ state: "failed", reason: "not_seen" })).toBe("ag.login.not_seen");
  expect(loginTrouble({ state: "failed", reason: "no_answer" })).toBe("ag.login.no_answer");
  expect(loginTrouble({ state: "failed", reason: "wrong_code" })).toBe("ag.login.wrong_code");
  // D523: its sign-in ended well, its own check got no answer from its service.
  expect(loginTrouble({ state: "failed", reason: "offline" })).toBe("ag.login.unreachable");
  expect(loginTrouble({ state: "failed", reason: "slow" })).toBe("ag.login.slow");
  expect(loginTrouble({ state: "failed" })).toBe("ag.login.failed");
  expect(minutesLeft(15 * 60_000, 0)).toBe(15);
  expect(minutesLeft(61_000, 0)).toBe(2);
  expect(minutesLeft(0, 5000)).toBe(1);
  const keys = ["ag.signing_in", "ag.login.wait.paste", "ag.login.wait.self", "ag.login.wait.cursor", "ag.login.grok.1", "ag.login.grok.2", "ag.login.wait.grok", "ag.grok.was", "ag.grok.where", "ag.trouble.from_cursor", "ag.cursor.where", "ag.login.left", "ag.login.confirming", "ag.login.not_seen", "ag.login.slow", "ag.login.unreachable", "ag.login.no_answer", "ag.login.send", "ag.login.claude.1", "ag.login.claude.2", "ag.login.codex.1", "ag.login.codex.2", "ag.login.agy.1", "ag.login.agy.2", "ag.login.kimi.1", "ag.login.kimi.2", "ag.login.devin", "ag.login.opencode", "ag.login.cursor.1", "ag.login.cursor.2", "ag.kimi.where", "ag.kimi.terms", "ag.opencode.where", "ag.opencode.terms", "ag.devin.where", "ag.devin.terms", "ag.cursor.where", "ag.cursor.terms", "ag.node.update", "ag.node.install", "ag.node_old.why.ducter", "ag.node_old.why.system", "ag.login.dim", "ag.dim.where", "ag.coming"];
  for (const lang of ["zh", "en"] as const) for (const k of keys) expect(agentSetupWords[lang][k]).toBeTruthy();
  // 好了 / Done read as "I finished" beside the paste box; it sends the code.
  expect(agentSetupWords.zh["ag.login.send"]).toBe("确认登录");
  expect(agentSetupWords.en["ag.login.send"]).toBe("Confirm");
  // The Mac's words are the same (apps/desktop/internal/i18n/agentsetup.go).
  const mac = readFileSync(new URL("../../desktop/internal/i18n/agentsetup.go", import.meta.url), "utf8");
  for (const lang of ["zh", "en"] as const) for (const k of keys) expect(mac).toMatch(new RegExp(`"${k.replace(/\./g, "\\.")}":\\s+${JSON.stringify(agentSetupWords[lang][k]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
});

// D600: a terminal-only sign-in says each agent's own command, and the terms come before a sign-in
// that uses the person's own account or key. Cursor is never offered its forbidden OAuth app.
test("D600: the four new agents' terminal, manual-install and terms lines", () => {
  expect(terminalKey("pi")).toBe("ag.login.pi");
  expect(terminalKey("devin")).toBe("ag.login.devin");
  expect(terminalKey("opencode")).toBe("ag.login.opencode");
  expect(terminalKey("cursor")).toBe("ag.login.pi"); // no terminal-only Cursor: it signs in from OAR's link
  expect(loginSteps("cursor")).toEqual({ open: "ag.login.cursor.1", code: "ag.login.cursor.2" });
  expect(manualWhereKey("devin")).toBe("ag.devin.where");
  expect(manualWhereKey("kimi")).toBe("ag.kimi.where");
  expect(manualWhereKey("cursor")).toBe("ag.cursor.where");
  // D1299: Grok Build, and what stands there from before it.
  expect(loginSteps("grok")).toEqual({ open: "ag.login.grok.1", code: "ag.login.grok.2" });
  expect(manualWhereKey("grok")).toBe("ag.grok.where");
  expect(agentSetupWords.en["ag.grok.where"]).toStartWith("Formerly Cursor.");
  expect(grokInstallLine("linux-x64")).toBe("curl -fsSL https://x.ai/cli/unified/install.sh | bash");
  expect(grokInstallLine("win32-x64")).toBe("irm https://x.ai/cli/unified/install.ps1 | iex");
  expect(troubleWords({ version: "1.4.1", trouble: { kind: "too_old", need: "1.5.3" } })).toEqual({ word: "ag.trouble.too_old", args: ["1.4.1", "1.5.3"], button: "update" });
  expect(troubleWords({ trouble: { kind: "too_old", need: "2.0.5", from: "cursor" } })).toEqual({ word: "ag.trouble.from_cursor", args: [], button: "update" });
  expect(manualWhereKey("opencode")).toBeUndefined();
  // D625: Dim signs in by itself and is not installed by Ducter.
  expect(terminalKey("dim")).toBe("ag.login.dim");
  expect(manualWhereKey("dim")).toBe("ag.dim.where");
  expect(agentSetupWords.en["ag.coming"]).toBe("Coming soon");
  expect(agentSetupWords.zh["ag.coming"]).toBe("即将支持");
  expect(termsKey("kimi")).toBe("ag.kimi.terms");
  expect(termsKey("opencode")).toBe("ag.opencode.terms");
  expect(agentSetupWords.en["ag.login.opencode"]).toContain("do not choose Claude's subscription");
  expect(agentSetupWords.en["ag.cursor.terms"]).toContain("never route around");
  expect(agentSetupWords.en["ag.trouble.node_old"]).toBe("Node.js is too old");
  expect(agentSetupWords.zh["ag.cursor.where"]).toContain("SDK");
  expect(agentSetupWords.zh["ag.login.kimi.1"]).toContain("Kimi");
});

// D518: a tray tile holds its name with room on both sides; a long one grows it (never clipped).
test("a coin tile pads its name and grows for a long one", () => {
  const css = readFileSync(new URL("../static/app.css", import.meta.url), "utf8");
  const rule = /\n\.coin-tile \{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect(rule).toContain("padding: 4px 8px 2px");
  expect(rule).toContain("min-width: 70px");
  expect(rule).not.toMatch(/(^|[ ;])width: 70px/);
});
