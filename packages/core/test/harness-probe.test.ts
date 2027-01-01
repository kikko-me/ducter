// D85: detecting the four first-wave harnesses on a machine, from presence only.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountSignedInNow } from "../src/accounts.ts";
import { agentsLast, bubRuntimeAvailable, compareVersions, detectAgent, dimRuntimeAvailable, probeHarnesses, signedInNow } from "../src/harness-probe.ts";

const files = (m: Record<string, string>) => (p: string) => m[p];

test("a machine with all four: logins read from their own commands and files", async () => {
  const r = await probeHarnesses({
    which: (c) => (["claude", "codex", "node", "dsh"].includes(c) ? `/bin/${c}` : null),
    piBundled: () => "", // D363: node runs OAR's bundled pi (a checkout); no version to report
    exec: async (argv) =>
      argv[0]!.endsWith("claude")
        ? { code: 0, out: '{"loggedIn": true}' }
        : argv[0]!.endsWith("codex")
          ? { code: 0, out: "Logged in using ChatGPT" }
          : { code: 0, out: "0.2.2-rc.1" },
    env: {},
    home: "/h",
    dataDir: "/d",
    read: files({ "/h/.pi/agent/models.json": JSON.stringify({ providers: { minimax: { apiKey: "x" } } }), "/d/env": "DEEPSEEK_API_KEY=sk-x\n" }),
    // D416: no Antigravity here (never this Mac's own /Applications).
    exists: () => false,
    dangling: () => false,
  });
  expect(r).toEqual([
    { harness: "claude-code", installed: true, loggedIn: true, canBePartner: true, billing: "plan" },
    { harness: "codex", installed: true, loggedIn: true, canBePartner: true, billing: "plan" },
    { harness: "pi", installed: true, loggedIn: true, canBePartner: true, billing: "usage" }, // D177
    // D156: a copy that answers --version says it; /bin/dsh is no channel Ducter knows.
    { harness: "deepseek-harness", installed: true, loggedIn: true, canBePartner: true, billing: "usage", version: "0.2.2-rc.1", how: "unknown" },
    { harness: "antigravity", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false },
    { harness: "cursor", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false },
    { harness: "devin", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false },
    { harness: "kimi", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false },
    { harness: "opencode", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false },
    // D625/OAR 0.138.1: this build runs Dim, and no `dima` is on this machine, so the row is
    // simply not installed (the card gives its own npm install line; Ducter never runs it).
    { harness: "dim", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false },
    // D996/OAR 0.148.0: Bub the same way (its own installer script; Ducter never runs it).
    { harness: "bub", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false },
    { harness: "grok", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false },
  ]);
});

test("Claude Code is signed in when one of the keys Ducter grants it is in keys.env or the env", async () => {
  const base = {
    which: (c: string) => (c === "claude" ? `/bin/${c}` : null),
    exec: async () => ({ code: 1, out: '{"loggedIn": false}' }),
    env: {},
    home: "/h",
    dataDir: "/d",
    uid: () => 1000,
    only: ["claude-code"] as const,
  };
  const authToken = await probeHarnesses({ ...base, read: files({ "/d/keys.env": "ANTHROPIC_AUTH_TOKEN=sk-ant-fake\n" }) });
  // A gateway token or an API key is paid by use; only the OAuth token (or a login) is the plan.
  expect(authToken).toEqual([{ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true, billing: "usage" }]);
  const apiKey = await probeHarnesses({ ...base, read: files({ "/d/keys.env": "ANTHROPIC_API_KEY=sk-ant-fake\n" }) });
  expect(apiKey[0]).toMatchObject({ loggedIn: true, billing: "usage" });
  const envKey = await probeHarnesses({ ...base, env: { ANTHROPIC_AUTH_TOKEN: "sk-ant-fake" }, read: files({}) });
  expect(envKey[0]!.loggedIn).toBe(true);
  const oauth = await probeHarnesses({ ...base, read: files({ "/d/keys.env": "CLAUDE_CODE_OAUTH_TOKEN=tok-fake\n" }) });
  expect(oauth[0]).toMatchObject({ loggedIn: true, billing: "plan" });
  const none = await probeHarnesses({ ...base, read: files({ "/d/keys.env": "OPENAI_API_KEY=sk-oa-fake\n" }) });
  expect(none[0]!.loggedIn).toBe(false);
});

