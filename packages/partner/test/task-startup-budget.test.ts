// D907: what Ducter itself adds to every task's starting context, per harness, has a
// ceiling (D917: on every agent a task runs on, with the Mem context Ducter reads itself), as the partner's tool list has (tool-budget.test.ts). A task's window is for its work: the
// brief Ducter appends to the harness's system prompt, the task tools it lists, and the first turn's
// memory block sit in every task's prefix, so growing them costs every task. Growing is fine; doing it
// without noticing is what this stops. Each ceiling is today's size + ~10%; it moves only with a
// reason written next to it. `bun scripts/task-context.ts` prints the table design/focus-window.md
// carries (its "What Ducter adds to a task's start" section).
import { expect, test } from "bun:test";
import { HARNESSES, measure, type Harness } from "./startup-context.ts";

/** Characters (estimated tokens ≈ chars / 4, a CJK character one). */
type Ceiling = { instructions: number; tools: number; firstTurn: number; memContext: number; total: number };
/** The brief and tool list every agent shares (D907), the first turn's memory block, no Mem context of Ducter's. */
// D1021: + bring_files (0.83K tools) and the brief's lines on it and on an Auto's method page (~0.4K):
// files from another of the person's computers on one Go, never ssh or a path asked of them.
// D1010: + report_to_main sections (0.11K tools) and the brief's line on when and how (#675).
// D1077: + a question's form (0.34K tools: four field kinds, named and typed for Gemini) and its brief line, so a task asks a few settings as one card (#675).
// D1175: + pass_on (0.8K tools) and its brief line (0.3K).
// D1198: + whose words are whose (0.2K): the user's own words and the partner's note never read as one.
// D1202: + put_in_folder (0.6K tools) and its brief line (0.2K).
// D1253: + wait_cancel (0.2K tools): a task ends a check of its own that can no longer come true.
// D1266: + where a task with no folder works, and that work about one repository never lands in another (0.4K).
const SHARED: Ceiling = { instructions: 12_550, tools: 17_500, firstTurn: 1_950, memContext: 1, total: 31_800 };
/** D917: D417's Mem context bundle at its cap (CONTEXT_MAX 32,000 + its wrapper: 32.18K), and the brief's line saying so (0.26K). */
const MEM_STEPS: Ceiling = { instructions: 12_800, tools: 17_500, firstTurn: 1_950, memContext: 33_000, total: 64_100 };
const CEILING: Record<Harness, Ceiling> = {
  // D907: 10.30K instructions, 13.22K tools, 1.78K first turn, 25.30K in all (2026-12-08,
  // after the brief's `show` bullet left what report_to_main.show already says to the tool, -0.32K; 10.62K before)
  "claude-code": SHARED,
  // the same, plus Codex's Computer Use rules (codexComputerBrief, 0.70K): 11.00K instructions, 25.99K in all
  codex: { ...SHARED, instructions: 13_250, total: 32_500 },
  // the same as Claude Code (pi's project files are the person's own, not counted)
  pi: SHARED,
  // D917 (2026-12-08): the same brief on every other agent, riding where its runtime
  // takes it (the table's "They ride in": DeepSeek Harness, Devin, Cursor and Dim on the first message)
  "deepseek-harness": SHARED,
  devin: SHARED,
  kimi: SHARED,
  opencode: SHARED,
  dim: SHARED,
  bub: SHARED, // D996: a community agent like Dim, the brief on its first message
  grok: SHARED, // D1299: appended natively on a new session, its MCP native HTTP
  // 10.56K instructions (with the memSteps line), 32.18K Mem context at its cap, 57.74K in all
  antigravity: MEM_STEPS,
  cursor: MEM_STEPS,
};

/** Sections only some tasks get (harness-independent); each its own ceiling. */
const OPTIONAL_CEILING: Record<string, number> = {
  "memory section (Ducter's own memory)": 1_000, // 0.89K
  "memory section (Mem plugin)": 1_200, // 1.07K: D923 adds one line telling a task to look in Mem's library before remaking a file, and never to save there itself
  "Mem context bundle note (memSteps)": 300, // 0.26K
  "goes (one kept go, pr_open)": 1_100, // 0.98K
  "untrusted (one source)": 1150, // 1.03K; D1004: later_pushes, only for a task from untrusted content
  "agents (Bridge relayed): brief section": 1_850, // 1.67K
  "agents (Bridge relayed): agent_message tool": 1_000, // 0.90K
  "doc (a document to send)": 2_100, // 1.90K
  phone: 6_050, // 5.49K
  "apps (Use the computer)": 2_200, // 1.99K
  "a picture, not the user's turn (phone or apps)": 800, // 0.69K
  "frugal (free key)": 600, // 0.53K
};

test("what Ducter adds to a task's start stays under its ceiling, per harness and per section", async () => {
  const m = await measure();
  const over: string[] = [];
  const k = (n: number) => `${(n / 1000).toFixed(2)}K`;
  for (const h of HARNESSES)
    for (const part of ["instructions", "tools", "firstTurn", "memContext", "total"] as const) {
      const got = m.harness[h][part];
      if (got.chars >= CEILING[h][part]) over.push(`${h} ${part}: ${k(got.chars)} chars (≈${k(got.tokens)} tokens), ceiling ${k(CEILING[h][part])}`);
    }
  for (const [name, got] of Object.entries(m.optional)) {
    const cap = OPTIONAL_CEILING[name];
    if (cap === undefined) over.push(`${name}: a new section with no ceiling yet (${k(got.chars)} chars); add one to OPTIONAL_CEILING`);
    else if (got.chars >= cap) over.push(`${name}: ${k(got.chars)} chars (≈${k(got.tokens)} tokens), ceiling ${k(cap)}`);
  }
  if (over.length)
    throw new Error(
      `What Ducter adds to every task's starting context grew past its ceiling:\n  ${over.join("\n  ")}\n` +
        `Each task tool's size: ${m.toolSizes.join(", ")}.\n` +
        "Trim what grew, or raise the ceiling in packages/partner/test/task-startup-budget.test.ts with the reason next to it, " +
        "and update the table in design/focus-window.md (bun scripts/task-context.ts prints it).",
    );
  expect(Object.keys(OPTIONAL_CEILING).sort()).toEqual(Object.keys(m.optional).sort());
}, 60_000); // two cores with a partner each (~11 s here)
