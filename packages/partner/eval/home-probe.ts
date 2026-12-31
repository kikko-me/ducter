// What this computer has (which agents are here and signed in), read once for a whole eval run and
// shared by every scenario's core. Each core used to ask for itself: 459 scenarios started the real
// opencode, agy, kimi, claude and codex programs 459 times over, and opencode left a server behind each.
// The rows are the same real ones, so [devices] reads exactly as before; a scenario with its own
// home (brainCodex, world) still gives its own.
import { createResourceProbe } from "@ducter/protocol/src/resources.ts";
import { defaultPermsProbe } from "../../core/src/computer/driver.ts";
import type { CoreOptions } from "../../core/src/core.ts";
import { defaultExec, type DeviceProbes } from "../../core/src/devices.ts";
import { bundledPiVersion, dimRuntimeAvailable, probeHarnesses } from "../../core/src/harness-probe.ts";
import { whichNow } from "@ducter/protocol/src/which.ts";

type Rows = Awaited<ReturnType<DeviceProbes["harnesses"]>>;

/** One reading, whoever asks and however many at once; one that failed is read again. */
export function readOnce(read: () => Promise<Rows>): DeviceProbes["harnesses"] {
  let rows: Promise<Rows> | undefined;
  return async (found) => {
    rows ??= read().catch((e) => ((rows = undefined), Promise.reject(e)));
    const got = structuredClone(await rows);
    for (const r of got) found?.(r);
    return got;
  };
}

/** The home's own rows, as devices.ts reads them (pi only once signed in). */
const homeRows = readOnce(async () =>
  (await probeHarnesses({ exec: defaultExec, which: (c) => whichNow(c), env: process.env, who: true, piBundled: bundledPiVersion, dimRuntime: dimRuntimeAvailable })).filter((h) => (h.harness === "pi" ? h.loggedIn : true)),
);

/** For startCore: the shared reading; the rest of what fake probes would switch off stays as it was. */
export const sharedHome = (dataDir: string): Pick<CoreOptions, "deviceProbes" | "computer"> => {
  const look = createResourceProbe({ dir: dataDir });
  return { deviceProbes: { harnesses: homeRows, resources: () => look.look() }, computer: { perms: defaultPermsProbe() } };
};