test("pi with no provider and DeepSeek Harness too old or without a key are not signed in", async () => {
  const base = { which: (c: string) => (c === "node" || c === "dsh" ? `/bin/${c}` : null), env: {}, home: "/h", dataDir: "/d", piBundled: () => "" };
  const old = await probeHarnesses({ ...base, exec: async () => ({ code: 0, out: "0.2.0" }), read: files({ "/d/env": "OO_TOKEN=x" }), only: ["pi", "deepseek-harness"] });
  expect(old).toEqual([
    { harness: "pi", installed: true, loggedIn: false, canBePartner: false },
    { harness: "deepseek-harness", installed: false, loggedIn: false, canBePartner: false },
  ]);
  const nokey = await probeHarnesses({ ...base, exec: async () => ({ code: 0, out: "0.2.2-rc.1" }), read: files({}), only: ["deepseek-harness"] });
  expect(nokey).toEqual([{ harness: "deepseek-harness", installed: true, loggedIn: false, canBePartner: false, version: "0.2.2-rc.1", how: "unknown" }]);
  const envKey = await probeHarnesses({ ...base, env: { DEEPSEEK_API_KEY: "sk" }, exec: async () => ({ code: 0, out: "dsh 0.2.1-rc.5" }), read: files({}), only: ["deepseek-harness"] });
  expect(envKey[0]!.loggedIn).toBe(true);
});

test("D783: the dsh Ducter installed is asked through its launcher (Ducter's Node); the person's own copy and OAR_DSH_BIN are left alone", async () => {
  const own = "/d/tools/node/bin/dsh";
  const launcher = "/d/tools/launch/dsh";
  // What a computer whose own node is too old does: the entry prints nothing and exits 0; the launcher answers.
  const asked: string[] = [];
  const exec = async (argv: string[]) => (asked.push(argv[0]!), { code: 0, out: argv[0] === launcher ? "0.2.2-rc.3\n" : "" });
  const base = { env: {}, home: "/h", dataDir: "/d", read: files({}), realpath: (p: string) => (p === own ? "/d/tools/node/lib/node_modules/@deepseek-ai/dsh/lib/bin.js" : p), only: ["deepseek-harness" as const] };
  const mine = await probeHarnesses({ ...base, which: (c) => (c === "dsh" ? own : null), exists: (p) => p === launcher, exec });
  expect(mine).toEqual([{ harness: "deepseek-harness", installed: true, loggedIn: false, canBePartner: false, version: "0.2.2-rc.3", how: "npm" }]);
  expect(new Set(asked)).toEqual(new Set([launcher]));
  // No launcher yet (installed by an older Ducter): asked as before.
  asked.length = 0;
  const before = await probeHarnesses({ ...base, which: (c) => (c === "dsh" ? own : null), exists: () => false, exec });
  expect(before[0]).toMatchObject({ installed: false });
  expect(new Set(asked)).toEqual(new Set([own]));
  // The person's own copy is first on PATH: theirs runs their way, launcher or not.
  asked.length = 0;
  await probeHarnesses({ ...base, which: (c) => (c === "dsh" ? "/usr/local/bin/dsh" : null), exists: (p) => p === launcher, exec });
  expect(new Set(asked)).toEqual(new Set(["/usr/local/bin/dsh"]));
  // The person's own OAR_DSH_BIN wins over both.
  asked.length = 0;
  await probeHarnesses({ ...base, env: { OAR_DSH_BIN: "/opt/dsh" }, which: (c) => (c === "dsh" ? own : null), exists: (p) => p === launcher, exec });
  expect(new Set(asked)).toEqual(new Set(["/opt/dsh"]));
});

