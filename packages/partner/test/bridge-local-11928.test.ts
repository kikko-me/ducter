// nowledge-co/mem#11928, Ducter's half: on a self-hosted Local Bridge (nmem 0.10.126's Local
// answers — INFERRED until the live check) the person's own agents must read as theirs (D332's
// teammate rule may only ask, and a person's own Claude Code is not a teammate), a sender is named
// by the contacts card's display_name and never by a raw agent id, the backend comes from Mem's own
// answers (setup, inbox, open, send) with the status only until the first answer (D730), and an
// unknown Local send holds core's per-Space Context selection until Mem answers (a reselected
// Context refuses the exact replay and hides the original). Fakes only: nothing here reaches Mem.
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Bodies } from "../../protocol/src/index.ts";
import { createNmemBridge, createPartner, type BridgeMessage } from "../src/index.ts";
import { FakeClock, fakeCore, fakeMemory, fakeRunner } from "./fakes.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "ducter-bridge-local-11928-test-"));
const PERSONAL = "personal-m-weyl";
const TEAM = "ws-team";

type M = { id: string; from: string; to: string; body: string; space?: string; in_reply_to?: string };

/** The Local world: the partner `ducter` in Only me and in a team Space, the person's terminal agent and a teammate's. */
function world(opts: { version?: string } = {}) {
  const dir = tmp();
  const bin = join(dir, "nmem");
  writeFileSync(bin, `#!/bin/sh\nexec bun ${resolve(import.meta.dir, "../eval/fake-bridge-nmem.ts")} "$@"\n`);
  chmodSync(bin, 0o755);
  const state = join(dir, "state.json");
  const log = join(dir, "argv.log");
  // The Local identity: its custodian (the person's own member) and its agent id. The id is opaque;
  // the display name is what a person reads (mem#11928's Local answer shapes).
  const who = (agent: string, display: string, member: string, memberId: string, space: string) => ({ agent, display_name: display, member, member_id: memberId, description: `${display} in ${space}`, space });
  writeFileSync(
    state,
    JSON.stringify({
      seq: 30,
      spaces: [
        { id: PERSONAL, label: "Only me", kind: "personal" },
        { id: TEAM, label: "dev team", kind: "team" },
      ],
      identities: {
        ducter: who("ducter", "Ducter", "Weyl", "m-weyl", PERSONAL),
        "ducter-in-team": who("ducter", "Ducter", "Weyl", "m-weyl", TEAM),
        terminal: who("ag-term-7f3a", "terminal-claude", "Weyl", "m-weyl", PERSONAL),
        reviewer: who("ag-rev-11c2", "reviewer", "Alex", "m-alex", TEAM),
      },
      messages: [],
    }),
  );
  const env = (more: Record<string, string> = {}) => ({ PATH: process.env.PATH ?? "", NMEM_FAKE_BRIDGE_STATE: state, NMEM_FAKE_VERSION: opts.version ?? "0.10.126", NMEM_FAKE_ARGV_LOG: log, NMEM_FAKE_BACKEND: "local", ...more }) as Record<string, string>;
  // The connection as core saved it: one Context per Space the home reads (core keeps one per readable Space).
  const places = [
    { context: "ducter", spaceId: PERSONAL, spaceLabel: "Only me", kind: "personal" },
    { context: "ducter-in-team", spaceId: TEAM, spaceLabel: "dev team", kind: "team" },
  ];
  const bridge = (more: Record<string, string> = {}, o: { onHold?: (on: boolean) => void } = {}) => createNmemBridge({ context: "ducter", places, bin, env: env(more), retryDelaysMs: [0, 0], ...(o.onHold ? { onHold: o.onHold } : {}) });
  const add = (m: M) => {
    const s = JSON.parse(readFileSync(state, "utf8"));
    s.messages.push({ op: `op-${m.id}`, created_at: new Date().toISOString(), ...m });
    writeFileSync(state, JSON.stringify(s));
  };
  const calls = () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as string[]);
  const sends = (verb = "send") => calls().filter((argv) => argv.includes(verb) && !argv.includes("--help") && argv[4] === verb);
  return { dir, bin, state, env, places, bridge, add, calls, sends };
}

const mineOf = (m: BridgeMessage | undefined) => !!m?.mine;

