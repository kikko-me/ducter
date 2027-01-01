// D363: a worker service finds the agents the person installed themselves: the login shell's PATH,
// the usual per-user folders (nvm, npm's prefix, ~/.local/bin, Homebrew on Linux), then Ducter's
// own tools folder; and a cheap fingerprint that moves when one is installed or signed in by hand.
import { expect, test } from "bun:test";
import { agentPath, agentSignature, atMostEvery, captureLoginPath, narrowAgentPath, parseLoginPath, savedLoginPath, userAgentDirs, widenAgentPath, type AgentPathFs } from "../src/agent-path.ts";
import { until } from "../../../scripts/test/wait.ts";

function fakeFs(files: Record<string, string | true>, dirs: Record<string, string[]> = {}): AgentPathFs {
  return {
    exists: (p) => p in files || p in dirs,
    readdir: (p) => dirs[p] ?? [],
    read: (p) => (typeof files[p] === "string" ? (files[p] as string) : undefined),
  };
}

test("the usual places: ~/.local/bin, npm's prefix, every nvm node newest first, Homebrew on Linux; only those there", () => {
  const fs = fakeFs(
    { "/home/w/.npmrc": "prefix=~/.npm-global\n", "/home/w/.npm-global/bin": true, "/home/w/.local/bin": true, "/home/linuxbrew/.linuxbrew/bin": true, "/home/w/.nvm/versions/node/v20.11.1/bin": true, "/home/w/.nvm/versions/node/v22.9.0/bin": true },
    { "/home/w/.nvm/versions/node": ["v20.11.1", "v22.9.0"] },
  );
  expect(userAgentDirs({ home: "/home/w", env: {}, fs })).toEqual(["/home/w/.local/bin", "/home/w/.npm-global/bin", "/home/w/.nvm/versions/node/v22.9.0/bin", "/home/w/.nvm/versions/node/v20.11.1/bin", "/home/linuxbrew/.linuxbrew/bin"]);
});

test("agentPath: the process's own first, then the login shell's, the usual places, Ducter's tools last; each once", () => {
  const fs = fakeFs({ "/home/w/.local/bin": true });
  const p = agentPath({ dataDir: "/home/w/.ducter", env: { PATH: "/usr/bin:/bin" }, home: "/home/w", fs, login: ["/home/w/.nvm/versions/node/v22.9.0/bin", "/usr/bin"] }).split(":");
  expect(p).toEqual(["/usr/bin", "/bin", "/home/w/.nvm/versions/node/v22.9.0/bin", "/home/w/.local/bin", "/home/w/.ducter/tools/node/bin", "/home/w/.ducter/tools/bin"]);
});

test("the login shell's PATH between its markers, whatever an rc file prints around it", async () => {
  expect(parseLoginPath("Welcome!\n__DUCTER_PATH__/a/bin:/usr/bin:relative__DUCTER_END__\nbye")).toEqual(["/a/bin", "/usr/bin"]);
  expect(parseLoginPath("no markers")).toBeUndefined();
  let argv: string[] = [];
  const got = await captureLoginPath({ shell: "/bin/bash", run: async (a) => ((argv = a), { code: 0, out: "nvm says hi\n__DUCTER_PATH__/x/bin__DUCTER_END__" }) });
  expect(argv.slice(0, 2)).toEqual(["/bin/bash", "-lic"]);
  expect(got).toEqual(["/x/bin"]);
  expect(await captureLoginPath({ shell: "/bin/zsh", run: async () => Promise.reject(new Error("no shell")) })).toBeUndefined();
});

test("the fingerprint moves when an agent appears or a sign-in file changes, not otherwise", () => {
  let codex: string | null = null;
  const times: Record<string, number> = {};
  const sig = () => agentSignature({ dataDir: "/d", home: "/home/w", env: {}, which: (c) => (c === "codex" ? codex : null), mtime: (p) => times[p] });
  const a = sig();
  expect(sig()).toBe(a);
  codex = "/home/w/.local/bin/codex";
  times[codex] = 1;
  const b = sig();
  expect(b).not.toBe(a);
  times["/home/w/.codex/auth.json"] = 2; // `codex login` in a terminal
  const c = sig();
  expect(c).not.toBe(b);
  times["/home/w/.dsh/.credentials.yaml"] = 3; // D371: signed in in DeepSeek Harness.app
  expect(sig()).not.toBe(c);
});

test("D1307: Claude Code writing in its own file moves nothing until somebody signs in, out or changes account", () => {
  let file = JSON.stringify({ oauthAccount: { accountUuid: "a", organizationUuid: "o" }, tipsHistory: 1 });
  let at = 1;
  let reads = 0;
  const sig = () => agentSignature({ dataDir: "/d", home: "/home/d1307", env: {}, which: () => null, mtime: (p) => (p === "/home/d1307/.claude.json" ? at : undefined), read: () => (reads++, file) });
  const a = sig();
  for (let i = 0; i < 3; i++) (at += 1), (file = JSON.stringify({ oauthAccount: { accountUuid: "a", organizationUuid: "o" }, tipsHistory: i })), expect(sig()).toBe(a);
  expect(reads).toBe(4);
  expect(sig()).toBe(a);
  expect(reads).toBe(4); // not read again while its time stands
  (at += 1), (file = "{\"oauthAcc"); // being written
  expect(sig()).toBe(a);
  file = JSON.stringify({ oauthAccount: { accountUuid: "b", organizationUuid: "o" } }); // the same time, now whole
  const b = sig();
  expect(b).not.toBe(a);
  expect(b).not.toContain("accountUuid");
  (at += 1), (file = "{}"); // signed out
  expect(sig()).not.toBe(b);
});