test("D1015: the pi Ducter installed is asked under Ducter's Node; the person's own copy as it is", async () => {
  const own = "/d/tools/node/bin/pi";
  const node = "/d/tools/node/bin/node";
  const asked: string[][] = [];
  const exec = async (argv: string[]) => (asked.push(argv), argv[0] === node ? { code: 0, out: "1.9.0\n" } : { code: 1, out: "SyntaxError" });
  const base = { env: {}, dataDir: "/d", exists: (p: string) => p === node, realpath: (p: string) => (p === own ? "/d/tools/node/lib/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js" : p), exec };
  expect(await detectAgent("pi", { ...base, which: (c) => (c === "pi" ? own : null) })).toMatchObject({ version: "1.9.0", how: "npm", path: own });
  expect(asked).toEqual([[node, own, "--version"]]);
  asked.length = 0;
  await detectAgent("pi", { ...base, which: (c) => (c === "pi" ? "/usr/local/bin/pi" : null) });
  expect(asked).toEqual([["/usr/local/bin/pi", "--version"]]);
});

test("D371: DeepSeek Harness.app's own dsh, signed in with the DeepSeek account (no key): installed with the app, signed in", async () => {
  const bin = "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh";
  const grant = "version: 1\nrecords:\n  deepseek-account-platform/default:\n    kind: grant\n    payload:\n      version: 1\n      token: not-a-real-token\n      issuer: https://platform.deepseek.com\n";
  const r = await probeHarnesses({ which: (c) => (c === "dsh" ? bin : null), exec: async () => ({ code: 0, out: "0.2.2-rc.3\n" }), env: {}, home: "/h", dataDir: "/d", read: files({ "/h/.dsh/.credentials.yaml": grant }), realpath: (p) => p, only: ["deepseek-harness"] });
  expect(r).toEqual([{ harness: "deepseek-harness", installed: true, loggedIn: true, canBePartner: true, billing: "usage", version: "0.2.2-rc.3", how: "app" }]);
  // The app's "install the command" link in /usr/local/bin reads as the app's too.
  const linked = await probeHarnesses({ which: (c) => (c === "dsh" ? "/usr/local/bin/dsh" : null), exec: async () => ({ code: 0, out: "0.2.2-rc.3" }), env: {}, home: "/h", dataDir: "/d", read: files({}), realpath: () => bin, only: ["deepseek-harness"] });
  expect(linked[0]).toMatchObject({ how: "app", loggedIn: false });
  // A grant whose token is gone (signed out in the app) is not a sign-in.
  const out = await probeHarnesses({ which: (c) => (c === "dsh" ? bin : null), exec: async () => ({ code: 0, out: "0.2.2-rc.3" }), env: {}, home: "/h", dataDir: "/d", read: files({ "/h/.dsh/.credentials.yaml": "records:\n  deepseek-account-platform/device:\n    kind: plain\n    payload:\n      id: x\n" }), realpath: (p) => p, only: ["deepseek-harness"] });
  expect(out[0]!.loggedIn).toBe(false);
});

