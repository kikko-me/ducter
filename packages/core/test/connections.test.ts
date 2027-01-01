import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { openLog } from "../src/log.ts";
import { appsFromV1, costOf, declaresReadOnly, httpLinker, opFor, usableActions, normalizeUrl, OOMOL_HOSTED_MCP, ooSource, openConnections, parseOoConnectorToml, policyAllows, summarize } from "../src/connections.ts";
import { fakeOpenConnector, fakeOpenConnectorV2, fakeOwnMcp, fakePlainMcp, fakeReadOnlyMcp, type FakeServer } from "./fake-mcp.ts";
import { tempDir } from "./helpers.ts";

const TOKEN = "oct_test_secret_123";
const actions = [
  { id: "github.list_my_prs", operationType: "read" as const, run: () => ({ pulls: [{ n: 2141 }, { n: 2150 }] }) },
  { id: "gmail.search_threads", operationType: "read" as const, run: () => ({ threads: [{ id: "t1" }] }) },
  { id: "gmail.send_email", operationType: "write" as const, run: () => ({ id: "m1" }) },
];
const noOo = ooSource({ env: {}, dir: "/nonexistent-oo", which: () => null });

let t: ReturnType<typeof tempDir>;
let oc: FakeServer;
beforeEach(() => {
  t = tempDir();
  oc = fakeOpenConnector(actions, TOKEN);
});
afterEach(() => {
  oc.stop();
  t.cleanup();
});

const setup = () => {
  const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
  const c = openConnections({ dataDir: t.dir, log, oo: noOo });
  return { log, c };
};
const calls = (log: ReturnType<typeof openLog>, stream = "channel") =>
  log.read({ stream, kinds: ["connection_call"], limit: 100 }).map((e) => e.body as Bodies["connection_call"]);
const P = { role: "partner" } as const;

describe("addresses and policy", () => {
  test("normalizeUrl adds /mcp, keeps https, refuses http off the local network and embedded secrets", () => {
    // OOMOL Hosted serves MCP at /v1/mcp only (research/44); /mcp there is its gateway's 401 for every path.
    for (const u of ["https://connector.oomol.com", "https://connector.oomol.com/", "https://connector.oomol.com/mcp", "https://connector.oomol.com/v1", " https://connector.oomol.com/v1/mcp "])
      expect(normalizeUrl(u)).toBe("https://connector.oomol.com/v1/mcp");
    expect(normalizeUrl("https://x.example/oc/")).toBe("https://x.example/oc/mcp");
    expect(normalizeUrl("http://127.0.0.1:3000/mcp")).toBe("http://127.0.0.1:3000/mcp");
    expect(normalizeUrl("http://192.168.1.4:3000")).toBe("http://192.168.1.4:3000/mcp");
    expect(normalizeUrl("http://connector.example.com")).toBeUndefined();
    expect(normalizeUrl("https://u:p@x.example")).toBeUndefined();
    expect(normalizeUrl("https://x.example?token=1")).toBeUndefined();
    expect(normalizeUrl("ftp://x.example")).toBeUndefined();
    expect(normalizeUrl("not a url")).toBeUndefined();
  });
  test("policy: deny wins, allow narrows", () => {
    expect(policyAllows(undefined, "gmail.send_email")).toBe(true);
    expect(policyAllows({ deny: ["gmail.send_*"] }, "gmail.send_email")).toBe(false);
    expect(policyAllows({ allow: ["github.*"] }, "gmail.search_threads")).toBe(false);
    expect(policyAllows({ allow: ["github.*"], deny: ["github.delete_*"] }, "github.delete_repo")).toBe(false);
  });
  test("summarize never carries the content", () => {
    expect(summarize({ ok: true, data: { threads: [1, 2, 3] } })).toBe("3 threads");
    expect(summarize({ ok: false, error: { code: "denied" } })).toBe("error denied");
  });
});