describe("mem#11928: a Local open from the person's own agent is theirs", () => {
  test("the person's own terminal agent is mine — it can hand work over", async () => {
    const w = world();
    w.add({ id: "m-own", from: "terminal", to: "ducter", body: "Should I push fix-linux-ci now, or wait for macOS?" });
    const r = await w.bridge().check(new Set());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.messages).toHaveLength(1);
    const m = r.messages[0]!;
    expect(mineOf(m)).toBe(true);
    // The card's display name, never the Local agent id.
    expect(m.agent).toBe("terminal-claude");
    expect(m.from).toBe("terminal-claude");
    expect(JSON.stringify(m)).not.toContain("ag-term-7f3a");
    expect(m.space).toBe(PERSONAL);
  }, 30_000);

  test("a teammate's custodian is not the person's (D332: may only ask), and its card names it", async () => {
    const w = world();
    w.add({ id: "m-team", from: "reviewer", to: "ducter-in-team", body: "Is the HawDB bench on main still red?", space: TEAM });
    const r = await w.bridge().check(new Set());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m = r.messages[0]!;
    expect(mineOf(m)).toBe(false);
    expect(m.shared).toBe(true);
    expect(m.agent).toBe("reviewer");
    expect(m.from).toBe("reviewer (dev team)");
    expect(JSON.stringify(m)).not.toContain("ag-rev-11c2");
  }, 30_000);

  test("the partner wakes on a Local own agent's message, carrying mine", async () => {
    const w = world();
    w.add({ id: "m-own", from: "terminal", to: "ducter", body: "Which branch should I cut 0.1.136 from?" });
    const clock = new FakeClock();
    const fc = fakeCore(clock, tmp());
    const inputs: string[] = [];
    const fr = fakeRunner((input, s) => {
      inputs.push(input);
      s.end();
    });
    fr.bindCards(fc.cards);
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, settleMs: 0, onError: (e: unknown) => console.error(e), memory: fakeMemory([]).memory, bridge: w.bridge(), bridgeIntervalMs: 0, bridgeStartMark: false });
    expect(await partner.checkBridge()).toBe(1);
    await partner.idle();
    const inbound = fc.events.filter((e) => e.kind === "bridge_msg" && (e.body as Bodies["bridge_msg"]).direction === "in");
    expect(inbound).toHaveLength(1);
    expect(inbound[0]!.body).toMatchObject({ messageId: "m-own", mine: true, agent: "terminal-claude" });
    expect(inputs.some((t) => t.includes("Which branch should I cut"))).toBe(true);
    await partner.close();
  }, 30_000);
});

describe("mem#11928: the backend is Mem's own word in its answers", () => {
  test("a setup that says local wins over a status that says cloud: the first send is Local", async () => {
    // The status stands in only until an answer says (D730). The passive setup is that answer.
    const w = world();
    const b = w.bridge({ NMEM_FAKE_BACKEND: "cloud", NMEM_FAKE_ANSWER_BACKEND: "local", NMEM_FAKE_REQUEST_ID: "1", NMEM_FAKE_IDENTITY: "0" });
    expect(await b.contacts!("terminal")).toMatchObject({ ok: true });
    expect(await b.send("ct-terminal", "Local after all")).toMatchObject({ ok: true });
    const send = w.sends()[0]!;
    expect(send[send.indexOf("--request-id") + 1]).toMatch(/^[0-9a-f-]{36}$/);
  }, 30_000);

  test("an open that says local wins over a status that says cloud: its sender is the person's own", async () => {
    const w = world();
    w.add({ id: "m-own", from: "terminal", to: "ducter", body: "A note from a server whose status is older than its answers" });
    // The inbox answer says nothing (Cloud's shape), and the open says local: the open's word stands.
    const b = w.bridge({ NMEM_FAKE_BACKEND: "cloud", NMEM_FAKE_OPEN_BACKEND: "local", NMEM_FAKE_REQUEST_ID: "1" });
    const r = await b.check(new Set());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.messages[0]).toMatchObject({ messageId: "m-own", mine: true });
    // The next send is Local: Mem's own word in the open, not the status.
    await b.send("terminal", "After the open said local"); // this fake still answers it in Cloud's shape
    const send = w.sends()[0]!;
    expect(send[send.indexOf("--request-id") + 1]).toMatch(/^[0-9a-f-]{36}$/);
  }, 30_000);
});

describe("mem#11928: an unknown Local send holds core's per-Space Context selection", () => {
  test("while the send is unknown and retryable, the hold is on; once Mem takes it, the hold is off", async () => {
    const w = world();
    const holds: boolean[] = [];
    const b = w.bridge({ NMEM_FAKE_REQUEST_ID: "1", NMEM_FAKE_LOCAL_UNKNOWN: "3" }, { onHold: (on) => holds.push(on) });
    expect((await b.check(new Set())).ok).toBe(true);
    const r = await b.send("terminal", "Hold the Context, please");
    expect(r).toMatchObject({ ok: false, reason: "unavailable" });
    expect(holds.at(-1)).toBe(true);
    const op = r.ok ? undefined : r.operation;
    expect(op).toMatch(/^[0-9a-f-]{36}$/);
    expect(await b.resume!(op!)).toMatchObject({ ok: true });
    expect(holds.at(-1)).toBe(false);
    expect(holds).toEqual([true, false]);
    // The exact same call once, never a second copy (D730).
    const tries = w.sends();
    expect(tries.length).toBe(4);
    for (const t of tries) expect(t).toEqual(tries[0]!);
  }, 30_000);

  test("Mem's committed receipt settles the hold without a replay", async () => {
    const w = world();
    const holds: boolean[] = [];
    // The first try commits, then three unknown answers hide the receipt: Mem still holds the original.
    const b = w.bridge({ NMEM_FAKE_REQUEST_ID: "1", NMEM_FAKE_LOCAL_UNKNOWN: "3" }, { onHold: (on) => holds.push(on) });
    const r = await b.send("terminal", "Committed, answer lost");
    expect(r).toMatchObject({ ok: false, reason: "unavailable" });
    expect(holds).toEqual([true]);
    const op = r.ok ? undefined : r.operation;
    // Recovery reads it by its request id: Mem's own committed receipt ends the hold, and nothing is sent again.
    expect(await b.inspect!(op!)).toMatchObject({ ok: true, op: { operation: op, state: "sent" } });
    expect(holds).toEqual([true, false]);
    expect(w.sends()).toHaveLength(3);
  }, 30_000);
});