test("D600: the four new agents are read where their own installers put them, and their sign-in by presence only", async () => {
  const rows = await probeHarnesses({
    which: (c) => (c === "devin" || c === "kimi" || c === "opencode" || c === "agent" ? `/bin/${c}` : null),
    exec: async (argv) =>
      argv[1] === "--version"
        ? { code: 0, out: argv[0]!.includes("opencode") ? "opencode 2.3.0" : argv[0]!.includes("devin") ? "3000.14.30821" : argv[0]!.includes("kimi") ? "2.6.3" : "2026.11.1" }
        : argv[1] === "auth" && argv[2] === "status"
          ? { code: 0, out: "Logged in (via Devin).\n  User:\n    Email: a@b.c\n" }
          : argv[1] === "auth" && argv[2] === "list"
            ? { code: 0, out: '{"openai":{"type":"oauth"}}' }
            : { code: 1, out: "" },
    env: {},
    home: "/h",
    dataDir: "/d",
    read: () => undefined,
    exists: (p) => p === "/h/.kimi-code/credentials/kimi-code.json" || p === "/h/.kimi-code/bin/kimi" || p === "/h/.opencode/bin/opencode",
    only: ["cursor", "devin", "kimi", "opencode"],
    cursorBundled: () => "1.5.3",
  });
  expect(rows).toEqual([
    { harness: "cursor", installed: true, noWebTasks: true, loggedIn: false, canBePartner: false, version: "1.5.3", how: "ducter" },
    { harness: "devin", installed: true, noWebTasks: true, loggedIn: true, canBePartner: false, billing: "plan", version: "3000.14.30821", how: "unknown" },
    { harness: "kimi", installed: true, noWebTasks: true, loggedIn: true, canBePartner: false, billing: "plan", version: "2.6.3", how: "unknown" },
    { harness: "opencode", installed: true, noWebTasks: true, loggedIn: true, canBePartner: false, billing: "usage", version: "2.3.0", how: "unknown" },
  ]);
  // The Kimi OAuth file is only looked for; its contents never read (read stays unused above).
  const noSdk = await probeHarnesses({ ...({ which: () => null, exec: async () => ({ code: 1, out: "" }), env: {}, home: "/h", dataDir: "/d", read: () => undefined, exists: () => false } as const), only: ["cursor"] });
  expect(noSdk[0]).toMatchObject({ harness: "cursor", installed: false, noWebTasks: true, loggedIn: false });
});

test("D625: OAR 0.138.1 exports Dim, and the row is ready on `dima` on PATH", async () => {
  expect(await dimRuntimeAvailable()).toBe(true);
  const base = { which: (c: string) => (c === "dima" ? "/bin/dima" : c === "dim-nightly" ? "/bin/dim-nightly" : null), exec: async () => ({ code: 0, out: "dimcode 0.1.0-alpha.29\n" }), env: {}, home: "/h", dataDir: "/d", read: () => undefined, exists: () => false, only: ["dim"] as const };
  const here = await probeHarnesses(base);
  expect(here).toEqual([{ harness: "dim", installed: true, noWebTasks: true, loggedIn: true, canBePartner: false, billing: "usage", version: "0.1.0-alpha.29", how: "unknown" }]);
});

test("D625: an older home with no createDimRuntime still says coming, and is detected on PATH once it is there", async () => {
  const base = { which: (c: string) => (c === "dima" ? "/bin/dima" : c === "dim-nightly" ? "/bin/dim-nightly" : null), exec: async () => ({ code: 0, out: "dimcode 0.1.0-alpha.29\n" }), env: {}, home: "/h", dataDir: "/d", read: () => undefined, exists: () => false, only: ["dim"] as const };
  const coming = await probeHarnesses({ ...base, dimRuntime: async () => false });
  expect(coming).toEqual([{ harness: "dim", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false, trouble: { kind: "coming" } }]);
  const here = await probeHarnesses({ ...base, dimRuntime: async () => true });
  expect(here).toEqual([{ harness: "dim", installed: true, noWebTasks: true, loggedIn: true, canBePartner: false, billing: "usage", version: "0.1.0-alpha.29", how: "unknown" }]);
  // No `dima`: nothing but the truth, not a coming row (the build can run it, it isn't installed).
  const gone = await probeHarnesses({ ...base, which: () => null, dimRuntime: async () => true });
  expect(gone).toEqual([{ harness: "dim", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false }]);
  // A command that answers without Dim's own version line is not Dim.
  const wrong = await probeHarnesses({ ...base, exec: async () => ({ code: 0, out: "some other cli 1.2.3" }), dimRuntime: async () => true });
  expect(wrong[0]).toMatchObject({ harness: "dim", installed: false, noWebTasks: true, loggedIn: false });
  // OAR_DIM_BIN alone is enough (OAR's own order), and the nightly names are candidates.
  const pinned = await probeHarnesses({ ...base, which: () => null, env: { OAR_DIM_BIN: "/opt/dima" }, dimRuntime: async () => true });
  expect(pinned[0]).toMatchObject({ harness: "dim", installed: true, noWebTasks: true, loggedIn: true });
});

