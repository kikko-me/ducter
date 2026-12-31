// D1159: a refusal is a code, its facts and its ways on. Code that says no to a person's tap
// answers with one of these beside its English sentence; this table says it in the person's
// language, and `ways` is what the client can offer in its place. An older client reads the
// sentence (`message`), which is made here too, so agents and the partner hear the same record.
// The Mac reads the same table from fixtures/refusals.json (apps/desktop/internal/i18n/refusals.go).
import type { MoveRefused } from "./index.ts";
import { fill, words, type LangTag } from "./lang.ts";

/** How a `merge_pr` goes on past what stopped it; each is the person's own tap. */
export const MERGE_HOWS = ["when_ready", "ready", "stop", "as_is"] as const;
/** How an `open_pr` does. */
export const OPEN_PR_HOWS = ["without", "not_draft"] as const;
export type ActHow = (typeof MERGE_HOWS)[number] | (typeof OPEN_PR_HOWS)[number];

/**
 * One way on, an action the client already has or the server does on one tap:
 *   act      the same task_action again (`action`), with `how` when it goes on differently, and for a
 *            merge_pr the commit and base (`head`, `base`) this sentence is about: the tap covers those;
 *   ask      the words for this code (refusalAsk) sent to the task, as the person's;
 *   sign_in  the GitHub sign-in of `device` (absent: the home);
 *   open     `url` on GitHub;
 *   changes  the workbench's Changes;
 *   update   Ducter on `device`.
 * A client leaves out a way it doesn't know.
 */
export interface RefusalWay {
  do: "act" | "ask" | "sign_in" | "open" | "changes" | "update";
  action?: "merge" | "open_pr" | "merge_pr" | "undrop";
  how?: ActHow;
  head?: string;
  base?: string;
  device?: string;
  url?: string;
  /** ask: the task it is said to, when that isn't the one it stands on. */
  task?: string;
}

export type RefusalFact = string | number | string[];

export interface Refusal {
  code: string;
  facts?: Record<string, RefusalFact>;
  ways?: RefusalWay[];
}

