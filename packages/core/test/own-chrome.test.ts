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
import { readSites, refusalAt, REFUSED_FOR_MS, rememberSite, siteOf, siteRefused, siteSeen, stateOf } from "../src/browser/sites.ts";
import { QUIET_EXPRESSION } from "../src/browser/reader.ts";
import { registerBrowserTools, whereWords } from "../src/browser/tools.ts";
import { FakeClock } from "../src/clock.ts";
import { createDecisions } from "../src/decisions.ts";
import { createLoadout } from "../src/loadout.ts";
import { openLog } from "../src/log.ts";
import { createMcpHub } from "../src/mcp.ts";
import { createRegistry } from "../src/registry.ts";
import { tempDir } from "./helpers.ts";

const waitFor = async (fn: () => boolean) => {
  for (let i = 0; i < 300 && !fn(); i++) await Bun.sleep(10);
  expect(fn()).toBe(true);
};

let stops: (() => void)[] = [];
afterEach(() => {
  for (const s of stops.reverse()) s();
  stops = [];
});

const h = (harness: string): DeviceHarness => ({ harness, installed: true, loggedIn: true, canBePartner: true });

/** hel (the home, a server) with a task in Ducter's browser there; a MacBook connected, its Web in the person's Chrome. */
function rig(o: { harness?: string; mac?: DeviceHarness[]; macState?: string; macWeb?: object | null; homeMac?: boolean; buy?: boolean; ago?: number; bound?: Bodies["task_open"]["bound"] } = {}) {
  const td = tempDir();
  const clock = new FakeClock(Date.now() - (o.ago ?? 0));
  const dv = (id: string, name: string, home: boolean, kind: string, platform: string, web: object, harnesses: DeviceHarness[]) => ({ id, name, kind, home, state: "awake", platform, harnesses, abilities: [{ id: "web", state: "on", ...web }] });
  const frame = { t: "devices", devices: [dv("local", "hel", true, o.homeMac ? "laptop" : "server", o.homeMac ? "darwin" : "linux", { where: "ducter" }, [h("codex"), h("pi")]), ...(o.macWeb === null ? [] : [{ ...dv("dev_mac", "MacBook", false, "laptop", "darwin", o.macWeb ?? { where: "chrome", detail: "codex" }, o.mac ?? [h("codex")]), state: o.macState ?? "awake" }])], reach: { clients: [] } };
  const moves: unknown[][] = [];
  const how = { move: { ok: true } as { ok: boolean; message?: string }, gone: false, broken: false };
  const runner = { moveTask: async (...a: unknown[]) => (moves.push(a), how.move) } as unknown as Runner;

  // One tab on a fake Chrome: where it is, what was navigated, and its cookies (names only).
  const page = { text: [] as string[], url: "about:blank", cookies: [] as { domain: string }[] };
  const went: string[] = [];
  const fns = new Set<(e: CdpEvent) => void>();
  let n = 0;
  const cdp: CdpConn = {
    async send(method, params: any = {}) {
      if (method === "Page.navigate") went.push((page.url = params.url));
      if (method === "Target.createTarget") return { targetId: "T-new" };
      if (method === "Target.attachToTarget") return { sessionId: `S${++n}` };
      if (method === "Target.getTargetInfo") return { targetInfo: { url: page.url, title: "" } };
      if (method === "Storage.getCookies") return { cookies: [...page.cookies] };
      if (method === "Page.createIsolatedWorld") return { executionContextId: 1 };
      if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "F", loaderId: "L", url: page.url } } };
      if (method === "Runtime.evaluate" && String(params.expression).length > 2000) return { result: { value: { title: "", url: page.url, lines: page.text, count: 0, frames: [], clip: {} } } };
      if (method === "Runtime.evaluate" && params.expression === QUIET_EXPRESSION) return { result: { value: { quiet: 1_000, ready: "complete" } } };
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
    get dataDir() {
      if (how.broken) throw new Error("the disk is full");
      return td.dir;
    },
    setLive: (p: string, id?: string) => void (id ? blind.add(p) : blind.delete(p)),
    blind: (p: string) => blind.has(p),
    ensure: async () => b,
    running: () => b,
    // A restart forgets which tasks were in the browser until each one runs again.
    task: (id: string) => (id === "t1" && !how.gone ? tab : undefined),
    tab: async () => {
      if (how.gone) throw new Error("this task has no browser");
      return { b, targetId: "T-a", sessionId: "S-host" };
    },
    events: () => [],
    downloading: () => 0,
    touch() {},
    about: (profile: string) => ({ device: "hel", name: "Chrome for Testing", profile }),
  } as unknown as BrowserHost;
  const told: string[] = [];
  const always: string[] = [];

  /** Ducter's own side, as a start builds it from the Log. */
  const boot = () => {
    const log = openLog({ path: join(td.dir, "ducter.db"), persona: "default", clock });
    const tasks = createRegistry(log, clock);
    if (!tasks.get("t1")) {
      log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Sign up to the service", project: "", place: { kind: "browser", device: "local", profile: "default" }, harness: o.harness ?? "codex", brief: "Sign up and make a key.", needs: { browse: true, ...(o.buy ? { buy: true } : {}) }, ...(o.bound ? { bound: o.bound } : {}) } as never });
      tasks.setState("t1", "working", "hot");
    }
    const decisions = createDecisions({ log, tasks, clock });
    const loadout = createLoadout({ log, tasks, settings: { get: () => ({ brain: { harness: "codex" } }) } as never, rules: { list: () => [] } as never, devices: () => ({ frame: async () => frame }) as never, sites: (id) => (id === "local" ? readSites(td.dir, "default").filter((x) => stateOf(x) === "seen").map((x) => x.site) : []) });
    const mcp = createMcpHub({ secret: "s" });
    const tools = registerBrowserTools({ mcp, host, log, tasks: tasks as never, signInElsewhere: (id, site, x) => loadout.signInElsewhere(id, site, runner, x), chromeSites: { has: () => false, add: (s) => void always.push(s) }, tell: (_id, text) => told.push(text) });
    const live = createLive({ host, decisions: decisions as never, tasks: tasks as never, persona: "default", tell: (_id, text) => told.push(text), turnedAway: (...a) => tools.turnedAway(...a) });
    return { log, tasks, decisions, loadout, mcp, live, stop: () => (loadout.stop(), decisions.stop(), log.close()) };
  };
  let on = boot();
  stops.push(td.cleanup, () => on.stop());
  /** Ducter starts again: the task that waits is parked, in no browser. */
  const restart = () => {
    on.stop();
    how.gone = true;
    on = boot();
  };
  const sink = { send: (_f: ServerFrame) => {} };
  const cards = () => on.log.read({ stream: "channel", kinds: ["decision"], text: '"t1"', limit: 50 }).map((e) => e.body as Bodies["decision"]);
  const call = (name: string, args: object) => on.mcp.call({ role: "task", taskId: "t1" } as never, name, args).then(String);
  const ask = async (url: string, step?: string, more: object = {}) => {
    const said = await call("browser_ask_sign_in", { url, why: "to make the key", ...(step ? { step } : {}), ...more });
    await Bun.sleep(5);
    return said;
  };
  /** The page goes somewhere by itself, as every view of the tab hears it. */
  const goes = (url: string) => {
    page.url = url;
    for (let i = 1; i <= n; i++) for (const f of fns) f({ method: "Page.frameNavigated", sessionId: `S${i}`, params: { frame: { url } } });
  };
  const result = (args: object) => call("browser_sign_in_result", args);
  /** Answer a card, and let what follows happen: the next card, a move, or what the task is told. */
  const answer = async (c: Bodies["decision"], option: "go" | "hold") => {
    const what = () => cards().length + moves.length + told.length;
    const before = what();
    on.decisions.decide(c.decisionId, option);
    if (!c.signInWhere) return void (await Bun.sleep(5));
    // Asked here, the page is opened first: the next card comes after it settled.
    for (let i = 0; i < 200 && what() === before; i++) await Bun.sleep(20);
    await Bun.sleep(5);
  };
  const open = () => on.tasks.pendingDecisions("t1").length;
  const decide = (id: string, option: "reply", text: string) => on.decisions.decide(id, option, text);
  return { decide, how, always, restart, call, open, result, answer, frame, goes, td, page, went, told, moves, cards, ask, sink, runner, get live() { return on.live; }, get loadout() { return on.loadout; }, get mcp() { return on.mcp; }, get log() { return on.log; } };
}