test("D630: Cursor is installed only when Ducter's pinned SDK is there, and says a Node floor plainly", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ducter-cursor-probe-"));
  const sdk = (version: string) => {
    const pkg = join(dir, "tools", "node", "lib", "node_modules", "@cursor", "sdk");
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "@cursor/sdk", version, type: "module", exports: { ".": "./index.mjs" } }));
    writeFileSync(join(pkg, "index.mjs"), "export const Cursor = {};\n");
  };
  const base = { which: () => null, exec: async () => ({ code: 1, out: "" }), env: {}, home: "/h", dataDir: dir, read: () => undefined, only: ["cursor"] as const };
  try {
    // Missing: the card offers 安装 (decorate adds installable); the probe itself says not there.
    expect((await probeHarnesses({ ...base, exists: () => false }))[0]).toEqual({ harness: "cursor", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false });
    sdk("1.5.3");
    // Ready, signed out: the SDK is there; no credential file and no key.
    expect((await probeHarnesses({ ...base, exists: () => false }))[0]).toEqual({ harness: "cursor", installed: true, noWebTasks: true, loggedIn: false, canBePartner: false, version: "1.5.3", how: "ducter" });
    // Signed in by the SDK's own store, or by CURSOR_API_KEY in keys.env.
    expect((await probeHarnesses({ ...base, exists: (p: string) => p === "/h/.cursor/sdk/auth.json" }))[0]).toMatchObject({ installed: true, loggedIn: true });
    expect((await probeHarnesses({ ...base, exists: () => false, read: files({ [`${dir}/keys.env`]: "CURSOR_API_KEY=key_x\n" }) }))[0]).toMatchObject({ installed: true, loggedIn: true });
    // Node below OAR's 22.13 floor: said with the version and the need, never an install button.
    expect((await probeHarnesses({ ...base, exists: () => false, cursorNode: () => ({ version: "20.11.0", via: "ducter" }) }))[0]).toMatchObject({ installed: true, version: "1.5.3", trouble: { kind: "node_old", need: "22.13.0", have: "20.11.0", via: "ducter" } });
    // The system's Node is still Ducter's to avoid: the card says so and offers Ducter's own.
    expect((await probeHarnesses({ ...base, exists: () => false, cursorNode: () => ({ version: "20.11.0", via: "system" }) }))[0]).toMatchObject({ installed: true, trouble: { kind: "node_old", via: "system" } });
    // OAR pins the SDK exactly: an older one is not runnable here, and is said as older, not as never there (D1299).
    sdk("1.4.1");
    expect((await probeHarnesses({ ...base, exists: () => false }))[0]).toEqual({ harness: "cursor", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false, version: "1.4.1", trouble: { kind: "too_old", need: "1.5.3" } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("versions compare with prereleases", () => {
  expect(compareVersions("0.2.1-rc.5", "0.2.1-rc.5")).toBe(0);
  expect(compareVersions("0.2.2-rc.1", "0.2.1-rc.5")! > 0).toBe(true);
  expect(compareVersions("0.2.1-rc.4", "0.2.1-rc.5")! < 0).toBe(true);
  expect(compareVersions("0.2.1", "0.2.1-rc.5")! > 0).toBe(true);
  expect(compareVersions("x", "0.2.1")).toBeNull();
});

test("D549: as root, Claude Code is there and signed in but can't take a task (trouble root, never the partner); Codex runs", async () => {
  const base = {
    which: (c: string) => (["claude", "codex"].includes(c) ? `/bin/${c}` : null),
    exec: async (argv: string[]) => (argv[0]!.endsWith("claude") ? { code: 0, out: '{"loggedIn": true}' } : { code: 0, out: "Logged in using ChatGPT" }),
    env: {},
    home: "/root",
    dataDir: "/root/.ducter",
    read: () => undefined,
    only: ["claude-code", "codex"],
  };
  expect(await probeHarnesses({ ...base, uid: () => 0 })).toEqual([
    { harness: "claude-code", installed: true, loggedIn: true, canBePartner: false, billing: "plan", trouble: { kind: "root" } },
    { harness: "codex", installed: true, loggedIn: true, canBePartner: true, billing: "plan" },
  ]);
  expect((await probeHarnesses({ ...base, uid: () => 1000 }))[0]).toEqual({ harness: "claude-code", installed: true, loggedIn: true, canBePartner: true, billing: "plan" });
});

test("D363: node alone is not pi (the single binary runs only a pi command)", async () => {
  const r = await probeHarnesses({ which: (c) => (c === "node" ? "/usr/bin/node" : null), exec: async () => ({ code: 1, out: "" }), env: {}, home: "/h", dataDir: "/d", read: () => undefined, only: ["pi"] });
  expect(r[0]).toMatchObject({ harness: "pi", installed: false });
});

test("D996: OAR 0.148.0 exports Bub; the row is ready when `bub` answers and has its ACP server, off PATH too", async () => {
  expect(await bubRuntimeAvailable()).toBe(true);
  const exec = (acp: string) => async (argv: string[]) => (argv[1] === "acp" ? { code: acp ? 0 : 2, out: acp } : { code: 0, out: "bub 0.6.3.dev1+gb2e54493a\n" });
  const help = "Usage: bub acp [OPTIONS]\n\n  Run Bub as an ACP agent over stdio.\n";
  const base = { which: (c: string) => (c === "bub" ? "/bin/bub" : null), exec: exec(help), env: {}, home: "/h", dataDir: "/d", read: () => undefined, exists: () => false, only: ["bub"] as const };
  const here = await probeHarnesses(base);
  expect(here[0]).toMatchObject({ harness: "bub", installed: true, loggedIn: true, canBePartner: false, version: "0.6.3" });
  // The installer's link, for a service whose PATH lacks ~/.local/bin.
  const linked = await probeHarnesses({ ...base, which: () => null, exists: (p: string) => p === "/h/.local/bin/bub" });
  expect(linked[0]).toMatchObject({ harness: "bub", installed: true });
  // Without the bub-acp-server plugin Bub can't be driven: not offered.
  const noAcp = await probeHarnesses({ ...base, exec: exec("") });
  expect(noAcp).toEqual([{ harness: "bub", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false }]);
  const coming = await probeHarnesses({ ...base, bubRuntime: async () => false });
  expect(coming).toEqual([{ harness: "bub", installed: false, noWebTasks: true, loggedIn: false, canBePartner: false, trouble: { kind: "coming" } }]);
});

// ---------- D1247 (#980): an agent too slow to answer is not one that isn't there ----------
const SLOW = { code: -1, out: "", timedOut: true };
const slowHost = (out: Record<string, string>, slow: () => boolean) => {
  const asked: string[] = [];
  return {
    asked,
    env: {
      which: (c: string) => (out[c] !== undefined ? `/bin/${c}` : null),
      exec: async (argv: string[]) => (asked.push(argv.join(" ")), slow() ? SLOW : { code: 0, out: out[argv[0]!.split("/").at(-1)!] ?? "" }),
      env: { DEEPSEEK_API_KEY: "x" },
      home: "/h",
      read: () => undefined,
      exists: () => false,
      dangling: () => false,
      uid: () => 1000,
    },
  };
};

test("D1247: too slow once is asked again at once; the second answer is the answer", async () => {
  let n = 0;
  const h = slowHost({ dsh: "0.2.2-rc.1" }, () => n++ === 0);
  expect(await probeHarnesses({ ...h.env, dataDir: "/d", only: ["deepseek-harness"] })).toMatchObject([{ installed: true, loggedIn: true, version: "0.2.2-rc.1" }]);
});

test("D1247: too slow twice: what it last answered stands, through a restart too, and is never kept over", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "ducter-probe-slow-"));
  let slow = false;
  const h = slowHost({ claude: '{"loggedIn": true, "email": "a@b.c"}', codex: "Logged in using ChatGPT", dsh: "0.2.2-rc.1" }, () => slow);
  const only = ["claude-code", "codex", "deepseek-harness"];
  const good = await probeHarnesses({ ...h.env, dataDir, only, last: agentsLast(dataDir) });
  expect(good.map((x) => [x.installed, x.loggedIn])).toEqual([[true, true], [true, true], [true, true]]);
  slow = true;
  for (let i = 0; i < 2; i++) expect(await probeHarnesses({ ...h.env, dataDir, only, last: agentsLast(dataDir) })).toEqual(good);
  expect(JSON.parse(readFileSync(join(dataDir, "agents-answered.json"), "utf8"))["claude-code"]).toMatchObject({ installed: true, loggedIn: true });
  // Signed out, said in time: that is the answer now.
  slow = false;
  const out = slowHost({ claude: '{"loggedIn": false}' }, () => false);
  expect(await probeHarnesses({ ...out.env, dataDir, only: ["claude-code"], last: agentsLast(dataDir) })).toMatchObject([{ installed: true, loggedIn: false }]);
  rmSync(dataDir, { recursive: true, force: true });
});