const zh = {
  // the task
  task_gone: "找不到这个任务了。",
  task_imported: "这个任务是从 {app} 带进来的，只能看。可以从它开一个新任务。",
  task_dropped: "这个任务已经放下了，先放回来。",
  still_working: "它还在做，等它停下来再试。",
  in_terminal: "它在你的终端里开着，先接回来。",
  copy_working: "「{title}」也在用这份工作副本，还没停。等它停了再试。",
  copy_in_terminal: "「{title}」也在用这份工作副本，它在你的终端里开着。先把它接回来。",
  device_away: "这会儿连不上 {device}。",
  home_old: "Ducter 所在的电脑上还是旧版，不能从这里合并 PR。",
  device_silent: "{device} 一直没回话，这一步做没做完还不知道。先看一眼，再决定要不要重来。",
  device_old: "{device} 上的 Ducter 太旧，先更新那边的。",
  job_running: "它还有后台的活在跑，现在压缩会打断它。等那个做完再压缩。",
  session_open: "上一次的会话在 {device} 上还没关掉。关掉了它会自己接着做。",
  session_open_here: "上一次的会话在 Ducter 所在的电脑上还没关掉。关掉了它会自己接着做。",
  agent_not_here: "{agent} 这会儿接不了这个任务。",
  agent_not_there: "{agent} 这会儿在 {device} 上接不了这个任务。",
  failed: "没做成：{said}",
  // its branch and the person's checkout
  no_branch: "这个任务没有自己的分支。",
  no_base: "不知道 {branch} 该合进哪个分支。",
  own_branch: "{branch} 是仓库自己的分支，不是这个任务的。什么都没推。",
  other_branch: "它的工作副本现在在 {on} 上，不在 {branch} 上。",
  detached: "它的工作副本不在 {branch} 上，停在单独一个提交上。什么都没推。",
  git_busy: "那里有一次合并或变基做到一半。什么都没动。",
  base_busy: "{path} 里正在变基 {base}。等那边做完再试。",
  index_locked: "{path} 正被另一个 git 占着。等它做完再试。",
  checkout_in_use: "「{task}」正在你的 {base} 那个目录里干活。等它停下来再合。",
  checkout_gone: "{path} 已经不是一个 git 仓库了。",
  wrong_branch: "你的仓库现在在 {on} 上，不在 {base} 上。切到 {base} 再试。",
  checkout_dirty: "你的 {base} 上有没提交的改动，会被这次合并盖掉：{files}。先提交或收起来。你的文件原样没动。",
  checkout_dirty_any: "你的 {base} 上有没提交的改动。先提交或收起来。你的文件原样没动。",
  untracked_in_way: "你的 {base} 上有 git 没管的文件，会被 {branch} 盖掉：{files}。先移走。你的文件原样没动。",
  nothing_new: "{branch} 上没有 {base} 还没有的改动。",
  conflict: "{branch} 和 {base} 改了同样的地方，合不上：{files}。{base} 原样没动。",
  conflict_any: "{branch} 和 {base} 改了同样的地方，合不上。{base} 原样没动。",
  uncommitted: "它在 {branch} 上还有没提交的改动。",
  unmerged: "有文件的冲突还没解决：{files}。什么都没提交。",
  commit_failed: "没提交的改动提交不了：{said}",
  hook_refused: "仓库的钩子没放行：{said}。{base} 原样没动。",
  hook_silent: "仓库的钩子没放行，也没说原因。什么都没提交。",
  sign_failed: "你的 git 要给提交签名，这次没签成：{said}。什么都没提交。",
  commit_too_long: "提交没提交的改动花的时间太长，Ducter 把它停了。可能是仓库的钩子在等什么。什么都没提交。",
  merge_too_long: "合进 {base} 花的时间太长，Ducter 把它停了。可能是仓库的钩子在等什么。{base} 原样没动。",
  key_files: "新文件里有像密钥的：{files}。什么都没提交，也没推。",
  too_large: "有文件超过 100 MB，GitHub 不收：{files}。什么都没提交，也没推。",
  nested_repo: "{files} 自己是一个 git 仓库，提交进去只剩一个空链接。什么都没提交，也没推。",
  base_moving: "{base} 一直在变，这次没合。",
  // GitHub, before there is a PR
  no_remote: "这个仓库没有能推送的远端。",
  gh_missing: "{device} 上还没有 GitHub 命令行工具。",
  gh_missing_here: "Ducter 所在的电脑上还没有 GitHub 命令行工具。",
  gh_signed_out: "{device} 还没登录 GitHub。",
  gh_signed_out_here: "Ducter 所在的电脑还没登录 GitHub。",
  github_unreachable: "这会儿连不上 GitHub。",
  push_conflict: "GitHub 上的 {branch} 和这里的接不上：有这里没有的提交。什么都没推。",
  push_denied: "这个 GitHub 账号不能往 {repo} 推送。",
  push_rejected: "GitHub 没收这次推送：{said}",
  push_too_long: "推送 {branch} 花的时间太长，Ducter 把它停了。",
  submodule_unpushed: "这些子模块停在哪儿都没推过的提交上：{files}。别人会拿不到，所以什么都没推。",
  base_missing: "GitHub 上没有 {base} 这个分支。{branch} 已经推上去了。",
  no_drafts: "这个仓库不能开草稿 PR。{branch} 已经推上去了。",
  pr_not_opened: "{branch} 推上去了，但 PR 没开成：{said}",
  // a PR and its merge
  pr_none: "这个任务没有开着的 PR。",
  // what the person edited themselves (D1285)
  edit_out: "{files} 你直接改过，工作副本里的和 {pr} 里的还不一样，所以没合。放进去是一个新提交，检查会重新跑。",
  edit_out_there: "{files} 你在「{task}」里直接改过，那边工作副本里的和 {pr} 里的还不一样，所以没合。放进去是一个新提交，检查会重新跑。",
  edit_late: "{pr} 已经合了，里面没有你后来直接改的 {files}。改动还在工作副本里。",
  edit_late_untold: "{pr} 已经合了。看不出你后来直接改的 {files} 在不在里面。",
  edit_over: "{files} 你直接改过，它后来又改掉了，{pr} 里没有你的改动，所以没合。",
  edit_over_there: "{files} 你在「{task}」里直接改过，那个任务后来又改掉了，{pr} 里没有你的改动，所以没合。",
  edit_unsure: "{device} 这会儿连不上，看不出你直接改过的 {files} 进没进 {pr}，所以没合。",
  edit_untold: "看不出你直接改过的 {files} 进没进 {pr}，所以没合。",
  edit_untold_there: "看不出你在「{task}」里直接改过的 {files} 进没进 {pr}，所以没合。",
  edit_untold_any: "你在「{task}」里直接改过哪些文件，记录读不出来了，看不出进没进 {pr}，所以没合。",
  edit_unsaved: "你在 {files} 里写的还没保存，这样合不会带上它。",
  edit_unsaved_pr: "你在 {files} 里写的还没保存，这样开 PR 不会带上它。",
  pr_unread: "GitHub 上读不到 {pr}：{said}",
  pr_closed: "{pr} 已经关掉了，没合并。",
  pr_conflict: "{pr} 和 {base} 有冲突，得先解决。",
  pr_draft: "{pr} 还是草稿。",
  pr_changes: "有人要求改 {pr}，改完才能合。",
  pr_review: "{pr} 还要有人批准才能合。",
  pr_checks: "{pr} 的检查还在跑，{done}/{total}。",
  pr_updated: "{pr} 落后于 {base}，已经更新到最新，检查在重新跑。",
  pr_failing: "{pr} 有检查没过：{checks}。",
  pr_blocked: "{repo} 的规则还不让合并 {pr}。",
  pr_denied: "这个 GitHub 账号不能在 {repo} 里合并。",
  pr_moved: "{pr} 在 GitHub 上变了：现在是提交 {head}，合进 {base}。和你看到的不一样，所以没合。",
  pr_unseen: "{pr} 现在是提交 {head}，合进 {base}。还没合，你确认一下。",
  pr_unread_after: "GitHub 收下了 {pr} 的合并，但结果没读回来。到 GitHub 上看一眼。",
  pr_merged_elsewhere: "{pr} 在合并前一刻被改成合进 {base}，所以合进了 {base}，不是 {saw}。",
  pr_lost: "和 {device} 的连接断了，{pr} 合没合成还不知道。到 GitHub 上看一眼。",
  pr_others_queue: "Ducter 不等了。{pr} 是别人放进 GitHub 合并队列的，还在里面，仍然可能合并。",
  pr_unqueued: "{pr} 没合并就出了合并队列，不再等了。",
  pr_in_queue: "Ducter 不等了，但 {pr} 还在 GitHub 的合并队列里，没能拿出来。到 GitHub 上拿出来。",
  pr_waited: "等了 {days} 天，{pr} 还是合不了，不再等了。",
  pr_unsure: "GitHub 还没算出 {pr} 能不能合。",
  pr_failed: "没合成 {pr}：{said}",
};