describe("adding a connection", () => {
  test("wrong token is unauthorized; the right one saves, 0600, and the token is in neither the list nor any frame", async () => {
    const { c } = setup();
    expect(await c.add({ url: oc.url, token: "wrong" })).toEqual({ ok: false, reason: "unauthorized" });
    const r = await c.add({ url: oc.url, token: TOKEN });
    expect(r.ok).toBe(true);
    const view = c.view();
    expect(view).toHaveLength(1);
    expect(view[0]).toMatchObject({ name: "OpenConnector", source: "self", url: `${oc.url}/mcp`, state: "ok", via: "manual" });
    expect(JSON.stringify(view)).not.toContain(TOKEN);
    expect(readFileSync(join(t.dir, "connections.json"), "utf8")).not.toContain(TOKEN);
    expect(readFileSync(join(t.dir, "connection-tokens.json"), "utf8")).toContain(TOKEN);
    expect(statSync(join(t.dir, "connection-tokens.json")).mode & 0o777).toBe(0o600);
    expect(statSync(join(t.dir, "connections.json")).mode & 0o777).toBe(0o600);
    expect(await c.add({ url: oc.url, token: TOKEN })).toEqual({ ok: false, reason: "duplicate" });
  });
  test("unreachable, bad address, and a server that isn't MCP", async () => {
    const { c } = setup();
    expect(await c.add({ url: "http://127.0.0.1:1" })).toEqual({ ok: false, reason: "unreachable" });
    expect(await c.add({ url: "http://example.com" })).toEqual({ ok: false, reason: "bad_url" });
    const notMcp = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("<html>hi</html>", { headers: { "content-type": "text/html" } }) });
    try {
      const r = await c.add({ url: `http://127.0.0.1:${notMcp.port}` });
      expect(r.ok).toBe(false);
    } finally {
      notMcp.stop(true);
    }
  });
  test("survives a restart, and removing forgets the token", async () => {
    const { c, log } = setup();
    const r = await c.add({ url: oc.url, token: TOKEN });
    log.close();
    const again = setup();
    expect(again.c.view()).toHaveLength(1);
    const res = await again.c.read(P, "OpenConnector", "github.list_my_prs", {});
    expect(res.ok).toBe(true);
    expect(again.c.remove((r as { id: string }).id)).toBe(true);
    expect(readFileSync(join(t.dir, "connection-tokens.json"), "utf8")).not.toContain(TOKEN);
    expect(again.c.list(P)).toEqual([]);
  });
});