test("D1247: too slow with nothing known before: it is there, signed in as far as its files and keys say", async () => {
  const h = slowHost({ claude: "", dsh: "", kimi: "" }, () => true);
  expect(await probeHarnesses({ ...h.env, dataDir: "/d", only: ["claude-code", "deepseek-harness", "kimi"] })).toMatchObject([
    { harness: "claude-code", installed: true, loggedIn: false },
    { harness: "deepseek-harness", installed: true, loggedIn: true },
    { harness: "kimi", installed: true, loggedIn: false },
  ]);
  expect(await signedInNow("claude-code", { ...h.env, dataDir: "/d" })).toBe("slow");
});

test("D1247: only what ran out of time is filled in: never over a file or a key read in time, never \"not installed\" for a program that is there", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "ducter-probe-slow-"));
  const last = agentsLast(dataDir);
  let slow = false;
  const only = ["claude-code", "deepseek-harness"];
  const read = (out: Record<string, string>, env: Record<string, string>) => probeHarnesses({ ...slowHost(out, () => slow).env, env, dataDir, only, last });
  await read({ dsh: "0.2.2-rc.1" }, { DEEPSEEK_API_KEY: "x" }); // no claude yet, dsh with a key
  slow = true;
  expect(await read({ claude: "", dsh: "" }, {})).toMatchObject([
    { harness: "claude-code", installed: true, loggedIn: false },
    { harness: "deepseek-harness", installed: true, loggedIn: false, version: "0.2.2-rc.1" },
  ]);
  rmSync(dataDir, { recursive: true, force: true });
});

