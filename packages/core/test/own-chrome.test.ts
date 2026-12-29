// D-PENDING-CHROME: work that needs the person signed in, signed up or proven human goes to their
// own Chrome on a computer of theirs, early. The shape measured on a server home (2026-12-29): six
// asks in 45 minutes, every one with `step` filled, a Mac connected all along, and the offer to go
// on in the Mac's Chrome (D505) never shown. Fakes only: no Chrome, no sign-in, no real site.
import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import type { Bodies, DeviceHarness, ServerFrame } from "@ducter/protocol";
import type { Runner } from "@ducter/protocol/src/internal.ts";
import type { CdpConn, CdpEvent } from "../src/browser/cdp.ts";
import type { BrowserHost, RunningBrowser } from "../src/browser/host.ts";
import { createLive } from "../src/browser/live.ts";
import { readSites } from "../src/browser/sites.ts";
import { registerBrowserTools } from "../src/browser/tools.ts";
import { FakeClock } from "../src/clock.ts";
import { createDecisions } from "../src/decisions.ts";
import { createLoadout } from "../src/loadout.ts";
import { openLog } from "../src/log.ts";
import { createMcpHub } from "../src/mcp.ts";
import { createRegistry } from "../src/registry.ts";
import { tempDir } from "./helpers.ts";

let stops: (() => void)[] = [];
afterEach(() => {
  for (const s of stops.reverse()) s();
  stops = [];
});

const h = (harness: string): DeviceHarness => ({ harness, installed: true, loggedIn: true, canBePartner: true });

/** hel (the home, a server) with a task in Ducter's browser there; a MacBook connected, its Web in the person's Chrome. */
function rig(o: { harness?: string; mac?: DeviceHarness[]; bound?: Bodies["task_open"]["bound"] } = {}) {
  const td = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-29T06:00:00Z"));
  const log = openLog({ path: join(td.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const harness = o.harness ?? "codex";
  log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Sign up to the service", project: "", place: { kind: "browser", device: "local", profile: "default" }, harness, brief: "Sign up and make a key.", needs: { browse: true }, ...(o.bound ? { bound: o.bound } : {}) } as never });
  tasks.setState("t1", "working", "hot");
  const decisions = createDecisions({ log, tasks, clock });
  const dv = (id: string, name: string, home: boolean, kind: string, platform: string, web: object, harnesses: DeviceHarness[]) => ({ id, name, kind, home, state: "awake", platform, harnesses, abilities: [{ id: "web", state: "on", ...web }] });
  const frame = { t: "devices", devices: [dv("local", "hel", true, "server", "linux", { where: "ducter" }, [h("codex"), h("pi")]), dv("dev_mac", "MacBook", false, "laptop", "darwin", { where: "chrome", detail: "codex" }, o.mac ?? [h("codex")])], reach: { clients: [] } };
  const moves: unknown[][] = [];
  const runner = { moveTask: async (...a: unknown[]) => (moves.push(a), { ok: true }) } as unknown as Runner;

  // One tab on a fake Chrome: where it is, what was navigated, and its cookies (names only).
  const page = { url: "about:blank", cookies: [] as { domain: string }[] };
  const went: string[] = [];
  const fns = new Set<(e: CdpEvent) => void>();
  let n = 0;
  const cdp: CdpConn = {
    async send(method, params: any = {}) {
      if (method === "Page.navigate") went.push((page.url = params.url));
      if (method === "Target.attachToTarget") return { sessionId: `S${++n}` };
      if (method === "Target.getTargetInfo") return { targetInfo: { url: page.url, title: "" } };
      if (method === "Storage.getCookies") return { cookies: [...page.cookies] };
      if (method === "Page.createIsolatedWorld") return { executionContextId: 1 };
      if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "F", loaderId: "L", url: page.url } } };
      if (method === "Runtime.evaluate") return { result: { value: String(params.expression).includes("location.href") ? page.url : "complete" } };
      return {};
    },
    on: (fn) => (fns.add(fn), () => fns.delete(fn)),
    onClose: () => () => {},
    closed: () => false,
    close() {},
  };
  const b: RunningBrowser = { name: "default", dir: join(td.dir, "p"), cdp, sessions: new Map(), frames: new Map(), gen: 1 };
  const blind = new Set<string>();
  const tab = { taskId: "t1", profile: "default", evidenceDir: "", downloads: "", tabs: ["T-a"], current: "T-a" };
  const host = {
    dataDir: td.dir,
    setLive: (p: string, id?: string) => void (id ? blind.add(p) : blind.delete(p)),
    blind: (p: string) => blind.has(p),
    ensure: async () => b,
    running: () => b,
    task: (id: string) => (id === "t1" ? tab : undefined),
    tab: async () => ({ b, targetId: "T-a", sessionId: "S-host" }),
    events: () => [],
    downloading: () => 0,
    touch() {},
    about: (profile: string) => ({ device: "hel", name: "Chrome for Testing", profile }),
  } as unknown as BrowserHost;
  const loadout = createLoadout({ log, tasks, settings: { get: () => ({ brain: { harness: "codex" } }) } as never, rules: { list: () => [] } as never, devices: () => ({ frame: async () => frame }) as never, sites: (id) => (id === "local" ? readSites(td.dir, "default").map((x) => x.site) : []) });
  const mcp = createMcpHub({ secret: "s" });
  registerBrowserTools({ mcp, host, log, tasks: tasks as never, signInElsewhere: (id, site) => loadout.signInElsewhere(id, site, runner), chromeSites: { has: () => false, add() {} } });
  const told: string[] = [];
  const live = createLive({ host, decisions: decisions as never, tasks: tasks as never, persona: "default", tell: (_id, text) => told.push(text) });
  const sink = { send: (_f: ServerFrame) => {} };
  stops.push(td.cleanup, () => loadout.stop(), () => decisions.stop());
  const cards = () => log.read({ stream: "channel", kinds: ["decision"], limit: 50 }).map((e) => e.body as Bodies["decision"]);
  const ask = async (url: string, step?: string) => {
    const said = String(await mcp.call({ role: "task", taskId: "t1" } as never, "browser_ask_sign_in", { url, why: "to make the key", ...(step ? { step } : {}) }));
    await Bun.sleep(5);
    return said;
  };
  /** The page goes somewhere by itself, as every view of the tab hears it. */
  const goes = (url: string) => {
    page.url = url;
    for (let i = 1; i <= n; i++) for (const f of fns) f({ method: "Page.frameNavigated", sessionId: `S${i}`, params: { frame: { url } } });
  };
  return { goes, td, page, went, told, moves, cards, ask, live, sink, loadout, runner };
}

