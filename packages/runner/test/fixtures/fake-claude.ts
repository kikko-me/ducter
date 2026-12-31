#!/usr/bin/env bun
// A fake `claude` for the open's readbacks (stream-json control requests on stdin). On a
// resume it holds every answer for FAKE_CLAUDE_RESUME_DELAY_MS first, as a real claude does
// while it loads a long session (2026-12-02: 68 MB, past OAR's 30 s readback). A fresh open
// holds them for FAKE_CLAUDE_FRESH_DELAY_MS (default none). FAKE_CLAUDE_SLOW_ONLY names the one
// readback held instead of all. Never a model: a turn gets one line, "/compact" a
// boundary's frame, "COMPACT MIDWAY" one with calls on both sides of it.
const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);
const resume = flag("--resume");
const sessionId = flag("--session-id") ?? resume ?? "";
const ei = args.indexOf("--effort");
const effort = ei >= 0 ? args[ei + 1] : undefined;
const delay = Number((resume ? process.env.FAKE_CLAUDE_RESUME_DELAY_MS : process.env.FAKE_CLAUDE_FRESH_DELAY_MS) ?? 0);
const opened = Date.now();

const out = (o: unknown) => process.stdout.write(`${JSON.stringify(o)}\n`);
const answer = async (id: string, subtype: string) => {
  const wait = opened + delay - Date.now();
  const only = process.env.FAKE_CLAUDE_SLOW_ONLY;
  if (only === subtype) await Bun.sleep(delay);
  else if (!only && wait > 0) await Bun.sleep(wait);
  const response: Record<string, unknown> =
    subtype === "get_settings"
      ? { applied: { effort: effort ?? null, model: "claude-test" } }
      : subtype === "get_status"
        ? { sections: [{ rows: [{ label: "Session ID", value: sessionId }] }] }
        : subtype === "get_usage"
          ? { session: { model_usage: {} } }
          : { account: {}, commands: [], models: [] };
  out({ type: "control_response", response: { subtype: "success", request_id: id, response } });
};

let turns = 0;
let buf = "";
for await (const chunk of Bun.stdin.stream()) {
  buf += new TextDecoder().decode(chunk);
  let nl: number;
  while ((nl = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    const m = JSON.parse(line) as { type?: string; request_id?: string; request?: { subtype?: string }; message?: { content?: unknown } };
    if (m.type === "control_request" && m.request_id) void answer(m.request_id, m.request?.subtype ?? "");
    else if (m.type === "user") {
      out({ type: "system", subtype: "init", session_id: sessionId, model: "claude-test", tools: [], mcp_servers: [] });
      const said = JSON.stringify(m.message?.content ?? "");
      let last = 1;
      let id = 0;
      const say = (tokens: number, extra: object = {}) =>
        out({ type: "assistant", session_id: sessionId, message: { id: `m${++turns}-${id++}`, role: "assistant", model: "claude-test", content: [{ type: "text", text: "ok" }], usage: { input_tokens: tokens && 2, cache_read_input_tokens: tokens && tokens - 2, cache_creation_input_tokens: 0, output_tokens: 1 } }, ...extra });
      const boundary = () => out({ type: "system", subtype: "compact_boundary", session_id: sessionId, compact_metadata: { trigger: said.includes("/compact") ? "manual" : "auto", pre_tokens: 158_204, post_tokens: 31_877 } });
      if (said.includes("/compact")) {
        boundary();
        last = 0; // the turn that compacts makes no call after it
      } else if (said.includes("COMPACT MIDWAY")) {
        // An automatic one inside a long turn: a subagent's words, a message with no usage, then the main agent's calls.
        say(157_000);
        boundary();
        say(9_000, { parent_tool_use_id: "toolu_sub" });
        say(0);
        say(75_000);
        say((last = 148_000));
      } else {
        say(20_000);
        say((last = 23_000));
      }
      out({ type: "result", subtype: "success", session_id: sessionId, is_error: false, result: "ok", usage: { input_tokens: last && 2, cache_read_input_tokens: last && last - 2, cache_creation_input_tokens: 0, output_tokens: 1 }, modelUsage: { "claude-test": { inputTokens: last, outputTokens: 1, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, contextWindow: 200_000 } } });
    }
  }
}