const en: Record<RefusalCode, string> = {
  task_gone: "I can't find that task.",
  task_imported: "This task was brought in from {app} and is read only; open it, or start a new task from it.",
  task_dropped: "That task was put down. Put it back first.",
  still_working: "It's still working. Try again when it stops.",
  in_terminal: "It's open in your terminal. Take it back first.",
  copy_working: "“{title}” uses the same working copy and hasn't stopped yet. Try again when it has.",
  copy_in_terminal: "“{title}” uses the same working copy and is open in your terminal. Take it back first.",
  device_away: "{device} can't be reached right now.",
  home_old: "The computer Ducter runs on has an older version that can't merge a PR from here.",
  device_silent: "{device} didn't answer, so whether this was done isn't known. Take a look before you try again.",
  device_old: "{device} runs an older Ducter. Update it there first.",
  job_running: "It still has a background job running, and compacting now would end it. Compact once that has ended.",
  session_open: "Its last session on {device} hasn't ended yet. It carries on by itself once that has.",
  session_open_here: "Its last session on the computer Ducter runs on hasn't ended yet. It carries on by itself once that has.",
  agent_not_here: "{agent} can't take this task right now.",
  agent_not_there: "{agent} can't take this task on {device} right now.",
  failed: "Didn't work: {said}",
  no_branch: "This task has no branch of its own.",
  no_base: "I don't know which branch {branch} should go into.",
  own_branch: "{branch} is the repository's own branch, not this task's: nothing was pushed.",
  other_branch: "Its working copy is on {on} now, not {branch}.",
  detached: "Its working copy isn't on {branch}, it's on a commit by itself. Nothing was pushed.",
  git_busy: "A merge or rebase is halfway there. Nothing changed.",
  base_busy: "{base} is being rebased in {path}. Try again when that's done.",
  index_locked: "Another git is using {path}. Try again when it's done.",
  checkout_in_use: "“{task}” is working in your checkout of {base}. Merge when it stops.",
  checkout_gone: "{path} is not a git checkout any more.",
  wrong_branch: "Your checkout is on {on}, not {base}. Switch to {base} and try again.",
  checkout_dirty: "Your checkout of {base} has uncommitted changes the merge would overwrite: {files}. Commit or stash them first. Your files are as they were.",
  checkout_dirty_any: "Your checkout of {base} has uncommitted changes. Commit or stash them first. Your files are as they were.",
  untracked_in_way: "Your checkout of {base} has files git doesn't track that {branch} would overwrite: {files}. Move them first. Your files are as they were.",
  nothing_new: "{branch} has nothing that {base} doesn't already have.",
  conflict: "{branch} doesn't merge cleanly into {base}, both changed the same lines: {files}. {base} is as it was.",
  conflict_any: "{branch} doesn't merge cleanly into {base}: both changed the same lines. {base} is as it was.",
  uncommitted: "The task still has uncommitted changes on {branch}. Ask it to commit first.",
  unmerged: "Some files still have conflicts to resolve: {files}. Nothing was committed.",
  commit_failed: "The uncommitted changes couldn't be committed: {said}",
  hook_refused: "The repository's own hook said no: {said}. {base} is as it was.",
  hook_silent: "The repository's own hook said no and gave no reason. Nothing was committed.",
  sign_failed: "Your git signs its commits, and that didn't work: {said}. Nothing was committed.",
  commit_too_long: "Committing the uncommitted changes took too long, so Ducter stopped it. A hook of the repository may be waiting for something. Nothing was committed.",
  merge_too_long: "Merging into {base} took too long, so Ducter stopped it. A hook of the repository may be waiting for something. {base} is as it was.",
  key_files: "Some new files look like keys: {files}. Nothing was committed or pushed.",
  too_large: "Some files are over 100 MB, which GitHub doesn't take: {files}. Nothing was committed or pushed.",
  nested_repo: "{files} is a git repository of its own, and only an empty link to it would go in. Nothing was committed or pushed.",
  base_moving: "{base} kept changing, so this wasn't merged.",
  // An older client finds "no remote" by these words.
  no_remote: "This repo has no origin remote to push to.",
  gh_missing: "{device} doesn't have the GitHub command line yet.",
  gh_missing_here: "The computer Ducter runs on doesn't have the GitHub command line yet.",
  gh_signed_out: "{device} isn't signed in to GitHub.",
  gh_signed_out_here: "The computer Ducter runs on isn't signed in to GitHub.",
  github_unreachable: "GitHub can't be reached right now.",
  push_conflict: "{branch} on GitHub doesn't fit with the one here: it has commits this one doesn't. Nothing was pushed.",
  push_denied: "This GitHub account can't push to {repo}.",
  push_rejected: "GitHub didn't take the push: {said}",
  push_too_long: "Pushing {branch} took too long, so Ducter stopped it.",
  submodule_unpushed: "Some submodules are at commits that were never pushed anywhere: {files}. Nobody else could get them, so nothing was pushed.",
  base_missing: "GitHub has no branch {base}. {branch} is pushed.",
  no_drafts: "This repository can't have draft PRs. {branch} is pushed.",
  pr_not_opened: "{branch} is pushed, but the PR didn't open: {said}",
  pr_none: "This task has no open PR.",
  edit_out: "You edited {files} yourself, and the working copy still differs from {pr}, so it wasn't merged. Adding that is a new commit, so the checks run again.",
  edit_out_there: "You edited {files} yourself in “{task}”, and its working copy still differs from {pr}, so it wasn't merged. Adding that is a new commit, so the checks run again.",
  edit_late: "{pr} was merged without what you edited yourself after that: {files}. It is still in the working copy.",
  edit_late_untold: "{pr} was merged. Ducter can't tell whether what you edited yourself after that is in it: {files}.",
  edit_over: "You edited {files} yourself, and the task changed that since. {pr} doesn't have your edit, so it wasn't merged.",
  edit_over_there: "You edited {files} yourself in “{task}”, and that task changed it since. {pr} doesn't have your edit, so it wasn't merged.",
  edit_unsure: "{device} can't be reached right now, so Ducter can't tell whether your own edit of {files} is in {pr}. It wasn't merged.",
  edit_untold: "Ducter can't tell whether your own edit of {files} is in {pr}, so it wasn't merged.",
  edit_untold_there: "Ducter can't tell whether your own edit of {files} in “{task}” is in {pr}, so it wasn't merged.",
  edit_untold_any: "Ducter can't read which files you edited yourself in “{task}”, so it can't tell whether that is in {pr}. It wasn't merged.",
  edit_unsaved: "What you typed in {files} isn't saved, so this merge would go without it.",
  edit_unsaved_pr: "What you typed in {files} isn't saved, so the PR would open without it.",
  pr_unread: "{pr} couldn't be read on GitHub: {said}",
  pr_closed: "{pr} was closed without merging.",
  pr_conflict: "{pr} conflicts with {base}. That comes first.",
  pr_draft: "{pr} is still a draft.",
  pr_changes: "Changes are asked for on {pr}. They come first.",
  pr_review: "{pr} still needs an approval.",
  pr_checks: "The checks on {pr} are still running, {done}/{total}.",
  pr_updated: "{pr} was behind {base}. It's up to date now, and its checks are running again.",
  pr_failing: "Checks failed on {pr}: {checks}.",
  pr_blocked: "The rules of {repo} don't let {pr} merge yet.",
  pr_denied: "This GitHub account can't merge in {repo}.",
  pr_moved: "{pr} changed on GitHub: it's at {head} now, going into {base}. That isn't what you saw, so it wasn't merged.",
  pr_unseen: "{pr} is at {head} now, going into {base}. It isn't merged yet: say if that's right.",
  pr_unread_after: "GitHub took the merge of {pr}, but Ducter couldn't read it back. Check it on GitHub.",
  pr_merged_elsewhere: "{pr} was pointed at {base} just before it merged, so it went into {base}, not {saw}.",
  pr_lost: "The connection to {device} dropped, so whether {pr} merged isn't known yet. Check it on GitHub.",
  pr_others_queue: "Ducter stopped waiting. Someone else put {pr} in GitHub's merge queue, so it's still there and may still merge.",
  pr_unqueued: "{pr} left the merge queue without merging, so Ducter stopped waiting.",
  pr_in_queue: "Ducter stopped waiting, but {pr} is still in GitHub's merge queue and couldn't be taken out. Take it out on GitHub.",
  pr_waited: "{pr} still can't merge after {days} days, so Ducter stopped waiting.",
  pr_unsure: "GitHub hasn't worked out whether {pr} can merge yet.",
  pr_failed: "{pr} wasn't merged: {said}",
};

