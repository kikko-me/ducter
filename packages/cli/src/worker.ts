// `ducter worker <address> --code <code>`: this machine joins a Ducter running elsewhere as a
// worker, with the same one-time code a phone or an app window uses (D83; `--join` is a hidden
// alias for the address). It dials OUT (no inbound port here), says which harnesses it has, and stays
// connected. The main places tasks here over that socket; @ducter/runner's worker host runs
// them on this disk with this machine's harnesses (design/system.md "Workers").
import { createPartJoiner, createPartSender, PARTS } from "@ducter/protocol/src/frame-parts.ts";
import { openLinkStore, type LinkStore } from "@ducter/protocol/src/link-store.ts";
import { startMemoryWatch } from "@ducter/core/src/memory-watch.ts";
import { refreshOnStart } from "@ducter/core/src/unit-refresh.ts";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { arch, homedir, platform } from "node:os";
import { thisComputer } from "@ducter/core/src/this-computer.ts";
import { dirname, join } from "node:path";
import pkg from "../package.json" with { type: "json" };
import type { Args } from "./args.ts";
import { realHost, runDoctor, type Style } from "./doctor.ts";
import type { T } from "./i18n.ts";
import * as runnerMod from "@ducter/runner";
import { scriptedHarness } from "./scripted.ts";
import { localDeviceKind } from "@ducter/core/src/devices.ts";
import { agentsLast, bundledPiVersion, detectAgent, probeHarnesses as probeLocalHarnesses, signedInNow } from "@ducter/core/src/harness-probe.ts";
import { agentSignature, captureLoginPath, saveLoginPath, widenAgentPath } from "@ducter/core/src/agent-path.ts";
import { createAgentSetup, realAgentSetupSys, type AgentSetup } from "@ducter/core/src/agent-setup.ts";
import { createAgentPlugins } from "@ducter/core/src/plugins/agent.ts";
import { ACP_OPS, acpOp, type AcpOp } from "@ducter/core/src/plugins/acp-ops.ts";
import { createWorkerMem, realWorkerMemSys } from "@ducter/core/src/worker-mem.ts";
import { realMemUpdateSys, runMemPluginUpdate } from "@ducter/core/src/mem-plugin-update.ts";
import { createWorkerRecords } from "@ducter/core/src/worker-records.ts";
import { createLocalAgents, type LocalAgent } from "@ducter/core/src/local-agents/index.ts";
import { sessionLook } from "@ducter/core/src/in-terminal.ts";
import { cleanHandover, createHandoverWatch, readHandovers, removeHandover, writeHandover, type HandoverSeen } from "@ducter/core/src/handovers.ts";
import { ducterFolder } from "@ducter/protocol/src/ducter-folder.ts";
import { whichNow } from "@ducter/protocol/src/which.ts";
import { createResourceProbe } from "@ducter/protocol/src/resources.ts";
import { probeEnv } from "./doctor.ts";
import { createWorkerAgentUpdater } from "@ducter/core/src/agents.ts";
import { migrateKeys, readKeys, scrubKeysFromEnv } from "@ducter/protocol/src/keys.ts";
import { isCompiled } from "./doctor.ts";
import { beginHolder, holderOn, holdersRoot } from "./hold.ts";
import { createWorkerUpdater, lastOutcome, outcomeOnWelcome, selfReportAfterRestart, type WorkerUpdater } from "./update.ts";
import { inImage } from "@ducter/protocol/src/image.ts";
import { askCan, boxOf, boxSays, settlePrograms } from "@ducter/core/src/box-program.ts";
import { decideLater, EXIT_UPDATE, LOOK_AGAIN_MS, realSys, updateHow, writeAlive } from "@ducter/core/src/update.ts";
import { createWorkerBrowse } from "@ducter/core/src/worker-browse.ts";
import { createPhoneHost } from "@ducter/core/src/android/host.ts";
import { packagesFor } from "@ducter/core/src/android/sdk.ts";
import { inspectMemPlugins, nmemInspectExec } from "@ducter/protocol/src/mem-plugins.ts";
import { createKeeper, fpFromLink, normalizeBase, race, type ReachWay } from "@ducter/protocol/src/reach.ts";
import { proveHome } from "@ducter/protocol/src/reach-verify.ts";
import { liveOf, standBy, wasReplaced } from "./stand-by.ts";
import { closeCause, createHold, createOutage, createPinger, dialDeadline, jittered, realClock, stampConsole, stampLines } from "./uplink.ts";

/** Exit status when the main refuses this worker; the unit sets RestartPreventExitStatus to it. */
export const EXIT_REFUSED = 3;

export interface WorkerSaved {
  url: string; // http(s) base of the main: the way in use now (D293)
  token: string;
  deviceId: string;
  persona: string;
  name: string;
  /** D293: every way to reach the home, as it last said them. */
  ways?: ReachWay[];
  /** D293: the home's key fingerprint, pinned when this worker joined (from the link, else the home's answer). */
  fp?: string;
}