test("D1247: a sign-in asked just now is never answered from before: slow is its own answer", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "ducter-probe-slow-"));
  let slow = false;
  const h = slowHost({ claude: '{"loggedIn": true}' }, () => slow);
  await probeHarnesses({ ...h.env, dataDir, only: ["claude-code"], last: agentsLast(dataDir) });
  slow = true;
  expect(await signedInNow("claude-code", { ...h.env, dataDir })).toBe("slow");
  // A second account the same: signed out before, its check too slow now.
  const now = (r: object) => accountSignedInNow({ harness: "claude-code", slot: 2, dataDir, exec: async () => r as never, env: {} });
  expect([await now({ code: 1, out: '{"loggedIn": false}' }), await now(SLOW), await now({ code: 0, out: '{"loggedIn": true}' }), await now(SLOW)]).toEqual([false, "slow", true, "slow"]);
  rmSync(dataDir, { recursive: true, force: true });
});

test("D1247: the kept answers: a row that isn't whole is as none, the others stand; no email; written whole or not at all", async () => {
  for (const bad of ["{", "null", "[]", '"x"', "7", '{"claude-code":5}', '{"claude-code":{"harness":"claude-code","installed":"yes","loggedIn":true}}', '{"claude-code":{"harness":"codex","installed":true,"loggedIn":true}}']) {
    const dataDir = mkdtempSync(join(tmpdir(), "ducter-probe-slow-"));
    const file = join(dataDir, "agents-answered.json");
    writeFileSync(file, bad);
    const last = agentsLast(dataDir);
    const h = slowHost({ claude: '{"loggedIn": true, "email": "a@b.c"}' }, () => slow);
    let slow = true;
    expect([bad, (await probeHarnesses({ ...h.env, dataDir, only: ["claude-code"], last }))[0]!.loggedIn]).toEqual([bad, false]);
    slow = false;
    await probeHarnesses({ ...h.env, who: true, dataDir, only: ["claude-code"], last });
    const kept = readFileSync(file, "utf8");
    expect([JSON.parse(kept)["claude-code"].loggedIn, kept.includes("a@b.c"), readdirSync(dataDir)]).toEqual([true, false, ["agents-answered.json"]]);
    rmSync(dataDir, { recursive: true, force: true });
  }
  const dataDir = mkdtempSync(join(tmpdir(), "ducter-probe-slow-"));
  writeFileSync(join(dataDir, "agents-answered.json"), '{"codex":5,"pi":{"harness":"pi","installed":true,"loggedIn":true}}');
  expect([agentsLast(dataDir).get("codex"), agentsLast(dataDir).get("pi")?.installed]).toEqual([undefined, true]);
  rmSync(dataDir, { recursive: true, force: true });
});

