// D627: the Ducter that runs on this computer, as `ducter move` reaches it: its own socket for the four things a
// send asks of it, and the move's door (D1211) for everything a page could ask too.
import { localHeaders } from "@ducter/protocol/src/local-key.ts";
import type { MoveState } from "@ducter/protocol";
import { MOVE_PATH, type MoveVerb, type MoveView } from "@ducter/protocol/src/arrive.ts";
import { connect } from "./client.ts";

export interface MoveHost {
  freeze(): Promise<MoveState>;
  status(): Promise<MoveState>;
  unfreeze(): Promise<MoveState>;
  /** D1210: it writes that it is held and stops. */
  still(): Promise<MoveState>;
  close(): void;
}

/** The running home on this computer, over its own socket (`ducter move --to/--unfreeze`). */
export async function localMoveHost(port: number): Promise<MoveHost | undefined> {
  const conn = await connect(port, { timeoutMs: 3_000 });
  if (!conn) return undefined;
  const call = async (t: "move_freeze" | "move_status" | "move_unfreeze" | "move_still"): Promise<MoveState> => {
    conn.send({ t });
    const r = (await conn.next((f) => f.t === `${t}_result`, 10_000)) as { move?: MoveState; error?: string } | undefined;
    if (!r?.move) throw new Error(r?.error ?? "no answer");
    return r.move;
  };
  return { freeze: () => call("move_freeze"), status: () => call("move_status"), unfreeze: () => call("move_unfreeze"), still: () => call("move_still"), close: () => conn.close() };
}

/** What the Ducter here (or its stand-in) shows; undefined: none answers. */
export async function askDoor(port: number, verb?: MoveVerb): Promise<MoveView | undefined> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}${MOVE_PATH}`, { ...(verb ? { method: "POST", body: JSON.stringify(verb) } : {}), headers: { ...localHeaders(), ...(verb ? { "content-type": "application/json" } : {}) }, signal: AbortSignal.timeout(60_000) });
    return r.ok ? ((await r.json()) as MoveView) : undefined;
  } catch {
    return undefined;
  }
}