test("six asks, each with a step, a Mac connected: the first one offers the person's own Chrome there", async () => {
  const r = rig();
  await r.ask("https://service.example/sign-up", "Press the check that you are human");
  expect(r.cards()[0]?.signInWhere).toMatchObject({ site: "service.example", to: "MacBook" });
});

test("the same wall is never put to the person six times: one sign-in card here at most for a site", async () => {
  const r = rig();
  for (const step of ["Press the check", "Press the check again", "Sign in with your account", "Choose your account", "Try the other way in", "Confirm it is you"]) await r.ask("https://service.example/sign-up", step);
  expect(r.cards().filter((c) => c.signIn).length).toBeLessThanOrEqual(1);
});

test("a visit to a page that refused them isn't a sign-in: the site isn't kept as signed in, so the offer stays possible", async () => {
  const r = rig();
  r.page.url = "https://accounts.google.com/signin";
  const id = (await r.live.watch(r.sink, "t1"))!;
  await r.live.turn(r.sink, id, true);
  await Bun.sleep(5);
  // The site leaves cookies, as any page does, and turns the browser away.
  r.page.cookies.push({ domain: ".google.com" });
  r.goes("https://accounts.google.com/v3/signin/rejected");
  await r.live.close(r.sink, id);
  expect(readSites(r.td.dir, "default")).toEqual([]);
  expect(await r.loadout.signInElsewhere("t1", "accounts.google.com", r.runner)).toMatchObject({ to: "MacBook", uses: "chrome" });
});

test("a second ask on the site they were on leaves the page alone, with what they typed", async () => {
  const r = rig();
  r.page.url = "https://service.example/sign-up/details?step=2";
  await r.ask("https://service.example/sign-up", "Finish the form");
  expect(r.went).toEqual([]);
});

test("closing the live view with the card still open is no hand-back: the task isn't woken into their turn", async () => {
  // A Mac home's shape would do as well: the card is up here, the phone's screen goes off mid-way.
  const r = rig({ bound: { not: ["dev_mac"] } as never });
  await r.ask("https://service.example/sign-up", "Finish the form");
  const card = r.cards().find((c) => c.signIn)!;
  expect(card).toBeDefined();
  const id = (await r.live.open(r.sink, card.decisionId))!;
  r.page.url = "https://service.example/sign-up/details";
  await r.live.close(r.sink, id, false);
  expect(r.told).toEqual([]);
});

test("the move goes to an agent that has the person's Chrome there, not one that would open another browser", async () => {
  const r = rig({ harness: "pi", mac: [h("pi"), h("codex")] });
  const there = await r.loadout.signInElsewhere("t1", "service.example", r.runner);
  expect(there && "to" in there ? there.to : there).toBe("MacBook");
  if (there && "move" in there) await there.move();
  expect(r.moves[0]?.[2]).toBe("codex");
});

test("a computer the person ruled out for this work is never offered", async () => {
  const r = rig({ bound: { not: ["dev_mac"] } as never });
  expect(await r.loadout.signInElsewhere("t1", "service.example", r.runner)).toBeUndefined();
});
