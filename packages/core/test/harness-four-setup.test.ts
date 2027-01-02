// D600: the four new agents' sign-in routes, with fakes only: Kimi's device code is carried to the
// person; Devin and OpenCode sign in from a terminal there; Cursor's OAR login relays its link.
// No CLI starts and no live sign-in runs.
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAgentSetup, LOGIN_ANY_LINK_MS, LOGIN_NO_LINK_MS, parseLogin, type AgentSetupSys, type LoginProc } from "../src/agent-setup.ts";
import { HARNESS_FACTS } from "@ducter/protocol/src/harness-facts.ts";
import { HARNESSES } from "@ducter/protocol/src/harnesses.ts";

const tick = () => new Promise((r) => setTimeout(r, 5));

function rig(over: Partial<AgentSetupSys> = {}, opts: { setTimer?: (fn: () => void, ms: number) => unknown } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "ducter-four-setup-"));
  const spawned: { argv: string[]; env: Record<string, string>; proc: FakeProc }[] = [];
  const said: string[] = [];
  const logins: { h: string; url?: string; finish: (ok: boolean) => void }[] = [];
  class FakeProc implements LoginProc {
    onOutput(fn: (t: string) => void) { this.fns.push(fn); }
    write(t: string) { said.push(t); }
    kill() { this.killed = true; }
    exited: Promise<number> = Promise.resolve(0);
    fns: ((t: string) => void)[] = [];
    killed = false;
    say(t: string) { for (const f of this.fns) f(t); }
    finish(code: number) { this.resolve!(code); }
    resolve?: (code: number) => void;
    constructor() { this.exited = new Promise<number>((r) => (this.resolve = r)); }
  }
  const sys: AgentSetupSys = {
    platform: "linux",
    arch: "x64",
    download: async () => new Uint8Array(),
    run: async () => ({ code: 0, out: "" }),
    spawn: (argv, env) => {
      const proc = new FakeProc();
      spawned.push({ argv, env, proc });
      return proc;
    },
    which: (c) => (c === "kimi" ? "/home/w/.kimi-code/bin/kimi" : c === "devin" ? "/home/w/.local/bin/devin" : c === "opencode" ? "/home/w/.opencode/bin/opencode" : null),
    env: () => ({ PATH: "/usr/bin", HOME: "/home/w" }),
    exists: () => false,
    // D630: the OAR Cursor login, faked: a link at once, then whatever the person does.
    login: async (h, i) => {
      i.onUrl("https://cursor.com/login?challenge=x");
      return new Promise<{ ok: boolean }>((resolve) => logins.push({ h, finish: (ok) => resolve({ ok }) }));
    },
    ...over,
  };
  const s = createAgentSetup({ dataDir: join(dir, "d"), sys, probe: async () => {}, changed: () => {}, signedIn: async () => true, waitMs: 60_000, setTimer: () => 0, clearTimer: () => {}, ...opts });
  return { s, spawned, said, logins, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test("D600: Kimi's device code is opened on any device and entered on the page, not pasted back", async () => {
  const r = rig();
  try {
    r.s.login("kimi");
    const sp = r.spawned[0]!;
    expect(sp.argv).toEqual(["/home/w/.kimi-code/bin/kimi", "login"]);
    sp.proc.say("Opening browser for Kimi device login: https://kimi.com/device?code=1\n");
    sp.proc.say("If the browser did not open, paste the URL above and enter code: K7QM-4XPA\n");
    await tick();
    expect(r.s.state("kimi").login).toMatchObject({ state: "waiting", url: "https://kimi.com/device?code=1", code: "K7QM-4XPA" });
    expect(r.s.state("kimi").login?.paste).toBeUndefined();
    sp.proc.finish(0);
    await tick();
    expect(r.s.state("kimi").login?.state).toBe("done");
  } finally {
    r.done();
  }
  expect(parseLogin("kimi", "Opening browser for Kimi device login: https://kimi.com/device?code=1\nenter code: K7QM-4XPA\n")).toEqual({ url: "https://kimi.com/device?code=1", code: "K7QM-4XPA" });
});

test("D600: Devin and OpenCode sign in from a terminal there; Cursor's OAR login relays its link", async () => {
  const r = rig();
  try {
    for (const [h, command] of [["devin", "devin auth login"], ["opencode", "opencode auth login"]] as const) {
      r.s.login(h);
      expect(r.s.state(h).login).toEqual({ state: "terminal", command });
      expect(r.spawned).toHaveLength(0);
      r.s.cancel(h);
    }
    // D630: Cursor signs in through OAR's own Cursor.auth.login; the link is the only thing
    // shown, and the key stays in the SDK's store.
    r.s.login("cursor");
    const login = r.logins[0]!;
    expect(r.s.state("cursor").login).toMatchObject({ state: "waiting", url: "https://cursor.com/login?challenge=x" });
    login.finish(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(r.s.state("cursor").login).toMatchObject({ state: "done" });
    expect(r.s.state("cursor").installable).toBe(true);
    expect(r.s.state("devin").installable).toBe(false);
    expect(r.s.state("kimi").installable).toBe(false);
    expect(r.s.state("opencode").installable).toBe(true);
  } finally {
    r.done();
  }
});

test("D1299: Grok Build's sign-in shows its link and code, opens no browser there, and is not pasted back", async () => {
  const r = rig({ which: (c) => (c === "grok" ? "/home/w/.grok/bin/grok" : null) });
  try {
    r.s.login("grok");
    const sp = r.spawned[0]!;
    expect(sp.argv).toEqual(["/home/w/.grok/bin/grok", "login", "--device-auth"]);
    expect(sp.env.BROWSER).toBe("true");
    sp.proc.say("Read https://docs.grok.com/build/enterprise\n");
    expect(r.s.state("grok").login?.state).toBe("starting");
    sp.proc.say("https://accounts.x.ai/oauth2/device?user_code=K7QM-4XPA\n\nK7QM-4XPA\n");
    await tick();
    expect(r.s.state("grok").login).toMatchObject({ state: "waiting", url: "https://accounts.x.ai/oauth2/device?user_code=K7QM-4XPA", code: "K7QM-4XPA" });
    expect(r.s.state("grok").login?.paste).toBeUndefined();
  } finally {
    r.done();
  }
});

/** A rig whose timers run when told: [ms, fn] as they were set. */
const timed = (which: (c: string) => string | null) => {
  const timers: { ms: number; fn: () => void }[] = [];
  const r = rig({ which }, { setTimer: (fn: () => void, ms: number) => timers.push({ ms, fn }) });
  return { ...r, fire: (ms: number) => timers.filter((t) => t.ms === ms).forEach((t) => t.fn()) };
};
const GROK = (c: string) => (c === "grok" ? "/home/w/.grok/bin/grok" : null);

test("D1313: Grok Build signing in through Cursor shows that link and the code its page shows, in any order and in pieces", async () => {
  const code = "Make sure your browser shows this code: K7QM\n\n";
  const url = "https://cursor.com/loginDeepControl?challenge=abc&uuid=1-2&mode=login&redirectTarget=cli&surface=grok-build";
  const link = `Open this URL in a browser to sign in:\n\n  ${url}\n\n`;
  const wait = "Waiting for the sign-in to finish...\n";
  for (const parts of [[code, link, wait], [link, code, wait], [link.slice(0, 70), link.slice(70) + code + wait], [link, wait]]) {
    const r = timed(GROK);
    try {
      r.s.login("grok");
      for (const p of parts) r.spawned[0]!.proc.say(p);
      await tick();
      expect(r.s.state("grok").login).toMatchObject({ state: "waiting", url });
      expect(r.s.state("grok").login?.code).toBe(parts.join("").includes("K7QM") ? "K7QM" : undefined);
      expect(r.s.state("grok").login?.paste).toBeUndefined();
    } finally {
      r.done();
    }
  }
});

test("D1313: a sign-in never stays at getting ready: an unknown link is shown, and with none it stops and says where", async () => {
  const r = timed(GROK);
  try {
    r.s.login("grok");
    r.spawned[0]!.proc.say("Read https://docs.grok.com/build/enterprise first.\nGo to https://id.example.com/start?x=1 to go on\n");
    expect(r.s.state("grok").login?.state).toBe("starting");
    r.fire(LOGIN_ANY_LINK_MS);
    expect(r.s.state("grok").login).toMatchObject({ state: "waiting", url: "https://id.example.com/start?x=1" });
  } finally {
    r.done();
  }
  const q = timed(GROK);
  try {
    q.s.login("grok");
    q.spawned[0]!.proc.say("Read https://docs.grok.com/build/enterprise\n");
    q.fire(LOGIN_ANY_LINK_MS);
    expect(q.s.state("grok").login?.state).toBe("starting");
    q.fire(LOGIN_NO_LINK_MS - LOGIN_ANY_LINK_MS);
    expect(q.s.state("grok").login).toEqual({ state: "failed", reason: "no_link", command: "grok login --device-auth" });
    expect(q.spawned[0]!.proc.killed).toBe(true);
  } finally {
    q.done();
  }
});

test("D1299: an older grok or Cursor command line is moved over by its own updater; a missing one is never installed", async () => {
  const at = async (bins: Record<string, string>, after: Record<string, string>) => {
    const ran: string[][] = [];
    const r = rig({
      which: (c) => (c in bins ? `/bin/${c}` : null),
      run: async (argv) => {
        ran.push(argv);
        if (argv[1] === "update") return (bins = after), { code: 0, out: "" };
        return { code: 0, out: bins[argv[0]!.slice(5)] ?? "" };
      },
    });
    try {
      r.s.install(["grok"]);
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { updates: ran.filter((a) => a[1] === "update"), setup: r.s.state("grok").setup };
    } finally {
      r.done();
    }
  };
  const two = { grok: "grok 2.0.21" };
  expect(await at({ grok: "grok 1.0.106 (f5c6f2a85b5a)" }, two)).toEqual({ updates: [["/bin/grok", "update", "--channel", "unified"]], setup: undefined });
  expect(await at({ "cursor-agent": "2026.03.20-44cb435" }, two)).toEqual({ updates: [["/bin/cursor-agent", "update", "--channel", "grok"]], setup: undefined });
  // It ended well and the old one still answers: said, never shown as done.
  expect((await at({ grok: "grok 1.0.106" }, { grok: "grok 1.0.106" })).setup).toMatchObject({ phase: "failed" });
  expect(await at({}, two)).toMatchObject({ updates: [], setup: { phase: "failed", reason: "unsupported" } });
  const r = rig();
  try {
    const row = { harness: "grok", installed: false, loggedIn: false };
    expect(r.s.decorate([row])[0]!.installable).toBeUndefined();
    expect(r.s.decorate([{ ...row, trouble: { kind: "too_old", need: "2.0.5" } }])[0]!.installable).toBe(true);
  } finally {
    r.done();
  }
});

test("D600: the facts say what each sign-in is and where it is checked", () => {
  expect(HARNESSES.kimi.signIn).toContain("kimi login");
  expect(HARNESS_FACTS.opencode.channels.value.npm).toBe("@opencode/cli");
  expect(HARNESS_FACTS.devin.memUpdate?.value).toEqual([["devin", "plugins", "update", "nowledge-mem"]]);
  expect(HARNESS_FACTS.opencode.memUpdate?.value).toEqual([["opencode", "plugin", "update", "opencode-nowledge-mem"]]);
  expect(HARNESS_FACTS.cursor.memSteps?.value.contextApp).toBe("cursor");
});
