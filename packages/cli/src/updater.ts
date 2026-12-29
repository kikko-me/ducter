// D-PENDING-UPDATER (design/box.md "Updating itself at night"): what the updater beside Ducter's container runs in
// it, by the image's labels (docker/Dockerfile). `ready` answers with its exit code: 0, nothing would be cut and
// nothing new starts now; 75, not this time. Whatever can't be found out is 75. One line for the updater's log.
import { localHeaders } from "@ducter/protocol/src/local-key.ts";
import { EXIT_NOT_NOW, UPDATER_PATH, type UpdaterAnswer } from "@ducter/protocol/src/updater.ts";

/** Well under the hook's own minute (the image's label). A look also waits this long for a Ducter that is still starting. */
const WAIT_MS = 20_000;

export async function cmdUpdater(ask: string | undefined, port: number, o: { fetch?: typeof fetch; waitMs?: number; out?: (s: string) => void } = {}): Promise<number> {
  const out = o.out ?? ((s: string) => console.log(s));
  if (ask !== "look" && ask !== "ready") return out("ducter updater look | ready"), ask === undefined ? 2 : EXIT_NOT_NOW;
  const until = Date.now() + (o.waitMs ?? WAIT_MS);
  for (;;) {
    try {
      const r = await (o.fetch ?? fetch)(`http://127.0.0.1:${port}${UPDATER_PATH}`, {
        method: "POST",
        headers: { ...localHeaders(), "content-type": "application/json" },
        body: JSON.stringify({ ask }),
        signal: AbortSignal.timeout(Math.max(1, until - Date.now())),
      });
      const a = r.ok ? ((await r.json()) as UpdaterAnswer) : undefined;
      if (a?.ok === true) return out(ask === "look" ? "seen" : "nothing is under way"), 0;
      return out(a?.ok === false ? `not now: ${a.busy.join(", ")}` : `not now: Ducter answered ${r.status}`), EXIT_NOT_NOW;
    } catch (err) {
      if (ask === "ready" || Date.now() + 1000 >= until) return out(`not now: Ducter didn't answer (${(err as Error).name})`), EXIT_NOT_NOW;
      await Bun.sleep(1000);
    }
  }
}