/** Address as typed or the whole pairing link (…/pair#c=CODE) → http(s) base and maybe a code. */
export function parseJoin(raw: string): { base: string; code?: string } {
  let s = raw.trim();
  const m = /[#?&]c=([A-Za-z0-9-]+)/.exec(s);
  const code = m?.[1];
  s = s.replace(/[#?].*$/, "");
  if (!/^[a-z]+:\/\//i.test(s)) s = (/^(127\.|localhost|\[::1\])/.test(s) ? "http://" : "https://") + s;
  const u = new URL(s);
  if (u.protocol === "ws:") u.protocol = "http:";
  if (u.protocol === "wss:") u.protocol = "https:";
  u.pathname = u.pathname.replace(/\/+$/, "").replace(/\/(pair|ws|worker)$/, "");
  u.hash = u.search = "";
  return { base: u.toString().replace(/\/+$/, ""), ...(code ? { code } : {}) };
}

const wsBase = (base: string) => base.replace(/^http/, "ws");

function load(file: string): WorkerSaved | undefined {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

function save(file: string, s: WorkerSaved) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(s, null, 2), { mode: 0o600 });
  chmodSync(file, 0o600);
}

/** The four first-wave harnesses on this machine (D85), as the main's Your devices shows them. */
type AgentRow = { id: string; installed: boolean; loggedIn: boolean; version?: string; how?: string; account?: string; [k: string]: unknown };

/** D1100: the last probe's answer, kept beside worker.json. Nothing secret: what the hello says. */
const agentsSeenFile = (dataDir: string) => join(dataDir, "agents-seen.json");
export function agentsSeen(dataDir: string): AgentRow[] | undefined {
  try {
    const rows = JSON.parse(readFileSync(agentsSeenFile(dataDir), "utf8")).rows;
    return Array.isArray(rows) && rows.length && rows.every((r) => typeof r?.id === "string") ? rows : undefined;
  } catch {
    return undefined;
  }
}
function keepAgentsSeen(dataDir: string, rows: AgentRow[]) {
  try {
    writeFileSync(agentsSeenFile(dataDir), JSON.stringify({ rows }), { mode: 0o600 });
  } catch {
    /* the next start asks them first, as before */
  }
}

async function probeHarnesses(_t: T, dataDir: string, setup?: AgentSetup): Promise<AgentRow[]> {
  const host = realHost();
  // D363: the person's own agent folders and Ducter's tools folder, looked at again each time (an
  // nvm node installed since shows up without a restart).
  widenAgentPath({ dataDir });
  const found = await probeLocalHarnesses({
    exec: async (argv, ms) => {
      const r = await host.run(argv, ms);
      return { code: r.code, out: r.stdout, ...(r.stderr ? { err: r.stderr } : {}), ...(r.timedOut ? { timedOut: true } : {}) };
    },
    which: (c) => host.which(c),
    dataDir,
    last: agentsLast(dataDir),
    piBundled: bundledPiVersion,
  });
  // D156: each agent's version and how it was installed ride along; the main reads its latest.
  // D503: whose account it is, as a fingerprint, so the main can tell one limit from two.
  const rows = found.map((h) => ({ id: h.harness, installed: h.installed, loggedIn: h.loggedIn, ...(h.version ? { version: h.version } : {}), ...(h.how ? { how: h.how } : {}), ...(h.account ? { account: h.account } : {}), ...(h.trouble ? { trouble: h.trouble } : {}), ...(h.acp ? { acp: true as const, ...(h.name ? { name: h.name } : {}) } : {}) }));
  // Before decorate: a sign-in under way is this process's, not the next one's.
  keepAgentsSeen(dataDir, rows);
  return setup ? setup.decorate(rows) : rows;
}

/**
 * D363: the worker's PATH at start: the login shell's (captured again now, kept for the next
 * start), the usual per-user folders and Ducter's tools folder. A service's own PATH is not the
 * person's shell's, so an agent in ~/.nvm or ~/.npm-global was never found before.
 */
async function startAgentPath(dataDir: string): Promise<void> {
  const host = realHost();
  const login = await captureLoginPath({ run: async (argv, ms) => ((r) => ({ code: r.code, out: r.stdout }))(await host.run(argv, ms)) });
  if (login?.length) saveLoginPath(dataDir, login);
  widenAgentPath({ dataDir, ...(login?.length ? { login } : {}) });
}

/** D156: the main's `agent_update` op on this machine (core agents.ts), with the real updaters. */
function workerAgentUpdater(t: T, dataDir: string, held: () => boolean) {
  const host = realHost();
  const exec = async (argv: string[], ms?: number) => {
    const r = await realSys.run(argv, { timeoutMs: ms ?? 15_000 });
    return { code: r.code, out: r.out, ...(r.timedOut ? { timedOut: true } : {}) };
  };
  const probe = { exec, which: (c: string) => host.which(c), env: process.env, dataDir, last: agentsLast(dataDir) };
  return createWorkerAgentUpdater({
    sys: realSys,
    detect: (h) => detectAgent(h, probe),
    loggedIn: async (h) => (await probeLocalHarnesses({ ...probe, only: [h] }))[0]?.loggedIn ?? false,
    probe: () => probeHarnesses(t, dataDir),
    // D227: kept on disk while it runs (the next process reports a cut-off one; the Mac app holds
    // its restart), and it waits while this computer's own Ducter update is under way.
    dataDir,
    held,
  });
}

/**
 * D347: is this computer already a worker of the home at base, with a token that still works?
 * (A rerun of the lend line must not spend a fresh code, nor fail on the used one.)
 */
export async function stillJoined(saved: WorkerSaved | undefined, base: string): Promise<boolean> {
  if (!saved?.token) return false;
  const same = (a: string) => normalizeBase(a) === normalizeBase(base);
  if (!same(saved.url) && !(saved.ways ?? []).some((w) => same(w.url))) return false;
  try {
    const r = await fetch(`${saved.url}/worker`, { headers: { authorization: `Bearer ${saved.token}` }, signal: AbortSignal.timeout(10_000) });
    return r.status !== 401 && r.status !== 403;
  } catch {
    return false;
  }
}

export async function cmdWorker(o: {
  t: T;
  style: Style;
  args: Args;
  dataDir: string;
  /** D347: `--service`: install the worker service once joined (main.ts runs `ducter service install --worker`). */
  installService?: () => Promise<number>;
}): Promise<number> {
  const { t, style, args } = o;
  const file = join(o.dataDir, "worker.json");
  let saved = existsSync(file) ? load(file) : undefined;

  // D347: the lend line run again (or on a computer already joined there): keep what works.
  const already = args.join ? await stillJoined(saved, parseJoin(args.join).base) : false;
  if (already) console.log(`  ${style.ok("✓")} ${t("worker.already", { name: saved!.name, url: saved!.url })}`);
  if (args.join && !already) {
    const { base, code: linkCode } = parseJoin(args.join);
    const code = args.code ?? linkCode;
    if (!code) return console.log(t("worker.usage")), 2;
    const name = args.name || thisComputer();
    let res: Response;
    try {
      res = await fetch(`${base}/pair`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // role: the code is open to any device (D83); this one joins to do tasks.
        // D155: computer = this host, so the app and the command line here fold into its card.
        body: JSON.stringify({ code, name, platform: `${platform()}-${arch()}`, role: "worker", computer: thisComputer() }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return console.log(t("worker.err.unreachable", { url: base })), 1;
    }
    if (res.status === 429) return console.log(t("worker.err.locked")), 1;
    if (res.status !== 200) {
      const why = await res.json().then((j: any) => j?.error).catch(() => undefined);
      // D347: the lend line (--service) came from Add a computer for tasks: its next step is there, not `ducter pair`.
      return console.log(t(why === "expired" ? "worker.err.expired" : args.service ? "worker.err.codeLend" : "worker.err.code")), 1;
    }
    const j: any = await res.json();
    // D293: the link named the home's key; a home that answers with another isn't that home.
    const linkFp = fpFromLink(args.join);
    if (linkFp && typeof j.fp === "string" && j.fp !== linkFp) return console.log(t("worker.err.notHome", { url: base })), 1;
    const fp = typeof j.fp === "string" ? j.fp : linkFp;
    saved = { url: base, token: j.token, deviceId: j.deviceId, persona: j.personaName ?? "Ducter", name, ...(fp ? { fp } : {}), ...(Array.isArray(j.ways) ? { ways: j.ways } : {}) };
    save(file, saved);
    console.log(`  ${style.ok("✓")} ${t("worker.joined", { name, persona: saved.persona, url: base })}`);
  }
  if (!saved) return console.log(t("worker.usage")), 2;
  // D347: joined; the service keeps it running from here (this process doesn't stay connected).
  if (args.service && o.installService) return o.installService();
  // D994: under a service its output is a log file: every line from here on says when.
  if (!process.stdout.isTTY) stampLines(process.stdout as unknown as { write(c: unknown, ...r: unknown[]): boolean });
  if (!process.stderr.isTTY) stampLines(process.stderr as unknown as { write(c: unknown, ...r: unknown[]): boolean });
  if (!process.stdout.isTTY || !process.stderr.isTTY) stampConsole();
  // D102: a worker's keys live in its own <dataDir>/keys.env, as on the main.
  try {
    migrateKeys(o.dataDir);
    scrubKeysFromEnv(readKeys(o.dataDir));
  } catch {
    /* an unreadable data folder fails louder below */
  }

  // D157: this computer browses for tasks with its own browsers; 上网 rides in the hello.
  let sendUp: (f: object) => void = () => {};
  // D234: an Apple Silicon Mac has Ducter's phone of its own (installed from its card on the home).
  const phone = packagesFor(platform(), arch()).ok ? createPhoneHost({ dataDir: o.dataDir }) : undefined;
  const browse = createWorkerBrowse({ dataDir: o.dataDir, send: (f) => sendUp(f), ...(phone ? { phone } : {}) });
  const kind = await localDeviceKind();
  let updater: WorkerUpdater | undefined;
  const agentUpdater = workerAgentUpdater(t, o.dataDir, () => updater?.underWay() ?? false);
  // D363: the person's own agents, wherever their shell would find them; then putting agents here
  // and signing them in, asked for from the home (the agent_setup op).
  await startAgentPath(o.dataDir);
  // D940: the person's login-shell environment for every task here, read once now (never waited on).
  void runnerMod.startLoginEnv();
  let rows: Awaited<ReturnType<typeof probeHarnesses>> = [];
  const sendAgents = (harnesses: typeof rows) => ((rows = harnesses), (hello.harnesses = harnesses), sendUp({ t: "agents", harnesses }));
  const reprobe = () => probeHarnesses(t, o.dataDir, setup).then(sendAgents);
  const setup: AgentSetup = createAgentSetup({
    dataDir: o.dataDir,
    // D416: an agent's own sign-out through OAR (Antigravity's ACP logout), on this computer.
    // D630: Cursor's sign-in too (OAR's cursor.com link, the key kept in the SDK's store).
    sys: {
      ...realAgentSetupSys({ platform: platform(), arch: arch(), which: (c) => whichNow(c), env: (cmd) => probeEnv([cmd]) }),
      logout: async (h: string) => (await runnerMod.createOarHarnessPort({ dataDir: o.dataDir }).logout?.(h)) ?? { ok: false },
      login: async (h: string, i: { signal: AbortSignal; onUrl: (url: string) => void }) => (await runnerMod.createOarHarnessPort({ dataDir: o.dataDir }).login?.(h, i)) ?? { ok: false },
    },
    probe: reprobe,
    changed: () => sendAgents(setup.decorate(rows)),
    // D518: a sign-in is done when the agent's own check, run now, says so.
    signedIn: async (h) => {
      widenAgentPath({ dataDir: o.dataDir });
      const host = realHost();
      // D523: both streams (agy may say "Please sign in" on either), and agy's "can't tell".
      return signedInNow(h, { exec: async (argv, ms) => ((r) => ({ code: r.code, out: r.stdout, ...(r.stderr ? { err: r.stderr } : {}), ...(r.timedOut ? { timedOut: true } : {}) }))(await host.run(argv, ms)), which: (c) => host.which(c), dataDir: o.dataDir });
    },
  });
  // D366: Nowledge Mem on this computer for tasks: where it stands (Mem's own doctor), putting its
  // command line here, signing it in with the person's one-time link and connecting the agents here.
  // Its view rides in the hello once looked at, and as `mem` frames after each change.
  const mem = createWorkerMem({
    dataDir: o.dataDir,
    // D386: `path` asks on another PATH (the person's own nmem, outside Ducter's tools folder).
    sys: realWorkerMemSys({ platform: platform(), arch: arch(), which: (c, p) => whichNow(c, p === undefined ? process.env : { PATH: p }), env: () => probeEnv(["nmem"]) }),
    // D386: Ducter's own nmem went ahead of the person's too-old one on PATH (or stepped back).
    pathChanged: () => void widenAgentPath({ dataDir: o.dataDir }),
    agents: () => rows.filter((h) => h.installed).map((h) => h.id),
    changed: () => {
      const v = mem.view();
      (hello as { mem?: unknown }).mem = v;
      sendUp({ t: "mem", mem: v });
    },
  });
  // D377: the person's own agents' records here (Claude Code, Codex, pi), for the partner at the
  // home: read only after the person's yes for this computer, kept here (records.json).
  const outsideReader = process.env.DUCTER_OUTSIDE === "0" ? createLocalAgents({ home: join(o.dataDir, "no-outside"), env: {} }) : createLocalAgents(process.env.DUCTER_OUTSIDE_HOME ? { home: process.env.DUCTER_OUTSIDE_HOME, env: {} } : {});
  // D809: 交给 Ducter / Hand it to Ducter. Conversations the person handed to Ducter in their own
  // terminal here (`ducter take`): only this computer can tell when one closes, so it looks every few
  // seconds and says what it sees to the home, which carries each on once it closed.
  const handoverHome = process.env.DUCTER_OUTSIDE_HOME || homedir();
  const handoverItems = (items: HandoverSeen[]) => items.map((h) => ({ ...h, home: handoverHome }));
  const handovers = createHandoverWatch({
    dataDir: o.dataDir,
    reader: outsideReader,
    changed: (items) => {
      (hello as { handovers?: unknown }).handovers = handoverItems(items);
      sendUp({ t: "handovers", items: handoverItems(items) });
    },
  });
  const handoverOps = {
    // D1161: one task's own session, that the person has in their terminal here: open still, and what was said since.
    session_look: async (a: { agent?: unknown; id?: unknown; account?: unknown; cwd?: unknown; since?: unknown; sure?: unknown }) =>
      sessionLook(o.dataDir, { agent: String(a?.agent ?? ""), id: String(a?.id ?? ""), ...(typeof a?.account === "number" ? { account: a.account } : {}), ...(typeof a?.cwd === "string" ? { cwd: a.cwd } : {}), ...(typeof a?.since === "number" ? { since: a.since } : {}), ...(a?.sure === true ? { sure: true } : {}) }),
    // The home carried it on (or it ran out): forgotten here.
    handover_done: async (a: { agent?: unknown; id?: unknown }) => {
      const gone = removeHandover(o.dataDir, String(a?.agent ?? ""), String(a?.id ?? ""));
      handovers.look();
      return { removed: gone };
    },
    // The pull path: a Go in Ducter on a session still open here. Its process is read here.
    handover_wait: async (a: { agent?: unknown; id?: unknown; ask?: unknown }) => {
      const agent = String(a?.agent ?? "") as LocalAgent;
      const id = String(a?.id ?? "");
      const s = outsideReader.summary(agent, id);
      if (!s) throw new Error("I can't find that session any more.");
      const pid = outsideReader.pidOf(agent, id);
      const h = cleanHandover({ agent, sessionId: id, cwd: s.cwd, ...(pid ? { pid } : {}), ...(typeof a?.ask === "string" ? { ask: a.ask } : {}), by: "ducter" }, Date.now());
      if (typeof h === "string") throw new Error(h);
      writeHandover(o.dataDir, h);
      return { items: handoverItems(handovers.look(true)) };
    },
  };
  const records = createWorkerRecords({
    dataDir: o.dataDir,
    reader: outsideReader,
    ducterFolder: () => ducterFolder({ dataDir: o.dataDir }).path,
    changed: () => {
      const v = records.view();
      (hello as { records?: unknown }).records = v;
      sendUp({ t: "records", records: v });
    },
    // D809: a session handed over here is read for that one session, its terminal's ask the consent.
    handed: (agent, id) => readHandovers(o.dataDir).some((h) => h.agent === agent && h.sessionId === id),
  });
  // D1300: in its container. A newer one that didn't run here is said like any update that failed.
  const box = isCompiled() ? boxOf(o.dataDir) : undefined;
  if (box) {
    settlePrograms(box, pkg.version);
    await askCan(box, realSys).catch(() => {});
  }
  const hello = {
    t: "hello",
    name: saved.name,
    records: records.view(),
    handovers: handoverItems(handovers.scan()),
    os: platform(),
    arch: arch(),
    kind,
    abilities: await browse.abilities(),
    // D840: this computer's own Exit (出口), as it stores it; the home fills in whether its password is kept.
    exit: browse.exit(),
    alwaysOn: browse.alwaysOn(kind),
    version: pkg.version,
    // D204: where this computer's Ducter folder is (Settings › Where it runs reads it from the
    // worker's hello; after a move the home's own folderPaths is newer).
    folder: (() => {
      const f = ducterFolder({ dataDir: o.dataDir });
      return { path: f.path, why: f.why };
    })(),
    // D1100: the agents as this computer last saw them, so a restart (every update is one) dials at
    // once: asking each agent takes 10 to 25 s, and the welcome asks them all again anyway.
    harnesses: (rows = agentsSeen(o.dataDir) ?? (await probeHarnesses(t, o.dataDir, setup))),
    // D148: how this computer updates, and how its last update went (once, after its restart).
    how: updateHow({ compiled: isCompiled(), platform: platform(), execPath: process.execPath, image: inImage(), ...(box ? { box } : {}) }),
    // D1300: in its container: what the image provides and what didn't run there, as they stand when it says hello.
    get box() {
      return box && boxSays(box);
    },
    // D187: a Mac's worker asks its app to update (the phone's 更新 reaches it).
    asksApp: updateHow({ compiled: isCompiled(), platform: platform(), execPath: process.execPath, image: inImage() }) === "app",
    ...((u) => (u ? { update: u } : {}))(lastOutcome(o.dataDir, { version: pkg.version })),
    // D227: this process, and the agents it is updating now: a home that sees another boot knows
    // an update this one doesn't run was cut off by the restart.
    boot: `${process.pid}-${Date.now().toString(36)}`,
    get agentUpdates(): string[] {
      return agentUpdater.updating();
    },
    // D538: what this computer has and has free now (memory, cores, disk, the kernel's stops), also
    // on every heartbeat (the ping), so placement sees it without asking anyone.
    resources: undefined as unknown,
  };
  const probe = createResourceProbe({ dir: o.dataDir });
  const lookRes = () => probe.look().then((r) => void (hello.resources = r)).catch(() => {});
  await lookRes();
  const resTimer = setInterval(lookRes, 15_000);
  (resTimer as { unref?: () => void }).unref?.();
  // DUCTER_SCRIPTED_MODEL=1: canned model words, real tools (scripted.ts), for demos and e2e.
  // D772: this computer's own ACP agents (plugins, kind `agent`, in its own data folder): found,
  // added, turned on and off and removed from its card on the home (the `acp` op), and run here by
  // Ducter's own ACP client beside OAR, after the person's Go, exactly as on the home.
  const acpAgents = createAgentPlugins({ dataDir: o.dataDir });
  acpAgents.onChange(() => void reprobe().catch(() => {}));
  const oarPort = process.env.DUCTER_SCRIPTED_MODEL === "1" ? scriptedHarness(runnerMod) : runnerMod.createOarHarnessPort({ dataDir: o.dataDir });
  const harness = runnerMod.compositeHarnessPort(oarPort, acpAgents);
  const s = saved;
  const dataDir = o.dataDir;
  updater = createWorkerUpdater({
    dataDir,
    version: pkg.version,
    how: hello.how,
    ...(box ? { box } : {}),
    agentsInstalling: () => agentUpdater.installing(),
    // D690 (#280): a Windows swap ends this process — the Scheduled Task's RestartOnFailure
    // (and the Run key's --keep parent) start the new binary; the helper checks it and reports.
    onRestart:
      platform() === "win32" || box
        ? () => process.exit(EXIT_UPDATE)
        : () => {},
  });
  await agentUpdater.leftovers().catch(() => {});
  // D524: a worker runs tasks too: its children go before it when memory runs out, and an older unit gets today's settings.
  startMemoryWatch({ dataDir });
  refreshOnStart(dataDir);
  // D539: the keys Ducter keeps on this computer for its tasks here (copied with the person's Go).
  const keptKeys = runnerMod.createKeyShelf({ dataDir });
  // D1100 (design/link.md): what sessions here say, numbered and kept until the home has it, and the
  // home's requests by their id. The agents here reach Ducter's tools through this computer.
  const linkStore = openLinkStore(join(dataDir, "link.db"));
  const door = runnerMod.openToolsDoor({ home: () => s.url, deviceToken: () => s.token });
  let awake = () => false;
  runnerMod.keepAwake(() => awake());
  const makeHost = (send: (f: object) => void) => {
    sendUp = send;
    // D293: one host for the life of this process; its sessions outlive a dropped socket for the
    // grace. mainBase follows the way in use, for the sessions started after a switch.
    const host = runnerMod.createWorkerHost({ dataDir, harness, log: (line) => console.log(style.dim(line)), get mainBase() { return s.url; }, deviceToken: s.token, toolsBase: door.base, journalLast: (key) => linkStore.journal.last(key) || undefined, send, keys: keptKeys, browser: { ducter: browse.ducter }, extraOps: { ...browse.ops, ...records.ops, ...handoverOps, mem_plugins: async () => (await inspectMemPlugins(nmemInspectExec(process.env))) ?? null, mem_connect: (a: { harnesses?: unknown }) => mem.connectTools(Array.isArray(a?.harnesses) ? a.harnesses.filter((x): x is string => typeof x === "string") : []), mem_plugin_update: async (a: { harness?: unknown }) => (typeof a?.harness === "string" ? ((await runMemPluginUpdate(a.harness, realMemUpdateSys(dataDir))) ?? null) : null), acp: async (a: { op?: { t?: unknown } }) => (a?.op && ACP_OPS.has(String(a.op.t)) ? acpOp(acpAgents, a.op as AcpOp, { which: (c) => whichNow(c) }) : null) }, abilities: browse });
    awake = () => host.turning() > 0; // D1149: the newest host counts
    const closeIdle = host.closeIdle;
    host.closeIdle = async () => (await browse.stopAll().catch(() => {}), closeIdle());
    // Nobody to drive Ducter's browser here once the socket is gone: quit it (sign-ins saved).
    const closeAll = host.closeAll;
    host.closeAll = async () => {
      await Promise.all([closeAll(), browse.stopAll().catch(() => {})]);
    };
    return host;
  };
  // D1100 phase 2: the sessions' own process, which an update or a restart of this one doesn't touch.
  let lostHolder: () => void = () => {};
  let openHere: (f: object) => void = () => {};
  const holders = holderOn()
    ? runnerMod.createHolders({
        root: holdersRoot(dataDir),
        version: pkg.version,
        start: (dir) => beginHolder({ dir, dataDir }),
        at: () => ({ url: s.url, token: s.token, ...(process.env.PATH ? { path: process.env.PATH } : {}) }),
        fallback: (f) => openHere(f),
        lost: () => lostHolder(),
        log: (line) => console.log(style.dim(line)),
      })
    : undefined;
  await holders?.find();
  // Ctrl-C in a terminal is the person stopping Ducter here: its sessions stop with it. A SIGTERM (an
  // update, a restart of the service) leaves them running.
  if (holders)
    process.on("SIGINT", () => {
      holders.stop();
      setTimeout(() => process.exit(130), 200);
    });
  const held = holders && { holders, onLost: (fn: () => void) => void (lostHolder = fn), onOpenHere: (fn: (f: object) => void) => void (openHere = fn) };
  let outcomeWatch: ReturnType<typeof setInterval> | undefined;
  let agentsTimer: ReturnType<typeof setInterval> | undefined;
  let agentsFull: ReturnType<typeof setInterval> | undefined;
  // D363: agent_setup from the home: install, sign in, a pasted code, cancel, look again.
  const onSetup = async (f: any, up: (x: object) => void) => {
    const a = f.args ?? {};
    // D366: Nowledge Mem here: put its command line in, or sign it in (the link goes to nmem only).
    if (f.op === "mem_setup") {
      if (a.action === "install") mem.install();
      else if (a.action === "connect") mem.connect(typeof a.link === "string" && a.link ? a.link : undefined);
      else if (a.action === "look") void mem.look(); // D375: 再看一次 on its Mem row
      else return up({ t: "res", id: f.id, ok: false, error: `unknown action ${a.action}` });
      return up({ t: "res", id: f.id, ok: true, result: { ok: true } });
    }
    const hs: string[] = Array.isArray(a.harnesses) ? a.harnesses.filter((x: unknown) => typeof x === "string") : [];
    const h = typeof a.harness === "string" ? a.harness : "";
    if (a.action === "install") setup.install(hs);
    else if (a.action === "login") setup.login(h);
    else if (a.action === "code") setup.code(h, String(a.code ?? ""));
    else if (a.action === "cancel") setup.cancel(h);
    else if (a.action === "logout") setup.logout(h);
    else if (a.action === "look") {
      await startAgentPath(dataDir);
      await reprobe().catch(() => {});
      void mem.look(); // D366: its card opened: where Mem stands there now
    } else return up({ t: "res", id: f.id, ok: false, error: `unknown action ${a.action}` });
    up({ t: "res", id: f.id, ok: true, result: { ok: true } });
  };
  // D1300: an update whose home was away is decided once it answers: by the helper that waits, or by a new one.
  const undecided = setInterval(() => void decideLater(realSys, dataDir, pkg.version).catch(() => {}), LOOK_AGAIN_MS);
  (undecided as any).unref?.();
  const code = await stayConnected(s, hello, t, style, makeHost, linkStore, held, updater, agentUpdater, file, onSetup, () => {
    // Reached the main: a restart after an update is healthy now (update.ts waitWelcome, docker/keep.py).
    clearInterval(undecided);
    writeAlive(dataDir, pkg.version);
    // D690 (#280): if the Windows helper was cut off with the old instance, this process is the
    // proof the update took; say it before the hello does.
    selfReportAfterRestart(dataDir, pkg.version);
    outcomeOnWelcome(dataDir, hello, pkg.version, sendUp);
    // The helper writes the outcome only after it saw alive.json, so after this hello: look for
    // it a while longer and send it up when it comes (D167).
    if (!outcomeWatch) {
      const end = Date.now() + 10 * 60_000;
      outcomeWatch = setInterval(() => {
        const f = lastOutcome(dataDir, { markReported: true, version: pkg.version });
        if (f) sendUp(f);
        if (f || Date.now() > end) clearInterval(outcomeWatch);
      }, 3000);
      (outcomeWatch as any).unref?.();
    }
    // 上网 may have changed while it was away (Claude in Chrome connected, Chrome installed).
    void browse.abilities().then((abilities) => sendUp({ t: "abilities", abilities }));
    // D366: and where Nowledge Mem stands here (Mem's own doctor; a sign-in may have changed).
    void mem.look();
    // D377: and which of the person's agents wrote here since (file times alone).
    sendUp({ t: "records", records: ((hello as { records?: unknown }).records = records.view()) });
    // D809: and the conversations handed to Ducter here (one may have closed while it was away).
    handovers.look(true);
    handovers.start();
    // The AI agents too: the hello was probed when this worker started, and an agent updated
    // since (by Ducter before a reconnect, or by hand) must not be offered again at its old
    // version (that update then "fails" with nothing newer). Fresh on every welcome, and every
    // 30 min while connected.
    // D363: and within seconds of a change made by hand: a cheap look (where each agent's command
    // is, when its sign-in files changed; no process started) every 5 s, a real probe when it moved.
    const agents = () => void reprobe().catch(() => {});
    agents();
    let seen = "";
    const look = () => agentSignature({ dataDir, which: (c) => whichNow(c) });
    agentsTimer ??= setInterval(() => {
      if (setup.busy()) return; // its own probe follows each step
      widenAgentPath({ dataDir });
      const now = look();
      if (seen && now !== seen) agents();
      seen = now;
    }, 5000);
    (agentsTimer as any).unref?.();
    agentsFull ??= setInterval(agents, 30 * 60_000);
    (agentsFull as any).unref?.();
  });
  clearInterval(undecided);
  return refusedExit(code, process.env);
}

/**
 * D155: under launchd (a Mac's LaunchAgent restarts only an exit that isn't clean) a worker the
 * main refused exits 0, so it isn't started again every few seconds; systemd keeps exit 3
 * (RestartPreventExitStatus).
 */
export function refusedExit(code: number, env: Record<string, string | undefined>): number {
  // D684 (#270): the Windows task (and the Run key's loop) also restarts a non-zero exit, so a
  // refused worker exits 0 there too; systemd keeps exit 3 (RestartPreventExitStatus).
  return code === EXIT_REFUSED && (env.DUCTER_SUPERVISOR === "launchd" || env.DUCTER_SUPERVISOR === "task" || env.DUCTER_SUPERVISOR === "run") ? 0 : code;
}

/** D293: the way to dial now: the best way that proves it is the home, else the one in use. */
export async function pickWay(s: Pick<WorkerSaved, "url" | "ways" | "fp">, probe?: (url: string) => Promise<boolean>): Promise<string> {
  if (!s.fp || !s.ways?.length) return s.url;
  const ways = s.ways.some((w) => normalizeBase(w.url) === normalizeBase(s.url)) ? s.ways : [...s.ways, { kind: "domain" as const, url: s.url }];
  return (await race(ways, { probe: probe ?? proveHome(s.fp), sleep: (ms) => Bun.sleep(ms) })) ?? s.url;
}

/**
 * One outbound socket, reconnecting with backoff; exits only when the main refuses this worker.
 * D293: one host across sockets (its sessions held for the grace after a drop), a ping deadline,
 * a redial at once after the computer slept, and the best way to the home re-checked every 30 s.
 */
async function stayConnected(
  s: WorkerSaved,
  hello: Record<string, unknown>,
  t: T,
  style: Style,
  makeHost: (send: (f: object) => void) => runnerMod.WorkerHost,
  linkStore: LinkStore,
  own: { holders: runnerMod.Holders; onLost(fn: () => void): void; onOpenHere(fn: (f: object) => void): void } | undefined,
  updater: WorkerUpdater | undefined,
  agentUpdater: ReturnType<typeof createWorkerAgentUpdater> | undefined,
  file: string,
  onSetup?: (f: any, up: (x: object) => void) => Promise<void>,
  onWelcome?: () => void,
): Promise<number> {
  let backoff = 1000;
  let announced = false;
  // D994: one line when the link goes, one when it is back (research/316).
  const outage = createOutage({
    clock: realClock,
    down: (cause, upFor) => console.log(style.dim(t("worker.down", { url: s.url, cause, up: upFor ?? "-" }))),
    back: (after, tries, cause) => console.log(style.dim(t("worker.back", { url: s.url, after, tries, cause }))),
  });
  let current: WebSocket | undefined;
  const hold = createHold({ clock: realClock, expire: () => host.closeAll() });
  // Nobody to report to past the grace: stop the sessions; the main resumes them by id when we're back.
  // D1100: a home that numbers sessions gets them from the journal, however long it was away; the
  // hold above stays for a home from before it, and for Ducter's own browser driven from the home.
  let numbered = false;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const link = runnerMod.createSessionLink({ store: linkStore, overflow: (key) => void host.closeOne(key), log: (line) => console.log(style.dim(line)) });
  const ofSession = (f: object) => ["ev", "end", "perm"].includes((f as { t?: string }).t ?? "");
  const host = makeHost((f) => (numbered && (ofSession(f) || typeof (f as { id?: unknown }).id === "string") ? link.say(f) : hold.send(f)));
  const holders = own?.holders;
  /** A session this process has itself (opened before there was a holder, or when none could be had). */
  const mine = (key: unknown) => host.held().includes(String(key)) || linkStore.journal.last(String(key)) > 0;
  own?.onLost(() => current?.close(4000, "the sessions' process ended"));
  if (holders) runnerMod.countHeld(host, holders);
  const keeper = createKeeper({ ways: () => s.ways ?? [], current: () => s.url, probe: (u) => (s.fp ? proveHome(s.fp)(u) : Promise.resolve(false)) });
  let keepTimer: ReturnType<typeof setInterval> | undefined;
  const persist = () => {
    try {
      save(file, s);
    } catch {}
  };
  for (;;) {
    // D293: the best way that proves it is the home (only with a pinned key and more than one way).
    const url = await pickWay(s);
    if (url !== s.url) (s.url = url), persist();
    let switching = false;
    let replaced = false;
    // Why this side closed the socket, when it did (the pinger's verdict, or another way to the home).
    let ours: string | undefined;
    const outcome = await new Promise<"closed" | "refused" | "app">((resolve) => {
      const ws = new WebSocket(`${wsBase(s.url)}/worker`, { headers: { authorization: `Bearer ${s.token}` } } as any);
      current = ws;
      // D994: a dial that never opens is given up after DIAL_MS (it closes; the loop dials again).
      const opened = dialDeadline({
        clock: realClock,
        giveUp: () => {
          ours = "the dial didn't open in 30 s";
          try {
            ws.close();
          } catch {}
        },
      });
      // D1175: a big frame goes in parts, so a file on a slow uplink never holds the pings back.
      const out = createPartSender((text) => void (ws.readyState === WebSocket.OPEN && ws.send(text)));
      const joiner = createPartJoiner((f) => void (ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(f))));
      const up = (x: object) => out.say(x);
      const pinger = createPinger({
        clock: realClock,
        // D538: the computer's own look rides on the heartbeat (an older home ignores it).
        ping: () => up({ t: "ping", ...(hello.resources ? { res: hello.resources } : {}) }),
        // A half-open socket after a network change, or a wake from sleep: drop it and dial again.
        kill: (why) => {
          if (why === "woke") backoff = 1000;
          ours = why === "woke" ? "this computer slept past the home's 45 s" : "no answer from the home for 45 s";
          try {
            ws.close(4000, why);
          } catch {}
        },
        // A tick late by less than the home's dead time: kept, and said (the evidence a busy computer leaves).
        stalled: (late) => console.log(style.dim(t("worker.stalled", { s: Math.round(late / 1000) }))),
      });
      ws.onopen = () => {
        opened();
        ws.send(JSON.stringify({ ...hello, link: runnerMod.LINK, life: true, parts: PARTS, held: [...new Set([...link.held(hold.held(host.held())), ...(holders?.held() ?? [])])] }));
        pinger.start();
      };
      ws.onmessage = (m) => {
        pinger.heard();
        let f = JSON.parse(String(m.data));
        if (f.t === "part_got") return out.got(f);
        const part = joiner.take(f);
        if (part.part) {
          if (!part.whole) return;
          f = JSON.parse(part.whole);
        }
        if (holders?.heard(f) || link.heard(f)) return;
        // D1100 phase 2: a request about a session goes to the process that has it, under its own ledger.
        if (f.t === "req" && numbered && holders && !mine(f.args?.key) && holders.request(f)) return;
        // D1100: any request goes through the ledger, whoever does it, and answers through it.
        if (f.t === "req" && numbered) return void link.request(f, async (r) => serve(r, (x) => link.say(x)));
        if (f.t === "req") return serve(f, up);
        // D293: the home's ways changed (a domain added, the tunnel turned off).
        if (f.t === "ways" && Array.isArray(f.ways)) return void ((s.ways = f.ways), persist());
        if (f.t === "welcome") return welcome(f);
      };
      const serve = (f: any, up: (x: object) => void): void | Promise<void> => {
        // D148: the update op runs beside the host; it reports over whichever socket is up.
        if (f.t === "req" && f.op === "update" && updater) return void updater.handle(f, up, { ...host, keptTurning: () => holders?.sessions().filter((x) => x.busy).length ?? 0 });
        // D156: updating one of this machine's AI agents, the same way.
        if (f.t === "req" && f.op === "agent_update" && agentUpdater) return void agentUpdater.handle(f, up, host);
        // D362: 停止 on one of them (a slow download).
        if (f.t === "req" && f.op === "agent_update_stop" && agentUpdater) return void agentUpdater.stop(f, up);
        // D363: putting an agent here, signing it in, looking again.
        // D366: Nowledge Mem on this computer for tasks (its command line, its sign-in), the same way.
        if (f.t === "req" && (f.op === "agent_setup" || f.op === "mem_setup") && onSetup) return void onSetup(f, up).catch((e) => up({ t: "res", id: f.id, ok: false, error: String(e) }));
        return host.handle(f);
      };
      const welcome = (f: any) => {
        out.able(f.parts === PARTS);
        backoff = 1000;
        outage.up();
        if (Array.isArray(f.ways)) s.ways = f.ways;
        if (!s.fp && typeof f.fp === "string") s.fp = f.fp;
        if (Array.isArray(f.ways) || f.fp) persist();
        numbered = f.link === runnerMod.LINK;
        clearTimeout(idleTimer);
        idleTimer = undefined;
        if (numbered) link.up(up), holders?.up(up), own?.onOpenHere((r) => void link.request(r as { t: string }, async (q) => serve(q, (x) => link.say(x))));
        hold.up(up);
        updater?.attach(up);
        agentUpdater?.attach(up);
        onWelcome?.();
        if (!announced) console.log(`  ${style.ok("●")} ${t("worker.connected", { url: s.url, name: s.name })}`);
        announced = true;
        clearInterval(keepTimer);
        keepTimer = setInterval(async () => {
          const next = await keeper.tick().catch(() => undefined);
          if (!next || current !== ws || normalizeBase(next) === normalizeBase(s.url)) return;
          console.log(style.dim(t("worker.moved", { url: next })));
          s.url = next;
          persist();
          switching = true;
          ours = "moving to another way to the home";
          ws.close(4000, "another way");
        }, 30_000);
        (keepTimer as any).unref?.();
      };
      ws.onclose = async (e: { code?: number; reason?: string }) => {
        out.stop();
        pinger.stop();
        opened();
        replaced = wasReplaced(e, ours);
        outage.closed(closeCause(e, ours));
        clearInterval(keepTimer);
        // D293: the sessions wait for the grace; past it, they close (the hold's expire).
        link.down();
        holders?.down();
        if (!numbered) hold.down(host.sessions());
        else {
          hold.down(0);
          // Work in hand runs on until it is done; what does nothing closes when the home stays away.
          idleTimer ??= setInterval(() => (void host.closeIdle(), holders?.idle()), runnerMod.IDLE_AWAY_MS);
          (idleTimer as any).unref?.();
        }
        if (switching) return resolve("closed");
        // Was it the gate? A GET with the token answers 401 when the token is gone.
        try {
          const r = await fetch(`${s.url}/worker`, { headers: { authorization: `Bearer ${s.token}` }, signal: AbortSignal.timeout(5000) });
          if (r.status === 401) return resolve("refused");
          // Joined as an app (a Ducter older than D83 ignores role): it can't do tasks with this token.
          if (r.status === 403) return resolve("app");
        } catch {}
        resolve("closed");
      };
    });
    if (outcome === "app" || outcome === "refused") {
      holders?.stop();
      await host.closeAll();
      console.log(t(outcome === "app" ? "worker.asApp" : "worker.refused", { url: s.url }));
      return EXIT_REFUSED;
    }
    if (switching) continue;
    if (replaced) {
      console.log(style.dim(t("worker.standby", { url: s.url })));
      await standBy({
        live: async () => liveOf(await fetch(`${s.url}/worker`, { headers: { authorization: `Bearer ${s.token}` }, signal: AbortSignal.timeout(5000) })),
        sleep: (ms) => Bun.sleep(ms),
      });
    }
    // D994: no line per retry (the outage said it once); the wait is jittered.
    await Bun.sleep(jittered(backoff));
    backoff = Math.min(backoff * 2, 30_000);
  }
}