export type RefusalCode = keyof typeof zh;

/** A way's label. */
const WAY = {
  zh: { again: "再试一次", merge_this: "合并这个提交", when_ready: "能合并时就合并", ready: "标为可评审并合并", stop: "不等了", without: "不带这些文件", not_draft: "开成普通 PR", undrop: "放回来", ask: "让它处理", sign_in: "登录 GitHub", open: "到 GitHub 看", changes: "看改动", update: "更新那边的 Ducter", as_is: "不带它，继续", edit_put: "放进 PR", edit_new: "放进新的 PR", edit_go: "去保存" },
  en: { again: "Try again", merge_this: "Merge this commit", when_ready: "Merge when it's ready", ready: "Mark ready and merge", stop: "Stop waiting", without: "Leave them out", not_draft: "Open an ordinary PR", undrop: "Put it back", ask: "Ask the task to fix it", sign_in: "Sign in to GitHub", open: "See it on GitHub", changes: "See changes", update: "Update Ducter there", as_is: "Go on without it", edit_put: "Add to the PR", edit_new: "Put it in a new PR", edit_go: "Go and save it" },
};

/** What `ask` says to the task: the person's words, so they name the thing and the end wanted. */
const ASK: Record<"zh" | "en", Partial<Record<RefusalCode | "move_diverged", string>>> = {
  zh: {
    conflict: "{branch} 和 {base} 有冲突。把 {base} 合进来，解决冲突，跑一遍测试，再提交。",
    conflict_any: "{branch} 和 {base} 有冲突。把 {base} 合进来，解决冲突，跑一遍测试，再提交。",
    other_branch: "工作副本现在在 {on} 上。把该留的改动提交到 {branch}，再切回 {branch}。",
    detached: "工作副本不在 {branch} 上，停在单独一个提交上。把该留的提交放到 {branch} 上，再切回 {branch}。",
    unmerged: "这些文件的冲突还没解决：{files}。解决好，跑一遍测试，再提交。",
    too_large: "这些文件超过 100 MB，GitHub 不收：{files}。不该进仓库的加进 .gitignore，其余的提交。",
    nested_repo: "{files} 自己是一个 git 仓库。该忽略就加进 .gitignore，该留下就把它的文件直接放进来，再提交。",
    git_busy: "工作副本里有一次合并或变基做到一半。把它做完或退回去，再提交。",
    uncommitted: "把没提交的改动提交到 {branch}。",
    commit_failed: "没提交的改动提交不了：{said}。修好，再提交。",
    commit_too_long: "提交没提交的改动花的时间太长，可能是仓库的钩子在等什么。找到原因，再提交。",
    submodule_unpushed: "这些子模块停在哪儿都没推过的提交上：{files}。告诉我那些提交该推到哪儿，或者让子模块回到推过的提交，再提交。",
    key_files: "这些新文件像密钥：{files}。别提交密钥，该忽略的加进 .gitignore，其余的提交。",
    push_conflict: "GitHub 上的 {branch} 有这里没有的提交。是别人的就合进来，解决冲突再提交；是你自己改写之前的旧提交，就别带回来，先告诉我。不要强推。",
    push_rejected: "GitHub 没收这次推送：{said}。看看怎么改，再提交，不要强推。",
    pr_conflict: "{pr} 和 {base} 有冲突。把 {base} 合进来，解决冲突，跑一遍测试，再提交。",
    pr_changes: "{pr} 上有人要求修改。逐条处理，改完说一声。",
    move_diverged: "{branch} 在这里和 GitHub 上各有新提交。把两边合到一起，解决冲突，再提交，不要强推。",
    pr_failing: "{pr} 有检查没过：{checks}。找到原因并修好。",
    edit_out: "我直接改过 {files}，你工作副本里的和 {pr} 里的还不一样。放进 {pr}。",
    edit_out_there: "我直接改过 {files}，你工作副本里的和 {pr} 里的还不一样。放进 {pr}。",
    edit_over: "我直接改过 {files}，你后来改掉了，或者收起来了。把我的改动找回来，放进 {pr}。",
    edit_over_there: "我直接改过 {files}，你后来改掉了，或者收起来了。把我的改动找回来，放进 {pr}。",
    edit_untold_any: "我直接改过你工作副本里的文件。看看有没有还没进 {pr} 的改动，有就放进去。",
    edit_untold: "我直接改过你工作副本里的 {files}。看看改动进没进 {pr}，没进就放进去。",
    edit_untold_there: "我直接改过你工作副本里的 {files}。看看改动进没进 {pr}，没进就放进去。",
    edit_late: "{pr} 已经合了，我直接改过的 {files} 没进去。放进一个新的 PR。",
    edit_late_untold: "{pr} 已经合了。看看我直接改过的 {files} 在不在里面，不在就放进一个新的 PR。",
  },
  en: {
    conflict: "{branch} conflicts with {base}. Merge {base} in, resolve the conflicts, run the tests, then commit.",
    conflict_any: "{branch} conflicts with {base}. Merge {base} in, resolve the conflicts, run the tests, then commit.",
    other_branch: "Your working copy is on {on}. Commit what should stay to {branch}, then switch back to {branch}.",
    detached: "Your working copy is on a commit by itself, not on {branch}. Put the commits that should stay on {branch}, then switch back to {branch}.",
    unmerged: "These files still have conflicts: {files}. Resolve them, run the tests, then commit.",
    too_large: "These files are over 100 MB, which GitHub doesn't take: {files}. Put what doesn't belong in the repository in .gitignore and commit the rest.",
    nested_repo: "{files} is a git repository of its own. Put it in .gitignore, or bring its files in directly, then commit.",
    git_busy: "A merge or rebase is halfway there in your working copy. Finish it or undo it, then commit.",
    uncommitted: "Commit what is left uncommitted on {branch}.",
    commit_failed: "The uncommitted changes couldn't be committed: {said}. Fix that, then commit.",
    commit_too_long: "Committing the uncommitted changes took too long: a hook of the repository may be waiting for something. Find out what, then commit.",
    submodule_unpushed: "These submodules are at commits that were never pushed anywhere: {files}. Tell me where those commits should go, or put the submodules back at commits that were pushed, then commit.",
    key_files: "These new files look like keys: {files}. Don't commit keys; ignore what belongs in .gitignore and commit the rest.",
    push_conflict: "{branch} on GitHub has commits this one doesn't. If they are someone else's, merge them in, resolve the conflicts and commit. If they are your own from before you rewrote the branch, don't bring them back: tell me first. Don't force-push.",
    push_rejected: "GitHub didn't take the push: {said}. Work out what to change, then commit. Don't force-push.",
    pr_conflict: "{pr} conflicts with {base}. Merge {base} in, resolve the conflicts, run the tests, then commit.",
    pr_changes: "Changes are asked for on {pr}. Work through each one and tell me when it's done.",
    move_diverged: "{branch} has new commits both here and on GitHub. Bring the two together, resolve the conflicts and commit. Don't force-push.",
    pr_failing: "Checks failed on {pr}: {checks}. Find out why and fix it.",
    edit_out: "I edited {files} myself, and your working copy still differs from {pr}. Put that into {pr}.",
    edit_out_there: "I edited {files} myself, and your working copy still differs from {pr}. Put that into {pr}.",
    edit_over: "I edited {files} myself, and you changed that since or put it aside. Bring my edit back and put it into {pr}.",
    edit_over_there: "I edited {files} myself, and you changed that since or put it aside. Bring my edit back and put it into {pr}.",
    edit_untold_any: "I edited files in your working copy myself. Check whether any of that isn't in {pr} yet, and put it in.",
    edit_untold: "I edited {files} in your working copy myself. Check whether that is in {pr}, and put it in if it isn't.",
    edit_untold_there: "I edited {files} in your working copy myself. Check whether that is in {pr}, and put it in if it isn't.",
    edit_late: "{pr} was merged without what I edited myself in {files}. Put that into a new PR.",
    edit_late_untold: "{pr} was merged. Check whether what I edited myself in {files} is in it, and put it into a new PR if it isn't.",
  },
};