test("D1307: after a change the agents are asked at once, then at most once in the gap, one ask at a time, and the last change is kept", async () => {
  let asked = 0;
  let end!: () => void;
  const m = atMostEvery(() => (asked++, new Promise<void>((r) => (end = r))), 30);
  for (let i = 0; i < 5; i++) m.changed();
  expect(asked).toBe(1);
  await Bun.sleep(60);
  expect(asked).toBe(1); // the first is still out
  end();
  await until("the second ask", () => asked === 2);
  end();
  await Bun.sleep(60);
  expect(asked).toBe(2); // nothing changed since
  m.changed();
  expect(asked).toBe(3);
  m.changed();
  m.stop();
  end();
  await Bun.sleep(60);
  expect(asked).toBe(3);
});

test("a Mac app's own command line: DeepSeek Harness.app's dsh, in /Applications or ~/Applications, after the usual places", () => {
  const sys = "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin";
  const own = "/Users/w/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin";
  expect(userAgentDirs({ home: "/Users/w", env: {}, fs: fakeFs({ "/opt/homebrew/bin": true, [sys]: true }) })).toEqual(["/opt/homebrew/bin", sys]);
  expect(userAgentDirs({ home: "/Users/w", env: {}, fs: fakeFs({ [own]: true }) })).toEqual([own]);
});

test("Windows (D684, #270): the person's own agent folders, joined with ';', never a ':' glue", () => {
  const home = "C:\\Users\\u";
  const fs = fakeFs({
    "C:\\Users\\u\\.local\\bin": true,
    "C:\\Users\\u\\.bun\\bin": true,
    "C:\\Users\\u\\AppData\\Roaming\\npm": true,
    "C:\\Users\\u\\AppData\\Local\\Programs\\Ducter": true,
    "C:\\Program Files\\Git\\cmd": true,
    "C:\\Program Files\\nodejs": true,
  });
  const env = { Path: "C:\\Windows;C:\\Tools", APPDATA: "C:\\Users\\u\\AppData\\Roaming", LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local", ProgramFiles: "C:\\Program Files" };
  expect(userAgentDirs({ home, env, fs, platform: "win32" })).toEqual([
    "C:\\Users\\u\\.local\\bin", "C:\\Users\\u\\.bun\\bin", "C:\\Users\\u\\AppData\\Roaming\\npm",
    "C:\\Users\\u\\AppData\\Local\\Programs\\Ducter", "C:\\Program Files\\Git\\cmd", "C:\\Program Files\\nodejs",
  ]);
  const p = agentPath({ dataDir: "C:\\Users\\u\\.ducter", env, home, fs, login: ["C:\\login\\bin"], platform: "win32" }).split(";");
  expect(p[0]).toBe("C:\\Windows");
  expect(p).toContain("C:\\Users\\u\\.local\\bin");
  expect(p).toContain("C:\\login\\bin");
  expect(p).toContain("C:\\Users\\u\\.ducter\\tools\\bin");
  expect(p.join(";")).not.toContain(":C:");
});

test("Windows: a saved login PATH is split with ';' and its drive paths are kept", () => {
  const fs = fakeFs({ "/d/login-path": "C:\\Users\\u\\.local\\bin;C:\\Tools\n" });
  expect(savedLoginPath("/d", fs, "win32")).toEqual(["C:\\Users\\u\\.local\\bin", "C:\\Tools"]);
  expect(parseLoginPath("__DUCTER_PATH__C:\\A;/b__DUCTER_END__", "win32")).toEqual(["C:\\A", "/b"]);
  expect(parseLoginPath("__DUCTER_PATH__/a:/usr/bin__DUCTER_END__", "linux")).toEqual(["/a", "/usr/bin"]);
});

test("Windows: the login shell is never run (System32's bash.exe is WSL's)", async () => {
  let ran = false;
  const got = await captureLoginPath({ platform: "win32", run: async () => ((ran = true), { code: 0, out: "" }) });
  expect(got).toBeUndefined();
  expect(ran).toBe(false);
});

// A home that stops takes its own tools folders off PATH again: a process that starts many homes
// (the partner eval starts hundreds) otherwise carries every one's folders, and each later look walks them.
test("narrowAgentPath takes back only this data folder's tools folders", () => {
  const env: Record<string, string | undefined> = { PATH: "/usr/bin:/bin" };
  const fs = fakeFs({});
  widenAgentPath({ dataDir: "/d/a", env, fs, home: "/h", login: [], platform: "linux" });
  widenAgentPath({ dataDir: "/d/ab", env, fs, home: "/h", login: [], platform: "linux" });
  expect(env.PATH).toBe("/usr/bin:/bin:/d/a/tools/node/bin:/d/a/tools/bin:/d/ab/tools/node/bin:/d/ab/tools/bin");
  expect(narrowAgentPath({ dataDir: "/d/a", env, platform: "linux" })).toBe(true);
  expect(env.PATH).toBe("/usr/bin:/bin:/d/ab/tools/node/bin:/d/ab/tools/bin");
  expect(narrowAgentPath({ dataDir: "/d/a", env, platform: "linux" })).toBe(false);
  const win: Record<string, string | undefined> = { Path: "C:\\Windows;C:\\D\\Tools\\bin;C:\\D\\toolsx" };
  expect(narrowAgentPath({ dataDir: "c:\\d", env: win, platform: "win32" })).toBe(true);
  expect(win.Path).toBe("C:\\Windows;C:\\D\\toolsx");
});