describe("OOMOL Hosted (D158)", () => {
  const KEY = "api_hosted_key_456";
  const gmail = { id: "a1", service: "gmail", displayName: "Gmail", accountLabel: "wei@work.example", alias: "work", authType: "oauth2", status: "active" };
  const discord = { id: "a2", service: "discord", displayName: "Discord", accountLabel: "wey", alias: null, authType: "oauth2", status: "active" };
  const virtual = [
    { id: "no_auth:hackernews", service: "hackernews", displayName: "Hacker News", accountLabel: "", authType: "no_auth", status: "active" },
    { id: "marketplace:m:x", service: "x", displayName: "X", accountLabel: "", authType: null, status: "active" },
  ];
  // A look-alike of connector.oomol.com: MCP at /v1/mcp, a plain-text 401 gateway, GET /v1/apps.
  const hosted = (apps: unknown[]) => fakeOpenConnector(actions, KEY, { path: "/v1/mcp", plain401: true, apps });
  // The real HTTP linker and fetcher, with OOMOL's origin pointed at the fake: no network in tests.
  const open = (fake: FakeServer) => {
    const to = (u: string) => u.replace("https://connector.oomol.com", fake.url);
    const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
    return openConnections({ dataDir: t.dir, log, oo: noOo, linker: (u, k) => httpLinker(to(u), k), fetcher: (u, i) => fetch(to(u), i) });
  };

  test("no key: nothing is sent, and it says a key is needed", async () => {
    const fake = hosted([gmail]);
    try {
      const c = open(fake);
      expect(await c.add({ url: "https://connector.oomol.com", token: "  " })).toEqual({ ok: false, reason: "no_key" });
      expect(fake.authSeen).toEqual([]);
    } finally {
      fake.stop();
    }
  });
  test("a wrong key is unauthorized, though the gateway's 401 says only 'invalid token'", async () => {
    const fake = hosted([gmail]);
    try {
      expect(await open(fake).add({ url: "https://connector.oomol.com", token: "api_wrong" })).toEqual({ ok: false, reason: "unauthorized" });
    } finally {
      fake.stop();
    }
  });
  test("the right key, pasted with spaces and a line break: added, sent as Bearer, and it lists what it can read", async () => {
    const fake = hosted([gmail, discord, ...virtual]);
    try {
      const c = open(fake);
      const r = await c.add({ url: "https://connector.oomol.com", token: `  ${KEY}\n` });
      expect(r).toMatchObject({ ok: true, apps: [{ service: "gmail", title: "Gmail", accounts: ["wei@work.example"] }, { service: "discord", title: "Discord", accounts: ["wey"] }] });
      expect(fake.authSeen.every((a) => a === `Bearer ${KEY}`)).toBe(true);
      const v = c.view()[0];
      expect(v).toMatchObject({ name: "OOMOL", source: "oomol", url: OOMOL_HOSTED_MCP, state: "ok" });
      expect(v.apps?.map((a) => a.title)).toEqual(["Gmail", "Discord"]);
      expect(JSON.stringify(c.view())).not.toContain(KEY);
    } finally {
      fake.stop();
    }
  });
  test("connected, but no account there yet: added, with an empty list", async () => {
    const fake = hosted(virtual);
    try {
      const r = await open(fake).add({ url: "https://connector.oomol.com", token: KEY });
      expect(r).toMatchObject({ ok: true, apps: [] });
    } finally {
      fake.stop();
    }
  });
  test("an MCP path that isn't there is not_mcp, not a refused key", async () => {
    const fake = fakeOpenConnector(actions, undefined, { path: "/v1/mcp" });
    try {
      const { c } = setup();
      expect(await c.add({ url: `${fake.url}/mcp` })).toEqual({ ok: false, reason: "not_mcp" });
    } finally {
      fake.stop();
    }
  });
  test("a hosted connection saved at the old /mcp address is moved to /v1/mcp", () => {
    writeFileSync(join(t.dir, "connections.json"), JSON.stringify({ connections: [{ id: "conn_old", name: "OOMOL", url: "https://connector.oomol.com/mcp", source: "oomol", addedAt: "2026-11-09T00:00:00Z", via: "manual" }] }));
    const { c } = setup();
    expect(c.view()[0].url).toBe(OOMOL_HOSTED_MCP);
  });
  test("appsFromV1 groups accounts by service and leaves out what isn't an account", () => {
    expect(appsFromV1({ data: [gmail, { ...gmail, id: "a3", accountLabel: "wei@home.example" }, { ...discord, status: "reauth_required" }, ...virtual] })).toEqual([
      { service: "gmail", title: "Gmail", accounts: ["wei@work.example", "wei@home.example"] },
    ]);
    expect(appsFromV1({ nope: 1 })).toBeUndefined();
  });
  test("an account's own display name never titles its app (D192)", () => {
    const slack = (id: string, displayName: string, accountLabel: string) => ({ id, service: "slack", displayName, accountLabel, authType: "oauth2", status: "active" });
    expect(
      appsFromV1({
        data: [
          { ...gmail, displayName: "w-nowledge-mail", accountLabel: "a@our-labs.example" },
          slack("s1", "nowledge-labs-inc", "Nowledge Labs, Inc"),
          slack("s2", "nowledge-community", ""),
          { id: "z1", service: "zulip_chat", displayName: "Zulip", accountLabel: "wey", authType: "api_key", status: "active" },
        ],
      }),
    ).toEqual([
      { service: "gmail", title: "Gmail", accounts: ["a@our-labs.example"] },
      { service: "slack", title: "Slack", accounts: ["Nowledge Labs, Inc", "nowledge-community"] },
      { service: "zulip_chat", title: "Zulip", accounts: ["wey"] },
    ]);
  });
});