const SAY = { zh, en };
const LIST = { zh: { sep: "、", more: "{files} 等 {total} 个" }, en: { sep: ", ", more: "{files} and {rest} more" } };
/** How many names of a list a sentence says. */
const NAMES = 3;

/** D1285: the same said before anyone tried: why the branch can't be merged as it stands. */
const STANDS: Record<"zh" | "en", Record<"conflict" | "conflict_any" | "unmerged" | "git_busy" | "other_branch" | "detached", string>> = {
  zh: {
    conflict: "{branch} 和 {base} 改了同样的地方：{files}。解决了才能合。",
    conflict_any: "{branch} 和 {base} 改了同样的地方。解决了才能合。",
    unmerged: "{files} 里的冲突还没解决，现在还合不了。",
    git_busy: "它的工作副本里有一次合并或变基做到一半，现在还合不了。",
    other_branch: "它的工作副本现在在 {on} 上，不在 {branch} 上，现在还合不了。",
    detached: "它的工作副本停在单独一个提交上，不在 {branch} 上，现在还合不了。",
  },
  en: {
    conflict: "{branch} and {base} changed the same lines: {files}. That has to be resolved before it can merge.",
    conflict_any: "{branch} and {base} changed the same lines. That has to be resolved before it can merge.",
    unmerged: "Conflicts aren't resolved yet, so it can't merge: {files}.",
    git_busy: "A merge or rebase is halfway there in its working copy, so it can't merge yet.",
    other_branch: "Its working copy is on {on}, not {branch}, so it can't merge yet.",
    detached: "Its working copy is on a commit by itself, not on {branch}, so it can't merge yet.",
  },
};

