// `bun run up`: boots core, then runner and partner (stubs if they're missing or fail).
import { EXIT_UPDATE } from "./update.ts";
import { EXIT_OLDER, NewerLog } from "./log.ts";
import { watchStart } from "./sampler.ts";
import type { CoreApi, Partner, Runner } from "@ducter/protocol/src/internal.ts";
import { startCore, type Core } from "./core.ts";
import { DEFAULT_IDENTITY, loadPersona, readBundle } from "./persona.ts";
import { bindMemIdentity, nmemRunner, readMemIdentity, refreshLane, renameMemIdentity } from "./mem-identity.ts";
import { homedir } from "node:os";
import { startMemoryWatch } from "./memory-watch.ts";
import { refreshOnStart } from "./unit-refresh.ts";
import { mkdirSync } from "node:fs";

/**
 * D141: binds the persona's Mem identity the first time Mem answers with memory on (enrolling
 * Ducter's own when the user has none set), and carries a rename to the identity Ducter enrolled.
 */
export function keepMemIdentity(core: Core, memConnected: boolean, run = nmemRunner()) {
  if (memConnected && !core.persona.mem && core.settings.get().memory) {
    void bindMemIdentity({ dataDir: core.dataDir, personaId: core.persona.id, name: core.persona.name, run }).then(
      (mem) => {
        if (!mem) return console.warn("[ducter] Nowledge Mem didn't answer; the partner's Mem identity is bound on a later start");
        core.persona.mem = mem;
        core.settings.memIdentityChanged();
        console.log(`[ducter] Mem identity: ${mem.agentId}${mem.owned ? " (Ducter's own)" : ""}${mem.space ? `, Space ${mem.space}` : ""}`);
      },
      (err) => console.warn("[ducter] binding the Mem identity failed:", (err as Error).message),
    );
  } else if (memConnected && core.persona.mem && core.settings.get().memory) {
    // D229: the identity's lane as Mem has it now (the user may have changed it in Mem).
    const was = core.persona.mem;
    void refreshLane({ dataDir: core.dataDir, run, mem: was }).then(
      (mem) => {
        if (!mem || mem === was || core.persona.mem !== was) return;
        core.persona.mem = mem;
        core.settings.memIdentityChanged();
      },
      () => {},
    );
  }
  let named = core.persona.name;
  core.settings.onChange(() => {
    if (core.persona.name === named) return;
    named = core.persona.name;
    const mem = core.persona.mem;
    if (mem?.owned) void renameMemIdentity(run, mem, named).then((ok) => ok || console.warn("[ducter] Mem kept the partner's old name; it is updated on the next rename"));
  });
}

/**
 * D312: another partner's own Mem identity (D18, D141): `ducter-<id>`, bound once Mem answers with
 * memory on, kept in its own folder's persona.json. Never the identity Ducter itself runs with
 * (NMEM_AGENT_ID is the default's choice), so the two partners' memories never mix.
 */
export function bindPartnerMem(core: Core, id: string, run = nmemRunner()) {
  if (process.env.DUCTER_MEMORY === "off" || !core.settings.get().memory || core.settings.memMissing()) return;
  const dir = core.partnerDir(id);
  const saved = readMemIdentity(dir);
  if (saved) return core.setPartnerMem(id, saved);
  void bindMemIdentity({ dataDir: dir, personaId: id, name: core.partners.nameOf(id), run, env: {} }).then(
    (mem) => {
      if (!mem) return console.warn(`[ducter] Nowledge Mem didn't answer; partner ${id}'s Mem identity is bound on a later start`);
      core.setPartnerMem(id, mem);
      console.log(`[ducter] Mem identity for partner ${id}: ${mem.agentId}`);
    },
    (err) => console.warn(`[ducter] binding partner ${id}'s Mem identity failed:`, (err as Error).message),
  );
}

async function loadModule(pkg: string, relative: string, factory: string): Promise<Record<string, any> | undefined> {
  const errors: string[] = [];
  for (const spec of [new URL(relative, import.meta.url).href, pkg]) {
    try {
      const mod = await import(spec);
      if (typeof mod[factory] === "function") return mod;
      errors.push(`${spec}: no ${factory} export`);
    } catch (err) {
      errors.push(`${spec}: ${(err as Error).message.split("\n")[0]}`);
    }
  }
  console.warn(`[ducter] ${pkg} unavailable; running with a stub.\n  ${errors.join("\n  ")}`);
}