describe("reads and writes", () => {
  test("a read runs, is logged without the token or the content, and returns the data", async () => {
    const { c, log } = setup();
    await c.add({ url: oc.url, token: TOKEN });
    const res = await c.read(P, "OpenConnector", "github.list_my_prs", {});
    expect(res).toEqual({ ok: true, op: "read", result: { pulls: [{ n: 2141 }, { n: 2150 }] } });
    const logged = calls(log).find((x) => x.action === "github.list_my_prs")!;
    expect(logged).toMatchObject({ op: "read", state: "done", summary: "2 pulls" });
    const all = JSON.stringify(log.read({ limit: 1000 }));
    expect(all).not.toContain(TOKEN);
    // The number itself, not a random id that happens to hold it (conn_12141b00, 2026-12-27).
    expect(all).not.toMatch(/(?<![0-9a-z])2141(?![0-9a-z])/);
    expect(oc.authSeen.every((a) => a === `Bearer ${TOKEN}` || a === "Bearer wrong")).toBe(true);
  });
  test("OOMOL's renamed catalog (connector_*, q, appId, output): found from the tool list, not by name (D180)", async () => {
    const apps = [{ id: "app_work", service: "gmail", accountLabel: "wei@work.example", alias: "work", authType: "oauth2", status: "active" }];
    for (const prefix of ["connector_", "cx_"]) {
      let onExit = () => {};
      const v2 = fakeOpenConnectorV2(actions, TOKEN, { prefix, apps });
      try {
        const { c } = setup();
        const added = await c.add({ url: v2.url, token: TOKEN });
        expect(added).toMatchObject({ ok: true });
        onExit = () => added.ok && c.remove(added.id);
        const s = await c.search(P, "email", { service: "gmail" });
        expect(JSON.stringify(s)).toContain("gmail.send_email");
        expect(v2.executed.find((e) => e.name === `${prefix}search_actions`)!.args).toMatchObject({ q: "email", service: "gmail" });
        expect(await c.classify("OpenConnector", "gmail.search_threads")).toBe("read");
        expect(await c.classify("OpenConnector", "gmail.send_email")).toBe("write");
        const r = await c.read(P, "OpenConnector", "gmail.search_threads", { query: "x" }, "wei@work.example");
        expect(r).toEqual({ ok: true, op: "read", result: { threads: [{ id: "t1" }] } });
        expect(v2.executed.find((e) => e.name === `${prefix}execute_action`)!.args).toEqual({ actionId: "gmail.search_threads", input: { query: "x" }, appId: "app_work" });
        // A label it doesn't know rides as the alias, for the server to judge.
        await c.read(P, "OpenConnector", "gmail.search_threads", { query: "y" }, "home");
        expect(v2.executed.filter((e) => e.name === `${prefix}execute_action`).at(-1)!.args).toMatchObject({ alias: "home" });
      } finally {
        onExit();
        v2.stop();
      }
    }
  });
  test("search keeps only actions that can run: never a service with no account here (hel, 2026-11-11)", async () => {
    // OOMOL's catalog answered "recent emails" with eight unconnected services first; the partner
    // picked one (porteden) and got app_not_found, though Gmail was connected.
    const apps = [{ id: "app_work", service: "gmail", accountLabel: "wei@work.example", alias: "work", authType: "oauth2", status: "active" }];
    const noise = ["porteden.search_emails", "netease_mail.search_emails", "generic_imap.search_emails"].map((id) => ({ id, operationType: "read" as const, authenticated: false, run: () => ({}) }));
    const v2 = fakeOpenConnectorV2([...noise, ...actions], TOKEN, { apps });
    try {
      const { c } = setup();
      await c.add({ url: v2.url, token: TOKEN });
      const s = JSON.stringify(await c.search(P, "search recent emails"));
      expect(s).toContain("gmail.search_threads");
      expect(s).not.toContain("porteden");
      expect(s).not.toContain("netease_mail");
    } finally {
      v2.stop();
    }
  });
  test("usableActions drops unauthenticated and unconnected services, keeps no-auth ones", () => {
    const xs = [
      { actionId: "gmail.search_threads", service: "gmail", authenticated: true },
      { actionId: "porteden.search_emails", service: "porteden", authenticated: false },
      { actionId: "slack.search", service: "slack" },
      { actionId: "hackernews.top", service: "hackernews", authenticated: true },
    ];
    expect(usableActions(xs, ["gmail"]).map((x) => x.actionId)).toEqual(["gmail.search_threads", "hackernews.top"]);
    expect(usableActions(xs, []).map((x) => x.actionId)).toEqual(["gmail.search_threads", "slack.search", "hackernews.top"]);
  });
  test("a catalog it can't read any more is used as a plain MCP server: its own tools, writes unless marked read-only", async () => {
    const { c } = setup();
    await c.add({ url: oc.url, token: TOKEN });
    const plain = fakePlainMcp(TOKEN);
    try {
      // The same connection, now answering with tools that aren't a catalog.
      const rec = JSON.parse(readFileSync(join(t.dir, "connections.json"), "utf8"));
      rec.connections[0].url = plain.url + "/mcp";
      writeFileSync(join(t.dir, "connections.json"), JSON.stringify(rec));
      const { c: again } = setup();
      const s = await again.search(P, "notes");
      expect(JSON.stringify(s)).toContain("read_notes");
      expect(await again.classify("OpenConnector", "read_notes")).toBe("read");
      expect(await again.classify("OpenConnector", "post_note")).toBe("write");
      expect(await again.read(P, "OpenConnector", "read_notes", {})).toMatchObject({ ok: true, op: "read" });
    } finally {
      plain.stop();
    }
    void c;
  });
  test("D843: a plain MCP search in the person's language never hides an action: matches first, the rest after, with a note", async () => {
    const own = fakeOwnMcp();
    try {
      const { c } = setup();
      await c.add({ url: `${own.url}/mcp`, name: "Tasks" });
      // A Chinese query matches no word of the English tool list: it used to come back as
      // tools: [] and read like "no actions here" (the to-do ask refused with 没有能写待办的工具).
      const none = JSON.stringify(await c.search(P, "待办"));
      for (const id of ["add_task", "list_tasks", "share_task"]) expect(none).toContain(id);
      expect(none).toContain("No action's name or description matches those words; all 11");
      // A half-fit ("tasks" matches two names) still shows the rest, with add_task present.
      const half = JSON.stringify(await c.search(P, "Tasks 清单 加 待办"));
      expect(half).toContain('"id":"list_tasks"');
      expect(half).toContain('"id":"add_task"');
      expect(half).toContain("2 of 11 actions matched those words; the rest of the connection's actions follow.");
      // D844: a tool whose own schema declares no fields says `input: "none"` (a fact from the
      // server's words), so the partner never invents an input for share_task (a recipient) or
      // asks for one after the guide.
      const share = await c.search(P, "share");
      expect(JSON.stringify(share)).toContain('"id":"share_task"');
      expect(JSON.stringify(share)).toContain('"input":"none"');
      const g = await c.guide(P, "Tasks", "share_task");
      expect(g).toMatchObject({ ok: true, op: "write" });
      expect(JSON.stringify(g)).toContain("none: the schema declares no fields; nothing else is needed");
    } finally {
      own.stop();
    }
  });
  test("search lists actions; guide says read or write", async () => {
    const { c } = setup();
    await c.add({ url: oc.url, token: TOKEN });
    const s = await c.search(P, "email", { service: "gmail" });
    expect(s.ok).toBe(true);
    expect(JSON.stringify(s)).toContain("gmail.send_email");
    const g = await c.guide(P, "OpenConnector", "gmail.send_email");
    expect(g).toMatchObject({ ok: true, op: "write" });
    expect(await c.classify("OpenConnector", "gmail.search_threads")).toBe("read");
    expect(await c.classify("OpenConnector", "gmail.nope")).toBe("write");
  });
  test("a write never runs through read(); staged, it waits for Go, runs once, and Hold never runs it", async () => {
    const { c, log } = setup();
    await c.add({ url: oc.url, token: TOKEN });
    const direct = await c.read(P, "OpenConnector", "gmail.send_email", { to: "lina@example.com" });
    expect(direct).toMatchObject({ ok: false, op: "write" });
    expect(oc.executed.some((e) => e.name === "execute_action")).toBe(false);

    // The partner made the card (decision) and staged the write on it.
    const st = c.stage("OpenConnector", "gmail.send_email", { to: "lina@example.com", body: "Hi" }, "d_1");
    expect(st.ok).toBe(true);
    expect(await c.runApproved("d_1")).toMatchObject({ ok: false, error: expect.stringContaining("hasn't answered") });
    log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_1", option: "go", by: "user" } });
    const ran = await c.runApproved("d_1");
    expect(ran).toEqual({ ok: true, op: "write", result: { id: "m1" } });
    expect(oc.executed.filter((e) => e.name === "execute_action")).toHaveLength(1);
    expect(oc.executed.find((e) => e.name === "execute_action")!.args).toEqual({ actionId: "gmail.send_email", input: { to: "lina@example.com", body: "Hi" } });
    expect(await c.runApproved("d_1")).toMatchObject({ ok: true, result: { recorded: true } });
    expect(oc.executed.filter((e) => e.name === "execute_action")).toHaveLength(1);

    c.stage("OpenConnector", "gmail.send_email", { to: "x@example.com" }, "d_2");
    log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_2", option: "hold", by: "user" } });
    expect(await c.runApproved("d_2")).toMatchObject({ ok: false, error: expect.stringContaining("Hold") });
    expect(oc.executed.filter((e) => e.name === "execute_action")).toHaveLength(1);
    const states = calls(log).filter((x) => x.action === "gmail.send_email").map((x) => x.state);
    expect(states).toEqual(["denied", "needs_go", "done", "needs_go", "held"]);
  });
  test("D701 (#292): a run's result waits in memory for the staging partner's waking turn, once; the Log keeps only the summary", async () => {
    const clock = { at: Date.now() };
    const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
    const c = openConnections({ dataDir: t.dir, log, oo: noOo, now: () => clock.at });
    expect((await c.add({ url: oc.url, token: TOKEN })).ok).toBe(true);
    const staged = c.stage("OpenConnector", "gmail.send_email", { to: "lina@example.com", body: "Hi" }, "d_292");
    expect(staged.ok).toBe(true);
    log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_292", option: "go", by: "user" } });
    const ran = await c.runApproved("d_292");
    // The run itself still answers its direct caller as before.
    expect(ran).toEqual({ ok: true, op: "write", result: { id: "m1" } });
    // D682's boundary: another partner is never handed it.
    expect(c.stagedResult("d_292", { persona: "p2" })).toBeUndefined();
    // Delivered once to the partner that staged it, then gone.
    expect(c.stagedResult("d_292", { persona: "default" })).toBe(JSON.stringify({ id: "m1" }));
    expect(c.stagedResult("d_292", { persona: "default" })).toBeUndefined();
    // The Log's record carries the summary only, never the provider's output.
    const done = calls(log).find((x) => x.decisionId === "d_292" && x.state === "done")!;
    expect(done.summary).toBe("fields: id");
    expect(done).not.toHaveProperty("result");
    // A restart (a fresh store over the same Log) has nothing; its read-back says the summary only.
    const restarted = openConnections({ dataDir: t.dir, log, oo: noOo });
    expect(restarted.stagedResult("d_292", { persona: "default" })).toBeUndefined();
    expect(await restarted.runApproved("d_292")).toMatchObject({ ok: true, result: { recorded: true, summary: "fields: id" } });
    // A short TTL: an undelivered result is gone after it, and the wake would have the summary only.
    const again = c.stage("OpenConnector", "gmail.send_email", { to: "b@example.com", body: "Hi" }, "d_ttl");
    expect(again.ok).toBe(true);
    log.append({ stream: "channel", origin: "user", kind: "decision_resolved", body: { decisionId: "d_ttl", option: "go", by: "user" } });
    await c.runApproved("d_ttl");
    clock.at += 16 * 60_000;
    expect(c.stagedResult("d_ttl", { persona: "default" })).toBeUndefined();
  });
  test("tasks see nothing until granted, then read only", async () => {
    const { c, log } = setup();
    await c.add({ url: oc.url, token: TOKEN });
    const T = { role: "task", taskId: "t_1" } as const;
    expect(c.list(T)).toEqual([]);
    expect((await c.read(T, "OpenConnector", "github.list_my_prs", {})).ok).toBe(false);
    expect(c.grant("t_1", "OpenConnector").ok).toBe(true);
    expect(c.list(T)).toHaveLength(1);
    expect((await c.read(T, "OpenConnector", "github.list_my_prs", {})).ok).toBe(true);
    const w = await c.read(T, "OpenConnector", "gmail.send_email", {});
    expect(w).toMatchObject({ ok: false, op: "write" });
    expect(calls(log, "task:t_1").map((x) => x.state)).toEqual(["done", "done", "denied"]);
  });
  test("the user's hand-written rules deny an action", async () => {
    const { c, log } = setup();
    await c.add({ url: oc.url, token: TOKEN });
    const path = join(t.dir, "connections.json");
    const f = JSON.parse(readFileSync(path, "utf8"));
    f.connections[0].policy = { deny: ["github.*"] };
    writeFileSync(path, JSON.stringify(f));
    log.close();
    const again = setup();
    expect(await again.c.read(P, "OpenConnector", "github.list_my_prs", {})).toMatchObject({ ok: false });
    expect(again.c.stage("OpenConnector", "github.list_my_prs", {}, "d_9").ok).toBe(false);
  });
});