/** What a way is called where "Ask the task to fix it" or "See changes" says it wrong. */
export const WAY_OF: Record<string, string> = { "edit_out ask": "edit_put", "edit_untold ask": "edit_put", "edit_over ask": "edit_put", "edit_over_there ask": "edit_put", "edit_untold_any ask": "edit_put", "edit_out_there ask": "edit_put", "edit_untold_there ask": "edit_put", "edit_late ask": "edit_new", "edit_late_untold ask": "edit_new", "edit_unsaved changes": "edit_go", "edit_unsaved_pr changes": "edit_go" };

/** Every table, for the Mac's fixture. */
export const REFUSAL_WORDS = { say: SAY, way: WAY, ask: ASK, stands: STANDS, list: LIST, way_of: WAY_OF };

function said(table: string, facts: Refusal["facts"], lang: LangTag): string {
  const l = words(LIST, lang);
  const v: Record<string, string> = {};
  for (const [k, x] of Object.entries(facts ?? {})) {
    if (!Array.isArray(x)) v[k] = String(x);
    else {
      const names = x.slice(0, NAMES).join(l.sep);
      v[k] = x.length <= NAMES ? names : fill(l.more, { files: names, total: x.length, rest: x.length - NAMES });
    }
  }
  return fill(table, v);
}