export function stubRunner(core: CoreApi): Runner {
  const off = async () => {
    throw new Error("runner is not available (packages/runner failed to load)");
  };
  return {
    harness: { start: off, available: async () => [] },
    openTask: off,
    async send(taskId) {
      console.warn(`[ducter] stub runner: message for ${taskId} not delivered`);
      return { delivered: "queued" };
    },
    interrupt: async () => {},
    drop: async () => {},
  };
}

export function stubPartner(core: CoreApi): Partner {
  return {
    onTrigger(e) {
      if (e.kind !== "user_msg") return;
      core.log.append({
        stream: "channel",
        origin: "system",
        kind: "ai_msg",
        body: { text: "My main AI isn't running yet (packages/partner failed to load). Your message is saved in the Log.", replyTo: e.seq },
      });
    },
  };
}

/** Modules preloaded by a host (the compiled `ducter` CLI, where path-based dynamic import can't be bundled). */
export interface BootModules {
  runner?: Record<string, any>;
  partner?: Record<string, any>;
  /** D1211: how this program is started again (`[execPath, …]`). */
  self?: string[];
  /** D1210: this Ducter is stopping to be sent to another computer: what else here must stop with it. */
  stopSessions?(): Promise<void>;
  /** D1210: it has stopped for that. What the process does then (absent: it ends). */
  stoodDown?(): void;
}

const BANNER_WAIT_MS = 300;
const IDENTITY_WAIT_MS = 8_000;