describe("other MCP servers", () => {
  test("readOnlyHint marks a read; no annotation counts as a write", async () => {
    const plain = fakePlainMcp();
    try {
      const { c } = setup();
      const r = await c.add({ url: `${plain.url}/mcp`, name: "Notes" });
      expect(r.ok).toBe(true);
      expect(c.view()[0].source).toBe("mcp");
      expect(await c.classify("Notes", "read_notes")).toBe("read");
      expect(await c.classify("Notes", "post_note")).toBe("write");
      expect(await c.read(P, "Notes", "read_notes", {})).toEqual({ ok: true, op: "read", result: { notes: ["a", "b"] } });
      expect((await c.read(P, "Notes", "post_note", {})).ok).toBe(false);
      expect(plain.executed.map((e) => e.name)).toEqual(["read_notes"]);
    } finally {
      plain.stop();
    }
  });
});

// D828 (#422): a connection whose server says at initialize that it only reads (X's hosted
// MCP with ?read_only=true): its tools without a write hint are reads, so a daily look needs no Go.
describe("a server that declares itself read-only", () => {
  test("its sentence about itself, narrowly: said of the connection, never negated or conditional", () => {
    expect(declaresReadOnly("X API MCP server. This connection is read-only: only read tools are offered, and write tools are refused by the server.")).toBe(true);
    expect(declaresReadOnly("Read-only mode is on.")).toBe(true);
    expect(declaresReadOnly("The server runs in read only mode")).toBe(true);
    expect(declaresReadOnly("This connection is not read-only.")).toBe(false);
    expect(declaresReadOnly("Write tools are available unless read-only mode is set.")).toBe(false);
    expect(declaresReadOnly("This server offers read-only tools and tools that post.")).toBe(false);
    expect(declaresReadOnly("Search and post on X.")).toBe(false);
    expect(declaresReadOnly(undefined)).toBe(false);
  });
  test("opFor: a write hint stays a write whatever the server says of itself", () => {
    expect(opFor({ name: "a" }, true)).toBe("read");
    expect(opFor({ name: "a" }, false)).toBe("write");
    expect(opFor({ name: "a", annotations: { readOnlyHint: false } }, true)).toBe("write");
    expect(opFor({ name: "a", annotations: { destructiveHint: true } }, true)).toBe("write");
    expect(opFor(undefined, true)).toBe("write");
  });
  test("its tools are reads with no card; a tool that says it writes still goes through Go", async () => {
    const x = fakeReadOnlyMcp({ token: TOKEN });
    try {
      const { c } = setup();
      const r = await c.add({ url: `${x.url}/mcp?read_only=true`, token: TOKEN, name: "X" });
      expect(r.ok).toBe(true);
      expect(c.view()[0]).toMatchObject({ source: "mcp", url: `${x.url}/mcp?read_only=true`, readOnly: true });
      expect(await c.classify("X", "search_posts")).toBe("read");
      expect(await c.read(P, "X", "search_posts", { query: "agent memory" })).toEqual({ ok: true, op: "read", result: { posts: [{ id: "p1", likes: 12 }] } });
      expect(await c.classify("X", "create_post")).toBe("write");
      expect(await c.classify("X", "delete_post")).toBe("write");
      expect((await c.read(P, "X", "create_post", {})).ok).toBe(false);
      expect((await c.read(P, "X", "delete_post", {})).ok).toBe(false);
      expect(x.executed.map((e) => e.name)).toEqual(["search_posts"]);
      // A restart asks the server again: what it says now decides, nothing stored decides for it.
      const again = setup();
      expect(await again.c.classify("X", "get_post")).toBe("read");
      expect(again.c.view()[0].readOnly).toBe(true);
    } finally {
      x.stop();
    }
  });
  test("the same tools on a server that says nothing are writes", async () => {
    const x = fakeReadOnlyMcp({ instructions: "X API MCP server." });
    try {
      const { c } = setup();
      expect((await c.add({ url: `${x.url}/mcp`, name: "X" })).ok).toBe(true);
      expect(c.view()[0].readOnly).toBeUndefined();
      expect(await c.classify("X", "search_posts")).toBe("write");
      expect((await c.read(P, "X", "search_posts", {})).ok).toBe(false);
      expect(x.executed).toEqual([]);
    } finally {
      x.stop();
    }
  });
  test("an address keeps read_only, refuses any other query, and X's says what it costs", () => {
    expect(normalizeUrl("https://api.x.com/mcp?read_only=true")).toBe("https://api.x.com/mcp?read_only=true");
    expect(normalizeUrl("https://api.x.com/mcp?read_only")).toBe("https://api.x.com/mcp?read_only");
    expect(normalizeUrl("https://api.x.com/mcp?read_only=true&token=abc")).toBeUndefined();
    expect(normalizeUrl("https://api.x.com/mcp?")).toBe("https://api.x.com/mcp");
    expect(costOf("https://api.x.com/mcp?read_only=true")).toBe("x");
    expect(costOf("https://connector.oomol.com/v1/mcp")).toBeUndefined();
  });
});

