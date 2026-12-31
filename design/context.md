# Main AI Context: Log, Projection, Resume, Working Set

> Design note for principles 1, 2, 4, 5 · Evidence: `research/03`, `11`, `12`, `13`.
> Memory (digest, window, recall) lives in `memory.md`.
> Animated walkthrough of this note (the loop, the re-cut, the cache, what's next): [`context-loop.html`](context-loop.html),
> one file; every number and status sits in its `FACTS` block.

## Log contents (principle 1)

- **Channel events**: user messages, main AI messages, job/window lifecycle, typed reports,
  folds, superseding edits, intents, waiter firings. Every event carries its origin.
- **Threads**: OAR's normalized event stream for each Focus Window, mirrored by the runner so
  a thread stays readable while its machine sleeps. Raw harness logs are never mirrored.
  - Text and tool-call metadata go in inline.
  - A tool output over the threshold goes in as a preview in the Log, plus a compressed,
    content-addressed blob in R2/S3/disk. A repeated read is stored once.
  - Retention follows the window: once a window is archived its blobs age out. Text and
    conclusions are kept forever. The harness's own log on its machine is the last-resort
    source.
  - Each window has a storage budget; going over raises a warning.
- **The user's own words to a task** (D340): a thread's `task_event` with role user and from user
  is the person typing into the task's own box (D325). The partner reads threads only through
  reports, so each report it sees (a trigger, or a line in the conversation so far) carries
  those words since that task's previous report, the latest four, clipped, as `the user told it
  directly: "…"`. They are the person's own ask: the partner never calls them unrequested,
  undoes them, steers against them or offers to delete them (research/124 F1).
- **Main AI's own reads**: logged and marked foldable, so they never reach digests.
- **Write coalescing**: events are batched before they are written. The Cloudflare free tier
  allows ~100k rows/day.

## Projection layers (principle 2)

| Layer | Content | Changes |
|---|---|---|
| L0 | harness base + the Ducter tool server | per release; never while the cache is live |
| L1 | stable identity sections from Mem | only at cut points |
| L2 | spine (see `memory.md`) | append-only between cuts |
| L3 | bounded excerpt | ephemeral, rare |
| L4 | this turn's deltas: new events, recall, time; Working Memory and status when they change | every turn |

- The spine is rendered as a few large blocks. Cache lookback counts blocks, VERIFIED: the API
  checks at most 20 positions back from each cache breakpoint (a run of `tool_use` or of
  `tool_result` blocks counts as one), and an entry written further back is not found
  ([Anthropic, prompt caching, "How automatic prefix checking works"](https://platform.claude.com/docs/en/build-with-claude/prompt-caching),
  read 2026-12-02). Claude Code puts its breakpoint only on the system blocks and the last
  message, so in [13] a fold 4 pairs deep hit and a fold 15 pairs deep (about 30 positions)
  missed and rewrote the prefix. Fold shallow, or treat a deep fold as a re-cut.
- Harness-injected volatile context (cwd, date, account) is pinned where possible, using one
  fixed working directory per persona. The date rollover counts as a natural cut. Determinism
  covers the bytes Ducter controls.

## Resume vs. re-cut (principle 4)

*As built: a heuristic, not the expected-cost model below.* A session within its harness's own
cache TTL counts as warm and is kept (or resumed by id after a restart); a colder one starts
fresh from the projection; a warm one past its limit (120K, more after a large start: D1269) re-cuts (the size is the harness's own count,
with the estimate as the fallback; "as built" below). The TTL follows the harness and the
sign-in (D733): Claude Code 5 minutes on an API key, 1 hour on a subscription, 1 hour on an
API key when the harness asks for it, Codex thread-cached, 55 minutes when unknown. P(warm) from
cache signals and the cost comparison are not built in the turn path; the cost rule below is
replayed offline from the Log (D766, "The re-cut replay").

A rebuild must land well under the re-cut, or every turn re-cuts (D1024, D1262: 414 of 419 live
re-cuts came one turn after the last). **One room for the whole start** (`start-size.ts`): half of
what the limit (or the window, if smaller) leaves after the persona and the tools. Our estimate is
turned into the model's own tokens by a ratio learned from what each agent and model reported for
its last starts: the middle of the last five, so one odd turn moves nothing, and never from a turn with
output its agent may have cut (1.5 before it knows). **Never left out, whatever they take:** the person's
own words (`memory.md`), the open items something shows to be going on, the lines a rule was kept from,
the tasks under way. The rest gives way in this order: the oldest digests (to heading and topics, to a
heading, to one line of their range and ids; at most a fifth of the limit), then taps on a finished
task's questions, then the older decisions and items nothing shows to be open, last the oldest lines of the
window (never under 6K). What is left out is said with its count and how to find it. **No loop:** a session
over its limit within six turns of being made is cut once with a quarter less, once with half as much, and
is then left to its harness's own compaction until a turn ends under the limit, or for twelve turns; each
says one log line. A fresh
session's first turn waits for Ducter's own tools to connect (Codex starts them in the
background and leaves a server still starting out of that turn).

The design:

- Estimate P(warm) from the last request time, the TTL, and harness signals (Claude Code
  statusline `prompt_cache.warm` / `expires_at`).
- Choose by expected cost: resume, where only the delta is paid on a hit, against re-cut,
  which writes the rebuilt prefix. When P(warm) is unknown, use the time-based estimate rather
  than a fixed "resume" default ([12]: resuming loses once history ≥2× the rebuild unless
  P(warm) ≥ 78–95%).
- On prefix caches, re-cut even while warm once history is several times the rebuild size
  (~3× pays back in 1–5 turns) and L0–L1 are byte-identical.
- On thread caches (Codex), warmth lives in the thread, so prefer continuing it. A re-cut
  there costs the whole prefix.
- Tools, model, effort, and thinking settings change only at a cut.
- A re-cut reads as an ongoing conversation: background blocks, then the real message. It
  never carries a reset notice. Raft found such a notice made 13 of 13 sessions open by
  rebuilding state.

### Session size and re-cut: as built

- **Size.** The live context is the harness's own count after each turn: OAR's context
  reading, which is the last request's input + cache read + cache write on Claude Code and
  `last.totalTokens` on Codex. Codex builds with no `last` report only a running total, so
  that figure is not used. Between turns, and on a harness that reports nothing, a character
  estimate adds what went in and came out. The estimate misses the system prompt, tool schemas,
  tool inputs and thinking: a one-line hello measured 41K on Claude Code (haiku, the partner's
  prompt and tools) and 19K on Codex. The size is kept in `partner/state.json`, so a resumed
  session keeps it; a fresh one starts at zero.
- **The limit follows the start (D1269).** A session is cut past 120K, or 55K after what it began with where that is
  more, never past 140K (the most it was measured at) or 80% of the agent's window (the window it says it has, when smaller than ours). 55K is about fifteen turns at
  the 3.6K a turn takes on a busy home. A limit the person set is always the limit (`cutLimit`, `start-size.ts`).
- **Re-cut.** Between turns, a warm session past its limit is dropped and a fresh one starts from
  the projection. The fresh one doesn't wait for the old one's process, which can start nothing new
  from that moment: its calls are refused and its words not read; one already under way still finishes (D1281). A restart that would resume a
  session already past it starts fresh instead. With no digest (`DUCTER_DIGEST=off`, or a writer that is behind or failing), it
  re-cuts all the same. The spine's view gives the verbatim window and names the lines before
  it as not shown, with how to read them. With digests off, it gives the last 40 lines and the
  same pointer.
- **The person's own words cross the cut (D733).** The fresh seed carries
  `<your_words>` after `<earlier_conversation>` and before `<open_items>`: every `user_msg`
  before the verbatim window, verbatim and oldest first, each with its `#seq`, built by code
  from the Log (forwarded thread text, media-only messages and Bridge messages are not the
  person's own words; secrets are redacted). A line over 800 characters keeps its first 600
  and its last 200, with a `log_read #seq` pointer where the middle is cut (D762, D768: the
  person's own words around a paste or a long note sit at its two ends). The block is capped at
  about 16K tokens, half the seed's window budget (`Settings.windows.partner.yourWords`, env
  `DUCTER_PARTNER_YOUR_WORDS`; 0 turns it off, as `DUCTER_YOUR_WORDS=off` still does). Past the
  cap the older long lines are made shorter, never left out, and none of the block carries a key (D1262;
  how, and what stays word for word: `memory.md`). It costs tokens only at a cut, never in a
  warm turn.
- **The trimmed window (D762, an experiment, off).** `Settings.windows.partner.trimReplies`
  (env `DUCTER_PARTNER_TRIM_REPLIES=1`) keeps the person's lines in the seed's verbatim window
  whole and cuts the partner's and agents' replies over about 50 tokens to their first sentence
  with a `log_read #seq` pointer, filling the window's same token budget further back. It stays
  off: the rules eval measured no gain over `<your_words>` alone (rules kept 32/36 against
  33/36; without the block 14/36), and the memory eval was even (D762).
- **A small window (D135).** The partner runs on a 200K window with a standard-window model,
  never a 1M variant, and its harness's own compactor is capped at that window, so Ducter's
  re-cut always comes first. Values come from `Settings.windows` (settings.json, env
  `DUCTER_PARTNER_WINDOW` / `_RECUT_AT` / `_COMPACT_AT`); the per-harness knobs come from
  `packages/protocol/src/harness-facts.ts` (readable twin: `design/harnesses.md`):
  - Claude Code (2.1.319): `CLAUDE_CODE_DISABLE_1M_CONTEXT=1` (without it every model name,
    alias or full id, got a 1M window on a Max account; with it, 200K: VERIFIED live),
    `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000` (its own point is then 167K), the alias passed as
    its concrete id (`opus` → `claude-opus-5-5`, `[1m]` stripped), plus `idleCompaction: false`
    and `precomputeCompactionEnabled: false` in the partner folder's
    `.claude/settings.local.json` (the clean setup keeps the project and local sources).
  - Codex (0.167): `-c model_context_window=200000 -c model_auto_compact_token_limit=200000`.
  - pi and DeepSeek Harness: no per-session knob yet (todo).
- **A task's start, measured (D907, D917).** A task gets the same small window; what
  Ducter itself puts in front of it (its instructions, its task tools, the first turn's memory
  block, and the Mem context it reads for an agent whose Mem plugin can't load) is rendered per
  agent from the real code and held under a ceiling by `task-startup-budget.test.ts`, as the
  partner's tool list is by `tool-budget.test.ts`. The numbers, per agent, are in
  `focus-window.md` "What Ducter adds to a task's start"; `bun scripts/task-context.ts` prints them.
- **If the harness compacts anyway** (a model with a smaller window, a harness that isn't
  bounded), the compaction is logged and the next turn re-cuts, so the harness's summary never
  stands in for the spine. Re-cuts and harness compactions are logged as `partner_session`
  events on the `partner` stream, before the re-cut applies. They carry the size, the session,
  and whether the re-cut had digests. Clients never show them.
- **What a later cost formula reads (D733).** Each `partner_session` `turn_used` carries
  the turn's cache read (`cached`) and cache write (`written`, which `Normalizer.turnOf` used
  to drop). The first `turn_used` of a fresh session also carries `rebuildTokens`: the
  harness's own context count for L0 + L1 + the seed. With the recut and idle facts already in
  the Log, R, g, n, the cache TTL and the per-turn read/write can be fitted offline. D766
  adds `contextTokens` (C after the turn, the harness's count), `blocks` (each status block's
  rough tokens this turn, sent or not, and `time`) and `blocksHeld` (the ones not sent).
- **Cache prices (D766).** `harness-facts.ts` holds `cachePrice` (paid by use) and
  `cachePricePlan` (a subscription) per harness, relative to an uncached input token, never
  dollars: Claude Code write 1.25 (2 for the one-hour cache), read 0.1 (0.05 on Opus and Sonnet
  5.5), DOCUMENTED; on a subscription write 2, INFERRED (Anthropic states no plan rule); Codex
  write 1.25 by key, 1 on a plan (INFERRED), read 0.1 (0.05 on GPT-6.1 Sol); DeepSeek write 1,
  read 0.02. Only the replay reads them.
- **Status blocks only when they change (D766).** The L4 blocks `[pinned]`, `[apps]`,
  `[devices]`, `[projects]`, `[partners]`, `[live]`, `[keeps]`, `[helpers]` and
  `[your agents' mail]` go into a session only when their text changes (`status-blocks.ts`);
  `[time]` goes every turn (its zone named as the clock to say times in, a setting, not where the
  person is: D886). A computer's free memory alone is no change; its room for heavy work
  is. A block that goes away is said once (`[live] Nothing now…`); the held ones are named in one
  `[unchanged]` line. A fresh or resumed session starts empty, so it gets every block once, and a
  turn whose input never reached the harness commits nothing. Measured on hel before it shipped
  (30 turns, 2026-11-30): the blocks were ~1.15K of a median 1.8K-token turn, ~0.7K of it a
  repeat (devices 315 tokens, helpers 327, partners 158, apps 115, live 94, keeps 83, projects
  45, time 16).
- **The re-cut replay (D766).** `packages/partner/eval/cache-replay.ts` reads a Log's
  `partner_session` events, rebuilds each turn (calls, growth, fresh, resumed with a cold cache)
  and prices three policies in base-input tokens: (a) cold after 55 minutes, (b) cold after the
  harness's TTL (D733), (c) the cost rule `re-cut ⇔ C ≥ Q ∨ n·(C−R) ≥ 2·(w·R+W)/ρ ∨ (cold ∧
  w·(C−R) > W)`, W = 10K, Q = 120K. On hel's Log (242 turns, 2026-11-24 to 12-01, Codex
  gpt-6.2-astra) (b) weighs 19% less than (a) when Codex keeps the cache with the thread, and
  18% more if the provider dropped it after 30 minutes; the Log's resumes say it mostly holds
  (warm after 30–51 min in 8 of 9, after 72 min in 1 of 1). (c) adds under a point to (b) on
  Codex and costs 1–2 points on Claude Code, so it stays out of the turn path. Priced as Claude
  Code on an API key, (b) is 19% under (a); on a subscription the two are within 2%.

## Replies: a reference that survives the window (D236)

A reply (`conversation.md` "Replies") points at one earlier message. The reference must hold
when that message has left the window, after a re-cut, a digest and a restart, and must cost the
same however long the message was: a bounded quote of a few hundred characters plus a pointer
names the message without re-sending it.

- **The Log keeps the quote with the reply.** The client names only the message (`ReplyWant`:
  its seq, and a find or a part of its words); core reads that event and logs a `ReplyRef` inside
  the `user_msg`: whose words, what kind (message, question, find), a quote of at most 200
  characters (Markdown marks dropped; a part only if the message really has those words),
  `clipped` when the words go on, the tasks it was about (the jobs whose acks answered it, a
  question's task), the question or find, and its pictures (at most 4). Nothing a client typed is
  trusted as the quote. A seq that isn't a conversation message logs a plain message.
- **What the partner reads (L4).** One line ahead of the words:
  `[user, replying to your message of 2026-11-12 14:03 (#412): "…"] 这个再补个测试`, then one
  line per task it was about with where it stands (still working / done, not merged / done, its
  work merged / set aside) and where more work goes, one for a find, one naming the pictures
  (they ride again as the turn's images), and, when cut, the pointer
  `log_read stream "channel" fromSeq 412 limit 1`. A reply that answered an open question reads as
  that question answered (`[decision resolved: reply] … already forwarded to the task`).
- **History and digests.** `renderHistoryLine` gives a reply as
  `[14:20 user, replying to your message of … (#412): "first 100 characters"] words`, so the cold
  seed, a re-cut's window and the spine writer all see what it answered even when #412 is gone
  from the window or folded into a digest.
- **Turns.** `turnLength` splits the queue at a user message that replies to a different message
  than the one before it, and the history of a turn leaves out what is still queued: two replies
  to two things are two turns that never see each other early. Plain messages still batch.
- **Pictures.** A reply to a message with pictures shows the partner those pictures again (after
  the reply's own), so "这个是不是上次那个问题" about a screenshot works without re-sending it.

## One turn, several separate things (D1266)

Messages that arrive while the partner answers another, and news of tasks, share its next turn. Each stays its own:

- **Code groups them** (`packages/partner/src/matters.ts`) by the record, never by reading them: a message, with the news of
  the tasks it started, is one thing; several tasks of one ask are one; a reply goes with its task. With more than one,
  a `[matters]` line gives each a letter, the person's first.
- **A call says which it is `for`.** task_open, task_send and web_look name letters; the task gets those messages whole and no
  others. None named, or one there isn't, comes back at once with which there are, and nothing opens or goes.
  One message may go to two tasks; each hears which part is the other's. `earlier` words that two messages hold
  bring both back to choose from.
- **A line says which it is about.** It begins with its letter (`[[A]]`); code sends each as its own message under
  its own words, never the letter. An unmarked line, or one for two asks, is asked about once, unseen; still unclear, it goes
  out attached to nothing.
- **Each is said once.** The line written for a call is that call's first line, before or after it; code says one only
  when the partner wrote none (at the end of the turn, 30 s at most).
- **None goes missing.** Code counts, the model writes. At the end of the turn it looks at each letter's record: a line, a
  call that did something for it, a row or card on the person's screen. One with none of these is asked about in one unseen
  look. So is a call that came back and was never made again, whatever was written: it ends in a call that works, in a line
  that takes the promise back, or in Ducter's own 还没开始做 / hasn't started. "Nothing to tell, because …" is an answer too;
  it goes in the Log (`partner_session`, `untold`) and is never shown. At most one extra look a turn.
- **A look never goes round a guard.** It may make a call only when the turn was the person's own words with nothing from
  outside in it, and only the call's form was wrong. After any other refusal only `say` works there.
- **Newer words of theirs come first, and nothing left is lost.** When they have written again before a look starts, or while it
  runs, whatever came with those words (a link, a forward), the look makes no call. Each thing still open becomes a record of its
  own, saved at once: their words, the call that came back or that nobody passed the words on, and the lines they had read of it.
  A turn that reads their words has each record as one of its things, with a letter. A record ends only by a fact about itself:
  the call for it went through (ended right then, so a restart finds the work begun), or they have a line under its mark, also
  one about both ("OK, not yet", `[[A B]]`). Other work, a turn's end, a restart and a silent "it's off" end none. After newer
  words a look may only tell, and asks about each record once; from then on it stands in the note of every turn of theirs.
- **Their words passed on show it.** A message sent on to work that is there already (`sent_on`) gets that task's row under
  it, as opened work does. Drawn by code from the Log, once per task, and it leaves the message it stood under before.
- **Bare words with several questions waiting.** The hint under "可以，就这么办" names every question that waits, all of one task's
  too, never the newest alone: the task in hand first, then the newest, six at most and the rest counted. No code answers one of
  them, and a bare "yes" is asked back in one line. Most words answer none: those get their own answer and the questions stay on
  their cards. One offer left alone has a line of its own, because the window may start after it: without it the partner said
  that nothing needed them.
- **"Taken care of elsewhere" goes only to a task that heard another's part.** One that had a message cut to its own
  quotes, or only the reply that was its own, is told nothing of the other's.

One ask isn't one task: the answer to "how are they going?" stays one message. Measured in research/344 §7.

## Working set and folds (principle 5)

*Not built:* folds (read-fold, late fold) and forks. Today the only bound is the re-cut above.

Folding is mostly about quality, not price: cache reads cost 0.05× on Opus/Sonnet 5.5, and
finished topics distract every later turn. Options, in order of preference:

1. **Cap at ingress.** Every read result is bounded before it enters.
2. **Read-fold.** Bulky reads run in a side context that shares the cache, and only a
   conclusion of ≤2K plus a pointer comes back.
   - Claude Code: fork. `--resume <sid> --resume-session-at <uuid> --fork-session` was
     measured to keep the spine warm.
   - Codex: `thread/sample`, then `thread/inject_items` (documented, not yet measured).
   - pi: a `/tree` branch whose summary Ducter supplies.
3. **Late fold.** If a read did land in the main session, fold it within a turn or two:
   truncate to before it, then append the conclusion. Measured: about 480 tokens re-written,
   with the spine still fully cached. Never edit in place: Anthropic's preserved thinking
   (5.1+) invalidates every later thinking block once earlier content changes.
4. **Deep eviction.** Anything older waits for the next re-cut.

**Constraints:**
- Fold only between turns, never inside a tool loop.
- Log every fold before applying it.
- Never synthesize opaque artifacts (thinking signatures, encrypted reasoning).
- Codex ephemeral threads can't fork or revert, so there the options are keep or
  `thread/sample`.
- Each harness's own compactor is bounded to Ducter's budget. Claude Code defaults to about
  967K and also compacts on idle. Both are bounded for the partner (see "as built" above).
