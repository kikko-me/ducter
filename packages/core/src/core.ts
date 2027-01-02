// Assembles the control plane: Log, registry, decisions, living message, MCP hub, WS server.
import { createGoOn } from "./go-on.ts";
import { anyRefusal, offer } from "@ducter/protocol/src/offer.ts";
import { ensureLocalKey } from "@ducter/protocol/src/local-key.ts";
import { keepFromChrome } from "./browser/run.ts";
import { createPrMerges, type LeftOut } from "./pr-merges.ts";
import { runtimeOf } from "../../protocol/src/keeps.ts";
import { createPreviews, loopbackOf } from "./preview.ts";
import { actAs, actingPersona } from "./acting.ts";
import { createAlways, type Always } from "./always.ts";
import { createBackgroundIndex } from "./background.ts";
import { createWbFrames } from "./workbench.ts";
import type { WbAnswer } from "@ducter/protocol/src/workbench.ts";
import { createMentions } from "./mentions.ts";
import { effectiveBrain } from "./brain.ts";
import { createBrainHold } from "./brain-hold.ts";
import { createFreeBudget } from "./free-budget.ts";
import { createFreshLook, diffFromWorkbench } from "./fresh-look.ts";
import { createDocCheck } from "./doc-check.ts";
import { createMediaStore } from "./media.ts";
import { appCheckChrome } from "./app-check.ts";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { hostName, thisComputer } from "./this-computer.ts";
import { inImage } from "@ducter/protocol/src/image.ts";
import { basename, dirname, join, resolve, sep } from "node:path";
import { describeTrigger } from "./schedule.ts";
import { randomBytes } from "node:crypto";
import { isAuto, lookKind, pinHolds, githubRepoOfUrl, prLink, pushLineNeeded, readBack, runThreadWords } from "@ducter/protocol";
import { APP_SANDBOX, accountKey, accountOfKey, moreAccounts, tasksOn, appCsp, appTasks, HARNESSES, HARNESS_IDS, TASK_STEP_ACTIONS, MEM_AUTO_SESSION, MEM_BRIDGE_SKILL,MEM_CONNECT_TOOLS, agentBack, fill, harnessName, normalizeTag, isMade, taskListLine, taskListView, type TaskListView, sameComputer, pickTag, taskAgentError, words, type Bodies, type KeepBody, type HarnessId, type LangTag, type HelperWork, type LogEvent, type OnHand, type PartnerAsk, type Place, type StandingAction, type TaskCard, type TaskNeeds, type MoveControl, type MoveState } from "@ducter/protocol";
import { intlLocale, talkLang } from "./lang.ts";
import { askComputer } from "./ask-computer.ts";
import { isOldOp, type CoreApi, type ListedModel, type MemIdentity, type MemLookPort, type NativeEntry, type Partner, type Runner, type TaskMemoryPort } from "@ducter/protocol/src/internal.ts";
import { jsonArg } from "@ducter/protocol/src/tool-schema.ts";
import { answerWakesPartner } from "@ducter/protocol/src/answer-wake.ts";
import { reportMayWake } from "@ducter/protocol/src/report-wake.ts";
import { outwardOf } from "@ducter/protocol/src/outward.ts";
import { migrateKeys, readKeys, scrubKeysFromEnv } from "@ducter/protocol/src/keys.ts";
import { HeldClock, realClock, type Clock } from "./clock.ts";
import { targetOf, type Target } from "./go-stands.ts";
import { createDecisions, forwardFrom, plainAsk, prNumbersIn, readyOnGo, type Decisions } from "./decisions.ts";
import { createStandIn } from "./stand-in.ts";
import { createStandInAgent } from "./stand-in-agent.ts";
import { standInSame, standInSamePrompt } from "@ducter/protocol";
import { createLiving, type Living } from "./living.ts";
import { openLog, refuseNewerLog, type SqliteLog } from "./log.ts";
import { createMcpHub, type CoreMcpHub } from "./mcp.ts";
import { openLinkStore } from "@ducter/protocol/src/link-store.ts";
import { DEFAULT_IDENTITY, otherIdentity, type Persona } from "./persona.ts";
import { bareWait } from "@ducter/protocol/src/short.ts";
import { createRegistry, isActive, neverStarted, type CoreRegistry } from "./registry.ts";
import { createMarks, createPast } from "./past.ts";
import { importInto } from "./imports/service.ts";
import { createImportSources } from "./imports/sources.ts";
import { createPluginRuntime } from "./imports/plugins.ts";
import { createMoveInCard } from "./imports/move-in-card.ts";
import { createAgentPlugins } from "./plugins/agent.ts";
import { acpOp } from "./plugins/acp-ops.ts";
import { createThemeRuntime } from "./plugins/theme.ts";
import { createDevLook } from "./plugins/dev.ts";
import { createTidied, holdOf } from "./tidied.ts";
import { createResourceProbe, resourcesMoved } from "@ducter/protocol/src/resources.ts";
import { roomFor } from "./candidates.ts";
import { loadFull } from "@ducter/protocol/src/room.ts";
import { createPlacementMem, HINTS_EVERY_MS, type PlacementMemClient } from "./placement-mem.ts";
import { createRedo } from "./redo.ts";
import { createOutside } from "./outside.ts";
import { createHandovers } from "./handovers.ts";
import { createMade, linkedPaths, madePath, type Made } from "./made.ts";
import { createMemFiles, type MemFiles, type MemFilesDeps } from "./mem-files.ts";
import { createLocalAgents, type LocalAgents } from "./local-agents/index.ts";
import { bridgeOnWords, connectsByItself, createBridgeAuto } from "./bridge-auto.ts";
import { createDid } from "./did.ts";
import { registerDidTool } from "./did-tool.ts";
import { registerUsageTool } from "./usage-tool.ts";
import { recentFolders } from "./first-words.ts";
import { createOngoing } from "./ongoing.ts";
import { registerCoreTools } from "./tools.ts";
import { countdownAsk, countdownMinutes } from "./ask-countdown.ts";
import { createEdits, leftIn, type Edits } from "./edits.ts";
import { createSeen } from "./seen.ts";
import { createTasksOpened } from "./tasks-opened.ts";
import { withSharedWaits } from "./shared-wait.ts";
import { kindOf, waitShown, wakesTask, type Waiters } from "./waiters.ts";
import { chatFor, nextAsk, type NextAsk } from "./next-ask.ts";
import { withChecksNext } from "./checks-next.ts";
import { createNextSteps, type NextSteps, type OwnSaid } from "./next-step.ts";
import { atWork, createPieceCheck, type PieceCheck } from "./piece-check.ts";
import { createPieces, giveWay, type Pieces } from "./pieces.ts";
import { piecesAsk } from "./pieces-ask.ts";
import { createWork, type Work } from "./work.ts";
import { WORK_SYSTEM } from "./straight-read.ts";
import { folderQuestion, IN_FOLDER, theirWords } from "./folder-read.ts";
import { openingOf, picturesOf, saidSoFar, whatHolds, type RecordMark } from "./said-so-far.ts";
import { createHolds } from "./holds.ts";
import { holdsAsk, unquoted, type HoldsAsk } from "./holds-ask.ts";
import { piecesHoldsAsk } from "./pieces-holds-ask.ts";
import { readMarks } from "@ducter/protocol/src/marked-note.ts";
import { createHarnessAsk, wholeAnswer, createHarnessJudge, judgeModel, type HarnessAsk, type LookUsed } from "./judge.ts";
import { appTaskRows } from "./app-tasks.ts";
import { createAppReads } from "./app-reads.ts";
import { createSkillAutos } from "./skill-autos.ts";
import { createWebLook } from "./web-look.ts";
import { createProactive, type Proactive } from "./proactive/engine.ts";
import { dayAfterFacts } from "./day-after.ts";
import { replayProactive } from "./proactive/replay.ts";
import { readShadowEvents, readWeekEvents, weekReport, weeksSince, WEEKS_DEFAULT, WEEKS_MAX } from "./proactive/week.ts";
import { readShadowLog } from "./proactive/shadow-review.ts";
import { W } from "./proactive/words.ts";
import { modelTriage, type Triage } from "./proactive/triage.ts";
import { modelDrafter } from "./proactive/reply.ts";
import { modelJudge, type FindJudge } from "./proactive/judge.ts";
import { gatherLeads, modelSpotter } from "./proactive/wider.ts";
import { briefReader, talkFromLog } from "./proactive/talk-facts.ts";
import { modelCross } from "./proactive/cross.ts";
import { actedStager, doneForYou, modelActedAsk, modelActedExtract } from "./proactive/acted.ts";
import { registerProactiveTools } from "./proactive/tools.ts";
import { createWsHandler, type WsData } from "./ws.ts";
import { createKeyCopy } from "./key-copy.ts";
import { computerCall, createBringFiles, type BringFiles } from "./bring-files.ts";
import { createConnectionAsk } from "./connection-ask.ts";
import { MCP_CALL_WAIT } from "@ducter/protocol/src/harness-facts.ts";
import { openPartners, type Partners, type PartnerError } from "./partners.ts";
import { openCustomFigures, type CustomFigures } from "./partner-kit.ts";
import { registerPartnerTool } from "./partner-tool.ts";
import { createPartnerDrafts, type DraftRunner, type PartnerDrafts } from "./partner-draft.ts";
import { createSettingTalk, type SettingTalk } from "./setting-talk.ts";
import { DEFAULT_PARTNER, channelOf, isOtherChannel, partnerOfStream } from "@ducter/protocol/src/partners.ts";
import { asSeenBy, createWhose, defaultSpine, partnerView } from "./partner-view.ts";
import { createGate, openDeviceAuth, sameOriginWs, type DeviceAuth } from "./auth.ts";
import { handleDoorbell } from "./doorbell.ts";
import { createWorkers, deviceRoutes, splitSockets, WS_MAX_FRAME, type Workers, type WorkerSocketData } from "./workers.ts";
import { createPusher, inQuiet, openPushStore, type Pusher, type PushStore } from "./push.ts";
import { type BackupDoor, createBackupDoor } from "./backup-door.ts";
import { settleAgain } from "./left-out.ts";
import { jobStarter, type StartJob } from "./backup-job.ts";
import type { PlacesInput } from "./backup-places.ts";
import { offerRoom, quietGap } from "./quiet-gap.ts";
import { createReviewCover } from "./review-cover.ts";
import { createApnsSender, createAppPushSender, http2Transport, loadApnsConfig, type ApnsSender, type ApnsTransport } from "./apns.ts";
import { createActivitySender, createAmbient, openAmbientStore } from "./ambient.ts";
import { createRelayClient, relayUrl, type RelayFetch } from "./push-relay.ts";
import { serveFile, webApi, webStatic } from "./web.ts";
import { CHECK_PATH, createAnywhere, type AnywhereCtl, type TunnelSys } from "./anywhere.ts";
import { createLend } from "./lend.ts";
import { createCuaSetup } from "./cua-setup.ts";
import { callAbility, createDevicesView, publicAddress, qrRows, homeName as savedHomeName, type DeviceProbes, type DevicesView } from "./devices.ts";
import { openSettings, type SettingsStore } from "./settings.ts";
import { createHelpers, HELPER_RETRY_MS, helperItems, helperSaidWords, type Helpers } from "./helpers.ts";
import { createHandoffs } from "./handoffs.ts";
import { createTeamHands, type TeamHands } from "./team-hands.ts";
import { createChannelBind, type ChannelBind } from "./channel-bind.ts";
import { createChatGroups, type ChatGroups } from "./chat-groups.ts";
import { createChannelDoor, doorReader, type ChannelDoor, type DoorJudge } from "./channel-door.ts";
import { createDecide, DECIDE_TIMEOUT_MS, geminiDecisionBackend, jevBackend, modelBackend, type DecideBackend } from "./decide.ts";
import { createGeminiDecision, GEMINI_DECISION_TIMEOUT_MS } from "./gemini-decision.ts";
import { createJev, JEV_TIMEOUT_MS } from "./jev.ts";
import { createMentionRead } from "./mention-read.ts";
import { createStraight } from "./straight.ts";
import { LARGE_WORK } from "@ducter/protocol/src/large-work.ts";
import { createAgreed, onPage, pageNews, pageOf, pageRules, pageText, withThings, type Agreed } from "./agreed.ts";
import { createRouteRead } from "./route-read.ts";
import { createPlaceRead } from "./place-read.ts";
import { createHoldings, HOLDINGS_EVERY_MS, type Holdings } from "./holdings.ts";
import { createCloseLoopRepair } from "./close-loop-repair.ts";
import { isHelperWork } from "@ducter/protocol/src/helpers.ts";
import { HANDOFF_TERMINAL, helperQuestions } from "@ducter/protocol/src/handoff.ts";
import { keepWordsAsk } from "./auto-words.ts";
import { createKeeps, dutyOf, keepBriefAsk, keepEndAsk, keepMovingAsk, keepRoundAsk, keepRulesAsk, nextRoundLine, registerKeepTools, type Keeps } from "./keeps.ts";
import { keepExampleJudge, keepExamplePicker } from "./keep-examples.ts";
import { createKeepSpecs, ghSpecReader } from "./keep-specs.ts";
import { createAutoStops, ownerSaidInThread } from "./auto-stop.ts";
import { answerFromThread } from "./thread-answer.ts";
import { rulePathCandidates } from "@ducter/protocol/src/auto-stop.ts";
import { createAutoChecks, fileCheckMemory, gitCheckExec } from "./auto-check.ts";
import { createAutoReadies, bothGates } from "./auto-ready.ts";
import { createAutoGhWrite, createAutoGit } from "./auto-git.ts";
import { createBridgeLink, lastArrivalIn, nmemCall, type NmemCall } from "./bridge-link.ts";
import { connectLinkFrom } from "./mem-cli.ts";
import { createMemGlance } from "./mem-glance.ts";
import { createMemCheck } from "./mem-check.ts";
import { createMemHealth } from "./mem-health.ts";
import { scrub as scrubMem } from "./worker-mem.ts";
import { nameTasks } from "./named.ts";
import { realMemUpdateSys, runMemPluginUpdate } from "./mem-plugin-update.ts";
import { createMemRelay, homeClaudeMemPlugin, readMemCredential, recordsFolderOf } from "./mem-relay.ts";
import { createWorkingMemory } from "./working-memory.ts";
import { createWmSection, wmFacts, type WmSection } from "./wm-section.ts";
import { identityIdFor, readMemIdentity } from "./mem-identity.ts";
import { keepSaidAtOnce, keepSaidOnGo, openSaid, type SaidStore } from "./said.ts";
import { openStanding, prFirstLine, type StandingStore } from "./standing.ts";
import { createReadyGo, readyJudge, type ReadyJudge } from "./ready-go.ts";
import { createSilentGo, silenceMay, wouldGo } from "./silent-go.ts";
import { ASK_READ_MS, createAskDoor, onlyFinishes, type AskDoor } from "./ask-door.ts";
import { ownWordsOf, personLine, personTurn, piecesOf, type SomeoneElse } from "./person-lines.ts";
import { createStill } from "./still-true.ts";
import { createFinishCard, type FinishCard } from "./finish-card.ts";
import { createPrFinish, FINISH_WHY, finishJudge, whyWith, type FinishJudge, type PrFinish } from "./pr-finish.ts";
import { independentReview } from "./pr-reviewed.ts";
import { handsOver, mayNamePr } from "./hands-over.ts";
import { holdingWords } from "./ask-gate.ts";
import { approvePr, earlierCommits, finishFacts, glance, mergeWay, unapprovePr } from "@ducter/protocol/src/pr-finish.ts";
import { ghRunEnv, realGhRun, type GhRun } from "@ducter/protocol/src/git-login.ts";
import { mergePr } from "@ducter/protocol/src/pr-merge.ts";
import { causeOf, recordCause, saidOf as startedOn } from "./cause.ts";
import { createGoals } from "./goals.ts";
import { createWriteGoes } from "./write-goes.ts";
import { createOwnWords, peopleOfLedger } from "./own-words.ts";
import { takeBackAtOnce } from "./mem-takeback.ts";
import { openRules, type RulesStore } from "./rules.ts";
import { openPins, type PinsStore } from "./pins.ts";
import { openApps, type AppsStore } from "./apps.ts";
import { appIconResponse } from "./app-icon.ts";
import { APP_DATA_SCHEMA, createAppFill, unreadKeys } from "./app-fill.ts";
import { autoWhere } from "./auto-where.ts";
import { createAutoTake } from "./auto-take.ts";
import { computerBy } from "@ducter/protocol/src/where.ts";
import { writeGatePin } from "@ducter/protocol/src/gate-pin.ts";
import { createLoadout, isRuleHint, registerRuleTools, registerSwitchTool, registerBrainSwitchTool, registerNewTasksTool, type Loadout } from "./loadout.ts";
import { createKindRetry, type KindRetry } from "./kind-retry.ts";
import { createMender } from "./mend.ts";
import { hostAlias } from "./bound.ts";
import { readRepairEvents, repairReport, repairSince, REPAIR_WEEKS_DEFAULT, REPAIR_WEEKS_MAX } from "./mend-week.ts";
import { usageDays } from "./usage-days.ts";
import { httpLinker, openConnections, type ConnectionsStore, type Linker, type OoSource } from "./connections.ts";
import { connectionContactsSource, createContacts, isContactsService, macContactsSource, MAC_CONTACTS_FILE, type Contacts, type ContactsSource } from "./contacts.ts";
import { createNotes, type Notes } from "./notes.ts";
import { createFolders, type Folders } from "./folders.ts";
import { openSources, type SourcesStore } from "./plugins/source.ts";
import { lookOnEvents, openConnectors, type ConnectorsStore } from "./plugins/connector.ts";
import { withSources } from "./plugins/source-broker.ts";
import { handleOAuthCallback } from "./oauth-callback.ts";
import { callWakes, neverCall, openPhone, type Phone } from "./phone.ts";
import { openOwnPhone } from "./phone-own/index.ts";
import { providerOf } from "./phone-provider.ts";
import { registerConnectionTools } from "./connection-tools.ts";
import { createCalendar, type Calendar } from "./calendar.ts";
import { briefOf, createTaskSources, placeForRepo, type TaskSources, type TaskSourcesDeps } from "./task-sources/index.ts";
import { dayKey } from "./proactive/detect.ts";
import { createChanges, type Changes } from "./changes.ts";
import { createModelCatalog, type ModelCatalog } from "./models.ts";
import { cantRun, helpsAnother, hold, incomingStand, lettersBefore, logCameBack, madePartners, markLetter, MOVE_FROZEN, PERSON_KINDS, sending, settleMove } from "./move-state.ts";
import { createMoveDoor, type MoveDoor } from "./move-door.ts";
import { onComputer, browseFolders, changeDucterFolder, cloneProject, createFoundRepos, ghInstallHome, gitLoginOn, newFolderProject, languageOf, newTaskOptions, openYourTask, placedAt, placeOfWords, type FolderProjects, type GitLoginAction, type GitRun, type NewTaskComputers, type NewTaskDeps, type NewTaskInput, type NewTaskResult } from "./newtask.ts";
import { BROWSE_MAX, folderRoots, insideRoots, ducterRepos, listFolders, realFs, type BrowseResult } from "@ducter/protocol/src/repos.ts";
import { cloneRepo, type CloneResult } from "@ducter/protocol/src/clone.ts";
import { answerClones, remoteKey, type ClonesAnswer } from "@ducter/protocol/src/clones.ts";
import { folderInfo, projectShortName, realGit as realGitInfo, type FolderInfo } from "@ducter/protocol/src/folder-info.ts";
import { createPlaces, createRepoWhere, type WhereComputer } from "./repo-where.ts";
import { newProjectFolder, type NewFolderResult } from "@ducter/protocol/src/new-folder.ts";
import { createGitLogin, type GitLogin, type GitLoginState } from "@ducter/protocol/src/git-login.ts";
import { createGhInstaller, useOwnTools, type GhInstaller } from "./gh-install.ts";
import { ducterFolder } from "@ducter/protocol/src/ducter-folder.ts";
import { createProjects } from "./projects.ts";
import { createKept, moment } from "./kept.ts";
import { createViews } from "./views.ts";
import { createBulk } from "./bulk.ts";
import { createProjectIdentities } from "./project-identity.ts";
import { createTaskGroups, type TaskGroups } from "./task-groups.ts";
import { createOnHandAway } from "./onhand-away.ts";
import { createSidebar } from "./sidebar.ts";
import { createGoing } from "./going.ts";
import { createInTerminal, sessionLook, type LookAsk, type SessionLook } from "./in-terminal.ts";
import { createAsks, type Asks } from "./asks.ts";
import { createSubjects, type Subjects } from "./subjects.ts";
import { createGists, taskGistAsk, type Gists } from "./gists.ts";
import { createTaskNames, type NameAsk } from "./task-names.ts";
import { ownGroup } from "@ducter/protocol/src/task-groups.ts";
import { canonicalProjectKey } from "@ducter/protocol/src/folder-info.ts";
import { autoThing, createThingLinks, nameOf, thingsOf } from "./things.ts";
import { createWaitWords } from "./wait-words.ts";
import { createThingReader } from "./thing-ask.ts";
import { createThingNames } from "./thing-names.ts";
import { createThingsBack } from "./things-back.ts";
import { createLand } from "./land.ts";
import { countsOfTruth, longRun, nextIn, onHandTruth, truthOf, watchesOwnProgram } from "./truth.ts";
import { foldedUnder, holderIndexOf } from "./holdings.ts";
import { PLAN_SCHEMA } from "./task-sources/handover.ts";
import { createReleaseWatch, type Fetch as ReleaseFetch, type ReleaseWatch } from "./release.ts";
import { createUpdates, type Updates, type UpdatesDeps } from "./updates.ts";
import { atRest, saidByPerson } from "./at-rest.ts";
import { UPDATER_PATH, type RestWhy, type UpdaterAsk } from "@ducter/protocol/src/updater.ts";
import { createUpdater, PERSON_MS, type Updater } from "./updater.ts";
import { createAgentLatest, createAgentUpdates, inVerified, type AgentUpdates, type AgentUpdatesDeps } from "./agents.ts";
import { createUpdateAll, type UpdateAll } from "./update-all.ts";
import { agentsLast, bundledPiVersion, detectAgent, dimRuntimeAvailable, probeHarnesses, signedInNow } from "./harness-probe.ts";
import { createMemPlugins, type MemPlugins } from "./mem-plugins.ts";
import { checkMemPluginUpdates, inspectMemPlugins, nmemInspectExec } from "@ducter/protocol/src/mem-plugins.ts";
import { boxHeard, boxOf, type Box } from "./box-program.ts";
import { realSys, saidHow, updateHow, writeAlive, type UpdateSys } from "./update.ts";
import { compareVersions, DUCTER_VERSION } from "@ducter/protocol/src/version.ts";
import { createAutofill, type Autofill } from "./saved/index.ts";
import { createKeys } from "./saved/keys.ts";
import { createDeviceSignIn } from "./device-signin.ts";
import { createBrowserMend } from "./browser/mend.ts";
import { computerSeen } from "./browser/container-yes.ts";
import { createDucterBrowser, type DucterBrowser, type DucterBrowserOptions } from "./browser/index.ts";
import { createDucterPhone, type DucterPhone, type DucterPhoneOptions } from "./android/index.ts";
import { createHandsets } from "./handset/index.ts";
import { loanLines, loanPrompt, loanVerdict } from "./handset/said.ts";
import { createComputerUse, type ComputerUse, type ComputerUseOptions } from "./computer/index.ts";
import { readSites, stateOf, type SiteState } from "./browser/sites.ts";
import { createClosing, registerClosingTool } from "./closing.ts";
import { allowanceOf, createAccountUsage, type UsageAnswer } from "./account-usage.ts";
import { accountSignedInNow, realEnvExec } from "./accounts.ts";
import { accountSlots, dropAccount, newAccountSlot } from "@ducter/protocol/src/accounts.ts";
import { createAgentLimits } from "./agent-limits.ts";
import { retireOnOpen } from "./replaces.ts";
import { createLimitWaits } from "./limits.ts";
import { createSignedBack } from "./signed-back.ts";
import { createStalls, type Stalls } from "./stalls.ts";
import { workerProfile } from "./browser/remote.ts";
import { createExit } from "./browser/exit.ts";
import { exitProxyKey } from "@ducter/protocol/src/browser-exit.ts";
import { profileName } from "@ducter/protocol/src/browser-profile.ts";
import { createChannels, type ChannelDeps, type Channels } from "./channels/index.ts";
import { homeIdentity, okNonce } from "./home-key.ts";
import { addWay, bookHas, createReach, removeWay, viaOf, type ReachWatch } from "./reach-book.ts";
import { CHALLENGE_PATH, STANDING_PATH } from "@ducter/protocol/src/reach.ts";
import { proveHome } from "@ducter/protocol/src/reach-verify.ts";
import { whichNow } from "@ducter/protocol/src/which.ts";
import { createAgentSetup, installAndWait, realAgentSetupSys } from "./agent-setup.ts";
import { agentSignature, atMostEvery, narrowAgentPath, widenAgentPath } from "./agent-path.ts";

declare const DUCTER_COMMIT: string | undefined; // set by packages/cli/build.sh via --define
/** The build this core runs ("dev" from a checkout): /health says it, so Ducter.app can tell a background
 *  Ducter still on the helper it replaced (the app dragged in by hand) and restart it. */
/**
 * D540: model-visible: what every round of a review task hears when the person said reviews go
 * without asking: the fact (where, their words) and the one means (review_report posts at once).
 */
const REVIEW_GO = {
  zh: {
    line: "对方说过 PR 评审不用问、直接发（{where}，原话：「{said}」）。写好的评审都用 review_report 交上来，Ducter 当场发到 GitHub：挑不出问题的，也把结论写在 body 里发出去；一个 PR 这一轮没有新提交但还没发过评审，也照样交（changed 填 true）。不要自己跑 gh pr review，不要把草稿写进报告等别人发，也不要留到下一轮。",
    where: "{orgs} 下的 PR",
    any: "所有 PR",
    sep: "、",
  },
  en: {
    line: 'The person said PR reviews go without asking ({where}; their words: "{said}"). Send every finished review through review_report and Ducter posts it to GitHub at once: when you find nothing to change, the body with your conclusion is the review and goes too; a PR with no new commit this round but no review posted yet goes the same way (changed: true). Never run gh pr review yourself, never leave a draft in a report for someone else to post, never hold it for the next round.',
    where: "PRs in {orgs}",
    any: "every PR",
    sep: ", ",
  },
};

/** D593: the review requests the to-do sources saw, handed to a review round. */
const REVIEW_ASKS = {
  zh: { line: "待办来源 {at} 看到这些 PR 在等对方评审：{refs}。这一轮逐个核对，最新提交上还没有对方评审的都要评审。", sep: "、" },
  en: { line: "At {at} the to-do sources saw these PRs waiting for the person's review: {refs}. Go through each this round: review every one whose latest commit has no review of theirs yet.", sep: ", " },
};
const REVIEW_ASKS_MAX = 20;

/** D394: what a review task's round says (review_report). */
const REVIEW_ROUND_SCHEMA = {
  type: "object",
  properties: {
    prs: {
      type: "array",
      description: "Every pull request waiting on the person this round, reviewed again or not",
      items: {
        type: "object",
        properties: {
          ref: { type: "string", description: "owner/repo#number" },
          title: { type: "string", description: "The PR's title" },
          head: { type: "string", description: "The head commit you looked at (sha)" },
          ci: { type: "string", enum: ["passing", "failing", "pending", "none"], description: "Its checks at that head" },
          changed: { type: "boolean", description: "true: you reviewed it this round (its head moved, it is new, the person asked, or no review of yours is on it at this head yet)" },
          gist: { type: "string", description: "One line in the person's language: what the PR does" },
          mention: { type: "boolean", description: "true when it only mentions or assigns the person and didn't ask for their review" },
          body: { type: "string", description: "Only when changed: the review's own words in the PR's language: your conclusion and what you checked, a few lines. With no notes it is the whole review (nothing to change still gets one)" },
          notes: {
            type: "array",
            description: "Only when changed: your drafted review comments, at most 6",
            items: {
              type: "object",
              properties: { kind: { type: "string", enum: ["problem", "suggestion"] }, path: { type: "string" }, line: { type: "number" }, text: { type: "string" } },
              required: ["kind", "text"],
            },
          },
        },
        required: ["ref", "changed"],
      },
    },
  },
  required: ["prs"],
} as const;

const BUILD = typeof DUCTER_COMMIT === "string" ? DUCTER_COMMIT : "dev";

/** D228: the Go card for a tunnel in the person's own Cloudflare account (D292: zh and en; ko → en). */
/** D1220: the pictures a task is told of: what it can look at again, never a gallery. */
const PICTURES_MAX = 6;
const PICTURES_BYTES = 12 * 1024 * 1024;
const PICTURES = {
  zh: { head: "对方给过的图都在这台电脑上，新的在后，做到相关的地方就重新打开看，别凭记忆：" },
  en: { head: "The pictures the person gave are on this computer. Open them again when the work touches what they show; don't go by memory:" },
};
const ANYWHERE_ASK = {
  zh: {
    question: "在你的 Cloudflare 账号里建一条通道，把 {hostname} 指到 {name}？以后在哪儿打开 {hostname}，都是这台电脑上的 Ducter。想用别的名字，直接回我。",
    go: "建好它",
  },
  en: {
    question: "Create a tunnel in your Cloudflare account and point {hostname} at {name}? Opening {hostname} anywhere will then reach Ducter on this computer. Want another name? Just reply with it.",
    go: "Set it up",
  },
};

export interface CoreOptions {
  /** D299: the reader of the person's own agents' sessions (Past tasks' 也在这台电脑上). Default:
   *  this computer's, at DUCTER_OUTSIDE_HOME or the home folder; none under `bun test` or with
   *  DUCTER_OUTSIDE=0 (tests never read a real person's sessions). */
  localAgents?: LocalAgents;
  /** D809 test seam: the transcript size from which a handed-over session is carried on from its summary (LARGE_TRANSCRIPT_BYTES). */
  outsideLargeBytes?: number;
  /** D809 demo seam: the home folder the outside sessions' folders are said from (~/…). */
  outsideHome?: string;
  dataDir?: string;
  /** D1211: how this program is started (`[execPath, …]`), for a move asked for from the app. */
  self?: string[];
  /** D1212: test seams for the backups: how a job is started, and what this computer has. */
  backups?: { start?: StartJob; places?: Omit<PlacesInput, "dataDir">; giveUpMs?: number };
  port?: number; // 0 = random (tests)
  hostname?: string; // default env DUCTER_HOST or 127.0.0.1; anything else is an explicit choice
  persona?: Persona;
  /** D309: more than one partner (tests); D486 default: on unless DUCTER_PARTNERS=off. */
  partners?: boolean;
  clock?: Clock;
  /** D832 (research/271 §4.1): tests: the Undo window of a send in the person's own words (default SEND_UNDO_MS). */
  wordsUndoMs?: number;
  defaultDelayMs?: number;
  /** D233: how long ask_for_key waits in the call for the person (tests); default per harness. */
  keyWaitMs?: number;
  /** D1156: a fake of 1Password's `op` command, and its limits (tests). */
  op?: import("./saved/op.ts").Op;
  opLimits?: { readMs?: number; listMs?: number; allMs?: number; lookWaitMs?: number };
  /** D599: how often a one-time-code sign-in's status command runs (tests). */
  deviceCheckMs?: number;
  /**
   * D539 test and eval seams: the home's shelf of kept keys, and how an op is called on a computer
   * ("local" = the home), so fake workers answer keys_has, keys_offer, keys_seal and keys_take.
   */
  keyCopy?: { shelf?: import("@ducter/protocol/src/key-shelf.ts").KeyShelf; call?: import("./key-copy.ts").KeyCall };
  /** D1021: how bring_files calls an op on a computer (tests). */
  bringCall?: import("./bring-files.ts").BringCall;
  /** D1175: how often an unfinished delivery is tried again (tests). */
  bringAgainMs?: number;
  batchMs?: number;
  sweepMs?: number; // how often live device sockets are re-checked for revocation (default 10 s)
  push?: boolean; // send Web Push (default on; env DUCTER_PUSH=off turns it off)
  pushHoldMs?: number;
  pushFetch?: (url: string, init: RequestInit) => Promise<Response>; // tests
  /** Sends to the iPhone app (tests pass a fake; default: <dataDir>/apns.json or DUCTER_APNS_*). */
  apns?: ApnsSender;
  /** Test seam: how the notification relay is called (default fetch to DUCTER_PUSH_RELAY or ducter.ai). */
  relayFetch?: RelayFetch;
  /** D306 test seam: how Live Activity pushes reach Apple with this home's own key. */
  ambientTransport?: ApnsTransport;
  /** Test seams for Your devices and abilities (cua-driver, harness logins, device kind). */
  deviceProbes?: Partial<DeviceProbes>;
  /** D692 (issue #278) test seam: 装 cua-driver's installer (never the real one in tests). */
  cuaSetup?: import("./cua-setup.ts").CuaSetup;
  /** D228: test seam for 从外面连's tunnel (cloudflared, its metrics, the network). */
  anywhereSys?: TunnelSys;
  anywherePollMs?: number;
  /** D293 test seam: how the home checks one of its ways (none in tests: no network). */
  reachCheck?: (url: string) => Promise<boolean>;
  anywhereStartMs?: number;
  anywhereStepWaitMs?: number;
  /** D830 test seam: how a source plugin reaches its host (none in tests: no network). */
  sourceFetch?: import("./plugins/source.ts").SourceFetch;
  /** Test seams for connections: the MCP link, and the oo CLI's config. */
  connectionLinker?: Linker;
  ooSource?: OoSource;
  /** D193 test seams: how OAuth sign-in reaches the server, and ms per second of its poll interval. */
  oauthFetch?: (url: string, init?: RequestInit) => Promise<Response>;
  signInMsPerSec?: number;
  /** Test seam for New task (D128): how newtask.ts runs its repo commands. */
  git?: GitRun;
  /** D197 test seam: the workers as New task and projects see them (names, a folder read there). */
  newTaskComputers?: NewTaskComputers;
  /**
   * D298: the partner's first words. Present: said once when an app opens a fresh conversation
   * (main.ts turns them on); `home` and `env` say whose agents' records to read (tests: a scratch
   * home with fake Claude Code and Codex folders). Absent: no first words.
   */
  firstWords?: { home?: string; env?: Record<string, string | undefined> };
  /** D566 test seams: how `nmem` runs for keeping files in Mem (a fake nmem). */
  memFiles?: Partial<Pick<MemFilesDeps, "run" | "bin">>;
  /** D298 test seams for a pasted key: the network, and which agents this computer can run. */
  keyFetch?: typeof fetch;
  keyCanRun?: (h: HarnessId) => boolean;
  /** D769 test seam: a command on this home's agent PATH, for Plugins' Add an ACP agent (never runs one). */
  agentWhich?: (cmd: string) => string | null;
  /** D440 test seams: putting the agent a key needs on the home (default: D363's install of pi into its tools folder), and its time zone. */
  keyPrepare?: (h: HarnessId) => Promise<boolean>;
  keyTz?: () => string | undefined;
  /** D204 test seam: the home's own Ducter folder and its projects (default: <Ducter folder>/projects here). */
  homeRepos?: () => FolderProjects;
  /** D395 test seam: the home's own clones of a repository, and whether its git can read it (default: this computer's code folders; none in tests). */
  homeClones?: (remote: string, probe: boolean) => Promise<ClonesAnswer>;
  /** D395 test seam: what a folder on the home is (default: git here). */
  homeFolderInfo?: (path: string) => Promise<FolderInfo>;
  /** D476 test seam: the other names the home is called by (default: its host name; none in tests). */
  hostAliases?: string[];
  /** D204 test seam: clone into the home's own Ducter folder (default: git, with this computer's sign-in). */
  cloneHome?: (address: string) => Promise<CloneResult>;
  /** D203 test seam: the home's own subfolders for 找一个文件夹… (default: this computer's home folder). */
  browseHome?: (path: string | undefined) => BrowseResult;
  /** D272 test seam: make a folder in the home's own Ducter folder (default: <Ducter folder>/projects here). */
  newFolderHome?: (name: string) => NewFolderResult;
  /** D272 test seam: the home's own GitHub sign-in (default: this computer's gh). */
  gitLoginHome?: GitLogin;
  /** D1159 test seam: the gh a PR is merged with on the home (default: this computer's; tests: none). */
  prMergeGh?: import("@ducter/protocol/src/pr-merge.ts").GhHere;
  /** D345 test seam: puts gh on the home (default: Homebrew or GitHub's own build; tests: none). */
  ghInstaller?: GhInstaller;
  /** D668/D670 (private research, 2026-11-28 §3.6): test seams for a plugin's git, sandbox and curated list. */
  importsPlugins?: Partial<Omit<import("./imports/plugins.ts").PluginOptions, "dataDir" | "now">>;
  /** D741: test seams for `ducter plugin dev`'s folder watch (the wait after a save). */
  pluginDev?: Partial<Omit<import("./plugins/dev.ts").DevLookOptions, "dataDir" | "themes">>;
  /** D673 (private research, 2026-11-28 phase 1): test seams for the theme runtime's git and host range. */
  themePlugins?: Partial<Omit<import("./plugins/theme.ts").ThemeOptions, "dataDir" | "now">>;
  /** D670: the official plugin repository (tests and demos point it at a local fixture). */
  importsOfficialUrl?: string;
  /** D670: the repositories' own git seam (the same fake as the plugins' when not given). */
  importsGit?: import("./imports/plugins.ts").GitExec;
  /** D655 test seam: what the partner may say about a detected source, without a `lody` process. */
  importsOffer?: import("@ducter/protocol/src/internal.ts").ImportSourcesPort;
  /** D341: 待办来源 / To-do sources: the seams (a fake gh, a scratch home for Obsidian's vault list, the look's pace). Tests default to no gh and no vaults. */
  taskSources?: Partial<Pick<TaskSourcesDeps, "ghRun" | "ghEnv" | "home" | "pollMs" | "boundMs" | "quietMs" | "today" | "now">> & { /** D359: the model the pile sorts and pre-reads with (tests, demos: a fake). */ ask?: import("./task-sources/pile.ts").Ask; /** A review's PR state read (tests: a fake; the home: D633's holdings reader). */ prState?: import("./task-sources/handover.ts").HandoverDeps["prState"] };
  /** D202 test seam: each agent's models on each computer (else read from the agents themselves). */
  models?: ModelCatalog;
  /** D148 test seams: the release feed, the update side effects, how this process updates. */
  /** D205: the persona's Bridge connection (bridge-link.ts): tests pass a fake nmem. */
  /** D340: whether this home connects to the person's Mem by itself (default: connectsByItself(dataDir)). */
  bridgeByItself?: boolean;
  bridgeLink?: { run?: NmemCall; env?: Record<string, string | undefined>; exec?: import("./bridge-link.ts").MemExec; sys?: import("./mem-cli.ts").MemSys };
  /** D368: Nowledge Mem's Working Memory, read-only: tests and the eval pass a fake nmem (else bridgeLink's, else none in tests). */
  workingMemory?: { run?: NmemCall; ttlMs?: number };
  /** D569: the partner's judge for Nowledge Mem's asks (tests and demos: a fake; else the cheap model, never in a test). */
  memAdvise?: (prompt: string) => Promise<string>;
  /** D965: the stand-in's model turn (tests and demos: a fake; else the partner's own model, never in a test). */
  standInAsk?: import("./stand-in.ts").StandInAsk;
  /** D967: tests: whether a silent verdict and the person's own answer agree. */
  standInAgree?: (o: { question: string; would: string; said: string }) => Promise<boolean>;
  /** D380: the quick web look (tests, the eval and demos: a fake; else one on the agent the partner thinks with). */
  webLook?: import("@ducter/protocol/src/internal.ts").WebLookPort;
  /** D218: seams for the own-number phone (tests and demos: a fake phone, a loopback cable, a fake voice engine). */
  ownNumber?: Partial<import("./phone-own/index.ts").OwnPhoneDeps>;
  update?: { fetch?: ReleaseFetch; sys?: UpdateSys; run?: UpdatesDeps["run"]; how?: import("@ducter/protocol").UpdateHow; version?: string; homeName?: string; execPath?: string; box?: Box; autoEveryMs?: number; graceMs?: number; criticalWaitMs?: number };
  /** D156 test seams: the channels' feed, the agents' updaters, this machine's copies. */
  /** D224 test seams: how often a running plan looks again, and the night's look. */
  updateAll?: { tickMs?: number; nightEveryMs?: number; tz?: string };
  agents?: { fetch?: ReleaseFetch; sys?: UpdateSys; which?: (c: string) => string | null; detect?: AgentUpdatesDeps["detect"]; loggedIn?: AgentUpdatesDeps["loggedIn"]; exists?: (p: string) => boolean; settleMs?: number; autoEveryMs?: number };
  /** D363 test seams: putting agents on the home (default: the real network and npm, never in tests). */
  /** D363 test seams; D518: signedIn (the agent's own check), waitMs and checkMs (how long a sign-in and a pasted code wait). */
  agentSetup?: { sys?: import("./agent-setup.ts").AgentSetupSys; signedIn?: (h: string) => Promise<import("./harness-probe.ts").SignedIn>; waitMs?: number; checkMs?: number };
  /** D169 test seams: the Mem plugin check on the home (default: the real `nmem`, never in tests). */
  /** D393: test seams for the Mem relay (mem-relay.ts): the home's credential, the upstream fetch, the plugin's folder. */
  memRelay?: { credential?: () => import("./mem-relay.ts").MemCredential | undefined; fetch?: typeof fetch; kitDir?: (harness: string) => string | undefined };
  memPlugins?: { inspectLocal?: () => Promise<Record<string, import("@ducter/protocol").MemPluginView> | undefined>; checkUpdates?: () => Promise<Record<string, string> | undefined>; everyMs?: number; now?: () => number; connected?: () => boolean; connectLocal?: (args: string[]) => Promise<{ code: number; out: string; err: string } | undefined>; /** D597: the direct plugin update on the home (tests: a fake; never the real agents then). */ updateLocal?: (harness: string) => Promise<import("@ducter/protocol/src/mem-plugins.ts").MemUpdateRun | undefined> };
  /** D151 test seams for Ducter's own browser (false: none). */
  browser?: false | Partial<Omit<DucterBrowserOptions, "mcp" | "log" | "tasks" | "decisions" | "persona" | "dataDir">>;
  /** D217: Ducter's phone (用手机); false leaves it out (tests). */
  ownPhone?: false | Partial<Omit<DucterPhoneOptions, "mcp" | "log" | "tasks" | "decisions" | "dataDir">>;
  /** D253: test seams for the person's own phone's loan (its timings). */
  handset?: Partial<Pick<import("./handset/index.ts").HandsetsOptions, "callMs" | "beatMs" | "quietMs" | "lostMs" | "graceMs" | "idleMs" | "recordWaitMs" | "recordAskMs" | "endedMs" | "pauseMs">>;
  /** D235: 用电脑 / Use the computer test seams (a fake cua-driver; false leaves it out). */
  computer?: false | Partial<Omit<ComputerUseOptions, "mcp" | "log" | "tasks" | "dataDir">>;
  /** The machine's platform as Devices sees it (tests: "linux"). */
  platform?: string;
  /** Work over time test seams (D112-D114): fake commands, a lower look floor, the judge. */
  /** D511: the cheap model's reading of a Keep's end (tests and demos pass a fake; else the partner's agent's). */
  /** D883: the reader of a bound channel's posts (tests pass a fake; else the cheapest model once the runner is set). */
  channelDoor?: { judge?: DoorJudge };
  /** D969: the decision port's backend (tests pass a fake; absent under test: no read, every door falls back). */
  decide?: { backend: () => DecideBackend | undefined };
  /** D910: Autos written as skills: where they are, the wake prompt's model, how often to look (fakes in tests; off under test without them). */
  skillAutos?: { list?: () => Promise<string[]>; compile?: (prompt: string) => Promise<string | undefined>; everyMs?: number; me?: () => Promise<string | undefined> };
  /** D1222: the read before a question reaches the person (a fake in tests; else the partner's own model, never in a test). */
  askRead?: (prompt: string) => Promise<{ text: string }>;
  /** D1222: how long an agent waits for one tool call (tests); default per harness (MCP_CALL_WAIT). */
  askCallMs?: number;
  /** D1189: reads whether the person's own words lend their phone (tests: a fake; else a model turn, never in a test). */
  loanAsk?: (prompt: string) => Promise<{ text: string }>;
  /** D1227: finishing a reviewed pull request: what it reads and does on GitHub, and its model turn (fakes in tests). */
  prFinish?: { gh?: GhRun; judge?: FinishJudge };
  /** D1120: reads whether a PR's review passed (a fake in tests). */
  readyJudge?: ReadyJudge;
  /** D1214: what comes next for work that stopped (a fake in tests). */
  nextAsk?: NextAsk;
  /** The list a big piece of work is held to (one-work.md §13), and its check. `on: false`, or DUCTER_PIECES=off, is a way out for an emergency; `check: false` and `ask` are for tests. */
  pieces?: { on?: boolean; check?: boolean; ask?: import("./pieces-ask.ts").PiecesAsk };
  /** D1220: reads what of a message holds (tests pass a fake; none: every message stays whole). */
  holdsAsk?: HoldsAsk;
  /** Tests: only the small model under it, so that the questions are the ones Ducter itself would put. */
  holdsModel?: Parameters<typeof holdsAsk>[0];
  keeps?: { /** D1221 */ wordsAsk?: import("./auto-words.ts").KeepWordsAsk; endAsk?: import("./keeps.ts").KeepEndAsk; roundAsk?: import("./keeps.ts").KeepRoundAsk; movingAsk?: import("./keeps.ts").KeepMovingAsk; rulesAsk?: import("./keeps.ts").KeepRulesAsk; /** D989 (#579): the cheap model that rewrites a routine's brief when the words change. */ briefAsk?: import("./keeps.ts").KeepBriefAsk; /** Experiment (research/277): the examples judge (a fake in tests). */ exampleJudge?: import("./keep-examples.ts").ExampleJudge; /** D650: the read a testable end runs (a fake in tests). */ endLook?: (ref: string, kind: "pr" | "issue") => Promise<"open" | "merged" | "closed" | undefined>; /** D829 (research/266): how a Keep's file is read (a fake in tests; the home's gh otherwise). */ specRead?: import("./keep-specs.ts").SpecReader; specEveryMs?: number; /** D831: the writes (pull requests, statuses); a fake in tests. */ specGit?: import("./auto-git.ts").AutoGit; /** D831: this computer's keeper login (tests pass one; absent: `gh api user`). */ specLogin?: () => Promise<string | undefined>; /** D831 (brief e §3): other Ducters this home knows of (a bare `runs-on` login is then ambiguous). */ specOtherDucters?: () => string[]; /** D854: how an Auto's check runs (a fake in tests; a checkout under the data folder otherwise). */ checkExec?: import("./auto-check.ts").CheckExec; /** D890: sweep bound Autos for a Ready check (default: on, off under test). */ readySweep?: boolean; /** D950: how the home writes a gate pin line here (a fake in tests; under test without one, nothing is written). */ pinWrite?: (line: string) => { ok: true } | { ok: false; error: string } };
  /** D661 (private research, 2026-11-27 §3.3 rule 4): the cheap model's one line per report (tests and demos pass a fake). */
  gists?: { ask?: import("./gists.ts").TaskGistAsk };
  /** D1226 test seam: what writes the names of the tasks that came with none (none in tests). */
  names?: { ask?: NameAsk; settleMs?: number };
  /** D1259 test seam: what reads a doubtful join (none in tests). */
  things?: { ask?: NameAsk; names?: NameAsk; waits?: NameAsk; settleMs?: number };
  /** D661 demo/test seam: false leaves the old board (no derived truth, no gists), for a before shot. */
  truth?: false;
  /** D522 test seam: the slug writer's model (a fake in tests; else the cheapest model of the partner's agent). */
  branchAsk?: (prompt: string) => Promise<string>;
  work?: { exec?: import("@ducter/protocol/src/checks-run.ts").Exec; /** D429 test seam: the move of a late loop to an awake computer (the real one is task_switch's). */ loopsMove?: import("./loops.ts").LoopWhere["move"]; minEveryMs?: number; judgeMinMs?: number; restartLookMs?: number; ownedEveryMs?: number; /** D633: how often outside things are read from GitHub (0/absent in tests: none). */ holdingsEveryMs?: number; defaultZone?: string; judge?: import("./waiters.ts").Judge; connectionFetch?: (url: string, init: RequestInit) => Promise<Response> };
  /** D165 test seams: the cheap triage and the bar (faked in tests; real ones need the runner's harness), the month's budget. */
  proactive?: { triage?: Triage; judge?: FindJudge; drafter?: import("./proactive/reply.ts").Drafter; spotter?: import("./proactive/wider.ts").Spotter; cross?: import("./proactive/cross.ts").CrossAsk; actedExtract?: import("./proactive/acted.ts").ActedExtract; actedAsk?: import("./proactive/acted.ts").ActedAsk; monthTokens?: number; zone?: string };
  /** D458 test seam: a fake Mem the offers read (the partner sets the real one with setMemLook). */
  memLook?: MemLookPort;
  /** D869 phase 2 test seams: a fake Mem the card's Go writes to, and the reading line's pause. */
  moveIn?: { mem?: import("./imports/move-in.ts").MoveInMemoryAdd; readDelayMs?: number };
  /** D276 test seams for 聊天软件 / Chat apps: the adapters against fake servers, the outbox's sleep. */
  channels?: Pick<ChannelDeps, "make" | "sleep" | "gapMs" | "openUrl" | "wechat" | "dingtalk" | "wecom">;
  /**
   * D835 (research/271 §4.4) notes seams (tests pass a scratch vault's folder; the real roots come
   * from Settings and from the Obsidian vaults D341 already reads, joined by core).
   */
  notes?: { roots?: string[] };
  /** D847: the allowed-folder seam (tests pass a scratch folder; the real ones come from Settings). */
  folders?: { roots?: string[] };
}

export interface Core extends CoreApi {
  /** The list a big piece of work is held to, and the check that it goes on; absent while the switch is off. */
  pieces?: import("./pieces.ts").Pieces;
  pieceCheck?: PieceCheck;
  agreed?: Agreed;
  /** The list as clients get it. */
  taskListOf?(taskId: string): TaskListView | undefined;
  /** D277: a chat app reaches the person now (a Mac app's iMessage bridge says on). */
  channelUp(via: string): boolean;
  /** D226: the harness and model the partner thinks with now (triage, the bar and the cheap judge use it). */
  brainInUse(): { harness: HarnessId; model?: string };
  /** D300: Done for you, as the eval grades what went out. */
  did: ReturnType<typeof createDid>;
  log: SqliteLog;
  tasks: CoreRegistry;
  mcp: CoreMcpHub;
  decisions: Decisions;
  living: Living;
  /** D653: one living card per subject (research/244 rules 1 and 8). */
  subjects: Subjects;
  devices: DeviceAuth;
  workers: Workers;
  /** 你的设备和本事 / Your devices and abilities. */
  devicesView: DevicesView;
  waiters: Waiters;
  /** Waiters, until loops and routines (D112-D114). */
  work: Work;
  /** D829 (research/266): Keeps declared in a file (export, adopt, the one-way read). */
  keepSpecs?: import("./keep-specs.ts").KeepSpecs;
  /** D928: the Autos kept as skills (export reads them as the files they are). */
  skillAutos: import("./skill-autos.ts").SkillAutos;
  /** D890: 准备好了吗 / Ready check (tests and demos start one themselves). */
  autoReady?: import("./auto-ready.ts").AutoReadies;
  /** D633: open hand-offs' PRs and issues read from GitHub (start, hourly; tests call sweep). */
  holdings: Holdings;
  /** D627: freeze this home for a move, ask how it stands, lift the freeze. */
  move: MoveControl;
  /** D627: the New task path (the freeze refuses it; the app and tests use it). */
  newTask: { open(input: NewTaskInput): Promise<NewTaskResult> };
  /** D599: one-time-code sign-in cards, looked at by their CLI's own check. */
  deviceSignIn: import("./device-signin.ts").DeviceSignIn;
  /** D285, D427: 一直在跑的 / Ongoing (routines and tasks in rounds, their health). */
  ongoing: import("./ongoing.ts").Ongoing;
  push: PushStore;
  pusher: Pusher;
  /** D276: 聊天软件 / Chat apps (channels/). */
  channels: Channels;
  /** The partner's settings (D71). */
  settings: SettingsStore;
  /** D205: the persona's Bridge connection (bridge-link.ts). */
  bridgeLink: import("./bridge-link.ts").BridgeLink;
  /** 你的规则 / Your rules and who does the tasks (D89). */
  rules: RulesStore;
  /** D837: a teammate's ask to hand work to an Auto, and the quiet rule that takes it. */
  teamHands: TeamHands;
  /** D381: 置顶 / Pinned, at the top of the default conversation. */
  pins: PinsStore;
  /** D405: 小应用 / Apps the partner made for the person (apps.ts). */
  apps: AppsStore;
  /** D379: who does which work, said and never saved as a rule. */
  said: SaidStore;
  /** D413: 不用问我的 / Without asking: what the person said may go without asking. */
  standing: StandingStore;
  loadout: Loadout;
  /** D830: source plugins, public places Ducter reads (Hacker News). */
  sources: SourcesStore;
  /** D941: connector plugins, an account reached through one MCP server (added through the broker). */
  connectors: ConnectorsStore;
  /** The user's connections (D96). */
  connections: ConnectionsStore;
  /** D193: phone calls through the calling connection. */
  phone: Phone;
  /** D218: calls from the owner's own phone and number. */
  ownNumber: import("./phone-own/index.ts").OwnPhone;
  /** D165: what Ducter notices in them, and how it says so. */
  proactive: Proactive;
  /** D222: the person's calendars as one day, and changes behind a Go. */
  calendar: Calendar;
  /** D341: 待办来源 / To-do sources: the person's to-dos in other apps and the tasks bound to them. */
  taskSources: TaskSources;
  /** D360: groups of tasks that are one piece of work, and the members held in line. */
  taskGroups: TaskGroups;
  /** D426: what one message asked for, line by line, under it; and the hold on single lines' successes. */
  asks: Asks;
  /** D299: the sessions the person ran in their own agents here; D376: found and carried on from the conversation. */
  outside: import("./outside.ts").Outside;
  /** D809: 交给 Ducter / Hand it to Ducter: conversations handed over, waiting for them to close where they run. */
  handovers: import("./handovers.ts").Handovers;
  /** D383: 给你做的 / Made for you: what Ducter made, found again by words, kind and time (read from the Log). */
  made: Made;
  /** D566: what Ducter made, kept in the person's Nowledge Mem (on a tap, the partner's word, or the Settings default). */
  memFiles: MemFiles;
  /** D391: 做过的事 / Past tasks for the partner (task_find), and 从这一步重来 / Redo from here (task_fork). */
  past: import("./past.ts").Past;
  /** D609: a hand-off as one record with an owner, keyed by sender + receiver + item. */
  handoffs: import("./handoffs.ts").Handoffs;
  /** D285: the person's marks on tasks (a star, a name; D514: keep the working copy). */
  marks: import("./past.ts").Marks;
  redo: import("./redo.ts").Redo;
  /** What each repo task changed so far (D128). */
  changes: Changes;
  /** D148: updating devices in place, and the newest release. */
  updates: Updates;
  release: ReleaseWatch;
  /** D156: the AI agents' own versions and their updates. */
  agents: AgentUpdates;
  /** D224: 全部更新 / Update all. */
  updateAll: UpdateAll;
  /** D169: Nowledge Mem's plugin in each device's own agents. */
  memPlugins: MemPlugins;
  /** D151: Ducter's own browser. */
  ducterBrowser?: DucterBrowser;
  /** D217: Ducter's phone (用手机). */
  ducterPhone?: DucterPhone;
  /** D238: the person's own phones (用这台手机). */
  handsets: import("./handset/index.ts").Handsets;
  /** D235: 用电脑 / Use the computer. */
  computer?: ComputerUse;
  /** D191: 密码和银行卡 / Passwords & cards (D336; Autofill in code). */
  autofill: Autofill;
  /** D539: keys copied between the person's computers. */
  keyCopy: import("./key-copy.ts").KeyCopy;
  bringFiles: import("./bring-files.ts").BringFiles;
  port: number;
  url: string; // ws URL for clients
  /** D673: the looks (Settings › Plugins); D741: the dev look over them. */
  themes: import("./plugins/theme.ts").ThemeRuntime;
  /** issue #343: the person's own local ACP agents (plugins, kind `agent`). */
  pluginAgents: import("./plugins/agent.ts").AgentPluginRuntime;
  setRunner(r: Runner): void;
  /** D1161: the runner as everything beside it has it: nothing reaches a session the person has in their terminal. */
  inTerminal?: import("./in-terminal.ts").InTerminal;
  /** D228: 从外面连 / From outside (the tunnel and its guided setup). */
  anywhere: AnywhereCtl;
  setPartner(p: Partner): void;
  /** D524: memory is low: drop what can be read again (the outside agents' session records). */
  shedCaches(): void;
  /** D1242: Ducter is up: what its start held of the Log is let go, and what waited for a quiet moment begins. */
  started(): void;
  /** D1210: how this process stops when it is sent to another computer, and (D1300) when a newer one starts in its place (main.ts). */
  onStill(fn: (why?: "update") => void): void;
  stop(): Promise<void>;
  /** D309: 伙伴们 / Partners. */
  partners: Partners;
  /** D808 (#374): a partner makes a partner: the drawing tasks, their cards and the Add it. */
  partnerDrafts: PartnerDrafts;
  settingTalk: SettingTalk;
  /** D856: a Slack channel bound to an Auto's inbox (channel-bind.ts). */
  channelBind: ChannelBind;
  /** #374: validated custom clay figure packs under <dataDir>/figures/. */
  customFigures: CustomFigures;
  /**
   * D312: how another partner's session is made (main.ts: createPartner on its view). Each one
   * starts on its first trigger (or at once when it ran before, so a restart picks up what it
   * was doing) and parks itself when idle, like the default.
   */
  setPartnerFactory(make: PartnerFactory): void;
  /** D312: the core another partner's session runs on (tests, the eval). */
  partnerView(id: string): CoreApi;
  /** D312: another partner's own folder (session state, its Mem identity): <dataDir>/partners/<id>. */
  partnerDir(id: string): string;
  /** D312: its Mem identity, once bound (main.ts binds it when Mem is on). */
  setPartnerMem(id: string, mem: MemIdentity | undefined): void;
  /** D312: the other partners' sessions running now, by id (tests). */
  partnerSessions(): Map<string, Partner>;
  /** D486: another partner's own Mem bundle as identity text (main.ts reads it at its session's start). */
  setPartnerBundle(id: string, text: string | undefined): void;
  /** D538: the Mem client the person's computer rules are mirrored through, while Mem is on (main.ts). */
  setPlacementMem?(c: PlacementMemClient | undefined): void;
  /** D486: removes another partner: its session ends, its conversation stays, its tasks become the default's. */
  removePartner(id: string): { ok: true } | { ok: false; error: PartnerError };
}

/** D312: makes another partner's session on its own view of core. */
export type PartnerFactory = (view: CoreApi, id: string, o: { dir: string; boot: boolean }) => Partner | Promise<Partner>;

export const defaultDataDir = () => process.env.DUCTER_DATA_DIR || join(homedir(), ".ducter");

// #295: the harnesses with an OAR skills reader (research/224 §1: every runtime has skills,
// commands, mcpServers and tools readers; Dim's has no inventory at all). The fallback for the
// partner's / Your skills before the home's probe first reports what is installed.
const SKILL_READER_HARNESSES: readonly string[] = HARNESS_IDS.filter((h) => h !== "dim" && h !== "bub");

/** D587: a done report made in a turn the person opened with their own words in the task. */
export const directDone = (r: Bodies["report"]): boolean => r.state === "done" && !!r.direct;

/** Events that wake the partner (principle 6): user messages, resolutions, non-progress reports, fired waiters. */
export function triggersPartner(e: LogEvent, decisionFor?: (id: string) => Bodies["decision"] | undefined): boolean {
  if (e.kind === "user_msg") return true;
  // D837: a teammate in a chat-app thread @-mentioned the partner: it judges whether it is a
  // hand-off ask (and nothing else), so the teammate's words wake one turn.
  if (e.kind === "chat_other") return true;
  // D623: code found what was set up on the day after; the partner says it in its own words.
  if (e.kind === "day_after") return true;
  // D380: a quick web look came back (its answer, or why a browsing task should take it).
  if (e.kind === "web_look") return (e.body as Bodies["web_look"]).state !== "looking";
  // D659 (#257): a staged write's own outcome wakes the partner, never the answer line (which
  // arrives before the write runs). Done, failed and held all carry what actually happened.
  if (e.kind === "connection_call") {
    const c = e.body as Bodies["connection_call"];
    // D832 (research/271 §4.1): a send in the person's own words wakes the partner when it never
    // went: it failed, or the person took it back in its window (the partner acknowledges in one line).
    if (c.words) return c.state === "failed" || c.state === "denied";
    if (!c.staged || !c.decisionId || !["done", "failed", "held"].includes(c.state)) return false;
    return c.wake === "none" ? false : c.wake === "quietDone" ? c.state !== "done" : c.wake === "fail" ? c.state === "failed" : true;
  }
  // D236: a question answered by a reply wakes it through the reply, which says so.
  // D481: a question closed by what happened (by "ended") wakes nobody.
  // D499: one Ducter said Go to for them (by "said") came from the partner's own turn: it wakes nobody.
  // D585: one closed by the person's own words in the task (inTask) wakes nobody: the task heard them.
  // D712: a task's own question answered is carried out by that task; the partner waits for its
  // report and never wakes to speak a pre-Go status of the answer (answer-wake.ts).
  if (e.kind === "decision_resolved") {
    const r = e.body as Bodies["decision_resolved"];
    if (r.write) return false; // the write's outcome (the connection_call) is the wake
    return !r.msgSeq && !r.inTask && r.by !== "ended" && r.by !== "said" && answerWakesPartner(decisionFor?.(r.decisionId), r);
  }
  // D341: new to-dos in a source the person wants told (or taken under the standing go); a write
  // they said Go to that didn't go through. A to-do closed by someone else while its task runs is a
  // fact the partner judges (research/244 §5.3); one already handled or a finished task logs none.
  if (e.kind === "source_seen") {
    const b = e.body as Bodies["source_seen"];
    // research/244 rule 5: an offer is a card of code's own (Go takes them); the partner is not
    // woken to say a bubble question over it.
    if (b.change === "new" && (b.offered || b.coveredBy)) return false;
    return b.change === "new" || b.change === "closed";
  }
  if (e.kind === "source_write") {
    const w = e.body as Bodies["source_write"];
    return w.state === "failed" && w.by === "go";
  }
  if (e.kind === "waiter") {
    const w = e.body as Bodies["waiter"];
    // A routine's watch starts a run; a task's own check wakes that task, not the partner.
    if (w.routineId) return false;
    // D297: a task waiting on its agent's limit is the task's own wait; the partner hears it only
    // when it matters (no reset time and nobody else to take it), once.
    if (w.limit) return w.state === "armed" && !!w.limit.tell;
    if (w.wakes === "task") return false; // D267: the task's own timer wakes the task
    // D483: a task's own wait that runs out goes back to the task, which decides; the partner hears its report.
    if (w.state === "expired") return !w.taskId;
    // D145: it can no longer come true (a check failed): said once, by the partner.
    if (w.state === "cancelled" && w.unmet && e.origin === "waiter" && !w.taskId) return true;
    return w.state === "fired" && !(w.taskId && (w.check || w.event));
  }
  // An `until` loop that ends (met or stopped short) is said once, by the partner (D113).
  if (e.kind === "until" && (e.body as Bodies["until"]).state === "on") return !!(e.body as Bodies["until"]).tell; // D1175
  if (e.kind === "until") return (e.body as Bodies["until"]).state !== "on" && (e.body as Bodies["until"]).stop !== "user";
  // A routine Ducter paused by itself (failures, unread, budget) is said once (D114); one that
  // keeps hitting an account error, and then works again, is said once each (D245).
  if (e.kind === "routine") {
    const r = e.body as Bodies["routine"];
    if (r.news) return r.state === "active";
    return r.state === "paused" && r.pausedBy === "system" && r.pauseReason !== "review";
  }
  // D587: a done made in a turn the person opened in the task (direct) wakes nobody: they read it
  // there, the card says it, and an ask it carries is its own card.
  // A progress report wakes it only when it shows files (D746): they reach the conversation only with a turn.
  if (e.kind === "report") return reportMayWake(e.body as Bodies["report"]);
  // D1182: an Auto whose rounds stay at one place: the partner looks into it before the person hears anything.
  if (e.kind === "keep_stuck") return true;
  if (e.kind === "keep_words_failed") return true; // D1221
  if (e.kind === "letter_old") return true; // D1265
  if (e.kind === "disk_kept") return true; // D1303
  // D1214: a task told twice what comes next, with nothing moved.
  if (e.kind === "next_step") return !!(e.body as Bodies["next_step"]).stuck;
  if (e.kind === "task_talk") return !!(e.body as Bodies["task_talk"]).stuck; // D1225
  // D473: a failure Ducter couldn't mend by itself goes to the partner to rethink, with what was tried.
  if (e.kind === "mend") return (e.body as Bodies["mend"]).rung === "rethink";
  // An incoming Bridge message wakes the partner, unless it was set aside or predates Bridge (D170).
  // Ducter's own traffic is not conversation (research/244 §5.2): a helper's reply in a local
  // hand-off thread wakes nobody. A local hand-off itself still wakes the partner to open the
  // helper's task, but that turn says nothing to the person (partner.ts's `internal` turn).
  if (e.kind === "bridge_msg") {
    const b = e.body as Bodies["bridge_msg"];
    if (b.direction !== "in" || b.state) return false;
    return !(b.local && b.inReplyTo);
  }
  // The second switch the same way: the partner offers a rule once (loadout.ts).
  if (isRuleHint(e)) return true;
  // D193: a call that ended on its own (not the owner's hang-up or Not now) is said once.
  if (e.kind === "phone_call") return callWakes(e.body as Bodies["phone_call"]);
  return false;
}

export { sameOriginWs };

/**
 * D955: the address a socket's client reached the home at, from its upgrade's Origin (a
 * browser's page origin; the Mac app sends the address it dialed). Only a bare http(s) origin.
 */
export function wsOrigin(req: Request): string | undefined {
  const o = req.headers.get("origin");
  if (!o) return;
  try {
    const u = new URL(o);
    if (u.protocol !== "http:" && u.protocol !== "https:") return;
    return u.origin;
  } catch {
    return;
  }
}

function loadSecret(dataDir: string): string {
  const p = join(dataDir, "mcp.secret");
  if (existsSync(p)) return readFileSync(p, "utf8").trim();
  const s = randomBytes(32).toString("base64url");
  writeFileSync(p, s, { mode: 0o600 });
  chmodSync(p, 0o600);
  return s;
}

/** D596: a GitHub clone address's owner and owner/repo, lower case (undefined: not GitHub's shape). */
export function repoOfClone(clone: string): { owner: string; repo: string } | undefined {
  const m = clone.match(/^(?:https?:\/\/github\.com\/|git@github\.com:)?([A-Za-z0-9][\w.-]*)\/([\w.-]+?)(?:\.git)?\/?$/);
  return m ? { owner: m[1]!.toLowerCase(), repo: `${m[1]}/${m[2]}`.toLowerCase() } : undefined;
}

export function startCore(opts: CoreOptions = {}): Core {
  const dataDir = opts.dataDir ?? defaultDataDir();
  // D621, D1210: never two homes. A folder that was received, is being sent or has let go would be a
  // second Ducter on the same chat apps, routines and Bridge mailbox (design/move.md §5a).
  settleMove(dataDir); // what was let in beside it takes its place first (D1211)
  const why = cantRun(dataDir);
  if (why) throw new Error(why);
  refuseNewerLog(join(dataDir, "ducter.db")); // D1300: an older Ducter leaves the folder as it is
  // D1212: what Try again found goes in now, with nothing open. It never keeps Ducter from starting.
  try {
    settleAgain(dataDir);
  } catch (e) {
    console.warn("[backup] what was found:", (e as Error).message);
  }
  ensureLocalKey(dataDir);
  // Owner-only when we create it: it holds the Log, worktrees, browser profiles, the key file.
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  // An existing dir from an older install (0755/0775) is tightened too, when it is ours.
  try {
    const st = statSync(dataDir);
    if (process.getuid && st.uid === process.getuid() && (st.mode & 0o077) !== 0) chmodSync(dataDir, 0o700);
  } catch {
    /* not ours or not a plain dir: leave it */
  }
  // D102: keys live in <dataDir>/keys.env (0600), read only by the code that passes each one to
  // its harness. Keys an older install left in <dataDir>/env move there, and any a server's unit
  // already loaded from that file leave this process's environment.
  try {
    const moved = migrateKeys(dataDir).moved;
    if (moved.length) console.log(`[ducter] moved ${moved.length} key(s) from ${join(dataDir, "env")} to ${join(dataDir, "keys.env")}`);
    scrubKeysFromEnv(readKeys(dataDir));
  } catch (err) {
    console.warn(`[ducter] could not move keys to keys.env: ${(err as Error).message}`);
  }
  const clock = opts.clock ?? realClock;
  // D627: the work's own clock, which a move freezes without touching a running turn's timers.
  const workClock = new HeldClock(clock);
  let frozen = false;
  let backupsRef: BackupDoor | undefined; // D1212
  let stillFn: ((why?: "update") => void) | undefined; // D1210: how this process stops being the home (main.ts)
  const persona = opts.persona ?? { id: "default", name: "Ducter", identity: DEFAULT_IDENTITY };

  const log = openLog({ path: join(dataDir, "ducter.db"), persona: persona.id, clock, starting: true });
  const lettersUpTo = lettersBefore(dataDir, log.head(), ({ opId, seq }) => log.read({ fromSeq: seq, limit: 1 }).some((e) => e.seq === seq && (e.body as { opId?: string }).opId === opId)); // D1265: before anything new is written
  const lostUpTo = logCameBack(dataDir, log.head()); // D1303: so is this
  // D591: every one of Ducter's own looks (judges, second looks, reads, Keep checks) says what it used.
  const lookUsed: LookUsed = (u) => void log.append({ stream: "looks", origin: "system", kind: "look_used", body: u });
  const tasks = createRegistry(log, clock, () => settings.get().quiet?.tz ?? opts.work?.defaultZone);
  let runner: Runner | undefined;
  let partner: Partner | undefined;
  const push = openPushStore(dataDir);
  // D763 phase 2 (Option A): the partner's tools and stores may name an installed & consented ACP
  // agent by id. The readers resolve lazily (agentPlugins/workers are assembled later). Only a remote
  // online worker may stand in for a missing Home plugin: Home's launch result is authoritative for
  // its consent, manifest hash and capability checks, even if its device row also lists the id.
  const taskAgentCheck = {
    agents: { launch: (id: string) => agentPlugins.launch(id) },
    onDevices: (id: string) => (workersRef?.list() ?? []).some((w) => w.online && w.harnesses?.some((h) => h.id === id)),
  };
  const allowTaskAgent = (id: string) => !taskAgentError(id, taskAgentCheck);
  // D1022: whether quick calls are made here (a chat app linked, or several partners), set once both exist.
  let decideUsed = () => false;
  const settings = openSettings({ dataDir, log, push, persona, memoryPinnedOff: process.env.DUCTER_MEMORY === "off", allowAgent: allowTaskAgent, decideUsed: () => decideUsed(), taskComputers: () => (workersRef ? whereComputers().map((c) => c.id) : undefined) });
  // D969 (research/299): the decision port at the chat-app doors. The person's own
  // agent on its cheapest model by default (tool-less, its own folder, once the runner is up); Jev
  // only when offered, switched on and given the person's own key. Every read is logged
  // (`decide_read`, the looks stream), never with the words. Under test only a passed backend reads.
  // D1200: the person waits on this one, so its session is opened ahead (`readyToRead`, below).
  let workAsk: HarnessAsk | undefined;
  const decideModel = modelBackend(
    (door, system) => door === "work" ? workReader() : createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: () => brainInUse(), dataDir, cheap: true, dir: door === "door" ? "channel-door" : door === "answer" ? "thread-answer" : door === "route" ? "route-read" : door === "folder" ? "folder-read" : door === "reply" ? "reply-read" : "mention-read", timeoutMs: DECIDE_TIMEOUT_MS, system }),
    () => judgeModel(brainInUse().harness, brainInUse().model),
  );
  const workReader = () => (workAsk ??= createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: () => brainInUse(), dataDir, cheap: true, dir: "work-read", timeoutMs: DECIDE_TIMEOUT_MS, system: WORK_SYSTEM }));
  const decideJev = jevBackend(createJev({ key: () => settings.jevKey(), ...(process.env.DUCTER_JEV_MODEL ? { model: process.env.DUCTER_JEV_MODEL } : {}) }));
  const decideGemini = geminiDecisionBackend(
    createGeminiDecision({
      key: () => settings.geminiDecideKey(),
      ...(process.env.DUCTER_GEMINI_DECISION_BASE ? { base: process.env.DUCTER_GEMINI_DECISION_BASE } : {}),
      ...(process.env.DUCTER_GEMINI_DECISION_MODEL ? { model: process.env.DUCTER_GEMINI_DECISION_MODEL } : {}),
    }),
  );
  const decide = createDecide({
    backend: () => {
      if (opts.decide) return opts.decide.backend();
      if (process.env.NODE_ENV === "test" || !runner) return undefined;
      const which = settings.decideBackend();
      return which === "gemini" ? decideGemini : which === "jev" ? decideJev : decideModel;
    },
    now: () => clock.now(),
    log: (b) => void log.append({ stream: "looks", origin: "system", kind: "decide_read", body: b }),
    // Typed decision models answer in well under a second; the cheapest model through a fresh harness in ~6 s (research/299 E1/E2).
    timeoutMs: (b) => (b === "jev" ? JEV_TIMEOUT_MS : b === "gemini" ? GEMINI_DECISION_TIMEOUT_MS : DECIDE_TIMEOUT_MS),
  });
  // D309: the partners on this home (the default is persona; more only in the preview).
  const customFigures = openCustomFigures({ dataDir });
  // D1279: what is worked out for On hand is kept with what it was read from.
  const kept = createKept({
    clock,
    wrong: (w) =>
      queueMicrotask(() => {
        // after what is being drawn, which only reads
        try {
          log.append({ stream: "looks", origin: "system", kind: "kept_wrong", body: w });
        } catch {} // closing down
      }),
  });
  const partners = openPartners({ kept, dataDir, log, persona, customFigures, allowAgent: allowTaskAgent, ...(opts.partners !== undefined ? { on: opts.partners } : {}) });
  // D312: whose an event is, and where core's own writes to the conversation go: a write that
  // belongs to another partner's task, question, wait, call or routine (or is made while that
  // partner's tool call is handled) lands in that partner's conversation. One partner: as before.
  const isOther = (id: string | undefined) => !!id && id !== DEFAULT_PARTNER && id !== persona.id && partners.has(id);
  // D312/D546: whether a Keep's persona belongs to a partner (absent and a removed partner are the default's).
  const isOf = (p: string | undefined, want: string) => (want === persona.id ? !isOther(p) : p === want);
  /** D631 (#243): the plain name a refusal says for a Keep's owner. */
  const keepOwnerName = (p: string | undefined) => (isOther(p) ? partners.nameOf(p!) : persona.name);
  const whose = createWhose({ log, tasks, isOther });
  /** #407: the conversation a task's words are read in: its partner's (each keeps its own read position). */
  const conversationOfTask = (taskId: string) => channelOf(whose.ofTask(taskId));
  if (partners.on()) {
    const append = log.append.bind(log);
    log.append = ((input: Parameters<typeof append>[0]) => append(whose.route(input))) as typeof log.append;
    log.subscribe(whose.learn);
  }
  let limitsDecorate = (o: OnHand) => o; // D297: set once the limit waits are made (below)
  // D809: conversations handed to Ducter, shown on Tasks as task-less waits (set once made, below).
  let handoversRef: import("./handovers.ts").Handovers | undefined;
  /** D292: the conversation's language now (the setting, else what the person writes in, else English). */
  const langNow = (): LangTag => talkLang(settings, log) ?? "en";
  let stallsRef: Stalls | undefined; // D1164: set below, once its deciders are
  let workRef: Work | undefined; // set below: until loops hold their tries' done reports (D113)
  let channelDoorRef: ChannelDoor | undefined; // D883: set once the door is made (below); decisions asks it (D939 H)
  let alwaysRef: Always | undefined; // D601: set below, once the standing store and the tasks' owners are
  // D780, D939, D1065: a step Ducter takes for a task through its own git and gh, read back.
  // by: taken with no tap, on what they said before (D1222): its record and its task say so, and it stops when that no longer holds.
  const takeStep = async (taskId: string, step: import("@ducter/protocol/src/untrusted.ts").GatedStep, target: Target, words: string, still: () => boolean, by?: { quote?: string }): Promise<{ ok: boolean; text: string; ref?: string; over?: true }> => {
    const { at, to } = target;
    const first = to ? target.first : undefined;
    // Right before each try: what the person did meanwhile counts for the next one.
    const ended = { ok: false, over: true as const, text: by ? "Nothing more was tried: the user said or changed something meanwhile." : `Nothing more goes out on that Go: the user did something to this task since they gave it. If the step is still right, ask with step ${step} again and they decide.` };
    if (!still()) return ended;
    const on = by ? "with no tap, inside work the user handed over" : "on the user's Go";
    // D1065, D1118: ready for review: the open PRs of the task's own that the card named, by Ducter's gh, read back from GitHub.
    if (step === "pr_ready") {
      const owned = workRef?.owned.of(taskId) ?? [];
      const prs = readyOnGo(owned, words);
      const ready = runner?.markReady?.bind(runner);
      if (!ready) return { ok: false, text: "Ducter couldn't mark the PR ready from here right now: nothing changed. Say so in your report." };
      if (owned.length && !prs.length) return { ok: false, text: `This task owns ${owned.length} open PRs (${owned.join(", ")}) and the question named none of them, so nothing was marked ready. Ask with step pr_ready again, naming the PR by its number in the question.` };
      if (!prs.length) return { ok: false, text: "Ducter knows of no open PR this task owns, so nothing was marked ready. Declare it in your checkpoint's owns (owner/repo#123), then ask with step pr_ready once more; the user's Go stands for it." };
      const res = await Promise.all(prs.map((pr) => ready(taskId, pr).catch((err: Error) => ({ ok: false, message: err.message, ref: undefined as string | undefined }))));
      const done = res.filter((r) => r.ok && r.ref);
      for (const r of done) log.append({ stream: "channel", origin: "system", kind: "job_status", body: { jobId: `ready_${taskId}`, taskId, state: "done", text: `Ducter marked this task's PR ready for review on the user's Go: ${r.ref}`, ref: r.ref } });
      const failed = res.filter((r) => !(r.ok && r.ref)).map((r) => r.message);
      if (!failed.length) return { ok: true, text: `Done on the user's Go: ${done.map((r) => r.message).join(" ")} Carry on: its review and CI are yours to follow; merging stays the user's.` };
      log.append({ stream: "channel", origin: "system", kind: "job_status", body: { jobId: `ready_${taskId}`, taskId, state: "failed", text: `On the user's Go, Ducter couldn't mark this task's PR ready: ${failed.join(" ")}` } });
      return { ok: false, text: `${done.length ? `${done.map((r) => r.message).join(" ")} But ` : ""}Ducter couldn't mark it ready: ${failed.join(" ")} That is Ducter's to mend, not a new question for the user: if you can fix the cause, ask with step pr_ready once more and Ducter takes it on the same Go; else report blocked with this.` };
    }
    if (!runner?.pushBranch || !runner.openPr) return { ok: false, text: "Ducter couldn't push from here right now: nothing went out. Say so in your report." };
    const rn = runner as Required<Pick<Runner, "pushBranch" | "openPr">>;
    const place = tasks.get(taskId)?.place;
    const own = place?.kind === "repo" && !!place.branch;
    type Way = { what: string; run: () => Promise<{ ok: boolean; message: string; ref?: string; sha?: string; elsewhere?: true }> };
    if (own && !at && target.branch !== place.branch) return { ok: false, over: true, text: `This task's branch is ${place.branch} now, not ${target.branch ?? "the one"} the user's Go was for: nothing was pushed. Ask with step ${step} again.` };
    // D1277: one way, the target of the card: the clone the question named, or the task's own branch. Never the other in its place.
    const way: Way = at
      ? { what: step === "pr_open" ? "pushing the clone the question named and opening its PR" : "pushing the clone the question named", run: () => rn.pushBranch(taskId, { at, ...(step === "pr_open" ? { pr: true } : {}), ...(own ? { fromClone: true } : {}) }, to, first) }
      : step === "pr_open" ? { what: "opening the PR from the task's own branch", run: () => rn.openPr(taskId, { ready: false, ...(to ? { to } : {}) }) } : { what: "pushing the task's own branch", run: () => rn.pushBranch(taskId, undefined, to, first) };
    // The card said no destination, so nobody said Go to one.
    if (!by && !to) return { ok: false, over: true, text: `Nothing was pushed: the card couldn't say which repository this goes to, so the user's Go was for none. Ask with step ${step} again; Ducter reads where it goes as you ask, and says it on the card.` };
    // D973: done only with what came back (the PR's link, the commit the remote holds).
    const back = (r: { ok: boolean; ref?: string; sha?: string }) => (r.ok ? (step === "pr_open" ? prLink(r.ref) : readBack(r.sha)) : undefined);
    // Before anyone is asked again (self-repair.md, D473): the same once more (an open PR for the head is found, a
    // branch already there isn't pushed twice).
    const tried: { what: string; said: string }[] = [];
    for (let n = 0; n < 2; n++) {
      if (!still()) return ended;
      const r = await way.run().catch((err: Error) => ({ ok: false, message: err.message }) as Awaited<ReturnType<Way["run"]>>);
      // The Go was for the repository on its card.
      if (r.elsewhere) return { ok: false, over: true, text: `${r.message} The user's Go was for the repository on its card, so it doesn't cover this. If it is meant to go there, ask with step ${step} again, naming the repository in the question.` };
      const got = back(r);
      if (got) {
        if (step === "pr_open") log.append({ stream: "channel", origin: "system", kind: "job_status", body: { jobId: `pr_${taskId}`, taskId, state: "done", text: `Ducter opened this task's draft PR ${on}: ${got}`, act: "open_pr", ref: got, ...(by ? { by: "rule" as const, ...(by.quote ? { said: by.quote } : {}) } : {}) } });
        const again = tried.length ? ` (Ducter's first try didn't go: ${tried[tried.length - 1]!.said} It tried again by itself.)` : "";
        return { ok: true, text: `Done ${by ? `by Ducter, ${on}${by.quote ? ` ("${by.quote}")` : ""}` : on}: ${r.message}${step === "pr_open" ? ` ${got}` : ""}${again} Carry on; anything else that goes out still asks the same way.`, ...(step === "pr_open" ? { ref: got } : {}) };
      }
      tried.push({ what: way.what, said: r.ok ? `${r.message} No ${step === "pr_open" ? "PR link" : "commit"} came back from GitHub.` : r.message });
    }
    // Nothing went out after every way: one honest line, Ducter's own, never a success.
    const list = tried.map((t) => `${t.what}: ${t.said}`).join(" Then ");
    log.append({ stream: "channel", origin: "system", kind: "job_status", body: { jobId: `${step === "pr_open" ? "pr" : "push"}_${taskId}`, taskId, state: "failed", text: `${by ? "Inside work the user handed over" : "On the user's Go"}, Ducter couldn't ${step === "pr_open" ? "open this task's PR" : "push this task's branch"}. It tried ${list}` } });
    if (by) return { ok: false, text: `It didn't go out. Ducter tried ${list}` };
    return {
      ok: false,
      text: `It didn't go out, and that is Ducter's to mend, not a new question for the user. Ducter tried ${list} The user's Go still stands for this step: if you can fix the cause (commit, rebase), do, then ask with the same step once more and Ducter takes it on that Go without a new card. If you can't, report blocked with what Ducter tried; never ask the user for another Go on it.`,
    };
  };
  let standingRef: StandingStore | undefined;
  let onHandAwayRef: ReturnType<typeof createOnHandAway> | undefined;
  const decisions = createDecisions({
    log,
    tasks,
    clock,
    // DUCTER_DECISION_DEFAULT_MS: how long a reversible default waits (soak runs and demos use seconds).
    defaultDelayMs: opts.defaultDelayMs ?? (Number(process.env.DUCTER_DECISION_DEFAULT_MS) || undefined),
    delayMs: () => settings.defaultAfterMs(),
    asksFirst: (taskId) => !!standingRef?.asksFirst(taskId), // D1222
    holds: (taskId) => Boolean(workRef?.untils.active(taskId)),
    rests: (taskId) => Boolean(workRef?.waiters.views().some((w) => wakesTask(w, taskId) && w.state === "armed")),
    keeps: (taskId) => Boolean(workRef?.loops.keeps(taskId)),
    awaits: (taskId) => workRef?.waiters.views().find((w) => w.taskId === taskId && w.state === "armed" && !w.limit && !w.watch && (w.check || w.event || w.judge))?.reason,
    rounds: (taskId) => Boolean(workRef?.routines.goalOf(taskId)),
    dress: (d, step) => alwaysRef?.dress(d, step) ?? {},
    // D780: a task that started from untrusted content: on the person's own Go, Ducter pushes its
    // branch (and opens a draft PR) through its own git, never the task's gated environment.
    // D939 (research/304 row 6): from the task's own clone in its scratch folder, when its question named one.
    takeStep: (taskId, step, target, words, still) => takeStep(taskId, step, target, words, still),
    // D939 (H): an Auto's run (a bound channel's item) hears that a card's answer never narrows its file.
    autoRun: (taskId) => !!channelDoorRef?.taskOf(taskId),
    away: (taskId) => !!onHandAwayRef?.isTask(taskId), // D1292
    onDecision: async (taskId, text, r) => {
      if (!runner) return console.warn(`[core] no runner: decision for ${taskId} not forwarded`);
      // D284: a Go relayed is Ducter's words, a reply the person's. #363: an answer: nobody hears a
      // throw here, so the runner never loses it (held for the next words, or for its computer) and
      // makes the card true when it can't carry on; the throw that still comes is only logged.
      await runner.send(taskId, text, undefined, forwardFrom(r), undefined, undefined, r.by === "default" || r.by === "standin" ? { cause: "result", answer: true } : { cause: "answer" }); // D1254: nobody answered: its turn is not the person's
    },
  });
  // D815: 说一声就改: what the partner can set by talk, and the floor card's Go, through settings.set.
  const settingTalk = createSettingTalk({ settings, log, decisions: () => decisions, lang: langNow, rules: () => rules });
  const living = createLiving({ log, tasks, decisions, clock, partnerHears: () => !!partner, ...(partners.on() ? { streamOf: (c: TaskCard) => channelOf(whose.ofTask(c.taskId)) } : {}) });
  const mcpSecret = loadSecret(dataDir);
  // D1100: tool calls from other computers' agents, by their id (design/link.md).
  const callStore = openLinkStore(join(dataDir, "calls.db"), { keepMs: 10 * 60_000 });
  const mcp = createMcpHub({ secret: mcpSecret, calls: callStore.ledger });
  registerCoreTools(mcp, log, tasks, partners.on() ? whose : undefined, (id) => {
    const v = listViewOf(id);
    const of = (at: string) => v!.items.filter((i) => i.at === at && !isMade(i)).map((i) => ({ name: i.name, state: i.state, ...(i.note ? { note: i.note } : {}), ...(i.after?.length ? { after: i.after } : {}) }));
    return v && { agreed: (v.agreed?.lines ?? []).map((l) => ({ text: l.text, at: l.at })), done: v.made ?? 0, left: v.done + v.left - (v.made ?? 0), stands: v.given ? (v.done + v.left > (v.made ?? 0) ? "over by its maker's word, with things it did not do" : "all of it handed over, the user hasn't said yet that it is good") : v.rest, list: { now: of("now"), begun: of("begun"), next: of("next"), done: v.items.filter(isMade).map((i) => i.name) } };
  });
  // D486: make, pass to and rename partners from the conversation; D649: switch in a chat app.
  // D808 (#374): a partner makes a partner: one task draws it, one card offers it, the person's Go adds it.
  const partnerDrafts = createPartnerDrafts({
    dataDir,
    log,
    partners,
    figures: customFigures,
    runner: () => runner as unknown as DraftRunner | undefined,
    mediaPath: (id) => media.path(id),
    decisions: () => decisions,
    lang: langNow,
    now: () => clock.now(),
  });
  // The chat-app hub starts below; a switch made later reads its link through it.
  if (partners.on()) registerPartnerTool(mcp, { log, partners, turn: (p) => goalTurns.get(p) ?? [], now: () => clock.now(), settings, drafts: partnerDrafts, link: (seq) => channels.linkOf(seq) });
  mcp.registerWhen(
    "task",
    "partner_draft_check",
    "Check your partner draft (your partner folder: partner.json and figure/) with the partner kit's own checks, read from where you work. folder: the full path of that folder. It says what to fix, or that it checks out; once it does, report done.",
    { type: "object", properties: { folder: { type: "string", description: "The full path of your partner folder" } }, required: ["folder"] },
    async (args, ctx) => {
      if (!ctx.taskId) throw new Error("partner_draft_check requires a task token");
      const r = await partnerDrafts.check(ctx.taskId, String((args as { folder?: unknown })?.folder ?? ""));
      if (!r.ok) return `Not yet. Fix these, then call partner_draft_check again:\n${r.issues.map((i) => `- ${i}`).join("\n")}`;
      const poses = [...r.figure.poses, ...(r.figure.hasClosed ? ["idle_closed"] : [])].join(", ");
      return `It checks out: ${r.blueprint.name}, a ${r.figure.format.toUpperCase()} figure with ${poses}.${r.notes.length ? ` Noted: ${r.notes.join(" ")}` : ""} A pose you didn't draw shows as its idle with that state's mark. Report done now in one short line; Ducter shows the user the card.`;
    },
    (ctx) => partnerDrafts.isDraftTask(ctx.taskId),
  );
  // D312: a task's tool calls carry the partner it is for (its memory_search is that partner's).
  mcp.setTaskPersona((taskId) => {
    const p = whose.ofTask(taskId);
    return p === DEFAULT_PARTNER ? undefined : p;
  });
  const rules = openRules(dataDir, undefined, allowTaskAgent);

  // D538: a computer rule names one of the home's computers (checked when the rule is saved).
  registerRuleTools(mcp, rules, { settings, computers: () => whereComputers(), ...taskAgentCheck });
  // D381: what the person pinned at the top of the conversation.
  const pins = openPins({ dataDir, log });
  // D405: the apps the partner made (the partner frees an app's ask when it answers it).
  const apps = openApps({ dataDir });
  // D1044: what a mini app reads through the home, on the person's Go once (app-reads.ts).
  let bulkRef: ReturnType<typeof createBulk> | undefined;
  const appReads = createAppReads({
    dataDir,
    apps,
    log: log as never,
    lang: () => langNow(),
    // D1105: On hand's own cards (their one truth, still going, pinned), then the ones finished before.
    tasks: () => appTaskRows(tasks.onHand().tasks, tasks.list(), (id) => bulkRef?.ending(id) ?? false),
    autos: () => (keepsRef?.sheets(persona.id) ?? []).filter(isAuto).map((k) => ({ id: k.id, title: k.title, life: k.life, nextAt: k.nextAt })),
  });
  // D1013: an app's own Keep (made with it, to keep it current) rests while the app is deleted:
  // deleting pauses it, Undo resumes it. A Keep the app was given (a helper's, a review loop) is the person's own.
  {
    const remove = apps.remove.bind(apps);
    const restore = apps.restore.bind(apps);
    apps.remove = (id) => {
      const k = apps.get(id)?.keep;
      const ok = remove(id);
      if (ok && k?.own) void keepsRef?.act(k.id, { action: "pause" }).catch(() => undefined);
      return ok;
    };
    apps.restore = (id) => {
      const r = restore(id);
      if (r.ok && r.app.keep?.own) void keepsRef?.act(r.app.keep.id, { action: "resume" }).catch(() => undefined);
      return r;
    };
  }
  // D379: who does which work, said and never saved: read from the Log and recalled memories; Go keeps it.
  const said = openSaid({ log, rules, dataDir });
  keepSaidOnGo(log, rules);
  // D401: what the person says about who does which work is their rule the moment it lands (before
  // the partner's turn); what they said before this was built is kept now.
  keepSaidAtOnce(log, said);
  // D413: what the person says may go without asking (不用问我的), bounded by where the review routine
  // looks now. D495: the partner records it (without_asking); no code reads their words for it.
  // D499: a go kept for one task ends with it (listed and honoured while the task is open).
  // D596: a pr_open go said with no owners holds where the person's tasks work now (their repos' owners).
  const taskOwners = (): string[] => [...new Set(tasks.list().flatMap((c) => (c.place.kind === "repo" && c.place.clone ? [repoOfClone(c.place.clone)?.owner] : [])).filter((x): x is string => !!x))];
  // Declared before the standing permissions read it (reviewOrgs): liftRounds below runs at start, and
  // a later `let` threw "Cannot access 'taskSourcesRef' before initialization" there on every start (hel 0.1.216/0.1.217).
  let taskSourcesRef: TaskSources | undefined;
  // D931: a go said on a routine's round binds to the routine's work (late-bound: work starts below).
  let routineOfRound: (taskId: string) => string | undefined = () => undefined;
  let liftedToRoutine: (routineId: string, action: StandingAction) => void = () => {};
  const standing = (standingRef = openStanding({
    log,
    dataDir,
    taskOwners,
    reviewOrgs: () => taskSourcesRef?.pile.reviewOrgs() ?? [],
    alive: (id) => ((a) => !!a && !["done", "done_claimed", "superseded", "dropped", "failed"].includes(a))(tasks.get(id)?.attention),
    roundOf: (id) => routineOfRound(id),
    lifted: (routineId, action) => liftedToRoutine(routineId, action),
  }));
  standing.onChange(() => decisions.holdDefaults()); // D1222: "ask me first", or its end
  // D1227: the card that keeps `pr_finish`, and its Go; after a restart too.
  const finishCard = createFinishCard({ log, standing, open: () => decisions.openIds().map((id) => decisions.get(id)!), lang: langNow, now: () => clock.now() });
  // D444: 别记这个, said right after the partner noted something, takes it back the moment it lands.
  const takeBack = takeBackAtOnce({ log, undo: (seq) => settings.undo(seq) });
  try {
    const back = said.backfill();
    if (back.length) console.log(`[said] kept ${back.length} rule(s) from what you said earlier: ${back.map((r) => r.text).join(" | ")}`);
  } catch (err) {
    console.warn("[said] couldn't keep earlier sayings:", (err as Error).message);
  }
  // D830: installed source plugins reach the partner and tasks through the same connection tools.
  const sources = openSources({ dataDir, ...(opts.sourceFetch ? { fetch: opts.sourceFetch } : {}) });
  let connectorsRef: ConnectorsStore | undefined;
  const connections = withSources(openConnections({ dataDir, log, linker: (url, token) => connectorsRef?.link(url, token) ?? (opts.connectionLinker ?? httpLinker)(url, token), oo: opts.ooSource, fetcher: opts.work?.connectionFetch, oauthFetch: opts.oauthFetch, signInMsPerSec: opts.signInMsPerSec, files: { get: (id) => mediaRef.store?.get(id), path: (id) => mediaRef.store?.path(id) }, clientName: "Ducter", knownName: (ts) => providerOf(ts)?.name, clock, ...(opts.wordsUndoMs !== undefined ? { undoMs: opts.wordsUndoMs } : {}) }), sources, log);
  // D941: a connector plugin is a connection the broker adds with the plugin's id on it; a local
  // one's server (phase 2) is linked by the store itself, over stdio in the plugin sandbox.
  const connectors = openConnectors({ dataDir, connections, now: () => clock.now() });
  connectorsRef = connectors;
  // D659 (#257): a staged connection write is Ducter's to run, for every connection and every
  // partner. The answer only starts it; the written connection_call (done/failed/held, in the
  // conversation that staged it) is both the record and the partner's wake. A process restart never
  // replays a past Go here: only a newly appended resolution starts a run.
  log.subscribe((e) => {
    if (e.kind !== "decision_resolved") return;
    const r = e.body as Bodies["decision_resolved"];
    if (!r.write || r.by === "ended") return;
    void connections.runApproved(r.decisionId).catch((err) => console.warn(`[connections] Go on ${r.decisionId}: ${(err as Error).message}`));
  });
  registerConnectionTools(mcp, connections);
  // D835 (research/271 §4.4): the person's contacts, read-only. One source per contacts app the
  // person has (a Google Contacts connection, read through the broker as the watch caller), plus
  // the Mac app's feed file when the Mac-side reader wrote it. Cached, refreshed on a TTL; never
  // a write: writing a contact stays connection_call (a card).
  const macContacts = macContactsSource(dataDir);
  const contactsSources = () => {
    const out: ContactsSource[] = [];
    for (const c of connections.view()) for (const a of connections.apps(c.id)) {
      if (a.excluded || !isContactsService(a.service)) continue;
      out.push(connectionContactsSource({ connections, connectionId: c.id, title: a.title, ...(a.account ? { account: a.account } : {}) }));
    }
    if (existsSync(join(dataDir, MAC_CONTACTS_FILE))) out.push(macContacts);
    return out;
  };
  let contactsRef: Contacts | undefined;
  contactsRef = createContacts({ dataDir, sources: contactsSources, now: () => clock.now() });
  // D847 (D835 slice 3): the folders the person allowed, read-only; the partner finds a file and
  // attaching one is a Go card.
  const foldersRef = createFolders({ dataDir, ...(opts.folders?.roots ? { roots: () => opts.folders!.roots! } : {}) });
  if (opts.folders?.roots?.length) foldersRef.setRoots(opts.folders.roots);
  let workersRef: Workers | undefined;
  // D511: 照看 / Looking after: every routine, task in rounds and helper is a Keep (keeps.ts).
  // Declared before the work, because the loop keeper asks it which tasks are a Keep's own rounds
  // (D711: one owner of the cadence; a routine's run task is never a loop of its own).
  let keepsRef: Keeps | undefined;
  let channelBindRef: ChannelBind | undefined;
  let doorJudge: DoorJudge | undefined = opts.channelDoor?.judge;
  let bindingMemFiles: MemFiles | undefined; // D856: a bound channel's attachments, once memFiles exists
  let keepSpecsRef: import("./keep-specs.ts").KeepSpecs | undefined;
  /** D910: Autos written as skills (skill-autos.ts). */
  let skillAutosRef: import("./skill-autos.ts").SkillAutos | undefined;
  let autoChecksRef: import("./auto-check.ts").AutoChecks | undefined;
  // D890: 准备好了吗 / Ready check, and the cheap model that reads a failed round.
  let autoReadyRef: import("./auto-ready.ts").AutoReadies | undefined;
  let readyJudgeRef: import("./auto-ready.ts").ReadyJudge | undefined;
  // D234, D235: an ability as a worker last said it (its hello, then its abilities frames).
  const workerAbility = (id: string, ability: "phone" | "computer") => workersRef?.online().find((w) => w.deviceId === id)?.hello?.abilities?.find((a) => a.id === ability);
  // D805: the person's own zone, undefined until a client, Settings, or the home's configured
  // default says one. The routine clock waits for it: a server home in UTC must never read
  // 「跟着你的时区」 as UTC. `proactiveRef` is declared later, so reading it during construction
  // throws TDZ and is read as "not known yet".
  const personalZoneNow = (): string | undefined => {
    try {
      return opts.proactive?.zone ?? proactiveRef?.clientZone() ?? settings.get().quiet?.tz ?? opts.work?.defaultZone;
    } catch {
      return opts.proactive?.zone ?? settings.get().quiet?.tz ?? opts.work?.defaultZone;
    }
  };
  let nextSteps: NextSteps | undefined;
  let pieceCheckRef: PieceCheck | undefined; // set below, with what it needs
  let pieceListsRef: Pieces | undefined;
  let agreedRef: Agreed | undefined;
  /** Its list as a person sees it; undefined: it has none. */
  const listViewOf = (id: string): TaskListView | undefined => {
    if (!pieceListsRef?.kept(id)) return undefined;
    const rest = pieceCheckRef?.state(id) ?? "working";
    const seen = pieceListsRef.seen(id);
    return taskListView(id, pieceListsRef.of(id), {
      ...(seen ? { seen } : {}),
      rest: rest === "given" ? "over" : rest,
      given: rest === "given",
      alone: !pieceListsRef.helpers(id).length,
      now: rest === "away" || rest === "given" ? [] : pieceListsRef.now(id),
      who: (t) => ((c) => c && (c.harnessName ?? harnessName(c.harness)))(tasks.get(t)),
      ...(agreedRef ? { agreed: agreedRef.view(id) } : {}),
      decided: (agreedRef?.lines(id) ?? []).sort((a, b) => b.seq - a.seq).slice(0, 12).map((w) => ({ at: w.at, text: w.text.slice(0, 400) })),
    });
  };
  /** What the person said to a task that still holds, oldest first: what a reading of its next step goes by. */
  const holding = kept.view("their words that hold", (id) => whatHolds(keepsRef!.wordsOf(id, { atReport: true })).map(({ at, text, seq }) => ({ at, text, seq })).reverse(), { check: true });
  // Kept: whose step a resting task's is goes by them (D1286), and that is asked for every row at every drawing.
  const wordsHeld = (id: string) => (keepsRef ? holding(id) : []);
  /** D1237: the person's own words to a task, as they stand in its Log, each at the time they said it: words passed on again are no newer. */
  const ownSaid = (id: string): OwnSaid[] => {
    const of = whose.ofTask(id);
    const first = new Map<string, number>(); // the same words passed on with no time of theirs count from the first time
    const out: OwnSaid[] = [];
    const add = (text: string, at: number) => ((t) => t && out.push({ at, text: t }))(unquoted(text));
    const passed = (e: LogEvent, text: string) => {
      if (personsLines.other(e, of)) return;
      for (const w of readMarks(text)?.words ?? []) {
        if (w.tap) continue; // a press on a card of the partner's, in its words
        const at = (w.at && Date.parse(w.at)) || (first.get(w.text) ?? Date.parse(e.ts));
        first.set(w.text, Math.min(at, first.get(w.text) ?? at));
        add(w.text, at);
      }
    };
    const stream = `task:${id}`;
    for (const e of log.read({ stream, kinds: ["task_open"], fromSeq: 0, limit: 20 })) {
      const b = e.body as Bodies["task_open"];
      if (b.origin === "you") ((l) => l && add(l.text, Date.parse(e.ts)))(personsLines.line(e, of));
      else if (readMarks(b.brief ?? "")) passed(e, b.brief);
      // A brief the partner wrote in one voice (before D1198): what it was opened on is in the Log all the same.
      else if (b.brief && !b.from && !b.outside) for (const m of startedOn(log, id)) ((l) => l && add(l.text, Date.parse(m.ts)))(personsLines.line(m, of));
    }
    const events = log.read({ stream, kinds: ["task_event"], text: '"role":"user"', limit: Number.MAX_SAFE_INTEGER });
    const notHere = new Set(events.flatMap((e) => ((x) => (x ? [x] : []))(((e.body as Bodies["task_event"]).raw as { notHere?: string } | undefined)?.notHere))); // D1194
    for (const e of events) {
      const b = e.body as Bodies["task_event"];
      const text = (b.raw as { whole?: string } | undefined)?.whole ?? b.text ?? "";
      if (b.role !== "user" || (b.clientId && notHere.has(b.clientId)) || /^\/\S+$/.test(text.trim())) continue;
      if (b.from === "partner" && b.conversation) passed(e, text);
      else if (personsLines.line(e, of)) add(text, Date.parse(e.ts));
    }
    return out;
  };
  /** D1237: what the partner said and opened since a report (a step it already gave away is nobody's no more), and what the person last said there. */
  const sinceReport = (id: string, seq: number) => {
    const after = log.read({ fromSeq: seq + 1, limit: 200, kinds: ["ai_msg", "task_open"] });
    const told = after.flatMap((e) => (e.kind === "ai_msg" && ((e.body as Bodies["ai_msg"]).aboutTask === id || (e.body as Bodies["ai_msg"]).replyTo === seq) ? [(e.body as Bodies["ai_msg"]).text] : []));
    // Another partner's work is that partner's: neither its name nor the fact of it goes into this one's reading.
    const opened = after.flatMap((e) => (e.kind === "task_open" && conversationOfTask((e.body as Bodies["task_open"]).taskId) === conversationOfTask(id) ? [(e.body as Bodies["task_open"]).title] : []));
    const began = log.read({ stream: `task:${id}`, kinds: ["task_open"], fromSeq: 0, limit: 1 })[0]?.seq ?? seq;
    const title = tasks.get(id)?.title?.trim() ?? "";
    const chat = chatFor(
      log.read({ stream: conversationOfTask(id), kinds: ["user_msg"], fromSeq: began + 1, limit: Number.MAX_SAFE_INTEGER }).flatMap((e) => {
        const text = piecesOf(e.body as Bodies["user_msg"]).map((x) => x.text).join("\n");
        // A reply, a quote or a mention carries the task's id; else its name in their words.
        return text ? [{ at: e.ts.slice(0, 16), text, about: JSON.stringify(e.body).includes(`"${id}"`) || (title.length > 3 && text.includes(title)) }] : [];
      }),
    );
    return { ...(told.length ? { told } : {}), ...(opened.length ? { opened } : {}), ...(chat.length ? { chat } : {}) };
  };
  const ranFor = new Map<string, number>();
  let bringRef: BringFiles | undefined;
  let browserRef: DucterBrowser | undefined;
  const work = createWork({
    hand: (...a) => bringRef?.hand(...a),
    log,
    tasks,
    mcp,
    // D982: a task waits on a person while a card of it is open, or while an Auto's
    // run has asked someone in its thread and no word there answered: its own timer is held.
    waitsOnPerson: (taskId) => tasks.pendingDecisions(taskId).length > 0 || !!channelDoorRef?.asksPerson(taskId),
    // D1235: their turn is theirs: the page in their hands now, or a card that hands it to them.
    theirTurn: (taskId) => (browserRef?.live.has(taskId) ? "page" : tasks.pendingDecisions(taskId).some((id) => ((x) => !!(x?.signIn || x?.signInWhere || x?.checkout))(decisions.get(id))) ? "card" : undefined),
    // D1214: and while what is left is another's, on a pull request Ducter watches.
    waitsElsewhere: (taskId) => !!nextSteps?.waitsElsewhere(taskId),
    saidSinceStop: (taskId, seq) => nextSteps?.saidSinceStop(taskId, seq) ?? true,
    turnWord: (p, taskId) => api.turnWords!.get(p ?? persona.id)?.(taskId),
    // D1214: a program that runs on for hours is said with how long: the list hears each hour, though the look saw nothing new.
    looked: (w, since) => {
      const n = w.taskId && watchesOwnProgram(w.check, tasks.get(w.taskId)?.place ?? { kind: "none" }) ? longRun(since, clock.now()) : 0;
      if (n && ranFor.get(w.waiterId) !== n) ranFor.set(w.waiterId, n), onHandChanged();
    },
    stalls: { paused: (id) => !!stallsRef?.paused(id), asked: (id) => stallsRef?.asked(id) },
    runner: () => runner,
    workers: () => workersRef,
    connections,
    clock: workClock,
    persona: persona.id,
    dataDir,
    exec: opts.work?.exec,
    minEveryMs: opts.work?.minEveryMs,
    ownedEveryMs: opts.work?.ownedEveryMs,
    judgeMinMs: opts.work?.judgeMinMs,
    restartLookMs: opts.work?.restartLookMs,
    defaultZone: opts.work?.defaultZone,
    conversationOf: conversationOfTask, // #407: a routine's reports are read in its partner's conversation
    // D528: the person's zone (theirs from Settings or their device), not the server's clock.
    zone: personalZoneNow,
    lang: () => langNow(),
    // D711: one owner of the cadence. A task that is one round of a Keep's own clock (a
    // routine's run) is never a loop of its own: the loop keeper must not arm a second round.
    roundOf: (taskId) => !!keepsRef?.isRound(taskId),
    // D540: a round's wake carries the person's one-off ask for it (keep_change also, once) and,
    // for a review task, the standing permission to post reviews with its means.
    roundNote: (taskId, l) => {
      const ask = keepsRef?.takeNext(taskId);
      // D593: a Keep's round hears its ask inside the Keep's own words (standing), not twice.
      const kept = !!keepsRef?.standingFor(taskId, l);
      const lines = [ask && !kept ? nextRoundLine(ask, l) : "", reviewGoLine(taskId, l), reviewAsksLine(taskId, l)].filter(Boolean);
      return lines.length ? lines.join("\n\n") : undefined;
    },
    standing: (taskId, l) => ((text, k) => (text && k ? { title: k.name, text } : undefined))(keepsRef?.standingFor(taskId, l), keepsRef?.ofTask(taskId)),
    // D854: an Auto's `when.check`, run by code before its wake.
    // D890: and before it, its Ready check: a round of an Auto that isn't ready is held (said once).
    checkGate: (taskId) => bothGates(((k) => (k ? autoReadyRef?.gate(k.id) : undefined))(keepsRef?.ofTask(taskId)), autoChecksRef?.forTask(taskId)),
    routineCap: (routineId) => skillAutosRef?.capFor(routineId),
    // D931: a review routine's run brief names the go to post reviews as the
    // exception to its scope (never a bare "send nothing out" beside it).
    routineGoes: (r, l) => (r.reviews ? reviewGoText(l) || undefined : undefined),
    routineGate: (routineId) => bothGates(((k) => (k ? autoReadyRef?.gate(k.keepId) : undefined))(keepsRef?.all().find((x) => x.from.kind === "routine" && x.from.routineId === routineId)), autoChecksRef?.forRoutine(routineId)),
    // D429: the late line names the computer, and offers another awake one (the home first: it is the one keeping time).
    loopsWhere: {
      nameOf: (dev) => (dev === "local" ? computers.homeName() : computers.nameOf(dev)),
      awake(taskId) {
        const c = tasks.get(taskId);
        // A folder lives on its computer; a repo's move pushes its branch, which waits for its own Go (task_switch).
        if (!c || c.place.kind === "folder" || c.place.kind === "repo") return undefined;
        const on = c.place.device && c.place.device !== "local" ? c.place.device : "local";
        const may = (dev: string) => tasksOn(settings.get().taskAccounts, c.harness, undefined, dev); // D1218
        if (on !== "local") return may("local") ? { device: "local", name: computers.homeName() } : undefined;
        const fits = (hs?: { id: string; installed: boolean; loggedIn: boolean }[]) => !hs?.length || hs.some((h) => h.id === c.harness && h.installed && h.loggedIn);
        const w = (workersRef?.list() ?? []).find((x) => x.id !== on && x.online && fits(x.harnesses) && may(x.id));
        return w ? { device: w.id, name: w.name } : undefined;
      },
      async move(taskId, device) {
        if (opts.work?.loopsMove) return opts.work.loopsMove(taskId, device);
        const c = tasks.get(taskId);
        if (!c) return { ok: false, message: "I can't find that task." };
        const comps = (await loadout.computers()) ?? [];
        const to = device === "local" ? comps.find((x) => x.home) : comps.find((x) => x.id === device || x.name === device);
        if (!to) return { ok: false, message: "That computer isn't one of this home's any more." };
        return loadout.switchTask(taskId, c.harness, c.model, runner, to.id);
      },
    },
  });
  workRef = work;
  // D931: a go said on a routine's round is the routine's; a go to post reviews
  // said there also means its rounds review PRs (they open as review tasks from now on). The goes
  // kept before this for one round (they died with it) are lifted the same way, once, now.
  routineOfRound = (id) => work.routines.ofTask(id);
  liftedToRoutine = (routineId, action) => void (action === "pr_review" && work.routines.markReviews(routineId));
  try {
    const n = standing.liftRounds();
    if (n) console.log(`[standing] ${n} go(es) said on a routine's round now hold for the routine's work`);
  } catch (err) {
    console.warn("[standing] couldn't lift round goes:", (err as Error).message);
  }
  const waiters = work.waiters;
  // D991 (phase 2b): a plugin's server that stays says one of its triggers has something
  // new; every armed event wait on that connection and trigger looks now (its read goes through the
  // broker; the notice carries nothing). Then the installed servers that stay are started.
  lookOnEvents(connectors, connections, waiters);
  connectors.startKept((id) => connections.warm(id));
  // D128: what each repo task changed (cached counts), for On hand by project.
  let onHandChanged = () => {};
  const changes = createChanges({ log, tasks, runner: () => runner, onChange: () => onHandChanged() });
  let decorateBrowsing = (o: OnHand) => o; // D190: set once Ducter's browser is made (below)
  // D186: the projects the user added by hand; On hand shows them before their first task.
  // D197: a folder on a worker (the user's Mac, for a home on a server) is read there.
  const computers: NewTaskComputers = opts.newTaskComputers ?? {
    nameOf: (dev) => workersRef?.link(dev)?.name,
    homeName: () => savedHomeName(dataDir) ?? thisComputer(opts.update?.homeName),
    async folderInfo(dev, path, ms) {
      const link = workersRef?.link(dev);
      const r = await askComputer<import("@ducter/protocol/src/folder-info.ts").FolderInfo>(link, "folderInfo", { path }, ms);
      if (r === "old") throw Object.assign(new Error(`${link!.name} runs an older Ducter that can't read its folders for this home yet; update it first.`), { old: true });
      return r;
    },
    // D203: the workers, the repos each one reports, and its folders one level at a time.
    workers: () => (workersRef?.list() ?? []).map((w) => ({ id: w.id, name: w.name, online: w.online })),
    // D204: an older Ducter without the op says so (the card asks to update it); away or slow: none.
    repos: (dev, ms) => askComputer<FolderProjects>(workersRef?.link(dev), "repos", {}, ms).catch(() => "offline" as const),
    browse: (dev, path, ms) => askComputer<BrowseResult>(workersRef?.link(dev), "browse", path ? { path } : {}, ms),
    // D272: a new folder in that worker's Ducter folder, and its GitHub sign-in, there.
    newFolder: (dev, name, ms) => askComputer<NewFolderResult>(workersRef?.link(dev), "newFolder", { name }, ms),
    async gitLogin(dev, action, token, ms) {
      const r = await askComputer<GitLoginState>(workersRef?.link(dev), "gitLogin", { action, ...(token !== undefined ? { token } : {}) }, ms);
      return typeof r === "string" ? { state: r } : r;
    },
    // D204 (the person's choice): that worker moves its own Ducter folder, there.
    moveFolder: (dev, path, ms) => askComputer<import("@ducter/protocol/src/folder-move.ts").FolderMoveResult>(workersRef?.link(dev), "moveFolder", { path }, ms),
    // D204: 从 Git 地址加… on that worker: it clones into its own Ducter folder, with its own git.
    clone: (dev, address, ms) => askComputer<CloneResult>(workersRef?.link(dev), "clone", { address }, ms),
  };
  // D455: the folders this computer lets Ducter look through and add (DUCTER_FOLDER_ROOTS, set here).
  const homeRoots = folderRoots();
  const projects = createProjects({
    dataDir,
    ...(opts.git ? { git: opts.git } : {}),
    onChange: () => onHandChanged(),
    remote: (dev, path) => computers.folderInfo(dev, path, 15_000),
    ...(homeRoots.explicit ? { allowed: (p: string) => insideRoots(p, homeRoots.roots) } : {}),
  });
  // D662 (private research, 2026-11-27 §3.5): 列表's filter + sort + mode, saved with a name on the home.
  const boardViews = createViews({ dataDir, onChange: () => onHandChanged() });
  // D654: one computer, one project key: a place that says the home's name is the home, and a
  // worker's name is its id.
  const canonicalDevice = (dev: string): string => {
    if (!dev || dev === "local") return "local";
    if (sameComputer(dev, computers.homeName())) return "local";
    const w = (computers.workers?.() ?? []).find((x) => x.id === dev || sameComputer(x.name, dev));
    return w?.id ?? dev;
  };
  // D654 (private research, 2026-11-27 §3.2): the project identity, read once per folder per computer.
  const projectIdentities = createProjectIdentities({
    projects,
    deviceKey: canonicalDevice,
    ...(opts.git ? { git: opts.git } : {}),
    remoteFolder: (dev, path) =>
      computers.folderInfo(dev, path, 8_000).then((r) => (r === "offline" ? ("offline" as const) : r.remote ? { remote: r.remote } : {})),
    nameOf: (dev) => (dev === "local" ? computers.homeName() : computers.nameOf(dev) ?? dev),
    changed: () => onHandChanged(),
  });
  // D193: phone calls (the partner drafts; the owner's Go places; Ducter polls and keeps the rails).
  let autofillRef: Autofill | undefined;
  const savedPhone = () => {
    try {
      return autofillRef?.store.secret("me.phone") ?? undefined;
    } catch {
      return undefined;
    }
  };
  const callZone = () => settings.get().quiet?.tz ?? opts.work?.defaultZone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  // D218: calls from the owner's own Android phone and SIM, plugged into this home.
  const ownNumber = openOwnPhone({
    dataDir,
    clock,
    where: () => savedHomeName(dataDir) ?? thisComputer(opts.update?.homeName),
    partnerName: () => persona.name,
    savedNumber: savedPhone,
    zone: callZone,
    neverCall,
    // D278: a Linux home is a server (devices.ts's rule): never offered as the place for the phone.
    ...(opts.platform ? { platform: opts.platform } : {}),
    ...(opts.ownNumber ?? {}),
    onChange: () => onHandChanged(), // the live call's row in On hand
  });
  const phone = openPhone({
    own: ownNumber,
    dataDir,
    log,
    connections,
    clock,
    quiet: () => push.settings().quiet,
    zone: () => settings.get().quiet?.tz ?? opts.work?.defaultZone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    partnerName: () => persona.name,
    // D208: the owner's saved phone (Your details) is their own number: no callee hours for it.
    ownNumbers: () => {
      try {
        const n = autofillRef?.store.secret("me.phone");
        return n ? [n] : [];
      } catch {
        return [];
      }
    },
    onChange: () => onHandChanged(),
    onCalling: () => devicesView?.changed(), // D199: the home's 打电话
  });
  // D360: groups of tasks that are one piece of work; the later members of a line are held here.
  // D426: the lines one message asked for; a held part that opens takes its lines with it.
  let asksRef: Asks | undefined;
  const taskGroups = createTaskGroups({ dataDir, tasks, runner: () => runner, remoteOf: (p) => projectIdentities.of(p).remote, now: () => clock.now(), changed: () => onHandChanged(), opened: (taskId, bind, group) => taskSourcesRef?.handover?.opened(taskId, bind, group), heldOpened: (key, taskId) => asksRef?.heldOpened(key, taskId), heldDropped: (key) => asksRef?.heldDropped(key), heldFailed: (groupId, key, error, bind, held) => taskSourcesRef?.handover?.heldFailed(groupId, key, error, bind, held && { title: held.title, ...(held.device !== "local" && !workers.online().some((w) => w.deviceId === held.device) ? { away: computers.nameOf(held.device) ?? held.device } : {}) }) });
  log.subscribe((e) => taskGroups.onEvent(e));
  // D454: 移走 / Remove: finished cards and groups the person took off On hand.
  const onHandAway = (onHandAwayRef = createOnHandAway({ dataDir, now: () => clock.now(), groupOf: (id) => taskGroups.of(id)?.id, asks: (id) => tasks.pendingDecisions(id).length > 0, changed: () => (decisions.asideMoved(), onHandChanged()) }));
  // D966: the person's sidebar (pins, drag orders, folds, to-dos), kept on the home for every device.
  // A pinned task is also Past's star: pinning writes the star (marks are made later, read lazily).
  let marksRef: import("./past.ts").Marks | undefined;
  // D1099: the tasks the person is still in stay in front between rounds.
  const going = createGoing({ dataDir, now: () => clock.now(), log, changed: () => onHandChanged() });
  log.subscribe((e) => going.event(e));
  let namesLook: (() => void) | undefined; // D1226: an old task just pinned is named too
  const sidebar = createSidebar({ dataDir, now: () => clock.now(), changed: () => (onHandChanged(), namesLook?.()), starred: (taskId, on) => marksRef?.set(tasks.get(taskId)?.persona ?? persona.id, taskId, { starred: on }) });
  log.subscribe((e) => onHandAway.onEvent(e));
  // D1137: a pin always opens what it names. A pinned group nobody named, left with one task or none,
  // is that task's pin again; the pin of a task opened again as another goes.
  const settlePins = async () => {
    for (const p of sidebar.view().pins) {
      if (p.kind === "task" && tasks.get(p.id)?.attention === "superseded") sidebar.become(p, []);
      if (p.kind !== "group") continue;
      const left = taskGroups.spent(p.id, sidebar.view().layouts?.[p.id]?.flat());
      if (!left) continue;
      sidebar.become(p, left);
      await taskGroups.frame({ t: "task_group", op: "dissolve", groupId: p.id });
    }
  };
  // D473, D471: a failure or a stop Ducter is mending right now is said so on its card (On hand
  // stands it at work), from the task's own newest event: a repair under way, never the rethink.
  const mendOf = kept.view("a mend under way", (taskId) => {
    const last = log.read({ stream: `task:${taskId}`, kinds: ["mend", "task_state", "report"], limit: 1 })[0];
    if (last?.kind !== "mend") return undefined;
    const b = last.body as Bodies["mend"];
    if (b.state !== "going" || b.rung === "rethink" || b.cls === "round") return undefined;
    return { cls: b.cls, ...(b.how ? { how: b.how } : {}), ...(b.name ? { name: b.name } : {}) };
  });
  const mendingDecorate = (o: OnHand): OnHand => ({
    ...o,
    tasks: o.tasks.map((c) => {
      const mending = c.attention === "failed" || c.attention === "blocked" ? mendOf(c.taskId) : undefined;
      return mending ? { ...c, mending } : c;
    }),
  });
  // D498 (D210, D427): a working card says when this turn began (never since the task opened), and a
  // task in rounds carries its rhythm and where its rounds stand, so On hand says it as Ongoing.
  let ongoingRef: import("./ongoing.ts").Ongoing | undefined;
  // D507 (D494): which task is which helper's work (the helper's claim went out naming it), kept as the
  // Log grows, and the first messages each helper took (its week): On hand stands a helper's tasks under it.
  let helpersRef: Helpers | undefined;
  let wsUp = false;
  // D1039: came is which Auto's inbox each task's work came in by; a task the person took as their
  // own (D1028) leaves the Auto's items but still runs by its file, so its records stay its.
  const helperIndex = { tasks: new Map<string, string>(), came: new Map<string, string>(), ins: [] as { helper: string; at: number }[], questions: new Set<string>() };
  const ownedByPerson = new Set<string>();
  const requested = new Set<string>(); // D1259: of those, the ones whose words were a request of their own
  const indexHelper = (e: LogEvent) => {
    // D1028: a task the person gave work of their own leaves the helper's items for good, and so
    // does one they typed into themselves.
    if (e.kind === "task_owner") {
      const own = (e.body as Bodies["task_owner"]).taskId;
      ownedByPerson.add(own);
      if ((e.body as Bodies["task_owner"]).request) requested.add(own);
      helperIndex.tasks.delete(own);
      return;
    }
    if (e.kind !== "bridge_msg") return;
    const b = e.body as Bodies["bridge_msg"];
    if (!b.helper) return;
    if (b.direction === "out" && b.taskId && !helperIndex.came.has(b.taskId)) helperIndex.came.set(b.taskId, b.helper);
    if (b.direction === "out" && b.taskId && !ownedByPerson.has(b.taskId)) helperIndex.tasks.set(b.taskId, b.helper);
    // D609: only a question one of the helper's tasks asked makes a reply an answer; a reply under
    // any other old message (its claim, its outcome) is new work.
    if (b.direction === "out" && b.by === "task" && b.taskId && b.messageId && helperIndex.tasks.has(b.taskId)) helperIndex.questions.add(b.messageId);
    // D883: a bound channel's item the home took itself ("auto") is work it took too.
    // D1252: so is what the person's own hand over.
    if (isHelperWork(b, helperIndex.questions) || (b.direction === "in" && b.state === "auto")) helperIndex.ins.push({ helper: b.helper, at: Date.parse(e.ts) });
  };
  for (const e of log.read({ kinds: ["task_owner"], limit: 5000 })) indexHelper(e);
  for (const e of log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 })) indexHelper(e);
  log.subscribe((e) => {
    // D1028: words the person typed straight into a helper's task make it theirs (said once, kept).
    if (e.kind === "task_event") {
      const b = e.body as Bodies["task_event"];
      if (b.role === "user" && b.from === "user" && helperIndex.came.has(b.taskId)) {
        // D1259: an answer to what it asks is no request of their own.
        const request = !tasks.get(b.taskId)?.pendingDecisionId;
        if (request ? !requested.has(b.taskId) : !ownedByPerson.has(b.taskId)) log.append({ stream: `task:${b.taskId}`, origin: "user", kind: "task_owner", body: { taskId: b.taskId, owner: "person", request } });
      }
      return;
    }
    if (e.kind !== "bridge_msg" && e.kind !== "task_owner") return;
    indexHelper(e);
    onHandChanged();
  });
  // D656, D661 §3.3: a task's sent Bridge message with no answer yet is a named wait that
  // comes back by itself. Indexed from the one Log, the same fact the card's own row reads.
  const bridgeWaits = new Map<string, { who?: string; seq: number }>();
  const bridgeAnswered = new Set<string>();
  const indexBridgeWait = (e: LogEvent) => {
    if (e.kind !== "bridge_msg") return;
    const b = e.body as Bodies["bridge_msg"];
    if (b.direction === "in" && b.inReplyTo) bridgeAnswered.add(b.inReplyTo);
    if (b.direction !== "out" || b.by !== "task" || !b.taskId || !b.messageId || b.state !== "sent" || bridgeAnswered.has(b.messageId)) return;
    const prev = bridgeWaits.get(b.taskId);
    if (!prev || e.seq > prev.seq) bridgeWaits.set(b.taskId, { ...(b.to || b.agent ? { who: b.to || b.agent } : {}), seq: e.seq });
  };
  for (const e of log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 })) indexBridgeWait(e);
  log.subscribe(indexBridgeWait);
  /** D507: what each helper keeps now (the one model: On hand's sheet reads it, a helper's app will too). */
  const helperItemsOf = (id: string) => helperItems(id, { tasksOf: () => helperIndex.tasks, card: (t) => tasks.get(t) });
  const helperWorks = (): HelperWork[] => (helpersRef?.views(helperCount) ?? []).filter((h) => h.state === "on").map((h) => ({ ...h, items: helperItemsOf(h.id) }));
  const helpersDecorate = (o: OnHand): OnHand => {
    const hs = helpersRef?.list() ?? [];
    if (!hs.length) return o;
    const name = new Map(hs.map((h) => [h.id, h.name]));
    const on = helperWorks();
    return {
      ...o,
      tasks: o.tasks.map((c) => {
        const id = helperIndex.tasks.get(c.taskId);
        return id && name.has(id) ? { ...c, helper: { id, name: name.get(id)! } } : c;
      }),
      ...(on.length ? { helpers: on } : {}),
    };
  };
  // D511: 看守中 / Looking after: each Keep its own sheet, and every task it owns names it.
  const keepsDecorate = (o: OnHand): OnHand => {
    const ks = keepsRef;
    if (!ks) return o;
    // D546: every partner's Keeps (D24: one On hand), each sheet carrying its own persona.
    const others = partners.on() ? partners.list().map((p) => p.id).filter((id) => isOther(id)) : [];
    const sheets = [persona.id, ...others].flatMap((id) => ks.sheets(id));
    if (!sheets.length) return o;
    const of = new Map<string, { id: string; name: string }>();
    // D1153: a task following one thing is its own row, never one of an Auto's.
    for (const s of sheets) if (isAuto(s)) for (const t of s.taskIds) of.set(t, { id: s.id, name: s.title });
    return { ...o, tasks: o.tasks.map((c) => (of.has(c.taskId) ? { ...c, keep: of.get(c.taskId)! } : c)), keeps: sheets };
  };
  const workingSince = kept.view("since when it works", (taskId) => {
    let at: string | undefined;
    for (const e of log.read({ stream: `task:${taskId}`, kinds: ["task_state"], limit: 12 }).reverse()) {
      const a = (e.body as Bodies["task_state"]).attention;
      if (a !== "working" && a !== "queued") break;
      at = e.ts;
    }
    return at;
  });
  const turnsDecorate = (o: OnHand): OnHand => ({
    ...o,
    tasks: o.tasks.map((c) => {
      const loop = work.loops.get(c.taskId);
      const rounds = loop && loop.state !== "ended" ? ongoingRef?.rounds(c.taskId) : undefined;
      const turnAt = c.attention === "working" || c.attention === "queued" ? workingSince(c.taskId) : undefined;
      return rounds || turnAt ? { ...c, ...(rounds ? { rounds } : {}), ...(turnAt ? { turnAt } : {}) } : c;
    }),
  });
  // D521: each task's background work, from its Log (its agent's background shells, subagents, watches, jobs).
  const backgroundIndex = createBackgroundIndex(log);
  log.subscribe((e) => {
    if (backgroundIndex.onEvent(e)) onHandChanged();
  });
  // D661 (private research, 2026-11-27 §3.3): the one state every surface reads, derived from the decorated
  // snapshot's facts. One holder per repo#n first: a PR appears once, under the Keep item that holds
  // it, else the task that opened it, else the hand-off; the others are attributes on that row.
  const cardOf = (id: string) => tasks.get(id);
  /** D1259: what a task's rest waits for from the person: what they can do, short, when that is known; else the wait's own words. */
  const owedOf = (id: string) => ((x) => x && (tasks.get(id)?.gist?.act ?? waitWords.of(x)?.act ?? bareWait(x)))(nextSteps?.theirs(id));
  const asksOf = (id: string) => tasks.asksOf(id);
  const givenName = (id: string) => tasks.givenName(id);
  const truthDecorate = (o: OnHand): OnHand => {
    const holder = holderIndexOf(o.tasks, o.keeps ?? []);
    const pins = sidebar.view().pins;
    const folded = foldedUnder(o.tasks, holder, (id) => pinHolds(pins, id, taskGroups.of(id)?.id)); // D1137
    const withHolders = o.tasks.map((c) => {
      // What only helps with work that has a list stands under it, at work or not; a question of its own still stands.
      const whole = c.attention === "needs_you" || c.pendingDecisionId ? undefined : pieceListsRef?.under(c.taskId);
      if (whole) return { ...c, heldUnder: { ref: "", taskId: whole.taskId } };
      const line = pieceListsRef?.kept(c.taskId) ? listViewOf(c.taskId) : undefined;
      if (line) c = { ...c, list: taskListLine(line) };
      const h = holder.byTask.get(c.taskId);
      if (!h) return c;
      if (h.holder) return { ...c, ...(h.attrs.length ? { holders: h.attrs } : {}) };
      const under = folded.get(c.taskId);
      return under ? { ...c, heldUnder: under } : c;
    });
    const tasksWithHeld = withHolders.map((c) => (c.heldUnder ? c : c));
    const keepItems = new Map<string, import("@ducter/protocol").KeepItem>();
    for (const k of o.keeps ?? []) for (const it of k.items ?? []) keepItems.set(it.taskId, it);
    const truth = onHandTruth({
      now: clock.now(),
      day: dayKey(clock.now(), zone()),
      tasks: tasksWithHeld,
      ...(o.keeps?.length ? { keeps: o.keeps.map((k) => ({ id: k.id, title: k.title, life: k.life, ...(isAuto(k) ? {} : { follows: true as const }), ...(k.pausedWhy ? { pausedWhy: k.pausedWhy } : {}), ...(k.pausedBy ? { pausedBy: k.pausedBy } : {}), ...(k.routineId ? { routineId: k.routineId } : {}), ...(k.projectKey ? { projectKey: k.projectKey } : {}), ...(k.persona ? { persona: k.persona } : {}), items: k.items })) } : {}),
      // D312, D650: a partner-level ask (the partner's own question, a Keep's stall or a routine
      // paused by Ducter) needs the same person, through the same function. A task's own decision
      // is already its card's question; only the task-less ones are added here.
      asks: [
        ...(o.asks ?? []).map((a) => ({ persona: a.persona, decisionId: a.decisionId, question: a.question, at: a.at })),
        ...decisions
          .openIds()
          .map((id) => decisions.get(id))
          .filter((d): d is NonNullable<typeof d> => !!d && !d.taskId && decisions.stands(d.decisionId) === "asks")
          .map((d) => ({ persona: "default", decisionId: d.decisionId, question: d.question, at: d.defaultAt ?? new Date(clock.now()).toISOString(), ...(d.keep?.id ? { keepId: d.keep.id } : {}), ...(d.keep?.title ? { title: d.keep.title } : {}), ...(d.routineId ? { routineId: d.routineId } : {}) })),
      ],
      ...(o.calls?.length ? { calls: o.calls.map((c) => ({ callId: c.callId, state: c.state, ...(c.plan?.name ? { name: c.plan.name } : {}) })) } : {}),
      waiters: o.waiters.map((w) => ({ waiterId: w.waiterId, ...(w.taskId ? { taskId: w.taskId } : {}), ...(w.reason ? { reason: w.reason } : {}), state: w.state, ...(w.persona ? { persona: w.persona } : {}) })),
      waiterOf: (id) => waitShown(o.waiters, id, () => !!withHolders.find((c) => c.taskId === id)?.left),
      bridgeOf: (id) => bridgeWaits.get(id),
      subjectOf: (id) => subjects.cardOf(id),
      keepItemOf: (id) => keepItems.get(id),
      mendingOf: (id) => !!o.tasks.find((c) => c.taskId === id)?.mending,
      awayOf: (id) => !!runner?.runsThere?.(id),
      nextOf: (id) => nextSteps?.turn(id),
      owedOf,
      asOf: log.head(),
    });
    // D1229: a task the person stopped says what the Stop holds and what came in under it, finished or not,
    // whatever else its row says; only one at work, or in their own terminal, doesn't.
    const withHeld = (c: TaskCard, t: NonNullable<TaskCard["truth"]>): NonNullable<TaskCard["truth"]> => {
      const held = t.state !== "working" && t.state !== "ended" && !c.terminal ? ongoingRef?.held(c.taskId) : undefined;
      const away = held && runner?.runsThere?.(c.taskId);
      const round = held && workRef?.routines.roundOf(c.taskId);
      return held ? { ...t, held: { ...held, ...(round ? { round } : {}), ...(away ? { away } : {}) } } : t;
    };
    const byTask = new Map(truth.needsYou.concat(truth.working, truth.waiting, truth.stopped, truth.done, truth.failed).filter((x) => x.taskId).map((x) => [x.taskId!, x]));
    const carded = withHolders.map((c) => {
      const it = byTask.get(c.taskId);
      if (!it) {
        // A row held under another (or a never-started task): its card still carries the derived
        // state, so opening it anywhere says the same thing.
        const t = truthOf({
          now: clock.now(),
          card: c,
          ...((w) => (w ? { waiter: w } : {}))(waitShown(o.waiters, c.taskId, () => !!c.left)),
          ...(keepItems.get(c.taskId) ? { keepItem: keepItems.get(c.taskId)! } : {}),
          ...(bridgeWaits.get(c.taskId) ? { bridge: bridgeWaits.get(c.taskId) } : {}),
          ...(subjects.cardOf(c.taskId) ? { subject: subjects.cardOf(c.taskId) } : {}),
          ...(c.mending ? { mending: true } : {}),
          ...(runner?.runsThere?.(c.taskId) ? { away: true } : {}),
          ...nextIn(c, (id) => nextSteps?.turn(id)),
        });
        return { ...c, truth: withHeld(c, t) };
      }
      const t = { state: it.state, ...(it.needs ? { needs: it.needs } : {}), ...(it.waitsFor ? { waitsFor: it.waitsFor } : {}), ...(it.unsaid ? { unsaid: true as const } : {}), ...(it.wait ? { wait: it.wait } : {}), ...(it.left ? { left: it.left } : {}), ...(it.since ? { since: it.since } : {}) };
      return { ...c, truth: withHeld(c, t) };
    });
    const tasks = withChecksNext(carded, o.waiters, (id, pr) => !!nextSteps?.comes(id, pr)); // D1260
    // D1259: which thing each belongs to, and how each thing stands. Nothing draws by it yet.
    const things = thingsOf({ links: thingLinks, tasks, truth, day: dayKey(clock.now(), zone()), card: cardOf, aside: (id) => !!nextSteps?.aside(id), say: waitWords.of, asks: asksOf, given: givenName, groupOf: groupShown, projectOf: (repo) => projectAt(repo, o.projectList) });
    const back = thingsBack.of({ list: things.list, thingOf: thingLinks.of, mainOf: thingLinks.mainOf, nameOf: (id) => ((c) => c && !c.imported && (givenName(id) ?? nameOf(c)))(cardOf(id)) || undefined });
    if (back) things.back = back;
    thingNames.see(things.list);
    waitWords.see(tasks.flatMap((c) => ((w) => (w ? [{ taskId: c.taskId, reason: w, persona: c.persona }] : []))(c.truth?.wait?.says)));
    return withSharedWaits(
      { ...o, tasks: tasks.map((c) => ({ ...c, thing: thingLinks.of(c.taskId) })), truth, counts: countsOfTruth(truth), things },
      { waiterOf: (id) => waitShown(o.waiters, id, () => !!withHolders.find((c) => c.taskId === id)?.left), stepOf: (id) => nextSteps?.first(id) },
    );
  };
  const thingLinks = createThingLinks({ log });
  const land = createLand({ dataDir }); // D1288
  /** A group as the sidebar shows it: the person's own, or one their partner made while it holds two or more. */
  const groupShown = (id: string) => ((g) => (g && (ownGroup(g) || g.members.length > 1) ? { id: g.id, name: g.name, own: ownGroup(g) } : undefined))(taskGroups.of(id));
  /** The project a repository on GitHub is: one the person has, under the name they gave it, else by its own. */
  const projectAt = (repo: string, list: OnHand["projectList"]) => ((key) => ({ key, name: list?.find((p) => p.key === key)?.name || repo.split("/").at(-1)! }))(projects.canonical(canonicalProjectKey(`github.com/${repo}`)));
  const waitWords = createWaitWords({ log, ...(opts.things?.waits ? { ask: opts.things.waits } : {}), ...(opts.things?.settleMs !== undefined ? { settleMs: opts.things.settleMs } : {}) });
  const thingsBack = createThingsBack({ log, ...(opts.clock ? { clock: opts.clock } : {}) });
  /** What is still open: only its joins are worth a reading. */
  const openNow = () => tasks.list().filter((c) => !c.imported && !["done", "done_claimed", "dropped", "superseded", "failed"].includes(c.attention)).map((c) => c.taskId);
  // Their first sentence to it, and what it changes: its pull requests' titles and the last line about it.
  const thingNames = createThingNames({
    log,
    ...(opts.things ? { ...opts.things, ask: opts.things.names } : {}),
    work: (id) => {
      const c = tasks.mayRename(id) ? tasks.get(id) : undefined;
      if (!c) return undefined;
      const said = ownSaid(id)[0]?.text;
      const does = [...(workRef?.owned.standings(id) ?? []).flatMap((p) => p.standing?.title ?? []), ...(c.gist ? [c.gist.text] : []), ...(c.lastReport?.summary ? [c.lastReport.summary] : [])].join(" | ");
      return { id, title: c.title, name: nameOf(c), ...(said ? { said } : {}), ...(does ? { does } : {}), ...(c.projectName ? { project: c.projectName } : {}) };
    },
  });
  const thingReader = createThingReader({ log, links: thingLinks, open: openNow, ...(opts.things ? { ...opts.things } : {}) });
  tasks.setDecorator((o0) => moment(() => onHandNow(o0)));
  const onHandNow = (o0: OnHand): OnHand => {
    const awayIds = onHandAway.tasks();
    const o = awayIds.length ? { ...o0, tasks: o0.tasks.filter((c) => !onHandAway.isTask(c.taskId)), away: awayIds } : o0;
    const base = backgroundIndex.decorate(keepsDecorate(helpersDecorate(turnsDecorate(mendingDecorate(decorateBrowsing(changes.decorate(limitsDecorate(((x: OnHand) => handoversRef?.decorate(x) ?? x)(work.decorate(o))))))))));
    const added = projects.list();
    // D654 (private research, 2026-11-27 §3.2): the project decorator sees the folders added by hand too, so a
    // project with no task yet is a row (and the partner's project_change can find its key).
    const on = projectIdentities.decorate(added.length ? { ...base, projects: added } : base);
    const calls = phone.calls();
    // D312: every partner's own open questions, so On hand lists another partner's (a client leaves out the one it shows).
    const asks: PartnerAsk[] = partners.questions();
    const groups = taskGroups.list().filter((g) => !onHandAway.isGroup(g.id));
    // D481: every question open at the home, as of now: the one source of truth every client closes its stale cards by.
    // D1292: beside them, the ones set aside with their task: held by a client, counted and shown by none.
    const setAside = decisions.asideIds();
    const openAsks = { ids: decisions.openIds(), asOf: log.head(), ...(setAside.length ? { aside: setAside } : {}) };
    const savedViews = boardViews.list();
    // D966: a task starred in Past shows as pinned too (one fact), after the person's own pins.
    const side = sidebar.view();
    for (const c of on.tasks) if (!side.pins.some((p) => p.kind === "task" && p.id === c.taskId) && marksRef?.get(c.persona, c.taskId)?.starred) side.pins.push({ kind: "task", id: c.taskId });
    const final = { ...on, ...(added.length ? { projects: added } : {}), ...(calls.length ? { calls } : {}), ...(asks.length ? { asks } : {}), ...(groups.length ? { groups } : {}), ...(savedViews.length ? { views: savedViews } : {}), ...(side.pins.length || side.todos.length || side.folded.length || Object.keys(side.order).length || Object.keys(side.layouts ?? {}).length ? { sidebar: side } : {}), openAsks };
    return opts.truth === false ? final : truthDecorate(final);
  };
  if (opts.work?.judge) work.setJudge(opts.work.judge);
  work.untils.setSaid((taskId) => whatHolds(keepsRef?.wordsOf(taskId, { atReport: true }) ?? [])); // D1198: a note asks nothing; D1220: what still holds

  let proactiveRef: Proactive | undefined;
  // D388: `ducter proactive replay`, one at a time (set once the engine and its sources exist).
  let weekRef: (n?: number) => import("@ducter/protocol").WeekReport = () => {
    throw new Error("not ready yet");
  };
  let replayRef: ((o: { days?: number; web?: boolean }) => Promise<import("@ducter/protocol").ReplayReport>) | undefined;
  let calendarRef: Calendar | undefined;
  // D624: a small app can still be filled by a task's app_data; no board is offered.
  let isReview: (taskId: string) => boolean = () => false;
  /** D540: the standing permission to post reviews, as a fact with its means, for a review task (or nothing). */
  function reviewAsksLine(taskId: string, l: LangTag): string {
    if (!isReview(taskId)) return "";
    const r = taskSourcesRef?.reviewAsks?.();
    if (!r?.items.length) return "";
    const w = words(REVIEW_ASKS, l);
    const at = r.at ? new Intl.DateTimeFormat(l.startsWith("zh") ? "zh-CN" : "en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, ...(zone() ? { timeZone: zone() } : {}) }).format(new Date(r.at)) : "";
    return fill(w.line, { at, refs: r.items.slice(0, REVIEW_ASKS_MAX).map((i) => i.url ?? i.ref).join(w.sep) });
  }
  function reviewGoLine(taskId: string, l: LangTag): string {
    return isReview(taskId) ? reviewGoText(l) : "";
  }
  /** D540, D931: the person's kept go to post reviews, as the fact and its one means (or nothing). */
  function reviewGoText(l: LangTag): string {
    const s = standing.list().find((x) => x.action === "pr_review" && !x.taskId);
    if (!s) return "";
    const w = words(REVIEW_GO, l);
    const where = s.orgs?.length ? fill(w.where, { orgs: s.orgs.join(w.sep) }) : w.any;
    return fill(w.line, { where, said: s.text.slice(0, 200) });
  }
  const appFill = createAppFill({
    apps,
    persona: () => persona.id,
    keepOf: (id) => {
      const k = keepsRef?.ofTask(id);
      return k ? { id: k.id, title: k.name } : undefined;
    },
    tasksOfKeep: (keepId) =>
      (keepsRef?.sheets(persona.id).find((k) => k.id === keepId)?.taskIds ?? []).map((taskId) => ({ id: taskId, title: tasks.get(taskId)?.title ?? taskId })),
    tell: (id, text) => void runner?.send(id, text, undefined, "ducter", undefined, undefined, { cause: "news" }).catch((e) => console.warn(`[core] couldn't tell ${id} about its app:`, (e as Error).message)),
  });
  // D612: the apps this task may fill: its own, or one its Keep's rounds fill.
  const appFor = (taskId: string) => {
    const keep = keepsRef?.ofTask(taskId);
    return [...apps.byTask(taskId), ...(keep ? apps.byKeep(keep.id) : [])].filter((m) => !m.kind);
  };
  // D407: a task given an app writes its data (never its file), once a round.
  mcp.registerWhen(
    "task",
    "app_data",
    "Write this round's results into the person's small app you were given (its id came in a [Ducter] message): set {key: whole JSON value}, null removes a key. Data only; the app's look is the person's. Once a round, then wait_for the next; a round that only updated the app needs no report_to_main.",
    APP_DATA_SCHEMA,
    async (args, ctx) => {
      if (!ctx.taskId) throw new Error("app_data requires a task token");
      const a = args as { app?: unknown; set?: unknown };
      // D479: the keys come as JSON text (a schema every model family can hold).
      let set: Record<string, unknown>;
      try {
        set = jsonArg(a.set, "set") ?? {};
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
      const r = apps.fill(String(a.app ?? ""), ctx.taskId, set);
      if (!r.ok) return r.error;
      // D1014: a key the app never reads is kept but shown nowhere; say so, with the keys it reads.
      const written = Object.keys(set).filter((k) => set[k] !== null);
      const { unread, reads } = unreadKeys(apps.html(String(a.app ?? "")), written);
      if (unread.length)
        return `Kept: ${r.keys.join(", ")}. But the app shows only the keys ${reads.join(", ")}, so ${unread.join(", ")} ${unread.length === 1 ? "is" : "are"} seen nowhere. If they hold what it should show, write them again under the keys it reads, now. Then wait_for the next round and end your turn.`;
      return `Kept: ${r.keys.join(", ")}. Every device with the app open shows it now. Now wait_for the next round and end your turn.`;
    },
    (ctx) => !!ctx.taskId && appFor(ctx.taskId).length > 0,
  );
  // D276: 聊天软件 / Chat apps: the person's own Telegram bot and Slack app, more windows on this
  // one conversation (channels/hub.ts). Their quiet hours and "notifications off" are push's.
  const channels = createChannels({
    dataDir,
    turn: (p) => goalTurns.get(p) ?? [],
    log,
    decisions,
    // D601: 以后这类直接做 / Always do this tapped in a chat app (core's always.tap); D837: a
    // teammate's ask offers 以后 {name} 交来的都接 / Always take from {name} in the same slot,
    // carried out by team-hands (the rule kept, then this one taken).
    always: (id) => (teamHandsRef?.isAsk(id) ? teamHandsRef.always(id) : (alwaysRef?.tap(id) ?? { ok: false, error: "Open it in Ducter" })),
    media: { put: (b, o) => media.put(b, o), path: (id) => media.path(id) },
    clock,
    quiet: () => push.settings().quiet,
    notifyOff: () => push.settings().off === true,
    // D292: the conversation's language, else this computer's (nothing said yet).
    lang: () => talkLang(settings, log) ?? normalizeTag(Intl.DateTimeFormat().resolvedOptions().locale) ?? "en",
    personaName: () => persona.name,
    // D516: every partner in the one thread of each chat app (the bot is the default's).
    partners: () => (partners.on() ? partners.list().map((p) => ({ id: p.id, name: p.name })) : []),
    // D531: each partner's own name and face where the chat app shows a sender per message (Slack).
    face: (id) => {
      const p = partners.get(id) ?? partners.get(DEFAULT_PARTNER);
      return p ? { name: p.name, look: p.look } : undefined;
    },
    openUrl: opts.channels?.openUrl ?? (() => {
      const v = anywhereRef?.view();
      return v?.state === "on" && v.hostname ? `https://${v.hostname}/` : undefined;
    }),
    ...(opts.channels?.make ? { make: opts.channels.make } : {}),
    ...(opts.channels?.sleep ? { sleep: opts.channels.sleep } : {}),
    ...(opts.channels?.gapMs !== undefined ? { gapMs: opts.channels.gapMs } : {}),
    ...(opts.channels?.wechat ? { wechat: opts.channels.wechat } : {}),
    ...(opts.channels?.dingtalk ? { dingtalk: opts.channels.dingtalk } : {}),
    ...(opts.channels?.wecom ? { wecom: opts.channels.wecom } : {}),
    // D969 (research/299 case 6): a teammate's @ is read once before it costs a
    // partner turn: none ends in silence, one Auto's name becomes the hand-off ask code makes, and
    // anything else is the partner's turn as before. Under test only with a passed backend.
    ...(process.env.NODE_ENV !== "test" || opts.decide
      ? {
          // D1022: the person's own unaddressed words in a DM, when they start a new conversation there:
          // which partner (or an Auto a partner keeps) they are for, the partner the DM was with the fallback.
          route: createRouteRead({
            decide,
            partners: () =>
              partners.on()
                ? partners.list().map((p) => ({
                    id: p.id,
                    name: p.name,
                    ...(p.about ? { about: p.about } : {}),
                    autos: (keepsRef?.all() ?? []).filter((k) => k.life === "on" && (isOther(k.persona) ? k.persona === p.id : p.id === DEFAULT_PARTNER)).map((k) => ({ id: k.keepId, title: k.title, ...(k.said?.trim() ? { about: k.said } : {}) })),
                  }))
                : [],
          }),
          teammate: createMentionRead({
            decide,
            // The default partner's Autos that take work as it comes (D837: a teammate's @ reaches the default's bot).
            autos: () =>
              (keepsRef?.all() ?? [])
                .filter((k) => k.from.kind === "helper" && k.life === "on" && (!k.persona || k.persona === DEFAULT_PARTNER))
                .flatMap((k) => {
                  const h = k.from.kind === "helper" ? helpersRef?.get(k.from.helperId) : undefined;
                  return h && h.state === "on" ? [{ id: k.keepId, title: k.title, about: [h.about, h.brief].filter((x) => x?.trim()).join(" ") }] : [];
                }),
            hand: async (keepId, m) => {
              if (!keepsRef || !teamHandsRef) return false;
              const r = await keepsRef.change(keepId, { hand: m.text }, { by: "partner", from: { chat: m.kind, who: m.who, ...(m.thread ? { thread: m.thread } : {}), messageId: m.messageId } });
              return r.ok;
            },
          }),
        }
      : {}),
  });
  decideUsed = () => channels.view().some((v) => v.state === "linked") || partners.count() > 1;

  const early: LogEvent[] = []; // triggers that arrive before the partner is wired
  const trigger = (e: LogEvent) => {
    try {
      // #268: the turn runs as the default partner, never as another partner whose tool call
      // happened to wake it: AsyncLocalStorage would route its lines into that partner's conversation.
      actAs(undefined, () => partner!.onTrigger(e));
    } catch (err) {
      console.error(`[core] partner.onTrigger failed on ${e.kind}#${e.seq}:`, err);
    }
  };
  // D312: the other partners' sessions, each started on its first trigger (others.ts below).
  const sessions = new Map<string, Partner>();
  const starting = new Map<string, LogEvent[]>(); // triggers that came while its session was being made
  let factory: PartnerFactory | undefined;
  const views = new Map<string, CoreApi>();
  const partnerDir = (id: string) => join(dataDir, "partners", id);
  /** D486: removes another partner: its session ends; its conversation stays in the Log; its tasks and routines are the default's now. */
  const removeOther = (id: string): { ok: true } | { ok: false; error: PartnerError } => {
    const r = partners.remove(id);
    if (!r.ok) return r;
    const p = sessions.get(id) as (Partner & { close?: () => Promise<void> | void }) | undefined;
    sessions.delete(id);
    views.delete(id);
    bundleOf.delete(id);
    apps.reown(id, persona.id); // D1032: its apps stay the person's, the default's now
    void Promise.resolve(p?.close?.()).catch((err) => console.warn(`[core] closing partner ${id}:`, (err as Error).message));
    return { ok: true };
  };
  const startOther = (id: string, boot: boolean) => {
    if (!factory || sessions.has(id) || starting.has(id)) return;
    starting.set(id, []);
    void Promise.resolve()
      .then(() => factory!(viewOf(id), id, { dir: partnerDir(id), boot }))
      .then((p) => {
        sessions.set(id, p);
        for (const e of starting.get(id) ?? []) triggerOther(id, e);
      })
      .catch((err) => console.error(`[core] couldn't start partner ${id}:`, err))
      .finally(() => starting.delete(id));
  };
  const triggerOther = (id: string, e: LogEvent) => {
    const p = sessions.get(id);
    if (!p) {
      const q = starting.get(id);
      if (q) return void (q.length < 100 && q.push(e));
      if (!factory) return; // no way to answer yet (a stub home): its conversation is kept
      startOther(id, false);
      return void starting.get(id)?.push(e);
    }
    try {
      // #268: its turn runs as itself, not as whoever caused the wake (a pass from the default).
      actAs(id, () => p.onTrigger(asSeenBy(id, e)));
    } catch (err) {
      console.error(`[core] partner ${id} onTrigger failed on ${e.kind}#${e.seq}:`, err);
    }
  };
  const wake = (e: LogEvent) => {
    // D312: another partner's conversation, task, wait or routine wakes that partner, never the default.
    const who = partners.on() ? whose.ofEvent(e) : DEFAULT_PARTNER;
    if (who !== DEFAULT_PARTNER) return triggerOther(who, e);
    if (isOtherChannel(e.stream)) return;
    if (partner) trigger(e);
    else if (early.length < 100) early.push(e);
  };
  // D372: an errand's failed report that Ducter answers by retrying it on the smartest (set below).
  let kindRetryRef: KindRetry | undefined;
  // D426: before the wake below, so a report's lines are counted before it decides to hold it.
  const asks = createAsks({ log, tasks, release: (evs) => evs.forEach((e) => wake(e)) });
  asksRef = asks;
  log.subscribe((e) => asks.onEvent(e));
  // D1194: the person's words in the conversation, straight to the task that does that work.
  const straight = createStraight({
    log,
    tasks,
    asks,
    decide,
    send: async (taskId, text, clientId, media) => {
      if (!runner) throw new Error("runner is not available");
      return offer(runner, { taskId, text, mode: "steer", from: "user", ...(clientId ? { clientId } : {}), ...(media ? { media } : {}), cause: "person", conversation: true }, anyRefusal<never>((err) => { throw err; })); // refused: the partner has them; their own words, so no Stop refuses them
    },
    note: async (taskId, text) => runner?.send(taskId, text, "steer", "ducter", undefined, undefined, { cause: "partner" }),
    conversationOf: conversationOfTask,
    reachable: (t) => {
      if (process.env.DUCTER_STRAIGHT === "off" || work.routines.ofTask(t.taskId) || keepsRef?.ofTask(t.taskId)) return false;
      const dev = t.place.kind === "none" ? undefined : t.place.device;
      return !dev || dev === "local" || !!workersRef?.link(dev)?.online();
    },
    stopped: (taskId) => !!tasks.stopOf(taskId),
    pass: (e) => wake(e),
    reading: (stream) => ws.reading(partnerOfStream(stream) ?? DEFAULT_PARTNER),
    clock,
  });
  log.subscribe((e) => straight.onEvent(e));
  // D1200: the person is here (an app came up, they read or said something) and what they say next is read
  // first for whose it is: that read's session is opened now, not when they wait for it.
  const readyToRead = () => {
    if (process.env.NODE_ENV === "test" || opts.decide || !runner || settings.decideBackend() !== "model") return;
    if (straight.expects()) workReader().ready();
  };
  log.subscribe((e) => {
    if (e.kind === "read_receipt" || (e.kind === "decide_read" && (e.body as Bodies["decide_read"]).door === "work")) setTimeout(readyToRead, 0);
  });
  // D653 (research/244 rules 1 and 8): one living card per subject, and who speaks. The card
  // is kept before the wake below decides, so a repeated done/progress only revises it.
  let handoffsForSubjects: ReturnType<typeof createHandoffs> | undefined;
  const subjects = createSubjects({ log, tasks, handoffs: () => handoffsForSubjects });
  log.subscribe((e) => subjects.onEvent(e));
  // D661 (private research, 2026-11-27 §3.3 rule 4): one cheap-model line per report for the task's row. The
  // asker is set once the runner exists (below); until then reports wait in its queue.
  const gists: Gists = createGists({ log, ...(opts.gists?.ask ? { ask: opts.gists.ask } : {}),
    // D1237: a done report nothing else reads is read for a step it names, in the same call.
    handed: (id) => (nextSteps?.readsDone(id) ? { asked: (log.read({ stream: `task:${id}`, kinds: ["task_open"], limit: 1 })[0]?.body as Bodies["task_open"] | undefined)?.brief ?? "", said: wordsHeld(id).map((x) => x.text) } : undefined),
  });
  log.subscribe((e) => gists.onEvent(e));
  // D1226: a name for every task that came with none; its asker is set once the runner exists.
  const taskNames = createTaskNames({ log, tasks, ...(opts.names?.settleMs !== undefined ? { settleMs: opts.names.settleMs } : {}) });
  log.subscribe((e) => taskNames.onEvent(e));
  // D869 phase 2: 从 ChatGPT 带进来: a ChatGPT export the person sent is read into Ducter's own card;
  // that message's turn waits for it (the media store and the partner's Mem are set below).
  let moveInMedia: ReturnType<typeof createMediaStore> | undefined;
  const moveIn = createMoveInCard({
    log,
    decisions: () => decisions,
    media: () => moveInMedia,
    routines: () => ({
      propose: (d) => work.routines.propose(d as never),
      has: (name, brief) => work.routines.views().some((r) => r.name === name.slice(0, 60) && r.brief === brief.trim() && (r.state === "proposed" || r.state === "active" || r.state === "paused")),
    }),
    lang: () => langNow(),
    zone: () => settings.get().quiet?.tz ?? opts.work?.defaultZone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    persona: () => persona.id,
    release: (e) => wake(e),
    ...(opts.moveIn?.mem ? { mem: opts.moveIn.mem } : {}),
    ...(opts.moveIn?.readDelayMs !== undefined ? { readDelayMs: opts.moveIn.readDelayMs } : {}),
  });
  const unsubscribePartner = log.subscribe((e) => {
    if (!triggersPartner(e, (id) => decisions.get(id)) || !moveIn.wakes(e) || (e.kind === "report" && !subjects.shouldWake(e)) || !asks.wakes(e) || !work.wakes(e) || (proactiveRef && !proactiveRef.wakes(e)) || (calendarRef && !calendarRef.wakes(e)) || (taskSourcesRef && !taskSourcesRef.wakes(e)) || (kindRetryRef && !kindRetryRef.wakes(e)) || !appFill.wakes(e) || channelDoorRef?.wakes(e) === false) return;
    if (!straight.wakes(e)) return; // last: what it holds here goes on to the partner by itself
    wake(e);
  });
  // D832 (research/271 §4.1): a send in the person's own words cut off by a restart inside its
  // Undo window is recorded failed now (after the wake above, so the partner tells them), never sent.
  connections.recoverWords?.();

  // D191: 密码和银行卡 / Passwords & cards (D336; Autofill in code): saved sign-ins, cards and details, filled by reference in Ducter's browser.
  const autofill = createAutofill({ dataDir, persona: persona.id, mcp, log, tasks: tasks as never, decisions, version: DUCTER_VERSION, avoid: () => [dataDir, ...projects.list().flatMap((p) => (p.place.kind === "repo" ? [p.place.repoPath] : p.place.kind === "folder" ? [p.place.path] : []))], ...(opts.platform ? { platform: opts.platform } : {}), ...(opts.op ? { op: opts.op } : {}), ...(opts.opLimits ? { opLimits: opts.opLimits } : {}) });
  autofillRef = autofill;
  // D233: 密钥 / Keys a task asks the person for. No key value ever enters the Log: every event's
  // body is scrubbed of them on the way in (a command that printed one shows dots everywhere).
  // D539: keys copied between the person's computers on their Go; a task's ask_for_key looks there too.
  const keyWait = (h: string) => opts.keyWaitMs ?? MCP_CALL_WAIT[h as HarnessId]?.value ?? 50_000;
  const keyCopy = createKeyCopy({
    dataDir,
    log,
    decisions,
    tasks,
    mcp,
    workers: () => workersRef,
    homeName: () => computers.homeName(),
    computers: () => computers.workers?.() ?? [],
    lang: () => langNow(),
    waitMs: keyWait,
    ...(opts.keyCopy?.shelf ? { shelf: opts.keyCopy.shelf } : {}),
    ...(opts.keyCopy?.call ? { call: opts.keyCopy.call } : {}),
  });
  /** Whether the door holds a turn of this cause because the task is stopped or paused (turn-door.ts): the one answer for whoever asks before it sends. */
  const stoppedFor = (taskId: string, cause: import("@ducter/protocol/src/turn-door.ts").TurnCause): boolean => ((why) => why === "stop" || why === "left")(runner?.atDoor?.(taskId, cause));
  // D1021: 拿文件 / Bring files a task needs from another of the person's computers, on their one Go.
  /** D1225: an older Ducter on its computer says only the newest commit that is nowhere else. */
  const commitOf = (x: { commits?: string[]; head?: string } | undefined) => x?.head ?? x?.commits?.[0];
  const bringFiles = (bringRef = createBringFiles({
    log,
    decisions,
    tasks,
    mcp,
    workers: () => workersRef,
    homeName: () => computers.homeName(),
    computers: () => computers.workers?.() ?? [],
    lang: () => langNow(),
    ...(standing ? { standing } : {}),
    ...(opts.bringAgainMs ? { againMs: opts.bringAgainMs } : {}),
    media: () => mediaRef.store,
    talk: work.talk,
    commit: async (taskId) => commitOf(await runner?.onlyHere?.(taskId)),
    stopped: (taskId) => stoppedFor(taskId, "news"), // as news: a part of it stopped, or ended by them, holds what another task hands over too
    send: (taskId, text, media, go) => (runner ? runner.send(taskId, text, undefined, "ducter", undefined, media.length ? media : undefined, go ? { cause: "answer" } : { cause: "handover" }) : Promise.reject(new Error("runner is not available"))),
    ...(opts.bringCall ? { call: opts.bringCall } : {}),
    now: () => clock.now(),
  }));
  // D1134: a task's own write in the person's connection, with its files, on one card.
  const connectionAsk = createConnectionAsk({
    log,
    mcp,
    decisions,
    tasks,
    connections,
    writeGoes: () => api.writeGoes,
    shared: (taskId) => ((k) => !!k && !!(log.read({ kinds: ["keep"], text: k.id, limit: 1 })[0]?.body as Bodies["keep"] | undefined)?.spec)(keepsRef?.ofTask(taskId)),
    calendars: () => (calendarRef?.accounts().length ?? 0) > 0,
    media: () => mediaRef.store,
    call: opts.bringCall ?? computerCall(() => workersRef),
    lang: () => langNow(),
    // D1155: what came of the person's own tap: their answer, so it ends a Stop's hold.
    send: (taskId, text) => (runner ? runner.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "answer" }) : Promise.reject(new Error("runner is not available"))),
  });
  const keys = createKeys({ dataDir, mcp, log, decisions, store: autofill.store, tasks, copy: keyCopy, ...(opts.keyWaitMs !== undefined ? { waitMs: () => opts.keyWaitMs! } : {}) });
  autofill.keys = keys;
  // D599: 用一次性码登录 / a sign-in with a one-time code: the card with Open and Copy, settled by the CLI's own check.
  const deviceSignIn = createDeviceSignIn({ log, mcp, decisions, tasks, look: (spec, taskId) => work.look(spec, taskId), ...(opts.keyWaitMs !== undefined ? { waitMs: () => opts.keyWaitMs! } : {}), ...(opts.deviceCheckMs !== undefined ? { everyMs: opts.deviceCheckMs } : {}) });
  {
    const append = log.append.bind(log);
    const named = (t: string) => nameTasks(t, (id) => tasks.get(id)?.title);
    // D1197: words a person reads call a task by its title, wherever they are shown (a chat app too).
    const shown: Partial<Record<keyof Bodies, string>> = { ai_msg: "text", report: "summary", decision: "question" };
    const inWords = (kind: keyof Bodies, body: object): object => {
      const f = shown[kind];
      const v = f && (body as Record<string, unknown>)[f];
      return f && typeof v === "string" ? { ...body, [f]: named(v) } : body;
    };
    log.append = ((input: Parameters<typeof log.append>[0]) => append({ ...input, body: keys.scrub(inWords(input.kind, input.body)) } as typeof input)) as typeof log.append;
  }
  // D436: the media store is made further down; the browser keeps the checkout picture through this.
  const mediaRef: { store?: ReturnType<typeof createMediaStore> } = {};
  /** The browser profile a task works in, from its card alone: a restart forgets which tasks were in the browser. */
  const browserProfileOf = (c: { taskId: string; place: Place; cant?: { device?: string } }): string => {
    const p = c.place as { device?: string; profile?: string };
    const own = profileName(whose.ofTask(c.taskId) ?? persona.id, p.profile);
    const device = canonicalDevice(c.cant?.device ?? p.device ?? "");
    return device === "local" ? own : workerProfile(device, own);
  };
  // D1230: a computer whose browser can't start: said once, its tasks held, and gone on with once it can.
  const browserMend = createBrowserMend({
    tasks,
    devices: async () => {
      await browser?.settled(); // never "it can" from before this computer's own start was judged
      return (await devicesView?.frame())?.devices ?? [];
    },
    deviceKey: canonicalDevice,
    open: (taskId) => log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 1000 }).at(-1)?.body as Bodies["task_open"] | undefined,
    ownerOf: (taskId) => ((p) => (p === DEFAULT_PARTNER ? undefined : p))(whose.ofTask(taskId)),
    say: (text, owner) => void log.append({ stream: channelOf(owner), origin: "partner", kind: "ai_msg", ...(owner ? { persona: owner } : {}), body: { text } }),
    tell: async (taskId, text) => {
      if (!runner) throw new Error("no runner yet");
      const later = (err: Error) => { throw err; }; // tried again at its next look, once a Stop is over
      await offer(runner, { taskId, text, from: "ducter", cause: "goes_on" }, { stopped: later, gone: () => undefined, away: later, failed: later });
    },
    stopped: (taskId) => !!tasks.stopOf(taskId),
    // Only in the person's terminal: anywhere else what waits in line goes by itself, or with their next words.
    queued: (taskId) => !!api.lent?.(taskId) && (runner?.waiting?.(taskId) ?? 0) > 0,
    start: async (profile) => {
      if (!browser) throw new Error("Ducter's browser is off here");
      await browser.host.ensure(profile);
    },
    profileOf: browserProfileOf,
    changed: () => devicesView?.changed(),
    reopen: async (taskId) => {
      if (!runner?.reopen) throw new Error("no runner yet");
      await runner.reopen(taskId);
    },
    lang: () => langNow(),
    path: join(dataDir, "browser", "told.json"),
    me: computerSeen(),
  });
  // D151: Ducter's own browser (a server's 上网): its tools are listed only for tasks attached to it.
  const browser =
    opts.browser === false
      ? undefined
      : createDucterBrowser({ dataDir, mcp, log, tasks, decisions, persona: persona.id, cantStart: (taskId, profile, trouble) => browserMend.hold(taskId, profile, trouble), works: (taskId) => browserMend.release(taskId), onStart: (profile, error) => browserMend.started(profile, error), device: () => thisComputer(opts.update?.homeName), ...(opts.platform ? { platform: opts.platform } : {}), lang: () => { const l = settings.get().language; return intlLocale(l === "auto" ? undefined : l); }, workers: () => workersRef, workerBrowserVersion: (id) => workersRef?.online().find((w) => w.deviceId === id)?.hello?.abilities?.find((a) => a.id === "web")?.detail, scrub: (t) => autofill.scrub(t), signInWhy: async (taskId, site) => autofill.fill?.signInWhy(taskId, site), wants: (taskId, brief, needs) => { const open = log.read({ stream: `task:${taskId}`, fromSeq: 0, limit: 1, kinds: ["task_open"] })[0]?.body as { brief?: string; needs?: TaskNeeds } | undefined; return !!(needs ?? open?.needs)?.buy || (!(needs ?? open?.needs)?.phone && autofill.wants(brief !== undefined ? { brief } : open)); }, mayPay: (taskId, site, frame) => autofill.fill?.mayPay(taskId, site, frame) ?? false, media: () => mediaRef.store, signInElsewhere: (taskId, site, how) => loadout.signInElsewhere(taskId, site, runner, how), profileOf: (taskId) => ((c) => (c ? browserProfileOf(c) : undefined))(tasks.get(taskId)), chromeSites: { has: (site) => !!settings.get().chromeSites?.includes(site), add: (site) => settings.rememberChrome(site) }, tell: (taskId, text) => runner?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "result" }).catch((e) => console.warn(`[core] couldn't tell ${taskId} the browser is back:`, (e as Error).message)), proxyAuth: (p) => { const pw = autofill.store.proxyPassword(exitProxyKey(p)); return pw !== undefined && p.username ? { username: p.username, password: pw } : undefined; }, workerExit: (id) => workersRef?.online().find((w) => w.deviceId === id)?.hello?.exit, ...(opts.browser ?? {}) });
  browserRef = browser;
  if (browser) autofill.attachBrowser(browser.host);
  if (browser) decorateBrowsing = (o) => browser.decorate(o);
  // D840 (issue #433): 出口 / Exit on one computer's card under 上网. The setting is that computer's
  // own (its browser-exit.json); a proxy's password is kept on the home (Passwords & cards) and
  // handed only to the computer that runs Chrome, at its launch.
  const exitApi =
    opts.browser === false
      ? undefined
      : createExit({
          dataDir,
          workers: () => workersRef,
          passwordKept: (key) => autofill.store.proxyKept(key),
          running: (device) => {
            if (!browser) return false;
            const p = profileName(persona.id);
            return browser.host.inUse(device === "local" ? p : workerProfile(device, p));
          },
        });
  // D238: 用这台手机 / Use this phone: the person's own Android phones, through the Ducter app on each.
  let loanAskRef = opts.loanAsk;
  /** D1189: the device each of the latest messages was typed on ("": this computer); in memory, a restart forgets it. */
  const typedOn = new Map<number, string>();
  let deviceAuthRef: { list(): { id: string; name: string; kind: string; platform?: string }[] } | undefined;
  const handsets = createHandsets({
    dataDir,
    log,
    tasks,
    deviceName: (id) => deviceAuthRef?.list().find((d) => d.id === id && d.kind === "client")?.name,
    phones: () => (deviceAuthRef?.list() ?? []).filter((d) => d.kind === "client" && /android|ios|iphone/i.test(d.platform ?? "") && !/^iPad\b/.test(d.name)),
    // D1189: 用我手上这台手机 is already the yes for that one loan; anything unclear is the card.
    said: async ({ taskId, device, phone, others, since }) => {
      const card = tasks.get(taskId);
      if (!loanAskRef || !card || elsesPartner(card.persona)) return undefined;
      const lines = loanLines({ log, goals, taskId, ...(since !== undefined ? { since } : {}), now: clock.now(), typedOn: (seq) => (typedOn.has(seq) ? (typedOn.get(seq) === device ? "this_phone" : "elsewhere") : undefined) });
      return lines.length ? loanVerdict((await loanAskRef(loanPrompt({ task: card.title, phone, others, lines }))).text, lines) : undefined;
    },
    interrupt: (taskId) => runner?.interrupt(taskId) ?? Promise.resolve(),
    // The pill speaks the language of the lines the home sends it (zh and en tables; ko → en).
    language: () => { const l = settings.get().language; return l === "auto" ? undefined : pickTag(l, ["zh", "en"]); },
    tell: (taskId, text) => runner?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "result" }).catch((e) => console.warn(`[core] couldn't tell ${taskId} about the phone:`, (e as Error).message)),
    ...(opts.handset ?? {}),
  });
  // D217: Ducter's phone (an Android emulator on a Mac), on this computer's card as 用手机.
  const ownPhone =
    opts.ownPhone === false
      ? undefined
      : createDucterPhone({ dataDir, mcp, log, tasks, decisions, deviceName: () => savedHomeName(dataDir) ?? thisComputer(opts.update?.homeName), ...(opts.platform ? { platform: opts.platform } : {}), tell: (taskId, text) => runner?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "result" }).catch((e) => console.warn(`[core] couldn't tell ${taskId} the phone is back:`, (e as Error).message)), workers: () => (workersRef ? { link: (d) => workersRef!.link(d), ability: (id) => workerAbility(id, "phone") } : undefined), handsets: () => handsets, saved: (wants) => autofill.attachPhone(wants), ...(opts.ownPhone ?? {}) });
  if (ownPhone) {
    const before = decorateBrowsing;
    decorateBrowsing = (o) => ownPhone.decorate(before(o));
  }
  // D235: 用电脑 / Use the computer: a task in a Mac app uses the person's apps on the Mac it runs on.
  const computer =
    opts.computer === false
      ? undefined
      : createComputerUse({
          dataDir,
          mcp,
          log,
          tasks,
          ...(opts.platform ? { platform: opts.platform } : {}),
          workers: () => (workersRef ? { link: (d) => workersRef!.link(d), ability: (id) => workerAbility(id, "computer") } : undefined),
          interrupt: (taskId) => runner?.interrupt(taskId) ?? Promise.resolve(),
          tell: (taskId, text) => runner?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "result" }).catch((e) => console.warn(`[core] couldn't tell ${taskId} it was stopped:`, (e as Error).message)),
          // Tests with fake device probes never ask the real cua-driver.
          ...(opts.deviceProbes ? { perms: async () => undefined, ...(opts.deviceProbes.cua ? { cua: opts.deviceProbes.cua } : {}) } : {}),
          ...(opts.computer ?? {}),
        });
  if (computer) {
    const before = decorateBrowsing;
    decorateBrowsing = (o) => computer.decorate(before(o));
  }
  let devicesView: DevicesView | undefined;
  // D692 (issue #278): 装 cua-driver from the 用电脑 card. Its progress rides the devices
  // frame; when it ends the abilities are probed again, so the card moves on to the two switches.
  const cuaSetup =
    opts.cuaSetup ??
    createCuaSetup({
      ...(opts.platform ? { platform: opts.platform } : {}),
      onChange: () => {
        devicesView?.refresh();
        devicesView?.changed();
      },
    });
  // D157: the sites Ducter's own browser on each computer is signed in to (the ranking prefers the
  // computer where the user already signed in, over their Chrome: least access that does the job).
  const sitesOn = (deviceId: string, state: SiteState = "seen") => {
    const p = deviceId === "local" ? profileName(persona.id) : workerProfile(deviceId, profileName(persona.id));
    try {
      const mark = browser?.host.mark?.(p);
      return readSites(dataDir, p).filter((s) => stateOf(s, mark) === state).map((s) => s.site);
    } catch {
      return [];
    }
  };
  // D202: each agent's models on each computer: the home's through the runner's harness port, a
  // worker's through its `models` op (an older worker can't say: the card keeps the tier table).
  const modelCatalog =
    opts.models ??
    createModelCatalog({
      async read(device, harness) {
        if (device === "local") return runner?.harness.models?.(harness);
        const link = workersRef?.link(device);
        if (!link?.online()) return undefined;
        const r = await link.call<ListedModel[] | null>("models", { harness }, 20_000).catch(() => null);
        return Array.isArray(r) ? r : undefined;
      },
      // D352: the home's agents' versions as last probed: an updated agent's list is read again at once.
      version: (device, harness) => (device === "local" ? devicesView?.harnessesNow()?.find((h) => h.harness === harness)?.version : undefined),
    });
  const loadout = createLoadout({ log, tasks, settings, rules, said, devices: () => devicesView, sites: (id) => sitesOn(id), saidSites: (id) => sitesOn(id, "said"), models: modelCatalog, handset: () => handsets.any(), handsetOffer: () => handsets.offer(),
    // D770 (#361): another partner's own task default, only while it has partners (D486).
    partnerTasks: (persona) => {
      const p = persona && partners.on() ? partners.get(persona) : undefined;
      return p?.taskAgent ? { name: p.name, agent: p.taskAgent } : undefined;
    },
    partnerEffort: (persona) => (persona && partners.on() ? partners.get(persona)?.taskEffort : undefined),
    // D503: the partner's own account, as last read, is kept for the partner when another way to the same model exists.
    // D536: and every agent another partner thinks with of its own.
    reserve: () => {
      const hs = new Set<string>([effectiveBrain(settings.get().brain, settings.brainChosen(), devicesView?.thinkersNow()).harness]);
      for (const p of partners.list()) if (p.brain) hs.add(p.brain.harness);
      return [...hs].map((h) => { const usage = accountUsage.peek(h)?.usage; return { harness: h, ...(usage ? { usage } : {}) }; });
    },
    limitsNow: () => agentLimits.now(),
  });
  // D157: 我要合电脑了 / Move before closing: one decision for a computer.
  const closing = createClosing({ log, tasks, loadout, runner: () => runner });
  registerClosingTool(mcp, closing, langNow);
  // D352: the partner's 换成 … / "use … for this": a task's model, effort or agent, as the person said it.
  registerSwitchTool(mcp, { paused: (id) => !!stallsRef?.paused(id), loadout, tasks, models: modelCatalog, runner: () => runner, ...taskAgentCheck });
  // D390: 用 astra 跟我聊 / "switch yourself to Opus": what the partner itself thinks with.
  registerBrainSwitchTool(mcp, { settings, models: modelCatalog, home: () => devicesView?.harnessesNow(), partners });
  // D372: an errand on a fast tier that fails or stalls carries on on the smartest, once.
  kindRetryRef = createKindRetry({ log, loadout, runner: () => runner, retell: wake });
  log.subscribe((e) => kindRetryRef?.onEvent(e));
  // D473: a task that couldn't start, or stopped without a report, is mended by Ducter first:
  // retried or its place repaired within budgets, then handed to the partner to rethink.
  // D1164: a task that keeps stopping without a report pauses at the third in a row and asks once.
  const stalls = createStalls({
    log,
    tasks,
    decisions,
    lang: () => langNow(),
    clock,
    other: async (id) => limitWaits.handTo(id, tasks.get(id)?.harness ?? ""),
    hand: async (id, to) => (await loadout.switchTask(id, to.harness, to.model, runner)).ok,
    tell: async (id, text) => runner?.send(id, text, undefined, "ducter", undefined, undefined, { cause: "answer" }),
    goOn: (id) => runner?.goOn?.(id),
    leaves: (id) => workRef?.routines.leaves(id),
    // Its own rounds rest; an Auto whose one round this was goes on (its next round is another task).
    rest: (id) => void ((k) => k?.from.kind === "loop" && keepsRef!.act(k.keepId, { action: "pause" }))(((k) => k && keepsRef?.get(k.id))(keepsRef?.ofTask(id))),
  });
  log.subscribe((e) => stalls.onEvent(e));
  stallsRef = stalls;
  const mender = createMender({ log, tasks, stalls, places: () => { try { return api.places; } catch { return undefined; } }, runner: () => runner, clock, taken: (e) => !!kindRetryRef?.took(e) });
  log.subscribe((e) => mender.onEvent(e));
  // D293: the home's own key pair (made before the Bridge link: D324 names its connection with it).
  const identity = homeIdentity(dataDir);
  // D205: Settings › 伙伴's one-tap Bridge connection for the persona, run by the home's nmem.
  // D340: only the person's own home connects to their Mem by itself; a scratch, demo or test home waits to be asked.
  const byItself = opts.bridgeByItself ?? connectsByItself(dataDir);
  const bridgeLink = createBridgeLink({
    dataDir,
    byItself: () => byItself,
    // D369: the partner's word that Mem must sort out its mailbox, said on the connected pane.
    trouble: () => settings.bridgeTrouble(),
    identity: () => (settings.memMissing() ? undefined : persona.mem?.agentId),
    // D225: before Mem is in, the row still offers to put it in; connect names the persona's own id.
    fallbackIdentity: () => identityIdFor(persona.id),
    // Tests never reach the machine's real nmem (or Mem): without a fake one injected, the row is off.
    memoryOn: () => settings.get().memory && process.env.DUCTER_MEMORY !== "off" && (process.env.NODE_ENV !== "test" || !!opts.bridgeLink?.run),
    home: () => computers.homeName(),
    // D324: the home's key (D293) names its connection, so Mem's list says which computer holds each one.
    homeFp: () => identity.fp,
    // D757 (research/258 item 3): when the last message arrived — the Log's newest incoming
    // `bridge_msg`, read-only; the views say it in words and the health check reports it.
    lastArrival: () => lastArrivalIn(log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 200 })),
    ...(opts.bridgeLink ?? {}),
  });
  bridgeLink.onChange(() => settings.bridgeChanged());
  // D494: 帮手 / Helpers: named addresses of the person's in Bridge, owned by this home (helpers.json).
  // Their addresses are made while the home's Bridge is connected; a scratch home (byItself false) waits too.
  const helpers = createHelpers({
    dataDir,
    link: () => (bridgeLink.context() ? bridgeLink : undefined),
    partnerName: () => persona.name || "Ducter",
    home: () => computers.homeName(),
    // D507: the partner's creation reply said the address was being made: when it is ready (or Mem
    // refused the name) the person hears it once, in the conversation, as the partner's own line.
    // D887: named by its Auto's title; a channel the person said feeds it (or one already
    // handed to it, Settings' line) is what the ready line speaks of.
    say: (h, how) => {
      const k = keepsRef?.all().find((x) => x.from.kind === "helper" && x.from.helperId === h.id && x.life !== "stopped");
      const title = k?.title ?? h.name;
      const bound = channelBindRef?.lines().find((l) => l.auto === title || l.auto === h.name)?.channel;
      log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: helperSaidWords(langNow(), { name: h.name, title, ...(h.channel ? { channel: h.channel } : {}), ...(bound ? { bound } : {}), ...(h.every ? { every: true } : {}) }, how) } });
    },
  });
  helpersRef = helpers;
  helpers.onChange(() => settings.bridgeChanged());
  helpers.onChange(() => onHandChanged());
  bridgeLink.onChange(() => void helpers.tick());
  bridgeLink.onMemReady(() => void helpers.tick());
  const helperTimer = setInterval(() => void helpers.tick(), HELPER_RETRY_MS);
  // D609: one record per hand-off item, all doors through it. The partner sets the way back to an
  // agent in its Space; a task gets it by the runner's send.
  let readyJudgeAsk: ReadyJudge | undefined = opts.readyJudge;
  // The Auto a task is a round of, however old the round; a task it only looks after is not one.
  const keepOfClock = (rid: string | undefined) => (rid ? keepsRef?.all().find((k) => k.life === "on" && k.from.kind === "routine" && k.from.routineId === rid)?.keepId : undefined);
  const autoOf = (id: string) => keepOfClock(workRef?.routines.ofTask(id));
  // D1222: whether what was read still holds, right before a step or an answer.
  // D967: as it was when the event was written (D1222); now, without one.
  const elsesPartner: SomeoneElse = (p, seq) => ((w) => (w === undefined ? "unknown" : w === "other"))(partners.talkedBy(p, seq));
  const personsLines = ownWordsOf(elsesPartner);
  const stillDeps = {
    log,
    on: () => true,
    asksFirst: (id?: string) => !!standing.asksFirst(id),
    live: (id: string) => !["done", "failed", "dropped", "superseded"].includes(tasks.get(id)?.attention ?? "") && !stoppedFor(id, "next"),
    standing: () => standing.list(),
    someoneElse: elsesPartner,
  };
  const readyGo = createReadyGo({
    log,
    goFor: (keepId, repo) => standing.readyGoes(keepId).find((s) => s.orgs!.includes(repo.toLowerCase())),
    goesOf: (keepId) => standing.readyGoes(keepId),
    autoOf,
    handoffs: () => handoffs.all(),
    owned: (id) => workRef?.owned.of(id) ?? [],
    from: (id) => tasks.get(id)?.untrusted?.from ?? [],
    read: async (pr) => runner?.readPr?.(pr),
    mark: async (id, pr, head) => (await runner?.markReady?.(id, pr, head)) ?? { ok: false, message: "no runner" },
    judge: () => readyJudgeAsk,
    used: (id) => void standing.firstUse(id),
    asksFirst: (id) => !!standing.asksFirst(id), // D1222
    still: (id) => ((s) => () => s() === undefined)(createStill(stillDeps)(id)),
  });
  // D1135: whose words each piece of work goes back to, by record; shown nowhere and nothing acts on it yet.
  const goals = createGoals({
    log,
    handoffs: () => handoffs?.all() ?? [],
    auto: (id) => ((k) => (k && !elsesPartner(k.persona) ? { title: k.title, said: k.said, ...(k.limits ? { limits: k.limits } : {}), at: k.editedAt ?? k.createdAt } : undefined))(keepsRef?.get(id)),
    autoOfRoutine: keepOfClock,
    repoOf: (id) => goalRepoOf(id),
    someoneElse: elsesPartner,
  });
  const goalRepoOf = (id: string): string | undefined => {
    const c = tasks.get(id);
    const clone = c?.place?.kind === "repo" && c.place.clone ? repoOfClone(c.place.clone)?.repo : undefined;
    return clone ?? /^github\.com\/([\w.-]+\/[\w.-]+)$/.exec(c?.projectKey ?? "")?.[1] ?? workRef?.owned.of(id)[0]?.split("#")[0]?.toLowerCase();
  };
  const goalTurns = new Map<string, number[]>();
  // D1222: the one door a question goes through before it reaches the person, and finishing reviewed pull requests.
  let askReadRef = opts.askRead;
  let askDoorRef: AskDoor | undefined;
  const silentGo = createSilentGo({ log, ask: () => askReadRef }); // D1254
  let finishJudgeRef: FinishJudge | undefined = opts.prFinish?.judge;
  let finishRef: PrFinish | undefined;
  let prMergesRef: ReturnType<typeof createPrMerges> | undefined;
  let editsRef: Edits | undefined;
  let editsOut: ((pr: string, its: readonly string[], head: string | undefined, since: number) => Promise<LeftOut[]>) | undefined;
  // D1252: what the person or their own tasks hand to an Auto of theirs is taken by the Auto itself.
  const autoTake = createAutoTake({
    log,
    clock,
    lang: () => langNow(),
    handoffs: () => handoffs,
    helper: (id) => helpersRef?.get(id),
    life: (id) => ((k) => (helpersRef?.get(id)?.state === "on" && (!k || k.life === "on") ? "on" : k?.life === "paused" ? "paused" : "stopped"))(keepOfHelper(id)),
    where: (id) => api.autoWhere?.(id) ?? Promise.resolve(undefined),
    runner: () => runner ?? undefined,
    task: (id) => tasks.get(id),
    shared: (p) => elsesPartner(p) !== false,
    keep: (id) => ((k) => (k ? { id: k.keepId, title: k.title } : undefined))(keepOfHelper(id)),
    over: (id) => {
      const c = tasks.get(id);
      if (!c) return undefined;
      if (c.attention === "dropped") return neverStarted(c) ? undefined : "ended";
      const s = tasks.stopOf(id);
      if (s) return s.ended ? "ended" : "stopped";
      return tasks.stoppedAt(id) > 0 && nextSteps?.stoppedByThem(id) ? "ended" : undefined;
    },
  });
  /** An inbox Auto as the person keeps it (the live one, when it was ever made again). */
  const keepOfHelper = (id: string) => ((ks) => ks.find((x) => x.life === "on" || x.life === "paused") ?? ks.at(-1))((keepsRef?.all() ?? []).filter((x) => x.from.kind === "helper" && x.from.helperId === id));
  const handoffs: ReturnType<typeof createHandoffs> = createHandoffs({
    log,
    take: () => autoTake,
    // D1252: a question about hand-overs asks nothing any more once every one of them is settled: about three,
    // it stays for the two the person's own didn't cover.
    onCovered: (h) => {
      const over = new Set(log.read({ stream: "channel", kinds: ["decision_resolved"], limit: 5000 }).map((e) => (e.body as Bodies["decision_resolved"]).decisionId));
      for (const e of log.read({ stream: "channel", kinds: ["decision"], has: ["askedOf"], limit: 500 })) {
        const b = e.body as Bodies["decision"];
        if (!over.has(b.decisionId) && b.askedOf?.length && b.askedOf.some((m) => h.messages?.includes(m)) && b.askedOf.every((m) => ((rs) => rs.length > 0 && rs.every((r) => HANDOFF_TERMINAL.has(r.state)))(handoffs.ofMessage(m))))
          log.append({ stream: "channel", origin: "system", kind: "decision_resolved", body: { decisionId: b.decisionId, option: "hold", by: "ended", settled: true } });
      }
    },
    goalOf: (a) => goals.forHandoff(a),
    helper: (id) => helpersRef?.get(id),
    now: () => clock.now(),
    lang: () => langNow(),
    taskTitle: (id) => tasks.get(id)?.title,
    // D837: taken is a fact: a teammate in a chat-app thread is told 交给 {auto} 了 only once one
    // of the Auto's tasks claimed the record (core's team-hands posts it into the thread).
    onTaken: (h) => teamHandsRef?.onTaken(h),
    // D856: a bound channel's follow-ups wait for the task that takes their conversation.
    tellTask: async (taskId, text) => {
      const c = tasks.get(taskId);
      if (!c) return false;
      if (["done", "failed", "dropped", "superseded"].includes(c.attention)) {
        log.append({ persona: c.persona, stream: `task:${taskId}`, origin: "system", kind: "task_event", body: { taskId, role: "system", from: "ducter", text } });
        return true;
      }
      if (!runner) return false;
      await runner.send(taskId, text, undefined, "partner", undefined, undefined, { cause: "handover", keep: true });
      return true;
    },
    onChange: () => (onHandChanged(), void channelBindRef?.flush().catch(() => {})),
    // D628: an issue hand-off settles when GitHub says the issue is closed (a merged PR is
    // the usual way); the look runs only for an issue a helper was handed.
    ...(process.env.NODE_ENV === "test"
      ? {}
      : {
          issueState: async (ref: string) => {
            const [repo, n] = ref.split("#");
            if (!repo || !n) return undefined;
            const r = await work.look({ argv: ["gh", "api", `repos/${repo}/issues/${n}`, "--jq", "{state: .state, reason: .state_reason}"], succeedWhen: { path: "state", equals: "closed" } }, "");
            if (!r.ok) return undefined;
            try {
              const j = JSON.parse(r.output ?? "") as { state?: string };
              return j.state === "closed" ? "closed" : undefined;
            } catch {
              return undefined;
            }
          },
        }),
  });
  // D653: the subject cards read the hand-off records lazily (this one is made after them).
  handoffsForSubjects = handoffs;
  // D837: a teammate's ask in a chat-app thread is never a Go. Code guards it: a rule for that
  // teammate and that Auto hands at once, else the person gets one card; the teammate hears the
  // one line only once the Auto's task takes the record. The rules show on the Auto's page.
  let teamHandsRef: TeamHands | undefined;
  const teamHands = createTeamHands({
    dataDir,
    log,
    decisions,
    handoffs: () => handoffs,
    lang: langNow,
  });
  teamHandsRef = teamHands;
  // The taken line goes back into the thread the ask came from (the hub's own say: no buttons,
  // no reply route; the teammate is not the linked person). Wired once the hub exists.
  teamHands.setTellChat((to, text) => channels.post(to.kind as import("@ducter/protocol").ChannelKind, to.chat, text, to.thread));
  // D856: a Slack channel a team's flow repository binds to an Auto's inbox, carried by this
  // home's own Slack app (Slack splits an app's events across its readers: a second one would take
  // them). What arrives is Bridge mail to the Auto's inbox, as any agent's; its reply goes into the thread.
  // D883: the binding is the owner's go for work arriving there, so the home takes a
  // bound channel's item itself: the Auto's task opens, the thread hears 收到 and the outcome, and the
  // owner's partner wakes only for a yes the Auto asks of them or a task that failed.
  const ownerOfHelper = (helperId: string) => keepsRef?.all().find((x) => x.from.kind === "helper" && x.from.helperId === helperId && x.life !== "stopped")?.spec?.keeper?.split("/")[0] || undefined;
  const channelDoor = (channelDoorRef = createChannelDoor({
    log,
    now: () => clock.now(),
    lang: () => langNow(),
    helper: (id) => helpers.get(id),
    runner: () => runner,
    handoffs: () => handoffs,
    post: (messageId, text) => channelBindRef?.reply(messageId, text) ?? Promise.resolve(false),
    status: (messageId, run, text) => channelBindRef?.status(messageId, run, text) ?? Promise.resolve(false as const),
    owner: ownerOfHelper,
    // D935: the same placement task_open gives Bridge mail (api.autoWhere, D927, set below).
    where: (helperId) => api.autoWhere?.(helperId) ?? Promise.resolve(undefined),
    // D939 (2026-12-09): the push line the run's file would need, read from the clone's own git
    // config (never git itself: everything in that folder was written by the task), on this computer only.
    paused: (id) => tasks.stopOf(id)?.seq ?? !!stallsRef?.paused(id), // D1164, D1229
    pushNeed: async (taskId, at) => {
      const p = tasks.get(taskId)?.place;
      if (p && "device" in p && p.device && p.device !== "local") return undefined;
      const dir = resolve(join(dataDir, "scratch", taskId), at.dir);
      const git = join(dir, ".git");
      if (!existsSync(git) || !lstatSync(git).isDirectory()) return undefined;
      const url = /\[remote "origin"\][^[]*?^\s*url\s*=\s*(\S+)/m.exec(readFileSync(join(git, "config"), "utf8"))?.[1];
      const repo = url ? githubRepoOfUrl(url) : undefined;
      return repo ? pushLineNeeded(pushAllowFor(taskId) ?? [], repo, `refs/heads/${at.branch}`) : undefined;
    },
    // D974: the run's computer by the name its owner gave it, for the one line when it isn't answering.
    computer: (taskId) => {
      const p = tasks.get(taskId)?.place;
      const dev = p && "device" in p ? p.device : undefined;
      if (!dev || dev === "local") return undefined;
      return devices.list().find((x) => x.id === dev || x.name === dev)?.name ?? dev;
    },
    // D993: connected now: its session is being brought back, not a computer that isn't answering.
    reachable: (taskId) => {
      const p = tasks.get(taskId)?.place;
      const dev = p && "device" in p ? p.device : undefined;
      if (!dev || dev === "local") return undefined;
      const id = devices.list().find((x) => x.id === dev || x.name === dev)?.id ?? dev;
      return !!workersRef?.link(id)?.online();
    },
    zone: () => settings.get().quiet?.tz ?? opts.work?.defaultZone,
    setTimer: (fn, ms) => clock.setTimeout(fn, ms),
    clearTimer: (h) => clock.clearTimeout(h),
    // D988: a word in its thread waits on an answer: Ducter's own word, steered into the turn.
    nudge: async (taskId, text) => {
      if (!runner) return false;
      await runner.send(taskId, text, "steer", "ducter", undefined, undefined, { cause: "handover" });
      return true;
    },
  }));
  mcp.registerWhen(
    "task",
    "inbox_reply",
    "Write into the chat thread the work you are on came from (a post in a channel bound to the Auto's inbox). Short, in the poster's language; the user is not in that thread. kind: ask (a question or an OK you need from someone there; their answer comes back to you as a new message), answer (to what someone there just said), status (where it stands: what runs, what you wait on; it edits the run's one status post there, no new message).",
    { type: "object", properties: { text: { type: "string", description: "Your words to the person who posted it" }, kind: { type: "string", enum: ["ask", "answer", "status"] },
        goesAfterMin: { type: "number", description: "With kind ask only: go ahead with your default if nobody there answers in this many minutes (1 to 120). Only for a step that can still be stopped or undone, or one your rules say goes on silence; never for paying, deleting, or writing to someone new. Ducter adds the countdown to your words and wakes you then." },
        default: { type: "string", description: "With goesAfterMin: what you will do when nobody answers, in their language (按计划发 RC1)" } }, required: ["text", "kind"] },
    async (args, ctx) => {
      if (!ctx.taskId || !channelDoor.taskOf(ctx.taskId)) return { ok: false, note: "This task isn't working on a post from a bound channel: there is no thread to write into." };
      let text = typeof (args as { text?: unknown })?.text === "string" ? (args as { text: string }).text : "";
      const k = (args as { kind?: unknown })?.kind;
      const kind = k === "ask" || k === "answer" || k === "status" ? k : undefined;
      // D1030: silence is a yes after a said time: the countdown is said where the ask is, so the go is never a surprise.
      const a = args as { goesAfterMin?: unknown; default?: unknown };
      const mins = countdownMinutes(a.goesAfterMin);
      const dflt = typeof a.default === "string" ? a.default.trim() : "";
      if (mins && (kind !== "ask" || !dflt)) return { ok: false, note: "goesAfterMin goes with kind ask and a default: what you will do when nobody answers." };
      const cd = mins ? countdownAsk(text, mins, dflt) : undefined;
      if (cd) text = cd.text;
      const ok = await channelDoor.reply(ctx.taskId, text, kind);
      if (ok && cd && workRef) {
        const taskId = ctx.taskId;
        const before = workRef.waiters.views().filter((v) => v.taskId === taskId && v.wakes === "task" && v.state === "armed" && !v.check && !v.event && !v.watch && !v.judge);
        const w = workRef.waiters.arm({ reason: cd.reason, taskId, at: new Date(clock.now() + mins * 60_000).toISOString(), wakes: "task" });
        for (const v of before) workRef.waiters.cancel(v.waiterId, { by: "task", replacedBy: w.waiterId });
        return { ok: true, goesAt: w.at, note: `Posted with its countdown. You are woken in ${mins} minutes: if nobody there answered by then, do what you said (${dflt}) and say in one line in the thread that you started; if someone answered, follow their words instead. End your turn now.` };
      }
      return ok ? { ok: true, note: kind === "status" ? "The run's status post in their thread says it now." : "Posted into their thread. Their answer, if any, arrives here as a new message." } : { ok: false, note: "It didn't go into the thread (the chat app refused or is away). Carry on; your done summary is posted when you report." };
    },
    (ctx) => !!channelDoor.taskOf(ctx.taskId),
  );
  const channelBind = (channelBindRef = createChannelBind({
    self: (service) => channels.linkedId(service),
    dataDir,
    log,
    now: () => clock.now(),
    lang: () => langNow(),
    handoffs,
    local: (inbox) => {
      // D1017: by its name, else by its address: one missed here went out as mail to itself.
      const h = helpers.byInbox(inbox);
      if (!h) return undefined;
      const k = keepsRef?.all().find((x) => x.from.kind === "helper" && x.from.helperId === h.id && x.life !== "stopped");
      const owner = k?.spec?.keeper?.split("/")[0] || undefined;
      return { helper: h.id, title: k?.title ?? h.name, ...(owner ? { owner } : {}), about: [h.about, h.brief].filter((x) => x?.trim()).join("\n\n"), ...(h.every ? { every: true } : {}) };
    },
    judge: (q) => (doorJudge ? doorJudge(q) : Promise.resolve(undefined)),
    door: channelDoor,
    // D893: a post's files go with its words, as a person's own pictures and files do.
    tellTask: async (taskId, text, media, owner) => {
      if (!runner) return false;
      // D974: a word in the thread is never lost: when the run's session can't start
      // it is held and goes first with the next session (hel 2026-12-10, 「在 GA 流程了么？」).
      await runner.send(taskId, text, undefined, "partner", undefined, media?.length ? media : undefined, { keep: true, ...(owner ? { cause: "answer" } : { cause: "handover" }) });
      return true;
    },
    // D1018: the owner's own word in the run's thread answers its open card, as their tap would.
    ownerWord: (taskId, said, at) => answerFromThread({ decisions, decide }, taskId, said, at),
    atWork: (taskId) => {
      const c = tasks.get(taskId);
      return !!c && !["done", "done_claimed", "failed", "dropped", "superseded"].includes(c.attention);
    },
    // D934: a follow-up reopens its item's ended task, unless the person dropped it.
    canReopen: (taskId) => {
      const c = tasks.get(taskId);
      return !!c && c.attention !== "dropped" && c.attention !== "superseded";
    },
    // D890: an Auto whose last Ready check found something missing holds the follow-up (its gate
    // says the one line, once per check); autoReadies' change flushes it once it is ready.
    ready: async (helperId) => {
      const k = keepsRef?.all().find((x) => x.from.kind === "helper" && x.from.helperId === helperId && x.life !== "stopped");
      const gate = k ? autoReadyRef?.gate(k.keepId) : undefined;
      return gate ? (await gate()).go : true;
    },
    post: (chat, text, thread, as, kind, mentions) => channels.postAs(kind ?? "slack", chat, text, thread, as, mentions),
    canEdit: (kind) => channels.canEdit(kind ?? "slack"),
    edit: (chat, id, text, as, kind) => channels.editAs(kind ?? "slack", chat, id, text, as),
    chatName: (chat, kind) => channels.chatName(kind ?? "slack", chat),
    // D893: a post's file is kept in the home's media store, as any file a person sends (D259), and
    // reaches the Auto's task the way theirs do. Mem's copy (D566's path) is an extra, and the only
    // way for an Auto on another runtime.
    keep: (bytes, name) => media.put(bytes, { name, sent: true }),
    saveFile: async (bytes, name) => {
      const mf = bindingMemFiles;
      if (!mf) return undefined;
      const m = media.put(bytes, { name, sent: true });
      const r = await mf.save(m.id, "partner");
      return r.ok ? r.saved.uri : undefined;
    },
    // D893: the one notice in a channel connected from the app.
    notice: (chat, text, kind) => channels.post(kind ?? "slack", chat, text),
    onChange: () => channels.setBinding(channelBind),
  }));
  // D1042: what a bound thread held for a task drains on its own: once at start and every minute,
  // not only on a hand-off or Ready change (hel, 2026-12-15: sixteen words waited through a restart).
  const channelBindTimer = process.env.NODE_ENV === "test" ? undefined : setInterval(() => void channelBind.flush().catch(() => {}), 60_000);
  (channelBindTimer as { unref?: () => void } | undefined)?.unref?.();
  if (channelBindTimer) setTimeout(() => void channelBind.flush().catch(() => {}), 5_000).unref?.();
  channels.setBinding(channelBind);
  // D893: an Auto's owner connects a Slack channel to it from its page, or by telling the partner.
  const chatGroups: ChatGroups = createChatGroups({
    log,
    channels,
    bind: channelBind,
    autoOf: (keepId) => {
      const k = keepsRef?.get(keepId);
      if (!k || k.from.kind !== "helper" || k.life === "done" || k.life === "stopped") return undefined;
      const h = helpers.get(k.from.helperId);
      return h ? { helperId: h.id, inbox: h.name, title: k.title } : undefined;
    },
  });

  // D633: one settle path for everything Ducter holds about an outside thing (a task, a
  // hand-off, a Keep's item and a wait). Its own looks (owned_news) and a new hand-off settle at
  // once; GitHub is read on start and hourly for the rest. Tests enable the read with holdingsEveryMs.
  const holdings = createHoldings({
    log,
    tasks,
    handoffs,
    waiters: work.waiters,
    loops: work.loops,
    look: (spec, taskId) => work.look(spec, taskId),
    tell: async (taskId, text) => runner?.send(taskId, text, undefined, "partner", undefined, undefined, { cause: "result", keep: true }),
    keeps: () => keepsRef,
    clock: workClock,
    ...(opts.work?.holdingsEveryMs !== undefined ? { everyMs: opts.work.holdingsEveryMs } : process.env.NODE_ENV === "test" ? {} : { everyMs: HOLDINGS_EVERY_MS }),
  });
  // D633: the first start of this version repairs hel's stale 在做 / 等结果 cards once (a
  // marker file), logged on each task; absent in ordinary unit tests unless enabled.
  const closeLoopRepair = createCloseLoopRepair({ dataDir, log, tasks, waiters: work.waiters, loops: work.loops, holdings, onChange: () => onHandChanged() });
  // DUCTER_CLOSE_LOOP_REPAIR=0 is a demo's seam to draw the old board; never a person's setting.
  if (process.env.DUCTER_CLOSE_LOOP_REPAIR !== "0" && (opts.work?.holdingsEveryMs !== undefined || process.env.NODE_ENV !== "test")) void closeLoopRepair.run().catch((err) => console.warn(`[core] the close-loop repair failed: ${(err as Error).message}`));
  // D628: a task that wakes anyway after its hand-off's ref ended hears the truth once.
  work.setSettledNote((taskId, lang) => holdings.noteFor(taskId, lang));
  /** D494: a helper's work on hand (its tasks it still holds, D507) and what it took in the last 7 days, from the Log. */
  const helperCount = (id: string) => {
    const since = Date.now() - 7 * 86_400_000;
    const week = helperIndex.ins.filter((x) => x.helper === id && x.at >= since).length;
    // D952: its items once (each a task it holds), never once per task it was handed.
    const open = new Set(helperItemsOf(id).map((x) => x.taskId)).size;
    return { open, week };
  };
  (helperTimer as { unref?: () => void }).unref?.();
  // D295: a glance at Mem itself for Settings › 记忆 (its count, what other AI tools saved), gated like the row.
  const memGlance = createMemGlance({
    run: opts.bridgeLink?.run ?? nmemCall({ env: opts.bridgeLink?.env }),
    on: () => settings.get().memory && process.env.DUCTER_MEMORY !== "off" && process.env.DUCTER_BRIDGE !== "0" && !settings.memMissing() && (process.env.NODE_ENV !== "test" || !!opts.bridgeLink?.run),
    changed: () => settings.bridgeChanged(),
    // D710: the glance's and the pasts' TTL follow the home's clock (a demo's fake one included).
    now: () => clock.now(),
  });
  settings.setGlance(() => memGlance.get(), memGlance);
  // D465: what Mem would like the person to settle, and the rules on, for the same page, gated like the glance.
  const memCheck = createMemCheck({
    run: opts.bridgeLink?.run ?? nmemCall({ env: opts.bridgeLink?.env }),
    on: () => settings.get().memory && process.env.DUCTER_MEMORY !== "off" && process.env.DUCTER_BRIDGE !== "0" && !settings.memMissing() && (process.env.NODE_ENV !== "test" || !!opts.bridgeLink?.run),
    changed: () => settings.bridgeChanged(),
    // D569: the partner's suggestion for each ask, on its cheap model, judged from Mem's own facts.
    advise: opts.memAdvise ?? (process.env.NODE_ENV === "test" ? undefined : async (prompt) => (await createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: () => brainInUse(), dataDir, cheap: true, dir: "judge", timeoutMs: 60_000, system: "You answer with one line of JSON and nothing else. You never use tools." })(prompt)).text),
    lang: () => langNow(),
    // D961: a pair the partner settled itself goes to the Log, for Done for you (with Undo).
    settled: (s) => void log.append({ stream: "memory", origin: "partner", kind: "mem_settled", body: s }),
  });
  settings.setCheck(
    () => memCheck.get(),
    (id, answer) => memCheck.answer(id, answer),
    // D961: Undo on a pair it settled: both kept in Mem, then the Log says so (撤回了 / Undone).
    async (seq) => {
      const e = log.read({ fromSeq: seq, limit: 1, kinds: ["mem_settled"] })[0];
      if (!e || e.seq !== seq) return false;
      const b = e.body as Bodies["mem_settled"];
      if (b.undoOf !== undefined || !b.ids) return false;
      if (log.read({ fromSeq: seq + 1, limit: Number.MAX_SAFE_INTEGER, kinds: ["mem_settled"] }).some((x) => (x.body as Bodies["mem_settled"]).undoOf === seq)) return true;
      if (!(await memCheck.undo(b.ids))) return false;
      log.append({ stream: "memory", origin: "user", kind: "mem_settled", body: { ...b, undoOf: seq } });
      return true;
    },
  );
  // D375: Mem's own health on the home (its doctor) for the same page's Nowledge Mem head, gated like the glance.
  const memHealth = createMemHealth({
    run: opts.bridgeLink?.run ?? nmemCall({ env: opts.bridgeLink?.env }),
    on: () => settings.get().memory && process.env.DUCTER_MEMORY !== "off" && process.env.DUCTER_BRIDGE !== "0" && !settings.memMissing() && (process.env.NODE_ENV !== "test" || !!opts.bridgeLink?.run),
    agents: async () => ((await devicesView?.frame())?.devices ?? []).find((x) => x.home)?.harnesses.filter((h) => h.installed && !memPluginsRef?.present("local", h.harness)).map((h) => h.harness) ?? [], // D1143: Mem's own plugin check says it's in: never "not connected yet"
    changed: () => settings.bridgeChanged(),
  });
  settings.setHealth(() => memHealth.get(), (ok) => memHealth.searched(ok));
  // D368: the person's Working Memory (their day's focus in Mem), for the partner's L4 and the morning note; gated like the glance.
  const wmRun = opts.workingMemory?.run ?? opts.bridgeLink?.run;
  const workingMemory = createWorkingMemory({
    run: wmRun ?? nmemCall({ env: opts.bridgeLink?.env }),
    on: () => settings.get().memory && process.env.DUCTER_MEMORY !== "off" && !settings.memMissing() && (process.env.NODE_ENV !== "test" || !!wmRun),
    space: () => persona.mem?.space,
    now: () => clock.now(),
    today: () => dayKey(clock.now(), zone()),
    ...(opts.workingMemory?.ttlMs !== undefined ? { ttlMs: opts.workingMemory.ttlMs } : {}),
    // Called only after a read (never while this block runs), so wmSection below is there by then.
    read: (content, date) => wmSection.sawWorkingMemory(content, date),
  });
  // D905: Ducter's own few lines in that Working Memory (its `## Ducter` section), so the
  // person's other AI tools start the day knowing what Ducter carries; the person's switch, gated like the read.
  const wmSection: WmSection = createWmSection({
    dataDir,
    run: wmRun ?? nmemCall({ env: opts.bridgeLink?.env }),
    memOn: () => settings.get().memory && process.env.DUCTER_MEMORY !== "off" && !settings.memMissing() && (process.env.NODE_ENV !== "test" || !!wmRun),
    switchOn: () => settings.get().memToday === true,
    facts: () => wmFacts(tasks.onHand(), { name: persona.name, mine: (p) => isOf(p, persona.id) }, clock.now()),
    space: () => persona.mem?.space,
    now: () => clock.now(),
    zone: () => zone(),
    setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
    clearTimeout: (h) => clock.clearTimeout(h),
    changed: () => settings.memChanged(),
  });
  settings.setToday(() => {
    const cant = wmSection.cant();
    const at = wmSection.at();
    return cant || at ? { ...(cant ? { cant } : {}), ...(at ? { at } : {}) } : undefined;
  });
  settings.onChange(() => wmSection.settingsMoved());
  log.subscribe(() => wmSection.poke());
  // D206: pictures and files, content-addressed on the home (media.ts).
  const media = createMediaStore(dataDir, { chrome: () => appCheckChrome(dataDir) });
  // D1180: a page in a message is drawn as it is said, so its card has its picture when it is seen.
  log.subscribe((e) => {
    if (e.kind !== "ai_msg") return;
    for (const m of (e as LogEvent<"ai_msg">).body.media ?? []) if (lookKind(m) === "page") void media.look(m.id).catch(() => {});
  });
  mediaRef.store = media;
  moveInMedia = media;
  // D293: its ways to be reached (the address book, reach-book.ts); the home's own key is made above.
  let reachRef: ReachWatch | undefined;
  const waysFrame = () => ({ t: "ways" as const, ways: reachRef?.ways() ?? [], key: identity.key, fp: identity.fp });
  // D288: each agent's account usage limits on the home, read by the agent itself and kept current by its sessions.
  const accountUsage = createAccountUsage({
    deviceKey: canonicalDevice,
    async read(h, device) {
      if (!device) return (await runner?.harness.accountUsage?.(h)) ?? { why: "unsupported" };
      const r = await askComputer<UsageAnswer | null>(workersRef?.link(device), "accountUsage", { harness: h }, 40_000);
      return typeof r === "string" ? { why: "unavailable" } : (r ?? { why: "unsupported" });
    },
  });
  // D297: a task whose agent hits its usage limit waits for the reset (or is handed on) and carries on.
  // D503: first the same agent and model another way (another account on another computer), from every agent's limits as last known.
  const limitWaits = createLimitWaits({ deviceKey: canonicalDevice, log, tasks, waiters: work.waiters, loadout, settings, usage: accountUsage, runner: () => runner, clock, limitsNow: () => agentLimits.now(), homeAgents: () => devicesView?.harnessesNow() as ReturnType<NonNullable<Parameters<typeof createLimitWaits>[0]["homeAgents"]>> });
  limitsDecorate = (o) => ({ ...o, waiters: o.waiters.map((w) => limitWaits.decorate(work.loops.isRound(w) ? { ...w, round: true } : w)) });
  // D478: each agent's limit per computer, a fact in the partner's world line (agent-limits.ts).
  const agentLimits = createAgentLimits({ log, tasks, waiters: () => work.waiters.views(), usage: accountUsage, home: () => devicesView?.harnessesNow(), clock });
  // D435: the partner's own agent, held after a turn failed on it; another signed-in agent answers meanwhile.
  const brainHold = createBrainHold({ log, clock, say: (line) => console.log(line), base: () => effectiveBrain(settings.get().brain, settings.brainChosen(), devicesView?.thinkersNow()).harness as HarnessId, home: () => devicesView?.thinkersNow(), rules: () => rules.list(), usage: accountUsage,
    // D446: tasks on the home waiting for their agent's reset share the partner's account there.
    waits: () =>
      work.waiters
        .views()
        .filter((w) => w.state === "armed" && w.limit && w.taskId && ((tasks.get(w.taskId)?.place as { device?: string } | undefined)?.device ?? "local") === "local")
        .map((w) => ({ harness: w.limit!.harness, ...(w.at ? { at: w.at } : {}), resetKnown: w.limit!.resetKnown })),
  });
  // D1224 (#980): another model or agent chosen (Settings, a card, by talk) while turns fail: what waited
  // is tried with it now, not at the hold's next try.
  let thinksWith = JSON.stringify(settings.get().brain);
  settings.onChange(() => {
    const brain = settings.get().brain, was = thinksWith;
    if ((thinksWith = JSON.stringify(brain)) === was) return;
    for (const h of new Set([(JSON.parse(was ?? "{}") as { harness?: string }).harness, brain?.harness])) if (h) brainHold.again(h);
  });
  // The same for another partner's own agent or model.
  let theirs = new Map(partners.list().map((p) => [p.id, p.brain]));
  const offPartners = partners.onChange(() => {
    const was = theirs;
    theirs = new Map(partners.list().map((p) => [p.id, p.brain]));
    for (const [id, brain] of theirs) if (JSON.stringify(brain) !== JSON.stringify(was.get(id))) for (const b of [was.get(id), brain]) if (b) brainHold.again(b.harness);
  });
  const workFrames: typeof work.frames = {
    ...work.frames,
    // Resume ends their Stop on the task its rounds are worked in, on every door (D1229).
    routine: async (id, action) => (action === "resume" && ongoingRef ? (await ongoingRef.act("routine", id, { action }, "tap")).ok : work.frames.routine(id, action)),
    waiter: (id, action) => handoversRef?.act(id, action) ?? limitWaits.act(id, action) ?? (action === "handoff" ? Promise.resolve(false) : work.frames.waiter(id, action)),
    // D931: the person opened an Auto's page or one of its rounds: its reports are read.
    seen: (of) => {
      if (of.taskId) work.routines.seen({ taskId: of.taskId });
      const k = of.keepId ? keepsRef?.get(of.keepId) : undefined;
      if (k?.from.kind === "routine") work.routines.seen({ routineId: k.from.routineId });
      if (k?.clock) work.routines.seen({ routineId: k.clock.routineId });
    },
  };
  // D388: the pages the last noticed call rested on (a holder: the Core is a copy of api).
  const noticedSources: { links?: { label: string; url: string }[]; whys?: { text: string; why: string }[] } = {};
  // D449: a free key's day: known, spent on what the person sees first, its reset said truly.
  const freeBudget = createFreeBudget({ dataDir, clock, log, brain: () => settings.get().brain, taskHarness: (id) => tasks.get(id)?.harness, lang: langNow });
  // D437: another AI's one look before a result goes out: its agent is the home's, its turn tool-less.
  const freshLook = createFreshLook({
    log,
    tasks,
    said: (id) => ((said) => said && whatHolds(said, true))(keepsRef?.wordsOf(id, { atReport: true })),
    rules: () => rules.list(),
    home: () => devicesView?.harnessesNow(),
    tasksOff: (h) => !tasksOn(settings.get().taskAccounts, h, undefined, "local"),
    ask: (who, prompt) => createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: () => who, dataDir, cheap: false, dir: "fresh-look", timeoutMs: 120_000, system: "You answer with one line of JSON and nothing else. You never use tools." })(prompt),
    diff: async (id) => {
      const r = runner;
      return r?.workbench ? diffFromWorkbench((req) => r.workbench!(id, req)) : undefined;
    },
    send: (id, text) => (runner ? offer(runner, { taskId: id, text, mode: "queue", from: "ducter", cause: "result" }, (() => {
      const goesOn = (err: Error): never => { throw err; }; // the result goes on with what was found, and the card says it
      return { stopped: goesOn, gone: goesOn, away: goesOn, failed: goesOn };
    })()) : Promise.reject(new Error("no runner yet"))),
    off: () => (process.env.DUCTER_FRESH_LOOK ?? process.env.DUCTER_SECOND_LOOK) === "off",
    // D449: on a free key a result's look is skipped; an outward Go's still gets one until the day runs low.
    frugal: (by, what) => freeBudget.frugal(by.harness) && (what === "code" || freeBudget.low()),
    onFrugal: () => void freeBudget.lookSkipped(),
    // D939 (2026-12-09): an Auto's run is read against its thread's latest words too (who, and whether the owner's).
    thread: (id) => (channelDoorRef?.taskOf(id) ? runThreadWords(log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 }), id) : undefined),
  });
  // D439: a document to send is checked page by page before it reaches the person; the pages are
  // drawn into the task's own evidence folder when it works on this computer.
  const docCheck = createDocCheck({
    log,
    path: (id) => media.path(id),
    picturesDir: (id, open) => {
      const dev = open?.place && "device" in open.place ? open.place.device : undefined;
      return !dev || dev === "local" ? join(dataDir, "evidence", id, "pages") : undefined;
    },
    off: () => process.env.DUCTER_DOC_CHECK === "off",
    // D449: a task on the free key: the pages are checked, never sent back for another round.
    codeOnly: (id) => freeBudget.frugal(tasks.get(id)?.harness ?? ""),
  });
  // D655 (private research, 2026-11-28): Settings › 导入 / Import. The reader runs only when the pane, Past's
  // offer or a run asks; a look at startup costs one `lody workspace list` (the index only).
  const themeRuntime = createThemeRuntime({ dataDir, now: () => clock.now(), ...opts.themePlugins });
  // issue #343: the person's own local ACP agents live in the one plugin ledger beside looks and
  // importers. They are recorded at install and run only after the person's Go (plugins/agent.ts).
  const agentPlugins = createAgentPlugins({ dataDir, now: () => clock.now() });
  const pluginAgents = agentPlugins;
  // D772: an ACP agent added, turned on or off, or removed is a tile on the home's card at once.
  agentPlugins.onChange(() => {
    devicesView?.refresh();
    devicesView?.changed();
  });
  // D741: `ducter plugin dev` wears a local look over the active one, nothing installed.
  const pluginDev = createDevLook({ dataDir, themes: themeRuntime, ...opts.pluginDev });
  const importSources = createImportSources({
    log,
    tasks,
    dataDir,
    persona: persona.id,
    now: () => clock.now(),
    zone: () => settings.get().quiet?.tz ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    theme: themeRuntime,
    ...(opts.importsPlugins ? { plugins: createPluginRuntime({ dataDir, now: () => clock.now(), ...opts.importsPlugins }) } : {}),
    ...(opts.importsOfficialUrl ? { officialUrl: opts.importsOfficialUrl } : {}),
    ...(opts.importsGit ? { git: opts.importsGit } : {}),
  });
  // D939 (A): an Auto's own task's pre-authorized pushes, from its applied file only.
  const pushAllowFor = (taskId: string, forAuto?: string): string[] | undefined => {
    // The task's own Auto, or (before the door has logged its claim) the Auto it was opened for.
    const id = keepsRef?.ofTask(taskId)?.id ?? (forAuto ? keepsRef?.all().find((x) => x.from.kind === "helper" && x.from.helperId === forAuto && x.life !== "stopped")?.keepId : undefined);
    // D1025: its bound file's as applied, else what this Ducter holds for it (kept when its words moved to a skill).
    const push = id ? runtimeOf(keepsRef?.get(id)).push : undefined;
    if (push?.length) return [...push];
    // D1045: the Auto its work came in by, when the person's taking it (D1028) or its own wait in
    // rounds made ofTask name a Keep with no push list (hel, 2026-12-15: a fresh session of the
    // mem-release piece was told it may not push, and waited two hours for tags it was let make).
    const came = helperIndex.came.get(taskId) ?? forAuto;
    const auto = came ? keepsRef?.all().find((x) => x.from.kind === "helper" && x.from.helperId === came && x.life !== "stopped") : undefined;
    const theirs = auto && auto.keepId !== id ? runtimeOf(keepsRef?.get(auto.keepId)).push : undefined;
    return theirs?.length ? [...theirs] : undefined;
  };
  const api = { log, tasks, mcp, persona, dataDir, asksNow: (id: string) => decisions.stands(id) === "asks", frozen: () => frozen, pushAllowFor, askedAside: (id: string) => Boolean(workRef?.routines.goalOf(id)) && tasks.asideOnly(id), readyOnWords: async (id: string, body: Bodies["report"]) => {
    const t0 = Date.now();
    const end = t0 + ASK_READ_MS; // one budget for the whole report
    for (const q of body.questions) delete q.askRead; // the home's to write, and nobody else's
    // D1254: beside it, what silence would let go, for each question whose default would go by itself.
    const alone = standing.asksFirst(id) ? [] : body.questions.filter((q) => wouldGo(q, body.look)).map((q) => ({ q, read: silentGo.begin({ taskId: id, question: q.text, does: q.default!, report: body.summary }) }));
    const ready = await readyGo.take(id, body, end); // D1120: one Auto's reviewed pull requests
    const rest = ready && !ready.left.length ? undefined : await askDoorRef?.take(id, ready ? { ...body, questions: ready.left } : body, end); // D1222
    const r = rest ? { said: [ready?.said, rest.said].filter(Boolean).join("\n"), left: rest.left } : ready;
    await Promise.all((r ? r.left : body.questions).map(async (q) => {
      // Its own reading and no other's. One that grew by what is new since it was last asked is another object, and
      // still has the read of its own that the door wrote on both.
      const its = alone.filter((x) => x.q === q || (!!q.askRead && x.q.askRead === q.askRead));
      const askRead = its.length === 1 ? (await its[0]!.read.card(q.askRead)).askRead : undefined;
      if (askRead) q.askRead = askRead;
    }));
    // Its agent may have given up on the call by now (a push of Ducter's that took long): it hears the answer as a message too.
    const h = tasks.get(id)?.harness;
    if (r?.said && Date.now() - t0 > (opts.askCallMs ?? (h ? MCP_CALL_WAIT[h as HarnessId]?.value : undefined) ?? 50_000)) void runner?.send(id, r.said, "queue", "ducter", undefined, undefined, { cause: "result" }).catch((err: Error) => console.warn(`[asks] ${id}: ${err.message}`));
    return r;
  }, owedWords: (id: string) => askDoorRef?.owed(id), beforeAsking: async (a) => {
    const read = a.reversible && !standing.asksFirst() && wouldGo({ id: "-", text: a.question, default: a.goLabel, blocking: true, reversible: true }) ? silentGo.begin({ question: a.question, does: a.goLabel, ms: keyWait(brainInUse().harness) - 5_000, said: a.turn.flatMap((seq) => log.read({ fromSeq: seq, limit: 1 }).flatMap((e) => ((w) => (e.seq === seq && w?.text.trim() ? [{ id: `log:${seq}`, text: w.text }] : []))(personLine(e)))) }) : undefined;
    const r = await askDoorRef?.partner(a, read?.asked);
    if (r && "said" in r) return r;
    const short = await read?.card(r?.askRead);
    const askRead = short?.askRead ?? r?.askRead;
    const b = askRead ? (log.read({ stream: "asks", kinds: ["ask_read"], text: askRead, limit: 20 }).find((e) => (e.body as Bodies["ask_read"]).id === askRead)?.body as Bodies["ask_read"] | undefined) : undefined;
    if (b) askDoorRef?.noted(b); // D1278: theirs to answer, as the long read's are
    return { question: r?.question ?? a.question, ...(askRead ? { askRead } : {}), ...(read && !short?.waits && !standing.asksFirst() && silenceMay({ question: r?.question ?? a.question, goLabel: a.goLabel }, b) ? { silent: true as const } : {}) };
  }, goalFor: (id, input) => goals.forOpen(id, input), causeFor: (input) => recordCause(log, input), goalTurn: (p, seqs) => void goalTurns.set(p, seqs), goalOfTurn: (seqs) => goals.ofEvents(seqs), importSources: opts.importsOffer ? () => opts.importsOffer! : () => importSources, settings, connections, phone, bodies: loadout, said, standing, spine: defaultSpine(log.spine), bridgeLink, helpers, handoffs, media, limits: accountUsage, workingMemory, pins, apps, appReads, noticedSources, brainHold, freeBudget, freshLook, takenBackFrom: (seq: number) => takeBack.heardFrom(seq), takenBackSettled: (seq: number) => takeBack.settled(seq), docCheck: (id: string, body: Bodies["report"]) => docCheck.check(id, body), ...(opts.branchAsk ? { branchAsk: opts.branchAsk } : {}), ...(browser ? { browser: browser.port } : {}) } as CoreApi;
  // Each partner's own letters: a second partner never takes the first one's place.
  const letterPorts = new Map<string, NonNullable<CoreApi["letters"]>>();
  api.setLetters = (p, persona = DEFAULT_PARTNER) => void letterPorts.set(persona, p);
  api.letters = { takeBack: (id) => [...letterPorts.values()].some((p) => p.takeBack(id)) };
  api.letterGoing = (opId, seq) => markLetter(dataDir, { opId, seq });
  api.lettersBefore = () => lettersUpTo; // D1265
  api.lostUpTo = () => lostUpTo; // D1303
  api.channelBind = channelBind; // D856: the partner's way into a bound channel's thread
  api.channelDoor = channelDoor; // D883: a bound item's outcome is the door's to say, never the partner's
  api.taskAgentCheck = taskAgentCheck; // D763 phase 2: partner tools name installed & consented ACP agents
  // D654 (private research, 2026-11-27 §3.2): a place's project identity, the one derivation every surface reads.
  api.projectKeyFor = async (place) => {
    const id = await projectIdentities.read(place);
    const path = place.kind === "repo" ? place.repoPath : place.kind === "folder" ? place.path : "";
    const name = id.remote ? projectShortName(id.remote) : basename(path.replace(/\/+$/, ""));
    return { key: id.key, name: id.key ? name || id.key : "", ...(id.remote ? { remote: id.remote } : {}) };
  };
  work.routines.setProjectOf?.((place) => api.projectKeyFor!(place).then((p) => (p.key ? { key: p.key, name: p.name } : undefined)));
  // #371: the partner's task_send mode end goes through the one end every door uses (D633).
  api.stalls = stalls;
  api.stoppedByThem = (id) => !!nextSteps?.stoppedByThem(id);
  api.saidSinceStop = (id, seq) => nextSteps?.saidSinceStop(id, seq) ?? true;
  api.turnWords = new Map();
  api.waitsStuck = (id, ms) => work.waiters.stuck(id, ms);
  api.waitsItself = (id) => work.waiters.views().some((w) => wakesTask(w, id) && w.state === "armed");
  api.endTask = (id, reason) => work.endTask(id, reason);
  api.projectChange = (change) => {
    const r = projects.change(change);
    return r.ok ? { ok: true, changed: change } : r;
  };
  api.projectList = () => tasks.onHand().projectList ?? [];
  api.views = () => boardViews.list();
  api.viewSave = (view, remove) => {
    if (remove) return boardViews.remove(view.id);
    const r = boardViews.save(view);
    return r.ok ? { ok: true, views: r.views } : r;
  };
  // D312: with more than one partner, the default partner keeps to its own too, and a task's
  // brief and Mem identity are those of the partner it is for.
  const memOf = new Map<string, MemIdentity | undefined>();
  const otherMem = (id: string) => {
    if (!memOf.has(id)) memOf.set(id, process.env.DUCTER_MEMORY === "off" ? undefined : readMemIdentity(partnerDir(id)));
    return memOf.get(id);
  };
  if (partners.on()) api.mine = { event: (e) => whose.ofEvent(e) === DEFAULT_PARTNER, task: (c) => whose.ofTask(c.taskId) === DEFAULT_PARTNER };
  api.personaFor = (id) => (isOther(id) ? { name: partners.nameOf(id), ...(otherMem(id!) ? { mem: otherMem(id!) } : {}) } : { name: persona.name, ...(persona.mem ? { mem: persona.mem } : {}) });
  // A task's memory is recalled by the partner it is for (each partner's own Mem client).
  const taskMemOf = new Map<string, TaskMemoryPort>();
  let defaultTaskMemory: TaskMemoryPort | undefined;
  const taskMemory: TaskMemoryPort = {
    on: () => defaultTaskMemory?.on() ?? [...taskMemOf.values()].some((p) => p.on()),
    recall: (w) => (isOther(w.persona) ? taskMemOf.get(w.persona) : defaultTaskMemory)?.recall(w) ?? Promise.resolve(undefined),
  };
  Object.defineProperty(api, "taskMemory", {
    enumerable: true,
    get: () => (defaultTaskMemory || taskMemOf.size ? taskMemory : undefined),
    set: (p: TaskMemoryPort | undefined) => void (defaultTaskMemory = p),
  });
  // D458: the default partner's own read of Mem (memory_search's path), for the morning's offers; read-only.
  let memLookRef: MemLookPort | undefined = opts.memLook;
  api.setMemLook = (m) => void (memLookRef = m ?? opts.memLook);
  // D869 phase 2: the partner's own Mem client (its switch, identity and outbox) for the card's Go.
  api.setMoveInMem = (m) => moveIn.setMem(m);
  api.moveInIdle = () => moveIn.idle();
  // D486: who the person's partners are, for every partner's [partners] line (the view sets `me`).
  if (partners.on()) api.partnersNow = () => ({ me: DEFAULT_PARTNER, list: partners.list() });
  // D486: another partner's own Mem bundle (the person's profile, its own rules), read at its session's start.
  const bundleOf = new Map<string, string>();
  /** The L1 identity of another partner: its own name, what it looks after, that the person has others, and its own Mem bundle. */
  const identityOf = (id: string) => {
    const me = partners.get(id);
    const name = me?.name ?? partners.nameOf(id);
    const others = partners.list().filter((p) => p.id !== id).map((p) => p.name);
    const base = otherIdentity(name, others, me?.about, me?.profile);
    const bundle = bundleOf.get(id);
    return bundle ? `${base}\n\n${bundle}` : base;
  };
  function viewOf(id: string): CoreApi {
    let v = views.get(id);
    if (!v) {
      v = partnerView({
        core: api,
        id,
        whose,
        mcp,
        name: () => partners.nameOf(id),
        identity: () => identityOf(id),
        mem: () => otherMem(id),
        // D948 (#541): its own digests live under `<id>/` in the raw table, never in core.spine's view.
        spine: log.spine,
        activity: { set: (a) => ws.setActivity(a, id) },
        setTaskMemory: (p) => (p ? taskMemOf.set(id, p) : taskMemOf.delete(id)),
        // D536: what it thinks with, when the person gave it its own.
        brain: () => partners.get(id)?.brain,
        modelGone: (h, m) => partners.modelGone(id, h, m),
      });
      views.set(id, v);
    }
    return v;
  }
  // D150: the one helper (brain.ts) the runner and the settings frame share.
  api.partnerFallback = () => {
    // D435: its own agent held, the next that can answer does (none: it waits, the drain holds the messages).
    const held = brainHold.now();
    if (held?.to) return { harness: held.to };
    const e = effectiveBrain(settings.get().brain, settings.brainChosen(), devicesView?.thinkersNow());
    return e.why ? { harness: e.harness } : undefined;
  };
  api.agentsKnown = () => (settings.brainChosen() ? undefined : devicesView?.agentsKnown());
  /** D226: what the partner thinks with now: the fallback (D150) when it applies, else the setting. */
  const brainInUse = (): { harness: HarnessId; model?: string } => api.partnerFallback?.() ?? settings.get().brain;
  // D380: a quick web look runs on the agent the partner thinks with, holding only its web tools.
  api.webLook = opts.webLook ?? createWebLook({ harness: () => runner?.harness, pick: brainInUse, dataDir });
  // 开一个任务 / New task (D128): the one opening path the card and `ducter task` share.
  // D204: the home's own Ducter folder (~/ducter, or <dataDir>/ducter for a Ducter with a data
  // folder of its own) and the projects in it; clones go there with this computer's own git.
  const homeFolderNow = () => ducterFolder({ dataDir });
  const homeFolder = () => homeFolderNow().path;
  const found = createFoundRepos({ computers, home: opts.homeRepos ?? (() => ducterRepos(homeFolderNow())) });
  const cloneHome = opts.cloneHome ?? ((address: string) => cloneRepo(address, { dataDir }));
  // D272: a new folder in the home's own Ducter folder, and the home's own GitHub sign-in.
  const newFolderHome = opts.newFolderHome ?? ((name: string) => newProjectFolder(name, { dataDir }));
  const gitLoginHome = opts.gitLoginHome ?? createGitLogin();
  // D345: gh Ducter put in its own folder is first on its PATH (its gh calls and every task's).
  useOwnTools(dataDir);
  const ghInstaller = opts.ghInstaller ?? (process.env.NODE_ENV === "test" ? { plan: () => undefined, install: async () => ({ ok: false as const, how: "release" as const, where: "", reason: "unsupported" as const, message: "not in tests" }) } : createGhInstaller({ dataDir }));
  const newTaskDeps: NewTaskDeps = { repoOn: (remote, device, given) => repoWhere.resolve({ remote, named: device, given }), log, tasks, runner: () => runner, persona, dataDir, loadout, settings, routines: work.routines, untils: work.untils, projects, computers, models: modelCatalog, found, cloneHome, newFolderHome, gitLoginHome, ghInstaller, held: () => frozen, readPlace: createPlaceRead(decide), theirs: (id) => tasks.get(id)?.openedBy === "you" || !!((c) => c && ("said" in c || "own" in c))(causeOf(log, id)), browseHome: opts.browseHome ?? ((p: string | undefined) => listFolders(p, homedir(), realFs, BROWSE_MAX, homeRoots.roots)), ...(opts.git ? { git: opts.git } : {}) };
  // D395: where a repository task works, from the repository itself: every computer is asked
  // which clones of it it has (the home here, a worker by its clones op), the best one wins, and
  // with none anywhere it is cloned where git can read it. task_open checks its place with it first.
  const whereTesting = process.env.NODE_ENV === "test";
  const homeClones =
    opts.homeClones ??
    ((remote: string, probe: boolean) =>
      whereTesting ? Promise.resolve({ clones: [], canRead: false }) : answerClones({ remote, probe }, { home: homedir(), ducterProjects: join(homeFolder(), "projects") }));
  const whereComputers = (): WhereComputer[] => {
    const online = new Map((workersRef?.online() ?? []).map((w) => [w.deviceId, w] as const));
    const away = workersRef?.away();
    const platform = opts.platform ?? process.platform;
    const homeServer = platform === "linux";
    return [
      // D476: the home's host name is a name the person calls it by ("hel").
      { id: "local", name: computers.homeName(), home: true, online: true, build: homeServer ? 0 : 2, aliases: opts.hostAliases ?? (whereTesting ? [] : hostAlias()), os: platform },
      // The same computers New task and the hand-over sheet list (their workers, away ones too).
      ...(computers.workers?.() ?? []).map((w) => {
        const hello = online.get(w.id)?.hello ?? away?.get(w.id)?.hello;
        const os = (hello?.os ?? "").toLowerCase();
        return { id: w.id, name: w.name, home: false, online: w.online, build: os.startsWith("darwin") || os.startsWith("mac") ? 2 : 1, ...(os ? { os } : {}) };
      }),
    ];
  };
  // D538: the awake computers without room for heavy work now, with their free memory (no frame: none).
  const noRoomNow = async () => ((await loadout.computers().catch(() => undefined)) ?? []).filter((c) => c.state === "awake" && !roomFor(c)).map((c) => ({ id: c.id, ...(c.mem ? { free: c.mem.free } : {}), ...(c.diskShort ? { disk: true } : {}) }));
  // D1216: the awake ones with every core taken now, with their load.
  const busyNow = async () => ((await loadout.computers().catch(() => undefined)) ?? []).flatMap((c) => (c.state === "awake" && loadFull(c.cpu) ? [{ id: c.id, load: Math.round(c.cpu!.load5!), cores: c.cpu!.cores }] : []));
  const repoWhere = createRepoWhere({
    computers: whereComputers,
    async clones(dev, remote, probe, ms) {
      if (dev === "local") return homeClones(remote, probe);
      if (computers.clones) return computers.clones(dev, remote, probe, probe ? ms + 15_000 : ms);
      return askComputer<ClonesAnswer>(workersRef?.link(dev), "clones", { remote, probe }, probe ? ms + 15_000 : ms).catch(() => "offline" as const);
    },
    async folder(dev, path, ms) {
      if (dev === "local") return (opts.homeFolderInfo ?? ((p: string) => folderInfo(p, opts.git ?? realGitInfo)))(path);
      return computers.folderInfo(dev, path, ms).catch(() => "offline" as const);
    },
    rules: () => rules.list(),
    // D510: New tasks start's computer, preferred for a repository whenever it can have the code.
    prefer: () => settings.get().newTasks?.where,
    // D538: heavy work goes where there is room (each computer's own measured memory, its heavy tasks).
    noRoom: async () => (await noRoomNow()).map((x) => x.id),
    busy: async () => (await busyNow()).map((x) => x.id),
  });
  // D510: 以后默认在 hel 上跑，用 Codex: the partner sets New tasks start from the person's words.
  registerNewTasksTool(mcp, { settings, computers: whereComputers, partners, ...taskAgentCheck });
  // D815: 说一声就改 / a setting changed by saying it: the partner's setting_change, through the same write.
  api.settingTalk = settingTalk;
  // D476: the home in the partner's [devices] line: its name, the names the person calls it, its agents.
  api.homeDevice = () => {
    const home = whereComputers()[0]!;
    const hs = devicesView?.harnessesNow();
    return { name: home.name, ...(home.aliases?.length ? { aliases: home.aliases } : {}), ...(hs ? { harnesses: hs.map((h) => ({ id: h.harness, ...(h.installed !== undefined ? { installed: h.installed } : {}), loggedIn: h.loggedIn, ...(h.version ? { version: h.version } : {}), ...(h.billing ? { billing: h.billing } : {}), ...(h.trouble ? { trouble: h.trouble } : {}) })) } : {}), ...(homeLook ? { resources: homeLook } : {}) };
  };
  // D538: the person's computer rules (Ducter's own rules.json is their source of truth), mirrored to
  // Mem as the person's preferences while Mem is on; Mem's own labelled ones come back as hints.
  const placementMem = createPlacementMem({ dataDir, rules, on: () => (memOnRef?.() ?? false) && !!placementClient, client: () => placementClient, persona: () => persona.id });
  rules.onChange(() => void placementMem.sync().catch(() => {}));
  const hintsTimer = setInterval(() => void placementMem.refreshHints().catch(() => {}), HINTS_EVERY_MS);
  (hintsTimer as { unref?: () => void }).unref?.();
  api.placement = () => ({
    rules: rules.list().filter((r) => r.where && r.device).map((r) => ({ device: r.device!, text: r.text, ...(r.where!.avoid ? { avoid: true } : {}), ...(r.where!.heavy ? { heavy: true } : {}), ...(r.where!.web ? { web: true } : {}) })),
    hints: placementMem.takeHints(),
    heavy: Object.fromEntries(loadout.heavyNow()),
  });
  // D560: whether the partner's replies reach each of the person's agents whose Mem plugin carries Bridge,
  // as Settings › Agent messaging says it (agentBack): only what isn't whole, every turn while so.
  api.agentMail = () => {
    if (!settings.get().memory || !bridgeLink?.context()) return [];
    const open = new Set((bridgeLink.mailboxesNow?.() ?? []).filter((m) => m.open).map((m) => m.harness));
    const heard = new Set(
      log
        .read({ stream: "channel", kinds: ["bridge_msg"], limit: 2000 })
        .map((e) => e.body as Bodies["bridge_msg"])
        .filter((b) => b.direction === "in" && b.host)
        .map((b) => b.host),
    );
    const out: { harness: string; back: "next" | "old"; version?: string; update?: true }[] = [];
    // D576: pi too (MEM_BRIDGE_SKILL): 0.8.20+ is whole (nothing said); older can't pass a message at all.
    for (const h of [...Object.keys(MEM_AUTO_SESSION), ...Object.keys(MEM_BRIDGE_SKILL)]) {
      const lines = (memPluginsRef?.lines(h) ?? []).filter((x) => x.line.state === "installed" || x.line.state === "update");
      if (!lines.length) continue;
      const back = agentBack(h, { open: open.has(h), heard: heard.has(harnessName(h)), versions: lines.map((x) => x.line.version) });
      if (back !== "next" && back !== "old") continue;
      const v = lines.find((x) => x.line.version)?.line;
      out.push({ harness: h, back, ...(v?.version ? { version: v.version } : {}), ...(lines.some((x) => x.line.state === "update") ? { update: true as const } : {}) });
    }
    return out;
  };
  api.places = createPlaces({
    where: repoWhere,
    computers: whereComputers,
    rules: () => rules.list(),
    noRoom: () => noRoomNow(),
    busy: () => busyNow(),
    tasks,
    opened: (id) => {
      const b = log.read({ stream: `task:${id}`, kinds: ["task_open"], limit: 50 }).at(-1)?.body as Bodies["task_open"] | undefined;
      return b ? { title: b.title, brief: b.brief, ...(b.language ? { language: b.language } : {}) } : undefined;
    },
    lang: () => langNow(),
    tried: (id) => log.read({ stream: `task:${id}`, kinds: ["task_open"], limit: 50 }).map((e) => (e.body as Bodies["task_open"]).place),
    // #371: the origin a repository task's project was read with, for its move to another computer.
    remoteOf: (p) => projectIdentities.of(p).remote,
    staged: () => taskSourcesRef?.stagedItem(),
    fs: { isDir: (p) => realFs.isDir(p), readText: (p) => realFs.readText?.(p), home: homedir() },
    // D472: a folder task's folder looked for there first.
    folder: (dev, path, ms) => (dev === "local" ? (opts.homeFolderInfo ?? ((p: string) => folderInfo(p, opts.git ?? realGitInfo)))(path) : computers.folderInfo(dev, path, ms).catch(() => "offline" as const)),
    // D477: the person's word on where, as the partner recorded it on the task (its task_open's bound).
    boundKept: (id) => {
      for (const e of log.read({ stream: `task:${id}`, kinds: ["task_open"], limit: 50 }).reverse()) {
        const b = (e.body as Bodies["task_open"]).bound;
        if (b) return b;
      }
      return undefined;
    },
  });
  // D477: the code Ducter knows is on each computer, for the partner's [devices] line: the person's
  // projects (with their origin when kept) and the repositories tasks worked in (a clone's address),
  // never a place that turned out not to be there. A fact to place work by; nothing here decides.
  api.agentLimits = () => agentLimits.now();
  // D483: what each task owns outside (its PRs), for the partner's [live] line.
  api.owned = () => work.owned.all();
  // D499: a task's ask answered for the person under what they said. The partner judges that the
  // ask is the step a kept permission names (the model judges); code checks the invariants: a task's
  // plain question, open, not the floor (plainAsk), a step a task's ask can go under, and a kept
  // permission covering that step for this task (kept for it, or for its repo's owner).
  const ownerOfTask = (taskId: string): string | undefined => repoOfTask(taskId)?.owner;
  /** D596: the task's GitHub repo (owner and owner/repo), from its clone, else the PR it owns. */
  const repoOfTask = (taskId: string): { owner: string; repo?: string } | undefined => {
    const p = tasks.get(taskId)?.place;
    const fromClone = p?.kind === "repo" && p.clone ? repoOfClone(p.clone) : undefined;
    if (fromClone) return fromClone;
    const pr = work.owned.of(taskId)[0];
    return pr ? { owner: pr.split("/")[0]!.toLowerCase(), repo: pr.split("#")[0]!.toLowerCase() } : undefined;
  };
  const whereOf = (taskId: string) => ((r) => (r ? { owner: r.owner, ...(r.repo ? { repo: r.repo } : {}) } : {}))(repoOfTask(taskId));
  // D601: 以后这类直接做 / Always do this on a Go card whose step a standing permission can cover.
  const always = (alwaysRef = createAlways({ log, standing, decisions: () => decisions, ownerOfTask, lang: () => langNow(), now: () => clock.now() }));
  api.always = always;
  // D774 (#353): Without asking for connection writes: a kept go runs a covered write now, under code's guards.
  api.writeGoes = createWriteGoes({ log, standing, connections: () => connections, always: () => always, now: () => clock.now() });
  api.contacts = contactsRef;
  // D832 (research/271 §4.1): your own words are the Go for one send; code checks the partner's claim from facts.
  api.ownWords = createOwnWords({
    connections: () => connections,
    rules: () => [...rules.list().map((r) => r.text), ...standing.list().map((g) => g.text)],
    people: () => peopleOfLedger(proactiveRef?.ledger),
    // D835: a name a send traces resolves through the person's contacts too (contacts.ts).
    contacts: () => contactsRef?.people() ?? [],
  });
  // D528: the person's zone for a task's brief (a server's own clock is often UTC).
  api.zone = () => zone();
  // D539: the keys a task holds, put in its session on the computer it runs on.
  api.keyCopy = { refsFor: (id) => keyCopy.refsFor(id), withKeys: (spec) => keyCopy.withKeys(spec) };
  api.goesFor = (taskId) => [
    // D596: one line per kept go (a pr_open go covers branch_push too: listed once).
    ...[...new Map(TASK_STEP_ACTIONS.flatMap((a) => {
      const s = standing.covers(a, { taskId, ...whereOf(taskId) });
      return s ? [[s.id, s] as const] : [];
    })).values()],
    // D540: a review task's brief says the person let reviews go without asking, and how they go.
    ...(isReview(taskId) ? standing.list().filter((s) => s.action === "pr_review" && !s.taskId).slice(0, 1) : []),
  ];
  api.askOf = (decisionId) => {
    const d = decisions.get(decisionId);
    if (!d?.taskId) return undefined;
    const owner = ownerOfTask(d.taskId);
    return { taskId: d.taskId, title: tasks.get(d.taskId)?.title ?? d.taskId, ...(owner ? { owner } : {}), open: decisions.isPending(decisionId) };
  };
  api.answerFor = (decisionId, action) => {
    const d = decisions.get(decisionId);
    if (!d?.taskId) return { ok: false, error: "That isn't a task's open question." };
    if (!decisions.isPending(decisionId)) return { ok: false, error: "That question was answered already." };
    if (!plainAsk(d)) return { ok: false, error: "This one is the user's own to answer (a payment, a sign-in, a key, a tap on a phone or computer, deleting, or something another AI flagged): it stays on its card." };
    if (!TASK_STEP_ACTIONS.includes(action)) return { ok: false, error: `A task's question can go only under ${TASK_STEP_ACTIONS.join(", ")}.` };
    const s = standing.covers(action, { taskId: d.taskId, ...whereOf(d.taskId) });
    if (!s) return { ok: false, error: "Nothing the user said covers that step for this task. It stays on its card: ask it as usual." };
    decisions.goOnTheirWord(decisionId, { said: s.text, action, standing: s.id });
    return { ok: true, standing: s, question: d.question };
  };
  // D965, D967: 按你说过的答 / Answered as you said: a task's plain question goes first to the
  // stand-in, the person's own agent (stand-in-agent.ts: the partner's model, a fresh isolated session
  // per question with only Ducter's read-only stand-in tools), which answers only what the person
  // already answered.
  const agreeAsk = createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: () => brainInUse(), dataDir, cheap: true, dir: "stand-in-score", timeoutMs: 60_000, system: "You answer with one line of JSON and nothing else. You never use tools." });
  const standInAgree = async (o: { question: string; would: string; said: string }) => standInSame((await agreeAsk(standInSamePrompt(o))).text);
  const standInAgent = createStandInAgent({ onUsed: lookUsed, harness: () => runner?.harness, pick: () => brainInUse(), mcp, dataDir, timeoutMs: 240_000 }); // D1003: quality over speed
  const standIn = createStandIn({
    log,
    // D1222: read already before it was asked, and found to be the person's: not read a second time.
    skip: (d) => !!askDoorRef?.read(d),
    asksFirst: (taskId) => !!standing.asksFirst(taskId),
    decisions,
    clock,
    mcp,
    ask: () => opts.standInAsk ?? (process.env.NODE_ENV === "test" || !runner?.harness ? undefined : standInAgent),
    // D967: a silent verdict scored against the person's own answer (the cheap model judges the words).
    // D967 phase 2: where the person is, a default doesn't count down.
    present: () => ws.present(),
    someoneElse: elsesPartner,
    // D987: Ducter's own history, read on demand: Past tasks' search, a task's card,
    // a partner's name, and the asking task's Auto.
    // (Past is made further down; a question can't reach a tool before start-up is over.)
    past: () => {
      try {
        return past;
      } catch {
        return undefined;
      }
    },
    card: (taskId) => tasks.get(taskId),
    partnerName: (p) => partners.get(p)?.name,
    auto: (taskId) => {
      const ks = keepsRef;
      const of = ks?.ofTask(taskId);
      const k = of ? ks?.get(of.id) : undefined;
      if (!ks || !k) return undefined;
      const spec = ks.specOf(k.keepId);
      return {
        title: k.title,
        said: k.said,
        ...(k.limits ? { limits: k.limits } : {}),
        ...(k.speaks ? { speaks: k.speaks } : {}),
        ...(k.until ? { until: k.until } : {}),
        ...((r) => (r ? { rules: r } : {}))(ks.rulesFor({ taskId })),
        rounds: (ks.page(k.keepId)?.rounds ?? []).map((r) => ({ at: r.at, ...(r.did ? { did: r.did } : {}), spoke: r.spoke })),
        ...(spec.ok && spec.spec.owner ? { owner: spec.spec.owner } : {}),
        ...(spec.ok && spec.spec.policy?.length ? { policy: spec.spec.policy } : {}),
        ...(spec.ok && spec.spec.backup ? { backup: spec.spec.backup } : {}),
      };
    },
    agree: () => opts.standInAgree ?? (process.env.NODE_ENV === "test" || !runner?.harness ? undefined : standInAgree),
    settings: () => settings.get().standIn,
    name: () => "the user",
    lang: () => langNow(),
    task: (taskId) => ((c) => (c ? { title: c.title, open: !["done", "done_claimed", "failed", "dropped", "superseded"].includes(c.attention) } : undefined))(tasks.get(taskId)),
    standing: (taskId) => standing.list().filter((v) => !v.taskId || v.taskId === taskId),
    mem: () => (memLookRef && settings.get().memory ? memLookRef : undefined),
    workingMemory: () => (settings.get().memory ? workingMemory.get() : undefined), // D1003
    tell: async (taskId, text) => void (await runner?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "result" })),
    needsYou: (taskId) => ((c) => c && c.attention !== "dropped" && tasks.setState(taskId, "needs_you", c.residency))(tasks.get(taskId)),
  });
  api.standIn = standIn;
  // D1222: whether the person can write to a repository, read from GitHub and kept an hour.
  const askGh = opts.prMergeGh?.run ?? (process.env.NODE_ENV === "test" ? async () => ({ code: 127, out: "", err: "", missing: true as const }) : realGhRun);
  const ghText = async (args: string[]) => ((r) => (r.code === 0 ? r.out : undefined))(await askGh(args, { env: ghRunEnv(undefined, true), timeoutMs: 60_000 }));
  const hourly = <T>(read: (key: string) => Promise<T | undefined>) => {
    const had = new Map<string, { at: number; v: T }>();
    return async (key: string) => {
      const h = had.get(key);
      if (h && clock.now() - h.at < 3_600_000) return h.v;
      const v = await read(key);
      if (v !== undefined) had.set(key, { at: clock.now(), v });
      return v;
    };
  };
  const canWrite = hourly(async (repo) => ((x) => (x === undefined ? undefined : x.trim() === "true"))(await ghText(["api", `repos/${repo}`, "--jq", ".permissions.push // false"])));
  const askWords = { log, goals, handoffs: () => handoffs.all(), owned: (id: string) => work.owned.of(id), repoOf: goalRepoOf, standing: () => standing.list().filter((x) => x.action !== "ask_first"), someoneElse: elsesPartner, autoOf: (id: string) => keepsRef?.ofTask(id)?.id ?? autoOf(id) };
  const branchOfTask = (id: string) => ((p) => (p?.kind === "repo" ? p.branch : undefined))(tasks.get(id)?.place);
  // D1227: the person's kept permission to finish their own reviewed pull requests: Ducter does it, never a task.
  const finishGh = opts.prFinish?.gh ?? askGh;
  /** Every task that has to do with it, ended ones too: "ask me first" said to any of them holds it. */
  const tasksOnPr = (pr: string): string[] => {
    const [repo, n] = pr.split("#") as [string, string];
    return [...new Set([
      ...tasks.onPr(pr),
      ...work.owned.on(pr),
      ...handoffs.all().filter((h) => handsOver(h, repo, n)).flatMap((h) => [h.taskId, h.from.task]).filter((x): x is string => !!x),
    ])];
  };
  /** Those, and every task whose files the person touched that is on it or works in a copy one of them has. */
  const copiesOf = (pr: string, more: readonly string[] = []): string[] => {
    const at = (id: string) => ((p) => (p?.kind === "repo" && p.worktree ? `${p.device || "local"}|${p.worktree}` : undefined))(tasks.get(id)?.place);
    const ids = new Set([...tasksOnPr(pr), ...more]), held = new Set([...ids].map(at));
    for (const id of editsRef?.tasks() ?? []) if (tasks.get(id)?.prs?.some((p) => p.pr.toLowerCase() === pr.toLowerCase()) || (at(id) && held.has(at(id)))) ids.add(id);
    return [...ids];
  };
  /** Everything the person is being asked right now: which of it is about this one is for the reading to say, unless it names it. */
  const openAbout = (pr: string) => {
    const [repo, n] = pr.split("#") as [string, string];
    return decisions.openIds().map((id) => decisions.get(id)).flatMap((d) => (d ? [{ d, named: mayNamePr(d.question, repo, n) }] : []));
  };
  /** A card that asks only whether to merge it, as it was read when it was made. */
  const asksToFinish = (d: { askRead?: string }) => !!d.askRead && log.read({ stream: "asks", kinds: ["ask_read"], text: d.askRead, limit: 20 }).some((e) => ((b) => b.id === d.askRead && onlyFinishes(b.acts ?? []))(e.body as Bodies["ask_read"]));
  const finishLines = new Map();
  /** Every repository a task works in or has a pull request in: a number behind another one's name isn't this one's. */
  const knownRepos = (): ReadonlySet<string> => tasks.repos();
  finishRef = createPrFinish({
    log,
    clock: workClock,
    goFor: (pr) => ((s) => (s && !tasksOnPr(pr).some((id) => standing.asksFirst(id)) ? s : undefined))(standing.allows("pr_finish", pr)),
    still: () => ((s) => (id) => s({ would: "go", words: `rule:${id}` }) === undefined)(createStill(stillDeps)()),
    used: (id) => void standing.firstUse(id),
    facts: (pr) => finishFacts(pr, finishGh, finishLines),
    glance: (pr) => glance(pr, finishGh),
    earlier: (pr, base, head) => earlierCommits(pr, base, head, finishGh),
    repos: knownRepos,
    way: (repo) => mergeWay(repo, finishGh),
    prove: async (ids) => void (await Promise.race([Promise.all(ids.map((id) => runner?.noteMade?.(id))), new Promise((r) => (setTimeout(r, 30_000) as { unref?: () => void }).unref?.())])),
    review: (a, now) => independentReview({ log, handoffs: () => handoffs.all(), branchOf: branchOfTask, repoOf: goalRepoOf, titleOf: (id) => tasks.get(id)?.title, repos: knownRepos, going: () => tasks.list().filter((c) => !["done", "done_claimed", "failed", "dropped", "superseded"].includes(c.attention)).map((c) => c.taskId) }, { created: tasksOnPr(a.pr).flatMap((id) => log.read({ stream: `task:${id}`, kinds: ["task_open"], fromSeq: 0, limit: 1 }).map((e) => e.ts)).sort()[0], ...a }, now),
    deploys: (repo, ask) => finishCard.deploys(repo, ask),
    onStanding: (fn) => standing.onChange(fn),
    questions: (pr) => openAbout(pr).filter(({ d }) => !d.finish && !d.deploys && !asksToFinish(d)).map(({ d, named }) => ({ id: d.decisionId, named, at: log.read({ kinds: ["decision"], text: d.decisionId, limit: 1 })[0]?.ts ?? "~", by: d.taskId ? `the task "${tasks.get(d.taskId)?.title ?? d.taskId}"` : "the partner", text: d.question })),
    finished: (pr, aside) => openAbout(pr).filter(({ d, named }) => (named && asksToFinish(d)) || aside.includes(d.decisionId)).forEach(({ d }) => decisions.close(d.decisionId)),
    from: (id) => tasks.get(id)?.untrusted?.from ?? [],
    own: (a, its, since) => holdingWords(askWords, { ...a, others: knownRepos(), tasks: [...new Set([...tasksOnPr(a.pr), ...its])], at: new Date(clock.now()).toISOString(), ...(since ? { since } : {}) }),
    edited: async (pr, head, its, since) => !!(await editsOut?.(pr, its, head, since))?.length,
    touched: (pr, its) => Math.max(0, ...copiesOf(pr, its).map((id) => editsRef?.touched(id) ?? 0)),
    onPr: (pr) => copiesOf(pr),
    judge: () => finishJudgeRef,
    approve: (pr) => approvePr(pr, finishGh),
    unapprove: (pr, again) => unapprovePr(pr, finishGh, again),
    merge: (a, still) => mergePr({ ...a, exact: true }, { run: finishGh }, still),
    open: () => [...new Map(tasks.list().flatMap((c) => c.prs ?? []).filter((p) => p.state === "open" && !p.letGo).map((p) => [p.pr, { pr: p.pr, ...(p.standing?.title ? { title: p.standing.title } : {}), ...(p.standing?.head ? { head: p.standing.head } : {}), ...(p.standing?.branch ? { branch: p.standing.branch } : {}), ...(p.standing?.draft ? { draft: true } : {}) }])).values()],
    notOurs: (pr) => work.owned.on(pr).forEach((id) => nextSteps?.again(id)),
    say: (id, pr, why, who) => void (tasks.get(id) && stillDeps.live(id) && runner?.send(id, `Ducter won't finish ${pr} by itself after all: ${whyWith(FINISH_WHY[why], who)}. If that is something you can put right, do it. If it needs the user, ask them now with report_to_main (needs_input), naming the pull request. Don't merge or approve it yourself.`, "queue", "ducter", undefined, undefined, { cause: "news", keep: true }).catch((err: Error) => console.warn(`[finish] ${id}: ${err.message}`))),
  });
  askDoorRef = createAskDoor({
    ...askWords,
    on: () => settings.get().handedGo === true,
    asksFirst: (id) => !!standing.asksFirst(id),
    live: stillDeps.live,
    ask: () => askReadRef,
    covered: (id, step) => !!standing.covers(step as StandingAction, { taskId: id, ...whereOf(id) }),
    marked: (id) => tasks.get(id)?.untrusted?.from ?? [],
    branchOf: branchOfTask,
    canWrite,
    step: (id, step, q, words, by) => takeStep(id, step, targetOf(q, tasks.get(id)?.place), words, by.still, by.quote ? { quote: by.quote } : {}),
    pr: async (pr) => runner?.readPr?.(pr),
    ready: async (id, pr, head) => (await runner?.markReady?.(id, pr, head)) ?? { ok: false, message: "no runner" },
    readyJudge: () => readyJudgeAsk,
    finish: () => finishRef,
    lang: () => langNow(),
    now: () => clock.now(),
  });
  // D478, D479, D747 (#338): a task_open that records `replaces` retires that task (replaces.ts):
  // by its id, never by title, whatever the open's origin (the runner's real opens are origin system).
  retireOnOpen({
    log,
    tasks,
    away: onHandAway,
    replaced: (oldId, newId) => {
      taskGroups.swap(oldId, newId);
      if (pinHolds(sidebar.view().pins, oldId, undefined) || Object.values(sidebar.view().layouts ?? {}).some((cols) => cols.flat().includes(oldId))) sidebar.become({ kind: "task", id: oldId }, [newId]);
    },
  });
  api.codeOn = () => {
    const out = new Map<string, { device: string; name: string; remote?: string }>();
    const add = (device: string, name: string, remote?: string) => {
      const r = remote ? remoteKey(remote).replace(/^github\.com\//, "") : undefined;
      const k = `${device}\u0000${r ?? name}`;
      const had = out.get(k);
      if (!had || (!had.remote && r)) out.set(k, { device, name, ...(r ? { remote: r } : {}) });
    };
    for (const p of projects.list()) if (p.place.kind === "repo") add(p.place.device || "local", p.name, p.remote);
    for (const c of tasks.list()) {
      if (c.place.kind !== "repo" || !c.place.repoPath) continue;
      if (c.cant && (c.cant.why === "no_folder" || c.cant.why === "no_repo" || c.cant.why === "clone_failed")) continue;
      add(c.place.device || "local", basename(c.place.repoPath), c.place.clone);
    }
    return [...out.values()];
  };
  const lookHere = (a: LookAsk) => sessionLook(dataDir, a, opts.localAgents ? { reader: opts.localAgents, now: () => clock.now() } : {});
  // D1161: 在你的终端里接着做 / Continue in your terminal: a task's own session lent to the person.
  const inTerminal = createInTerminal({
    dataDir,
    now: () => clock.now(),
    log,
    card: (id) => tasks.get(id),
    runner: () => runner,
    look: async (device, a) => {
      if (device === "local") return lookHere(a);
      const link = workersRef?.link(device);
      if (!link?.online()) throw new Error("offline");
      return link.call<SessionLook>("session_look", a, 10_000);
    },
    changed: () => onHandChanged(),
    frozen: () => frozen,
  });
  log.subscribe((e) => inTerminal.event(e));
  api.lent = inTerminal.lent;
  // D285: 做过的事 / Past tasks: the person's marks, and every task findable again.
  const marks = createMarks({ dataDir });
  marksRef = marks;
  tasks.setMarks((p, id) => marks.get(p, id));
  tasks.setGoing((id) => going.is(id));
  tasks.setTerminal((id) => inTerminal.of(id));
  tasks.setPinned((id) => pinHolds(sidebar.view().pins, id, taskGroups.of(id)?.id));
  const past = createPast({ log, tasks, marks, computerName: (dev) => computers.nameOf(dev), round: (id) => !!keepsRef?.isRound(id) });
  // Read ahead once the start is over: hel's Log takes 8 s in one go, and the first look at past tasks held everything.
  let pastWarm: (() => void) | undefined;
  const pastSoon = process.env.NODE_ENV === "test" ? undefined : setTimeout(() => (pastWarm = past.warm()), 60_000);
  pastSoon?.unref?.();
  // D383: 给你做的 / Made for you: the files, pictures, tables and links Ducter made, from the Log.
  const made = createMade({ log, tasks, pins: () => pins.list(), app: (id) => apps.get(id), now: () => clock.now() });
  (api as { made?: Made }).made = made;
  // D1094: files new words link to that are on another computer come to the home now, so a tap finds them here.
  log.subscribe((e) => {
    if (e.kind !== "ai_msg" && e.kind !== "report") return;
    const b = e.body as { text?: string; summary?: string; taskId?: string };
    const paths = linkedPaths((e.kind === "report" ? b.summary : b.text) ?? "").filter(madePath);
    if (paths.length) void runner?.filesAhead?.(paths, b.taskId).catch(() => {});
  });
  // D566: files kept in the person's Nowledge Mem (mem-files.ts): on a tap, when asked, or by the Settings default.
  const memFiles = createMemFiles({
    dataDir,
    log,
    media,
    memory: () => settings.get().memory && process.env.DUCTER_MEMORY !== "off",
    autoOn: () => settings.get().memFiles === true,
    autoChosen: () => settings.memFilesChosen(),
    memState: () => (settings.memMissing() ? "missing" : "connected"),
    identity: () => persona.mem,
    taskTitle: (id) => tasks.get(id)?.title,
    changed: () => settings.memChanged(),
    ...(opts.memFiles ?? {}),
  });
  settings.setFiles(() => {
    const trouble = memFiles.trouble();
    const place = memFiles.place();
    return { files: memFiles.view(), ...(trouble ? { fileTrouble: trouble } : {}), ...(place ? { filesPlace: place } : {}) };
  });
  (api as { memFiles?: MemFiles }).memFiles = memFiles;
  bindingMemFiles = memFiles;
  // D299: the sessions the person ran in their own agents here (read only when Past tasks asks).
  const outsideReader = opts.localAgents ?? (process.env.NODE_ENV === "test" || process.env.DUCTER_OUTSIDE === "0" ? createLocalAgents({ home: join(dataDir, "no-outside"), env: {} }) : createLocalAgents(process.env.DUCTER_OUTSIDE_HOME ? { home: process.env.DUCTER_OUTSIDE_HOME, env: {} } : {}));
  // D298: the first words read the same records (D299's reader), or a scratch home's in tests.
  const firstReader = opts.firstWords?.home ? createLocalAgents({ home: opts.firstWords.home, env: opts.firstWords.env ?? {} }) : outsideReader;
  const outside = createOutside({ reader: outsideReader, dataDir, log, tasks, ducterFolder: homeFolder, language: () => languageOf("", settings), looks: () => settings.localAgents(), computer: () => computers.homeName(), workers: () => workersRef, taskOf: (id) => ((lent) => (lent ? { taskId: lent, lent: true } : ((t) => (t ? { taskId: t } : undefined))(runner?.taskOfSession?.(id))))(inTerminal.taskOf(id)), takeBack: (id) => inTerminal.back(id), ...(opts.outsideLargeBytes ? { largeBytes: opts.outsideLargeBytes } : {}), ...(opts.outsideHome ? { home: opts.outsideHome } : {}) });
  // D809: 交给 Ducter / Hand it to Ducter: conversations handed over here (`ducter take` on the
  // home) and on each computer for tasks, carried on once each closes where it runs.
  const handovers = (handoversRef = createHandovers({ dataDir, log, reader: outsideReader, outside: () => outside, runner: () => runner, persona: () => persona.id, workers: () => workersRef, homeName: () => computers.homeName(), language: () => langNow(), now: () => clock.now(), onChange: () => onHandChanged() }));
  if (process.env.NODE_ENV !== "test") handovers.start();
  // D327: what the first words may say about the records: whether there are any (file times alone),
  // what they offer once the person asks, the home's name, and forgetting what was read.
  const firstWordsDeps = opts.firstWords
    ? {
        projects: () => recentFolders(firstReader, { exclude: [dataDir, homeFolder()], leftOut: outside.leftOut, ...(opts.firstWords?.home ? { home: opts.firstWords.home } : {}) }),
        has: () => firstReader.active({ since: Date.now() - 14 * 86_400_000, skip: [dataDir, homeFolder(), tmpdir(), "/tmp", "/private/tmp", "/var/folders", "/private/var/folders"] }),
        computer: () => computers.homeName(),
        forget: () => {
          firstReader.forget();
          outsideReader.forget();
        },
        ...(opts.firstWords.home ? { home: opts.firstWords.home } : {}),
      }
    : undefined;
  // D332: whether the person runs their own AI agents here (Claude Code, Codex, pi): the agents with a
  // record changed in the last 14 days, by file times alone (D327's rule), Ducter's own and temporary
  // folders left out (unless the records read are themselves in one: a test's, the demo's). Settings
  // shows 和你的其他 agent 通信 / Talk with your other agents to them; read only while looking at records is on; a minute's cache.
  let ownCache: { at: number; agents: import("./local-agents/index.ts").LocalAgent[] } | undefined;
  const ownAgents = () => {
    if (!settings.localAgents()) return [];
    if (ownCache && Date.now() - ownCache.at < 60_000) return ownCache.agents;
    const roots = Object.values(outsideReader.roots()).map((r) => resolve(r));
    const under = (p: string, root: string) => p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);
    const skip = [dataDir, homeFolder(), tmpdir(), "/tmp", "/private/tmp", "/var/folders", "/private/var/folders"].map((p) => resolve(p)).filter((t) => !roots.some((r) => under(r, t)));
    let agents: import("./local-agents/index.ts").LocalAgent[] = [];
    try {
      agents = outsideReader.active({ since: Date.now() - 14 * 86_400_000, skip });
    } catch {
      /* unreadable records: nothing to say */
    }
    ownCache = { at: Date.now(), agents };
    return agents;
  };
  // D332: the partner connects with the person's own agents by itself once Mem is ready (no tap), says so
  // once, and the one switch (peers.reach) connects or revokes.
  const bridgeAuto = createBridgeAuto({
    link: bridgeLink,
    on: () => settings.get().peers?.reach !== "off",
    own: () => ownAgents().map((a) => harnessName(a)),
    dataDir,
    byItself: () => byItself,
    say: (agents) => log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: bridgeOnWords(langNow(), agents) } }),
  });
  let reachWas = settings.get().peers?.reach;
  settings.onChange(() => {
    const r = settings.get().peers?.reach;
    if (r === reachWas) return;
    reachWas = r;
    void bridgeAuto.switched(r !== "off");
  });
  let autoAt: ReturnType<typeof setTimeout> | undefined;
  const autoSoon = () => {
    clearTimeout(autoAt);
    autoAt = setTimeout(() => void bridgeAuto.tick(), 1500);
    (autoAt as { unref?: () => void }).unref?.();
  };
  bridgeLink.onChange(autoSoon);
  autoSoon();
  // D300: 替你做过的 / Done for you: every outward action, read from the Log and Autofill's uses.
  const did = createDid({ log, tasks, uses: () => autofill.store.view().uses, deviceName: (dev) => (dev === "local" ? computers.homeName() : computers.nameOf(dev)), folder: (id) => changes.folder(id), now: () => clock.now() });
  registerDidTool(mcp, did, () => clock.now());
  // D591: "这周谁用掉了我的额度" from the conversation: D588's count, with each agent's limit as last read.
  registerUsageTool(mcp, { report: (days, tz) => usageDays(log, { now: clock.now(), days, tzOffsetMin: tz, top: 5 }), limits: (h) => accountUsage.peek(h)?.usage, zone: callZone, now: () => clock.now() });
  // D285: 一直在跑的 / Ongoing: routines and tasks that look again on their own, paused and resumed.
  const ongoing = (ongoingRef = createOngoing({ kept, dataDir, log, tasks, waiters: work.waiters, routines: work.routines, marks, clock, onChange: () => (ws.ongoingChanged(), apps.liveMoved()), reviews: (id) => taskSourcesRef?.pile.standing(id), asking: (id) => !!taskSourcesRef?.pile.asking(id), app: (id) => ((m) => (m ? { id: m.id, name: m.name } : undefined))(appFill.appOf(id)), loops: work.loops, deviceName: (dev) => (dev === "local" ? computers.homeName() : computers.nameOf(dev)), drop: async (taskId) => { await runner?.drop(taskId); }, saidSinceStop: (id, seq) => nextSteps?.saidSinceStop(id, seq) ?? true, endStop: (id) => runner?.endStop?.(id), goOn: async (id) => ((w) => (w.ok ? { ok: true } : w))(await goOn(id)) }));
  // D1229: the one Continue, for every button, list, Undo and app (go-on.ts).
  const goOn = createGoOn({
    tasks,
    runner: () => runner,
    waits: (id) => work.waiters.views().some((w) => w.state === "armed" && !w.limit && wakesTask(w, id)),
    bringBack: (id) => [ongoing.bringBack(id), browserMend.waits(id)].some(Boolean), // its browser wakes it by itself, once it starts
    paused: (id) => stalls.paused(id),
    asks: (id) => tasks.pendingDecisions(id).length > 0,
    needs: owedOf,
  });
  api.goOn = goOn;
  // D511: 照看 / Looking after. Every routine, task in rounds and helper becomes a Keep on start (the
  // migration: their own records stay as they are), and whatever becomes one later is kept at once.
  /** D1221: Ducter's own word to a task: the words of an Auto it was merging, as they are now. */
  const tellTask = (taskId: string, text: string): Promise<boolean> => (runner ? runner.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "news" }).then(() => true) : Promise.resolve(false));
  const keeps = (keepsRef = createKeeps({
    kept,
    // D1043: a computer the person named for a new Auto, resolved as keep_change resolves one.
    asksNow: (id) => decisions.stands(id) === "asks",
    deviceIdOf: (name: string) => (name === "local" || name === computers.homeName() ? "local" : ((computers.workers?.() ?? []).find((w) => w.name === name || w.id === name)?.id ?? (computers.nameOf(name) ? name : undefined))),
    someoneElse: elsesPartner,
    dataDir,
    log,
    tasks,
    routines: work.routines,
    loops: work.loops,
    helpers: () => helpersRef,
    ongoing: () => ongoingRef,
    helperTasks: () => helperIndex.tasks,
    helperWeek: (id) => helperCount(id).week,
    handoffs: () => handoffs,
    // D620: a doorbell URL uses the address the person already reaches the home by, when one is
    // set (the primary way); with none, the clients build it from where they reached the home.
    homeBase: () => reachRef?.ways().find((w) => w.primary)?.url,
    // D650: only a review task's Keep keeps a review standing (B10).
    isReviewTask: (taskId) => isReviewTask(taskId),
    // D650: a testable end's read: the home's own gh (an end about github.com is a fact about the
    // site, read where it can be read), never a task's computer.
    endLook:
      opts.keeps?.endLook ??
      (async (ref, kind) => {
        const [repo, n] = ref.split("#");
        if (!repo || !n) return undefined;
        const r = await work.look(
          {
            argv: kind === "pr" ? ["gh", "api", `repos/${repo}/pulls/${n}`, "--jq", "{state: .state, merged: .merged}"] : ["gh", "api", `repos/${repo}/issues/${n}`, "--jq", "{state: .state}"],
            succeedWhen: { exitCode: 0 },
          },
          "",
        );
        if (!r.ok) return undefined;
        try {
          const j = JSON.parse(r.output ?? "") as { state?: string; merged?: boolean };
          return j.merged ? "merged" : j.state === "closed" ? "closed" : "open";
        } catch {
          return undefined;
        }
      }),
    // D533: a task in rounds moved on its page (another computer, another agent), as task_switch moves it.
    move: async (taskId, to) => {
      const c = tasks.get(taskId);
      if (!c) return { ok: false, message: "I can't find that task." };
      const harness = to.harness ?? c.harness;
      return loadout.switchTask(taskId, harness, harness === c.harness ? c.model : undefined, runner, to.device);
    },
    deviceName: (dev) => (dev === "local" ? computers.homeName() : computers.nameOf(dev)),
    persona: () => persona.id,
    isOf,
    lang: () => langNow(),
    zone: () => opts.work?.defaultZone,
    clock,
    onChange: () => (onHandChanged(), wsUp && ws.ongoingChanged()),
    // D540: a one-off ask while a round is under way reaches it now.
    tell: (taskId, text) => (runner ? runner.send(taskId, text, undefined, "partner", undefined, undefined, { cause: "rhythm", keep: true }).then(() => true) : Promise.resolve(false)),
    tellTask,
    // D609: keep_change hand is one door, through the one record (never a second arrival for the same item).
    hand: ({ keep, helper, text, from, partner, outside, asked }) => {
      // D837: a teammate's ask in a chat-app thread is never a Go: code guards it (a rule for
      // that teammate and that Auto hands at once; otherwise the person gets the card).
      if (from) {
        const r = teamHandsRef?.ask({ keep, helper, text, from });
        if (!r) return undefined;
        if ("error" in r) return undefined;
        if ("asked" in r) return { asked: r.asked };
        return { handoff: r.handed };
      }
      // D609: keep_change hand is one door, through the one record (never a second arrival for the same item).
      const goal = partner ? goals.ofEvents(goalTurns.get(keep.persona ?? persona.id) ?? []) : undefined; // D1135
      return handoffs.giveLocal({ helper, text, ...(goal ? { goal } : {}), ...(outside ? { outside } : {}), ...(asked ? { asked } : {}), fromName: persona.name, ...(persona.id ? { persona: persona.id } : {}) });
    },
    // D837: the quiet rules that take what one teammate in one chat app hands an Auto, for its page.
    takesFrom: (keepId) => teamHandsRef?.rulesOf(keepId) ?? [],
    ready: (keepId) => autoReadyRef?.of(keepId),
    // D893: the chat-app channels whose people can hand an Auto work, for its page.
    groups: (keepId) => chatGroups.of(keepId),
  }));
  // D1214: work that isn't finished never rests without a next step and someone who takes it.
  const steps = (nextSteps = createNextSteps({
    log,
    kept,
    tasks,
    runner: () => runner,
    clock: workClock,
    changed: () => onHandChanged(),
    waitsForThem: (id) => ((r) => (r && waitWords.of(r)?.person ? r : undefined))(waitShown(work.waiters.views(), id, () => true)?.reason),
    prs: (id) => work.owned.standings(id),
    onPr: (ref) => work.owned.on(ref),
    waits: (id) => work.waiters.views().filter((w) => w.taskId === id && w.state === "armed").map((w) => ({ id: w.waiterId, kind: kindOf(w), reason: w.reason, ...(w.limit ? { limit: true } : {}), ...(w.at ? { at: w.at } : {}) })),
    said: wordsHeld,
    since: sinceReport,
    chatAt: (id) => log.read({ stream: conversationOfTask(id), kinds: ["user_msg"], limit: 1 })[0]?.seq ?? 0,
    own: ownSaid,
    line: (e, id) => personsLines.line(e, whose.ofTask(id)),
    looksOnly: (id) => !!(log.read({ stream: `task:${id}`, kinds: ["task_open"], limit: 1 })[0]?.body as Bodies["task_open"] | undefined)?.readyCheck,
    local: async (id) => {
      const at = await runner?.onlyHere?.(id);
      work.talk.saw(id, commitOf(at));
      return at;
    },
    // A question in its chat thread (D982) has no card, and is a question all the same.
    held: (id) => !!channelDoorRef?.asksPerson(id) || work.untils.active(id) || !!stallsRef?.paused(id) || inTerminal.lent(id),
    list: {
      has: (id) => !!pieceCheckRef?.has(id), recent: () => pieceCheckRef?.recent() ?? [], read: async (id, last) => pieceCheckRef?.read(id, last), due: (id, last, starts) => pieceCheckRef?.due(id, last, starts),
      closing: (id) => pieceCheckRef?.closing(id), left: (id) => pieceCheckRef?.left(id) ?? [], made: (id, among) => pieceCheckRef?.made(id, among) ?? { among: 0, n: 0 }, moved: (id) => pieceCheckRef?.moved(id) ?? "", words: (id) => pieceCheckRef?.words(id) ?? "",
    },
    busy: (id) => freshLook.busy(id),
    round: (id) => work.routines.ofTask(id),
    handing: (id) => handoffs.open().some((h) => h.taskId === id || h.from.task === id),
    finishes: (pr, head) => !!finishRef?.handles(pr, head), // D1227
  }));
  // D1220: each thing the person says to a task is read once for what of it still holds after its step.
  const holds = createHolds({
    log,
    title: (id) => tasks.get(id)?.title,
    page: (id) => !!pieceListsRef?.kept(id),
    live: () => tasks.list().filter((c) => !["done", "dropped", "failed"].includes(c.attention)).map((c) => c.taskId),
    said: (id) => saidOf(id),
  });
  /** Of work with a list, the words it was opened with too: its page starts with them. */
  const saidOf = (id: string) => keeps.wordsOf(id, pieceListsRef?.kept(id) ? { opening: true } : undefined);
  /** Whether a session still had what was asked for in a thing at that place in the Log: it lost nothing since those words, or was given them again. */
  const hadText = (by: string, id: string, said: readonly { seq: number }[], seq: number) => ((h) => !h?.lost || h.things.has(id) || (said.length > 0 && said.every((x) => x.seq > h.lost)))(agreedRef?.heldAt(by, seq));
  /** What such a list goes by, and its check. */
  const listFacts = {
    clock: workClock,
    zone: () => zone(),
    stopped: (id: string) => steps.stoppedAt(id),
    said: (id: string) => keeps.wordsOf(id).flatMap(({ seq, at, text, own, note, changed }) => (note ? [] : [{ seq, at, text, own, ...(changed ? { changed: changed.map((c) => c.text) } : {}) }])).reverse(),
    endless: (id: string) => !!work.routines.ofTask(id) || ((k) => !!k && (k.life === "on" || k.life === "paused") && dutyOf(k) === "standing")(((x) => x && keeps.get(x.id))(keeps.ofTask(id))),
  };
  const checkFacts = {
    waits: (id: string) => work.waiters.views().filter((w) => w.taskId === id && w.state === "armed").map((w) => w.waiterId),
    online: (id: string) => ((d) => !d || d === "local" || !!workersRef?.link(d)?.online())(tasks.get(id)?.place.device),
    held: (id: string) => !!channelDoorRef?.asksPerson(id) || !!stallsRef?.paused(id) || inTerminal.lent(id),
    goal: (id: string) => work.untils.goal(id),
  };
  // One list for a big piece of work (one-work.md §13), held by a check (§14). Work that never gets one never meets either.
  const pieces = (opts.pieces?.on ?? process.env.DUCTER_PIECES !== "off")
    ? createPieces({ log, tasks, ...listFacts, ...(opts.clock ? {} : { giveWay: giveWay() }), held: {
        thing: hadText,
        page: (by, whole, seq) => !agreedRef?.lines(whole).length || agreedRef.heldAt(by, seq).page,
      } })
    : undefined;
  if (pieces) {
    pieceListsRef = pieces;
    // Its list is done: the rounds it gave itself end with it, or its next timer would take that end back. The person's rounds are theirs to end.
    const endOwnRounds = (id: string) => ((l) => l?.by === "rounds" && l.rhythmBy === "task" && !l.at && work.loops.end(id, "condition"))(work.loops.get(id));
    pieceCheckRef = createPieceCheck({
      log, tasks, pieces, clock: workClock, ...(opts.clock ? {} : { giveWay: giveWay() }),
      ...checkFacts,
      runner: () => runner,
      lang: () => langNow(),
      finish: (id, say) => void (endOwnRounds(id), work.untils.stop(id, "met") || (say && log.append({ stream: `task:${id}`, origin: "system", kind: "report", body: { taskId: id, state: "done", summary: say, questions: [], evidence: [] }, ...((p) => (p ? { persona: p } : {}))(tasks.get(id)?.persona) } as never)), tasks.setState(id, "done", tasks.get(id)!.residency)),
    });
    pieceCheckRef.onRest(() => onHandChanged());
    tasks.setUnfinished((id) => !!pieceCheckRef?.unfinished(id));
    if (opts.pieces?.ask) pieces.setAsk(opts.pieces.ask);
    log.subscribe((e) => void (e.kind === "pieces" && onHandChanged()));
    // The page all of it is held to (work-engine.md §5).
    const works = (id: string) => [id, ...pieces.helpers(id)].filter((t) => tasks.get(t)?.attention === "working");
    const agreed = createAgreed({ log, said: saidOf, shown: (id) => pieces.kept(id), atWork: works, persona: (id) => tasks.get(id)?.persona, lang: () => langNow() });
    agreedRef = agreed;
    const telling = new Set<string>();
    /** The page is another one than they read: whoever is at work hears what changed, once all that was said is on it. Nobody is woken for it. */
    const tellPage = (id: string) => {
      if (telling.has(id)) return;
      telling.add(id);
      void holds.settled(id).then(() => {
        telling.delete(id);
        if (!pieces.isShown(id) || !agreed.lines(id).length) return; // how to go about large work alone comes with its next turn (api.record)
        for (const t of works(id)) if (!agreed.hasRead(t, id)) void runner?.send(t, "(What was agreed for this work has changed: see above. Go on with what you are doing, by the page as it stands now. Nothing to answer.)", "steer", "ducter", undefined, undefined, { cause: "news", asksNothing: true }).catch((err) => console.warn(`[agreed] ${t}: ${(err as Error).message}`));
      });
    };
    /** A session is on a thing whose text it no longer has, or spoke of one without it or without the page: it gets them with this (work-engine.md §5). */
    const tellThings = (id: string, b: Bodies["pieces"]) => {
      const tell = (to: string, text: string, mode: "steer" | undefined, o: { cause: "next" | "news"; asksNothing?: true }) => void runner?.send(to, text, mode, "ducter", undefined, undefined, { ...o, cause: o.cause }).catch((err) => console.warn(`[agreed] ${to}: ${(err as Error).message}`));
      const all = pieces.of(id).pieces;
      const names = (ps: typeof all) => ps.map((p) => `“${p.name}”`).join(", ");
      const owed = b.changes.flatMap((c) => all.filter((p) => c.owed && p.id === c.id && p.owed === c.owed));
      for (const by of new Set(owed.map((p) => p.owed!))) {
        const made = owed.filter((p) => p.owed === by && p.makers.includes(by));
        const looked = owed.filter((p) => p.owed === by && !p.makers.includes(by));
        if (made.length) tell(by, `(You reported ${names(made)} as finished, but what the person asked for there was no longer in your context, so it isn't counted yet. It is above, word for word. Compare what you made with it and with every line of what was agreed, put right what differs, and report again.)`, undefined, { cause: "next" });
        if (looked.length) tell(by, `(You reported ${names(looked)} as good without what was agreed for the whole work, so it isn't counted as checked yet. It is above. Compare with every line of it too, name what isn't kept, and report again.)`, undefined, { cause: "next" });
      }
      for (const { by, id: on } of b.on ?? []) {
        const p = on && tasks.get(by)?.attention === "working" ? all.find((x) => x.id === on && x.owed !== by) : undefined;
        if (p && !hadText(by, p.id, p.said ?? [], Infinity)) tell(by, `(What the person asked for in “${p.name}” is above, word for word. Go on; nothing to answer.)`, "steer", { cause: "news", asksNothing: true });
      }
    };
    log.subscribe((e) => {
      const id = (e.body as { taskId?: string }).taskId;
      // A task turns out to help with it: from here on it is held to the page as well.
      if (e.kind === "bring" || e.kind === "handoff") for (const w of pieces.shown()) tellPage(w);
      if (!id || !pieces.isShown(id)) return;
      if (e.kind === "pieces" && (e.body as Bodies["pieces"]).list === "shown") holds.readAll(id), tellPage(id);
      const r = e.kind === "said_read" ? (e.body as Bodies["said_read"]) : undefined;
      if (r) tellPage(id);
      if (e.kind === "pieces") tellThings(id, e.body as Bodies["pieces"]);
    });
    Object.assign(api, { pieces, onThing: (id: string, name: string) => pieces.says(id, name), hasList: (id: string) => pieces.isShown(id) || !!pieces.under(id), pieceCheck: pieceCheckRef, taskListOf: listViewOf, agreed, pageRead: (id: string) => agreed.readBy(id) });
  }
  const setNextAsk = (a: NextAsk) => (steps.setAsk(a), keeps.setNext({ ask: steps.ask, read: steps.read }));
  let keepSync = false;
  const syncKeeps = () => {
    if (keepSync) return;
    keepSync = true;
    queueMicrotask(() => ((keepSync = false), keeps.sync()));
  };
  log.subscribe((e) => void ((e.kind === "task_loop" || e.kind === "routine") && syncKeeps()));
  helpers.onChange(syncKeeps);
  helpers.onChange(() => queueMicrotask(() => autoTake.look())); // D1252: one that takes work again takes what waited
  api.keeps = keeps;
  // D927: an inbox Auto's file decides where its items run (its binding's
  // computer and agent as applied); what can't hold falls back and is said once (auto-where.ts).
  api.autoWhere = async (helperId) => {
    const k = keeps.all().find((x) => x.from.kind === "helper" && x.from.helperId === helperId && x.life !== "done" && x.life !== "stopped");
    // D1025: its bound file's computer and agent, else what this Ducter holds for it.
    const b = runtimeOf(k);
    if (!k || (!b.where && !b.agent)) return undefined;
    return autoWhere({ ...(b.where ? { computer: b.where } : {}), ...(b.agent ? { agent: b.agent } : {}) }, await loadout.computers(), { title: k.title, lang: langNow(), settings: settings.get() });
  };
  // D829 (research/266): a Keep bound to a file in a repository reads it at each wake and every
  // 10 minutes, through the home's own gh (read-only; nothing is written to the repository).
  const ghLook = async (args: string[], outputMax?: number) => {
    const r = await work.look({ argv: ["gh", ...args], succeedWhen: { exitCode: 0 } }, "", outputMax);
    return { ok: r.ok, ...(r.exitCode !== undefined ? { exitCode: r.exitCode } : {}), output: r.output ?? r.error ?? "" };
  };
  // D891: the writes (a commit status, Ducter's own branch and pull request) never go
  // through the read-only look: their own runner allows exactly them, for a repository an Auto is
  // bound to and the person allowed (the standing go auto_write).
  const ghWrite = createAutoGhWrite({
    ...(opts.work?.exec ? { exec: opts.work.exec } : {}),
    mayWrite: (repo) => {
      const r = repo.toLowerCase();
      const bound = keeps.all().find((k) => k.spec?.repo.toLowerCase() === r)?.spec?.repo;
      return !!bound && !!standing.covers("auto_write", { taskId: "", repo: bound });
    },
  });
  const specGit = opts.keeps?.specGit ?? createAutoGit({ gh: ghLook, write: ghWrite, clock });
  /** D950: one pin line written where the Auto runs (see keep-specs recordYes). */
  async function pinGate({ where, line }: { where?: string; line: string }): Promise<{ ok: true; computer: string } | { ok: false; computer: string; error: string }> {
    const devs = (await devicesView?.frame().catch(() => undefined))?.devices ?? [];
    const c = where ? computerBy(devs, where) : devs.find((d) => d.home);
    const name = c?.name ?? where ?? (savedHomeName(dataDir) ?? hostName());
    if (where && !c) return { ok: false, computer: name, error: "it isn't one of Ducter's computers" };
    if (!c || c.home) {
      const r = (opts.keeps?.pinWrite ?? ((l: string) => writeGatePin(l)))(line);
      return r.ok ? { ok: true, computer: name } : { ok: false, computer: name, error: r.error };
    }
    const link = workers.link(c.id);
    if (!link?.online()) return { ok: false, computer: name, error: "it isn't connected now" };
    const r = await link.call<{ ok: boolean; error?: string } | null>("gate_pin", { line }, 30_000).catch((err: Error) => ({ ok: false, error: isOldOp(err) ? "its Ducter is too old to record it; update it" : err.message }));
    return r?.ok ? { ok: true, computer: name } : { ok: false, computer: name, error: r?.error ?? "it didn't answer" };
  }
  const keepSpecs = (keepSpecsRef = createKeepSpecs({
    keeps,
    log,
    clock,
    git: specGit,
    standing,
    home: () => savedHomeName(dataDir) ?? hostName(),
    ...(opts.keeps?.specLogin ? { login: opts.keeps.specLogin } : {}),
    ...(opts.keeps?.specOtherDucters ? { otherDucters: opts.keeps.specOtherDucters } : {}),
    lang: () => langNow(),
    onChange: () => (onHandChanged(), wsUp && ws.ongoingChanged()),
    ...(opts.keeps?.specEveryMs ? { everyMs: opts.keeps.specEveryMs } : {}),
    read: opts.keeps?.specRead ?? ghSpecReader(ghLook),
    binding: () => channelBindRef,
    // D831 brief f: a file's `task: one` becomes one long task, woken by its file's `when`.
    startRounds: async ({ title, brief, at, atWords, everyMs }) => {
      if (!runner) return { ok: false, error: "The agent harness isn't connected yet: try again in a moment." };
      let card;
      try {
        card = await runner.openTask({ persona: persona.id, title, brief, place: { kind: "none" }, language: langNow(), unattended: true });
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
      const loopOk = at ? work.loops.startFile(card.taskId, { at, atWords }) : work.loops.startFile(card.taskId, { everyMs: everyMs ?? 45 * 60_000 });
      if (!loopOk) return { ok: false, error: "Its rounds couldn't start." };
      keeps.sync();
      const k = keeps.all().find((x) => x.from.kind === "loop" && x.from.taskId === card.taskId);
      return k ? { ok: true, keepId: k.keepId } : { ok: false, error: "The Auto didn't start." };
    },
    // D891: the owner's Go on a broken Auto file opens one task that drafts the fixing pull request.
    openTask: async ({ title, brief, persona: who }) => {
      if (!runner) return { ok: false, error: "The agent harness isn't connected yet: try again in a moment." };
      try {
        const card = await runner.openTask({ persona: who ?? persona.id, title, brief, place: { kind: "none" }, language: langNow() });
        return { ok: true, taskId: card.taskId };
      } catch (err) {
        return { ok: false, error: (err as Error).message };
      }
    },
    // D946 phase 4: the Auto's rules changed while its runs may be live: each is told once.
    onRulesChanged: (keepId, c) => rulesChangedForRuns(keepId, c),
    // D950: the owner's yes as the gate's pin, on the computer the Auto runs on (its file's
    // `computer`, else the home): the home's own account here, a worker's through its gate_pin op.
    // Under test, only with the test's own writer: a test never writes a real account's pins.
    ...(opts.keeps?.pinWrite || process.env.NODE_ENV !== "test" ? { pinGate } : {}),
  }));

  // ---------- D946 (design/auto-debug.md): debug an Auto from where it stopped ----------
  /** The Auto a task is a run of: its round or its inbox item, or (before the door logged its claim) the Auto it was opened for. */
  const autoOfTask = (taskId: string, forAuto?: string) => {
    const id = keepsRef?.ofTask(taskId)?.id;
    if (id) return keepsRef?.get(id);
    const open = forAuto ? undefined : (log.read({ stream: `task:${taskId}`, fromSeq: 0, limit: 1, kinds: ["task_open"] })[0]?.body as Bodies["task_open"] | undefined);
    const helper = forAuto ?? open?.forAuto;
    return helper ? keepsRef?.all().find((x) => x.from.kind === "helper" && x.from.helperId === helper && x.life !== "stopped") : undefined;
  };
  /** The Auto's rule files from the repository's root: its file, then each policy document (where it was last seen, else beside the file). */
  const ruleFilesOf = (b: NonNullable<KeepBody["spec"]>) => [b.path, ...(b.neo?.policy ?? []).map((p) => rulePathCandidates(b.path, p).find((c) => b.policyBlobs?.[c]) ?? rulePathCandidates(b.path, p)[0]).filter((x): x is string => !!x)];
  api.autoRunOf = (taskId, forAuto) => {
    const k = autoOfTask(taskId, forAuto);
    const b = k?.spec;
    return k && b?.commit ? { title: k.title, repo: b.repo, files: ruleFilesOf(b), commit: b.commit } : undefined;
  };
  const autoOwner = (k: KeepBody) => k.spec?.neo?.owner ?? (k.spec?.keeper ? k.spec.keeper.split("/")[0] : undefined);
  const autoStops = createAutoStops({
    keepOf: autoOfTask,
    branchOf: (taskId) => {
      const p = tasks.get(taskId)?.place;
      return p?.kind === "repo" ? p.branch : undefined;
    },
    readFile: (repo, path, ref) => specGit.readFile(repo, path, ref),
    ownerOf: autoOwner,
  });
  api.autoStop = (taskId, body) => autoStops.name(taskId, body);
  // Phase 2, the thread's door: the owner's own words in the run's thread become a pull request.
  api.autoRuleChange = async (taskId, change) => {
    const k = autoOfTask(taskId);
    if (!k?.spec) return "Not opened: this run's Auto has no rules file in a repository.";
    const door = channelDoor.taskOf(taskId);
    const said = ownerSaidInThread(log.read({ stream: "channel", kinds: ["bridge_msg"], limit: 5000 }), taskId, change.said, door?.messageId);
    if (!said) return "Not opened: those words aren't the owner's own message in this thread (only a post the chat app marks as theirs counts). Quote their message exactly, or leave the rule as it is.";
    const by = autoOwner(k);
    const r = await keepSpecs.proposeRule(k.keepId, { ...change, ...(by ? { by } : {}) });
    if (!r.ok) return `Not opened: ${r.error}`;
    void channelDoor.say(taskId, { kind: "rulePr", url: r.url, owner: by }).catch(() => undefined);
    return `Opened as pull request #${r.pr} (${r.url}) for the owner to merge; Ducter said so in the thread. Until it merges the rule stays as it is: keep following the file as it stands. If it merges while you run, you are told.`;
  };
  /** Phase 4: each live run of the Auto hears once, before its next step, that its rules changed and where; its thread hears one line. */
  const rulesTold = new Set<string>();
  function rulesChangedForRuns(keepId: string, c: { commit?: string; what: string[] }) {
    const k = keepsRef?.get(keepId);
    if (!k || !runner) return;
    const live = tasks.list().filter((t) => !["done", "done_claimed", "failed", "dropped", "superseded"].includes(t.attention) && keepsRef?.ofTask(t.taskId)?.id === keepId);
    const at = c.commit ? c.commit.slice(0, 7) : "";
    const where = k.spec ? ` (${k.spec.repo}: ${[k.spec.path, ...(k.spec.neo?.policy ?? [])].join(", ")})` : "";
    for (const t of live) {
      const key = `${t.taskId}\n${c.commit ?? c.what.join(",")}`;
      if (rulesTold.has(key)) continue;
      rulesTold.add(key);
      const read = k.spec && c.commit ? ` at commit ${c.commit} (gh api "repos/${k.spec.repo}/contents/<path>?ref=${c.commit}" --jq .content | base64 --decode)${where}` : where;
      const text = `Your Auto's rules changed${at ? ` at ${at}` : ""}: ${c.what.join(", ")}. Read them again${read} before your next step, and go on by them from here.`;
      void runner.send(t.taskId, text, "steer", "ducter", undefined, undefined, { cause: "news" }).catch(() => undefined);
      void channelDoor.say(t.taskId, { kind: "rulesChanged", what: c.what }).catch(() => undefined);
    }
  }

  // D910: an Auto is a skill that wakes itself. Where skills live (each agent's own
  // skills, as the home lists them, and this home's autos/ folder), a SKILL.md with metadata
  // auto "1" is found; its auto/wakes is compiled by a prompt and shown to the owner as one line
  // behind a Go. Looked at every ten minutes; under test only with a fake list.
  const skillAutoDirs = async (): Promise<string[]> => {
    const out = new Set<string>();
    const own = join(dataDir, "autos");
    try {
      for (const n of readdirSync(own)) if (existsSync(join(own, n, "SKILL.md"))) out.add(join(own, n, "SKILL.md"));
    } catch {
      /* no autos/ folder yet */
    }
    const home = (await devicesView?.frame().catch(() => undefined))?.devices.find((x) => x.home);
    const installed = (home?.harnesses ?? []).filter((h) => h.installed).map((h) => h.harness);
    for (const h of installed.length ? installed : SKILL_READER_HARNESSES) {
      const entries = await runner?.inventory?.(h, "skills", homedir()).catch(() => undefined);
      for (const e of entries ?? []) if (e.path?.endsWith("SKILL.md")) out.add(e.path);
    }
    return [...out];
  };
  const skillAutosFile = join(dataDir, "skill-autos.json");
  // D1011: who this runtime runs Autos for, read once in a while (a look reads many files).
  let meAt = 0;
  let meWas: string | undefined;
  const skillAutoMe = async () => {
    if (clock.now() - meAt < 10 * 60_000) return meWas;
    meWas = (await keepSpecsRef?.whoami().catch(() => undefined))?.runsOn?.split("/")[0];
    meAt = clock.now();
    return meWas;
  };
  const skillAutos = (skillAutosRef = createSkillAutos({
    log,
    now: () => clock.now(),
    lang: () => langNow(),
    tz: () => settings.get().quiet?.tz ?? opts.work?.defaultZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    list: opts.skillAutos?.list ?? (process.env.NODE_ENV === "test" ? async () => [] : skillAutoDirs),
    read: (p) => {
      try {
        return readFileSync(p, "utf8");
      } catch {
        return undefined;
      }
    },
    ...(opts.skillAutos?.compile
      ? { compile: opts.skillAutos.compile }
      : process.env.NODE_ENV === "test"
        ? {}
        : { compile: async (prompt: string) => (await createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "auto-wakes", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." })(prompt)).text }),
    make: (input) => keeps.make(input),
    // D989 (#579): a file's words reach its routine's brief: the change carries the Keep's
    // clipped words and the full brief for its routine together.
    change: (id, c, brief) => keeps.change(id, c, { by: "file", ...(brief !== undefined ? { brief } : {}) }),
    end: (id) => keeps.act(id, { action: "stop" }),
    alive: (id) => ((k) => !!k && k.life !== "done" && k.life !== "stopped")(keeps.get(id)),
    routineOf: (id) => ((k) => (k?.from.kind === "routine" ? k.from.routineId : undefined))(keeps.get(id)),
    store: {
      load: () => {
        try {
          return JSON.parse(readFileSync(skillAutosFile, "utf8"));
        } catch {
          return undefined;
        }
      },
      save: (d) => writeFileSync(skillAutosFile, JSON.stringify(d)),
    },
    onChange: () => onHandChanged(),
    // D928: `ducter auto import` copies a file into this home's own autos/ folder.
    // A link left there by an older setup (to a checkout, which follows whatever branch is out) is
    // replaced by a folder of its own: only what was imported runs. The link's target is never touched.
    autosDir: join(dataDir, "autos"),
    write: (path, text) => {
      const folder = dirname(path);
      try {
        if (lstatSync(folder).isSymbolicLink()) unlinkSync(folder);
      } catch {
        /* not there yet */
      }
      mkdirSync(folder, { recursive: true });
      writeFileSync(path, text);
    },
    carryRuntime: (from, to) => {
      const rt = runtimeOf(keeps.get(from));
      if (rt.where || rt.agent || rt.push?.length || rt.needs?.length) keeps.setRuntime(to, rt);
    },
    byInbox: (name) => {
      for (const k of keeps.all()) {
        if (k.life === "done" || k.life === "stopped") continue;
        // The same Auto by its inbox, or by its title written as a skill name (Mem release → mem-release): never two.
        const asName = k.title.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
        if (asName === name) return { keepId: k.keepId, title: k.title };
        if (k.from.kind !== "helper") continue;
        const s = keeps.specOf(k.keepId);
        if (s.ok && s.spec.address === name) return { keepId: k.keepId, title: k.title };
      }
      return undefined;
    },
    saidOf: (id) => keeps.get(id)?.said,
    me: opts.skillAutos?.me ?? (process.env.NODE_ENV === "test" ? async () => undefined : skillAutoMe),
    exportable: async () => {
      const login = (await keepSpecsRef?.whoami().catch(() => undefined))?.runsOn?.split("/")[0];
      const out: import("./skill-autos.ts").SkillExportable[] = [];
      for (const k of keeps.all()) {
        if (k.life === "done" || k.life === "stopped") continue;
        const s = keeps.specOf(k.keepId);
        if (!s.ok) continue;
        // When it runs, in one English sentence: its clock as the schedule reads it, what it watches, its inbox.
        const r = k.from.kind === "routine" ? work.routines.get(k.from.routineId) : undefined;
        const parts = k.wakes.map((w) =>
          w.kind === "every" ? `every ${Math.max(1, Math.round(w.everyMs / 60_000))} minutes`
          : w.kind === "at" ? (r?.trigger.kind === "time" ? describeTrigger(r.trigger, "en") : w.words)
          : w.kind === "arrives" ? `someone hands it work at the ${(s.spec.address ?? k.title).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "")} inbox`
          : w.words ? `when ${w.words} changes` : "when a pull request it holds changes",
        );
        const owner = s.spec.owner ?? login;
        out.push({ keepId: k.keepId, title: k.title, said: s.spec.said, ...(s.spec.address ? { inbox: s.spec.address } : {}), ...(owner ? { owner } : {}), ...(parts.length ? { wakes: parts.join(", and ") } : {}), ...(k.spec ? { bound: true } : {}) });
      }
      return out;
    },
  }));
  const skillAutosEvery = opts.skillAutos?.everyMs ?? (process.env.NODE_ENV === "test" ? 0 : 10 * 60_000);
  const skillAutosTimer = skillAutosEvery > 0 ? setInterval(() => void skillAutos.scan().catch(() => undefined), skillAutosEvery) : undefined;
  (skillAutosTimer as { unref?: () => void } | undefined)?.unref?.();
  if (skillAutosEvery > 0) setTimeout(() => void skillAutos.scan().catch(() => undefined), Math.min(skillAutosEvery, 15_000)).unref?.();
  autoChecksRef = createAutoChecks({ keeps, exec: opts.keeps?.checkExec ?? gitCheckExec(dataDir), memory: fileCheckMemory(dataDir), keys: () => readKeys(dataDir), clock, lang: () => langNow() });
  // D890: 准备好了吗 / Ready check: an Auto's needs tried, read-only, on its computers.
  autoReadyRef = createAutoReadies({
    dataDir,
    log,
    keeps,
    runner: () => runner,
    computers: () => [{ id: "local", name: computers.homeName() }, ...(computers.workers?.() ?? []).map((w) => ({ id: w.id, name: w.name }))],
    taskActive: (id) => ((c) => !!c && isActive(c.attention))(tasks.get(id)),
    persona: () => persona.id,
    lang: () => langNow(),
    judge: () => readyJudgeRef,
    clock,
    // D934: follow-ups held while an Auto wasn't ready run once it is.
    onChange: () => (onHandChanged(), void channelBindRef?.flush().catch(() => {})),
    // Tests start a check themselves; a home sweeps its bound Autos every 10 minutes.
    sweepEvery: opts.keeps?.readySweep ?? process.env.NODE_ENV !== "test",
  });
  log.subscribe((e) => {
    // A Keep's wake (a round's timer or look fired, a routine's run, work at a helper's address, a ring): its file is looked at.
    const b = e.body as { taskId?: string; state?: string; routineId?: string; direction?: string; helper?: string; keepId?: string };
    let id: string | undefined;
    if (e.kind === "waiter" && b.state === "fired" && b.taskId) id = keeps.ofTask(b.taskId)?.id;
    else if (e.kind === "routine_run" && b.state === "started" && b.routineId) id = keeps.all().find((k) => k.from.kind === "routine" && k.from.routineId === b.routineId)?.keepId;
    else if (e.kind === "bridge_msg" && b.direction === "in" && b.helper) id = keeps.all().find((k) => k.from.kind === "helper" && k.from.helperId === b.helper)?.keepId;
    else if (e.kind === "keep_ring" && b.keepId) id = b.keepId;
    if (id) keepSpecs.wake(id);
  });
  // D662 (private research, 2026-11-27 §3.5): the list's many-at-once. Every op goes through the task's own
  // door; the batch is logged once, and its undo lives ten seconds.
  const bulk = (bulkRef = createBulk({
    task: (id) => {
      const c = tasks.get(id);
      if (!c) return undefined;
      const place = (c as { place?: import("@ducter/protocol").Place }).place;
      return { id: c.taskId, title: c.title, attention: c.attention, harness: c.harness, ...(c.model ? { model: c.model } : {}), device: place && "device" in place && place.device ? place.device : "local", ...(c.imported ? { imported: true } : {}), ...(api.waitsItself?.(c.taskId) ? { waits: true } : {}), ...(tasks.stopOf(c.taskId) ? { stopped: true } : {}) };
    },
    end: (id) => work.endTask(id),
    interrupt: async (id) => {
      if (!runner?.interrupt) throw new Error("Pausing isn't available here.");
      await runner.interrupt(id);
    },
    goOn: async (id) => {
      const w = await goOn(id);
      if (!w.ok) throw new Error(w.message);
      return w.did !== "nothing";
    },
    reopen: async (id) => {
      if (!runner?.reopen) throw new Error("Continue isn't available here.");
      await runner.reopen(id);
    },
    drop: async (id) => {
      if (runner?.drop) await runner.drop(id);
      const now = tasks.get(id);
      if (now && now.attention !== "dropped") tasks.setState(id, "dropped", now.residency);
    },
    undrop: async (id) => (runner?.undrop ? runner.undrop(id) : { ok: false, message: "Undo isn't available." }),
    switch: (id, to) => {
      const c = tasks.get(id);
      if (!c) return Promise.resolve({ ok: false, message: "I can't find that task." });
      const harness = to.harness ?? c.harness;
      return loadout.switchTask(id, harness, to.model ?? (harness === c.harness ? c.model : undefined), runner, to.device, undefined, undefined, { byPerson: true });
    },
    keepOf: (id) => ((k) => (k ? { id: k.id, name: k.name } : undefined))(keeps.ofTask(id)),
    stopKeep: async (id) => {
      const r = await keeps.change(id, { act: { action: "stop" } }, { by: "you" });
      return r.ok ? { ok: true } : { ok: false, message: r.error };
    },
    logBatch: (b) => {
      log.append({ stream: "channel", origin: "user", kind: "task_bulk", body: { op: b.op, taskIds: b.taskIds, done: b.done, skipped: b.skipped, pending: b.pending, ...(b.keeps.length ? { keeps: b.keeps } : {}) } });
    },
    now: () => clock.now(),
  }));
  // A queued end lands at the turn's boundary: the task's state leaves working (its turn ended,
  // whatever it ended in), never mid-turn.
  log.subscribe((e) => {
    if (e.kind !== "task_state") return;
    const b = e.body as import("@ducter/protocol").Bodies["task_state"];
    if (b.attention !== "working" && b.attention !== "queued") void bulk.turnEnded(b.taskId);
  });
  api.bulk = (req) => bulk.run(req);
  api.bulkUndo = (id) => bulk.undo(id);

  // D627: freeze for a move. The work clock holds every routine/loop/wait/owned timer, Keeps
  // holds its sweeps and doorbells, the chat apps stop polling (their cursors are written), and a
  // new task is refused. Running turns are reported, never killed; the CLI waits for them or asks.
  const runningTasks = () => tasks.list().filter((c) => c.attention === "working" || c.attention === "queued").map((c) => ({ taskId: c.taskId, title: c.title }));
  // Held for a move, or (D1232) for the moment between "nothing would be cut" and the stop: once, whoever asks.
  const heldFor = new Set<"move" | "update">();
  const holdWork = (why: "move" | "update") => {
    if (heldFor.size === 0) {
      work.routines.hold();
      workClock.hold();
      keeps.hold();
      channels.pause();
    }
    heldFor.add(why);
  };
  const releaseWork = (why: "move" | "update") => {
    if (!heldFor.delete(why) || heldFor.size > 0) return;
    work.routines.release();
    workClock.release();
    keeps.release();
    void channels.resume().catch((e) => console.warn("[ducter] chat apps didn't start again:", (e as Error).message));
  };
  let moveDoor: MoveDoor | undefined; // D1211
  /** Nobody has said or started anything here. Once somebody has, that never changes back. */
  let begun = false;
  const isNew = () => !begun && !(begun = madePartners(dataDir) || helpsAnother(dataDir) || log.read({ kinds: [...PERSON_KINDS], limit: 1 }).length > 0);
  const move: MoveControl = {
    freeze() {
      // D1161: a task the person has in their terminal would open on the new home beside them.
      const lent = inTerminal.all().map((taskId) => ({ taskId, title: tasks.get(taskId)?.title ?? taskId }));
      if (!frozen && lent.length) return { frozen, running: runningTasks(), lent };
      if (!frozen) {
        frozen = true;
        holdWork("move");
        backupsRef?.rest(); // D1212: one that is being made reads the Log that is about to be packed
        try {
          writeFileSync(join(dataDir, MOVE_FROZEN), JSON.stringify({ v: 1, at: new Date(clock.now()).toISOString() }, null, 2) + "\n", { mode: 0o600 });
        } catch {
          /* the freeze holds in memory even if the marker can't be written */
        }
      }
      return { frozen, running: runningTasks() };
    },
    unfreeze() {
      if (frozen) {
        frozen = false;
        releaseWork("move");
        try {
          rmSync(join(dataDir, MOVE_FROZEN), { force: true });
        } catch {
          /* nothing left to remove */
        }
      }
      return { frozen, running: runningTasks() };
    },
    status: () => ({ frozen, running: runningTasks() }),
    frozen: () => frozen,
    still() {
      if (!frozen) throw new Error("not frozen for a move");
      if (!stillFn) throw new Error("this Ducter can't stop itself for a move");
      hold(dataDir, process.pid);
      setTimeout(() => stillFn?.(), 50); // the answer goes out first
      return { frozen, running: runningTasks() };
    },
  };
  // D1232: nothing new starts between the updater's yes and the stop. The words are on the Log all the while.
  let resting = false;
  let rested: (() => void)[] = [];
  api.resting = () => (resting ? new Promise<void>((r) => rested.push(r)) : undefined);
  const setResting = (on: boolean) => {
    if (on === resting) return;
    resting = on;
    if (on) return holdWork("update");
    releaseWork("update");
    for (const go of rested.splice(0)) go();
  };
  let personAt = Date.parse(log.read({ kinds: ["user_msg"], beforeSeq: log.head() + 1, limit: 1 }).at(-1)?.ts ?? "") || 0;
  log.subscribe((e) => void (saidByPerson(e) && (personAt = clock.now())));
  const tasksCut = (): { turn: number; background: number } => {
    const c = runner?.cut?.();
    return c ? { turn: c.turn.length, background: c.background.length } : { turn: tasks.list().filter((t) => t.attention === "working").length, background: 0 };
  };
  /** What holds a restart now. replaced: the whole container goes, with any terminal in it, not only this process. */
  const cutNow = (replaced: boolean): RestWhy[] =>
    atRest({
      now: clock.now(),
      ...tasksCut(),
      partner: [partner, ...sessions.values()].some((p) => p?.atWork?.()) || starting.size > 0,
      personAt,
      terminal: replaced ? inTerminal.openHere(lookHere).length : 0,
      hands: Date.now() - Math.max(browser?.live.handAt() ?? 0, ownPhone?.handAt?.() ?? 0) < PERSON_MS,
      calls: phone.calls(),
      updating: ["downloading", "verifying", "waiting", "restarting"].includes(updatesRef?.phase("local") ?? "") || !!agentsRef?.updating("local").length || !!homeSetup?.busy() || browser?.setup().state === "installing",
      moving: frozen || !!moveDoor?.busy(),
      backup: !!backupsRef?.busy(),
      critical: !!runner?.critical?.().length,
    });
  // D514: what holds a task's working copy beyond its own state, for the runner's tidy.
  api.talkLang = langNow;
  api.browserHeld = (taskId) => browserMend.held(taskId);
  api.deviceLook = (id) => (id === "local" ? homeLook : workers.online().find((w) => w.deviceId === id)?.hello?.resources);
  api.tidyHold = (taskId) =>
    holdOf(taskId, {
      waiting: (id) => work.waiters.views().some((w) => w.taskId === id && w.state === "armed"),
      keepLife: (id) => ((k) => (k ? keeps.get(k.id)?.life : undefined))(keeps.ofTask(id)),
      openPrs: (id) => work.owned.of(id),
      // D1092: a task in a pinned group is held as a pinned task is.
      // D1099: and so is one the person is still in.
      mark: (id) => (going.is(id) || inTerminal.lent(id) || pinHolds(sidebar.view().pins, id, taskGroups.of(id)?.id) ? { starred: true } : ((c) => (c ? marks.get(c.persona, id) : undefined))(tasks.get(id))),
    });
  // D1303: another task of its piece of work isn't over yet, or waits its turn behind it.
  api.tidyGroup = (taskId) => !!taskGroups.of(taskId)?.members.some((m) => "key" in m || ((c) => !!c && isActive(c.attention))(tasks.get(m.taskId)));
  if (opts.gists?.ask) gists.setAsk(opts.gists.ask);
  namesLook = taskNames.look;
  if (opts.names?.ask) taskNames.setAsk(opts.names.ask); // after marks, pins and going: what is under way is known now
  if (opts.keeps?.endAsk) keeps.setEndAsk(opts.keeps.endAsk);
  if (opts.keeps?.endLook) keeps.setEndLook(opts.keeps.endLook);
  if (opts.keeps?.roundAsk) keeps.setRoundAsk(opts.keeps.roundAsk);
  if (opts.keeps?.movingAsk) keeps.setMovingAsk(opts.keeps.movingAsk);
  if (opts.nextAsk) setNextAsk(opts.nextAsk);
  if (opts.holdsAsk) holds.setAsk(opts.holdsAsk);
  if (opts.keeps?.rulesAsk) keeps.setRulesAsk(opts.keeps.rulesAsk);
  if (opts.keeps?.briefAsk) keeps.setBriefAsk(opts.keeps.briefAsk);
  if (opts.keeps?.wordsAsk) keeps.setWordsAsk(opts.keeps.wordsAsk);
  if (opts.keeps?.exampleJudge) keeps.setExampleJudge(opts.keeps.exampleJudge);
  // D533: a round of a Keep the person changed hears its rules as they are now.
  // D1120: an Auto whose reviewed PRs may leave draft: its rounds hear it with their rules, edited or not.
  work.setKeepRules((of, part, lang) => [keeps.rulesFor(of, part, lang), "routineId" in of && part !== "ring" ? ((id) => id && readyGo.line(id))(keepOfClock(of.routineId)) : undefined].filter(Boolean).join("\n") || undefined);
  work.setKeepGoal((routineId) => keeps.goalFor({ routineId }));
  work.setKeepGoOn(async (routineId, reports) => {
    const last = work.routines.get(routineId)?.lastRun?.taskId;
    return !(last && nextSteps?.stoppedByThem(last)) && keeps.goOn({ routineId }, reports);
  });
  // D612: an app a Keep's rounds fill: each round's task may write it with app_data, and hears how once.
  apps.taskKeep((taskId) => {
    const k = keeps.ofTask(taskId);
    return k ? { id: k.id, title: k.name } : undefined;
  });
  work.setAppNote((taskId) => appFill.appNote(taskId));
  // D612: a task that opens under an app its Keep fills hears how to write it (a helper's task
  // arrives after the app was made; a loop's round hears it again in its wake).
  const appTold = new Set<string>();
  log.subscribe((e) => {
    if (e.kind !== "task_open") return;
    const id = (e.body as Bodies["task_open"]).taskId;
    if (appTold.has(id) || !appFor(id).length) return;
    appTold.add(id);
    setTimeout(() => {
      const text = appFill.appNote(id);
      if (text) void runner?.send(id, text, undefined, "ducter", undefined, undefined, { cause: "news" }).catch((err) => console.warn(`[core] couldn't tell ${id} about its Keep's app:`, (err as Error).message));
    }, 0);
  });
  api.inRounds = (taskId) => keeps.standingFor(taskId) !== undefined;
  // D1192, D1220: any task, in rounds or not, is held to what the person has said since its brief, and to the pictures they gave.
  api.record = (taskId, r) => {
    // Work with a list, and whoever helps with it: the one page, whole.
    const whole = pieceListsRef?.isShown(taskId) ? taskId : ((u) => (u && pieceListsRef!.isShown(u) ? u : undefined))(pieceListsRef?.under(taskId)?.taskId);
    const lines = whole ? (agreedRef?.lines(whole) ?? []) : [];
    const things = whole ? pieceListsRef!.texts(whole, taskId, langNow()) : [];
    // How to go about large work comes with the list, once for each session, and again where one lost it: what it holds is on its own record.
    const large = whole === taskId;
    const how = large && !agreedRef?.heldAt(taskId, Number.MAX_SAFE_INTEGER).things.has("how") ? LARGE_WORK : "";
    const page = whole && (lines.length || things.length || large) ? { text: [pageText(lines, whole, langNow()), ...things.map((t) => t.text), how].filter(Boolean).join("\n\n"), rules: [...pageRules(lines, langNow()), ...things.map((t) => ({ key: `page:thing:${t.id}`, text: t.text })), ...(how ? [{ key: "page:how", text: how }] : [])], news: pageNews(langNow()), has: whole === taskId ? onPage(saidOf(whole)) : new Set<number>() } : undefined;
    const got = keeps.recordFor(taskId, { ...((also) => (also ? { also } : {}))(work.routines.standingOf(taskId)), ...(r?.without ? { without: r.without } : {}), ...(r?.since ? { since: r.since as RecordMark } : {}), ...(r?.saying ? { saying: r.saying } : {}), ...(page ? { page } : {}) });
    const pics = picturesOf(log, taskId, got.said).flatMap(({ at, ref }) => ((path) => (path ? [{ at, bytes: ref.bytes, file: { path, name: ref.name ?? basename(path) } }] : []))(media.named(ref.id) ?? media.path(ref.id)));
    let room = PICTURES_BYTES;
    const shown = pics.slice(0, PICTURES_MAX).filter((x) => (room -= x.bytes) >= 0).sort((a, b) => a.at.localeCompare(b.at));
    return { text: got.text, news: got.news, mark: got.mark, ...(page ? { page: withThings(pageOf(lines), [...things, ...(large ? [{ id: "how" }] : [])]) } : {}), files: shown.map((x) => x.file), pictures: shown.length ? `${words(PICTURES, langNow()).head}\n${shown.map((x) => `- ${x.at.slice(0, 16).replace("T", " ")} UTC: ${x.file.path}`).join("\n")}` : "" };
  };
  api.taskSaid = (taskId, text, end) => {
    straight.said(taskId, text, end);
  };
  api.straightMove = (msgSeq, taskId) => straight.move(msgSeq, taskId);
  api.straightHeld = (msgSeq) => straight.held(msgSeq);
  api.straightHelps = (msgSeq) => straight.helps(msgSeq);
  api.straightStill = (msgSeq) => straight.still(msgSeq);
  api.straightHelped = (msgSeq, said) => straight.helped(msgSeq, said);
  api.taskShown = (taskId) => straight.shown(taskId);
  // D511: the partner's keep_list and keep_change (keep_make is the partner's own, with its receipt card).
  // D631 (#243): the caller (the hub sets it with actAs), never the captured default, so each
  // partner lists and changes its own Keeps, and another partner's is a plain refusal.
  registerKeepTools(mcp, keeps, () => actingPersona() ?? persona.id, (name) => {
    const c = computerBy(whereComputers(), name);
    return c ? (c.home ? "local" : c.id) : (computers.nameOf(name) ? name : undefined);
  }, {
    isOf,
    nameOf: keepOwnerName,
    theirTurn: () => personTurn(log, actingPersona() ?? persona.id, elsesPartner),
    turnWord: (taskId) => api.turnWords?.get(actingPersona() ?? persona.id)?.(taskId),
    // D846 §7: examples and the replay before a change, behind Settings' autos.examples (off by default).
    examples: settings.get().autos?.examples === true,
    // D890: 准备好了吗 / Is it ready, by their words.
    ready: { check: (id, why) => autoReadyRef?.check(id, why) ?? Promise.resolve({ started: false, error: "Ready check isn't available yet." }) },
    // D946 phase 2: a rule change the partner drafted opens as a pull request through Ducter's own writer,
    // quoting words checked as the person's own (their latest messages, never relayed ones, D943).
    proposeRule: (id, c) => keepSpecsRef?.proposeRule(id, c) ?? Promise.resolve({ ok: false as const, error: "Auto files aren't available yet." }),
    ownWords: () =>
      log
        .read({ kinds: ["user_msg"], limit: 200 })
        .flatMap((e) => personsLines.line(e)?.text ?? [])
        .slice(-10),
    // The person's own latest messages, the words an example's want is checked against.
    userTexts: () =>
      log
        .read({ kinds: ["user_msg"], limit: 200 })
        .flatMap((e) => personsLines.line(e)?.text ?? [])
        .slice(-5),
    // D837: 以后 {name} 交来的都接 / Whatever {name} hands it (one rule per teammate + Auto).
    // D893: 把 #报销 交给报销核对 (the person's own words only).
    connectChannel: (keepId, channel) => chatGroups.connect(keepId, { name: channel }),
    disconnectChannel: (keepId, channel) => chatGroups.removeNamed(keepId, channel),
    // D1221: what an Auto is told, changed by their word (auto-words.ts).
    words: {
      log,
      lang: () => langNow(),
      task: (id) => tasks.get(id),
      mineStream: (s) => {
        const p = partnerOfStream(s);
        return p !== undefined && isOf(p, actingPersona() ?? persona.id);
      },
      someoneElse: elsesPartner,
      open: (path, taskId) => (runner?.fileOpen ? runner.fileOpen(path, taskId, true) : Promise.reject(new Error("files can't be read here"))),
      path: (id) => mediaRef.store?.path(id),
      tell: tellTask,
    },
    takesFrom: {
      list: (keepId) => teamHandsRef?.rulesOf(keepId) ?? [],
      add: (keepId, chat, who) => teamHandsRef?.addRule(keepId, chat, who) ?? { error: "not available here." },
      remove: (keepId, id) => teamHandsRef?.removeRule(keepId, id) ?? false,
    },
  });
  // D1054: a round whose Auto's rules say to wait for the person after it reports ("报告后等我回
  // 「继续」") rests the Auto itself: no round starts until the person's word resumes it (keep_change
  // resume), and Tasks shows it waiting for them. Before, the pause lived in a file on the computer
  // the rounds ran on, so rounds kept opening to read it, and the person's 继续 had nothing to resume.
  mcp.registerWhen(
    "task",
    "keep_rest",
    "Only when this task is one round of an Auto whose rules say to wait for the person after a report (\"报告后等我回「继续」再接着做\" / \"wait for my go-ahead after each report\"): call it once that report is written. No round of it starts until they say to go on; they see it waiting for them. Never to end a round or to wait on CI, a merge or a time (those are waits).",
    { type: "object", properties: {} },
    async (_a: unknown, ctx: { taskId?: string }) => {
      const routineId = ctx.taskId ? work.routines.ofTask(ctx.taskId) : undefined;
      if (!routineId) return { ok: false, error: "This task isn't a round of an Auto." };
      if (!work.routines.pause(routineId, "system", "rest")) return { ok: false, error: "It is already resting or has ended." };
      return { ok: true, note: "It rests until they say to go on; their word resumes it and its next round starts then. Say in your report what you need from them." };
    },
    // Listed only to a round of an Auto (no other task pays for it).
    (ctx) => !!ctx.taskId && !!work.routines.ofTask(ctx.taskId),
  );
  // D407: an app given to a task (or taken back) changes what its Ongoing card opens.
  apps.onChange((c) => void (c.kind === "give" && setTimeout(() => ws.ongoingChanged(), 0)));
  // D422: an app's state has one truth each. Kept current: the Ongoing card of the task that keeps
  // it (running, resting until its next time, paused, its last round failed). Being changed: the
  // person's words about it are in and the partner hasn't answered yet.
  apps.keptBy((taskId) => {
    const it = ongoing.list(persona.id).find((i) => i.id === taskId || i.taskId === taskId);
    if (!it) {
      // D612: the task it followed ended: the app says 已停止更新, 截至 {last}, never a promise.
      const c = tasks.get(taskId);
      if (!c) return { task: taskId, title: taskId, state: "ended", of: { kind: "task", id: taskId } };
      if (!isActive(c.attention)) return { task: taskId, title: c.title, state: "ended", last: c.updatedAt, of: { kind: "task", id: taskId } };
      return undefined;
    }
    const runs = [...it.runs].reverse();
    const lastRun = runs.find((r) => r.state !== "running" && r.state !== "skipped");
    const lastGood = runs.find((r) => r.state === "done" || r.state === "met" || r.state === "looked");
    const state = it.state === "running" ? "running" : it.state === "paused" ? "paused" : lastRun?.state === "failed" ? "failed" : "resting";
    const why = state === "failed" ? lastRun?.line : state === "paused" ? it.pauseWhy : undefined;
    return { task: taskId, title: it.title, state, of: { kind: it.kind, id: it.id }, ...(lastGood ? { last: lastGood.at } : {}), ...(it.nextAt && state !== "paused" ? { next: it.nextAt } : {}), ...(why ? { why: why.slice(0, 140) } : {}) };
  });
  // D612: an app given to a Keep follows its rounds; one whose Keep ended says so.
  apps.keptKeepBy((keepId) => {
    const k = keepsRef?.get(keepId);
    if (!k) return { keep: keepId, title: keepId, state: "ended", of: { kind: "keep", id: keepId } };
    if (k.life === "done" || k.life === "stopped") return { keep: keepId, title: k.title, state: "ended", ...(k.endedAt ? { last: k.endedAt } : {}), of: { kind: "keep", id: keepId } };
    const s = keepsRef?.sheet(keepId);
    const state = s?.running ? "running" : k.life === "paused" ? "paused" : "resting";
    return { keep: keepId, title: k.title, state, ...(s?.line?.at ? { last: s.line.at } : {}), ...(s?.nextAt && state === "resting" ? { next: s.nextAt } : {}), of: { kind: "keep", id: keepId } };
  });
  log.subscribe((e) => {
    if (e.kind === "user_msg" && e.origin === "user") {
      const a = (e.body as Bodies["user_msg"]).app;
      if (a && !a.ask) apps.changing(a.id, true);
    } else if (e.kind === "ai_msg" && e.stream === "channel") apps.answeredAll();
  });
  // D394: a review round's card asked or answered moves its task between 等你 and 等下一次.
  const roundCards = new Set<string>();
  log.subscribe((e) => {
    const id = e.kind === "decision" && (e.body as Bodies["decision"]).src?.kind === "reviews" ? (e.body as Bodies["decision"]).decisionId : e.kind === "decision_resolved" ? (e.body as Bodies["decision_resolved"]).decisionId : undefined;
    if (!id || (e.kind === "decision" ? (roundCards.add(id), false) : !roundCards.delete(id))) return;
    setTimeout(() => ws.ongoingChanged(), 30);
  });
  // D391: 从这一步重来 / Redo from here: a new task from a step of an earlier one (its brief, its code from that commit).
  const redo = createRedo({ past, tasks, open: (i) => openYourTask(newTaskDeps, i), lang: (w) => languageOf(w, settings), ...(opts.git ? { git: opts.git } : {}) });
  const newTask = {
    // D285: 带着它开新任务 / New task from this: the brief carries what that task found.
    open: (i: NewTaskInput) => openYourTask(newTaskDeps, i.from && tasks.get(i.from) ? { ...i, brief: past.seed(i.from, i.words, languageOf(i.words, settings)) } : i),
    options: (p?: Place) => newTaskOptions(newTaskDeps, p),
    // D1266: the folder their words are about, while they type; and another one for a task that runs already.
    placeOf: (words: string, device?: string) => placeOfWords(newTaskDeps, words, device),
    placeOfRepo: async (repo: string, device: string) => placeForRepo((await newTaskOptions(newTaskDeps)).places.filter((p) => onComputer(newTaskDeps, p.place, device)), repo)?.place,
    async changePlace(taskId: string, place: Place) {
      if (!runner?.restartAt) return { ok: false, message: "Its folder can't be changed here." };
      const { place: at, ...over } = await placedAt(newTaskDeps, place);
      return runner.restartAt(taskId, at, { over });
    },
    // D186: a folder becomes a project; answered as the place the card then offers.
    async addProject(path: string, device?: string) {
      const r = await projects.add(path, device);
      if (!r.ok) return { ok: false as const, reason: r.reason, message: r.message };
      const same = (p: Place) => JSON.stringify(p) === JSON.stringify(r.project.place);
      const fallback = { place: r.project.place, name: r.project.name, added: true, ...(r.info.defaultBranch ? { defaultBranch: r.info.defaultBranch } : {}), ...(r.info.branches?.length ? { branches: r.info.branches } : {}) };
      const place = (await newTaskOptions(newTaskDeps)).places.find((p) => p.added && same(p.place)) ?? fallback;
      return { ok: true as const, place };
    },
    // D203: 找一个文件夹… / Find a folder…, on the home's computer or a worker's.
    browse: (device: string | undefined, path: string | undefined) => browseFolders(newTaskDeps, device, path),
    // D204: 从 Git 地址加… / Add from a Git address…, cloned on that computer, then added there.
    clone: (device: string | undefined, address: string) => cloneProject(newTaskDeps, device, address, (path, dev) => newTask.addProject(path, dev)),
    // D272: 在 {computer} 上新建一个文件夹 / New folder on {computer}, made there, then added there.
    newFolder: (device: string | undefined, name: string) => newFolderProject(newTaskDeps, device, name, (path, dev) => newTask.addProject(path, dev)),
    // D272: 在 {computer} 上登录 GitHub / Sign in to GitHub on {computer}.
    gitLogin: (device: string | undefined, action: GitLoginAction, token?: string) => gitLoginOn(newTaskDeps, device, action, token),
    // D204 (the person's choice): move that computer's Ducter folder.
    changeFolder: async (device: string | undefined, path: string) => {
      const r = await changeDucterFolder(newTaskDeps, device, path);
      if (r.ok) devicesView?.changed(); // the devices frame carries the new path (D611)
      return r;
    },
    ghInstall: (onState: (s: GitLoginState) => void) => ghInstallHome(newTaskDeps, onState),
  };
  // D214: the workbench, and the previews of the pages tasks serve (each on a port of its own,
  // on the interface the home listens on).
  const hostname = opts.hostname ?? (process.env.DUCTER_HOST || "127.0.0.1");
  const previews = createPreviews({ hostname, route: (id) => runner?.pageRoute?.(id), loopback: loopbackOf });
  /** Merged, put down or replaced: nothing to come back to in its change. */
  const changeClosed = (id: string) => ((c) => !c || ["dropped", "superseded"].includes(c.attention) || c.integrated?.act === "merge" || (!!c.prs?.length && c.prs.every((p) => p.state === "merged")))(tasks.get(id));
  /** A task put down can be put back, and its copy with what they wrote is still there: only without the copy is that over. */
  const copyGone = (id: string) => ((p) => !p || p.kind !== "repo" || !p.worktree || (p.device && p.device !== "local" ? log.read({ kinds: ["copy_tidied"], text: id, limit: 50 }).some((e) => (e.body as Bodies["copy_tidied"]).taskId === id) : !existsSync(p.worktree)))(tasks.get(id)?.place);
  // What they edited holds a merge of its pull request as long as that is open, whatever became of the task.
  const edits = (editsRef = createEdits({ dataDir, clock, closed: (id) => changeClosed(id) && !tasks.get(id)?.prs?.some((p) => p.state === "open") && copyGone(id), named: (id) => [...new Set((log.read({ stream: `task:${id}`, kinds: ["task_event"], has: ["effect"], limit: 50_000 }) as LogEvent<"task_event">[]).map((e) => e.body.raw as { effect?: unknown; path?: unknown } | undefined).flatMap((x) => (x?.effect === "user_edit" && typeof x.path === "string" ? [x.path] : [])))] }));
  /** D1285: what they edited themselves, in any copy of it, that a merge of the pull request would leave behind. */
  editsOut = (pr, its, head, since) => leftIn(edits, copiesOf(pr, its), (id, q) => runner!.workbench!(id, q, {}), head ?? "", since);
  const workbench = createWbFrames({ log, merging: (id) => !!prMergesRef?.busy(id) || !!finishRef?.busy(id), looked: (taskId) => changes.get(taskId)?.stuck && void changes.refresh(taskId), runner: () => runner, seen: createSeen({ dataDir, clock, closed: changeClosed }), edits, standing: (id) => {
    const c = tasks.get(id);
    if (!c) return undefined;
    // Its last report or its last step, whichever is later: a check it ran since is never denied.
    const saidAt = () => (c.lastReport ? log.read({ stream: `task:${id}`, kinds: ["report", "task_event"], has: ["summary", "tool"], limit: 1 }).at(-1)?.ts : undefined);
    return { pr: !!c.prs?.some((p) => p.state === "open"), repo: c.place.kind === "repo", saidAt };
  }, previews, exclude: () => [port, ...(previewsPorts())], device: (id) => {
    const dev = tasks.get(id)?.place.device;
    const l = dev && dev !== "local" ? workersRef?.link(dev) : undefined;
    return l ? { id: l.id, name: l.name } : undefined;
  } });
  const previewsPorts = () => previews.list().map((p) => p.previewPort);
  // D534: @ and / in the composers: plain lookups over what the home already holds.
  const mentions = createMentions({
    persona: () => persona.id,
    lang: () => langNow(),
    tasks: () => tasks.list(),
    task: (id) => tasks.get(id),
    past: (q, limit) => past.query(persona.id, { q, limit }).items,
    pastItem: (id) => past.item(id),
    pastReport: (id) => past.report(id),
    keeps: () => (keepsRef?.all() ?? []).filter((k) => dutyOf(k) === "standing").map((k) => ({ id: k.keepId, title: k.title, life: k.life, persona: k.persona })),
    keep: (id) => {
      const k = keepsRef?.get(id);
      return k ? { id: k.keepId, title: k.title, life: k.life, say: keepsRef?.say(id) } : undefined;
    },
    partners: () => (partners.on() ? partners.list() : []),
    files: async (taskId, q) => {
      const a = await workbench.handle(taskId, { op: "find", q });
      return a.ok && a.answer.op === "find" ? a.answer.paths : [];
    },
    changes: async (taskId) => {
      const a = await workbench.handle(taskId, { op: "changes" });
      return a.ok && a.answer.op === "changes" ? a.answer.files.map((f) => ({ path: f.path, ...(f.adds != null ? { adds: f.adds } : {}), ...(f.dels != null ? { dels: f.dels } : {}) })) : undefined;
    },
    native: async (taskId) => runner?.native?.(taskId),
    // #295: the person's own skills as their tasks see them: from every agent this home really has
    // (the probe's installed list; the harnesses with a skills reader before the first probe),
    // merged by canonical name with project > user > plugin precedence and a symlink-following
    // cycle guard (mergeSkills). Closest to the old "Claude Code's, else Codex's" for a home with
    // only those two, and it finds a home that runs another agent alone.
    // D782: kept per agent, so a task's first / on that agent starts from its own group.
    skillGroups: async () => {
      const home = (await devicesView?.frame().catch(() => undefined))?.devices.find((x) => x.home);
      const installed = (home?.harnesses ?? []).filter((h) => h.installed).map((h) => h.harness);
      const ask = (installed.length ? installed : SKILL_READER_HARNESSES).map(async (h) => ({ harness: h, entries: await runner?.inventory?.(h, "skills", homedir()) }));
      return (await Promise.all(ask)).filter((g): g is { harness: string; entries: NativeEntry[] } => !!g.entries?.length);
    },
    // D782: the commands a task's live session announced when it started, at once.
    waits: (taskId) => tasks.get(taskId)?.attention === "blocked" && !!api.waitsItself?.(taskId),
    announced: (taskId) => runner?.announced?.(taskId),
    // D782: the last catalogs read, kept across restarts (a cache: rebuilt by the next read).
    store: {
      load: () => {
        try {
          return JSON.parse(readFileSync(join(dataDir, "catalogs.json"), "utf8"));
        } catch {
          return undefined;
        }
      },
      save: (data) => {
        const file = join(dataDir, "catalogs.json");
        writeFileSync(`${file}.tmp`, JSON.stringify(data), { mode: 0o600 });
        renameSync(`${file}.tmp`, file);
      },
    },
    // #295: the New task card's Where + Who: one agent's own commands or skills in a folder on
    // that computer, read there (a worker through its own inventory op).
    nativeOn: async (harness, kind, device, cwd) => runner?.nativeOn?.(harness, kind, device, cwd),
    // #386: the names a carried skill's words say where it was read.
    homeName: () => computers.homeName(),
    deviceName: (d) => computers.nameOf(d),
  });
  // #386: a skill reference's SKILL.md, readable where the task really runs (the runner's pick).
  api.skillCarry = (text, device) => mentions.carry(text, device);
  // research/244 rule 6: the update note is news, not an interruption. It is said at the first
  // quiet moment (no card open, the person not just here, not quiet hours); whatever hello asked
  // for waits here until then.
  let updateHeld: { lang: string; tz?: string } | undefined;
  const flushUpdate = () => {
    if (!updateHeld) return;
    if (!quietGap({ log, decisions, now: clock.now(), quiet: push.settings().quiet ?? null })) return;
    const o = updateHeld;
    updateHeld = undefined;
    const line = updatesRef?.told.due(o);
    if (line) log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: line } });
  };
  const sayUpdateNow = (o: { lang: string; tz?: string }) => {
    // A newer hello's language wins; the pending version is still one line.
    updateHeld = o;
    flushUpdate();
  };
  // D1159: Merge on a task's open PR, and the merges that wait until they can.
  const prMerges = (prMergesRef = createPrMerges({ log, tasks, clock, leftOut: (pr, id, head, since) => editsOut!(pr, [id], head, since), touched: (pr, id) => copiesOf(pr, [id]).some((x) => edits.touched(x) > 0), onPr: (pr) => copiesOf(pr), gh: opts.prMergeGh ?? (process.env.NODE_ENV === "test" ? { run: async () => ({ code: 127, out: "", err: "", missing: true as const }) } : {}), link: (dev) => workersRef?.link(dev) }));
  const ws = createWsHandler({
    opened: () => readyToRead(),
    prMerges,
    recount: (taskId) => void changes.refresh(taskId),
    standIn: { undo: (id) => api.standIn?.undo(id) ?? { ok: false as const, error: "answers for you are not available" }, kinds: () => api.standIn?.kinds() ?? [], prepared: () => api.standIn?.prepared() ?? [], move: (kind, dir) => api.standIn?.move(kind, dir) ?? { ok: false as const, error: "answers for you are not available" } },
    home: {
      fp: identity.fp,
      ways: waysFrame,
      // D293: a Mac app says its computer is going to sleep: so is the worker on that computer.
      sleeping: (device) => {
        const me = devices.list().find((d) => d.id === device.id);
        const computer = me?.computer || me?.name;
        for (const w of workersRef?.online() ?? []) {
          const d = devices.list().find((x) => x.id === w.deviceId);
          if (d && computer && (d.computer || d.name) === computer) workersRef?.sleeping(w.deviceId);
        }
      },
      socketsChanged: () => reachRef?.refresh(),
      was: (device) => moveDoor?.was(device),
      move: () => moveDoor?.flag(),
    },
    partners,
    customFigures,
    removePartner: (id: string) => removeOther(id),
    // D1288: worked out only for a window that shows it: a home where nobody does has no land at all.
    land: {
      of: (o: OnHand) => land.of({ things: o.things?.list ?? [], autos: (o.keeps ?? []).filter((k) => isAuto(k) && (k.life === "on" || k.life === "paused")).map((k) => k.id), day: dayKey(clock.now(), zone()) }),
      opened: land.opened,
    },
    things: {
      look: (who: object, on: boolean) => {
        thingsBack.look(who, on);
        if (on) onHandChanged(); // what happened counts from their last look now
      },
      apart: (id: string, on: boolean) => {
        const c = tasks.get(id);
        if (!c || thingLinks.apart(id) === on) return false;
        log.append({ persona: c.persona, stream: `task:${id}`, origin: "user", kind: "thing_link", body: { taskId: id, part: !on, by: "user" } });
        return true;
      },
      /** They put these in a group of theirs: one that stood under an Auto is a thing of its own from then on. */
      placed(ids: readonly string[]) {
        for (const id of ids) if (thingLinks.of(id).startsWith(autoThing(""))) this.apart(id, true);
      },
      /** The person changed the group these are in: on the land they walk there at once. */
      put: (ids: readonly string[]) => land.put(ids.map((id) => thingLinks.of(id))),
    },
    core: api, settlePins, tasksOpened: createTasksOpened(dataDir, clock), going: (id: string, on: boolean) => going.set(id, on), inTerminal, move, workbench, bridgeLink, helpers: { views: () => helpers.views(helperCount), stop: (id: string) => helpers.stop(id), resume: (id: string) => helpers.resume(id) }, decisions, runner: () => runner, devices: () => devicesView, lend: () => lendRef, settings, connections, phone, rules, ruleComputers: whereComputers, standing, pins, apps, appReads, loadout, models: modelCatalog, accountUsage, closing, work: workFrames, newTask, updates: () => updatesRef, sayUpdate: (o) => sayUpdateNow(o), agents: () => agentsRef, agentSetup: (device, f) => agentSetupOp(device, f), memSetup: (device, action, link) => memSetupOp(device, action, link), recordsAllow: (device, on) => recordsAllowOp(device, on), updateAll: () => updateAllRef, memPlugins: () => memPluginsRef, memHealth, anywhere: () => anywhereRef, channels, proactive: () => proactiveRef, replay: (o) => replayRef?.(o) ?? Promise.reject(new Error("not ready yet")), week: (n) => weekRef(n), keepSpecs: () => keepSpecsRef, skillAutos: () => skillAutosRef, repairs: (n) => { const weeks = Math.min(REPAIR_WEEKS_MAX, Math.max(1, Math.floor(n ?? REPAIR_WEEKS_DEFAULT))); const now = clock.now(); return repairReport(readRepairEvents(log, repairSince(now, weeks)), { now, weeks }); }, usage: (o) => usageDays(log, { ...o, now: clock.now() }), calendar: () => calendarRef, taskSources: () => taskSourcesRef, library: () => api.library?.(), taskGroups: () => taskGroups, taskList: { onRest: (fn: () => void) => pieceCheckRef?.onRest(fn) ?? (() => {}), visit: (id: string) => pieceListsRef?.visit(id), agreed: (id: string, op: "edit" | "yes" | "no" | "both", o: { id?: string; text?: string; clientId?: string }) => (!agreedRef ? false : op === "both" ? !!o.id && agreedRef.keepBoth(id, o.id) : op === "edit" ? agreedRef.edit(id, o).ok : !!o.id && agreedRef.answer(id, o.id, op === "yes")), of: listViewOf, whole: (id: string) => pieceListsRef?.under(id)?.taskId ?? id, act: (id: string, op: "off" | "on" | "good" | "again" | "rest", item?: string) => !pieceListsRef ? false : op === "rest" ? (pieceCheckRef?.rest(id) ?? false) : op === "good" && !item ? pieceCheckRef?.state(id) === "given" && pieceListsRef.allGood(id) : op === "good" || op === "again" ? ((p) => !!p && (op === "good" ? (pieceListsRef.say(id, p.id, true), true) : p.state === "open" || (pieceCheckRef?.rest(id, p.id) ?? false)))(pieceListsRef.of(id).pieces.find((p) => p.id === item)) : (pieceListsRef.setList(id, op === "on"), true) }, onHandAway, sidebar, batchMs: opts.batchMs, autofill, keyCopy, bringFiles, teamHands, chatGroups, ...(browser ? { browser } : {}), ...(exitApi ? { exit: () => exitApi } : {}), ...(ownPhone ? { ownPhone } : {}), ...(computer ? { computer } : {}), ownNumber, handsets, typedOn: (seq: number, device?: string) => (typedOn.set(seq, device ?? ""), typedOn.size > 200 && typedOn.delete(typedOn.keys().next().value!)), imports: (data) => importInto({ log, tasks, persona: persona.id, now: () => clock.now() }, data), importSources: () => importSources, themes: () => themeRuntime, sources, connectors, pluginDev: () => pluginDev, agentPlugins: () => pluginAgents, acpAgents: (device, f) => acpAgentsOp(device, f), ...(opts.agentWhich ? { agentWhich: opts.agentWhich } : {}), past: { ...past, marks, persona: () => persona.id, ongoing, keeps, outside, handovers, made, redo, ready: () => autoReadyRef }, keys: { dataDir, ...(opts.keyFetch ? { fetch: opts.keyFetch } : {}), ...(opts.keyCanRun ? { canRun: opts.keyCanRun } : {}), prepare: (h) => keyPrepare(h), ...(opts.keyTz ? { tz: opts.keyTz } : {}) }, ...(firstWordsDeps ? { firstWords: firstWordsDeps } : {}), did, ownAgents, mentions });
  handsets.onChange(() => (devicesView?.changed(), ws.onHandChanged()));
  onHandChanged = ws.onHandChanged;
  tasks.onStop(() => onHandChanged()); // D1229: a Stop, its end, or something more under it: on the task's stream alone
  wsUp = true;
  keeps.sync(); // D511: the migration, on every start (what is already a Keep is left as it is)
  // D156: a partner turn in flight keeps an update of the agent it thinks with waiting.
  let partnerTurn = false;
  api.activity = {
    set: (a) => {
      partnerTurn = !!a;
      if (!a) channels.turnEnded();
      ws.setActivity(a);
    },
  };
  const devices = openDeviceAuth(dataDir);
  deviceAuthRef = devices;
  // A device that pairs changes Your devices and abilities (远程打开 / Reach from outside).
  const gateAuth = {
    ...devices,
    redeem: (...a: Parameters<typeof devices.redeem>) => {
      const r = devices.redeem(...a);
      if (!("error" in r)) devicesView?.changed();
      return r;
    },
  };
  const gate = createGate({ auth: gateAuth, personaName: () => persona.name, pairExtra: () => ({ fp: identity.fp, key: identity.key, ways: reachRef?.ways() ?? [] }), onRedeemed: (code, d) => lendRef?.redeemed(code, d) });
  let lendRef: import("./lend.ts").Lend | undefined;
  let updatesRef: Updates | undefined;
  let agentsRef: AgentUpdates | undefined;
  let keyPrepare: (h: HarnessId) => Promise<boolean> = async () => false;
  let acpAgentsOp: NonNullable<import("./ws.ts").WsDeps["acpAgents"]> = async () => ({ agents: [], cant: "away" });
  let agentSetupOp: (device: string, f: { action: import("@ducter/protocol").AgentSetupAction; harnesses?: string[]; harness?: string; code?: string; slot?: number | "new" }) => Promise<{ ok: boolean; reason?: "away" | "unknown" | "failed" }> = async () => ({ ok: false, reason: "failed" });
  let updateAllRef: UpdateAll | undefined;
  let memPluginsRef: MemPlugins | undefined;
  // D366: memory on and the home's Mem connected (D169's gate), set once memPlugins is made.
  let memOnRef: (() => boolean) | undefined;
  /** D538: the Mem client computer rules are mirrored through (main.ts sets it; none in tests). */
  let placementClient: PlacementMemClient | undefined;
  let memRelayRef: import("./mem-relay.ts").MemRelay | undefined;
  let memCarriedRef: (() => boolean) | undefined;
  // D366: Nowledge Mem on a computer for tasks: the worker's own mem_setup op.
  const memSetupOp = async (device: string, action: import("@ducter/protocol").DeviceMemAction, link?: string): Promise<{ ok: boolean; reason?: "away" | "unknown" | "failed" }> => {
    if (!memOnRef?.()) return { ok: false, reason: "failed" };
    const id = devices.list().find((x) => x.kind === "worker" && (x.id === device || x.name === device))?.id;
    if (!id) return { ok: false, reason: "unknown" };
    const link0 = workers.link(id);
    if (!link0) return { ok: false, reason: "away" };
    try {
      // D370: the person pastes what Mem copies (a prompt with a token in it); the computer gets the
      // link made from it, which a Ducter there from before D370 also takes. Not one: as pasted, refused there.
      const sent = link ? (connectLinkFrom(link) ?? link) : undefined;
      await link0.call("mem_setup", { action, ...(sent ? { link: sent } : {}) }, 30_000);
      return { ok: true };
    } catch {
      // A Ducter there from before D366 doesn't know the op.
      return { ok: false, reason: "failed" };
    }
  };
  // D377: the person's yes for their own agents' records on a computer for tasks, saved there.
  const recordsAllowOp = async (device: string, on: boolean): Promise<{ ok: boolean; reason?: "away" | "unknown" | "failed" }> => {
    const id = devices.list().find((x) => x.kind === "worker" && (x.id === device || x.name === device))?.id;
    if (!id) return { ok: false, reason: "unknown" };
    const link0 = workers.link(id);
    if (!link0?.online()) return { ok: false, reason: "away" };
    try {
      await link0.call("records_allow", { on }, 15_000);
      return { ok: true };
    } catch {
      // A Ducter there from before D377 doesn't know the op.
      return { ok: false, reason: "failed" };
    }
  };
  let anywhereRef: AnywhereCtl | undefined;
  const workers = createWorkers({
    personaName: () => persona.name,
    welcome: () => ({ ways: reachRef?.ways() ?? [], key: identity.key, fp: identity.fp }),
    onUpdate: (id, name, f) => updatesRef?.fromWorker(id, name, f),
    onAgentUpdate: (id, name, f) => agentsRef?.fromWorker(id, name, f),
    // D809: the conversations handed to Ducter on that computer, as it sees them.
    onHandovers: (id, items) => void handovers.fromWorker(id, items).catch(() => undefined),
    // D227: a worker back after its Ducter restarted: an agent update it no longer runs died with it.
    // Its own Ducter's update is judged by the version it came back on, outcome said or not (D167).
    // D1250: a task held for that computer that couldn't start there is tried again.
    onHello: (id, name, hello, o) => (lendRef?.hello(id), setTimeout(() => void taskGroups.pump(), 0), updatesRef?.reconnected(id, name, hello.version, { restarted: o.restarted }), agentsRef?.reconnected(id, name, { restarted: o.restarted, running: Array.isArray(hello.agentUpdates) ? hello.agentUpdates : [], harnesses: (hello.harnesses ?? []).map((h) => ({ id: h.id, ...(h.version ? { version: h.version } : {}) })) })),
    // A disconnected (revoked) worker still resolves, as a link that is never online: its tasks
    // show 连不上 / Can't reach and new ones are refused, instead of silently running here.
    find: (d) => {
      const hit = (x: { id: string; name: string; kind: string }) => x.kind === "worker" && (x.id === d || x.name === d);
      // A renamed worker still answers to its old name (tasks placed before the rename, D84).
      const was = devices.formerly(d);
      // D310: a computer named by another of its names (its Computer Name, or its host name with or
      // without the network's domain) is still that computer, when exactly one live worker is.
      const alias = (x: { kind: string; name: string; computer?: string }) => x.kind === "worker" && (sameComputer(x.name, d) || sameComputer(x.computer, d));
      const aliased = () => {
        const all = devices.list().filter(alias);
        return all.length === 1 ? all[0] : undefined;
      };
      return devices.list().find(hit) ?? (was?.kind === "worker" ? was : undefined) ?? aliased() ?? devices.list({ all: true }).reverse().find(hit);
    },
  });
  workersRef = workers;
  workers.onChange(() => (pieceCheckRef?.sweep())); // its computer went or came back: the list says so now
  api.workers = workers; // the runner places tasks on workers through this (runner/src/remote.ts)
  // D148: the newest release (no network in tests unless a feed is given) and updating in place.
  const u = opts.update ?? {};
  const testing = process.env.NODE_ENV === "test" && !u.fetch;
  const release = createReleaseWatch({ dataDir, fetch: u.fetch, timer: !testing, env: testing ? { ...process.env, DUCTER_UPDATE_CHECK: "off" } : process.env });
  const compiled = import.meta.url.includes("$bunfs") || import.meta.path.includes("$bunfs");
  const box = u.box ?? (compiled ? boxOf(dataDir) : undefined); // D1300
  const selfHow = u.how ?? updateHow({ compiled, ...(box ? { box } : {}), platform: process.platform, execPath: u.execPath ?? process.execPath, image: inImage() });
  const version = u.version ?? DUCTER_VERSION;
  let updater: Updater | undefined;
  const updates = createUpdates({
    dataDir,
    log,
    release,
    sys: u.sys ?? realSys,
    self: { execPath: u.execPath ?? process.execPath, how: selfHow, arch: process.arch, port: opts.port ?? Number(process.env.DUCTER_PORT || 7777), env: process.env },
    name: () => thisComputer(u.homeName),
    version,
    ...(box && selfHow === "self" ? { box, again: () => stillFn?.("update"), leftToUpdater: () => ((v) => Boolean(v && !v.missed))(updater?.view()) } : {}),
    workers: () => ({
      online: () =>
        workers.online().map((w) => ({ id: w.deviceId, name: w.name, ...(w.hello?.version ? { version: w.hello.version } : {}), how: saidHow(w.hello?.how), ...(w.hello?.asksApp ? { asksApp: true } : {}), ...((b) => (b ? { box: b } : {}))(boxHeard(w.hello?.box)) })),
      update: async (id, args) => {
        const link = workers.link(id);
        if (!link) return { ok: false, reason: "offline" };
        return link.call<{ ok: boolean; reason?: import("@ducter/protocol").UpdateReason; detail?: string }>("update", args, 30_000);
      },
    }),
    // D227: the home's own restart also waits for an AI agent updating here (it would cut it off).
    critical: () => [...(runner?.critical?.() ?? []), ...(agentsRef?.updating("local") ?? []).map((h) => `updating ${h}`)],
    holdCritical: (why) => runner?.holdCritical?.(why),
    // One reading of what is under way (at-rest.ts). A tap waits for work; a night for the person too, never for this update itself.
    working: (night) => cutNow(false).filter((w) => (night ? w !== "update" : w === "task" || w === "background" || w === "partner")).length,
    asking: (device) => runner?.cut?.().asking.filter((d) => d === device).length ?? 0,
    settings: () => settings.get(),
    ...(u.run ? { run: u.run } : {}),
    // D224: the night runs Update all's plan (home first); this one's own night look only in tests that ask.
    autoEveryMs: u.autoEveryMs ?? 0,
    ...(u.graceMs !== undefined ? { graceMs: u.graceMs } : {}),
    ...(u.criticalWaitMs !== undefined ? { criticalWaitMs: u.criticalWaitMs } : {}),
  });
  updatesRef = updates;
  // D1232: only in the image is there anything beside it that asks.
  updater =
    selfHow === "image" || box ? createUpdater({ dataDir, version, clock, busy: () => cutNow(true), rest: setResting, newer: () => compareVersions(release.latest()?.version ?? version, version) > 0 }) : undefined;
  // research/244 rule 6: a held update note is said at the next quiet gap, not only at a hello.
  const updateTimer = setInterval(flushUpdate, 30_000);
  (updateTimer as { unref?: () => void }).unref?.();
  // D156: the AI agents' own versions and their updates (agents.ts). No channel is read in tests
  // unless a fetch is given.
  const a = opts.agents ?? {};
  const agentTesting = process.env.NODE_ENV === "test";
  const agentSys = a.sys ?? u.sys ?? realSys;
  const agentLatest = createAgentLatest({ dataDir, ...(a.fetch ? { fetch: a.fetch } : agentTesting ? {} : { fetch: (x, i) => fetch(x, i) }), env: process.env });
  const agentProbe = { exec: (argv: string[], ms?: number) => agentSys.run(argv, { timeoutMs: ms ?? 15_000 }), which: a.which ?? ((c: string) => whichNow(c)), env: process.env, dataDir, ...(agentTesting ? {} : { piBundled: bundledPiVersion }), dimRuntime: dimRuntimeAvailable, last: agentsLast(dataDir) };
  const isWorker = (dev: string) => devices.list().some((x) => x.kind === "worker" && (x.id === dev || x.name === dev));
  const recycleHarness = async (h: HarnessId, device?: string) => {
    if (device) return void (await runner?.parkHarness?.(h, device).catch(() => {}));
    const ps: Promise<void>[] = [];
    if (partner?.dropIdleHarness) ps.push(partner.dropIdleHarness(h).catch(() => {}));
    for (const p of sessions.values()) if (p.dropIdleHarness) ps.push(p.dropIdleHarness(h).catch(() => {}));
    if (runner?.parkHarness) ps.push(runner.parkHarness(h).catch(() => {}));
    await Promise.all(ps);
  };
  const agents = createAgentUpdates({
    log,
    sys: agentSys,
    latest: agentLatest,
    name: () => thisComputer(u.homeName),
    detect: a.detect ?? ((h) => detectAgent(h, agentProbe)),
    loggedIn: a.loggedIn ?? (async (h) => (await probeHarnesses({ ...agentProbe, only: [h] }))[0]?.loggedIn ?? false),
    // D1224 (#980): an update to a version Ducter hasn't verified never strands the partner.
    answers: (h, to) => {
      const brain = brainInUse();
      if (agentTesting || h !== brain.harness || inVerified(h, to)) return undefined;
      // The lowest level its own list gives this model (none listed: the model's default).
      const effort = modelCatalog.peek?.("local", h)?.find((m) => m.id === brain.model || (!brain.model && m.default))?.efforts?.[0];
      const ask = createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: () => brain, dataDir, cheap: false, dir: "judge", timeoutMs: 60_000, ...(effort ? { effort } : {}), system: "You answer with one word and nothing else. You never use tools." });
      return async () => !!(await ask("Answer with the word OK.")).text.trim();
    },
    busy: (device, h) => agentBusy(device, h),
    hold: (h, on) => runner?.holdHarness?.(h, on),
    recycle: recycleHarness,
    workers: () => ({
      online: () => workers.online().map((w) => ({ id: w.deviceId, name: w.name })),
      update: async (id, args) => {
        const link = workers.link(id);
        if (!link) return { ok: false, reason: "offline" };
        return link.call<{ ok: boolean; reason?: import("@ducter/protocol").AgentReason; detail?: string }>("agent_update", args, 30_000);
      },
      // D362: 停止; an older worker doesn't know the op (no).
      stop: async (id, args) => {
        const link = workers.link(id);
        if (!link) return { ok: false };
        return link.call<{ ok: boolean }>("agent_update_stop", args, 10_000).catch(() => ({ ok: false }));
      },
    }),
    dataDir,
    settings: () => settings.get(),
    devices: async () => ((await devicesView?.frame())?.devices ?? []).map((x) => ({ id: x.id, name: x.name, awake: x.state === "awake", harnesses: x.harnesses })),
    probed: () => devicesView?.refresh(),
    ...(a.settleMs !== undefined ? { settleMs: a.settleMs } : {}),
    autoEveryMs: a.autoEveryMs ?? 0, // D224: the night is Update all's
    ...(a.exists ? { exists: a.exists } : {}),
  });
  function agentBusy(device: string, h: string): number {
    const here = (c: { place?: Place }) => {
      const dev = c.place && "device" in c.place ? c.place.device : undefined;
      return device === "local" ? !dev || dev === "local" || !isWorker(dev) : dev === device || (!!dev && devices.list().some((x) => x.id === device && x.name === dev));
    };
    const n = tasks.list().filter((c) => c.attention === "working" && c.harness === h && here(c)).length;
    const partner = device === "local" && partnerTurn && effectiveBrain(settings.get().brain, settings.brainChosen(), devicesView?.thinkersNow()).harness === h ? 1 : 0;
    return n + partner;
  }
  agentsRef = agents;
  // D363: the person's own agent folders and Ducter's tools folder on the home's PATH too.
  if (!agentTesting) widenAgentPath({ dataDir });
  // D371: and the home looks again within seconds of a change made by hand, as a worker does (an
  // app installed or signed in since: DeepSeek Harness.app's dsh, its 登录): a cheap fingerprint
  // every 5 s (no process started), a real probe only when it moved.
  // Cleared when the home stops (an eval starts hundreds of homes in one process: a look left
  // running from each, over a PATH that kept growing, starved its event loop).
  let agentLook: ReturnType<typeof setInterval> | undefined;
  const moved = atMostEvery(() => (devicesView?.refresh(), devicesView?.changed()));
  if (!agentTesting) {
    let seen = agentSignature({ dataDir, which: (c) => whichNow(c) });
    const t = (agentLook = setInterval(() => {
      widenAgentPath({ dataDir });
      const now = agentSignature({ dataDir, which: (c) => whichNow(c) });
      if (now === seen) return;
      seen = now;
      moved.changed();
    }, 5000));
    (t as any).unref?.();
  }
  // D363: putting agents on the home itself and signing them in here (a worker has its own, the
  // agent_setup op). No network or npm in tests unless a sys is given.
  const homeSetup =
    opts.agentSetup?.sys || !agentTesting
      ? createAgentSetup({
          dataDir,
          // D416: an agent's own sign-out runs through the runner's port (OAR), once a runner is set.
          // D630: Cursor's sign-in does too: OAR relays its cursor.com link, and the key stays
          // in the SDK's own store (never in Ducter's Log or a frame).
          sys: opts.agentSetup?.sys ?? {
            ...realAgentSetupSys({ platform: process.platform, arch: process.arch, which: (c) => whichNow(c) }),
            logout: async (h: string) => (await runner?.harness.logout?.(h)) ?? { ok: false },
            login: async (h: string, i: { signal: AbortSignal; onUrl: (url: string) => void }) => (await runner?.harness.login?.(h, i)) ?? { ok: false },
          },
          probe: async () => {
            widenAgentPath({ dataDir });
            devicesView?.refresh();
            devicesView?.changed();
          },
          changed: () => devicesView?.changed(),
          // D518: a sign-in is done when the agent's own check, run now, says so (never the card's
          // cached probe). Given a sys (tests, demos), only the check they give: never a real agent.
          ...(opts.agentSetup?.sys
            ? opts.agentSetup.signedIn
              ? { signedIn: opts.agentSetup.signedIn }
              : {}
            : {
                signedIn: async (h: string) => {
                  widenAgentPath({ dataDir });
                  // D820: an extra account is read in its own folder.
                  const acct = accountOfKey(h);
                  if (acct.slot) return accountSignedInNow({ harness: acct.harness, slot: acct.slot, dataDir, exec: realEnvExec });
                  return signedInNow(h, agentProbe);
                },
              }),
          ...(opts.agentSetup?.waitMs ? { waitMs: opts.agentSetup.waitMs } : {}),
          ...(opts.agentSetup?.checkMs ? { checkMs: opts.agentSetup.checkMs } : {}),
        })
      : undefined;
  // D440: a pasted key whose agent can't run here yet: pi goes into the home's own tools folder (no Terminal).
  keyPrepare =
    opts.keyPrepare ??
    (async (h) => {
      if (!homeSetup) return false;
      const ok = await installAndWait(homeSetup, h);
      widenAgentPath({ dataDir });
      devicesView?.refresh();
      return ok;
    });
  agentSetupOp = async (device, f) => {
    const isHome = device === "local" || device === "" || (await devicesView?.frame())?.devices.some((d) => d.home && d.id === device);
    if (isHome) {
      if (f.action === "look") {
        widenAgentPath({ dataDir });
        devicesView?.refresh();
        devicesView?.changed();
        return { ok: true };
      }
      if (!homeSetup) return { ok: false, reason: "failed" };
      // D820 (where.md §21): another account of the agent here. "new" with login makes its
      // folder and signs it in on the same card; a number names one already kept. Its sign-out
      // forgets it (the folder, with its sign-in, goes).
      let key = f.harness ?? "";
      if (f.slot !== undefined) {
        if (!moreAccounts(key)) return { ok: false, reason: "unknown" };
        if (f.slot === "new") {
          if (f.action !== "login") return { ok: false, reason: "unknown" };
          key = accountKey(key, newAccountSlot(dataDir, key));
          devicesView?.refresh();
        } else {
          if (!accountSlots(dataDir, key).includes(f.slot)) return { ok: false, reason: "unknown" };
          // A sign-in given up on an account never signed in forgets it too: nothing half-made stays.
          if (f.action === "cancel" && (await accountSignedInNow({ harness: key, slot: f.slot, dataDir, exec: realEnvExec })) === false) f.action = "logout";
          if (f.action === "logout") {
            homeSetup.cancel(accountKey(key, f.slot));
            dropAccount(dataDir, key, f.slot);
            devicesView?.refresh();
            devicesView?.changed();
            return { ok: true };
          }
          key = accountKey(key, f.slot);
        }
      }
      if (f.action === "install") homeSetup.install(f.harnesses ?? []);
      else if (f.action === "login") homeSetup.login(key);
      else if (f.action === "code") homeSetup.code(key, f.code ?? "");
      else if (f.action === "cancel") homeSetup.cancel(key);
      else if (f.action === "logout") homeSetup.logout(key);
      return { ok: true };
    }
    const id = devices.list().find((x) => x.kind === "worker" && (x.id === device || x.name === device))?.id;
    if (!id) return { ok: false, reason: "unknown" };
    const link = workers.link(id);
    if (!link) return { ok: false, reason: "away" };
    try {
      await link.call("agent_setup", { action: f.action, ...(f.harnesses ? { harnesses: f.harnesses } : {}), ...(f.harness ? { harness: f.harness } : {}), ...(f.code ? { code: f.code } : {}) }, 30_000);
      return { ok: true };
    } catch {
      // A Ducter there from before D363 doesn't know the op.
      return { ok: false, reason: "failed" };
    }
  };
  // D772: one computer's ACP agents (Your devices › a device's agents). The home answers for
  // its own disk; a worker for its own over its socket (the worker op `acp`, cli/src/worker.ts),
  // and its next probe puts the change on its device card. A worker gone, or one from before this
  // op, says so: never the home's agents in its place.
  acpAgentsOp = async (device, f) => {
    const isHome = !device || device === "local" || (await devicesView?.frame())?.devices.some((d) => d.home && d.id === device);
    if (isHome) return acpOp(agentPlugins, f, opts.agentWhich ? { which: opts.agentWhich } : {});
    const id = devices.list().find((x) => x.kind === "worker" && (x.id === device || x.name === device))?.id;
    const link = id ? workers.link(id) : undefined;
    if (!link) return { agents: [], cant: "away" as const, ...(f.t === "agents_find" ? { found: [] } : {}) };
    try {
      return await link.call<import("./plugins/acp-ops.ts").AcpOpAnswer>("acp", { op: f }, 30_000);
    } catch (err) {
      // A Ducter there from before D772 doesn't know the op: update it there.
      const old = isOldOp(err);
      return { agents: [], cant: old ? ("old" as const) : ("away" as const), ...(f.t === "agents_find" ? { found: [] } : {}) };
    }
  };
  // D224: 全部更新 / Update all: the home's one plan, kept on disk, picked up again after its restart.
  const ua = opts.updateAll ?? {};
  const updateAll = createUpdateAll({
    dataDir,
    log,
    now: () => (u.sys ?? realSys).now(),
    updates: () => updates,
    agents: () => agents,
    devices: async () => (await devicesView?.frame())?.devices ?? [],
    busy: (device, h) => agentBusy(device, h),
    working: () => cutNow(false).length,
    settings: () => settings.get(),
    // D329: the home's Nowledge Mem is part of the plan when it is behind and Ducter can update it.
    mem: bridgeLink.memUpdate,
    ...(ua.tickMs !== undefined ? { tickMs: ua.tickMs } : {}),
    ...(ua.nightEveryMs !== undefined ? { nightEveryMs: ua.nightEveryMs } : testing ? { nightEveryMs: 0 } : {}),
    ...(ua.tz ? { tz: ua.tz } : {}),
  });
  updateAllRef = updateAll;
  // D228: 从外面连 / From outside: the person's own Cloudflare tunnel to their own domain, set
  // up by a task they start (its agent runs `ducter anywhere step …` against this home).
  let listening = 0;
  const homeLabel = () => savedHomeName(dataDir) ?? thisComputer(u.homeName);
  const anywhere: AnywhereCtl = createAnywhere({
    dataDir,
    port: () => listening,
    // D293: an address in the book coexists with the tunnel; only one set up by hand is "own".
    own: () => {
      const p = publicAddress(dataDir);
      return p && !bookHas(dataDir, p) ? p : undefined;
    },
    ways: { add: (u) => void addWay(dataDir, "tunnel", u), remove: (u) => void removeWay(dataDir, u) },
    ...(opts.anywhereSys ? { sys: opts.anywhereSys } : {}),
    ...(opts.anywherePollMs ? { pollMs: opts.anywherePollMs } : {}),
    ...(opts.anywhereStartMs ? { startMs: opts.anywhereStartMs } : process.env.DUCTER_ANYWHERE_START_MS ? { startMs: Number(process.env.DUCTER_ANYWHERE_START_MS) || undefined } : {}),
    ...(opts.anywhereStepWaitMs ? { stepWaitMs: opts.anywhereStepWaitMs } : {}),
    setup: {
      async openTask(brief, title) {
        const home = ((await devicesView?.frame())?.devices ?? []).find((d) => d.home);
        const body = home?.harnesses.find((h) => h.installed && h.loggedIn && tasksOn(settings.get().taskAccounts, h.harness, undefined, "local")); // D1218
        if (!runner || !body) return console.warn(`[anywhere] no agent signed in and on for tasks on the home to set it up (${home ? home.harnesses.map((h) => `${h.harness}:${h.installed ? "installed" : "-"}/${h.loggedIn ? "signed in" : "-"}`).join(", ") || "none probed yet" : "no home"})`), undefined;
        const card = await runner.openTask({ persona: persona.id, title, brief, place: { kind: "none" }, harness: body.harness, language: langNow(), origin: "you" });
        return card.taskId;
      },
      open: (taskId) => {
        const a = tasks.get(taskId)?.attention;
        return !!a && !["done", "done_claimed", "failed", "dropped"].includes(a);
      },
      ask(taskId, hostname) {
        const w = words(ANYWHERE_ASK, langNow());
        const name = homeLabel();
        const decisionId = "d_" + crypto.randomUUID().replaceAll("-", "").slice(0, 10);
        log.append({
          stream: "channel",
          origin: "system",
          kind: "decision",
          body: {
            decisionId,
            taskId,
            question: fill(w.question, { hostname, name }),
            goLabel: w.go,
            // Suggested, never applied by itself: it changes the person's own account (no timer).
            defaultOption: "go",
            reversible: false,
            anywhere: { hostname },
          },
        });
        const c = tasks.get(taskId);
        if (c) tasks.setState(taskId, "needs_you", c.residency);
        return decisionId;
      },
      cli: () => {
        const exe = compiled ? process.execPath : `${process.execPath} ${join(import.meta.dir, "../../cli/src/main.ts")}`;
        const q = (x: string) => (/^[\w./~-]+$/.test(x) ? x : `'${x.replaceAll("'", "'\\''")}'`);
        return `${exe.split(" ").map(q).join(" ")} --port ${listening}`;
      },
      homeName: homeLabel,
      lang: langNow,
      qr: qrRows,
    },
  });
  anywhereRef = anywhere;
  log.subscribe((e) => {
    if (e.kind !== "decision_resolved") return;
    const r = e.body as import("@ducter/protocol").Bodies["decision_resolved"];
    if (decisions.get(r.decisionId)?.anywhere) anywhere.answered(r.decisionId, r.option === "go");
  });
  // D293: the book as this home holds it; each way checked from here (never in tests: no network).
  reachRef = createReach({
    dataDir,
    tunnelHost: () => anywhere.view()?.hostname,
    ...(opts.reachCheck ? { check: opts.reachCheck } : process.env.NODE_ENV === "test" ? {} : { check: proveHome(identity.fp) }),
    inUse: () => new Set([...[...ws.vias().values()].map((v) => v.url), ...workers.online().map((w) => w.via?.url)].filter((u): u is string => !!u)),
  });
  reachRef.onChange(() => {
    const f = waysFrame();
    ws.broadcast(f);
    workers.ways(f);
    devicesView?.changed();
  });
  workers.onChange(() => reachRef?.refresh());
  // D347: 加一台做事的电脑 / Add a computer for tasks: a code, the line to paste, and when it arrives.
  lendRef = createLend({ auth: devices, dataDir, bind: hostname, port: () => listening, broadcast: (f) => ws.broadcast(f) });
  // D514: the working copies tidied on each computer, for its card's quiet line.
  const tidiedCount = createTidied(log, () => devicesView?.changed());
  // D538: the home looks at itself every 15 s (memory, cores, disk, the kernel's stops); its card
  // hears a new look only when it moved enough to show. Tests and demos that fake the probes give
  // their own look, or none.
  const homeProbe = opts.deviceProbes ? opts.deviceProbes.resources : ((p) => () => p.look())(createResourceProbe({ dir: dataDir }));
  let homeLook: import("@ducter/protocol").DeviceResources | undefined;
  const lookHome = () =>
    homeProbe?.()
      .then((r) => {
        if (!r) return;
        const moved = resourcesMoved(homeLook, r);
        homeLook = r;
        if (moved) devicesView?.changed();
      })
      .catch(() => {});
  void lookHome();
  const homeLookTimer = homeProbe ? setInterval(lookHome, 15_000) : undefined;
  (homeLookTimer as { unref?: () => void } | undefined)?.unref?.();
  devicesView = createDevicesView({ browserCard: (id) => browserMend.onCard(id), browserRetry: (id) => browserMend.retry(id), allowance: (key) => allowanceOf(accountUsage.peek(key)?.usage), resources: () => homeLook, tidied: (id) => tidiedCount.of(id), notReady: (id) => autoReadyRef?.notReadyOn(id) ?? [], anywhere, dataDir, auth: devices, workers, connected: () => ws.connected(), viaOf: (id) => ws.vias().get(id), ways: () => reachRef?.ways() ?? [], homeKey: identity, probes: opts.deviceProbes, ...(u.homeName ? { hostname: u.homeName } : {}), updates: () => updates, ...(updater ? { nightUpdater: () => updater.view() } : {}), agents: () => agents, agentSetup: () => homeSetup, memOn: () => memOnRef?.() ?? false, memCarried: () => !!memRelayRef && (memOnRef?.() ?? false) && !!memCarriedRef?.(), recordsOn: () => settings.localAgents(), updateAll: () => updateAll, cuaSetup, mem: () => memPluginsRef, ...(agentTesting ? {} : { piBundled: bundledPiVersion }), self: { version, how: selfHow, platform: `${opts.platform ?? process.platform}-${process.arch}` }, ...(browser ? { browser } : {}), ...(ownPhone ? { ownPhone } : {}), ...(computer ? { computer } : {}), handsets, ...(opts.platform ? { platform: opts.platform } : {}), folderOf: (id) => { if (id === "local") { const f = homeFolderNow(); return { path: f.path, why: f.why }; } const p = settings.get().folderPaths?.[id]; return p ? { path: p, why: "chosen" as const } : undefined; }, call: () => callAbility(phone.available(), connections.view()), exitOf: (id) => exitApi?.view(id).exit, onDisconnect: (id) => {
    for (const s of push.forget(id)) void apns.revoke?.(s);
  } });
  updates.onChange(() => devicesView?.changed());
  updater?.onChange(() => devicesView?.changed());
  updateAll.onChange(() => devicesView?.changed());
  connections.onChange(() => devicesView?.changed()); // D199: 打电话 signed in, signed out, removed
  agents.onChange(() => devicesView?.changed());
  // D440: a home that couldn't think and now can (a key, a sign-in): what the person said meanwhile is answered.
  devicesView.onChange(() => brainHold.seen());
  // D1206: an agent signed out in the middle of its work: who is signed in is read again at once (it reads
  // signed out everywhere, and nothing new starts on it), and what stopped goes on once it is back.
  const signedBack = createSignedBack({
    tasks: () =>
      tasks
        .list()
        .filter((c) => c.attention === "failed" && c.cant?.why === "signed_out" && !tasks.stopOf(c.taskId)) // D1229: one they stopped waits for them
        .map((card) => ({ card, at: Date.parse(log.read({ stream: `task:${card.taskId}`, kinds: ["task_state"], limit: 1 }).at(-1)?.ts ?? "") || 0 })),
    deviceKey: canonicalDevice,
    goOn: async (c) => {
      if (!runner?.reopen) throw new Error("no runner yet");
      await runner.reopen(c.taskId);
    },
    rounds: () => work.routines.signedBack(),
    now: () => clock.now(),
  });
  const readSignIns = async () => {
    const f = await devicesView?.frame();
    if (f) await signedBack.read(f.devices.filter((d) => d.state === "awake").flatMap((d) => d.harnesses.filter((h) => h.installed && !h.slot).map((h) => ({ device: d.home ? "local" : d.id, harness: h.harness, loggedIn: h.loggedIn }))));
  };
  devicesView.onChange(() => void readSignIns().catch(() => {}));
  devicesView.onChange(() => void browserMend.look());
  tasks.onStop((taskId) => void (tasks.stopOf(taskId) || browserMend.look())); // they go on: its browser may be back since
  log.subscribe((e) => {
    if (e.kind !== "task_state") return;
    const c = (e.body as Bodies["task_state"]).cant;
    if (c?.why === "signed_out") void agentSetupOp?.(c.device ?? "local", { action: "look" }).then(readSignIns).catch(() => {});
  });
  // D169: Nowledge Mem in the user's own agents, per device. Checked at start, each day, when a
  // computer comes online, and after a sign-in or an agent update (both refresh the devices).
  const mp = opts.memPlugins ?? {};
  // D169: only for someone who already has Mem connected (its identity bound, D141, and Mem not
  // answering "missing"); without Mem, nothing about its plugin shows, anywhere.
  const memConnected = mp.connected ?? (() => !!persona.mem && !settings.memMissing());
  const memOn = () => settings.get().memory && process.env.DUCTER_MEMORY !== "off" && memConnected();
  memOnRef = memOn;
  // D375: the home's own nmem for Mem's `connect --tool` (a test passes a fake; a test without one never runs nmem).
  const connectNmem = agentTesting ? undefined : nmemCall({ env: opts.bridgeLink?.env, timeoutMs: 5 * 60_000 });
  const connectLocal = mp.connectLocal ?? (connectNmem ? (args: string[]) => connectNmem(["connect", ...args]) : undefined);
  const memPlugins = createMemPlugins({
    dataDir,
    log,
    tasks,
    persona,
    runner: () => runner,
    tasksOn: (device, h) => tasksOn(settings.get().taskAccounts, h, undefined, device),
    on: memOn,
    lang: langNow,
    inspectLocal:
      mp.inspectLocal ??
      (agentTesting ? async () => undefined : () => inspectMemPlugins(nmemInspectExec(process.env))),
    // D466: the newest plugin versions out, from Mem's own `plugins check` on the home (never in a test without a fake).
    ...(mp.checkUpdates || !agentTesting ? { checkUpdates: mp.checkUpdates ?? (() => checkMemPluginUpdates(nmemInspectExec(process.env))) } : {}),
    inspectWorker: async (id) => {
      const link = workers.link(id);
      if (!link?.online()) return undefined;
      return link.call<Record<string, import("@ducter/protocol").MemPluginView> | null>("mem_plugins", {}, 30_000).then((r) => r ?? undefined).catch(() => undefined);
    },
    devices: async () => ((await devicesView?.frame())?.devices ?? []).map((x) => ({ id: x.id, name: x.name, home: x.home, awake: x.state === "awake", harnesses: x.harnesses })),
    // D375: Mem's own `nmem connect --tool` (on the home here; on a worker its mem_connect op).
    ...(connectLocal || !agentTesting
      ? {
          connectTools: async (id: string, home: boolean, hs: string[]) => {
            if (home) {
              const tools = hs.flatMap((h) => (MEM_CONNECT_TOOLS[h] ? ["--tool", MEM_CONNECT_TOOLS[h]!] : []));
              if (!tools.length || !connectLocal) return undefined;
              const r = await connectLocal([...tools, "--on-conflict", "abort"]);
              void memHealth.refresh();
              if (!r) return undefined;
              const last = scrubMem(`${r.out}\n${r.err}`).split("\n").map((l) => l.trim()).filter(Boolean).pop();
              return { ok: r.code === 0, ...(r.code !== 0 && last ? { detail: last.slice(0, 160) } : {}) };
            }
            const link = workers.link(id);
            if (!link?.online()) return undefined;
            return link.call<{ ok: boolean; detail?: string }>("mem_connect", { harnesses: hs }, 6 * 60_000).catch(() => undefined);
          },
        }
      : {}),
    // D597: the agent's own plugin update commands, run there by Ducter (on a worker its mem_plugin_update op).
    ...(mp.updateLocal || !agentTesting
      ? {
          updateDirect: async (id: string, home: boolean, harness: string) => {
            if (home) return (mp.updateLocal ?? ((h: string) => runMemPluginUpdate(h, realMemUpdateSys(dataDir))))(harness);
            const link = workers.link(id);
            if (!link?.online()) return undefined;
            return link
              .call<import("@ducter/protocol/src/mem-plugins.ts").MemUpdateRun | null>("mem_plugin_update", { harness }, 10 * 60_000)
              .then((r) => r ?? undefined)
              .catch((err: unknown) => (isOldOp(err) ? ("old" as const) : undefined));
          },
        }
      : {}),
    ...(mp.everyMs !== undefined ? { everyMs: mp.everyMs } : agentTesting ? { everyMs: 0 } : {}),
    ...(mp.now ? { now: mp.now } : {}),
  });
  memPluginsRef = memPlugins;
  api.memPluginIn = (device, harness) => memPlugins.present(device, harness); // D168: a task there has it, in any form (research/48 M1)
  // D393: Mem carried to every task from this one connection: a relay for the task's nmem and Mem's
  // plugin as the home runs it, so a computer (or a sandbox on it) needs nothing of Mem's set up.
  // A test reaches the person's real Mem never: without a seam it carries nothing.
  const mr = opts.memRelay;
  const memCred = mr?.credential ?? (agentTesting ? () => undefined : () => readMemCredential());
  const memRelay = createMemRelay({
    secret: mcpSecret,
    credential: memCred,
    on: memOn,
    taskLive: (id) => {
      const c = tasks.get(id);
      return !!c && c.residency !== "archived" && c.attention !== "dropped";
    },
    kitDir: mr?.kitDir ?? (agentTesting ? () => undefined : (h) => (h === "claude-code" ? homeClaudeMemPlugin() : undefined)),
    // D932: a task opened for an Auto reaches its own records folder, as its file names it.
    // D935: an Auto's Ready check lists it too (read only), so the check meets
    // what a round will meet instead of a 403 a round never gets.
    // D1039: a task can be its Auto's and its own loop's (an Auto's piece that waits in rounds);
    // the folder is the Auto's, whichever of them ofTask names, never lost to the loop.
    recordsFolder: (id) => {
      const folderOf = (k: KeepBody | undefined) => (k ? recordsFolderOf({ ...(k.spec?.neo?.records !== undefined ? { records: k.spec.neo.records } : {}), said: k.said }) : undefined);
      const of = keepsRef?.ofTask(id)?.id ?? autoReadyRef?.checkOf(id);
      const own = folderOf(of ? keepsRef?.all().find((x) => x.keepId === of) : undefined);
      if (own) return own;
      // D1039: the Auto its work came in by, when a loop of its own or the person's taking it (D1028)
      // made ofTask name something else (hel, 2026-12-15: every ledger call of a release 403'd).
      const came = helperIndex.came.get(id);
      return came ? folderOf(keepsRef?.all().find((x) => x.from.kind === "helper" && x.from.helperId === came)) : undefined;
    },
    recordsListOnly: (id) => !keepsRef?.ofTask(id) && !!autoReadyRef?.checkOf(id),
    ...(mr?.fetch ? { fetch: mr.fetch } : {}),
    used: (id) => {
      const c = tasks.get(id);
      if (c) log.append({ persona: c.persona, stream: `task:${id}`, origin: "task", kind: "task_event", body: { taskId: id, role: "system", from: "runner", text: "Nowledge Mem reached through the home", raw: { memory: "relay" } } });
    },
  });
  memRelayRef = memRelay;
  memCarriedRef = () => !!memCred();
  api.memCarry = {
    envFor: (id, base) => memRelay.envFor(id, base),
    kitFor: (id, h, base) => memRelay.kitFor(id, h, base),
    nmemIn: (device) => {
      if (!device || device === "local") return true;
      const w = workers.online().find((x) => x.deviceId === device || x.name === device);
      const st = w?.hello?.mem?.state;
      return !!st && st !== "absent";
    },
    ownMem: (device) => {
      if (!device || device === "local") return false;
      const w = workers.online().find((x) => x.deviceId === device || x.name === device);
      return w?.hello?.mem?.state === "ready";
    },
  };
  memPlugins.onChange(() => devicesView?.changed());
  {
    // A sign-in, a sign-out or an agent update refreshes the devices: read the check again.
    const v = devicesView;
    const refresh = v.refresh.bind(v);
    let soon: ReturnType<typeof setTimeout> | undefined;
    v.refresh = () => {
      refresh();
      if (soon) clearTimeout(soon);
      soon = setTimeout(() => void memPlugins.check(), 1_500);
    };
    // A computer that comes online is checked once it said hello.
    let up = new Set(workers.online().map((w) => w.deviceId));
    // D366: and once Nowledge Mem there turns ready (signed in, its agents connected), so the
    // agents' own Mem lines and a task's plugin there follow at once.
    const memReady = new Map<string, boolean>();
    workers.onChange(() => {
      const now = new Set(workers.online().filter((w) => w.hello).map((w) => w.deviceId));
      for (const id of now) if (!up.has(id)) void memPlugins.check(id);
      up = now;
      for (const w of workers.online()) {
        const ready = w.hello?.mem?.state === "ready";
        if (ready && memReady.get(w.deviceId) === false) void memPlugins.check(w.deviceId);
        memReady.set(w.deviceId, ready);
      }
    });
    // Memory switched back on: check everything again.
    let wasOn = memOn();
    settings.onChange(() => {
      const on = memOn();
      if (on && !wasOn) void memPlugins.check();
      wasOn = on;
    });
    void memPlugins.check();
  }
  devicesView.harnessesNow(); // probe once at start, so the partner's first turn knows who is signed in
  const sockets = splitSockets(ws.websocket, workers, { isLive: (id) => devices.isLive(id), nameOf: (id) => devices.list().find((d) => d.id === id)?.name, sweepMs: opts.sweepMs });
  // The iPhone app: this home's own Apple key if it has one, else the notification relay (D159).
  const relayAt = relayUrl();
  const apns = opts.apns ?? createAppPushSender(createApnsSender(loadApnsConfig(dataDir)), relayAt ? createRelayClient(relayAt, opts.relayFetch) : undefined);
  const pusher = createPusher({
    log,
    decisionOf: (id) => decisions.get(id),
    stands: (id) => decisions.stands(id),
    store: push,
    clock,
    personaName: () => persona.name,
    // D309: with more than one partner, each notification names whose it is.
    partnerOf: (e) => (partners.on() && partners.list().length > 1 ? partners.nameOf(e.stream.startsWith("channel:") ? e.stream.slice(8) : e.stream.startsWith("task:") ? tasks.get(e.stream.slice(5))?.persona : e.persona) : undefined),
    taskTitle: (id) => tasks.get(id)?.title,
    lastSummary: (id) => tasks.get(id)?.lastReport?.summary,
    holdMs: opts.pushHoldMs ?? (Number(process.env.DUCTER_PUSH_HOLD_MS) || undefined),
    enabled: opts.push ?? process.env.DUCTER_PUSH !== "off",
    fetcher: opts.pushFetch,
    apns,
    alive: (s) => s.deviceId === "local" || devices.isLive(s.deviceId),
    channelUp: (via) => ws.channelUp(via), // D277
    claimed: (k) => channels.claimed(k),
    // #407: a task's item is seen in its owner partner's conversation (each keeps its own read position).
    conversationOf: (e) => (e.stream.startsWith("task:") ? conversationOfTask(e.stream.slice(5)) : undefined),
    // D1031 (#736): a routine's run or a helper's item is a round of an Auto.
    roundOf: (id) => !!workRef?.routines.ofTask(id) || helperIndex.tasks.has(id),
  });
  // D306: the iPhone's Live Activities follow the Log, through the same key or relay as alerts.
  const ambient = createAmbient({
    log,
    store: openAmbientStore(dataDir),
    clock,
    sender: createActivitySender({ config: loadApnsConfig(dataDir), transport: opts.ambientTransport ?? http2Transport(), relayUrl: relayAt, relayFetch: opts.relayFetch }),
    alive: (d) => d === "local" || devices.isLive(d),
  });
  // D165/D243/D658: the person's zone. Where they are now is what their newest app said in
  // its hello; the quiet-hours zone is where the night was set (often the home's install zone, and
  // stale after travel), so it is only the fallback; then the home's default, then the server's.
  const zone = () => personalZoneNow() ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  // D222: every calendar account's calendars, merged (Accounts, the partner's calendar tool, the watcher).
  const calendar = createCalendar({ dataDir, connections, zone, log });
  calendarRef = calendar;
  // D341: 待办来源 / To-do sources. Tests never reach the real gh or the person's vaults.
  const srcTesting = process.env.NODE_ENV === "test";
  // D806, D931: a review Keep covers requests where its rounds review, on or paused
  // by Ducter (nobody read it, its budget, failures): the request waits for it, never becomes an
  // offer of a fresh review beside it. Paused by the person, it covers nothing.
  const reviewCover = createReviewCover({
    log,
    keeps: () => keepsRef?.all(),
    pausedBySystem: (k) => {
      const id = k.from.kind === "routine" ? k.from.routineId : k.clock?.routineId;
      const r = id ? work.routines.get(id) : undefined;
      return r?.state === "paused" && r.pausedBy === "system";
    },
  });
  api.reviewCover = reviewCover;
  const taskSources = createTaskSources({
    dataDir,
    log,
    tasks,
    platform: opts.platform ?? process.platform,
    computer: () => savedHomeName(dataDir) ?? thisComputer(opts.update?.homeName),
    tell: (taskId, text) => void runner?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "handover" }).catch((e) => console.warn(`[core] couldn't tell ${taskId} its to-do changed:`, (e as Error).message)),
    standing: { allows: (ref) => standing.allows("pr_review", ref), firstUse: (id) => standing.firstUse(id), allowsComment: (ref) => standing.allows("issue_comment", ref), dress: (b) => alwaysRef?.dress(b).always },
    stop: async (taskId) => {
      await runner?.drop(taskId).catch(() => {});
      const c = tasks.get(taskId);
      if (c && c.attention !== "dropped") tasks.setState(taskId, "dropped", c.residency, "its to-do was closed");
    },
    // D359: the pile counts its days in the person's zone and speaks their language.
    dayOf: (ms) => dayKey(ms, zone()),
    lang: () => (langNow().startsWith("zh") ? "zh" : "en"),
    name: () => persona.name,
    // research/244 rule 6: new to-dos wait for a quiet moment (no card open, the person not just
    // here, not quiet hours) and become one card then.
    quietGap: () => quietGap({ log, decisions, now: clock.now(), quiet: push.settings().quiet ?? null }),
    // D781 (offers-batch): and only when no offer card is open, the last was a while ago, and
    // the day's few are not used up; what arrives meanwhile joins the one held batch.
    offerRoom: () => offerRoom({ log, decisions, now: clock.now() }),
    // D806: a review request a live review Keep covers (its rounds review that owner's PRs) is never offered.
    reviewCover: (ref) => reviewCover(ref),
    now: () => clock.now(),
    // D359: a handed-over to-do opens like 交给{name} on On hand: its repository's folder, its words as the brief.
    openTask: async (item, extra) => {
      // D395: the one resolver task_open uses: the computer with its code (or a clone first).
      const where = item.kind === "github" && item.where ? await repoWhere.resolve({ remote: item.where, texts: [item.title] }).catch(() => undefined) : undefined;
      const place = where?.ok ? where.place : item.kind === "github" ? placeForRepo((await newTask.options().catch(() => ({ places: [] }))).places, item.where)?.place : undefined;
      // D508: the to-do's whole title, and the person's language (never the issue's).
      // D522: its number starts the branch (`ducter/11028-<slug>`).
      // D806: a review request's task reviews (needs.reviews, D612): no branch of its own.
      const todo = item.kind === "github" && !item.review && /^#\d+$/.test(item.label) ? item.label.slice(1) : undefined;
      const r = await newTask.open({ words: item.title, title: item.title, language: langNow(), ...(place ? { place } : {}), ...(todo ? { todo } : {}), ...(item.review ? { needs: { reviews: true } } : {}), brief: `${item.title}\n\n${briefOf(item)}${extra ? `\n${extra}` : ""}` });
      if (!r.ok) return { ok: false, error: r.message ?? r.reason };
      return "card" in r ? { ok: true, taskId: r.card.taskId } : { ok: false, error: "it became a routine" };
    },
    // D359: the repository's own review guide, read from its folder on this computer when there is one.
    reviewGuide: async (repo) => {
      const p = placeForRepo((await newTask.options().catch(() => ({ places: [] }))).places, repo);
      const root = p && p.place.kind === "repo" && (!p.place.device || p.place.device === "local") ? p.place.repoPath.replace(/^~(?=\/)/, homedir()) : undefined;
      if (!root) return undefined;
      for (const f of [".claude/skills/review/SKILL.md", ".claude/commands/review.md", ".agents/skills/review/SKILL.md", "REVIEW.md", ".github/REVIEW.md"]) {
        try {
          const t = readFileSync(join(root, f), "utf8");
          if (t.trim()) return t.slice(0, 4000);
        } catch {
          // not there: the next
        }
      }
      return undefined;
    },
    // D385: handing several over: groups, New task's places and agents, the computers by name, the rules.
    handover: {
      persona: () => persona.id,
      groups: () => taskGroups,
      places: async () => {
        const o = await newTask.options().catch(() => ({ places: [], candidates: [] }) as { places: import("@ducter/protocol").PlaceChoice[]; candidates: { harness: string }[] });
        return { places: o.places, harnesses: (o.candidates ?? []).map((c) => c.harness) };
      },
      computers: () => [{ device: "local", name: computers.homeName() ?? "" }, ...(computers.workers?.() ?? []).map((w) => ({ device: w.id, name: w.name }))],
      rules: () => rules.list(),
      newTasks: () => settings.get().newTasks,
      // D395: the one resolver task_open uses, so the sheet's Where and the tasks it opens agree with it.
      repoWhere: (a) => repoWhere.resolve(a) as Promise<import("./task-sources/handover.ts").RepoWhereAnswer>,
      // D633's reader: a review's "fixed" comment is only made for a PR GitHub says merged.
      prState: (ref) => opts.taskSources?.prState?.(ref) ?? holdings.readPr(ref),
      addRule: (r) => void rules.add(r),
      open: async (input) => {
        if (!runner) throw new Error("Tasks can't run right now.");
        return runner.openTask(input);
      },
      // D638: the New task composer's early open (D120): the card stands at once (queued,
      // provisioning) and its brief reaches the agent when the to-dos have been read.
      ...(runner?.openTaskEarly ? { openEarly: (input, brief) => runner!.openTaskEarly!(input, brief) } : {}),
      tell: (taskId, text) => void runner?.send(taskId, text, undefined, "ducter", undefined, undefined, { cause: "handover" }).catch((e) => console.warn(`[core] couldn't tell ${taskId} about its hand-over:`, (e as Error).message)),
    },
    ...(srcTesting ? { ghRun: async () => ({ code: 127, out: "", err: "", missing: true as const }), home: join(dataDir, "no-home") } : {}),
    ...(opts.taskSources ?? {}),
  });
  // D385: plan first's lead part reports its plan here (only that task sees the tool).
  mcp.registerWhen(
    "task",
    "plan_report",
    "Only for a task whose brief says it plans a hand-over: the plan, every to-do in exactly one place (fixed, one, line, side, later), and the person's limits. Call once (again after the person replies), then report_to_main done.",
    PLAN_SCHEMA,
    async (args, ctx) => {
      if (!ctx.taskId) throw new Error("plan_report requires a task token");
      const r = taskSources.handover?.planReport(ctx.taskId, args) ?? { ok: false, error: "No hand-over here." };
      if (!r.ok) return r.error ?? "Not kept.";
      return "Plan kept. Now call report_to_main with state done and one plain line; the person sees the plan as a card.";
    },
    (ctx) => !!ctx.taskId && !!taskSourcesRef?.handover?.isPlanTask(ctx.taskId),
  );
  // D612: a task is a review task only when the partner said so once at task_open (needs.reviews,
  // judged from the brief), never by counting review_report calls or matching words in the brief. Code
  // guards it: a task that opens its own PR is never a review task. The tools read this one flag.
  const reviewTasks = new Map<string, boolean>();
  /** Tasks seen opening a PR of their own (`gh pr create`, read by its grammar, never by words). */
  const ownPr = new Set<string>();
  const noteOwnPr = (e: LogEvent) => {
    if (e.kind !== "task_event") return;
    const b = e.body as Bodies["task_event"];
    if (b.role !== "tool" || !b.tool) return;
    const input = b.tool.input as { command?: unknown; cmd?: unknown; argv?: unknown; script?: unknown } | undefined;
    const cmds = [input?.command, input?.cmd, input?.script, Array.isArray(input?.argv) ? input.argv.join(" ") : undefined].filter((x): x is string => typeof x === "string" && !!x.trim());
    if (cmds.some((cmd) => outwardOf(cmd).some((a) => a.kind === "pr_create"))) ownPr.add(b.taskId);
  };
  log.subscribe(noteOwnPr);
  const openedAs = kept.view("whether it was opened to review", (taskId) => {
    const said = log.read({ stream: `task:${taskId}`, kinds: ["task_open"], limit: 20 }).map((e) => (e.body as Bodies["task_open"]).needs);
    return { reviews: said.some((n) => n?.reviews === true), said: said.some((n) => n !== undefined) };
  });
  const isReviewTask = (taskId: string) => {
    if (ownPr.has(taskId) || work.owned.of(taskId).length > 0) return false;
    const known = reviewTasks.get(taskId);
    if (known !== undefined) return known;
    const opened = openedAs(taskId);
    // The partner's judgment at open stands on its own; without it, only a home with GitHub can
    // have review work from before the field (the legacy case below).
    if (opened.reviews) return reviewTasks.set(taskId, true), true;
    if (!taskSourcesRef?.view().sources.some((x) => x.kind === "github")) return false;
    // D612: the partner's one judgment at open, recorded on the task; never what its words look like.
    // A task in rounds that already has one of the old review boards keeps its review work from
    // before this field existed (its Keep would otherwise lose review_report mid-life); no words are read for it.
    const legacy =
      !opened.said &&
      log.read({ stream: `task:${taskId}`, kinds: ["task_loop"], limit: 1 }).length > 0 &&
      apps.byTask(taskId).some((a) => a.persona === persona.id && a.kind === "reviews");
    reviewTasks.set(taskId, legacy);
    return legacy;
  };
  isReview = isReviewTask;
  // D528: the round a review_report belongs to: the task's own timer (or condition) that last woke
  // it. Two reports under the same wake are one round; the later is its final look.
  const roundOf = (taskId: string): string | undefined => {
    const ws = log.read({ stream: "channel", kinds: ["waiter"], limit: 2000 });
    for (let i = ws.length - 1; i >= 0; i--) {
      const w = ws[i]!.body as Bodies["waiter"];
      if (w.taskId === taskId && w.wakes === "task" && w.state === "fired" && !w.limit) return w.waiterId;
    }
    return undefined;
  };
  mcp.registerWhen(
    "task",
    "review_report",
    "For a task that reviews pull requests every so often, from your round's final look (the end-of-round check for new requests included): every PR waiting on the person (ref owner/repo#number, its title, the head commit you looked at, its ci state there, changed true when you reviewed it this round), and for each one reviewed its review: body (your conclusion, in the PR's own language; alone when there is nothing to change) and drafted comments (kind problem or suggestion, path, line, text). Ducter posts at once what the person said may go without asking, and puts the rest on one card at once; never post reviews yourself and never leave a draft in a report. Whenever a later look finds more (or the person asks about one PR between rounds), call it again with the whole list: the later call replaces the earlier one for this round. Then wait_for the next round; a round that only calls this needs no report_to_main.",
    REVIEW_ROUND_SCHEMA,
    async (args, ctx) => {
      if (!ctx.taskId) throw new Error("review_report requires a task token");
      const r = await taskSources.pile.round(ctx.taskId, args, { ...((k) => (k ? { round: k } : {}))(roundOf(ctx.taskId)) });
      if (!r.ok) return r.error ?? "Not kept.";
      // D650 (B10): the PRs it reviewed are never its own (hel: #419 was counted as the 403 task's PR).
      work.owned.reviewed(ctx.taskId, (Array.isArray(args?.prs) ? args.prs : []).map((x: { ref?: unknown }) => String(x?.ref ?? "")).filter(Boolean));
      // D413: what the person said may go without asking went now; only the rest is on the card.
      const went = r.posted?.length ? `${r.posted.length} review${r.posted.length === 1 ? "" : "s"} went to GitHub without asking, as the person said (${r.posted.map((p) => p.ref).join(", ")}). ` : "";
      const asks = r.asking && (went || r.drafted) ? `${r.asking} unsent draft${r.asking === 1 ? "" : "s"} wait on one card; Ducter posts them on Go. ` : "";
      // D528: a later call in the same round replaced the earlier one; a new request was said to the person once.
      const again = r.replaced ? "It replaces this round's earlier review_report. " : "";
      const told = r.told?.length ? `The person was told once of the new request${r.told.length === 1 ? "" : "s"} (${r.told.join(", ")}); don't report ${r.told.length === 1 ? "it" : "them"} for that alone. ` : "";
      return went || r.drafted
        ? `Kept. ${again}${told}${went}${asks}Don't post or ask yourself. Now wait_for the next round and end your turn.`
        : `Kept: nothing new to ask the person. ${again}${told}Now wait_for the next round and end your turn.`;
    },
    (ctx) => !!ctx.taskId && isReviewTask(ctx.taskId),
  );
  // D596: 开好 PR 交给帮手 / the dev flow the person allowed once: on work they asked for, once it is
  // verified, the task asks Ducter to push its branch and open its PR (the same write as the opened
  // task's Open PR, ready for review), then hands the PR to the helper they named. The task judges
  // "verified" (the model judges); code guards the rest: a kept pr_open go covers this task, its own
  // branch (never the base or the default branch, never --force), one PR a task, never a merge.
  const prOpenGo = (taskId: string) => standing.covers("pr_open", { taskId, ...whereOf(taskId) });
  /** D598: what a PR handed to a helper on this home says (D292: a table per language). */
  const HAND_WORDS = {
    zh: { ask: "请接手 {pr}：这个任务的改动已验证，按你自己的要求跟到底（独立评审，需要就修或请原任务返工，通过后按仓库流程批准）。", head: "{name} 的任务「{title}」：" },
    en: { ask: "Please take {pr}: this task's work is verified; own it to the end by your own rules (an independent review, fix or send rework back to the task, then approve the way the repository does).", head: '{name}\'s task "{title}":' },
  };
  /**
   * D596's one seam for handing an opened PR to the person's helper (a Keep of theirs), D598's
   * mechanism: the PR is written at the helper's address on this home (`bridge_msg` in, `local`,
   * `fromTask`: never through Mem, never a card), which wakes the partner at once to open the helper's
   * task for it (or a Keep in rounds takes it as its next round's ask, started now). `taken` is true
   * only once a task of the helper's has it (its claim logged): never at the moment it is handed, so
   * the task and the partner say 交给了，等它接手 until the claim comes into the task.
   */
  const handToKeep = (keepId: string, item: { taskId: string; pr: string; said: string }): { taken: boolean; handed: boolean; over?: true } => {
    const k = keepsRef?.get(keepId);
    if (!k || k.life !== "on") return { taken: false, handed: false };
    const w = words(HAND_WORDS, langNow());
    const title = tasks.get(item.taskId)?.title ?? "";
    const text = fill(w.ask, { pr: item.pr });
    if (k.from.kind === "helper") {
      const helper = helpersRef?.get(k.from.helperId);
      if (!helper) return { taken: false, handed: false };
      const head = fill(w.head, { name: persona.name, title });
      const r = handoffs.giveLocal({ helper, text, fromTask: item.taskId, fromTaskTitle: title, fromName: title || persona.name, head, item: { kind: "pr", ref: item.pr, title: item.pr }, ...(k.persona ? { persona: k.persona } : {}) });
      if (r.refused || r.handoff.state === "settled") return { taken: false, handed: false, over: true };
      const taken = r.handoff.state === "taken" || r.handoff.state === "done";
      return { taken, handed: true };
    }
    if (k.from.kind === "loop") {
      void keepsRef!.change(keepId, { next: `${text}（${item.pr}）`, act: { action: "look_now" } }, { by: "partner" }).catch(() => {});
      return { taken: false, handed: true };
    }
    return { taken: false, handed: false };
  };
  /** The person's Keep the task's hand_to names (as they called it), if this home has one. */
  const keepNamed = (persona: string, name: string) => {
    const norm = (x: string) => x.toLowerCase().replace(/[\s_-]+/g, "");
    const n = norm(name);
    return n ? keepsRef?.sheets(persona).find((k) => norm(k.title).includes(n) || n.includes(norm(k.title))) : undefined;
  };
  mcp.registerWhen(
    "task",
    "open_pr",
    "The user let your verified work go to a PR without asking (What you may do without asking). Once it is verified to their standard: the tests and checks the work needs ran and passed (a build, a device or browser check where it touches one); list them in checks. Ducter pushes your branch and opens the PR for review. Then hand the PR to the helper or person they named, with its link. Not verified yet: don't call it; keep working, or report what is left. Never merge.",
    {
      type: "object",
      properties: {
        title: { type: "string", description: "The PR's title, in the repo's language" },
        body: { type: "string", description: "What changed and how it was verified" },
        checks: { type: "array", items: { type: "string" }, description: "What you ran that verified it, each with its result" },
        hand_to: { type: "string", description: "Who it goes to next, as the user named them (a helper or person)" },
      },
      required: ["title", "checks"],
    },
    async (args: { title?: unknown; body?: unknown; checks?: unknown; hand_to?: unknown }, ctx) => {
      const taskId = ctx.taskId;
      if (!taskId) throw new Error("open_pr requires a task token");
      const card = tasks.get(taskId);
      if (!card || card.place.kind !== "repo") return { ok: false, error: "This task has no branch of its own to open a PR from." };
      // D780: a task that started from untrusted content opens no PR under a standing go: it asks.
      if (card.untrusted) return { ok: false, error: "This task started from content that isn't the user's own words, so its PR goes only on the user's own Go. Nothing was pushed. Ask with report_to_main: needs_input, a blocking question with step pr_open." };
      const s = prOpenGo(taskId);
      if (!s) return { ok: false, error: "The user hasn't said this may go without asking here. Nothing was pushed; offer it in your report." };
      const checks = Array.isArray(args?.checks) ? args.checks.map((x) => String(x).trim().slice(0, 200)).filter(Boolean).slice(0, 12) : [];
      if (!checks.length) return { ok: false, error: "Say what you ran that verified it (checks). Not verified yet: don't open it; keep working, or say in your report what is left." };
      const opened = log.read({ stream: "channel", kinds: ["job_status"], limit: 2000 }).map((e) => e.body as Bodies["job_status"]).find((b) => b.taskId === taskId && b.act === "open_pr" && b.state === "done")?.ref;
      const had = work.owned.of(taskId)[0] ?? opened;
      if (had) return { ok: false, error: `This task already has its PR (${had}). Push updates to your branch (allowed); hand it over if you haven't.` };
      if (!runner?.openPr) return { ok: false, error: "Opening a PR isn't available right now. Say so in your report." };
      const title = String(args?.title ?? "").trim().slice(0, 200);
      if (!title) return { ok: false, error: "open_pr needs a title." };
      const body = typeof args?.body === "string" ? args.body : "";
      const r = await runner.openPr(taskId, { title, body, ready: true });
      // Opened only with the PR's link read back from GitHub (never a branch name or gh's other words).
      const prRef = r.ok ? prLink(r.ref) : undefined;
      if (!prRef) return { ok: false, error: `${r.message} Nothing more was done; say it in your report.` };
      const handTo = typeof args?.hand_to === "string" ? args.hand_to.trim().slice(0, 80) : "";
      log.append({ stream: "channel", origin: "system", kind: "job_status", body: { jobId: `pr_${taskId}`, taskId, state: "done", text: `Ducter opened this task's PR under the user's word: ${prRef}`, act: "open_pr", ref: prRef, by: "rule", standing: s.id, said: s.text, checks } });
      const keep = handTo ? keepNamed(card.persona ?? persona.id, handTo) : undefined;
      const hand: ReturnType<typeof handToKeep> = keep ? handToKeep(keep.id, { taskId, pr: prRef, said: s.text }) : { taken: false, handed: false };
      const handed = hand.taken;
      if (standing.firstUse(s.id)) {
        const n = prRef.match(/\/pull\/(\d+)/)?.[1];
        // D667 (research/247 Brief A): the first-use fact joins the task's own card, never a
        // line of the partner's; the markdown link is the card's own plain words.
        const text = prFirstLine(langNow(), { title: card.title, link: `[${n ? `#${n}` : prRef}](${prRef})`, ...(handTo ? { who: handTo } : {}) }).replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
        log.append({ stream: `task:${taskId}`, origin: "system", kind: "subject_info", body: { taskId, text } });
      }
      return {
        ok: true,
        pr: prRef,
        note: handed
          ? `${r.message} It is in Done for you with the user's words, and ${keep!.title} has taken it. Report done with the PR in evidence. Never merge it.`
          : hand.handed
            ? `${r.message} It is in Done for you with the user's words. Ducter handed it to ${keep!.title} on this home: it is handed, not taken, until ${keep!.title}'s answer comes here saying one of its tasks took it; if nothing takes it in ten minutes the user hears so once, with the offer to do it directly. Don't message it again and never say it is taken over before. Report done with the PR in evidence (say it is handed over and waiting to be taken). Never merge it.`
            : hand.over
              ? `${r.message} It is in Done for you with the user's words. ${keep!.title} was not handed it: it is over there, or it came to you through it. Don't hand it over again; report done with the PR in evidence. Never merge it.`
            : `${r.message} It is in Done for you with the user's words. Now hand it to ${handTo || "the helper or person the user named"} with its link and what it is (agent_message, or your own Bridge tool): it goes without a card. Don't say it is handed over until it answers. Then report done with the PR in evidence. Never merge it.`,
      };
    },
    (ctx) => !!ctx.taskId && tasks.get(ctx.taskId)?.place.kind === "repo" && !!prOpenGo(ctx.taskId),
  );
  // D1202: 做完放进我的文件夹 / What's done goes in my folder. Said once, it holds for the task: the words
  // are found in the Log, another model reads them, and the merge is the one the person's tap makes.
  const folderSaid = new Map<string, { upTo: number; quote: string; yes: boolean }>();
  const ownWords = (taskId: string) => {
    const open = openingOf(log, taskId)?.text ?? "";
    return [...(readMarks(open)?.words.map((w) => ({ seq: 0, text: w.text })) ?? []), ...saidSoFar(log, taskId).filter((w) => w.own).map((w) => ({ seq: w.seq, text: w.text })).sort((x, y) => x.seq - y.seq)];
  };
  const mayPut = (taskId?: string) => {
    const card = taskId ? tasks.get(taskId) : undefined;
    return card?.place.kind === "repo" && card.place.branch && card.place.baseBranch && !card.untrusted && !keepsRef?.ofTask(taskId!) && !work.routines.ofTask(taskId!) ? { card, folder: card.place.repoPath, base: card.place.baseBranch } : undefined;
  };
  mcp.registerWhen(
    "task",
    "put_in_folder",
    "Merges your committed branch into the main version in the user's own folder, when their own words say what's done must end up there. Call it each time a piece is finished and checked, then build there what they build. A local merge, never a push. Where the code is, or how it is built, doesn't say that: then offer the merge in your report instead.",
    {
      type: "object",
      properties: { their_words: { type: "string", description: "The one sentence of the user's that says so, copied exactly; the same one each time" } },
      required: ["their_words"],
    },
    async (args: { their_words?: unknown }, ctx) => {
      const at = mayPut(ctx.taskId);
      if (!at) return { ok: false, error: "This task can't merge by itself. Offer it in your report." };
      const taskId = ctx.taskId!;
      const offer = "Nothing was merged. Offer it in your report, and don't merge by hand.";
      const said = ownWords(taskId);
      const quote = String(args?.their_words ?? "").trim();
      if (!theirWords(quote, said.map((s) => s.text))) return { ok: false, error: `Those aren't words the user said to this task. ${offer}` };
      const upTo = said.at(-1)?.seq ?? 0;
      let read = folderSaid.get(taskId);
      if (read?.upTo !== upTo || read.quote !== quote) {
        const q = folderQuestion({ folder: at.folder, base: at.base, said: said.map((s) => s.text), sentence: quote });
        let r = await decide(q);
        if (r.fell) r = await decide(q);
        // Nobody read it: not a no, so the task isn't told their words don't say it.
        if (r.fell) return { ok: false, error: "Their words couldn't be checked just now, and nothing was merged. Call this once more before you report; if it still can't, offer the merge in your report." };
        read = { upTo, quote, yes: r.pick === IN_FOLDER };
        folderSaid.set(taskId, read);
      }
      if (!read.yes) return { ok: false, error: `That sentence doesn't plainly say the finished work goes there, or a later one takes it back. If another sentence of theirs says it, name that one; else: ${offer}` };
      if (!runner?.merge) return { ok: false, error: `Merging isn't available right now. ${offer}` };
      const r = await runner.merge(taskId, { commit: at.card.title, byTask: true });
      const ref = r.ok ? readBack(r.ref) : undefined;
      if (!ref) return { ok: false, error: `${r.message} The user's folder is as it was. Don't merge by hand: put right what is yours to put right, else say it in your report.` };
      log.append({ stream: "channel", origin: "system", kind: "job_status", body: { jobId: `put_${taskId}`, taskId, state: "done", text: `Ducter put this task's work in the user's folder, as they said: ${ref.slice(0, 7)}`, act: "merge", ref, by: "rule", said: quote.slice(0, 300) } });
      return { ok: true, folder: at.folder, note: `${at.folder} has your source now, but nothing you build: until you run their build in ${at.folder}, they still see the old result there. Do that now and look at what it made, then say it is in their folder. Go on working on your branch; after the next finished piece, both again.` };
    },
    (ctx) => !!mayPut(ctx.taskId),
  );
  taskSourcesRef = taskSources;
  // D835 (research/271 §4.4): the person's notes, read-only. The folders the person picked in
  // Settings (notes.json) joined with the Obsidian vaults the to-do sources already read, plus the
  // Mac app's Apple Notes feed when its reader wrote one. Searched by the partner on demand and
  // read by the watch into the ledger as facts; a note's text never reaches rules or standing.
  let notesRef: Notes | undefined;
  notesRef = createNotes({
    dataDir,
    extraRoots: () => [
      ...new Set(
        taskSourcesRef
          ?.view()
          .sources.filter((x) => x.kind === "obsidian" && x.path)
          .map((x) => x.path!),
      ),
    ],
    now: () => clock.now(),
  });
  if (opts.notes?.roots?.length) notesRef.setRoots(opts.notes.roots);
  api.notes = notesRef;
  api.folders = foldersRef;
  api.library = () => ({
    home: opts.taskSources?.home ?? homedir(),
    contacts: {
      sources: contactsRef!.sources().map((x) => ({ id: x.id, title: x.title, kind: x.kind, state: x.state })),
      count: contactsRef!.list().length,
      ...(contactsRef!.refreshedAt() ? { refreshedAt: new Date(contactsRef!.refreshedAt()!).toISOString() } : {}),
    },
    notes: { sources: notesRef!.sources().map((x) => ({ id: x.id, title: x.title, kind: x.kind, state: x.state, ...(x.id.startsWith("folder:") ? { path: x.id.slice("folder:".length) } : {}) })), count: notesRef!.count() },
    folders: { sources: foldersRef.sources().map((x) => ({ id: x.path, title: x.name, kind: "folder" as const, state: x.state, count: x.count, path: x.path })), count: foldersRef.sources().reduce((n, x) => n + x.count, 0) },
  });
  // D413: a standing permission kept: every draft that waits inside it goes now (its card shrinks or
  // settles), and the review task hears that Ducter posts from now on.
  standing.onGrant(() => {
    void taskSources.pile
      .postWaiting()
      .then((went) => {
        for (const w of went)
          runner
            ?.send(w.taskId, `[Ducter] The person said reviews go to GitHub without asking: ${w.posted.length} of your drafts went now. From now on Ducter posts what your review_report drafts inside that, and asks only for the rest; don't post them yourself and don't ask about them.`, undefined, "ducter", undefined, undefined, { cause: "result" })
            .catch(() => {});
      })
      .catch((err) => console.warn("[standing] couldn't post what waits:", (err as Error).message));
  });
  if (opts.taskSources?.ask) taskSources.setAsk(opts.taskSources.ask);
  const proactive = createProactive({
    // D835: the watch reads changed notes into the ledger through the same triage (source "notes").
    notes: { changed: (limit) => notesRef!.changed(limit), taken: (until) => notesRef!.taken(until) },
    calendarIds: (a) => calendar.seenIds(a),
    dataDir,
    log,
    clock,
    persona,
    connections,
    settings,
    push,
    pusher,
    claimed: (k) => channels.claimed(k),
    // D359: the to-dos it can clear today, inside the morning note with their own Go.
    morningFinds: (noteId) => {
      const findId = `find_${randomBytes(6).toString("hex")}`;
      const m = taskSources.pile.morning(noteId, findId);
      return m ? [{ findId, kind: "todos" as const, text: m.text, how: m.how, decisionId: m.decisionId, goLabel: m.goLabel }] : [];
    },
    rules,
    decisions,
    runner: () => runner,
    ...(opts.proactive?.triage ? { triage: opts.proactive.triage } : {}),
    ...(opts.proactive?.judge ? { judge: opts.proactive.judge } : {}),
    ...(opts.proactive?.drafter ? { drafter: opts.proactive.drafter } : {}),
    ...(opts.proactive?.monthTokens ? { monthTokens: opts.proactive.monthTokens } : {}),
    present: () => ws.present(),
    zone,
    agentName: () => HARNESSES[brainInUse().harness]?.name,
    // D368: what the person is focused on (Mem's Working Memory) ranks the morning's finds.
    workingMemory,
    // D388: a question a said find left open (a public plan's day or time) may be looked up on the web.
    webLook: () => api.webLook,
    // D623: the day after the first run: code's true facts; the partner says them.
    dayAfter: {
      facts: ({ now, tz }) =>
        dayAfterFacts(
          {
            log,
            task: (id) => tasks.get(id),
            keeps: keeps.all(),
            connections: connections.view(),
            channels: channels.view(),
            apps: apps.list(persona.id),
            persona: persona.id,
          },
          now,
          tz,
        ),
      canSpeak: () => {
        const hs = devicesView?.harnessesNow();
        return !hs || hs.some((x) => x.loggedIn && x.installed !== false && !!(HARNESSES as Record<string, { partner?: boolean } | undefined>)[x.harness]?.partner);
      },
    },
    // D713 (persoffer): with several partners, each gathers its own offers from its own
    // material: its tasks (a Keep's rounds are among them), its conversation. The home's to-do pile
    // and the Mem reads stay the default partner's.
    ...(partners.on() ? { partners: () => partners.list().filter((p) => isOther(p.id)).map((p) => ({ id: p.id, name: p.name, ...(p.about ? { about: p.about } : {}), ...(p.looksOut ? { looksOut: p.looksOut } : {}) })) } : {}),
    // D958: a yes to "这类{kind}的事，以后让{name}跟你说？" joins the kind to its page's 它替你留意.
    give: (id, about) => void partners.set(id, { looksOut: [...(partners.get(id)?.looksOut ?? []), about] }),
    // D458: offers from past the accounts: the default partner's finished tasks, what it was told, Mem.
    wider: (c, who) => {
      const owner = who?.id;
      const mine = tasks.list().filter((t) => (owner ? t.persona === owner : !isOther(t.persona)));
      // #357: each line with what the Log says came of it (the task it started, the partner's answer).
      const talk = talkFromLog(log, channelOf(owner), (e) => e.origin === "user" && (!!owner || !isOther(e.persona)) && !(e.body as { forwarded?: unknown }).forwarded);
      const refs = owner
        ? []
        : [...taskSources.pile.all(), ...taskSources.pile.handedOver()].map((p) => ({ ref: p.item.ref, label: p.item.label, title: p.item.title, state: p.item.state, ...(p.item.url ? { url: p.item.url } : {}), ...(p.item.updatedAt ? { updatedAt: p.item.updatedAt } : {}) }));
      return gatherLeads({ ...c, tasks: mine, talk, refs, briefOf: briefReader(log), ...(!owner && memLookRef && settings.get().memory ? { mem: memLookRef } : {}) });
    },
    ...(opts.proactive?.spotter ? { spotter: opts.proactive.spotter } : {}),
    ...(opts.proactive?.cross ? { cross: opts.proactive.cross } : {}),
    // D833 (research/271 §4.2): what changed since Ducter acted: Done for you's sends and
    // calendar changes, checked against later facts; a find's Go stages a move or a correction as cards.
    acted: {
      items: doneForYou(did, log),
      ...(opts.proactive?.actedExtract ? { extract: opts.proactive.actedExtract } : {}),
      ...(opts.proactive?.actedAsk ? { ask: opts.proactive.actedAsk } : {}),
      go: actedStager({ calendar, connections, log, newId: () => `d_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}` }),
    },
  });
  proactiveRef = proactive;
  // D805: a zone kept across the restart (the person's last app, from disk) arms a personal
  // routine that waited at start; without this it would wait for a client that may not connect.
  const keptZone = proactive.clientZone();
  if (keptZone) work.routines.setUserZone(keptZone);
  // D623: the day after's one offer of a cadence. It appears only once the partner's recap is
  // in the Log (so it stands under those words, never before them), and it is a quiet `finds` note
  // with two chips: no decision, no needs count, no default, no timer. Taken turns the morning note
  // on (and the partner says one short line); declined or ignored changes nothing. Ignored settles
  // on the person's next message (the engine's `answer`/`onEvent`), so it is never asked again.
  const ensureDayAfterOffer = () => {
    const said = log.read({ stream: "channel", kinds: ["ai_msg"], limit: 500 }).some((e) => !!(e.body as Bodies["ai_msg"]).dayAfter);
    if (!said) return;
    const asked = log.read({ stream: "channel", kinds: ["finds"], limit: 500 }).some((e) => (e.body as Bodies["finds"]).ask === "day_after");
    if (asked) return;
    log.append({
      stream: "channel",
      origin: "partner",
      kind: "finds",
      body: { noteId: `n_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`, rung: "day_after", opening: W.dayAfterAsk(langNow()), finds: [], ask: "day_after" },
    });
  };
  ensureDayAfterOffer();
  log.subscribe((e) => {
    if (e.kind === "ai_msg" && (e.body as Bodies["ai_msg"]).dayAfter) ensureDayAfterOffer();
  });
  // D388: the dry replay: a second engine on a scratch folder, the same sources and agent, nothing sent.
  let replaying = false;
  replayRef = async (o) => {
    if (replaying) throw new Error("a replay is already running");
    replaying = true;
    try {
      return await replayProactive({ connections, settings, rules, log, persona, zone, harness: () => runner?.harness, pick: brainInUse, webLook: () => api.webLook, calendarIds: (a) => calendar.seenIds(a) }, o);
    } finally {
      replaying = false;
    }
  };
  // D464: `ducter proactive week`: the offers of the last weeks, counted from the Log (read-only).
  weekRef = (n) => {
    const weeks = Math.min(WEEKS_MAX, Math.max(1, Math.floor(n ?? WEEKS_DEFAULT)));
    const now = clock.now();
    const z = zone();
    const since = weeksSince(now, z, weeks);
    // D674: the shadow's labels (any age) and its gate now, from the Log alone.
    return weekReport(readWeekEvents(log, since), { now, zone: z, weeks, mode: settings.get().proactive ?? "off", weights: proactive.weights(), shadow: readShadowEvents(log, since), labels: readShadowLog(log, since).labels, gate: proactive.shadowReview().gate });
  };
  // D368: read once at the start, so the partner's first turn already has the day's focus (never awaited).
  void workingMemory.refresh().catch(() => undefined);
  wmSection.settingsMoved();
  registerProactiveTools(mcp, rules, proactive, (links, whys) => void Object.assign(noticedSources, { links, whys }));

  moveDoor = createMoveDoor({
    dataDir,
    version,
    host: hostname,
    port: () => listening,
    gate: () => gate,
    isNew,
    core: { frozen: () => frozen, unfreeze: () => void move.unfreeze(), ways: () => reachRef?.ways() ?? [], fp: identity.fp },
    // Let in: this one stops, and the same process starts over as the moved Ducter (main.ts).
    changed: () => void (incomingStand(dataDir) === "arrived" && stillFn?.()),
    self: opts.self ?? [],
    ...(opts.backups?.start ? { job: opts.backups.start } : {}),
    ...(opts.backups?.places ? { places: opts.backups.places } : {}),
  });
  // D1212: the nights, and where the backups go. All of it in processes of their own.
  const backups = createBackupDoor({
    dataDir,
    gate: () => gate,
    start: opts.backups?.start ?? jobStarter(opts.self ?? [], { now: () => clock.now() }),
    frozen: () => frozen || resting,
    quiet: () => push.settings().quiet ?? null,
    zone: () => settings.get().quiet?.tz ?? opts.work?.defaultZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    clock,
    ...(opts.backups?.places ? { places: opts.backups.places } : {}),
    ...(opts.backups?.giveUpMs ? { giveUpMs: opts.backups.giveUpMs } : {}),
    forget: (again) => log.forget?.({ again }),
    idle: () => !runningTasks().length,
    restart: () => void setTimeout(() => stillFn?.(), 100).unref?.(), // the answer goes out first
    say(text) {
      if (!quietGap({ log, decisions, now: clock.now(), quiet: push.settings().quiet ?? null })) return false;
      log.append({ stream: "channel", origin: "partner", kind: "ai_msg", body: { text: text(langNow()) } });
      return true;
    },
  });
  backupsRef = backups;
  const server = Bun.serve<WsData | WorkerSocketData>({
    hostname,
    port: opts.port ?? Number(process.env.DUCTER_PORT || 7777),
    idleTimeout: 120,
    async fetch(req, srv) {
      const url = new URL(req.url);
      // D228: the tunnel's self-check (does this address still lead here, also as a WebSocket?).
      // A random per-home string; nothing else.
      if (url.pathname === CHECK_PATH) {
        if (req.headers.get("upgrade")?.toLowerCase() === "websocket") return srv.upgrade(req, { data: { anywhereCheck: true } as unknown as WsData }) ? undefined : new Response("upgrade failed", { status: 400 });
        return new Response(anywhere.checkToken(), { headers: { "content-type": "text/plain", "cache-control": "no-store" } });
      }
      // D293: the home proves it is itself (its key signs the device's nonce), before the gate:
      // a device asks this of a way it hasn't used yet, before it shows that way its token.
      if (url.pathname === CHALLENGE_PATH) {
        const n = url.searchParams.get("n");
        if (!okNonce(n)) return new Response("bad nonce", { status: 400 });
        return Response.json(identity.prove(n), { headers: { "cache-control": "no-store" } });
      }
      // D520: a device whose socket was refused asks whether its credential still stands here.
      // Only this signed answer may send it back to pairing; a refused upgrade alone never does
      // (a proxy says 502 while the home restarts).
      if (url.pathname === STANDING_PATH) {
        const n = url.searchParams.get("n");
        if (!okNonce(n)) return new Response("bad nonce", { status: 400 });
        const a = req.headers.get("authorization") ?? "";
        const token = req.headers.get("x-ducter-device") ?? (a.startsWith("Bearer ") ? a.slice(7).trim() : "");
        if (!token) return new Response("no credential", { status: 400 });
        const s = devices.standing(token);
        return Response.json(identity.attest(s.standing, s.device, n), { headers: { "cache-control": "no-store" } });
      }
      // #374: validated local custom clay figures under <dataDir>/figures/<slug>/ (checked before webStatic's /app/ 404).
      const customFig = /^\/app\/art\/custom-fig\/([a-z][a-z0-9-]{1,31})\/([a-z_]{1,20})\.(webp|png)$/.exec(url.pathname);
      if (customFig && (req.method === "GET" || req.method === "HEAD")) {
        // D808: a drawn partner's frames while it is a draft (its card shows them), under a draft- slug.
        const asset = partnerDrafts.resolveAsset(customFig[1]!, customFig[2]!) ?? customFigures.resolveAsset(customFig[1]!, customFig[2]!);
        if (!asset) return new Response("not found", { status: 404, headers: { "cache-control": "no-store" } });
        // no-cache with an ETag: a changed folder shows at once, an unchanged frame is a 304.
        const res = await serveFile(req, asset.path, asset.type, "no-cache");
        return req.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
      }
      // The phone/web client's own files are public (web.ts); everything it talks to is not.
      const page = await webStatic(req);
      if (page) return page;
      // D405: an app's frame for the web: by its one-app token, under the app's own policy and a
      // sandbox (an opaque origin: no cookies, no storage, no network but what the policy allows).
      const frame = /^\/app-frame\/([A-Za-z0-9_-]{16,64})$/.exec(url.pathname);
      if (frame && req.method === "GET") {
        const doc = apps.frameDoc(frame[1]!);
        if (!doc) return new Response("gone", { status: 404, headers: { "cache-control": "no-store" } });
        return new Response(doc, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": `${appCsp("message")}; sandbox ${APP_SANDBOX}`, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" } });
      }
      // D562: an app's own icon and Home Screen manifest, by its key (a Home Screen, a manifest
      // fetch and the Mac's Dock send no token). Only its name, mark and clay: nothing it keeps.
      const icon = /^\/app-icon\/(a[0-9a-f]{1,15})\/([A-Za-z0-9_-]{22})\/(?:(icon)-(\d{2,4})\.png|manifest\.webmanifest)$/.exec(url.pathname);
      if (icon && (req.method === "GET" || req.method === "HEAD")) {
        const m = apps.byIconKey(icon[1]!, icon[2]!);
        if (!m) return new Response("gone", { status: 404, headers: { "cache-control": "no-store" } });
        const res = appIconResponse(m, !!icon[3], Number(icon[4] ?? 0), url.pathname.replace(/[^/]*$/, ""));
        return req.method === "HEAD" ? new Response(null, { status: res.status, headers: res.headers }) : res;
      }
      // D206: a picture's bytes, by its key (an <img> sends no token); everything else about it is behind the gate.
      const pic = await media.serve(req);
      if (pic) return pic;
      // D393: the Mem relay carries its own per-task key (a sandbox holds no device token).
      if (url.pathname === "/mem" || url.pathname.startsWith("/mem/")) return (await memRelayRef?.handle(req)) ?? new Response("not found", { status: 404 });
      // D620: a Keep's doorbell (a secret URL; a body it never reads) is before the gate, like
      // a picture's bytes: the caller is a CI job or a script with no device token.
      const bell = await handleDoorbell(req, keeps);
      if (bell) return bell;
      // D955: a server's sign-in page sending the person back (no device token; the
      // random single-use state is the secret, and the code needs the verifier only the home holds).
      const back = await handleOAuthCallback(req, connections.finishSignIn);
      if (back) return back;
      // D1211: a move's own door asks for itself: a page's words by a device's token, the other computer's by the code.
      const moving = moveDoor?.handle(req, srv.requestIP(req)?.address) ?? backups.handle(req, srv.requestIP(req)?.address);
      if (moving) return moving;
      // Off-machine callers need a paired device token (auth.ts); /pair is answered here.
      const g = await gate.check(req, srv.requestIP(req)?.address);
      if (!g.pass) return g.response;
      // D293: which way this request came in by, for the socket it may open.
      const via = () => viaOf(req, srv.requestIP(req)?.address, reachRef?.ways() ?? []);
      const d = deviceRoutes(req, g, srv, workers, via);
      if (d) return d === "upgraded" ? undefined : d;
      const api = await webApi(req, g, { decisions, push, pusher, apns, personaName: () => persona.name, version, media, handsets, ambient, deviceOf: (r) => gate.deviceOf(r), share: (b) => ws.share(b), partners: () => ws.partnerList() });
      if (api) return api;
      if (url.pathname === "/ws") {
        // Block cross-site WebSocket hijacking from browser pages; native clients send no Origin
        // (the desktop sends its own address). Only this server's own origin counts: a page from
        // another local port (a dev server, another app) is another site. Through an SSH tunnel
        // the Host is the tunnel's, and so is the page's origin.
        // A device token can't ride along ambiently (no cookies), so it needs no origin check.
        if (g.via === "local" && !sameOriginWs(req)) return new Response("forbidden", { status: 403 });
        // The device rides along so a revoked device's live socket can be closed (workers.ts).
        // D238: a paired app that dials in over loopback (an SSH tunnel) is still that device when
        // it offers its token: its phone's 用这台手机 is spoken for by it alone.
        const own = g.via === "device" ? g.device : gate.deviceOf(req);
        const back = wsOrigin(req);
        const data = { ...ws.newData(), ...(own ? { device: own } : {}), via: via(), ...(g.via === "local" ? { local: true } : {}), ...(back ? { origin: back } : {}) };
        // A browser that offered ["ducter", <token>] gets "ducter" back: Bun echoes the first
        // offered subprotocol by itself (adding the header again would send it twice).
        return srv.upgrade(req, { data }) ? undefined : new Response("upgrade failed", { status: 400 });
      }
      if (url.pathname === "/mcp") return mcp.handle(req);
      if (url.pathname === UPDATER_PATH && updater && g.via === "local" && req.method === "POST" && sameOriginWs(req)) {
        const what = ((await req.json().catch(() => undefined)) as { ask?: UpdaterAsk } | undefined)?.ask;
        return what === "look" || what === "ready" ? Response.json(updater.ask(what)) : new Response("bad request", { status: 400 });
      }
      if (url.pathname === "/health") return Response.json({ ok: true, headSeq: log.head(), build: BUILD, version, ...((m) => (m ? { moving: m } : {}))(moveDoor?.flag()) });
      return new Response("not found", { status: 404 });
    },
    // D228: the self-check's socket says the check string and closes; every other socket is Ducter's.
    websocket: {
      ...sockets,
      // D994: a worker's largest answer fits in one frame (workers.ts WS_MAX_FRAME).
      maxPayloadLength: WS_MAX_FRAME,
      open: (w) => ((w.data as { anywhereCheck?: boolean })?.anywhereCheck ? (w.send(anywhere.checkToken()), w.close(1000, "ok")) : sockets.open!(w)),
      message: (w, m) => ((w.data as { anywhereCheck?: boolean })?.anywhereCheck ? undefined : sockets.message(w, m)),
      close: (w, code, reason) => ((w.data as { anywhereCheck?: boolean })?.anywhereCheck ? undefined : sockets.close!(w, code, reason)),
    },
  });
  const port = server.port!;
  listening = port;
  keepFromChrome(port);
  // D1099: a home that never counted reads it once from the Log, after the start's own work.
  const goingFirst = setTimeout(() => void going.backfill(tasks.onHand().tasks).catch((err) => console.warn("[going] couldn't read the Log:", err)), 30_000);
  goingFirst.unref?.();
  void anywhere.resume().catch((e) => console.warn("[anywhere]", e));
  // D276: the chat apps connected before (their sockets and long polls) start once the home listens.
  // D627: a home frozen for a move stays frozen across a restart while it is still being sent.
  if (existsSync(join(dataDir, MOVE_FROZEN)) && sending(dataDir)) move.freeze();
  else {
    rmSync(join(dataDir, MOVE_FROZEN), { force: true });
    void channels.start();
  }
  // Up and listening: an update's helper waiting on this restart knows it's this version (update.ts
  // waitHealthy), also when /health doesn't name the version to it.
  try {
    writeAlive(dataDir, version);
  } catch {}
  mcp.setPort(port);

  return {
    ...api,
    move,
    newTask,
    holdings,
    keepSpecs,
    skillAutos,
    autoReady: autoReadyRef,
    handoffs,
    channelUp: (via: string) => ws.channelUp(via),
    log,
    tasks,
    mcp,
    decisions,
    living,
    subjects,
    devices,
    workers,
    devicesView,
    waiters,
    work,
    deviceSignIn,
    ongoing,
    push,
    pusher,
    partners,
    customFigures,
    partnerDrafts,
    settingTalk,
    channels,
    settings,
    bridgeLink,
    rules,
    pins,
    apps,
    appReads,
    said,
    standing,
    finishCard: (a) => finishCard.ask(a),
    loadout,
    connections,
    sources,
    connectors,
    phone,
    ownNumber,
    proactive,
    did,
    brainInUse,
    calendar,
    taskSources,
    taskGroups,
    asks,
    outside,
    handovers,
    made,
    memFiles,
    channelBind,
    past,
    marks,
    redo,
    changes,
    teamHands,
    updates,
    release,
    agents,
    updateAll,
    memPlugins,
    ...(browser ? { ducterBrowser: browser } : {}),
    ...(ownPhone ? { ducterPhone: ownPhone } : {}),
    handsets,
    ...(computer ? { computer } : {}),
    autofill,
    keyCopy,
    bringFiles,
    port,
    url: `ws://127.0.0.1:${port}/ws`,
    themes: themeRuntime,
    pluginAgents,
    anywhere,
    inTerminal,
    setRunner(r) {
      runner = r;
      void browserMend.look(); // what waited for a browser that came back meanwhile
      work.runnerUp();
      autoTake.look(); // D1252: what was handed over while nothing could open it
      inTerminal.start();
      // D1222: a question that was being read when Ducter stopped is with nobody: the task that asked is told, once it is up again.
      // Whatever it was doing then: one with an older card open, or blocked, asked something new all the same. Marked as told once it is.
      for (const x of askDoorRef?.lost() ?? []) if (tasks.get(x.taskId) && stillDeps.live(x.taskId)) void r.send(x.taskId, x.text, "queue", "ducter", undefined, undefined, { cause: "result" }).then(x.heard, (err: Error) => console.warn(`[asks] ${x.taskId}: ${err.message}`));
      void settlePins().catch((err) => console.warn("[core] the pins couldn't be settled:", (err as Error).message));
      // D360: what was held in line before a restart opens now if its turn came meanwhile.
      void taskGroups.pump().catch((err) => console.warn("[core] the groups' line couldn't move:", (err as Error).message));
      // The cheap judge (D112, D113) runs on the harness the partner thinks with, on its small model.
      if (!opts.work?.judge)
        work.setJudge(createHarnessJudge({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir }));
      // D511: a Keep's end, read once from the person's words on the cheapest model (tool-less, its own folder).
      if (!opts.keeps?.endAsk)
        keepsRef?.setEndAsk(keepEndAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "keep-end", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." })));
      // D1226: the tasks that came with no name, a batch in one call. Not in tests, as above.
      if (!opts.names?.ask && process.env.NODE_ENV !== "test") {
        // Each partner's rows go to the agent that partner thinks with, and to no other's (D536).
        const asks = new Map<string, ReturnType<typeof createHarnessAsk>>();
        const askOf = (id: string) => asks.get(id) ?? asks.set(id, createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: () => (id !== persona.id && partners.get(id)?.brain) || brainInUse(), dataDir, cheap: true, dir: "task-names", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." })).get(id)!;
        taskNames.setAsk(async (prompt, id) => wholeAnswer(await askOf(id)(prompt)));
        thingReader.setAsk(async (prompt, id) => wholeAnswer(await askOf(id)(prompt)));
        waitWords.setAsk(async (prompt, id) => wholeAnswer(await askOf(id)(prompt)));
        thingNames.setAsk(async (prompt, id) => wholeAnswer(await askOf(id)(prompt)));
        gists.again(openNow().filter((id) => ["blocked", "needs_you", "working"].includes(tasks.get(id)?.attention ?? ""))); // one-time, for what was read before D1259
      }
      // D661 (private research, 2026-11-27 §3.3 rule 4): each report in one line to the person, on the same
      // cheap model as a Keep's round. Not in tests (a fake agent would take it for a task's session).
      if (!opts.gists?.ask && process.env.NODE_ENV !== "test")
        gists.setAsk(taskGistAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "task-gist", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." })));
      // D519: each round of a Keep in one line to the person, read once from its report on the same cheap model.
      // Not in tests (a fake agent would take it for a task's session): they pass a fake.
      if (!opts.keeps?.roundAsk && process.env.NODE_ENV !== "test")
        keepsRef?.setRoundAsk(keepRoundAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "keep-round", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." })));
        // D1114: whether an Auto's work gets finished, every six rounds.
        if (!opts.keeps?.movingAsk && process.env.NODE_ENV !== "test")
          keepsRef?.setMovingAsk(keepMovingAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "keep-moving", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." })));
        // D1214: what comes next for work that stopped, and whose step it is.
        if (!opts.nextAsk && process.env.NODE_ENV !== "test")
{
          const system = "You answer with one JSON object and nothing else. You never use tools.";
          const usual = nextAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "next-step", timeoutMs: 60_000, system }));
          // D1237: finished work is pushed on only when the partner's own model says so too: the small one was wrong for one report in twenty.
          const left = nextAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: false, dir: "done-left", timeoutMs: ASK_READ_MS, system }));
          setNextAsk((f) => (f.when === "done" ? left : usual)(f));
        }
        // The things a big piece of work consists of, and how each stands.
        if (pieces && !opts.pieces?.ask && process.env.NODE_ENV !== "test")
          pieces.setAsk(piecesAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "pieces", timeoutMs: 300_000, system: "You answer with one JSON object and nothing else. You never use tools." })));
        // D1220: what of a message a task is still held to after its step.
        if (opts.holdsModel || (!opts.holdsAsk && process.env.NODE_ENV !== "test"))
          {
            const it = opts.holdsModel ?? createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "said-read", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." });
            const [plain, page] = [holdsAsk(it), piecesHoldsAsk(it)];
            holds.setAsk((f) => (f.page ? page : plain)(f));
          }
        // D1222: the read before a question reaches the person, and what is meaning in finishing a reviewed pull
        // request: the partner's own model (the cheapest tier missed a third of the holds: research/321).
        if (process.env.NODE_ENV !== "test") {
          askReadRef ??= createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: false, dir: "ask-read", timeoutMs: ASK_READ_MS, system: "You answer with one line of JSON and nothing else. You never use tools." });
        }
        // D1189: whether the person's own words lend their phone to a task. Slow is the card, so it is short.
        if (process.env.NODE_ENV !== "test")
          loanAskRef ??= createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: false, dir: "phone-loan", timeoutMs: 20_000, system: "You answer with one line of JSON and nothing else. You never use tools." });
        // D1120: whether another task's review of a PR passed, before Ducter marks it ready on the person's standing words.
        finishJudgeRef ??= process.env.NODE_ENV === "test" ? undefined : finishJudge(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: false, dir: "pr-finish", timeoutMs: 120_000, system: "You answer with one line of JSON and nothing else. You never use tools." }));
        readyJudgeAsk ??= readyJudge(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: false, dir: "ready-go", timeoutMs: ASK_READ_MS, system: "You answer with one JSON object and nothing else. You never use tools." }));
        // D890: whether a failed round failed on its computer (then a Ready check).
        readyJudgeRef = createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "keep-ready", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." });
      // D533: the person's edited words read once into the rules they change, shown as a diff before one Go.
      if (!opts.keeps?.rulesAsk)
        keepsRef?.setRulesAsk(keepRulesAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "keep-rules", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." })));
      // D989 (#579): the words changed on a routine Keep: the cheap model rewrites its brief so
      // the next round does what the new words say (a file's words are code's, never here).
      if (!opts.keeps?.briefAsk)
        keepsRef?.setBriefAsk(keepBriefAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "keep-brief", timeoutMs: 30_000, system: "You answer with one JSON object and nothing else. You never use tools." })));
      // D1221: whether their words are about a change to what an Auto is told, and what in it lets it do more.
      if (!opts.keeps?.wordsAsk && process.env.NODE_ENV !== "test")
        keepsRef?.setWordsAsk(keepWordsAsk(createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "keep-words", timeoutMs: 45_000, system: "You answer with one JSON object and nothing else. You never use tools." })));
      // D846 §7: a Keep's examples replayed against a rule change, dry, on the cheapest model; past 8
      // examples one cheap picker call chooses the relevant ones (research/277 round 3). autos.examples only.
      if (!opts.keeps?.exampleJudge && process.env.NODE_ENV !== "test" && settings.get().autos?.examples === true) {
        const ask = createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "keep-examples", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." });
        keepsRef?.setExampleJudge(keepExampleJudge(ask), keepExamplePicker(ask));
      }
      // D883: a bound channel's post read once (work for the Auto, or not), through the decision port.
      if (!opts.channelDoor?.judge && (process.env.NODE_ENV !== "test" || opts.decide)) doorJudge = doorReader(decide);
      // D522: a new task's branch words, once per task, on the cheapest model (tool-less, its own folder).
      // Not in tests (a fake agent would take it for a task's session): they pass a fake or get the fallback.
      if (!opts.branchAsk && process.env.NODE_ENV !== "test") {
        const ask = createHarnessAsk({ onUsed: lookUsed, harness: () => runner?.harness, pick: brainInUse, dataDir, cheap: true, dir: "branch-name", timeoutMs: 20_000, system: "You answer with one line of JSON and nothing else. You never use tools." });
        api.branchAsk = async (prompt: string) => (await ask(prompt)).text;
      }
      // D165: triage on the cheapest model of the harness the partner thinks with; the bar on its own model.
      // D226: the harness it really thinks with (D150's fallback included), never the unset default:
      // a Codex-only home once triaged every mail on a Claude Code that wasn't there, and said nothing.
      const port = () => runner?.harness;
      const pick = brainInUse;
      proactive.setModels({
        ...(opts.proactive?.triage ? {} : { triage: modelTriage(createHarnessAsk({ onUsed: lookUsed, harness: port, pick, dataDir, cheap: true, dir: "triage" })) }),
        ...(opts.proactive?.judge ? {} : { judge: modelJudge(createHarnessAsk({ onUsed: lookUsed, harness: port, pick, dataDir, cheap: false, dir: "judge" })) }),
        // D403: a waiting-on-you find's reply, on the cheapest capable model (tool-less, its own folder).
        ...(opts.proactive?.drafter ? {} : { drafter: modelDrafter(createHarnessAsk({ onUsed: lookUsed, harness: port, pick, dataDir, cheap: true, dir: "drafts", timeoutMs: 60_000, system: "You answer with one JSON object and nothing else. You never use tools." })) }),
        // D458: the leads past the accounts, picked once a morning on the cheapest model (tool-less, its own folder).
        ...(opts.proactive?.spotter ? {} : { spotter: modelSpotter(createHarnessAsk({ onUsed: lookUsed, harness: port, pick, dataDir, cheap: true, dir: "spot", timeoutMs: 90_000, system: "You answer with one JSON array and nothing else. You never use tools." })) }),
        // D502: cross-source findings in shadow, once a day on the cheapest model (tool-less, its own folder).
        ...(opts.proactive?.cross ? {} : { cross: modelCross(createHarnessAsk({ onUsed: lookUsed, harness: port, pick, dataDir, cheap: true, dir: "cross", timeoutMs: 120_000, system: "You answer with one JSON array and nothing else. You never use tools." })) }),
        // D833 (research/271 §4.2): Ducter's own sent words read once, and the acted check, on the cheapest model (tool-less, their own folders).
        ...(opts.proactive?.actedExtract ? {} : { actedExtract: modelActedExtract(createHarnessAsk({ onUsed: lookUsed, harness: port, pick, dataDir, cheap: true, dir: "acted-facts", timeoutMs: 60_000, system: "You answer with one JSON array and nothing else. You never use tools." })) }),
        ...(opts.proactive?.actedAsk ? {} : { actedAsk: modelActedAsk(createHarnessAsk({ onUsed: lookUsed, harness: port, pick, dataDir, cheap: true, dir: "acted", timeoutMs: 90_000, system: "You answer with one JSON array and nothing else. You never use tools." })) }),
      });
      // D359: the pile is sorted and PRs pre-read on the cheapest model of the harness the partner thinks with.
      if (!opts.taskSources?.ask) taskSources.setAsk(createHarnessAsk({ onUsed: lookUsed, harness: port, pick, dataDir, cheap: true, dir: "pile", timeoutMs: 120_000 }));
      // Answers that were resolved but never handed to their task before a restart (decisions.ts).
      for (const u of decisions.takeUnforwarded()) {
        console.warn(`[core] re-sending the answer to ${u.decisionId} that ${u.taskId} never got (restart)`);
        void Promise.resolve()
          .then(() => r.send(u.taskId, u.text, undefined, u.from, undefined, undefined, { cause: "answer", ...(u.logged !== undefined ? { logged: u.logged } : {}) }))
          .catch((err) => console.error(`[core] re-sending ${u.decisionId} to ${u.taskId} failed:`, (err as Error).message));
      }
    },
    setPartner(p) {
      partner = p;
      early.splice(0).forEach(trigger);
    },
    setPartnerFactory(make) {
      factory = make;
      // One that ran before starts now (its session stays parked until it has something to do),
      // so what it was in the middle of when Ducter stopped is picked up.
      if (partners.on()) for (const p of partners.list()) if (isOther(p.id) && existsSync(partnerDir(p.id))) startOther(p.id, true);
    },
    partnerView: (id) => viewOf(id),
    partnerDir,
    setPartnerMem(id, mem) {
      memOf.set(id, mem);
    },
    setPartnerBundle(id, text) {
      if (text?.trim()) bundleOf.set(id, text.trim());
      else bundleOf.delete(id);
    },
    setPlacementMem(c) {
      placementClient = c;
      void placementMem.sync().then(() => placementMem.refreshHints(true));
    },
    removePartner: (id) => removeOther(id),
    partnerSessions: () => sessions,
    started: () => log.started(),
    shedCaches() {
      firstReader.forget();
      outsideReader.forget();
    },
    onStill(fn) {
      stillFn = fn;
    },
    /** D1057: every client hears the home is stopping on purpose, before it stops. */
    goingAway() {
      ws.broadcast({ t: "going_away", why: "restart" });
      // D1224: before their agents end with the home, each partner knows a cut-off turn isn't done with.
      partner?.stop?.();
      for (const p of sessions.values()) p.stop?.();
    },
    async stop() {
      moveDoor?.stop();
      backups.stop();
      workAsk?.rest();
      clearTimeout(goingFirst);
      clearTimeout(pastSoon);
      pastWarm?.();
      inTerminal.stop(); // D1161
      straight.stop();
      handovers.stop(); // D809: the look at handed-over conversations here
      await connectors.stop().catch(() => {}); // D991: plugin servers that stay
      wmSection.stop(); // D905: its morning look and debounce
      moveIn.stop(); // D869 phase 2: the card's Go listener
      finishRef?.stop(); // D1227
      finishCard.stop();
      api.standIn?.stop(); // D965: nothing answered after the home stops
      holds.stop(); // D1220
      keepsRef?.stop(); // D519: its rounds' reading stops with the home
      ongoing.stop();
      kept.stop();
      keepSpecsRef?.stop();
      skillAutosRef?.stop();
      if (skillAutosTimer) clearInterval(skillAutosTimer);
      autoTake.stop();
      if (channelBindTimer) clearInterval(channelBindTimer);
      pluginDev.close(); // D741: its folder watch ends with the home
      clearInterval(homeLookTimer);
      clearInterval(agentLook);
      moved.stop();
      if (!agentTesting) narrowAgentPath({ dataDir });
      clearInterval(hintsTimer);
      ws.stop();
      agentLimits.stop();
      loadout.stop();
      previews.close();
      browserMend.stop();
      await browser?.stop().catch(() => {});
      await ownPhone?.stop().catch(() => {});
      handsets.stopAll();
      computer?.close();
      autofill.stop();
      partnerDrafts.stop();
      settingTalk.stop();
      channelDoorRef?.stop();
      keys.stop();
      keyCopy.stop();
      deviceSignIn.stop();
      connectionAsk.stop();
      bringFiles.stop();
      devicesView?.stop();
      anywhere.close(); // the tunnel itself keeps running: the next Ducter adopts it (same address)
      workers.stop();
      reachRef?.stop();
      sockets.stop();
      unsubscribePartner();
      mender.stop();
      for (const p of sessions.values()) await (p as { close?(): Promise<void> }).close?.().catch(() => {});
      phone.stop();
      ownNumber.stop();
      decisions.stop();
      living.stop();
      holdings.stop();
      closeLoopRepair.stop();
      steps.stop();
      pieceCheckRef?.stop();
      pieces?.stop();
      agreedRef?.stop();
      work.stop();
      prMerges.stop();
      limitWaits.stop();
      offPartners();
      brainHold.stop();
      freeBudget.stop();
      freshLook.stop();
      takeBack.stop();
      proactive.stop();
      calendar.stop();
      taskSources.stop();
      clearInterval(updateTimer);
      changes.stop();
      pusher.stop();
      channels.stop();
      updates.stop();
      updater?.stop();
      agents.stop();
      updateAll.stop_();
      memPlugins.stop();
      gists.stop();
      taskNames.stop();
      thingNames.stop();
      waitWords.stop();
      thingReader.stop();
      thingsBack.stop();
      release.stop();
      void server.stop(true); // awaiting hangs in Bun 1.3 when a WebSocket was open
      callStore.close();
      log.close();
      devices.close();
    },
  };
}