// D828 (#422): OpenConnector's twitter provider marks hide_replies (PUT) and pin_list (POST)
// as reads (research/265). Ducter believes a catalog's read except when its name starts with a
// changing verb: those two cost a Go card; the real reads still run without one.
describe("a catalog's mislabelled read", () => {
  test("twitter.hide_replies and pin_list are writes; recent_search and post_lookup stay reads", async () => {
    const x = fakeOpenConnector(
      [
        { id: "twitter.recent_search", operationType: "read", run: () => ({ data: [{ id: "1", public_metrics: { like_count: 3, reply_count: 1 } }] }) },
        { id: "twitter.post_lookup_by_post_id", operationType: "read", run: () => ({ data: { id: "1" } }) },
        { id: "twitter.hide_replies", operationType: "read", run: () => ({ hidden: true }) },
        { id: "twitter.pin_list", operationType: "read", run: () => ({ pinned: true }) },
      ],
      TOKEN,
    );
    try {
      const { c } = setup();
      expect((await c.add({ url: x.url, token: TOKEN })).ok).toBe(true);
      expect(await c.classify("OpenConnector", "twitter.recent_search")).toBe("read");
      expect(await c.classify("OpenConnector", "twitter.post_lookup_by_post_id")).toBe("read");
      expect(await c.classify("OpenConnector", "twitter.hide_replies")).toBe("write");
      expect(await c.classify("OpenConnector", "twitter.pin_list")).toBe("write");
      expect((await c.read(P, "OpenConnector", "twitter.recent_search", { query: "agent memory" })).ok).toBe(true);
      expect((await c.read(P, "OpenConnector", "twitter.hide_replies", { id: "1", hidden: true })).ok).toBe(false);
      expect((await c.read(P, "OpenConnector", "twitter.pin_list", { userId: "u", listId: "l" })).ok).toBe(false);
      expect(x.executed.filter((e) => e.name === "execute_action").map((e) => e.args.actionId)).toEqual(["twitter.recent_search"]);
    } finally {
      x.stop();
    }
  });
});