test("D1299: Grok Build is 2.x; an older grok or Cursor's older command line is said as that, never run", async () => {
  const look = async (bins: Record<string, string>, models = "", o: { env?: Record<string, string>; exists?: (p: string) => boolean } = {}) => {
    const ran: string[][] = [];
    const exec = async (argv: string[]) => (ran.push(argv), { code: 0, out: argv[1] === "--version" ? (bins[argv[0]!.split("/").pop()!] ?? "") : models });
    const r = await probeHarnesses({ which: (c) => (c in bins ? `/bin/${c}` : null), exec, env: o.env ?? {}, home: "/h", dataDir: "/d", read: () => undefined, exists: o.exists ?? (() => false), only: ["grok"] });
    return { row: r[0], ran };
  };
  const two = { grok: "grok 2.0.21 (f5c6f2a85b5a, public 1.0.112)\n" };
  expect((await look(two, "You are logged in with grok.com.\n")).row).toMatchObject({ installed: true, loggedIn: true, canBePartner: false, version: "2.0.21", billing: "plan" });
  expect((await look(two, "You are not authenticated.\n", { exists: () => true })).row).toMatchObject({ installed: true, loggedIn: false });
  expect((await look(two, "You are not authenticated.\n", { env: { XAI_API_KEY: "x" } })).row).toMatchObject({ loggedIn: true, billing: "usage" });
  // It said neither: its sign-in file being there does.
  expect((await look(two, "", { exists: (p) => p === "/h/.grok/auth.json" })).row).toMatchObject({ loggedIn: true });
  const old = await look({ grok: "grok 1.0.106 (f5c6f2a85b5a)\n" });
  expect(old.row).toMatchObject({ installed: false, version: "1.0.106", trouble: { kind: "too_old", need: "2.0.5" } });
  expect(old.ran.every((a) => a[1] === "--version")).toBe(true);
  const cursor = await look({ "cursor-agent": "2026.03.20-44cb435\n" });
  expect(cursor.row).toMatchObject({ installed: false, trouble: { kind: "too_old", need: "2.0.5", from: "cursor" } });
  expect(cursor.ran).toEqual([["/bin/cursor-agent", "--version"]]);
  // The 2.x installer's own `cursor-agent` is no older copy.
  expect((await look({ ...two, "cursor-agent": two.grok }, "You are logged in with grok.com.\n")).row).toMatchObject({ installed: true });
  expect((await look({ "cursor-agent": two.grok })).row?.trouble).toBeUndefined();
});