export async function main(mods: BootModules = {}) {
  // D1053: a start that holds the loop says where its time went (sampled only until it is up).
  let dataDirNow: string | undefined;
  const startWatch = watchStart({ dataDir: () => dataDirNow });
  // Clients can connect at once; identity from Mem (slow: several seconds) is folded in when it
  // lands (below). Triggers that arrive before the partner is wired are held by core and replayed.
  const persona = { id: "default", name: process.env.DUCTER_PERSONA_NAME || "Ducter", identity: DEFAULT_IDENTITY };
  const bootName = persona.name;
  let core: Core;
  try {
    // D204: the projects in this computer's Ducter folder are offered on the New task card (core.ts).
    core = startCore({ persona, firstWords: {}, ...(mods.self ? { self: mods.self } : {}) });
  } catch (err) {
    if (err instanceof NewerLog) {
      console.error(`[ducter] ${err.message}`);
      process.exit(EXIT_OLDER);
    }
    // A move's own reason is not a port clash (D621); say it alone.
    const received = /(from|to) another computer/.test((err as Error).message);
    console.error(`[ducter] failed to start core${received ? "" : ` (is port ${process.env.DUCTER_PORT || 7777} in use?)`}:`, (err as Error).message);
    process.exit(1);
  }
  // D141: the persona's Mem identity, bound on an earlier start; named on every Mem call.
  const boundMem = process.env.DUCTER_MEMORY === "off" ? undefined : readMemIdentity(core.dataDir);
  if (boundMem) core.persona.mem = boundMem;
  const loaded = loadPersona({ timeoutMs: 10_000, ...(boundMem ? { mem: boundMem } : {}) });
  startWatch.mark("core");
  dataDirNow = core.dataDir;
  console.log(`[ducter] clients: ${core.url}`);
  console.log(`[ducter] tools:   http://127.0.0.1:${core.port}/mcp`);

  let runner: Runner | undefined;
  const runnerMod = mods.runner ?? (await loadModule("@ducter/runner", "../../runner/src/index.ts", "createRunner"));
  if (runnerMod) {
    // D940: the person's login-shell environment for every task here, read once now (never waited on).
    if (typeof runnerMod.startLoginEnv === "function") void runnerMod.startLoginEnv();
    try {
      // Task-role tools (report_to_main, checkpoint) are the runner's; register them once.
      // The branch check reads the runner, created just below; reports only come after it is.
      type Late = { branchChanges?(id: string): Promise<unknown>; checkEvidence?(id: string, ev: unknown[]): Promise<unknown[]>; pushTarget?(id: string, at?: unknown): Promise<{ to?: string; first?: import("@ducter/protocol/src/untrusted.ts").FirstPush; why?: string; own?: true; dir?: string } | undefined> } | undefined;
      if (typeof runnerMod.registerTaskTools === "function")
        runnerMod.registerTaskTools(core, {
          branchChanges: (id: string) => (runner as Late)?.branchChanges?.(id),
          checkEvidence: (id: string, ev: unknown[]) => (runner as Late)?.checkEvidence?.(id, ev),
          pushTarget: async (id: string, at?: unknown) => (runner as Late)?.pushTarget?.(id, at),
          // D142: a folder task's report says what it changed and until when it can be undone.
          folderChanges: (id: string) => (runner as { folderReport?(id: string): Promise<unknown> } | undefined)?.folderReport?.(id),
          // D206: the files a report shows, read where the task runs and copied into the home's media.
          shown: (id: string, paths: string[]) => (runner as { shown?(id: string, paths: string[]): Promise<unknown> } | undefined)?.shown?.(id, paths),
          // D437: another AI reads a result that changed code, or what a Go would send, once first.
          ...(core.freshLook ? { freshLook: core.freshLook } : {}),
          // D439: a document to send is checked page by page first.
          ...(core.docCheck ? { docCheck: core.docCheck } : {}),
          // D946: an Auto's run's stop named, and a rule its owner said in the thread opened as a PR.
          ...(core.autoStop ? { autoStop: core.autoStop } : {}),
          ...(core.autoRuleChange ? { ruleChange: core.autoRuleChange } : {}),
        });
      else console.warn("[ducter] runner has no registerTaskTools: tasks cannot report_to_main");
      runner = await runnerMod.createRunner(core, { agents: (core as { pluginAgents?: import("./plugins/agent.ts").AgentPluginRuntime }).pluginAgents });
    } catch (err) {
      console.warn("[ducter] createRunner threw; running with a stub runner:", err);
    }
  }
  runner ??= stubRunner(core);
  core.setRunner(runner);
  startWatch.mark("runner");

  // Don't hold boot on Mem (`nmem context` takes ~6 s): fold the identity in when it lands.
  // The partner starts its session only after it lands or IDENTITY_WAIT_MS passes, so the
  // first session normally carries the real L1 identity.
  let source = "loading";
  const identity = loaded.then((mem) => {
    // A name chosen on the Partner page while Mem was still loading wins.
    const renamed = core.persona.name !== bootName;
    Object.assign(core.persona, renamed ? { identity: mem.identity.split(mem.name).join(core.persona.name) } : { name: mem.name, identity: mem.identity });
    source = mem.source;
    if (mem.source !== "off") core.settings.setMemState(mem.source === "nowledge-mem" ? "connected" : "missing");
    return mem.source;
  });
  void identity.then((src) => keepMemIdentity(core, src === "nowledge-mem"));
  // D225: Nowledge Mem put in or signed in from Settings › 伙伴 while running: Mem is connected
  // now, so the persona's identity is bound as on a start (no restart).
  core.bridgeLink.onMemReady(() => {
    if (process.env.DUCTER_MEMORY === "off") return;
    core.settings.setMemState("connected");
    keepMemIdentity(core, true);
  });
  // D324: every 30 minutes, whether another home ended this home's Bridge connection (read-only).
  setInterval(() => void core.bridgeLink.recheck().catch(() => {}), 30 * 60_000).unref?.();
  // D329: one look at the home's Mem at start (read-only), so the first words know whether it is there.
  void core.bridgeLink.view().catch(() => {});
  // D333: and a minute after start, so a connection made before D333 gets its card (where it reads) without waiting.
  setTimeout(() => void core.bridgeLink.recheck().catch(() => {}), 60_000).unref?.();
  const identityOrTimeout = Promise.race([identity, Bun.sleep(IDENTITY_WAIT_MS).then(() => "timeout")]);
  await Promise.race([identity, Bun.sleep(BANNER_WAIT_MS)]); // usually lost: the banner says "loading"

  let partner: Partner | undefined;
  const partnerMod = mods.partner ?? (await loadModule("@ducter/partner", "../../partner/src/index.ts", "createPartner"));
  // D538: the person's computer rules, mirrored to Mem as their own preferences while Mem is on (the
  // default partner's identity names who wrote them); Mem's labelled memories come back as hints.
  if (partnerMod?.createNmemClient && process.env.DUCTER_MEMORY !== "off") {
    const nmem = partnerMod.createNmemClient({ identity: () => core.persona.mem });
    core.setPlacementMem?.({ add: (m: any) => nmem.add(m), ...(nmem.archive ? { archive: (id: string) => nmem.archive(id) } : {}), ...(nmem.labeled ? { labeled: (l: string, n: number) => nmem.labeled(l, n) } : {}) });
  }
  if (partnerMod) {
    try {
      partner = await partnerMod.createPartner(core, runner, { ready: identityOrTimeout });
    } catch (err) {
      console.warn("[ducter] createPartner threw; running with a stub partner:", err);
    }
  }
  partner ??= stubPartner(core);
  core.setPartner(partner);
  startWatch.mark("partner");
  // D312: another partner answers in its own session, made on its first message (preview).
  if (partnerMod && core.partners.on()) {
    const make = partnerMod;
    const runnerNow = runner;
    core.setPartnerFactory(async (view, id, o) => {
      mkdirSync(o.dir, { recursive: true });
      bindPartnerMem(core, id);
      // D486: its own Mem identity's bundle (the person's profile, its own rules) in its L1, read
      // once its session starts (bounded: a slow Mem leaves it with Ducter's own words).
      if (view.persona.mem && process.env.DUCTER_MEMORY !== "off") {
        const b = await readBundle({ timeoutMs: 6_000, mem: view.persona.mem });
        core.setPartnerBundle(id, b?.identity);
      }
      // Its own Mem identity or nothing: until it is bound, it neither recalls nor saves.
      const nmem = process.env.DUCTER_MEMORY === "off" ? undefined : make.createNmemClient?.({ identity: () => view.persona.mem });
      const memory = nmem && make.noMemory
        ? { search: (q: string, n: number) => (view.persona.mem ? nmem.search(q, n) : make.noMemory.search(q, n)), add: (m: unknown) => (view.persona.mem ? nmem.add(m) : make.noMemory.add(m)), ...(nmem.threads ? { threads: (q: string, n: number) => (view.persona.mem ? nmem.threads(q, n) : make.noMemory.search(q, n)) } : {}), ...(nmem.saved ? { saved: (q: string, n: number) => (view.persona.mem ? nmem.saved(q, n) : make.noMemory.search(q, n)) } : {}), ...(nmem.forget ? { forget: (x: string) => nmem.forget(x) } : {}) }
        : undefined;
      return make.createPartner(view, runnerNow, { dir: o.dir, prewarm: false, bridge: null, ...(memory ? { memory } : {}) });
    });
  }

  console.log(`[ducter] ${persona.name} is up at ${core.url} (identity: ${source}, data: ${core.dataDir})`);
  void identity.then((src) => src !== "default" && console.log(`[ducter] identity loaded from ${src}`));
  // What the start queued runs now; the window closes once the loop has had a few seconds to itself.
  setTimeout(() => {
    core.started();
    void startWatch.done();
  }, 3000).unref?.();

  // D524: on Linux, a task's heavy child goes before the home when memory runs out, and why is on record.
  const memoryWatch = startMemoryWatch({ dataDir: core.dataDir, shed: () => core.shedCaches() });
  // D524: a unit from an older Ducter gets today's settings now (daemon-reload, never a restart).
  refreshOnStart(core.dataDir);

  let stopping = false;
  const shutdown = async (sig: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`[ducter] ${sig}: shutting down`);
    const move = sig === "move"; // D1210: its folder says so already: whatever starts here next is no home
    const again = sig === "update"; // D1300: docker/keep.py starts the newer one in its place
    const force = setTimeout(() => process.exit(again ? EXIT_UPDATE : 1), move ? 20_000 : 5000);
    // D1057: the apps say "restarting, back in a moment" and dial again every second, never
    // "can't reach" with 15 s between tries while the home comes back.
    try {
      core.goingAway?.();
    } catch {}
    memoryWatch?.stop();
    for (const [label, part] of [["partner", partner], ["runner", runner]] as [string, any][]) {
      const t0 = Date.now();
      try {
        await part?.stop?.();
      } catch (err) {
        console.warn("[ducter] stop failed:", err);
      }
      console.log(`[ducter] ${label} stopped in ${Date.now() - t0} ms`);
    }
    if (move) await mods.stopSessions?.().catch((err) => console.warn("[ducter] its agents' process didn't stop:", (err as Error).message));
    await core.stop();
    clearTimeout(force);
    if (!move || !mods.stoodDown) process.exit(again ? EXIT_UPDATE : 0);
    process.off("SIGINT", onInt);
    process.off("SIGTERM", onTerm);
    mods.stoodDown();
  };
  const onInt = () => void shutdown("SIGINT");
  const onTerm = () => void shutdown("SIGTERM");
  process.on("SIGINT", onInt);
  process.on("SIGTERM", onTerm);
  core.onStill((why) => void shutdown(why ?? "move"));
  return { core, runner, partner, identitySource: source, identity, shutdown };
}

if (import.meta.main) await main();