const SIGN_UP = "https://service.example/sign-up";

test("six asks, each with a step, a Mac connected: the first one offers the person's own Chrome there", async () => {
  const r = rig();
  await r.ask("https://service.example/sign-up", "Press the check that you are human");
  // Its words are Ducter's: shown at once, never held for the partner's retelling (direct).
  expect(r.cards()[0]).toMatchObject({ direct: true, signInWhere: { site: "service.example", to: "MacBook" } });
});

test("the same step coming straight back is never put to them six times here: their own Chrome each second time at most, then it is their choice", async () => {
  const r = rig();
  await r.ask(SIGN_UP, "Press the check");
  await r.answer(r.cards()[0]!, "hold");
  await r.answer(r.cards()[1]!, "go");
  await r.ask(SIGN_UP, "Press the check.");
  const c = r.cards()[2]!;
  expect(c.question).toBe("You just did this step on hel, and service.example asks for it again. Continue on MacBook, in your own Chrome?");
  expect(c.signInWhere).not.toHaveProperty("refused");
});

test("a visit to a page that refused them isn't a sign-in, and an address alone is no refusal: nothing is kept, the offer stays possible", async () => {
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


test("Go moves it to their Chrome; I'll sign in here keeps it here, and the page they left is shown again as they left it", async () => {
  const a = rig();
  await a.ask(SIGN_UP, "Create the account");
  await a.answer(a.cards()[0]!, "go");
  expect(a.always).toEqual(["service.example"]);
  expect(a.moves).toEqual([["t1", { device: "dev_mac", name: "MacBook", homeName: "hel", signIn: { site: "service.example", uses: "chrome", always: true } }, "codex", undefined]]);
  expect(a.went).toEqual([]);

  const b = rig();
  await b.ask(SIGN_UP, "Create the account");
  await b.answer(b.cards()[0]!, "hold");
  expect(b.went).toEqual([SIGN_UP]);
  const [, here] = b.cards();
  expect(here?.signIn).toMatchObject({ site: "service.example" });
  b.page.url = "https://service.example/sign-up/details?step=2"; // they typed, and pressed on
  await b.answer(here!, "go");
  await b.ask(SIGN_UP, "Finish the form");
  expect(b.went).toEqual([SIGN_UP]); // not opened a second time
  expect(b.cards()).toHaveLength(3);
});

test("a card for the site is still open: nothing new is asked", async () => {
  const r = rig();
  await r.ask(SIGN_UP);
  expect(await r.ask(SIGN_UP, "Press the check")).toContain("still has your earlier card");
  expect(r.cards()).toHaveLength(1);
});

test("only_here keeps it here, in the task's words; not once the site turned this browser away", async () => {
  const r = rig();
  const only = { url: SIGN_UP, step: "Enter the code texted to you", only_here: "the code is for this page's form" };
  const call = () => r.mcp.call({ role: "task", taskId: "t1" } as never, "browser_ask_sign_in", only);
  await call();
  expect(r.cards()[0]?.signIn).toMatchObject({ onlyHere: only.only_here });
  await r.answer(r.cards()[0]!, "go");
  siteRefused(r.td.dir, "default", "service.example", "task");
  await call();
  expect(r.cards()[1]?.signInWhere).toMatchObject({ to: "MacBook", refused: true });
});

test("they had their turn and the wall still stands: said once, with their Chrome as the main button, and never a third door", async () => {
  const r = rig();
  await r.ask(SIGN_UP, "Press the check");
  await r.answer(r.cards()[0]!, "hold");
  await r.answer(r.cards()[1]!, "go");
  r.page.text = ["Verify you are human"];
  await r.result({ turned_away: "Verify you are human" });
  await Bun.sleep(5);
  const c = r.cards()[2]!;
  expect(c).toMatchObject({ goLabel: "Move it there", holdLabel: "Try here anyway", signInWhere: { to: "MacBook", refused: true } });
  expect(c.question).toBe("service.example doesn't accept the browser on hel. Continue on MacBook, in your own Chrome?");
  expect(readSites(r.td.dir, "default")[0]?.refused?.by).toBe("task");
  // Their word to try here clears it.
  await r.answer(c, "hold");
  expect(readSites(r.td.dir, "default")).toEqual([]);
});

test("a refusal nobody met isn't recorded: the person hasn't had a turn on that site", async () => {
  const r = rig();
  r.page.url = SIGN_UP;
  await expect(r.result({ turned_away: "no" })).rejects.toThrow(/hasn't had a turn/);
  await expect(r.result({})).rejects.toThrow(/exactly one/);
  expect(readSites(r.td.dir, "default")).toEqual([]);
});

test("a refusal needs their turn: with the card still open, or answered in words, nothing is kept and nothing new is asked", async () => {
  for (const url of ["https://accounts.google.com/v3/signin/rejected", "https://accounts.google.com/signin"]) {
    const r = rig({ macWeb: null });
    await r.ask("https://accounts.google.com/signin");
    r.page.url = url;
    const nothing = async () => {
      await expect(r.result({ turned_away: "This browser may not be secure" })).rejects.toThrow(/hasn't had a turn/);
      expect(readSites(r.td.dir, "default")).toEqual([]);
      expect(r.cards()).toHaveLength(1);
    };
    await nothing();
    r.decide(r.cards()[0]!.decisionId, "reply", "not now");
    await Bun.sleep(5);
    await nothing();
  }
});

test("a refusal belongs to the step they just did: days after one, no address and no wall counts against a site", async () => {
  const r = rig({ ago: 5 * 86_400_000 });
  await r.ask(SIGN_UP, "Enter the code", { only_here: "the code is for this form" });
  await r.answer(r.cards()[0]!, "go");
  for (const url of ["https://accounts.google.com/v3/signin/rejected", SIGN_UP]) {
    r.page.url = url;
    await expect(r.result({ turned_away: "This browser may not be secure" })).rejects.toThrow(/hasn't had a turn/);
  }
  expect(r.cards()).toHaveLength(1);
  expect(readSites(r.td.dir, "default")).toEqual([]);
});

test("their account seen starts over: a refusal this task met before it no longer keeps the site from being asked for here", async () => {
  const r = rig({ macWeb: null });
  await r.ask(SIGN_UP);
  await r.answer(r.cards()[0]!, "go");
  r.page.url = "https://accounts.google.com/v3/signin/rejected";
  await r.result({ turned_away: "This browser may not be secure" });
  expect(r.cards()[1]?.signInWhere).toMatchObject({ via: "Google", way: "alone" });
  await r.answer(r.cards()[1]!, "go");
  r.page.url = "https://service.example/home";
  r.page.text = ["[1] Sign out"];
  await r.result({ account_shown: "Sign out" });
  await r.ask(SIGN_UP, "Enter the code");
  expect(r.cards()[2]?.signIn).toMatchObject({ site: "service.example", step: "Enter the code" });
});

test("Done on the site's own refusal page: the card gives way to where it can go on", async () => {
  const r = rig();
  await r.ask("https://accounts.google.com/signin");
  await r.answer(r.cards()[0]!, "hold");
  const card = r.cards()[1]!;
  const id = (await r.live.open(r.sink, card.decisionId))!;
  await Bun.sleep(5);
  r.goes("https://accounts.google.com/v3/signin/rejected");
  await r.live.close(r.sink, id, true);
  await Bun.sleep(10);
  expect(r.cards()[2]?.signInWhere).toMatchObject({ site: "google.com", to: "MacBook", refused: true });
  expect(r.told).toEqual([]);
});

test("signed in is what a task saw: a Done alone is not known; the words must be on the page", async () => {
  const r = rig();
  rememberSite(r.td.dir, "default", "service.example");
  expect(stateOf(readSites(r.td.dir, "default")[0])).toBe("said");
  r.page.url = "https://service.example/home";
  r.page.text = ["Dashboard", "[1] Sign   out"];
  await expect(r.result({ account_shown: "Welcome back" })).rejects.toThrow(/aren't on the page/);
  expect(await r.result({ account_shown: "sign out" })).toContain("signed in to service.example");
  expect(stateOf(readSites(r.td.dir, "default")[0])).toBe("seen");
});

test("a refusal is forgotten: seen signed in, another browser version or Exit, or 30 days", () => {
  const td = tempDir();
  stops.push(td.cleanup);
  const row = () => readSites(td.dir, "default")[0];
  siteRefused(td.dir, "default", "service.example", "task", "141|a");
  expect(stateOf(row(), "141|a")).toBe("refused");
  expect(stateOf(row(), "142|a")).toBe("unknown");
  expect(stateOf(row(), "141|b")).toBe("unknown");
  expect(stateOf(row(), "141|a", Date.now() + REFUSED_FOR_MS + 1)).toBe("unknown");
  siteSeen(td.dir, "default", "service.example");
  expect(row()?.refused).toBeUndefined();
  expect(stateOf(row(), "141|a")).toBe("seen");
});

test("the refusal is known by its address only", () => {
  expect(refusalAt("https://accounts.google.com/v3/signin/rejected?x=1")).toBe(true);
  expect(refusalAt("https://accounts.google.com/v3/signin/identifier")).toBe(false);
  expect(refusalAt("https://service.example/signin/rejected")).toBe(false);
  expect(refusalAt("not a url")).toBe(false);
});

test("the Mac is asleep: said with what to do; Go before it wakes says so again, Go after it moves", async () => {
  const r = rig({ macState: "asleep" });
  await r.ask(SIGN_UP, "Create the account");
  const c = r.cards()[0]!;
  expect(c.signInWhere).toMatchObject({ to: "MacBook", way: "asleep" });
  expect(c.question).toBe("service.example has a step only you can do: Create the account. MacBook is asleep: open it, then tap “Move it there” to go on in your own Chrome.");
  await r.answer(c, "go");
  expect(r.moves).toEqual([]);
  expect(r.cards()[1]?.signInWhere).toMatchObject({ way: "asleep" });
  (r.frame.devices[1] as { state: string }).state = "awake";
  await r.answer(r.cards()[1]!, "go");
  expect(r.moves).toHaveLength(1);
});

test("the Mac has no agent that can use their Chrome: nothing offered first; after a refusal the card names what is missing there", async () => {
  const r = rig({ macWeb: { state: "unavailable", reason: "cua_missing" } });
  await r.ask(SIGN_UP, "Create the account");
  expect(r.cards()[0]?.signIn).toBeDefined();
  await r.answer(r.cards()[0]!, "go");
  r.page.text = ["Not in this browser"];
  await r.result({ turned_away: "Not in this browser" });
  expect(r.cards()[1]?.signInWhere).toMatchObject({ to: "MacBook", way: "missing", refused: true });
  expect(r.cards()[1]?.question).toContain("Claude in Chrome");
});

test("no Mac at all: one card that says so with a way that works; their word reaches the task, which can't ask the same again at once", async () => {
  const r = rig({ macWeb: null });
  await r.ask(SIGN_UP, "Create the account", { gets: "key" });
  await r.answer(r.cards()[0]!, "go");
  r.page.url = SIGN_UP;
  r.page.text = ["Not in this browser"];
  await r.result({ turned_away: "Not in this browser" });
  const c = r.cards()[1]!;
  expect(c).toMatchObject({ goLabel: "I did it", signInWhere: { way: "alone", to: "", refused: true, step: "Create the account", gets: "key" } });
  expect(c.question).toBe("service.example doesn't accept the browser on hel. Do this step in a browser of your own, then tap “I did it”. Keys go in Settings › Passwords & cards, never in the conversation.");
  await r.answer(c, "go");
  expect(r.told.join()).toContain("in a browser of their own");
  expect(await r.ask(SIGN_UP, "Again")).toContain("aren't asked again now");
  expect(r.cards()).toHaveLength(2);
});

test("a password, a code, a slider, a last check: each a step done, each asked, on a Mac home and a server alike", async () => {
  for (const o of [{ homeMac: true, macWeb: null, buy: true }, { macWeb: null }] as const) {
    const r = rig(o);
    for (const step of [undefined, "Enter the code", "Drag the slider", "Drag the slider", "Confirm it's you"]) {
      await r.ask(SIGN_UP, step);
      await r.answer(r.cards().at(-1)!, "go");
    }
    expect(r.cards().map((c) => !!c.signIn)).toEqual([true, true, true, true, true]);
    expect(readSites(r.td.dir, "default")).toEqual([]);
  }
});

test("a restart at each step: the card still works, and no answer leaves the task waiting on nothing", async () => {
  // Awake then, asleep by the time they tap; then awake again.
  const a = rig();
  await a.ask(SIGN_UP, "Create the account");
  a.restart();
  (a.frame.devices[1] as { state: string }).state = "asleep";
  await a.answer(a.cards()[0]!, "go");
  expect(a.cards()[1]?.signInWhere).toMatchObject({ to: "MacBook", way: "asleep", step: "Create the account" });
  a.restart();
  (a.frame.devices[1] as { state: string }).state = "awake";
  await a.answer(a.cards()[1]!, "go");
  expect(a.moves).toHaveLength(1);

  // The move fails: the step is put to them here.
  const b = rig();
  await b.ask(SIGN_UP, "Create the account");
  b.restart();
  b.how.move = { ok: false, message: "no" };
  await b.answer(b.cards()[0]!, "go");
  await waitFor(() => b.cards().length === 2);
  expect(b.cards()[1]?.signIn).toMatchObject({ site: "service.example", step: "Create the account" });
  expect(b.open()).toBe(1);

  // They'd rather do it here.
  const c = rig();
  await c.ask(SIGN_UP, "Create the account");
  c.restart();
  await c.answer(c.cards()[0]!, "hold");
  expect(c.cards()[1]?.signIn).toMatchObject({ step: "Create the account" });

  // Turned away, the move fails: the way there again, with why.
  const d = rig();
  siteRefused(d.td.dir, "default", "service.example", "task");
  await d.ask(SIGN_UP);
  d.restart();
  d.how.move = { ok: false, message: "no" };
  await d.answer(d.cards()[0]!, "go");
  await waitFor(() => d.cards().length === 2);
  expect(d.cards()[1]?.signInWhere).toMatchObject({ refused: true, to: "MacBook" });
  // Their word to try here clears it, after a restart as before one.
  d.restart();
  await d.answer(d.cards()[1]!, "hold");
  expect(readSites(d.td.dir, "default")).toEqual([]);
  expect(d.cards()[2]?.signIn).toBeDefined();
});

test("Done on the refusal page after a restart: the live view closes, and one card says where to go on", async () => {
  const r = rig({ macWeb: null });
  await r.ask("https://accounts.google.com/signin");
  r.restart();
  const id = (await r.live.open(r.sink, r.cards()[0]!.decisionId))!;
  await Bun.sleep(5);
  r.goes("https://accounts.google.com/v3/signin/rejected");
  await r.live.close(r.sink, id, true);
  await waitFor(() => r.cards().length === 2);
  expect(r.cards()[1]?.signInWhere).toMatchObject({ site: "google.com", way: "alone", refused: true });
  expect(r.open()).toBe(1);
});

test("Google turns them away on the way into another site: that site's card says so, and nothing is kept against either", async () => {
  const r = rig();
  await r.ask(SIGN_UP);
  await r.answer(r.cards()[0]!, "hold");
  const id = (await r.live.open(r.sink, r.cards()[1]!.decisionId))!;
  await Bun.sleep(5);
  r.goes("https://accounts.google.com/v3/signin/rejected");
  await r.live.close(r.sink, id, true);
  await waitFor(() => r.cards().length === 3);
  expect(r.cards()[2]).toMatchObject({ signInWhere: { site: "service.example", refused: true, via: "Google" }, question: "Signing in to service.example through Google was refused: Google doesn't accept the browser on hel. Continue on MacBook, in your own Chrome?" });
  expect(readSites(r.td.dir, "default")).toEqual([]);
  // The task remembers it, over a restart too: this browser isn't put to them for it again.
  r.how.move = { ok: false };
  r.restart();
  await r.answer(r.cards()[2]!, "go");
  await waitFor(() => r.cards().length === 4);
  expect(r.cards()[3]?.signInWhere).toMatchObject({ via: "Google" });
});

test("any page can lead to a refusal's address: with no step asked of them there, nothing is recorded; an account seen stands", async () => {
  const r = rig();
  r.page.url = "https://accounts.google.com/v3/signin/rejected?from=anywhere";
  expect(await r.call("browser_read", {})).toContain("Don't look for another way in");
  await expect(r.result({ turned_away: "This browser may not be secure" })).rejects.toThrow(/hasn't had a turn/);
  expect(readSites(r.td.dir, "default")).toEqual([]);
  siteSeen(r.td.dir, "default", "google.com", new Date(Date.now() - 60_000));
  siteRefused(r.td.dir, "default", "google.com", "address");
  expect(stateOf(readSites(r.td.dir, "default")[0])).toBe("seen");
  // Seen there before, refused now, after their turn: this task still gets its way out.
  await r.ask("https://accounts.google.com/signin");
  await r.answer(r.cards()[0]!, "go");
  await r.result({ turned_away: "This browser may not be secure" });
  expect(r.cards()[1]?.signInWhere).toMatchObject({ to: "MacBook", refused: true });
  expect(stateOf(readSites(r.td.dir, "default")[0])).toBe("seen");
});

test("one page is theirs at a time: an ask at another site closes the older card, whichever kind it was", async () => {
  for (const macWeb of [null, undefined]) {
    const r = rig(macWeb === null ? { macWeb } : {});
    await r.ask(SIGN_UP);
    const [old] = r.cards();
    await r.ask("https://other.example/");
    expect(r.open()).toBe(1);
    expect(r.cards()[1]!.question).toContain("other.example");
    expect(r.log.read({ stream: "channel", kinds: ["decision_resolved"] }).map((e) => e.body)).toMatchObject([{ decisionId: old!.decisionId, by: "ended" }]);
    expect(r.told).toEqual([]);
  }
});

test("whatever goes wrong with an answer, the step is put to them here", async () => {
  for (const option of ["hold", "go"] as const) {
    const r = rig();
    await r.ask(SIGN_UP, "Create the account");
    const c = r.cards()[0]!;
    r.how.broken = true;
    r.how.move = { ok: false, message: "no" };
    await r.answer(c, option);
    await waitFor(() => r.cards().length === 2);
    expect(r.cards()[1]?.signIn).toMatchObject({ step: "Create the account" });
  }
});

test("their no holds: another step, or the same one much later, is asked for here; only what comes straight back is offered once more", async () => {
  const kinds = (r: ReturnType<typeof rig>) => r.cards().map((c) => (c.signIn ? "here" : "where"));
  const a = rig();
  await a.ask(SIGN_UP);
  await a.answer(a.cards()[0]!, "hold");
  await a.answer(a.cards()[1]!, "go");
  await a.ask(SIGN_UP, "Enter the code");
  await a.answer(a.cards()[2]!, "go");
  await a.ask(SIGN_UP, "Enter the code");
  await a.answer(a.cards()[3]!, "hold");
  await a.answer(a.cards()[4]!, "go");
  await a.ask(SIGN_UP, "Enter the code");
  expect(kinds(a)).toEqual(["where", "here", "here", "where", "here", "here"]);

  const b = rig({ ago: 11 * 60_000 });
  await b.ask(SIGN_UP);
  await b.answer(b.cards()[0]!, "hold");
  await b.answer(b.cards()[1]!, "go");
  await b.ask(SIGN_UP);
  expect(kinds(b)).toEqual(["where", "here", "here"]);
});

test("a card is found however many came after it", async () => {
  const r = rig();
  for (let i = 0; i < 1100; i++) r.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: `old${i}`, question: "?", goLabel: "Go", defaultOption: "hold", reversible: true } });
  await r.ask(SIGN_UP);
  for (let i = 0; i < 1100; i++) r.log.append({ stream: "channel", origin: "system", kind: "decision", body: { decisionId: `new${i}`, question: "?", goLabel: "Go", defaultOption: "hold", reversible: true } });
  r.restart();
  expect(await r.ask(SIGN_UP).catch((e: Error) => e.message)).toBeDefined();
  await r.answer(r.cards()[0]!, "go");
  expect(r.moves).toHaveLength(1);
  expect(r.cards()).toHaveLength(1);
});

test("an agent that is only signed out there: the card says to sign it in, not to set up its Chrome tools", async () => {
  const out = { ...h("codex"), loggedIn: false };
  const r = rig({ mac: [out] });
  siteRefused(r.td.dir, "default", "service.example", "task");
  await r.ask(SIGN_UP);
  expect(r.cards()[0]).toMatchObject({ signInWhere: { way: "missing" }, question: "service.example doesn't accept the browser on hel. Codex isn't signed in on MacBook: sign it in on that Mac, then tap “Move it there”." });
  // With no Chrome tools to be seen while it is signed out, the same.
  const s = rig({ mac: [out], macWeb: { state: "unavailable", reason: "cua_missing" } });
  expect(await s.loadout.signInElsewhere("t1", "service.example", s.runner)).toEqual({ missing: "MacBook", signIn: "Codex" });
});

test("an older Ducter on the Mac names one agent: it goes to that one", async () => {
  const r = rig({ mac: [h("codex"), h("claude-code")], macWeb: { where: "chrome", detail: "claude" } });
  const there = await r.loadout.signInElsewhere("t1", "service.example", r.runner);
  if (there && "move" in there) await there.move();
  expect(r.moves[0]?.[2]).toBe("claude-code");
});

test("the card's words: one or two sentences, a check called what it is; where a key goes only when the work is after one", () => {
  const o = { site: "s.example", to: "MacBook", here: "hel" };
  expect(whereWords("en", { ...o, way: "move", why: "needs", step: "Press the check that you are human" })).toEqual({ text: "s.example has a step only you can do: Press the check that you are human. Continue on MacBook, in your own Chrome?", go: "Move it there", hold: "I'll do it here" });
  expect(whereWords("en", { ...o, way: "asleep", why: "refused" }).text).not.toMatch(/key|account/i);
  expect(whereWords("en", { ...o, way: "asleep", why: "refused", gets: "key" }).text).toContain("Settings › Passwords & cards");
  expect(whereWords("zh", { ...o, way: "asleep", why: "needs", gets: "account" }).text).toBe("s.example 这一步要用你的账号。MacBook 现在没醒：把它打开，再点「换过去」，就在你自己的 Chrome 里接着做。只是注册的话，手边哪个浏览器都行。");
});

test("a site under a name many owners share is its own", () => {
  expect(["me.github.io", "www.shop.vercel.app", "a.b.pages.dev", "accounts.google.com", "x.bbc.co.uk", "github.io", "127.0.0.1"].map(siteOf)).toEqual(["me.github.io", "shop.vercel.app", "b.pages.dev", "google.com", "bbc.co.uk", "github.io", "127.0.0.1"]);
});
