// The HarnessPort that puts a person's own ACP agent (a plugin, kind `agent`) beside the built-in
// harnesses (issue #343, supersedes D749). Everything a task already needs — the brief, the Log,
// reports, Go/Hold, On hand — is untouched: a plugin agent's session is a HarnessSession like any
// other. The dispatch is here so `createRunner` keeps one port: a harness id with a plugin agent
// record is launched through packages/runner/src/acp.ts; everything else is OAR.
import type { HarnessPort, SessionSpec } from "@ducter/protocol/src/internal.ts";
import type { AgentEntry, AgentLaunch } from "@ducter/core/src/plugins/agent.ts";
import { markSlowStart } from "@ducter/protocol/src/start-again.ts";
import { acpStart, type AcpSession } from "./acp.ts";

/** What the composite port needs from the plugin runtime (packages/core/src/plugins/agent.ts). */
export interface AcpAgentsPort {
  list(): AgentEntry[];
  get(id: string): AgentEntry | undefined;
  launch(id: string): AgentLaunch | { error: { code: string; message: string } };
}

/** A Ducter MCP entry as the ACP session can carry it (only the HTTP transport the agent says it takes). */
function httpMcp(spec: SessionSpec): { name: string; url: string; headers?: Record<string, string> }[] {
  return spec.mcp.flatMap((m) => ("url" in m && m.url ? [{ name: m.name, url: m.url, ...(m.headers && Object.keys(m.headers).length ? { headers: { ...m.headers } } : {}) }] : []));
}

/**
 * The composite: OAR for every built-in harness, Ducter's own ACP client for a plugin agent.
 * The agent's own consent, hash, host range and secrets were checked before this call; a
 * refusal comes back as a plain sentence so the task says why it never started.
 */
export function compositeHarnessPort(oar: HarnessPort, agents: AcpAgentsPort): HarnessPort {
  return {
    async start(spec) {
      if (!agents.get(spec.harness)) return oar.start(spec);
      const launch = agents.launch(spec.harness);
      if ("error" in launch) throw new Error(`${launch.error.message} (${launch.error.code})`);
      const mcp = httpMcp(spec).filter((m) => launch.mcp.includes(m.name));
      const instructions = [spec.systemPrompt, spec.appendSystemPrompt].filter(Boolean).join("\n\n");
      // `bun` means Ducter's own Bun (the importer sandbox's rule); any other name is found on the
      // fixed PATH the agent's env carries.
      const command = launch.command === "bun" ? process.execPath : launch.command;
      const session = await acpStart({
        command,
        args: launch.args,
        cwd: launch.cwd === "plugin" ? launch.dir : spec.cwd,
        prefer: launch.acp.prefer,
        fallback: launch.acp.fallback,
        env: launch.values,
        mcp,
        pluginName: launch.name.en,
        ...(instructions ? { instructions } : {}),
        ...(spec.resumeSessionId ? { resumeSessionId: spec.resumeSessionId } : {}),
      }).catch((err) => Promise.reject(markSlowStart(err)));
      return session as AcpSession;
    },
    async available() {
      const builtins = await oar.available();
      const extra = agents.list().map((a) => ({
        harness: a.id,
        installed: true,
        loggedIn: !!a.grant && !a.problem,
        name: a.name.en,
        acp: true as const,
      }));
      return [...builtins, ...extra];
    },
    models(harness) {
      if (agents.get(harness)) return Promise.resolve(undefined);
      return oar.models?.(harness) ?? Promise.resolve(undefined);
    },
    accountUsage(harness) {
      if (agents.get(harness)) return Promise.resolve({ why: "unsupported" as const });
      return oar.accountUsage?.(harness) ?? Promise.resolve({ why: "unsupported" as const });
    },
    inventory(harness, kind, cwd) {
      if (agents.get(harness)) return Promise.resolve(undefined);
      return oar.inventory?.(harness, kind, cwd) ?? Promise.resolve(undefined);
    },
  };
}