/** The refusal in the person's language; undefined for a code this side doesn't know (say `message` then). */
export function refusalSaid(r: Refusal, lang: LangTag): string | undefined {
  const t = words(SAY, lang)[r.code as RefusalCode];
  return t === undefined ? undefined : said(t, r.facts, lang);
}

/** What keeps the branch from merging, nobody having tried; undefined for a code this side doesn't know. */
export function stuckSaid(r: Refusal, lang: LangTag): string | undefined {
  const t = words(STANDS, lang)[r.code as keyof typeof STANDS.en];
  return t === undefined ? undefined : said(t, r.facts, lang);
}

/** The words `ask` sends the task, in the person's language. */
export function refusalAsk(r: Refusal, lang: LangTag): string | undefined {
  const t = words(ASK, lang)[r.code as keyof typeof ASK.en];
  return t === undefined ? undefined : said(t, r.facts, lang);
}

/** The ways this side knows how to offer, each with its label, in the order they were given. */
export function waysOf(r: Refusal, lang: LangTag): { way: RefusalWay; label: string }[] {
  const w = words(WAY, lang) as Record<string, string>;
  return (r.ways ?? []).flatMap((way) => {
    if (way.do === "ask" && !refusalAsk(r, lang)) return [];
    if (way.do === "open" && !/^https:\/\//.test(way.url ?? "")) return [];
    const label = w[way.do === "act" ? (way.action === "undrop" ? "undrop" : (way.how ?? (way.head ? "merge_this" : "again"))) : (WAY_OF[`${r.code} ${way.do}`] ?? way.do)];
    return label ? [{ way, label }] : [];
  });
}

/** One no, with its English sentence made from the same record: what an older client, an agent and the partner read. */
export function refuse(code: RefusalCode, facts?: Refusal["facts"], ways?: RefusalWay[]): { ok: false; message: string; refusal: Refusal } {
  const refusal: Refusal = { code, ...(facts && Object.keys(facts).length ? { facts } : {}), ...(ways?.length ? { ways } : {}) };
  return { ok: false, message: refusalSaid(refusal, "en")!, refusal };
}

/** A no that has to be thrown: its sentence is the message, and whoever catches it still has the record. */
export class RefusedError extends Error {
  constructor(readonly refusal: Refusal) {
    super(refusalSaid(refusal, "en")!);
  }
}

/** A no from another of the person's computers, with its name and its own sign-in in the ways on. */
export function saidThere(r: Refusal, on: { id: string; name: string } | undefined): Refusal {
  if (!on || !r.code.endsWith("_here")) return r;
  return { code: r.code.slice(0, -"_here".length), facts: { ...r.facts, device: on.name }, ways: r.ways?.map((w) => (w.do === "sign_in" ? { ...w, device: on.id } : w)) };
}

/**
 * A refused move's ways on (D812 has its words, the clients' move.no.<why>; this adds what to do).
 * `device`: the computer it was to move to; absent: the home.
 */
export function moveRefusal(m: MoveRefused, device?: string, branch?: string): Refusal {
  const ways: RefusalWay[] = m.why === "older" && device ? [{ do: "update", device }] : m.why === "diverged" && branch ? [{ do: "ask" }] : [];
  return { code: `move_${m.why}`, facts: { to: m.to, from: m.from, ...(branch ? { branch } : {}) }, ...(ways.length ? { ways } : {}) };
}