describe("the oo CLI", () => {
  test("parses connector.toml's [self_hosted]", () => {
    expect(parseOoConnectorToml(`[self_hosted]\nurl = "http://localhost:3000"\ntoken = "oct_x"\n`)).toEqual({ url: "http://localhost:3000", token: "oct_x" });
    expect(parseOoConnectorToml(`[other]\nurl = "a"\n`)).toEqual({});
  });
  test("detect reads no secret; the tap uses the self-hosted connector, env first", async () => {
    const dir = join(t.dir, "oo");
    mkdirSync(dir);
    writeFileSync(join(dir, "connector.toml"), `[self_hosted]\nurl = "${oc.url}"\ntoken = "${TOKEN}"\n`);
    writeFileSync(join(dir, "auth.toml"), `id = "acct_placeholder"\n[accounts.acct_placeholder]\nendpoint = "oomol.com"\n`);
    const src = ooSource({ env: {}, dir, which: () => "/usr/local/bin/oo" });
    const d = src.detect();
    expect(d).toEqual({ installed: true, selfHosted: { url: oc.url, hasToken: true }, account: true });
    expect(JSON.stringify(d)).not.toContain(TOKEN);
    const log = openLog({ path: join(t.dir, "ducter.db"), persona: "default" });
    const c = openConnections({ dataDir: t.dir, log, oo: src });
    const r = await c.addFromOo();
    expect(r.ok).toBe(true);
    expect(c.view()[0]).toMatchObject({ via: "oo", source: "self" });
    const envFirst = ooSource({ env: { OO_CONNECTOR_URL: "http://127.0.0.1:9" }, dir, which: () => null });
    expect(envFirst.detect().selfHosted).toEqual({ url: "http://127.0.0.1:9", hasToken: false });
    const none = openConnections({ dataDir: join(t.dir, "x"), log, oo: noOo });
    expect(await none.addFromOo()).toEqual({ ok: false, reason: "no_oo" });
  });
});
