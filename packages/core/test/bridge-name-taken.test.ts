// nmem keeps a Context name on the computer whichever Mem it was for. A Local connect saves its name
// as a "manual" selection, and a Cloud connect refuses that name for good ("This Context name already
// has a manual selection"): someone who used Mem on this computer and then signed in to the cloud
// could never connect, however often they tapped 再试一次 / Try again. The connect takes the next name.
// The fake refuses as nmem 0.10.146 does (nmem-cli's ensure_logical_name_available).
import { afterEach, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createBridgeLink, type NmemCall } from "../src/bridge-link.ts";
import { tempDir } from "./helpers.ts";

type Saved = { name: string; agent_id: string; space_id: string; source: string; matches_destination: boolean };
const saved = (o: Partial<Saved> = {}): Saved => ({ name: "ducter-on-hel", agent_id: "ducter", space_id: "me", source: "manual", matches_destination: false, ...o });

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

function rig(backend: "cloud" | "local", kept: Saved[], opts: { noList?: boolean; managed?: boolean; readFails?: number } = {}) {
  const t = tempDir();
  cleanups.push(t.cleanup);
  const dataDir = join(t.dir, "data");
  mkdirSync(dataDir);
  const names: string[] = [];
  let made: object[] = [];
  const say = (v: object | string) => ({ code: 0, out: typeof v === "string" ? v : JSON.stringify(v), err: "" });
  const run: NmemCall = async (args) => {
    const a = args.join(" ");
    const val = (f: string) => args[args.indexOf(f) + 1]!;
    if (a === "--version") return say("nmem 0.10.146");
    if (args.includes("--help")) return say(a === "bridge inbox --help" ? "List incoming identity mail across currently authorized Spaces" : "");
    if (args[0] === "status") return say(backend === "cloud" ? { status: "healthy", mode: "remote", backend, api_url: "https://api.nowledge.co", authenticated: true } : { status: "healthy", mode: "remote", backend, api_url: "https://mem.example.com" });
    if (a === "bridge setup") return say({ state: "enable_needed", backend, candidates: [{ id: "me", label: "Only me", kind: "personal", write_default: true }] });
    if (a === "agents context list") return opts.noList ? { code: 2, out: "", err: "error: unrecognized subcommand 'list'" } : say({ count: kept.length, contexts: kept });
    if (a.startsWith("agents show")) return say({ agent: { id: args[2], source_app: "ducter" } });
    if (a.startsWith("bridge connections list")) return say({ connections: made, next_connection_id: null, ...(opts.managed ? { coverage: "server_managed", revoke_scope: "server_connection" } : {}) });
    if (a.startsWith("bridge connections connect")) {
      const ctx = val("--context");
      names.push(ctx);
      const old = kept.find((k) => k.name === ctx);
      const same = old?.matches_destination && old.agent_id === val("--agent-id") && old.space_id === val("--space-id");
      if (old && !opts.managed && (backend === "cloud" ? old.source === "manual" || !same : !same)) return { code: 1, out: "", err: "error: This Context name already has a manual selection; choose another --context name" };
      const connection = { connection_id: "c-1", agent_id: val("--agent-id"), state: "active", client_label: opts.managed ? "hel" : ctx, ...(opts.managed ? { device_label: "hel", home_id: "h1" } : {}) };
      if (opts.managed && !old) kept.push(saved({ name: ctx, agent_id: val("--agent-id") }));
      made = [connection];
      return say({ state: "connected", backend, agent_context: ctx, connection, selection: { scope: { space_id: "me" } } });
    }
    if (a.startsWith("--agent-context") && a.endsWith("bridge setup")) return (opts.readFails ?? 0) > 0 ? (opts.readFails!--, { code: 1, out: "", err: "error: timed out" }) : say({ state: "enabled" });
    return say({});
  };
  const link = createBridgeLink({ dataDir, identity: () => "ducter", home: () => "hel", run, env: { PATH: "" } });
  return { link, names };
}

test("Mem on this computer first, the cloud now: the kept name is left alone and the next one connects", async () => {
  const r = rig("cloud", [saved()]);
  await r.link.connect();
  expect(r.names).toEqual(["ducter-on-hel-2"]);
  expect(await r.link.view()).toMatchObject({ state: "connected" });
  expect(r.link.context()).toBe("ducter-on-hel-2");
});

test("a selection made by hand holds a name on the cloud even when it is this identity and place", async () => {
  const r = rig("cloud", [saved({ matches_destination: true }), saved({ name: "ducter-on-hel-2", source: "bridge_connection", agent_id: "someone", matches_destination: true })]);
  await r.link.connect();
  expect(r.names).toEqual(["ducter-on-hel-3"]);
});

test("this home's own kept name is used again: the cloud's connection, or a Local selection", async () => {
  const cloud = rig("cloud", [saved({ source: "bridge_connection", matches_destination: true })]);
  await cloud.link.connect();
  expect(cloud.names).toEqual(["ducter-on-hel"]);
  const local = rig("local", [saved({ matches_destination: true })]);
  await local.link.connect();
  expect(local.names).toEqual(["ducter-on-hel"]);
});

test("a helper's own mailbox passes a kept name the same way", async () => {
  const r = rig("cloud", [saved({ name: "ducter-helper-on-hel", agent_id: "ducter-helper" })]);
  expect(await r.link.connectAs("ducter-helper", "Helper", "card")).toMatchObject({ ok: true, context: "ducter-helper-on-hel-2" });
  expect(r.names).toEqual(["ducter-helper-on-hel-2"]);
});

test("an nmem that can't list its names: the first name, as before", async () => {
  const r = rig("cloud", [], { noList: true });
  await r.link.connect();
  expect(r.names).toEqual(["ducter-on-hel"]);
});

// Such a server's names look like another server's in the list. Counting them as held gave every retry
// a new name, and left the connection before it live.
test("a Local server that keeps the connections itself: a retry keeps its name, for the partner and a helper", async () => {
  const p = rig("local", [], { managed: true, readFails: 2 });
  for (let i = 0; i < 3; i++) (await p.link.connect(), await p.link.view());
  expect(p.names.length).toBeGreaterThan(1);
  expect([...new Set(p.names)]).toEqual(["ducter-on-hel"]);
  const h = rig("local", [], { managed: true, readFails: 2 });
  for (let i = 0; i < 3; i++) await h.link.connectAs("ducter-helper", "Helper", "card");
  expect(h.names.length).toBeGreaterThan(1);
  expect([...new Set(h.names)]).toEqual(["ducter-helper-on-hel"]);
});
