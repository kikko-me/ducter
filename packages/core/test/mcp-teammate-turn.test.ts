// D846 §5 (research/278): a turn only another person's agent woke may read the shared
// knowledge, answer that agent, or ask the person; every other partner call is refused at the hub.
import { expect, test } from "bun:test";
import { createMcpHub, TEAMMATE_TURN_TOOLS } from "../src/mcp.ts";

test("a teammate's turn refuses every act at the hub, and lets reading, answering and asking through", async () => {
  const hub = createMcpHub({ secret: "s" });
  const ran: string[] = [];
  const schema = { type: "object", properties: { x: { type: "string" } } };
  for (const name of ["task_open", "task_send", "keep_change", "memory_add", "bridge_send", "connection_call", "phone_call", "memory_search", "bridge_reply", "ask"])
    hub.register("partner", name, name, schema, async () => void ran.push(name));
  hub.setTurnTeammate!("default", true);
  for (const name of ["task_open", "task_send", "keep_change", "memory_add", "bridge_send", "connection_call", "phone_call"]) {
    const r = (await hub.call({ role: "partner" }, name, {})) as { ok?: boolean; refused?: string };
    expect(r).toMatchObject({ ok: false, refused: "teammate_turn" });
  }
  for (const name of ["memory_search", "bridge_reply", "ask"]) await hub.call({ role: "partner" }, name, {});
  expect(ran).toEqual(["memory_search", "bridge_reply", "ask"]); // the reply came after a read
  expect(hub.teammateCalls!().filter((c) => c.refused).map((r) => r.tool)).toEqual(["task_open", "task_send", "keep_change", "memory_add", "bridge_send", "connection_call", "phone_call"]);
  // The person's own turn: everything runs again.
  hub.setTurnTeammate!("default", false);
  await hub.call({ role: "partner" }, "task_send", {});
  expect(ran.at(-1)).toBe("task_send");
  expect(TEAMMATE_TURN_TOOLS.has("task_open")).toBe(false);
});

test("read_first: no answer to another person's agent before the team's knowledge was read", async () => {
  const hub = createMcpHub({ secret: "s" });
  const schema = { type: "object", properties: { x: { type: "string" } } };
  for (const name of ["memory_search", "bridge_reply"]) hub.register("partner", name, name, schema, async () => ({ ok: true }));
  hub.setTurnTeammate!("default", true);
  expect(await hub.call({ role: "partner" }, "bridge_reply", {})).toMatchObject({ ok: false, refused: "read_first" });
  await hub.call({ role: "partner" }, "memory_search", {});
  expect(await hub.call({ role: "partner" }, "bridge_reply", {})).toEqual({ ok: true });
  hub.setTurnTeammate!("default", true); // a new turn reads again
  expect(await hub.call({ role: "partner" }, "bridge_reply", {})).toMatchObject({ refused: "read_first" });
  hub.setTurnTeammate!("default", false); // the person's own turn: no read needed
  expect(await hub.call({ role: "partner" }, "bridge_reply", {})).toEqual({ ok: true });
});

// D1217: these were the default partner's only: a second partner's hub had none of them, silently.
test("a second partner's turn is held to the same, and says whose words it holds", async () => {
  const hub = createMcpHub({ secret: "s" });
  const own = hub.forPersona("p2") as unknown as typeof hub;
  let seen: unknown;
  own.register("partner", "keep_change", "", { type: "object", properties: {} }, async (_a: unknown, ctx: unknown) => ((seen = ctx), { ok: true }));
  own.setTurnTeammate!("p2", true);
  expect(await hub.call({ role: "partner", persona: "p2" }, "keep_change", {})).toMatchObject({ refused: "teammate_turn" });
  own.setTurnTeammate!("p2", false);
  own.setTurnPersonSaid("p2", true);
  own.setTurnOutside("p2", () => ["account"]);
  own.setTurnHands("p2", () => ({ outside: ["web"], asked: false })); // D1252
  expect(await hub.call({ role: "partner", persona: "p2" }, "keep_change", {})).toEqual({ ok: true });
  expect(seen).toMatchObject({ personSaid: true, outside: ["account"], hands: { outside: ["web"], asked: false } });
  await hub.call({ role: "partner" }, "keep_change", {}).catch(() => {});
  expect(seen).toMatchObject({ persona: "p2" }); // never the default partner's
});
