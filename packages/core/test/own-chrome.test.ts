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
import { readSites, refusalAt, REFUSED_FOR_MS, rememberSite, siteRefused, siteSeen, stateOf } from "../src/browser/sites.ts";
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
function rig(o: { harness?: string; mac?: DeviceHarness[]; macState?: string; macWeb?: object | null; bound?: Bodies["task_open"]["bound"] } = {}) {
  const td = tempDir();
  const clock = new FakeClock(Date.parse("2026-12-29T06:00:00Z"));
  const log = openLog({ path: join(td.dir, "ducter.db"), persona: "default", clock });
  const tasks = createRegistry(log, clock);
  const harness = o.harness ?? "codex";
  log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Sign up to the service", project: "", place: { kind: "browser", device: "local", profile: "default" }, harness, brief: "Sign up and make a key.", needs: { browse: true }, ...(o.bound ? { bound: o.bound } : {}) } as never });
  tasks.setState("t1", "working", "hot");
  const decisions = createDecisions({ log, tasks, clock });
  const dv = (id: string, name: string, home: boolean, kind: string, platform: string, web: object, harnesses: DeviceHarness[]) => ({ id, name, kind, home, state: "awake", platform, harnesses, abilities: [{ id: "web", state: "on", ...web }] });
  const frame = { t: "devices", devices: [dv("local", "hel", true, "server", "linux", { where: "ducter" }, [h("codex"), h("pi")]), ...(o.macWeb === null ? [] : [{ ...dv("dev_mac", "MacBook", false, "laptop", "darwin", o.macWeb ?? { where: "chrome", detail: "codex" }, o.mac ?? [h("codex")]), state: o.macState ?? "awake" }])], reach: { clients: [] } };
  const moves: unknown[][] = [];
  const runner = { moveTask: async (...a: unknown[]) => (moves.push(a), { ok: true }) } as unknown as Runner;

  // One tab on a fake Chrome: where it is, what was navigated, and its cookies (names only).
  const page = { text: [] as string[], url: "about:blank", cookies: [] as { domain: string }[] };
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
      if (method === "Runtime.evaluate" && String(params.expression).length > 2000) return { result: { value: { title: "", url: page.url, lines: page.text, count: 0, frames: [], clip: {} } } };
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
  const loadout = createLoadout({ log, tasks, settings: { get: () => ({ brain: { harness: "codex" } }) } as never, rules: { list: () => [] } as never, devices: () => ({ frame: async () => frame }) as never, sites: (id) => (id === "local" ? readSites(td.dir, "default").filter((x) => stateOf(x) === "seen").map((x) => x.site) : []) });
  const mcp = createMcpHub({ secret: "s" });
  const told: string[] = [];
  const tools = registerBrowserTools({ mcp, host, log, tasks: tasks as never, signInElsewhere: (id, site) => loadout.signInElsewhere(id, site, runner), chromeSites: { has: () => false, add() {} }, tell: (_id, text) => told.push(text) });
  const live = createLive({ host, decisions: decisions as never, tasks: tasks as never, persona: "default", tell: (_id, text) => told.push(text), turnedAway: (...a) => tools.turnedAway(...a) });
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
  const result = (args: object) => mcp.call({ role: "task", taskId: "t1" } as never, "browser_sign_in_result", args).then(String);
  /** Answer a card, and let what follows happen. */
  const answer = async (c: Bodies["decision"], option: "go" | "hold") => {
    const before = cards().length;
    decisions.decide(c.decisionId, option);
    // Asked here, the page is opened first: the next card comes after it settled.
    for (let i = 0; i < (option === "hold" ? 200 : 1) && cards().length === before; i++) await Bun.sleep(20);
  };
  return { result, answer, frame, mcp, goes, td, page, went, told, moves, cards, ask, live, sink, loadout, runner };
}

test("six asks, each with a step, a Mac connected: the first one offers the person's own Chrome there", async () => {
  const r = rig();
  await r.ask("https://service.example/sign-up", "Press the check that you are human");
  // Its words are Ducter's: shown at once, never held for the partner's retelling (direct).
  expect(r.cards()[0]).toMatchObject({ direct: true, signInWhere: { site: "service.example", to: "MacBook" } });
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
  expect(readSites(r.td.dir, "default")).toMatchObject([{ site: "google.com", refused: { by: "address" } }]);
  expect(readSites(r.td.dir, "default")[0]!.signedInAt).toBeUndefined();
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

const SIGN_UP = "https://service.example/sign-up";

test("Go moves it to their Chrome; I'll sign in here keeps it here, and the page they left is shown again as they left it", async () => {
  const a = rig();
  await a.ask(SIGN_UP, "Create the account");
  await a.answer(a.cards()[0]!, "go");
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
  expect(c.question).toContain("tap Move it there");
  expect(c.question).toContain("never in the conversation");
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

test("no Mac at all: one card that says so with a way that works; their word reaches the task, which isn't asked to try again", async () => {
  const r = rig({ macWeb: null });
  await r.ask(SIGN_UP, "Create the account");
  await r.answer(r.cards()[0]!, "go");
  r.page.text = ["Not in this browser"];
  await r.result({ turned_away: "Not in this browser" });
  const c = r.cards()[1]!;
  expect(c).toMatchObject({ goLabel: "I did it", signInWhere: { way: "alone", to: "", refused: true } });
  expect(c.question).toContain("Add a Mac in Settings");
  await r.answer(c, "go");
  expect(r.told.join()).toContain("in a browser of their own");
  expect(await r.ask(SIGN_UP, "Again")).toContain("aren't asked again");
  expect(r.cards()).toHaveLength(2);
});

test("two turns here with no account seen: the next card doesn't claim the site refused", async () => {
  const r = rig({ macWeb: null });
  for (const step of ["one", "two", "three"]) {
    await r.ask(SIGN_UP, step);
    const c = r.cards().at(-1)!;
    if (c.signIn) await r.answer(c, "go");
  }
  expect(r.cards().map((c) => (c.signIn ? "here" : "where"))).toEqual(["here", "here", "where"]);
  expect(r.cards()[2]!.question).toContain("Two tries on hel haven't got you signed in");
});
