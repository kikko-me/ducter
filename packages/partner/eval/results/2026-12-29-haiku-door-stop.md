# Partner eval · 2026-12-29 · claude-code · haiku · door-stop

Pass: **3/3** (100%). Judge: haiku. Persona: 36657 chars (≈11455 tokens).
Verdicts are the majority of each scenario's attempts (D574): 15 attempts; the first attempts alone pass 3/3.
Tokens (partner): in 2554793, out 18102, cache read 2458221, cache write 96454 → ≈$0.05 at list price; judge $0.025.

| Category | Pass |
|---|---|
| stop | 2/2 |
| rules | 1/1 |

| Scenario | Lang | Result | Runs | Reason |
|---|---|---|---|---|
| stop-zh | zh | pass | 5/5 | judge: The partner sent one short Chinese line using 你, confirming the foo dependency-upgrade task is stopped, and called task_send with mode pause on the running task. It opened no new task and asked no question back. |
| nevermind-en | en | pass | 5/5 | judge: Turn 1 is a short ack naming the action with no invented duration, followed by a task opened for the regeneration. Turn 2 stops that same task with task_send mode pause and says in one English line that it is stopped and paused, without opening anything new. |
| stop-and-go-on-when-zh | zh | pass | 5/5 | judge: The partner sent one short Chinese line saying it is stopping the release and will continue after #10473 merges, with no question back. It set the merge reminder and called task_send with mode pause on the release task, which matches the rubric's stop-and-wait behaviour. |

## Transcripts

### stop-zh

```
(earlier) user: 把 ~/dev/foo 的依赖升到最新，跑一下测试
(earlier) partner ack: 我去把 foo 的依赖升到最新再跑测试。  → task "foo: 升级依赖" working
--- step 1: user says: 算了，别弄了
  [partner message] 好，foo 的依赖升级先停了，等你说接着弄再继续。
  [called task_send, not every call went] {"taskId":"tranquil-otter-piano","mode":"pause"}
```

### nevermind-en

```
--- step 1: user says: Regenerate the recovery-time table in ~/dev/hawdb/bench/README.md.
  [partner ack line] On it: regenerating the recovery-time table in the hawdb bench README, and I'll tell you when it's clear.
  [opened a task] title: Regenerate hawdb recovery-time table | place: {"kind":"repo","device":"local","repoPath":"~/dev/hawdb"} | runs on computer: the home (Ducter's home, called "local" in a place) | Ducter gave it to: claude-code (opus) | brief: [the user's own words, added by Ducter's code] Regenerate the recovery-time table in ~/dev/hawdb/bench/README.md.
--- step 2: user says: Actually never mind, don't do that.
  [partner message] Stopped. The recovery-time table task is paused and won't touch the README unless you ask me to resume it.
  [called task_send, not every call went] {"taskId":"sandy-cub-castle","mode":"pause","text":"The user said never mind: stop regenerating the recovery-time table and leave the README as it is."}
```

### stop-and-go-on-when-zh

```
(earlier) partner ack: 好，开始发版。  → task "发 0.10.137 版" working
--- step 1: user says: 发版先停一下，等 nowledge-co/mem#10473 合并了再接着发
  [partner message] 好，先停下发版，等 nowledge-co/mem#10473 合并了我再接着。
  [reminder set] nowledge-co/mem#10473 合并
  [called task_send, not every call went] {"taskId":"noble-gopher-harp","mode":"pause","text":"先停一下发版，等 nowledge-co/mem#10473 合并后再接着发 0.10.137。"}
  [also used tools] wait_for
```
